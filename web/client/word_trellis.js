// word_trellis.js — WORD TRELLIS, WITH NO DOM: a ring of letters, and the words they make crossing on a grid.
//
// Mike, 2026-12-23: "the crossword puzzle type layout, and then you have like 6 letters to rearrange in different orders and
// lengths ... where you can kind of see, okay, this word's going to have like 5 letters, and 2 of them are this and that."
//
// The laying out is the crossword's own (crossword.js `makePuzzle`): it needs words that fit, and here they are the words one set
// of letters makes. Its squares and what fills them are read with that file's functions too, so a puzzle here is the same plain
// data with a few more things in it:
//   { v, level, letters: ['t', ...], rows, cols, entries: [{ dir, r, c, word }], got: [entry index], shown: ['r.c'], bonus: ['word'] }

import { makePuzzle, squares, fillIn, showSquare, isDone, cellsOf } from './crossword.js';
import { canMake } from './word_builder_words.js';

/** Two-letter words are poor finds (word_builder.js argues it), so three is the shortest here as well. */
export const MIN_WORD = 3;

// THE LEVELS, ARGUED FROM A COUNT of the lists (word_trellis_list.py), 2026-12-23:
//   easy    5 letters, common words. About 570 letter sets make six words or more.
//   medium  6 letters, common words: what Mike asked for. About 1,050 sets make eight or more.
//   hard    7 letters, and the less common words too. Nearly every one of 1,690 sets makes thirteen or more.
//   expert  7 letters, one of them a less common word, and any ordinary word of four letters or more in the grid, however rare
//           (word_builder_accept.js, about 25,000 that long). The four levels have the names Word Hands' have.
// `want`: how many words a grid is given to fit; one or two may not. More on the hard level is what makes it long as well as hard.
// `size`: the most rows or columns. A wider grid means smaller squares on a phone. `least`: fewer than this, other letters are tried.
export const LEVELS = Object.freeze({
  easy: Object.freeze({ letters: 5, less: false, want: 7, least: 5, size: 7 }),
  medium: Object.freeze({ letters: 6, less: false, want: 10, least: 7, size: 9 }),
  hard: Object.freeze({ letters: 7, less: true, want: 14, least: 10, size: 11 }),
  expert: Object.freeze({ letters: 7, less: true, rare: true, want: 14, least: 10, size: 11 }),
});
// Three-letter words are the easy finds: at most this part of a grid, so that it is not mostly them.
const SHORT_PART = 1 / 3;
// Letter sets tried for one puzzle. Most first tries are good (the counts above); this only stops a very small list from looping.
const SETS_TRIED = 60;

const keyOf = (letters) => [...letters].sort().join('');
export const lettersOnly = (v) => String(v == null ? '' : v).toLowerCase().replace(/[^a-z]/g, '');

function shuffled(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** The letters in another order: never the one they are in now, nor one that spells `root`. */
export function remix(letters, rand = Math.random, root = '') {
  const now = letters.join('');
  for (let i = 0; i < 20; i++) { const a = shuffled(letters, rand); if (a.join('') !== now && a.join('') !== root) return a; }
  return [...letters.slice(1), letters[0]];
}

/** The words for one grid: the root, then others of every length, no two where one starts with the other. */
function chosen(root, words, lv, rand) {
  const out = [root];
  let short = 0;
  for (const w of shuffled(words, rand)) {
    if (out.length >= lv.want) break;
    if (out.some((x) => x.startsWith(w) || w.startsWith(x))) continue;
    if (w.length === MIN_WORD && (short += 1) > lv.want * SHORT_PART) continue;
    out.push(w);
  }
  return out;
}

/**
 * A new puzzle, or null when the words cannot make one. `common`, `less`, `rare`: the lists (word_trellis_words.js; the long one for
 * expert), already without what the screen holds back. `avoid`: letters used lately (`setOf`).
 */
export function makeTrellis({ level = 'medium', common = [], less = [], rare = [], rand = Math.random, avoid = [] } = {}) {
  const lv = LEVELS[level] || LEVELS.medium;
  const words = [...new Set([...common, ...(lv.less ? less : []), ...(lv.rare ? rare.filter((w) => w.length > MIN_WORD) : [])])].filter((w) => w.length <= lv.letters);
  // The word that uses every letter is a common one, except on expert: nobody is left with seven letters and no way in.
  const roots = (lv.rare ? less : common).filter((w) => w.length === lv.letters);
  const lately = new Set(avoid);
  const fresh = roots.filter((w) => !lately.has(keyOf(w)));
  const from = shuffled(fresh.length ? fresh : roots, rand).slice(0, SETS_TRIED);
  let best = null;
  for (const root of from) {
    const made = words.filter((w) => canMake(w, [...root]));
    if (made.length < lv.least) continue;
    const use = chosen(root, made, lv, rand);
    if (use.length < lv.least) continue;
    const p = makePuzzle({ size: lv.size, pool: use.map((word) => ({ word })), rand });
    if (p && (!best || p.entries.length > best.p.entries.length)) best = { p, root };
    if (best && best.p.entries.length >= lv.least) break;
  }
  if (!best) return null;
  const { p, root } = best;
  const cells = p.entries.flatMap(cellsOf).map((k) => k.split('.').map(Number));
  const top = Math.min(...cells.map(([r]) => r));
  const left = Math.min(...cells.map(([, c]) => c));
  return { v: 1, level: LEVELS[level] ? level : 'medium', letters: remix([...root], rand, root),
    rows: Math.max(...cells.map(([r]) => r)) - top + 1, cols: Math.max(...cells.map(([, c]) => c)) - left + 1,
    entries: p.entries.map(({ dir, r, c, word }) => ({ dir, r: r - top, c: c - left, word })), got: [], shown: [], bonus: [] };
}
/** Which letters a puzzle uses, whatever order they are in. */
export const setOf = (p) => keyOf(p.letters);
export const leftIn = (p) => p.entries.length - p.got.length;

/**
 * What a word is here, and the puzzle changed by it: { kind, word, done }.
 *   grid (it goes in) · bonus (a real word that is not in the grid) · already · short · cannot (not in these letters) · unknown
 * `isWord(w)`: is it a real word this screen may use?
 */
export function play(p, value, isWord = () => false) {
  const word = lettersOnly(value);
  const is = (kind) => ({ kind, word, done: isDone(p) });
  if (word.length < MIN_WORD) return is('short');
  if (!canMake(word, p.letters)) return is('cannot');
  const i = p.entries.findIndex((e) => e.word === word);
  if (i >= 0) {
    if (p.got.includes(i)) return is('already');
    fillIn(p, i);
    return is('grid');
  }
  if (p.bonus.includes(word)) return is('already');
  if (!isWord(word)) return is('unknown');
  p.bonus.push(word);
  return is('bonus');
}
/** Would this word finish the puzzle? Changes nothing. */
export function finishes(p, value) {
  const i = p.entries.findIndex((e) => e.word === lettersOnly(value));
  if (i < 0 || p.got.includes(i)) return false;
  const copy = JSON.parse(JSON.stringify(p));
  fillIn(copy, i);
  return isDone(copy);
}
/** Show one more letter, of the first word still to find: { ch, word } (`word`: the one it finished, or ''), or null. */
export function showLetter(p) {
  const i = p.entries.findIndex((_, j) => !p.got.includes(j));
  if (i < 0) return null;
  const k = cellsOf(p.entries[i]).find((c) => !squares(p).get(c).known);
  const { ch } = squares(p).get(k);
  showSquare(p, k);
  return { ch, word: p.got.includes(i) ? p.entries[i].word : '' };
}
/** The found words that pass through a square. */
export const foundAt = (p, k) => p.entries.filter((e, i) => p.got.includes(i) && cellsOf(e).includes(k)).map((e) => e.word);

/** Which letters of the ring spell `typed`, by place; as many as there are. `picked`: the ones touched, kept while they still fit. */
export function placesFor(letters, typed, picked = []) {
  const kept = picked.slice(0, typed.length);
  const out = kept.every((i, n) => letters[i] === typed[n]) ? kept : [];
  for (const ch of typed.slice(out.length)) {
    const i = letters.findIndex((l, n) => l === ch && !out.includes(n));
    if (i >= 0) out.push(i);
  }
  return out;
}

/** A saved puzzle, or null when it is not one (an older shape, or edited by hand). */
export function readSaved(v) {
  const texts = (a) => Array.isArray(a) && a.every((x) => typeof x === 'string');
  const within = (n) => Number.isInteger(n) && n >= 1 && n <= LEVELS.hard.size;
  const ok = v && v.v === 1 && LEVELS[v.level] && texts(v.letters) && v.letters.length === LEVELS[v.level].letters && within(v.rows) && within(v.cols)
    && Array.isArray(v.entries) && v.entries.length && texts(v.shown) && texts(v.bonus)
    && Array.isArray(v.got) && v.got.every((i) => Number.isInteger(i) && i >= 0 && i < v.entries.length)
    && v.entries.every((e) => e && /^[a-z]+$/.test(e.word) && canMake(e.word, v.letters) && Number.isInteger(e.r) && Number.isInteger(e.c)
      && e.r >= 0 && e.c >= 0 && (e.dir === 'a' ? e.c + e.word.length <= v.cols && e.r < v.rows : e.dir === 'd' && e.r + e.word.length <= v.rows && e.c < v.cols));
  if (!ok) return null;
  const p = JSON.parse(JSON.stringify(v));
  const real = squares(p);
  p.shown = p.shown.filter((k) => real.has(k));
  return p;
}
