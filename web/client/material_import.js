// material_import.js - BRING YOUR OWN MATERIALS: from Blender, or a library somebody already has (row 2.834, 2026-12-26).
//
// Mike, 2026-12-26: "if you have a material that you already like in Blender ... you could just take that material into Nimrod,
// so we should use whatever sort of files are standard." Two kinds of file are, and this reads both:
//
//   .glb (or .gltf with its pictures)      what Blender's File > Export > glTF writes
//   a zip, a folder, or loose pictures     what the libraries send: Wood_Color, Wood_Normal, Wood_Roughness ... (jpg, png, webp)
//
// WHAT DOES NOT CARRY OVER, checked by exporting from Blender 5.2.2 (2026-12-26):
//   Blender's own patterns (noise, wood, marble, brick)   left out of the file with no warning. Bake them to pictures first
//   color changes after a picture (Color Ramp, Hue)       left out: the picture arrives as it was before them
//   a Bump node                                           its height picture arrives marked as a normal map. Caught below
//   .blend, .exr, .tif, .tga, MaterialX                   a browser can't read these
//
//   const { materials, notes } = await readMaterials(files);     // File objects, from an <input type="file">
//   addMaterial(materials[0]);                                   // materials.js: from here it is a material like any other
//
// Nothing is sent anywhere: the files are read on this device. Looked for first: zip_read.js reads the zip, and nothing read a glb.

import { zipEntries, zipEntryBlob } from './zip_read.js';
import { PHOTO_SIZE, seamShows } from './materials.js';

const PICTURE = /\.(jpe?g|png|webp)$/i, CANNOT = /\.(exr|tiff?|tga|hdr|blend|sbsar?|psd|ktx2|dds)$/i;
// What a picture is, by a word in its name, as ambientCG, Poly Haven, Blender, Substance, and Quixel spell them. The Python tool
// for the site's own photos (web/tools/make_material_photo.py) knows the first few.
const KINDS = [
  ['color', /^(colou?r|basecolou?r|albedo|diff|diffuse|col)$/], ['height', /^(disp|displacement|height|bump)$/],
  ['rough', /^(rough|roughness)$/], ['gloss', /^(gloss|glossiness|smoothness)$/], ['metal', /^(metal|metallic|metalness)$/],
  ['normal', /^(normal|normalgl|nor|nrm|normalopengl)$/], ['normaldx', /^(normaldx|normaldirectx)$/], ['packed', /^(arm|orm|occlusionroughnessmetallic)$/],
];
/** 'wood_diff_1k.jpg' -> { kind: 'color', rest: 'wood 1k' }. Null when its name says nothing. PURE. */
export function whatIs(path) {
  const slash = path.lastIndexOf('/'), words = path.slice(slash + 1).replace(/\.[a-z0-9]+$/i, '').replace(/([a-z])(Color|Normal|Roughness|Metallic|Height)/g, '$1_$2')
    .replace(/base_colou?r/i, 'basecolor').replace(/(nor|normal)_(gl|dx)(?=[_\-. ]|$)/i, 'normal$2').split(/[_\-. ]+/).filter(Boolean);
  for (let i = words.length - 1; i >= 0; i--) {
    const kind = KINDS.find(([, is]) => is.test(words[i].toLowerCase()));
    if (kind) return { kind: kind[0], rest: path.slice(0, slash + 1) + words.filter((_, k) => k !== i).join(' ') };
  }
  return null;
}
/** Pictures sorted into materials by the rest of their names: Map(rest -> { kind: name }). PURE. */
export function sorted(names) {
  const out = new Map();
  for (const name of names) {
    const w = PICTURE.test(name) && whatIs(name);
    if (!w) continue;
    if (!out.has(w.rest)) out.set(w.rest, {});
    out.get(w.rest)[w.kind] ??= name;
  }
  return out;
}
const tidy = (s) => s.replace(/^.*\//, '').replace(/\b(\d+k|jpe?g|png|webp)\b/gi, '').replace(/\s+/g, ' ').trim() || 'Material';

/** A .glb's two parts: { json, bin }. Throws with a sentence. PURE. */
export function openGlb(buffer) {
  const v = new DataView(buffer);
  if (buffer.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67) throw new Error('it is not a glb file');
  if (v.getUint32(4, true) !== 2) throw new Error('it is an old kind of glb (version 1)');
  let json = null, bin = null;
  for (let at = 12; at + 8 <= buffer.byteLength;) {
    const size = v.getUint32(at, true), kind = v.getUint32(at + 4, true), part = new Uint8Array(buffer, at + 8, Math.min(size, buffer.byteLength - at - 8));
    if (kind === 0x4e4f534a) json ??= JSON.parse(new TextDecoder().decode(part)); else if (kind === 0x004e4942) bin ??= part;
    at += 8 + size;
  }
  if (!json) throw new Error('it has nothing in it that can be read');
  return { json, bin };
}

// ---- a normal map says which way each dot leans; how high each stands is worked back from that ----------------------------
/** A fast Fourier transform in place, `n` a power of two, `step` apart from `at`. */
function fft(re, im, at, step, n, back) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const a = at + i * step, b = at + j * step; [re[a], re[b]] = [re[b], re[a]]; [im[a], im[b]] = [im[b], im[a]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const turn = ((back ? 2 : -2) * Math.PI) / len, half = len >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(turn * k), s = Math.sin(turn * k);
      for (let i = k; i < n; i += len) {
        const a = at + i * step, b = a + half * step, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
      }
    }
  }
}
function fft2(re, im, n, back) {
  for (let y = 0; y < n; y++) fft(re, im, y * n, 1, n, back);
  for (let x = 0; x < n; x++) fft(re, im, x, n, n, back);
}
/**
 * Heights, in dots, from slopes: `across` and `down` are how much it climbs from one dot to the next. The best fit there is
 * (Frankot and Chellappa's), and it goes round at the edges as a tile does. PURE.
 */
export function heightsFrom(across, down, n) {
  const ar = Float64Array.from(across), ai = new Float64Array(n * n), br = Float64Array.from(down), bi = new Float64Array(n * n);
  fft2(ar, ai, n, false); fft2(br, bi, n, false);
  const wave = (k) => (k === n / 2 ? 0 : (2 * Math.PI * (k < n / 2 ? k : k - n)) / n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = y * n + x, u = wave(x), v = wave(y), d = u * u + v * v;
    const r = d ? (u * ai[o] + v * bi[o]) / d : 0, i = d ? -(u * ar[o] + v * br[o]) / d : 0;
    ar[o] = r; ai[o] = i;
  }
  fft2(ar, ai, n, true);
  return ar.map((h) => h / (n * n));
}

// ---- pictures into a tile -------------------------------------------------------------------------------------------------
const clamp = (x) => Math.min(1, Math.max(0, x));
const mean = (a) => a.reduce((t, x) => t + x, 0) / a.length;
/** The values a 50th from each end: one odd dot does not set the range. */
function ends(a) { const s = Float32Array.from(a).sort(); return [s[Math.floor(s.length * 0.02)], s[Math.floor(s.length * 0.98)]]; }
const hex = (c) => `#${c.map((x) => Math.round(clamp(x) * 255).toString(16).padStart(2, '0')).join('')}`;
/** Metres one tile covers when the file does not say, and none of them do. About what the site's own six cover. */
export const USUAL_SIZE = 0.5;
/** How many metres scene3d.js makes of a height of 1 (its shader's .006). */
const FULL_HEIGHT = 0.006;

/**
 * Dots into a material's numbers. `at`: { color, normal, normaldx, height, rough, gloss, metal, packed }, each n*n*4 bytes or
 * absent; `by`: what the file multiplies them by. PURE.
 */
export function buildTile(key, n, at, by = {}) {
  const count = n * n, data = new Uint8ClampedArray(count * 4), own = new Uint8ClampedArray(count * 4);
  const one = (d, k) => Float32Array.from({ length: count }, (_, i) => d[i * 4 + k] / 255);
  // The colors: kept whole, and also as how dark each dot is, for when somebody picks a color of their own.
  const tone = by.color || [1, 1, 1], light = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) own[i * 4 + k] = (at.color ? at.color[i * 4 + k] : 255) * tone[k];
    own[i * 4 + 3] = 255;
    light[i] = 0.2126 * own[i * 4] + 0.7152 * own[i * 4 + 1] + 0.0722 * own[i * 4 + 2];
  }
  const [lo, hi] = ends(light), sum = [[0, 0, 0, 0], [0, 0, 0, 0]];
  const dark = light.map((l) => (hi - lo > 1 ? clamp((hi - l) / (hi - lo)) : 0));
  dark.forEach((d, i) => { const s = d <= 0.25 ? sum[0] : d >= 0.75 ? sum[1] : null; if (s) { for (let k = 0; k < 3; k++) s[k] += own[i * 4 + k] / 255; s[3]++; } });
  const color = sum[0][3] ? hex(sum[0].slice(0, 3).map((x) => x / sum[0][3])) : hex(tone), two = sum[1][3] ? hex(sum[1].slice(0, 3).map((x) => x / sum[1][3])) : color;
  // The bumps. A normal map knows how steep they really are, so it is asked first; a height picture only knows high from low.
  let { height } = at, high = new Float32Array(count);
  const lean = at.normal || at.normaldx;
  const grayish = lean && (() => { let d = 0; for (let i = 0; i < count; i++) d += Math.abs(lean[i * 4 + 2] - lean[i * 4]); return d / count < 25; })();
  if (lean && !grayish) {
    const up = at.normal ? 1 : -1, across = new Float32Array(count), down = new Float32Array(count);      // the DirectX kind has its green upside down
    for (let i = 0; i < count; i++) {
      const z = Math.max(0.1, lean[i * 4 + 2] / 127.5 - 1);
      across[i] = -(lean[i * 4] / 127.5 - 1) / z; down[i] = (up * (lean[i * 4 + 1] / 127.5 - 1)) / z;
    }
    const h = heightsFrom(across, down, n), [a, b] = ends(h), tall = Math.max(b - a, (FULL_HEIGHT * n) / USUAL_SIZE);
    high = h.map((x) => clamp((x - a) / tall));
  } else {
    if (grayish) height ??= lean;                       // Blender's Bump node: a height picture, called a normal map
    if (height) { const g = one(height, 0), [a, b] = ends(g); high = g.map((x) => (b - a > 0.004 ? 0.5 * clamp((x - a) / (b - a)) : 0)); }      // half: it may be polished stone or gravel, and does not say
  }
  // How shiny, and whether it is metal
  const rough = (at.packed ? one(at.packed, 1) : at.rough ? one(at.rough, by.glb ? 1 : 0) : at.gloss ? one(at.gloss, 0).map((x) => 1 - x) : new Float32Array(count).fill(by.glb ? 1 : 0.7)).map((x) => x * (by.rough ?? 1));
  const shine = 1 - mean(rough);
  const metal = (at.packed ? mean(one(at.packed, 2)) : at.metal ? mean(one(at.metal, by.glb ? 2 : 0)) : by.glb ? 1 : 0) * (by.metal ?? 1) > 0.5 ? 1 : 0;
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    data[o] = dark[i] * 255; data[o + 1] = high[i] * 255; data[o + 2] = shine > 0.004 ? (127.5 * (1 - rough[i])) / shine : 128; data[o + 3] = 255;
  }
  return { color, two, shine, metal, tile: { key, n, data, own } };
}

async function dotsOf(blob, n) {
  // As they are in the file: a browser that corrects colors would bend a normal map too.
  const img = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const pen = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
  const g = pen(n, n), { width: w, height: h } = img;
  let seam = false;
  g.imageSmoothingQuality = 'high';
  if (w >= n && h >= n) g.drawImage(img, 0, 0, n, n);
  else {                                                // made bigger, with a line of the far side round it, or the edges would stop meeting
    const r = pen(w + 2, h + 2), plain = pen(n, n);
    plain.imageSmoothingEnabled = false;                // that line softens a join that never met, so it is looked for before
    plain.drawImage(img, 0, 0, n, n);
    seam = seamShows({ n, data: plain.getImageData(0, 0, n, n).data });
    for (const x of [1 - w, 1, 1 + w]) for (const y of [1 - h, 1, 1 + h]) r.drawImage(img, x, y);
    g.drawImage(r.canvas, -n / w, -n / h, n + (2 * n) / w, n + (2 * n) / h);
  }
  img.close();
  return Object.assign(g.getImageData(0, 0, n, n).data, { seam });
}

/** At most this many from one file: a bought library may hold hundreds, and each kept one is 2 MB. */
export const MOST = 24;
let made = 0;

async function fromPictures(files, into, notes) {          // files: Map(path -> () => Blob)
  const sets = sorted([...files.keys()]);
  for (const [rest, kinds] of sets) {
    const label = tidy(rest);
    if (into.length >= MOST) { notes.push(`There are more than ${MOST} materials here, so only the first ${MOST} were read.`); return; }
    if (!kinds.color) continue;                           // half a material, such as a spare shadow picture
    try {
      const at = {};
      for (const [k, path] of Object.entries(kinds)) if (!(k === 'normaldx' && kinds.normal)) at[k] = await dotsOf(await files.get(path)(), PHOTO_SIZE);
      add(into, notes, label, buildTile(`mine/${++made}`, PHOTO_SIZE, at), at.color.seam);
    } catch (err) { notes.push(`${label}: ${err.message}`); }
  }
  if (!into.length && files.size) notes.push('No material was found. The pictures\' names should say what they are, such as Wood_Color.jpg, Wood_Normal.jpg, and Wood_Roughness.jpg.');
}
function add(into, notes, label, m, seam) {
  into.push({ name: `mine-${made}`, label, kind: 'mine', size: USUAL_SIZE, ...m });
  if (seam || (m.tile && seamShows(m.tile))) notes.push(`${label}: its edges don't meet, so a line shows where it repeats.`);
}

/**
 * What a file says about how its materials behave: Map(a material's number -> { staticFriction, restitution, ... }), from glTF's
 * KHR_physics_rigid_bodies. The file ties it to a thing's collider and not to a look, so it is put with the look the thing wears: the
 * collider's own, or the nearest one above it. When one look is on things that behave differently, the first is taken. PURE.
 */
export function physicsOf(json) {
  const RIGID = 'KHR_physics_rigid_bodies', kinds = json.extensions?.[RIGID]?.physicsMaterials || [], nodes = json.nodes || [], up = new Map(), out = new Map();
  nodes.forEach((n, i) => (n.children || []).forEach((c) => up.set(c, i)));
  nodes.forEach((n, i) => {
    const said = kinds[n.extensions?.[RIGID]?.collider?.physicsMaterial];
    if (!said) return;
    let at = i;
    for (const seen = new Set(); at !== undefined && nodes[at]?.mesh === undefined && !seen.has(at); at = up.get(at)) seen.add(at);
    for (const p of json.meshes?.[nodes[at]?.mesh]?.primitives || []) if (p.material !== undefined && !out.has(p.material)) out.set(p.material, said);
  });
  return out;
}

/** A picture inside a glTF file, or beside it: a Blob. `buffers`: the file's own, a Uint8Array each; `beside`: Map(path -> () => Blob). Throws with a sentence. */
export async function pictureOf(json, buffers, beside, info) {
  const t = json.textures?.[info.index], source = t?.extensions?.EXT_texture_webp?.source ?? t?.source, img = json.images?.[source];
  if (!img) throw new Error('one of its pictures is of a kind a browser can\'t read');
  if (img.bufferView !== undefined) {
    const v = json.bufferViews[img.bufferView], b = buffers[v.buffer || 0];
    if (!b) throw new Error('its pictures are in another file');
    return new Blob([b.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)], { type: img.mimeType });
  }
  if (/^data:image\//.test(img.uri || '')) return (await fetch(img.uri)).blob();
  const name = decodeURIComponent(img.uri || ''), path = [...beside.keys()].find((p) => p === name || p.endsWith(`/${name}`));
  if (!path) throw new Error(`its picture ${name} is missing. Choose it together with the .gltf file, or export a .glb`);
  return beside.get(path)();
}
async function fromGltf(json, bin, beside, into, notes) {
  const toScreen = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);        // the file's colors are amounts of light
  const picture = (info) => pictureOf(json, [bin], beside, info);
  const physics = physicsOf(json);
  for (const [i, m] of (json.materials || []).entries()) {
    const label = m.name || `Material ${i + 1}`, p = m.pbrMetallicRoughness || {};
    if (into.length >= MOST) { notes.push(`There are more than ${MOST} materials here, so only the first ${MOST} were read.`); return; }
    try {
      const at = {}, find = { color: p.baseColorTexture, packed: p.metallicRoughnessTexture, normal: m.normalTexture };
      for (const [k, info] of Object.entries(find)) if (info) at[k] = await dotsOf(await picture(info), PHOTO_SIZE);
      const by = { glb: true, color: (p.baseColorFactor || [1, 1, 1]).slice(0, 3).map(toScreen), rough: p.roughnessFactor ?? 1, metal: p.metallicFactor ?? 1 };
      const pictures = Object.keys(at).length, b = buildTile(`mine/${++made}`, pictures ? PHOTO_SIZE : 1, at, by);
      if (!pictures) b.tile = null;
      if (physics.has(i)) b.physics = physics.get(i);       // physics_materials.js reads it, and keeps only what makes sense
      add(into, notes, label, b, at.color?.seam);
      if (!at.color) notes.push(`${label}: no color picture came with it, so it is one plain color. If it has a pattern in Blender, bake that to a picture first.`);
    } catch (err) { notes.push(`${label}: ${err.message}`); }
  }
  if (!json.materials?.length) notes.push('There are no materials in that file.');
}

/** Everything in the files a person chose: { materials, notes }. `notes` are sentences to show. Never throws. */
export async function readMaterials(files) {
  const materials = [], notes = [], loose = new Map();
  for (const f of files) loose.set(f.webkitRelativePath || f.name, async () => f);
  for (const f of files) {
    try {
      if (/\.zip$/i.test(f.name)) {
        const { entries, problem } = await zipEntries(f);
        if (problem) { notes.push(`${f.name}: ${problem}`); continue; }
        const inside = new Map(entries.filter((e) => !/(^|\/)(__MACOSX|\._)/.test(e.name)).map((e) => [e.name, () => zipEntryBlob(f, e)]));
        const glb = [...inside.keys()].find((n) => /\.gl(b|tf)$/i.test(n));
        if (glb) await model(await inside.get(glb)(), glb, inside, materials, notes); else await fromPictures(inside, materials, notes);
      } else if (/\.gl(b|tf)$/i.test(f.name)) await model(f, f.name, loose, materials, notes);
      else if (CANNOT.test(f.name)) notes.push(`${f.name}: a browser can't read this kind. From Blender, export a .glb. For pictures, use JPG or PNG.`);
    } catch (err) { notes.push(`${f.name}: ${err.message}`); }
  }
  if (![...files].some((f) => /\.(zip|glb|gltf)$/i.test(f.name))) await fromPictures(new Map([...loose].filter(([n]) => PICTURE.test(n))), materials, notes);
  if (!materials.length && !notes.length) notes.push('There was nothing here that could be read.');
  return { materials, notes };
}
async function model(blob, name, beside, into, notes) {
  if (/\.gltf$/i.test(name)) return fromGltf(JSON.parse(await blob.text()), null, beside, into, notes);
  const { json, bin } = openGlb(await blob.arrayBuffer());
  return fromGltf(json, bin, beside, into, notes);
}
