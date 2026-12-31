// world_place.js — A PLACE SOMEBODY BUILDS: rooms, walls, doors and the things in it, AS DATA (row 2.837). No page and no picture.
//
// Mike, 2026-12-27: "you make your house out of the Nimrod bricks and you stick a door on there, and then you have like the model
// version of it, but that also opens up". So there is ONE small map, and both come from it: `modelOf` is the house in bricks
// (a brick_builder.js build, so the Brick builder opens it and can count it for printing), and world_room3d.js is a room of it at full
// size. Nothing is worked out twice, so the model and the inside agree.
//
// Checked first (register.py --find house / room / wall / door / level): brick_dungeon.js makes bricks from a map of letters, and this
// uses the same helpers (brick_board.js). Its rooms have no names and its walls no wallpaper. room_*.js are a dashboard's flat rooms.
// escape_design.js is one room with puzzles in it. None of them joins two rooms.
//
//   A PLACE: { format, id, kind: 'house', name, cell, high, map, rooms, doors, inside, last }
//     map     rows of letters, one a cell:  # wall   a to z the floor of that room   D a door between two rooms   > a door to outside   . outside
//     cell    how many metres one cell is at full size: THE SCALE OF THIS LEVEL. In the model a cell is one 40 mm brick.
//     inside  the id of the place this one stands in, or null. Not used yet: it is what "up a level" will follow.
//     rooms   { a: { id, name, walls, floor, wallhue, floorhue, things: [...] } } by its letter on the map. The hues, 0 to 359, only where one was picked
//     doors   { '<x>_<z>': { id, shape, mat, frame } } by the first cell of each door. It is one door, from both its sides
//     last    the highest number any id in it has had
//     rules   only where there are some: find and replace, by what things are (place_rules.js)
//     routes  only where there are some: the points somebody goes to (place_routes.js)
//   IDS THAT LAST (row 2.878, so something can be wired to a door or a lamp): a room is r1, a door d1, a thing t1, a rule k1, a route w1. An id goes where its
//   room, door or thing goes, and a number is not used a second time, or a wire to a lamp that is gone would come to work the next thing
//   put in. A room's LETTER is used again (there are 26), so a wire goes by its id. `named` gives an id to what has none, in the same
//   order every time: a house kept before there were ids gets the same ones on every device.
//   A THING: { id, of, x, z, y, turn, size, mat, look }  on the floor: metres from the room's middle, y how high, turn in degrees
//        or: { id, of, wall, along, y, size, mat, look }  on a wall: metres to the right of its middle (seen from inside)
//        a window also has { shape, view, cloth }: props3d.js WINDOW_SHAPES, window_view.js WINDOW_VIEWS, and its curtains: '', 'none', or a cloth
//        and, only where somebody chose it: hue, 0 to 359, its material turned to that color; and of a lamp, off: true, its light is out;
//        lighthue, its light in that color; brightness, 0 to 1, where 1 is as it came
//        tags: { is, of, walk }, what a person says it is, over what we say (model_tags.js)
//     of      a world_things.js name, or 'brick:<model id>'.   mat  a material's name, or '' for its own.   look  how a brick model is drawn: '', 'whole' (no holes), or 'smooth' (no edges either)
//
// A ROOM IS A RECTANGLE, for now. FOR any shape: a map can draw one. AGAINST: standing in an L-shaped room and looking at a wall needs
// more places to stand. world_plan.js moves the walls, and keeps every room a rectangle.
import { GRID, MAX_PARTS, newId, normalizeBuild } from './brick_builder.js';
import { mapRows, cutRuns, basePlates, settleOrder } from './brick_board.js';
import { material as onTheList } from './materials.js';
import { DOOR_SHAPES, WINDOW_SHAPES } from './props3d.js';
import { WINDOW_VIEWS } from './window_view.js';
import { readTags } from './model_tags.js';

export const FORMAT = 'nimrod.place.v1';
/** A place with rules or routes in it. It has a name of its own because a page still open from before would read it as v1, leave them out, and save it without them;
 *  so it says "a newer Nimrod wrote this" there instead. One with neither is still v1, and opens anywhere. */
export const FORMAT_RULES = 'nimrod.place.v2';
/** A place where something is turned or sized in between the steps (row 2.884, a smooth drag). The same reason: a page from before would read a turn of 30 as 45 and a
 *  size of 1.4 as 1, and save that. It may have rules and routes too. What is marked v1 or v2 is still read by the steps, as it always was. */
export const FORMAT_FREE = 'nimrod.place.v3';
const KNOWN = [FORMAT, FORMAT_RULES, FORMAT_FREE];
const between = (t) => !SIZES.includes(t.size) || (!t.wall && t.turn % TURN_STEP !== 0);
/** With the mark it needs, for what is in it now. */
export const stamped = (p) => ({ ...p, format: Object.values(p.rooms || {}).some((r) => r.things.some(between)) ? FORMAT_FREE : p.rules?.length || p.routes?.length ? FORMAT_RULES : FORMAT });
/** Guesses, as RULES_MAX: a house full of guards, and a walk with more turns than anybody would place by hand. */
export const ROUTES_MAX = 24, POINTS_MAX = 40;
/** How fast somebody on a route goes, metres a second: a stroll. Half of what a player does (walker.js), so they can be caught up with. */
export const STROLL = 1.2;
/** The most rules in one place. A guess: more than anybody would read down a list, and few enough to look through for every thing in a room. */
export const RULES_MAX = 24;
/** The most things in one room. A guess: nobody has measured it on a small computer. Raising it needs no other change. */
export const THINGS_MAX = 40;
export const SIZES = Object.freeze([0.5, 0.75, 1, 1.25, 1.5, 2]);      // small enough steps to see, few enough to press through
export const TURN_STEP = 45;
/** The next of those sizes up (`way` 1) or down (-1), from any size at all; the same size when there is none. */
export const nextSize = (size, way) => (way > 0 ? SIZES.find((s) => s > size) : SIZES.findLast((s) => s < size)) ?? size;
/** The next step round, from any turn: from 30 it is 45. */
export const nextTurn = (turn) => ((Math.floor(turn / TURN_STEP) + 1) * TURN_STEP) % 360;
/** A turn and a size as a place keeps them when they are not by the steps: a whole degree, and two decimals between the smallest and the biggest. */
export const freeTurn = (v) => ((Math.round(v) % 360) + 360) % 360;
export const freeSize = (v) => Math.round(Math.min(SIZES.at(-1), Math.max(SIZES[0], v)) * 100) / 100;
export const WALLS = Object.freeze(['north', 'east', 'south', 'west']);
/** Each wall: which way it lies from the room, and the turn that makes a thing on it face the room (as props3d.js roomShell has them). */
export const WALL = Object.freeze({
  north: Object.freeze({ dx: 0, dz: -1, turn: 0 }), east: Object.freeze({ dx: 1, dz: 0, turn: -90 }),
  south: Object.freeze({ dx: 0, dz: 1, turn: 180 }), west: Object.freeze({ dx: -1, dz: 0, turn: 90 }),
});
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const num = (v, lo, hi, or) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
const tidy = (v) => Math.round(v * 1000) / 1000 + 0;          // a millimetre at full size, and no -0

// ---- the house to start from --------------------------------------------------------------------------------------------------
const thing = (id, of, x, z, turn = 0, more = {}) => ({ id, of, x, z, y: 0, turn, size: 1, mat: '', look: '', ...more });
const hung = (id, of, wall, along, y, more = {}) => ({ id, of, wall, along, y, size: 1, mat: '', look: '', ...more });
/** Two rooms and a door between them. A cell is half a metre, so a door two cells wide is a real door, and the bricks stay few. */
export function starterHouse(id = HOME) {
  const side = '#'.repeat(21), row = (mid) => `#${'a'.repeat(10)}${mid}${'b'.repeat(8)}#`;
  return named({
    format: FORMAT, id, kind: 'house', name: 'Starter house', cell: 0.5, high: 2.5, inside: null,
    map: [side, row('#'), row('#'), row('#'), row('D'), row('D'), row('#'), row('#'), row('#'), `####>>${'#'.repeat(15)}`].join('\n'),
    doors: {},
    rooms: {
      a: { name: 'Living room', walls: 'greenwall', floor: 'floorboards', things: [
        thing('t1', 'rug', 0, 0), thing('t2', 'sofa', 0, -1.45), thing('t3', 'fireplace', -2.05, 0, 90), thing('t4', 'tallclock', 2.1, -1.7),
        thing('t5', 'bookcase', -1.75, -1.78), thing('t6', 'armchair', -1.75, 1.3, 135), thing('t7', 'floorlamp', 1.35, -1.6), thing('t8', 'plant', 2.1, 1.6),
        hung('t9', 'window', 'south', -1.3, 1.45), hung('t10', 'picture', 'north', 0, 1.65)] },
      b: { name: 'Bedroom', walls: 'bluewall', floor: 'pine', things: [
        thing('t1', 'brick:base-bed', 0.9, -1, 0, { mat: 'oak', look: 'smooth' }), thing('t2', 'rug', -0.3, 0.7), thing('t3', 'chest', 1.4, 1.6, 180),
        thing('t4', 'cupboard', -1.3, -1.7), hung('t5', 'window', 'east', 0, 1.45), hung('t6', 'wallclock', 'south', 0, 1.8)] },
    },
  });
}
/** What every house was called before each had an id of its own. */
export const HOME = 'home';
/** An id for a new house. The time, and four letters at random: two devices may start one in the same millisecond, and 1.7 million to one is enough. */
export const houseId = (now = Date.now()) => `h${Math.round(now).toString(36)}${Math.floor(Math.random() * 36 ** 4).toString(36).padStart(4, '0')}`;

// ---- ids that last --------------------------------------------------------------------------------------------------------------
const BRICK_AS = ['whole', 'smooth'];
export const BODY = 'body';        // the `look` of one of our people who has a 3D body and is not paper (cast_body.js)
const isId = (kind, v) => typeof v === 'string' && v[0] === kind && /^.[1-9]\d{0,8}$/.test(v);
/** The highest number used in a place, by what is in it now or by what was. */
export function lastOf(place) {
  const of = (o) => Object.values(o || {}), ids = [...of(place.rooms).flatMap((r) => [r.id, ...r.things.map((t) => t.id)]), ...of(place.doors).map((d) => d?.id), ...of(place.rules).map((k) => k?.id), ...of(place.routes).map((k) => k?.id)];
  return ids.reduce((n, id) => (isId(id?.[0], id) ? Math.max(n, Number(id.slice(1))) : n), Number.isInteger(place.last) ? place.last : 0);
}
/** The place with an id for every room and door, and `last`. Those that have one keep it; an entry for a door that is not there is left out. Pure. */
export function named(place) {
  let last = lastOf(place);
  const taken = new Set(), rooms = {}, doors = {}, keep = (kind, id) => { const v = isId(kind, id) && !taken.has(id) ? id : `${kind}${last += 1}`; taken.add(v); return v; };
  for (const k of Object.keys(place.rooms).sort()) { const { id, ...r } = place.rooms[k]; rooms[k] = { id: keep('r', id), ...r }; }
  for (const k of Object.keys(rooms)) for (const d of doorsOf(place, k)) if (!own(doors, d.key)) doors[d.key] = { id: keep('d', d.id), shape: d.shape, mat: d.mat, frame: d.frame };
  const rules = (place.rules || []).map((k) => ({ ...k, id: keep('k', k.id) })), routes = (place.routes || []).map((k) => ({ ...k, id: keep('w', k.id) }));
  return { ...place, rooms, doors, ...(rules.length ? { rules } : {}), ...(routes.length ? { routes } : {}), last };
}

// ---- reading the map ----------------------------------------------------------------------------------------------------------
const isRoom = (c) => c.length === 1 && c >= 'a' && c <= 'z';
/** The cells of one room: { x, z, w, d } of the rectangle round them, and `full` when they fill it. */
export function cellsOf(map, letter) {
  let x0 = Infinity, z0 = Infinity, x1 = -1, z1 = -1, n = 0;
  for (let z = 0; z < map.d; z++) for (let x = 0; x < map.w; x++) if (map.is(x, z) === letter) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); n += 1; }
  return n ? { x: x0, z: z0, w: x1 - x0 + 1, d: z1 - z0 + 1, full: n === (x1 - x0 + 1) * (z1 - z0 + 1) } : null;
}
/** A room at full size: [wide, high, deep] in metres. */
export function sizeOf(place, id) { const c = cellsOf(mapRows(place.map), id); return [c.w * place.cell, place.high, c.d * place.cell]; }
/**
 * Every door seen from room `id`: [{ id, key, wall, along, wide, to }]. `key` its first cell, as in `place.doors`. `along` metres to the right of the wall's middle, seen from inside;
 * `to` the room it leads to, or null for outside; `shape`, `mat` and `frame` how it looks. A door has the same id from both its sides.
 */
export function doorsOf(place, id) {
  const map = mapRows(place.map), c = cellsOf(map, id), out = [];
  if (!c) return out;
  for (const wall of WALLS) {
    const { dx, dz } = WALL[wall], long = dx ? c.d : c.w;
    const at = (i) => (dx ? [dx > 0 ? c.x + c.w : c.x - 1, c.z + i] : [c.x + i, dz > 0 ? c.z + c.d : c.z - 1]);
    for (let i = 0; i < long; i++) {
      const letter = map.is(...at(i));
      if (letter !== 'D' && letter !== '>') continue;
      let n = 1; while (i + n < long && map.is(...at(i + n)) === letter) n += 1;
      const [x, z] = at(i), far = map.is(x + dx, z + dz), mid = (i + n / 2 - long / 2) * place.cell;
      // Right is toward +x on the north wall and +z on the east one, and the other way on the two across from them.
      const key = `${x}_${z}`, had = own(place.doors || {}, key) ? place.doors[key] : null;
      out.push({ id: isId('d', had?.id) ? had.id : `door_${key}`, key, wall, along: tidy(wall === 'north' || wall === 'east' ? mid : -mid), wide: tidy(n * place.cell), to: letter === 'D' && isRoom(far) ? far : null, ...cleanDoor(had) });
      i += n - 1;
    }
  }
  return out;
}

// ---- a place from anywhere ------------------------------------------------------------------------------------------------------
const word = (v, or, most = 40) => (typeof v === 'string' && v.trim() ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, most) : or);
const material = (v, or) => (typeof v === 'string' && onTheList(v) ? v : or);
/** A door's own look, made safe: { shape, mat, frame }. Pure. */
export const cleanDoor = (d) => ({ shape: DOOR_SHAPES.includes(d?.shape) ? d.shape : DOOR_SHAPES[0], mat: material(d?.mat, ''), frame: material(d?.frame, '') });
/** A picked hue as 0 to 359, under the name it is kept by; nothing when there is none. */
const hueAs = (key, v) => (Number.isFinite(v) ? { [key]: ((Math.round(v) % 360) + 360) % 360 } : {});
/** What a window has of its own; what is as it came is left out. */
function cleanWindow(t) {
  const cloth = t.cloth === 'none' ? 'none' : material(t.cloth, '');
  return { ...(typeof t.shape === 'string' && own(WINDOW_SHAPES, t.shape) && t.shape !== 'square' ? { shape: t.shape } : {}), ...(t.view && WINDOW_VIEWS.some((v) => v.id === t.view) ? { view: t.view } : {}), ...(cloth ? { cloth } : {}) };
}
/** A rule made safe (place_rules.js), or null when it has nothing to find or nothing to change it to. Its id is not looked at here. Pure. */
export function cleanRule(k) {
  const { is, of } = readTags(k?.find), thing = typeof k?.to?.thing === 'string' && /^[\w:-]{1,60}$/.test(k.to.thing) ? k.to.thing : null, mat = material(k?.to?.of, null);
  if ((!is && !of) || (!thing && !mat)) return null;
  return { id: k.id, find: { ...(is ? { is } : {}), ...(of ? { of } : {}) }, to: thing ? { thing } : { of: mat }, ...(k.off === true ? { off: true } : {}) };
}
/** A route made safe (place_routes.js), or null when it has not two points. A point in a room that is gone stays: Undo may bring the room back. Pure. */
export function cleanRoute(r) {
  const points = (Array.isArray(r?.points) ? r.points : []).filter((p) => isId('r', p?.room) && Number.isFinite(p.x) && Number.isFinite(p.z)).slice(0, POINTS_MAX).map((p) => ({ room: p.room, x: tidy(num(p.x, -50, 50, 0)), z: tidy(num(p.z, -50, 50, 0)),
    ...(p.y > 0 ? { y: tidy(num(p.y, 0, 20, 0)) } : {}), ...(p.wait > 0 ? { wait: tidy(num(p.wait, 0, 3600, 0)) } : {}), ...(Number.isFinite(p.face) ? { face: ((Math.round(p.face) % 360) + 360) % 360 } : {}) }));
  if (points.length < 2) return null;
  const who = isId('r', r.who?.room) && isId('t', r.who?.thing) ? { room: r.who.room, thing: r.who.thing } : null;
  return { id: r.id, name: word(r.name, 'Route'), go: ['back', 'around', 'once'].includes(r.go) ? r.go : 'back', speed: tidy(num(r.speed, 0.1, 10, STROLL)), who, points, ...(r.off === true ? { off: true } : {}) };
}
/** `free`: from a place marked FORMAT_FREE, where a turn and a size in between are meant. */
function cleanThing(t, i, taken, free = false) {
  if (!t || typeof t !== 'object' || typeof t.of !== 'string' || !/^[\w:-]{1,60}$/.test(t.of)) return null;
  let id = typeof t.id === 'string' && /^t\d{1,9}$/.test(t.id) ? t.id : `t${i + 1}`;
  for (let n = 1; taken.has(id); n++) id = `t${n}`;
  taken.add(id);
  const both = { id, of: t.of, y: tidy(num(t.y, 0, 20, 0)), size: SIZES.includes(t.size) ? t.size : free && Number.isFinite(t.size) ? freeSize(t.size) : 1, mat: material(t.mat, ''), look: BRICK_AS.includes(t.look) || (t.look === BODY && t.of.startsWith('cast:')) ? t.look : '', ...(t.of === 'window' ? cleanWindow(t) : {}), ...hueAs('hue', t.hue), ...(t.off === true ? { off: true } : {}), ...hueAs('lighthue', t.lighthue), ...(Number.isFinite(t.brightness) && t.brightness < 1 ? { brightness: tidy(num(t.brightness, 0, 1, 1)) } : {}) };
  if (t.of.startsWith('mine:') && typeof t.move === 'string' && /^[\w-]{1,40}\.\d{1,4}$/.test(t.move)) both.move = t.move;        // which movement of whose: models_kept.js
  const said = readTags(t.tags); if (Object.keys(said).length) both.tags = said;
  if (typeof t.wall === 'string' && own(WALL, t.wall)) return { ...both, wall: t.wall, along: tidy(num(t.along, -50, 50, 0)) };
  return { ...both, x: tidy(num(t.x, -50, 50, 0)), z: tidy(num(t.z, -50, 50, 0)), turn: free ? freeTurn(num(t.turn, -3600, 3600, 0)) : ((Math.round(num(t.turn, -3600, 3600, 0) / TURN_STEP) * TURN_STEP) % 360 + 360) % 360 };
}
/** Is it kept in a form this file does not know? Then a newer Nimrod wrote it, and it is not for this one to write over. */
export const isNewer = (p) => typeof p?.format === 'string' && !KNOWN.includes(p.format);
/** A place as kept, made safe; null when it cannot be stood in. Things past the most are left out. Pure. */
export function readPlace(p) {
  if (!p || typeof p !== 'object' || !KNOWN.includes(p.format) || typeof p.map !== 'string' || p.map.length > 5000 || !p.rooms || typeof p.rooms !== 'object') return null;
  const map = mapRows(p.map), rooms = {};
  if (map.w > 64 || map.d > 64) return null;              // 64 cells is the widest floor the Brick builder has
  for (const id of [...new Set(p.map)].filter(isRoom).sort()) {
    const c = cellsOf(map, id), r = own(p.rooms, id) && p.rooms[id] && typeof p.rooms[id] === 'object' ? p.rooms[id] : {}, taken = new Set();
    if (!c?.full) return null;
    rooms[id] = { ...(isId('r', r.id) ? { id: r.id } : {}), name: word(r.name, `Room ${id.toUpperCase()}`), walls: material(r.walls, 'plaster'), floor: material(r.floor, 'floorboards'), ...hueAs('wallhue', r.wallhue), ...hueAs('floorhue', r.floorhue),
      things: (Array.isArray(r.things) ? r.things : []).slice(0, THINGS_MAX).map((t, i) => cleanThing(t, i, taken, p.format === FORMAT_FREE)).filter(Boolean) };
  }
  if (!Object.keys(rooms).length) return null;
  const rules = (Array.isArray(p.rules) ? p.rules : []).map(cleanRule).filter(Boolean).slice(0, RULES_MAX);
  const routes = (Array.isArray(p.routes) ? p.routes : []).map(cleanRoute).filter(Boolean).slice(0, ROUTES_MAX);
  return named({ format: stamped({ rooms, rules, routes }).format, ...(rules.length ? { rules } : {}), ...(routes.length ? { routes } : {}), id: typeof p.id === 'string' && /^[\w-]{1,40}$/.test(p.id) ? p.id : HOME, kind: 'house', name: word(p.name, 'My house', 60),
    cell: num(p.cell, 0.1, 5, 0.5), high: num(p.high, 1.5, 10, 2.5), inside: typeof p.inside === 'string' ? p.inside.slice(0, 40) : null, map: map.rows.join('\n'), rooms, doors: p.doors && typeof p.doors === 'object' ? p.doors : {}, last: Number.isInteger(p.last) ? num(p.last, 0, 1e8, 0) : 0 });
}

// ---- changing it: each gives a new place, and the old one is still good for Undo -----------------------------------------------------
export const thingIn = (place, room, id) => place.rooms[room]?.things.find((t) => t.id === id) || null;
const withRoom = (place, room, change) => ({ ...place, rooms: { ...place.rooms, [room]: { ...place.rooms[room], ...change } } });
const HUE_OF = Object.freeze({ walls: 'wallhue', floor: 'floorhue' });
/** Other wallpaper, or another floor. It comes in its own color: a tint left on it would make "Blue wallpaper" red. */
export function paintRoom(place, room, part, name) { return own(HUE_OF, part) && onTheList(name) ? withRoom(tintRoom(place, room, part, null), room, { [part]: name }) : place; }
/** The walls or the floor turned to a hue, or with null back to their own color. */
export function tintRoom(place, room, part, hue) {
  if (!own(HUE_OF, part)) return place;
  const { [HUE_OF[part]]: gone, ...r } = place.rooms[room];
  return { ...place, rooms: { ...place.rooms, [room]: { ...r, ...hueAs(HUE_OF[part], hue) } } };
}
/** One more thing, in the room's middle or in the middle of `wall`: { place, id }, or null when the room has as many as it takes. */
export function addThing(place, room, of, { wall = null, y = 0, turn = 0 } = {}) {
  const { things } = place.rooms[room];
  if (things.length >= THINGS_MAX) return null;
  const last = lastOf(place) + 1, id = `t${last}`;
  return { id, place: withRoom({ ...place, last }, room, { things: [...things, wall ? hung(id, of, wall, 0, y) : thing(id, of, 0, 0, turn)] }) };
}
/** A door's look changed, by its id (doorsOf): { shape, mat, frame }, or some of them. */
export function changeDoor(place, id, change) {
  const key = Object.keys(place.doors).find((k) => place.doors[k].id === id);
  return key ? { ...place, doors: { ...place.doors, [key]: { id, ...cleanDoor({ ...place.doors[key], ...change }) } } } : place;
}
export const removeThing = (place, room, id) => stamped(withRoom(place, room, { things: place.rooms[room].things.filter((t) => t.id !== id) }));
export const changeThing = (place, room, id, change) => stamped(withRoom(place, room, { things: place.rooms[room].things.map((t) => (t.id === id ? { ...t, ...change } : t)) }));
/**
 * Where a thing may stand, near where it was asked to: inside the walls. `box` is how big it is before turning, [wide, high, deep].
 * Things may stand in each other. FOR stopping them: it looks tidier. AGAINST: a rug goes under a table and a lantern on it.
 */
export function keepIn(place, room, t, box) {
  const [w, h, d] = sizeOf(place, room), [bw, bh, bd] = box.map((v) => v * t.size), slack = (long, wide) => Math.max(0, (long - wide) / 2);
  if (t.wall) {
    const m = slack(WALL[t.wall].dx ? d : w, bw);
    return { ...t, along: tidy(num(t.along, -m, m, 0)), y: tidy(num(t.y, Math.min(bh / 2, h / 2), Math.max(h - bh / 2, h / 2), h / 2)) };
  }
  const a = (t.turn * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), mx = slack(w, bw * c + bd * s), mz = slack(d, bw * s + bd * c);
  return { ...t, x: tidy(num(t.x, -mx, mx, 0)), z: tidy(num(t.z, -mz, mz, 0)), y: tidy(num(t.y, 0, Math.max(0, h - bh), 0)) };
}

/** How far a thing reaches from its middle, as it is turned: [x, z]. */
export function reach(t, box) {
  const [w, , d] = box.map((v) => (v * t.size) / 2), a = (t.turn * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return [w * c + d * s, w * s + d * c];
}
/**
 * A place along its wall for a new thing, at the height it has: the nearest to the middle where it is over no door and nothing else that hangs, and not behind what
 * stands against the wall. When there is none, a bookcase in front of it is let be; and when there is still none, where it was. Pure.
 */
function freeOnWall(place, room, t, sizeOfThing) {
  const DOOR_TOP = 2.1, AGAINST = 0.3, STEP = 0.05;        // metres: a door with its frame (props3d.js door()); how near a wall is against it; fine enough to fit between two things
  const [w, , d] = sizeOf(place, room), { dx, dz } = WALL[t.wall], box = sizeOfThing(t), wide = box[0] * t.size, low = t.y - (box[1] * t.size) / 2, top = low + box[1] * t.size;
  const shut = doorsOf(place, room).filter((o) => o.wall === t.wall && low < DOOR_TOP).map((o) => [o.along, o.wide / 2]), front = [];
  for (const o of place.rooms[room].things) {
    if (o.id === t.id || (o.wall && o.wall !== t.wall)) continue;
    const b = sizeOfThing(o).map((v) => v * o.size);
    if (o.wall) { if (Math.abs(o.y - t.y) < (b[1] + box[1] * t.size) / 2) shut.push([o.along, b[0] / 2]); continue; }
    const [mx, mz] = reach(o, sizeOfThing(o)), off = dx ? w / 2 - o.x * dx - mx : d / 2 - o.z * dz - mz;
    if (off < AGAINST && o.y + b[1] > low && o.y < top) front.push([o.x * -dz + o.z * dx, dx ? mz : mx]);
  }
  const most = Math.max(0, ((dx ? d : w) - wide) / 2), free = (list) => {
    for (let far = 0; far <= most + 1e-9; far += STEP) for (const v of [far, -far]) if (list.every(([at, half]) => Math.abs(v - at) >= half + wide / 2)) return v;
    return null;
  };
  const along = free([...shut, ...front]) ?? free(shut);
  return along === null ? t : { ...t, along: tidy(along) };
}
/**
 * A place on the floor for a new thing: the nearest to the room's middle where it stands in nothing else and in front of no door. The middle
 * when there is none, or when it lies flat. One for a wall: along it, see freeOnWall; `t` itself, the same object, when its wall has no free spot, so a page
 * can say so. `sizeOfThing(t)` gives a thing's box. Pure.
 */
export function openSpot(place, room, t, sizeOfThing, step = 0.25) {
  const FLAT = 0.05, box = sizeOfThing(t);                 // metres: a rug, which things stand on
  if (t.wall) return freeOnWall(place, room, t, sizeOfThing);
  if (box[1] * t.size < FLAT) return t;
  const [w, , d] = sizeOf(place, room), [mx, mz] = reach(t, box), taken = [];
  for (const o of place.rooms[room].things) {
    if (o.wall || o.id === t.id) continue;
    const b = sizeOfThing(o); if (b[1] * o.size >= FLAT) taken.push([o.x, o.z, ...reach(o, b)]);
  }
  for (const o of doorsOf(place, room)) {                  // a door as wide as it is, and as far into the room, to open and walk through
    const { dx, dz } = WALL[o.wall], k = o.wide / 2;
    taken.push([dx * (w / 2 - k) - dz * o.along, dz * (d / 2 - k) + dx * o.along, k, k]);
  }
  const spots = [];
  for (let x = 0; x <= w / 2 - mx; x += step) for (let z = 0; z <= d / 2 - mz; z += step) spots.push([x, z], [-x, z], [x, -z], [-x, -z]);
  spots.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  const free = spots.find(([x, z]) => taken.every(([ox, oz, rx, rz]) => Math.abs(x - ox) >= mx + rx || Math.abs(z - oz) >= mz + rz));
  return free ? { ...t, x: tidy(free[0]), z: tidy(free[1]) } : t;
}

// ---- the model ----------------------------------------------------------------------------------------------------------------------
const GROUND = 'theme1', WALL_COLOR = '#d9cfbb', DOOR = '#8a6040';       // the walls and doors are plain, so the rooms' own floors are what is seen
/**
 * The place in bricks. A door is a real gap, with the wall's top row laid across it. `cut`: every wall but the two at the back is
 * one brick high, so the rooms can be seen; false for the whole of every wall. `base` false leaves out the plates under it all, for a picture:
 * they are hidden there, and a flat drawing shows their corners through the floor. Pure.
 */
export function modelOf(place, how = {}) {
  const { w, d } = mapRows(place.map);
  return normalizeBuild({ id: newId(), name: place.name, floor: { w: w * GRID, d: d * GRID }, parts: modelParts(place, how), dowels: { mode: 'practical' } });
}
/** Whether the whole house is no more bricks than a model can have. More would be left out of it, and that is a house with holes in its walls. */
export const fitsBricks = (place) => modelParts(place, { cut: false }).length <= MAX_PARTS;
function modelParts(place, { cut = true, base = true } = {}) {
  const map = mapRows(place.map), { w, d, is } = map, parts = [];
  const add = (part, x, z, cw, cl, h, colour) => parts.push({ id: `p${parts.length + 1}`, part, w: cw * GRID, l: cl * GRID, h, x: x * GRID, z: z * GRID, y: 0, rot: 0, colour });
  if (base) basePlates(w, d, (x, z, cw, cl) => add('baseplate', x, z, cw, cl, 5, GROUND));
  for (const [id, r] of Object.entries(place.rooms)) for (const q of cutRuns(map, id)) add('flat', q.x, q.z, q.w, q.d, 10, onTheList(r.floor).color);
  const rows = Math.max(2, Math.round(place.high / place.cell)), low = (x, z) => cut && x > 0 && z > 0;
  const lay = (test, h) => { for (const q of cutRuns({ w, d, is: (x, z) => (test(is(x, z), x, z) ? '#' : '.') }, '#')) add('brick', q.x, q.z, q.w, q.d, h, WALL_COLOR); };
  lay((c, x, z) => c === '#' && low(x, z), GRID);
  lay((c, x, z) => c === '#' && !low(x, z), (rows - 1) * GRID);
  lay((c, x, z) => (c === '#' || c === 'D' || c === '>') && !low(x, z), GRID);
  // A door's own floor goes in last, in single squares: laid before the row above it, that row would come to rest one step up.
  const rest = settleOrder(parts), doors = [], y = base ? 5 : 0;
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) if (is(x, z) === 'D' || is(x, z) === '>') doors.push({ id: `d${doors.length + 1}`, part: 'baseplate', w: GRID, l: GRID, h: 5, x: x * GRID, z: z * GRID, y, rot: 0, colour: DOOR });
  return [...rest, ...doors];
}
