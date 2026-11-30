// Icons: one outline icon per parent category (drawn for this app, 20x20, 1.5 stroke, currentColor) plus brand glyphs
// for recognizable subscriptions (brands.js, Font Awesome Free, CC BY 4.0).
(function (RS) {
  const NS = 'http://www.w3.org/2000/svg';
  // markup is trusted constants only (never user data)
  const P = {
    'Food & Dining': '<path d="M5.2 3v4.4a1.8 1.8 0 0 0 3.6 0V3M7 3v14"/><path d="M14.6 3c-1.8 1.4-2.6 3.3-2.6 5.6V11h2.6M14.6 3v14"/>',
    'Shopping': '<path d="M4.5 7h11l-.8 9.5H5.3z"/><path d="M7.5 7V6a2.5 2.5 0 0 1 5 0v1"/>',
    'Auto & Transport': '<path d="M3.5 12.5V10L5 6.5h10L16.5 10v2.5"/><path d="M3.5 12.5h13V15h-13zM6 15v1.5M14 15v1.5M3.8 10h12.4"/>',
    'Income': '<path d="M3.5 6h13v8h-13z"/><circle cx="10" cy="10" r="1.9"/><path d="M6 10h.01M14 10h.01"/>',
    'Fees & Charges': '<path d="M5 3h10v14l-2-1.2-1.5 1.2L10 15.8 8.5 17l-1.5-1.2L5 17z"/><path d="M7.5 7h5M7.5 10h5"/>',
    'Pets': '<circle cx="5.3" cy="9.3" r="1.3"/><circle cx="8.2" cy="6.2" r="1.3"/><circle cx="11.8" cy="6.2" r="1.3"/><circle cx="14.7" cy="9.3" r="1.3"/><path d="M10 11.6c-2.3 0-3.9 1.5-3.9 2.9 0 1.1.9 1.7 1.9 1.7.8 0 1.2-.4 2-.4s1.2.4 2 .4c1 0 1.9-.6 1.9-1.7 0-1.4-1.6-2.9-3.9-2.9z"/>',
    'Investments': '<path d="M3.5 16.5h13M5 13.2l3.4-3.6 2.6 2.4 4.5-5.5M12.3 6.5h3.2v3.2"/>',
    'Entertainment': '<circle cx="10" cy="10" r="6.5"/><path d="M8.5 7.4v5.2l4.2-2.6z"/>',
    'Bills & Utilities': '<path d="M10 3a4.5 4.5 0 0 0-2.5 8.2V13h5v-1.8A4.5 4.5 0 0 0 10 3z"/><path d="M8 15.2h4M8.8 17h2.4"/>',
    'Health & Fitness': '<path d="M10 16.5S3.5 12.7 3.5 8.2a3.2 3.2 0 0 1 6.5-.9 3.2 3.2 0 0 1 6.5.9c0 4.5-6.5 8.3-6.5 8.3z"/>',
    'Home': '<path d="M3.5 9.5 10 4l6.5 5.5M5.5 8.4V16h9V8.4M8.5 16v-4h3v4"/>',
    'Personal Care': '<path d="M9 3.5l1.2 3.3 3.3 1.2-3.3 1.2L9 12.5 7.8 9.2 4.5 8l3.3-1.2zM14.8 12l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
    'Travel': '<path d="M16.5 3.5 3.5 9l4.6 2 2 4.5z"/><path d="M8.1 11l8.4-7.5"/>',
    'Gifts & Donations': '<path d="M4 8h12v3H4zM5 11h10v6H5zM10 8v9"/><path d="M10 8C9 5.4 6 5.4 6 7.2 6 8.2 7.5 8 10 8zM10 8c1-2.6 4-2.6 4-.8 0 1-1.5.8-4 .8z"/>',
    'Education': '<path d="M2.5 8 10 4.5 17.5 8 10 11.5z"/><path d="M5.5 9.7V13c0 1 2 2 4.5 2s4.5-1 4.5-2V9.7M17.5 8v4.5"/>',
    'Financial': '<path d="M3.5 8 10 4l6.5 4z"/><path d="M5 9.5v5M8 9.5v5M12 9.5v5M15 9.5v5M3.5 16.5h13"/>',
    'Taxes': '<path d="M5.5 3h6l3 3v11h-9z"/><path d="M11 3v3h3M8 13l4-4M8.3 9.6h.01M11.7 12.6h.01"/>',
    'Business Services': '<path d="M3.5 7h13v9h-13zM7.5 7V5.5h5V7M3.5 11h13"/>',
    'Transfer': '<path d="M4 7h11m0 0-2.5-2.5M15 7l-2.5 2.5M16 13H5m0 0 2.5-2.5M5 13l2.5 2.5"/>',
    'Uncategorized': '<path d="M3.5 10.2V4.5h5.7l7.3 7.3-5.7 5.7z"/><path d="M7 8h.01"/>',
    // interface icons
    'sliders': '<path d="M4 6h5M13 6h3M4 14h2M10 14h6"/><circle cx="11" cy="6" r="1.8"/><circle cx="8" cy="14" r="1.8"/>',
    'calendar': '<rect x="3.5" y="4.5" width="13" height="12" rx="2"/><path d="M3.5 8.5h13M7 3v3M13 3v3"/>',
    'plus': '<path d="M10 4.5v11M4.5 10h11"/>',
    'trash': '<path d="M4.5 6h11M8 6V4.5h4V6M6 6l.7 10h6.6L14 6"/>',
    'piggy': '<ellipse cx="10" cy="5.8" rx="5.5" ry="2.3"/><path d="M4.5 5.8v4.1c0 1.3 2.5 2.3 5.5 2.3s5.5-1 5.5-2.3V5.8M4.5 9.9v4c0 1.3 2.5 2.3 5.5 2.3s5.5-1 5.5-2.3v-4"/>',   // a stack of coins
    'edit': '<path d="M12.5 4.5l3 3L7.5 15.5l-3.5.5.5-3.5z"/>',
    'repeat': '<path d="M4 9V7.5A2.5 2.5 0 0 1 6.5 5H15m0 0-2-2m2 2-2 2M16 11v1.5a2.5 2.5 0 0 1-2.5 2.5H5m0 0 2 2m-2-2 2-2"/>',
  };
  const wrap = inner => `<svg class="ic" viewBox="0 0 20 20" aria-hidden="true">${inner}</svg>`;

  function el(markup) { const t = document.createElement('template'); t.innerHTML = markup; return t.content.firstChild; }
  const cache = {};
  function icon(name) { return el(wrap(P[name] || P['Uncategorized'])); }
  function brandFor(desc) {
    const d = RS.cats.normalize(desc);
    return (RS.brands || []).find(b => b.re.test(d)) || null;
  }
  // Brand glyphs are drawn as a CSS mask over a currentColor background: it paints reliably at any size and follows the theme's text color.
  function brandEl(b) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.vb}"><path d="${b.d}"/></svg>`, url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    const s = document.createElement('span'); s.className = 'brand'; s.setAttribute('aria-hidden', 'true');
    s.style.webkitMaskImage = url; s.style.maskImage = url; return s;
  }
  // A square tile for a merchant/category: the brand's glyph when we recognize it, otherwise the category icon.
  // opts: { desc, parent, hue }
  function tile(opts) {
    const b = opts.desc ? brandFor(opts.desc) : null, t = document.createElement('span');
    t.setAttribute('aria-hidden', 'true');
    if (b) { t.className = 'tile is-brand'; t.title = b.name; t.append(brandEl(b)); return t; }
    t.className = 'tile' + (opts.hue == null ? ' is-none' : '');
    if (opts.hue != null) t.style.cssText = `--h:${opts.hue}`;
    t.append(icon(opts.parent || 'Uncategorized')); return t;
  }
  RS.icons = { icon, tile, brandFor, names: Object.keys(P) };
})(window.RS = window.RS || {});
