/* Plan Reconciliation — prc-load.js
 * Start-up, the check for a newer file, refresh, choosing a file, and saving settings.
 */
'use strict';

// ---------- recompute and load
function recompute() {
  if (!S.plan || !S.board || !S.model) { S.result = null; return; }
  const cfg = S.cfgNow = effectiveCfg();
  const model = S.model;
  const t0 = Date.now();
  S.result = reconcile(S.plan, model, cfg);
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
    S.model = buildBoardModel(r.items, cfg); S.hier = r.hier; S.fetchedKey = colsKey(cfg);
  });
}
async function loadPlanFromMonday(force) {
  const cfg = effectiveCfg();
  S.planError = null;
  try {
    if (!S.portfolio || force) S.portfolio = await step('Finding the Projects item', () => findPortfolioItem(S.model, cfg));
    S.assets = await step('Finding the XML file', () => loadAssets(S.portfolio, cfg));
    const pick = S.assets.find(a => a.id === cfg.assetId) || S.assets[0];
    S.assetPicked = pick;
    const text = await step('Downloading the XML file', () => downloadAsset(pick));
    S.plan = await step('Reading the XML file', async () => parsePlan(text, pick.name));
    S.planSource = { kind: 'monday', name: pick.name, uploaded: pick.created_at, size: pick.file_size };
  } catch (e) {
    S.planError = e;
    log('warn', 'The XML file was not loaded: ' + errText(e));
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
    const cached = await step('Reading saved data', readCache);
    if (cached && cached.boardId === String(S.boardId)) {
      S.board = cached.board; S.detected = detectColumns(S.board.columns);
      const cf = effectiveCfg();
      if (cf.cols.msid && colsKey(cf) === cached.key) {
        applyCache(cached); recompute();
        log('info', `Showing the data saved at ${cached.savedAt}.`);
        S.busy = null; S.phase = 'ready'; render();
        await checkForNewFile();
        return;
      }
      log('info', 'The saved data does not match the current settings, so the board is read again.');
    }
    await loadBoard();
    await loadPlanFromMonday(true);
    { const c = effectiveCfg(); S.portfolioKey = c.portfolioBoardId + '|' + c.filesColumnId + '|' + c.assetId; }
    recompute();
    S.loadedAt = new Date();
    S.busy = null;
    S.phase = 'ready';
    render();
    await saveCache(); render();
  } catch (e) {
    if (monday) AM.reportLoadFailure(e, "Couldn't load Plan Reconciliation");
    S.fatal = e; S.phase = 'error'; log('error', errText(e)); render();
  }
}
async function checkForNewFile() {
  const cfg = effectiveCfg();
  if (cfg.autoCheck === false) { log('info', 'Checking for a new file is turned off.'); return; }
  if (!S.portfolio || !S.portfolio.filesColumn) return;
  S.checking = true; S.checkError = null; render();
  let changed = false;
  try {
    const xml = await listXmlAssets(S.portfolio, S.portfolio.filesColumn);
    const pick = xml.find(a => a.id === cfg.assetId) || xml[0], old = S.assetPicked;
    S.lastChecked = new Date();
    if (!old) { S.assetPicked = pick; await saveCache(); log('info', 'Noted the file currently attached in monday as the starting point.'); }
    else changed = old.id !== pick.id || String(old.created_at) !== String(pick.created_at) || Number(old.file_size) !== Number(pick.file_size);
    log('info', changed ? `A new file was found: ${pick.name}.` : 'No new file was found.');
  } catch (e) { S.checkError = errText(e); log('warn', 'The check for a new file failed: ' + errText(e)); }
  S.checking = false; render();
  if (changed) await refresh('A new XML file was found on the Projects board, so the data was read again.', true);
}
async function refresh(reason, replacePlan) {
  if (S.refreshing) return;
  S.refreshing = true;
  try {
    setBusy('Reading the board', null);
    S.board = await fetchBoardMeta(S.boardId);
    S.detected = detectColumns(S.board.columns);
    const cfg = effectiveCfg(), ids = wantedColIds(cfg);
    const r = await fetchBoardItems(S.boardId, ids, n => setBusy(`Reading board items: ${n}`, null));
    S.model = buildBoardModel(r.items, cfg); S.hier = r.hier; S.fetchedKey = colsKey(cfg);
    let stash = null;
    if (replacePlan && S.planSource && S.planSource.kind !== 'monday') { stash = { plan: S.plan, src: S.planSource }; S.plan = null; S.planSource = null; }
    if (!S.planSource || S.planSource.kind === 'monday') { setBusy('Reading the XML file', null); await loadPlanFromMonday(false); }
    S.pendingFile = null;
    if (stash && !S.plan) { S.plan = stash.plan; S.planSource = stash.src; S.pendingFile = S.assetPicked ? S.assetPicked.name : 'the new file'; S.planError = null; }
    recompute(); S.loadedAt = new Date(); S.fromCache = false;
    await saveCache();
    toast('ok', typeof reason === 'string' ? reason : 'The board and XML file were read again.');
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
    S.planError = null; S.pendingFile = null;
    recompute();
    await saveCache();
    toast('ok', `Compared the board with ${file.name}.`);
  } catch (e) { toast('err', errText(e), e.hint, e.detail); log('error', errText(e)); }
  finally { setBusy(null); render(); }
}
async function useMondayFile() {
  S.planSource = null; S.plan = null; setBusy('Reading the XML file', null);
  try { await loadPlanFromMonday(true); recompute(); await saveCache(); } finally { setBusy(null); render(); }
}
async function saveSettings(next) {
  S.settings = next;
  await kvSet('settings', next);
  const cfg = effectiveCfg(), ids = wantedColIds(cfg);
  let reread = false;
  try {
    if (colsKey(cfg) !== S.fetchedKey) { setBusy('Reading the board', null); const r = await fetchBoardItems(S.boardId, ids, n => setBusy(`Reading board items: ${n}`, null)); S.model = buildBoardModel(r.items, cfg); S.hier = r.hier; S.fetchedKey = colsKey(cfg); reread = true; }
    const key = cfg.portfolioBoardId + '|' + cfg.filesColumnId + '|' + cfg.assetId;
    if ((!S.planSource || S.planSource.kind === 'monday') && S.portfolioKey !== key) { setBusy('Reading the XML file', null); S.portfolio = null; await loadPlanFromMonday(true); reread = true; }
    S.portfolioKey = key;
    recompute();
    if (reread) { S.fromCache = false; await saveCache(); }
    toast('ok', 'Your settings were saved.');
  } catch (e) { toast('err', errText(e), e.hint, e.detail); }
  finally { setBusy(null); render(); }
}
