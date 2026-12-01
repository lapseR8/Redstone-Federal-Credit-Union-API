// Data store: normalizes bank data into transactions, categorizes them, and keeps what you teach it.
//   precedence per transaction:  your override  >  pinned merchant  >  trained model  >  keyword fallback
//   every manual change also trains the model, so future transactions follow it.
(function (RS) {
  const T = RS.tax, M = RS.model;
  const listeners = new Set();
  const num = v => { const s = String(v).trim(), neg = /^\(.*\)$/.test(s), n = parseFloat(s.replace(/[$,()\s]/g, '')); return Number.isNaN(n) ? NaN : neg ? -Math.abs(n) : n; };
  const CREDIT = /CREDIT|DEPOSIT|DIVIDEND|INTEREST|REFUND/i, DEBITISH = /DEBIT|WITHDRAW|CHARGE|FEE|RETURN|REVERSAL|PAYMENT/i;

  function parseDate(s) {
    const iso = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3]);
    const us = String(s || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (us) return new Date(+us[3], +us[1] - 1, +us[2]);
    const d = new Date(s); return Number.isNaN(+d) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  const txKey = t => t.id || [t.transactionDate, t.amount, t.description, t.ledgerBalance].join('|');

  const S = RS.store = {
    accounts: [], txns: [], byKey: new Map(), fetchedAt: null,
    prefs: { overrides: {}, pins: {}, recurring: { confirmed: {}, dismissed: {}, manual: [] }, plans: { list: [], activeId: null } },   // overrides: txKey -> category id.  pins: merchantKey -> category id.
    model: M.empty(),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit() { listeners.forEach(fn => fn()); },

    setData(data) {
      const accounts = [], txns = [];
      for (const entry of (data && data.accounts) || []) {
        const a = entry.account || {};
        const list = entry.transactions || [];
        // Some data carries signed amounts (negative = money out); otherwise direction comes from the transaction type.
        const signed = list.some(t => num(t.amount) < 0);
        const acct = { id: String(a.id), name: a.nickname || a.description || a.accountType || 'Account', mask: a.displayAccountNumber || '', balance: num(a.currentBalance ?? a.balance), type: String(a.accountType || a.hostAccountType || ''), stale: !!a.stale };
        accounts.push(acct);
        for (const t of list) {
          const amount = num(t.amount), d = parseDate(t.transactionDate);
          if (!d || Number.isNaN(amount)) continue;
          const type = t.transactionType || '';
          const delta = signed ? amount : (CREDIT.test(type) && !DEBITISH.test(type) ? Math.abs(amount) : -Math.abs(amount));
          const desc = (t.description || t.generatedDescription || '').trim();
          txns.push({ key: acct.id + ':' + txKey(t), acct: acct.id, acctName: acct.name, mask: acct.mask, date: d, ts: +d, desc, type, delta, balance: num(t.ledgerBalance), mkey: RS.cats.merchantKey(desc), raw: t });
        }
      }
      S.accounts = accounts; S.txns = txns; S.byKey = new Map(txns.map(t => [t.key, t])); S.fetchedAt = data && data.fetchedAt || null;
      S.recat(); S.emit();
    },

    recat() {
      const { overrides, pins } = S.prefs, paired = RS.transfers.match(S.txns);
      for (const t of S.txns) {
        const o = overrides[t.key], p = t.mkey && pins[t.mkey];
        let cat, src, conf = 1, hint = null;
        if (o && T.byId[o]) { cat = o; src = 'you'; }
        else if (p && T.byId[p]) { cat = p; src = 'pinned'; }
        else if (/TRANSFER|XFER/i.test(t.type) || paired.has(t.key)) { cat = M.TRANSFER; src = 'rule'; }
        else { const pr = M.predict(S.model, t.desc, t.delta); cat = pr.cat; src = pr.src; conf = pr.conf; hint = pr.hint || null; }
        const c = T.of(cat);
        t.cat = c.id; t.catName = c.name; t.parent = c.parent; t.hue = c.hue; t.transfer = c.transfer; t.src = src; t.conf = conf; t.hint = hint;
        t.edited = src === 'you'; t.pinned = src === 'pinned';
        t.review = (src === 'none' || src === 'guess' || src === 'keyword') && !c.transfer;   // not backed by training or by you
        // standing rule: money coming in that is filed under anything but Income is flagged (refunds are the usual innocent case) until you confirm it
        t.incomeMiss = t.delta > 0 && !c.transfer && c.parent !== 'Income' && src !== 'you' && src !== 'pinned';
        if (t.incomeMiss) t.review = true;
      }
    },

    // ---- teaching ----
    // Change specific transactions. With `pin`, every transaction from that merchant (now and later) follows it.
    setCategory(keys, catId, pin) {
      const tx = keys.map(k => S.byKey.get(k)).filter(Boolean);
      for (const t of tx) { S.prefs.overrides[t.key] = catId; M.learn(S.model, t.desc, t.delta, catId, 2, { manual: true }); }
      if (pin && tx[0] && tx[0].mkey) S.pinMerchant(tx[0].mkey, catId, true);
      S.afterEdit();
    },
    pinMerchant(mkey, catId, deferEdit) {
      const group = S.txns.filter(t => (t.mkey || t.desc) === mkey), sample = group[0]; if (!sample) return;
      if (!sample.mkey) { for (const t of group) { S.prefs.overrides[t.key] = catId; M.learn(S.model, t.desc, t.delta, catId, 2, { manual: true }); } if (!deferEdit) S.afterEdit(); return; }
      S.prefs.pins[mkey] = catId;
      for (const t of S.txns) if (t.mkey === mkey) delete S.prefs.overrides[t.key];
      M.learn(S.model, sample.desc, sample.delta, catId, 8, { manual: true, exclusive: true });
      if (!deferEdit) S.afterEdit();
    },
    unpin(mkey) { delete S.prefs.pins[mkey]; S.afterEdit(); },
    resetCategory(keys) { for (const k of keys) delete S.prefs.overrides[k]; S.afterEdit(); },
    afterEdit() { S.recat(); S.emit(); S.savePrefs(); S.saveModel(); },

    // ---- recurring bills and subscriptions (stored in prefs; the app only ever reads your transactions) ----
    afterPrefsOnly() { S.emit(); S.savePrefs(); },
    confirmRecurring(c) {
      const r = S.prefs.recurring; r.confirmed[c.key] = { id: c.key, name: c.name, kind: c.kind, amount: c.amount, cadenceId: c.cadenceId, dom: c.dom, due: c.due, parent: c.parent, hue: c.hue, desc: c.desc, sign: c.sign };
      delete r.dismissed[c.key]; S.afterPrefsOnly();
    },
    dismissRecurring(key) { const r = S.prefs.recurring; r.dismissed[key] = true; delete r.confirmed[key]; S.afterPrefsOnly(); },
    restoreDismissed() { S.prefs.recurring.dismissed = {}; S.afterPrefsOnly(); },
    updateRecurring(key, patch) {
      const r = S.prefs.recurring, it = r.confirmed[key] || r.manual.find(m => 'manual:' + m.id === key); if (!it) return;
      Object.assign(it, patch, 'due' in patch ? { pinnedDue: true } : {}); S.afterPrefsOnly();
    },
    removeRecurring(key) { const r = S.prefs.recurring; if (r.confirmed[key]) delete r.confirmed[key]; else r.manual = r.manual.filter(m => 'manual:' + m.id !== key); S.afterPrefsOnly(); },
    setTaxProfile(calc) { S.prefs.taxProfile = Object.assign({}, calc, { otherIncome: null }); },   // remembered as the default for the next income you add
    addManualRecurring(item) { S.prefs.recurring.manual.push(Object.assign({ id: 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }, item)); S.afterPrefsOnly(); },

    trainFromCsv(text, name) { const r = M.trainFromCsv(S.model, text, name); S.recat(); S.emit(); S.saveModel(); return r; },
    resetModel() { S.model = M.empty(); S.recat(); S.emit(); S.saveModel(); },

    // ---- persistence: the desktop app keeps these in its data folder; elsewhere fall back to localStorage ----
    bridge() { return window.redstoneApp && window.redstoneApp.getPrefs ? window.redstoneApp : null; },
    async loadAll() {
      const b = S.bridge(); let p = null, m = null;
      try { p = b ? await b.getPrefs() : JSON.parse(localStorage.getItem('rs_prefs') || 'null'); } catch {}
      try { m = b ? await b.getModel() : JSON.parse(localStorage.getItem('rs_model') || 'null'); } catch {}
      if (p && typeof p === 'object') S.prefs = { overrides: p.overrides || {}, pins: p.pins || {}, recurring: Object.assign({ confirmed: {}, dismissed: {}, manual: [] }, p.recurring || {}), plans: Object.assign({ list: [], activeId: null }, p.plans || {}), taxProfile: p.taxProfile || null };
      try { if (m && typeof m === 'object' && m.v === 1) S.model = M.restore(Object.assign(M.empty(), m)); } catch { S.model = M.empty(); }
      S.recat(); S.emit();
    },
    savePrefs() { S._later('_tp', () => { const b = S.bridge(); if (b) b.setPrefs(S.prefs); else localStorage.setItem('rs_prefs', JSON.stringify(S.prefs)); }); },
    saveModel() {
      S._later('_tm', () => {
        const json = JSON.stringify(S.model, (k, v) => (k === '_V' ? undefined : v)), b = S.bridge();
        if (b) b.setModel(JSON.parse(json)); else localStorage.setItem('rs_model', json);
      });
    },
    _later(slot, fn) { clearTimeout(S[slot]); S[slot] = setTimeout(() => { try { fn(); } catch {} }, 300); },
  };
})(window.RS = window.RS || {});
