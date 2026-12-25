// lighthouse_draw.js — THE PICTURE OF LITTLE LIGHTHOUSE on a canvas: the sea, the beam, the boats and the island (row 2.304).
//
// Kept from the panel so it can be drawn on its own (the test page, a picture for the library). Everything is drawn here: no image
// files. `drawLighthouse(c, { w, h, g, time, still })`; `time` is ms for the bobbing and the waves, and does not move with `still`.
//
// THE COLORS ARE THE PICTURE'S OWN, not the theme's: it is night whatever the theme is, and the sky goes to morning as the night
// goes by. A boat in the dark still shows, as a pale outline with a small lamp, so nobody has to guess where to point the light.
// NOTHING FLASHES: the beam is one soft shape that takes nearly five seconds to go round at its fastest, and a boat's glow comes up over a moment.

import { HARBOUR, LEVELS, morning, whaleUp, WHALE_MS } from './lighthouse.js';

const TAU = Math.PI * 2;
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c, o = 1) => `rgba(${c[0]},${c[1]},${c[2]},${o})`;
// Night, the hour before dawn, morning: the middle of the sea and its edge. At night the two are close, or the island seems to glow.
const SEA = [[0, [20, 44, 86], [9, 20, 48]], [0.7, [44, 74, 132], [26, 34, 82]], [0.92, [120, 112, 160], [92, 70, 122]], [1, [118, 178, 204], [240, 178, 140]]];
function seaAt(p) {
  let i = 1;
  while (i < SEA.length - 1 && p > SEA[i][0]) i++;
  const [p0, a0, b0] = SEA[i - 1], [p1, a1, b1] = SEA[i], t = Math.max(0, Math.min(1, (p - p0) / (p1 - p0)));
  return [mix(a0, a1, t), mix(b0, b1, t)];
}
/**
 * Where a place on the sea is on the canvas, and `s`, a hundredth of the shorter side. `lamp` is where the light is.
 *
 * MEASURED FROM THE LAMP, so an angle in the rules is a straight line from the lamp in the picture: the beam starts at the lamp, and what
 * it covers is exactly what is lit. (Until 2026-12-24 it was measured from the middle of the island, and the light seemed to come from there.)
 */
export function placer(w, h) {
  const s = Math.min(w, h) / 100, cx = w / 2, mid = h * 0.52;
  const rx = Math.max(10, w / 2 - 7 * s), ry = Math.max(10, h * 0.46 - 6 * s);
  const cy = mid + 5 * s, lamp = [cx, cy - 19.6 * s];      // the island sits a little low, so there is sea behind the tower too
  const at = (a, r) => {
    let dx = Math.cos(a) * rx, dy = Math.sin(a) * ry;
    const n = Math.hypot(dx, dy); dx /= n; dy /= n;
    // To the edge of the sea along this line, and to the shore: further in front, where the island is, than behind the tower.
    const oy = lamp[1] - mid, A = (dx / rx) ** 2 + (dy / ry) ** 2, B = (oy * dy) / ry ** 2, C = (oy / ry) ** 2 - 1;
    const out = (-B + Math.sqrt(Math.max(0, B * B - A * C))) / A, k = Math.max(0, dy);
    const shore = (12 + 22.5 * k * k * (3 - 2 * k)) * s, d = shore + (out - shore) * Math.max(0, (r - HARBOUR) / (1 - HARBOUR));
    return [cx + dx * d, lamp[1] + dy * d];
  };
  return { s, cx, cy, rx, ry, lamp, at };
}

function boat(c, x, y, s, b, lit, bob, left) {
  c.save();
  c.translate(x, y + bob);
  c.scale(left ? -s : s, s);
  c.lineJoin = 'round'; c.lineWidth = 0.7;
  const line = lit ? '#fff6d8' : 'rgba(190,206,236,.9)';
  const part = (color, draw) => { c.beginPath(); draw(); c.closePath(); c.fillStyle = lit ? color : '#22345c'; c.fill(); c.strokeStyle = line; c.stroke(); };
  if (b.kind === 'ferry') {
    part('#f4efe2', () => c.rect(-4.6, -4.2, 8, 3.2));
    part('#e0793f', () => c.rect(-1.4, -7.4, 2.2, 3.2));
    part('#2f6f8f', () => { c.moveTo(-7, -1); c.lineTo(7.4, -1); c.lineTo(5.6, 2.6); c.lineTo(-5.8, 2.6); });
    c.fillStyle = lit ? '#ffd76a' : 'rgba(255,215,106,.5)';
    for (const wx of [-3.4, -1.2, 1]) c.fillRect(wx, -3.3, 1.3, 1.3);
  } else if (b.kind === 'sail') {
    part('#fbf7ec', () => { c.moveTo(0.4, -10); c.lineTo(5, -1.8); c.lineTo(0.4, -1.8); });
    part('#e8574f', () => { c.moveTo(-0.5, -8.6); c.lineTo(-0.5, -1.8); c.lineTo(-4, -1.8); });
    part('#8a5a34', () => { c.moveTo(-5, -0.9); c.lineTo(5.4, -0.9); c.lineTo(3.4, 2.2); c.lineTo(-3.6, 2.2); });
  } else {
    part('#f1c27d', () => c.arc(0, -3.4, 1.25, 0, TAU));
    part('#4f9d69', () => c.rect(-1.5, -2.3, 3, 2.4));
    part('#c98b4b', () => { c.moveTo(-4.8, -0.6); c.lineTo(4.8, -0.6); c.lineTo(3.2, 2.1); c.lineTo(-3.2, 2.1); });
  }
  c.fillStyle = '#ffd76a';
  c.beginPath(); c.arc(4.4, -1.8, lit ? 0.9 : 0.75, 0, TAU); c.fill();
  c.restore();
}

function whale(c, x, y, s, up, met, time) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.globalAlpha *= up;
  c.fillStyle = met ? '#7fa8d8' : '#4b6d9f'; c.strokeStyle = '#d6e4fa'; c.lineWidth = 0.7;
  c.beginPath(); c.moveTo(-8, 2); c.quadraticCurveTo(-7, -5.5, 1, -5); c.quadraticCurveTo(7, -4.6, 8.6, 2); c.closePath(); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(-8, 2); c.quadraticCurveTo(-11.5, -1, -12.5, -5.4); c.quadraticCurveTo(-10.4, -3.8, -9, -4.6); c.quadraticCurveTo(-9, -1, -6.6, 0); c.fill(); c.stroke();
  c.fillStyle = '#10203c'; c.beginPath(); c.arc(4.6, -1.4, 0.7, 0, TAU); c.fill();
  c.strokeStyle = '#10203c'; c.lineWidth = 0.5; c.beginPath(); c.arc(5.4, -0.4, 1.6, 0.3, 1.6); c.stroke();
  if (met) {
    c.strokeStyle = '#eaf4ff'; c.lineWidth = 0.9; c.lineCap = 'round';
    const hop = 1 + Math.sin(time / 260) * 0.12;
    for (const d of [-1, 0, 1]) { c.beginPath(); c.moveTo(1, -5.6); c.quadraticCurveTo(1 + d * 1.4, -11 * hop, 1 + d * 4.2, -9.4 * hop + Math.abs(d) * 1.6); c.stroke(); }
  }
  c.restore();
}

function island(c, x, y, s, lights, lamp, day) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  const dim = 0.45 * (1 - day), shade = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return rgb(mix(v, [18, 30, 66], dim)); };
  const blob = (color, rx, ry, dy) => { c.fillStyle = shade(color); c.beginPath(); c.ellipse(0, dy, rx, ry, 0, 0, TAU); c.fill(); };
  blob('#e8f2f8', 20.5, 12.4, 1.6); blob('#d9c08c', 19, 11, 1); blob('#6ea35c', 16, 8.6, -0.4);
  // The cottages: a window is lit for each boat brought home, so the island fills with light as the night goes on.
  const spots = [[-12, 0], [-6.6, 3.8], [6.6, 3.9], [12, 0.2], [-8, -4], [8.4, -3.8], [0, 6.4]];
  const roofs = ['#c8553d', '#3f7d9c', '#d99a3a', '#8a5fa8', '#c8553d', '#3f7d9c', '#d99a3a'];
  [...spots.keys()].sort((a, b) => spots[a][1] - spots[b][1]).forEach((i) => {
    const [hx, hy] = spots[i];
    c.fillStyle = shade('#f4ead2'); c.fillRect(hx - 2.2, hy - 3, 4.4, 3.2);
    c.fillStyle = shade(roofs[i]); c.beginPath(); c.moveTo(hx - 2.9, hy - 2.9); c.lineTo(hx, hy - 5.4); c.lineTo(hx + 2.9, hy - 2.9); c.closePath(); c.fill();
    for (const [j, wx] of [[0, -1.5], [1, 0.4]]) {
      const on = lights > i + j * spots.length;
      c.fillStyle = on ? '#ffdf7a' : shade('#5a6478');
      c.fillRect(hx + wx, hy - 2.2, 1.2, 1.4);
      if (on) { c.fillStyle = 'rgba(255,223,122,.16)'; c.beginPath(); c.arc(hx + wx + 0.6, hy - 1.5, 1.5, 0, TAU); c.fill(); }
    }
  });
  // The tower.
  const half = (yy) => 2.4 + (yy + 17) * 0.075;
  for (let k = 0; k < 5; k++) {
    const y0 = -17 + k * 3.7, y1 = y0 + 3.7;
    c.fillStyle = shade(k % 2 ? '#fbf7ec' : '#d8453e');
    c.beginPath(); c.moveTo(-half(y0), y0); c.lineTo(half(y0), y0); c.lineTo(half(y1), y1); c.lineTo(-half(y1), y1); c.closePath(); c.fill();
  }
  c.fillStyle = shade('#33405e'); c.fillRect(-3.4, -18, 6.8, 1.2);
  c.fillStyle = lamp ? '#fff2b0' : '#cfd8e6'; c.fillRect(-2, -21.4, 4, 3.5);
  c.fillStyle = shade('#d8453e'); c.beginPath(); c.moveTo(-2.9, -21.2); c.lineTo(0, -24.4); c.lineTo(2.9, -21.2); c.closePath(); c.fill();
  c.restore();
}

export function drawLighthouse(c, { w, h, g, time = 0, still = false }) {
  if (!(w > 0) || !(h > 0) || !g) return;
  const { s, cx, cy, lamp: top, at } = placer(w, h), t = still ? 0 : time;
  const day = morning(g), dawn = g.phase === 'dawn' ? Math.min(1, still ? 1 : g.restMs / 2500) : 0;
  // From where the night had got to, into morning over a couple of seconds.
  const p = g.phase === 'dawn' ? (g.dawnFrom ?? 0.9) + (1 - (g.dawnFrom ?? 0.9)) * dawn : day * 0.92;
  const [mid, edge] = seaAt(p);
  const big = Math.hypot(w, h) / 2;
  const sea = c.createRadialGradient(cx, cy, 10 * s, cx, cy, big);
  sea.addColorStop(0, rgb(mid)); sea.addColorStop(1, rgb(edge));
  c.fillStyle = sea; c.fillRect(0, 0, w, h);

  // Small waves, in rings so they lie on the water.
  c.lineWidth = Math.max(1, 0.45 * s); c.lineCap = 'round'; c.strokeStyle = `rgba(200,222,250,${0.16 + 0.2 * p})`;
  for (let i = 0; i < 46; i++) {
    const a = i * 2.39996, r = 0.34 + 0.86 * Math.sqrt((i + 0.5) / 46), [x, y] = at(a, r);
    const dx = Math.sin(t / 1900 + i) * 1.4 * s, q = (1.8 + (i % 3) * 0.6) * s;
    c.beginPath(); c.moveTo(x - q + dx, y); c.quadraticCurveTo(x - q / 2 + dx, y - 0.9 * s, x + dx, y); c.quadraticCurveTo(x + q / 2 + dx, y - 0.9 * s, x + q + dx, y); c.stroke();
  }

  // ONE BEAM, FROM THE LAMP (Mike, 2026-12-24: it "almost seems like it's coming from the ground as well"). It was two, and the brighter
  // one came from the middle of the island. Three widths, so the edge is soft; the widest is exactly what the rules count as lit.
  const glow = 1 - dawn;
  const light = (o) => {
    const half = LEVELS[g.level].half, beam = c.createRadialGradient(top[0], top[1], 2 * s, top[0], top[1], Math.max(w, h) * 1.1);
    beam.addColorStop(0, `rgba(255,242,180,${0.26 * o})`); beam.addColorStop(0.55, `rgba(255,240,180,${0.13 * o})`); beam.addColorStop(1, `rgba(255,240,190,${0.05 * o})`);
    c.fillStyle = beam;
    for (const wide of [half, half * 0.84, half * 0.62]) {
      c.beginPath(); c.moveTo(top[0], top[1]);
      for (let i = 0; i <= 12; i++) c.lineTo(...at(g.beam - wide + (2 * wide * i) / 12, 2.6));
      c.closePath(); c.fill();
    }
  };
  if (glow > 0) light(glow);

  // Back to front, the island among them, so a boat behind the tower is behind it.
  const things = [];
  for (const b of g.boats) {
    if (b.home || (g.phase === 'night' && g.t < b.at)) continue;
    const [x, y] = at(b.a, b.r), lit = b.litMs > 0 || b.late;
    const fade = still || g.control === 'step' || g.phase === 'dawn' ? 1 : Math.min(1, (g.t - b.at) / 900);
    things.push({ y, draw() {
      c.globalAlpha = fade;
      if (lit && g.phase === 'night') { c.fillStyle = 'rgba(255,240,170,.28)'; c.beginPath(); c.ellipse(x, y, 8.5 * s, 5.4 * s, 0, 0, TAU); c.fill(); }
      boat(c, x, y, s, b, lit, Math.sin(t / 620 + b.id * 1.7) * 0.5 * s, x > cx);
      c.globalAlpha = 1;
    } });
  }
  if (whaleUp(g)) {
    const [x, y] = at(g.whale.a, g.whale.r), age = g.t - g.whale.at;
    const up = still ? 1 : Math.max(0, Math.min(1, age / 900, (WHALE_MS - age) / 900));
    things.push({ y, draw: () => { c.globalAlpha = 1; whale(c, x, y + Math.sin(t / 900) * 0.6 * s, s, g.whale.met ? Math.min(1, (WHALE_MS - age) / 900) : up, g.whale.met, t); c.globalAlpha = 1; } });
  }
  things.push({ y: cy, draw() {
    island(c, cx, cy, s, g.home, glow > 0.2, Math.max(0, (p - 0.7) / 0.3));
    // Turned towards us, the beam passes in front of the tower and over the island. Without this it is cut off by them, and starts at
    // the shore. It comes on as the beam comes round, so there is no jump.
    const front = Math.max(0, Math.min(1, Math.sin(g.beam) * 2));
    if (glow > 0 && front > 0) {
      c.save(); c.beginPath(); c.ellipse(cx, cy + 1.6 * s, 20.5 * s, 12.4 * s, 0, 0, TAU);
      c.rect(cx - 3.6 * s, cy - 19.6 * s, 7.2 * s, 9 * s); c.clip(); light(glow * front); c.restore();
    }
    if (glow > 0) {      // the lamp, the brightest thing in the picture; it does not change as the light goes round
      const halo = c.createRadialGradient(top[0], top[1], 0.5 * s, top[0], top[1], 8 * s);
      halo.addColorStop(0, `rgba(255,250,215,${0.85 * glow})`); halo.addColorStop(0.3, `rgba(255,240,170,${0.4 * glow})`); halo.addColorStop(1, 'rgba(255,240,170,0)');
      c.fillStyle = halo; c.beginPath(); c.arc(top[0], top[1], 8 * s, 0, TAU); c.fill();
    }
  } });
  things.sort((m, n) => m.y - n.y).forEach((x) => x.draw());
}
