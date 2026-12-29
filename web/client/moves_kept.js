// moves_kept.js — THE MOVEMENTS SOMEBODY BROUGHT IN, AS A LIST TO SHOW (row 2.895, step 6): a name, how long, and a picture of each. For the page of movements,
// or any other list. They are read on this device and stay on it (models_kept.js).
//
// CHECKED FIRST (register.py --find movement / animation library): motion_kit.js MOTIONS is the site's own pool, of flat drawn people. These are not put in it: it is
// data that comes with the page, the same for everybody, and these are one person's. A page joins the two lists.
//
//   const list = await myMoves();       // [{ id, name, words, tags, long, draw }], by name; [] when there are none, or this browser keeps nothing. Never throws
//     id      '<model>.<number>', what a thing in a place keeps as `move`. SAVE THIS AND NEVER THE NAME: the name comes from the person's file
//     words   from its names, for a search; tags  ['yours'], and 'body' when it is a person's; long  seconds, once around
//   const p = list[0].draw(host, { still });       // a picture in `host`, as big as it is. `still` (how it starts): one moment of it; false: it moves
//   p.destroy();                                   // takes it out again
//
// ONE MOVES AT A TIME: the last that was asked to; the one before holds still where it was. FOR all of them at once: it looks lively. AGAINST: a page of things that all
// move is hard to look at, and a small computer could not draw it.
//
// ALL OF THEM ARE DRAWN BY ONE 3D PICTURE, out of sight, and copied: a browser lets a page have about 16, and a list may have more.
import { createScene3d, node, part, box } from './scene3d.js';
import { myModels } from './models_kept.js';

/** The person's bones as flat-sided rods, for a recording that has no shape of its own: as many points whatever the pose. In the skeleton's own units. */
function rods(model, pose) {
  const at = (i) => [pose[i][12], pose[i][13], pose[i][14]], under = new Set([model.people.hips]), P = [], N = [];
  const bones = model.order.filter((i) => { const { up } = model.nodes[i]; if (!under.has(up)) return false; under.add(i); return true; });
  const sub = (a, b) => a.map((v, k) => v - b[k]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  // Bones end to end are about twice as long as the person is tall, whatever they are doing: this is about as thick as a wrist.
  const wide = bones.reduce((t, i) => t + Math.hypot(...sub(at(i), at(model.nodes[i].up))), 0) * 0.01;
  for (const i of bones) {
    const a = at(model.nodes[i].up), b = at(i), d = unit(sub(b, a)), u = unit(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(d, u), K = 6;
    const rim = (from, k) => { const t = (k / K) * Math.PI * 2, n = u.map((v, q) => v * Math.cos(t) + w[q] * Math.sin(t)); return [from.map((v, q) => v + n[q] * wide), n]; };
    for (let k = 0; k < K; k++) {
      const [a0, n0] = rim(a, k), [a1, n1] = rim(a, k + 1), [b0] = rim(b, k), [b1] = rim(b, k + 1), back = d.map((v) => -v);
      for (const [p, n] of [[a0, n0], [a1, n1], [b1, n1], [a0, n0], [b1, n1], [b0, n0], [b, d], [b0, d], [b1, d], [a, back], [a1, back], [a0, back]]) { P.push(...p); N.push(...n); }
    }
  }
  return [part({ p: new Float32Array(P), n: new Float32Array(N) }, 'oak', [0, 0, 0], [0, 0, 0], model.scale)];
}
const spread = (parts) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { shape: { p }, scale } of parts) for (let i = 0; i < p.length; i++) { const v = p[i] * scale, a = i % 3; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
  return { lo, hi };
};

export function createMovesKept({ models = myModels, makeScene = createScene3d, doc = globalThis.document, setT = (f, ms) => setTimeout(f, ms), clearT = (h) => clearTimeout(h), now = () => performance.now() } = {}) {
  let scene = null, canvas = null, shown = null, users = 0, mover = null, flatOnly = false;        // `shown`: whose shapes are in the picture now. `flatOnly`: no 3D on this screen, found out once
  const waiting = new Set();                 // those to draw when the drawing program is made: the first time takes seconds, beside the page
  const onReady = () => { const all = [...waiting]; waiting.clear(); for (const go of all) go(); };
  const shapes = (id, look, go, t) => (models.about(id)?.only ? rods(look.model, go.at(t)) : go.parts(t));

  function drawOne(host, whose, what, { still = true } = {}) {
    const flat = doc.createElement('canvas'), me = { off: false, t: null, from: 0, timer: null, frame: null }; flat.style.cssText = 'display:block;width:100%;height:100%'; flat.setAttribute('aria-hidden', 'true'); host.append(flat); users += 1;
    /** The two things it needs, once they have been read; then `paint` comes again by itself. */
    const ready = () => { if (me.off) return null; const go = models.mover(whose, what, again), look = models.look(whose); return go && look ? { go, look } : null; };
    let asked = false; const again = () => { if (!asked) { asked = true; setT(() => { asked = false; if (!me.off) start(); }, 0); } };
    function paint(t) {
      const got = ready(); if (!got) return false;
      const { go, look } = got, w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight), sharp = Math.min(2, doc.defaultView?.devicePixelRatio || 1);
      // The room it needs, at four moments of it, so that it does not grow and shrink as it moves.
      if (!me.frame) { const all = [0, 0.25, 0.5, 0.75].map((k) => spread(shapes(whose, look, go, go.long * k))); me.frame = { lo: [0, 1, 2].map((a) => Math.min(...all.map((b) => b.lo[a]))), hi: [0, 1, 2].map((a) => Math.max(...all.map((b) => b.hi[a]))) }; }
      const { lo, hi } = me.frame, mid = lo.map((v, a) => (v + hi[a]) / 2), big = Math.max(...hi.map((v, a) => v - lo[a]), 1e-6), k = 2 / big, parts = shapes(whose, look, go, t);
      if (flatOnly) return true;               // the name is what there is
      if (!canvas) canvas = doc.createElement('canvas');
      if (shown !== me || !scene?.reshape('it', parts)) {
        // Everything is brought to 2 m, whatever it is: the light and the floor are for that size.
        const root = node('', { kids: [node('floor', { parts: [part(box(12, 0.1, 12, 0), 'plaster', [0, -0.05, 0]), part(box(12, 8, 0.1, 0), 'plaster', [0, 4, -2.5])] }), node('stand', { at: [-mid[0] * k, -lo[1] * k, -mid[2] * k], scale: k, kids: [node('it', { parts })] })] });
        const light = { sky: [0.6, 0.6, 0.62], ground: [0.34, 0.32, 0.3], main: { at: [1.6, 4.5, 3.5], color: [2.2, 2.1, 1.9] } };
        if (scene) scene.replace(root); else { try { scene = makeScene(canvas, { root, light, dots: 1, onReady }); } catch (err) { console.error('movements: the picture', err); scene = null; } }
        if (!scene) { flatOnly = true; return true; }
        shown = me;
      }
      const W = Math.round(w * sharp), H = Math.round(h * sharp), high = ((hi[1] - lo[1]) * k) / 2;
      // The picture is out of sight, so nothing on the page gives it a size.
      canvas.style.cssText = `position:fixed;left:-9999px;top:0;width:${W}px;height:${H}px;visibility:hidden`; if (!canvas.isConnected) doc.body.append(canvas);
      scene.camera({ eye: [1.6, high + 0.7, 4.2], look: [0, high, 0], fov: 30, wide: 2.4 });          // 2.4 m high at that distance, and as wide in a narrow place
      if (!scene.render()) { waiting.add(start); return false; }
      if (flat.width !== W || flat.height !== H) { flat.width = W; flat.height = H; }
      flat.getContext('2d').drawImage(canvas, 0, 0, W, H);
      return true;
    }
    function hold() { clearT(me.timer); me.timer = null; }
    function step() {
      me.timer = null; if (me.off || mover !== me) return;
      const a = now(), got = ready(); if (!got) return;
      if (!doc.hidden) paint((a - me.from) / 1000);
      me.timer = setT(step, Math.max(1000 / 30, (now() - a) * 2));       // as the World Builder: never busy more than a third of the time
    }
    function start() {
      const got = ready(); if (!got) return;
      // A quarter of the way in: how a movement begins is mostly standing.
      if (still || mover !== me) { paint(got.go.long / 4); return; }
      hold(); me.from = now(); step();
    }
    me.hold = hold;
    if (!still) { mover?.hold(); mover = me; }
    start();
    return { destroy() {
      if (me.off) return;
      me.off = true; hold(); waiting.delete(start); if (mover === me) mover = null; if (shown === me) shown = null; flat.remove(); users -= 1;
      if (!users) { scene?.destroy(); scene = null; canvas?.remove(); canvas = null; }
    } };
  }
  /** What there is on this device, as the head of this file says. */
  return async function list() {
    try {
      const all = await models.load();
      // One that was kept before its movements were written down is opened to find out. One that can't be opened has none.
      for (const m of all) if (!m.moves) await models.opened(m.id);
      return models.list().flatMap((m) => (m.moves || []).map((name, n) => {
        const id = `${m.id}.${n}`, words = [...new Set(`${name} ${m.name}`.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1))];
        return { id, name, words, tags: ['yours', ...(m.body ? ['body'] : [])], long: m.longs?.[n] || 0, draw: (host, how) => drawOne(host, m.id, id, how) };
      })).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    } catch (err) { console.error('movements: what is kept here', err); return []; }
  };
}
/** The one a page uses. */
export const myMoves = createMovesKept();
