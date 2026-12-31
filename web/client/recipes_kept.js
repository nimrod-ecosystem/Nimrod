// recipes_kept.js -- WHERE SOMEBODY'S OWN RECIPES ARE KEPT: this device, and a copy in their Nimrod folder. NEVER OUR SERVER.
//
//   1. ON THIS DEVICE, always: this browser's IndexedDB, as board_sounds.js keeps a card's sound. Any browser, no permission.
//   2. IN THE NIMROD FOLDER, when this device has one: "Recipes" (user_folders.js), one plain text file per recipe, in the form
//      recipe.js reads and writes. Written from the press that saves it. That is what takes a recipe to another device with the same
//      folder, and a file somebody drops in there by hand turns up in the book.
//   3. There is no fetch and no upload in this file.
//
// WHICH ONE WINS: the newer, when the file and this device differ (somebody edited the file, or another device saved it). A recipe
// deleted here is deleted from the folder too, and remembered as gone, so a folder that could not be written to does not bring it
// back. Another device that already has it keeps its own copy: a file that is not there may only be a drive that is not plugged in,
// and losing a recipe is worse than deleting it twice.

import { cleanRecipe, readRecipe, writeRecipe } from './recipe.js';
import { keptPlace } from './auth.js';
import { SUBFOLDERS, handleStore, kindFolder, folderToWrite, listFiles } from './user_folders.js';

export const RECIPE_KIND = 'recipes';
const DB_NAME = 'nimrod-recipes', STORE = 'recipes';
// A text file past this is not one recipe (recipe.js PASTE_MAX is the same size in letters).
const FILE_MAX_BYTES = 400000;

/** What a recipe's file is called: "Banana pancakes-lq3k2a.txt". The stamp keeps two of one name apart. PURE. */
export function recipeFile(title, now = Date.now()) {
  const slug = String(title || '').normalize('NFC').replace(/[^\p{L}\p{N} '-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim() || 'Recipe';
  return `${slug}-${Math.max(0, Math.floor(Number(now) || 0)).toString(36)}.txt`;
}

// *** AN ID SAYS NOTHING ABOUT THE RECIPE ***: the panel's saved row, which is on our server, holds the id of the one last open, and a
// recipe's name is the person's. So the id is only this device's own number for it; the name is in the file.
const newId = (at) => `r-${Math.floor(at).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function createRecipesKept({ idb = null, dbName = null, store = null, folder = true, names = SUBFOLDERS, now = () => Date.now() } = {}) {
  function open() {
    const db = idb || (typeof indexedDB !== 'undefined' ? indexedDB : null);
    if (!db) return Promise.reject(new Error('no storage'));
    return new Promise((resolve, reject) => {
      const req = db.open(dbName || keptPlace(DB_NAME), 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' }); };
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
  const rows = async () => { try { return (await run('readonly', (s) => s.getAll())) || []; } catch { return []; } };
  const put = (row) => run('readwrite', (s) => s.put(row));
  let handles = store;
  const handlesNow = () => {
    if (!folder) return null;
    if (!handles) { try { handles = handleStore(); } catch { handles = null; } }
    return handles;
  };

  return {
    /** This device's recipes, by name. */
    async list() {
      return (await rows()).filter((r) => !r.gone && r.recipe).map((r) => ({ ...cleanRecipe(r.recipe), id: r.id, at: r.at }))
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
    },
    /** Keep one, FROM A PRESS (it may ask to write into the Nimrod folder). { recipe, folder: 'saved' | 'no-folder' | 'not-allowed' |
     * 'failed' }. Throws a sentence only when this device could not keep it. */
    async save(recipe) {
      const at = Number(now());
      const r = cleanRecipe(recipe);
      r.id = recipe.id || newId(at);
      r.at = at;
      const was = (await rows()).find((x) => x.id === r.id);
      const file = was?.file || recipeFile(r.title, at), text = writeRecipe(r);
      try { await put({ id: r.id, file, recipe: r, text, at }); }
      catch (err) { throw new Error(`This device could not keep the recipe${err?.name === 'QuotaExceededError' ? ': its storage is full' : ''}. Copy it before you close this.`); }
      let where = 'no-folder';
      const h = handlesNow();
      if (h) {
        try {
          const w = await folderToWrite(RECIPE_KIND, { store: h, names });
          where = w.why || 'failed';
          if (w.dir) {
            const out = await (await w.dir.getFileHandle(file, { create: true })).createWritable();
            try { await out.write(text); } finally { await out.close(); }
            where = 'saved';
          }
        } catch { where = 'failed'; }
      }
      return { recipe: r, folder: where };
    },
    /** Take one away, from a press: off this device and out of the folder. */
    async remove(id) {
      const was = (await rows()).find((x) => x.id === id);
      if (!was) return { ok: false };
      try { await put({ id, file: was.file, gone: true, at: Number(now()) }); } catch { return { ok: false }; }
      const h = handlesNow();
      if (h) { try { const w = await folderToWrite(RECIPE_KIND, { store: h, names }); await w.dir?.removeEntry(was.file); } catch { /* not there, or not allowed: it stays gone here */ } }
      return { ok: true };
    },
    /** Read the folder's recipes in, without asking anything. { source, read, changed }: `source` 'none' when there is no folder. */
    async readFolder() {
      const h = handlesNow();
      if (!h) return { source: 'none', read: false, changed: 0 };
      let k;
      try { k = await kindFolder(RECIPE_KIND, { store: h, names }); } catch { return { source: 'none', read: false, changed: 0 }; }
      if (!k.dir) return { source: k.source, read: false, changed: 0 };
      const byFile = new Map((await rows()).map((r) => [r.file, r]));
      let changed = 0;
      try {
        for (const { name, handle } of await listFiles(k.dir, ['txt', 'md'])) {
          if (/^readme\./i.test(name)) continue;
          const was = byFile.get(name);
          if (was?.gone) continue;
          try {
            const f = await handle.getFile();
            if (f.size > FILE_MAX_BYTES || (was && f.lastModified <= was.at)) continue;
            const text = await f.text();
            if (was && was.text === text) continue;
            const { recipe } = readRecipe(text);
            if (!recipe) continue;
            const id = was?.id || newId(Number(now()));
            await put({ id, file: name, recipe: { ...recipe, id }, text, at: f.lastModified });
            changed += 1;
          } catch { /* one file that cannot be read does not stop the rest */ }
        }
      } catch { /* a folder that went away while it was read */ }
      return { source: k.source, read: true, changed };
    },
  };
}
