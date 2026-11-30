// Standing rule: a positive transaction labeled "deposit" that matches a negative transaction in a DIFFERENT account
// (same amount to the cent, within a few days) is money moving between your own accounts, not income. Both sides are
// marked as transfers so neither counts as spending or income. Each debit pairs with at most one deposit.
(function (RS) {
  const WINDOW_DAYS = 4, DAY = 864e5;
  const cents = x => Math.round(Math.abs(x) * 100);
  const isDeposit = t => /DEPOSIT/i.test((t.desc || '') + ' ' + (t.type || ''));
  // returns a Set of transaction keys (both halves of every matched pair)
  function match(txns) {
    const debits = new Map();                                   // cents -> negative transactions
    for (const t of txns) if (t.delta < 0) { const c = cents(t.delta); (debits.get(c) || debits.set(c, []).get(c)).push(t); }
    const used = new Set(), out = new Set();
    const deposits = txns.filter(t => t.delta > 0 && isDeposit(t)).sort((a, b) => a.ts - b.ts);
    for (const d of deposits) {
      let best = null, bestGap = Infinity;
      for (const n of debits.get(cents(d.delta)) || []) {
        if (n.acct === d.acct || used.has(n.key)) continue;
        const gap = Math.abs(n.ts - d.ts) / DAY;
        if (gap <= WINDOW_DAYS && gap < bestGap) { best = n; bestGap = gap; }
      }
      if (best) { used.add(best.key); out.add(best.key); out.add(d.key); }
    }
    return out;
  }
  RS.transfers = { match, isDeposit, WINDOW_DAYS };
})(window.RS = window.RS || {});
