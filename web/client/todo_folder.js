// todo_folder.js - THE TO-DO LIST'S FILE, in the person's Nimrod folder, read and changed through this browser's own access
// to it (row 2.515; the format is todo_md.js).
//
// WHERE: <Nimrod folder>/To-do/<list>.md ("To-do.md" by default; another list is another file, "Shopping.md"). Found the
// way every kind's folder is (user_folders.js kindFolder, as the Lessons module does), so a person who already chose a
// Nimrod folder on this device has nothing to set up. "To-do" is made only when the first task is written, never on read.
//
// WHY THE BROWSER'S ACCESS AND NOT THE MEDIA AGENT, argued: the agent on the computer is APPEND-ONLY by a stated security
// invariant (web/media_agent/agent.py: no route overwrites anything), and a to-do file is rewritten on every tick. Giving
// the agent an overwrite route is a real change to what a program listening on the computer can do, and is Mike's call,
// not a side effect of a to-do list. The browser's folder access is already how this site writes the Nimrod folder
// (history, recordings). AGAINST: Chrome can ask for the permission again after a restart, so a screen nobody is at may
// show "Press to allow the folder again" until somebody presses. That is a message on the panel, not a gate: the rest of
// the screen keeps working.
//
// *** AN EDIT MADE ELSEWHERE IS NEVER OVERWRITTEN. *** Every change re-reads the file and applies the change to what is
// there NOW (todo_md.js's updateTask / addTask find the task by its id), then writes. A tick made in Obsidian a second
// ago is in the text the change is applied to. What is left is the instant between the read and the write; argued as
// small enough for a list one person edits in two places, and the write is one call.

import { kindFolder, handleStore, pickRoot, SUBFOLDERS, ROOT_MODE } from './user_folders.js';

export const TODO_KIND = 'todo';
export const TODO_FOLDER = 'To-do';
export const TODO_DEFAULT_LIST = 'To-do';
// A bound on what is read, not a rule on lists: a to-do file of a megabyte is ten thousand tasks.
export const TODO_FILE_MAX = 1024 * 1024;
const NAMES = Object.freeze({ ...SUBFOLDERS, [TODO_KIND]: TODO_FOLDER });

/** A list's file name: its name with anything a file name cannot hold taken out, then ".md". Empty: the default list. */
export function listFileName(name) {
  const clean = String(name ?? '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  return `${clean || TODO_DEFAULT_LIST}.md`;
}

async function readFile(dir, fileName) {
  try {
    const fh = await dir.getFileHandle(fileName);
    const f = await fh.getFile();
    if (f.size > TODO_FILE_MAX) return { state: 'too-big', text: '' };
    return { state: 'ok', text: await f.text() };
  } catch (err) {
    return err && err.name === 'NotFoundError' ? { state: 'empty', text: '' } : { state: 'error', text: '', error: String(err?.message || err) };
  }
}

/**
 * Read a list. `{ state, text, where }`:
 *   'none'    this device has no Nimrod folder chosen (the "Your own folders" page chooses one)
 *   'ask'     it has one, but the browser wants a press to allow it again (`allow()` below, from a press)
 *   'empty'   allowed, and there is no list yet (the first task makes it)
 *   'ok'      the file's text
 *   'too-big' / 'error'
 */
export async function readList(name, { store = handleStore(), find = kindFolder } = {}) {
  const f = await find(TODO_KIND, { store, names: NAMES });
  const where = f?.name || '';
  if (!f || f.source === 'none') return { state: 'none', text: '', where };
  if (f.permission !== 'granted') return { state: 'ask', text: '', where };
  if (!f.dir) return { state: 'empty', text: '', where };
  return { ...(await readFile(f.dir, listFileName(name))), where };
}

/** From a press: ask the browser to allow the Nimrod folder again (read and write). True when it is allowed now. */
export async function allow({ store = handleStore(), find = kindFolder } = {}) {
  const f = await find(TODO_KIND, { store, names: NAMES });
  if (!f?.holder?.requestPermission) return false;
  try { return (await f.holder.requestPermission({ mode: ROOT_MODE })) === 'granted'; } catch { return false; }
}

/** From a press: choose the Nimrod folder here, instead of sending somebody to a settings page to find it. True when one was chosen. */
export async function choose({ store = null, view } = {}) {
  try { return !!(await pickRoot({ store, ...(view ? { view } : {}) })).handle; } catch { return false; }      // closed without choosing
}

/**
 * THE SAME LIST FROM THE NIMROD HELPER, for a browser that has not been shown the folder (2026-12-31). Mike: "I shouldn't have to
 * enter the same thing twice." A folder chosen in one browser is unknown to another, and a page cannot pass it on; the helper on this
 * computer has the folder's path already. READ ONLY, and it goes from this computer to this page and nowhere else.
 * ONLY FOR SOMEBODY SIGNED IN TO THE HELPER'S OWN ACCOUNT: the page gets a pass from the site, and the helper has the site check it.
 * `{ state: 'ok' | 'empty' | 'too-big', text }`, or null when no helper here will say (none is running, it is an older one, it has no
 * folder, or it belongs to another account).
 */
export async function readFromHelper(name, { user = null, fetchImpl = (...a) => fetch(...a) } = {}) {
  try {
    const [{ helperTodoUrl, HELPER_LIST_MS }, { sendToSite }] = await Promise.all([import('./nimrod_helper.js'), import('./site_feed.js')]);
    const got = await sendToSite('POST', '/api/helper/list-pass', undefined, { user, fetchImpl });
    if (!got.ok || !got.body?.pass) return null;
    const r = await fetchImpl(helperTodoUrl(name), { signal: AbortSignal.timeout(HELPER_LIST_MS), cache: 'no-store', credentials: 'omit', headers: { 'X-Nimrod-Pass': got.body.pass } });
    const b = r.ok ? await r.json() : null;
    return b && ['ok', 'empty', 'too-big'].includes(b.state) ? { state: b.state, text: String(b.text || '') } : null;
  } catch { return null; }
}

/**
 * Change a list: `op(text)` returns `{ text, ... }` (todo_md.js addTask / updateTask) or null for "nothing to change".
 * Re-reads first, applies `op` to what is there now, writes. Returns `{ ok, state, result }`.
 */
export async function changeList(name, op, { store = handleStore(), find = kindFolder } = {}) {
  return changeAt([], listFileName(name), op, { store, find });
}

// ---- a routine's record (routine.js): <To-do folder>/<sub>/<file>, the same re-read-then-write ----

/** A folder name inside the To-do folder: one level, nothing a folder name cannot hold. Empty: "Records". */
export function recordsFolderName(name) {
  const clean = String(name ?? '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  return clean || 'Records';
}

/** Read a routine's record: `{ state, text }`, the states readList gives ('empty' when there is none yet). */
export async function readRecord(sub, fileName, { store = handleStore(), find = kindFolder } = {}) {
  const f = await find(TODO_KIND, { store, names: NAMES });
  if (!f || f.source === 'none') return { state: 'none', text: '' };
  if (f.permission !== 'granted') return { state: 'ask', text: '' };
  if (!f.dir) return { state: 'empty', text: '' };
  let dir;
  try { dir = await f.dir.getDirectoryHandle(recordsFolderName(sub)); } catch (err) {
    return err && err.name === 'NotFoundError' ? { state: 'empty', text: '' } : { state: 'error', text: '' };
  }
  return readFile(dir, fileName);
}

/** Change a routine's record (`op(text)` as changeList's). The records folder is made on the first write. */
export async function changeRecord(sub, fileName, op, { store = handleStore(), find = kindFolder } = {}) {
  return changeAt([recordsFolderName(sub)], fileName, op, { store, find });
}

async function changeAt(subs, fileName, op, { store, find }) {
  const f = await find(TODO_KIND, { store, names: NAMES });
  if (!f || f.source === 'none') return { ok: false, state: 'none' };
  if (f.permission !== 'granted') return { ok: false, state: 'ask' };
  let dir = f.dir;
  if (!dir) {
    // The root is allowed but has no To-do folder yet: made now, on the first write (only for the root; never elsewhere).
    if (f.source !== 'root' || !f.holder?.getDirectoryHandle) return { ok: false, state: 'error' };
    try { dir = await f.holder.getDirectoryHandle(TODO_FOLDER, { create: true }); } catch { return { ok: false, state: 'error' }; }
  }
  for (const sub of subs) {
    try { dir = await dir.getDirectoryHandle(sub, { create: true }); } catch { return { ok: false, state: 'error' }; }
  }
  const now = await readFile(dir, fileName);
  if (now.state !== 'ok' && now.state !== 'empty') return { ok: false, state: now.state };
  let result = null;
  try { result = op(now.text); } catch { result = null; }
  if (!result || typeof result.text !== 'string') return { ok: false, state: 'unchanged' };
  if (result.text === now.text) return { ok: true, state: 'ok', result };
  try {
    const fh = await dir.getFileHandle(fileName, { create: true });
    const w = await fh.createWritable();
    await w.write(result.text);
    await w.close();
  } catch (err) {
    return { ok: false, state: 'error', error: String(err?.message || err) };
  }
  return { ok: true, state: 'ok', result };
}
