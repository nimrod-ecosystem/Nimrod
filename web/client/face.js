// face.js: A MODULE'S FACE, PIECE BY PIECE (row 2.878). Where its text is, its readout, its picture, and moving each of them.
//
// Mike, 2026-12-29: "I guess the first layer of it would probably be the face layer, so before you dive in levels further, it would just be
// what you see on the UI. Where is this piece? Where is the text? Where is the clock readout? Where is the city?" And the way in is the
// Edit panel button the bar already has: "instead of having what it currently brings up, I would have it bring up the edit mode for that module."
//
// WHAT WAS HERE ALREADY, AND IS USED: edit mode (edit_mode.js) chooses a thing in a panel and shows its rows, room_handles.js drags, sizes, and
// turns, and the one editor (editor.js) lists them. A room, a village, a town, and a board had pieces to move. An ordinary module had rows
// and nothing to move. This gives every other module's pieces a place, a size, a turn, and hidden or shown, through the same three files.
//
// WHERE THE PIECES COME FROM. What the module says itself (`editTargets`) comes first: it knows a time from a date. A module that says nothing
// has them found in what it has drawn (`findPieces`).
//
// WHERE IT IS KEPT. On the panel's own settings row, under `face`: { <piece>: { sel, x, y, size, turn, hide } }. x and y are how far it has been
// moved from where the module puts it, in percent of the panel, so a moved piece keeps its place when the panel is a different size. Two panels
// of the same module can have different faces. Nothing the module keeps is touched.
//
// HOW IT IS DRAWN. With CSS `translate`, `scale`, and `rotate`, which are properties of their own: a module that uses `transform` keeps it.
// The rest of the module stays where it was, so moving one piece never makes the others jump. A module that draws a piece again gets it put
// back before the screen is painted (`keepFace`).
//
// A PIECE NEEDS A NAME THAT FINDS IT AGAIN (`selectorFor`): a data attribute or a class that only it has. One of twenty answers in a list has none,
// so the list moves and the answers move with it. AGAINST counting children instead (the third line): it would find a different line tomorrow.

export const FACE_KEY = 'face';
// How far, how big. Moved a whole panel's width either way reaches any place on it. A fifth is about where words stop being readable, and
// five times is a small label filling a panel. These are where the handles stop, not something a module relies on.
export const FACE_LIMITS = Object.freeze({ move: 100, small: 0.2, big: 5 });
// What has its own way to move what is in it, or is made of other panels: its things are not this file's.
export const NO_FACE = new Set(['room', 'village', 'town', 'board', 'dashboard', 'view', 'module_maker', 'made', 'maker_things', 'maker_numbers', 'maker_wires', 'options', 'background']);
// How much of a module is looked through, and how many pieces are offered. A long table is thousands of elements, and past forty rows a list
// of pieces is no easier than the module.
const LOOK_MOST = 1500;
const PIECES_MOST = 40;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v, d) => { const n = Number(v); return v === null || v === '' || !Number.isFinite(n) ? d : n; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const turnOf = (d) => { let x = ((Math.round(num(d, 0)) % 360) + 360) % 360; if (x > 180) x -= 360; return x; };

/** One piece's place, cleaned: every number in range, `sel` a string. PURE. */
export function cleanPiece(p) {
  const o = isObj(p) ? p : {};
  return { sel: typeof o.sel === 'string' ? o.sel.slice(0, 200) : '',
    x: r1(clamp(num(o.x, 0), -FACE_LIMITS.move, FACE_LIMITS.move)), y: r1(clamp(num(o.y, 0), -FACE_LIMITS.move, FACE_LIMITS.move)),
    size: r2(clamp(num(o.size, 1), FACE_LIMITS.small, FACE_LIMITS.big)), turn: turnOf(o.turn), hide: o.hide === true };
}
/** Is this piece where, and as, the module draws it? PURE. */
export const asDrawn = (p) => { const c = cleanPiece(p); return !c.x && !c.y && c.size === 1 && !c.turn && !c.hide; };
/** The face kept on a settings row: { id: piece }, without the ones that are as drawn. PURE. */
export function faceOf(row) {
  const out = {};
  const f = isObj(row) ? row[FACE_KEY] : null;
  for (const [id, p] of Object.entries(isObj(f) ? f : {})) { const c = cleanPiece(p); if (c.sel && !asDrawn(c)) out[id] = c; }
  return out;
}
/** The face with one piece changed. A piece put back as drawn is taken off it. PURE. */
export function withPiece(face, id, sel, patch) {
  const out = { ...(isObj(face) ? face : {}) };
  const next = cleanPiece({ ...(out[id] || {}), ...(patch || {}), sel });
  if (asDrawn(next)) delete out[id]; else out[id] = next;
  return out;
}

// ---- a name that finds it again -------------------------------------------------------------------------------------------------
const PASSING = /^(is-|has-|em-|fit|mod-|k-|n-btn|on$|off$|active|open|closed|select|hidden|show|current|focus|playing|paused|busy)/;   // comes and goes, or is everybody's
const OURS = /^data-(edit|em|face|room-handles|fitted|focus|on$|sig$)/;
const only = (root, sel) => { try { const l = root.querySelectorAll(sel); return l.length === 1 ? l[0] : null; } catch { return null; } };
const quote = (v) => `"${String(v).replace(/["\\]/g, '\\$&')}"`;
/** A selector only `el` answers to in `root`, or ''. */
export function selectorFor(el, root) {
  if (!el || !root || el === root || !root.contains(el)) return '';
  const names = el.getAttributeNames().filter((n) => n.startsWith('data-') && !OURS.test(n));
  for (const n of names) if (only(root, `[${n}]`) === el) return `[${n}]`;
  // A value that is a word names a thing (data-act="start"). One with a long number in it is this minute's.
  for (const n of names) { const v = el.getAttribute(n); if (v && v.length <= 40 && !/\d{4}/.test(v) && only(root, `[${n}=${quote(v)}]`) === el) return `[${n}=${quote(v)}]`; }
  for (const c of el.classList) if (!PASSING.test(c) && /^[A-Za-z][\w-]*$/.test(c) && only(root, `.${c}`) === el) return `.${c}`;
  return '';
}

// ---- the pieces of a module that has not said what they are -------------------------------------------------------------------------
const WHOLE_THINGS = new Set(['button', 'svg', 'img', 'canvas', 'video', 'input', 'textarea', 'iframe', 'a', 'select']);
const KIND = { button: 'A button', svg: 'A drawing', img: 'A picture', canvas: 'The picture', video: 'The video', input: 'A box to fill in', textarea: 'A box to fill in', a: 'A link', iframe: 'A page' };
const LABEL_MOST = 32;    // about what fits on one line of the editor's list
const short = (s) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > LABEL_MOST ? `${t.slice(0, LABEL_MOST - 1).trimEnd()}…` : t; };
/** What to call a piece: what it says for itself, else its words, else what kind of thing it is. */
export function labelFor(el) {
  const said = short(el.getAttribute('aria-label') || el.getAttribute('alt') || el.getAttribute('title'));
  if (said) return said;
  const words = short(el.textContent);
  return words && el.localName !== 'svg' ? `“${words}”` : (KIND[el.localName] || 'A box');
}
const ownWords = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.data));
/** The pieces seen in `root`, small ones first: [{ id, label, el, sel }]. Another panel inside it is left alone. */
export function findPieces(root) {
  if (!root?.getBoundingClientRect) return [];
  const all = root.getBoundingClientRect();
  let looked = 0;
  const found = [];
  const seen = (r) => r.width > 0 && r.height > 0;
  // True when something in `el` is seen and is no piece yet, so what is round it has to be the piece.
  const visit = (el) => {
    if (looked >= LOOK_MOST || el.classList.contains('mod-host') || /^(style|script|template)$/.test(el.localName)) return false;
    looked += 1;
    const r = el.getBoundingClientRect();
    if (getComputedStyle(el).display === 'none') return false;
    const whole = WHOLE_THINGS.has(el.localName);
    let left = whole ? seen(r) : ownWords(el);
    if (!whole) for (const c of el.children) left = visit(c) || left;
    if (!left) return false;
    // What fills the panel is the panel, and that is chosen by pressing anywhere else.
    if (r.width >= all.width * 0.95 && r.height >= all.height * 0.95) return false;
    const sel = seen(r) ? selectorFor(el, root) : '';
    if (!sel) return true;
    found.push({ id: `piece-${sel.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}`, label: labelFor(el), el, sel });
    return false;
  };
  for (const c of root.children) visit(c);
  return found.slice(0, PIECES_MOST);
}

// ---- drawing it -----------------------------------------------------------------------------------------------------------------
const CSS_ID = 'face-css';
function ensureCss(doc) {
  if (!doc || doc.getElementById(CSS_ID)) return;
  const s = doc.createElement('style');
  s.id = CSS_ID;
  // Hidden keeps its room, so nothing else moves. While its panel is edited it is a ghost: it can be pressed, and shown again.
  s.textContent = '[data-face-hidden]{visibility:hidden!important}[data-editing] [data-face-hidden]{visibility:visible!important;opacity:.35!important}'
    + '[data-face-line]{display:inline-block!important}';
  (doc.head || doc.documentElement).append(s);
}
const put = (el, k, v) => { if (el.style[k] !== v) el.style[k] = v; };
/** Draw one piece where it goes. `root` is the panel, whose size the percents are of. */
export function placePiece(el, root, p) {
  const c = cleanPiece(p);
  ensureCss(el.ownerDocument);
  // A word in a line cannot be moved by CSS until it is a box of its own.
  if (!asDrawn(c) && !('faceLine' in el.dataset) && getComputedStyle(el).display === 'inline') el.dataset.faceLine = '';
  const w = root.clientWidth || 0, h = root.clientHeight || 0;
  put(el, 'translate', c.x || c.y ? `${r1((c.x * w) / 100)}px ${r1((c.y * h) / 100)}px` : '');
  put(el, 'scale', c.size !== 1 ? String(c.size) : '');
  put(el, 'rotate', c.turn ? `${c.turn}deg` : '');
  if (el.hasAttribute('data-face-hidden') !== c.hide) el.toggleAttribute('data-face-hidden', c.hide);
  if (asDrawn(c)) delete el.dataset.faceLine;
}
/**
 * Keep a mounted module's face as its settings say. Costs a module with no moved piece one look at its settings: what watches for a redraw is
 * there only while something has been moved. Returns { again(), stop() }.
 */
export function keepFace(root, state) {
  const none = { again() {}, stop() {} };
  if (!root?.querySelectorAll || typeof state?.get !== 'function') return none;
  let placed = new Set();     // the elements moved now, so one that is put back is cleared
  let watch = null, off = null, done = false;
  const draw = () => {
    if (done) return;
    let face = {};
    try { face = faceOf(state.get()); } catch { /* not loaded yet */ }
    const now = new Set();
    for (const p of Object.values(face)) { const el = only(root, p.sel); if (el) { placePiece(el, root, p); now.add(el); } }
    for (const el of placed) if (!now.has(el)) placePiece(el, root, {});
    placed = now;
    const want = Object.keys(face).length > 0;
    if (want && !watch && typeof MutationObserver === 'function') { watch = new MutationObserver(draw); watch.observe(root, { childList: true, subtree: true }); }
    if (!want && watch) { watch.disconnect(); watch = null; }
  };
  // The module hears the same change, and may draw after this does: drawn again once it has.
  const later = () => { draw(); Promise.resolve().then(draw); };
  try { off = state.subscribe?.(later) || null; } catch { off = null; }
  return { again: later, stop() { done = true; watch?.disconnect(); watch = null; try { off?.(); } catch { /* gone */ } } };
}

// ---- for edit mode and the one editor ----------------------------------------------------------------------------------------------
const KEYS = { faceX: 'x', faceY: 'y', faceSize: 'size', faceTurn: 'turn' };
export const FACE_FIELDS = Object.freeze([
  { key: 'faceX', label: 'Left or right', kind: 'number', min: -FACE_LIMITS.move, max: FACE_LIMITS.move, step: 1, default: 0, unit: '%', level: 'essential', note: '0 is where the module puts it' },
  { key: 'faceY', label: 'Up or down', kind: 'number', min: -FACE_LIMITS.move, max: FACE_LIMITS.move, step: 1, default: 0, unit: '%', level: 'essential', note: '‹ moves it up, › down' },
  { key: 'faceSize', label: 'How big', kind: 'number', min: FACE_LIMITS.small, max: FACE_LIMITS.big, step: 0.1, default: 1, unit: '%', displayScale: 0.01, displayDecimals: 0, level: 'essential', note: '100% is how the module draws it' },
  { key: 'faceTurn', label: 'Rotation', kind: 'number', min: -180, max: 180, step: 15, default: 0, unit: '°', level: 'essential', note: '‹ turns it left, › right' },
  { key: 'faceShow', label: 'On the face', kind: 'toggle', default: true, onLabel: 'Shown', offLabel: 'Hidden', level: 'essential' },
].map(Object.freeze));

const STEPS_BACK = 50;            // Undo's memory for one panel, for as long as the page is open: more than anybody steps back through by hand
const history = new WeakMap();    // a panel's settings -> the faces before each change
const stepsOf = (state) => { if (!history.has(state)) history.set(state, []); return history.get(state); };
const readFace = (state) => { try { return faceOf(state.get()); } catch { return {}; } };
function writeFace(state, next) {
  const now = readFace(state);
  if (JSON.stringify(now) === JSON.stringify(next)) return;
  const steps = stepsOf(state);
  steps.push(now);
  if (steps.length > STEPS_BACK) steps.shift();
  state.set({ [FACE_KEY]: next });
}
export const canUndoFace = (state) => !!state && stepsOf(state).length > 0;
export function undoFace(state) {
  const was = state && stepsOf(state).pop();
  if (!was) return false;
  state.set({ [FACE_KEY]: was });
  return true;
}

/** Can the pieces of this panel be moved by this file? */
export const hasFace = (rec, targets = []) => !!rec?.el?.querySelectorAll && typeof rec.state?.set === 'function' && typeof rec.state?.get === 'function'
  && !NO_FACE.has(rec.type) && !targets.some((t) => t.whole || t.handles || t.redraws || typeof t.values === 'function');

/** How a drag in pixels becomes percents of the panel (room_handles.js's three answers). */
const geometryFor = (root, now) => ({ el }) => ({
  start: () => ({}),
  delta: (dx, dy) => ({ dx: r1((dx / Math.max(1, root.clientWidth)) * 100), dy: r1((dy / Math.max(1, root.clientHeight)) * 100) }),
  preview(d) {
    const p = now();
    placePiece(el, root, d.kind === 'move' ? { ...p, x: p.x + d.dx, y: p.y + d.dy } : d.kind === 'scale' ? { ...p, size: p.size * d.k } : { ...p, turn: p.turn + d.deg });
  },
  reset() { placePiece(el, root, now()); },
});

/**
 * A panel's things to choose, each with its place on the face. `targets`: what the module, or edit_mode.js, says they are; none, and they are
 * found. A thing nothing names is given back as it was: its settings still show, and it is not moved.
 */
export function withFace(rec, targets) {
  if (!hasFace(rec, targets)) return targets;
  const root = rec.el, state = rec.state;
  const list = targets.length ? targets.map((t) => ({ ...t, sel: selectorFor(t.el, root) })) : findPieces(root).map((t) => ({ ...t, keys: [], found: true }));
  return list.map(({ sel, ...t }) => {
    if (!sel) return t;
    const now = () => cleanPiece(readFace(state)[t.id]);
    const change = (patch) => writeFace(state, withPiece(readFace(state), t.id, sel, patch));
    const p = now();
    return { ...t,
      help: t.help || 'A piece of this panel. Drag it, size it, or turn it.',
      face: {
        fields: FACE_FIELDS, transformKeys: Object.keys(KEYS),
        values: () => { const c = now(); return { faceX: c.x, faceY: c.y, faceSize: c.size, faceTurn: c.turn, faceShow: !c.hide }; },
        set: (patch) => {
          const out = {};
          for (const [k, to] of Object.entries(KEYS)) if (k in patch) out[to] = patch[k];
          if ('faceShow' in patch) out.hide = patch.faceShow === false;
          change(out);
        },
        actions: faceActions(state, asDrawn(p) ? null : () => writeFace(state, withPiece(readFace(state), t.id, sel, { x: 0, y: 0, size: 1, turn: 0, hide: false }))),
      },
      handles: { el: t.el, piece: { x: p.x, y: p.y, size: p.size, rotate: p.turn }, floor: false, geometry: geometryFor(root, now),
        onCommit: (patch) => change({ ...('x' in patch ? { x: patch.x, y: patch.y } : {}), ...('size' in patch ? { size: patch.size } : {}), ...('rotate' in patch ? { turn: patch.rotate } : {}) }) },
    };
  });
}
function faceActions(state, putBack) {
  return [...(putBack ? [{ id: 'face-back', label: 'Put it back', note: 'where the module draws it, at its usual size', run: putBack }] : []),
    ...(canUndoFace(state) ? [{ id: 'undo', label: 'Undo the last move', run: () => { undoFace(state); } }] : [])];
}
/** The whole panel's buttons: each piece by name, for somebody who does not press the panel itself, and everything put back. */
export function faceButtons(rec, targets, choose) {
  if (!hasFace({ ...rec }, targets.map((t) => ({ ...t, handles: null })))) return [];
  const pieces = targets.filter((t) => t.face);
  const moved = Object.keys(readFace(rec.state)).length;
  return [...pieces.map((t) => ({ id: `piece:${t.id}`, label: t.label, note: 'choose this piece', run: () => choose(t.id) })),
    ...faceActions(rec.state, null),
    ...(moved ? [{ id: 'face-all-back', label: 'Put every piece back', note: moved === 1 ? '1 piece has been changed' : `${moved} pieces have been changed`,
      run: () => writeFace(rec.state, {}) }] : [])];
}
