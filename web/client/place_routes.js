// place_routes.js — ROUTES IN A PLACE SOMEBODY BUILDS: the points somebody goes to, and where they are at any moment (row 2.895, step 4). No picture, no clock.
//
// Mike, 2026-12-29: "We want some sort of a waypoint editor ... here's a square, here's this shape ... this guy goes back and forth between these two things."
//
// CHECKED FIRST (register.py --find route waypoint patrol): brick_board.js has a board game's road, and village_day.js has people who are somewhere by the
// clock. Nothing kept points for somebody to go to. The way from one point to the next is place_ways.js.
//
//   A ROUTE: { id: 'w4', name, go, speed, who, points, off }     kept in `place.routes`
//     go      'back' there and back again, 'around' from the last to the first and on, or 'once' and stay there
//     speed   metres a second
//     who     { room, thing } the thing that walks it, by their ids, or null while nobody does
//     points  [{ room, x, z, y, wait, face }]     `room` a room's id (r1), not its letter, which is used again; `wait` seconds; `face` degrees, or left out
//
// WHERE THEY ARE COMES FROM THE CLOCK, and not from moving them a little at a time. FOR a little at a time: it is how games do it, and somebody can be stopped.
// AGAINST, and it wins: a guard in another room costs nothing until you look, is where they would have been when you do, and is in the same place on two screens.
// It holds until something interrupts them. Then walker.js takes over from where whereAt says they are, and that is for whoever writes the chase.
import { lastOf, cleanRoute, stamped, ROUTES_MAX, POINTS_MAX } from './world_place.js';
import { wayThrough, roomToWalk } from './place_ways.js';
import { PERSON, groundFor } from './walk_ways.js';

export const GO = Object.freeze({ back: 'There and back', around: 'Around and around', once: 'Once' });
/** How many points a circle has. Enough to look round from above, few enough to move one by hand. */
const ROUND = 12;
/**
 * The points of a shape, around `at` [x, z] in a room: 'line' two points, 'square' its four corners, 'circle'. `wide` and `deep` are the whole of it, metres. Pure.
 */
export function shapePoints(shape, { room, at = [0, 0], wide = 2, deep = wide } = {}) {
  const [x, z] = at, w = wide / 2, d = deep / 2, put = (list) => list.map(([a, b]) => ({ room, x: x + a, z: z + b }));
  if (shape === 'line') return put([[-w, 0], [w, 0]]);
  if (shape === 'square') return put([[-w, -d], [w, -d], [w, d], [-w, d]]);
  if (shape === 'circle') return put(Array.from({ length: ROUND }, (_, i) => { const a = (i / ROUND) * Math.PI * 2; return [Math.sin(a) * w, -Math.cos(a) * d]; }));
  return [];
}

// ---- changing them: each gives a new place ------------------------------------------------------------------------------------------
const withRoutes = (place, routes) => { const { routes: gone, ...p } = place; return stamped(routes.length ? { ...p, routes } : p); };
/** One more route: { place, id }, or null when it has fewer than two points in this place, or there are as many as it takes. */
export function addRoute(place, route) {
  const routes = place.routes || [], last = lastOf(place) + 1, clean = cleanRoute({ go: 'back', ...route, id: `w${last}` });
  return clean && routes.length < ROUTES_MAX ? { id: clean.id, place: withRoutes({ ...place, last }, [...routes, clean]) } : null;
}
export function changeRoute(place, id, change) { return withRoutes(place, (place.routes || []).map((r) => (r.id === id ? cleanRoute({ ...r, ...change, id }) || r : r))); }
export const removeRoute = (place, id) => withRoutes(place, (place.routes || []).filter((r) => r.id !== id));
const ofRoute = (place, id) => (place.routes || []).find((r) => r.id === id);
/** One point moved, or anything else about it changed. */
export const changePoint = (place, id, n, change) => { const r = ofRoute(place, id); return r?.points[n] ? changeRoute(place, id, { points: r.points.map((p, i) => (i === n ? { ...p, ...change } : p)) }) : place; };
/** One more point, after point `n`. */
export const addPoint = (place, id, n, point) => { const r = ofRoute(place, id); return r && r.points.length < POINTS_MAX ? changeRoute(place, id, { points: r.points.toSpliced(n + 1, 0, point) }) : place; };
/** A point taken away. The last two stay: with one there is nowhere to go. */
export const dropPoint = (place, id, n) => { const r = ofRoute(place, id); return r && r.points.length > 2 ? changeRoute(place, id, { points: r.points.toSpliced(n, 1) }) : place; };

/** Points of one room moved to the nearest floor somebody can stand on, for a new shape: its corner may come out inside the fireplace. `room` its letter. Pure. */
export function ontoFloor(place, room, maker, points, who = PERSON) {
  const floor = groundFor(roomToWalk(place, room, maker), who).spots.filter((s) => s.y <= who.step), far = (s, p) => Math.hypot(s.x - p.x, s.z - p.z);
  return floor.length ? points.map((p) => { const s = floor.reduce((a, b) => (far(b, p) < far(a, p) ? b : a)); return { ...p, x: s.x, z: s.z }; }) : points;
}
/** Who walks a route, for the way to be found for somebody of that size: a cat goes under a table. A person when nobody does. Pure. */
export function walkerOf(place, route, maker) {
  const t = route.who && Object.values(place.rooms).find((r) => r.id === route.who.room)?.things.find((x) => x.id === route.who.thing);
  if (!t) return PERSON;
  const [w, h, d] = maker.get(t).size.map((v) => v * t.size);
  return { ...PERSON, wide: Math.max(w, d), tall: h, step: Math.min(PERSON.step, h / 2) };       // up half its own height, and no more than a person
}

// ---- where they are ------------------------------------------------------------------------------------------------------------------
/**
 * A route worked out: { steps, long, go, stops, missed }, to be asked again and again by whereAt. Make it once, and again when the furniture moves. `missed` are
 * the points nobody can get to, by number: an editor marks them, and whoever walks it goes on to the next. Null when there are not two to go between. Pure.
 */
export function trackOf(place, route, maker, { who = PERSON, now = {} } = {}) {
  const letter = new Map(Object.entries(place.rooms).map(([k, r]) => [r.id, k])), missed = [], steps = [], stops = [];
  // The one who walks it is not in their own way, and neither are they where they stand in the house.
  const at = route.who && letter.get(route.who.room), clear = at ? { ...place, rooms: { ...place.rooms, [at]: { ...place.rooms[at], things: place.rooms[at].things.filter((t) => t.id !== route.who.thing) } } } : place;
  const points = route.points.map((p, n) => ({ ...p, n, letter: letter.get(p.room) })), spot = (p) => ({ room: p.letter, at: [p.x, p.y || 0, p.z] });
  let t = 0, first = null, was = null;
  const wait = (p, room, xyz, turn) => { stops.push({ n: p.n, t }); if (p.wait || Number.isFinite(p.face)) { steps.push({ room, from: xyz, to: xyz, t, end: t + (p.wait || 0), turn: Number.isFinite(p.face) ? p.face : turn, still: true }); t += p.wait || 0; } };
  const goTo = (p) => {
    const got = p.letter && wayThrough(clear, maker, spot(was), spot(p), { who, now });
    if (!got) return false;
    let turn = 0;
    for (const leg of got.legs) for (let i = 1; i < leg.points.length; i++) {
      const a = leg.points[i - 1], b = leg.points[i], far = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), end = t + far / route.speed;
      if (b[0] !== a[0] || b[2] !== a[2]) turn = (Math.atan2(b[0] - a[0], b[2] - a[2]) * 180) / Math.PI;
      steps.push({ room: leg.room, from: a, to: b, t, end, turn }); t = end;
    }
    const last = got.legs.at(-1); wait(p, last.room, last.points.at(-1), turn); was = p;
    return true;
  };
  // Back again is the same points the other way. Without the two ends twice: they would wait there twice.
  const order = route.go === 'back' ? [...points, ...points.slice(1, -1).reverse()] : points;
  for (const p of order) {
    if (!was) { if (p.letter) { first = was = p; wait(p, p.letter, spot(p).at, 0); } else missed.push(p.n); } else if (!goTo(p)) missed.push(p.n);
  }
  if (!first || was === first) return null;
  if (route.go !== 'once') { const n = stops.length; if (goTo(first)) { const again = stops.splice(n)[0]; if (again) { const cut = steps.findIndex((s) => s.t >= again.t && s.still); if (cut > 0) steps.splice(cut); t = again.t; } } }
  return { steps, long: t, go: route.go, stops, missed: [...new Set(missed)].sort((a, b) => a - b) };
}
/**
 * Where somebody is `seconds` after they started: { room, at: [x, y, z], turn, moving, stop, done }. `room` its letter; `stop` the last point they came to, by
 * number, and how many times around, so "reached a point" is sent once when it changes: { n, lap }. Pure, and the same on every screen.
 */
export function whereAt(track, seconds) {
  const s = Math.max(0, seconds), done = track.go === 'once' && s >= track.long, lap = track.go === 'once' || !track.long ? 0 : Math.floor(s / track.long), t = done ? track.long : s - lap * track.long;
  let lo = 0, hi = track.steps.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (track.steps[mid].t <= t) lo = mid; else hi = mid - 1; }
  const step = track.steps[lo], k = step.end > step.t ? Math.min(1, (t - step.t) / (step.end - step.t)) : 1, stop = track.stops.findLast((x) => x.t <= t) || track.stops[0];
  return { room: step.room, at: step.from.map((v, i) => v + (step.to[i] - v) * k), turn: step.turn, moving: !done && !step.still, stop: { n: stop.n, lap }, done };
}
