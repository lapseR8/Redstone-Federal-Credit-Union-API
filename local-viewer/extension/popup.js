const $ = id => document.getElementById(id);
const say = t => { $('msg').textContent = t; };
chrome.storage.local.get({ token: '', autoMinutes: 0 }).then(s => { $('token').value = s.token; $('auto').value = s.autoMinutes; });
$('save').onclick = async () => {
  await chrome.storage.local.set({ token: $('token').value.trim(), autoMinutes: Math.max(0, parseInt($('auto').value, 10) || 0) });
  say('Saved.');
};
$('now').onclick = async () => {
  say('Updating…');
  const r = await chrome.runtime.sendMessage({ type: 'syncNow' });
  say(r && r.ok ? 'Done. Check the viewer.' : 'Failed: ' + ((r && r.error) || 'unknown'));
};
