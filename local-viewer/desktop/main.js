// Redstone Local (direct mode): sign in to Redstone inside this app, then the app fetches your accounts
// and transactions from the logged-in session and swaps the same window to the viewer.
// No server, no extension. The bank page runs in an isolated, persistent session with no app bridge;
// the viewer is a separate view with a minimal bridge, so bank-page scripts can never read your data.
const { app, BrowserWindow, WebContentsView, Menu, ipcMain, session, shell, dialog } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');

const BANK = 'https://www.redfcuonline.org/';
const START = process.env.REDSTONE_START || 'https://www.redfcu.org/signin-page/'; // the login form page (the bank root redirects to the homepage, which we skip)
const BANK_HOSTS = ['redfcu.org', 'redfcuonline.org'];
const PARTITION = 'persist:redstone'; // keeps the bank's "remember this device" cookie across launches
// macOS: ~/Library/Logs/RedstoneLocal.log. Windows: %APPDATA%\Redstone Local\RedstoneLocal.log. Linux: ~/.config/Redstone Local/.
const LOG_DIR = process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Logs')
  : path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'Redstone Local');
try { fs.mkdirSync(LOG_DIR, { recursive: true, mode: 0o700 }); } catch {}
const LOG = path.join(LOG_DIR, 'RedstoneLocal.log');
const log = m => { try { fs.appendFileSync(LOG, `[app ${new Date().toISOString()}] ${m}\n`, { mode: 0o600 }); } catch {} };   // owner-only; callers log origins/status, never full URLs or page text
try { fs.chmodSync(LOG, 0o600); } catch {}   // tighten a log file created by an older build

// Present as a plain Chromium browser: a standard Chromium UA (no "Electron/…" token) and matching client hints.
const MAJOR = process.versions.chrome.split('.')[0];
// Platform token matches the real OS so the UA, client hints and TLS/JS fingerprint agree.
const PLAT = process.platform === 'win32' ? { ua: 'Windows NT 10.0; Win64; x64', hint: 'Windows' }
  : process.platform === 'linux' ? { ua: 'X11; Linux x86_64', hint: 'Linux' }
  : { ua: 'Macintosh; Intel Mac OS X 10_15_7', hint: 'macOS' };
const UA = `Mozilla/5.0 (${PLAT.ua}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${MAJOR}.0.0.0 Safari/537.36`;
app.userAgentFallback = UA;
const SEC_CH_UA = `"Chromium";v="${MAJOR}", "Not_A Brand";v="24"`;


const FETCH_HTML = `<!doctype html><meta charset="utf-8"><style>
  html,body{margin:0;height:100%;background:#17267a;color:#fff;font:600 17px -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;-webkit-user-select:none;cursor:default}
  body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px}
  .sp{width:34px;height:34px;border:4px solid rgba(255,255,255,.25);border-top-color:#fff;border-radius:50%;animation:s 0.9s linear infinite}
  @keyframes s{to{transform:rotate(360deg)}}</style><div class="sp"></div><div>Fetching information…</div>`;

const DATA_FILE = () => path.join(app.getPath('userData'), 'redstone-data.json'); // legacy single snapshot
const LEDGER_FILE = () => path.join(app.getPath('userData'), 'ledger.json');
const PREFS_FILE = () => path.join(app.getPath('userData'), 'prefs.json');
// Write to a temp file then rename, so a crash mid-write can never leave a half-written (history-wiping) file.
const writePrivate = (file, text) => {
  const tmp = file + '.tmp', fd = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file); try { fs.chmodSync(file, 0o600); } catch {}
};
const BAD_KEY = /^(__proto__|constructor|prototype)$/;

// Every fetch is merged into a local ledger, so history keeps growing past what the bank returns at once.
let ledger = { accounts: {}, fetchedAt: null };
const txKey = t => t.id || [t.transactionDate, t.amount, t.description, t.ledgerBalance].join('|');
function mergeIntoLedger(data) {
  const present = new Set(data.accounts.map(x => String(x.account.id)));
  for (const id of Object.keys(ledger.accounts)) ledger.accounts[id].stale = !present.has(id);   // closed/missing accounts keep their history but stop counting as cash
  for (const { account, transactions } of data.accounts) {
    if (BAD_KEY.test(String(account.id))) continue;
    const e = ledger.accounts[account.id] || (ledger.accounts[account.id] = { account, transactions: {} });
    e.account = account; e.stale = false;
    for (const t of transactions) { const k = txKey(t); if (!BAD_KEY.test(k)) e.transactions[k] = t; }
  }
  ledger.fetchedAt = data.fetchedAt;
}
const ledgerToData = () => ({ fetchedAt: ledger.fetchedAt, accounts: Object.values(ledger.accounts).map(e => ({ account: Object.assign({}, e.account, { stale: !!e.stale }), transactions: Object.values(e.transactions) })) });
// The account/transaction fetch runs in its own JavaScript world: third-party scripts on the bank page can't patch
// fetch/Response/JSON there, so they can't read your data or forge the result.
const ISO_WORLD = 777;
const LOGIN_SIZE = [480, 700], VIEWER_SIZE = [1200, 840]; // LOGIN_SIZE is for non-form pages (code entry, challenge)

let win, loginView, viewerView, fetchView;
let mode = 'login', polling = true, busy = false;
const state = { data: null, updatedAt: 0, kind: 'idle', message: '' };

// ---- runs inside the bank page (same origin, your session cookies) ----
async function pageGrab(opts) {
  const DAYS = 90, API = location.origin + '/nxg-olb-bff/live/ui/v1';
  const get = async url => {
    try { const r = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } }); return { status: r.status, text: await r.text() }; }
    catch (e) { return { status: 0, text: '' }; }
  };
  const acc = await get(API + '/accounts');
  let accounts = null;
  if (acc.status === 200) { try { accounts = JSON.parse(acc.text); } catch {} }
  if (Array.isArray(accounts) && opts.authOnly) return { authed: true };
  if (!Array.isArray(accounts)) {
    const notLoggedIn = !opts.appPage || [0, 401, 403].includes(acc.status);
    return notLoggedIn ? { auth: true } : { ok: false, error: `Accounts request failed (HTTP ${acc.status}). The bank may have changed its API.` };
  }
  const end = new Date();
  const iso = d => d.toISOString().slice(0, 10);
  const formats = [d => iso(d), d => d.toISOString(), d => iso(d) + 'T00:00:00.000Z'];
  const out = { fetchedAt: new Date().toISOString(), days: 0, accounts: [] };
  for (const a of accounts) {
    let txns = [], ok = false, last = null;
    for (const days of [365, DAYS]) { // ask for a year; fall back to 90 days if the bank rejects it
      const start = new Date(end.getTime() - days * 864e5);
      for (const f of formats) {
        const q = new URLSearchParams({ includeTnum: 'false', startDate: f(start), endDate: f(end) });
        last = await get(`${API}/accounts/${encodeURIComponent(a.id)}/transactions?${q}`);
        if (last.status === 200) { try { txns = JSON.parse(last.text).transactions || []; ok = true; break; } catch {} }
      }
      if (ok) { out.days = Math.max(out.days, days); break; }
    }
    if (!ok) return { ok: false, error: `Transactions failed for ${a.displayAccountNumber || 'an account'} (HTTP ${last && last.status}).` };
    out.accounts.push({ account: a, transactions: txns });
  }
  return { ok: true, data: out };
}


// ---- runs inside the sign-in page: hide everything except the login form, report the box size ----
function cropPage() {
  const f = [...document.forms].find(f => /initialLogin/.test(f.action));
  if (!f) return null;
  const box = f.closest('.rfcu-login') || f.closest('.rfcu-login__container') || f.parentElement; // the full navy panel
  const keep = ['SCRIPT', 'STYLE', 'LINK', 'NOSCRIPT'];
  for (let n = box; n && n !== document.body; n = n.parentElement) {
    const p = n.parentElement; if (!p) break;
    for (const c of p.children) if (c !== n && !keep.includes(c.tagName)) c.style.setProperty('display', 'none', 'important');
    n.style.cssText += ';display:block!important;position:static!important;width:auto!important;max-width:none!important;margin:0!important;padding:0!important;min-height:0!important;height:auto!important;float:none!important;transform:none!important';
  }
  box.style.setProperty('margin', '0', 'important');
  box.style.setProperty('width', '480px', 'important'); // the panel's natural width
  box.style.setProperty('box-sizing', 'border-box', 'important');
  box.style.setProperty('padding', '20px 40px 28px', 'important');
  let bg = getComputedStyle(box).backgroundColor;
  if (!bg || bg === 'rgba(0, 0, 0, 0)') for (let a = box.parentElement; a; a = a.parentElement) { const c = getComputedStyle(a).backgroundColor; if (c && c !== 'rgba(0, 0, 0, 0)') { bg = c; break; } }
  if (!bg || bg === 'rgba(0, 0, 0, 0)') bg = '#1e2a7e';
  document.documentElement.style.cssText += `;overflow:hidden!important;background:${bg}!important`;
  document.body.style.cssText += `;margin:0!important;padding:0!important;overflow:hidden!important;background:${bg}!important;min-height:0!important;height:auto!important`;
  window.scrollTo(0, 0);
  const r = box.getBoundingClientRect();
  return { w: Math.ceil(r.width), h: Math.ceil(r.height) };
}

async function tryGrab(opts = {}) {
  if (process.env.REDSTONE_FAKE_DATA) { // test hook
    if (opts.authOnly) return { authed: true };
    await new Promise(r => setTimeout(r, +process.env.REDSTONE_FAKE_DELAY || 0));
    return { ok: true, data: JSON.parse(fs.readFileSync(process.env.REDSTONE_FAKE_DATA, 'utf8')) };
  }
  const wc = loginView.webContents;
  let u; try { u = new URL(wc.getURL()); } catch { return { auth: true }; }
  if (u.origin !== 'https://www.redfcuonline.org') return { auth: true };
  const appPage = u.pathname.startsWith('/nxg-olb/');
  try { return await wc.executeJavaScriptInIsolatedWorld(ISO_WORLD, [{ code: `(${pageGrab})(${JSON.stringify({ appPage, authOnly: !!opts.authOnly })})` }]); }
  catch (e) { return { auth: true }; } // page mid-navigation
}

// ---- state + views ----
function push() { if (viewerView && !viewerView.webContents.isDestroyed()) viewerView.webContents.send('rs:update', state); }
function setStatus(kind, message = '') { state.kind = kind; state.message = message; push(); }

function layout() {
  if (!win) return;
  const [w, h] = win.getContentSize();
  ({ login: loginView, fetching: fetchView, viewer: viewerView })[mode].setBounds({ x: 0, y: 0, width: w, height: h });
}
function show(m) {
  mode = m;
  const views = { login: loginView, fetching: fetchView, viewer: viewerView };
  for (const [k, v] of Object.entries(views)) if (k !== m) { try { win.contentView.removeChildView(v); } catch {} }
  win.contentView.addChildView(views[m]);
  if (m !== 'viewer') win.setMinimumSize(0, 0);
  if (m === 'login') { cropped = false; win.setResizable(true); win.setMaximumSize(0, 0); win.setContentSize(...LOGIN_SIZE); win.center(); }   // cropTick re-fits it if this is the sign-in form
  if (m === 'fetching') { win.setContentSize(480, 356); win.center(); win.setResizable(false); }
  if (m === 'viewer') {
win.setResizable(true); win.setMaximumSize(0, 0); win.setMinimumSize(900, 600); win.setContentSize(...VIEWER_SIZE); win.center();
  }
  layout();
  win.setTitle(m === 'login' ? 'Redstone Local: sign in' : 'Redstone Local');
}

function onData(data) {
  mergeIntoLedger(data);
  state.data = ledgerToData(); state.updatedAt = Date.now(); setStatus('ok');
  try { fs.copyFileSync(LEDGER_FILE(), LEDGER_FILE() + '.bak'); } catch {}
  try { writePrivate(LEDGER_FILE(), JSON.stringify(ledger)); } catch (e) { log('save failed ' + e.message); }
  polling = false;
  log(`data received: ${data.accounts.length} accounts`);
  if (mode !== 'viewer') show('viewer');
}

async function poll() {
  if (!polling || busy || !loginView) return;
  busy = true;
  try {
    const a = await tryGrab({ authOnly: true });
    if (a.authed) { // signed in (past any one-time code): hide the bank page, fetch in the background
      polling = false; show('fetching');
      const r = await tryGrab();
      if (r.ok) onData(r.data);
      else if (r.auth) showLogin();
      else { setStatus('error', r.error || 'Could not fetch your data.'); log('grab error: ' + r.error); show('viewer'); }
    } else if (a.ok === false) { polling = false; setStatus('error', a.error); log('grab error: ' + a.error); show('viewer'); }
  } finally { busy = false; }
}

async function refresh() {
  setStatus('requested');
  polling = false;
  const r = await tryGrab();
  if (r.ok) return onData(r.data);
  if (r.auth) { setStatus('error', 'Session expired. Sign in again.'); showLogin(); return; }
  setStatus('error', r.error);
}


let cropped = false, revealed = false, cropBusy = false;
function reveal() { if (revealed) return; revealed = true; if (win && !process.env.REDSTONE_HIDDEN) win.show(); }
function fit(w, h) {
  const [cw, ch] = win.getContentSize();
  if (Math.abs(cw - w) > 2 || Math.abs(ch - h) > 2) { win.setContentSize(w, h); win.center(); layout(); }
  win.setResizable(false);
}
async function cropTick() {
  if (!win || mode !== 'login' || cropBusy) return;
  cropBusy = true;
  try { await cropInner(); } finally { cropBusy = false; }
}
async function cropInner() {
  const wc = loginView.webContents; let u;
  try { u = new URL(wc.getURL()); } catch { return; }
  if (/(^|\.)redfcu\.org$/.test(u.hostname) && u.pathname.startsWith('/signin-page')) {
    try {
      const r = await wc.executeJavaScript(`(${cropPage})()`);
      if (mode !== 'login') return; // a stale result must not resize the window after we've moved on
      if (r) { cropped = true; fit(r.w, r.h); reveal(); if (process.env.REDSTONE_DEBUG && !globalThis.__cl) { globalThis.__cl = 1; log(`crop ${r.w}x${r.h}`); } }
    } catch {}
  } else if (u.href !== 'about:blank') { // some other page (code entry, challenge): normal size
    if (cropped || !revealed) { cropped = false; win.setResizable(true); win.setMaximumSize(0, 0); win.setMinimumSize(0, 0); win.setContentSize(...LOGIN_SIZE); win.center(); layout(); }
    reveal();
  }
}

function showLogin() {
  polling = true; show('login');
  if (!/^https:\/\/[^/]*redfcu(online)?\.org\//.test(loginView.webContents.getURL())) loginView.webContents.loadURL(START);
}

function showSaved() {
  if (!state.data) return dialog.showMessageBox(win, { message: 'No saved data yet.' });
  polling = false; show('viewer');
}

async function forget() {
  const { response } = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Cancel', 'Forget login and data (keep my category teaching)', 'Forget everything'], defaultId: 0, cancelId: 0,
    message: 'Forget this device?', detail: 'Both options clear the bank login and remembered-device cookies and delete saved account data and transaction history from this Mac, so you will need a new one-time code next sign-in.\n\n"Forget everything" also deletes what the app learned: your category corrections, pinned merchants and the trained model (which contain merchant names and typical amounts).' });
  if (response === 0) return;
  await session.fromPartition(PARTITION).clearStorageData();
  const files = [DATA_FILE(), LEDGER_FILE(), LEDGER_FILE() + '.bak'];
  if (response === 2) files.push(PREFS_FILE(), path.join(app.getPath('userData'), 'model.json'));
  for (const f of files) { try { fs.unlinkSync(f); } catch {} }
  ledger = { accounts: {}, fetchedAt: null };
  state.data = null; state.updatedAt = 0; setStatus('idle');
  if (response === 2) viewerView.webContents.reload();
  loginView.webContents.loadURL(START); showLogin();
}

function guardNav(wc, allowHosts) {
  const ok = u => { try { const x = new URL(u); return x.protocol === 'https:' && (allowHosts || []).some(a => x.hostname === a || x.hostname.endsWith('.' + a)); } catch { return false; } };
  // PAUSED while testing: blocked URLs are logged, never handed to the default browser (was shell.openExternal).
  const external = u => { let o = '?'; try { o = new URL(u).origin; } catch {} log('blocked external navigation (not opened): ' + o); };
  const block = (e, u) => { if (!ok(u)) { e.preventDefault(); external(u); } };
  wc.on('will-navigate', block); wc.on('will-redirect', block);
  wc.setWindowOpenHandler(({ url }) => { if (ok(url)) { wc.loadURL(url); } else external(url); return { action: 'deny' }; });
}

function createWindow() {
  win = new BrowserWindow({ width: LOGIN_SIZE[0], height: LOGIN_SIZE[1], useContentSize: true, title: 'Redstone Local', backgroundColor: '#111418',
    show: false });
  const prefs = { contextIsolation: true, sandbox: true, nodeIntegration: false };
  loginView = new WebContentsView({ webPreferences: { ...prefs, partition: PARTITION } });
  // The viewer is local and light: keep it rendering (charts draw, status updates) even when the window is behind others.
  viewerView = new WebContentsView({ webPreferences: { ...prefs, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') } });
  fetchView = new WebContentsView({ webPreferences: { ...prefs } });
  fetchView.webContents.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(FETCH_HTML));
  guardNav(fetchView.webContents, null);
  guardNav(loginView.webContents, BANK_HOSTS);
  guardNav(viewerView.webContents, null);
  win.on('resize', layout);
  win.on('closed', () => { win = null; });
  viewerView.webContents.loadFile(path.join(__dirname, 'app', 'index.html'));
  show('login');
  loginView.webContents.loadURL(START).catch(e => log('login loadURL rejected: ' + e.message));
}

function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Redstone Local', submenu: [
      { label: 'Sign in again', accelerator: 'CmdOrCtrl+L', click: showLogin },
      { label: 'Show last saved data', accelerator: 'CmdOrCtrl+D', click: showSaved },
      { label: 'Reload viewer', accelerator: 'CmdOrCtrl+R', click: () => viewerView.webContents.reload() },
      { type: 'separator' },
      { label: 'Forget this device and saved data…', click: forget },
      { type: 'separator' },
      { role: 'quit' },
    ] },
    { role: 'editMenu' }, { role: 'windowMenu' },
  ]));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    const ses = session.fromPartition(PARTITION);
    ses.setUserAgent(UA, 'en-US,en;q=0.9');
    ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    ses.webRequest.onBeforeSendHeaders((d, cb) => {
      const h = d.requestHeaders;
      for (const k of Object.keys(h)) if (/^sec-ch-ua/i.test(k)) delete h[k];
      h['sec-ch-ua'] = SEC_CH_UA; h['sec-ch-ua-mobile'] = '?0'; h['sec-ch-ua-platform'] = `"${PLAT.hint}"`;
      cb({ requestHeaders: h });
    });
    const loaded = [LEDGER_FILE(), LEDGER_FILE() + '.bak'].map(f => { try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return j && j.accounts && typeof j.accounts === 'object' ? { j, f } : null; } catch { return null; } }).find(Boolean);
    if (loaded) { ledger = loaded.j; state.updatedAt = fs.statSync(loaded.f).mtimeMs; if (loaded.f.endsWith('.bak')) log('ledger.json unreadable; restored from backup'); }
    else { try { mergeIntoLedger(JSON.parse(fs.readFileSync(DATA_FILE(), 'utf8'))); state.updatedAt = fs.statSync(DATA_FILE()).mtimeMs; } catch {} } // migrate the old single snapshot
    if (Object.keys(ledger.accounts).length) { state.data = ledgerToData(); state.kind = 'saved'; }
    ipcMain.handle('rs:state', e => (e.sender === viewerView.webContents ? state : null));
    ipcMain.handle('rs:getPrefs', e => { if (e.sender !== viewerView.webContents) return null; try { return JSON.parse(fs.readFileSync(PREFS_FILE(), 'utf8')); } catch { return null; } });
    ipcMain.handle('rs:setPrefs', (e, p) => {
      if (e.sender !== viewerView.webContents || !p || typeof p !== 'object') return false;
      const t = JSON.stringify(p); if (t.length > 2e6) return false;
      try { writePrivate(PREFS_FILE(), t); return true; } catch { return false; }
    });
    const MODEL_FILE = () => path.join(app.getPath('userData'), 'model.json');
    ipcMain.handle('rs:getModel', e => { if (e.sender !== viewerView.webContents) return null; try { return JSON.parse(fs.readFileSync(MODEL_FILE(), 'utf8')); } catch { return null; } });
    ipcMain.handle('rs:setModel', (e, mdl) => {
      if (e.sender !== viewerView.webContents || !mdl || typeof mdl !== 'object' || mdl.v !== 1) return false;
      const t = JSON.stringify(mdl); if (t.length > 12e6) return false;
      try { writePrivate(MODEL_FILE(), t); return true; } catch { return false; }
    });
    ipcMain.handle('rs:refresh', e => { if (e.sender === viewerView.webContents) return refresh(); });
    buildMenu(); createWindow();
    setInterval(poll, 1500); setTimeout(poll, 1200); setInterval(cropTick, 1000); setTimeout(reveal, 6000);
    if (process.env.REDSTONE_DEBUG && process.env.REDSTONE_SHOTS) setTimeout(async () => {   // e.g. "recurring:light,plan:notebook": capture synthetic-data pages for visual checks
      for (const spec of process.env.REDSTONE_SHOTS.split(',')) {
        const [route, theme] = spec.split(':');
        try {
          await viewerView.webContents.executeJavaScript(`(async () => { RS.theme.set(${JSON.stringify(theme || 'light')}); RS.nav.go(${JSON.stringify(route)}); await new Promise(r => setTimeout(r, 1800)); if (${JSON.stringify(route)} === 'categories') { const x = document.querySelector('#page-categories .xp'); x && x.click(); } await new Promise(r => setTimeout(r, 700)); })()`);
          const img = await viewerView.webContents.capturePage(); fs.writeFileSync(path.join(app.getPath('userData'), 'shot-' + route + '-' + (theme || 'light') + '.png'), img.toPNG()); log('shot ' + route + ':' + theme + ' ' + img.getSize().width + 'x' + img.getSize().height);
        } catch (e) { log('shot failed ' + spec + ' ' + e.message); }
      }
    }, 5000);
  });
  app.on('window-all-closed', () => app.quit());
}
