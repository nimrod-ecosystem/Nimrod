// scene_light.js - THE LIGHTER MOVING BACKGROUND STEPS DOWN BY ITSELF (row 2.930, 2026-12-31; beta).
//
// Mike: "They just can't do the moving background, even if it's not a game playing ... like when it's just showing pictures
// and did you knows?" Until now "Moving, unless this screen is slow" stood a slow screen's scene still, whatever was on it.
// Now it gets livescene.js's 'light' (a few small pieces move, the rest stands still), and this watches that it is not too much:
// the frames are counted now and then while the light scene moves, and if the screen is not keeping up, twice running, the scene
// stands still for a while and is then tried again. FOUND FIRST: theme_default.js `probeFrames` counts frames; used here as it is.
//
// WHY NOW AND THEN, not all the time: counting frames asks the page to draw every one, which is itself most of what a scene
// costs a Pi (web/tools/pi_scene_bench.py, "THE FRAME COUNTER IS NOT FREE").
//
// THE NUMBERS, EACH A DEFAULT IN ONE PLACE (Rule 1), ARGUED:
//   minFps 30     theme_default.js asks 40 of a full scene before it is made anybody's default. This one was already cut down, and
//                 at 30 a slow drift and a fading photo still look whole. Higher gives up sooner; lower lets a tired screen struggle.
//   firstMs 8000  the first seconds are the page loading, not the scene
//   everyMs 60000 about two seconds counted in each minute, a thirtieth of the time
//   againMs 10000 a slow count is taken again soon: one alone may be a photo being decoded
//   strikes 2     two slow counts running
//   restMs 10 min, doubling to restMaxMs 2 h: a screen busy for a moment gets its scene back; one that is never fast enough is
//                 not asked every few minutes. goodRun 5 good counts running (about five minutes) and the rest is short again.
import { probeFrames } from './theme_default.js';

export const LIGHT_RULE = Object.freeze({ minFps: 30, firstMs: 8000, everyMs: 60000, againMs: 10000, strikes: 2,
  restMs: 10 * 60000, restMaxMs: 120 * 60000, goodRun: 5 });

/**
 * Watch a light scene. `active()`: is it moving now, by its own choice (nothing is counted otherwise). `onChange(tired)`: the
 * answer changed. `probe()` -> { measured, fps }; not measured (a hidden page) counts for nothing. -> { tired(), stop() }.
 */
export function createLightWatch({ active, onChange = null, probe = probeFrames, rule = LIGHT_RULE,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t) } = {}) {
  let tired = false, stopped = false, timer = null, slow = 0, good = 0, rest = rule.restMs;
  const later = (ms) => { if (!stopped) timer = setTimer(turn, ms); };
  const say = (v) => { tired = v; try { onChange?.(v); } catch (err) { console.error('scene light: onChange', err); } };
  async function turn() {
    timer = null;
    if (stopped) return;
    if (tired) { slow = 0; good = 0; say(false); later(rule.firstMs); return; }
    let on = false;
    try { on = !!active?.(); } catch { on = false; }
    if (!on) { slow = 0; later(rule.everyMs); return; }
    let f = null;
    try { f = await probe(); } catch { f = null; }
    if (stopped) return;
    try { on = !!active?.(); } catch { on = false; }          // a game started while it counted: that is not the scene's doing
    if (!on || !f || !f.measured) { later(rule.everyMs); return; }
    if (f.fps >= rule.minFps) {
      slow = 0; good += 1;
      if (good >= rule.goodRun) rest = rule.restMs;
      later(rule.everyMs); return;
    }
    good = 0; slow += 1;
    if (slow < rule.strikes) { later(rule.againMs); return; }
    const wait = rest;
    rest = Math.min(rest * 2, rule.restMaxMs);
    say(true); later(wait);
  }
  later(rule.firstMs);
  return { tired: () => tired, stop() { stopped = true; clearTimer(timer); timer = null; } };
}
