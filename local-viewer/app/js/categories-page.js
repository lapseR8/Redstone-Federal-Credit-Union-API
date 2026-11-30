// Categories page: teach the categorizer. A review queue of merchants it is unsure about, every merchant with its
// category, and training from a categorized CSV. Each choice here pins the merchant and trains the model.
(function (RS) {
  const U = RS.util, { $, h, icon, money0, plural } = U, S = RS.store, T = RS.tax;
  const hueStyle = hue => (hue == null ? '' : `--h:${hue}`);

  // Group transactions by merchant (transfers excluded: they are never categorized by hand).
  RS.merchants = function () {
    const g = new Map();
    for (const t of S.txns) {
      if (t.transfer) continue;
      const key = t.mkey || t.desc, e = g.get(key) || { mkey: t.mkey || t.desc, desc: t.desc, count: 0, total: 0, cats: new Map(), review: false, pinned: false, edited: 0, last: 0, hint: null, txns: [] };
      e.count++; e.txns.push(t); e.total += Math.abs(t.delta); e.cats.set(t.cat, (e.cats.get(t.cat) || 0) + 1); e.review = e.review || t.review; e.incomeMiss = e.incomeMiss || t.incomeMiss; e.pinned = e.pinned || t.pinned; e.edited += t.edited ? 1 : 0; e.last = Math.max(e.last, t.ts); e.hint = e.hint || t.hint;
      g.set(key, e);
    }
    return [...g.values()].map(e => { const [cat] = [...e.cats.entries()].sort((a, b) => b[1] - a[1])[0], c = T.of(cat); return Object.assign(e, { cat, catName: c.name, parent: c.parent, hue: c.hue, mixed: e.cats.size > 1 }); })
      .sort((a, b) => b.count - a.count || b.total - a.total);
  };

  // A <select> grouped by parent category.
  function catSelect(value, onchange, placeholder) {
    const sel = h('select', { class: 'cat-select', 'aria-label': 'Category' });
    if (placeholder) sel.append(h('option', { value: '' }, placeholder));
    for (const P of T.parents) sel.append(h('optgroup', { label: P.name }, ...P.cats.map(c => h('option', { value: c.id }, c.name))));
    sel.value = value || '';
    sel.addEventListener('change', () => { if (sel.value) onchange(sel.value); });
    return sel;
  }
  const source = m => (m.pinned ? 'Pinned by you' : m.edited ? 'Corrected' : m.incomeMiss ? 'Income filed as spending' : m.review ? 'Guess' : 'Learned');

  const P = { q: '', filter: 'all', limit: 60, open: new Set() };
  // chevron that expands a merchant into its individual transactions
  const expander = m => { const open = P.open.has(m.mkey); return h('button', { class: 'xp', type: 'button', 'aria-expanded': String(open), 'aria-label': `${open ? 'Hide' : 'Show'} the ${m.count} transactions for ${m.mkey || m.desc}`, title: open ? 'Hide transactions' : 'Show every transaction',
    onclick: () => { open ? P.open.delete(m.mkey) : P.open.add(m.mkey); render(false); } }, icon('i-chevron')); };

  function render(animate) {
    const root = $('page-categories'), all = RS.merchants(), queue = all.filter(m => m.review).sort((a, b) => b.total - a.total);
    const st = RS.model.stats(S.model);
    const stat = (k, v, sub) => h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v num' }, v), h('div', { class: 'sub' }, sub));
    const last = st.sources[st.sources.length - 1];
    const head = h('header', { class: 'page-head' }, h('div', null, h('h1', null, 'Categories'), h('p', { class: 'lede' }, 'Teach the app how you categorize. Every choice here is remembered for future transactions.')),
      h('div', { class: 'head-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => $('csvIn').click() }, icon('i-upload'), 'Train from CSV')));
    const strip = h('section', { class: 'card summary4' },
      stat('Trained on', st.base ? st.base.toLocaleString() : '0', st.base ? 'labeled transactions' + (last ? ` · ${new Date(last.at).toLocaleDateString()}` : '') : 'import a categorized CSV to start'),
      stat('Merchants known', st.merchants.toLocaleString(), 'in the model'),
      stat('Your corrections', st.corrections.toLocaleString(), 'taught from this app'),
      stat('Needs review', queue.length.toLocaleString(), queue.length ? 'merchants it is unsure about' : 'all caught up'));

    // ---- review queue ----
    const rows = queue.slice(0, 15).map(m => {
      const guess = m.hint && T.byId[m.hint] ? m.hint : m.review && m.cat !== T.NONE ? m.cat : '';
      const apply = id => { S.pinMerchant(m.mkey, id); RS.ui.toast(`${m.mkey}: ${plural(m.count, 'transaction')} → ${T.of(id).name}. Learned.`); };
      const actions = h('div', { class: 'qa' }, guess ? h('button', { class: 'btn', type: 'button', title: 'Use the suggested category', onclick: () => apply(guess) }, icon('i-check'), 'Looks right') : null,
        catSelect(guess, apply, guess ? 'Change…' : 'Choose a category…'));
      return h('li', { class: 'q-wrap' }, h('div', { class: 'q' }, expander(m), RS.icons.tile({ desc: m.desc, parent: guess ? T.of(guess).parent : 'Uncategorized', hue: guess ? T.of(guess).hue : null }),
        h('div', { class: 'grow' }, h('div', { class: 'nm' }, m.mkey || m.desc), h('div', { class: 'sub', title: m.desc }, `${plural(m.count, 'transaction')} · ${money0(m.total)}${guess ? ' · suggested ' + T.of(guess).name : ''}`)), actions),
        P.open.has(m.mkey) ? h('div', { class: 'detail' }, RS.txlist.table(m.txns)) : null);
    });
    const queueCard = h('section', { class: 'card' }, h('header', { class: 'card-head' }, h('h2', null, 'Needs review'), queue.length > 15 ? h('span', { class: 'muted' }, `Showing 15 of ${queue.length}, largest first`) : null),
      queue.length ? h('ul', { class: 'queue' }, ...rows) : h('p', { class: 'muted pad' }, 'Nothing to review. New merchants it is unsure about will appear here.'));

    // ---- all merchants ----
    const list = all.filter(m => (P.filter === 'all' || (P.filter === 'pinned' && m.pinned) || (P.filter === 'review' && m.review) || (P.filter === 'learned' && !m.review && !m.pinned)) &&
      (!P.q || (m.mkey + ' ' + m.desc + ' ' + m.catName + ' ' + m.parent).toLowerCase().includes(P.q)));
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Filter merchants' }, ...[['all', 'All'], ['review', 'Needs review'], ['pinned', 'Pinned by you'], ['learned', 'Learned']].map(([k, l]) =>
      h('button', { type: 'button', 'aria-pressed': String(P.filter === k), onclick: () => { P.filter = k; P.limit = 60; render(false); } }, l)));
    const search = h('input', { type: 'search', class: 'plain', placeholder: 'Search merchants', 'aria-label': 'Search merchants', value: P.q, autocomplete: 'off' });
    let tm; search.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { P.q = search.value.trim().toLowerCase(); P.limit = 60; render(false); const s = $('page-categories').querySelector('input[type=search]'); s && s.focus(); s && s.setSelectionRange(s.value.length, s.value.length); }, 160); });
    const tr = list.slice(0, P.limit).flatMap(m => [h('tr', { class: P.open.has(m.mkey) ? 'is-open' : '' },
      h('td', { class: 'c-merchant' }, h('div', { class: 'mrow' }, expander(m), h('div', { class: 'grow' }, h('div', { class: 'nm' }, m.mkey || m.desc), h('div', { class: 'sub', title: m.desc }, m.desc)))),
      h('td', null, catSelect(m.cat, id => { S.pinMerchant(m.mkey, id); RS.ui.toast(`${m.mkey} → ${T.of(id).name}. Learned.`); })),
      h('td', { class: 'muted' }, m.mixed && !m.pinned ? 'Varies by amount' : source(m)),
      h('td', { class: 'num r' }, m.count),
      h('td', { class: 'r' }, m.pinned ? h('button', { class: 'link', type: 'button', onclick: () => { S.unpin(m.mkey); RS.ui.toast(`Unpinned ${m.mkey}`); } }, 'Unpin') : null)),
      P.open.has(m.mkey) ? h('tr', { class: 'detail-row' }, h('td', { colspan: 5 }, RS.txlist.table(m.txns))) : null].filter(Boolean));
    const table = list.length ? h('div', { class: 'table-wrap flat' }, h('table', { class: 'tx merchants' },
      h('thead', null, h('tr', null, h('th', null, 'Merchant'), h('th', null, 'Category'), h('th', null, 'Source'), h('th', { class: 'r' }, 'Txns'), h('th'))), h('tbody', null, ...tr)),
      list.length > P.limit ? h('div', { class: 'more' }, h('button', { class: 'btn', type: 'button', onclick: () => { P.limit += 60; render(false); } }, `Show more (${(list.length - P.limit).toLocaleString()} remaining)`)) : null)
      : h('p', { class: 'muted pad' }, 'No merchants match.');
    const allCard = h('section', { class: 'card' }, h('header', { class: 'card-head wrap' }, h('h2', null, 'All merchants'), h('div', { class: 'tools' }, search, seg)), table);

    const foot = st.base || st.corrections ? h('p', { class: 'foot' }, h('button', { class: 'link danger', type: 'button', onclick: () => { if (confirm('Forget everything the app has learned, including your corrections? Your pinned merchants stay until you unpin them.')) { S.resetModel(); RS.ui.toast('Learned data cleared'); } } }, 'Reset learned data')) : null;
    const grid = h('div', { class: 'stack' }, strip, queueCard, allCard);
    root.replaceChildren(head, grid, foot);
    if (animate) U.stagger(grid, ':scope > .card');
  }

  RS.catPage = { render };
})(window.RS = window.RS || {});
