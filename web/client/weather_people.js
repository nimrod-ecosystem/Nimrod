// weather_people.js — THE DAYS OF THE FORECAST AS PEOPLE: one for each day, dressed for it, with the temperature on their clothes.
//
// Row 2.921. Mike, 2026-12-31: "different people for different days of the week and have their outfits reflect like how warm it's going
// to be", "numbers on their t-shirts or jackets ... in a way that looks like it's part of the outfit". And over their heads: "if it's going
// to be cloudy, have a cloud above them. If it's going to be raining, have that cloud raining", and on a sunny day nothing: "I wouldn't
// put a sun above them for a sunny day".
//
// WHAT IT IS MADE OF, none of it new: Design's figure and clothes (character_kit.js, wardrobe.js), the castle's people (cast.js), the
// rules What to wear goes by (weather_clothes.js), and the weather pictures' own cloud and colors (weather_icons.js).
//
// `printOn` puts any number on any top, not only a temperature: a score, a team's number, a count.
//
// Pure: strings in, SVG out. The movement is weather.css's, and stops with the device's own "reduce motion".

import { figureBody, OUTFITS, FIGURE_PIVOTS, shade } from './character_kit.js';
import { MOTIONS, motionCss } from './motion_kit.js';
import { CAST } from './cast.js';
import { outfitIdFor, NONE } from './wardrobe.js';
import { adviceFor, warmthOfDay, STEPS, UMBRELLA } from './weather_clothes.js';
import { cloud, lines, dots, flake, bolt } from './weather_icons.js';
import { contrast } from './theme.js';

/** Who stands for each day, Sunday first: the same person every week, so a day can be known by its person. */
export const DAY_PEOPLE = Object.freeze(['rose', 'shopkeeper', 'gladys', 'librarian', 'jack', 'farmer', 'blacksmith']);
export const personOfDay = (date, i = 0) => {
  const at = Date.parse(`${date}T00:00:00Z`);
  return DAY_PEOPLE[Number.isFinite(at) ? new Date(at).getUTCDay() : i % DAY_PEOPLE.length];
};

// A cardigan's open front is too narrow for a number, and a scarf's end hangs over it. These say the same warmth with a clear front.
const CLEAR_FRONT = Object.freeze({ 'top.springCardigan': 'top.cozyKnit', 'accessory.winterSki': NONE, 'accessory.fallSweater': NONE });
const clearFront = (pieces) => Object.fromEntries(Object.entries(pieces).map(([k, v]) => [k, CLEAR_FRONT[v] || v]));

// WHERE A NUMBER GOES ON A TOP. Mike, 2026-12-31, of the first try, a big outlined number over the whole front: "I was picturing it more
// like a patch on this shirt, not like something superimposed on the shirt ... it's okay if you have to look in closer to see it ... something
// more on the article of clothing that made sense." So it is a small patch of cloth sewn on the chest, in the clothes' own second color,
// with its stitches showing: round on a parka or a raincoat, as a coat's badge is, and square on a shirt or a sweater.
// (Tried and dropped: knitted into the sweaters, stitch by stitch. At the size a week is drawn, 68 could not be told from 88.)
// AGAINST: it is small, so the panel also writes the high in words under each person.
const LIGHT = '#fffdf5', DARK = '#1b1d22';
const inkOn = (cloth) => (contrast(LIGHT, cloth) >= contrast(DARK, cloth) ? LIGHT : DARK);
// In the figure's own 200 x 320. It sits on the heart side, clear of the zip at 100, the arm at 138, a beard (138 down) and a belt or pocket (186 down).
const PATCH = Object.freeze({ x: 120, y: 164, w: 35, h: 28, round: 17.5 });

function sewnOn(s, c, round) {
  let cloth = (round && c.fur) || c.top2 || shade(c.top, 0.8);
  while (contrast(inkOn(cloth), cloth) < 4.5) cloth = shade(cloth, 0.9);      // a middling color takes neither ink well: a little darker, until it does (WCAG's 4.5)
  const ink = inkOn(cloth), edge = shade(cloth, 0.68);
  const shape = (by, more) => (round ? `<circle r="${PATCH.round - by}" ${more}/>`
    : `<rect x="${by - PATCH.w / 2}" y="${by - PATCH.h / 2}" width="${PATCH.w - 2 * by}" height="${PATCH.h - 2 * by}" rx="${4 - by / 2}" ${more}/>`);
  // About how wide each character is in a heavy face, as a part of its height: a digit .6, the thin ones .34.
  const ems = [...s].reduce((n, ch) => n + (/[°\-]/.test(ch) ? 0.34 : 0.6), 0);
  const size = Math.min(17, (PATCH.w - 9) / ems);
  // A little crooked, as a thing sewn by hand and worn is; the shade under it is the cloth it lies on.
  return `<g transform="translate(${PATCH.x} ${PATCH.y}) rotate(-3)"><g transform="translate(.6 1.6)">${shape(0, `fill="${shade(c.top, 0.72)}"`)}</g>${shape(0, `fill="${cloth}"`)}`
    + shape(2, `fill="none" stroke="${edge}" stroke-width="1.3" stroke-dasharray="3 2"`)
    + `<text y="${(size * 0.36).toFixed(1)}" text-anchor="middle" font-size="${size.toFixed(1)}" font-weight="800" style="font-family:var(--font,sans-serif)" fill="${ink}">${s}</text></g>`;
}

/** A number (digits, a minus and a degree sign) as a patch sewn on an outfit's top. `outfit`: one of OUTFITS. SVG, for figureBody's `print`. PURE. */
export function printOn(text, outfit) {
  const s = [...String(text ?? '').replace(/[–−]/g, '-')].filter((ch) => /[\d\-°]/.test(ch)).join('');
  if (!s || !outfit) return '';
  const c = { ...outfit.c, top: outfit.c.top || '#b03a2e' }, round = outfit.top === 'parka';
  return `<g data-print="${s}" data-made="${round ? 'badge' : 'patch'}">${sewnOn(s, c, round)}</g>`;
}

/** What somebody wears for a day: { outfit, short, umbrella, step }. `icon` is the weather picture's name (weather.js describeCode). PURE. */
export function dressFor({ minC = null, maxC = null, rainPct = null, icon = '' } = {}) {
  const lo = minC ?? maxC, hi = maxC ?? minC;
  const feelsC = lo == null ? STEPS.find((s) => s.key === 'mild').at : warmthOfDay(lo, hi);
  const a = adviceFor({ feelsC, tempC: feelsC, icon, isDay: true, windKmh: null, units: 'c', ahead: { minC: null, rainPct } });
  const outfit = outfitIdFor(clearFront(a.pieces));
  return { outfit, short: a.step === 'warm' || a.step === 'hot', umbrella: a.umbrella, step: a.step };
}

// ---- over their heads ------------------------------------------------------------------------------------------------
// What falls is one piece TILE tall, drawn enough times to fill the picture and moved down by one TILE, over and over (weather.css): one
// thing moving for each day, however hard it rains.
const TOP = -118, TILE = 110, FOOT = 316;
const FALLS = Object.freeze({ drizzle: 6, rain: 10, sleet: 8, snow: 9, storm: 14 });
// Spread out without a pattern anybody sees: steps that share no factor with the width or the height.
const spots = (n) => Array.from({ length: n }, (_, i) => [8 + (i * 67) % 186, (i * 41) % TILE]);
let clip = 0;
function falling(kind) {
  const n = FALLS[kind];
  if (!n) return '';
  const at = spots(n);
  const rows = Array.from({ length: Math.ceil((FOOT + 40) / TILE) + 1 }, (_, r) => -40 + (r - 1) * TILE);
  const all = (pick) => rows.flatMap((y) => at.filter(pick).map(([x, dy]) => [x, y + dy]));
  const drops = (pick) => (kind === 'drizzle' ? dots('rain', all(pick), 3) : lines('rain', all(pick).map(([x, y]) => [x, y, x - 5, y + 18]), 4));
  const flakes = (pick) => all(pick).map(([x, y]) => flake(x, y, 6)).join('');
  const what = kind === 'snow' ? flakes(() => true) : kind === 'sleet' ? drops(([x]) => x % 2 === 0) + flakes(([x]) => x % 2 === 1) : drops(() => true);
  const id = `wxp${++clip}`;
  return `<clipPath id="${id}"><rect x="0" y="-40" width="200" height="${FOOT + 40}"/></clipPath>`
    + `<g clip-path="url(#${id})"><g class="wx-falls" data-falls="${kind}" style="--wx-tile:${TILE}px">${what}</g></g>`;
}
/** { behind, front }: the sky over one person. Nothing at all on a clear day. PURE but for its ids. */
export function skyOver(icon) {
  if (icon === 'partly-day' || icon === 'partly-night') return { behind: `<g data-cloud="some">${cloud(76, TOP - 16, 1.8)}</g>`, front: '' };
  if (icon === 'fog') return { behind: '', front: `<g data-cloud="fog" opacity=".6">${lines('fog', [[6, 214, 150, 214], [44, 240, 194, 240], [10, 266, 168, 266], [36, 292, 190, 292]], 9)}</g>` };
  if (icon !== 'cloud' && !FALLS[icon]) return { behind: '', front: '' };
  return { behind: `${falling(icon)}<g data-cloud="${icon}">${cloud(-2, TOP - 48, 3)}</g>${icon === 'storm' ? `<g transform="translate(108 -122) scale(2)">${bolt()}</g>` : ''}`, front: '' };
}

/** One day as somebody dressed for it. `day`: { date, minC, maxC, rainPct }; `icon`: its picture's name; `number`: what is on their front;
 *  `label`: the day in words, since the picture is never the only way it is said. `who`: one of CAST, for an hour and not a day (weather_walk.js).
 *  `walk`: they can walk, and stand still while the svg has `data-stand`. */
export function dayPersonSvg(day, { i = 0, icon = '', number = '', label = '', cls = 'wx-dperson', who: id = '', walk = false } = {}) {
  const w = dressFor({ ...day, icon }), sky = skyOver(icon), who = CAST[id] || CAST[personOfDay(day.date, i)], rig = walk ? `wxw${++clip}` : '';
  const safe = String(label).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return `<svg${walk ? ` id="${rig}" data-stand` : ''} class="${cls}" data-step="${w.step}" data-sky="${icon}" viewBox="0 ${TOP} 200 ${320 - TOP}" role="img" aria-label="${safe}" focusable="false">${walk ? motionCss(rig, MOTIONS.walk, FIGURE_PIVOTS) : ''}${sky.behind}`
    + `${figureBody(who.look, { outfit: w.outfit, pose: 'stand', print: printOn(number, OUTFITS[w.outfit]), ...(w.short ? { sleeves: 'short' } : {}) })}`
    + `${w.umbrella ? UMBRELLA : ''}${sky.front}</svg>`;
}
