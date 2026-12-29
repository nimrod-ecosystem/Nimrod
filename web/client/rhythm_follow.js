// rhythm_follow.js - HOW FAST A SONG GOES, AND HOW HARD THE NEXT ONE IS, FROM HOW SOMEBODY IS DOING (row 2.861), with no screen and no clock.
// Mike, 2026-12-27: *"the tempo of the music could actually change"*, and harder or faster depending on how you do.
//
// THIS FILE DECIDES. live_song.js changes the speed (`speed(x)`, the pitch stays), and rhythm_song.js keeps the time a press is allowed the
// same at any speed. The ladder the answer games climb is rating.js's, and its numbers are used here: about four in five right is where a
// game is neither dull nor a slog.
//
// A SPEED IS A WHOLE NUMBER OF HUNDREDTHS in here, so a step up and a step down land where they started.

import { LADDER_DEFAULTS, thresholdsAt } from './rating.js';

export const FOLLOWS = ['same', 'speed', 'both'];
// HOW FAR. A quarter either way. FOR more: a strong player runs out of room sooner on Easy. AGAINST: past it a song stops sounding like itself,
// and the harder levels are there for that. HOW MUCH AT A TIME: a twentieth, about as small a change of speed as people notice.
export const SLOWEST = 75, FASTEST = 125, STEP = 5;
// HOW MANY NOTES ARE LOOKED AT. Eight, two bars of an easy song. FOR fewer: it answers sooner. AGAINST: with four, one slip is a quarter
// of them. The count starts again after a change, so each speed is judged by itself.
export const LOOK_AT = 8;
// Around the ladder's four in five: nine in ten is faster, under seven in ten is slower.
const ROOM = 0.1;
// Eight in a row with no press at all is somebody listening (rhythm_part.js says the same): the song goes back to its own speed, a step a note.
const LISTEN_AFTER = 8;

/**
 * `set(x)`: told the new speed, 1 being the song's own. Left out for a song that cannot change speed: it is still counted. `from`: where to
 * start, for a second song in a row. `press(j)`: rhythm_song.js's answer to each press. `step(missed)`: every frame. PURE but for `set`.
 *
 * `home`: the speed a song starts at and goes back to, `fastest`: as far as it goes (percents, both somebody's own settings). `moves`: false
 * keeps it where it started, whatever is pressed.
 *
 * EASED OFF (Mike, 2026-12-28: *"you can choose to slow down the tempo if you want ... you can only go up as fast as like you've earned"*):
 * `ease(-1)` is a step slower than now, `ease(1)` a step back up, as far as was earned and no further. While it is eased, hitting everything
 * earns nothing more, since it is an easier song; missing still slows it. The points go by the speed it is really at, so easing off costs its bonus.
 */
export function createFollow({ total = 0, set = null, from = 1, home = 100, fastest = FASTEST, moves = true } = {}) {
  const base = Math.round((Number(home) || 100) / STEP) * STEP, high = Math.max(Number(fastest) || FASTEST, base), low = Math.min(SLOWEST, base);
  let at = set ? Math.max(low, Math.min(high, Math.round((Number(from) || 1) * 100 / STEP) * STEP)) : 100;      // what was earned
  let cap = Infinity;                                                                                         // and what somebody eased it to
  const now = () => Math.min(at, cap);
  let last = [], untouched = 0, sweep = 0, hits = 0, asked = 0, top = at;
  const counted = new Set();
  const change = (earned, eased) => {
    const was = now();
    at = Math.max(low, Math.min(high, earned)); cap = Math.max(low, eased) >= at ? Infinity : Math.max(low, eased);
    if (now() === was) return false;
    top = Math.max(top, now()); last = [];
    set(now() / 100);
    return true;
  };
  const go = (to) => {
    if (!set || !moves || to === at) return;
    if (cap === Infinity) change(to, Infinity);
    else if (to < at) change(to, cap - STEP);                   // still too fast for them, so it slows from where it is
  };
  function count(i, hit) {
    if (counted.has(i)) return;
    counted.add(i);
    asked += 1; if (hit) hits += 1;
    last.push(hit);
    if (last.length < LOOK_AT) return;
    last = last.slice(-LOOK_AT);
    const share = last.filter(Boolean).length / LOOK_AT;
    if (share >= LADDER_DEFAULTS.target + ROOM) go(at + STEP);
    else if (share < LADDER_DEFAULTS.target - ROOM) go(at - STEP);
  }
  if (at !== 100) set(at / 100);
  return {
    /** A step slower (-1) or back up (1). Whether the speed changed. */
    ease(by) {
      if (!set) return false;
      return change(at, now() + Math.sign(by) * STEP);
    },
    press(j) { if (!j) return; untouched = 0; count(j.i, j.verdict === 'hit'); },
    step(missed) {
      for (; sweep < total && (counted.has(sweep) || missed(sweep)); sweep += 1) {
        if (counted.has(sweep)) continue;
        untouched += 1;
        if (untouched < LISTEN_AFTER) { count(sweep, false); continue; }
        counted.add(sweep);                                   // listening is not doing badly: it is not counted, and what led up to it is taken back
        if (untouched === LISTEN_AFTER) { asked -= LISTEN_AFTER - 1; last = []; }
        go(at + Math.sign(base - at) * STEP);
      }
    },
    /** `share`: of the notes somebody was there for, how many were hit (null: none). `top`: the fastest it went. */
    state: () => ({ speed: now() / 100, earned: at / 100, eased: cap !== Infinity, slowest: low / 100, top: top / 100, asked, hits, share: asked > 0 ? hits / asked : null }),
  };
}

/**
 * Which level the next song is on: `level` counts from 0 at the easiest, of `levels`. Up for hitting nearly all of it (the ladder's own share
 * for that level) or for keeping up at the fastest; down for missing most of it, or for ending at the slowest. PURE.
 */
export function levelAfter({ level = 0, levels = 3, share = null, speed = 1, fastest = FASTEST } = {}) {
  if (share == null) return level;
  const { up, down } = thresholdsAt(level + 1, levels);
  const by = share >= up || speed * 100 >= fastest ? 1 : 1 - share >= down || speed * 100 <= SLOWEST ? -1 : 0;
  return Math.max(0, Math.min(levels - 1, level + by));
}
