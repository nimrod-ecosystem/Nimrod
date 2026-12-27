// room_things.js — A MODULE AS A THING IN A ROOM: SEE IT, PRESS IT, AND YOU ARE IN IT (row 2.808, 2026-12-25).
//
// Mike: "a lot of these different objects could be in the room as what they are, so they're a functioning thing inside of
// another module". So a piece of a room can HOLD a module: `holds: '<module type>'` on a recipe item, or on the piece itself
// (room_parts.js FURNITURE), so "Add a piece" gives one that already works. The next module needs no code here: a piece that
// holds its type is enough, and a line in THINGS if the usual open size does not suit it.
//
// WHAT WAS HERE ALREADY, AND IS USED: room_scene.js lifts what is in a piece out flat, with "Put it back" first and a way back
// by itself. A thing is one of those (role 'display'). What is new is that the module is mounted BY THE ROOM, is behind the
// picture until it is lifted, and tells the picture what it is doing.
//
//   * PUT BACK, IT GOES ON. The music box plays while you look at the room; that is the point of it being in the room. It stops
//     as it always did (it runs down, it fades out), or when the room goes, or is off the screen.
//   * A THING THAT SHOWS SOMETHING LEFT ALONE (the fridge's notes, the jar's) is mounted with the room (`face: true`). Any
//     other waits for its first press, so a room full of things is no more work than a room. `awake: true` on the recipe's
//     item starts that one with the room too: the window that shows the weather, the frame with your pictures in it.
//   * ITS SAVED ROW IS ITS OWN: one per piece and type, never the room's. A jar's notes are private, and a room's own row is
//     carried when a dashboard is handed over (web/server/handover.py CARRIES).
//   * ONE SWITCH: while it is lifted, the room's walk goes "Put it back", then every button in the module (control_walk.js).
//
// `roomLabel` on a piece is its name in the room when that is not its name on the piece list: a bookshelf with a secret says
// only "Bookshelf". `offered: false` in THINGS: only pieces made to hold it do; it is not in "What it holds" for the others.
//
// WHAT A MODULE IS GIVEN: `ctx.thing`, only in a room.
//   thing.now({ on?, note?, count?, picture? })  what the picture shows: a glow while it is on, words after its name, how many
//                                              notes are in or on it; `picture` (an address) goes in its frame or on its
//                                              screen, and `note` on its screen
//   thing.part                                 which piece it is in (room_parts.js FURNITURE), or ''
//   thing.open()                               whether anybody can see the module now (a picture need not be drawn when not)
import { mountModule, extendCtx, getManifest } from './module.js';
import { fieldsFor } from './settings_fields.js';
import { MODULE_LABELS } from './room_parts.js';
import { moveKeeping } from './dom_move.js';

// The open size, in room_scene.js LIFT_UNITs (80 px). A best guess at the smallest box each looks right in, and only the most
// it takes: on a smaller screen the lifted panel is as big as fits.
const USUAL = Object.freeze([7, 5]);
export const THINGS = Object.freeze({
  music_box: { label: 'Music box', needs: [6, 5.5], load: () => import('./modules/music_box.js') },
  indoor_weather: { label: 'Weather sounds', needs: [9, 5.5], load: () => import('./modules/indoor_weather.js') },
  fridge_magnets: { label: 'Fridge', needs: [9, 5.5], face: true, load: () => import('./modules/fridge_magnets.js') },
  good_jar: { label: 'Good things jar', needs: [6, 5.5], face: true, load: () => import('./modules/good_jar.js') },
  weather: { label: 'Weather', needs: [8, 5.5], load: () => import('./modules/weather.js') },
  clock: { label: 'Clock', needs: [6, 4], load: () => import('./modules/clock.js') },
  photos: { label: 'Photos', needs: [9, 5.5], load: () => import('./modules/photos.js') },
  calculator: { label: 'Calculator', needs: [5, 5.5], load: () => import('./modules/calculator.js') },
  // `face`: it shows nothing in the room, but a piece's own settings are offered only once its module is there, and that is the way
  // back in for somebody who forgot the answer.
  puzzle_lock: { label: 'Something hidden', needs: [8, 5.5], face: true, offered: false, load: () => import('./modules/puzzle_lock.js') },
  page_messages: { label: 'Messages for you', needs: [7, 5.5], load: () => import('./modules/page_parts.js') },
});
// A room in a room, or a dashboard in one, could hold itself.
const NOT_HELD = new Set(['room', 'view', 'director']);
// How much a thing grows under the cursor. Mike: "you can hover over to enlarge it". Only things: every other piece keeps
// the room's own "Grow what the cursor is on", which is off unless somebody turns it on.
export const THING_ZOOM = 1.15;

const TYPE_RE = /^[a-z0-9][a-z0-9_]{0,39}$/;
/** The module a piece holds, or null. Its own `holds` first ('' is "nothing"), then what the piece is made to hold. PURE. */
export function heldBy(it, def = null) {
  const own = it?.holds;
  const t = typeof own === 'string' ? own : !it?.role && !it?.interactive ? def?.holds : null;
  return typeof t === 'string' && TYPE_RE.test(t) && !NOT_HELD.has(t) ? t : null;
}
export const thingLabel = (type) => THINGS[type]?.label || MODULE_LABELS[type] || getManifest(type)?.title || type;
/** A recipe item as the thing it is: a display with that module in it, behind its picture until it is lifted. PURE. */
export function asThing(it, type, def = null) {
  const own = typeof it.label === 'string' && it.label.trim() && !it.role ? it.label : '';
  return { ...it, role: 'display', module: type, thing: type, action: undefined, interactive: undefined, grow: false, slot: [0, 0, 1, 1],
    needs: THINGS[type]?.needs || USUAL, zoom: it.zoom ?? THING_ZOOM, label: own || (def?.holds === type && (def.roomLabel || def.label)) || thingLabel(type) };
}
/** The "What it holds" row for a piece of a dashboard's room (room_edits.js). `made`: what the piece holds by itself. PURE. */
export function holdsField(made = '') {
  return { key: 'holds', label: 'What it holds', kind: 'choice', level: 'essential', default: made,
    options: [{ value: '', label: made ? 'Nothing' : 'Nothing more' }, ...Object.keys(THINGS).filter((t) => t === made || THINGS[t].offered !== false).map((t) => ({ value: t, label: thingLabel(t) }))],
    note: 'Pressing it opens that, here in the room.' };
}

/** The saved row's name for a thing: safe for the server (letters, digits, - and _, 64 at most), and one per piece and type. PURE. */
export function thingKey(owner, id, type) {
  const clean = (s) => String(s ?? '').replace(/[^A-Za-z0-9_-]/g, '-');
  const whole = `${clean(owner)}-${clean(id)}--${clean(type)}`;
  if (whole.length <= 64) return whole;
  let h = 5381;                                          // too long: its start, and a number made from all of it
  for (const ch of whole) h = (Math.imul(h, 33) ^ ch.charCodeAt(0)) >>> 0;
  return `${whole.slice(0, 55)}-${h.toString(36)}`;
}

/** A row that lasts as long as the page, for a page with nowhere to save. */
function pageRow() {
  let data = {};
  const subs = new Set();
  return { get: () => data, load: async () => data, flush: async () => {}, startPolling() {}, destroy() { subs.clear(); },
    set(p) { data = { ...data, ...p }; for (const f of [...subs]) f(data); return data; }, subscribe(f) { subs.add(f); f(data); return () => subs.delete(f); } };
}

/** Mount a module as a child of the module whose `ctx` this is (the room module's things). Returns what `destroyThing` takes. */
export async function mountThing(ctx, { key, type, box, thing, bus = ctx.bus }) {
  const state = typeof ctx.makeState === 'function' ? ctx.makeState(key, {}) : pageRow();
  const quiet = { load: async () => [], append: async () => null, list: () => [], subscribe: () => () => {}, startPolling() {}, destroy() {} };
  const events = typeof ctx.makeEvents === 'function' ? ctx.makeEvents(key, {}) : quiet;
  const instance = mountModule(type, extendCtx(ctx, { mount: box, bus, state, events, instanceId: key, thing,
    ...('personId' in ctx ? {} : { personId: null }) }));
  try { await state.load?.(); } catch { /* it opens as new, and tries again */ }
  try { await events.load?.(); } catch { /* the same */ }
  instance.init();
  state.startPolling?.(); events.startPolling?.();
  return { instance, state, events, type, id: key };
}

/**
 * The things of one room, for whoever hosts it: `mount(def, box)` makes one (`def`: { key, type, thing }) and returns
 * `{ instance, state }`; `unmount(rec)` takes it down. `sync(scene)` is the renderer's `onBuilt`; `lift(e)` its `onLift`.
 * A room drawn again, or changed for another with the same piece in it, keeps the module: its box moves to the new picture.
 */
export function createRoomThings({ owner = 'room', mount, unmount = (rec) => rec?.instance?.destroy?.(), has = getManifest } = {}) {
  const live = new Map();        // piece id -> { id, type, box, rec, starting, said }
  let scene = null, open = null, dead = false, hidden = false;

  function drop(t) {
    live.delete(t.id);
    if (open === t.id) open = null;
    t.gone = true;
    try { if (t.rec) unmount(t.rec); } catch (err) { console.error('room things: closing', t.type, err); }
    t.box.remove();
  }
  async function start(t) {
    if (t.starting || dead) return t.starting;
    t.starting = (async () => {
      try {
        if (!has(t.type)) await THINGS[t.type]?.load?.();
        if (!has(t.type)) throw new Error(`no module "${t.type}"`);
        if (t.gone) return;
        const rec = await mount({ id: t.id, key: thingKey(owner, t.id, t.type), type: t.type,
          thing: { part: t.part, open: () => open === t.id && !hidden, now: (say) => { t.said = { ...say }; if (!t.gone) scene?.setThing?.(t.id, t.said); } } }, t.box);
        if (t.gone) { unmount(rec); return; }             // the piece was taken out while its module was loading
        t.rec = rec;
        if (hidden) rec?.instance?.onHide?.(); else rec?.instance?.onShow?.();
      } catch (err) {
        console.error('room things:', t.type, err);
        t.box.textContent = 'This could not be opened here.';
      }
    })();
    return t.starting;
  }
  const resized = (t) => { try { t.rec?.instance?.onResize?.(); } catch (err) { console.error('room things: size', err); } };

  return {
    /** The room was drawn: put each module's box in its piece, start new ones that show something, close those that went. */
    sync(next) {
      if (dead) return;
      scene = next || null;
      open = scene?.lifted?.() ?? null;                  // a room drawn again has nothing lifted
      const want = scene?.things?.() || new Map();
      for (const t of [...live.values()]) if (want.get(t.id)?.type !== t.type || (want.get(t.id).part || '') !== t.part) drop(t);
      for (const [id, { type, el, awake, part = '' }] of want) {
        let t = live.get(id);
        if (!t) {
          const box = el.ownerDocument.createElement('div');
          box.className = 'rs-thing';
          t = { id, type, part, box, rec: null, starting: null, said: null, gone: false };
          live.set(id, t);
        }
        if (t.box.parentNode !== el) moveKeeping(el, t.box);
        if (t.said) scene.setThing?.(id, t.said);
        if (awake || THINGS[type]?.face) start(t);
      }
    },
    lift({ id, lifted } = {}) {
      const t = live.get(id);
      if (!t) return;
      open = lifted ? id : open === id ? null : open;
      if (lifted) start(t).then(() => { if (!t.gone) resized(t); });
      resized(t);
    },
    /** The room is off the screen (or back): so are its things. What cannot be seen cannot be turned down. */
    hide(on) { if (hidden === !!on) return; hidden = !!on; for (const t of live.values()) { try { if (hidden) t.rec?.instance?.onHide?.(); else t.rec?.instance?.onShow?.(); } catch (err) { console.error('room things: hide', err); } } },
    scene: () => scene,
    get: (id) => live.get(id) || null,
    ids: () => [...live.keys()],
    /** Its module's own settings, for the piece's options in edit mode: `{ fields, values(), set(patch) }`, or null. */
    rows(id) {
      const t = live.get(id);
      if (!t?.rec?.state || !t.rec.instance) return null;
      const own = (k) => `thing.${k}`;
      const inner = (v = {}) => Object.fromEntries(Object.entries(v).filter(([k]) => k.startsWith('thing.')).map(([k, x]) => [k.slice(6), x]));
      const fields = fieldsFor(getManifest(t.type), t.rec.instance).map((f) => ({ ...f, key: own(f.key),
        ...(typeof f.appliesWhen === 'function' ? { appliesWhen: (v) => f.appliesWhen(inner(v)) } : {}) }));
      return { fields, values: () => { const row = t.rec.state.get?.() || {}; return Object.fromEntries(fields.map((f) => [f.key, row[f.key.slice(6)]])); },
        set: (patch) => { const p = inner(patch); if (Object.keys(p).length) t.rec.state.set?.(p); return Object.keys(p).length > 0; } };
    },
    destroy() { for (const t of [...live.values()]) drop(t); dead = true; scene = null; },
  };
}
