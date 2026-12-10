/* Plan Reconciliation — prc-monday-api.js
 * monday API calls with retries and API version fallback, and saved settings
 * (monday instance storage, falling back to this browser).
 */
'use strict';

// ---------- monday API
let apiVersion;
const VERSION_FALLBACKS = ['2026-01', '2025-10', '2025-07'];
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
  let vTried = 0, last = '';
  for (let attempt = 0; attempt < 6; attempt++) {
    const opts = {};
    if (variables) opts.variables = variables;
    if (apiVersion) opts.apiVersion = apiVersion;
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
    if (/api.?version/i.test(last) && vTried < VERSION_FALLBACKS.length) { apiVersion = VERSION_FALLBACKS[vTried++]; log('info', `Trying API version ${apiVersion}.`); continue; }
    const msg = errs.map(e => (e && e.message) ? e.message : (typeof e === 'string' ? e : JSON.stringify(e))).join(' | ');
    throw new AppError(`${label} failed. ${msg.slice(0, 400)}`, { hint: hintFor(last), detail: last });
  }
  throw new AppError(`${label} kept failing after several tries.`, { detail: last });
}

// ---------- storage (monday instance storage with a browser fallback)
async function kvGet(key) {
  if (S.storageMode === 'monday' && monday && monday.storage) {
    try {
      const r = await withTimeout(monday.storage.instance.getItem(key), 5000, 'Reading saved settings');
      const v = r && r.data && r.data.value;
      if (v == null || v === '') return null;
      try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (_) { return null; }
    } catch (e) { log('warn', 'monday storage is not available, using this browser instead: ' + errText(e)); S.storageMode = 'browser'; }
  }
  try { const v = localStorage.getItem('prc:' + S.boardId + ':' + key); return v ? JSON.parse(v) : null; } catch (_) { return null; }
}
async function kvSet(key, val) {
  const str = JSON.stringify(val);
  if (S.storageMode === 'monday' && monday && monday.storage) {
    try { await withTimeout(monday.storage.instance.setItem(key, str), 5000, 'Saving settings'); return; }
    catch (e) { log('warn', 'monday storage is not available, saving in this browser instead: ' + errText(e)); S.storageMode = 'browser'; }
  }
  try { localStorage.setItem('prc:' + S.boardId + ':' + key, str); } catch (_) { /* ignore */ }
}
