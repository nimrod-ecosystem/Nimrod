// window_view.js — WHAT IS SEEN THROUGH A WINDOW, PAINTED ON A CANVAS: the time of day and the weather over some hills (row 2.837).
//
// Mike, 2026-10-05, of the wallpaper: "if it's night and raining where you are it will be night and raining". A window in a 3D room says the
// same. sky.js `skyFrom` works out { time, weather, ground } from the Weather panel's own message, and this paints exactly that.
//
// CHECKED FIRST (register.py --find window view / outside sky): livescene.js and hello_places.js viewSvg draw the sky as page art, which a
// pane in scene3d.js cannot take: it wants `draw(canvas context, w, h)`, now. rooms3d/made.js has three painted views, with no weather.
//
// IT IS STILL: a picture, painted again when the sky changes. So it costs nothing in between, nothing flashes, and a storm has no lightning.

/** What a window can look out on. '' follows the real sky; the rest stay as they are. */
export const WINDOW_VIEWS = Object.freeze([
  ['', 'The real sky outside', null], ['sunny', 'A sunny day', { time: 'day', weather: 'clear' }], ['sunset', 'A sunset', { time: 'dusk', weather: 'clear' }],
  ['stars', 'A starry night', { time: 'night', weather: 'clear' }], ['rain', 'A rainy day', { time: 'day', weather: 'rain' }], ['snow', 'Snow', { time: 'day', weather: 'snow', ground: 'snow' }],
].map(([id, label, sky]) => Object.freeze({ id, label, sky })));
/** The sky a view shows, when `real` is the one outside. */
export const skyOf = (id, real) => WINDOW_VIEWS.find((v) => v.id === id)?.sky || real || WINDOW_VIEWS[1].sky;

const SKY = { dawn: ['#8fa9d0', '#f6cfae'], day: ['#7fb4dd', '#dcecf3'], dusk: ['#5a5f96', '#f0a26c'], night: ['#0f1a38', '#2e4470'] };
const LAND = { dawn: 0.8, day: 1, dusk: 0.62, night: 0.28 };                       // how much of its color the ground keeps in that light
const GRAY = { cloudy: 0.6, rain: 0.75, storm: 0.95, fog: 0.8, snow: 0.7 };        // how far the sky goes to gray
// Each one's gray, and how much of its color the ground keeps. A window glows, so a pale gray comes out white and hides the rain and the snow
// (seen in a browser, 2026-12-27): these are darker than they look there.
const DULL = { cloudy: ['#8a949e', 0.8], rain: ['#6f7a85', 0.55], storm: ['#4d5661', 0.48], snow: ['#66758a', 0.8], fog: ['#a9b1b8', 0.85] };
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => `#${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
// Stars, drops and flakes: the same places every time, and all over. The two steps are the plastic number's (Roberts' R2 sequence), because two
// steps that nearly add up to one put every drop in one slanting band (seen in a browser, 2026-12-27).
export const scatter = (n) => Array.from({ length: n }, (_, i) => [((i + 1) * 0.7549) % 1, ((i + 1) * 0.5698) % 1]);

/** Paint it: `g` a 2D context, `w` by `h` dots. `time` seasons.js TIMES, `weather` its WEATHERS, `ground` its GROUNDS; any may be null. */
export function drawOutside(g, w, h, { time, weather, ground } = {}) {
  const t = SKY[time] ? time : 'day', dark = t === 'night', gray = GRAY[weather] || 0, [pale, under] = DULL[weather] || ['#a9b1b8', 1], dull = dark ? '#1b2233' : pale, at = 0.63;
  const disc = (x, y, r, fill, sx = 1) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x * w, y * h, r * w * sx, r * w, 0, 0, Math.PI * 2); g.fill(); };
  const s = g.createLinearGradient(0, 0, 0, h * at);
  SKY[t].forEach((c, i) => s.addColorStop(i, mix(c, dull, gray)));
  g.fillStyle = s; g.fillRect(0, 0, w, h);
  if (!gray) {
    if (dark) scatter(40).forEach(([x, y], i) => disc(x, y * at * 0.92, i % 5 ? 0.003 : 0.006, '#ffffff'));
    const [x, y, r, c] = { day: [0.8, 0.16, 0.07, '#fff6d2'], dawn: [0.74, 0.5, 0.075, '#fff0cf'], dusk: [0.26, 0.52, 0.085, '#ffd9a0'], night: [0.72, 0.2, 0.06, '#f4f1df'] }[t];
    disc(x, y, r, c);
  }
  if (!dark || gray) {
    const puff = gray ? mix('#ffffff', dull, weather === 'snow' ? 0.65 : 0.88) : t === 'day' ? '#ffffff' : '#f8dcc6';
    const all = [[0.25, 0.2, 0.06], [0.33, 0.18, 0.08], [0.41, 0.21, 0.055], [0.62, 0.36, 0.05], [0.69, 0.35, 0.06]];
    if (gray) all.push([0.05, 0.1, 0.13], [0.25, 0.06, 0.15], [0.5, 0.09, 0.14], [0.72, 0.06, 0.16], [0.93, 0.1, 0.14]);
    g.globalAlpha = 0.85; for (const [x, y, r] of all) disc(x, y, r, puff, 1.6); g.globalAlpha = 1;
  }
  const white = ground === 'snow' || weather === 'snow', hill = (y, up, c) => {
    g.fillStyle = mix('#0b1020', c, LAND[t] * under); g.beginPath(); g.moveTo(0, h * y);
    g.bezierCurveTo(w * 0.3, h * (y - up), w * 0.6, h * (y + up), w, h * (y - up * 0.5)); g.lineTo(w, h); g.lineTo(0, h); g.fill();
  };
  hill(at, 0.09, white ? '#e3ebf2' : ground === 'frost' ? '#a9bda0' : '#7fa663');
  hill(at + 0.15, 0.06, white ? '#f7fafc' : ground === 'frost' ? '#8fa886' : '#5c8a48');
  if (weather === 'rain' || weather === 'storm') {
    g.strokeStyle = dark ? 'rgba(200,215,235,.45)' : 'rgba(255,255,255,.6)'; g.lineWidth = Math.max(1, w * 0.006); g.beginPath();
    for (const [x, y] of scatter(90)) { g.moveTo(x * w, y * h); g.lineTo((x - 0.012) * w, (y + 0.06) * h); }
    g.stroke();
  }
  if (weather === 'snow') scatter(90).forEach(([x, y], i) => disc(x, y, 0.004 + (i % 3) * 0.003, '#ffffff'));
  if (weather === 'fog') { g.fillStyle = dark ? 'rgba(70,80,100,.6)' : 'rgba(232,236,238,.68)'; g.fillRect(0, h * 0.25, w, h * 0.75); }
}
