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
// file, and every number means what it says. AGAINST: only plain bricks, no thin plates or brackets. A brick is any size, so
// it can make any blocky shape; the thin parts stand off the grid, which is where an AI's sums go wrong.
//
// *** NOTHING IS TAKEN ON TRUST (`readPlan`). *** Every line is checked: is it a brick, is it whole cells, does it share
// space with one before it, is it held up. A brick that fails is left out AND SAID, in words that can be given back to the AI
// (`fixWords`). What comes out always stands: a brick held only by its side is held `to` its neighbor, as a snapped one is.

import { tagged } from './model_tags.js';
import { GRID, FLOOR_MAX, MAX_PARTS, COLOURS, newId, cleanName, normalizeBuild, settle, jointsOf, footprint, worldBoxes, viewFrom, buildSvg } from './brick_builder.js';

/** The longest side of a brick in OUR models and what the guide asks for, in cells: 240 mm, which fits a 256 mm build plate. */
export const PLAN_LONGEST = 6;
/** The shared row a person's own models are in, and how each one's key starts (modules/brickbuilder.js keeps them there). */
export const SHARED_KEY = 'brick_builder';
export const BUILD_PREFIX = 'build_';

// ---- holding a model together ------------------------------------------------------------------------------------------
const same = (a, b) => a.every((p, i) => p.x === b[i].x && p.y === b[i].y && p.z === b[i].z);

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
  while (todo.length) {
    const id = todo.shift();
    for (const n of beside.get(id)) if (!holder.has(n)) { holder.set(n, id); todo.push(n); }
  }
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
const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h && a.z < b.z + b.d && b.z < a.z + a.d;

/**
 * A plan's text as a model: { build, problems }. `build` is null when no brick could be read; `problems` is a list of plain
 * sentences, empty when every line was good. Words round the plan (an AI's "Here is your boat:") are passed over. Pure.
 */
export function readPlan(text, { name = 'A model' } = {}) {
  const problems = []; const bricks = [];
  let title = '';
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.replace(/^[\s>*`-]+|[\s`]+$/g, '').replace(/\s*(\/\/|# ).*$/, '');
    const named = /^name\s*[:=]\s*(.+)$/i.exec(line);
    if (named) { title = title || named[1]; continue; }
    if (!/^brick\b/i.test(line)) continue;
    const words = line.slice(5).split(/[\s,;]+/).filter(Boolean);
    const n = words.slice(0, 6).map(Number);
    if (n.length < 6 || n.some((v) => !Number.isInteger(v))) { problems.push(`"${line}" needs six whole numbers: x y z wide high deep.`); continue; }
    const [x, y, z, w, h, d] = n;
    if (w < 1 || h < 1 || d < 1) { problems.push(`"${line}" has a side smaller than 1.`); continue; }
    if (bricks.length >= MAX_PARTS) { problems.push(`Only the first ${MAX_PARTS} bricks were used.`); break; }
    const b = { x, y, z, w, h, d, line, colour: colourFrom(words[6]) || COLOURS[0] };
    const on = bricks.find((o) => hits(b, o));
    if (on) { problems.push(`"${line}" is in the same space as "${on.line}".`); continue; }
    bricks.push(b);
  }
  if (!bricks.length) return { build: null, problems: problems.length ? problems : ['There are no "brick" lines in it.'] };
  // Any corner may be 0, 0, 0 in a plan: here it is the back left one, on the floor.
  const low = ['x', 'y', 'z'].map((k) => Math.min(...bricks.map((b) => b[k])));
  const far = Math.max(...bricks.map((b) => Math.max(b.x + b.w - low[0], b.y + b.h - low[1], b.z + b.d - low[2])));
  if (far > FLOOR_MAX) return { build: null, problems: [`It is ${far} long, and ${FLOOR_MAX} is the most there is room for.`] };
  const parts = bricks.map((b, i) => ({ id: `p${i + 1}`, part: 'brick', w: b.w * GRID, l: b.d * GRID, h: b.h * GRID,
    x: (b.x - low[0]) * GRID, y: (b.y - low[1]) * GRID, z: (b.z - low[2]) * GRID, rot: 0, colour: b.colour }));
  const held = holdUp(parts);
  for (const id of held.loose) problems.push(`"${bricks[Number(id.slice(1)) - 1].line}" touches nothing that reaches the floor.`);
  return { build: buildFrom(held.parts, title || name), problems };
}
/** Parts from the corner as a build of its own, a cell of floor all round. */
export function buildFrom(parts, name) {
  const out = parts.map((p) => ({ ...p, x: p.x + GRID, z: p.z + GRID }));
  const need = (k, s) => Math.max(...out.map((p) => p[k] + footprint(p)[s])) + GRID;
  return normalizeBuild({ id: newId(), name: cleanName(name), floor: { w: need('x', 'w'), d: need('z', 'd') }, parts: out });
}
/** A model written as a plan, or null when it has parts a plan cannot say (plates, brackets, off the grid). Pure. */
export function writePlan(build) {
  const at = (v) => v / GRID;
  const lines = [];
  for (const p of build.parts) {
    const [b, more] = worldBoxes(p);
    const n = [b.x0, b.y0, b.z0, b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0].map(at);
    if (p.part !== 'brick' || more || n.some((v) => !Number.isInteger(v))) return null;
    const c = COLOURS.indexOf(p.colour);
    lines.push(`brick ${n.join(' ')} ${c >= 0 ? c + 1 : p.colour}`);
  }
  return `name: ${build.name}\n${lines.join('\n')}\n`;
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
// Written as plans by an AI (2026-12-25) and looked at one by one. dev/brick_models_test.html reads each one: no mistakes, no
// brick too big to print, one piece. After the plan: what it is and is made of, all of it and by color (model_tags.js).
export const KINDS = Object.freeze({ furniture: 'Furniture', building: 'Buildings', travel: 'Things that go', living: 'Animals and plants' });
const PLANS = [
  ['chair', 'furniture', `name: Chair
brick 0 0 0 1 2 1 2
brick 2 0 0 1 2 1 2
brick 0 0 2 1 2 1 2
brick 2 0 2 1 2 1 2
brick 0 2 0 3 1 3 4
brick 0 3 0 1 2 1 2
brick 2 3 0 1 2 1 2
brick 0 5 0 3 1 1 4`, { is: ['seat', 'furniture'], of: 'oak' }],
  ['table', 'furniture', `name: Table
brick 0 0 0 1 3 1 2
brick 5 0 0 1 3 1 2
brick 0 0 3 1 3 1 2
brick 5 0 3 1 3 1 2
brick 0 3 0 6 1 4 4`, { is: ['table', 'furniture'], of: 'oak' }],
  ['shelf', 'furniture', `name: Bookshelf
brick 0 0 0 1 6 2 4
brick 5 0 0 1 6 2 4
brick 1 0 0 4 1 2 2
brick 1 3 0 4 1 2 2
brick 0 6 0 6 1 2 4
brick 1 1 0 1 2 1 3
brick 2 1 0 1 1 1 5
brick 4 1 0 1 2 1 1
brick 1 4 0 1 1 1 5
brick 2 4 0 1 2 1 3
brick 3 4 0 1 1 1 1`, { is: ['storage', 'furniture'], of: 'oak', by: { 1: ['book', 'paper'], 3: ['book', 'paper'], 5: ['book', 'paper'] } }],
  ['bed', 'furniture', `name: Bed
brick 0 0 0 4 4 1 2
brick 0 0 7 4 2 1 2
brick 0 0 1 4 1 6 4
brick 0 1 1 4 1 2 3
brick 0 1 3 4 1 4 5`, { is: ['bed', 'furniture'], of: 'oak', by: { 3: ['bed', 'cloth'], 4: ['bed', 'cloth'], 5: ['bed', 'cloth'] } }],
  ['house', 'building', `name: House
brick 0 0 0 6 3 1 3
brick 0 0 1 1 3 3 3
brick 5 0 1 1 3 3 3
brick 0 0 4 1 3 1 3
brick 1 0 4 1 2 1 5
brick 1 2 4 1 1 1 3
brick 2 0 4 1 3 1 3
brick 3 0 4 2 1 1 3
brick 3 2 4 2 1 1 3
brick 5 0 4 1 3 1 3
brick 0 3 0 6 1 5 4
brick 0 4 1 6 1 3 4
brick 0 5 2 6 1 1 4
brick 4 6 2 1 1 1 2`, { is: ['building'], of: 'plaster', by: { 2: ['chimney', 'brick'], 3: ['wall', 'plaster'], 4: ['roof', 'oak'], 5: ['door', 'oak'] } }],
  ['lighthouse', 'building', `name: Lighthouse
brick 0 0 0 5 1 5 1
brick 1 1 1 3 2 3 4
brick 1 3 1 3 2 3 3
brick 1 5 1 3 2 3 4
brick 0 7 0 5 1 5 2
brick 2 8 2 1 2 1 3
brick 1 10 1 3 1 3 4
brick 2 11 2 1 1 1 4`, { is: ['building'], of: 'stone', by: { 1: ['rock', 'rock'], 2: ['floor', 'stone'], 3: ['wall', 'stone'], 4: ['wall', 'stone'], p6: ['light', 'glass'], p7: ['roof', 'iron'], p8: ['roof', 'iron'] } }],
  ['bridge', 'building', `name: Bridge
brick 0 0 0 2 4 2 1
brick 8 0 0 2 4 2 1
brick 0 4 0 5 1 2 4
brick 5 4 0 5 1 2 4
brick 0 5 0 1 2 1 2
brick 9 5 0 1 2 1 2
brick 0 5 1 1 2 1 2
brick 9 5 1 1 2 1 2`, { is: ['bridge'], of: 'stone', by: { 1: ['pillar', 'stone'], 2: ['wall', 'stone'], 4: ['floor', 'stone'] } }],
  ['boat', 'travel', `name: Sailing boat
brick 1 0 1 6 1 2 2
brick 0 1 0 4 1 4 4
brick 4 1 0 4 1 4 4
brick 8 1 1 2 1 2 4
brick 0 2 1 2 2 2 3
brick 4 2 1 1 6 1 2
brick 5 3 1 3 2 1 5
brick 5 5 1 2 1 1 5
brick 5 6 1 1 1 1 5`, { is: ['vehicle'], of: 'oak', by: { 4: ['floor', 'oak'], 5: ['sail', 'cloth'] } }],
  ['car', 'travel', `name: Car
brick 1 0 0 2 2 1 1
brick 6 0 0 2 2 1 1
brick 1 0 4 2 2 1 1
brick 6 0 4 2 2 1 1
brick 0 1 1 5 2 3 4
brick 5 1 1 5 2 3 4
brick 2 3 1 5 1 3 2
brick 2 4 1 5 1 3 4
brick 9 3 1 1 1 1 3
brick 9 3 3 1 1 1 3`, { is: ['vehicle'], of: 'steel', by: { 1: ['wheel', 'rubber'], 2: ['window', 'glass'], 3: ['light', 'glass'] } }],
  ['train', 'travel', `name: Train engine
brick 0 0 0 2 1 1 1
brick 3 0 0 2 1 1 1
brick 6 0 0 2 1 1 1
brick 0 0 3 2 1 1 1
brick 3 0 3 2 1 1 1
brick 6 0 3 2 1 1 1
brick 0 1 0 4 1 4 2
brick 4 1 0 5 1 4 2
brick 0 2 0 3 4 4 4
brick 3 2 1 5 2 2 5
brick 6 4 1 1 2 1 1
brick 0 6 0 4 1 4 2`, { is: ['vehicle', 'machine'], of: 'iron', by: { p1: ['wheel', 'iron'], p2: ['wheel', 'iron'], p3: ['wheel', 'iron'], p4: ['wheel', 'iron'], p5: ['wheel', 'iron'], p6: ['wheel', 'iron'] } }],
  ['tree', 'living', `name: Tree
brick 2 0 2 1 3 1 4
brick 0 3 0 5 2 5 5
brick 1 5 1 3 2 3 5
brick 2 7 2 1 1 1 5`, { is: ['tree'], of: 'leaves', by: { 4: ['trunk', 'oak'] } }],
  ['dog', 'living', `name: Dog
brick 1 0 0 1 2 1 4
brick 1 0 2 1 2 1 4
brick 5 0 0 1 2 1 4
brick 5 0 2 1 2 1 4
brick 1 2 0 5 2 3 4
brick 0 3 1 1 2 1 4
brick 5 4 0 3 3 3 4
brick 8 4 0 1 1 3 3
brick 8 5 1 1 1 1 1
brick 6 7 0 1 1 1 1
brick 6 7 2 1 1 1 1`, { is: ['animal'], of: 'fur' }],
];
const made = new Map();
function ours(id) {
  if (!made.has(id)) {
    const row = PLANS.find((p) => p[0] === id);
    if (!row) return null;
    const build = tagged(readPlan(row[2]).build, row[3]);
    build.id = `base-${id}`;
    made.set(id, Object.freeze({ id: build.id, name: build.name, kind: row[1], own: false, build }));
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
