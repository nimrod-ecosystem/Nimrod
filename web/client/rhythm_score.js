// rhythm_score.js - HOW A SONG IS SCORED (row 2.861), with no screen and no clock. rhythm_song.js says what each press was; this adds up.
//
// Two numbers, kept apart on purpose:
//   ACCURACY  how close the presses were, as a share of a perfect song. A run does not change it, so it says the same thing at any length.
//   SCORE     the same, with runs counting for more (x2, x3, x4). The one to beat.
//
// *** A FASTER SONG IS WORTH MORE *** (Mike, 2026-12-28: *"have the score modifier be like related to the tempo"*, and of double points at double
// speed: *"that might be a little too low"*). The points are times the speed, TIMES THE SPEED AGAIN: 5% faster is about 10% more, 25% faster is
// about half as much again, and double speed would be four times. Why the square: twice the speed is twice the notes in a minute, which is the
// first "times"; and half as long to see each one coming, which is the second.
//   FOR plain double at double: easier to say. AGAINST: over the quarter a song speeds up, it is hardly there to see.
//   FOR more than the square: a bigger prize. AGAINST: the fastest minute would then be the whole score, and how close the presses were would not matter.
//   SLOWER THAN WRITTEN IS NEVER LESS THAN x1: a song that eases off for somebody and also scored less would be telling them off twice.
// The runs (x2, x3, x4) stay and the two multiply: a run ends with one miss, and the speed only comes down a step, so they reward different things.
// FOR dropping the runs: one thing to watch. AGAINST: every best kept from before has them in it, and could never be beaten without them.
//
// *** "PERFECT" IS MEASURED AGAINST THE PERSON'S OWN WINDOW ("How close to the beat counts"), NOT A FIXED TIME. *** FOR a fixed one: a
// score means the same for everybody. AGAINST, and it wins: somebody who plays with a generous window because a hand takes time would
// see "Good" on their best press forever. A tighter window is the harder game, and it is one row away.
//
// NOTHING IS EVER TAKEN AWAY and a song never ends early (rhythm_song.js, no fail): a miss ends a run, and that is all.

// Shares of the window: inside a third is Perfect, inside two thirds is Great, the rest of it is Good. Even thirds, so each is as wide as the next.
export const TIERS = Object.freeze([
  Object.freeze({ id: 'perfect', word: 'Perfect', within: 1 / 3, points: 100 }),
  Object.freeze({ id: 'great', word: 'Great', within: 2 / 3, points: 75 }),
  Object.freeze({ id: 'good', word: 'Good', within: 1, points: 50 }),
]);
// Notes in a row for x2, x3 and x4. Low, so a beginner on Easy (about 35 notes) sees all three.
export const RUN_STEPS = Object.freeze([8, 16, 32]);
export const HOLD_POINTS = 50;          // holding a long note to its end: worth a Good press, on top
// Accuracy for each star. Five stars leaves room for some Greats; one star is for finishing with anything pressed at all.
export const STAR_STEPS = Object.freeze([0.0001, 0.4, 0.6, 0.78, 0.92]);

/** How good a hit was: `delta` ms from its moment, in a window of `window` ms. PURE. */
export const tierOf = (delta, window) => TIERS.find((t) => Math.abs(delta) <= window * t.within + 0.5) || TIERS[TIERS.length - 1];
export const timesFor = (run) => 1 + RUN_STEPS.filter((n) => run >= n).length;
// How much faster counts, as a power of the speed: 'none' is the same points at any speed.
export const TEMPO_WORTHS = Object.freeze({ none: 0, even: 1, more: 2 });
export const TEMPO_WORTH_DEFAULT = 'more';
/** What a speed (1: as written) multiplies the points by. PURE. */
export const tempoTimes = (speed, worth = TEMPO_WORTH_DEFAULT) => Math.max(1, Number(speed) || 1) ** (Object.prototype.hasOwnProperty.call(TEMPO_WORTHS, worth) ? TEMPO_WORTHS[worth] : TEMPO_WORTHS[TEMPO_WORTH_DEFAULT]);
export const starsFor = (accuracy) => STAR_STEPS.filter((n) => accuracy >= n).length;

/** A song's score. `total`: its notes. `pace()`: what the speed multiplies the points by now (tempoTimes). */
export function createSongScore(total, { pace = () => 1 } = {}) {
  const count = { perfect: 0, great: 0, good: 0 };
  let score = 0, base = 0, run = 0, best = 0, held = 0, holds = 0, faster = 0;
  // Whole points. `faster` is the part of the score that came from the speed.
  const add = (points) => { const got = Math.round(points * pace()); score += got; faster += got - points; };
  return {
    /** A hit. Returns its tier. */
    hit(delta, window) {
      const t = tierOf(delta, window);
      run += 1; best = Math.max(best, run);
      count[t.id] += 1; base += t.points; add(t.points * timesFor(run));
      return t;
    },
    /** A long note let go of, or held to its end: `share` of it, 0 to 1. */
    hold(share) {
      const s = Math.max(0, Math.min(1, Number(share) || 0));
      holds += 1; if (s >= 0.9) held += 1;                 // the last tenth is forgiven: nobody lets go exactly on time
      add(Math.round((s >= 0.9 ? 1 : s) * HOLD_POINTS) * timesFor(run));
    },
    /** A miss, or a press that was not a hit: the run ends. */
    miss() { run = 0; },
    state() {
      const accuracy = total > 0 ? base / (total * TIERS[0].points) : 0;
      return { score, accuracy, stars: starsFor(accuracy), run, best, times: timesFor(run), pace: pace(), faster, held, holds, ...count, hits: count.perfect + count.great + count.good, total };
    },
  };
}
