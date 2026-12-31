// player_level.js — WHAT LEVEL SOMEBODY IS, from the games they have finished anywhere, and the points it gives them for stats (row 2.917, beta).
//
// Mike, 2026-12-30: "maybe in like level ups can like carry across everything ... But then they can be reset at the game if you don't want people going into
// this or that game OP. Or maybe that could be a choice they make, like when they're starting."
//
// NOTHING NEW IS KEPT. A game says what somebody finished once, to `gate.played` (unlocks.js), and it is on their own row already, so everything finished
// before there were levels counts. A game that wants to count has a line in FINISHED. School points (points.js) stay apart: this is only for games.
// A LEVEL IS ONE MORE POINT FOR STATS and nothing else: nothing opens at a level, and nobody is told they are too low for anything.
// EVERYBODY EVEN is the game's own setting (`even` in character_pick.js): then the points a level gave are left out, for that game only.
import { EARNED_KEY, countOf } from './unlockables.js';
import { POINTS } from './player_stats.js';

/** What counts as finishing something, and how much of a finished game one is. Four legs are a whole relay, and a room in an escape room is about four puzzles. */
export const FINISHED = Object.freeze({
  brick_adventure: { endings: 1 }, party_board: { games: 1 }, relay_run: { legs: 1 / 4 }, escape_room: { '*': 1 / 4 },
});
/** Each level takes one more game than the last: 1, 3, 6, 10. FOR: the first comes from the first game, and a child who plays every day is not at the top in a week. */
export const gamesFor = (level) => (level * (level - 1)) / 2;
/** The most. Four more points: somebody can be good at everything but one, or very good at three, and still not very good at it all. */
export const LEVEL_MOST = 5;
/** How many games' worth are finished on an unlocks row. PURE. */
export function gamesIn(row) {
  let n = 0;
  for (const [game, of] of Object.entries(FINISHED)) {
    for (const [count, worth] of Object.entries(of)) for (const k of count === '*' ? Object.keys(row?.counts?.[game] || {}) : [count]) n += countOf(row, game, k) * worth;
  }
  return n;
}
/** { level, games, next }: `next` is how many more games to the next level, 0 at the top. PURE. */
export function levelIn(row) {
  const games = gamesIn(row); let level = 1;
  while (level < LEVEL_MOST && games >= gamesFor(level + 1)) level += 1;
  return { level, games, next: level < LEVEL_MOST ? Math.ceil(gamesFor(level + 1) - games) : 0 };
}
export const pointsAt = (level) => POINTS + level - 1;
/** "Level 2. 2 more games to level 3." PURE. */
export const levelWords = ({ level, next }) => `Level ${level}.${next ? ` ${next} more ${next === 1 ? 'game' : 'games'} to level ${level + 1}.` : ''}`;

/** One person's level, kept right. `now()` is level 1 until it is read; `read()` asks again, after a game. */
export function openLevel(ctx, personId, onChange = () => {}) {
  let h = null, dead = false, off = null, was = 1;
  const now = () => levelIn(h?.get?.());
  const tell = () => { if (dead || now().level === was) return; was = now().level; try { onChange(); } catch (err) { console.error('player level', err); } };
  const read = () => Promise.resolve().then(() => h?.load?.()).catch(() => null).then(tell);
  try { h = personId && typeof ctx?.makePersonState === 'function' ? ctx.makePersonState(personId, EARNED_KEY) : null; } catch (err) { console.error('player level: open', err); }
  try { off = h?.subscribe?.(tell); } catch { off = null; }
  const ready = read();
  return { now, read, ready: () => ready, destroy() { if (dead) return; dead = true; try { off?.(); } catch { /* gone */ } try { h?.destroy?.(); } catch { /* gone */ } } };
}
