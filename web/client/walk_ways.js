// walk_ways.js — WHERE SOMEBODY CAN STAND, AND THE BEST WAY FROM HERE TO THERE (row 2.895, step 3). Numbers in, numbers out: no picture and no clock.
//
// Mike, 2026-12-29: "It would be nice to have some sort of like nav mesh system ... okay, these tiles it can walk on"; "you lay out a sidewalk, and okay, the
// guard knows, okay, follow this sidewalk, or you put a guard down and you say, okay, patrol this area, and they would take the sidewalk as the most likely path."
//
// CHECKED FIRST (register.py --find path / walk / reach): walker.js moves a body among boxes but does not know the way; brick_dungeon.js `walkable` says which
// squares a figure can get to, not how, nor which way is liked best; brick_board.js follows a road from piece to piece. Nothing finds a way around something.
//
// SQUARES, AND OUR OWN CODE. FOR Recast (MIT, what Godot, Unity, and Unreal are built on; it has a web version): polygons, so big places are quick. AGAINST, for
// now: a program of its own to load on a small computer, for rooms a few steps wide. So the words here are Recast's ideas under plain names, and it could be put
// behind these same functions: wide (agentRadius, twice), tall (agentHeight), step (agentMaxClimb), square (cellSize). No code is taken from it.
//
//   A PLACE TO WALK IN   { size: [wide, high, deep], floor, solids }      its middle at 0,0 as walker.js has it, in metres (or any one measure)
//     solids   [{ x, z, y, w, h, d, id, walk }]    boxes, y the bottom, w and d whole. As walker.js takes them, and `walk` { how, cost } from tag_find.js walkOf
//     floor    { how, cost } of the bottom of it all, or null when there is nothing to stand on there
//   WHO                  { wide, tall, step, does }     `does`: which of model_tags.js HOW they can: a fish ['swim'], a person ['walk', 'climb', 'wade']
//
// THE SIZE OF WHO WALKS DECIDES MOST OF IT: a stool is a wall to a mouse and a step to a giant, and a frying pan is a floor to somebody small enough. So nothing
// is marked for its size. One square can be stood on at more than one height: under a table, and on it.

/** A person, by walker.js's own numbers, who can climb and wade. */
export const PERSON = Object.freeze({ wide: 0.44, tall: 1.3, step: 0.22, does: Object.freeze(['walk', 'climb', 'wade']) });
/** The most squares: past this they are made bigger, so a town takes no longer than a house. 40,000 is 200 each way. A guess, not measured on a Pi yet. */
export const SQUARES_MOST = 40000;
const NEAR = 1e-6, PLAIN = Object.freeze({ how: 'walk', cost: 1 });
const byWay = (w) => ({ how: w?.how || 'walk', cost: w?.cost > 0 ? w.cost : 1 });

/**
 * Everywhere this walker can stand: a `ground` for wayTo and nearestSpot. A square is a quarter of how wide they are: Recast's own advice is a half to a third
 * of the radius, and a gap they fit through is then found wherever it lies. Pure.
 */
export function groundFor({ size, floor = PLAIN, solids = [] }, who = PERSON) {
  const W = { ...PERSON, ...who }, [w, , d] = size, square = Math.max(W.wide / 4, Math.sqrt((w * d) / SQUARES_MOST)), nx = Math.max(1, Math.round(w / square)), nz = Math.max(1, Math.round(d / square));
  const sx = w / nx, sz = d / nz, half = W.wide / 2, high = size[1], climbs = (b) => b.walk?.how === 'climb' && W.does.includes('climb'), spots = [], at = Array.from({ length: nx * nz }, () => []);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = (i + 0.5) * sx - w / 2, z = (j + 0.5) * sz - d / 2;
    if (Math.abs(x) > w / 2 - half + sx / 2 || Math.abs(z) > d / 2 - half + sz / 2) continue;               // as near a wall as they are wide
    const near = solids.filter((b) => Math.abs(x - b.x) < b.w / 2 + half - NEAR && Math.abs(z - b.z) < b.d / 2 + half - NEAR), under = near.filter((b) => Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2);
    // What is climbed is held on to, not stood in the middle of: a ladder is a hand deep, and nobody could get close enough to it otherwise.
    // The last thing put there first, and the floor last: a rug or a pond may be made with no thickness at all, and what lies on top is what is stood on.
    const tops = [...near.filter((b) => climbs(b) || under.includes(b)).map((b) => ({ y: b.y + b.h, way: byWay(b.walk), id: b.id ?? null })).reverse(), ...(floor ? [{ y: 0, way: byWay(floor), id: null }] : [])], had = [];
    for (const t of tops) {
      if (had.some((y) => Math.abs(y - t.y) < NEAR)) continue;
      had.push(t.y);
      if (!W.does.includes(t.way.how) || t.y + W.tall > high + NEAR) continue;
      if (under.some((b) => b.y + b.h > t.y + NEAR && b.y < t.y + W.tall - NEAR && b.y <= t.y + NEAR)) continue;        // something else is lying on this
      if (near.some((b) => !climbs(b) && b.y + b.h > t.y + W.step + NEAR && b.y < t.y + W.tall - NEAR)) continue;                     // no space for them here
      at[j * nx + i].push(spots.length); spots.push({ i, j, x, z, y: t.y, how: t.way.how, cost: t.way.cost, on: t.id });
    }
  }
  return { spots, at, nx, nz, sx, sz, size, who: W, least: spots.reduce((m, s) => Math.min(m, s.cost), 1) };
}
/** Can they get from one square to the one beside it? Up a step, or any height where one of the two is climbed; down is no farther than up. */
const steps = (g, a, b) => Math.abs(a.y - b.y) <= g.who.step + NEAR || a.how === 'climb' || b.how === 'climb';
const SIDES = Object.freeze([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]);
function* beside(g, k) {
  const a = g.spots[k], to = (di, dj) => { const i = a.i + di, j = a.j + dj; return i < 0 || j < 0 || i >= g.nx || j >= g.nz ? [] : g.at[j * g.nx + i].filter((s) => steps(g, a, g.spots[s])); };
  for (const [di, dj] of SIDES) {
    if (di && dj && !(to(di, 0).length && to(0, dj).length)) continue;             // not across the corner of something
    yield* to(di, dj);
  }
}
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** The spot nearest to [x, y, z], as its number, or -1 when there is nowhere to stand. Height counts, so somebody on a table is not put under it. Pure. */
export function nearestSpot(g, [x, y, z]) {
  let best = -1, far = Infinity;
  g.spots.forEach((s, k) => { const n = apart(s, { x, y, z }); if (n < far) { far = n; best = k; } });
  return best;
}
/** Every spot that can be got to from `at`, as a Set of numbers into `ground.spots`: "patrol this area". Pure. */
export function reachFrom(g, at) {
  const from = nearestSpot(g, at), been = new Set(from < 0 ? [] : [from]);
  for (const k of been) for (const n of beside(g, k)) been.add(n);
  return been;
}
/**
 * The way that costs least, or null when there is none: { points: [[x, y, z], ...], cost, long }. Only where it turns or climbs is a point. `cost` is the squares' own. `from` and `to` are
 * anywhere: it starts and ends at the nearest place they can stand, or only within `within` of `to` (somebody going to a chair does not have to stand in it).
 * A square of path at half the cost is worth walking twice as far for: that is all "preferred" is. Pure.
 */
export function wayTo(g, from, to, { within = Infinity } = {}) {
  const a = nearestSpot(g, from), z = nearestSpot(g, to);
  if (a < 0 || z < 0 || apart(g.spots[z], { x: to[0], y: to[1], z: to[2] }) > within) return null;
  // A* (Hart, Nilsson, and Raphael, 1968). The guess is a straight line at the least any square here costs, so it is never too much and the way found is the best.
  const cost = new Map([[a, 0]]), came = new Map(), done = new Set(), end = g.spots[z], heap = [[apart(g.spots[a], end) * g.least, a]];
  while (heap.length) {
    const k = pop(heap)[1];
    if (k === z) break;
    if (done.has(k)) continue;
    done.add(k);
    const s = g.spots[k];
    for (const n of beside(g, k)) {
      if (done.has(n)) continue;
      const t = g.spots[n], c = cost.get(k) + (apart(s, t) * (s.cost + t.cost)) / 2;
      if (c < (cost.get(n) ?? Infinity) - NEAR) { cost.set(n, c); came.set(n, k); push(heap, [c + apart(t, end) * g.least, n]); }
    }
  }
  if (!cost.has(z)) return null;
  const line = [z]; while (came.has(line[0])) line.unshift(came.get(line[0]));
  // Squares go eight ways only, so a slant comes out as a staircase, and somebody walking it wobbles (seen on a screen, 2026-12-29). It is pulled straight as far
  // as a straight line is all on level ground they can stand on and costs no more: past a sidewalk's edge it would, so they stay on it.
  const all = [g.spots[a]];
  for (let i = 0; i < line.length - 1;) {
    let j = i + 1;
    while (j + 1 < line.length && straight(g, g.spots[line[i]], g.spots[line[j + 1]]) <= (cost.get(line[j + 1]) - cost.get(line[i])) * (1 + 1e-3)) j += 1;
    all.push(g.spots[line[j]]); i = j;
  }
  return { points: all.map((s) => [s.x, s.y, s.z]), cost: cost.get(z), long: all.slice(1).reduce((m, s, n) => m + apart(all[n], s), 0) };
}
/** What a straight line between two spots costs, or Infinity when some of it is no place for them. Every square it touches must be one they can stand on. */
function straight(g, a, b) {
  const far = apart(a, b), level = g.who.step / 8, n = Math.ceil(far / (Math.min(g.sx, g.sz) / 2));      // an eighth of a step: over a rug's edge, and not up a stair
  let sum = 0;
  for (let k = 0; k <= n; k++) {
    const i = a.i + ((b.i - a.i) * k) / n, j = a.j + ((b.j - a.j) * k) / n; let most = 0;
    for (const q of new Set([Math.floor(i + NEAR), Math.ceil(i - NEAR)])) for (const r of new Set([Math.floor(j + NEAR), Math.ceil(j - NEAR)])) {
      const s = g.at[r * g.nx + q]?.find((t) => Math.abs(g.spots[t].y - a.y) <= level);
      if (s === undefined) return Infinity;
      most = Math.max(most, g.spots[s].cost);
    }
    sum += k && k < n ? most : most / 2;
  }
  return (sum / n) * far;
}
// A heap, least first: with a plain list, looking for the next square would take longer than everything else.
function push(h, it) { let k = h.push(it) - 1; while (k) { const up = (k - 1) >> 1; if (h[up][0] <= it[0]) break; h[k] = h[up]; k = up; } h[k] = it; }
function pop(h) {
  const top = h[0], it = h.pop(); if (!h.length) return top;
  let k = 0; for (;;) { let c = 2 * k + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1][0] < h[c][0]) c += 1; if (h[c][0] >= it[0]) break; h[k] = h[c]; k = c; }
  h[k] = it; return top;
}
