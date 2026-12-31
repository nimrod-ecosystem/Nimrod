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

/** A shape with that many equal sides, or a star with that many points, round (x, y). */
export function evenShape(sides, x, y, r, inner = 0) {
  const n = inner ? sides * 2 : sides, pts = Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n, l = inner && i % 2 ? r * inner : r; return { at: [x + l * Math.cos(a), y + l * Math.sin(a)] }; });
  return writeLine([{ closed: true, pts }]);
}
