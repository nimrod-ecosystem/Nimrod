// brick_from_shape.js — A 3D FILE (STL) MADE INTO NIMROD BRICKS. No DOM.
//
// Mike, 2026-12-25, on Claude's 3D Builds and on base models for games: "We could also have like real chairs and real
// things." 3D Builds, every CAD program and every site of printable models give an STL file. This reads one, sees which 40 mm
// cells it fills, and builds those from as few bricks as it easily can. The result is an ordinary model: paint it, print it.
//
//   * WHICH CELLS ARE FULL: a line straight up through a cell crosses the shape's skin an even number of times below it when
//     the cell is outside, odd when inside. Lines at sixteen places in each cell are asked, and at four heights, so a chair's
//     thin legs are found: a cell counts when `fill` of those 64 points are inside. ARGUED at 0.2: a leg half a cell thick
//     fills a quarter of one. AGAINST a low number: everything comes out a little fat. Too fat reads better than missing legs.
//   * WHAT IT CANNOT DO, AND SAYS: colors (an STL has none), parts thinner than about a third of a cell, and pieces that do not
//     touch the rest once they are blocks (left out, counted in `left`).
//   * STL files are drawn with Z up; `up: 'y'` is for the ones that are not.

import { GRID, MAX_PARTS, normalizeColour } from './brick_builder.js';
import { holdUp, buildFrom, PLAN_LONGEST } from './brick_models.js';

/** Sizes offered: how many cells the longest side is. 24 is where a solid shape nears the most bricks a model may have. */
export const SHAPE_SIZES = Object.freeze([6, 8, 12, 16, 24]);
/** A file bigger than this is not read: 60 MB is over a million triangles, which would hold up a small computer. */
export const SHAPE_MAX_BYTES = 60e6;

/** An STL file's triangles (9 numbers each), or null when it is not one. `buf`: ArrayBuffer. Pure. */
export function readStl(buf) {
  if (!buf || buf.byteLength < 15) return null;
  const v = new DataView(buf);
  const n = buf.byteLength >= 84 ? v.getUint32(80, true) : 0;
  let out = null;
  if (n && buf.byteLength >= 84 + n * 50 && buf.byteLength < 84 + (n + 1) * 50 + 512) {     // binary: its length says so
    out = new Float64Array(n * 9);
    for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) out[i * 9 + k] = v.getFloat32(84 + i * 50 + 12 + k * 4, true);
  } else {
    const text = new TextDecoder().decode(buf);
    if (!/^\s*solid\b/i.test(text)) return null;
    const nums = [];
    for (const m of text.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/gi)) nums.push(Number(m[1]), Number(m[2]), Number(m[3]));
    if (!nums.length || nums.length % 9) return null;
    out = Float64Array.from(nums);
  }
  return out.every(Number.isFinite) ? out : null;
}

/** Which cells a shape fills: { N: [x, y, z], full: Uint8Array } with y up, the longest side `cells` long. Pure. */
export function cellsOf(tris, { cells = 12, fill = 0.2, up = 'z' } = {}) {
  // The builder's way round: x right, y up, z toward the front. A Z-up file's front is its low y.
  const at = up === 'z' ? (o) => [tris[o], tris[o + 2], -tris[o + 1]] : (o) => [tris[o], tris[o + 1], tris[o + 2]];
  const lo = [Infinity, Infinity, Infinity]; const hi = [-Infinity, -Infinity, -Infinity];
  for (let o = 0; o < tris.length; o += 3) at(o).forEach((c, k) => { lo[k] = Math.min(lo[k], c); hi[k] = Math.max(hi[k], c); });
  const long = Math.max(...hi.map((h, k) => h - lo[k]));
  if (!(long > 0)) return null;
  const s = long / cells;
  const N = hi.map((h, k) => Math.max(1, Math.ceil((h - lo[k]) / s - 1e-6)));
  // Across, it stands in the middle of its cells; its foot is on the floor.
  const from = lo.map((l, k) => (k === 1 ? l : l - (N[k] * s - (hi[k] - l)) / 2));
  const S = 4; const [W, D] = [N[0] * S, N[2] * S];
  const cross = Array.from({ length: W * D }, () => []);          // the heights each upright line meets the skin at
  // A hair off the middle, so that a line does not run exactly along an edge two triangles share.
  const px = (i) => (i + 0.5 + 0.00137) / S; const pz = (j) => (j + 0.5 + 0.00291) / S;
  for (let o = 0; o < tris.length; o += 9) {
    const [a, b, c] = [at(o), at(o + 3), at(o + 6)].map((p) => p.map((q, k) => (q - from[k]) / s));
    const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
    if (Math.abs(area) < 1e-12) continue;                        // upright: no upright line crosses it
    const range = (k, max) => [Math.max(0, Math.floor(Math.min(a[k], b[k], c[k]) * S) - 1), Math.min(max - 1, Math.ceil(Math.max(a[k], b[k], c[k]) * S))];
    const [i0, i1] = range(0, W); const [j0, j1] = range(2, D);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const x = px(i); const z = pz(j);
      const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / area;
      const w = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / area;
      if (u < 0 || w < 0 || u + w > 1) continue;
      cross[i * D + j].push(a[1] + u * (b[1] - a[1]) + w * (c[1] - a[1]));
    }
  }
  const full = new Uint8Array(N[0] * N[1] * N[2]);
  const count = new Uint8Array(full.length);
  cross.forEach((ys, k) => {
    if (ys.length < 2) return;
    ys.sort((p, q) => p - q);
    const x = Math.floor(Math.floor(k / D) / S); const z = Math.floor((k % D) / S);
    for (let y = 0; y < N[1]; y++) for (let q = 0; q < S; q++) {
      const h = y + (q + 0.5) / S;
      if (ys.filter((v) => v < h).length % 2) count[(x * N[1] + y) * N[2] + z]++;
    }
  });
  count.forEach((n, i) => { full[i] = n >= fill * S ** 3 ? 1 : 0; });
  return { N, full };
}

/** Full cells as as few boxes as is easy: biggest runs first, none longer than `longest`. [{ x, y, z, w, h, d }]. Pure. */
export function boxesFrom({ N, full }, longest = PLAN_LONGEST) {
  const left = full.slice(); const at = (x, y, z) => (x * N[1] + y) * N[2] + z;
  const all = (x0, x1, y0, y1, z0, z1) => {
    if (x1 > N[0] || y1 > N[1] || z1 > N[2]) return false;
    for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) if (!left[at(x, y, z)]) return false;
    return true;
  };
  const out = [];
  for (let y = 0; y < N[1]; y++) for (let z = 0; z < N[2]; z++) for (let x = 0; x < N[0]; x++) {
    if (!left[at(x, y, z)]) continue;
    // Grown each way in turn, in each of the six orders; the biggest wins.
    let best = null;
    for (const order of ['whd', 'wdh', 'hwd', 'hdw', 'dwh', 'dhw']) {
      const b = { w: 1, h: 1, d: 1 };
      for (const k of order) while (b[k] < longest) { const n = { ...b, [k]: b[k] + 1 }; if (!all(x, x + n.w, y, y + n.h, z, z + n.d)) break; b[k]++; }
      if (!best || b.w * b.h * b.d > best.w * best.h * best.d) best = b;
    }
    for (let i = x; i < x + best.w; i++) for (let j = y; j < y + best.h; j++) for (let k = z; k < z + best.d; k++) left[at(i, j, k)] = 0;
    out.push({ x, y, z, ...best });
  }
  return out;
}

/** The biggest piece of a shape's cells, and how many cells were not joined to it. Pure. */
function onePiece({ N, full }) {
  const seen = new Int32Array(full.length); let best = 0; let bestN = 0; let id = 0; let total = 0;
  for (let i = 0; i < full.length; i++) {
    if (!full[i]) continue;
    total++;
    if (seen[i]) continue;
    id++; let n = 0; const todo = [i]; seen[i] = id;
    while (todo.length) {
      const c = todo.pop(); n++;
      const z = c % N[2]; const y = Math.floor(c / N[2]) % N[1]; const x = Math.floor(c / N[2] / N[1]);
      for (const [ok, m] of [[x > 0, c - N[1] * N[2]], [x < N[0] - 1, c + N[1] * N[2]], [y > 0, c - N[2]], [y < N[1] - 1, c + N[2]], [z > 0, c - 1], [z < N[2] - 1, c + 1]]) {
        if (ok && full[m] && !seen[m]) { seen[m] = id; todo.push(m); }
      }
    }
    if (n > bestN) { bestN = n; best = id; }
  }
  return { N, full: full.map((f, i) => (f && seen[i] === best ? 1 : 0)), left: total - bestN };
}

/**
 * A 3D file as a model: { ok, build, size: [w, h, d] cells, left } or { ok: false, reason }. If it takes more bricks than a
 * model may have, it is made smaller until it does not, and `size` says so. Pure.
 */
export function modelFromStl(buf, { cells = 12, colour = 'theme1', name = 'A model', up = 'z' } = {}) {
  if (buf?.byteLength > SHAPE_MAX_BYTES) return { ok: false, reason: `That file is over ${Math.round(SHAPE_MAX_BYTES / 1e6)} MB, which is too big to read here.` };
  const tris = readStl(buf);
  if (!tris) return { ok: false, reason: 'That is not an STL file this page can read.' };
  for (let c = cells; c >= 3; c = Math.min(c - 1, Math.floor(c * 0.85))) {
    const got = cellsOf(tris, { cells: c, up });
    if (!got || !got.full.some(Boolean)) return { ok: false, reason: 'There is nothing solid in that file.' };
    const one = onePiece(got);
    const boxes = boxesFrom(one);
    if (boxes.length > MAX_PARTS) continue;
    const low = Math.min(...boxes.map((b) => b.y));
    const parts = boxes.map((b, i) => ({ id: `p${i + 1}`, part: 'brick', w: b.w * GRID, l: b.d * GRID, h: b.h * GRID,
      x: b.x * GRID, y: (b.y - low) * GRID, z: b.z * GRID, rot: 0, colour: normalizeColour(colour) }));
    return { ok: true, build: buildFrom(holdUp(parts).parts, name), size: got.N, left: one.left };
  }
  return { ok: false, reason: `That shape takes more than ${MAX_PARTS} bricks.` };
}
