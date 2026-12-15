// health_brief_file.js -- THE PATIENT BRIEF IN THE PERSON'S OWN FOLDER (2026-12-02; notes GA and GG, second piece).
//
// The record is a FILE, `Data/Health/brief.md`, inside the person's Nimrod folder (user_folders.js: the folder they chose
// on this computer or Pi). The GA gate's change 1: the file is the master; each device reads it (a Pi gets its own copy the
// way the asset tree does, by a sync program); anything a browser keeps is only a cache. This file reads and writes it
// through the folder handle the browser gave the page, and nothing else: no fetch, no storage, no socket. Health details
// never reach the site's server or this repository.
//
// TWO WRITERS (the gate's change 4): Mike on the PC and a medical Claude writing to the same folder. `saveBriefFile` reads
// the file again just before writing and compares it with what was read (health_brief.js `saveDecision`). If somebody
// changed it meanwhile, the new text goes beside it as `brief.conflict-<time>.md`, never over it, and the caller says so
// as a line on the page (never a modal).
// A SYNCED COPY THAT CLASHED (Syncthing's `.sync-conflict-...`): listed with ours by `readBriefFile`, so a page can say
// "two versions of the brief" instead of leaving one unseen (the GG gate's change 3).

import { BRIEF_PATH, hashText, saveDecision, conflictName, isConflictFile, blankBrief } from './health_brief.js';
import { RESULTS_FILE, RESULTS_HEADER } from './health_results.js';
import { PHONE_FILE } from './health_phone.js';
import { PHONE_PDF } from './health_pdf.js';

const [DATA, HEALTH, FILE] = BRIEF_PATH;

async function dir(parent, name, create) {
  try { return await parent.getDirectoryHandle(name, create ? { create: true } : undefined); } catch { return null; }
}
async function textOf(folder, name) {
  try { const fh = await folder.getFileHandle(name); return await (await fh.getFile()).text(); } catch { return null; }
}
async function writeText(folder, name, text) {
  const fh = await folder.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  try { await w.write(text); } finally { await w.close(); }
}
// (2026-12-14, note JR item 1) THE HEALTH FOLDER MAY BE CHOSEN ON ITS OWN. Every function here takes either the person's
// Nimrod folder (the files live in its Data/Health) or `{ health: <folder> }`, a health folder chosen by itself, where the
// files sit directly (health_folder.js remembers it). Mike: "There should already be settings to pick folders individually
// wherever needed. The Nimrod folder tree is just a nice prebuilt setup."
const usable = (root) => !!(root?.health?.getDirectoryHandle || root?.getDirectoryHandle);
async function healthDir(root, create) {
  if (root?.health?.getDirectoryHandle) return root.health;
  if (!root?.getDirectoryHandle) return null;
  const data = await dir(root, DATA, create);
  return data ? dir(data, HEALTH, create) : null;
}
const NO_FOLDER = 'No Nimrod folder or health folder is chosen on this device.';
const NOT_MADE = 'The Health folder could not be made in your Nimrod folder.';
async function namesIn(folder) {
  const out = [];
  try { for await (const [name, h] of folder.entries()) if (h.kind === 'file') out.push(name); } catch { /* not listable */ }
  return out.sort();
}

/**
 * Read the brief from a Nimrod folder (`root`, a directory handle). Never creates anything.
 * -> { found, text, hash, conflicts: [file names] }. `found` false with text '' when there is no brief yet (or no folder).
 */
export async function readBriefFile(root) {
  const none = { found: false, text: '', hash: hashText(''), conflicts: [] };
  if (!usable(root)) return none;
  const health = await healthDir(root, false);
  if (!health) return none;
  const text = await textOf(health, FILE);
  const conflicts = (await namesIn(health)).filter(isConflictFile);
  if (text == null) return { ...none, conflicts };
  return { found: true, text, hash: hashText(text), conflicts };
}

/**
 * Save the brief. `readHash`: the hash of the text this page read (readBriefFile's `hash`). The folders are made when
 * missing. -> { ok, wrote: 'brief.md' | conflict file name, conflict: bool, reason }. A conflict is ok: the words are kept,
 * beside the file, and nothing was overwritten.
 */
export async function saveBriefFile(root, text, readHash, { now = () => new Date() } = {}) {
  if (!usable(root)) return { ok: false, wrote: '', conflict: false, reason: NO_FOLDER };
  const health = await healthDir(root, true);
  if (!health) return { ok: false, wrote: '', conflict: false, reason: NOT_MADE };
  const disk = await textOf(health, FILE);
  const decision = saveDecision(readHash, disk);
  const name = decision === 'write' ? FILE : conflictName(now());
  try { await writeText(health, name, String(text ?? '')); } catch (err) {
    return { ok: false, wrote: '', conflict: false, reason: `It could not be saved: ${String(err?.message || err)}` };
  }
  return { ok: true, wrote: name, conflict: decision !== 'write', reason: '' };
}

/** The test results beside the brief (health_results.js, `Data/Health/results.csv`). Never creates. -> { found, text }. */
export async function readResultsFile(root) {
  if (!usable(root)) return { found: false, text: '' };
  const health = await healthDir(root, false);
  const text = health ? await textOf(health, RESULTS_FILE) : null;
  return text == null ? { found: false, text: '' } : { found: true, text };
}
/** Start a results file with only its header line, when there is none. Never replaces one. */
export async function startResultsFile(root) {
  if (!usable(root)) return { ok: false, reason: NO_FOLDER };
  if ((await readResultsFile(root)).found) return { ok: true, existed: true };
  const health = await healthDir(root, true);
  if (!health) return { ok: false, reason: NOT_MADE };
  try { await writeText(health, RESULTS_FILE, `${RESULTS_HEADER}\n`); } catch (err) { return { ok: false, reason: String(err?.message || err) }; }
  return { ok: true, existed: false };
}

/** Save the phone copy (health_phone.js) beside the brief, replacing the last one: it is a view, made again each time. */
export async function savePhoneFile(root, html) {
  if (!usable(root)) return { ok: false, reason: NO_FOLDER };
  const health = await healthDir(root, true);
  if (!health) return { ok: false, reason: NOT_MADE };
  try { await writeText(health, PHONE_FILE, String(html ?? '')); } catch (err) { return { ok: false, reason: String(err?.message || err) }; }
  return { ok: true, wrote: PHONE_FILE };
}

/** Save the phone copy as a PDF beside it (health_pdf.js), replacing the last one. `pdf`: ASCII text, one character per byte. */
export async function savePhonePDF(root, pdf) {
  if (!usable(root)) return { ok: false, reason: NO_FOLDER };
  const health = await healthDir(root, true);
  if (!health) return { ok: false, reason: NOT_MADE };
  try { await writeText(health, PHONE_PDF, String(pdf ?? '')); } catch (err) { return { ok: false, reason: String(err?.message || err) }; }
  return { ok: true, wrote: PHONE_PDF };
}

/** Start a brief from blank when the folder has none (health_brief.js `blankBrief`). Never replaces one. -> saveBriefFile's answer. */
export async function startBriefFile(root, opts = {}) {
  const cur = await readBriefFile(root);
  if (cur.found) return { ok: true, wrote: '', conflict: false, reason: 'There is already a brief.', existed: true };
  return { ...(await saveBriefFile(root, blankBrief(opts), hashText(''), opts)), existed: false };
}

// (2026-12-15, note JR item 2) ANY OTHER FILE OF THE HEALTH FOLDER, by name, for what reads a portal download into it
// (health_import.js: results.csv merged, timeline.csv made) and the timeline that reads it back. The same folder, the same
// rule: nothing but the folder. A name is one file in the health folder itself, never a path.
const plainName = (name) => typeof name === 'string' && /^[\w .()-]+$/.test(name) && !name.startsWith('.');
/** -> { found, text }. Never creates. */
export async function readHealthText(root, name) {
  if (!usable(root) || !plainName(name)) return { found: false, text: '' };
  const health = await healthDir(root, false);
  const text = health ? await textOf(health, name) : null;
  return text == null ? { found: false, text: '' } : { found: true, text };
}
/** Write (replace) one file in the health folder, made when missing. -> { ok, reason }. */
export async function writeHealthText(root, name, text) {
  if (!usable(root)) return { ok: false, reason: NO_FOLDER };
  if (!plainName(name)) return { ok: false, reason: 'Not a plain file name.' };
  const health = await healthDir(root, true);
  if (!health) return { ok: false, reason: NOT_MADE };
  try { await writeText(health, name, String(text ?? '')); } catch (err) { return { ok: false, reason: String(err?.message || err) }; }
  return { ok: true, reason: '' };
}
/** The health folder's own handle (for finding a download kept inside it), or null. Never creates. */
export async function healthFolderOf(root) {
  return usable(root) ? healthDir(root, false) : null;
}
