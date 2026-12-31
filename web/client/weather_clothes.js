// weather_clothes.js — WHAT PEOPLE PUT ON FOR THE WEATHER: how warm it feels, as clothes and a short list.
//
// Moved out of modules/what_to_wear.js as it was (row 2.921, 2026-12-31), so the Weather panel can dress a person for each day by
// the same rules (weather_people.js) and the two never disagree about what a cold day looks like. Pure: no page and no network.

import { NONE } from './wardrobe.js';

// Six steps of how it FEELS (the weather's own "feels like", so wind is already in it), each with the top of its range in
// Celsius. Argued: a step is about 6 degrees C (10 F), which is about what one more layer is worth to somebody walking.
// `say` is what a person would call it, and `at` a middling day of that kind, for when a person says so by hand.
export const STEPS = Object.freeze([
  { key: 'freezing', label: 'Freezing', upTo: -3, at: -8 },
  { key: 'cold', label: 'Cold', upTo: 5, at: 1 },
  { key: 'cool', label: 'Cool', upTo: 12, at: 9 },
  { key: 'mild', label: 'Mild', upTo: 18, at: 15 },
  { key: 'warm', label: 'Warm', upTo: 25, at: 22 },
  { key: 'hot', label: 'Hot', upTo: Infinity, at: 30 },
].map((s) => Object.freeze(s)));
export const SKIES = Object.freeze([
  Object.freeze({ key: 'dry', label: 'Dry' }), Object.freeze({ key: 'rain', label: 'Rain' }), Object.freeze({ key: 'snow', label: 'Snow' })]);
export const stepFor = (feelsC) => STEPS.find((s) => feelsC <= s.upTo) || STEPS[STEPS.length - 1];

// One step, for somebody who feels the cold or runs warm.
export const FEELS_SHIFT_C = 6;
// It gets this much colder later: worth carrying a layer for. Most of one step.
const COOLS_BY_C = 5;
// Rain at least this likely in the hours ahead is worth an umbrella: carrying one for nothing costs less than getting wet.
const RAIN_LIKELY = 40;
// Above this an ordinary umbrella turns inside out (about 25 mph, "strong breeze", where forecasters say the same).
const TOO_WINDY_KMH = 40;
const CLOTHES = Object.freeze({
  freezing: { top: 'top.winterParka', hat: 'hat.winterSki', pants: 'pants.fallFlannel', shoes: 'shoes.fallFlannel', accessory: 'accessory.winterParka',
    list: ['Your warmest coat', 'A hat over your ears', 'Gloves and a scarf', 'Warm boots'] },
  cold: { top: 'top.winterParka', hat: 'hat.fallFlannel', pants: 'pants.fallFlannel', shoes: 'shoes.fallFlannel', accessory: 'accessory.winterSki',
    list: ['A warm coat', 'A hat and a scarf', 'Gloves, if your hands get cold'] },
  cool: { top: 'top.fallSweater', hat: NONE, pants: 'pants.fallSweater', shoes: 'shoes.fallSweater', accessory: 'accessory.fallSweater',
    list: ['A sweater', 'A jacket on top'] },
  mild: { top: 'top.springCardigan', hat: NONE, pants: 'pants.springCardigan', shoes: 'shoes.springCardigan', accessory: NONE,
    list: ['Long sleeves', 'A light sweater or cardigan'] },
  warm: { top: 'top.summerShirt', hat: NONE, pants: 'pants.summerShirt', shoes: 'shoes.summerShirt', accessory: NONE,
    list: ['A shirt is enough'] },
  hot: { top: 'top.summerShirt', hat: 'hat.summerShirt', pants: 'pants.summerShirt', shoes: 'shoes.summerShirt', accessory: NONE,
    list: ['Something thin and loose', 'A hat for the sun'] },
});

const WET = ['rain', 'drizzle', 'sleet', 'storm'];
// A DAY IS DRESSED FOR AS A WHOLE, a good way up from its coldest to its warmest: people are mostly out in the warmer part of it, and the
// layer for later says the rest. AGAINST: somebody out at dawn is dressed too lightly; the low is written beside it.
const INTO_THE_DAY = 0.7;
/** How warm a day is to dress for, from its low and its high. PURE. */
export const warmthOfDay = (minC, maxC) => minC + (maxC - minC) * INTO_THE_DAY;

export const degrees = (c, units) => `${Math.round(units === 'f' ? c * 9 / 5 + 32 : c)}°`;

/** The clothes and the words for a reading. `feel`: 'cold' (feels the cold), 'usual', 'warm' (runs warm). */
export function adviceFor(r, { feel = 'usual' } = {}) {
  const shift = feel === 'cold' ? -FEELS_SHIFT_C : feel === 'warm' ? FEELS_SHIFT_C : 0;
  const step = stepFor(r.feelsC + shift);
  const c = CLOTHES[step.key];
  const pieces = { hat: c.hat, top: c.top, pants: c.pants, shoes: c.shoes, accessory: c.accessory };
  const list = c.list.map((words) => ({ words, why: '' }));
  const add = (words, why = '') => list.push({ words, why });
  const wet = WET.includes(r.icon), snow = r.icon === 'snow', icy = r.icon === 'sleet';
  const windy = r.windKmh != null && r.windKmh >= TOO_WINDY_KMH;
  const later = !wet && !snow && r.ahead.rainPct != null && r.ahead.rainPct >= RAIN_LIKELY;
  let umbrella = false;
  if (wet) {
    pieces.shoes = 'shoes.oceanSlicker';
    if (step.key === 'cool' || step.key === 'mild') {
      Object.assign(pieces, { top: 'top.oceanSlicker', hat: 'hat.oceanSlicker', accessory: NONE });
      list[1] = { words: 'A raincoat on top', why: '' };      // in place of the jacket or the cardigan
    }
    add(icy ? 'Shoes that grip' : 'Shoes that keep the wet out', icy ? 'It may be icy.' : '');
  }
  if (snow) {
    const boots = list.find((i) => i.words === 'Warm boots');
    if (boots) boots.words = 'Warm boots that grip'; else add('Boots that grip', 'There is snow.');
  }
  if (wet || later) {
    umbrella = !windy;
    const why = later ? `Rain is ${Math.round(r.ahead.rainPct)}% likely${r.day ? '' : ' later'}.` : '';
    if (windy) add('A hood', `${why ? `${why} ` : ''}It is too windy for an umbrella.`);
    else add('An umbrella', why);
  }
  if (!wet && r.isDay && ['sun', 'partly-day'].includes(r.icon) && (step.key === 'warm' || step.key === 'hot')) add('Sunglasses');
  // Only when it cools down to something a person would put a layer on for: a hot day turning warm is not that.
  const evening = r.ahead.minC == null ? null : stepFor(r.ahead.minC + shift).key;
  if (evening && r.tempC - r.ahead.minC >= COOLS_BY_C && step.key !== 'freezing' && !['warm', 'hot'].includes(evening)) {
    add('A layer for later', `It gets down to ${degrees(r.ahead.minC, r.units)}.`);
  }
  return { step: step.key, pieces, list, umbrella, storm: r.icon === 'storm' };
}
// A closed umbrella, held like a cane by the hand on the right (at 150, 188 in the figure's 200 x 320): point down.
export const UMBRELLA = '<g data-umbrella><path d="M153 178q0-14 12-14t12 14" fill="none" stroke="var(--text)" stroke-width="5" stroke-linecap="round"/>'
  + '<path d="M153 178V296" stroke="var(--text)" stroke-width="5" stroke-linecap="round"/>'
  + '<path d="M153 200L163 210L155 284H151L143 210Z" fill="var(--accent)" stroke="var(--text)" stroke-width="2" stroke-linejoin="round"/></g>';
