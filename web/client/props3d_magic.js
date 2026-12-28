// props3d_magic.js — MORE READY-MADE 3D THINGS: a wizard's, an apothecary's, a dungeon's (row 2.786, 2026-12-25).
//
// The same rules as props3d.js (a function gives a node, metres, front toward +z, moving parts are `<name>.<part>`). In a file
// of its own so a room without a dragon does not fetch one.
import { part, node, box, lathe, rod, ball, ring, slab } from './scene3d.js';
import { emblem, flame } from './props3d.js';

const TAU = Math.PI * 2;
const place = (o) => ({ at: o.at || [0, 0, 0], turn: o.turn || [0, 0, 0], scale: o.scale || 1, show: o.show !== false });

/** A bottle with a cork. `ink` the colour of what is in it; `sign` a little picture on its label; `tall` 1 is ordinary. */
export function bottle(o = {}) {
  const ink = { color: o.ink || '#3d7a4b', two: o.ink || '#3d7a4b', shine: 0.9 }, k = o.tall || 1;
  return node(o.name, { ...place(o), parts: [
    part(lathe([[0, 0], [0.05, 0], [0.056, 0.012], [0.056, 0.11 * k], [0.02, 0.155 * k], [0.018, 0.2 * k], [0.024, 0.205 * k], [0, 0.205 * k]], 24), ink),
    part(rod(0.014, 0.03, 12, 0.017), 'pine', [0, 0.198 * k, 0])],
  pictures: !o.sign ? [] : [{ w: 0.062, h: 0.062, at: [0, 0.062, 0.058], px: 128, draw: (g, w) => {
    g.fillStyle = '#efe3c4'; g.fillRect(0, 0, w, w); emblem(g, o.sign, w / 2, w / 2, w * 0.36);
  } }] });
}
/** Soup, for a cauldron's `draw`. */
export const soup = (g, w) => { g.fillStyle = '#7a8f3a'; g.beginPath(); g.arc(w / 2, w / 2, w * 0.5, 0, 7); g.fill(); g.fillStyle = '#c9d27a'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(w * (0.25 + ((i * 0.37) % 0.5)), w * (0.25 + ((i * 0.23) % 0.5)), w * 0.03, 0, 7); g.fill(); } };
/** A pot on three legs. `<name>.fire` burns under it; `<name>.brew` is what is in it (`draw` paints it, from above). */
export function cauldron(o = {}) {
  const m = o.material || 'iron', parts = [part(ring(0.262, 0.014, 36, 8), m, [0, 0.505, 0]),
    part(lathe([[0, 0.12], [0.14, 0.13], [0.25, 0.22], [0.28, 0.34], [0.24, 0.46], [0.27, 0.5], [0.25, 0.51], [0.22, 0.46], [0.24, 0.36], [0, 0.36]], 36), m)];
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; parts.push(part(rod(0.018, 0.2, 10, 0.028), m, [Math.sin(a) * 0.19, 0, Math.cos(a) * 0.19])); }
  for (const x of [-1, 1]) parts.push(part(ring(0.045, 0.009, 18, 8), m, [x * 0.29, 0.42, 0], [90, 0, 0]));
  for (const a of [0, 60, 120]) parts.push(part(rod(0.028, 0.4, 10), 'walnut', [-Math.cos((a * TAU) / 360) * 0.2, 0.03, Math.sin((a * TAU) / 360) * 0.2], [0, a, -90]));
  const tongues = [[-0.12, 0.2, 0.05], [0.02, 0.24, 0.12], [0.13, 0.19, 0.03]].map(([x, h, z]) => part(flame(0.05, h), 'flame', [x, 0.03, z]));
  return node(o.name, { ...place(o), parts, kids: [
    node(`${o.name}.brew`, { noShadow: true, pictures: [{ w: 0.47, h: 0.47, at: [0, 0.445, 0], turn: [-90, 0, 0], px: 256, draw: o.draw || (() => {}) }] }),
    node(`${o.name}.fire`, { show: !!o.lit, parts: [part(ball(0.1, 14, 0.35), 'ember', [0, 0.04, 0])], kids: [node('', { blend: true, parts: tongues })] })] });
}
/** A telescope on three legs. `<name>.tube` looks along its own -z, tipped `up` degrees. */
export function telescope(o = {}) {
  const parts = [part(ball(0.035, 16), 'brass', [0, 1.12, 0])];
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; parts.push(part(rod(0.017, 1.17, 10, 0.013), 'walnut', [Math.sin(a) * 0.34, 0, Math.cos(a) * 0.34], [-Math.cos(a) * 17, 0, Math.sin(a) * 17])); }
  return node(o.name, { ...place(o), parts, kids: [node(`${o.name}.tube`, { at: [0, 1.18, 0], turn: [o.up ?? 18, 0, 0], parts: [
    part(rod(0.055, 0.72, 24), 'brass', [0, 0, 0.12], [-90, 0, 0]), part(rod(0.04, 0.34, 20), 'copper', [0, 0, 0.42], [-90, 0, 0]),
    part(rod(0.026, 0.1, 18, 0.032), 'black', [0, 0, 0.5], [-90, 0, 0]),
    part(ring(0.055, 0.009, 28, 8), 'brass', [0, 0, -0.6], [90, 0, 0]), part(ring(0.043, 0.007, 28, 8), 'brass', [0, 0, 0.1], [90, 0, 0])] })] });
}
/** A reading stand with a big book on it: `<name>.shut` and `<name>.open`, one of them hidden. `draw` paints the open pages. */
export function lectern(o = {}) {
  const m = o.material || 'walnut', c = o.cover || 'redcloth';
  return node(o.name, { ...place(o), parts: [
    part(lathe([[0, 0], [0.2, 0], [0.2, 0.04], [0.07, 0.09], [0.045, 0.2], [0.045, 0.8], [0.08, 0.92], [0, 0.94]], 20), m),
    part(box(0.62, 0.035, 0.46, 0.01), m, [0, 1.0, 0], [24, 0, 0]), part(box(0.62, 0.05, 0.025, 0.006), m, [0, 0.93, 0.21], [24, 0, 0])],
  kids: [node('', { at: [0, 1.018, 0.005], turn: [24, 0, 0], kids: [
    node(`${o.name}.shut`, { parts: [part(box(0.3, 0.07, 0.38, 0.008), c, [0, 0.037, 0]), part(box(0.28, 0.05, 0.385, 0.002), 'paper', [0.012, 0.037, 0]),
      part(box(0.1, 0.076, 0.045, 0.004), 'brass', [0.11, 0.038, 0]), part(ball(0.016, 12, 0.5), 'black', [0.12, 0.078, 0])] }),
    node(`${o.name}.open`, { show: false, parts: [part(box(0.58, 0.02, 0.39, 0.006), c, [0, 0.011, 0]), ...[-1, 1].map((x) => part(box(0.27, 0.03, 0.36, 0.008), 'paper', [x * 0.139, 0.034, 0]))],
      pictures: [{ w: 0.54, h: 0.34, at: [0, 0.052, 0], turn: [-90, 0, 0], px: 900, draw: o.draw || (() => {}) }] })] })] });
}
/** Scales: `<name>.beam` tips, `<name>.left` and `<name>.right` are the pans. `inLeft` and `inRight`: nodes that hang with them. */
export function scales(o = {}) {
  const string = (a) => part(rod(0.0018, Math.hypot(0.095, 0.272), 6), 'brass', [Math.sin(a) * 0.095, -0.272, Math.cos(a) * 0.095], [-Math.cos(a) * 19.3, 0, Math.sin(a) * 19.3]);
  const pan = (s, inside) => node(`${o.name}.${s < 0 ? 'left' : 'right'}`, { at: [s * 0.2, 0.46, 0], kids: inside || [],
    parts: [part(lathe([[0, -0.3], [0.05, -0.298], [0.095, -0.275], [0.1, -0.27], [0.05, -0.29], [0, -0.292]], 28), 'brass'), ...[0, 1, 2].map((i) => string((i / 3) * TAU))] });
  return node(o.name, { ...place(o), parts: [part(box(0.62, 0.05, 0.24, 0.012), 'walnut', [0, 0.025, 0]),
    part(lathe([[0, 0.05], [0.05, 0.05], [0.03, 0.08], [0.014, 0.12], [0.012, 0.44], [0.022, 0.47], [0, 0.5]], 20), 'brass')],
  kids: [node(`${o.name}.beam`, { at: [0, 0.46, 0], parts: [part(box(0.42, 0.016, 0.014, 0.004), 'brass', [0, 0, 0.014]), part(ball(0.018, 14), 'brass', [0, 0, 0.016]),
    part(box(0.006, 0.1, 0.006, 0.001), 'steel', [0, -0.06, 0.026])] }), pan(-1, o.inLeft), pan(1, o.inRight)] });
}
/** Where the scales' beam and pans go when the right side is `tip` degrees down: { name: { turn | at } }. PURE. */
export function tipScales(name, tip) {
  const a = (tip * Math.PI) / 180, x = 0.2 * Math.cos(a), y = 0.2 * Math.sin(a);
  return { [`${name}.beam`]: { turn: [0, 0, -tip] }, [`${name}.left`]: { at: [-x, 0.46 + y, 0] }, [`${name}.right`]: { at: [x, 0.46 - y, 0] } };
}
/** A cup with a stem. */
export const goblet = (o = {}) => node(o.name, { ...place(o), parts: [
  part(lathe([[0, 0], [0.036, 0], [0.038, 0.006], [0.01, 0.016], [0.008, 0.055], [0.03, 0.075], [0.04, 0.13], [0.036, 0.13], [0.026, 0.08], [0, 0.075]], 26), o.material || 'silver')] });
/** A ball of coloured glass on a ring. */
export const crystalBall = (o = {}) => node(o.name, { ...place(o), parts: [part(ring(0.07, 0.018, 26, 10), 'brass', [0, 0.02, 0]),
  part(ball(0.13, 30), { color: '#8fa8d8', two: '#d9c6f0', pattern: 'marble', fine: 9, shine: 1 }, [0, 0.145, 0])] });
/** A wizard's hat, standing on its brim. */
export const wizardHat = (o = {}) => node(o.name, { ...place(o), parts: [
  part(lathe([[0, 0], [0.24, 0], [0.25, 0.012], [0.13, 0.03], [0.09, 0.22], [0, 0.48]], 28), o.cloth || 'bluecloth'),
  part(lathe([[0.132, 0.03], [0.136, 0.035], [0.124, 0.08], [0.12, 0.08]], 28), 'yellow')] });
/** A stone head on a round foot, looking along +z: 'bear', 'ram', 'owl' or 'fox'. */
export function stoneHead(o = {}) {
  const m = o.material || 'stone', k = o.kind || 'bear', two = [-1, 1];
  const parts = [part(lathe([[0, 0], [0.12, 0], [0.12, 0.03], [0.085, 0.05], [0.075, 0.1], [0, 0.1]], 24), m), part(ball(0.12, 26, 0.95), m, [0, 0.2, 0]),
    ...two.map((x) => part(ball(0.015, 10), 'black', [x * 0.048, 0.23, 0.106]))];
  if (k === 'bear') parts.push(part(ball(0.058, 18, 0.8), m, [0, 0.175, 0.115]), part(ball(0.02, 12), 'black', [0, 0.195, 0.168]), ...two.map((x) => part(ball(0.036, 14), m, [x * 0.085, 0.3, 0])));
  if (k === 'ram') parts.push(part(box(0.09, 0.09, 0.13, 0.03), m, [0, 0.165, 0.11]), ...two.map((x) => part(ring(0.055, 0.022, 22, 10, 300), 'cream', [x * 0.13, 0.23, 0], [0, 0, 90])));
  if (k === 'owl') parts.push(part(lathe([[0, 0], [0.026, 0], [0, 0.07]], 12), 'yellow', [0, 0.2, 0.11], [110, 0, 0]),
    ...two.flatMap((x) => [part(ring(0.036, 0.008, 20, 8), m, [x * 0.048, 0.23, 0.104], [90, 0, 0]), part(lathe([[0, 0], [0.028, 0], [0, 0.07]], 10), m, [x * 0.075, 0.29, 0], [0, 0, -x * 20])]));
  if (k === 'fox') parts.push(part(lathe([[0, 0], [0.06, 0], [0.02, 0.13], [0, 0.135]], 18), m, [0, 0.18, 0.08], [95, 0, 0]), part(ball(0.017, 10), 'black', [0, 0.17, 0.212]),
    ...two.map((x) => part(lathe([[0, 0], [0.042, 0], [0, 0.11]], 4), m, [x * 0.07, 0.28, 0], [0, 45, -x * 12])));
  return node(o.name, { ...place(o), parts });
}
/** A small dragon, curled up. `<name>.head` lifts; `<name>.eyes` shows when it is awake. */
export function dragon(o = {}) {
  const skin = { color: o.color || '#3f8a63', two: o.two || '#27593f', pattern: 'leaves', fine: 26, shine: 0.45 }, belly = 'yellow', web = { color: '#86b85c', two: '#5f9450', pattern: 'leaves', fine: 20, shine: 0.3 };
  const body = [part(ball(0.3, 26, 0.7), skin, [0, 0.21, 0], [0, 0, 0], [1.2, 1, 1])];
  for (let i = 0; i < 16; i++) { const a = 2.6 + i * 0.2, r = 0.42 - i * 0.002; body.push(part(ball(0.095 - i * 0.0048, 14), skin, [Math.cos(a) * r, 0.09 - i * 0.003, Math.sin(a) * r * 0.9])); }
  for (let i = 0; i < 6; i++) body.push(part(lathe([[0, 0], [0.028, 0], [0, 0.075]], 4), belly, [-0.24 + i * 0.09, 0.385 + Math.sin((i / 5) * Math.PI) * 0.03, 0], [0, 45, 0]));
  const wing = slab([[0, 0], [0.1, 0.26], [0.3, 0.36], [0.28, 0.22], [0.36, 0.14], [0.27, 0.08], [0.28, -0.02], [0.14, 0]], 0.012);
  body.push(part(wing, web, [0.1, 0.33, 0.13], [-48, 186, 20]), part(wing, web, [0.1, 0.33, -0.13], [48, 174, 20]), ...[-0.2, 0.2].map((z) => part(ball(0.08, 14, 0.6), skin, [0.24, 0.05, z])));
  const head = [part(ball(0.115, 22, 0.85), skin), part(ball(0.08, 18, 0.7), skin, [0, -0.025, 0.105]), part(rod(0.075, 0.24, 14, 0.1), skin, [0, -0.02, -0.06], [-70, 0, 0]),
    ...[-1, 1].flatMap((x) => [part(lathe([[0, 0], [0.024, 0], [0, 0.12]], 10), 'cream', [x * 0.06, 0.07, -0.04], [-30, 0, -x * 12]),
      part(ball(0.011, 8), 'black', [x * 0.028, 0.012, 0.172]), part(box(0.045, 0.005, 0.01, 0), 'black', [x * 0.062, 0.03, 0.094])])];
  const eyes = [-1, 1].flatMap((x) => [part(ball(0.026, 14), 'yellow', [x * 0.06, 0.035, 0.088]), part(ball(0.012, 10, 1.5), 'black', [x * 0.064, 0.036, 0.107])]);
  return node(o.name, { ...place(o), parts: body, kids: [node(`${o.name}.head`, { at: [0.36, 0.17, 0.26], turn: [12, 25, 0], parts: head, kids: [node(`${o.name}.eyes`, { show: false, parts: eyes })] })] });
}
