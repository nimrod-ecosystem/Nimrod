// look_around3d.js — STANDING IN A 3D ROOM AND LOOKING AROUND IT: turn, step up to something, step back (row 2.786).
//
// Mike, 2026-12-25: "it should be something we could do with any of the rooms that we're making". So it knows no puzzle and no game.
// scene3d.js draws; this keeps where the eye is and moves it, and the parts of the room, from how they were to how they are now.
// escape_play3d.js is one user of it.
//
//   VIEWS, as data: { <id>: { label, eye: [x,y,z], look: [x,y,z], wide, left, right, back } }. `left`, `right` and `back` name other views.
//   * IT DRAWS ONLY WHEN SOMETHING CHANGED. The eye glides to a new place in GLIDE_MS; with less motion asked for, it is just there.
//     `settle()` ends a glide, so a press never has to wait for one.
//   * NO 3D ON THIS SCREEN: `on()` is false, and whoever uses it shows its things another way.
import { createScene3d } from './scene3d.js';

export const GLIDE_MS = 650;       // long enough to see which way you turned, short enough not to wait for
export const PART_MS = 450;        // a lid, a door, a hand of a clock
const SLOW_FRAME_MS = 55;          // slower than about 18 pictures a second looks like stuttering: draw with fewer dots then

/** One angle to another the short way round. */
const angle = (a, b, t) => a + ((((b - a) % 360) + 540) % 360 - 180) * t;
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const clean = ({ jump, ...v }) => v;

/**
 * stage     the element the picture fills; it holds one <canvas>
 * views     as above
 * still()   true: no gliding
 * onLay()   the picture stands still now: put what lies over it in place
 * onState({ plain, wait, gliding })   what changed: no 3D here, still opening, moving
 * now, makeScene   for a test
 */
export function createLook3d({ stage, views, still = () => false, onLay = () => {}, onState = () => {}, now = () => performance.now(), makeScene = createScene3d }) {
  const doc = stage.ownerDocument, win = doc.defaultView;
  let scene = null, glide = null, frame = null, late = null, seen = null, slow = false, dead = false, painted = {};

  /** `at`: { root, room, view, pose, light, paints }. The room as it is, with no gliding to it. */
  function build(at) {
    settle(); scene?.destroy();
    let canvas = stage.querySelector('canvas');
    if (scene) { const fresh = doc.createElement('canvas'); fresh.setAttribute('aria-hidden', 'true'); canvas.replaceWith(fresh); canvas = fresh; }
    try { scene = makeScene(canvas, { root: at.root, room: at.room, light: at.light, onLost: () => draw(), onReady: shown, onFail: flat }); }
    catch (err) { console.error('look around: the 3D picture', err); scene = null; }
    onState({ plain: !scene, wait: !!scene?.ready && !scene.ready() });
    canvas.hidden = !scene;
    painted = at.paints || {}; seen = null;
    if (scene) { scene.camera(views[at.view]); put(at.pose); }
  }
  /** The picture can be drawn now: the first time on a computer that takes a few seconds. */
  function shown() { onState({ wait: false }); settle(); draw(); }
  /** It cannot be drawn after all. */
  function flat(err) {
    console.error('look around: the 3D picture', err);
    if (dead) return;
    settle(); scene?.destroy(); scene = null;
    stage.querySelector('canvas').hidden = true;
    onState({ plain: true, wait: false });
    onLay();
  }
  function draw(rough = false) { if (scene && !dead) scene.render({ rough }); }
  /** Put parts where they belong, at once: { <node>: { at, turn, show, ... } }. */
  function put(pose) { if (scene) for (const [k, v] of Object.entries(pose || {})) { const n = scene.node(k); if (n) Object.assign(n, clean(v)); } }

  function settle() {
    if (!glide) return;
    if (frame) win.cancelAnimationFrame(frame);
    clearTimeout(late); frame = late = null;
    const g = glide; glide = null;
    stepTo(g, Infinity);
    onState({ gliding: false });
    draw(); onLay();
  }
  function stepTo(g, t) {
    if (g.cam) { const k = ease(Math.min(1, t / GLIDE_MS)); scene.camera({ eye: g.cam.a.eye.map((v, i) => mix(v, g.cam.b.eye[i], k)), look: turnLook(g.cam, k), wide: mix(g.cam.a.wide || 4, g.cam.b.wide || 4, k) }); }
    const k = ease(Math.min(1, t / PART_MS));
    for (const m of g.parts) {
      if (m.b.at) m.n.at = m.b.at.map((v, i) => mix(m.a.at[i], v, k));
      if (m.b.turn) m.n.turn = m.b.turn.map((v, i) => (k >= 1 ? v : angle(m.a.turn[i], v, k)));
    }
  }
  /** Turning to another wall goes round, not through the middle: the direction is turned, not the point looked at. */
  function turnLook({ a, b, turn }, k) {
    if (k >= 1) return b.look;
    const eye = a.eye.map((v, i) => mix(v, b.eye[i], k)), d = (c) => c.look.map((v, i) => v - c.eye[i]), p = d(a), q = d(b);
    if (!turn) return a.look.map((v, i) => mix(v, b.look[i], k));
    const ya = (Math.atan2(p[0], p[2]) * 180) / Math.PI, yb = (Math.atan2(q[0], q[2]) * 180) / Math.PI, y = (angle(ya, yb, k) * Math.PI) / 180;
    const flat = mix(Math.hypot(p[0], p[2]), Math.hypot(q[0], q[2]), k);
    return [eye[0] + Math.sin(y) * flat, eye[1] + mix(p[1], q[1], k), eye[2] + Math.cos(y) * flat];
  }
  /** How it is now: { view, pose, paints, light }. What changed glides there. */
  function show({ view: to, pose = {}, paints = {}, light = null }) {
    if (!scene) { onLay(); return; }
    settle();
    const parts = [], view = views[to], turned = seen && seen !== to && !views[seen].back && !view.back;
    for (const [k, v] of Object.entries(pose)) {
      const n = scene.node(k);
      if (!n) { console.error(`look around: nothing called ${k}`); continue; }
      const { at, turn, jump, ...now1 } = v;
      Object.assign(n, now1);
      if (jump) { if (at) n.at = at; if (turn) n.turn = turn; continue; }
      const moves = (x, y) => x && x.some((q, i) => Math.abs(q - y[i]) > 1e-4);
      if (moves(at, n.at) || moves(turn, n.turn)) parts.push({ n, a: { at: [...n.at], turn: [...n.turn] }, b: { at, turn } });
    }
    for (const [k, v] of Object.entries(paints)) if (painted[k] !== v) scene.repaint(k);
    painted = paints;
    if (light) scene.light(light);
    const cam = seen && seen !== to ? { a: scene.eye(), b: view, turn: turned } : null;
    seen = to;
    if (still() || doc.hidden || (!cam && !parts.length)) { stepTo({ cam: cam || { a: view, b: view }, parts }, Infinity); draw(); onLay(); return; }
    glide = { cam, parts, from: now() };
    onState({ gliding: !!cam });
    const long = Math.max(cam ? GLIDE_MS : 0, parts.length ? PART_MS : 0);
    let last = now();
    const tick = () => {
      frame = null;
      if (dead || !glide) return;
      const t = now() - glide.from;
      if (t >= long) { settle(); return; }
      if (now() - last > SLOW_FRAME_MS && t > 100) slow = true;
      last = now();
      stepTo(glide, t); draw(slow);
      frame = win.requestAnimationFrame(tick);
    };
    late = setTimeout(settle, long + 400);           // a page that is not being shown gets no frames: end up right anyway
    if (!cam) onLay();
    tick();
  }
  const sizes = win.ResizeObserver ? new win.ResizeObserver(() => { if (dead) return; settle(); draw(); onLay(); }) : null;
  sizes?.observe(stage);
  return {
    build, show, settle, put, draw: () => draw(slow), on: () => !!scene,
    /** Where a node, or a box { at, size }, is in the picture: { x, y, w, h, far }, or null when it cannot be seen. */
    rectOf: (q) => scene?.rectOf(q) || null,
    destroy() { dead = true; if (frame) win.cancelAnimationFrame(frame); clearTimeout(late); sizes?.disconnect(); scene?.destroy(); scene = null; },
  };
}
