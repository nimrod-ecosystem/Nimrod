// midi_out.js - WHAT IS PLAYING HERE, SENT TO REAL INSTRUMENTS AND TO MUSIC PROGRAMS (row 2.876). Mike, 2026-12-28: *"the tune should be ultimately, I
// think, sending MIDI signals"*.
//
// MIDI is the wire keyboards, drum machines, mixers, and programs such as Ableton have shared since 1983, so nothing at the other end needs to know
// about Nimrod. This is plain notes and plain controls:
//   each part of the music on a channel of its own (`channels`), so the other end can give each its own sound; drums on channel 10, by the
//   General MIDI standard's own numbers (GM_HITS), where every drum machine looks for them;
//   a part's loudness as control 7 and its filter as control 74, the standard's "volume" and "brightness".
//
// *** NOTHING IS SENT UNTIL SOMEBODY TURNS IT ON, *** to one device they pick, and it is the permission midi_in.js asks for: notes only.
//
// *** A NOTE THAT STARTED ALWAYS ENDS. *** Each is sent with its end. When the music is cut short, the end is sent again, sooner, and when everything
// stops, "all notes off" goes to every channel used: once now, and once after the last note that was already on its way.
//
// A LOOP: a device that echoes what it is sent, into a panel that plays from MIDI, would play itself for ever. `echo(note)` says whether a note
// that has just come in is one that has just gone out.

import { midiIn } from './midi_in.js';
import { esc } from './esc.js';

const DRUMS = 9;                         // channel 10, counted from 0
/** Our hits, as the General MIDI drum map numbers them, or the nearest thing it has. */
export const GM_HITS = Object.freeze({ kick: 36, snare: 38, hat: 42, oil: 41, lid: 49, pipe: 56, bottle: 76, chain: 54, spring: 78, steam: 46, crunch: 58 });
export const hitNote = (hit) => GM_HITS[String(hit).replace(/\d+$/, '')] ?? 37;
const TAIL_MS = 1700;                    // longer than band.js hands notes over ahead, even on a hidden page
const ECHO_MS = 80;                      // a cable there and back, and a browser that was busy

/** The bytes for one note: [on, off]. PURE. */
export function noteBytes({ hit, midi, level = 1 }, channel) {
  const c = hit ? DRUMS : channel & 15; const note = hit ? hitNote(hit) : Math.round(midi);
  if (!(note >= 0 && note <= 127)) return null;
  return [[0x90 | c, note, Math.max(1, Math.min(127, Math.round(level * 127)))], [0x80 | c, note, 0]];
}
/** A channel for each part, in order, stepping over the drums'. PURE. */
export const channelsFor = (ids) => Object.fromEntries(ids.map((id, i) => [id, (i >= DRUMS ? i + 1 : i) % 16]));

/** One panel's "Send the notes out": the row, whether it is on here (kept with the panel), and the sending. */
export function createMidiSend({ state = null, tell = () => {}, draw = () => {}, channels = {}, midi = midiIn(), now = () => performance.now() }) {
  let to = null; let dead = false; let stop = null;
  const live = new Map();                // 'channel/note' -> { id, off, end }
  const sent = new Map();                // note -> when it goes out
  const used = new Set();
  const send = (bytes, wait = 0) => !!to && midi.send(to, bytes, wait);
  const name = () => midi.outs().find((o) => o.id === to)?.name || '';
  const keep = () => { try { state?.set?.({ midiOut: to }); } catch { /* this place only */ } };
  function quiet() {
    if (!to) return;
    for (const c of used) for (const wait of [0, TAIL_MS]) send([0xb0 | c, 123, 0], wait);
    live.clear(); used.clear();
  }
  function set(id) { if (id === to) return; quiet(); to = id; stop?.(); stop = to ? midi.listen({ changed: () => { if (!dead) draw(); } }) : null; }
  return {
    /** The row for the panel's page. `btn(act, label, attributes)` makes its kind of button. */
    html(btn) {
      const outs = to ? midi.outs() : [];
      return `${btn('midiout', to ? 'Stop sending notes' : 'Send the notes to MIDI', ` aria-pressed="${!!to}"`)}`
        + (to ? `<span>${esc(name() ? `Sending to ${name()}.` : 'What it was sending to is not plugged in.')}</span>${outs.filter((o) => o.id !== to).map((o) => btn(`midiout:${esc(o.id)}`, esc(`Send to ${o.name}`))).join('')}` : '');
    },
    async start() { const id = state?.get?.()?.midiOut; if (typeof id !== 'string' || !id) return; if (await midi.resume() === 'on' && !dead) { set(id); draw(); } },
    async press(id = null) {
      if (to && !id) { set(null); keep(); draw(); tell('Sending is off.'); return; }
      const got = to ? 'on' : await midi.turnOn(); if (dead) return;
      const outs = got === 'on' ? midi.outs() : []; const next = outs.find((o) => o.id === id) || outs[0];
      if (next) { set(next.id); keep(); }
      draw(); tell(next ? `Sending the notes to ${next.name}.` : got === 'none' ? 'This browser cannot use MIDI. Chrome and Edge can.' : got === 'refused' ? 'The browser did not allow MIDI. Its settings for this page can change that.' : 'There is nothing plugged in to send to.');
    },
    /** One of band.js's notes, or its `cut`. */
    note(e) {
      if (!to) return;
      const at = now() + e.wait * 1000;
      if (e.cut) {
        if (e.id === null) { quiet(); return; }
        for (const [k, n] of live) if (n.id === e.id && n.off > at) { send(n.end, e.wait * 1000); live.delete(k); }
        return;
      }
      const bytes = noteBytes(e, channels[e.id] ?? 0); if (!bytes) return;
      const [on, off] = bytes; const long = Math.max(0.03, e.long ?? 0.1) * 1000;
      if (!send(on, e.wait * 1000)) return;
      send(off, e.wait * 1000 + long);
      for (const [k, n] of live) if (n.off < now()) live.delete(k);
      live.set(`${on[0] & 15}/${on[1]}`, { id: e.id, off: at + long, end: off }); used.add(on[0] & 15);
      sent.set(on[1], at);
    },
    /** A part's `level` or `tone` was turned, 0 to 1. */
    turn(id, what, value) { if (to && id in channels) { used.add(channels[id]); send([0xb0 | channels[id], what === 'level' ? 7 : 74, Math.max(0, Math.min(127, Math.round(value * 127)))]); } },
    echo: (note) => !!to && Math.abs(now() - (sent.get(note) ?? -1e9)) < ECHO_MS,
    quiet, on: () => !!to,
    destroy() { quiet(); dead = true; stop?.(); stop = null; to = null; },
  };
}
