// lullabies.js - THE BEDTIME SONGS, AS PHRASES (row 2.876). Two tunes everybody knows and nobody owns: "Twinkle, Twinkle, Little Star" is a French folk
// tune of the 1700s, and Brahms wrote his Lullaby in 1868. Written here from memory as notes, for band.js to play round and round.
//
// Written as rhythm_tracks.js writes a tune: a note, "-" (it goes on), or "." (rest). `bar` is beats in a bar, and `chords` one to each `each` beats.

import { midiOf } from './rhythm_tracks.js';
import { normalizePhrase } from './phrases.js';
import { chordNotes } from './moods.js';

const TWINKLE = 'C4 C4 G4 G4 A4 A4 G4 - F4 F4 E4 E4 D4 D4 C4 -';
const SONGS = [
  { id: 'twinkle', name: 'Twinkle, Twinkle, Little Star', meter: '4/4', step: 1, each: 2,
    tune: `${TWINKLE} G4 G4 F4 F4 E4 E4 D4 - G4 G4 F4 F4 E4 E4 D4 - ${TWINKLE}`,
    chords: 'I I IV I IV I V I I IV I V I IV I V I I IV I IV I V I' },
  { id: 'brahms', name: 'Brahms’s Lullaby', meter: '3/4', step: 0.5, each: 3,
    tune: '. . . . E4 E4 G4 - - E4 E4 - G4 - - - E4 G4 C5 - B4 - - A4 A4 - G4 - D4 E4 F4 - D4 - D4 E4 F4 - - - D4 F4 B4 A4 G4 - B4 - C5 - - - C4 C4 '
      + 'C5 - - - A4 F4 G4 - - - E4 C4 F4 - G4 - A4 - G4 - - - C4 C4 C5 - - - A4 F4 G4 - - - E4 C4 F4 - E4 - D4 - C4 - - - . .',
    chords: 'I I I I I V V V I IV I V I IV I V I' },
];
function made(s) {
  const words = s.tune.trim().split(/\s+/), notes = []; let on = null;
  words.forEach((w, i) => { const midi = midiOf(w); if (midi != null) notes.push(on = { at: i * s.step, long: s.step * 0.95, midi: midi + 12, level: 0.8 }); else if (w === '-' && on) on.long += s.step; else on = null; });
  const beats = words.length * s.step, about = { beats, key: 60, mode: 'major', meter: s.meter, tags: ['calm', 'soft', 'lullaby'], tempo: [40, 100] };
  // Under it, the chord one note at a time, as a music box has it. Struck and let ring, so nothing hums.
  const under = s.chords.split(' ').flatMap((c, i) => { const [a, b, d] = chordNotes(c); return (s.each === 2 ? [a, d] : [a, b, d]).map((midi, k) => ({ at: i * s.each + k, long: 1.4, midi, level: k ? 0.4 : 0.55 })); });
  return Object.freeze({ id: s.id, name: s.name, beats, tune: normalizePhrase({ ...about, id: `lullaby:${s.id}`, name: s.name, role: 'bells', notes }, { whole: true }),
    under: normalizePhrase({ ...about, id: `lullaby:${s.id}:under`, name: `${s.name}: under it`, role: 'keys', notes: under.filter((n) => n.at < beats) }, { whole: true }) });
}
export const LULLABIES = Object.freeze(SONGS.map(made));
export const lullabyOf = (id) => LULLABIES.find((s) => s.id === id) || LULLABIES[0];
