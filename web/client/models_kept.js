// models_kept.js — WHERE THE MODELS A PERSON BRINGS IN ARE KEPT: in this browser, on this device. NEVER OUR SERVER (row 2.895, step 6).
//
// Mike, 2026-12-29: "that's staying on their device. We're not letting them upload that to the website in any way". There is no fetch and no upload in here.
//
// CHECKED FIRST (register.py --find keep / device / indexeddb): recipes_kept.js and board_sounds.js keep a person's things in this browser's IndexedDB the same way.
// Each has its own form of row. Nothing kept models.
//
// THE FILES ARE KEPT AS THEY CAME, not what was read out of them: a better reader later reads them better, and they can be handed on whole.
//
// WHAT A SAVED PLACE HOLDS IS ONLY 'mine:<id>', and the id says nothing about the model: a place is saved on our server, and a file's name is the person's. So on
// another device the place opens with a plain box there, called "A model kept on another device".
//
//   await myModels.load();                          // names and tags; quick. Nothing is opened before somebody asks
//   const { added, notes } = await myModels.add(files, { most: [4, 2.4, 4] });      // `most`: made smaller to fit in that many metres
//   myModels.list();  myModels.about(id)            // [{ id, name, tags, moves, body, only }], or null. `moves` its movements' names; `body` a person's skeleton; `only` no shape, just movements
//   myModels.movesFor(id)                           // [{ id: '<whose>.<n>', name, from }]: its own, and for a person's body those of every other person's
//   myModels.mover(id, '<whose>.<n>', later)        // model_moves.js moverOf's, when both have been read; else null, and `later()` when they have
//   myModels.look(id, later)                        // { model, parts } when it has been read; else null, and `later()` when it has
//
// THE SAME FILE BROUGHT IN AGAIN is the same model, with the id it had, whatever it is called now: what uses it, or a movement of it, goes on doing so. FOR an id
// worked out from what is in the file: it would be the same on another device too. AGAINST, and it wins: an id goes to our server with a place, and anybody who has
// that file could work out that this person has it. Taken off the device and brought in again, it is new.
//
// NOT YET: a copy in the person's Nimrod folder, as recipes have, so that their other computer has them too.

const BODY = ['hips', 'leftUpperLeg', 'rightUpperLeg'];          // as model_moves.js canMove, which is only loaded when something moves
import { keptPlace } from './auth.js';

const DB = 'nimrod-models', STORE = 'models', MINE = 'mine:';
export const isMine = (of) => of.startsWith(MINE);
export const mineOf = (id) => MINE + id;
export const mineId = (of) => of.slice(MINE.length);

/** What a movement is called. Programs name many of them all alike ("mixamo.com", "Take 001"), and then the file's own name says more. Pure. */
export function moveName(clip, model, n = 0, of = 1) {
  const s = String(clip).replace(/^.*\|/, '').replace(/_+/g, ' ').trim();
  return s && !/^(mixamo\.com|take ?\d*|animation ?\d*|action|scene|movement \d+)$/i.test(s) ? s.slice(0, 60) : of > 1 ? `${model} ${n + 1}` : model;
}
export function createModelsKept({ idb = null, dbName = null, now = () => Date.now(), read = null } = {}) {
  const known = new Map(), open = new Map();           // id -> { id, name, tags, scale }; id -> { look } or { wait: [later] } or { bad }
  /** The kept row of the same files, byte for byte, or null. Sizes are looked at first, so nearly always nothing is read. */
  async function already(files, m) {
    const bytes = async (b) => new Uint8Array(await b.arrayBuffer()), same = async (a, b) => { const [x, y] = [await bytes(a), await bytes(b)]; return x.length === y.length && x.every((v, i) => v === y[i]); };
    const inOrder = (list, main, blob) => [...list].sort((a, b) => (b.name === main) - (a.name === main) || blob(a).size - blob(b).size).map(blob), mine = inOrder(files, m.file, (f) => f);
    for (const r of await run('readonly', (s) => s.getAll()) || []) {
      const theirs = inOrder(r.files, r.file, (f) => f.blob); if (theirs.length !== mine.length || !theirs.every((b, i) => b.size === mine[i].size)) continue;
      let all = true; for (let i = 0; all && i < mine.length; i++) all = await same(theirs[i], mine[i]);
      if (all) return r;
    }
    return null;
  }
  let loading = null, moving = null;
  const movers = new Map();
  function db() {
    const from = idb || (typeof indexedDB !== 'undefined' ? indexedDB : null);
    if (!from) return Promise.reject(new Error('this browser keeps nothing'));
    return new Promise((yes, no) => {
      const r = from.open(dbName || keptPlace(DB), 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'id' }); };
      r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error);
    });
  }
  async function run(mode, ask) {
    const d = await db();
    try { return await new Promise((yes, no) => { const t = d.transaction(STORE, mode), r = ask(t.objectStore(STORE)); t.oncomplete = () => yes(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); }
  }
  const about = (r) => ({ id: r.id, name: r.name, tags: r.tags || {}, scale: r.scale || 1, moves: r.moves || null, longs: r.longs || null, body: r.body === true, only: r.only === true });
  const says = (m) => ({ moves: m.clips.map((c, n) => moveName(c.name, m.name, n, m.clips.length)), longs: m.clips.map((c) => c.long), body: BODY.every((k) => m.people[k] !== undefined), only: m.only === true });
  // The reader is only loaded when there is something to read: most people never bring a model in.
  const reader = async () => read || (read = await import('./model_import.js'));
  const lookOf = (r, model) => { model.scale *= r.scale || 1; return { model, parts: r.partsOf(model) }; };
  const api = {
    /** The names of what is kept here. Never throws: with nowhere to keep things there are none. */
    load() { return loading || (loading = run('readonly', (s) => s.getAll()).then((rows) => { for (const r of rows || []) if (!known.has(r.id)) known.set(r.id, about(r)); return api.list(); }).catch(() => { loading = null; return api.list(); })); },
    list: () => [...known.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
    about: (id) => known.get(id) || null,
    /** The files of one, as they came, to be handed on by a person who asks for that (share_zip.js): { name, scale, files: [{ name, blob }] }, or null. */
    async filesOf(id) { try { const r = await run('readonly', (s) => s.get(id)); return r ? { name: r.name, scale: r.scale || 1, files: r.files.map((f) => ({ name: f.name, blob: f.blob })) } : null; } catch { return null; } },
    /** Read the files a person chose and keep each model in them. Never throws: what went wrong is a sentence in `notes`. */
    // `scale`: how big it was drawn where it came from, in place of `most`.
    async add(files, { most = null, scale = null } = {}) {
      let got; try { got = await reader(); } catch { return { added: [], notes: ['The part that reads models could not be loaded. Try again when you are online.'] }; }
      const { readModels, partsOf, boxOf } = got, all = [...files], { models, notes } = await readModels(all), added = [], alone = new Set(models.map((m) => m.file));
      for (const m of models) {
        const its = all.filter((f) => f.name === m.file || !alone.has(f.name)), had = await already(its, m).catch(() => null);
        if (had) { const is = known.get(had.id) || about(had), now1 = is.moves ? is : { ...is, ...says(m) }; known.set(had.id, now1); if (!open.get(had.id)?.look) open.set(had.id, { look: lookOf({ scale: had.scale, partsOf }, m) }); added.push(now1); continue; }
        const { lo, hi } = m.only ? { lo: [0, 0, 0], hi: [0, 0, 0] } : boxOf(m), k = scale > 0 && scale <= 1 ? scale : most ? Math.min(1, ...most.map((v, a) => (hi[a] > lo[a] ? v / (hi[a] - lo[a]) : 1))) : 1, at = Number(now());
        if (k < 1) notes.push(`${m.name}: it was made smaller, to fit in here.`);
        const row = { id: `m-${Math.floor(at).toString(36)}-${Math.random().toString(36).slice(2, 8)}`, name: m.name, tags: m.tags, scale: k, ...says(m), file: m.file, at,
          files: its.map((f) => ({ name: f.name, blob: f })) };
        try { await run('readwrite', (s) => s.put(row)); } catch (err) { notes.push(`${m.name}: this device could not keep it${err?.name === 'QuotaExceededError' ? ', because its storage is full' : ''}.`); continue; }
        known.set(row.id, about(row)); open.set(row.id, { look: lookOf({ scale: k, partsOf }, m) }); added.push(about(row));
      }
      return { added, notes };
    },
    /** What to draw. It is read from this device the first time, which takes a moment. */
    look(id, later = () => {}) {
      const got = open.get(id);
      if (got) { if (got.wait) got.wait.add(later); return got.look || null; }
      const wait = new Set([later]); open.set(id, { wait });
      (async () => {
        const r = await run('readonly', (s) => s.get(id)); if (!r) throw new Error('it is not on this device');
        const { readModels, partsOf } = await reader(), { models, notes } = await readModels(r.files.map((f) => new File([f.blob], f.name))), m = models.find((x) => x.file === r.file);
        if (!m) throw new Error(notes.join(' '));
        if (open.get(id)?.wait === wait) known.set(id, { ...about(r), ...says(m) });          // one kept before its movements were written down says them now
        if (open.get(id)?.wait === wait) open.set(id, { look: lookOf({ scale: r.scale, partsOf }, m) });
      })().catch(() => { if (open.get(id)?.wait === wait) open.set(id, { bad: true }); }).then(() => { for (const f of wait) f(); });
      return null;
    },
    /** When it has been read, or could not be. */
    opened(id) { api.look(id); const w = open.get(id)?.wait; return w ? new Promise((yes) => { w.add(() => yes()); }) : Promise.resolve(); },
    /** What it could do. One that was kept before movements were written down is opened to find out, and then `later()`. */
    movesFor(id, later = () => {}) {
      const me = known.get(id); if (!me) return [];
      for (const m of known.values()) if (!m.moves && !open.get(m.id)?.bad) api.look(m.id, later);
      const its = (m) => (m.moves || []).map((name, n) => ({ id: `${m.id}.${n}`, name, from: m.id === id ? '' : m.name }));
      return [...its(me), ...(me.body ? api.list().filter((m) => m.body && m.id !== id).flatMap(its) : [])];
    },
    mover(id, what, later = () => {}) {
      const key = `${id}|${what}`, cut = String(what).lastIndexOf('.'), whose = what.slice(0, cut), n = Number(what.slice(cut + 1)), a = api.look(id, later), b = whose === id ? a : api.look(whose, later);
      if (!a || !b) return null;
      if (!moving) { moving = import('./model_moves.js').then((m) => { moving = m; }).catch((err) => { console.error('models: the part that moves them', err); moving = { moverOf: () => null, frontOf: () => 0 }; }).then(later); return null; }          // not asked for again and again: until the page is opened anew they stand still
      if (!moving.moverOf) { moving.then(later); return null; }
      const got = movers.get(key); if (got && got.a === a && got.b === b) return got.go;
      const go = moving.moverOf(a.model, n, b.model); movers.set(key, { a, b, go: go && { ...go, front: moving.frontOf(a.model), parts: (seconds) => read.partsOf(a.model, go.at(seconds)) } });
      return movers.get(key).go;
    },
    /** Off this device, from a press that was asked twice. Places that have it show a plain box. */
    async remove(id) { try { await run('readwrite', (s) => s.delete(id)); } catch { return false; } known.delete(id); open.set(id, { bad: true }); return true; },
  };
  return api;
}
/** The one everything on the site uses. It opens nothing until it is asked. */
export const myModels = createModelsKept();
