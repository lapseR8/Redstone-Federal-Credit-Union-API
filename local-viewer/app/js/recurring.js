// Recurring bills, subscriptions and income. Pure logic (no DOM): detect candidates from history, then combine them with
// what the user confirmed, dismissed or added by hand. Transfers between your own accounts are never recurring items.
(function (RS) {
  const DAY = 864e5, MONTH = 30.4375;
  const CADENCES = [
    { id: 'weekly', perYear: 52, label: 'Weekly', days: 7, tol: 1.6 },
    { id: 'biweekly', perYear: 26, label: 'Every 2 weeks', days: 14, tol: 2.2 },
    { id: 'semimonthly', perYear: 24, label: 'Twice a month', days: MONTH / 2, tol: 3.4 },
    { id: 'monthly', perYear: 12, label: 'Monthly', days: MONTH, tol: 3.6 },
    { id: 'quarterly', perYear: 4, label: 'Every 3 months', days: 91.3, tol: 6 },
    { id: 'yearly', perYear: 1, label: 'Yearly', days: 365.25, tol: 10 },
  ];
  const ONCE = { id: 'once', label: 'One time', perYear: 0, days: 0, tol: 0 };        // a single expected payment or paycheck (never detected, only entered by hand)
  const CAD = Object.fromEntries(CADENCES.concat([ONCE]).map(c => [c.id, c]));
  const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const monthlyEq = (amount, cadId) => (cadId === 'once' ? 0 : amount * CAD[cadId].perYear / 12);
  const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parseDay = s => { const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  const addMonths = (d, n) => { const r = new Date(d.getFullYear(), d.getMonth() + n, 1); r.setDate(Math.min(d.getDate(), new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate())); return r; };
  // the occurrence that follows `d` for a cadence (months are calendar months, so "the 5th" stays "the 5th")
  const clampDay = (y, m, day) => Math.min(day, new Date(y, m + 1, 0).getDate());
  const step = (d, cadId, dom) => {
    if (cadId === 'once') return null;
    if (cadId === 'monthly') return addMonths(d, 1);
    if (cadId === 'quarterly') return addMonths(d, 3);
    if (cadId === 'yearly') return addMonths(d, 12);
    if (cadId === 'semimonthly') {                       // two fixed days of the month, e.g. the 15th and the 28th
      const [a, b] = (dom && dom.length === 2 ? dom : [1, 15]).slice().sort((x, y) => x - y);
      for (const day of [a, b]) { const c = new Date(d.getFullYear(), d.getMonth(), clampDay(d.getFullYear(), d.getMonth(), day)); if (c > d) return c; }
      return new Date(d.getFullYear(), d.getMonth() + 1, clampDay(d.getFullYear(), d.getMonth() + 1, a));
    }
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + CAD[cadId].days);
  };

  // ---- detection ----
  // Group key: the brand when recognized (so "SPOTIFY USA" and "SPOTIFY NEW YORK" are one thing), else the first two meaningful words.
  const RK_NOISE = new Set(['ELECTRONIC', 'WITHDRAWAL', 'DEPOSIT', 'POINT', 'OF', 'SALE', 'CARD', 'HOLD', 'PURCHASE', 'RECURRING', 'PAYMENT', 'ONLINE', 'POS', 'DEBIT', 'CREDIT', 'ACH', 'THE', 'USA', 'US', 'COM', 'INC', 'LLC']);
  const brandOf = d => (RS.icons && RS.icons.brandFor ? RS.icons.brandFor(d) : null);
  function rkeyOf(t) {
    const b = brandOf(t.desc); if (b) return 'b:' + b.id;
    const tk = RS.cats.tokens(t.desc).filter(x => !RK_NOISE.has(x)).slice(0, 2);
    return tk.length ? tk.join(' ') : t.mkey;
  }
  // Test one set of same-merchant charges. Returns a candidate, or null. `tentative` allows two matching charges.
  function evaluate(list, sign, key, today) {
    list.sort((a, b) => a.ts - b.ts);
    const days = [...new Set(list.map(t => t.ts))];                                   // one occurrence per calendar day
    if (days.length < 2) return null;
    const gaps = days.slice(1).map((d, i) => (d - days[i]) / DAY), amts = list.map(t => Math.abs(t.delta)), med = median(amts);
    const steady = amts.filter(a => Math.abs(a - med) <= med * 0.12).length / amts.length;
    let best = null, tentative = false;
    if (days.length >= 3) {
      for (const c of CADENCES) {
        const ok = gaps.filter(g => Math.abs(g - c.days) <= c.tol).length, ratio = ok / gaps.length;
        if (ok >= 2 && ratio >= 0.7 && (!best || ratio > best.ratio || (ratio === best.ratio && Math.abs(median(gaps) - c.days) < Math.abs(median(gaps) - best.c.days)))) best = { c, ratio };
      }
    } else if (sign < 0 && Math.max(...amts) - Math.min(...amts) < 0.01 && Math.abs(new Date(days[0]).getDate() - new Date(days[1]).getDate()) <= 3) {   // two charges identical to the cent, a month (or quarter/year) apart, on nearly the same day of the month
      for (const id of ['monthly', 'quarterly', 'yearly']) if (Math.abs(gaps[0] - CAD[id].days) <= CAD[id].tol) { best = { c: CAD[id], ratio: 1 }; tentative = true; break; }
    }
    if (!best) return null;
    // two matching prices is only a hint: ignore it where repeat purchases are normal, unless the merchant is a recognized brand
    if (tentative && /^(Food & Dining|Shopping|Travel|Gifts & Donations|Personal Care|Entertainment)$/.test(list[list.length - 1].parent) && !brandOf(list[list.length - 1].desc)) return null;
    const last = list[list.length - 1], lastDay = new Date(last.ts), ageDays = (+today - lastDay) / DAY;
    if (ageDays > best.c.days * 2.2) return null;                                      // stopped a while ago: not a live commitment
    const recency = Math.max(0, 1 - ageDays / (best.c.days * 2.2));
    let confidence = Math.min(0.99, 0.42 * best.ratio + 0.26 * steady + 0.2 * Math.min(1, (days.length - 2) / 5) + 0.12 * recency);
    if (tentative) confidence = Math.min(confidence, 0.55);
    const brand = brandOf(last.desc);
    const sub = sign < 0 && (brand || /SUBSCR|MEMBERSHIP|PREMIUM|NETFLIX|HULU|DISNEY|SPOTIFY|PRIME|ICLOUD/i.test(last.desc) || last.parent === 'Entertainment' || /^(Television|Music)$/.test(last.catName));
    let dom = null;
    if (best.c.id === 'semimonthly') {                                                  // two clusters of day-of-month, each summarized by its median
      const doms = days.map(t => new Date(t).getDate()).sort((x, y) => x - y), cut = (doms[0] + doms[doms.length - 1]) / 2, lo = doms.filter(x => x <= cut), hi = doms.filter(x => x > cut);
      dom = lo.length && hi.length ? [Math.round(median(lo)), Math.round(median(hi))] : [1, 15];
    }
    return { key, mkey: last.mkey, name: brand ? brand.name : last.mkey, desc: last.desc, sign, kind: sign > 0 ? 'income' : sub ? 'subscription' : 'bill',
      cadenceId: best.c.id, dom, amount: Math.round(med * 100) / 100, variable: steady < 0.7, tentative, count: list.length, first: isoDay(new Date(days[0])), last: isoDay(lastDay),
      due: isoDay(step(lastDay, best.c.id, dom)), parent: last.parent, hue: last.hue, catName: last.catName, confidence: Math.round(confidence * 100) / 100,
      txKeys: list.map(t => t.key), history: list.slice(-8).map(t => ({ day: isoDay(new Date(t.ts)), amount: Math.abs(t.delta) })) };
  }
  // Split a merchant's charges into runs of similar amounts (Apple bills several different small subscriptions under one name).
  function clusters(list) {
    const sorted = [...list].sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta)), out = [];
    for (const t of sorted) { const c = out[out.length - 1]; if (c && Math.abs(t.delta) <= Math.abs(c[0].delta) * 1.05) c.push(t); else out.push([t]); }
    return out;
  }
  // txns: store transactions. Returns candidates, best first. Transfers between your own accounts are ignored.
  function detect(txns, now = new Date()) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), groups = new Map(), out = [];
    for (const t of txns) {
      if (t.transfer || !t.mkey) continue;
      const key = (t.delta > 0 ? 'in' : 'out') + '|' + rkeyOf(t);
      (groups.get(key) || groups.set(key, []).get(key)).push(t);
    }
    for (const [key, list] of groups) {
      if (list.length < 2) continue;
      const sign = key.startsWith('in|') ? 1 : -1, whole = evaluate(list, sign, key, today);
      if (whole && !whole.tentative) { out.push(whole); continue; }                    // the merchant as a whole is regular
      for (const c of clusters(list)) {                                                // otherwise look at each amount on its own
        if (c.length < 2) continue;
        const r = evaluate(c, sign, key + '#' + (Math.round(median(c.map(t => Math.abs(t.delta))) * 100) / 100), today);
        if (r) out.push(r);
      }
    }
    return out.sort((a, b) => b.confidence - a.confidence || b.amount - a.amount);
  }

  // ---- items: what the user confirmed or added, with upcoming dates ----
  // prefs.recurring = { confirmed: {key: item}, dismissed: {key: true}, manual: [item] }; item = { id, name, kind, amount, cadenceId, due, parent, hue, sign }
  // The next date on or after `from`, or null when the item is finished (a one-time item in the past, or a repeating one past its optional end date).
  function nextOccurrence(item, from) {
    const due = parseDay(item.due) || from, end = item.end ? parseDay(item.end) : null;
    if (item.cadenceId === 'once') return due >= from && (!end || due <= end) ? due : null;
    let d = due, guard = 0;
    while (d < from && guard++ < 800) d = step(d, item.cadenceId, item.dom);
    return end && d > end ? null : d;
  }
  function occurrencesBetween(item, a, b) {
    const out = [], end = item.end ? parseDay(item.end) : null; let d = nextOccurrence(item, a), guard = 0;
    while (d && d <= b && guard++ < 400) { out.push(d); if (item.cadenceId === 'once') break; d = step(d, item.cadenceId, item.dom); if (end && d > end) break; }
    return out;
  }
  function view(txns, rec, now = new Date()) {
    rec = rec || {}; const confirmed = rec.confirmed || {}, dismissed = rec.dismissed || {}, today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const found = detect(txns, now);
    const byKey = new Map(found.map(c => [c.key, c]));
    const candidates = found.filter(c => !confirmed[c.key] && !dismissed[c.key]);
    // confirmed items follow new data: if a newer charge exists the due date moves with it
    const items = [];
    for (const [key, it] of Object.entries(confirmed)) {
      const d = byKey.get(key), item = Object.assign({}, it, { key, source: 'detected' });
      if (d) { const nd = d.due; if (!it.pinnedDue && parseDay(nd) > parseDay(it.due)) item.due = nd; item.lastCharged = d.last; item.lastAmount = d.history.length ? d.history[d.history.length - 1].amount : null; }
      items.push(item);
    }
    for (const m of rec.manual || []) items.push(Object.assign({}, m, { source: 'manual', key: 'manual:' + m.id }));
    for (const it of items) { it.next = nextOccurrence(it, today); it.ended = !it.next; it.daysAway = it.next ? Math.round((+it.next - +today) / DAY) : null; it.monthly = it.ended ? 0 : monthlyEq(it.amount, it.cadenceId); }
    items.sort((a, b) => (a.ended - b.ended) || ((a.next || 0) - (b.next || 0)));
    return { candidates, items, dismissedCount: Object.keys(dismissed).length };
  }
  const totals = items => { let bills = 0, income = 0; for (const it of items) (it.kind === 'income' ? (income += it.monthly) : (bills += it.monthly)); return { bills, income }; };
  const committedByParent = items => { const m = {}; for (const it of items) if (it.kind !== 'income') m[it.parent || 'Uncategorized'] = (m[it.parent || 'Uncategorized'] || 0) + it.monthly; return m; };
  const upcoming = (items, days, now = new Date()) => {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), end = new Date(+today + days * DAY), out = [];
    for (const it of items) for (const d of occurrencesBetween(it, today, end)) out.push({ item: it, date: d });
    return out.sort((a, b) => a.date - b.date || b.item.amount - a.item.amount);
  };

  // Month-by-month outlook from the tracked items. The current month counts only what is still to come (the rest is already in your transactions).
  function project(items, months, now = new Date()) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), out = [];
    for (let i = 0; i < months; i++) {
      const start = new Date(today.getFullYear(), today.getMonth() + i, 1), last = new Date(today.getFullYear(), today.getMonth() + i + 1, 0), from = i === 0 ? today : start;
      const row = { start, income: 0, bills: 0, estimated: false, items: [] };
      for (const it of items) for (const d of occurrencesBetween(it, from, last)) {
        if (it.kind === 'income') { row.income += it.amount; if (it.estimate) row.estimated = true; } else row.bills += it.amount;
        row.items.push({ item: it, date: d });
      }
      out.push(row);
    }
    return out;
  }

  // Salary -> pay per paycheck. basis: 'year' | 'month' | 'check' (already per paycheck). takeHome: % of the salary that actually lands in the bank (after taxes).
  const perCheck = (basis, total, takeHome, cadId, calc, autoOther) => {
    if (calc && basis !== 'check' && CAD[cadId] && CAD[cadId].perYear && RS.pay) return RS.pay.estimate(RS.pay.fromCalc(calc, basis === 'month' ? total * 12 : total, cadId, autoOther)).netCheck;
    const n = CAD[cadId] ? CAD[cadId].perYear : 0, tk = (Number.isFinite(takeHome) && takeHome > 0 ? takeHome : 100) / 100;
    if (basis === 'check' || !n) return Math.round(total * 100) / 100;
    return Math.round((basis === 'month' ? total * 12 : total) * tk / n * 100) / 100;
  };

  // One line about how an income item was entered, e.g. "Salary $78,000 a year (80% take-home)"; '' for plain items.
  const salaryNote = it => !it.salary ? '' : `Salary ${'$' + Math.round(it.salary.total).toLocaleString('en-US')} a ${it.salary.basis === 'month' ? 'month' : 'year'}${it.salary.calc ? ', take-home estimated' + (it.salary.calc.state ? ' (' + it.salary.calc.state + ')' : '') : it.salary.takeHome && it.salary.takeHome < 100 ? `, ${it.salary.takeHome}% take-home` : ''}`;
  RS.recurring = { perCheck, salaryNote, ONCE, project, occurrencesBetween, CADENCES, CAD, detect, view, totals, committedByParent, upcoming, nextOccurrence, monthlyEq, isoDay, parseDay, step };
})(window.RS = window.RS || {});
