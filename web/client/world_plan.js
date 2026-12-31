// world_plan.js — A PLACE SOMEBODY BUILDS, SEEN AS A FLOOR PLAN: move a wall, add a room or take one away, put in a door (row 2.837).
// No page and no picture. world_place.js is the place as it is kept.
//
// Mike, 2026-12-27: "let me arrange the rooms in this manner, and then, this doorway goes to that room and that doorway".
//
// CHECKED FIRST (register.py --find wall / plan / dungeon / map): nothing here changed a map's walls. The dungeons' maps are typed as letters,
// and room_edits.js moves a flat room's furniture. The letters are read with their helper (brick_board.js).
//
// A PLAN IS ROOMS AND DOORS, AND THE WALLS ARE WORKED OUT: every cell beside a room that is not a room is wall. So a wall cannot be left
// standing by itself, a room cannot have a hole in it, and one wall between two rooms is one wall.
//   A PLAN: { rooms: { a: { x, z, w, d } }, doors: [{ x, z, n, along, look? }] }   in cells, as on the map. `along`: 'x' or 'z', the way its wall runs.
//   `look` is a door's own id, shape and materials, and goes where the door goes. A new one has none yet: `withPlan` gives it an id.
// Every change here gives a new plan, or null when it cannot be done. `withPlan` makes the place it stands for.
import { mapRows } from './brick_board.js';
import { WALL, WALLS, cellsOf, readPlace, sizeOf, doorsOf, named, keepIn, reach, fitsBricks } from './world_place.js';

const METRES = Object.freeze({ least: 2, most: 12, door: 1, deep: 3 });   // a room holds a door and somebody beside it; twelve is a hall. A new one is 3 deep
const MAP_MOST = 64;                                                    // cells, as world_place.js readPlace
const NEAR = 0.2;                                                       // metres: nearer a wall than this, a thing goes with it when the wall moves
const DOOR_HIGH = 2.05;                                                 // world_room3d.js: what hangs lower than this is in a door's way
export const ROOM_NAMES = Object.freeze(['Kitchen', 'Bathroom', 'Living room', 'Bedroom', 'Dining room', 'Hall', 'Playroom', 'Study', 'Workshop', 'Library', 'Music room', 'Garage']);

const cellsFor = (place, metres) => Math.max(1, Math.round(metres / place.cell));
export const doorKey = (d) => `${d.x}_${d.z}`;                          // how place.doors has it, and world_place.js doorsOf's `key`. It is where the door is; its id is which door it is
const isRoom = (c) => c >= 'a' && c <= 'z';

// ---- reading it -------------------------------------------------------------------------------------------------------------------------
export function planOf(place) {
  const map = mapRows(place.map), doors = [], used = new Set();
  for (let z = 0; z < map.d; z++) for (let x = 0; x < map.w; x++) {
    const c = map.is(x, z);
    if ((c !== 'D' && c !== '>') || used.has(`${x},${z}`)) continue;
    const along = isRoom(map.is(x - 1, z)) || isRoom(map.is(x + 1, z)) ? 'z' : 'x', at = (i) => (along === 'x' ? [x + i, z] : [x, z + i]);
    let n = 0; while (map.is(...at(n)) === c) { used.add(at(n).join()); n += 1; }
    const look = place.doors?.[`${x}_${z}`];
    doors.push({ x, z, n, along, ...(look ? { look } : {}) });
  }
  return { rooms: Object.fromEntries(Object.keys(place.rooms).map((id) => { const { x, z, w, d } = cellsOf(map, id); return [id, { x, z, w, d }]; })), doors };
}
const inside = (r, x, z, by = 0) => x >= r.x - by && x < r.x + r.w + by && z >= r.z - by && z < r.z + r.d + by;
const roomAt = (plan, x, z) => Object.keys(plan.rooms).find((id) => inside(plan.rooms[id], x, z)) || null;
const isOut = (plan, x, z) => !Object.values(plan.rooms).some((r) => inside(r, x, z, 1));
/** What a door joins: two of a room's letter and 'out', sorted; null when it cannot be there. */
export function joins(plan, d) {
  const sides = [-1, 1].map((s) => {
    const seen = new Set();
    for (let i = 0; i < d.n; i++) { const [x, z] = d.along === 'x' ? [d.x + i, d.z + s] : [d.x + s, d.z + i]; seen.add(roomAt(plan, x, z) || (isOut(plan, x, z) ? 'out' : '#')); }
    return seen.size === 1 ? [...seen][0] : '#';
  });
  return sides.includes('#') || sides[0] === sides[1] ? null : sides.sort((a, b) => (a === 'out') - (b === 'out') || (a < b ? -1 : 1));
}
const from = (d) => (d.along === 'x' ? d.x : d.z), across = (d) => (d.along === 'x' ? d.z : d.x);
const slid = (d, by) => (d.along === 'x' ? { ...d, x: d.x + by } : { ...d, z: d.z + by });
/** Two doors in one wall keep a piece of wall between them, or they would be one door. */
const clear = (doors, d) => doors.every((o) => o.along !== d.along || across(o) !== across(d) || from(d) > from(o) + o.n || from(o) > from(d) + d.n);

// ---- the walls ---------------------------------------------------------------------------------------------------------------------------
const edge = (r, wall) => ({ north: r.z - 1, south: r.z + r.d, west: r.x - 1, east: r.x + r.w })[wall];
const span = (r, wall) => (WALL[wall].dx ? [r.z, r.z + r.d] : [r.x, r.x + r.w]);
const meet = (a, b) => a[0] < b[1] && b[0] < a[1];
const over = (wall) => WALLS[(WALLS.indexOf(wall) + 2) % 4];
function grown(r, wall, by) {
  const { dx, dz } = WALL[wall];
  return { x: r.x - (dx < 0 ? by : 0), z: r.z - (dz < 0 ? by : 0), w: r.w + (dx ? by : 0), d: r.d + (dz ? by : 0) };
}
function stands(place, plan) {
  const all = Object.values(plan.rooms), lo = cellsFor(place, METRES.least), hi = cellsFor(place, METRES.most), wide = (a, l) => Math.max(...all.map((r) => r[a] + r[l])) - Math.min(...all.map((r) => r[a])) + 2;
  return all.length > 0 && all.every((r) => [r.w, r.d].every((n) => n >= lo && n <= hi)) && wide('x', 'w') <= MAP_MOST && wide('z', 'd') <= MAP_MOST
    && all.every((a, i) => all.slice(i + 1).every((b) => a.x >= b.x + b.w + 1 || b.x >= a.x + a.w + 1 || a.z >= b.z + b.d + 1 || b.z >= a.z + a.d + 1));
}
/** The doors after the rooms changed: each still joins the two it joined, slid along its wall if it has to be. One with no place left goes. */
function mended(before, after) {
  const doors = [];
  for (const { was, now } of after.doors) {
    const pair = String(joins(before, was)), ok = (d, same) => { const j = joins(after, d); return j && (!same || String(j) === pair) && clear(doors, d); };
    let found = null;
    for (let i = 0; i <= MAP_MOST && !found; i++) found = [slid(now, i), slid(now, -i)].find((d) => ok(d, true)) || null;
    if (!found && ok(now, false)) found = now;             // it is still a door, to somewhere else
    if (found) doors.push(found);
  }
  return { rooms: after.rooms, doors };
}
/**
 * Room `id`'s wall moved `by` cells, out of the room when more than 0. It is one straight wall, so every room along it moves with it: those on
 * the same side get bigger, and those across get smaller. Null when it cannot.
 */
export function moveWall(place, plan, id, wall, by) {
  const at = edge(plan.rooms[id], wall), back = over(wall), group = new Map([[id, true]]);
  for (let more = true; more;) {
    more = false;
    for (const [k, r] of Object.entries(plan.rooms)) {
      if (group.has(k)) continue;
      const mine = edge(r, wall) === at, theirs = edge(r, back) === at;
      if ((mine || theirs) && [...group].some(([g, side]) => side !== mine && meet(span(plan.rooms[g], wall), span(r, wall)))) { group.set(k, mine); more = true; }
    }
  }
  const rooms = Object.fromEntries(Object.entries(plan.rooms).map(([k, r]) => [k, !group.has(k) ? r : group.get(k) ? grown(r, wall, by) : grown(r, back, -by)]));
  if (!stands(place, { rooms })) return null;
  const { dx, dz } = WALL[wall], along = dx ? 'z' : 'x';
  const doors = plan.doors.map((was) => {
    const here = was.along === along && across(was) === at && [...group.keys()].some((k) => meet(span(plan.rooms[k], wall), [from(was), from(was) + was.n]));
    return { was, now: here ? { ...was, x: was.x + dx * by, z: was.z + dz * by } : was };
  });
  return mended(plan, { rooms, doors });
}
/** The same, as far toward `want` as it goes: { plan, by }. */
// KEPT HERE: it moves the wall of a house's plan, with its doors. A wall in the way of a ball or a person is bounce.js or walker.js.
export function pushWall(place, plan, id, wall, want) {
  let best = { plan, by: 0 };
  for (let i = 1; i <= Math.abs(want); i++) { const by = Math.sign(want) * i, next = moveWall(place, plan, id, wall, by); if (!next) break; best = { plan: next, by }; }
  return best;
}

// ---- the doors -------------------------------------------------------------------------------------------------------------------------------
const BY_WALL = 0.6;                                                     // metres: nearer than this, a thing is in front of a door in that wall
/** What stands or hangs along a room's wall, as [from, to] in the plan's cells. */
// KEPT HERE: what is in the way of a new door, in the plan's own cells.
function alongWall(place, plan, id, wall, boxOf) {
  const r = plan.rooms[id], { dx, dz } = WALL[wall], [a, b] = span(r, wall), mid = (a + b) / 2, half = ((dx ? r.w : r.d) * place.cell) / 2, out = [];
  for (const t of (boxOf && place.rooms[id]?.things) || []) {
    const box = boxOf(t);
    if (t.wall ? t.wall !== wall || t.y - (box[1] * t.size) / 2 >= DOOR_HIGH : box[1] * t.size < 0.05) continue;       // high up, or a rug
    const [mx, mz] = t.wall ? [] : reach(t, box), wide = t.wall ? (box[0] * t.size) / 2 : dx ? mz : mx;
    if (!t.wall && half - (dx ? t.x * dx + mx : t.z * dz + mz) > BY_WALL) continue;
    const at = mid + (t.wall ? (wall === 'north' || wall === 'east' ? t.along : -t.along) : dx ? t.z : t.x) / place.cell;
    out.push([at - wide / place.cell, at + wide / place.cell]);
  }
  return out;
}
/**
 * A new door in a room's wall: { plan, door }, or null. Where the least is in its way, and then as near the middle as it can be. `to`: only
 * one that leads there. Without `boxOf` nothing is in the way.
 */
export function addDoor(place, plan, id, wall, to = null, boxOf = null) {
  const r = plan.rooms[id], n = cellsFor(place, METRES.door), [a, b] = span(r, wall), at = edge(r, wall), spots = [];
  for (let i = a; i + n <= b; i++) spots.push(WALL[wall].dx ? { x: at, z: i, n, along: 'z' } : { x: i, z: at, n, along: 'x' });
  // A tenth of a metre is not in the way: what hangs there moves over (`unhung`).
  const mid = (a + b - n) / 2, there = alongWall(place, plan, id, wall, boxOf), bad = new Map(spots.map((d) => [d, there.reduce((t, [p, q]) => t + Math.max(0, Math.min(q, from(d) + n) - Math.max(p, from(d)) - 0.1 / place.cell), 0)]));
  spots.sort((p, q) => bad.get(p) - bad.get(q) || Math.abs(from(p) - mid) - Math.abs(from(q) - mid));
  const door = spots.find((d) => { const j = joins(plan, d); return j && (!to || j.includes(to)) && clear(plan.doors, d); });
  return door ? { plan: { ...plan, doors: [...plan.doors, door] }, door } : null;
}
export const dropDoor = (plan, key) => ({ ...plan, doors: plan.doors.filter((d) => doorKey(d) !== key) });
/**
 * A door slid along its wall by about `want` cells: { plan, door }, or null when it stays. It keeps one of the two rooms it had, so it may come
 * to lead somewhere else. A `press` goes to the next place there is, over another door; a finger, to the nearest one to it.
 */
export function slideDoor(plan, key, want, { press = false } = {}) {
  const door = plan.doors.find((d) => doorKey(d) === key), others = plan.doors.filter((d) => d !== door);
  if (!door || !want) return null;
  const had = (joins(plan, door) || []).filter((k) => k !== 'out'), way = Math.sign(want), spots = [];
  for (let i = 1; i <= MAP_MOST; i++) { const d = slid(door, i * way); if (joins(plan, d)?.some((k) => had.includes(k)) && clear(others, d)) spots.push(i); }
  if (!spots.length) return null;
  const by = spots.reduce((a, b) => (Math.abs(b - Math.abs(want)) < Math.abs(a - Math.abs(want)) ? b : a));
  if (!press && Math.abs(want) < by / 2) return null;       // the finger is nearer to where it was
  const next = slid(door, by * way);
  return { plan: { ...plan, doors: plan.doors.map((d) => (d === door ? next : d)) }, door: next };
}

// ---- the rooms -------------------------------------------------------------------------------------------------------------------------------------
/** One more room outside that wall, with a door to it: { plan, id }, or null. As long as the wall and 3 metres deep, or the largest that has space. */
export function addRoom(place, plan, id, wall, boxOf = null) {
  const next = [...'abcdefghijklmnopqrstuvwxyz'].find((k) => !plan.rooms[k]);
  if (!next) return null;
  const r = plan.rooms[id], { dx, dz } = WALL[wall], [a, b] = span(r, wall), at = edge(r, wall), lo = cellsFor(place, METRES.least), tries = [];
  for (let deep = Math.max(lo, cellsFor(place, METRES.deep)); deep >= lo; deep--) for (let long = b - a; long >= lo; long--) for (let i = a; i + long <= b; i++) tries.push({ deep, long, i });
  const mid = (t) => Math.abs(t.i + t.long / 2 - (a + b) / 2);
  tries.sort((p, q) => q.deep * q.long - p.deep * p.long || mid(p) - mid(q));
  for (const { deep, long, i } of tries) {
    const start = (s) => (s > 0 ? at + 1 : at - deep), room = dx ? { x: start(dx), z: i, w: deep, d: long } : { x: i, z: start(dz), w: long, d: deep };
    const rooms = { ...plan.rooms, [next]: room };
    if (!stands(place, { rooms })) continue;
    // A door that led outside here now leads into the new room, and is the door to it.
    const done = mended(plan, { rooms, doors: plan.doors.map((d) => ({ was: d, now: d })) }), pair = String([id, next].sort());
    if (done.doors.some((d) => String(joins(done, d)) === pair)) return { plan: done, id: next };
    const made = addDoor(place, done, id, wall, next, boxOf);
    if (made) return { plan: made.plan, id: next };
  }
  return null;
}
/** A room and its doors taken away. Null for the last one. */
export function dropRoom(plan, id) {
  const { [id]: gone, ...rooms } = plan.rooms;
  if (!gone || !Object.keys(rooms).length) return null;
  return mended(plan, { rooms, doors: plan.doors.filter((d) => !joins(plan, d)?.includes(id)).map((d) => ({ was: d, now: d })) });
}

// ---- the place it stands for -------------------------------------------------------------------------------------------------------------------------
function mapOf(plan) {
  const all = Object.values(plan.rooms), x0 = Math.min(...all.map((r) => r.x)) - 1, z0 = Math.min(...all.map((r) => r.z)) - 1;
  const w = Math.max(...all.map((r) => r.x + r.w)) + 1 - x0, d = Math.max(...all.map((r) => r.z + r.d)) + 1 - z0, doors = new Map();
  for (const q of plan.doors) {
    const j = joins(plan, q);
    if (j) for (let i = 0; i < q.n; i++) doors.set(q.along === 'x' ? `${q.x + i},${q.z}` : `${q.x},${q.z + i}`, j.includes('out') ? '>' : 'D');
  }
  const letter = (x, z) => roomAt(plan, x, z) || doors.get(`${x},${z}`) || (isOut(plan, x, z) ? '.' : '#');
  return { x0, z0, map: Array.from({ length: d }, (_, z) => Array.from({ length: w }, (_, x) => letter(x + x0, z + z0)).join('')).join('\n') };
}
/** A thing in a room that changed: it stays where it is in the house, and what stood against a wall goes with that wall. */
function moved(place, id, t, was, now, box) {
  const step = (long0, long1, shift, v, half) => (long0 / 2 - Math.abs(v) - half < NEAR ? Math.sign(v) * (long1 / 2 - (long0 / 2 - Math.abs(v))) : v - shift);
  const c = place.cell, dx = (now.x + now.w / 2 - was.x - was.w / 2) * c, dz = (now.z + now.d / 2 - was.z - was.d / 2) * c;
  if (t.wall) {
    const q = WALL[t.wall], turned = !!q.dx, shift = -q.dz * dx + q.dx * dz;       // its own right is world_room3d.js wallFrame's
    return keepIn(place, id, { ...t, along: step((turned ? was.d : was.w) * c, (turned ? now.d : now.w) * c, shift, t.along, (box[0] * t.size) / 2) }, box);
  }
  const [mx, mz] = reach(t, box);
  return keepIn(place, id, { ...t, x: step(was.w * c, now.w * c, dx, t.x, mx), z: step(was.d * c, now.d * c, dz, t.z, mz) }, box);
}
/** What hangs where a door is now goes along the wall, to the nearest place that is free. With none, it stays. */
function unhung(place, id, boxOf) {
  const things = [...place.rooms[id].things], doors = doorsOf(place, id), size = sizeOf(place, id);
  things.forEach((t, i) => {
    if (!t.wall) return;
    const box = boxOf(t), wide = box[0] * t.size, low = (o, b) => o.y - (b[1] * o.size) / 2;
    if (low(t, box) >= DOOR_HIGH) return;
    const shut = doors.filter((d) => d.wall === t.wall).map((d) => [d.along, d.wide / 2]), hits = (list, v) => list.some(([at, half]) => Math.abs(v - at) < half + wide / 2);
    if (!hits(shut, t.along)) return;
    const rest = [...shut, ...things.filter((o) => o !== t && o.wall === t.wall).map((o) => [o.along, (boxOf(o)[0] * o.size) / 2])];
    const m = (WALL[t.wall].dx ? size[2] : size[0]) / 2 - wide / 2, spots = [];
    for (let v = -m; v <= m; v += 0.05) spots.push(v);
    const to = spots.filter((v) => !hits(rest, v)).sort((a, b) => Math.abs(a - t.along) - Math.abs(b - t.along))[0];
    if (to !== undefined) things[i] = keepIn(place, id, { ...t, along: to }, box);
  });
  return { ...place, rooms: { ...place.rooms, [id]: { ...place.rooms[id], things } } };
}
/**
 * The place with this plan: { place, x, z }, `x` and `z` the cell of the plan that is now the map's first. Null when it needs more bricks than a
 * model can have. `boxOf(thing)` is how big a thing is, [wide, high, deep]. A room that is new is plain and empty. Pure.
 */
export function withPlan(place, plan, boxOf) {
  const old = planOf(place), { map, x0, z0 } = mapOf(plan), names = new Set(Object.values(place.rooms).map((r) => r.name)), rooms = {};
  for (const id of Object.keys(plan.rooms).sort()) {
    rooms[id] = place.rooms[id] || { name: ROOM_NAMES.find((n) => !names.has(n)) || `Room ${id.toUpperCase()}`, walls: 'plaster', floor: 'pine', things: [] };
    names.add(rooms[id].name);
  }
  const doors = Object.fromEntries(plan.doors.filter((d) => d.look && joins(plan, d)).map((d) => [`${d.x - x0}_${d.z - z0}`, d.look]));
  let next = { ...place, map, rooms, doors };
  if (!readPlace(next) || !fitsBricks(next)) return null;
  for (const [id, now] of Object.entries(plan.rooms)) {
    const was = old.rooms[id];
    if (was && ['x', 'z', 'w', 'd'].some((k) => was[k] !== now[k])) next.rooms[id] = { ...rooms[id], things: rooms[id].things.map((t) => moved(next, id, t, was, now, boxOf(t))) };
    next = unhung(next, id, boxOf);
  }
  return { place: named(next), x: x0, z: z0 };
}
export const nameRoom = (place, id, name) => ({ ...place, rooms: { ...place.rooms, [id]: { ...place.rooms[id], name } } });
