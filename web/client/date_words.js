// date_words.js - HOW A DATE IS WRITTEN FOR SOMEBODY TO READ: MONTH, DAY, YEAR ("March 15, 1820"). Row 2.857.
//
// Mike, 2026-12-27: "We're using American English and everything ... Month, day, year sounds more natural to me. When I'm actually
// storing it for files and things like that, I go year, month, day ... But I just mean for writing it on the site."
//
// So: anything SHOWN or SAID goes through here; anything STORED, sorted or used in a file's name stays 2026-12-27.
//   dateLocale()            what to hand toLocaleDateString / Intl.DateTimeFormat in place of `undefined`
//   dayMonth(15, 'March', 1820)   a date somebody has the parts of
//   isoWords('1820-03-15')  a stored date ("1820" and "1820-03" too)
//   datesInText(words)      a sentence somebody wrote day first ("on 9 November 1989 that ...")
//
// WHY THE ORDER IS SET HERE and not left to the browser: these places used to ask the browser, and it answers in the order of ITS
// language, so a phone set to British English wrote "15 March" inside American sentences. AGAINST: most countries do write the day
// first, and their readers now see ours. A choice for them can be added by handing `order` a setting: DAY_FIRST is
// already understood everywhere below. A browser in another language than English keeps its own words and order.
export const MONTH_FIRST = 'month';
export const DAY_FIRST = 'day';
export const ORDER = MONTH_FIRST;

export const MONTH_NAMES = Object.freeze(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']);

/** The locale for a date's words: `lang`, or the browser's. English of any country becomes the one with our order. */
export function dateLocale(lang, { order = ORDER } = {}) {
  const l = String(lang || (typeof navigator !== 'undefined' && navigator.language) || 'en');
  if (/^en\b/i.test(l)) return order === DAY_FIRST ? 'en-GB' : 'en-US';
  return lang || undefined;
}

/** "March 15, 1820", "March 15", or "15 March 1820" day first. `month` is its name, long or short; `day` may be a list. PURE. */
export function dayMonth(day, month, year = '', { order = ORDER } = {}) {
  if (order === DAY_FIRST) return `${day} ${month}${year ? ` ${year}` : ''}`;
  return `${month} ${day}${year ? `, ${year}` : ''}`;
}

/** A stored date in words: "2024", "March 2024", "March 9, 2024". A time after it is dropped; anything else comes back as it was. PURE. */
export function isoWords(v, opts) {
  const s = String(v ?? '');
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?(?![\d-])/.exec(s);
  if (!m || (m[2] && !MONTH_NAMES[Number(m[2]) - 1])) return s;
  if (!m[2]) return s;
  const month = MONTH_NAMES[Number(m[2]) - 1];
  return m[3] ? dayMonth(Number(m[3]), month, m[1], opts) : `${month} ${m[1]}`;
}

// One day or a list of them ("23, 26, and 27"), a month's whole name, and a year. "the 20th of May" is left alone: it is
// already good American English, and in the packs it is part of a name (the 20th of May Stadium).
const NAMES = MONTH_NAMES.join('|');
const WRITTEN = new RegExp(`\\b((?:\\d{1,2}, )*\\d{1,2},? (?:and|or|to) )?(\\d{1,2}) (${NAMES})\\b(?: (\\d{4}\\b(?: (?:BCE|BC|CE|AD)\\b)?|\\d{1,3} (?:BCE|BC|CE|AD)\\b|\\d{3}(?=[.,;:)]|$)))?`, 'g');
// "The Burning of the Houses of Lords and Commons, 16 October 1834" is a painting's TITLE: a date straight after a capitalized word
// and a comma is taken for part of one and left. It also leaves "in Berlin, 4 August", which is only the old order, not a mistake.
const TITLE = /\b(?!(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day,)[A-Z][\w’'-]*, $/;
const QUOTED = /(“[^”]*”|"[^"]*")/;
/**
 * Day-first dates in a written sentence, turned round: "on 9 November 1989 that" -> "on November 9, 1989, that" (American English
 * closes the year with a comma when the sentence goes on). WHAT IS INSIDE QUOTATION MARKS, AND A DATE IN A TITLE, STAY AS THEY WERE WRITTEN. Used where the
 * sentence is DRAWN or SAID, never on what is stored: a question's words are also its name (contests.js contestKey, its rating),
 * so rewriting the packs would have lost what is kept about those questions. PURE.
 */
export function datesInText(text, { order = ORDER } = {}) {
  const s = String(text ?? '');
  if (order === DAY_FIRST) return s;
  return s.split(QUOTED).map((part, i) => (i % 2 ? part : turn(part))).join('');
}
function turn(s) {
  return s.replace(WRITTEN, (all, lead = '', day, month, year, at) => {
    const plain = lead && /[\d.,:/]/.test(s[at - 1] || '') ? lead : '';   // "1,200 and 4 May": the 200 is no day
    if (!lead && /[.,:/-]/.test(s[at - 1] || '')) return all;               // "3.5 May"
    if (year && TITLE.test(s.slice(Math.max(0, at - 40), at))) return all;
    if (Number(day) < 1 || Number(day) > 31) return all;
    const after = s.slice(at + all.length);
    return plain + dayMonth(plain ? day : lead + day, month, year, { order: MONTH_FIRST }) + (year && /^ [\w“]/.test(after) ? ',' : '');
  });
}
