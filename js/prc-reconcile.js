/* Plan Reconciliation — prc-reconcile.js
 * Compares the plan tasks with the board items and lists every difference.
 */
'use strict';

// ---------- reconciliation
function ctypeCode(txt) {
  const s = String(txt || '').trim().toLowerCase();
  if (!s) return 0;
  const tests = [[/as soon as possible|^asap$/, 0], [/as late as possible|^alap$/, 1], [/must start on|^mso$/, 2], [/must finish on|^mfo$/, 3], [/start no earlier|^snet$/, 4], [/start no later|^snlt$/, 5], [/finish no earlier|^fnet$/, 6], [/finish no later|^fnlt$/, 7]];
  for (const [rx, c] of tests) if (rx.test(s)) return c;
  return null;
}
function reconcile(plan, board, cfg) {
  const cmp = cfg.compare, has = cfg.cols, tol = Number(cfg.tolDays) || 0;
  const byItem = new Map(board.items.map(i => [i.id, i]));
  const byMsid = new Map(), unlinked = [];
  for (const it of board.items) {
    if (!it.msid) { unlinked.push(it); continue; }
    if (!byMsid.has(it.msid)) byMsid.set(it.msid, []);
    byMsid.get(it.msid).push(it);
  }
  const tasks = plan.tasks.filter(t => !t.isProject);
  const planByUid = new Map(tasks.map(t => [t.uid, t]));
  const findings = [], missing = [], orphans = [], dupes = [];
  const taskState = new Map();
  const phases = new Map();
  const fieldCount = {};
  const compared = new Set();
  const planLabel = uid => { const p = planByUid.get(uid); return p ? normName(p.name) + (byMsid.has(uid) ? '' : ' (not on the board)') : 'task ' + uid; };
  const boardLabel = id => { const d = byItem.get(id); return d ? (d.name || '(no name)') + (d.msid ? '' : ' (no MS Project ID)') : 'item ' + id; };
  const nameKey = new Map();
  for (const it of unlinked) { const k = normName(it.name).toLowerCase(); if (k) { if (!nameKey.has(k)) nameKey.set(k, []); nameKey.get(k).push(it); } }
  const missingNameCount = new Map();
  for (const t of tasks) if (!byMsid.has(t.uid)) { const k = normName(t.name).toLowerCase(); missingNameCount.set(k, (missingNameCount.get(k) || 0) + 1); }

  for (const t of tasks) {
    const ph = t.phase || t;
    if (!phases.has(ph.uid)) phases.set(ph.uid, { uid: ph.uid, name: normName(ph.name), wbs: ph.wbs, total: 0, issues: 0, order: ph.order });
    const P = phases.get(ph.uid); P.total++;
    const matches = byMsid.get(t.uid);
    const base = { uid: t.uid, wbs: t.wbs, name: normName(t.name), phase: normName(ph.name), phaseUid: ph.uid, order: t.order, level: t.level };
    if (!matches) {
      const k = normName(t.name).toLowerCase(), cand = nameKey.get(k);
      missing.push(Object.assign({}, base, { start: t.start, finish: t.finish, summary: t.summary, possible: cand && cand.length === 1 && missingNameCount.get(k) === 1 ? cand[0] : null }));
      taskState.set(t.uid, { status: 'missing', fields: [] });
      P.issues++;
      continue;
    }
    const b = matches[0];
    const fields = [];
    const add = (field, boardVal, planVal) => { fields.push(field); fieldCount[field] = (fieldCount[field] || 0) + 1; findings.push(Object.assign({}, base, { kind: 'field', severity: 'amber', field, boardVal, planVal, itemId: b.id, itemName: b.name })); };
    if (matches.length > 1) {
      dupes.push(Object.assign({}, base, { items: matches }));
      fields.push('msid'); fieldCount.msid = (fieldCount.msid || 0) + 1;
      findings.push(Object.assign({}, base, { kind: 'dupe', severity: 'red', field: 'msid', boardVal: `${matches.length} board items: ` + shortList(matches.map(m => m.name || '#' + m.id), 3), planVal: 'One task', itemId: b.id, itemName: b.name }));
    }
    if (cmp.name) { compared.add('name'); if (normName(b.name) !== normName(t.name)) add('name', normName(b.name), normName(t.name)); }
    let datesDiffer = false;
    if (cmp.dates && has.timeline) {
      compared.add('dates');
      const df = (x, y) => { if (!x && !y) return false; if (!x || !y) return true; return Math.abs(dayDiff(x, y)) > tol; };
      const sd = df(b.from, t.start), fd = df(b.to, t.finish);
      if (sd) add('start', b.from, t.start);
      if (fd) add('finish', b.to, t.finish);
      datesDiffer = sd || fd;
    }
    if (cmp.duration && has.duration) {
      compared.add('duration');
      if (!datesDiffer && !t.milestone && t.start && t.finish) {
        const exp = weekdays(t.start, t.finish);
        if (b.dur == null || Math.abs(b.dur - exp) > 0.001) add('duration', b.dur == null ? '' : String(b.dur), String(exp));
      }
    }
    if (cmp.percent && has.percent) {
      compared.add('percent');
      const bp = b.pct == null ? 0 : b.pct;
      if (Math.abs(bp - t.percent) > 0.5) add('percent', Math.round(bp) + '%', Math.round(t.percent) + '%');
    }
    if (cmp.parent) {
      compared.add('parent');
      const exp = t.expectedParentUid || '';
      let act = '', actLabel = 'Top level';
      if (b.parentId) { const p = byItem.get(b.parentId); act = p && p.msid ? p.msid : '?' + b.parentId; actLabel = boardLabel(b.parentId); }
      if (String(exp) !== String(act)) add('parent', actLabel, exp ? planLabel(exp) : 'Top level');
    }
    if (cmp.preds && has.deps) {
      compared.add('preds');
      const act = new Set(b.deps.map(id => { const d = byItem.get(id); return d && d.msid ? d.msid : '?' + id; }));
      const exp = new Set(t.preds);
      let same = act.size === exp.size;
      if (same) for (const x of exp) if (!act.has(x)) { same = false; break; }
      if (!same) {
        const aL = Array.from(act).map(x => x[0] === '?' ? boardLabel(x.slice(1)) : (planByUid.has(x) ? normName(planByUid.get(x).name) : 'task ' + x));
        add('preds', aL.length ? shortList(aL) : 'None', exp.size ? shortList(Array.from(exp).map(planLabel)) : 'None');
      }
    }
    if (cmp.mode && has.mode) {
      compared.add('mode');
      const bm = /manual/i.test(b.mode || '') ? 'Manual' : 'Automatic', pm = t.manual ? 'Manual' : 'Automatic';
      if (bm !== pm) add('mode', b.mode || 'Blank (counts as automatic)', pm);
    }
    if (cmp.constraint) {
      if (has.ctype) {
        compared.add('constraint');
        const code = ctypeCode(b.ctype), pl = CONSTRAINTS[t.ctype] || 'Constraint ' + t.ctype;
        const differ = code === null ? normName(b.ctype).toLowerCase() !== pl.toLowerCase() : code !== t.ctype;
        if (differ) add('ctype', b.ctype || 'Blank', pl);
      }
      if (has.cdate) {
        compared.add('constraint');
        if ((t.cdate || b.cdate) && (!t.cdate || !b.cdate || dayDiff(t.cdate, b.cdate) !== 0)) add('cdate', b.cdate, t.cdate);
      }
    }
    taskState.set(t.uid, { status: fields.length ? 'diff' : 'ok', fields });
    if (fields.length) P.issues++;
  }
  for (const it of board.items) {
    if (it.msid && !planByUid.has(it.msid)) orphans.push(it);
  }
  findings.sort((a, b) => a.order - b.order);
  const states = Array.from(taskState.values());
  const stats = {
    tasks: tasks.length,
    ok: states.filter(s => s.status === 'ok').length,
    diff: states.filter(s => s.status === 'diff').length,
    missing: missing.length,
    orphans: orphans.length,
    dupes: dupes.length,
    unlinked: unlinked.length,
    items: board.items.length,
    linked: board.items.length - unlinked.length,
    findings: findings.length
  };
  return { stats, findings, missing, orphans, dupes, unlinked, phases: Array.from(phases.values()).sort((a, b) => a.order - b.order), fieldCount, compared: Array.from(compared), taskState };
}
