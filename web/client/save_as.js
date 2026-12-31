// save_as.js — SAVE, SAVE AS, AND VERSIONS: one of each, for anything somebody makes here (row 2.878, 2026-12-29, beta).
//
// Mike, 2026-12-29: Save as with versions, one shared one and not one for each module, and a Nimrod folder to keep things in.
//
// CHECKED FIRST (register.py --find save as, versions, preset; then the repo): dashboards, module settings, communication boards, and synth sounds each have a
// Save as of their own, and none can be used by another. The Module Maker keeps your work as you go and had no way back past Undo. Where the files go is
// recipes_kept.js's way (this device, and the Nimrod folder when there is one). The Module Maker was the first to use this, and talking boards and the Synth bench keep their versions here too (2026-12-29); a dashboard keeps its history with the
// account and puts a file in the folder from here (home_dashboard.js saveFile). A module's named setup keeps its versions here through setup_versions.js.
//
//   SAVE puts a version in the list, numbered. Nothing in the list is written over. SAVE AS makes another one, under its own name, and leaves this one alone:
//   the host does that, as only it knows what "another one" is. GO BACK TO IT puts a version in the place of what is there now: the host's too, so its Undo works.
//
// WHERE A VERSION IS KEPT: on this device (IndexedDB), and in the Nimrod folder under Projects, a folder for each thing and a file for each version.
//   FOR keeping them with the account: they would be on every device. AGAINST, and it won: a row there holds two megabytes for everything, thirty versions of
//   one project would fill it, and Mike's plan is that people keep their own files. With no folder, any version can be downloaded.
//   A FOLDER THAT CANNOT BE WRITTEN TO NOW gets the versions it missed at the next Save. One deleted here is deleted there, and is not brought back by it.
//
//   { format: 'nimrod.saved.v1', kind, id, n, name, at, thing }. `at` (when it was saved) is what tells two apart: two devices can both have a version 4.
//
// *** IT IS READ, NOT RUN. *** What is inside a file goes through the host's own `read`, which gives back a clean copy or null.
import { keptPlace } from './auth.js';
import { handleStore, kindFolder, folderToWrite, listFiles, listFolders, SUBFOLDERS } from './user_folders.js';
import { cleanName } from './home_dashboard.js';

export const SAVED_FORMAT = 'nimrod.saved.v1';
export const SAVED_KIND = 'projects';                 // the folder's kind (user_folders.js)
/** The longest file that is read, in letters. A project's biggest parts are 200,000 (maker_project.js SET_MOST, twice), and this is five of those. */
export const FILE_MOST = 1000000;
export const SHOWN = 8;                               // versions in the list before "Show older ones": about a screen of them. A guess
const DB_NAME = 'nimrod-saved', STORE = 'versions', EXT = '.nimrod.json';
const okId = (id) => typeof id === 'string' && /^[\w-]{1,60}$/.test(id);

/** A name as a file may have it. Not one Windows keeps for itself, and with no dot at the end. PURE. */
export function fileWords(name) {
  const s = String(name || '').normalize('NFC').replace(/[^\p{L}\p{N} '_-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim() || 'Project';
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s) ? `${s} file` : s;
}
export const versionFile = (name, n) => `${fileWords(name)} ${n}${EXT}`;
/** The text of a version's file. PURE. */
export const writeSaved = ({ kind, id, n, name, at, thing }) => JSON.stringify({ format: SAVED_FORMAT, kind, id, n, name, at, thing }, null, 1);
/** What is in one: { kind, id, n, name, at, thing }, with `thing` not looked at yet, or null. PURE. */
export function readSaved(text) {
  if (typeof text !== 'string' || text.length > FILE_MOST) return null;
  let r = null;
  try { r = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { return null; }
  if (r?.format !== SAVED_FORMAT || typeof r.kind !== 'string' || !okId(r.id) || !Number.isInteger(r.n) || r.n < 1 || !Number.isFinite(r.at) || !r.thing || typeof r.thing !== 'object') return null;
  return { kind: r.kind, id: r.id, n: r.n, name: cleanName(r.name) || 'No name', at: r.at, thing: r.thing };
}

/** The versions of one kind of thing. `folder: false` leaves the Nimrod folder alone. `ask: false` writes there only when the browser already allows it, and never
 *  opens the browser's own question: a switch cannot answer that one. What is missed goes in at a later Save. */
export function createSaved({ kind, idb = null, dbName = null, store = null, folder = true, ask = true, names = SUBFOLDERS, now = () => Date.now() } = {}) {
  function open() {
    const db = idb || (typeof indexedDB !== 'undefined' ? indexedDB : null);
    if (!db) return Promise.reject(new Error('no storage'));
    return new Promise((resolve, reject) => {
      const req = db.open(dbName || keptPlace(DB_NAME), 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'key' }).createIndex('of', 'of'); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function run(mode, fn) {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode), req = fn(t.objectStore(STORE));
        let out;
        req.onsuccess = () => { out = req.result; };
        t.oncomplete = () => resolve(out);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      });
    } finally { db.close(); }
  }
  const of = (id) => `${kind}/${id}`, keyOf = (id, at) => `${of(id)}/${at}`;
  const rows = async (id) => { try { return (await run('readonly', (s) => s.index('of').getAll(of(id)))) || []; } catch { return []; } };
  const put = (row) => run('readwrite', (s) => s.put(row));
  let handles = store;
  const handlesNow = () => {
    if (!folder) return null;
    if (!handles) { try { handles = handleStore(); } catch { handles = null; } }
    return handles;
  };
  /** The folder of one thing, found by its id, so a new name does not start another. */
  async function placeOf(dir, id, name) {
    const had = (await listFolders(dir)).find((f) => f.name.endsWith(`-${id}`));
    return had ? had.handle : name ? dir.getDirectoryHandle(`${fileWords(name)}-${id}`, { create: true }) : null;
  }
  async function whereToWrite(h) {
    if (!ask) {
      const k = await kindFolder(SAVED_KIND, { store: h, names });
      if (!k || k.source === 'none') return { why: 'no-folder' };
      if (!k.dir && !k.missing) return { why: 'not-allowed' };
    }
    return folderToWrite(SAVED_KIND, { store: h, names });
  }
  const shown = (r) => ({ n: r.n, name: r.name, at: r.at });
  const newest = (a, b) => b.at - a.at;

  /** Read in what the folder has of this one, asking nothing: 'none' (no folder), 'ready', or 'locked' (it has to be allowed again, or is not plugged in). */
  async function readFolder(id) {
    const h = handlesNow();
    if (!h) return 'none';
    let k;
    try { k = await kindFolder(SAVED_KIND, { store: h, names }); } catch { return 'none'; }
    if (k.source === 'none') return 'none';
    if (!k.dir) return k.missing ? 'ready' : 'locked';           // a folder with no Projects in it yet gets one at the first Save
    try {
      const dir = await placeOf(k.dir, id, '');
      if (!dir) return 'ready';
      const have = await rows(id), files = new Set(have.map((r) => r.file).filter(Boolean)), ats = new Map(have.map((r) => [r.at, r]));
      for (const { name, handle } of await listFiles(dir, ['json'])) {
        if (files.has(name)) continue;
        try {
          const f = await handle.getFile();
          if (f.size > FILE_MOST * 4) continue;                  // four bytes is the longest a letter can be
          const text = await f.text(), got = readSaved(text);
          if (!got || got.kind !== kind || got.id !== id) continue;
          const was = ats.get(got.at);
          if (was) { if (!was.gone && !was.file) await put({ ...was, file: name }); continue; }
          await put({ key: keyOf(id, got.at), of: of(id), n: got.n, name: got.name, at: got.at, text, file: name });
        } catch { /* one file that cannot be read does not stop the rest */ }
      }
      return 'ready';
    } catch { return 'locked'; }
  }
  /** Put into the folder every version it does not have. `w`: what folderToWrite said, asked once for a press. */
  async function fillFolder(w, id, name) {
    try {
      if (!w.dir) return w.why || 'failed';
      const dir = await placeOf(w.dir, id, name), taken = new Set((await listFiles(dir, ['json'])).map((f) => f.name.toLowerCase()));
      for (const r of await rows(id)) {
        if (r.gone || r.file) continue;
        let file = versionFile(r.name, r.n);
        if (taken.has(file.toLowerCase())) file = `${file.slice(0, -EXT.length)}-${Math.floor(r.at).toString(36)}${EXT}`;       // another device's version of the same number
        const out = await (await dir.getFileHandle(file, { create: true })).createWritable();
        try { await out.write(r.text); } finally { await out.close(); }
        taken.add(file.toLowerCase());
        await put({ ...r, file });
      }
      return 'saved';
    } catch { return 'failed'; }
  }

  return {
    /** { versions: [{ n, name, at }], folder }: the newest first, with whatever the folder has that this device had not seen. Asks nothing. */
    async list(id) {
      if (!okId(id)) return { versions: [], folder: 'none' };
      const where = await readFolder(id);
      return { versions: (await rows(id)).filter((r) => !r.gone).sort(newest).map(shown), folder: where };
    },
    /** Keep one, FROM A PRESS: { version, folder: 'saved' | 'no-folder' | 'not-allowed' | 'failed' }, or { same: the version } when nothing is different since
     *  the last one. Throws a sentence only when this device could not keep it. */
    async save(id, name, thing) {
      if (!okId(id)) throw new Error('This could not be saved.');
      const h = handlesNow();
      // Asked first, while the press still counts: a browser gives no permission to a page that waited too long.
      let w = { why: 'no-folder' };
      if (h) { try { w = await whereToWrite(h); await readFolder(id); } catch { w = { why: 'failed' }; } }
      const all = await rows(id), last = all.filter((r) => !r.gone).sort(newest)[0], body = JSON.stringify(thing);
      if (last && JSON.stringify(readSaved(last.text)?.thing) === body) { const where = await fillFolder(w, id, name); return { same: shown(last), folder: where }; }
      let at = Math.floor(Number(now()));
      while (all.some((r) => r.at === at)) at += 1;
      const n = Math.max(0, ...all.map((r) => r.n)) + 1, clean = cleanName(name) || 'No name', text = writeSaved({ kind, id, n, name: clean, at, thing });
      if (text.length > FILE_MOST) throw new Error('This is too big to save as a version.');
      const row = { key: keyOf(id, at), of: of(id), n, name: clean, at, text, file: '' };
      try { await put(row); }
      catch (err) { throw new Error(`This device could not keep a version${err?.name === 'QuotaExceededError' ? ': its storage is full' : ''}.`); }
      return { version: shown(row), folder: await fillFolder(w, id, clean) };
    },
    /** What is in a version, not looked at yet, or null. */
    async open(id, at) { const r = (await rows(id)).find((x) => x.at === at && !x.gone); return r ? readSaved(r.text)?.thing || null : null; },
    /** Every version on this device with what is in it, the newest first: of one thing, or with no id of everything of this kind. Throws when it cannot be read,
     *  so somebody about to delete what a version uses does not take "could not look" for "nothing uses it". */
    async things(id = null) {
      const got = (await run('readonly', (s) => (id === null ? s.getAll() : s.index('of').getAll(of(id))))) || [];
      return got.filter((r) => !r.gone && String(r.of).startsWith(`${kind}/`)).sort(newest).map((r) => ({ ...shown(r), thing: readSaved(r.text)?.thing || null })).filter((r) => r.thing);
    },
    /** Its file, to download: { name, text }, or null. */
    async file(id, at) { const r = (await rows(id)).find((x) => x.at === at && !x.gone); return r ? { name: versionFile(r.name, r.n), text: r.text } : null; },
    /** Take one away, FROM A PRESS: off this device and out of the folder. The number is not used again. */
    async remove(id, at) {
      const was = (await rows(id)).find((r) => r.at === at);
      if (!was) return false;
      try { await put({ ...was, text: '', gone: true }); } catch { return false; }
      const h = handlesNow();
      if (h && was.file) { try { const w = await whereToWrite(h); const dir = w.dir && await placeOf(w.dir, id, ''); await dir?.removeEntry(was.file); } catch { /* not there, or not allowed: it stays gone here */ } }
      return true;
    },
    /** Take away every version of one thing, FROM A PRESS, as `remove` does. How many went. */
    async removeAll(id) { let n = 0; for (const r of await rows(id)) if (!r.gone && await this.remove(id, r.at)) n += 1; return n; },
  };
}

/** Hand a file over. From a press. */
export function handOver(doc, name, text, type = 'application/json') {
  const a = doc.createElement('a'), url = URL.createObjectURL(new Blob([text], { type }));
  a.href = url; a.download = name; a.hidden = true;
  doc.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
