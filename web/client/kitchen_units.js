// kitchen_units.js -- KITCHEN AMOUNTS: US spoons and cups, how they are written and said, and the fewest scoops that make one.
//
// Lifted out of modules/kitchen_measures.js on 2026-12-26, unchanged but for the size of a UNIT, so the recipe book (recipe.js) and
// Kitchen measures use the same sums and the same words. Everything here is PURE: no page, no storage.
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
// *** NO FLOATS IN THE SUMS. *** Every amount is a whole number of UNITs, one UNIT = 1/144 teaspoon. Why 144: any number
// can be picked with any measure, so "a third of ⅓ teaspoon" (1/9) has to be whole as well as "a third of ⅛ teaspoon" (1/24).
// 144 divides by 8 and by 9, so every number and change in Kitchen measures is exact.

// The exact units, in UNITs (1/144 teaspoon). From NIST's table above: 3 tsp = 1 tbsp, 16 tbsp = 1 cup, 2 tbsp = 1 fl oz.
export const UNIT = Object.freeze({ tsp: 144, tbsp: 432, floz: 864, cup: 6912, pint: 13824, quart: 27648, gallon: 110592 });
// 1 UNIT in milliliters is 29.5735295625 / 864; kept as a whole-number ratio (mL per fl oz times 10^10) for BigInt sums.
const ML_PER_FLOZ_E10 = 295735295625n;

export const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };

// THE MEASURES SOMEBODY MAY OWN. `own` is the default, each argued:
//   ⅛ tsp ON    FOR: halving ¼ teaspoon (salt, baking soda) is exactly what this is for, and most 5- and 6-piece spoon sets
//               have it. AGAINST: the plainest 4-piece set does not, and then a "⅛ teaspoon" answer cannot be measured.
//               On, because the answer still reads as "half of ¼ teaspoon"; off is one setting away.
//   ¼, ½, 1 tsp, 1 tbsp, and ¼, ⅓, ½, 1 cup ON   the usual 4-piece spoon set and 4-piece cup set.
//   ½ tbsp, ⅛ cup, ⅔ cup, ¾ cup OFF   in some sets, not most; an answer that uses a measure somebody lacks is worse
//               than one more scoop.
export const MEASURES = Object.freeze([
  { id: 'tsp18', u: 18, unit: 'tsp', n: 1, d: 8, own: true },
  { id: 'tsp14', u: 36, unit: 'tsp', n: 1, d: 4, own: true },
  { id: 'tsp12', u: 72, unit: 'tsp', n: 1, d: 2, own: true },
  { id: 'tsp1', u: 144, unit: 'tsp', n: 1, d: 1, own: true },
  { id: 'tbsp12', u: 216, unit: 'tbsp', n: 1, d: 2, own: false },
  { id: 'tbsp1', u: 432, unit: 'tbsp', n: 1, d: 1, own: true },
  { id: 'cup18', u: 864, unit: 'cup', n: 1, d: 8, own: false },
  { id: 'cup14', u: 1728, unit: 'cup', n: 1, d: 4, own: true },
  { id: 'cup13', u: 2304, unit: 'cup', n: 1, d: 3, own: true },
  { id: 'cup12', u: 3456, unit: 'cup', n: 1, d: 2, own: true },
  { id: 'cup23', u: 4608, unit: 'cup', n: 2, d: 3, own: false },
  { id: 'cup34', u: 5184, unit: 'cup', n: 3, d: 4, own: false },
  { id: 'cup1', u: 6912, unit: 'cup', n: 1, d: 1, own: true },
]);

// ---- words --------------------------------------------------------------------------------------------------------------
export const GLYPH = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞', '1/6': '⅙', '5/6': '⅚' };
export const ORD = { 2: 'half', 3: 'third', 4: 'quarter', 6: 'sixth', 8: 'eighth', 9: 'ninth', 12: 'twelfth', 16: 'sixteenth', 24: 'twenty-fourth', 36: 'thirty-sixth', 48: 'forty-eighth' };
export const NUMW = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
export const NAMES = {
  tsp: ['teaspoon', 'teaspoons'], tbsp: ['tablespoon', 'tablespoons'], floz: ['fluid ounce', 'fluid ounces'],
  cup: ['cup', 'cups'], pint: ['pint', 'pints'], quart: ['quart', 'quarts'], gallon: ['gallon', 'gallons'],
};

/** `n/d` in lowest terms, as { w, n, d }: a whole part and a proper fraction. PURE. */
export function mixed(n, d) {
  const g = gcd(n, d); n /= g; d /= g;
  return { w: Math.floor(n / d), n: n % d, d };
}
/** A number, written: "1½", "⅔", "1 3/16", "2". PURE. */
export function writeNum(n, d) {
  const m = mixed(n, d);
  const g = GLYPH[`${m.n}/${m.d}`];
  const f = m.n ? (g || `${m.n}/${m.d}`) : '';
  return m.w ? `${m.w}${f ? (g ? f : ` ${f}`) : ''}` : f || '0';
}
/** A number of a unit, written: "1½ cups", "⅔ teaspoon", "1/24 teaspoon", "2 tablespoons". PURE. */
export function writeQty(n, d, unit) {
  const m = mixed(n, d);
  const plural = m.w > 1 || (m.w === 1 && m.n > 0);
  return `${writeNum(n, d)} ${NAMES[unit][plural ? 1 : 0]}`;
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
export const measureText = (m) => writeQty(m.n, m.d, m.unit);
export const measureSaid = (m) => sayQty(m.n, m.d, m.unit);
const TIMES = ['', 'once', 'twice'];
/** One measure used `k` times: "2 tablespoons", "¼ cup", "⅓ cup twice". { text, spoken }. PURE. */
export function scoopWords(m, k) {
  if (k === 1) return { text: measureText(m), spoken: measureSaid(m) };
  if (m.n === 1 && m.d === 1) return { text: writeQty(k, 1, m.unit), spoken: sayQty(k, 1, m.unit) };
  const times = TIMES[k] || `${k} times`;
  return { text: `${measureText(m)} ${times}`, spoken: `${measureSaid(m)}, ${times}` };
}
export const joinAnd = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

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

// ---- which measures somebody has -----------------------------------------------------------------------------------------
export const ownKey = (id) => `own_${id}`;
/** The measures a panel's settings say the person has; a value that is not a yes or no is the default. PURE. */
export const ownedMeasures = (s) => MEASURES.filter((m) => (typeof s?.[ownKey(m.id)] === 'boolean' ? s[ownKey(m.id)] : m.own));
/** The settings rows for them, the same on every panel that measures. */
export const ownFields = () => MEASURES.map((m) => ({ key: ownKey(m.id), label: `I have a ${measureText(m)} measure`, default: m.own, level: 'essential',
  onLabel: 'Yes', offLabel: 'No',
  ...(m.id === 'tsp18' ? { note: 'The answers use only the measures you have. A measuring jug with lines on it measures any of these.' } : {}) }));

// ---- milliliters ---------------------------------------------------------------------------------------------------------
/** UNITs in milliliters, rounded: to the nearest tenth under 10 mL, to the nearest whole mL from 10 up. Half rounds up.
 * { ml (a Number), text ('about 237 mL'), spoken }. Integer arithmetic (BigInt), from 1 fl oz = 29.5735295625 mL. PURE. */
export function toMl(u) {
  const num = BigInt(u) * ML_PER_FLOZ_E10;                 // mL x 864 x 10^10
  const den = 864n * 10n ** 10n;
  const round = (n, d) => Number((2n * n + d) / (2n * d));
  const tenths = round(num * 10n, den);
  const ml = tenths < 100 ? tenths / 10 : round(num, den);
  const s = ml < 10 ? ml.toFixed(1) : String(ml);
  return { ml, text: `about ${s} mL`, spoken: `about ${s} milliliters` };
}
