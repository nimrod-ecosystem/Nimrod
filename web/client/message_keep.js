// message_keep.js - A PERSON'S MESSAGES, KEPT IN THEIR OWN NIMROD FOLDER, so the site does not have to keep them (row 2.736).
//
// Mike, 2026-12-23, yes to "a message leaves the site a day after it's saved in the person's own Nimrod folder". The site's
// half, and what it does once both people have saved a message, is web/server/chats.py ("SOONER, ONCE BOTH HAVE IT").
//
// CHECKED FIRST: nimrod_helper/team_keep.py does this for the team room, from a program on the computer; todo_folder.js writes
// one file in this folder from a page; history_place.js writes what was played there. None of them held a message.
//
// WHERE: <Nimrod folder>/Messages/<whose>/<who with> 2026-12.md, and "Notes on <screen> 2026-12.md" for the notes that were
// on their screens: plain Markdown, a file a month, which any editor opens.
//
//   1. A MESSAGE IS CALLED SAVED ONLY AFTER THE FILE HAS BEEN READ BACK AND THE ENTRY IS IN IT.
//   2. NOTHING WRITTEN IS REWRITTEN. Entries go at the end, so what somebody adds to the file stays.
//   3. IT ASKS FOR NOTHING BY ITSELF. No folder, or one the browser wants a press to allow again: nothing is written, nothing
//      is called saved, and the messages wait on the site. The list of conversations offers the press (chat.js), and a
//      Nimrod folder with no Messages folder is asked about, once pressed (folder_offer.js).
//   4. A phone cannot open a folder, so it has "Save a copy" instead (chat.js): a file, which the site does not count as
//      saved, because nobody can check that it was kept.

import { kindFolder, handleStore, SUBFOLDERS, ROOT_MODE, available, pickRoot, rootThere } from './user_folders.js';
import { offerFolder } from './folder_offer.js';
import { sendToSite } from './site_feed.js';

export const KEEP_KIND = 'messages';
export const KEEP_FOLDER = 'Messages';
const NAMES = Object.freeze({ ...SUBFOLDERS, [KEEP_KIND]: KEEP_FOLDER });
// A bound on one go, not on a person: 5,000 messages at the site's 100 a page. The next go takes the rest.
const PAGES_MAX = 50;
// How long after one go the next may start by itself. The conversation is read again on every change; a minute is soon enough
// for something that has a day.
const REST_MS = 60 * 1000;

const pad = (n) => String(n).padStart(2, '0');
/** "2026-12-23 09:15", this device's clock: the file is for a person to read. */
function stamp(at) {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** A name as part of a file name: what a file name cannot hold taken out. PURE. */
export const fileWord = (name, or = 'Somebody') => String(name ?? '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim()
  .replace(/^\.+|\.+$/g, '').slice(0, 60).trim() || or;

/** An entry's own mark, Obsidian's for linking to one paragraph. The moment is in it as well as the number, so a copy of the
 *  site with its own numbers (a test one) is not mistaken for this one. PURE. */
export const markOf = (kind, m) => `^${kind}-${m.id}-${String(m.at).replace(/\D/g, '').slice(0, 17)}`;
// Words that look like a mark are not one: somebody's own message cannot make another look saved.
const words = (t) => String(t || '').replace(/\^(?=(msg|note)-\d)/g, '^ ');

/** One message as it is kept. PURE. */
export function messageEntry(m) {
  const rec = m.rec ? `Recommended: ${words(m.rec.title || 'a song or video')} ${m.rec.url || ''}`.trim() : '';
  return `**${m.mine ? 'You' : words(m.name) || 'Somebody'}**, ${stamp(m.at)}\n${[rec, words(m.text)].filter(Boolean).join('\n')} ${markOf('msg', m)}\n`;
}
/** One note as it is kept; one with no words was the note being taken down. PURE. */
export function noteEntry(n) {
  return `**${words(n.author) || 'Someone'}**, ${stamp(n.at)}\n${words(n.text) || '(the note was taken down)'} ${markOf('note', n)}\n`;
}
/** A conversation as one file to save ("Save a copy"). PURE. */
export const copyText = (name, rows) => `# Messages with ${words(name) || 'somebody'}\n\n${rows.map((m) => messageEntry({ ...m, name })).join('\n')}`;

/** Can this browser open a folder at all? (Chrome and Edge on a computer.) */
export const canKeep = () => available();
/** This device's Nimrod folder for messages: 'ready' | 'ask' (it wants a press) | 'missing' (no Messages folder in it) |
 *  'error' (it cannot be reached now) | 'none'. Never prompts. */
export async function keepState({ store = handleStore(), find = kindFolder } = {}) {
  let f = null;
  try { f = await find(KEEP_KIND, { store, names: NAMES }); } catch { f = null; }
  if (!f || f.source !== 'root') return { state: 'none', f: null };
  if (f.permission !== 'granted') return { state: 'ask', f };
  if (f.dir) return { state: 'ready', f };
  return { state: await rootThere(f.holder) ? 'missing' : 'error', f };
}
/**
 * From a press on "Save messages in my Nimrod folder": whatever is still needed. No folder on this device: choose one (its
 * Messages folder is made with the rest). The browser wants to be asked again: ask. No Messages folder: offer it. -> the
 * state now, as keepState says it.
 */
export async function allowKeep(o = {}) {
  const store = o.store || handleStore();
  const { state, f } = await keepState(o);
  if (state === 'none') {
    // Closing the browser's folder window is a change of mind, not a failure.
    try { await (o.pick || pickRoot)({ store, names: NAMES }); } catch (err) { if (err?.name !== 'AbortError') throw err; }
  } else if (state === 'ask' && f.holder?.requestPermission) {
    try { await f.holder.requestPermission({ mode: ROOT_MODE }); } catch { /* the state below says it */ }
  }
  if ((await keepState(o)).state === 'missing') await offerFolder(KEEP_KIND, { store, names: NAMES });
  return (await keepState(o)).state;
}

async function textOf(dir, name) {
  try { return await (await (await dir.getFileHandle(name)).getFile()).text(); } catch (err) {
    if (err?.name === 'NotFoundError') return '';
    throw err;
  }
}
/** Add what is not there yet to one file, then read it back. -> the ids that are really in it (rule 1). */
async function addTo(dir, name, title, kind, rows, entry) {
  let had = await textOf(dir, name);
  const add = rows.filter((r) => !had.includes(markOf(kind, r)));
  if (add.length) {
    const fh = await dir.getFileHandle(name, { create: true });
    const size = (await fh.getFile()).size;
    const gap = !had ? `# ${title}\n\n` : had.endsWith('\n\n') ? '' : had.endsWith('\n') ? '\n' : '\n\n';
    const w = await fh.createWritable({ keepExistingData: true });
    try { await w.seek(size); await w.write(`${gap}${add.map(entry).join('\n')}`); } finally { await w.close(); }
    had = await textOf(dir, name);
  }
  const wrote = new Set(add);
  return rows.filter((r) => had.includes(wrote.has(r) ? entry(r) : markOf(kind, r))).map((r) => r.id);
}

/** Write one answer of GET /keep into the folder. -> { messages: [ids], notes: [ids] } that are in it now. */
export async function writeKeep(root, body) {
  const top = await root.getDirectoryHandle(KEEP_FOLDER, { create: true });
  const mine = await top.getDirectoryHandle(fileWord(body.name, 'Me'), { create: true });
  const out = { messages: [], notes: [] };
  const files = new Map();
  const put = (kind, row, who) => {
    const month = stamp(row.at).slice(0, 7);
    const name = `${who} ${month}.md`;
    const key = `${kind} ${name}`;        // somebody called "Notes on Kitchen" shares a file with that screen's notes
    if (!files.has(key)) files.set(key, { kind, name, title: `${who}, ${month}`, rows: [] });
    files.get(key).rows.push(row);
  };
  for (const m of body.messages || []) put('msg', m, fileWord(m.name));
  for (const n of body.notes || []) put('note', n, `Notes on ${fileWord(n.screen, 'a screen')}`);
  for (const f of files.values()) {
    const ids = await addTo(mine, f.name, f.title, f.kind, f.rows, f.kind === 'note' ? noteEntry : messageEntry);
    out[f.kind === 'note' ? 'notes' : 'messages'].push(...ids);
  }
  return out;
}

const going = new Map();      // person id -> { at, run }: one go at a time on this page, however many conversations are open
/**
 * Save what is waiting for this person and tell the site which. Resolves { state, saved }. Quiet: a failure leaves the
 * messages where they are, and the next go tries again.
 */
export async function keepMessages({ personId, user = null, fetchImpl, store, find, now = Date.now(), force = false } = {}) {
  if (!personId) return { state: 'none', saved: 0 };
  const g = going.get(personId) || { at: -Infinity, run: null };
  going.set(personId, g);
  if (g.run) return g.run;
  const o = { ...(store ? { store } : {}), ...(find ? { find } : {}) };
  g.run = (async () => {
    const { state, f } = await keepState(o);
    if (state !== 'ready' || (!force && now - g.at < REST_MS)) return { state, saved: 0 };
    g.at = now;
    const url = `/api/people/${encodeURIComponent(personId)}/keep`;
    const opts = { user, ...(fetchImpl ? { fetchImpl } : {}) };
    const go = async () => {
      let saved = 0;
      for (let i = 0; i < PAGES_MAX; i += 1) {
        const r = await sendToSite('GET', url, undefined, opts);
        if (!r.ok || !(r.body?.messages?.length || r.body?.notes?.length)) break;
        const ids = await writeKeep(f.holder, r.body);
        const n = ids.messages.length + ids.notes.length;
        if (!n) break;
        const told = await sendToSite('POST', url, ids, opts);
        if (!told.ok) break;
        saved += n;
        if (!r.body.more) break;
      }
      return { state, saved };
    };
    // One page of this browser at a time, so two tabs do not add to one file at once. A browser without locks just goes.
    const locks = typeof navigator !== 'undefined' ? navigator.locks : null;
    return locks?.request ? locks.request(`nimrod-messages-${personId}`, go) : go();
  })().catch((err) => { console.error('messages: could not be saved in the Nimrod folder', err); return { state: 'error', saved: 0 }; })
    .finally(() => { g.run = null; });
  return g.run;
}
