// Recurring page: bills, subscriptions and income found in your history (confirm or dismiss), the ones you track,
// what is coming up, and a form to add your own. Nothing here changes your bank data.
(function (RS) {
  const U = RS.util, { $, h, icon, money, money0, signed, plural } = U, S = RS.store, R = RS.recurring, T = RS.tax;
  const st = { tab: 'bills', open: new Set(), editing: null, adding: false };
  const hueStyle = hue => (hue == null ? '' : `--h:${hue}`);
  const fmtDay = d => d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const when = n => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
  const cadLabel = id => R.CAD[id].label;
  const confLabel = c => (c.tentative ? 'Only 2 charges so far' : c.confidence >= 0.7 ? 'Likely' : 'Possible');

  const field = (label, input) => h('label', { class: 'fld' }, h('span', null, label), input);
  const select = (opts, value) => { const s = h('select', { class: 'cat-select' }, ...opts.map(([v, l]) => h('option', { value: v }, l))); s.value = value; return s; };
  const catOptions = () => T.parents.filter(p => p.name !== 'Transfer' && p.name !== 'Income').map(p => [p.name, p.name]);

  // The form used both to add an item and to edit one. `it` is the existing item or null.
  function form(it, onSave, onCancel) {
    const name = h('input', { type: 'text', class: 'plain', value: it ? it.name : '', placeholder: 'e.g. Rent, Spotify', maxlength: 60 });
    const amount = h('input', { type: 'number', class: 'plain', min: '0', step: '0.01', value: it ? it.amount : '', placeholder: '0.00', inputmode: 'decimal' });
    const cad = select(R.CADENCES.map(c => [c.id, c.label]), it ? it.cadenceId : 'monthly');
    const due = h('input', { type: 'date', class: 'plain', value: it && it.due ? it.due : R.isoDay(new Date()) });
    const kind = select([['bill', 'Bill'], ['subscription', 'Subscription'], ['income', 'Income']], it ? it.kind : 'bill');
    const cat = select(catOptions(), it && it.parent && it.kind !== 'income' ? it.parent : 'Bills & Utilities');
    const d1 = h('input', { type: 'number', class: 'plain short', min: '1', max: '31', value: it && it.dom ? it.dom[0] : 1, 'aria-label': 'First day of the month' });
    const d2 = h('input', { type: 'number', class: 'plain short', min: '1', max: '31', value: it && it.dom ? it.dom[1] : 15, 'aria-label': 'Second day of the month' });
    const days = field('Days of the month', h('span', { class: 'pair' }, d1, d2));
    const err = h('div', { class: 'err', role: 'alert' });
    const sync = () => { days.hidden = cad.value !== 'semimonthly'; cat.parentElement.hidden = kind.value === 'income'; };
    cad.addEventListener('change', sync); kind.addEventListener('change', sync);
    const save = () => {
      const a = parseFloat(amount.value), n = name.value.trim();
      if (!n) { err.textContent = 'Give it a name.'; return; } if (!(a > 0)) { err.textContent = 'Enter an amount above zero.'; return; } if (!due.value) { err.textContent = 'Pick the next due date.'; return; }
      const inc = kind.value === 'income', P = T.parentByName[inc ? 'Income' : cat.value];
      onSave({ name: n, amount: Math.round(a * 100) / 100, cadenceId: cad.value, due: due.value, kind: kind.value, parent: inc ? 'Income' : cat.value, hue: P ? P.hue : null, sign: inc ? 1 : -1,
        dom: cad.value === 'semimonthly' ? [Math.min(31, Math.max(1, +d1.value || 1)), Math.min(31, Math.max(1, +d2.value || 15))] : null });
    };
    const f = h('form', { class: 'rform', onsubmit: e => { e.preventDefault(); save(); } },
      h('div', { class: 'fgrid' }, field('Name', name), field('Amount', amount), field('How often', cad), field('Next due', due), field('Type', kind), field('Category', cat), days),
      err, h('div', { class: 'factions' }, h('button', { class: 'btn btn-primary', type: 'submit' }, it ? 'Save' : 'Add'), h('button', { class: 'btn', type: 'button', onclick: onCancel }, 'Cancel')));
    sync(); setTimeout(() => name.focus(), 0); return f;
  }

  function render(animate) {
    const root = $('page-recurring');
    if (!S.txns.length && !(S.prefs.recurring.manual || []).length) return root.replaceChildren(h('div', { class: 'card empty-page' }, h('h2', null, 'No transactions yet'), h('p', null, 'Once your transactions load, recurring bills and subscriptions are found here. You can also add your own.'),
      h('div', { class: 'actions' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { st.adding = true; render(false); } }, 'Add one manually'))));
    const v = R.view(S.txns, S.prefs.recurring), tot = R.totals(v.items), next = v.items.find(i => i.kind !== 'income');
    const stat = (k, val, sub) => h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v num' }, val), h('div', { class: 'sub' }, sub));
    const strip = h('section', { class: 'card summary4' },
      stat('Bills and subscriptions', money0(tot.bills), 'per month, confirmed'), stat('Per year', money0(tot.bills * 12), 'if nothing changes'),
      stat('Next due', next ? fmtDay(next.next) : 'None yet', next ? `${next.name}, ${money(next.amount)}, ${when(next.daysAway)}` : 'confirm items below'), stat('Recurring income', money0(tot.income), 'per month, confirmed'));
    const head = h('header', { class: 'page-head' }, h('div', null, h('h1', null, 'Recurring'), h('p', { class: 'lede' }, 'Bills, subscriptions and paychecks the app spotted in your history. Confirm the ones that are real.')),
      h('div', { class: 'head-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => { st.adding = !st.adding; render(false); } }, RS.icons.icon('plus'), 'Add manually')));

    const blocks = [strip];
    if (st.adding) blocks.push(h('section', { class: 'card' }, h('header', { class: 'card-head' }, h('h2', null, 'Add a recurring item')), form(null, item => { st.adding = false; S.addManualRecurring(item); RS.ui.toast(`Added ${item.name}`); }, () => { st.adding = false; render(false); })));

    // ---- found in history ----
    const likely = v.candidates.filter(c => !c.tentative && c.confidence >= 0.7);
    const cRows = v.candidates.map(c => {
      const open = st.open.has(c.key), txns = (c.txKeys || []).map(k => S.byKey.get(k)).filter(Boolean);
      const xp = h('button', { class: 'xp', type: 'button', 'aria-expanded': String(open), 'aria-label': `${open ? 'Hide' : 'Show'} the ${c.count} charges for ${c.name}`, onclick: () => { open ? st.open.delete(c.key) : st.open.add(c.key); render(false); } }, icon('i-chevron'));
      return h('li', { class: 'q-wrap' }, h('div', { class: 'q' }, xp, RS.icons.tile({ desc: c.desc, parent: c.parent, hue: c.hue }),
        h('div', { class: 'grow' }, h('div', { class: 'nm' }, c.name, h('span', { class: 'chip-mini' }, c.kind === 'income' ? 'income' : c.kind)),
          h('div', { class: 'sub' }, `${cadLabel(c.cadenceId)}, ${money(c.amount)}${c.variable ? ' (amount varies)' : ''}, ${plural(c.count, 'charge')}, last ${c.last}`)),
        h('span', { class: 'conf ' + (c.tentative ? 'low' : c.confidence >= 0.7 ? 'high' : 'mid'), title: `Confidence ${Math.round(c.confidence * 100)}%` }, confLabel(c)),
        h('div', { class: 'qa' }, h('button', { class: 'btn', type: 'button', onclick: () => { S.confirmRecurring(c); RS.ui.toast(`Tracking ${c.name}`); } }, icon('i-check'), 'Confirm'),
          h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => S.dismissRecurring(c.key) }, 'Not recurring'))),
        open ? h('div', { class: 'detail' }, RS.txlist.table(txns)) : null);
    });
    blocks.push(h('section', { class: 'card' }, h('header', { class: 'card-head wrap' }, h('h2', null, 'Found in your history'),
      h('div', { class: 'tools' }, v.dismissedCount ? h('button', { class: 'link', type: 'button', onclick: () => S.restoreDismissed() }, `Bring back ${v.dismissedCount} dismissed`) : null,
        likely.length ? h('button', { class: 'btn', type: 'button', onclick: () => { likely.forEach(c => S.confirmRecurring(c)); RS.ui.toast(`Confirmed ${plural(likely.length, 'likely item')}`); } }, icon('i-check'), `Confirm ${likely.length} likely`) : null)),
      cRows.length ? h('ul', { class: 'queue' }, ...cRows) : h('p', { class: 'muted pad' }, v.items.length ? 'Nothing new to review.' : 'No recurring patterns found yet. A pattern needs about three charges; add anything missing by hand.')));

    // ---- tracked items ----
    const bills = v.items.filter(i => i.kind !== 'income'), inc = v.items.filter(i => i.kind === 'income'), shown = st.tab === 'bills' ? bills : inc;
    const tabs = h('div', { class: 'tabs', role: 'tablist' }, ...[['bills', 'Bills and subscriptions', bills.length], ['income', 'Income', inc.length]].map(([k, l, n]) =>
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(st.tab === k), onclick: () => { st.tab = k; render(false); } }, l, h('small', { class: 'num' }, n))));
    const iRows = shown.map(it => {
      if (st.editing === it.key) return h('li', { class: 'q-wrap' }, form(it, patch => { st.editing = null; S.updateRecurring(it.key, patch); RS.ui.toast('Saved'); }, () => { st.editing = null; render(false); }));
      return h('li', { class: 'q-wrap' }, h('div', { class: 'q' }, RS.icons.tile({ desc: it.desc || it.name, parent: it.parent, hue: it.hue }),
        h('div', { class: 'grow' }, h('div', { class: 'nm' }, it.name, h('span', { class: 'chip-mini' }, it.source === 'manual' ? 'added by you' : it.kind)),
          h('div', { class: 'sub' }, `${cadLabel(it.cadenceId)}${it.dom ? ` (${it.dom.join(' & ')})` : ''}, ${money(it.monthly)} per month${it.lastCharged ? ', last charged ' + it.lastCharged : ''}`)),
        h('div', { class: 'due' }, h('div', { class: 'num amt' + (it.kind === 'income' ? ' pos' : '') }, (it.kind === 'income' ? '+' : '') + money(it.amount)), h('div', { class: 'sub' }, `${fmtDay(it.next)}, ${when(it.daysAway)}`)),
        h('div', { class: 'qa' }, h('button', { class: 'btn btn-quiet icon-only', type: 'button', 'aria-label': `Edit ${it.name}`, title: 'Edit', onclick: () => { st.editing = it.key; render(false); } }, RS.icons.icon('edit')),
          h('button', { class: 'btn btn-quiet icon-only', type: 'button', 'aria-label': `Stop tracking ${it.name}`, title: 'Stop tracking', onclick: () => { S.removeRecurring(it.key); RS.ui.toast(`Stopped tracking ${it.name}`); } }, RS.icons.icon('trash')))));
    });
    blocks.push(h('section', { class: 'card' }, h('header', { class: 'card-head' }, h('h2', null, 'What you track')), tabs,
      iRows.length ? h('ul', { class: 'queue' }, ...iRows) : h('p', { class: 'muted pad' }, st.tab === 'bills' ? 'Confirm items above or add one manually.' : 'Confirm your paychecks above or add income manually.')));

    // ---- coming up ----
    const up = R.upcoming(v.items, 30), byDay = new Map();
    for (const u of up) { const k = R.isoDay(u.date); (byDay.get(k) || byDay.set(k, []).get(k)).push(u); }
    const outSum = up.filter(u => u.item.kind !== 'income').reduce((a, u) => a + u.item.amount, 0), inSum = up.filter(u => u.item.kind === 'income').reduce((a, u) => a + u.item.amount, 0);
    blocks.push(h('section', { class: 'card' }, h('header', { class: 'card-head' }, h('h2', null, 'Coming up, next 30 days'), up.length ? h('span', { class: 'muted num' }, `${money0(outSum)} out, ${money0(inSum)} in`) : null),
      up.length ? h('ul', { class: 'agenda' }, ...[...byDay.entries()].map(([k, list]) => h('li', null, h('div', { class: 'ag-day' }, fmtDay(R.parseDay(k))),
        h('div', { class: 'ag-items' }, ...list.map(u => h('div', { class: 'ag-row' }, RS.icons.tile({ desc: u.item.desc || u.item.name, parent: u.item.parent, hue: u.item.hue }), h('span', { class: 'nm' }, u.item.name),
          h('span', { class: 'num amt' + (u.item.kind === 'income' ? ' pos' : '') }, (u.item.kind === 'income' ? '+' : '') + money(u.item.amount)))))))) : h('p', { class: 'muted pad' }, 'Nothing due yet. Confirmed items show up here.')));

    const stack = h('div', { class: 'stack' }, ...blocks);
    root.replaceChildren(head, stack);
    if (animate) U.stagger(stack, ':scope > .card');
  }
  RS.recPage = { render };
})(window.RS = window.RS || {});
