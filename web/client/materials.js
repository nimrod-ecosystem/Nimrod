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
//   ... , { level: 'flat' | 'drawn' | 'real', color: '#a83a26', two, bumps: false }
//
// A MATERIAL IS DATA:
//   color, two     the main color, and the one the pattern is drawn in. A theme or a person may change either.
//   shine, metal   0 to 1, and 0 or 1
//   size           how many metres of a real surface one tile covers
//   draw(u, v)     the drawn level: [pattern, height, shine] at a place on the tile, 0 to 1 each. Seamless: u and v go round.
//   photo          the realistic level: a picture in design-assets/materials/, or absent (the drawn one is shown).
//                  web/tools/make_material_photo.py makes one from a library's zip or Blender's bake
//
// A TILE is three gray pictures in one: red says how much of the second color, green how high the surface stands, blue how
// shiny it is there (half is as the material says). A PHOTO FILE is those three side by side in gray, in that order, so that
// what a program such as Blender bakes out (color, height, roughness turned over) can be put in one without changing this file.
// A tile may also have `own`, a second picture: the material in its own full colors, shown until somebody picks a color for it.
//
// PEOPLE'S OWN: material_import.js reads them from the usual files, and `addMaterial` puts them on the list.

import { MATERIALS } from './scene3d.js';

/** Dots across a tile. Drawn ones are bold shapes, and 256 takes 0.01 to 0.13 s
 *  on a desktop (measured 2026-12-26; a Pi is not measured yet); a photo has finer things in it. */
export const DRAWN_SIZE = 256;
export const PHOTO_SIZE = 512;
export const LEVELS = Object.freeze({ flat: 'Flat', drawn: 'Drawn', real: 'Realistic' });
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

// ---- the first six: one of each kind Mike named. Each asks something different of the format. ---------------------------
export const BUILDING = {
  matte: { label: 'Matte paint', kind: 'matte', color: '#c9bca0', two: '#b3a588', shine: 0.05, metal: 0, size: 0.6, photo: 'matte.webp',
    draw: (u, v) => [0.7 * step(0.35, 0.7, cloud(u, v, 4, 11)), 0.15 * cloud(u, v, 14, 14), 0.5] },
  oak: { label: 'Oak', kind: 'wood', color: '#a9743f', two: '#6b4220', shine: 0.35, metal: 0, size: 0.5, photo: 'oak.webp',
    draw: (u, v) => {
      const y = v * 7 + 1.6 * noise(u, v, 2, 3, 21) + 0.3 * noise(u, v, 5, 9, 22), f = y - Math.floor(y);
      const line = Math.max(1 - step(0, 0.16, f), step(0.55, 1, f) * 0.8), fleck = step(0.66, 0.8, noise(u, v, 5, 70, 23));
      const d = clamp(0.8 * line + 0.35 * fleck);
      return [d, 0.5 - 0.4 * d, 0.55 - 0.15 * d];
    } },
  steel: { label: 'Brushed steel', kind: 'metal', color: '#bcc3ca', two: '#868e97', shine: 0.8, metal: 1, size: 0.4, photo: 'steel.webp',
    draw: (u, v) => {
      const a = noise(u, v, 3, 128, 31), b = noise(u, v, 2, 47, 32);
      return [0.55 * a + 0.4 * b, 0.12 * a, 0.35 + 0.25 * b];
    } },
  gravel: { label: 'Gravel', kind: 'stone', color: '#a39d92', two: '#5a554d', shine: 0.08, metal: 0, size: 0.6, photo: 'gravel.webp',
    draw: (u, v) => {                                                              // big pebbles, small ones between them, and the dark under both
      const a = pebble(u, v, 9, 41), b = pebble(u, v, 19, 45), top = a[0] > 0 ? a : b;
      return [top[0] > 0 ? clamp(0.55 * top[1] + 0.4 * (1 - top[0]) + (top === b ? 0.15 : 0)) : 1, top[0] * (top === b ? 0.55 : 0.9), 0.5];
    } },
  carpet: { label: 'Carpet', kind: 'cloth', color: '#7f8f6a', two: '#4f5d40', shine: 0.02, metal: 0, size: 0.25, photo: 'carpet.webp',
    draw: (u, v) => {
      const row = Math.floor(v * 20), x = u * 20 + (row % 2) * 0.5, col = wrap(Math.floor(x), 20);
      const a = x - Math.floor(x) - 0.5, b = v * 20 - row - 0.5, up = clamp(1 - 3.4 * (a * a + b * b * 1.3));
      return [clamp(0.95 - 0.85 * up + 0.25 * (hash(col, row, 51) - 0.5)), 0.7 * up, 0.5];
    } },
  fur: { label: 'Fur', kind: 'fur', color: '#c9853f', two: '#7d4a1d', shine: 0.05, metal: 0, size: 0.35, photo: 'fur.webp',
    draw: (u, v) => {
      const [along, across, id] = lock(u, v, 20, 9, 61), hair = noise(u, v, 110, 9, 65);
      return [clamp(0.95 - 0.95 * along + 0.35 * across * across + 0.25 * (id - 0.5) + 0.3 * (hair - 0.5)),
        clamp(0.75 * along + 0.25 * (1 - across * across) - 0.2 + 0.2 * hair), 0.5];
    } },
};

// People's own, for as long as the page is open: { name, label, color, two, shine, metal, size, tile }.
const MINE = new Map();
/** One more material on the list, from material_import.js. Its name may not be one the site uses. */
export function addMaterial(m) {
  if (Object.hasOwn(BUILDING, m.name) || Object.hasOwn(MATERIALS, m.name)) throw new Error(`materials: ${m.name} is already the name of one here`);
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

/** The material by name, `two` made to go with a changed color. Null when there is none of that name. */
export function material(name, { color, two } = {}) {
  const own = (o) => (Object.prototype.hasOwnProperty.call(o, name) ? o[name] : null), m = own(BUILDING) || own(MATERIALS) || MINE.get(name);
  if (!m) return null;
  return { ...m, name, label: m.label || name, color: color || m.color, two: two || (color ? darker(color) : m.two || m.color) };
}
export const materialNames = () => [...new Set([...Object.keys(BUILDING), ...Object.keys(MATERIALS), ...MINE.keys()])];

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

const tiles = new Map();
/** The level a material really has: a photo it does not have is its drawn one, and one of scene3d's own names is flat outside 3D. */
export function levelOf(name, level = DEFAULT_LEVEL) {
  const m = BUILDING[name];
  if (level !== 'flat' && MINE.get(name)?.tile) return 'real';       // somebody's own has the one level it came with
  if (!m || level === 'flat') return 'flat';
  return level === 'real' && m.photo ? 'real' : 'drawn';
}
/** The tile of a material at a level, made or fetched once; null for flat. A photo that will not load is its drawn one. */
export function tileOf(name, level = DEFAULT_LEVEL) {
  const l = levelOf(name, level);
  if (l === 'flat') return Promise.resolve(null);
  if (MINE.has(name)) return Promise.resolve(MINE.get(name).tile);
  const key = `${name}/${l}`;
  if (!tiles.has(key)) {
    tiles.set(key, l === 'drawn' ? Promise.resolve(drawnTile(name))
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
  const its = tile.own && !color, key = [tile.key, ...(its ? ['own'] : [m.color, m.two]), bumps].join();
  if (!pictures.has(key)) {
    const c = Object.assign(document.createElement('canvas'), { width: tile.n, height: tile.n });
    c.getContext('2d').putImageData(new ImageData(tint(tile, its ? null : m.color, m.two, bumps), tile.n, tile.n), 0, 0);
    if (pictures.size >= PICTURES_KEPT) pictures.delete(pictures.keys().next().value);
    pictures.set(key, `url("${c.toDataURL('image/webp', 0.85)}")`);
  }
  return { ...base, backgroundImage: pictures.get(key), backgroundSize: `${px}px ${px}px` };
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
  const m = material(name, { color, two });
  if (!m) throw new Error(`materials: no material called ${name}`);
  const own = !BUILDING[name] && !MINE.has(name), l = levelOf(name, level);
  const look = { color: m.color, two: m.two, shine: bumps ? m.shine : 0.05, metal: bumps ? m.metal || 0 : 0, glow: m.glow || 0 };
  if (own) return level === 'flat' ? { ...look, two: m.color } : { ...look, pattern: m.pattern, fine: m.fine };   // scene3d draws its own
  if (l === 'flat') return { ...look, two: m.color };
  let tile = await tileOf(name, l);
  if (!bumps) tile = plain(tile);
  if (tile.own && !color) { look.color = look.two = '#ffffff'; look.own = true; }      // its picture, as it is
  return { ...look, tile, size: (size || m.size) * (upright ? -1 : 1) };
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
