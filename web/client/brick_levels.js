// brick_levels.js — A BRICK BOARD WITH LEVELS AT DIFFERENT HEIGHTS, FROM TWO SMALL MAPS (row 2.803, beta). No DOM.
//
// Mike, 2026-12-25: "it's got like boards that would be kind of like what we can make, where we can make different levels, height-wise".
//
// CHECKED FIRST: brick_dungeon.js makes a flat dungeon from one map, and its `walkable` already reads heights off the PIECES. So this
// only puts ground under that map: a second map, the same size, with one digit a cell, how many 10 mm steps up its floor is.
//   0 the base plate    1 2 3 a stair    4 one brick up    5 6 7 the next stair    8 two bricks up
// A brick is 40 mm and a figure steps 10 (STEP_MM), so four cells of stair make one brick, and a cell four higher is a wall to it. Every
// step is a real piece: whole bricks as far as they go, then 10 mm plates.

import { GRID, newId, normalizeBuild } from './brick_builder.js';
import { mapRows, cutRuns, basePlates, settleOrder } from './brick_board.js';
import { mapParts, walkable, SAND, SLATE } from './brick_dungeon.js';

const PLATE = 10; const PER_BRICK = GRID / PLATE;
const RISE = '#a98f68';     // earth, between the sand and the slate: the side of a level can be told from both

/** A cell's level, 0 to 9. Pure. */
export const levelAt = (levels, x, z) => Number(levels.is(x, z)) || 0;

/** The pieces that lift the ground, from the bottom up: [{ part, x, z, w, d, h }] in cells and mm. Pure. */
export function levelPieces(levels) {
  const { w, d } = levels; const out = [];
  let top = 0;
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) top = Math.max(top, levelAt(levels, x, z));
  for (let n = 1; n * PER_BRICK <= top; n++) {
    const layer = { w, d, is: (x, z) => (levelAt(levels, x, z) >= n * PER_BRICK ? '#' : '.') };
    for (const r of cutRuns(layer, '#')) out.push({ part: 'brick', ...r, h: GRID });
  }
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
    for (let k = levelAt(levels, x, z) % PER_BRICK; k > 0; k--) out.push({ part: 'baseplate', x, z, w: 1, d: 1, h: PLATE });
  }
  return out;
}

/** A dungeon map (brick_dungeon.js's letters) on its levels, as pieces with enough dowels to hold them; null when it is empty. Pure. */
export function levelBuild({ map, levels = '', name = 'Board', look = {} }) {
  const m = mapRows(map); const { w, d } = m;
  if (!w) return null;
  let plates = 0; basePlates(w, d, () => { plates += 1; });      // mapParts puts these first
  // One level at a time: a wall brick is cut as long as it can be, and one across two levels would hang in the air over the lower.
  const up = mapRows(levels); const colours = { floor: look.floor || SAND, wall: look.wall || SLATE };
  const flat = mapParts({ w, d, is: () => '.' }, colours);
  for (let n = 0; n <= 9; n++) flat.push(...mapParts({ w, d, is: (x, z) => (levelAt(up, x, z) === n ? m.is(x, z) : '.') }, colours).slice(plates));
  const ground = levelPieces({ ...up, w, d }).map((p) => ({ part: p.part, w: p.w * GRID, l: p.d * GRID, h: p.h,
    x: p.x * GRID, z: p.z * GRID, y: 0, rot: 0, colour: p.part === 'brick' ? look.rise || RISE : look.stair || look.floor || SAND }));
  const parts = [...flat.slice(0, plates), ...ground, ...flat.slice(plates)].map((p, i) => ({ ...p, id: `p${i + 1}` }));
  return normalizeBuild({ id: newId(), name, floor: { w: w * GRID, d: d * GRID }, parts: settleOrder(parts), dowels: { mode: 'practical' } });
}

/** Where a figure can walk on it, and what is wrong with it: { build, start, cells, problems }. Pure. */
export function readLevels(board) {
  const m = mapRows(board.map); const problems = [];
  const l = mapRows(board.levels);
  if (board.levels && (l.w !== m.w || l.d !== m.d)) problems.push('The levels are not the same size as the map.');
  let start = null;
  for (let z = 0; z < m.d; z++) for (let x = 0; x < m.w; x++) if (m.is(x, z) === '>') start = { x, z };
  const build = levelBuild(board);
  if (!start) problems.push('There is no way in.');
  return { build, start, cells: build && start ? walkable(build, start) : [], problems };
}
