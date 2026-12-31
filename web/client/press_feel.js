// press_feel.js: WHAT A BUTTON DOES WHEN IT IS PRESSED (2026-12-29). It gives a little, and it can click.
//
// Mike, 2026-12-29: "maybe we have button animations and click sounds if we want to. Those could be nice to have on or off."
// One listener for a whole screen, so no button and no module has to know. The movement is page_motion.js's `press`; the sound is
// game_pieces.js's `tick`, already in the site. Two settings of the screen, because a room hears it: the movement is on to begin
// with and the sound is off. FOR the sound on: somebody who cannot see the button move knows the press counted. AGAINST, and it
// wins: a screen that ticks at every press at night, beside a bed, before anybody chose it.
//
// ONE PRESS, ONE CLICK. A finger, a mouse, a key, and a switch (which presses with el.click()) all end as a `click`, so that is what is
// heard. But one press can make several: the bar's button is clicked, and then the panel's own hidden button by the bar
// (panel_buttons.js barPress); a label clicks its tick box. So after the first, the rest of the same turn of the page is the same
// press. And a button nobody can see neither moves nor sounds, which covers a bar that passes its press on a moment later.
//
// WHEN IT MOVES. After the press has done its work, not before: many panels draw their buttons again at each press, and a movement
// on the old one would never be seen. If the button was replaced, the one now in its place with the same words moves.
//
// WHAT IT DOES NOT COVER: a switch that works a panel directly (a game's own select) presses no button, so nothing moves or sounds.
import { arrive } from './page_motion.js';

export const PRESS_MOVE_KEY = 'pressMove';
export const PRESS_SOUND_KEY = 'pressSound';
export const PRESS_MOVE_FIELD = Object.freeze({ key: PRESS_MOVE_KEY, label: 'Buttons move when pressed', kind: 'toggle', default: true, level: 'standard',
  help: 'A button gets a little smaller and comes back. Nothing moves on a device that asks for less motion.' });
export const PRESS_SOUND_FIELD = Object.freeze({ key: PRESS_SOUND_KEY, label: 'Buttons click when pressed', kind: 'toggle', default: false, level: 'standard',
  help: 'A short, soft click. Mute and the volume work on it too.' });

const BUTTONS = 'button,[role="button"],.n-btn';
const off = (b) => b.disabled || b.getAttribute('aria-disabled') === 'true';
/** Can somebody see it? A button the bar carries for a panel is hidden there. */
export function canBeSeen(el) {
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0)) return false;
  return typeof el.checkVisibility !== 'function' || el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true });
}
const wordsOf = (b) => b.getAttribute('aria-label') || b.textContent.trim();
/** The button to move: the one pressed, or the one drawn in its place. Null when it is gone, or is now something else. */
function nowAt(was) {
  if (was.el.isConnected) return was.el;
  const b = was.doc.elementFromPoint?.(was.x, was.y)?.closest?.(BUTTONS);
  return b && wordsOf(b) === was.words ? b : null;
}

/**
 * Listens on `root` (a screen, or a whole document).
 *   settings()   the row the two settings are in, read at each press
 *   level()      how loud a short sound may be now, 0 to 1 (audio_bus.js shortSoundLevel)
 *   play(level)  makes the click; the site's own when left out
 *   later(fn)    runs fn when this turn of the page is over; a suite turns it by hand
 * -> { destroy() }
 */
export function attachPressFeel(root, { settings = () => ({}), level = () => 1, play = tick(), later = (fn) => setTimeout(fn, 0) } = {}) {
  let same = false, gone = false;
  const onClick = (e) => {
    const el = e.target?.closest?.(BUTTONS);
    if (same || !el || off(el) || !canBeSeen(el)) return;
    const s = settings() || {}, moves = s[PRESS_MOVE_KEY] !== false, sounds = s[PRESS_SOUND_KEY] === true;
    if (!moves && !sounds) return;
    same = true;
    if (sounds) { const lv = level(); if (lv > 0) { try { play(lv); } catch (err) { console.error('press_feel: sound', err); } } }
    const r = el.getBoundingClientRect(), doc = el.ownerDocument, win = doc.defaultView;
    // Something half the window wide or more is a panel you can press, and all of it moving would be a lurch.
    const small = Math.max(r.width, r.height) < Math.max(win.innerWidth, win.innerHeight) / 2;
    const was = { el, doc, x: r.left + r.width / 2, y: r.top + r.height / 2, words: wordsOf(el) };
    later(() => {
      same = false;
      if (gone || !moves || !small) return;
      const b = nowAt(was);
      // One that is moving for a reason of its own (a button that asks to be noticed) is left to it.
      if (b && canBeSeen(b) && (b.hasAttribute('data-pm-in') || win.getComputedStyle(b).animationName === 'none')) arrive(b, 'press');
    });
  };
  root.addEventListener('click', onClick, true);      // on the way down: a panel that stops its clicks is heard too
  return { destroy() { gone = true; root.removeEventListener('click', onClick, true); if (play.end) play.end(); } };
}

/** The site's `tick`, loaded the first time it is wanted. It has no source of its own on the audio bus: `level` is the bus's word. */
function tick() {
  let made = null, tones = null, ended = false;
  const play = (lv) => {
    made ||= Promise.all([import('./game_tones.js'), import('./game_pieces.js')]).then(([t, p]) => {
      if (ended) return null;
      tones = t.createGameTones({ volume: 0.3 });     // under a game's own .5: it is a detail, not an event. By reckoning, not yet by ear
      return (l) => p.playSound({ tone: (hz, ms, o) => tones.tone(hz, ms, { ...o, level: o.level * l }) }, 'tick');
    });
    made.then((go) => go?.(lv)).catch((err) => { made = null; console.error('press_feel: sound', err); });
  };
  play.end = () => { ended = true; tones?.destroy?.(); };
  return play;
}
