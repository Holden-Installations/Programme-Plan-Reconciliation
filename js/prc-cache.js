/* Plan Reconciliation — prc-cache.js
 * Saved data: the last comparison, compressed and split into parts in monday storage, so the view
 * opens without reading the board again.
 */
'use strict';

// ---------- saved data (cache): compressed, split into chunks
const b64 = buf => { const u = new Uint8Array(buf); let s2 = ''; for (let i = 0; i < u.length; i += 0x8000) s2 += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s2); };
const unb64 = str => { const s2 = atob(str), u = new Uint8Array(s2.length); for (let i = 0; i < s2.length; i++) u[i] = s2.charCodeAt(i); return u; };
async function pack(obj) {
  const json = JSON.stringify(obj);
  if (typeof CompressionStream === 'function') {
    try {
      const cs = new CompressionStream('gzip'), w = cs.writable.getWriter();
      w.write(new TextEncoder().encode(json)); w.close();
      return 'g:' + b64(await new Response(cs.readable).arrayBuffer());
    } catch (e) { log('warn', 'Compression failed, saving the data uncompressed: ' + errText(e)); }
  }
  return 'j:' + json;
}
async function unpack(str) {
  if (str.startsWith('j:')) return JSON.parse(str.slice(2));
  if (str.startsWith('g:')) {
    const ds = new DecompressionStream('gzip'), w = ds.writable.getWriter();
    w.write(unb64(str.slice(2))); w.close();
    return JSON.parse(await new Response(ds.readable).text());
  }
  throw new Error('The saved data has an unknown format.');
}
const colsKey = cfg => JSON.stringify(Object.keys(cfg.cols).sort().map(k => [k, cfg.cols[k]]));
const sig = a => a ? { id: a.id, name: a.name, created_at: a.created_at, file_size: a.file_size } : null;
function serializePlan(plan) {
  return { meta: plan.meta, tasks: plan.tasks.map(t => [t.uid, t.id, t.name, t.wbs, t.level, t.summary ? 1 : 0, t.milestone ? 1 : 0, t.active ? 1 : 0, t.isProject ? 1 : 0, t.start, t.finish, t.percent, t.manual ? 1 : 0, t.ctype, t.cdate, t.preds, t.order, t.parent ? t.parent.uid : null, t.phase ? t.phase.uid : null, t.expectedParentUid]) };
}
function hydratePlan(o) {
  const tasks = o.tasks.map(a => ({ uid: a[0], id: a[1], name: a[2], wbs: a[3], level: a[4], summary: !!a[5], milestone: !!a[6], active: !!a[7], isNull: false, isProject: !!a[8], start: a[9], finish: a[10], percent: a[11], manual: !!a[12], ctype: a[13], cdate: a[14], preds: a[15], order: a[16], parent: null, phase: null, expectedParentUid: a[19] }));
  const by = new Map(tasks.map(t => [t.uid, t]));
  tasks.forEach((t, i) => { const a = o.tasks[i]; t.parent = a[17] != null ? by.get(a[17]) || null : null; t.phase = a[18] != null ? by.get(a[18]) || null : null; });
  return { meta: o.meta, tasks };
}
async function saveCache() {
  if (!S.plan || !S.planSource || !S.model || !S.board) return;
  try {
    const cfg = effectiveCfg(), t0 = Date.now();
    const obj = { v: CACHE_V, savedAt: new Date().toISOString(), boardId: String(S.boardId), key: colsKey(cfg), board: { id: S.board.id, name: S.board.name, columns: S.board.columns }, hier: S.hier !== false, model: S.model, plan: serializePlan(S.plan), planSource: S.planSource, pending: S.pendingFile || null, asset: sig(S.assetPicked), assets: (S.assets || []).map(sig), portfolio: S.portfolio ? { itemId: S.portfolio.itemId, name: S.portfolio.name, boardId: S.portfolio.boardId, boardName: S.portfolio.boardName, via: S.portfolio.via, fileCols: S.portfolio.fileCols, filesColumn: S.portfolio.filesColumn } : null };
    const str = await pack(obj), n = Math.ceil(str.length / CHUNK);
    let ok = true;
    for (let i = 0; i < n && ok; i++) ok = await kvSet('cache:' + i, str.slice(i * CHUNK, (i + 1) * CHUNK));
    if (ok) ok = await kvSet('cache', { v: CACHE_V, chunks: n, len: str.length, savedAt: obj.savedAt });
    if (ok) { // read it back so a silent failure is caught now and not on the next open
      const m = await kvGet('cache'), last = await kvGet('cache:' + (n - 1));
      ok = !!(m && m.chunks === n && typeof last === 'string' && last.length === str.length - (n - 1) * CHUNK);
      if (!ok) log('warn', 'The saved data could not be read back.');
    }
    if (!ok) { S.saveError = 'monday would not keep the saved data (' + Math.round(str.length / 1024) + ' KB). ' + (S.storageMode === 'browser' ? 'It is stored in this browser only.' : ''); S.savedAt = null; return; }
    S.saveError = null; S.savedAt = new Date(obj.savedAt); S.fromCache = false;
    log('info', `Saved the data for next time: ${Math.round(str.length / 1024)} KB in ${n} part${n === 1 ? '' : 's'} (${Date.now() - t0} ms, ${S.storageMode === 'monday' ? 'monday storage' : 'this browser'}).`);
  } catch (e) { S.saveError = 'The data could not be saved: ' + errText(e); log('warn', S.saveError); }
}
async function readCache() {
  const meta = await kvGet('cache');
  if (!meta || meta.v !== CACHE_V || !meta.chunks) return null;
  const parts = await Promise.all(Array.from({ length: meta.chunks }, (_, i) => kvGet('cache:' + i)));
  if (parts.some(x => typeof x !== 'string')) { log('warn', 'The saved data is incomplete and was ignored.'); return null; }
  try { const obj = await unpack(parts.join('')); return obj.v === CACHE_V ? obj : null; }
  catch (e) { log('warn', 'The saved data could not be read and was ignored: ' + errText(e)); return null; }
}
async function clearCache() {
  const meta = await kvGet('cache');
  if (meta && meta.chunks) for (let i = 0; i < meta.chunks; i++) await kvDel('cache:' + i);
  await kvDel('cache');
  S.savedAt = null;
}
function applyCache(c) {
  S.board = c.board; S.detected = detectColumns(c.board.columns);
  S.model = c.model; S.hier = c.hier; S.fetchedKey = c.key;
  S.plan = hydratePlan(c.plan); S.planSource = c.planSource; S.planError = null;
  S.assetPicked = c.asset; S.assets = c.assets || []; S.portfolio = c.portfolio; S.pendingFile = c.pending || null;
  S.savedAt = S.loadedAt = new Date(c.savedAt); S.fromCache = true;
  const cf = effectiveCfg(); S.portfolioKey = cf.portfolioBoardId + '|' + cf.filesColumnId + '|' + cf.assetId;
}
