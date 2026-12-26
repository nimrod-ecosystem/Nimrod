// brick_dungeon.js — A SMALL DUNGEON FROM NIMROD BRICKS: TO PRINT FOR A TABLE, AND FOR A GAME TO READ. No DOM.
//
// Mike, 2026-12-25: "if people wanted to print out the boards for themselves to match that world, they could". So there is one map,
// and both come from it: `dungeonBuild` is the pieces (a brick_builder.js build: the builder opens it, brick_joints.js counts it), and
// `readDungeon` is what a game needs to know. boardPoint (brick_board.js) says where a figure stands in the picture.
//
// ONE CELL IS ONE FIGURE. A cell is 40 mm; a tabletop figure's usual round base is 25, and a toy brick figure is 40 tall and narrower.
// WALLS ARE TWO BRICKS HIGH, 80 mm, AND ONE ON THE NEAR SIDES (front and right). Mike, 2026-12-25: "I'd end up making the walls like 80
// high ... I think they would be tall enough that 40 would be like close", and 40 for "fences around the front of the yard". The usual
// tabletop wall is about 2 inches on a 1 inch square, which is 80 on our 40. AGAINST: a hand has to reach in, and on the screen a
// near wall hides the floor; so the outside walls nearest you stay low. TWO BRICKS and not one tall one: the same pieces as the low
// walls, and any wall can be made low by lifting its top off.
// THE STANDS are four plates round an empty middle, room for a puzzle such as puzzle.js's four statues. No puzzle is here. Each
// has an open hole in line with the one under it: with its dowel left out, a knob's shaft could come up through both. Not tried.

import { GRID, newId, normalizeBuild, heightAt } from './brick_builder.js';
import { cutRuns, basePlates, settleOrder, mapRows } from './brick_board.js';

// One letter a cell:  # wall   P pillar   T tree   R rock   . floor   D doorway   > the way in   < the way out   o a stand   x the middle of the stands   $ the prize
// The floor is sand and the walls are slate, so which is up and which is down can be told at a glance: both gray, it could not.
export const SAND = '#c9b78f'; export const SLATE = '#565b63'; const WOOD = '#8a6040';
const MARKS = Object.freeze({ D: [5, WOOD], '>': [5, 'theme1'], '<': [5, 'theme2'], o: [10, 'theme3'], x: [5, 'theme4'], $: [5, 'theme5'] });   // [thick mm, color]
const LETTERS = '#PTR.D><ox$'; const SOLID = '#PTR';
const TREE = Object.freeze(['#8a6040', '#3f7a4d']);     // trunk, leaves
const ROCK = '#9a9c94';

/**
 * What a map says, for a game: { w, d, walls, doors, stands, start, exit, middle, prize, problems }. Places are { x, z } in cells; the
 * lists are in reading order. `problems` are sentences, empty when every place can be walked to from the way in. Pure.
 */
export function readDungeon(text) {
  const { rows, w, d, is } = mapRows(text);
  const all = (letters) => rows.flatMap((r, z) => [...r].flatMap((c, x) => (letters.includes(c) ? [{ x, z }] : [])));
  const problems = [];
  const odd = rows.join('').split('').find((c) => !LETTERS.includes(c));
  if (odd) problems.push(`"${odd}" does not mean anything on this map.`);
  const [start = null, more] = all('>');
  if (!start) problems.push('There is no way in.');
  if (more) problems.push('There is more than one way in.');
  if (!all('<').length) problems.push('There is no way out.');
  const open = (x, z) => x >= 0 && z >= 0 && x < w && z < d && !SOLID.includes(is(x, z));
  if (start) {
    const been = reach(start, open);
    const lost = all('.D<ox$').filter((c) => !been.has(`${c.x},${c.z}`));
    if (lost.length) problems.push(`${lost.length === 1 ? 'One place' : `${lost.length} places`} cannot be walked to, the first ${lost[0].x + 1} across and ${lost[0].z + 1} back.`);
  }
  return { w, d, walls: all(SOLID), doors: all('D'), stands: all('o'), start, exit: all('<')[0] || null, middle: all('x')[0] || null, prize: all('$')[0] || null, problems };
}
function reach(from, open) {
  const been = new Set([`${from.x},${from.z}`]); const todo = [from];
  while (todo.length) {
    const c = todo.pop();
    for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const n = { x: c.x + dx, z: c.z + dz }; const k = `${n.x},${n.z}`;
      if (!been.has(k) && open(n.x, n.z, c)) { been.add(k); todo.push(n); }
    }
  }
  return been;
}

/** A map's pieces, each a part with its place but its height not worked out (brick_board.js settleOrder does that).
 *  `tall(x, z)`: whether the wall in that cell has its second brick. Pure. */
export function mapParts(map, { floor = SAND, wall = SLATE, tall = () => false } = {}) {
  const { w, d, is } = map; const parts = [];
  const add = (part, x, z, cw, cl, h, colour) => parts.push({ id: `p${parts.length + 1}`, part, w: cw * GRID, l: cl * GRID, h, x: x * GRID, z: z * GRID, y: 0, rot: 0, colour });
  basePlates(w, d, (x, z, cw, cl) => add('baseplate', x, z, cw, cl, 5, floor));
  for (const r of cutRuns(map, '#')) add('brick', r.x, r.z, r.w, r.d, GRID, wall);
  for (const r of cutRuns({ w, d, is: (x, z) => (is(x, z) === '#' && !tall(x, z) ? '.' : is(x, z)) }, '#')) add('brick', r.x, r.z, r.w, r.d, GRID, wall);
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
    const c = is(x, z);
    if (c === 'P') add('brick', x, z, 1, 1, (tall(x, z) ? 3 : 2) * GRID, wall);
    else if (c === 'R') add('brick', x, z, 1, 1, GRID, ROCK);
    else if (c === 'T') for (const colour of TREE) add('brick', x, z, 1, 1, GRID, colour);
    else if (MARKS[c]) add('baseplate', x, z, 1, 1, ...MARKS[c]);
  }
  return parts;
}
/** Every wall tall but the near ones, for a map `w` by `d`: what `tall` is for a whole dungeon. */
export const nearLow = (w, d) => (x, z) => x < w - 1 && z < d - 1;
/** The map as pieces, with enough dowels to hold it, or null when it is empty. `high` false: every wall one brick. Pure. */
export function dungeonFromMap(text, { name = 'Dungeon', high = true } = {}) {
  const map = mapRows(text); const { w, d } = map;
  if (!w) return null;
  return normalizeBuild({ id: newId(), name, floor: { w: w * GRID, d: d * GRID }, parts: settleOrder(mapParts(map, high ? { tall: nearLow(w, d) } : {})), dowels: { mode: 'practical' } });
}

/** The most a figure steps up or down, mm: a stand's 10. A whole brick is a wall. */
export const STEP_MM = 10;
/**
 * Where a figure can go in a build from `start`: [{ x, z, y }], `y` the top it stands on in mm. Read from the PIECES and not the map, so
 * a dungeon somebody has changed in the builder is still right. Pure.
 */
export function walkable(build, start) {
  const w = build.floor.w / GRID; const d = build.floor.d / GRID;
  const top = (x, z) => heightAt(build.parts, x, z);
  const been = reach(start, (x, z, from) => x >= 0 && z >= 0 && x < w && z < d && top(x, z) > 0 && Math.abs(top(x, z) - top(from.x, from.z)) <= STEP_MM);
  return [...been].map((k) => { const [x, z] = k.split(',').map(Number); return { x, z, y: top(x, z) }; }).sort((a, b) => a.z - b.z || a.x - b.x);
}

/** Our dungeons. The same nine base plates as the garden board, 480 mm square. */
export const DUNGEONS = Object.freeze({
  statues: Object.freeze({ name: 'Small dungeon', map: `
############
#o...o#....#
#.....#....<
#..x..D..$.#
#.....#....#
#o...o#....#
##D#########
#......#...#
#.P..P.D...#
#......#...#
#......#...#
##>#########` }),
});
export function dungeonBuild(id = 'statues') { const b = DUNGEONS[id]; return b ? dungeonFromMap(b.map, { name: b.name }) : null; }
