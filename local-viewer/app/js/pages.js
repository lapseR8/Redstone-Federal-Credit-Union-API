// Dashboard, Spending and Trends. Transfers between your own accounts never count as spending or income.
(function (RS) {
  const U = RS.util, { $, h, icon, money, money0, signed, compact, plural } = U, A = RS.agg, S = RS.store;
  const hueStyle = hue => (hue == null ? '' : `--h:${hue}`);
  const tile = (parent, hue, desc) => RS.icons.tile({ parent, hue, desc });
  const card = (title, right, ...body) => h('section', { class: 'card' }, h('header', { class: 'card-head' }, h('h2', null, title), right || null), ...body);
  const linkBtn = (label, onclick) => h('button', { class: 'link', type: 'button', onclick }, label, icon('i-right'));

  // The month a page opens on: the latest month that has data.
  const anchor = () => { let mx = 0; for (const t of S.txns) if (t.ts > mx) mx = t.ts; return U.monthStart(mx ? new Date(mx) : U.now()); };
  const firstMonth = () => { let mn = Infinity; for (const t of S.txns) if (t.ts < mn) mn = t.ts; return mn === Infinity ? anchor() : U.monthStart(new Date(mn)); };
  const monthTx = m => S.txns.filter(t => A.inMonth(t, m));
  const monthSpan = m => ({ from: m, to: new Date(+U.monthStart(m, 1) - 864e5) });
  const open = f => RS.nav.go('transactions', f);
  const noData = () => h('div', { class: 'card empty-page' }, h('h2', null, 'No transactions yet'), h('p', null, 'Sign in and refresh to fetch your accounts, or load sample data to look around.'),
    h('div', { class: 'actions' }, RS.ui.hasBridge() ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => RS.ui.refresh() }, 'Refresh from bank') : h('button', { class: 'btn btn-primary', type: 'button', onclick: () => S.setData(RS.demoData()) }, 'Load sample data')));

  // Top 5 categories plus "Other" for a donut (more than 5 slices stop being readable).
  function slicesOf(list, kind) {
    const cats = A.byCategory(list, kind, 'parent'), top = cats.slice(0, 5), rest = cats.slice(5);
    const slices = top.map(c => ({ id: c.id, name: c.name, value: c.value, hue: c.hue }));
    if (rest.length) slices.push({ id: '__other', name: 'Other', value: rest.reduce((a, c) => a + c.value, 0), hue: null });
    return { slices, cats };
  }
  function legend(slices, donut, total) {
    const rows = slices.map(s => h('li', { 'data-id': s.id }, h('span', { class: 'dot' + (s.hue == null ? ' is-none' : ''), style: hueStyle(s.hue) }), h('span', { class: 'nm' }, s.name), h('span', { class: 'num' }, money0(s.value))));
    const ul = h('ul', { class: 'legend' }, ...rows);
    rows.forEach(li => { li.addEventListener('mouseenter', () => donut.highlight(li.dataset.id)); li.addEventListener('mouseleave', () => donut.highlight(null)); });
    donut.el.addEventListener('hl', e => rows.forEach(li => li.classList.toggle('on', li.dataset.id === e.detail)));
    return ul;
  }
  const delta = (cur, prev, goodUp, label) => {
    if (!prev) return h('span', { class: 'delta' }, 'No prior month');
    const pct = ((cur - prev) / prev) * 100, up = pct >= 0, good = goodUp ? up : !up;
    return h('span', { class: 'delta ' + (Math.abs(pct) < 1 ? '' : good ? 'good' : 'bad') }, (up ? '↑ ' : '↓ ') + Math.abs(pct).toFixed(0) + '% vs ' + label);
  };
  const ago = (name, n) => name + ' ' + n;

  // ================= Dashboard =================
  function dashboard(animate) {
    const root = $('page-dashboard');
    if (!S.txns.length) return root.replaceChildren(noData());
    const m = anchor(), pm = U.monthStart(m, -1), cur = monthTx(m);
    // A month still in progress is compared with the same days of last month, not with all of it.
    const inProgress = U.sameMonth(m, U.now()), dayCut = inProgress ? U.now().getDate() : 31;
    const prev = monthTx(pm).filter(t => t.date.getDate() <= dayCut), c = A.totals(cur), p = A.totals(prev);
    const vsLabel = U.monthLabel(pm) + (inProgress ? ' (same days)' : '');
    const isLiability = x => /LOAN|MORTGAGE|CREDIT ?CARD|LINE ?OF ?CREDIT|HELOC/i.test(x.type), cashAccts = S.accounts.filter(x => !isLiability(x) && !x.stale);
    const cash = cashAccts.reduce((a, x) => a + (Number.isFinite(x.balance) ? x.balance : 0), 0);
    const hr = new Date().getHours(), greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    const review = RS.merchants().filter(x => x.review).length;

    const stat = (k, val, sub, cls, fmt = money) => { const v = h('div', { class: 'v num ' + (cls || ''), 'data-to': val }, fmt(val)); return h('div', { class: 'stat' }, h('div', { class: 'k' }, k), v, h('div', { class: 'sub' }, sub)); };
    const hero = h('section', { class: 'card hero' },
      stat('Cash on hand', cash, `across ${plural(cashAccts.length, 'account')}`),
      stat('Money in', c.inc, delta(c.inc, p.inc, true, vsLabel), 'pos'),
      stat('Money out', c.out, delta(c.out, p.out, false, vsLabel)),
      stat('Left over', c.net, c.net >= 0 ? 'income minus spending' : 'spending is ahead of income', c.net >= 0 ? 'pos' : 'neg', signed));

    // spend vs income donut with tabs
    let kind = 'spend';
    const body = h('div', { class: 'donut-body' });
    const tabs = h('div', { class: 'tabs', role: 'tablist' });
    const drawDonut = anim => {
      const { slices } = slicesOf(cur, kind), d = RS.charts.donut(slices, { center: { label: kind === 'spend' ? 'Total spending' : 'Total income' }, label: kind === 'spend' ? 'Spending by category' : 'Income by category', onSelect: id => id !== '__other' && open({ parent: id, ...monthSpan(m) }) });
      body.replaceChildren(d.el, slices.length ? legend(slices, d, d.total) : h('p', { class: 'muted' }, 'Nothing here this month.'));
    };
    ['spend', 'income'].forEach(k => tabs.append(h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === kind), onclick: e => { kind = k; [...tabs.children].forEach(b => b.setAttribute('aria-selected', String(b === e.currentTarget))); drawDonut(); } },
      k === 'spend' ? 'Spending' : 'Income', h('small', { class: 'num' }, money0(k === 'spend' ? c.out : c.inc)))));
    drawDonut();
    const spendVs = card('Spend vs income', linkBtn('Details', () => RS.nav.go('spending')), tabs, body);

    // 6-month trend
    const months = A.monthly(S.txns, 6, m);
    const chart = RS.charts.areaChart({ labels: months.map(x => x.label), series: [{ key: 'in', name: 'Income', cls: 's-in', values: months.map(x => x.inc) }, { key: 'out', name: 'Spending', cls: 's-out', values: months.map(x => x.out) }] }, { height: 230, id: 'dash', label: 'Income and spending, last six months' });
    const trend = card('Last six months', linkBtn('Trends', () => RS.nav.go('trends')), h('div', { class: 'key' }, h('span', { class: 'sw s-in' }), 'Income', h('span', { class: 'sw s-out' }), 'Spending'), chart.el);

    // top categories, with change vs last month
    const prevBy = new Map(A.byCategory(prev, 'spend').map(x => [x.id, x.value]));
    const top = A.byCategory(cur, 'spend').slice(0, 6), mx = top[0] ? top[0].value : 1;
    const cats = card('Where it went', linkBtn('All spending', () => RS.nav.go('spending')), top.length ? h('ul', { class: 'bars' }, ...top.map(x => h('li', null,
      h('button', { type: 'button', class: 'row-btn', onclick: () => open({ parent: x.id, ...monthSpan(m) }) },
        tile(x.name, x.hue), h('div', { class: 'grow' }, h('div', { class: 'line' }, h('span', { class: 'nm' }, x.name), h('span', { class: 'num' }, money0(x.value))),
          h('div', { class: 'bar' }, h('i', { style: `width:${(x.value / mx) * 100}%;${hueStyle(x.hue)}` })),
          h('div', { class: 'sub' }, plural(x.count, 'transaction'), prevBy.has(x.id) ? ' · ' : '', prevBy.has(x.id) ? delta(x.value, prevBy.get(x.id), false, vsLabel) : null)))))) : h('p', { class: 'muted' }, 'No spending yet this month.'));

    // recent activity
    const recent = S.txns.filter(t => !t.transfer).sort((a, b) => b.ts - a.ts).slice(0, 7);
    const act = card('Recent activity', linkBtn('All transactions', () => RS.nav.go('transactions')), h('ul', { class: 'recent' }, ...recent.map(t => h('li', null,
      tile(t.parent, t.hue, t.desc), h('div', { class: 'grow' }, h('div', { class: 'nm' }, t.desc || '(no description)'), h('div', { class: 'sub' }, t.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' · ' + t.catName)),
      h('span', { class: 'num amt' + (t.delta > 0 ? ' pos' : '') }, signed(t.delta))))));

    const nudge = review ? h('button', { class: 'nudge', type: 'button', onclick: () => RS.nav.go('categories') }, icon('i-spark'),
      h('span', null, h('b', null, `${plural(review, 'merchant')} need a category.`), ' Fix a few and the app learns them.'), icon('i-right')) : null;

    const grid = h('div', { class: 'grid dash' }, hero, spendVs, trend, cats, act);
    root.replaceChildren(h('header', { class: 'page-head' }, h('div', null, h('h1', null, greet), h('p', { class: 'lede' }, `Here's your financial overview for ${U.monthLabel(m, true)}.`))), nudge, grid);
    if (animate) { U.stagger(grid, ':scope > .card'); grid.querySelectorAll('.hero .v').forEach(v => U.countUp(v, +v.dataset.to, v.parentElement.querySelector('.k').textContent === 'Left over' ? signed : money)); }
  }

  // ================= Spending =================
  const SP = { month: null, kind: 'spend' };
  function spending(animate) {
    const root = $('page-spending');
    if (!S.txns.length) return root.replaceChildren(noData());
    const lo = firstMonth(), hi = anchor(); if (!SP.month || SP.month < lo || SP.month > hi) SP.month = hi;
    const m = SP.month, list = monthTx(m), c = A.totals(list), { slices, cats } = slicesOf(list, SP.kind);
    const stepper = h('div', { class: 'stepper' },
      h('button', { type: 'button', 'aria-label': 'Previous month', disabled: +m <= +lo, onclick: () => { SP.month = U.monthStart(m, -1); spending(false); } }, icon('i-left')),
      h('span', { class: 'cur' }, U.monthLabel(m, true)),
      h('button', { type: 'button', 'aria-label': 'Next month', disabled: +m >= +hi, onclick: () => { SP.month = U.monthStart(m, 1); spending(false); } }, icon('i-right')));
    const tabs = h('div', { class: 'tabs wide', role: 'tablist' }, ...['spend', 'income'].map(k => h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === SP.kind), onclick: () => { SP.kind = k; spending(false); } },
      k === 'spend' ? 'Spending' : 'Income', h('small', { class: 'num' }, money(k === 'spend' ? c.out : c.inc)))));
    const d = RS.charts.donut(slices, { center: { label: SP.kind === 'spend' ? 'Total spending' : 'Total income' }, label: 'Breakdown by category', onSelect: id => id !== '__other' && open({ parent: id, ...monthSpan(m) }) });
    const total = cats.reduce((a, x) => a + x.value, 0) || 1;
    const rows = cats.map(x => h('li', null, h('button', { type: 'button', class: 'row-btn', onclick: () => open({ parent: x.id, ...monthSpan(m) }) },
      tile(x.name, x.hue), h('div', { class: 'grow' }, h('div', { class: 'line' }, h('span', { class: 'nm' }, x.name), h('span', { class: 'num' }, money(x.value))),
        h('div', { class: 'bar' }, h('i', { style: `width:${(x.value / total) * 100}%;${hueStyle(x.hue)}` })), h('div', { class: 'sub' }, `${plural(x.count, 'transaction')} · ${((x.value / total) * 100).toFixed(0)}% of ${SP.kind === 'spend' ? 'spending' : 'income'}`)))));
    d.el.addEventListener('hl', e => document.querySelectorAll('#page-spending .bars li').forEach((li, i) => li.classList.toggle('on', e.detail && cats[i] && cats[i].id === e.detail)));
    const body = h('div', { class: 'split' }, h('div', { class: 'donut-col' }, d.el, h('button', { class: 'btn', type: 'button', onclick: () => open({ ...monthSpan(m), flow: SP.kind === 'spend' ? 'out' : 'in' }) }, 'View transactions')),
      rows.length ? h('div', null, h('h3', { class: 'sub-h' }, SP.kind === 'spend' ? 'Spending by category' : 'Income by category'), h('ul', { class: 'bars' }, ...rows)) : h('p', { class: 'muted' }, 'Nothing here this month.'));
    const wrap = h('div', { class: 'card tall' }, tabs, body);
    root.replaceChildren(h('header', { class: 'page-head' }, h('h1', null, 'Spending'), stepper), wrap);
    if (animate) U.stagger(root, ':scope > *'); else if (!U.reduced()) { wrap.classList.remove('rise'); }
  }

  // ================= Trends =================
  const TR = { n: 6 };
  function trends(animate) {
    const root = $('page-trends');
    if (!S.txns.length) return root.replaceChildren(noData());
    const end = anchor(), months = A.monthly(S.txns, TR.n, end), since = months[0].start, list = S.txns.filter(t => t.ts >= +since && t.ts < +U.monthStart(end, 1));
    const totals = A.totals(list), cats = A.byCategory(list, 'spend', 'parent'), tot = cats.reduce((a, x) => a + x.value, 0) || 1;
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Range' }, ...[[3, '3M'], [6, '6M'], [9, '9M'], [12, '1Y']].map(([n, l]) => h('button', { type: 'button', 'aria-pressed': String(TR.n === n), onclick: () => { TR.n = n; trends(false); } }, l)));
    const chart = RS.charts.areaChart({ labels: months.map(x => x.label), series: [{ key: 'in', name: 'Income', cls: 's-in', values: months.map(x => x.inc) }, { key: 'out', name: 'Spending', cls: 's-out', values: months.map(x => x.out) }] }, { height: 340, id: 'tr' + TR.n, label: 'Income and spending by month' });
    const left = h('div', null, h('h3', { class: 'sub-h' }, 'Income and spending'), h('p', { class: 'muted' }, `${U.monthLabel(months[0].start, true)} to ${U.monthLabel(end, true)}`),
      h('div', { class: 'key' }, h('span', { class: 'sw s-in' }), 'Income ', h('b', { class: 'num' }, money0(totals.inc)), h('span', { class: 'sw s-out' }), 'Spending ', h('b', { class: 'num' }, money0(totals.out))), chart.el);
    const right = h('div', null, h('h3', { class: 'sub-h' }, 'Where the spending went'), cats.length ? h('ul', { class: 'bars' }, ...cats.slice(0, 8).map(x => h('li', null, h('button', { type: 'button', class: 'row-btn', onclick: () => open({ parent: x.id, from: since, to: monthSpan(end).to }) },
      tile(x.name, x.hue), h('div', { class: 'grow' }, h('div', { class: 'line' }, h('span', { class: 'nm' }, x.name), h('span', { class: 'num' }, money0(x.value))),
        h('div', { class: 'bar' }, h('i', { style: `width:${(x.value / tot) * 100}%;${hueStyle(x.hue)}` })), h('div', { class: 'sub' }, `${plural(x.count, 'transaction')} · ${((x.value / tot) * 100).toFixed(0)}%`)))))) : h('p', { class: 'muted' }, 'No spending in this range.'));
    const wrap = h('div', { class: 'card tall split wide-left' }, left, right);
    root.replaceChildren(h('header', { class: 'page-head' }, h('h1', null, 'Trends'), seg), wrap, outlook());
    if (animate) U.stagger(root, ':scope > *');
  }


  // Looking ahead: tracked income and bills (confirmed, or entered under "Expected income and bills") projected month by month.
  // Spending that is not a tracked bill is assumed to stay at its recent average, so a month is never just the bills.
  function outlook() {
    const v = RS.recurring.view(S.txns, S.prefs.recurring), tracked = v.items.filter(i => !i.ended), hasIncome = tracked.some(i => i.kind === 'income');
    const addBtn = h('button', { class: 'btn', type: 'button', onclick: () => RS.expected.open(hasIncome ? 'bill' : 'income') }, icon('i-spark'), 'Add expected income or bills');
    if (!tracked.length) return h('div', { class: 'card tall outlook' }, h('header', { class: 'card-head' }, h('h2', null, 'Looking ahead'), addBtn),
      h('p', { class: 'muted' }, 'Add the paychecks and bills you expect (a new job, side income, an upcoming bill) or confirm items on Recurring, and the next six months are projected here.'));
    const base = RS.plan.baseline(S.txns, S.accounts), bills = RS.recurring.totals(tracked).bills;
    const typical = Object.values(base.items).reduce((a, b) => a + b, 0), other = Math.max(0, typical - bills);
    const rows = RS.recurring.project(tracked, 6), incomeNote = hasIncome ? null : base.income;
    const left0 = 1 - Math.min(1, new Date().getDate() / new Date(rows[0].start.getFullYear(), rows[0].start.getMonth() + 1, 0).getDate());
    const data = rows.map((r, i) => { const inc = hasIncome ? r.income : (i === 0 ? base.income * left0 : base.income), oth = i === 0 ? other * left0 : other, out = r.bills + oth; return Object.assign({}, r, { inc, oth, out, left: inc - out, label: r.start.toLocaleDateString(undefined, { month: 'short' }) }); });
    const chart = RS.charts.areaChart({ labels: data.map(x => x.label), series: [{ key: 'in', name: 'Expected income', cls: 's-in', values: data.map(x => x.inc) }, { key: 'out', name: 'Expected spending', cls: 's-out', values: data.map(x => x.out) }] }, { height: 240, id: 'ahead', label: 'Projected income and spending, next six months' });
    const tbl = h('table', null, h('thead', null, h('tr', null, h('th', null, 'Month'), h('th', null, 'Income'), h('th', null, 'Known bills'), h('th', null, 'Other spending'), h('th', null, 'Left'))),
      h('tbody', null, ...data.map((x, i) => h('tr', null, h('td', null, x.start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), i === 0 ? h('span', { class: 'est' }, ' (rest of month)') : null),
        h('td', { class: 'num' }, (x.estimated ? '~' : '') + money0(x.inc)), h('td', { class: 'num' }, money0(x.bills)), h('td', { class: 'num est' }, money0(x.oth)),
        h('td', { class: 'num' }, signed(x.left))))));
    const note = incomeNote != null ? 'No expected income entered yet, so income uses your recent monthly average. Add your paychecks for a sharper projection.' : '"~" marks income that includes an estimate. Other spending is your recent average minus the bills you track.';
    return h('div', { class: 'card tall outlook' }, h('header', { class: 'card-head' }, h('h2', null, 'Looking ahead'), addBtn), h('p', { class: 'muted' }, note), chart.el, tbl);
  }

  RS.pages = { dashboard, spending, trends };
})(window.RS = window.RS || {});
