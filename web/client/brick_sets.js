// brick_sets.js — SETS TO PRINT AND PUT TOGETHER, AND THE STEPS FOR ANY MODEL. No DOM.
//
// Mike, 2026-12-25: "I would lean more towards sets where it's like, okay, you can take these pieces and build a shelf or a box."
// So a set is PIECES and not one merged object: it can be added to, taken apart, and any piece printed again.
//
// A set is a brick_builder.js build with its dowels chosen, so the builder opens it, brick_joints.js counts it, and a person can
// change it. The STEPS are worked out from the build (`buildSteps`) and not written by hand: they fit whatever it is changed to,
// and work for a model nobody made a set of.
//
// WHAT A SET IS HELD TO (dev/brick_sets_test.html): only pieces that already have a CAD design; every one fits a 180 mm plate, the
// size of a small printer; with its dowels it is one object; and no pair of touching pieces is left without a dowel.
// NOT CLAIMED: how much a set holds. Nobody has printed one, so `about` says what it is for and that it is not tried yet.

import { GRID, newId, normalizeBuild, worldSockets, specOf, buildSvg, viewFrom } from './brick_builder.js';
import { dowelPlan } from './brick_joints.js';

const cell = (n) => n * GRID;
/** A part in cells across and back, its height and how far up in mm. */
const at = (part, x, z, w, l, h, y, colour) => ({ part, x: cell(x), z: cell(z), w: cell(w), l: cell(l), h, y, rot: 0, colour });

/**
 * A shelf two boards of 160 wide. WHY THE 10 mm PLATE: a dowel goes 5 mm into each piece, so a 5 mm board has room for the one
 * from below OR the one from above, and the 10 mm one takes both. The middle posts are 80 wide and stand half on each board:
 * that is what joins the two sides, since the boards' edges have no holes.
 */
function shelf({ spaces = 2, tall = 120 } = {}) {
  const out = [];
  const boards = (y) => out.push(at('baseplate', 0, 0, 4, 4, 10, y, 'theme2'), at('baseplate', 4, 0, 4, 4, 10, y, 'theme2'));
  boards(0);
  for (let s = 0; s < spaces; s++) {
    const y = 10 + s * (tall + 10);
    for (const z of [0, 3]) out.push(at('brick', 0, z, 1, 1, tall, y, 'theme1'), at('brick', 3, z, 2, 1, tall, y, 'theme1'), at('brick', 7, z, 1, 1, tall, y, 'theme1'));
    boards(y + tall);
  }
  return out;
}

export const SETS = Object.freeze({
  shelf: Object.freeze({ label: 'A shelf', name: 'Shelf', parts: () => shelf(),
    about: 'Open at the front and the back, with two spaces 120 mm tall. For light things on a desk or a counter. Nobody has printed one yet, so try it with something that does not break.' }),
});
export const SET_IDS = Object.freeze(Object.keys(SETS));

/** A set as a new build of its own, its dowels in, or null. */
export function setBuild(id) {
  const s = SETS[id];
  if (!s) return null;
  const parts = s.parts().map((p, i) => ({ id: `p${i + 1}`, ...p, x: p.x + GRID, z: p.z + GRID }));
  const need = (k, side) => Math.max(...parts.map((p) => p[k] + p[side])) + GRID;
  return normalizeBuild({ id: newId(), name: s.name, floor: { w: need('x', 'w'), d: need('z', 'l') }, dowels: { mode: 'practical' }, parts });
}

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/**
 * How to put a build together, from the bottom up: a step for each height that pieces start at.
 * [{ n, ids, pieces: [{ title, count }], dowels, holes: [{ key, pid, i }], words }]. `holes` are the ones in pieces already there
 * that get a dowel. Dowels between two pieces of the same step are counted in it. Pure.
 */
export function buildSteps(build, plan = dowelPlan(build)) {
  const parts = build?.parts || [];
  const heights = [...new Set(parts.map((p) => p.y))].sort((a, b) => a - b);
  const stepOf = new Map(parts.map((p) => [p.id, heights.indexOf(p.y)]));
  const inUse = plan.joints.filter((j) => plan.on.has(j.key));
  return heights.map((y, k) => {
    const mine = parts.filter((p) => p.y === y);
    const count = new Map();
    for (const p of mine) { const t = specOf(p).title; count.set(t, (count.get(t) || 0) + 1); }
    const pieces = [...count].map(([title, n]) => ({ title, count: n }));
    const now = inUse.filter((j) => Math.max(stepOf.get(j.a), stepOf.get(j.b)) === k);
    const holes = now.filter((j) => stepOf.get(j.a) !== stepOf.get(j.b)).map((j) => (stepOf.get(j.a) < k ? { key: j.key, pid: j.a, i: j.ai } : { key: j.key, pid: j.b, i: j.bi }));
    const list = pieces.map((q) => `${q.count} × ${q.title}`).join(', ');
    const within = now.length - holes.length;
    const words = `${holes.length ? `Push ${plural(holes.length, 'dowel')} into the marked holes. Then press on` : k ? 'Add' : 'Start with'}: ${list}.`
      + (within ? ` Join these to each other with ${plural(within, 'dowel')}.` : '');
    return { n: k + 1, ids: mine.map((p) => p.id), pieces, dowels: now.length, holes, words };
  });
}

const DONE = '#c9c4b4';   // what is already there: one quiet gray in every theme, so the new pieces are the ones with a color
/** A step's two pictures as SVG text: `before`, what is there with the holes marked (null when no hole is), and `after`. Pure. */
export function stepPictures(build, steps, k) {
  const step = steps[k];
  if (!step) return null;
  const had = new Set(steps.slice(0, k).flatMap((s) => s.ids)); const mine = new Set(step.ids);
  // Every picture is framed by the whole model, so nothing moves or changes size from one step to the next.
  const all = viewFrom(build.parts, build.floor, 0);
  const [frame] = /viewBox="[^"]*"/.exec(buildSvg(all.parts, { floor: all.floor }));
  const draw = (keep, colour, marks, title) => {
    const parts = all.parts.filter((p) => keep(p.id));
    const svg = buildSvg(parts.map((p) => ({ ...p, colour: colour(p) })), { floor: all.floor, sockets: true, title,
      marks: marks && marks.map((m) => ({ ...m, on: true, lit: false, ...worldSockets(parts.find((p) => p.id === m.pid))[m.i] })) });
    return svg.replace(/viewBox="[^"]*"/, frame);
  };
  return {
    before: step.holes.length ? draw((id) => had.has(id), (p) => p.colour, step.holes, `Step ${step.n}: where the dowels go`) : null,
    after: draw((id) => had.has(id) || mine.has(id), (p) => (mine.has(p.id) ? p.colour : DONE), null, `Step ${step.n}: how it looks after`),
  };
}

/** The steps as plain text, to copy or print. */
export const stepsText = (steps) => steps.map((s) => `${s.n}. ${s.words.replace('the marked holes', 'the holes')}`).join('\n');
