// maker_drawings.js - SOMEBODY'S DRAWINGS IN A PLACE THEY BUILD (row 2.878, beta): hung on a wall, or stood up on the floor like the paper people.
//
// Mike, 2026-12-29: "Anything built should go into the asset pool." A drawing is made in Drawing; here it is a thing like any other.
// Checked first (register.py --find drawing picture thing): cast_paper.js stands our own people up as paper, props3d.js framed() hangs a picture the site has, and neither takes one of somebody's own.
//
// THE PROJECT HAS ITS OWN COPY, as with songs (maker_music.js). FOR asking Drawing each time: a change there shows here at once. AGAINST, and it won: a file given to a friend, and a module on
// somebody else's dashboard, would have an empty frame in it. The newest one is brought in by a button.
//
//   project.drawings   { <its id>: a drawing (drawing.js) }, only those a thing shows
//   a thing            { of: 'drawing:<id>', wall? }
//   withDrawings(row, project)   somebody's own things (the Brick builder's row) with these beside them, for world_things.js, which asks one row for all it does not know itself
import { readDrawing, drawingSvg } from './drawing.js';
import { shadeStill } from './drawing_shade.js';
import { node, part, rod } from './scene3d.js';

const OF = 'drawing:', KEY = 'drawn_', OF_ONE = /^drawing:([\w-]{1,40})$/;
export const DRAWINGS_MOST = 12;          // each is a picture four megabytes big on the graphics card. A guess
export const ONE_MOST = 200000;           // letters. A project may have a million in a file (share_project.js), and there is more in it than drawings
const LONG = 1, DOTS = 1024, STAND = 0.018, OFF_WALL = 0.006, KEEP = 24;        // metres its longer side is, at size 1; dots along it; the foot it stands on; and how far from the wall, or the two would flicker

export const isDrawn = (of) => OF_ONE.test(of);
export const drawnOf = (id) => OF + id;
const idIn = (of) => OF_ONE.exec(of)?.[1] || '';
/** The one a thing shows, out of a row from withDrawings, or null. */
export const drawnIn = (of, row) => (isDrawn(of) && Object.hasOwn(row || {}, KEY + idIn(of)) ? row[KEY + idIn(of)] : null);
const own = (o, k) => !!o && Object.hasOwn(o, k);
const shown = (place) => new Set(Object.values(place?.rooms || {}).flatMap((r) => r.things.map((t) => idIn(t.of))).filter(Boolean));

/** As kept or in a file, made safe. Pure. */
export function cleanDrawings(raw) {
  const out = {};
  for (const [id, d] of Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}).slice(0, DRAWINGS_MOST)) {
    let got = null; try { got = isDrawn(OF + id) && JSON.stringify(d).length <= ONE_MOST ? readDrawing({ ...d, id }) : null; } catch { got = null; }
    if (got) out[id] = got;
  }
  return out;
}
/** Only those something in the place shows. Undo has the whole project from before. Pure. */
export function heldDrawings(all, place) { const on = shown(place); return Object.fromEntries(Object.entries(all || {}).filter(([id]) => on.has(id))); }
/** With this one in it, or its newer copy: { drawings }, or { why }. Pure. */
export function withDrawing(had, d) {
  const got = readDrawing(d); if (!got || !isDrawn(OF + got.id)) return { why: 'That drawing could not be read.' };
  if (!got.items.length) return { why: `“${got.name}” has nothing in it yet.` };
  if (JSON.stringify(got).length > ONE_MOST) return { why: `“${got.name}” is too big to go in a project. One with fewer shapes will fit.` };
  if (!own(had, got.id) && Object.keys(had || {}).length >= DRAWINGS_MOST) return { why: `${DRAWINGS_MOST} drawings is the most for one project.` };
  return { drawings: { ...had, [got.id]: got } };
}
/** The drawings under other ids, and the things that show them: a file says `dr-1` and not when somebody made it. Pure. */
export function renumbered(project) {
  const ids = Object.keys(project.drawings || {}); if (!ids.length) return project;
  const to = new Map(ids.map((id, i) => [id, `dr-${i + 1}`])), of = (t) => (to.has(idIn(t.of)) ? { ...t, of: OF + to.get(idIn(t.of)) } : t);
  return { ...project, drawings: Object.fromEntries(ids.map((id) => [to.get(id), { ...project.drawings[id], id: to.get(id) }])),
    place: { ...project.place, rooms: Object.fromEntries(Object.entries(project.place.rooms).map(([k, r]) => [k, { ...r, things: r.things.map(of) }])) } };
}
/** Everything somebody typed in one: its words, and what its parts are called. Pure. */
export function typedIn(d) {
  const out = [d.name], walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if ((k === 'words' || k === 'name') && typeof x === 'string') out.push(x); else walk(x); } };
  walk(d.items); return out;
}

const NONE = Object.freeze({}); let last = { row: null, all: null, got: NONE };
export function withDrawings(row, project) {
  const all = project?.drawings; if (!all) return row || NONE;
  if (last.row !== row || last.all !== all) last = { row, all, got: { ...row, ...Object.fromEntries(Object.entries(all).map(([id, d]) => [KEY + id, d])) } };
  return last.got;
}

// ---- as a picture ----
const pictures = new Map(), keys = new WeakMap(), keyOf = (d) => { if (!keys.has(d)) keys.set(d, JSON.stringify(d)); return keys.get(d); };
export const sizeOfDrawing = (d) => { const [, , w, h] = d.box, k = LONG / Math.max(w, h); return [Math.max(0.02, w * k), Math.max(0.02, h * k)]; };        // one very thin is still something to take hold of
/** Its picture, or null until it is made, and then `later()` is called. A shader is a still one: drawing_shade.js runs them on a page and not in a room. */
export function pictureOf(d, later = null) {
  const key = keyOf(d); let p = pictures.get(key);
  if (p) { pictures.delete(key); pictures.set(key, p); }                // the one used last is the last to go
  else {
    p = { canvas: null, wait: new Set() }; pictures.set(key, p); if (pictures.size > KEEP) for (const [k, o] of pictures) if (o.canvas) { pictures.delete(k); break; }
    const img = new Image(), [w, h] = sizeOfDrawing(d), W = Math.max(1, Math.round((w / LONG) * DOTS)), H = Math.max(1, Math.round((h / LONG) * DOTS)), say = () => { const all = [...p.wait]; p.wait.clear(); for (const f of all) { try { f(); } catch (err) { console.error('a drawing in a room', err); } } };
    img.onload = () => {
      const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d');
      g.fillStyle = 'rgba(255,255,255,.012)'; g.fillRect(0, 0, W, H);        // as cast_paper.js: with black behind what is not there, a small copy had a dark line round it
      g.drawImage(img, 0, 0, W, H); p.canvas = c; say();
    };
    img.onerror = () => { console.error('a drawing in a room: it could not be drawn', d.name); p.wait.clear(); };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawingSvg(d, { still: (of) => shadeStill(of) }))}`;
  }
  if (!p.canvas && later) p.wait.add(later);
  return p.canvas;
}
/** One as a node for scene3d.js: on a wall, its middle at 0; or on a foot, with its feet at 0, to be seen from both sides. */
export function drawnNode({ name = '', drawing, hung = false, later = null }) {
  const [w, h] = sizeOfDrawing(drawing), side = (flip) => (g, W, H) => { const c = pictureOf(drawing, later); if (!c) return; if (flip) { g.translate(W, 0); g.scale(-1, 1); } g.drawImage(c, 0, 0, W, H); };
  if (hung) return node(name, { pictures: [{ w, h, at: [0, 0, OFF_WALL], px: DOTS, draw: side(false) }] });
  return node(name, { parts: [part(rod(Math.min(0.2, Math.max(0.08, w * 0.4)), STAND, 28), 'oak')], pictures: [{ w, h, at: [0, h / 2 + STAND, 0.001], px: DOTS, draw: side(false) }, { w, h, at: [0, h / 2 + STAND, -0.001], turn: [0, 180, 0], px: DOTS, draw: side(true) }] });
}
