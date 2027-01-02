// modules/timeline.js — THE TIMELINE OF EVERYTHING (rows 2.117, 2.338, 2.358; notes GZ, HC 2). Every fact, quote and word
// that carries a `when` (research_index.js) placed on one line through time: a point as a dot, a span as a bar, a
// century-precision date as a fuzzy bar a century wide. Tap one, or step with Earlier and Later, and its card shows below
// with when it was and where it came from.
//
// WHAT IT READS: the one research index (research_load.js, shared with Did you know and the word games), never a pack, so
// what may be shown is decided there (flagged or disputed never; unchecked facts only when "Only checked" is off).
//
// *** TWO SCALES, AND WHY "CHOOSE FOR ME" IS THE DEFAULT. *** On an even scale (a year is a year) 13.8 billion years and the
// moon landing cannot share a line: everything human sits in the last hair's width. "More room for recent times" spaces
// by years ago on a log scale (now, 10 years, 100, 1,000 ... a billion), which is how timelines of everything are drawn.
// AGAINST log as the only scale: within one century it bends time and makes the 1900s look longer than the 1990s. So: the
// person may pick either; "Choose for me" picks log when the items span more than 10,000 years and even otherwise. Ten
// thousand, argued: written history is about five thousand years, so a timeline of history stays even, and one that
// reaches back to the first farmers and beyond turns to log.
//
// SWITCH USE: Earlier and Later step through the items in date order (`prev`/`next`), and `select` reads the card aloud.
// The view follows: an item stepped to off the edge brings the view with it. Zoom halves or doubles what is shown, around
// the item chosen, so a switch user can zoom without a pointer.
//
// DATA LINKS (row 2.338, "tie the data module in"): `year` and `item` out (the item chosen, its starting year and its one
// line), `goto` in (a year: the item nearest it is chosen). A slider, a castle game's year, or another timeline can drive
// this one, and this one can drive them.
//
// THE LAYOUT NUMBERS, internal and argued, not settings (Rule 1): up to five rows of marks, so a crowd of dates stays
// readable (more rows on a small panel would be thinner than a finger); a mark narrower than 1.2% of the line is a dot;
// a dot claims 3% of the line, so two dots never touch.

import { registerModule } from '../module.js';
import { find, itemLine, whenYear, whenWords, extentOf, RESEARCH_KINDS } from '../research_index.js';
import { sharedResearch, sharedWeights } from '../research_load.js';
import { createWordLevel } from '../word_filter.js';
import { createPorts } from '../ports.js';
import { createMarkedButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';   // its buttons on the bar while it is picked
import { cardHtml, cardWords, dayNumber } from './didyouknow.js';
import { createFactPoints, readingKind } from '../fact_points.js';   // a point for one opened by a press (2026-12-30)
// (2026-12-15, Mike's data dashboard; rows 2.612-2.617) OR THE DATA CHOSEN IN A DATA MANAGER PANEL, or both together on
// one line (her medicines beside the moon landing, if somebody wants that): one Timeline for everything, not a second
// timeline for data. A day's lines from one table are one mark (twelve results from one blood test are one visit to the
// lab, not twelve dots); a line with an end date (a medicine taken from one day to another) is a bar.
import { dataHub, emptyWords, tableWords, uncheckedWords } from '../data_hub.js';
import { numWords, rangeWord } from '../data_table.js';
// (2026-12-26, row 2.714) OR WHAT "THROUGH HISTORY" HAS CHOSEN: the line then shows those, the one open there is the one chosen here, and
// choosing here opens it there (history_hub.js). The card is left to that panel; this one keeps a line of it.
import { historyHub, shownLog, shuffleOn, tellShuffle, readingOf, areasOf } from '../history_hub.js';
import { SHELL_SHUFFLE_CHANGED } from '../shell_verbs.js';
import { prefersStill } from '../page_motion.js';
import { timeKind, TIME_KINDS, markWords, roomBeside } from '../time_look.js';   // what a mark looks like: a color and a sign for its part of history
import { familiar } from '../time_landmarks.js';   // pictures of things everybody knows, and named periods, under the line

export const TL_TYPE = 'timeline';
// A verse only when chosen here, as in Did you know: never in "Facts, quotes and words" (row 2.714).
export const TL_SHOW = Object.freeze(['all', 'fact', 'quote', 'word', 'verse']);
export const TL_SCALES = Object.freeze(['auto', 'even', 'recent']);
export const TL_AUTO_LOG_YEARS = 10000;
export const TL_ZOOM_MAX = 40;
export const TL_LANES = 5;
// AUTO SCROLL (Mike, 2027-01-02) keeps the open one in the middle and goes along the line. From all the way out there is nowhere to go along, so the
// view comes in until about this many are in it: a few to come, a few gone by, and room for each.
export const TL_ALONG = 8;
// How long going from one to the next takes: slow enough to follow with the eyes, and over well before anybody has read the next card.
const GLIDE_MS = 1200;
const BAR_MIN = 0.012;
const DOT_ROOM = 0.03;
// HOW IT IS DRAWN (Mike, 2027-01-02: "dress up the timeline bars", and "we still, for timelines and stuff, want more standard views. It's not all going
// to be just fancy"). 'named' is the standard one: nothing but boxes and words, so it is as light as the plain one was. 'bricks' is time_wall.js.
export const TL_LOOKS = Object.freeze(['named', 'small', 'bricks']);
// Words beside a mark are about a dozen letters at least, or there are none: "Leonardo da" says something, "Leo" does not. A letter is about half as wide as it is high.
const WORDS_EM = 7;

export const TL_SOURCES = Object.freeze(['auto', 'research', 'data', 'both', 'history']);
export const TL_DEFAULTS = Object.freeze({ show: 'all', timeline: '', topics: '', scale: 'auto', onlyChecked: true,
  readAloud: false, showSource: true, source: 'auto', familiar: true, street: true, crowd: 'highlights', look: 'named' });

export const TL_SETTINGS = [
  { key: 'source', label: 'What it shows', kind: 'choice', default: 'auto', level: 'essential',
    options: [{ value: 'auto', label: 'The chosen data if a Data manager panel is here, else facts, quotes and words' },
      { value: 'research', label: 'Facts, quotes and words through history' },
      { value: 'data', label: 'The data chosen in a Data manager panel' }, { value: 'both', label: 'Both, on one line' },
      { value: 'history', label: 'What Through history has chosen' }] },
  { key: 'show', label: 'Show only these', kind: 'choice', default: 'all', level: 'essential',
    options: [{ value: 'all', label: 'Facts, quotes and words' }, { value: 'fact', label: 'Facts' },
      { value: 'quote', label: 'Quotes' }, { value: 'word', label: 'Words' }, { value: 'verse', label: 'Bible verses that have a date' }] },
  { key: 'timeline', label: 'Only this part of history', kind: 'text', default: '', level: 'standard', maxLength: 80,
    placeholder: 'renaissance', note: 'A part of history the items name, like renaissance. Empty: everything.' },
  { key: 'topics', label: 'Which topics', kind: 'text', default: '', level: 'standard', maxLength: 200,
    placeholder: 'space, animals', note: 'Topics or tags, separated by commas. Empty: all of them.' },
  { key: 'look', label: 'How it is drawn', kind: 'choice', default: 'named', level: 'essential',
    options: [{ value: 'named', label: 'Standard: a sign for each, with a few words beside it' }, { value: 'small', label: 'Small marks, so that more of them fit' },
      { value: 'bricks', label: 'A castle wall, where each colored brick is something that happened' }],
    note: 'Each part of history has its own color and its own sign, and they are listed under the line.' },
  { key: 'scale', label: 'Spacing', kind: 'choice', default: 'auto', level: 'standard',
    options: [{ value: 'auto', label: 'Choose for me' }, { value: 'even', label: 'Even: a year is a year' },
      { value: 'recent', label: 'More room for recent times' }],
    note: 'Choose for me: more room for recent times when the dates span more than 10,000 years.' },
  { key: 'familiar', label: 'Landmarks and periods under the line', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No',
    note: 'Small pictures of things most people know, like the Great Pyramid or the Empire State Building, and names of periods. They show when there is room.' },
  { key: 'street', label: 'Buildings along the line', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No',
    note: 'When Through history is on a place and time that has them. So far that is Florence, 1300 to 1600.' },
  { key: 'crowd', label: 'When there is not room for all of them', kind: 'choice', default: 'highlights', level: 'standard',
    options: [{ value: 'highlights', label: 'The best known first, and more as you zoom in' }, { value: 'all', label: 'All of them, one over another' }],
    note: 'Best known: how many languages have a Wikipedia article about it. That leans to Europe, to recent times, and to famous things, so subjects and parts of the world take turns.' },
  { key: 'readAloud', label: 'Read each one aloud', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No, only on Read it' },
  { key: 'showSource', label: 'Say where it came from', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  { key: 'onlyChecked', label: 'Only checked facts and quotes', default: true, level: 'advanced', onLabel: 'Yes', offLabel: 'No',
    note: 'Every fact and quote is checked against a source. One the check found wrong is never shown, whatever this says.' },
  PANEL_BUTTONS_FIELD,
];

export const TL_PORTS = [
  // A continuous number port must say its range (links.js, so a link can map it onto another's). The year's: from before the
  // universe began (14 billion years ago) to the year 10,000, which holds every date `when` can say and a little more.
  { id: 'year', direction: 'out', class: 'continuous', type: 'number', range: [-14e9, 10000], label: 'Year chosen' },
  { id: 'item', direction: 'out', class: 'continuous', type: 'text', label: 'What happened' },
  { id: 'goto', direction: 'in', class: 'event', type: 'number', label: 'Go to a year' },
];

/** The settings in force, every value checked. PURE. */
export function tlConfig(s = {}) {
  const c = { ...TL_DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
  if (!TL_SHOW.includes(c.show)) c.show = 'all';
  if (!TL_SCALES.includes(c.scale)) c.scale = 'auto';
  if (!TL_SOURCES.includes(c.source)) c.source = 'auto';
  c.timeline = typeof c.timeline === 'string' ? c.timeline.trim().toLowerCase() : '';
  c.topics = typeof c.topics === 'string' ? c.topics : '';
  c.onlyChecked = c.onlyChecked !== false; c.readAloud = c.readAloud === true; c.showSource = c.showSource !== false; c.familiar = c.familiar !== false; c.street = c.street !== false; c.crowd = c.crowd === 'all' ? 'all' : 'highlights';
  if (!TL_LOOKS.includes(c.look)) c.look = 'named';
  return c;
}

// Where a `when` sits, in years, is research_index.js's (the history panels ask it too).
export { extentOf };

/** One item in a line: a verse by its place in its book. PURE. */
const oneLine = (item) => (item.kind === 'verse' ? item.reference : itemLine(item));
/** The dated items, in date order (oldest first, then by id). PURE. */
export function datedItems(index, cfg, { wordsAllowed } = {}) {
  const tags = cfg.topics.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  const list = find(index, { kind: cfg.show === 'all' ? [...RESEARCH_KINDS] : cfg.show, onlyChecked: cfg.onlyChecked, panel: 'timeline',
    ...(wordsAllowed ? { wordsAllowed } : {}), ...(tags.length ? { tags } : {}) });
  return list.filter((it) => it.when && (!cfg.timeline || (it.timelines || []).map((t) => t.toLowerCase()).includes(cfg.timeline)))
    .map((item) => ({ item, ...extentOf(item.when) }))
    .sort((x, y) => x.a - y.a || (x.item.id < y.item.id ? -1 : x.item.id > y.item.id ? 1 : 0));
}

/** The chosen data's rows as timeline entries: a day's lines from one table as one mark, a line with an end date as its
 *  own bar. Each item: { id, kind: 'data', when, line, rows, table }. Oldest first. PURE. */
export function dataItems(rows) {
  const days = new Map();
  const out = [];
  for (const r of rows || []) {
    if (r.until && r.until > r.when) {
      out.push({ id: `data:${r.table}:${r.what}:${r.when}`, kind: 'data', table: r.table, rows: [r],
        when: { from: r.when, to: r.until, precision: 'day' }, line: `${r.what}, ${r.when} to ${r.until}` });
      continue;
    }
    const k = `${r.table}\u0000${r.when}`;
    if (!days.has(k)) days.set(k, []);
    days.get(k).push(r);
  }
  for (const [k, list] of days) {
    const [table, day] = k.split('\u0000');
    const out1 = list.filter((r) => r.value != null && ['high', 'low'].includes(rangeWord(r)));
    const head = list.length === 1 ? rowWords(list[0]) : `${list.length} from ${tableWords(table).replace(/ \(.*$/, '')}${out1.length ? `, ${out1.length} out of range` : ''}`;
    out.push({ id: `data:${table}:${day}`, kind: 'data', table, rows: list, when: { from: day, to: day, precision: 'day' }, line: head });
  }
  return out.map((item) => ({ item, ...extentOf(item.when) }))
    .sort((x, y) => x.a - y.a || (x.item.id < y.item.id ? -1 : x.item.id > y.item.id ? 1 : 0));
}
/** A row whose kind is "planned" is something booked, not something that happened (medical's MO 4, 2026-12-19: the
 *  health timeline table writes a planned procedure with kind "planned"). PURE. */
export const isPlanned = (r) => /^planned$/i.test(String((r && r.kind) || '').trim());
/** One data line in words: "Sodium 131 mmol/L, low", "Office visit", or "Biopsy, planned, not done yet". PURE. */
export function rowWords(r) {
  const tail = isPlanned(r) ? ', planned, not done yet' : '';
  if (r.value == null) return `${r.what}${r.text && r.text !== r.what ? `: ${r.text}` : ''}${tail}`;
  const w = rangeWord(r);
  return `${r.what} ${numWords(r.value)}${r.unit ? ` ${r.unit}` : ''}${w === 'high' || w === 'low' ? `, ${w}` : ''}${tail}`;
}
const escD = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** A data item's card: the day (or the span), and each line of it, out of range first. PURE. */
export function dataCardHtml(item) {
  const order = (r) => (r.value != null && ['high', 'low'].includes(rangeWord(r)) ? 0 : 1);
  const rows = [...item.rows].sort((a, b) => order(a) - order(b) || String(a.what).localeCompare(String(b.what)));
  return `<div class="tl-data" data-tl-data><p class="tl-data-when"><strong>${escD(whenWords(item.when))}</strong> · ${escD(tableWords(item.table))}</p>
    <ul class="tl-data-rows">${rows.map((r) => `<li>${escD(rowWords(r))}${r.note ? ` <span class="tl-data-note">${escD(r.note)}</span>` : ''}</li>`).join('')}</ul></div>`;
}
export const dataCardWords = (item) => `${whenWords(item.when)}: ${item.rows.map(rowWords).join('; ')}.`;

// ---- the two scales --------------------------------------------------------------------------------------------------
/** `t(year)` and its inverse for a scale. 'recent': -log10(years ago + 1), so now is 0 and a billion years ago is -9. PURE. */
export function scaleOf(kind, nowYear) {
  if (kind === 'recent') {
    return { kind, t: (y) => -Math.log10(Math.max(nowYear - y, 0) + 1), year: (t) => nowYear - (10 ** -t - 1) };
  }
  return { kind: 'even', t: (y) => y, year: (t) => t };
}

/** Which scale "Choose for me" means for these entries. PURE. */
export function chooseScale(setting, entries, nowYear) {
  if (setting === 'even' || setting === 'recent') return setting;
  if (!entries.length) return 'even';
  const oldest = Math.min(...entries.map((e) => e.a));
  const newest = Math.max(...entries.map((e) => e.b));
  return newest - oldest > TL_AUTO_LOG_YEARS ? 'recent' : 'even';
}

/** The whole range in t, with a margin so the first and last marks are not on the edge. PURE. */
export function fullView(entries, scale) {
  if (!entries.length) return { lo: scale.t(0), hi: scale.t(1) };
  const lo = Math.min(...entries.map((e) => scale.t(e.a)));
  // "More room for recent times" counts years back from now, so its line runs to now: the right-hand end is the reader's
  // own day, and "100 years ago" means what it says.
  const hi = Math.max(...entries.map((e) => scale.t(e.b)), scale.kind === 'recent' ? 0 : -Infinity);
  // (row 2.683) The margin at least: five years on the even scale, for history; but when every mark is a day (the chosen
  // data alone, a to-do list's due dates), three days, so a month of dates is spread across the line instead of standing
  // in one column a decade wide. Three, argued: enough that the first and last marks clear the edge, small enough that a
  // week of dates still fills the line.
  const days = entries.every((e) => e.item?.when?.precision === 'day');
  const pad = Math.max((hi - lo) * 0.05, scale.kind === 'recent' ? 0.05 : days ? 3 / 365.25 : 5);
  return { lo: lo - pad, hi: hi + pad };
}

/** The view at a zoom (halvings) around a centre, kept inside the whole range. PURE. */
export function viewAt(full, zoom, center) {
  const z = Math.max(0, Math.min(TL_ZOOM_MAX, Math.round(Number(zoom) || 0)));
  const w = (full.hi - full.lo) / 2 ** z;
  if (z === 0 || !Number.isFinite(center)) return { lo: full.lo, hi: z === 0 ? full.hi : full.lo + w };
  let lo = center - w / 2;
  if (lo < full.lo) lo = full.lo;
  if (lo + w > full.hi) lo = full.hi - w;
  return { lo, hi: lo + w };
}

// HIGHLIGHTS FIRST (Mike, 2026-12-26: a year with many things in it should show highlights when zoomed out, by "something open and
// explainable", and more as you zoom in). How many is not a number anybody picked: it is as many as fit the rows without one covering
// another, best first, so zooming in makes room for more.
// THE ORDER. By count alone (research_load.js `weigher`), Europe's famous things would fill the line, so they take turns: the best of each
// subject in each part of the world, then each one's second best, and so on. A part of the world is a block of 30 degrees by 60 (Europe west
// of the Urals is about one): an item has a point on the map and no country. At a tie, the one whose date is known more exactly.
const EXACT = ['day', 'month', 'year', 'decade', 'century', 'millennium'];
const partOf = ({ topic, kind, tradition, place: p }) => [tradition || topic || kind, p ? [Math.floor(p.lat / 30), Math.floor((p.lon + 30) / 60)] : ''].join('|');
/** The room one takes along the line, from `a` to `b`: [from, to, whether its words are on its left]. `room`: what a mark and its words need. PURE. */
function takes(a, b, room) {
  const bar = b - a >= BAR_MIN, at = bar ? a : (a + b) / 2, end = bar ? b + DOT_ROOM / 3 : at + DOT_ROOM;
  if (!room) return [at, end, false];
  // Near the right-hand end there is no room after it, so its words come before it.
  return at > 1 - room && at >= room && at <= 1 ? [at - room, Math.max(end, at + DOT_ROOM), true] : [at, Math.max(end, at + room), false];
}
/** Which entries to draw, as a Set of their indexes: as many as fit, best first, and always the open one (`keep`). PURE. */
export function highlights(entries, scale, view, { weigh = () => 0, keep = -1, room = 0, lanes = TL_LANES } = {}) {
  const span = view.hi - view.lo || 1, exact = (e) => { const k = EXACT.indexOf(e.item.when?.precision); return k < 0 ? EXACT.length : k; };
  const best = entries.map((e, i) => ({ i, e, n: weigh(e.item), a: (scale.t(e.a) - view.lo) / span, b: (scale.t(e.b) - view.lo) / span }))
    .filter((x) => x.b >= 0 && x.a <= 1).sort((p, q) => q.n - p.n || exact(p.e) - exact(q.e) || p.i - q.i);
  const had = new Map();
  for (const x of best) {
    const part = partOf(x.e.item), a = Math.max(0, x.a), b = Math.min(1, x.b);
    x.turn = had.get(part) || 0; had.set(part, x.turn + 1);
    // The room it takes, as `layout` gives it.
    [x.from, x.to] = takes(a, b, room);
  }
  best.sort((p, q) => (q.i === keep) - (p.i === keep) || p.turn - q.turn);
  const got = [];
  for (const x of best) {
    const by = got.filter((y) => y.from < x.to && x.from < y.to);
    // The most rows in use at once anywhere along it: that changes only where one starts.
    const rows = Math.max(0, ...[x, ...by].map((s) => Math.max(s.from, x.from)).map((at) => by.filter((y) => y.from <= at && at < y.to).length));
    if (rows < lanes) got.push(x);
  }
  return new Set(got.map((x) => x.i));
}

/** The marks: each entry in view as `{ i, x0, x1, lane, shape, fuzzy }`, x in 0..1 of the line; with `room` for words, `left` when they go before it. PURE. */
export function layout(entries, scale, view, only = null, room = 0) {
  const span = view.hi - view.lo || 1;
  const ends = [];
  const out = [], list = [];
  entries.forEach((e, i) => {
    if (only && !only.has(i)) return;
    const x0 = (scale.t(e.a) - view.lo) / span;
    const x1 = (scale.t(e.b) - view.lo) / span;
    if (x1 < 0 || x0 > 1) return;
    const c0 = Math.max(0, x0), c1 = Math.min(1, x1);
    const shape = c1 - c0 >= BAR_MIN ? 'bar' : 'dot';
    list.push({ e, i, c0, c1, shape, takes: takes(c0, c1, room) });
  });
  // By where each one's room begins: then as few rows as can be are used, and none is over another.
  if (room) list.sort((p, q) => p.takes[0] - q.takes[0] || p.i - q.i);
  for (const { e, i, c0, c1, shape, takes: [start, end, left] } of list) {
    const at = (c0 + c1) / 2;
    let lane = ends.findIndex((x) => x <= start);
    if (lane < 0) lane = ends.length < TL_LANES ? ends.length : ends.indexOf(Math.min(...ends));
    ends[lane] = end;
    const w = e.item.when;
    out.push({ i, x0: shape === 'dot' ? at : c0, x1: shape === 'dot' ? at : c1, lane, shape, ...(left ? { left } : {}),
      fuzzy: w.about || w.precision === 'century' || w.precision === 'millennium' });
  }
  return out;
}

const commas = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const upTo2 = (n) => String(Number(n.toFixed(2)));
/** A year on the even scale's ruler: "1850", "500 BC", "12,000 BC", "66 million years ago". PURE. */
export function yearLabel(y) {
  const r = Math.round(y);
  if (r <= -1e9) return `${upTo2(-r / 1e9)} billion years ago`;
  if (r <= -1e6) return `${upTo2(-r / 1e6)} million years ago`;
  if (r < 0) return `${commas(-r)} BC`;
  return r === 0 ? '1 AD' : commas(r).replace(/^(\d),(\d{3})$/, '$1$2');
}
/** Years ago on the log scale's ruler, short, under one "years ago" caption: "now", "100", "10,000", "1 million". PURE. */
export function agoLabel(ago) {
  if (ago < 0.5) return 'now';
  if (ago >= 1e9) return `${upTo2(ago / 1e9)} billion`;
  if (ago >= 1e6) return `${upTo2(ago / 1e6)} million`;
  return commas(Math.round(ago));
}

// At most six, spread evenly, and always both ends: a ruler that dropped its oldest mark would hide how far back it goes.
// Six, argued: six short labels fit a panel a third of a 1080p screen wide without touching.
export const TL_TICKS_MAX = 6;
const thin = (list) => (list.length <= TL_TICKS_MAX ? list
  : [...new Set(Array.from({ length: TL_TICKS_MAX }, (_, k) => Math.round((k * (list.length - 1)) / (TL_TICKS_MAX - 1))))].map((i) => list[i]));

// A round step (1, 2 or 5 times a power of ten) at least `raw`, and never under a year.
function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  return Math.max(1, [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) || 10 * p);
}

/** The ruler's marks for a view: `[{ x, label }]`, left to right, at most six. PURE. */
export function ticks(scale, view, nowYear) {
  const span = view.hi - view.lo || 1;
  const out = [];
  if (scale.kind === 'recent') {
    // Powers of ten; the 2s and 5s only for a view too narrow to hold three of those.
    const marksFor = (mults) => {
      const agos = [0];
      for (let k = 0; k <= 11; k++) for (const m of mults) agos.push(m * 10 ** k);
      return agos.map((ago) => ({ x: (scale.t(nowYear - ago) - view.lo) / span, label: agoLabel(ago) }))
        .filter((t) => t.x >= 0 && t.x <= 1);
    };
    let pick = marksFor([1]);
    if (pick.length < 3) pick = marksFor([1, 2, 5]);
    if (pick.length < 3) {
      // Zoomed in far enough that the log barely bends: round numbers of years ago, evenly stepped.
      const agoA = nowYear - scale.year(view.hi), agoB = nowYear - scale.year(view.lo);
      const step = niceStep((agoB - agoA) / 5);
      pick = [];
      for (let ago = Math.ceil(agoA / step) * step; ago <= agoB; ago += step) {
        pick.push({ x: (scale.t(nowYear - ago) - view.lo) / span, label: agoLabel(ago) });
      }
    }
    return thin(pick.sort((p, q) => p.x - q.x));
  }
  const step = niceStep(span / 5);
  for (let y = Math.ceil(view.lo / step) * step; y <= view.hi; y += step) {
    out.push({ x: (y - view.lo) / span, label: yearLabel(y) });
  }
  return thin(out);
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (x) => `${(x * 100).toFixed(3)}%`;

/**
 * The panel, apart from the module runtime (the suites drive this). `getIndex()` resolves an index; `say(text)` speaks;
 * `state` is `{ get, set }` (its settings, and `sel`, `zoom` and `center`); `onChoose(entry)` hears each new choice.
 */
export function mountTimeline(mount, { getIndex, state, say = () => {}, onChoose = () => {}, now = () => new Date(),
  wordsAllowed = () => null, getData = () => dataHub().view(), getHistory = historyHub, getWeights = sharedWeights, facts = null, still = () => false } = {}) {
  let index = null;
  let entries = [];
  let scale = scaleOf('even', 0);
  let full = { lo: 0, hi: 1 };
  let torn = false, weigh = () => 0;
  let drawnAt = '';   // how wide and how high the panel was when it was last drawn
  const cfg = () => tlConfig(state?.get?.() || {});
  const nowYear = () => { const d = now(); return d.getFullYear() + d.getMonth() / 12; };
  // WHICH OF THE CHOSEN DATA IS OPEN IS NOT SAVED (2026-12-27): its id is a table, a name and a day (a medicine's, a test's),
  // and the site keeps what is saved here. It is held on the page, and one saved before is cleared when the panel opens.
  let held = {};
  const row = () => ({ ...(state?.get?.() || {}), ...(['data', 'both'].includes(srcNow()) ? held : {}) });
  const isData = (e) => e?.item?.kind === 'data';
  /** Save where the view is and what is open, or only hold it when it is about the chosen data. */
  function place(patch, about) {
    if (isData(about)) { held = { ...held, ...patch }; return; }
    held = {};
    state?.set?.(patch);
  }
  function forgetData() {
    if (!String(state?.get?.()?.sel || '').startsWith('data:')) return;
    state?.set?.({ sel: null, center: null });
    try { Promise.resolve(state?.flush?.()).catch(() => { /* it tries again by itself */ }); } catch { /* the same */ }
  }
  const past = () => (cfg().source === 'history' ? getHistory() : null);
  // 'auto' (the default since 2026-12-15): the chosen data when a Data manager panel is on this page, else history's facts.
  const srcNow = () => { const s = cfg().source; if (s !== 'auto') return s; let v = null; try { v = getData(); } catch { v = null; }
    return v && v.status && v.status !== 'none' ? 'data' : 'research'; };

  function recompute() {
    let allowed = null;
    try { allowed = wordsAllowed(); } catch { allowed = null; }
    const src = srcNow();
    const research = src === 'history' ? past().items().filter((x) => x.e).map(({ item, e }) => ({ item, ...e })) : src !== 'data' && index ? datedItems(index, cfg(), { wordsAllowed: allowed }) : [];
    let data = [];
    if (src === 'data' || src === 'both') { try { data = dataItems(getData()?.rows || []); } catch { data = []; } }
    entries = src === 'both' ? [...research, ...data].sort((x, y) => x.a - y.a) : src === 'data' ? data : research;
    scale = scaleOf(chooseScale(cfg().scale, entries, nowYear()), nowYear());
    full = fullView(entries, scale);
  }
  function selIndex() {
    const h = past();
    const id = h ? h.current()?.id : row().sel;
    const i = entries.findIndex((e) => e.item.id === id);
    return i >= 0 ? i : entries.length && !h ? 0 : -1;
  }
  const scrolling = () => !!past()?.scrolling?.();
  let wall = null;           // time_wall.js, the same
  const walled = () => cfg().look === 'bricks';
  let street = null;         // time_street.js, asked for the first time a place is chosen: most timelines have no use for the bricks
  let seen = null;           // the view that was drawn last, for going along from it
  const mid = (e) => (scale.t(e.a) + scale.t(e.b)) / 2;
  function view() {
    const z = Number(row().zoom) || 0;
    const c = Number(row().center);
    const i = selIndex();
    // The wall stays where it is, and the light goes along it.
    if (scrolling() && i >= 0 && !walled()) {
      // By where each begins, which is the order they come in: by their middles the line would go back and forth.
      const w = (full.hi - full.lo) / 2 ** (z || Math.max(0, Math.round(Math.log2(entries.length / TL_ALONG)))), at = scale.t(entries[i].a);
      return { lo: at - w / 2, hi: at + w / 2 };
    }
    return viewAt(full, z, Number.isFinite(c) && c >= full.lo && c <= full.hi ? c : i >= 0 ? mid(entries[i]) : NaN);
  }
  function render() {
    if (torn || !mount) return;
    const c = cfg();
    const i = selIndex();
    if (!entries.length && srcNow() === 'data') {
      let v = null; try { v = getData(); } catch { v = null; }
      mount.innerHTML = `<div class="tl" data-tl><p class="tl-empty" data-tl-empty>${esc(v ? emptyWords(v) || 'Nothing dated is chosen.' : 'Nothing dated is chosen.')}</p></div>`;
      return;
    }
    if (!entries.length) {
      const h = past();
      const empty = h ? (h.status() === 'ready' ? 'Nothing chosen in Through history has a date.' : 'Finding dates…') : !index ? 'Finding dates…'
        : `Nothing dated to show here yet. Facts, quotes and words appear on the line once they carry a date${c.timeline ? ` and belong to “${c.timeline}”` : ''}.`;
      mount.innerHTML = `<div class="tl" data-tl><p class="tl-empty" data-tl-empty>${esc(empty)}</p></div>`;
      return;
    }
    const v = view();
    const wide = mount.clientWidth || 600, tall = mount.clientHeight || 400; drawnAt = `${mount.clientWidth || 0} ${mount.clientHeight || 0}`;
    const em = Math.max(12, Math.min(19, Math.min(wide, tall) * 0.027));       // modules.css .tl-words, which has the same three numbers
    const room = c.look === 'named' && c.crowd !== 'all' ? Math.min(0.5, ((WORDS_EM + 3) * em) / wide) : 0;
    const scene = streetHtml(v, i);
    // Beside buildings, rows with words are three and not five: they are taller, and the houses lost their roofs to them. A low panel has as many as fit
    // over its years: a row is 27 pixels at the least (modules.css --row), and the years with the space round them about 60.
    const rows = room ? Math.max(1, Math.min(scene ? 3 : TL_LANES, Math.floor((tall - 60) / 27))) : TL_LANES;
    const only = c.crowd === 'all' ? null : highlights(entries, scale, v, { weigh, keep: walled() ? -1 : i, room, lanes: rows });
    const built = walled() ? wallHtml(v, i, only, { wide, tall, scene: !!scene }) : null;
    const marks = built ? built.marks : layout(entries, scale, v, only, room), inView = only || built ? layout(entries, scale, v).length : 0;
    // Beside buildings the rows keep their number, or everything would jump up and down as it goes along.
    const lanes = Math.max(scene ? 3 : 1, ...marks.map((m) => m.lane + 1));
    // Centred on its year, except within a tenth of an end, where half a label would hang off a phone-sized panel. (It was the first
    // and last label wherever they stood, which pushed "400 BC" onto "200 BC".)
    const rule = ticks(scale, v, nowYear()).map((t) => `<span class="tl-tick"${t.x < 0.1 ? ' data-end="a"' : t.x > 0.9 ? ' data-end="b"' : ''} style="left:${pct(t.x)}">${esc(t.label)}</span>`).join('');
    const named = c.look === 'named', beside = named ? roomBeside(marks) : null, kinds = new Set();
    const dots = marks.map((m) => {
      const e = entries[m.i], kind = timeKind(e.item), line = e.item.kind === 'data' ? e.item.line : itemLine(e.item);
      if (kind) kinds.add(kind);
      const cls = `tl-mark tl-${m.brick ? 'brick' : named ? 'pin' : m.shape}${m.fuzzy ? ' tl-fuzzy' : ''}${m.i === i ? ' tl-sel' : ''}`;
      const color = kind ? `;--kl:${kind.light};--kd:${kind.dark}` : '', lane = `;--lane:${m.lane}${color}`;
      const style = m.brick ? `left:${pct(m.brick.left)};width:${pct(m.brick.width)};top:${pct(m.brick.top)};height:${pct(m.brick.height)}`
        : `left:${pct(m.x0)}${!named && m.shape === 'bar' ? `;width:${pct(m.x1 - m.x0)}` : ''}${lane}`;
      const label = `${whenWords(e.item.when)}: ${line}`.slice(0, 200);
      // How long it went on is a strip under its words; the words can be pressed too, and are not said twice to a screen reader.
      const strip = named && m.shape === 'bar' ? `<i class="tl-span${m.fuzzy ? ' tl-fuzzy' : ''}" style="left:${pct(m.x0)};width:${pct(m.x1 - m.x0)}${lane}"></i>` : '';
      const space = beside?.get(m.i) || 0, words = named && space * wide >= WORDS_EM * em
        ? `<span class="tl-words${m.i === i ? ' tl-open' : ''}" data-tl-words="${esc(e.item.id)}" aria-hidden="true"${m.left ? ' data-left' : ''} style="${m.left ? `right:${pct(1 - m.x0)}` : `left:${pct(m.x0)}`};max-width:${pct(space)}${lane}">${esc(markWords(line).slice(0, 120))}</span>` : '';
      return `${strip}<button type="button" class="${cls}" style="${style}" data-bar-wakes data-tl-id="${esc(e.item.id)}" aria-pressed="${m.i === i}" aria-label="${esc(label)}" title="${esc(label)}">${kind?.art || ''}</button>${words}`;
    }).join('');
    const grid = ticks(scale, v, nowYear()).map((t) => `<i class="tl-grid" style="left:${pct(t.x)}"></i>`).join('');
    const key = kinds.size > 1 ? `<p class="tl-key" data-tl-key>${TIME_KINDS.filter((k) => kinds.has(k)).map((k) => `<span style="--kl:${built ? k.brick : k.light};--kd:${built ? k.brick : k.dark}"><i>${k.art}</i>${esc(k.label)}</span>`).join('')}</p>` : '';
    const zoom = Number(row().zoom) || 0;
    // How wide the line is says how many names fit: a landmark's picture and name want about 110 pixels, a letter of a period's about 7.
    const known = c.familiar && !scene ? familiar((y) => (scale.t(y) - v.lo) / (v.hi - v.lo || 1), { room: Math.min(1, 110 / wide), letter: 7 / wide }) : { marks: [], bands: [] };
    const under = known.marks.length || known.bands.length ? `<div class="tl-known" data-tl-known style="--bands:${Math.max(0, ...known.bands.map((b) => b.lane + 1))}">
      ${known.bands.map((b) => `<span class="tl-band" style="left:${pct(b.x0)};width:${pct(b.x1 - b.x0)};--lane:${b.lane}">${esc(b.name)}${b.where ? `, ${esc(b.where)}` : ''}</span>`).join('')}
      ${known.marks.map((m) => `<span class="tl-landmark" style="left:${pct(m.x)}"${m.x < 0.1 ? ' data-end="a"' : m.x > 0.9 ? ' data-end="b"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${m.art}</svg><b>${esc(m.name)}</b><i>${esc(m.when)}</i></span>`).join('')}</div>` : '';
    // (JY 3) a table the import rebuilt and no check has passed since, said under the line when the line shows data
    let unchecked = '';
    if (srcNow() === 'data') { try { const v2 = getData(); unchecked = [v2?.more, uncheckedWords(v2)].filter(Boolean).join(' '); } catch { unchecked = ''; } }
    mount.innerHTML = `<div class="tl" data-tl data-tl-scale="${scale.kind}" data-tl-look="${built ? 'bricks' : named ? 'named' : 'small'}"${scene ? ' data-tl-street' : ''}>
      ${scene}${built ? `<div class="tl-line tl-wall" data-tl-line><div class="tl-built" style="aspect-ratio:${built.ratio}"><div aria-hidden="true">${built.svg}</div>${dots}${built.flag}</div><div class="tl-rule">${rule}</div></div>`
    : `<div class="tl-line" data-tl-line style="--lanes:${lanes}"><div class="tl-axis"></div><div class="tl-goes">${grid}${dots}<div class="tl-rule">${rule}</div></div></div>`}
      ${scale.kind === 'recent' ? '<p class="tl-unit" data-tl-unit>Years ago</p>' : ''}
      ${only && marks.length < inView ? `<p class="tl-unit" data-tl-more>Showing ${marks.length} of ${inView}. Zoom in for more.</p>` : ''}
      ${key}
      ${scene ? `<p class="tl-unit" data-tl-says>${esc(street.STREETS.find((s) => s.place === past().choice().place).says)}</p>` : ''}
      ${under}
      ${unchecked ? `<p class="tl-unit" data-tl-unchecked>${esc(unchecked)}</p>` : ''}
      <div class="tl-card" aria-live="polite" data-tl-card>${i < 0 ? (past() ? '<p class="tl-one">The one that is open has no date yet.</p>' : '') : past() ? `<p class="tl-one" data-tl-one><b>${esc(whenWords(entries[i].item.when))}</b> ${esc(oneLine(entries[i].item))}</p>` : entries[i].item.kind === 'data' ? dataCardHtml(entries[i].item) : cardHtml(entries[i].item, { showSource: c.showSource })}</div>
      <div class="tl-buttons" data-bar-has>
        <button type="button" data-tl-act="prev" data-bar="An earlier date" data-bar-key="prev" data-bar-does="prev"${i > 0 ? '' : ' disabled'}>Earlier</button>
        <button type="button" data-tl-act="next" data-bar="A later date" data-bar-key="next" data-bar-does="next"${i < entries.length - 1 ? '' : ' disabled'}>Later</button>
        <button type="button" data-tl-act="in" data-bar data-bar-key="in"${zoom < TL_ZOOM_MAX ? '' : ' disabled'}>Zoom in</button>
        <button type="button" data-tl-act="out" data-bar data-bar-key="out"${zoom > 0 ? '' : ' disabled'}>Zoom out</button>
        <button type="button" data-tl-act="say" data-bar data-bar-key="say">Read it</button>
      </div></div>`;
    apart();
    fit(`${drawnAt} ${c.look}`);
    glide(v);
  }
  // WHAT A SMALL PANEL DOES WITHOUT: the landmarks first, then the list of signs, when the open one's words or the buttons would be cut off. Measured as
  // drawn, because it goes by what else is there (a panel whose buttons are on the bar has room for the list). What was left out stays out
  // until the size or the look changes, or it would all jump as the words get longer and shorter from one to the next.
  const without = { at: '', parts: new Set() };
  function fit(at) {
    if (without.at !== at) { without.at = at; without.parts.clear(); }
    const box = mount.firstElementChild, card = mount.querySelector('.tl-one')?.parentElement;
    const houses = mount.querySelector('.tl-street');
    const over = () => box.clientHeight > 0 && ((houses?.clientHeight > 0 && houses.clientHeight < box.clientHeight * 0.3) || box.scrollHeight > box.clientHeight + 1 || (card && card.scrollHeight > card.clientHeight + 1));
    for (const name of ['.tl-known', '.tl-key']) {
      const el = mount.querySelector(name);
      if (el && (without.parts.has(name) || over())) { without.parts.add(name); el.hidden = true; }
    }
  }
  /** The castle wall: its picture, a mark for each brick that is something, and a flag at the one that is open; or null until the bricks are here. */
  function wallHtml(v, i, only, { wide, tall, scene }) {
    if (!wall) { wall = 'asked'; import('../time_wall.js').then((m) => { wall = m; if (!torn) render(); }, (err) => console.warn('timeline: the wall', err)); }
    if (!wall.wallSize) return null;
    // Under buildings it is a low wall with no towers, which would stand in front of them. Alone it has a little under half of the panel: the card needs the rest.
    const size = { ...wall.wallSize(wide * 0.96, tall * (scene ? 0.2 : 0.42), { towers: !scene, most: scene ? 3 : 5 }), colourOf: (k) => timeKind(entries[k].item)?.brick || '#e8e2d2' };
    const all = new Map(layout(entries, scale, v).map((m) => [m.i, m])), best = only ? [...only] : [...all.keys()];
    if (i >= 0 && !best.includes(i)) best.push(i);
    const at = wall.placeBricks(best.map((k) => all.get(k)).filter(Boolean), { ...size, open: i });
    const marks = [...at].sort((p, q) => p[0] - q[0]).map(([k, p]) => ({ ...all.get(k), brick: wall.brickFace(p, size) }));
    const mine = at.get(i) && wall.brickFace(at.get(i), size), x = mine ? mine.left + mine.width / 2 : 0, box = wall.wallBox(size);
    const flag = mine && !scene ? `<b class="tl-sign tl-flag" style="left:${pct(x)}"${x < 0.15 ? ' data-end="a"' : x > 0.85 ? ' data-end="b"' : ''}>${esc(whenWords(entries[i].item.when))}</b>` : '';
    return { svg: wall.wallSvg(at, size), marks, flag, ratio: `${box.w}/${box.h.toFixed(1)}` };
  }
  /** The buildings of the place and time that is chosen, and a sign at the year that is open; or '' when there are none. */
  function streetHtml(v, i) {
    const h = past(), choice = h?.choice();
    if (!cfg().street || !choice?.place || scale.kind !== 'even') return '';
    if (!street) { street = 'asked'; import('../time_street.js').then((m) => { street = m; if (!torn) render(); }, (err) => console.warn('timeline: the street', err)); }
    const s = street.streetFor?.(choice, v.lo, v.hi);
    if (!s) return '';
    const wide = mount.clientWidth || 600, tall = mount.clientHeight || 400, span = v.hi - v.lo;
    const pics = Object.fromEntries(s.row.map((id) => [id, street.streetPicture(s, id)])), all = Object.values(pics);
    // The tallest is a little over a quarter of the panel, so there is sky over it for the sign. They stand about their own width apart, so each is seen and no gap is left.
    const unit = (tall * 0.27) / Math.max(...all.map((p) => p.h)), apartPx = (all.reduce((n, p) => n + p.w, 0) / all.length) * unit;
    const lo = seen && seen.hi - seen.lo === span ? Math.min(seen.lo, v.lo) : v.lo;       // those going out are there until they are out
    const stand = street.streetAlong(s, Math.max(lo, v.lo - span), v.hi, (apartPx / wide) * span).map(({ id, x, n }) => {
      const p = pics[id], at = (Math.max(lo, v.lo - span) + x * (v.hi - Math.max(lo, v.lo - span)) - v.lo) / span;
      return `<img src="${p.url}" alt="" style="left:${pct(at)};width:${Math.round(p.w * unit)}px;height:${Math.round(p.h * unit)}px;z-index:${n % 2}">`;
    }).join('');
    const at = i >= 0 ? (scale.t(entries[i].a) - v.lo) / span : -1;
    return `<div class="tl-street" data-tl-scene><div class="tl-goes">${stand}</div>${at >= 0 && at <= 1 ? `<b class="tl-sign" style="left:${pct(at)}"${at < 0.15 ? ' data-end="a"' : at > 0.85 ? ' data-end="b"' : ''}>${esc(whenWords(entries[i].item.when))}</b>` : ''}</div>`;
  }
  /** Go along from where the line was, while it scrolls by itself. Nothing moves when the screen or the device is set to less movement. */
  function glide(v) {
    const was = seen; seen = { ...v, kind: scale.kind };
    const span = v.hi - v.lo;
    if (!was || !scrolling() || was.kind !== scale.kind || Math.abs((was.hi - was.lo) / span - 1) > 1e-6 || still()) return;
    const by = (v.lo - was.lo) / span;
    if (!by || Math.abs(by) > 1.5) return;             // too far to be followed: it is simply there
    for (const el of mount.querySelectorAll('.tl-goes')) {
      el.parentElement.setAttribute('data-tl-glide', '');
      const a = el.animate?.([{ transform: `translateX(${by * 100}%)` }, { transform: 'none' }], { duration: GLIDE_MS, easing: 'ease-in-out' });
      a?.finished.then(() => el.parentElement?.removeAttribute('data-tl-glide'), () => {});
    }
  }
  /** On a phone two labels of the ruler can land on each other ("1 billion" and "10 million"): one of them is hidden then, never an end's
   *  before one between. Measured as drawn, because the size of the words goes by the panel. */
  function apart() {
    const all = [...mount.querySelectorAll('.tl-tick')], kept = [];
    for (const el of all) el.style.visibility = '';
    for (const el of [all.at(-1), all[0], ...all.slice(1, -1).reverse()].filter((x, i, l) => x && l.indexOf(x) === i)) {
      const r = el.getBoundingClientRect(), gap = r.height / 3;      // about a space between words
      if (r.width && kept.some((k) => r.left < k.right + gap && r.right + gap > k.left)) el.style.visibility = 'hidden'; else kept.push(r);
    }
  }
  function choose(i, { follow = true, pressed = false } = {}) {
    if (i < 0 || i >= entries.length) return false;
    const e = entries[i];
    const patch = { sel: e.item.id };
    if (follow) {
      const v = view();
      const m = mid(e);
      if (m < v.lo || m > v.hi) patch.center = m;
    }
    place(patch, e);
    past()?.touch(); past()?.open(e.item.id);
    render();
    read(pressed ? e.item : null);
    try { onChoose(e); } catch (err) { console.error('timeline: onChoose', err); }
    if (cfg().readAloud) sayNow();
    return true;
  }
  // A POINT FOR ONE OPENED BY A PRESS, by the rule of the Did you know panel (fact_points.js): once for each. One that
  // came from a link, a shuffle, or another panel ends the wait. A line of somebody's own data is never a fact, and never in the points' log.
  let reading = null;
  function read(item) {
    reading = item && item.kind !== 'data' ? item.id : null;
    if (reading) facts?.opened(item); else facts?.closed();
  }
  function sayNow() { const i = selIndex(); if (i >= 0) { try { say(entries[i].item.kind === 'data' ? dataCardWords(entries[i].item) : cardWords(entries[i].item)); } catch (err) { console.error('timeline: say', err); } } }
  function zoomBy(d) {
    const z = Math.max(0, Math.min(TL_ZOOM_MAX, (Number(row().zoom) || 0) + d));
    const i = selIndex();
    state?.set?.({ zoom: z });
    place({ center: i >= 0 ? mid(entries[i]) : null }, entries[i]);
    render();
  }
  /** The item nearest a year (an earlier one wins a tie). */
  function goYear(y) {
    if (!Number.isFinite(y) || !entries.length) return false;
    let best = 0, bd = Infinity;
    entries.forEach((e, i) => { const d = y < e.a ? e.a - y : y > e.b ? y - e.b : 0; if (d < bd) { bd = d; best = i; } });
    return choose(best);
  }
  const step = (d) => choose(selIndex() + d, { pressed: true });
  function sayPressed() { const i = selIndex(); if (i >= 0) read(entries[i].item); sayNow(); }
  const onClick = (ev) => {
    const mark = ev.target?.closest?.('[data-tl-id],[data-tl-words]');
    if (mark) { choose(entries.findIndex((e) => e.item.id === (mark.getAttribute('data-tl-id') || mark.getAttribute('data-tl-words'))), { follow: false, pressed: true }); return; }
    const b = ev.target?.closest?.('[data-tl-act]');
    if (!b || b.disabled) return;
    past()?.touch();
    const act = b.getAttribute('data-tl-act');
    if (act === 'next') step(1); else if (act === 'prev') step(-1);
    else if (act === 'in') zoomBy(1); else if (act === 'out') zoomBy(-1); else if (act === 'say') sayPressed();
  };
  mount?.addEventListener?.('click', onClick);
  render();
  Promise.resolve().then(() => getIndex()).then((ix) => {
    if (torn) return; index = ix; recompute(); render();
    const i = selIndex(); if (i >= 0) { try { onChoose(entries[i]); } catch { /* a listener's problem */ } }
  }, () => { if (torn) return; index = { items: [] }; recompute(); render(); });
  // Drawn again only when some were left out, or the count could not have changed which.
  Promise.resolve().then(getWeights).then((w) => { if (torn || typeof w !== 'function') return; weigh = w; if (mount?.querySelector?.('[data-tl-more]')) render(); }, () => {});
  forgetData();
  // The settings can arrive after the panel opens (a screen draws its last copy first).
  const offForget = state?.subscribe?.(() => forgetData());
  return {
    next: () => step(1), prev: () => step(-1), say: sayPressed, zoomIn: () => zoomBy(1),
    zoomOut: () => zoomBy(-1), goYear,
    refresh() {
      recompute();
      if (reading && entries[selIndex()]?.item.id !== reading) read(null);
      // Opened in another panel: the view follows it there, as it does for a step here.
      const i = past() ? selIndex() : -1;
      if (i >= 0 && !scrolling()) { const v = view(), m = mid(entries[i]); if (m < v.lo || m > v.hi) place({ center: m }, entries[i]); }
      render();
    },
    /** The panel changed size: how many landmarks and words fit is worked out again. */
    sized() { const w = mount?.clientWidth || 0; if (w && (`${w} ${mount.clientHeight || 0}` !== drawnAt || mount.querySelector('[data-tl-scene]'))) render(); else if (w) apart(); },
    current: () => entries[selIndex()] || null, size: () => entries.length, scaleKind: () => scale.kind,
    destroy() { torn = true; try { offForget?.(); } catch { /* gone */ } mount?.removeEventListener?.('click', onClick); },
  };
}

registerModule(
  { type: TL_TYPE, title: 'Timeline', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'Every dated fact, quote and word on one line through time, from the beginning of the universe to now; or the data chosen in a Data manager panel, or both. Step through them, or zoom in.',
    ports: TL_PORTS, settings: TL_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let panel = null;
    let facts = null;
    let ports = null;
    const words = createWordLevel({ makeState: ctx.makeState, who: ctx });
    let offWords = () => {};
    let offHub = () => {};
    let offPast = () => {};
    let offShuffle = () => {};
    // No `moves`: next, back and select work the line at once here, so there is no light to show on a button.
    const bar = createMarkedButtons(ctx, { picked: true });
    return {
      ...bar.impl,
      init() {
        ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: TL_PORTS } });
        words.load().then(() => panel?.refresh());
        let was = words.get();
        offWords = words.subscribe(() => { const now = words.get(); if (now !== was) { was = now; panel?.refresh(); } });
        const past = ctx.historyHub || historyHub();
        facts = createFactPoints({ makeEvents: ctx.makeEvents, bus,
          kindOf: (it) => (tlConfig(state.get?.() || {}).source === 'history' ? readingOf(it, past.choice()) : readingKind(areasOf(it))) });
        panel = mountTimeline(mount, { facts, still: () => prefersStill() || ['still', 'light'].includes(ctx.sceneMotion?.()), getIndex: sharedResearch, getHistory: () => past, state, wordsAllowed: () => words.get(),
          say: (text) => { if (ctx.output?.say) ctx.output.say(text, { source: TL_TYPE }); },
          onChoose: (e) => { ports?.emit('year', whenYear(e.item.when.from)); ports?.emit('item', e.item.kind === 'data' ? e.item.line : itemLine(e.item)); } });
        bar.attach(mount); bar.set(state.get?.());
        // The chosen data changes when the Data manager's ticks do: the line follows (only when it shows data).
        offHub = (ctx.dataHub || dataHub()).subscribe(() => { if (tlConfig(state.get?.() || {}).source !== 'research') panel?.refresh(); });
        const follow = () => { if (tlConfig(state.get?.() || {}).source === 'history') { if (past.status() !== 'ready' && past.status() !== 'loading') past.start(sharedResearch, dayNumber(new Date()), shownLog(ctx)); panel?.refresh(); } };
        offPast = past.subscribe(follow);
        offShuffle = tellShuffle(past, () => { if (tlConfig(state.get?.() || {}).source === 'history') ctx.rootBus?.publish?.(SHELL_SHUFFLE_CHANGED, { id: ctx.instanceId }); });
        follow();
        ports.on('goto', (y) => panel?.goYear(y));
        bus.subscribe(`${TL_TYPE}/next`, () => panel?.next());
        bus.subscribe(`${TL_TYPE}/prev`, () => panel?.prev());
        bus.subscribe(`${TL_TYPE}/select`, () => panel?.say());
        // A settings change (not the choice or the zoom) recomputes the list.
        const key = (s) => { const c = tlConfig(s || {}); return JSON.stringify(Object.keys(TL_DEFAULTS).map((k) => c[k])); };
        let last = key(state.get?.());
        state.subscribe?.((s) => { bar.set(s || {}); const now = key(s); if (now !== last) { last = now; panel?.refresh(); follow(); } });
      },
      onResize() { panel?.sized(); },
      /** Shuffle on the bar, when this is the history one (shell_verbs.js SHELL_SHUFFLE). */
      shuffle: () => (tlConfig(state.get?.() || {}).source === 'history' ? shuffleOn(ctx.historyHub || historyHub()) : null),
      onHide() { facts?.closed(); state.flush?.(); },
      destroy() {
        bar.destroy();
        try { panel?.destroy(); } catch { /* gone */ } panel = null;
        facts?.destroy(); facts = null;
        try { ports?.dispose(); } catch { /* gone */ } ports = null;
        try { offWords(); } catch { /* gone */ } try { words.destroy(); } catch { /* gone */ }
        try { offHub(); } catch { /* gone */ } try { offPast(); } catch { /* gone */ } try { offShuffle(); } catch { /* gone */ }
      },
      __probe: () => ({ size: panel?.size?.() || 0, current: panel?.current?.()?.item.id || null, scale: panel?.scaleKind?.() || null }),
    };
  },
);
