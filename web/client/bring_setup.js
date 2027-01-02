// bring_setup.js -- A SETUP MADE BEFORE SIGNING IN, INTO THE ACCOUNT (2026-12-27).
//
// "Sign in to keep it" was on the page and nothing kept it: local_store.js's setup stayed in the browser, and the account
// opened on a new starter dashboard. (`clearLocalData` there said "the keep this path later"; this is that path.)
//
//   AN ACCOUNT WITH NO DASHBOARDS: the setup is brought in before a starter is made. Nobody is asked; there is nothing to
//     choose between. A person's setting the account does have wins.
//   AN ACCOUNT WITH DASHBOARDS: asked only about dashboards somebody MADE here (`madeHere`), and until somebody answers nothing
//     is moved and the page works as it did. The account's own is the first choice and what no answer means. "Add" puts this
//     device's dashboards beside the account's. The account's switch and voice settings change only for "use this device's".
//     No dashboard of the account's is removed here.
//     (2026-12-27: it asked about a "My screen" nobody had set up. "Try as a guest" in the side menu, pressed while signed in, or
//     opening the starter signed out, makes one, and Photos saves its own choice of sample pictures there, which counted as a
//     change. AGAINST the narrower rule: a changed clock face, points earned, or switch settings alone,
//     made signed out by somebody whose account has dashboards, are not offered. They stay on the device.)
//   THE COPY IN THE BROWSER STAYS, and is remembered as brought, so it is not brought twice, or into the next person's
//     account on a shared computer. (AGAINST: signed out again, this browser still shows the old copy, and a change made
//     there to a dashboard already brought does not follow. A dashboard made there later is offered.)
//
// WHAT GOES: the dashboards, their modules and settings, each person's settings, and the points, lessons, unlocks and
// contests (BRING_STREAMS). WHAT DOES NOT: what played and game results. The site does not keep those unless somebody chose
// it (storage_line.py), so they stay on this device and are filed under the new dashboards there (`carryResults`).
//   POINTS arrive added up, one entry a kind: the account's log dates an entry when it arrives, so a year of points would
//   otherwise be hundreds of entries all dated today. The total is right. "Points today" is too high on the day of the move.
//
// IF IT STOPS HALF WAY (offline, the account full, the tab closed), what was made so far is taken back out and it is tried
// again on the next visit. `moving` in the browser's record names exactly what was made; nothing else is touched.

import { exportLocalSetup, STARTER_SCHEDULE, personScope } from './local_store.js';
import { STARTER_MODULES } from './modules_catalog.js';
import { STARTER_SCREEN_NAME } from './profile.js';
import { POINTS_STREAM, POINTS_KIND } from './points.js';
import { LESSONS_STREAM } from './lessons.js';
import { UNLOCKS_STREAM } from './unlocks.js';
import { CONTESTS_STREAM } from './contests.js';
import { idbPlayStore, PLAYS_DB } from './plays.js';
import { HISTORY_DB } from './history_place.js';
import { TRIAL_KEY } from './try_new.js';
import { PREBUILT_DASHBOARDS, PREBUILT_KEY, PREBUILT_REFS_KEY, prebuiltRecord, recordSettings, layoutFor } from './dashboards.js';
import { authHeaders } from './auth.js';

export const BRING_KEY = 'nimrod:bring-setup';   // localStorage: { moved: [dashboard ids], kept: { user: [ids] }, moving }
export const BRING_STREAMS = Object.freeze([POINTS_STREAM, LESSONS_STREAM, UNLOCKS_STREAM, CONTESTS_STREAM]);
// How long one request may take before the move counts as stopped: the page is waiting on it. A default, not measured.
export const BRING_WAIT_MS = 20000;
const POINT_FIELDS = ['type', 'source', 'currency', 'from', 'to', 'rate', 'mult', 'subject'];   // db.py ROLLUP_FIELDS
const TAGS_EACH = 200;            // tags on one added-up entry: under the server's 16 KB an entry (storage_line.py)

const has = (o) => !!o && typeof o === 'object' && Object.keys(o).length > 0;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- what this browser has (pure) ----------

/** The starter dashboard exactly as it was made for them (local_store.js `seedStarterScreen`): nobody's setup. */
export function untouchedStarter(profile, state) {
  if (!profile || profile.name !== STARTER_SCREEN_NAME) return false;
  const mods = profile.modules || [];
  if (!same(mods.map((m) => m.type), [...STARTER_MODULES])) return false;
  const slots = mods.map((m) => m.id);
  // (A module only tried is kept under `<type>-try`, module_try.js: not one of this dashboard's own.)
  return state.filter((r) => r.scope === profile.id && has(r.data) && !r.key.endsWith('-try')).every((r) => {
    if (r.key === 'settings') return same(r.data, { kiosk: { layout: { preset: 'quad', slots } } });
    return mods.find((m) => m.id === r.key)?.type === 'youtube' && same(r.data, { schedule: STARTER_SCHEDULE });
  });
}

/**
 * Did somebody MAKE this dashboard, or change what is on it, where it sits, its name or its theme? No for the starter, and for a
 * ready-made one only opened (dashboards.js stamps it), whatever their modules wrote down while they ran.
 */
export function madeHere(profile, state) {
  const doc = state.find((r) => r.scope === profile.id && r.key === 'settings')?.data || {};
  const types = (list) => JSON.stringify(list.map((m) => m.type).sort());
  const mods = profile.modules || [];
  const layout = doc.kiosk?.layout;
  const key = PREBUILT_DASHBOARDS[doc[PREBUILT_KEY]] ? doc[PREBUILT_KEY] : null;
  if (key) {
    const rec = prebuiltRecord(key), refs = doc[PREBUILT_REFS_KEY] || {};
    // Its name can hold the person's ("Robin's room"), so a name is compared only where it does not.
    const named = prebuiltRecord(key, { personName: 'x' }).name !== rec.name;
    return !(types(mods) === types(rec.modules) && (named || profile.name === rec.name)
      && (!layout || same(layout, layoutFor(rec, refs))) && (doc.theme || null) === (recordSettings(rec, refs).theme || null));
  }
  if (profile.name !== STARTER_SCREEN_NAME || types(mods) !== types(STARTER_MODULES.map((type) => ({ type })))) return true;
  const slots = STARTER_MODULES.map((t) => mods.find((m) => m.type === t)?.id);
  return !!doc.theme || (!!layout && !(layout.preset === 'quad' && same(layout.slots, slots)));
}

/** What of this browser's setup is still to bring, or null. `seen`: dashboards already brought, or turned down. */
export function setupToBring(all, seen = []) {
  const profiles = (all?.profiles || []).filter((p) => p && p.id && !seen.includes(p.id));
  if (!profiles.length) return null;
  const state = all.state || [];
  const people = all.people || [];
  const hasPersonSettings = people.some((p) => state.some((r) => r.scope === personScope(p.id) && r.key !== TRIAL_KEY && has(r.data)));
  if (!hasPersonSettings && profiles.every((p) => untouchedStarter(p, state))) return null;
  return { profiles, state, people, events: all.events || [], hasPersonSettings };
}

/** Many points entries as one a kind, keeping every tag ("was this already paid" reads them). The same sums as db.py. */
export function addUpPoints(events) {
  const groups = new Map();
  const rest = [];
  for (const e of events || []) {
    const d = e?.data || {};
    if (e?.kind !== POINTS_KIND) { if (e?.kind) rest.push({ kind: e.kind, data: d }); continue; }
    const amount = Number(d.amount);
    if (!Number.isFinite(amount)) continue;
    const k = JSON.stringify([amount < 0, d.inside == null, ...POINT_FIELDS.map((f) => d[f] ?? null)]);
    let g = groups.get(k);
    if (!g) {
      g = { amount: 0, minutes: 0, inside: d.inside == null ? null : 0, tags: new Set(), data: Object.fromEntries(POINT_FIELDS.filter((f) => d[f] != null).map((f) => [f, d[f]])) };
      groups.set(k, g);
    }
    g.amount += amount;
    g.minutes += Math.max(0, Number(d.minutes) || 0);
    if (g.inside != null) g.inside += Math.max(0, Number(d.inside) || 0);      // one that does not say is an old one (points.js)
    for (const t of Array.isArray(d.tags) ? d.tags : []) g.tags.add(String(t));
  }
  const out = [];
  for (const g of groups.values()) {
    const tags = [...g.tags];
    out.push({ kind: POINTS_KIND, data: { ...g.data, amount: g.amount, note: 'from this device, before it was in your account',
      ...(g.minutes ? { minutes: g.minutes } : {}), ...(g.inside != null ? { inside: g.inside } : {}), tags: tags.slice(0, TAGS_EACH) } });
    // More tags than one entry holds: entries worth nothing that only carry the rest.
    for (let i = TAGS_EACH; i < tags.length; i += TAGS_EACH) {
      out.push({ kind: POINTS_KIND, data: { ...g.data, amount: 0, tags: tags.slice(i, i + TAGS_EACH) } });
    }
  }
  return [...out, ...rest];
}

/** Every old id written anywhere in `value` (as a value, inside one, or as a key) made the new one. */
export function swapIds(value, ids) {
  const old = [...ids.keys()].filter(Boolean);
  if (!old.length || value == null) return value;
  const re = new RegExp(old.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  return JSON.parse(JSON.stringify(value).replace(re, (m) => ids.get(m)));
}

/** "“My screen”", "“My screen”, “Kitchen” and 2 more": up to four are named, about what one line holds. */
export function setupWords(setup) {
  const names = setup.profiles.map((p) => `“${p.name}”`);
  const said = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names;
  return said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0];
}

/** The question: what is here, what is in the account, and what happens if nothing is pressed. */
// It does not say when it was made, or that anybody was signed out: "Try as a guest" makes one while somebody is signed in (Mike,
// 2026-12-27: "the warning shouldn't say you were signed out if it's something that's happening when people aren't signed out").
export function askWords(setup, theirs) {
  return `This device has ${setup.profiles.length > 1 ? 'dashboards that are' : 'a dashboard that is'} not in your account: ${setupWords(setup)}. `
    + `Your account has ${setupWords({ profiles: theirs })}. You are using your account’s now, and nothing in it is deleted whichever you pick.`;
}

/** The choices, in the order they are offered. */
export function bringChoices(setup) {
  const what = setupWords(setup);
  const it = setup.profiles.length > 1 ? 'them' : 'it';
  return [
    { id: 'account', label: 'Keep using my account’s', hint: `Nothing changes. ${what} ${setup.profiles.length > 1 ? 'stay' : 'stays'} on this device only` },
    { id: 'both', label: `Add ${what} to my account`, hint: `Your account keeps its own dashboards and gets ${it} too` },
    ...(setup.hasPersonSettings ? [{ id: 'device', label: `Add ${it}, and use this device’s settings`,
      hint: 'The same, and the switch, voice and other settings made here replace the ones in your account' }] : []),
  ];
}

// ---------- the browser's record ----------
function readMark(storage) {
  let m = null;
  try { m = JSON.parse(storage?.getItem(BRING_KEY) || 'null'); } catch { m = null; }
  return { moved: Array.isArray(m?.moved) ? m.moved : [], kept: has(m?.kept) ? m.kept : {}, moving: m?.moving || null };
}
// Throws when the browser will not keep it: a move that cannot be remembered would be made again on every visit.
const writeMark = (storage, mark) => storage.setItem(BRING_KEY, JSON.stringify(mark));

// ---------- the move ----------
const refused = (status) => Object.assign(new Error(`the account did not take it (${status})`), { status });

function createSender({ user, fetchImpl, waitMs }) {
  return async (url, { method = 'GET', body = null } = {}) => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), waitMs);
    try {
      const res = await fetchImpl(url, { method, signal: stop.signal,
        headers: { ...authHeaders(user), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: res.status, ok: res.ok, json: await res.json().catch(() => null) };
    } finally { clearTimeout(timer); }
  };
}

// A row the site's rules refuse (a picture inside it, too big) stays here and the rest goes on. Anything else stops the move.
const RULED_OUT = new Set([400, 413, 422]);

/**
 * Save `make(what the account has)` as one row, made again if it changed meanwhile. Resolves { url, had }: what the
 * account had before; or null when nothing was written.
 */
async function putRow(send, url, make) {
  for (let i = 0; i < 3; i += 1) {
    const now = await send(url);
    if (!now.ok) { if (RULED_OUT.has(now.status)) return null; throw refused(now.status); }
    const had = now.json?.data || {};
    const next = make(had);
    if (same(next, had)) return null;
    const put = await send(url, { method: 'PUT', body: { data: next, base_version: now.json?.version || 0 } });
    if (put.ok) return { url, had };
    if (put.status !== 409) { if (RULED_OUT.has(put.status)) return null; throw refused(put.status); }
  }
  throw refused(409);
}

/** Take back out exactly what a move made: any setting it wrote over, its dashboards, its people. */
async function undo({ profiles, send, made }) {
  for (const r of [...(made.rows || [])].reverse()) await putRow(send, r.url, () => r.had);
  const there = new Set((await profiles.list()).map((p) => p.id));
  for (const id of made.dashboards || []) if (there.has(id)) await profiles.remove(id);
  const people = new Set((await profiles.people()).map((p) => p.id));
  for (const id of made.people || []) if (people.has(id)) await profiles.removePerson(id);
}

/**
 * WHAT A VISITOR MADE HERE BESIDE THE SETUP (2026-12-31): pictures, sounds, recipes, models, saved versions, chosen folders. Signed out
 * they are kept in the visitor's place (auth.js keptPlace), and a dashboard just brought in can name one of them. So they are copied
 * beside the signed-in ones, never over one that is there. The visitor's copy stays, like the setup's. Only with a setup that is
 * brought: AGAINST, recipes kept by a visitor who made no dashboard wait in the visitor's place. FOR: on a shared computer, what a
 * passer-by kept is not put among somebody's own things unasked.
 */
export const KEPT_HERE = Object.freeze(['nimrod-files', 'nimrod-pictures', 'nimrod-board-sounds', 'nimrod-recipes', 'nimrod-film-files', 'nimrod-models',
  'nimrod-saved', 'nimrod-voice-training', 'nimrod-learned-words']);
const FOLDERS = 'nimrod-files';       // the one database shared by both: there the visitor's place is in the key (fs_sink.js)
const asked = (r) => new Promise((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
export async function carryKept({ idb = globalThis.indexedDB, names = KEPT_HERE } = {}) {
  const there = new Set((await idb.databases()).map((d) => d.name));
  let n = 0;
  for (const name of names) {
    const shared = name === FOLDERS, from = shared ? name : `visitor:${name}`;
    if (!there.has(from)) continue;
    const a = await asked(idb.open(from));
    let b = a;
    try {
      const stores = [...a.objectStoreNames];
      if (!stores.length) continue;
      const read = a.transaction(stores), rows = {}, shapes = {};
      await Promise.all(stores.map(async (s) => {
        const st = read.objectStore(s);
        shapes[s] = { keyPath: st.keyPath, indexes: [...st.indexNames].map((i) => [i, st.index(i).keyPath]) };
        const [keys, values] = await Promise.all([asked(st.getAllKeys()), asked(st.getAll())]);
        rows[s] = keys.map((k, i) => [k, values[i]]).filter(([k]) => !shared || String(k).startsWith('visitor:'));
      }));
      if (!shared) {
        const open = idb.open(name, 1);
        open.onupgradeneeded = () => { for (const s of stores) {
          const st = open.result.createObjectStore(s, shapes[s].keyPath ? { keyPath: shapes[s].keyPath } : {});
          for (const [i, path] of shapes[s].indexes) st.createIndex(i, path);
        } };
        b = await asked(open);
      }
      for (const s of stores) {
        if (!b.objectStoreNames.contains(s)) continue;
        const st = b.transaction(s, 'readwrite').objectStore(s), have = new Set(await asked(st.getAllKeys()));
        for (const [k, v] of rows[s]) {
          const key = shared ? k.slice('visitor:'.length) : k;
          if (have.has(key)) continue;
          await asked(shapes[s].keyPath ? st.add(v) : st.add(v, key));
          n += 1;
        }
      }
    } finally { a.close(); if (b !== a) b.close(); }
  }
  return n;
}

/** Game results and what played are this device's own: the same records, filed under the new dashboards too. */
export async function carryResults(ids, personOf, stores) {
  let n = 0;
  for (const store of stores) {
    for (const rec of await store.all()) {
      const key = swapIds(rec.k, ids);
      if (key === rec.k || !(rec.rows?.length || has(rec.counts))) continue;
      const who = personOf.get([...personOf.keys()].find((id) => String(rec.k).includes(id)));
      // `sent` starts again: how far the old record was copied somewhere says nothing about this one.
      await store.update(key, (r) => (r.rows?.length ? r : { ...swapIds(rec, ids), k: key, sent: {}, ...(who ? { who } : {}) }));
      n += 1;
    }
  }
  return n;
}

const norm = (s) => String(s || '').trim().toLowerCase();

async function moveSetup({ setup, mode, profiles, send, journal }) {
  const ids = new Map();
  const made = { dashboards: [], people: [], rows: [] };
  // PEOPLE. The first here is the account's first ("you" on both sides); anybody else is matched by name, or added.
  const theirs = await profiles.people();
  if (!theirs.length) throw new Error('the account has nobody on it');
  const added = new Set();
  for (const [i, p] of setup.people.entries()) {
    let to = i === 0 ? theirs[0] : theirs.find((x, n) => n > 0 && norm(x.name) === norm(p.name));
    if (!to) {
      to = await profiles.addPerson(p.name);
      made.people.push(to.id); added.add(to.id); journal(made);
    }
    ids.set(p.id, to.id);
  }
  // DASHBOARDS, then their modules: every new id has to be known before a setting that names one is written.
  const personOf = new Map();
  for (const p of setup.profiles) {
    const who = ids.get(p.person_id) || theirs[0].id;
    const d = await profiles.create(p.name, who);
    made.dashboards.push(d.id); journal(made);
    ids.set(p.id, d.id); personOf.set(p.id, who);
    for (const m of [...(p.modules || [])].sort((a, b) => a.position - b.position)) {
      const n = await profiles.addModule(d.id, m.type);
      ids.set(m.id, n.id); personOf.set(m.id, who);
    }
  }
  // SETTINGS OF THE DASHBOARDS.
  const brought = new Set(setup.profiles.map((p) => p.id));
  for (const r of setup.state) {
    if (!brought.has(r.scope) || !has(r.data)) continue;
    await putRow(send, profiles.stateURL(ids.get(r.scope), encodeURIComponent(swapIds(r.key, ids))), () => swapIds(r.data, ids));
  }
  // POINTS, LESSONS, UNLOCKS AND CONTESTS, of the dashboards and the people.
  const peopleAt = new Map(setup.people.map((p) => [personScope(p.id), p.id]));
  for (const s of setup.events) {
    if (!BRING_STREAMS.includes(s.stream) || !s.events?.length) continue;
    const url = brought.has(s.scope) ? profiles.eventsURL(ids.get(s.scope), s.stream)
      : peopleAt.has(s.scope) ? profiles.personEventsURL(ids.get(peopleAt.get(s.scope)), s.stream) : null;
    if (!url) continue;
    for (const e of addUpPoints(s.events)) {
      const res = await send(url, { method: 'POST', body: { kind: e.kind, data: swapIds(e.data, ids) } });
      if (!res.ok && !RULED_OUT.has(res.status)) throw refused(res.status);
    }
  }
  // EACH PERSON'S OWN SETTINGS, last: the one step that can write over something of the account's, and only for 'device'.
  for (const r of setup.state) {
    const from = peopleAt.get(r.scope);
    if (!from || r.key === TRIAL_KEY || !has(r.data)) continue;
    const to = ids.get(from);
    if (mode === 'both' && !added.has(to)) continue;
    const data = swapIds(r.data, ids);
    const was = await putRow(send, profiles.personStateURL(to, encodeURIComponent(swapIds(r.key, ids))),
      (had) => (mode === 'device' ? { ...had, ...data } : { ...data, ...had }));
    if (was) { made.rows.push(was); journal(made); }
  }
  return { ids, personOf };
}

/**
 * One visit's look at it. `check()` once, before anything makes a starter dashboard. Resolves
 *   { state: 'none' }                  nothing here to bring (or it could not be looked at: never in the way)
 *   { state: 'moved', words }          an account with no dashboards: it is in
 *   { state: 'ask', words, choices }   an account that has some: `choose(id)` with one of `choices`
 *   { state: 'failed', words }         it stopped half way and was taken back out; tried again next visit
 * `choose(id)` resolves { state: 'moved' | 'kept' | 'failed', words }.
 */
export function createBringSetup({ user, profiles, storage = globalThis.localStorage, readLocal = exportLocalSetup,
  fetchImpl = (...a) => fetch(...a), waitMs = BRING_WAIT_MS, carry = carryKept, locks = globalThis.navigator?.locks,
  results = () => [idbPlayStore({ name: PLAYS_DB }), idbPlayStore({ name: HISTORY_DB })] } = {}) {
  const send = createSender({ user, fetchImpl, waitMs });
  const STOPPED = 'Your setup from this device could not be moved into your account just now. It is still here. It will be tried again next time.';
  let setup = null;
  let asking = false;    // the account has dashboards: only what somebody made here is worth a question
  // One tab at a time: a second would take the first one's unfinished move for a stopped one.
  const alone = (fn) => (locks?.request ? locks.request(BRING_KEY, fn) : fn());

  async function pending() {
    const mark = readMark(storage);
    const all = setupToBring(await readLocal(), [...mark.moved, ...(mark.kept[user] || [])]);
    if (!all || !asking) return all;
    const profiles = all.profiles.filter((p) => madeHere(p, all.state));
    return profiles.length ? { ...all, profiles } : null;
  }

  async function clean() {
    const mark = readMark(storage);
    if (!mark.moving || mark.moving.user !== user) return;
    await undo({ profiles, send, made: mark.moving });
    writeMark(storage, { ...mark, moving: null });
  }

  async function bring(mode) {
    const mark = readMark(storage);
    const journal = (made) => writeMark(storage, { ...mark, moving: { user, ...made } });
    let done;
    try {
      journal({ dashboards: [], people: [], rows: [] });
      done = await moveSetup({ setup, mode, profiles, send, journal });
      writeMark(storage, { ...mark, moved: [...mark.moved, ...setup.profiles.map((p) => p.id)], moving: null });
    } catch (err) {
      console.error('bring setup', err);
      try { await clean(); } catch (e) { console.error('bring setup: taking it back out', e); }   // still in `moving`: next visit
      return { state: 'failed', words: err?.status === 507
        ? 'Your account is full, so your setup from this device was not moved. It is still here.' : STOPPED };
    }
    try { await carryResults(done.ids, done.personOf, results()); } catch (err) { console.error('bring setup: results on this device', err); }
    try { await carry(); } catch (err) { console.error('bring setup: what is kept on this device', err); }
    return { state: 'moved', words: `${setupWords(setup)} from this device ${setup.profiles.length > 1 ? 'are' : 'is'} in your account now.` };
  }

  return {
    check: () => alone(async () => {
      try {
        await clean();
        setup = await pending();
        if (!setup) return { state: 'none' };
        const theirs = await profiles.list();
        if (!theirs.length) return await bring('new');
        asking = true;
        setup = await pending();
        if (!setup) return { state: 'none' };
        return { state: 'ask', choices: bringChoices(setup),
          words: askWords(setup, theirs) };
      } catch (err) { console.error('bring setup: looking', err); return { state: 'none' }; }
    }),
    choose: (id) => alone(async () => {
      setup = await pending();                       // another tab may have answered
      if (!setup) return { state: 'kept', words: 'This was already answered in another tab.' };
      if (id !== 'account') return bring(id);
      const mark = readMark(storage);
      writeMark(storage, { ...mark, kept: { ...mark.kept, [user]: [...(mark.kept[user] || []), ...setup.profiles.map((p) => p.id)] } });
      return { state: 'kept', words: `Your account stays as it is. ${setupWords(setup)} ${setup.profiles.length > 1 ? 'are' : 'is'} still on this device.` };
    }),
  };
}

/**
 * The question, as a bar on a page. "Ask me later" puts it away until the next visit; nothing waits on an answer.
 * `onDone(result)` after an answer; `onClose()` when it goes for any reason. Returns { choose(id), later(), open() }.
 */
export function mountBringBar(el, { ask, choose, onDone = null, onClose = null } = {}) {
  const doc = el.ownerDocument;
  let open = true;
  let busy = false;
  const bar = doc.createElement('div');
  bar.className = 'bring';
  bar.dataset.bring = '';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Dashboards on this device that are not in your account');
  const words = doc.createElement('p');
  words.className = 'bring-words';
  words.setAttribute('role', 'status');
  words.textContent = ask.words;
  const row = doc.createElement('div');
  row.className = 'bring-row';
  function close() {
    if (!open || busy) return;
    open = false;
    bar.remove();
    onClose?.();
  }
  async function answer(id) {
    if (busy || !open) return null;
    busy = true;
    for (const b of row.children) b.disabled = true;
    words.textContent = id === 'account' ? 'Saving your answer…' : 'Moving your setup into your account…';
    let got;
    try { got = await choose(id); }
    catch (err) { console.error('bring setup', err); got = { state: 'failed', words: 'That did not work. Your account was not changed.' }; }
    busy = false;
    if (got.state === 'failed') {
      words.textContent = got.words;
      for (const b of row.children) b.disabled = false;
      return got;
    }
    close();
    onDone?.(got);
    return got;
  }
  // What a choice does is written on it: a tooltip is not there for a finger or a switch.
  const button = (label, hint, press) => {
    const b = doc.createElement('button');
    b.type = 'button'; b.className = 'n-btn';
    const does = doc.createElement('small');
    does.textContent = hint;
    b.append(label, does);
    b.addEventListener('click', press);
    row.append(b);
    return b;
  };
  for (const c of ask.choices) button(c.label, c.hint, () => answer(c.id)).dataset.bringPick = c.id;
  row.firstElementChild.classList.add('bring-usual');
  button('Ask me later', 'Nothing changes. You are asked again on your next visit', close).dataset.bringLater = '';
  bar.append(words, row);
  el.append(bar);
  return { choose: answer, later: close, open: () => open };
}
