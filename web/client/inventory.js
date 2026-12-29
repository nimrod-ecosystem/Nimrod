// inventory.js — THE ONE INVENTORY: a bag is a thing that holds things, whatever they are (row 2.896).
//
// Mike, 2026-12-29: "there should just be one overarching inventory system ... You don't want a separate one for Brick Adventure and a separate
// one for board game"; "It's just like a bag. It's a thing that holds things. So you could have a music inventory, you could have a dice inventory";
// "even as like a second screen, like a Wii U controller"; "we just have one inventory module to update".
//
// Checked first (register.py --find inventory, bag, unlock, items; the module catalog; the repo): unlockables.js and unlocks.js already say what is
// earned and what is locked, and this asks them. Brick Adventure keeps a list of ids and the escape rooms keep another, each drawn by the game itself.
// brick_joints.js `inventory` is a printing list, which is a different thing. What was missing is the bag itself, and this is that. The panel is
// modules/inventory.js. No DOM here.
//
// TWO KINDS OF BAG:
//   A SHELF   what the site already has: bricks, songs, sounds, room pieces (inventory_shelves.js). Read from the one list each of those is kept in,
//             so nothing is copied, and a brick added there is in the inventory.
//   CARRIED   what a game is holding for somebody now. The game hands it over with `createBag` and does not draw it, or draws it as well.
//
// A THING: { key, label, what?, n?, art? }. `key` is '<kind>:<name>', the shape unlocks.js and the library use. `art` names a drawing by such a key: a
// drawing itself is never kept in a row, so a saved bag cannot put markup on a screen.
//
// WHERE A CARRIED BAG IS KEPT: one row, `inventory`, on the PERSON where the screen knows whose it is (as unlockables.js), else on the dashboard. That
// row is how a phone sees it: a phone on the same login, showing the same person, reads the same row. Each bag is a key of its own (`bag_<id>`),
// so two games never write over each other.
//
// USING A THING FROM ANOTHER SCREEN: the panel writes `ask_<bag>` { item, no } and the game answers with `did` in its bag. The ask goes on the bus as well,
// so on one screen it is at once. THE ANSWER IS THE POINT: a game that is closed cannot answer, and then the panel says so, where a press that does
// nothing would look broken. An ask from before the game opened is never acted on.

import { personOf, whenPersonKnown, followPerson } from './person_known.js';

export const ROW = 'inventory';
export const BAG_TOPIC = 'inventory/bag';         // { id, bag }: a game's bag changed (bag: null when it is put away)
export const ASK_TOPIC = 'inventory/ask';         // { id, item, no }
export const PICKED_TOPIC = 'inventory/picked';   // { key, label, bag }: somebody picked a thing. An editor can take it from here
const BAG = 'bag_', ASK = 'ask_';
// Bounds on what a row may hold, not on a game: a row is shared by every game, and is read by every screen that shows it.
export const THINGS_MOST = 200;
export const WORDS_MOST = 120;

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const words = (v, most = WORDS_MOST) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, most) : '');
const count = (v) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 1; };
export const kindOf = (key) => String(key || '').split(':')[0];
export const nameOf = (key) => String(key || '').split(':').slice(1).join(':');
/** A bag's name in the row: letters, digits, _ and -. */
export const bagId = (id) => String(id ?? '').replace(/[^\w-]/g, '_').slice(0, 80);

/** One thing made safe, or null. The same key twice in a bag is one thing with a count (`cleanThings`). PURE. */
export function cleanThing(raw) {
  const t = obj(raw), key = words(t.key), label = words(t.label);
  if (!key || !label) return null;
  const what = words(t.what), art = words(t.art);
  return { key, label, n: count(t.n), ...(what ? { what } : {}), ...(art ? { art } : {}), ...(t.held === true ? { held: true } : {}) };
}
export function cleanThings(list) {
  const out = new Map();
  for (const raw of Array.isArray(list) ? list : []) {
    const t = cleanThing(raw);
    if (!t) continue;
    if (out.has(t.key)) out.get(t.key).n += t.n;
    else if (out.size < THINGS_MOST) out.set(t.key, t);
  }
  return [...out.values()];
}
/** A carried bag made safe, or null. PURE. */
export function cleanBag(raw) {
  const b = obj(raw), title = words(b.title);
  if (!title) return null;
  return { title, things: cleanThings(b.things), use: words(b.use, 40), did: words(b.did, 40), said: words(b.said, 300) };
}
/** Every carried bag in the row, by title: [{ id, title, things, use, did, said }]. An empty one is there: it is a bag with nothing in it. PURE. */
export function bagsIn(row) {
  return Object.entries(obj(row)).filter(([k]) => k.startsWith(BAG)).map(([k, v]) => { const b = cleanBag(v); return b && { id: k.slice(BAG.length), ...b }; })
    .filter(Boolean).sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

/**
 * SOMETHING KEPT FOR WHOEVER THE SCREEN IS FOR, AND KEPT RIGHT WHEN THAT CHANGES. A screen is told whose it is after it has started, can be told late (it
 * goes on as nobody's until then), and can be handed to somebody else. Reading once kept the first person's things on the second person's screen.
 *   open(who)      makes the handle for a person, or for nobody (null): anything with load, and flush and destroy if it has them. May return null
 *   arrived(h)     it is read, and it is still theirs. May return an off()
 *   left(h, was)   the screen is somebody else's now. `was`: it had arrived. Called before the next one is opened; what it writes to `h` is still saved
 * `ready()` is a promise of the newest one having arrived. Who it is, and when that changes, is person_known.js's; this adds only the handing over.
 */
export function forWhoever(ctx, { open, arrived, left = null }) {
  let turn = 0, h = null, who, was = false, off = null, torn = false, done = null;
  const quiet = () => { try { off?.(); } catch { /* gone */ } off = null; };
  const close = (x) => Promise.resolve().then(() => x?.flush?.()).catch(() => null).then(() => { try { x?.destroy?.(); } catch { /* gone */ } });
  function start() {
    const mine = ++turn;
    done = whenPersonKnown(ctx).then(async () => {
      if (torn) return null;
      if (mine !== turn) return done;
      who = personOf(ctx); was = false;
      try { h = open(who) || null; } catch (err) { console.error('inventory: opening', err); h = null; }
      try { await h?.load?.(); } catch { /* without it, what the bus brings still shows */ }
      if (torn) return null;
      if (mine !== turn) return done;      // the screen changed hands while this was read
      was = true;
      try { const o = arrived(h); if (typeof o === 'function') off = o; } catch (err) { console.error('inventory: arrived', err); }
      return null;
    });
  }
  start();
  const unfollow = followPerson(ctx, () => {
    if (torn || who === undefined || personOf(ctx) === who) return;      // `who` is undefined until it has been read: `start` reads the newest
    const old = h, had = was;
    quiet(); h = null; who = undefined; was = false;
    try { left?.(old, had); } catch (err) { console.error('inventory: left', err); }
    close(old);
    start();
  });
  return {
    ready: () => done,
    destroy() {
      if (torn) return;
      torn = true; quiet();
      try { unfollow(); } catch { /* gone */ }
      done.then(() => close(h));
    },
  };
}

/** The row, on the person or the dashboard: a game and a panel that opened at different moments have to land on the same one. `ctx` is a module's own.
 *  Null where a host can keep nothing. */
function rowOf(ctx, personId) {
  const { makeState = null, makePersonState = null } = ctx || {};
  let row = null;
  try { row = personId && typeof makePersonState === 'function' ? makePersonState(personId, ROW) : null; } catch (err) { console.error('inventory: the person’s row', err); }
  try { return row || (typeof makeState === 'function' ? makeState(ROW) : null); } catch (err) { console.error('inventory: the row', err); return null; }
}

/**
 * A GAME'S BAG. Four lines in a game:
 *   const bag = createBag(ctx, { id: `my_game-${ctx.instanceId}`, title: 'My Game', use: 'Use it', onUse: (key) => 'The door opens.' });
 *   bag.set([{ key: 'my_game:key', label: 'Brass key' }]);      // whenever what is carried changes; the same again writes nothing
 *   bag.putAway();                                                // the game is over
 *   bag.destroy();                                                // in the module's destroy()
 * THE BAG GOES WITH THE GAME: when the screen turns out to be somebody else's, it is taken out of the first row and put in theirs, because it is the same
 * game going on. A game that keeps a story for each person calls `set` with the new person's.
 * `use`: the words on the button, '' where things are only carried. `onUse(key)` returns what happened, in words, and only ever gets a key that is in the bag.
 */
export function createBag(ctx, { id, title, use = '', onUse = null } = {}) {
  const name = bagId(id), bus = ctx?.bus || null;
  let row = null, now = null, did = '', said = '', seen = null, ready = false, torn = false, last = null;
  const offs = [];
  function write() {
    if (torn || !ready) return;
    const next = now ? { title: words(title), use: words(use, 40), things: now, ...(did ? { did, said } : {}) } : null;
    const text = JSON.stringify(next);
    if (text === last) return;
    last = text;
    try { row?.set?.({ [BAG + name]: next }); } catch (err) { console.error('inventory: a bag', err); }
    try { bus?.publish?.(BAG_TOPIC, { id: name, bag: next }); } catch (err) { console.error('inventory: a bag', err); }
  }
  function answer(ask) {
    const a = obj(ask), no = words(a.no, 40), item = words(a.item);
    if (torn || !ready || !no || no === seen) return;
    seen = no;
    if (!now || !use || typeof onUse !== 'function') return;
    let what = 'That is not in the bag any more.';
    if (now.some((t) => t.key === item)) { try { what = words(onUse(item), 300) || 'Done.'; } catch (err) { console.error('inventory: use', err); what = 'That did not work.'; } }
    // Only now: a game takes a used thing out of the bag inside `onUse`, and that write would carry this answer's number before it has any words.
    did = no; said = what;
    write();
  }
  const fromRow = (doc) => answer(obj(doc)[ASK + name]);
  const arrived = (r) => {
    row = r;
    const doc = obj(row?.get?.());
    seen = words(obj(doc[ASK + name]).no, 40) || null;      // asked before this game was open
    last = JSON.stringify(doc[BAG + name] ?? null);
    ready = true;
    let off = null;
    try { off = row?.subscribe?.(fromRow); row?.startPolling?.(); } catch { /* this screen only */ }
    write();
    return off;
  };
  const left = (r, was) => {
    ready = false; row = null; did = ''; said = '';      // an answer was for whoever asked
    if (was && last !== 'null') { try { r?.set?.({ [BAG + name]: null }); } catch (err) { console.error('inventory: a bag', err); } }
  };
  try { const off = bus?.subscribe?.(ASK_TOPIC, (a) => { if (obj(a).id === name) answer(a); }); if (typeof off === 'function') offs.push(off); } catch { /* no bus */ }
  const kept = forWhoever(ctx, { open: (who) => rowOf(ctx, who), arrived, left });
  return {
    ready: () => kept.ready(),
    set(things) { now = cleanThings(things); write(); },
    putAway() { now = null; did = ''; said = ''; write(); },
    destroy() {
      torn = true;
      for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
      // What was carried stays in the row, as the game itself is kept: it is there again when the game is.
      kept.destroy();
    },
  };
}

export const NO_ANSWER_MS = 8000;      // a phone and a screen each look every second and a half, and a slow connection takes a few more
export const NO_ANSWER = 'The game did not answer. It has to be open on a screen.';

/** WHAT A PANEL READS: the carried bags, live, and a way to use what is in one. */
export function createCarried(ctx, { setTimer = setTimeout, clearTimer = clearTimeout, rand = Math.random, waitMs = NO_ANSWER_MS } = {}) {
  const bus = ctx?.bus || null;
  let row = null, kept = null, looking = true;
  const subs = new Set(), waiting = new Map(), offs = [];
  let doc = {}, torn = false;
  const tell = () => { for (const f of [...subs]) { try { f(bagsIn(doc)); } catch (err) { console.error('inventory: subscriber', err); } } };
  function took(next) {
    doc = next;
    for (const b of bagsIn(doc)) {
      const w = waiting.get(b.id);
      if (w && b.did === w.no) { waiting.delete(b.id); clearTimer(w.timer); w.done({ ok: true, said: b.said }); }
    }
    tell();
  }
  try {
    const off = bus?.subscribe?.(BAG_TOPIC, (m) => { const id = bagId(obj(m).id); if (id) took({ ...doc, [BAG + id]: obj(m).bag }); });
    if (typeof off === 'function') offs.push(off);
  } catch { /* no bus */ }
  function arrived(r) {
    row = r; looking = false;
    let off = null;
    try { off = row?.subscribe?.((d) => took(obj(d))); row?.startPolling?.(); } catch { /* this screen only */ }
    took({ ...doc, ...obj(row?.get?.()) });
    return off;
  }
  function dropAsks() {
    for (const w of waiting.values()) { clearTimer(w.timer); w.done({ ok: false, said: '' }); }
    waiting.clear();
  }
  function left() { row = null; looking = true; doc = {}; dropAsks(); tell(); }
  return {
    async load() {
      kept = kept || forWhoever(ctx, { open: (who) => rowOf(ctx, who), arrived, left });
      await kept.ready();
      return torn ? [] : bagsIn(doc);
    },
    bags: () => bagsIn(doc),
    /** Is it still being found out what is carried? Again while the screen changes hands: subscribers are told, with no bags, and told again when it is known. */
    looking: () => looking,
    /** Ask the game to use a thing. Resolves { ok, said }, and always resolves: a game that is closed gets `NO_ANSWER`. */
    use(id, item) {
      if (torn || !bagsIn(doc).some((b) => b.id === id && b.use)) return Promise.resolve({ ok: false, said: NO_ANSWER });
      const no = `${Math.floor(rand() * 1e9).toString(36)}${Math.floor(rand() * 1e9).toString(36)}`;
      waiting.get(id)?.done({ ok: false, said: '' });      // a second press takes the place of the first
      clearTimer(waiting.get(id)?.timer);
      return new Promise((done) => {
        waiting.set(id, { no, done, timer: setTimer(() => { waiting.delete(id); done({ ok: false, said: NO_ANSWER }); }, waitMs) });
        try { row?.set?.({ [ASK + id]: { item, no } }); } catch (err) { console.error('inventory: ask', err); }
        try { bus?.publish?.(ASK_TOPIC, { id, item, no }); } catch (err) { console.error('inventory: ask', err); }
      });
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    destroy() {
      torn = true; subs.clear();
      dropAsks();
      for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
      kept?.destroy();
    },
  };
}

// ---------- THE SHELVES: what the site has, one list each. A new kind of thing is one `addShelf`, and the panel and its settings have it. ----------
const SHELVES = new Map();
/**
 * `{ id, title, about, things(tools) }`. `things` returns a list, or a promise of one, of { key, label, what?, group?, art? }. `tools.gate`: the unlock gate, or null.
 * `draw(name)`, if it has one, returns the drawing for an `art` of '<shelf id>:<name>' as our own markup, or '' (inventory_shelves.js `drawingOf`).
 */
export function addShelf(shelf) {
  if (!shelf?.id || !shelf.title || typeof shelf.things !== 'function') throw new Error('addShelf: id, title and things are needed');
  SHELVES.set(shelf.id, Object.freeze({ about: '', ...shelf }));
  return () => { if (SHELVES.get(shelf.id)?.things === shelf.things) SHELVES.delete(shelf.id); };
}
export const shelves = () => [...SHELVES.values()];
export const shelfOf = (id) => SHELVES.get(id) || null;

/** Is a thing locked, and how is it opened? Asked of the one unlock gate (unlocks.js). With the game off nothing is locked. PURE but for the gate. */
export function lockOf(key, gate) {
  let c = null;
  try { c = gate?.check?.(key) || null; } catch { c = null; }
  return c?.locked ? { locked: true, how: words(c.earn || '', 300) } : { locked: false, how: '' };
}
