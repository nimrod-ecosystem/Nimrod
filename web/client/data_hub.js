// data_hub.js -- THE DATA THE FOUR DATA PANELS SHARE, AND THE FOLDERS IT IS READ FROM (2026-12-15, Mike's data dashboard).
//
// Mike, 2026-12-15: "an interactive dashboard. Four panels clockwise from top left: Data viz (charts/graphs/etc.), Data
// manager (sort and filter your data to choose what's being viewed.), Data info (pertinent information about/from the
// data), Timeline (visual timeline of selected data)." So the Data manager CHOOSES and the other three SHOW what it
// chose. They meet here: one hub per page, which the manager fills and the others read. Argued:
//   FOR wiring them with data links (ports.js), the way a slider drives a timeline: nothing hidden, any panel can be
//     wired to any. AGAINST, and it wins for this: four panels that only make sense together would each need three
//     links drawn by hand before anything shows, and row 2.53 says most people never wire anything. The hub needs none:
//     a Charts or Timeline panel set to "the data chosen in the Data manager" shows it, on any dashboard on the page.
//   THE LIMIT, said: one choice per page. Two Data managers on one page share it (the second one's ticks are the
//   first one's). A choice per dashboard is the next step if anybody wants two side by side.
//
// WHERE THE TABLES COME FROM: folders on this computer, never the site. The health folder (health_folder.js: chosen on
// its own, or Data/Health in the Nimrod folder) and a data folder chosen here, each read for CSV files a few folders
// deep. Reading only: nothing here writes a file. The handles stay in this browser (user_folders.js handleStore).

import { isoWords } from './date_words.js';
import { handleStore, ROOT_KEY } from './user_folders.js';
import { HEALTH_FOLDER_KEY } from './health_folder.js';
import { readTable, seriesOf, chooseRows } from './data_table.js';
import { readDocText, DOC_EXT, PDF_EXT } from './doc_text.js';
import { remoteFolder, remoteBase, remoteName } from './records_remote.js';
import { todoTable } from './todo_table.js';
import { TODO_FOLDER } from './todo_folder.js';
import { roundsTable } from './word_hands_stats.js';
import { IMPORT_SOURCE, TIMELINE_FILE, DOWNLOAD_FOLDER, readPortalMeds } from './health_import.js';

export const DATA_FOLDER_KEY = 'folder:data';
// How deep a folder is looked into for tables: the folder, and three below it (a records folder's Sorted/CSVs/2026 is
// three). Deeper is slow on a big folder (every folder is listed) and rarely holds a table somebody means. [Plumbing.]
export const DATA_DEPTH = 3;
// The most tables listed from one folder, and the largest file read (bytes). A folder of thousands of CSVs or one of
// hundreds of megabytes would stall the panel; past these the manager says what it left out. [Plumbing, said on screen.]
export const DATA_MAX_FILES = 300;
export const DATA_MAX_BYTES = 30 * 1024 * 1024;
// Folders never looked into: a portal download is XML (it is read by its own importer), hidden folders are a program's.
const SKIP_DIR = (name) => name.startsWith('.') || name === 'node_modules' || name === 'IHE_XDM';

/**
 * The sources this device remembers: [{ id, label, handle }]. Never prompts, never throws.
 * `remote`: the address of a records agent on another computer (records_remote.js), from the Data manager's setting.
 * On a screen with no health folder of its own (a phone) it IS the health folder ('health'), so the tables have the
 * same names as on the computer and the ticks made there hold here; beside a health folder of its own it is 'remote'.
 */
export async function rememberedSources({ store = handleStore(), remote = '', fetchImpl } = {}) {
  const out = [];
  const get = async (k) => { try { return await store.get(k); } catch { return null; } };
  const health = await get(HEALTH_FOLDER_KEY);
  const root = await get(ROOT_KEY);
  if (health) out.push({ id: 'health', label: `Health folder (${health.name || 'chosen'})`, handle: health });
  else if (root) {
    let h = null;
    try { h = await (await root.getDirectoryHandle('Data')).getDirectoryHandle('Health'); } catch { h = null; }
    if (h) out.push({ id: 'health', label: 'Health folder (Data/Health in your Nimrod folder)', handle: h, via: root });
  }
  const data = await get(DATA_FOLDER_KEY);
  // ONE FOLDER, READ ONCE (row 2.637, note KC 2): somebody may choose the same folder as the health folder and the data
  // folder; read twice, every table was in What to show twice. It is listed once, as the health folder (its tables keep
  // their health: names, which the import's check and the ticks already made use), and the label says both roles.
  const healthEntry = out.find((s) => s.id === 'health');
  if (data && healthEntry && await sameEntry(healthEntry.handle, data)) healthEntry.label += ', also the data folder';
  else if (data) out.push({ id: 'data', label: `Data folder (${data.name || 'chosen'})`, handle: data });
  // (note JZ 4 b) The To-do lists in the Nimrod folder, as tables: one line per task (todo_md.js todoTable), so the Data
  // manager can choose them and Charts, Timeline and Data info show them beside everything else.
  if (root) {
    let td = null;
    try { td = await root.getDirectoryHandle(TODO_FOLDER); } catch { td = null; }
    if (td) out.push({ id: 'todo', label: 'To-do lists (To-do in your Nimrod folder)', handle: td, via: root, todo: true });
  }
  const base = remoteBase(remote);
  if (base) {
    const handle = remoteFolder(base, fetchImpl ? { fetchImpl } : {});
    const mine = out.some((s) => s.id === 'health');
    out.push({ id: mine ? 'remote' : 'health', label: `Records on ${remoteName(base)} (read where they are)`, handle, remote: true });
  }
  return out;
}

/** Whether two folder handles are the same folder on disk (FileSystemHandle.isSameEntry; false where it cannot tell). */
async function sameEntry(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  try { return typeof a.isSameEntry === 'function' ? await a.isSameEntry(b) : false; } catch { return false; }
}

/** Choose a data folder (a real prompt: only from a press), read-only, and remember it. -> the handle. */
export async function pickDataFolder({ view = (typeof window !== 'undefined' ? window : null), store = handleStore() } = {}) {
  if (!view?.showDirectoryPicker) throw new Error('This browser cannot open a folder on this computer.');
  const handle = await view.showDirectoryPicker({ id: 'nimrod-data', mode: 'read' });
  await store.put(DATA_FOLDER_KEY, handle);
  return handle;
}
export async function forgetDataFolder({ store = handleStore() } = {}) { try { await store.del(DATA_FOLDER_KEY); } catch { /* none */ } }

/** 'granted' | 'prompt' | 'denied' for reading a handle (a handle without the call is taken as granted). */
export async function readPermission(handle) {
  try { return typeof handle?.queryPermission === 'function' ? await handle.queryPermission({ mode: 'read' }) : 'granted'; } catch { return 'prompt'; }
}

/** The CSV files under a folder: [{ path, handle }], path from the folder ('Sorted/CSVs/labs.csv'). */
export async function listTables(dir, { depth = DATA_DEPTH, max = DATA_MAX_FILES } = {}) {
  const out = [];
  let more = 0, stamp = null;
  async function walk(d, at, prefix) {
    let entries = [];
    try { for await (const e of d.entries()) entries.push(e); } catch { return; }
    entries.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    for (const [name, h] of entries) {
      if (h.kind === 'file' && /\.(csv|tsv)$/i.test(name)) { if (out.length < max) out.push({ path: prefix + name, handle: h }); else more += 1; }
      if (at === 0 && h.kind === 'file' && name === IMPORT_CHECK_FILE) stamp = h;   // the import's check, beside its tables
    }
    if (at >= depth) return;
    for (const [name, h] of entries) if (h.kind === 'directory' && !SKIP_DIR(name)) await walk(h, at + 1, `${prefix}${name}/`);
  }
  await walk(dir, 0, '');
  return { files: out, more, stamp };
}

/** The lists in a To-do folder: its own .md files (one list each; routines' records are in folders below, not read). */
export async function listTodoLists(dir, { max = DATA_MAX_FILES } = {}) {
  const out = [];
  let more = 0;
  try {
    const entries = [];
    for await (const e of dir.entries()) entries.push(e);
    entries.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    for (const [name, h] of entries) {
      if (h.kind === 'file' && /\.md$/i.test(name) && !name.startsWith('.')) { if (out.length < max) out.push({ path: name, handle: h }); else more += 1; }
    }
  } catch { /* an unreadable folder lists nothing */ }
  return { files: out, more };
}

/**
 * GAME RESULTS AS TABLES (row 2.722): the one source here that is not a folder. `events`: the person's game results, as the
 * runtime hands them to a panel (telemetry.js GAMEPLAY_STREAM). A game that keeps its rounds adds its own table here.
 */
export function gameTables(events) {
  const t = roundsTable(events);
  return t.rows.length ? [{ id: t.name, source: 'games', path: t.name.slice(t.name.indexOf(':') + 1), rows: t.rows, dated: true, problems: 0, roles: t.roles, wide: [] }] : [];
}

/** Read the tables of every source: [{ id: 'health:Sorted/labs.csv', source, path, rows, dated, problems, roles, skipped }]. */
export async function readSources(sources, { onProgress = null, now = () => new Date() } = {}) {
  const tables = [];
  const notes = [];
  const about = [];   // how much each folder gave, and its newest table: an old copy of a folder is easy to take for the folder
  for (const s of sources) {
    const perm = await readPermission(s.handle);
    if (perm !== 'granted') { notes.push({ source: s.id, need: 'permission', label: s.label }); continue; }
    const { files, more, stamp: stampHandle } = s.todo ? await listTodoLists(s.handle) : await listTables(s.handle);
    if (more) notes.push({ source: s.id, need: 'more', label: s.label, more });
    let stamp = null;
    if (stampHandle) { try { stamp = JSON.parse(await (await stampHandle.getFile()).text()); } catch { stamp = null; } }
    let n = 0;
    const mine = { source: s.id, tables: 0, newest: 0 };
    about.push(mine);
    for (const f of files) {
      n += 1;
      try { onProgress?.(s.label, n, files.length); } catch { /* the caller's */ }
      const id = `${s.id}:${f.path}`;
      try {
        const file = await f.handle.getFile();
        if (file.size > DATA_MAX_BYTES) { tables.push({ id, source: s.id, path: f.path, rows: [], dated: false, skipped: 'too big' }); continue; }
        // The bytes, for the import check's hash; a file without arrayBuffer (a stand-in) is hashed from its text.
        const buf = typeof file.arrayBuffer === 'function' ? await file.arrayBuffer() : new TextEncoder().encode(await file.text());
        const text = new TextDecoder().decode(buf);
        const t = s.todo ? todoTable(text, { name: id, now: now() }) : readTable(text, { name: id });
        if (t.rows.length) { mine.tables += 1; mine.newest = Math.max(mine.newest, Number(file.lastModified) || 0); }
        const check = s.todo ? null : importCheck(f.path, text, CHECKED_TABLES.includes(f.path) ? await sha256Hex(buf) : '', stamp);
        tables.push({ id, source: s.id, path: f.path, rows: t.rows, dated: t.dated, problems: t.problems, roles: t.roles, wide: t.wide,
          ...(check ? { check } : {}) });
      } catch { tables.push({ id, source: s.id, path: f.path, rows: [], dated: false, skipped: 'could not be read' }); }
    }
  }
  return { tables, notes, about };
}

// ---- the medicines in a portal download, read where it is (row 2.870, 2027-01-01; health_import.js readPortalMeds) ----
/** The medicines of every source that holds a download, each as one table: [{ id: 'health:IHE_XDM', ..., portal: { docs, skipped, undated } }]. */
export async function readPortals(sources, { parse = null, onProgress = null, onFail = null } = {}) {
  const out = [];
  for (const s of parse ? sources : []) {
    if (s.todo || await readPermission(s.handle) !== 'granted') continue;
    let dir = null;
    try { for await (const [name, h] of s.handle.entries()) if (h.kind === 'directory' && name.toLowerCase() === DOWNLOAD_FOLDER.toLowerCase()) { dir = h; break; } } catch { dir = null; }
    if (!dir) continue;
    try {
      const got = await readPortalMeds(dir, { parse, onProgress: (n, total) => onProgress?.(s.label, n, total) });
      const id = `${s.id}:${DOWNLOAD_FOLDER}`;
      if (got.rows.length || got.undated.length) out.push({ id, source: s.id, path: DOWNLOAD_FOLDER, rows: got.rows.map((r) => ({ ...r, table: id })), dated: got.rows.length > 0, problems: 0,
        roles: { when: 'start', until: 'end', what: 'medicine' }, wide: [], portal: { docs: got.docs, skipped: got.skipped, undated: got.undated } });
    } catch (err) { console.error('data hub: the portal download', err); onFail?.(s.label); }
  }
  return out;
}
/** The tables with the downloads' medicines in them, and without the same source's older copy of those (the lines an
 *  import wrote into its timeline table): one download is never two sources. PURE. */
export function withPortals(tables, portals) {
  const has = new Set(portals.filter((p) => p.rows.length).map((p) => p.source));
  const kept = tables.map((t) => (has.has(t.source) && t.path === TIMELINE_FILE
    ? { ...t, rows: t.rows.filter((r) => !(r.source === IMPORT_SOURCE && /^medicine$/i.test(r.kind))) } : t));
  return [...kept, ...portals].filter((t) => t.rows.length);
}

// After how many days a folder's newest table is called old. Argued: records that are kept up change every day or few, so a
// week says "this may be a copy" without calling a folder old over a weekend. It is only a sentence: everything is still read.
export const OLD_DAYS = 7;
/** How much a folder gave and how new it is, in words. PURE. */
export function freshWords(a, now = new Date()) {
  if (!a) return '';
  const n = `${a.tables} table${a.tables === 1 ? '' : 's'} read`;
  if (!a.newest) return n;
  const at = new Date(a.newest), days = Math.floor((now.getTime() - a.newest) / 864e5);
  const iso = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
  return `${n}, the newest from ${isoWords(iso)}${days > OLD_DAYS ? `. That is ${days} days old, so this may be an old copy` : ''}`;
}

// ---- documents, for finding a word in them (doc_text.js; Mike, 2026-12-15) ---------------------------------------------
// The most documents read from one folder, and the largest one read (bytes). A portal download is a few hundred files of
// under a megabyte each; these stop a whole drive chosen by mistake from filling the page. [Plumbing, said on screen.]
export const DOC_MAX_FILES = 3000;
export const DOC_MAX_BYTES = 20 * 1024 * 1024;
// Unlike tables, documents are looked for INSIDE the portal download too (that is where most of them are), and inside a
// hidden folder of text taken out of PDFs (the health folder's Sorted/.ocr_cache holds the text of most of its PDFs).
// Left out: a sync program's own folders and version control. [The names seen on this desktop and the usual ones.]
const SKIP_DOC_DIR = (name) => /^\.(stfolder|stversions|git|trash|Trash)/.test(name) || name === 'node_modules';
const stemOf = (name) => String(name).replace(/\.[^.]+$/, '').toLowerCase();

/** The documents under a folder: { files: [{ path, handle }], pdfs (PDFs with no text copy found), pdfStems, more }. */
export async function listDocs(dir, { depth = DATA_DEPTH, max = DOC_MAX_FILES } = {}) {
  const files = [];
  const pdfStems = new Map();   // stem -> how many PDFs
  const pdfFiles = new Map();   // stem -> the first PDF of that name { path, handle }, to show the original
  let more = 0;
  async function walk(d, at, prefix) {
    let entries = [];
    try { for await (const e of d.entries()) entries.push(e); } catch { return; }
    entries.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    for (const [name, h] of entries) {
      if (h.kind !== 'file') continue;
      if (PDF_EXT.test(name)) { pdfStems.set(stemOf(name), (pdfStems.get(stemOf(name)) || 0) + 1); if (!pdfFiles.has(stemOf(name))) pdfFiles.set(stemOf(name), { path: prefix + name, handle: h }); }
      else if (DOC_EXT.test(name) && !/^metadata\.xml$/i.test(name)) { if (files.length < max) files.push({ path: prefix + name, handle: h }); else more += 1; }
    }
    if (at >= depth) return;
    for (const [name, h] of entries) if (h.kind === 'directory' && !SKIP_DOC_DIR(name)) await walk(h, at + 1, `${prefix}${name}/`);
  }
  await walk(dir, 0, '');
  // A PDF whose name matches a text file's is searched through that text; the rest are counted as not searchable.
  const texts = new Set(files.map((f) => stemOf(f.path.split('/').pop())));
  let pdfs = 0;
  for (const [stem, n] of pdfStems) if (!texts.has(stem)) pdfs += n;
  return { files, pdfs, pdfStems: new Set(pdfStems.keys()), pdfFiles, more };
}

/** Read every source's documents into parts: { docs: [{ id, source, path, kind, title, when, where, sections }], pdfs, more }.
 *  `parse(text, type)` is a DOMParser's. Sources not allowed are skipped (readSources says so). */
export async function readDocs(sources, { parse = null, onProgress = null } = {}) {
  const docs = [];
  let pdfs = 0, more = 0;
  for (const s of sources) {
    if (await readPermission(s.handle) !== 'granted') continue;
    const got = await listDocs(s.handle);
    pdfs += got.pdfs; more += got.more;
    let n = 0;
    for (const f of got.files) {
      n += 1;
      if (n % 10 === 0) { try { onProgress?.(s.label, n, got.files.length); } catch { /* the caller's */ } await new Promise((r) => setTimeout(r, 0)); }
      try {
        const file = await f.handle.getFile();
        if (file.size > DOC_MAX_BYTES) continue;
        const d = readDocText(f.path, await file.text(), { parse });
        const ofPdf = d.ok && d.kind === 'text' && got.pdfStems.has(stemOf(f.path.split('/').pop()));
        const pdf = ofPdf ? got.pdfFiles?.get(stemOf(f.path.split('/').pop())) || null : null;
        if (d.ok) docs.push({ id: `${s.id}:${f.path}`, source: s.id, path: f.path, kind: ofPdf ? 'text of a PDF' : d.kind, title: d.title, when: d.when, where: d.where, sections: d.sections, ...(pdf ? { pdf } : {}) });
      } catch { /* unreadable: left out */ }
    }
  }
  return { docs, pdfs, more };
}

// ---- the hub ---------------------------------------------------------------------------------------------------------
const hubs = new Map();
/** The page's hub: `{ get(), set(patch), subscribe(fn) -> off, view() }`. `view()` is what the showing panels read. */
export function dataHub(name = 'main') {
  if (hubs.has(name)) return hubs.get(name);
  // docs: the documents read for finding a word (docsStatus 'none' | 'reading' | 'ready'; docsWords the progress; pdfs
  // the PDFs left out).
  let st = { tables: [], choice: { tables: [], series: [], from: '', to: '', q: '' }, status: 'none', words: '', at: 0,
    docs: [], docsStatus: 'none', docsWords: '', pdfs: 0, portalWords: '', gaps: '' };
  let cache = null;
  const subs = new Set();
  const hub = {
    get: () => st,
    set(patch) {
      const tablesChanged = ['tables', 'choice', 'status', 'words', 'portalWords', 'gaps'].some((k) => k in patch);
      st = { ...st, ...patch, at: Date.now() };
      if (tablesChanged) cache = null;
      for (const fn of [...subs]) { try { fn(st); } catch (e) { console.error('data hub', e); } }
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    /** -> { status, words, rows (chosen), series (of the chosen rows), tables (used), choice }. Computed once per change. */
    view() {
      if (cache) return cache;
      const all = st.tables.flatMap((t) => t.rows);
      const rows = chooseRows(all, st.choice);
      cache = { status: st.status, words: st.words, more: [st.portalWords, st.gaps].filter(Boolean).join(' '), rows, series: seriesOf(rows), choice: st.choice,
        tables: st.tables.filter((t) => rows.some((r) => r.table === t.id)) };
      return cache;
    },
  };
  hubs.set(name, hub);
  return hub;
}

// What a chart says while medicines are still being read, and for what could not be read: part of somebody's records looks just like all of it.
export const STILL_READING = 'Still reading the portal download, so this is not everything yet.';
/** What was left unread, in a sentence, or '' when nothing was. `notes` and `tables` are readSources'. PURE. */
export function gapWords(notes = [], tables = [], portalsFailed = 0) {
  const folders = notes.filter((n) => n.need === 'permission').length;
  const files = tables.filter((t) => t.skipped).length + notes.filter((n) => n.need === 'more').reduce((a, n) => a + (Number(n.more) || 0), 0);
  const parts = [folders ? `${folders} folder${folders === 1 ? ' needs' : 's need'} your OK before ${folders === 1 ? 'it' : 'they'} can be read` : '',
    files ? `${files} table${files === 1 ? ' was' : 's were'} not read` : '', portalsFailed ? 'the portal download could not be read' : ''].filter(Boolean);
  if (!parts.length) return '';
  const said = parts.join(', and ');
  return `${said[0].toUpperCase()}${said.slice(1)}, so this may not be everything. The Data manager says more.`;
}

/** A table's id in words: its file, and which folder. PURE. */
export const tableWords = (id) => { const i = String(id).indexOf(':'); const src = String(id).slice(0, i), file = String(id).slice(i + 1); return `${file === DOWNLOAD_FOLDER ? 'the portal download' : file} (${src === 'health' ? 'health folder' : src === 'data' ? 'data folder' : src === 'remote' ? 'records on another computer' : src === 'todo' ? 'to-do list' : src === 'games' ? 'game results' : src})`; };
/** A series' name with its table when two tables have the same name in them. PURE. */
export const seriesLabel = (s, all = []) => (all.filter((x) => x.what.toLowerCase() === s.what.toLowerCase()).length > 1 ? `${s.what} (${tableWords(s.table).replace(/ \(.*$/, '')})` : s.what);

// ---- the import's check (inbox JY 3, 2026-12-16): "until a rebuild passes, it is marked unchecked where it is shown" ----
// The tables the portal import writes (health_import.js) are checked against the download by web/tools/
// check_portal_import.py; with --stamp it leaves IMPORT_CHECK_FILE beside them: { ok, checked, tables: { name: sha256 } }.
// A table is CHECKED only while its bytes still hash as they did when the check passed. A rebuild, or a row added by
// hand, makes it "changed since its check" (results.csv keeps hand rows: honest, if cautious). Only the import's own
// tables are marked: a table somebody keeps themselves was never rebuilt by Nimrod, so there is nothing to check.
export const IMPORT_CHECK_FILE = 'import_check.json';
export const CHECKED_TABLES = Object.freeze(['results.csv', TIMELINE_FILE]);

/** A file's SHA-256 in hex, or '' where the browser gives no hashing (a page that is not https or localhost). */
export async function sha256Hex(buf) {
  try {
    const d = await globalThis.crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
  } catch { return ''; }
}

/** -> null (not an import table) | { state: 'none' | 'changed' | 'failed' | 'ok', on? }. PURE. */
export function importCheck(path, text, hash, stamp) {
  if (!CHECKED_TABLES.includes(path) || !String(text).includes(IMPORT_SOURCE)) return null;
  const want = stamp && typeof stamp === 'object' && stamp.tables && typeof stamp.tables === 'object' ? stamp.tables[path] : '';
  if (!want) return { state: 'none' };
  if (!hash || hash !== want) return { state: 'changed' };
  if (stamp.ok !== true) return { state: 'failed' };
  return { state: 'ok', on: /^\d{4}-\d{2}-\d{2}/.test(String(stamp.checked)) ? String(stamp.checked).slice(0, 10) : '' };
}

const CHECK_WORDS = { none: 'not checked yet', changed: 'changed since its check, so not checked', failed: 'its check found a problem' };
/** A table's check in words, for where it is listed. '' for a table that needs none. PURE. */
export function checkWords(check) {
  if (!check) return '';
  if (check.state === 'ok') return check.on ? `checked against the download on ${isoWords(check.on)}` : 'checked against the download';
  return CHECK_WORDS[check.state] || CHECK_WORDS.none;
}
/** What a showing panel says under what it shows, when a table it draws from is not checked: '' when all are. PURE. */
export function uncheckedWords(v) {
  const bad = (v?.tables || []).filter((t) => t.check && t.check.state !== 'ok');
  if (!bad.length) return '';
  return `Not checked: ${bad.map((t) => `${tableWords(t.id)}, ${checkWords(t.check)}`).join('; ')}.`;
}

/** What the showing panels say when there is nothing to show yet. PURE. */
export function emptyWords(v) {
  if (v.status === 'none') return 'Add a Data manager panel to this dashboard and choose what to show in it.';
  if (v.status === 'reading') return v.words || 'Reading the tables…';
  if (!v.rows.length && v.more) return `Nothing chosen has been found so far. ${v.more}`;
  if (!v.rows.length) return 'Nothing chosen in the Data manager matches. Pick a group there, or clear the picks.';
  return '';
}
