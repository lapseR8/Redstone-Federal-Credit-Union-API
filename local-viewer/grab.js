// Redstone FCU local grabber (Next Gen Online Banking endpoints, found Nov 2026).
// Run this in the browser console (top context) while you are LOGGED IN at https://www.redfcuonline.org
// It calls the same JSON endpoints the site's own pages use, from inside your own session, and downloads
// "redstone-data.json". Nothing is sent anywhere except redfcuonline.org.
(async () => {
  const DAYS = 90; // history window
  const API = location.origin + '/nxg-olb-bff/live/ui/v1';
  const log = (...a) => console.log('[redstone]', ...a);
  const get = async (url) => {
    const r = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } });
    const text = await r.text();
    return { status: r.status, url, text };
  };
  const fail = (what, r) => { console.error(`[redstone] ${what}: HTTP ${r.status} ${r.url.split('?')[0]}\n` + r.text.slice(0, 300)); return new Error(what); };

  if (!/redfcuonline\.org$/.test(location.hostname)) throw new Error('Run this on www.redfcuonline.org while logged in.');

  const acc = await get(API + '/accounts');
  let accounts;
  try { accounts = JSON.parse(acc.text); } catch { throw fail('accounts parse (logged in?)', acc); }
  if (!Array.isArray(accounts)) throw fail('accounts shape', acc);
  log(accounts.length, 'accounts');

  const end = new Date(), start = new Date(end.getTime() - DAYS * 864e5);
  const iso = d => d.toISOString().slice(0, 10);
  // The exact date format the API expects wasn't captured, so try a few until one works.
  const formats = [d => iso(d), d => d.toISOString(), d => iso(d) + 'T00:00:00.000Z'];

  const out = { fetchedAt: new Date().toISOString(), days: DAYS, accounts: [] };
  for (const a of accounts) {
    let txns = [], ok = false, last;
    for (const f of formats) {
      const q = new URLSearchParams({ includeTnum: 'false', startDate: f(start), endDate: f(end) });
      last = await get(`${API}/accounts/${encodeURIComponent(a.id)}/transactions?${q}`);
      if (last.status === 200) {
        try { txns = JSON.parse(last.text).transactions || []; ok = true; break; } catch {}
      }
    }
    if (!ok) fail('transactions for ' + (a.displayAccountNumber || a.id), last);
    out.accounts.push({ account: a, transactions: txns });
    log(a.description || a.accountType, a.displayAccountNumber, txns.length, 'transactions');
  }

  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'redstone-data.json';
  link.click();
  log('downloaded redstone-data.json — open local-viewer/viewer.html and drop it in');
})().catch(e => console.error('[redstone]', e));
