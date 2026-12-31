// point_rates.js — WHAT ONE POINT IN A GAME IS WORTH IN THE POOL THAT BUYS THINGS, for every game, in one table. Pure: no DOM, no network.
//
// Mike, 2026-12-31: "The different games should maybe, I guess, have some sort of translation to keep them, you know, so that you're not just
// farming points off of one game that just gives out points easy ... you could get 1,000 tickets in the time you would only get 5 in skee-ball".
//
// CHECKED FIRST: docs/points-balance.md has had the rule since August (about a point for a minute of real effort) as a table for people to
// read. Nothing in the code followed it. Mike took the daily cap off on 2026-09-02 ("if something eventually has a points per minute we can
// add it then"), and this is not that cap: playing on all day keeps paying. It is how FAST a game can pay.
//
// TWO STEPS, when points are paid (points.js `award`):
//   1. `worth`: about how many minutes one of the game's own points takes. So a game that hands out many is worth less for each.
//   2. `most`: no more than this for each minute really played since the last payment (play_clock.js). A game that pays every half second
//      earns what any other does in that time. This is also what holds a game whose own "points for" setting is turned up.
// SOMEBODY SLOWER EARNS THE SAME FOR THEIR TIME. With a switch, or by eye, one row can take minutes. So `worth` is that person's own usual pace in
// that game once a few payments say what it is (`slowerOf`), and the table is only where it starts. It goes up, never down: somebody
// quick is held by `most`. AGAINST: answering slowly on purpose pays more an answer. FOR: it cannot pay more a minute, and there is an end to it.
//
// The game's own score is untouched and is kept beside what was paid (`own`). Points earned before this are as they were.
//
// AGAINST limiting by time: points.js says games do not pay for time, and somebody quick should finish sooner. FOR: it only ever lowers, so time by
// itself still pays nothing. Math keeps room to be quick: Mike, 2026-12-30, "count like a correct question for math ... for like a minute".
//
// EACH `worth` IS A FIRST GUESS from how the game is built, not measured. None of the games that pay is pure luck; one that is should be
// worth less than it takes.

export const MOST = 1;           // a minute is a point (points-balance.md, the base rate)
const row = (worth, most = MOST) => Object.freeze({ worth, most });
export const GAMES = Object.freeze({
  // Learning. The Quests panel has a setting for each of these for the school day; these are what those start at.
  algebra: row(1, 2),            // Mike's: a right answer is about a minute. Twice as fast as the clock, for somebody who knows it
  wordforge: row(1), word_builder: row(1), crossword: row(1), word_games: row(1), word_trellis: row(1),   // as recorded since they were built
  trivia: row(0.5),              // answered in 10 to 20 seconds
  word_hands: row(0.25),         // Mike: about 100 points in a 20 minute game
  // Play.
  brickdrop: row(0.5),           // a row: three or four bricks, each steered and dropped
  sortbricks: row(0.5),          // a tray: five bricks
  stackline: row(0.5),           // a tower to the line
  relay_run: row(0.5),           // a leg: ten hurdles
  postcard_train: row(0.5),      // two points a trip, about a minute
  lamplighter: row(1),           // a town: eight lamps
  lighthouse: row(1),            // a night is about a minute (its own note)
  beanstalk: row(1),             // a vine
  buildit: row(1),               // a model
  brickmosaic: row(3),           // a picture, a press for each row: a few minutes
  comet_ambient: row(0.1),       // a balloon caught every few seconds
  brickbreaker: row(1), solitaire: row(1), rhythm: row(1),   // these pay nothing until somebody sets a number, so the number is theirs
});
// Anything not in the table, a module somebody made included: its points as they are, within the same limit for each minute.
const OTHER = row(1);
// Paid for something else than play, each with a rule of its own: time marked or timed, a lesson's length, a chore, a fact (once each, after a
// few seconds), a review that has come due, a step of the tour.
export const NOT_GAMES = Object.freeze(['sprint', 'lessons', 'marked', 'quests', 'didyouknow', 'reviews', 'nimrod-tour']);
// Chores and penalties are somebody's own numbers. Bonus is in, because it is what a module that names no type gets.
export const GAME_TYPES = Object.freeze(['School', 'Play', 'Bonus']);

export const rateOf = (source) => (Object.hasOwn(GAMES, source) ? GAMES[source] : OTHER);
export const isGamePay = ({ type, source, amount }) => amount > 0 && GAME_TYPES.includes(type) && !NOT_GAMES.includes(source);

// Four times as slow as the table is the end of it: past that, waiting would pay better than playing. Three payments are the fewest that say
// what is usual; twenty are recent enough to follow somebody who gets quicker.
export const SLOWEST = 4, PACE_FROM = 3, PACE_OVER = 20;
/** How many times slower than the table this person plays this game (1 to SLOWEST), from their own entries' data, oldest first. PURE. */
export function slowerOf(entries, source) {
  const mine = entries.filter((d) => d?.source === source && d.own > 0 && d.played > 0).slice(-PACE_OVER);
  if (mine.length < PACE_FROM) return 1;
  const sum = (k) => mine.reduce((n, d) => n + d[k], 0);
  return Math.round(Math.min(SLOWEST, Math.max(1, sum('played') / (sum('own') * rateOf(source).worth))) * 100) / 100;
}

/** What `own` points are worth, given the minutes played for them (null: not known, so only the rate). To a hundredth, rounded down. PURE. */
export function worthOf(own, minutes, { worth, most }) {
  const all = own * worth;
  const v = minutes == null ? all : Math.min(all, minutes * most);
  return Math.floor(v * 100 + 1e-6) / 100;
}
