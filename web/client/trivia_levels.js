// trivia_levels.js — TRIVIA'S LEVELS: one starting level, then one level for each subject, moved by the answers. PURE.
//
// Mike, 2026-12-23: "I don't think it should just be like one overall level ... you can have an overall starting point ...
// But then it would fine tune ... I think it should be your difficulty in this category". He taught music for years and knows
// little about sports: one number could not say both. The ruling is older (2026-10-06, "a rank per category or subject").
//
// NO NEW STORE. A subject is one more GAME on the ladder Trivia already keeps with each person (adaptive_play.js, their
// `ratings_trivia` row): `trivia:music` beside the old `trivia`. So it follows them to each of their screens, two panels
// merge, and everything of theirs is in one row, which is what a later copy between two joined accounts would carry.
// Both Trivia and Quiz mix's trivia rounds read and write it through the functions here.
//
// WHERE A SUBJECT STARTS, the nearest one first:
//   1. the level somebody set for that subject on the Levels page (`gameStarts['trivia:music']` on their row);
//   2. the one level Trivia kept for them before subjects had their own (the old `trivia` row), so nobody starts over;
//   3. their "Start trivia at", else their usual starting level.
// Each choice carries a mark (adaptive_play.js `startMark`): a changed mark starts the subjects it decides again. A subject
// set by hand keeps its level when the overall start changes, as a game's own start does (the nearer choice wins).
//
// *** WHAT EACH LEVEL ASKS. *** The names are the ones Word Hands and Crossword use, and the mix is Crossword's (LEVELS in
// modules/crossword.js): the packs mark a question easy, medium or hard, and a level is that and the one below it:
//   Easy: easy.   Medium: easy and medium.   Hard: medium and hard.   Expert: only the hard ones.
// So four levels come out of three marks with no new questions, and each step up is half a step, not a cliff. A pack that
// one day marks questions harder than hard joins Expert by itself. "Very easy" stays, where a pack has such questions.

import { difficultyLevel } from './packs.js';

export const TRIVIA_GAME = 'trivia';
export const LEVEL_WORDS = Object.freeze(['very easy', 'easy', 'medium', 'hard', 'expert']);
export const LEVEL_NAMES = Object.freeze(['Very easy', 'Easy', 'Medium', 'Hard', 'Expert']);
const TOP_STEP = LEVEL_WORDS.length;

/** 'expert' -> 5; anything that is not a level's word -> null. */
export const stepOf = (word) => { const i = LEVEL_WORDS.indexOf(word); return i < 0 ? null : i + 1; };
export const wordOf = (step) => LEVEL_WORDS[Math.max(1, Math.min(TOP_STEP, Math.floor(Number(step) || 1))) - 1];
export const nameOf = (step) => LEVEL_NAMES[LEVEL_WORDS.indexOf(wordOf(step))];

// THREE TINY GROUPS JOIN A NEIGHBOUR: six opening lines and five library facts are too few to find anybody's level in.
const JOINS = Object.freeze({ literature: 'Words', cleveland: 'History', arithmetic: 'Math' });
/** The subject a question belongs to, as shown ("Music"), or '' for one that names none (a written or lesson question). */
export function subjectOf(row) {
  const c = String(row?.category || '').trim();
  return JOINS[c.toLowerCase()] || c;
}
/** The ladder's game for a question: `trivia:music`, or plain `trivia` when it names no subject. */
export function gameOf(row) {
  const s = subjectOf(row).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  return s ? `${TRIVIA_GAME}:${s}` : TRIVIA_GAME;
}

const markStr = (m) => (m == null || m === '' ? null : String(m));
/** Their overall start as a step: "Start trivia at" (`own.start`), else, following, their usual one (`games.start`), else null. */
export const overallStart = (own, games) => stepOf(own?.start) || difficultyLevel(games?.start);
/** The mark that start carries. Rows saved before 2026-12-23 have no `own.startMark`, and read exactly as they did. */
export function overallMark(own, games) {
  const mine = markStr(own?.startMark);
  if (stepOf(own?.start)) return mine;
  const usual = markStr(games?.startMark);
  return mine ? `${mine}|${usual || ''}` : usual;
}
const handSet = (own, game) => { const g = own?.gameStarts?.[game]; return g && stepOf(g.start) ? g : null; };
export const isHandSet = (own, game) => !!handSet(own, game);
/** The mark a subject's row must carry to stand (createAdaptiveSession `startMark`). */
export function subjectMark(own, games, game) {
  const h = handSet(own, game);
  return h ? markStr(h.mark) : overallMark(own, games);
}
/**
 * The step this player starts `game` at (createAdaptiveSession `startFor`), or null for the panel's "A new player starts at
 * level". `ladder` is the session's, `upgrade` reads an old row (trivia.js upgradeTriviaRow, for one with no `lv`).
 */
export function subjectStart({ own = null, games = null, ladder = null, pid = null, game = TRIVIA_GAME, upgrade = (r) => r } = {}) {
  const h = handSet(own, game);
  if (h) return stepOf(h.start);
  const mark = overallMark(own, games);
  const old = game === TRIVIA_GAME ? null : ladder?.players?.[pid]?.games?.[TRIVIA_GAME];
  if (old && Number.isFinite(old.rating) && (mark == null || old.mark === mark)) return upgrade(old).floor;
  return overallStart(own, games);
}

/** What the questions of one subject span: { qLo, qHi } their own levels, { lo, hi } the steps that means anything on. */
export function spanOf(levels) {
  const l = (levels || []).filter((x) => Number.isFinite(x));
  if (!l.length) return { qLo: 1, qHi: 1, lo: 1, hi: 1 };
  const qLo = Math.min(...l), qHi = Math.max(...l);
  return { qLo, qHi, lo: Math.min(qLo, TOP_STEP), hi: Math.min(qHi + 1, TOP_STEP) };
}
export const clampStep = (step, span) => Math.max(span.lo, Math.min(span.hi, Math.floor(Number(step) || 1)));
/** The question levels a player on `step` is asked: that level and the `atOnce - 1` below it, inside what there is. */
export function questionWindow(step, atOnce, span) {
  const s = clampStep(step, span);
  const n = Math.max(1, Math.floor(Number(atOnce) || 2));
  const inside = (x) => Math.max(span.qLo, Math.min(span.qHi, x));
  return { lo: inside(s - n + 1), hi: inside(s) };
}

/**
 * WHICH SUBJECT NEXT: evenly among the subjects that still have a question at the player's level they have not had, not the
 * same one twice running. `groups` is [{ game, fresh }]; `fresh` how many such questions are left. When nobody has any left,
 * every subject is in again (the pick then takes the nearest level, or repeats). Returns one of `groups`, or null.
 */
export function pickSubject(groups, { last = null, rand = Math.random } = {}) {
  const all = groups || [];
  const withFresh = all.filter((g) => g.fresh > 0);
  const from = withFresh.length ? withFresh : all;
  const others = from.filter((g) => g.game !== last);
  const list = others.length ? others : from;
  return list.length ? list[Math.min(list.length - 1, Math.floor(rand() * list.length))] : null;
}
