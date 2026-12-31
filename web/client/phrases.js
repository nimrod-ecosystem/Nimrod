// phrases.js - SHORT PHRASES OF MUSIC, AS NOTES, APART FROM ANY SOUND (row 2.880). Mike, 2026-12-28: *"I'm not thinking songs as much as
// stems"*, *"maybe you can even separate the notes from the instrument"*, *"a catalog of MIDI phrases"*.
//
// A PHRASE: { schema, kind: 'phrase', id, name, beats, key, notes: [{ at, long, midi, level }] }, and what music_schema.js lists for matching
// (role, tags, meter, mode, tempo, chords). `at` and `long` are in beats, so how fast it goes is
// up to what plays it; `beats` is how long it is before it comes round again; `key` is the midi number of its home note, so it can be
// moved to fit. A drum's note has `hit` in place of `midi`. It may say `sound`, the instrument it was written for, and may be ignored.
//
// EVERY PHRASE HERE FITS EVERY OTHER. They are written over the same four bars, C, A minor, F, G, so any of them can come and go under any
// other. That is what makes them parts to mix and match, and it is the one rule for adding one.
//
// A PERSON'S OWN THEME is already in motif.js (made from their name, or written by them). `phraseOf` turns one into a phrase: there is no
// second list of themes.

import { midiOf } from './rhythm_tracks.js';
import { normalizeMotif } from './motif.js';
import { ROLES, describe } from './music_schema.js';

const HOME = 60;                         // C4
const PHRASE_NOTES = 512;                   // a phrase, not a song: more than a minute of fast notes
const PHRASE_BEATS = 64;                    // sixteen bars
const num = (v, lo, hi, d) => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const words = (v, max) => String(v ?? '').trim().slice(0, max);

// Phrases this page has checked already: they are not checked again each time they are played. A copy of one is.
const checked = new WeakSet();
/** A phrase as it may come from anywhere, checked, or null. `whole`: a part of a whole song, made here (stems.js), so as long as it is. PURE. */
export function normalizePhrase(raw, { whole = false } = {}) {
  const BEATS_MAX = whole ? Infinity : PHRASE_BEATS, NOTES_MAX = whole ? Infinity : PHRASE_NOTES;
  const beats = num(raw?.beats, 0.25, BEATS_MAX, null);
  if (beats === null || !Array.isArray(raw?.notes)) return null;
  const notes = raw.notes.slice(0, NOTES_MAX).map((n) => {
    const at = Number(n?.at);
    if (!Number.isFinite(at) || at < 0 || at >= beats) return null;
    const level = num(n.level, 0, 1, 1);
    if (typeof n.hit === 'string' && n.hit) return { at, hit: n.hit.slice(0, 40), long: num(n.long, 0.01, BEATS_MAX, null), level };
    const midi = num(n.midi, 0, 127, null);
    return midi === null ? null : { at, long: num(n.long, 0.05, BEATS_MAX, 1), midi, level };
  }).filter(Boolean).sort((a, b) => a.at - b.at);
  if (!notes.length) return null;
  const pitched = notes.some((n) => n.midi != null);         // drums have no key to be in
  const out = { ...describe({ ...raw, kind: 'phrase' }), id: words(raw.id, 64) || 'phrase', name: words(raw.name, 60) || 'A phrase', beats,
    ...(pitched ? { key: Math.round(num(raw.key, 0, 127, HOME)) } : {}), notes, ...(raw.sound ? { sound: words(raw.sound, 80) } : {}) };
  checked.add(out);
  return out;
}

/** A person's or a character's theme (motif.js) as a phrase, out to the end of its last bar. Null when it is not one. PURE. */
export function phraseOf(motif, name = 'A theme') {
  const m = normalizeMotif(motif);
  if (!m) return null;
  let at = 0;
  const notes = m.notes.map(([midi, beats]) => { const n = { at, long: beats * 0.95, midi, level: 1 }; at += beats; return n; });
  return normalizePhrase({ id: 'theme', name, beats: Math.ceil(at / 4) * 4, key: HOME, mode: 'major', role: 'call', tags: ['theme'], notes });
}

// Written the way rhythm_tracks.js writes a tune: a note, "-" (it goes on), or "." (rest), `step` beats each. Several lines: together.
const FOUR = ['I', 'vi', 'IV', 'V'];     // C, A minor, F, G, in the key of C
function written(id, name, step, lines, { level = 1, ...about } = {}) {
  const all = [].concat(lines).map((l) => l.trim().split(/\s+/));
  const notes = [];
  for (const line of all) {
    let on = null;
    line.forEach((s, i) => {
      const midi = midiOf(s);
      if (midi != null) notes.push(on = { at: i * step, long: step * 0.95, midi, level });
      else if (s === '-' && on) on.long += step;
      else on = null;
    });
  }
  return Object.freeze(normalizePhrase({ id, name, beats: all[0].length * step, key: HOME, mode: 'major', meter: '4/4', ai_written: true, ...about, notes }));
}
// Hits: { which: sixteen places to a bar of four beats }.
function struck(id, name, lines, level, about) {
  const notes = [];
  for (const [hit, line] of Object.entries(lines)) [...line].forEach((x, i) => { if (x !== '.') notes.push({ at: i / 4, hit, level: level * (x === 'o' ? 0.5 : 1) }); });
  return Object.freeze(normalizePhrase({ id, name, beats: Object.values(lines)[0].length / 4, meter: '4/4', role: 'beat', ai_written: true, ...about, notes }));
}

/** The six places in a band, and the phrases written for each, its usual one first. A phrase will play in any place. */
export const PHRASES = Object.freeze({
  chords: [
    written('warm', 'Warm chords', 4, ['C3 A2 F2 G2', 'E3 C3 A2 B2', 'G3 E3 C3 D3', 'B3 G3 E3 G3'], { role: 'chords', chords: FOUR, tags: ['calm', 'warm', 'soft'], tempo: [40, 110],
      sound: 'pad' }),
    written('open', 'Open chords', 4, ['C3 A2 F2 G2', 'G3 E3 C3 D3', 'D4 B3 G3 A3'], { role: 'chords', chords: FOUR, tags: ['calm', 'dreamy', 'open', 'airy'], tempo: [40, 110],
      sound: 'pad' }),
  ],
  bass: [
    written('roots', 'Slow and low', 2, 'C2 - A1 - F1 - G1 -', { role: 'bass', chords: FOUR, tags: ['calm', 'simple'], tempo: [40, 160],
      sound: 'bass' }),
    written('steps', 'Walking', 1, 'C2 . G2 . A1 . E2 . F1 . C2 . G1 . D2 B1', { role: 'bass', chords: FOUR, tags: ['playful', 'walking'], tempo: [60, 160],
      sound: 'bass' }),
  ],
  keys: [
    written('rolling', 'Rolling', 0.5, 'C4 . G4 . E4 . G4 . A3 . E4 . C4 . E4 . F3 . C4 . A3 . C4 . G3 . D4 . B3 . D4 .', { level: 0.7, role: 'keys', chords: FOUR, tags: ['calm', 'happy', 'flowing'], tempo: [50, 130],
      sound: 'bell' }),
    written('falling', 'Falling', 0.5, 'G4 E4 D4 C4 . . . . E4 C4 B3 A3 . . . . C4 A3 G3 F3 . . . . D4 B3 A3 G3 . . . .', { level: 0.7, role: 'keys', chords: FOUR, tags: ['sad', 'dreamy', 'flowing'], tempo: [40, 110],
      sound: 'bell' }),
  ],
  bells: [
    written('box', 'Music box', 0.5, 'G5 . E5 . . . C5 . . . . . E5 . D5 . C5 . . . A4 . C5 . D5 . . . . . . .', { level: 0.6, role: 'bells', chords: FOUR, tags: ['dreamy', 'playful', 'music box'], tempo: [40, 110],
      sound: 'spoon' }),
    written('stars', 'A few stars', 0.5, '. . . E6 . . . . . . . . . C6 . . . . A5 . . . . . . . . . . D6 . .', { level: 0.5, role: 'bells', chords: FOUR, tags: ['mysterious', 'dreamy', 'sparse'], tempo: [40, 130],
      sound: 'bell' }),
  ],
  beat: [
    struck('clock', 'Bottles and chain', { bottle0: 'x.......o.......', bottle2: '....o.......x...', chain0: '..o...o...o...o.' }, 0.6, { tags: ['calm', 'playful', 'junk', 'soft'], tempo: [40, 130] }),
    struck('brushes', 'Soft drums', { kick: 'x.......x.......', snare: '....o.......o...', hat: 'x.o.x.o.x.o.x.o.' }, 0.5, { tags: ['calm', 'soft'], tempo: [50, 130] }),
    struck('yard', 'Scrapyard', { oil0: 'x.....x...x.....', lid0: '....x.......x...', chain1: 'x.o.x.o.x.o.x.o.', pipe1: '..............x.' }, 0.6, { tags: ['playful', 'tense', 'junk', 'industrial'], tempo: [60, 150] }),
  ],
  call: [
    written('question', 'A question', 0.5, '. . . . E5 G5 A5 - G5 - - - . . . .', { role: 'call', tags: ['playful', 'question', 'video game'], tempo: [50, 150],
      sound: 'square' }),
    written('visitor', 'A visitor', 0.5, 'G4 . C5 . E5 - D5 C5 G5 - - - . . . .', { role: 'call', tags: ['happy', 'fanfare'], tempo: [50, 150],
      sound: 'bell' }),
    written('knock', 'Two and two', 0.5, 'C5 C5 . . G5 G5 . . . . . . . . . .', { role: 'call', tags: ['playful', 'knock'], tempo: [50, 150],
      sound: 'spoon' }),
  ],
});
export const PLACES = ROLES;
/** What they are all written over: what another phrase has to fit (music_schema.js `fits`). */
export const COMMON = Object.freeze({ meter: '4/4', mode: 'major', chords: Object.freeze(FOUR) });
const byId = new Map(Object.values(PHRASES).flat().map((p) => [p.id, p]));
/** A phrase by its id, or the phrase itself when that is what it was given. Null when there is none. */
export const phraseBy = (x) => (typeof x === 'string' ? byId.get(x) || null : checked.has(x) ? x : normalizePhrase(x));
