// Synthetic data for trying the app without a bank connection. Not real; generated deterministically.
(function (RS) {
  let seed = 7;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const MERCH = [
    ['POS_DEBIT', 3, 14, 110, ['KROGER #482', 'PUBLIX SUPER MARKET 1120', 'ALDI 72014', 'COSTCO WHSE #1033']],
    ['POS_DEBIT', 2, 6, 48, ['CHICK-FIL-A #02214', 'STARBUCKS STORE 8841', 'CHIPOTLE 1920', 'DOORDASH*TACO BELL', "MCDONALD'S F1294"]],
    ['POS_DEBIT', 2, 25, 70, ['SHELL OIL 57444', 'EXXON MOBIL 4411', 'QUIKTRIP 3382']],
    ['POS_DEBIT', 1, 8, 30, ['UBER TRIP', 'LYFT RIDE', 'PARKING METER 118']],
    ['POS_DEBIT', 2, 12, 160, ['AMAZON MKTPL*2K4', 'TARGET 00021842', 'WALMART SUPERCENTER', 'BEST BUY 00001']],
    ['POS_DEBIT', 1, 9, 22, ['APPLE.COM/BILL', 'OPENAI CHATGPT']],
    ['POS_DEBIT', 1, 14, 90, ['CVS PHARMACY 4412', 'WALGREENS #9921', 'DENTAL ASSOCIATES']],
    ['POS_DEBIT', 1, 10, 60, ["JOE'S LAWN SERVICE", 'BRIGHTSIDE SERVICES', 'K9 PLAYHOUSE']],   // deliberately unmatched
  ];
  RS.demoData = function () {
    seed = 7;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const mk = (days, desc, amount, type) => { const d = new Date(+today - days * 864e5); return { id: 't' + Math.floor(rnd() * 1e9), transactionDate: d.toISOString().slice(0, 10) + 'T00:00:00Z', description: desc, amount, transactionType: type }; };
    const chk = [], sav = [];
    for (let day = 0; day < 420; day++) {
      for (const [type, perWeek, lo, hi, names] of MERCH) if (rnd() < perWeek / 7) chk.push(mk(day, pick(names), +(lo + rnd() * (hi - lo)).toFixed(2), type));
      const d = new Date(+today - day * 864e5);
      if (d.getDate() === 1) { chk.push(mk(day, 'RENT PAYMENT SUNRISE APARTMENTS', 1450, 'ONLINE_DEBIT')); chk.push(mk(day, 'GEICO INSURANCE', 128.4, 'ACH_DEBIT')); }
      if (d.getDate() === 9) chk.push(mk(day, 'NETFLIX.COM', 15.49, 'POS_DEBIT'));
      if (d.getDate() === 12) chk.push(mk(day, 'SPOTIFY USA', 11.99, 'POS_DEBIT'));
      if (d.getDate() === 20) chk.push(mk(day, 'COMCAST XFINITY INTERNET', 79.99, 'ACH_DEBIT'));
      if (d.getDate() === 5) chk.push(mk(day, 'DUKE ENERGY ELECTRIC', +(70 + rnd() * 60).toFixed(2), 'ACH_DEBIT'));
      if (d.getDate() === 15 || d.getDate() === 28) chk.push(mk(day, 'PAYROLL DEPOSIT ACME CORP', 2184.55, 'MISCELLANEOUS_CREDIT'));
      if (d.getDate() === 12) chk.push(mk(day, 'ONLINE TRANSFER TO SAVINGS', 300, 'TRANSFER_DEBIT'));
      if (d.getDate() === 12) sav.push(mk(day, 'ONLINE TRANSFER FROM CHECKING', -300 * -1, 'TRANSFER_CREDIT'));
    }
    chk.sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));
    let bal = 2400; for (const t of chk.slice().reverse()) { bal += /CREDIT/.test(t.transactionType) ? t.amount : -t.amount; t.ledgerBalance = +bal.toFixed(2); }
    let sb = 5000; for (const t of sav.slice().reverse()) { sb += t.amount; t.ledgerBalance = +sb.toFixed(2); }
    return {
      fetchedAt: new Date().toISOString(), days: 365, accounts: [
        { account: { id: 'chk', description: 'Free Checking', displayAccountNumber: '1234', currentBalance: bal, availableBalance: bal }, transactions: chk },
        { account: { id: 'sav', description: 'Share Savings', displayAccountNumber: '0001', currentBalance: sb, availableBalance: sb }, transactions: sav },
      ],
    };
  };
})(window.RS = window.RS || {});
