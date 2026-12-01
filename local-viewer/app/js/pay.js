// Paycheck estimator (pure, offline): salary -> federal / FICA / state / local taxes and payroll deductions -> take-home per paycheck.
// An ESTIMATE of what a year of pay works out to, not tax advice: it assumes the standard deduction, wages only (plus any
// "other household income" you enter), and ignores credits other than the child tax credit. Your real withholding can differ.
// Rates and brackets live in taxdata.js (RS.paydata).
(function (RS) {
  const D = () => RS.paydata, r2 = x => Math.round(x * 100) / 100;
  const FILINGS = [['single', 'Single'], ['married', 'Married filing jointly'], ['hoh', 'Head of household']];

  // tax on `taxable` dollars through a bracket list [[upToOrNull, rate], ...]
  function bracketTax(taxable, brackets) {
    let prev = 0, t = 0;
    for (const [top, rate] of brackets || []) {
      const hi = top == null ? Infinity : top;
      if (taxable > prev) t += (Math.min(taxable, hi) - prev) * rate;
      prev = hi; if (taxable <= hi) break;
    }
    return t;
  }
  const schedule = (st, filing) => (st && (st[filing] || st.single)) || { std: 0, exemption: 0, brackets: [] };

  // Federal income tax for a household with `wages` (already net of pre-tax deductions), after the standard deduction and child credit.
  function federalTax(wages, filing, kids) {
    const F = D().federal, s = F[filing] || F.single;
    const taxable = Math.max(0, wages - s.std), tax = bracketTax(taxable, s.brackets);
    const phase = filing === 'married' ? F.ctcPhaseoutMarried : F.ctcPhaseoutSingle;
    let credit = Math.max(0, kids || 0) * F.childTaxCredit;
    if (wages > phase) credit = Math.max(0, credit - Math.ceil((wages - phase) / 1000) * 50);
    return Math.max(0, tax - credit);
  }
  function stateTax(code, wages, filing, kids) {
    const st = D().states[code]; if (!st || st.type === 'none') return { tax: 0, taxable: 0 };
    const s = schedule(st, filing), filers = filing === 'married' ? 2 : 1;
    const taxable = Math.max(0, wages - (s.std || 0) - (s.exemption || 0) * filers - (st.dependentExemption || 0) * (kids || 0));
    let tax = bracketTax(taxable, s.brackets);
    // credits some states use instead of exemptions (NE, OR, UT): subtracted from the tax, never below zero. (UT's phase-out for higher incomes is not modeled.)
    const credit = (st.exemptionCredit || 0) * filers + (st.dependentCredit || 0) * (kids || 0) + (st.stdCredit ? (st.stdCredit[filing] || st.stdCredit.single || 0) : 0);
    return { tax: Math.max(0, tax - credit), taxable };
  }

  // input (annual dollars unless noted):
  //   gross, cadId, filing, kids, state, localRate (fraction), otherIncome (other household wages, taxed first so this job sits on top of them),
  //   k401Pct (traditional, % of gross), roth401Pct, premiums (health/dental/vision per YEAR, pre-tax), hsa (per year), otherPreTax (per year),
  //   postTax (per year: union dues, garnishments, Roth IRA payroll, etc.), age50 (bool; only affects the 401(k) limit)
  function estimate(inp) {
    const d = D(), G = Math.max(0, +inp.gross || 0), per = (RS.recurring.CAD[inp.cadId] || {}).perYear || 12;
    const filing = inp.filing || 'single', kids = inp.kids || 0, code = inp.state || '', other = Math.max(0, +inp.otherIncome || 0);
    const stt = d.states[code] || { type: 'none' };
    const lim = d.contribLimits || {}, k401Max = (lim.k401Deferral || 0) + (inp.age50 ? (lim.k401Catchup50 || 0) : 0);
    const k401 = Math.min(G * Math.max(0, (+inp.k401Pct || 0)) / 100, k401Max || Infinity), roth = Math.min(G * Math.max(0, (+inp.roth401Pct || 0)) / 100, Math.max(0, (k401Max || Infinity) - k401));
    const prem = Math.max(0, +inp.premiums || 0), hsa = Math.max(0, +inp.hsa || 0), oth = Math.max(0, +inp.otherPreTax || 0), post = Math.max(0, +inp.postTax || 0);
    const sec125 = Math.min(G, prem + hsa + oth);                                   // cafeteria-plan items: out of federal, FICA and (mostly) state wages
    const ficaWages = Math.max(0, G - sec125);                                       // 401(k) deferrals are still subject to FICA
    const fedWages = Math.max(0, ficaWages - k401);
    // federal: this job's share = household tax with it minus household tax without it
    const fed = Math.max(0, federalTax(fedWages + other, filing, kids) - federalTax(other, filing, kids));
    const fc = d.fica, ss = fc.ssRate * Math.min(ficaWages, fc.ssWageBase), med = fc.medicareRate * ficaWages + fc.addlMedicareRate * Math.max(0, ficaWages - (fc.addlMedicareThreshold.single || 200000));
    // state
    const sWages = Math.max(0, G - (stt.excludesHsa === false ? prem + oth : sec125) - (stt.taxes401k ? 0 : k401));
    const withJob = stateTax(code, sWages + other, filing, kids), without = stateTax(code, other, filing, kids);
    const state = Math.max(0, withJob.tax - without.tax);
    const loc = Math.max(0, +inp.localRate || 0) * (inp.localBase === 'taxable' ? Math.max(0, withJob.taxable - without.taxable) : sWages);
    let sp = 0; const spList = [];                                                   // state payroll taxes: disability / paid family leave
    for (const t of (d.statePayroll || {})[code] || []) { if (t.employeePaid === false) continue; const amt = Math.min((t.rate || 0) * Math.min(G, t.wageCap || Infinity), t.annualMax || Infinity); if (amt > 0) { sp += amt; spList.push({ name: t.name, amount: amt }); } }
    const taxes = fed + ss + med + state + loc + sp, pre = k401 + sec125, deductions = pre + roth + post;
    const net = G - taxes - deductions;
    const lines = [['Gross pay', G], ['Federal income tax', -fed], ['Social Security', -ss], ['Medicare', -med]];
    if (state) lines.push([`${stt.name || code} income tax`, -state]); if (loc) lines.push(['Local income tax', -loc]);
    for (const t of spList) lines.push([t.name, -t.amount]);
    if (k401) lines.push(['401(k) / 403(b) (pre-tax)', -k401]); if (roth) lines.push(['Roth 401(k)', -roth]);
    if (prem) lines.push(['Health, dental, vision', -prem]); if (hsa) lines.push(['HSA', -hsa]); if (oth) lines.push(['Other pre-tax', -oth]); if (post) lines.push(['Other after-tax', -post]);
    return { gross: G, per, net, netCheck: r2(net / per), taxes, effective: G > 0 ? taxes / G : 0, takeHomePct: G > 0 ? net / G : 0, lines: lines.map(([n, a]) => ({ name: n, annual: r2(a), check: r2(a / per) })),
      parts: { fed, ss, med, state, local: loc, statePayroll: sp, k401, roth, premiums: prem, hsa, otherPreTax: oth, postTax: post }, marginal: null };
  }

  // Saved form values (deductions entered PER PAYCHECK, local tax as a percent) -> estimate() input for a given gross salary and pay frequency.
  const fromCalc = (c, gross, cadId, autoOther) => {
    const per = (RS.recurring.CAD[cadId] || {}).perYear || 12;
    return { gross, cadId, filing: c.filing, kids: c.kids, state: c.state, localRate: (c.localPct || 0) / 100, localBase: c.state === 'MD' ? 'taxable' : 'wages',
      otherIncome: c.otherIncome == null ? autoOther || 0 : c.otherIncome, k401Pct: c.k401Pct, roth401Pct: c.roth401Pct, premiums: (c.premiums || 0) * per, hsa: (c.hsa || 0) * per,
      otherPreTax: (c.otherPre || 0) * per, postTax: (c.post || 0) * per, age50: !!c.age50 };
  };

  RS.pay = { fromCalc, estimate, bracketTax, federalTax, stateTax, FILINGS };
})(window.RS = window.RS || {});
