/* Plan Reconciliation — prc-load.js
 * Start-up, refresh, choosing a file, and saving settings.
 */
'use strict';

// ---------- recompute and load
function recompute() {
  if (!S.plan || !S.board) { S.result = null; return; }
  const cfg = S.cfgNow = effectiveCfg();
  const model = buildBoardModel(S.rawItems, cfg);
  const t0 = Date.now();
  S.result = reconcile(S.plan, model, cfg);
  S.model = model;
  log('info', `Compared ${S.result.stats.tasks} tasks with ${model.items.length} board items in ${Date.now() - t0} ms: ${S.result.stats.ok} match, ${S.result.stats.diff} differ, ${S.result.stats.missing} missing.`);
}
function setBusy(text, frac) { S.busy = text ? { text, frac: frac == null ? null : frac } : null; if (S.phase === 'ready') render(); }
async function step(name, fn) {
  const s = { name, state: 'running', t0: Date.now() };
  S.steps.push(s);
  if (S.phase === 'loading') renderLoading();
  try { const r = await fn(); s.state = 'done'; s.ms = Date.now() - s.t0; log('info', `${name} (${s.ms} ms)`); if (S.phase === 'loading') renderLoading(); return r; }
  catch (e) { s.state = 'failed'; s.ms = Date.now() - s.t0; s.error = errText(e); log('error', `${name} failed: ${errText(e)}`); if (S.phase === 'loading') renderLoading(); throw e; }
}
async function loadBoard() {
  await step('Reading the board columns', async () => {
    S.board = await fetchBoardMeta(S.boardId);
    S.detected = detectColumns(S.board.columns);
  });
  const cfg = effectiveCfg();
  if (!cfg.cols.msid) throw new AppError('No MS Project ID column was found on this board.', { hint: 'Add a text column called "MS Project ID" or choose one in Settings. The app matches board items to tasks on that column.' });
  const ids = wantedColIds(cfg);
  await step('Reading the board items', async () => {
    const r = await fetchBoardItems(S.boardId, ids, n => setBusy(`Reading board items: ${n}`, null));
    S.rawItems = r.items; S.hier = r.hier; S.fetchedCols = ids.join(',');
  });
}
async function loadPlanFromMonday(force) {
  const cfg = effectiveCfg();
  S.planError = null;
  try {
    if (!S.portfolio || force) S.portfolio = await step('Finding the Projects item', () => findPortfolioItem(buildBoardModel(S.rawItems, cfg), cfg));
    S.assets = await step('Finding the XML file', () => loadAssets(S.portfolio, cfg));
    const pick = S.assets.find(a => a.id === cfg.assetId) || S.assets[0];
    S.assetPicked = pick;
    const text = await step('Downloading the XML file', () => downloadAsset(pick));
    S.plan = await step('Reading the XML file', async () => parsePlan(text, pick.name));
    S.planSource = { kind: 'monday', name: pick.name, uploaded: pick.created_at, size: pick.file_size };
  } catch (e) {
    S.planError = e;
    log('warn', 'The plan file was not loaded: ' + errText(e));
    if (!S.planSource || S.planSource.kind === 'monday') { S.plan = null; S.planSource = null; }
  }
}
async function init() {
  renderLoading();
  try {
    if (!monday) throw new AppError('This page has to run inside monday.', { hint: 'Add it to a board as a board view.' });
    const ctx = await step('Reading the view context', async () => { const c = await withTimeout(monday.get('context'), 8000, 'The view context'); if (!c || !c.data) throw new Error('monday did not send a view context.'); return c.data; });
    S.boardId = ctx.boardId || (ctx.boardIds || [])[0];
    if (!S.boardId) throw new AppError('The view context has no board ID.', { hint: 'Open the view from a board.' });
    S.settings = await step('Reading saved settings', () => kvGet('settings')) || null;
    await loadBoard();
    await loadPlanFromMonday(true);
    { const c = effectiveCfg(); S.portfolioKey = c.portfolioBoardId + '|' + c.filesColumnId + '|' + c.assetId; }
    recompute();
    S.loadedAt = new Date();
    S.busy = null;
    S.phase = 'ready';
    render();
  } catch (e) {
    if (monday) AM.reportLoadFailure(e, "Couldn't load Plan Reconciliation");
    S.fatal = e; S.phase = 'error'; log('error', errText(e)); render();
  }
}
async function refresh() {
  if (S.refreshing) return;
  S.refreshing = true;
  try {
    setBusy('Reading the board', null);
    S.board = await fetchBoardMeta(S.boardId);
    S.detected = detectColumns(S.board.columns);
    const ids = wantedColIds(effectiveCfg());
    const r = await fetchBoardItems(S.boardId, ids, n => setBusy(`Reading board items: ${n}`, null));
    S.rawItems = r.items; S.hier = r.hier; S.fetchedCols = ids.join(',');
    if (!S.planSource || S.planSource.kind === 'monday') { setBusy('Reading the plan file', null); await loadPlanFromMonday(false); }
    recompute(); S.loadedAt = new Date();
    toast('ok', 'The board and plan file were read again.');
  } catch (e) { AM.reportLoadFailure(e, "Couldn't refresh"); toast('err', errText(e), e.hint, e.detail); log('error', errText(e)); }
  finally { S.refreshing = false; setBusy(null); render(); }
}
async function useFile(file) {
  if (!file) return;
  try {
    setBusy(`Reading ${file.name}`, null);
    const text = await file.text();
    await sleep(20);
    S.plan = parsePlan(text, file.name);
    S.planSource = { kind: 'upload', name: file.name, size: file.size };
    S.planError = null;
    recompute();
    toast('ok', `Compared the board with ${file.name}.`);
  } catch (e) { toast('err', errText(e), e.hint, e.detail); log('error', errText(e)); }
  finally { setBusy(null); render(); }
}
async function useMondayFile() {
  S.planSource = null; S.plan = null; setBusy('Reading the plan file', null);
  try { await loadPlanFromMonday(true); recompute(); } finally { setBusy(null); render(); }
}
async function saveSettings(next) {
  S.settings = next;
  await kvSet('settings', next);
  const cfg = effectiveCfg(), ids = wantedColIds(cfg);
  try {
    if (ids.join(',') !== S.fetchedCols) { setBusy('Reading the board', null); const r = await fetchBoardItems(S.boardId, ids, n => setBusy(`Reading board items: ${n}`, null)); S.rawItems = r.items; S.fetchedCols = ids.join(','); }
    const key = cfg.portfolioBoardId + '|' + cfg.filesColumnId + '|' + cfg.assetId;
    if ((!S.planSource || S.planSource.kind === 'monday') && S.portfolioKey !== key) { setBusy('Reading the plan file', null); S.portfolio = null; await loadPlanFromMonday(true); }
    S.portfolioKey = key;
    recompute();
    toast('ok', 'Settings saved.');
  } catch (e) { toast('err', errText(e), e.hint, e.detail); }
  finally { setBusy(null); render(); }
}
