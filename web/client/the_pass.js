// the_pass.js — THE RULES OF THE PASS (modules/the_pass.js; idea by Relay). PURE: no page, no timers, no chance of its own.
//
// A night is a seed, a level and the picks so far, and everything else is worked out from those. So a reload carries on with the
// same cooks, and a test can play a whole night. Each cook has one quirk, a small function from what has happened to how the
// plate comes out: 3 good, 2 all right, 1 not good.
//
// NOTHING IS RANDOM ONCE THE NIGHT HAS STARTED, argued: a cook who has an off day for no reason feels more like a person. AGAINST,
// and it wins: the game is noticing, and one plate that broke the rule would make a careful player wrong.

import { mulberry32, shuffle } from './rng.js';

const f = (o) => Object.freeze(o);
export const DISHES = f({
  soup: f({ name: 'soup', the: 'the soup' }), salad: f({ name: 'salad', the: 'the salad' }),
  pasta: f({ name: 'pasta', the: 'the pasta' }), pie: f({ name: 'pie', the: 'the pie' }),
});
export const DISH_IDS = Object.freeze(Object.keys(DISHES));
/** Three of each dish: enough for "again" and "first time" to both happen, and short enough for one sitting. */
export const EACH = 3;
export const ORDERS = DISH_IDS.length * EACH;

// Named after things in the kitchen, so nobody's cook shares a name with somebody at home by accident.
export const COOKS = Object.freeze([
  f({ id: 'basil', name: 'Basil', look: f({ tone: '#8a5a3a', hair: 'short', hairColor: '#1b1410' }) }),
  f({ id: 'olive', name: 'Olive', look: f({ tone: '#f3c9a6', hair: 'bun', hairColor: '#9e5449' }) }),
  f({ id: 'pepper', name: 'Pepper', look: f({ tone: '#d9a07a', hair: 'curly', hairColor: '#d8d4cc', glasses: true }) }),
  f({ id: 'clove', name: 'Clove', look: f({ tone: '#6f4a32', hair: 'ponytail', hairColor: '#3a2414' }) }),
]);
export const cookNamed = (words) => COOKS.findIndex((c) => String(words || '').toLowerCase().split(/[^a-z]+/).includes(c.id));

// THE QUIRKS. `of(me)`: how the next plate comes out. `me` = { dish, best (this cook's own dish, for `best`), made: [{ dish, q }]
// this cook's plates tonight, passed: orders given to others since their last one, lastCook: did they have the order before this,
// lastDish: what went out last }. `tell` is what the cook lets on, by how it came out. `short` is the button at the end of the night.
export const QUIRKS = f({
  best: f({ short: 'Great at one dish, slow at the rest', of: (me) => (me.dish === me.best ? 3 : 1),
    tell: { 3: '{name} had it ready before you finished reading the ticket.', 1: '{name} went off to look up how long it takes.' } }),
  builds: f({ short: 'Better each time they repeat a dish', of: (me) => Math.min(3, 1 + me.made.filter((p) => p.dish === me.dish).length),
    tell: { 3: '{name} could make {dish} half asleep by now.', 2: '{name} did {dish} a little better than last time.', 1: '{name} had not made {dish} yet tonight, and it shows.' } }),
  sulks: f({ short: 'Sulks when passed over three times', of: (me) => (me.passed >= 3 ? 1 : 3),
    tell: { 3: '{name} is pleased to be asked.', 1: '{name} put the plate down rather hard.' } }),
  bounces: f({ short: 'Brilliant right after a mistake', of: (me) => [2, 1, 3][me.made.length % 3],
    tell: { 3: '{name} is making up for the last one.', 2: '{name} made it the usual way.', 1: '{name} dropped the salt in, lid and all.' } }),
  warms: f({ short: 'Slow to get going, then good all night', of: (me) => (me.made.length < 2 ? 1 : 3),
    tell: { 3: '{name} is humming now.', 1: '{name} was still looking for an apron.' } }),
  rests: f({ short: 'Needs a rest between orders', of: (me) => (me.lastCook ? 1 : 3),
    tell: { 3: '{name} had a moment to breathe first.', 1: '{name} had not put the last pan down yet.' } }),
  bored: f({ short: 'Bored by making the same dish again', of: (me) => (me.made.some((p) => p.dish === me.dish) ? 1 : 3),
    tell: { 3: '{name} was glad of something new.', 1: '{name} sighed. {Dish}, again.' } }),
});
export const QUIRK_IDS = Object.freeze(Object.keys(QUIRKS));

// HOW HARD. `from`: the quirks a night draws its four from. `also`: how many wrong ones join those four when you say what each cook is
// like. `tells`: whether the cooks let on. Easy leaves out the two that need the most plates to see (bounces, bored).
export const LEVELS = f({
  easy: f({ label: 'Easy', from: ['best', 'builds', 'sulks', 'warms', 'rests'], also: 0, tells: true }),
  medium: f({ label: 'Medium', from: QUIRK_IDS, also: 1, tells: true }),
  hard: f({ label: 'Hard', from: QUIRK_IDS, also: QUIRK_IDS.length, tells: false }),
});
export const levelIn = (id) => (LEVELS[id] ? id : 'easy');

/** The night a seed makes: { quirks: [id per cook], best: a dish, orders: [dish ids], choices: [quirk ids] }. */
export function makeNight(seed, level = 'easy') {
  const lv = LEVELS[levelIn(level)], rand = mulberry32(Number(seed) || 1);
  const drawn = shuffle([...lv.from], rand);
  const quirks = drawn.slice(0, COOKS.length);
  const best = DISH_IDS[Math.floor(rand() * DISH_IDS.length)];
  const orders = shuffle(DISH_IDS.flatMap((d) => Array(EACH).fill(d)), rand);
  const rest = shuffle(QUIRK_IDS.filter((q) => !quirks.includes(q)), rand).slice(0, lv.also);
  // In the list's own order, so where a choice stands says nothing about whose it is.
  const choices = QUIRK_IDS.filter((q) => quirks.includes(q) || rest.includes(q));
  return { quirks, best, orders, choices };
}

/** What cook `i` would be working from, for order `dish`, after `plates` (each { cook, dish, q }; cook -1: the table left). */
function standing(night, plates, i, dish) {
  const made = plates.filter((p) => p.cook === i);
  let passed = 0;
  for (let k = plates.length - 1; k >= 0 && plates[k].cook !== i; k -= 1) if (plates[k].cook >= 0) passed += 1;
  const last = plates[plates.length - 1];
  return { dish, best: night.best, made, passed, lastCook: !!last && last.cook === i, lastDish: last?.dish || null };
}
/** How the plate comes out if cook `i` gets it now. */
export const plateFrom = (night, plates, i, dish) => QUIRKS[night.quirks[i]].of(standing(night, plates, i, dish));

/** Every plate so far, from the picks. A pick that is not a cook (-1) is a table that left. */
export function playNight(night, picks = []) {
  const plates = [];
  for (const [k, cook] of picks.slice(0, night.orders.length).entries()) {
    const dish = night.orders[k];
    plates.push({ n: k + 1, cook, dish, q: COOKS[cook] ? plateFrom(night, plates, cook, dish) : 0 });
  }
  return plates;
}

export const TABLE = f({ 3: 'The plate comes back clean.', 2: 'Most of it gets eaten.', 1: 'It comes back half full.', 0: 'That table got tired of waiting and left.' });
const fill = (t, w) => t.replace(/\{(\w+)\}/g, (_, k) => w[k] ?? '');
/** What there is to notice about one plate: the table, and with `tells`, the cook. */
export function plateWords(night, plate, { tells = true } = {}) {
  const c = COOKS[plate.cook];
  if (!c) return TABLE[0];
  const d = DISHES[plate.dish].name;
  const said = tells ? fill(QUIRKS[night.quirks[plate.cook]].tell[plate.q] || '', { name: c.name, dish: d, Dish: d[0].toUpperCase() + d.slice(1) }) : '';
  return [`${c.name}’s ${d}.`, said, TABLE[plate.q]].filter(Boolean).join(' ');
}
/** Is this cook cross right now? It shows on their face, when the cooks let on. */
export const isCross = (night, plates, i) => night.quirks[i] === 'sulks' && standing(night, plates, i, null).passed >= 3;

/** What a cook was like, in a sentence, for the end of the night. */
export const quirkWords = (night, i) => (night.quirks[i] === 'best' ? `Great at ${DISHES[night.best].name}, slow at the rest` : QUIRKS[night.quirks[i]].short);
/** { known, of, clean, plates }: how many cooks you read right, and how many plates came back clean. */
export function howItWent(night, plates, guesses = []) {
  return { known: night.quirks.filter((q, i) => guesses[i] === q).length, of: COOKS.length, clean: plates.filter((p) => p.q === 3).length, plates: plates.length };
}
export const wentWords = (r) => {
  const cooks = r.known === r.of ? 'You knew all four cooks.' : r.known === 0 ? 'The cooks kept their secrets tonight.' : `You knew ${r.known} of the four cooks.`;
  return `${cooks} ${r.clean} of ${r.plates} plates came back clean.`;
};

/** A saved night, made good: { seed, level, picks, guesses }, or null when there is none. */
export function readNight(raw) {
  if (!raw || typeof raw !== 'object' || !(Number(raw.seed) > 0)) return null;
  const picks = (Array.isArray(raw.picks) ? raw.picks : []).slice(0, ORDERS).map((p) => (COOKS[p] ? p : -1));
  const guesses = picks.length < ORDERS ? [] : (Array.isArray(raw.guesses) ? raw.guesses : []).slice(0, COOKS.length).map((q) => (QUIRKS[q] ? q : ''));
  return { seed: Number(raw.seed), level: levelIn(raw.level), picks, guesses };
}
