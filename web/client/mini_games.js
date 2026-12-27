// mini_games.js — THE SHARED POOL OF MINI GAMES, AND HOW ONE IS PLAYED FOR ONE ROUND (row 2.774, 2026-12-25). No DOM.
//
// Mike, 2026-12-24: *"you could have like a larger mini game pool, and then different games can draw from them"*. The party board
// game (modules/party_board.js) is the first to draw from it.
//
// *** FOR A MINI GAME: one line in its panel, and one call when the round is over. ***
//   const round = roundOf(ctx, GAME);          null when it is on a dashboard by itself: then nothing about it is different
//   round.done({ stars, score, label });       once. 0 to 3 stars, judged at this player's own level
// A round starts by itself (somebody already pressed Play), has no "another one?", and ends at a point of its own near `limitMs`.
// It never cuts anybody off in the middle of a thought: a puzzle being worked on is finished, or left with the opener's button.
//
// *** FOR A GAME THAT DRAWS ON THEM: `ctx.round` = { level, player, limitMs, done(result) }. *** The result is what the game jam's
// thread and this one agreed: { source, stars, score, label, level, ended: 'finished' | 'left' }. An opener that closes the box
// before `done` counts it as 'left', which is no stars.
//
// CHECKED FIRST (register, module catalog): jam_games.js lists the jam's games for its panel and its votes. This list is the ones
// that can be played for a round, which is a fact about the code, so it is kept apart: a game joins it with its `roundOf` line.

import { JAM_GAMES } from './jam_games.js';
import { isOffered } from './modules_catalog.js';

/** How long a round is: about as long as three questions, so a turn is the same wait whatever somebody picked. */
export const ROUND_MS = 60000;
export const ROUND_STARS = 3;

/** The round this panel was opened for, or null. `done` counts once, whatever is called after it. */
export function roundOf(ctx, source) {
  const r = ctx?.round;
  if (typeof r?.done !== 'function') return null;
  let told = false;
  return {
    level: r.level ?? null, player: r.player ?? null, limitMs: Number(r.limitMs) > 0 ? Number(r.limitMs) : ROUND_MS,
    get told() { return told; },
    done(result = {}) {
      if (told) return false;
      told = true;
      try {
        r.done({ source, score: 0, label: '', level: r.level ?? null, ended: 'finished', ...result,
          stars: Math.max(0, Math.min(ROUND_STARS, Math.round(Number(result.stars)) || 0)) });
      } catch (err) { console.error(`${source}: round`, err); }
      return true;
    },
  };
}

/** Stars for a count, from what 1, 2 and 3 stars take: starsAt(9, [5, 8, 10]) is 2. PURE. */
export const starsAt = (n, marks) => marks.filter((m) => n >= m).length;

const m = (o) => Object.freeze({ oneSwitch: true, settings: Object.freeze({}), ...o });
/**
 * The games that can be played for a round: { type, title, oneSwitch, settings }. `settings` is what the opener starts it with.
 * `oneSwitch` is only true for one checked with a single press and no timing that loses. Quiz mix is here for its brain and
 * thinking games; its opener says which kinds and how many.
 */
export const MINI_GAMES = Object.freeze([
  m({ type: 'quiz_mix', title: 'Brain games' }),
  m({ type: 'switchboard' }),
  m({ type: 'beanstalk', settings: Object.freeze({ points: 0 }) }),
  m({ type: 'postcard_train', settings: Object.freeze({ tripPoints: 0 }) }),
  // 4 lamps: a town is then about as long as the other rounds, and not twice.
  m({ type: 'lamplighter', settings: Object.freeze({ lamps: 4, townPoints: 0 }) }),
  m({ type: 'lighthouse', settings: Object.freeze({ nightPoints: 0 }) }),
  m({ type: 'quick_change', settings: Object.freeze({ autostart: true }) }),
].map((g) => Object.freeze({ ...g, title: g.title || JAM_GAMES.find((j) => j.type === g.type)?.title || g.type })));
/** The pool without the games in alpha, unless that would leave none (alpha.js). */
const offeredGames = () => { const g = MINI_GAMES.filter((x) => isOffered(x.type)); return g.length ? g : MINI_GAMES; };
export const miniGame = (type) => MINI_GAMES.find((g) => g.type === type) || null;

/** One of the pool, and not the one just played when there is another. PURE given `rand`. */
export function pickMiniGame({ rand = Math.random, last = null, games = offeredGames() } = {}) {
  const from = games.length > 1 ? games.filter((g) => g.type !== last) : games;
  return from[Math.min(from.length - 1, Math.floor(rand() * from.length))] || null;
}
