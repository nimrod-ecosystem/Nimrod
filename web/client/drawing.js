// drawing.js - A DRAWING AS DATA: ITS SHAPES, WHERE THEY ARE, AND THEIR COLORS (row 2.878, beta). No page, and nothing kept: every change gives a new drawing.
//
// Mike, 2026-12-31, asked for a 2D editor "like the one Adobe has for SVGs": squares, circles, and polygons that can be sized, placed, and grouped, a pen tool, and a color, a shader, or a pattern on each piece.
//
// CHECKED FIRST (register.py --find svg, draw, pen, shape; then the repo). svg_sanitize.js reads an .svg safely, materials.js has patterns for one, and artwork.js has our drawings. Nothing could change a drawing.
//
//   drawing  { format, id, name, last, box: [x, y, wide, high], paper: '#rrggbb' or 'none', items }
//   item     { id: 'n4', kind, m?: [a, b, c, d, e, f], name?, see?: 0 to 1, hidden?, cut?, ...its own }
//     group    { items }
//     rect     { x, y, wide, high, round? }     ellipse { x, y (its middle), rx, ry }     path { d }     text { x, y, words, size, font?, bold?, slant?, from? }
//     ...and each but a group: { fill, fillSee?, line, thick, lineSee?, ends?, corners?, dash?, dashAt?, miter?, rule?, under? }
//   fill     '#rrggbb', 'none', or colors that go over into each other { kind: 'linear' | 'radial', at, own?, m?, spread?, stops: [[0 to 1, '#rrggbb', see]] }
//            ...or what it is made of { kind: 'stuff', of: a name in materials.js, color?, big?: how many times bigger the pattern is }, or a shader { kind: 'shader', of } (only `fill`)
//   cut      { how: 'clip' | 'mask', own?, m?, at?, atOwn?, items }: only what is inside of these is seen
//
//   *** THE LAST ONE IS IN FRONT, *** as an .svg has it. A list on a page shows the front one first.
//   *** NOTHING IN IT CAN RUN OR FETCH. *** A drawing can come from anybody's file. readDrawing keeps numbers, colors, names from short lists, and words, and drawingSvg writes nothing else.
import { readLine, writeLine, moveLine } from './draw_path.js';
import { materialPaint } from './materials.js';
import { esc } from './esc.js';

export const FORMAT = 'nimrod.drawing.v1';
/** What a page has to know to open one, by name, when something is added later: as film.js. */
const NEEDS = Object.freeze([]);
export const ITEMS_MOST = 3000, DEEP_MOST = 40;             // svg_sanitize.js's own, so what it lets in fits
export const FAR = 1e6;                                      // where a number stops being a place on a page
export const SHAPES = Object.freeze({ square: Object.freeze([800, 800]), wide: Object.freeze([1200, 675]), tall: Object.freeze([675, 1200]) });
export const FONTS = Object.freeze({ plain: 'Arial, Helvetica, sans-serif', book: "Georgia, 'Times New Roman', serif", typed: "'Courier New', monospace", hand: "'Comic Sans MS', cursive" });
const KINDS = ['group', 'rect', 'ellipse', 'path', 'text'], ENDS = ['butt', 'round', 'square'], CORNERS = ['miter', 'round', 'bevel'], SPREAD = ['pad', 'reflect', 'repeat'];
const ID = /^n\d{1,7}$/, HEX = /^#[0-9a-f]{6}$/, LINE = /^[MmLlHhVvCcSsQqTtAaZz0-9\s,.+\-eE]*$/, SAFE_ID = /^[\w-]{1,60}$/;
export const LINE_LETTERS = 20000;                           // of one shape's line: svg_sanitize.js's own

const r3 = (v) => Math.round(v * 1000) / 1000 || 0, r5 = (v) => Math.round(v * 1e5) / 1e5 || 0;
const num = (v, d, lo = -FAR, hi = FAR) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const part = (v) => num(v, 1, 0, 1);
export const cleanWords = (v, most) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, most) : '');

// ---- places: [a, b, c, d, e, f], as an .svg has them ----
export const SAME = Object.freeze([1, 0, 0, 1, 0, 0]);
/** First q, then p. */
export const times = (p, q) => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
export const back = (p) => { const k = p[0] * p[3] - p[1] * p[2]; return Math.abs(k) < 1e-12 ? null : [p[3] / k, -p[1] / k, -p[2] / k, p[0] / k, (p[2] * p[5] - p[3] * p[4]) / k, (p[1] * p[4] - p[0] * p[5]) / k]; };
export const put = (p, [x, y]) => [p[0] * x + p[2] * y + p[4], p[1] * x + p[3] * y + p[5]];
export const moved = (x, y) => [1, 0, 0, 1, x, y];
export const turned = (deg, [x, y]) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [c, s, -s, c, x - c * x + s * y, y - s * x - c * y]; };
export const sized = (w, h, [x, y]) => [w, 0, 0, h, x - w * x, y - h * y];
const cleanM = (m) => { if (!Array.isArray(m) || m.length !== 6 || !m.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= FAR)) return null; const got = m.map((v, i) => (i < 4 ? r5(v) : r3(v))); return got.every((v, i) => v === SAME[i]) ? null : got; };
/** The box round some boxes, each with its place: [[m, [x, y, wide, high]], …]. Null for none. */
export function boxRound(list) {
  const pts = list.flatMap(([m, b]) => [[b[0], b[1]], [b[0] + b[2], b[1]], [b[0], b[1] + b[3]], [b[0] + b[2], b[1] + b[3]]].map((p) => put(m, p))); if (!pts.length) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys); return [x, y, Math.max(...xs) - x, Math.max(...ys) - y];
}

// ---- reading one ----
function cleanPaint(p, d) {
  if (p === 'none' || (typeof p === 'string' && HEX.test(p))) return p;
  if (p?.kind === 'stuff' && /^[\w-]{1,60}$/.test(p.of || '')) return { kind: 'stuff', of: p.of, ...(HEX.test(p.color || '') ? { color: p.color } : {}), ...(num(p.big, 1, 0.01, 100) !== 1 ? { big: r3(num(p.big, 1, 0.01, 100)) } : {}) };
  if (p?.kind === 'shader' && /^\w{1,40}$/.test(p.of || '')) return { kind: 'shader', of: p.of };
  if (!p || typeof p !== 'object' || !['linear', 'radial'].includes(p.kind) || !Array.isArray(p.stops)) return d;
  const long = p.kind === 'linear' ? 4 : 6, stops = p.stops.slice(0, 40).filter((s) => Array.isArray(s) && HEX.test(s[1] || '')).map((s) => [r5(num(s[0], 0, 0, 1)), s[1], r3(part(s[2]))]);
  if (!stops.length || !Array.isArray(p.at) || p.at.length !== long) return stops[0]?.[1] || d;
  const m = cleanM(p.m); return { kind: p.kind, at: p.at.map((v) => r5(num(v, 0))), ...(p.own === true ? { own: true } : {}), ...(m ? { m } : {}), ...(SPREAD.indexOf(p.spread) > 0 ? { spread: p.spread } : {}), stops };
}
function cleanItem(raw, count, deep) {
  if (!raw || typeof raw !== 'object' || !KINDS.includes(raw.kind) || deep > DEEP_MOST || count.n >= ITEMS_MOST) return null;
  count.n += 1; const kind = raw.kind, m = cleanM(raw.m), see = part(raw.see), name = cleanWords(raw.name, 40).trim(), inside = (list) => (Array.isArray(list) ? list.map((x) => cleanItem(x, count, deep + 1)).filter(Boolean) : []);
  let id = ID.test(raw.id || '') && !count.ids.has(raw.id) ? raw.id : ''; if (!id) id = `n${count.last += 1}`; count.ids.add(id);
  const it = { id, kind, ...(name ? { name } : {}), ...(m ? { m } : {}), ...(see < 1 ? { see: r3(see) } : {}), ...(raw.hidden === true ? { hidden: true } : {}) };
  const c = raw.cut; if (c && typeof c === 'object' && ['clip', 'mask'].includes(c.how)) { const cm = cleanM(c.m), at = Array.isArray(c.at) && c.at.length === 4 ? c.at.map((v) => r3(num(v, 0))) : null; it.cut = { how: c.how, ...(c.own === true ? { own: true } : {}), ...(cm ? { m: cm } : {}), ...(at ? { at, ...(c.atOwn === true ? { atOwn: true } : {}) } : {}), items: inside(c.items) }; }
  if (kind === 'group') { it.items = inside(raw.items); return it; }
  if (kind === 'rect') Object.assign(it, { x: r3(num(raw.x, 0)), y: r3(num(raw.y, 0)), wide: r3(num(raw.wide, 0, 0)), high: r3(num(raw.high, 0, 0)), ...(num(raw.round, 0, 0) > 0 ? { round: r3(num(raw.round, 0, 0)) } : {}) });
  else if (kind === 'ellipse') Object.assign(it, { x: r3(num(raw.x, 0)), y: r3(num(raw.y, 0)), rx: r3(num(raw.rx, 0, 0)), ry: r3(num(raw.ry, 0, 0)) });
  else if (kind === 'path') { if (typeof raw.d !== 'string' || raw.d.length > LINE_LETTERS || !LINE.test(raw.d)) return null; it.d = raw.d; }
  else Object.assign(it, { x: r3(num(raw.x, 0)), y: r3(num(raw.y, 0)), words: cleanWords(raw.words, 500), size: r3(num(raw.size, 40, 0.1, 10000)), ...(Object.hasOwn(FONTS, raw.font || '') && raw.font !== 'plain' ? { font: raw.font } : {}), ...(raw.bold === true ? { bold: true } : {}), ...(raw.slant === true ? { slant: true } : {}), ...(['middle', 'end'].includes(raw.from) ? { from: raw.from } : {}) });
  const one = (v, list) => (list.indexOf(v) > 0 ? v : null), fs = part(raw.fillSee), ls = part(raw.lineSee), dash = Array.isArray(raw.dash) ? raw.dash.slice(0, 20).map((v) => r3(num(v, 0, 0))) : [], miter = num(raw.miter, 4, 1);
  return Object.assign(it, { fill: cleanPaint(raw.fill, '#000000'), line: raw.line?.kind === 'shader' ? 'none' : cleanPaint(raw.line, 'none'), thick: r3(num(raw.thick, 1, 0)), ...(fs < 1 ? { fillSee: r3(fs) } : {}), ...(ls < 1 ? { lineSee: r3(ls) } : {}), ...(one(raw.ends, ENDS) ? { ends: raw.ends } : {}), ...(one(raw.corners, CORNERS) ? { corners: raw.corners } : {}),
    ...(dash.some((v) => v > 0) ? { dash, ...(num(raw.dashAt, 0) ? { dashAt: r3(num(raw.dashAt, 0)) } : {}) } : {}), ...(miter !== 4 ? { miter: r3(miter) } : {}), ...(raw.rule === 'evenodd' ? { rule: 'evenodd' } : {}), ...(raw.under === true ? { under: true } : {}) });
}
const lastOf = (list) => Math.max(0, ...(Array.isArray(list) ? list : []).map((x) => Math.max(ID.test(x?.id || '') ? Number(x.id.slice(1)) : 0, x?.items ? lastOf(x.items) : 0, x?.cut?.items ? lastOf(x.cut.items) : 0)));
export const known = (raw) => raw?.format === FORMAT && (raw.needs === undefined || (Array.isArray(raw.needs) && raw.needs.every((n) => NEEDS.includes(n))));
export const newId = (now = Date.now()) => `d${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const newDrawing = (id = newId(), name = 'My first drawing') => ({ format: FORMAT, id, name, last: 0, box: [0, 0, ...SHAPES.square], paper: 'none', items: [] });
/** What is kept, or in a file, as a drawing. Null when it isn't one, or is from a newer page. */
export function readDrawing(raw) {
  if (!known(raw) || !SAFE_ID.test(raw.id || '') || !Array.isArray(raw.items)) return null;
  const b = Array.isArray(raw.box) && raw.box.length === 4 ? raw.box : [], box = [r3(num(b[0], 0)), r3(num(b[1], 0)), r3(num(b[2], 800, 0.01)), r3(num(b[3], 800, 0.01))];
  let deep = 0; try { deep = lastOf(raw.items); } catch { return null; }         // so far inside itself that it can't be counted
  const count = { n: 0, last: Math.max(Math.floor(num(raw.last, 0, 0)), deep), ids: new Set() }, items = raw.items.map((x) => cleanItem(x, count, 1)).filter(Boolean);
  return { format: FORMAT, id: raw.id, name: cleanWords(raw.name, 60).trim() || 'A drawing', last: count.last, box, paper: HEX.test(raw.paper || '') ? raw.paper : 'none', items };
}
export function fromFile(raw, id = newId()) {
  if (typeof raw?.format === 'string' && /^nimrod\.drawing\./.test(raw.format) && !known(raw)) return { drawing: null, why: 'This was made by a newer version of Drawing. Reload the page and try again.' };
  const drawing = readDrawing(raw && typeof raw === 'object' ? { ...raw, id } : null);
  return drawing ? { drawing } : { drawing: null, why: 'There is no drawing in that file that can be read.' };
}

// ---- finding ----
/** One by its id: { item, list (what it is among), way (the groups it is in, the outer one first) }, or null. */
export function findItem(items, id, way = []) {
  for (const x of items) { if (x.id === id) return { item: x, list: items, way }; if (x.kind === 'group') { const got = findItem(x.items, id, [...way, x]); if (got) return got; } }
  return null;
}
/** What is in a group, or on the page itself when `inside` is null or gone. */
export const itemsIn = (drawing, inside) => (inside && findItem(drawing.items, inside)?.item.items) || drawing.items;
/** Every shape in it, however deep. */
export const shapesOf = (it) => (it.kind === 'group' ? it.items.flatMap(shapesOf) : [it]);
const KIND_WORDS = Object.freeze({ group: 'A group', rect: 'A rectangle', ellipse: 'A circle', path: 'A shape' });
export const itemWords = (it) => it.name || (it.kind === 'text' ? `“${it.words.trim().slice(0, 24) || 'no words'}”` : it.kind === 'ellipse' && it.rx !== it.ry ? 'An oval' : it.kind === 'rect' && it.wide === it.high ? 'A square' : KIND_WORDS[it.kind]);

// ---- changing: each gives a new drawing, or null when it could not be done ----
const over = (items, ids, f) => { let hit = false; const next = items.flatMap((x) => { if (ids.has(x.id)) { hit = true; const got = f(x); return got ? [got] : []; } if (x.kind !== 'group') return [x]; const inner = over(x.items, ids, f); if (inner === x.items) return [x]; hit = true; return [{ ...x, items: inner }]; }); return hit ? next : items; };
/** `f(item)` in place of each of those. Null from it takes the item out. */
export const changeItems = (drawing, ids, f) => { const items = over(drawing.items, new Set(ids), f); return items === drawing.items ? null : { ...drawing, items }; };
/** What is beside each other in one list, as `f(list)` would have it. */
const relist = (drawing, inside, f) => (inside && findItem(drawing.items, inside) ? changeItems(drawing, [inside], (g) => ({ ...g, items: f(g.items) })) : { ...drawing, items: f(drawing.items) });
const countAll = (items) => items.reduce((n, x) => n + 1 + (x.items ? countAll(x.items) : 0) + (x.cut ? countAll(x.cut.items) : 0), 0);
/** The same things with numbers of their own. */
function fresh(items, count) { return items.map((x) => ({ ...x, id: `n${count.last += 1}`, ...(x.items ? { items: fresh(x.items, count) } : {}), ...(x.cut ? { cut: { ...x.cut, items: fresh(x.cut.items, count) } } : {}) })); }
/** New things in front of the others: { drawing, ids }, or null when there is no room. */
export function addItems(drawing, inside, items) {
  if (!items.length || countAll(drawing.items) + countAll(items) > ITEMS_MOST) return null;
  const count = { last: drawing.last }, put1 = fresh(items, count); return { drawing: { ...relist(drawing, inside, (l) => [...l, ...put1]), last: count.last }, ids: put1.map((x) => x.id) };
}
/** Another of each, beside it by `by`: { drawing, ids }. */
export const copyItems = (drawing, inside, ids, by = [20, 20]) => addItems(drawing, inside, itemsIn(drawing, inside).filter((x) => ids.includes(x.id)).map((x) => placeItem(x, moved(...by))));
/** An item with `p` done to it, in the place it is among. */
export const placeItem = (it, p) => { const m = cleanM(times(p, it.m || SAME)), { m: _, ...rest } = it; return m ? { ...rest, m } : rest; };
export const placeItems = (drawing, ids, p) => changeItems(drawing, ids, (x) => placeItem(x, p));
const reaches = (p) => Array.isArray(p?.stops) && !p.own;
/** Stretched along its own sides from a point of its own, `from`. A shape is drawn that size, so its line is as thick as before. Words, a group, and what has colors or a cut measured on the page are stretched whole. */
export function stretchItem(it, w, h, from) {
  const s = sized(w, h, from), whole = () => { const m = cleanM(times(it.m || SAME, s)), { m: _, ...rest } = it; return m ? { ...rest, m } : rest; };
  if (w <= 0 || h <= 0 || it.kind === 'group' || it.kind === 'text' || it.cut || reaches(it.fill) || reaches(it.line)) return whole();
  if (it.kind === 'rect') { const [x, y] = put(s, [it.x, it.y]); return { ...it, x: r3(x), y: r3(y), wide: r3(it.wide * w), high: r3(it.high * h), ...(it.round ? { round: r3(it.round * Math.min(w, h)) } : {}) }; }
  if (it.kind === 'ellipse') { const [x, y] = put(s, [it.x, it.y]); return { ...it, x: r3(x), y: r3(y), rx: r3(it.rx * w), ry: r3(it.ry * h) }; }
  const line = readLine(it.d), d = writeLine(moveLine(line, (p) => put(s, p))); return line.length && d.length <= LINE_LETTERS ? { ...it, d } : whole();
}
/** The same shape with a line of its own, so its points can be changed. Null for words and a group. */
export function asPath(it) {
  if (it.kind === 'path') return it; if (!['rect', 'ellipse'].includes(it.kind)) return null;
  const { kind, x, y, wide: w, high: h, round, rx, ry, ...rest } = it, r = Math.min(round || 0, w / 2, h / 2);
  const d = kind === 'ellipse' ? `M${x - rx} ${y}A${rx} ${ry} 0 0 1 ${x + rx} ${y}A${rx} ${ry} 0 0 1 ${x - rx} ${y}Z` : r ? `M${x + r} ${y}H${x + w - r}a${r} ${r} 0 0 1 ${r} ${r}V${y + h - r}a${r} ${r} 0 0 1 ${-r} ${r}H${x + r}a${r} ${r} 0 0 1 ${-r} ${-r}V${y + r}a${r} ${r} 0 0 1 ${r} ${-r}Z` : `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
  return { ...rest, kind: 'path', name: rest.name || itemWords(it), d: writeLine(readLine(d)) };
}
/** A color, or anything else a shape has, on each of those, and on every shape in a group. */
export function dress(drawing, ids, change) { const on = (x) => (x.kind === 'group' ? { ...x, items: x.items.map(on) } : { ...x, ...(typeof change === 'function' ? change(x) : change) }); return changeItems(drawing, ids, on); }
/** To the front ('front'), one nearer ('nearer'), one farther ('farther'), or behind all ('behind'). They keep their own order. Null when they are there already. */
export function orderItems(drawing, inside, ids, how) {
  const list = itemsIn(drawing, inside), on = (x) => ids.includes(x.id); let next = [...list];
  if (how === 'front') next = [...list.filter((x) => !on(x)), ...list.filter(on)]; else if (how === 'behind') next = [...list.filter(on), ...list.filter((x) => !on(x))];
  else if (how === 'nearer') { for (let i = next.length - 2; i >= 0; i -= 1) if (on(next[i]) && !on(next[i + 1])) [next[i], next[i + 1]] = [next[i + 1], next[i]]; } else for (let i = 1; i < next.length; i += 1) if (on(next[i]) && !on(next[i - 1])) [next[i], next[i - 1]] = [next[i - 1], next[i]];
  return next.every((x, i) => x === list[i]) ? null : relist(drawing, inside, () => next);
}
/** Several as one, where the front one of them was: { drawing, ids: [the group's] }. */
export function groupItems(drawing, inside, ids) {
  const list = itemsIn(drawing, inside), mine = list.filter((x) => ids.includes(x.id)); if (mine.length < 2 || countAll(drawing.items) >= ITEMS_MOST) return null;
  const id = `n${drawing.last + 1}`, front = mine.at(-1); return { drawing: { ...relist(drawing, inside, (l) => l.flatMap((x) => (x === front ? [{ id, kind: 'group', items: mine }] : mine.includes(x) ? [] : [x]))), last: drawing.last + 1 }, ids: [id] };
}
/** A group's things on their own again, looking as they did: { drawing, ids }. Null for one that is cut to a shape: without the group the cut would be gone. */
export function ungroupItem(drawing, inside, id) {
  const g = itemsIn(drawing, inside).find((x) => x.id === id); if (g?.kind !== 'group' || g.cut) return null;
  const out = g.items.map((x) => { const it = placeItem(x, g.m || SAME), see = r3((x.see ?? 1) * (g.see ?? 1)); return { ...it, ...(see < 1 ? { see } : {}), ...(g.hidden ? { hidden: true } : {}) }; });
  return { drawing: relist(drawing, inside, (l) => l.flatMap((x) => (x === g ? out : [x]))), ids: out.map((x) => x.id) };
}

// ---- as an .svg ----
/** The box a shape is in, by its numbers. For a curved line it can be a little big: what pulls on the curve is in it. */
function roomOf(x) {
  if (x.kind === 'rect') return [x.x, x.y, x.wide, x.high]; if (x.kind === 'ellipse') return [x.x - x.rx, x.y - x.ry, x.rx * 2, x.ry * 2]; if (x.kind !== 'path') return null;
  const p = readLine(x.d).flatMap((s) => s.pts.flatMap((q) => [q.at, q.in, q.out].filter(Boolean))); return p.length ? boxRound(p.map((q) => [SAME, [q[0], q[1], 0, 0]])) : null;
}
/** The drawing as an .svg. `live`: the ids of shapes whose shader runs here (drawing_shade.js), and `still(of)`: a still picture of one, for the rest. `uid` goes before every name in it, so two on a page don't share one. `mark` puts each item's id on it, for a page to find what was pressed. */
export function drawingSvg(drawing, { uid = 'd', mark = false, dims = true, live = null, still = null } = {}) {
  const defs = []; let n = 0, glow = ''; const id = () => `${uid}-${n += 1}`, m = (p, as = 'transform') => (p ? ` ${as}="matrix(${p.join(' ')})"` : '');
  const paint = (p) => {
    if (typeof p === 'string') return p;
    if (p.kind === 'stuff') {
      const got = materialPaint(p.of, id(), { color: p.color }); if (got.defs) defs.push(got.defs); if (got.filter) glow = got.filter; const ref = /^url\(#(.+)\)$/.exec(got.fill)?.[1]; if (!ref || !p.big || !got.defs.startsWith('<pattern')) return got.fill;
      const k = id(); defs.push(`<pattern id="${k}" href="#${ref}" patternTransform="scale(${p.big})"/>`); return `url(#${k})`;
    }
    if (p.kind === 'shader') { const src = still?.(p.of); if (!src) return '#26364a'; const k = id(); defs.push(`<pattern id="${k}" width="1" height="1" patternContentUnits="objectBoundingBox"><image href="${esc(src)}" width="1" height="1" preserveAspectRatio="none"/></pattern>`); return `url(#${k})`; }
    const k = id(), a = p.at, at = p.kind === 'linear' ? `x1="${a[0]}" y1="${a[1]}" x2="${a[2]}" y2="${a[3]}"` : `cx="${a[0]}" cy="${a[1]}" r="${a[2]}" fx="${a[3]}" fy="${a[4]}" fr="${a[5]}"`;
    defs.push(`<${p.kind}Gradient id="${k}" gradientUnits="${p.own ? 'objectBoundingBox' : 'userSpaceOnUse'}" ${at}${m(p.m, 'gradientTransform')}${p.spread ? ` spreadMethod="${p.spread}"` : ''}>${p.stops.map((s) => `<stop offset="${s[0]}" stop-color="${s[1]}"${s[2] < 1 ? ` stop-opacity="${s[2]}"` : ''}/>`).join('')}</${p.kind}Gradient>`); return `url(#${k})`;
  };
  const cut = (c) => {
    if (!c) return ''; const k = id(), inner = c.items.map((x) => draw(x, false)).join(''), units = c.own ? 'objectBoundingBox' : 'userSpaceOnUse';
    if (c.how === 'clip') defs.push(`<clipPath id="${k}" clipPathUnits="${units}"${m(c.m)}>${inner}</clipPath>`);
    else defs.push(`<mask id="${k}" maskContentUnits="${units}"${c.at ? ` maskUnits="${c.atOwn ? 'objectBoundingBox' : 'userSpaceOnUse'}" x="${c.at[0]}" y="${c.at[1]}" width="${c.at[2]}" height="${c.at[3]}"` : ''}>${inner}</mask>`);
    return ` ${c.how === 'clip' ? 'clip-path' : 'mask'}="url(#${k})"`;
  };
  const draw = (x, marked) => {
    if (x.hidden && !marked) return '';
    const all = `${marked ? ` data-n="${x.id}"` : ''}${m(x.m)}${x.see !== undefined ? ` opacity="${x.see}"` : ''}${x.hidden ? ' display="none"' : ''}${cut(x.cut)}`;
    if (x.kind === 'group') return `<g${all}>${x.items.map((y) => draw(y, marked)).join('')}</g>`;
    const window1 = x.fill?.kind === 'shader' && marked && live?.has(x.id) ? roomOf(x) : null; glow = '';
    if (window1 && window1[2] > 0 && window1[3] > 0) {
      const k = id(), shape = { ...x, m: undefined, see: undefined, cut: undefined, hidden: false }, [bx, by, bw, bh] = window1; defs.push(`<clipPath id="${k}">${draw({ ...shape, fill: '#000000', line: 'none' }, false)}</clipPath>`);
      return `<g${all}><foreignObject x="${bx}" y="${by}" width="${bw}" height="${bh}" clip-path="url(#${k})"${x.fillSee !== undefined ? ` opacity="${x.fillSee}"` : ''}><div data-shade="${x.id}" data-of="${x.fill.of}" style="width:100%;height:100%"></div></foreignObject>${draw({ ...shape, fill: 'none' }, false)}</g>`;
    }
    const look = ` fill="${paint(x.fill)}"${x.fillSee !== undefined ? ` fill-opacity="${x.fillSee}"` : ''}${x.rule ? ' fill-rule="evenodd" clip-rule="evenodd"' : ''}${x.line === 'none' ? '' : ` stroke="${paint(x.line)}" stroke-width="${x.thick}"${x.lineSee !== undefined ? ` stroke-opacity="${x.lineSee}"` : ''}${x.ends ? ` stroke-linecap="${x.ends}"` : ''}${x.corners ? ` stroke-linejoin="${x.corners}"` : ''}${x.dash ? ` stroke-dasharray="${x.dash.join(' ')}"${x.dashAt ? ` stroke-dashoffset="${x.dashAt}"` : ''}` : ''}${x.miter ? ` stroke-miterlimit="${x.miter}"` : ''}${x.under ? ' paint-order="stroke"' : ''}`}${glow ? ` filter="${glow}"` : ''}`;
    if (x.kind === 'rect') return `<rect${all} x="${x.x}" y="${x.y}" width="${x.wide}" height="${x.high}"${x.round ? ` rx="${x.round}"` : ''}${look}/>`;
    if (x.kind === 'ellipse') return `<ellipse${all} cx="${x.x}" cy="${x.y}" rx="${x.rx}" ry="${x.ry}"${look}/>`;
    if (x.kind === 'path') return `<path${all} d="${x.d}"${look}/>`;
    return `<text${all} x="${x.x}" y="${x.y}" font-size="${x.size}" font-family="${FONTS[x.font || 'plain']}"${x.bold ? ' font-weight="bold"' : ''}${x.slant ? ' font-style="italic"' : ''}${x.from ? ` text-anchor="${x.from}"` : ''} xml:space="preserve"${look}>${esc(x.words)}</text>`;
  };
  const b = drawing.box, body = drawing.items.map((x) => draw(x, mark)).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.join(' ')}"${dims ? ` width="${b[2]}" height="${b[3]}"` : ''}>${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${drawing.paper === 'none' ? '' : `<rect x="${b[0]}" y="${b[1]}" width="${b[2]}" height="${b[3]}" fill="${drawing.paper}"/>`}${body}</svg>`;
}
