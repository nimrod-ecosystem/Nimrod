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
// WHAT GOES OVER THE CEILING is not lost: half of it, up to half as much again as the ceiling, are points to spend all the same. It does not count for the
// school day. AGAINST giving all of it: that is the farm again. AGAINST none: a quick, good player would see no reason to play on.
// THE SAME POINTS ARE FOR BOTH, as they were: minutes on the school day, and points to spend beside those from chores (quests.js, the School points,
// which buy every reward and can be traded for Play).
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

const row = (worth, most, learning = false) => Object.freeze({ worth, most, learning });
const learn = (worth, most = 1.25) => row(worth, most, true);   // Mike's 25% more
const fun = (worth) => row(worth, 1);                           // an arcade game does not say how well it went, so its time is its top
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
const OTHER = fun(1);
// Paid for something else than play, each with a rule of its own: time marked or timed, a lesson's length, a chore, a fact (once each, after a
// few seconds), a review that has come due, a step of the tour.
export const NOT_GAMES = Object.freeze(['sprint', 'lessons', 'marked', 'quests', 'didyouknow', 'reviews', 'nimrod-tour']);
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

const cents = (v) => Math.floor(v * 100 + 1e-6) / 100;
/**
 * What a payment is worth: { minutes, points }, to a hundredth, rounded down. `of` the game's own points had it gone as well as it could; `well` 0 to 1;
 * `minutes` played for it (null: not known, so no ceiling). `points` has half of what went over, in a learning game. PURE.
 */
export function worthOf({ of, well = 1, minutes }, { worth, most, learning = false }) {
  const top = minutes == null ? Infinity : minutes * most, all = of * worth;
  const inside = Math.min(all, top) * well, over = learning ? Math.max(0, all * well - inside) : 0;
  return { minutes: cents(inside), points: cents(inside + Math.min(over, inside) / 2) };
}
