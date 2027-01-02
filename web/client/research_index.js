// research_index.js — FACTS, QUOTES AND WORDS, RESEARCHED ONCE AND READ BY EVERY MODULE (row 2.223, notes FE 5 and FH).
//
// Mike, 2026-11-06: *"whenever anything is researched, it can be saved in the proper format for everything."* Chat writes the
// packs (`nimrod.research.v1`, one file per pack, docs/from_chat/research/), a second pass checks every fact and quote against
// a source, and each item's `status` says how that went. This file is the ONE place a module asks: it reads packs into one index
// in memory and answers `find(...)`. A module never reads a pack itself, so the rules below (what may be shown) live once.
//
// WHAT MAY BE SHOWN, ARGUED:
//   * `flagged` and `disputed` NEVER: the check found a problem, and a wrong fact on a screen is read aloud as true.
//   * Facts and quotes: only `verified`, by default ("Only checked ones" on). Turning it off shows `unverified` too, never flagged.
//   * Words: no source to check a plain definition against (chat checks facts and quotes only, FH 2), so a word is shown unless
//     flagged. Requiring `verified` for words would hide all of them for good.
// SAME QUESTION, SAME ANSWER: `find` is pure. With a `seed` the order is a seeded shuffle (rng.js mulberry32), so two screens with
// the same seed agree and a screen can walk a list without repeating; `exclude` (ids already shown) is how a "seen" log, as
// trivia keeps one, leaves them out.

// THE COLUMNS EVERY ITEM MAY CARRY (2026-11-24, note GN; Mike: "Add those"). All optional, so every pack written before stays a
// v1 pack and reads as it did. ARGUED v1 + optional fields, not a v2: a v2 means every reader handles two shapes and every
// existing pack is rewritten for no change in what it says; a column a reader does not use is simply not read. The contract is
// web/tools/research_pack.schema.json, and web/tools/research_check.py checks a pack against it before it is committed.
//   level       1-6 for EVERY kind (words had it already). A fact or quote without one takes it from `difficulty`
//               (LEVEL_FROM_DIFFICULTY) until chat backfills it.
//   content     what a screen may hold back: word_filter.js's kinds (slur, swear, sexual, adult), read with the screen's
//               "Words the games may use" row, so one setting covers words, facts and quotes.
//   related     ids of other items (a fact's words, a word's lesson): the notes view's links.
//   true_as_of  "YYYY", "YYYY-MM" or "YYYY-MM-DD", for a fact that can change (a population, the tallest building): the card
//               says "As of 2024" rather than state an old number as today's.
//   symbol      an AAC symbol id, when the pack has one.
//   language    on the pack, or an item's own; "en" when neither says.
//   from        the lesson it came from (cleanFrom, below).
//   when        (2026-11-28, notes GZ and HC 2; Mike: every fact and quote "should have dates. Even the origins of words.")
//               When the thing itself happened, as a point or a span: { from, to, precision, about, note }. `from`/`to` are
//               partial dates ("1543", "1543-05", "1543-05-24"; a minus for before year one, "-0753" is 753 BC);
//               `precision` is day | month | year | decade | century | millennium; `about` is "circa". (cleanWhen, below.)
//   place       (2026-12-26, row 2.714) Where it happened, for a map: { name, lat, lon, note, known, source }. (cleanPlace, below.)
//   known, source   on a `when` or a `place`: HOW it is known (KNOWN_BY) and the page that says so. Mike: "tag the dates however, as
//               far as being like figured out archaeologically or just that's when the best guess is".
//   areas, tradition, later   (2026-12-26, row 2.714) the parts of history it belongs to, whose it is (a Bible verse says neither), and
//               later moments that took it up again: [{ when, text, source, status }].
//   timelines   ids of the sub-timelines the item belongs to ("renaissance"): a filter for the history timeline.
//   panels      (2026-12-31) the panels it suits, when it does not suit them all: ["trivia"] is a question and not a card. Mike: "maybe
//               there should just be marks as to whether it's appropriate for did you know or whatever thing". Without it, every panel.
import { MONTH_NAMES, dayMonth, datesInText } from './date_words.js';
import { mulberry32, shuffle } from './rng.js';
import { KINDS as CONTENT_KINDS, contentHeld } from './word_filter.js';

export const RESEARCH_SCHEMA = 'nimrod.research.v1';
// Until chat writes a `level` on facts and quotes: their `difficulty`, as a level. Argued: very easy and easy are levels 1 and
// 2 as for words; "medium" is 3, the middle of the scale; "hard" is 5, not 6, because the packs' hardest facts are hard for
// general knowledge, not specialist (6 is the words' "rare words").
export const LEVEL_FROM_DIFFICULTY = Object.freeze({ 'very easy': 1, easy: 2, medium: 3, hard: 5 });
export const DEFAULT_LANGUAGE = 'en';
const LANGUAGE_RE = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/;
const AS_OF_RE = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;
export const RESEARCH_KINDS = Object.freeze(['fact', 'quote', 'word']);
// KINDS THAT ARE ONLY SHOWN WHERE THEY ARE ASKED FOR BY NAME (row 2.714, 2.715; 2026-12-22). `RESEARCH_KINDS` is what "all of
// them" means to a panel, so a verse never turns up on a screen that did not choose verses, and a book is not a card at all:
//   verse   a Bible verse: `text`, `reference` ("John 3:16"), `translation` (named, because the words differ between them).
//   book    a book somebody may read with a club: `title`, `author`, `topics` [{ topic, about }], and `text`, what it is about
//           in one or two sentences of our own. From published summaries and reviews, never the book's own words.
//   proverb a folk saying (row 2.907, 2026-12-30): `people`, whose it is; `note`, who wrote it down; `original`, the same in its own
//           language; `plain`, a dialect's words in plain ones; `means`, what it means, and `meansSource`, who says so when its book does not. Its `when` is when it was WRITTEN DOWN, so it is on no timeline of what happened.
// All only once a second pass has VERIFIED them, whatever "Only checked ones" says: scripture that is nearly right is worse
// than none, and a topic a book does not have would be read out to a club.
export const NAMED_KINDS = Object.freeze(['verse', 'book', 'proverb']);
export const BOOK_TOPICS_MAX = 12;      // a short list, as asked for; more than a dozen is a page to read, not a list
/** The kinds the second pass checks against a source: "Only checked ones" applies to these. */
export const CHECKED_KINDS = Object.freeze(['fact', 'quote']);
export const NEVER_SHOWN = Object.freeze(['flagged', 'disputed']);
// Caps, argued: the longest fact in the first packs is under 300 characters and the longest quote under 400; 1000 leaves room
// and stops a broken file from putting a page of text on a card. 2000 items a pack: the largest has 50.
export const TEXT_MAX = 1000;
export const PACK_ITEMS_MAX = 2000;

const str = (v, max = TEXT_MAX) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const strList = (v, max = 40) => (Array.isArray(v) ? v.map((x) => str(x, 80).toLowerCase()).filter(Boolean).slice(0, max) : []);

/** Words kept by language, `{ en: "...", es: "..." }`, or one string, which is English. As `{ en }` with only words in it, or null. PURE. */
export function byLanguage(v, max = 300) {
  const all = typeof v === 'string' ? { en: v } : v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const out = Object.fromEntries(Object.entries(all).filter(([k]) => /^[a-z]{2,3}(-[a-z0-9]+)*$/i.test(k)).map(([k, w]) => [k.toLowerCase(), str(w, max)]).filter(([, w]) => w));
  return Object.keys(out).length ? out : null;
}
// The language the site is read in. English until it can be chosen (the plan for other languages, 2026-12-31); this is the one place to change for it.
export const readIn = () => 'en';
/** Those words in `lang`, or the language without its country, or English. PURE. */
export const inLanguage = (v, lang = readIn()) => (typeof v === 'string' ? v : v ? v[lang] || v[String(lang).split('-')[0]] || v.en || '' : '');

function cleanSources(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const s of v.slice(0, 10)) {
    const url = str(s && s.url, 500);
    if (!/^https?:\/\//i.test(url)) continue;               // a link that is not a web address is not a source
    // `licence` (2026-11-08): a CC BY source must be credited with its licence (note FV: Open English WordNet).
    out.push({ url, title: str(s.title, 300), publisher: str(s.publisher, 200), ...(s.licence ? { licence: str(s.licence, 60) } : {}) });
  }
  return out;
}

/** A level 1-6, or null. PURE. */
export function levelOf(v) {
  const n = Number(v);
  return v !== null && v !== '' && Number.isInteger(n) && n >= 1 && n <= 6 ? n : null;
}
/** A language tag in lower case, or ''. PURE. */
export function languageOf(v) {
  const s = str(v, 35).toLowerCase();
  return LANGUAGE_RE.test(s) ? s : '';
}

/** One item as the index keeps it, or null with the reason. `language`: the pack's. PURE. */
export function cleanItem(raw, { language = DEFAULT_LANGUAGE } = {}) {
  if (!raw || typeof raw !== 'object') return { item: null, problem: 'not an object' };
  const kind = str(raw.kind, 20);
  if (!RESEARCH_KINDS.includes(kind) && !NAMED_KINDS.includes(kind)) return { item: null, problem: `kind "${kind}" is not one of ${[...RESEARCH_KINDS, ...NAMED_KINDS].join(', ')}` };
  const id = str(raw.id, 120);
  if (!id) return { item: null, problem: 'no id' };
  const text = str(raw.text);
  if (!text) return { item: null, problem: `${id}: no text` };
  const status = ['unverified', 'verified', 'flagged', 'disputed'].includes(raw.status) ? raw.status : 'unverified';
  const item = {
    id, kind, text, status,
    tags: strList(raw.tags), difficulty: str(raw.difficulty, 20), sources: cleanSources(raw.sources),
    aiWritten: raw.ai_written !== false,
  };
  if (kind === 'fact') { item.topic = str(raw.topic, 80).toLowerCase(); item.note = str(raw.note); }
  if (kind === 'quote') {
    item.speaker = str(raw.speaker, 200);
    if (!item.speaker) return { item: null, problem: `${id}: a quote with nobody who said it` };
    item.work = str(raw.work, 300); item.year = str(raw.year, 20); item.context = str(raw.context);
  }
  if (kind === 'verse') {
    item.reference = str(raw.reference, 80); item.translation = str(raw.translation, 80);
    if (!item.reference || !item.translation) return { item: null, problem: `${id}: a verse with no ${item.reference ? 'translation' : 'reference'}` };
    if (raw.more === true) item.more = true;                // verse_more.js has more to say about it
    const note = str(raw.note, 300);
    if (note) item.note = note;                             // how its words came to be written down (a saying kept by mouth)
  }
  if (kind === 'proverb') {
    item.people = str(raw.people, 80);
    if (!item.people) return { item: null, problem: `${id}: a proverb with nobody whose it is` };
    for (const k of ['note', 'original']) { const v = str(raw[k], 300); if (v) item[k] = v; }
    for (const k of ['plain', 'means']) { const v = byLanguage(raw[k]); if (v) item[k] = v; }
    const from = cleanSources([raw.means_source])[0];
    if (from) item.meansSource = from;
  }
  if (kind === 'book') {
    item.title = str(raw.title, 200); item.author = str(raw.author, 200);
    if (!item.title) return { item: null, problem: `${id}: a book with no title` };
    item.topics = (Array.isArray(raw.topics) ? raw.topics : []).map((t) => (typeof t === 'string' ? { topic: str(t, 60), about: '' }
      : { topic: str(t?.topic, 60), about: str(t?.about, 300) })).filter((t) => t.topic).slice(0, BOOK_TOPICS_MAX);
  }
  if (kind === 'word') {
    item.word = str(raw.word, 80) || text;
    item.partOfSpeech = str(raw.part_of_speech, 40);
    // A word with no level stays without one: Word builder and Spelling leave such a word out, Did you know still shows it.
    item.level = levelOf(raw.level);
    item.definition = str(raw.definition); item.example = str(raw.example); item.aacCore = raw.aac_core === true;
  } else {
    const lv = levelOf(raw.level) ?? LEVEL_FROM_DIFFICULTY[item.difficulty] ?? null;
    if (lv != null) item.level = lv;
  }
  if (raw.check && typeof raw.check === 'object') item.problemFound = str(raw.check.problem);
  const from = cleanFrom(raw.from);
  if (from) item.from = from;
  // (note GN) The optional columns: each is on the item only when the pack gave it, so an old pack's items are unchanged.
  const content = strList(raw.content, 4).filter((k) => CONTENT_KINDS.includes(k));
  if (content.length) item.content = [...new Set(content)];
  const related = Array.isArray(raw.related) ? [...new Set(raw.related.map((x) => str(x, 120)).filter((x) => x && x !== id))].slice(0, 20) : [];
  if (related.length) item.related = related;
  const asOf = str(raw.true_as_of, 10);
  if (AS_OF_RE.test(asOf)) item.trueAsOf = asOf;
  const symbol = str(raw.symbol, 120);
  if (symbol) item.symbol = symbol;
  const when = cleanWhen(raw.when);
  if (when) item.when = when;
  const place = cleanPlace(raw.place);
  if (place) item.place = place;
  // (row 2.714) WHOSE IT IS AND WHAT PART OF HISTORY, for the history panels (history_hub.js), and when it was taken up again.
  const areas = strList(raw.areas, 5);
  if (areas.length) item.areas = areas;
  const tradition = str(raw.tradition, 60);
  if (tradition) item.tradition = tradition;
  const later = (Array.isArray(raw.later) ? raw.later : []).map(cleanLater).filter(Boolean).slice(0, 12);
  if (later.length) item.later = later;
  const timelines = strList(raw.timelines, 10);
  if (timelines.length) item.timelines = timelines;
  const panels = strList(raw.panels, 10);
  if (panels.length) item.panels = panels;
  const lang = languageOf(raw.language) || languageOf(language);
  if (lang && lang !== DEFAULT_LANGUAGE) item.language = lang;
  return { item, problem: '' };
}

// ---- WHEN (notes GZ, HC 2) -----------------------------------------------------------------------------------------------
export const WHEN_PRECISIONS = Object.freeze(['day', 'month', 'year', 'decade', 'century', 'millennium']);
// DEEP TIME (2026-11-28, the timeline of everything): a year alone may have up to eleven digits, as ISO 8601's expanded
// years allow, so "-13800000000" is the Big Bang and "-66000000" the end of the dinosaurs. Months and days stay on
// four-digit years: nobody knows the month of something 66 million years ago. Eleven digits, argued: the oldest thing
// any timeline places is the universe itself, 13.8 billion years, which is eleven; a twelfth digit would be a typo.
const PARTIAL_DATE_RE = /^(-?\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?|-?\d{5,11})$/;
const yearOf = (d) => Number(String(d).match(/^-?\d+/)[0]);
/** The year a partial date starts in, as a number (-43 for "-0043"). PURE. */
export const whenYear = (d) => yearOf(d);

/** A `when` as the index keeps it, or null when it is not one. `to` defaults to `from`; a span that runs backwards is
 *  turned round. PURE. */
export function cleanWhen(v) {
  if (!v || typeof v !== 'object') return null;
  // Read long and let the pattern refuse: cutting at the pattern's own length would turn a twelve-digit typo into a
  // valid eleven-digit year.
  const from = str(v.from, 40);
  if (!PARTIAL_DATE_RE.test(from)) return null;
  let to = str(v.to, 40);
  if (!PARTIAL_DATE_RE.test(to)) to = from;
  let a = from, b = to;
  if (yearOf(b) < yearOf(a)) [a, b] = [b, a];
  const precision = WHEN_PRECISIONS.includes(v.precision) ? v.precision
    : a.length >= 10 ? 'day' : a.replace(/^-/, '').length >= 7 ? 'month' : 'year';
  const out = { from: a, to: b, precision, about: v.about === true };
  const note = str(v.note, 200);
  if (note) out.note = note;
  return Object.assign(out, cleanKnown(v));
}

/** A later moment that took a line up again: { when, text, source, status }, or null without all three. PURE. */
function cleanLater(v) {
  const when = cleanWhen(v?.when), text = str(v?.text, 400), source = str(v?.source, 500);
  return when && text && /^https?:\/\//i.test(source) ? { when, text, source, status: str(v.status, 20) || 'unverified' } : null;
}

// HOW A DATE OR A PLACE IS KNOWN, and the words a card says it in. `text` is there because a book naming a town is none of the other
// three: it is what the book says, which is not the same as anybody having dug there.
export const KNOWN_BY = Object.freeze({ archaeology: 'known from archaeology', estimate: 'scholars’ best estimate', tradition: 'by tradition',
  text: 'named in the text itself',
  record: '' });   // on record: its source simply says so, which needs no words of its own
/** { known, source } from a `when` or a `place`, each only when it is a real one. PURE. */
function cleanKnown(v) {
  const source = str(v.source, 500);
  return { ...(Object.hasOwn(KNOWN_BY, str(v.known, 20)) ? { known: str(v.known, 20) } : {}), ...(/^https?:\/\//i.test(source) ? { source } : {}) };
}
/** A `place` as the index keeps it, or null: a name and two real numbers on the globe. PURE. */
export function cleanPlace(v) {
  if (!v || typeof v !== 'object') return null;
  const name = str(v.name, 120);
  const on = (n, max) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= max;
  if (!name || !on(v.lat, 90) || !on(v.lon, 180)) return null;
  const note = str(v.note, 200);
  return { name, lat: v.lat, lon: v.lon, ...(note ? { note } : {}), ...cleanKnown(v) };
}
const inBrackets = (x) => { const s = [x.note, KNOWN_BY[x.known]].filter(Boolean).join('; '); return s ? ` (${s})` : ''; };
// "75 to 100" reads as two amounts, so a year this early says AD, as these dates' other half says BC. So does an early
// decade or century: "the 1st to 2nd century AD". Two centuries share the word (2026-12-27).
const AD_BELOW = 1000;
const withEra = (c) => {
  const a = yearOf(c.from), b = yearOf(c.to);
  const said = whenWords(c).replace(/ (century|millennium) to the (?=\S+ \1)/, ' to ');
  if (b < 1 || b > AD_BELOW) return said;
  if (c.precision === 'year' && b < AD_BELOW) return a > 0 ? said.replace(/^(about )?/, '$1AD ') : said.replace(/ to (\d+)$/, ' to AD $1');
  return ['decade', 'century', 'millennium'].includes(c.precision) ? `${said} AD` : said;
};
/** "about 6 BC to 4 BC (scholars’ best estimate)", "about AD 75 to 100", or ''. PURE. */
export const whenKnownWords = (w) => { const c = cleanWhen(w); return c ? withEra(c) + inBrackets(c) : ''; };
/** "Bethlehem (named in the text itself)", or ''. PURE. */
export const placeWords = (p) => { const c = cleanPlace(p); return c ? c.name + inBrackets(c) : ''; };
/** The items `find` gives that have a place, as world_map.js takes them: [{ id, name, lat, lon, item }]. PURE. */
export const placesOf = (index, q = {}) => find(index, q).filter((it) => it.place)
  .map((it) => ({ id: it.id, name: it.place.name, lat: it.place.lat, lon: it.place.lon, item: it }));

const ordinal = (n) => { const t = n % 100; const s = (t >= 11 && t <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'); return `${n}${s}`; };

/** One end of a `when` in words, at its precision: "May 24, 1543", "May 1543", "1543", "753 BC", "the 1960s", "the 16th century". */
const commas = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const upTo2 = (n) => String(Number(n.toFixed(2)));
// "The 96th century BC" is a date nobody pictures, so from 1000 BC back a century or a millennium is said by its year: "about 9600 BC". A thousand,
// argued: up to "the 9th century BC" people do say it by the century, and a number of two digits has to be counted back from.
const COUNTED_BC = -1000, MILLION_BC = -1e6;
const byItsYear = (c) => ['century', 'millennium'].includes(c.precision) && yearOf(c.from) <= COUNTED_BC && yearOf(c.from) > MILLION_BC;
function endWords(d, precision) {
  const y = yearOf(d);
  const bc = y < 0;
  const ay = Math.abs(y);
  const era = bc ? ' BC' : '';
  // Deep time is said the way people say it: "66 million years ago", "13.8 billion years ago", "12,000 BC". Below a million
  // years the two thousand years since year one matter, so it stays a year BC.
  if (bc && ay >= 1e9) return `${upTo2(ay / 1e9)} billion years ago`;
  if (bc && ay >= 1e6) return `${upTo2(ay / 1e6)} million years ago`;
  if (ay >= 10000) return `${commas(ay)}${era}`;
  if (precision === 'century') { const c = bc ? Math.ceil(ay / 100) : Math.floor((ay - 1) / 100) + 1; return `the ${ordinal(c)} century${era}`; }
  if (precision === 'millennium') { const m = bc ? Math.ceil(ay / 1000) : Math.floor((ay - 1) / 1000) + 1; return `the ${ordinal(m)} millennium${era}`; }
  if (precision === 'decade') return `the ${Math.floor(ay / 10) * 10}s${era}`;
  const [, mo, da] = String(d).replace(/^-/, '').split('-');
  if (precision === 'day' && mo && da) return `${dayMonth(Number(da), MONTH_NAMES[Number(mo) - 1], ay)}${era}`;
  if ((precision === 'day' || precision === 'month') && mo) return `${MONTH_NAMES[Number(mo) - 1]} ${ay}${era}`;
  return `${ay}${era}`;
}

/** A `when` in words: "1896", "about 1500", "the 16th century", "1543 to 1550". '' for none. PURE. */
export function whenWords(w) {
  const c = cleanWhen(w);
  if (!c) return '';
  const rough = byItsYear(c), precision = rough ? 'year' : c.precision;
  const a = endWords(c.from, precision);
  const b = endWords(c.to, precision);
  const span = a === b ? a : `${a} to ${b}`;
  return c.about || rough ? `about ${span}` : span;
}

// ---- where a `when` sits, in years ---------------------------------------------------------------------------------------
const UNIT = { decade: 10, century: 100, millennium: 1000 };
function unitStart(d, precision) {
  const y = whenYear(d);
  if (Math.abs(y) >= 10000) return y;                       // deep time: the year as given
  const big = UNIT[precision];
  if (big) return y < 0 ? -Math.ceil(-y / big) * big : precision === 'decade' ? Math.floor(y / 10) * 10 : Math.floor((y - 1) / big) * big + 1;
  const [, mo, da] = String(d).replace(/^-/, '').split('-');
  let t = y;
  if (mo && (precision === 'month' || precision === 'day')) t += (Number(mo) - 1) / 12;
  if (mo && da && precision === 'day') t += (Number(da) - 1) / 365;
  return t;
}
function unitLength(precision) { return UNIT[precision] || (precision === 'month' ? 1 / 12 : precision === 'day' ? 1 / 365 : 1); }

/** A `when` (already cleaned) as `{ a, b }`, fractional years from the start of its first unit to the end of its last. PURE. */
export function extentOf(when) {
  if (!when) return null;
  const a = unitStart(when.from, when.precision);
  const deep = Math.abs(whenYear(when.to)) >= 10000;
  const b = deep ? unitStart(when.to, when.precision) + 1 : unitStart(when.to, when.precision) + unitLength(when.precision);
  return { a, b: Math.max(a, b) };
}

/** An item's language ("en" unless the pack or the item said otherwise). PURE. */
export const itemLanguage = (item) => item?.language || DEFAULT_LANGUAGE;

/**
 * WHERE AN ITEM CAME FROM, WHEN IT WAS PULLED OUT OF A LESSON (2026-11-23, note GM addendum; Mike: "information gathered for
 * lessons gets used everywhere else"). `from: { course, class, lesson }`: the course's id, the class's number, and the class's
 * title to show ("From the class: How bridges stand up"). A FIELD, NOT A TAG, ARGUED: tags are what "Which topics" lists
 * (`topicsOf`), so "course:history-of-everything" there would be a topic nobody chose; and a lesson asking "the items from my
 * class" needs the course and the number as values, not a string to take apart. Optional: an item without it is as before.
 * Anything else in it is dropped. PURE.
 */
export function cleanFrom(v) {
  if (!v || typeof v !== 'object') return null;
  const course = str(v.course, 120).toLowerCase();
  if (!course) return null;
  const n = Number(v.class);
  return { course, ...(Number.isInteger(n) && n >= 1 ? { class: n } : {}), ...(str(v.lesson, 200) ? { lesson: str(v.lesson, 200) } : {}) };
}

/** A pack file's parsed JSON: `{ name, kind, items, problems }`. A file that is not a research pack: no items, said. PURE. */
export function readPack(json, { fileName = '' } = {}) {
  const where = fileName ? `${fileName}: ` : '';
  if (!json || typeof json !== 'object' || json.schema !== RESEARCH_SCHEMA) {
    return { name: '', kind: '', items: [], problems: [`${where}not a ${RESEARCH_SCHEMA} pack`] };
  }
  const problems = [];
  const raw = Array.isArray(json.items) ? json.items : [];
  if (raw.length > PACK_ITEMS_MAX) problems.push(`${where}${raw.length} items; only the first ${PACK_ITEMS_MAX} are read`);
  const language = languageOf(json.language) || DEFAULT_LANGUAGE;
  const items = [];
  for (const r of raw.slice(0, PACK_ITEMS_MAX)) {
    const { item, problem } = cleanItem(r, { language });
    if (item) items.push(item); else problems.push(where + problem);
  }
  return { name: str(json.name, 120), kind: str(json.kind, 20), language, items, problems };
}

/** One index over many packs (already read). An id seen twice: the first is kept, and it is said. PURE. */
export function buildIndex(packs) {
  const byId = new Map();
  const problems = [];
  for (const p of packs || []) {
    problems.push(...(p.problems || []));
    for (const it of p.items || []) {
      if (byId.has(it.id)) { problems.push(`${it.id} is in more than one pack; the first is used`); continue; }
      byId.set(it.id, { ...it, pack: p.name || '' });
    }
  }
  const items = [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { items, byId, problems };
}

/** Does it suit this panel? One with no mark suits them all; a marked one is kept from a panel that does not say which it is. PURE. */
export const suits = (item, panel) => !item?.panels || item.panels.includes(panel);

/** May this item be shown? `onlyChecked` (default true) is the modules' "Only checked ones". PURE. */
export function mayShow(item, { onlyChecked = true } = {}) {
  if (!item || NEVER_SHOWN.includes(item.status)) return false;
  if (NAMED_KINDS.includes(item.kind)) return item.status === 'verified';
  if (onlyChecked && CHECKED_KINDS.includes(item.kind)) return item.status === 'verified';
  return true;
}

/**
 * The one question: `find(index, { kind, tags, topic, level, difficulty, onlyChecked, exclude, limit, seed })`.
 *   kind        one kind or a list ('fact', ['fact','quote']); none: facts, quotes and words, never a verse or a book
 *   tags        a list: an item matches when it has ANY of them (a fact's topic counts as a tag)
 *   level       a level 1-6 (any kind), a number or a list
 *   wordsAllowed the screen's "Words the games may use" ('adults' | 'everyone' | 'children'): an item whose `content` that
 *               setting holds back is left out. Absent: 'adults', so an item marked `slur` is never shown.
 *   panel       which panel is asking ('didyouknow', 'timeline', 'history', 'trivia'): an item marked for others is left out
 *   language    'en', 'fr' ...: only items in that language (a pack's or an item's own)
 *   exclude     ids already shown
 *   seed        a number: the order is a seeded shuffle; none: the index's own order (by id)
 * PURE: the same index and question give the same answer.
 */
export function find(index, q = {}) {
  const kinds = q.kind == null ? null : [].concat(q.kind);
  const tags = Array.isArray(q.tags) ? q.tags.map((t) => String(t).toLowerCase()) : [];
  const levels = q.level == null ? null : [].concat(q.level).map(Number);
  const skip = new Set(q.exclude || []);
  const onlyChecked = q.onlyChecked !== false;
  let out = (index?.items || []).filter((it) => {
    if (skip.has(it.id) || !mayShow(it, { onlyChecked }) || !suits(it, q.panel)) return false;
    if (kinds ? !kinds.includes(it.kind) : NAMED_KINDS.includes(it.kind)) return false;
    if (q.topic && it.topic !== String(q.topic).toLowerCase()) return false;
    if (q.difficulty && it.difficulty !== q.difficulty) return false;
    if (levels && !levels.includes(it.level)) return false;
    if (it.content && contentHeld(it.content, q.wordsAllowed)) return false;
    if (q.language && itemLanguage(it) !== String(q.language).toLowerCase()) return false;
    if (tags.length && !tags.some((t) => it.tags.includes(t) || it.topic === t)) return false;
    return true;
  });
  if (Number.isFinite(q.seed)) out = shuffle(out, mulberry32(q.seed));
  const limit = Number.isInteger(q.limit) && q.limit > 0 ? q.limit : out.length;
  return out.slice(0, limit);
}

// A SAYING IN ANOTHER LANGUAGE OR DIALECT (2026-12-31). Mike, of a Jamaican one: "it seems to be in Jamaican, so I don't know what it says. So
// if they're in a different language, they should be translated to English. or whatever your language is set at." `plain` is the saying in
// plain words, by language, and it is what is shown big, said aloud and searched; the words as the book has them are under it.
/** A proverb's words for somebody reading in `lang`. PURE. */
export const sayingOf = (item, lang) => inLanguage(item.plain, lang) || item.text;
/** The saying as it was written down, when that is not what `sayingOf` gives. PURE. */
export const writtenAs = (item, lang) => (inLanguage(item.plain, lang) ? item.text : item.original || '');
/** "Kanuri proverb". PURE. */
export const proverbOf = (item) => `${item.people} proverb`;
/** What a screen says or shows for an item, in one line: a quote with who said it, a word with its meaning. PURE. */
export function itemLine(item) {
  if (!item) return '';
  if (item.kind === 'quote') return `“${item.text}” (${item.speaker}${item.work ? `, ${item.work}` : ''})`;
  if (item.kind === 'verse') return `“${item.text}” (${item.reference}, ${item.translation})`;
  if (item.kind === 'proverb') return `“${sayingOf(item)}” (${proverbOf(item)})`;
  if (item.kind === 'book') return `${item.title}${item.author ? ` by ${item.author}` : ''}`;
  if (item.kind === 'word') return item.definition ? `${item.word}: ${item.definition}` : item.word;
  return datesInText(item.text);
}

/** The topics and tags present, for a "Which topics" choice: `[{ tag, count }]`, most first. PURE. */
export function topicsOf(index, { kind = null, onlyChecked = true, panel } = {}) {
  const n = new Map();
  for (const it of index?.items || []) {
    if ((kind ? it.kind !== kind : NAMED_KINDS.includes(it.kind)) || !mayShow(it, { onlyChecked }) || !suits(it, panel) || (it.content && contentHeld(it.content))) continue;
    for (const t of new Set([it.topic, ...it.tags].filter(Boolean))) n.set(t, (n.get(t) || 0) + 1);
  }
  return [...n].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : 1));
}
