// Theme: 'system' (follows macOS light/dark), 'light', 'dark' or 'notebook'. Loaded in <head> so the right theme is
// applied before first paint. The choice is a per-device display preference and lives in localStorage.
(function (RS) {
  const KEY = 'rs_theme', THEMES = ['system', 'light', 'dark', 'notebook'];
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const read = () => { try { const v = localStorage.getItem(KEY); return THEMES.includes(v) ? v : 'system'; } catch { return 'system'; } };
  const effective = pref => (pref === 'system' ? (mq.matches ? 'dark' : 'light') : pref);
  let pref = read();
  const apply = () => { document.documentElement.setAttribute('data-theme', effective(pref)); };
  mq.addEventListener('change', () => { if (pref === 'system') apply(); });
  apply();
  RS.theme = {
    list: THEMES, get: () => pref,
    set(p) { if (!THEMES.includes(p)) return; pref = p; try { localStorage.setItem(KEY, p); } catch {} apply(); document.dispatchEvent(new CustomEvent('themechange', { detail: effective(p) })); },
    effective: () => effective(pref),
  };
})(window.RS = window.RS || {});
