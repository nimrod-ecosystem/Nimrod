// world_things.js — WHAT CAN BE PUT IN A PLACE SOMEBODY BUILDS, AND HOW BIG EACH IS (row 2.837). Things come from two shelves:
//   props3d.js        the site's own 3D things. This file only names them; a new one is made there, for every room to use.
//   brick_models.js   Nimrod brick models, ours and the person's own: 'brick:<id>'.
//
// Mike, 2026-12-27: "you have like a table made out of Nimrod bricks, and then you can stylize it to whatever table you want"; and
// "merge and remove holes. If you don't want all the Nimrod holes showing. So then it just comes out as one solid object." So a brick
// model is drawn as bricks, with their holes and their edges, or SMOOTH: the same shape with neither, in one material.
// Here that is only how it looks. Printing it that way is brick_merge.js's, which does not leave out the outside holes yet.
import * as P from './props3d.js';
import { part, node, box, rod, bake, place, mul, MATERIALS } from './scene3d.js';
import { GRID, worldBoxes, worldSockets, jointsOf } from './brick_builder.js';
import { modelsFor, modelById } from './brick_models.js';
import { brickColoursFor } from './brick_colours.js';
import { material, material3d } from './materials.js';
import { drawOutside, skyOf } from './window_view.js';

const PLAIN_FIVE = Object.freeze(brickColoursFor('default').map((c) => c.hex));

const boats = (g, w, h) => {
  g.fillStyle = '#cfe3ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#4c86a0'; g.fillRect(0, h * 0.6, w, h * 0.4);
  P.emblem(g, 'sun', w * 0.78, h * 0.26, h * 0.13, '#e0a93c'); P.emblem(g, 'boat', w * 0.36, h * 0.52, h * 0.27, '#8c2f2f');
};
/**
 * name -> { label, group, wall?, up?, wears?, light?, make(o) }. `wears`: what props3d.js calls the thing's main material, when it can
 * change. `own(t, sky, wear)`: what else is that thing's to choose. `up`: how high the middle of a thing for a wall starts. `light`: the light it gives, from the thing's own place.
 */
export const THINGS = Object.freeze({
  sofa: { label: 'Sofa', group: 'Seats', wears: 'cloth', make: P.sofa },
  armchair: { label: 'Armchair', group: 'Seats', wears: 'cloth', make: P.armchair },
  stool: { label: 'Stool', group: 'Seats', wears: 'material', make: P.stool },
  table: { label: 'Table', group: 'Tables and storage', wears: 'material', make: P.table },
  smalltable: { label: 'Small table', group: 'Tables and storage', wears: 'material', make: (o) => P.table({ w: 0.6, h: 0.55, d: 0.5, ...o }) },
  bookcase: { label: 'Bookcase', group: 'Tables and storage', wears: 'material', make: P.bookcase },
  cupboard: { label: 'Cupboard', group: 'Tables and storage', wears: 'material', make: P.cupboard },
  chest: { label: 'Chest', group: 'Tables and storage', wears: 'material', make: (o) => P.chest({ w: 0.8, h: 0.4, d: 0.45, round: true, ...o }) },
  fridge: { label: 'Fridge', group: 'Kitchen', wears: 'material', make: P.fridge },
  sink: { label: 'Kitchen sink', group: 'Kitchen', wears: 'material', make: P.sink },
  fireplace: { label: 'Fireplace', group: 'Around the room', wears: 'material', light: { at: [0, 0.5, 0.5], color: [1.5, 0.75, 0.3], reach: 3.5 }, make: P.fireplace },
  tallclock: { label: 'Grandfather clock', group: 'Around the room', wears: 'material', make: (o) => P.tallClock({ time: [10, 10], ...o }) },
  floorlamp: { label: 'Floor lamp', group: 'Around the room', wears: 'material', light: { at: [0, 1.42, 0], color: [1.1, 0.85, 0.5], reach: 3.5 }, make: P.floorLamp },
  rug: { label: 'Rug', group: 'Around the room', make: P.rug },
  plant: { label: 'Plant', group: 'Around the room', make: P.plant },
  cat: { label: 'Sleeping cat', group: 'Around the room', make: P.cat },
  globe: { label: 'Globe', group: 'Small things', make: P.globe },
  lantern: { label: 'Lantern', group: 'Small things', wears: 'material', light: { at: [0, 0.2, 0], color: [0.7, 0.45, 0.2], reach: 2.5 }, make: (o) => P.lantern({ lit: true, ...o }) },
  candle: { label: 'Candle', group: 'Small things', light: { at: [0, 0.25, 0], color: [0.5, 0.32, 0.14], reach: 2 }, make: (o) => P.candle({ lit: true, ...o }) },
  window: { label: 'Window', group: 'For a wall', wall: true, up: 1.45, wears: 'frame', make: P.windowed,
    own: (t, sky, wear) => ({ shape: t.shape, curtains: t.cloth === 'none' ? '' : wear(t.cloth) || 'linen', draw: (g, w, h) => drawOutside(g, w, h, skyOf(t.view || '', sky)) }) },
  picture: { label: 'Picture', group: 'For a wall', wall: true, up: 1.6, wears: 'material', make: (o) => P.framed({ draw: boats, ...o }) },
  wallclock: { label: 'Wall clock', group: 'For a wall', wall: true, up: 1.8, wears: 'material', make: P.wallClock },
});
const BRICK = 'brick:';
/** How big one 40 mm brick cell of a model is at full size, metres, by the kind of model: a chair of ours is 3 cells wide. A house or a
 *  boat in a room is a toy one. Bigger and Smaller change it from there. */
const CELL_M = Object.freeze({ furniture: 0.15, building: 0.06, travel: 0.06, living: 0.08, own: 0.1 });

const LIES = 0.02;       // a rug is made 8 mm up, or it and the floor would be in one place and flicker. Under 2 cm is left as it was made
const known = (of) => (Object.prototype.hasOwnProperty.call(THINGS, of) ? THINGS[of] : null);
export const isBrick = (of) => of.startsWith(BRICK);
const modelOf = (of, row) => modelById(of.slice(BRICK.length), row);
/** A shelf's own word on a thing for a wall: { up }, or null for one that stands on the floor. */
export const forWall = (of) => (known(of)?.wall ? { up: known(of).up } : null);
export const canWear = (t) => isBrick(t.of) || !!known(t.of)?.wears;
export const labelOf = (of, row = null) => (isBrick(of) ? modelOf(of, row)?.name : known(of)?.label) || 'Something that is gone';
/** What can be added, in groups: [{ group, items: [{ of, label }] }]. `row` is the person's Brick builder row. */
export function shelf(row = null) {
  const groups = new Map(), put = (g, it) => groups.set(g, [...(groups.get(g) || []), it]);
  for (const [of, t] of Object.entries(THINGS)) put(t.group, { of, label: t.label });
  for (const m of modelsFor({ row })) put(m.own ? 'Models you built' : 'Brick models', { of: BRICK + m.id, label: m.name });
  return [...groups].map(([group, items]) => ({ group, items }));
}

/** A brick model as one node, its lowest middle at 0,0,0. `mat` a material's name for all of it, or '' for its own colors;
 *  `five` the theme's brick colors, for the parts that follow it. */
export function brickNode(build, { name = '', cell = CELL_M.own, mat = '', smooth = false, five = PLAIN_FIVE } = {}) {
  const k = cell / GRID, parts = [], colors = new Map(), all = build.parts.map((p) => [p, worldBoxes(p)]), every = all.flatMap(([, b]) => b);
  const paint = (c) => {
    if (mat) return mat;
    if (!colors.has(c)) { const hex = /^theme[1-5]$/.test(c) ? five[Number(c[5]) - 1] : c; colors.set(c, { color: hex, two: hex, shine: 0.35 }); }
    return colors.get(c);
  };
  const lo = ['x0', 'y0', 'z0'].map((q) => Math.min(...every.map((b) => b[q]))), hi = ['x1', 'y1', 'z1'].map((q) => Math.max(...every.map((b) => b[q])));
  const from = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2], at = (v) => v.map((n, a) => (n - from[a]) * k);
  for (const [p, boxes] of all) for (const b of boxes) {
    const s = [b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0], bevel = smooth ? 0 : Math.min(1.2, Math.min(...s) / 4) * k;
    parts.push(part(box(s[0] * k, s[1] * k, s[2] * k, bevel), paint(p.colour), at([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2])));
  }
  if (!smooth) {
    // The holes you can see: not those another part closes, and not those underneath.
    const shut = new Set(jointsOf(build.parts).map((j) => j.at.join(',')));
    const covered = (v) => every.some((b) => v[0] > b.x0 && v[0] < b.x1 && v[1] > b.y0 && v[1] < b.y1 && v[2] > b.z0 && v[2] < b.z1);
    const hole = rod(5 * k, 0.4 * k, 10);
    for (const p of build.parts) for (const s of worldSockets(p)) {
      if (s.n[1] < 0 || shut.has(s.at.join(',')) || covered(s.at.map((v, a) => v + s.n[a]))) continue;
      parts.push(part(hole, 'soot', at(s.at), s.n[1] ? [0, 0, 0] : s.n[0] ? [0, 0, -90 * s.n[0]] : [90 * s.n[2], 0, 0]));
    }
  }
  return node(name, { parts });
}

/** The box round a node and all on it, as it stands: { lo, hi }. What is hidden, or only light, does not count. Pure. */
export function boundsOf(top) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const walk = (q, up) => {
    if (q.show === false || q.blend) return;
    const here = place(q.at, q.turn, q.scale), m = up ? mul(up, here) : here, boxes = q.parts?.length ? [bake(q.parts)] : [];
    for (const p of q.pictures || []) {
      const f = place(p.at, p.turn), c = [-1, 1].flatMap((x) => [-1, 1].map((y) => [0, 1, 2].map((r) => (f[r] * x * p.w) / 2 + (f[4 + r] * y * p.h) / 2 + f[12 + r])));
      boxes.push({ lo: [0, 1, 2].map((a) => Math.min(...c.map((v) => v[a]))), hi: [0, 1, 2].map((a) => Math.max(...c.map((v) => v[a]))) });
    }
    for (const b of boxes) for (let c = 0; c < 8; c++) {
      const v = [c & 1 ? b.hi[0] : b.lo[0], c & 2 ? b.hi[1] : b.lo[1], c & 4 ? b.hi[2] : b.lo[2]];
      for (let r = 0; r < 3; r++) { const s = m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r]; lo[r] = Math.min(lo[r], s); hi[r] = Math.max(hi[r], s); }
    }
    for (const kid of q.kids || []) walk(kid, m);
  };
  walk(top, null);
  return lo[0] === Infinity ? { lo: [0, 0, 0], hi: [0, 0, 0] } : { lo, hi };
}

/**
 * A maker of things that remembers what it has measured, since measuring one means building it. `row()` the person's Brick builder row,
 * `five()` the theme's five brick colors as #rrggbb, `sky()` the one outside now (sky.js skyFrom).
 * `get(t)` -> { node(id), size: [wide, high, deep] at size 1, light }. `wear(name)` -> a material for a part. One whose pattern is a picture is
 * a plain color until the picture is made, and then `later()` is called: make the room again.
 */
export function createMaker({ row = () => null, five = () => PLAIN_FIVE, sky = () => null, later = () => {} } = {}) {
  const kept = new Map(), worn = new Map();
  function wear(name) {
    if (!name) return undefined;
    if (OWN.has(name)) return name;
    if (!worn.has(name)) {
      const m = material(name);
      worn.set(name, { color: m.color, two: m.color, shine: m.shine, metal: m.metal, glow: m.glow || 0 });
      material3d(name).then((look) => { worn.set(name, look); if (look.tile) { kept.clear(); later(); } }).catch((err) => console.error('world things: a material', err));
    }
    return worn.get(name);
  }
  function raw(t, model) {
    if (model) return () => brickNode(model.build, { cell: CELL_M[model.kind] || CELL_M.own, mat: wear(t.mat), smooth: t.look === 'smooth', five: five() });
    const k = known(t.of);
    if (!k) return (name) => node(name, { parts: [part(box(0.3, 0.3, 0.3, 0.01), 'linen', [0, 0.15, 0])] });      // a model that was deleted: a plain box, to take away
    return (name) => k.make({ name, ...(t.mat && k.wears ? { [k.wears]: wear(t.mat) } : {}), ...(k.own ? k.own(t, sky(), wear) : {}) });
  }
  return {
    wear,
    get(t) {
      const found = isBrick(t.of) ? modelOf(t.of, row()) : null, model = found?.build?.parts.length ? found : null;
      const key = [t.of, t.mat, t.look, model?.build.updated || 0, !!model, model ? five() : '', ...(known(t.of)?.own ? [t.shape, t.cloth, t.view, t.view ? '' : JSON.stringify(sky())] : [])].join('|');
      let got = kept.get(key);
      if (!got) {
        const make = raw(t, model), b = boundsOf(make('x')), k = known(t.of), mid = (a) => -(b.lo[a] + b.hi[a]) / 2;
        // Things are made with their back or their middle at 0. Here every one turns about its own middle, and stands on the floor.
        const off = k?.wall ? [mid(0), mid(1), 0] : [mid(0), b.lo[1] > LIES ? -b.lo[1] : 0, mid(2)];
        got = { size: b.hi.map((v, a) => v - b.lo[a]), node: (id) => node(id, { kids: [node('', { at: off, kids: [make(`${id}.it`)] })] }), light: k?.light ? { ...k.light, at: k.light.at.map((v, a) => v + off[a]) } : null };
        kept.set(key, got);
      }
      return got;
    },
  };
}

// ---- materials: names a person reads, for the one shared list (materials.js, row 2.834) --------------------------------------------------------
// The names scene3d.js draws by itself stay as it draws them. FOR materials.js's pictures of oak, steel and fur: more to see in them. AGAINST:
// the furniture's own oak is scene3d.js's, so one word would be two colors in one room. `paper` there is a page; here it is the craft one.
const OWN = new Set(Object.keys(MATERIALS).filter((k) => k !== 'paper'));
const named = (list) => Object.freeze(list.map(([id, label]) => Object.freeze({ id, label, color: material(id).color })));
const words = (list) => Object.freeze(list.map(([id, label]) => Object.freeze({ id, label })));
const CRAFT = [['paper', 'Construction paper'], ['cardboard', 'Cardboard'], ['felt', 'Felt']];
export const WALL_LOOKS = named([['greenwall', 'Green wallpaper'], ['bluewall', 'Blue wallpaper'], ['plaster', 'Plaster'], ['white', 'White paint'], ['cream', 'Cream paint'], ['panelling', 'Wood panels'],
  ['brick', 'Brick'], ['stone', 'Stone'], ['yellow', 'Yellow paint'], ['pink', 'Pink paint'], ['green', 'Green paint'], ['blue', 'Blue paint'], ['purple', 'Purple paint'], ...CRAFT]);
export const FLOOR_LOOKS = named([['floorboards', 'Floorboards'], ['oak', 'Oak'], ['pine', 'Pine'], ['walnut', 'Walnut'], ['stone', 'Stone'], ['marble', 'Marble'], ['brick', 'Brick'], ['linen', 'Beige carpet'],
  ['redcloth', 'Red carpet'], ['bluecloth', 'Blue carpet'], ['greencloth', 'Green carpet'], ['carpet', 'Looped carpet'], ['gravel', 'Gravel'], ...CRAFT]);
export const THING_LOOKS = named([['oak', 'Oak'], ['pine', 'Pine'], ['walnut', 'Walnut'], ['white', 'White'], ['black', 'Black'], ['red', 'Red'], ['orange', 'Orange'], ['yellow', 'Yellow'], ['green', 'Green'], ['blue', 'Blue'],
  ['purple', 'Purple'], ['pink', 'Pink'], ['steel', 'Steel'], ['brass', 'Brass'], ['copper', 'Copper'], ['stone', 'Stone'], ['marble', 'Marble'], ['clay', 'Clay'], ['leather', 'Leather'], ['linen', 'Linen'], ['redcloth', 'Red cloth'],
  ['bluecloth', 'Blue cloth'], ['greencloth', 'Green cloth'], ['fur', 'Fur'],
  ['iron', 'Iron'], ['plastic', 'Plastic'], ['ice', 'Ice'], ['neon', 'Neon'], ['gravel', 'Gravel'], ...CRAFT, ['foil', 'Foil'], ['buttons', 'Buttons'], ['yarn', 'Knitted yarn']]);
export const CLOTH_LOOKS = named([['linen', 'Linen'], ['redcloth', 'Red'], ['bluecloth', 'Blue'], ['greencloth', 'Green'], ['white', 'White'], ['yellow', 'Yellow'], ['pink', 'Pink'], ['fabric', 'Woven blue'], ['felt', 'Felt'], ['yarn', 'Knitted']]);
export const DOOR_LOOKS = words([['panel', 'Paneled'], ['arch', 'Arched'], ['glass', 'Glass'], ['round', 'Low and round']]);
export const WINDOW_LOOKS = words([['square', 'Square'], ['arch', 'Arched'], ['round', 'Round'], ['tall', 'Tall']]);
