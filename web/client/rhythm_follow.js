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
 */
export function createFollow({ total = 0, set = null, from = 1 } = {}) {
  let at = set ? Math.max(SLOWEST, Math.min(FASTEST, Math.round((Number(from) || 1) * 100 / STEP) * STEP)) : 100;
  let last = [], untouched = 0, sweep = 0, hits = 0, asked = 0, top = at;
  const counted = new Set();
  const go = (to) => {
    const next = Math.max(SLOWEST, Math.min(FASTEST, to));
    if (!set || next === at) return;
    at = next; top = Math.max(top, at); last = [];
    set(at / 100);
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
    press(j) { if (!j) return; untouched = 0; count(j.i, j.verdict === 'hit'); },
    step(missed) {
      for (; sweep < total && (counted.has(sweep) || missed(sweep)); sweep += 1) {
        if (counted.has(sweep)) continue;
        untouched += 1;
        if (untouched < LISTEN_AFTER) { count(sweep, false); continue; }
        counted.add(sweep);                                   // listening is not doing badly: it is not counted, and what led up to it is taken back
        if (untouched === LISTEN_AFTER) { asked -= LISTEN_AFTER - 1; last = []; }
        go(at + Math.sign(100 - at) * STEP);
      }
    },
    /** `share`: of the notes somebody was there for, how many were hit (null: none). `top`: the fastest it went. */
    state: () => ({ speed: at / 100, top: top / 100, asked, hits, share: asked > 0 ? hits / asked : null }),
  };
}

/**
 * Which level the next song is on: `level` counts from 0 at the easiest, of `levels`. Up for hitting nearly all of it (the ladder's own share
 * for that level) or for keeping up at the fastest; down for missing most of it, or for ending at the slowest. PURE.
 */
export function levelAfter({ level = 0, levels = 3, share = null, speed = 1 } = {}) {
  if (share == null) return level;
  const { up, down } = thresholdsAt(level + 1, levels);
  const by = share >= up || speed * 100 >= FASTEST ? 1 : 1 - share >= down || speed * 100 <= SLOWEST ? -1 : 0;
  return Math.max(0, Math.min(levels - 1, level + by));
}
