// build_levels.js — BUILD FROM PIECES: THE LEVELS, THE BOX OF PIECES, AND THE PLACES THEY GO (row 2.898, beta). No DOM.
//
// Mike, 2026-12-29: "you only have X amount of pieces. You know, you get so many of this and so many of that. And then maybe after you've
// completed that level, you can get like free build on it".
//
// CHECKED FIRST: build_it.js is the matching game and stays for one switch; brick_sets.js has the spice rack and works out the steps of any
// model; brick_builder.js has the editor and the match. So a level here is only WHICH model. Its box of pieces, its lesson and its places are
// worked out from the model, and any build can be one.

import { GRID, normalizeBuild, footprint, specOf } from './brick_builder.js';
import { setBuild, buildSteps } from './brick_sets.js';
import { modelById } from './brick_models.js';

const level = (id, name, about, build) => Object.freeze({ id, name, what: Object.freeze({ about, build }) });
const model = (id, name, about) => level(id, name, about, () => modelById(`base-${id}`).build);
/**
 * One line a level, from easy to hard: few pieces first, then those where the order matters, then those with something inside. `what.build()` gives a
 * brick_builder.js build, and any of ours (brick_model_plans.js) can be one if it stands with nothing held by its side (brick_models.js standsAlone):
 * a piece here is put down from above.
 *
 * THE SHAPE IS stages.js's, { id, name, what }, and so is what is kept, { at, n, done: { id: { times, best } } } under the same key, so this list can move onto
 * createStages as it is. That file was not on the site yet when this was written (2026-12-29).
 */
export const LEVELS = Object.freeze([
  model('stool', 'Stool', 'Four legs and a seat.'),
  model('chair', 'Chair', 'Four legs, a seat, and a back.'),
  model('lighthouse', 'Lighthouse', 'One piece on another, so the order matters.'),
  model('train', 'Train engine', 'Six wheels, a boiler, a cab, and a roof.'),
  level('spice', 'Spice rack', 'Twelve pockets in three rows, each higher than the one in front.', () => setBuild('spice')),
  model('shelf', 'Bookshelf', 'The lower books go in before the shelf over them.'),
  model('birdcage', 'Bird in a cage', 'The bird goes in before the roof goes on.'),
]);
export const levelById = (id) => LEVELS.find((l) => l.id === id) || LEVELS[0];
export const nextLevel = (id) => LEVELS[LEVELS.findIndex((l) => l.id === id) + 1] || null;

// ---- how far somebody got ----------------------------------------------------------------------------------------------
export const FAR_KEY = 'stages';
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** What a row says: { at, n, done }. `at` is the level somebody is on. A spice rack from when it was the only level still counts. Pure. */
export function farOf(row) {
  const o = isObj(row?.[FAR_KEY]) ? row[FAR_KEY] : {}; const done = isObj(o.done) ? { ...o.done } : {};
  if (row?.done_spice && !done.spice) done.spice = { times: 1, best: null };
  const lone = row?.work_spice || row?.done_spice ? 'spice' : LEVELS[0].id;
  const at = LEVELS.some((l) => l.id === o.at) ? o.at : lone;
  return { at, n: LEVELS.findIndex((l) => l.id === at) + 1, done };
}
export const builtIt = (far, id) => (far.done[id]?.times || 0) > 0;
/** Now on level `id`, and what is kept of the rest. Pure. */
export const farAt = (far, id) => ({ ...far, at: id, n: LEVELS.findIndex((l) => l.id === id) + 1 });
/** Built once more. Nothing is scored, so `best` stays as it was. Pure. */
export const farBuilt = (far, id) => ({ ...farAt(far, id), done: { ...far.done, [id]: { times: (far.done[id]?.times || 0) + 1, best: far.done[id]?.best ?? null } } });

/** The order pieces go in: lowest first, then the front row, then left to right. */
const inOrder = (a, b) => a.y - b.y || b.z - a.z || a.x - b.x;

/** The finished model of a level, without its dowels: on the screen things hold by themselves. */
export function targetOf(level) {
  const b = normalizeBuild(level.what.build());
  const { dowels: _d, ...rest } = b;
  return { ...rest, name: level.name, parts: [...b.parts].sort(inOrder) };
}

/** What makes two pieces the same piece in the box: its part, size and color, however it is turned. */
export const pieceKey = (p) => `${p.part}|${p.w}|${p.l}|${p.h}|${p.colour}`;

/** The box: [{ key, part, w, l, h, colour, title, count }], in the order they are first needed. Pure. */
export function kitOf(parts) {
  const out = new Map();
  for (const p of parts || []) {
    const key = pieceKey(p); const had = out.get(key);
    if (had) had.count += 1;
    else out.set(key, { key, part: p.part, w: p.w, l: p.l, h: p.h, colour: p.colour, title: specOf(p).title, count: 1 });
  }
  return [...out.values()];
}

/** How many of each are still in the box, with these parts in the model: a Map by key. Pure. */
export function kitLeft(kit, parts) {
  const left = new Map(kit.map((k) => [k.key, k.count]));
  for (const p of parts || []) { const k = pieceKey(p); if (left.has(k)) left.set(k, left.get(k) - 1); }
  return left;
}

/**
 * Hold a builder's editor (brick_builder.js createEditor) to the box: nothing goes in that is not left in it. From outside, because the builder
 * has no word for "so many of these" yet. A part taken back or undone is in the box again, since what is left is counted from the model.
 *   onNone()   a put was refused because that piece is used up
 */
export function limitPieces(ed, kit, { onNone = () => {} } = {}) {
  const real = { put: ed.put, ghost: ed.ghost };
  const left = () => kitLeft(kit, ed.get().parts);
  const leftInHand = () => left().get(pieceKey(ed.hand())) || 0;
  const take = (k) => { const { part, w, l, h, colour } = k; ed.setHand({ part, w, l, h, colour, rot: 0, tip: 0 }); return true; };
  /** The next kind there is any of, from the one in the hand. */
  function cycle(dir = 1) {
    const n = left(); const at = kit.findIndex((k) => k.key === pieceKey(ed.hand())); const start = at < 0 && dir < 0 ? 0 : at;
    for (let i = 1; i <= kit.length; i++) {
      const k = kit[((start + i * dir) % kit.length + kit.length) % kit.length];
      if (n.get(k.key) > 0) return k.key === pieceKey(ed.hand()) ? false : take(k);
    }
    return false;
  }
  ed.ghost = () => (leftInHand() > 0 ? real.ghost() : null);
  ed.put = () => { if (leftInHand() > 0) return real.put(); onNone(); return false; };
  ed.cyclePart = cycle;
  // What would make a piece that is not in the box: another size or color, and a copy.
  for (const no of ['resize', 'setSize', 'setColour', 'colourSelected', 'paint', 'copySelected', 'toggleRoad', 'cycleSpace']) ed[no] = () => false;
  return { left, leftInHand, take, cycle };
}

/** How far the model being built stands from the finished one, by the shift most of its pieces agree on. Pure. */
export function shiftOf(target, parts) {
  const votes = new Map(); let best = [0, 0]; let most = 0;
  for (const p of parts || []) for (const t of target) {
    if (pieceKey(p) !== pieceKey(t) || p.y !== t.y || p.rot !== t.rot || (p.tip || 0) !== (t.tip || 0)) continue;
    const k = `${p.x - t.x},${p.z - t.z}`; const n = (votes.get(k) || 0) + 1; votes.set(k, n);
    // As good as another: the one that has not moved, so an even start stays put.
    if (n > most || (n === most && k === '0,0')) { most = n; best = [p.x - t.x, p.z - t.z]; }
  }
  return best;
}

const columnOf = (p) => { const f = footprint(p); return `${p.x},${p.z},${f.w},${f.d}`; };
/**
 * The places to offer for the piece in the hand: every place in the finished model where a piece this wide and deep stands, whatever its height,
 * that does not have as many yet. So the right ones are among them and nothing says which: that is the building. Front row first, left to right.
 * [{ x, z, rot, tip }] in mm. Pure.
 */
export function placesFor(target, parts, hand, floor = null) {
  const shapes = new Map();
  for (const t of target) if (pieceKey(t) === pieceKey(hand)) { const f = footprint(t); shapes.set(`${f.w},${f.d}`, { rot: t.rot, tip: t.tip || 0 }); }
  const [dx, dz] = shiftOf(target, parts);
  const have = new Map(); for (const p of parts || []) { const k = columnOf(p); have.set(k, (have.get(k) || 0) + 1); }
  const want = new Map();
  for (const t of target) {
    const f = footprint(t); const shape = shapes.get(`${f.w},${f.d}`); if (!shape) continue;
    const at = { ...t, x: t.x + dx, z: t.z + dz }; const k = columnOf(at);
    if (!want.has(k)) want.set(k, { n: 0, w: f.w, d: f.d, spot: { x: at.x, z: at.z, ...shape } });
    want.get(k).n += 1;
  }
  return [...want].filter(([k, v]) => v.n > (have.get(k) || 0) && v.spot.x >= 0 && v.spot.z >= 0
    && (!floor || (v.spot.x + v.w <= floor.w && v.spot.z + v.d <= floor.d)))
    .map(([, v]) => v.spot).sort((a, b) => b.z - a.z || a.x - b.x);
}

/** The lesson: how it goes together, a step at a time. [{ n, of, ids, words }]. A piece is called what the box calls it: the steps' own words are for
 *  printing, where a brick lying down is the same print as one standing. Pure. */
export function lessonOf(target) {
  const steps = buildSteps(target);
  return steps.map((s, i) => ({ n: s.n, of: steps.length, ids: s.ids,
    words: `Step ${s.n} of ${steps.length}. ${i ? 'Add' : 'Start with'}: ${kitOf(target.parts.filter((p) => s.ids.includes(p.id))).map((k) => `${k.count} × ${k.title}`).join('; ')}.` }));
}

/** "12 of 18 pieces are where they go." from matchBuilds. Pure. */
export const progressWords = (m) => (m.same ? 'Every piece is where it goes.' : `${m.right} of ${m.total} pieces ${m.right === 1 ? 'is' : 'are'} where ${m.right === 1 ? 'it goes' : 'they go'}.`);
export { GRID };
