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

import { GRID, newId, normalizeBuild, worldBoxes, footprint, heightAt } from './brick_builder.js';
import { mapRows, settleOrder } from './brick_board.js';
import { dowelPlan } from './brick_joints.js';
import { mapParts, nearLow, SAND, SLATE } from './brick_dungeon.js';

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
  indoor: Object.freeze({ label: 'Indoors', look: { floor: SAND, wall: SLATE }, high: true }),
  outdoor: Object.freeze({ label: 'Outdoors', look: { floor: '#6f9a5b', wall: '#4c8a52' }, high: false }),      // grass, and hedges no higher than a fence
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
 * A layout: rows of tiles, back row first, each { shape, rot, place, marks } or null for a gap. `marks` put letters of the dungeon map on
 * the tile: [{ at: [x, z], letter }]. As a map for readDungeon (brick_dungeon.js). Pure.
 */
export function layoutMap(layout) {
  const out = [];
  for (const row of layout) for (let z = 0; z < TILE; z++) out.push(row.map((t) => (t ? rowsOf(t)[z] : '####')).join(''));
  return out.join('\n');
}
function rowsOf(t) {
  const rows = tileRows(t.shape, t.rot, t.place);
  return rows.map((r, z) => [...r].map((c, x) => (t.marks || []).find((m) => m.at[0] === x && m.at[1] === z)?.letter || c).join(''));
}

/** A layout as pieces, each tile held together and none joined to the next. Indoor walls are two bricks high but for the near sides of the
 *  whole layout; `high` false makes them all one. Pure. */
export function layoutBuild(layout, { name = 'Tile dungeon', id = newId(), high = true } = {}) {
  const tall = nearLow(Math.max(0, ...layout.map((r) => r.length)) * TILE, layout.length * TILE);
  const parts = []; const own = [];
  layout.forEach((row, tz) => row.forEach((t, tx) => {
    if (!t) return;
    const place = PLACES[t.place] || PLACES.indoor;
    const mine = settleOrder(mapParts(mapRows(rowsOf(t).join('\n')), { ...place.look, tall: (x, z) => high && place.high && tall(x + tx * TILE, z + tz * TILE) }))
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
 * A dungeon laid out by chance: a layout with a way in at the front, a prize in the tile furthest from it, and a way out (Mike:
 * "an entrance and an exit door") from the furthest tile that has an outside wall, not on the front unless there is no other. EVERY TILE CAN BE REACHED:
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
  const outer = [...far].flatMap(([k, n]) => { const [x, z] = k.split(',').map(Number); return [0, 1, 2, 3].filter((s) => !near(x, z).some((q) => q.side === s) && !open[z][x].has(s)).map((s) => ({ x, z, s, n: s === 2 ? n - w * d : n })); });
  const out = outer.length ? outer.reduce((a, b) => (b.n > a.n ? b : a)) : null;
  if (out) open[out.z][out.x].add(out.s);
  const OUT_AT = [[1, 0], [TILE - 1, 1], [2, TILE - 1], [0, 1]];      // by side: one of the opening's two spaces
  const marksOf = (x, z) => [
    ...(x === start.x && z === start.z ? [{ at: [1, TILE - 1], letter: '>' }] : []),
    ...(x === ex && z === ez ? [{ at: [1, 2], letter: '$' }] : []),
    ...(out && x === out.x && z === out.z ? [{ at: OUT_AT[out.s], letter: '<' }] : []),
  ];
  return open.map((r, z) => r.map((s, x) => ({ ...tileFor([...s]), place: place === 'both' ? (z === d - 1 ? 'outdoor' : 'indoor') : place,
    marks: marksOf(x, z) })));
}

// ---- moving the tiles of a build --------------------------------------------------------------------------------------------
// WORKED OUT FROM WHERE THE PIECES ARE, and not kept beside them: a tile somebody has built on moves with what is on it, one built by hand
// from a 160 mm plate is a tile too, and there is no second record to go wrong.

const SIDE = TILE * GRID;
/** The tiles of a build: { w, d, tiles: [[parts]] } in reading order, or null when it is not made of tiles: a piece lies across two of
 *  them, or there are fewer than two. Pure. */
export function tilesOf(build) {
  const w = Math.ceil((build?.floor?.w || 0) / SIDE); const d = Math.ceil((build?.floor?.d || 0) / SIDE);
  const tiles = Array.from({ length: w * d }, () => []);
  for (const p of build?.parts || []) {
    const f = footprint(p); const x = Math.floor(p.x / SIDE); const z = Math.floor(p.z / SIDE);
    if (p.x + f.w > (x + 1) * SIDE || p.z + f.d > (z + 1) * SIDE) return null;
    tiles[z * w + x].push(p);
  }
  return tiles.filter((t) => t.length).length > 1 && (w * SIDE === build.floor.w) && (d * SIDE === build.floor.d) ? { w, d, tiles } : null;
}
/** The parts with tile `a` and tile `b` changed over (either may be an empty place). Their dowels go with them. Pure. */
export function swapTiles(build, a, b) {
  const t = tilesOf(build);
  if (!t || a === b || !t.tiles[a] || !t.tiles[b]) return build.parts;
  const by = (from, to) => ({ x: ((to % t.w) - (from % t.w)) * SIDE, z: (Math.floor(to / t.w) - Math.floor(from / t.w)) * SIDE });
  const move = new Map([...t.tiles[a].map((p) => [p.id, by(a, b)]), ...t.tiles[b].map((p) => [p.id, by(b, a)])]);
  return build.parts.map((p) => (move.has(p.id) ? { ...p, x: p.x + move.get(p.id).x, z: p.z + move.get(p.id).z } : p));
}
/** The parts with tile `a` turned a quarter clockwise. Pure. */
export function turnTile(build, a) {
  const t = tilesOf(build);
  if (!t || !t.tiles[a]) return build.parts;
  const mine = new Set(t.tiles[a].map((p) => p.id)); const ox = (a % t.w) * SIDE; const oz = Math.floor(a / t.w) * SIDE;
  return build.parts.map((p) => (mine.has(p.id) ? { ...p, rot: ((p.rot || 0) + 1) % 4, x: ox + SIDE - (p.z - oz) - footprint(p).d, z: oz + (p.x - ox) } : p));
}
/** How many separate places there are to walk about in: 1 when a figure can get everywhere. Pure. */
export function walkAreas(build) {
  const w = build.floor.w / GRID; const d = build.floor.d / GRID;
  const low = (i) => { const y = heightAt(build.parts, i % w, Math.floor(i / w)); return y > 0 && y < GRID; };
  const been = new Set(); let areas = 0;
  for (let i = 0; i < w * d; i++) {
    if (been.has(i) || !low(i)) continue;
    areas += 1; been.add(i);
    for (const todo = [i]; todo.length;) {
      const c = todo.pop();
      for (const n of [c % w ? c - 1 : -1, c % w < w - 1 ? c + 1 : -1, c - w, c + w]) if (n >= 0 && n < w * d && !been.has(n) && low(n)) { been.add(n); todo.push(n); }
    }
  }
  return areas;
}
/** A tile seen from straight above, as SVG: the color on top of each space, walls with a dark edge. `colour(c)` gives a CSS color. Pure. */
export function tilePlan(build, a, colour) {
  const t = tilesOf(build); if (!t) return '';
  const ox = (a % t.w) * SIDE; const oz = Math.floor(a / t.w) * SIDE; let s = '';
  for (let z = 0; z < TILE; z++) for (let x = 0; x < TILE; x++) {
    const cx = ox + (x + 0.5) * GRID; const cz = oz + (z + 0.5) * GRID; let top = null;
    for (const p of t.tiles[a]) for (const b of worldBoxes(p)) if (b.x0 < cx && cx < b.x1 && b.z0 < cz && cz < b.z1 && (!top || b.y1 > top.y)) top = { y: b.y1, c: p.colour };
    if (top) s += `<rect x="${x * 10 + 0.5}" y="${z * 10 + 0.5}" width="9" height="9" style="fill:${colour(top.c)}"${top.y >= GRID ? ' stroke="#000" stroke-opacity=".7"' : ''}/>`;
  }
  return `<svg viewBox="0 0 40 40" aria-hidden="true" style="width:100%;height:100%;display:block">${s}</svg>`;
}
