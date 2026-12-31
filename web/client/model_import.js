// model_import.js — BRING YOUR OWN MODELS: what is in a .glb, .gltf, .obj, or .stl file, ready for scene3d.js to draw (row 2.895, step 6).
//
// Mike, 2026-12-29: "people should be able to bring in their own models ... In animation rigs and stuff. That's why we should be following like standards as
// much as possible". And: "that's staying on their device. We're not letting them upload that to the website in any way". THERE IS NO FETCH TO A SERVER AND
// NO UPLOAD IN HERE: files are read where they are.
//
// CHECKED FIRST (register.py --find glb / model / import / skeleton): material_import.js opens a .glb for its materials, and its opener and its picture finder are used
// here. brick_from_shape.js reads an .stl's triangles, used here too. brick_builds.js writes a .glb. Nothing read a model's shape, its skeleton, or its movements.
//
//   glTF 2.0 (.glb, .gltf)     the open standard of the Khronos Group, which Blender, Godot, Unreal, and Unity all read or write. Shapes, pictures, skeletons, movements
//   .obj with its .mtl          shapes, colors, and pictures. No size is written in it: taken as metres
//   .bvh                        a movement with no shape: a recorded person's (model_moves.js reads it, and puts it on another body)
//   .stl                        a shape with no color. Taken as millimetres with z up, as 3D printers do
//   .fbx, .blend, .usd          not read: closed, or only their own program reads them well. The note says to export a .glb
//
//   const { models, notes } = await readModels(files);        // File objects, from an <input type="file">. Never throws; `notes` are sentences to show
//   node('chair', { parts: partsOf(models[0]) })              // as it stands
//   partsOf(m, poseAt(m, 0, 1.5))                             // a second and a half into its first movement. model_moves.js has more on moving
//   m.only                                                    // true for a file with movements and no shape: there is nothing of it to draw
//
// NOT HERE: shapes that melt from one to another (morph targets, a talking face), see-through glass (drawn solid), and squeezed files (Draco, meshopt), which
// would need somebody else's unpacker. The person is told of each.

import { openGlb, pictureOf } from './material_import.js';
import { readStl } from './brick_from_shape.js';
import { material, materialNames } from './materials.js';
import { IS } from './model_tags.js';
import { part, mul } from './scene3d.js';

/** Past this many triangles a file is not read. A drawn corner is 76 bytes, so this is 68 MB on the graphics card, and a small computer has little more to give. */
export const TRIS_MOST = 300000;
/** From here up it is read, and the person is told it may be slow on a phone or a Pi. A guess, to be measured on one. */
export const TRIS_MANY = 50000;
/** How big one of its pictures is kept, in dots. Every picture in a scene is made the size of the biggest, so one large one costs for all. */
const PICTURE_PX = 512;
/** A model whose longest side is outside this, in metres, was made in other units: it is brought to 1 m, and the person is told. */
const LIKELY = Object.freeze([0.01, 200]);
const CANNOT = /\.(fbx|blend|usd[acz]?|3ds|dae|max|ma|mb|c4d|skp|3mf|step|stp)$/i;
const SQUEEZED = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression'];

const STILL = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const hexOf = (rgb) => `#${rgb.slice(0, 3).map((x) => { const v = Math.max(0, Math.min(1, x)); return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255).toString(16).padStart(2, '0'); }).join('')}`;

// ---- glTF: numbers ----------------------------------------------------------------------------------------------------------------------
const WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const KIND = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 4294967295], 5126: ['getFloat32', 4, 1] };
/** One of the file's lists of numbers. `buffers`: a Uint8Array each. */
function numbers(json, buffers, i) {
  const a = json.accessors?.[i], wide = WIDE[a?.type], count = a?.count;
  if (!wide || !Number.isInteger(count) || count < 0 || count > TRIS_MOST * 3 * 16) throw new Error('its numbers are not as the standard says');
  const out = new Float64Array(count * wide);
  const read = (viewAt, offset, type, n, w, put) => {
    const v = json.bufferViews?.[viewAt], b = buffers[v?.buffer ?? 0], [get, bytes] = KIND[type] || [];
    if (!v || !b || !get) throw new Error('part of it is missing');
    const step = v.byteStride || bytes * w, from = (v.byteOffset || 0) + (offset || 0), data = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (n && from + step * (n - 1) + bytes * w > b.byteLength) throw new Error('it is cut short: the file may not have come down whole');
    for (let k = 0; k < n; k++) for (let c = 0; c < w; c++) put(k, c, data[get](from + k * step + c * bytes, true));
  };
  const k1 = a.normalized ? KIND[a.componentType]?.[2] || 1 : 1, set = (k, c, x) => { out[k * wide + c] = k1 === 1 ? x : Math.max(-1, x / k1); };
  if (a.bufferView !== undefined) read(a.bufferView, a.byteOffset, a.componentType, count, wide, set);
  if (a.sparse) {
    const at = []; read(a.sparse.indices.bufferView, a.sparse.indices.byteOffset, a.sparse.indices.componentType, a.sparse.count, 1, (k, c, x) => { at[k] = x; });
    read(a.sparse.values.bufferView, a.sparse.values.byteOffset, a.componentType, a.sparse.count, wide, (k, c, x) => { if (at[k] < count) set(at[k], c, x); });
  }
  return out;
}

// ---- glTF: a skeleton, and where its joints are ------------------------------------------------------------------------------------------
/** Moved, turned (x, y, z, w as the file has it), and sized: one matrix. */
function matrix([x, y, z], [i, j, k, w], [a, b, c]) {
  return [(1 - 2 * (j * j + k * k)) * a, 2 * (i * j + k * w) * a, 2 * (i * k - j * w) * a, 0, 2 * (i * j - k * w) * b, (1 - 2 * (i * i + k * k)) * b, 2 * (j * k + i * w) * b, 0,
    2 * (i * k + j * w) * c, 2 * (j * k - i * w) * c, (1 - 2 * (i * i + j * j)) * c, 0, x, y, z, 1];
}
const unitQ = (q) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); };
/** From one turn to another the short way round, at the same speed all the way. */
function between(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const s = d < 0 ? -1 : 1; d = Math.min(1, Math.abs(d));
  if (d > 0.9995) return unitQ(a.map((v, i) => v + (b[i] * s - v) * t));
  const w = Math.acos(d), k = Math.sin(w), p = Math.sin((1 - t) * w) / k, q = (Math.sin(t * w) / k) * s;
  return a.map((v, i) => v * p + b[i] * q);
}
/** One track at a moment: its first value before it starts, its last after it ends. */
export function sample({ times, values, how, path }, t) {
  const w = path === 'turn' ? 4 : 3, n = times.length, cubic = how === 'CUBICSPLINE', at = (k, third = 1) => Array.from(values.subarray(cubic ? (k * 3 + third) * w : k * w, (cubic ? (k * 3 + third) * w : k * w) + w));
  if (t <= times[0] || n === 1) return at(0);
  if (t >= times[n - 1]) return at(n - 1);
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (times[m] <= t) lo = m; else hi = m; }
  if (how === 'STEP') return at(lo);
  const long = times[hi] - times[lo], s = long > 0 ? (t - times[lo]) / long : 0, a = at(lo), b = at(hi);
  if (cubic) {
    const out = at(lo, 2), into = at(hi, 0), s2 = s * s, s3 = s2 * s, v = a.map((p, i) => (2 * s3 - 3 * s2 + 1) * p + long * (s3 - 2 * s2 + s) * out[i] + (3 * s2 - 2 * s3) * b[i] + long * (s3 - s2) * into[i]);
    return path === 'turn' ? unitQ(v) : v;
  }
  return path === 'turn' ? between(a, b, s) : a.map((v, i) => v + (b[i] - v) * s);
}
/**
 * Where every part of a model's tree is at a moment: a matrix for each. `clip`: a number in model.clips, or null for as it was made. `seconds` go round and round
 * unless `once`. `turned`: { [its number]: [x, y, z, w] }, a turn said by somebody else, such as a program that moves the arms; `moved`: { [its number]: [x, y, z] }, the same for where it is. Pure.
 */
export function poseAt(model, clip = null, seconds = 0, { once = false, turned = null, moved = null } = {}) {
  const c = clip === null ? null : model.clips[clip], t = !c ? 0 : once || !(c.long > 0) ? seconds : ((seconds % c.long) + c.long) % c.long, now = new Map(), out = [];
  for (const k of c?.tracks || []) { if (!now.has(k.node)) now.set(k.node, {}); now.get(k.node)[k.path] = sample(k, t); }
  for (const i of model.order) {
    const q = model.nodes[i], n = { ...now.get(i), ...(turned?.[i] ? { turn: turned[i] } : {}), ...(moved?.[i] ? { at: moved[i] } : {}) }, own = q.matrix && !Object.keys(n).length ? q.matrix : matrix(n.at || q.at, n.turn || q.turn, n.size || q.size);
    out[i] = q.up === null ? own : mul(out[q.up], own);
  }
  return out;
}

// ---- drawing it -------------------------------------------------------------------------------------------------------------------------
/** What turns a shape's own directions (which way a side faces) when `m` moves its points: right for one stretched, too. */
const facing = (m) => [m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8], m[9] * m[2] - m[10] * m[1], m[10] * m[0] - m[8] * m[2], m[8] * m[1] - m[9] * m[0],
  m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4]];
/** The model as scene3d.js parts, in a pose from `poseAt`, or as it was made. In metres. The same parts in the same order whatever the pose. Pure. */
export function partsOf(model, pose = null) {
  const at = pose || poseAt(model);
  return model.meshes.map((m) => {
    const { p, n } = m, P = new Float32Array(p.length), N = new Float32Array(n.length);
    const skin = m.skin === null ? null : model.skins[m.skin], bones = skin ? skin.joints.map((j, i) => mul(at[j] || STILL, skin.inverse.subarray(i * 16, i * 16 + 16))) : [at[m.node]], faces = bones.map(facing);
    for (let i = 0; i < p.length; i += 3) {
      const v = (i / 3) * 4;
      for (let k = 0; k < (skin ? 4 : 1); k++) {
        const w = skin ? m.weights[v + k] : 1; if (!w) continue;
        const b = skin ? m.joints[v + k] : 0, a = bones[b], f = faces[b], [x, y, z, l, o, q] = [p[i], p[i + 1], p[i + 2], n[i], n[i + 1], n[i + 2]];
        for (let r = 0; r < 3; r++) { P[i + r] += w * (a[r] * x + a[4 + r] * y + a[8 + r] * z + a[12 + r]); N[i + r] += w * (f[r] * l + f[3 + r] * o + f[6 + r] * q); }
      }
    }
    return part({ p: P, n: N, ...(m.uv ? { uv: m.uv } : {}), ...(m.color ? { c: m.color } : {}) }, model.materials[m.material] || PLAIN, [0, 0, 0], [0, 0, 0], model.scale);
  });
}
const PLAIN = Object.freeze({ color: '#b9b9b9', two: '#b9b9b9', shine: 0.2 });

/** Which way each triangle faces, for a file that does not say. */
function flatNormals(p) {
  const n = new Float32Array(p.length);
  for (let i = 0; i + 8 < p.length; i += 9) {
    const [ax, ay, az, bx, by, bz] = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2], p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1;
    for (let k = 0; k < 9; k += 3) { n[i + k] = x / l; n[i + k + 1] = y / l; n[i + k + 2] = z / l; }
  }
  return n;
}
/** An empty model, in the one form everything here is in. */
const blank = (name) => ({ name, scale: 1, nodes: [], order: [], meshes: [], skins: [], clips: [], materials: [], people: {} });

// ---- glTF: all of it --------------------------------------------------------------------------------------------------------------------
/** A glTF file's shapes, skeleton, and movements. `buffers`: a Uint8Array for each of its buffers. No pictures: `materials[i].from` says which. Throws a sentence. Pure. */
export function modelFromGltf(json, buffers, name, notes = []) {
  const m = blank(name), asked = json.extensionsUsed || [];
  if (asked.some((x) => SQUEEZED.includes(x))) throw new Error('it is squeezed (Draco or meshopt). Export it again with compression turned off');
  // The tree, from the scene's own roots down. Something seen twice is a file gone wrong, and is left out the second time.
  const src = json.nodes || [], isKid = new Set(src.flatMap((n) => n.children || [])), roots = json.scenes?.[json.scene ?? 0]?.nodes || src.map((_, i) => i).filter((i) => !isKid.has(i));
  const todo = roots.map((i) => [i, null]).reverse(), seen = new Set();
  while (todo.length) {
    const [i, up] = todo.pop(), n = src[i]; if (!n || seen.has(i)) continue;
    seen.add(i); m.order.push(i);
    m.nodes[i] = { name: String(n.name || ''), up, at: n.translation || [0, 0, 0], turn: n.rotation || [0, 0, 0, 1], size: n.scale || [1, 1, 1] };
    // Its place and size are read out of a matrix too: a joint that is turned by another body's movement keeps both.
    if (n.matrix?.length === 16) Object.assign(m.nodes[i], { matrix: n.matrix, at: n.matrix.slice(12, 15), size: [0, 4, 8].map((k) => Math.hypot(n.matrix[k], n.matrix[k + 1], n.matrix[k + 2])) });
    for (const c of [...(n.children || [])].reverse()) todo.push([c, i]);
  }
  m.materials = (json.materials || []).map((q, i) => {
    const p = q.pbrMetallicRoughness || {}, f = p.baseColorFactor || [1, 1, 1, 1], e = q.emissiveFactor || [0, 0, 0], glow = !q.emissiveTexture && Math.max(...e) > 0.5, color = hexOf(glow ? e : f);
    return { name: q.name || `Material ${i + 1}`, color, two: color, shine: 1 - (p.roughnessFactor ?? 1), metal: (p.metallicFactor ?? 1) > 0.5 && !p.metallicRoughnessTexture ? 1 : 0, ...(glow ? { glow: 1 } : {}),
      ...(p.baseColorTexture && !glow ? { from: p.baseColorTexture, cut: (q.alphaMode || 'OPAQUE') !== 'OPAQUE' } : {}), ...(q.alphaMode === 'BLEND' ? { clear: true } : {}) };
  });
  if (m.materials.some((q) => q.clear)) notes.push(`${name}: its see-through parts are drawn solid.`);
  m.skins = (json.skins || []).map((s) => ({ joints: s.joints || [], inverse: s.inverseBindMatrices !== undefined ? numbers(json, buffers, s.inverseBindMatrices) : Float64Array.from((s.joints || []).flatMap(() => STILL)) }));
  let tris = 0, other = 0, melts = false;
  for (const i of m.order) for (const g of json.meshes?.[src[i].mesh]?.primitives || []) {
    const mode = g.mode ?? 4, a = g.attributes || {};
    if (mode < 4 || a.POSITION === undefined) { other += 1; continue; }
    if (g.targets?.length) melts = true;
    const points = numbers(json, buffers, a.POSITION), count = points.length / 3, idx = g.indices !== undefined ? numbers(json, buffers, g.indices) : Float64Array.from({ length: count }, (_, k) => k);
    let list = idx;
    if (mode > 4) { list = []; for (let k = 0; k + 2 < idx.length; k++) list.push(...(mode === 6 ? [idx[0], idx[k + 1], idx[k + 2]] : k % 2 ? [idx[k + 1], idx[k], idx[k + 2]] : [idx[k], idx[k + 1], idx[k + 2]])); }
    const N = list.length - (list.length % 3); tris += N / 3;
    if (tris > TRIS_MOST) throw new Error(`it has more than ${TRIS_MOST.toLocaleString('en-US')} triangles, which is more than this can draw. In Blender, the Decimate modifier brings that down`);
    const spread = (from, w, Kind = Float32Array) => { const out = new Kind(N * w); for (let k = 0; k < N; k++) for (let c = 0; c < w; c++) out[k * w + c] = from[list[k] * w + c]; return out; };
    for (let k = 0; k < N; k++) if (!(list[k] < count)) throw new Error('its numbers are not as the standard says');
    const p = spread(points, 3), n = a.NORMAL !== undefined ? spread(numbers(json, buffers, a.NORMAL), 3) : flatNormals(p), got = { node: i, skin: null, material: g.material ?? -1, p, n };
    const info = json.materials?.[g.material]?.pbrMetallicRoughness?.baseColorTexture, move = info?.extensions?.KHR_texture_transform, which = a[`TEXCOORD_${move?.texCoord ?? info?.texCoord ?? 0}`];
    if (info && which !== undefined) {
      const uv = got.uv = spread(numbers(json, buffers, which), 2), [ox, oy] = move?.offset || [0, 0], [sx, sy] = move?.scale || [1, 1], r = move?.rotation || 0, [s, c] = [Math.sin(r), Math.cos(r)];
      if (move) for (let k = 0; k < uv.length; k += 2) { const [u, v] = [uv[k] * sx, uv[k + 1] * sy]; uv[k] = c * u + s * v + ox; uv[k + 1] = -s * u + c * v + oy; }
    }
    if (a.COLOR_0 !== undefined) { const c = numbers(json, buffers, a.COLOR_0), w = WIDE[json.accessors[a.COLOR_0].type], three = new Float64Array(count * 3); for (let k = 0; k < count; k++) for (let q = 0; q < 3; q++) three[k * 3 + q] = c[k * w + q]; got.color = spread(three, 3); }
    if (src[i].skin !== undefined && m.skins[src[i].skin] && a.JOINTS_0 !== undefined && a.WEIGHTS_0 !== undefined) {
      const joints = numbers(json, buffers, a.JOINTS_0), weights = numbers(json, buffers, a.WEIGHTS_0), most = m.skins[src[i].skin].joints.length;
      for (let k = 0; k < weights.length; k += 4) {       // they add up to 1, or the point is pulled toward the middle of the world
        let sum = 0; for (let q = 0; q < 4; q++) { if (!(joints[k + q] < most)) weights[k + q] = 0; sum += weights[k + q]; }
        if (sum > 0) for (let q = 0; q < 4; q++) weights[k + q] /= sum; else { joints[k] = 0; weights[k] = 1; }
      }
      Object.assign(got, { skin: src[i].skin, joints: spread(joints, 4, Uint16Array), weights: spread(weights, 4) });
    }
    if (N) m.meshes.push(got);
  }
  if (melts) notes.push(`${name}: a face or shape that changes into another one stays as it is.`);
  const PATHS = { translation: 'at', rotation: 'turn', scale: 'size' };
  m.clips = (json.animations || []).map((a, i) => {
    const tracks = (a.channels || []).filter((c) => PATHS[c.target?.path] && m.nodes[c.target.node] && a.samplers?.[c.sampler]).map((c) => {
      const s = a.samplers[c.sampler]; return { node: c.target.node, path: PATHS[c.target.path], how: s.interpolation || 'LINEAR', times: numbers(json, buffers, s.input), values: numbers(json, buffers, s.output) };
    }).filter((k) => k.times.length && k.values.length >= k.times.length * (k.path === 'turn' ? 4 : 3) * (k.how === 'CUBICSPLINE' ? 3 : 1));
    return { name: a.name || `Movement ${i + 1}`, long: tracks.reduce((t, k) => Math.max(t, k.times[k.times.length - 1]), 0), tracks };
  }).filter((c) => c.tracks.length);
  // A file of movements only, as Mixamo gives them "without skin": kept for other bodies to use.
  if (!m.meshes.length && !m.clips.length) throw new Error(other ? 'it has only lines or dots in it, and no sides to draw' : 'there is no shape in it');
  if (!m.meshes.length) m.only = true;
  m.people = peopleOf(json, m);
  return m;
}

// ---- which joint is the left knee ---------------------------------------------------------------------------------------------------------
// THE NAMES ARE VRM's (vrm.dev), the open standard for people-shaped models, so that a movement made for one body can be put on another. A VRM file says itself which
// joint is which. For others it is read from the names Mixamo, Blender, and Unreal give their skeletons.
const JOINT = { hips: 'hips', pelvis: 'hips', spine: 'spine', spine1: 'chest', spine2: 'upperChest', chest: 'chest', upperchest: 'upperChest', neck: 'neck', head: 'head' };
const LIMB = { shoulder: 'Shoulder', clavicle: 'Shoulder', arm: 'UpperArm', upperarm: 'UpperArm', forearm: 'LowerArm', lowerarm: 'LowerArm', hand: 'Hand', upleg: 'UpperLeg', upperleg: 'UpperLeg', thigh: 'UpperLeg',
  leg: 'LowerLeg', lowerleg: 'LowerLeg', shin: 'LowerLeg', calf: 'LowerLeg', foot: 'Foot', toebase: 'Toes', toe: 'Toes', toes: 'Toes', ball: 'Toes' };
/** 'mixamorig:LeftUpLeg', 'thigh.L', 'thigh_l' -> 'leftUpperLeg'; '' when it is none of them. Pure. */
export function jointName(name) {
  let s = String(name).replace(/^.*[:|]/, '').replace(/^mixamorig\d*/i, '').replace(/^(DEF|ORG)-/, ''), side = '';
  const ends = s.match(/^(.*?)[._ -](l|r|left|right)$/i), starts = s.match(/^(left|right)[._ -]?(.+)$/i);
  if (ends) { s = ends[1]; side = /^l/i.test(ends[2]) ? 'left' : 'right'; } else if (starts) { s = starts[2]; side = starts[1].toLowerCase(); }
  const key = s.toLowerCase().replace(/[^a-z0-9]/g, '');
  return side ? (Object.hasOwn(LIMB, key) ? side + LIMB[key] : '') : Object.hasOwn(JOINT, key) ? JOINT[key] : '';
}
/** { hips: its number in the tree, leftUpperArm: ... } for a model with a person's skeleton; what is not found is left out. */
function peopleOf(json, m) {
  const said = json.extensions?.VRMC_vrm?.humanoid?.humanBones, old = json.extensions?.VRM?.humanoid?.humanBones, out = {}, put = (k, i) => { if (m.nodes[i] && !Object.hasOwn(out, k)) out[k] = i; };
  if (said) for (const [k, v] of Object.entries(said)) put(k, v?.node);
  else if (Array.isArray(old)) for (const b of old) put(b.bone, b.node);
  else for (const i of m.only ? m.order : new Set(m.skins.flatMap((s) => s.joints))) { const k = m.nodes[i] && jointName(m.nodes[i].name); if (k) put(k, i); }
  return out;
}

// ---- .obj and .stl ----------------------------------------------------------------------------------------------------------------------
/** An .mtl's materials: { name: { color, shine, picture } }. Pure. */
export function readMtl(text) {
  const out = {}; let now = null;
  for (const line of String(text).split(/\r?\n/)) {
    const [k, ...rest] = line.trim().split(/\s+/), said = rest.join(' ');
    if (k === 'newmtl') now = out[said] = { color: '#b9b9b9', shine: 0.2 };
    else if (now && k === 'Kd' && rest.length >= 3 && rest.slice(0, 3).every((v) => Number.isFinite(Number(v)))) now.color = `#${rest.slice(0, 3).map((v) => Math.round(Math.max(0, Math.min(1, Number(v))) * 255).toString(16).padStart(2, '0')).join('')}`;
    else if (now && k === 'Ns' && Number.isFinite(Number(rest[0]))) now.shine = Math.max(0, Math.min(1, Number(rest[0]) / 1000));
    else if (now && k === 'map_Kd') now.picture = said.replace(/^(-\w+\s+(\S*\d\S*\s+|on\s+|off\s+)+)+/, '');
  }
  return out;
}
/** An .obj's shapes. `looks` from readMtl. Throws a sentence. Pure. */
export function modelFromObj(text, name, looks = {}) {
  const v = [], t = [], vn = [], m = blank(name), sets = new Map(); let now = '', tris = 0;
  const set = () => { if (!sets.has(now)) sets.set(now, { p: [], n: [], uv: [], bare: false, flat: false }); return sets.get(now); };
  for (const line of String(text).replace(/\\\r?\n/g, ' ').split(/\r?\n/)) {
    const [k, ...r] = line.trim().split(/\s+/);
    if (k === 'v') v.push(r.slice(0, 3).map(Number)); else if (k === 'vt') t.push([Number(r[0]), 1 - Number(r[1] || 0)]); else if (k === 'vn') vn.push(r.slice(0, 3).map(Number));
    else if (k === 'usemtl') now = r.join(' ');
    else if (k === 'f') {
      const s = set(), pick = (list, x) => (x ? list[x < 0 ? list.length + x : x - 1] : undefined), corners = r.map((c) => { const [a, b, d] = c.split('/').map(Number); return [pick(v, a), pick(t, b), pick(vn, d)]; });
      if (corners.some((c) => !c[0] || !c[0].every(Number.isFinite))) throw new Error('its numbers are not as they should be');
      for (let i = 1; i + 1 < corners.length; i++) {
        if (++tris > TRIS_MOST) throw new Error(`it has more than ${TRIS_MOST.toLocaleString('en-US')} triangles, which is more than this can draw`);
        for (const c of [corners[0], corners[i], corners[i + 1]]) { s.p.push(...c[0]); s.uv.push(...(c[1] || [0, 0])); s.n.push(...(c[2] || [0, 0, 0])); if (!c[1]) s.bare = true; if (!c[2]) s.flat = true; }
      }
    }
  }
  if (!tris) throw new Error('there is no shape in it');
  m.nodes = [{ name, up: null, at: [0, 0, 0], turn: [0, 0, 0, 1], size: [1, 1, 1] }]; m.order = [0];
  for (const [k, s] of sets) if (s.p.length) {
    const look = Object.hasOwn(looks, k) ? looks[k] : { color: PLAIN.color, shine: PLAIN.shine }, p = Float32Array.from(s.p);
    m.meshes.push({ node: 0, skin: null, material: m.materials.length, p, n: s.flat ? flatNormals(p) : Float32Array.from(s.n), ...(look.picture && !s.bare ? { uv: Float32Array.from(s.uv) } : {}) });
    m.materials.push({ name: k || 'Material 1', color: look.picture ? '#ffffff' : look.color, two: look.picture ? '#ffffff' : look.color, shine: look.shine, ...(look.picture && !s.bare ? { from: { file: look.picture } } : {}) });
  }
  return m;
}
/** An .stl's shape: millimetres with z up, turned to stand on y. Throws a sentence. Pure. */
export function modelFromStl(buffer, name) {
  const s = readStl(buffer); if (!s?.length) throw new Error('it is not an .stl that can be read');
  if (s.length / 9 > TRIS_MOST) throw new Error(`it has more than ${TRIS_MOST.toLocaleString('en-US')} triangles, which is more than this can draw`);
  const m = blank(name), p = new Float32Array(s.length); for (let i = 0; i < s.length; i += 3) { p[i] = s[i]; p[i + 1] = s[i + 2]; p[i + 2] = -s[i + 1]; }
  m.nodes = [{ name, up: null, at: [0, 0, 0], turn: [0, 0, 0, 1], size: [1, 1, 1] }]; m.order = [0]; m.scale = 0.001;
  m.meshes = [{ node: 0, skin: null, material: 0, p, n: flatNormals(p) }]; m.materials = [{ ...PLAIN, name: 'Plain' }];
  return m;
}

// ---- its size, and what it is -------------------------------------------------------------------------------------------------------------
/** The box round it as it stands, in metres: { lo, hi }. Pure. */
export function boxOf(model, pose = null) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const q of partsOf(model, pose)) for (let i = 0; i < q.shape.p.length; i++) { const x = q.shape.p[i] * model.scale; if (x < lo[i % 3]) lo[i % 3] = x; if (x > hi[i % 3]) hi[i % 3] = x; }
  return { lo, hi };
}
/** Brought to a likely size when it was plainly made in other units. Says so in `notes`. Changes the model. */
function fit(model, notes) {
  const { lo, hi } = boxOf(model), long = Math.max(...hi.map((h, a) => h - lo[a]));
  if (!Number.isFinite(long) || !(long > 0)) throw new Error('it has no size');
  if (long >= LIKELY[0] && long <= LIKELY[1]) return;
  model.scale /= long; notes.push(`${model.name}: it came in ${long > 1 ? 'very big' : 'very small'}, so it was made 1 meter on its longest side. Bigger and Smaller change that.`);
}
/** A guess at its tags (model_tags.js) from the names its maker gave: { is, of }. For the person to put right. Pure. */
export function guessTags(model) {
  const split = (s) => String(s).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(Boolean), names = new Set(materialNames());
  const is = new Set(); for (const s of [model.name, ...model.meshes.map((m) => model.nodes[m.node]?.name)]) for (const w of split(s)) { const one = Object.hasOwn(IS, w) ? w : Object.hasOwn(IS, w.replace(/s$/, '')) ? w.replace(/s$/, '') : ''; if (one) is.add(one); }
  if (model.people.hips !== undefined && model.people.head !== undefined) is.add('person');
  // Made of: the look on the most triangles whose name is a material's.
  const much = new Map(); for (const m of model.meshes) { const w = split(model.materials[m.material]?.name).find((x) => names.has(x) && material(x)?.family !== 'plain'); if (w) much.set(w, (much.get(w) || 0) + m.p.length); }
  const of = [...much].sort((a, b) => b[1] - a[1])[0]?.[0];
  return { ...(is.size ? { is: [...is].slice(0, 4) } : {}), ...(of ? { of } : {}) };
}

// ---- files --------------------------------------------------------------------------------------------------------------------------------
let made = 0;
async function dots(blob, cut) {
  const n = PICTURE_PX, img = await createImageBitmap(blob, { premultiplyAlpha: 'none' }), g = Object.assign(document.createElement('canvas'), { width: n, height: n }).getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, n, n); img.close();
  const { data } = g.getImageData(0, 0, n, n), out = new Uint8Array(data.buffer);
  if (!cut) for (let i = 3; i < out.length; i += 4) out[i] = 255;       // a file may leave anything in there, and says itself when it is a hole
  return { n, data: out };
}
/** The pictures its materials ask for, each made once. One that can't be read is a note, and the plain color stays. */
async function paint(model, get, notes) {
  const kept = new Map();
  for (const m of model.materials) {
    if (!m.from) continue;
    const { from, cut } = m, key = `${JSON.stringify([from.index, from.file])}${!!cut}`; delete m.from;
    try {
      if (!kept.has(key)) kept.set(key, { key: `model/${++made}`, ...(await dots(await get(from), cut)) });
      Object.assign(m, { tile: kept.get(key), wrap: true });
    } catch (err) { notes.push(`${model.name}: a picture is missing. ${err.message[0].toUpperCase()}${err.message.slice(1)}.`); }
  }
}
const NEEDED = ['hips', 'leftUpperLeg', 'rightUpperLeg'];          // as model_moves.js canMove, which is only loaded when something moves
const titled = (path) => path.replace(/^.*\//, '').replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 60) || 'Model';
/** Every model in the files a person chose: { models, notes }. A .gltf or .obj is chosen together with the files it names. Never throws. */
export async function readModels(files) {
  const all = [...files], beside = new Map(all.map((f) => [f.webkitRelativePath || f.name, async () => f])), models = [], notes = [];
  const find = (name) => { const want = decodeURIComponent(name).replace(/\\/g, '/').replace(/^\.\//, ''), hit = [...beside.keys()].find((p) => p === want || p.endsWith(`/${want}`) || p.replace(/^.*\//, '') === want.replace(/^.*\//, '')); return hit ? beside.get(hit)() : null; };
  for (const f of all) {
    const name = titled(f.name), said = [];
    try {
      let m = null;
      if (/\.gl(b|tf)$|\.vrm$/i.test(f.name)) {
        const { json, bin } = /\.gltf$/i.test(f.name) ? { json: JSON.parse(await f.text()), bin: null } : openGlb(await f.arrayBuffer()), buffers = [];
        for (const [i, b] of (json.buffers || []).entries()) {
          if (b.uri === undefined) { buffers[i] = bin; continue; }
          const got = /^data:/.test(b.uri) ? await (await fetch(b.uri)).blob() : await find(b.uri);        // `data:` is inside the file: nothing is asked of anybody
          if (!got) throw new Error(`its other half, ${decodeURIComponent(b.uri)}, is missing. Choose both together, or export a .glb`);
          buffers[i] = new Uint8Array(await got.arrayBuffer());
        }
        m = modelFromGltf(json, buffers, name, said); await paint(m, (info) => pictureOf(json, buffers, beside, info), said);
      } else if (/\.obj$/i.test(f.name)) {
        const text = await f.text(), lib = text.match(/^\s*mtllib\s+(.+?)\s*$/m)?.[1], mtl = lib && await find(lib);
        if (lib && !mtl) said.push(`${name}: its colors are in ${lib}. Choose both together to bring them in.`);
        m = modelFromObj(text, name, mtl ? readMtl(await mtl.text()) : {});
        await paint(m, async ({ file }) => { const got = await find(file); if (!got) throw new Error(`choose ${file.replace(/^.*[\\/]/, '')} together with it`); return got; }, said);
      } else if (/\.bvh$/i.test(f.name)) { m = (await import('./model_moves.js')).readBvh(await f.text(), name, jointName); m.only = true; }
      else if (/\.stl$/i.test(f.name)) m = modelFromStl(await f.arrayBuffer(), name);
      else if (CANNOT.test(f.name)) said.push(`${f.name}: a browser can't read this kind. Export a .glb from the program it was made in.`);
      if (m) {
        if (!m.only) fit(m, said); else if (NEEDED.some((k) => m.people[k] === undefined)) throw new Error('it has movements and no shape, and its joints have names this does not know, so no other model can use them');
        m.file = f.name; m.tags = m.only ? {} : guessTags(m); m.tris = m.meshes.reduce((t, q) => t + q.p.length / 9, 0);
        if (m.tris > TRIS_MANY) said.push(`${name}: it has ${Math.round(m.tris).toLocaleString('en-US')} triangles, so it may be slow on a phone or a small computer.`);
        models.push(m);
      }
    } catch (err) { said.push(`${f.name}: ${err.message}.`); }
    notes.push(...said);
  }
  if (!models.length && !notes.length) notes.push('There was no model here that could be read. A .glb works best.');
  return { models, notes };
}
