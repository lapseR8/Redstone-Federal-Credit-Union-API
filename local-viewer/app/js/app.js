// App wiring: hash router, page transitions, desktop-bridge sync status, file loading, toast.
(function (RS) {
  const { $, h } = RS.util, S = RS.store;
  const A = window.redstoneApp || null;

  RS.ui.toast = msg => {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(RS.ui._tt); RS.ui._tt = setTimeout(() => { t.hidden = true; }, 3400);
  };
  RS.ui.hasBridge = () => !!A;
  RS.ui.refresh = () => A && A.refresh();

  // ---- loading data / training files ----
  function readFile(file, cb) { if (!file) return; const r = new FileReader(); r.onload = () => cb(String(r.result), file.name); r.readAsText(file); }
  function loadData(file) {
    readFile(file, text => { try { const d = JSON.parse(text); if (!Array.isArray(d.accounts)) throw 0; S.setData(d); } catch { RS.ui.toast('That file is not a Redstone data export.'); } });
  }
  function trainCsv(file) {
    readFile(file, (text, name) => {
      try {
        const r = S.trainFromCsv(text, name);
        if (!r.added) RS.ui.toast('No categorized rows found. The CSV needs Description, Amount, Type and Category columns.');
        else RS.ui.toast(`Learned from ${r.added.toLocaleString()} categorized transactions` + (r.skipped ? ` (${r.skipped.toLocaleString()} skipped)` : ''));
      } catch { RS.ui.toast('Could not read that CSV.'); }
    });
  }
  RS.ui.emptyNoData = el => {
    el.replaceChildren(
      h('h2', null, 'No transactions yet'),
      h('p', null, A ? 'Press Refresh from bank to fetch your transactions.' : 'Open an exported data file, or try the app with sample data.'),
      h('div', { class: 'actions' },
        A ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => A.refresh() }, 'Refresh from bank')
          : [h('button', { class: 'btn btn-primary', type: 'button', onclick: () => S.setData(RS.demoData()) }, 'Load sample data'), h('button', { class: 'btn', type: 'button', onclick: () => $('fileIn').click() }, 'Open data file')]));
  };

  // ---- router ----
  const ROUTES = {
    dashboard: a => RS.pages.dashboard(a), transactions: () => RS.txPage.render(), spending: a => RS.pages.spending(a),
    trends: a => RS.pages.trends(a), categories: a => RS.catPage.render(a), recurring: a => RS.recPage.render(a), plan: a => RS.planPage.render(a),
  };
  let route = null;
  function show(name, animate) {
    if (!ROUTES[name]) name = 'dashboard';
    const changed = name !== route; route = name;
    document.querySelectorAll('.page').forEach(p => { p.hidden = p.id !== 'page-' + name; });
    document.querySelectorAll('#nav [data-route]').forEach(a => { if (a.dataset.route === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const page = $('page-' + name);
    ROUTES[name](animate !== false && changed);
    if (changed && !RS.util.reduced()) { page.classList.remove('page-in'); void page.offsetWidth; page.classList.add('page-in'); }
    if (changed) $('main').scrollTo({ top: 0 });
    document.title = 'Redstone Local';
  }
  RS.nav = {
    go(name, filters) {
      if (name === 'transactions' && filters) RS.txPage.show(filters);
      if (location.hash !== '#/' + name) { history.pushState(null, '', '#/' + name); }
      show(name, true);
    },
  };
  window.addEventListener('popstate', () => show(location.hash.replace(/^#\//, ''), true));

  // keep the visible page and the sidebar badge current as data or learning changes
  function refreshChrome() {
    const n = RS.merchants().filter(m => m.review).length, b = $('reviewBadge');
    b.hidden = n === 0; b.textContent = n > 99 ? '99+' : n;
  }
  S.subscribe(() => { refreshChrome(); if (route && route !== 'transactions') ROUTES[route](false); });

  // ---- sync status (desktop app) ----
  let have = 0, cur = null;
  const ago = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' d ago'; };
  function paintSync() {
    const el = $('syncText'); if (!A || !cur) return;
    el.classList.toggle('is-error', cur.kind === 'error');
    $('refreshBtn').disabled = cur.kind === 'requested';
    if (cur.kind === 'requested') el.textContent = 'Updating…';
    else if (cur.kind === 'error') el.textContent = 'Update failed: ' + cur.message;
    else if (cur.kind === 'saved') el.textContent = `Saved data from ${ago(Date.now() - have)}. Not signed in.`;
    else el.textContent = have ? `Updated ${ago(Date.now() - have)}` : 'No data yet';
  }
  function apply(s) {
    if (!s) return; cur = s;
    if (s.data && s.updatedAt !== have) { have = s.updatedAt; S.setData(s.data); }
    else if (!s.data && S.txns.length) { have = 0; S.setData(null); }
    paintSync();
  }

  // ---- appearance ----
  $('expectedBtn').addEventListener('click', () => RS.expected.open());
  $('themeSel').value = RS.theme.get();
  $('themeSel').addEventListener('change', e => RS.theme.set(e.target.value));
  document.addEventListener('themechange', () => { $('themeSel').value = RS.theme.get(); });

  // ---- start ----
  RS.txPage.init();
  $('fileIn').addEventListener('change', e => loadData(e.target.files[0]));
  $('csvIn').addEventListener('change', e => { trainCsv(e.target.files[0]); e.target.value = ''; });
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (!f) return; if (/\.csv$/i.test(f.name)) trainCsv(f); else if (!A) loadData(f); });
  S.loadAll().then(() => {
    if (A) { $('refreshBtn').hidden = false; $('refreshBtn').addEventListener('click', () => A.refresh()); A.onUpdate(apply); A.getState().then(s => { apply(s); }); setInterval(paintSync, 20000); }
    else { $('syncText').textContent = 'Not connected to the bank'; if (/[?&]demo\b/.test(location.search)) S.setData(RS.demoData()); }
    refreshChrome(); show(location.hash.replace(/^#\//, '') || 'dashboard', true);
  });
})(window.RS = window.RS || {});
