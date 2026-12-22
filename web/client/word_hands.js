// word_hands.js — THE RULES OF WORD HANDS, a card game of words (row 2.711). Pure: no DOM, no timers, no network.
//
// The hands grow, three cards in the first round and ten in the last. A turn is: take a card (a new one, or the one on
// top of the thrown pile), then throw one away. Somebody whose whole hand makes words, with one card left to throw,
// GOES OUT: everybody else has one more turn, and the hands are counted. A card in a word counts for you, a card left
// over counts against you. The table is `modules/word_hands.js`.
//
// THE WORDS ARE THE SITE'S OWN (nothing new was brought in): what a PERSON may play is the word builder's accept list
// (word_builder_accept.js, from SCOWL, whose notice travels in that file) and its asked-for list. What the COMPUTER plays,
// and what a hint shows, is only the asked-for list (word_builder_words.js plus the researched words), whose tiers say how
// common a word is: a computer that wins with a word nobody has met is no fun, and "you could have gone out" is only
// fair about words a person knows.
//
// TWO-LETTER WORDS are the one list written here. The word builder leaves them out, rightly for a game of FINDING words;
// a game that has to use up every card needs them (a hand of four or five is nearly always a two and a two, or a three).
//
// THE CARDS: one letter each, except that Q comes as "Qu", because a Q alone is nearly always a stuck card. Inside this
// file a card's face is one small letter, and 'q' means Qu.

import { ACCEPT } from './word_builder_accept.js';
import { TIER } from './word_builder_words.js';
import { heldBack, DEFAULT_WORD_LEVEL } from './word_filter.js';

export const TWO_LETTER = Object.freeze(('ah am an as at ax be by do go ha he hi if in is it me my no of oh on or ow ox '
  + 'pa so to up us we').split(' '));

// HOW MANY OF EACH CARD, ARGUED: 104 cards, about as often as the letters turn up in everyday words, with the hard ones
// (J, Q, X, Z) once each so they are an event and not a burden. 104 is enough for four hands of ten and a pile to draw from.
export const DECK = Object.freeze({ a: 9, b: 2, c: 3, d: 4, e: 12, f: 2, g: 3, h: 3, i: 8, j: 1, k: 2, l: 5, m: 3,
  n: 6, o: 8, p: 3, q: 1, r: 6, s: 5, t: 6, u: 4, v: 1, w: 2, x: 1, y: 3, z: 1 });

// THE LETTER SCORES: the values letter-tile games commonly use (Mike, 2026-12-22: "the standard scores"). A setting.
export const LETTER_POINTS_TEXT = 'A1 B3 C3 D2 E1 F4 G2 H4 I1 J8 K5 L1 M3 N1 O1 P3 Q10 R1 S1 T1 U1 V4 W4 X8 Y4 Z10';
const readPoints = (text) => {
  const out = {};
  for (const m of String(text == null ? '' : text).toLowerCase().matchAll(/([a-z])\s*[:=]?\s*(\d{1,2})(?!\d)/g)) out[m[1]] = Number(m[2]);
  return out;
};
const STANDARD = Object.freeze(readPoints(LETTER_POINTS_TEXT));
/** "A1 B3 C3 ..." as { a: 1, b: 3, ... }. A letter left out, or not readable, keeps its usual score. */
export const parsePoints = (text) => ({ ...STANDARD, ...readPoints(text) });

export const FIRST_HAND = 3;
export const LAST_HAND = 10;
export const MAX_COMPUTERS = 3;

/** What a card shows: "Qu", or the capital letter. */
export const faceLabel = (f) => (f === 'q' ? 'Qu' : String(f).toUpperCase());
/** Card faces as the word they spell: ['q','i','t'] -> 'quit'. */
export const spell = (faces) => faces.map((f) => (f === 'q' ? 'qu' : f)).join('');
/** A word as card faces, or null when these cards cannot spell it (a q with no u after it). */
export function facesOf(word) {
  const t = String(word).replace(/qu/g, '1');
  return t.includes('q') ? null : [...t.replace(/1/g, 'q')];
}
const sum = (faces, pts) => faces.reduce((n, f) => n + (pts[f] || 0), 0);

// ---- which words count --------------------------------------------------------------------
const ACCEPT_SET = new Set(ACCEPT);
const TWO_SET = new Set(TWO_LETTER);
/** May a person play this word? */
export function isWord(word, { two = true, wordLevel = DEFAULT_WORD_LEVEL } = {}) {
  const w = String(word).toLowerCase();
  if (heldBack(w, wordLevel)) return false;
  return w.length === 2 ? two && TWO_SET.has(w) : (ACCEPT_SET.has(w) || Object.hasOwn(TIER, w));
}

/** The common words up to a tier and a length, ready for `bestWords`. One word for each set of letters, the commonest. */
export function vocabulary({ tier = 2, longest = 8, two = true, wordLevel = DEFAULT_WORD_LEVEL } = {}) {
  const words = Object.keys(TIER).filter((w) => TIER[w] <= tier && w.length <= longest)
    .sort((a, b) => TIER[a] - TIER[b] || a.localeCompare(b));
  const byCards = new Map();
  for (const w of (two ? [...TWO_LETTER, ...words] : words)) {
    const faces = heldBack(w, wordLevel) ? null : facesOf(w);
    if (!faces) continue;
    const key = faces.slice().sort().join('');
    if (!byCards.has(key)) byCards.set(key, { word: w, key });
  }
  return [...byCards.values()];
}

/** `from` without the letters of `take` (both sorted strings), or null when they are not all there. */
function without(from, take) {
  let out = '';
  let j = 0;
  for (const ch of from) { if (j < take.length && ch === take[j]) j += 1; else out += ch; }
  return j === take.length ? out : null;
}

/**
 * THE BEST WAY TO LAY THESE CARDS: { words, left, value }, value = points in words. `leave`: exactly this many cards must be
 * left over (1 on a turn = going out), or null for any number. null when it cannot be done. Exact, not a guess: every
 * card is either left over or in one of the words that use it, and each remaining set of cards is worked out once.
 */
export function bestWords(faces, vocab, pts, { leave = null } = {}) {
  const all = faces.slice().sort().join('');
  const by = {};
  for (const v of vocab) {
    if (without(all, v.key) == null) continue;
    (by[v.key[0]] ||= []).push({ ...v, value: sum([...v.key], pts) });
  }
  const memo = new Map();
  const go = (s, k) => {
    if (!s) return k ? null : { value: 0, words: [], left: [] };
    const id = `${s}|${k}`;
    if (memo.has(id)) return memo.get(id);
    let best = null;
    if (k === null || k > 0) {
      const r = go(s.slice(1), k === null ? null : k - 1);
      if (r) best = { value: r.value, words: r.words, left: [s[0], ...r.left] };
    }
    // The first card is the smallest letter there, so a word using it begins, sorted, with it.
    for (const w of by[s[0]] || []) {
      const rest = without(s, w.key);
      const r = rest == null ? null : go(rest, k);
      if (r && (!best || r.value + w.value > best.value)) best = { value: r.value + w.value, words: [w.word, ...r.words], left: r.left };
    }
    memo.set(id, best);
    return best;
  };
  return go(all, leave);
}

// ---- the game: plain data, so it can be saved as it is ------------------------------------------
// { mode, level, sizes, round, players: [{ name, computer, hand: [{ id, f }], words: [[id]], total, turns }],
//   deck, pile, turn, phase: 'take' | 'play' | 'counted' | 'over', spelling: [id], out, called, last, results }
// Every move below changes the game it is given and says whether it did.
export function newGame({ computers = 0, level = 'easy', lastHand = LAST_HAND, rand = Math.random } = {}) {
  const n = Math.max(0, Math.min(MAX_COMPUTERS, Math.floor(computers) || 0));
  const top = Math.max(FIRST_HAND, Math.min(LAST_HAND, Math.floor(lastHand) || LAST_HAND));
  const g = { mode: n ? 'computer' : 'solo', level: LEVELS[level] ? level : 'easy',
    sizes: Array.from({ length: top - FIRST_HAND + 1 }, (_, i) => FIRST_HAND + i), round: -1,
    players: [{ name: 'You', computer: false, total: 0 },
      ...Array.from({ length: n }, (_, i) => ({ name: n > 1 ? `Computer ${i + 1}` : 'The computer', computer: true, total: 0 }))] };
  nextRound(g, rand);
  return g;
}

function shuffle(cards, rand) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

/** Deal the next round (one card more). The person always takes the first turn. false when there is no next round. */
export function nextRound(g, rand = Math.random) {
  if (g.round + 1 >= g.sizes.length) { g.phase = 'over'; return false; }
  g.round += 1;
  let id = 0;
  g.deck = shuffle(Object.entries(DECK).flatMap(([f, n]) => Array.from({ length: n }, () => ({ id: id++, f }))), rand);
  for (const p of g.players) { p.hand = g.deck.splice(0, g.sizes[g.round]); p.words = []; p.turns = 0; }
  g.pile = [g.deck.pop()];
  Object.assign(g, { turn: 0, phase: 'take', spelling: [], out: null, called: null, last: [], results: null });
  return true;
}

export const me = (g) => g.players[0];
export const topOf = (g) => g.pile[g.pile.length - 1] || null;
/** The hand's cards that are in no word yet. */
export const loose = (p) => { const used = new Set(p.words.flat()); return p.hand.filter((c) => !used.has(c.id)); };
export const cardsOf = (p, ids) => ids.map((i) => p.hand.find((c) => c.id === i)).filter(Boolean);
export const wordOf = (p, ids) => spell(cardsOf(p, ids).map((c) => c.f));

function draw(g, p, from, rand) {
  if (from === 'pile') { const c = g.pile.pop(); if (!c) return false; p.hand.push(c); return true; }
  // The deck ran out: the thrown cards, all but the top one, are shuffled and drawn from again.
  if (!g.deck.length) g.deck = shuffle(g.pile.splice(0, g.pile.length - 1), rand);
  if (!g.deck.length) return false;
  p.hand.push(g.deck.pop());
  return true;
}

/** Take a card: 'deck' or 'pile'. */
export function take(g, from, rand = Math.random) {
  if (g.phase !== 'take' || !draw(g, me(g), from, rand)) return false;
  g.phase = 'play';
  return true;
}
/** Add a card to the word being spelled. */
export function addLetter(g, id) {
  if (g.phase !== 'play' || g.spelling.includes(id) || !loose(me(g)).some((c) => c.id === id)) return false;
  g.spelling.push(id);
  return true;
}
/** Set the spelled word down. `ok(word)` says whether it is a word. */
export function setDown(g, ok = isWord) {
  if (g.phase !== 'play' || g.spelling.length < 2 || !ok(wordOf(me(g), g.spelling))) return false;
  me(g).words.push(g.spelling);
  g.spelling = [];
  return true;
}
/** Back one step: the last letter spelled, else the last word set down (or the word numbered `i`). */
export function pickUp(g, i = null) {
  const p = me(g);
  if (g.phase !== 'play') return false;
  if (i != null) return p.words.splice(i, 1).length > 0;
  if (g.spelling.length) { g.spelling.pop(); return true; }
  return !!p.words.pop();
}
/** Can the person go out now: every card in words but one? */
export const canGoOut = (g) => g.phase === 'play' && !g.spelling.length && loose(me(g)).length === 1;

/**
 * THROW A CARD AWAY, which ends the person's turn. When it was the last loose card, that is going out. Then the computers
 * play, up to the person's next turn or the end of the round. `env`: { everyday, common, pts, rand, soloCalls, countForMe,
 * vocabFor }: `everyday` the commonest words, `common` those and the next.
 *
 * ON YOUR OWN (Mike, 2026-12-22): "if you could have gone out that round, then it automatically says, okay, you could have
 * gone out and scores the points". So a card thrown from a hand that could have gone out, in everyday words, ends the round
 * there and counts it, as if somebody else had just gone out; `g.called` holds one way it could have been done.
 */
export function throwAway(g, id, env) {
  const p = me(g);
  if (g.phase !== 'play' || !loose(p).some((c) => c.id === id)) return false;
  const out = canGoOut(g);
  let missed = null;
  if (!out && g.mode === 'solo' && env.soloCalls !== false) missed = bestWords(p.hand.map((c) => c.f), env.everyday, env.pts, { leave: 1 });
  g.spelling = [];
  discard(g, p, id);
  g.last = [];
  if (g.mode === 'solo') {
    if (out) { g.out = 0; count(g, env); }
    else if (missed) { g.called = { words: missed.words, left: missed.left }; count(g, env); }
    else g.phase = 'take';
    return true;
  }
  if (out && g.out == null) g.out = 0;
  others(g, env);
  return true;
}
function discard(g, p, id) {
  g.pile.push(...p.hand.splice(p.hand.findIndex((c) => c.id === id), 1));
  p.turns += 1;
}

/** On your own: stop the round here and count it. The way on when no words will come. */
export function stopRound(g, env) {
  if (g.mode !== 'solo' || g.phase !== 'take') return false;
  count(g, env);
  return true;
}

function others(g, env) {
  for (let i = 1; i <= g.players.length; i++) {
    const at = i % g.players.length;
    if (g.out === at) { count(g, env); return; }     // round to whoever went out: everybody has had the last turn
    if (at === 0) { g.phase = 'take'; return; }
    computerTurn(g, at, env);
  }
}

// ---- the computer players ---------------------------------------------------------------------
// No AI service: a search of the common words, so it is free, instant and the same everywhere. THE LEVELS, ARGUED:
//   easy    the commonest words, four letters at most; never picks up what you threw, unless it can go out with it; and
//           waits for its fourth turn before it goes out, so there is time to find your own words first.
//   medium  common words of any length; waits one turn before it goes out.
//   hard    the less common ones too, picks up a thrown card whenever its words need it, and never waits.
// THE WAITING IS WHAT MAKES THE LEVELS. Measured 2026-12-22: a hand just dealt can go out on its first turn a third of the
// time at three cards and three quarters at ten, to a player who sees every word. With no wait, medium ended a round in
// one or two turns. Three turns and one are guesses, to be moved after somebody has played it.
export const LEVELS = Object.freeze({
  easy: Object.freeze({ tier: 1, longest: 4, waits: 3, watchesPile: false }),
  medium: Object.freeze({ tier: 2, longest: 8, waits: 1, watchesPile: false }),
  hard: Object.freeze({ tier: 3, longest: 8, waits: 0, watchesPile: true }),
});

export function computerTurn(g, at, env) {
  const p = g.players[at];
  const how = LEVELS[g.level] || LEVELS.easy;
  const vocab = env.vocabFor(g.level);
  const faces = () => p.hand.map((c) => c.f);
  const mayGoOut = g.out != null || p.turns >= how.waits;
  const top = topOf(g);
  let from = 'deck';
  if (top) {
    const withTop = [...faces(), top.f];
    if (mayGoOut && bestWords(withTop, vocab, env.pts, { leave: 1 })) from = 'pile';
    else if (how.watchesPile) {
      // Worth it when the card goes into its words and gains more than it would cost left in the hand.
      const gain = bestWords(withTop, vocab, env.pts).value - bestWords(faces(), vocab, env.pts).value;
      if (gain > (env.pts[top.f] || 0)) from = 'pile';
    }
  }
  if (!draw(g, p, from, env.rand)) from = null;     // no card anywhere to take: the turn is still a card thrown
  const out = mayGoOut && from ? bestWords(faces(), vocab, env.pts, { leave: 1 }) : null;
  const lay = out || bestWords(faces(), vocab, env.pts);
  // It throws the card that would cost it most. A hand that is all words, with no way out yet, gives up its cheapest card.
  const cost = (f) => env.pts[f] || 0;
  const f = lay.left.length ? lay.left.reduce((a, b) => (cost(b) > cost(a) ? b : a))
    : faces().reduce((a, b) => (cost(b) < cost(a) ? b : a));
  discard(g, p, p.hand.find((c) => c.f === f).id);
  if (out && g.out == null) { g.out = at; p.laid = out.words; }
  g.last.push({ name: p.name, took: from === 'pile' ? top.f : null, threw: f, out: g.out === at });
}

// ---- counting -----------------------------------------------------------------------------------
/**
 * End the round: each hand's points in words, less the cards left over, and never below nothing (a bad hand is a round
 * with no points, not a debt). `env.countForMe`: the person's hand is counted the best way, by the words they set down or by
 * the common words the game can see in it, whichever is more.
 */
export function count(g, env) {
  g.results = g.players.map((p, at) => {
    const faces = p.hand.map((c) => c.f);
    const total = sum(faces, env.pts);
    let words = p.words.map((ids) => wordOf(p, ids));
    let left = loose(p).map((c) => c.f);
    let value = total - sum(left, env.pts);
    if (at !== g.out && (p.computer || env.countForMe !== false)) {
      const best = bestWords(faces, p.computer ? env.vocabFor(g.level) : env.common, env.pts);
      if (p.computer || best.value > value) ({ words, left, value } = best);
    } else if (p.computer) {
      ({ words, left, value } = bestWords(faces, env.vocabFor(g.level), env.pts, { leave: 0 }));
    }
    const points = Math.max(0, value - (total - value));
    p.total += points;
    return { words: words.slice(), left: left.slice(), points };
  });
  g.phase = 'counted';
}

/** A saved game, if it is one this file can carry on with; else null. */
export function readSaved(s) {
  try {
    if (!s || !['take', 'play', 'counted', 'over'].includes(s.phase) || !s.players.length || !s.sizes[s.round]) return null;
    const okCards = (cs) => Array.isArray(cs) && cs.every((c) => Number.isInteger(c.id) && /^[a-z]$/.test(c.f));
    if (!okCards(s.deck) || !okCards(s.pile) || !s.players.every((p) => okCards(p.hand) && Array.isArray(p.words) && Number.isFinite(p.total))) return null;
    if (!Array.isArray(s.spelling) || !Array.isArray(s.last) || (s.phase === 'counted' && !Array.isArray(s.results))) return null;
    return JSON.parse(JSON.stringify(s));
  } catch { return null; }
}
