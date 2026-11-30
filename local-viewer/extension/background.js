const SERVER = 'http://127.0.0.1:8765';
let busy = false;

async function settings() {
  const s = await chrome.storage.local.get({ token: '', autoMinutes: 0, lastSync: 0 });
  return s;
}

async function api(path, token, body) {
  const r = await fetch(SERVER + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'X-Token': token, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Local server said HTTP ${r.status} (check the token)`);
  return r.json();
}

async function sync(token) {
  const tabs = await chrome.tabs.query({ url: 'https://www.redfcuonline.org/*' });
  if (!tabs.length) {
    await api('/api/error', token, { message: 'Open and log in to redfcuonline.org in this browser first.' });
    return { ok: false, error: 'No bank tab open' };
  }
  let res;
  try { res = await chrome.tabs.sendMessage(tabs[0].id, { type: 'grab' }); }
  catch { res = { ok: false, error: 'Bank tab not ready. Reload it and try again.' }; }
  if (res && res.ok) {
    await api('/api/data', token, res.data);
    await chrome.storage.local.set({ lastSync: Date.now() });
    return { ok: true };
  }
  await api('/api/error', token, { message: (res && res.error) || 'Unknown error' });
  return { ok: false, error: res && res.error };
}

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const { token, autoMinutes, lastSync } = await settings();
    if (!token) return;
    const { refresh } = await api('/api/poll', token);
    const autoDue = autoMinutes > 0 && Date.now() - lastSync > autoMinutes * 60000;
    if (refresh || autoDue) await sync(token);
  } catch (e) { /* local server not running: stay quiet */ }
  finally { busy = false; }
}

chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
  if (msg.type === 'tick') { tick(); return; }
  if (msg.type === 'syncNow') {
    (async () => {
      const { token } = await settings();
      if (!token) return sendResponse({ ok: false, error: 'Paste the token first.' });
      try { sendResponse(await sync(token)); } catch (e) { sendResponse({ ok: false, error: String(e.message || e) }); }
    })();
    return true;
  }
});
