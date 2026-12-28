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
];

const CHORD_STEPS = { '': [0, 4, 7], m: [0, 3, 7] };
/** A chord's three notes, in the octave under the tune, its root first. PURE. */
export function chordOf(name) {
  const m = /^([A-G][#b]?)(m?)$/.exec(name);
  const root = m && midiOf(`${m[1]}3`);
  return root == null || !m ? [] : CHORD_STEPS[m[2]].map((s) => root + s);
}

// The tune laid end to end: { bars, notes: [{ step, steps, midi }], chords: [per bar], drums: [per bar] }.
function layOut(t) {
  const notes = [], chords = [], drums = [];
  let bar = LEAD_IN_BARS;
  for (let i = 0; i < LEAD_IN_BARS; i += 1) { chords.push(null); drums.push(1); }
  for (const id of t.order) {
    const p = t.parts[id];
    p.chords.forEach((c, i) => {
      chords.push(c); drums.push(p.drums);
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

/**
 * The notes to press, in beatmap.js's shape: { ms, lane, row, colour, cut, end? }. Easy takes the tune's notes on the first and third
 * beats of a bar, Normal those on any beat, Hard all of them. PURE.
 */
export function chartOf(id, level = 'Easy') {
  const t = tuneOf(id);
  const { notes } = layOut(t);
  const every = level === 'Hard' ? 1 : level === 'Normal' ? 2 : 4;
  const pitches = [...new Set(notes.map((n) => n.midi))].sort((a, b) => a - b);
  let last = null, across = 0;
  return notes.filter((n) => n.step % every === 0).map((n) => {
    const lane = Math.min(3, Math.floor((pitches.indexOf(n.midi) * 4) / pitches.length));
    const ms = Math.round(n.step * stepMs(t));
    // The way to cut follows the tune: up or down for a step, to the side for a leap (4 half steps or more: a third is where a tune
    // stops sounding like walking), and side to side where it stays.
    const by = last == null ? 0 : n.midi - last;
    const cut = by === 0 ? 2 + (across++ % 2) : Math.abs(by) >= 4 ? (by > 0 ? 3 : 2) : by > 0 ? 0 : 1;
    last = n.midi;
    // Let go half a step before the tune's note ends, so the next one is not still being let go of.
    return { ms, lane, row: 0, colour: lane > 1 ? 1 : 0, cut, ...(n.steps >= HOLD_STEPS ? { end: Math.round(ms + (n.steps - 0.5) * stepMs(t)) } : {}) };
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
/** The instruments, as data: overtones [how many times the note, how loud], the seconds one takes to fall away, how loud. */
export const VOICES = Object.freeze({
  bell: { overtones: [[1, 1], [2, 0.35], [3, 0.12], [5, 0.08]], fall: 1.1, level: 0.34 },
  square: { overtones: upTo(9, (n) => (n % 2 ? 1 / n : 0)), fall: 0.8, level: 0.2 },
  saw: { overtones: upTo(10, (n) => 1 / n), fall: 0.9, level: 0.2 },
  pad: { overtones: [[1, 1], [2, 0.3], [3, 0.1]], fall: 6, level: 0.055 },
  bass: { overtones: [[1, 1], [2, 0.5], [3, 0.2]], fall: 0.7, level: 0.3 },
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
/** One hit of the drums, as samples. */
export const hitSamples = (hit, rate, noise = sameNoise()) => (HITS[hit] ? HITS[hit](rate, noise) : null);

/**
 * A SONG AS ITS PARTS, for what plays one live (live_song.js); renderTrack mixes these same notes. { bpm, bars, stepMs, lead,
 * events: [{ part, step, steps, voice, midi, loud, up } or { part: 'drums', step, hit, loud }] }, bar by bar, then the tune, whose
 * events carry `i`, their place in it. PURE.
 */
export function partsOf(id) {
  const t = tuneOf(id);
  const { bars, notes, chords, drums } = layOut(t);
  const events = [];
  for (let b = 0; b < bars; b += 1) {
    const at = b * STEPS;
    const chord = chords[b] ? chordOf(chords[b]) : [];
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
  notes.forEach((n, i) => events.push({ part: 'tune', voice: t.lead, step: n.step, steps: n.steps * 0.9, midi: n.midi, loud: 1, i }));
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
  }
  const noise = sameNoise();
  const kick = hitSamples('kick', rate);
  for (const e of events) {
    if (e.hit) {
      const y = e.hit === 'kick' ? kick : hitSamples(e.hit, rate, noise);
      for (let i = 0, k = Math.round(e.step * step); i < y.length && k < out.length; i += 1, k += 1) out[k] += y[i] * e.loud;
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
