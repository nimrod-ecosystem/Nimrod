// modules/kitchen_measures.js -- KITCHEN MEASURES (type 'kitchen_measures'): halve, double or triple an amount in a recipe,
// and the fewest scoops that measure it with the spoons and cups somebody owns (second game jam, 2026-12-24).
//
// Practical, not a game. Pick how much the recipe says (¾ cup) and the change (half). It shows, and can say:
//   "Half of ¾ cup is 6 tablespoons: ¼ cup and 2 tablespoons."
// When the person's own set cannot make it exactly, it says the nearest and whether that is a little under or over. Below
// it, "What it equals": the amount picked in the other US measures and in milliliters.
//
// CHECKED FIRST (register --find measure / cups / convert / recipe, and the repo): the calculator does arithmetic and knows
// no units; nothing converts kitchen measures. So this is new, and it uses the shared pieces: control_walk.js for one
// switch, the speech layer's answer seam for button names (town.js does the same), ctx.output.say, ctx.state.
//
// *** THE FACTS, AND WHERE THEY COME FROM. *** US customary volume, as NIST defines it (NIST Handbook 44, Appendix C,
// "General Tables of Units of Measurement"; NIST SP 811, Appendix B):
//   3 teaspoons = 1 tablespoon; 16 tablespoons = 1 cup; 1 cup = 8 US fluid ounces; 2 cups = 1 pint; 2 pints = 1 quart;
//   4 quarts = 1 gallon; 1 US gallon = 231 cubic inches exactly, and 1 inch = 2.54 cm exactly. So
//   1 US gallon = 231 x 16.387064 = 3785.411784 mL, 1 US fluid ounce = 1/128 of it = 29.5735295625 mL EXACTLY,
//   1 cup = 236.5882365 mL, 1 tablespoon = 14.78676478125 mL, 1 teaspoon = 4.92892159375 mL.
// VOLUME ONLY. No cups to grams: that depends on the ingredient (a cup of flour is not a cup of sugar), and a wrong
// weight is worse than none. Nothing about health or diet.
//
// *** NO FLOATS IN THE SUMS. *** Every amount is a whole number of UNITs, one UNIT = 1/48 teaspoon. Why 48: the smallest
// spoon is 1/8 teaspoon (6 UNITs), and a half, a third or two thirds of any amount here is still whole (6 is divisible
// by 2 and 3). So "a third of ⅛ teaspoon" is exactly 2 UNITs, and the search below is integer arithmetic only.
//
// EVERY WAY IN:
//   * ONE SWITCH / TWO: control_walk.js steps every button in reading order and wraps; `select` presses the lit one
//     (the first press only lights, the walk's own rule). No timed or quick press anywhere.
//   * TOUCH and KEYBOARD: they are ordinary buttons (Tab, Enter, Space).
//   * VOICE: while it listens (`listenForButtons`, for `listenMs` after a press), saying a button's name
//     ("three quarters of a cup", "double", "say it") presses that button, through the speech layer's answer seam
//     (input_speech.js `speech/grammar` / `speech/answer`, as town.js does). With the wake phrase, "next" and "select"
//     walk it like any module (actions.js MODULE_VERBS).
// LEFT ALONE it keeps showing the last answer and its card. Nothing moves, flashes, or waits for anybody. The only timer
// ends the listening window (a setting); it never needs a press.

import { registerModule } from '../module.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { SPEECH_GRAMMAR_TOPIC, SPEECH_ANSWER_TOPIC, UNKNOWN_WORD, normalize } from '../input_speech.js';
import { esc } from '../quiz_flow.js';

export const TYPE = 'kitchen_measures';

// The exact units, in UNITs (1/48 teaspoon). From NIST's table above: 3 tsp = 1 tbsp, 16 tbsp = 1 cup, 2 tbsp = 1 fl oz.
export const UNIT = Object.freeze({ tsp: 48, tbsp: 144, floz: 288, cup: 2304, pint: 4608, quart: 9216, gallon: 36864 });
// 1 UNIT in milliliters is 29.5735295625 / 288; kept as a whole-number ratio (mL per fl oz times 10^10) for BigInt sums.
const ML_PER_FLOZ_E10 = 295735295625n;

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };

// THE MEASURES SOMEBODY MAY OWN. `own` is the default, each argued:
//   ⅛ tsp ON    FOR: halving ¼ teaspoon (salt, baking soda) is exactly what this is for, and most 5- and 6-piece spoon sets
//               have it. AGAINST: the plainest 4-piece set does not, and then a "⅛ teaspoon" answer cannot be measured.
//               On, because the answer still reads as "half of ¼ teaspoon"; off is one setting away.
//   ¼, ½, 1 tsp, 1 tbsp, and ¼, ⅓, ½, 1 cup ON   the usual 4-piece spoon set and 4-piece cup set.
//   ½ tbsp, ⅛ cup, ⅔ cup, ¾ cup OFF   in some sets, not most; an answer that uses a measure somebody lacks is worse
//               than one more scoop.
export const MEASURES = Object.freeze([
  { id: 'tsp18', u: 6, unit: 'tsp', n: 1, d: 8, own: true },
  { id: 'tsp14', u: 12, unit: 'tsp', n: 1, d: 4, own: true },
  { id: 'tsp12', u: 24, unit: 'tsp', n: 1, d: 2, own: true },
  { id: 'tsp1', u: 48, unit: 'tsp', n: 1, d: 1, own: true },
  { id: 'tbsp12', u: 72, unit: 'tbsp', n: 1, d: 2, own: false },
  { id: 'tbsp1', u: 144, unit: 'tbsp', n: 1, d: 1, own: true },
  { id: 'cup18', u: 288, unit: 'cup', n: 1, d: 8, own: false },
  { id: 'cup14', u: 576, unit: 'cup', n: 1, d: 4, own: true },
  { id: 'cup13', u: 768, unit: 'cup', n: 1, d: 3, own: true },
  { id: 'cup12', u: 1152, unit: 'cup', n: 1, d: 2, own: true },
  { id: 'cup23', u: 1536, unit: 'cup', n: 2, d: 3, own: false },
  { id: 'cup34', u: 1728, unit: 'cup', n: 3, d: 4, own: false },
  { id: 'cup1', u: 2304, unit: 'cup', n: 1, d: 1, own: true },
]);

// THE AMOUNTS A RECIPE SAYS, to pick from. The common recipe amounts, smallest first.
export const AMOUNTS = Object.freeze([
  ['tsp18', 'tsp', 1, 8], ['tsp14', 'tsp', 1, 4], ['tsp12', 'tsp', 1, 2], ['tsp1', 'tsp', 1, 1],
  ['tbsp12', 'tbsp', 1, 2], ['tbsp1', 'tbsp', 1, 1],
  ['cup14', 'cup', 1, 4], ['cup13', 'cup', 1, 3], ['cup12', 'cup', 1, 2], ['cup23', 'cup', 2, 3], ['cup34', 'cup', 3, 4],
  ['cup1', 'cup', 1, 1], ['cup112', 'cup', 3, 2], ['cup2', 'cup', 2, 1], ['cup3', 'cup', 3, 1],
].map(([id, unit, n, d]) => Object.freeze({ id, unit, n, d, u: (UNIT[unit] * n) / d })));

// THE CHANGES. `lead` starts the sentence.
export const CHANGES = Object.freeze([
  { id: 'half', n: 1, d: 2, label: 'Half', lead: 'Half of' },
  { id: 'third', n: 1, d: 3, label: 'A third', lead: 'A third of' },
  { id: 'twothirds', n: 2, d: 3, label: 'Two thirds', lead: 'Two thirds of' },
  { id: 'same', n: 1, d: 1, label: 'The same', lead: '' },
  { id: 'double', n: 2, d: 1, label: 'Double', lead: 'Double' },
  { id: 'triple', n: 3, d: 1, label: 'Triple', lead: 'Triple' },
].map(Object.freeze));

// The first pick, before anybody has chosen: ¾ cup halved, the example the panel is easiest to read from. Any pick will do.
export const PICK_DEFAULT = Object.freeze({ pickAmount: 'cup34', pickChange: 'half' });
const ownKey = (id) => `own_${id}`;
// Listening for button names, as town.js argues for place names: FOR, "double" said with flour on both hands is the
// point. AGAINST: while it listens, words said without the wake phrase go here, and the speech layer quiets music and
// videos beside it, as for any game that listens. So nothing here turns a microphone on: that is the person's own voice setting
// (`speechOn`). And with it on, this waits for a press (2026-12-25): a panel nobody has touched does not quiet the room. A minute after
// a press bounds it; "as long as it shows", which somebody has to choose, and off are each one setting away.
const LISTEN_DEFAULT_MS = 60000;

export const KITCHEN_DEFAULTS = Object.freeze({
  ...Object.fromEntries(MEASURES.map((m) => [ownKey(m.id), m.own])),
  // Milliliters ON: they cost one line, and a recipe from outside the US is in them. AGAINST: clutter; one setting.
  showMl: true,
  // Said aloud ON: it speaks only when somebody presses something, so the voice is always wanted (ask_ball's argument),
  // and a cook's eyes are on the bowl. AGAINST: a room where it should be read, not heard; one setting.
  sayAloud: true,
  listenForButtons: true,
  listenMs: LISTEN_DEFAULT_MS,
  ...PICK_DEFAULT,
});

// ---- words --------------------------------------------------------------------------------------------------------------
const GLYPH = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞', '1/6': '⅙', '5/6': '⅚' };
const ORD = { 2: 'half', 3: 'third', 4: 'quarter', 6: 'sixth', 8: 'eighth', 9: 'ninth', 12: 'twelfth', 16: 'sixteenth', 24: 'twenty-fourth', 48: 'forty-eighth' };
const NUMW = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
const NAMES = {
  tsp: ['teaspoon', 'teaspoons'], tbsp: ['tablespoon', 'tablespoons'], floz: ['fluid ounce', 'fluid ounces'],
  cup: ['cup', 'cups'], pint: ['pint', 'pints'], quart: ['quart', 'quarts'], gallon: ['gallon', 'gallons'],
};

/** `n/d` in lowest terms, as { w, n, d }: a whole part and a proper fraction. PURE. */
export function mixed(n, d) {
  const g = gcd(n, d); n /= g; d /= g;
  return { w: Math.floor(n / d), n: n % d, d };
}
/** A number of a unit, written: "1½ cups", "⅔ teaspoon", "1/24 teaspoon", "2 tablespoons". PURE. */
export function writeQty(n, d, unit) {
  const m = mixed(n, d);
  const f = m.n ? (GLYPH[`${m.n}/${m.d}`] || `${m.n}/${m.d}`) : '';
  const num = m.w ? `${m.w}${f ? (GLYPH[`${m.n}/${m.d}`] ? f : ` ${f}`) : ''}` : f || '0';
  const plural = m.w > 1 || (m.w === 1 && m.n > 0);
  return `${num} ${NAMES[unit][plural ? 1 : 0]}`;
}
/** The same, as it is said: "1 and a half cups", "two thirds of a teaspoon", "a quarter of a cup", "2 tablespoons".
 * Words, not "3/4": a speech engine may read a slash aloud. PURE. */
export function sayQty(n, d, unit) {
  const m = mixed(n, d);
  const [one, many] = NAMES[unit];
  const ord = ORD[m.d] || null;
  const fracWords = (k) => {
    if (!ord) return `${k} over ${m.d}`;
    if (m.d === 2) return 'a half';
    if (k === 1) return `${/^[aeiou]/.test(ord) ? 'an' : 'a'} ${ord}`;
    return `${NUMW[k] || k} ${ord}s`;
  };
  if (!m.n) return `${m.w} ${m.w === 1 ? one : many}`;
  if (!m.w) {
    if (m.d === 2) return `half a ${one}`;
    return `${fracWords(m.n)} of a ${one}`;
  }
  return `${m.w} and ${fracWords(m.n)} ${many}`;
}

/** An amount in UNITs in its plainest exact words: cups when it is a quarter or a third of a cup or more and in those,
 * else tablespoons and teaspoons, else teaspoons. { text, spoken }. PURE. */
export function amountName(u) {
  if (u >= UNIT.cup / 4 && (u % (UNIT.cup / 4) === 0 || u % (UNIT.cup / 3) === 0)) {
    return { text: writeQty(u, UNIT.cup, 'cup'), spoken: sayQty(u, UNIT.cup, 'cup') };
  }
  if (u >= UNIT.tbsp) {
    const t = Math.floor(u / UNIT.tbsp), r = u % UNIT.tbsp;
    if (!r || r === UNIT.tbsp / 2) return { text: writeQty(u, UNIT.tbsp, 'tbsp'), spoken: sayQty(u, UNIT.tbsp, 'tbsp') };
    return { text: `${writeQty(t, 1, 'tbsp')} and ${writeQty(r, UNIT.tsp, 'tsp')}`, spoken: `${sayQty(t, 1, 'tbsp')} and ${sayQty(r, UNIT.tsp, 'tsp')}` };
  }
  return { text: writeQty(u, UNIT.tsp, 'tsp'), spoken: sayQty(u, UNIT.tsp, 'tsp') };
}

const measureById = (id) => MEASURES.find((m) => m.id === id) || null;
const measureText = (m) => writeQty(m.n, m.d, m.unit);
const measureSaid = (m) => sayQty(m.n, m.d, m.unit);
const TIMES = ['', 'once', 'twice'];
/** One measure used `k` times: "2 tablespoons", "¼ cup", "⅓ cup twice". { text, spoken }. PURE. */
export function scoopWords(m, k) {
  if (k === 1) return { text: measureText(m), spoken: measureSaid(m) };
  if (m.n === 1 && m.d === 1) return { text: writeQty(k, 1, m.unit), spoken: sayQty(k, 1, m.unit) };
  const times = TIMES[k] || `${k} times`;
  return { text: `${measureText(m)} ${times}`, spoken: `${measureSaid(m)}, ${times}` };
}
const joinAnd = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

// ---- THE SEARCH ----------------------------------------------------------------------------------------------------------
// The best way to make `target` UNITs exactly from `sizes` (each usable any number of times), or null. BEST means, in order:
//   1. the fewest scoops;
//   2. then the fewest different measures (less to find and wash);
//   3. then the bigger small scoops: the scoops compared smallest first, the larger wins. A small spoon is the fiddliest
//      and, filled over and over, the least accurate. This is why half of ¾ cup is "¼ cup and 2 tablespoons", not the
//      equally short "⅓ cup and 2 teaspoons".
// A depth-first search over the measures, biggest first, cut off as soon as it cannot beat the best so far. MAX_NODES
// bounds an odd set of many sizes; no amount or set here comes near it (the suite's largest, 9 cups in tablespoons, is a
// few hundred), and past it the best found so far, still exact, is the answer.
const MAX_NODES = 200000;
const better = (a, b) => {
  if (!b) return true;
  if (a.scoops !== b.scoops) return a.scoops < b.scoops;
  if (a.kinds !== b.kinds) return a.kinds < b.kinds;
  for (let i = 0; i < a.asc.length; i++) if (a.asc[i] !== b.asc[i]) return a.asc[i] > b.asc[i];
  return false;
};
/** `sizes` in UNITs -> { counts: [[size, k], ...] biggest first, scoops } or null when nothing makes it exactly. PURE. */
export function bestExact(target, sizes) {
  const s = [...new Set(sizes.filter((x) => Number.isInteger(x) && x > 0))].sort((a, b) => b - a);
  if (!(target > 0) || !s.length) return null;
  let best = null, nodes = 0;
  const picked = new Array(s.length).fill(0);
  (function go(i, rem, scoops) {
    if (++nodes > MAX_NODES) return;
    if (rem === 0) {
      const counts = s.map((x, j) => [x, picked[j]]).filter(([, k]) => k > 0);
      const asc = counts.flatMap(([x, k]) => new Array(k).fill(x)).sort((a, b) => a - b);
      const c = { counts, scoops, kinds: counts.length, asc };
      if (better(c, best)) best = c;
      return;
    }
    if (i >= s.length) return;
    if (best && scoops + Math.ceil(rem / s[i]) > best.scoops) return;
    for (let k = Math.floor(rem / s[i]); k >= 0; k--) {
      picked[i] = k;
      go(i + 1, rem - k * s[i], scoops + k);
    }
    picked[i] = 0;
  }(0, target, 0));
  return best ? { counts: best.counts, scoops: best.scoops } : null;
}

/** The nearest amount `sizes` can make, not `target` itself: { u, under, counts, scoops }. Nearest first (it is the
 * amount that was asked for); then fewer scoops; then under rather than over (a little more can be added, not taken
 * out). At least one scoop. PURE. */
export function nearest(target, sizes) {
  const s = [...new Set(sizes.filter((x) => Number.isInteger(x) && x > 0))];
  if (!s.length) return null;
  const top = target + Math.min(...s);
  const dp = new Array(top + 1).fill(Infinity); dp[0] = 0;        // the fewest scoops that make v
  for (let v = 1; v <= top; v++) for (const x of s) if (x <= v && dp[v - x] + 1 < dp[v]) dp[v] = dp[v - x] + 1;
  let pick = -1;
  for (let v = 1; v <= top; v++) {
    if (v === target || dp[v] === Infinity) continue;
    if (pick < 0) { pick = v; continue; }
    const dv = Math.abs(v - target), dp0 = Math.abs(pick - target);
    if (dv < dp0 || (dv === dp0 && (dp[v] < dp[pick] || (dp[v] === dp[pick] && v < target && pick > target)))) pick = v;
  }
  if (pick < 0) return null;
  const e = bestExact(pick, s);
  return { u: pick, under: pick < target, counts: e.counts, scoops: e.scoops };
}

// ---- settings in force ---------------------------------------------------------------------------------------------------
const LISTEN_CHOICES = [30000, 60000, 300000, 0];
/** The settings and pick in force, every value checked. PURE. */
export function kitchenConfig(s = {}) {
  const c = { ...KITCHEN_DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
  for (const m of MEASURES) c[ownKey(m.id)] = typeof c[ownKey(m.id)] === 'boolean' ? c[ownKey(m.id)] : m.own;
  c.showMl = c.showMl !== false; c.sayAloud = c.sayAloud !== false; c.listenForButtons = c.listenForButtons !== false;
  c.listenMs = LISTEN_CHOICES.includes(Number(c.listenMs)) ? Number(c.listenMs) : LISTEN_DEFAULT_MS;
  if (!AMOUNTS.some((a) => a.id === c.pickAmount)) c.pickAmount = PICK_DEFAULT.pickAmount;
  if (!CHANGES.some((x) => x.id === c.pickChange)) c.pickChange = PICK_DEFAULT.pickChange;
  return c;
}
/** The measures a config says the person owns. PURE. */
export const ownedMeasures = (cfg) => MEASURES.filter((m) => cfg[ownKey(m.id)]);

// ---- the answer ----------------------------------------------------------------------------------------------------------
const FILL = { '1/2': 'halfway', '1/3': 'a third full', '2/3': 'two thirds full', '1/4': 'a quarter full', '3/4': 'three quarters full' };
/** The whole answer for an amount, a change and the measures owned: { u, exact, text, spoken, scoops }. PURE. */
export function answerFor(amountId, changeId, owned) {
  const a = AMOUNTS.find((x) => x.id === amountId) || AMOUNTS[0];
  const ch = CHANGES.find((x) => x.id === changeId) || CHANGES[0];
  const u = (a.u * ch.n) / ch.d;            // whole, by the choice of UNIT (see the header)
  const from = { text: writeQty(a.n, a.d, a.unit), spoken: sayQty(a.n, a.d, a.unit) };
  const total = amountName(u);
  const lead = (w) => (ch.lead ? `${ch.lead} ${w}` : w);
  const head = {
    text: ch.id === 'same' ? `${from.text}` : `${lead(from.text)} is ${total.text}`,
    spoken: ch.id === 'same' ? `${from.spoken}` : `${lead(from.spoken)} is ${total.spoken}`,
  };
  const ms = owned.slice().sort((x, y) => y.u - x.u);
  if (!ms.length) {
    const end = 'Choose the measures you have in this panel’s settings.';
    return { u, exact: false, scoops: [], text: `${head.text}. ${end}`, spoken: `${head.spoken}. ${end}` };
  }
  const bySize = new Map(ms.map((m) => [m.u, m]));
  const words = (counts) => counts.map(([x, k]) => scoopWords(bySize.get(x), k));
  const list = (counts) => { const w = words(counts); return { text: joinAnd(w.map((x) => x.text)), spoken: joinAnd(w.map((x) => x.spoken)) }; };
  const scoops = (counts) => counts.map(([x, k]) => ({ id: bySize.get(x).id, k }));
  const smallest = ms[ms.length - 1];
  const exact = bestExact(u, ms.map((m) => m.u));
  if (exact) {
    const l = list(exact.counts);
    const one = exact.scoops === 1;
    if (ch.id === 'same') {
      return { u, exact: true, scoops: scoops(exact.counts),
        text: one ? `${head.text} is one scoop of your ${l.text} measure.` : `${head.text}: ${l.text}.`,
        spoken: one ? `${head.spoken} is one scoop of your ${l.spoken} measure.` : `${head.spoken}: ${l.spoken}.` };
    }
    // One line when the scoops ARE the total ("Triple 1 teaspoon is 1 tablespoon."); else both ("... is 2 tablespoons: ⅛ cup.").
    const same = l.text === total.text;
    return { u, exact: true, scoops: scoops(exact.counts),
      text: same ? `${head.text}.` : `${head.text}: ${l.text}.`, spoken: same ? `${head.spoken}.` : `${head.spoken}: ${l.spoken}.` };
  }
  if (u < smallest.u) {
    // Less than the smallest measure owned: fill that one part way, which is how a cook does it.
    const m = mixed(u, smallest.u);
    const f = FILL[`${m.n}/${m.d}`] || `about ${Math.round((100 * u) / smallest.u)} percent full`;
    const t = `That is less than your smallest measure: fill the ${measureText(smallest)} ${f}.`;
    const sp = `That is less than your smallest measure: fill the ${measureSaid(smallest)} ${f}.`;
    return { u, exact: false, scoops: [{ id: smallest.id, k: 1 }], partial: true, text: `${head.text}. ${t}`, spoken: `${head.spoken}. ${sp}` };
  }
  const near = nearest(u, ms.map((m) => m.u));
  const l = list(near.counts);
  const side = near.under ? 'a little under' : 'a little over';
  return { u, exact: false, near: near.u, under: near.under, scoops: scoops(near.counts),
    text: `${head.text}. Nearest with your measures: ${l.text}, ${side}.`,
    spoken: `${head.spoken}. Nearest with your measures: ${l.spoken}, ${side}.` };
}

// ---- what it equals ------------------------------------------------------------------------------------------------------
/** UNITs in milliliters, rounded: to the nearest tenth under 10 mL, to the nearest whole mL from 10 up. Half rounds up.
 * { ml (a Number), text ('about 237 mL'), spoken }. Integer arithmetic (BigInt), from 1 fl oz = 29.5735295625 mL. PURE. */
export function toMl(u) {
  const num = BigInt(u) * ML_PER_FLOZ_E10;                 // mL x 288 x 10^10
  const den = 288n * 10n ** 10n;
  const round = (n, d) => Number((2n * n + d) / (2n * d));
  const tenths = round(num * 10n, den);
  const ml = tenths < 100 ? tenths / 10 : round(num, den);
  const s = ml < 10 ? ml.toFixed(1) : String(ml);
  return { ml, text: `about ${s} mL`, spoken: `about ${s} milliliters` };
}
// The rows, smallest unit first, each shown only where it reads as a kitchen amount:
//   teaspoons always; tablespoons from ½ tablespoon (as tablespoons and teaspoons); fluid ounces from ½ fl oz (1 tbsp);
//   cups from ⅛ cup (2 tbsp); pints from ¼ pint (½ cup); quarts from ¼ quart (1 cup); gallons from ¼ gallon (1 quart).
// The amount's own unit is left out ("½ cup equals ½ cup" says nothing).
const ROWS = [
  ['tsp', 0], ['tbsp', UNIT.tbsp / 2], ['floz', UNIT.floz / 2], ['cup', UNIT.cup / 8], ['pint', UNIT.pint / 4],
  ['quart', UNIT.quart / 4], ['gallon', UNIT.gallon / 4],
];
/** The amount `amountId` in the other US measures, and in mL when `ml`: [{ unit, text, spoken }]. PURE. */
export function equivalents(amountId, { ml = true } = {}) {
  const a = AMOUNTS.find((x) => x.id === amountId) || AMOUNTS[0];
  const out = [];
  for (const [unit, from] of ROWS) {
    if (unit === a.unit || a.u < from) continue;
    if (unit === 'tbsp' && a.u >= UNIT.tbsp && a.u % (UNIT.tbsp / 2)) {
      const t = Math.floor(a.u / UNIT.tbsp), r = a.u % UNIT.tbsp;
      out.push({ unit, text: `${writeQty(t, 1, 'tbsp')} and ${writeQty(r, UNIT.tsp, 'tsp')}`, spoken: `${sayQty(t, 1, 'tbsp')} and ${sayQty(r, UNIT.tsp, 'tsp')}` });
      continue;
    }
    out.push({ unit, text: writeQty(a.u, UNIT[unit], unit), spoken: sayQty(a.u, UNIT[unit], unit) });
  }
  if (ml) { const m = toMl(a.u); out.push({ unit: 'ml', text: m.text, spoken: m.spoken }); }
  return out;
}
/** "¾ cup equals ..." for reading aloud. PURE. */
export function equalsWords(amountId, opts) {
  const a = AMOUNTS.find((x) => x.id === amountId) || AMOUNTS[0];
  const w = `${sayQty(a.n, a.d, a.unit)} equals ${joinAnd(equivalents(amountId, opts).map((r) => r.spoken))}.`;
  return w[0].toUpperCase() + w.slice(1);
}

// ---- voice: the buttons' names -------------------------------------------------------------------------------------------
/** The ways each amount can be said (letters only: the speech layer's `normalize` drops digits). PURE. */
export function amountPhrases(a) {
  const [one, many] = NAMES[a.unit];
  const m = mixed(a.n, a.d);
  const ord = ORD[m.d];
  if (!m.n) return m.w === 1 ? [`one ${one}`, `a ${one}`] : [`${NUMW[m.w]} ${many}`];
  if (m.w) return [`${NUMW[m.w]} and a half ${many}`, `a ${one} and a half`, `${NUMW[m.w]} and a half ${one}`];
  if (m.d === 2) return [`half a ${one}`, `a half ${one}`, `half ${one}`, `one half ${one}`];
  const an = /^[aeiou]/.test(ord) ? 'an' : 'a';
  if (m.n === 1) return [`${an} ${ord} ${one}`, `${ord} ${one}`, `one ${ord} ${one}`, `${an} ${ord} of a ${one}`];
  return [`${NUMW[m.n]} ${ord}s ${one}`, `${NUMW[m.n]} ${ord}s of a ${one}`];
}
const CHANGE_PHRASES = {
  half: ['half', 'half it', 'halve it', 'halve', 'half of it'], third: ['a third', 'third', 'a third of it'],
  twothirds: ['two thirds', 'two thirds of it'], same: ['the same', 'same', 'as it is'],
  double: ['double', 'double it', 'twice'], triple: ['triple', 'triple it', 'three times'],
};
const SAY_PHRASES = { say: ['say it', 'say it again', 'read it'], equals: ['what it equals', 'what does it equal', 'say what it equals'] };
/** phrase -> the button it presses: { kind: 'amount'|'change'|'say', id }. PURE. */
export function voiceButtons() {
  const out = {};
  for (const a of AMOUNTS) for (const p of amountPhrases(a)) out[p] = { kind: 'amount', id: a.id };
  for (const [id, ps] of Object.entries(CHANGE_PHRASES)) for (const p of ps) out[p] = { kind: 'change', id };
  for (const [id, ps] of Object.entries(SAY_PHRASES)) for (const p of ps) out[p] = { kind: 'say', id };
  return out;
}
/** What was heard, as a button, or null. "please" in front is let through. PURE. */
export function buttonFromSpeech(text) {
  const s = normalize(text).replace(/^please /, '');
  return voiceButtons()[s] || null;
}

// ---- the settings, as data -----------------------------------------------------------------------------------------------
const tspOrCup = (m) => `I have a ${measureText(m)} measure`;
export const KITCHEN_SETTINGS = [
  ...MEASURES.map((m) => ({ key: ownKey(m.id), label: tspOrCup(m), default: m.own, level: 'essential', onLabel: 'Yes', offLabel: 'No',
    ...(m.id === 'tsp18' ? { note: 'The answers use only the measures you have. A measuring jug with lines on it measures any of these.' } : {}) })),
  { key: 'showMl', label: 'Show milliliters too', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No',
    note: 'Rounded to a tenth under 10 mL, to the nearest mL from 10 up.' },
  { key: 'sayAloud', label: 'Say the answer aloud', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No, only show it' },
  { key: 'listenForButtons', label: 'Press a button by saying its name', default: true, level: 'standard',
    onLabel: 'Yes ("double", "half a cup")', offLabel: 'No',
    note: 'Only when voice is on for you, and after a press here. While it listens, words said without the wake phrase go here, and videos and music '
      + 'beside it go quiet, as for any game that listens.' },
  { key: 'listenMs', label: 'Listen for button names for', kind: 'choice', default: LISTEN_DEFAULT_MS, level: 'standard',
    options: [{ value: 30000, label: '30 seconds after a press' }, { value: 60000, label: '1 minute after a press' },
      { value: 300000, label: '5 minutes after a press' }, { value: 0, label: 'As long as it shows' }],
    appliesWhen: (v) => !v || v.listenForButtons !== false },
];

// ---- the panel -----------------------------------------------------------------------------------------------------------
const STYLE_ID = 'kitchen-measures-style';
const STYLE = `.km{height:100%;overflow:auto;box-sizing:border-box;padding:10px 12px 16px;color:var(--text)}
.km h2,.km h3{font-size:1rem;margin:12px 0 6px}
.km-answer{font-size:1.2rem;line-height:1.4;margin:0 0 4px;padding:10px 12px;border-radius:10px;border:1px solid var(--border,currentColor);background:var(--surface,transparent)}
.km-answer p{margin:0}.km-answer .km-ml{font-size:.95rem;color:var(--text-muted,inherit);margin-top:4px}
.km-row{display:flex;flex-wrap:wrap;gap:6px}
.km button{min-height:44px;min-width:44px;font:inherit;padding:6px 10px;border-radius:8px;border:1px solid var(--border,currentColor);background:var(--surface-alt,transparent);color:inherit;cursor:pointer}
.km button[aria-pressed="true"]{background:var(--accent,var(--text,#222));color:var(--on-accent,var(--surface,#fff));border:2px solid var(--text,currentColor);font-weight:700}
.km button:focus-visible{outline:3px solid var(--focus,var(--accent,currentColor));outline-offset:2px}
.km .is-scan{outline:4px solid var(--scan-ring,var(--focus,currentColor));outline-offset:2px}
.km-eq ul{margin:0;padding-left:1.2em}.km-eq li{margin:2px 0}
.km-hint{color:var(--text-muted,inherit);font-size:.9rem;margin:6px 0 0}`;

registerModule(
  { type: TYPE, title: 'Kitchen measures', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'Halve, double or triple an amount in a recipe, and the fewest scoops that measure it with the spoons and cups you have.',
    settings: KITCHEN_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let el = null, walk = null, offWalk = () => {}, offState = () => {}, listening = false, listenTimer = null, hidden = false, dead = false;
    const cfg = () => kitchenConfig(state?.get?.() || {});
    const say = (text) => { try { ctx.output?.say?.(text, { source: TYPE }); } catch (err) { console.error('kitchen_measures: say', err); } };
    const current = () => { const c = cfg(); return answerFor(c.pickAmount, c.pickChange, ownedMeasures(c)); };

    function frame() {
      const amt = (u) => AMOUNTS.filter((a) => a.unit === u || (u === 'tsp' && a.unit === 'tbsp'));
      const btn = (kind, id, label) => `<button type="button" data-km-${kind}="${id}" aria-pressed="false">${esc(label)}</button>`;
      return `<div class="km" data-kitchen-measures>
        <section class="km-answer" aria-live="polite"><p data-km-said></p><p class="km-ml" data-km-ml></p></section>
        <h3 id="km-h-amt">How much the recipe says</h3>
        <div class="km-row" role="group" aria-labelledby="km-h-amt">${amt('tsp').map((a) => btn('amount', a.id, writeQty(a.n, a.d, a.unit))).join('')}</div>
        <div class="km-row" role="group" aria-labelledby="km-h-amt" style="margin-top:6px">${amt('cup').map((a) => btn('amount', a.id, writeQty(a.n, a.d, a.unit))).join('')}</div>
        <h3 id="km-h-ch">Change it</h3>
        <div class="km-row" role="group" aria-labelledby="km-h-ch">${CHANGES.map((c) => btn('change', c.id, c.label)).join('')}</div>
        <div class="km-row" style="margin-top:10px"><button type="button" data-km-say="say">Say it</button><button type="button" data-km-say="equals">Say what it equals</button></div>
        <section class="km-eq"><h3 data-km-eq-head></h3><ul data-km-eq></ul><p class="km-hint" data-km-eq-hint></p></section></div>`;
    }
    // Only the words and the pressed marks change, in place, so a keyboard's focus and the switch's light stay put.
    function draw() {
      if (!el) return;
      const c = cfg(), ans = current();
      el.querySelector('[data-km-said]').textContent = ans.text;
      el.querySelector('[data-km-ml]').textContent = c.showMl ? `${toMl(ans.u).text[0].toUpperCase()}${toMl(ans.u).text.slice(1)}.` : '';
      for (const b of el.querySelectorAll('[data-km-amount]')) b.setAttribute('aria-pressed', String(b.dataset.kmAmount === c.pickAmount));
      for (const b of el.querySelectorAll('[data-km-change]')) b.setAttribute('aria-pressed', String(b.dataset.kmChange === c.pickChange));
      const a = AMOUNTS.find((x) => x.id === c.pickAmount);
      el.querySelector('[data-km-eq-head]').textContent = `What ${writeQty(a.n, a.d, a.unit)} equals`;
      el.querySelector('[data-km-eq]').innerHTML = equivalents(c.pickAmount, { ml: c.showMl }).map((r) => `<li data-km-unit="${r.unit}">${esc(r.text)}</li>`).join('');
      el.querySelector('[data-km-eq-hint]').textContent = c.showMl
        ? 'US measures. Milliliters are rounded to a tenth under 10 mL, to the nearest mL from 10 up; 1 US cup is exactly 236.5882365 mL.'
        : 'US measures.';
    }
    function press(kind, id) {
      const c = cfg();
      if (kind === 'say') { say(id === 'equals' ? equalsWords(c.pickAmount, { ml: c.showMl }) : current().spoken); openListening(); return; }
      const patch = kind === 'amount' ? { pickAmount: id } : { pickChange: id };
      state?.set?.(patch);
      draw();
      if (cfg().sayAloud) say(current().spoken);
      openListening();
    }
    function onClick(e) {
      const b = e.target?.closest?.('button');
      if (!b || !el?.contains(b)) return;
      if (b.dataset.kmAmount) press('amount', b.dataset.kmAmount);
      else if (b.dataset.kmChange) press('change', b.dataset.kmChange);
      else if (b.dataset.kmSay) press('say', b.dataset.kmSay);
    }

    // ---- voice (town.js's pattern) ----
    function announce(open) {
      try {
        bus.publish(SPEECH_GRAMMAR_TOPIC, { source: TYPE, instanceId: ctx.instanceId || null, phase: 'buttons', open: !!open,
          words: open ? [...Object.keys(voiceButtons()), UNKNOWN_WORD] : [] });
      } catch { /* nobody listening */ }
    }
    const listenWanted = () => !dead && !hidden && cfg().listenForButtons;
    function openListening() {
      if (listenTimer) { clearTimeout(listenTimer); listenTimer = null; }
      if (!listenWanted()) { if (listening) { listening = false; announce(false); } return; }
      listening = true;
      announce(true);
      const ms = cfg().listenMs;
      if (ms > 0) listenTimer = setTimeout(() => { listenTimer = null; if (listening) { listening = false; announce(false); } }, ms);
    }
    /** Shown, or a setting changed: listening starts by itself only when somebody chose "as long as it shows". */
    function settleListening() {
      const always = cfg().listenMs === 0;
      if (listening ? !listenWanted() || (always && listenTimer) : listenWanted() && always) openListening();
    }
    function heard(r) {
      if (dead || !listening) return;
      const hit = buttonFromSpeech(r && typeof r === 'object' ? r.text : r);
      if (!hit) return;
      const b = el?.querySelector(`[data-km-${hit.kind}="${hit.id}"]`);
      if (b) b.click(); else press(hit.kind, hit.id);       // the labelled button itself, so the light follows it
    }

    return {
      init() {
        const doc = mount.ownerDocument;
        if (!doc.getElementById(STYLE_ID)) { const s = doc.createElement('style'); s.id = STYLE_ID; s.textContent = STYLE; doc.head.append(s); }
        mount.innerHTML = frame();
        el = mount.firstElementChild;
        el.addEventListener('click', onClick);
        walk = createControlWalk(el);
        offWalk = bindWalk(bus, TYPE, walk);
        bus.subscribe(`${TYPE}/next`, () => openListening());
        bus.subscribe(`${TYPE}/prev`, () => openListening());
        bus.subscribe(SPEECH_ANSWER_TOPIC, (r) => heard(r));
        const o = state?.subscribe?.(() => { draw(); settleListening(); });
        if (typeof o === 'function') offState = o;
        draw();
        settleListening();
      },
      onResize() { /* the layout is CSS; nothing to measure */ },
      onHide() {
        hidden = true; state?.flush?.();
        if (listenTimer) { clearTimeout(listenTimer); listenTimer = null; }
        if (listening) { listening = false; announce(false); }
      },
      onShow() { hidden = false; draw(); settleListening(); },
      destroy() {
        dead = true;
        if (listenTimer) { clearTimeout(listenTimer); listenTimer = null; }
        if (listening) { listening = false; announce(false); }
        try { offWalk(); } catch { /* gone */ }
        try { offState(); } catch { /* gone */ }
        try { walk?.destroy(); } catch { /* gone */ }
        el?.removeEventListener('click', onClick);
        el = null; walk = null;
      },
      __probe: () => ({ listening, said: el?.querySelector('[data-km-said]')?.textContent || '' }),
    };
  },
);
