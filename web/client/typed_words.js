// typed_words.js - WORDS TO TYPE IN TIME: any list of moments, spelled out in words, a letter to each (row 2.861).
// Mike, 2026-12-28, on the rhythm game: *"maybe just a typing variation of the game"*. The rhythm game is the first to use it, and nothing here
// knows of songs: a moment is anything with a `ms`. PURE, and it takes no keys (rhythm.js does; a word game has game_typing.js).
//
//   const notes = spell([{ ms: 0 }, { ms: 500 }, { ms: 1000 }], ['cat', 'dog'], Math.random);
//   notes[0]                          // { ms: 0, letter: 'c', word: 0, finger: 2, colour: 0 }
//   wordNow(notes, { from, state })   // the word being typed, letter by letter, and the one after it

import { shuffle } from './rng.js';

// WHICH FINGER HAS WHICH KEY, left little finger to right, on the usual keyboard (QWERTY): the way typing is taught. FOR a letter coming down
// any lane: more even. AGAINST, and it decides it: then the lane says nothing, and this way it says where the key is.
const FINGERS = ['qaz', 'wsx', 'edc', 'rfvtgb', 'yhnujm', 'ik', 'ol', 'p'];
/** The key each finger rests on, in the same order. */
export const HOME_KEYS = Object.freeze(['a', 's', 'd', 'f', 'j', 'k', 'l', ';']);
/** The finger for a letter, 0 to 7; -1 for anything else. PURE. */
export const fingerOf = (letter) => (/^[a-z]$/.test(letter) ? FINGERS.findIndex((keys) => keys.includes(letter)) : -1);

// What is left over at the end of a song, one or two moments, still spells something. A list of words for a game starts at three letters.
const LITTLE = ['a', 'i', 'go', 'up', 'we', 'it', 'on', 'so', 'me', 'to'];
// A gap this many times the usual one is a breath in the tune, and a word ends there if it can. FOR 2: a clear rest only. AGAINST: a tune in even
// notes breathes by holding one a little longer, and those are half as long again.
const BREATH = 1.5;

/** How many letters each word gets, for `n` moments in a row, from the lengths there are words of. Whatever fits nothing is left. */
function cut(n, lengths, rand) {
  const out = [];
  let left = n;
  while (left > 0) {
    const can = lengths.filter((l) => l <= left);
    if (!can.length) break;
    const good = can.filter((l) => l === left || lengths.some((m) => m <= left - l));
    const from = good.length ? good : can;
    const l = from[Math.min(from.length - 1, Math.floor(rand() * from.length))];
    out.push(l); left -= l;
  }
  return out;
}

/** The moments with a letter each. A word is not used again until all of its length have been. PURE but for `rand`. */
export function spell(moments, words, rand = Math.random) {
  const byLength = new Map();
  const add = (w) => byLength.set(w.length, [...(byLength.get(w.length) || []), w]);
  for (const w of new Set(words || [])) if (/^[a-z]+$/.test(w)) add(w);
  const lengths = [...byLength.keys()].sort((a, b) => a - b), bags = new Map();
  for (const w of LITTLE) if (!lengths.includes(w.length)) add(w);
  const take = (l) => {
    if (!bags.get(l)?.length) bags.set(l, shuffle(byLength.get(l), rand));
    return bags.get(l).pop();
  };
  const gaps = moments.slice(1).map((m, i) => m.ms - moments[i].ms), usual = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] || 0;
  const picked = [];
  let waiting = 0;                       // moments not yet in a word
  moments.forEach((_, i) => {
    waiting += 1;
    const last = i === moments.length - 1;
    if (!last && gaps[i] <= usual * BREATH) return;
    for (const l of cut(waiting, lengths, rand)) { picked.push(take(l)); waiting -= l; }
    if (last) while (waiting > 0) { const l = Math.min(2, waiting); picked.push(take(l)); waiting -= l; }
  });
  const letters = picked.flatMap((w, word) => [...w].map((letter) => ({ letter, word })));
  return moments.map((m, i) => { const finger = fingerOf(letters[i].letter); return { ...m, ...letters[i], finger, colour: finger > 3 ? 1 : 0 }; });
}

/**
 * The words to ask for, from word_builder_words.js's `TIER` (a word -> how common, 1 the most). `how`: 0 easy, 1 middling, 2 hard: the commonest and
 * no longer than five letters, then longer ones and less common ones, then all of them. `long`: 'short' for four letters at most. PURE.
 */
export function wordsToType(tier, { how = 0, long = 'level' } = {}) {
  const most = long === 'short' ? 4 : how > 0 || long === 'any' ? 8 : 5;
  return Object.keys(tier).filter((w) => tier[w] <= how + 1 && w.length <= most);
}

/**
 * What to show: { now: [{ letter, state }], next }, or null when every letter has been. `state(i)`: 'hit', 'missed', or '' for one still to come;
 * the first of those is told as 'next'. `from`: any note at or before the word being typed. PURE.
 */
export function wordNow(notes, { from = 0, state = () => '' } = {}) {
  let i = Math.max(0, from);
  while (i < notes.length && state(i)) i += 1;
  if (i >= notes.length) return null;
  const word = notes[i].word;
  let a = i, b = i;
  while (a > 0 && notes[a - 1].word === word) a -= 1;
  while (b < notes.length && notes[b].word === word) b += 1;
  let c = b;
  while (c < notes.length && notes[c].word === word + 1) c += 1;
  return { now: notes.slice(a, b).map((n, k) => ({ letter: n.letter, state: a + k === i ? 'next' : state(a + k) })), next: notes.slice(b, c).map((n) => n.letter).join('') };
}

/** How many words were typed with every letter hit, of how many. PURE. */
export function wordsWhole(notes, hit) {
  const whole = new Map();
  notes.forEach((n, i) => whole.set(n.word, (whole.get(n.word) ?? true) && hit(i)));
  return { whole: [...whole.values()].filter(Boolean).length, of: whole.size };
}
