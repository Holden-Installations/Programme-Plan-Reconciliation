/* Plan Reconciliation — prc-views.js
 * Every screen: loading, overview, differences, missing, items to check, settings, errors.
 */
'use strict';

// ---------- rendering helpers
const pill = (t, c) => `<span class="pill ${c || ''}">${esc(t)}</span>`;
const FIELD_LABEL = { name: 'Name', start: 'Start', finish: 'Finish', duration: 'Duration', percent: '% complete', parent: 'Parent task', preds: 'Dependencies', mode: 'Scheduling mode', ctype: 'Constraint type', cdate: 'Constraint date', msid: 'MS Project ID' };
function fmtVal(field, v, cls) {
  let t = v == null ? '' : String(v);
  if (field === 'start' || field === 'finish' || field === 'cdate') t = fmtDate(t);
  if (field === 'duration' && t !== '') t += ' days';
  if (t === '') return `<span class="val ${cls}"><span class="faint">(blank)</span></span>`;
  return `<span class="val ${cls}">${esc(t)}</span>`;
}
const itemLink = (id, text) => `<a class="itemlink" data-a="open" data-id="${esc(id)}">${esc(text || '(no name)')}</a>`;
function toast(kind, msg, hint, detail) { S.toast = { kind, msg, hint, detail }; if (kind === 'ok') setTimeout(() => { if (S.toast && S.toast.msg === msg) { S.toast = null; render(); } }, 6000); render(); }
function toastHtml() {
  const t = S.toast; if (!t) return '';
  const cls = t.kind === 'ok' ? 'ok' : t.kind === 'warn' ? 'warn' : 'err';
  return `<div class="toast"><div class="banner ${cls}" style="box-shadow:0 8px 24px rgba(16,24,40,.18);margin:0">${esc(t.msg)}${t.hint ? `<div class="small" style="margin-top:4px">${esc(t.hint)}</div>` : ''}${t.detail ? `<details><summary>Details</summary><pre>${esc(t.detail)}</pre></details>` : ''}<div style="margin-top:8px"><button class="small" data-a="dismiss">Dismiss</button></div></div></div>`;
}
function progressHtml() {
  if (!S.busy) return '';
  return `<div class="pbar"><i style="width:${S.busy.frac == null ? 40 : Math.round(S.busy.frac * 100)}%"></i></div><div class="pmsg">${esc(S.busy.text)}</div>`;
}
function renderLoading() {
  const rows = S.steps.map(s => `<li class="${s.state}"><span>${esc(s.name)}</span><span>${s.state === 'running' ? 'Working' : s.state === 'done' ? 'Done ' + s.ms + ' ms' : 'Failed'}</span></li>`).join('');
  $app.innerHTML = `<div class="empty"><h1>${esc(APP_NAME)}</h1><div>Reading the board and the XML file</div><ul class="steps">${rows}</ul>${progressHtml()}</div>`;
}

// ---------- views
function header() {
  const r = S.result, src = S.planSource, p = S.plan;
  const acts = [];
  acts.push(`<button class="primary" data-a="refresh"${S.busy ? ' disabled' : ''}>Refresh</button>`);
  acts.push(`<div class="flexwrap" style="justify-content:flex-end"><button data-a="pickfile">Compare another file</button>${r ? '<button data-a="csv">Download report</button>' : ''}</div>`);
  const pills = [];
  if (S.board) pills.push(pill('Board: ' + S.board.name, 'grey'));
  if (p) pills.push(pill('Plan: ' + (p.meta.title || p.meta.name || src.name), 'grey'));
  if (p && p.meta.lastSaved) pills.push(pill('Saved in MS Project ' + fmtDateTime(p.meta.lastSaved), 'grey'));
  if (src && src.kind === 'monday' && src.uploaded) pills.push(pill('Attached in monday ' + fmtDateTime(src.uploaded), 'grey'));
  if (S.loadedAt && src) pills.push(pill((S.fromCache ? 'Saved data from ' : 'Data read ') + fmtLocal(S.loadedAt), 'green'));
  if (S.saveError) pills.push(pill('Not saved for next time', 'amber'));
  else if (S.savedAt && S.storageMode === 'browser') pills.push(pill('Saved in this browser only', 'amber'));
  if (S.checking) pills.push(pill('Checking for a new file', 'grey'));
  else if (S.lastChecked) pills.push(pill('No new file at ' + fmtLocal(S.lastChecked, true), 'grey'));
  else if (S.checkError) pills.push(pill('The check for a new file failed', 'amber'));
  return `<div class="top"><div><h1>${esc(APP_NAME)}</h1><p class="sub">Compares the MS Project XML file for this project with the items on this board and lists the differences.</p><p class="small muted" style="margin:4px 0 0;max-width:660px">The app shows the data it saved last time. It reads the board again only when you click Refresh or when a newer XML file is attached on the Projects board.</p><div class="pills" style="margin-top:10px">${pills.join('')}</div></div><div class="top-actions">${acts.join('')}</div></div>`;
}
function tabsHtml() {
  const r = S.result;
  const c = r ? r.stats : null;
  const diffN = r ? r.findings.length : 0;
  const t = (id, label, n, cls) => `<button class="tab${S.tab === id ? ' on' : ''}" data-a="tab" data-tab="${id}">${label}${n != null && n > 0 ? ` <span class="pill ${cls || 'grey'} count">${n}</span>` : ''}</button>`;
  return `<div class="tabs">${t('overview', 'Overview')}${t('diffs', 'Differences', diffN, 'amber')}${t('missing', 'Tasks not on the board', c && c.missing, 'red')}${t('extra', 'Board items to check', c && (c.orphans + c.dupes), 'red')}${t('settings', 'Settings')}</div>`;
}
function noPlanCard() {
  const e = S.planError;
  return `<div class="card"><h2>The XML file is not loaded</h2>
  <p class="muted" style="margin:6px 0 12px">${e ? esc(errText(e)) : 'Choose the MS Project XML file to compare with this board.'}${e && e.hint ? `<br>${esc(e.hint)}` : ''}</p>
  <div class="drop" data-drop="1"><div style="margin-bottom:10px">Drop the XML file here or choose it from your computer</div><button class="primary" data-a="pickfile">Choose XML file</button></div>
  ${e && e.detail ? `<details style="margin-top:12px"><summary>Details</summary><pre class="detail">${esc(e.detail)}</pre></details>` : ''}
  <p class="small muted" style="margin:12px 0 0">The app reads the file attached to this project on the Projects board. Settings has the board and column it looks in.</p></div>`;
}
function viewOverview() {
  const r = S.result;
  if (!r) return noPlanCard();
  const s = r.stats, src = S.planSource;
  let banner = '';
  const issues = s.diff + s.missing + s.orphans;
  if (!issues) banner = `<div class="banner ok"><b>The board matches the XML file.</b> All ${s.tasks} tasks are on the board and none of the compared fields differ.</div>`;
  else banner = `<div class="banner warn"><b>${issues} item${issues === 1 ? '' : 's'} need${issues === 1 ? 's' : ''} attention.</b> ${s.diff} task${s.diff === 1 ? '' : 's'} differ between the board and the XML file, ${s.missing} ${s.missing === 1 ? 'task is' : 'tasks are'} not on the board and ${s.orphans} board item${s.orphans === 1 ? ' is' : 's are'} not in the XML file.</div>`;
  if (src && src.kind === 'upload') banner = `<div class="banner info">This comparison uses ${esc(src.name)}, which you chose from your computer. It stays in place until a newer file is attached on the Projects board. <button class="link" data-a="usemonday">Use the file attached in monday now</button></div>` + banner;
  if (S.pendingFile && src && src.kind === 'upload') banner = `<div class="banner warn">A newer file (${esc(S.pendingFile)}) was attached on the Projects board but the app could not download it. Choose it from your computer to update this comparison. <button class="link" data-a="pickfile">Choose a file</button></div>` + banner;
  if (S.saveError) banner = `<div class="banner warn">${esc(S.saveError)} The app will read the board again each time the view opens until this is fixed. Settings has the details.</div>` + banner;
  if (S.planError && src && src.kind === 'upload') banner += `<div class="banner warn">The file attached in monday could not be read. ${esc(errText(S.planError))}</div>`;
  if (!S.hier) banner += `<div class="banner warn">monday returned only top-level items for this board, so nested tasks may show as missing. Check that the board is a multi-level board and that the app uses a recent API version.</div>`;
  const stat = (label, num, note, cls) => `<div class="card stat"><div class="label">${label}</div><div class="num"${cls ? ` style="color:var(--${cls})"` : ''}>${num}</div><div class="note">${note}</div></div>`;
  const inSync = pct(s.ok, s.tasks);
  const stats = `<p class="small muted" style="margin:0 0 12px">The app matches each board item to a task in the XML file using the MS Project ID column. It then compares the matched tasks field by field.</p><div class="grid g4">
    ${stat('Tasks in the XML file', s.tasks, 'Not counting the project summary line')}
    ${stat('Tasks that match', s.ok, inSync + '% of the tasks have no differences', s.ok === s.tasks ? 'green' : '')}
    ${stat('Tasks that differ', s.diff, s.findings + ' differences in total', s.diff ? 'amber' : '')}
    ${stat('Tasks not on the board', s.missing, 'In the XML file but no board item has their ID', s.missing ? 'red' : '')}
  </div><div class="grid g4" style="margin-top:16px">
    ${stat('Board items not in the XML file', s.orphans, 'Their ID is not in the XML file', s.orphans ? 'red' : '')}
    ${stat('Duplicate IDs', s.dupes, 'IDs used by more than one board item', s.dupes ? 'red' : '')}
    ${stat('Board items with no ID', s.unlinked, 'Cannot be matched to the XML file')}
    ${stat('Items on this board', s.items, s.hier === false ? 'Top level only' : 'Including sub-items and nested items')}
  </div>`;
  const maxF = Math.max(1, ...Object.values(r.fieldCount));
  const fieldRows = Object.keys(FIELD_LABEL).filter(k => r.fieldCount[k]).map(k => `<div class="typebar" style="cursor:pointer" title="Show these differences" data-a="fieldfilter" data-field="${k}"><span>${esc(FIELD_LABEL[k])}</span><div class="bar"><i style="width:${Math.round(r.fieldCount[k] / maxF * 100)}%;background:#d98a00"></i></div><span class="r">${r.fieldCount[k]}</span></div>`).join('');
  const fields = `<div class="card"><div class="spread"><h2>Differences by field</h2>${pill('Compared: ' + comparedList(r), 'grey')}</div><div style="margin-top:8px">${fieldRows || '<div class="muted" style="padding:14px 0">No field differs on the tasks that exist on both sides.</div>'}</div></div>`;
  const phaseRows = r.phases.map(p => `<tr class="click" data-a="phase" data-uid="${esc(p.uid)}"><td class="muted">${esc(p.wbs)}</td><td>${esc(p.name)}</td><td class="r">${p.total}</td><td class="r">${p.total - p.issues}</td><td class="r">${p.issues ? pill(String(p.issues), 'amber') : pill('0', 'green')}</td><td style="width:160px"><div class="bar green"><i style="width:${pct(p.total - p.issues, p.total)}%"></i></div></td></tr>`).join('');
  const phases = `<div class="card"><div class="spread"><h2>By top-level phase</h2><span class="small muted">Click a phase to see its differences</span></div><table style="margin-top:8px"><thead><tr><th>WBS</th><th>Phase</th><th class="r">Tasks</th><th class="r">Match</th><th class="r">Need attention</th><th></th></tr></thead><tbody>${phaseRows}</tbody></table></div>`;
  return banner + stats + `<div style="margin-top:16px">${fields}</div><div style="margin-top:16px">${phases}</div>`;
}
function comparedList(r) {
  const m = { name: 'name', dates: 'dates', duration: 'duration', percent: '% complete', parent: 'parent', preds: 'dependencies', mode: 'scheduling mode', constraint: 'constraints' };
  return r.compared.map(k => m[k]).join(', ') || 'nothing';
}
function sortTh(t, k, label, cls) {
  const c = S.sort[t], on = c.k === k;
  return `<th class="sortable${cls ? ' ' + cls : ''}" data-a="sort" data-t="${t}" data-k="${k}" title="Click to sort"${on ? ` aria-sort="${c.d > 0 ? 'ascending' : 'descending'}"` : ''}>${label}<span class="arr">${on ? (c.d > 0 ? ' ▲' : ' ▼') : ''}</span></th>`;
}
function sortList(list, t, get) {
  const c = S.sort[t], g = get[c.k] || get[Object.keys(get)[0]];
  return list.map((x, i) => [x, i]).sort((p, q) => {
    const a = g(p[0]), b = g(q[0]);
    const r = (typeof a === 'number' && typeof b === 'number') ? a - b : String(a == null ? '' : a).localeCompare(String(b == null ? '' : b), undefined, { numeric: true, sensitivity: 'base' });
    return (r * c.d) || (p[1] - q[1]);
  }).map(p => p[0]);
}
const hasFilter = () => { const f = S.filters; return !!(f.field || f.phase || f.q || f.poss || f.xq); };
const clearBtn = () => hasFilter() ? '<button data-a="clearf">Clear filters</button>' : '';
function filteredFindings() {
  const r = S.result, f = S.filters, q = f.q.trim().toLowerCase();
  const list = r.findings.filter(x => (!f.field || x.field === f.field) && (!f.phase || x.phaseUid === f.phase) && (!q || (x.name + ' ' + x.wbs + ' ' + x.uid + ' ' + x.boardVal + ' ' + x.planVal).toLowerCase().includes(q)));
  return sortList(list, 'diffs', { wbs: x => x.wbs, name: x => x.name, field: x => FIELD_LABEL[x.field] || x.field, board: x => x.boardVal, plan: x => x.planVal });
}
function filtersHtml(withField) {
  const r = S.result, f = S.filters;
  const fields = Object.keys(FIELD_LABEL).filter(k => r.fieldCount[k]);
  const phases = r.phases.filter(p => p.issues);
  return `<div class="filters">${withField ? `<select data-f="field"><option value="">All fields</option>${fields.map(k => `<option value="${k}"${f.field === k ? ' selected' : ''}>${esc(FIELD_LABEL[k])} (${r.fieldCount[k]})</option>`).join('')}</select>` : ''}<select data-f="phase"><option value="">All phases</option>${phases.map(p => `<option value="${esc(p.uid)}"${f.phase === p.uid ? ' selected' : ''}>${esc(p.wbs + ' ' + p.name)}</option>`).join('')}</select><input type="search" data-f="q" placeholder="Search by task, WBS or value" value="${esc(f.q)}">${clearBtn()}</div>`;
}
function moreBtn(key, shown, total) {
  return total > shown ? `<div style="text-align:center;padding:12px"><button data-a="more" data-key="${key}">Show ${Math.min(ROW_LIMIT, total - shown)} more (${total - shown} left)</button></div>` : '';
}
function viewDiffs() {
  const r = S.result;
  if (!r) return noPlanCard();
  const list = filteredFindings(), shown = list.slice(0, S.limits.diffs);
  const rows = shown.map(x => `<tr><td class="muted" style="white-space:nowrap">${esc(x.wbs)}</td><td>${itemLink(x.itemId, x.name)}<div class="faint small">${esc(x.phase)}</div></td><td>${pill(FIELD_LABEL[x.field] || x.field, x.severity === 'red' ? 'red' : 'amber')}</td><td>${fmtVal(x.field, x.boardVal, 'board')}</td><td>${fmtVal(x.field, x.planVal, 'plan')}</td></tr>`).join('');
  return `<div class="card"><div class="spread"><h2>Differences</h2><span class="small muted">Showing ${list.length} of ${r.findings.length}</span></div><p class="small muted" style="margin:4px 0 12px">Each row is one difference on a task that is on the board and in the XML file. Use the filters to narrow the list and click a column heading to sort it.</p>${filtersHtml(true)}${list.length ? `<table><thead><tr>${sortTh('diffs', 'wbs', 'WBS')}${sortTh('diffs', 'name', 'Task')}${sortTh('diffs', 'field', 'Field')}${sortTh('diffs', 'board', 'On the board')}${sortTh('diffs', 'plan', 'In the XML file')}</tr></thead><tbody>${rows}</tbody></table>${moreBtn('diffs', shown.length, list.length)}` : '<div class="empty">No differences match these filters.</div>'}</div>`;
}
function viewMissing() {
  const r = S.result;
  if (!r) return noPlanCard();
  const f = S.filters, q = f.q.trim().toLowerCase();
  let list = r.missing.filter(x => (!f.phase || x.phaseUid === f.phase) && (!f.poss || (f.poss === 'yes' ? !!x.possible : !x.possible)) && (!q || (x.name + ' ' + x.wbs + ' ' + x.uid).toLowerCase().includes(q)));
  list = sortList(list, 'missing', { wbs: x => x.wbs, name: x => x.name, uid: x => Number(x.uid) || 0, start: x => x.start || '', possible: x => x.possible ? x.possible.name : '' });
  const shown = list.slice(0, S.limits.missing);
  const rows = shown.map(x => `<tr><td class="muted" style="white-space:nowrap">${esc(x.wbs)}</td><td>${esc(x.name)}${x.summary ? ' ' + pill('Summary', 'grey') : ''}<div class="faint small">${esc(x.phase)}</div></td><td class="muted">${esc(x.uid)}</td><td>${x.start ? esc(fmtDate(x.start)) : ''}${x.finish ? ' to ' + esc(fmtDate(x.finish)) : ''}</td><td>${x.possible ? 'Same name: ' + itemLink(x.possible.id, x.possible.name) + ' (no ID)' : '<span class="faint">None found</span>'}</td></tr>`).join('');
  const phases = r.phases.filter(p => r.missing.some(m => m.phaseUid === p.uid));
  const filt = `<div class="filters"><select data-f="phase"><option value="">All phases</option>${phases.map(p => `<option value="${esc(p.uid)}"${f.phase === p.uid ? ' selected' : ''}>${esc(p.wbs + ' ' + p.name)}</option>`).join('')}</select><select data-f="poss"><option value="">All tasks</option><option value="yes"${f.poss === 'yes' ? ' selected' : ''}>Board item with the same name found</option><option value="no"${f.poss === 'no' ? ' selected' : ''}>No board item with the same name</option></select><input type="search" data-f="q" placeholder="Search by task, WBS or ID" value="${esc(f.q)}">${clearBtn()}</div>`;
  return `<div class="card"><div class="spread"><h2>Tasks not on the board</h2><span class="small muted">Showing ${list.length} of ${r.missing.length}</span></div><p class="small muted" style="margin:4px 0 12px">These tasks are in the XML file but no board item has their MS Project ID. If a board item has the same name and no ID, it is listed so you can add the ID to it.</p>${filt}${list.length ? `<table><thead><tr>${sortTh('missing', 'wbs', 'WBS')}${sortTh('missing', 'name', 'Task')}${sortTh('missing', 'uid', 'MS Project ID')}${sortTh('missing', 'start', 'Dates in the XML file')}${sortTh('missing', 'possible', 'Board item with the same name')}</tr></thead><tbody>${rows}</tbody></table>${moreBtn('missing', shown.length, list.length)}` : (r.missing.length ? '<div class="empty">No tasks match these filters.</div>' : '<div class="empty">Every task in the XML file is on the board.</div>')}</div>`;
}
function viewExtra() {
  const r = S.result;
  if (!r) return noPlanCard();
  const q = S.filters.xq.trim().toLowerCase();
  const oAll = sortList(r.orphans.filter(it => !q || (it.name + ' ' + it.msid + ' ' + it.group).toLowerCase().includes(q)), 'extra', { name: it => it.name, msid: it => Number(it.msid) || 0, group: it => it.group, from: it => it.from || '' });
  const o = oAll.slice(0, S.limits.extra);
  const orows = o.map(it => `<tr><td>${itemLink(it.id, it.name)}</td><td class="muted">${esc(it.msid)}</td><td class="muted">${esc(it.group)}</td><td>${it.from ? esc(fmtDate(it.from)) : ''}${it.to ? ' to ' + esc(fmtDate(it.to)) : ''}</td></tr>`).join('');
  const uAll = sortList(r.unlinked.filter(it => !q || (it.name + ' ' + it.group).toLowerCase().includes(q)), 'unlinked', { name: it => it.name, group: it => it.group });
  const u = uAll.slice(0, S.limits.unlinked);
  const urows = u.map(it => `<tr><td>${itemLink(it.id, it.name)}</td><td class="muted">${esc(it.group)}</td></tr>`).join('');
  const dAll = sortList(r.dupes, 'dupes', { wbs: x => x.wbs, name: x => x.name, uid: x => Number(x.uid) || 0 });
  const drows = dAll.map(x => `<tr><td class="muted" style="white-space:nowrap">${esc(x.wbs)}</td><td>${esc(x.name)}</td><td class="muted">${esc(x.uid)}</td><td>${x.items.map(m => itemLink(m.id, m.name || '#' + m.id)).join('<br>')}</td></tr>`).join('');
  const search = `<div class="filters"><input type="search" data-f="xq" placeholder="Search by item, ID or group" value="${esc(S.filters.xq)}">${S.filters.xq ? '<button data-a="clearf">Clear filters</button>' : ''}</div>`;
  const dupeCard = r.dupes.length ? `<div class="card"><div class="spread"><h2>Duplicate MS Project IDs</h2><span class="small muted">${r.dupes.length}</span></div><p class="small muted" style="margin:4px 0 12px">Each ID below is used by more than one board item. The app compares only the first item with the XML file, so correct or remove the extra items.</p><table><thead><tr>${sortTh('dupes', 'wbs', 'WBS')}${sortTh('dupes', 'name', 'Task in the XML file')}${sortTh('dupes', 'uid', 'MS Project ID')}<th>Board items using this ID</th></tr></thead><tbody>${drows}</tbody></table></div>` : '';
  return search + dupeCard + `<div class="card"><div class="spread"><h2>Board items not in the XML file</h2><span class="small muted">Showing ${oAll.length} of ${r.orphans.length}</span></div><p class="small muted" style="margin:4px 0 12px">These board items have an MS Project ID that the XML file does not contain. The task was probably deleted or renumbered in MS Project.</p>${oAll.length ? `<table><thead><tr>${sortTh('extra', 'name', 'Item')}${sortTh('extra', 'msid', 'MS Project ID')}${sortTh('extra', 'group', 'Group')}${sortTh('extra', 'from', 'Dates on the board')}</tr></thead><tbody>${orows}</tbody></table>${moreBtn('extra', o.length, oAll.length)}` : `<div class="empty">${r.orphans.length ? 'No items match this search.' : 'Every board item with an ID is in the XML file.'}</div>`}</div>
  <div class="card"><div class="spread"><h2>Board items with no MS Project ID</h2><span class="small muted">Showing ${uAll.length} of ${r.unlinked.length}</span></div><p class="small muted" style="margin:4px 0 12px">The app cannot match these items to the XML file, so it does not count them as differences. Meetings, checklists and actions often have no ID on purpose.</p>${uAll.length ? `<details><summary>Show the ${uAll.length} items</summary><table style="margin-top:8px"><thead><tr>${sortTh('unlinked', 'name', 'Item')}${sortTh('unlinked', 'group', 'Group')}</tr></thead><tbody>${urows}</tbody></table>${moreBtn('unlinked', u.length, uAll.length)}</details>` : `<div class="empty">${r.unlinked.length ? 'No items match this search.' : 'Every board item has an MS Project ID.'}</div>`}</div>`;
}
function viewSettings() {
  const cfg = effectiveCfg(), cols = (S.board && S.board.columns) || [];
  const opt = (list, sel, blank) => `<option value="">${esc(blank)}</option>` + list.map(c => `<option value="${esc(c.id)}"${c.id === sel ? ' selected' : ''}>${esc(c.title)} (${esc(c.type)})</option>`).join('');
  const maps = FIELD_DEFS.map(d => {
    const list = cols.filter(c => d.types.includes(c.type) || c.id === cfg.cols[d.key]);
    return `<div class="maprow"><div>${esc(d.label)}${d.required ? ' <span class="faint">(required)</span>' : ''}</div><select data-s="col" data-key="${d.key}">${opt(list, cfg.cols[d.key], d.required ? 'Choose a column' : 'Not compared')}</select></div>`;
  }).join('');
  const cmps = COMPARE_DEFS.map(d => {
    const missingCols = d.anyNeeds ? !d.needs.some(k => cfg.cols[k]) : d.needs.some(k => !cfg.cols[k]);
    return `<label class="chk"><input type="checkbox" data-s="cmp" data-key="${d.key}"${cfg.compare[d.key] ? ' checked' : ''}${missingCols ? ' disabled' : ''}><span>${esc(d.label)}${missingCols ? ' <span class="faint">(needs a board column above)</span>' : ''}<div class="small muted">${esc(d.help)}</div></span></label>`;
  }).join('');
  const pf = S.portfolio;
  const src = S.planSource;
  const fileSel = S.assets && S.assets.length > 1 ? `<div class="maprow"><div>XML file</div><select data-s="asset">${S.assets.map(a => `<option value="${esc(a.id)}"${S.assetPicked && S.assetPicked.id === a.id ? ' selected' : ''}>${esc(a.name)}${a.created_at ? ' (' + esc(fmtDate(a.created_at)) + ')' : ''}</option>`).join('')}</select></div>` : '';
  const fcSel = pf && pf.fileCols && pf.fileCols.length > 1 ? `<div class="maprow"><div>Files column</div><select data-s="filescol">${pf.fileCols.map(c => `<option value="${esc(c.id)}"${pf.filesColumn && pf.filesColumn.id === c.id ? ' selected' : ''}>${esc(c.title)}</option>`).join('')}</select></div>` : '';
  const source = `<div class="card"><h2>XML file</h2><p class="small muted" style="margin:4px 0 10px">${pf ? `Found on the item "${esc(pf.name)}" on the board "${esc(pf.boardName)}" through ${esc(pf.via)}.` : 'The app has not found a Projects item for this board yet.'}${src ? ` Comparing with ${esc(src.name)}.` : ''}</p>
    <div class="maprow"><div>Projects board ID</div><input type="text" data-s="portfolio" value="${esc(cfg.portfolioBoardId)}" placeholder="Leave empty to let the app look for a board named Projects"></div>${fcSel}${fileSel}
    <div class="flexwrap" style="margin-top:8px"><button data-a="pickfile">Choose a file from your computer</button>${src && src.kind === 'upload' ? '<button data-a="usemonday">Use the file attached in monday</button>' : ''}</div></div>`;
  const log = `<div class="card"><div class="spread"><h2>Activity log</h2><button class="small" data-a="dllog">Download log</button></div><details style="margin-top:8px"><summary>Show the last ${Math.min(S.log.length, 200)} entries</summary><div style="margin-top:8px">${S.log.slice(-200).map(l => `<div class="logrow ${l.level}">${new Date(l.t).toLocaleTimeString()} ${esc(l.level.toUpperCase())} ${esc(l.msg)}</div>`).join('')}</div></details><p class="small muted" style="margin:10px 0 0">Settings are stored ${S.storageMode === 'monday' ? 'in monday for this view' : 'in this browser only, because monday storage was not available'}.</p></div>`;
  const saved = `<div class="card"><h2>Saved data</h2><p class="small muted" style="margin:4px 0 10px">The app saves what it reads from the board and the XML file and shows that copy each time the view opens. It reads again only when you click Refresh or when a newer XML file is attached on the Projects board.</p>
  <p class="small" style="margin:0 0 10px">${S.saveError ? `<span class="pill amber">Not saved</span> ${esc(S.saveError)}` : S.savedAt ? `<span class="pill green">Saved</span> ${esc(fmtLocal(S.savedAt))} in ${S.storageMode === 'monday' ? 'monday storage' : 'this browser'}` : '<span class="pill grey">Nothing saved yet</span>'}</p><label class="chk"><input type="checkbox" data-s="autocheck"${cfg.autoCheck ? ' checked' : ''}><span>Check for a new file when the view opens<div class="small muted">This is one small request. Turn it off to read only when you click Refresh.</div></span></label><div class="flexwrap" style="margin-top:8px"><button data-a="clearcache">Clear saved data</button>${S.savedAt ? `<span class="small muted">Saved ${esc(fmtLocal(S.savedAt))}</span>` : ''}</div></div>`;
  return source + saved + `<div class="card"><h2>Board columns</h2><p class="small muted" style="margin:4px 0 10px">The app picked these by column name. Change any that are wrong.</p>${maps}</div>
  <div class="card"><h2>What to compare</h2><div style="margin-top:8px">${cmps}</div><div class="maprow" style="margin-top:8px"><div>Date tolerance</div><div><input type="number" min="0" data-s="tol" value="${esc(cfg.tolDays)}"> <span class="small muted">days. A start or finish within this many days counts as a match.</span></div></div></div>
  <div class="row" style="margin-top:16px"><button class="primary" data-a="save">Save settings</button><button data-a="resetsettings">Reset to detected columns</button></div>${log}`;
}
function render() {
  if (S.phase === 'loading') return renderLoading();
  if (S.phase === 'error') return renderError();
  const views = { overview: viewOverview, diffs: viewDiffs, missing: viewMissing, extra: viewExtra, settings: viewSettings };
  $app.innerHTML = header() + tabsHtml() + (views[S.tab] || viewOverview)() + `<div class="foot">${esc(APP_NAME)} ${esc(APP_VERSION)}${S.loadedAt ? ' - data read ' + fmtLocal(S.loadedAt) : ''}</div>` + progressHtml() + toastHtml();
}
function renderError() {
  const e = S.fatal;
  const steps = S.steps.map(s => `${s.state === 'failed' ? 'FAILED ' : s.state === 'done' ? 'ok     ' : 'running'} ${s.name}${s.ms != null ? ' (' + s.ms + ' ms)' : ''}${s.error ? ': ' + s.error : ''}`).join('\n');
  $app.innerHTML = `<h1>${esc(APP_NAME)}</h1><div class="banner err" style="margin-top:14px"><b>The app could not finish loading.</b><div style="margin-top:4px">${esc(errText(e))}</div>${e && e.hint ? `<div class="small" style="margin-top:6px">${esc(e.hint)}</div>` : ''}<details style="margin-top:8px"><summary>Details</summary><pre>${esc(steps + (e && e.detail ? '\n\n' + e.detail : ''))}</pre></details><div class="flexwrap" style="margin-top:10px"><button class="primary" data-a="retry">Try again</button><button data-a="dllog">Download log</button></div></div><div class="foot">${esc(APP_VERSION)}</div>`;
}
