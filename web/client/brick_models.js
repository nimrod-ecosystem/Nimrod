// brick_models.js — MODELS ANY GAME CAN USE: OURS AND A PERSON'S OWN, AND THE PLAIN WORDS AN AI BUILDS WITH. No DOM.
//
// Mike, 2026-12-25: "It would be nice to get AI doing that as well. So it could do things like take Nimrod bricks and make a
// shelf, make a chair, make a boat, make a house ... And then we could have those as like base models of the games ... I
// don't think it has to be exclusively that ... We could also have like real chairs and real things."
//
// *** FOR A GAME, THREE CALLS. ***
//   modelsFor({ row, kinds })   every model there is: [{ id, name, kind, own, build }]. `row` is the person's shared builder
//                               row (ctx.makeState('brick_builder').get()), left out for ours only.
//   modelById(id, row)          one of them, or null.
//   modelSvg(build, { side })   its picture, from any of four sides, in the theme's brick colors.
// A model is a brick_builder.js build, so everything there works on it: a room draws it, the printing list counts it.
//
// *** A PLAN: HOW AN AI (OR A PERSON) WRITES A MODEL DOWN. *** One brick a line, in whole cells of 40 mm:
//   name: A bench
//   brick x y z wide high deep color      x to the right, y up, z toward the front, color 1 to 5 or #rrggbb
// FOR this and not the builder's own JSON: it is a quarter of the length, a line that is wrong spoils one brick and not the
// file, and every number means what it says. A brick is any size, so bricks alone can make any blocky shape, and bricks are all an AI is told
// about (`planWords`): the thin parts stand off the grid, which is where an AI's sums go wrong.
//
// *** AND THE THIN PARTS, for a person and for our own models (2026-12-29). *** Still in cells:
//   plate x y z wide deep color [5 or 10]        lying flat; 5 mm thick unless it says 10
//   wall x y z wide high side color [5 or 10]    a plate standing up, just OUTSIDE the cells it is beside; side: back, front, left, right.
//                                                `wide` goes along the wall. Outside, because that is where the holes of a bracket meet it
//   bracket x y z long side color [top]           an L bracket on the floor of those cells, against that side's wall;
//                                                with `top` after the color it hangs under the roof of those cells, for the top of a wall
//   box x y z wide high deep color [up]          an open box, and which way it opens: up, down, back, front, left, right
//   part kind x y z w l h tip rot color          anything else, ALL IN MM, as brick_builder.js keeps it: part corner3 40 5 40 40 40 40 0 0 2
//   merge                                        by itself on a line: the whole model prints as one piece, with no dowels
//   hangs 1.6                                    by itself on a line: in a room it goes on a wall, its back to it, its middle 1.6 meters up
// WHY `hangs` IS A HEIGHT IN METERS and the rest is cells: it is where the thing goes in a room, not a size of it, and it is World Builder's own
// rule for what goes on a wall (world_things.js THINGS: `wall`, `up`). The parts do not change: on the builder's table it stands on its lowest edge.
// A height in cells can have millimeters added: 2+5 is two cells and 5 mm. Or it is the word `on`: on top of whatever the lines before it
// put there, so nobody adds up plates (inside a box, say the height: `on` is on its roof). A wall that is `on` starts level with the floor beside it, where its bracket's holes meet it.
// Walls as long as the floor's sides leave a gap 5 mm square at each outside corner, as the printed ones do.
// `planPen()` is the same words as functions, for a file that works its model out: pen.wall(0, '0+5', 0, 4, 2, 'back', 1).
//
// *** NOTHING IS TAKEN ON TRUST (`readPlan`). *** Every line is checked: is it a brick, is it whole cells, does it share
// space with one before it, is it held up. A brick that fails is left out AND SAID, in words that can be given back to the AI
// (`fixWords`). What comes out always stands: a brick held only by its side is held `to` its neighbor, as a snapped one is.

import { PLANS } from './brick_model_plans.js';
import { GRID, FLOOR_MAX, MAX_PARTS, COLOURS, newId, cleanName, normalizeBuild, normalizeColour, normalizePart, restingY, settle, jointsOf, footprint, worldBoxes, specOf, viewFrom, buildSvg } from './brick_builder.js';
import { PART_IDS, THICKNESSES } from './brick_parts.js';
import { tagged } from './model_tags.js';

/** The longest side of a brick in OUR models and what the guide asks for, in cells: 240 mm, which fits a 256 mm build plate. */
export const PLAN_LONGEST = 6;
/** The shared row a person's own models are in, and how each one's key starts (modules/brickbuilder.js keeps them there). */
export const SHARED_KEY = 'brick_builder';
export const BUILD_PREFIX = 'build_';

// ---- holding a model together ------------------------------------------------------------------------------------------
const same = (a, b) => a.every((p, i) => p.x === b[i].x && p.y === b[i].y && p.z === b[i].z);

/** Whether some of part `a` lies right on top of part `b`. */
const restsOn = (a, b) => worldBoxes(a).some((m) => worldBoxes(b).some((q) => m.y0 === q.y1 && m.x0 < q.x1 && q.x0 < m.x1 && m.z0 < q.z1 && q.z0 < m.z1));

/**
 * Parts at the heights they were given, held so they stay there: { parts, loose }. If they stand by themselves nothing is
 * changed. If not, each is held to a part it joins, starting from the ones on the floor, so the model is one thing.
 * `loose` has the ids of parts that nothing holds. Pure.
 */
export function holdUp(list) {
  const plain = list.map(({ to: _to, ...p }) => p);
  if (same(plain, settle(plain))) return { parts: plain, loose: [] };
  const beside = new Map(plain.map((p) => [p.id, []]));
  for (const j of jointsOf(plain)) { beside.get(j.a).push(j.b); beside.get(j.b).push(j.a); }
  const holder = new Map(plain.filter((p) => p.y === 0).map((p) => [p.id, null]));
  const todo = [...holder.keys()];
  const flood = () => { while (todo.length) { const id = todo.shift(); for (const n of beside.get(id)) if (!holder.has(n)) { holder.set(n, id); todo.push(n); } } };
  flood();
  // What only rests on the rest (a plate on a box's rim, where there are no holes) stands by itself, and may hold others in turn.
  for (let p; (p = plain.find((q) => !holder.has(q.id) && plain.some((o) => holder.has(o.id) && restsOn(q, o))));) { holder.set(p.id, null); todo.push(p.id); flood(); }
  const parts = plain.filter((p) => holder.has(p.id)).map((p) => (holder.get(p.id) ? { ...p, to: holder.get(p.id) } : p));
  return { parts, loose: plain.filter((p) => !holder.has(p.id)).map((p) => p.id) };
}
/** Whether a model stands with nothing held by its side: what a game that puts parts down from above can use. Pure. */
export function standsAlone(build) {
  const plain = build.parts.map(({ to: _to, ...p }) => p);
  return same(plain, settle(plain));
}

// ---- reading a plan ------------------------------------------------------------------------------------------------------
const colourFrom = (w) => (/^[1-5]$/.test(w) ? COLOURS[w - 1] : /^#[0-9a-f]{6}$/i.test(w || '') ? w.toLowerCase() : null);
const hits = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1 && a.z0 < b.z1 && b.z0 < a.z1;
/** Whether two boxes have some of a face against each other. */
const meets = (a, b) => { const o = ['x', 'y', 'z'].map((k) => Math.min(a[`${k}1`], b[`${k}1`]) - Math.max(a[`${k}0`], b[`${k}0`])); return o.filter((v) => v > 0).length === 2 && o.includes(0); };

const SIDES = Object.freeze({ back: 0, right: 1, front: 2, left: 3 });       // the quarter turns that put an L bracket's upright there
const OPENS = Object.freeze({ up: 0, back: 1, down: 2, front: 3, left: 4, right: 5 });   // the tip that turns an open box that way
const whole = (v) => /^-?\d+$/.test(String(v));
/** A height in mm: '2' is two cells, '2+5' two cells and 5 mm. NaN when it is neither. */
const heightOf = (v) => { const m = /^(-?\d+)(?:\+(\d+))?$/.exec(String(v)); return m ? Number(m[1]) * GRID + Number(m[2] || 0) : NaN; };
const heightWord = (mm) => { const c = Math.floor(mm / GRID); return mm === c * GRID ? `${c}` : `${c}+${mm - c * GRID}`; };

/**
 * One line of a plan as a part of the builder's: { part }, with no id and wherever it was put (below 0 too), or { why }, what is wrong
 * with it in words that go after the line. `word` is the line's first, `args` the rest, `before` the parts already there (for `on`). The
 * one place a word becomes a part. Pure.
 */
export function wordPart(word, args, before = []) {
  const a = args.map(String);
  if (word !== 'part' && /^on$/i.test(a[1] || '')) {
    const { part, why } = wordPart(word, [a[0], '0', ...a.slice(2)]);
    if (why) return { why };
    if (part.part === 'lbracket' && part.tip) return { why: 'hangs from what is over it, so say its height.' };
    if (word !== 'wall') return { part: { ...part, y: restingY({ ...part, id: '?' }, before) } };
    // A wall is outside the floor's edge: it is level with what is in the cells beside it, the brackets that hold it left out.
    const { part: beside } = /^(back|front)$/i.test(a[5]) ? wordPart('plate', [a[0], 0, a[2], a[3], 1, 1]) : wordPart('plate', [a[0], 0, a[2], 1, a[3], 1]);
    return { part: { ...part, y: restingY({ ...beside, id: '?' }, before.filter((p) => p.part !== 'lbracket' && p.part !== 'corner3')) } };
  }
  const need = (n, names) => (a.slice(0, n).every((v, i) => (i === 1 ? !Number.isNaN(heightOf(v)) : whole(v))) && a.length >= n ? '' : `needs ${names}.`);
  const small = (from, to) => a.slice(from, to).some((v) => Number(v) < 1);
  const made = (part, w, l, h, x, y, z, tip, rot, colour) => {
    const p = { part, w, l, h, x, y, z, rot, colour };
    if (tip) p.tip = tip;
    if (specOf(p).dims.join() !== [w, l, h].join()) return { why: `is not a size that part comes in: the nearest is ${specOf(p).dims.join(' x ')} mm.` };
    if (x % GRID || z % GRID) p.fine = 1;
    return { part: p };
  };
  const thick = (v) => (v === undefined || !/^\d+$/.test(v) ? 5 : Number(v));
  const cell = (i) => Number(a[i]) * GRID;
  if (word === 'brick') {
    const why = need(6, 'six whole numbers: x y z wide high deep'); if (why) return { why };
    if (small(3, 6)) return { why: 'has a side smaller than 1.' };
    return made('brick', cell(3), cell(5), cell(4), cell(0), heightOf(a[1]), cell(2), 0, 0, colourFrom(a[6]) || COLOURS[0]);
  }
  if (word === 'plate' || word === 'wall') {
    const wall = word === 'wall'; const side = a[5]?.toLowerCase();
    const why = need(5, wall ? 'x y z wide high, a side, and a color' : 'x y z wide deep and a color'); if (why) return { why };
    if (small(3, 5)) return { why: 'has a side smaller than 1.' };
    if (wall && !(side in SIDES)) return { why: 'needs a side: back, front, left, or right.' };
    const t = thick(a[wall ? 7 : 6]);
    if (!THICKNESSES.includes(t)) return { why: `is ${THICKNESSES.join(' or ')} mm thick, not ${t}.` };
    const c = colourFrom(a[wall ? 6 : 5]) || COLOURS[0]; const [x, y, z] = [cell(0), heightOf(a[1]), cell(2)];
    if (!wall) return made('baseplate', cell(3), cell(4), t, x, y, z, 0, 0, c);
    return made('baseplate', cell(3), cell(4), t, side === 'left' ? x - t : side === 'right' ? x + GRID : x, y, side === 'back' ? z - t : side === 'front' ? z + GRID : z, 1, SIDES[side] % 2, c);
  }
  if (word === 'bracket') {
    const side = a[4]?.toLowerCase(); const why = need(4, 'x y z long, a side, and a color'); if (why) return { why };
    if (small(3, 4)) return { why: 'has a side smaller than 1.' };
    if (!(side in SIDES)) return { why: 'needs a side: back, front, left, or right.' };
    const top = /^top$/i.test(a[6] || '');       // upside down is tip 2, which also swaps front and back, so it takes two more quarter turns
    return made('lbracket', cell(3), GRID, GRID, cell(0), heightOf(a[1]), cell(2), top ? 2 : 0, (SIDES[side] + (top ? 2 : 0)) % 4, colourFrom(a[5]) || COLOURS[0]);
  }
  if (word === 'box') {
    const way = (a[7] || 'up').toLowerCase(); const why = need(6, 'x y z wide high deep and a color'); if (why) return { why };
    if (small(3, 6)) return { why: 'has a side smaller than 1.' };
    if (!(way in OPENS)) return { why: 'opens up, down, back, front, left, or right.' };
    const [w, h, d] = [cell(3), cell(4), cell(5)];
    const [bw, bl, bh] = way === 'up' || way === 'down' ? [w, d, h] : way === 'back' || way === 'front' ? [w, h, d] : [h, d, w];
    return made('box4', bw, bl, bh, cell(0), heightOf(a[1]), cell(2), OPENS[way], 0, colourFrom(a[6]) || COLOURS[0]);
  }
  if (word === 'part') {
    if (!PART_IDS.includes(a[0])) return { why: `is not a kind of part. The kinds are ${PART_IDS.join(', ')}.` };
    const n = a.slice(1, 9);
    if (n.length < 8 || !n.every(whole)) return { why: 'needs a kind and eight whole numbers: x y z w l h in mm, tip, and rot.' };
    const [x, y, z, w, l, h, tip, rot] = n.map(Number);
    if (tip < 0 || tip > 5 || rot < 0 || rot > 3) return { why: 'has a tip that is not 0 to 5, or a rot that is not 0 to 3.' };
    return made(a[0], w, l, h, x, y, z, tip, rot, colourFrom(a[9]) || COLOURS[0]);
  }
  return { why: 'is not a word a plan has.' };
}
const WORDS = Object.freeze(['brick', 'plate', 'wall', 'bracket', 'box', 'part']);
/**
 * The same words as functions, for a file that works its model out: each takes what its line takes and adds the part to `parts`, with an
 * id. One that cannot be made throws, since that is a mistake in the file. `parts` may stand below 0 (a wall at the edge): `buildFrom`
 * has a cell of room all round for it. `id` starts each part's id.
 */
export function planPen({ id = 'p' } = {}) {
  const parts = [];
  return Object.freeze({ parts, ...Object.fromEntries(WORDS.map((w) => [w, (...args) => {
    const { part, why } = wordPart(w, args, parts);
    if (why) throw new Error(`${w} ${args.join(' ')} ${why}`);
    parts.push({ id: `${id}${parts.length + 1}`, ...part });
  }])) });
}

/**
 * A plan's text as a model: { build, problems, notes }. `build` is null when no part could be read; `problems` is a list of plain
 * sentences, empty when every line was good. Words round the plan (an AI's "Here is your boat:") are passed over: a line that begins
 * with one of the other words counts only with three numbers in it, since "Part of the wall is ..." is a sentence.
 * `hangs` is how high its middle goes on a wall, in meters, or null for a thing that stands on the floor.
 * `notes` is not mistakes: a sentence for each piece that no dowel can join to the rest, as a lid on an open box's rim, which has no holes. Pure.
 */
export function readPlan(text, { name = 'A model' } = {}) {
  const problems = []; const got = [];
  let title = '', one = false, hangs = null;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.replace(/^[\s>*`-]+|[\s`]+$/g, '').replace(/\s*(\/\/|# ).*$/, '');
    const named = /^name\s*[:=]\s*(.+)$/i.exec(line);
    if (named) { title = title || named[1]; continue; }
    if (/^merge$/i.test(line)) { one = true; continue; }
    const high = /^hangs\s+(-?\d+(?:\.\d+)?)$/i.exec(line);
    if (high) { if (Number(high[1]) > 0) hangs = Number(high[1]); else problems.push(`"${line}" needs a height above the floor, in meters.`); continue; }
    const word = /^(brick|plate|wall|bracket|box|part)\b/i.exec(line)?.[1].toLowerCase();
    if (!word) continue;
    const args = line.slice(word.length).split(/[\s,;]+/).filter(Boolean);
    if (word !== 'brick' && args.filter((v) => /^(-?\d+(\+\d+)?|on)$/i.test(v)).length < 3) continue;
    const { part, why } = wordPart(word, args, got.map((g) => g.part));
    if (why) { problems.push(`"${line}" ${why}`); continue; }
    if (got.length >= MAX_PARTS) { problems.push(`Only the first ${MAX_PARTS} bricks were used.`); break; }
    const boxes = worldBoxes(part);
    const on = got.find((o) => o.boxes.some((q) => boxes.some((b) => hits(b, q))));
    if (on) { problems.push(`"${line}" is in the same space as "${on.line}".`); continue; }
    got.push({ part, boxes, line });
  }
  if (!got.length) return { build: null, hangs, notes: [], problems: problems.length ? problems : ['There are no "brick" lines in it.'] };
  // Any corner may be 0, 0, 0 in a plan: here it is the back left one, on the floor. Across and back it moves by whole cells, so the holes stay on the grid.
  const every = got.flatMap((g) => g.boxes);
  const least = (k) => Math.min(...every.map((b) => b[k]));
  const low = [Math.floor(least('x0') / GRID) * GRID, least('y0'), Math.floor(least('z0') / GRID) * GRID];
  const far = Math.ceil(Math.max(...every.map((b) => Math.max(b.x1 - low[0], b.y1 - low[1], b.z1 - low[2]))) / GRID);
  if (far > FLOOR_MAX) return { build: null, hangs, notes: [], problems: [`It is ${far} long, and ${FLOOR_MAX} is the most there is room for.`] };
  const lineOf = (id) => got[Number(id.slice(1)) - 1].line;
  let parts = got.map(({ part: p }, i) => ({ id: `p${i + 1}`, ...p, x: p.x - low[0], y: p.y - low[1], z: p.z - low[2], ...(one && got.length > 1 ? { one: 'm1' } : null) }));
  if (one) {      // one solid piece needs no holes in line, only to touch
    const at = parts.map((p) => worldBoxes(p)); const has = new Set(parts.flatMap((p, i) => (p.y === 0 ? [i] : [])));
    for (const i of has) at.forEach((q, j) => { if (!has.has(j) && q.some((b) => at[i].some((c) => meets(b, c)))) has.add(j); });
    parts = parts.filter((p, i) => { if (!has.has(i)) problems.push(`"${lineOf(p.id)}" touches nothing that reaches the floor.`); return has.has(i); });
  }
  const held = holdUp(parts);
  for (const id of held.loose) problems.push(`"${lineOf(id)}" touches nothing that reaches the floor.`);
  const build = buildFrom(held.parts, title || name);
  for (const p of build.parts) if (p.y !== held.parts.find((q) => q.id === p.id).y) problems.push(`"${lineOf(p.id)}" does not stay at that height.`);
  return { build, problems, hangs, notes: apart(build.parts).map((list) => `"${lineOf(list[0].id)}" is a separate piece: no hole of it meets the rest.`) };
}
/** The pieces of a model that no dowel can join to its biggest one: [[part]]. Pure. */
function apart(parts) {
  const root = new Map(parts.map((p) => [p.id, p.id])); const find = (k) => { while (root.get(k) !== k) k = root.get(k); return k; };
  for (const j of jointsOf(parts)) root.set(find(j.a), find(j.b));
  const one = parts.find((p) => p.one); if (one) for (const p of parts) if (p.one === one.one) root.set(find(p.id), find(one.id));
  const sets = new Map(); for (const p of parts) { const k = find(p.id); if (!sets.has(k)) sets.set(k, []); sets.get(k).push(p); }
  return [...sets.values()].sort((a, b) => b.length - a.length).slice(1);
}
/** Parts from the corner as a build of its own, a cell of floor all round. */
export function buildFrom(parts, name) {
  const out = parts.map((p) => ({ ...p, x: p.x + GRID, z: p.z + GRID }));
  const need = (k, s) => Math.max(...out.map((p) => p[k] + footprint(p)[s])) + GRID;
  return normalizeBuild({ id: newId(), name: cleanName(name), floor: { w: need('x', 'w'), d: need('z', 'd') }, parts: out });
}
/** The ways the short words could say part `p`, from the box it takes up: each a word and what goes with it, without the color. */
function* shortWords(p) {
  const all = worldBoxes(p); const lo = (k) => Math.min(...all.map((b) => b[`${k}0`])), hi = (k) => Math.max(...all.map((b) => b[`${k}1`]));
  const [x, z] = [lo('x') / GRID, lo('z') / GRID]; const y = heightWord(lo('y')); const [w, h, d] = ['x', 'y', 'z'].map((k) => (hi(k) - lo(k)) / GRID);
  const { dims } = specOf(p); const t = dims[2]; const thick = t === 5 ? [] : [t];
  if (p.part === 'brick') yield ['brick', [x, y, z, w, h, d], []];
  if (p.part === 'baseplate') {
    yield ['plate', [x, y, z, w, d], thick];
    yield ['wall', [x, y, (lo('z') + t) / GRID, w, h, 'back'], thick]; yield ['wall', [x, y, z - 1, w, h, 'front'], thick];
    yield ['wall', [(lo('x') + t) / GRID, y, z, d, h, 'left'], thick]; yield ['wall', [x - 1, y, z, d, h, 'right'], thick];
  }
  if (p.part === 'lbracket') for (const side of Object.keys(SIDES)) for (const end of [[], ['top']]) yield ['bracket', [x, y, z, dims[0] / GRID, side], end];
  if (p.part === 'box4') for (const way of Object.keys(OPENS)) yield ['box', [x, y, z, w, h, d], way === 'up' ? [] : [way]];
}
/** What a part is and where, whichever way round that is said: two the same are the same thing in the same place. */
const placeOf = (p) => `${p.part} ${worldBoxes(p).map((b) => ['x0', 'y0', 'z0', 'x1', 'y1', 'z1'].map((k) => b[k]).join()).sort().join(' ')}`;
/**
 * A model written as a plan: the short words where they say a part exactly, a `part` line where they do not. Null when it has something no
 * line can say: a road, a group, or a merged piece that is only some of it. Which part holds which is worked out again on reading. Pure.
 */
export function writePlan(build) {
  const merged = build.parts.length > 1 && build.parts.every((p) => p.one && p.one === build.parts[0].one);
  if (build.parts.some((p) => p.road || p.grp || (p.one && !merged))) return null;
  const lines = build.parts.map((p) => {
    const c = COLOURS.indexOf(normalizeColour(p.colour)); const colour = c >= 0 ? c + 1 : p.colour; const mine = placeOf(p);
    for (const [word, args, end] of shortWords(p)) {
      const got = wordPart(word, [...args, colour, ...end]);
      if (got.part && placeOf(got.part) === mine) return [word, ...args, colour, ...end].join(' ');
    }
    const q = normalizePart(p);
    return `part ${[q.part, q.x, q.y, q.z, q.w, q.l, q.h, q.tip || 0, q.rot, colour].join(' ')}`;
  });
  return `name: ${build.name}\n${lines.join('\n')}\n${merged ? 'merge\n' : ''}`;
}

// ---- asking an AI --------------------------------------------------------------------------------------------------------
export const PLAN_EXAMPLE = 'name: A bench\nbrick 0 0 0 1 2 2 2\nbrick 4 0 0 1 2 2 2\nbrick 0 2 0 5 1 2 4';
/** What to tell any AI, so that its answer is a plan. `thing`: "a rowing boat". PURE. */
export function planWords(thing, { most = 40 } = {}) {
  const what = String(thing ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || 'a small house';
  return `Build this from bricks: ${what}

Answer with a plan only, in this form:
name: <what it is>
brick <x> <y> <z> <wide> <high> <deep> <color>

Rules:
- A brick is a solid box. x goes right, y goes up, z comes toward the front. x y z is the brick's lowest back left corner.
- All numbers are whole. y = 0 is the floor. A brick from y = 0 that is 2 high has its top at y = 2, so the next one on it starts at y = 2.
- No two bricks may share any space.
- Every brick stands on the floor, or its face touches the face of another brick. Nothing floats.
- No side is longer than ${PLAN_LONGEST}. Use several bricks for something longer.
- Colors are numbers from 1 to 5. Use a different one for each kind of part.
- Use between 5 and ${most} bricks, and make it easy to tell what it is: get its outline right first, then add two or three details.

An example, a bench with two legs and a seat:
${PLAN_EXAMPLE}`;
}
/** What to tell it when its plan had mistakes. PURE. */
export const fixWords = (problems) => `Some bricks could not be used:\n${problems.slice(0, 12).map((p) => `- ${p}`).join('\n')}\nWrite the whole plan again with these put right. Answer with the plan only.`;

/**
 * Ask an AI for a model (`ai`: ai.js createAI, the person's own). A plan with mistakes goes back to it once with what was
 * wrong; the better of the two is kept. { ok, build, problems, model } or { ok: false, reason, cancelled }.
 * ONE more try, argued: a small model on a home computer can take minutes to answer, and a second list of mistakes
 * seldom helps it more than the first did.
 */
export async function askForModel(ai, thing, { signal, tries = 2 } = {}) {
  const talk = [{ role: 'user', content: planWords(thing) }];
  let best = null;
  for (let i = 0; i < tries; i++) {
    const r = await ai.chat(talk, { signal, maxTokens: 2000, temperature: 0.4 });
    if (!r.ok) return best || { ok: false, reason: r.reason, cancelled: !!r.cancelled };
    const got = readPlan(r.text, { name: thing });
    if (got.build && (!best || got.problems.length < best.problems.length)) best = { ok: true, ...got, model: r.model };
    if (got.build && !got.problems.length) break;
    talk.push({ role: 'assistant', content: r.text }, { role: 'user', content: fixWords(got.problems) });
  }
  return best || { ok: false, reason: 'It did not answer with a plan of bricks. Try fewer words, or another AI.' };
}

// ---- our own models ------------------------------------------------------------------------------------------------------
// The plans are in brick_model_plans.js, so a new model is a few lines there. dev/brick_models_test.html reads each one: no mistakes, no
// brick too big to print, one piece.
// One that hangs has `wall: { up }`, the same as world_things.js forWall() answers for a smooth one. FOR it on the model and not on the build: a build
// is parts, and what the Brick builder saves keeps only what it knows. AGAINST: a person's own copy of our picture stands on the floor again.
export const KINDS = Object.freeze({ furniture: 'Furniture', building: 'Buildings', travel: 'Things that go', living: 'Animals and plants' });
const made = new Map();
function ours(id) {
  if (!made.has(id)) {
    const row = PLANS.find((p) => p[0] === id);
    if (!row) return null;
    const plan = readPlan(row[2]), build = tagged(plan.build, row[3]);
    build.id = `base-${id}`;
    made.set(id, Object.freeze({ id: build.id, name: build.name, kind: row[1], own: false, ...(plan.hangs ? { wall: Object.freeze({ up: plan.hangs }) } : {}), build }));
  }
  const m = made.get(id);
  return { ...m, build: structuredClone(m.build) };    // a copy: a game may paint it or move it
}
export const BASE_IDS = Object.freeze(PLANS.map((p) => p[0]));
export const basePlan = (id) => PLANS.find((p) => p[0] === id)?.[2] || null;

/** The models in a person's shared builder row, newest first. Pure. */
export function ownModels(row) {
  return Object.entries(row || {}).filter(([k, v]) => k.startsWith(BUILD_PREFIX) && v && typeof v === 'object')
    .map(([, v]) => normalizeBuild(v)).filter((b) => b?.parts.length)
    .sort((a, b) => (b.updated - a.updated) || a.name.localeCompare(b.name))
    .map((build) => ({ id: build.id, name: build.name, kind: 'own', own: true, build }));
}
/** Every model a game can use: the person's own (when `row` is given), then ours. `kinds`: only these of ours. Pure. */
export const modelsFor = ({ row = null, kinds = null } = {}) => [...ownModels(row), ...BASE_IDS.map(ours).filter((m) => !kinds || kinds.includes(m.kind))];
/** One model by its id: ours are 'base-chair'. Null when there is none (a person deleted it): show something else. Pure. */
export function modelById(id, row = null) {
  const s = String(id ?? '');
  return s.startsWith('base-') ? ours(s.slice(5)) : ownModels(row).find((m) => m.id === s) || null;
}
/** A model's picture as SVG text, seen from side 0 to 3, with no floor under it unless asked. Pure. */
export function modelSvg(build, { side = 0, sockets = true, floor = false, title = build.name } = {}) {
  const v = viewFrom(build.parts, build.floor, side);
  return buildSvg(v.parts, { floor: floor ? v.floor : null, sockets, title });
}
