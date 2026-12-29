// brick_builder.js — A MODEL BUILT FROM NIMROD PARTS: THE DATA, THE MOVES, THE DRAWING AND THE MATCH. No DOM.
//
// Mike, 2026-10-09: "We aren't limited to A1 sizes now that it's for the site. Did you make the furniture out of
// pieces that small? We need some sort of builder on the site for making models out of the bricks as well as building
// rooms/dashboards." And: "We should have a building game where you can see the finished product and you have to
// build it."
//
// This file is both of those without a page: the Brick builder (modules/brickbuilder.js, through
// brick_builder_view.js) and Build it (modules/buildit.js, build_it.js) use it, and a suite tests every move here
// without mounting anything.
//
// *** WHAT A BUILD IS (`nimrod-brick-build/1`). *** JSON of parts -- no pictures, no sound, so it is a person's own
// small layout data the server may keep (storage_line.py: integers and short strings):
//   { schema, id, name, floor: { w, d } mm, parts: [ { id, part, w, l, h, x, y, z, rot, colour } ], updated }
//   part      a brick_parts.js part: brick | baseplate | lbracket | corner3 | plateI | plateL | plateT
//   w, l, h   its size in mm as brick_parts.js `partSpec` makes it (w along x, l along z, h up), BEFORE turning
//   x, z      where its footprint's corner is, mm, on the 40 mm grid; y how high it sits, mm (worked out, below)
//   rot       quarter turns about the vertical, 0..3
//   colour    'theme1'..'theme5' (the theme's brick colours, var(--brick-N): they change with the theme) or '#rrggbb'
// The frame is brick_parts.js's drawing frame: x along the width, y UP, z the depth (toward the viewer). The CAD
// side's assemblies are +Z up; `fromAssembly` turns one round.
//
//   tip       how it is tipped before turning (TIPS), 0 as made; left out when 0
//   to, fine  snapping (below): the part it is held to, and that it stands off the 40 mm grid; left out when not so
//   road, space, stars   a 10 mm plate only (`canRoad`): it is a road; and on a one-cell one, which space it is (SPACE_KINDS) or how many
//             stars it is worth, 1 to 5 (brick_board.js reads them as a game board's path); left out when not so
//   dowels    { mode: 'none' | 'practical' | 'all' | 'own', own: [joint keys] } (brick_joints.js); left out when none
//
// *** AND THINGS HOLD (2026-12-24). *** Mike: "make the pieces snap in place with each other ... the whole thing would
// have to have like a 40mm grid ... and you wouldn't necessarily have to put the dowels in". Every hole is on a part's
// own 40 mm grid, so a part snapped to a side goes hole to hole (`snapFits`): a 5 mm wall stands 5 mm off the floor's
// grid, exactly as the printed one does. A part put that way is held `to` the other: the two stay together, and come
// down together. A part put from above still falls, as below.
//
// *** THINGS FALL DOWN (`settle`), ARGUED. *** A part is never put at a height: it goes on the floor or on top of
// whatever is under it, and taking a part away lets what stood on it come down. FOR: one rule a person learns in one
// go, a model can never hold a part floating in the air that a printed model could not, nothing has to be "lifted a
// layer" by hand (a switch user's presses), and the match in Build it compares heights without anybody lining them
// up. AGAINST: a real model is held by its connectors, so a bracket on the side of a leg, or a shelf half-way up a
// frame, needs the snapping above. (`fromAssembly` still leaves the published desk's brackets out.)
//
// *** NO PRINTER CAP. *** Any size in 40 mm steps up to brick_parts.js SIZE_MAX (2560 mm -- a sanity bound, not a
// printer); a floor up to FLOOR_MAX cells. Printing is talked about on the bricks page, not here.
//
// HARD-CODED, each with its argument (Rule 1):
//   MAX_PARTS 300        a build's size bound: the published desk is 32 parts, so 300 is ten desks. It keeps one build
//                        well under the server's row cap (a part is ~110 bytes: 300 is ~33 KB of a 2 MB row) and keeps
//                        the drawing quick on a Pi. AGAINST: a big model wants more. It is one number.
//   FLOOR 16 cells       a new build's floor, 640 mm square: big enough for a table, small enough that a 40 mm brick
//                        is still a good size on a small screen. It grows by itself to fit what is put on it, and the
//                        builder's "Bigger floor" / "Smaller floor" change it. A setting in the builder (floorCells).
//   FLOOR_MIN 4, FLOOR_MAX 64 cells   160 mm to 2.56 m: past that the 40 mm grid is too fine to see on a screen.
//   HISTORY_MAX 100      undo steps kept. Each is a copy of the parts (300 parts at most): memory, not a limit anyone
//                        should meet.
//   GHOST 0.55, DIM 0.35 how see-through the part in your hand and the parts behind a choice are: looks, not settings.

import {
  GRID, PART_IDS, PARTS, SIZE_MAX, THICKNESSES, partSpec, partBoxes, partSockets, partGussets, socketsOnBoxes,
  isoSocketPts, isoGridLines,
} from './brick_parts.js';
import { flatView, CORNER_TILT } from './orbit3d.js';
import { readTags } from './model_tags.js';
import { BRICK_COLOUR_COUNT, BRICK_SHADES, brickColourCss } from './brick_colours.js';

export { GRID };
export const SCHEMA = 'nimrod-brick-build/1';
export const MAX_PARTS = 300;
export const FLOOR_CELLS = 16;
export const FLOOR_MIN = 4;
export const FLOOR_MAX = 64;
export const HISTORY_MAX = 100;
export const NAME_MAX = 60;
export const COLOURS = Object.freeze(Array.from({ length: BRICK_COLOUR_COUNT }, (_, i) => `theme${i + 1}`));
export const HAND_DEFAULT = Object.freeze({ part: 'brick', w: 80, l: 40, h: 40, rot: 0, colour: 'theme1' });

const J = (v) => JSON.stringify(v);
const int = (v, d = 0) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : d; };
const onGrid = (v) => Math.max(0, Math.round(int(v) / GRID) * GRID);
const hexOf = (v) => { const s = String(v ?? '').trim().toLowerCase(); return /^#[0-9a-f]{6}$/.test(s) ? s : null; };

/** A colour as stored: 'theme1'..'theme5' or '#rrggbb'; anything else 'theme1'. */
export function normalizeColour(v) {
  if (COLOURS.includes(v)) return v;
  return hexOf(v) || COLOURS[0];
}
/** A colour as CSS: var(--brick-N) for a theme colour (it follows the theme), the hex for your own. */
export function colourCss(v) {
  const c = normalizeColour(v);
  const i = COLOURS.indexOf(c);
  return i >= 0 ? brickColourCss(i) : c;
}

/** The brick_parts.js spec of a part record (its true dims: a plate is never less than it can be). */
export function specOf(p) {
  return partSpec({ part: p.part, width: p.w, length: p.l, height: p.h, thickness: THICKNESSES.includes(Number(p.h)) ? Number(p.h) : 5 });
}

/** A part as stored, or null (not a part). Pure. */
export function normalizePart(p, i = 0) {
  if (!p || typeof p !== 'object' || !PART_IDS.includes(p.part)) return null;
  const spec = specOf({ part: p.part, w: int(p.w, GRID), l: int(p.l, GRID), h: int(p.h, GRID) });
  const rot = ((int(p.rot) % 4) + 4) % 4;
  const id = typeof p.id === 'string' && /^[\w-]{1,40}$/.test(p.id) ? p.id : `p${i + 1}`;
  const tip = ((int(p.tip) % TIPS) + TIPS) % TIPS;
  const fine = !!p.fine;
  const out = { id, part: spec.part, w: spec.dims[0], l: spec.dims[1], h: spec.dims[2], x: fine ? Math.max(0, int(p.x)) : onGrid(p.x), y: Math.max(0, int(p.y)),
    z: fine ? Math.max(0, int(p.z)) : onGrid(p.z), rot, colour: normalizeColour(p.colour) };
  if (tip) out.tip = tip;
  if (fine) out.fine = 1;
  if (p.road && canRoad(out)) {
    out.road = 1;
    if (out.w === GRID && out.l === GRID) {
      if (SPACE_KINDS.includes(p.space)) out.space = p.space;
      else if (Number.isInteger(p.stars) && p.stars >= 1 && p.stars <= STARS_MOST) out.stars = p.stars;
    }
  }
  if (typeof p.to === 'string' && /^[\w-]{1,40}$/.test(p.to) && p.to !== id) out.to = p.to;
  for (const k of ['grp', 'one']) if (typeof p[k] === 'string' && /^[\w-]{1,40}$/.test(p[k])) out[k] = p[k];
  return Object.assign(out, readTags(p));      // what it is and what it is made of (model_tags.js)
}

// ---- parts that go together (2026-12-26; Mike: "group select and things like that, and merging ... like you could do in Tinkercad") ----
// Two words on a part, each a name it shares with others: `grp` a GROUP, chosen and moved as one and still separate pieces to print; `one`
// MERGED, one solid piece to print, with no dowels inside. A group is not kept inside a group: grouping again makes one of them all.
// FOR groups within groups: Tinkercad has them. AGAINST: "Ungroup" would need a way to say which, and 300 parts have not needed it.
/** The parts that are chosen with part `p`: its group, else what it is merged with, else itself. Pure. */
export const togetherWith = (parts, p) => (p.grp ? parts.filter((q) => q.grp === p.grp) : solidWith(parts, p));
/** The parts that print as one piece with `p`. Pure. */
export const solidWith = (parts, p) => (p.one ? parts.filter((q) => q.one === p.one) : [p]);
/** A group or a merged piece of one part is just a part. Pure. */
function tidy(parts) {
  let list = parts;
  for (const k of ['grp', 'one']) {
    const n = new Map(); for (const p of list) if (p[k]) n.set(p[k], (n.get(p[k]) || 0) + 1);
    if ([...n.values()].includes(1)) list = list.map((p) => { if (n.get(p[k]) !== 1) return p; const { [k]: _gone, ...rest } = p; return rest; });
  }
  return list;
}
/** Parts turned a quarter clockwise as one thing, about the back left corner they stand in. Pure. */
export function turnTogether(parts) {
  const x0 = Math.min(...parts.map((p) => p.x)); const z0 = Math.min(...parts.map((p) => p.z));
  const depth = Math.max(...parts.map((p) => p.z + footprint(p).d)) - z0;
  return parts.map((p) => {
    const q = { ...p, rot: ((p.rot || 0) + 1) % 4, x: x0 + depth - (p.z - z0) - footprint(p).d, z: z0 + (p.x - x0) };
    if (q.x % GRID || q.z % GRID) q.fine = 1;
    return q;
  });
}

// ---- roads (2026-12-25): the flat-topped pieces a game board's path is made of ----
export const SPACE_KINDS = Object.freeze(['start', 'bonus', 'surprise']);
export const STARS_MOST = 5;
/** What can be a road: the flat-topped plate, or the 10 mm baseplate, whose hole goes right through each cell, so a light can shine
 *  up from below (2026-12-25, for the boards with lights in; the hole a dowel is in cannot have one too). */
export const canRoad = (p) => p.part === 'flat' || (p.part === 'baseplate' && p.h === 10);
/** What each quarter turn faces, in cells across and to the front: clockwise from above. The arrow on a start piece is this. */
export const ROAD_WAYS = Object.freeze([[1, 0], [0, 1], [-1, 0], [0, -1]]);
/** Every cell of road: [{ x, z cells, y its top in mm, pid, rot, space, stars }]. A road tipped on its side is not one. Pure. */
export function roadCells(parts) {
  const out = [];
  for (const p of parts || []) {
    if (!p.road || p.tip) continue;
    const { w, d } = footprint(p);
    for (let x = p.x; x < p.x + w; x += GRID) for (let z = p.z; z < p.z + d; z += GRID) {
      out.push({ x: Math.round(x / GRID), z: Math.round(z / GRID), y: p.y + p.h, pid: p.id, rot: p.rot, space: p.space || null, stars: p.stars || null });
    }
  }
  return out;
}

export const DOWEL_MODES = Object.freeze(['none', 'practical', 'all', 'own']);
/** The dowel choice as stored, or null for none. Pure. */
export function normalizeDowels(d) {
  const mode = DOWEL_MODES.includes(d?.mode) ? d.mode : 'none';
  if (mode === 'none') return null;
  const own = mode === 'own' && Array.isArray(d.own) ? [...new Set(d.own.filter((k) => typeof k === 'string' && /^[\w-]+\.\d+~[\w-]+\.\d+$/.test(k)))].slice(0, OWN_MAX) : [];
  return { mode, own };
}
const OWN_MAX = 2000;   // dowels placed by hand: far past what one person would, and ~30 KB of the row at the most

// ---------------------------------------------------------------------------------------------------------------
// WHICH WAY ROUND A PART IS: tipped (six ways: which of its sides is up), then turned about the vertical (`rot`).
// Together they are the 24 ways a box can sit on a grid.
// ---------------------------------------------------------------------------------------------------------------
export const TIPS = 6;
const TIP = [([x, y, z]) => [x, y, z], ([x, y, z]) => [x, z, -y], ([x, y, z]) => [x, -y, -z], ([x, y, z]) => [x, -z, y], ([x, y, z]) => [-y, x, z], ([x, y, z]) => [y, -x, z]];
const turnVec = (v, tip, rot) => { let q = TIP[tip || 0](v); for (let i = 0; i < (rot || 0); i++) q = [-q[2], q[1], q[0]]; return q.map((n) => n + 0); };
const poses = new Map();
/** A part's boxes, holes and fillets as it is tipped and turned, its lowest corner at 0,0,0. Kept, since a part is drawn often. */
export function poseOf(p) {
  const spec = specOf(p);
  const key = [spec.part, ...spec.dims, p.tip || 0, p.rot || 0].join(',');
  let got = poses.get(key);
  if (got) return got;
  const [W, D, H] = spec.dims;
  const t = (v) => turnVec(v, p.tip, p.rot);
  const [a, b] = [t([0, 0, 0]), t([W, H, D])];
  const lo = a.map((n, i) => Math.min(n, b[i])); const size = a.map((n, i) => Math.abs(n - b[i]));
  const at = (v) => t(v).map((n, i) => n - lo[i]);
  const sockets = partSockets(spec).map((s) => ({ ...s, at: at(s.at), n: t(s.n) }));
  const boxes = socketsOnBoxes(partBoxes(spec).map((q) => {
    const [m, n] = [at([q.x0, q.y0, q.z0]), at([q.x1, q.y1, q.z1])];
    return { x0: Math.min(m[0], n[0]), x1: Math.max(m[0], n[0]), y0: Math.min(m[1], n[1]), y1: Math.max(m[1], n[1]), z0: Math.min(m[2], n[2]), z1: Math.max(m[2], n[2]), sockets: [] };
  }), sockets);
  const gussets = partGussets(spec).map((g) => {
    // Two opposite corners of the fillet's square, the first on the corner line it fills.
    const p0 = [0, 0, 0]; const p1 = [0, 0, 0];
    p0[g.run] = g.r0; p1[g.run] = g.r1; p0[g.ca] = g.a; p1[g.ca] = g.a + g.da; p0[g.cb] = g.b; p1[g.cb] = g.b + g.db;
    const along = [0, 0, 0]; along[g.run] = 1;
    return { from: at(p0), to: at(p1), run: t(along).findIndex((v) => v !== 0) };
  });
  got = { size, boxes, sockets, gussets };
  if (poses.size > 400) poses.clear();   // sizes a person has scrolled past: only so it cannot grow for ever
  poses.set(key, got);
  return got;
}
/** A part's holes in the world: [{ at, n, bore, deep }], in an order that never changes for that part. Pure. */
export const worldSockets = (p) => poseOf(p).sockets.map((s) => ({ ...s, at: [s.at[0] + p.x, s.at[1] + p.y, s.at[2] + p.z] }));

/** The footprint a part covers, tipped and turned: { w, d } mm. */
export function footprint(p) { const [w, , d] = poseOf(p).size; return { w, d }; }

const floorOf = (f) => ({
  w: Math.min(FLOOR_MAX, Math.max(FLOOR_MIN, Math.round(int(f?.w, FLOOR_CELLS * GRID) / GRID))) * GRID,
  d: Math.min(FLOOR_MAX, Math.max(FLOOR_MIN, Math.round(int(f?.d, FLOOR_CELLS * GRID) / GRID))) * GRID,
});

/** A new, empty build. */
export function newBuild({ id = null, name = 'My build', floorCells = FLOOR_CELLS } = {}) {
  const n = Math.min(FLOOR_MAX, Math.max(FLOOR_MIN, int(floorCells, FLOOR_CELLS)));
  return { schema: SCHEMA, id: id || newId(), name: cleanName(name), floor: { w: n * GRID, d: n * GRID }, parts: [], updated: 0 };
}
let idSeq = 0;
export function newId(now = Date.now()) { idSeq = (idSeq + 1) % 1296; return `b${now.toString(36)}${idSeq.toString(36)}`; }
export const cleanName = (v) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, NAME_MAX) || 'My build';

/** A build as stored (anything else made safe): parts on the grid, inside the floor, settled. Pure. */
export function normalizeBuild(b) {
  if (!b || typeof b !== 'object') return null;
  const parts = (Array.isArray(b.parts) ? b.parts : []).slice(0, MAX_PARTS).map(normalizePart).filter(Boolean);
  // Unique part ids (a hand-edited file may repeat one).
  const seen = new Set();
  parts.forEach((p, i) => { if (seen.has(p.id)) p.id = `p${i + 1}x${i}`; seen.add(p.id); });
  let floor = floorOf(b.floor);
  floor = grownToFit(floor, parts);
  const whole = tidy(parts);
  const dowels = normalizeDowels(b.dowels);
  return {
    ...(dowels ? { dowels } : {}),
    ...readTags(b),
    schema: SCHEMA,
    id: typeof b.id === 'string' && /^[\w-]{1,40}$/.test(b.id) ? b.id : newId(),
    name: cleanName(b.name),
    floor,
    parts: settle(whole),
    updated: Math.max(0, int(b.updated)),
  };
}

function grownToFit(floor, parts) {
  let { w, d } = floor;
  for (const p of parts) { const f = footprint(p); w = Math.max(w, p.x + f.w); d = Math.max(d, p.z + f.d); }
  return { w: Math.min(FLOOR_MAX * GRID, w), d: Math.min(FLOOR_MAX * GRID, d) };
}

// ---------------------------------------------------------------------------------------------------------------
// WHERE A PART IS: its boxes in the world (turned, moved), for the drawing, the falling and the match.
// ---------------------------------------------------------------------------------------------------------------
/** A part's boxes in the world: [{ x0, y0, z0, x1, y1, z1, sockets }], with the holes on the three faces we see. Pure. */
export function worldBoxes(p) {
  return poseOf(p).boxes.map((b) => ({
    x0: b.x0 + p.x, x1: b.x1 + p.x, y0: b.y0 + p.y, y1: b.y1 + p.y, z0: b.z0 + p.z, z1: b.z1 + p.z,
    sockets: b.sockets.map((s) => ({ face: s.face, at: [s.at[0] + p.x, s.at[1] + p.y, s.at[2] + p.z] })),
  }));
}
/** The same boxes without their holes: what the falling and fitting tests need, many times over. */
const bare = (p) => poseOf(p).boxes.map((b) => ({ x0: b.x0 + p.x, x1: b.x1 + p.x, y0: b.y0 + p.y, y1: b.y1 + p.y, z0: b.z0 + p.z, z1: b.z1 + p.z }));
const clash = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1 && a.z0 < b.z1 && b.z0 < a.z1;

/**
 * Every place a hole of one part meets a hole of another, face to face: [{ key, a, ai, b, bi, at, n }] (part ids and
 * hole numbers; `n` points from a to b). The key names the two holes, so it survives the model being moved. Pure.
 */
export function jointsOf(parts) {
  const open = new Map(); const out = [];
  for (const p of parts || []) worldSockets(p).forEach((s, i) => {
    const k = s.at.join(','); const back = s.n.map((v) => 0 - v).join(',');
    const hit = open.get(`${k}|${back}`);
    if (hit) out.push({ key: `${hit.p}.${hit.i}~${p.id}.${i}`, a: hit.p, ai: hit.i, b: p.id, bi: i, at: s.at, n: hit.n });
    else open.set(`${k}|${s.n.join(',')}`, { p: p.id, i, n: s.n });
  });
  return out;
}

const xzOverlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

/** How high part `p` comes to rest among `others` (already standing): the top of what is under any of its boxes. */
export function restingY(p, others) {
  const mine = bare({ ...p, y: 0 });
  let y = 0;
  for (const q of others) {
    if (q === p || q.id === p.id) continue;
    for (const qb of bare(q)) for (const pb of mine) if (xzOverlap(pb, qb)) y = Math.max(y, qb.y1 - pb.y0);
  }
  return y;
}

/**
 * Everything comes to rest, lowest first (then in the order put down). Parts held together, grouped or merged come down together; a part
 * whose holder is gone holds to another it is still joined to, or falls. Pure: a new array.
 */
export function settle(parts) {
  const list = [...parts];
  const root = list.map((_, i) => i);
  const find = (i) => { while (root[i] !== i) i = root[i]; return i; };
  if (list.some((p) => p.to)) {
    const at = new Map(list.map((p, i) => [p.id, i]));
    const beside = new Map(list.map((p) => [p.id, new Set()]));
    for (const j of jointsOf(list)) { beside.get(j.a).add(j.b); beside.get(j.b).add(j.a); }
    list.forEach((p, i) => {
      if (!p.to) return;
      const near = beside.get(p.id);
      const to = near.has(p.to) ? p.to : [...near][0];
      if (to !== p.to) { const { to: _gone, ...rest } = p; list[i] = to ? { ...rest, to } : rest; }
      if (to) root[find(i)] = find(at.get(to));
    });
  }
  for (const k of ['grp', 'one']) {
    const first = new Map();
    list.forEach((p, i) => { if (!p[k]) return; if (first.has(p[k])) root[find(i)] = find(first.get(p[k])); else first.set(p[k], i); });
  }
  const groups = new Map();
  list.forEach((p, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, { y: Infinity, first: i, items: [] }); const g = groups.get(r); g.items.push(i); g.y = Math.min(g.y, p.y); });
  const placed = [];
  for (const g of [...groups.values()].sort((a, b) => (a.y - b.y) || (a.first - b.first))) {
    const mine = g.items.flatMap((i) => bare(list[i]));
    let up = -g.y;        // to the floor, unless something is under it
    if (mine.some((m) => placed.some((q) => clash(m, q)))) {
      for (const m of mine) for (const q of placed) if (xzOverlap(m, q)) up = Math.max(up, q.y1 - m.y0);   // inside something: on top of it
    } else {
      for (const m of mine) for (const q of placed) if (q.y1 <= m.y0 && xzOverlap(m, q)) up = Math.max(up, q.y1 - m.y0);
    }
    for (const i of g.items) { if (up) list[i] = { ...list[i], y: list[i].y + up }; placed.push(...bare(list[i])); }
  }
  return list;
}

// ---------------------------------------------------------------------------------------------------------------
// SNAPPING: the part in your hand against one hole of a part that is there.
// ---------------------------------------------------------------------------------------------------------------
/**
 * Every way `hand` can go on hole `i` of `target` without running into anything: parts, nearest corner first. As it is
 * turned now if that works; else turned, else tipped, to the first way round that does. Pure. A generator, so a big
 * part's hundreds of ways are only worked out as far as they are asked for.
 */
export function* snapFits(hand, target, i, parts) {
  const hole = worldSockets(target)[i];
  if (!hole) return;
  const there = parts.flatMap(bare);
  const base = { ...normalizePart({ ...hand, x: 0, y: 0, z: 0, id: 'hand' }) };
  for (let t = 0; t < TIPS; t++) {
    for (let r = 0; r < 4; r++) {
      const p = { ...base, tip: ((base.tip || 0) + t) % TIPS, rot: (base.rot + r) % 4, to: target.id };
      const mine = poseOf(p).sockets.filter((s) => s.n.every((v, k) => v === 0 - hole.n[k]))
        .sort((a, b) => (a.at[1] - b.at[1]) || (a.at[0] + a.at[2] - b.at[0] - b.at[2]) || (a.at[0] - b.at[0]));
      let any = false;
      for (const s of mine) {
        const q = { ...p, x: hole.at[0] - s.at[0], y: hole.at[1] - s.at[1], z: hole.at[2] - s.at[2] };
        if (q.y < 0) continue;
        const boxes = bare(q);
        if (boxes.some((m) => there.some((o) => clash(m, o)))) continue;
        if (!q.tip) delete q.tip;
        if (q.x % GRID || q.z % GRID) q.fine = 1;
        any = true;
        yield q;
      }
      if (any) return;
    }
  }
}

/** The part on top at cell (cx, cz) (cells), or null. */
export function topAt(parts, cx, cz) {
  const px = cx * GRID + GRID / 2; const pz = cz * GRID + GRID / 2;
  let best = null; let top = -1;
  for (const p of parts) {
    for (const b of bare(p)) {
      if (px > b.x0 && px < b.x1 && pz > b.z0 && pz < b.z1 && b.y1 > top) { top = b.y1; best = p; }
    }
  }
  return best;
}

/** The top of the stack at a cell, mm (0: the floor). */
export function heightAt(parts, cx, cz) {
  const px = cx * GRID + GRID / 2; const pz = cz * GRID + GRID / 2;
  let top = 0;
  for (const p of parts) for (const b of bare(p)) if (px > b.x0 && px < b.x1 && pz > b.z0 && pz < b.z1) top = Math.max(top, b.y1);
  return top;
}

// ---------------------------------------------------------------------------------------------------------------
// THE MOVES. An editor holds a build, a cursor (a cell), the part in your hand, and undo / redo. Every move is one
// step back. No DOM: brick_builder_view.js draws it and turns presses into these.
// ---------------------------------------------------------------------------------------------------------------
/** The hand as data: a part, its size, its turn and its colour, always one a part can be. */
export function normalizeHand(h) {
  const v = h && typeof h === 'object' ? h : {};
  const p = normalizePart({ ...HAND_DEFAULT, ...v, x: 0, z: 0, y: 0, id: 'hand', to: null, fine: 0 });
  return p ? { part: p.part, w: p.w, l: p.l, h: p.h, rot: p.rot, colour: p.colour, ...(p.tip ? { tip: p.tip } : {}), ...marksOf(p) } : { ...HAND_DEFAULT };
}
const marksOf = (p) => ({ ...(p.road ? { road: 1 } : {}), ...(p.space ? { space: p.space } : {}), ...(p.stars ? { stars: p.stars } : {}) });
/** What a one-cell road piece can be, in the order the button steps through them. */
export const ROAD_MARKS = Object.freeze([{}, ...SPACE_KINDS.map((space) => ({ space })), ...Array.from({ length: STARS_MOST }, (_, i) => ({ stars: i + 1 }))]);

/** The size rows a part has (brick_parts.js PARTS[part].rows), as the hand's keys. */
export function sizeRows(part) {
  const rows = (PARTS[part] || PARTS.brick).rows;
  return rows.map((r) => (r === 'width' ? 'w' : r === 'length' ? 'l' : 'h'));
}

export function createEditor(build = null, { onChange = null, hand = null } = {}) {
  let b = normalizeBuild(build || newBuild());
  let cursor = { x: 0, z: 0 };
  let h = normalizeHand(hand);
  let spot = null;           // a hole the part in your hand would snap to: { pid, i }; null: put it at the cursor, from above
  let slide = 0;             // which of the ways it fits there
  const undoStack = [];
  const redoStack = [];
  let sel = new Set();       // the ids of the parts that are selected
  const highest = (parts) => parts.reduce((m, p) => Math.max(m, ...[p.id, p.grp, p.one].map((v) => Number(String(v || '').replace(/\D/g, '')) || 0)), 0);
  let seq = highest(b.parts);

  const snap = () => ({ parts: b.parts, floor: { ...b.floor }, dowels: b.dowels || null });
  const back = (s) => { const { dowels: _d, ...rest } = b; b = { ...rest, parts: s.parts, floor: s.floor, ...(s.dowels ? { dowels: s.dowels } : {}) }; spot = null; prune(); };
  const prune = () => { if (sel.size) sel = new Set(b.parts.filter((p) => sel.has(p.id)).map((p) => p.id)); };
  const cells = () => ({ w: b.floor.w / GRID, d: b.floor.d / GRID });
  const changed = (what) => { try { onChange?.(get(), what); } catch (err) { console.error('brick builder: onChange', err); } };
  function step(next, what) {
    undoStack.push(snap());
    if (undoStack.length > HISTORY_MAX) undoStack.shift();
    redoStack.length = 0;
    b = { ...b, ...next };
    if (next.parts) { b.parts = tidy(b.parts); prune(); }
    if (!b.dowels) delete b.dowels;
    if (spot && !b.parts.some((p) => p.id === spot.pid)) spot = null;
    changed(what);
    return true;
  }
  const get = () => ({ ...b, parts: b.parts.map((p) => ({ ...p })), floor: { ...b.floor } });
  const clampCursor = () => {
    const c = cells();
    cursor = { x: Math.max(0, Math.min(c.w - 1, int(cursor.x))), z: Math.max(0, Math.min(c.d - 1, int(cursor.z))) };
  };

  /** The hand's part where it would go now: snapped to the chosen hole (null: it does not fit), else at the cursor. */
  function ghost() {
    if (spot) {
      const target = b.parts.find((p) => p.id === spot.pid);
      if (!target) return null;
      const fits = [];
      for (const f of snapFits(h, target, spot.i, b.parts)) { fits.push(f); if (fits.length > slide) break; }
      if (!fits.length) return null;
      if (fits.length <= slide) slide %= fits.length;   // past the last way: round again
      return { ...fits[slide], id: `p${seq + 1}` };
    }
    const p = normalizePart({ ...h, id: `p${seq + 1}`, x: cursor.x * GRID, z: cursor.z * GRID, y: 0 });
    const f = footprint(p);
    p.x = Math.max(0, Math.min(Math.max(0, b.floor.w - f.w), p.x));
    p.z = Math.max(0, Math.min(Math.max(0, b.floor.d - f.d), p.z));
    // Going on top of something that stands off the grid (a wall snapped to a side): line up with ITS holes.
    const under = topAt(b.parts, cursor.x, cursor.z);
    if (under?.fine) {
      const off = (v) => { const o = v % GRID; return o > GRID / 2 ? o - GRID : o; };
      const x = p.x + off(under.x); const z = p.z + off(under.z);
      if (x >= 0 && z >= 0) { p.x = x; p.z = z; if (x % GRID || z % GRID) p.fine = 1; }
    }
    p.y = restingY(p, b.parts);
    return p;
  }
  /** The free holes on the sides and undersides, the part at the cursor's first. */
  function sideHoles() {
    const used = new Set(); for (const j of jointsOf(b.parts)) used.add(`${j.a}.${j.ai}`).add(`${j.b}.${j.bi}`);
    const first = topAt(b.parts, cursor.x, cursor.z);
    const order = first ? [first, ...b.parts.filter((p) => p !== first)] : b.parts;
    return order.flatMap((p) => worldSockets(p).map((s, i) => ({ s, pid: p.id, i })).filter(({ s, i }) => s.n[1] !== 1 && s.at[1] > 0 && !used.has(`${p.id}.${i}`)));
  }
  // ---- what is selected ---------------------------------------------------------------------------------------------------------
  const chosen = () => b.parts.filter((p) => sel.has(p.id));
  /** `mine` (parts, some new) come down together among `rest`: { parts, floor }, or null past an edge of the biggest floor. */
  function land(mine, rest) {
    if (!mine.length || mine.some((p) => p.x < 0 || p.z < 0)) return null;
    const need = (k, s) => Math.ceil(Math.max(...mine.map((q) => q[k] + footprint(q)[s])) / GRID) * GRID;
    const floor = { w: Math.max(b.floor.w, need('x', 'w')), d: Math.max(b.floor.d, need('z', 'd')) };
    if (Math.max(floor.w, floor.d) > FLOOR_MAX * GRID) return null;
    const there = settle(rest);                       // what stood on them has come down first
    const lowest = Math.min(...mine.map((p) => p.y)); const boxes = mine.flatMap(bare); const others = there.flatMap(bare);
    const hit = boxes.some((m) => others.some((q) => clash(m, q)));
    let up = -lowest;                                 // to the floor; onto what is under them; or, where they would be inside something, on top of it
    for (const m of boxes) for (const q of others) if ((hit || q.y1 <= m.y0) && xzOverlap(m, q)) up = Math.max(up, q.y1 - m.y0);
    const got = new Map([...there, ...mine.map((p) => ({ ...p, y: p.y + up }))].map((p) => [p.id, p]));
    const known = new Set(b.parts.map((p) => p.id));
    let all = [...b.parts.filter((p) => got.has(p.id)).map((p) => got.get(p.id)), ...mine.filter((p) => !known.has(p.id)).map((p) => got.get(p.id))];
    // Held to the side of something they have left: not held any more, whatever they are beside now.
    const ids = new Set(mine.map((p) => p.id)); const held = new Set(mine.filter((p) => p.to && !ids.has(p.to)).map((p) => p.id));
    if (held.size) {
      const still = new Set(jointsOf(all).flatMap((j) => [`${j.a}|${j.b}`, `${j.b}|${j.a}`]));
      all = all.map((p) => { if (!held.has(p.id) || still.has(`${p.id}|${p.to}`)) return p; const { to: _gone, ...rest1 } = p; return rest1; });
    }
    return { parts: settle(all), floor };
  }
  const without = (ids) => b.parts.filter((p) => !ids.has(p.id));
  const shifted = (parts, dx, dz) => parts.map((p) => ({ ...p, x: p.x + dx * GRID, z: p.z + dz * GRID }));
  /** The parts turned where they stand, back inside the floor if a corner went over. */
  function turnSome(parts, what) {
    const next = land(turnTogether(parts), without(new Set(parts.map((p) => p.id))));
    return next ? step(next, what) : false;
  }
  const dowelsNow = () => normalizeDowels(b.dowels) || { mode: 'none', own: [] };

  const api = {
    get,
    hand: () => ({ ...h }),
    cursor: () => ({ ...cursor }),
    ghost,
    here: () => (spot ? b.parts.find((p) => p.id === spot.pid) || null : topAt(b.parts, cursor.x, cursor.z)),
    spot: () => (spot ? { ...spot } : null),
    /** Aim at one hole of a part (null: back to the cursor). */
    setSpot(pid, i = 0) {
      const was = J(spot);
      const p = pid && b.parts.find((q) => q.id === pid);
      spot = p && worldSockets(p)[i] ? { pid, i } : null;
      if (J(spot) === was) return false;
      slide = 0;
      changed('cursor');
      return true;
    },
    /** The next / previous side hole the part in your hand fits on. False when there is none. */
    stepSpot(dir = 1) {
      const list = sideHoles();
      const n = list.length;
      let k = spot ? list.findIndex((q) => q.pid === spot.pid && q.i === spot.i) : (dir > 0 ? -1 : 0);
      for (let tried = 0; tried < n; tried++) {
        k = (k + (dir > 0 ? 1 : -1) + n) % n;
        const target = b.parts.find((p) => p.id === list[k].pid);
        if (snapFits(h, target, list[k].i, b.parts).next().done) continue;
        spot = { pid: list[k].pid, i: list[k].i }; slide = 0;
        changed('cursor');
        return true;
      }
      return false;
    },
    /** Slide it along: the next way it fits on the same hole. */
    slide() { if (!spot) return false; slide += 1; const g = J(ghost()); changed('cursor'); return g !== 'null'; },
    dowels: dowelsNow,
    /** Choose the dowels: a mode, and for your own the joints to start from. */
    setDowels(mode, own = []) {
      const d = normalizeDowels({ mode, own });
      if (J(d) === J(normalizeDowels(b.dowels))) return false;
      return step({ dowels: d }, 'dowels');
    },
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    /** Put the hand's part at the cursor, on top of whatever is there. False when the build is full. */
    put() {
      if (b.parts.length >= MAX_PARTS) return false;
      const p = ghost();
      if (!p) return false;
      const f = footprint(p);
      if (spot) {
        // Snapped to a left or back side it may start off the floor: the whole model moves over by whole cells.
        const dx = p.x < 0 ? Math.ceil(-p.x / GRID) * GRID : 0; const dz = p.z < 0 ? Math.ceil(-p.z / GRID) * GRID : 0;
        const all = [...b.parts, p].map((q) => ({ ...q, x: q.x + dx, z: q.z + dz }));
        const need = (k, s) => Math.ceil(Math.max(...all.map((q) => q[k] + footprint(q)[s])) / GRID) * GRID;
        const floor = { w: Math.max(b.floor.w, need('x', 'w')), d: Math.max(b.floor.d, need('z', 'd')) };
        if (Math.max(floor.w, floor.d) > FLOOR_MAX * GRID) return false;
        seq += 1;
        all[all.length - 1].id = `p${seq}`;
        spot = null;
        const q = all[all.length - 1];
        cursor = { x: Math.floor(q.x / GRID), z: Math.floor(q.z / GRID) };
        return step({ parts: settle(all), floor }, 'put');
      }
      // A part bigger than the floor makes the floor bigger (to FLOOR_MAX): there is no printer bed here.
      const floor = { w: Math.min(FLOOR_MAX * GRID, Math.max(b.floor.w, p.x + f.w)), d: Math.min(FLOOR_MAX * GRID, Math.max(b.floor.d, p.z + f.d)) };
      seq += 1;
      p.id = `p${seq}`;
      return step({ parts: settle([...b.parts, p]), floor }, 'put');
    },
    // ---- the selection: parts already placed, one or many. A part brings its group, or what it is merged with ----
    selected: () => chosen().map((p) => ({ ...p })),
    /** Select these parts (ids), and only these; `add` keeps what was selected. */
    select(ids, add = false) {
      const next = new Set(add ? sel : []);
      for (const id of ids || []) { const p = b.parts.find((q) => q.id === id); if (p) for (const q of togetherWith(b.parts, p)) next.add(q.id); }
      const same = next.size === sel.size && [...next].every((id) => sel.has(id));
      sel = next;
      if (!same) changed('cursor');
      return !same;
    },
    /** Let this part, and what goes with it, out of the selection. */
    unselect(id) {
      const p = b.parts.find((q) => q.id === id);
      if (!p || !sel.has(id)) return false;
      for (const q of togetherWith(b.parts, p)) sel.delete(q.id);
      changed('cursor');
      return true;
    },
    /** Where the selection would be, moved by whole cells: { parts, floor }, or null when it cannot go there. Changes nothing. */
    movedTo: (dx, dz) => land(shifted(chosen(), int(dx), int(dz)), without(sel)),
    moveSelected(dx, dz) {
      if (!int(dx) && !int(dz)) return false;
      const next = api.movedTo(dx, dz);
      return next ? step(next, 'move') : false;
    },
    /** The same for `n` quarter turns, clockwise from above. */
    turnedTo(n) { let mine = chosen(); for (let i = 0; i < ((int(n) % 4) + 4) % 4; i++) mine = turnTogether(mine); return land(mine, without(sel)); },
    turnSelected(n = 1) { const next = int(n) % 4 ? api.turnedTo(n) : null; return next ? step(next, 'turn') : false; },
    removeSelected() { return sel.size ? step({ parts: settle(without(sel)) }, 'remove') : false; },
    colourSelected(c) {
      const colour = normalizeColour(c);
      if (!chosen().some((p) => p.colour !== colour)) return false;
      return step({ parts: b.parts.map((p) => (sel.has(p.id) ? { ...p, colour } : p)) }, 'paint');
    },
    /** Another of what is selected, beside it, and that one selected instead. Its own dowels, groups and merges come too. */
    copySelected() {
      const mine = chosen();
      if (!mine.length || b.parts.length + mine.length > MAX_PARTS) return false;
      const names = new Map(); let n = seq;
      const as = (v, letter) => { if (!names.has(letter + v)) { n += 1; names.set(letter + v, `${letter}${n}`); } return names.get(letter + v); };
      const twins = mine.map((p) => ({ ...p, id: as(p.id, 'p'), ...(p.grp ? { grp: as(p.grp, 'g') } : {}), ...(p.one ? { one: as(p.one, 'm') } : {}) }))
        .map((q) => (q.to && names.has(`p${q.to}`) ? { ...q, to: names.get(`p${q.to}`) } : q));
      const far = (k, s) => Math.ceil((Math.max(...mine.map((p) => p[k] + footprint(p)[s])) - Math.min(...mine.map((p) => p[k]))) / GRID);
      const [w, d] = [far('x', 'w'), far('z', 'd')]; const low = Math.min(...mine.map((p) => p.y));
      // The first side with room at the same height; failing that, the first side it can go at all.
      const ways = [[w, 0], [0, d], [-w, 0], [0, -d]].map(([dx, dz]) => land(shifted(twins, dx, dz), b.parts)).filter(Boolean);
      const lands = (x) => Math.min(...x.parts.filter((p) => twins.some((q) => q.id === p.id)).map((p) => p.y));
      const next = ways.find((x) => lands(x) === low) || ways[0];
      if (!next) return false;
      seq = n;
      if (b.dowels?.mode === 'own') {
        const own = b.dowels.own.map((k) => k.split('~').map((e) => { const i = e.lastIndexOf('.'); const id = names.get(`p${e.slice(0, i)}`); return id && id + e.slice(i); })).filter((two) => two.every(Boolean)).map((two) => two.join('~'));
        next.dowels = normalizeDowels({ mode: 'own', own: [...b.dowels.own, ...own] });
      }
      sel = new Set(twins.map((p) => p.id)); const now = sel;
      step(next, 'copy'); sel = now;
      return true;
    },
    /** What is selected made one group, or one solid piece (`how`: 'grp' | 'one'). Two things or more. */
    join(how) {
      const mine = chosen();
      if (mine.length < 2 || solidWith(b.parts, mine[0]).length === mine.length) return false;        // one piece already
      if (how === 'grp' && mine[0].grp && togetherWith(b.parts, mine[0]).length === mine.length) return false;
      seq += 1;
      const name = `${how === 'one' ? 'm' : 'g'}${seq}`;
      return step({ parts: b.parts.map((p) => { if (!sel.has(p.id)) return p; if (how === 'grp') return { ...p, grp: name }; const { grp: _g, ...rest } = p; return { ...rest, one: name }; }) }, how === 'one' ? 'merge' : 'group');
    },
    /** The groups selected taken apart; with none, the merged pieces. What they were stays selected. */
    split() {
      const k = chosen().some((p) => p.grp) ? 'grp' : 'one';
      if (!chosen().some((p) => p[k])) return false;
      return step({ parts: settle(b.parts.map((p) => { if (!sel.has(p.id)) return p; const { [k]: _gone, ...rest } = p; return rest; })) }, 'split');
    },
    /** Take away the part on top here. */
    remove() {
      const p = api.here();
      if (!p) return false;
      const gone = new Set(solidWith(b.parts, p).map((q) => q.id));
      return step({ parts: settle(without(gone)) }, 'remove');
    },
    /** Pick up the part on top here: it goes into your hand (its part, size, turn and colour), off the model. A merged
     *  piece does not fit in a hand made for one part: select it and move it. */
    pickUp(id = null) {
      const p = id ? b.parts.find((q) => q.id === id) : api.here();
      if (!p || p.one) return false;
      h = normalizeHand(p);
      cursor = { x: Math.floor(p.x / GRID), z: Math.floor(p.z / GRID) };
      spot = null;
      return step({ parts: settle(b.parts.filter((q) => q !== p)) }, 'pickUp');
    },
    /** Paint the part on top here in the hand's colour, and one flat piece with another's road and mark. */
    paint() {
      const p = api.here();
      if (!p) return false;
      if (p.one) { const all = new Set(solidWith(b.parts, p)); return [...all].some((q) => q.colour !== h.colour) && step({ parts: b.parts.map((q) => (all.has(q) ? { ...q, colour: h.colour } : q)) }, 'paint'); }
      const { road: _r, space: _s, stars: _t, ...bare1 } = p;
      const n = normalizePart(canRoad(p) && canRoad(h) ? { ...bare1, colour: h.colour, ...marksOf(h) } : { ...p, colour: h.colour });
      if (J(marksOf(n)) === J(marksOf(p)) && n.colour === p.colour) return false;
      return step({ parts: b.parts.map((q) => (q === p ? n : q)) }, 'paint');
    },
    /** The flat piece in your hand: a road, or plain again. False for any other part. */
    toggleRoad() {
      if (!canRoad(h)) return false;
      h = normalizeHand({ ...h, road: h.road ? 0 : 1 }); changed('hand');
      return true;
    },
    /** The next thing a road piece can be: a plain space, start, bonus, surprise, or worth 1 to 5 stars. It is one cell then. */
    cycleSpace() {
      if (!canRoad(h)) return false;
      const { space, stars, ...rest } = h;
      const i = ROAD_MARKS.findIndex((m) => (m.space || null) === (space || null) && (m.stars || null) === (stars || null));
      h = normalizeHand({ ...rest, w: GRID, l: GRID, road: 1, ...ROAD_MARKS[(i + 1) % ROAD_MARKS.length] }); changed('hand');
      return true;
    },
    /** Turn the part on top here a quarter, where it stands (kept inside the floor). */
    turnHere() {
      const p = api.here();
      if (!p) return false;
      if (p.one) return turnSome(solidWith(b.parts, p), 'turnHere');
      const t = { ...p, rot: (p.rot + 1) % 4 };
      const f = footprint(t);
      t.x = Math.max(0, Math.min(Math.max(0, b.floor.w - f.w), t.x));
      t.z = Math.max(0, Math.min(Math.max(0, b.floor.d - f.d), t.z));
      // Lift it clear and let it come down again where it now is.
      const others = b.parts.filter((q) => q !== p);
      t.y = restingY(t, others);
      return step({ parts: settle(b.parts.map((q) => (q === p ? t : q))) }, 'turnHere');
    },
    /** Tip the part in your hand onto its next side, leaving out ways round that look the same (a brick has three). */
    tipHand() {
      const look = (tip) => { const q = poseOf({ ...h, tip, rot: 0 }); return J([q.size, q.sockets.map((s) => [s.at, s.n].join('|')).sort()]); };
      const now = look(h.tip || 0);
      const seen = new Set();
      for (let t = 0; t < (h.tip || 0); t++) seen.add(look(t));
      for (let k = 1; k < TIPS; k++) {
        const tip = ((h.tip || 0) + k) % TIPS;
        const l = look(tip);
        if (l === now || (tip > (h.tip || 0) && seen.has(l))) continue;
        h = normalizeHand({ ...h, tip }); slide = 0; changed('hand');
        return true;
      }
      return false;
    },
    turnHand() { h = { ...h, rot: (h.rot + 1) % 4 }; changed('hand'); return true; },
    setHand(patch) { h = normalizeHand({ ...h, ...(patch || {}) }); changed('hand'); return true; },
    /** The next / previous part in brick_parts.js's order, keeping the size where it applies. */
    cyclePart(dir = 1) {
      const i = PART_IDS.indexOf(h.part);
      const part = PART_IDS[(i + (dir < 0 ? -1 : 1) + PART_IDS.length) % PART_IDS.length];
      const keepH = part === 'baseplate' ? (THICKNESSES.includes(h.h) ? h.h : 5) : part === 'brick' ? Math.max(GRID, h.h) : h.h;
      h = normalizeHand({ ...h, part, h: keepH });
      changed('hand');
      return true;
    },
    /** One size step on a row ('w' | 'l' | 'h'): 40 mm, or a baseplate's 5 <-> 10 mm. False when it cannot. */
    resize(row, dir = 1) {
      if (!sizeRows(h.part).includes(row)) return false;
      let v;
      if (h.part === 'baseplate' && row === 'h') v = dir > 0 ? 10 : 5;
      else v = Math.max(GRID, Math.min(SIZE_MAX, h[row] + (dir > 0 ? GRID : -GRID)));
      const next = normalizeHand({ ...h, [row]: v });
      if (J(next) === J(h)) return false;
      h = next;
      changed('hand');
      return true;
    },
    /** One size row typed in ('w' | 'l' | 'h', mm): the nearest one this part can be. False when that is what it is already. */
    setSize(row, mm) {
      const n = Number(mm);
      if (!sizeRows(h.part).includes(row) || !Number.isFinite(n) || n <= 0) return false;
      const v = h.part === 'baseplate' && row === 'h' ? (n > 7.5 ? 10 : 5) : Math.max(GRID, Math.min(SIZE_MAX, Math.round(n / GRID) * GRID));
      const next = normalizeHand({ ...h, [row]: v });
      if (J(next) === J(h)) return false;
      h = next; changed('hand');
      return true;
    },
    setColour(c) { h = { ...h, colour: normalizeColour(c) }; changed('hand'); return true; },
    moveCursor(dx, dz) { const was = J([cursor, spot]); spot = null; cursor = { x: cursor.x + int(dx), z: cursor.z + int(dz) }; clampCursor(); if (J([cursor, spot]) !== was) changed('cursor'); return J([cursor, spot]) !== was; },
    setCursor(x, z) { const was = J([cursor, spot]); spot = null; cursor = { x: int(x), z: int(z) }; clampCursor(); if (J([cursor, spot]) !== was) changed('cursor'); return J([cursor, spot]) !== was; },
    /** The floor a step bigger or smaller (4 cells each way); never smaller than what stands on it. */
    resizeFloor(dir = 1) {
      const need = grownToFit({ w: FLOOR_MIN * GRID, d: FLOOR_MIN * GRID }, b.parts);
      const d4 = 4 * GRID * (dir > 0 ? 1 : -1);
      const floor = {
        w: Math.min(FLOOR_MAX * GRID, Math.max(need.w, FLOOR_MIN * GRID, b.floor.w + d4)),
        d: Math.min(FLOOR_MAX * GRID, Math.max(need.d, FLOOR_MIN * GRID, b.floor.d + d4)),
      };
      if (floor.w === b.floor.w && floor.d === b.floor.d) return false;
      step({ floor }, 'floor');
      clampCursor();
      return true;
    },
    rename(name) { const n = cleanName(name); if (n === b.name) return false; b = { ...b, name: n }; changed('name'); return true; },
    undo() {
      if (!undoStack.length) return false;
      redoStack.push(snap());
      const s = undoStack.pop();
      back(s);
      clampCursor();
      changed('undo');
      return true;
    },
    redo() {
      if (!redoStack.length) return false;
      undoStack.push(snap());
      const s = redoStack.pop();
      back(s);
      clampCursor();
      changed('redo');
      return true;
    },
    /** Open another build: a fresh history, the cursor at the corner. */
    load(build) {
      b = normalizeBuild(build) || newBuild();
      undoStack.length = 0; redoStack.length = 0; sel = new Set();
      seq = highest(b.parts);
      cursor = { x: 0, z: 0 };
      spot = null;
      changed('load');
      return true;
    },
    /** Replace the parts (a game putting a chosen part), as one step. */
    setParts(parts, what = 'set') {
      const list = (parts || []).slice(0, MAX_PARTS).map(normalizePart).filter(Boolean);
      seq = Math.max(seq, highest(list));
      return step({ parts: settle(list), floor: grownToFit(b.floor, list) }, what);
    },
  };
  return api;
}

// ---------------------------------------------------------------------------------------------------------------
// THE DRAWING: every part's boxes, back to front, in the same three-quarter view as one part (brick_parts.js).
// ---------------------------------------------------------------------------------------------------------------
// FROM ANY ANGLE (2026-12-26, orbit3d.js): `viewFrom` turns the model by whole quarters, so what is left is under one, and the sides seen are
// always the right, the front, and the top or (from below) the bottom. `see` is that eye; without one it is the corner view it always was.
export const SEE_SCALE = Math.sqrt(1.5);            // so the corner view is the size it was: 1 mm up is 1 up
export const CORNER = flatView(45, CORNER_TILT, SEE_SCALE);
const pathIn = (see) => (pts) => `M${pts.map((p) => see.project(...p)).map(([a, b]) => `${fmt(a)} ${fmt(b)}`).join('L')}Z`;
const below = (see) => see.toward[1] < 0;
const fmt = (n) => (Math.round(n * 100) / 100).toString();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const corners = (b) => { const out = []; for (const x of [b.x0, b.x1]) for (const y of [b.y0, b.y1]) for (const z of [b.z0, b.z1]) out.push([x, y, z]); return out; };
function rectOf(b, see = CORNER) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const c of corners(b)) { const [px, py] = see.project(...c); x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
  return { x0, y0, x1, y1 };
}
const behind = (a, b, under) => a.x1 <= b.x0 || a.z1 <= b.z0 || (under ? a.y0 >= b.y1 : a.y1 <= b.y0);
const depthKey = (b, under) => b.x0 + b.z0 + (under ? -b.y1 : b.y0);

/**
 * The boxes in drawing order, back to front (pure). Only boxes whose pictures overlap are ordered against each other,
 * so a big model sorts in O(n^2) rather than brick_parts.js's O(n^3) one-part sort. Where nothing says which is first,
 * the deeper is.
 */
export function orderBoxes(boxes, see = CORNER) {
  const n = boxes.length; const under = below(see);
  const rects = boxes.map((b) => rectOf(b, see));
  const deep = boxes.map((b) => depthKey(b, under));
  const after = Array.from({ length: n }, () => []);
  const indeg = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const r = rects[i]; const s = rects[j];
      if (!(r.x0 < s.x1 - 0.01 && s.x0 < r.x1 - 0.01 && r.y0 < s.y1 - 0.01 && s.y0 < r.y1 - 0.01)) continue;
      const ij = behind(boxes[i], boxes[j], under); const ji = behind(boxes[j], boxes[i], under);
      if (ij && !ji) { after[i].push(j); indeg[j]++; } else if (ji && !ij) { after[j].push(i); indeg[i]++; }
      // Both ways (one farther left, the other farther back): neither can hide the other, so either may be drawn first. Until 2026-12-29 the deeper was
      // put first all the same, and round a hole that made a ring of rules with no first one: an end of the sink's rim was drawn over.
    }
  }
  const ready = [];
  for (let i = 0; i < n; i++) if (!indeg[i]) ready.push(i);
  const out = [];
  const done = new Array(n).fill(false);
  while (out.length < n) {
    if (!ready.length) {   // a real knot (three bars, each over the next): no order draws it right without cutting one. The deepest left, and carry on
      let k = -1;
      for (let i = 0; i < n; i++) if (!done[i] && (k < 0 || deep[i] < deep[k])) k = i;
      ready.push(k); indeg[k] = 0;
    }
    ready.sort((a, b) => deep[a] - deep[b] || a - b);
    const i = ready.shift();
    if (done[i]) continue;
    done[i] = true;
    out.push(boxes[i]);
    for (const j of after[i]) if (!done[j] && --indeg[j] === 0) ready.push(j);
  }
  return out;
}

/** The boxes' holes as they are from below: the ones underneath, not the ones on top. Changes `list`. */
function holesBelow(list, parts) {
  const under = new Map((parts || []).map((p) => [p.id, worldSockets(p).filter((s) => s.n[1] === -1)]));
  for (const b of list) {
    b.sockets = [...b.sockets.filter((s) => s.face !== 'top'),
      ...(under.get(b.pid) || []).filter((s) => s.at[1] === b.y0 && s.at[0] > b.x0 && s.at[0] < b.x1 && s.at[2] > b.z0 && s.at[2] < b.z1).map((s) => ({ face: 'top', at: s.at }))];
  }
}
/** Every part's boxes, with what the drawing needs: its colour and its id. */
export function modelBoxes(parts, extra = {}) {
  const out = [];
  for (const p of parts || []) for (const b of worldBoxes(p)) out.push({ ...b, fill: colourCss(p.colour), pid: p.id, ...(p.one ? { one: p.one } : {}), ...extra });
  return out;
}

const faceList = (b, see = CORNER) => facesOf(b).filter(([face]) => (face === 'right' ? see.toward[0] > 0.001 : face === 'left' ? see.toward[2] > 0.001 : face === 'top' ? see.toward[1] > 0.001 : see.toward[1] < -0.001));
const facesOf = (b) => [
  ['right', [[b.x1, b.y0, b.z0], [b.x1, b.y0, b.z1], [b.x1, b.y1, b.z1], [b.x1, b.y1, b.z0]], BRICK_SHADES[2]],
  ['left', [[b.x0, b.y0, b.z1], [b.x1, b.y0, b.z1], [b.x1, b.y1, b.z1], [b.x0, b.y1, b.z1]], BRICK_SHADES[1]],
  ['top', [[b.x0, b.y1, b.z0], [b.x1, b.y1, b.z0], [b.x1, b.y1, b.z1], [b.x0, b.y1, b.z1]], BRICK_SHADES[0]],
  ['bottom', [[b.x0, b.y0, b.z0], [b.x1, b.y0, b.z0], [b.x1, b.y0, b.z1], [b.x0, b.y0, b.z1]], BRICK_SHADES[2]],
];

/** The edges of one face of a merged piece, less those where the same flat face carries on in the next part. Each edge is looked at every
 *  20 mm (half a cell, so a part that starts half way along another is seen), a millimeter either side of it. */
function outerEdges(face, pts, kin, path) {
  const n = face === 'top' ? [0, 1, 0] : face === 'bottom' ? [0, -1, 0] : face === 'right' ? [1, 0, 0] : [0, 0, 1];
  const solid = (p) => kin.some((k) => p[0] > k.x0 && p[0] < k.x1 && p[1] > k.y0 && p[1] < k.y1 && p[2] > k.z0 && p[2] < k.z1);
  const mid = [0, 1, 2].map((a) => (pts[0][a] + pts[2][a]) / 2);
  let out = '';
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % 4]; const along = q.map((v, a) => v - p[a]);
    const outward = p.map((v, a) => (along[a] || n[a] ? 0 : Math.sign(v - mid[a])));
    const many = Math.max(1, Math.ceil(Math.max(...along.map(Math.abs)) / (GRID / 2)));
    for (let k = 0; k < many; k++) {
      const at = (t) => p.map((v, a) => v + (along[a] * t) / many);
      const m = at(k + 0.5); const next = (s) => m.map((v, a) => v + outward[a] + s * n[a]);
      if (!solid(next(-1)) || solid(next(1))) out += path([at(k), at(k + 1)]).replace(/Z$/, '');
    }
  });
  return out;
}

/** The picture's own bounds for a floor and a height (so a model does not jump about as it grows). */
export function viewBounds(floor, boxes, minHeight = 2 * GRID, see = CORNER) {
  let top = minHeight;
  for (const b of boxes) top = Math.max(top, b.y1);
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  if (floor) {
    const f = floorOf(floor);
    for (const [x, z] of [[0, 0], [f.w, 0], [0, f.d], [f.w, f.d]]) {
      for (const y of [0, top]) { const [px, py] = see.project(x, y, z); x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
    }
  }
  for (const b of boxes) { const r = rectOf(b, see); x0 = Math.min(x0, r.x0); x1 = Math.max(x1, r.x1); y0 = Math.min(y0, r.y0); y1 = Math.max(y1, r.y1); }
  if (!Number.isFinite(x0)) { x0 = 0; y0 = 0; x1 = 1; y1 = 1; }
  const pad = Math.max(x1 - x0, y1 - y0) * 0.03 + 2;
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}

/**
 * A model as one SVG string (pure). `opts`:
 *   floor { w, d } mm      the floor drawn under it (a grid of 40 mm cells); null: no floor
 *   cursor { x, z } cells  a ring on the top of that cell's stack
 *   ghost  part            the part in your hand, drawn see-through where it would go
 *   focus  part id         one part drawn in full and the rest faint (a choice in Build it)
 *   sockets                draw the sockets (default true)
 *   title                  the picture's words (aria-label)
 *   aim { at, n }          one hole ringed: where the part in your hand would snap to
 *   selected, over         Sets of part ids: ringed, and ringed with dashes (what a press would select). Drawn over everything, so a piece
 *                          behind others still shows
 *   see                    the eye: a `flatView` (orbit3d.js), its turn under a quarter; the corner view without one
 *   box { x, y, w, h }     the part of the picture shown; without one, all of it
 *   rough                  true while it is being turned: no holes and no 40 mm lines, so a big model keeps up
 *   marks                  the joined holes, drawn over a faint model: [{ key, at, n, on, lit }] (on: a dowel goes there)
 */
export function buildSvg(parts, { floor = null, cursor = null, ghost = null, focus = null, sockets = true, title = '', marks = null, aim = null, selected = null, over = null, see = CORNER, box = null, rough = false, minHeight = 2 * GRID } = {}) {
  const isoPath = pathIn(see); const under = below(see);
  const list = modelBoxes(parts);
  if (under && !rough) holesBelow(list, parts);
  if (ghost) for (const b of worldBoxes(ghost)) list.push({ ...b, fill: colourCss(ghost.colour), pid: 'ghost', ghost: true });
  const ordered = orderBoxes(list, see);
  const kin = new Map(); for (const b of list) if (b.one) { if (!kin.has(b.one)) kin.set(b.one, []); kin.get(b.one).push(b); }
  const roads = see.toward[1] > 0.12 ? roadTops(ghost ? [...parts, ghost] : parts, see) : new Map();      // nearly edge on, a sign is a smear
  const vb = box || viewBounds(floor, list, floor ? minHeight : 0, see);
  let body = '';
  if (floor) {
    const f = floorOf(floor);
    const pts = [[0, 0, 0], [f.w, 0, 0], [f.w, 0, f.d], [0, 0, f.d]];
    body += `<path data-floor="" d="${isoPath(pts)}" style="fill:${under ? 'none' : 'var(--bb-floor, var(--surface-alt, #e8e4cf))'}" stroke="var(--bb-edge, #8a8470)" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
    let g = '';
    for (let x = GRID; x < f.w; x += GRID) g += isoPath([[x, 0, 0], [x, 0, f.d]]).replace(/Z$/, '');
    for (let z = GRID; z < f.d; z += GRID) g += isoPath([[0, 0, z], [f.w, 0, z]]).replace(/Z$/, '');
    if (g) body += `<path d="${g}" fill="none" stroke="var(--bb-edge, #8a8470)" stroke-opacity="0.45" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  }
  for (const b of ordered) {
    const faint = focus != null && !b.ghost && b.pid !== focus;
    const op = b.ghost ? 0.55 : faint || marks ? 0.35 : 1;
    body += `<g data-pid="${esc(b.pid)}"${b.ghost ? ' data-ghost=""' : ''}${op < 1 ? ` opacity="${op}"` : ''} style="--bk:${esc(b.fill)}">`;
    for (const [face, pts, shade] of faceList(b, see)) {
      const d = isoPath(pts);
      body += `<path class="bk-face" data-face="${face}" d="${d}" style="fill:var(--bk)"/>`;
      if (shade) body += `<path d="${d}" fill="black" fill-opacity="${shade}" pointer-events="none"/>`;
    }
    const road = roads.get(b.pid);
    if (road) body += road;
    const lines = rough ? '' : isoGridLines(b).map((l) => (under && l.every((p) => p[1] === b.y1) ? l.map((p) => [p[0], b.y0, p[2]]) : l)).map(([a, c]) => isoPath([a, c]).replace(/Z$/, '')).join('');
    if (lines) body += `<path d="${lines}" fill="none" stroke="black" stroke-opacity="0.1" stroke-width="1" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
    if (sockets && !rough && b.sockets.length) body += `<path data-sockets="${b.sockets.length}" d="${b.sockets.map((s) => isoPath(isoSocketPts(s))).join('')}" fill="black" fill-opacity="0.35" pointer-events="none"/>`;
    // Where a piece ENDS is far darker than the 40 mm lines across it: Mike took those for the joins between pieces (2026-12-25).
    for (const [face, pts] of faceList(b, see)) {
      const line = b.one ? outerEdges(face, pts, kin.get(b.one), isoPath) : isoPath(pts);      // a merged piece has no joins to draw
      if (line) body += `<path d="${line}" fill="none" stroke="black" stroke-opacity="0.8" stroke-width="2"`
        + `${b.ghost ? ' stroke-dasharray="4 3"' : ''} stroke-linejoin="round" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
    }
    body += '</g>';
  }
  for (const m of marks || []) {
    const face = m.n[1] ? 'top' : m.n[2] ? 'left' : 'right';
    const d = isoPath(isoSocketPts({ at: m.at, face }));
    body += `<g data-joint="${esc(m.key)}" data-on="${m.on ? 1 : 0}" style="cursor:pointer">`
      + `${m.lit ? `<path data-joint-lit="" d="${d}" fill="none" stroke="var(--scan-ring, var(--focus, #1a5fb4))" stroke-width="12" vector-effect="non-scaling-stroke"/>` : ''}`
      + `<path d="${d}" fill="${m.on ? 'var(--text-strong, #111)' : 'var(--surface, #fff)'}" stroke="var(--surface, #fff)" stroke-width="5" vector-effect="non-scaling-stroke"/>`
      + `<path d="${d}" fill="${m.on ? 'var(--text-strong, #111)' : 'var(--surface, #fff)'}" stroke="var(--text-strong, #111)" stroke-width="2" vector-effect="non-scaling-stroke"/></g>`;
  }
  for (const [ids, name, dash] of [[over, 'over', ' stroke-dasharray="7 5"'], [selected, 'selected', '']]) {
    if (!ids?.size) continue;
    const mine = list.filter((b) => ids.has(b.pid) && !b.ghost);
    // One line round all of them: each box's outline is drawn thick, and what is inside any of them is masked away.
    const d = mine.map((q) => (under ? { ...q, y0: q.y1, y1: q.y0 } : q)).map((b) => isoPath([[b.x0, b.y1, b.z0], [b.x1, b.y1, b.z0], [b.x1, b.y0, b.z0], [b.x1, b.y0, b.z1], [b.x0, b.y0, b.z1], [b.x0, b.y1, b.z1]])).join('');
    const all = `x="${fmt(vb.x - vb.w * 4)}" y="${fmt(vb.y - vb.h * 4)}" width="${fmt(vb.w * 9)}" height="${fmt(vb.h * 9)}"`;
    body += `<mask id="bb-round-${name}" maskUnits="userSpaceOnUse" ${all}><rect ${all} fill="white"/><path d="${d}" fill="black"/></mask><g data-${name}="${ids.size}" mask="url(#bb-round-${name})" pointer-events="none">`
      + `<path d="${d}" fill="none" stroke="var(--surface, #fff)" stroke-width="14" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
      + `<path d="${d}" fill="none" stroke="var(--scan-ring, var(--focus, #1a5fb4))" stroke-width="9"${dash} stroke-linejoin="round" vector-effect="non-scaling-stroke"/></g>`;
  }
  if (aim) {
    const d = isoPath(isoSocketPts({ at: aim.at, face: aim.n[1] ? 'top' : aim.n[2] ? 'left' : 'right' }));
    body += `<path data-aim="" d="${d}" fill="none" stroke="var(--surface, #fff)" stroke-width="8" vector-effect="non-scaling-stroke" pointer-events="none"/>`
      + `<path d="${d}" fill="none" stroke="var(--scan-ring, var(--focus, #1a5fb4))" stroke-width="4" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
  }
  if (cursor && floor) {
    const y = heightAt(parts, cursor.x, cursor.z);
    const x0 = cursor.x * GRID; const z0 = cursor.z * GRID;
    const ring = isoPath([[x0, y, z0], [x0 + GRID, y, z0], [x0 + GRID, y, z0 + GRID], [x0, y, z0 + GRID]]);
    body += `<path data-cursor="" d="${ring}" fill="none" stroke="var(--surface, #fff)" stroke-width="7" vector-effect="non-scaling-stroke" pointer-events="none"/>`
      + `<path d="${ring}" fill="none" stroke="var(--scan-ring, var(--focus, #1a5fb4))" stroke-width="4" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
  }
  return `<svg class="bb-svg" viewBox="${[vb.x, vb.y, vb.w, vb.h].map(fmt).join(' ')}" preserveAspectRatio="xMidYMid meet" role="img"`
    + ` aria-label="${esc(title)}" data-parts="${(parts || []).length}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}

/**
 * The tops of road pieces, drawn: part id -> SVG. Asphalt inside a curb of the piece's own color, joined up with the road beside it, and
 * on each 40 mm cell a pad of its own, since each one is a space to land on whichever piece it is part of (Mike, 2026-12-25: "every 40
 * millimeter square that's on the road would be like a space that you step on when you roll"). On that, a sign on a marked space: an arrow, a star, a
 * question mark, or how many stars it is worth.
 * A DRAWING AND NOT A SHADER (shader_view.js): those are a moving picture on a canvas of its own, and a model is one SVG that has
 * to turn, print and sit in a room. The signs are shapes as well as colors, so they do not depend on seeing the color.
 */
const ASPHALT = '#3d4148'; const PAD = '#737a85'; const PAINT = '#f4efe0'; const CURB = 5;     // CURB mm: a rim that still shows on a board 12 cells wide
function roadTops(parts, see) {
  const isoPath = pathIn(see);
  const out = new Map();
  const cells = roadCells(parts);
  if (!cells.length) return out;
  const top = (c, pts) => isoPath(pts.map(([x, z]) => [(c.x + 0.5) * GRID + x, c.y, (c.z + 0.5) * GRID + z]));
  const there = new Set(cells.map((c) => `${c.x},${c.y},${c.z}`));
  for (const c of cells) {
    const joins = ROAD_WAYS.filter(([dx, dz]) => there.has(`${c.x + dx},${c.y},${c.z + dz}`));
    const m = GRID / 2 - CURB; const e = GRID / 2;
    let s = `<path data-road="" d="${top(c, [[-m, -m], [m, -m], [m, m], [-m, m]])}`;
    for (const [dx, dz] of joins) s += top(c, dx ? [[dx * m, -m], [dx * e, -m], [dx * e, m], [dx * m, m]] : [[-m, dz * m], [m, dz * m], [m, dz * e], [-m, dz * e]]);
    const q = 12;      // half the pad, mm: wide enough for a sign, with asphalt showing between one pad and the next
    s += `" fill="${ASPHALT}"/><path data-pad="" d="${top(c, [[-q, -q], [q, -q], [q, q], [-q, q]])}" fill="${PAD}" stroke="${PAINT}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
    const at = see.project((c.x + 0.5) * GRID, c.y, (c.z + 0.5) * GRID).map(fmt);
    if (c.space === 'start') {
      const [ax, az] = ROAD_WAYS[c.rot]; const p = (f, r) => [ax * f - az * r, az * f + ax * r];
      s += `<path data-space="start" d="${top(c, [p(13, 0), p(1, 11), p(1, 4), p(-12, 4), p(-12, -4), p(1, -4), p(1, -11)])}" fill="${PAINT}"/>`;
    } else if (c.space === 'bonus') {
      const star = Array.from({ length: 10 }, (_, i) => { const t = (i / 10) * Math.PI * 2 - Math.PI / 4 * 3; const r = i % 2 ? 5.5 : 13; return [r * Math.cos(t), r * Math.sin(t)]; });
      s += `<path data-space="bonus" d="${top(c, star)}" fill="#ffd45e"/>`;
    } else if (c.space || c.stars) {
      s += `<text data-space="${c.space || `stars-${c.stars}`}" x="${at[0]}" y="${at[1]}" dy=".36em" text-anchor="middle" font-family="sans-serif" font-weight="800" font-size="${c.stars ? 17 : 24}" fill="${c.stars ? '#ffd45e' : PAINT}">${c.stars ? `${c.stars}★` : '?'}</text>`;
    }
    out.set(c.pid, `${out.get(c.pid) || '<g data-top="road" pointer-events="none">'}${s}`);
  }
  for (const [k, v] of out) out.set(k, `${v}</g>`);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// WHERE A PRESS LANDED: a point in the picture's own units -> the cell under it (the floor, a part's top, or the
// column of a part whose side was pressed), and the part. Pure, so a suite can test it with no layout.
// ---------------------------------------------------------------------------------------------------------------
function inside(pt, poly) {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i]; const [bx, by] = poly[(i + 1) % poly.length];
    const c = (bx - ax) * (pt[1] - ay) - (by - ay) * (pt[0] - ax);
    if (Math.abs(c) < 1e-9) continue;
    const s = c > 0 ? 1 : -1;
    if (!sign) sign = s; else if (s !== sign) return false;
  }
  return true;
}
const clampI = (v, a, b) => Math.max(a, Math.min(b, v));

/** { x, z, pid } for the point (sx, sy) of the picture, or null (off the floor and every part). */
export function pickAt(parts, floor, sx, sy, full = false, see = CORNER) {
  const f = floorOf(floor);
  const ordered = orderBoxes(modelBoxes(parts), see);
  for (let i = ordered.length - 1; i >= 0; i--) {
    const b = ordered[i];
    for (const [face, pts] of faceList(b, see)) {
      const poly = pts.map((p) => see.project(...p));
      if (!inside([sx, sy], poly)) continue;
      const at = face === 'right' ? see.on(0, b.x1, sx, sy) : face === 'left' ? see.on(2, b.z1, sx, sy) : see.on(1, face === 'top' ? b.y1 : b.y0, sx, sy);
      if (!at) continue;
      const x = !full && face === 'right' ? b.x1 - 1 : at[0]; const z = !full && face === 'left' ? b.z1 - 1 : at[2];
      // The cell whose middle the box covers, where it has one (a 5 mm wall may cover none: then the cell it is in).
      const cell = (v, lo, hi) => clampI(Math.floor(v / GRID), Math.floor(lo / GRID), Math.max(Math.floor(lo / GRID), Math.ceil(hi / GRID) - 1));
      const hit = { x: cell(x, b.x0, b.x1), z: cell(z, b.z0, b.z1), pid: b.pid };
      if (full) Object.assign(hit, { face, at });
      return hit;
    }
  }
  const at = see.on(1, 0, sx, sy);
  if (!at) return null;
  const [x, , z] = at;
  if (x < 0 || z < 0 || x >= f.w || z >= f.d) return null;
  return { x: Math.floor(x / GRID), z: Math.floor(z / GRID), pid: null };
}

/** The place (mm) a point of the picture is over, on the level `y` mm up: what a drag follows. Level with your eye there is no telling
 *  how far away it is, so only left and right count. Pure. */
export function floorPoint(sx, sy, y = 0, see = CORNER) {
  const at = Math.abs(see.toward[1]) > 0.1 ? see.on(1, y, sx, sy) : see.right.map((r) => (r * sx) / see.scale);
  return { x: at[0], z: at[2] };
}

/** The hole a press on a part's SIDE is nearest to: { pid, i }, or null (a top, the floor, or a side with no hole there). Pure. */
export function pickSpot(parts, floor, sx, sy, see = CORNER) {
  const hit = pickAt(parts, floor, sx, sy, true, see);
  if (!hit?.pid || hit.face === 'top') return null;
  const under = hit.face === 'bottom';
  const a = under ? 1 : hit.face === 'right' ? 0 : 2;
  let best = null; let near = GRID;   // no further than a cell: past that the press was not on that hole's square
  worldSockets(parts.find((p) => p.id === hit.pid)).forEach((s, i) => {
    if (s.n[a] !== (under ? -1 : 1) || Math.abs(s.at[a] - hit.at[a]) > 0.01) return;
    const d = Math.hypot(s.at[0] - hit.at[0], s.at[1] - hit.at[1], s.at[2] - hit.at[2]);
    if (d < near) { near = d; best = { pid: hit.pid, i }; }
  });
  return best;
}

// ---------------------------------------------------------------------------------------------------------------
// LOOKING FROM ANOTHER SIDE: the model turned `k` quarters about the floor, so the drawing and the picking above need
// know nothing about it. A part's holes keep their numbers. Pure.
// ---------------------------------------------------------------------------------------------------------------
export function viewFrom(parts, floor, k) {
  const f = floorOf(floor);
  let list = parts || []; let { w, d } = f;
  for (let i = 0; i < ((k % 4) + 4) % 4; i++) {
    const D = d;
    list = list.map((p) => ({ ...p, rot: (p.rot + 1) % 4, x: D - p.z - footprint(p).d, z: p.x }));
    [w, d] = [d, w];
  }
  return { parts: list, floor: { w, d } };
}
/** A place (mm) of the model as it is seen from side `k`, and back again. */
export function pointFrom([x, y, z], floor, k) {
  let { w, d } = floorOf(floor);
  for (let i = 0; i < ((k % 4) + 4) % 4; i++) { [x, z] = [d - z, x]; [w, d] = [d, w]; }
  return [x, y, z];
}
export const pointBack = (p, floor, k) => pointFrom(p, viewFrom([], floor, k).floor, 4 - (((k % 4) + 4) % 4));
/** A cell of the model as it is seen from side `k`, and back again. `floor` is the model's own. */
export function cellFrom(c, floor, k) {
  const f = floorOf(floor); let { x, z } = c; let w = f.w / GRID; let d = f.d / GRID;
  for (let i = 0; i < ((k % 4) + 4) % 4; i++) { [x, z] = [d - 1 - z, x]; [w, d] = [d, w]; }
  return { x, z };
}
export function cellBack(c, floor, k) {
  const v = viewFrom([], floor, k);
  return cellFrom(c, v.floor, 4 - (((k % 4) + 4) % 4));
}

// ---------------------------------------------------------------------------------------------------------------
// THE MATCH (Build it): the same parts in the same places and colours, wherever on the floor it was built and
// whichever way round the whole model is turned. A brick turned a quarter is the same brick (it is the same box);
// a bracket turned is not (its boxes differ), which is what "rotation-insensitive where sensible" means here.
// ---------------------------------------------------------------------------------------------------------------
const boxKey = (b) => [b.x0, b.y0, b.z0, b.x1, b.y1, b.z1].join(',');
function shapes(parts, colours) {
  return (parts || []).map((p) => ({
    kind: p.part, colour: colours ? normalizeColour(p.colour) : '',
    boxes: worldBoxes(p).map((b) => ({ x0: b.x0, y0: b.y0, z0: b.z0, x1: b.x1, y1: b.y1, z1: b.z1 })),
  }));
}
function turned(list, k) {
  if (!k) return list;
  return list.map((s) => ({ ...s, boxes: s.boxes.map((b) => {
    const pts = [[b.x0, b.z0], [b.x1, b.z1]].map(([x, z]) => {
      let a = x; let c = z;
      for (let i = 0; i < k; i++) { const t = a; a = -c; c = t; }
      return [a, c];
    });
    return { ...b, x0: Math.min(pts[0][0], pts[1][0]), x1: Math.max(pts[0][0], pts[1][0]), z0: Math.min(pts[0][1], pts[1][1]), z1: Math.max(pts[0][1], pts[1][1]) };
  }) }));
}
const minCorner = (s) => s.boxes.reduce((m, b) => [Math.min(m[0], b.x0), Math.min(m[1], b.z0)], [Infinity, Infinity]);
const sigOf = (s, dx, dz) => `${s.kind}|${s.colour}|${s.boxes.map((b) => boxKey({ ...b, x0: b.x0 + dx, x1: b.x1 + dx, z0: b.z0 + dz, z1: b.z1 + dz })).sort().join(';')}`;

/**
 * How `attempt` compares with `target` (pure): { same, right, total, missing, extra }. `right` is the most parts
 * that line up, over every turn of the whole model and every shift that puts one of its parts on one of the target's.
 *   colours  true (default): a part must be the same colour to count
 *   turns    true (default): the whole model may be turned a quarter, a half or three quarters
 */
export function matchBuilds(target, attempt, { colours = true, turns = true } = {}) {
  const T = shapes(target, colours);
  const want = new Map();
  for (const s of T) { const k = sigOf(s, 0, 0); want.set(k, (want.get(k) || 0) + 1); }
  const A0 = shapes(attempt, colours);
  let best = 0;
  for (let k = 0; k < (turns ? 4 : 1); k++) {
    const A = turned(A0, k);
    const shifts = new Set(['0,0']);
    for (const a of A) for (const t of T) {
      if (a.kind !== t.kind) continue;
      const [ax, az] = minCorner(a); const [tx, tz] = minCorner(t);
      shifts.add(`${tx - ax},${tz - az}`);
    }
    for (const sh of shifts) {
      const [dx, dz] = sh.split(',').map(Number);
      const left = new Map(want);
      let n = 0;
      for (const a of A) {
        const key = sigOf(a, dx, dz);
        const c = left.get(key) || 0;
        if (c > 0) { left.set(key, c - 1); n++; }
      }
      if (n > best) best = n;
    }
  }
  const total = T.length;
  return { same: best === total && A0.length === total, right: best, total, missing: total - best, extra: A0.length - best };
}

// ---------------------------------------------------------------------------------------------------------------
// FILES: a build as a file for the Nimrod folder, and back; the CAD side's assemblies read in.
// ---------------------------------------------------------------------------------------------------------------
export const FILE_ABOUT = 'A model built from Nimrod parts in the brick builder. Sizes and places in mm on the 40 mm grid: '
  + 'x along the width, y up, z toward the front; tip is which side is up, then rot is quarter turns about the vertical; to is the part it is held to; color is the theme\'s brick '
  + 'color (theme1..theme5) or your own (#rrggbb).';

/** The build as the text of a .json file (pretty: a person may open it). */
export function toFile(build) {
  const b = normalizeBuild(build);
  return `${JSON.stringify({ ...b, about: FILE_ABOUT }, null, 2)}\n`;
}
/** A file's text as a build, or null. Reads our own files and the CAD side's assemblies (`nimrod-assembly/1`). */
export function fromFile(text) {
  let doc;
  try { doc = JSON.parse(String(text || '')); } catch { return null; }
  if (doc && doc.schema === 'nimrod-assembly/1') return fromAssembly(doc).build;
  if (!doc || (doc.schema && doc.schema !== SCHEMA) || !Array.isArray(doc.parts)) return null;
  return normalizeBuild({ ...doc, id: newId() });
}
/** A safe file name for a build: "my-desk.json". */
export const fileNameFor = (build) => `${(cleanName(build?.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'build')}.json`;

/**
 * A CAD assembly (design-assets/bricks/scenes/<id>.json) as a build: { build, left }. Every BRICK comes in exactly
 * (a brick is a box: its bounding box in the CAD frame, +Z up, is its size and place here). A bracket or a corner is
 * held to the side of something in the real model, which this builder cannot do yet (things fall down, header), so
 * they are counted in `left` and left out, rather than drawn somewhere they are not.
 */
export function fromAssembly(doc) {
  const parts = [];
  const left = {};
  for (const [i, q] of (Array.isArray(doc?.parts) ? doc.parts : []).entries()) {
    const id = String(q?.part || '');
    const bb = q?.bbox_mm;
    if (/^brick_/.test(id) && bb && Array.isArray(bb.min) && Array.isArray(bb.max)) {
      const [x0, y0, z0] = bb.min.map(Number); const [x1, y1, z1] = bb.max.map(Number);
      parts.push({ id: `p${i + 1}`, part: 'brick', w: x1 - x0, l: y1 - y0, h: z1 - z0, x: x0, z: y0, y: z0, rot: 0, colour: 'theme1' });
    } else {
      const kind = id.startsWith('bracket_corner3') ? 'corner' : id.startsWith('bracket_') ? 'bracket' : 'other';
      left[kind] = (left[kind] || 0) + 1;
    }
  }
  const build = normalizeBuild({ id: newId(), name: String(doc?.title || 'Model'), floor: { w: 4 * GRID, d: 4 * GRID }, parts });
  return { build, left };
}

// ---------------------------------------------------------------------------------------------------------------
// TO START FROM: two of the room's pieces as a person could build them on screen, from big pieces (no printer cap):
// the desk's top is ONE 1280 x 640 slab here, where the published desk_v1 is eight 320 mm slabs (the CAD side splits
// every run at its catalogue's 320 mm).
// ---------------------------------------------------------------------------------------------------------------
const P = (id, part, w, l, h, x, z, colour = 'theme1', rot = 0) => ({ id, part, w, l, h, x, z, y: 0, rot, colour });
export const EXAMPLES = Object.freeze({
  desk: Object.freeze({ name: 'Desk', floor: { w: 1280, d: 640 }, parts: [
    P('p1', 'brick', 80, 80, 720, 0, 0), P('p2', 'brick', 80, 80, 720, 1200, 0), P('p3', 'brick', 80, 80, 720, 0, 560),
    P('p4', 'brick', 80, 80, 720, 1200, 560), P('p5', 'brick', 1280, 640, 40, 0, 0, 'theme2'),
  ] }),
  sideTable: Object.freeze({ name: 'Side table', floor: { w: 480, d: 480 }, parts: [
    P('p1', 'brick', 80, 80, 480, 0, 0), P('p2', 'brick', 80, 80, 480, 400, 0), P('p3', 'brick', 80, 80, 480, 0, 400),
    P('p4', 'brick', 80, 80, 480, 400, 400), P('p5', 'brick', 480, 480, 40, 0, 0, 'theme2'),
  ] }),
  // From the printed pieces: a 160 plate, two 80 boxes and a wide tray in front: 160 x 160 x 85, so a 180 mm printer takes it.
  organizer: Object.freeze({ name: 'Desk organizer', floor: { w: 320, d: 320 }, parts: [
    P('p1', 'baseplate', 160, 160, 5, 80, 80, 'theme2'), P('p2', 'box4', 80, 80, 80, 80, 80), P('p3', 'box4', 80, 80, 80, 160, 80, 'theme3'),
    P('p4', 'box4', 160, 80, 40, 80, 160),
  ] }),
});
export const EXAMPLE_LABELS = Object.freeze({ desk: 'A desk', sideTable: 'A side table', organizer: 'A desk organizer' });
/** An example as a new build of your own. */
export function exampleBuild(key) {
  const e = EXAMPLES[key];
  return e ? normalizeBuild({ ...e, id: newId(), parts: e.parts.map((p) => ({ ...p })) }) : null;
}

// ---------------------------------------------------------------------------------------------------------------
// A BUILD IN A ROOM: the recipe entry a 2D room draws (room_scene.js, item kind 'build', standing on the floor like
// furniture). The entry CARRIES its parts, so a room draws it with nothing to look up and a room shared or exported
// keeps its model; `freshRoomBuilds` brings an entry up to date from the person's saved models (by `build` id).
// THE SEAM, said in the report: a room draws one when its recipe holds it; nothing yet offers "put this model in
// the room" from a room's editor, and the 3D and flattened rooms do not draw one yet.
// ---------------------------------------------------------------------------------------------------------------
// Stage px per mm of the drawing: the published desk (1280 mm wide) is drawn ~210 px wide in a room (room_parts.js
// FURNITURE.desk box), and its three-quarter drawing is ~1660 units across, so 0.12 keeps a built desk the size of the
// drawn one.
export const ROOM_PX_PER_MM = 0.12;
export const BUILD_REF = /^build:([\w-]{1,40})$/;
/** The recipe entry for `build` standing at x% across the room, its feet at `ground`%. */
export function roomItemFor(build, { x = 50, ground = 86, scale = 1 } = {}) {
  const b = normalizeBuild(build);
  return { kind: 'build', id: `build:${b.id}`, build: b.id, x, y: ground, ground, scale, name: b.name, parts: b.parts };
}
/** A recipe with every `build` entry's parts refreshed from `lookup(id) -> build | null` (pure; others untouched). */
export function freshRoomBuilds(recipe, lookup) {
  if (!recipe || !Array.isArray(recipe.items) || typeof lookup !== 'function') return recipe;
  let changed = false;
  const items = recipe.items.map((it) => {
    if (!it || it.kind !== 'build' || !it.build) return it;
    let b = null;
    try { b = lookup(it.build); } catch { b = null; }
    const n = b ? normalizeBuild(b) : null;
    if (!n || JSON.stringify(n.parts) === JSON.stringify(it.parts)) return it;
    changed = true;
    return { ...it, parts: n.parts, name: n.name };
  });
  return changed ? { ...recipe, items } : recipe;
}
/** The box (stage px, before depth) a build takes in a room. */
export function roomBoxFor(build) {
  const b = normalizeBuild(build);
  const boxes = modelBoxes(b.parts);
  if (!boxes.length) return [40, 40];
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const bx of boxes) { const r = rectOf(bx); x0 = Math.min(x0, r.x0); x1 = Math.max(x1, r.x1); y0 = Math.min(y0, r.y0); y1 = Math.max(y1, r.y1); }
  return [Math.max(8, (x1 - x0) * ROOM_PX_PER_MM), Math.max(8, (y1 - y0) * ROOM_PX_PER_MM)];
}
