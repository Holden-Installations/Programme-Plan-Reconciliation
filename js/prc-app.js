/* Plan Reconciliation — prc-app.js
 * Clicks, inputs and drag-and-drop, the test hook (window.__prc), and start-up. Loaded last.
 */
'use strict';

// ---------- events
function rerenderKeepFocus(sel) {
  const el = document.activeElement, pos = el && el.selectionStart;
  render();
  const n = sel && document.querySelector(sel);
  if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (_) { /* ignore */ } }
}
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-a]'); if (!el) return;
  const a = el.dataset.a;
  if (a === 'tab') { S.tab = el.dataset.tab; render(); }
  else if (a === 'refresh') refresh();
  else if (a === 'retry') { S.phase = 'loading'; S.steps = []; S.fatal = null; init(); }
  else if (a === 'pickfile') { const f = document.getElementById('filepick'); f.value = ''; f.click(); }
  else if (a === 'usemonday') useMondayFile();
  else if (a === 'csv') { if (S.result) download(`${safeName(S.board.name)} - Plan reconciliation ${stamp()}.csv`, reportCsv(), 'text/csv'); }
  else if (a === 'dllog') download(`${safeName(S.board && S.board.name)} - Plan reconciliation log ${stamp()}.txt`, S.log.map(l => `${new Date(l.t).toISOString()} ${l.level.toUpperCase()} ${l.msg}`).join('\n'));
  else if (a === 'dismiss') { S.toast = null; render(); }
  else if (a === 'more') { S.limits[el.dataset.key] += ROW_LIMIT; render(); }
  else if (a === 'phase') { S.filters = { field: '', phase: el.dataset.uid, q: '', poss: '', xq: '' }; S.limits.diffs = ROW_LIMIT; S.tab = 'diffs'; render(); }
  else if (a === 'fieldfilter') { S.filters = { field: el.dataset.field, phase: '', q: '', poss: '', xq: '' }; S.limits.diffs = ROW_LIMIT; S.tab = 'diffs'; render(); }
  else if (a === 'clearf') { S.filters = { field: '', phase: '', q: '', poss: '', xq: '' }; S.limits.diffs = S.limits.missing = S.limits.extra = S.limits.unlinked = ROW_LIMIT; render(); }
  else if (a === 'sort') { const t = el.dataset.t, k = el.dataset.k, c = S.sort[t]; S.sort[t] = c.k === k ? { k, d: -c.d } : { k, d: 1 }; render(); }
  else if (a === 'open') {
    try { monday.execute('openItemCard', { itemId: Number(el.dataset.id) }); } catch (e) { log('warn', 'Could not open the item card: ' + errText(e)); }
  }
  else if (a === 'save') {
    const next = { cols: {}, compare: {}, tolDays: 0, portfolioBoardId: '', filesColumnId: '', assetId: '', autoCheck: true };
    document.querySelectorAll('[data-s=col]').forEach(s => { next.cols[s.dataset.key] = s.value; });
    document.querySelectorAll('[data-s=cmp]').forEach(c => { next.compare[c.dataset.key] = c.checked; });
    const ac = document.querySelector('[data-s=autocheck]'); next.autoCheck = ac ? ac.checked : true;
    const tol = document.querySelector('[data-s=tol]'); next.tolDays = Math.max(0, Number(tol && tol.value) || 0);
    const pf = document.querySelector('[data-s=portfolio]'); next.portfolioBoardId = pf ? pf.value.trim() : '';
    const fc = document.querySelector('[data-s=filescol]'); next.filesColumnId = fc ? fc.value : (S.settings && S.settings.filesColumnId) || '';
    const as = document.querySelector('[data-s=asset]'); next.assetId = as ? as.value : (S.settings && S.settings.assetId) || '';
    if (!next.cols.msid) { toast('err', 'Choose the MS Project ID column first.'); return; }
    saveSettings(next);
  }
  else if (a === 'clearcache') { clearCache().then(() => { toast('ok', 'The saved data was cleared. The board is read again the next time the view opens.'); }); }
  else if (a === 'resetsettings') { S.limits = { diffs: ROW_LIMIT, missing: ROW_LIMIT, extra: ROW_LIMIT, unlinked: ROW_LIMIT }; saveSettings(null); }
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.id === 'filepick') { useFile(t.files && t.files[0]); return; }
  if (t.dataset.f) { S.filters[t.dataset.f] = t.value; S.limits.diffs = S.limits.missing = ROW_LIMIT; render(); }
});
let qTimer;
document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.dataset && (t.dataset.f === 'q' || t.dataset.f === 'xq')) { const fk = t.dataset.f; S.filters[fk] = t.value; clearTimeout(qTimer); qTimer = setTimeout(() => rerenderKeepFocus('[data-f=' + fk + ']'), 200); }
});
document.addEventListener('dragover', ev => { const d = ev.target.closest && ev.target.closest('[data-drop]'); if (d) { ev.preventDefault(); d.classList.add('over'); } });
document.addEventListener('dragleave', ev => { const d = ev.target.closest && ev.target.closest('[data-drop]'); if (d) d.classList.remove('over'); });
document.addEventListener('drop', ev => { const d = ev.target.closest && ev.target.closest('[data-drop]'); if (d) { ev.preventDefault(); d.classList.remove('over'); useFile(ev.dataTransfer.files && ev.dataTransfer.files[0]); } });
document.addEventListener('visibilitychange', () => { /* data is read on load and on Refresh only */ });

window.__prc = { S, pack, unpack, serializePlan, hydratePlan, parsePlan, reconcile, buildBoardModel, weekdays, effectiveCfg, detectColumns, reportCsv, APP_VERSION };
init();
