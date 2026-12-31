// rhythm_turns.js - WHERE A SONG TURNS, AND WHAT ITS BAND PLAYS AFTER (row 2.861), with no screen and no sound of its own.
// Mike, 2026-12-27: *"the background could go from like day to night, and the instrumentation could change on some of the things, or the
// weather could change"*.
//
// CHECKED FIRST. The places already went from day to evening by thirds of a song (play_places.js `later`), and live_song.js already takes another
// instrument for a part (`instrument`). What was missing is a moment they share, and that is here: a turn is where one of the song's own
// sections starts, so the light, the weather, and the band change where the music does.

import { sectionsOf } from './rhythm_tracks.js';

/** Three looks to a song, as every place has: as it was made, and two later ones. */
export const LOOKS = 3;
/** Which of `n` looks a song has reached, `done` of the way through (0 to 1): for a level somebody brought, whose sections nobody knows. PURE. */
export const hourAt = (done, n) => Math.max(0, Math.min(n - 1, Math.floor((Number(done) || 0) * n)));
/** When one of Nimrod's own songs turns, in ms: at the section starting nearest each third of it. In order, each its own. PURE. */
export function turnsOf(id, looks = LOOKS) {
  const { starts, long } = sectionsOf(id), turns = [];
  for (let k = 1; k < looks; k += 1) {
    const left = starts.filter((ms) => ms > (turns[turns.length - 1] ?? 0));
    if (!left.length) break;
    turns.push(left.reduce((a, b) => (Math.abs(b - (long * k) / looks) < Math.abs(a - (long * k) / looks) ? b : a)));
  }
  return turns;
}
/** Which look a song is in at `ms`. PURE. */
export const lookAt = (ms, turns) => turns.filter((t) => ms >= t).length;

// THE OTHER INSTRUMENTS, as rhythm_tracks.js's VOICES are: overtones [how many times the note, how loud], seconds to fall away, how loud. One
// that goes on longer is set quieter, so a change of instrument is not a change of volume.
const FLUTE = { overtones: [[1, 1], [2, 0.12], [3, 0.04]], fall: 2.2, level: 0.27 };
const ORGAN = { overtones: [[1, 1], [2, 0.5], [3, 0.25], [4, 0.3], [6, 0.1]], fall: 4, level: 0.17 };
const MUSIC_BOX = { overtones: [[1, 1], [4, 0.3], [6, 0.1]], fall: 0.6, level: 0.33, ping: [5.4, 0.05, 0.04] };
const FIDDLE = { overtones: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, n ** -1.4]), fall: 2.5, level: 0.19 };
const STRINGS = { overtones: [[1, 1], [2, 0.5], [3, 0.33], [4, 0.2]], fall: 6, level: 0.055 };
// What a song's tune and chords are played on after each turn, by what its tune starts on. SCRAPYARD PARADE ('spoon') IS NOT HERE: it was
// written with its own changes in it.
const BANDS = Object.freeze({
  bell: [{ tune: FLUTE }, { tune: MUSIC_BOX, chords: STRINGS }],
  square: [{ tune: MUSIC_BOX }, { tune: ORGAN, chords: STRINGS }],
  saw: [{ tune: ORGAN }, { tune: FIDDLE, chords: STRINGS }],
});
/** The band for a look: { tune, chords }, each an instrument's data, or null for the song's own. PURE. */
export function bandFor(lead, look) {
  const b = Object.prototype.hasOwnProperty.call(BANDS, lead) && look > 0 ? BANDS[lead][Math.min(look, BANDS[lead].length) - 1] : {};
  return { tune: b.tune || null, chords: b.chords || null };
}
// The live song hands its notes over a fifth of a second before they sound (live_song.js), so the band is told a quarter of a second early.
// AGAINST: a press in that last quarter has the new sound too soon. FOR, and it wins: otherwise the turn's own first note has the old one.
export const BAND_EARLY_MS = 250;
