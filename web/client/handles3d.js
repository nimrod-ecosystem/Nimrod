// handles3d.js — HANDLES ON THE CHOSEN THING IN A 3D PICTURE: arrows to move it, a knob to turn it, a corner to make it bigger or smaller (row 2.884).
//
// Mike, 2026-12-28: "you want to be able to like drag or drop things and scale and rotate, and have like the sort of handles that you would have in Blender
// or CAD or whatever", the same ones in every builder and game.
//
// Checked first: room_handles.js has handles for a flat room or panel, where a drag IS the change. In a 3D picture a drag has to be worked out along a line
// that goes away from you, so this is its other half; orbit3d.js moves the view, and this moves what is in it.
//
// IT DRAWS NO THING AND CHANGES NONE. The page says where a place is on the screen (`project`), and is told what was asked for: moved this far along that
// line, turned this much, this much bigger. The page decides what that means: bricks go by whole squares and quarter turns, a chair anywhere.
//
// EVERY HANDLE IS A BUTTON. Dragged, it follows. Pressed, it is one step, so a finger that cannot drag, a keyboard, a screen reader, and one switch use the
// same ones, and a step is the page's to choose.
//
// WHERE THEY ARE: the same distance from the middle however close the view is, so a small thing far away can still be taken hold of. A line seen nearly end
// on has no arrow: a pixel on it would be a yard. AGAINST Blender, which keeps a short one and guesses: turn the view a little and it is back.

export const HANDLES3D = 'h3';             // the class: a press on one of these is not a press on nothing (orbit3d.js `empty`)
const FAR = 84, NEAREST = 54;              // px from the middle: past a 44 px button on the thing itself, and never one on another. Guesses, to be tried
const TOUCHING = 40;                       // px: nearer than this, two handles are under one finger
const END_ON = 0.2;                        // a line drawn at less than this much of the longest one is too nearly end on to follow
const DRAG_FROM = 5;                       // px: between the 3 of the flat handles and the 8 of a bare thing, since a handle was aimed at
const AXES = ['x', 'y', 'z'];
const DEG = 180 / Math.PI;

/** How a step of 1 along each line is drawn, in px: { x: [across, down], y, z }. `unit`: a small distance in the world to measure with. Pure. */
export function linesAt(project, at, unit = 1) {
  const out = {};
  AXES.forEach((k, i) => {
    const end = (s) => project(at.map((v, j) => (j === i ? v + (s * unit) / 2 : v))), a = end(-1), b = end(1);
    out[k] = a && b ? [(b[0] - a[0]) / unit, (b[1] - a[1]) / unit] : null;
  });
  return out;
}
/** How far along a line a drag went, in the world. Pure. */
export const alongLine = (line, dx, dy) => (dx * line[0] + dy * line[1]) / (line[0] ** 2 + line[1] ** 2);
/**
 * The same where far things are drawn smaller, as in a room: a pixel at the far wall is more than one here, so it looks where it would come to, and puts that right.
 * `mid` where `at` is drawn, `axis` 0, 1, or 2. In a flat picture the first guess is the answer. Pure.
 */
export function followLine(project, at, axis, mid, dx, dy, unit = 1) {
  const spot = (far) => at.map((v, i) => (i === axis ? v + far : v)), long2 = (l) => l[0] ** 2 + l[1] ** 2;
  let line = linesAt(project, at, unit)[AXES[axis]]; if (!line || !long2(line)) return 0;
  const first = long2(line); let far = alongLine(line, dx, dy);
  for (let k = 0; !project(spot(far)) && k < 20; k++) far /= 2;             // toward you the first guess is too far, and may be behind the eye
  for (let i = 0; i < 10; i++) {                  // in a room it is right to a millimeter after about six
    const p = project(spot(far)); line = linesAt(project, spot(far), unit)[AXES[axis]];
    if (!p || !line || long2(line) < first * 0.0025) break;        // so far off that a pixel is twenty times what it was: no farther
    let more = alongLine(line, mid[0] + dx - p[0], mid[1] + dy - p[1]); if (Math.abs(more) < unit * 1e-3) break;
    for (let k = 0; !project(spot(far + more)) && k < 20; k++) more /= 2;
    far += more;
  }
  return project(spot(far)) ? far : 0;
}
/** Which way over the ground a point is from the middle, in degrees: 0 the front, 90 the right side, as orbit3d.js has it. Null with the ground edge on. Pure. */
export function groundTurn({ x, z }, dx, dy) {
  if (!x || !z) return null;
  const flat = x[0] * z[1] - x[1] * z[0], long = Math.max(Math.hypot(...x), Math.hypot(...z));
  if (Math.abs(flat) < 0.1 * long * long) return null;
  return Math.atan2((dx * z[1] - dy * z[0]) / flat, (x[0] * dy - x[1] * dx) / flat) * DEG;
}
const half = (d) => { const x = (((d % 360) + 540) % 360) - 180; return x === -180 ? 180 : x; };
/** The way a line goes on the screen, in words. */
const wayWords = ([x, y]) => { const s = Math.abs(x) > Math.abs(y) * 0.4 ? (x > 0 ? 'right' : 'left') : '', u = Math.abs(y) > Math.abs(x) * 0.4 ? (y > 0 ? 'down' : 'up') : ''; return [u, s].filter(Boolean).join(' and '); };

/** The handles to draw, each { id, kind, axis, dir, x, y (px from the middle), label }. `can`: { move: 'xz', turn, scale }.
 *  `was`: { <knob's id>: its angle } before, for the same thing: a knob stays in its corner while no arrow has come there. Pure. */
export function layHandles(lines, can = {}, was = {}) {
  const longest = Math.max(1e-9, ...AXES.map((k) => (lines[k] ? Math.hypot(...lines[k]) : 0))), out = [];
  // The longest line first: seen from low down two lines can lie along each other, and then only the one that is easier to follow gets arrows.
  const order = AXES.filter((k) => lines[k] && String(can.move || '').includes(k)).sort((a, b) => Math.hypot(...lines[b]) - Math.hypot(...lines[a]));
  for (const axis of order) {
    const l = lines[axis], long = Math.hypot(...l), k = long / longest; if (k < END_ON) continue;
    const far = Math.max(NEAREST, FAR * k), pair = [1, -1].map((dir) => {
      const to = [(l[0] / long) * dir, (l[1] / long) * dir];
      return { id: `${axis}${dir > 0 ? '+' : '-'}`, kind: 'move', axis, dir, x: to[0] * far, y: to[1] * far, label: axis === 'y' ? (dir > 0 ? 'Move it higher' : 'Move it lower') : `Move it ${wayWords(to)}` };
    });
    if (!pair.some((p) => out.some((h) => Math.hypot(h.x - p.x, h.y - p.y) < TOUCHING))) out.push(...pair);
  }
  out.sort((a, b) => AXES.indexOf(a.axis) - AXES.indexOf(b.axis));
  // The knobs go in the widest gaps between the arrows, so nothing is under anything, whichever way it is looked at from.
  const knob = (id, kind, dir, label) => {
    const used = out.map((h) => Math.atan2(h.y, h.x)).sort((a, b) => a - b);
    let at = -Math.PI / 4, wide = 0;
    used.forEach((a, i) => { const next = i + 1 < used.length ? used[i + 1] : used[0] + 2 * Math.PI; if (next - a > wide + 1e-6) { wide = next - a; at = (a + next) / 2; } });
    if (Number.isFinite(was[id]) && out.every((h) => Math.hypot(h.x - Math.cos(was[id]) * FAR, h.y - Math.sin(was[id]) * FAR) >= TOUCHING)) at = was[id];
    out.push({ id, kind, axis: '', dir, x: Math.cos(at) * FAR, y: Math.sin(at) * FAR, label });
  };
  if (can.turn && groundTurn(lines, 1, 0) !== null) knob('turn', 'turn', 1, 'Turn it');
  if (can.scale) { knob('scale+', 'scale', 1, 'Make it bigger'); knob('scale-', 'scale', -1, 'Make it smaller'); }
  return out;
}

/**
 * The same handles, drawn in where the picture ends: seen in a browser 2026-12-29, on a panel 420 px high the arrow down and the smaller knob were under its edge.
 * An arrow comes in along its own line; a knob goes to the edge. One that would then lie on another, or on the middle, stays where it was. `mid` in a picture `w` by `h` px. Pure.
 */
export function fitHandles(laid, mid, w, h) {
  const EDGE = 22, CLOSE = 30, out = laid.map((q) => ({ ...q }));          // half a button; and two thirds of one, so an arrow still has a line to be seen on
  const inside = (v, m, long) => Math.min(long - EDGE - m, Math.max(EDGE - m, v));
  for (const q of [...out].sort((a, b) => (b.kind === 'move') - (a.kind === 'move'))) {
    let x = inside(q.x, mid[0], w), y = inside(q.y, mid[1], h); if (x === q.x && y === q.y) continue;
    if (q.kind === 'move') { const k = Math.min(q.x ? x / q.x : 1, q.y ? y / q.y : 1); x = q.x * k; y = q.y * k; if (k <= 0) continue; }
    if (Math.hypot(x, y) >= CLOSE && out.every((o) => o === q || Math.hypot(o.x - x, o.y - y) >= TOUCHING)) { q.x = x; q.y = y; }
  }
  return out;
}

const CSS = `
.${HANDLES3D}{position:absolute;inset:0;z-index:40;pointer-events:none;overflow:hidden}
.${HANDLES3D}[hidden]{display:none}
.${HANDLES3D} svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.${HANDLES3D} line{stroke:var(--focus,var(--accent,#2b6cb0));stroke-width:3}
.${HANDLES3D} button{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;padding:0;border:0;background:none;pointer-events:auto;touch-action:none;cursor:grab;display:grid;place-items:center}
.${HANDLES3D} button span{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--surface,#fff);color:var(--text,#0a3323);border:3px solid var(--focus,var(--accent,#2b6cb0));font:700 17px/1 system-ui,sans-serif}
.${HANDLES3D} button[data-kind="scale"] span{border-radius:6px}
.${HANDLES3D} button:focus-visible{outline:none}
.${HANDLES3D} button:focus-visible span{outline:4px solid var(--focus,currentColor);outline-offset:3px}
`;
const MARK = { move: '➜', turn: '↻', 'scale+': '+', 'scale-': '−' };

/**
 * attachHandles3d(o) -> the handles over a picture. `o`:
 *   host              what the picture is in (its position is not static); the handles are its last child
 *   project(p)        a place [x, y, z] -> [across, down] in px from the host's corner, or null when it is not on the screen
 *   can               { move: 'xz' | 'xyz' | …, turn: true, scale: true }
 *   unit              a small distance in the world (a square, or a tenth of a meter)
 *   step              { move, turn, scale }: what one press is
 *   onPreview(c)      while it is dragged. May give back { at }, where the thing is shown now, and the handles go with it
 *   onCommit(c)       once, let go or pressed. `c`: { kind: 'move', move: [x, y, z] } | { kind: 'turn', turn: degrees } | { kind: 'scale', scale: times }, and `by`: 'drag' or 'press'
 *   onCancel()        the drag is off: put it back
 * -> { el, show(item | null), place(), busy(), cancel(), destroy() }; `item`: { at: [x, y, z], name, can? }
 */
export function attachHandles3d({ host, project, can = { move: 'xz', turn: true, scale: true }, unit = 1, step = {}, onPreview = () => {}, onCommit = () => {}, onCancel = () => {} }) {
  const doc = host.ownerDocument, by = { move: unit, turn: 15, scale: 1.1, ...step };
  if (!doc.getElementById('handles3d-css')) doc.head.append(Object.assign(doc.createElement('style'), { id: 'handles3d-css', textContent: CSS }));
  const el = doc.createElement('div'); el.className = HANDLES3D; el.hidden = true; el.setAttribute('role', 'group');
  el.innerHTML = '<svg aria-hidden="true"></svg>'; host.append(el);
  const svg = el.firstElementChild;
  let last, item = null, drag = null, unclick = false, laid = [], corners = {};         // `corners`: where the knobs are on this thing, so that they stay there

  function place() {
    const mid = item && project(item.at);
    el.hidden = !mid; if (!mid) return;
    el.setAttribute('aria-label', `Move, turn, and size: ${item.name || 'the chosen thing'}`);
    // While one is held the others stay as they were laid, and go along: a knob must not jump to another gap under the finger.
    if (!drag) {
      const lines = linesAt(project, item.at, unit), W = host.clientWidth, H = host.clientHeight, knob = (h) => h.kind !== 'move';
      const seen = (h) => !W || (mid[0] + h.x >= 0 && mid[0] + h.x <= W && mid[1] + h.y >= 0 && mid[1] + h.y <= H);
      const lay = (was) => { const all = layHandles(lines, item.can || can, was); laid = W ? fitHandles(all, mid, W, H) : all; return all; };
      let all = lay(corners); if (!laid.every((h) => !knob(h) || seen(h))) all = lay({});       // out of reach there: wherever there is room now
      corners = Object.fromEntries(all.filter(knob).map((h) => [h.id, Math.atan2(h.y, h.x)]));
    }
    svg.innerHTML = laid.filter((h) => h.kind === 'move').map((h) => `<line x1="${mid[0]}" y1="${mid[1]}" x2="${mid[0] + h.x}" y2="${mid[1] + h.y}"/>`).join('');
    const had = new Map([...el.querySelectorAll('button')].map((b) => [b.dataset.h3, b]));
    for (const h of laid) {
      let b = had.get(h.id); had.delete(h.id);
      if (!b) { b = doc.createElement('button'); b.type = 'button'; b.dataset.h3 = h.id; b.dataset.kind = h.kind; b.innerHTML = `<span aria-hidden="true">${MARK[h.id] || MARK[h.kind]}</span>`; }
      if (b.parentNode !== el) el.append(b);
      if (b.getAttribute('aria-label') !== h.label) { b.setAttribute('aria-label', h.label); b.title = h.label; }
      b.style.left = `${mid[0] + h.x}px`; b.style.top = `${mid[1] + h.y}px`;
      if (h.kind === 'move') b.firstElementChild.style.transform = `rotate(${Math.atan2(h.y, h.x) * DEG}deg)`;
    }
    for (const b of had.values()) b.remove();
  }
  const handle = (e) => { const b = e.target.closest?.('[data-h3]'); return b && laid.find((h) => h.id === b.dataset.h3); };
  const point = (e) => { const r = host.getBoundingClientRect(), s = r.width ? host.offsetWidth / r.width : 1; return [(e.clientX - r.left) * s, (e.clientY - r.top) * s]; };
  /** What a drag to there asks for, all of it since the start. */
  function asked([x, y]) {
    const { h, from, mid, lines } = drag;
    if (h.kind === 'move') { const far = followLine(project, drag.at, AXES.indexOf(h.axis), mid, x - from[0], y - from[1], unit); return { kind: 'move', move: AXES.map((k) => (k === h.axis ? far : 0)) }; }
    if (h.kind === 'turn') {
      // Summed from move to move, so past half way round it goes on, and does not jump back.
      const now = groundTurn(lines, x - mid[0], y - mid[1]); drag.turned += half(now - drag.last); drag.last = now;
      return { kind: 'turn', turn: drag.turned };
    }
    // Out is bigger, on either knob. Never nothing at all: a thing of no size cannot be taken hold of again.
    return { kind: 'scale', scale: Math.max(0.05, Math.hypot(x - mid[0], y - mid[1]) / Math.max(1, Math.hypot(from[0] - mid[0], from[1] - mid[1]))) };
  }
  function down(e) {
    unclick = false;
    const h = handle(e); if (!h || e.button || drag) return;                   // the other buttons are the view's
    e.stopPropagation();
    const mid = project(item.at), from = point(e), lines = linesAt(project, item.at, unit);
    drag = { h, id: e.pointerId, from, mid, lines, at: item.at, on: false, turned: 0, last: h.kind === 'turn' ? groundTurn(lines, from[0] - mid[0], from[1] - mid[1]) : 0, c: null };
    try { e.target.closest('button').setPointerCapture(e.pointerId); } catch { /* a test's pointer */ }
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    e.stopPropagation(); const to = point(e);
    if (!drag.on && Math.hypot(to[0] - drag.from[0], to[1] - drag.from[1]) < DRAG_FROM) return;
    e.preventDefault(); drag.on = true; drag.c = { ...asked(to), by: 'drag' };
    const got = onPreview(drag.c); if (drag && got?.at) { item = { ...item, at: got.at }; place(); }
  }
  function up(e) {
    if (!drag || e.pointerId !== drag.id) return;
    e.stopPropagation(); if (e.type === 'pointercancel') { cancel(); return; }
    const d = drag; drag = null; if (!d.on) return;                          // a press: the click that follows is the step
    unclick = true; setTimeout(() => { unclick = false; }, 0);
    item = { ...item, at: d.at }; onCommit(d.c); place();
  }
  function cancel() { if (!drag) return; const { on, at } = drag; drag = null; item = { ...item, at }; if (on) onCancel(); place(); }
  function click(e) {
    const h = handle(e); if (!h) return;
    e.stopPropagation(); e.preventDefault(); if (unclick) { unclick = false; return; }
    onCommit({ by: 'press', kind: h.kind, ...(h.kind === 'move' ? { move: AXES.map((k) => (k === h.axis ? h.dir * by.move : 0)) } : h.kind === 'turn' ? { turn: by.turn } : { scale: h.dir > 0 ? by.scale : 1 / by.scale }) });
  }
  const key = (e) => { if (e.key === 'Escape' && drag) { e.stopPropagation(); e.preventDefault(); cancel(); } };
  const on = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, click, keydown: key };
  for (const [k, fn] of Object.entries(on)) el.addEventListener(k, fn);
  return {
    el, place, cancel, busy: () => !!drag?.on,
    /** On this thing, or on none. The page says so again after every change it makes. */
    show(next) { if (drag && next?.id !== item?.id) cancel(); if (next && next.id !== last) { corners = {}; last = next.id; } item = next; place(); },
    destroy() { drag = null; el.remove(); },
  };
}
