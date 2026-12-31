// rhythm_tracks.js - NIMROD'S OWN SONGS FOR THE RHYTHM GAME, MADE IN CODE (row 2.861). Mike, 2026-12-27: what was there was *"basically
// a metronome"*. A rhythm game needs songs, and it needs them before anybody has brought any.
//
// THE TUNES ARE WRITTEN HERE, as notes, for Nimrod: nobody else's melody, no recording, nothing to download, no license but the
// repository's own. The browser plays them into a WAV once, when one is chosen (a few megabytes in memory, gone with the panel), and
// that plays through the same <audio> a brought level does (rhythm_song.js), so one clock judges both.
//
// THE NOTES TO PRESS ARE THE TUNE'S OWN NOTES, which is what a click track is not: a press lands on something you can hear. A long note
// in the tune is one to hold, and a higher note is a lane further right.
//
// HOW A TUNE IS WRITTEN: a bar is eight steps (half a beat each). A step is a note ("E4"), "-" (the note before goes on) or "." (rest).

const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "F#4" -> its MIDI number, or null. PURE. */
export function midiOf(name) {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  return m ? NAMES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12 : null;
}
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

export const STEPS = 8;                 // steps in a bar
// A quiet bar before the first note, so nobody has to press in the first second.
const LEAD_IN_BARS = 1;
// Steps a tune's note lasts before it is one to hold: a beat and a half. Shorter, and it is over before a hand knows to stay down.
export const HOLD_STEPS = 3;

// JUNK FOR DRUMS (Mike, 2026-12-27: *"instead of like regular drums ... different like sounds"*, *"like the trash and things"*). A part may
// name `beats` in place of `drums`, one a bar. A line is one junk player, sixteen places to a bar: L trash can lid, P pipe, O oil drum,
// b bottle, c chain, S spring, h steam, X the lid through a broken speaker.
const BEATS = {
  wait: ['O...............', '......c.....b...'],
  yard: ['P.....P.........', '..........b.b...'],
  yard2: ['P.....P...P.....', '....c.......c.b.', 'O...............'],
  walk: ['O.....O...O.....', '....L.......L...', 'c.c.c.c.c.c.c.c.', '..........b...b.'],
  walk2: ['O.....O...O..O..', '....L.......L..L', 'c.c.c.c.c.c.c.c.', '..b..b....b..b..'],
  work: ['O..O..O...O.....', '....L.......X...', 'c.cc..c.c.cc..c.', 'P.......P..P....', '..b...b.......b.'],
  work2: ['O..O..O...O.O...', '....L.......X.LL', 'c.cc..c.c.cc..c.', 'P.....P.....P...', '..............h.'],
  hush: ['b...b...b.b.....', '........h.......'],
  hush2: ['b...b...b.b.b.b.', 'S...............'],
  end: ['O...............', 'P...............', 'L...............'],
};
const JUNK = { L: ['lid', 3], P: ['pipe', 4], O: ['oil', 1], b: ['bottle', 4], c: ['chain', 3], S: ['spring', 1], h: ['steam', 1], X: ['crunch', 3] };   // how many of each there are, so one struck again is not the same
// The bass under a beat: [step, half steps up, how many steps long, how loud]. The rest have one long note.
const JUNK_BASS = { yard: [[0, 0, 7.6, 0.1]], work: [[0, 0, 1.4, 1], [3, 0, 0.8, 1], [5, 7, 0.8, 1], [6, 12, 0.8, 1]], hush: [[0, 0, 4, 1]] };
const bassUnder = (beat) => JUNK_BASS[/^(yard|wait)/.test(beat) ? 'yard' : /^(walk|work)/.test(beat) ? 'work' : 'hush'];

// Each part: chords (one a bar) and the tune (one string a bar). `drums`: 0 none, 1 soft, 2 full. `order`: the parts, as played.
const TUNES = [
  { id: 'lantern-street', title: 'Lantern Street', bpm: 96, feel: 'Slow and warm', lead: 'bell',
    parts: {
      in: { drums: 1, chords: ['Am', 'F'], tune: ['A4 . . . E4 . . .', 'F4 . . . C5 - - .'] },
      a: { drums: 1, chords: ['Am', 'F', 'C', 'G'], tune: ['A4 . C5 . E5 . D5 .', 'C5 . A4 . F4 - - .', 'G4 . C5 . E5 . G5 .', 'D5 - - - . . B4 .'] },
      b: { drums: 2, chords: ['F', 'G', 'Em', 'Am'], tune: ['A4 . C5 . F5 . E5 .', 'D5 . B4 . G4 . D5 .', 'E5 . G5 . B4 . E5 .', 'C5 - - - A4 . . .'] },
      c: { drums: 2, chords: ['F', 'C', 'G', 'Am'], tune: ['F5 . E5 F5 A5 . F5 .', 'E5 . D5 E5 G5 . E5 .', 'D5 . B4 D5 G5 . D5 .', 'C5 . B4 . A4 - - .'] },
      out: { drums: 1, chords: ['F', 'Am'], tune: ['A4 . F4 . C5 . . .', 'A4 - - - - - . .'] },
    }, order: ['in', 'a', 'a', 'b', 'c', 'a', 'c', 'out'] },
  { id: 'paper-rockets', title: 'Paper Rockets', bpm: 122, feel: 'Bright and bouncy', lead: 'square',
    parts: {
      in: { drums: 1, chords: ['C', 'G'], tune: ['C5 . . . G4 . . .', 'D5 . . . G5 . . .'] },
      a: { drums: 2, chords: ['C', 'G', 'Am', 'F'], tune: ['E5 . E5 G5 . E5 C5 .', 'D5 . D5 G5 . D5 B4 .', 'C5 . C5 E5 . C5 A4 .', 'A4 . C5 . F5 - - .'] },
      b: { drums: 2, chords: ['F', 'G', 'C', 'Am'], tune: ['F5 . A5 . F5 . C5 .', 'G5 . B4 . D5 . G5 .', 'E5 . G5 . E5 . C5 .', 'A4 - - - C5 . E5 .'] },
      c: { drums: 2, chords: ['C', 'F', 'G', 'C'], tune: ['G5 E5 C5 E5 G5 . C5 .', 'A5 F5 C5 F5 A5 . C5 .', 'G5 D5 B4 D5 G5 . B4 .', 'C5 . E5 . G5 - - .'] },
      rest: { drums: 0, chords: ['Am', 'F'], tune: ['E5 - - - C5 . . .', 'F5 - - - A4 . . .'] },
      out: { drums: 1, chords: ['F', 'C'], tune: ['A4 . C5 . F5 . . .', 'C5 - - - - - . .'] },
    }, order: ['in', 'a', 'a', 'b', 'c', 'rest', 'a', 'b', 'c', 'c', 'out'] },
  { id: 'night-train', title: 'Night Train Home', bpm: 140, feel: 'Fast and driving', lead: 'saw',
    parts: {
      in: { drums: 1, chords: ['Dm', 'Dm'], tune: ['D5 . . . A4 . . .', 'D5 . . . F5 . . .'] },
      a: { drums: 2, chords: ['Dm', 'Bb', 'F', 'C'], tune: ['D5 . F5 D5 A4 . D5 .', 'D5 . F5 D5 Bb4 . D5 .', 'C5 . F5 C5 A4 . C5 .', 'E5 . G5 E5 C5 . E5 .'] },
      b: { drums: 2, chords: ['Gm', 'Dm', 'Bb', 'A'], tune: ['G5 - - . Bb4 . D5 .', 'F5 - - . A4 . D5 .', 'D5 . F5 . Bb4 . F5 .', 'E5 . C#5 . A4 - - .'] },
      c: { drums: 2, chords: ['Dm', 'C', 'Bb', 'A'], tune: ['A5 . F5 D5 F5 . A5 .', 'G5 . E5 C5 E5 . G5 .', 'F5 . D5 Bb4 D5 . F5 .', 'E5 C#5 A4 C#5 E5 - - .'] },
      rest: { drums: 0, chords: ['Bb', 'C'], tune: ['D5 - - - F5 . . .', 'E5 - - - G5 . . .'] },
      out: { drums: 2, chords: ['Dm', 'Dm'], tune: ['D5 . A4 . F5 . A4 .', 'D5 - - - - - . .'] },
    }, order: ['in', 'a', 'a', 'b', 'c', 'a', 'rest', 'b', 'c', 'c', 'out'] },
  { id: 'cloud-harbor', title: 'Cloud Harbor', bpm: 72, feel: 'Very calm', lead: 'bell',
    parts: {
      in: { drums: 0, chords: ['G', 'C'], tune: ['D5 - - - B4 . . .', 'C5 - - - G4 . . .'] },
      a: { drums: 0, chords: ['G', 'Em', 'C', 'D'], tune: ['B4 . D5 . G5 - - .', 'E5 - - . B4 . . .', 'C5 . E5 . G5 - - .', 'F#5 - - . D5 . . .'] },
      b: { drums: 1, chords: ['Em', 'Bm', 'C', 'G'], tune: ['G5 - - . E5 . B4 .', 'F#5 - - . D5 . B4 .', 'E5 . D5 . C5 - - .', 'D5 - - - B4 . . .'] },
      c: { drums: 1, chords: ['C', 'D', 'Bm', 'Em'], tune: ['E5 . G5 . C5 . E5 .', 'D5 . F#5 . A5 - - .', 'F#5 . D5 . B4 . D5 .', 'E5 - - - G4 . B4 .'] },
      out: { drums: 0, chords: ['C', 'G'], tune: ['E5 . C5 . G4 . . .', 'G4 - - - - - . .'] },
    }, order: ['in', 'a', 'a', 'b', 'c', 'a', 'c', 'out'] },
  { id: 'pocket-robots', title: 'Pocket Robots', bpm: 108, feel: 'Playful', lead: 'square',
    parts: {
      in: { drums: 1, chords: ['D', 'A'], tune: ['D5 . D5 . A4 . . .', 'C#5 . C#5 . A4 . . .'] },
      a: { drums: 2, chords: ['D', 'G', 'D', 'A'], tune: ['D5 . F#5 D5 A4 . A4 .', 'B4 . D5 B4 G4 . G4 .', 'A4 . D5 . F#5 . A5 .', 'E5 C#5 A4 . E5 - - .'] },
      b: { drums: 1, chords: ['Bm', 'G', 'Em', 'A'], tune: ['F#5 - - . D5 . B4 .', 'G5 - - . D5 . B4 .', 'E5 . G5 . B4 . G5 .', 'C#5 . E5 . A5 - - .'] },
      c: { drums: 2, chords: ['G', 'A', 'F#m', 'Bm'], tune: ['G5 . G5 B4 D5 . G5 .', 'A5 . A5 C#5 E5 . A5 .', 'F#5 . C#5 . A4 . C#5 .', 'D5 . B4 . F#5 - - .'] },
      rest: { drums: 0, chords: ['G', 'A'], tune: ['B4 - - - D5 . . .', 'C#5 - - - E5 . . .'] },
      out: { drums: 1, chords: ['A', 'D'], tune: ['E5 . C#5 . A4 . . .', 'D5 - - - - - . .'] },
    }, order: ['in', 'a', 'b', 'a', 'c', 'rest', 'a', 'b', 'c', 'c', 'out'] },
  { id: 'copper-canyon', title: 'Copper Canyon', bpm: 116, feel: 'An adventure', lead: 'saw',
    parts: {
      in: { drums: 0, chords: ['Em', 'Em'], tune: ['E5 - - - B4 . . .', 'G5 - - - E5 . . .'] },
      a: { drums: 1, chords: ['Em', 'D', 'C', 'D'], tune: ['E5 . G5 . B4 . E5 .', 'F#5 . D5 . A4 - - .', 'G4 . C5 . E5 . G5 .', 'A5 - - . F#5 . D5 .'] },
      b: { drums: 2, chords: ['G', 'D', 'Am', 'Em'], tune: ['B4 . D5 G5 . D5 B4 .', 'A4 . D5 F#5 . D5 A4 .', 'C5 . E5 A5 . E5 C5 .', 'B4 - - - G5 . E5 .'] },
      c: { drums: 2, chords: ['C', 'D', 'G', 'B'], tune: ['G5 E5 C5 E5 G5 . E5 .', 'A5 F#5 D5 F#5 A5 . F#5 .', 'B5 . G5 . D5 . G5 .', 'F#5 . D#5 . B4 - - .'] },
      rest: { drums: 0, chords: ['C', 'D'], tune: ['E5 - - - G5 . . .', 'F#5 - - - A5 . . .'] },
      out: { drums: 1, chords: ['Em', 'Em'], tune: ['E5 . B4 . G5 . B4 .', 'E5 - - - - - . .'] },
    }, order: ['in', 'a', 'a', 'b', 'c', 'a', 'rest', 'b', 'c', 'c', 'out'] },
  { id: 'scrapyard-parade', title: 'Scrapyard Parade', bpm: 104, feel: 'Played on junk', lead: 'spoon', leadIn: 'wait',
    parts: {
      in: { beats: ['yard', 'yard2'], chords: ['Gm', 'Gm'], tune: ['. . . . . . . .', '. . . . D5 . G4 .'] },
      a: { beats: ['walk', 'walk2', 'walk', 'walk2'], chords: ['Gm', 'F', 'Eb', 'D'], tune: ['G4 . Bb4 D5 . Bb4 G4 .', 'A4 . C5 F5 . C5 A4 .', 'Bb4 . Eb5 G5 . Eb5 Bb4 .', 'A4 . F#4 . D5 - - .'] },
      b: { beats: ['work', 'work2', 'work', 'work2'], chords: ['Eb', 'F', 'Gm', 'Gm'], tune: ['G5 . G5 Eb5 Bb4 . Eb5 .', 'F5 . F5 C5 A4 . C5 .', 'D5 . Bb4 D5 G5 . D5 .', 'G5 F5 D5 Bb4 G4 - - .'] },
      c: { beats: ['work', 'work2', 'work', 'work2'], chords: ['Cm', 'Gm', 'Cm', 'D'], tune: ['C5 . Eb5 . G5 . Eb5 .', 'D5 . Bb4 . G4 . D5 .', 'G5 - - Eb5 C5 . Eb5 .', 'F#5 . A5 . D5 - - .'] },
      hush: { beats: ['hush', 'hush2'], chords: ['Eb', 'D'], tune: ['Bb4 - - - G4 . . .', 'A4 - - - F#4 . . .'] },
      out: { beats: ['walk', 'end'], chords: ['Gm', 'Gm'], tune: ['G5 . D5 . Bb4 . D5 .', 'G4 - - - - - . .'] },
    }, order: ['in', 'a', 'a', 'b', 'c', 'hush', 'a', 'b', 'c', 'b', 'out'] },
];

const CHORD_STEPS = { '': [0, 4, 7], m: [0, 3, 7] };
/** A chord's three notes, in the octave under the tune, its root first. PURE. */
export function chordOf(name) {
  const m = /^([A-G][#b]?)(m?)$/.exec(name);
  const root = m && midiOf(`${m[1]}3`);
  return root == null || !m ? [] : CHORD_STEPS[m[2]].map((s) => root + s);
}

// The tune laid end to end: { bars, notes: [{ step, steps, midi }], chords: [per bar], drums: [per bar: 0, 1, 2, or the name of a beat] }.
function layOut(t) {
  const notes = [], chords = [], drums = [];
  let bar = LEAD_IN_BARS;
  for (let i = 0; i < LEAD_IN_BARS; i += 1) { chords.push(null); drums.push(t.leadIn ?? 1); }
  for (const id of t.order) {
    const p = t.parts[id];
    p.chords.forEach((c, i) => {
      chords.push(c); drums.push(p.beats ? p.beats[i] : p.drums);
      p.tune[i].split(' ').forEach((s, k) => {
        const midi = midiOf(s);
        if (midi != null) notes.push({ step: bar * STEPS + k, steps: 1, midi });
        else if (s === '-' && notes.length) notes[notes.length - 1].steps += 1;
      });
      bar += 1;
    });
  }
  return { bars: bar, notes, chords, drums };
}

export const TRACK_LEVELS = Object.freeze(['Easy', 'Normal', 'Hard']);
/** The songs, for a list: { id, title, feel, bpm, seconds }. */
export const TRACKS = Object.freeze(TUNES.map((t) => Object.freeze({ id: t.id, title: t.title, feel: t.feel, bpm: t.bpm,
  seconds: Math.round((layOut(t).bars * STEPS * 30) / t.bpm) })));
const tuneOf = (id) => TUNES.find((t) => t.id === id) || TUNES[0];
const stepMs = (t) => 30000 / t.bpm;
/** Where a song's sections start, and how long it is, in ms: { starts, long }. PURE. */
export function sectionsOf(id) {
  const t = tuneOf(id), per = STEPS * stepMs(t), starts = [];
  let bar = LEAD_IN_BARS;
  for (const p of t.order) { starts.push(bar * per); bar += t.parts[p].chords.length; }
  return { starts, long: bar * per };
}

/**
 * The notes to press, in beatmap.js's shape: { ms, lane, row, colour, cut, end? }. Easy takes the tune's notes on the first and third
 * beats of a bar, Normal those on any beat, Hard all of them. `high`: 0 to 2, the tune's low, middle, and high notes, for how high a note
 * flies; it is not `row`, because `row` helps choose the button (rhythm_song.js) and these songs' buttons stay as they were. PURE.
 */
export function chartOf(id, level = 'Easy') {
  const t = tuneOf(id);
  const { notes } = layOut(t);
  const every = level === 'Hard' ? 1 : level === 'Normal' ? 2 : 4;
  // Let go half a step before the tune's note ends, so the next one is not still being let go of.
  return notesToPress(notes.filter((n) => n.step % every === 0).map((n) => { const ms = Math.round(n.step * stepMs(t));
    return { ms, midi: n.midi, ...(n.steps >= HOLD_STEPS ? { end: Math.round(ms + (n.steps - 0.5) * stepMs(t)) } : {}) }; }), notes.map((n) => n.midi));
}
/** Notes of any tune ([{ ms, midi, end? }], in order), as notes to press: low on the left, high on the right. `all`: every pitch the tune has. PURE. */
export function notesToPress(notes, all = notes.map((n) => n.midi)) {
  const pitches = [...new Set(all)].sort((a, b) => a - b);
  let last = null, across = 0;
  return notes.map((n) => {
    const lane = Math.min(3, Math.floor((pitches.indexOf(n.midi) * 4) / pitches.length));
    // The way to cut follows the tune: up or down for a step, to the side for a leap (4 half steps or more: a third is where a tune
    // stops sounding like walking), and side to side where it stays.
    const by = last == null ? 0 : n.midi - last;
    const cut = by === 0 ? 2 + (across++ % 2) : Math.abs(by) >= 4 ? (by > 0 ? 3 : 2) : by > 0 ? 0 : 1;
    last = n.midi;
    const high = Math.min(2, Math.floor((pitches.indexOf(n.midi) * 3) / pitches.length));
    // Of sixteen buttons, the same way across as the four lanes, so the first eight are the left hand's.
    const pad = Math.min(15, Math.floor((pitches.indexOf(n.midi) * 16) / pitches.length));
    return { ms: n.ms, lane, row: 0, high, pad, colour: lane > 1 ? 1 : 0, cut, ...(n.end != null ? { end: n.end } : {}) };
  });
}

// ---- the sound -------------------------------------------------------------------------------------------------------------------
export const TRACK_RATE = 32000;       // FOR 44,100: the top of the cymbals. AGAINST: a third more work on a Pi, for a few songs made of soft tones.
const TABLE = 4096;
// One turn of each instrument's wave, from its overtones [how many times the note, how loud].
const wave = (parts) => {
  const out = new Float32Array(TABLE);
  let top = 0;
  for (let i = 0; i < TABLE; i += 1) { for (const [n, a] of parts) out[i] += a * Math.sin((2 * Math.PI * n * i) / TABLE); top = Math.max(top, Math.abs(out[i])); }
  return out.map((v) => v / top);
};
const upTo = (n, f) => Array.from({ length: n }, (_, i) => [i + 1, f(i + 1)]).filter((p) => p[1]);
/** The instruments, as data: overtones [how many times the note, how loud], the seconds one takes to fall away, how loud. `ring`: seconds
 *  it goes on after the hand has left it. `ping`: [how many times the note, how loud, how fast it falls], the click of a struck tine. */
export const VOICES = Object.freeze({
  bell: { overtones: [[1, 1], [2, 0.35], [3, 0.12], [5, 0.08]], fall: 1.1, level: 0.34 },
  square: { overtones: upTo(9, (n) => (n % 2 ? 1 / n : 0)), fall: 0.8, level: 0.2 },
  saw: { overtones: upTo(10, (n) => 1 / n), fall: 0.9, level: 0.2 },
  pad: { overtones: [[1, 1], [2, 0.3], [3, 0.1]], fall: 6, level: 0.055 },
  bass: { overtones: [[1, 1], [2, 0.5], [3, 0.2]], fall: 0.7, level: 0.3 },
  spoon: { overtones: [[1, 1], [2, 0.25]], fall: 0.25, level: 0.36, ring: 0.44, ping: [5.4, 0.07, 0.033] },   // a thumb piano made of old spoons
  tub: { overtones: [[1, 1], [2, 0.5], [3, 0.25]], fall: 0.33, level: 0.3 },
});

// Noise that is the same every time, so a song is.
function sameNoise() { let seed = 7; return () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x3fffffff - 1; }; }
const HITS = {
  kick(rate) {
    const y = new Float32Array(Math.round(0.2 * rate)); let ph = 0;
    for (let i = 0; i < y.length; i += 1) { const s = i / rate; ph += (45 + 110 * Math.exp(-s * 38)) / rate; y[i] = Math.sin(2 * Math.PI * ph) * 0.62 * Math.exp(-s * 16); }
    return y;
  },
  snare(rate, noise) {
    const y = new Float32Array(Math.round(0.16 * rate));
    for (let i = 0; i < y.length; i += 1) { const s = i / rate; y[i] = (noise() * 0.24 + Math.sin(2 * Math.PI * 190 * s) * 0.16) * Math.exp(-s * 24); }
    return y;
  },
  hat(rate, noise) {
    const y = new Float32Array(Math.round(0.045 * rate)); let last = 0;
    for (let i = 0; i < y.length; i += 1) { const x = noise(); y[i] = (x - last) * 0.06 * Math.exp((-i / rate) * 80); last = x; }
    return y;
  },
};
// Struck metal: overtones that do not line up, [how many times the note, how loud, how fast it dies].
function ring(into, rate, f, parts, loud) {
  parts.forEach(([r, a, d], n) => { for (let i = 0; i < into.length; i += 1) { const s = i / rate; into[i] += loud * a * Math.sin(2 * Math.PI * f * r * s + n) * Math.exp(-s * d); } });
  return into;
}
// Noise that dies away: `bright` as a hiss, otherwise as a thud (each sample the mean of the last 14 at 32,000 a second).
function hiss(into, rate, noise, loud, env, bright = true) {
  const back = new Float32Array(Math.max(1, Math.round(rate / 2286))); let last = 0, sum = 0;
  for (let i = 0; i < into.length; i += 1) {
    const x = noise(), j = i % back.length; sum += x - back[j]; back[j] = x;
    into[i] += loud * (bright ? (x - last) * 0.7 : (sum / back.length) * 2.2) * env(i / rate); last = x;
  }
  return into;
}
const room = (seconds, rate) => new Float32Array(Math.round(seconds * rate));
const dying = (d) => (s) => Math.exp(-s * d);
const LID = [[1, 1, 9], [1.47, 0.9, 11], [2.09, 0.8, 8], [2.56, 0.7, 13], [3.39, 0.6, 10], [4.71, 0.5, 16], [6.2, 0.35, 20]];
// The junk, each (rate, noise, which of its kind). Every one is made here, like the drums: no recording.
const SCRAP = {
  lid: (rate, noise, k) => hiss(ring(room(0.5, rate), rate, [310, 345, 282][k], LID, 0.16), rate, noise, 0.2, dying(26)),
  pipe: (rate, noise, k) => ring(room(0.8, rate), rate, [523, 659, 440, 784][k], [[1, 1, 5], [2.76, 0.6, 8], [5.4, 0.35, 14], [8.93, 0.18, 25]], 0.2),
  oil(rate, noise) {
    const y = room(0.45, rate); let ph = 0;
    for (let i = 0; i < y.length; i += 1) { const s = i / rate; ph += (62 + 70 * Math.exp(-s * 30)) / rate; y[i] = 0.62 * Math.sin(2 * Math.PI * ph) * Math.exp(-s * 9); }
    return hiss(ring(y, rate, 148, [[1, 1, 12], [1.59, 0.8, 14], [2.3, 0.6, 18], [3.6, 0.4, 24]], 0.13), rate, noise, 0.1, dying(45), false);
  },
  bottle: (rate, noise, k) => ring(room(0.22, rate), rate, [1870, 2230, 1560, 2490][k], [[1, 1, 22], [2.32, 0.4, 40]], 0.17),
  chain(rate, noise) {                                          // thirteen links, most of them early
    const y = room(0.22, rate), some = () => (noise() + 1) / 2;
    for (let n = 0; n < 13; n += 1) ring(y.subarray(Math.round(some() * some() * 0.17 * rate)).subarray(0, Math.round(0.03 * rate)), rate, 3200 + 3600 * some(), [[1, 1, 150], [1.6, 0.6, 190]], 0.05 + 0.07 * some());
    return y;
  },
  spring(rate) {
    const y = room(0.7, rate); let ph = 0;
    for (let i = 0; i < y.length; i += 1) { const s = i / rate; ph += (230 + 150 * Math.sin(2 * Math.PI * (9 - 5 * s) * s) * Math.exp(-s * 3) + 90 * s) / rate; y[i] = 0.21 * Math.sin(2 * Math.PI * ph) * Math.exp(-s * 5); }
    return y;
  },
  steam: (rate, noise) => hiss(room(0.55, rate), rate, noise, 0.14, (s) => Math.min(1, s / 0.05) * Math.exp(-Math.max(0, s - 0.12) * 9)),
  crunch(rate, noise, k) {                                      // few levels and few samples: a broken speaker
    const y = hiss(SCRAP.lid(rate, noise, k).map((v) => v / 2), rate, noise, 0.5, dying(18), false), held = Math.max(1, Math.round(rate / 4571));
    return y.map((v, i) => 0.8 * Math.round(y[i - (i % held)] * 9) / 9);
  },
};
/** One hit, as samples: the drums ('kick', 'snare', 'hat') and the junk, one of its kind by number ('lid0', 'pipe3', 'chain1'). */
export function hitSamples(hit, rate, noise = sameNoise()) {
  if (HITS[hit]) return HITS[hit](rate, noise);
  const m = /^([a-z]+)(\d)$/.exec(hit), kind = m && Object.values(JUNK).find(([name]) => name === m[1]);
  if (!kind || Number(m[2]) >= kind[1]) return null;
  for (let i = 0; i < Number(m[2]) * 97; i += 1) noise();       // so two chains are not the same chain
  return SCRAP[m[1]](rate, noise, Number(m[2]));
}

// One bar of a junk beat. `sway`: how far a hand is off the beat at most, in steps (4 ms: less than an ear can call late).
function junkBar(events, beat, chord, at, b, hand, sway) {
  // THE MACHINE CATCHES: at the end of every fourth bar at work, whatever lands on the last beat is said four times over, fast.
  const caught = beat.startsWith('work') && (b - LEAD_IN_BARS) % 4 === 3;
  let k = 0;
  for (const line of BEATS[beat]) {
    [...line].forEach((x, i) => {
      if (!JUNK[x]) return;
      const [name, many] = JUNK[x], hit = name + ((b + k) % many), loud = 0.78 * (i % 4 ? 0.8 : 1);
      k += 1;
      if (caught && (i === 12 || i === 13)) { if (i === 12) for (let r = 0; r < 4; r += 1) events.push({ part: 'drums', hit, step: at + 6 + r / 4, steps: 0.25, loud: loud * (1 - 0.12 * r) }); return; }
      events.push({ part: 'drums', hit, step: at + i / 2 + (i ? hand() * sway : 0), loud });
    });
  }
  if (!chord.length) return;
  for (const [s, up, steps, loud] of bassUnder(beat)) events.push({ part: 'bass', voice: 'tub', step: at + s, steps, midi: chord[0] - 12 + up, loud });
  if (!beat.startsWith('yard')) for (const midi of chord) events.push({ part: 'chords', voice: 'pad', step: at, steps: STEPS * 0.98, midi, loud: 0.65, up: 0.15 });
}

/**
 * A SONG AS ITS PARTS, for what plays one live (live_song.js); renderTrack mixes these same notes. { bpm, bars, stepMs, lead,
 * events: [{ part, step, steps, voice, midi, loud, up } or { part: 'drums', step, hit, loud, steps? }] }, bar by bar, then the tune, whose
 * events carry `i`, their place in it. PURE.
 */
export function partsOf(id) {
  const t = tuneOf(id);
  const { bars, notes, chords, drums } = layOut(t);
  const events = [];
  const hand = sameNoise();
  for (let b = 0; b < bars; b += 1) {
    const at = b * STEPS;
    const chord = chords[b] ? chordOf(chords[b]) : [];
    if (typeof drums[b] === 'string') { junkBar(events, drums[b], chord, at, b, hand, 4 / stepMs(t)); continue; }
    for (const midi of chord) events.push({ part: 'chords', voice: 'pad', step: at, steps: STEPS * 0.98, midi, loud: 1, up: 0.12 });
    for (let s = 0; s < STEPS && chord.length; s += drums[b] === 2 ? 1 : 2) {
      if (drums[b] || s === 0) events.push({ part: 'bass', voice: 'bass', step: at + s, steps: drums[b] === 2 ? 0.8 : 1.6, midi: chord[0] - 12 + (drums[b] === 2 && s % 4 === 3 ? 12 : 0), loud: s % 4 ? 0.75 : 1 });
    }
    for (let s = 0; s < STEPS && drums[b]; s += 1) {
      const hit = (name, loud) => events.push({ part: 'drums', hit: name, step: at + s, loud });
      if (s === 0 || s === 4) hit('kick', 1);
      if (drums[b] === 2 && s === 5) hit('kick', 1);
      if ((s === 2 || s === 6) && b >= LEAD_IN_BARS) hit('snare', drums[b] === 2 ? 1 : 0.5);
      if (drums[b] === 2 || s % 2 === 0) hit('hat', s % 2 ? 0.7 : 1);
    }
  }
  notes.forEach((n, i) => events.push({ part: 'tune', voice: t.lead, step: n.step, steps: n.steps * 0.9 + (VOICES[t.lead].ring || 0) * 1000 / stepMs(t), midi: n.midi, loud: 1, i }));
  return { bpm: t.bpm, bars, stepMs: stepMs(t), lead: t.lead, events };
}
/** What renderTrack does to the whole: the tune's echo (steps behind, how loud), and how hard its loudest parts are rounded off. */
export const FINISH = Object.freeze({ echoSteps: 3, echo: 0.28, drive: 1.15 });

/**
 * A song's sound, as samples from -1 to 1 at `rate` a second. It gives the page a turn every few milliseconds (`breathe`), so making one
 * never holds the screen still. `stopped()` true: null.
 */
export async function renderTrack(id, { rate = TRACK_RATE, breathe = () => new Promise((r) => setTimeout(r, 0)), stopped = () => false } = {}) {
  const t = tuneOf(id);
  const { bars, events } = partsOf(id);
  const step = (stepMs(t) / 1000) * rate;
  const out = new Float32Array(Math.ceil(bars * STEPS * step + rate * 1.5));   // and a second and a half to ring out
  const lead = new Float32Array(out.length);
  const tables = {};
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  let since = now();
  const turn = async () => { if (now() - since > 12) { await breathe(); since = now(); } return stopped(); };   // 12 ms: under one frame of a 60 Hz screen

  // One note: a wave, quick up, falling away, and let go at its end. `gate`: how long it is held, in samples.
  function note(into, voice, midi, at, gate, loud = 1, up = 0.004) {
    const v = VOICES[voice];
    const table = tables[voice] || (tables[voice] = wave(v.overtones));
    const inc = (hz(midi) * TABLE) / rate;
    const rise = up * rate, letGo = 0.06 * rate;
    const n = Math.min(into.length - Math.round(at), Math.round(gate + letGo));
    const fall = Math.exp(-1 / (v.fall * rate));
    let phase = 0, env = v.level * loud;
    for (let i = 0, k = Math.round(at); i < n; i += 1, k += 1) {
      const edge = i < rise ? i / rise : i > gate ? Math.max(0, 1 - (i - gate) / letGo) : 1;
      into[k] += table[phase | 0] * env * edge;
      env *= fall;
      phase += inc; if (phase >= TABLE) phase -= TABLE;
    }
    if (v.ping) for (let i = 0, k = Math.round(at), [r, a, d] = v.ping; i < d * 6 * rate && k < into.length; i += 1, k += 1) into[k] += a * loud * Math.sin((2 * Math.PI * r * hz(midi) * i) / rate) * Math.exp(-i / (d * rate));
  }
  const noise = sameNoise();
  const kept = new Map([['kick', hitSamples('kick', rate)]]);      // the snare and the hat are a little different every time
  for (const e of events) {
    if (e.hit) {
      if (!HITS[e.hit] && !kept.has(e.hit)) kept.set(e.hit, hitSamples(e.hit, rate));
      const y = kept.get(e.hit) || hitSamples(e.hit, rate, noise);
      const n = e.steps ? Math.min(y.length, Math.round(e.steps * step)) : y.length, soft = 0.002 * rate;   // cut short: 2 ms to stop in, so it does not click
      for (let i = 0, k = Math.round(e.step * step); i < n && k < out.length; i += 1, k += 1) out[k] += y[i] * e.loud * (e.steps ? Math.min(1, (n - i) / soft) : 1);
    } else note(e.part === 'tune' ? lead : out, e.voice, e.midi, e.step * step, e.steps * step, e.loud, e.up);
    if (await turn()) return null;
  }
  // The tune's echo, a beat and a half behind and getting quieter; then everything together, its loudest parts rounded off.
  const behind = Math.round(step * FINISH.echoSteps);
  for (let i = 0; i < out.length; i += 1) {
    if (i >= behind) lead[i] += lead[i - behind] * FINISH.echo;
    out[i] = Math.tanh((out[i] + lead[i]) * FINISH.drive);
    if (i % 65536 === 0 && await turn()) return null;
  }
  return out;
}
