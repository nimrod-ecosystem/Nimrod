// clues.js — A WORD AND A CLUE FOR IT, OUT OF THE POOLS THE SITE ALREADY HAS (row 2.712, note KY 3).
//
// Mike, 2026-12-22: "I think we can just add crosswords to our own using all of our word pools already." The rule from the
// note: a clue is a pool's own definition or a trivia question, and none is written here. Three pools feed it:
//   * MEANINGS: the researched words packs (shared_words.js). Most of those sentences use the word itself ("A jacket goes over
//     your other clothes"), so the word is blanked out of its own meaning ("A ____ goes over your other clothes").
//   * TRIVIA: the question packs (pack_library.js), where the right answer is one plain word that fits a grid.
//   * THE DICTIONARY (row 2.745): crossword_clues/<level>.json, web/tools/crossword_clues.py, for the levels above easy.
// Crossword uses all three; Word builder's jumble uses the meanings. A topic is a trivia pack's own ("nature"), read from the pack
// list, so a pack added later (`trivia_<topic>_<easy|medium|hard>`) is a topic here with nothing to change in this file.
//
// PURE but for `loadTrivia`, which fetches packs.

import { datesInText } from './date_words.js';
import { loadPack, difficultyLevel, itemSources } from './packs.js';
import { packsFor } from './pack_library.js';

export const BLANK = '____';
/** As it should be said: a voice reads underscores as nothing, or as "underscore" four times. */
export const spokenClue = (clue) => String(clue || '').split(BLANK).join('blank');

// THE LONGEST CLUE, ARGUED: the clue is the biggest print on the panel and shares it with the grid. 110 characters is about
// three lines of it on a small screen (960 by 540). It keeps 9 in 10 of the usable trivia questions (counted 2026-12-22).
export const CLUE_MAX = 110;
// Three letters is the shortest word a crossword takes by custom; two-letter ones are nearly all joining words.
export const WORD_MIN = 3;

const plain = (w) => /^[a-z]+$/.test(w);

// The common words whose other form is a different word: "You stand on your feet" gives FOOT away.
const ODD_FORMS = { foot: 'feet', tooth: 'teeth', man: 'men', woman: 'women', child: 'children', mouse: 'mice', person: 'people', eat: 'ate|eaten' };

/** The word, and its everyday endings (jackets, tired, arranging, puppies), as one pattern. */
function forms(word) {
  if (Object.hasOwn(ODD_FORMS, word)) return `(?:${word}(?:s|ing)?|${ODD_FORMS[word]})`;
  const last = word.slice(-1);
  if (last === 'e') return `${word.slice(0, -1)}(?:e(?:s|d|r|rs|st|ly)?|ing)`;
  if (last === 'y') return `(?:${word}(?:s|ing|ed|er)?|${word.slice(0, -1)}(?:ies|ied|ier|iest|ily))`;
  return `${word}(?:${last}?(?:ed|ing|er|ers|est)|s|es|ly)?`;
}
/** Does this text give the word away? */
export const givesAway = (text, word) => new RegExp(`\\b${forms(word)}\\b`, 'i').test(text);
/** The text with the word (and its everyday endings) blanked out. */
export const blankOut = (text, word) => String(text || '').replace(new RegExp(`\\b${forms(word)}\\b`, 'gi'), BLANK);

/** A meaning as a clue, or '' when it cannot be one. The first sentence alone when the whole is too long to print large. */
export function clueFromMeaning(word, definition) {
  let text = blankOut(definition, word).trim();
  if (text.length > CLUE_MAX) text = (/^.*?[.!?](?=\s|$)/.exec(text) || [''])[0];
  // Fewer than three words besides the blanks says nothing about the word.
  const left = text.split(BLANK).join(' ').match(/[a-z]+/gi) || [];
  return text.length <= CLUE_MAX && left.length >= 3 ? text : '';
}

/** The meanings pool: `Map(word -> { definition, level })` from shared_words.js, as `[{ word, clue, level, kind, credit }]`. */
export function meaningClues(map) {
  const out = [];
  for (const e of map.values()) {
    const clue = e.word.length >= WORD_MIN ? clueFromMeaning(e.word, e.definition) : '';
    if (clue) out.push({ word: e.word, clue, level: e.level || 1, kind: 'meaning', ...(e.credit ? { credit: e.credit } : {}) });
  }
  return out;
}

// A question that only makes sense beside its picture or its list of answers is no clue ("Which of these", "What is shown").
const NEEDS_MORE = /\b(these|following|this|shown|image|picture|photo)\b/i;

/** Trivia pack items whose right answer is one plain word, as clues. The levels are packs.js's (very easy 1 to hard 4). */
export function triviaClues(items) {
  const out = [];
  for (const it of items || []) {
    const word = String(it?.correct || '').toLowerCase();
    const clue = String(it?.question || '').trim();
    if (!plain(word) || word.length < WORD_MIN || !clue || clue.length > CLUE_MAX) continue;
    if (it.afterReading || it.picture || it.needsPicture || it.spell || NEEDS_MORE.test(clue) || givesAway(clue, word)) continue;
    const from = itemSources(it.source)[0];
    out.push({ word, clue: datesInText(clue), level: difficultyLevel(it.difficulty) || 1, kind: 'trivia', ...(from?.title ? { from: from.title } : {}) });
  }
  return out;
}

/** The levels the dictionary has clues for, and where each file's words sit. Easy has the plain meanings above instead. */
export const DICTIONARY_LEVELS = Object.freeze(['medium', 'hard', 'expert']);
// Its licence (CC BY 4.0) asks to be named; the crossword does it once the word is found, as with a trivia page.
const DICTIONARY_FROM = 'Open English WordNet 2025 (CC BY 4.0)';
const dictionary = new Map();   // level -> promise: fetched once a page, and only the level being played (about 100 to 200 KB sent)
/** The dictionary's clues for one level, or [] when it has none or cannot be read. */
export function dictionaryClues(level, { read = readDictionary } = {}) {
  if (!DICTIONARY_LEVELS.includes(level)) return Promise.resolve([]);
  if (!dictionary.has(level)) {
    dictionary.set(level, read(level).then((words) => Object.entries(words).map(([word, clue]) => ({ word, clue, level, kind: 'dictionary', from: DICTIONARY_FROM })))
      .catch((err) => { dictionary.delete(level); console.error('clues: dictionary', err); return []; }));
  }
  return dictionary.get(level);
}
async function readDictionary(level) {
  const r = await fetch(new URL(`./crossword_clues/${level}.json`, import.meta.url).href);
  if (!r.ok) throw new Error(`crossword_clues ${level}: ${r.status}`);
  return r.json();
}

const TOPIC_PACK = /^trivia_(.+)_(easy|medium|hard)$/;
/** The trivia topics there are packs for, from the pack list: `[{ id: 'nature', label: 'Nature' }]`. */
export function triviaTopics(packs = packsFor('trivia')) {
  const out = new Map();
  for (const p of packs) {
    const m = TOPIC_PACK.exec(p.id);
    if (m && !out.has(m[1])) out.set(m[1], { id: m[1], label: p.label.replace(/ trivia \(.*$/i, '') });
  }
  return [...out.values()];
}

const kept = new Map();   // pack address -> promise of its clues: each pack is fetched once per page
/** The clues of these topics' packs. A pack that cannot be read is left out, so one bad file does not stop a game. */
export async function loadTrivia(topics, { load = loadPack } = {}) {
  const urls = packsFor('trivia').filter((p) => topics.includes(TOPIC_PACK.exec(p.id)?.[1])).map((p) => p.url);
  const lists = await Promise.all(urls.map((url) => {
    if (!kept.has(url)) {
      kept.set(url, load(url).then((pack) => triviaClues(pack.items)).catch((err) => {
        kept.delete(url);   // asked for again next time: the network may be back
        console.error('clues: pack', err);
        return [];
      }));
    }
    return kept.get(url);
  }));
  return lists.flat();
}
