// props3d_office.js — MORE READY-MADE 3D THINGS: what is in an office, a school or a waiting room (2027-01-02).
//
// The same rules as props3d.js (a function gives a node, metres, front toward +z, moving parts are `<name>.<part>`). Made for any place, not for
// the AI office: Mike, 2027-01-02, "it should be added to that common pool, because then those things will end up being used for a lot of other things".
// CHECKED FIRST (register.py --find, props3d.js, room_parts.js, brick_model_plans.js): the desk, sofa, plant, bookcase, clock, door, window, lamp, rug,
// fridge, sink and blackboard were there already, so they are not here.
//
// A thing that stands against a wall (cabinet, cooler, coffee machine) has its back at z 0. What goes on a table stands at y 0, as on the floor.
import { part, node, box, lathe, rod, ball, ring, slab } from './scene3d.js';
import { framed } from './props3d.js';

const TAU = Math.PI * 2;
const place = (o) => ({ at: o.at || [0, 0, 0], turn: o.turn || [0, 0, 0], scale: o.scale || 1, show: o.show !== false });
/** A lamp as small as a button: `<name>` is the lit part over the dark one, so hiding it puts the lamp out. */
const dot = (name, at, r, lit) => node('', { at, parts: [part(ball(r, 10), 'soot')], kids: [node(name, { show: lit, noShadow: true, parts: [part(ball(r * 1.15, 10), { color: '#7fe3a0', two: '#7fe3a0', shine: 0, glow: 1 })] })] });

/** What a screen shows when nothing is given: a window with lines of work in it. No words, so there is nothing to translate or to read. */
export const workOnScreen = (g, w, h) => {
  g.fillStyle = '#173a46'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f2ec'; g.fillRect(w * 0.07, h * 0.1, w * 0.86, h * 0.8); g.fillStyle = '#2f5f9e'; g.fillRect(w * 0.07, h * 0.1, w * 0.86, h * 0.1);
  const long = [0.5, 0.68, 0.6, 0.3, 0.64, 0.42];
  long.forEach((l, i) => { g.fillStyle = i % 3 === 2 ? '#3d7a4b' : '#7c8790'; g.fillRect(w * (0.12 + (i % 3 ? 0.05 : 0)), h * (0.28 + i * 0.095), w * l, h * 0.04); });
};

/** A desk chair on wheels. `<name>.seat` is all of it that turns. */
export function officeChair(o = {}) {
  const c = o.cloth || 'bluecloth', m = o.material || 'black', foot = [], seat = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU, x = Math.sin(a), z = Math.cos(a);
    foot.push(part(box(0.045, 0.035, 0.28, 0.01), m, [x * 0.15, 0.085, z * 0.15], [0, (a * 360) / TAU, 0]), part(ball(0.032, 12), 'black', [x * 0.28, 0.032, z * 0.28]));
  }
  foot.push(part(rod(0.028, 0.34, 14), 'steel', [0, 0.08, 0]), part(rod(0.05, 0.05, 16), m, [0, 0.065, 0]));
  seat.push(part(box(0.3, 0.03, 0.28, 0.008), m, [0, 0.415, 0]), part(box(0.5, 0.09, 0.48, 0.04), c, [0, 0.47, 0.01]), part(box(0.46, 0.54, 0.08, 0.035), c, [0, 0.86, -0.25], [-8, 0, 0]), part(box(0.07, 0.36, 0.03, 0.008), m, [0, 0.57, -0.265], [-8, 0, 0]));
  for (const s of [-1, 1]) seat.push(part(box(0.035, 0.22, 0.05, 0.01), m, [s * 0.275, 0.55, -0.02]), part(box(0.06, 0.03, 0.27, 0.012), m, [s * 0.275, 0.67, 0.01]), part(box(0.07, 0.025, 0.05, 0.006), m, [s * 0.245, 0.45, -0.02]));
  return node(o.name, { ...place(o), parts: foot, kids: [node(`${o.name}.seat`, { parts: seat })] });
}
/** A computer for a desk: a screen, its keys, and a mouse. `draw(ctx, w, h)` is what is on it; `<name>.screen` is that picture, and hiding it turns it off. */
export function computer(o = {}) {
  const m = o.material || 'black', parts = [part(box(0.24, 0.014, 0.17, 0.006), m, [0, 0.007, -0.1]), part(box(0.05, 0.16, 0.025, 0.006), m, [0, 0.085, -0.13]), part(box(0.56, 0.34, 0.03, 0.01), m, [0, 0.31, -0.11]), part(box(0.52, 0.3, 0.004, 0), 'soot', [0, 0.31, -0.094]),
    part(box(0.42, 0.018, 0.14, 0.006), m, [-0.03, 0.009, 0.15]), part(ball(0.032, 14, 0.5), m, [0.25, 0.014, 0.15], [0, 0, 0], [1, 1, 1.5])];
  for (let r = 0; r < 4; r++) parts.push(part(box(r === 3 ? 0.2 : 0.39, 0.008, 0.022, 0.002), 'steel', [-0.03, 0.02, 0.104 + r * 0.03]));
  return node(o.name, { ...place(o), parts, kids: [node(`${o.name}.screen`, { show: o.lit !== false, noShadow: true, pictures: [{ w: 0.52, h: 0.3, at: [0, 0.31, -0.091], px: o.px || 512, glow: o.glow ?? 1.2, draw: o.draw || workOnScreen }] })] });
}
/** A big flat screen for a wall, its middle at 0. `draw` is what is on it; `<name>.screen` is that picture, and hiding it turns it off. */
export function wallScreen(o = {}) {
  const w = o.w || 1.4, h = o.h || 0.8, m = o.material || 'black';
  return node(o.name, { ...place(o), parts: [part(box(w * 0.4, h * 0.4, 0.03, 0.004), 'iron', [0, 0, 0.015]), part(box(w + 0.05, h + 0.05, 0.04, 0.01), m, [0, 0, 0.05]), part(box(w, h, 0.004, 0), 'soot', [0, 0, 0.0705])],
    kids: [node(`${o.name}.screen`, { show: o.lit !== false, noShadow: true, pictures: [{ w, h, at: [0, 0, 0.0735], px: o.px || 900, glow: o.glow ?? 1.2, draw: o.draw || workOnScreen }] })] });
}
/** A whiteboard for a wall, with a tray of pens. `draw` is what is written on it; without it there is a plan half rubbed out. */
export function whiteboard(o = {}) {
  const w = o.w || 1.4, h = o.h || 0.85, m = o.material || 'steel';
  const plan = (g, W, H) => {
    g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, W, H); g.lineWidth = W * 0.006; g.lineJoin = 'round';
    [['#2f5f9e', 0.1], ['#3d7a4b', 0.4], ['#a8342b', 0.7]].forEach(([c, x], i) => { g.strokeStyle = c; g.strokeRect(W * x, H * (0.2 + (i % 2) * 0.12), W * 0.18, H * 0.22); if (i < 2) { g.beginPath(); g.moveTo(W * (x + 0.19), H * 0.38); g.lineTo(W * (x + 0.285), H * 0.38); g.lineTo(W * (x + 0.265), H * 0.35); g.moveTo(W * (x + 0.285), H * 0.38); g.lineTo(W * (x + 0.265), H * 0.41); g.stroke(); } });
    g.strokeStyle = '#7c8790'; for (const [y, l] of [[0.68, 0.5], [0.77, 0.36]]) { g.beginPath(); for (let i = 0; i <= 24; i++) g.lineTo(W * (0.1 + (l * i) / 24), H * (y + Math.sin(i * 1.9) * 0.012)); g.stroke(); }
  };
  return framed({ ...o, w, h, edge: 0.025, px: o.px || 900, material: m, draw: o.draw || plan, kids: [node('', { parts: [part(box(w * 0.6, 0.02, 0.07, 0.005), m, [0, -h / 2 - 0.035, 0.05]),
    ...['blue', 'green', 'red'].map((c, i) => part(rod(0.009, 0.11, 10), c, [-0.18 + i * 0.16, -h / 2 - 0.016, 0.055], [0, 0, -90]))] }), ...(o.kids || [])] });
}
/** A filing cabinet. Each drawer slides out: `<name>.drawer1` is the top one. `drawers` how many; `h` follows from it. */
export function filingCabinet(o = {}) {
  const n = o.drawers || 3, w = o.w || 0.46, d = o.d || 0.58, each = 0.33, h = o.h || n * each + 0.06, step = (h - 0.06) / n, m = o.material || 'steel', t = 0.02;
  const drawer = (i) => node(`${o.name}.drawer${i + 1}`, { at: [0, h - 0.02 - (i + 0.5) * step, d], parts: [part(box(w - 0.03, step - 0.02, 0.025, 0.006), m, [0, 0, 0]), part(box(0.15, 0.02, 0.025, 0.006), 'black', [0, step * 0.08, 0.02]), part(box(0.1, 0.045, 0.006, 0.001), 'paper', [0, step * 0.27, 0.0125]),
    part(box(w - 0.07, 0.012, d - 0.08, 0), 'iron', [0, -step / 2 + 0.03, -d / 2 + 0.02]), ...[-1, 1].map((s) => part(box(0.01, step * 0.55, d - 0.08, 0), 'iron', [s * (w / 2 - 0.035), -step * 0.2, -d / 2 + 0.02])),
    ...[0, 1, 2, 3, 4].map((k) => part(box(w - 0.1, step * 0.62, 0.012, 0.002), ['yellow', 'cream', 'green', 'cream', 'blue'][k], [0, -step * 0.1, -0.08 - k * 0.085]))] });
  return node(o.name, { ...place(o), parts: [...[-1, 1].map((s) => part(box(t, h, d, 0.004), m, [s * (w / 2 - t / 2), h / 2, d / 2])), part(box(w, t, d, 0.004), m, [0, h - t / 2, d / 2]), part(box(w, 0.04, d, 0.004), m, [0, 0.02, d / 2]), part(box(w, h, 0.012, 0), m, [0, h / 2, 0.006])],
    kids: [...Array.from({ length: n }, (_, i) => drawer(i)), ...(o.kids || [])] });
}
/** A water cooler, to stand about at. `<name>.bottle` lifts off. */
export function waterCooler(o = {}) {
  const m = o.material || 'white', w = 0.32, d = 0.34, h = 0.96, water = { color: '#8ec9e6', two: '#5fa6cf', shine: 1 };
  const tap = (x, c) => [part(rod(0.013, 0.05, 10), 'steel', [x, 0.8, d - 0.07], [90, 0, 0]), part(box(0.03, 0.035, 0.03, 0.006), c, [x, 0.805, d - 0.015]), part(rod(0.009, 0.035, 10), 'steel', [x, 0.76, d - 0.018])];
  const body = [part(box(w, 0.6, d, 0.02), m, [0, 0.3, d / 2]), part(box(w, 0.28, d - 0.1, 0.012), m, [0, 0.73, (d - 0.1) / 2]), part(box(w, 0.1, d, 0.02), m, [0, h - 0.05, d / 2]),
    ...[-1, 1].map((s) => part(box(0.03, 0.3, d, 0.01), m, [s * (w / 2 - 0.015), 0.73, d / 2])), part(box(w - 0.06, 0.26, 0.004, 0), 'steel', [0, 0.73, d - 0.098]), part(box(w - 0.07, 0.012, 0.085, 0.003), 'black', [0, 0.606, d - 0.05]),
    ...tap(-0.06, 'blue'), ...tap(0.06, 'red'), part(box(0.2, 0.34, 0.006, 0.002), 'cream', [0, 0.28, d]), part(rod(0.07, 0.03, 24), m, [0, h - 0.005, d / 2])];
  return node(o.name, { ...place(o), parts: body, kids: [
    // Upside down in its seat, with the water's line a little under the top.
    node(`${o.name}.bottle`, { at: [0, h, d / 2], parts: [part(lathe([[0, 0.01], [0.04, 0.01], [0.045, 0.05], [0.125, 0.11], [0.13, 0.125], [0.13, 0.2], [0.124, 0.21], [0.13, 0.22], [0.13, 0.3], [0, 0.3]], 28), water), part(lathe([[0.129, 0.3], [0.13, 0.37], [0.115, 0.4], [0, 0.405]], 28), 'glass')] }),
    node(`${o.name}.cups`, { at: [w / 2 + 0.035, 0.62, d / 2], parts: [part(lathe([[0.03, 0], [0.036, 0], [0.036, 0.26], [0.03, 0.26]], 18), 'steel'), part(lathe([[0, -0.03], [0.022, -0.03], [0.029, 0.03], [0, 0.03]], 18), 'white')] })] });
}
/** A coffee machine for a counter. `<name>.pot` comes out, `<name>.light` is lit while it is on. `full`: how full the pot is, 0 to 1. */
export function coffeeMachine(o = {}) {
  const m = o.material || 'black', w = 0.24, d = 0.28, full = Math.min(1, Math.max(0, o.full ?? 0.6)), top = 0.02 + 0.1 * full;
  return node(o.name, { ...place(o), parts: [part(box(w, 0.04, d, 0.01), m, [0, 0.02, d / 2]), part(box(w, 0.34, 0.1, 0.012), m, [0, 0.19, 0.05]), part(box(w, 0.1, d - 0.01, 0.014), m, [0, 0.33, d / 2 - 0.005]), part(lathe([[0, 0], [0.075, 0], [0.078, 0.008], [0, 0.008]], 24), 'steel', [0, 0.04, 0.18]),
    part(rod(0.03, 0.05, 18, 0.06), m, [0, 0.235, 0.18]), part(box(w - 0.06, 0.035, 0.004, 0), 'steel', [0, 0.335, d - 0.009])],
  kids: [node(`${o.name}.pot`, { at: [0, 0.049, 0.18], parts: [...(full > 0 ? [part(lathe([[0, 0], [0.058, 0], [0.07, 0.02], [0.07, Math.max(0.021, top - 0.02)], [0.066, top], [0, top]], 24), { color: '#3a1f10', two: '#26130a', shine: 0.9 })] : []),
      part(lathe([[0.0665, top], [0.062, 0.135], [0.05, 0.15], [0.055, 0.16]], 24), 'glass'), part(lathe([[0, 0.16], [0.056, 0.16], [0.05, 0.175], [0, 0.178]], 24), m), part(ring(0.042, 0.008, 16, 8, 180), m, [0.066, 0.09, 0], [90, 0, 0])] }),
    dot(`${o.name}.light`, [w * 0.36, 0.335, d - 0.005], 0.007, o.lit !== false)] });
}
/** A printer. `<name>.page` is the page coming out (hide it, or slide it along z), `<name>.light` is lit while it is on. `draw` is what it printed. */
export function printer(o = {}) {
  const m = o.material || 'cream', w = 0.48, d = 0.4;
  return node(o.name, { ...place(o), parts: [part(box(w, 0.1, d, 0.014), m, [0, 0.05, 0]), part(box(w, 0.1, d - 0.1, 0.014), m, [0, 0.2, -0.05]), part(box(w - 0.02, 0.07, d - 0.16, 0), 'black', [0, 0.13, -0.05]), ...[-1, 1].map((s) => part(box(0.07, 0.1, d - 0.04, 0.01), m, [s * (w / 2 - 0.035), 0.12, -0.01])),
    part(box(0.26, 0.2, 0.012, 0.004), m, [0, 0.31, -0.2], [-16, 0, 0]), part(box(0.21, 0.22, 0.004, 0), 'white', [0, 0.335, -0.192], [-16, 0, 0]), part(box(0.14, 0.004, 0.05, 0), 'black', [-0.12, 0.2515, 0.06]), part(box(w - 0.1, 0.05, 0.006, 0.002), m, [0, 0.045, d / 2])],
  kids: [node(`${o.name}.page`, { at: [0, 0.112, 0.16], show: o.printing !== false, noShadow: true, parts: [part(box(0.21, 0.003, 0.24, 0), 'white')], pictures: [{ w: 0.2, h: 0.23, at: [0, 0.0022, 0], turn: [-90, 0, 0], px: 256, draw: o.draw || ((g, W, H) => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#7c8790'; for (let i = 0; i < 7; i++) g.fillRect(W * 0.14, H * (0.14 + i * 0.1), W * (i % 3 === 2 ? 0.4 : 0.7), H * 0.03); }) }] }),
    dot(`${o.name}.light`, [0.19, 0.252, 0.07], 0.008, o.lit !== false)] });
}
/** A low wall between two desks, on two feet. */
export function divider(o = {}) {
  const w = o.w || 1.5, h = o.h || 1.3, m = o.material || 'steel', c = o.cloth || 'linen', t = 0.03;
  return node(o.name, { ...place(o), parts: [part(box(w - t, h - 0.12, 0.045, 0.008), c, [0, h / 2 + 0.04, 0]), ...[-1, 1].flatMap((s) => [part(box(t, h - 0.03, 0.055, 0.006), m, [s * (w / 2 - t / 2), h / 2 + 0.015, 0]), part(box(0.05, 0.03, 0.36, 0.008), m, [s * (w / 2 - 0.04), 0.015, 0])]),
    part(box(w, t, 0.055, 0.006), m, [0, h - t / 2, 0]), part(box(w - t, 0.02, 0.05, 0.004), m, [0, 0.09, 0])], kids: o.kids || [] });
}
/** A waste paper basket. `paper`: how many balls of paper are in it. */
export function wasteBasket(o = {}) {
  const m = o.material || 'iron', n = Math.min(6, o.paper ?? 3);
  return node(o.name, { ...place(o), parts: [part(lathe([[0, 0], [0.105, 0], [0.14, 0.3], [0.147, 0.305], [0.14, 0.31], [0.13, 0.3], [0.098, 0.02], [0, 0.02]], 24), m),
    ...Array.from({ length: n }, (_, i) => part(ball(0.048, 7), 'white', [Math.sin(i * 2.1) * 0.055, 0.25 + (i % 2) * 0.035, Math.cos(i * 2.1) * 0.055], [i * 50, i * 80, 0]))] });
}
/** A pot of flowers, as many as `flowers` says (0 is only leaves), so a plant can show a number. `color`: the petals', a material or { color, two }. Up to FLOWERS_MOST. */
export const FLOWERS_MOST = 12;      // more than this are one clump, and nobody can count them
export function flowerPot(o = {}) {
  const n = Math.min(FLOWERS_MOST, Math.max(0, Math.round(o.flowers ?? 3))), petal = o.color || 'pink', parts = [part(lathe([[0, 0], [0.085, 0], [0.115, 0.15], [0.13, 0.15], [0.13, 0.18], [0.11, 0.18], [0.105, 0.155], [0, 0.155]], 24), o.material || 'clay'), part(lathe([[0, 0], [0.105, 0], [0, 0.012]], 20), 'soot', [0, 0.155, 0])];
  const leaf = slab([[0, 0], [0.025, 0.05], [0.022, 0.11], [0, 0.16], [-0.022, 0.11], [-0.025, 0.05]], 0.004);
  for (let i = 0; i < 9; i++) parts.push(part(leaf, 'leaf', [0, 0.16, 0], [62 - (i % 3) * 12, i * 137.5, 0]));
  for (let i = 0; i < n; i++) {
    // The first stands in the middle and the rest go round it, each ring wider and lower, so none is behind another from the front.
    const round = i === 0 ? 0 : i < 6 ? 1 : 2, many = round === 1 ? Math.min(5, n - 1) : n - 6, a = round ? ((round === 1 ? i - 1 : i - 6) / many) * TAU + round * 0.5 : 0, far = round * 0.1, up = 0.44 - round * 0.07;
    const x = Math.sin(a) * far, z = Math.cos(a) * far, tip = Math.atan2(far, up - 0.16) * 360 / TAU, long = Math.hypot(far, up - 0.16);
    parts.push(part(rod(0.005, long, 7), 'green', [0, 0.16, 0], [Math.cos(a) * tip, 0, -Math.sin(a) * tip]));
    for (let k = 0; k < 6; k++) { const b = (k / 6) * TAU; parts.push(part(ball(0.021, 9), petal, [x + Math.cos(b) * 0.031, up + Math.sin(b) * 0.031, z + 0.004], [0, 0, 0], [1, 1, 0.5])); }
    parts.push(part(ball(0.019, 10), 'yellow', [x, up, z + 0.01]));
  }
  return node(o.name, { ...place(o), parts });
}
