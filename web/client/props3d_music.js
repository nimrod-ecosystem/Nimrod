// props3d_music.js — INSTRUMENTS FOR A 3D PLACE: a piano, a music box, a gramophone, bells (row 2.786, 2026-12-25).
//
// As props3d.js, and argued there: each gives a NODE standing at y 0 with its front toward +z, in metres; a moving part has a name
// of its own. In a file of its own so a room without music does not fetch it. Nothing here makes a sound or knows a tune.
import { part, node, box, sheet, lathe, rod, ball, ring } from './scene3d.js';

const TAU = Math.PI * 2;
const place = (o) => ({ at: o.at || [0, 0, 0], turn: o.turn || [0, 0, 0], scale: o.scale || 1, show: o.show !== false });
/** One big letter on a flat ground. */
export const letter = (text, { paper = null, ink = '#2a2018', size = 0.7 } = {}) => (g, w, h) => {
  g.clearRect(0, 0, w, h);
  if (paper) { g.fillStyle = paper; g.fillRect(0, 0, w, h); }
  g.fillStyle = ink; g.font = `700 ${h * size}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h * 0.54, w * 0.94);
};

const KEY_W = 0.066, KEY_L = 0.2, KEYS = 20, FIRST = 6;     // wider than a real key, so a finger can find one; the lettered ones are in the middle
/**
 * An upright piano. `letters`: names for the keys in the middle, from C up: `<name>.k0`, `.k1`, ... go down a little when pressed.
 * `<name>.panel` drops open in front. `inside`: nodes behind it, about [0, 0.98, 0.1] from the floor in the middle.
 */
export function piano(o = {}) {
  const m = o.material || 'walnut', letters = o.letters || [], w = KEYS * KEY_W + 0.16, x0 = -(KEYS - 1) * KEY_W / 2, parts = [];
  parts.push(part(box(w, 1.24, 0.04, 0.005), m, [0, 0.62, 0.02]), part(box(w + 0.08, 0.05, 0.42, 0.014), m, [0, 1.25, 0.2]), part(box(w, 0.72, 0.3, 0.01), m, [0, 0.38, 0.17]),
    part(box(w, 0.1, 0.04, 0.006), m, [0, 1.18, 0.33]), part(box(w, 0.06, 0.04, 0.006), m, [0, 0.8, 0.33]), part(box(1.1, 0.36, 0.01, 0), 'soot', [0, 0.98, 0.045]));
  for (const s of [-1, 1]) {
    parts.push(part(box((w - 1.1) / 2, 0.36, 0.3, 0.004), m, [s * (0.55 + (w - 1.1) / 4), 0.98, 0.19]), part(box(0.07, 0.24, 0.32, 0.03), m, [s * (w / 2 - 0.035), 0.75, 0.49]),
      part(lathe([[0, 0], [0.04, 0], [0.032, 0.06], [0.055, 0.2], [0.034, 0.34], [0.05, 0.6], [0, 0.6]], 18), m, [s * (w / 2 - 0.06), 0, 0.58]), part(rod(0.012, 0.09, 12), 'brass', [s * 0.09, 0.07, 0.31], [90, 0, 0]));
  }
  parts.push(part(box(w, 0.08, 0.34, 0.012), m, [0, 0.64, 0.49]), part(box(w - 0.14, 0.006, 0.3, 0), 'soot', [0, 0.684, 0.46]), part(box(w - 0.14, 0.05, 0.02, 0.004), 'redcloth', [0, 0.71, 0.345]));
  const white = box(KEY_W - 0.004, 0.026, KEY_L, 0.004);
  for (let i = 0; i < KEYS; i++) if (i < FIRST || i >= FIRST + letters.length) parts.push(part(white, 'cream', [x0 + i * KEY_W, 0.7, 0.545]));
  // A black key between two white ones, except between E and F and between B and C.
  for (let i = 0; i < KEYS - 1; i++) if (![2, 6].includes((((i - FIRST) % 7) + 7) % 7)) parts.push(part(box(0.034, 0.026, 0.12, 0.006), 'black', [x0 + (i + 0.5) * KEY_W, 0.722, 0.42]));
  return node(o.name, { ...place(o), parts, kids: [
    ...letters.map((l, i) => node(`${o.name}.k${i}`, { at: [x0 + (FIRST + i) * KEY_W, 0.7, 0.545], parts: [part(white, 'cream')], pictures: [{ w: 0.05, h: 0.05, at: [0, 0.0135, 0.06], turn: [-90, 0, 0], px: 96, draw: letter(l, { paper: '#efe6cf', size: 0.86 }) }] })),
    node(`${o.name}.panel`, { at: [0, 0.82, 0.345], parts: [part(box(1.09, 0.33, 0.02, 0.006), m, [0, 0.165, 0]), part(box(0.9, 0.21, 0.014, 0.008), o.trim || 'oak', [0, 0.165, 0.01]), part(ball(0.013, 12), 'brass', [0, 0.3, 0.02])] }),
    ...(o.inside || []), ...(o.kids || [])] });
}

export const BOARD = Object.freeze({ w: 0.6, h: 0.4, col: 0.066, row: 0.041 });
/** Where the peg for note `i` of `n`, at tooth `t` of 8, stands on a music box's board. PURE. */
export const pegAt = (i, n, t) => [(i - (n - 1) / 2) * BOARD.col + 0.02, (t - 3.5) * BOARD.row, 0.012];
/**
 * A music box with its pegs on a sloping board: left to right as they are played, and higher for a higher note, so the tune can
 * be SEEN as well as heard. `teeth`: the letters up its side. `pegs`: which tooth each peg is at. Names: `<name>.p0...` the pegs, `.reader`
 * the bar that goes along them, `.crank`, `.drum`, `.drawer` (slides out along z). `inDrawer`: nodes in it.
 */
export function musicBox(o = {}) {
  const m = o.material || 'walnut', teeth = o.teeth || [], pegs = o.pegs || [], n = pegs.length, d = 0.36, w = 0.72;
  const parts = [part(box(w, 0.03, d, 0.008), m, [0, 0.015, 0]), part(box(w, 0.03, d, 0.008), m, [0, 0.135, 0]), part(box(w, 0.13, 0.02, 0.004), m, [0, 0.075, -d / 2 + 0.01])];
  for (const s of [-1, 1]) parts.push(part(box(0.15, 0.12, d, 0.005), m, [s * (w / 2 - 0.075), 0.075, 0]), part(box(0.03, 0.3, 0.3, 0.012), m, [s * (w / 2 - 0.015), 0.29, -0.03]), part(ball(0.012, 12), 'brass', [s * (w / 2 - 0.05), 0.075, d / 2 + 0.004]));
  const board = (g, W, H) => {
    g.fillStyle = '#6d4426'; g.fillRect(0, 0, W, H);
    const X = (x) => (x / BOARD.w + 0.5) * W, Y = (y) => (0.5 - y / BOARD.h) * H, [a, , ] = pegAt(0, n, 0), [b] = pegAt(n - 1, n, 0);
    g.strokeStyle = '#3b2210'; g.lineWidth = H * 0.008;
    teeth.forEach((l, t) => { const y = Y(pegAt(0, n, t)[1]); g.beginPath(); g.moveTo(X(a) - W * 0.05, y); g.lineTo(X(b) + W * 0.05, y); g.stroke(); g.fillStyle = '#f0dcae'; g.font = `700 ${H * 0.085}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(l, W * 0.062, y); });
    g.fillStyle = '#2a170a';
    for (let i = 0; i < n; i++) for (let t = 0; t < 8; t++) { const [x, y] = pegAt(i, n, t); g.beginPath(); g.arc(X(x), Y(y), H * 0.014, 0, 7); g.fill(); }
  };
  return node(o.name, { ...place(o), parts, kids: [
    node(`${o.name}.board`, { at: [0, 0.31, 0.0], turn: [-32, 0, 0], parts: [part(box(BOARD.w + 0.05, BOARD.h + 0.04, 0.02, 0.006), 'oak', [0, 0, -0.011])], pictures: [{ w: BOARD.w, h: BOARD.h, at: [0, 0, 0.0005], px: 900, draw: board }], kids: [
      ...pegs.map((t, i) => node(`${o.name}.p${i}`, { at: pegAt(i, n, t), parts: [part(rod(0.007, 0.03, 12), 'brass', [0, 0, -0.01], [90, 0, 0]), part(ball(0.0155, 18), 'brass', [0, 0, 0.024])] })),
      node(`${o.name}.reader`, { at: [-BOARD.w / 2 + 0.07, 0, 0.045], parts: [part(box(0.012, BOARD.h + 0.02, 0.008, 0.002), 'steel'), part(box(0.03, 0.02, 0.05, 0.004), 'steel', [0, BOARD.h / 2 + 0.01, -0.02]), part(box(0.03, 0.02, 0.05, 0.004), 'steel', [0, -BOARD.h / 2 - 0.01, -0.02])] })] }),
    node(`${o.name}.drum`, { at: [0, 0.24, -0.16], parts: [part(rod(0.05, 0.56, 30), 'brass', [-0.28, 0, 0], [0, 0, -90]), ...Array.from({ length: 40 }, (_, i) => { const a = (i * 2.4) % TAU; return part(ball(0.006, 8), 'steel', [-0.26 + i * 0.0133, Math.cos(a) * 0.051, Math.sin(a) * 0.051]); })] }),
    node(`${o.name}.crank`, { at: [w / 2 + 0.005, 0.3, -0.05], parts: [part(rod(0.009, 0.05, 12), 'steel', [0, 0, 0], [0, 0, -90]), part(box(0.012, 0.12, 0.018, 0.004), 'steel', [0.05, 0.055, 0]), part(rod(0.014, 0.06, 14), 'red', [0.05, 0.11, 0], [0, 0, -90])] }),
    node(`${o.name}.drawer`, { at: [0, 0.075, d / 2 - 0.012], parts: [part(box(0.42, 0.086, 0.02, 0.005), 'oak'), part(box(0.38, 0.008, 0.26, 0), 'redcloth', [0, -0.034, -0.14]), part(box(0.008, 0.07, 0.26, 0), m, [-0.19, 0, -0.14]), part(box(0.008, 0.07, 0.26, 0), m, [0.19, 0, -0.14])], kids: o.inDrawer || [] }),
    ...(o.kids || [])] });
}

/** A music stand with a sheet on it, `draw(ctx, w, h)`. `<name>.page` is the sheet. */
export const musicStand = (o = {}) => node(o.name, { ...place(o), parts: [part(rod(0.013, 1.08, 14), 'black'), ...[0, 120, 240].map((a) => part(box(0.03, 0.02, 0.3, 0.006), 'black', [Math.sin(a * TAU / 360) * 0.13, 0.02, Math.cos(a * TAU / 360) * 0.13], [0, a, 0]))],
  kids: [node('', { at: [0, 1.2, 0], turn: [-20, 0, 0], parts: [part(box(0.56, 0.4, 0.012, 0.004), 'black', [0, 0, -0.008]), part(box(0.56, 0.018, 0.06, 0.004), 'black', [0, -0.2, 0.022])],
    kids: [node(`${o.name}.page`, { pictures: [{ w: 0.5, h: 0.36, at: [0, 0.005, 0.002], px: 900, draw: o.draw || (() => {}) }] })] })] });

const BELL = [[0, 0.17], [0.022, 0.168], [0.034, 0.15], [0.042, 0.1], [0.055, 0.04], [0.082, 0.008], [0.086, 0], [0.076, 0], [0.05, 0.04], [0.034, 0.1], [0.02, 0.14], [0, 0.145]];
/** A bell hanging from y 0, with a ribbon. It swings about its top when the node is turned. */
export const bell = (o = {}) => node(o.name, { ...place(o), parts: [part(rod(0.006, 0.06, 10), 'iron', [0, -0.06, 0]), part(lathe(BELL, 26), 'brass', [0, -0.23, 0]), part(ball(0.016, 12), 'iron', [0, -0.225, 0]), part(rod(0.004, 0.09, 8), 'iron', [0, -0.22, 0]),
  part(rod(0.008, 0.42, 10), o.ribbon || 'red', [0, -0.66, 0.012]), part(ball(0.026, 14), o.ribbon || 'red', [0, -0.67, 0.012]), part(box(0.09, 0.035, 0.03, 0.01), o.ribbon || 'red', [0, -0.045, 0.012])] });

/** A singing bird in a cage. `<name>.bird` turns, `<name>.beak` opens, `<name>.key` is the key in its side (hidden until it is there). */
export function birdcage(o = {}) {
  const r = 0.17, h = 0.26, bars = [], n = 18, m = 'brass';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, x = Math.sin(a), z = Math.cos(a);
    bars.push(part(rod(0.0026, h, 6), m, [x * r, 0.05, z * r]), part(rod(0.0026, Math.hypot(r, 0.13), 6), m, [x * r, 0.05 + h, z * r], [-Math.atan2(r, 0.13) * 360 / TAU, (a * 360) / TAU, 0]));
  }
  return node(o.name, { ...place(o), parts: [part(lathe([[0, 0], [r + 0.03, 0], [r + 0.03, 0.03], [r + 0.012, 0.05], [0, 0.05]], 36), 'walnut'), part(ring(r, 0.005, 36, 8), m, [0, 0.05 + h, 0]), part(ring(0.03, 0.005, 20, 8), m, [0, 0.05 + h + 0.16, 0], [90, 0, 0]), ...bars,
    part(rod(0.006, 0.2, 10), 'oak', [-0.1, 0.13, 0], [0, 0, -90]), part(rod(0.006, 0.09, 10), 'oak', [0, 0.05, 0])], kids: [
    node(`${o.name}.bird`, { at: [0, 0.136, 0], parts: [part(ball(0.048, 20, 0.86), 'yellow', [0, 0.045, 0]), part(ball(0.031, 18), 'yellow', [0, 0.098, 0.026]), part(box(0.03, 0.01, 0.1, 0.004), 'orange', [0, 0.04, -0.07], [18, 0, 0]),
      ...[-1, 1].flatMap((s) => [part(ball(0.005, 10), 'black', [s * 0.02, 0.107, 0.048]), part(ball(0.03, 14, 0.8), 'orange', [s * 0.032, 0.046, -0.012]), part(rod(0.003, 0.03, 6), 'orange', [s * 0.014, -0.004, 0.01])])],
      kids: [node(`${o.name}.beak`, { at: [0, 0.098, 0.052], parts: [part(rod(0.009, 0.026, 10, 0.001), 'orange', [0, 0, 0], [90, 0, 0])] })] }),
    node(`${o.name}.key`, { show: false, at: [0, 0.03, r + 0.03], parts: [part(rod(0.005, 0.04, 10), m, [0, 0, 0], [90, 0, 0]), part(ring(0.012, 0.004, 16, 8), m, [-0.013, 0, 0.045], [90, 0, 0]), part(ring(0.012, 0.004, 16, 8), m, [0.013, 0, 0.045], [90, 0, 0])] }),
    ...(o.kids || [])] });
}

/** A gramophone record, lying down. */
export const record = (o = {}) => node(o.name, { ...place(o), parts: [part(lathe([[0, 0], [0.125, 0], [0.125, 0.004], [0, 0.004]], 44), 'black')], pictures: [{ w: 0.25, h: 0.25, at: [0, 0.0045, 0], turn: [-90, 0, 0], px: 400, draw: (g, w) => {
  const c = w / 2; g.fillStyle = '#141212'; g.beginPath(); g.arc(c, c, c * 0.99, 0, 7); g.fill(); g.strokeStyle = '#3a3636'; g.lineWidth = 1.2; for (let r = 0.42; r < 0.97; r += 0.035) { g.beginPath(); g.arc(c, c, c * r, 0, 7); g.stroke(); }
  g.fillStyle = o.label || '#8c2f2f'; g.beginPath(); g.arc(c, c, c * 0.36, 0, 7); g.fill(); g.fillStyle = '#f0dcae'; g.font = `700 ${w * 0.05}px Georgia, serif`; g.textAlign = 'center'; g.fillText(o.title || 'Side one', c, c * 0.86, w * 0.3); g.beginPath(); g.arc(c, c, c * 0.03, 0, 7); g.fill(); } }] });
/** A gramophone. `<name>.disc` turns (a record on it is `<name>.record`, hidden until it is there), `<name>.arm` swings over it. */
export function gramophone(o = {}) {
  const horn = [[0.012, 0], [0.016, 0.12], [0.028, 0.22], [0.055, 0.31], [0.11, 0.38], [0.2, 0.42], [0.205, 0.425], [0.2, 0.426], [0.108, 0.387], [0.05, 0.315], [0.022, 0.225], [0.01, 0.12]];
  return node(o.name, { ...place(o), parts: [part(box(0.42, 0.17, 0.38, 0.015), o.material || 'walnut', [0, 0.085, 0]), part(box(0.44, 0.02, 0.4, 0.008), 'oak', [0, 0.18, 0]), part(lathe(horn, 40), 'brass', [0.05, 0.36, -0.15], [62, -8, 0]),
    part(rod(0.012, 0.2, 14), 'brass', [0.05, 0.18, -0.15]), part(ball(0.022, 14), 'brass', [0.05, 0.37, -0.15]), part(rod(0.007, 0.06, 10), 'steel', [0.21, 0.09, 0.05], [0, 0, -90]), part(rod(0.007, 0.07, 10), 'steel', [0.27, 0.03, 0.05]), part(ball(0.014, 12), 'black', [0.27, 0.03, 0.05])], kids: [
    node(`${o.name}.disc`, { at: [-0.04, 0.19, 0.03], parts: [part(lathe([[0, 0], [0.13, 0], [0.13, 0.012], [0, 0.012]], 40), 'greencloth'), part(rod(0.003, 0.03, 8), 'steel')], kids: [record({ name: `${o.name}.record`, at: [0, 0.013, 0], show: false, title: o.title })] }),
    node(`${o.name}.arm`, { at: [0.16, 0.19, -0.1], parts: [part(rod(0.008, 0.045, 12), 'steel'), part(rod(0.006, 0.2, 12), 'steel', [0, 0.045, 0], [90, 0, 0]), part(lathe([[0, 0], [0.02, 0], [0.02, 0.012], [0, 0.012]], 18), 'steel', [0, 0.034, 0.2])] })] });
}
/** A metronome. `<name>.arm` swings. */
export const metronome = (o = {}) => node(o.name, { ...place(o), parts: [part(rod(0.075, 0.2, 4, 0.034), 'oak', [0, 0, 0], [0, 45, 0]), part(box(0.05, 0.13, 0.004, 0), 'cream', [0, 0.1, 0.05], [-14, 0, 0])],
  kids: [node(`${o.name}.arm`, { at: [0, 0.03, 0.074], turn: [0, 0, 0], parts: [part(rod(0.0025, 0.17, 8), 'steel', [0, 0, 0], [-10, 0, 0]), part(box(0.022, 0.018, 0.01, 0.002), 'brass', [0, 0.12, -0.018])] })] });
/** A violin, on a wall by its neck. */
export const violin = (o = {}) => node(o.name, { ...place(o), parts: [part(lathe([[0, 0], [0.1, 0], [0.105, 0.012], [0.1, 0.04], [0, 0.045]], 32), 'orange', [0, -0.2, 0], [90, 0, 0]), part(lathe([[0, 0], [0.08, 0], [0.085, 0.012], [0.08, 0.04], [0, 0.045]], 32), 'orange', [0, -0.055, 0], [90, 0, 0]),
  part(box(0.024, 0.32, 0.02, 0.006), 'black', [0, 0.1, 0.045]), part(ball(0.02, 14), 'walnut', [0, 0.27, 0.045]), part(box(0.04, 0.07, 0.008, 0.002), 'black', [0, -0.245, 0.05]), part(box(0.05, 0.02, 0.014, 0.003), 'cream', [0, -0.15, 0.05]),
  ...[-0.007, 0, 0.007].map((x) => part(rod(0.0009, 0.45, 5), 'silver', [x, -0.21, 0.058])), ...[-1, 1].flatMap((s) => [part(box(0.006, 0.05, 0.003, 0), 'black', [s * 0.04, -0.15, 0.045]), part(rod(0.004, 0.03, 8), 'black', [0, 0.235 + s * 0.012, 0.045], [0, 0, s * 90])])] });
export const plateOn = (name, at, turn, w, h, kids = []) => node(name, { at, turn, parts: [part(box(w, h, 0.02, 0.006), 'walnut', [0, 0, 0.01]), part(sheet(w - 0.03, h - 0.03), 'black', [0, 0, 0.0205])], kids });

// ---- a band's (row 2.841, 2027-01-02). None of these was here: the piano, the violin, and the music stand above are for other rooms. ----------
const col = (color, shine = 0.3) => ({ color, two: color, shine });
/** A solid guitar lying along x, its front toward +z and the neck going to -x; the body's middle is at 0, so it turns about where it is held. `bass`: longer, with four pegs. */
export function electricGuitar(o = {}) {
  const c = col(o.color || '#c9563c', 0.7), L = o.bass ? 0.74 : 0.6, dark = col('#20242e', 0.5), pegs = o.bass ? 4 : 6;
  return node(o.name, { ...place(o), parts: [
    part(ball(0.15, 16), c, [0.1, 0, 0], [0, 0, 0], [1, 1, 0.24]), part(ball(0.115, 16), c, [-0.06, 0.02, 0], [0, 0, 0], [1, 1, 0.3]),
    part(box(0.17, 0.09, 0.012, 0.004), dark, [0.06, 0, 0.036]), part(box(0.03, 0.06, 0.02, 0.004), 'steel', [0.15, 0, 0.042]),
    part(box(L, 0.042, 0.03, 0.006), 'pine', [-0.1 - L / 2, 0.01, 0.022]), part(box(L - 0.02, 0.036, 0.006, 0.002), 'walnut', [-0.1 - L / 2, 0.01, 0.04]),
    part(box(0.13, 0.066, 0.024, 0.006), c, [-0.16 - L, 0.014, 0.02]),
    ...Array.from({ length: pegs }, (_, i) => part(ball(0.011, 8), 'steel', [-0.115 - L - (i >> 1) * 0.036, i % 2 ? 0.056 : -0.028, 0.022]))] });
}
/** One drum standing on y 0 on its side or its end: `r` across, `h` deep. */
const drum = (r, h, c, at, turn = [0, 0, 0]) => [part(rod(r, h, 26), c, at, turn), part(ring(r, 0.012, 26, 6), 'steel', at, turn), part(rod(r * 0.96, h + 0.012, 26), 'cream', at, turn)];
/** A drum kit seen from the front; whoever plays it sits behind, at z -0.55. `color` is the shells'. */
export function drumKit(o = {}) {
  const c = col(o.color || '#8d7be0', 0.6), cymbal = (x, y, z, r, lean) => [part(rod(0.012, y, 8), 'steel', [x, 0, z]), part(lathe([[0, 0.02], [0.03, 0.02], [r, 0], [r, -0.006], [0, 0.012]], 26), 'brass', [x, y, z], [8, 0, lean])];
  return node(o.name, { ...place(o), parts: [
    ...drum(0.28, 0.36, c, [0, 0.3, -0.1], [90, 0, 0]), part(rod(0.2, 0.004, 26), col(o.badge || '#e8a34c'), [0, 0.3, 0.268], [90, 0, 0]),
    ...drum(0.13, 0.18, c, [-0.17, 0.62, -0.02], [14, 0, 0]), ...drum(0.14, 0.2, c, [0.18, 0.62, -0.02], [14, 0, 0]),
    ...drum(0.19, 0.34, c, [0.5, 0.08, -0.25]), ...drum(0.17, 0.13, 'steel', [-0.45, 0.5, -0.25]), part(rod(0.014, 0.5, 8), 'steel', [-0.45, 0, -0.25]),
    ...cymbal(-0.62, 1.02, -0.05, 0.21, 10), ...cymbal(0.64, 1.08, -0.05, 0.24, -10)] });
}
/** A stage keyboard on crossed legs, its keys toward -z (the player's side), its back toward +z. */
export function stageKeyboard(o = {}) {
  return node(o.name, { ...place(o), parts: [
    part(box(1.1, 0.09, 0.3, 0.012), col(o.color || '#20242e', 0.5), [0, 0.86, 0]), part(box(1, 0.02, 0.15, 0.003), 'cream', [0, 0.906, -0.07]),
    ...Array.from({ length: 21 }, (_, i) => (i % 7 === 2 || i % 7 === 6 ? null : part(box(0.022, 0.016, 0.085, 0.002), 'black', [0.465 - i * 0.0465, 0.922, -0.045]))).filter(Boolean),
    ...[-1, 1].flatMap((z) => [part(box(1.06, 0.028, 0.028, 0.004), 'steel', [0, 0.42, z * 0.1], [0, 0, 47 * z])])] });
}
/** A microphone on a stand, its head at `h` metres, leaning back to whoever sings behind it. */
export const micStand = (o = {}) => { const h = o.h || 1.05; return node(o.name, { ...place(o), parts: [part(rod(0.15, 0.02, 24), 'black'), part(rod(0.011, h - 0.08, 10), 'steel'),
  part(rod(0.016, 0.13, 12, 0.02), 'black', [0, h - 0.1, 0.02], [-38, 0, 0]), part(ball(0.032, 14), 'steel', [0, h + 0.012, -0.066])] }); };
/** A loudspeaker: two round cones in a box. */
export const speaker = (o = {}) => node(o.name, { ...place(o), parts: [part(box(0.5, 0.86, 0.42, 0.02), col(o.color || '#20242e', 0.2), [0, 0.43, 0]), ...[[0.28, 0.18], [0.66, 0.11]].flatMap(([y, r]) => [
  part(ring(r, 0.016, 28, 8), 'steel', [0, y, 0.212], [90, 0, 0]), part(rod(r * 0.95, 0.01, 28, r * 0.9), 'black', [0, y, 0.206], [90, 0, 0]), part(ball(r * 0.34, 14), 'iron', [0, y, 0.212])])] });
