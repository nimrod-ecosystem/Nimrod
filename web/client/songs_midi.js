// songs_midi.js - A SONG AS A MIDI FILE, AND A MIDI FILE AS A SONG (row 2.878, beta). The song is songs.js's, the file midi_file.js's and midi_write.js's. Pure: no page, no sound, nothing sent.
//
//   OUT: each row is a track on a channel of its own, with its loudness and its filter as the controls every program knows (7 and 74), as midi_out.js sends them. A drum goes to channel 10, on the
//     standard's own number for it. A row that is off is left out: the file is what is heard.
//     A MIDI FILE HAS NO SOUND IN IT, only which notes and when, and the number of an instrument near each of ours. "Save" keeps the whole song. This is for another program.
//
//   IN: *** A TRACK COMES APART INTO CLIPS, *** four bars or so each, and one that comes again is the same clip. FOR one clip for each track: nothing can be cut wrong. AGAINST, and it won: nobody can move a
//     chorus that is in the middle of a ten-minute clip, and a bass line that goes round forty times is one thing to change here and forty there. It is only cut at a bar no note goes over, so a held
//     note is as long as it was.
import { writeMidi } from './midi_write.js';
import { drumOf } from './midi_song.js';
import { hitNote, channelsFor } from './midi_out.js';
import { METERS } from './music_schema.js';
import { TICK } from './time_keys.js';
import { SONG_TEMPO } from './band.js';
import * as S from './songs.js';

const DRUMS = 9, LOUD = 7, FILTER = 74;
// The nearest instrument in the General MIDI list, counted from 0. The ear's choice, where the name is not the same.
const PROGRAMS = Object.freeze({ keys: 0, epiano: 4, harpsichord: 6, organ: 19, accordion: 21, bell: 14, musicbox: 10, marimba: 12, vibes: 11, kalimba: 108, pluck: 45, strings: 48, cello: 42, flute: 73, brass: 61, lead: 80, saw: 81, square: 80,
  bass: 38, sub: 39, wobbass: 87, growl: 87, pad: 89, tide: 95, floating: 88, choir: 52, spoon: 115, wind: 122 });
export const programOf = (sound) => PROGRAMS[String(sound || '').replace(/^ready:/, '')] ?? (/^mine:/.test(sound || '') ? 80 : 0);
/** One of ours for a number of theirs: the same one where there is one, and the nearest of its family where there is not. */
const NEAR = Object.freeze(['keys', 'bell', 'organ', 'pluck', 'bass', 'strings', 'choir', 'brass', 'lead', 'flute', 'lead', 'pad', 'floating', 'pluck', 'marimba', 'wind']);
const EXACT = Object.freeze({ 4: 'epiano', 5: 'epiano', 6: 'harpsichord', 7: 'harpsichord', 10: 'musicbox', 11: 'vibes', 12: 'marimba', 13: 'marimba', 21: 'accordion', 22: 'accordion', 23: 'accordion', 42: 'cello', 43: 'cello', 45: 'pluck', 46: 'pluck',
  48: 'strings', 49: 'strings', 50: 'strings', 51: 'strings', 55: 'strings', 108: 'kalimba' });
export const soundOf = (program) => `ready:${EXACT[program] || NEAR[program >> 3] || 'keys'}`;
const COUNTS = Object.freeze({ '4/4': [4, 4], '3/4': [3, 4], '6/8': [6, 8], '2/4': [2, 4] });

/** A number of a row all through, as turns of a control: one where it is another, a sixteenth note at a time. */
function turnsOf(song, row, port, control, as, long) {
  const to = { instance: row.id, port }, moves = song.tracks.some((t) => t.to.instance === row.id && t.to.port === port), out = [];
  if (!moves && port === 'tone') return out;
  for (let b = 0; b < (moves ? long : TICK); b += TICK) { const value = as(S.numberAt(song, to, b)); if (!out.length || Math.round(value * 127) !== Math.round(out.at(-1).value * 127)) out.push({ at: b, control, value }); }
  return out;
}
/** A song as the bytes of a .mid file, or null when nothing in it is heard. */
export function midiOfSong(song) {
  const long = S.longOf(song), notes = S.notesIn(song), channels = channelsFor(song.rows.map((r) => r.id)), tracks = [];
  for (const r of song.rows) {
    const mine = notes.filter((n) => n.row === r.id); if (!mine.length) continue;
    const kit = /^kit:/.test(r.sound || ''), loud = turnsOf(song, r, 'level', LOUD, (v) => v, long), tone = turnsOf(song, r, 'tone', FILTER, (v) => (v + 1) / 2, long);
    const drums = mine.filter((n) => n.hit || kit).map((n) => ({ ...n, midi: n.hit ? hitNote(n.hit) : n.midi, long: n.long ?? TICK })), tune = mine.filter((n) => !n.hit && !kit);
    // Each clip may have its own instrument, where the row has none.
    const sounds = []; for (const s of r.spots) { const program = programOf(r.sound || song.clips[s.clip].sound); if (sounds.at(-1)?.program !== program) sounds.push({ at: sounds.length ? s.at : 0, program }); }
    if (tune.length) tracks.push({ name: r.name, channel: channels[r.id], notes: tune, turns: [...sounds, ...loud, ...tone] });
    // The drums of every row are on one channel, so its loudness is in how hard each is hit: a control would turn the other rows' down too.
    if (drums.length) tracks.push({ name: r.name, channel: DRUMS, notes: drums.map((n) => ({ ...n, level: n.level * S.numberAt(song, { instance: r.id, port: 'level' }, n.at) })) });
  }
  return tracks.length ? writeMidi({ name: song.name, beats: long, tempos: S.speedsOf(song), meters: [{ beat: 0, count: COUNTS[song.meter][0], of: COUNTS[song.meter][1] }], tracks }) : null;
}

const PIECE = 4;                       // bars in a clip, where nothing is held over the end: as long as a phrase mostly is, and as many as the note editor has
const SPILL = 0.2;                     // beats a note may be cut by there. Fingers let go a little late, and with none of it nearly nothing played by hand would come apart. Less than a sixteenth
const near = (v) => Math.round(v * 1000) / 1000;       // a thousandth of a beat is half a thousandth of a second. The same bar played twice by a program is then the same clip
/** One track's notes as clips, at bars: [{ at, beats, notes }]. Bars with nothing in them are in none. */
function pieces(notes, bar, end) {
  const sorted = [...notes].sort((a, b) => a.at - b.at || a.midi - b.midi), out = [];
  let from = 0, i = 0, j = 0, held = 0;
  for (let to = bar; i < sorted.length; to += bar) {
    while (j < sorted.length && sorted[j].at < to) { held = Math.max(held, sorted[j].at + sorted[j].long); j += 1; }
    if (i === j) { from = to; continue; }
    if (to < end && (to - from < PIECE * bar || held > to + SPILL)) continue;
    out.push({ at: from, beats: to - from, notes: sorted.slice(i, j) }); from = to; i = j; held = 0;
  }
  return out;
}
/** A file's changes of speed as a song's: straight lines, as few as say it to within `by`. */
function speedKeys(tempos, most) {
  const keys = [];
  for (const t of tempos) {
    const at = Math.round(t.beat / TICK) * TICK, v = near(Math.max(SONG_TEMPO.min, Math.min(SONG_TEMPO.max, t.bpm)));
    if (keys.length && at - TICK > keys.at(-1)[0]) keys.push([at - TICK, keys.at(-1)[1]]);              // theirs changes at once, and ours over a sixteenth note
    if (keys.length && keys.at(-1)[0] === at) keys.at(-1)[1] = v; else keys.push([at, v]);
  }
  for (let by = 0.25; ; by *= 2) {
    const out = [keys[0]]; let last = 0;
    for (let i = 2; i <= keys.length; i += 1) {
      const a = keys[last], b = keys[i]; if (b && keys.slice(last + 1, i).every(([at, v]) => Math.abs(a[1] + ((b[1] - a[1]) * (at - a[0])) / (b[0] - a[0]) - v) <= by)) continue;
      out.push(keys[i - 1]); last = i - 1;
    }
    if (out.length <= most) return out.filter((k, i) => !i || k[0] !== out[i - 1][0]);
  }
}
/** What readMidi gave, as a song: { song, left: tracks there was no row for, cut: it was longer than a song may be, slow: a speed was past the ones here }. */
export function songOfMidi(midi, name = '') {
  const m = midi.meters[0], meter = Object.keys(COUNTS).find((k) => COUNTS[k][0] === m?.count && COUNTS[k][1] === m?.of) || '4/4', bar = METERS[meter];
  const all = midi.tracks, keep = new Set([...all].sort((a, b) => b.notes.length - a.notes.length).slice(0, S.ROWS_MOST)), rows = all.filter((t) => keep.has(t)), end = Math.min(S.LONG_MOST, Math.ceil(midi.beats / bar) * bar);
  const clips = {}, had = new Map(), made = []; let last = 0;
  for (const t of rows) {
    const id = `r${last += 1}`, title = String(t.name || t.family).slice(0, 40), spots = []; let n = 0;
    for (const p of pieces(t.notes.filter((x) => x.at < end), bar, end)) {
      const notes = p.notes.map((x) => ({ at: near(x.at - p.at), long: near(Math.max(0.05, Math.min(x.ring || x.long, p.beats - (x.at - p.at)))), level: near(x.level), ...(t.drums ? { hit: drumOf(x.midi) } : { midi: x.midi }) }));
      const text = `${id}|${p.beats}|${JSON.stringify(notes)}`;
      if (!had.has(text)) { const c = `c${last += 1}`; n += 1; had.set(text, c); clips[c] = { id: c, name: `${title} ${n}`, role: t.drums ? 'beat' : t.family === 'Bass' ? 'bass' : 'keys', beats: p.beats, meter, ...(t.drums ? {} : { key: 60, mode: 'major' }), notes }; }
      spots.push({ clip: had.get(text), at: p.at, long: p.beats });
    }
    if (spots.length) made.push({ id, name: title, ...(t.drums ? {} : { sound: soundOf(t.program) }), level: near(t.volume), spots });
  }
  const keys = speedKeys(midi.tempos.filter((t) => t.beat < end || !t.beat), 60), within = (t) => t.bpm >= SONG_TEMPO.min - 0.5 && t.bpm <= SONG_TEMPO.max + 0.5;
  const raw = { format: S.FORMAT, id: S.newId(), name: String(midi.name || name || 'A song').slice(0, 60), bpm: keys[0][1], key: 0, meter, again: false, last, clips, rows: made, tracks: keys.length > 1 ? [{ to: { instance: S.SONG, port: 'speed' }, keys }] : [] };
  return { song: S.readSong(raw), left: all.length - rows.length, cut: midi.beats > S.LONG_MOST, slow: !midi.tempos.every(within) };
}
