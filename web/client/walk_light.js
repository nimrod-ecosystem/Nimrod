// walk_light.js — A PANEL'S BUTTONS WITH ONE SWITCH: control_walk.js's walk, and a light that moves along it by itself.
//
// WHY A FILE. control_walk.js answers next, prev and select, which needs somebody who can send two of them. With one switch the
// light has to move on its own. Adventure and Who Took the Pie? each wrote that for their own choices; this is it once, for any
// panel whose controls are ordinary buttons.
//
//   IT STARTS AT THE FIRST PRESS, not when the panel appears: a light going round for nobody asks for attention.
//   IT RESTS after `laps` times round with no press (THREE, Adventure's number), and the next press only starts it again.
//   A FINGER PUTS IT OUT: somebody touching the panel is not using a switch.
//   Never faster than the screen's flash limit (flash_limit.js): each step darkens one thing and lights another.

import { createControlWalk } from './control_walk.js';
import { FLASH_LIMIT_DEFAULT, minFlashPeriodMs } from './flash_limit.js';

export const WALK_LIGHT_DEFAULTS = Object.freeze({ lightMoves: 'auto', scanMs: 4000 });
export const WALK_LIGHT_LAPS = 3;

/** The two rows a panel adds to its own settings, so they read the same everywhere. */
export const walkLightFields = () => [
  { key: 'lightMoves', label: 'With a switch, the light', kind: 'choice', default: WALK_LIGHT_DEFAULTS.lightMoves, level: 'standard',
    options: [{ value: 'auto', label: 'Goes round by itself' }, { value: 'off', label: 'Moves only when pressed (two switches)' }],
    note: 'It starts at the first press, and rests after three times round.' },
  { key: 'scanMs', label: 'How long the light stays on each one', kind: 'number', default: WALK_LIGHT_DEFAULTS.scanMs, min: 1000, max: 15000,
    step: 1000, displayScale: 1000, unit: 'seconds', level: 'standard', note: 'Not faster than the screen’s flashing limit.',
    appliesWhen: (v) => !v || v.lightMoves !== 'off' },
];

/**
 * `settings()` gives `{ lightMoves, scanMs }`; `flash()` the screen's flash limit. Has next / prev / select, so control_walk.js
 * `bindWalk(bus, type, light)` binds it like a walk. Call `restart()` after drawing something new: the light goes to the first stop.
 */
export function createWalkLight(root, { settings = () => ({}), flash = () => FLASH_LIMIT_DEFAULT, laps = WALK_LIGHT_LAPS,
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  const walk = createControlWalk(root, { follow: false });
  let timer = null, awake = false, steps = 0, pressing = false;
  const auto = () => settings().lightMoves !== 'off';
  const stop = () => { if (timer != null) { clearTimer(timer); timer = null; } };
  function arm() {
    stop();
    if (!awake || !auto() || walk.stops().length < 2 || steps >= walk.stops().length * laps) return;
    timer = setTimer(() => { timer = null; steps += 1; walk.next(); arm(); },
      Math.max(Number(settings().scanMs) || WALK_LIGHT_DEFAULTS.scanMs, minFlashPeriodMs(flash())));
  }
  function restart() { if (!awake) return; steps = 0; walk.clear(); walk.next(); arm(); }
  function sleep() { awake = false; stop(); walk.clear(); }
  /** True when the press was used up by waking the light. */
  function wakes() {
    const resting = awake && auto() && timer == null && walk.stops().length > 1;
    if (awake && walk.current() && !resting) return false;
    awake = true; steps = 0;
    if (!walk.current()) walk.next();
    arm();
    return true;
  }
  function step(dir) { if (wakes()) return; steps = 0; if (dir > 0) walk.next(); else walk.prev(); arm(); }
  const onClick = () => { if (!pressing) sleep(); };
  root?.addEventListener?.('click', onClick, true);
  return {
    next: () => step(1),
    prev: () => step(-1),
    select() {
      if (wakes()) return;
      steps = 0; pressing = true;
      try { walk.select(); } finally { pressing = false; }
      arm();
    },
    restart, sleep, stops: walk.stops, current: walk.current, moving: () => timer != null,
    destroy() { sleep(); root?.removeEventListener?.('click', onClick, true); walk.destroy(); },
  };
}
