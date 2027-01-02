// scene_hours.js — A SCENE DRAWN IN DAYLIGHT, AT DAWN, DUSK AND NIGHT, AND UNDER A GRAY SKY (row 2.967, beta).
//
// Mike, 2027-01-02, of Winter's four times of day: *"I would want that for everything to show time of day and weather."*
//
// LOOKED FIRST. Fall gets this from still washes laid over it (seasons.js TINTS), which darken. A theme with light panels cannot: its words
// are dark, and on a see-through panel they sit right on the scene. So here the scene is not covered. Its own colors are changed, once,
// when it is drawn: nothing more is on the screen than by day, so a Pi draws it at the same cost.
//
// READABLE FIRST. Nothing that is bright enough for the dark words by day goes under FLOOR, so night is moonlit and not black. FLOOR is a
// luminance (WCAG's, 0 black to 1 white): the darkest ground on which the lightest of these themes' main word colors (Spring's, #24392b)
// still has 4.5 to 1. seasons_test.html works it out again from the themes, so a new word color that breaks it fails there.

export const FLOOR = 0.35;
/* For each: every color is multiplied (`by`: red, green, blue), then moved part of the way (`part`) toward one color (`to`). The sky is
   drawn new. `orb` is what the sun becomes, `halo` the light around it; `low`: the sun is down at the horizon; `stars`: how many.
   `cloud`: a cloud's color, always paler than the sky behind it. */
export const HOURS = Object.freeze({
  dawn: { by: [0.9, 0.82, 0.9], to: [226, 176, 178], part: 0.2, sky: 'linear-gradient(180deg,#a3aed4 0%,#dcb9c6 34%,#f6d9b4 58%)', orb: '#fff0cf', halo: 'rgba(255,222,170,.85)', cloud: '#f2dbe2', low: true, stars: 0 },
  dusk: { by: [0.84, 0.72, 0.8], to: [206, 140, 132], part: 0.22, sky: 'linear-gradient(180deg,#9f9dcb 0%,#d3a2b4 34%,#f3b48c 58%)', orb: '#ffd9a0', halo: 'rgba(255,176,110,.8)', cloud: '#f0cbc4', low: true, stars: 0 },
  night: { by: [0.52, 0.62, 0.86], to: [96, 116, 176], part: 0.3, sky: 'linear-gradient(180deg,#92a2cc 0%,#9fafd4 34%,#b4c2dc 58%)', orb: '#fbf8e6', halo: 'rgba(238,242,255,.6)', cloud: '#c6d0e6', low: false, stars: 26 },
});
/** A gray sky by day: duller, and no sun. At another hour the hour's own colors stand, and the sun, moon and stars are covered. */
export const GRAY = Object.freeze({ by: [0.9, 0.9, 0.92], to: [150, 160, 168], part: 0.38, sky: 'linear-gradient(180deg,#a3afb8 0%,#bcc6cb 34%,#d2d8d8 58%)', cloud: '#dde1e3' });
export const COVERED = Object.freeze(['cloudy', 'rain', 'snow', 'fog', 'storm']);

/**
 * (row 2.967) THE DARK SCENES, whose words are light: the night holidays, Cyberpunk, and the aquarium. Each was drawn at night, so `night` is as it
 * was drawn, and the other hours lift its colors part of the way to daylight. `cap`: nothing is lifted past this brightness, which is that of the
 * brightest window sky light words were looked at over (scene_window.js DIM_SKIES); what was brighter already, a lamp or the snow, stays as it was.
 */
const CAP = 0.2, dim = (to, part, sky, cloud) => Object.freeze({ by: [1, 1, 1], to, part, cap: CAP, sky: sky && `linear-gradient(180deg,${sky[0]} 0%,${sky[1]} 36%,${sky[2]} 62%)`, cloud, stars: 0 });
export const DIM_HOURS = Object.freeze({
  dawn: dim([150, 126, 140], 0.26, ['#566480', '#86748a', '#907459'], '#94869a'), day: dim([118, 140, 156], 0.34, ['#46627a', '#5c7688', '#76786c'], '#7e8c98'),
  dusk: dim([130, 74, 84], 0.12, ['#26264a', '#5a3a60', '#964f38'], '#6a4e6a'), gray: dim([112, 120, 126], 0.3, ['#4a5054', '#5e666a', '#6c7074'], '#7c8288'),
});
const NIGHT_UNDER_CLOUD = Object.freeze({ cap: CAP, same: true });      // as it was drawn, without its stars or its moon
/** A tank's own lamp: full by day, and lower in the evening. It gets darker only, so its words get no harder to read. */
const tank = (by) => Object.freeze({ by, to: [0, 0, 0], part: 0, cap: 1 });
export const TANK_HOURS = Object.freeze({ dawn: tank([0.92, 0.8, 0.8]), dusk: tank([0.86, 0.7, 0.7]), night: tank([0.5, 0.58, 0.74]) });

const lin = (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
export const luminance = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
/** One color at an hour. It goes no darker than FLOOR, or than it was if it was darker already. PURE. */
export function colorAt(rgb, hour) {
  let c = rgb.map((v, i) => v * hour.by[i] * (1 - hour.part) + hour.to[i] * hour.part);
  if (hour.cap) {
    if (luminance(rgb) >= hour.cap) return rgb;
    for (let k = 0; k < 50 && luminance(c) > hour.cap; k++) c = c.map((v) => v * 0.97);
    return c.map((v) => Math.round(v));
  }
  const least = Math.min(FLOOR, luminance(rgb));
  // Toward white a little at a time: that keeps the hue, which scaling up would push to one side.
  for (let k = 0; k < 50 && luminance(c) < least; k++) c = c.map((v) => v + (255 - v) * 0.04);
  return c.map((v) => Math.round(v));
}
/** Every rgb() and rgba() in a piece of CSS at an hour, and every color in a drawing inside a url(); how clear each is stays as it was. PURE. */
export const cssAt = (css, hour) => css.replace(/%23([0-9a-f]{6})/gi, (m, h) => '%23' + colorAt([0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)), hour).map((v) => v.toString(16).padStart(2, '0')).join('')).replace(/rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/g, (m, r, g, b) => `${m.startsWith('rgba') ? 'rgba' : 'rgb'}(${colorAt([+r, +g, +b], hour).join(', ')}`);

/** What a scene that has hours looks like now: { look, covered }, or null when it is as it was drawn. PURE. */
export function hourOf(time, weather, kind) {
  if (kind === 'tank') return TANK_HOURS[time] ? { look: TANK_HOURS[time], covered: false } : null;
  if (kind === 'dim') {
    const under = COVERED.includes(weather), at = time === 'day' && under ? DIM_HOURS.gray : DIM_HOURS[time] || (under ? NIGHT_UNDER_CLOUD : null);
    return at ? { look: at, covered: under } : null;
  }
  const covered = COVERED.includes(weather), look = HOURS[time] || (covered ? GRAY : null);
  return look ? { look, covered } : null;
}

/**
 * Change a drawn scene to the hour. `ng` is the scene's own element before any overlay is on it; `low`: how far down the sun goes at
 * dawn and dusk, in percent (the scene's horizon is not the same everywhere); `stars(n)` draws some.
 */
export function dressHour(ng, { look, covered }, { low = 30, stars } = {}) {
  for (const el of look.same ? [] : ng.querySelectorAll('[style]')) {
    if (el.closest('.ls-concert')) continue;      // people, and a stage with lamps of its own
    // A browser writes a cloud's gradients out without their `closest-side`, and it would come back another shape.
    if (el.classList.contains('ngs-cloud') && look.cloud) el.style.setProperty('--cloud', look.cloud);
    else if (!el.hasAttribute('data-sun')) { const was = el.getAttribute('style'), now = cssAt(was, look); if (now !== was) el.setAttribute('style', now); }
  }
  const disc = ng.querySelector('[data-sun="disc"]'), halo = ng.querySelector('[data-sun="halo"]');
  if (disc && look.orb) {
    const down = look.low ? Math.max(0, low - parseFloat(disc.style.top)) : 0;
    for (const el of [disc, halo]) if (el) el.style.top = parseFloat(el.style.top) + down + '%';
    disc.style.background = look.orb; if (halo) halo.style.background = look.halo;
  }
  if (covered) { disc?.remove(); halo?.remove(); }      // a glow with no sun in it looked like a mistake
  if (look.cap && look.cap < 1) {
    for (const el of ng.querySelectorAll('[data-star]')) el.remove();
    for (const el of ng.querySelectorAll('[data-moon]')) { if (covered) el.remove(); else el.style.opacity = '.4'; }      // a pale moon, as by day
  }
  for (const el of ng.querySelectorAll('[data-by-day]')) el.remove();
  if (look.stars && !covered && stars) ng.prepend(...stars(look.stars));
}
