// draw_path.js - THE LINE OF A SHAPE, AS POINTS (row 2.878, beta). An .svg says a line in letters and numbers; to stretch it, or to change one of its points, they are read into points here, and written again.
//
//   line   [{ closed, pts: [{ at: [x, y], in?: [x, y], out?: [x, y] }] }]
//          `in` and `out` are where the curve is pulled to on its way into a point and out of it. Without either it goes straight.
//
// Every kind of curve an .svg has comes out as that one kind, which can be all of them: a round piece ("arc") is made of up to four, and is off by less than a thousandth of its size.
const NUM = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/iy, TAKES = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
const mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], same = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;

/** The letters and their numbers: [['M', [0, 0]], …]. It stops at the first thing that isn't one, as a browser does. */
function words(d) {
  const out = []; let i = 0, letter = '';
  const gap = () => { while (i < d.length && /[\s,]/.test(d[i])) i += 1; };
  // The two switches of an arc are one letter each, and may be written with nothing between them.
  const number = (flag) => { gap(); if (flag) { if (d[i] !== '0' && d[i] !== '1') return null; i += 1; return Number(d[i - 1]); } NUM.lastIndex = i; const m = NUM.exec(d); if (!m) return null; i = NUM.lastIndex; return Number(m[0]); };
  for (;;) {
    gap(); if (i >= d.length) return out;
    if (/[a-z]/i.test(d[i])) { letter = d[i]; i += 1; if (!(letter.toLowerCase() in TAKES)) return out; } else if (!letter || /z/i.test(letter)) return out;
    const need = TAKES[letter.toLowerCase()], got = [];
    for (let k = 0; k < need; k += 1) { const n = number(need === 7 && (k === 3 || k === 4)); if (n === null) return out; got.push(n); }
    out.push([letter, got]); if (letter === 'm') letter = 'l'; else if (letter === 'M') letter = 'L';
  }
}
/** A round piece as curves: [[pull out, pull in, end], …]. The standard's own way (SVG 2, appendix B.2.4). */
function arc(from, [rx0, ry0, turn, big, sweep, x, y]) {
  let rx = Math.abs(rx0), ry = Math.abs(ry0); const to = [x, y]; if (!rx || !ry) return [[from, to, to]]; if (same(from, to)) return [];
  const f = (turn * Math.PI) / 180, c = Math.cos(f), s = Math.sin(f), dx = (from[0] - x) / 2, dy = (from[1] - y) / 2, px = c * dx + s * dy, py = -s * dx + c * dy;
  const over = (px / rx) ** 2 + (py / ry) ** 2; if (over > 1) { rx *= Math.sqrt(over); ry *= Math.sqrt(over); }
  const a = (rx * py) ** 2 + (ry * px) ** 2, k = (big === sweep ? -1 : 1) * Math.sqrt(Math.max(0, ((rx * ry) ** 2 - a) / a)), qx = (k * rx * py) / ry, qy = (-k * ry * px) / rx;
  const cx = c * qx - s * qy + (from[0] + x) / 2, cy = s * qx + c * qy + (from[1] + y) / 2, t0 = Math.atan2((py - qy) / ry, (px - qx) / rx); let dt = Math.atan2((-py - qy) / ry, (-px - qx) / rx) - t0;
  if (sweep && dt < 0) dt += 2 * Math.PI; if (!sweep && dt > 0) dt -= 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9)), st = dt / n, h = (4 / 3) * Math.tan(st / 4), put = (u, v) => [cx + c * rx * u - s * ry * v, cy + s * rx * u + c * ry * v], out = [];
  for (let i = 0; i < n; i += 1) { const p = t0 + i * st, q = p + st, cp = Math.cos(p), sp = Math.sin(p), cq = Math.cos(q), sq = Math.sin(q); out.push([put(cp - h * sp, sp + h * cp), put(cq + h * sq, sq - h * cq), i === n - 1 ? to : put(cq, sq)]); }
  return out;
}

/** The points of a line that is written as an .svg writes it. */
export function readLine(d) {
  const out = []; let now = null, at = [0, 0], start = [0, 0], pull = null, was = '';
  const begin = () => { if (!now) { now = { closed: false, pts: [{ at: start = at }] }; out.push(now); } return now.pts; };
  const curve = (o, i, to) => { const pts = begin(), last = pts.at(-1); if (!same(o, last.at)) last.out = o; pts.push({ at: to, ...(same(i, to) ? {} : { in: i }) }); at = to; };
  for (const [letter, n] of words(String(d || ''))) {
    const k = letter.toLowerCase(), by = k === letter ? at : [0, 0], p = (i) => [n[i] + by[0], n[i + 1] + by[1]];
    if (k === 'm') { now = null; at = p(0); begin(); }
    else if (k === 'z') { if (now) { now.closed = true; at = start; now = null; } }
    else if (k === 'l') { begin().push({ at: at = p(0) }); }
    else if (k === 'h') { begin(); now.pts.push({ at: at = [n[0] + by[0], at[1]] }); }
    else if (k === 'v') { begin(); now.pts.push({ at: at = [at[0], n[0] + by[1]] }); }
    else if (k === 'c') { pull = p(2); curve(p(0), p(2), p(4)); }
    else if (k === 's') { const o = /[cs]/.test(was) ? [2 * at[0] - pull[0], 2 * at[1] - pull[1]] : at; pull = p(0); curve(o, p(0), p(2)); }
    else if (k === 'q' || k === 't') { const q = k === 'q' ? p(0) : /[qt]/.test(was) ? [2 * at[0] - pull[0], 2 * at[1] - pull[1]] : at, to = p(k === 'q' ? 2 : 0); pull = q; curve(mid(at, q, 2 / 3), mid(to, q, 2 / 3), to); }
    else for (const [o, i, to] of arc(at, [...n.slice(0, 5), ...p(5)])) curve(o, i, to);
    was = k;
  }
  for (const s of out) { const a = s.pts[0], z = s.pts.at(-1); if (s.closed && s.pts.length > 1 && same(a.at, z.at)) { s.pts.pop(); if (z.in) a.in = z.in; } }       // closed onto its own start: one point there, not two
  return out.filter((s) => s.pts.length > 1 || s.closed);
}
const n3 = (v) => String(Math.round(v * 1000) / 1000 || 0), two = (p) => `${n3(p[0])} ${n3(p[1])}`;
const leg = (a, b) => (a.out || b.in ? `C${two(a.out || a.at)} ${two(b.in || b.at)} ${two(b.at)}` : `L${two(b.at)}`);
/** ...and the points written as an .svg writes them. */
export const writeLine = (line) => line.map((s) => { const z = s.pts.at(-1), a = s.pts[0]; return `M${two(a.at)}${s.pts.slice(1).map((p, i) => leg(s.pts[i], p)).join('')}${s.closed ? `${z.out || a.in ? leg(z, a) : ''}Z` : ''}`; }).join('');
/** Every point moved by `f([x, y])`. */
export const moveLine = (line, f) => line.map((s) => ({ ...s, pts: s.pts.map((p) => ({ at: f(p.at), ...(p.in ? { in: f(p.in) } : {}), ...(p.out ? { out: f(p.out) } : {}) })) }));

// ---- the pen: one point is [which piece of the line, which point in it]. Each gives a new line ----
const plus = (a, b) => [a[0] + b[0], a[1] + b[1]], less = (a, b) => [a[0] - b[0], a[1] - b[1]], long = (a) => Math.hypot(a[0], a[1]), by = (a, k) => [a[0] * k, a[1] * k];
export const pointAt = (line, [s, i]) => line[s]?.pts[i] || null;
const change = (line, [s, i], f) => line.map((x, n) => (n === s ? { ...x, pts: x.pts.flatMap((p, k) => (k === i ? f(p) : [p])) } : x));
/** The point before it and the one after it, round the end when the line is closed. */
const beside = (piece, i) => { const n = piece.pts.length, at = (k) => (piece.closed ? piece.pts[(k + n) % n] : piece.pts[k]) || null; return [at(i - 1), at(i + 1)]; };
/** Every point, one after another: for going from one to the next. */
export const pointsOf = (line) => line.flatMap((x, s) => x.pts.map((_, i) => [s, i]));
/** Moved by `d`, with what pulls on it. */
export const movePoint = (line, spot, d) => change(line, spot, (p) => [{ at: plus(p.at, d), ...(p.in ? { in: plus(p.in, d) } : {}), ...(p.out ? { out: plus(p.out, d) } : {}) }]);
/** One of its pulls (`side`: 'in' or 'out') put there. `both`: the other side goes on in one line with it, as long as it was, so the point stays smooth. */
export const pullPoint = (line, spot, side, to, both = true) => change(line, spot, (p) => { const other = side === 'in' ? 'out' : 'in', d = less(p.at, to), l = long(d); return [{ ...p, [side]: to, ...(both && p[other] && l > 1e-6 ? { [other]: plus(p.at, by(d, long(less(p[other], p.at)) / l)) } : {}) }]; });
/** Made round: pulled along the way from the point before it to the one after, a third of the way to each. */
export function bendPoint(line, spot) {
  const piece = line[spot[0]], [a, b] = beside(piece, spot[1]);
  return change(line, spot, (p) => { const way = less((b || p).at, (a || p).at), l = long(way); if (l < 1e-6) return [p]; const u = by(way, 1 / l); return [{ at: p.at, ...(a ? { in: less(p.at, by(u, long(less(a.at, p.at)) / 3)) } : {}), ...(b ? { out: plus(p.at, by(u, long(less(b.at, p.at)) / 3)) } : {}) }]; });
}
export const cornerPoint = (line, spot) => change(line, spot, (p) => [{ at: p.at }]);
/** What pulls on it made longer or shorter, and turned. */
export const curvePoint = (line, spot, k, deg = 0) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return change(line, spot, (p) => { const go = (q) => { const d = by(less(q, p.at), k); return plus(p.at, [c * d[0] - s * d[1], s * d[0] + c * d[1]]); }; return [{ at: p.at, ...(p.in ? { in: go(p.in) } : {}), ...(p.out ? { out: go(p.out) } : {}) }]; }); };
/** Without that point. A piece with nothing left to draw goes too, so the line can come out empty. */
export const dropPoint = (line, spot) => change(line, spot, () => []).filter((x) => x.pts.length > 1);
/** A new point on the way from that one to the next, `t` of the way there, and the line looks as it did: { line, spot }. Null when nothing comes after it. */
export function splitLine(line, [s, i], t = 0.5) {
  const piece = line[s], a = piece?.pts[i], j = i + 1 < piece?.pts.length ? i + 1 : piece?.closed ? 0 : -1, b = piece?.pts[j]; if (!a || !b || j === i) return null;
  let p = { at: mid(a.at, b.at, t) }, A = a, B = b;
  if (a.out || b.in) { const q0 = a.out || a.at, q1 = b.in || b.at, r0 = mid(a.at, q0, t), r1 = mid(q0, q1, t), r2 = mid(q1, b.at, t), s0 = mid(r0, r1, t), s1 = mid(r1, r2, t); p = { at: mid(s0, s1, t), in: s0, out: s1 }; A = { ...a, out: r0 }; B = { ...b, in: r2 }; }
  const pts = piece.pts.map((x, k) => (k === i ? A : k === j ? B : x)); pts.splice(i + 1, 0, p); return { line: line.map((x, k) => (k === s ? { ...x, pts } : x)), spot: [s, i + 1] };
}
/** Where on the line is nearest to a place: { spot (the point before it), t, far }. It looks at 24 places between two points, which finds the right piece; for a press with a finger that is close enough. */
export function nearestOn(line, to) {
  let best = null; const see = (spot, t, p) => { const far = long(less(p, to)); if (!best || far < best.far) best = { spot, t, far }; };
  line.forEach((x, s) => x.pts.forEach((a, i) => { const b = x.pts[i + 1] || (x.closed ? x.pts[0] : null); if (!b) return; const q0 = a.out || a.at, q1 = b.in || b.at; for (let k = 1; k < 24; k += 1) { const t = k / 24; see([s, i], t, a.out || b.in ? mid(mid(mid(a.at, q0, t), mid(q0, q1, t), t), mid(mid(q0, q1, t), mid(q1, b.at, t), t), t) : mid(a.at, b.at, t)); } }));
  return best;
}
/** That piece closed onto its start, or open there. */
export const shutLine = (line, s, closed) => line.map((x, k) => (k === s ? { ...x, closed } : x));

/** A shape with that many equal sides, or a star with that many points, round (x, y). */
export function evenShape(sides, x, y, r, inner = 0) {
  const n = inner ? sides * 2 : sides, pts = Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n, l = inner && i % 2 ? r * inner : r; return { at: [x + l * Math.cos(a), y + l * Math.sin(a)] }; });
  return writeLine([{ closed: true, pts }]);
}
