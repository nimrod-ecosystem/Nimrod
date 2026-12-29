// game_pieces.js — THE GAME MAKER'S PIECES, EACH ONE THING ON ITS OWN (row 2.825, 2026-12-26, beta).
//
// Mike, 2026-12-26: "each piece should only do its one thing". So a timer only keeps time and a counter only counts. Neither knows
// there is a game: game_run.js holds them and passes on what they say, and a room or a board can hold the same ones later.
//
// CHECKED FIRST (register.py --find timer, counter, picture): the Clock module's timer is a whole panel, run by the wall clock, and a
// game's timer has to stop when the game is paused. scoreboard.js `newCounter` is a saved row that turns over each day. A button's
// face is the talking board's card (card_face.js), and the board's drawings are used as they are (aac_symbols.js).
import { cardFaceHTML, escapeHtml as esc } from './card_face.js';
import { SYMBOL_NAMES, symbolSvg } from './aac_symbols.js';

/** Keeps time while it runs. It is told how much passed, so whoever holds it decides when time passes. `tick` is true as it ends. */
export function createTimer(ms) {
  let left = ms, on = false;
  return {
    start() { left = ms; on = true; },
    stop() { on = false; },
    reset() { left = ms; on = false; },
    tick(passed) {
      if (!on) return false;
      left = Math.max(0, left - passed);
      if (left > 0) return false;
      on = false;
      return true;
    },
    left: () => left, running: () => on,
  };
}

export const COUNT_MAX = 9999;      // four digits: what fits the counter's place on a phone, and more than a game here needs
/** Counts. `watch`: the numbers somebody wants to hear about. `add` gives those it has just come to, or gone past, either way. */
export function createCounter(start = 0, watch = []) {
  let value = start;
  return {
    add(n) {
      const was = value;
      value = Math.max(-COUNT_MAX, Math.min(COUNT_MAX, value + n));
      return watch.filter((w) => (was < w && value >= w) || (was > w && value <= w));
    },
    value: () => value,
  };
}

// ---- pictures: ours, drawn here, and the talking board's. A game names one; it never brings one -------------------------------
const draw = (inner) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const DRAWN = Object.freeze({
  star: draw('<path fill="#f2c14e" d="M50 10 L62 37 L91 40 L69 60 L76 89 L50 74 L24 89 L31 60 L9 40 L38 37 Z"/>'),
  heart: draw('<path fill="#d9637a" d="M50 86 C18 62 10 46 14 31 C19 13 41 13 50 32 C59 13 81 13 86 31 C90 46 82 62 50 86 Z"/>'),
  moon: draw('<path fill="#e8dca0" d="M62 12 A40 40 0 1 0 88 66 A32 32 0 0 1 62 12 Z"/>'),
  sun: draw('<circle cx="50" cy="50" r="19" fill="#f2c14e"/><path d="M50 10V20M50 80V90M10 50H20M80 50H90M22 22L29 29M71 71L78 78M22 78L29 71M71 29L78 22"/>'),
  key: draw('<circle cx="30" cy="50" r="17" fill="#e0b354"/><circle cx="30" cy="50" r="5"/><path d="M47 50H90M74 50V66M88 50V63"/>'),
  door: draw('<path fill="#a9744f" d="M26 90V16H74V90Z"/><path d="M14 90H86"/><circle cx="64" cy="55" r="3" fill="currentColor"/>'),
  flower: draw('<path d="M50 56V92M50 78C40 78 34 72 32 64"/><g fill="#c98bc4"><circle cx="50" cy="22" r="11"/><circle cx="68" cy="35" r="11"/><circle cx="61" cy="55" r="11"/><circle cx="39" cy="55" r="11"/><circle cx="32" cy="35" r="11"/></g><circle cx="50" cy="40" r="9" fill="#f2c14e"/>'),
  fish: draw('<path fill="#6fa8c9" d="M12 50C28 26 56 26 70 50C56 74 28 74 12 50Z"/><path fill="#6fa8c9" d="M70 50L90 33V67Z"/><circle cx="30" cy="46" r="3" fill="currentColor"/>'),
  cat: draw('<path fill="#b9a18a" d="M22 44L24 16L41 30H59L76 16L78 44C82 70 66 86 50 86C34 86 18 70 22 44Z"/><path d="M38 50V54M62 50V54M46 64L50 67L54 64M50 67V72"/>'),
  gift: draw('<path fill="#7fae7a" d="M18 44H82V88H18Z"/><path fill="#7fae7a" d="M12 28H88V44H12Z"/><path d="M50 28V88M50 28C36 28 28 12 40 12C48 12 50 22 50 28C50 22 52 12 60 12C72 12 64 28 50 28Z"/>'),
});
export const PICTURE_NAMES = Object.freeze([...new Set([...Object.keys(DRAWN), ...SYMBOL_NAMES])]);
export const pictureSvg = (name) => (Object.hasOwn(DRAWN, name) ? DRAWN[name] : SYMBOL_NAMES.includes(name) ? symbolSvg(name) : '');

// ---- sounds: [pitch, how long in ms, when in seconds]. All soft, none longer than a second ------------------------------------
const NOTES = Object.freeze({
  chime: [[784, 160, 0], [1047, 260, 0.1]],
  pop: [[520, 70, 0]],
  low: [[220, 200, 0]],
  win: [[523, 150, 0], [659, 150, 0.14], [784, 150, 0.28], [1047, 380, 0.42]],
  tick: [[900, 35, 0]],
});
export const SOUND_NAMES = Object.freeze(Object.keys(NOTES));
/** `tones`: a game_tones.js, so it goes through the screen's own sound, and a call is louder. */
export function playSound(tones, name) {
  for (const [hz, ms, at] of Object.hasOwn(NOTES, name) ? NOTES[name] : []) tones?.tone(hz, ms, { type: 'triangle', level: 0.7, inSec: at });
}

// ---- how each one looks. Every word goes through esc ---------------------------------------------------------------------------
/** Seconds left, as a clock: "7", "1:05". It rounds up, so it says 0 only when it has ended. */
export const clockWords = (ms) => { const s = Math.ceil(ms / 1000); return s < 60 ? String(s) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const buttonFace = ({ id, words, picture }) => `<button type="button" class="n-btn is-game gm-press" data-press="${esc(id)}">${cardFaceHTML({ word: words, symbol: pictureSvg(picture) })}</button>`;
/** The place of a button that is hidden for now: the others stay where they were. */
export const buttonGap = () => '<span class="gm-gap" aria-hidden="true"></span>';
export const wordsFace = ({ id, words }) => `<p class="gm-words" data-words="${esc(id)}">${esc(words)}</p>`;
export const pictureFace = ({ picture, words }) => `<div class="gm-picture"${words ? ` role="img" aria-label="${esc(words)}"` : ''}>${pictureSvg(picture)}</div>`;
export const timerFace = ({ id, words, left }) => `<p class="gm-meter">${words ? `<span>${esc(words)}</span> ` : ''}<b data-clock="${esc(id)}">${clockWords(left)}</b></p>`;
export const counterFace = ({ id, words, value }) => `<p class="gm-meter">${words ? `<span>${esc(words)}</span> ` : ''}<b data-count="${esc(id)}">${value}</b></p>`;
