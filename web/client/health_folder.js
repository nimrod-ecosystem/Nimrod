// health_folder.js -- WHERE A PERSON'S HEALTH FILES ARE, CHOSEN ON ITS OWN (2026-12-14, note JR item 1).
//
// By default the health files (brief.md, results.csv, the phone copy) live in the Nimrod folder's Data/Health
// (health_brief_file.js). Mike, 2026-12-14: "There should already be settings to pick folders individually wherever needed.
// The Nimrod folder tree is just a nice prebuilt setup for people that would rather just set it once." So a person may
// point Nimrod at a health folder that already exists somewhere else (a records folder with its own scripts and its own
// backup, which moving would break), and the files are read and written THERE, directly in it.
//
// Argued: FOR moving the records into the tree instead, one place for everything. AGAINST, and it decides it: a records
// folder often has other things pointing at it (scripts, a sync program, another assistant), and a sync program cannot
// move a folder in place; pointing costs nothing and breaks nothing.
//
// The choice is this device's, like every folder handle (a browser cannot send one anywhere): remembered in this
// browser's IndexedDB under its own key, beside the Nimrod folder's. Nothing here reads a file or sends anything.

import { handleStore, ROOT_KEY, ROOT_MODE } from './user_folders.js';

export const HEALTH_FOLDER_KEY = 'folder:health';
/** Read and write: the brief is saved into it. */
export const HEALTH_MODE = 'readwrite';

/** What this device remembers: `{ own, root }`, either may be null. Never prompts, never throws. */
export async function rememberedHealth({ store = handleStore() } = {}) {
  let own = null, root = null;
  try { own = await store.get(HEALTH_FOLDER_KEY); } catch { own = null; }
  try { root = await store.get(ROOT_KEY); } catch { root = null; }
  return { own, root };
}

/** The argument health_brief_file.js takes: the health folder chosen on its own wins, else the Nimrod folder. PURE. */
export function healthArg({ own = null, root = null } = {}) {
  if (own) return { health: own };
  return root || null;
}

/** Which one is in use, in words, for the line on the page. PURE. */
export function healthWhere({ own = null, root = null } = {}) {
  if (own) return { kind: 'own', words: `Health folder: ${own.name || 'chosen on this computer'} (chosen on its own).` };
  if (root) return { kind: 'tree', words: `Health folder: Data/Health in your Nimrod folder (${root.name || 'this computer'}).` };
  return { kind: 'none', words: 'No health folder is chosen on this computer yet.' };
}

/** Choose a health folder (a real prompt: only from a press) and remember it. -> the handle. */
export async function pickHealthFolder({ view = (typeof window !== 'undefined' ? window : null), store = handleStore() } = {}) {
  if (!view?.showDirectoryPicker) throw new Error('This browser cannot open a folder on this computer.');
  const handle = await view.showDirectoryPicker({ id: 'nimrod-health', mode: HEALTH_MODE });
  await store.put(HEALTH_FOLDER_KEY, handle);
  return handle;
}

/** Go back to Data/Health in the Nimrod folder. The folder itself is untouched. */
export async function forgetHealthFolder({ store = handleStore() } = {}) {
  try { await store.del(HEALTH_FOLDER_KEY); } catch { /* nothing remembered */ }
}

/** The mode a remembered handle needs: the health folder's own, or the Nimrod folder's. PURE. */
export const modeFor = (where) => (where?.own ? HEALTH_MODE : ROOT_MODE);
