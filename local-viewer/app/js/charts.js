// Charts: a donut and a smooth area chart, drawn as plain SVG with theme tokens. They draw in once on first view,
// highlight on hover and keyboard focus, and skip the animation under prefers-reduced-motion.
(function (RS) {
  const { h, svg, money, compact } = RS.util;
  const hueColor = hue => (hue == null ? 'var(--ink-3)' : `oklch(var(--dot-l) var(--dot-c) ${hue})`);

  // ---- donut ----
  // slices: [{ id, name, value, hue }]. Returns { el, highlight(id|null) }. opts.center: { label }, opts.onSelect(id)
  function donut(slices, opts = {}) {
    const S = 230, R = 88, W = 26, C = 2 * Math.PI * R, GAP = slices.length > 1 ? 3 : 0;
    const total = slices.reduce((a, s) => a + s.value, 0) || 1;
    const wrap = h('div', { class: 'donut' });
    const root = svg('svg', { viewBox: `0 0 ${S} ${S}`, role: 'img', 'aria-label': opts.label || 'Spending breakdown' });
    root.append(svg('circle', { cx: S / 2, cy: S / 2, r: R, class: 'donut-track', 'stroke-width': W }));
    const segs = []; let acc = 0, i = 0;
    for (const s of slices) {
      const len = Math.max(0, (s.value / total) * C - GAP);
      const c = svg('circle', { cx: S / 2, cy: S / 2, r: R, class: 'donut-seg', 'stroke-width': W, tabindex: 0, role: 'button', 'aria-label': `${s.name}: ${money(s.value)}`,
        'stroke-dasharray': `0 ${C}`, 'stroke-dashoffset': -acc, transform: `rotate(-90 ${S / 2} ${S / 2})`, style: `stroke:${hueColor(s.hue)}; transition-delay:${i * 60}ms` });
      c._final = `${len} ${C - len}`; c._slice = s;
      c.addEventListener('mouseenter', () => api.highlight(s.id)); c.addEventListener('mouseleave', () => api.highlight(null));
      c.addEventListener('focus', () => api.highlight(s.id)); c.addEventListener('blur', () => api.highlight(null));
      if (opts.onSelect) c.addEventListener('click', () => opts.onSelect(s.id));
      root.append(c); segs.push(c); acc += (s.value / total) * C; i++;
    }
    const lab = h('div', { class: 'donut-label' }, h('div', { class: 'k' }, opts.center ? opts.center.label : ''), h('div', { class: 'v num' }, money(total)));
    wrap.append(root, lab);
    const base = { k: opts.center ? opts.center.label : '', v: total };
    const api = {
      el: wrap, total,
      highlight(id) {
        segs.forEach(c => c.classList.toggle('is-dim', id != null && c._slice.id !== id));
        const s = slices.find(x => x.id === id);
        lab.querySelector('.k').textContent = s ? s.name : base.k; lab.querySelector('.v').textContent = money(s ? s.value : base.v);
        wrap.dispatchEvent(new CustomEvent('hl', { detail: id }));
      },
      draw() { requestAnimationFrame(() => requestAnimationFrame(() => segs.forEach(c => c.setAttribute('stroke-dasharray', c._final)))); },
    };
    if (RS.util.reduced()) segs.forEach(c => { c.style.transition = 'none'; c.setAttribute('stroke-dasharray', c._final); }); else api.draw();
    return api;
  }

  // ---- area chart ----
  // data: { labels: [..], series: [{ key, name, cls, values: [..] }] } ; height fixed, width follows the container.
  function monotone(pts) {   // Fritsch-Carlson monotone cubic: smooth, never overshoots below the data
    const n = pts.length; if (n < 2) return '';
    const dx = [], m = [], t = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i]; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    for (let i = 0; i < n - 1; i++) if (m[i] === 0) t[i] = t[i + 1] = 0; else { const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b; if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; } }
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < n - 1; i++) { const x0 = pts[i][0], y0 = pts[i][1], x1 = pts[i + 1][0], y1 = pts[i + 1][1], k = dx[i] / 3; d += `C${x0 + k},${y0 + t[i] * k} ${x1 - k},${y1 - t[i + 1] * k} ${x1},${y1}`; }
    return d;
  }
  function niceMax(v) { if (v <= 0) return 100; const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; }

  function areaChart(data, opts = {}) {
    const H = opts.height || 300, M = { t: 14, r: 18, b: 30, l: 52 };
    const wrap = h('div', { class: 'area' }), tip = h('div', { class: 'tip', hidden: true });
    let first = true;
    function render() {
      const W = Math.max(320, wrap.clientWidth || 640), iw = W - M.l - M.r, ih = H - M.t - M.b;
      const all = data.series.flatMap(s => s.values), max = niceMax(Math.max(...all, 0) * 1.05), n = data.labels.length;
      const X = i => M.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw), Y = v => M.t + ih - (v / max) * ih;
      const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': opts.label || 'Trend chart' });
      for (let k = 0; k <= 4; k++) {
        const v = (max / 4) * k, y = Y(v);
        root.append(svg('line', { x1: M.l, x2: W - M.r, y1: y, y2: y, class: 'grid' }));
        const t = svg('text', { x: M.l - 10, y: y + 4, class: 'axis', 'text-anchor': 'end' }); t.textContent = compact(v); root.append(t);
      }
      data.labels.forEach((l, i) => { const t = svg('text', { x: X(i), y: H - 8, class: 'axis', 'text-anchor': n === 1 ? 'middle' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle' }); t.textContent = l; root.append(t); });
      const defs = svg('defs'); root.append(defs);
      data.series.forEach((s, si) => {
        const pts = s.values.map((v, i) => [X(i), Y(v)]), line = monotone(pts);
        const gid = 'g' + si + (opts.id || '');
        defs.append(svg('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 }, svg('stop', { offset: '0%', class: 'g-top ' + s.cls }), svg('stop', { offset: '100%', class: 'g-bot ' + s.cls })));
        const area = svg('path', { d: `${line}L${pts[pts.length - 1][0]},${Y(0)}L${pts[0][0]},${Y(0)}Z`, fill: `url(#${gid})`, class: 'a-fill ' + s.cls });
        const ln = svg('path', { d: line, class: 'a-line ' + s.cls, pathLength: 1 });
        if (first && !RS.util.reduced()) { ln.classList.add('draw'); area.classList.add('fade'); ln.style.animationDelay = area.style.animationDelay = si * 140 + 'ms'; }
        root.append(area, ln);
        pts.forEach((p, i) => root.append(svg('circle', { cx: p[0], cy: p[1], r: 3.5, class: 'a-dot ' + s.cls, 'data-i': i })));
      });
      const rule = svg('line', { y1: M.t, y2: M.t + ih, class: 'rule', style: 'opacity:0' }); root.append(rule);
      const hit = svg('rect', { x: M.l, y: M.t, width: iw, height: ih, fill: 'transparent' }); root.append(hit);
      const at = e => { const r = root.getBoundingClientRect(), x = (e.clientX - r.left) * (W / r.width); return Math.max(0, Math.min(n - 1, Math.round(((x - M.l) / iw) * (n - 1)))); };
      hit.addEventListener('mousemove', e => {
        const i = at(e); rule.setAttribute('x1', X(i)); rule.setAttribute('x2', X(i)); rule.style.opacity = 1;
        root.querySelectorAll('.a-dot').forEach(d => d.classList.toggle('on', +d.dataset.i === i));
        tip.replaceChildren(h('div', { class: 'tl' }, data.labels[i]), ...data.series.map(s => h('div', { class: 'tr' }, h('span', { class: 'sw ' + s.cls }), s.name, h('b', { class: 'num' }, money(s.values[i])))));
        tip.hidden = false; const tw = tip.offsetWidth, px = X(i) / W * r(root).width; tip.style.left = Math.min(Math.max(8, px - tw / 2), r(root).width - tw - 8) + 'px'; tip.style.top = '8px';
      });
      hit.addEventListener('mouseleave', () => { rule.style.opacity = 0; tip.hidden = true; root.querySelectorAll('.a-dot.on').forEach(d => d.classList.remove('on')); });
      wrap.replaceChildren(root, tip); first = false;
    }
    const r = el => el.getBoundingClientRect();
    let raf = 0; new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { wrap.dataset.ro = (+wrap.dataset.ro || 0) + 1; if (wrap.isConnected && wrap.clientWidth) { try { render(); wrap.dataset.ok = '1'; } catch (e) { wrap.dataset.err = String(e && e.stack || e).slice(0, 200); } } }); }).observe(wrap);
    return { el: wrap, render, update(d) { data = d; first = true; render(); } };
  }

  RS.charts = { donut, areaChart, hueColor };
})(window.RS = window.RS || {});
