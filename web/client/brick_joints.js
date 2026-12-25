// brick_joints.js — WHERE THE DOWELS GO, AND WHAT TO PRINT, for a model from the Brick builder. No DOM.
//
// Mike, 2026-12-24: "have it give you the inventory of like, hey, these are the pieces you would need to print if you
// wanted to build it, then you could decide on dowels ... if I have like two large plates next to each other, I don't
// always put a dowel in every hole ... autofill any connected holes, or like a practical autofill that does it like,
// okay, this is enough to hold it, but not wasting the dowels."
//
// A JOINT is a hole of one part meeting a hole of another (brick_builder.js `jointsOf`). A dowel is the CAD side's
// CONN_10 collar: 10 mm long, 5 mm into each part. So a 5 mm wall's hole has room for ONE dowel, not one from each
// side; with three walls in a row the fills below share the holes out, and say how many joints are left without.
//
// THE PRACTICAL FILL, argued. Per pair of touching parts: the two joints furthest apart (one dowel lets a part spin,
// two do not), then one more wherever a joint is over REACH from every dowel chosen. REACH 160 mm: the largest plate
// that has been printed, so a 160 plate gets two and a long run gets one about every 160 mm. FOR fewer: each is a
// small print and a push fit. AGAINST: a thin plate can lift between dowels, and nobody has measured how far; "Every
// joined hole" and "Place my own" are there for that. A guess to test with a real print.

import { jointsOf, worldSockets, normalizeDowels, specOf } from './brick_builder.js';
import { baseplateId } from './baseplate_art.js';

export const REACH = 160;
export const DOWEL_ID = 'CONN_10_collar_v1';
const DOWEL_HALF = 5;   // how far one dowel goes into a part, mm (conn_10_collar_v1.py LENGTH / 2)

const apart = (a, b) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]);
const seamOf = (j) => [j.a, j.b].sort().join('~');

/** Room left in each hole, as `{ free(joint), take(joint) }`. */
function rooms(parts) {
  const holes = new Map(parts.map((p) => [p.id, worldSockets(p)]));
  const used = new Map();
  const ends = (j) => [[j.a, j.ai], [j.b, j.bi]].map(([id, i]) => {
    const s = holes.get(id)[i];
    return { k: `${id}.${s.bore}`, room: s.deep >= 2 * DOWEL_HALF ? 2 : 1 };
  });
  return {
    free: (j) => ends(j).every((e) => (used.get(e.k) || 0) < e.room),
    take: (j) => { for (const e of ends(j)) used.set(e.k, (used.get(e.k) || 0) + 1); },
  };
}

function nextPractical(left, got) {
  if (!left.length) return null;
  const far = (from) => left.reduce((best, j) => {
    const d = Math.min(...from.map((g) => apart(g, j)));
    return d > best.d ? { j, d } : best;
  }, { j: null, d: -1 });
  if (!got.length) return far([left[0]]).j;            // an end of the seam, not its middle
  const next = far(got);
  return got.length < 2 || next.d > REACH ? next.j : null;
}

/**
 * The dowels for a build: { joints, on, seams, bare, blocked }. `on` is the Set of joint keys that get one; `seams` how many
 * pairs of parts have holes in line, `bare` how many of those got no dowel, `blocked` how many joints cannot take one
 * because the dowel on the other side of a thin wall fills the hole. `dowels` defaults to the build's own choice. Pure.
 */
export function dowelPlan(build, dowels = build?.dowels) {
  const parts = build?.parts || [];
  const joints = jointsOf(parts);
  const d = normalizeDowels(dowels) || { mode: 'none', own: [] };
  const on = new Set();
  const seams = new Map();
  for (const j of joints) { const k = seamOf(j); if (!seams.has(k)) seams.set(k, []); seams.get(k).push(j); }
  const room = rooms(parts);
  const take = (j) => { if (on.has(j.key) || !room.free(j)) return false; room.take(j); on.add(j.key); return true; };
  if (d.mode === 'own') {
    const by = new Map(joints.map((j) => [j.key, j]));
    for (const k of d.own) if (by.has(k)) take(by.get(k));
  }
  if (d.mode === 'all' || d.mode === 'practical') {
    // Turn about, one joint from each pair of parts at a time, so a wall between two others shares its holes.
    const turns = [...seams.values()].map((list) => ({ left: [...list], got: [] }));
    for (let went = true; went;) {
      went = false;
      for (const t of turns) {
        t.left = t.left.filter((j) => !on.has(j.key) && room.free(j));
        const j = d.mode === 'all' ? t.left[0] : nextPractical(t.left, t.got);
        if (j && take(j)) { t.got.push(j); went = true; }
      }
    }
  }
  let bare = 0;
  for (const list of seams.values()) if (!list.some((j) => on.has(j.key))) bare += 1;
  return { joints, on, seams: seams.size, bare, blocked: joints.filter((j) => !on.has(j.key) && !room.free(j)).length };
}

/** Whether joint `key` could take a dowel beside those already in `own`. Pure. */
export function dowelFits(build, own, key) {
  return dowelPlan(build, { mode: 'own', own: [...own.filter((k) => k !== key), key] }).on.has(key);
}

/** How many separate pieces the dowels (or, with `touching`, the holes in line) leave the model in. Pure. */
export function piecesHeld(build, plan, touching = false) {
  const root = new Map(build.parts.map((p) => [p.id, p.id]));
  const find = (k) => { while (root.get(k) !== k) k = root.get(k); return k; };
  for (const j of plan.joints) if (touching || plan.on.has(j.key)) root.set(find(j.a), find(j.b));
  return new Set(build.parts.map((p) => find(p.id))).size;
}

/** A part's print file, by the CAD side's own naming (nimrod_bricks.py, modl_brackets_v3.py). A part lying down is the same file. */
export function printId(p) {
  const spec = specOf(p);
  const [w, d, h] = spec.dims;
  switch (spec.part) {
    case 'brick': return `brick_${[w, d, h].sort((a, b) => a - b).join('x')}_v1`;
    case 'baseplate': return baseplateId(w, d, h);
    case 'flat': return baseplateId(w, d, h)?.replace('_sockets_', '_sockets_closed_') || null;   // row 2.82's closed face, up
    case 'lbracket': return `bracket_L${w}x40x5_v1`;
    case 'corner3': return 'bracket_corner3_40_v1';
    case 'plateI': case 'plateL': case 'plateT': return `plate_${spec.shape}${w}x${d}x5_v1`;
    case 'box4': case 'frame4': return `modl_${spec.part}_${Math.min(w, d)}x${Math.max(w, d)}x${h}_plain`;
    default: return `modl_${spec.part === 'corner' ? 'corner3' : spec.part}_${w}x${d}x${h}_plain`;
  }
}

/** Whether a size (mm) goes on a square build plate of `bed` mm that is as tall as it is wide. Pure. */
export const fitsBed = (dims, bed) => Math.max(...dims) <= bed;

/** What to print: { rows: [{ id, title, count, fits }], parts, dowels, tooBig }. Pure. */
export function inventory(build, { bed = 256, plan = dowelPlan(build) } = {}) {
  const rows = new Map();
  for (const p of build.parts) {
    const id = printId(p);
    if (!rows.has(id)) rows.set(id, { id, title: specOf(p).title, count: 0, fits: fitsBed(specOf(p).dims, bed) });
    rows.get(id).count += 1;
  }
  const list = [...rows.values()].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
  return { rows: list, parts: build.parts.length, dowels: plan.on.size, tooBig: list.filter((r) => !r.fits).length };
}

/** The list as plain text, to copy. */
export function inventoryText(build, inv) {
  const lines = inv.rows.map((r) => `${r.count} x ${r.title} (${r.id})${r.fits ? '' : ' - too big for your build plate'}`);
  if (inv.dowels) lines.push(`${inv.dowels} x Dowel, 10 mm (${DOWEL_ID})`);
  return `${build.name}\n${lines.join('\n')}\n`;
}
