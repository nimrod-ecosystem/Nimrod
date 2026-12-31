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

// *** ONLY FOR SOMEBODY WHO SCANS (row 2.767). *** Mike, playing the jam with a mouse: "if you don't have scanning on your account
// or your user, you know, or your device or whatever level, if you don't have it on where it would be triggered there, it shouldn't
// be on in the game jam." So a light that moves by itself, and choices said aloud, are 'auto': on where "How you choose things" is
// "Step through" (settings_fields.js; it is that by itself once a switch is set up), and off everywhere else. A person can still
// say 'on' or 'off' for one game. Read at each use, never kept: the menu can change it while a game is open.
//   AGAINST: somebody with one plain key and nothing set up gets no light. They have the menu's row, or a link with `scan=1`
//   (kiosk.js), and the arrow keys and Enter work everywhere without either.
/** Is "Step through" in force here? A host that cannot say: no. */
export function scanningOn(ctx) {
  try { return ctx?.chooseMode?.() === 'step'; } catch { return false; }
}
/** One such setting's answer: on, off, or 'auto' (anything else) as the screen's scanning is. */
export function whenScanning(ctx, value) {
  if (value === 'on' || value === true) return true;
  if (value === 'off' || value === false) return false;
  return scanningOn(ctx);
}
/** The row for one of them, so it reads the same in every game. */
export const scanField = ({ key, label, on, off, note = '', level = 'standard' }) => ({ key, label, kind: 'choice', default: 'auto', level,
  options: [{ value: 'auto', label: 'When scanning is on for you' }, { value: 'on', label: on }, { value: 'off', label: off }],
  note: `${note ? `${note} ` : ''}Scanning is “How you choose things: Step through”.` });

/** The answer games' "Say the switch choice too" (quiz_flow.js), asked the same way. Their view's `cfgNow` settles it. */
export const SAY_CHOICE_FIELD = scanField({ key: 'sayChoice', label: 'Say the switch choice too', on: 'Yes, as the light reaches it', off: 'Only the question' });

export const WALK_LIGHT_DEFAULTS = Object.freeze({ lightMoves: 'auto', scanMs: 4000 });
export const WALK_LIGHT_LAPS = 3;

/** The two rows a panel adds to its own settings, so they read the same everywhere. */
export const walkLightFields = () => [
  scanField({ key: 'lightMoves', label: 'The light goes round by itself', on: 'Yes', off: 'No, it moves only when pressed',
    note: 'It starts at the first press, and rests after three times round.' }),
  { key: 'scanMs', label: 'How long the light stays on each one', kind: 'number', default: WALK_LIGHT_DEFAULTS.scanMs, min: 1000, max: 15000,
    step: 1000, displayScale: 1000, unit: 'seconds', level: 'standard', note: 'Not faster than the screen’s flashing limit.',
    appliesWhen: (v) => !v || v.lightMoves !== 'off' },
];

/**
 * `settings()` gives `{ lightMoves, scanMs }`; `ctx` answers for 'auto' (`whenScanning`); `flash()` the screen's flash limit. Has next / prev / select, so control_walk.js
 * `bindWalk(bus, type, light)` binds it like a walk. Call `restart()` after drawing something new: the light goes to the first stop.
 * `onAwake(on)`: somebody has started stepping through here, or stopped (`awake()` says which). A panel can put up what only they need, before the light looks for its stops.
 */
export function createWalkLight(root, { settings = () => ({}), ctx = null, flash = () => FLASH_LIMIT_DEFAULT, laps = WALK_LIGHT_LAPS, within = null, onAwake = null,
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  const walk = createControlWalk(root, { follow: false, within });        // `within`: () => a question that takes the light over, or null (control_walk.js)
  let timer = null, awake = false, steps = 0, pressing = false;
  const auto = () => whenScanning(ctx, settings().lightMoves);
  function wake(on) { if (awake === on) return; awake = on; try { onAwake?.(on); } catch (err) { console.error('walk light: awake', err); } }
  const stop = () => { if (timer != null) { clearTimer(timer); timer = null; } };
  function arm() {
    stop();
    if (!awake || !auto() || walk.stops().length < 2 || steps >= walk.stops().length * laps) return;
    timer = setTimer(() => { timer = null; steps += 1; walk.next(); arm(); },
      Math.max(Number(settings().scanMs) || WALK_LIGHT_DEFAULTS.scanMs, minFlashPeriodMs(flash())));
  }
  function restart() { if (!awake) return; steps = 0; walk.clear(); walk.next(); arm(); }
  /** The light on `el`, for one that is awake: into a question, and back to what asked it. */
  function lightOn(el) { if (!awake || !el) return; steps = 0; walk.light(el); arm(); }
  function sleep() { wake(false); stop(); walk.clear(); }
  /** True when the press was used up by waking the light. */
  function wakes() {
    const resting = awake && auto() && timer == null && walk.stops().length > 1;
    if (awake && walk.current() && !resting) return false;
    wake(true); steps = 0;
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
    restart, lightOn, sleep, stops: walk.stops, current: walk.current, awake: () => awake, moving: () => timer != null,
    destroy() { sleep(); root?.removeEventListener?.('click', onClick, true); walk.destroy(); },
  };
}
