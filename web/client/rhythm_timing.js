// rhythm_timing.js - THE TAP-ALONG TEST'S ARITHMETIC (row 2.861): how late somebody's presses land, by ear and by eye.
//
// A Bluetooth speaker plays a song up to a few tenths of a second after the browser thinks it did; a television shows a picture late; a
// switch takes a moment to close. Nobody can be expected to know those numbers, so the game asks for taps instead, twice:
//   BY EAR   taps along to clicks, nothing to look at:   late = the sound's delay + the hand's
//   BY EYE   taps along to notes landing, no sound:      late = the picture's delay + the hand's
// The first is how presses are judged in a song (they follow the music): "My presses land late by". The difference of the two is how
// much later the notes have to be drawn to land when the sound is heard: "Show the notes later by". The hand cancels out of it.

export const CHECK_BEAT_MS = 800;       // 75 a minute: slow enough that a tap half a beat late is still told from the next beat's
export const CHECK_BEATS = 12;
export const CHECK_SKIP = 2;            // the first two are for finding the beat
export const CHECK_ENOUGH = 5;          // fewer taps than this say nothing
export const LATE_MIN = -200, LATE_MAX = 500, SHOW_MIN = -300, SHOW_MAX = 500, STEP_MS = 10;

const middle = (list) => { const s = [...list].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const tidy = (ms, lo, hi) => Math.max(lo, Math.min(hi, Math.round(ms / STEP_MS) * STEP_MS)) || 0;

/**
 * How late taps landed. `taps`: when each came, ms from the first beat. A tap belongs to the beat it is at most a quarter of a beat ahead
 * of (people tap late far more than early). -> { late, spread, count }, or null when there were too few. The middle one, not the
 * average, so one stray tap changes nothing. PURE.
 */
export function howLate(taps, { beatMs = CHECK_BEAT_MS, beats = CHECK_BEATS, skip = CHECK_SKIP } = {}) {
  const first = new Map();
  for (const t of taps || []) {
    const k = Math.floor((t + beatMs / 4) / beatMs);
    if (k >= skip && k < beats && !first.has(k)) first.set(k, t - k * beatMs);
  }
  const off = [...first.values()];
  if (off.length < CHECK_ENOUGH) return null;
  const late = middle(off);
  return { late, spread: middle(off.map((d) => Math.abs(d - late))), count: off.length };
}

/** The two rows from the two halves of the test (`eye` null: only the first was done). PURE. */
export function timingFrom(ear, eye = null) {
  if (!ear) return null;
  return { pressOffset: tidy(ear.late, LATE_MIN, LATE_MAX), ...(eye ? { showLate: tidy(ear.late - eye.late, SHOW_MIN, SHOW_MAX) } : {}) };
}
