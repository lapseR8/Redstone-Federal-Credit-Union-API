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
  // Income is entered like a job: a salary (per year or per month) or a per-paycheck amount, how often you are paid and your next payday;
  // the app works out the per-paycheck amount and the schedule. Bills use a plain amount and due date.
  function form(it, onSave, onCancel, preset) {
    const sal = it && it.salary, isInc0 = it ? it.kind === 'income' : !!(preset && preset.kind === 'income');
    const name = h('input', { type: 'text', class: 'plain', value: it ? it.name : '', placeholder: 'e.g. Rent, Spotify', maxlength: 60 });
    const amount = h('input', { type: 'number', class: 'plain', min: '0', step: '0.01', value: sal ? sal.total : it ? it.amount : '', placeholder: '0.00', inputmode: 'decimal' });
    const cad = select(R.CADENCES.concat([R.ONCE]).map(c => [c.id, c.label]), it ? it.cadenceId : isInc0 ? 'biweekly' : 'monthly');
    const due = h('input', { type: 'date', class: 'plain', value: it && it.due ? it.due : R.isoDay(new Date()) });
    const end = h('input', { type: 'date', class: 'plain', value: it && it.end ? it.end : '', 'aria-label': 'Last date (optional)' });
    const est = h('input', { type: 'checkbox', checked: it && it.estimate ? true : null });
    const kind = select([['bill', 'Bill'], ['subscription', 'Subscription'], ['income', 'Income']], it ? it.kind : 'bill');
    const cat = select(catOptions(), it && it.parent && it.kind !== 'income' ? it.parent : 'Bills & Utilities');
    const basis = select([['year', 'Salary per year'], ['month', 'Salary per month'], ['check', 'Amount per paycheck']], sal ? sal.basis : it && it.kind === 'income' ? 'check' : 'year');
    const tk = h('input', { type: 'number', class: 'plain', min: '1', max: '100', step: '0.1', value: sal && sal.takeHome ? sal.takeHome : 100, inputmode: 'decimal', 'aria-label': 'Take-home percent' });
    const d1 = h('input', { type: 'number', class: 'plain short', min: '1', max: '31', value: it && it.dom ? it.dom[0] : 1, 'aria-label': 'First day of the month' });
    const d2 = h('input', { type: 'number', class: 'plain short', min: '1', max: '31', value: it && it.dom ? it.dom[1] : 15, 'aria-label': 'Second day of the month' });
    const nameF = field('Name', name), amountF = field('Amount', amount), cadF = field('How often', cad), dueF = field('Next due', due), basisF = field('Entered as', basis), tkF = field('Take-home after taxes (%)', tk), kindF = field('Type', kind);
    const catF = field('Category', cat);
    const days = field('Days of the month', h('span', { class: 'pair' }, d1, d2));
    const err = h('div', { class: 'err', role: 'alert' }), prev = h('div', { class: 'payprev', 'aria-live': 'polite' });
    const endF = field('Ends (optional)', end), estF = h('label', { class: 'fld chk' }, est, h('span', null, 'Amount is an estimate'));
    // ---- take-home: a plain percent, or an estimate from state, filing status and payroll deductions (pay.js) ----
    const PD = RS.paydata || { states: {}, local: {} }, prof = (it && it.salary && it.salary.calc) || S.prefs.taxProfile || {};
    const thMode = select([['calc', 'Estimate from taxes and deductions'], ['pct', 'Enter a take-home percent']], it && it.salary ? (it.salary.calc ? 'calc' : 'pct') : 'calc');
    const thF = field('Take-home', thMode);
    const num = (v, ph, extra) => h('input', Object.assign({ type: 'number', class: 'plain', min: '0', step: '0.01', value: v == null || v === '' ? '' : v, placeholder: ph || '0', inputmode: 'decimal' }, extra || {}));
    const stateSel = select([['', 'Choose a state…']].concat(Object.entries(PD.states).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([c, st]) => [c, st.name])), prof.state || '');
    const filingSel = select(RS.pay.FILINGS, prof.filing || 'single');
    const kidsIn = num(prof.kids || 0, '0', { step: '1', max: '20' }), otherIn = num(prof.otherIncome, 'auto'), k401In = num(prof.k401Pct, '0', { step: '0.5', max: '100' }), rothIn = num(prof.roth401Pct, '0', { step: '0.5', max: '100' });
    const premIn = num(prof.premiums, '0.00'), hsaIn = num(prof.hsa, '0.00'), othPreIn = num(prof.otherPre, '0.00'), postIn = num(prof.post, '0.00');
    const age50 = h('input', { type: 'checkbox', checked: prof.age50 ? true : null });
    const localSel = select([['', 'None']], ''), localPct = num(prof.localPct, '0.00', { 'aria-label': 'Local income tax percent' });
    const localF = field('County / city tax', localSel), localPctF = field('Local income tax (%)', localPct);
    const fillLocal = () => {
      const lo = (PD.local || {})[stateSel.value], opts = lo && lo.options ? Object.entries(lo.options) : [];
      localF.hidden = !opts.length; localF.firstChild.textContent = lo && lo.label ? `${lo.label} income tax` : 'Local income tax';
      localSel.replaceChildren(h('option', { value: '' }, 'None'), ...opts.map(([n, r]) => h('option', { value: n }, `${n} (${(r * 100).toFixed(2)}%)`)), h('option', { value: '__other' }, 'Other: enter a percent'));
      localSel.value = prof.localName && opts.some(([n]) => n === prof.localName) ? prof.localName : (prof.localPct && opts.length ? '__other' : '');
    };
    const syncLocal = () => { const lo = (PD.local || {})[stateSel.value], has = lo && lo.options && Object.keys(lo.options).length; if (has && localSel.value && localSel.value !== '__other') localPct.value = (lo.options[localSel.value] * 100).toFixed(2); else if (has && !localSel.value) localPct.value = ''; localPctF.hidden = !!has && localSel.value !== '__other'; };
    const taxF = [field('State', stateSel), localF, localPctF, field('Filing status', filingSel), field('Children under 17', kidsIn), field('Other household income per year (blank = your other tracked jobs)', otherIn),
      field('Traditional 401(k)/403(b) (% of pay)', k401In), field('Roth 401(k) (% of pay)', rothIn), field('Health, dental, vision (per paycheck)', premIn), field('HSA (per paycheck)', hsaIn), field('Other pre-tax (per paycheck)', othPreIn),
      field('Other after-tax, e.g. dues (per paycheck)', postIn), h('label', { class: 'fld chk' }, age50, h('span', null, 'Age 50 or over (higher 401(k) limit)'))];
    const stNote = h('p', { class: 'muted small' }), showNote = () => { const st = PD.states[stateSel.value]; stNote.hidden = !st || (!st.notes && st.conf === 'high'); stNote.textContent = st ? (st.conf !== 'high' ? `Rates for ${st.name} are approximate (${st.conf} confidence). ` : '') + (st.notes || '') : ''; };
    const taxBox = h('div', { class: 'taxbox' }, h('div', { class: 'fgrid' }, ...taxF), stNote, h('p', { class: 'muted small' }, 'An estimate: standard deduction, wages only, federal child credit. Your real withholding can differ; if you know your actual take-home, choose "Amount per paycheck" above and type it.'));
    const otherJobsGross = () => { const r = S.prefs.recurring, id = it && (it.id || it.key); let sum = 0; for (const x of [...Object.values(r.confirmed || {}), ...(r.manual || [])]) if (x.salary && x.kind === 'income' && x.id !== id && !x.ended) sum += x.salary.basis === 'month' ? x.salary.total * 12 : x.salary.total; return sum; };
    const calcVals = () => ({ state: stateSel.value, filing: filingSel.value, kids: Math.max(0, parseInt(kidsIn.value, 10) || 0), otherIncome: otherIn.value === '' ? null : Math.max(0, parseFloat(otherIn.value) || 0),
      k401Pct: parseFloat(k401In.value) || 0, roth401Pct: parseFloat(rothIn.value) || 0, premiums: parseFloat(premIn.value) || 0, hsa: parseFloat(hsaIn.value) || 0, otherPre: parseFloat(othPreIn.value) || 0, post: parseFloat(postIn.value) || 0,
      age50: age50.checked, localName: localSel.value && localSel.value !== '__other' ? localSel.value : null, localPct: parseFloat(localPct.value) || 0 });
    stateSel.addEventListener('change', () => { prof.localName = null; prof.localPct = 0; fillLocal(); syncLocal(); showNote(); sync(); });
    localSel.addEventListener('change', () => { syncLocal(); sync(); });
    for (const el of [filingSel, kidsIn, otherIn, k401In, rothIn, premIn, hsaIn, othPreIn, postIn, age50, localPct, thMode]) { el.addEventListener('input', () => sync()); el.addEventListener('change', () => sync()); }
    fillLocal(); syncLocal(); showNote();
    const isInc = () => kind.value === 'income', once = () => cad.value === 'once', salaried = () => isInc() && !once() && basis.value !== 'check', calcOn = () => salaried() && thMode.value === 'calc';
    const text = (el, t) => { el.firstChild.textContent = t; };
    const perCheck = () => { const a = parseFloat(amount.value); return a > 0 ? R.perCheck(salaried() ? basis.value : 'check', a, parseFloat(tk.value), cad.value, calcOn() ? calcVals() : null, otherJobsGross()) : 0; };
    const money2 = x => money(x);
    const sync = () => {
      const inc = isInc(), o = once();
      days.hidden = cad.value !== 'semimonthly'; catF.hidden = inc; endF.hidden = o; basisF.hidden = !inc || o; tkF.hidden = !salaried() || calcOn(); thF.hidden = !salaried(); taxBox.hidden = !calcOn(); prev.hidden = !inc;
      text(nameF, inc ? 'Name (e.g. your job)' : 'Name'); text(cadF, inc ? 'Paid' : 'How often');
      text(dueF, o ? 'Date' : inc ? 'Next payday' : 'Next due'); text(endF, inc ? 'Last payday (optional)' : 'Ends (optional)');
      text(amountF, !inc || o ? 'Amount' : basis.value === 'year' ? 'Salary per year' : basis.value === 'month' ? 'Salary per month' : 'Amount per paycheck');
      if (inc) {                                                                    // live breakdown of what the entry means
        const pc = perCheck(), c = R.CAD[cad.value];
        if (!(pc > 0)) prev.textContent = 'Enter your pay to see it broken down by paycheck.';
        else if (o) prev.textContent = `One payment of ${money2(pc)}.`;
        else {
          const probe = { cadenceId: cad.value, due: due.value, dom: cad.value === 'semimonthly' ? [+d1.value || 1, +d2.value || 15] : null, end: end.value || null };
          const nxt = due.value ? R.occurrencesBetween(probe, R.parseDay(due.value), new Date(+R.parseDay(due.value) + 400 * 864e5)).slice(0, 4).map(d => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })) : [];
          const brk = calcOn() ? RS.pay.estimate(RS.pay.fromCalc(calcVals(), (basis.value === 'month' ? 12 : 1) * parseFloat(amount.value), cad.value, otherJobsGross())) : null;
          const tbl = brk ? h('table', { class: 'paytbl' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'Per paycheck'), h('th', null, 'Per year'))),
            h('tbody', null, ...brk.lines.map((l, i) => h('tr', { class: i === 0 ? 'gross' : '' }, h('td', null, l.name), h('td', { class: 'num' }, i === 0 ? money(l.check) : '−' + money(-l.check)), h('td', { class: 'num' }, i === 0 ? money0(l.annual) : '−' + money0(-l.annual)))),
              h('tr', { class: 'net' }, h('td', null, 'Take-home'), h('td', { class: 'num' }, money(brk.netCheck)), h('td', { class: 'num' }, money0(brk.net)))),
            ) : null;
          if (tbl) { prev.replaceChildren(tbl, h('div', { class: 'muted' }, `${(brk.takeHomePct * 100).toFixed(1)}% of gross; taxes ${(brk.effective * 100).toFixed(1)}% of gross. Next paydays: ${nxt.join(', ')}`)); return; }
          prev.replaceChildren(h('div', null, h('b', { class: 'num' }, money2(pc)), ` per paycheck, ${c.perYear} paychecks a year`), h('div', { class: 'muted' }, `${money0(pc * c.perYear / 12)} a month, ${money0(pc * c.perYear)} a year${nxt.length ? '. Next paydays: ' + nxt.join(', ') : ''}`));
        }
      }
    };
    for (const el of [kind, cad, basis]) el.addEventListener('change', sync);
    for (const el of [amount, tk, due, end, d1, d2]) el.addEventListener('input', sync);
    const save = () => {
      const a = parseFloat(amount.value), n = name.value.trim();
      if (!n) { err.textContent = 'Give it a name.'; return; } if (!(a > 0)) { err.textContent = 'Enter an amount above zero.'; return; } if (!due.value) { err.textContent = 'Pick the date.'; return; } if (end.value && end.value < due.value) { err.textContent = 'The end date is before the first date.'; return; }
      if (salaried() && !calcOn() && !(parseFloat(tk.value) > 0 && parseFloat(tk.value) <= 100)) { err.textContent = 'Take-home is a percent from 1 to 100 (use 100 if you entered take-home pay).'; return; }
      if (calcOn() && !stateSel.value) { err.textContent = 'Choose your state so taxes can be estimated (pick a no-income-tax state if that is you).'; return; }
      const inc = isInc(), P = T.parentByName[inc ? 'Income' : cat.value], calc = calcOn() ? calcVals() : null; if (calc) S.setTaxProfile(calc);
      onSave({ name: n, amount: inc ? perCheck() : Math.round(a * 100) / 100, salary: salaried() ? { basis: basis.value, total: Math.round(a * 100) / 100, takeHome: calc ? 100 : parseFloat(tk.value), calc } : null,
        cadenceId: cad.value, due: due.value, end: once() || !end.value ? null : end.value, estimate: est.checked, kind: kind.value, parent: inc ? 'Income' : cat.value, hue: P ? P.hue : null, sign: inc ? 1 : -1,
        dom: cad.value === 'semimonthly' ? [Math.min(31, Math.max(1, +d1.value || 1)), Math.min(31, Math.max(1, +d2.value || 15))] : null });
    };
    const f = h('form', { class: 'rform', onsubmit: e => { e.preventDefault(); save(); } },
      h('div', { class: 'fgrid' }, nameF, basisF, amountF, thF, tkF, cadF, days, dueF, endF, kindF, catF, estF),
      taxBox, prev, err, h('div', { class: 'factions' }, h('button', { class: 'btn btn-primary', type: 'submit' }, it ? 'Save' : 'Add'), h('button', { class: 'btn', type: 'button', onclick: onCancel }, 'Cancel')));
    if (!it && preset && preset.kind) kind.value = preset.kind;
    sync(); if (!(preset && preset.noFocus)) setTimeout(() => name.focus(), 0); return f;
  }

  function render(animate) {
    const root = $('page-recurring');
    if (!S.txns.length && !(S.prefs.recurring.manual || []).length) return root.replaceChildren(h('div', { class: 'card empty-page' }, h('h2', null, 'No transactions yet'), h('p', null, 'Once your transactions load, recurring bills and subscriptions are found here. You can also add your own.'),
      h('div', { class: 'actions' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { st.adding = true; render(false); } }, 'Add one manually'))));
    const v = R.view(S.txns, S.prefs.recurring), tot = R.totals(v.items), next = v.items.find(i => i.kind !== 'income' && !i.ended);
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
        h('div', { class: 'grow' }, h('div', { class: 'nm' }, it.name, h('span', { class: 'chip-mini' }, it.source === 'manual' ? 'added by you' : it.kind, it.estimate ? h('span', { class: 'chip-mini' }, 'estimate') : null)),
          h('div', { class: 'sub' }, it.cadenceId === 'once' ? `One time${it.ended ? ', done' : ''}` : `${it.salary ? R.salaryNote(it) + ', paid ' + cadLabel(it.cadenceId).toLowerCase() : cadLabel(it.cadenceId)}${it.dom ? ` (${it.dom.join(' & ')})` : ''}${it.ended ? `, ended ${it.end}` : `, ${money(it.monthly)} per month`}${it.lastCharged ? ', last charged ' + it.lastCharged : ''}`)),
        h('div', { class: 'due' }, h('div', { class: 'num amt' + (it.kind === 'income' ? ' pos' : '') }, (it.kind === 'income' ? '+' : '') + money(it.amount) + (it.kind === 'income' && it.cadenceId !== 'once' ? ' / paycheck' : '')), h('div', { class: 'sub' }, it.next ? `${fmtDay(it.next)}, ${when(it.daysAway)}` : 'No upcoming date')),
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
  RS.recPage = { render, form };
})(window.RS = window.RS || {});
