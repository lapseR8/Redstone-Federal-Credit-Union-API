// "Expected income and bills": a small dialog (sidebar button, or the Trends page) for things your history cannot show yet:
// a new job's paychecks, estimated side income, an upcoming bill, a one-time payment. They feed Recurring, "Coming up" and the Trends outlook.
// Stored with the other recurring items in prefs.recurring.manual; nothing here touches your bank data.
(function (RS) {
  const U = RS.util, { h, money, money0 } = U, S = RS.store, R = RS.recurring;
  let dlg = null, preset = { kind: 'income' }, editing = null, off = null;
  const when = it => (it.ended ? (it.cadenceId === 'once' ? 'done' : 'ended') : `next ${it.next.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`);

  function body() {
    const list = R.view(S.txns, S.prefs.recurring).items.filter(i => i.source === 'manual');
    const kindBtn = (k, l) => h('button', { type: 'button', 'aria-pressed': String(preset.kind === k && !editing), onclick: () => { editing = null; preset = { kind: k }; draw(); } }, l);
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'What to add' }, kindBtn('income', 'Income'), kindBtn('bill', 'Bill'), kindBtn('subscription', 'Subscription'));
    const f = editing
      ? RS.recPage.form(editing, patch => { S.updateRecurring(editing.key, patch); editing = null; RS.ui.toast('Saved'); draw(); }, () => { editing = null; draw(); })
      : RS.recPage.form(null, item => { S.addManualRecurring(item); RS.ui.toast(`Added ${item.name}`); preset = { kind: item.kind === 'income' ? 'income' : item.kind }; draw(); }, () => dlg.close(), Object.assign({ noFocus: false }, preset));
    const rows = list.map(it => h('li', { class: 'ex-row' + (it.ended ? ' is-done' : '') },
      h('div', { class: 'grow' }, h('div', { class: 'nm' }, it.name, it.estimate ? h('span', { class: 'chip-mini' }, 'estimate') : null),
        h('div', { class: 'sub' }, (it.salary ? `${R.salaryNote(it)}, paid ${R.CAD[it.cadenceId].label.toLowerCase()}, ${when(it)}` : `${it.kind === 'income' ? 'Income' : it.kind === 'subscription' ? 'Subscription' : 'Bill'}, ${R.CAD[it.cadenceId].label.toLowerCase()}, ${when(it)}`))),
      h('span', { class: 'num amt' + (it.kind === 'income' ? ' pos' : '') }, (it.kind === 'income' ? '+' : '') + money(it.amount)),
      h('button', { class: 'btn btn-quiet icon-only', type: 'button', 'aria-label': `Edit ${it.name}`, title: 'Edit', onclick: () => { editing = it; draw(); } }, RS.icons.icon('edit')),
      h('button', { class: 'btn btn-quiet icon-only', type: 'button', 'aria-label': `Remove ${it.name}`, title: 'Remove', onclick: () => { S.removeRecurring(it.key); if (editing && editing.key === it.key) editing = null; RS.ui.toast(`Removed ${it.name}`); draw(); } }, RS.icons.icon('trash'))));
    return [h('div', { class: 'dlg-head' }, h('h2', { id: 'exTitle' }, editing ? `Edit ${editing.name}` : 'Expected income and bills'),
        h('button', { class: 'btn btn-quiet icon-only', type: 'button', 'aria-label': 'Close', onclick: () => dlg.close() }, U.icon('i-x'))),
      h('p', { class: 'muted' }, 'Add what your history cannot show yet: a new job, side income, an upcoming bill. Estimates are fine. Past one-time items and anything past its end date drop out on their own.'),
      editing ? null : seg, f,
      list.length ? h('h3', { class: 'sub-h' }, `You entered (${list.length})`) : null, list.length ? h('ul', { class: 'ex-list' }, ...rows) : null];
  }
  function draw() { dlg.replaceChildren(...body().filter(Boolean)); }
  function open(kind) {
    if (!dlg) {
      dlg = h('dialog', { class: 'dlg', 'aria-labelledby': 'exTitle' }); document.body.append(dlg);
      dlg.addEventListener('close', () => { if (off) { off(); off = null; } editing = null; });
      dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });            // a click on the backdrop closes it
    }
    preset = { kind: kind || preset.kind || 'income' }; editing = null;
    off = S.subscribe(() => { if (dlg.open && !dlg.contains(document.activeElement)) draw(); });
    draw(); if (!dlg.open) dlg.showModal();
  }
  RS.expected = { open };
})(window.RS = window.RS || {});
