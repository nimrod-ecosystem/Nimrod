// brick_merge.js — A MODEL OF NIMROD PARTS AS ONE SOLID OBJECT, AND THAT AS AN STL FILE. No DOM, no library.
//
// Mike, 2026-12-24: "if I did want to like put these modules together and just print them as a solid object ... it's
// still within the size of my build plate. That way I don't need to like print 4 separate objects and put them
// together and use dowels. I can just merge them in Nimrod and then have it exported".
//
// *** WHY NOT THE CAD PROGRAM ITSELF, ARGUED. *** The parts are modeled in build123d. FOR using it here: one source for
// every shape. AGAINST: it is a Python program with a large geometry kernel; the site's server does not have it, and
// most people's computers will not. Every Nimrod part is boxes on whole millimeters, a round hole with a slot, and a
// fillet in the inside corners, so the joined solid can be written down directly, here, for anybody. build123d is the
// CHECK instead: the same parts joined there come out the same volume (dev/brick_snap_test.html holds its numbers).
//
// *** HOW. *** Space is cut along every wall and every 40 mm cell line of every part. A block of that is solid or it is
// not; the outside is every block face with nothing beyond it. Then each fillet and each hole replaces the faces it
// stands on. Every corner of every triangle is therefore on a line its neighbors share, so there are no gaps, and
// `closed` proves it on each result by counting every edge from both sides.
//
// WHAT IS DIFFERENT FROM THE SEPARATE PARTS, said:
//   A joined hole is filled (default: it is inside solid plastic now, where the dowel would be) or left open.
//   A brick's holes go BLIND deep, not right through: a through-hole is for a rod in a stack, and three crossing tunnels
//     in every cell waste a solid print. 6 mm is the CAD side's closed socket (the dowel's 5, and 1 spare).
//   A hole another part stands over, or half over, is filled, and counted (`covered`).
//   A box's rim for a lid, and its snap tabs, are not made: these are the plain boxes.

import { GRID, GUSSET, SOCKET_D } from './brick_parts.js';
import { worldBoxes, worldSockets, poseOf, jointsOf } from './brick_builder.js';

const BLIND = 6;
const R = SOCKET_D / 2;
const CHAMFER = 0.5;                        // nimrod/features.py: the lead-in at each mouth
const SLOT_HALF_W = R * 0.2;                // its SLOT_RATIO, 0.20 of the bore, halved
const SLOT_HALF_L = R * 1.4 - 0.1;          // its 7.0 less 0.1: at 7.0 the slot's end would lie exactly on a fillet's edge
const ARC = 14;                             // straight pieces in each half of the hole: under 0.05 mm off round
const OTHERS = [[1, 2], [0, 2], [0, 1]];    // the other two axes of each axis, in order

/**
 * mergeParts(parts, { joined: 'filled' | 'open' }) -> { tris, size: [x, y, z] mm (z up), volume mm3, pieces, covered, closed }
 * `tris` is a Float64Array, nine numbers a triangle, z up, its lowest corner at 0,0,0. `pieces` is how many separate
 * solids it is (1: one object). Pure.
 */
export function mergeParts(parts, { joined = 'filled' } = {}) {
  const boxes = parts.flatMap((p) => worldBoxes(p).map((b) => [[b.x0, b.y0, b.z0], [b.x1, b.y1, b.z1]]));
  if (!boxes.length) return { tris: new Float64Array(0), size: [0, 0, 0], volume: 0, pieces: 0, covered: 0, closed: true };
  const out = [];
  const holes = parts.map(worldSockets);
  const fillets = parts.flatMap((p, part) => poseOf(p).gussets.map((g) => {
    const [m, q] = [g.from, g.to].map((v) => [v[0] + p.x, v[1] + p.y, v[2] + p.z]);
    return { part, m, q, run: g.run, legs: [0, 1, 2].filter((a) => a !== g.run), lo: m.map((v, a) => Math.min(v, q[a])), hi: m.map((v, a) => Math.max(v, q[a])) };
  }));

  // ---- the lines, and which blocks are solid ------------------------------------------------------------------
  const lines = [new Set(), new Set(), new Set()];
  for (const b of boxes) for (const v of b) v.forEach((n, a) => lines[a].add(n));
  for (const list of holes) for (const s of list) s.at.forEach((n, a) => { if (!s.n[a]) lines[a].add(n - GRID / 2).add(n + GRID / 2); });
  for (const f of fillets) for (const v of [f.lo, f.hi]) v.forEach((n, a) => lines[a].add(n));
  const L = lines.map((s) => [...s].sort((a, b) => a - b));
  const at = L.map((l) => new Map(l.map((v, i) => [v, i])));
  const N = L.map((l) => l.length - 1);
  const solid = new Uint8Array(N[0] * N[1] * N[2]);
  const idx = (c) => (c[0] * N[1] + c[1]) * N[2] + c[2];
  const isSolid = (c) => c.every((v, a) => v >= 0 && v < N[a]) && solid[idx(c)] === 1;
  /** Every block between two corners (mm). */
  function* blocks(lo, hi) {
    const [m, q] = [lo, hi].map((v) => v.map((n, a) => at[a].get(n)));
    for (let i = m[0]; i < q[0]; i++) for (let j = m[1]; j < q[1]; j++) for (let k = m[2]; k < q[2]; k++) yield [i, j, k];
  }
  for (const [m, q] of boxes) for (const c of blocks(m, q)) solid[idx(c)] = 1;
  const pieces = countPieces(solid, N, idx);

  // ---- the outside: one square per solid block face with nothing beyond it ------------------------------------
  // 'axis|line|sign' -> Map('u,v' -> [u, v]): u and v are the block numbers on the other two axes.
  const faces = new Map();
  for (const c of blocks(L.map((l) => l[0]), L.map((l) => l[l.length - 1]))) {
    if (!solid[idx(c)]) continue;
    for (let a = 0; a < 3; a++) for (const s of [1, -1]) {
      const n = [...c]; n[a] += s;
      if (isSolid(n)) continue;
      const k = `${a}|${c[a] + (s > 0 ? 1 : 0)}|${s}`;
      if (!faces.has(k)) faces.set(k, new Map());
      const [u, v] = OTHERS[a].map((o) => c[o]);
      faces.get(k).set(`${u},${v}`, [u, v]);
    }
  }
  /** The squares of a plane (axis a, at t mm, facing s) in a rectangle of blocks: are they all there, and take them away. */
  const squares = (u0, u1, v0, v1) => { const k = []; for (let u = u0; u < u1; u++) for (let v = v0; v < v1; v++) k.push(`${u},${v}`); return k; };
  const plane = (a, t, s) => faces.get(`${a}|${at[a].get(t)}|${s}`);
  const allThere = (a, t, s, r) => { const f = plane(a, t, s); return !!f && squares(...r).every((k) => f.has(k)); };
  const takeAway = (a, t, s, r) => { const f = plane(a, t, s); for (const k of squares(...r)) f?.delete(k); };

  const P = (a, t, u, v) => { const p = [0, 0, 0]; p[a] = t; p[OTHERS[a][0]] = u; p[OTHERS[a][1]] = v; return p; };
  /** A triangle, wound so that its outside is toward `n`. */
  function tri(p, q, r, n) {
    const x = cross(p, q, r);
    out.push(x[0] * n[0] + x[1] * n[1] + x[2] * n[2] >= 0 ? [p, q, r] : [p, r, q]);
  }

  // ---- the fillets: `m` is a corner of its block on the corner line it fills, `q` the one across --------------------------------------------------------------------------------------------
  // One with something standing in it, or meeting a different one end to end, is left out with the rest of its part's
  // (their corners meet): the object is a little less braced there, and still one closed solid.
  const drop = new Set();
  for (const f of fillets) for (const c of blocks(f.lo, f.hi)) if (solid[idx(c)]) drop.add(f.part);
  for (let again = true; again;) {
    again = false;
    for (const f of fillets) {
      if (drop.has(f.part)) continue;
      f.ends = [0, 1].map((e) => endOf(f, e));
      if (f.ends.includes('bad')) { drop.add(f.part); again = true; }
    }
  }
  for (const f of fillets) if (!drop.has(f.part)) addFillet(f);

  /** What is past end `e` of a fillet: 'open' air, a 'solid' wall, a 'corner' of three, the same fillet going 'on', or 'bad'. */
  function endOf(f, e) {
    const { run: r, legs: [a, b] } = f; const t = e ? f.hi[r] : f.lo[r];
    for (const g of fillets) {
      if (g.part === f.part || drop.has(g.part)) continue;
      const past = e ? g.lo[r] <= t && g.hi[r] > t : g.hi[r] >= t && g.lo[r] < t;
      if (!past || ![a, b].every((x) => g.lo[x] < f.hi[x] && g.hi[x] > f.lo[x])) continue;
      return g.run === r && (e ? g.lo[r] : g.hi[r]) === t && [a, b].every((x) => g.m[x] === f.m[x] && g.q[x] === f.q[x]) ? 'on' : 'bad';
    }
    const meet = fillets.filter((g) => g.part === f.part && g.run !== r && g.m[r] === t
      && [a, b].every((x) => (x === g.run ? g.lo[x] === f.m[x] || g.hi[x] === f.m[x] : g.m[x] === f.m[x])));
    if (meet.length) return meet.length === 2 ? 'corner' : 'bad';
    let some = false; let none = false;
    const line = at[r].get(t) + (e ? 0 : -1);
    for (const c of blocks(f.lo, f.hi)) { const q = [...c]; q[r] = line; if (isSolid(q)) some = true; else none = true; }
    return some && none ? 'bad' : some ? 'solid' : 'open';
  }

  function addFillet(f) {
    const { run: r, legs: [a, b], m, q, lo, hi } = f;
    const s = [0, 0, 0]; for (const x of f.legs) s[x] = Math.sign(q[x] - m[x]);
    const rect = (w) => OTHERS[w].flatMap((o) => [at[o].get(lo[o]), at[o].get(hi[o])]);
    for (const w of f.legs) takeAway(w, m[w], s[w], rect(w));       // the strip of each wall it covers
    const pt = (t, x, y) => { const p = [0, 0, 0]; p[r] = t; p[a] = x; p[b] = y; return p; };
    const from = lo[r] + (f.ends[0] === 'corner' ? GUSSET : 0); const to = hi[r] - (f.ends[1] === 'corner' ? GUSSET : 0);
    const ts = L[r].filter((t) => t > from && t < to);
    ts.unshift(from); ts.push(to);
    for (let i = 0; i + 1 < ts.length; i++) {
      const [c, d, e, g] = [pt(ts[i], q[a], m[b]), pt(ts[i + 1], q[a], m[b]), pt(ts[i + 1], m[a], q[b]), pt(ts[i], m[a], q[b])];
      tri(c, d, e, s); tri(c, e, g, s);
    }
    f.ends.forEach((kind, e) => {
      const t = e ? hi[r] : lo[r]; const outward = e ? 1 : -1;
      if (kind === 'corner') {
        // Three meet: each ends in a triangle down to the point where they cross.
        const mid = [...m]; mid[r] = t; for (const x of f.legs) mid[x] += (s[x] * GUSSET) / 2; mid[r] -= (outward * GUSSET) / 2;
        tri(pt(t - outward * GUSSET, q[a], m[b]), pt(t - outward * GUSSET, m[a], q[b]), mid, s);
      } else if (kind === 'open' || kind === 'solid') {
        // Open: the fillet's own end, on the corner's side of the slope. Solid beyond: the rest of the square there.
        const [k, far] = kind === 'open' ? [m, q] : [q, m];
        if (kind === 'solid') takeAway(r, t, -outward, rect(r));
        const n = pt(kind === 'open' ? outward : -outward, 0, 0);
        const mid = pt(t, k[a] + (far[a] - k[a]) / 4, k[b] + (far[b] - k[b]) / 4);
        const within = (x) => L[x].filter((v) => v >= lo[x] && v <= hi[x]);
        within(a).forEach((v, i, l) => { if (i) tri(pt(t, l[i - 1], k[b]), pt(t, v, k[b]), mid, n); });
        within(b).forEach((v, i, l) => { if (i) tri(pt(t, k[a], l[i - 1]), pt(t, k[a], v), mid, n); });
        tri(pt(t, far[a], k[b]), pt(t, k[a], far[b]), mid, n);
      }
    });
  }

  // ---- the holes ----------------------------------------------------------------------------------------------
  // Each as a run along its axis, an end being a mouth ('open'), shut ('blind'), or against another hole ('joint').
  const mated = new Set(); for (const j of jointsOf(parts)) mated.add(`${j.a}.${j.ai}`).add(`${j.b}.${j.bi}`);
  const runs = new Map();
  let covered = 0;
  parts.forEach((p, pi) => {
    const bores = new Map();
    holes[pi].forEach((s, i) => { if (!bores.has(s.bore)) bores.set(s.bore, []); bores.get(s.bore).push({ s, end: mated.has(`${p.id}.${i}`) ? 'joint' : 'open' }); });
    for (const two of bores.values()) {
      const a = two[0].s.n.findIndex((v) => v !== 0); const [u, v] = OTHERS[a].map((o) => two[0].s.at[o]);
      const line = `${a}|${u}|${v}`;
      const add = (t0, t1, end0, end1) => {
        if (joined === 'filled' && (end0 === 'joint' || end1 === 'joint')) return;
        if (!runs.has(line)) runs.set(line, []);
        runs.get(line).push({ a, u, v, t0, t1, end0, end1 });
      };
      if (two.length === 1) {      // a hole with one mouth (a flat-topped plate's)
        const { s, end } = two[0]; const t = s.at[a];
        if (s.n[a] < 0) add(t, t + BLIND, end, 'blind'); else add(t - BLIND, t, 'blind', end);
        continue;
      }
      const [lo, hi] = two.sort((x, y) => x.s.at[a] - y.s.at[a]); const [t0, t1] = [lo.s.at[a], hi.s.at[a]];
      if (p.part === 'brick') { add(t0, t0 + BLIND, lo.end, 'blind'); add(t1 - BLIND, t1, 'blind', hi.end); } else add(t0, t1, lo.end, hi.end);
    }
  });
  for (const list of runs.values()) {
    list.sort((x, y) => x.t0 - y.t0);
    for (let i = 0; i < list.length; i++) {
      const r = { ...list[i] };
      while (r.end1 === 'joint' && list[i + 1]?.t0 === r.t1) { i += 1; r.t1 = list[i].t1; r.end1 = list[i].end1; }
      if (r.end0 === 'blind' && r.end1 === 'blind') continue;   // two bricks' holes facing each other, shut in: solid
      if (!addHole(r)) covered += 1;
    }
  }

  function addHole({ a, u, v, t0, t1, end0, end1 }) {
    // The whole blocks the mouth lies in (7: the slot's reach in the CAD source).
    const near = (l, c, half) => { let i = 0; while (l[i + 1] <= c - half) i += 1; let j = i; while (l[j] < c + half) j += 1; return [i, j]; };
    const rect = [...near(L[OTHERS[a][0]], u, 7), ...near(L[OTHERS[a][1]], v, 7)];
    const mouths = [[t0, -1, end0], [t1, 1, end1]].filter((m) => m[2] === 'open');
    if (!mouths.length || !mouths.every(([t, s]) => allThere(a, t, s, rect))) return false;
    // The slot runs level in an upright wall, as the CAD side's do, and along x in a flat one.
    const flip = a === 0;
    const place = (t, [x, y]) => (flip ? P(a, t, u + y, v + x) : P(a, t, u + x, v + y));     // from the hole's middle
    const wide = profile(R + CHAMFER); const bored = profile(R);
    const U = L[OTHERS[a][0]].slice(rect[0], rect[1] + 1).map((n) => n - u); const V = L[OTHERS[a][1]].slice(rect[2], rect[3] + 1).map((n) => n - v);
    const [X, Y] = flip ? [V, U] : [U, V];
    for (const [t, s] of mouths) {
      takeAway(a, t, s, rect);
      // The square round the mouth, less the mouth: four pieces, each between two runs of points.
      const n = P(a, s, 0, 0); const put = (p, q, r) => tri(place(t, p), place(t, q), place(t, r), n);
      const upper = wide.slice(0, wide.length / 2).reverse(); const lower = wide.slice(wide.length / 2);   // both left to right
      strip(upper, X.map((x) => [x, Y[Y.length - 1]]), 0, put);
      strip(lower, X.map((x) => [x, Y[0]]), 0, put);
      strip([lower[lower.length - 1], upper[upper.length - 1]], Y.map((y) => [X[X.length - 1], y]), 1, put);
      strip([lower[0], upper[0]], Y.map((y) => [X[0], y]), 1, put);
    }
    const rings = [...(end0 === 'open' ? [[t0, wide], [t0 + CHAMFER, bored]] : [[t0, bored]]), ...(end1 === 'open' ? [[t1 - CHAMFER, bored], [t1, wide]] : [[t1, bored]])];
    for (let k = 0; k + 1 < rings.length; k++) {
      const [ta, ra] = rings[k]; const [tb, rb] = rings[k + 1];
      ra.forEach((p, i) => {
        const j = (i + 1) % ra.length;
        const [c, d, e, f] = [place(ta, p), place(ta, ra[j]), place(tb, rb[j]), place(tb, rb[i])];
        const mid = place(0, [(p[0] + ra[j][0]) / 2, (p[1] + ra[j][1]) / 2]); const axis = place(0, [0, 0]);
        const inward = axis.map((n, x) => n - mid[x]);
        tri(c, d, e, inward); tri(c, e, f, inward);
      });
    }
    for (const [t, s, end] of [[t0, 1, end0], [t1, -1, end1]]) {
      if (end === 'blind') bored.forEach((p, i) => tri(place(t, [0, 0]), place(t, p), place(t, bored[(i + 1) % bored.length]), P(a, s, 0, 0)));
    }
    return true;
  }

  // ---- what is left of the outside ----------------------------------------------------------------------------
  for (const [k, f] of faces) {
    const [a, line, s] = k.split('|').map(Number);
    const [U, V] = OTHERS[a].map((o) => L[o]); const n = P(a, s, 0, 0); const t = L[a][line];
    for (const [u, v] of f.values()) {
      const [p, q, r, w] = [P(a, t, U[u], V[v]), P(a, t, U[u + 1], V[v]), P(a, t, U[u + 1], V[v + 1]), P(a, t, U[u], V[v + 1])];
      tri(p, q, r, n); tri(p, r, w, n);
    }
  }

  // ---- z up, from 0,0,0 ---------------------------------------------------------------------------------------
  const lo = L.map((l) => l[0]); const hi = L.map((l) => l[l.length - 1]);
  const tris = new Float64Array(out.length * 9);
  let volume = 0; let o = 0;
  for (const t of out) {
    const [p, q, r] = t.map(([x, y, z]) => [x - lo[0], hi[2] - z, y - lo[1]]);
    volume += (p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6;
    for (const v of [p, q, r]) for (const n of v) tris[o++] = n;
  }
  return { tris, size: [hi[0] - lo[0], hi[2] - lo[2], hi[1] - lo[1]], volume, pieces, covered, closed: isClosed(tris) };
}

const cross = (p, q, r) => {
  const e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; const f = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
  return [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
};

/** The hole's outline, mm from its middle: the top half right to left, then the bottom half left to right. */
function profile(r) {
  const x = Math.sqrt(r * r - SLOT_HALF_W * SLOT_HALF_W);
  const a0 = Math.asin(SLOT_HALF_W / r);
  const top = [[SLOT_HALF_L, SLOT_HALF_W], [x, SLOT_HALF_W]];
  for (let i = 1; i < ARC; i++) { const a = a0 + ((Math.PI - 2 * a0) * i) / ARC; top.push([r * Math.cos(a), r * Math.sin(a)]); }
  top.push([-x, SLOT_HALF_W], [-SLOT_HALF_L, SLOT_HALF_W]);
  return [...top, ...top.map(([p, q]) => [-p, -q])];
}

/** Fill between two runs of points that both go the same way along `k` (0 x, 1 y), the first ends joined, and the last. */
function strip(one, two, k, put) {
  // A shape that never doubles back along k: the usual stack walk, taking its points in order along k.
  const pts = [...one.map((p) => ({ p, side: 0 })), ...two.map((p) => ({ p, side: 1 }))].sort((a, b) => a.p[k] - b.p[k] || a.p[1 - k] - b.p[1 - k]);
  const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const oneLow = one[0][1 - k] < two[0][1 - k];
  const sign = (side) => ((side === 0) === oneLow ? 1 : -1) * (k === 0 ? 1 : -1);     // which way a corner turns to be inside
  const st = [pts[0], pts[1]];
  for (const q of pts.slice(2)) {
    let last = st[st.length - 1];
    if (q.side !== last.side) {
      for (let j = 0; j + 1 < st.length; j++) put(st[j].p, st[j + 1].p, q.p);
      st.splice(0, st.length, last, q);
    } else {
      st.pop();
      while (st.length && sign(q.side) * area(st[st.length - 1].p, last.p, q.p) > 1e-9) { put(st[st.length - 1].p, last.p, q.p); last = st.pop(); }
      st.push(last, q);
    }
  }
}

function countPieces(solid, N, idx) {
  const seen = new Uint8Array(solid.length); let n = 0;
  for (let i = 0; i < N[0]; i++) for (let j = 0; j < N[1]; j++) for (let k = 0; k < N[2]; k++) {
    if (!solid[idx([i, j, k])] || seen[idx([i, j, k])]) continue;
    n += 1;
    const todo = [[i, j, k]]; seen[idx([i, j, k])] = 1;
    while (todo.length) {
      const c = todo.pop();
      for (let a = 0; a < 3; a++) for (const s of [1, -1]) {
        const q = [...c]; q[a] += s;
        if (q[a] < 0 || q[a] >= N[a]) continue;
        const m = idx(q);
        if (solid[m] && !seen[m]) { seen[m] = 1; todo.push(q); }
      }
    }
  }
  return n;
}

/** Whether every edge is walked as often one way as the other: no gaps, nothing inside out. */
export function isClosed(tris) {
  const ids = new Map(); const edges = new Map();
  const id = (o) => { const k = `${tris[o].toFixed(4)},${tris[o + 1].toFixed(4)},${tris[o + 2].toFixed(4)}`.replace(/-0\.0000/g, '0.0000'); if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
  for (let o = 0; o < tris.length; o += 9) {
    const v = [id(o), id(o + 3), id(o + 6)];
    for (let i = 0; i < 3; i++) {
      const [p, q] = [v[i], v[(i + 1) % 3]]; const k = p < q ? `${p},${q}` : `${q},${p}`;
      edges.set(k, (edges.get(k) || 0) + (p < q ? 1 : -1));
    }
  }
  for (const n of edges.values()) if (n) return false;
  return true;
}

/** The triangles as a binary STL file (mm). */
export function toStl(tris, name = 'Nimrod model') {
  const n = tris.length / 9;
  const buf = new ArrayBuffer(84 + n * 50); const v = new DataView(buf);
  const head = String(name).replace(/[^\x20-\x7e]/g, '').slice(0, 70);
  for (let i = 0; i < head.length; i++) v.setUint8(i, head.charCodeAt(i));
  v.setUint32(80, n, true);
  for (let i = 0; i < n; i++) {
    const t = tris.subarray(i * 9, i * 9 + 9); const o = 84 + i * 50;
    const x = cross(t.subarray(0, 3), t.subarray(3, 6), t.subarray(6, 9)); const l = Math.hypot(...x) || 1;
    x.forEach((c, k) => v.setFloat32(o + k * 4, c / l, true));
    for (let k = 0; k < 9; k++) v.setFloat32(o + 12 + k * 4, t[k], true);
  }
  return buf;
}

/**
 * The dowel that joins two parts, as triangles standing up: conn_10_collar_v1.py's own numbers (Mike printed it and called it
 * right): 10 across, 10 long, and a collar of 5.35 at the middle that sits in the two chamfers. Pure.
 */
export function dowelTris() {
  const N = 4 * ARC; const rings = [[R, 0], [R, R - CHAMFER], [R + CHAMFER - 0.15, R], [R, R + CHAMFER], [R, 2 * R]];   // [radius, height]
  const at = ([r, z], i) => { const t = ((i % N) / N) * 2 * Math.PI; return [r * Math.cos(t), r * Math.sin(t), z]; };
  const out = [];
  for (let i = 0; i < N; i++) {
    for (let k = 0; k + 1 < rings.length; k++) {
      const [a, b, c, d] = [at(rings[k], i), at(rings[k], i + 1), at(rings[k + 1], i + 1), at(rings[k + 1], i)];
      out.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
    out.push(0, 0, 0, ...at(rings[0], i + 1), ...at(rings[0], i), 0, 0, 2 * R, ...at(rings[4], i), ...at(rings[4], i + 1));
  }
  return Float64Array.from(out);
}
