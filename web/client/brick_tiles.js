// brick_tiles.js — DUNGEON TILES: PRINT A FEW, LAY THEM OUT ANY WAY YOU LIKE, INDOORS AND OUT. No DOM.
//
// Mike, 2026-12-25: "I'd probably want like an indoor and an outdoor, and you could sort of rearrange them yourself and make your own
// sort of, you know, human procedurally generated".
//
// A TILE is one 160 mm base plate, four spaces by four. ANY TWO FIT, whichever way round, because every opening is the same: the middle
// two spaces of a side. The four corners are always filled (blocks indoors, a tree and rocks outdoors), so two openings never miss each other.
// TWO WIDE, argued. FOR one: a door looks more like a door. AGAINST: one is not in the middle of four, so a turned tile's door
// would not meet its neighbor's; and a hand moving a figure through needs the room.
// Five shapes cover every way a tile can be open: end, straight, bend, tee, cross.
//
// THE DOWELS ARE INSIDE EACH TILE, none from one tile to the next: they sit side by side and lift out, which is the whole idea. Add some
// across (Dowels, "Enough to hold it") for a dungeon that stays as it is.

import { GRID, newId, normalizeBuild } from './brick_builder.js';
import { mapRows, settleOrder } from './brick_board.js';
import { dowelPlan } from './brick_joints.js';
import { mapParts, SAND, SLATE } from './brick_dungeon.js';

export const TILE = 4;      // spaces along a side: a 160 mm plate, the largest a 180 mm printer takes
// The sides are 0 back, 1 right, 2 front, 3 left: a quarter turn clockwise adds one.
export const SHAPES = Object.freeze({
  end: Object.freeze({ label: 'Dead end', open: [2], map: '####\n#..#\n#..#\n#..#' }),
  straight: Object.freeze({ label: 'Passage', open: [0, 2], map: '#..#\n#..#\n#..#\n#..#' }),
  bend: Object.freeze({ label: 'Corner', open: [1, 2], map: '####\n#...\n#...\n#..#' }),
  tee: Object.freeze({ label: 'Three ways', open: [1, 2, 3], map: '####\n....\n....\n#..#' }),
  cross: Object.freeze({ label: 'Four ways', open: [0, 1, 2, 3], map: '#..#\n....\n....\n#..#' }),
});
export const SHAPE_IDS = Object.freeze(Object.keys(SHAPES));
/** Indoors and out are the same shapes in other pieces, so a dungeon can start in a wood and go down inside. */
export const PLACES = Object.freeze({
  indoor: Object.freeze({ label: 'Indoors', look: { floor: SAND, wall: SLATE } }),
  outdoor: Object.freeze({ label: 'Outdoors', look: { floor: '#6f9a5b', wall: '#4c8a52' } }),      // grass and hedge
});

/** A tile's map, turned `rot` quarters clockwise: four rows of four letters. Outdoors its corners are one tree and three
 *  rocks: a tree is two bricks high, and four on every tile hid the way through. Pure. */
export function tileRows(shape, rot = 0, place = 'indoor') {
  let rows = (SHAPES[shape] || SHAPES.cross).map.split('\n');
  if (place === 'outdoor') rows = rows.map((r, z) => [...r].map((c, x) => (x % (TILE - 1) || z % (TILE - 1) ? c : x + z ? 'R' : 'T')).join(''));
  for (let i = 0; i < ((rot % 4) + 4) % 4; i++) rows = rows.map((_, z) => rows.map((_r, x) => rows[TILE - 1 - x][z]).join(''));
  return rows;
}
/** The sides a tile is open on when turned. Pure. */
export const openSides = ({ shape, rot = 0 }) => (SHAPES[shape] || SHAPES.cross).open.map((s) => (s + rot) % 4).sort();
/** The tile open on exactly these sides: { shape, rot }. Pure. */
export function tileFor(sides) {
  const want = [...new Set(sides)].sort().join();
  for (const shape of SHAPE_IDS) for (let rot = 0; rot < 4; rot++) if (openSides({ shape, rot }).join() === want) return { shape, rot };
  return null;
}

/**
 * A layout: rows of tiles, back row first, each { shape, rot, place, mark } or null for a gap. `mark` puts one letter of the dungeon map on
 * the tile: { at: [x, z], letter }. As a map for readDungeon (brick_dungeon.js). Pure.
 */
export function layoutMap(layout) {
  const out = [];
  for (const row of layout) for (let z = 0; z < TILE; z++) out.push(row.map((t) => (t ? rowsOf(t)[z] : '####')).join(''));
  return out.join('\n');
}
function rowsOf(t) {
  const rows = tileRows(t.shape, t.rot, t.place);
  if (!t.mark) return rows;
  const [mx, mz] = t.mark.at;
  return rows.map((r, z) => (z === mz ? r.slice(0, mx) + t.mark.letter + r.slice(mx + 1) : r));
}

/** A layout as pieces, each tile held together and none joined to the next. Pure. */
export function layoutBuild(layout, { name = 'Tile dungeon', id = newId() } = {}) {
  const parts = []; const own = [];
  layout.forEach((row, tz) => row.forEach((t, tx) => {
    if (!t) return;
    const mine = settleOrder(mapParts(mapRows(rowsOf(t).join('\n')), (PLACES[t.place] || PLACES.indoor).look))
      .map((p) => ({ ...p, id: `t${tz * row.length + tx + 1}${p.id}`, x: p.x + tx * TILE * GRID, z: p.z + tz * TILE * GRID }));
    parts.push(...mine);
    own.push(...dowelPlan({ parts: mine }, { mode: 'practical' }).on);
  }));
  if (!parts.length) return null;
  const side = TILE * GRID;
  return normalizeBuild({ id, name, floor: { w: Math.max(...layout.map((r) => r.length)) * side, d: layout.length * side }, parts, dowels: { mode: 'own', own } });
}

const STEPS = Object.freeze([[0, -1], [1, 0], [0, 1], [-1, 0]]);      // by side: back, right, front, left
/**
 * A dungeon laid out by chance: a layout with a way in at the front and a prize in the tile furthest from it. EVERY TILE CAN BE REACHED:
 * a winding way through all of them is made first, then the tiles that have just those openings are put down. One more opening is made
 * so there is a loop: with none, every wrong turn is a walk back. `place`: 'indoor', 'outdoor', or 'both' (the front row outdoors, the
 * rest inside). `rand` is Math.random unless given. Pure but for that.
 */
export function mixTiles({ w = 3, d = 3, place = 'both', rand = Math.random } = {}) {
  const pick = (list) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
  const open = Array.from({ length: d }, () => Array.from({ length: w }, () => new Set()));
  const near = (x, z) => STEPS.map(([dx, dz], side) => ({ x: x + dx, z: z + dz, side })).filter((n) => n.x >= 0 && n.z >= 0 && n.x < w && n.z < d);
  const join = (x, z, n) => { open[z][x].add(n.side); open[n.z][n.x].add((n.side + 2) % 4); };
  const start = { x: Math.min(w - 1, Math.floor(rand() * w)), z: d - 1 };
  const far = new Map([[`${start.x},${start.z}`, 0]]); const way = [start];
  while (way.length) {
    const c = way[way.length - 1];
    const next = near(c.x, c.z).filter((n) => !far.has(`${n.x},${n.z}`));
    if (!next.length) { way.pop(); continue; }
    const n = pick(next);
    join(c.x, c.z, n);
    far.set(`${n.x},${n.z}`, far.get(`${c.x},${c.z}`) + 1);
    way.push(n);
  }
  const [end] = [...far].reduce((a, b) => (b[1] > a[1] ? b : a));
  const [ex, ez] = end.split(',').map(Number);
  // Not into the prize's tile: it stays at the end of the way that was made for it.
  const shut = open.flatMap((r, z) => r.flatMap((s, x) => near(x, z).filter((n) => !s.has(n.side) && end !== `${x},${z}` && end !== `${n.x},${n.z}`).map((n) => ({ x, z, n }))));
  if (shut.length) { const s = pick(shut); join(s.x, s.z, s.n); }
  open[start.z][start.x].add(2);
  return open.map((r, z) => r.map((s, x) => ({ ...tileFor([...s]), place: place === 'both' ? (z === d - 1 ? 'outdoor' : 'indoor') : place,
    ...(x === start.x && z === start.z ? { mark: { at: [1, TILE - 1], letter: '>' } } : x === ex && z === ez ? { mark: { at: [1, 1], letter: '$' } } : {}) })));
}
