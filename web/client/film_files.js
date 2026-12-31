// film_files.js - THE VIDEOS, PICTURES, AND SOUNDS A PERSON BRINGS TO THE VIDEO MAKER: WHERE EACH ONE IS, ON THEIR OWN DEVICE. NEVER OUR SERVER (row 2.878, beta).
//
// There is no fetch and no upload in here. A film (film.js) holds an id, and this knows which file that is and what it is called.
//
// CHECKED FIRST (register.py --find file, keep, folder). models_kept.js keeps a copy of a person's files in this browser. folder_source.js reads whole folders for panels that play them, and
// user_folders.js knows the Nimrod folder, which is used here. Nothing remembered one file somebody picked.
//
//   *** THE FILE STAYS WHERE IT IS. *** FOR a copy in this browser, as models_kept.js has: it would be there next time, whatever happens to the file. AGAINST, and it won: a few videos would
//   fill a small computer's disk with second copies, and nobody would see why. So this keeps the browser's own way back to the file, and the file is read from there each time.
//
//   What that costs: after a reload the browser may ask whether this page may read it, once. Somebody presses for that (`allow`). A file in the Nimrod folder's Videos needs no such thing once
//   the folder is allowed, and no window to pick it in, so one switch can do it. A browser with no way back (Firefox, Safari) has the file until the page is closed. Then it is picked again:
//   `again` puts a file in the place of one that is gone, when it is the same length.
//
//   await filmFiles.load();                 // names; nothing is opened
//   const { added, notes } = await filmFiles.add([{ file, handle? }]);       // added: film.js files, { of, kind, long, wide, high }
//   filmFiles.name(of)                      // or '' when it is not known here
//   await filmFiles.url(of)                 // something a <video> or an <img> can show, or null. Never asks anything
//   filmFiles.where(of)                     // 'here' | 'ask' (a press is wanted) | 'gone' | 'new' (not looked at yet)
import { keptPlace } from './auth.js';
import { kindOf, svgDataUrl, isSvgFile, IMAGE_EXTS, VIDEO_EXTS, AUDIO_EXTS } from './folder_source.js';
import { kindFolder, listFiles, allowAgain, permissionOf } from './user_folders.js';

const DB = 'nimrod-film-files', STORE = 'files';
const READ_MS = 15000;                // a large file on a slow disk says how long it is within a few seconds. One that has not by then is taken as one that can't be read
const SAME_LONG = 0.25;               // how far apart two lengths can be and still be the same video: programs write them down a little differently
const KIND = { video: 'video', image: 'picture', audio: 'sound' };
export const PICK_TYPES = [{ description: 'Videos, pictures, and sounds', accept: { 'video/*': VIDEO_EXTS.map((e) => `.${e}`), 'image/*': IMAGE_EXTS.map((e) => `.${e}`), 'audio/*': AUDIO_EXTS.map((e) => `.${e}`) } }];

/** What kind of file it is: by its name, as a folder's are, or by what the browser says. Null for one of another kind. Pure. */
export const kindOfFile = (file) => KIND[kindOf(file.name)] || KIND[String(file.type || '').split('/')[0]] || null;

/** How long it is and how big, from the file itself: { long, wide, high }, or null when this browser can't show it. */
export async function lookInto(kind, url, { doc = document, wait = READ_MS } = {}) {
  if (kind === 'picture') {
    const img = doc.createElement('img'); img.src = url;
    try { await img.decode(); } catch { return null; }
    return { long: 0, wide: img.naturalWidth || 0, high: img.naturalHeight || 0 };
  }
  const el = doc.createElement(kind === 'sound' ? 'audio' : 'video'); el.preload = 'metadata'; el.muted = true;
  let timer = 0;
  const got = await new Promise((yes) => {
    const say = () => { if (Number.isFinite(el.duration)) yes({ long: el.duration, wide: el.videoWidth || 0, high: el.videoHeight || 0 }); };
    timer = setTimeout(() => yes(null), wait);
    el.onerror = () => yes(null); el.ondurationchange = say;
    // One made by a browser as it recorded does not say how long it is until somebody has gone to its end.
    el.onloadedmetadata = () => { say(); if (!Number.isFinite(el.duration)) el.currentTime = 1e7; };
    el.src = url;
  });
  clearTimeout(timer); el.onerror = el.ondurationchange = el.onloadedmetadata = null; el.removeAttribute('src'); el.load();
  return got && (kind === 'sound' || got.wide) ? got : null;       // a sound inside a video's file has no picture: it is taken as one that can't be shown
}

export function createFilmFiles({ idb = null, dbName = null, now = () => Date.now(), look = lookInto, folder = () => kindFolder('videos') } = {}) {
  const known = new Map();            // of -> { of, name, size, kind, long, wide, high, handle?, inFolder? }
  const open = new Map();             // of -> { file, url } while this page is open
  const state = new Map();            // of -> where()
  const urls = new Map();             // of -> a promise of its url, so that two who ask at once open it once
  let loading = null;
  function db() {
    const from = idb || (typeof indexedDB !== 'undefined' ? indexedDB : null);
    if (!from) return Promise.reject(new Error('this browser keeps nothing'));
    return new Promise((yes, no) => {
      const r = from.open(dbName || keptPlace(DB), 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'of' }); };
      r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error);
    });
  }
  async function run(mode, ask) {
    const d = await db();
    try { return await new Promise((yes, no) => { const t = d.transaction(STORE, mode), r = ask(t.objectStore(STORE)); t.oncomplete = () => yes(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); }
  }
  const keep = (row) => { known.set(row.of, row); return run('readwrite', (s) => s.put(row)).catch(() => { /* it is here until the page is closed */ }); };
  const forFilm = (r) => ({ of: r.of, kind: r.kind, long: r.long, wide: r.wide, high: r.high });
  const urlOf = async (file) => (isSvgFile(file) ? svgDataUrl(file) : URL.createObjectURL(file));       // a drawing never gets an address of this site's own: folder_source.js says why
  const letGo = (url) => { if (url?.startsWith('blob:')) URL.revokeObjectURL(url); };
  function put(of, file, url) { letGo(open.get(of)?.url); open.set(of, { file, url }); state.set(of, 'here'); urls.set(of, Promise.resolve(url)); }
  const sameFile = (a, b) => a.name === b.name && a.size === b.size;

  /** The file of a row, from wherever it is, with nobody asked anything: { file } or { where }. */
  async function reach(r) {
    if (r.handle) {
      if (await permissionOf(r.handle) !== 'granted') return { where: 'ask' };
      try { return { file: await r.handle.getFile() }; } catch { return { where: 'gone' }; }
    }
    if (!r.inFolder) return { where: 'gone' };
    let f; try { f = await folder(); } catch { f = null; }
    if (!f?.dir) return { where: f && f.source !== 'none' && f.permission === 'prompt' ? 'ask' : 'gone' };
    try { return { file: await (await f.dir.getFileHandle(r.name)).getFile() }; } catch { return { where: 'gone' }; }
  }
  async function opened(of) {
    const r = known.get(of); if (!r) { state.set(of, 'gone'); return null; }
    const got = await reach(r);
    if (!got.file) { state.set(of, got.where); return null; }
    const url = await urlOf(got.file); put(of, got.file, url); return url;
  }
  const api = {
    /** The names of what is known here. Never throws. */
    load() { return loading || (loading = run('readonly', (s) => s.getAll()).then((rows) => { for (const r of rows || []) if (!known.has(r.of)) known.set(r.of, r); }).catch(() => { loading = null; })); },
    list: () => [...known.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })).map((r) => ({ ...forFilm(r), name: r.name })),
    name: (of) => known.get(of)?.name || '',
    where: (of) => state.get(of) || 'new',
    url(of) {
      if (!urls.has(of)) urls.set(of, opened(of).catch((err) => { console.error('film files: open', err); state.set(of, 'gone'); return null; }).then((u) => { if (!u) urls.delete(of); return u; }));
      return urls.get(of);
    },
    /** Files a person chose. The same one again is the one that is known. Never throws: what went wrong is a sentence in `notes`. */
    async add(list) {
      await api.load(); const added = [], notes = [];
      for (const { file, handle = null, inFolder = false } of list) {
        const kind = kindOfFile(file); if (!kind) { notes.push(`${file.name} is not a video, a picture, or a sound.`); continue; }
        const had = [...known.values()].find((r) => sameFile(r, file) && r.kind === kind), url = await urlOf(file);
        if (had) { put(had.of, file, url); if (handle || inFolder) await keep({ ...had, ...(handle ? { handle } : {}), ...(inFolder ? { inFolder } : {}) }); added.push(forFilm(had)); continue; }
        const its = await look(kind, url).catch(() => null);
        if (!its) { letGo(url); notes.push(`This browser can’t show ${file.name}.`); continue; }
        const row = { of: `f-${Math.floor(Number(now())).toString(36)}-${Math.random().toString(36).slice(2, 8)}`, name: file.name, size: file.size, kind, ...its, ...(handle ? { handle } : {}), ...(inFolder ? { inFolder } : {}) };
        put(row.of, file, url); await keep(row); added.push(forFilm(row));
      }
      return { added, notes };
    },
    /** What is in the Nimrod folder's Videos, with nobody asked anything: { files: [{ name, take() }] }, or { why: 'ask' | 'none' }. `take` gives what `add` wants. */
    async inFolder() {
      let f; try { f = await folder(); } catch { f = null; }
      if (!f?.dir) return { why: f && f.source !== 'none' && f.permission === 'prompt' ? 'ask' : 'none' };
      const files = await listFiles(f.dir, [...VIDEO_EXTS, ...IMAGE_EXTS, ...AUDIO_EXTS]).catch(() => []);
      return { files: files.map((x) => ({ name: x.name, take: async () => ({ file: await x.handle.getFile(), inFolder: true }) })) };
    },
    /** Ask the browser for the files again, *** FROM A PRESS ***: it won't put its question up otherwise. How many of them can be read now. */
    async allow(ofs) {
      let n = 0;
      for (const of of ofs) {
        const r = known.get(of); if (!r) continue;
        if (r.handle) await allowAgain(r.handle); else if (r.inFolder) { const f = await folder().catch(() => null); if (f?.holder) await allowAgain(f.holder, f.mode); }
        urls.delete(of); if (await api.url(of)) n += 1;
      }
      return n;
    },
    allowFolder: async () => { const f = await folder().catch(() => null); return !!f?.holder && await allowAgain(f.holder, f.mode) === 'granted'; },
    /** Another file in the place of one that is gone: '' when it is taken, or why not. `was`: what the film says of it, since this device may never have had it. */
    async again(was, { file, handle = null, inFolder = false }) {
      await api.load();
      const kind = kindOfFile(file); if (kind !== was.kind) return `That is not a ${was.kind}.`;
      const url = await urlOf(file), its = await look(kind, url).catch(() => null);
      if (!its) { letGo(url); return `This browser can’t show ${file.name}.`; }
      if (Math.abs(its.long - was.long) > SAME_LONG) { letGo(url); return 'That one is not as long as the one that was here, so it is a different one.'; }
      put(was.of, file, url); await keep({ ...forFilm(was), name: file.name, size: file.size, ...(handle ? { handle } : {}), ...(inFolder ? { inFolder } : {}) }); return '';
    },
    /** It is not remembered here any more. The file itself is left alone. */
    async forget(of) { letGo(open.get(of)?.url); for (const m of [open, state, urls, known]) m.delete(of); try { await run('readwrite', (s) => s.delete(of)); } catch { /* it was not kept */ } },
    /** Every open file let go of: the page is done with them. */
    close() { for (const { url } of open.values()) letGo(url); open.clear(); urls.clear(); state.clear(); },
  };
  return api;
}
