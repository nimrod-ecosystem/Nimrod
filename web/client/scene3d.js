// scene3d.js — A SMALL 3D PICTURE, DRAWN BY THE BROWSER'S OWN WEBGL, FOR ANY GAME OR ROOM (row 2.786, 2026-12-25).
//
// Why a new file. Checked first (register.py --find 3d / webgl / scene): room3d.js is a box room made of page elements, so
// that a MODULE can hang on a wall; it draws boxes. shader_view.js draws a full-screen shader. Neither can draw a brass
// wheel, a beam of light or a shadow. three.js (about 650 KB from somebody else) is still Mike's open question
// (decisions_log.md, 2026-11-27); this is our own, with nothing loaded from anywhere.
//
//   const s = createScene3d(canvas, { root, light, room });      null when the browser has no WebGL 2 (say so, do not break)
//   s.camera({ eye: [x,y,z], look: [x,y,z], fov: 50, wide: 4.5 })   metres, y is up, north is -z
//   s.node('lid').turn = [-70, 0, 0]; s.render();                move a named part, then draw. NOTHING DRAWS BY ITSELF.
//   s.rectOf('lid' or { at, size })      { x, y, w, h, far } where it is on the canvas, in CSS px, or null when it is out of sight
//   s.replace(root)      everything in it is taken out and something else put in
//   s.repaint('note')    a picture drawn with a 2D canvas is drawn again
//
// WHAT A THING IS: data. A node: { name, at: [x,y,z], turn: [x,y,z] degrees, scale, show, glow, parts, pictures, kids }.
//   parts     [part(shape, material, at, turn, scale)]   all of a node's parts are one mesh, so give a name (a node) only
//             to what moves, hides or lights up
//   pictures  [{ w, h, at, turn, px, draw(ctx, w, h), glow }]   a flat picture facing +z: a painting, a page, a dial
//   blend     true: drawn last, as light (a beam, a flame's glow)
// props3d.js has the ready-made things.
//
// IT COSTS NOTHING WHILE NOTHING HAPPENS: there is no loop in here. A game asks for a drawing when something changed. While
// something is moving it may ask for `render({ rough: true })`: fewer dots, so a small computer keeps up, then one sharp one.

import { applyGrade } from './lut.js';

// ---- small maths ------------------------------------------------------------------------------------------------------
const RAD = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
/** Place, then turn (about y, then x, then z), then size. Column-major, as WebGL wants. */
export function place(at = [0, 0, 0], turn = [0, 0, 0], scale = 1) {
  const [sx, cx] = [Math.sin(turn[0] * RAD), Math.cos(turn[0] * RAD)];
  const [sy, cy] = [Math.sin(turn[1] * RAD), Math.cos(turn[1] * RAD)];
  const [sz, cz] = [Math.sin(turn[2] * RAD), Math.cos(turn[2] * RAD)];
  const [kx, ky, kz] = Array.isArray(scale) ? scale : [scale, scale, scale];
  return new Float32Array([
    (cy * cz + sy * sx * sz) * kx, cx * sz * kx, (-sy * cz + cy * sx * sz) * kx, 0,
    (-cy * sz + sy * sx * cz) * ky, cx * cz * ky, (sy * sz + cy * sx * cz) * ky, 0,
    sy * cx * kz, -sx * kz, cy * cx * kz, 0,
    at[0], at[1], at[2], 1]);
}
const apply = (m, p, w = 1) => [0, 1, 2, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r] * w);
export function lookAt(eye, look, up = [0, 1, 0]) {
  const z = unit(sub(eye, look)), x = unit(cross(up, z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}
export function lens(fov, aspect, near, far) {
  const f = 1 / Math.tan((fov * RAD) / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}
/** The up-and-down angle that shows `wide` metres across at the distance looked at, however narrow the panel. PURE. */
export function fovFor({ eye, look, fov = 50, wide = 0 }, aspect) {
  if (!wide) return fov;
  const need = 2 * Math.atan(wide / 2 / Math.hypot(...sub(look, eye)) / aspect) / RAD;
  return Math.min(100, Math.max(fov, need));     // 100: past that a room bends like a fish-eye picture
}

// ---- shapes: { p: points, n: normals }, three numbers each, three points a triangle -------------------------------------
const shape = () => ({ p: [], n: [] });
function tri(s, a, b, c, na, nb, nc) {
  s.p.push(...a, ...b, ...c);
  s.n.push(...na, ...(nb || na), ...(nc || na));
}
/** A flat face; its front is the side away from `from` (a point inside the solid). */
function flat(s, pts, from = [0, 0, 0]) {
  let n = unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
  if (dot(n, sub(pts[0], from)) < 0) n = n.map((v) => -v);
  for (let i = 1; i + 1 < pts.length; i++) tri(s, pts[0], pts[i], pts[i + 1], n);
}

/** A box about its middle, its edges cut off by `bevel` so they catch the light. */
export function box(w, h, d, bevel = 0.008) {
  const s = shape(), X = w / 2, Y = h / 2, Z = d / 2, b = Math.min(bevel, X * 0.49, Y * 0.49, Z * 0.49);
  const V = (sx, sy, sz, k) => [sx * (k === 0 ? X : X - b), sy * (k === 1 ? Y : Y - b), sz * (k === 2 ? Z : Z - b)];
  const S = [-1, 1];
  for (const a of S) {
    flat(s, [V(a, -1, -1, 0), V(a, 1, -1, 0), V(a, 1, 1, 0), V(a, -1, 1, 0)]);
    flat(s, [V(-1, a, -1, 1), V(1, a, -1, 1), V(1, a, 1, 1), V(-1, a, 1, 1)]);
    flat(s, [V(-1, -1, a, 2), V(1, -1, a, 2), V(1, 1, a, 2), V(-1, 1, a, 2)]);
    if (b > 0) for (const c of S) {
      flat(s, [V(a, c, -1, 0), V(a, c, 1, 0), V(a, c, 1, 1), V(a, c, -1, 1)]);
      flat(s, [V(a, -1, c, 0), V(a, 1, c, 0), V(a, 1, c, 2), V(a, -1, c, 2)]);
      flat(s, [V(-1, a, c, 1), V(1, a, c, 1), V(1, a, c, 2), V(-1, a, c, 2)]);
      for (const e of S) flat(s, [V(a, c, e, 0), V(a, c, e, 1), V(a, c, e, 2)]);
    }
  }
  return s;
}
/** A flat sheet facing +z. */
export function sheet(w, h) {
  const s = shape(), X = w / 2, Y = h / 2;
  flat(s, [[-X, -Y, 0], [X, -Y, 0], [X, Y, 0], [-X, Y, 0]], [0, 0, -1]);
  return s;
}
/**
 * Something turned on a lathe, standing on y: `profile` is [[radius, height], ...] from the bottom up. A corner sharper than
 * 40 degrees stays a corner. `arc` in degrees for only part of the way round.
 */
export function lathe(profile, sides = 28, arc = 360) {
  const s = shape(), at = (k) => [Math.sin((k / sides) * arc * RAD), Math.cos((k / sides) * arc * RAD)];
  const seg = [];
  for (let i = 0; i + 1 < profile.length; i++) {
    const [r0, y0] = profile[i], [r1, y1] = profile[i + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1;
    seg.push([(y1 - y0) / l, -(r1 - r0) / l]);
  }
  const smooth = (a, b) => (a && b && a[0] * b[0] + a[1] * b[1] > 0.766 ? unit([a[0] + b[0], a[1] + b[1], 0]) : a);
  for (let i = 0; i < seg.length; i++) {
    const [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
    const n0 = smooth(seg[i], seg[i - 1]), n1 = smooth(seg[i], seg[i + 1]);
    for (let k = 0; k < sides; k++) {
      const [sa, ca] = at(k), [sb, cb] = at(k + 1);
      const P = (r, y, sn, cs) => [r * sn, y, r * cs], N = (n, sn, cs) => [n[0] * sn, n[1], n[0] * cs];
      const a = P(r0, y0, sa, ca), b = P(r0, y0, sb, cb), c = P(r1, y1, sb, cb), d = P(r1, y1, sa, ca);
      if (r0 > 0) tri(s, a, b, c, N(n0, sa, ca), N(n0, sb, cb), N(n1, sb, cb));
      if (r1 > 0) tri(s, a, c, d, N(n0, sa, ca), N(n1, sb, cb), N(n1, sa, ca));
    }
  }
  return s;
}
/** A rod or a cone standing on y, closed at both ends. */
export const rod = (r, h, sides = 20, top = r) => lathe([[0, 0], [r, 0], [top, h], [0, h]], sides);
export function ball(r, sides = 24, squash = 1) {
  const rows = Math.max(6, Math.round(sides / 2)), pr = [];
  for (let i = 0; i <= rows; i++) { const a = (i / rows) * Math.PI; pr.push([r * Math.sin(a), -r * squash * Math.cos(a)]); }
  return lathe(pr, sides);
}
/** A ring lying flat about y. `arc` for a handle or a hook. */
export function ring(R, r, sides = 32, round = 10, arc = 360) {
  const s = shape();
  const P = (i, j) => {
    const a = (i / sides) * arc * RAD, b = (j / round) * 2 * Math.PI, q = R + r * Math.cos(b);
    return [[q * Math.sin(a), r * Math.sin(b), q * Math.cos(a)], [Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a)]];
  };
  for (let i = 0; i < sides; i++) for (let j = 0; j < round; j++) {
    const [a, na] = P(i, j), [b, nb] = P(i + 1, j), [c, nc] = P(i + 1, j + 1), [d, nd] = P(i, j + 1);
    tri(s, a, b, c, na, nb, nc); tri(s, a, c, d, na, nc, nd);
  }
  return s;
}
/** An outline [[x, y], ...] given `deep` metres of thickness, its middle at z 0. `holes`: more outlines, cut out. */
export function slab(outline, deep, holes = []) {
  const s = shape(), Z = deep / 2;
  for (const [a, b, c] of earCut(outline, holes)) {
    tri(s, [...a, Z], [...b, Z], [...c, Z], [0, 0, 1]);
    tri(s, [...a, -Z], [...c, -Z], [...b, -Z], [0, 0, -1]);
  }
  const area = (o) => o.reduce((t, p, i) => { const q = o[(i + 1) % o.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0);
  const side = (o, inside) => {
    const way = (area(o) > 0 ? 1 : -1) * (inside ? -1 : 1);
    o.forEach((p, i) => {
      const q = o[(i + 1) % o.length], n = unit([(q[1] - p[1]) * way, -(q[0] - p[0]) * way, 0]);
      tri(s, [...p, -Z], [...q, -Z], [...q, Z], n); tri(s, [...p, -Z], [...q, Z], [...p, Z], n);
    });
  };
  side(outline, false);
  for (const h of holes) side(h, true);
  return s;
}
/** An outline as triangles: holes are joined to the outside by a cut, then ears come off one at a time. PURE. */
export function earCut(outline, holes = []) {
  const area = (o) => o.reduce((t, p, i) => { const q = o[(i + 1) % o.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0);
  let o = area(outline) < 0 ? [...outline].reverse() : [...outline];
  const rightmost = (h) => h.reduce((m, p, i) => (p[0] > h[m][0] ? i : m), 0);
  for (const h0 of [...holes].sort((a, b) => b[rightmost(b)][0] - a[rightmost(a)][0])) {
    const h = area(h0) > 0 ? [...h0].reverse() : [...h0], k = rightmost(h), p = h[k];
    const clear = (q, i) => !o.some((a, j) => {
      const b = o[(j + 1) % o.length];
      if (j === i || (j + 1) % o.length === i) return false;
      const d = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
      return d(p, q, a) * d(p, q, b) < 0 && d(a, b, p) * d(a, b, q) < 0;
    });
    const near = o.map((q, i) => [Math.hypot(q[0] - p[0], q[1] - p[1]), i]).sort((a, b) => a[0] - b[0]);
    const i = (near.find(([, j]) => o[j][0] >= p[0] && clear(o[j], j)) || near.find(([, j]) => clear(o[j], j)) || near[0])[1];
    o = [...o.slice(0, i + 1), ...h.slice(k), ...h.slice(0, k + 1), ...o.slice(i)];
  }
  const out = [], turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  let left = o.length * o.length + 10;
  while (o.length > 3 && left-- > 0) {
    let cut = -1;
    for (let i = 0; i < o.length && cut < 0; i++) {
      const a = o[(i + o.length - 1) % o.length], b = o[i], c = o[(i + 1) % o.length];
      if (turn(a, b, c) <= 1e-12) continue;
      if (!o.some((p) => !same(p, a) && !same(p, b) && !same(p, c) && turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0)) cut = i;
    }
    if (cut < 0) cut = o.findIndex((b, i) => Math.abs(turn(o[(i + o.length - 1) % o.length], b, o[(i + 1) % o.length])) <= 1e-12);
    if (cut < 0) break;
    const n = o.length, a = o[(cut + n - 1) % n], b = o[cut], c = o[(cut + 1) % n];
    if (turn(a, b, c) > 1e-12) out.push([a, b, c]);
    o.splice(cut, 1);
  }
  if (o.length === 3) out.push([o[0], o[1], o[2]]);
  return out;
}

// ---- materials: what a part is made of ----------------------------------------------------------------------------------
// These are worked out by the drawing program, for 3D only. A pattern that is a PICTURE (gravel, fur, a photo of oak) comes from
// materials.js, `await material3d('gravel')`: { color, two, shine, metal, tile: { key, n, data }, size } and goes to part() as it is.
// The colours are the things' own (wood is brown under any theme), as a photo's would be. `two` is the second colour of the
// pattern, `fine` how small the pattern is, `shine` 0 to 1, `metal` 0 or 1.
const PATTERN = { none: 0, wood: 1, stone: 2, brick: 3, plaster: 4, cloth: 5, boards: 6, paper: 7, marble: 8, planks: 9, leaves: 10 };
export const MATERIALS = {
  oak: { color: '#8a5a2f', two: '#5e3a1c', pattern: 'wood', fine: 9, shine: 0.35 },
  walnut: { color: '#5b3720', two: '#331c0f', pattern: 'wood', fine: 9, shine: 0.45 },
  pine: { color: '#c08d53', two: '#96693a', pattern: 'wood', fine: 8, shine: 0.25 },
  floorboards: { color: '#7a5230', two: '#4a2f1a', pattern: 'boards', fine: 1, shine: 0.4 },
  panelling: { color: '#6b4527', two: '#3f2614', pattern: 'planks', fine: 1, shine: 0.3 },
  stone: { color: '#8d8a84', two: '#605d59', pattern: 'stone', fine: 1, shine: 0.1 },
  rock: { color: '#77726b', two: '#4c4843', pattern: 'marble', fine: 3, shine: 0.05 },
  marble: { color: '#d9d6d0', two: '#a39f9a', pattern: 'marble', fine: 3, shine: 0.7 },
  brick: { color: '#8f4a35', two: '#b9a99a', pattern: 'brick', fine: 1, shine: 0.08 },
  plaster: { color: '#c9bca0', two: '#b3a588', pattern: 'plaster', fine: 3, shine: 0.05 },
  greenwall: { color: '#4f6a5c', two: '#5f7c6d', pattern: 'paper', fine: 1, shine: 0.08 },
  bluewall: { color: '#3f5670', two: '#4e6883', pattern: 'paper', fine: 1, shine: 0.08 },
  brass: { color: '#d2a243', two: '#9a7024', shine: 0.85, metal: 1 },
  copper: { color: '#c67a4c', two: '#8a4a2a', shine: 0.8, metal: 1 },
  iron: { color: '#4a4d52', two: '#33353a', pattern: 'plaster', fine: 14, shine: 0.45, metal: 1 },
  steel: { color: '#b9c0c8', two: '#8d949c', shine: 0.85, metal: 1 },
  silver: { color: '#e6ebef', two: '#aab2ba', shine: 0.95, metal: 1 },
  black: { color: '#1b1a1a', two: '#0d0c0c', shine: 0.4 },
  soot: { color: '#26211e', two: '#120f0d', pattern: 'plaster', fine: 5, shine: 0 },
  cream: { color: '#efe6cf', two: '#dccfae', shine: 0.25 },
  paper: { color: '#efe3c4', two: '#dfcfa6', pattern: 'plaster', fine: 12, shine: 0.05 },
  white: { color: '#f4f2ec', two: '#e2dfd6', shine: 0.3 },
  red: { color: '#a8342b', two: '#7c211b', shine: 0.3 },
  orange: { color: '#cf7a2c', two: '#a35a1b', shine: 0.3 },
  yellow: { color: '#d9b23a', two: '#ab8722', shine: 0.3 },
  green: { color: '#3d7a4b', two: '#285634', shine: 0.3 },
  blue: { color: '#2f5f9e', two: '#1f4273', shine: 0.3 },
  purple: { color: '#6a4590', two: '#482c66', shine: 0.3 },
  pink: { color: '#d08a9a', two: '#ab6374', shine: 0.3 },
  redcloth: { color: '#8c2f2f', two: '#5f1c1f', pattern: 'cloth', fine: 60, shine: 0.05 },
  bluecloth: { color: '#33507e', two: '#213757', pattern: 'cloth', fine: 60, shine: 0.05 },
  greencloth: { color: '#3c6144', two: '#26422d', pattern: 'cloth', fine: 60, shine: 0.05 },
  linen: { color: '#cbb994', two: '#a8956f', pattern: 'cloth', fine: 70, shine: 0.05 },
  leather: { color: '#6d3b22', two: '#482313', pattern: 'plaster', fine: 20, shine: 0.4 },
  fur: { color: '#c9853f', two: '#8f5722', pattern: 'cloth', fine: 40, shine: 0.05 },
  leaf: { color: '#3f7a3a', two: '#23501f', pattern: 'leaves', fine: 14, shine: 0.25 },
  clay: { color: '#b0633f', two: '#874728', pattern: 'plaster', fine: 8, shine: 0.1 },
  glass: { color: '#a9d3dd', two: '#7fb3c2', shine: 1 },
  mirror: { color: '#dfeef5', two: '#a9c4d2', shine: 1, metal: 1 },
  ember: { color: '#ff7a2a', two: '#ffcf5a', pattern: 'marble', fine: 14, shine: 0, glow: 1 },
  flame: { color: '#ffd27a', two: '#ff9a3c', shine: 0, glow: 1 },
  lamplight: { color: '#ffe2a3', two: '#ffd27a', shine: 0, glow: 1 },
  moonlight: { color: '#bcd6ff', two: '#8fb4f0', shine: 0, glow: 1 },
};
const hex = (c) => [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2);
/** One part of a thing. `material` is a name above, or { ...like one of them }. */
export const part = (shapeOf, material, at = [0, 0, 0], turn = [0, 0, 0], scale = 1) => ({ shape: shapeOf, material, at, turn, scale });
/** A named (or nameless) group: what moves together. */
export const node = (name, o = {}) => ({ name: name || '', at: [0, 0, 0], turn: [0, 0, 0], scale: 1, show: true, glow: 1, parts: [], pictures: [], kids: [], ...o });

const FLOATS = 19;      // point 3, normal 3, place in its own part 3, colour 3, second colour 3, pattern / fine / shine / metal+glow 4
const TILED = 100;      // a pattern number from here up is a picture: TILED + its place in the stack of them
/** A node's parts as one mesh, and the box around them. `layerOf(tile)`: that picture's place in the stack. PURE. */
export function bake(parts, layerOf = () => 0) {
  const total = parts.reduce((t, q) => t + q.shape.p.length / 3, 0), out = new Float32Array(total * FLOATS);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let o = 0;
  for (const q of parts) {
    const mat = typeof q.material === 'string' ? MATERIALS[q.material] : q.material;
    if (!mat) throw new Error(`scene3d: no material called ${q.material}`);
    const m = place(q.at, q.turn, q.scale), k = Array.isArray(q.scale) ? q.scale : [q.scale, q.scale, q.scale];
    const c1 = hex(mat.color), c2 = hex(mat.two || mat.color), { p, n } = q.shape;
    const extra = [mat.tile ? TILED + layerOf(mat.tile) : PATTERN[mat.pattern || 'none'] || 0, (mat.tile ? mat.size : mat.fine) || 1, mat.shine ?? 0.2, (mat.metal ? 1 : 0) + (mat.glow ? 2 : 0) + (mat.tile?.own && mat.own ? 4 : 0)];      // 4: the picture after it is its own colors
    // A model somebody made elsewhere: `wrap` says its picture is laid on by the shape's own `uv`, two numbers a point; `c` is a color for each point.
    const wrap = !!(mat.tile && mat.wrap && q.shape.uv), { uv, c: dyed } = q.shape;
    if (wrap) extra[3] = (mat.metal ? 1 : 0) + (mat.glow ? 2 : 0) + 8; else if (mat.wrap) { extra[0] = 0; extra[1] = 1; }
    for (let i = 0; i < p.length; i += 3) {
      const v = apply(m, [p[i], p[i + 1], p[i + 2]]);
      const w = unit(apply(m, [n[i] / (k[0] * k[0]), n[i + 1] / (k[1] * k[1]), n[i + 2] / (k[2] * k[2])], 0).slice(0, 3));
      for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], v[a]); hi[a] = Math.max(hi[a], v[a]); }
      out.set([v[0], v[1], v[2], ...w, ...(wrap ? [uv[(i / 3) * 2], uv[(i / 3) * 2 + 1], 0] : [p[i] * k[0], p[i + 1] * k[1], p[i + 2] * k[2]]), ...(dyed ? c1.map((v, a) => v * dyed[i + a]) : c1), ...(dyed ? c2.map((v, a) => v * dyed[i + a]) : c2), ...extra], o);
      o += FLOATS;
    }
  }
  return { data: out, count: total, lo, hi };
}

// ---- how it is lit --------------------------------------------------------------------------------------------------------
export const LIGHTS_MAX = 6;       // each one is worked out for every dot, so this is what a small computer pays for
const VERT = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aL; layout(location=3) in vec3 aC;
layout(location=4) in vec3 aD; layout(location=5) in vec4 aX;
uniform mat4 uM, uVP, uSun; out vec3 vP, vN, vL, vC, vD; flat out vec4 vX; out vec4 vS;
void main(){ vec4 w=uM*vec4(aP,1.); vP=w.xyz; vN=mat3(uM)*aN; vL=aL; vC=aC; vD=aD; vX=aX; vS=uSun*w; gl_Position=uVP*w; }`;
const FRAG = `#version 300 es
precision highp float; precision highp sampler2DShadow; precision mediump sampler2DArray;
in vec3 vP, vN, vL, vC, vD; flat in vec4 vX; in vec4 vS; out vec4 o;
uniform vec3 uEye, uSky, uGround, uRoom; uniform vec4 uLP[${LIGHTS_MAX}]; uniform vec3 uLC[${LIGHTS_MAX}]; uniform int uLN;
uniform vec3 uSunP, uSunC; uniform sampler2DShadow uShade; uniform sampler2D uTex; uniform sampler2DArray uTiles; uniform float uUse, uGlow, uBlend, uWarm; uniform vec2 uSize;
float h1(vec3 p){ p=fract(p*.3183+vec3(.1,.17,.13)); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float ns(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
 return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 p){ return ns(p)*.55+ns(p*2.03)*.28+ns(p*4.1)*.17; }
// how much of the second colour (x) and how high the surface stands there (y)
vec2 pat(int k, vec3 p, vec3 n, float s){
 if(k==0) return vec2(.12*ns(p*30.),0.);
 if(k==1){ vec3 q=(abs(n.y)>.6?p.yxz:p)*s; float g=fb(vec3(q.x*2.,q.y*.35,q.z*2.)); float r=sin((g*6.+q.x*1.4+q.z*1.4)*5.); return vec2(.35+.35*r*g+.3*ns(vec3(q.x*14.,q.y*.8,q.z*14.)),.25*g); }
 vec2 u = abs(n.y)>.6 ? p.xz : (abs(n.x)>.6 ? p.zy : p.xy);
 if(k==2){ float row=floor(u.y/.28); vec2 c=vec2(u.x/.5+mod(row,2.)*.5,u.y/.28); vec2 f=fract(c); vec2 e=min(f,1.-f)*vec2(.5,.28); float m=smoothstep(.004,.02,min(e.x,e.y)+.006*ns(p*30.)); float t=h1(vec3(floor(c),1.)); return vec2(mix(1.25,.1+.5*t+.35*fb(p*9.),m),m*.9+.3*fb(p*14.)); }
 if(k==3){ float row=floor(u.y/.075); vec2 c=vec2(u.x/.22+mod(row,2.)*.5,u.y/.075); vec2 f=fract(c); vec2 e=min(f,1.-f)*vec2(.22,.075); float m=smoothstep(.003,.009,min(e.x,e.y)); float t=h1(vec3(floor(c),2.)); return vec2(mix(1.,-.25+.35*t+.2*ns(p*60.),m),m*.8+.15*ns(p*50.)); }
 if(k==4) return vec2(fb(p*s),.35*fb(p*s*2.));
 if(k==5){ vec2 w=sin(u*s*20.); return vec2(.3+.25*w.x*w.y+.4*fb(p*8.),.12*w.x*w.y); }
 if(k==6||k==9){ vec2 v=k==9?u.yx:u; float b=v.y/.14, i=floor(b), f=fract(b); float c=v.x/1.3+h1(vec3(i,3.,3.))*3.; float e=min(min(f,1.-f)*.14,min(fract(c),1.-fract(c))*1.3); float m=smoothstep(.001,.006,e); float t=h1(vec3(i,floor(c),5.)); float g=fb(vec3(v.x*2.2,v.y*26.,t*20.)); return vec2(mix(1.6,.15+.45*t+.5*g,m),m*.7+.12*g); }
 if(k==7){ vec2 c=u/.16; float r=floor(c.y); vec2 f=fract(c+vec2(mod(r,2.)*.5,0.))-.5; float d=abs(length(f*vec2(1.,.8))-.2); float st=smoothstep(.06,.02,d)+smoothstep(.09,.05,length(f)); return vec2(clamp(st,0.,1.)*.9+.12*fb(p*20.),0.); }
 if(k==8){ float g=fb(p*s+2.*fb(p*s*1.3)); return vec2(smoothstep(.35,.75,g)+.1*ns(p*40.),.3*g); }
 float l=ns(p*s); return vec2(l,l); }
// a picture of a pattern (materials.js): second color, height, shine. s: metres to a tile; under 0 the grain runs up and down.
// A tile further off than it can be seen in detail is read from its smaller copies, worked out before the side is chosen.
vec3 tileAt(int k, vec3 p, vec3 n, float s){ vec3 a=dFdx(p), b=dFdy(p); mat3x2 m = abs(n.y)>.6 ? mat3x2(1,0, 0,0, 0,1) : (abs(n.x)>.6 ? mat3x2(0,0, 0,-1, 1,0) : mat3x2(1,0, 0,-1, 0,0));
 vec2 u=m*p, x=m*a, y=m*b; if(s<0.){ u=u.yx; x=x.yx; y=y.yx; s=-s; } return textureGrad(uTiles, vec3(u/s,float(k-100)), x/s, y/s).rgb; }
vec3 env(vec3 r){ float u=r.y*.5+.5; vec3 c=mix(uGround*1.2,uSky*1.6,smoothstep(.2,.9,u)); c+=vec3(1.,.82,.55)*smoothstep(.75,.98,dot(r,normalize(vec3(.4,.8,.45))))*1.4*uWarm; c+=vec3(.5,.62,.85)*smoothstep(.85,.99,dot(r,normalize(vec3(-.8,.3,.3))))*.7; c*=.75+.5*ns(r*3.); return c; }
void main(){
 vec3 N=normalize(vN), V=normalize(uEye-vP); if(dot(N,V)<0.&&uUse<.5) N=-N;
 int k=int(vX.x+.5); float shine=vX.z; bool metal=mod(vX.w,2.)>.5; bool glow=mod(vX.w,4.)>1.5;
 vec3 base;
 if(vX.w>7.5){ vec4 q=texture(uTiles,vec3(vL.xy,float(k-100))); if(q.a<.5) discard; base=vC*pow(q.rgb,vec3(2.2)); }
 else if(uUse>.5){ vec4 t=texture(uTex,vec2(vL.x/uSize.x+.5,.5-vL.y/uSize.y)); if(t.a<.02) discard; base=pow(t.rgb,vec3(2.2)); shine=.1; if(uBlend>.5){ o=vec4(t.rgb*uGlow,t.a); return; } }
 else { vec3 side=normalize(cross(dFdx(vL),dFdy(vL))); vec2 t; if(k>=100){ vec3 q=tileAt(k,vL,side,vX.y); t=q.xy; shine=clamp(shine*q.z*2.,0.,1.); } else t=pat(k,vL,side,vX.y); base=vX.w>3.5 ? vC*pow(tileAt(k+1,vL,side,vX.y),vec3(2.2)) : max(mix(vC,vD,t.x),0.);
#ifndef TOON
  if(t.y!=0.){ vec3 dx=dFdx(vP), dy=dFdy(vP); vec3 r1=cross(dy,N), r2=cross(N,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(t.y)*r1+dFdy(t.y)*r2); float far=smoothstep(7.,1.,length(uEye-vP)); N=normalize(abs(det)*N-g*.006*far); }
#endif
 }
 if(uBlend>.5){ float f=pow(abs(dot(N,V)),1.5); o=vec4(pow(base,vec3(.4545))*uGlow*f,1.); return; }
 if(glow&&uUse<.5){ o=vec4(pow(min(base*(.35+1.25*uGlow),1.),vec3(.4545)),1.); return; }
 // corners of the room are darker: how near this dot is to where two sides meet
 float ao=1.; if(uRoom.x>0.){ vec3 e=vec3(uRoom.x-abs(vP.x),min(vP.y,uRoom.y-vP.y),uRoom.z-abs(vP.z)); vec3 q=1.-smoothstep(vec3(0.),vec3(.55),max(e,0.)); vec3 an=abs(N); ao=1.-.45*max(max(q.x*(1.-an.x),q.y*(1.-an.y)),q.z*(1.-an.z)); }
 vec3 amb=mix(uGround,uSky,N.y*.5+.5)*ao, dif=amb, spec=vec3(0.); float gl=mix(8.,160.,shine*shine);
 vec3 L=uSunP-vP; float d=length(L); L/=d; vec3 s=vS.xyz/vS.w*.5+.5; float sh=1.;
 if(vS.w>0.&&s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.){ sh=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) sh+=texture(uShade,vec3(s.xy+vec2(x,y)*1.3/1024.,s.z-.0012)); sh/=9.; }
 float nl=max(dot(N,L),0.); vec3 c=uSunC*sh/(1.+.10*d*d); dif+=c*nl; spec+=c*pow(max(dot(N,normalize(L+V)),0.),gl)*nl;
 for(int i=0;i<uLN;i++){ vec3 l=uLP[i].xyz-vP; float q=length(l); l/=q; float a=max(0.,1.-q/uLP[i].w); vec3 e=uLC[i]*a*a/(.25+q*q*.6); float w=max(dot(N,l)*.85+.15,0.); dif+=e*w; spec+=e*pow(max(dot(N,normalize(l+V)),0.),gl)*w; }
#ifdef TOON
 // flat steps of light, each about twice the one below, the same shade over a whole step; and one hard glint on a shiny thing
 float y=max(dot(dif,vec3(.2126,.7152,.0722)),.001), q=exp2(floor(log2(y)/.95+.5)*.95); vec3 cel=base*mix(vec3(q),dif*q/y,.5);
 if(shine>.3) cel+=mix(vec3(1.),base,metal?.5:0.)*step(.35,max(spec.r,max(spec.g,spec.b)))*.7;
 cel=cel*(2.51*cel+.03)/(cel*(2.43*cel+.59)+.14); o=vec4(pow(clamp(cel,0.,1.),vec3(.4545)),1.); return;
#endif
 vec3 r=reflect(-V,N); float fr=pow(1.-max(dot(N,V),0.),4.);
 vec3 col=metal? base*(env(r)*(.55+.6*shine)*ao+dif*.4)+spec*base*3.*shine : base*dif+spec*shine*.6+env(r)*shine*shine*(.05+.5*fr)*ao;
 if(uUse>.5) col+=base*max(uGlow-1.,0.);
 col=col*(2.51*col+.03)/(col*(2.43*col+.59)+.14);
 o=vec4(pow(clamp(col,0.,1.),vec3(.4545)),1.); }`;
// Toon: the same program with its bumps and reflections left out, and an ink line. The line is the thing itself drawn once more, a
// little fatter, and only its far side. Asked for when the scene is made, so a scene that is not toon carries none of it.
const INK = 0.01;         // how fat: this part of half the picture's height, so 2 px on one 400 px high
const TOON_FRAG = FRAG.replace('#version 300 es', '#version 300 es\n#define TOON');
const INK_VERT = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; uniform mat4 uM, uVP; uniform float uFat; out vec3 vP, vN;
void main(){ vec4 w=uM*vec4(aP,1.); vN=normalize(mat3(uM)*aN); vP=w.xyz; float far=(uVP*w).w; w.xyz+=vN*uFat*far; gl_Position=uVP*w; }`;
const INK_FRAG = `#version 300 es
precision highp float; in vec3 vP, vN; uniform vec3 uEye; out vec4 o;
void main(){ if(dot(vN,uEye-vP)>0.) discard; o=vec4(.17,.11,.09,1.); }`;       // the village's ink, #2b1d16
const SHADE_VERT = `#version 300 es
layout(location=0) in vec3 aP; uniform mat4 uM, uSun; void main(){ gl_Position=uSun*uM*vec4(aP,1.); }`;
const SHADE_FRAG = `#version 300 es
precision mediump float; void main(){}`;

/** How the place is lit, when nobody says: a warm lamp overhead that throws the shadows, and a dim cool room. */
export const LIGHT = Object.freeze({
  sky: [0.30, 0.31, 0.36], ground: [0.16, 0.13, 0.11],       // what comes from everywhere: above, below
  main: { at: [0.3, 2.75, 0.5], color: [2.1, 1.7, 1.2] },    // the one that throws shadows, looking down
  points: [],                                                // [{ at, color, reach }] up to LIGHTS_MAX
});

/** Starts a drawing program. Nothing is asked about it here: asking waits, and the first time that is seconds (see finish). */
function program(gl, vs, fs) {
  const p = gl.createProgram(), made = [];
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    gl.attachShader(p, s); made.push(s);
  }
  gl.linkProgram(p);
  return { p, made, at: null };
}
/** Checks a program and finds its settings. This waits for the computer to finish making it. */
function finish(gl, prog) {
  const { p, made } = prog;
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`scene3d: ${made.map((s) => gl.getShaderInfoLog(s)).join(' ')} ${gl.getProgramInfoLog(p)}`);
  const at = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i); at[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
  prog.at = at;
}

/**
 * The picture. `root`: a node (its kids are the room). `room`: [width, height, depth] in metres, for darker corners, or null.
 * `onReady()`: the first time a computer draws this, its graphics driver takes seconds to make the drawing program (3 s measured on
 * an ordinary desktop, 2026-12-25). That goes on beside the page: `render` gives false until then, and `onReady` says it can
 * draw. Without `onReady`, or in a browser that cannot do it beside the page, the first `render` waits. `onFail(err)`: it cannot be made.
 * `toon`: flat steps of light and an ink line, for the whole picture. Made so from the start: make another to change it.
 * `light`: like LIGHT. `dots`: at most this many canvas dots to a CSS px (2: a sharp screen without four times the work).
 */
export function createScene3d(canvas, { root, light = {}, room = null, dots = 2, makeCanvas = null, onLost = null, onReady = null, onFail = null, toon = false } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' });
  if (!gl) return null;
  applyGrade(canvas, 'scenes');            // somebody's own color look (lut.js): off by default, untouched when off
  const doc = canvas.ownerDocument;
  const newCanvas = makeCanvas || (() => doc.createElement('canvas'));
  let lit = { ...LIGHT, ...light, main: { ...LIGHT.main, ...light.main } };
  let cam = { eye: [0, 1.5, 3], look: [0, 1.2, 0], fov: 50, wide: 0 }, vp = null, dead = false, gone = false;
  let draw = null, shade = null, ink = null, map = null, fbo = null, stack = null, layers = new Map(), list = [], byName = new Map(), quad = null;
  let ready = false, wait = null;
  const beside = onReady ? gl.getExtension('KHR_parallel_shader_compile') : null;
  /** Can it draw yet? `now`: wait for it. */
  function made(now) {
    if (ready || gl.isContextLost()) return ready;
    if (!now && beside && ![draw, shade, ink].every((q) => !q || gl.getProgramParameter(q.p, beside.COMPLETION_STATUS_KHR))) return false;
    finish(gl, draw); finish(gl, shade); if (ink) finish(gl, ink);
    return (ready = true);
  }
  function watch() {
    clearTimeout(wait);
    let left = 200;                                  // 200 looks, 100 ms apart: after 20 s it waits for the answer instead
    const look = () => {
      if (dead) return;
      try { if (made(left-- <= 0)) { onReady(); return; } } catch (err) { dead = true; if (onFail) onFail(err); else console.error(err); return; }
      wait = setTimeout(look, 100);
    };
    wait = setTimeout(look, 0);
  }
  const SIDE = 1024;                       // the shadow's own picture: a chair's leg is still a leg, and it is quick

  /** The same parts in another pose: only their points go to the graphics card again. */
  function reshape(name, parts) {
    const it = byName.get(name); if (!it?.mesh || dead || gl.isContextLost()) return false;
    const b = bake(parts, (t) => layers.get(t.key)); if (b.count !== it.mesh.count) return false;
    it.src = { ...it.src, parts }; Object.assign(it.mesh, { lo: b.lo, hi: b.hi });
    gl.bindBuffer(gl.ARRAY_BUFFER, it.mesh.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data);
    return true;
  }
  function mesh(parts) {
    const b = bake(parts, (t) => layers.get(t.key)), vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, b.data, gl.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 3, 9], [4, 3, 12], [5, 4, 15]].forEach(([i, n, off]) => {
      gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, FLOATS * 4, off * 4);
    });
    gl.bindVertexArray(null);
    return { vao, buf, count: b.count, lo: b.lo, hi: b.hi };
  }
  function paintPicture(q) {
    const c = q.canvas || (q.canvas = newCanvas()), px = q.src.px || 512;
    const big = Math.max(q.src.w, q.src.h);
    c.width = Math.max(8, Math.round((px * q.src.w) / big)); c.height = Math.max(8, Math.round((px * q.src.h) / big));
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    q.src.draw(g, c.width, c.height);
    gl.bindTexture(gl.TEXTURE_2D, q.tex || (q.tex = gl.createTexture()));
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  function add(src, parent) {
    const it = { src, parent, mesh: null, pics: [], world: null, on: true,
      state: { name: src.name, at: [...src.at], turn: [...src.turn], scale: src.scale, show: src.show !== false, glow: src.glow ?? 1 } };
    list.push(it);
    if (src.name) { if (byName.has(src.name)) throw new Error(`scene3d: two things called ${src.name}`); byName.set(src.name, it); }
    for (const k of src.kids || []) add(k, it);
  }
  function build() {
    ready = false;
    draw = program(gl, VERT, toon ? TOON_FRAG : FRAG); shade = program(gl, SHADE_VERT, SHADE_FRAG); ink = toon ? program(gl, INK_VERT, INK_FRAG) : null;
    if (beside) watch(); else made(true);
    quad = null;
    map = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SIDE, SIDE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    // Let go of it: left here it is where a thing's own picture is looked for, and a room with no picture in it was drawn black.
    gl.bindTexture(gl.TEXTURE_2D, null);
    fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    fill();
  }
  /** Every pattern that is a picture, once each, in one stack: a part says which by number, so a mesh of six materials is one drawing. */
  function stackTiles() {
    const all = new Map();
    for (const it of list) for (const q of it.src.parts || []) if (q.material?.tile) {
      const t = q.material.tile;                          // one with colors of its own takes two places: the pattern, then the colors
      all.set(t.key, t);
      if (t.own) all.set(`${t.key}/own`, { n: t.n, data: t.own });
    }
    layers = new Map([...all.keys()].map((k, i) => [k, i]));
    if (!all.size) return;
    const n = Math.max(...[...all.values()].map((t) => t.n)), data = new Uint8Array(n * n * 4 * all.size);
    [...all.values()].forEach((t, l) => {                 // a smaller one is stretched to the size of the biggest
      if (t.n === n) { data.set(t.data, l * n * n * 4); return; }
      const from = new Uint32Array(t.data.buffer, t.data.byteOffset, t.n * t.n), to = new Uint32Array(data.buffer, l * n * n * 4, n * n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) to[y * n + x] = from[Math.floor((y * t.n) / n) * t.n + Math.floor((x * t.n) / n)];
    });
    stack = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, stack);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, n, n, all.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
  }
  /** The shapes and pictures of everything in the list, handed to the graphics card; and taken back from it. */
  function fill() {
    stackTiles();
    for (const it of list) {
      it.mesh = it.src.parts?.length ? mesh(it.src.parts) : null;
      it.pics = (it.src.pictures || []).map((p) => {
        const q = { src: p, mesh: mesh([part(sheet(p.w, p.h), 'white', p.at, p.turn)]), tex: null, canvas: null };
        paintPicture(q);
        return q;
      });
    }
  }
  function empty() {
    for (const it of list) for (const m of [it.mesh, ...it.pics.map((q) => q.mesh)]) if (m) { gl.deleteBuffer(m.buf); gl.deleteVertexArray(m.vao); }
    for (const it of list) for (const q of it.pics) gl.deleteTexture(q.tex);
    gl.deleteTexture(stack); stack = null;
    list = []; byName.clear();
  }
  function worlds() {
    for (const it of list) {                        // parents come before their kids
      const m = place(it.state.at, it.state.turn, it.state.scale);
      it.world = it.parent ? mul(it.parent.world, m) : m;
      it.on = it.state.show && (it.parent ? it.parent.on : true);
      it.lamp = it.state.glow * (it.parent ? it.parent.lamp : 1);
    }
  }
  function eyeMatrix() {
    const aspect = Math.max(0.1, canvas.clientWidth / Math.max(1, canvas.clientHeight));
    vp = mul(lens(fovFor(cam, aspect), aspect, 0.05, 40), lookAt(cam.eye, cam.look));
  }
  function render({ rough = false } = {}) {
    if (dead || gl.isContextLost() || !made(false)) return false;
    const k = Math.min(dots, doc.defaultView?.devicePixelRatio || 1) * (rough ? 0.6 : 1);
    const w = Math.max(1, Math.round(canvas.clientWidth * k)), h = Math.max(1, Math.round(canvas.clientHeight * k));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    worlds(); eyeMatrix();
    const m = lit.main, sun = mul(lens(125, 1, 0.15, 12), lookAt(m.at, m.look || [m.at[0], 0, m.at[2] - 0.01], [0, 0, -1]));
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, SIDE, SIDE); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(shade.p); gl.uniformMatrix4fv(shade.at.uSun, false, sun);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    for (const it of list) if (it.on && it.mesh && !it.src.blend && !it.src.noShadow) {
      gl.uniformMatrix4fv(shade.at.uM, false, it.world); gl.bindVertexArray(it.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, it.mesh.count);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
    gl.clearColor(0.02, 0.02, 0.03, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(draw.p);
    const u = draw.at, pts = lit.points.filter((p) => p && p.on !== false).slice(0, LIGHTS_MAX);
    gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniformMatrix4fv(u.uSun, false, sun);
    gl.uniform3fv(u.uEye, cam.eye); gl.uniform3fv(u.uSky, lit.sky); gl.uniform3fv(u.uGround, lit.ground);
    gl.uniform3fv(u.uRoom, room ? [room[0] / 2, room[1], room[2] / 2] : [0, 0, 0]);
    gl.uniform3fv(u.uSunP, m.at); gl.uniform3fv(u.uSunC, m.color); gl.uniform1f(u.uWarm, Math.min(1, m.color[0]));
    gl.uniform1i(u.uLN, pts.length);
    if (pts.length) { gl.uniform4fv(u.uLP, pts.flatMap((p) => [...p.at, p.reach || 4])); gl.uniform3fv(u.uLC, pts.flatMap((p) => p.color)); }
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D_ARRAY, stack); gl.uniform1i(u.uTiles, 2);     // its own place even when empty: two kinds may not share one
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, map); gl.uniform1i(u.uShade, 1);
    // Nothing in the pictures' place to begin with. In a scene with no picture the shadow's own was still there from when it was made,
    // which is the wrong kind for it, and the browser then refused to draw anything at all.
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null); gl.uniform1i(u.uTex, 0);
    const pass = (late) => {
      gl.uniform1f(u.uBlend, late ? 1 : 0);
      for (const it of list) {
        if (!it.on || !!it.src.blend !== late) continue;
        gl.uniformMatrix4fv(u.uM, false, it.world); gl.uniform1f(u.uGlow, it.lamp);
        if (it.mesh) { gl.uniform1f(u.uUse, 0); gl.bindVertexArray(it.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, it.mesh.count); }
        for (const q of it.pics) {
          gl.uniform1f(u.uUse, 1); gl.uniform2f(u.uSize, q.src.w, q.src.h); gl.bindTexture(gl.TEXTURE_2D, q.tex);
          gl.uniform1f(u.uGlow, (q.src.glow ?? 1) * it.lamp);
          gl.bindVertexArray(q.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, q.mesh.count);
        }
      }
    };
    pass(false);
    if (ink) {
      gl.useProgram(ink.p); gl.uniformMatrix4fv(ink.at.uVP, false, vp); gl.uniform3fv(ink.at.uEye, cam.eye);
      gl.uniform1f(ink.at.uFat, INK * Math.tan((fovFor(cam, canvas.clientWidth / Math.max(1, canvas.clientHeight)) * RAD) / 2));
      for (const it of list) if (it.on && it.mesh && !it.src.blend) { gl.uniformMatrix4fv(ink.at.uM, false, it.world); gl.bindVertexArray(it.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, it.mesh.count); }
      gl.useProgram(draw.p);
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.depthMask(false);
    pass(true);
    gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
    return true;
  }
  /** Where a point of the room is on the canvas, in CSS px: [x, y, how far], or null when it is behind the eye. */
  function spotOf(p) {
    eyeMatrix();
    const c = apply(vp, p);
    if (c[3] <= 0.05) return null;
    return [(c[0] / c[3] * 0.5 + 0.5) * canvas.clientWidth, (0.5 - c[1] / c[3] * 0.5) * canvas.clientHeight, c[3]];
  }
  /** The box around a named thing (and what is on it) as it is drawn, cut to the canvas. */
  function rectOf(name) {
    if (name && typeof name === 'object') {              // a plain box in the room: { at: its middle, size: [w, h, d] }
      const s = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => spotOf(name.at.map((v, i) => v + ((c >> i) & 1 ? 0.5 : -0.5) * name.size[i])));
      if (s.includes(null)) return null;
      const xs = s.map((q) => q[0]), ys = s.map((q) => q[1]);
      return cut(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), Math.min(...s.map((q) => q[2])));
    }
    const top = byName.get(name);
    if (!top) return null;
    worlds(); eyeMatrix();
    if (!top.on) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, far = Infinity;
    for (const it of list) {
      if (!it.on || it.src.blend || it.src.noRect) continue;
      let up = it; while (up && up !== top) up = up.parent;
      if (!up) continue;
      for (const m of [it.mesh, ...it.pics.map((q) => q.mesh)]) if (m) for (let c = 0; c < 8; c++) {
        const w = apply(it.world, [c & 1 ? m.hi[0] : m.lo[0], c & 2 ? m.hi[1] : m.lo[1], c & 4 ? m.hi[2] : m.lo[2]]), q = apply(vp, w);
        if (q[3] <= 0.05) return null;             // part of it is behind the eye: it is not something to press from here
        const x = (q[0] / q[3] * 0.5 + 0.5) * canvas.clientWidth, y = (0.5 - q[1] / q[3] * 0.5) * canvas.clientHeight;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); far = Math.min(far, q[3]);
      }
    }
    return cut(x0, y0, x1, y1, far);
  }
  function cut(a, b, c, d, far) {
    const x0 = Math.max(0, a), y0 = Math.max(0, b), x1 = Math.min(canvas.clientWidth, c), y1 = Math.min(canvas.clientHeight, d);
    return x1 - x0 < 4 || y1 - y0 < 4 ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0, far };   // under 4 px it is out of sight
  }
  const lost = (e) => { e.preventDefault(); };                 // ask for it back
  const back = () => { if (!dead) { build(); onLost?.(); } };   // the computer took the drawing away and gave it back
  canvas.addEventListener('webglcontextlost', lost); canvas.addEventListener('webglcontextrestored', back);

  if (root) { add(root, null); build(); }
  return {
    camera(c) { cam = { ...cam, ...c }; },
    eye: () => ({ ...cam }),
    light(l) { lit = { ...lit, ...l, main: { ...lit.main, ...l.main } }; },
    lit: () => lit,
    has: (name) => byName.has(name),
    node: (name) => byName.get(name)?.state || null,
    names: () => [...byName.keys()],
    tiles: () => [...layers.keys()],
    repaint(name) { const it = byName.get(name); if (it) for (const q of it.pics) paintPicture(q); },
    ready: () => ready,
    /** Other things in the same picture (somebody is building a room): the drawing program is kept, so it is quick. */
    replace(next, size = room) { if (dead) return; empty(); room = size; add(next, null); if (!gl.isContextLost()) fill(); },
    /** A named part's shapes in another pose (model_import.js partsOf): as many points as before, and the same pictures. False when it could not. */
    reshape,
    render, spotOf, rectOf,
    counts: () => ({ nodes: list.length, triangles: list.reduce((t, it) => t + (it.mesh ? it.mesh.count / 3 : 0), 0) }),
    destroy() {
      if (gone) return;
      dead = gone = true;
      clearTimeout(wait);
      canvas.removeEventListener('webglcontextlost', lost); canvas.removeEventListener('webglcontextrestored', back);
      empty();
      gl.deleteTexture(map); gl.deleteFramebuffer(fbo); gl.deleteProgram(draw.p); gl.deleteProgram(shade.p); if (ink) gl.deleteProgram(ink.p);
      gl.getExtension('WEBGL_lose_context')?.loseContext();     // browsers keep only about 16 of these: give it back now
    },
  };
}
