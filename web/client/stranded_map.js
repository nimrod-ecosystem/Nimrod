// stranded_map.js — THE CAMP OF STRANDED IN TIME, IN NIMROD BRICKS (row 2.881). A game from stranded.js in, brick_builder.js parts and a picture out. No DOM.
//
// Every building is plain bricks on the 40 mm grid, in the shape and colors of its time and place (stranded_buildings.js), drawn by brick_builder.js `buildSvg`: the same bricks as the Brick Builder,
// so one of them can be opened there later. The trees are three bricks each, since there can be more than a hundred (brick_models.js has bigger ones).
import { GRID, buildSvg, viewBounds, viewFrom, pointFrom, floorPoint, CORNER } from './brick_builder.js';
import { flatView } from './orbit3d.js';
import { esc } from './esc.js';
import { mulberry32 } from './rng.js';
import { STRANDED_BUILDINGS } from './stranded_buildings.js';
import { worldOf } from './stranded_world.js';
import { LAND, RIVER, ROAD, TREE, FIELD, MACHINE, placeOf, buildingIn, groundOf, inTheWay, goodSpot, standing, cutting, treeAt, nameIn, seasonName } from './stranded.js';

export const FLOOR = Object.freeze({ w: LAND.w * GRID, d: LAND.d * GRID });
const WATER = '#4f8fb8', WOOD = '#8a6238', STEEL = '#8d99a6', LIGHT = '#f2c14e';

/** A drawer of bricks: `put(x, y, z, wide, high, deep, color)` in cells from a corner; `flat` is a 10 mm plate. `turn`: a quarter round, x for z. */
function pile(id, { x: ox, z: oz, turn = 0 }, out) {
  let n = 0;
  const add = (part, x, y, z, w, h, d, colour) => out.push({ id: `${id}.${n++}`, part, w: (turn ? d : w) * GRID, l: (turn ? w : d) * GRID, h, x: (ox + (turn ? z : x)) * GRID, y: y * GRID, z: (oz + (turn ? x : z)) * GRID, rot: 0, colour });
  return { put: (x, y, z, w, h, d, colour) => add('brick', x, y, z, w, h * GRID, d, colour), flat: (x, z, w, d, colour) => add('baseplate', x, 0, z, w, 10, d, colour) };
}
const CROP = Object.freeze({ Spring: ['#7a5a3a', 0], Summer: ['#6f9a45', 1], Fall: ['#d8b13f', 1], Winter: ['#b8ab95', 0] });

/** What a building is painted with. */
const lookOf = (era, season) => ({ era: era.id, wall: era.colors[0], roof: era.colors[1], ground: era.colors[2], wood: WOOD, water: WATER, steel: STEEL, light: LIGHT, season });

/** The whole camp as parts. Pure. */
export function campParts(g) {
  const era = placeOf(g), [wall, roof, ground] = era.colors, out = [], season = seasonName(g), up = standing(g), falling = cutting(g), look = lookOf(paint(era), season);
  const land = pile('land', { x: 0, z: 0 }, out), roadZ = LAND.d - ROAD;
  land.flat(0, 0, RIVER, LAND.d, WATER);
  land.flat(RIVER, roadZ, LAND.w - RIVER, ROAD, roof);
  // Each tree is a little different, and the same one every time.
  const LEAF = { Winter: ['#dfe6e8', '#cfd9dc'], Fall: ['#c9853b', '#b9702f'] }[season] || ['#5d8a4a', '#4f7b40'];
  for (const i of up) {
    const r = mulberry32((g.seed + i * 7919) >>> 0), t = pile(`tree${i}`, treeAt(i), out), tall = 2 + Math.floor(r() * 2), leaf = LEAF[r() < 0.5 ? 0 : 1];
    t.put(1.5, 0, 1.5, 1, 1, 1, WOOD); t.put(0.5, 1, 0.5, 3, tall, 3, leaf); t.put(1, 1 + tall, 1, 2, 1, 2, leaf);
  }
  const field = pile('field', FIELD, out), [green, high] = CROP[season];
  for (let row = 0; row < 3; row++) { if (high && g.crop) field.put(0, 0, row * 2 + 1, 6, 1, 1, green); else field.flat(0, row * 2 + 1, 6, 1, green); }
  // The machine: a bright part for each quarter of it that is done.
  const m = pile('machine', MACHINE, out), done = Math.floor((g.parts / g.need) * 4);
  m.put(1, 0, 1, 4, 1, 4, STEEL); if (done > 0) m.put(1, 1, 1, 1, 3, 1, STEEL); if (done > 1) m.put(4, 1, 4, 1, 3, 1, STEEL); if (done > 2) m.put(2, 1, 2, 2, 2, 2, WATER); if (done > 3) m.put(2, 3, 2, 2, 1, 2, LIGHT);
  g.built.forEach((b, i) => STRANDED_BUILDINGS[b.look || b.id].draw(pile(`built${i}`, b, out), look));
  if (g.making) {
    const { w, d } = STRANDED_BUILDINGS[g.making.look || g.making.id], p = pile('making', g.making, out);
    p.flat(0, 0, w, d, wall); p.put(0, 0.25, 0, 1, 2, 1, WOOD); p.put(w - 1, 0.25, 0, 1, 2, 1, WOOD); p.put(2, 0.25, 1, 2, 1, 1, wall);
  }
  // The people, each where the work is: a body in one of the theme's colors and a bright head, so they can be found on a small map. Everybody
  // gets the nearest open ground to the work, with a cell between one and the next.
  const taken = [FIELD, MACHINE, ...g.built.map(groundOf), ...(g.making ? [groundOf(g.making)] : []), ...up.map(treeAt)];
  const stand = (job, i, by) => {
    let best = null;
    for (let z = Math.max(0, by.z - 6); z < Math.min(LAND.d, by.z + by.d + 6); z++) for (let x = Math.max(RIVER, by.x - 6); x < Math.min(LAND.w, by.x + by.w + 6); x++) {
      if (taken.some((t) => x < t.x + t.w && x >= t.x && z < t.z + t.d && z >= t.z)) continue;
      const far = Math.max(by.x - x - 1, x - by.x - by.w, 0) + Math.max(by.z - z - 1, z - by.z - by.d, 0) + Math.hypot(x - by.x - by.w / 2, z - by.z - by.d - 2) / 100;
      if (!best || far < best.far) best = { x, z, far };
    }
    if (!best) return;
    const { x, z } = best, y = z >= roadZ ? 0.25 : 0, p = pile(`who-${job}${i}`, { x, z }, out);      // the road is a 10 mm plate
    p.put(0, y, 0, 1, 1, 1, `theme${(i % 5) + 1}`); p.put(0, y + 1, 0, 1, 1, 1, LIGHT);
    taken.push({ x: x - 1, z: z - 1, w: 3, d: 3 });
  };
  const built = (look) => g.built.find((b) => (b.look || b.id) === look), shop = built('workshop'), farm = built('farm'), hall = built('hall'), at = { farm: (i) => (farm && i % 2 ? groundOf(farm) : FIELD), machine: () => MACHINE, build: () => (g.making ? groundOf(g.making) : null), gather: (i) => (falling[i] == null ? null : treeAt(falling[i])),
    craft: () => (shop ? groundOf(shop) : { x: 26, z: 25, w: 4, d: 1 }), study: () => (hall ? groundOf(hall) : { x: 34, z: 26, w: 2, d: 1 }) };
  for (const job of ['farm', 'machine', 'build', 'gather', 'craft', 'study']) for (let i = 0; i < g.jobs[job]; i++) { const by = at[job](i); if (by) stand(job, i, by); }
  return out;
}
/** The camp in words, for somebody who hears the page. Pure. */
export function campWords(g) {
  const built = g.built.map((b) => nameIn(g, b.id).toLowerCase());
  return `The camp in ${seasonName(g).toLowerCase()}, with a field, the ${worldOf(g).goal.name}, and ${standing(g).length} trees around it${built.length ? `. Built: ${built.join(', ')}` : ''}${g.making ? `. Being built: ${nameIn(g, g.making.id).toLowerCase()}` : ''}`;
}

// WHERE IT IS SEEN FROM is orbit3d.js's, the same as the Brick Builder's and the maps' (row 2.884): `see` is one of its flatViews, and `box` the part of the picture shown.
// buildSvg draws the sides that face the eye within one quarter turn, so past that the bricks are turned and not the eye, as the Brick Builder does (`viewFrom`). `campView` keeps
// both: itself for where things are, and `near` and `k` for drawing.
export function campView(turn, tilt) { const k = Math.floor(turn / 90) % 4; return { ...flatView(turn, tilt, CORNER.scale), k, near: flatView(turn - 90 * k, tilt, CORNER.scale) }; }
/** buildSvg from any side, in the same places on the picture as `see.project` says. */
function drawFrom(parts, { floor = null, see, box, title = '' }) {
  const k = see.k || 0; if (!k) return buildSvg(parts, { floor, sockets: false, rough: true, title, see: see.near || see, box });
  const seen = viewFrom(parts, FLOOR, k), [x, y] = see.near.project(...pointFrom([0, 0, 0], FLOOR, k));
  return buildSvg(seen.parts, { floor: floor && seen.floor, sockets: false, rough: true, title, see: see.near, box }).replace(/^(<svg[^>]*>)([\s\S]*)(<\/svg>)$/, `$1<g data-turned="${k}" transform="translate(${(-x).toFixed(2)} ${(-y).toFixed(2)})">$2</g>$3`);
}
/** A place, for `lookOf`: whose shapes its buildings have, and its own colors. */
const paint = (e) => ({ id: e.look, colors: e.colors });
export const CLOSE = 13;                 // cells each way from the middle, close up: the clearing and the trees round it. A guess at what reads well on a phone.
/** All the land, as a part of the picture. Pure. */
export const wholeBox = (see = CORNER) => viewBounds(FLOOR, [], 8 * GRID, see);
/** How much of the world the shorter side of a panel `w` by `h` shows when all the land fits in it, or, `close`, the ground close up. Pure. */
export function spanFor(w, h, close = false, see = CORNER) {
  const b = close ? viewBounds({ w: 2 * CLOSE * GRID, d: 2 * CLOSE * GRID }, [], 0, see) : wholeBox(see);
  return (Math.max(b.w / w, b.h / h) * Math.min(w, h)) / see.scale;
}
/** The picture. Pure. */
export const campSvg = (g, { see = CORNER, box = null } = {}) => drawFrom(campParts(g), { floor: FLOOR, title: campWords(g), see, box: box || wholeBox(see) });
export const boxText = (b) => [b.x, b.y, b.w, b.h].map((n) => n.toFixed(1)).join(' ');

const isoOf = (a, y = 0, see = CORNER) => [[a.x, a.z], [a.x + a.w, a.z], [a.x + a.w, a.z + a.d], [a.x, a.z + a.d]].map(([x, z]) => see.project(x * GRID, y, z * GRID).map((v) => v.toFixed(1)).join(','));
/** What is in the hand, over the picture: the building where it would go and the ground it needs, crossed out where it does not fit. `cut` draws only the ground.
 *  A picture of its own, so moving it does not draw the camp again. Pure. */
export function handSvg(g, hand, { see = CORNER, box = null, trees = standing(g) } = {}) {
  const v = boxText(box || wholeBox(see));
  const mark = g.mark ? `<polygon class="st-mark" points="${isoOf({ x: g.mark.x - 1, z: g.mark.z - 1, w: 2, d: 2 }, 5 * GRID, see).join(' ')}"/>` : '';
  if (!hand) return `<svg viewBox="${v}" aria-hidden="true">${mark}</svg>`;
  const pts = isoOf(groundOf(hand), 0, see), cut = hand.id === 'cut', bad = !cut && inTheWay(g, hand, trees), out = [];
  if (!cut) STRANDED_BUILDINGS[hand.look || hand.id].draw(pile('hand', hand, out), lookOf(paint(placeOf(g)), seasonName(g)));
  const body = out.length ? /<svg[^>]*>([\s\S]*)<\/svg>/.exec(drawFrom(out, { see, box: box || wholeBox(see) }))[1] : '';
  return `<svg viewBox="${v}" aria-hidden="true">${mark}<polygon class="st-ground${bad ? ' is-bad' : ''}" points="${pts.join(' ')}"/><g opacity="${bad ? 0.35 : 0.8}">${body}</g>${bad ? `<path class="st-cross" d="M${pts[0]}L${pts[2]}M${pts[1]}L${pts[3]}"/>` : ''}</svg>`;
}
/** Where something is when the middle of it is over a point of the picture. Pure. */
export function handAt(hand, sx, sy, see = CORNER) {
  const p = floorPoint(sx, sy, 0, see), a = groundOf(hand), fit = (v, most) => Math.max(0, Math.min(most, Math.round(v)));
  return { ...hand, x: fit(p.x / GRID - a.w / 2, LAND.w - a.w), z: fit(p.z / GRID - a.d / 2, LAND.d - a.d) };
}
const WAY = Object.freeze({ edge: 'That is off the land.', river: 'That is in the river.', road: 'That is on the road, and the neighbors use it.', field: 'The field is there.',
  building: 'Something is built there.', trees: 'There are trees in the way. They can be cut down first.' });
/** What there is to say about putting it there. Pure. */
export function spotWords(g, hand, trees = standing(g)) {
  if (hand.id === 'cut') return 'People gathering cut toward here, nearest trees first.';
  const no = inTheWay(g, hand, trees); if (no) return WAY[no] || `The ${worldOf(g).goal.name} is there.`;
  const likes = buildingIn(g, hand.id).likes, beside = likes === 'woods' ? 'trees' : `the ${likes === 'machine' ? worldOf(g).goal.name : likes}`;
  return goodSpot(g, hand, trees) ? `It fits, and it is beside ${beside}, so it goes up a season of work faster.` : `It fits. Beside ${beside} it would go up a season of work faster.`;
}

/** The whole camp from straight above, small and flat: trees, the river, the road, and what is built, numbered. Theme roles only, and a few shapes instead of hundreds of
 *  bricks, so it costs almost nothing beside the camp itself. Only to look at. Pure. */
export function planSvg(g) {
  const box = (cls, a, more = '') => `<rect class="${cls}" x="${a.x}" y="${a.z}" width="${a.w}" height="${a.d}"${more}/>`, up = [...g.built, ...(g.making ? [g.making] : [])];
  return `<svg class="st-plan" viewBox="0 0 ${LAND.w} ${LAND.d}" role="img" aria-label="The camp from above: ${standing(g).length} trees, and ${up.length} built or being built.">`
    + box('st-p-land', { x: 0, z: 0, w: LAND.w, d: LAND.d }) + box('st-p-river', { x: 0, z: 0, w: RIVER, d: LAND.d }) + box('st-p-road', { x: RIVER, z: LAND.d - ROAD, w: LAND.w - RIVER, d: ROAD })
    + standing(g).map((i) => { const a = treeAt(i); return `<circle class="st-p-tree" cx="${a.x + a.w / 2}" cy="${a.z + a.d / 2}" r="1.4"/>`; }).join('')
    + box('st-p-field', FIELD) + `<text x="${FIELD.x + FIELD.w / 2}" y="${FIELD.z + FIELD.d / 2}">Field</text>` + box('st-p-made', MACHINE) + `<text x="${MACHINE.x + MACHINE.w / 2}" y="${MACHINE.z + MACHINE.d / 2}">${esc(worldOf(g).goal.label)}</text>`
    + up.map((b, i) => { const a = groundOf(b); return box('st-p-made', a, b === g.making ? ' stroke-dasharray="1 .6"' : '') + `<text class="st-p-n" x="${a.x + a.w / 2}" y="${a.z + a.d / 2}">${i + 1}</text>`; }).join('') + '</svg>';
}
