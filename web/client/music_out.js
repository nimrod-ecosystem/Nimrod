// music_out.js - EVERYTHING A PIECE OF MUSIC IS DOING, AS VALUES ANYTHING CAN BE WIRED TO (row 2.876). Mike, 2026-12-28: *"any variable should be
// exposed. So that the loudness of your music can control the brightness of your light, or vice versa"*.
//
// One for each panel that plays with band.js: the Background band, Clips, Song parts, and the Bedtime song. It gives them the same OUT ports, so a
// wire made to one can be moved to another:
//   notes   each note as it sounds, down and up      loud    how loud it is, 0 to 1      open   how open its filter is, 0 to 1
//   beat    a signal on every beat                   bar     ...and on every bar
// The other way about ("vice versa") is there already: every level and filter of those panels is a setting or a wire's end.
//
// *** REAL LIGHTS. *** It says what light would suit the music on the bus topic every light source uses (light_cues.js), as the source
// "music": the color of the last note, as bright as the music is loud. A REAL LIGHT FOLLOWS NOTHING UNTIL A PERSON PICKS WHAT IT FOLLOWS in the
// screen's settings, and light_cues.js alone decides how often one may change (once a second, or slower under the screen's flash limit). So
// nothing here can make a light flicker, however fast the tune.
//
// NUMBERS, ARGUED: LOOK_MS 100: ten looks a second. FOR more: a light would follow a drum. AGAINST, and it decides it: that is a flashing light.
//   It rises at once and falls over about half a second (FALL), as a meter does, so it can be followed by eye. STEP 0.02: a smaller change is not told.

import { LIGHT_CUE_TOPIC } from './light_cues.js';

export const LOOK_MS = 100;
const FALL = 0.18; const STEP = 0.02; const CUE_STEP = 8; const BAR = 4;
export const MUSIC_PORTS = Object.freeze([
  { id: 'notes_out', direction: 'out', class: 'event', type: 'note', label: 'Its notes' },
  { id: 'loud', direction: 'out', class: 'continuous', type: 'number', range: [0, 1], label: 'How loud it is' },
  { id: 'open', direction: 'out', class: 'continuous', type: 'number', range: [0, 1], label: 'How open its filter is' },
  { id: 'beat_out', direction: 'out', class: 'event', type: 'signal', label: 'Every beat' },
  { id: 'bar_out', direction: 'out', class: 'event', type: 'signal', label: 'Every bar' },
]);
// The twelve notes round the color wheel, each a light that would not be unpleasant in a room: strong enough to tell apart, and none pure blue,
// which keeps people awake.
export const NOTE_COLORS = Object.freeze(['#ff8a5c', '#ff9d4d', '#ffb347', '#ffcb52', '#f2dd6b', '#c8e07a', '#8fdc92', '#7fdcc0', '#8fd0e8', '#b4b8f2', '#d6a5ec', '#f79ac2']);
export const colorOf = (midi) => NOTE_COLORS[((Math.round(midi) % 12) + 12) % 12];

// Everything on this page that is asking a light for something now -> what it last asked. With two playing, one that stops must not let go of a light
// the other still wants.
const asking = new Map();
/**
 * `music`: on(what, fn), loud(), beat(), state().playing (band.js, or stems.js). `emit(port, value, options)`: a panel's ports. `open()`: its filter, 0 to 1.
 * `most`: how bright it may ask a light to be, 0 to 1. `send`: midi_out.js's, or null. `follow`: which part's notes color the light; the rest do not. null: any.
 */
export function createMusicOut({ music, emit = () => {}, bus = null, open = () => 1, most = () => 1, send = null, follow = null, source = 'music',
  every = (fn, ms) => { const t = setInterval(fn, ms); return () => clearInterval(t); }, later = (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); } }) {
  const waiting = new Set();             // { id, go, drop }: what is told when it sounds
  const down = new Map();                // note -> how many hold it
  let loud = 0; let toldLoud = null; let toldOpen = null; let beat = -1; let color = null; let cue = null; let stop = null; let dead = false; const me = {};
  const soon = (id, wait, fn) => { const x = { id }; x.drop = later(() => { waiting.delete(x); fn(); }, Math.max(0, wait * 1000)); waiting.add(x); return x; };
  const up = (note) => { const n = down.get(note); if (!n) return; if (n > 1) down.set(note, n - 1); else { down.delete(note); emit('notes_out', { note, level: 0 }, { edge: 'release' }); } };
  function onNote(e) {
    send?.note(e);
    if (e.cut) {
      // What had not sounded yet will not; what is down comes up then.
      for (const x of [...waiting]) if (e.id === null || x.id === e.id) { if (x.up == null) { if (!e.wait) { x.drop(); waiting.delete(x); } } else { x.drop(); waiting.delete(x); const note = x.up; if (e.wait) soon(e.id, e.wait, () => up(note)).up = note; else up(note); } }
      return;
    }
    if (e.midi == null || e.midi < 0 || e.midi > 127) return;          // drums have no note a light or a bell could follow; `beat` and `loud` have them
    soon(e.id, e.wait, () => {
      const note = Math.round(e.midi); down.set(note, (down.get(note) || 0) + 1);
      emit('notes_out', { note, level: Math.max(0, Math.min(1, e.level)) }, { edge: 'press' });
      if (!follow || follow === e.id) color = colorOf(note);
      soon(e.id, Math.max(0.03, e.long ?? 0.1), () => up(note)).up = note;
    });
  }
  function tellLight(next) {
    if (!bus) return;
    const same = next === null ? cue === null : cue && next.color === cue.color && Math.abs(next.brightness - cue.brightness) < CUE_STEP;
    if (same) return; cue = next;
    asking.delete(me); if (next) asking.set(me, next);
    const say = next || [...asking.values()].at(-1) || {};
    try { bus.publish(LIGHT_CUE_TOPIC, { source, ...say }); } catch (err) { console.error('music out: lights', err); }
  }
  function look() {
    if (dead) return;
    const now = music.loud(); if (now !== null) loud = now > loud ? now : loud + (now - loud) * FALL;
    if (toldLoud === null || Math.abs(loud - toldLoud) >= STEP) { toldLoud = loud; emit('loud', loud); }
    const o = Math.max(0, Math.min(1, open())); if (o !== toldOpen) { toldOpen = o; emit('open', o); }
    const b = Math.floor(music.beat() + 1e-6); if (b !== beat) { beat = b; emit('beat_out', true); if (b % BAR === 0) emit('bar_out', true); }
    if (color) tellLight({ color, brightness: Math.round((20 + 80 * loud) * Math.max(0.1, Math.min(1, most()))) });
  }
  function onState() {
    const on = music.state().playing;
    if (on && !stop) { beat = -1; look(); stop = every(look, LOOK_MS); }
    if (!on && stop) { stop(); stop = null; for (const x of waiting) x.drop(); waiting.clear(); for (const n of [...down.keys()]) { down.set(n, 1); up(n); } loud = 0; toldLoud = 0; emit('loud', 0); color = null; tellLight(null); }
  }
  const offs = [music.on('note', onNote), music.on('state', onState)]; onState();
  return { destroy() { if (dead) return; for (const off of offs) off(); if (stop) { stop(); stop = null; } for (const x of waiting) x.drop(); waiting.clear(); for (const n of [...down.keys()]) { down.set(n, 1); up(n); } emit('loud', 0); tellLight(null); send?.quiet(); dead = true; } };
}
