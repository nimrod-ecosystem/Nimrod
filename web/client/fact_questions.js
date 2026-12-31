// fact_questions.js — TRIVIA QUESTIONS FROM WHAT SOMEBODY HAS READ. Pure: no DOM, no network.
//
// Mike, 2026-12-30: "once it knows you've read that thing, it could take it and put it into your questions for trivia. I wouldn't do that
// for things that just happen when you're like idling in the screen".
//
// WHAT WAS READ is the points' own record: fact_points.js marks each one it pays `fact:<id>`, and pays only for one opened by a press.
// CHECKED FIRST: Did you know's list of cards shown (shown.js) would have been the other record, and it holds the ones that came by themselves.
//
// *** NOTHING IS WRITTEN HERE THAT WAS NOT CHECKED. *** A question is the checked line itself with one piece taken out, and the wrong answers
// are other years, other words in the same list, or other people quoted there. So only these can be asked:
//   a fact with the year it is about in its words, once: "In ____ Venice opened a hospital..."
//   a word whose meaning does not say the word
//   a quote whose words do not name who said it
// And first, when there is one, a pack's own checked question about the same entry (`about`, packs.js; 2026-12-31).
// AGAINST leaving the rest out: most facts have no year, and a better question could be written for each. FOR: that is a question somebody
// has to check, one by one, as the packs' are; a machine's guess at a wrong answer can turn out to be right.

import { mixedOrder } from './mixed_order.js';
import { difficultyLevel } from './packs.js';

export const READ_SUBJECT = 'What you have read';
const TAG = /^fact:(.+)$/;

/** The ids of what was opened and read, from the points, the newest first. PURE. */
export function readIds(events) {
  const out = new Set();
  for (const e of [...(events || [])].reverse()) for (const t of Array.isArray(e?.data?.tags) ? e.data.tags : []) { const m = TAG.exec(t); if (m) out.add(m[1]); }
  return [...out];
}

const WRONG = 3;      // four answers in all, as the packs have
/** Three wrong years. Spread by how long ago it was, an eighth of the way back and at least 6 years: 1998 against 1992 is a fair question,
 *  1423 against 1429 is not. Picked from both sides, so the right one is not always in the middle; none is still to come. PURE. */
export function wrongYears(year, id, text = '', thisYear = new Date().getFullYear()) {
  const step = Math.max(6, Math.round((thisYear - year) / 8));
  const sides = mixedOrder(id, [-2, -1, 1, 2]), more = [-3, -4, -5];
  return [...sides, ...more].map((n) => year + n * step).filter((y) => y > 0 && y <= thisYear && !text.includes(String(y))).slice(0, WRONG).map(String);
}

function yearQuestion(item, thisYear) {
  const w = item.when;
  if (!w || !['year', 'month', 'day'].includes(w.precision) || !/^[1-9]\d{3}(?!\d)/.test(String(w.from))) return null;
  const year = String(w.from).slice(0, 4);
  // Once in the words, and a year by itself: not "the 1920s", not "1,920", not half of "1914-1918".
  if (item.text.split(year).length !== 2 || !new RegExp(`(^|[\\s(])${year}(?=[\\s.,;:)?!]|$)(?!,\\d)`).test(item.text)) return null;
  const wrong = wrongYears(Number(year), item.id, item.text, thisYear);
  return wrong.length < WRONG ? null : { question: `Which year is missing? ${item.text.replace(year, '____')}`, answer: year, wrong };
}
function others(item, items, name, fits) {
  const mine = String(name(item)).toLowerCase();
  const list = [...new Set(items.filter((x) => x.id !== item.id && fits(x)).map(name))].filter((n) => n && String(n).toLowerCase() !== mine);
  return mixedOrder(item.id, list).slice(0, WRONG);
}
function wordQuestion(item, items) {
  if (!item.word || !item.definition || item.definition.toLowerCase().includes(item.word.toLowerCase())) return null;
  const wrong = others(item, items, (x) => x.word, (x) => x.kind === 'word' && x.partOfSpeech === item.partOfSpeech && x.level === item.level && x.definition !== item.definition);
  return wrong.length < WRONG ? null : { question: `Which word means this? ${item.definition}`, answer: item.word, wrong };
}
function quoteQuestion(item, items) {
  if (!item.speaker || /unknown|anonymous/i.test(item.speaker)) return null;
  const said = item.text.toLowerCase();
  if (item.speaker.toLowerCase().split(/[^\p{L}]+/u).some((p) => p.length > 3 && said.includes(p))) return null;
  // Characters beside characters and people beside people: one "(voiced by ...)" among three plain names gives the answer away.
  const character = (x) => /\((played|voiced) by/i.test(x.speaker || '');
  const wrong = others(item, items, (x) => x.speaker, (x) => x.kind === 'quote' && !/unknown|anonymous/i.test(x.speaker || '') && character(x) === character(item));
  return wrong.length < WRONG ? null : { question: `Who said this? “${item.text}”`, answer: item.speaker, wrong };
}

/** One line as a question in Trivia's own shape, or null when it has nothing to ask. `items`: what may be shown. PURE. */
export function questionFrom(item, items, { thisYear } = {}) {
  const q = item?.kind === 'fact' ? yearQuestion(item, thisYear) : item?.kind === 'word' ? wordQuestion(item, items) : item?.kind === 'quote' ? quoteQuestion(item, items) : null;
  if (!q) return null;
  return { ...q, category: READ_SUBJECT, level: difficultyLevel(item.difficulty) || 1, readId: item.id,
    ...(item.kind === 'fact' ? { explain: item.text } : {}), ...(item.sources?.length ? { sources: item.sources } : {}) };
}

/** Every question there is from what was read, the newest read first. `items`: what may be shown (research_index.js `find`). `asked`: the
 *  game's own questions; those about an entry come before the one made from its words, because somebody wrote and checked them. Each entry
 *  gives its first before any gives its second, so one card is not asked about over and over. PURE. */
export function questionsFromRead(events, items, { asked = [], ...opts } = {}) {
  const by = new Map((items || []).map((x) => [x.id, x])), about = new Map();
  for (const q of asked) if (q?.about) about.set(q.about, [...(about.get(q.about) || []), q]);
  const each = readIds(events).filter((id) => by.has(id)).map((id) => [...(about.get(id) || []), questionFrom(by.get(id), items, opts)].filter(Boolean));
  return Array.from({ length: Math.max(0, ...each.map((l) => l.length)) }, (_, n) => each.map((l) => l[n]).filter(Boolean)).flat();
}
