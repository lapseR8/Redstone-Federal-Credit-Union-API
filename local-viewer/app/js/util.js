// Shared helpers: DOM builder, money formatting, dates, motion, and the aggregate calculations the pages share.
(function (RS) {
  const U = RS.util = {};
  RS.ui = RS.ui || {};
  const $ = U.$ = id => document.getElementById(id);
  const SVGNS = 'http://www.w3.org/2000/svg';

  // h('div', {class:'x', onclick: fn}, child, 'text') -> element. Text is always set as text, never as HTML.
  U.h = (tag, props, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  };
  U.svg = (tag, attrs, ...kids) => {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, v);
    for (const kid of kids.flat()) if (kid) el.append(kid);
    return el;
  };
  U.icon = id => U.svg('svg', { class: 'ic' }, U.svg('use', { href: '#' + id }));

  const cur = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });
  const cur0 = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  U.money = n => (Number.isFinite(n) ? cur.format(n) : '—');
  U.money0 = n => (Number.isFinite(n) ? cur0.format(n) : '—');
  U.signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + cur.format(Math.abs(n));
  U.compact = n => { const a = Math.abs(n); return (n < 0 ? '−' : '') + '$' + (a >= 1e6 ? (a / 1e6).toFixed(1) + 'M' : a >= 1e3 ? (a / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'k' : Math.round(a)); };
  U.plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;

  // ---- months ----
  U.monthStart = (d, offset = 0) => new Date(d.getFullYear(), d.getMonth() + offset, 1);
  U.monthLabel = (d, long) => d.toLocaleDateString(undefined, { month: long ? 'long' : 'short', year: long ? 'numeric' : undefined });
  U.sameMonth = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
  U.now = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

  // ---- motion ----
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  U.reduced = reduce;
  // Staggered entrance for direct children of `root`: opacity + 10px rise, ~45ms apart, capped so long lists stay snappy.
  U.stagger = (root, sel) => {
    const kids = [...(sel ? root.querySelectorAll(sel) : root.children)];
    kids.forEach((el, i) => { el.style.setProperty('--i', Math.min(i, 9)); el.classList.remove('rise'); });
    if (reduce()) return;
    void root.offsetWidth;                       // restart the animation
    kids.forEach(el => el.classList.add('rise'));
  };
  // Count a number up to its value (ease-out). Only for headline figures, never for table cells.
  U.countUp = (el, to, fmt, ms = 700) => {
    if (reduce() || !Number.isFinite(to)) { el.textContent = fmt(to); return; }
    const t0 = performance.now(); cancelAnimationFrame(el._raf);
    const tick = now => { const p = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(to * e); if (p < 1) el._raf = requestAnimationFrame(tick); else el.textContent = fmt(to); };
    el._raf = requestAnimationFrame(tick);
  };

  // ---- aggregates (transfers never count as spending or income) ----
  const A = RS.agg = {};
  A.isSpend = t => t.delta < 0 && !t.transfer;
  A.isIncome = t => t.delta > 0 && !t.transfer;
  A.inMonth = (t, m) => t.ts >= +m && t.ts < +U.monthStart(m, 1);
  A.totals = list => { let inc = 0, out = 0; for (const t of list) { if (A.isIncome(t)) inc += t.delta; else if (A.isSpend(t)) out -= t.delta; } return { inc, out, net: inc - out }; };
  // [{ id, name, value, count, hue }] largest first. level: 'parent' or 'cat'.
  A.byCategory = (list, kind, level = 'parent') => {
    const m = new Map();
    for (const t of list) {
      if (!(kind === 'income' ? A.isIncome(t) : A.isSpend(t))) continue;
      const id = level === 'parent' ? t.parent : t.cat, e = m.get(id) || { id, name: level === 'parent' ? t.parent : t.catName, value: 0, count: 0, hue: t.hue, parent: t.parent };
      e.value += Math.abs(t.delta); e.count++; m.set(id, e);
    }
    return [...m.values()].sort((a, b) => b.value - a.value);
  };
  // Last `n` calendar months ending at `end` (inclusive): [{ start: Date, label, inc, out }]
  A.monthly = (txns, n, end) => {
    const out = [];
    for (let i = n - 1; i >= 0; i--) { const s = U.monthStart(end, -i); out.push({ start: s, label: U.monthLabel(s), inc: 0, out: 0 }); }
    const idx = new Map(out.map((m, i) => [m.start.getFullYear() * 12 + m.start.getMonth(), i]));
    for (const t of txns) { const i = idx.get(t.date.getFullYear() * 12 + t.date.getMonth()); if (i === undefined) continue; if (A.isIncome(t)) out[i].inc += t.delta; else if (A.isSpend(t)) out[i].out -= t.delta; }
    return out;
  };
})(window.RS = window.RS || {});
