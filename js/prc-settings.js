/* Plan Reconciliation — prc-settings.js
 * Which board columns the app reads, what it compares, and column auto-detection.
 */
'use strict';

// ---------- settings and column detection
const FIELD_DEFS = [
  { key: 'msid', label: 'MS Project ID', required: true, types: ['text', 'numbers', 'long_text'], match: [/^ms project id$/i, /ms.?project.?id|\buid\b/i] },
  { key: 'timeline', label: 'Timeline (start and finish)', types: ['timeline'], match: [/^timeline$/i, /timeline/i], anyOfType: true },
  { key: 'duration', label: 'Duration (working days)', types: ['numbers', 'text', 'formula'], match: [/^duration$/i, /duration/i] },
  { key: 'percent', label: '% complete', types: ['numbers', 'text', 'formula', 'progress'], match: [/^progress$/i, /% ?complete|percent/i, /^actual %$/i] },
  { key: 'deps', label: 'Dependencies', types: ['dependency'], match: [/dependent on/i, /predecessor|depend/i], anyOfType: true },
  { key: 'mode', label: 'Scheduling mode', types: ['status', 'dropdown', 'text', 'color'], match: [/scheduling mode/i] },
  { key: 'ctype', label: 'Constraint type', types: ['status', 'dropdown', 'text', 'color'], match: [/constraint type/i] },
  { key: 'cdate', label: 'Constraint date', types: ['date', 'text'], match: [/constraint date/i] },
  { key: 'relation', label: 'Link to the Projects board', types: ['board_relation'], match: [/link to/i, /project/i], anyOfType: true }
];
const COMPARE_DEFS = [
  { key: 'name', label: 'Name', needs: [], help: 'Ignores extra spaces.' },
  { key: 'dates', label: 'Start and finish dates', needs: ['timeline'], help: 'Compares the day only. The date tolerance below applies.' },
  { key: 'duration', label: 'Duration', needs: ['duration'], help: 'Working days from Monday to Friday between the start and finish dates. Skipped for a task whose dates already differ.' },
  { key: 'percent', label: '% complete', needs: ['percent'], help: 'A blank board value counts as 0.' },
  { key: 'parent', label: 'Parent task', needs: [], help: 'Checks the nesting on the board against the outline in the file. Levels deeper than 5 are placed under their level 4 task.' },
  { key: 'preds', label: 'Dependencies', needs: ['deps'], help: 'Compares which tasks each task depends on. Link type and lag are not compared.' },
  { key: 'mode', label: 'Scheduling mode', needs: ['mode'], help: 'Manual or automatic. A blank board value counts as automatic.' },
  { key: 'constraint', label: 'Constraints', needs: ['ctype', 'cdate'], anyNeeds: true, help: 'Constraint type and date. A blank board type counts as As soon as possible.' }
];
function defaultSettings() {
  return { cols: {}, compare: { name: true, dates: true, duration: true, percent: true, parent: true, preds: true, mode: true, constraint: true }, tolDays: 0, portfolioBoardId: '', filesColumnId: '', assetId: '', autoCheck: true };
}
function detectColumns(columns) {
  const out = {};
  for (const d of FIELD_DEFS) {
    const pool = columns.filter(c => d.types.includes(c.type));
    let hit = null;
    for (const rx of d.match) { hit = pool.find(c => rx.test(c.title || '')); if (hit) break; }
    if (!hit && d.anyOfType && pool.length) hit = pool[0];
    out[d.key] = hit ? hit.id : '';
  }
  return out;
}
function effectiveCfg() {
  const base = defaultSettings(), saved = S.settings || {};
  const cfg = { cols: Object.assign({}, S.detected || {}), compare: Object.assign({}, base.compare, saved.compare || {}), tolDays: saved.tolDays != null ? saved.tolDays : base.tolDays, portfolioBoardId: saved.portfolioBoardId || '', filesColumnId: saved.filesColumnId || '', assetId: saved.assetId || '', autoCheck: saved.autoCheck !== false };
  for (const k of Object.keys(saved.cols || {})) if (saved.cols[k] !== undefined && saved.cols[k] !== null) cfg.cols[k] = saved.cols[k];
  // drop saved columns that no longer exist on the board
  const ids = new Set(((S.board && S.board.columns) || []).map(c => c.id));
  for (const k of Object.keys(cfg.cols)) if (cfg.cols[k] && !ids.has(cfg.cols[k])) cfg.cols[k] = '';
  return cfg;
}
const wantedColIds = cfg => Array.from(new Set(Object.values(cfg.cols).filter(Boolean))).sort();
