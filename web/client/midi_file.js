// midi_file.js - A .mid FILE, READ INTO PLAIN NOTES (row 2.861). Mike, 2026-12-28, on the rhythm game: *"own songs"*, MIDI among them.
//
// Looked first: midi_in.js and midi_out.js speak to keyboards and devices that are plugged in, and nothing here read a file. This does, for
// anything: the rhythm game (midi_song.js) is the first, and a studio that opens somebody's file is the same call. It makes no sound, sends nothing
// anywhere, and keeps nothing. Written from the Standard MIDI File format (MIDI Association, RP-001), and from no other program's code.
//
//   const midi = readMidi(await file.arrayBuffer());
//   if (midi.problem) say(midi.problem);
//   midi.tracks[0].notes[0]              // { at: 0, long: 1, midi: 60, level: 0.8 }, in beats: phrases.js's own shape
//   const ms = msOf(midi.tempos); ms(4)  // when beat 4 is, through every change of tempo

// THE CAPS. 8 MB and 100,000 notes: a whole symphony is under a tenth of either. FOR none: it is their file. AGAINST: there are joke files with
// millions of notes, made to stop whatever opens them.
export const MIDI_BYTES_MAX = 8e6;
export const MIDI_NOTES_MAX = 100000;
export const isMidi = (name) => /\.(mid|midi|kar|rmi)$/i.test(String(name || ''));
/** For a file chooser's `accept`. */
export const MIDI_ACCEPT = '.mid,.midi,.kar,.rmi,audio/midi,audio/x-midi';
/** The General MIDI families: a sound's number, over eight. */
export const FAMILIES = Object.freeze(['Piano', 'Bells', 'Organ', 'Guitar', 'Bass', 'Strings', 'Choir', 'Brass', 'Reeds', 'Flute', 'Lead synth', 'Soft synth', 'Effects', 'World', 'Percussion', 'Noises']);
const DRUMS = 9;                       // channel 10, counted from 0: the standard's own place for them

const said = (bytes) => {
  let s;
  try { s = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { s = new TextDecoder('windows-1252').decode(bytes); }     // most files are older than UTF-8
  return s.replace(/[\u0000-\u001f\s]+/g, ' ').trim().slice(0, 80);
};

// One track's bytes as [{ tick, ... }], in order. A file that stops in the middle gives what there was.
function eventsIn(b, from, end, track, into) {
  let i = from, tick = 0, status = 0;
  const long = () => { let v = 0, x; do { x = b[i] ?? 0; i += 1; v = v * 128 + (x & 127); } while (x & 128 && i < end); return v; };
  while (i < end) {
    tick += long();
    if (i >= end) break;
    if (b[i] >= 0x80) { status = b[i]; i += 1; } else if (!status) { i += 1; continue; }        // a status is left out when it is the last one again
    if (status === 0xff) {
      const type = b[i]; i += 1;
      const n = long(), data = b.subarray(i, Math.min(end, i + n));
      i += n; status = 0;
      if (type === 0x2f) break;
      if (type === 0x51 && data.length >= 3) into.push({ tick, tempo: (data[0] << 16) | (data[1] << 8) | data[2] });
      else if (type === 0x58 && data.length >= 2) into.push({ tick, meter: { count: data[0] || 4, of: 2 ** Math.min(6, data[1]) } });
      else if (type === 0x03) into.push({ tick, track, name: said(data) });
    } else if (status >= 0xf0) { i += status === 0xf0 || status === 0xf7 ? long() : status === 0xf2 ? 2 : status === 0xf3 ? 1 : 0; status = 0; }
    else {
      const kind = status & 0xf0, two = kind !== 0xc0 && kind !== 0xd0;
      if (i + (two ? 2 : 1) > end) break;
      into.push({ tick, track, kind, channel: status & 15, a: b[i] & 127, b: two ? b[i + 1] & 127 : 0 });
      i += two ? 2 : 1;
    }
  }
}

/**
 * A file's bytes as { name, beats, tempos: [{ beat, bpm }], meters: [{ beat, count, of }], tracks }, or { problem }, in words for a person.
 *   tracks: [{ name, channel, program, family, drums, volume, notes: [{ at, long, midi, level, ring? }] }], only those with notes
 * One for each channel of each track, so a file with everything in one track comes apart as well. `at` and `long` are in beats (quarter notes).
 * `ring`: how long it sounds, when the pedal held it for longer than the hand did. A drum's `midi` is which drum (General MIDI). PURE.
 */
export function readMidi(data) {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data || 0);
  if (b.length > MIDI_BYTES_MAX) return { problem: 'That MIDI file is too large to open here.' };
  const num = (i, n) => { let v = 0; for (let k = 0; k < n; k += 1) v = v * 256 + (b[i + k] ?? 0); return v; };
  const tag = (i) => String.fromCharCode(...b.subarray(i, i + 4));
  const start = tag(0) === 'RIFF' && tag(8) === 'RMID' ? 20 : 0;                  // the same file in a wrapper (.rmi)
  if (tag(start) !== 'MThd') return { problem: 'That is not a MIDI file.' };
  const format = num(start + 8, 2), division = num(start + 12, 2);
  // Beats, or for film, frames: those have no tempo, so a beat is half a second there.
  const frames = division & 0x8000 ? 256 - (division >> 8) : 0;
  const perBeat = frames ? ((frames === 29 ? 29.97 : frames) * (division & 255)) / 2 : division;
  if (!(perBeat > 0)) return { problem: 'That MIDI file could not be read.' };

  const events = [];
  let track = 0;
  for (let p = start + 8 + num(start + 4, 4); p + 8 <= b.length; p += 8 + num(p + 4, 4)) {
    if (tag(p) !== 'MTrk') continue;
    if (format !== 2 || track === 0) eventsIn(b, p + 8, Math.min(b.length, p + 8 + num(p + 4, 4)), track, events);     // format 2 is separate pieces: the first
    track += 1;
  }
  events.sort((x, y) => x.tick - y.tick);                 // it keeps the order of any at the same moment, and pedals and sounds are a channel's, whatever track they are in

  const names = new Map(), tempos = [], meters = [], voices = new Map(), down = new Map(), kept = new Map(), program = {}, volume = {}, pedal = new Set();
  let count = 0, last = 0;
  const lift = (key, tick) => {
    const d = down.get(key);
    if (!d) return;
    down.delete(key);
    d.note.long = tick - d.note.at;
    if (pedal.has(d.channel)) kept.set(d.channel, [...(kept.get(d.channel) || []), d.note]);
  };
  const off = (channel, tick) => { pedal.delete(channel); for (const n of kept.get(channel) || []) if (tick - n.at > n.long) n.ring = tick - n.at; kept.delete(channel); };
  for (const e of events) {
    last = Math.max(last, e.tick);
    if (e.tempo && !frames) tempos.push({ beat: e.tick / perBeat, bpm: 6e7 / e.tempo });
    else if (e.meter) meters.push({ beat: e.tick / perBeat, ...e.meter });
    else if (e.name) { if (!names.has(e.track)) names.set(e.track, e.name); }
    else if (e.kind === 0xc0) program[e.channel] = e.a;
    else if (e.kind === 0xb0) {
      if (e.a === 7) volume[e.channel] = e.b / 127;
      else if (e.a === 64) { if (e.b >= 64) pedal.add(e.channel); else off(e.channel, e.tick); }
    } else if (e.kind === 0x80 || e.kind === 0x90) {
      const key = `${e.track}/${e.channel}/${e.a}`;
      lift(key, e.tick);                                                           // and a key struck again without being let go is a new note
      if (e.kind === 0x80 || !e.b) continue;
      count += 1;
      if (count > MIDI_NOTES_MAX) return { problem: 'That MIDI file has too many notes to open here.' };
      const at = `${e.track}/${e.channel}`;
      if (!voices.has(at)) voices.set(at, { track: e.track, channel: e.channel, program: program[e.channel] ?? 0, volume: volume[e.channel] ?? 100 / 127, notes: [] });    // 100: the standard's own start
      const note = { at: e.tick, long: 0, midi: e.a, level: e.b / 127 };
      voices.get(at).notes.push(note); down.set(key, { note, channel: e.channel });
    }
  }
  for (const key of [...down.keys()]) lift(key, last);
  for (const channel of [...kept.keys()]) off(channel, last);
  if (!voices.size) return { problem: 'There are no notes in that MIDI file.' };

  const tracks = [...voices.values()].sort((x, y) => x.track - y.track || x.channel - y.channel).map((v) => {
    const drums = v.channel === DRUMS, family = drums ? 'Drums' : FAMILIES[v.program >> 3];
    const beats = v.notes.map((n) => ({ at: n.at / perBeat, long: n.long / perBeat, midi: n.midi, level: n.level, ...(n.ring ? { ring: n.ring / perBeat } : {}) }));
    // In a file of one track, the track's name is the whole piece's.
    return { name: (track > 1 && names.get(v.track)) || family, channel: v.channel, program: v.program, family, drums, volume: v.volume, notes: beats };
  });
  if (!tempos.length || tempos[0].beat > 0) tempos.unshift({ beat: 0, bpm: 120 });       // the standard's own, until one is given
  return { name: names.get(0) || '', beats: last / perBeat, tempos, meters, tracks };
}

/** (beat) -> its moment in ms, through a file's changes of tempo. PURE. */
export function msOf(tempos) {
  const at = [];
  for (const t of tempos) {
    const was = at[at.length - 1];
    at.push({ beat: t.beat, per: 60000 / t.bpm, ms: was ? was.ms + (t.beat - was.beat) * was.per : 0 });
  }
  return (beat) => {
    let lo = 0, hi = at.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (at[mid].beat <= beat) lo = mid; else hi = mid - 1; }
    return at[lo].ms + (beat - at[lo].beat) * at[lo].per;
  };
}
