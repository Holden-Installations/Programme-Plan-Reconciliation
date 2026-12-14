/* Plan Reconciliation — prc-export.js
 * CSV report and file downloads.
 */
'use strict';

// ---------- CSV and downloads
function csvCell(v) { const s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function download(name, text, type) {
  const blob = new Blob([text], { type: type || 'text/plain' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function reportCsv() {
  const r = S.result, rows = [['Type', 'WBS', 'Task', 'MS Project ID', 'Field', 'On the board', 'In the XML file', 'Board item ID']];
  for (const x of r.findings) rows.push([x.kind === 'dupe' ? 'Duplicate ID' : 'Difference', x.wbs, x.name, x.uid, FIELD_LABEL[x.field] || x.field, x.boardVal, x.planVal, x.itemId]);
  for (const x of r.missing) rows.push(['Task not on the board', x.wbs, x.name, x.uid, '', '', x.start ? x.start + ' to ' + x.finish : '', x.possible ? x.possible.id : '']);
  for (const it of r.orphans) rows.push(['Board item not in the XML file', '', it.name, it.msid, '', it.from ? it.from + ' to ' + it.to : '', '', it.id]);
  return '﻿' + rows.map(r2 => r2.map(csvCell).join(',')).join('\r\n');
}
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const safeName = s => String(s || 'board').replace(/[^A-Za-z0-9 ._-]/g, '').trim() || 'board';
