// say_aloud.js - HOW A LESSON'S LINE IS SAID, when that is not how it is written (2026-12-27).
//
// Measured on the voice the lessons use (Piper, en_US-libritts-high): "x² " is said "x two", "-2" loses its minus before
// some words, "x > 3" is said "x three", "10^-3" is said "ten three", "1/2" is said "one slash two", "$30" is said "dollar
// thirty", a letter apostrophe (Baháʼís) is spelled out, and 1543 is said "one thousand five hundred forty three".
// `toSay(text)` returns the words to hand to the voice instead. THE WORDS ON THE PAGE ARE NOT TOUCHED: the page, the
// captions and the key a recording is looked up by all keep the written line.
//
// WHO USES IT: only lines marked `data.readAs: 'lesson'` (modules/lesson_player.js), through `spokenFor(item)` in
// output_channels.js and local_voice.js; and tools/make_lesson_clips.py, which gets each line's `say` from
// dev/lesson_lines.html. FOR every spoken message: one rule for all. AGAINST (chosen): these rules read "-", "/" and "<" as
// math, which is right in a lesson and may be wrong in somebody's own message ("on 12/25", "I <3 you").
//
// PURE, and a line with nothing to change comes back exactly as it was, so its recording is still good.

const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '−', 'ⁿ': 'n' };
const SUB = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', 'ₙ': 'n', '₋': ' minus ', '₊': ' plus ' };
const MONTH = 'January|February|March|April|May|June|July|August|September|October|November|December';
// Private marks used while working, all gone at the end: a parenthesis left alone, the end of
// a group already worded (a pause before what follows), and the end of a single number (no pause).
const OPEN = '\uE000', CLOSE = '\uE001', END = '\uE002', SHUT = '\uE003';

const isMath = (c) => /[\uE002\uE003]/.test(c) || !/[A-Za-z]{3,}/.test(c);
const hasOp = (c) => /[+×÷·]|(?!^)−/.test(c);
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

// The lower half of a fraction, where people say a word for it. Others are "a over b".
const PARTS = { 2: ['half', 'halves'], 3: ['third', 'thirds'], 4: ['fourth', 'fourths'], 5: ['fifth', 'fifths'], 6: ['sixth', 'sixths'],
  7: ['seventh', 'sevenths'], 8: ['eighth', 'eighths'], 9: ['ninth', 'ninths'], 10: ['tenth', 'tenths'], 12: ['twelfth', 'twelfths'],
  16: ['sixteenth', 'sixteenths'] };
function fraction(a, b) {
  const p = PARTS[Number(b)];
  // Not in lowest terms (8/4, 60/3) is a division being shown, so "8 over 4".
  return p && Number(a) > 0 && Number(a) < 20 && gcd(Number(a), Number(b)) === 1 ? `${a} ${p[a === '1' ? 0 : 1]}` : `${a} over ${b}`;
}

const EXPONENT = String.raw`\^(\([^()]*\)|[−+]?\d+(?:\.\d+)?|[−+]?[A-Za-z]+)`;
function power(e) {
  const x = e.replace(/^\(|\)$/g, '').trim();
  if (x === '2') return 'squared';
  if (x === '3') return 'cubed';
  return `to the power of ${x.replace(/^−\s*/, 'negative ')}`;
}

/** Parentheses the voice would pass over in silence: "4(2)" is not "4 2", and (x + 3)² is not x plus 3 squared. */
function groups(s) {
  const exp = new RegExp(`^${EXPONENT}`);
  for (let guard = 0; guard < 200; guard += 1) {
    const m = /\(([^()]*)\)/.exec(s);
    if (!m) break;
    const c = m[1], before = s.slice(0, m.index), after = s.slice(m.index + m[0].length);
    const e = exp.exec(after);
    if (before.endsWith('^')) { s = `${before.slice(0, -1)} ${power(c)}${END}${after}`; continue; }
    if (c.includes(',') || !c.trim() || !isMath(c)) { s = `${before}${OPEN}${c}${CLOSE}${after}`; continue; }
    // A letter in front: f(3) is "f of 3"; a(b + 4) and P(1 + r) multiply.
    const [, count, letter] = /(?:^|[^A-Za-z\d])(\d*)([A-Za-z])$/.exec(before) || [];
    const of = !!letter && !count && (/[fgh]/.test(letter) || !hasOp(c)) && !e;
    const times = !of && (/[\d²³]$/.test(before) || /[\uE002\uE003]$/.test(before) || (!!letter && (hasOp(c) || !!count)));
    const beside = /^\s*[−×÷·/]/.test(after) || /[−×÷·/√∛]\s*$/.test(before);
    const product = /^\((?![^()]*,)/.test(after);
    if (!of && !times && !e && !product && !(hasOp(c) && beside)) { s = `${before}${OPEN}${c}${CLOSE}${after}`; continue; }
    const whole = hasOp(c) || !!e;
    const words = `${of ? ' of ' : ''}${whole && !of ? 'the quantity ' : ''}${c}${e ? `, ${power(e[1])}` : ''}${whole ? END : SHUT}`;
    s = `${before}${times ? ' times ' : ''}${words}${e ? after.slice(e[0].length) : after}`;
  }
  return s;
}

function math(s) {
  // One way to write each thing first: raised numbers as ^, the plain hyphen as a minus where it is one.
  s = s.replace(/([⁰¹²³⁴-⁹]+)⁄([₀-₉]+)/g, (_, a, b) => `${[...a].map((c) => SUP[c]).join('')}/${[...b].map((c) => SUB[c]).join('')}`);
  s = s.replace(/([⁰¹²³⁴-⁹]+)·([⁰¹²³⁴-⁹]+)/g, (_, a, b) => `^(${[...a].map((c) => SUP[c]).join('')} × ${[...b].map((c) => SUP[c]).join('')})`);
  s = s.replace(/[⁰¹²³⁴-⁹⁺⁻ⁿ]+/g, (r) => { const x = [...r].map((c) => SUP[c]).join(''); return /^−?\w+$/.test(x) ? `^${x}` : `^(${x})`; });
  s = s.replace(/(^|[\s(,=^|{'"“])-(?=[\d.(√]|[a-z](?![a-z]))/g, '$1−');
  s = s.replace(/([\d)]|(?:^|[^A-Za-z])\d*[a-z]) - (?=[\d(√−]|[a-z](?![A-Za-z]))/g, '$1 − ');
  // Three numbers in a row name a triangle (5-12-13); two going down, both small, are a subtraction (9-4); the rest are a range.
  s = s.replace(/(?<![\w-])(\d+)-(\d+)-(\d+)(?![\w-])/g, '$1 $2 $3');
  s = s.replace(/(?<![\w.:-])(\d{1,2})-(\d{1,2})(?![\w-]|\.\d)(?!\s*(?:BCE|BC|CE|AD)\b)/g, (all, a, b) => (Number(a) > Number(b) ? `${a} − ${b}` : `${a} to ${b}`));
  s = s.replace(/(?<=\d)[-–](?=\d)/g, ' to ').replace(/(?<=BCE?) [-–] (?=\d)/g, ' to ');
  s = s.replace(new RegExp(`\\b(${MONTH})[-–](?=(?:${MONTH})\\b)`, 'g'), '$1 to ');
  s = s.replace(/(?<=[A-Za-z]{2})–(?=[A-Za-z]{2})/g, '-');

  // Money: "dollar thirty" is $30.
  s = s.replace(/([$£])(\d+(?:,\d{3})*)(?:\.(\d\d))?(?![\d]|\.\d)( (?:thousand|million|billion|trillion)\b)?/g, (all, sign, whole, cents, big, at) => {
    const unit = sign === '$' ? 'dollar' : 'pound', small = sign === '$' ? 'cent' : 'penny';
    // "a $5 fee", "the $30 gap": a 5 dollar fee.
    const each = !cents && (/\b(?:an?|one) $/i.test(s.slice(0, at)) || /^ (?:fee|entry|gap|head start|sign-up|coupon|item|price|car|bill|note|loan|prize|deposit)\b/.test(s.slice(at + all.length)));
    const n = Number(whole.replace(/,/g, ''));
    const many = `${unit}${n === 1 && !big || each ? '' : 's'}`;
    if (!cents || Number(cents) === 0) return `${whole}${big || ''} ${many}`;
    const c = `${Number(cents)} ${sign === '$' ? small + (Number(cents) === 1 ? '' : 's') : 'pence'}`;
    return n === 0 ? c : `${whole} ${many} and ${c}`;
  });

  // Units with a power, only after a number and a space: 6 cm³ is a size, 6m² is algebra.
  const UNIT = { mm: 'millimeters', cm: 'centimeters', km: 'kilometers', m: 'meters', ft: 'feet', in: 'inches' };
  s = s.replace(/(?<=[\dπ] )m\/s\^2/g, 'meters per second squared').replace(/(?<=[\dπ] )m\/s\b/g, 'meters per second');
  s = s.replace(/(?<=[\dπ] )(mm|cm|km|m|ft|in)\^([23])(?!\d)/g, (_, u, p) => `${p === '2' ? 'square' : 'cubic'} ${UNIT[u]}`);
  s = s.replace(/\b(mm|cm|km)\^([23])(?!\d)/g, (_, u, p) => `${p === '2' ? 'square' : 'cubic'} ${UNIT[u]}`);
  // The voice spells short units ("8 cm" is "eight C M"). Only after an amount: 'mm' in quotes is a sound, and 4m and 5h are algebra.
  const SHORT = { mm: 'millimeter', cm: 'centimeter', km: 'kilometer', kg: 'kilogram', mL: 'milliliter', ml: 'milliliter', kcal: 'kilocalorie' };
  s = s.replace(/(\d|\b(?:in|square|cubic|million|billion)) ?(mm|cm|km|kg|mL|ml|kcal|mph)\b(?!['’^/])/g, (_, n, u, at, all) => {
    const one = n === '1' && !/[\d.,]/.test(all[at - 1] || '');
    return `${n} ${u === 'mph' ? (one ? 'mile per hour' : 'miles per hour') : SHORT[u] + (one ? '' : 's')}`;
  });

  // Letters that stand for numbers, run together: 2πrh, ax², (ab)³.
  s = s.replace(/π([a-z]{1,3})(?![a-z])/g, (_, l) => `π ${[...l].join(' ')}`).replace(/(\d)\/(\d+)π/g, '$1/$2 π');
  s = s.replace(/(?<![A-Za-z'’-])a([bx])(?![A-Za-z'’])/g, 'A $1');
  s = s.replace(/(?<![A-Za-z'’])a(?=[\^₀-₉ₙ])/g, 'A');                     // "a squared" with the letter's own name

  // Comparing. Between two values it needs its "is"; a sign being talked about is just named.
  const SIGN = { '<': 'less than', '>': 'greater than', '≤': 'less than or equal to', '≥': 'greater than or equal to' };
  // Two signs around one value: "1 is less than or equal to x, which is less than 4".
  s = s.replace(/([<>≤≥])( ?[^<>≤≥,.'"?A-Za-z]*[A-Za-z]?[^<>≤≥,.'"?A-Za-z]*?) ?([<>≤≥])(?= ?[\d−√a-z(])/g, (_, a, mid, b) => `${a}${mid}, which is ${SIGN[b]}`);
  s = s.replace(/(\S*) ?([<>≤≥])(?= ?(\S*))/g, (all, a, sign, b) => {
    const value = (t) => !!t && !/[A-Za-z]{2,}/.test(t) && /[\w)|]/.test(t);
    return `${a}${a ? ' ' : ''}${value(a) && value(b) ? 'is ' : ''}${SIGN[sign]}`;
  });
  s = s.replace(/(\d?)\|([^|]{1,24})\|/g, (_, n, c) => `${n}${n ? ' times ' : ''}the absolute value of ${c}${END}`);

  s = groups(s);

  // Fractions, then every power left.
  const event = /\b9\/11\b/.test(s) && /attack|death|war/i.test(s);
  if (event) s = s.replace(/\b9\/11\b/g, '9 11');
  s = s.replace(/(\d) ?([½⅓⅔¼¾])/g, '$1 and $2').replace(/½(?=[a-z])/g, '1 half ').replace(/¼(?=[a-z])/g, '1 fourth ').replace(/([⅓⅔¾])(?=[a-zπ])/g, '$1 ');
  s = s.replace(/(?<![\d.] )(?<![\d.,/])(\d+) (\d+)\/(\d+)(?![\d^/])/g, (all, w, a, b) => (Number(a) < Number(b) ? `${w} and ${fraction(a, b)}` : all));
  s = s.replace(/(?<![\w./])(\d+)\/(\d+)(?![\d/^.]|\.\d)/g, (_, a, b) => `${fraction(a, b)} `)
    .replace(/(?<![\w./])(\d+)\/(\d+)(?=\.(?!\d))/g, (_, a, b) => fraction(a, b));
  s = s.replace(/ \/ /g, ' divided by ');
  s = s.replace(/(?<=\d|π|[\uE002\uE003]|(?<![A-Za-z])[a-z])\/(?=[\d−(√]|the quantity|[a-z](?![A-Za-z]))/g, ' over ');
  s = s.replace(new RegExp(`${EXPONENT}(?=(.?))`, 'g'), (_, e, next) => ` ${power(e)}${/[A-Za-z(√π]/.test(next) ? ' ' : ''}`);
  s = s.replace(/[₀-₉ₙ₋₊]+/g, (r, at) => `${/[a-zA]/.test(s[at - 1] || '') ? ' sub ' : ' '}${[...r].map((c) => SUB[c]).join('')} `);

  // Signs the voice passes over, or names by their shape.
  s = s.replace(/ ?· ?/g, ' times ').replace(/ ?≅ ?/g, ' is congruent to ').replace(/ ?→ ?/g, ' goes to ');
  s = s.replace(/_{2,}/g, 'blank').replace(/●(?: ?●)*/g, (r) => { const n = [...r].filter((c) => c === '●').length; return n === 1 ? 'one dot' : `${n} dots`; });
  s = s.replace(/\uE002(?=\s*[+−×÷=]|\s+(?:times|over|divided)\b)/g, ',').replace(/\uE002(?=[A-Za-z√π\d])/g, ' ').replace(/\uE003(?=[A-Za-z√π\d])/g, ' ').replace(/[\uE002\uE003]/g, '');
  return s.replace(/\uE000/g, '(').replace(/\uE001/g, ')');
}

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen',
  'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const two = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`);
/** 1543 -> "fifteen forty-three". 1000 to 1009 and 2000 to 2009 stay as they are: the voice already says those as people do. */
export function yearWords(y, many = false) {
  const n = Number(y), hi = Math.floor(n / 100), lo = n % 100;
  if (n % 1000 < 10) return many ? `${n === 1000 || n === 2000 ? `${ONES[n / 1000]} thousands` : `${n}s`}` : String(y);
  if (lo === 0) return `${two(hi)} hundred${many ? 's' : ''}`;
  const last = lo < 10 ? `oh ${ONES[lo]}` : two(lo);
  return `${two(hi)} ${many ? (last.endsWith('y') ? `${last.slice(0, -1)}ies` : `${last}s`) : last}`;
}

// A four-digit number with no comma, 1000 to 2099. The lessons write amounts with a comma (1,543), but not every amount.
const YEAR = /(?<![\w,.$£√−+×÷^·=/])(?<!(?<!\b(?:mid|late|early|\d{4}s))-)(1\d{3}|20\d\d)(?![\d%°^(/]|[.,]\d)/g;
const NOT_YEAR_AFTER = /^(?: |-)(?:people|persons|men|women|children|soldiers|students|adults|players|members|miles?|kilometers|km|meters?|feet|foot|inches|years?|days?|hours?|minutes|seconds|weeks|months|degrees|dollars|pounds|tons|tonnes|kilograms|grams|calories|words|pages|books|copies|ships|times|percent|or more|or so|more|and a half|people's|BP|[+−×÷=]|to 1\b)/i;
const YEAR_AFTER = /^(?:'s\b|’s\b)?(?:,? (?:BCE?|CE|AD)\b|s\b| (?:is|was) (?:when|the year|a year)\b)/;
const YEAR_BEFORE = new RegExp(`(?:\\b(?:in|by|since|until|till|before|after|circa|year|years|early|late|mid|spring|summer|autumn|fall|winter|AD|born|died|dated|between|during|${MONTH})|\\bc\\.|\\b(?:${MONTH}) \\d{1,2},|At the same time,(?: About| Around| Early| Late)?|\\b(?:mid|late|early|\\d{4}s)-)\\s?$`, 'i');
const YEAR_MAYBE = /(?:\b(?:the|about|around|from|to|of|and|or|roughly|then|than|as|on|for|with|over|lists|says|minus|called|is|are|was|were|use|uses|gives|give|plus)|[(,;:.?]|’s|'s|^)\s?$/i;
function years(s) {
  // Clear ones first: a word for a time in front, or BCE, "s" (the 1850s), or "is when" after it.
  const found = [], sums = /[=×÷√^²³]/.test(s);
  for (const m of s.matchAll(YEAR)) {
    const before = s.slice(0, m.index), after = s.slice(m.index + 4);
    const bad = NOT_YEAR_AFTER.test(after) || /\d in $/.test(before) || /[=+×÷]\s*$/.test(before);
    const clear = !bad && (YEAR_AFTER.test(after) || YEAR_BEFORE.test(before));
    // Without a time word: a span ("from 1405 to 1433"), a thing named by its year ("the 1918 flu", "a 2016 team"), or
    // "of 1839". Not a round hundred, which is as likely an amount, and not in a line that is doing sums.
    const span = /^ to (1\d{3}|20\d\d)(?![\d,.]\d)/.exec(after), back = /(1\d{3}|20\d\d) to $/.exec(before);
    const spans = (span && (Number(span[1]) > Number(m[1]) || /^ to \d{4} BCE?\b/.test(after))) || (back && Number(back[1]) < Number(m[1]));
    const named = Number(m[1]) % 100 !== 0 && ((/(?:\b(?:an?|the|that|this|one|first)|['’]s) $/i.test(before) && /^['’]?s? [A-Za-z]/.test(after)) || /\b(?:of|from) $/i.test(before)
      || (/\b(?:about|around) $/i.test(before) && /^[.,;:)?]/.test(after)));
    found.push({ at: m.index, y: m[1], clear: clear || (!bad && !sums && (spans || named)), maybe: !bad && YEAR_MAYBE.test(before) });
  }
  // The rest only beside a clear one ("in 1469 to 1708"), or as a date in brackets, and not in a line that is doing sums.
  const some = found.some((f) => f.clear);
  let out = '', from = 0;
  for (const f of found) {
    const alone = /\($/.test(s.slice(0, f.at)) && /^[)–-]|^ to \d/.test(s.slice(f.at + 4));
    if (!(f.clear || (!sums && f.maybe && (some || alone)))) continue;
    const many = /^s\b/.test(s.slice(f.at + 4));
    out += s.slice(from, f.at) + yearWords(f.y, many);
    from = f.at + 4 + (many ? 1 : 0);
  }
  return out + s.slice(from);
}

// ROMAN NUMERALS: "Henry VIII" is said "Henry roman eight". A person's is "the eighth"; a war's, a part's, or a place's in a list
// of classes is "two". A single I or V is a word or a letter far more often, so it counts only after a ruler's name used here.
const NTH = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth',
  'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth', 'twenty-first', 'twenty-second',
  'twenty-third'];
const COUNTED = /^(?:War|Quadrant|Article|Title|Apple|Book|Part|Type|Act|Volume|Chapter|Phase|Vatican|Egypt|China|Americas|Mesopotamia|Valley|Verde)$/;
const RULER = /^(?:Abbas|Alexios|Amenemhat|Amenhotep|Ardashir|Chandragupta|Charles|Darius|Edward|Elizabeth|Francis|Frederick|George|Henry|James|John|Justinian|Leopold|Louis|Mary|Michael|Napoleon|Nicholas|Peter|Philip|Ptolemy|Rajaraja|Rajendra|Ramesses|Richard|Selassie|Shapur|Suleiman|William)$/;
const roman = (r) => [...r].map((c) => ({ I: 1, V: 5, X: 10 })[c]).reduce((sum, v, i, all) => sum + (v < (all[i + 1] || 0) ? -v : v), 0);
const numerals = (s) => s.replace(/([A-Z][\p{L}'’-]*) (X{0,2}(?:IX|IV|V?I{0,3}))(?![\p{L}\d-])/gu, (all, name, r) => {
  if (!r || !NTH[roman(r)]) return all;
  if (COUNTED.test(name)) return `${name} ${roman(r)}`;
  return r.length > 1 || (r !== 'X' && RULER.test(name)) ? `${name} the ${NTH[roman(r)]}` : all;
});

/** The words to hand to the voice for a lesson's written line. */
export function toSay(text) {
  const t = String(text ?? '');
  let s = t.replace(/Hawaiʻi/g, 'Hawaii').replace(/[ʼʻʾʿ]/g, "'").replace(/ḥ/g, 'h').replace(/Ḥ/g, 'H').replace(/ṭ/g, 't').replace(/\bnth\b/g, 'enth');
  s = numerals(s);
  // "c. 1500" was said "see fifteen hundred". Three or four digits only: a sentence of algebra can end in c, with a number after it.
  s = s.replace(/\bc\. ?(?=\d{3,4}(?!\d))/g, 'circa ');   // years() knows circa as a sign of a year
  s = math(years(s.replace(/(?<=\d{3})[–-](?=\d{2,4}(?!\d))/g, (d, at, all) => (/\d{4}$/.test(all.slice(0, at)) || /circa \d{3}$/.test(all.slice(0, at)) ? ' to ' : d))))
    .replace(/\bcirca\b/g, 'about');
  return s === t ? t : s.replace(/ {2,}/g, ' ').replace(/ (?=[,.;:?!)])/g, '').trim();
}

/** What the voice is given for a message: the written words, unless it is a lesson's line (`data.readAs: 'lesson'`). */
export const spokenFor = (item, text = item?.text) => (item?.data?.readAs === 'lesson' ? toSay(text) : text);
