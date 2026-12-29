// midi_bytes.js - A small MIDI file, made from plain notes, for a suite. No file from anywhere else is needed, or kept in the repo.
//   midiBytes([{ name, channel, program, notes: [[beat, long, midi, velocity?]], more: [[beat, ...bytes]] }], { bpm, tempos: [[beat, bpm]], perBeat, first })
const num = (v, n) => Array.from({ length: n }, (_, i) => (v >> (8 * (n - 1 - i))) & 255);
export const wait = (v) => { const out = [v & 127]; for (let x = v >> 7; x > 0; x >>= 7) out.unshift((x & 127) | 128); return out; };
const chunk = (tag, bytes) => [...[...tag].map((c) => c.charCodeAt(0)), ...num(bytes.length, 4), ...bytes];
const words = (type, text) => { const b = [...new TextEncoder().encode(text)]; return [0xff, type, ...wait(b.length), ...b]; };
export function midiBytes(tracks, { bpm = 120, tempos = [[0, bpm]], perBeat = 480, format = 1, name = 'A test' } = {}) {
  const track = (events) => {
    let at = 0; const out = [];
    for (const [beat, ...bytes] of [...events].sort((a, b) => a[0] - b[0])) { const t = Math.round(beat * perBeat); out.push(...wait(t - at), ...bytes); at = t; }
    return chunk('MTrk', [...out, 0, 0xff, 0x2f, 0]);
  };
  const all = [[[0, ...words(3, name)], ...tempos.map(([beat, b]) => [beat, 0xff, 0x51, 3, ...num(Math.round(6e7 / b), 3)])]];
  for (const t of tracks) {
    const c = t.channel ?? 0;
    all.push([...(t.name ? [[0, ...words(3, t.name)]] : []), ...(t.program != null ? [[0, 0xc0 | c, t.program]] : []), ...(t.more || []),
      ...t.notes.flatMap(([beat, long, midi, velocity = 100]) => [[beat + long, 0x80 | c, midi, 0], [beat, 0x90 | c, midi, velocity]])]);
  }
  const body = format === 0 ? [track(all.flat())] : all.map(track);
  return new Uint8Array([...chunk('MThd', [...num(format, 2), ...num(body.length, 2), ...num(perBeat, 2)]), ...body.flat()]);
}
/** Four beats of drums, then a flute with a bass under it: a small song. The flute is C D E F G A B C, a beat each, from beat 4. */
export const smallSong = (o) => midiBytes([
  { name: 'Bass', channel: 1, program: 33, notes: [[4, 4, 36], [8, 4, 43]] },
  { name: 'Flute', channel: 0, program: 73, notes: [60, 62, 64, 65, 67, 69, 71, 72].map((m, i) => [4 + i, 0.9, m]) },
  { name: 'Kit', channel: 9, notes: Array.from({ length: 12 }, (_, i) => [i, 0.1, i % 2 ? 38 : 36]) },
], o);
