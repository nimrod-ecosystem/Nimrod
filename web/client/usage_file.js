// usage_file.js -- THE CLAUDE PLAN'S NUMBER, FROM A FILE: <Nimrod folder>/Data/Claude usage.csv (2026-12-24, row 2.725).
//
// Mike, 2026-12-24: "set up the weekly usage panel". A scheduled task in the Claude desktop app reads the figure the app itself shows and adds a line
// here; the What's left panel reads the newest. A FILE because nothing then signs in anywhere or holds a key, and the site is sent nothing by the task.
// A CSV because the Data folder is where tables go, one line a week. Only read here: the task is the one that writes.
//
//   read_at,used_percent,resets_at
//   2026-12-24T18:00:00-05:00,13,2026-12-26T08:00:00-05:00
//
// AGAINST a file: a phone has no Nimrod folder. The panel keeps the number it read with its own settings, so the same panel elsewhere shows it too, once
// a browser on the computer has had it open.

import { kindFolder, handleStore, ROOT_MODE } from './user_folders.js';

export const USAGE_FILE = 'Claude usage.csv';
const KIND = 'data';
const NAMES = Object.freeze({ [KIND]: 'Data' });
const MAX = 256 * 1024;      // a line a week is about 3 KB a year; a file far past that is not this one

/** The newest good line: { at, used, resets } (times in milliseconds), or null. PURE. */
export function newestUsage(text) {
  let best = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    const [a, u, r] = line.split(',').map((x) => x.trim());
    const at = Date.parse(a), used = u ? Number(u) : NaN, resets = Date.parse(r);
    if (!Number.isFinite(at) || !(used >= 0 && used <= 100) || !(resets > at)) continue;
    if (!best || at >= best.at) best = { at, used, resets };
  }
  return best;
}

/** { state, usage }: 'none' no folder here, 'ask' the browser wants a press first, 'empty' no file yet, 'ok', 'error'. Never prompts. */
export async function readUsage({ store = handleStore(), find = kindFolder } = {}) {
  try {
    const f = await find(KIND, { store, names: NAMES });
    if (!f || f.source === 'none') return { state: 'none', usage: null };
    if (f.permission !== 'granted') return { state: 'ask', usage: null };
    if (!f.dir) return { state: 'empty', usage: null };
    const file = await (await f.dir.getFileHandle(USAGE_FILE)).getFile();
    if (file.size > MAX) return { state: 'error', usage: null };
    const usage = newestUsage(await file.text());
    return { state: usage ? 'ok' : 'empty', usage };
  } catch (err) { return { state: err?.name === 'NotFoundError' ? 'empty' : 'error', usage: null }; }
}

/** From a press: ask the browser to allow the Nimrod folder again. True when it is allowed now. */
export async function allowUsage({ store = handleStore(), find = kindFolder } = {}) {
  try {
    const f = await find(KIND, { store, names: NAMES });
    return !!f?.holder?.requestPermission && (await f.holder.requestPermission({ mode: ROOT_MODE })) === 'granted';
  } catch { return false; }
}
