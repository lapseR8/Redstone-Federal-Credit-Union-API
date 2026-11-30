// A compact table of individual transactions with every field the bank gave us, so you can identify each one.
// Used under merchants on the Categories page and under detected recurring items. Descriptions are always set as text.
(function (RS) {
  const { h, money, signed } = RS.util;
  const wd = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const tm = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  // The bank's date usually has no clock time; when it does (non-midnight), show it.
  function when(t) {
    const raw = t.raw || {}, m = String(raw.transactionDate || '').match(/T(\d{2}):(\d{2})/), eff = String(raw.effectiveDate || '').slice(0, 10), main = wd.format(t.date);
    let time = null; if (m && (m[1] !== '00' || m[2] !== '00')) { const d = new Date(String(raw.transactionDate)); if (!Number.isNaN(+d)) time = tm.format(d); }
    const posted = eff && eff !== String(raw.transactionDate || '').slice(0, 10) ? 'posted ' + eff : null;
    return { main, time, posted };
  }
  // txns: store transactions. opts: { limit (default 60), onCategory(anchor, txn) }
  function table(txns, opts = {}) {
    const limit = opts.limit || 60, list = [...txns].sort((a, b) => b.ts - a.ts);
    const wrap = h('div', { class: 'txlist' });
    const draw = n => {
      const rows = list.slice(0, n).map(t => {
        const w = when(t), raw = t.raw || {};
        const cat = h('button', { class: 'pill small' + (t.hue == null ? ' is-none' : '') + (t.review ? ' is-guess' : ''), type: 'button', style: t.hue == null ? '' : `--h:${t.hue}`, title: t.incomeMiss ? 'Money came in but this is not an income category; click to confirm or change' : t.review ? 'Automatic guess; click to confirm or change' : 'Change category', onclick: e => RS.ui.openCategoryMenu(e.currentTarget, [t.key], t) },
          h('span', { class: 'dot' }), h('span', { class: 't' }, t.catName));
        return h('tr', null,
          h('td', { class: 'tx-when' }, h('div', null, w.main), w.time ? h('div', { class: 'sub' }, w.time) : null, w.posted ? h('div', { class: 'sub' }, w.posted) : null),
          h('td', { class: 'tx-desc' }, h('div', { class: 'full' }, t.desc || '(no description)'), h('div', { class: 'sub' }, [raw.transactionType ? String(raw.transactionType).replace(/_/g, ' ').toLowerCase() : null, raw.id ? 'id ' + String(raw.id).slice(-6) : null, raw.exportTNUM ? 'ref ' + String(raw.exportTNUM).slice(-6) : null].filter(Boolean).join(', '))),
          h('td', { class: 'tx-acct' }, h('div', null, t.acctName), t.mask ? h('div', { class: 'sub' }, '*' + String(t.mask).replace(/^\*+/, '')) : null),
          h('td', { class: 'tx-cat' }, cat, h('div', { class: 'sub' }, ({ you: 'set by you', pinned: 'pinned merchant', learned: 'learned', guess: 'guess', keyword: 'keyword guess', rule: 'built-in rule', none: 'unknown' })[t.src] || '')),
          h('td', { class: 'r num' }, h('span', { class: 'amt' + (t.delta > 0 ? ' pos' : '') }, signed(t.delta)), h('div', { class: 'sub' }, 'bal ' + money(t.balance))));
      });
      wrap.replaceChildren(h('table', { class: 'tx tx-mini' }, h('thead', null, h('tr', null, h('th', null, 'Date'), h('th', null, 'Description'), h('th', null, 'Account'), h('th', null, 'Category'), h('th', { class: 'r' }, 'Amount'))), h('tbody', null, ...rows)),
        list.length > n ? h('div', { class: 'more' }, h('button', { class: 'btn', type: 'button', onclick: () => draw(n + 100) }, `Show ${Math.min(100, list.length - n)} more (${list.length - n} remaining)`)) : null);
    };
    draw(limit); return wrap;
  }
  RS.txlist = { table, when };
})(window.RS = window.RS || {});
