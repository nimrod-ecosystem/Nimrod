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
// HALF SIZE IS NOT HERE, and here is why. A cell of 20 mm needs a 20 mm brick with a smaller hole and a smaller dowel, and there is no design for either
// (nimrod_bricks.py: "each a multiple of 40 mm"). `sizesFor` says so with `made: false` and does not offer pieces nobody can print.
// AGAINST DOUBLING: twice the size is eight times the plastic. `litres` is the space the pieces take up, not the filament: that depends on the infill.
import { GRID } from './brick_builder.js';
import { FLAT_T } from './brick_parts.js';
import { dowelPlan, piecesHeld } from './brick_joints.js';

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
 * `made`: whether there are pieces for it; `near`: the made one closest to `want` mm. Closest by how many times bigger or smaller, since each size is twice the last. Pure.
 */
export function sizesFor(parts, want = 0, { upTo = 4 } = {}) {
  const long = Math.max(...['x', 'z', 'y'].map((a, i) => Math.max(...parts.map((p) => p[a] + p[['w', 'l', 'h'][i]])) - Math.min(...parts.map((p) => p[a]))));
  const rows = [];
  for (let t = 0.5; t <= upTo; t *= 2) rows.push({ times: t, cell: GRID * t, long: long * t, made: t >= 1, near: false });
  if (want > 0) rows.filter((r) => r.made).reduce((a, b) => (Math.abs(Math.log(b.long / want)) < Math.abs(Math.log(a.long / want)) ? b : a)).near = true;
  return rows;
}
