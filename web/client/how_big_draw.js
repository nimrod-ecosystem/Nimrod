// how_big_draw.js — THE PICTURES FOR THE LADDER OF SIZES (how_big.js): everything drawn from shapes here, no pictures loaded.
//
// Each thing is drawn in its own box, `r.w` by `r.h` with its size as 1, y down. The scene keeps its own colours, as a photo does:
// pale under the microscope, a sky for what you could walk up to, dark for space. The words round it are the theme's.

import { RUNGS, placed, likePair } from './how_big.js';

const TAU = Math.PI * 2;
const INK = '#22303f';
// The sky behind each part of the ladder: [the rung it is at, top, bottom, ground]. In between it blends.
const SKIES = [
  [0, [214, 236, 240], [240, 248, 246], [176, 210, 214]], [6, [226, 238, 240], [247, 246, 238], [196, 186, 160]],
  [9, [190, 222, 242], [240, 246, 246], [150, 186, 128]], [16, [120, 176, 224], [226, 240, 246], [128, 168, 116]],
  [17.4, [70, 110, 160], [150, 180, 205], [150, 168, 140]], [18, [13, 18, 44], [24, 32, 70], [24, 32, 70]], [27, [9, 10, 28], [22, 18, 52], [22, 18, 52]],
];
const mix = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
export function skyAt(u) {
  let i = 0;
  while (i < SKIES.length - 2 && u > SKIES[i + 1][0]) i++;
  const a = SKIES[i], b = SKIES[i + 1], f = Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0])));
  return [1, 2, 3].map((k) => mix(a[k], b[k], f));
}
const css = (c) => `rgb(${c.join(',')})`;
/** Whether what is written on the ground is light on dark. */
export const darkAt = (u) => skyAt(u)[2][1] < 110;

// ---- the shapes: x, y in the thing's own box -------------------------------------------------------------------------
const fill = (c, color) => { c.fillStyle = color; c.fill(); };
const line = (c, color, w) => { c.strokeStyle = color; c.lineWidth = w; c.stroke(); };
const disc = (c, x, y, r, color) => { c.beginPath(); c.arc(x, y, r, 0, TAU); fill(c, color); };
const oval = (c, x, y, rx, ry, color, turn = 0) => { c.beginPath(); c.ellipse(x, y, rx, ry, turn, 0, TAU); fill(c, color); };
const path = (c, d) => { const p = new Path2D(d); return { fill(color) { c.fillStyle = color; c.fill(p); }, line(color, w) { c.strokeStyle = color; c.lineWidth = w; c.stroke(p); } }; };
const strokes = (c, pts, color, w) => { c.beginPath(); pts.forEach(([x0, y0, x1, y1]) => { c.moveTo(x0, y0); c.lineTo(x1, y1); }); line(c, color, w); };
/** A polyline: one bent leg. */
const bent = (c, pts, color, w) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); line(c, color, w); };
/** The same scatter every time: a number from 0 to 1 for each n. */
const speck = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
const planet = (c, color, inside) => {
  c.save(); c.beginPath(); c.arc(0.5, 0.5, 0.5, 0, TAU); c.fillStyle = color; c.fill(); c.clip();
  inside?.();
  oval(c, 0.95, 0.62, 0.42, 0.62, 'rgba(6,10,30,.28)'); c.restore();
};
const starGlow = (c, x, y, r, color) => {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, '#fff'); g.addColorStop(0.25, color); g.addColorStop(1, 'rgba(255,255,255,0)'); disc(c, x, y, r, g);
};
const ring = (c, color, w) => { c.beginPath(); c.arc(0.5, 0.5, 0.5 - w / 2, 0, TAU); line(c, color, w); };
function trip(c, y) { c.save(); c.setLineDash([0.018, 0.014]); strokes(c, [[0.11, y, 0.86, y]], '#aab4e6', 0.006); c.restore(); }
function spiral(c, x, y, rx, ry, n) {
  c.save(); c.translate(x, y); c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, 'rgba(255,236,190,.95)'); g.addColorStop(0.2, 'rgba(215,190,240,.5)'); g.addColorStop(1, 'rgba(110,130,230,0)'); disc(c, 0, 0, 1, g);
  for (let i = 0; i < n; i++) {
    const t = Math.sqrt(speck(i)), a = t * 5.4 + (i % 2) * Math.PI + (speck(i + 500) - 0.5) * 0.7;
    disc(c, Math.cos(a) * t, Math.sin(a) * t, 0.006 + speck(i + 50) * 0.01, i % 6 ? '#dfe6ff' : '#ffd9a0');
  }
  c.restore();
}

export const DRAW = {
  atom(c) {
    const g = c.createRadialGradient(0.5, 0.5, 0, 0.5, 0.5, 0.5);
    g.addColorStop(0, 'rgba(58,110,190,.8)'); g.addColorStop(0.5, 'rgba(84,140,214,.5)'); g.addColorStop(1, 'rgba(110,165,230,.16)');
    disc(c, 0.5, 0.5, 0.5, g); disc(c, 0.5, 0.5, 0.012, '#b3261e');
  },
  dna(c) {
    const wave = (y, p) => 0.5 + 0.42 * Math.sin((y / 2.3) * TAU * 1.15 + p);
    for (let i = 0; i < 16; i++) { const y = 0.07 + i * 0.144; strokes(c, [[wave(y, 0), y, wave(y, Math.PI), y]], ['#e0a030', '#4f9d69', '#c9564a', '#5a7fc0'][i % 4], 0.05); }
    for (const [p, color] of [[0, '#2f5d9b'], [Math.PI, '#7a4a96']]) {
      c.beginPath();
      for (let i = 0; i <= 60; i++) { const y = 0.05 + (i / 60) * 2.2; if (i) c.lineTo(wave(y, p), y); else c.moveTo(wave(y, p), y); }
      line(c, color, 0.09);
    }
  },
  virus(c) {
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * TAU, x = Math.cos(a), y = Math.sin(a), color = i % 4 ? '#c0503c' : '#3f7f8c';
      strokes(c, [[0.5 + x * 0.36, 0.5 + y * 0.36, 0.5 + x * 0.47, 0.5 + y * 0.47]], color, 0.022);
      disc(c, 0.5 + x * 0.47, 0.5 + y * 0.47, 0.028, color);
    }
    disc(c, 0.5, 0.5, 0.39, '#e39a72'); disc(c, 0.5, 0.5, 0.33, '#f0bd98');
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; oval(c, 0.5 + Math.cos(a) * 0.17, 0.5 + Math.sin(a) * 0.17, 0.085, 0.025, '#a8553f', a + 1); }
  },
  bacterium(c) {
    c.beginPath(); c.roundRect(0, 0.03, 1, 0.38, 0.19); fill(c, '#5f9e6e');
    c.beginPath(); c.roundRect(0.04, 0.07, 0.92, 0.3, 0.15); fill(c, '#8cc49a');
    path(c, 'M.3 .22c.05-.1 .1 .1 .16 0s.08 .1 .14 .02 .08-.08 .13 .02').line('#3f7550', 0.022);
    for (let i = 0; i < 26; i++) disc(c, 0.14 + speck(i) * 0.72, 0.12 + speck(i + 40) * 0.2, 0.008, '#4d8a5e');
  },
  blood(c) {
    disc(c, 0.5, 0.5, 0.5, '#b8332e'); disc(c, 0.5, 0.5, 0.45, '#d14a42');
    const g = c.createRadialGradient(0.5, 0.5, 0.04, 0.5, 0.5, 0.27);
    g.addColorStop(0, '#a32b27'); g.addColorStop(1, 'rgba(163,43,39,0)'); disc(c, 0.5, 0.5, 0.27, g);
  },
  hair(c) {
    c.fillStyle = '#6b4630'; c.fillRect(0, 0, 1, 2.3);
    c.fillStyle = 'rgba(255,225,190,.22)'; c.fillRect(0.2, 0, 0.2, 2.3); c.fillStyle = 'rgba(30,15,8,.25)'; c.fillRect(0.8, 0, 0.2, 2.3);
    for (let i = 0; i < 12; i++) path(c, `M0 ${0.12 + i * 0.18}q.28 ${0.12 - speck(i) * 0.1} .52 .03t.48 -.02`).line('rgba(35,18,8,.55)', 0.014);
  },
  sand(c) {
    path(c, 'M0 .5L.2 .16 .5 0 .82 .08 1 .36 .95 .68 .68 .86 .3 .84z').fill('#d9b777');
    path(c, 'M.2 .16L.5 0 .6 .3 .36 .42z').fill('#f0d9a6'); path(c, 'M.6 .3L1 .36 .95 .68 .68 .86z').fill('#b98f52'); path(c, 'M.36 .42L.6 .3 .68 .86 .3 .84z').fill('#cfa968');
  },
  ant(c) {
    for (const leg of [[[0.46, 0.3], [0.32, 0.17], [0.2, 0.49]], [[0.5, 0.32], [0.47, 0.4], [0.46, 0.49]], [[0.56, 0.3], [0.66, 0.17], [0.74, 0.49]], [[0.82, 0.2], [0.9, 0.06], [0.99, 0.1]]]) bent(c, leg, INK, 0.022);
    oval(c, 0.17, 0.27, 0.17, 0.12, '#4a2c22'); oval(c, 0.38, 0.29, 0.05, 0.05, '#5c372a'); oval(c, 0.53, 0.27, 0.12, 0.08, '#5c372a');
    oval(c, 0.76, 0.25, 0.12, 0.1, '#4a2c22'); disc(c, 0.81, 0.23, 0.016, '#fff');
  },
  penny(c) {
    disc(c, 0.5, 0.5, 0.5, '#8f4f2a'); disc(c, 0.5, 0.5, 0.465, '#c57a45'); c.beginPath(); c.arc(0.5, 0.5, 0.42, 0, TAU); line(c, '#a7633a', 0.012);
    c.fillStyle = '#6f3a1d'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.save(); c.translate(0.5, 0.5); c.scale(0.01, 0.01);
    c.font = '700 26px Georgia, serif'; c.fillText('ONE', 0, -13); c.fillText('CENT', 0, 15); c.restore();
  },
  ball(c) {
    planet(c, '#d3e04a', () => { for (const x of [-0.18, 1.18]) { c.beginPath(); c.arc(x, 0.5, 0.5, 0, TAU); line(c, '#fbfbf0', 0.045); } });
  },
  cat(c) {
    const fur = '#d98b3e';
    path(c, 'M.2 .5C-.02 .5 .02 .2 .1 .06').line(fur, 0.07);
    path(c, 'M.14 .52C.18 .34 .5 .36 .8 .36L1 .28 1.02 .56C.96 .7 .3 .7 .2 .66 .15 .62 .13 .58 .14 .52z').fill(fur);
    for (const x of [0.17, 0.29, 0.78, 0.9]) { c.beginPath(); c.roundRect(x, 0.52, 0.085, 0.34, 0.035); fill(c, fur); oval(c, x + 0.05, 0.84, 0.05, 0.02, '#f6e3cc'); }
    path(c, 'M.89 .14L.92 0 1.02 .07H1.1L1.2 0 1.23 .14C1.3 .3 1.2 .42 1.06 .42S.84 .3 .89 .14z').fill(fur);
    strokes(c, [[0.42, 0.37, 0.44, 0.5], [0.54, 0.36, 0.56, 0.5], [0.66, 0.36, 0.68, 0.5]], '#a8622a', 0.03);
    disc(c, 1, 0.21, 0.022, INK); disc(c, 1.13, 0.21, 0.022, INK); path(c, 'M1.035 .28h.06l-.03 .04z').fill('#b5485a');
    strokes(c, [[0.96, 0.3, 0.84, 0.28], [0.96, 0.33, 0.84, 0.35], [1.17, 0.3, 1.29, 0.28], [1.17, 0.33, 1.29, 0.35]], INK, 0.006);
  },
  person(c) {
    const skin = '#b98560';
    path(c, 'M.115 .48H.245L.24 .97H.19L.18 .6 .17 .97H.12z').fill('#37507a'); oval(c, 0.14, 0.98, 0.045, 0.02, INK); oval(c, 0.22, 0.98, 0.045, 0.02, INK);
    c.fillStyle = skin; c.fillRect(0.16, 0.13, 0.04, 0.07);
    strokes(c, [[0.105, 0.215, 0.045, 0.46], [0.255, 0.215, 0.315, 0.46]], '#2f8f83', 0.045); disc(c, 0.041, 0.49, 0.021, skin); disc(c, 0.319, 0.49, 0.021, skin);
    path(c, 'M.1 .195Q.18 .165 .26 .195L.25 .52H.11z').fill('#2f8f83');
    disc(c, 0.18, 0.085, 0.066, skin); path(c, 'M.112 .09C.09 -.03 .27 -.03 .248 .09 .22 .05 .15 .05 .112 .09z').fill('#3a2a20');
    disc(c, 0.158, 0.09, 0.007, INK); disc(c, 0.202, 0.09, 0.007, INK); path(c, 'M.155 .115q.025 .02 .05 0').line(INK, 0.006);
  },
  giraffe(c) {
    const hide = '#e2ab52', spot = '#a8662c';
    for (const x of [0.09, 0.15, 0.32, 0.38]) { c.fillStyle = hide; c.fillRect(x, 0.58, 0.034, 0.41); c.fillStyle = '#5b3a1e'; c.fillRect(x, 0.97, 0.036, 0.03); }
    path(c, 'M.07 .5C.1 .42 .3 .42 .34 .36L.44 .07 .51 .09 .43 .52C.42 .64 .12 .66 .08 .62z').fill(hide);
    path(c, 'M.43 .09C.42 .03 .48 .02 .52 .045L.61 .09C.63 .12 .6 .14 .56 .13L.47 .14z').fill(hide);
    strokes(c, [[0.46, 0.05, 0.455, 0.008], [0.49, 0.045, 0.495, 0.007]], spot, 0.012); disc(c, 0.505, 0.07, 0.008, INK); path(c, 'M.075 .5C.04 .54 .05 .6 .045 .66').line(spot, 0.012);
    for (const [x, y, r] of [[0.14, 0.51, 0.03], [0.22, 0.49, 0.032], [0.3, 0.5, 0.034], [0.37, 0.48, 0.028], [0.18, 0.57, 0.028], [0.27, 0.575, 0.03], [0.36, 0.56, 0.026],
      [0.38, 0.39, 0.024], [0.41, 0.32, 0.02], [0.43, 0.25, 0.019], [0.45, 0.18, 0.016]]) oval(c, x, y, r, r * 0.8, spot, x * 9);
  },
  whale(c) {
    path(c, 'M1 .13C.96 .04 .8 .02 .62 .03 .4 .04 .24 .08 .12 .1L.02 .02C-.01 .06 .01 .1 .05 .12 .0 .15 -.0 .19 .02 .21L.13 .145C.3 .2 .5 .27 .74 .26 .92 .25 1 .2 1 .13z').fill('#4f7896');
    path(c, 'M.99 .16C.9 .17 .7 .17 .58 .235 .66 .27 .8 .27 .88 .24 .95 .22 .99 .19 .99 .16z').fill('#a9c3d0');
    strokes(c, [[0.64, 0.23, 0.92, 0.19], [0.68, 0.25, 0.9, 0.215]], '#7f9fb1', 0.005);
    path(c, 'M.66 .18C.6 .22 .54 .25 .5 .25 .54 .2 .58 .17 .62 .16z').fill('#3b5f7a'); disc(c, 0.86, 0.145, 0.007, INK); path(c, 'M.3 .07l.03-.03 .02 .025z').fill('#3b5f7a');
  },
  liberty(c) {
    const copper = '#6fae9c', shade = '#4c8a7a';
    path(c, 'M.03 1V.93H.07V.88H.27V.93H.31V1z').fill('#9c8f78'); path(c, 'M.09 .88L.11 .54H.23L.25 .88z').fill('#c3b596');
    c.fillStyle = '#8c806a'; c.fillRect(0.095, 0.53, 0.15, 0.018); c.fillRect(0.13, 0.62, 0.08, 0.1);
    path(c, 'M.11 .53C.11 .4 .12 .28 .15 .235H.205C.23 .3 .23 .42 .235 .53z').fill(copper);
    strokes(c, [[0.14, 0.5, 0.155, 0.29], [0.17, 0.52, 0.18, 0.28], [0.205, 0.52, 0.2, 0.3]], shade, 0.006);
    path(c, 'M.15 .26L.105 .1 .125 .09 .175 .235z').fill(copper); path(c, 'M.21 .29l.05 .035-.02 .06-.045-.03z').fill(shade); disc(c, 0.18, 0.205, 0.022, copper);
    strokes(c, [-0.9, -0.5, -0.1, 0.3, 0.7].map((a) => [0.18 + Math.sin(a) * 0.02, 0.19 - Math.cos(a) * 0.01, 0.18 + Math.sin(a) * 0.045, 0.185 - Math.cos(a) * 0.035]), copper, 0.006);
    c.fillStyle = shade; c.fillRect(0.1, 0.065, 0.026, 0.03); path(c, 'M.113 0C.14 .03 .13 .065 .113 .066S.088 .035 .113 0z').fill('#f2b632');
  },
  eiffel(c) {
    path(c, 'M0 1C.1 .8 .16 .55 .185 .1L.194 0H.206L.215 .1C.24 .55 .3 .8 .4 1H.3C.27 .84 .13 .84 .1 1z').fill('#7a5c43');
    path(c, 'M.13 .79C.145 .74 .155 .7 .165 .63H.235C.245 .7 .255 .74 .27 .79z').fill('#cfe2ec');
    const x = [];
    for (let i = 0; i < 9; i++) { const y = 0.12 + i * 0.052, w = 0.01 + i * 0.0024; x.push([0.2 - w, y, 0.2 + w, y + 0.05], [0.2 + w, y, 0.2 - w, y + 0.05]); }
    strokes(c, x, '#c9ab8c', 0.004); c.fillStyle = '#5b432f'; c.fillRect(0.08, 0.79, 0.24, 0.025); c.fillRect(0.14, 0.6, 0.12, 0.02); c.fillRect(0.18, 0.1, 0.04, 0.014);
  },
  everest(c) {
    path(c, 'M0 1L.36 .62 .56 .7 .98 .16 1.12 0 1.3 .2 1.52 .4 1.7 .36 2.3 1z').fill('#6f7f92'); path(c, 'M1.12 0L1.3 .2 1.52 .4 1.7 .36 2.3 1H1.3L1.4 .62 1.16 .36z').fill('#56657a');
    path(c, 'M1.12 0L.98 .16 .78 .42 .9 .38 .96 .5 1.08 .34 1.2 .46 1.27 .32 1.42 .42 1.4 .29 1.3 .2z').fill('#f7fafc');
    path(c, 'M.36 .62L.22 .77 .34 .74 .42 .8 .5 .67z').fill('#e6edf3'); path(c, 'M1.7 .36L1.58 .39 1.66 .5 1.76 .47 1.84 .5z').fill('#e6edf3');
  },
  canyon(c) {
    // On a map, from above: drawn on a square-cornered sheet, because without one it reads as a creature.
    c.fillStyle = '#b79a68'; c.fillRect(0, 0, 1, 0.3); c.fillStyle = '#ead3a4'; c.fillRect(0.006, 0.006, 0.988, 0.288);
    for (const y of [0.05, 0.11, 0.18, 0.24]) path(c, `M.01 ${y}q.25 .05 .5 0t.48 .01`).line('rgba(150,120,70,.28)', 0.003);
    const run = 'M.03 .2C.06 .1 .12 .1 .17 .14S.24 .25 .31 .21 .36 .07 .44 .08 .52 .2 .6 .19 .66 .1 .73 .1 .82 .2 .88 .17 .94 .1 .97 .12';
    const sides = [[[0.1, 0.12], [0.08, 0.03]], [[0.2, 0.18], [0.15, 0.24], [0.14, 0.29]], [[0.26, 0.21], [0.3, 0.12], [0.27, 0.06]], [[0.34, 0.16], [0.42, 0.2], [0.41, 0.28]], [[0.46, 0.09], [0.5, 0.02]],
      [[0.52, 0.15], [0.49, 0.25]], [[0.6, 0.19], [0.64, 0.28]], [[0.66, 0.13], [0.62, 0.05], [0.64, 0.02]], [[0.76, 0.12], [0.8, 0.03]], [[0.82, 0.17], [0.78, 0.27]], [[0.9, 0.16], [0.95, 0.25]]];
    for (const [color, wide, side] of [['#c98a55', 0.04, 0.02], ['#a2553a', 0.026, 0.011], ['#6f3426', 0.013, 0.004]]) { for (const s of sides) bent(c, s, color, side); path(c, run).line(color, wide); }
    path(c, run).line('#6cc4bb', 0.005);
  },
  moon(c) {
    planet(c, '#cfcfca', () => {
      for (const [x, y, r] of [[0.32, 0.3, 0.15], [0.52, 0.24, 0.09], [0.62, 0.38, 0.1], [0.22, 0.52, 0.11]]) oval(c, x, y, r, r * 0.8, '#a9aaa8');
      for (let i = 0; i < 16; i++) { const r = 0.012 + speck(i) * 0.025, x = speck(i + 9), y = 0.45 + speck(i + 70) * 0.5; disc(c, x, y, r, '#b1b1ac'); disc(c, x + r * 0.2, y + r * 0.2, r * 0.7, '#dcdcd6'); }
    });
  },
  earth(c) {
    planet(c, '#2f77b8', () => {
      path(c, 'M.12 .22C.2 .1 .4 .08 .46 .14 .5 .2 .4 .24 .42 .3 .36 .36 .3 .34 .3 .42 .24 .44 .14 .34 .12 .22z').fill('#5c9a55');
      path(c, 'M.33 .48C.42 .44 .52 .52 .5 .6 .46 .7 .42 .84 .38 .86 .34 .78 .3 .6 .33 .48z').fill('#5c9a55');
      path(c, 'M.72 .3C.8 .24 .96 .3 1 .4V.66C.9 .74 .84 .6 .8 .52 .72 .5 .68 .38 .72 .3z').fill('#a8a05a');
      oval(c, 0.5, 0.02, 0.24, 0.05, '#f4f8fb'); oval(c, 0.5, 0.985, 0.28, 0.05, '#f4f8fb');
      for (const [x, y, r] of [[0.24, 0.5, 0.13], [0.62, 0.22, 0.12], [0.6, 0.72, 0.15], [0.14, 0.72, 0.09]]) oval(c, x, y, r, 0.022, 'rgba(255,255,255,.75)', -0.15);
    });
  },
  jupiter(c) {
    planet(c, '#e3cba6', () => {
      for (const [y, h, k] of [[0.08, 0.06, '#b99a76'], [0.22, 0.07, '#c9ab84'], [0.34, 0.1, '#b0703f'], [0.54, 0.1, '#b9804f'], [0.7, 0.05, '#cdb18c'], [0.82, 0.09, '#ab8f70']]) { c.fillStyle = k; c.fillRect(0, y, 1, h); }
      oval(c, 0.62, 0.66, 0.1, 0.055, '#c4533a'); oval(c, 0.62, 0.66, 0.065, 0.032, '#d9775a');
    });
  },
  sun(c) {
    const g = c.createRadialGradient(0.5, 0.5, 0, 0.5, 0.5, 0.5);
    g.addColorStop(0, '#fff6c9'); g.addColorStop(0.7, '#ffcf4a'); g.addColorStop(1, '#f59a23'); disc(c, 0.5, 0.5, 0.5, g);
    oval(c, 0.34, 0.4, 0.02, 0.012, '#b8661a'); oval(c, 0.62, 0.58, 0.015, 0.01, '#b8661a');
  },
  orbit(c) { ring(c, '#7fb2ea', 0.008); starGlow(c, 0.5, 0.5, 0.05, '#ffcf4a'); disc(c, 0.149, 0.149, 0.017, '#5fa0e0'); },
  neptune(c) {
    ring(c, '#6f8df0', 0.008);
    // Uranus, Saturn and Jupiter, at their own true distances out of Neptune's 30.
    for (const [r, a, k] of [[0.32, 2.3, '#9fdcdc'], [0.16, 5.2, '#e6cf9a'], [0.087, 0.7, '#d9a877']]) {
      c.beginPath(); c.arc(0.5, 0.5, r, 0, TAU); line(c, 'rgba(190,200,240,.4)', 0.003); disc(c, 0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a), 0.01, k);
    }
    starGlow(c, 0.5, 0.5, 0.03, '#ffcf4a'); disc(c, 0.851, 0.149, 0.016, '#6f8df0');
  },
  proxima(c) { trip(c, 0.12); starGlow(c, 0.05, 0.12, 0.07, '#ffcf4a'); starGlow(c, 0.95, 0.12, 0.045, '#ff7a55'); },
  galaxy(c) { spiral(c, 0.5, 0.31, 0.5, 0.31, 520); },
  andromeda(c) { trip(c, 0.15); spiral(c, 0.05, 0.15, 0.05, 0.03, 60); spiral(c, 0.93, 0.15, 0.07, 0.035, 90); },
  universe(c) {
    c.save(); disc(c, 0.5, 0.5, 0.5, '#0a0820'); c.clip();
    for (let i = 0; i < 46; i++) { const j = 46 + Math.floor(speck(i + 3) * 46); strokes(c, [[speck(i), speck(i + 200), speck(j), speck(j + 200)]], 'rgba(150,120,220,.16)', 0.008); }
    for (let i = 0; i < 620; i++) {
      const n = i % 92, near = i % 3 ? 0.035 : 0.5;
      disc(c, speck(n) + (speck(i + 900) - 0.5) * near * 2, speck(n + 200) + (speck(i + 1900) - 0.5) * near * 2, 0.0015 + speck(i + 77) * 0.0025, i % 5 ? '#cbb8ff' : '#ffe0a8');
    }
    c.restore(); c.beginPath(); c.arc(0.5, 0.5, 0.497, 0, TAU); line(c, '#8d7fd0', 0.006);
  },
};

/** One thing, `px` pixels to its size, standing on `base` with its middle at `x`. */
export function drawRung(c, i, x, base, px) {
  const r = RUNGS[i];
  if (px < 5) { disc(c, x, base - Math.max(1, (r.h * px) / 2), Math.max(1, px / 2), i >= 17 ? '#fff' : INK); return; }     // no picture shows at this size
  c.save(); c.translate(x - (r.w * px) / 2, base - r.h * px); c.scale(px, px); c.lineCap = 'round'; c.lineJoin = 'round';
  DRAW[r.id](c);
  c.restore();
}

/** The everyday pair for rung `i` (how_big.js likePair), side by side at one scale on a plain ground, `w` by `h`. `ink`: the words' color. */
export function drawLike(c, { w, h, i, ink = INK }) {
  c.clearRect(0, 0, w, h);
  const p = likePair(i);
  if (!p) return;
  const a = RUNGS[p.small], b = RUNGS[p.big], base = h - 5, gap = Math.max(8, w * 0.05);
  // The big one as large as the box allows, with the small one, at the same scale, still beside it.
  const px = Math.min((h - 9) / b.h, (w - gap - 8) / (b.w + a.w * (a.size / b.size))), small = px * (a.size / b.size);
  const wide = b.w * px + gap + a.w * small, x0 = (w - wide) / 2 + (a.w * small) / 2;
  drawRung(c, p.big, x0 + (a.w * small) / 2 + gap + (b.w * px) / 2, base, px);
  drawRung(c, p.small, x0, base, small);
  c.fillStyle = ink; c.globalAlpha = 0.35; c.fillRect(4, base, w - 8, 1.5); c.globalAlpha = 1;
  // Too small to find without being shown where: a ring round it.
  if (small < 9) { c.beginPath(); c.arc(x0, base - Math.max(1, small / 2), 7, 0, TAU); line(c, ink, 1.5); }
}

/**
 * The picture with the view at `u`, `w` by `h`. `labels`: name the thing before this one, with a mark under it so it can be found.
 */
export function drawHowBig(c, { w, h, u, labels = true, font = 'sans-serif' }) {
  const size = Math.max(13, Math.min(24, Math.min(w, h * 1.4) * 0.042));
  const [top, low, ground] = skyAt(u), base = Math.min(h * 0.82, h - size * 2.1);      // room for the name under it in a short picture
  const g = c.createLinearGradient(0, 0, 0, base);
  g.addColorStop(0, css(top)); g.addColorStop(1, css(low));
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.fillStyle = css(ground); c.fillRect(0, base, w, h - base);
  if (u > 17.5) {
    c.globalAlpha = Math.min(1, (u - 17.5) * 2);
    for (let i = 0; i < 90; i++) disc(c, speck(i) * w, speck(i + 300) * h, 0.5 + speck(i + 600) * 0.9, 'rgba(255,255,255,.55)');
    c.globalAlpha = 1;
  }
  const list = placed(u, w, h);
  for (const q of [...list].reverse()) {     // the small ones last, so nothing hides them
    // The one still to come fades in as the view starts to back away: in a wide picture it would stand there half cut off.
    c.globalAlpha = q.i > u ? Math.min(1, (u - Math.floor(u)) * 5) : 1;
    if (c.globalAlpha > 0) drawRung(c, q.i, q.x, base, q.px);
  }
  c.globalAlpha = 1;
  if (!labels || u !== Math.round(u) || u < 1) return;
  const last = list.find((q) => q.i === u - 1);
  const text = last ? RUNGS[u - 1].name : `${RUNGS[u - 1].name}: too small to see`;
  c.font = `700 ${size}px ${font}`; c.textAlign = 'left'; c.textBaseline = 'top';
  const wide = c.measureText(text).width, x = last ? last.x : w * 0.05 + wide / 2;
  const left = Math.max(8, Math.min(w - wide - 8, x - wide / 2)), y = base + size * 0.75;
  c.fillStyle = darkAt(u) ? '#fff' : INK;
  if (last) { c.beginPath(); c.moveTo(x, base + size * 0.1); c.lineTo(x - size * 0.32, base + size * 0.6); c.lineTo(x + size * 0.32, base + size * 0.6); c.fill(); }
  c.fillText(text, left, y, w - 16);
}
