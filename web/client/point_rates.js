// point_rates.js — WHAT ONE POINT IN A GAME IS WORTH IN THE POOL THAT BUYS THINGS, for every game, in one table. Pure: no DOM, no network.
//
// Mike, 2026-12-31: "The different games should maybe, I guess, have some sort of translation to keep them, you know, so that you're not just
// farming points off of one game that just gives out points easy ... you could get 1,000 tickets in the time you would only get 5 in skee-ball".
//
// CHECKED FIRST: docs/points-balance.md has had the rule since August (about a point for a minute of real effort) as a table for people to
// read. Nothing in the code followed it. Mike took the daily cap off on 2026-09-02 ("if something eventually has a points per minute we can
// add it then"), and this is not that cap: playing on all day keeps paying. It is how FAST a game can pay.
//
// LEARNING IS PAID FOR WHAT WAS LEARNED, and time only says how much there could be. Mike, later the same day, of a flat point a minute: "I don't
// want to reward just spending time. I want to reward learning ... maybe it could be like 25% more. And then other points could carry over."
//
// WHEN A GAME PAYS (points.js `award`), three numbers:
//   what it took   `worth` is about how many minutes one of the game's own points takes, so a game that hands out many is worth less for each.
//   the ceiling    `most` minutes for each minute really played since it last paid (play_clock.js): a quarter more than the time, in a learning
//                  game. A game that pays every half second is held to what any other could earn in that time.
//   how well       `well`, 0 to 1: right the first time is all of it, and each miss before it leaves less. It takes from the CEILING too. Without
//                  that, somebody pressing any answer quickly would still reach the top.
// That is what counts for the SCHOOL DAY. THE POINTS TO SPEND start from the same number, and then two things happen to them:
//
// GREAT PLAY PAYS MORE THAN GOOD (Mike, 2027-01-02: "there should be a difference, I guess, between doing good and doing great as well", and more in
// what can be spent than in "the school points where it's counting as a minute"). In a learning game it is how many of the last few answers were right
// the first time (`greatOf`): up to GREAT_EXTRA more. It adds and never takes away. It replaces half of what went over the ceiling, which went to
// whoever was QUICK. An arcade game does not say how well it went, so there it is still that half: somebody who beats the usual pace gets up to
// half as much again.
// A LOT OF ONE GAME IN ONE DAY PAYS LESS AND LESS (Mike, the same message: "like how a compressor works on audio ... it peters off or whatever after a
// certain point. And then, you know, maybe it has a ceiling"): `tapered`. Another game starts again at full.
//
// OUTSIDE AND INSIDE (the same message): points for real things, and points for what the site unlocks. A learning game and a card that was read pay the
// same number of each, so learning is never the worse way to an unlock. An arcade game pays inside points only. points.js keeps them apart.
//
// SOMEBODY SLOWER CAN REACH THE SAME TOP. With a switch, or by eye, one answer can take minutes. So `worth` is that person's own usual pace in that
// game once a few payments say what it is (`slowerOf`), and the table is only where it starts. It goes up, never down. AGAINST: answering
// slowly on purpose pays more an answer. FOR: it cannot pay more a minute, and there is an end to it.
//
// The game's own score is untouched and is kept beside what was paid (`own`). Points earned before this are as they were.
//
// EACH `worth` IS A FIRST GUESS from how the game is built, not measured. None of the games that pay is pure luck; one that is should be
// worth less than it takes.

import { worth as ladder } from './mcq_scoring.js';

const row = (worth, most, also = {}) => Object.freeze({ worth, most, ...also });
const learn = (worth, most = 1.25) => row(worth, most, { learning: true });   // Mike's 25% more
const fun = (worth) => row(worth, 1, { arcade: true });                           // an arcade game does not say how well it went: a point a minute, and the half above
export const GAMES = Object.freeze({
  // Learning. The Quests panel has a setting for each kind for the school day; these are what those start at.
  algebra: learn(1, 2), simple_math: learn(1, 2),       // Mike's: a right answer in math is about a minute, for somebody quick too
  wordforge: learn(1), word_builder: learn(1), crossword: learn(1), word_games: learn(1), word_trellis: learn(1), spelling: learn(1),
  trivia: learn(0.5), quiz_mix: learn(0.5),             // answered in 10 to 20 seconds
  word_hands: learn(1),                                 // a point is a WORD set down (not the game's score): two or three a round, of about two minutes
  name_that: learn(0.5), brain_games: learn(0.5), think_games: learn(0.5),
  // Play.
  brickdrop: fun(0.5),           // a row: three or four bricks, each steered and dropped
  sortbricks: fun(0.5),          // a tray: five bricks
  stackline: fun(0.5),           // a tower to the line
  relay_run: fun(0.5),           // a leg: ten hurdles
  postcard_train: fun(0.5),      // two points a trip, about a minute
  lamplighter: fun(1),           // a town: eight lamps
  lighthouse: fun(1),            // a night is about a minute (its own note)
  beanstalk: fun(1),             // a vine
  buildit: fun(1),               // a model
  brickmosaic: fun(3),           // a picture, a press for each row: a few minutes
  comet_ambient: fun(0.1),       // a balloon caught every few seconds
  brickbreaker: fun(1), solitaire: fun(1), rhythm: fun(1),   // these pay nothing until somebody sets a number, so the number is theirs
});
// Anything not in the table, a module somebody made included: its points as they are, within a point for each minute.
const OTHER = row(1, 1);
// Paid for something else than play, each with a rule of its own: time marked or timed, a lesson's length, a chore, a fact (once each, after a
// few seconds), a review that has come due, a step of the tour.
export const NOT_GAMES = Object.freeze(['youtube', 'sprint', 'lessons', 'marked', 'quests', 'didyouknow', 'reviews', 'nimrod-tour']);
// Chores and penalties are somebody's own numbers. Bonus is in, because it is what a module that names no type gets.
export const GAME_TYPES = Object.freeze(['School', 'Play', 'Bonus']);

// How well a question went, by the misses before the right answer: 1, 0.75, 0.5, 0.25, the games' own ladder (mcq_scoring.js) and no other. Mike,
// 2026-12-31: "if you get it right, the first guess is 100%, then 75, and then 50, and then 25 ... it's better to try than to just be playing some other
// video games". AGAINST (it was 1, 0.4, 0.1 for a day): pressing any of four answers now comes to over half of the top, and not a third.
export const wellAfter = (misses) => ladder(misses);
export const WELL_TRIED = 0.25;         // a miss, and then its explanation taken in (Word Forge, algebra)

export const rateOf = (source) => (Object.hasOwn(GAMES, source) ? GAMES[source] : OTHER);
export const isGamePay = ({ type, source, amount }) => amount > 0 && GAME_TYPES.includes(type) && !NOT_GAMES.includes(source);

// Four times as slow as the table is the end of it: past that, waiting would pay better than playing. Three payments are the fewest that say
// what is usual; twenty are recent enough to follow somebody who gets quicker.
export const SLOWEST = 4, PACE_FROM = 3, PACE_OVER = 20;
/** How many times slower than the table this person plays this game (1 to SLOWEST), from their own entries' data, oldest first: what brings
 *  their usual pace to the top of what a learning game can pay, or to the time played in any other. PURE. */
export function slowerOf(entries, source) {
  const mine = entries.filter((d) => d?.source === source && d.own > 0 && d.played > 0).slice(-PACE_OVER);
  if (mine.length < PACE_FROM) return 1;
  const { worth, most, learning } = rateOf(source);
  const played = mine.reduce((n, d) => n + d.played, 0), full = mine.reduce((n, d) => n + (Number(d.of) || d.own), 0);
  return Math.round(Math.min(SLOWEST, Math.max(1, ((learning ? most : 1) * played) / (full * worth))) * 100) / 100;
}

// HOW GREAT, 0 to 1, from the last answers (each its `well`, oldest first; 0 for one that was shown or skipped). Right the first time is 1, a second
// guess or worse 0, and a round of Word Hands between them. Ten answers are a few minutes: recent, and not one lucky guess. Fewer than five say nothing.
// It starts at seven in ten, which guessing among four answers does not reach, and is all of it when every one is right.
export const GREAT_OVER = 10, GREAT_LEAST = 5, GREAT_FROM = 0.7;
// 0.6 more: with the quarter more there is already, the best play is two points for each minute, twice what the time alone would be. That is the most in
// ANY game, so that math, which counts for up to twice the time already, is not the one to farm.
export const GREAT_EXTRA = 0.6, BEST = 2;
export function greatOf(wells) {
  const last = wells.slice(-GREAT_OVER);
  if (last.length < GREAT_LEAST) return 0;
  const first = last.reduce((n, w) => n + Math.max(0, (Math.min(1, w) - 0.75) / 0.25), 0) / last.length;
  return Math.round(Math.max(0, (first - GREAT_FROM) / (1 - GREAT_FROM)) * 100) / 100;
}

const cents = (v) => Math.floor(v * 100 + 1e-6) / 100;
/**
 * What a payment is worth: { minutes, points }, to a hundredth, rounded down. `of` the game's own points had it gone as well as it could; `well` 0 to 1;
 * `minutes` played for it (null: not known, so no ceiling); `great` 0 to 1 (`greatOf`). `points` is before the day's taper. PURE.
 */
export function worthOf({ of, well = 1, minutes, great = 0 }, { worth, most, learning = false, arcade = false }) {
  const top = minutes == null ? Infinity : minutes * most, all = of * worth;
  const held = Math.min(all, top) * well, over = Math.max(0, all * well - held);
  return { minutes: cents(held), points: cents(learning ? Math.max(held, Math.min(held * (1 + GREAT_EXTRA * great), minutes == null ? Infinity : minutes * BEST)) : held + (arcade ? Math.min(over, held) / 2 : 0)) };
}

// THE TAPER. One game's points in one day land whole up to TAPER_FROM: about an hour played averagely, or half an hour played very well. After that each
// is worth a little less than the one before, with no step to notice, and the whole day of one game comes close to TAPER_FROM + TAPER_ROOM and never
// past it. 60 and 120: that is three hours of screen time at the store's own price, from ONE game.
// AGAINST a ceiling at all: somebody who loves one game all day sees it slow. FOR: it is far out, the next game is full again, and the school day's
// minutes are not touched by any of this.
export const TAPER_FROM = 60, TAPER_ROOM = 120;
export const landed = (sum) => (sum <= TAPER_FROM ? sum : TAPER_FROM + TAPER_ROOM * (1 - Math.exp(-(sum - TAPER_FROM) / TAPER_ROOM)));
/** What `add` more lands as, when `before` was earned today already (both before the taper). PURE. */
export const tapered = (before, add) => (before + add <= TAPER_FROM ? add : cents(landed(before + add) - landed(before)));

// Reading is not a game, and it tapers and pays both kinds as one does. What was read says so in a tag (fact_points.js), and each kind tapers by itself.
// A learning video does the same (video_learning.js): with nobody there it would otherwise earn all night.
export const FACT_SOURCE = 'didyouknow', READ_TAG = 'read:', VIDEO_SOURCE = 'youtube';
export const isReading = ({ type, source, amount }) => amount > 0 && type === 'School' && (source === FACT_SOURCE || source === VIDEO_SOURCE);
/** What tapers together: a game, or one kind of reading. PURE. */
export const taperKey = (d = {}) => (d.source === FACT_SOURCE ? `${d.source} ${(d.tags || []).find((t) => String(t).startsWith(READ_TAG)) || ''}` : String(d.source));
