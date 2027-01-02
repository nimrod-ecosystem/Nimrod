// word_builder.js — THE WORD BUILDER (row 2.45): a few big letters, find the words they make.
//
// Mike, 2026-10-01 (notes AQ/AR): a favourite was a letters-to-words game, too visual now; build OUR
// OWN, "made for her (fewer letters, big, read aloud, voice or switch)". Our own version, nothing
// copied: the words are hand-written (`word_builder_words.js`, MIT, sources stated there), the sets
// are generated from them, and there is no wheel, no crossword and no timer.
//
// HOW IT PLAYS. Three to five big letters are shown and read aloud ("Make a word from C, A, T").
// An answer is a word made from them, each letter used once:
//   * VOICE: say the word ("cat"), or spell it ("C A T").
//   * ONE SWITCH: walk the letters, select to add one; then the Check stop; Undo takes the last
//     letter back. Hint, Hear it and New letters are stops on the same row. The module's `back` verb
//     is Undo as well.
//   * TOUCH: the same letters and stops, touched.
// Each word found is one answer on the shared miss flow (`quiz_flow.js`): "Yes! CAT. 2 more to
// find.", the chime, a point, then straight on to the next word (no "another one?" since 2026-10-02). The same letters stay until every
// word they ask for is found, then new ones come.
//
// WHAT IS A MISS, AND WHAT IS NOT. Only an answer that CANNOT be made from these letters is a miss
// (said aloud: "dog" from C, A, T). A word made from them that is not on the list is NOT called wrong
// ("TCA is not on this list"), and neither is one already found: the list is small and English is
// not, so the game never tells somebody a real word is not a word.
//
// A LIST, NOT A CROSSWORD GRID (argued, as asked). FOR the grid: it is the familiar look, and the
// crossing letters are free hints. AGAINST: a grid is a visual-spatial puzzle laid on top of the word
// puzzle (where does this word go, which squares cross), which is the "too visual" part of the game
// this is replacing; it has to be drawn small to fit, and on a switch or by voice nobody places
// words anyway. So: one big list, found words written out, the ones still to find shown as blanks
// with their length (a setting), which keeps the "how long is it" clue the grid gave.
//
// THE JUMBLE (2026-12-22, row 2.712; Mike: "Oh, word jumbles also."). "What to play" has a second way: ONE word, its letters
// mixed, and every letter used (../jumble.js; only words with one right order). The letters, the switch, the voice and the
// ladder are this game's; the jumble keeps a level of its own. What differs: it is checked when the last letter goes in; a
// wrong order is a miss, with the shared hints, because "not on this list" would leave somebody guessing; and the word's
// meaning, with the word blanked out, is up as a clue. "A final answer" (off by default) is the newspaper's bonus: one
// letter of each of four words is circled, and the four make one more word. (The crossword is modules/crossword.js.)
//
// DIFFICULTY: the shared ladder (`adaptive_play.js`, `rating.js`). A letter set is the "question";
// every word found (or not) is one answer against it, so the set's own rating learns how hard it is,
// and a player who finds more than 80% of words cleanly moves up a level (more letters, rarer words).
// Two to four players take turns, one word each, each with their OWN letters at their own level.
//
// PLAYING TOGETHER, AND FROM A CALL (2026-10-12; Mike: Word Builder is the next game playable together from a call).
// "Play together" works as Quiz mix's does - the room, the lobby, "On this call", and the caller's one-press ask are
// the layer the two games share (game_together.js; the server half is web/server/game_rooms.py). What a TURN is here:
// ONE WORD FROM THE PLAYER'S OWN LETTERS. Each screen deals its own players' letters off its own login's ladder,
// judges the word there, and sends back only { seat, right, points } (one point a word; the server holds a Word
// Builder room to that and to one fixed category, so neither the letters nor the word typed or said ever crosses).
// The host keeps the turn order (every seat, wherever it sits) and the table; a game together is `togetherRounds`
// rounds of one word each, then the table and Play again. Alone, the game is as it was: it goes on until stopped.

import { registerModule } from '../module.js';
import { ownScoreField } from '../score_source.js';
import { flowSettings, fill, esc, normalize, parseLetters, LETTER_WORDS } from '../quiz_flow.js';
import { quizModule, up } from '../quiz_view.js';
import { OFFER_FIELD } from '../between_rounds.js';   // "Did you know?" and "History" after an answer
import { createAdaptiveSession, adaptiveSettings, ADAPTIVE_DEFAULTS, openPersonLadder, startWordLevel, MAX_PLAYERS } from '../adaptive_play.js';
import { createTogether, scoreWords, REMOTE_TURN_MS } from '../game_together.js';
import { isLastTurn, passTurn, playerAt } from '../turns.js';
import { PUZZLES, HAND_PUZZLES, TIER, canMake, acceptedFrom, addWords, LONGEST, TOP_LEVEL } from '../word_builder_words.js';
import { whenSharedWords, meaningOf, creditOf, tierOfLevel } from '../shared_words.js';
import { buildJumbles, newFinal, FINAL_LETTERS, JUMBLE_MIN } from '../jumble.js';
import { clueFromMeaning, spokenClue } from '../clues.js';
import { DEFAULT_WORD_LEVEL, allowedWords, createWordLevel } from '../word_filter.js';
// 2026-10-02 late: opens waiting for Start, silent until then (quiz_view.js start gate, game_start.js).
// No demo yet, so no "While nobody is playing" row.
import { autostartFields, START_VOICE } from '../game_start.js';

export const GAME = 'word_builder';
/** One game; listed so a spoken route's `{ game }` can be checked against it like the others. */
export const GAMES = Object.freeze([GAME]);
/** The jumble's name on the ladder: unscrambling a word and finding many are different skills, so each has its own level. */
export const JUMBLE = 'jumble';
// THE SHORTEST WORD, ARGUED (not a setting): two-letter words are nearly all small joining words
// (at, to, of, an), which are poor finds and would crowd every set with near-free answers. Three is
// also where the hand-written list starts, so a setting below it would have nothing behind it.
export const MIN_WORD = 3;
// PLAYING TOGETHER: every word found is one point on the table, as on one screen ("a point"), and a Word Builder
// room's one category. Both are mirrored by the server (game_rooms.py GAME_POINTS, GAME_CATEGORY), which holds a
// room to them whatever a screen sends.
export const WORD_POINTS = 1;
export const TOGETHER_CATEGORY = Object.freeze({ group: 'words', id: 'word_builder', label: 'Word builder' });

export const LINES = Object.freeze({
  // Not "That is incorrect.": the only miss here is a word these letters cannot make, so say that.
  wrongLine: 'It sounded like you said {heard}. That is not in these letters.',
  switchWrongLine: 'That is not in these letters.',
  askLetters: 'Make a word from {letters}.',
  askMore: 'Make another word from {letters}. {left} to find.',
  hintFirst: 'one word starts with {letter}',
  hintMore: 'one word starts {letters}, then {more} more',
  explainWord: '{word}. {left} to find.',
  explainBonus: '{word}, a bonus word.',
  explainLast: '{word}. That is all of them!',
  alreadyLine: 'You have found {heard} already.',
  notListedLine: '{heard} is not on this list. Try another one.',
  shortLine: 'Words here have at least three letters.',
  noMoreHintsLine: 'That is every letter but the last.',
  // Playing together (2026-10-12): a new round, and the end of a game together.
  roundLine: 'Round {round} of {rounds}.',
  roundLineNoEnd: 'Round {round}.',
  endLine: 'That is the end of the game. {scores}.',
  // The jumble (2026-12-22).
  askJumble: 'Unscramble {letters}.',
  askFinal: 'Now the circled letters. Unscramble {letters}.',
  jumbleClue: 'The clue is: {clue}',
  jumbleHint: 'it starts {letters}',
  jumbleWrongLine: 'That is not the word. Try another order.',
  jumbleHeardLine: 'It sounded like you said {heard}. That is not the word.',
  jumbleShortLine: 'The word uses every letter.',
  explainJumble: '{word}.',
  explainCircled: '{word}. The circled letter is {letter}.',
  explainFinal: '{word}. That is the final answer!',
});
const LINE_LABELS = {
  askLetters: 'Question: the letters', askMore: 'Question: after a word is found', hintFirst: 'Hint: the first letter',
  hintMore: 'Hint: more letters', explainWord: 'A word found', explainBonus: 'A bonus word found',
  explainLast: 'The last word found', alreadyLine: 'A word already found', notListedLine: 'A word not on the list',
  shortLine: 'Too short to be a word here', noMoreHintsLine: 'No more hints for this word',
  roundLine: 'Playing together: a new round', roundLineNoEnd: 'Playing together: a new round (no end set)',
  endLine: 'Playing together: the end of the game',
  askJumble: 'Jumble: the letters', askFinal: 'Jumble: the final answer', jumbleClue: 'Jumble: the clue', jumbleHint: 'Jumble: a hint',
  jumbleWrongLine: 'Jumble: a wrong order', jumbleHeardLine: 'Jumble: a wrong word said aloud', jumbleShortLine: 'Jumble: a word that is too short',
  explainJumble: 'Jumble: the word found', explainCircled: 'Jumble: the word found, with a circled letter', explainFinal: 'Jumble: the final answer found',
};

const AUTO_LETTERS = 5;   // argued at maxLetters, below
export const DEFAULTS = Object.freeze({
  play: 'words',
  jumbleClues: true,
  finalAnswer: false,
  maxLetters: 'auto',
  wordsPerSet: 5,
  showBlanks: true,
  boardScan: 'rows',
  // Words are different lengths, so there is no "full": a word is checked when Check is pressed (or
  // the whole word is said). Not offered as a setting for that reason.
  checkWhenFull: false,
  togetherRounds: 5,
  sharedWords: true,
  showMeaning: true,
  sayMeaning: false,
  dyk: true, autostart: false,
  autostartAlone: 'same',
  ...ADAPTIVE_DEFAULTS,
  ...LINES,
});

// EACH SETTING'S DEFAULT, ARGUED:
//   play words     (2026-12-22) this game as it was: a panel already out keeps playing what it played.
//   jumbleClues on  the word's meaning beside the mixed letters is a second way in, for somebody the letters alone do not help.
//                  AGAINST: the newspaper's has none, and it makes an easy word easier. Off is the plain jumble.
//   finalAnswer off  the circled letters are the classic, but they ask somebody to hold a second puzzle in mind over four
//                  words. One press for somebody who knows it from the paper.
//   maxLetters 5   the ruling's "fewer letters": the ladder starts at three and climbs to five. Six
//                  and more is a visual search again, the thing that made the original too hard.
//                  Any (2026-11-22, Mike) lifts the limit for a player who wants longer words; the
//                  default stays 5 for the reason above. AGAINST keeping 5: somebody who is good at
//                  this meets the top of the list sooner. That person is one setting away from Any.
//                  AUTO SINCE 2026-12-24 (row 2.762; Mike, on medium: "maybe a little easy"). The limit was a second level
//                  nobody was told about: a start of medium or hard still stopped at five letters. So it follows their start:
//                  no limit for medium and hard, 5 for easy, very easy, and somebody whose start was not said. A number
//                  picked here is kept.
//   wordsPerSet 5  a five-letter set can make fifteen words; asking for all of them is a long sitting
//                  on one set. Five is a few minutes; the rest still count, as bonus words.
//   showBlanks on  the length of each word still to find is the clue a grid gives for free.
//   togetherRounds 5  a game played together (another screen, or a call) is this many rounds of one word each.
//                  FOR more (Quiz mix plays 10): a longer game, and the table means more. FOR fewer: a word takes
//                  far longer than a Quiz mix question - finding one in four or five letters is often half a
//                  minute or more, with hints - so ten rounds for two players would be twenty words, a long
//                  stretch of a call spent on one game. Five rounds for two is ten words: about Quiz mix's
//                  length in minutes, and over while attention holds. 3, 5, 10, or no end ("keep going");
//                  Play again for another. It changes nothing on one screen, where the game goes on until stopped.
//                  [A guess: on Mike's list.]
//   sharedWords on  (2026-11-23, note GM 3; Mike: "yes to shared words") the researched words packs join this game's own
//                  list when they arrive, each at its level's tier (1-2 easy, 3-4 middle, 5-6 hard), so a word researched
//                  once is asked for here too, and the longest levels have sets. AGAINST: somebody who chose this game for
//                  its hand-picked everyday words meets rarer ones sooner; for them, off ("only this game's own list").
//   showMeaning on  the last word found, with its meaning from the same packs, under the words found ("KITCHEN: the room
//                  where food is cooked"). A line of small text, nothing to wait for. Off for a panel too small for it.
//   sayMeaning off  the meaning read aloud after the word: worth hearing, but it adds a sentence to every word found, which
//                  makes a long sitting slow. One press for somebody learning the words.
const SETTINGS = [
  ...autostartFields({ on: false }),
  { ...OFFER_FIELD },
  ownScoreField({ level: 'essential', note: 'How many words are found (for each player, when there are several). A Scoreboard on the same screen can show it instead.' }),
  // (2026-11-22, row 2.279; Mike: "there should be an any option", then "8 letters") 3 to 8, and Any = no limit (0,
  // like togetherRounds' "No end"): every set on the list, however long (eight letters at most today).
  { key: 'maxLetters', label: 'Letters, at most', kind: 'choice', default: 'auto', level: 'essential',
    options: [{ value: 'auto', label: 'By their starting level' }].concat(Array.from({ length: LONGEST - 2 }, (_, i) => i + 3).map((v) => ({ value: v, label: `${v} letters` })))
      .concat([{ value: 0, label: 'Any' }]),
    note: 'It adds letters as the words come easily. By their starting level: no limit for medium and hard, 5 for easy.' },
  { key: 'play', label: 'What to play', kind: 'choice', default: 'words', level: 'essential',
    options: [{ value: 'words', label: 'Find the words the letters make' }, { value: 'jumble', label: 'Jumble: unscramble one word' }] },
  { key: 'jumbleClues', label: 'Jumble: show a clue', default: true, level: 'standard',
    onLabel: 'Yes, what the word means', offLabel: 'No, only the letters', appliesWhen: (v) => v.play === 'jumble' },
  { key: 'finalAnswer', label: 'Jumble: a final answer from circled letters', default: false, level: 'standard',
    onLabel: 'Yes, after every four words', offLabel: 'No', appliesWhen: (v) => v.play === 'jumble' },
  { key: 'wordsPerSet', label: 'Words to find in each set of letters', kind: 'choice', default: 5, level: 'standard',
    options: [3, 5, 8].map((v) => ({ value: v, label: String(v) })),
    note: 'Any other word the letters make still counts, as a bonus.' },
  { key: 'showBlanks', label: 'Show the words still to find as blanks', default: true, level: 'standard',
    onLabel: 'Yes, with their length', offLabel: 'No, only the words found' },
  { key: 'boardScan', label: 'Picking letters with a switch', kind: 'choice', default: 'rows', level: 'standard',
    options: [{ value: 'rows', label: 'A row, then a letter' }, { value: 'keys', label: 'One key at a time' }] },
  { key: 'togetherRounds', label: 'Rounds when playing together', kind: 'choice', default: 5, level: 'standard',
    options: [3, 5, 10].map((v) => ({ value: v, label: String(v) })).concat([{ value: 0, label: 'No end: keep going' }]),
    note: 'With another screen, or on a call. A round is one word for every player. On this screen alone, the game goes on until it is stopped.' },
  { key: 'sharedWords', label: 'Words from the shared word list', default: true, level: 'standard',
    onLabel: 'Yes: more words, with their meanings', offLabel: 'No: only this game’s own list',
    note: 'The words researched for the whole site, at their level. Words the screen holds back are never used.' },
  { key: 'showMeaning', label: 'Show what a found word means', default: true, level: 'standard',
    onLabel: 'Yes, under the words found', offLabel: 'No' },
  { key: 'sayMeaning', label: 'Say what a found word means', default: false, level: 'standard',
    onLabel: 'Yes, after the word', offLabel: 'No, only the word' },
  ...adaptiveSettings({ ai: false, startLevels: TOP_LEVEL }),
  ...flowSettings({ lines: LINES, labels: LINE_LABELS, sayChoice: false }),
];

// ---------------------------------------------------------------------------------------
// PURE PIECES — exported for the suite
// ---------------------------------------------------------------------------------------
/** The most letters a set may have: Any (0) is no limit; a number is at least MIN_WORD; auto (or unreadable) goes by where they
 * start (`start`: a word, or a level somebody set for this game, read as medium from the middle up). */
export function lettersCap(v, start = null) {
  if (v === 0 || v === '0' || String(v).toLowerCase() === 'any') return Infinity;
  if (Number(v)) return Math.max(MIN_WORD, Math.floor(Number(v)));
  return start === 'medium' || start === 'hard' || Number(start) >= startWordLevel('medium', TOP_LEVEL) ? Infinity : AUTO_LETTERS;
}
export const lettersOnly = (v) => String(v == null ? '' : v).toLowerCase().replace(/[^a-z]/g, '');
export const spaced = (letters) => letters.map((l) => l.toUpperCase()).join(', ');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** The letters not yet used by what has been typed (each letter once). */
export function remaining(letters, typed) {
  const left = letters.slice();
  for (const ch of lettersOnly(typed)) {
    const i = left.indexOf(ch);
    if (i >= 0) left.splice(i, 1);
  }
  return left;
}

/** A set as it is played: the words it asks for, the bonus words, and what has been found. */
export function newSet(q, { wordsPerSet = DEFAULTS.wordsPerSet, wordLevel = DEFAULT_WORD_LEVEL } = {}) {
  const n = Math.max(1, Math.floor(Number(wordsPerSet) || DEFAULTS.wordsPerSet));
  // (2026-11-23, word_filter.js) The screen's "Words the games may use": a word it holds back is never asked for and
  // never counted (it is "not on this list"), so it is never said aloud either. Slurs are held back at every setting.
  const required = allowedWords(q.pool, wordLevel).slice(0, n);
  // Bonus words: everything else on the asked-for list, then any word on the accept list (2026-11-22, Mike: "two
  // lists"), so a real word these letters make is a bonus instead of "not on this list".
  const own = q.all.filter((w) => !required.includes(w));
  const bonus = allowedWords(own.concat(acceptedFrom(q.letters, { minWord: MIN_WORD, asked: new Set(q.all) })), wordLevel);
  return { id: q.id, kind: 'letters', level: q.level, letters: q.letters.slice(), required,
    bonus, found: [], bonusFound: [], revealed: [], done: false };
}
export const toFind = (st) => st.required.filter((w) => !st.found.includes(w));
/** The word hints are about: the first one still to find. */
export const target = (st) => toFind(st)[0] || st.required[0] || '';

/** A jumble as it is played: one word to find. `circle`: which of its letters is circled (or null). `final`: the last answer. */
export function newJumble({ id, root, letters, level = 1 }, { clue = '', circle = null, final = false } = {}) {
  return { id, kind: JUMBLE, level, letters: [...letters], required: [root], bonus: [], found: [], bonusFound: [], revealed: [], done: false,
    clue, circle, final };
}

/** true (a word to find, or a bonus), false (these letters cannot make it), null (cannot say). */
export function judgeWord(st, value) {
  const w = lettersOnly(value);
  if (!w || w.length < MIN_WORD) return null;
  if (st.kind === JUMBLE && w !== st.required[0]) return w.length < st.letters.length && canMake(w, st.letters) ? null : false;
  if (!canMake(w, st.letters)) return false;
  if (st.found.includes(w) || st.bonusFound.includes(w)) return null;
  if (st.required.includes(w) || st.bonus.includes(w)) return true;
  return null;
}

/** The nth hint about the target word: its first letter, then one more each time, never all. */
export function hintText(st, n, c = DEFAULTS) {
  const w = target(st);
  if (!w || n < 1) return '';
  if (st.kind === JUMBLE) return fill(c.jumbleHint, { letters: spaced(w.slice(0, Math.min(n, w.length - 1)).split('')) });
  if (n === 1) return fill(c.hintFirst, { letter: w[0].toUpperCase() });
  const k = Math.min(n, w.length - 1);
  return fill(c.hintMore, { letters: spaced(w.slice(0, k).split('')), more: w.length - k });
}

// Whole utterances that are commands, not words. Checked first, and only as the whole thing said.
const COMMANDS = {
  hint: 'hint', clue: 'hint', help: 'hint', 'show me a letter': 'hint', 'give me a hint': 'hint', 'a hint': 'hint',
  'new letters': 'new', 'different letters': 'new', 'next letters': 'new',
  check: 'check', enter: 'check', done: 'check',
  undo: 'erase', back: 'erase', delete: 'erase',
  'start over': 'clear', clear: 'clear',
  repeat: 'repeat', 'say it again': 'repeat', 'say the letters': 'repeat',
};
const LETTER_SET = new Set(LETTER_WORDS);

/** What a recogniser heard, as an answer: a command, a whole word, letters spelled, or nothing. */
export function readVoice(st, text) {
  const t = normalize(text);
  if (!t) return null;
  // A jumble whose one word is also a command (HELP, BACK, CLEAR): said aloud, it is the answer.
  if (st.kind === JUMBLE && t === st.required[0]) return { value: t };
  if (COMMANDS[t]) return { command: COMMANDS[t] };
  const toks = t.split(' ');
  const known = (w) => !!TIER[w] || st.required.includes(w) || st.bonus.includes(w);
  if (toks.length >= 2 && toks.every((x) => LETTER_SET.has(x))) {
    const l = parseLetters(t);
    if (l) return l.length >= MIN_WORD ? { value: l } : { append: l };
  }
  if (toks.length === 1) {
    if (known(t)) return { value: t };
    const l = parseLetters(t);
    if (l) return { append: l };
    return { value: t };
  }
  const words = toks.filter(known);
  return words.length ? { value: words[words.length - 1] } : null;
}

// ---------------------------------------------------------------------------------------
// THE LOOK — only the theme's own variables
// ---------------------------------------------------------------------------------------
const STYLE_ID = 'word-builder-style';
const CSS = `
.wg[data-quiz="word_builder"] .qz-key[data-letter]{min-width:max(52px,13cqmin);min-height:max(52px,13cqmin);
  font-size:clamp(22px,9cqmin,110px);border-radius:2.4cqmin}
.wb-found{display:grid;gap:1cqmin;justify-items:center;margin:0;padding:0;list-style:none}
.wb-word{margin:0;font:800 clamp(16px,6cqmin,72px)/1.1 var(--font);letter-spacing:.08em;color:var(--text)}
.wb-word[data-blank]{color:var(--text-soft);letter-spacing:.3em}
.wb-word[data-revealed]{color:var(--text-soft)}
.wb-bonus{margin:0;font-size:clamp(12px,3.4cqmin,40px);color:var(--text-soft)}
.wb-clue{margin:0;max-width:44ch;text-align:center;font:600 clamp(16px,4.6cqmin,56px)/1.25 var(--font);color:var(--text)}
.wb-boxes{display:flex;flex-wrap:wrap;gap:1.2cqmin;justify-content:center;margin:0;padding:0;list-style:none}
.wb-box{display:grid;place-items:center;width:max(1.5em,9cqmin);aspect-ratio:1;border-bottom:max(3px,.6cqmin) solid var(--text);
  font:800 clamp(20px,7cqmin,84px)/1 var(--font);color:var(--text)}
.wb-box[data-circle]{border:max(3px,.6cqmin) solid var(--text);border-radius:50%}
.wb-box[data-hinted]{color:var(--text-soft)}
.wb-meaning{margin:0;max-width:60ch;text-align:center;font-size:clamp(12px,3.2cqmin,36px);color:var(--text-soft)}
.wb-meaning small{display:block;font-size:max(11px,.6em);opacity:.85}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

// ---------------------------------------------------------------------------------------
// THE MODULE
// ---------------------------------------------------------------------------------------
registerModule(
  { type: GAME, title: 'Word builder', core: 'new',
    description: 'A few big letters: find the words they make, or unscramble one word. The letters are read aloud. Answer by voice, with '
      + 'a switch, or by touch. Each player gets more letters and harder words as the words come easily.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: START_VOICE },
  (ctx) => {
    const rand = ctx.rand || Math.random;
    let cfgNow = { ...DEFAULTS };
    let api = null;
    let current = null;          // the set on screen (one player's)
    let keyHints = 0;            // hints asked for with the Hint stop / "hint", this word
    let engineHints = 0;         // hints the miss flow gave, this word
    let unsubBack = null;
    let unsubPlay = null;
    const sets = new Map();      // player id -> their set
    // ---- THE JUMBLE (2026-12-22; the header) ----
    const finals = new Map();    // player id -> their round toward a final answer: { word, letters, at }
    let jumbles = { of: null, list: [] };
    const jumbling = () => cfgNow.play === JUMBLE;
    const clueOf = (w) => clueFromMeaning(w, meaningOf(w));
    // This panel's jumbles, made again only when the word list has grown. A word the screen holds back is not one of them.
    function jumbleBank() {
      const tier = cfgNow.sharedWords === false ? HAND_TIER : TIER;
      const level = wordLevel.get();
      if (jumbles.of !== tier || jumbles.level !== level) {
        const list = buildJumbles(tier);
        const ok = new Set(allowedWords(list.map((j) => j.root), level));
        jumbles = { of: tier, level, list: list.filter((j) => ok.has(j.root)) };
      }
      // "Letters, at most" holds here too, but never under the shortest jumble, or there would be none.
      const cap = Math.max(JUMBLE_MIN, maxLetters());
      return jumbles.list.filter((j) => j.letters.length <= cap);
    }
    let need = null;             // while a circled letter is being dealt: the letter the next word must have
    function dealJumble(p) {
      const st = sets.get(p.id);
      if (st && !st.done) { keyHints = 0; engineHints = 0; current = st; return st; }
      const clue = (w) => (cfgNow.jumbleClues === false ? '' : clueOf(w));
      let round = null;
      if (cfgNow.finalAnswer === true) {
        round = finals.get(p.id) || newFinal(jumbleBank().filter((j) => j.tier === 1), { rand, clueOf });
        if (round) finals.set(p.id, round);
      }
      let next = null;
      if (round && round.at >= FINAL_LETTERS) {
        next = newJumble({ id: `jb-final-${round.word}`, root: round.word, letters: round.letters }, { clue: clue(round.word), final: true });
      } else {
        need = round ? { letter: round.letters[round.at], not: round.word } : null;
        const q = session.deal(JUMBLE, { player: p });
        need = null;
        if (q) next = newJumble(q, { clue: clue(q.root), circle: round ? q.root.indexOf(round.letters[round.at]) : null });
      }
      if (!next) { current = null; return null; }
      sets.set(p.id, next);
      keyHints = 0;
      engineHints = 0;
      current = next;
      return next;
    }
    // One jumble is over, found or shown: the round moves to its next circle, or starts again after the final answer.
    function jumbleOver(st) {
      st.done = true;
      const pid = [...sets].find(([, s]) => s === st)?.[0];
      const round = finals.get(pid);
      if (!round) return;
      if (st.final) finals.delete(pid);
      else if (st.circle != null) round.at += 1;
    }

    // ---- PLAYING TOGETHER (2026-10-12; the header): rounds of one word each, over a game room ----
    // This game together's turn, for turns.js: `turn` in the round, an index into players() as they are now (somebody can leave), and `round`, from 1 (0: none yet).
    const go = { get players() { return players(); }, turn: 0, round: 0 };
    let totals = {};             // seat -> words found, this game together
    let ended = false;           // the last round is over
    let playedIn = '';           // the room this game's rounds belong to (a new room is a new game)
    let turnNow = null;          // { player, item, intro, said } here; { player, remote, done, serial } elsewhere;
                                 // { player, item, guest, answered } on a screen that joined
    let lastTable = null;        // { players, totals }: the table of the game together that just ended
    let guestTurn = null;        // { seat, serial, round, category, dealt }: the host's turn for one of this screen's seats
    let remoteSerial = 0;
    let remoteTimer = null;
    const phase = () => { try { return api?.engine.snapshot().phase || 'idle'; } catch { return 'idle'; } };
    const together = createTogether(ctx, {
      game: GAME, title: 'Word builder',
      getApi: () => api, phase: () => phase(),
      localPlayers: () => session.players(),
      onTurn: (t) => onRoomTurn(t),
      onAnswer: (a) => remoteDone(a),
      remoteNow: () => (turnNow?.remote && !turnNow.done
        ? { seat: turnNow.player.seat, serial: turnNow.serial, name: turnNow.player.name } : null),
      skipRemote: (why) => {
        if (turnNow?.remote && !turnNow.done) remoteDone({ seat: turnNow.player.seat, serial: turnNow.serial, right: false, points: 0, skipped: true, why });
      },
      publish: () => publish(),
      tableLine: () => {
        const ps = players();
        return ps.length > 1 ? `<p class="wg-count" data-score>${esc(scoreWords(ps, totalsNow()).replace(/, /g, ' · '))}</p>` : '';
      },
      onGuestDone: () => { turnNow = null; guestTurn = null; },
      beforeEnd: () => {
        // Keep the table to show under Play again (on the host and on a screen that joined alike).
        try { if (roundNow() > 0) lastTable = { players: players(), totals: { ...totalsNow() } }; } catch { lastTable = null; }
        stopRemoteTimer();
        guestTurn = null;
        if (turnNow?.remote && !turnNow.done) turnNow.done = true;     // the seat is gone with the room
      },
      afterEnd: ({ wasGuest }) => { if (wasGuest) turnNow = null; },
    });
    const R = () => together.room();
    const inRoom = () => together.inRoom();
    const isHost = () => together.isHost();
    const isGuest = () => together.isGuest();
    // The turn order: the room's seats, wherever they sit; this screen's own players when not in a room.
    const players = () => together.players(session.players());
    const tkey = (p) => p?.seat || p?.id;
    const totalsNow = () => (isGuest() ? (R().state().totals || {}) : totals);
    const roundNow = () => (isGuest() ? Number(R().state().round) || 0 : go.round);
    const roundsSet = () => {
      const n = Math.floor(Number(cfgNow.togetherRounds));
      return Number.isFinite(n) && n >= 0 ? n : DEFAULTS.togetherRounds;
    };

    // The screen's person's level is kept WITH THEM, the same on each of their screens, with their own
    // start in this game, else their usual one; everybody else's stays on this screen's row; a refused save merges, entry by
    // entry (adaptive_play.js openPersonLadder).
    const ladderRows = openPersonLadder(ctx, { gameKey: GAME, onChange: () => api?.render() });
    // (2026-11-23) The screen's "Words the games may use" (word_filter.js), read at each set dealt.
    const wordLevel = createWordLevel({ makeState: ctx.makeState, who: ctx });
    wordLevel.load();
    // (2026-11-23, note GM 3) The researched words join the list when they arrive (shared_words.js): a board is never
    // empty waiting for them. Once per page; a set already dealt keeps its words.
    const stopShared = whenSharedWords((m) => {
      const n = addWords([...m.values()].map((e) => ({ word: e.word, tier: tierOfLevel(e.level) })));
      if (n) { try { api?.render(); } catch { /* not drawn yet */ } }
    });
    const store = ladderRows.store;
    let ladderSeen = false;
    const maxLetters = () => lettersCap(cfgNow.maxLetters, ladderRows.startFor(ctx.personId || null));
    const session = createAdaptiveSession({
      cfg: () => cfgNow,
      // (2026-11-23) The live list (the shared words joined), or this game's own when the panel says so.
      bankFor: (game) => (game === JUMBLE
        ? jumbleBank().filter((j) => !need || (j.root !== need.not && j.root.includes(need.letter)))
        : (cfgNow.sharedWords === false ? HAND_PUZZLES : PUZZLES).filter((p) => p.letters.length <= maxLetters())),
      store,
      rand,
      now: typeof ctx.now === 'function' ? ctx.now : () => Date.now(),
      personId: () => ctx.personId || null,
      startFor: ladderRows.startFor, startMark: ladderRows.startMark,
      playersHost: ladderRows.playersHost,   // players: the screen's players (player_picker.js)
      onChange: () => { if (!ladderSeen) { ladderSeen = true; ladderArrived(); } api?.render(); },
    });
    ladderRows.attach(session);
    // THE SAVED LEVELS ARRIVE A MOMENT AFTER THE FIRST DEAL (the state handle loads asynchronously),
    // so the first letters were picked as if everybody were new. A set nobody has found a word in yet
    // is put back, and the one on screen is dealt again if nothing has been typed into it: otherwise
    // a level-4 player would spend a whole set on three letters after every reload.
    function ladderArrived() {
      for (const [pid, st] of [...sets]) if (!st.found.length && !st.bonusFound.length) sets.delete(pid);
      // Playing together, a skip would pass the turn on: the set on screen stays as it was dealt.
      if (together.roomBusy()) return;
      const s = api?.engine.snapshot();
      if (s && s.phase === 'asking' && !s.entry && !s.misses && current && !current.found.length && !keyHints) api.engine.skip();
    }

    // A word somebody gave up on after using the Hint stop (no miss, so the engine reports nothing):
    // it was hard, and the ladder should hear so.
    function flushPending() {
      const d = session.dealt();
      if (d && current && d.id === current.id && keyHints > 0) session.record({ item: current, right: false, skipped: true });
    }

    // THIS player's letters, on their own ladder: the set they have going, else a new one. (`player`: one of this
    // screen's players - their ladder id finds them in the session's own list, so a seat's room index never reaches
    // the ladder.) Call flushPending() first.
    function dealFor(p) {
      if (jumbling()) return dealJumble(p);
      let st = sets.get(p.id);
      const q = st && !st.done ? session.deal(GAME, { again: st.id, player: p }) : session.deal(GAME, { player: p });
      if (!q) { current = null; return null; }
      if (!st || st.done || q.id !== st.id) {
        st = newSet(q, { wordsPerSet: cfgNow.wordsPerSet, wordLevel: wordLevel.get() });
        sets.set(p.id, st);
      }
      keyHints = 0;
      engineHints = 0;
      current = st;
      return st;
    }
    function deal() {
      flushPending();
      // On one screen again after a game together: its table is not this game's.
      lastTable = null;
      const st = dealFor(session.currentPlayer());
      return st ? [st] : [];
    }

    // ---- PLAYING TOGETHER: the turns (the layer itself is game_together.js) ----
    function newGame() {
      go.round = 0; go.turn = 0; totals = {}; ended = false; turnNow = null; lastTable = null;
      stopRemoteTimer();
    }
    // The words before a word: the round when it starts, then whose turn it is.
    function introFor(player, ps, fresh) {
      const c = cfgNow;
      const parts = [];
      if (fresh && go.turn === 0) {
        const n = roundsSet();
        parts.push(fill(n ? c.roundLine : c.roundLineNoEnd, { round: go.round, rounds: n }));
      }
      const turnLine = ps.length > 1 ? fill(c.turnLine, { player: player.name || `Player ${player.index + 1}` }) : '';
      return { full: [...parts, turnLine].filter(Boolean).join(' '), turn: turnLine };
    }
    function prefixFor(st) {
      if (!inRoom() || !turnNow || turnNow.item !== st) return session.askPrefix();
      if (turnNow.said) return turnNow.intro.turn ? `${turnNow.intro.turn} ` : '';
      turnNow.said = true;
      return turnNow.intro.full ? `${turnNow.intro.full} ` : '';
    }
    /** THE HOST: the next turn - the next seat, wherever it sits (a new round when it is due). */
    function hostItems() {
      flushPending();
      const code = R()?.code?.() || '';
      if (phase() === 'done' || playedIn !== code) { newGame(); playedIn = code; }
      const ps = players();
      let fresh = false;
      if (turnNow) {                            // the last turn is over...
        if (turnNow.remote && !turnNow.done) return null;   // ...unless it is still being played on another screen
        turnNow = null;
        fresh = passTurn(go);
      }
      if (go.round === 0) { go.round = 1; go.turn = 0; fresh = true; }
      const player = playerAt(ps, go.turn);
      if (player.remote) return remoteTurn(player, ps, fresh);
      const st = dealFor(player);
      if (!st) return [];
      turnNow = { player, item: st, intro: introFor(player, ps, fresh), said: false };
      publish();
      return [st];
    }
    /** Asked before the next word: was that the last turn of the last round? (The host's; a game alone never ends.) */
    function over() {
      if (!isHost() || !turnNow) return false;
      const n = roundsSet();
      if (!n) return false;
      if (go.round >= n && isLastTurn(go)) { ended = true; publish(); return true; }
      return false;
    }
    function stopRemoteTimer() {
      if (remoteTimer != null) { try { together.roomClear(remoteTimer); } catch { /* gone */ } }
      remoteTimer = null;
    }
    // A turn that belongs to a seat on another screen: sent there, with this room's one category and nothing else.
    function remoteTurn(player, ps, fresh) {
      remoteSerial += 1;
      const serial = remoteSerial;
      const intro = introFor(player, ps, fresh);
      turnNow = { player, remote: true, done: false, serial, intro };
      R().turn({ seat: player.seat, serial, round: Math.min(999, go.round), category: { ...TOGETHER_CATEGORY } });
      publish();
      // The round and whose turn it is, said here too: the people at this screen are in the same game.
      try { api?.say?.(intro.full); } catch { /* silent */ }
      stopRemoteTimer();
      remoteTimer = together.roomSet(() => { remoteTimer = null; remoteDone({ seat: player.seat, serial, right: false, points: 0, skipped: true, why: 'time' }); }, REMOTE_TURN_MS);
      return null;
    }
    /** A result for the turn out at another screen (the room, the server's skip, "Skip their turn", or the backstop). */
    function remoteDone(a) {
      if (!turnNow?.remote || turnNow.done || !a || a.seat !== turnNow.player.seat || a.serial !== turnNow.serial) return;
      stopRemoteTimer();
      turnNow.done = true;
      const pts = a.right === true ? Math.max(0, Math.min(WORD_POINTS, Math.floor(Number(a.points) || 0))) : 0;
      const k = tkey(turnNow.player);
      totals = { ...totals, [k]: (totals[k] || 0) + pts };
      const n = roundsSet();
      const last = !!n && go.round >= n && isLastTurn(go);
      if (last) { ended = true; publish(); api?.engine.end(); }
      else { publish(); api?.engine.refresh(); }
      api?.render();
    }
    /** The host's view of the game, to every screen in the room. Only the host sends it; the server checks it. */
    function publish() {
      if (!isHost()) return;
      const ph = phase();
      const tot = {};
      for (const p of players()) if (p.seat) tot[p.seat] = Math.min(99999, totals[p.seat] || 0);
      R().update({
        phase: ended || ph === 'done' ? 'done' : (api?.begun?.() ? 'playing' : 'lobby'),
        round: Math.min(999, go.round), rounds: Math.min(99, roundsSet()),
        category: go.round > 0 ? { ...TOGETHER_CATEGORY } : null, turn: turnNow?.player?.seat || null, totals: tot,
      });
    }
    // ---- A SCREEN THAT JOINED: its turns come from the host; only the result goes back ----
    function guestAnswer(t, { right = false } = {}) {
      try {
        R()?.answer({ seat: t.seat, serial: t.serial, category: { group: TOGETHER_CATEGORY.group, id: TOGETHER_CATEGORY.id },
          right: !!right, points: right ? WORD_POINTS : 0 });
      } catch { /* gone */ }
    }
    function guestItems() {
      flushPending();
      // A turn that ended with no word (new letters before any try): still answered, as nothing found.
      if (turnNow?.guest && !turnNow.answered) { turnNow.answered = true; guestAnswer(turnNow.guest); }
      turnNow = null;
      const t = guestTurn;
      if (!t || t.dealt) return null;
      t.dealt = true;
      const player = players().find((p) => p.here && p.seat === t.seat);
      if (!player) { guestAnswer(t); return null; }
      const st = dealFor(player);
      if (!st) { guestAnswer(t); return null; }
      const line = players().length > 1 ? fill(cfgNow.turnLine, { player: player.name || 'Player' }) : '';
      turnNow = { player, item: st, guest: t, answered: false, intro: { full: line, turn: line }, said: false };
      return [st];
    }
    function onRoomTurn(t) {
      if (!isGuest() || !t || !t.seat) return;
      guestTurn = { ...t, dealt: false };
      if (!api) return;
      if (!api.begun()) { api.start(); return; }
      if (phase() === 'done') api.engine.press('restart');
      else api.engine.refresh();
    }
    function items() {
      if (!inRoom()) return deal();
      return isGuest() ? guestItems() : hostItems();
    }
    // The chips in front of the word, playing together: the round, and whose turn (here or elsewhere).
    function chip(p) {
      if (!p) return '';
      const initial = esc((String(p.name || '').trim()[0] || '•').toUpperCase());
      return `<span class="qz-turn" data-turn="${esc(p.id)}"><span class="qz-token" data-p="${p.index % MAX_PLAYERS}" aria-hidden="true">${initial}</span>${esc(p.name)}</span>`;
    }
    function turnHtml(s) {
      if (!inRoom()) return session.turnHtml(s, jumbling() ? JUMBLE : GAME);
      if (s.phase === 'done') return '';
      const st = isGuest() ? R().state() : null;
      const rn = roundNow();
      if (!rn) return '';
      const whoP = turnNow?.player || (st ? players().find((p) => p.seat === st.turn) : null);
      const n = st ? Number(st.rounds) || 0 : roundsSet();
      const roundBit = `<span class="qz-turn qm-round" data-round="${rn}">${esc(n ? `Round ${rn} of ${n}` : `Round ${rn}`)}</span>`;
      return roundBit + (players().length > 1 && whoP ? chip(whoP) : '');
    }
    const tableHtml = (ps, tot) => {
      const sorted = [...ps].sort((a, b) => (tot[tkey(b)] || 0) - (tot[tkey(a)] || 0));
      const top = sorted.length ? (tot[tkey(sorted[0])] || 0) : 0;
      return `<ol class="qm-table" data-table>${sorted.map((p) => `<li data-player="${esc(p.id)}"${(tot[tkey(p)] || 0) === top && top > 0 ? ' data-top' : ''}>`
        + `<b>${esc(p.name || 'You')}</b><span>${tot[tkey(p)] || 0}</span></li>`).join('')}</ol>`;
    };

    const totalHints = () => keyHints + engineHints;
    function askHint() {
      if (!current) return;
      const w = target(current);
      if (totalHints() < Math.max(1, w.length - 1)) keyHints += 1;
    }
    function newLetters() {
      if (!current) return;
      current.done = true;
      // A final answer left alone: the next round has other circles.
      if (current.final) finals.delete([...sets].find(([, s]) => s === current)?.[0]);
      api?.engine.skip();
    }

    const adapter = {
      items: () => items(),
      over: () => over(),
      // The end of a game together: the table, said. (A game alone ends with the usual words.)
      doneLine: (c) => {
        publish();                              // the host's "done" (the end, or a "stop") reaches every screen
        const fin = inRoom() && (ended || (isGuest() && R().state().phase === 'done'));
        return fin ? fill(c.endLine, { scores: scoreWords(players(), totalsNow()) }) : '';
      },
      empty: () => 'There are no letters for this game yet.',
      entry: () => 'letters',
      ask(st, c) {
        const letters = spaced(st.letters);
        if (st.kind === JUMBLE) {
          const lines = [fill(st.final ? c.askFinal : c.askJumble, { letters }), st.clue ? fill(c.jumbleClue, { clue: spokenClue(st.clue) }) : '',
            keyHints > 0 ? fill(c.hintLine, { hint: hintText(st, totalHints(), c) }) : ''];
          return prefixFor(st) + lines.filter(Boolean).join(' ');
        }
        const left = toFind(st).length;
        const begun = st.found.length + st.bonusFound.length > 0;
        let line = begun ? fill(c.askMore, { letters, left: plural(left, 'word', 'words') }) : fill(c.askLetters, { letters });
        if (keyHints > 0) line += ` ${fill(c.hintLine, { hint: hintText(st, totalHints(), c) })}`;
        return prefixFor(st) + line;
      },
      judge: (st, v) => judgeWord(st, v),
      hint(st, n, c) {
        engineHints = Math.max(engineHints, n);
        return hintText(st, n + keyHints, c);
      },
      answer: (st) => target(st),
      explain(st, answer, c) {
        const w = lettersOnly(answer);
        const word = up(w);
        st.lastWord = w;
        if (st.kind === JUMBLE) {
          return st.final ? fill(c.explainFinal, { word })
            : st.circle != null ? fill(c.explainCircled, { word, letter: up(st.required[0][st.circle]) }) : fill(c.explainJumble, { word });
        }
        // (2026-11-23) its meaning, from the shared words, after the line when "Say what a found word means" is on
        const means = c.sayMeaning ? meaningOf(w) : '';
        const tail = means ? ` ${means}` : '';
        if (st.bonus.includes(w)) return fill(c.explainBonus, { word }) + tail;
        const left = toFind(st).filter((x) => x !== w).length;
        return (left ? fill(c.explainWord, { word, left: plural(left, 'more', 'more') }) : fill(c.explainLast, { word })) + tail;
      },
      maxEntry: (st) => st.letters.length,
      vocab: (st) => [...st.required, ...st.bonus, ...Object.keys(COMMANDS), ...LETTER_WORDS],
      heardText: (v) => up(lettersOnly(v)),
      fromVoice: (st, { text }) => readVoice(st, text),
      command(cmd) {
        if (cmd === 'hint') { askHint(); return 'ask'; }
        if (cmd === 'new') { newLetters(); return true; }
        return null;
      },
      unknownLine(value, c) {
        const w = lettersOnly(value);
        const st = current;
        // Whatever was typed is taken away, so the next try starts from all the letters.
        Promise.resolve().then(() => api?.engine.clearEntry());
        if (st?.kind === JUMBLE) return c.jumbleShortLine;
        if (!w || w.length < MIN_WORD) return c.shortLine;
        if (st && (st.found.includes(w) || st.bonusFound.includes(w))) return fill(c.alreadyLine, { heard: up(w) });
        return fill(c.notListedLine, { heard: up(w) });
      },
    };

    // The letters still to use, then the stops. A used-up letter row is left out rather than sent
    // empty: the board drops empty rows when it draws, and a touched key is found by its row number.
    const keyBoard = (s) => {
      const st = s.item;
      const letters = remaining(st.letters, s.entry).map((l) => ({ key: l, label: l.toUpperCase() }));
      if (st.kind === JUMBLE) {
        // No Check: the last letter checks it. (A line of eight letters is two rows, so the keys stay big.)
        const per = letters.length > 5 ? Math.ceil(letters.length / 2) : letters.length || 1;
        return [letters.slice(0, per), letters.slice(per), [{ cmd: 'erase', label: 'Undo' }, { view: 'hint', label: 'Show me a letter' },
          { cmd: 'repeat', label: 'Hear it' }, { view: 'new', label: 'New letters' }]].filter((r) => r.length);
      }
      const stops = [{ cmd: 'check', label: 'Check' }, { cmd: 'erase', label: 'Undo' }, { view: 'hint', label: 'Hint' },
        { cmd: 'repeat', label: 'Hear it' }, { view: 'new', label: 'New letters' }];
      return letters.length ? [letters, stops] : [stops];
    };

    const view = {
      topic: () => 'words', factsNow: () => !inRoom() && !!current && !toFind(current).length,      // once the letters are finished, not after each word
      askHtml(s) {
        const st = s.item;
        if (st.kind === JUMBLE) return st.final ? 'The final answer: unscramble the circled letters' : 'Unscramble the word';
        const left = toFind(st).length;
        const begun = st.found.length + st.bonusFound.length > 0;
        return `${esc(begun ? 'Make another word' : 'Make a word')} <span class="qz-note" data-left>${esc(plural(left, 'word', 'words'))} to find</span>`;
      },
      left(s, c) {
        const st = s.item;
        if (st.kind === JUMBLE) {
          const clue = st.clue ? `<li class="wb-clue" data-clue>${esc(st.clue)}</li>` : '';
          const round = st.circle != null ? [...finals.values()].find((f) => f.letters[f.at] === st.required[0][st.circle]) : null;
          const got = round ? `<li><ul class="wb-boxes" data-circles aria-label="circled letters">${round.letters.map((l, i) => (
            `<li class="wb-box" data-circle>${i < round.at ? esc(up(l)) : '&nbsp;'}</li>`)).join('')}</ul></li>` : '';
          return clue || got ? `<ul class="wb-found">${clue}${got}</ul>` : '';
        }
        const rows = st.required.map((w) => {
          if (st.found.includes(w)) {
            return `<li class="wb-word" data-word="${esc(w)}"${st.revealed.includes(w) ? ' data-revealed' : ''}>${esc(up(w))}</li>`;
          }
          return c.showBlanks === false ? '' : `<li class="wb-word" data-blank aria-label="${w.length} letters">${'_ '.repeat(w.length).trim()}</li>`;
        }).join('');
        const bonus = st.bonusFound.length ? `<li class="wb-bonus" data-bonus>Bonus: ${esc(st.bonusFound.map(up).join(', '))}</li>` : '';
        // (2026-11-23) The last word found and what it means (shared_words.js), when the panel shows meanings.
        const means = c.showMeaning !== false && st.lastWord ? meaningOf(st.lastWord) : '';
        const meaning = means ? `<li class="wb-meaning" data-meaning><b>${esc(up(st.lastWord))}</b>: ${esc(means)}<small data-credit>${esc(creditOf(st.lastWord))}</small></li>` : '';
        return `<ul class="wb-found" data-found>${rows}${bonus}${meaning}</ul>`;
      },
      entryHtml(s, c) {
        if (s.item.kind === JUMBLE) {
          // One box for each letter: what was typed, else a letter that was shown.
          const w = target(s.item);
          const shown = keyHints > 0 ? Math.min(totalHints(), w.length - 1) : 0;
          return `<ul class="wb-boxes" data-entry aria-label="typed so far">${[...w].map((ch, i) => {
            const t = s.entry[i] || (i < shown ? ch : '');
            return `<li class="wb-box"${i === s.item.circle ? ' data-circle' : ''}${t && !s.entry[i] ? ' data-hinted' : ''}>${esc(up(t)) || '&nbsp;'}</li>`;
          }).join('')}</ul>`;
        }
        const typed = up(s.entry).split('');
        const cells = typed.map((l) => `<span>${esc(l)}</span>`).join(' ') || '<span class="qz-blank">…</span>';
        const hint = keyHints > 0 ? `<p class="wg-hint" data-key-hint>${esc(hintText(s.item, totalHints(), c))}</p>` : '';
        return `<p class="qz-entry" data-entry aria-label="typed so far">${cells}</p>${hint}`;
      },
      board: (s) => keyBoard(s),
      onKey(k, a) {
        if (k.view === 'hint') { askHint(); a.engine.press('repeat'); return; }
        if (k.view === 'new') newLetters();
      },
      pairHtml: (s) => `<div class="wg-pair" data-pair>${esc(up(lettersOnly(s.pair.answer)))}</div>`,
      turnHtml: (s) => turnHtml(s),
      onResult(r) {
        const st = r.item;
        if (st && st === current) {
          const w = lettersOnly(r.right ? r.answer : (r.revealed ? target(st) : ''));
          if (w && r.right && st.bonus.includes(w)) { if (!st.bonusFound.includes(w)) st.bonusFound.push(w); }
          else if (w && (r.right || r.revealed)) {
            if (!st.found.includes(w)) st.found.push(w);
            if (r.revealed && !st.revealed.includes(w)) st.revealed.push(w);
          }
          if (st.kind === JUMBLE) { if (r.right || r.revealed) jumbleOver(st); } else if (!toFind(st).length) st.done = true;
        }
        session.record({ ...r, hintsGiven: (r.hintsGiven || 0) + keyHints });
        keyHints = 0;
        // Playing together: the word is this turn's. On the host it goes on the table; on a screen that joined, only
        // { seat, right, points } goes back (game_rooms.py holds it to that) - never the word or the letters.
        if (inRoom() && turnNow && !turnNow.remote && st === turnNow.item) {
          const pts = r.right === true ? WORD_POINTS : 0;
          if (turnNow.guest) {
            if (!turnNow.answered) { turnNow.answered = true; guestAnswer(turnNow.guest, { right: r.right === true }); }
          } else {
            const k = tkey(turnNow.player);
            totals = { ...totals, [k]: (totals[k] || 0) + pts };
            publish();
          }
        }
      },
      allowAward: () => session.allowAward(),
      scoreDetail: (s) => (inRoom() ? scoreWords(players(), totalsNow())
        : session.scoreDetail() || (s.rightCount ? plural(s.rightCount, 'word', 'words') : '')),
      scoreLine: (s) => (inRoom() ? scoreWords(players(), totalsNow()).replace(/, /g, ' · ')
        : session.scoreDetail() || `${plural(s.rightCount, 'word', 'words')} found.`),
      // Playing together (game_together.js): the table under Play again, the waiting lines, the lobby and its sheet.
      doneHtml: () => (lastTable ? tableHtml(lastTable.players, lastTable.totals)
        : (inRoom() && roundNow() > 0 ? tableHtml(players(), totalsNow()) : '')),
      waitingHtml: () => together.waitingHtml(),
      sheetHtml: (s) => together.sheetHtml(s),
      onClick: (e) => together.onClick(e),
      onMove: (m) => together.onMove(m),
      pointNote: (game, item, answer) => `word builder: ${lettersOnly(answer)}`,
      onConfig(c, prev) {
        cfgNow = c;
        // A jumble is one word of a known length, so the last letter checks it, and a miss is a wrong order (the header).
        if (c.play === JUMBLE) Object.assign(c, { checkWhenFull: true, switchWrongLine: c.jumbleWrongLine, wrongLine: c.jumbleHeardLine });
        ladderRows.onConfig(c);
        // "What to play" (or the circles) changed with letters on screen: put back, and dealt the new way.
        if (prev && (prev.play !== c.play || prev.finalAnswer !== c.finalAnswer)) {
          sets.clear();
          finals.clear();
          current = null;
          keyHints = 0;
          if (api?.begun() && !together.roomBusy()) api.engine.skip();
        }
      },
      init(a) {
        api = a;
        ensureStyle(ctx.mount?.ownerDocument || (typeof document !== 'undefined' ? document : null));
        // The `back` verb is Undo here: one switch's way to take a letter back.
        try { unsubBack = a.bus.subscribe(`${GAME}/back`, () => a.engine.erase()); } catch { unsubBack = null; }
        // A spoken "play word builder" (a route) with the game already on screen: carry on playing.
        try {
          unsubPlay = a.bus.subscribe(`${GAME}/play`, () => {
            const ph = a.engine.snapshot().phase;
            a.engine.press(ph === 'done' ? 'restart' : ph === 'another' ? 'more'
              : (ph === 'celebrate' || ph === 'answer') ? 'continue' : 'repeat');
          });
        } catch { unsubPlay = null; }
        // Playing together: the join page's room (ctx.autoJoin), and the call's asks (ctx.onGameAsk).
        together.init();
      },
      destroy: () => {
        stopRemoteTimer();
        together.destroy();
        session.destroy();
        try { if (typeof unsubBack === 'function') unsubBack(); } catch { /* gone */ }
        try { if (typeof unsubPlay === 'function') unsubPlay(); } catch { /* gone */ }
        ladderRows.destroy();
        wordLevel.destroy();
        stopShared();
      },
    };

    const inner = quizModule({ type: GAME, title: 'Word builder', scoreLabel: 'Word builder: words found',
      // `gameKey`: so "play word builder" said aloud (input_speech.js ROUTES, `word_builder/play`) reaches it -
      // one game, but asking for it by name is pressing Start (2026-10-02; before, nothing answered that topic).
      games: { [GAME]: adapter }, defaults: DEFAULTS, gameKey: 'game', view, facts: true, startGate: true, autostart: DEFAULTS.autostart })(ctx);
    inner.__session = session;
    inner.__sets = sets;
    inner.__current = () => current;
    // For the suites: the game together as this screen sees it (the same shape as Quiz mix's __mix where it overlaps).
    inner.__together = () => ({ round: go.round, turnIdx: go.turn, totals: { ...totals }, ended, turnNow, players: players(), lastTable,
      room: R() ? { phase: R().phase(), role: R().role(), code: R().code(), you: R().you(), seats: R().seats(),
        state: R().state(), waiting: R().waiting() } : null,
      sheet: together.sheet(), note: together.note(), showLobby: together.showLobby(), guestTurn,
      totalsNow: { ...totalsNow() }, asked: together.asked(),
      act: (a, arg) => together.act(a, arg), join: (c) => together.joinRoom(c), open: (o) => together.startRoom(o),
      stop: () => together.stop() });
    // Asked from the call, handed straight in (the kiosk's call view opens this panel for an ask, then gives it the ask).
    inner.askTogether = (a) => together.onAsk(a);
    return inner;
  },
);
