// cast_paper.js — THE PEOPLE WE HAVE, STANDING IN A ROOM: each one a figure cut out of paper, on a small round stand (row 2.878, beta). Mike, 2026-12-29, asked for the king, the
// queen, the jack, and Nimrod in scenes, with every movement from one shared list.
//
// Checked first (register.py --find cast figure character movement): cast.js draws them, flat, and motion_kit.js moves them, and both are kept as they are. scene3d.js draws flat
// pictures. New here: a drawing of somebody at one moment of a movement, as a picture for a room.
//
// FOR 3D bodies: seen from every side. AGAINST, and it won: they would be other people than the ones everybody knows from the rest of the site, and none of the movements, faces, or
// clothes would fit them. A figure cut out of paper is what they are already. So one turns to whoever is looking (maker_view.js).
//
//   paperNode({ name, paper }, later)       a node for scene3d.js. `<name>`'s pictures[0].how says how they stand, and s.repaint(name) draws it
//     how   { walk: step, move: a movement's id, n: step, talk: 0 or 1 }, each left out when there is none. A step: 0 to STEPS - 1, how far round it is
//   frameOf(paper, how, later)              that drawing, or null while it is being made, and then `later()` is called
import { castSvg, CAST } from './cast.js';
import { MOTIONS } from './motion_kit.js';
import { node, part, lathe } from './scene3d.js';

/** Drawings to once round a movement. Most take a second or two, so it is about ten a second, as paper figures move in films. */
export const STEPS = 12;
/** How tall the drawing is, meters: somebody grown is nine tenths of it, near the 1.3 of whoever is played. Nimrod is drawn half as high in his, and comes to a big cat's height. */
const TALL = 1.45, CAT = 0.95, PX = [320, 512], EDGE = 5, STAND = 0.018;
/** Kept, each about 600 kilobytes: some 50 megabytes. Three people walking are 36. */
const KEEP = 80;
const STILL = { id: 'still', name: 'Standing', tags: [], duration: 1000, loop: true, tracks: {} }, SAYING = { id: 'saying', name: 'Talking', tags: [], duration: 1000, loop: true, parts: ['face'], face: 'talk', tracks: {} };

export const isPaper = (who) => Object.hasOwn(CAST, who) && !CAST[who].player;
/** Who there is: [{ id, name, cat }]. Not the one drawn from somebody's own avatar: that is whoever plays. */
export const PAPER = Object.freeze(Object.keys(CAST).filter(isPaper).map((id) => Object.freeze({ id, name: CAST[id].name, cat: !!CAST[id].cat })));

const known = (id) => (typeof id === 'string' && Object.hasOwn(MOTIONS, id) ? MOTIONS[id] : null);
/** The drawing, as SVG text. Pure. */
export function paperSvg(who, { walk = null, move = '', n = 0, talk = 0 } = {}) {
  const at = (m, k) => ({ ...m, still: k / STEPS }), does = known(move), walks = walk !== null && !CAST[who].cat;
  const base = walks ? at(MOTIONS.walk, walk) : does ? at(does, n) : CAST[who].cat || talk ? STILL : null, layers = [...(walks && does ? [at(does, n)] : []), ...(talk ? [SAYING] : [])];
  return castSvg(who, { animated: false, ...(base ? { motion: base } : {}), layers }).replace('<svg ', `<svg width="${PX[0]}" height="${PX[1]}" `);
}
const frames = new Map(), latest = new Map(), keyOf = (who, h = {}) => [who, h.walk ?? '', h.move || '', h.move ? h.n || 0 : 0, h.talk || 0].join('|');
/** Cut out: with an edge of white paper round it. */
function cut(img) {
  const canvas = () => Object.assign(document.createElement('canvas'), { width: PX[0], height: PX[1] }), white = canvas(), out = canvas(), w = white.getContext('2d'), g = out.getContext('2d');
  w.drawImage(img, 0, 0, ...PX); w.globalCompositeOperation = 'source-in'; w.fillStyle = '#fbf7ee'; w.fillRect(0, 0, ...PX);
  // What is not there is white too, as good as clear (scene3d.js leaves out all under a fiftieth): with black behind it, a small copy of the picture had a dark line round everybody.
  g.fillStyle = 'rgba(255,255,255,.012)'; g.fillRect(0, 0, ...PX);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.drawImage(white, Math.cos(a) * EDGE, Math.sin(a) * EDGE); }
  g.drawImage(img, 0, 0, ...PX); return out;
}
export function frameOf(who, how, later = null) {
  const key = keyOf(who, how); let f = frames.get(key);
  if (f) { frames.delete(key); frames.set(key, f); }                 // the one used last is the last to go
  else {
    f = { canvas: null, wait: [] }; frames.set(key, f);
    if (frames.size > KEEP) for (const [k, o] of frames) if (o.canvas) { frames.delete(k); break; }
    const img = new Image(), done = () => { const w = f.wait; f.wait = []; for (const fn of w) { try { fn(); } catch (err) { console.error('cast paper', err); } } };
    img.onload = () => { try { f.canvas = cut(img); latest.set(who, f.canvas); } catch (err) { console.error('cast paper: a drawing', err); } done(); };
    img.onerror = () => { console.error('cast paper: could not draw', key); f.wait = []; };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(paperSvg(who, how))}`;
  }
  if (!f.canvas && later && !f.wait.includes(later)) f.wait.push(later);
  return f.canvas;
}
export function paperNode({ name = '', paper }, later = null) {
  const tall = CAST[paper].cat ? CAT : TALL, w = (tall * PX[0]) / PX[1], pic = { how: null };
  const draw = (g, W, H, back) => { const c = frameOf(paper, pic.how || {}, later) || latest.get(paper); if (!c) return; if (back) { g.translate(W, 0); g.scale(-1, 1); } g.drawImage(c, 0, 0, W, H); };
  Object.assign(pic, { w, h: tall, at: [0, tall / 2 + STAND, 0.001], px: PX[1], draw: (g, W, H) => draw(g, W, H, false) });
  return node(name, { parts: [part(lathe([[0, 0], [0.2, 0], [0.2, STAND], [0, STAND]], 28), 'oak')], pictures: [pic, { ...pic, at: [0, tall / 2 + STAND, -0.001], turn: [0, 180, 0], draw: (g, W, H) => draw(g, W, H, true) }] });
}
