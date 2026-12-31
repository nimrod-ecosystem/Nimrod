// drum_kits.js — SIXTEEN PADS, EACH A SOUND: the data of a kit, and a kit as an instrument (row 2.876, 2026-12-27).
//
// Mike, 2026-12-27, asked for a sampler to build drum kits with, and for the keys of a keyboard to be "set up to make different sounds,
// like a sampler. Use the number pad."
//
// A kit is plain data: { schema, id, name, pads: [16 pads], updated }. A pad is
//   { name, hit: 'kick' }                      a hit made here (rhythm_tracks.js hitSamples: the drums and the junk)
//   { name, tone: 'ready:marimba', midi: 60 }  one note of a sound (sound_names.js)
//   { name, file: 'x.webm', from }             a recording or a sound file, by NAME: the sound itself stays on this device
// or null for an empty one, and any of them with { tune: half steps, level: 0..1, key: which key of a keyboard plays it,
// note: which note of a MIDI device does }.
//
// AS AN INSTRUMENT it is live_song.js's kit: play(ac, to, { hit, at, level, long }) -> { stop(at) }. `hit` is 'pad1' to 'pad16'. A song
// asks for 'kick', 'snare' and 'hat': those are pads 1, 2 and 3, so somebody's own kit plays a song's drums. `midi` works too: 36 is pad 1
// and on up from there, where pad controllers commonly start.
//
// HARD-CODED, argued:
//   PADS 16: four by four, as on the pad controllers and samplers people know. Twelve would be bigger on a phone, but would not match.
//   TUNE_MAX 12: an octave each way. Further, and a recording is mostly a rumble or a chirp.
//   CLIP_S: board_sounds.js's longest recording. A pad is a hit or a word, not a song, and sixteen long files would fill a Pi's memory.
//   FULL 0.5: how high a recording is brought up to, about level with the kick. A recording made far from the microphone would be lost
//     among the drums. BOOST 20 at most, so an almost silent one does not come back as hiss.

import { hitSamples, TRACK_RATE } from './rhythm_tracks.js';
import { kitOf } from './live_song.js';
import { ceilingInto } from './synth_play.js';
import { cleanSoundRef } from './aac_vocab.js';
import { CLIP_MAX_MS } from './call_mix.js';

export const SCHEMA = 'nimrod-kit/1';
export const KIT_PREFIX = 'kit_';
export const PADS = 16;
export const TUNE_MAX = 12;
export const LEVEL_STEP = 0.2;
export const NAME_MAX = 24;
export const FIRST_MIDI = 36;
export const CLIP_S = CLIP_MAX_MS / 1000;
export const TONE_S = 0.5;                // how long a pad holds its note: a press is a hit, and the sound's own ending follows
const MAX_LIVE = 24;                      // hits sounding at once; the oldest gives way. A fast roll of long sounds would pile up.
const FULL = 0.5; const BOOST = 20;
const SONG = { kick: 0, snare: 1, hat: 2 };

// The number pad's own shape: its bottom row is the bottom row of the pads, where pad 1 is on every such machine. The top row is the
// keys that are left over.
export const PAD_KEYS = Object.freeze(['Numpad1', 'Numpad2', 'Numpad3', 'NumpadEnter', 'Numpad4', 'Numpad5', 'Numpad6', 'NumpadDecimal',
  'Numpad7', 'Numpad8', 'Numpad9', 'Numpad0', 'NumpadDivide', 'NumpadMultiply', 'NumpadSubtract', 'NumpadAdd']);
const SIGNS = { Enter: 'Enter', Decimal: '.', Divide: '/', Multiply: '*', Subtract: '-', Add: '+', Equal: '=', Comma: ',' };
/** What to call a key, from its code. PURE. */
export function sayKey(code) {
  const pad = /^Numpad(\w+)$/.exec(code || '');
  if (pad) return `Num ${SIGNS[pad[1]] || pad[1]}`;
  return String(code || '').replace(/^(Key|Digit)(?=.$)/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
}
/** May this key play a pad? Not the ones that move around a page, press a button, or leave. PURE. */
export const keyAllowed = (code) => /^(Key[A-Z]|Digit\d|Numpad\w{1,9}|Minus|Equal|Bracket(Left|Right)|Semicolon|Quote|Backquote|Backslash|Comma|Period|Slash|Intl\w{1,12})$/.test(String(code));

// The made hits, by the name to choose them by.
export const HITS = Object.freeze({ kick: 'Kick', snare: 'Snare', hat: 'Hat', oil0: 'Oil drum', lid0: 'Trash can lid', lid1: 'High lid', lid2: 'Low lid',
  pipe0: 'Pipe', pipe1: 'High pipe', pipe2: 'Low pipe', pipe3: 'Highest pipe', bottle0: 'Bottle', bottle1: 'High bottle', bottle2: 'Low bottle', bottle3: 'Highest bottle',
  chain0: 'Chain', spring0: 'Spring', steam0: 'Steam', crunch0: 'Crunch' });

const h = (name, hit, tune = 0, level = 0.8) => ({ name, hit, tune, level });
const t = (name, tone, midi, level = 0.8) => ({ name, tone: `ready:${tone}`, midi, level });
const NOTE = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
/** 60 is "C4". PURE. */
export const noteName = (midi) => `${NOTE[midi % 12]}${Math.floor(midi / 12) - 1}`;
// Five notes to the octave, so any two of them sound fine together and a wrong one is hard to find.
const FIVE = Array.from({ length: PADS }, (_, i) => 48 + 12 * Math.floor(i / 5) + [0, 2, 4, 7, 9][i % 5]);
export const READY_KITS = Object.freeze({
  drums: { name: 'Drums', pads: [h('Kick', 'kick'), h('Snare', 'snare'), h('Hat', 'hat', 0, 1), h('Cymbal', 'steam0', 7), h('Low kick', 'kick', -5), h('High snare', 'snare', 5),
    h('Low hat', 'hat', -7, 1), h('Shaker', 'chain0'), h('Low drum', 'oil0', -4), h('Middle drum', 'oil0', 2), h('High drum', 'oil0', 8), h('Click', 'bottle1'),
    t('Low note', 'bass', 36), t('Bass note', 'bass', 43), t('Bell', 'bell', 84), t('Brass', 'brass', 60)] },
  junk: { name: 'Junkyard', pads: ['oil0', 'lid0', 'chain0', 'steam0', 'crunch0', 'lid1', 'lid2', 'spring0', 'pipe2', 'pipe0', 'pipe1', 'pipe3', 'bottle2', 'bottle0', 'bottle1', 'bottle3'].map((k) => h(HITS[k], k)) },
  marimba: { name: 'Marimba notes', pads: FIVE.map((m) => t(noteName(m), 'marimba', m)) },
  empty: { name: 'Empty pads', pads: [] },
});

const newId = () => `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const number = (v, lo, hi, start) => (v == null || v === '' || !Number.isFinite(Number(v)) ? start : Math.min(hi, Math.max(lo, Number(v))));
function cleanPad(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const ref = cleanSoundRef(raw);
  const src = Object.hasOwn(HITS, String(raw.hit)) ? { hit: raw.hit }
    : /^(ready|mine):[\w-]{1,40}$/.test(raw.tone) ? { tone: raw.tone, midi: Math.round(number(raw.midi, 0, 127, 60)) } : ref;
  const key = raw.key === '' || keyAllowed(raw.key) ? { key: raw.key } : {};
  if (Number.isInteger(raw.note) && raw.note >= 0 && raw.note <= 127) key.note = raw.note;
  if (!src) return Object.keys(key).length ? key : null;            // an empty pad may still have a key of its own
  return { name: String(raw.name || '').trim().slice(0, NAME_MAX) || 'Pad', ...src, tune: Math.round(number(raw.tune, -TUNE_MAX, TUNE_MAX, 0)), level: number(raw.level, 0, 1, 0.8), ...key };
}
/** A kit from anywhere, made safe, or null when it is not one. PURE. */
export function normalizeKit(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.pads)) return null;
  return { schema: SCHEMA, id: typeof raw.id === 'string' && /^[\w-]{1,40}$/.test(raw.id) && !Object.hasOwn(READY_KITS, raw.id) ? raw.id : newId(), name: String(raw.name || '').trim().slice(0, 40) || 'A kit',
    pads: Array.from({ length: PADS }, (_, i) => cleanPad(raw.pads[i])), updated: Number(raw.updated) || 0 };
}
export const readyKit = (key) => (Object.hasOwn(READY_KITS, key) ? normalizeKit(READY_KITS[key]) : null);
/** Does this pad make a sound? */
export const isFull = (pad) => !!(pad && (pad.hit || pad.tone || pad.file));
/** The key that plays pad `i` (0 to 15): its own, or its place on the number pad when no other pad has taken that. '' is none. PURE. */
export function keyOf(kit, i) {
  const own = kit.pads[i]?.key;
  return own ?? (kit.pads.some((p) => p?.key === PAD_KEYS[i]) ? '' : PAD_KEYS[i]);
}
/** Which pad a note of a MIDI device plays, or -1: the one it was given to, or its place from FIRST_MIDI up when that pad has no other. PURE. */
export function padOfNote(kit, note) {
  const own = kit.pads.findIndex((p) => p?.note === note);
  const i = own >= 0 ? own : padFor({ midi: note });
  return i >= 0 && (own >= 0 || kit.pads[i]?.note == null) ? i : -1;
}
/** The kit with one pad changed. A key or a note given to it is taken from any other. PURE. */
export function withPad(kit, i, change) {
  const pads = kit.pads.map((p, k) => (k === i || !p ? p : { ...p, key: change?.key && p.key === change.key ? undefined : p.key, note: change?.note != null && p.note === change.note ? undefined : p.note }));
  pads[i] = change === null ? { key: pads[i]?.key, note: pads[i]?.note } : { ...pads[i], ...change };
  return normalizeKit({ ...kit, pads });
}
/** The pad with another sound in it: its key and its level stay. PURE. */
export const refill = (pad, src) => ({ hit: undefined, tone: undefined, midi: undefined, file: undefined, from: undefined, level: pad?.level, key: pad?.key, note: pad?.note, tune: 0, ...src });
/** Which pad a note is for, 0 to 15, or -1. PURE. */
export function padFor({ hit, midi } = {}) {
  if (hit != null) return Object.hasOwn(SONG, hit) ? SONG[hit] : (/^pad([1-9]|1[0-6])$/.exec(hit)?.[1] || 0) - 1;
  return midi >= FIRST_MIDI && midi < FIRST_MIDI + PADS ? midi - FIRST_MIDI : -1;
}

/** Samples with the quiet before the sound taken off, and brought up to FULL. A pad that answers late cannot be played. PURE. */
export function readySamples(y) {
  let top = 0;
  for (const v of y) top = Math.max(top, Math.abs(v));
  if (!(top > 0)) return new Float32Array(0);
  const from = Math.max(0, y.findIndex((v) => Math.abs(v) > top * 0.05) - Math.round(TRACK_RATE * 0.005));   // 5 ms before it starts, so its start is whole
  const by = Math.min(BOOST, FULL / top);
  const out = y.slice(from, from + Math.round(CLIP_S * TRACK_RATE)).map((v) => v * by);
  const end = Math.min(out.length, Math.round(TRACK_RATE * 0.01));
  for (let i = 0; i < end; i += 1) out[out.length - 1 - i] *= i / end;                     // cut off without a click
  return out;
}
/** The recordings pads use: `load(file)` reads one into memory (true when it is here), `get(file)` is its samples or null. `sounds` is board_sounds.js's store. */
export function createClips({ sounds, decode = decodeMono } = {}) {
  const have = new Map();
  return {
    get: (file) => have.get(file) || null,
    async load(file) {
      if (have.has(file)) return true;
      try {
        const blob = await sounds?.blob?.(file);
        const y = blob && readySamples(await decode(await blob.arrayBuffer()));
        if (y?.length) have.set(file, y);
      } catch (err) { console.error('pads: a sound could not be read', err); }
      return have.has(file);
    },
  };
}
async function decodeMono(bytes) {
  const b = await new OfflineAudioContext(1, 1, TRACK_RATE).decodeAudioData(bytes);         // it comes out at TRACK_RATE
  const n = Math.min(b.length, TRACK_RATE * 60);                                            // a minute is plenty to find its start in
  const y = new Float32Array(n);
  for (let c = 0; c < b.numberOfChannels; c += 1) { const d = b.getChannelData(c); for (let i = 0; i < n; i += 1) y[i] += d[i] / b.numberOfChannels; }
  return y;
}

/** A kit to play. `clip(file)` gives a recording's samples, `tone(name)` an instrument for a sound's name. */
export function kitInstrument(start, { clip = null, tone = null } = {}) {
  const kit = normalizeKit(start) || readyKit('drums');
  const made = kitOf((name, rate) => (name.startsWith('file:') ? clip?.(name.slice(5)) : hitSamples(name, rate)) || null);
  const tones = new Map();                  // a sound's name -> its instrument
  const outs = new Map();                   // `to` -> the last curve in front of it
  let live = [];                            // { pad, stop, until }
  let clock = null;                         // the AudioContext it plays in
  function busFor(ac, to) {
    if (!outs.has(to)) outs.set(to, ceilingInto(ac, to));
    return outs.get(to).input;
  }
  return {
    play(ac, to, { hit = null, midi = null, at = 0, long = null, level = 1 } = {}) {
      if (!ac || !to) return null;
      clock = ac;
      const i = padFor({ hit, midi }); const pad = i >= 0 ? kit.pads[i] : Object.hasOwn(HITS, String(hit)) ? { hit, tune: 0, level: 1 } : null;
      if (!isFull(pad) || (pad.file && !clip?.(pad.file))) return null;
      const when = Math.max(Number(at) || 0, ac.currentTime); const loud = level * pad.level; const out = busFor(ac, to);
      live = live.filter((n) => n.until > ac.currentTime);
      if (pad.file) for (const n of live) if (n.pad === i) n.stop(when);     // a recording starts again; it does not pile up on itself
      while (live.length >= MAX_LIVE) live.shift().stop(ac.currentTime);
      let note; let lasts;
      if (pad.tone) {
        if (!tones.has(pad.tone)) tones.set(pad.tone, tone?.(pad.tone) || null);
        lasts = long ?? TONE_S;
        note = tones.get(pad.tone)?.play(ac, out, { midi: pad.midi + pad.tune, at: when, long: lasts, level: loud });
      } else {
        note = made.play(ac, out, { hit: pad.file ? `file:${pad.file}` : pad.hit, at: when, long, level: loud, tune: pad.tune });
        lasts = (pad.file ? clip(pad.file).length / TRACK_RATE : 1) / 2 ** (pad.tune / 12);   // no made hit lasts longer than a second
      }
      if (!note) return null;
      const one = { pad: i, until: when + lasts, stop: (s) => note.stop(s) };
      live.push(one);
      return { stop(s = ac.currentTime) { one.until = Math.min(one.until, s); note.stop(s); } };
    },
    sounding() { let n = 0; for (const x of tones.values()) n += x?.sounding?.() || 0; return n + live.filter((l) => l.until > (clock?.currentTime || 0)).length; },
    quiet() { for (const l of live) l.stop(); live = []; for (const x of tones.values()) x?.quiet?.(); for (const o of outs.values()) o.drop(); outs.clear(); },
  };
}
