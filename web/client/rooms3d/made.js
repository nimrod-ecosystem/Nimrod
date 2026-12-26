// rooms3d/made.js — A ROOM SOMEBODY MADE, IN 3D (row 2.786, 2026-12-25).
//
// `packOf(design)` turns escape_design.js's data into the same pack a ready-made room is: { room, size, scene, pose, paints,
// lights }, so escape_play3d.js plays it with nothing added. Every kind of thing is one row in BUILD: its furniture, where its
// lock plate goes, where what it holds lies once it is open, what moves, and where the eye stands to look at each.
//
// MEASURED FROM THE WALL. A thing is built as if its wall were straight ahead: x to the right, y up, z out into the room, metres.
// `out()` puts that on the real wall. So a thing works on any wall, at any size, without a number of its own for each.
import { part, node, box, rod, ball, lathe } from '../scene3d.js';
import * as P from '../props3d.js';
import { telescope, cauldron, bottle } from '../props3d_magic.js';
import { roomOf, readDesign, opens, isCode, partsOf, clueText, keyOf, holdId, faceAt, theOf, PICTURES, COLORS, TYPES } from '../escape_design.js';
import { inWords } from '../escape_quest.js';

export const SIZE = [6, 2.9, 6];          // three things of 1.75 m side by side, and a corner left between two walls
const ASIDE = 1.75, HALF = SIZE[0] / 2;
const TURN = { north: 0, east: -90, south: 180, west: 90 };
const INK = { red: '#a8342b', blue: '#2f5f9e', green: '#3d7a4b', yellow: '#d9b23a', purple: '#6a4590', white: '#f4f2ec' };
const STEP = 0.1;                         // between two wheels: a hand's width of plate shows six, and each can be pressed on a phone

/** From a piece's own measure to the room's. */
export function out(p, [x, y, z]) {
  const a = (TURN[p.wall] * Math.PI) / 180, k = p.size / 100, X = (p.slot - 1) * ASIDE + p.nudge / 100 + x * k, Z = z * k - HALF;
  return [X * Math.cos(a) + Z * Math.sin(a), y * k, -X * Math.sin(a) + Z * Math.cos(a)];
}

// ---- painting ------------------------------------------------------------------------------------------------------------------
/** One part of a code, drawn: a picture, a digit, a letter, a colour or an arrow. */
function face(g, kind, f, x, y, r, ink) {
  if (kind === 'pictures') { P.emblem(g, PICTURES[f], x, y, r * 0.78, ink); return; }
  if (kind === 'colors') { g.fillStyle = INK[COLORS[f]]; g.strokeStyle = ink; g.lineWidth = r * 0.09; g.beginPath(); g.arc(x, y, r * 0.75, 0, 7); g.fill(); g.stroke(); return; }
  if (kind === 'levers') { const s = f ? 1 : -1; g.fillStyle = ink; g.beginPath(); g.moveTo(x, y + s * r * 0.85); g.lineTo(x - r * 0.6, y); g.lineTo(x - r * 0.2, y); g.lineTo(x - r * 0.2, y - s * r * 0.8); g.lineTo(x + r * 0.2, y - s * r * 0.8); g.lineTo(x + r * 0.2, y); g.lineTo(x + r * 0.6, y); g.fill(); return; }
  g.fillStyle = ink; g.font = `700 ${r * 1.7}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(f), x, y + r * 0.08);
}
/** Words broken into lines that fit, as large as they can be. */
function words(g, text, w, h, ink) {
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let size = h * 0.17; size > h * 0.04; size *= 0.9) {
    g.font = `italic ${size}px Georgia, serif`;
    const lines = [];
    for (const para of text.split('\n')) { let l = ''; for (const word of para.split(/\s+/)) { const t = l ? `${l} ${word}` : word; if (l && g.measureText(t).width > w * 0.84) { lines.push(l); l = word; } else l = t; } lines.push(l); }
    if (lines.length * size * 1.3 > h * 0.84 || lines.some((l) => g.measureText(l).width > w * 0.9)) continue;
    lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.3));
    return;
  }
}
/** What a clue or a note looks like on paper, a board or a canvas. */
function clue(ctx, h, hid, { paper = '#efe3c4', ink = '#22170c' } = {}) {
  return (g, W, H) => {
    g.fillStyle = paper; g.fillRect(0, 0, W, H);
    g.strokeStyle = ink; g.globalAlpha = 0.25; g.lineWidth = W * 0.012; g.strokeRect(W * 0.025, W * 0.025, W * 0.95, H - W * 0.05); g.globalAlpha = 1;
    const t = ctx.d.pieces.find((p) => p.id === h.for);
    if (h.kind === 'note' || !isCode(t) || (h.how === 'own' && h.text)) { words(g, inWords(ctx.room, ctx.go, clueText(ctx.d, h, hid)), W, H, ink); return; }
    const n = t.lock.length, shown = partsOf(h, n), mixed = h.how === 'jumbled', row = mixed ? ctx.go.extra.mix[hid] : Array.from({ length: n }, (_, k) => k);
    const top = h.tells ? 0.24 : 0.06, r = Math.min((W * 0.86) / n / 2, H * (0.94 - top) * (mixed ? 0.32 : 0.38)), y = H * (top + (0.94 - top) * (mixed ? 0.42 : 0.5));
    if (h.tells) { g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `italic ${H * 0.11}px Georgia, serif`; g.fillText(`For ${theOf(t)}`, W / 2, H * 0.17, W * 0.86); }
    row.forEach((k, i) => {
      const x = W / 2 + (i - (n - 1) / 2) * Math.min(r * 2.3, (W * 0.86) / n);
      if (!shown.includes(k)) { g.fillStyle = ink; g.globalAlpha = 0.4; g.fillRect(x - r * 0.5, y + r * 0.6, r, r * 0.12); g.globalAlpha = 1; return; }
      face(g, t.lock.kind, faceAt(ctx.room, ctx.go, t.id, k), x, y, r * 0.9, ink);
      if (mixed) for (let q = 0; q <= k; q++) { g.fillStyle = ink; g.beginPath(); g.arc(x + (q - k / 2) * r * 0.3, y + r * 1.35, r * 0.1, 0, 7); g.fill(); }
    });
  };
}
/** A painting with nothing to say: hills, the sea, or the moon over water. Which one goes by the piece. */
const view = (n) => (g, w, h) => {
  const sky = [['#e9c98f', '#f4e6c4'], ['#7fb0cf', '#dcebf0'], ['#141f42', '#40598c']][n % 3], s = g.createLinearGradient(0, 0, 0, h);
  s.addColorStop(0, sky[0]); s.addColorStop(0.7, sky[1]); g.fillStyle = s; g.fillRect(0, 0, w, h);
  g.fillStyle = ['#d9683a', '#fff4d0', '#f7f1dc'][n % 3]; g.beginPath(); g.arc(w * 0.7, h * 0.28, h * 0.09, 0, 7); g.fill();
  const hill = (y, a, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, h * y); g.bezierCurveTo(w * 0.3, h * (y - a), w * 0.55, h * (y + a), w, h * (y - a * 0.4)); g.lineTo(w, h); g.lineTo(0, h); g.fill(); };
  if (n % 3 === 0) { hill(0.6, 0.16, '#8aa06a'); hill(0.74, 0.12, '#5f7f4c'); hill(0.88, 0.08, '#3d5a35'); } else {
    g.fillStyle = n % 3 === 1 ? '#4f86a0' : '#1c2c55'; g.fillRect(0, h * 0.58, w, h * 0.42); g.fillStyle = '#ffffff'; g.globalAlpha = 0.25;
    for (let i = 0; i < 26; i++) g.fillRect((i * 0.137 % 1) * w, h * (0.61 + (i * 0.061 % 0.36)), w * 0.09, h * 0.006);
    g.globalAlpha = 1; g.fillStyle = '#3b2718'; g.beginPath(); g.moveTo(w * 0.24, h * 0.66); g.lineTo(w * 0.44, h * 0.66); g.lineTo(w * 0.4, h * 0.73); g.lineTo(w * 0.28, h * 0.73); g.fill(); g.fillStyle = '#efe6cf'; g.beginPath(); g.moveTo(w * 0.34, h * 0.64); g.lineTo(w * 0.34, h * 0.38); g.lineTo(w * 0.45, h * 0.64); g.fill();
  }
};
const outside = (light) => view(light === 'day' ? 1 : light === 'evening' ? 0 : 2);

// ---- a lock, and what is inside --------------------------------------------------------------------------------------------------
const count = (p) => (p.lock.kind === 'colors' ? COLORS.length : isCode(p) ? p.lock.length : 1);
const wide = (p) => (p.lock.kind === 'key' ? 0.16 : count(p) * STEP + 0.07);
const along = (p, k) => (k - (count(p) - 1) / 2) * STEP;
function plate(p, ctx, { at, turn = [0, 0, 0] }) {
  const L = p.lock, w = wide(p), kids = [];
  if (L.kind === 'none') return [];
  if (L.kind === 'key') kids.push(node(`${p.id}.hole`, { at: [0, 0, 0.012], pictures: [{ w: 0.1, h: 0.13, at: [0, 0, 0], px: 160, draw: (g, W, H) => {
    g.fillStyle = '#d2a243'; g.fillRect(0, 0, W, H); g.strokeStyle = '#5e430f'; g.lineWidth = W * 0.05; g.strokeRect(W * 0.06, W * 0.06, W * 0.88, H - W * 0.12);
    g.fillStyle = '#0d0906';
    const look = keyOf(ctx.d, p.id).look;
    if (look === 'key') { g.beginPath(); g.arc(W / 2, H * 0.4, W * 0.15, 0, 7); g.fill(); g.beginPath(); g.moveTo(W * 0.44, H * 0.42); g.lineTo(W * 0.56, H * 0.42); g.lineTo(W * 0.63, H * 0.74); g.lineTo(W * 0.37, H * 0.74); g.fill(); }
    else if (look === 'coin') g.fillRect(W * 0.44, H * 0.2, W * 0.12, H * 0.6);
    else { g.beginPath(); for (let i = 0; i < (look === 'gem' ? 6 : 40); i++) { const a = (i / (look === 'gem' ? 6 : 40)) * Math.PI * 2, r = W * (look === 'wheel' && i % 4 > 1 ? 0.24 : 0.3); g.lineTo(W / 2 + Math.sin(a) * r, H / 2 + Math.cos(a) * r); } g.fill(); }
  } }] }));
  else for (let k = 0; k < count(p); k++) {
    const name = `${p.id}.d${k}`, x = along(p, k);
    if (L.kind === 'colors') kids.push(node(name, { at: [x, 0, 0.01], parts: [part(lathe([[0, 0], [0.036, 0], [0.036, 0.024], [0.028, 0.032], [0, 0.034]], 26), COLORS[k], [0, 0, 0], [90, 0, 0])] }));
    else if (L.kind === 'levers') {
      kids.push(node('', { at: [x, 0, 0.011], parts: [part(box(0.022, 0.1, 0.004, 0.001), 'soot')] }));
      kids.push(node(name, { at: [x, 0, 0.012], turn: [-52, 0, 0], parts: [part(rod(0.007, 0.07, 10), 'steel', [0, 0, 0], [90, 0, 0]), part(ball(0.021, 18), 'red', [0, 0, 0.075])] }));
    } else kids.push(node(name, { at: [x, 0, 0.01], parts: [part(lathe([[0, 0], [0.043, 0], [0.045, 0.006], [0.04, 0.014], [0, 0.014]], 28), L.kind === 'word' ? 'walnut' : 'brass', [0, 0, 0], [90, 0, 0])],
      pictures: [{ w: 0.072, h: 0.072, at: [0, 0, 0.0155], px: 160, draw: (g, W) => {
        g.fillStyle = '#efe3c4'; g.beginPath(); g.arc(W / 2, W / 2, W * 0.49, 0, 7); g.fill();
        const f = ctx.go.state[p.id][k];
        face(g, L.kind, L.kind === 'word' ? ctx.room.puzzles[p.id].inputs[k].faces[f] : f, W / 2, W / 2, W * 0.38, '#22170c');
      } }] }));
  }
  return [node(`${p.id}.lock`, { at, turn, parts: [part(box(w, L.kind === 'key' ? 0.18 : 0.14, 0.022, 0.006), L.kind === 'levers' ? 'steel' : L.kind === 'key' ? 'iron' : 'walnut'), ...[-1, 1].map((s) => part(ball(0.007, 10), 'brass', [s * (w / 2 - 0.012), 0, 0.011]))], kids })];
}
const LOOK = {
  key: (ink) => [P.key({ material: ink, at: [-0.05, 0, 0] })],
  coin: () => [node('', { parts: [part(lathe([[0, 0], [0.034, 0], [0.036, 0.003], [0.034, 0.006], [0, 0.006]], 30), 'brass')] })],
  gem: () => [node('', { parts: [part(lathe([[0, 0], [0.034, 0.03], [0.022, 0.045], [0, 0.045]], 8), { color: '#3aa0a8', two: '#7fe0e4', shine: 1 })] })],
  wheel: () => [node('', { parts: [part(P.cog(0.045, 0.012, 14), 'brass', [0, 0, 0], [90, 0, 0])] })],
  bottle: () => [bottle({ ink: '#7a3d8c', scale: 0.7 })],
};
/** What it holds, lying (or leaning by `lean` degrees back from upright) in its places. */
const inside = (p, ctx, spots) => p.holds.map((h, i) => {
  const { at: [x, y, z], lean = 0 } = spots[i], at = [p.holds.length > 1 ? x : 0, y, z], hid = holdId(p, i), paper = h.kind === 'clue' || h.kind === 'note';
  if (paper) return node(`${p.id}.in${i}`, { at, turn: [-lean, 0, 0], show: false, parts: [part(box(0.25, 0.18, 0.003, 0), 'paper')], pictures: [{ w: 0.24, h: 0.17, at: [0, 0, 0.003], px: 640, draw: clue(ctx, h, hid) }] });
  const k = h.kind === 'key' ? keyOf(ctx.d, h.for) : { look: h.look };
  return node(`${p.id}.in${i}`, { at, turn: [k.look === 'bottle' ? 0 : 90 - lean, 0, 0], scale: k.look === 'key' ? 1.5 : 1.2, show: false, kids: LOOK[k.look](k.ink) });
});

// ---- the things ------------------------------------------------------------------------------------------------------------------------
// Each: { kids, lock?: { at, turn }, spots?: where what it holds lies, move?(open) -> pose, eye?: where to stand to see that, glow?: a light }
const NAME = (p) => `${p.id}.box`;
const side = (p, y, z, tilt = 0) => ({ at: [0, y, z], turn: [-tilt, 0, 0] });
const BUILD = {
  door: (p, f) => ({ kids: [P.door({ name: NAME(p), material: f, beyond: 'lamplight' })], lock: side(p, 1.32, 0.125), move: (o) => ({ [`${NAME(p)}.leaf`]: { turn: [0, o ? -78 : 0, 0] }, [`${NAME(p)}.beyond`]: { show: o } }) }),
  chest: (p, f) => ({ kids: [P.table({ at: [0, 0, 0.34], w: 1.0, h: 0.72, d: 0.56 }), P.chest({ name: NAME(p), at: [0, 0.72, 0.32], w: 0.76, h: 0.24, d: 0.36, material: f })], lock: side(p, 0.84, 0.515),
    spots: [{ at: [-0.17, 0.94, 0.28], lean: 30 }, { at: [0.17, 0.94, 0.28], lean: 30 }], move: (o) => ({ [`${NAME(p)}.lid`]: { turn: [o ? -84 : 0, 0, 0] } }), eye: { eye: [0, 1.42, 1.25], look: [0, 0.92, 0.3], wide: 0.95 } }),
  trunk: (p, f) => ({ kids: [P.chest({ name: NAME(p), at: [0, 0, 0.36], w: 1.0, h: 0.44, d: 0.54, round: true, material: f, lining: 'bluecloth' })], lock: side(p, 0.24, 0.645),
    spots: [{ at: [-0.18, 0.34, 0.32], lean: 42 }, { at: [0.18, 0.34, 0.32], lean: 42 }], move: (o) => ({ [`${NAME(p)}.lid`]: { turn: [o ? -76 : 0, 0, 0] } }), eye: { eye: [0, 1.25, 1.35], look: [0, 0.48, 0.34], wide: 1.15 } }),
  cupboard: (p, f) => ({ kids: [P.cupboard({ name: NAME(p), w: 0.9, h: 1.02, d: 0.42, material: f }), node('', { parts: [part(box(0.8, 0.17, 0.12, 0.012), f, [0, 1.13, 0.3])] })], lock: side(p, 1.13, 0.372),
    spots: [{ at: [-0.18, 0.64, 0.3], lean: 8 }, { at: [0.18, 0.64, 0.3], lean: 8 }], move: (o) => ({ [`${NAME(p)}.left`]: { turn: [0, o ? -118 : 0, 0] }, [`${NAME(p)}.right`]: { turn: [0, o ? 118 : 0, 0] } }), eye: { eye: [0, 1.0, 1.55], look: [0, 0.68, 0.25], wide: 1.15 } }),
  desk: (p, f) => ({ kids: [P.table({ name: NAME(p), at: [0, 0, 0.34], w: 1.25, h: 0.78, d: 0.62, material: f, drawer: true }), node('', { parts: [part(box(0.8, 0.2, 0.05, 0.01), f, [0, 0.89, 0.24])] })], lock: side(p, 0.89, 0.277),
    spots: [{ at: [-0.13, 0.73, 0.74], lean: 62 }, { at: [0.13, 0.73, 0.74], lean: 62 }], move: (o) => ({ [`${NAME(p)}.drawer`]: { at: [0, 0.66, o ? 0.53 : 0.25] } }), eye: { eye: [0, 1.45, 1.5], look: [0, 0.76, 0.78], wide: 0.9 } }),
  bookcase: (p, f) => ({ kids: [P.bookcase({ name: NAME(p), w: 1.25, h: 2.05, material: f, seed: 5 + p.slot * 3 + p.wall.length, gaps: [{ row: 3, from: 0.27, to: 0.99 }, { row: 2, from: 0.24, to: 1.02 }] }),
    node('', { at: [0, 1.24, 0], parts: [part(box(0.68, 0.32, 0.01, 0), 'soot', [0, 0.16, 0.03])] }), node(`${NAME(p)}.door`, { at: [0.35, 1.4, 0.26], parts: [part(box(0.7, 0.33, 0.018, 0.005), f, [-0.35, 0, 0]), part(box(0.58, 0.22, 0.014, 0.008), 'oak', [-0.35, 0, 0.008])] })], lock: side(p, 1.0, 0.27),
    spots: [{ at: [-0.17, 1.36, 0.16], lean: 6 }, { at: [0.17, 1.36, 0.16], lean: 6 }], move: (o) => ({ [`${NAME(p)}.door`]: { turn: [0, o ? 112 : 0, 0] } }), eye: { eye: [0, 1.45, 1.25], look: [0, 1.36, 0.15], wide: 0.95 } }),
  safe: (p, f) => ({ kids: [node('', { parts: [part(box(0.66, 0.05, 0.3, 0.008), f, [0, 1.725, 0.15]), part(box(0.66, 0.05, 0.3, 0.008), f, [0, 1.275, 0.15]), ...[-1, 1].map((s) => part(box(0.05, 0.5, 0.3, 0.008), f, [s * 0.305, 1.5, 0.15])), part(box(0.6, 0.45, 0.01, 0), 'soot', [0, 1.5, 0.01])] }),
    node(`${NAME(p)}.door`, { at: [-0.28, 1.5, 0.3], parts: [part(box(0.55, 0.39, 0.04, 0.008), f, [0.28, 0, 0]), part(P.cog(0.075, 0.02, 10), 'brass', [0.38, 0, 0.035]), part(rod(0.014, 0.05, 12), 'brass', [0.38, 0, 0.02], [90, 0, 0])] })], lock: side(p, 1.13, 0.02),
    spots: [{ at: [-0.14, 1.42, 0.2], lean: 6 }, { at: [0.14, 1.42, 0.2], lean: 6 }], move: (o) => ({ [`${NAME(p)}.door`]: { turn: [0, o ? -108 : 0, 0] } }), eye: { eye: [0, 1.55, 1.2], look: [0, 1.46, 0.1], wide: 0.9 } }),
  painting: (p, f, ctx) => ({ kids: [P.framed({ at: [0, 1.62, 0], w: 0.92, h: 0.64, px: 900, material: f, draw: shown(p, ctx) || view(Number(p.id.slice(1))) })], eye: { eye: [0, 1.6, 1.15], look: [0, 1.62, 0], wide: 1.12 } }),
  board: (p, f, ctx) => ({ kids: [P.framed({ at: [0, 1.5, 0], w: 1.16, h: 0.76, px: 900, material: f, draw: shown(p, ctx, { paper: '#22302a', ink: '#eef0e6' }) || ((g, w, h) => { g.fillStyle = '#22302a'; g.fillRect(0, 0, w, h); g.fillStyle = '#eef0e6'; g.globalAlpha = 0.05; g.fillRect(w * 0.1, h * 0.2, w * 0.6, h * 0.3); g.fillRect(w * 0.3, h * 0.5, w * 0.6, h * 0.25); g.globalAlpha = 1; }) }),
    node('', { parts: [part(box(1.1, 0.03, 0.08, 0.006), f, [0, 1.06, 0.05]), part(rod(0.007, 0.07, 8), 'white', [0.2, 1.083, 0.06], [0, 20, -90])] })], eye: { eye: [0, 1.5, 1.3], look: [0, 1.5, 0], wide: 1.36 } }),
  letter: (p, f, ctx) => ({ kids: [P.table({ at: [0, 0, 0.34], w: 0.72, h: 0.76, d: 0.52, material: f }), P.page({ at: [0, 0.761, 0.36], turn: [0, 3, 0], w: 0.36, h: 0.25, px: 900, draw: shown(p, ctx) || ((g, w, h) => { g.fillStyle = '#efe3c4'; g.fillRect(0, 0, w, h); }) }), P.candle({ name: `${NAME(p)}.c`, at: [-0.27, 0.76, 0.24], lit: true })], eye: { eye: [0, 1.32, 0.78], look: [0, 0.76, 0.35], wide: 0.52 } }),
  armchair: (p, f) => ({ kids: [P.armchair({ at: [0, 0, 0.55], cloth: f })] }),
  plant: () => ({ kids: [P.plant({ at: [0, 0, 0.42], scale: 2 })] }),
  coat: () => ({ kids: [P.coat({ at: [0, 1.8, 0] })] }),
  globe: (p) => ({ kids: [P.stool({ at: [0, 0, 0.45], scale: 1.2 }), P.globe({ name: NAME(p), at: [0, 0.67, 0.45] })] }),
  cat: (p) => ({ kids: [P.stool({ at: [0, 0, 0.5], scale: 1.1 }), P.cat({ name: NAME(p), at: [0, 0.61, 0.5] })] }),
  fireplace: (p, f) => ({ kids: [P.fireplace({ name: NAME(p), material: f }), P.candle({ name: `${NAME(p)}.c`, at: [0.6, 1.325, 0.28], lit: true })], glow: { at: [0, 0.55, 0.8], color: [2.6, 1.15, 0.4], reach: 4.2 } }),
  window: (p, f, ctx) => ({ kids: [P.windowed({ at: [0, 1.62, 0], w: 1.05, h: 1.15, curtains: /cloth|linen/.test(f) ? f : 'redcloth', draw: outside(ctx.d.look.light) })],
    glow: { at: [0, 1.7, 0.6], color: ctx.d.look.light === 'day' ? [1.6, 1.55, 1.4] : [0.4, 0.55, 0.95], reach: 3.4 } }),
  clock: (p, f) => ({ kids: [P.tallClock({ name: NAME(p), material: f, time: [(Number(p.id.slice(1)) * 5) % 12, 20] })] }),
  telescope: (p) => ({ kids: [telescope({ name: NAME(p), at: [0, 0, 0.62], turn: [0, -28, 0] })] }),
  cauldron: (p) => ({ kids: [cauldron({ name: NAME(p), at: [0, 0, 0.5], scale: 1.2, lit: true, draw: (g, w) => { g.fillStyle = '#7a8f3a'; g.beginPath(); g.arc(w / 2, w / 2, w * 0.5, 0, 7); g.fill(); g.fillStyle = '#c9d27a'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(w * (0.25 + ((i * 0.37) % 0.5)), w * (0.25 + ((i * 0.23) % 0.5)), w * 0.03, 0, 7); g.fill(); } } })],
    glow: { at: [0, 0.4, 0.8], color: [1.3, 0.6, 0.22], reach: 2.4 } }),
};
/** What is drawn on a thing that shows: its clue or its note; null when there is none. */
function shown(p, ctx, colors) { const h = p.holds[0]; return h && (h.kind === 'clue' || h.kind === 'note') ? clue(ctx, h, holdId(p, 0), colors) : null; }
const built = (p, ctx) => BUILD[p.type](p, p.finish || TYPES[p.type].finish || 'oak', ctx);

// ---- the light: sky and ground fill the shadows, `main` throws them, one lamp hangs in the middle --------------------------------------
const LIGHT = {
  evening: { sky: [0.27, 0.27, 0.32], ground: [0.16, 0.13, 0.11], main: { at: [0.2, 2.6, 0.2], color: [2.4, 1.95, 1.4] }, lamp: [1.1, 0.8, 0.5] },
  day: { sky: [0.5, 0.52, 0.56], ground: [0.26, 0.24, 0.21], main: { at: [0.4, 2.7, 0.3], color: [3.0, 2.9, 2.6] }, lamp: [0.9, 0.88, 0.8] },
  night: { sky: [0.17, 0.2, 0.32], ground: [0.1, 0.1, 0.14], main: { at: [-0.4, 2.6, 0.3], color: [1.1, 1.35, 2.1] }, lamp: [0.75, 0.6, 0.45] },
  candles: { sky: [0.16, 0.14, 0.15], ground: [0.12, 0.09, 0.07], main: { at: [0.2, 2.4, 0.2], color: [1.7, 1.15, 0.6] }, lamp: [1.3, 0.75, 0.32] },
};
const FACING = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** Everything needed to play (or to look at) a design. The design is read afresh, so nothing in it can break the picture. */
export function packOf(design) {
  const d = readDesign(design);
  if (!d) throw new Error('made room: not a design');
  const room = roomOf(d);
  const still = Object.fromEntries(d.pieces.map((p) => [p.id, built(p, { d, room, go: null })]));   // for places only: nothing is painted here
  ['north', 'east', 'south', 'west'].forEach((k, i) => { const [x, z] = FACING[i]; Object.assign(room.views[k], { eye: [-x * 2.05, 1.5, -z * 2.05], look: [x * HALF, 1.18, z * HALF], wide: 5.5 }); });
  for (const p of d.pieces) {
    const b = still[p.id], k = p.size / 100, stand = (id, v) => { if (room.views[id]) Object.assign(room.views[id], { eye: out(p, v.eye), look: out(p, v.look), wide: v.wide * k }); };
    if (b.eye) stand(`v_${p.id}`, b.eye);
    if (b.lock) { const [, y, z] = b.lock.at, w = Math.max(0.55, wide(p) + 0.1); stand(`l_${p.id}`, { eye: [0, y + 0.16, z + 0.85], look: [0, y, z], wide: w }); }
  }
  return {
    room, size: SIZE, design: d,
    scene(go) {
      const ctx = { d, room, go };
      return node('all', { kids: [P.roomShell({ size: SIZE, walls: d.look.walls, floor: d.look.floor, ceiling: d.look.walls === 'rock' || d.look.walls === 'stone' ? d.look.walls : 'cream', panel: d.look.panel ? 'oak' : null, beams: d.look.beams ? 'walnut' : null }),
        P.rug({ at: [0, 0, 0], w: 2.6, d: 1.8 }),
        ...d.pieces.map((p) => { const b = built(p, ctx); return node(p.id, { at: out(p, [0, 0, 0]), turn: [0, TURN[p.wall], 0], scale: p.size / 100, kids: [...b.kids, ...(b.lock ? plate(p, ctx, b.lock) : []), ...(b.spots ? inside(p, ctx, b.spots) : [])] }); })] });
    },
    pose(go) {
      const o = {};
      for (const p of d.pieces) if (opens(p.type)) {
        const open = go.flags.includes(`open_${p.id}`), L = p.lock;
        Object.assign(o, still[p.id].move(open));
        if (L.kind !== 'none') o[`${p.id}.lock`] = { show: !(open && p.type === 'door') };
        if (L.kind === 'colors') COLORS.forEach((_, k) => { o[`${p.id}.d${k}`] = { at: [along(p, k), 0, go.state[p.id].includes(k) ? -0.012 : 0.01] }; });
        if (L.kind === 'levers') go.state[p.id].forEach((v, k) => { o[`${p.id}.d${k}`] = { turn: [v ? 52 : -52, 0, 0] }; });
        p.holds.forEach((h, i) => { o[`${p.id}.in${i}`] = { show: open && !(h.kind === 'key' ? go.had.includes(`key_${h.for || 'none'}`) : h.kind === 'thing' && go.had.includes(`thing_${holdId(p, i)}`)) }; });
      }
      return o;
    },
    paints: (go) => Object.fromEntries(d.pieces.filter((p) => isCode(p) && !['colors', 'levers'].includes(p.lock.kind)).flatMap((p) => go.state[p.id].map((v, k) => [`${p.id}.d${k}`, `${v}`]))),
    lights() {
      const { lamp, ...l } = LIGHT[d.look.light];
      // Six is what the engine draws: the lamp in the middle, then what burns or shines in the room.
      return { ...l, points: [{ at: [0, 2.2, 0], color: lamp, reach: 5 }, ...d.pieces.filter((p) => still[p.id].glow).map((p) => ({ ...still[p.id].glow, at: out(p, still[p.id].glow.at) }))].slice(0, 6) };
    },
  };
}
