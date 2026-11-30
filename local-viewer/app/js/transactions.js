// Transactions page: search, date range, direction, account, category chips (parent, then sub-category), sorting,
// bulk categorize, CSV export. Changing a category teaches the model (see store.js).
(function (RS) {
  const { $, h, icon, money, signed, plural } = RS.util;
  const T = RS.tax, A = RS.agg;

  const PAGE = 150;
  const V = { q: '', range: '90d', from: '', to: '', acct: 'all', flow: 'all', cats: new Set(), subs: new Set(), showTransfers: false, sort: 'date-desc', limit: PAGE, sel: new Set() };
  const SORTS = {
    'date-desc': ['Newest first', (a, b) => b.ts - a.ts], 'date-asc': ['Oldest first', (a, b) => a.ts - b.ts],
    exp: ['Biggest expenses', (a, b) => a.delta - b.delta], inc: ['Biggest income', (a, b) => b.delta - a.delta],
    'desc-asc': ['Description A to Z', (a, b) => a.desc.localeCompare(b.desc)], 'desc-desc': ['Description Z to A', (a, b) => b.desc.localeCompare(a.desc)],
    'cat-asc': ['Category A to Z', (a, b) => a.catName.localeCompare(b.catName)], 'cat-desc': ['Category Z to A', (a, b) => b.catName.localeCompare(a.catName)],
  };
  const HEADER_SORT = { date: ['date-desc', 'date-asc'], desc: ['desc-asc', 'desc-desc'], cat: ['cat-asc', 'cat-desc'], amount: ['exp', 'inc'] };
  const hueStyle = hue => (hue == null ? '' : `--h:${hue}`);

  // ---- filtering ----
  function rangeBounds() {
    const t = new Date(); t.setHours(0, 0, 0, 0);
    const day = 864e5;
    if (V.range === '30d') return [+t - 30 * day, Infinity];
    if (V.range === '90d') return [+t - 90 * day, Infinity];
    if (V.range === 'year') return [+new Date(t.getFullYear(), 0, 1), Infinity];
    if (V.range === 'custom') return [V.from ? +new Date(V.from + 'T00:00:00') : -Infinity, V.to ? +new Date(V.to + 'T00:00:00') + day - 1 : Infinity];
    return [-Infinity, Infinity];
  }
  // withCats: apply category chips. withSubs: apply sub-category chips.
  function matches(t, withCats, withSubs) {
    const [lo, hi] = rangeBounds();
    if (t.ts < lo || t.ts > hi) return false;
    if (V.acct !== 'all' && t.acct !== V.acct) return false;
    if (V.flow === 'in' && t.delta <= 0) return false;
    if (V.flow === 'out' && t.delta >= 0) return false;
    if (t.transfer && !V.showTransfers && !V.cats.has(t.parent)) return false;   // picking the Transfer chip shows them
    if (withCats && V.cats.size && !V.cats.has(t.parent)) return false;
    if (withSubs && V.subs.size && !V.subs.has(t.cat)) return false;
    if (V.q) {
      const hay = `${t.desc} ${t.catName} ${t.parent} ${t.acctName} ${Math.abs(t.delta).toFixed(2)}`.toLowerCase();
      for (const w of V.q.toLowerCase().split(/\s+/).filter(Boolean)) if (!hay.includes(w)) return false;
    }
    return true;
  }
  const filtered = () => RS.store.txns.filter(t => matches(t, true, true)).sort((a, b) => SORTS[V.sort][1](a, b) || b.ts - a.ts || (a.key < b.key ? -1 : 1));

  // ---- rendering ----
  function renderControls() {
    document.querySelectorAll('#rangeSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.range === V.range)));
    document.querySelectorAll('#flowSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.flow === V.flow)));
    $('customRange').hidden = V.range !== 'custom';
    $('from').value = V.from; $('to').value = V.to;
    $('sortSel').value = V.sort;
    $('xferBtn').setAttribute('aria-pressed', String(V.showTransfers)); $('xferBtn').textContent = V.showTransfers ? 'Transfers shown' : 'Transfers hidden';
    const accts = RS.store.accounts;
    $('acctWrap').hidden = accts.length < 2;
    const sel = $('acct');
    if (sel.options.length !== accts.length + 1) sel.replaceChildren(h('option', { value: 'all' }, 'All accounts'), ...accts.map(a => h('option', { value: a.id }, a.name + (a.mask ? ' ' + a.mask : ''))));
    sel.value = V.acct;
    const [col, dir] = ({ 'date-desc': ['date', 'descending'], 'date-asc': ['date', 'ascending'], 'desc-asc': ['desc', 'ascending'], 'desc-desc': ['desc', 'descending'],
      'cat-asc': ['cat', 'ascending'], 'cat-desc': ['cat', 'descending'], exp: ['amount', 'ascending'], inc: ['amount', 'descending'] })[V.sort];
    for (const th of document.querySelectorAll('#tx th[aria-sort]')) th.setAttribute('aria-sort', th.querySelector('button').dataset.sort === col ? dir : 'none');
  }

  const chip = (label, hue, count, pressed, onclick, extra) => h('button', { class: 'chip' + (extra ? ' ' + extra : ''), type: 'button', 'aria-pressed': String(pressed), onclick },
    hue === undefined ? null : h('span', { class: 'dot' + (hue == null ? ' is-none' : ''), style: hueStyle(hue) }), label, count == null ? null : h('span', { class: 'n' }, count));

  function renderChips() {
    const counts = new Map(), spend = new Map();
    for (const t of RS.store.txns) if (matches(t, false, false)) { counts.set(t.parent, (counts.get(t.parent) || 0) + 1); spend.set(t.parent, (spend.get(t.parent) || 0) + Math.abs(t.delta)); }
    const ids = [...new Set([...counts.keys(), ...V.cats])].sort((a, b) => (a === 'Uncategorized') - (b === 'Uncategorized') || (spend.get(b) || 0) - (spend.get(a) || 0));
    const chips = ids.map(id => { const P = T.parentByName[id]; return chip(id, P ? P.hue : null, counts.get(id) || 0, V.cats.has(id), () => { V.cats.has(id) ? V.cats.delete(id) : V.cats.add(id); V.subs.clear(); V.limit = PAGE; render(); }); });
    if (V.cats.size) chips.push(chip('Clear categories', undefined, null, false, () => { V.cats.clear(); V.subs.clear(); render(); }, 'is-clear'));
    $('chips').replaceChildren(...chips);

    // sub-categories of the one selected parent
    const sc = $('subchips');
    if (V.cats.size === 1) {
      const P = T.parentByName[[...V.cats][0]], sub = new Map();
      for (const t of RS.store.txns) if (t.parent === P.name && matches(t, false, false)) sub.set(t.cat, (sub.get(t.cat) || 0) + 1);
      const subs = [...sub.entries()].sort((a, b) => b[1] - a[1]);
      sc.hidden = subs.length < 2;
      sc.replaceChildren(...subs.map(([id, n]) => chip(T.of(id).name, P.hue, n, V.subs.has(id), () => { V.subs.has(id) ? V.subs.delete(id) : V.subs.add(id); V.limit = PAGE; render(); })));
    } else { sc.hidden = true; V.subs.clear(); }
  }

  function renderSummary(list) {
    const { inc, out, net } = A.totals(list);
    const total = RS.store.txns.length;
    const stat = (k, v, cls) => h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v ' + (cls || '') }, v));
    $('summary').replaceChildren(
      stat('Showing', list.length === total ? plural(total, 'transaction') : `${list.length.toLocaleString()} of ${total.toLocaleString()}`),
      stat('Money in', money(inc), inc > 0 ? 'pos' : ''), stat('Money out', money(out), ''), stat('Net', signed(net), net > 0 ? 'pos' : net < 0 ? 'neg' : ''));
  }

  function dateLabel(d) { const y = d.getFullYear() !== new Date().getFullYear(); return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: y ? 'numeric' : undefined }); }

  function pill(t) {
    const guess = t.review;
    const b = h('button', { class: 'pill' + (t.hue == null ? ' is-none' : '') + (guess ? ' is-guess' : ''), type: 'button', style: hueStyle(t.hue), 'aria-haspopup': 'menu',
      title: t.incomeMiss ? 'Money came in but this is not an income category. Pick a category to confirm or fix it.' : guess ? 'Automatic guess. Pick a category to confirm or fix it; it teaches future matches.' : '', 'aria-label': `Category: ${t.catName}${guess ? ' (guess)' : ''}. Change` },
      h('span', { class: 'dot' }), h('span', { class: 't' }, t.catName), t.edited ? h('span', { class: 'edited', title: 'Set by you' }, '✎') : null);
    b.addEventListener('click', () => openMenu(b, [t.key], t));
    return b;
  }

  function renderRows(list) {
    const multi = RS.store.accounts.length > 1;
    const rows = list.slice(0, V.limit).map(t => {
      const cb = h('input', { type: 'checkbox', 'aria-label': `Select ${t.desc || 'transaction'}` });
      cb.checked = V.sel.has(t.key);
      cb.addEventListener('change', () => { cb.checked ? V.sel.add(t.key) : V.sel.delete(t.key); tr.classList.toggle('is-sel', cb.checked); renderBulk(); });
      const tr = h('tr', { class: V.sel.has(t.key) ? 'is-sel' : '' },
        h('td', { class: 'c-sel' }, cb),
        h('td', { class: 'c-date' }, dateLabel(t.date)),
        h('td', { class: 'c-desc' }, h('div', { class: 'desc', title: t.desc }, t.desc || '(no description)'), multi ? h('div', { class: 'sub' }, t.acctName + (t.mask ? ' ' + t.mask : '')) : null),
        h('td', { class: 'c-cat' }, pill(t)),
        h('td', { class: 'c-amt' }, h('span', { class: 'amt' + (t.delta > 0 ? ' pos' : '') }, signed(t.delta))),
        h('td', { class: 'c-bal' }, h('span', { class: 'bal' }, money(t.balance))));
      return tr;
    });
    $('rows').replaceChildren(...rows);
    $('selAll').checked = list.length > 0 && list.every(t => V.sel.has(t.key));

    const empty = $('empty'), more = $('more'), noData = RS.store.txns.length === 0;
    $('tx').hidden = noData || list.length === 0;
    empty.hidden = !(noData || list.length === 0);
    if (noData) RS.ui.emptyNoData(empty);
    else if (!list.length) empty.replaceChildren(h('h2', null, 'No transactions match'), h('p', null, 'Try a wider date range or fewer filters.'), h('div', { class: 'actions' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: clearFilters }, 'Clear filters')));
    more.hidden = list.length <= V.limit;
    if (!more.hidden) more.replaceChildren(h('button', { class: 'btn', type: 'button', onclick: () => { V.limit += PAGE; render(); } }, `Show ${Math.min(PAGE, list.length - V.limit)} more (${(list.length - V.limit).toLocaleString()} remaining)`));
  }

  function renderBulk() { const n = V.sel.size; $('bulk').hidden = n === 0 || $('page-transactions').hidden; $('bulkCount').textContent = `${plural(n, 'transaction')} selected`; }

  function render() {
    const list = filtered();
    { const shown = new Set(list.map(t => t.key)); for (const k of V.sel) if (!shown.has(k)) V.sel.delete(k); }   // never act on rows you can no longer see
    renderControls(); renderChips(); renderSummary(list); renderRows(list); renderBulk();
    $('exportBtn').disabled = list.length === 0;
    RS.ui.visible = list;
  }
  function clearFilters() { Object.assign(V, { q: '', range: '90d', from: '', to: '', acct: 'all', flow: 'all', showTransfers: false }); V.cats.clear(); V.subs.clear(); $('q').value = ''; V.limit = PAGE; render(); }

  // ---- category menu: grouped by parent, searchable (single transaction or a selection) ----
  const menu = $('menu');
  let menuCtx = null;
  function closeMenu() { menu.hidden = true; menuCtx = null; }
  function openMenu(anchor, keys, t) {
    if (!t && keys.length === 1) t = RS.store.byKey.get(keys[0]) || null;     // the bulk bar passes no transaction; with one selected, look it up
    if (keys.length === 1 && !t) return;
    const current = keys.length === 1 ? t.cat : null;
    const ruleCount = t && t.mkey ? RS.store.txns.filter(x => x.mkey === t.mkey).length : 0;
    const ruleBox = keys.length === 1 && t.mkey ? h('input', { type: 'checkbox', id: 'ruleBox' }) : null;
    if (ruleBox) ruleBox.checked = true;
    const choose = id => {
      const pin = ruleBox && ruleBox.checked, c = T.of(id);
      RS.store.setCategory(keys, id, pin);
      RS.ui.toast(pin ? `${t.mkey} → ${c.name}: ${plural(ruleCount, 'transaction')}, and future ones` : `${plural(keys.length, 'transaction')} → ${c.name}. Learned.`); closeMenu();
    };
    const search = h('input', { class: 'menu-search', type: 'search', placeholder: 'Find a category', 'aria-label': 'Find a category', autocomplete: 'off' });
    const list = h('div', { class: 'menu-list' });
    const fill = q => {
      const rows = [];
      for (const P of T.parents) {
        if (P.name === 'Uncategorized') continue;
        const cs = P.cats.filter(c => !q || (c.name + ' ' + P.name).toLowerCase().includes(q));
        if (!cs.length) continue;
        rows.push(h('div', { class: 'head' }, P.name));
        for (const c of cs) rows.push(h('button', { class: 'item', type: 'button', role: 'menuitem', onclick: () => choose(c.id) }, h('span', { class: 'dot', style: hueStyle(c.hue) }), c.name, current === c.id ? icon('i-check') : null));
      }
      if (!q || 'uncategorized'.includes(q)) rows.push(h('div', { class: 'head' }, 'Other'), h('button', { class: 'item', type: 'button', role: 'menuitem', onclick: () => choose(T.NONE) }, h('span', { class: 'dot is-none' }), 'Uncategorized', current === T.NONE ? icon('i-check') : null));
      if (!rows.length) rows.push(h('div', { class: 'head' }, 'No matching category'));
      list.replaceChildren(...rows);
    };
    fill(''); search.addEventListener('input', () => fill(search.value.trim().toLowerCase()));
    const edited = RS.store.txns.some(x => keys.includes(x.key) && x.edited);
    menu.replaceChildren(
      h('div', { class: 'head top' }, keys.length === 1 ? `Category for “${t.desc || 'transaction'}”` : `Category for ${plural(keys.length, 'transaction')}`),
      search, list,
      edited ? h('button', { class: 'item', type: 'button', role: 'menuitem', onclick: () => { RS.store.resetCategory(keys); RS.ui.toast('Back to automatic'); closeMenu(); } }, 'Reset to automatic') : null,
      ruleBox ? h('label', { class: 'rule' }, ruleBox, h('span', null, `Always use this for “${t.mkey}” (${plural(ruleCount, 'transaction')})`)) : null);
    menu.hidden = false; menuCtx = anchor;
    const r = anchor.getBoundingClientRect(), mh = menu.offsetHeight, mw = menu.offsetWidth;
    const top = r.bottom + 6 + mh > innerHeight - 8 ? Math.max(8, r.top - mh - 6) : r.bottom + 6;
    menu.style.top = top + 'px'; menu.style.left = Math.max(8, Math.min(r.left, innerWidth - mw - 8)) + 'px';
    search.focus();
  }
  RS.ui.openCategoryMenu = openMenu;
  document.addEventListener('mousedown', e => { if (!menu.hidden && !menu.contains(e.target) && !(menuCtx && menuCtx.contains(e.target))) closeMenu(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (!menu.hidden) { const a = menuCtx; closeMenu(); a && a.focus(); } else if (V.sel.size) { V.sel.clear(); render(); } }
    if (e.key === '/' && !$('page-transactions').hidden && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $('q').focus(); }
    if (!menu.hidden && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault(); const it = [...menu.querySelectorAll('.item')], i = it.indexOf(document.activeElement);
      it[(i + (e.key === 'ArrowDown' ? 1 : -1) + it.length) % it.length].focus();
    }
  });

  // ---- CSV export of what is shown ----
  function exportCsv() {
    // Text cells starting with = + - @ are prefixed with ' so spreadsheets don't run them as formulas; numbers are left alone.
    const esc = (v, text) => { let s = String(v ?? ''); if (text && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = [['Date', 'Description', 'Account', 'Parent category', 'Category', 'Amount', 'Balance'].join(',')];
    for (const t of RS.ui.visible) lines.push([esc(`${t.date.getFullYear()}-${String(t.date.getMonth() + 1).padStart(2, '0')}-${String(t.date.getDate()).padStart(2, '0')}`), esc(t.desc, true), esc(t.acctName, true), esc(t.parent, true), esc(t.catName, true), esc(t.delta.toFixed(2)), esc(Number.isFinite(t.balance) ? t.balance.toFixed(2) : '')].join(','));
    const a = h('a', { href: URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/csv' })), download: `transactions-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---- wiring ----
  RS.txPage = {
    init() {
      $('sortSel').replaceChildren(...Object.entries(SORTS).map(([k, [label]]) => h('option', { value: k }, label)));
      let t; $('q').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { V.q = e.target.value.trim(); V.limit = PAGE; render(); }, 120); });
      document.querySelectorAll('#rangeSeg button').forEach(b => b.addEventListener('click', () => { V.range = b.dataset.range; V.limit = PAGE; render(); }));
      document.querySelectorAll('#flowSeg button').forEach(b => b.addEventListener('click', () => { V.flow = b.dataset.flow; V.limit = PAGE; render(); }));
      $('from').addEventListener('change', e => { V.from = e.target.value; render(); }); $('to').addEventListener('change', e => { V.to = e.target.value; render(); });
      $('acct').addEventListener('change', e => { V.acct = e.target.value; render(); });
      $('sortSel').addEventListener('change', e => { V.sort = e.target.value; render(); });
      $('xferBtn').addEventListener('click', () => { V.showTransfers = !V.showTransfers; render(); });
      document.querySelectorAll('#tx th button[data-sort]').forEach(b => b.addEventListener('click', () => { const [a, z] = HEADER_SORT[b.dataset.sort]; V.sort = V.sort === a ? z : a; render(); }));
      $('selAll').addEventListener('change', e => { for (const t of RS.ui.visible) e.target.checked ? V.sel.add(t.key) : V.sel.delete(t.key); render(); });
      $('bulkClear').addEventListener('click', () => { V.sel.clear(); render(); });
      $('bulkSet').addEventListener('click', e => openMenu(e.currentTarget, [...V.sel], null));
      $('exportBtn').addEventListener('click', exportCsv);
      RS.store.subscribe(() => { if ($('page-transactions').hidden) return; const live = new Set(RS.store.txns.map(t => t.key)); for (const k of V.sel) if (!live.has(k)) V.sel.delete(k); render(); });
      render();
    },
    // Open with filters from another page, e.g. { parent: 'Food & Dining', from: Date, to: Date }.
    show(f = {}) {
      V.q = ''; $('q').value = ''; V.acct = 'all'; V.flow = f.flow || 'all'; V.showTransfers = false; V.cats.clear(); V.subs.clear(); V.limit = PAGE; V.sel.clear();
      if (f.parent) V.cats.add(f.parent);
      if (f.cat) V.subs.add(f.cat);
      if (f.from || f.to) { V.range = 'custom'; const iso = d => (d ? new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) : ''); V.from = iso(f.from); V.to = iso(f.to); }
      else if (f.range) V.range = f.range;
      render();
    },
    render,
  };
  RS.ui = Object.assign(RS.ui || {}, { visible: [], h, $ });
})(window.RS = window.RS || {});
