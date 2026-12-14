/* Plan Reconciliation — prc-monday-api.js
 * monday API calls (fixed API version) with retries, and saved settings
 * (monday instance storage, falling back to this browser).
 */
'use strict';

// ---------- monday API
// Fixed to match the n8n workflows (handover doc Section 9.1). No fallback to older versions.
const API_VERSION = '2026-07';
function retrySeconds(res, thrown) {
  let s = 0;
  const scan = o => { if (!o) return; for (const e of (o.errors || [])) if (e && e.extensions && e.extensions.retry_in_seconds) s = Number(e.extensions.retry_in_seconds); };
  scan(res);
  const text = JSON.stringify(res || '') + errText(thrown);
  const m = /reset in (\d+) second/i.exec(text);
  if (!s && m) s = Number(m[1]);
  if (!s && /rate.?limit|too many requests|complexity budget|ComplexityException/i.test(text)) s = 10;
  return Math.min(s, 60);
}
function hintFor(text) {
  if (/assets/i.test(text) && /(permission|scope|not authori|unauthori|forbidden|access)/i.test(text)) return 'The app probably does not have the assets:read scope. Enable it in the Developer Center and publish the app version again.';
  if (/(permission|scope|not authori|unauthori|forbidden)/i.test(text)) return 'The app may be missing a permission scope. It needs boards:read and assets:read.';
  if (/not.?found|does not exist|inaccessible/i.test(text)) return 'The board or item was not found. Check that the person using the view can open it.';
  return '';
}
async function gql(query, variables, label) {
  if (!monday) throw new AppError('The monday SDK is not available.', { hint: 'Open this page as a board view inside monday.' });
  let last = '';
  for (let attempt = 0; attempt < 6; attempt++) {
    const opts = {};
    if (variables) opts.variables = variables;
    opts.apiVersion = API_VERSION;
    const t0 = Date.now();
    let res, thrown;
    try { res = await withTimeout(monday.api(query, opts), 60000, label); } catch (e) { thrown = e; }
    const ms = Date.now() - t0;
    const errs = thrown ? [errText(thrown)] : ((res && res.errors) || (res && res.error_message ? [res.error_message] : []));
    if (!errs.length && res && res.data) { log('debug', `${label}: ok in ${ms} ms`); return res.data; }
    last = JSON.stringify(errs).slice(0, 900);
    log('warn', `${label}: failed after ${ms} ms: ${last}`);
    const retry = retrySeconds(res, thrown);
    if (retry) { log('info', `${label}: waiting ${retry + 1} seconds before trying again.`); await sleep((retry + 1) * 1000); continue; }
    const msg = errs.map(e => (e && e.message) ? e.message : (typeof e === 'string' ? e : JSON.stringify(e))).join(' | ');
    // Retries are used up: report once to the support board, then show the error.
    throw AM.reportApiFailure(new AppError(`${label} failed. ${msg.slice(0, 400)}`, { hint: hintFor(last), detail: last }));
  }
  throw AM.reportApiFailure(new AppError(`${label} kept failing after several tries.`, { detail: last }));
}

// ---------- storage (monday instance storage with a browser fallback)
async function kvGet(key) {
  if (S.storageMode === 'monday' && monday && monday.storage) {
    try {
      const r = await withTimeout(monday.storage.instance.getItem(key), 5000, 'Reading saved settings');
      const v = r && r.data && r.data.value;
      if (v != null && v !== '') { try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (_) { return null; } }
    } catch (e) { log('warn', 'monday storage is not available, using this browser instead: ' + errText(e)); S.storageMode = 'browser'; }
  }
  try { const v = localStorage.getItem('prc:' + S.boardId + ':' + key); return v ? JSON.parse(v) : null; } catch (_) { return null; }
}
async function kvSet(key, val) {
  const str = JSON.stringify(val);
  if (S.storageMode === 'monday' && monday && monday.storage) {
    try {
      const r = await withTimeout(monday.storage.instance.setItem(key, str), 8000, 'Saving settings');
      const bad = r && r.data && r.data.success === false;
      if (!bad) return true;
      log('warn', 'monday storage refused to save "' + key + '" (' + str.length + ' characters): ' + JSON.stringify(r.data).slice(0, 200));
      S.storageMode = 'browser';
    } catch (e) { log('warn', 'monday storage is not available, saving in this browser instead: ' + errText(e)); S.storageMode = 'browser'; }
  }
  try { localStorage.setItem('prc:' + S.boardId + ':' + key, str); return true; } catch (e) { log('warn', 'This browser would not save "' + key + '": ' + errText(e)); return false; }
}

async function kvDel(key) {
  if (S.storageMode === 'monday' && monday && monday.storage) {
    try { await withTimeout(monday.storage.instance.deleteItem(key), 5000, 'Clearing saved data'); return; }
    catch (e) { log('warn', 'monday storage is not available, clearing this browser instead: ' + errText(e)); S.storageMode = 'browser'; }
  }
  try { localStorage.removeItem('prc:' + S.boardId + ':' + key); } catch (_) { /* ignore */ }
}
