// night_sky_draw.js: THE PICTURE OF TONIGHT'S SKY. One still drawing, made again only when something moves (night_sky.js works out
// where everything is). The sky keeps its own dark colors in every theme, as a photograph would; the words are in the panel.
//
// The moon and planets are drawn bigger than they look outside, or the moon would be a few dots across. Everything else is to scale:
// this is a camera pointed at a spot, so what is beside what, and how far, is what somebody will see.

import { STARS, LINES } from './night_sky_stars.js';

const R = Math.PI / 180;
const INK = '#070b1c';
const VEIL = 'rgba(38,58,66,.62)';                  // over what the ground hides: a different color from the sky, and stars still show through
const vec = (alt, az) => [Math.cos(alt * R) * Math.sin(az * R), Math.cos(alt * R) * Math.cos(az * R), Math.sin(alt * R)];
const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];

/** A camera { alt, az, fov (degrees across the shorter side), w, h }: gives (alt, az) => [x, y, how far in front]. */
export function camera({ alt, az, fov, w, h }) {
  const f = vec(alt, az), r = [Math.cos(az * R), -Math.sin(az * R), 0], u = vec(alt + 90, az);
  const k = Math.min(w, h) / (4 * Math.tan((fov * R) / 4));       // a stereographic picture: shapes keep their shape out to the edges
  return (pAlt, pAz) => {
    const p = vec(pAlt, pAz), z = dot(p, f), m = (2 * k) / Math.max(0.05, 1 + z);
    return [w / 2 + m * dot(p, r), h / 2 - m * dot(p, u), z];
  };
}

/** A point one degree from `a` on the way to `b`, as [alt, az]. */
export function toward(a, b) {
  const p = vec(a.alt, a.az), q = vec(b.alt, b.az), d = dot(p, q);
  const t = q.map((v, i) => v - d * p[i]), n = Math.hypot(...t) || 1;
  const s = p.map((v, i) => v * Math.cos(R) + (t[i] / n) * Math.sin(R));
  return [Math.asin(Math.max(-1, Math.min(1, s[2]))) / R, Math.atan2(s[0], s[1]) / R];
}

const starColor = (bv) => (bv < 0 ? '#cfe0ff' : bv < 0.4 ? '#f3f6ff' : bv < 0.9 ? '#fff4dc' : bv < 1.4 ? '#ffd9a8' : '#ffb98a');
const PLANET = { venus: ['#fff7dd', 1.25], jupiter: ['#f3dcb8', 1.2], mars: ['#ff9b6b', 1], saturn: ['#f2dfa0', 1.05], mercury: ['#d9d3ca', 0.8] };

function disc(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }

// `sunward` and `north`: which way, on the picture, the sun and the pole are from the moon.
function moon(c, x, y, r, lit, sunward, north) {
  c.save();
  c.translate(x, y);
  const glow = c.createRadialGradient(0, 0, r * 0.9, 0, 0, r * 2.4);
  glow.addColorStop(0, `rgba(255,248,220,${0.1 + 0.28 * lit})`); glow.addColorStop(0.4, `rgba(255,248,220,${0.02 + 0.09 * lit})`); glow.addColorStop(1, 'rgba(255,248,220,0)');
  c.fillStyle = glow; disc(c, 0, 0, r * 2.4);
  c.fillStyle = '#2b3150'; disc(c, 0, 0, r);
  c.rotate(sunward);
  c.fillStyle = '#fbf4dc';
  c.beginPath();
  c.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
  const k = (1 - 2 * lit) * r;                               // where the edge of the light crosses the middle
  c.ellipse(0, 0, Math.abs(k), r, 0, Math.PI / 2, -Math.PI / 2, k > 0);
  c.fill();
  c.clip();
  c.rotate(north + Math.PI / 2 - sunward);
  c.fillStyle = 'rgba(150,145,140,.38)';                     // the dark seas, roughly where they are
  for (const [a, b, s] of [[-0.35, -0.38, 0.3], [0.15, -0.42, 0.2], [0.38, -0.2, 0.22], [0.58, 0.1, 0.15], [-0.5, 0.12, 0.32], [-0.2, 0.42, 0.2], [0.7, -0.32, 0.1]]) disc(c, a * r, b * r, s * r);
  c.restore();
}

// `taken`: the boxes of the words already there. A word that would land on one moves down a line or two, and is left out if that is no
// better, unless it `stays`. Two planets can stand close together, and near the horizon they meet the names of the directions.
function word(c, text, x, y, size, w, h, color = '#f4f6ff', taken = [], stays = true) {
  c.font = `700 ${size}px system-ui, sans-serif`;
  c.textAlign = 'center';
  const half = c.measureText(text).width / 2 + 6;
  x = Math.max(half, Math.min(w - half, x)); y = Math.max(size + 4, Math.min(h - 6, y));
  const box = (at) => ({ l: x - half, r: x + half, t: at - size, b: at + size * 0.25 });
  const free = (q) => q.b <= h && !taken.some((o) => q.l < o.r && q.r > o.l && q.t < o.b && q.b > o.t);
  const at = [y, y + size * 1.2, y + size * 2.4].find((v) => free(box(v)));
  if (at === undefined && !stays) return;
  y = at ?? y;
  taken.push(box(y));
  c.lineWidth = Math.max(3, size / 4); c.strokeStyle = INK; c.strokeText(text, x, y);
  c.fillStyle = color; c.fillText(text, x, y);
}

const COMPASS = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];

/**
 * Draw it.
 * scene: { stars (starsAt), bodies [{ id, name, alt, az }], sun { alt, az }, lit (moonLit), lat, chosen (an id or ''), lines 'one' | 'all' | 'none' }
 * view:  { alt, az, fov, w, h }
 */
export function draw(c, scene, view) {
  const { w, h } = view, small = Math.min(w, h);
  const to = camera(view);
  const inside = ([x, y, z]) => z > -0.2 && x > -40 && x < w + 40 && y > -40 && y < h + 40;
  c.lineJoin = c.lineCap = 'round';
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, INK); sky.addColorStop(0.55, '#0e1534'); sky.addColorStop(1, scene.sun.alt > -14 ? '#3a4a78' : '#1a2348');
  c.fillStyle = sky; c.fillRect(0, 0, w, h);

  const pts = scene.stars.map((s) => to(s.alt, s.az));
  const size = Math.max(0.7, small / 520);
  // The lines first, so the stars sit on them.
  for (const [id, lines] of Object.entries(LINES)) {
    const on = id === scene.chosen;
    if (scene.lines === 'none' || (!on && scene.lines !== 'all')) continue;
    c.strokeStyle = on ? 'rgba(255,214,120,.95)' : 'rgba(150,175,235,.4)';
    c.lineWidth = (on ? 2.4 : 1.2) * Math.max(1, size);
    for (const [a, b] of lines) {
      if (pts[a][2] < 0 || pts[b][2] < 0) continue;
      c.beginPath(); c.moveTo(pts[a][0], pts[a][1]); c.lineTo(pts[b][0], pts[b][1]); c.stroke();
    }
  }
  STARS.forEach((s, i) => {
    if (!inside(pts[i])) return;
    c.fillStyle = starColor(s.bv);
    c.globalAlpha = Math.min(1, 0.45 + (4.8 - s.mag) * 0.2);
    disc(c, pts[i][0], pts[i][1], Math.max(0.7, (5 - s.mag) * 0.78) * size);
  });
  c.globalAlpha = 1;

  const label = Math.max(15, small / 21), names = [];
  for (const b of scene.bodies) {
    const p = to(b.alt, b.az), on = b.id === scene.chosen;
    if (!inside(p)) continue;
    let r;
    if (b.id === 'moon') {
      r = small * (on ? 0.1 : 0.045);
      const way = (q) => { const s = to(...toward(b, q)); return Math.atan2(s[1] - p[1], s[0] - p[0]); };
      moon(c, p[0], p[1], r, scene.lit, way(scene.sun), way({ alt: scene.lat, az: 0 }));
    } else {
      const [color, much] = PLANET[b.id];
      r = small * (on ? 0.028 : 0.011) * much;
      c.fillStyle = color;
      c.globalAlpha = 0.18; disc(c, p[0], p[1], r * 2); c.globalAlpha = 1;
      disc(c, p[0], p[1], r);
      if (b.id === 'saturn' && on) { c.strokeStyle = '#d9c48a'; c.lineWidth = r * 0.28; c.beginPath(); c.ellipse(p[0], p[1], r * 2, r * 0.6, -0.35, 0, 7); c.stroke(); }
    }
    // Written last, over the ground, the one being shown first. What the ground hides is named more quietly.
    names[on ? 'unshift' : 'push']([b.name.replace(/^The m/, 'M'), p[0], p[1] + r * 1.5 + label, label * (on ? 1.1 : 0.85), w, h, b.alt < 0 ? '#b9c4e6' : undefined]);
  }

  // THE HORIZON, AND THE SKY UNDER IT (2026-12-25). Black hills used to fill the bottom of the picture. Mike: "maybe it could even just
  // extend and show, like, what you wouldn't see ... have, like, a horizon line". So everything is drawn all the way round, and what the
  // ground is hiding just now lies under a veil: seen, and plainly not the part to look for outside.
  const edge = [], taken = [];
  for (let a = -150; a <= 150; a += 3) {
    const p = to(0, view.az + a);
    if (p[2] > -0.7) edge.push(p);
  }
  if (edge.some((p) => p[1] < h + 5 && p[0] > 0 && p[0] < w)) {
    const path = () => { c.beginPath(); edge.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); };
    path();
    c.lineTo(Math.max(6 * w, edge[edge.length - 1][0]), h * 4); c.lineTo(Math.min(-5 * w, edge[0][0]), h * 4); c.closePath();
    c.fillStyle = VEIL; c.fill();
    path();
    c.strokeStyle = '#ffd678'; c.lineWidth = Math.max(2, small / 220); c.stroke();
    COMPASS.forEach((name, i) => {
      const p = to(0, i * 45), s = Math.max(14, small / 24);
      if (p[2] > 0 && p[0] > s && p[0] < w - s && p[1] < h) word(c, name, p[0], p[1] + s * 1.3, s, w, h, '#ffd678', taken);
    });
    // What the line is, once, where there is room under it for the words.
    const mid = to(0, view.az), s = Math.max(14, small / 28);
    if (h - mid[1] > s * 4.2) word(c, 'Below the horizon', w / 2, Math.min(h - s, mid[1] + s * 3.6), s, w, h, '#b9c4e6', taken, false);
  }
  const picked = scene.bodies.some((b) => b.id === scene.chosen);
  names.forEach((n, i) => word(c, ...n, taken, picked && i === 0));
}
