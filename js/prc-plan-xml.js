/* Plan Reconciliation — prc-plan-xml.js
 * Reads an MS Project XML export into tasks with their outline, dates and dependencies.
 */
'use strict';

// ---------- MS Project XML
const TASK_TAGS = new Set(['UID', 'ID', 'Name', 'WBS', 'OutlineNumber', 'OutlineLevel', 'Summary', 'Milestone', 'Active', 'IsNull', 'Start', 'Finish', 'PercentComplete', 'Manual', 'ConstraintType', 'ConstraintDate']);
const CONSTRAINTS = ['As soon as possible', 'As late as possible', 'Must start on', 'Must finish on', 'Start no earlier than', 'Start no later than', 'Finish no earlier than', 'Finish no later than'];
function parsePlan(text, fileName) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const pe = doc.getElementsByTagName('parsererror')[0];
  if (pe) throw new AppError('The file is not valid XML.', { detail: String(pe.textContent).slice(0, 400) });
  const root = doc.documentElement;
  if (!root || root.localName !== 'Project') throw new AppError('This is not an MS Project XML export.', { hint: 'In MS Project use File, Save As and choose XML Format.' });
  const kid = (el, n) => { for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === n) return c; return null; };
  const tx = (el, n) => { const c = kid(el, n); return c ? c.textContent.trim() : ''; };
  const meta = { file: fileName, name: tx(root, 'Name'), title: tx(root, 'Title'), author: tx(root, 'Author'), lastSaved: tx(root, 'LastSaved'), start: dateOnly(tx(root, 'StartDate')), finish: dateOnly(tx(root, 'FinishDate')) };
  const tasksEl = kid(root, 'Tasks');
  if (!tasksEl) throw new AppError('The file has no tasks.');
  const tasks = [], stack = [];
  let order = 0;
  for (let te = tasksEl.firstElementChild; te; te = te.nextElementSibling) {
    if (te.localName !== 'Task') continue;
    const v = {}, preds = [];
    for (let c = te.firstElementChild; c; c = c.nextElementSibling) {
      const n = c.localName;
      if (TASK_TAGS.has(n)) v[n] = c.textContent.trim();
      else if (n === 'PredecessorLink') { const p = kid(c, 'PredecessorUID'); if (p && p.textContent.trim() !== '') preds.push(p.textContent.trim()); }
    }
    if (v.UID === undefined || v.UID === '') continue;
    const level = parseInt(v.OutlineLevel || '0', 10);
    const t = { uid: v.UID, id: v.ID || '', name: v.Name || '', wbs: v.WBS || v.OutlineNumber || '', level, summary: v.Summary === '1', milestone: v.Milestone === '1', active: v.Active !== '0', isNull: v.IsNull === '1', isProject: level === 0, start: dateOnly(v.Start), finish: dateOnly(v.Finish), percent: parseFloat(v.PercentComplete || '0') || 0, manual: v.Manual === '1', ctype: parseInt(v.ConstraintType || '0', 10) || 0, cdate: dateOnly(v.ConstraintDate), preds: Array.from(new Set(preds)), order: order++, parent: null, phase: null, expectedParentUid: null };
    if (t.isNull) continue;
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    t.parent = stack.length ? stack[stack.length - 1] : null;
    stack.push(t);
    tasks.push(t);
  }
  for (const t of tasks) {
    if (t.isProject) continue;
    let a = t; while (a.parent && a.parent.level >= 1) a = a.parent;
    t.phase = a;
    const depth = Math.min(t.level, 5);
    if (depth > 1) { let p = t.parent; while (p && p.level > depth - 1) p = p.parent; t.expectedParentUid = p && !p.isProject ? p.uid : null; }
  }
  if (!tasks.some(t => !t.isProject)) throw new AppError('The file has no tasks to compare.');
  log('info', `Read ${tasks.filter(t => !t.isProject).length} tasks from ${fileName || 'the file'}.`);
  return { meta, tasks };
}
