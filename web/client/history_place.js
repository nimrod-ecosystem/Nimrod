// history_place.js — WHERE A PERSON'S HISTORY IS KEPT: this device, their Nimrod folder, or with us (row 2.58).
//
// Mike, 2026-10-07: *"maybe make having us save it as an option if it's not going to take a lot of space or cost us
// anything. It has to be scalable though."* And for game results and the talk board's word log: *"I would lean
// towards at least recommending they keep stuff like this in their own system."* So their own system is the default
// and the recommendation; keeping it with us is something a person turns on.
//
// *** STATE AND HISTORY ARE TWO THINGS. *** State - levels, points, per item how often and when last played - is small
// and bounded by the size of a library, and stays where it was (the person's rows on the server) so it follows a
// person. HISTORY - every play, every answer, every word - grows without end, and goes where the person chooses. This
// file is the history half only.
//
// THE SETTING: one row on the PERSON (`history-place`, `makePersonState`), one place per kind of history:
//   plays   what played (photos, videos, songs)           default: this device                  (row 2.58, ruled)
//   games   game results (right or wrong, how long)       default: each of the person's devices (row 2.768, device_pass.js)
//   words   the talk board's words                        default: this device                  (ruled 2026-10-08)
// (2026-10-08, row 2.58, note BK: Mike's "lean towards at least recommending they keep stuff like this in their own
// system", read by chat and passed on as: the person's own system is the default for game results and the word log,
// the server the opt-in. Until then both defaulted to the site's full log. What the site's log already holds stays
// there and is still read - `route` shows both as one list - so nothing is moved or removed; only new entries change
// place. `log` is still honoured for a person whose row says it, and the page offers it only to them.)
// PER PERSON, NOT PER SCREEN, argued:
//   * FOR per screen: the folder half is physically per device (a folder permission lives in one browser), and a
//     care-room screen and a phone might want different answers.
//   * FOR per person (chosen): the only choice the SERVER has to honour - "with us" or not - is a consent about a
//     person's records, not about a screen; one person with three screens should not find their record kept with us
//     from one of them and not the others. The per-device half is handled where it actually lives: "your Nimrod
//     folder" on a device with no Nimrod folder (or a browser that cannot write one) keeps it on that device and SAYS
//     so on the page, with a button for the other places. Changing this later is a key on the screen's row instead.
//
// THE PLACES, and what each means on a device:
//   device  this device only: the browser's own storage (IndexedDB). A reset, a cleared browser or a re-imaged Pi
//           loses it - the page says so and offers a second place.
//   folder  this device AND the Data folder in the person's Nimrod folder (user_folders.js), written by the page
//           itself through the File System Access API - no helper needed (the answer to chat's question).
//           (agent history, 2026-10-08: or, when the media agent on this computer offers it, by the agent - no
//           browser permission to lapse after a restart. `nimrodFolder` picks; the page's choice is the same one.)
//   us      this device AND the server, opted in, capped per person with the oldest rolled into totals
//           (web/server/storage_line.py rule 4, db.py history_append). Follows the person to another device.
//   log     games and words only: the site's full, append-only event log, as before 2026-10-08.
//
// *** HISTORY TO THE DRIVE: WHAT BUILT UP BEFORE THE FOLDER WAS CONNECTED IS COPIED WHEN IT IS (2026-10-08). ***
// Mike: *"We can have her info save to the drive in her room. That could be an issue bc I'm setting it up at home."*
// A screen set up at home with "your Nimrod folder" chosen, and its folder on a drive that is somewhere else, keeps
// everything on the device meanwhile; when the folder is first reachable - chosen, allowed again, or a drive plugged
// in - the host copies everything this person's records on the device hold that the folder does not have yet:
//   * WHEN: `watch()` looks every `watchMs` (and when the page gets focus back) whether the folder is reachable, and
//     on the change from "not" to "ready" - or to a DIFFERENT folder - copies (`backfill`). So does choosing a place,
//     "Allow it again", and the person's row arriving. Nothing prompts; a look is a permission query, never a request.
//   * WHAT: every record on this device that is this person's (`who`, stamped on the record; or, for a play record
//     from before the stamp, a play on this screen), not only the panels mounted right now - a panel removed or a
//     dashboard not shown since is still copied. Another person's records on a shared browser are not.
//   * ONCE: how far each record has gone is kept PER FOLDER (`sent['folder@<id>']`; the id is a small file the folder
//     carries, FOLDER_ID_FILE). So connecting the same drive again sends nothing twice, and a different folder - the
//     drive in the room after a folder on the screen's own card at home - gets everything the device still holds.
//   * NOT: what the device already let go of. A device keeps the newest `keep` per panel (plays.js 500, routed 1,000)
//     whether or not a folder is waiting; the page says so while one is. Argued in the 2026-10-08 report: growing the
//     device copy while waiting means rewriting a bigger record on every play, on an SD card.
// The device copy is kept in every case: it is what the weighted picker and the progress views read, at once and
// offline. A second place is a copy, filled from the device record's own marker (`sent`), so a closed tab, a lapsed
// folder permission or an hour offline is caught up the next time rather than lost or sent twice.
//
// *** NOTHING HERE PROMPTS ON ITS OWN OR WAITS FOR AN ANSWER. *** (The screen invariant, PRINCIPLES §1.1: no state
// only an input can leave.) A folder whose permission lapsed (Chrome asks again after a restart unless "Allow on
// every visit" was chosen) is skipped silently and the page says so with an "Allow it again" button - a press,
// because the browser only asks from one.
//
// Everything is injected (the person's row, the folder store, fetch, the timers), so the suite runs with no server,
// no picker and no real folder.

import { idbPlayStore, memoryPlayStore, playRecord, devicePlays, isShown, PLAYS_DEFAULTS } from './plays.js';
import { createDevicePass, isPassed, rowId, passWanted, PASS_FIELD } from './device_pass.js';
import { kindFolder, handleStore, permissionOf, allowAgain, subfolder, available as folderApi, ROOT_MODE } from './user_folders.js';
import { authHeaders } from './auth.js';
import { checkFromHere } from './media_sources.js';   // desktop prompt (2026-10-10): look at an agent only without a prompt

export const HISTORY_KEY = 'history-place';          // the person's row (web/server/storage_line.py HISTORY_KEY)
export const HISTORY_DB = 'nimrod-history';          // this browser's own copy of game results and board words
export const HISTORY_FOLDER = 'History';             // inside the Data folder

// The kinds. `stream` is the server's name (storage_line.py HISTORY_STREAMS); `kinds` the event kinds it carries.
export const HISTORY_KINDS = Object.freeze({
  plays: Object.freeze({ stream: 'plays', kinds: Object.freeze(['play']), title: 'What played',
    what: 'which photo, video or song played, and when', def: 'device', places: Object.freeze(['device', 'folder', 'us']) }),
  games: Object.freeze({ stream: 'gameplay', kinds: Object.freeze(['trial', 'round']), title: 'Game results',   // round: row 2.722, word_hands_stats.js
    what: 'each answer in a game: right or wrong, and how long it took; and each finished round’s points and words', def: 'device',
    places: Object.freeze(['device', 'folder', 'us', 'log']) }),
  words: Object.freeze({ stream: 'words', kinds: Object.freeze(['select']), title: 'AAC board words',
    what: 'each word chosen on the AAC board', def: 'device', places: Object.freeze(['device', 'folder', 'us', 'log']) }),
});
export const KIND_IDS = Object.freeze(Object.keys(HISTORY_KINDS));
export const SECOND_PLACES = Object.freeze(['folder', 'us']);
// The small file in Data/History that names the folder, so a device knows what it already copied THERE (header).
export const FOLDER_ID_FILE = 'folder-id.txt';
// How far a record has gone to one folder: `folder@<its id>`. `sent.folder` stays "the newest copied to any folder".
export const folderMarkKey = (id) => `folder@${id}`;
/** How far a record's rows have gone to `place` (a folder: to THAT folder). '' = nothing yet. Pure.
 *  A record copied before folders had ids (312fab8, 2026-10-07) has only `sent.folder`: it is taken for the first
 *  folder seen with an id, and never again once any folder has its own mark. */
export function markFor(sent, place, folderId = null) {
  const s = sent && typeof sent === 'object' ? sent : {};
  if (place !== 'folder' || !folderId) return String(s[place] || '');
  const own = s[folderMarkKey(folderId)];
  if (own != null) return String(own);
  const anyOwn = Object.keys(s).some((k) => k.startsWith('folder@'));
  return anyOwn ? '' : String(s.folder || '');
}

// EVERY NUMBER HERE IS A DEFAULT (Rule 1), argued:
//   fileMax      a history file in the Data folder is rotated at 512 KiB. Appending through the browser copies the
//                file each time (createWritable keeps a swap copy), so a small file keeps each write cheap; a month of
//                heavy use is about 2 MB, so four files a month. Nothing in this file deletes a file in the
//                person's folder - it is theirs, and deleting their record would be the product deciding (fs_sink.js).
//   batch        rows sent to the server at once: the server's own most (storage_line.HISTORY_POST_MAX).
//   rowMax       an entry bigger than the server takes (storage_line.HISTORY_ROW_MAX_BYTES) stays on the device only,
//                rather than stopping every entry after it.
//   restoreMax   how many entries an EMPTY device fills itself with from the second place: the same 500 a panel keeps.
//   syncDelayMs  copies are sent a moment after the last entry, so a run of answers is one write, not twenty.
//   watchMs      how often a screen whose person chose the Nimrod folder looks whether it is reachable now (a drive
//                plugged in, a permission given on another page). A look is a permission query and one folder
//                lookup - no file is read - so 30 s costs nothing a Pi notices, and a drive plugged in is caught
//                within half a minute. Longer only delays the first copy; nothing is lost meanwhile.
export const HISTORY_DEFAULTS = Object.freeze({ fileMax: 512 * 1024, batch: 200, rowMax: 1024, restoreMax: 500,
  syncDelayMs: 1500, keep: 1000, watchMs: 30000 });
// FINISHED ROUNDS HAVE A RECORD OF THEIR OWN on the device (row 2.756), beside the answers of every other game: in one list, an
// evening of trivia pushed last month's rounds off, and "all time" was not. 5,000 is over 600 whole games of Word Hands, about
// 1.5 MB, written once a round. AGAINST more: the whole record is written each time. The Nimrod folder keeps them all.
export const ROUNDS_KEEP = 5000;
export const roundsKey = (recKey) => `${recKey}.rounds`;

export const PLACE_WORDS = Object.freeze({
  device: 'This device only',
  folder: 'This device and your Nimrod folder',
  us: 'This device and with us',
  log: 'With us, every entry, in the site\'s log (as before)',
});

/** (2026-12-26, shown.js) May this row be copied there? What somebody was shown goes to their own folder and not to the site ("something
 *  people would have to store on their own machines"); what Through history showed goes nowhere, since it can say what they believe. PURE. */
export const mayCopy = (place, row) => { const s = row?.data?.source; return !isShown(s) || (place === 'folder' && s !== 'history'); };

const placeOk = (kind, p) => !!HISTORY_KINDS[kind] && HISTORY_KINDS[kind].places.includes(p);

/** The person's row, read: `{ plays, games, words }`, each a place that kind can have (else its default). Pure. */
export function normalizePlaces(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const k of KIND_IDS) out[k] = placeOk(k, r[k]) ? r[k] : HISTORY_KINDS[k].def;
  return out;
}

/**
 * WHERE IT LIVES, IN WORDS - the line the page shows for one kind. Pure.
 *   ctx: { folder: 'ready'|'permission'|'none'|'missing'|'unavailable', withUs: { rows, counted }|null, cap,
 *          waiting: entries on this device not yet in a folder (a number, or absent) }
 */
export function whereWords(kind, place, ctx = {}) {
  const k = HISTORY_KINDS[kind];
  if (!k) return '';
  const cap = Number(ctx.cap) || 10000;
  if (place === 'log') {
    return `Kept with us, every entry, in the site's log - as it was before. It cannot be removed from there yet. `
      + 'You can choose to keep it on this device, in your Nimrod folder, or with us under a limit instead.';
  }
  if (place === 'device') {
    return 'Only on this device, in this browser. A reset, clearing the browser or re-installing would lose it.';
  }
  if (place === 'folder') {
    const f = ctx.folder;
    if (f === 'ready') {
      return 'On this device, and copied to the Data folder in your Nimrod folder.'
        // agent history: say who writes it, because it is why no "Allow it again" is ever needed here.
        + (ctx.via === 'agent' ? ' The Nimrod helper (media agent) on this computer writes it, so this browser needs no permission for it.' : '');
    }
    if (f === 'unavailable') return 'On this device only: this browser cannot write to a folder (Chrome and Edge can). '
      + 'On this device, choose "with us" for a second copy.';
    // NOT CONNECTED YET (2026-10-08, history to the drive): a folder chosen but not reachable here. Everything waits on
    // this device and is copied when it is - including what built up before (history_place.js header).
    const n = Number.isFinite(ctx.waiting) && ctx.waiting > 0 ? ctx.waiting : 0;
    const waiting = n ? ` ${n.toLocaleString('en-US')} ${n === 1 ? 'entry is' : 'entries are'} waiting.` : '';
    const keep = Number(ctx.keep) || (kind === 'plays' ? PLAYS_DEFAULTS.keep : HISTORY_DEFAULTS.keep);
    const pending = 'On this device for now. Will be copied to your '
      + `Nimrod folder when it's connected. Until then this device keeps the newest ${keep.toLocaleString('en-US')} for each panel.`;
    if (f === 'permission') return `${pending}${waiting} First, this device needs permission to use your Nimrod folder again. `
      + 'Press "Allow it again".';
    if (f === 'missing') return `${pending}${waiting} Your Nimrod folder or its Data folder cannot be found here right now. `
      + 'A drive may not be plugged in, or a folder may have moved. Plug it in, or "Set up your Nimrod folder" again.';
    return `${pending}${waiting} This device has no Nimrod folder yet: set one up (This screen, Your own folders).`;
  }
  if (place === 'us') {
    const n = ctx.withUs && Number.isFinite(ctx.withUs.rows) ? ctx.withUs.rows : null;
    return `On this device, and kept with us so it follows this person to another device: the newest ${cap.toLocaleString('en-US')} `
      + 'entries in all. Older ones are counted, not kept.' + (n != null ? ` ${n.toLocaleString('en-US')} kept with us now.` : '');
  }
  return '';
}

/** THE SECOND-PLACE OFFER for a kind kept on one device only: the sentence and the places offered, or null. Pure. */
export function secondPlaceOffer(kind, place, { folder = 'none', canUs = false } = {}) {
  if (place !== 'device' && !(place === 'folder' && folder !== 'ready')) return null;
  const offers = [];
  if (place !== 'folder' && folder !== 'unavailable') offers.push('folder');
  if (canUs) offers.push('us');
  if (!offers.length) return null;
  const ask = offers[0] === 'folder' ? 'Keep a copy in your Nimrod folder?' : 'Keep a copy with us?';
  return { text: `Only on this screen. A reset would lose it. ${ask}`, offers };
}

// ---------------------------------------------------------------------------------------------
// THE DATA FOLDER: JSON lines, one file per kind and panel (or screen) and month, rotated by size.
//   <Nimrod folder>/Data/History/<stream>-<scope>-<YYYY-MM>.jsonl, then ...-<YYYY-MM>.part2.jsonl
// One line per entry: {"at": <ISO>, "kind": "...", "data": {...}} - readable in any text editor, and by a script.
// ---------------------------------------------------------------------------------------------
const safeName = (s) => String(s || 'all').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || 'all';
const monthOf = (iso) => (/^\d{4}-\d{2}/.test(String(iso || '')) ? String(iso).slice(0, 7) : 'undated');
const byteLen = (s) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : s.length);
const HISTORY_README = 'Your history from Nimrod, kept on this computer because you chose your Nimrod '
  + 'folder for it.\nThere is one file for each kind, for each panel or screen, for each device that writes here, for each '
  + 'month: plays-..., gameplay-..., words-...\nCopies from another computer can go in a folder of their own in here; '
  + 'charts read those too.\nEach line is one entry: when it happened ("at"), what '
  + 'kind it is, and its data.\nNothing here goes to '
  + `the Nimrod site. Nimrod does not delete these files.\nThey are yours. If you delete them here, they are gone.\n${FOLDER_ID_FILE} `
  + 'names this folder, so a device knows what it has already copied here.\nDeleting it only means that each device copies everything it still holds here again.\n';
const newFolderId = () => {
  try { if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID(); } catch { /* below */ }
  return `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};
const ID_RE = /^[A-Za-z0-9-]{6,64}$/;

// *** WHICH DEVICE WROTE A FILE (row 2.91, CF 4, 2026-10-16: plays across devices, through a Google Drive folder). ***
// Two devices that show the same dashboard log under the same panel id, so they would write the SAME file name; in a
// folder Google Drive keeps in step on both, that is two writers on one file, and Drive answers it with conflict
// copies. A short random tag per browser (kept in localStorage) goes into the names a screen writes:
// plays-<panel>-<device>-<YYYY-MM>.jsonl. Readers find files by their start (`<stream>-<panel>-`) and month (the end),
// so a tagged name and an older untagged one are read alike. '' (no storage): untagged, as before.
export const DEVICE_TAG_KEY = 'nimrod-history-device';
export function deviceTag(storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try {
    if (!storage) return '';
    let v = storage.getItem(DEVICE_TAG_KEY) || '';
    if (!/^d[a-z0-9]{8}$/.test(v)) {
      v = `d${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`;
      storage.setItem(DEVICE_TAG_KEY, v);
    }
    return v;
  } catch { return ''; }
}

function fileOrder(name) {
  const m = /-(\d{4}-\d{2}|undated)(?:\.part(\d+))?\.jsonl$/.exec(name);
  return m ? [m[1], Number(m[2] || 1)] : ['', 0];
}

/**
 * The Data folder as a place history can be copied to, on this device. Never prompts except `allow()`, which only a
 * press may call. `store` is user_folders.js's remembered handles.
 *   status()                   'ready' | 'permission' | 'missing' | 'none' | 'unavailable'
 *   append(stream, scope, rows)   { ok, why? }
 *   read(stream, scope, limit)    rows ({kind, created_at, data}), oldest first; [] when it cannot be read now
 *   allow()                    ask the browser again, and offer a missing Data folder (A PRESS ONLY); resolves the
 *                              permission, or 'missing' when the folder still cannot be found
 */
export function folderSink({ store = handleStore(), view = (typeof window !== 'undefined' ? window : null),
  fileMax = HISTORY_DEFAULTS.fileMax, device = '' } = {}) {
  const tag = /^[A-Za-z0-9]{1,16}$/.test(String(device || '')) ? String(device) : '';
  async function where() {
    const k = await kindFolder('data', { store });
    if (k.source === 'none') return { state: folderApi(view) ? 'none' : 'unavailable', k };
    const permission = await permissionOf(k.holder, 'readwrite');
    if (permission !== 'granted') return { state: 'permission', k };
    let dir = null;
    if (k.source === 'own') dir = k.holder;
    else dir = await subfolder(k.holder, 'data');
    if (!dir) return { state: 'missing', k };
    return { state: 'ready', k, dir };
  }
  async function historyDir(dir) {
    const h = await dir.getDirectoryHandle(HISTORY_FOLDER, { create: true });
    try { await h.getFileHandle('README.txt'); } catch {
      try {
        const fh = await h.getFileHandle('README.txt', { create: true });
        const w = await fh.createWritable();
        try { await w.write(HISTORY_README); } finally { await w.close(); }
      } catch { /* the history still works without it */ }
    }
    return h;
  }
  async function appendLines(dir, base, text) {
    const bytes = byteLen(text);
    let part = 1;
    let fh = null;
    let size = 0;
    for (; part < 1000; part += 1) {
      const name = part === 1 ? `${base}.jsonl` : `${base}.part${part}.jsonl`;
      fh = await dir.getFileHandle(name, { create: true });
      size = (await fh.getFile()).size;
      if (size === 0 || size + bytes <= fileMax) break;
    }
    const w = await fh.createWritable({ keepExistingData: true });
    try { await w.seek(size); await w.write(text); } finally { await w.close(); }
  }
  return {
    kind: 'folder',
    async status() { try { return (await where()).state; } catch { return 'none'; } },
    /** WHICH FOLDER (history to the drive, 2026-10-08): the id in Data/History/folder-id.txt, made the first time;
     *  null when the folder cannot be reached (or written) right now. Never prompts. */
    async id() {
      let w;
      try { w = await where(); } catch { return null; }
      if (w.state !== 'ready') return null;
      try {
        const h = await historyDir(w.dir);
        try {
          const text = await (await (await h.getFileHandle(FOLDER_ID_FILE)).getFile()).text();
          const got = String(text || '').trim().split(/\s+/)[0];
          if (ID_RE.test(got)) return got;
        } catch { /* not there yet: made below */ }
        const made = newFolderId();
        const fh = await h.getFileHandle(FOLDER_ID_FILE, { create: true });
        const wr = await fh.createWritable();
        try { await wr.write(`${made}\n`); } finally { await wr.close(); }
        return made;
      } catch { return null; }
    },
    async append(stream, scope, rows) {
      let w;
      try { w = await where(); } catch (e) { return { ok: false, why: 'none' }; }
      if (w.state !== 'ready') return { ok: false, why: w.state };
      // `upTo`: the newest entry written, when a write stops part-way (one month's file written, the next refused), so
      // the device's marker moves past what IS in the folder and nothing is written there twice (history to the drive).
      let upTo = null;
      try {
        const h = await historyDir(w.dir);
        const months = new Map();
        for (const r of rows || []) {
          const m = monthOf(r.created_at);
          if (!months.has(m)) months.set(m, { lines: [], last: null });
          const g = months.get(m);
          g.lines.push(JSON.stringify({ at: r.created_at, kind: r.kind, data: r.data }));
          g.last = r.created_at;
        }
        for (const [m, g] of months) {
          await appendLines(h, `${safeName(stream)}-${safeName(scope)}-${tag ? `${tag}-` : ''}${m}`, `${g.lines.join('\n')}\n`);
          upTo = g.last;
        }
        return { ok: true };
      } catch (e) {
        // Almost always a permission that lapsed mid-way: it wants a person, not a retry loop (fs_sink.js `sweep`).
        return { ok: false, why: 'write', error: String((e && e.message) || e), ...(upTo ? { upTo: String(upTo) } : {}) };
      }
    },
    async read(stream, scope, limit = HISTORY_DEFAULTS.restoreMax) {
      let w;
      try { w = await where(); } catch { return []; }
      if (w.state !== 'ready') return [];
      let h;
      try { h = await w.dir.getDirectoryHandle(HISTORY_FOLDER); } catch { return []; }
      const prefix = `${safeName(stream)}-${safeName(scope)}-`;
      const names = [];
      for await (const [name, entry] of h.entries()) {
        if (entry.kind === 'file' && name.startsWith(prefix) && name.endsWith('.jsonl')) names.push(name);
      }
      names.sort((a, b) => { const [ma, pa] = fileOrder(a); const [mb, pb] = fileOrder(b); return ma.localeCompare(mb) || pa - pb; });
      // NEWEST MONTH FIRST, AND STOP ONCE `limit` ROWS ARE IN (2026-10-10, drive status in the Nimrod folder): a file's
      // month is its rows' month, so a whole older month can only hold rows older than every row already read - it
      // would be cut by the slice below anyway. Whole months are read (all their parts), so the answer is the same as
      // reading everything; only the work is less. The drive-status reader asks every few minutes, and a year of its
      // files on a Google Drive folder is not something to read in full each time.
      const months = new Map();
      for (const name of names) {
        const m = fileOrder(name)[0];
        if (!months.has(m)) months.set(m, []);
        months.get(m).push(name);
      }
      const want = Math.max(1, limit);
      const rows = [];
      for (const m of [...months.keys()].reverse()) {
        for (const name of months.get(m)) {
          let text = '';
          try { text = await (await (await h.getFileHandle(name)).getFile()).text(); } catch { continue; }
          for (const line of text.split('\n')) {
            if (!line.trim()) continue;
            try {
              const o = JSON.parse(line);
              if (o && o.kind && o.data && typeof o.data === 'object') rows.push({ kind: o.kind, created_at: o.at, data: o.data });
            } catch { /* a line cut short by a closed tab: skipped, the rest still read */ }
          }
        }
        if (rows.length >= want) break;
      }
      rows.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
      return rows.slice(-want);
    },
    /**
     * EVERY DEVICE'S `stream` FILES (row 2.91, CF 4: "her plays and his together on one chart"): every panel's, from
     * Data/History and from one level of folders inside it (where a copy brought from another computer can be put,
     * one folder per device, so nothing it copies ever lands on a file a screen here is writing). Only months from
     * `since` on are opened; rows before `since` are left out; the newest `limit`, oldest first. [] when unreadable.
     */
    async readAll(stream, { since = null, limit = 20000 } = {}) {
      let w;
      try { w = await where(); } catch { return []; }
      if (w.state !== 'ready') return [];
      let h;
      try { h = await w.dir.getDirectoryHandle(HISTORY_FOLDER); } catch { return []; }
      const prefix = `${safeName(stream)}-`;
      const fromMonth = since ? monthOf(new Date(since).toISOString()) : '';
      const files = [];
      const take = async (dir) => {
        const subs = [];
        for await (const [name, entry] of dir.entries()) {
          if (entry.kind === 'directory') { subs.push(entry); continue; }
          if (entry.kind !== 'file' || !name.startsWith(prefix) || !name.endsWith('.jsonl')) continue;
          const m = fileOrder(name)[0];
          if (fromMonth && m !== 'undated' && m < fromMonth) continue;
          files.push(entry);
        }
        return subs;
      };
      try {
        const subs = await take(h);
        for (const d of subs) { try { await take(d); } catch { /* one unreadable folder: the rest still read */ } }
      } catch { return []; }
      const sinceIso = since ? new Date(since).toISOString() : '';
      const rows = [];
      for (const f of files) {
        let text = '';
        try { text = await (await f.getFile()).text(); } catch { continue; }
        for (const line of text.split('\n')) {
          if (!line.trim()) continue;
          try {
            const o = JSON.parse(line);
            if (!o || !o.kind || !o.data || typeof o.data !== 'object') continue;
            if (sinceIso && String(o.at || '') < sinceIso) continue;
            rows.push({ kind: o.kind, created_at: o.at, data: o.data });
          } catch { /* a line cut short: skipped */ }
        }
      }
      rows.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
      return rows.slice(-Math.max(1, limit));
    },
    async allow() {
      try {
        const k = await kindFolder('data', { store });
        if (!k.holder) return 'none';
        const p = await allowAgain(k.holder, k.source === 'own' ? 'readwrite' : ROOT_MODE);
        if (p !== 'granted' || k.source === 'own') return p;
        // A press: a Nimrod folder with no Data folder is offered one (folder_offer.js).
        await (await import('./folder_offer.js')).offerFolder('data', { store });
        return (await where()).state === 'ready' ? 'granted' : 'missing';
      } catch { return 'denied'; }
    },
  };
}

// ---------------------------------------------------------------------------------------------
// agent history (2026-10-08): THE NIMROD FOLDER WRITTEN BY THE MEDIA AGENT ON THIS COMPUTER.
// The browser folder above needs the browser's folder permission, and Chrome can ask for it again after a restart:
// after a power cut a screen nobody is at would keep its history on the device until someone pressed "Allow it
// again". Mike: "Is there any way we can set auto allow?" Pressing the browser's own button by automation is fragile,
// and a browser policy is a system setting; but the media agent already runs on that computer as a service, so it
// can write the same files itself (web/media_agent/agent.py "AGENT HISTORY": opt-in with --data-dir, append-only,
// never outside that folder, from this computer only). No browser permission is involved.
//
// WHICH AGENT: a media source on THIS computer (base_url http://localhost, 127.0.0.1 or [::1]) whose agent answers
// /history/status with `enabled`. An agent elsewhere on the network is never used for this: its Data folder would not
// be this screen's, and the agent takes history only from its own computer anyway.
//
// EVERY NUMBER HERE IS A DEFAULT (Rule 1), argued:
//   statusMs   how long one answer from the agent is trusted (5 s): a copy of many panels asks once, not per panel;
//              a drive pulled out is noticed within seconds.
//   findMs     how often the list of this screen's media sources is read again to look for an agent (5 min): it
//              changes when somebody adds a source, rarely; the agent already known is asked every statusMs.
//   postRows / postBytes   one POST carries at most 200 entries and 192 KiB - under the agent's 256 KiB cap
//              (agent.py HISTORY_BODY_MAX; test_agent.py fails if this one is not smaller). A single entry bigger
//              than that stays on this device only, rather than stopping every entry after it.
// ---------------------------------------------------------------------------------------------
export const AGENT_HISTORY_DEFAULTS = Object.freeze({ statusMs: 5000, findMs: 300000, postRows: 200, postBytes: 192 * 1024 });
const LOCAL_AGENT = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\/?$/i;
/** Is this media source an agent on this computer? (a browser folder source is not an agent at all) Pure. */
export const isLocalAgent = (s) => !!s && s.kind !== 'folder' && LOCAL_AGENT.test(String(s.base_url || '').trim());
/** The base URLs of the agents on this computer among a screen's media sources, no repeats. Pure. */
export function localAgentBases(sources) {
  const out = [];
  for (const s of sources || []) {
    if (!isLocalAgent(s)) continue;
    const b = String(s.base_url).trim().replace(/\/+$/, '');
    if (!out.includes(b)) out.push(b);
  }
  return out;
}

/**
 * The Data folder, written by the media agent on this computer. The same shape as folderSink:
 *   status()   'ready' | 'missing' (the agent is there, its Data folder is not: a drive not plugged in) |
 *              'write' (it cannot write there) | 'none' (no agent on this computer offers it)
 *   id()       the folder's id (the agent reads or makes History/folder-id.txt); null when not ready
 *   append(stream, scope, rows, { folderId })   { ok, why?, upTo? } - refused ('changed') when the agent's folder is
 *              not `folderId` (a drive swapped since the page looked), so a marker is never kept for the wrong folder
 *   read()     [] - the agent has no read route (agent.py says why); allow()  'unavailable' (nothing to allow)
 *   candidates()   resolves the base URLs to try (kiosk.js: the screen's media sources on this computer)
 */
// (2026-10-10, desktop prompt) `mayAsk(base)`: may this page look at that agent WITHOUT the browser asking the person?
// An account-wide `http://localhost:8770` (the photo program on a Pi) also reaches a dashboard opened on somebody's
// desktop, where looking every few minutes would put Chrome's local-network box up for nothing. So an agent is only
// asked where checkFromHere (media_sources.js) says it can be checked without a prompt: a page served from this
// computer or network, or local-network access already allowed (the kiosk). Elsewhere it counts as no agent here.
export function agentSink({ candidates = async () => [], fetchImpl = (...a) => fetch(...a), now = () => Date.now(),
  mayAsk = async (base) => { try { return (await checkFromHere(base)).check === true; } catch { return false; } },
  ...o } = {}) {
  const opts = { ...AGENT_HISTORY_DEFAULTS, ...o };
  let bases = null;
  let basesAt = -Infinity;
  let cur = { base: null, st: null, at: -Infinity };    // the newest answer, trusted for statusMs
  async function ask(base) {
    try {
      const res = await fetchImpl(`${base}/history/status`, { method: 'GET', cache: 'no-store' });
      if (!res || !res.ok) return null;
      const j = await res.json();
      return j && j.enabled === true ? j : null;
    } catch { return null; }
  }
  async function look({ fresh = false } = {}) {
    const t = now();
    if (!fresh && t - cur.at < opts.statusMs) return cur;
    if (fresh || !bases || t - basesAt >= opts.findMs) {
      try { bases = [...new Set(((await candidates()) || []).map((b) => String(b).replace(/\/+$/, '')))]; } catch { bases = bases || []; }
      const allowed = [];   // desktop prompt: only the agents this page may look at without the browser asking
      for (const b of bases) { let ok = false; try { ok = await mayAsk(b); } catch { ok = false; } if (ok) allowed.push(b); }
      bases = allowed;
      basesAt = t;
    }
    const order = cur.base ? [cur.base, ...bases.filter((b) => b !== cur.base)] : bases;
    for (const b of order) {
      const st = await ask(b);
      if (st) { cur = { base: b, st, at: t }; return cur; }
    }
    cur = { base: null, st: null, at: t };
    return cur;
  }
  const forget = () => { cur = { ...cur, at: -Infinity }; };
  const stateOf = (st) => (!st ? 'none' : st.ready === true && ID_RE.test(String(st.folder_id || '')) ? 'ready'
    : st.why === 'missing' ? 'missing' : 'write');
  async function postOne(base, stream, body) {
    try {
      const res = await fetchImpl(`${base}/history/${encodeURIComponent(stream)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      let json = null;
      try { json = await res.json(); } catch { json = null; }
      return { ok: !!res.ok, status: res.status, json };
    } catch (e) { return { ok: false, status: 0, json: null }; }
  }
  return {
    kind: 'agent',
    async status() { return stateOf((await look()).st); },
    async id() { const c = await look(); return stateOf(c.st) === 'ready' ? String(c.st.folder_id) : null; },
    async append(stream, scope, rows, { folderId = null } = {}) {
      const c = await look();
      if (stateOf(c.st) !== 'ready') return { ok: false, why: stateOf(c.st) };
      const fid = String(c.st.folder_id);
      if (folderId && folderId !== fid) return { ok: false, why: 'changed' };
      // Batches, in order; `upTo` is the newest entry known to be in the folder when one fails part-way.
      let upTo = null;
      let batch = [];
      let bytes = 0;
      const send = async () => {
        if (!batch.length) return null;
        const res = await postOne(c.base, stream, { scope, rows: batch.map((x) => x.row), folder_id: fid });
        if (!res.ok) {
          forget();
          const j = res.json || {};
          return { ok: false, why: res.status === 0 ? 'none' : (j.why || 'write'),
            ...(j.up_to ? { upTo: String(j.up_to) } : upTo ? { upTo } : {}) };
        }
        upTo = String(batch[batch.length - 1].at);
        batch = []; bytes = 0;
        return null;
      };
      for (const r of rows || []) {
        const row = { at: r.created_at, kind: r.kind, data: r.data };
        const n = byteLen(JSON.stringify(row));
        if (n > opts.postBytes) {                      // too big for any post: left on this device only
          const failed = await send(); if (failed) return failed;
          upTo = String(r.created_at);
          continue;
        }
        if (batch.length >= opts.postRows || bytes + n > opts.postBytes) { const failed = await send(); if (failed) return failed; }
        batch.push({ row, at: r.created_at });
        bytes += n + 1;
      }
      const failed = await send();
      return failed || { ok: true };
    },
    async read() { return []; },
    async allow() { return 'unavailable'; },
    forget,
  };
}

/**
 * "YOUR NIMROD FOLDER" ON THIS SCREEN (agent history): the media agent on this computer when it offers history and
 * can write now, else the browser folder - chosen each time, never both for one write. The same shape as folderSink,
 * so the host does not know the difference, plus `via()` ('agent' | 'browser' | null) for the page.
 *   * A write carries the folder id the host counted on (`folderId`); it goes only to the side whose folder that is,
 *     so a marker is never kept for a folder that did not get the rows. (Agent and browser on the SAME folder share
 *     its folder-id.txt, so moving between them sends nothing twice.)
 *   * read() (an empty device filling itself) goes through the browser folder, and only when that is the same folder
 *     the agent writes: the agent has no read route.
 */
export function nimrodFolder({ agent = null, browser = null } = {}) {
  const agentState = async () => { if (!agent) return 'none'; try { return await agent.status(); } catch { return 'none'; } };
  const browserState = async () => { if (!browser) return 'unavailable'; try { return await browser.status(); } catch { return 'none'; } };
  return {
    kind: 'folder',
    agent, browser,
    async via() {
      if (await agentState() === 'ready') return 'agent';
      return (await browserState()) === 'ready' ? 'browser' : null;
    },
    async status() {
      const a = await agentState();
      if (a === 'ready') return 'ready';
      const b = await browserState();
      if (b === 'ready') return 'ready';
      // The agent is set up and its folder is not there: say "cannot be found here" (a drive), not "allow it again".
      if (a === 'missing' || a === 'write') return 'missing';
      return b;
    },
    async id() {
      if (await agentState() === 'ready') return agent.id();
      return browser ? browser.id() : null;
    },
    async append(stream, scope, rows, o = {}) {
      const want = (o && o.folderId) || null;
      if (await agentState() === 'ready') {
        const aid = await agent.id();
        if (!want || want === aid) return agent.append(stream, scope, rows, { folderId: aid });
      }
      if (!browser) return { ok: false, why: 'none' };
      if (want && (await browser.id()) !== want) return { ok: false, why: 'changed' };
      return browser.append(stream, scope, rows);
    },
    async read(stream, scope, limit) {
      if (!browser) return [];
      if (await agentState() === 'ready') {
        if ((await browserState()) !== 'ready' || (await browser.id()) !== (await agent.id())) return [];
      }
      return browser.read(stream, scope, limit);
    },
    // Every device's files (row 2.91): read through the browser's folder, under `read`'s rule for an agent's folder.
    async readAll(stream, o = {}) {
      if (!browser || typeof browser.readAll !== 'function') return [];
      if (await agentState() === 'ready') {
        if ((await browserState()) !== 'ready' || (await browser.id()) !== (await agent.id())) return [];
      }
      return browser.readAll(stream, o);
    },
    async allow() { return browser ? browser.allow() : 'unavailable'; },
  };
}

// ---------------------------------------------------------------------------------------------
// WITH US: the server's history route (web/server/app.py /api/people/{id}/history), opted in on the person's row.
// ---------------------------------------------------------------------------------------------
export function serverSink({ urlFor, user = null, fetchImpl = (...a) => fetch(...a) } = {}) {
  if (typeof urlFor !== 'function') return null;
  async function call(method, url, body) {
    try {
      const res = await fetchImpl(url, {
        method,
        headers: { ...authHeaders(user), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      let json = null;
      try { json = await res.json(); } catch { json = null; }
      return { ok: !!res.ok, status: res.status, json };
    } catch (e) { return { ok: false, status: 0, json: null, error: String((e && e.message) || e) }; }
  }
  const passAt = (pid) => urlFor(pid, '').replace(/\/history$/, '/device-pass');
  return {
    kind: 'us',
    post: (pid, stream, rows) => call('POST', urlFor(pid, stream), { rows }),
    list: (pid, stream, { scope = '', limit = HISTORY_DEFAULTS.restoreMax } = {}) => call('GET',
      `${urlFor(pid, stream)}?limit=${encodeURIComponent(limit)}${scope ? `&scope=${encodeURIComponent(scope)}` : ''}`),
    summary: (pid) => call('GET', urlFor(pid, '')),
    // Between a person's own devices (device_pass.js): carried, not kept. `passURL`: the name the site's push gives it.
    pass: (pid, body) => call('POST', passAt(pid), body),
    passStop: (pid) => call('DELETE', passAt(pid)),
    passURL: passAt,
    remove: (pid, stream = '') => call('DELETE', `${urlFor(pid, '')}${stream ? `?stream=${encodeURIComponent(stream)}` : ''}`),
  };
}

// The device copy of game results and board words (plays keep theirs in plays.js's own `nimrod-plays`).
let deviceStore = null;
export function historyDeviceStore() {
  if (!deviceStore) {
    const idb = typeof indexedDB !== 'undefined' ? indexedDB : null;
    deviceStore = idb ? idbPlayStore({ name: HISTORY_DB, idb }) : memoryPlayStore();
  }
  return deviceStore;
}

/** EVERY RECORD THIS DEVICE KEEPS, for `backfill` (history to the drive): what played (plays.js's own store, kind
 *  'plays') and the routed game results and board words (this file's store, kind read off each record's key). */
export function deviceSweep() {
  return [{ kind: 'plays', store: devicePlays().store }, { kind: null, store: historyDeviceStore() }];
}
/** The kind a routed record's key says (`gameplay:<screen>` -> 'games', `words:<panel>` -> 'words'), or null. Pure. */
export function kindOfKey(key) {
  const s = String(key || '').split(':')[0];
  return KIND_IDS.find((id) => id !== 'plays' && HISTORY_KINDS[id].stream === s) || null;
}

const rowBytes = (data) => byteLen(JSON.stringify(data ?? null));
// What a record is filed under in the folder and with us: its panel or screen, without the `<stream>:` a routed
// record's device key carries (the server takes an id-shaped word, app.py ID_RE).
export const scopeOf = (key) => safeName(String(key || '').includes(':') ? String(key).split(':').slice(1).join('_') : key);

// ---------------------------------------------------------------------------------------------
// THE HOST: one per screen. Reads the person's row, copies device records to the second place, fills an empty
// device, and routes the game-results and board-word streams.
// ---------------------------------------------------------------------------------------------
/**
 *   personId()                  whose history (the screen's person); null until known - everything waits quietly
 *   makePersonState(pid, key)   the person's row (kiosk.js ctx.makePersonState); null: defaults, nothing with us
 *   folder                      nimrodFolder() (agent history), folderSink() or null;  server  serverSink() or null
 *   screenId()                  the screen's id: a play record from before `who` was stamped counts as this person's
 *                               when it has a play on this screen (history to the drive, 2026-10-08)
 *   sweep                       [{ kind|null, store }]: every record on the device, for `backfill` (deviceSweep());
 *                               null: only the records this page has mounted (the suites, before 2026-10-08)
 *   device, push                this browser's code (deviceTag) and the account's push: for passing game results between the
 *                               person's own devices (device_pass.js). '' : this page takes no part
 *   view                        where `watch` hears the page get focus back (window); null: the timer only
 */
export function createHistoryHost({ personId = () => null, makePersonState = null, folder = null, server = null,
  screenId = () => null, sweep = null, view = null, device = '', push = null,
  defaults = HISTORY_DEFAULTS, setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (t) => clearTimeout(t) } = {}) {
  const opts = { ...HISTORY_DEFAULTS, ...(defaults || {}) };
  let row = null;
  let rowPid = null;
  let rowRead = false;               // the person's choices have arrived: nothing is passed on a guess before that
  let offRow = null;
  const subs = new Set();
  const known = new Map();           // `${kind}:${key}` -> { kind, store, key } : every record this screen has seen
  const timers = new Map();
  const chains = new Map();          // one copy at a time per record
  const last = {};                   // kind -> { place, ok, why, sent, at } : the newest copy attempt, for the page
  const notify = () => { for (const f of [...subs]) { try { f(); } catch (e) { console.error('history: subscriber', e); } } };

  function rowNow() {
    let pid = null;
    try { pid = personId() || null; } catch { pid = null; }
    if (!pid || typeof makePersonState !== 'function') return null;
    if (pid !== rowPid) {
      try { offRow?.(); } catch { /* gone */ }
      try { row?.destroy?.(); } catch { /* gone */ }
      rowPid = pid; rowRead = false;
      try { row = makePersonState(pid, HISTORY_KEY) || null; } catch { row = null; }
      if (row) {
        try { offRow = row.subscribe?.(() => { notify(); passSeen(); }) || null; } catch { offRow = null; }
        const mine = row;
        Promise.resolve(row.load?.()).then(() => { if (row === mine) rowRead = true; notify(); backfill(); passSeen(); }).catch(() => {});
        try { offPush?.(); offPush = (pass && push?.subscribe?.(server.passURL(pid), () => pass.run())) || null; } catch { offPush = null; }
        try { row.startPolling?.(); } catch { /* push or nothing */ }
      }
    }
    return row;
  }
  const places = () => { const r = rowNow(); let raw = null; try { raw = r?.get?.(); } catch { raw = null; } return normalizePlaces(raw); };
  const placeOf = (kind) => places()[kind] || HISTORY_KINDS[kind]?.def || 'device';
  const pidNow = () => { try { return personId() || null; } catch { return null; } };
  const canUs = () => !!server && !!rowNow();

  // THE SAME GAME RESULTS ON THEIR OTHER DEVICES (row 2.767, device_pass.js). Beside the place, not one of the places: somebody can
  // keep a copy in their Nimrod folder and pass results to their phone too. On by itself (row 2.768): `passWanted`.
  let offPush = null, passWas = false;
  const arrivals = new Set();          // the routed handles: read again when results came from another device
  const passOn = () => {
    let raw = null;
    try { raw = rowNow()?.get?.(); } catch { raw = null; }
    return rowRead && passWanted(raw);
  };
  const passStores = () => [...new Set([...(sweep || []).filter((s) => !s.kind).map((s) => s.store),
    ...[...known.values()].filter((x) => x.kind === 'games').map((x) => x.store)])];
  /** Every game-result record that is this person's: theirs by name, and ones with no name on them while nobody else has any here
   *  (`everywhere` below says why). */
  async function passMine() {
    const pid = pidNow(), out = [];
    for (const store of passStores()) {
      const all = ((await store.all()) || []).filter((r) => kindOfKey(r.k) === 'games');
      const alone = !all.some((r) => r.who && r.who !== pid);
      for (const rec of all) if (rec.who ? rec.who === pid : alone) out.push({ store, rec });
    }
    return out;
  }
  const pass = server?.pass && device ? createDevicePass({ device, on: passOn, who: pidNow, mine: passMine,
    store: () => passStores()[0] || historyDeviceStore(), post: (body) => server.pass(pidNow(), body),
    keep: (key) => (key.endsWith('.rounds') ? ROUNDS_KEEP : opts.keep), kinds: HISTORY_KINDS.games.kinds,
    rowMax: opts.rowMax, batch: opts.batch, setTimer, clearTimer, changed: notify,
    arrived: () => { for (const f of [...arrivals]) f(); if (placeOf('games') === 'folder') backfill(); } }) : null;
  /** The person's row was read: turned on here, or on another device. */
  function passSeen() { const now = !!pass && passOn(); if (now && !passWas) pass.run(); passWas = now; }
  async function setPass(yes) {
    const r = rowNow();
    if (!r?.set || !pass) throw new Error('This page cannot pass results to another device.');
    passWas = !!yes;                   // `set` tells passSeen at once, before the site has the choice
    r.set({ [PASS_FIELD]: !!yes });
    try { await r.flush?.(); } catch { /* saved later; the site refuses until then */ }
    if (yes) await pass.run(); else await server.passStop(pidNow());
    notify();
  }

  /** From "with us" to passing them between the devices. What only the site has (a device that is gone) is written down here first, so no
   *  old result goes missing. The site keeps its copy until "Remove what is kept with us" is pressed. */
  async function passInstead() {
    const r = rowNow(), pid = pidNow();
    if (!r?.set || !pass || !pid) throw new Error('This page cannot pass results to another device.');
    if (placeOf('games') === 'us') {
      const res = await server.list(pid, HISTORY_KINDS.games.stream, { limit: 1000 });       // the most the site hands over
      if (!res.ok) throw new Error('the site could not be reached. Nothing was changed.');
      const by = new Map();
      for (const x of res.json?.rows || []) {
        const scope = String(x.scope || 'all').replace(/_rounds$/, '');                       // scopeOf wrote the dot as _
        by.set(scope, [...(by.get(scope) || []), { kind: x.kind, at: x.at, data: x.data }]);
      }
      for (const [scope, rows] of by) await pass.write({ from: 'dwithus00', scope, rows });   // no device's code: its own record
    }
    r.set({ games: 'device', [PASS_FIELD]: true });
    try { await r.flush?.(); } catch { /* saved later; the site refuses until then */ }
    for (const f of [...arrivals]) f();
    await pass.run();
    notify();
  }

  async function setPlace(kind, place) {
    if (!placeOk(kind, place)) throw new Error(`no such place for ${kind}: ${place}`);
    const r = rowNow();
    if (!r?.set) throw new Error('This screen does not know whose history it is yet.');
    if (place === 'us' && !server) throw new Error('This page cannot reach the site to keep anything with us.');
    // "No extra copy" while results are passed between the devices is not "this device only" (passWanted): sharing stays as it is.
    r.set({ [kind]: place, ...(kind === 'games' && place === 'device' && passOn() ? { [PASS_FIELD]: true } : {}) });
    // Saved before the first copy is sent: the server reads this row on every write, and refuses until it says "us".
    try { await r.flush?.(); } catch { /* the copy waits and tries again */ }
    notify();
    backfill();
    return place;
  }

  function remember(kind, store, key) { known.set(`${kind}:${key}`, { kind, store, key }); }

  // WHOSE A RECORD IS (history to the drive): stamped on the record (`who`) the first time this host handles it with
  // the person known, so a sweep of the whole device copies this person's records and never another's.
  async function stamp(store, key, rec) {
    const pid = pidNow();
    if (!pid || !rec || rec.who) return;
    try { await store.update(key, (r) => (r.who ? r : { ...r, who: pid })); } catch { /* next time */ }
  }
  function belongs(kind, rec) {
    if (!rec) return false;
    const pid = pidNow();
    if (rec.who) return !!pid && rec.who === pid;
    if (kind !== 'plays') return false;
    let sid = null;
    try { sid = screenId() || null; } catch { sid = null; }
    return !!sid && (rec.rows || []).some((r) => r && r.data && r.data.screen === sid);
  }
  // This person's records on the device: those this page handled, and (with `sweep`) every other one that is theirs.
  async function records(kind = null) {
    const out = new Map();
    for (const x of known.values()) if (!kind || x.kind === kind) out.set(`${x.kind}:${x.key}`, x);
    for (const sw of sweep || []) {
      let all = [];
      try { all = (await sw.store.all()) || []; } catch { all = []; }
      for (const rec of all) {
        const kd = sw.kind || kindOfKey(rec.k);
        if (!kd || (kind && kd !== kind) || out.has(`${kd}:${rec.k}`) || !belongs(kd, rec)) continue;
        out.set(`${kd}:${rec.k}`, { kind: kd, store: sw.store, key: rec.k });
      }
    }
    return [...out.values()];
  }

  async function syncNow(kind, store, key) {
    const k = HISTORY_KINDS[kind];
    const place = placeOf(kind);
    let rec0 = null;
    try { rec0 = await store.get(key); } catch { rec0 = null; }
    await stamp(store, key, rec0);
    if (!k || !SECOND_PLACES.includes(place)) return { place, sent: 0 };
    const pid = pidNow();
    if (place === 'us' && (!server || !pid)) return { place, sent: 0, why: 'no server' };
    if (place === 'folder' && !folder) return { place, sent: 0, why: 'unavailable' };
    // WHICH FOLDER (history to the drive): how far this record went to THIS folder; a folder seen for the first time
    // gets everything the device still holds. A sink without ids (a suite's own) keeps the one `sent.folder` marker.
    let fid = null;
    if (place === 'folder' && typeof folder.id === 'function') {
      fid = await folder.id();
      if (!fid) {
        let st = 'none';
        try { st = await folder.status(); } catch { st = 'none'; }
        last[kind] = { place, ok: false, why: st === 'ready' ? 'write' : st, sent: 0, at: Date.now() };
        notify();
        return { place, sent: 0, why: last[kind].why };
      }
    }
    let rec;
    try { rec = playRecord(key, await store.get(key)); } catch { return { place, sent: 0, why: 'device' }; }
    const mark = markFor(rec.sent, place, fid);
    const todo = rec.rows.filter((r) => r && String(r.created_at || '') > mark && k.kinds.includes(r.kind) && mayCopy(place, r));
    if (!todo.length) {
      // Nothing new for this folder: a record taken over from the old single marker gets its own, so the next folder
      // seen does not mistake that marker for its own.
      if (fid && rec.sent[folderMarkKey(fid)] == null && mark) {
        try { await store.update(key, (r) => ({ ...r, sent: { ...(r.sent || {}), [folderMarkKey(fid)]: mark } })); } catch { /* next time */ }
      }
      return { place, sent: 0 };
    }
    let sent = 0;
    let why = null;
    let upTo = mark;
    if (place === 'folder') {
      // agent history: the folder this marker is for, so a write never lands in another folder (nimrodFolder).
      const res = await folder.append(k.stream, scopeOf(key), todo, { folderId: fid });
      if (res.ok) { sent = todo.length; upTo = String(todo[todo.length - 1].created_at); } else {
        why = res.why || 'write';
        if (res.upTo) { upTo = String(res.upTo); sent = todo.filter((r) => String(r.created_at || '') <= upTo).length; }
      }
    } else {
      for (let i = 0; i < todo.length; i += opts.batch) {
        const chunk = todo.slice(i, i + opts.batch);
        const body = chunk.filter((r) => rowBytes(r.data) <= opts.rowMax)
          .map((r) => ({ kind: r.kind, data: r.data, at: r.created_at, scope: scopeOf(key) }));
        const res = body.length ? await server.post(pid, k.stream, body) : { ok: true, status: 200 };
        if (res.ok) { sent += body.length; upTo = String(chunk[chunk.length - 1].created_at); continue; }
        // Not opted in on the server yet, signed out, offline, the server down: keep the marker, try again later.
        // Any other refusal would refuse these same entries for ever: they stay on this device, and the copy moves on.
        if ([0, 401, 403, 408, 429].includes(res.status) || res.status >= 500) { why = res.status === 403 ? 'not opted in' : 'offline'; break; }
        why = (res.json && res.json.detail) || `refused (${res.status})`;
        upTo = String(chunk[chunk.length - 1].created_at);
      }
    }
    if (upTo !== mark) {
      try {
        await store.update(key, (r) => {
          const s = { ...(r.sent || {}) };
          if (fid) {
            s[folderMarkKey(fid)] = upTo;
            if (String(s.folder || '') < upTo) s.folder = upTo;      // "the newest copied to any folder"
          } else s[place] = upTo;
          return { ...r, sent: s };
        });
      } catch (e) { console.error('history: marker', e); }
    }
    last[kind] = { place, ok: !why, why, sent, at: Date.now() };
    notify();
    return { place, sent, why };
  }

  /** Copy one device record's new entries to the person's second place. `soon`: after a short pause (a run of
   *  answers is one write). Never throws; resolves { place, sent, why? }. */
  function sync(kind, store, key, { soon = false } = {}) {
    if (!HISTORY_KINDS[kind] || !store) return Promise.resolve({ sent: 0 });
    remember(kind, store, key);
    if (kind === 'games') pass?.soon();
    const id = `${kind}:${key}`;
    if (soon) {
      if (timers.has(id)) clearTimer(timers.get(id));
      timers.set(id, setTimer(() => { timers.delete(id); sync(kind, store, key); }, opts.syncDelayMs));
      return Promise.resolve({ sent: 0, queued: true });
    }
    const run = (chains.get(id) || Promise.resolve()).then(() => syncNow(kind, store, key))
      .catch((e) => { console.error('history: copy', e); return { sent: 0, why: 'error' }; });
    chains.set(id, run);
    return run;
  }
  function syncAll() { return Promise.all([...known.values()].map((x) => sync(x.kind, x.store, x.key))); }

  /** COPY EVERYTHING THAT WAITED (history to the drive, 2026-10-08): every record of this person's on the device -
   *  not only the panels mounted now - for each kind whose place is a second place, sent from its own marker, so
   *  nothing goes twice. Resolves [{ place, sent, why? }]. Never throws. */
  async function backfill() {
    try {
      const p = places();
      if (!KIND_IDS.some((k) => SECOND_PLACES.includes(p[k]))) return [];
      for (const x of await records()) if (SECOND_PLACES.includes(p[x.kind])) remember(x.kind, x.store, x.key);
      return await syncAll();
    } catch (e) { console.error('history: backfill', e); return []; }
  }

  /** WATCH FOR THE FOLDER (history to the drive): while any kind's place is the Nimrod folder, look every `watchMs`
   *  (and when the page gets focus back) whether it is reachable; when it becomes so, or becomes a DIFFERENT folder,
   *  copy everything that waited. A look never prompts. Returns { stop, check } (`check` resolves the folder's state). */
  let watching = null;
  function watch({ everyMs = opts.watchMs } = {}) {
    if (watching) return watching;
    let seen = null;
    let seenId = null;
    let timer = null;
    let stopped = false;
    let running = null;
    async function look() {
      const p = places();
      if (!folder || !KIND_IDS.some((k) => p[k] === 'folder')) { seen = null; seenId = null; return 'unused'; }
      let st = 'none';
      try { st = await folder.status(); } catch { st = 'none'; }
      let fid = null;
      if (st === 'ready' && typeof folder.id === 'function') fid = await folder.id();
      const changed = st !== seen;
      if (st === 'ready' && (seen !== 'ready' || fid !== seenId)) await backfill();
      seen = st; seenId = fid;
      if (changed) notify();
      return st;
    }
    const check = () => {
      if (!running) running = look().catch((e) => { console.error('history: watch', e); return 'none'; }).finally(() => { running = null; });
      return running;
    };
    const next = () => {
      if (stopped) return;
      timer = setTimer(() => { timer = null; Promise.resolve(check()).finally(next); }, Math.max(1000, Number(everyMs) || opts.watchMs));
    };
    const onFocus = () => { if (!stopped) { check(); pass?.soon(); } };
    const onVis = () => { if (!stopped && (!view?.document || view.document.visibilityState !== 'hidden')) { check(); pass?.soon(); } };
    try { view?.addEventListener?.('focus', onFocus); view?.document?.addEventListener?.('visibilitychange', onVis); } catch { /* no events here */ }
    check();
    next();
    watching = {
      check,
      stop() {
        stopped = true;
        if (timer != null) { try { clearTimer(timer); } catch { /* gone */ } timer = null; }
        try { view?.removeEventListener?.('focus', onFocus); view?.document?.removeEventListener?.('visibilitychange', onVis); } catch { /* gone */ }
        watching = null;
      },
    };
    return watching;
  }

  /** AN EMPTY DEVICE FILLS ITSELF from the person's second place, once (a new device, a re-imaged Pi). Resolves
   *  true when it filled the record. A folder that cannot be read right now is not "empty": it tries again later. */
  async function restore(kind, store, key, { keep = opts.restoreMax } = {}) {
    const k = HISTORY_KINDS[kind];
    if (!k || !store) return false;
    remember(kind, store, key);
    const place = placeOf(kind);
    if (!SECOND_PLACES.includes(place)) return false;
    let rec;
    try { rec = await store.get(key); } catch { return false; }
    if (rec && ((rec.rows || []).length || rec.restored)) return false;
    let rows = [];
    const limit = Math.min(Number(keep) || opts.restoreMax, opts.restoreMax);
    if (place === 'us') {
      const pid = pidNow();
      if (!server || !pid) return false;
      const res = await server.list(pid, k.stream, { scope: scopeOf(key), limit });
      if (!res.ok) return false;
      rows = ((res.json && res.json.rows) || []).map((r) => ({ kind: r.kind, created_at: r.at, data: r.data }));
    } else if (folder) {
      rows = await folder.read(k.stream, scopeOf(key), limit);
    }
    rows = rows.filter((r) => r && k.kinds.includes(r.kind) && r.data);
    if (!rows.length) return false;
    const newest = String(rows[rows.length - 1].created_at || '');
    // The folder it came from is marked by its own id, so it is not sent back there (history to the drive).
    const fid = place === 'folder' && typeof folder?.id === 'function' ? await folder.id() : null;
    const pid = pidNow();
    let filled = false;
    await store.update(key, (r) => {
      if ((r.rows || []).length) return r;           // something was played here meanwhile: leave it
      filled = true;
      const sent = { ...(r.sent || {}), [place]: newest, ...(fid ? { [folderMarkKey(fid)]: newest } : {}) };
      return { ...r, rows: rows.slice(-limit), restored: true, sent, ...(pid && !r.who ? { who: pid } : {}) };
    });
    return filled;
  }

  /**
   * GAME RESULTS AND BOARD WORDS: an events handle (events.js's shape) that keeps the person's chosen kinds where
   * they chose. Since 2026-10-08 their default is this device: the entries of `kinds` stay on this device (and its
   * second place) and never reach the log; every other kind still goes to `base`. With the place at 'log' (a person
   * whose row says so) every call goes to `base`, exactly as before. `get()` is both together, oldest first, so a
   * reader (progress.js, the records page) sees one list - including what the site's log held before the change.
   */
  function route(kind, base, { key, store = historyDeviceStore(), keep = opts.keep } = {}) {
    const k = HISTORY_KINDS[kind];
    if (!k || !base || !key) return base;
    const recKey = `${k.stream}:${key}`;
    const apart = k.kinds.includes('round');
    const isRound = (r) => apart && r?.kind === 'round';
    let local = [];
    let rounds = [];
    let far = [];                 // this screen's results from the person's other devices (device_pass.js)
    let loaded = false;
    const lsubs = new Set();
    const cap = Math.max(1, Number(keep) | 0);
    const merged = () => {
      const b = (base.get && base.get()) || { events: [], total: 0 };
      if (!local.length && !rounds.length && !far.length) return b;
      const had = new Set(far.length ? [...local, ...rounds].map(rowId) : []);
      const more = far.filter((r) => !had.has(rowId(r)));
      const events = [...(b.events || []), ...local, ...rounds, ...more]
        .sort((x, y) => String(x.created_at || '').localeCompare(String(y.created_at || '')));
      return { ...b, events, total: (b.total || 0) + local.length + rounds.length + more.length };
    };
    async function loadFar() {
      const pid = pidNow();
      if (kind !== 'games' || !pid) return;
      const seen = new Map();
      for (const r of await store.all()) {
        if (r.who !== pid || !isPassed(r.k) || !(r.k.endsWith(`~${key}`) || r.k.endsWith(roundsKey(`~${key}`)))) continue;
        for (const x of r.rows) seen.set(rowId(x), x);
      }
      far = [...seen.values()];
    }
    const onFar = () => { loadFar().then(tell).catch((e) => console.error('history: from another device', e)); };
    const tell = () => { const c = merged(); for (const f of [...lsubs]) { try { f(c); } catch (e) { console.error('history: route subscriber', e); } } };
    /** The rounds' own record; the ones kept among the answers are taken along: from before it had one, and from a page
     *  still open on an older version, which goes on writing them there. */
    async function loadRounds(rec) {
      const rk = roundsKey(recKey);
      const old = ((rec && rec.rows) || []).filter(isRound);
      let mine = await store.get(rk);
      const has = new Set(((mine && mine.rows) || []).map((x) => x.created_at));
      if (old.some((x) => !has.has(x.created_at))) {
        await store.update(rk, (r) => {
          const had = new Set((r.rows || []).map((x) => x.created_at));
          return { ...r, moved: { ...r.moved, rounds: 1 }, sent: { ...(rec.sent || {}), ...(r.sent || {}) }, ...(rec.who && !r.who ? { who: rec.who } : {}),
            rows: [...old.filter((x) => !had.has(x.created_at)), ...(r.rows || [])]
              .sort((x, y) => String(x.created_at).localeCompare(String(y.created_at))).slice(-ROUNDS_KEEP) };
        });
        mine = await store.get(rk);
      }
      if (await restore(kind, store, rk, { keep: ROUNDS_KEEP })) mine = await store.get(rk);
      rounds = (mine && mine.rows) || [];
      sync(kind, store, rk);
    }
    async function loadLocal() {
      try {
        const rec = await store.get(recKey);
        local = rec && Array.isArray(rec.rows) ? rec.rows : [];
        loaded = true;
        if (await restore(kind, store, recKey, { keep: cap })) {
          const again = await store.get(recKey);
          local = again && Array.isArray(again.rows) ? again.rows : local;
        }
        sync(kind, store, recKey);
        if (apart) { await loadRounds(await store.get(recKey)); local = local.filter((r) => !isRound(r)); }
        await loadFar();
        arrivals.add(onFar);
      } catch (e) { console.error('history: load', e); }
    }
    return {
      async load() {
        await Promise.all([Promise.resolve(base.load?.()).catch(() => null), loadLocal()]);
        tell();
        return merged();
      },
      async append(ev, data = {}, meta = null) {
        const place = placeOf(kind);
        if (place === 'log' || !k.kinds.includes(ev)) return base.append(ev, data, meta);
        const row = { kind: ev, created_at: new Date().toISOString(), data };
        const own = isRound(row), to = own ? roundsKey(recKey) : recKey, most = own ? ROUNDS_KEEP : cap;
        if (own) rounds = [...rounds, row].slice(-most); else local = [...local, row].slice(-most);
        tell();
        try {
          const who = pidNow();       // whose it is, for a sweep of the whole device (history to the drive)
          await store.update(to, (r) => ({ ...r, rows: [...(r.rows || []), row].slice(-most), ...(who && !r.who ? { who } : {}) }));
          sync(kind, store, to, { soon: true });
        } catch (e) { console.error('history: save', e); }   // counted for this visit; a store that refuses is not fatal
        return row;
      },
      attest: (...a) => base.attest?.(...a),
      /** This person's entries of one kind, oldest first: from every dashboard and screen on this device (each has a record of its
       *  own, so a game opened on another dashboard had nothing to compare with), and from their other devices, where the second place
       *  they chose holds them. Records marked as theirs, and ones with no name on them (a game played in the Modules page's
       *  "Try" box, or before the page knew who was there) while nobody else has a record on this device: a device may be shared. */
      async everywhere(ev) {
        const mine = merged().events.filter((r) => r.kind === ev);
        let more = [], near = [];
        const pid = pidNow();
        try {
          const own = [recKey, roundsKey(recKey)];
          const all = (await store.all()).filter((r) => String(r.k).startsWith(`${k.stream}:`));
          const alone = !all.some((r) => r.who && r.who !== pid);
          near = all.filter((r) => !own.includes(r.k) && (r.who ? r.who === pid : alone)).flatMap((r) => r.rows);
        } catch (e) { console.error('history: everywhere, here', e); }
        try {
          const place = placeOf(kind);
          if (place === 'us' && server && pid) {
            const res = await server.list(pid, k.stream, { limit: 1000 });
            more = ((res.ok && res.json && res.json.rows) || []).map((r) => ({ kind: r.kind, created_at: r.at, data: r.data }));
          } else if (place === 'folder' && folder?.readAll) more = await folder.readAll(k.stream);
        } catch (e) { console.error('history: everywhere', e); }
        const had = new Set();
        const once = (r) => { const id = `${r.created_at}|${JSON.stringify(r.data)}`; return !had.has(id) && !!had.add(id); };
        return [...mine, ...near, ...more].filter((r) => r && r.kind === ev && r.data && once(r))
          .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
      },
      get: merged,
      subscribe(fn) {
        lsubs.add(fn);
        const off = base.subscribe ? base.subscribe(() => { try { fn(merged()); } catch (e) { console.error(e); } }) : null;
        if (loaded && (local.length || rounds.length || far.length)) { try { fn(merged()); } catch (e) { console.error(e); } }
        return () => { lsubs.delete(fn); try { off?.(); } catch { /* gone */ } };
      },
      startPolling: () => base.startPolling?.(),
      destroy: () => { arrivals.delete(onFar); lsubs.clear(); return base.destroy?.(); },
      routed: kind,
    };
  }

  /** The page's reading: each kind's place, the folder's state on this device, what is kept with us. */
  async function status() {
    const p = places();
    const f = folder ? await folder.status() : 'unavailable';
    let withUs = null;
    let cap = null;
    const pid = pidNow();
    if (server && pid) {              // whatever is chosen now: what was kept with us before stays until it is removed, and the page has the button
      const res = await server.summary(pid);
      if (res.ok && res.json) { withUs = res.json.kept || {}; cap = res.json.cap?.rows || null; }
    }
    // WAITING FOR THE FOLDER (history to the drive): entries on this device not yet in any folder, per kind whose
    // place is the folder and which cannot be copied right now - the number the page's "will be copied" line says.
    const waiting = {};
    if (f !== 'ready') {
      for (const kind of KIND_IDS) {
        if (p[kind] !== 'folder') continue;
        let n = 0;
        for (const x of await records(kind)) {
          let rec = null;
          try { rec = await x.store.get(x.key); } catch { rec = null; }
          if (!rec) continue;
          const mark = String((rec.sent && rec.sent.folder) || '');
          n += (rec.rows || []).filter((r) => r && String(r.created_at || '') > mark && HISTORY_KINDS[kind].kinds.includes(r.kind)).length;
        }
        waiting[kind] = n;
      }
    }
    // agent history: who writes the folder on this screen ('agent' | 'browser' | null), for the page's line.
    let via = null;
    if (f === 'ready' && typeof folder?.via === 'function') { try { via = await folder.via(); } catch { via = null; } }
    return { places: p, folder: f, via, withUs, cap, canUs: canUs(), person: !!pid && !!rowNow(), last: { ...last }, waiting,
      signedIn: !!server,
      // `off`: why there is nothing to turn on, for the page to say (row 2.768: it showed nothing, and Mike looked for the button).
      pass: { can: !!pass && !!pid && !!rowNow() && !['us', 'log'].includes(p.games), on: passOn(),
        off: !server ? 'signed-out' : !pass ? 'browser' : ['us', 'log'].includes(p.games) ? p.games : !rowRead ? 'reading' : '', ...(pass ? pass.state : {}) } };
  }

  async function allowFolder() {
    if (!folder) return 'unavailable';
    const p = await folder.allow();
    if (p === 'granted') backfill();
    notify();
    return p;
  }

  async function removeWithUs(kind = null) {
    const pid = pidNow();
    if (!server || !pid) return { ok: false };
    const res = await server.remove(pid, kind ? HISTORY_KINDS[kind]?.stream || '' : '');
    // Nothing kept with us any more: the next copy, if "with us" is still chosen, starts from what is on the device.
    if (res.ok) {
      for (const x of known.values()) {
        if (kind && x.kind !== kind) continue;
        try { await x.store.update(x.key, (r) => { const s = { ...(r.sent || {}) }; delete s.us; return { ...r, sent: s }; }); } catch { /* next time */ }
      }
    }
    notify();
    return { ok: res.ok, ...(res.json || {}) };
  }

  return {
    places, placeOf, setPlace, setPass, passInstead, passNow: () => pass?.run(), sync, syncAll, backfill, watch, restore, route, status, allowFolder, removeWithUs,
    // hide picture (2026-10-09): the person's Nimrod folder itself, for a record that is not one of the kinds above
    // and always goes there when it can (hidden_pictures.js: which pictures a slideshow leaves out). Never the server.
    folder,
    canUs, subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); },
    destroy() {
      try { watching?.stop(); } catch { /* gone */ }
      pass?.destroy(); arrivals.clear();
      try { offPush?.(); } catch { /* gone */ }
      for (const t of timers.values()) clearTimer(t);
      timers.clear(); subs.clear();
      try { offRow?.(); } catch { /* gone */ }
      try { row?.destroy?.(); } catch { /* gone */ }
    },
  };
}
