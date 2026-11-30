// Planning sandbox math (pure, no DOM). A scenario is what-if numbers per month; nothing here touches your real data.
//   scenario = { income, savings, items: { 'Food & Dining': 600, ... } }   (dollars per month)
(function (RS) {
  const A = RS.agg;
  const SAVINGS_RE = /SAV|SINK|FUND|RESERVE|GOAL|RAINY|EMERGENCY/i;   // account names that count as "savings" for the baseline

  // Baseline = what really happens now: the average month over the last (up to) 3 full months. If there is less than one
  // full month of history, the month so far is used.
  function baseline(txns, accounts, now = new Date()) {
    const first = U_monthStart(now, 0), months = [];
    for (let i = 1; i <= 3; i++) months.push(U_monthStart(now, -i));
    const have = new Set(txns.map(t => t.date.getFullYear() * 12 + t.date.getMonth()));
    let use = months.filter(m => have.has(m.getFullYear() * 12 + m.getMonth()));
    if (!use.length) use = [first];
    const inWindow = t => use.some(m => t.date.getFullYear() === m.getFullYear() && t.date.getMonth() === m.getMonth());
    const win = txns.filter(inWindow), n = use.length;
    const savIds = new Set((accounts || []).filter(a => SAVINGS_RE.test(a.name)).map(a => a.id));
    let income = 0, savings = 0; const spend = {};
    for (const t of win) {
      if (A.isIncome(t)) income += t.delta;
      else if (A.isSpend(t)) spend[t.parent] = (spend[t.parent] || 0) - t.delta;
      else if (t.transfer && t.delta > 0 && savIds.has(t.acct)) savings += t.delta;      // money moved into a savings-type account
    }
    const items = {}; for (const [k, v] of Object.entries(spend)) if (k !== 'Income') items[k] = round2(v / n);
    return { months: n, from: use[0], income: round2(income / n), savings: round2(savings / n), items };
  }
  function U_monthStart(d, off) { return new Date(d.getFullYear(), d.getMonth() + off, 1); }
  const round2 = x => Math.round(x * 100) / 100;

  const sumItems = scn => Object.values(scn.items).reduce((a, b) => a + (b || 0), 0);
  function summary(scn) {
    const spend = sumItems(scn), left = scn.income - spend - scn.savings;
    return { income: scn.income, spend, savings: scn.savings, left, savingsRate: scn.income > 0 ? scn.savings / scn.income : 0, spendRate: scn.income > 0 ? spend / scn.income : 0,
      year: { savings: scn.savings * 12, left: left * 12, total: (scn.savings + left) * 12 } };
  }
  const fromBaseline = b => ({ income: b.income, savings: b.savings, items: Object.assign({}, b.items) });
  const toPct = (amount, income) => (income > 0 ? (amount / income) * 100 : 0);
  const fromPct = (pct, income) => round2((pct / 100) * income);
  const clamp = x => (Number.isFinite(x) && x > 0 ? round2(x) : 0);
  const INCOME_MAX = 12500;      // hard ceiling for the income slider / field: $150,000 a year = $12,500 a month; everything else scales with it
  // Nice slider maximum: room above both the current value and the baseline.
  const sliderMax = (value, base) => { const m = Math.max(value * 1.3, base * 2, 100), p = Math.pow(10, Math.floor(Math.log10(m))), f = m / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; };

  // Apply one edit to a scenario. `snap` is the scenario as it was when the gesture started (so dragging back restores exactly).
  //   free   : the row can use any income that is not already allocated elsewhere; it can never push spending + savings past income.
  //            (If a plan is already over income, rows can only go down.) Lowering a row leaves blank (left-over) space.
  //   locked : spending + savings stays fixed. Raising a row shrinks every other row in proportion; lowering it grows them.
  // Income is the top level: changing it scales every other row so each keeps the same % of income. Returns { value, capped } for the edited row.
  // `magnet` (dollars, optional): a drag that lands within this distance of the limit lands exactly on it.
  function applyChange(scn, snap, key, want, mode, magnet) {
    if (want === Infinity) want = Number.MAX_VALUE;      // typed "1e999": treat as "as much as possible", not as invalid
    want = clamp(want);
    if (key === 'income') {
      const asked = want; want = Math.min(want, INCOME_MAX);      // everything keeps its share of income, so a raise (or cut) scales savings and every category together
      const f = snap.income > 0 && want > 0 ? want / snap.income : 1;       // (income 0 on either side: nothing to scale from)
      scn.income = want; scn.savings = round2(snap.savings * f);
      for (const k of Object.keys(snap.items)) scn.items[k] = round2((snap.items[k] || 0) * f);
      return { value: want, capped: asked > INCOME_MAX };
    }
    const get = (s, k) => (k === 'savings' ? s.savings : (s.items[k] || 0));
    const set = (k, v) => { if (k === 'savings') scn.savings = v; else scn.items[k] = v; };
    const others = ['savings'].concat(Object.keys(snap.items)).filter(k => k !== key);
    const otherSum = others.reduce((a, k) => a + get(snap, k), 0), own0 = get(snap, key);
    let value;
    if (mode === 'locked') {
      // the pool stays fixed, but never above income (so a plan that is over income is brought back to 100% by the first edit)
      const total = own0 + otherSum, pool = round2(snap.income > 0 ? Math.min(total, snap.income) : total);
      if (magnet && want >= pool - magnet && want < pool) want = pool;
      value = Math.min(want, pool);
      const share = round2(pool - value);
      if (otherSum > 0) { let used = 0; others.forEach((k, i) => { const v = i === others.length - 1 ? round2(share - used) : round2(get(snap, k) / otherSum * share); used += v; set(k, Math.max(0, v)); }); }
      else value = Math.min(value, own0);
    } else {
      const cap = Math.max(round2(scn.income - otherSum), 0);
      if (magnet && want >= cap - magnet && want < cap) want = cap;
      value = Math.min(want, Math.max(cap, own0));
      for (const k of others) set(k, get(snap, k));
    }
    set(key, value);
    return { value, capped: value + 0.005 < want };
  }

  // Scale spending and savings down together so they add up to exactly the income (used by "Fit to income").
  function fitToIncome(scn) {
    const total = scn.savings + sumItems(scn); if (!(scn.income > 0) || total <= scn.income) return false;
    const f = scn.income / total; scn.savings = round2(scn.savings * f);
    const ks = Object.keys(scn.items); let used = scn.savings;
    ks.forEach((k, i) => { const v = i === ks.length - 1 ? round2(scn.income - used) : round2(scn.items[k] * f); scn.items[k] = Math.max(0, v); used += scn.items[k]; });
    return true;
  }

  RS.plan = { INCOME_MAX, applyChange, fitToIncome, baseline, summary, fromBaseline, toPct, fromPct, clamp, sliderMax, sumItems, SAVINGS_RE, round2 };
})(window.RS = window.RS || {});
