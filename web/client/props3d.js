// props3d.js — READY-MADE THINGS FOR A 3D PLACE: walls, furniture, tools, a cat (row 2.786, 2026-12-25).
//
// scene3d.js draws them; any room or game may use them. Each is a function giving a NODE (scene3d.js), standing on the floor
// at y 0 with its front toward +z, its middle at x 0 (a thing for a wall has its back at z 0). Metres.
//   chair({ name: 'my_chair', at: [1, 0, 2], turn: [0, 90, 0] })
// `name` is what a game calls it. A moving part has a name of its own, `<name>.<part>`: 'box.lid', 'clock.hour'.
// A new thing goes here when two places want it, or one place wants it twice; a one-off can live with its room.
import { part, node, box, sheet, lathe, rod, ball, ring, slab } from './scene3d.js';

const TAU = Math.PI * 2;
const place = (o) => ({ at: o.at || [0, 0, 0], turn: o.turn || [0, 0, 0], scale: o.scale || 1, show: o.show !== false });
const circle = (r, n = 24, from = 0, cx = 0, cy = 0) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(from + (i / n) * TAU), cy + r * Math.sin(from + (i / n) * TAU)]);

// ---- the place itself ---------------------------------------------------------------------------------------------------
/** Four walls, a floor and a ceiling, seen from inside. `size` [wide, high, deep]; `walls` one material, or { north, east, south, west }. */
export function roomShell({ size = [5, 2.9, 5], walls = 'plaster', floor = 'floorboards', ceiling = 'plaster', skirting = 'walnut', panel = null, beams = null } = {}) {
  const [w, h, d] = size, mat = (k) => (typeof walls === 'string' ? walls : walls[k] || 'plaster'), parts = [];
  parts.push(part(sheet(w, d), floor, [0, 0, 0], [-90, 0, 0]), part(sheet(w, d), ceiling, [0, h, 0], [90, 0, 0]));
  const sides = [['north', w, [0, 0, -d / 2], 0], ['south', w, [0, 0, d / 2], 180], ['east', d, [w / 2, 0, 0], -90], ['west', d, [-w / 2, 0, 0], 90]];
  for (const [k, long, at, turn] of sides) {
    parts.push(part(sheet(long, h), mat(k), [at[0], h / 2, at[2]], [0, turn, 0]));
    const n = [Math.sin(turn * Math.PI / 180), Math.cos(turn * Math.PI / 180)], on = (y, off) => [at[0] + n[0] * off, y, at[2] + n[1] * off];
    if (skirting) parts.push(part(box(long, 0.16, 0.04, 0.012), skirting, on(0.08, 0.02), [0, turn, 0]), part(box(long, 0.09, 0.07, 0.02), skirting, on(h - 0.045, 0.035), [0, turn, 0]));
    if (panel) parts.push(part(box(long, 0.92, 0.03, 0.005), panel, on(0.46, 0.012), [0, turn, 0]), part(box(long, 0.05, 0.06, 0.015), skirting || panel, on(0.94, 0.03), [0, turn, 0]));
  }
  if (beams) for (let x = -w / 2 + 0.6; x < w / 2; x += 1.25) parts.push(part(box(0.18, 0.2, d, 0.02), beams, [x, h - 0.1, 0]));
  return node('room', { parts, noRect: true });
}
// The shapes are Smudge's (Claude Design's window and door, 2026-12-26), made in 3D (row 2.837).
export const DOOR_SHAPES = Object.freeze(['panel', 'arch', 'glass', 'round']);
/** Each window shape: how big it is made, and its panes across and up. */
export const WINDOW_SHAPES = Object.freeze({ square: { w: 1.2, h: 1.3, panes: [2, 2] }, arch: { w: 1.2, h: 1.5, panes: [2, 2] }, round: { w: 1.2, h: 1.2, panes: [2, 2] }, tall: { w: 0.7, h: 1.6, panes: [2, 3] } });
/** An outline with a round top, from its right foot over to its left one, `h` high; `out` bigger all round but at the foot, which is at `foot`. */
const roundTop = (w, h, out = 0, foot = 0, n = 20) => [[w / 2 + out, foot], ...circle(w / 2 + out, n * 2, 0, 0, h - w / 2).slice(0, n + 1), [-w / 2 - out, foot]];
const slid = (outline, x, y = 0) => outline.map(([a, b]) => [a + x, b + y]);
/** A door that is not the paneled one: its leaf from the hinge, its frame, and the light behind it, as parts. */
function shapedDoor(shape, w, h, m, f, inner, beyond) {
  const mid = w / 2, square = shape === 'glass', rect = (rw, rh) => [[rw / 2, 0], [rw / 2, rh], [-rw / 2, rh], [-rw / 2, 0]], body = square ? rect(w, h) : roundTop(w, h), leaf = [];
  const add = (outline, deep, mat, z, y = 0, holes = []) => leaf.push(part(slab(slid(outline, mid, y), deep, holes), mat, [0, 0, z]));
  const raised = (outline, small, y) => { add(outline, 0.03, m, 0.03, y); add(small, 0.03, inner, 0.034, y + 0.05); };
  if (square) {                                            // glass in the top half, with a bar each way
    const gw = w * 0.72, gh = h * 0.36, y = h * 0.57;
    add(body, 0.06, m, 0, 0, [slid(rect(gw, gh), mid, y)]);
    leaf.push(part(box(gw, gh, 0.012, 0), 'glass', [mid, y + gh / 2, 0]), part(box(0.035, gh, 0.05, 0.006), m, [mid, y + gh / 2, 0]), part(box(gw, 0.035, 0.05, 0.006), m, [mid, y + gh / 2, 0]));
    raised(rect(gw, h * 0.36), rect(gw - 0.1, h * 0.36 - 0.1), h * 0.12);
  } else if (shape === 'arch') {
    add(body, 0.06, m, 0);
    raised(rect(w * 0.72, h * 0.3), rect(w * 0.72 - 0.1, h * 0.3 - 0.1), h * 0.09);
    raised(roundTop(w * 0.72, h * 0.47), roundTop(w * 0.72 - 0.1, h * 0.47 - 0.1), h * 0.45);
  } else {                                                 // planks, a small round window, and the knob in the middle, as on a door in a hill
    const r = w * 0.14, y = h - w / 2, pane = circle(r, 28, 0, mid, y);
    add(body, 0.06, m, 0, 0, [pane]);
    for (const x of [0.25, 0.5, 0.75]) {
      const top = y + Math.sqrt(0.25 - (x - 0.5) ** 2) * w;
      for (const [a, b] of x === 0.5 ? [[0, y - r], [y + r, top]] : [[0, top]]) leaf.push(part(box(0.012, b - a - 0.02, 0.004, 0), 'soot', [w * x, (a + b) / 2, 0.031]));
    }
    leaf.push(part(slab(pane, 0.012), 'glass', [0, 0, 0]), part(ring(r, 0.016, 32, 8), 'brass', [mid, y, 0.03], [90, 0, 0]));
  }
  const [kx, ky] = shape === 'round' ? [mid, h * 0.4] : [w - 0.05, 1.02];
  leaf.push(part(ball(0.032, 18), 'brass', [kx, ky, 0.09]), part(rod(0.012, 0.07), 'brass', [kx, ky, 0.02], [90, 0, 0]));
  if (shape !== 'round') leaf.push(part(box(0.055, 0.2, 0.012, 0.004), 'brass', [kx, ky - 0.02, 0.034]));
  for (const y of [0.35, square ? h - 0.3 : h - w / 2 - 0.05]) leaf.push(part(box(0.16, 0.05, 0.01, 0.003), 'iron', [0.08, y, 0.036]));
  const over = square ? rect(w + 0.24, h + 0.12) : roundTop(w, h, 0.12);
  return { leaf, frame: [part(slab([...over, ...[...body].reverse()], 0.16), f, [0, 0, 0.06])], light: part(slab(body, 0.002), beyond, [0, 0, 0.011]) };
}
/**
 * A door in its frame. `<name>.leaf` swings on its left edge, `<name>.beyond` is the light behind it. `shape`: DOOR_SHAPES; the round one is
 * lower than the rest. `panels`: what its panels are made of, when that is not what its frame is.
 */
export function door(o = {}) {
  const w = o.w || 0.95, h = o.h || 2.1, m = o.material || 'oak', f = o.frame || 'walnut', inner = o.panels || f, leaf = [];
  if (o.shape && o.shape !== 'panel' && DOOR_SHAPES.includes(o.shape)) {
    const d = shapedDoor(o.shape, w, o.shape === 'round' ? h * 0.78 : h, m, f, inner, o.beyond || 'lamplight');
    return node(o.name, { ...place(o), parts: d.frame, kids: [node(`${o.name}.beyond`, { show: false, parts: [d.light] }), node(`${o.name}.leaf`, { at: [-w / 2, 0, 0.05], parts: d.leaf })] });
  }
  leaf.push(part(box(w, h, 0.06, 0.006), m, [w / 2, h / 2, 0]));
  for (const [y, tall] of [[0.52, 0.72], [1.48, 0.86]]) for (const x of [0.27, 0.73]) {
    leaf.push(part(box(w * 0.34, tall, 0.03, 0.014), m, [w * x, y, 0.03]), part(box(w * 0.26, tall - 0.1, 0.03, 0.014), inner, [w * x, y, 0.034]));
  }
  // `handle`: the parts of one that is missing to begin with. Then there is a square hole, and `<name>.handle` puts it on.
  if (o.handle) leaf.push(part(box(0.022, 0.022, 0.004, 0), 'black', [w - 0.05, 1.02, 0.0395]));
  else leaf.push(part(ball(0.032, 18), 'brass', [w - 0.05, 1.02, 0.09]), part(rod(0.012, 0.07), 'brass', [w - 0.05, 1.02, 0.02], [90, 0, 0]));
  leaf.push(part(box(0.055, 0.2, 0.012, 0.004), 'brass', [w - 0.05, 1.0, 0.034]));
  for (const y of [0.35, 1.75]) leaf.push(part(box(0.16, 0.05, 0.01, 0.003), 'iron', [0.08, y, 0.036]));
  const parts = [part(box(0.12, h + 0.12, 0.16, 0.015), f, [-w / 2 - 0.06, (h + 0.12) / 2, 0.06]), part(box(0.12, h + 0.12, 0.16, 0.015), f, [w / 2 + 0.06, (h + 0.12) / 2, 0.06]),
    part(box(w + 0.3, 0.14, 0.18, 0.02), f, [0, h + 0.07, 0.07])];
  return node(o.name, { ...place(o), parts, kids: [
    node(`${o.name}.beyond`, { show: false, parts: [part(sheet(w, h), o.beyond || 'lamplight', [0, h / 2, 0.012])] }),
    node(`${o.name}.leaf`, { at: [-w / 2, 0, 0.05], parts: leaf, kids: o.handle ? [node(`${o.name}.handle`, { show: false, at: [w - 0.05, 1.02, 0.04], turn: [0, 0, 180], parts: o.handle })] : [] }),
  ] });
}
/** A window. `draw(ctx, w, h)` paints what is outside. Curtains when `curtains` names a cloth. `shape`: one of WINDOW_SHAPES. */
export function windowed(o = {}) {
  const shape = Object.hasOwn(WINDOW_SHAPES, o.shape || '') ? o.shape : 'square', as = WINDOW_SHAPES[shape], [across, up] = as.panes;
  const w = o.w || as.w, h = o.h || as.h, f = o.frame || 'cream', drop = o.drop ?? 0.3, parts = [];      // drop: how far the curtains hang below it
  const curve = { arch: (out) => slid(roundTop(w, h, out, -out), 0, -h / 2), round: (out) => circle(w / 2 + out, 40) }[shape];
  // A bar reaches to the frame, which on a curve is nearer: how high and how low at `x`, and how wide at `y`.
  const half = (v) => Math.sqrt(Math.max(0, (w / 2) ** 2 - v * v)), spring = h / 2 - w / 2;
  const top = (x) => (curve ? (shape === 'arch' ? spring : 0) + half(x) : h / 2), low = (x) => (shape === 'round' ? -half(x) : -h / 2);
  const wide = (y) => 2 * half(shape === 'round' ? y : shape === 'arch' ? Math.max(0, y - spring) : 0);
  if (curve) parts.push(part(slab(curve(0.04), 0.08, [curve(-0.04)]), f, [0, 0, 0.04]));
  const bars = (n) => Array.from({ length: curve ? n - 1 : n + 1 }, (_, i) => (curve ? i + 1 : i)).map((i) => [i / n - 0.5, !curve && (i === 0 || i === n)]);      // the outside ones are the frame of a square one
  for (const [k, edge] of bars(across)) parts.push(part(box(edge ? 0.08 : 0.035, top(k * w) - low(k * w), 0.08, 0.01), f, [k * w, (top(k * w) + low(k * w)) / 2, 0.04]));
  for (const [k, edge] of bars(up)) parts.push(part(box(wide(k * h) + (curve ? 0 : 0.08), edge ? 0.08 : 0.035, 0.08, 0.01), f, [0, k * h, 0.04]));
  if (shape !== 'round') parts.push(part(box(w + (o.curtains ? 0.12 : 0.3), 0.05, 0.2, 0.012), f, [0, -h / 2 - 0.05, 0.1]));
  if (o.curtains) {
    parts.push(part(rod(0.015, w + 0.94), 'brass', [-(w + 0.94) / 2, h / 2 + 0.14, 0.08], [0, 0, -90]));
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) parts.push(part(rod(0.05, h + 0.15 + drop, 10, 0.035), o.curtains, [s * (w / 2 + 0.12 + i * 0.068), -h / 2 - drop, 0.07 + (i % 2) * 0.02]));
  }
  // What is outside is painted inside the frame's curve only: a dot that is not painted is not there.
  const seen = o.draw || (() => {}), view = !curve ? seen : (g, W, H) => {
    g.save(); g.beginPath(); for (const [x, y] of curve(0)) g.lineTo((x / w + 0.5) * W, (0.5 - y / h) * H); g.closePath(); g.clip(); seen(g, W, H); g.restore();
  };
  return node(o.name, { ...place(o), parts, pictures: [{ w, h, at: [0, 0, 0.012], draw: view, glow: o.glow ?? 1.6, px: 512 }] });
}
/** A rug, flat on the floor, drawn: rings of colour with a border. */
export function rug(o = {}) {
  const w = o.w || 2.2, d = o.d || 1.5, [a, b, c] = o.colors || ['#7c2b2b', '#d8b26a', '#2f4058'];
  return node(o.name, { ...place(o), noShadow: true, pictures: [{ w, h: d, at: [0, 0.008, 0], turn: [-90, 0, 0], px: 768, draw: o.draw || ((g, W, H) => {
    g.fillStyle = a; g.fillRect(0, 0, W, H);
    const m = H * 0.06;
    g.strokeStyle = b; g.lineWidth = m * 0.5; g.strokeRect(m, m, W - 2 * m, H - 2 * m);
    g.strokeStyle = c; g.lineWidth = m; g.strokeRect(m * 2.2, m * 2.2, W - 4.4 * m, H - 4.4 * m);
    for (let i = 0; i < 3; i++) for (const [q, k] of [[b, 1], [c, 0.72], [a, 0.45], [b, 0.2]]) {
      g.fillStyle = q; g.beginPath();
      const x = W * (0.25 + i * 0.25), y = H / 2, r = H * 0.23 * k;
      for (let t = 0; t < 8; t++) g.lineTo(x + Math.cos((t / 8) * TAU) * r * (t % 2 ? 0.8 : 1.15), y + Math.sin((t / 8) * TAU) * r * (t % 2 ? 0.8 : 1.15));
      g.fill();
    }
    g.globalAlpha = 0.12; g.strokeStyle = '#000'; g.lineWidth = 1;
    for (let y = 0; y < H; y += 3) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.globalAlpha = 1;
  }) }] });
}

// ---- furniture ------------------------------------------------------------------------------------------------------------
/** A plain strong table. `<name>` stands on four legs; `drawer` adds one, `<name>.drawer`. */
export function table(o = {}) {
  const w = o.w || 1.5, h = o.h || 0.8, d = o.d || 0.7, m = o.material || 'oak', leg = o.leg || 'walnut', parts = [part(box(w, 0.06, d, 0.012), m, [0, h - 0.03, 0])];
  for (const x of [-1, 1]) for (const z of [-1, 1]) parts.push(part(lathe([[0, 0], [0.035, 0], [0.03, 0.08], [0.045, 0.14], [0.03, 0.2], [0.036, h - 0.24], [0.05, h - 0.2], [0.05, h - 0.06], [0, h - 0.06]], 14), leg, [x * (w / 2 - 0.08), 0, z * (d / 2 - 0.08)]));
  for (const z of [-1, 1]) parts.push(part(box(w - 0.14, 0.12, 0.03, 0.006), leg, [0, h - 0.12, z * (d / 2 - 0.08)]));
  for (const x of [-1, 1]) parts.push(part(box(0.03, 0.12, d - 0.14, 0.006), leg, [x * (w / 2 - 0.08), h - 0.12, 0]));
  const kids = !o.drawer ? [] : [node(`${o.name}.drawer`, { at: [o.drawerAt || 0, h - 0.12, d / 2 - 0.06], parts: [
    part(box(0.42, 0.1, 0.03, 0.006), m, [0, 0, 0]), part(ball(0.016, 12), 'brass', [0, 0, 0.03]), part(box(0.38, 0.01, 0.3, 0), leg, [0, -0.04, -0.16]),
    part(box(0.01, 0.08, 0.3, 0), leg, [-0.19, 0, -0.16]), part(box(0.01, 0.08, 0.3, 0), leg, [0.19, 0, -0.16])] })];
  return node(o.name, { ...place(o), parts, kids: [...kids, ...(o.kids || [])] });
}
/** An armchair with a high back. */
export function armchair(o = {}) {
  const c = o.cloth || 'redcloth', parts = [
    part(box(0.78, 0.2, 0.74, 0.05), c, [0, 0.33, 0]), part(box(0.6, 0.14, 0.62, 0.06), c, [0, 0.48, 0.05]),
    part(box(0.74, 0.8, 0.18, 0.07), c, [0, 0.82, -0.31], [-8, 0, 0]), part(ball(0.12, 18), c, [-0.32, 1.12, -0.3]), part(ball(0.12, 18), c, [0.32, 1.12, -0.3])];
  for (const x of [-1, 1]) {
    parts.push(part(box(0.15, 0.32, 0.7, 0.06), c, [x * 0.37, 0.5, 0.02]), part(rod(0.09, 0.7, 16), c, [x * 0.38, 0.66, -0.31], [90, 0, 0]));
    for (const z of [-0.28, 0.3]) parts.push(part(rod(0.022, 0.24, 12, 0.032), 'walnut', [x * 0.31, 0, z]));
  }
  return node(o.name, { ...place(o), parts });
}
/** A sofa for two or three. `w` metres wide. */
export function sofa(o = {}) {
  const w = o.w || 1.8, c = o.cloth || 'bluecloth', seats = Math.max(2, Math.round((w - 0.3) / 0.7)), each = (w - 0.34) / seats;
  const parts = [part(box(w, 0.22, 0.82, 0.05), c, [0, 0.29, 0]), part(box(w - 0.1, 0.56, 0.2, 0.07), c, [0, 0.6, -0.32], [-8, 0, 0])];
  for (let i = 0; i < seats; i++) {
    const x = (i - (seats - 1) / 2) * each;
    parts.push(part(box(each - 0.02, 0.15, 0.6, 0.05), c, [x, 0.46, 0.08]), part(box(each - 0.04, 0.38, 0.14, 0.06), c, [x, 0.7, -0.19], [-10, 0, 0]));
  }
  for (const x of [-1, 1]) {
    parts.push(part(box(0.17, 0.4, 0.82, 0.06), c, [x * (w / 2 - 0.085), 0.46, 0]));
    for (const z of [-0.33, 0.33]) parts.push(part(rod(0.022, 0.19, 12, 0.03), 'walnut', [x * (w / 2 - 0.1), 0, z]));
  }
  return node(o.name, { ...place(o), parts });
}
/** A fridge, the freezer on top. `<name>.door` and `<name>.freezer` swing on their left edges. */
export function fridge(o = {}) {
  const w = o.w || 0.7, h = o.h || 1.7, d = o.d || 0.65, m = o.material || 'white', split = h * 0.7, t = 0.05;
  const leaf = (name, y, tall) => node(`${o.name}.${name}`, { at: [-w / 2, y, d - t], parts: [part(box(w - 0.01, tall - 0.012, t, 0.015), m, [w / 2, tall / 2, t / 2]),
    part(rod(0.011, Math.min(0.42, tall * 0.6), 12), 'steel', [w - 0.07, tall * 0.2, t + 0.03])] });
  return node(o.name, { ...place(o), parts: [part(box(w, h - 0.05, d - t - 0.005, 0.015), m, [0, h / 2 + 0.025, (d - t) / 2]), part(box(w - 0.04, 0.06, d - 0.12, 0.004), 'black', [0, 0.03, d / 2 - 0.04])],
    kids: [leaf('door', 0.06, split - 0.06), leaf('freezer', split, h - split)] });
}
/** A kitchen sink in its cupboard, with a tap. */
export function sink(o = {}) {
  const w = o.w || 1, h = o.h || 0.9, d = o.d || 0.6, m = o.material || 'pine', top = o.top || 'marble', bw = w * 0.5, bd = d * 0.56, side = (w - bw) / 2, edge = (d - bd) / 2, t = 0.04;
  const parts = [part(box(w, h - t - 0.2, d - 0.06, 0.008), m, [0, (h - t - 0.2) / 2, d / 2 - 0.03]), part(box(w, 0.2, 0.03, 0.004), m, [0, h - t - 0.1, d - 0.075]),
    part(box(0.03, 0.2, d - 0.06, 0.004), m, [-w / 2 + 0.015, h - t - 0.1, d / 2 - 0.03]), part(box(0.03, 0.2, d - 0.06, 0.004), m, [w / 2 - 0.015, h - t - 0.1, d / 2 - 0.03])];
  // The top is four pieces round a hole, and the bowl hangs in it.
  for (const x of [-1, 1]) parts.push(part(box(side, t, d, 0.006), top, [x * (bw + side) / 2, h - t / 2, d / 2]));
  for (const z of [0, 1]) parts.push(part(box(bw, t, edge, 0.004), top, [0, h - t / 2, z ? d - edge / 2 : edge / 2]));
  parts.push(part(box(bw, 0.012, bd, 0), 'steel', [0, h - 0.18, d / 2]));
  for (const x of [-1, 1]) parts.push(part(box(0.012, 0.17, bd, 0), 'steel', [x * bw / 2, h - 0.1, d / 2]));
  for (const z of [-1, 1]) parts.push(part(box(bw, 0.17, 0.012, 0), 'steel', [0, h - 0.1, d / 2 + z * bd / 2]));
  for (const x of [-1, 1]) parts.push(part(box(w / 2 - 0.05, h - 0.36, 0.02, 0.006), m, [x * w / 4, (h - 0.24) / 2, d - 0.052]), part(ball(0.016, 12), 'steel', [x * 0.06, h - 0.38, d - 0.032]),
    part(ball(0.022, 12), 'steel', [x * 0.12, h + 0.025, edge / 2]));
  parts.push(part(rod(0.014, 0.24, 12), 'steel', [0, h, edge / 2]), part(rod(0.012, 0.17, 12), 'steel', [0, h + 0.235, edge / 2 - 0.008], [90, 0, 0]), part(rod(0.012, 0.05, 12), 'steel', [0, h + 0.19, edge / 2 + 0.155]));
  return node(o.name, { ...place(o), parts });
}
/** A lamp that stands on the floor. `<name>.light` is the part that glows: hide it and the lamp is off. */
export function floorLamp(o = {}) {
  const m = o.material || 'brass', h = o.h || 1.55;
  return node(o.name, { ...place(o), parts: [part(lathe([[0, 0], [0.15, 0], [0.15, 0.015], [0.03, 0.035], [0, 0.036]], 28), m), part(rod(0.012, h - 0.2, 12), m, [0, 0.03, 0]),
    part(lathe([[0.2, h - 0.27], [0.12, h], [0.115, h], [0.195, h - 0.27]], 32), o.cloth || 'linen')],
  kids: [node(`${o.name}.light`, { show: o.lit !== false, noShadow: true, parts: [part(ball(0.045, 16), 'lamplight', [0, h - 0.14, 0])] })] });
}
export function stool(o = {}) {
  const parts = [part(lathe([[0, 0.5], [0.16, 0.5], [0.18, 0.52], [0.17, 0.55], [0, 0.56]], 24), o.material || 'oak')];
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; parts.push(part(rod(0.02, 0.52, 10, 0.026), 'walnut', [Math.sin(a) * 0.18, 0, Math.cos(a) * 0.18], [-Math.cos(a) * 8, 0, Math.sin(a) * 8])); }
  return node(o.name, { ...place(o), parts });
}
/**
 * A bookcase. `rows` shelves; `<name>.books` are the plain books; `gap: { row, from, to }` (metres from the left) leaves room
 * on a shelf for things of the room's own. Deterministic: the same `seed` is the same books.
 */
export function bookcase(o = {}) {
  const w = o.w || 1.2, h = o.h || 2, d = o.d || 0.3, rows = o.rows || 5, m = o.material || 'walnut', t = 0.03, step = (h - 0.12) / rows;
  const parts = [part(box(t, h, d, 0.006), m, [-w / 2 + t / 2, h / 2, d / 2]), part(box(t, h, d, 0.006), m, [w / 2 - t / 2, h / 2, d / 2]), part(box(w, h, 0.015, 0), m, [0, h / 2, 0.008]),
    part(box(w + 0.08, 0.06, d + 0.05, 0.015), m, [0, h, d / 2 + 0.01])];
  const books = [];
  let s = o.seed || 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const inks = o.inks || ['leather', 'greencloth', 'bluecloth', 'redcloth', 'linen', 'walnut'];
  for (let r = 0; r < rows; r++) {
    const y = 0.08 + r * step;
    parts.push(part(box(w - 0.02, t, d - 0.01, 0.005), m, [0, y - t / 2, d / 2]));
    let x = -w / 2 + 0.045;
    while (x < w / 2 - 0.09) {
      const fromLeft = x + w / 2, g = (o.gaps || (o.gap ? [o.gap] : [])).find((q) => q.row === r && fromLeft + 0.045 > q.from && fromLeft < q.to);
      if (g) { x = g.to - w / 2 + 0.01; continue; }
      if (rnd() < 0.07) { x += 0.05 + rnd() * 0.08; continue; }
      const bw = 0.022 + rnd() * 0.03, bh = Math.min(step - 0.06, 0.17 + rnd() * 0.12), bd = 0.15 + rnd() * 0.06;
      const lean = rnd() < 0.08 ? 7 : 0;
      books.push(part(box(bw, bh, bd, 0.004), inks[Math.floor(rnd() * inks.length)], [x + bw / 2 + (lean ? 0.015 : 0), y + bh / 2, 0.02 + bd / 2], [0, 0, lean]));
      if (rnd() < 0.5) books.push(part(box(bw + 0.001, 0.008, bd + 0.001, 0), 'brass', [x + bw / 2, y + bh * 0.8, 0.021 + bd / 2]));
      x += bw + 0.003 + (lean ? 0.03 : 0);
    }
  }
  return node(o.name, { ...place(o), parts, kids: [node(`${o.name}.books`, { parts: books }), ...(o.kids || [])] });
}
/** A cupboard whose two doors open: `<name>.left`, `<name>.right`. */
export function cupboard(o = {}) {
  const w = o.w || 0.8, h = o.h || 0.9, d = o.d || 0.4, m = o.material || 'walnut', f = o.front || 'oak', t = 0.03;
  const leaf = (s) => node(`${o.name}.${s < 0 ? 'left' : 'right'}`, { at: [s * (w / 2 - 0.01), 0, d], parts: [
    part(box(w / 2 - 0.014, h - 0.1, 0.025, 0.005), f, [-s * (w / 4 - 0.005), h / 2 + 0.01, 0.012]), part(box(w / 2 - 0.13, h - 0.24, 0.02, 0.008), m, [-s * (w / 4 - 0.005), h / 2 + 0.01, 0.02]),
    part(ball(0.016, 12), 'brass', [-s * (w / 2 - 0.05), h / 2, 0.045])] });
  return node(o.name, { ...place(o), parts: [part(box(t, h, d, 0.005), m, [-w / 2 + t / 2, h / 2, d / 2]), part(box(t, h, d, 0.005), m, [w / 2 - t / 2, h / 2, d / 2]),
    part(box(w + 0.06, 0.045, d + 0.05, 0.012), m, [0, h, d / 2 + 0.01]), part(box(w, 0.06, d, 0.008), m, [0, 0.03, d / 2]), part(box(w, h, 0.012, 0), m, [0, h / 2, 0.006]),
    part(box(w - 0.04, 0.02, d - 0.03, 0.003), m, [0, h * 0.5, d / 2])], kids: [leaf(-1), leaf(1), ...(o.kids || [])] });
}
/** A box with a lid that lifts: `<name>.lid`. A chest when it is big, a tin when it is small. */
export function chest(o = {}) {
  const w = o.w || 0.5, h = o.h || 0.26, d = o.d || 0.3, m = o.material || 'oak', b = o.band || 'brass', t = Math.min(0.02, d * 0.08), parts = [];
  parts.push(part(box(w, h, t, 0.004), m, [0, h / 2, d / 2 - t / 2]), part(box(w, h, t, 0.004), m, [0, h / 2, -d / 2 + t / 2]), part(box(t, h, d, 0.004), m, [-w / 2 + t / 2, h / 2, 0]),
    part(box(t, h, d, 0.004), m, [w / 2 - t / 2, h / 2, 0]), part(box(w - 2 * t, t, d - 2 * t, 0), o.lining || 'redcloth', [0, t, 0]));
  for (const x of [-0.36, 0.36]) for (const s of [-1, 1]) parts.push(part(box(w * 0.05, h + 0.004, 0.008, 0.002), b, [x * w, h / 2, s * d / 2]));   // on the outside only: it is seen open
  const lid = o.round
    ? [part(slab([...Array.from({ length: 13 }, (_, i) => [Math.cos((i / 12) * Math.PI) * d / 2, Math.sin((i / 12) * Math.PI) * d * 0.32])], w), m, [0, 0, d / 2], [0, 90, 0]),
      ...[-0.36, 0.36].map((x) => part(slab([...Array.from({ length: 13 }, (_, i) => [Math.cos((i / 12) * Math.PI) * (d / 2 + 0.005), Math.sin((i / 12) * Math.PI) * (d * 0.32 + 0.005)])], w * 0.05), b, [x * w, 0.002, d / 2], [0, 90, 0]))]
    : [part(box(w + 0.012, h * 0.16, d + 0.012, 0.006), m, [0, h * 0.08, d / 2]), ...[-0.36, 0.36].map((x) => part(box(w * 0.05, h * 0.16 + 0.006, d + 0.02, 0.002), b, [x * w, h * 0.08, d / 2]))];
  return node(o.name, { ...place(o), parts, kids: [node(`${o.name}.lid`, { at: [0, h, -d / 2], parts: lid, kids: o.onLid || [] }), ...(o.kids || [])] });
}
/** A fireplace. `<name>.fire` is the burning part (hide it for a cold one). */
export function fireplace(o = {}) {
  const m = o.material || 'stone', s = 'walnut', parts = [
    part(box(0.32, 1.12, 0.42, 0.015), m, [-0.62, 0.56, 0.21]), part(box(0.32, 1.12, 0.42, 0.015), m, [0.62, 0.56, 0.21]), part(box(1.56, 0.26, 0.42, 0.015), m, [0, 1.13, 0.21]),
    part(box(1.76, 0.07, 0.52, 0.02), s, [0, 1.29, 0.26]), part(box(1.7, 0.06, 0.8, 0.015), m, [0, 0.03, 0.4]), part(box(0.94, 1.02, 0.02, 0), 'soot', [0, 0.52, 0.02]),
    part(box(0.02, 1.02, 0.4, 0), 'soot', [-0.455, 0.52, 0.2]), part(box(0.02, 1.02, 0.4, 0), 'soot', [0.455, 0.52, 0.2])];
  for (const [x, z, a] of [[-0.02, 0.18, 4], [0.04, 0.3, -6], [0, 0.24, 24]]) parts.push(part(rod(0.045, 0.56, 12), 'walnut', [x - 0.28, 0.12 + (a > 9 ? 0.08 : 0), z], [0, a, -90]));
  for (const x of [-0.26, 0.26]) parts.push(part(box(0.025, 0.2, 0.36, 0.004), 'iron', [x, 0.1, 0.24]));
  const fire = [part(ball(0.2, 16, 0.35), 'ember', [0, 0.14, 0.24])], glow = [];
  for (const [x, h, z] of [[-0.14, 0.3, 0.24], [0, 0.44, 0.22], [0.13, 0.34, 0.26], [-0.06, 0.26, 0.32], [0.07, 0.24, 0.32]]) glow.push(part(flame(0.075, h), 'flame', [x, 0.16, z]));
  return node(o.name, { ...place(o), parts, kids: [node(`${o.name}.fire`, { show: o.lit !== false, parts: fire, kids: [node('', { blend: true, parts: glow })] })] });
}
/** The shape of a flame. */
export const flame = (r, h) => lathe([[0, 0], [r * 0.7, h * 0.08], [r, h * 0.24], [r * 0.72, h * 0.5], [r * 0.3, h * 0.78], [0, h]], 14);

// ---- clocks -----------------------------------------------------------------------------------------------------------------
/** A clock's face. `roman` for capital letters; `ring` a colour for the numbers. */
export const clockFace = ({ paper = '#efe3c4', ink = '#2a2018', roman = true, picture = null } = {}) => (g, W) => {
  const c = W / 2, r = W * 0.49, N = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  g.fillStyle = paper; g.beginPath(); g.arc(c, c, r, 0, TAU); g.fill();
  g.strokeStyle = ink; g.lineWidth = W * 0.008;
  for (const q of [0.97, 0.88]) { g.beginPath(); g.arc(c, c, r * q, 0, TAU); g.stroke(); }
  for (let i = 0; i < 60; i++) { const a = (i / 60) * TAU; g.lineWidth = W * (i % 5 ? 0.004 : 0.012); g.beginPath(); g.moveTo(c + Math.sin(a) * r * 0.88, c - Math.cos(a) * r * 0.88); g.lineTo(c + Math.sin(a) * r * 0.97, c - Math.cos(a) * r * 0.97); g.stroke(); }
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `700 ${W * (roman ? 0.085 : 0.11)}px Georgia, serif`;
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; g.fillText(roman ? N[i] : String(i || 12), c + Math.sin(a) * r * 0.72, c - Math.cos(a) * r * 0.72); }
  picture?.(g, W);
};
const hand = (long, wide) => slab([[-wide, -long * 0.18], [wide, -long * 0.18], [wide * 0.8, long * 0.55], [wide * 1.8, long * 0.68], [0, long], [-wide * 1.8, long * 0.68], [-wide * 0.8, long * 0.55]], 0.004);
/** The turn of each hand, in degrees, at a time: { hour, minute } for clockHands' nodes. PURE. */
export const handTurns = (hour, minute) => ({ hour: [0, 0, -((hour % 12) + minute / 60) * 30], minute: [0, 0, -minute * 6] });
/** Two hands about z, `<name>.hour` and `<name>.minute`. */
export const clockHands = (name, r, z = 0.01, material = 'black', [h, m] = [0, 0]) => [
  node(`${name}.hour`, { at: [0, 0, z], turn: handTurns(h, m).hour, noShadow: true, parts: [part(hand(r * 0.52, r * 0.035), material)] }),
  node(`${name}.minute`, { at: [0, 0, z + 0.006], turn: handTurns(h, m).minute, noShadow: true, parts: [part(hand(r * 0.78, r * 0.024), material), part(rod(r * 0.05, 0.01), 'brass', [0, 0, 0], [90, 0, 0])] }),
];
/** A push button for a wall. `<name>.cap` is what is pressed: move it 0.02 toward the wall and it is in. */
export function pushButton(o = {}) {
  const r = o.r || 0.09, flat = [90, 0, 0];
  return node(o.name, { ...place(o), parts: [part(lathe([[0, 0], [r * 1.35, 0], [r * 1.4, 0.008], [r * 1.3, 0.02], [0, 0.02]], 32), o.plate || 'steel', [0, 0, 0], flat)],
    kids: [node(`${o.name}.cap`, { at: [0, 0, 0.02], parts: [part(lathe([[0, 0], [r, 0], [r, 0.024], [r * 0.86, 0.038], [r * 0.5, 0.044], [0, 0.046]], 32), o.material || 'red', [0, 0, 0], flat)] })] });
}
/** A small clock for a wall. `time` [hour, minute]; `picture(g, w)` is painted on its face. */
export function wallClock(o = {}) {
  const r = o.r || 0.15, m = o.material || 'walnut';
  return node(o.name, { ...place(o), parts: [part(lathe([[0, 0], [r * 1.22, 0], [r * 1.28, 0.015], [r * 1.2, 0.05], [r * 1.02, 0.055], [r * 1.0, 0.03], [0, 0.03]], 36), m, [0, 0, 0], [90, 0, 0]),
    part(ball(r * 0.16, 14), 'brass', [0, r * 1.3, 0.025])],
  pictures: [{ w: r * 2, h: r * 2, at: [0, 0, 0.034], px: 320, draw: clockFace({ picture: o.picture, roman: o.roman !== false }) }], kids: clockHands(o.name, r, 0.042, 'black', o.time || [10, 10]) });
}
/** A cog. `teeth` round a wheel with spokes, its axle along z. */
export function cog(r, deep = 0.02, teeth = 16, spokes = 5) {
  const out = [];
  for (let i = 0; i < teeth; i++) for (const [q, k] of [[0.0, 0.86], [0.22, 0.86], [0.32, 1], [0.68, 1], [0.78, 0.86]]) { const a = ((i + q) / teeth) * TAU; out.push([Math.cos(a) * r * k, Math.sin(a) * r * k]); }
  const holes = [circle(r * 0.1, 12)];
  for (let i = 0; i < spokes; i++) {
    const a0 = ((i + 0.14) / spokes) * TAU, a1 = ((i + 0.86) / spokes) * TAU, h = [];
    for (let k = 0; k <= 5; k++) { const a = a0 + ((a1 - a0) * k) / 5; h.push([Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68]); }
    for (let k = 5; k >= 0; k--) { const a = a0 + 0.12 + ((a1 - a0 - 0.24) * k) / 5; h.push([Math.cos(a) * r * 0.26, Math.sin(a) * r * 0.26]); }
    holes.push(h);
  }
  return slab(out, deep, holes);
}
/**
 * A tall clock. Its door swings (`<name>.door`); inside are wheels on pins (`<name>.wheel1`, `.wheel2`, `.wheel3`), a pendulum
 * (`<name>.pendulum`) and a weight (`<name>.weight`). Its hands are `<name>.hour` and `<name>.minute`.
 */
export function tallClock(o = {}) {
  const n = o.name, m = o.material || 'walnut', t = 0.025, parts = [
    part(box(0.62, 0.42, 0.36, 0.015), m, [0, 0.21, 0.18]), part(box(0.68, 0.07, 0.4, 0.015), m, [0, 0.035, 0.2]), part(box(0.44, 0.24, 0.02, 0.01), 'oak', [0, 0.22, 0.362]), part(box(0.56, 0.05, 0.34, 0.015), m, [0, 0.44, 0.18]),
    part(box(t, 1.06, 0.28, 0.006), m, [-0.22, 0.98, 0.15]), part(box(t, 1.06, 0.28, 0.006), m, [0.22, 0.98, 0.15]), part(box(0.44, 1.06, 0.02, 0), 'soot', [0, 0.98, 0.02]),
    part(box(0.6, 0.6, 0.02, 0), m, [0, 1.8, 0.02]), part(box(0.05, 0.6, 0.32, 0.012), m, [-0.275, 1.8, 0.17]), part(box(0.05, 0.6, 0.32, 0.012), m, [0.275, 1.8, 0.17]), part(box(0.66, 0.05, 0.38, 0.015), m, [0, 1.52, 0.18]),
    part(box(0.52, 0.52, 0.03, 0.005), 'oak', [0, 1.8, 0.27]), part(ring(0.225, 0.014, 40, 8), 'brass', [0, 1.8, 0.288], [90, 0, 0]),
    part(slab([...Array.from({ length: 17 }, (_, i) => [Math.cos((i / 16) * Math.PI) * 0.33, Math.sin((i / 16) * Math.PI) * 0.17])], 0.36), m, [0, 2.1, 0.18]),
    part(ball(0.035, 16), 'brass', [0, 2.3, 0.18]), part(ball(0.028, 16), 'brass', [-0.29, 2.15, 0.33]), part(ball(0.028, 16), 'brass', [0.29, 2.15, 0.33])];
  const leaf = [part(box(0.05, 0.98, 0.022, 0.006), 'oak', [0.025, 0, 0]), part(box(0.05, 0.98, 0.022, 0.006), 'oak', [0.375, 0, 0]), part(box(0.3, 0.05, 0.022, 0.006), 'oak', [0.2, 0.465, 0]), part(box(0.3, 0.05, 0.022, 0.006), 'oak', [0.2, -0.465, 0]), part(ball(0.013, 12), 'brass', [0.375, 0, 0.022])];
  const wheel = (k, r, at) => node(`${n}.wheel${k}`, { at, parts: [part(cog(r, 0.018, Math.round(r * 170)), 'brass')] });
  return node(n, { ...place(o), parts, pictures: [{ w: 0.44, h: 0.44, at: [0, 1.8, 0.288], px: 640, draw: clockFace(o.face) }], kids: [
    node('', { at: [0, 1.8, 0], kids: clockHands(n, 0.21, 0.297, 'black', o.time || [12, 0]) }),
    node(`${n}.door`, { at: [-0.2, 0.98, 0.295], parts: leaf }),
    node(`${n}.works`, { parts: [part(box(0.38, 0.4, 0.012, 0.003), 'iron', [0, 1.26, 0.07]), ...[[-0.09, 1.34], [0.035, 1.245], [-0.075, 1.155]].map(([x, y]) => part(rod(0.009, 0.06, 10), 'steel', [x, y, 0.07], [90, 0, 0]))],
      kids: [wheel(1, 0.085, [-0.09, 1.34, 0.1]), wheel(2, 0.085, [0.035, 1.245, 0.1]), wheel(3, 0.07, [-0.075, 1.155, 0.1])] }),
    node(`${n}.pendulum`, { at: [0.0, 1.12, 0.17], parts: [part(rod(0.005, 0.5, 8), 'brass', [0, -0.5, 0]), part(lathe([[0, 0], [0.065, 0], [0.07, 0.008], [0.05, 0.02], [0, 0.024]], 28), 'brass', [0, -0.52, -0.01], [90, 0, 0])] }),
    node(`${n}.weight`, { at: [0.135, 0.86, 0.13], parts: [part(rod(0.003, 0.36, 6), 'steel', [0, 0.1, 0])], kids: [weight({ at: [0, -0.07, 0] })] }),
  ] });
}
/** A clock's brass weight, with a hook. */
export const weight = (o = {}) => node(o.name, { ...place(o), parts: [part(lathe([[0, 0], [0.034, 0], [0.04, 0.008], [0.04, 0.13], [0.03, 0.145], [0.01, 0.15], [0.008, 0.165], [0, 0.166]], 24), 'brass'), part(ring(0.012, 0.003, 16, 6), 'brass', [0, 0.176, 0], [90, 0, 0])] });

// ---- small things -------------------------------------------------------------------------------------------------------------
/** A framed picture. `draw(ctx, w, h)`. */
export function framed(o = {}) {
  const w = o.w || 0.7, h = o.h || 0.5, t = o.edge || 0.05, m = o.material || 'brass', parts = [];
  for (const x of [-1, 1]) parts.push(part(box(t, h + t * 2, 0.035, 0.01), m, [x * (w / 2 + t / 2), 0, 0.018]));
  for (const y of [-1, 1]) parts.push(part(box(w, t, 0.035, 0.01), m, [0, y * (h / 2 + t / 2), 0.018]));
  parts.push(part(box(w, h, 0.01, 0), 'walnut', [0, 0, 0.005]));
  return node(o.name, { ...place(o), parts, pictures: [{ w, h, at: [0, 0, 0.012], px: o.px || 640, draw: o.draw || (() => {}) }], kids: o.kids || [] });
}
/** The middle of a safe's dial, from the door's hinge. */
const SAFE_DIAL = [0.19, -0.012, 0.02];
const safeMarks = (g, w) => {
  g.fillStyle = '#17181a'; g.beginPath(); g.arc(w / 2, w / 2, w * 0.495, 0, 7); g.fill(); g.strokeStyle = g.fillStyle = '#f4f2ec'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${w * 0.115}px Georgia, serif`;
  for (let k = 0; k < 50; k++) { const a = k * Math.PI / 25, big = k % 5 === 0, x = Math.sin(a), y = -Math.cos(a); g.lineWidth = w * (big ? 0.012 : 0.005); g.beginPath(); g.moveTo(w * (0.5 + x * 0.48), w * (0.5 + y * 0.48)); g.lineTo(w * (0.5 + x * (big ? 0.425 : 0.45)), w * (0.5 + y * (big ? 0.425 : 0.45))); g.stroke(); }
  for (let k = 0; k < 10; k++) { g.save(); g.translate(w / 2, w / 2); g.rotate(k * Math.PI / 5); g.fillText(String(k), 0, -w * 0.345); g.restore(); }
};
const safeMeter = (g, w, h) => {
  g.fillStyle = '#efe3c4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2a2018'; g.lineWidth = w * 0.014; g.beginPath(); g.arc(w / 2, h * 0.86, h * 0.7, Math.PI * 1.24, Math.PI * 1.76); g.stroke();
  g.strokeStyle = '#a8342b'; g.lineWidth = w * 0.04; g.beginPath(); g.arc(w / 2, h * 0.86, h * 0.7, Math.PI * 1.66, Math.PI * 1.76); g.stroke();
};
/**
 * A safe with a wheel on its door, its foot at 0. `<name>.door` turns to open it. `dial`: how many numbers open it (or true, for a dial and no lamps), and then it has a dial to turn
 * (`<name>.dial`), a handle (`<name>.handle`), a needle (`<name>.needle`) and a lamp for each number (`<name>.lamp0` and on). How they stand: safe_dial.js.
 */
export function safe(o = {}) {
  const m = o.material || 'iron', n = o.name, flat = [90, 0, 0], lamps = Number.isInteger(o.dial) ? o.dial : 0;
  const front = !o.dial ? [] : [
    node(`${n}.dial`, { at: SAFE_DIAL, parts: [part(lathe([[0, 0], [0.128, 0], [0.13, 0.008], [0.124, 0.016], [0, 0.016]], 48), 'black', [0, 0, 0], flat), part(lathe([[0, 0], [0.05, 0], [0.047, 0.03], [0.04, 0.036], [0, 0.036]], 32), 'steel', [0, 0, 0.012], flat)],
      pictures: [{ w: 0.248, h: 0.248, at: [0, 0, 0.0168], px: 512, draw: safeMarks }] }),
    node(`${n}.handle`, { at: [0.445, -0.085, 0.02], parts: [part(rod(0.014, 0.05, 12), 'brass', [0, 0, 0], flat), part(ball(0.024, 16), 'brass', [0, 0, 0.05]),
      ...[0, 120, 240].flatMap((a) => { const x = Math.sin(a * Math.PI / 180), y = Math.cos(a * Math.PI / 180); return [part(rod(0.009, 0.07, 10), 'brass', [0, 0, 0.05], [0, 0, -a]), part(ball(0.015, 12), 'brass', [x * 0.072, y * 0.072, 0.05])]; })] }),
    node(`${n}.meter`, { at: [0.445, 0.115, 0.02], parts: [part(box(0.13, 0.085, 0.012, 0.004), 'brass', [0, 0, 0.004])], pictures: [{ w: 0.114, h: 0.069, at: [0, 0, 0.0115], px: 256, draw: safeMeter }] }),
    node(`${n}.needle`, { at: [0.445, 0.088, 0.033], turn: [0, 0, 42], parts: [part(box(0.004, 0.05, 0.002, 0), 'red', [0, 0.024, 0])] }),
    ...Array.from({ length: lamps }, (_, i) => { const at = [0.445 + (i - (lamps - 1) / 2) * 0.034, 0.037, 0.02];
      return node('', { at, parts: [part(ball(0.011, 14), 'cream')], kids: [node(`${n}.lamp${i}`, { show: false, parts: [part(ball(0.0135, 14), 'flame')] })] }); })];
  return node(o.name, { ...place(o), parts: [part(box(0.66, 0.05, 0.3, 0.008), m, [0, 0.475, 0.15]), part(box(0.66, 0.05, 0.3, 0.008), m, [0, 0.025, 0.15]),
    ...[-1, 1].map((s) => part(box(0.05, 0.5, 0.3, 0.008), m, [s * 0.305, 0.25, 0.15])), part(box(0.6, 0.45, 0.01, 0), 'soot', [0, 0.25, 0.01])],
  kids: [node(`${o.name}.door`, { at: [-0.28, 0.25, 0.3], parts: [part(box(0.55, 0.39, 0.04, 0.008), m, [0.28, 0, 0]), ...(o.dial ? [part(slab([[0, 0], [0.012, 0.022], [-0.012, 0.022]], 0.008), 'brass', [SAFE_DIAL[0], SAFE_DIAL[1] + 0.133, 0.024])]
    : [part(cog(0.075, 0.02, 10), 'brass', [0.38, 0, 0.035]), part(rod(0.014, 0.05, 12), 'brass', [0.38, 0, 0.02], [90, 0, 0])])], kids: [...front, ...(o.onDoor || [])] }), ...(o.kids || [])] });
}
/** A blackboard for a wall, with a ledge and a piece of chalk. `draw` is what is written on it; without it, it has been wiped. */
export function blackboard(o = {}) {
  const m = o.material || 'oak';
  return framed({ ...o, w: 1.16, h: 0.76, px: 900, material: m, draw: o.draw || ((g, w, h) => { g.fillStyle = '#22302a'; g.fillRect(0, 0, w, h); g.fillStyle = '#eef0e6'; g.globalAlpha = 0.05; g.fillRect(w * 0.1, h * 0.2, w * 0.6, h * 0.3); g.fillRect(w * 0.3, h * 0.5, w * 0.6, h * 0.25); g.globalAlpha = 1; }),
    kids: [node('', { parts: [part(box(1.1, 0.03, 0.08, 0.006), m, [0, -0.44, 0.05]), part(rod(0.007, 0.07, 8), 'white', [0.2, -0.417, 0.06], [0, 20, -90])] }), ...(o.kids || [])] });
}
/** A sheet of paper lying down, or up against something when it is turned. */
export const page = (o = {}) => node(o.name, { ...place(o), noShadow: true, pictures: [{ w: o.w || 0.21, h: o.h || 0.29, at: [0, 0.003, 0], turn: [-90, 0, 0], px: o.px || 512, draw: o.draw || (() => {}) }] });
/** Handwriting for a page: `lines` as they are to be broken. */
export const written = (lines, { paper = '#efe3c4', ink = '#33261a', size = 0.058, title = '' } = {}) => (g, W, H) => {
  g.fillStyle = paper; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(90,60,20,.25)'; g.lineWidth = W * 0.012; g.strokeRect(W * 0.02, W * 0.02, W * 0.96, H - W * 0.04);
  g.fillStyle = ink; g.textBaseline = 'top';
  let y = H * 0.08;
  if (title) { g.font = `700 ${W * size * 1.35}px Georgia, serif`; g.fillText(title, W * 0.09, y); y += W * size * 2.2; }
  g.font = `italic ${W * size}px Georgia, serif`;
  for (const l of lines) { g.fillText(l, W * 0.09, y, W * 0.84); y += W * size * 1.5; }
};
/** An oil lantern. `<name>.flame` is its light. */
export function lantern(o = {}) {
  const m = o.material || 'brass', parts = [part(lathe([[0, 0], [0.075, 0], [0.08, 0.012], [0.07, 0.03], [0.055, 0.055], [0.03, 0.065], [0, 0.066]], 28), m), part(lathe([[0.05, 0.24], [0.062, 0.245], [0.045, 0.275], [0.02, 0.3], [0, 0.302]], 28), m), part(ring(0.05, 0.005, 24, 8), m, [0, 0.3, 0], [90, 0, 0])];
  for (let i = 0; i < 4; i++) { const a = (i / 4 + 0.125) * TAU; parts.push(part(rod(0.004, 0.19, 8), m, [Math.sin(a) * 0.056, 0.06, Math.cos(a) * 0.056])); }
  return node(o.name, { ...place(o), parts, kids: [node('', { blend: true, glow: 0.16, parts: [part(lathe([[0.038, 0.06], [0.052, 0.12], [0.046, 0.19], [0.036, 0.245]], 28), 'glass')] }),
    node(`${o.name}.flame`, { show: !!o.lit, parts: [part(flame(0.012, 0.06), 'flame', [0, 0.085, 0])], kids: [node('', { blend: true, glow: 0.5, parts: [part(ball(0.045, 16, 1.4), 'flame', [0, 0.13, 0])] })] })] });
}
/** A candle on a dish. `<name>.flame`. */
export const candle = (o = {}) => node(o.name, { ...place(o), parts: [part(lathe([[0, 0], [0.05, 0], [0.06, 0.012], [0.02, 0.014], [0.02, 0.03], [0, 0.03]], 24), 'brass'), part(lathe([[0, 0], [0.014, 0], [0.0135, (o.h || 0.12) - 0.004], [0.008, o.h || 0.12], [0, (o.h || 0.12) - 0.002]], 16), 'cream', [0, 0.03, 0])],
  kids: [node(`${o.name}.flame`, { show: !!o.lit, parts: [part(flame(0.008, 0.045), 'flame', [0, 0.035 + (o.h || 0.12), 0])], kids: [node('', { blend: true, glow: 0.4, parts: [part(ball(0.03, 14, 1.4), 'flame', [0, 0.055 + (o.h || 0.12), 0])] })] })] });
/** A key, lying on its side. */
export const key = (o = {}) => node(o.name, { ...place(o), parts: [part(ring(0.02, 0.005, 20, 8), o.material || 'brass', [0, 0, 0]), part(rod(0.005, 0.075, 10), o.material || 'brass', [0.02, 0, 0], [0, 0, -90]), part(box(0.008, 0.004, 0.024, 0.001), o.material || 'brass', [0.085, 0, 0.012]), part(box(0.008, 0.004, 0.018, 0.001), o.material || 'brass', [0.07, 0, 0.01])] });
/** A magnifying glass, lying down. */
export const magnifier = (o = {}) => node(o.name, { ...place(o), parts: [part(ring(0.045, 0.006, 32, 8), 'brass'), part(rod(0.009, 0.1, 12, 0.012), 'walnut', [0, 0, 0.05], [90, 0, 0]), part(lathe([[0, 0], [0.04, 0.001], [0, 0.004]], 28), { color: '#cfe6ee', two: '#a9cddb', shine: 1 })] });
/** A box of matches. */
export const matches = (o = {}) => node(o.name, { ...place(o), parts: [part(box(0.055, 0.018, 0.036, 0.002), 'red'), part(box(0.05, 0.0185, 0.02, 0), 'yellow'), part(box(0.054, 0.012, 0.0365, 0), 'walnut')] });
/** A globe on a stand; `<name>.ball` turns. */
export const globe = (o = {}) => node(o.name, { ...place(o), parts: [part(lathe([[0, 0], [0.09, 0], [0.095, 0.015], [0.03, 0.04], [0.014, 0.08], [0.012, 0.13], [0, 0.13]], 24), 'walnut'), part(ring(0.15, 0.007, 36, 8, 200), 'brass', [0, 0.27, 0], [90, 0, 0])],
  kids: [node(`${o.name}.ball`, { at: [0, 0.27, 0], turn: [0, 0, -23], parts: [part(ball(0.13, 32), { color: '#3c6f8f', two: '#b79a5a', pattern: 'marble', fine: 7, shine: 0.6 })] })] });
/** A cat asleep, curled up. `<name>.head` lifts. */
export function cat(o = {}) {
  const f = o.fur || 'fur', body = [part(ball(0.17, 24, 0.55), f, [0, 0.09, 0], [0, 0, 0], [1.15, 1, 0.95]), part(ball(0.1, 18, 0.7), f, [-0.1, 0.09, 0.07])];
  for (let i = 0; i < 9; i++) { const a = 0.5 + i * 0.26; body.push(part(ball(0.036 - i * 0.0012, 12), f, [Math.cos(a) * 0.2, 0.045, Math.sin(a) * 0.17])); }
  const ear = (x) => part(lathe([[0, 0], [0.026, 0], [0, 0.045]], 4), f, [x, 0.055, 0], [0, 45, 0]);
  return node(o.name, { ...place(o), parts: body, kids: [node(`${o.name}.head`, { at: [0.12, 0.1, 0.14], turn: [10, 20, 0], parts: [part(ball(0.07, 20, 0.88), f), ear(-0.035), ear(0.035), part(ball(0.026, 12, 0.7), 'cream', [0, -0.018, 0.056]), part(ball(0.008, 8), 'pink', [0, -0.006, 0.08]),
    part(box(0.02, 0.003, 0.004, 0), 'black', [-0.026, 0.014, 0.062]), part(box(0.02, 0.003, 0.004, 0), 'black', [0.026, 0.014, 0.062])] })] });
}
/** A plant in a pot. */
export function plant(o = {}) {
  const parts = [part(lathe([[0, 0], [0.09, 0], [0.12, 0.17], [0.135, 0.17], [0.135, 0.2], [0.115, 0.2], [0.11, 0.17], [0, 0.17]], 24), 'clay')], n = o.leaves || 14;
  const leaf = slab([[0, 0], [0.035, 0.08], [0.03, 0.17], [0, 0.26], [-0.03, 0.17], [-0.035, 0.08]], 0.004);
  for (let i = 0; i < n; i++) { const a = i * 137.5, up = 20 + (i / n) * 50; parts.push(part(leaf, 'leaf', [0, 0.18 + (i / n) * 0.08, 0], [90 - up - 20, a, 0], 0.8 + 0.4 * (i % 3) / 2)); }
  return node(o.name, { ...place(o), parts });
}
/** A pine tree, `tall` metres. `snow` 0 to 1: how much of each branch's top is white. */
export function pine(o = {}) {
  const H = o.tall || 3, green = { color: o.color || '#2f5a48', two: '#1d3b31', pattern: 'leaves', fine: 9, shine: 0.05 }, n = 4, white = { color: '#eef3f8', two: '#cfdbe8', pattern: 'plaster', fine: 4, shine: 0.1 };
  const tiers = Array.from({ length: n }, (_, i) => ({ y: H * (0.16 + i * 0.2), r: H * (0.26 - i * 0.052), h: H * (0.34 - i * 0.02) }));
  return node(o.name, { ...place(o), parts: [part(rod(H * 0.035, H * 0.3, 10), 'walnut'), ...tiers.map((t) => part(rod(t.r, t.h, 14, 0), green, [0, t.y, 0])),
    ...(o.snow ? tiers.map((t) => part(rod(t.r * 0.72 * o.snow, t.h * 0.72 * o.snow, 14, 0), white, [0, t.y + t.h * (1 - 0.72 * o.snow) + 0.012, 0])) : [])] });
}
/** A hook with a coat on it. */
export const coat = (o = {}) => node(o.name, { ...place(o), parts: [part(box(0.5, 0.08, 0.025, 0.006), 'walnut', [0, 0, 0.012]), ...[-0.18, 0, 0.18].map((x) => part(rod(0.01, 0.08, 10, 0.014), 'brass', [x, 0, 0.02], [60, 0, 0])),
  part(box(0.34, 0.72, 0.1, 0.05), o.cloth || 'bluecloth', [-0.12, -0.42, 0.08]), part(box(0.09, 0.6, 0.09, 0.04), o.cloth || 'bluecloth', [-0.31, -0.4, 0.09], [0, 0, -5]), part(box(0.09, 0.6, 0.09, 0.04), o.cloth || 'bluecloth', [0.07, -0.4, 0.09], [0, 0, 5]),
  part(lathe([[0, 0.1], [0.07, 0.1], [0.08, 0], [0.14, -0.01], [0.14, 0], [0, 0.0]], 24), 'black', [0.18, 0.05, 0.1], [20, 0, 0])] });
/** A straight beam of light from one point to another, `r` thick. Give it `blend`. */
export function beam(name, from, to, r = 0.006, o = {}) {
  const d = to.map((v, i) => v - from[i]), l = Math.hypot(...d) || 0.001, yaw = Math.atan2(d[0], d[2]) * 180 / Math.PI, pitch = Math.acos(d[1] / l) * 180 / Math.PI;
  return node(name, { blend: true, glow: 0.8, at: from, turn: [pitch, yaw, 0], scale: [1, l, 1], parts: [part(rod(r, 1, 12), o.material || 'lamplight'), part(rod(r * 2.4, 1, 14), o.halo || 'ember')], ...o.node });
}
/** The place, turn and size that puts a `beam` node between two points. PURE. */
export function beamBetween(from, to) {
  const d = to.map((v, i) => v - from[i]), l = Math.hypot(...d) || 0.001;
  return { at: [...from], turn: [Math.acos(d[1] / l) * 180 / Math.PI, Math.atan2(d[0], d[2]) * 180 / Math.PI, 0], scale: [1, l, 1] };
}

// ---- little pictures, for locks and faces ------------------------------------------------------------------------------------
const EMBLEMS = {
  leaf(g) { g.moveTo(0, -1); g.bezierCurveTo(0.9, -0.5, 0.8, 0.5, 0, 0.8); g.bezierCurveTo(-0.8, 0.5, -0.9, -0.5, 0, -1); g.moveTo(-0.05, 0.6); g.lineTo(-0.05, 1.05); g.lineTo(0.07, 1.05); g.lineTo(0.07, 0.6); },
  fish(g) { g.moveTo(-1, -0.45); g.lineTo(-0.5, -0.08); g.bezierCurveTo(0, -0.75, 0.7, -0.6, 1, 0); g.bezierCurveTo(0.7, 0.6, 0, 0.75, -0.5, 0.08); g.lineTo(-1, 0.45); g.lineTo(-0.8, 0); g.closePath(); },
  moon(g) { g.arc(0, 0, 0.92, 0.6, Math.PI * 2 - 0.6); g.bezierCurveTo(-0.1, -0.6, -0.1, 0.6, 0.76, 0.52); },
  bird(g) { g.moveTo(-1, -0.1); g.bezierCurveTo(-0.6, -0.7, -0.2, -0.6, 0, -0.05); g.bezierCurveTo(0.2, -0.6, 0.6, -0.7, 1, -0.1); g.bezierCurveTo(0.6, -0.35, 0.35, -0.2, 0.15, 0.3); g.lineTo(0, 0.55); g.lineTo(-0.15, 0.3); g.bezierCurveTo(-0.35, -0.2, -0.6, -0.35, -1, -0.1); },
  star(g) { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i / 10) * TAU, r = i % 2 ? 0.42 : 1; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); },
  key(g) { g.arc(-0.55, 0, 0.42, 0, TAU); g.moveTo(-0.2, -0.13); g.lineTo(0.95, -0.13); g.lineTo(0.95, 0.5); g.lineTo(0.7, 0.5); g.lineTo(0.7, 0.13); g.lineTo(0.5, 0.13); g.lineTo(0.5, 0.42); g.lineTo(0.28, 0.42); g.lineTo(0.28, 0.13); g.lineTo(-0.2, 0.13); },
  boat(g) { g.moveTo(-0.9, 0.45); g.lineTo(0.9, 0.45); g.lineTo(0.6, 0.9); g.lineTo(-0.6, 0.9); g.closePath(); g.moveTo(-0.05, 0.35); g.lineTo(-0.05, -1); g.lineTo(-0.75, 0.35); g.closePath(); g.moveTo(0.08, 0.35); g.lineTo(0.08, -0.75); g.lineTo(0.7, 0.35); g.closePath(); },
  sun(g) { g.arc(0, 0, 0.5, 0, TAU); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; g.moveTo(Math.cos(a - 0.14) * 0.62, Math.sin(a - 0.14) * 0.62); g.lineTo(Math.cos(a) * 1.02, Math.sin(a) * 1.02); g.lineTo(Math.cos(a + 0.14) * 0.62, Math.sin(a + 0.14) * 0.62); } },
  crown(g) { g.moveTo(-0.9, 0.65); g.lineTo(-0.9, -0.55); g.lineTo(-0.42, 0); g.lineTo(0, -0.8); g.lineTo(0.42, 0); g.lineTo(0.9, -0.55); g.lineTo(0.9, 0.65); g.closePath(); },
  drop(g) { g.moveTo(0, -1); g.bezierCurveTo(0.35, -0.35, 0.72, 0, 0.72, 0.36); g.arc(0, 0.32, 0.72, 0.05, Math.PI - 0.05); g.bezierCurveTo(-0.72, 0, -0.35, -0.35, 0, -1); },
};
export const EMBLEM_NAMES = Object.freeze(Object.keys(EMBLEMS));
/** Paint a little picture about (x, y), `r` from its middle to its edge. */
export function emblem(g, name, x, y, r, ink = '#2a2018') {
  if (!Object.hasOwn(EMBLEMS, name)) return;
  g.save(); g.translate(x, y); g.scale(r, r); g.fillStyle = ink; g.beginPath(); EMBLEMS[name](g); g.fill(); g.restore();
}
