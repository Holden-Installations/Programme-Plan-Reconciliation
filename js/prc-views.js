/* Plan Reconciliation — prc-views.js
 * Every screen: loading, overview, differences, missing, extra, settings, errors.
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
  $app.innerHTML = `<div class="empty"><h1>${esc(APP_NAME)}</h1><div>Reading the board and the plan file</div><ul class="steps">${rows}</ul>${progressHtml()}</div>`;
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
  return `<div class="top"><div><h1>${esc(APP_NAME)}</h1><p class="sub">Compares the MS Project XML file for this project with the items on this board and lists every difference.</p><div class="pills" style="margin-top:10px">${pills.join('')}</div></div><div class="top-actions">${acts.join('')}</div></div>`;
}
function tabsHtml() {
  const r = S.result;
  const c = r ? r.stats : null;
  const diffN = r ? r.findings.length : 0;
  const t = (id, label, n, cls) => `<button class="tab${S.tab === id ? ' on' : ''}" data-a="tab" data-tab="${id}">${label}${n != null && n > 0 ? ` <span class="pill ${cls || 'grey'} count">${n}</span>` : ''}</button>`;
  return `<div class="tabs">${t('overview', 'Overview')}${t('diffs', 'Differences', diffN, 'amber')}${t('missing', 'Missing on the board', c && c.missing, 'red')}${t('extra', 'Not in the plan file', c && c.orphans, 'red')}${t('settings', 'Settings')}</div>`;
}
function noPlanCard() {
  const e = S.planError;
  return `<div class="card"><h2>The plan file is not loaded</h2>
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
  if (!issues) banner = `<div class="banner ok"><b>The board matches the plan file.</b> All ${s.tasks} tasks were found and none of the compared fields differ.</div>`;
  else banner = `<div class="banner warn"><b>${issues} item${issues === 1 ? '' : 's'} need${issues === 1 ? 's' : ''} attention.</b> ${s.diff} task${s.diff === 1 ? '' : 's'} differ, ${s.missing} ${s.missing === 1 ? 'is' : 'are'} missing on the board and ${s.orphans} board item${s.orphans === 1 ? ' is' : 's are'} not in the plan file.</div>`;
  if (src && src.kind === 'upload') banner = `<div class="banner info">You are comparing a file chosen from your computer (${esc(src.name)}), not the file attached in monday. <button class="link" data-a="usemonday">Use the file attached in monday</button></div>` + banner;
  if (S.planError && src && src.kind === 'upload') banner += `<div class="banner warn">The file attached in monday could not be read: ${esc(errText(S.planError))}</div>`;
  if (!S.hier) banner += `<div class="banner warn">monday returned only top-level items for this board, so nested tasks may show as missing. Check that the board is a multi-level board and that the app uses a recent API version.</div>`;
  const stat = (label, num, note, cls) => `<div class="card stat"><div class="label">${label}</div><div class="num"${cls ? ` style="color:var(--${cls})"` : ''}>${num}</div><div class="note">${note}</div></div>`;
  const inSync = pct(s.ok, s.tasks);
  const stats = `<div class="grid g4">
    ${stat('Tasks in the plan file', s.tasks, 'Excluding the project summary row')}
    ${stat('Match the board', s.ok, inSync + '% of the tasks', s.ok === s.tasks ? 'green' : '')}
    ${stat('Have differences', s.diff, s.findings + ' differences in total', s.diff ? 'amber' : '')}
    ${stat('Missing on the board', s.missing, 'In the file, no board item with that ID', s.missing ? 'red' : '')}
  </div><div class="grid g4" style="margin-top:16px">
    ${stat('Not in the plan file', s.orphans, 'Board items whose ID the file does not contain', s.orphans ? 'red' : '')}
    ${stat('Repeated IDs', s.dupes, 'Tasks that more than one board item claims', s.dupes ? 'red' : '')}
    ${stat('Not linked to the plan', s.unlinked, 'Board items with no MS Project ID')}
    ${stat('Board items read', s.items, s.hier === false ? 'Top level only' : 'All levels')}
  </div>`;
  const maxF = Math.max(1, ...Object.values(r.fieldCount));
  const fieldRows = Object.keys(FIELD_LABEL).filter(k => r.fieldCount[k]).map(k => `<div class="typebar"><span>${esc(FIELD_LABEL[k])}</span><div class="bar"><i style="width:${Math.round(r.fieldCount[k] / maxF * 100)}%;background:#d98a00"></i></div><span class="r">${r.fieldCount[k]}</span></div>`).join('');
  const fields = `<div class="card"><div class="spread"><h2>Differences by field</h2>${pill('Compared: ' + comparedList(r), 'grey')}</div><div style="margin-top:8px">${fieldRows || '<div class="muted" style="padding:14px 0">No field differs on the tasks that exist on both sides.</div>'}</div></div>`;
  const phaseRows = r.phases.map(p => `<tr class="click" data-a="phase" data-uid="${esc(p.uid)}"><td class="muted">${esc(p.wbs)}</td><td>${esc(p.name)}</td><td class="r">${p.total}</td><td class="r">${p.total - p.issues}</td><td class="r">${p.issues ? pill(String(p.issues), 'amber') : pill('0', 'green')}</td><td style="width:160px"><div class="bar green"><i style="width:${pct(p.total - p.issues, p.total)}%"></i></div></td></tr>`).join('');
  const phases = `<div class="card"><div class="spread"><h2>By top-level phase</h2><span class="small muted">Click a phase to see its differences</span></div><table style="margin-top:8px"><thead><tr><th>WBS</th><th>Phase</th><th class="r">Tasks</th><th class="r">In sync</th><th class="r">Need attention</th><th></th></tr></thead><tbody>${phaseRows}</tbody></table></div>`;
  return banner + stats + `<div style="margin-top:16px">${fields}</div><div style="margin-top:16px">${phases}</div>`;
}
function comparedList(r) {
  const m = { name: 'name', dates: 'dates', duration: 'duration', percent: '% complete', parent: 'parent', preds: 'dependencies', mode: 'scheduling mode', constraint: 'constraints' };
  return r.compared.map(k => m[k]).join(', ') || 'nothing';
}
function filteredFindings() {
  const r = S.result, f = S.filters, q = f.q.trim().toLowerCase();
  return r.findings.filter(x => (!f.field || x.field === f.field) && (!f.phase || x.phaseUid === f.phase) && (!q || (x.name + ' ' + x.wbs + ' ' + x.uid + ' ' + x.boardVal + ' ' + x.planVal).toLowerCase().includes(q)));
}
function filtersHtml(withField) {
  const r = S.result, f = S.filters;
  const fields = Object.keys(FIELD_LABEL).filter(k => r.fieldCount[k]);
  const phases = r.phases.filter(p => p.issues);
  return `<div class="filters">${withField ? `<select data-f="field"><option value="">All fields</option>${fields.map(k => `<option value="${k}"${f.field === k ? ' selected' : ''}>${esc(FIELD_LABEL[k])} (${r.fieldCount[k]})</option>`).join('')}</select>` : ''}<select data-f="phase"><option value="">All phases</option>${phases.map(p => `<option value="${esc(p.uid)}"${f.phase === p.uid ? ' selected' : ''}>${esc(p.wbs + ' ' + p.name)}</option>`).join('')}</select><input type="search" data-f="q" placeholder="Search by task, WBS or value" value="${esc(f.q)}"></div>`;
}
function moreBtn(key, shown, total) {
  return total > shown ? `<div style="text-align:center;padding:12px"><button data-a="more" data-key="${key}">Show ${Math.min(ROW_LIMIT, total - shown)} more (${total - shown} left)</button></div>` : '';
}
function viewDiffs() {
  const r = S.result;
  if (!r) return noPlanCard();
  const list = filteredFindings(), shown = list.slice(0, S.limits.diffs);
  const rows = shown.map(x => `<tr><td class="muted" style="white-space:nowrap">${esc(x.wbs)}</td><td>${itemLink(x.itemId, x.name)}<div class="faint small">${esc(x.phase)}</div></td><td>${pill(FIELD_LABEL[x.field] || x.field, x.severity === 'red' ? 'red' : 'amber')}</td><td>${fmtVal(x.field, x.boardVal, 'board')}</td><td>${fmtVal(x.field, x.planVal, 'plan')}</td></tr>`).join('');
  return `<div class="card"><div class="spread"><h2>Differences</h2><span class="small muted">${list.length} of ${r.findings.length}</span></div><p class="small muted" style="margin:4px 0 12px">Each row is a task that exists on both sides. The amber value is on the board and the green value is in the plan file.</p>${filtersHtml(true)}${list.length ? `<table><thead><tr><th>WBS</th><th>Task</th><th>Field</th><th>On the board</th><th>In the plan file</th></tr></thead><tbody>${rows}</tbody></table>${moreBtn('diffs', shown.length, list.length)}` : '<div class="empty">No differences match this filter.</div>'}</div>`;
}
function viewMissing() {
  const r = S.result;
  if (!r) return noPlanCard();
  const f = S.filters, q = f.q.trim().toLowerCase();
  const list = r.missing.filter(x => (!f.phase || x.phaseUid === f.phase) && (!q || (x.name + ' ' + x.wbs + ' ' + x.uid).toLowerCase().includes(q)));
  const shown = list.slice(0, S.limits.missing);
  const rows = shown.map(x => `<tr><td class="muted" style="white-space:nowrap">${esc(x.wbs)}</td><td>${esc(x.name)}${x.summary ? ' ' + pill('Summary', 'grey') : ''}<div class="faint small">${esc(x.phase)}</div></td><td class="muted">${esc(x.uid)}</td><td>${x.start ? esc(fmtDate(x.start)) : ''}${x.finish ? ' to ' + esc(fmtDate(x.finish)) : ''}</td><td>${x.possible ? 'Possible match: ' + itemLink(x.possible.id, x.possible.name) + ' (no MS Project ID)' : '<span class="faint">None found</span>'}</td></tr>`).join('');
  const phases = r.phases.filter(p => r.missing.some(m => m.phaseUid === p.uid));
  const filt = `<div class="filters"><select data-f="phase"><option value="">All phases</option>${phases.map(p => `<option value="${esc(p.uid)}"${f.phase === p.uid ? ' selected' : ''}>${esc(p.wbs + ' ' + p.name)}</option>`).join('')}</select><input type="search" data-f="q" placeholder="Search by task, WBS or ID" value="${esc(f.q)}"></div>`;
  return `<div class="card"><div class="spread"><h2>Missing on the board</h2><span class="small muted">${list.length} of ${r.missing.length}</span></div><p class="small muted" style="margin:4px 0 12px">These tasks are in the plan file and no board item carries their MS Project ID. A board item with the same name and no ID is shown as a possible match.</p>${filt}${list.length ? `<table><thead><tr><th>WBS</th><th>Task</th><th>MS Project ID</th><th>Dates in the file</th><th>Possible match</th></tr></thead><tbody>${rows}</tbody></table>${moreBtn('missing', shown.length, list.length)}` : '<div class="empty">Nothing is missing on the board.</div>'}</div>`;
}
function viewExtra() {
  const r = S.result;
  if (!r) return noPlanCard();
  const o = r.orphans.slice(0, S.limits.extra);
  const orows = o.map(it => `<tr><td>${itemLink(it.id, it.name)}</td><td class="muted">${esc(it.msid)}</td><td class="muted">${esc(it.group)}</td><td>${it.from ? esc(fmtDate(it.from)) : ''}${it.to ? ' to ' + esc(fmtDate(it.to)) : ''}</td></tr>`).join('');
  const u = r.unlinked.slice(0, S.limits.unlinked);
  const urows = u.map(it => `<tr><td>${itemLink(it.id, it.name)}</td><td class="muted">${esc(it.group)}</td></tr>`).join('');
  return `<div class="card"><div class="spread"><h2>Board items whose ID is not in the plan file</h2><span class="small muted">${r.orphans.length}</span></div><p class="small muted" style="margin:4px 0 12px">These items carry an MS Project ID that the file does not contain. The task was probably deleted or renumbered in MS Project.</p>${r.orphans.length ? `<table><thead><tr><th>Item</th><th>MS Project ID</th><th>Group</th><th>Dates on the board</th></tr></thead><tbody>${orows}</tbody></table>${moreBtn('extra', o.length, r.orphans.length)}` : '<div class="empty">Every board item with an ID is in the plan file.</div>'}</div>
  <div class="card"><div class="spread"><h2>Board items with no MS Project ID</h2><span class="small muted">${r.unlinked.length}</span></div><p class="small muted" style="margin:4px 0 12px">The app cannot match these to the plan. Some are intended, such as meetings, checklists and actions. They are not counted as differences.</p>${r.unlinked.length ? `<details><summary>Show the ${r.unlinked.length} items</summary><table style="margin-top:8px"><thead><tr><th>Item</th><th>Group</th></tr></thead><tbody>${urows}</tbody></table>${moreBtn('unlinked', u.length, r.unlinked.length)}</details>` : '<div class="empty">Every board item has an MS Project ID.</div>'}</div>`;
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
  const source = `<div class="card"><h2>Plan file</h2><p class="small muted" style="margin:4px 0 10px">${pf ? `Found on the item "${esc(pf.name)}" on the board "${esc(pf.boardName)}" through ${esc(pf.via)}.` : 'The app has not found a Projects item for this board yet.'}${src ? ` Comparing with ${esc(src.name)}.` : ''}</p>
    <div class="maprow"><div>Projects board ID</div><input type="text" data-s="portfolio" value="${esc(cfg.portfolioBoardId)}" placeholder="Only needed when no link column exists"></div>${fcSel}${fileSel}
    <div class="flexwrap" style="margin-top:8px"><button data-a="pickfile">Choose a file from your computer</button>${src && src.kind === 'upload' ? '<button data-a="usemonday">Use the file attached in monday</button>' : ''}</div></div>`;
  const log = `<div class="card"><div class="spread"><h2>Activity log</h2><button class="small" data-a="dllog">Download log</button></div><details style="margin-top:8px"><summary>Show the last ${Math.min(S.log.length, 200)} entries</summary><div style="margin-top:8px">${S.log.slice(-200).map(l => `<div class="logrow ${l.level}">${new Date(l.t).toLocaleTimeString()} ${esc(l.level.toUpperCase())} ${esc(l.msg)}</div>`).join('')}</div></details><p class="small muted" style="margin:10px 0 0">Settings are stored ${S.storageMode === 'monday' ? 'in monday for this view' : 'in this browser only, because monday storage was not available'}.</p></div>`;
  return source + `<div class="card"><h2>Board columns</h2><p class="small muted" style="margin:4px 0 10px">The app picked these by column name. Change any that are wrong.</p>${maps}</div>
  <div class="card"><h2>What to compare</h2><div style="margin-top:8px">${cmps}</div><div class="maprow" style="margin-top:8px"><div>Date tolerance</div><div><input type="number" min="0" data-s="tol" value="${esc(cfg.tolDays)}"> <span class="small muted">days. A start or finish within this many days counts as a match.</span></div></div></div>
  <div class="row" style="margin-top:16px"><button class="primary" data-a="save">Save settings</button><button data-a="resetsettings">Reset to detected columns</button></div>${log}`;
}
function render() {
  if (S.phase === 'loading') return renderLoading();
  if (S.phase === 'error') return renderError();
  const views = { overview: viewOverview, diffs: viewDiffs, missing: viewMissing, extra: viewExtra, settings: viewSettings };
  $app.innerHTML = header() + tabsHtml() + (views[S.tab] || viewOverview)() + `<div class="foot">${esc(APP_NAME)} ${esc(APP_VERSION)}${S.loadedAt ? ' - read at ' + S.loadedAt.toLocaleTimeString() : ''}</div>` + progressHtml() + toastHtml();
}
function renderError() {
  const e = S.fatal;
  const steps = S.steps.map(s => `${s.state === 'failed' ? 'FAILED ' : s.state === 'done' ? 'ok     ' : 'running'} ${s.name}${s.ms != null ? ' (' + s.ms + ' ms)' : ''}${s.error ? ': ' + s.error : ''}`).join('\n');
  $app.innerHTML = `<h1>${esc(APP_NAME)}</h1><div class="banner err" style="margin-top:14px"><b>The app could not finish loading.</b><div style="margin-top:4px">${esc(errText(e))}</div>${e && e.hint ? `<div class="small" style="margin-top:6px">${esc(e.hint)}</div>` : ''}<details style="margin-top:8px"><summary>Details</summary><pre>${esc(steps + (e && e.detail ? '\n\n' + e.detail : ''))}</pre></details><div class="flexwrap" style="margin-top:10px"><button class="primary" data-a="retry">Try again</button><button data-a="dllog">Download log</button></div></div><div class="foot">${esc(APP_VERSION)}</div>`;
}
