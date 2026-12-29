// brick_print.js — A MODEL MADE READY TO PRINT AS SEPARATE NIMROD PIECES, AT THE SIZE YOU WANT. No DOM.
//
// Mike, 2026-12-29: "Are these made like so you could build them out of actual Nimrod bricks ... all the scales are just you double everything" ... "if you
// want the overall thing to be about 200 millimeters or whatever, then it would show you which size pieces to build for that."
//
// CHECKED FIRST (register.py --find brick, scale, print; grep): brick_joints.js lists the pieces and dowels of a model as it is, and brick_merge.js makes it one solid.
// Neither changes its size, cuts a piece that is too long, or gives it a base. Both are used after this one, on what it returns.
//
// WHAT IT DOES, for any model of plain bricks and ground plates:
//   the size    every length times 1, 2, 4 ... The holes stay 10 mm and 40 mm apart, so the same dowels fit: a brick twice the size has four holes where it had one.
//   the cut     a piece longer than the build plate is cut in two or more on the 40 mm lines, one layer's cut not above the last one's where it can help it
//   the base    10 mm plates under all of it. Things that only stand beside each other (a fence, a row of corn) have nothing else to hold them together.
//               Two layers of them where one cannot be joined up
//
// NOTHING SMALLER THAN A 40 mm BRICK, and here is why. `halfOf` halves a model whose cells go in twos. For any other, a cell of 20 mm needs a 20 mm brick with a smaller hole and a smaller dowel, and there is no design for either
// (nimrod_bricks.py: "each a multiple of 40 mm"). `sizesFor` says so with `made: false` and does not offer pieces nobody can print.
// AGAINST DOUBLING: twice the size is eight times the plastic. `litres` is the space the pieces take up, not the filament: that depends on the infill.
import { GRID, MAX_PARTS, FLOOR_MAX, cleanName, worldBoxes } from './brick_builder.js';
import { FLAT_T } from './brick_parts.js';
import { dowelPlan, piecesHeld } from './brick_joints.js';
import { holdUp, buildFrom } from './brick_models.js';

/** Whether this can work on it: bricks as they stand, and plates on the ground. */
export const canPrint = (parts) => parts.length > 0 && parts.every((p) => !p.rot && !p.tip && !p.fine && (p.part === 'brick' || (p.part === 'baseplate' && p.y === 0)));

/** `n` cells in as few lengths of at most `most` as will do, as even as can be, the longer ones first, or last when `late`. */
function lengths(n, most, late) {
  const k = Math.ceil(n / most), out = Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
  return late ? out.reverse() : out;
}
/** `n` cells in lengths of `most`, the first one `first` long: for the base, whose joins can be moved. */
function run(n, most, first) {
  const out = [];
  for (let left = n, next = Math.min(first, n); left > 0; next = Math.min(most, left)) { out.push(next); left -= next; }
  return out;
}
const starts = (list) => list.map((_, i) => list.slice(0, i).reduce((a, b) => a + b, 0));

/** The space a model takes up, in whole and tenth liters. Pure. */
export const litres = (parts) => Math.round(parts.reduce((s, p) => s + p.w * p.l * p.h, 0) / 1e5) / 10;

/**
 * The parts to print for a model, or null when it has parts this cannot do. `times`: 1, 2, 4 ... `bed`: the build plate, mm. `ground` { w, d }: how much base,
 * in the model's own cells (default: what the model covers). Pure.
 */
export function printable(parts, { times = 1, bed = 256, ground = null, baseColour = '#8d8a6a' } = {}) {
  const most = Math.floor(bed / GRID);
  if (!canPrint(parts) || most < 1 || !Number.isInteger(times) || times < 1) return null;
  const pieces = [];
  for (const p of parts) {
    const thin = p.part === 'baseplate', w = (p.w * times) / GRID, d = (p.l * times) / GRID, h = thin ? 1 : (p.h * times) / GRID;
    const late = Math.round(p.y / GRID) % 2 === 1;
    const [ws, ds, hs] = [lengths(w, most, late), lengths(d, most, late), lengths(h, most, false)];
    const [xs, zs, ys] = [starts(ws), starts(ds), starts(hs)];
    ws.forEach((pw, i) => ds.forEach((pd, j) => hs.forEach((ph, k) => pieces.push({ part: p.part, w: pw * GRID, l: pd * GRID, h: thin ? p.h : ph * GRID,
      x: p.x * times + xs[i] * GRID, y: p.y * times + ys[k] * GRID + FLAT_T, z: p.z * times + zs[j] * GRID, rot: 0, colour: p.colour }))));
  }
  if (pieces.length > MAX_PARTS) return null;      // before the slow part: the builder would leave the rest out
  const far = (a, s) => Math.max(...parts.map((p) => p[a] + p[s])) / GRID;
  const gw = (ground?.w || far('x', 'w')) * times, gd = (ground?.d || far('z', 'l')) * times;
  const tiles = (a, b, y) => {
    const ws = run(gw, most, a), ds = run(gd, most, b), xs = starts(ws), zs = starts(ds);
    return ws.flatMap((w, i) => ds.map((d, j) => ({ part: 'baseplate', w: w * GRID, l: d * GRID, h: FLAT_T, x: xs[i] * GRID, y, z: zs[j] * GRID, rot: 0, colour: baseColour })));
  };
  const number = (list) => list.map((p, i) => ({ id: `p${i + 1}`, ...p }));
  const held = (list) => piecesHeld({ parts: list }, dowelPlan({ parts: list }, { mode: 'practical' }));
  // The base's own joins have no holes across them, so something above has to stand on both sides of each. Move the joins until it does.
  for (let a = Math.min(most, gw); a > 0; a--) for (let b = Math.min(most, gd); b > 0; b--) {
    const all = number([...tiles(a, b, 0), ...pieces]);
    if (held(all) === 1) return all;
  }
  // Nowhere to put them (a wide open yard): a second base under the first, its joins half a plate along.
  const half = Math.max(1, Math.floor(most / 2));
  return number([...tiles(half, half, 0), ...[...tiles(most, most, 0), ...pieces].map((p) => ({ ...p, y: p.y + FLAT_T }))]);
}

/**
 * The sizes a model comes in, smallest first: [{ times, cell, long, made, near }]. `cell`: how big one of its cells is, mm; `long`: its longest side, mm;
 * `made`: whether there are pieces for it (`half`: this model halves; `fits`: which sizes go in); `near`: the made one closest to `want` mm. Closest by how many times bigger or smaller, since each size is twice the last. Pure.
 */
export function sizesFor(parts, want = 0, { upTo = 4, half = false, fits = () => true } = {}) {
  const long = Math.max(...['x', 'z', 'y'].map((a, i) => Math.max(...parts.map((p) => p[a] + p[['w', 'l', 'h'][i]])) - Math.min(...parts.map((p) => p[a]))));
  const rows = [];
  for (let t = 0.5; t <= upTo; t *= 2) rows.push({ times: t, cell: GRID * t, long: long * t, made: t >= 1 ? fits(t) : half, near: false });
  const made = rows.filter((r) => r.made);
  if (want > 0 && made.length) made.reduce((a, b) => (Math.abs(Math.log(b.long / want)) < Math.abs(Math.log(a.long / want)) ? b : a)).near = true;
  return rows;
}

/**
 * A model from the builder as this file wants it: { parts, ground }, from its own corner, turned bricks written as they lie, and a base it already has taken off
 * (its size kept), so a model made here can be made bigger again. Null when a part cannot be done: brackets, boxes, shelves of plates, bricks off the grid. Pure.
 */
export function plainOf(build) {
  const parts = build?.parts || [];
  if (!parts.length || parts.some((p) => p.part !== 'brick' && p.part !== 'baseplate')) return null;
  const all = parts.map((p) => { const [b] = worldBoxes(p); return { part: p.part, w: b.x1 - b.x0, l: b.z1 - b.z0, h: b.y1 - b.y0, x: b.x0, y: b.y0, z: b.z0, rot: 0, colour: p.colour }; });
  const low = Math.min(...all.filter((p) => p.part === 'brick').map((p) => p.y)), up = Number.isFinite(low) ? low : 0;      // what the bricks stand on is the base
  const [x0, z0] = ['x', 'z'].map((a) => Math.min(...all.map((p) => p[a])));
  const ground = { w: (Math.max(...all.map((p) => p.x + p.w)) - x0) / GRID, d: (Math.max(...all.map((p) => p.z + p.l)) - z0) / GRID };
  const list = all.filter((p) => p.part === 'brick' || p.y >= up).map((p) => ({ ...p, x: p.x - x0, y: p.y - up, z: p.z - z0 }));
  const whole = (n) => Number.isInteger(n / GRID);
  const ok = list.every((p) => [p.x, p.z, p.w, p.l].every(whole) && (p.part === 'brick' ? whole(p.y) && whole(p.h) : p.y === 0 && p.h <= FLAT_T));
  return ok && canPrint(list) ? { parts: list, ground } : null;
}

/**
 * A plain model at half its size, or null when it will not halve onto the 40 mm grid. Looked at cell by cell and not piece by piece, so one that was made bigger here
 * and cut on the way goes back to what it was: every block of two cells each way has to be all one color or all empty. Pieces of one color side by side come back joined. Pure.
 */
export function halfOf({ parts, ground }) {
  if (ground.w % 2 || ground.d % 2) return null;
  const cells = new Map(), key = (x, y, z) => `${x},${y},${z}`;
  for (const p of parts) {
    const flat = p.part !== 'brick', [x, z, w, d] = [p.x, p.z, p.w, p.l].map((n) => n / GRID), [y, h] = flat ? [-1, 1] : [p.y / GRID, p.h / GRID];      // plates on a level of their own
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) for (let k = 0; k < h; k++) cells.set(key(x + i, y + k, z + j), `${flat ? p.h : 0}|${p.colour}`);
  }
  const small = new Map();
  for (const [at, what] of cells) {
    const [x, y, z] = at.split(',').map(Number), flat = y < 0, [a, b, c] = [x >> 1, flat ? -1 : y >> 1, z >> 1];
    if (small.has(key(a, b, c))) continue;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < (flat ? 1 : 2); k++) if (cells.get(key(a * 2 + i, flat ? -1 : b * 2 + k, c * 2 + j)) !== what) return null;
    small.set(key(a, b, c), what);
  }
  // Back into pieces: from each corner, as far to the right as it goes, then to the front, then up.
  const out = [], order = [...small.keys()].map((k) => k.split(',').map(Number)).sort((p, q) => p[1] - q[1] || p[2] - q[2] || p[0] - q[0]);
  for (const [x, y, z] of order) {
    const what = small.get(key(x, y, z));
    if (what === undefined) continue;
    const same = (i, k, j) => small.get(key(x + i, y + k, z + j)) === what, all = (w, h, d) => { for (let i = 0; i < w; i++) for (let k = 0; k < h; k++) for (let j = 0; j < d; j++) if (!same(i, k, j)) return false; return true; };
    let w = 1, d = 1, h = 1;
    while (same(w, 0, 0)) w++;
    while (all(w, 1, d + 1)) d++;
    while (y >= 0 && all(w, h + 1, d)) h++;
    for (let i = 0; i < w; i++) for (let k = 0; k < h; k++) for (let j = 0; j < d; j++) small.delete(key(x + i, y + k, z + j));
    const [thick, colour] = what.split('|');
    out.push({ part: y < 0 ? 'baseplate' : 'brick', w: w * GRID, l: d * GRID, h: y < 0 ? Number(thick) : h * GRID, x: x * GRID, y: Math.max(0, y) * GRID, z: z * GRID, rot: 0, colour });
  }
  return { parts: out, ground: { w: ground.w / 2, d: ground.d / 2 } };
}

/** Whether a plain model at `times` its size goes in the builder: on its floor with a cell all round (buildFrom), and in as many pieces as a model holds. */
function goesIn({ parts, ground }, times, bed) {
  const most = Math.floor(bed / GRID), cut = (mm) => Math.ceil((mm * times) / GRID / most);
  const pieces = parts.reduce((n, p) => n + cut(p.w) * cut(p.l) * (p.part === 'brick' ? cut(p.h) : 1), cut(ground.w * GRID) * cut(ground.d * GRID));
  return Math.max(ground.w, ground.d) * times <= FLOOR_MAX - 2 && pieces <= MAX_PARTS;
}

/** The sizes for a model from the builder, as `sizesFor` gives them, less the ones that are too big for it; or null when it cannot be done. Pure. */
export function sizesOf(build, want = 0, { bed = 256 } = {}) {
  const plain = plainOf(build);
  if (!plain) return null;
  const { parts, ground } = plain;
  return sizesFor([...parts, { x: 0, y: 0, z: 0, w: ground.w * GRID, l: ground.d * GRID, h: 0 }], want, { half: !!halfOf(plain), fits: (t) => goesIn(plain, t, bed) });
}

/** A model from the builder at `times` its size (a half, 1, 2, 4), cut for the build plate, with its base and dowels: a build of its own, or null (too big, or it cannot be done). Pure. */
export function buildAt(build, times, { bed = 256 } = {}) {
  const whole = plainOf(build), plain = whole && times === 0.5 ? halfOf(whole) : whole, by = times === 0.5 ? 1 : times;
  if (!plain || !goesIn(plain, by, bed)) return null;
  const parts = printable(plain.parts, { times: by, bed, ground: plain.ground });
  const held = parts && parts.length <= MAX_PARTS ? holdUp(parts) : null;
  if (!held || held.loose.length) return null;
  const long = sizesOf(build, 0, { bed }).find((r) => r.times === times)?.long, name = cleanName(build.name).replace(/, \d+ mm$/, '').slice(0, 48);     // 48: room for the size in the builder's 60
  return { ...buildFrom(held.parts, long ? `${name}, ${long} mm` : name), dowels: { mode: 'practical', own: [] } };
}
