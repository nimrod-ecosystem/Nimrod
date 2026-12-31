// glide.js — SOMETHING THAT GLIDES BACK AND FORTH BY ITSELF, AND STOPS ON A PRESS: one switch is enough to put it anywhere (row 2.878, 2026-12-29, beta).
//
// Mike, 2026-12-29: "No module should ever have an asset that's locked inside of it." This was Brickbreaker's paddle (breakout.js), which uses it from here now,
// with the same sums. It is a paddle there; it could be a crane, a target, or a basket.
//
// Checked first (register.py --find glide, sweep, paddle): brick_drop.js moves by whole studs, stack_line.js comes back from an end by as far as it went past it,
// and lighthouse.js goes round. None of those is this one. They could use pressGlide, and are left alone.
//
// A glider is { x, dir: 1 or -1, moving }, in any unit. These CHANGE the one they are given, as bounce.js does: they run every frame, on a small computer too.
import { clamp } from './bounce.js';

/** On by `far`, if it is moving, between `lo` and `hi`, turning at each. True when it turned. */
export function glide(p, far, lo, hi) {
  if (!p.moving) return false;
  p.x += p.dir * far;
  if (p.x <= lo) { p.x = lo; p.dir = 1; return true; }
  if (p.x >= hi) { p.x = hi; p.dir = -1; return true; }
  return false;
}
/**
 * The press: it stops where it is, or it sets off again. `toward`: where somebody would want it to go, so the worst wait (it sets off the wrong way, with no
 * switch to turn it round) does not happen. Without it, on the way it was going. `near`: closer than this is there already.
 */
export function pressGlide(p, toward = null, near = 0.5) {
  if (p.moving) { p.moving = false; return false; }
  if (toward !== null && Math.abs(toward - p.x) > near) p.dir = toward > p.x ? 1 : -1;
  p.moving = true;
  return true;
}
/** Toward `want`, by `far` at most, and no farther than `lo` and `hi`: something that follows by itself. */
export function follow(p, want, far, lo, hi) { p.x = clamp(p.x + clamp(want - p.x, -far, far), lo, hi); }
