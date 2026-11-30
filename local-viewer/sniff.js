// Endpoint sniffer. Paste in the console of your logged-in redfcuonline.org tab (top context), THEN click
// around (open an account, open its transaction history). Afterwards run:  copy(JSON.stringify(__rs, null, 1))
// It hooks this page AND any same-origin iframes. It records only: method, URL path, query parameter NAMES
// (values dropped), status, and JSON key NAMES. No balances, amounts, descriptions, tokens or cookies.
(() => {
  window.__rs = []; window.__hooked = new WeakSet();
  const keys = (v, d = 0) => v && typeof v === 'object' && d < 3
    ? (Array.isArray(v) ? [keys(v[0], d + 1)] : Object.fromEntries(Object.keys(v).slice(0, 40).map(k => [k, keys(v[k], d + 1)])))
    : typeof v;
  const rec = (where, method, url, status, body) => {
    try {
      const u = new URL(url, location.href);
      let shape = null;
      try { shape = keys(JSON.parse(body)); } catch {}
      __rs.push({ where, method, path: u.pathname, params: [...u.searchParams.keys()], status, shape });
    } catch {}
  };
  const hook = (w, where) => {
    try {
      if (__hooked.has(w)) return; __hooked.add(w);
      const f = w.fetch;
      w.fetch = async function (input, init) {
        const r = await f.apply(this, arguments);
        r.clone().text().then(t => rec(where, (init && init.method) || (input && input.method) || 'GET', (input && input.url) || String(input), r.status, t)).catch(() => {});
        return r;
      };
      const open = w.XMLHttpRequest.prototype.open;
      w.XMLHttpRequest.prototype.open = function (m, u) {
        this.addEventListener('load', () => rec(where, m, u, this.status, typeof this.response === 'string' ? this.response : ''));
        return open.apply(this, arguments);
      };
    } catch (e) { console.warn('[sniff] could not hook', where, e.message); }
  };
  const scan = () => { hook(window, 'top'); document.querySelectorAll('iframe').forEach((f, i) => f.contentWindow && hook(f.contentWindow, 'iframe' + i)); };
  scan(); setInterval(scan, 1000); // re-hook if an iframe reloads
  console.log('[sniff] recording (top + iframes). Click into an account and its transactions, then run: copy(JSON.stringify(__rs, null, 1))');
})();
