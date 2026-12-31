// world_room3d.js — ONE ROOM OF A PLACE SOMEBODY BUILDS, AT FULL SIZE (row 2.837): the scene, where to stand, and what a finger points at.
// world_place.js is the data; scene3d.js draws, look_around3d.js turns, props3d.js has the walls and doors. Nothing here keeps anything.
//
// Metres, the room's middle at 0,0 and its floor at 0, as scene3d.js wants a room (its dark corners are worked out from that).
import { roomShell, door } from './props3d.js';
import { node, fovFor, LIGHTS_MAX } from './scene3d.js';
import { WALL, WALLS, sizeOf, doorsOf, keepIn } from './world_place.js';
import { dressed } from './place_rules.js';

const RAD = Math.PI / 180;
/** A wall's own directions: `right` along it seen from inside, and the middle of its foot. */
export function wallFrame(size, wall) {
  const { dx, dz, turn } = WALL[wall];
  return { right: [-dz + 0, 0, dx], foot: [(dx * size[0]) / 2, 0, (dz * size[2]) / 2], turn };
}
/** Where a thing is and how it is turned: { at, turn, scale }. */
export function poseOf(size, t) {
  if (!t.wall) return { at: [t.x, t.y, t.z], turn: [0, t.turn, 0], scale: t.size };
  const f = wallFrame(size, t.wall);
  return { at: [f.foot[0] + f.right[0] * t.along, t.y, f.foot[2] + f.right[2] * t.along], turn: [0, f.turn, 0], scale: t.size };
}
const MOVES = ['x', 'z', 'y', 'along', 'turn', 'size'], LIVE = [...MOVES, 'hue', 'lighthue', 'brightness', 'time'], SWUNG = [0, -78, 0];       // as far as world_builder.js opens a door to go through it
/**
 * The room as a scene: { root, size, light }. `maker` is world_things.js createMaker's.
 * `now`: what is so at this moment, over what is kept (row 2.878: a wire moves it, and the house is not changed): { [thing's id]: { on, shown, x, z,
 * y, along, turn, size, hue, lighthue, brightness, time }, [this room's id]: { wallhue, floorhue }, [door's id]: { open }, [rule's id]: { on } }. What is not in it is as the house has it. FOR ONE ROOM:
 * a thing's id is only its own inside its room.
 */
export function roomScene(place, id, maker, { now = {} } = {}) {
  const size = sizeOf(place, id), built = place.rooms[id], r = dressed(place, { row: maker.row?.() || null, now, room: id }).rooms[id], of = (k) => (k && Object.hasOwn(now, k) && now[k]) || {}, tint = { wallhue: r.wallhue, floorhue: r.floorhue, ...of(r.id) };
  const shell = roomShell({ size, walls: Object.fromEntries(WALLS.map((w) => [w, maker.wear(r.walls, tint.wallhue)])), floor: maker.wear(r.floor, tint.floorhue), ceiling: 'white', skirting: 'white' });
  const [floor, ceiling, ...rest] = shell.parts;         // the ceiling is a thing of its own, so it can be lifted off to look down
  const kids = [node('shell', { parts: [floor, ...rest], noRect: true }), node('ceiling', { parts: [ceiling], noRect: true, noShadow: true })], points = [];
  for (const d of doorsOf(place, id)) {
    const f = wallFrame(size, d.wall), mat = maker.wear(d.mat);        // in a material somebody chose, its panels are the same one
    const leaf = door({ name: d.id, shape: d.shape, material: mat, panels: mat, frame: maker.wear(d.frame), w: d.wide - 0.05, h: Math.min(2.05, size[1] - 0.3), at: [f.foot[0] + f.right[0] * d.along, 0, f.foot[2] + f.right[2] * d.along], turn: [0, f.turn, 0] });
    if (of(d.id).open) { leaf.kids.find((q) => q.name === `${d.id}.leaf`).turn = SWUNG; leaf.kids.find((q) => q.name === `${d.id}.beyond`).show = true; }
    kids.push(leaf);
  }
  for (const [i, seen] of r.things.entries()) {
    const was = seen.of === built.things[i].of ? seen : keepIn(place, id, seen, maker.get(seen).size);       // another thing stands there now, and may be wider
    const live = of(was.id), moved = LIVE.filter((k) => Number.isFinite(live[k]));
    if (live.shown === false) continue;
    let t = moved.length || 'on' in live ? { ...was, ...Object.fromEntries(moved.map((k) => [k, live[k]])), off: 'on' in live ? !live.on : was.off } : was;
    if (moved.some((k) => MOVES.includes(k))) t = keepIn(place, id, t, maker.get(t).size);       // a wire does not put it through a wall
    const made = maker.get(t), p = poseOf(size, t);
    kids.push(Object.assign(made.node(t.id), p));
    if (made.light) {
      const a = p.turn[1] * RAD, [x, y, z] = made.light.at.map((v) => v * t.size);
      points.push({ at: [p.at[0] + x * Math.cos(a) + z * Math.sin(a), p.at[1] + y, p.at[2] - x * Math.sin(a) + z * Math.cos(a)], color: made.light.color, reach: made.light.reach });
    }
  }
  // Daylight, near the escape rooms' "day", from under the ceiling: far enough that it is not a bright spot on it.
  return { root: node('', { kids }), size, light: { sky: [0.5, 0.52, 0.56], ground: [0.26, 0.24, 0.21], main: { at: [0, size[1] - 0.4, 0.1], color: [2.8, 2.6, 2.3] }, points: points.slice(0, LIGHTS_MAX) } };
}
/** The light for a view. From above, the lamp in the middle shines back off the floor into the eye, so there it is softer and the rest is lighter. */
export function lightFor(light, view) {
  if (view !== 'above') return light;
  const more = (c, k) => c.map((v) => v * k);
  return { ...light, sky: more(light.sky, 1.7), ground: more(light.ground, 1.7), main: { ...light.main, color: more(light.main.color, 0.45) } };
}
/** Where to stand: a view for each wall, seen from the other side of the room, and one from above. As look_around3d.js wants them. */
export function viewsOf(size) {
  const out = {}, [w, h, d] = size, eyeAt = Math.min(1.55, h * 0.62), back = 0.3;           // `back`: a step off the wall behind you
  WALLS.forEach((wall, i) => {
    const { dx, dz } = WALL[wall];
    out[wall] = { label: { north: 'Back wall', east: 'Right wall', south: 'Front wall', west: 'Left wall' }[wall], eye: [-dx * (w / 2 - back), eyeAt, -dz * (d / 2 - back)],
      look: [(dx * w) / 2, eyeAt * 0.75, (dz * d) / 2], wide: dx ? d : w, left: WALLS[(i + 3) % 4], right: WALLS[(i + 1) % 4] };
  });
  // High enough to see the whole floor, and leaning a little, so tall things show a side.
  out.above = { label: 'From above', eye: [0, h + Math.max(w, d) * 0.55, d * 0.3], look: [0, 0, 0], wide: w * 1.25, back: 'north' };
  return out;
}
/** Which way is right, and which is away from you, in a view, in whole steps of the floor: { right: [x, z], away: [x, z] }. */
export function waysIn(view) { const { dx, dz } = WALL[view] || WALL.north; return { right: [-dz + 0, dx], away: [dx, dz] }; }

const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/**
 * The point under a finger: where the line from the eye through (sx, sy) of a `w` by `h` picture meets the flat plane where axis `axis`
 * (0 x, 1 y, 2 z) is `value`. Null when it does not. scene3d.js `spotOf`, the other way round. Pure.
 */
export function pointAt(cam, w, h, sx, sy, axis, value) {
  const f = Math.tan((fovFor(cam, w / h) * RAD) / 2), z = unit(cam.eye.map((v, i) => v - cam.look[i])), x = unit(cross([0, 1, 0], z)), y = cross(z, x);
  const nx = ((sx / w) * 2 - 1) * f * (w / h), ny = (1 - (sy / h) * 2) * f, dir = [0, 1, 2].map((i) => x[i] * nx + y[i] * ny - z[i]);
  const t = (value - cam.eye[axis]) / dir[axis];
  return Number.isFinite(t) && t > 0 ? cam.eye.map((v, i) => v + dir[i] * t) : null;
}
