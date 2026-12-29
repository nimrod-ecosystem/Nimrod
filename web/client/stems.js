// stems.js - A SONG AS ITS PARTS, AND PARTS THAT COME AND GO (row 2.876). Mike, 2026-12-28: *"I want it to be more like stems, where it's
// like, okay, this character is walking by, so all of a sudden the trumpet comes in"*, *"to be able to like mess with the stems in real time
// and do like filters"*.
//
//   const music = createStems({ audio: ctx.audio, audioId: 'my-game', song: 'copper-canyon' });
//   music.play();
//   music.part('trumpet', { level: nearness(distance, 300) });      as often as you like: somebody walks by
//   music.part('drums', { level: 0 }); music.part('chords', { tone: -0.8 });       out; and from behind a door
//
// THE SONGS ARE rhythm_tracks.js's, cut into the parts they were written in: tune, chords, bass, drums. An EXTRA is a part no song has. It is
// written here for each song, out of that song's own chords, so it goes with it whichever song is on. A game may add its own (`bring`).
//
// EVERY PART GOES ROUND ALL THE TIME, in step, and one turned all the way down is not made (band.js `loop`). So a part comes in at the place
// the song has reached, at any moment, and six that are out cost nothing.
//
// A STEM IS A PHRASE like any other (phrases.js, music_schema.js): `stemsOf` gives them, `STEM_LIST` lists them all with no notes made, and `stemBy`
// finds one by its id, "copper-canyon:bass". No game owns one.
//
// WHY NOT live_song.js: it plays a song once from its start for the rhythm game, which knows every note of it and presses some. This goes
// round and round under a game that knows nothing about notes. The songs, the sounds, and the way to the speaker are the same ones.

import { createBand } from './band.js';
import { normalizePhrase } from './phrases.js';
import { TRACKS, STEPS, partsOf } from './rhythm_tracks.js';

export const SONG_PARTS = Object.freeze(['tune', 'chords', 'bass', 'drums']);
const PART_WORDS = { tune: 'Tune', chords: 'Chords', bass: 'Bass', drums: 'Drums' };
const PART_ROLES = { tune: 'keys', chords: 'chords', bass: 'bass', drums: 'beat' };
const LEVEL = 0.8;                       // of a part turned all the way up: band.js rounds off what several add up to past full
export const FADE_MS = 800;              // a part comes in over most of a second, so nothing jumps out at anybody. A game may ask for less
const FEEL_TAGS = { 'lantern-street': ['calm', 'warm'], 'paper-rockets': ['bright', 'happy'], 'night-train': ['driving'], 'cloud-harbor': ['calm', 'soft'], 'pocket-robots': ['playful'], 'copper-canyon': ['grand'], 'scrapyard-parade': ['playful', 'strange'] };

/** The parts no song has. `line`: how it is written (LINES). `up`: half steps. Any instrument sound_names.js knows. */
export const EXTRAS = Object.freeze([
  { id: 'trumpet', name: 'Trumpet', line: 'fanfare', sound: 'ready:brass' },
  { id: 'flute', name: 'Flute', line: 'double', up: 12, sound: 'ready:flute' },
  { id: 'strings', name: 'Strings', line: 'long', sound: 'ready:strings' },
  { id: 'choir', name: 'Ghost choir', line: 'long', up: 12, sound: 'ready:choir' },
  { id: 'sparkle', name: 'Music box', line: 'ripple', sound: 'ready:musicbox' },
].map(Object.freeze));

const BEAT = 2;                          // steps in a beat
const BAR = STEPS / BEAT;                // beats in a bar
const laid = new Map();
// A song on beats, once: the bar of drums that counts it in is left off, since it goes round.
function lay(id) {
  if (!laid.has(id)) {
    const s = partsOf(id); const bars = s.bars - 1; const beats = bars * BAR; const notes = Object.fromEntries(SONG_PARTS.map((p) => [p, []])); const sound = {}; const chords = [];
    for (const e of s.events) {
      const at = e.step / BEAT - BAR; if (at < -1e-9 || at >= beats) continue;
      notes[e.part].push(e.hit ? { at: Math.max(0, at), hit: e.hit, level: e.loud, ...(e.steps ? { long: e.steps / BEAT } : {}) } : { at: Math.max(0, at), long: e.steps / BEAT, midi: e.midi, level: e.loud });
      if (e.voice) sound[e.part] = e.voice;
      if (e.part === 'chords') (chords[Math.floor(at / BAR + 1e-9)] ||= []).push(e.midi);
    }
    laid.set(id, { bpm: s.bpm, bars, beats, notes, sound, chords });
  }
  return laid.get(id);
}
const n = (at, long, midi, level = 0.8) => ({ at, long, midi, level });
/** How an extra is written: (the song) -> notes. */
export const LINES = Object.freeze({
  /** A call on one bar and a held answer on the next. */
  fanfare: ({ chords, bars }) => Array.from({ length: bars }, (_, b) => { const c = chords[b]; const at = b * BAR;
    return !c ? [] : b % 2 ? [n(at, 3, c[0] + 12)] : [n(at, 1, c[0] + 12), n(at + 1.5, 0.45, c[1] + 12), n(at + 2, 1.8, c[2] + 12)]; }).flat(),
  /** One long note a bar, moving as little as it can. */
  long: ({ chords, bars }) => { let was = 64; return Array.from({ length: bars }, (_, b) => { const c = chords[b]; if (!c) return [];
    was = c.flatMap((m) => [m, m + 12]).reduce((best, m) => (Math.abs(m - was) < Math.abs(best - was) ? m : best)); return [n(b * BAR, BAR * 0.97, was, 0.7)]; }).flat(); },
  /** Up and down the chord, high and quick. */
  ripple: ({ chords, bars }) => Array.from({ length: bars }, (_, b) => { const c = chords[b]; return !c ? [] : [0, 1, 2, 1, 0, 2, 1, 2].map((k, i) => n(b * BAR + i / 2, 0.45, c[k] + 24, i % 4 ? 0.4 : 0.6)); }).flat(),
  /** The tune itself, on something else. */
  double: ({ notes }) => notes.tune,
});

const about = (t, part, role) => ({ role, meter: '4/4', tempo: [Math.round(t.bpm * 0.7), Math.round(t.bpm * 1.3)], tags: FEEL_TAGS[t.id] || [], related: [`song:${t.id}`], ai_written: true });
const trackOf = (id) => TRACKS.find((t) => t.id === id) || TRACKS[0];
/** Every song's stems, for a list or a search: what music_schema.js asks for, and no notes. */
export const STEM_LIST = Object.freeze(TRACKS.flatMap((t) => SONG_PARTS.map((p) => Object.freeze({ kind: 'phrase', id: `${t.id}:${p}`, name: `${t.title}: ${PART_WORDS[p].toLowerCase()}`, ...about(t, p, PART_ROLES[p]) }))));

/** One extra, for one song: a phrase as long as the song, or null where its line has nothing to play. */
export function extraFor(songId, extra) {
  const t = trackOf(songId), s = lay(t.id); const write = LINES[extra?.line]; if (!write) return null;
  return normalizePhrase({ ...about(t, extra.id, 'call'), id: `${t.id}:${extra.id}`, name: `${t.title}: ${extra.name || extra.id}`, beats: s.beats, notes: write(s).map((x) => ({ ...x, midi: x.midi + (extra.up || 0) })), sound: extra.sound }, { whole: true });
}
const made = new Map();
/** A song's own four parts, each a phrase as long as the song: { tune, chords, bass, drums }. */
export function stemsOf(songId) {
  const t = trackOf(songId);
  if (!made.has(t.id)) {
    const s = lay(t.id);
    made.set(t.id, Object.freeze(Object.fromEntries(SONG_PARTS.map((p) => [p, normalizePhrase({ ...about(t, p, PART_ROLES[p]), id: `${t.id}:${p}`, name: `${t.title}: ${PART_WORDS[p].toLowerCase()}`, beats: s.beats, notes: s.notes[p], sound: s.sound[p] }, { whole: true })]))));
  }
  return made.get(t.id);
}
/** A stem by its id, "copper-canyon:bass" or "copper-canyon:trumpet". Null when there is none. */
export function stemBy(id) {
  const [song, part] = String(id).split(':'); if (!TRACKS.some((t) => t.id === song)) return null;
  return SONG_PARTS.includes(part) ? stemsOf(song)[part] : extraFor(song, EXTRAS.find((e) => e.id === part));
}
/** How loud somebody that far away is: 1 here, 0 at `reach`, and most of the change in the nearer half, as with a real sound. PURE. */
export const nearness = (distance, reach) => { const x = 1 - Math.max(0, Math.min(1, Math.abs(Number(distance)) / reach)); return Number.isFinite(x) ? x * x : 0; };

/** The calls are at the top of this file. The rest of what it is given goes to createBand (makeContext, every, instrumentFor ...). */
export function createStems({ song = TRACKS[0].id, levels = {}, extras = EXTRAS, ...rest } = {}) {
  const band = createBand({ volume: 1, ...rest });
  const parts = new Map();               // id -> { name, extra, level, tone, sound, loop }
  let track = trackOf(song); let pace = 1; let dead = false;
  const add = (id, name, extra, level) => parts.set(id, { name, extra, level: Math.max(0, Math.min(1, Number(levels[id] ?? level) || 0)), tone: 0, sound: null, loop: null });
  for (const p of SONG_PARTS) add(p, PART_WORDS[p], null, 1);
  for (const e of extras) add(e.id, e.name || e.id, e, 0);
  const phraseFor = (id, p) => (p.extra ? (p.extra.phrase ? normalizePhrase(p.extra.phrase) : extraFor(track.id, p.extra)) : stemsOf(track.id)[id]);
  function set(id, p) { p.loop = band.loop({ phrase: phraseFor(id, p), sound: p.sound, level: p.level * LEVEL, step: true, tone: p.tone, anyway: true, name: id }); }
  function lace() { band.tempo(track.bpm * pace); for (const [id, p] of parts) set(id, p); }
  const on = () => { const s = band.state(); return s.playing || s.waiting; };
  const api = {
    /** From the start of the song. False: there is no sound to be had here. */
    play() { if (dead) return false; if (on()) return true; lace(); if (band.play()) return true; band.stop(); return false; },
    stop() { band.stop(); },
    /** Another song, from its start, with the same parts in and out. */
    song(id) { const t = trackOf(id); if (t === track) return; const was = on(); band.stop(); track = t; if (was) api.play(); else band.tempo(track.bpm * pace); },
    /** Change a part, any of: `level` 0 to 1 and `tone` -1 muffled to 1 thin, over `ms`; `sound`, an instrument's name, or null for its own. */
    part(id, { level, tone, sound, ms = FADE_MS } = {}) {
      const p = parts.get(id); if (!p) return false;
      const good = (v, lo) => v !== undefined && v !== null && Number.isFinite(Number(v)) && Math.max(lo, Math.min(1, Number(v)));
      const l = good(level, 0), t = good(tone, -1);
      if (l !== false && l !== p.level) { p.level = l; p.loop?.level(l * LEVEL, ms); }
      if (t !== false && t !== p.tone) { p.tone = t; p.loop?.tone(t, Math.min(ms, 200)); }        // a hand is on that one
      if (sound !== undefined && sound !== p.sound) { p.sound = sound || null; p.loop?.sound(p.sound); }
      return true;
    },
    /** One more part, out until it is told: { id, name, sound, line } or { id, name, sound, phrase }. One with an id that is there takes its place. */
    bring(extra) {
      if (dead || !extra?.id || SONG_PARTS.includes(extra.id) || !(LINES[extra.line] || normalizePhrase(extra.phrase))) return false;
      parts.get(extra.id)?.loop?.stop('now'); add(extra.id, extra.name || extra.id, extra, 0);
      if (on()) set(extra.id, parts.get(extra.id));
      return true;
    },
    /** Half to twice as fast as it was written. */
    pace(x) { pace = Math.max(0.5, Math.min(2, Number(x) || 1)); band.tempo(track.bpm * pace); },
    open: (x, ms) => band.open(x, ms),
    volume: (v) => band.volume(v), setSink: (id) => band.setSink(id), on: (what, fn) => band.on(what, fn),
    loud: () => band.loud(), beat: () => band.beat(),
    state: () => { const s = band.state(); return { playing: s.playing, waiting: s.waiting, song: track.id, tempo: s.tempo, late: s.late, parts: [...parts].map(([id, p]) => ({ id, name: p.name, extra: !!p.extra, level: p.level, tone: p.tone, sound: p.sound })) }; },
    destroy() { if (dead) return; dead = true; band.destroy(); parts.clear(); },
  };
  return api;
}
