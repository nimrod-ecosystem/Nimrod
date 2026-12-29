// place_ways.js — WALKING ABOUT IN A HOUSE SOMEBODY BUILT: what there is to stand on in each room, by its tags, and the way through the doors (row 2.895, step 3).
// walk_ways.js finds the way in one room; world_place.js is the house. Where the furniture is and what a rule made of it are both as they are drawn.
//
// ROOM BY ROOM, because each room has its own middle at 0,0. FOR one big floor: one search. AGAINST: a thing's place is kept by its room, and a house of twenty
// rooms would all be searched to cross one.
import { sizeOf, doorsOf, keepIn, reach, WALL } from './world_place.js';
import { dressed } from './place_rules.js';
import { tagsOf } from './world_things.js';
import { walkOf } from './tag_find.js';
import { groundFor, wayTo, PERSON } from './walk_ways.js';

/**
 * One room to walk in, for walk_ways.js groundFor: { size, floor, solids }. `maker` world_things.js createMaker's, for how big a thing is; `now` as
 * world_room3d.js roomScene has it. What hangs on a wall is out of the way. Pure.
 */
export function roomToWalk(place, room, maker, { now = {} } = {}) {
  const row = maker.row?.() || null, size = sizeOf(place, room), r = dressed(place, { row, now, room }).rooms[room], solids = [];
  for (const was of r.things) {
    const live = now[was.id] || {};
    if (was.wall || live.shown === false) continue;
    const t = { ...was, ...Object.fromEntries(['x', 'z', 'y', 'turn', 'size'].filter((k) => Number.isFinite(live[k])).map((k) => [k, live[k]])) }, box = maker.get(t).size, kept = keepIn(place, room, t, box), [rx, rz] = reach(kept, box);
    solids.push({ id: t.id, x: kept.x, z: kept.z, y: kept.y, w: rx * 2, d: rz * 2, h: box[1] * kept.size, walk: walkOf(tagsOf(was, row)) });
  }
  return { size, floor: walkOf({ is: ['floor'], of: r.floor }), solids };
}
/** In front of a door, inside the room: [x, 0, z], as far from the wall as somebody needs to stand. Pure. */
export function atDoor(place, room, door, who = PERSON) {
  const [w, , d] = sizeOf(place, room), { dx, dz } = WALL[door.wall], off = (who.wide ?? PERSON.wide) / 2;
  return [dx * (w / 2 - off) - dz * door.along, 0, dz * (d / 2 - off) + dx * door.along];
}
/**
 * The way from one spot to another, through as many rooms as it takes: { legs: [{ room, points, door }], cost, long }, or null. `door` is the id of the one to go
 * through at the end of that leg. `from` and `to` are { room, at: [x, y, z] }. The best way, and not the fewest doors: every door costs what it took to get to
 * it. A door too low or too narrow for this walker is no way for them. Pure.
 */
export function wayThrough(place, maker, from, to, { who = PERSON, now = {}, tallDoor = 2.05 } = {}) {
  if (!place.rooms[from?.room] || !place.rooms[to?.room]) return null;
  const W = { ...PERSON, ...who }, grounds = new Map(), ground = (k) => { if (!grounds.has(k)) grounds.set(k, groundFor(roomToWalk(place, k, maker, { now }), W)); return grounds.get(k); };
  const fits = (d) => d.to && place.rooms[d.to] && d.wide >= W.wide && Math.min(tallDoor, place.high) >= W.tall, near = W.wide;
  // The search is over doors, few enough that the next best is simply looked for. `open`: somebody standing in `room` at `at`, and how they came.
  const open = [{ room: from.room, at: from.at, cost: 0, long: 0, legs: [] }], done = new Set(); let best = null;
  while (open.length) {
    open.sort((a, b) => a.cost - b.cost);
    const s = open.shift(), key = s.key || 'start';
    if (best && s.cost >= best.cost) break;
    if (done.has(key)) continue;
    done.add(key);
    const go = (at, door, within) => { const w = wayTo(ground(s.room), s.at, at, { within }); return w && { cost: s.cost + w.cost, long: s.long + w.long, legs: [...s.legs, { room: s.room, points: w.points, door }] }; };
    if (s.room === to.room) { const end = go(to.at, null, Infinity); if (end && (!best || end.cost < best.cost)) best = end; }
    for (const d of doorsOf(place, s.room).filter(fits)) {
      const there = doorsOf(place, d.to).find((x) => x.id === d.id), next = `${d.id}>${d.to}`;
      if (!there || done.has(next)) continue;
      const got = go(atDoor(place, s.room, d, W), d.id, near);                 // a wardrobe in front of a door shuts it
      if (got) open.push({ ...got, room: d.to, at: atDoor(place, d.to, there, W), key: next });
    }
  }
  return best;
}
