// Runs on redfcuonline.org. Fetches accounts + transactions from the site's own JSON API using your
// existing logged-in session (same origin), when the background worker asks. Reads nothing else.
const DAYS = 90;
const API = location.origin + '/nxg-olb-bff/live/ui/v1';

async function get(url) {
  const r = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } });
  return { status: r.status, text: await r.text() };
}

async function grab() {
  const acc = await get(API + '/accounts');
  let accounts;
  try { accounts = JSON.parse(acc.text); } catch { accounts = null; }
  if (!Array.isArray(accounts)) {
    throw new Error(acc.status === 401 || acc.status === 403 || acc.status === 0
      ? 'Session expired. Log in to redfcuonline.org again.'
      : `Accounts request failed (HTTP ${acc.status}). The bank may have changed its API.`);
  }
  const end = new Date(), start = new Date(end.getTime() - DAYS * 864e5);
  const iso = d => d.toISOString().slice(0, 10);
  const formats = [d => iso(d), d => d.toISOString(), d => iso(d) + 'T00:00:00.000Z'];
  const out = { fetchedAt: new Date().toISOString(), days: DAYS, accounts: [] };
  for (const a of accounts) {
    let txns = [], ok = false, last = null;
    for (const f of formats) {
      const q = new URLSearchParams({ includeTnum: 'false', startDate: f(start), endDate: f(end) });
      last = await get(`${API}/accounts/${encodeURIComponent(a.id)}/transactions?${q}`);
      if (last.status === 200) {
        try { txns = JSON.parse(last.text).transactions || []; ok = true; break; } catch {}
      }
    }
    if (!ok) throw new Error(`Transactions failed for ${a.displayAccountNumber || 'an account'} (HTTP ${last && last.status}).`);
    out.accounts.push({ account: a, transactions: txns });
  }
  return out;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'grab') {
    grab().then(data => sendResponse({ ok: true, data }), e => sendResponse({ ok: false, error: String(e.message || e) }));
    return true; // async response
  }
});

// While a bank tab is open, nudge the background worker every 3s so it can check for refresh requests.
setInterval(() => { try { chrome.runtime.sendMessage({ type: 'tick' }).catch(() => {}); } catch {} }, 3000);
