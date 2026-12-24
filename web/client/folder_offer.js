// folder_offer.js - "YOUR NIMROD FOLDER HAS NO “X” FOLDER YET. ADD IT?" (rows 2.49 and 2.736). Mike, 2026-12-24: "if someone
// selects, use my Nimrod folder, and that Nimrod folder isn't in the tree where it should be, maybe do like a pop-up and be
// like, hey, do you want us to add that folder there?"
//
// CHECKED FIRST: "Set up your Nimrod folder again" (user_folders_page.js) makes everything missing, but somebody has to know to
// go there; the features each said "missing" in a hint, or opened the browser's folder window instead. This is the one offer.
//
//   1. ONLY AFTER A PRESS THAT ASKED FOR THE FOLDER. A panel reading its folder by itself says so on the panel, as before: a
//      pop-up nobody asked for would cover a screen somebody is using with one switch.
//   2. NOT WHERE THE PRESS ALREADY SAID "SAVE THIS THERE" (a board's sound, a brick model, a to-do, a voice export): those
//      make their own folder, because the press was the yes.
//   3. A FOLDER THAT CANNOT BE REACHED IS NOT A MISSING ONE (a drive that is not plugged in): nothing is offered.
//   4. It only adds. Nothing there is changed (user_folders.js ensureTree).

import { SUBFOLDERS, ROOT_KEY, ROOT_MODE, handleStore, kindFolder, permissionOf, ensureTree, rootThere } from './user_folders.js';

const listWords = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
/** The question. PURE. */
export const offerWords = (names) => (names.length > 1
  ? { title: `Your Nimrod folder has no ${listWords(names.map((n) => `“${n}”`))} folders yet. Add them?`, yes: 'Add them' }
  : { title: `Your Nimrod folder has no “${names[0]}” folder yet. Add it?`, yes: 'Add it' });

/** Which of `kinds` the Nimrod folder does not have: [{ kind, name }]. Never prompts; [] when it cannot be read. */
export async function missingFolders(kinds, { store = handleStore(), names = SUBFOLDERS, inner = '' } = {}) {
  const out = [];
  let root = null;
  try { root = await store.get(ROOT_KEY); } catch { root = null; }
  if (!root || await permissionOf(root, ROOT_MODE) !== 'granted' || !await rootThere(root)) return out;
  for (const kind of kinds) {
    const k = await kindFolder(kind, { store, names });
    if (k.source !== 'root') continue;
    if (k.missing) { out.push({ kind, name: names[kind] || kind }); continue; }
    if (inner && k.dir) { try { await k.dir.getDirectoryHandle(inner); } catch { out.push({ kind, name: `${k.sub}/${inner}` }); } }
  }
  return out;
}

/** Add them, asking nothing: for a press that already named the folder. True when they are all there now. */
export async function addFolders(kinds, { store = handleStore(), names = SUBFOLDERS, inner = '' } = {}) {
  let root = null;
  try { root = await store.get(ROOT_KEY); } catch { root = null; }
  if (!root) return false;
  await ensureTree(root, { names: Object.fromEntries(kinds.map((k) => [k, names[k] || k])) });
  return (await missingFolders(kinds, { store, names, inner })).length === 0 && rootThere(root);
}

let up = null;       // one question on a page at a time
/**
 * From a press: ask about what is missing of `kinds` (one kind or several), and add it on a yes. `inner` a folder inside it.
 * Resolves 'there' (nothing was missing, or nothing can be said now), 'added', 'no' (Not now) or 'failed'.
 */
export async function offerFolder(kinds, { store = handleStore(), names = SUBFOLDERS, inner = '', open = null } = {}) {
  if (up) return up;
  const go = (async () => {
    const gone = await missingFolders([].concat(kinds), { store, names, inner });
    if (!gone.length) return 'there';
    const w = offerWords(gone.map((g) => g.name));
    const ask = open || (await import('./choice_picker.js')).openChoiceDialog;
    const yes = await new Promise((resolve) => {
      ask({ title: w.title, options: [{ value: 'add', label: w.yes, hint: 'Nothing already in your folder is changed.' }],
        cancelLabel: 'Not now', onPick: () => resolve(true), onCancel: () => resolve(false) });
    });
    if (!yes) return 'no';
    return await addFolders(gone.map((g) => g.kind), { store, names, inner }) ? 'added' : 'failed';
  })().catch((err) => { console.error('folder offer', err); return 'failed'; });
  up = go;
  try { return await go; } finally { up = null; }
}
