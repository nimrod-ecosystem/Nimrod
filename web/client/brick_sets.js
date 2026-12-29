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

import { GRID, newId, normalizeBuild, footprint, worldSockets, buildSvg, viewFrom } from './brick_builder.js';
import { dowelPlan, printPieces } from './brick_joints.js';
import { printable } from './brick_print.js';
import { STRANDED_BUILDINGS, buildingParts, lookOf } from './stranded_buildings.js';
import { ERAS } from './stranded.js';

const cell = (n) => n * GRID;
/** A part in cells across and back, its height and how far up in mm. */
const at = (part, x, z, w, l, h, y, colour) => ({ part, x: cell(x), z: cell(z), w: cell(w), l: cell(l), h, y, rot: 0, colour });

/**
 * A shelf two boards of 160 wide. WHY THE 10 mm PLATE: a dowel goes 5 mm into each piece, so a 5 mm board has room for the one
 * from below OR the one from above, and the 10 mm one takes both. The middle post is 80 wide and stands half on each board:
 * that is what joins the two sides, since the boards' edges have no holes. ONLY AT THE BACK: Mike, 2026-12-25, "I would get rid of the 2
 * in the front ... so that the rack is more accessible". Against it, his words too: "less connection in between", so light things.
 */
function shelf({ spaces = 2, tall = 120 } = {}) {
  const out = [];
  const boards = (y) => out.push(at('baseplate', 0, 0, 4, 4, 10, y, 'theme2'), at('baseplate', 4, 0, 4, 4, 10, y, 'theme2'));
  boards(0);
  for (let s = 0; s < spaces; s++) {
    const y = 10 + s * (tall + 10);
    for (const [x, z, w] of [[0, 0, 1], [3, 0, 2], [7, 0, 1], [0, 3, 1], [7, 3, 1]]) out.push(at('brick', x, z, w, 1, tall, y, 'theme1'));
    boards(y + tall);
  }
  return out;
}

/**
 * Pockets in three rows, each 40 higher than the one in front, so every label shows. ONE POCKET A JAR, argued: long trays would be fewer
 * pieces, but this short box is one the CAD side already makes, and a jar cannot slide along. The risers stand under the ends and the
 * middle, not under everything: about half the plastic.
 */
function spiceRack({ rows = 3 } = {}) {
  const out = [];
  for (let r = 0; r < rows; r++) {
    const z = (rows - 1 - r) * 2; const up = cell(r);
    if (r) out.push(at('brick', 0, z, 1, 2, up, 0, 'theme1'), at('brick', 3, z, 2, 2, up, 0, 'theme1'), at('brick', 7, z, 1, 2, up, 0, 'theme1'));
    for (let i = 0; i < 4; i++) out.push(at('box4', i * 2, z, 2, 2, 40, up, 'theme2'));
  }
  return out;
}
/** Tall pots along the back for pens, short trays in front for small things. */
const deskOrganizer = () => [0, 1, 2].flatMap((i) => [at('box4', i * 2, 0, 2, 2, 80, 0, 'theme1'), at('box4', i * 2, 2, 2, 2, 40, 0, 'theme2')]);
/** Boxes on their sides, open to the front. ON THEIR SIDES because an open box's rim has no holes, and its walls and floor do. */
const FRONT = 3;   // the tip that turns a box's open top to the front (brick_builder.js TIP)
const cubbies = () => [0, 1].flatMap((up) => [0, 1].map((i) => ({ ...at('box4', i * 4, 0, 4, 4, 160, up * 160, up === i ? 'theme1' : 'theme2'), tip: FRONT })));

/** The storehouse of China under the Han from Stranded in Time (row 2.883), up on its feet: the first of the game's buildings as a set. 180: the small printer above. */
const storehouse = () => printable(buildingParts('store', lookOf(ERAS.find((e) => e.id === 'han'))), { bed: 180, ground: STRANDED_BUILDINGS.store });

const UNTRIED = 'Nobody has printed one yet, so try it with something that does not break.';
export const SETS = Object.freeze({
  shelf: Object.freeze({ label: 'A shelf', name: 'Shelf', parts: () => shelf(),
    about: `Open all the way across the front, with two spaces 120 mm tall. For light things on a desk or a counter. ${UNTRIED}` }),
  spice: Object.freeze({ label: 'A spice rack', name: 'Spice rack', parts: () => spiceRack(),
    about: `Twelve pockets in three rows, each higher than the one in front. For light jars up to 50 mm across. ${UNTRIED}` }),
  desk: Object.freeze({ label: 'A desk organizer', name: 'Desk organizer', parts: deskOrganizer,
    about: `Three tall pots and three short trays, for pens and other light things. Add another pot or tray to any side. ${UNTRIED}` }),
  boxes: Object.freeze({ label: 'Stacking boxes', name: 'Stacking boxes', parts: cubbies,
    about: `Four boxes open at the front, 160 mm each way, for light things. Add more beside them or on top. ${UNTRIED}` }),
  storehouse: Object.freeze({ label: 'A storehouse', name: 'Storehouse', parts: storehouse,
    about: `The storehouse of Han China from Stranded in Time, 280 mm wide. A model to look at, or for a light toy town. ${UNTRIED}` }),
});
export const SET_IDS = Object.freeze(Object.keys(SETS));

/** A set as a new build of its own, its dowels in, or null. */
export function setBuild(id) {
  const s = SETS[id];
  if (!s) return null;
  const parts = s.parts().map((p, i) => ({ id: `p${i + 1}`, ...p, x: p.x + GRID, z: p.z + GRID }));
  const need = (k, side) => Math.max(...parts.map((p) => p[k] + footprint(p)[side])) + GRID;
  return normalizeBuild({ id: newId(), name: s.name, floor: { w: need('x', 'w'), d: need('z', 'd') }, dowels: { mode: 'practical' }, parts });
}

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/**
 * How to put a build together, from the bottom up: a step for each height that pieces start at.
 * [{ n, ids, pieces: [{ title, count }], dowels, holes: [{ key, pid, i }], sides: [{ key, pid, i }], words }]. `holes` are the ones in
 * pieces already there that get a dowel, `sides` the ones between two pieces of this step. Pure.
 */
export function buildSteps(build, plan = dowelPlan(build)) {
  const parts = build?.parts || [];
  // A piece lying down is the same print: call it what the print list calls it (brick_joints.js: its first one's title).
  // A merged one goes on whole, where its lowest part does.
  const called = new Map(); const all = printPieces(build).map((q) => ({ ...q, y: Math.min(...q.parts.map((p) => p.y)) }));
  for (const q of all) if (!called.has(q.id)) called.set(q.id, q.title);
  const heights = [...new Set(all.map((q) => q.y))].sort((a, b) => a - b);
  const stepOf = new Map(all.flatMap((q) => q.parts.map((p) => [p.id, heights.indexOf(q.y)])));
  const inUse = plan.joints.filter((j) => plan.on.has(j.key));
  return heights.map((y, k) => {
    const mine = parts.filter((p) => stepOf.get(p.id) === k);
    const count = new Map();
    for (const q of all.filter((o) => o.y === y)) { const t = called.get(q.id); count.set(t, (count.get(t) || 0) + 1); }
    const pieces = [...count].map(([title, n]) => ({ title, count: n }));
    const now = inUse.filter((j) => Math.max(stepOf.get(j.a), stepOf.get(j.b)) === k);
    const holes = now.filter((j) => stepOf.get(j.a) !== stepOf.get(j.b)).map((j) => (stepOf.get(j.a) < k ? { key: j.key, pid: j.a, i: j.ai } : { key: j.key, pid: j.b, i: j.bi }));
    const list = pieces.map((q) => `${q.count} × ${q.title}`).join(', ');
    const sides = now.filter((j) => stepOf.get(j.a) === stepOf.get(j.b)).map((j) => ({ key: j.key, pid: j.a, i: j.ai }));
    const words = `${holes.length ? `Push ${plural(holes.length, 'dowel')} into the marked holes. Then press on` : k ? 'Add' : 'Start with'}: ${list}.`
      + (sides.length ? ` Join these to each other with ${plural(sides.length, 'dowel')}${holes.length ? '' : ', in the marked holes'}.` : '');
    return { n: k + 1, ids: mine.map((p) => p.id), pieces, dowels: now.length, holes, sides, words };
  });
}

const DONE = '#c9c4b4';   // what is already there: one quiet gray in every theme, so the new pieces are the ones with a color
/** A step's pictures as SVG text: `before`, what is there with the holes marked; `join`, the holes between this step's own pieces (each
 *  null when there are none); and `after`. Pure. */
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
    join: step.sides.length ? draw((id) => had.has(id) || mine.has(id), (p) => p.colour, step.sides, `Step ${step.n}: where the new pieces join each other`) : null,
    after: draw((id) => had.has(id) || mine.has(id), (p) => (mine.has(p.id) ? p.colour : DONE), null, `Step ${step.n}: how it looks after`),
  };
}

/** The steps as plain text, to copy or print. */
export const stepsText = (steps) => steps.map((s) => `${s.n}. ${s.words.replace(', in the marked holes', '').replace('the marked holes', 'the holes')}`).join('\n');
