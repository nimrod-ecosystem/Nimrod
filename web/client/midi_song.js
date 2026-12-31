// midi_song.js - A MIDI FILE AS A SONG TO PLAY (row 2.861): its notes sorted into a tune, a bass, chords, and drums, which is what live_song.js
// plays, and a level to press made from the tune. The file is read by midi_file.js. On this device only: nothing is sent, and nothing is kept.
//
// A MIDI file has no sound in it, only which notes and when. So it is played on Nimrod's own instruments, and like Nimrod's own songs a press can be
// the note, the song can speed up, and the band can change. That is what a recording cannot do.

import { readMidi, msOf } from './midi_file.js';
import { STEPS, TRACK_LEVELS, TRACK_RATE, notesToPress } from './rhythm_tracks.js';
import { mixLive } from './live_song.js';
import { encodeWav } from './recorder.js';

const TOGETHER_MS = 30;                // notes this close are one chord: two hands, or one hand's fingers, are never exactly together
const LEAD_MS = 2000;                  // before the first note to press: a note takes up to this long to arrive. An empty start longer than this is cut to it
const SONG_MAX_MS = 20 * 60000;        // FOR longer: an opera. AGAINST: a device that cannot play it live has to make all of its sound first, in memory
// The most notes sounding at once, past which the quieter parts give way. FOR more: a full orchestra has more. AGAINST: each is made as it is played,
// and a Pi is also drawing the game. The same guess as live_song.js's own, until a Pi is measured.
const AT_ONCE = 24;
const HOLD_BEATS = 1.5;                // as rhythm_tracks.js's: shorter is over before a hand knows to stay down
// THE LEAST TIME BETWEEN TWO NOTES TO PRESS at each level: about what Nimrod's own songs come to. A file made by hand is never on the beat exactly, so
// a level cannot be "every other beat" as theirs are; of the notes too close together, the one on the stronger beat stays.
const GAPS = { Easy: 900, Normal: 450, Hard: 200 };

// Which of Nimrod's instruments stands in for each General MIDI family (midi_file.js FAMILIES), and which can carry a tune.
const VOICE = ['bell', 'bell', 'pad', 'spoon', 'bass', 'pad', 'pad', 'saw', 'square', 'bell', 'saw', 'pad', 'pad', 'spoon', 'spoon', 'pad'];
const SINGS = ['bell', 'square', 'saw'];
const voiceFor = (t) => VOICE[t.program >> 3];
// The General MIDI drums by number, as the hits there are here.
export const drumOf = (n) => (n <= 36 ? 'kick' : n <= 40 ? 'snare' : [41, 43, 45, 47, 48, 50, 60, 61, 62, 63, 64, 65, 66].includes(n) ? 'oil0' : n === 56 ? 'pipe0' : [75, 76, 77].includes(n) ? 'bottle0' : 'hat');

/** Of one track's notes, the ones its ear follows: those with nothing higher sounding. The rest is what goes under them. In ms, in order. PURE. */
export function topLine(notes) {
  const top = [], under = [];
  let sounding = [];
  notes.forEach((n, i) => {
    sounding = sounding.filter((m) => m.end > n.ms + TOGETHER_MS);
    let over = sounding.some((m) => m.midi >= n.midi);
    for (let j = i + 1; !over && j < notes.length && notes[j].ms <= n.ms + TOGETHER_MS; j += 1) over = notes[j].midi > n.midi;
    (over ? under : top).push(n);
    sounding.push(n);
  });
  return { top, under };
}

// HOW LIKE A TUNE A TRACK IS. Its name decides when it says; then whether it is one note at a time, high, and there for most of the song. A guess, so the
// list lets a person choose another.
function likeness(t, top, most) {
  const named = /melod|lead|vocal|vox|voice|sing|tune|solo/i.test(t.name) ? 3 : 0, bass = t.family === 'Bass' || /bass/i.test(t.name) ? 3 : 0;
  const mean = t.notes.reduce((a, n) => a + n.midi, 0) / t.notes.length;
  return named - bass + top.length / t.notes.length + Math.max(0, Math.min(1, (mean - 36) / 48)) + 1.5 * (top.length / most);
}

/** A level's notes: no two nearer than `gap` ms, the stronger one kept. `beat` in quarter notes, `level` 0 to 1, `long` in beats. PURE. */
export function thinByBeat(notes, gap) {
  const near = (x, to) => Math.abs(x / to - Math.round(x / to)) * to < 0.06;                 // a sixteenth of a beat: closer than a hand plays
  const weight = (n) => (near(n.beat, 2) ? 3 : near(n.beat, 1) ? 2 : near(n.beat, 0.5) ? 1 : 0) + n.level / 2 + Math.min(1, n.long / 2) / 2;
  const kept = new Map(), at = (n) => Math.floor(n.ms / gap);         // no two can be in the same stretch of `gap`, so only three are looked in
  for (const n of [...notes].sort((a, b) => weight(b) - weight(a) || a.ms - b.ms)) {
    const k = at(n);
    if ([k - 1, k, k + 1].every((x) => !kept.has(x) || Math.abs(kept.get(x).ms - n.ms) >= gap)) kept.set(k, n);
  }
  return [...kept.values()].sort((a, b) => a.ms - b.ms);
}

/**
 * What readMidi gave, as a song: { choices: [{ name, notes }], pick(k) -> { song, level(name) } }, or { problem }.
 * `choices`: the parts that can be the tune, the likeliest first. `song`: for createLiveSong({ song }) and mixLive (rhythm_tracks.js `partsOf` has
 * the shape), with `seconds`. `level('Easy' | 'Normal' | 'Hard')`: notes to press, as chartOf gives them. PURE.
 */
export function songOf(midi) {
  if (midi.problem) return { problem: midi.problem };
  const ms = msOf(midi.tempos);
  const tracks = midi.tracks.map((t) => ({ ...t, notes: t.notes.map((n) => ({ ...n, beat: n.at, ms: ms(n.at), end: ms(n.at + n.long), over: ms(n.at + Math.max(n.long, n.ring || 0)) }))
    .sort((a, b) => a.ms - b.ms || b.midi - a.midi) }));
  const long = tracks.reduce((a, t) => t.notes.reduce((b, n) => Math.max(b, n.over), a), 0);
  if (long > SONG_MAX_MS) return { problem: 'That MIDI file is longer than 20 minutes.' };
  const lines = tracks.filter((t) => !t.drums).map((t) => ({ t, ...topLine(t.notes) }));
  if (!lines.length) return { problem: 'That MIDI file has only drums in it, so there is no tune to play.' };
  const most = Math.max(...lines.map((l) => l.top.length));
  lines.sort((a, b) => likeness(b.t, b.top, most) - likeness(a.t, a.top, most));
  const first = Math.min(...tracks.map((t) => t.notes[0].ms));
  // Steps of half a beat at the tempo it starts in, so 40 to 240 beats a minute and nothing stranger. Every moment is the file's own, whatever a step
  // is: only the bars move away from the file's when its tempo changes, and they are counted for nothing but where the background is.
  let bpm = midi.tempos.filter((t) => t.beat <= tracks.reduce((a, t2) => Math.min(a, t2.notes[0].at), Infinity)).pop().bpm;
  while (bpm < 40) bpm *= 2;
  while (bpm > 240) bpm /= 2;
  const stepMs = 30000 / bpm;

  function pick(k = 0) {
    const line = lines[k] || lines[0];
    const tuneFrom = line.top[0].ms, shift = Math.max(LEAD_MS - tuneFrom, Math.min(0, LEAD_MS - first));
    const when = (n) => Math.round(n.ms + shift);
    const tune = line.top.map((n) => ({ ...n, ms: when(n) })).filter((n, i, all) => !i || n.ms > all[i - 1].ms);
    const event = (part, voice, n, end, loud) => ({ part, voice, step: when(n) / stepMs, steps: Math.max(0.1, (end - n.ms) / stepMs), midi: n.midi, loud });
    const lead = SINGS.includes(voiceFor(line.t)) ? voiceFor(line.t) : 'bell';
    const rest = [];
    const under = (t, notes) => {
      const bass = t.family === 'Bass' || /bass/i.test(t.name), voice = bass ? 'bass' : voiceFor(t);
      // The pad is made to be played three and four notes at a time under a tune, and the others are not: half as loud, so the tune is over them.
      for (const n of notes) rest.push(event(bass ? 'bass' : 'chords', voice, n, n.over, n.level * t.volume * (voice === 'pad' || bass ? 1 : 0.5)));
    };
    for (const l of lines) under(l.t, l === line ? l.under : l.t.notes);
    for (const t of tracks.filter((x) => x.drums)) for (const n of t.notes) rest.push({ part: 'drums', hit: drumOf(n.midi), step: when(n) / stepMs, loud: n.level * t.volume });
    rest.sort((a, b) => a.step - b.step);
    let sounding = [];
    const kept = rest.filter((e) => {
      if (e.hit) return true;
      sounding = sounding.filter((end) => end > e.step);
      if (sounding.length >= AT_ONCE && e.part === 'chords') return false;
      sounding.push(e.step + e.steps);
      return true;
    });
    // The tune is as loud as it was played, though not much softer than the rest: it is what somebody is there to play.
    const events = [...kept, ...tune.map((n, i) => ({ part: 'tune', voice: lead, step: n.ms / stepMs, steps: Math.max(0.2, (n.end + shift - n.ms) / stepMs), midi: n.midi, loud: 0.6 + 0.4 * n.level, i }))];
    const bars = Math.ceil((long + shift) / stepMs / STEPS + 0.01), seconds = Math.round((long + shift) / 1000);
    return {
      song: { bpm, bars, stepMs, lead, events, seconds },
      level(name) {
        // Let go a quarter of a beat before it ends, so the next one is not still being let go of.
        const all = tune.map((n) => ({ ...n, stop: n.long >= HOLD_BEATS ? Math.round(ms(n.at + n.long - 0.25) + shift) : null }));
        return notesToPress(thinByBeat(all, GAPS[name] || GAPS.Easy).map((n) => ({ ms: n.ms, midi: n.midi, ...(n.stop ? { end: n.stop } : {}) })), all.map((n) => n.midi));
      },
    };
  }
  return { choices: lines.map((l) => ({ name: l.t.name, notes: l.top.length })), pick };
}

/**
 * A file somebody chose, in the shape beatmap.js gives a level, so the same list and the same buttons open both: { info, song(), difficulty(d) }, or
 * { problem }. And what only a file of notes has: `parts()`, the song to play live; `choices`, `tune`, and `setTune(k)`, which part is the one to play.
 */
export async function readMidiSong(file, { mix = mixLive } = {}) {
  let made;
  try { made = songOf(readMidi(await file.arrayBuffer())); } catch (err) { console.error('midi song', err); made = { problem: 'That MIDI file could not be read.' }; }
  if (made.problem) return { problem: made.problem };
  let at = 0, now = made.pick(0);
  return {
    info: { title: String(file.name || 'A song').replace(/\.[^.]*$/, '').replace(/_/g, ' ').trim() || 'A song', artist: '', mapper: '',
      difficulties: TRACK_LEVELS.map((difficulty) => ({ characteristic: 'Standard', difficulty })) },
    choices: made.choices,
    get tune() { return at; },
    setTune(k) { at = made.choices[k] ? k : 0; now = made.pick(at); },
    parts: () => now.song,
    difficulty: async (d) => ({ notes: now.level(d.difficulty), problems: [] }),
    /** All of it as one sound, for a device that cannot play it live. */
    async song() {
      const sound = await mix(null, { song: now.song });
      return new Blob([encodeWav(sound.getChannelData(0), TRACK_RATE)], { type: 'audio/wav' });
    },
  };
}
