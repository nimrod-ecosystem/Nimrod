// materials.js - WHAT A THING IS MADE OF: "this is wood", "this is metal", "this is gravel" (row 2.834, 2026-12-26).
//
// Mike, 2026-12-26: "take any models and say, okay, this is wood, this is metal, this is gravel", seamless, with the pattern
// apart from the shine so it works alone with a color, and "different levels of detail".
//
// Checked first (register.py --find material / texture / finish): scene3d.js MATERIALS has 45 for 3D only, each a pattern worked
// out by its shader; room_parts.js has ten flat wall and floor finishes. This is the same list, made longer: `material(name)`
// answers for scene3d's names too. What is new is a PATTERN AS A PICTURE, which a flat drawing and a 3D thing can both wear.
//
//   dress(el, 'oak')                                  an element wears it (a CSS background)
//   part(box(1, 1, 1), await material3d('oak'))       a 3D part wears it (scene3d.js, props3d.js: `material` takes this too)
//   materialPaint('oak', uid)                         a shape in an SVG drawing wears it: { defs, fill, filter }
//   ... , { level: 'flat' | 'drawn' | 'real', color: '#a83a26', two, bumps: false }
//
// A MATERIAL IS DATA:
//   color, two     the main color, and the one the pattern is drawn in. A theme or a person may change either.
//   shine, metal   0 to 1, and 0 or 1
//   size           how many metres of a real surface one tile covers
//   draw(u, v)     the drawn level: [pattern, height, shine] at a place on the tile, 0 to 1 each. Seamless: u and v go round.
//   family         wood, stone, cloth ...: which others it goes with (FAMILIES). It is worked out, and not written on a row
//   clear, glow    how much is seen through it, and whether it gives light: 0 to 1
//   crafted        what it is made from in a world of craft supplies: wood is cardboard, metal is foil (the crafted level)
//   physics        where it behaves unlike the rest of its family (physics_materials.js): bread is lighter than fruit
//   photo          the realistic level: a picture in design-assets/materials/, or absent (the drawn one is shown).
//                  web/tools/make_material_photo.py makes one from a library's zip or Blender's bake
//
// A TILE is three gray pictures in one: red says how much of the second color, green how high the surface stands, blue how
// shiny it is there (half is as the material says). A PHOTO FILE is those three side by side in gray, in that order, so that
// what a program such as Blender bakes out (color, height, roughness turned over) can be put in one without changing this file.
// A tile may also have `own`, a second picture: the material in its own full colors, shown until somebody picks a color for it.
//
// JOINED WITH SMUDGE'S LIST (2026-12-26, for doors, windows, and roadsides): its `wood` is `oak` here and its `metal` is `steel`, and
// both names work. `materialPaint` and `materialPbr` are called as they were there, so its drawings need only a new import.
//
// HOW IT BEHAVES (bouncy, slippery, heavy, loud) is apart from how it looks: physics_materials.js, by the same names.
//
// PEOPLE'S OWN: material_import.js reads them from the usual files, and `addMaterial` puts them on the list.

import { MATERIALS } from './scene3d.js';

/** Dots across a tile. Drawn ones are bold shapes, and 256 takes 0.01 to 0.13 s
 *  on a desktop (measured 2026-12-26; a Pi is not measured yet); a photo has finer things in it. */
export const DRAWN_SIZE = 256;
export const PHOTO_SIZE = 512;
export const LEVELS = Object.freeze({ flat: 'Flat', drawn: 'Drawn', crafted: 'Crafted', real: 'Realistic' });
/** Most of the site is drawings, and a photo beside a drawing looks wrong, so drawn is what you get when nobody says. */
export const DEFAULT_LEVEL = 'drawn';
const PHOTOS = new URL('./design-assets/materials/', import.meta.url);

// ---- noise that goes round: the left edge meets the right, the top meets the bottom --------------------------------------
function hash(x, y, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const wrap = (i, n) => ((i % n) + n) % n;
const clamp = (x) => Math.min(1, Math.max(0, x));
const mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Soft noise, `nu` by `nv` lumps to a tile (whole numbers, or it would not meet itself). */
function noise(u, v, nu, nv, seed) {
  const x = u * nu, y = v * nv, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
  const s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), at = (p, q) => hash(wrap(p, nu), wrap(q, nv), seed);
  return mix(mix(at(i, j), at(i + 1, j), s), mix(at(i, j + 1), at(i + 1, j + 1), s), t);
}
const cloud = (u, v, n, seed) => noise(u, v, n, n, seed) * 0.6 + noise(u, v, n * 2, n * 2, seed + 1) * 0.3 + noise(u, v, n * 4, n * 4, seed + 2) * 0.1;
/** Pebbles, `n` by `n` to a tile: [how high this place is on one (0 between them), a number of its own for that pebble]. */
function pebble(u, v, n, seed) {
  const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y);
  let up = 0, id = 0;
  for (let q = j - 1; q <= j + 1; q++) for (let p = i - 1; p <= i + 1; p++) {
    const a = wrap(p, n), b = wrap(q, n), turn = 3.14 * hash(a, b, seed + 2);
    const dx = x - (p + 0.25 + 0.5 * hash(a, b, seed)), dy = y - (q + 0.25 + 0.5 * hash(a, b, seed + 1));
    const e = dx * Math.cos(turn) + dy * Math.sin(turn), f = dy * Math.cos(turn) - dx * Math.sin(turn), r = 0.36 + 0.2 * hash(a, b, seed + 3);
    const h = 1 - Math.pow(Math.abs(e) / r, 2.4) - Math.pow(Math.abs(f) / (r * 0.78), 2.4);        // rounder than a box, flatter than a ball
    if (h > up) { up = h; id = hash(a, b, seed + 3); }
  }
  return [Math.sqrt(up), id];
}
/** Locks of hair hanging down, each row lying over the one below: [root 0 to tip 1, side to side -1 to 1, a number of its own]. */
function lock(u, v, nu, nv, seed) {
  const x = u * nu, y = v * nv, i = Math.floor(x), j = Math.floor(y);
  for (let q = j - 2; q <= j; q++) for (let p = i - 1; p <= i + 1; p++) {        // the highest row is on top, so it is asked first
    const a = wrap(p, nu), b = wrap(q, nv), one = hash(a, b, seed), two = hash(a, b, seed + 1);
    const t = (y - q - 0.5 * one) / (1.7 + 0.5 * two);
    if (t < 0 || t > 1) continue;
    const middle = p + 0.5 + (b % 2) * 0.5 + (two - 0.5) * 0.5 + (one - 0.5) * 1.1 * t * t, w = 0.85 * Math.sqrt(1 - t) * (0.6 + 0.4 * (1 - t));
    if (Math.abs(x - middle) < w) return [t, (x - middle) / w, one];
  }
  return [0, 0, 0.5];
}
/** Which of `n` by `n` scattered points is nearest: [how far, how much further the next one is, across, down, a number of its own]. */
function nearest(u, v, n, seed, loose = 0.8) {
  const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y);
  let best = [9, 0, 0, 0, 0], next = 9;
  for (let q = j - 1; q <= j + 1; q++) for (let p = i - 1; p <= i + 1; p++) {
    const a = wrap(p, n), b = wrap(q, n), dx = x - p - 0.5 - loose * (hash(a, b, seed) - 0.5), dy = y - q - 0.5 - loose * (hash(a, b, seed + 1) - 0.5), d = Math.hypot(dx, dy);
    if (d < best[0]) { next = best[0]; best = [d, 0, dx, dy, hash(a, b, seed + 2)]; } else next = Math.min(next, d);
  }
  best[1] = next - best[0];
  return best;
}
/** Rounded pieces in rows, each lying over the row below as on a roof, `nv` even: [top 0 to tip 1, side to side -1 to 1, middle 0 to edge 1, a number of its own]. */
function lapped(u, v, nu, nv, seed) {
  const x = u * nu, y = v * nv, j = Math.floor(y);
  for (const q of [j - 1, j]) {                                                   // the row above is on top, so it is asked first
    const b = wrap(q, nv), shift = (b % 2) * 0.5, p = Math.floor(x - shift), across = 2 * (x - shift - p) - 1;
    const t = (y - q) / 1.5, edge = Math.hypot(across, Math.max(0, 3 * t - 2));   // straight sides for two thirds, then half a circle
    if (edge <= 1 || q === j) return [t, across, Math.min(1, edge), hash(wrap(p, nu), b, seed)];
  }
}
/** The short hairs in paper and felt, lying every way. */
const fibers = (u, v, seed) => Math.max(noise(u, v, 14, 90, seed), noise(u, v, 90, 14, seed + 1), noise((u + v) % 1, wrap(u - v, 1), 12, 60, seed + 2));

// ---- the first six: one of each kind Mike named. Each asks something different of the format. ---------------------------
// Then the craft box (Mike, 2026-12-26: "things look like they're made out of cardboard and construction paper, and buttons and
// foil"). The village already had paper and felt (village_kit.js), as colors with a grain laid over the whole picture, not as
// something a thing can be made of. Each of the first six names the one that stands for it, so a whole room can be crafted.
export const BUILDING = {
  matte: { label: 'Matte paint', kind: 'matte', color: '#c9bca0', two: '#b3a588', shine: 0.05, metal: 0, size: 0.6, photo: 'matte.webp', crafted: 'paper',
    draw: (u, v) => [0.7 * step(0.35, 0.7, cloud(u, v, 4, 11)), 0.15 * cloud(u, v, 14, 14), 0.5] },
  oak: { label: 'Oak', kind: 'wood', color: '#a9743f', two: '#6b4220', shine: 0.35, metal: 0, size: 0.5, photo: 'oak.webp', crafted: 'cardboard',
    draw: (u, v) => {
      const y = v * 7 + 1.6 * noise(u, v, 2, 3, 21) + 0.3 * noise(u, v, 5, 9, 22), f = y - Math.floor(y);
      const line = Math.max(1 - step(0, 0.16, f), step(0.55, 1, f) * 0.8), fleck = step(0.66, 0.8, noise(u, v, 5, 70, 23));
      const d = clamp(0.8 * line + 0.35 * fleck);
      return [d, 0.5 - 0.4 * d, 0.55 - 0.15 * d];
    } },
  steel: { label: 'Brushed steel', kind: 'metal', color: '#bcc3ca', two: '#868e97', shine: 0.8, metal: 1, size: 0.4, photo: 'steel.webp', crafted: 'foil',
    draw: (u, v) => {
      const a = noise(u, v, 3, 128, 31), b = noise(u, v, 2, 47, 32);
      return [0.55 * a + 0.4 * b, 0.12 * a, 0.35 + 0.25 * b];
    } },
  gravel: { label: 'Gravel', kind: 'stone', color: '#a39d92', two: '#5a554d', shine: 0.08, metal: 0, size: 0.6, photo: 'gravel.webp', crafted: 'buttons',
    draw: (u, v) => {                                                              // big pebbles, small ones between them, and the dark under both
      const a = pebble(u, v, 9, 41), b = pebble(u, v, 19, 45), top = a[0] > 0 ? a : b;
      return [top[0] > 0 ? clamp(0.55 * top[1] + 0.4 * (1 - top[0]) + (top === b ? 0.15 : 0)) : 1, top[0] * (top === b ? 0.55 : 0.9), 0.5];
    } },
  carpet: { label: 'Carpet', kind: 'cloth', color: '#7f8f6a', two: '#4f5d40', shine: 0.02, metal: 0, size: 0.25, photo: 'carpet.webp', crafted: 'felt',
    draw: (u, v) => {
      const row = Math.floor(v * 20), x = u * 20 + (row % 2) * 0.5, col = wrap(Math.floor(x), 20);
      const a = x - Math.floor(x) - 0.5, b = v * 20 - row - 0.5, up = clamp(1 - 3.4 * (a * a + b * b * 1.3));
      return [clamp(0.95 - 0.85 * up + 0.25 * (hash(col, row, 51) - 0.5)), 0.7 * up, 0.5];
    } },
  fur: { label: 'Fur', kind: 'fur', color: '#c9853f', two: '#7d4a1d', shine: 0.05, metal: 0, size: 0.35, photo: 'fur.webp', crafted: 'yarn',
    draw: (u, v) => {
      const [along, across, id] = lock(u, v, 20, 9, 61), hair = noise(u, v, 110, 9, 65);
      return [clamp(0.95 - 0.95 * along + 0.35 * across * across + 0.25 * (id - 0.5) + 0.3 * (hair - 0.5)),
        clamp(0.75 * along + 0.25 * (1 - across * across) - 0.2 + 0.2 * hair), 0.5];
    } },
  cardboard: { label: 'Cardboard', kind: 'craft', color: '#c79a66', two: '#94683c', shine: 0.04, metal: 0, size: 0.3,
    draw: (u, v) => {                                                              // the ribs inside show through as soft lines
      const rib = 0.5 + 0.5 * Math.cos(2 * Math.PI * 18 * u), fleck = step(0.8, 0.92, noise(u, v, 26, 90, 71));
      return [clamp(0.12 + 0.3 * (1 - rib) + 0.25 * cloud(u, v, 5, 72) + 0.45 * fleck), 0.3 * rib + 0.1 * noise(u, v, 60, 60, 73), 0.5];
    } },
  paper: { label: 'Construction paper', kind: 'craft', color: '#d9623f', two: '#a8432a', shine: 0.02, metal: 0, size: 0.25,
    draw: (u, v) => { const f = fibers(u, v, 81), g = noise(u, v, 110, 110, 85); return [clamp(0.3 * step(0.8, 1, f) + 0.35 * g + 0.2 * cloud(u, v, 5, 86) + 0.5 * step(0.93, 1, g)), 0.06 * f + 0.1 * g, 0.5]; } },
  felt: { label: 'Felt', kind: 'craft', color: '#4f8a6a', two: '#33604a', shine: 0, metal: 0, size: 0.2,
    draw: (u, v) => { const f = fibers(u, v, 91), g = noise(u, v, 48, 48, 95); return [clamp(0.85 - 0.9 * f + 0.5 * g), 0.4 * f + 0.25 * g, 0.5]; } },
  foil: { label: 'Foil', kind: 'craft', color: '#d5dadf', two: '#8b939c', shine: 0.9, metal: 1, size: 0.3,
    draw: (u, v) => {                                                              // pressed flat after being crumpled: small sides, each leaning its own way
      const [, gap, dx, dy, id] = nearest(u, v, 9, 101), lean = 6.283 * id, big = nearest(u, v, 4, 105), other = 6.283 * big[4];
      const h = 0.5 + 0.35 * (dx * Math.cos(lean) + dy * Math.sin(lean)) + 0.3 * (big[2] * Math.cos(other) + big[3] * Math.sin(other)), fold = 1 - step(0, 0.09, gap);
      return [clamp(0.15 + 0.55 * id * (1 - fold) + 0.3 * (1 - h)), clamp(h + 0.12 * fold), 0.5];
    } },
  buttons: { label: 'Buttons', kind: 'craft', color: '#e2a63a', two: '#6e4a1c', shine: 0.45, metal: 0, size: 0.35,
    draw: (u, v) => {                                                              // a rim, a dish, and four holes; each turned its own way
      const [d, , dx, dy, id] = nearest(u, v, 6, 111, 0.22), r = 0.38 + 0.05 * id, t = d / r;
      if (t >= 1) return [clamp(0.85 + 0.15 * step(1.25, 1, t)), 0, 0.1];
      const c = Math.cos(6 * id), s = Math.sin(6 * id), a = Math.abs(dx * c - dy * s) / r - 0.2, b = Math.abs(dx * s + dy * c) / r - 0.2, hole = step(0.13, 0.09, Math.hypot(a, b));
      const rim = step(0.66, 0.76, t) * step(1, 0.92, t);
      return [clamp(0.55 * id * id + 0.12 * step(0.76, 0.66, t) + hole), (0.55 + 0.35 * rim) * (1 - 0.8 * hole) * step(1, 0.93, t), 0.5];
    } },
  fabric: { label: 'Fabric', kind: 'cloth', color: '#5a7fbf', two: '#46639a', shine: 0.05, metal: 0, size: 0.12, crafted: 'felt',
    draw: (u, v) => {                                                              // Smudge's weave: threads across are lighter, threads down darker, over and under by turns
      const x = u * 24, y = v * 24, over = (Math.floor(x) + Math.floor(y)) % 2, a = 2 * (x - Math.floor(x)) - 1, b = 2 * (y - Math.floor(y)) - 1;
      const up = Math.sqrt(1 - 0.85 * (over ? b * b : a * a)) * (1 - 0.35 * (over ? a * a : b * b));
      return [clamp((over ? 0.95 : 1.35) - 0.95 * up + 0.12 * noise(u, v, 60, 60, 121)), 0.6 * up, 0.5];
    } },
  yarn: { label: 'Knitted yarn', kind: 'craft', color: '#c65a6b', two: '#7f3241', shine: 0, metal: 0, size: 0.25,
    draw: (u, v) => {                                                              // each stitch is a V: two fat strands leaning in
      const x = u * 14, side = x - Math.floor(x) - 0.5, y = v * 18 + 1.5 * Math.abs(side), row = y - Math.floor(y), across = Math.abs(side) * 2;
      const up = clamp(Math.sqrt(Math.max(0, 1 - (2 * row - 1) ** 2)) * Math.sqrt(Math.max(0, 1 - (2 * across - 1) ** 4)));
      const ply = 0.5 + 0.5 * Math.sin(2 * Math.PI * (2 * row + 1.5 * across));
      return [clamp(0.95 - 0.8 * up + 0.22 * ply * up), 0.85 * up + 0.1 * ply * up, 0.5];
    } },
  // Animals and food (2026-12-29, for the brick models: a duck, a fish, a market stall). `physics` is where one differs from its family.
  feathers: { label: 'Feathers', kind: 'animal', color: '#f1ede2', two: '#a59c88', shine: 0.12, metal: 0, size: 0.3, crafted: 'paper',
    draw: (u, v) => {                                                              // a quill down the middle, and barbs slanting off it
      const [t, across, edge, id] = lapped(u, v, 7, 6, 131), side = Math.abs(across), quill = step(0.1, 0.04, side), barb = 0.5 + 0.5 * Math.sin(2 * Math.PI * (9 * t - 2.2 * side));
      return [clamp(0.5 * step(0.55, 0.15, t) + 0.5 * step(0.82, 1, edge) + 0.22 * barb * (1 - quill) + 0.2 * (id - 0.5)), clamp(0.55 * t * (1 - 0.6 * side * side) + 0.08 * barb + 0.15 * quill), 0.5];
    } },
  scales: { label: 'Fish scales', kind: 'animal', color: '#8fb3b8', two: '#3f6670', shine: 0.75, metal: 0, size: 0.15, crafted: 'buttons',
    draw: (u, v) => {
      const [t, across, edge, id] = lapped(u, v, 10, 10, 141);
      return [clamp(0.6 * step(0.7, 0.2, t) + 0.6 * step(0.8, 1, edge) + 0.35 * (id - 0.4)), clamp(0.8 * t * (1 - 0.5 * across * across)), 0.35 + 0.25 * (1 - edge)];
    } },
  wool: { label: 'Wool', kind: 'animal', color: '#efe7d6', two: '#a99a80', shine: 0.02, metal: 0, size: 0.3, crafted: 'yarn', physics: { density: 100 },
    draw: (u, v) => {                                                              // a fleece: every lock wound in a curl
      const [d, gap, dx, dy, id] = nearest(u, v, 9, 151), curl = 0.5 + 0.5 * Math.sin(Math.atan2(dy, dx) * (id > 0.5 ? 1 : -1) + 15 * d + 6.283 * id), up = step(0, 0.35, gap);
      return [clamp(0.8 - 0.55 * up - 0.3 * curl * up + 0.2 * (id - 0.5) + 0.15 * noise(u, v, 60, 60, 154)), clamp((0.35 + 0.35 * curl) * up + 0.2 * (1 - d)), 0.5];
    } },
  shell: { label: 'Shell', kind: 'animal', color: '#ecd6bd', two: '#b07f5f', shine: 0.5, metal: 0, size: 0.2, crafted: 'paper', physics: { density: 2700, sound: 'clink', dropped: 'breaks' },
    draw: (u, v) => {                                                              // ribs one way, and a band for each year's growth the other
      const rib = 0.5 + 0.5 * Math.cos(2 * Math.PI * 12 * u), y = v * 6 + 0.8 * noise(u, v, 3, 3, 161) + 0.12 * rib, f = y - Math.floor(y), band = step(0.5, 0.95, f) * step(1, 0.95, f);
      return [clamp(0.6 * band + 0.3 * (1 - rib) + 0.2 * (cloud(u, v, 4, 162) - 0.5)), clamp(0.6 * rib + 0.2 * f), 0.5];
    } },
  straw: { label: 'Straw', kind: 'plant', color: '#d9b65c', two: '#8a6726', shine: 0.15, metal: 0, size: 0.3, crafted: 'paper', physics: { density: 100, wet: 'soaks' },
    draw: (u, v) => {                                                              // stalks down a thatched roof: some lie on top, and it is dark between
      const x = u * 40 + 1.4 * noise(u, v, 6, 3, 171), i = Math.floor(x), a = 2 * (x - i) - 1, round = Math.sqrt(1 - a * a), id = hash(wrap(i, 40), 0, 172), cut = noise(u, v, 40, 5, 173);
      return [clamp(0.95 - 0.7 * round + 0.35 * (id - 0.5) + 0.4 * step(0.6, 0.85, cut)), clamp(round * (0.45 + 0.35 * id) + 0.15 * cut), 0.5];
    } },
  fruit: { label: 'Fruit', kind: 'food', color: '#c8402f', two: '#e2a04a', shine: 0.6, metal: 0, size: 0.15, crafted: 'felt',
    draw: (u, v) => {                                                              // a skin with streaks of the other color, and freckles
      const [d, , , , id] = nearest(u, v, 14, 181), freckle = step(0.13, 0.06, d) * step(0.3, 0.5, id);
      return [clamp(0.25 * noise(u, v, 26, 3, 184) + 0.45 * step(0.45, 0.8, noise(u, v, 3, 2, 185)) + 0.6 * freckle), 0.12 * cloud(u, v, 5, 188) + 0.05 * freckle, 0.5 - 0.1 * freckle];
    } },
  bread: { label: 'Bread', kind: 'food', color: '#c98a45', two: '#f0d9ac', shine: 0.12, metal: 0, size: 0.25, crafted: 'cardboard', physics: { density: 250, restitution: 0.1, loudness: 0.1, dropped: 'rests', wet: 'soaks' },
    draw: (u, v) => {                                                              // a crust: baked darker and lighter, with small holes, and floured in places
      const [d, , , , id] = nearest(u, v, 13, 191), hole = step(0.3, 0.12, d) * step(0.45, 0.7, id), baked = cloud(u, v, 3, 194), flour = step(0.55, 0.85, noise(u, v, 64, 64, 197)) * step(0.4, 0.7, noise(u, v, 4, 4, 198));
      return [clamp(0.55 * step(0.3, 0.75, baked) + 0.25 * hole + 0.5 * flour), clamp(0.5 + 0.3 * cloud(u, v, 7, 199) - 0.4 * hole), 0.5 - 0.15 * flour];
    } },
};

// People's own, for as long as the page is open: { name, label, color, two, shine, metal, size, tile }.
const MINE = new Map();
/** One more material on the list, from material_import.js. Its name may not be one the site uses. */
export function addMaterial(m) {
  if ([BUILDING, SIMPLE, MATERIALS, SAME_AS].some((list) => Object.hasOwn(list, m.name))) throw new Error(`materials: ${m.name} is already the name of one here`);
  MINE.set(m.name, m);
  return m.name;
}
/** Does a line show where a tile repeats? The join is much rougher than the roughest line inside it. PURE. */
export function seamShows({ n, data, own }) {
  const d = own || data, apart = (a, b, along, over) => { let t = 0; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) t += Math.abs(d[(a * over + i * along) * 4 + k] - d[(b * over + i * along) * 4 + k]); return t; };
  return [[1, n], [n, 1]].some(([along, over]) => {
    let most = 0;
    for (let i = 1; i < n; i++) most = Math.max(most, apart(i - 1, i, along, over));
    return apart(n - 1, 0, along, over) > most * 1.25 + n;        // a quarter more, and a step of a third per dot: under that nobody sees it
  });
}

// ---- joined with Smudge's list (Claude Design, 2026-12-26: "what a thing is made of, for anything drawn") -------------------
/** Ones with no pattern: a color, how it shines, and in a drawing the paint below. `clear`: how much is seen through it, 0 to 1. */
export const SIMPLE = {
  painted: { label: 'Painted', kind: 'smooth', color: '#f7f2e8', shine: 0.45, metal: 0 },
  plastic: { label: 'Plastic', kind: 'smooth', color: '#e0587a', shine: 0.6, metal: 0 },
  rubber: { label: 'Rubber', kind: 'smooth', color: '#3b3d42', shine: 0.15, metal: 0 },
  ice: { label: 'Ice', kind: 'smooth', color: '#d8eef6', two: '#abcad9', shine: 0.85, metal: 0, clear: 0.5 },
  neon: { label: 'Neon tube', kind: 'smooth', color: '#ff2e88', shine: 0, metal: 0, glow: 1 },
  bone: { label: 'Bone', kind: 'smooth', color: '#ebe2cb', two: '#c2b492', shine: 0.3, metal: 0 },       // horns, antlers, beaks, and claws too
  skin: { label: 'Skin', kind: 'smooth', color: '#dba08e', two: '#b87866', shine: 0.2, metal: 0 },       // an animal with nothing over it: a pig, a frog, an elephant
  // What is outdoors: a color each for now, so that a thing can say it is grass and be found by it (FAMILIES, below). No patterns yet.
  earth: { label: 'Earth', kind: 'ground', color: '#7a5a3c', two: '#56402b', shine: 0.03, metal: 0 },
  sand: { label: 'Sand', kind: 'ground', color: '#dcc48e', two: '#bda36c', shine: 0.05, metal: 0 },
  grass: { label: 'Grass', kind: 'ground', color: '#5f9a48', two: '#43752f', shine: 0.08, metal: 0 },
  snow: { label: 'Snow', kind: 'ground', color: '#f3f7fa', two: '#d3e0ea', shine: 0.2, metal: 0 },
  water: { label: 'Water', kind: 'ground', color: '#4f93b8', two: '#34708f', shine: 0.95, metal: 0, clear: 0.6 },
};
/** Other names for ones that were here already: Smudge's drawings say the first two, and the rest are families (below), so that every family's name is a material's too. */
const SAME_AS = Object.freeze({ wood: 'oak', metal: 'steel', cloth: 'fabric', leaves: 'leaf', plain: 'painted', light: 'lamplight', food: 'fruit' });

// ---- families: "all the wood", "all the grass" (rows 2.834 and 2.895) -------------------------------------------------------
// Mike, 2026-12-29: "anything you tag, you're going to search by that and replace ... I want to make all the grass ones snow". Oak, pine, and
// walnut are each a material and all of them wood. material(name).family is that one word. The same word says how it behaves
// (physics_materials.js), which is why gravel is not in with stone: it is loose. A new material goes in a list here, and a test asks.
export const FAMILIES = Object.freeze({
  wood: ['oak', 'walnut', 'pine', 'floorboards', 'panelling'],
  stone: ['stone', 'rock', 'marble', 'brick', 'plaster', 'clay'],
  gravel: ['gravel'],
  metal: ['steel', 'brass', 'copper', 'iron', 'silver', 'foil'],
  glass: ['glass', 'mirror', 'neon'],
  cloth: ['fabric', 'carpet', 'fur', 'felt', 'yarn', 'wool', 'redcloth', 'bluecloth', 'greencloth', 'linen', 'leather'],
  paper: ['paper', 'cardboard', 'greenwall', 'bluewall'],
  plastic: ['plastic', 'buttons'],
  rubber: ['rubber'],
  earth: ['earth'],
  sand: ['sand'],
  grass: ['grass'],
  leaves: ['leaf', 'straw'],
  feathers: ['feathers'],
  scales: ['scales'],
  skin: ['skin'],
  bone: ['bone', 'shell'],
  food: ['fruit', 'bread'],
  snow: ['snow'],
  ice: ['ice'],
  water: ['water'],
  light: ['flame', 'ember', 'lamplight', 'moonlight'],
  plain: ['painted', 'matte', 'black', 'soot', 'cream', 'white', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'],      // only a color: nothing says what is under it
});
const FAMILY = new Map(Object.entries(FAMILIES).flatMap(([f, looks]) => looks.map((l) => [l, f])));
// A brought-in material's own name often says what it is: "Wood_Floor_051", "Rusty Metal". The first that fits, whole words only.
const FAMILY_WORDS = [
  ['rubber', /\b(rubber|tires?|tyres?)\b/], ['ice', /\b(ice|icy)\b/], ['snow', /\bsnow\w*/], ['water', /\bwater\b/], ['grass', /\b(grass|lawn|moss)\b/], ['leaves', /\b(leaf|leaves|hedge|ivy)\b/],
  ['gravel', /\b(gravel|pebbles?)\b/], ['sand', /\bsand\b/], ['earth', /\b(earth|dirt|soil|mud|ground)\b/], ['glass', /\bglass\b/],
  ['cloth', /\b(cloth|fabric|carpets?|rug|fur|wool|cotton|leather|felt)\b/], ['paper', /\b(paper|cardboard)\b/], ['plastic', /\bplastic\b/],
  ['wood', /\b(wood|wooden|planks?|oak|pine|walnut|bark|parquet)\b/], ['metal', /\b(metal|steel|iron|brass|copper|aluminum|aluminium|gold|silver)\b/],
  ['stone', /\b(stones?|rocks?|bricks?|concrete|marble|granite|tiles?|asphalt|plaster|terracotta)\b/],
  ['feathers', /\b(feathers?|plumage)\b/], ['scales', /\b(fish|reptile|snake|dragon|lizard) (scales?|skin)\b/], ['skin', /\bskin\b/], ['bone', /\b(bones?|horns?|antlers?|ivory|seashells?|shells?)\b/],
  ['leaves', /\b(straw|hay|thatch\w*)\b/], ['food', /\b(food|fruits?|bread|apples?|oranges|lemons?|bananas?|vegetables?|cheese)\b/],
];
function familyFor(name, m) {
  const words = String(m.label || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-.\d]+/g, ' ').toLowerCase();
  return FAMILY.get(name) || FAMILY_WORDS.find(([, is]) => is.test(words))?.[0] || (m.metal ? 'metal' : 'plain');
}
const nameOf = (name) => (Object.hasOwn(SAME_AS, name) ? SAME_AS[name] : name);

/** The material by name, `two` made to go with a changed color. Null when there is none of that name. */
export function material(name, { color, two } = {}) {
  name = nameOf(name);
  const own = (o) => (Object.prototype.hasOwnProperty.call(o, name) ? o[name] : null), m = own(BUILDING) || own(SIMPLE) || own(MATERIALS) || MINE.get(name);
  if (!m) return null;
  return { ...m, name, label: m.label || name, family: m.family || familyFor(name, m), color: color || m.color, two: two || (color ? darker(color) : m.two || m.color) };
}
/**
 * A color turned to a hue, 0 to 360, as light or dark as it was: #rrggbb. White, black, and gray have none to turn, so the least there is of
 * it is 0.4, and it is kept between 0.25 and 0.72 light: outside those the hues look alike (judged by the numbers, not yet by eye). Pure.
 */
export function hued(color, hue) {
  const c = rgb(color).map((v) => v / 255), hi = Math.max(...c), lo = Math.min(...c), l = (hi + lo) / 2, s = hi === lo ? 0 : (hi - lo) / (1 - Math.abs(2 * l - 1));
  const light = Math.min(0.72, Math.max(0.25, l)), most = Math.max(0.4, Math.min(1, s)) * Math.min(light, 1 - light);
  return `#${[0, 8, 4].map((n) => { const k = (n + (((hue % 360) + 360) % 360) / 30) % 12; return Math.round((light - most * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0'); }).join('')}`;
}
export const materialNames = () => [...new Set([...Object.keys(BUILDING), ...Object.keys(SIMPLE), ...Object.keys(MATERIALS), ...MINE.keys()])];

const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const HEX = /^#[0-9a-f]{6}$/i;
/** The pattern's color when only the main one was chosen: the same, at 62% of its light, about what the six have between theirs. */
const darker = (c) => (HEX.test(c) ? `#${rgb(c).map((v) => Math.round(v * 0.62).toString(16).padStart(2, '0')).join('')}` : c);

/** A drawn tile's dots: { key, n, data } with red, green, blue as at the top of this file. PURE. */
export function drawnTile(name, n = DRAWN_SIZE) {
  const m = BUILDING[name], data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const [d, h, s] = m.draw(x / n, y / n), o = (y * n + x) * 4;
    data[o] = d * 255; data[o + 1] = h * 255; data[o + 2] = s * 255; data[o + 3] = 255;
  }
  return { key: `${name}/drawn/${n}`, n, data };
}
/** A photo file's dots (three gray squares side by side, `n` high) as a tile. PURE. */
export function tileFromStrip(key, n, strip) {
  const data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = (y * n + x) * 4;
    for (let k = 0; k < 3; k++) data[o + k] = strip[(y * n * 3 + x + k * n) * 4];
    data[o + 3] = 255;
  }
  return { key, n, data };
}
async function photoTile(name, src) {
  const img = new Image();
  img.src = new URL(src, PHOTOS).href;
  await img.decode();
  const n = img.naturalHeight, c = Object.assign(document.createElement('canvas'), { width: n * 3, height: n });
  if (img.naturalWidth !== n * 3) throw new Error(`materials: ${src} is not three squares side by side`);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  return tileFromStrip(`${name}/real/${n}`, n, g.getImageData(0, 0, n * 3, n).data);
}

const tiles = new Map(), drawn = new Map();
function drawnOnce(name) {
  if (!drawn.has(name)) drawn.set(name, drawnTile(name));
  return drawn.get(name);
}
/** What draws a material at a level: itself, or for crafted the one of the craft box that stands for it. */
const drawnBy = (name, level) => (level === 'crafted' && BUILDING[name]?.crafted) || name;
/** The level a material really has: a photo it does not have is its drawn one, and one of scene3d's own names is flat outside 3D. */
export function levelOf(name, level = DEFAULT_LEVEL) {
  name = nameOf(name);
  const m = BUILDING[name];
  if (level !== 'flat' && MINE.get(name)?.tile) return 'real';       // somebody's own has the one level it came with
  if (!m || level === 'flat') return 'flat';
  return (level === 'real' && m.photo) || (level === 'crafted' && m.crafted) ? level : 'drawn';
}
/** The tile of a material at a level, made or fetched once; null for flat. A photo that will not load is its drawn one. */
export function tileOf(name, level = DEFAULT_LEVEL) {
  name = nameOf(name);
  const l = levelOf(name, level);
  if (l === 'flat') return Promise.resolve(null);
  if (MINE.has(name)) return Promise.resolve(MINE.get(name).tile);
  if (l === 'crafted') return tileOf(drawnBy(name, l), 'drawn');
  const key = `${name}/${l}`;
  if (!tiles.has(key)) {
    tiles.set(key, l === 'drawn' ? Promise.resolve(drawnOnce(name))
      : photoTile(name, BUILDING[name].photo).catch((err) => { console.warn(err); tiles.delete(key); return tileOf(name, 'drawn'); }));
  }
  return tiles.get(key);
}

/** A tile in two colors (or, with no color, its own), as a flat picture's dots. `bumps`: lit from the top left, as drawn things here are. PURE. */
export function tint({ n, data, own }, color, two, bumps = true) {
  const a = color && rgb(color), b = color && rgb(two), out = new Uint8ClampedArray(n * n * 4);
  const up = (x, y) => data[(wrap(y, n) * n + wrap(x, n)) * 4 + 1] / 255;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = (y * n + x) * 4, t = data[o] / 255;
    const lit = bumps ? Math.min(1.35, Math.max(0.65, 1 + 0.6 * (up(x + 1, y + 1) - up(x - 1, y - 1)))) : 1;
    for (let k = 0; k < 3; k++) out[o + k] = (color ? mix(a[k], b[k], t) : own[o + k]) * lit;
    out[o + 3] = 255;
  }
  return out;
}

const pictures = new Map(), PICTURES_KEPT = 60;      // about 60 x 100 KB: a page of colors, not a day's worth
/**
 * It as a CSS background: { backgroundColor, backgroundImage, backgroundSize }. `px`: how wide one tile is on the page.
 * `bumps: false` is the pattern alone, with no light on it.
 */
export async function materialCss(name, { level, color, two, bumps = true, px = 160 } = {}) {
  const m = material(name, { color, two });
  if (!m) throw new Error(`materials: no material called ${name}`);
  const tile = await tileOf(name, level), base = { backgroundColor: m.color, backgroundImage: 'none', backgroundSize: 'auto' };
  if (!tile || !HEX.test(m.color) || !HEX.test(m.two)) return base;
  return { ...base, backgroundImage: `url("${pictureOf(tile, m, tile.own && !color, bumps)}")`, backgroundSize: `${px}px ${px}px` };
}
/** A tile in a material's colors (`its`: in the tile's own) as a picture's address. The last PICTURES_KEPT are remembered. */
function pictureOf(tile, m, its, bumps) {
  const key = [tile.key, ...(its ? ['own'] : [m.color, m.two]), bumps].join();
  if (!pictures.has(key)) {
    const c = Object.assign(document.createElement('canvas'), { width: tile.n, height: tile.n });
    c.getContext('2d').putImageData(new ImageData(tint(tile, its ? null : m.color, m.two, bumps), tile.n, tile.n), 0, 0);
    if (pictures.size >= PICTURES_KEPT) pictures.delete(pictures.keys().next().value);
    pictures.set(key, c.toDataURL('image/webp', 0.85));
  }
  return pictures.get(key);
}

// ---- in a drawing ---------------------------------------------------------------------------------------------------------
// Smudge's paints (Claude Design's materials.js, 2026-12-26), as drawn. In an SVG they are better than a tile: sharp at any size, a few
// hundred letters and not a picture, and a metal's or a glass's shine runs across the whole shape, which a repeating tile can't do.
// `lit(c, t)` is toward white, `dim(c, t)` toward black.
const toward = (c, to, t) => { const a = rgb(c), b = rgb(to); return `#${a.map((v, i) => Math.round(mix(v, b[i], t)).toString(16).padStart(2, '0')).join('')}`; };
const lit = (c, t) => toward(c, '#ffffff', t), dim = (c, t) => toward(c, '#000000', t);
const sweep = (id, to, stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="${to[0]}" y2="${to[1]}">${stops.map(([at, c, o]) => `<stop offset="${at}" stop-color="${c}"${o === undefined ? '' : ` stop-opacity="${o}"`}/>`).join('')}</linearGradient>`;
const repeat = (id, w, h, inside) => `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${inside}</pattern>`;
const PAINTS = {
  wood: (id, c) => repeat(id, 60, 18, `<rect width="60" height="18" fill="${c}"/><path d="M0 5Q15 2 30 5T60 5M0 12Q20 15 40 11T60 13" fill="none" stroke="${dim(c, 0.25)}" stroke-width="1.4" opacity=".7"/><ellipse cx="44" cy="9" rx="4" ry="1.8" fill="none" stroke="${dim(c, 0.3)}" stroke-width="1"/>`),
  metal: (id, c) => sweep(id, [1, 1], [[0, lit(c, 0.45)], [0.45, c], [0.55, dim(c, 0.18)], [1, lit(c, 0.2)]]),
  brass: (id, c) => sweep(id, [1, 1], [[0, toward(c, '#fff4c8', 0.5)], [0.5, c], [1, toward(c, '#3a2a10', 0.35)]]),
  iron: (id, c) => sweep(id, [0, 1], [[0, lit(c, 0.15)], [1, c]]),
  stone: (id, c) => repeat(id, 48, 48, `<rect width="48" height="48" fill="${c}"/>${[[6, 8, 2], [30, 14, 1.6], [16, 32, 2.2], [40, 38, 1.4], [24, 4, 1.2]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${dim(c, 0.22)}"/>`).join('')}<path d="M0 24H22M26 24H48" stroke="${dim(c, 0.15)}" stroke-width="1.2"/>`),
  brick: (id, c) => repeat(id, 48, 32, `<rect width="48" height="32" fill="${lit(c, 0.55)}"/><path d="M1 1H47V15H1ZM-23 17H23V31H-23ZM25 17H71V31H25Z" fill="${c}"/><path d="M1 15H47M-23 31H23M25 31H71" stroke="${dim(c, 0.25)}" stroke-width="1.6"/>`),
  grass: (id, c) => repeat(id, 36, 28, `<rect width="36" height="28" fill="${c}"/><path d="M4 12L6 3L8 12M20 9L23 1L25 9M12 26L15 16L17 26M28 24L30 15L33 24" fill="none" stroke="${dim(c, 0.22)}" stroke-width="1.6"/><path d="M10 9L11 4M30 7L31 2M22 24L23 18" fill="none" stroke="${lit(c, 0.2)}" stroke-width="1.4"/>`),
  glass: (id, c) => sweep(id, [1, 1], [[0, '#ffffff', 0.55], [0.4, c, 0.35], [1, c, 0.5]]),
  fabric: (id, c) => repeat(id, 8, 8, `<rect width="8" height="8" fill="${c}"/><path d="M0 2H8M0 6H8" stroke="${lit(c, 0.18)}" stroke-width="1.2"/><path d="M2 0V8M6 0V8" stroke="${dim(c, 0.15)}" stroke-width="1.2"/>`),
  fur: (id, c) => repeat(id, 14, 14, `<rect width="14" height="14" fill="${c}"/>${[[2, 12, 4, 3], [7, 13, 9, 5], [11, 11, 13, 4], [4, 6, 6, 0], [10, 6, 12, 0]].map(([a, b, x, y], i) => `<path d="M${a} ${b}Q${a + 1} ${(b + y) / 2} ${x} ${y}" fill="none" stroke="${i % 2 ? lit(c, 0.22) : dim(c, 0.22)}" stroke-width="1.3" stroke-linecap="round"/>`).join('')}`),
  ice: (id, c) => sweep(id, [1, 1], [[0, '#ffffff'], [0.5, c], [1, toward(c, '#5a8aa8', 0.35)]]),
  plastic: (id, c) => sweep(id, [0, 1], [[0, lit(c, 0.3)], [0.3, c], [1, dim(c, 0.1)]]),
  neon: (id) => `<filter id="${id}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
};
/** Which paint a material without one of its own name wears. */
function paintFor(m) {
  if (Object.hasOwn(PAINTS, m.name)) return m.name;
  if (m.glow) return 'neon';
  if (m.metal) return 'metal';
  return { oak: 'wood', mirror: 'metal' }[m.name] || { wood: 'wood', boards: 'wood', planks: 'wood', stone: 'stone', marble: 'stone', cloth: 'fabric' }[m.pattern] || '';
}
/**
 * Paint for a shape in an SVG: { defs, fill, filter? }. Put `defs` in the drawing, and `fill` (and `filter`) on the shape. `uid` is the
 * drawing's own, so two never share an id. A name nobody has is plain paint. One with no paint of Smudge's (gravel, buttons) and any of
 * the crafted level is its tile, `px` wide.
 */
export function materialPaint(name, uid, { color, level, px = 120 } = {}) {
  const m = material(name, { color: HEX.test(color || '') ? color : undefined }) || material('painted'), id = `${uid}-m`, l = levelOf(m.name, level);
  const kind = l === 'crafted' || MINE.has(m.name) || level === 'flat' ? '' : paintFor(m);
  if (kind === 'neon') return { defs: PAINTS.neon(id), fill: m.color, filter: `url(#${id})` };
  if (kind) return { defs: PAINTS[kind](id, m.color), fill: `url(#${id})` };
  if (l === 'flat') return { defs: '', fill: m.color };
  const tile = MINE.has(m.name) ? MINE.get(m.name).tile : drawnOnce(drawnBy(m.name, l));
  return { defs: repeat(id, px, px, `<image href="${pictureOf(tile, m, tile.own && !color, true)}" width="${px}" height="${px}"/>`), fill: `url(#${id})` };
}
/** What a 3D program starts from, in the words they all use: { color, roughness, metalness, transmission, emissive }. PURE. */
export function materialPbr(name, { color } = {}) {
  const m = material(name, { color: HEX.test(color || '') ? color : undefined }) || material('painted');
  return { color: m.color, roughness: 1 - (m.shine ?? 0.2), metalness: m.metal || 0, transmission: m.clear ?? (m.name === 'glass' ? 0.9 : 0), emissive: m.glow || 0 };
}
const asked = new WeakMap();
/** An element wears it. Asked twice quickly, the last one stays. */
export async function dress(el, name, options) {
  const turn = {};
  asked.set(el, turn);
  const css = await materialCss(name, options);
  if (asked.get(el) === turn) Object.assign(el.style, css);
}

/**
 * It for scene3d.js: what `part(shape, material)` takes. `bumps: false` is the pattern alone, neither bumpy nor shiny.
 * `upright`: the grain runs up and down (a table's leg) and not across.
 */
export async function material3d(name, { level, color, two, bumps = true, upright = false, size } = {}) {
  name = nameOf(name);
  const m = material(name, { color, two });
  if (!m) throw new Error(`materials: no material called ${name}`);
  const own = !BUILDING[name] && !MINE.has(name), l = levelOf(name, level), as = BUILDING[drawnBy(name, l)] || m;       // foil's shine, in steel's color
  const look = { color: m.color, two: m.two, shine: bumps ? as.shine : 0.05, metal: bumps ? as.metal || 0 : 0, glow: m.glow || 0 };
  if (own) return level === 'flat' ? { ...look, two: m.color } : { ...look, pattern: m.pattern, fine: m.fine };   // scene3d draws its own
  if (l === 'flat') return { ...look, two: m.color };
  let tile = await tileOf(name, l);
  if (!bumps) tile = plain(tile);
  if (tile.own && !color) { look.color = look.two = '#ffffff'; look.own = true; }      // its picture, as it is
  return { ...look, tile, size: (size || as.size) * (upright ? -1 : 1) };
}
const plains = new Map();
function plain(tile) {
  if (!plains.has(tile.key)) {
    const data = new Uint8ClampedArray(tile.data);
    for (let i = 0; i < data.length; i += 4) { data[i + 1] = 0; data[i + 2] = 128; }
    plains.set(tile.key, { ...tile, key: `${tile.key}/plain`, data });
  }
  return plains.get(tile.key);
}
