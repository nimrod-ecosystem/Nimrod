// time_wall.js — THE TIMELINE AS A CASTLE WALL: every colored brick is something that happened, where it belongs along the wall (row 2.957). Pure.
//
// Mike, 2027-01-02: "timelines could even be like part of a building, it could be the bricks on a pyramid or ... a castle or something, So maybe
// it's like a building that's made out of Nimrod bricks ... and what the color of the brick would be like, what the color of the graph would be".
//
// CHECKED FIRST (register.py --find castle, pyramid, bricks): a model of bricks is drawn by brick_builder.js `buildSvg`, and it is used here as it is.
// The castles there are (adventures/castle.js, village_kit.js) are places to walk in, and not a long wall with a year at each end.
//
// A CASTLE AND NOT A PYRAMID, of his two: a wall is as wide at the top as at the bottom, so every row has the whole of the time. A pyramid's upper
// rows would only have room for what happened in the middle.
//
// SEEN FROM STRAIGHT IN FRONT, a little from above: then a year is as far along the wall as it is along the ruler under it. From a corner, the far
// end would be higher than the near one, and the ruler would match nothing.
// A brick is two holes long, so a date is where its brick is, to about a brick. The sign over the wall and the card say it exactly.

import { GRID, buildSvg } from './brick_builder.js';
import { flatView } from './orbit3d.js';

const TILT = 14;                                          // degrees: enough to see the tops, so it is bricks and not a table of boxes
const STONES = ['#b8b1a2', '#aca596', '#c3bcad'];         // three near each other, as stones in a wall are; gray, so the colors are what is seen
const DARK = '#4b473f';
export const WALL_TOP = 1, TOWER = 3, TOWER_UP = 2;       // the teeth along the top; how wide a tower is, and how far over the wall its floor is

/**
 * Where each goes: `marks` [{ i, x0, x1 }], the one to be surest of first, and `open` the one that is open -> Map(i -> { c, r, w }), in bricks' holes along
 * and rows up. One that finds no room is left out, but never the open one, which takes the place of what is there. PURE.
 */
export function placeBricks(marks, { cells, rows, open = -1 }) {
  const taken = Array.from({ length: rows }, () => new Array(cells).fill(-1)), at = new Map();
  const spot = (m) => {
    const w = Math.min(cells, Math.max(2, Math.round((m.x1 - m.x0) * cells)));
    const c = w > 2 ? Math.round(m.x0 * cells) : Math.round(((m.x0 + m.x1) / 2) * cells - 1);
    return { c: Math.max(0, Math.min(cells - w, c)), w };
  };
  const lay = (m, r, { c, w }) => { for (let k = c; k < c + w; k++) taken[r][k] = m.i; at.set(m.i, { c, r, w }); };
  for (const m of marks) {
    const s = spot(m);
    // Its first row goes by which one it is, so that they are all over the wall and not all along the bottom.
    for (let k = 0; k < rows; k++) { const r = (m.i * 2 + k) % rows; if (taken[r].slice(s.c, s.c + s.w).every((x) => x < 0)) { lay(m, r, s); break; } }
  }
  const mine = marks.find((m) => m.i === open);
  if (mine && !at.has(open)) {
    const s = spot(mine), r = (open * 2) % rows;
    for (const x of new Set(taken[r].slice(s.c, s.c + s.w))) if (x >= 0) { const o = at.get(x); for (let k = o.c; k < o.c + o.w; k++) taken[r][k] = -1; at.delete(x); }
    lay(mine, r, s);
  }
  return at;
}

/** The wall's bricks, as brick_builder.js parts: those of `at` in their colors (`colourOf(i)`), and stone for the rest. `towers`: one at each end. PURE. */
export function wallParts(at, { cells, rows, towers = true, colourOf = () => STONES[0] }) {
  const out = [], put = (id, c, r, w, colour) => out.push({ id, part: 'brick', w: w * GRID, l: GRID, h: GRID, x: c * GRID, y: r * GRID, z: 0, rot: 0, colour });
  const stone = (c, r) => STONES[(c * 5 + r * 7 + ((c * r) % 3)) % STONES.length];
  // A row of stone from `a` up to `b`, with its joins halfway along the bricks under it.
  const fill = (a, b, r) => { let c = a; while (c < b) { const w = Math.min(b - c, (c + r) % 2 ? 1 : 2); put(`s${r}-${c}`, c, r, w, stone(c, r)); c += w; } };
  const byRow = Array.from({ length: rows }, () => []);
  for (const [i, p] of at) byRow[p.r].push({ i, ...p });
  byRow.forEach((list, r) => {
    let c = 0;
    for (const p of list.sort((a, b) => a.c - b.c)) { fill(c, p.c, r); put(`t${p.i}`, p.c, r, p.w, colourOf(p.i)); c = p.c + p.w; }
    fill(c, cells, r);
  });
  const from = towers ? TOWER : 0;
  for (let c = from + (towers ? 1 : 0); c < cells - from; c += 2) put(`k${c}`, c, rows, 1, stone(c, rows));
  if (towers) {
    for (const a of [0, cells - TOWER]) {
      for (let r = rows; r < rows + TOWER_UP; r++) for (let k = 0; k < TOWER; k++) put(`w${a}-${r}-${k}`, a + k, r, 1, r === rows && k === 1 ? DARK : stone(a + k, r));
      for (let k = 0; k < TOWER; k += 2) put(`w${a}-top-${k}`, a + k, rows + TOWER_UP, 1, stone(a + k, rows + 1));
    }
  }
  return out;
}

const see = flatView(0, TILT);
/** The picture's box for a wall of this size, in the drawing's own units. PURE. */
export function wallBox({ cells, rows, towers = true }) {
  const high = (rows + (towers ? TOWER_UP : 0) + WALL_TOP) * GRID, y = see.project(0, high, 0)[1];
  return { x: 0, y, w: cells * GRID, h: see.project(0, 0, GRID)[1] - y };
}
/** Where the front of a brick is in that picture, as parts of it: { left, top, width, height }. PURE. */
export function brickFace({ c, r, w }, size) {
  const b = wallBox(size), top = see.project(0, (r + 1) * GRID, GRID)[1], low = see.project(0, r * GRID, GRID)[1];
  return { left: c / size.cells, width: w / size.cells, top: (top - b.y) / b.h, height: (low - top) / b.h };
}
/** The wall, as one SVG. PURE. */
export const wallSvg = (at, size) => buildSvg(wallParts(at, size), { see, box: wallBox(size), sockets: false });
/** How many holes long and rows high a wall is in a space of `wide` by `tall` pixels: as large as fits, and a brick never under 20 pixels high. PURE. */
export function wallSize(wide, tall, { towers = true, most = 5 } = {}) {
  const LEAST = 20, over = WALL_TOP + (towers ? TOWER_UP : 0) + 0.3;      // 0.3: the tops and the bottom edge, seen from above
  const rows = Math.max(2, Math.min(most, Math.floor(tall / LEAST - over)));
  const px = Math.max(LEAST, tall / (rows + over));
  return { cells: Math.max(TOWER * 2 + 4, Math.floor(wide / px)), rows, towers };
}
