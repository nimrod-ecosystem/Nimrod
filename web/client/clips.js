// clips.js - WHICH CLIPS THERE ARE, AND WHICH ONE A KEY OR A PAD IS (row 2.876). Mike, 2026-12-28: *"the clips you launched, like Ableton's
// other view. Yeah, where you start and stop different loops"*, *"any button could be a loop as well"*.
//
// A CLIP IS A PHRASE (phrases.js), nothing more, so there is no second kind of thing to keep: what somebody makes here is a phrase the
// Background band, a game, or a wire can ask for by the same id. The ready-made ones are phrases.js's.
//
// SIX COLUMNS, the six roles of music_schema.js. One clip at a time plays in each, as in the programs people know.
//   FOR: two bass lines at once is mud, and a press always has a plain meaning. AGAINST: somebody may want two beats. They can make one
//   clip of both.
//
// SOMEBODY'S OWN ARE KEPT in the shared row the sounds and the kits are in (sound_names.js), one key each: PHRASE_PREFIX and the id.
//
// EVERY CLIP HAS A NUMBER by its place: along the first row, then the second. A clip added later goes under its column, so no other clip's
// number changes. MIDI pads play them from FIRST_MIDI up, where pad controllers commonly start, and the keys 1 to 9 and 0 are the first ten.

import { PHRASES, PLACES, normalizePhrase } from './phrases.js';
import { FIRST_MIDI } from './drum_kits.js';

export const PHRASE_PREFIX = 'phrase_';
export const COLUMNS = PLACES;
export const COLUMN_WORDS = Object.freeze({ chords: 'Chords', bass: 'Bass', keys: 'Tune', bells: 'Bells', beat: 'Beat', call: 'Calls' });
export const CLIP_KEYS = Object.freeze(['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0']);
const READY = new Set(Object.values(PHRASES).flat().map((p) => p.id));
const ID_RE = /^my_[\w-]{1,40}$/;

export const newPhraseId = () => `my_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
/** Somebody's own phrase from anywhere, made safe, or null. It has to say which column it is in, and its id is not a ready-made one's. PURE. */
export function normalizeOwn(raw) {
  const p = normalizePhrase(raw);
  if (!p || !ID_RE.test(p.id)) return null;
  return { ...p, role: COLUMNS.includes(p.role) ? p.role : p.notes.some((n) => n.hit) ? 'beat' : 'keys', made: Number(raw.made) || 0 };
}
/** The ones kept in a shared row, oldest first, so that a new one goes at the end. PURE. */
export const savedPhrases = (row) => Object.entries(row || {}).filter(([k, v]) => k.startsWith(PHRASE_PREFIX) && v && typeof v === 'object')
  .map(([, v]) => normalizeOwn(v)).filter(Boolean).sort((a, b) => a.made - b.made || (a.id < b.id ? -1 : 1));
/** Every clip: [{ id, phrase, column, row, number, mine }], by number. PURE. */
export function clipsIn(row) {
  const own = savedPhrases(row);
  return COLUMNS.flatMap((column, c) => [...PHRASES[column], ...own.filter((p) => p.role === column)]
    .map((phrase, r) => ({ id: phrase.id, phrase, column, row: r, number: r * COLUMNS.length + c + 1, mine: !READY.has(phrase.id) })))
    .sort((a, b) => a.number - b.number);
}
/** The clip a message means: its id, or its number. PURE. */
export const clipOf = (clips, x) => clips.find((c) => c.id === x || c.number === Number(x)) || null;
export const clipOfNote = (clips, note) => clips.find((c) => c.number === note - FIRST_MIDI + 1) || null;
export const clipOfKey = (clips, code) => { const i = CLIP_KEYS.indexOf(code); return i < 0 ? null : clips.find((c) => c.number === i + 1) || null; };
export const noteOf = (clip) => (clip.number + FIRST_MIDI - 1 <= 127 ? clip.number + FIRST_MIDI - 1 : null);
