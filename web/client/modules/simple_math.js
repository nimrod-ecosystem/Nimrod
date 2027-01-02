// simple_math.js — THE OLD "SIMPLE MATH" PANEL, KEPT SO A SCREEN THAT HAS ONE KEEPS WORKING (row 2.45).
//
// Mike, 2026-10-01: *"The simple math isn't a separate game... the math module should have some
// questions for absolute beginners."* The game itself now lives in `../math_beginner.js` and is Math's
// Beginner level (`algebra.js`). This file only REGISTERS the `simple_math` type, for the panels that
// already exist: same game, same saved settings (the keys did not change), the same `simple_math/*`
// verbs and score source, and its sums stay FIXED where somebody set them (`mathLevel: 'fixed'`;
// the adaptive ladder is one setting away). Why this rather than rewriting saved screens to Math:
// `../math_beginner.js`'s header.
//
// It is no longer OFFERED: a page that should not offer it simply does not import this file (the
// composer, the parts page); the kiosk keeps importing it so an old screen still mounts.

import { registerModule } from '../module.js';
import { GAME, beginnerMath, beginnerSettings } from '../math_beginner.js';
import { OFFER_FIELD } from '../between_rounds.js';   // "Did you know?" and "History" after an answer
import { START_VOICE } from '../game_start.js';

export {
  GAME, LINES, DEFAULTS, OPS, MATH_LEVELS, MATH_LEVEL_MODES, RATING_GAME, makeProblems, padBoard, mathBank,
  mathAdapter, mathView, beginnerSettings, beginnerMath,
} from '../math_beginner.js';

// Read by a host that lists modules to ADD: this one is not offered any more (see the header).
export const FOLDED_INTO = 'algebra';

registerModule(
  { type: GAME, title: 'Simple math', core: 'new',
    description: 'Counting, plus, minus and times on small numbers. It is now the Beginner level of Math. '
      + 'It is kept so a screen that already has this panel keeps working.',
    // IT WAITS FOR START, SAYING NOTHING (Mike, 2026-11-28: "add Start to spelling and simple math too"). It used to ask
    // its first sum aloud the moment it opened, to whoever was in the room. Same defaults as every other quiz game
    // (game_start.js argues them); no demo row, since there is no demo sum yet.
    dependsOn: 'local', importance: 'optional', foldedInto: FOLDED_INTO, voice: START_VOICE,
    settings: [...beginnerSettings({ levelDefault: 'fixed', withStart: true }), { ...OFFER_FIELD, level: 'advanced' }] },
  beginnerMath({ type: GAME, startGate: true, facts: true }),
);
