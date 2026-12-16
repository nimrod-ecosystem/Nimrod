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

import { handleStore, ROOT_KEY } from './user_folders.js';
import { HEALTH_FOLDER_KEY } from './health_folder.js';
import { readTable, seriesOf, chooseRows } from './data_table.js';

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

/** The sources this device remembers: [{ id, label, handle }]. Never prompts, never throws. */
export async function rememberedSources({ store = handleStore() } = {}) {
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
  if (data) out.push({ id: 'data', label: `Data folder (${data.name || 'chosen'})`, handle: data });
  return out;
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
  let more = 0;
  async function walk(d, at, prefix) {
    let entries = [];
    try { for await (const e of d.entries()) entries.push(e); } catch { return; }
    entries.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    for (const [name, h] of entries) {
      if (h.kind === 'file' && /\.(csv|tsv)$/i.test(name)) { if (out.length < max) out.push({ path: prefix + name, handle: h }); else more += 1; }
    }
    if (at >= depth) return;
    for (const [name, h] of entries) if (h.kind === 'directory' && !SKIP_DIR(name)) await walk(h, at + 1, `${prefix}${name}/`);
  }
  await walk(dir, 0, '');
  return { files: out, more };
}

/** Read the tables of every source: [{ id: 'health:Sorted/labs.csv', source, path, rows, dated, problems, roles, skipped }]. */
export async function readSources(sources, { onProgress = null } = {}) {
  const tables = [];
  const notes = [];
  for (const s of sources) {
    const perm = await readPermission(s.handle);
    if (perm !== 'granted') { notes.push({ source: s.id, need: 'permission', label: s.label }); continue; }
    const { files, more } = await listTables(s.handle);
    if (more) notes.push({ source: s.id, need: 'more', label: s.label, more });
    let n = 0;
    for (const f of files) {
      n += 1;
      try { onProgress?.(s.label, n, files.length); } catch { /* the caller's */ }
      const id = `${s.id}:${f.path}`;
      try {
        const file = await f.handle.getFile();
        if (file.size > DATA_MAX_BYTES) { tables.push({ id, source: s.id, path: f.path, rows: [], dated: false, skipped: 'too big' }); continue; }
        const t = readTable(await file.text(), { name: id });
        tables.push({ id, source: s.id, path: f.path, rows: t.rows, dated: t.dated, problems: t.problems, roles: t.roles, wide: t.wide });
      } catch { tables.push({ id, source: s.id, path: f.path, rows: [], dated: false, skipped: 'could not be read' }); }
    }
  }
  return { tables, notes };
}

// ---- the hub ---------------------------------------------------------------------------------------------------------
const hubs = new Map();
/** The page's hub: `{ get(), set(patch), subscribe(fn) -> off, view() }`. `view()` is what the showing panels read. */
export function dataHub(name = 'main') {
  if (hubs.has(name)) return hubs.get(name);
  let st = { tables: [], choice: { tables: [], series: [], from: '', to: '', q: '' }, status: 'none', words: '', at: 0 };
  let cache = null;
  const subs = new Set();
  const hub = {
    get: () => st,
    set(patch) {
      st = { ...st, ...patch, at: Date.now() };
      cache = null;
      for (const fn of [...subs]) { try { fn(st); } catch (e) { console.error('data hub', e); } }
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    /** -> { status, words, rows (chosen), series (of the chosen rows), tables (used), choice }. Computed once per change. */
    view() {
      if (cache) return cache;
      const all = st.tables.flatMap((t) => t.rows);
      const rows = chooseRows(all, st.choice);
      cache = { status: st.status, words: st.words, rows, series: seriesOf(rows), choice: st.choice,
        tables: st.tables.filter((t) => rows.some((r) => r.table === t.id)) };
      return cache;
    },
  };
  hubs.set(name, hub);
  return hub;
}

/** A table's id in words: its file, and which folder. PURE. */
export const tableWords = (id) => { const i = String(id).indexOf(':'); const src = String(id).slice(0, i); return `${String(id).slice(i + 1)} (${src === 'health' ? 'health folder' : src === 'data' ? 'data folder' : src})`; };
/** A series' name with its table when two tables have the same name in them. PURE. */
export const seriesLabel = (s, all = []) => (all.filter((x) => x.what.toLowerCase() === s.what.toLowerCase()).length > 1 ? `${s.what} (${tableWords(s.table).replace(/ \(.*$/, '')})` : s.what);

/** What the showing panels say when there is nothing to show yet. PURE. */
export function emptyWords(v) {
  if (v.status === 'none') return 'Add a Data manager panel to this dashboard and choose what to show in it.';
  if (v.status === 'reading') return v.words || 'Reading the tables…';
  if (!v.rows.length) return 'Nothing chosen in the Data manager matches. Tick a table or a series there.';
  return '';
}
