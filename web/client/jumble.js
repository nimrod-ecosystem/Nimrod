// jumble.js — THE JUMBLE'S WORDS (row 2.712): one word, its letters mixed. Pure; modules/word_builder.js plays it.
//
// Mike, 2026-12-22: "Oh, word jumbles also." A jumble is a way to play Word builder and not a panel of its own: the big
// letters, the switch, the voice, the ladder and the word lists are all the same, and only what counts as an answer changes
// (one word, every letter used).
//
// ONLY WORDS WITH ONE ANSWER, as the newspaper puzzle has it: LISTEN is left out because SILENT is as right. Checked against
// the accept list as well as the asked-for one, so nobody finds a real word and is told it is not the one.

import { mixedLetters, TOP_LEVEL } from './word_builder_words.js';
import { ACCEPT } from './word_builder_accept.js';

// Four letters at least: three can be tried in every order in under a minute without thinking of a word.
export const JUMBLE_MIN = 4;
// THE FINAL ANSWER, ARGUED: the newspaper's has four words and circled letters that make one more. One circle in each of four
// words, so the last word has four letters: short enough to end on a win, and a circle is easy to follow from word to word.
export const FINAL_LETTERS = 4;

const sorted = (w) => [...w].sort().join('');
let acceptKeys = null;   // sorted letters -> how many accept-list words they make; built once, at the first jumble

/** The jumbles in a word list (`tier`: word -> 1..3), shaped as Word builder's letter sets are, so its ladder deals them. */
export function buildJumbles(tier) {
  if (!acceptKeys) {
    acceptKeys = new Map();
    for (const w of ACCEPT) { if (w.length >= JUMBLE_MIN) { const k = sorted(w); acceptKeys.set(k, [...(acceptKeys.get(k) || []), w]); } }
  }
  const words = Object.keys(tier).filter((w) => w.length >= JUMBLE_MIN).sort();
  const own = new Map();
  for (const w of words) { const k = sorted(w); own.set(k, (own.get(k) || 0) + 1); }
  return words.filter((w) => own.get(sorted(w)) === 1 && !(acceptKeys.get(sorted(w)) || []).some((x) => x !== w)).map((w) => {
    const id = `jb-${w}`;
    // The level: one for each letter past three, and one for each step rarer, as the letter sets have it.
    return Object.freeze({ id, kind: 'jumble', root: w, tier: tier[w], level: Math.min(TOP_LEVEL, w.length - 3 + tier[w] - 1),
      letters: Object.freeze(mixedLetters(id, w)) });
  });
}

/** A round toward a final answer: the word, and its letters in the order the circles give them. */
export function newFinal(jumbles, { rand = Math.random, clueOf = () => '' } = {}) {
  const able = jumbles.filter((j) => j.root.length === FINAL_LETTERS && clueOf(j.root)
    // Every letter has to be findable in another word, or the round could not go on.
    && [...j.root].every((ch) => jumbles.some((k) => k.root !== j.root && k.root.includes(ch))));
  if (!able.length) return null;
  const j = able[Math.floor(rand() * able.length)];
  return { word: j.root, letters: j.letters.slice(), at: 0 };
}
