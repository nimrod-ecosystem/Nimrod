// beanstalk_draw.js — Beanstalk's picture, on a canvas (the game jam, 2026-12-24). Rules: beanstalk.js. Panel: modules/beanstalk.js.
//
// THE COLORS ARE THE PICTURE'S OWN, like the pond's and the comet's: a sky goes from morning to night on the way up, and no
// theme has those. Everything that is READ (the words, the buttons, the water) is outside the canvas, in theme roles.
// Every thing that matters is drawn with a pale edge and a dark line inside it, so it shows on a light sky and on a dark one.

import { W, GOAL, PLACES, leftOf, rightOf } from './beanstalk.js';

const INK = '#1d2433';
const PALE = '#fffdf2';
// Height, and the sky there.
const SKY = [[-10, '#d8efe6'], [30, '#bfe4f3'], [75, '#a5d5ef'], [110, '#c4dcf2'], [146, '#f4cda6'], [172, '#b98bb0'], [190, '#4a4a86'], [218, '#23264f'], [GOAL + 14, '#141433']];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function skyAt(y) {
  let i = 0;
  while (i < SKY.length - 2 && y > SKY[i + 1][0]) i += 1;
  const [a, ca] = SKY[i], [b, cb] = SKY[i + 1];
  const p = Math.max(0, Math.min(1, (y - a) / (b - a)));
  const A = rgb(ca), B = rgb(cb);
  return `rgb(${A.map((v, k) => Math.round(v + (B[k] - v) * p)).join(',')})`;
}
/** The same "random" number for the same place, so the scenery stands still. */
const fixed = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/**
 * One picture. `view`: { w, h (CSS px), scale (px a unit), cam (the height at the bottom edge), across (the plant drawn this
 * many times wider), labels (name the places) }.
 */
export function draw(c, g, view) {
  const { w, h, scale: s, cam } = view;
  let across = 1;                              // the plant alone is drawn wider in the last picture, so its bends show
  const X = (x) => w / 2 + (x - W / 2) * s * across;
  const Y = (y) => h - (y - cam) * s;
  const top = cam + h / s;
  const seen = (y, r = 3) => y > cam - r && y < top + r;
  const px = (n) => Math.max(1, n * s);
  const wide = w / s / 2 + 2;                  // half of what is seen across, in units
  const many = (each) => Math.min(24, Math.ceil(wide / each) + 1);

  // In flat bands, not a gradient: a gradient this size took three quarters of the whole picture's time (9 ms of 12, measured at
  // 1280 by 632 with no graphics card), and the smallest computers here are several times slower.
  const BAND = 6;
  const bands = (from, to, color) => { for (let a = Math.max(0, from); a < Math.min(h, to); a += BAND) { c.fillStyle = color(top - (a + BAND / 2) / s); c.fillRect(0, a, w, BAND + 1); } };
  bands(0, h, skyAt);
  c.lineJoin = 'round';
  c.lineCap = 'round';

  const blob = (x, y, r, fill) => { c.fillStyle = fill; c.beginPath(); c.arc(X(x), Y(y), Math.max(0.5, r * s), 0, 7); c.fill(); };
  const shape = (pts, fill, at = null) => {
    c.beginPath();
    pts.forEach(([x, y], i) => { const [a, b] = at ? [X(at[0] + x), Y(at[1] + y)] : [X(x), Y(y)]; if (i) c.lineTo(a, b); else c.moveTo(a, b); });
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  };
  const edged = (path, fill, line = 0.07) => {
    c.beginPath(); path(); c.strokeStyle = PALE; c.lineWidth = px(line) + Math.max(2, px(0.12)); c.stroke();
    c.fillStyle = fill; c.fill(); c.strokeStyle = INK; c.lineWidth = Math.max(1, px(line)); c.stroke();
  };
  const ring = (x, y, r) => () => { c.moveTo(X(x) + r * s, Y(y)); c.arc(X(x), Y(y), r * s, 0, Math.PI * 2); };
  const poly = (x, y, pts) => () => { pts.forEach(([a, b], i) => (i ? c.lineTo(X(x + a), Y(y + b)) : c.moveTo(X(x + a), Y(y + b)))); c.closePath(); };

  // ---- behind: what is on the way up, pale, so it does not look like something to steer round -----------------------
  c.globalAlpha = 0.9;
  if (seen(95, 60)) for (let i = 0; i < 26; i++) {                     // clouds, more of them where the clouds are
    const y = 40 + i * 5 + fixed(i) * 4, x = W / 2 + (fixed(i + 50) - 0.5) * 2 * Math.max(wide, 9);
    if (!seen(y)) continue;
    c.globalAlpha = 0.45;
    for (const [dx, dy, r] of [[-1.3, 0, 0.8], [0, 0.35, 1.15], [1.3, 0, 0.8]]) blob(x + dx, y + dy, r, PALE);
  }
  c.globalAlpha = 1;
  if (seen(120, 50)) for (let i = -many(7); i <= many(7); i++) {       // mountains
    const x = W / 2 + i * 7 + 2, t = 146 - (Math.abs(i) % 2) * 12 - fixed(i + 9) * 6;
    shape([[x - 13, 80], [x, t], [x + 13, 80]], '#8fa3bd');
    shape([[x - 1.7, t - 9.5], [x, t], [x + 1.7, t - 9.5], [x + 0.6, t - 8], [x - 0.5, t - 9.8]], PALE);
  }
  if (seen(144, 6)) {                                                  // the goat
    const x = 7, y = 146 - fixed(9) * 6 - 0.15, fur = '#f7f1e4';
    for (const d of [-0.5, -0.25, 0.3, 0.5]) shape([[d - 0.07, 0], [d - 0.07, 0.7], [d + 0.07, 0.7], [d + 0.07, 0]], '#5b5563', [x, y]);
    blob(x - 0.3, y + 0.9, 0.42, fur); blob(x + 0.25, y + 0.9, 0.42, fur); blob(x + 0.75, y + 1.35, 0.27, fur); blob(x + 0.84, y + 1.4, 0.05, INK);
    shape([[0.6, 1.55], [0.35, 2], [0.72, 1.62]], '#5b5563', [x, y]); shape([[0.85, 1.12], [0.95, 0.85], [1, 1.15]], fur, [x, y]);
  }
  if (seen(98, 30)) {                                                  // a bank of mist, so the mountains stand on nothing in particular
    c.globalAlpha = 1;
    for (let a = Math.max(0, Math.floor(Y(122) / BAND) * BAND); a < Math.min(h, Y(74)); a += BAND) {
      const y = top - (a + BAND / 2) / s, k = Math.min(1, (122 - y) / 22, (y - 74) / 5);
      if (k > 0) { c.fillStyle = `rgba(233,242,248,${k.toFixed(3)})`; c.fillRect(0, a, w, BAND); }
    }
  }
  if (seen(35, 45)) for (let i = -many(4.2); i <= many(4.2); i++) {    // trees
    const x = W / 2 + i * 4.2, t = 50 + fixed(i + 20) * 18;
    shape([[x - 0.28, 0], [x - 0.2, t], [x + 0.2, t], [x + 0.28, 0]], '#c9bba6');
    for (const [dx, dy, r] of [[-1.9, -3, 2.4], [1.9, -3, 2.4], [0, 0, 3], [0, -6, 2.8]]) blob(x + dx, t + dy, r, '#a9d1a8');
  }
  if (seen(14, 24)) {                                                  // the house, and a cat on its roof
    const x = W / 2 + Math.min(9, Math.max(3, wide - 4));
    shape([[x - 4, 0], [x - 4, 20], [x + 4, 20], [x + 4, 0]], '#efe0c4');
    shape([[x - 5, 19.5], [x, 29], [x + 5, 19.5]], '#c98b78');
    shape([[x + 1.8, 24], [x + 1.8, 30], [x + 3.2, 30], [x + 3.2, 21.6]], '#b57966');
    for (const [a, b] of [[-2.2, 13], [1.2, 13], [-2.2, 6]]) shape([[x + a, b], [x + a, b + 3], [x + a + 1.8, b + 3], [x + a + 1.8, b]], '#a9cfe0');
    shape([[x + 1.2, 0], [x + 1.2, 5], [x + 3.1, 5], [x + 3.1, 0]], '#8a6d5a');
    blob(x - 1.2, 27.4, 0.75, '#5b5563'); blob(x - 1.6, 28.4, 0.5, '#5b5563');
    shape([[x - 2.05, 28.6], [x - 1.95, 29.3], [x - 1.6, 28.8], [x - 1.25, 29.3], [x - 1.15, 28.6]], '#5b5563');
  }
  if (seen(0, 6)) {                                                    // the ground, a fence and grass
    for (let x = W / 2 - Math.ceil(wide); x < W / 2 + wide; x += 1.2) shape([[x, 0], [x, 3], [x + 0.4, 3.5], [x + 0.8, 3], [x + 0.8, 0]], '#f3ead6');
    shape([[W / 2 - wide - 1, 1], [W / 2 - wide - 1, 1.5], [W / 2 + wide + 1, 1.5], [W / 2 + wide + 1, 1]], '#e6d8ba');
    c.fillStyle = '#6fa564'; c.fillRect(0, Y(0), w, h);
    for (let x = W / 2 - Math.ceil(wide); x < W / 2 + wide; x += 0.55) shape([[x, -0.1], [x + 0.2, 0.55 + fixed(x) * 0.4], [x + 0.4, -0.1]], '#6fa564');
    shape([[W / 2 - 1.5, -0.1], [W / 2 - 0.8, 0.45], [W / 2 + 0.8, 0.45], [W / 2 + 1.5, -0.1]], '#7a5a42');
  }
  if (top > 176) for (let i = 0; i < 170; i++) {                       // stars
    const y = 178 + fixed(i) * 96, x = W / 2 + (fixed(i + 300) - 0.5) * 2 * Math.max(wide, 9);
    if (!seen(y, 1)) continue;
    c.globalAlpha = Math.min(1, (y - 176) / 26);
    c.fillStyle = PALE; c.beginPath(); c.arc(X(x), Y(y), Math.max(0.8, (0.04 + fixed(i + 7) * 0.07) * s), 0, 7); c.fill();
  }
  c.globalAlpha = 1;
  if (seen(202, 9)) {                                                  // the moon, with somebody's flag
    const x = W / 2 - Math.min(5, wide - 2);
    blob(x, 202, 6, '#f1e6bd');
    for (const [dx, dy, r] of [[-2, 1.4, 1.1], [1.6, -1.6, 1.4], [1, 3, 0.7], [-1.6, -3, 0.8]]) blob(x + dx, 202 + dy, r, '#dccf9f');
    shape([[x + 1, 207.6], [x + 1, 210], [x + 1.15, 210], [x + 1.15, 207.6]], '#c9c2dd');
    shape([[x + 1.15, 210], [x + 2.6, 209.5], [x + 1.15, 209]], '#d58a7a');
  }
  if (seen(GOAL + 5, 12)) {                                            // the giant's house: a step of cloud, and a light on
    const y = GOAL;
    const n = Math.ceil((g.half + 6) / 2.4), l = leftOf(g) - 1, r = rightOf(g) + 1;      // as wide as the way up, so every vine gets to it
    for (let i = -n; i <= n; i++) blob(W / 2 + i * 2.4, y - 0.4 + fixed(i) * 0.5, 1.7, '#cfd2ee');
    shape([[l, y], [l, y + 9], [r, y + 9], [r, y]], '#8a7fae');
    shape([[l - 1, y + 8.6], [5, y + 14], [r + 1, y + 8.6]], '#6b5f92');
    shape([[3.4, y], [3.4, y + 5.6], [6.6, y + 5.6], [6.6, y]], '#4d3b57');
    blob(6.1, y + 2.6, 0.22, '#f1d074');
    const panes = [];
    for (let a = 0.2; a > l + 0.5; a -= 5) panes.push(a, 9.8 - a - 2);
    for (const a of panes) { shape([[a, y + 4], [a, y + 6.8], [a + 2.2, y + 6.8], [a + 2.2, y + 4]], '#ffdf85'); shape([[a + 1, y + 4], [a + 1, y + 6.8], [a + 1.2, y + 6.8], [a + 1.2, y + 4]], '#8a7fae'); }
    if (g.phase === 'top') {                                           // somebody looks out, at the window nearest the vine
      const a = panes.reduce((p, q) => (Math.abs(q + 1.1 - g.x) < Math.abs(p + 1.1 - g.x) ? q : p)) + 1.3;
      blob(a, y + 5.1, 0.7, '#6b4a3d'); blob(a - 0.25, y + 5.25, 0.12, PALE); blob(a + 0.25, y + 5.25, 0.12, PALE);
    }
  }

  // ---- what is in the way, the raindrops and the buds --------------------------------------------------------------
  const far = s < 9;                                                   // the whole plant in one picture: only the plant
  for (const t of g.things) {
    if (!seen(t.y, 1.5) || (far && !(t.kind === 'bud' && t.got))) continue;
    if (t.kind === 'stone') THINGS[t.of]?.({ c, X, Y, s, edged, ring, poly, px }, t);
    else if (t.kind === 'drop' && !t.got) {
      edged(() => { const a = X(t.x), b = Y(t.y); c.moveTo(a, b - 0.62 * s); c.bezierCurveTo(a + 0.55 * s, b, a + 0.42 * s, b + 0.46 * s, a, b + 0.46 * s); c.bezierCurveTo(a - 0.42 * s, b + 0.46 * s, a - 0.55 * s, b, a, b - 0.62 * s); }, '#3f9be0');
      blob(t.x - 0.13, t.y - 0.1, 0.1, PALE);
    } else if (t.kind === 'bud' && !t.got) {
      edged(ring(t.x, t.y, 0.36), '#f08fae');
      shape([[-0.36, -0.12], [0, -0.52], [0.36, -0.12], [0, -0.22]], '#4f8f4a', [t.x, t.y]);
    }
  }

  // ---- the posts at each side, where the vine turns round: garden posts, all the way up ------------------------------
  if (!far) for (const side of [-1, 1]) {
    const x = side < 0 ? leftOf(g) : rightOf(g), low = Math.max(0, cam - 1), high = Math.min(GOAL, top + 1);
    if (high <= low) continue;
    edged(poly(x, 0, [[0, low], [0, high], [-side * 0.3, high], [-side * 0.3, low]]), '#b98a5a', 0.05);
    for (let y = Math.ceil(low / 2) * 2; y < high; y += 2) shape([[x - side * 0.02, y], [x - side * 0.02, y + 0.12], [x - side * 0.28, y + 0.12], [x - side * 0.28, y]], '#7d5a3a');
  }

  across = view.across || 1;
  // ---- the vine --------------------------------------------------------------------------------------------------------
  const line = () => { c.beginPath(); let on = false; for (const p of [...g.path, [g.x, g.y]]) { if (!seen(p[1], 2)) { on = false; continue; } if (on) c.lineTo(X(p[0]), Y(p[1])); else c.moveTo(X(p[0]), Y(p[1])); on = true; } };
  const stroke = (color, width) => { line(); c.strokeStyle = color; c.lineWidth = width; c.stroke(); };
  const thick = Math.max(3.5, 0.36 * s);
  stroke(PALE, thick + Math.max(3, 0.2 * s)); stroke(INK, thick + Math.max(1, 0.1 * s)); stroke('#3f9a48', thick); stroke('#7cc96b', thick * 0.35);
  const every = far ? 30 : 7;
  for (let i = every; i < g.path.length - 3; i += every) {
    const [x, y] = g.path[i];
    if (!seen(y, 2)) continue;
    const side = (i / every) % 2 ? 1 : -1, z = far ? Math.max(0.55, 5 / s) : 0.62;
    edged(() => { const a = X(x), b = Y(y); c.moveTo(a, b); c.quadraticCurveTo(a + side * z * 0.5 * s, b - z * 0.95 * s, a + side * z * 1.5 * s, b - z * 0.45 * s); c.quadraticCurveTo(a + side * z * 0.8 * s, b + z * 0.35 * s, a, b); }, '#5fb457', 0.05);
  }
  for (const t of g.things) {
    if (t.kind !== 'bud' || !t.got || !seen(t.y, 1.5)) continue;
    const z = far ? Math.max(1, 7 / s) : 1;
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2 + 0.3; edged(ring(t.x + Math.cos(a) * 0.36 * z / across, t.y + Math.sin(a) * 0.36 * z, 0.27 * z), PETALS[t.n % PETALS.length], 0.04); }
    blob(t.x, t.y, 0.27 * z, '#f6cf56');
  }
  if (!far) for (const [side, y] of g.ties) {                          // twine, where a post turned it
    if (!seen(y, 1)) continue;
    const x = (side < 0 ? leftOf(g) : rightOf(g)) - side * 0.42;
    for (const d of [0.1, -0.1]) {
      c.beginPath(); c.moveTo(X(x - 0.42), Y(y + d - 0.06)); c.lineTo(X(x + 0.42), Y(y + d + 0.06));
      c.strokeStyle = INK; c.lineWidth = px(0.17); c.stroke(); c.strokeStyle = '#ffe7a3'; c.lineWidth = px(0.1); c.stroke();
    }
  }
  if (g.phase === 'grow') {                                            // the tip curls the way it is going to go
    c.beginPath();
    c.moveTo(X(g.x), Y(g.y));
    for (let k = 0; k <= 26; k++) {                                    // a spiral that winds in, starting at the tip
      const q = k / 26, a = (g.dir > 0 ? Math.PI : 0) - g.dir * q * 7.6, r = 0.52 * (1 - q * 0.8);
      c.lineTo(X(g.x + g.dir * 0.5 + Math.cos(a) * r), Y(g.y + 0.45 + Math.sin(a) * r));
    }
    c.strokeStyle = PALE; c.lineWidth = px(0.3); c.stroke(); c.strokeStyle = '#2f7d3b'; c.lineWidth = px(0.15); c.stroke();
  } else {                                                             // and at the end there is one big flower
    const z = far ? Math.max(1.4, 13 / s) : 1.4;
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; edged(ring(g.x + Math.cos(a) * 0.55 * z / across, g.y + Math.sin(a) * 0.55 * z, 0.34 * z), '#ffb84d', 0.04); }
    edged(ring(g.x, g.y, 0.42 * z), '#8a5a2b', 0.04);
  }

  if (view.labels) {                                                   // the places it went past
    c.textBaseline = 'middle';
    const size = Math.max(13, Math.min(20, h / 30));
    c.font = `700 ${size}px system-ui, sans-serif`;
    let last = Infinity;
    for (const p of PLACES) {
      if (p.from > g.y || p.id === 'garden') continue;
      const y = Y(p.from), name = p.name.replace(/^the /, ''), tw = c.measureText(name).width;
      if (y > last - size * 1.7) continue;
      last = y;
      const x = Math.min(X(rightOf(g)) + 10, w - tw - 18);
      c.fillStyle = PALE; c.beginPath(); c.roundRect(x - 6, y - size * 0.75, tw + 12, size * 1.5, 6); c.fill();
      c.fillStyle = INK; c.fillText(name, x, y);
    }
  }
}
const PETALS = ['#f59ab5', '#fff1a8', '#c9a2ec', '#ffffff', '#ff9d7a'];

// WHAT IS IN THE WAY, one for each place. Each fills the same circle, so what is seen is what is bumped.
const THINGS = {
  pot({ edged, poly }, t) {
    edged(poly(t.x, t.y, [[-0.6, 0.3], [-0.42, -0.75], [0.42, -0.75], [0.6, 0.3]]), '#c8714a');
    edged(poly(t.x, t.y, [[-0.76, 0.3], [-0.76, 0.62], [0.76, 0.62], [0.76, 0.3]]), '#dc8a60');
  },
  kite({ c, X, Y, s, edged, poly, px }, t) {
    c.beginPath(); c.moveTo(X(t.x), Y(t.y - 0.8)); c.bezierCurveTo(X(t.x + 0.6), Y(t.y - 1.4), X(t.x - 0.6), Y(t.y - 1.8), X(t.x + 0.1), Y(t.y - 2.4)); c.strokeStyle = INK; c.lineWidth = px(0.06); c.stroke();
    edged(poly(t.x, t.y, [[0, 0.95], [0.72, 0.15], [0, -0.85], [-0.72, 0.15]]), '#e8574e');
    c.beginPath(); c.moveTo(X(t.x), Y(t.y) - 0.95 * s); c.lineTo(X(t.x), Y(t.y) + 0.85 * s); c.moveTo(X(t.x) - 0.72 * s, Y(t.y + 0.15)); c.lineTo(X(t.x) + 0.72 * s, Y(t.y + 0.15)); c.stroke();
  },
  owl({ edged, ring, poly }, t) {
    edged(poly(t.x, t.y, [[-0.62, 0.95], [-0.2, 0.62], [0.2, 0.62], [0.62, 0.95], [0.72, -0.2], [0.35, -0.8], [-0.35, -0.8], [-0.72, -0.2]]), '#9a7350');
    for (const d of [-0.28, 0.28]) { edged(ring(t.x + d, t.y + 0.28, 0.25), '#fff6d8', 0.04); edged(ring(t.x + d, t.y + 0.28, 0.07), INK, 0.02); }
    edged(poly(t.x, t.y, [[-0.12, 0.05], [0.12, 0.05], [0, -0.18]]), '#f2a93b', 0.03);
  },
  cloud({ c, X, Y, s }, t) {
    const puffs = [[-0.45, -0.12, 0.42], [0.45, -0.12, 0.42], [0, 0.2, 0.55], [0, -0.25, 0.45]];
    for (const [more, fill] of [[0.12, PALE], [0.06, INK], [0, '#8d98ad']]) for (const [a, b, r] of puffs) { c.fillStyle = fill; c.beginPath(); c.arc(X(t.x + a), Y(t.y + b), (r + more) * s, 0, 7); c.fill(); }
  },
  balloon({ c, X, Y, s, edged, ring, poly, px }, t) {
    c.beginPath(); for (const d of [-0.22, 0.22]) { c.moveTo(X(t.x + d * 1.6), Y(t.y - 0.2)); c.lineTo(X(t.x + d), Y(t.y - 0.7)); } c.strokeStyle = INK; c.lineWidth = px(0.06); c.stroke();
    edged(ring(t.x, t.y + 0.25, 0.62), '#e0566f');
    c.fillStyle = '#ffd98a'; c.beginPath(); c.ellipse(X(t.x), Y(t.y + 0.25), 0.22 * s, 0.6 * s, 0, 0, 7); c.fill();
    edged(poly(t.x, t.y, [[-0.24, -0.6], [0.24, -0.6], [0.2, -0.92], [-0.2, -0.92]]), '#a8763e');
  },
  rock({ edged, poly, ring }, t) {
    edged(poly(t.x, t.y, [[-0.75, 0.1], [-0.4, 0.68], [0.25, 0.75], [0.78, 0.25], [0.6, -0.5], [0, -0.78], [-0.6, -0.5]]), '#c4bfd3');
    edged(ring(t.x - 0.2, t.y + 0.2, 0.16), '#a39dba', 0.03); edged(ring(t.x + 0.25, t.y - 0.2, 0.12), '#a39dba', 0.03);
  },
  comet({ c, X, Y, s, edged, ring }, t) {
    c.globalAlpha = 0.75; c.fillStyle = '#9fd6f5'; c.beginPath(); c.moveTo(X(t.x - 0.4), Y(t.y - 0.5)); c.lineTo(X(t.x + 2.1), Y(t.y + 1.5)); c.lineTo(X(t.x + 0.45), Y(t.y - 0.4)); c.fill(); c.globalAlpha = 1;
    edged(ring(t.x, t.y, 0.68), '#ffe08a'); edged(ring(t.x - 0.2, t.y + 0.1, 0.07), INK, 0.01); edged(ring(t.x + 0.2, t.y + 0.1, 0.07), INK, 0.01);
    c.beginPath(); c.arc(X(t.x), Y(t.y - 0.08), 0.2 * s, 0.2, Math.PI - 0.2); c.strokeStyle = INK; c.lineWidth = Math.max(1, 0.06 * s); c.stroke();
  },
};
