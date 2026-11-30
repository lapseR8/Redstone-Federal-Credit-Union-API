// Learning categorizer. Pure data in, data out: no DOM, no network.
//   merchant lexicon  : "KROGER" -> {category: count}, with recent amounts to tell apart e.g. gas vs snacks at one store
//   naive Bayes       : for merchants never seen, from the words in the description (+ whether money came in or went out)
//   built-in rules    : categories.js. Brand-specific ones are trusted outright (so a fresh install is useful on first launch);
//                       generic-word ones are only a hint that still goes to review
// Trained from a categorized CSV export and from every manual correction you make.
(function (RS) {
  const T = RS.tax, C = RS.cats;
  const TRANSFER = T.ensure('Transfer', 'Transfer');
  const TRANSFER_RE = /\b(INTERNET|ONLINE|MOBILE) TRANSFER\b|\bXFER\b/;
  const ALPHA = 0.1, MIN_GUESS = 0.6, KEEP_AMOUNTS = 8, MIN_TRAINED = 300;

  const empty = () => ({ v: 1, n: 0, base: 0, corrections: 0, lex: {}, tok: {}, cc: {}, extra: [], sources: [] });
  const feats = (desc, delta) => [...new Set(C.tokens(desc).slice(0, 3))].concat(delta > 0 ? '__IN' : '__OUT');
  const bump = (o, k, w) => { o[k] = (o[k] || 0) + w; };

  // Taxonomy additions that came from imported data are stored with the model; re-create them on load.
  function restore(m) { for (const [p, c] of m.extra || []) T.ensure(p, c); return m; }

  function learn(m, desc, delta, catId, w = 1, opts = {}) {
    if (!catId || T.isNone(catId)) return;
    const k = C.merchantKey(desc);
    if (k) {
      const e = m.lex[k] || (m.lex[k] = { c: {}, a: {} });
      if (opts.exclusive) for (const c of Object.keys(e.c)) if (c !== catId) { e.c[c] = Math.floor(e.c[c] / 2); if (!e.c[c]) { delete e.c[c]; delete e.a[c]; } }
      bump(e.c, catId, w);
      const arr = e.a[catId] || (e.a[catId] = []); arr.push(Math.round(Math.abs(delta) * 100) / 100); if (arr.length > KEEP_AMOUNTS) arr.shift();
    }
    for (const f of feats(desc, delta)) bump(m.tok[f] || (m.tok[f] = {}), catId, w);
    bump(m.cc, catId, w); m.n = (m.n || 0) + w;
    m._V = 0;
    if (opts.manual) m.corrections++;
  }

  const trainedN = m => (m.n ? m.n : Object.values(m.cc).reduce((a, b) => a + b, 0));   // weighted examples seen

  function guess(m, desc, delta) {
    const cats = Object.keys(m.cc);
    if (!cats.length) return null;
    const fs = feats(desc, delta);
    const V = m._V || (m._V = Object.keys(m.tok).length + 1);
    let total = 0; for (const c of cats) total += m.cc[c];
    const lp = cats.map(c => { let s = Math.log((m.cc[c] + 1) / (total + cats.length)); for (const f of fs) s += Math.log((((m.tok[f] || {})[c]) || 0) + ALPHA) - Math.log(m.cc[c] + ALPHA * V); return s; });
    const mx = Math.max(...lp); const ex = lp.map(x => Math.exp(x - mx)); const z = ex.reduce((a, b) => a + b, 0);
    let bi = 0; ex.forEach((x, i) => { if (x > ex[bi]) bi = i; });
    return { cat: cats[bi], conf: ex[bi] / z };
  }

  // -> { cat, conf (0..1), src: 'rule' | 'learned' | 'guess' | 'keyword' | 'none' }
  function predict(m, desc, delta) {
    if (TRANSFER_RE.test(C.normalize(desc))) return { cat: TRANSFER, conf: 1, src: 'rule' };
    const e = m.lex[C.merchantKey(desc)];
    if (e) {
      const ent = Object.entries(e.c), total = ent.reduce((a, [, n]) => a + n, 0);
      let cat = ent.sort((a, b) => b[1] - a[1])[0][0];
      if (ent.length > 1) { // same merchant, several categories: the closest past amount decides
        const a = Math.abs(delta); let bd = Infinity;
        for (const [c, arr] of Object.entries(e.a)) for (const x of arr) { const d = Math.abs(x - a); if (d < bd) { bd = d; cat = c; } }
      }
      return { cat, conf: Math.min(0.99, (e.c[cat] || 0) / total), src: 'learned' };
    }
    // A word-based guess is only trustworthy with real training data. With a handful of corrections it would just
    // echo whatever was taught last, so below MIN_TRAINED examples the keyword rules go first and the guess is only a hint.
    const g = guess(m, desc, delta), trained = trainedN(m) >= MIN_TRAINED;
    if (trained && g && g.conf >= MIN_GUESS) return { cat: g.cat, conf: g.conf, src: 'guess' };
    // Built-in rules. A confident (brand-specific) rule is trusted from the very first launch; a weak (generic word) one is a hint to review.
    const kw = C.match(desc, delta);
    if (!T.isNone(kw.id)) return kw.strong ? { cat: kw.id, conf: 0.9, src: 'rule' } : { cat: kw.id, conf: 0.5, src: 'keyword' };
    return { cat: trained && g ? g.cat : T.NONE, conf: trained && g ? g.conf : 0, src: 'none', hint: trained && g ? g.cat : null };
  }

  // ---- CSV import ----
  function parseCsv(text) {
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(f); f = ''; }
      else if (ch === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
      else if (ch !== '\r') f += ch;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    const head = (rows.shift() || []).map(h => h.replace(/^﻿/, '').trim().toLowerCase());
    return rows.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
  }

  // Turn parsed CSV records into labelled examples (skipping uncategorized rows).
  function examples(recs, m) {
    const out = []; let skipped = 0;
    for (const r of recs) {
      const desc = r['original description'] || r['description'] || '';
      const amt = parseFloat(String(r['amount'] || '').replace(/[$,]/g, ''));
      const cat = (r['category'] || '').trim(), par = (r['parent category'] || cat).trim();
      if (!desc || Number.isNaN(amt) || !cat || /^uncategorized$/i.test(par) && /^uncategorized$/i.test(cat)) { skipped++; continue; }
      const known = !!T.byId[par + '|' + cat];
      const id = T.ensure(par, cat);
      if (!known && !m.extra.some(([p, c]) => p === par && c === cat)) m.extra.push([par, cat]);
      const credit = /credit/i.test(r['type'] || '') || (!r['type'] && amt > 0);
      out.push({ desc, delta: credit ? Math.abs(amt) : -Math.abs(amt), id });
    }
    return { out, skipped };
  }

  function trainFromCsv(m, text, name) {
    const recs = parseCsv(text), { out, skipped } = examples(recs, m);
    for (const x of out) learn(m, x.desc, x.delta, x.id, 1);
    m.base += out.length;
    m.sources.push({ kind: 'csv', name: name || 'CSV', n: out.length, skipped, at: Date.now() });
    return { added: out.length, skipped };
  }

  const stats = m => ({ base: m.base, corrections: m.corrections, merchants: Object.keys(m.lex).length, sources: m.sources });

  RS.model = { empty, restore, learn, predict, parseCsv, trainFromCsv, stats, TRANSFER };
})(window.RS = window.RS || {});
