// midi_write.js - PLAIN NOTES, WRITTEN AS A .mid FILE (row 2.878, beta). The other way from midi_file.js, and in the shape it reads, so what one writes the other gives back.
//
// Looked first: midi_out.js sends notes to a device as they sound, and dev/midi_bytes.js makes small files for tests. Nothing here could make a file somebody keeps, for Ableton, Logic, or anything
// else that opens MIDI. Written from the Standard MIDI File format (MIDI Association, RP-001). Pure: no page, and nothing is sent anywhere.
//
//   writeMidi({ name, tempos: [{ beat, bpm }], meters: [{ beat, count, of }], tracks: [{ name, channel, notes: [{ at, long, midi, level }], turns: [{ at, program } | { at, control, value }] }] })
//     -> its bytes. Beats are quarter notes, a level and a value are 0 to 1, and channels are counted from 0. `program` on a track is a turn at 0.
const PER_BEAT = 480;                  // ticks in a beat: what most programs write. A sixteenth and a triplet both come out whole
const TEMPO_MOST = 0xffffff;           // three bytes of millionths of a second to a beat

const big = (v, n) => Array.from({ length: n }, (_, i) => Math.floor(v / 256 ** (n - 1 - i)) & 255);
const seven = (v) => Math.max(0, Math.min(127, Math.round(v * 127)));
const tick = (beat) => Math.max(0, Math.round(beat * PER_BEAT));
function pushLong(out, v) { const b = [v & 127]; for (let x = Math.floor(v / 128); x > 0; x = Math.floor(x / 128)) b.unshift((x & 127) | 128); for (const x of b) out.push(x); }
function chunk(tag, bytes) { return [...[...tag].map((c) => c.charCodeAt(0)), ...big(bytes.length, 4)]; }
function words(type, text) { const b = [...new TextEncoder().encode(String(text || '').slice(0, 80))], out = [0xff, type]; pushLong(out, b.length); return [...out, ...b]; }

/** [{ t, o, bytes }] as a track. `o`: what comes first at one moment: a sound and a control, then a key let go, then a key pressed. */
function track(events, end) {
  const out = []; let at = 0;
  for (const e of events.sort((a, b) => a.t - b.t || a.o - b.o)) { pushLong(out, e.t - at); for (const x of e.bytes) out.push(x); at = e.t; }
  pushLong(out, Math.max(0, end - at)); out.push(0xff, 0x2f, 0);
  return out;
}
/** A key that is pressed again before it was let go is let go first, and of two at once the louder is kept: a key can only be down once, and the first one's end would cut the second. */
function pressed(notes) {
  const last = new Map(), out = [];
  for (const n of notes.map((x) => ({ from: tick(x.at), to: Math.max(tick(x.at) + 1, tick(x.at + (x.long ?? 0.25))), key: Math.max(0, Math.min(127, Math.round(x.midi))), hard: Math.max(1, seven(x.level ?? 1)) })).sort((a, b) => a.from - b.from)) {
    const was = last.get(n.key);
    if (was && was.from === n.from) { was.to = Math.max(was.to, n.to); was.hard = Math.max(was.hard, n.hard); continue; }
    if (was && was.to > n.from) was.to = n.from;
    last.set(n.key, n); out.push(n);
  }
  return out;
}
export function writeMidi({ name = '', tempos = [], meters = [], tracks = [], beats = 0 } = {}) {
  const lists = tracks.map((t) => ({ ...t, keys: pressed(t.notes || []) })), end = Math.max(tick(beats), ...lists.flatMap((t) => (t.keys.length ? [t.keys.reduce((m, k) => Math.max(m, k.to), 0)] : [])));
  const first = [{ t: 0, o: 0, bytes: words(3, name) },
    ...meters.map((m) => ({ t: tick(m.beat), o: 0, bytes: [0xff, 0x58, 4, m.count & 255, Math.round(Math.log2(m.of)), 24, 8] })),
    ...tempos.map((x) => ({ t: tick(x.beat), o: 0, bytes: [0xff, 0x51, 3, ...big(Math.min(TEMPO_MOST, Math.round(6e7 / x.bpm)), 3)] }))];
  const all = [track(first, end), ...lists.map((t) => {
    const c = t.channel & 15, turns = [...(t.program != null ? [{ at: 0, program: t.program }] : []), ...(t.turns || [])];
    return track([{ t: 0, o: 0, bytes: words(3, t.name) },
      ...turns.map((x) => ({ t: tick(x.at), o: 1, bytes: x.program != null ? [0xc0 | c, x.program & 127] : [0xb0 | c, x.control & 127, seven(x.value)] })),
      ...t.keys.flatMap((k) => [{ t: k.from, o: 3, bytes: [0x90 | c, k.key, k.hard] }, { t: k.to, o: 2, bytes: [0x80 | c, k.key, 0] }])], end);
  })];
  const head = [...chunk('MThd', { length: 6 }), ...big(1, 2), ...big(all.length, 2), ...big(PER_BEAT, 2)];
  const out = new Uint8Array(head.length + all.reduce((n, b) => n + 8 + b.length, 0)); let at = 0;
  for (const part of [head, ...all.flatMap((b) => [chunk('MTrk', b), b])]) { out.set(part, at); at += part.length; }
  return out;
}
