// scene_window.js — WHAT IS OUTSIDE AN INDOOR SCENE'S WINDOW: the hour, and real cloud, rain and snow (row 2.967, beta).
//
// Mike, 2027-01-02: *"I would want that for everything to show time of day and weather."* An indoor scene shows it here, and nothing is laid over
// the room itself (seasons.js `window: true`).
//
// LOOKED FIRST: livescene.js has rain and snow for a whole screen, drawn drop by drop, and scene_hours.js has skies for scenes with dark words.
// This is one still picture that slides, which costs a Pi one layer, and skies for dark rooms with light words.

import { loopRule } from './page_motion.js';
import { HOURS, GRAY, COVERED } from './scene_hours.js';

/** For a dark room: top, middle, and by the horizon. None is brighter than the dusk, which light words were seen over. */
export const DIM_SKIES = Object.freeze({
  dawn: { sky: ['#4a4a60', '#8a6068', '#a4744e'] }, day: { sky: ['#46627a', '#627d8d', '#827d6c'] },
  dusk: { sky: ['#4a4450', '#8a5f4a', '#a87648'] }, night: { sky: ['#10131f', '#1c2234', '#33323e'], stars: true },
});
const GRAY_SKY = ['#4a5054', '#62696c', '#747876'], FALLS = { rain: 'rain', storm: 'rain', snow: 'snow' };
/** What is out there: { sky, stars, falls: 'rain' | 'snow' | null, fog }, and whatever else a room keeps in its own `skies`. Gray under cloud by
 *  day; no stars under it at night. `first`: the hour when none is told. PURE. */
export function outside(time, weather, { skies = DIM_SKIES, first = 'dusk' } = {}) {
  const at = skies[time] || skies[first], covered = COVERED.includes(weather);
  return { ...at, sky: covered && time === 'day' ? GRAY_SKY : at.sky, stars: !!at.stars && !covered, falls: FALLS[weather] || null, fog: weather === 'fog' };
}
/** The sky in a light room's window, whose words are dark, as CSS: null for a clear day, which is as the room was drawn. PURE. */
export const lightSky = (time, weather) => (HOURS[time] || (COVERED.includes(weather) ? GRAY : null))?.sky || null;
/** Three colors, top to bottom, as CSS. */
export const skyCss = ([a, b, c]) => `linear-gradient(180deg,${a},${b} 55%,${c})`;

/** Rain or snow for a box that hides what is outside it: markup. Twice over, and sliding down by half of itself, so that it has no seam. */
export function windowFall(kind, { rain = '#8fa2b0', snow = '#b4bcc4' } = {}) {
  const flakes = kind === 'snow', one = (dy) => Array.from({ length: flakes ? 26 : 22 }, (_, i) => {
    const x = (i * 38 + 7) % 100, y = ((i * 41 + 13) % 97) + dy;
    // a line as short as this is a round dot, and it stays one in a window of any shape
    return `<path d="M${x} ${y}v${flakes ? 0.01 : 6}"${flakes && i % 3 === 0 ? ' stroke-width="5"' : ''}/>`;
  }).join('');
  return `<div class="sw-fall" style="animation-duration:${flakes ? 16 : 3}s;animation-direction:normal;animation-timing-function:linear"><svg viewBox="0 0 100 200" preserveAspectRatio="none" fill="none" stroke="${flakes ? snow : rain}" stroke-width="${flakes ? 3.4 : 2}" stroke-linecap="round" opacity=".7">${(one(0) + one(100)).replace(/<path /g, '<path vector-effect="non-scaling-stroke" ')}</svg></div>`;
}
/** livescene.js puts this in with its own. */
export const WINDOW_CSS = `
.sw-out{position:absolute;overflow:hidden}
.sw-out>*{position:absolute}
.sw-fall{position:absolute;left:0;top:-100%;width:100%;height:200%}
.sw-fall>svg{display:block;width:100%;height:100%}
@media (prefers-reduced-motion:no-preference){
${loopRule('.sw-fall', 'bob', { from: '0%', to: '50%', ms: 0, asked: true })}
}
`;
