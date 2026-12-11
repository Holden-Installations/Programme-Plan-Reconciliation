/* Plan Reconciliation — prc-core.js
 * App name and version, screen state, and small helpers (dates, text, logging, errors).
 */
'use strict';

const APP_NAME = 'Plan Reconciliation';
const APP_VERSION = 'v1 - build 2026-12-11a';
const monday = window.__mondayStub || (window.mondaySdk ? window.mondaySdk() : null);
// Error monitoring lives in js/monitoring.js (loaded first in the page head).
// If that file ever fails to load, these do-nothing stand-ins keep the app working.
// Test runs with window.__mondayStub report nothing, so they never reach the support board.
const AM = (!window.__mondayStub && window.AppMonitoring) || {
  attach() {}, wrapApiCall(p) { return p; }, reportApiFailure(e) { return e; }, reportLoadFailure() {}, report() {}
};
if (monday) AM.attach(monday);
const $app = document.getElementById('app');
const PAGE = 200;
const ROW_LIMIT = 300;

const S = {
  phase: 'loading', steps: [], tab: 'overview', log: [], storageMode: 'monday',
  boardId: null, board: null, rawItems: [], plan: null, planSource: null, planError: null,
  portfolio: null, assets: [], result: null, cfg: null, busy: null, loadedAt: null, fatal: null,
  filters: { field: '', phase: '', q: '' }, limits: { diffs: ROW_LIMIT, missing: ROW_LIMIT, extra: ROW_LIMIT, unlinked: ROW_LIMIT },
  toast: null, fetchedCols: ''
};

// ---------- small helpers
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errText = e => { if (!e) return 'Unknown error'; if (typeof e === 'string') return e; if (e.message) return e.message; try { return JSON.stringify(e); } catch (_) { return String(e); } };
function withTimeout(p, ms, what) {
  let t;
  const guard = new Promise((_, rej) => { t = setTimeout(() => rej(new Error((what || 'The call') + ' did not answer within ' + Math.round(ms / 1000) + ' seconds.')), ms); });
  return Promise.race([p, guard]).finally(() => clearTimeout(t));
}
function log(level, msg) { S.log.push({ t: Date.now(), level, msg: String(msg) }); if (S.log.length > 2000) S.log.shift(); }
class AppError extends Error { constructor(msg, o) { super(msg); this.hint = o && o.hint; this.detail = o && o.detail; } }
const pct = (n, d) => d ? Math.round((n / d) * 100) : 0;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${parseInt(m[3], 10)} ${MONTHS[parseInt(m[2], 10) - 1]} ${m[1]}` : (iso || '');
}
function fmtDateTime(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(iso || '');
  return m ? `${fmtDate(iso)} ${m[4]}:${m[5]}` : fmtDate(iso);
}
const dateOnly = s => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(s || ''); return m ? m[1] : ''; };
const utcDay = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000; };
const dayDiff = (a, b) => utcDay(a) - utcDay(b);
function weekdays(a, b) {
  if (!a || !b) return 0;
  let n = 0;
  for (let d = utcDay(a), e = utcDay(b); d <= e; d++) { const w = (d + 4) % 7; if (w !== 0 && w !== 6) n++; }
  return n;
}
const normName = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
function normId(s) { s = String(s == null ? '' : s).trim(); if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, ''); return s; }
function shortList(arr, n) { n = n || 4; return arr.length > n ? arr.slice(0, n).join('; ') + ` and ${arr.length - n} more` : arr.join('; '); }
