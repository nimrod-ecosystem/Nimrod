// model_moves.js — A BROUGHT-IN MODEL MOVES: by a movement of its own, or by one that was made for another body (row 2.895, step 6). No picture, no clock.
//
// Mike, 2026-12-29: "people should be able to bring in their own models ... In animation rigs and stuff. That's why we should be following like standards as much
// as possible". So one walk, found once, does for every person-shaped model somebody has.
//
// CHECKED FIRST (register.py --find motion / animation / bvh / retarget): motion_kit.js moves our own flat, drawn people, and has the few joints they have;
// model_import.js says where a model's own movement puts it. Nothing put one body's movement on another, and nothing read a .bvh.
//
//   canMove(model)                       is it a person's body, with the joints this needs?
//   const go = moverOf(model, 2)         its own third movement. null when there is none
//   const go = moverOf(model, 0, walk)   the first movement of another model, or of a .bvh file
//   partsOf(model, go.at(seconds))       round and round. go.long: seconds; go.pace: metres a second it walks by itself, 0 when it stays in place
//   readBvh(text, name)                  a .bvh: a skeleton and what it did, with no shape. As model_import.js has a model
//
// HOW ONE BODY'S MOVEMENT GOES ON ANOTHER. Joints are matched by their VRM names (vrm.dev), the open standard. What is carried over is how far each joint has turned
// from standing still, seen from outside the body, and not the number in the file: two skeletons may have their bones lying any way round. One made with its arms
// out and one with them down are first brought to the same stance, by where the arms and the legs point.
//
// IT STAYS WHERE IT IS PUT. A recorded walk goes off across the floor, and would jump back to where it began each time around. What it travels is taken off evenly,
// so the sway stays. A route (place_routes.js) is what takes somebody somewhere, and `pace` is there so that the feet can keep up with it.
//
// NOT HERE: the fingers of one hand on another, feet held to an uneven floor, and one movement melting into the next.
import { poseAt, sample } from './model_import.js';

const STAND = Object.freeze([0, 0, 0, 1]), RAD = Math.PI / 180;
/** The first turn done after the second. x, y, z, w, as glTF has them. */
const both = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const undo = (q) => [-q[0], -q[1], -q[2], q[3]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const turned = (q, v) => both(both(q, [...v, 0]), undo(q)).slice(0, 3);
const yaw = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
/** The shortest turn from one direction to another. */
function toward(a, b) {
  const [x, y, z] = unit(a), [u, v, w] = unit(b), d = x * u + y * v + z * w;
  if (d < -0.9999) return unit(Math.abs(x) < 0.9 ? [0, z, -y, 0] : [-z, 0, x, 0]);        // straight back: half way round anything square to it
  return unit([y * w - z * v, z * u - x * w, x * v - y * u, 1 + d]);
}
/** Only the turn of a matrix. */
function turnOf(m) {
  const [a, b, c] = [0, 4, 8].map((k) => unit([m[k], m[k + 1], m[k + 2]])), t = a[0] + b[1] + c[2];
  if (t > 0) return unit([b[2] - c[1], c[0] - a[2], a[1] - b[0], 1 + t]);
  if (a[0] >= b[1] && a[0] >= c[2]) return unit([1 + a[0] - b[1] - c[2], a[1] + b[0], a[2] + c[0], b[2] - c[1]]);
  if (b[1] >= c[2]) return unit([a[1] + b[0], 1 + b[1] - a[0] - c[2], b[2] + c[1], c[0] - a[2]]);
  return unit([a[2] + c[0], b[2] + c[1], 1 + c[2] - a[0] - b[1], a[1] - b[0]]);
}
const ownTurn = (n) => (n.matrix ? turnOf(n.matrix) : n.turn);
/** Each joint's turn as seen from outside, at a moment of a clip, or standing. */
function turnsAt(model, clip = null, t = 0) {
  const now = new Map(), out = [];
  if (clip) for (const k of clip.tracks) if (k.path === 'turn') now.set(k.node, sample(k, t));
  for (const i of model.order) { const n = model.nodes[i], q = now.get(i) || ownTurn(n); out[i] = n.up === null ? unit(q) : unit(both(out[n.up], q)); }
  return out;
}
const spot = (m) => [m[12], m[13], m[14]];
const NEEDS = ['hips', 'leftUpperLeg', 'rightUpperLeg'];
export const canMove = (model) => NEEDS.every((k) => model.people[k] !== undefined);
/** Which way a body faces, as an angle about y from +z: across from its right leg to its left one, and a quarter turn from there. */
function faces(people, at) { const l = spot(at[people.leftUpperLeg]), r = spot(at[people.rightUpperLeg]); return Math.atan2(-(l[2] - r[2]), l[0] - r[0]); }
/** The same in degrees: 0 for most, 180 for a body from an older VRM file, which has its back to where others look. Whoever walks it turns it by this much less. */
export const frontOf = (model) => (canMove(model) ? Math.round(faces(model.people, poseAt(model)) / RAD) : 0);

// Where a limb points: from its own joint to the next one down. A hand goes on as its arm does. A foot does not: it is flat on the floor in every stance.
const LIMBS = { UpperArm: 'LowerArm', LowerArm: 'Hand', UpperLeg: 'LowerLeg', LowerLeg: 'Foot' };
const WITH_ARM = /^(left|right)(Hand|Thumb|Index|Middle|Ring|Little)/;
/** Facing this far from where it stood when a recording starts, somebody was walking across the room, and it is turned to the front. Less is a hip's swing in a step. */
const ASIDE = 45 * RAD;
const about = (a) => ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

/** What puts a movement of `from` on `model`: a function from seconds to a pose. Both are bodies. */
function carry(model, clip, from) {
  const a0 = poseAt(from), t0 = poseAt(model), aTurn = turnsAt(from), tTurn = turnsAt(model), P = from.people, Q = model.people, n = from.clips.indexOf(clip);
  const first = poseAt(from, n, 0, { once: true }), stood = faces(P, a0), began = faces(P, first), A = yaw(faces(Q, t0) - stood);
  const off = Math.abs(about(began - stood)) > ASIDE ? about(began - stood) : 0, Y = yaw(-off), AY = both(Y, A), back = undo(A);
  const bones = new Map(), stance = {};
  for (const side of ['left', 'right']) for (const [k, next] of Object.entries(LIMBS)) {
    const [b, c] = [side + k, side + next]; if ([P[b], P[c], Q[b], Q[c]].some((x) => x === undefined)) continue;
    const way = (at, who) => { const u = spot(at[who[b]]), v = spot(at[who[c]]); return v.map((x, i) => x - u[i]); }, [u, v] = [way(t0, Q), way(a0, P)];
    if (Math.hypot(...u) > 0 && Math.hypot(...v) > 0) stance[b] = toward(u, turned(A, v));
  }
  for (const [k, i] of Object.entries(Q)) if (P[k] !== undefined) {
    const arm = k.match(WITH_ARM), s = stance[k] || (arm && stance[`${arm[1]}LowerArm`]) || STAND;
    bones.set(i, { from: P[k], was: undo(aTurn[P[k]]), own: both(s, tTurn[i]) });
  }
  // Long legs take longer steps: how high the hips are over the feet, in the one and in the other.
  const legs = (at, who) => { const feet = ['leftFoot', 'rightFoot', 'leftToes', 'rightToes', 'leftLowerLeg', 'rightLowerLeg'].filter((k) => who[k] !== undefined).map((k) => at[who[k]][13]); return at[who.hips][13] - Math.min(...feet, at[who.leftUpperLeg][13]); };
  const [mine, theirs] = [legs(t0, Q), legs(a0, P)], size = mine > 0 && theirs > 0 ? mine / theirs : 1;
  const hips = Q.hips, up = model.nodes[hips].up, over = up === null ? null : t0[up], stands = spot(t0[hips]), start = spot(first[P.hips]), low = a0[P.hips][13];
  const inside = (v) => {               // a place in the room, as the joint above the hips sees it: many files stand the whole body up with a turn and a size there
    if (!over) return v;
    const d = v.map((x, i) => x - over[12 + i]);
    return [0, 4, 8].map((k) => { const c = [over[k], over[k + 1], over[k + 2]], s = c[0] ** 2 + c[1] ** 2 + c[2] ** 2; return s > 0 ? (c[0] * d[0] + c[1] * d[1] + c[2] * d[2]) / s : 0; });
  };
  return (t) => {
    const now = turnsAt(from, clip, t), at = spot(poseAt(from, n, t, { once: true })[P.hips]), world = [], turn = {};
    for (const i of model.order) {
      const { up: u } = model.nodes[i], b = bones.get(i), over1 = u === null ? STAND : world[u];
      if (!b) { world[i] = unit(both(over1, ownTurn(model.nodes[i]))); continue; }
      world[i] = unit(both(both(both(AY, both(now[b.from], b.was)), back), b.own));
      turn[i] = unit(both(undo(over1), world[i]));
    }
    const go = turned(AY, [at[0] - start[0], at[1] - low, at[2] - start[2]]);
    return poseAt(model, null, 0, { turned: turn, moved: { [hips]: inside(stands.map((v, i) => v + go[i] * size)) } });
  };
}
/** A movement ready to be asked where everything is: { long, pace, at(seconds) }, or null when it is not there or does not fit. Make it once. Pure. */
export function moverOf(model, n, from = model) {
  const clip = from.clips[n]; if (!clip || (from !== model && !(canMove(from) && canMove(model)))) return null;
  const { long } = clip, pose = from === model ? (t) => poseAt(model, n, t, { once: true }) : carry(model, clip, from), hips = model.people.hips;
  const a = hips === undefined ? null : spot(pose(0)[hips]), b = a && spot(pose(long)[hips]), far = a ? [b[0] - a[0], b[2] - a[2]] : [0, 0];
  return { long, pace: long > 0 ? (Math.hypot(...far) * model.scale) / long : 0,
    at(seconds) {
      const t = long > 0 ? ((seconds % long) + long) % long : 0, out = pose(t), k = long > 0 ? t / long : 0;
      return far[0] || far[1] ? out.map((m) => { const c = [...m]; c[12] -= far[0] * k; c[14] -= far[1] * k; return c; }) : out;
    } };
}

// ---- .bvh ----------------------------------------------------------------------------------------------------------------------------------
// The form Biovision wrote movements in, about 1995, and most free libraries of recorded people still do. Its skeleton is points and turns, and has no shape.
/** Names in the oldest files, where a hip is the thigh's joint and a shoulder the upper arm's. Told by the elbow or the collar: no newer skeleton says those. */
const OLD = { hips: 'hips', chest: 'spine', chest2: 'chest', chest3: 'upperChest', neck: 'neck', head: 'head', collar: 'Shoulder', shoulder: 'UpperArm', elbow: 'LowerArm', wrist: 'Hand', hip: 'UpperLeg', knee: 'LowerLeg', ankle: 'Foot', toe: 'Toes' };
function oldName(name) {
  const [, side, rest] = name.toLowerCase().replace(/[^a-z0-9]/g, '').match(/^(left|right)?(.*)$/), k = Object.hasOwn(OLD, rest) ? OLD[rest] : '';
  return !k || !!side !== /^[A-Z]/.test(k) ? '' : (side || '') + k;
}
/** More numbers than this and it is not read: about 25 minutes of one person at 30 a second. As text it is some 30 MB, and a phone has to hold it twice. */
const NUMBERS_MOST = 3e6;
/** A .bvh as a model with no shapes: { nodes, order, clips, people, ... }. `nameOf(name)` a joint's VRM name. Throws a sentence. Pure. */
export function readBvh(text, name, nameOf) {
  const bad = () => new Error('it is not a .bvh that can be read'), cut = String(text).search(/^\s*MOTION\b/m); if (cut < 0) throw bad();
  const said = text.slice(0, cut).split(/\s+/).filter(Boolean), nodes = [], order = [], stack = [], lanes = []; let i = 0, wide = 0;
  const num = () => { const v = Number(said[++i]); if (!Number.isFinite(v)) throw bad(); return v; };
  for (; i < said.length; i++) {
    const w = said[i].toUpperCase();
    if (w === 'ROOT' || w === 'JOINT' || w === 'END') {
      let called = said[++i] || ''; while (i + 1 < said.length && said[i + 1] !== '{') called += ` ${said[++i]}`;
      const up = stack.length ? stack[stack.length - 1] : null; if (up === null && nodes.length) break;       // a second person in one file is left out
      order.push(nodes.length); nodes.push({ name: w === 'END' ? '' : called, up, at: [0, 0, 0], turn: [...STAND], size: [1, 1, 1] });
    } else if (w === '{') { if (!nodes.length) throw bad(); stack.push(nodes.length - 1); } else if (w === '}') stack.pop();
    else if (w === 'OFFSET') { if (!stack.length) throw bad(); nodes[stack[stack.length - 1]].at = [num(), num(), num()]; }
    else if (w === 'CHANNELS') { const n = num(); for (let k = 0; k < n; k++) lanes.push({ node: stack[stack.length - 1], what: String(said[++i]).toLowerCase(), n: wide++ }); }
  }
  const body = text.slice(cut), head = body.match(/MOTION\s+Frames:\s*(\d+)\s+Frame\s+Time:\s*([\d.eE+-]+)/i), step = Number(head?.[2]), many = Number(head?.[1]);
  if (!head || !(step > 0) || !(many > 0) || !wide) throw bad();
  if (many * wide > NUMBERS_MOST) throw new Error('it is too long. Cut it to the part you want, in Blender for one');
  const rows = body.slice(head.index + head[0].length).trim().split(/\s+/), frames = Math.min(many, Math.floor(rows.length / wide)); if (!frames) throw bad();
  const times = Float64Array.from({ length: frames }, (_, f) => f * step), tracks = [], AXIS = { x: 0, y: 1, z: 2 }, val = (f, l) => { const v = Number(rows[f * wide + l.n]); if (!Number.isFinite(v)) throw bad(); return v; };
  for (const node of order) {
    const its = lanes.filter((l) => l.node === node), turns = its.filter((l) => /^[xyz]rotation$/.test(l.what)), moves = its.filter((l) => /^[xyz]position$/.test(l.what));
    if (turns.length) {
      const values = new Float64Array(frames * 4);
      for (let f = 0; f < frames; f++) values.set(unit(turns.reduce((q, l) => { const h = (val(f, l) * RAD) / 2, one = [0, 0, 0, Math.cos(h)]; one[AXIS[l.what[0]]] = Math.sin(h); return both(q, one); }, STAND)), f * 4);
      tracks.push({ node, path: 'turn', how: 'LINEAR', times, values });
    }
    // Only the first joint goes anywhere. Programs do not agree on what a place in another joint means, and a bone keeps its length.
    if (moves.length && nodes[node].up === null) {
      const values = new Float64Array(frames * 3);
      for (let f = 0; f < frames; f++) { values.set(nodes[node].at, f * 3); for (const l of moves) values[f * 3 + AXIS[l.what[0]]] = val(f, l); }
      tracks.push({ node, path: 'at', how: 'LINEAR', times, values });
    }
  }
  if (!tracks.length) throw bad();
  const names = nodes.map((n) => n.name), old = names.some((n) => /elbow|collar/i.test(n)), people = {};
  names.forEach((n, k) => { const j = n && (old ? oldName(n) : nameOf(n)); if (j && !Object.hasOwn(people, j)) people[j] = k; });
  const m = { name, scale: 1, nodes, order, meshes: [], skins: [], clips: [{ name, long: times[frames - 1], tracks }], materials: [], people };
  if (canMove(m)) {             // its hips are written at 0, and its feet under the floor: stood up, so that how high it is can be told
    const at = poseAt(m); nodes[order[0]].at[1] -= Math.min(...order.map((k) => at[k][13]));
  }
  return m;
}
