/* Plan Reconciliation — prc-board.js
 * Reads the board and its items, finds the linked Projects item, and downloads the XML file from it.
 */
'use strict';

// ---------- board data
async function fetchBoardMeta(boardId) {
  const d = await gql('query($ids:[ID!]){ boards(ids:$ids){ id name columns{ id title type } groups{ id title } } }', { ids: [String(boardId)] }, 'Reading the board columns');
  const b = d.boards && d.boards[0];
  if (!b) throw new AppError('The board was not returned by monday.', { hint: 'Check that you can open this board.' });
  return b;
}
function itemsQuery(h) {
  return `query($ids:[ID!],$cursor:String,$cols:[String!]){ boards(ids:$ids${h ? ', hierarchy_types:[classic, multi_level]' : ''}){ items_page(limit:${PAGE}, cursor:$cursor${h ? ', hierarchy_scope_config:"allItems"' : ''}){ cursor items{ id name group{ id title } parent_item{ id } column_values(ids:$cols, capabilities:[CALCULATED]){ id text value type ... on TimelineValue{ from to } ... on DependencyValue{ linked_item_ids } ... on TextValue{ text value } } } } } }`;
}
async function fetchBoardItems(boardId, colIds, onProgress) {
  let hier = true, cursor = null, items = [], pages = 0;
  for (;;) {
    let d;
    try {
      d = await gql(itemsQuery(hier), { ids: [String(boardId)], cursor, cols: colIds }, `Reading board items (page ${pages + 1})`);
    } catch (e) {
      if (hier && pages === 0 && /hierarch/i.test(e.detail || e.message)) { log('warn', 'This API version does not accept the multi-level arguments. Reading top-level items only.'); hier = false; continue; }
      throw e;
    }
    const page = d.boards && d.boards[0] && d.boards[0].items_page;
    if (!page) throw new AppError('monday returned no items page for this board.');
    pages++;
    for (const it of page.items || []) items.push(it);
    if (onProgress) onProgress(items.length);
    if (!page.cursor || !(page.items || []).length) break;
    cursor = page.cursor;
  }
  log('info', `Read ${items.length} board items in ${pages} page${pages === 1 ? '' : 's'}${hier ? '' : ' (top level only)'}.`);
  return { items, hier };
}
function parseJson(v) { if (v == null || v === '') return null; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch (_) { return null; } }
function buildBoardModel(raw, cfg) {
  const c = cfg.cols;
  const items = raw.map(it => {
    const cols = {};
    for (const cv of it.column_values || []) cols[cv.id] = cv;
    const text = id => { const x = id && cols[id]; return x && x.text != null ? String(x.text).trim() : ''; };
    const o = { id: String(it.id), name: it.name || '', group: it.group ? it.group.title : '', parentId: it.parent_item ? String(it.parent_item.id) : null };
    o.msid = normId(text(c.msid));
    if (c.timeline && cols[c.timeline]) {
      const x = cols[c.timeline], j = parseJson(x.value) || {};
      o.from = dateOnly(x.from || j.from); o.to = dateOnly(x.to || j.to);
    } else { o.from = ''; o.to = ''; }
    const num = id => { const t = text(id); if (t === '') return null; const m = /-?\d+(\.\d+)?/.exec(t.replace(/,/g, '')); return m ? parseFloat(m[0]) : null; };
    o.dur = num(c.duration);
    o.pct = num(c.percent);
    o.deps = [];
    if (c.deps && cols[c.deps]) {
      const x = cols[c.deps];
      if (Array.isArray(x.linked_item_ids)) o.deps = x.linked_item_ids.map(String);
      else { const j = parseJson(x.value); if (j && Array.isArray(j.linkedPulseIds)) o.deps = j.linkedPulseIds.map(p => String(p.linkedPulseId)); }
    }
    o.mode = text(c.mode); o.ctype = text(c.ctype); o.cdate = dateOnly(text(c.cdate));
    o.rel = [];
    if (c.relation && cols[c.relation]) { const j = parseJson(cols[c.relation].value); if (j && Array.isArray(j.linkedPulseIds)) o.rel = j.linkedPulseIds.map(p => String(p.linkedPulseId)); }
    return o;
  });
  return { items };
}

// ---------- the Projects (portfolio) board and its file
async function findPortfolioItem(boardModel, cfg) {
  // 1. the board relation column on the project board
  const tally = new Map();
  for (const it of boardModel.items) for (const id of it.rel) tally.set(id, (tally.get(id) || 0) + 1);
  let itemId = null;
  if (tally.size) { itemId = Array.from(tally.entries()).sort((a, b) => b[1] - a[1])[0][0]; log('info', `The link column points at Projects item ${itemId}.`); }
  if (itemId) {
    const d = await gql('query($ids:[ID!]){ items(ids:$ids){ id name board{ id name } } }', { ids: [itemId] }, 'Reading the linked Projects item');
    const it = d.items && d.items[0];
    if (it) return { itemId: String(it.id), name: it.name, boardId: String(it.board.id), boardName: it.board.name, via: 'the link column' };
    log('warn', 'The linked Projects item could not be read. Trying the name match instead.');
  }
  // 2. match by name on a chosen portfolio board
  if (cfg.portfolioBoardId) {
    const want = normName(S.board.name).toLowerCase();
    const d = await gql('query($ids:[ID!],$t:CompareValue!){ boards(ids:$ids){ id name items_page(limit:100, query_params:{rules:[{column_id:"name", compare_value:$t, operator:contains_text}]}){ items{ id name } } } }', { ids: [String(cfg.portfolioBoardId)], t: [S.board.name.slice(0, 60)] }, 'Searching the Projects board by name');
    const b = d.boards && d.boards[0];
    if (!b) throw new AppError(`The Projects board ${cfg.portfolioBoardId} was not found.`, { hint: 'Check the board ID in Settings.' });
    const hit = (b.items_page.items || []).find(i => normName(i.name).toLowerCase() === want);
    if (hit) return { itemId: String(hit.id), name: hit.name, boardId: String(b.id), boardName: b.name, via: 'a name match' };
    throw new AppError(`No item on the board "${b.name}" is named "${S.board.name}".`, { hint: 'Name the Projects item exactly like this board, or link the two with a board relation column.' });
  }
  throw new AppError('This board is not linked to a Projects item.', { hint: 'Add a board relation column that links each item to its Projects item, or enter the Projects board ID in Settings so the app can match by board name.' });
}
async function loadAssets(portfolio, cfg) {
  const bd = await gql('query($ids:[ID!]){ boards(ids:$ids){ id name columns{ id title type } } }', { ids: [portfolio.boardId] }, 'Reading the Projects board columns');
  const cols = (bd.boards && bd.boards[0] && bd.boards[0].columns) || [];
  const fileCols = cols.filter(c => c.type === 'file');
  portfolio.fileCols = fileCols;
  let fc = fileCols.find(c => c.id === cfg.filesColumnId) || fileCols.find(c => /^files?$/i.test(c.title)) || fileCols[0];
  if (!fc) throw new AppError('The Projects board has no files column.', { hint: 'Add a files column and attach the MS Project XML file to the project item.' });
  portfolio.filesColumn = fc;
  const d = await gql(`query($ids:[ID!]){ items(ids:$ids){ id name assets(column_ids:${JSON.stringify([fc.id])}){ id name url public_url file_extension file_size created_at } } }`, { ids: [portfolio.itemId] }, 'Reading the files on the Projects item');
  const it = d.items && d.items[0];
  const all = (it && it.assets) || [];
  const xml = all.filter(a => /\.xml$/i.test(a.name || '') || /^\.?xml$/i.test(a.file_extension || ''));
  xml.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  log('info', `The "${fc.title}" column holds ${all.length} file${all.length === 1 ? '' : 's'}, ${xml.length} of them XML.`);
  if (!xml.length) throw new AppError(`The "${fc.title}" column on "${portfolio.name}" has no XML file.`, { hint: 'Attach the MS Project XML export to that column, or choose a file from your computer.' });
  return xml;
}
async function downloadAsset(a) {
  const tries = [['public link', a.public_url, {}], ['protected link', a.url, { credentials: 'include' }]].filter(t => t[1]);
  const errors = [];
  for (const [label, url, opt] of tries) {
    try {
      const r = await withTimeout(fetch(url, opt), 120000, 'The file download');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const text = await r.text();
      if (!/<Project[\s>]/.test(text.slice(0, 20000))) throw new Error('The download is not an MS Project XML file.');
      log('info', `Downloaded ${a.name} through the ${label} (${Math.round(text.length / 1024)} KB).`);
      return text;
    } catch (e) { errors.push(`${label}: ${errText(e)}`); log('warn', `Download through the ${label} failed: ${errText(e)}`); }
  }
  throw new AppError('The browser could not download the file from monday.', { hint: 'Choose the XML file from your computer instead.', detail: errors.join('\n') });
}
