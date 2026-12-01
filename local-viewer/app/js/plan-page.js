// Plan: a sandbox for "what if". Drag sliders or type exact amounts (in $ or as a % of income), and watch everything else
// react. It starts from what you really do now (your recent monthly average); nothing here changes real data.
(function (RS) {
  const U = RS.util, { $, h, icon, money, money0, signed } = U, S = RS.store, P = RS.plan, T = RS.tax, R = RS.recurring;
  const PS = { scn: null, dirty: false, unit: 'usd', loadedId: null, naming: false, mode: 'free', snap: null, snapKey: null };
  let live = null;                                   // handles to the elements that update while you drag
  const hueStyle = hue => (hue == null ? '' : `--h:${hue}`);
  const pct1 = n => (Math.round(n * 10) / 10).toString();
  const parentHue = name => { const p = T.parentByName[name]; return p ? p.hue : null; };

  // current vs plan: improvement is good for income/savings going up and spending going down
  const deltaChip = (plan, now, kind) => {
    const d = Math.round((plan - now) * 100) / 100;
    if (Math.abs(d) < 0.5) return h('span', { class: 'delta' }, 'same as now');
    const good = kind === 'spend' ? d < 0 : d > 0;
    return h('span', { class: 'delta ' + (good ? 'good' : 'bad') }, (d > 0 ? '+' : '−') + money0(Math.abs(d)) + ' a month');
  };

  function valueOf(key) { return key === 'income' ? PS.scn.income : key === 'savings' ? PS.scn.savings : (PS.scn.items[key] || 0); }

  // One adjustable row. spec: { key, name, kind: 'income'|'savings'|'spend', base, committed, tileParent, hue, removable }
  function row(spec) {
    const money$ = spec.key === 'income' || PS.unit === 'usd';
    const slider = h('input', { type: 'range', class: 'rng', min: 0, step: 5, 'aria-label': `${spec.name} per month` });
    const num = h('input', { type: 'number', class: 'plain numin-field', min: 0, inputmode: 'decimal', max: spec.key === 'income' ? P.INCOME_MAX : null, 'aria-label': `${spec.name}, ${money$ ? 'dollars' : 'percent of income'} per month` });
    const eq = h('div', { class: 'sub eq' }), chip = h('div', { class: 'dchip' }), warn = h('div', { class: 'sub warn', hidden: true });
    const tick = spec.committed > 0 ? h('span', { class: 'tick', title: `Confirmed bills: ${money0(spec.committed)} a month` }) : null;
    let max = 100, limited = false;
    // Spending and savings sliders run from 0 to your income, so the right end of the track is always 100%.
    const fit = () => { const inc = PS.scn.income; max = spec.key === 'income' ? P.INCOME_MAX : inc > 0 ? Math.max(inc, valueOf(spec.key)) : P.sliderMax(valueOf(spec.key), spec.base); slider.max = max; slider.step = 1; };
    const paint = (skipSlider, skipNum) => {
      const v = valueOf(spec.key), inc = PS.scn.income, usd = spec.key === 'income' || PS.unit === 'usd';
      if (!skipSlider) { fit(); slider.value = v; }
      slider.style.setProperty('--p', Math.min(100, (v / max) * 100) + '%'); slider.setAttribute('aria-valuetext', usd ? `${money(v)} a month` : `${pct1(P.toPct(v, inc))} percent of income`);
      if (!skipNum) num.value = usd ? (Number.isInteger(v) ? v : v.toFixed(2)) : pct1(P.toPct(v, inc));
      eq.textContent = spec.key === 'income' ? 'per month, before spending' : usd ? (inc > 0 ? `${pct1(P.toPct(v, inc))}% of income` : 'enter income for %') : `${money(v)} a month`;
      chip.replaceChildren(deltaChip(v, spec.base, spec.kind));
      if (tick) tick.style.left = Math.min(100, (spec.committed / max) * 100) + '%';
      const below = spec.committed > 0 && v + 0.005 < spec.committed;
      const msg = limited && spec.key === 'income' ? `Income tops out at ${money0(P.INCOME_MAX)} a month.` : limited ? (PS.mode === 'locked' ? 'At the limit: nothing left to take from the others.' : 'At the limit: all your income is already allocated.') : below ? `Below your confirmed bills here (${money0(spec.committed)}).` : '';
      warn.hidden = !msg; warn.textContent = msg;
    };
    // Every edit goes through the mode rules (free / locked); the gesture's starting point is kept so dragging back restores exactly.
    const commit = (want, fromNum) => {
      if (!PS.snap || PS.snapKey !== spec.key) { PS.snapKey = spec.key; PS.snap = { income: PS.scn.income, savings: PS.scn.savings, items: Object.assign({}, PS.scn.items) }; }
      const r = P.applyChange(PS.scn, PS.snap, spec.key, want, PS.mode, fromNum ? 0 : 1); PS.dirty = true; limited = r.capped;
      paint(false, fromNum && !r.capped); live.after(spec.key);
    };
    slider.addEventListener('input', () => {
      let v = +slider.value;
      if (spec.base > 0 && Math.abs(v - spec.base) <= (+slider.step || 1) * 0.6) { v = spec.base; slider.value = v; }   // dragging back to "now" lands exactly on it
      commit(v, false);
    });
    slider.addEventListener('change', () => { PS.snap = null; limited = false; paint(false, true); });
    num.addEventListener('input', () => {
      const raw = parseFloat(num.value); if (Number.isNaN(raw)) return;
      const usd = spec.key === 'income' || PS.unit === 'usd';
      commit(usd ? raw : P.fromPct(raw, PS.scn.income), true);
    });
    num.addEventListener('change', () => { PS.snap = null; });
    num.addEventListener('blur', () => { PS.snap = null; limited = false; paint(false, false); });                                   // tidy the number once you leave the field
    const tile = spec.kind === 'savings' ? h('span', { class: 'tile is-brand' }, RS.icons.icon('piggy')) : spec.kind === 'income' ? RS.icons.tile({ parent: 'Income', hue: parentHue('Income') }) : RS.icons.tile({ parent: spec.tileParent, hue: spec.hue });
    const unitWrap = h('label', { class: 'numin' }, money$ ? h('span', { class: 'pre' }, '$') : null, num, money$ ? null : h('span', { class: 'post' }, '%'));
    const el = h('div', { class: 'prow' }, tile,
      h('div', { class: 'pname' }, h('div', { class: 'nm' }, spec.name), h('div', { class: 'sub' }, spec.key === 'income' ? (spec.expected ? `expected ${money0(spec.base)}` : `now ${money0(spec.base)}`) : `now ${money0(spec.base)} a month`), spec.removable ? h('button', { class: 'link', type: 'button', onclick: () => { delete PS.scn.items[spec.key]; PS.dirty = true; render(false); } }, 'Remove') : null),
      h('div', { class: 'ptrack' }, slider, tick, warn), h('div', { class: 'pnum' }, unitWrap, eq, chip));
    paint(false, false);
    return { el, paint, key: spec.key };
  }

  function render(animate) {
    PS.snap = null; PS.snapKey = null;               // a fresh page never reuses an old drag's starting point
    const root = $('page-plan');
    if (!S.txns.length) return root.replaceChildren(h('div', { class: 'card empty-page' }, h('h2', null, 'Nothing to plan from yet'), h('p', null, 'The planner starts from your recent monthly average, so it needs some transactions first.')));
    const base = P.baseline(S.txns, S.accounts);
    // Income you told the app to expect (new job, side income) beats a backward-looking average: it is the number the plan should start from.
    const expectedInc = R.totals(R.view(S.txns, S.prefs.recurring).items.filter(i => !i.ended)).income, useExpected = expectedInc > 0;
    if (useExpected) base.income = Math.round(Math.min(expectedInc, P.INCOME_MAX) * 100) / 100;
    if (!PS.scn || (!PS.dirty && !PS.loadedId)) PS.scn = P.fromBaseline(base);
    for (const k of Object.keys(base.items)) if (!(k in PS.scn.items) && !PS.dirty) PS.scn.items[k] = base.items[k];
    const committed = R.committedByParent(R.view(S.txns, S.prefs.recurring).items);
    const rows = [row({ key: 'income', name: 'Income', kind: 'income', base: base.income, expected: useExpected }), row({ key: 'savings', name: 'Savings', kind: 'savings', base: base.savings })];
    const keys = Object.keys(PS.scn.items).sort((a, b) => (base.items[b] || 0) - (base.items[a] || 0) || (PS.scn.items[b] || 0) - (PS.scn.items[a] || 0));
    const spendRows = keys.map(k => row({ key: k, name: k, kind: 'spend', base: base.items[k] || 0, committed: committed[k] || 0, tileParent: k, hue: parentHue(k), removable: !(k in base.items) }));
    const addable = T.parents.filter(p => !['Transfer', 'Income', 'Uncategorized'].includes(p.name) && !(p.name in PS.scn.items));
    const addSel = h('select', { class: 'cat-select', 'aria-label': 'Add a category to the plan' }, h('option', { value: '' }, 'Add a category…'), ...addable.map(p => h('option', { value: p.name }, p.name)));
    addSel.addEventListener('change', () => { if (addSel.value) { PS.scn.items[addSel.value] = 0; PS.dirty = true; render(false); } });

    const unitSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Show amounts as' }, ...[['usd', '$ per month'], ['pct', '% of income']].map(([k, l]) =>
      h('button', { type: 'button', 'aria-pressed': String(PS.unit === k), onclick: () => { PS.unit = k; render(false); } }, l)));
    const modeSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'How sliders affect each other' }, ...[['free', 'Free'], ['locked', 'Locked']].map(([k, l]) =>
      h('button', { type: 'button', 'aria-pressed': String(PS.mode === k), onclick: () => { PS.mode = k; PS.snap = null; render(false); } }, l)));
    const modeHint = h('p', { class: 'muted pad modehint' }, PS.mode === 'locked'
      ? 'Locked: your total stays the same. Raise one item (savings, say) and the others shrink to make room; lower it and they grow.'
      : 'Free: each item moves on its own, up to your income. Lowering one leaves blank space in the bar.');
    const left = h('section', { class: 'card' }, h('header', { class: 'card-head wrap' }, h('h2', null, 'Monthly plan'), h('div', { class: 'inline' }, modeSeg, unitSeg)), modeHint,
      PS.unit === 'pct' && PS.scn.income <= 0 ? h('p', { class: 'muted pad' }, 'Enter an income above to work in percentages.') : null,
      h('div', { class: 'plist' }, rows[0].el, rows[1].el, h('div', { class: 'psec' }, 'Spending'), ...spendRows.map(r => r.el)), h('div', { class: 'padd' }, addSel));

    // ---- live summary (updated in place while you drag) ----
    const L = {
      left: h('div', { class: 'big num' }), leftNote: h('div', { class: 'sub' }), bar: h('div', { class: 'alloc', role: 'img', 'aria-label': 'How the plan divides your income' }), barNote: h('div', { class: 'sub' }),
      compare: h('table', { class: 'cmp' }), proj: h('div', { class: 'proj' }), fit: h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => { if (P.fitToIncome(PS.scn)) { PS.dirty = true; render(false); } } }, 'Fit to income'), dirty: h('span', { class: 'muted' }),
    };
    const paintSummary = () => {
      const s = P.summary(PS.scn), over = s.left < -0.5;
      L.left.textContent = signed(Math.round(s.left * 100) / 100); L.left.className = 'big num ' + (over ? 'neg' : 'pos');
      L.fit.hidden = !over; L.leftNote.textContent = over ? `This plan spends ${money0(-s.left)} more than you bring in each month.` : s.left < 0.5 ? 'Every dollar is spoken for.' : `left each month after spending and saving (${pct1(P.toPct(s.left, s.income))}% of income).`;
      const total = Math.max(s.income, s.spend + s.savings, 1), segs = [];
      for (const [k, v] of Object.entries(PS.scn.items)) if (v > 0) segs.push([k, v, parentHue(k)]);
      segs.sort((a, b) => b[1] - a[1]);
      const mk = (label, v, cls, hue) => h('i', { class: cls, style: `width:${(v / total) * 100}%;${hueStyle(hue)}`, title: `${label}: ${money0(v)}` });
      L.bar.replaceChildren(...segs.map(([k, v, hue]) => mk(k, v, 'seg-cat', hue)), s.savings > 0 ? mk('Savings', s.savings, 'seg-sav') : '', s.left > 0.5 ? mk('Left over', s.left, 'seg-left') : '');
      L.bar.classList.toggle('is-over', over);
      L.barNote.textContent = over ? `Spending and saving add up to ${pct1((s.spend + s.savings) / Math.max(s.income, 1) * 100)}% of income.` : `${pct1(s.spendRate * 100)}% spending, ${pct1(s.savingsRate * 100)}% saving.`;
      const now = P.summary(P.fromBaseline(base));
      const line = (label, plan, was, kind) => h('tr', null, h('th', null, label), h('td', { class: 'r num' }, money0(was)), h('td', { class: 'r num strong' }, money0(plan)), h('td', { class: 'r' }, deltaChip(plan, was, kind)));
      L.compare.replaceChildren(h('thead', null, h('tr', null, h('th'), h('th', { class: 'r' }, 'Now'), h('th', { class: 'r' }, 'Plan'), h('th', { class: 'r' }, 'Change'))),
        h('tbody', null, line('Income', s.income, now.income, 'income'), line('Spending', s.spend, now.spend, 'spend'), line('Savings', s.savings, now.savings, 'income'), line('Left over', s.left, now.left, 'income')));
      L.proj.replaceChildren(h('div', null, h('span', { class: 'k' }, 'Saved in 12 months'), h('b', { class: 'num' }, money0(s.year.savings)), h('span', { class: 'sub' }, `now ${money0(now.year.savings)}`)),
        h('div', null, h('span', { class: 'k' }, 'Left over in 12 months'), h('b', { class: 'num ' + (s.year.left < 0 ? 'neg' : '') }, money0(s.year.left)), h('span', { class: 'sub' }, `now ${money0(now.year.left)}`)),
        h('div', null, h('span', { class: 'k' }, 'Better off by'), h('b', { class: 'num ' + (s.year.total - now.year.total < 0 ? 'neg' : 'pos') }, signed(Math.round((s.year.total - now.year.total)))), h('span', { class: 'sub' }, 'a year vs now')));
      L.dirty.textContent = PS.dirty ? 'Unsaved changes' : PS.loadedId ? 'Saved plan' : 'Matches what you do now';
    };
    live = { after: key => { rows.concat(spendRows).forEach(r => { if (r.key !== key) r.paint(false, false); }); paintSummary(); } };

    // ---- saved scenarios ----
    const plans = S.prefs.plans, saved = plans.list;
    const pick = h('select', { class: 'cat-select', 'aria-label': 'Saved plans' }, h('option', { value: '' }, 'Current plan'), ...saved.map(p => h('option', { value: p.id }, p.name)));
    pick.value = PS.loadedId || '';
    pick.addEventListener('change', () => { const p = saved.find(x => x.id === pick.value); if (p) { PS.scn = { income: p.income, savings: p.savings, items: Object.assign({}, p.items) }; PS.unit = p.unit || 'usd'; PS.mode = p.mode || 'free'; PS.loadedId = p.id; PS.dirty = false; } else { PS.scn = P.fromBaseline(base); PS.loadedId = null; PS.dirty = false; } render(false); });
    const nameIn = h('input', { type: 'text', class: 'plain', placeholder: 'Name this plan', maxlength: 50, 'aria-label': 'Plan name' });
    const doSave = asNew => { const nm = nameIn.value.trim() || 'My plan'; const body = { income: PS.scn.income, savings: PS.scn.savings, items: Object.assign({}, PS.scn.items), unit: PS.unit, mode: PS.mode };
      if (!asNew && PS.loadedId) Object.assign(saved.find(p => p.id === PS.loadedId), body); else { const id = 'p' + Date.now().toString(36); saved.push(Object.assign({ id, name: nm }, body)); PS.loadedId = id; }
      PS.dirty = false; PS.naming = false; S.afterPrefsOnly(); RS.ui.toast('Plan saved'); };
    const actions = h('div', { class: 'pactions' },
      PS.naming ? h('form', { class: 'inline', onsubmit: e => { e.preventDefault(); doSave(true); } }, nameIn, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Save'), h('button', { class: 'btn', type: 'button', onclick: () => { PS.naming = false; render(false); } }, 'Cancel'))
        : h('div', { class: 'inline' }, PS.loadedId && PS.dirty ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => doSave(false) }, 'Update plan') : null,
          h('button', { class: 'btn', type: 'button', onclick: () => { PS.naming = true; render(false); } }, 'Save as…'),
          h('button', { class: 'btn', type: 'button', onclick: () => { PS.scn = P.fromBaseline(base); PS.dirty = false; PS.loadedId = null; render(false); } }, 'Reset to now'),
          PS.loadedId ? h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => { plans.list = saved.filter(p => p.id !== PS.loadedId); PS.loadedId = null; PS.scn = P.fromBaseline(base); PS.dirty = false; S.afterPrefsOnly(); } }, RS.icons.icon('trash'), 'Delete') : null));
    const side = h('aside', { class: 'card pside' }, h('header', { class: 'card-head' }, h('h2', null, 'What it adds up to'), L.dirty), L.left, L.leftNote, L.fit, h('div', { class: 'sp' }), L.bar, L.barNote, h('div', { class: 'sp' }), L.compare, h('div', { class: 'sp' }), L.proj, h('div', { class: 'sp' }), h('div', { class: 'scen' }, pick), actions);

    const head = h('header', { class: 'page-head' }, h('div', null, h('h1', null, 'Plan'), h('p', { class: 'lede' }, `A sandbox. Spending and savings start from your average of the last ${base.months === 1 ? 'month' : base.months + ' months'}${useExpected ? '; income starts from the pay you expect (Expected pay & bills)' : ''}; drag or type to see what changes. Nothing here touches your real money.`)));
    const grid = h('div', { class: 'plan-grid' }, left, side);
    root.replaceChildren(head, grid); paintSummary();
    if (animate) U.stagger(grid, ':scope > .card');
  }
  RS.planPage = { render };
})(window.RS = window.RS || {});
