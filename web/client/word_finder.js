// word_finder.js — FINDING THE WORD THAT WILL NOT COME: from what somebody remembers about it to the words it may be. No DOM.
// The panel is modules/word_finder.js.
//
// TWO PLACES TO LOOK. The everyday list (word_finder_words.js) is searched at once and answers most of what a day asks for.
// The dictionary (meanings/, Open English WordNet 2025, the one Word Hands shows) is several megabytes, so it is read only when
// somebody asks for it or the everyday list has nothing; with a first letter known, one letter's file is enough.
//
// NO AI. FOR one: it would understand an odd description better. AGAINST, and it wins here: a word is wanted this second, with no
// internet and no credits, and what somebody cannot remember is theirs, so it stays on this screen.

import { EVERYDAY, GROUPS } from './word_finder_words.js';
import { heldBack } from './word_filter.js';
import { readFile } from './word_meaning.js';

export { EVERYDAY, GROUPS };
export const LETTERS = Object.freeze([...'abcdefghijklmnopqrstuvwxyz']);
export const OEWN_CREDIT = 'Meanings from Open English WordNet 2025, CC BY 4.0';

// Words that say nothing about WHICH word is wanted. "Something you use to..." is how everybody starts.
const EMPTY = new Set(('a an the of to and or in on at for with by from is are was be been am it its that this these those which who whom whose '
  + 'what when where why how you your i my me we us they them their he him his she her as if so not no do does did done has have had can '
  + 'cannot could would will may might must some something somebody someone anybody thing things thingy stuff kind sort type used use '
  + 'using uses like one ones than then there here etc especially usually often sometimes also into out up over other any all more '
  + 'most such make makes made get gets got just very really called call know word think thinking person people place m s t re ll ve d '
  + 'don doesn isn can couldn wouldn when while about around off down between each every because until').split(' '));

const ODD = Object.freeze({ teeth: 'tooth', feet: 'foot', mice: 'mouse', men: 'man', women: 'woman', children: 'child', kids: 'child',
  kid: 'child', leaves: 'leaf', knives: 'knife', ate: 'eat', flew: 'fly', wore: 'wear', cars: 'car', automobile: 'car', grey: 'gray',
  colour: 'color', tv: 'television', telly: 'television', bugs: 'bug', movies: 'movie', cookies: 'cookie', pies: 'pie', ties: 'tie' });

/** One word cut down so "holds", "holding" and "hold" match. Crude on purpose: both sides are cut the same way. PURE. */
export function root(word) {
  let w = ODD[word] || word;
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  for (const end of ['ing', 'ed']) {
    if (w.length > end.length + 2 && w.endsWith(end)) {
      let b = w.slice(0, -end.length);
      if (!/[aeiouy]/.test(b)) continue;                                     // "ring", "red", "bring"
      if (b.length > 3 && b.at(-1) === b.at(-2) && !'ls'.includes(b.at(-1))) b = b.slice(0, -1);
      return b.length > 3 ? b.replace(/e$/, '') : b;
    }
  }
  if (w.length > 4 && /(s|x|z|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  return w.length > 3 ? w.replace(/e$/, '') : w;
}
const wordsIn = (text) => String(text || '').toLowerCase().replace(/[’']/g, ' ').match(/[a-z]+/g) || [];
const partsOf = (text) => [...new Set(wordsIn(text).filter((w) => !EMPTY.has(w)).map(root))];

// ---- what somebody said ------------------------------------------------------------------------------------------
const LETTER_NAMES = Object.freeze({ ay: 'a', eh: 'a', be: 'b', bee: 'b', see: 'c', sea: 'c', dee: 'd', ee: 'e', ef: 'f', eff: 'f', gee: 'g',
  aitch: 'h', eye: 'i', jay: 'j', kay: 'k', el: 'l', em: 'm', en: 'n', oh: 'o', pee: 'p', pea: 'p', cue: 'q', queue: 'q', are: 'r', ess: 's',
  tea: 't', tee: 't', you: 'u', vee: 'v', ex: 'x', why: 'y', zee: 'z', zed: 'z' });
const COUNTS = Object.freeze({ two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 });
export const LENGTH_MIN = 2, LENGTH_MAX = 14;

/**
 * The letter and the length, taken out of the words: "you sleep in it, it starts with a T, four letters" gives
 * `{ text: 'you sleep in it', first: 't', length: 4 }`. '' and 0 = not said. PURE.
 */
export function readHint(said) {
  let text = ` ${String(said || '').toLowerCase().replace(/[’]/g, "'")} `;
  let first = '', length = 0;
  text = text.replace(/\b(?:(?:it|that|which|and|the word|i think it|i think)\s+)?(?:starts?|starting|begins?|beginning)\s+with\s+(?:the letter\s+|an?\s+(?=[a-z]+\b))?([a-z]+)\b/, (all, l) => {
    const got = l.length === 1 ? l : LETTER_NAMES[l];
    if (!got) return all;
    first = got;
    return ' ';
  });
  text = text.replace(/\b(?:(?:it'?s|it|has|is|about|and|with)\s+)*(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)[\s-]+letters?(?:\s+(?:long|word))?\b/, (all, n) => {
    const k = COUNTS[n] || Number(n);
    if (k < LENGTH_MIN || k > LENGTH_MAX) return all;
    length = k;
    return ' ';
  });
  return { text: text.replace(/\s+/g, ' ').replace(/^[\s,.;]+|[\s,;]+$/g, ''), first, length };
}
/** The letters in a word or a name of several words ("can opener": 9). PURE. */
export const lettersIn = (word) => String(word).replace(/[^a-z]/gi, '').length;
const fits = (word, { first = '', length = 0 }) => (!first || word[0] === first) && (!length || lettersIn(word) === length);

// ---- searching ---------------------------------------------------------------------------------------------------
/** An index over `{ word, meaning, cues?, ease? }`. `ease` 0 to 1: how likely anybody is to be looking for it. PURE. */
export function buildIndex(entries) {
  const at = new Map();
  const rows = entries.map((e, i) => {
    const main = partsOf(e.meaning), cues = partsOf(e.cues || '').filter((p) => !main.includes(p));
    for (const p of main) { if (!at.has(p)) at.set(p, []); at.get(p).push([i, 1]); }
    // A cue is written to be matched, so it counts nearly as much as the meaning.
    for (const p of cues) { if (!at.has(p)) at.set(p, []); at.get(p).push([i, 0.9]); }
    return { e, size: main.length };
  });
  return { at, rows, rare: (p) => Math.log(1 + rows.length / (1 + (at.get(p)?.length || 0))) };
}

// "The person who ..." asks for a person: a plumber before a pipe.
const ASKS_PERSON = /\b(person|people|someone|somebody|man|woman|guy|lady|doctor|worker|one) (who|that|for)\b|^\s*who\b/;
const IS_PERSON = /^\(?(an?|the|one of)?\s*((\w+ ){0,2}(person|man|woman|someone|somebody|doctor|worker|specialist|craftsman))\b|^someone\b/i;

// A word that fits less than this much as well as the best one is left out. A QUARTER, ARGUED: a sure answer ("doctor for your
// teeth") then stands with one or two others, not five that share only the word "doctor"; AGAINST more: the right word is
// sometimes the third or fourth.
const NEAR = 0.25;
/**
 * The words that fit best: `[{ word, meaning, score }]`, best first. `hint`: what readHint gives. `level`: "Words the games may use"
 * of this screen; a word or a meaning held back there is left out. With no description, a letter or a length alone gives the
 * easiest words that fit. PURE.
 */
export function search(index, hint, { limit = 6, level, skip = [] } = {}) {
  const { text = '' } = hint || {};
  const asked = partsOf(text);
  const named = new Set(wordsIn(text));
  const no = new Set(skip);
  const ok = (e) => fits(e.word, hint || {}) && !no.has(e.word) && !heldBack(e.word, level)
    && !(level && wordsIn(e.meaning).some((w) => heldBack(w, level)));
  const best = new Map();
  if (!asked.length) {
    if (!hint?.first && !hint?.length) return [];
    for (const { e } of index.rows) if (ok(e) && !best.has(e.word)) best.set(e.word, { word: e.word, meaning: e.meaning, score: e.ease ?? 1 });
    return [...best.values()].sort((a, b) => b.score - a.score || a.word.localeCompare(b.word)).slice(0, limit);
  }
  const score = new Map();
  for (const p of asked) {
    const rare = index.rare(p);
    for (const [i, weight] of index.at.get(p) || []) {
      const s = score.get(i) || { sum: 0, hits: 0 };
      s.sum += weight * rare; s.hits += 1;
      score.set(i, s);
    }
  }
  const person = ASKS_PERSON.test(text.toLowerCase());
  for (const [i, s] of score) {
    const { e, size } = index.rows[i];
    if (named.has(e.word) || !ok(e)) continue;                              // the word they said is not the one they lost
    const covered = s.hits / asked.length;
    let v = s.sum * (0.4 + covered * covered) / Math.sqrt(6 + size) * (0.35 + 0.65 * (e.ease ?? 1));
    if (person) v *= IS_PERSON.test(e.meaning) || e.group === 'people' ? 1.6 : 0.6;
    if (v > (best.get(e.word)?.score || 0)) best.set(e.word, { word: e.word, meaning: e.meaning, score: v });
  }
  const out = [...best.values()].sort((a, b) => b.score - a.score || a.word.localeCompare(b.word));
  return out.filter((r) => r.score >= out[0].score * NEAR).slice(0, limit);
}

let everyday = null;
/** The everyday list's index, made at the first search. */
export const everydayIndex = () => (everyday ||= buildIndex(EVERYDAY));

/** A group's words, A to Z, those that may be shown here. PURE. */
export const wordsOf = (group, { level, first = '', length = 0 } = {}) => EVERYDAY
  .filter((e) => e.group === group && fits(e.word, { first, length }) && !heldBack(e.word, level)).sort((a, b) => a.word.localeCompare(b.word));

// ---- the dictionary ------------------------------------------------------------------------------------------------
const readCommon = async () => { const m = await import('./word_trellis_words.js'); return [m.COMMON, m.LESS]; };

/** A letter's file as entries: a word's first three meanings. A common word first, one nobody meets last. PURE. */
export function dictionaryEntries(file, [common, less] = []) {
  const c = new Set(common || []), l = new Set(less || []);
  const out = [];
  for (const [word, senses] of Object.entries(file?.w || {})) {
    const ease = c.has(word) ? 1 : l.has(word) ? 0.8 : 0.35;
    senses.slice(0, 3).forEach(([, meaning, example], i) => out.push({ word, meaning, cues: example || '', ease: ease * (1 - 0.12 * i) }));
  }
  return out;
}

const indexes = new Map();
/**
 * The dictionary's index: one letter's words, or every letter's ('' = the first letter is not known). Kept once read; a read that
 * failed is tried again next time. Rejects when it could not be read.
 */
export function dictionaryIndex(first = '', { read = readFile, common = readCommon } = {}) {
  if (indexes.has('')) return indexes.get('');
  if (!indexes.has(first)) {
    const p = (async () => {
      const [lists, ...files] = await Promise.all([common(), ...(first ? [first] : LETTERS).map((l) => read(l))]);
      return buildIndex(files.flatMap((f) => dictionaryEntries(f, lists)));
    })();
    p.catch(() => indexes.delete(first));
    indexes.set(first, p);
  }
  return indexes.get(first);
}
export function forgetDictionaryForTest() { indexes.clear(); }

// ---- the words found before ------------------------------------------------------------------------------------------
// A word that got lost once gets lost again, so the last ones are a press away. TWELVE: one screenful on a phone, and few enough
// that a light walks them.
export const FOUND_MAX = 12;
export const FOUND_KEY = 'word-finder';
/** A saved list made safe to use. PURE. */
export function cleanFound(saved) {
  const out = [];
  for (const f of Array.isArray(saved?.found) ? saved.found : []) {
    const word = String(f?.word || '').toLowerCase().trim();
    if (!/^[a-z][a-z -]{0,39}$/.test(word) || out.some((x) => x.word === word)) continue;
    out.push({ word, meaning: String(f?.meaning || '').slice(0, 300) });
    if (out.length === FOUND_MAX) break;
  }
  return out;
}
/** The list with `entry` at the front. PURE. */
export const addFound = (list, entry) => cleanFound({ found: [entry, ...list.filter((f) => f.word !== entry.word)] });
