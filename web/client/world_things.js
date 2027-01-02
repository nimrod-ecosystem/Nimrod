// world_things.js — WHAT CAN BE PUT IN A PLACE SOMEBODY BUILDS, AND HOW BIG EACH IS (row 2.837). Things come from three shelves:
//   props3d.js        the site's own 3D things (and props3d_office.js). This file only names them; a new one is made there, for every room to use.
//   brick_models.js   Nimrod brick models, ours and the person's own: 'brick:<id>'.
//   models_kept.js    models the person brought in from a file, kept on their own device: 'mine:<id>'. Drawn as they are, in their own colors.
//
// Mike, 2026-12-27: "you have like a table made out of Nimrod bricks, and then you can stylize it to whatever table you want"; and
// "merge and remove holes. If you don't want all the Nimrod holes showing. So then it just comes out as one solid object." So a brick
// model is drawn as bricks, with their holes and their edges, or SMOOTH: the same shape with neither, in one material.
// Here that is only how it looks. Printing it that way is brick_merge.js's, which does not leave out the outside holes yet.
import * as P from './props3d.js';
import { telescope, cauldron, soup } from './props3d_magic.js';
import * as MUSIC from './props3d_music.js';
import * as O from './props3d_office.js';
import { part, node, box, rod, bake, place, mul, MATERIALS } from './scene3d.js';
import { GRID, worldBoxes, worldSockets, jointsOf } from './brick_builder.js';
import { modelsFor, modelById } from './brick_models.js';
import { brickColoursFor } from './brick_colours.js';
import { material, material3d, hued } from './materials.js';
import { nearest } from './model_tags.js';
import { myModels, isMine, mineOf, mineId } from './models_kept.js';
import { drawOutside, skyOf } from './window_view.js';
import { PAPER, paperNode } from './cast_paper.js';
import { bodyNode, hasBody } from './cast_body.js';
import { BODY } from './world_place.js';
import { isDrawn, drawnIn, drawnNode } from './maker_drawings.js';

const PLAIN_FIVE = Object.freeze(brickColoursFor('default').map((c) => c.hex));

const boats = (g, w, h) => {
  g.fillStyle = '#cfe3ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#4c86a0'; g.fillRect(0, h * 0.6, w, h * 0.4);
  P.emblem(g, 'sun', w * 0.78, h * 0.26, h * 0.13, '#e0a93c'); P.emblem(g, 'boat', w * 0.36, h * 0.52, h * 0.27, '#8c2f2f');
};
/** A guitar is made lying along x, to be held. In a room it stands on its end, its neck up, leaning back a little. */
const stood = (make, o) => node(o.name, { at: o.at || [0, 0, 0], turn: o.turn || [0, 0, 0], scale: o.scale || 1, kids: [make({ ...o, name: '', at: [0, 0.25, 0], turn: [-6, 0, -90], scale: 1 })] });
/**
 * name -> { label, is, of?, group, wall?, up?, wears?, came?, light?, presses?, tells?, make(o) }. `wears`: what props3d.js calls the thing's main material, when
 * it can change; `came`: the one it has there by itself, so a hue can turn that one. `presses`: it is a button. `tells`: it is a clock with hands, and `make` takes `time`, [hour, minute]. `is`, `of`: model_tags.js; without `of` it is made of what it `came` in. `own(t, sky, wear)`: what else is that thing's to choose. `up`: how high the middle of a thing for a wall starts. `light`: the light it gives, from the thing's own place.
 */
export const THINGS = Object.freeze({
  sofa: { label: 'Sofa', is: ['seat', 'furniture'], group: 'Seats', wears: 'cloth', came: 'bluecloth', make: P.sofa },
  armchair: { label: 'Armchair', is: ['seat', 'furniture'], group: 'Seats', wears: 'cloth', came: 'redcloth', make: P.armchair },
  stool: { label: 'Stool', is: ['seat', 'furniture'], group: 'Seats', wears: 'material', came: 'oak', make: P.stool },
  table: { label: 'Table', is: ['table', 'furniture'], group: 'Tables and storage', wears: 'material', came: 'oak', make: P.table },
  smalltable: { label: 'Small table', is: ['table', 'furniture'], group: 'Tables and storage', wears: 'material', came: 'oak', make: (o) => P.table({ w: 0.6, h: 0.55, d: 0.5, ...o }) },
  bookcase: { label: 'Bookcase', is: ['storage', 'furniture'], group: 'Tables and storage', wears: 'material', came: 'walnut', make: P.bookcase },
  cupboard: { label: 'Cupboard', is: ['storage', 'furniture'], group: 'Tables and storage', wears: 'material', came: 'walnut', make: P.cupboard },
  chest: { label: 'Chest', is: ['container', 'storage'], group: 'Tables and storage', wears: 'material', came: 'oak', make: (o) => P.chest({ w: 0.8, h: 0.4, d: 0.45, round: true, ...o }) },
  trunk: { label: 'Trunk', is: ['container', 'storage'], group: 'Tables and storage', wears: 'material', came: 'leather', make: (o) => P.chest({ w: 1, h: 0.44, d: 0.54, round: true, lining: 'bluecloth', material: 'leather', ...o }) },
  desk: { label: 'Desk', is: ['table', 'furniture'], group: 'Tables and storage', wears: 'material', came: 'oak', make: (o) => P.table({ w: 1.25, h: 0.78, d: 0.62, drawer: true, ...o }) },
  safe: { label: 'Safe', is: ['container', 'storage'], group: 'Tables and storage', wears: 'material', came: 'iron', make: (o) => P.safe({ dial: true, ...o }) },
  fridge: { label: 'Fridge', is: ['machine', 'storage'], of: 'metal', group: 'Kitchen', wears: 'material', came: 'white', make: P.fridge },
  sink: { label: 'Kitchen sink', is: ['furniture', 'container'], group: 'Kitchen', wears: 'material', came: 'pine', make: P.sink },
  fireplace: { label: 'Fireplace', is: ['fire', 'furniture'], group: 'Around the room', wears: 'material', came: 'stone', light: { at: [0, 0.5, 0.5], color: [1.5, 0.75, 0.3], reach: 3.5 }, make: P.fireplace },
  tallclock: { label: 'Grandfather clock', is: ['clock', 'furniture'], group: 'Around the room', wears: 'material', came: 'walnut', tells: true, make: (o) => P.tallClock({ time: [10, 10], ...o }) },
  floorlamp: { label: 'Floor lamp', is: ['light', 'furniture'], group: 'Around the room', wears: 'material', came: 'brass', light: { at: [0, 1.42, 0], color: [1.1, 0.85, 0.5], reach: 3.5 }, make: P.floorLamp },
  rug: { label: 'Rug', is: ['rug'], of: 'cloth', group: 'Around the room', make: P.rug },
  plant: { label: 'Plant', is: ['plant'], of: 'leaves', group: 'Around the room', make: P.plant },
  cat: { label: 'Sleeping cat', is: ['animal'], of: 'fur', group: 'Around the room', make: P.cat },
  telescope: { label: 'Telescope', is: ['tool'], of: 'brass', group: 'Around the room', make: telescope },
  cauldron: { label: 'Cauldron', is: ['container', 'fire'], group: 'Around the room', wears: 'material', came: 'iron', light: { at: [0, 0.35, 0.4], color: [0.9, 0.42, 0.15], reach: 2.4 }, make: (o) => cauldron({ lit: true, draw: soup, ...o }) },
  pinetree: { label: 'Pine tree', is: ['tree', 'plant'], of: 'leaves', group: 'Outdoors', make: P.pine },
  snowypine: { label: 'Pine tree with snow', is: ['tree', 'plant'], of: 'leaves', group: 'Outdoors', make: (o) => P.pine({ snow: 1, ...o }) },
  guitar: { label: 'Electric guitar', is: ['tool'], of: 'plastic', group: 'Instruments', make: (o) => stood(MUSIC.electricGuitar, o) },
  bassguitar: { label: 'Bass guitar', is: ['tool'], of: 'plastic', group: 'Instruments', make: (o) => stood(MUSIC.electricGuitar, { color: '#3f6fae', bass: true, ...o }) },
  drumkit: { label: 'Drum kit', is: ['tool'], of: 'metal', group: 'Instruments', make: MUSIC.drumKit },
  stagekeyboard: { label: 'Keyboard on a stand', is: ['tool'], of: 'plastic', group: 'Instruments', make: MUSIC.stageKeyboard },
  microphone: { label: 'Microphone on a stand', is: ['tool'], of: 'metal', group: 'Instruments', make: MUSIC.micStand },
  speaker: { label: 'Loudspeaker', is: ['machine'], of: 'plastic', group: 'Instruments', make: MUSIC.speaker },
  letter: { label: 'Sheet of paper', is: ['book'], of: 'paper', group: 'Small things', make: (o) => P.page({ w: 0.36, h: 0.25, draw: P.written([]), ...o }) },
  globe: { label: 'Globe', is: ['decoration'], of: 'paper', group: 'Small things', make: P.globe },
  lantern: { label: 'Lantern', is: ['light'], group: 'Small things', wears: 'material', came: 'brass', light: { at: [0, 0.2, 0], color: [0.7, 0.45, 0.2], reach: 2.5 }, make: (o) => P.lantern({ lit: true, ...o }) },
  candle: { label: 'Candle', is: ['light', 'fire'], of: 'plain', group: 'Small things', light: { at: [0, 0.25, 0], color: [0.5, 0.32, 0.14], reach: 2 }, make: (o) => P.candle({ lit: true, ...o }) },
  window: { label: 'Window', is: ['window'], of: 'glass', group: 'For a wall', wall: true, up: 1.45, wears: 'frame', came: 'cream', make: P.windowed,
    own: (t, sky, wear) => ({ shape: t.shape, curtains: t.cloth === 'none' ? '' : wear(t.cloth) || 'linen', draw: (g, w, h) => drawOutside(g, w, h, skyOf(t.view || '', sky)) }) },
  picture: { label: 'Picture', is: ['picture'], of: 'paper', group: 'For a wall', wall: true, up: 1.6, wears: 'material', came: 'brass', make: (o) => P.framed({ draw: boats, ...o }) },
  blackboard: { label: 'Blackboard', is: ['sign'], group: 'For a wall', wall: true, up: 1.5, wears: 'material', came: 'oak', make: P.blackboard },
  coat: { label: 'Coat on a hook', is: ['clothes'], group: 'For a wall', wall: true, up: 1.4, wears: 'cloth', came: 'bluecloth', make: P.coat },
  button: { label: 'Button', is: ['button'], of: 'plastic', group: 'For a wall', wall: true, up: 1.2, wears: 'material', came: 'red', presses: true, make: P.pushButton },
  wallclock: { label: 'Wall clock', is: ['clock'], group: 'For a wall', wall: true, up: 1.8, wears: 'material', came: 'walnut', tells: true, make: P.wallClock },
  officechair: { label: 'Desk chair', is: ['seat', 'furniture'], group: 'Office and school', wears: 'cloth', came: 'bluecloth', make: O.officeChair },
  computer: { label: 'Computer', is: ['machine'], of: 'plastic', group: 'Office and school', wears: 'material', came: 'black', make: O.computer },
  filing: { label: 'Filing cabinet', is: ['storage', 'furniture'], of: 'metal', group: 'Office and school', wears: 'material', came: 'steel', make: O.filingCabinet },
  watercooler: { label: 'Water cooler', is: ['machine', 'container'], of: 'plastic', group: 'Office and school', wears: 'material', came: 'white', make: O.waterCooler },
  coffeemachine: { label: 'Coffee machine', is: ['machine'], of: 'plastic', group: 'Office and school', wears: 'material', came: 'black', make: O.coffeeMachine },
  printer: { label: 'Printer', is: ['machine'], of: 'plastic', group: 'Office and school', wears: 'material', came: 'cream', make: O.printer },
  divider: { label: 'Low wall between desks', is: ['wall', 'furniture'], group: 'Office and school', wears: 'cloth', came: 'linen', make: O.divider },
  basket: { label: 'Waste paper basket', is: ['container'], group: 'Office and school', wears: 'material', came: 'iron', make: O.wasteBasket },
  flowerpot: { label: 'Pot of flowers', is: ['flower', 'plant'], of: 'leaves', group: 'Around the room', make: O.flowerPot },
  wallscreen: { label: 'Screen on the wall', is: ['machine', 'sign'], of: 'plastic', group: 'For a wall', wall: true, up: 1.6, wears: 'material', came: 'black', make: O.wallScreen },
  whiteboard: { label: 'Whiteboard', is: ['sign'], group: 'For a wall', wall: true, up: 1.5, wears: 'material', came: 'steel', make: O.whiteboard },
  // The people we have, cut out of paper (cast_paper.js). `wide`: how much room one takes, across and deep; the drawing is wider, for an arm held out.
  ...Object.fromEntries(PAPER.map((p) => [`cast:${p.id}`, { label: p.name, is: [p.cat ? 'animal' : 'person'], of: 'paper', group: 'People', paper: p.id, wide: [0.5, 0.4], make: (o) => (o.look === BODY && hasBody(p.id) ? bodyNode({ ...o, body: p.id }) : paperNode({ ...o, paper: p.id }, o.later)) }])),
});
/** One of our people with a 3D body (cast_body.js), and whether a thing could be: its `look` says so. Paper is what they come as. */
export const bodyOf = (t) => t?.look === BODY && canBody(t.of);
export const canBody = (of) => hasBody(paperOf(of));
/** Which of cast.js's people this is, or ''. */
export const paperOf = (of) => known(of)?.paper || '';
const BRICK = 'brick:';
/** How big one 40 mm brick cell of a model is at full size, metres, by the kind of model: a chair of ours is 3 cells wide. A house or a
 *  boat in a room is a toy one. Bigger and Smaller change it from there. */
const CELL_M = Object.freeze({ furniture: 0.15, building: 0.06, travel: 0.06, living: 0.08, own: 0.1 });

const LIES = 0.02;       // a rug is made 8 mm up, or it and the floor would be in one place and flicker. Under 2 cm is left as it was made
const known = (of) => (Object.prototype.hasOwnProperty.call(THINGS, of) ? THINGS[of] : null);
export const isBrick = (of) => of.startsWith(BRICK);
const modelOf = (of, row) => modelById(of.slice(BRICK.length), row);
/** A shelf's own word on a thing for a wall: { up }, or null for one that stands on the floor. A brick model says it itself (its plan's `hangs`). `row`: the person's own models. */
export const forWall = (of, row = null) => (known(of)?.wall ? { up: known(of).up } : (isBrick(of) && modelOf(of, row)?.wall) || null);
/** Is it only its frame that takes another material, and not what it is made of? A window. */
export const wearsFrame = (of) => known(of)?.wears === 'frame';
export const canWear = (t) => isBrick(t.of) || !!known(t.of)?.wears;
/** Can it be turned to a hue? The rug, the plant, the cat, the globe, the telescope, the paper, and the candle are made in colors of their own. */
export const canHue = canWear;
export const hasLight = (of) => !!known(of)?.light;
export const isButton = (of) => !!known(of)?.presses;
export const tellsTime = (of) => !!known(of)?.tells;
/** Hours since midnight, as a wire has them (15.5), as a clock's [hour, minute]. Pure. */
export function timeOf(hours) { const m = ((Math.round(hours * 60) % 1440) + 1440) % 1440; return [Math.floor(m / 60), m % 60]; }
export const labelOf = (of, row = null) => (isMine(of) ? myModels.about(mineId(of))?.name || 'A model kept on another device' : isDrawn(of) ? drawnIn(of, row)?.name : isBrick(of) ? modelOf(of, row)?.name : known(of)?.label) || 'Something that is gone';
/** What a thing in a place is and is made of (model_tags.js): what the person said of it, what it is dressed in, then what it came as.
 *  Painted a plain color it is still made of what it was, and a window is still glass in another frame. */
export function tagsOf(t, row = null) {
  if (isDrawn(t.of)) return nearest(t.tags, { is: ['picture'], of: 'paper' });
  const m = isMine(t.of) ? myModels.about(mineId(t.of))?.tags : isBrick(t.of) ? modelOf(t.of, row)?.build : known(t.of);
  const worn = t.mat && !wearsFrame(t.of) && material(t.mat)?.family !== 'plain' ? t.mat : null;
  return nearest(t.tags, { of: worn }, m, { of: m?.came });
}
/** What can be added, in groups: [{ group, items: [{ of, label }] }]. `row` is the person's Brick builder row.
 * `people`: the paper people too, for a page that turns them to whoever looks. Left out otherwise: on a route in the World Builder one faces the way it walks, and
 * a flat one seen from its edge is as good as gone (seen in a browser 2026-12-29). One that is in a place already is drawn all the same. */
export function shelf(row = null, { people = false } = {}) {
  const groups = new Map(), put = (g, it) => groups.set(g, [...(groups.get(g) || []), it]);
  for (const m of myModels.list()) if (!m.only) put('Models you brought in', { of: mineOf(m.id), label: m.name });
  for (const [of, t] of Object.entries(THINGS)) if (people || !t.paper) put(t.group, { of, label: t.label });
  for (const m of modelsFor({ row })) put(m.own ? 'Models you built' : 'Brick models', { of: BRICK + m.id, label: m.name });
  return [...groups].map(([group, items]) => ({ group, items }));
}

/** A brick model as one node, its lowest middle at 0,0,0. `mat` a material's name for all of it, or '' for its own colors;
 *  `five` the theme's brick colors, for the parts that follow it. `hue` turns its own colors, all to that one: light and dark ones still differ. */
export function brickNode(build, { name = '', cell = CELL_M.own, mat = '', smooth = false, holes = !smooth, five = PLAIN_FIVE, hue = null } = {}) {
  const k = cell / GRID, parts = [], colors = new Map(), all = build.parts.map((p) => [p, worldBoxes(p)]), every = all.flatMap(([, b]) => b);
  const paint = (c) => {
    if (mat) return mat;
    if (!colors.has(c)) { const its = /^theme[1-5]$/.test(c) ? five[Number(c[5]) - 1] : c, hex = hue === null ? its : hued(its, hue); colors.set(c, { color: hex, two: hex, shine: 0.35 }); }
    return colors.get(c);
  };
  const lo = ['x0', 'y0', 'z0'].map((q) => Math.min(...every.map((b) => b[q]))), hi = ['x1', 'y1', 'z1'].map((q) => Math.max(...every.map((b) => b[q])));
  const from = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2], at = (v) => v.map((n, a) => (n - from[a]) * k);
  for (const [p, boxes] of all) for (const b of boxes) {
    const s = [b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0], bevel = smooth ? 0 : Math.min(1.2, Math.min(...s) / 4) * k;
    parts.push(part(box(s[0] * k, s[1] * k, s[2] * k, bevel), paint(p.colour), at([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2])));
  }
  if (holes) {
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

/** A light's color turned to a hue, as strong as it was. */
function shone(color, hue) {
  if (!Number.isFinite(hue)) return color;
  const c = [1, 3, 5].map((i) => parseInt(hued('#ff5050', hue).slice(i, i + 2), 16)), k = Math.max(...color) / Math.max(...c);
  return c.map((v) => v * k);
}
/** What glows in a lamp, turned to its light's hue: the bulb, the flame, the embers. */
function shine(n, hue) {
  if (!Number.isFinite(hue)) return;
  n.parts = n.parts.map((q) => { const m = typeof q.material === 'string' ? MATERIALS[q.material] : q.material; return m?.glow ? { ...q, material: { ...m, color: hued(m.color, hue), two: hued(m.two || m.color, hue) } } : q; });
  for (const kid of n.kids) shine(kid, hue);
}
/**
 * A maker of things that remembers what it has measured, since measuring one means building it. `row()` the person's Brick builder row,
 * `five()` the theme's five brick colors as #rrggbb, `sky()` the one outside now (sky.js skyFrom).
 * `get(t)` -> { node(id), size: [wide, high, deep] at size 1, light }, with `t.hue`, its light, and a clock's `t.time` as they are now: they do not change its size, so
 * it is not measured again, and a hue can go round all day. `light` is null when it is out. `wear(name, hue)` -> a material for a part. One whose pattern is a picture is
 * a plain color until the picture is made, and then `later()` is called: make the room again.
 */
export function createMaker({ row = () => null, five = () => PLAIN_FIVE, sky = () => null, later = () => {} } = {}) {
  const kept = new Map(), worn = new Map();
  function wear(name, hue) {
    if (!name) return undefined;
    if (Number.isFinite(hue)) {
      // The same pattern and shine in another color. A picture with colors of its own (`own`) gives them up for this one.
      const m = material(name), look = OWN.has(name) ? { pattern: m.pattern, fine: m.fine, shine: m.shine, metal: m.metal, glow: m.glow } : wear(name);
      return { ...look, own: false, color: hued(m.color, hue), two: hued(m.two, hue) };
    }
    if (OWN.has(name)) return name;
    if (!worn.has(name)) {
      const m = material(name);
      worn.set(name, { color: m.color, two: m.color, shine: m.shine, metal: m.metal, glow: m.glow || 0 });
      material3d(name).then((look) => { worn.set(name, look); if (look.tile) { kept.clear(); later(); } }).catch((err) => console.error('world things: a material', err));
    }
    return worn.get(name);
  }
  function raw(t, model) {
    const drawing = drawnIn(t.of, row()); if (drawing) return (name) => drawnNode({ name, drawing, hung: !!t.wall, later });
    if (model) return () => brickNode(model.build, { cell: CELL_M[model.kind] || CELL_M.own, mat: wear(t.mat, t.hue), smooth: t.look === 'smooth', holes: !t.look, five: five(), hue: !t.mat && Number.isFinite(t.hue) ? t.hue : null });
    const k = known(t.of), look = isMine(t.of) ? myModels.look(mineId(t.of)) : null;
    if (look) return (name) => node(name, { parts: look.parts });
    if (!k) return (name) => node(name, { parts: [part(box(0.3, 0.3, 0.3, 0.01), 'linen', [0, 0.15, 0])] });      // a model that was deleted, or is still being read: a plain box
    return (name) => k.make({ name, ...(k.wears && (t.mat || Number.isFinite(t.hue)) ? { [k.wears]: wear(t.mat || k.came, t.hue) } : {}), ...(k.light ? { lit: !t.off } : {}), ...(k.tells && Number.isFinite(t.time) ? { time: timeOf(t.time) } : {}), ...(k.own ? k.own(t, sky(), wear) : {}), ...(k.paper ? { later, look: t.look } : {}) });
  }
  return {
    wear, row,
    get(t) {
      const found = isBrick(t.of) ? modelOf(t.of, row()) : null, model = found?.build?.parts.length ? found : null;
      const mine = isMine(t.of) && !!myModels.look(mineId(t.of), later), drawn = drawnIn(t.of, row());
      const key = [t.of, mine, t.mat, t.look, model?.build.updated || 0, !!model, model ? five() : '', !!t.wall, drawn?.box.join() || '', ...(known(t.of)?.own ? [t.shape, t.cloth, t.view, t.view ? '' : JSON.stringify(sky())] : [])].join('|');
      let got = kept.get(key);
      if (!got) {
        const make = raw({ ...t, hue: undefined, lighthue: undefined, time: undefined, off: false }, model), b = boundsOf(make('x')), k = known(t.of), mid = (a) => -(b.lo[a] + b.hi[a]) / 2;
        // Things are made with their back or their middle at 0. Here every one turns about its own middle, and stands on the floor.
        // A brick model on a wall has its back at 0. Whether it is on one is asked of the thing: a brick picture that was stood on a floor before they could hang stays there.
        const off = k?.wall || (drawn && t.wall) ? [mid(0), mid(1), 0] : t.wall ? [mid(0), mid(1), -b.lo[2]] : [mid(0), mine || b.lo[1] > LIES ? -b.lo[1] : 0, mid(2)];
        got = { off, size: b.hi.map((v, a) => (k?.wide && a !== 1 ? k.wide[a / 2] : v - b.lo[a])), light: k?.light ? { ...k.light, at: k.light.at.map((v, a) => v + off[a]) } : null };
        kept.set(key, got);
      }
      const make = raw(t, model), bright = Number.isFinite(t.brightness) ? Math.min(1, Math.max(0, t.brightness)) : 1, lit = got.light && !t.off && bright > 0;
      return { size: got.size, light: lit ? { ...got.light, color: shone(got.light.color, t.lighthue).map((v) => v * bright) } : null,
        node: (id) => { const n = make(`${id}.it`); if (got.light) shine(n, t.lighthue); return node(id, { kids: [node('', { at: got.off, glow: got.light ? bright : 1, kids: [n] })] }); } };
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
/** Ten hues with a name each. Not even steps: people have more words between red and green than between green and blue. */
export const HUES = Object.freeze([[0, 'Red'], [25, 'Orange'], [48, 'Yellow'], [85, 'Lime'], [130, 'Green'], [175, 'Teal'], [200, 'Sky blue'], [225, 'Blue'], [270, 'Purple'], [325, 'Pink']].map(([h, label]) => Object.freeze({ id: String(h), label, color: hued('#b04a4a', h) })));
/** How a brick model is drawn. Mike, 2026-12-29: "because this is just being rendered for a game, just remove all the holes". `whole` still has each brick's
 *  edges, so it is plainly made of bricks; smooth has no edges either. Only a picture: the model is not changed, and prints as it did. */
export const BRICK_LOOKS = words([['', 'Bricks'], ['whole', 'Bricks with no holes'], ['smooth', 'Smooth']]);
export const DOOR_LOOKS = words([['panel', 'Paneled'], ['arch', 'Arched'], ['glass', 'Glass'], ['round', 'Low and round']]);
export const WINDOW_LOOKS = words([['square', 'Square'], ['arch', 'Arched'], ['round', 'Round'], ['tall', 'Tall']]);
