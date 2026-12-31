// songs.js - A SONG MADE OF CLIPS: WHICH ONE PLAYS FROM WHICH BAR TO WHICH (row 2.878, beta). The song as data, and nothing else: no sound, no clock, and no page.
//
// Mike, 2026-12-29, on the Module Maker's line of time: "automating things over time". The sound modules' plan (row 2.876) has an arranger last, made of the pieces before it.
//
// CHECKED FIRST (register.py --find song, arranger, clip; then the repo). Everything that sounds is here already, and is used as it is: a clip is a phrase (phrases.js), somebody's own are
// in clips.js, one editor changes their notes (note_editor.js), and band.js plays them. The Clips panel starts and stops them by hand, stems.js takes one of Nimrod's songs apart,
// and live_song.js plays one it is given. None of them could say "the bass comes in at bar 5". That is what this says.
//
//   song  { format, id, name, bpm, key: 0 (C) to 11 (B), meter, again: true to go round, last, clips: { c1: phrase }, rows, tracks }
//   row   { id: 'r2', name, sound?: the instrument in place of each clip's own, level: 0 to 1, quiet?: true, spots }
//   spot  { clip: 'c1', at, long, from? }     at a beat, for so many beats. A clip shorter than that goes round
//   tracks: numbers that change over the song (time_keys.js): a row's `level` and `tone`, and the whole song's `speed` and `open` (its filter)
//
//   *** EVERYTHING IS IN BEATS, *** so a song can be played faster with nothing in it changed. A sixteenth note is the smallest step, as in the note editor.
//
//   *** A SONG HAS ITS OWN COPY OF EACH CLIP. *** FOR only naming them: change a clip, and every song has the change. AGAINST, and it won: a song sent to somebody else would be missing
//   its clips, and one finished last month would change by itself. The copy keeps the clip's id, so `newerClips` can say that one was changed since, and `renewClip` takes the change.
//
//   *** NOTHING IN A ROW LIES OVER ANYTHING ELSE. *** A put or a move that would is not made, and gives null. FOR covering what is there, as music programs do: quick with a mouse. AGAINST, and
//   it won: one press too many would take away work without a word. `freeAt` and `nextFree` say where there is room.
//
//   *** A CLIP WITH CHORDS JOINS WHERE THE OTHERS ARE. *** Put at bar 3, a four-bar clip begins with its own bar 3, as band.js loops do, so the chords agree whatever is put where. `from` says
//   another place to begin, in beats, and 0 is its own beginning.
//
//   *** THE SPEED CHANGES IN SMALL STEPS, *** one for each sixteenth note. What plays it, a MIDI file, and the time shown on a page then agree on when every beat is: `speedsOf` is the list, and
//   midi_file.js msOf makes it into time.
//
// Every change is a new song, and the one it was made from is as it was. Pure, all of it.
import { normalizePhrase, COMMON } from './phrases.js';
import { METERS, moveTo } from './music_schema.js';
import { SONG_TEMPO as TEMPO } from './band.js';
import { TICK, snap, cleanTracks, trackIn, valueAt, putIn, dropFrom, easeIn } from './time_keys.js';

export const FORMAT = 'nimrod.song.v1';
/** What a page has to know to open one, by name, when something is added later: maker_project.js's way, from the start. */
const NEEDS = Object.freeze([]);
export const ROWS_MOST = 16;          // MIDI has sixteen channels, so each row can go out on its own, and a MIDI file has as many
// Not how long a song may be, which is nobody's business, but where a number stops being one: a thousand bars of four is 25 minutes at the fastest speed the other music here has. A page that draws or counts
// along a song would stand still over one with a mistake in it that ends at beat 999,999,999.
export const LONG_MOST = 4000;
export const LEVEL = 0.8;             // as a song's parts have it (stems.js): several at once add up to past full, and are rounded off
export const SONG = 'song';           // the whole song, among the ends of the tracks
/** What can change over a song, and between what: a row's, and the song's own. */
export const ROW_NUMBERS = Object.freeze({ level: Object.freeze([0, 1]), tone: Object.freeze([-1, 1]) });
export const SONG_NUMBERS = Object.freeze({ speed: Object.freeze([TEMPO.min, TEMPO.max]), open: Object.freeze([0, 1]) });

const CLIP_ID = /^c\d{1,6}$/, ROW_ID = /^r\d{1,6}$/, ID = /^[\w-]{1,60}$/;
const J = JSON.stringify;
const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const words = (v, most) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, most).trim() : '');
const barOf = (song) => METERS[song.meter];
const rowOf = (song, id) => song.rows.find((r) => r.id === id) || null;
const endOf = (s) => s.at + s.long;
const byPlace = (a, b) => a.at - b.at;
/** A row, always written in the same order, so that two that are the same are the same text. */
const rowWith = ({ id, name, sound, level, quiet, spots }) => ({ id, name, ...(sound ? { sound } : {}), level, ...(quiet ? { quiet: true } : {}), spots });

/** Whether this page knows everything in a song that says this. */
export const known = (raw) => raw?.format === FORMAT && (raw.needs === undefined || (Array.isArray(raw.needs) && raw.needs.every((n) => NEEDS.includes(n))));
export const newId = (now = Date.now()) => `s${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const newSong = (id = newId(), name = 'My first song') => ({ format: FORMAT, id, name, bpm: TEMPO.usual, key: 0, meter: '4/4', again: false, last: 0, clips: {}, rows: [], tracks: [] });

/** A clip as a song holds one: a phrase of any length up to the song's, since a part of somebody's MIDI file may be one long one. Null when it is not one. */
export function cleanClip(raw) { const p = normalizePhrase(raw, { whole: true }); return p && p.beats <= LONG_MOST ? p : null; }
const rangeOf = (song, to) => (to.instance === SONG ? SONG_NUMBERS : rowOf(song, to.instance) ? ROW_NUMBERS : {})[to.port] || null;
/** With only the clips that are placed somewhere. Undo has the whole song from before. */
function held(song) {
  const used = new Set(song.rows.flatMap((r) => r.spots.map((s) => s.clip)));
  return Object.keys(song.clips).every((c) => used.has(c)) ? song : { ...song, clips: Object.fromEntries(Object.entries(song.clips).filter(([c]) => used.has(c))) };
}
function cleanSpots(raw, clips) {
  const out = [];
  for (const s of (Array.isArray(raw) ? raw : []).filter((x) => x && Object.hasOwn(clips, x.clip) && Number.isFinite(x.at) && Number.isFinite(x.long)).sort(byPlace)) {
    const at = snap(s.at, LONG_MOST), long = snap(s.long, LONG_MOST - at), b = clips[s.clip].beats;
    if (long < TICK || (out.length && at < endOf(out.at(-1)))) continue;
    out.push({ clip: s.clip, at, long, ...(Number.isFinite(s.from) ? { from: ((s.from % b) + b) % b } : {}) });
  }
  return out;
}
/** A song as kept, or from anywhere, made safe. Null when it is not one, or a newer page made it. */
export function readSong(raw) {
  if (!raw || typeof raw !== 'object' || !known(raw) || !ID.test(raw.id || '')) return null;
  const clips = {}, rows = [];
  for (const [id, c] of Object.entries(raw.clips && typeof raw.clips === 'object' ? raw.clips : {})) { const p = CLIP_ID.test(id) ? cleanClip(c) : null; if (p) clips[id] = p; }
  for (const r of Array.isArray(raw.rows) ? raw.rows : []) {
    if (rows.length >= ROWS_MOST) break;
    if (!r || !ROW_ID.test(r.id || '') || rows.some((x) => x.id === r.id)) continue;
    rows.push(rowWith({ id: r.id, name: words(r.name, 40) || 'A row', sound: words(r.sound, 80), level: num(r.level, 0, 1, LEVEL), quiet: r.quiet === true, spots: cleanSpots(r.spots, clips) }));
  }
  const last = Math.max(0, Math.floor(num(raw.last, 0, 999999, 0)), ...[...Object.keys(clips), ...rows.map((r) => r.id)].map((x) => Number(x.slice(1))));
  const song = { format: FORMAT, id: raw.id, name: words(raw.name, 60) || 'A song', bpm: num(raw.bpm, TEMPO.min, TEMPO.max, TEMPO.usual), key: Math.round(num(raw.key, 0, 11, 0)),
    meter: Object.hasOwn(METERS, String(raw.meter)) ? raw.meter : '4/4', again: raw.again === true, last, clips, rows, tracks: [] };
  song.tracks = cleanTracks(raw.tracks, LONG_MOST).map((t) => { const r = rangeOf(song, t.to); return r && { ...t, keys: t.keys.map(([at, v, ...how]) => [at, num(v, r[0], r[1], r[0]), ...how]) }; }).filter(Boolean);
  return held(song);
}
/** A song out of a file, which may have come from anybody: { song } with an id of its own, or { song: null, why }. */
export function fromFile(raw, id = newId()) {
  if (typeof raw?.format === 'string' && /^nimrod\.song\./.test(raw.format) && !known(raw)) return { song: null, why: 'This was made by a newer version of Songs. Reload the page and try again.' };
  const song = readSong(raw && typeof raw === 'object' ? { ...raw, id } : null);
  return song ? { song } : { song: null, why: 'There is no song in that file that can be read.' };
}

// ---- what is in it ----
/** How long it is, in beats: to the end of the bar its last clip ends in. FOR a length somebody sets: a song could end in silence. AGAINST: one more thing to look after, and to forget. */
export function longOf(song) { const bar = barOf(song), end = Math.max(0, ...song.rows.map((r) => (r.spots.length ? endOf(r.spots.at(-1)) : 0))); return Math.ceil(end / bar) * bar; }
export const spotAt = (song, row, beat) => rowOf(song, row)?.spots.find((s) => s.at <= beat && beat < endOf(s)) || null;
/** The place in its clip a spot begins at, in beats. */
export function startsFrom(song, spot) { const p = song.clips[spot.clip]; return spot.from ?? (p.chords ? spot.at % p.beats : 0); }
/** How many beats are free from there: 0 when something is there already. */
export function freeAt(song, row, at) {
  const r = rowOf(song, row), a = snap(at, LONG_MOST); if (!r || spotAt(song, row, a)) return 0;
  return (r.spots.find((s) => s.at >= a)?.at ?? LONG_MOST) - a;
}
/** The first place from `at` on with room for that many beats, or null: "after what is there" is one press, with nobody hunting for a gap. */
export function nextFree(song, row, at, long) {
  const r = rowOf(song, row), a = snap(at, LONG_MOST);
  return r ? [a, ...r.spots.map(endOf).filter((e) => e > a)].find((e) => e < LONG_MOST && freeAt(song, row, e) >= long) ?? null : null;
}

// ---- changing it: each gives the new song, or null when it can't be done or nothing would be different ----
const withRow = (song, id, change) => ({ ...song, rows: song.rows.map((r) => (r.id === id ? { ...r, ...change } : r)) });
/** Its name, speed, key, meter, or whether it goes round. */
export function changeSong(song, { name, bpm, key, meter, again }) {
  const next = { ...song, name: words(name, 60) || song.name, bpm: num(bpm, TEMPO.min, TEMPO.max, song.bpm), key: Math.round(num(key, 0, 11, song.key)), meter: Object.hasOwn(METERS, String(meter)) ? meter : song.meter, again: typeof again === 'boolean' ? again : song.again };
  return J(next) === J(song) ? null : next;
}
export function addRow(song, { name = '', sound = '' } = {}) {
  if (song.rows.length >= ROWS_MOST) return null;
  const last = song.last + 1;
  return { ...song, last, rows: [...song.rows, rowWith({ id: `r${last}`, name: words(name, 40) || `Row ${song.rows.length + 1}`, sound: words(sound, 80), level: LEVEL, spots: [] })] };
}
/** Its name, its instrument ('' is each clip's own), how loud it is, or `quiet`: not heard, with everything left where it is. */
export function changeRow(song, id, { name, sound, level, quiet }) {
  const r = rowOf(song, id); if (!r) return null;
  const made = rowWith({ ...r, name: words(name, 40) || r.name, sound: sound === undefined ? r.sound : words(sound, 80), level: num(level, 0, 1, r.level), quiet: typeof quiet === 'boolean' ? quiet : r.quiet });
  return J(made) === J(r) ? null : { ...song, rows: song.rows.map((x) => (x === r ? made : x)) };
}
/** Without that row, what is in it, and what changes on it. */
export const dropRow = (song, id) => (rowOf(song, id) ? held({ ...song, rows: song.rows.filter((r) => r.id !== id), tracks: song.tracks.filter((t) => t.to.instance !== id) }) : null);

/** A clip placed in a row at a beat, for as long as the clip is when `long` is not said. The same clip again is not kept twice; one changed since it was last put here is another one, so what is here already stays as it sounds. */
export function putClip(song, row, phrase, at, long = null) {
  const r = rowOf(song, row), p = r && cleanClip(phrase); if (!p) return null;
  const a = snap(at, LONG_MOST), l = long === null ? Math.ceil(p.beats / TICK) * TICK : snap(long, LONG_MOST);
  if (l < TICK || freeAt(song, row, a) < l) return null;
  const text = J(p), had = Object.keys(song.clips).find((c) => J(song.clips[c]) === text), last = had ? song.last : song.last + 1, clip = had || `c${last}`;
  return { ...withRow(song, row, { spots: [...r.spots, { clip, at: a, long: l }].sort(byPlace) }), last, clips: had ? song.clips : { ...song.clips, [clip]: p } };
}
/** The spot that begins at `at`, somewhere else (`to`, `row`), for longer or shorter, or begun at another place in its clip (`from`; null: as if it had just been put there). */
export function changeSpot(song, row, at, { to, row: other = row, long, from } = {}) {
  const r = rowOf(song, row), s = r?.spots.find((x) => x.at === at); if (!s || !rowOf(song, other)) return null;
  const { from: f0, ...rest } = s, b = song.clips[s.clip].beats, f = from === undefined ? f0 : from;
  const made = { ...rest, at: to === undefined ? s.at : snap(to, LONG_MOST), long: long === undefined ? s.long : snap(long, LONG_MOST), ...(Number.isFinite(f) ? { from: ((f % b) + b) % b } : {}) };
  const without = withRow(song, row, { spots: r.spots.filter((x) => x !== s) });
  if (made.long < TICK || freeAt(without, other, made.at) < made.long || (other === row && J(made) === J(s))) return null;
  return withRow(without, other, { spots: [...rowOf(without, other).spots, made].sort(byPlace) });
}
export function dropSpot(song, row, at) { const r = rowOf(song, row); return r?.spots.some((s) => s.at === at) ? held(withRow(song, row, { spots: r.spots.filter((s) => s.at !== at) })) : null; }
/** The spot there in two, at that beat. The second one goes on from where the first one stops. A long note the cut goes through ends there, since the second one is placed by itself and may be moved. */
export function cutSpot(song, row, beat) {
  const b = snap(beat, LONG_MOST), s = spotAt(song, row, b); if (!s || s.at === b) return null;
  const p = song.clips[s.clip], joins = s.from === undefined && p.chords;       // one that joins the others does so from anywhere
  const second = { clip: s.clip, at: b, long: endOf(s) - b, ...(joins ? {} : { from: (startsFrom(song, s) + b - s.at) % p.beats }) };
  return withRow(song, row, { spots: rowOf(song, row).spots.flatMap((x) => (x === s ? [{ ...s, long: b - s.at }, second] : [x])) });
}
/** Other notes for a clip the song has, wherever it is placed: from the note editor, or a change made since. */
export function renewClip(song, clip, phrase) { const p = Object.hasOwn(song.clips, clip) ? cleanClip(phrase) : null; return p && J(p) !== J(song.clips[clip]) ? { ...song, clips: { ...song.clips, [clip]: p } } : null; }
/** The song's clips that somebody changed since: [{ clip, phrase: as it is now }]. `phrases`: all there are (clips.js clipsIn has them). */
export function newerClips(song, phrases) {
  const now = new Map(phrases.map((p) => [p.id, p]));
  return Object.entries(song.clips).map(([clip, c]) => ({ clip, phrase: now.has(c.id) ? cleanClip(now.get(c.id)) : null })).filter((x) => x.phrase && J(x.phrase) !== J(song.clips[x.clip]));
}

/** A song to begin with, for somebody who has none: chords, then a tune, a bass, and a beat over them, twelve bars in all, out of ready-made clips that go together. `pick(list)`: one of them, so it is not the same
 *  song each time. `ready`: phrases.js PHRASES. A song that has something in it is left alone: null. */
export function starter(song, ready, pick = (list) => list[Math.floor(Math.random() * list.length)]) {
  if (longOf(song) || song.rows.length + 4 > ROWS_MOST) return null;
  const sixteen = 16;              // beats: once through the four chords that all of them are written over
  let next = { ...song, bpm: 90, meter: COMMON.meter };       // in the middle of the speeds they were written for (their `tempo`)
  for (const [part, name, at] of [['chords', 'Chords', 0], ['keys', 'Tune', sixteen], ['bass', 'Bass', sixteen], ['beat', 'Beat', sixteen]]) {
    next = addRow(next, { name }); next = next && putClip(next, next.rows.at(-1).id, pick(ready[part]), at, sixteen * 3 - at); if (!next) return null;
  }
  return next;
}

// ---- numbers that change over it ----
/** What a number is where nothing changes it. */
const plainly = (song, to) => (to.instance === SONG ? { speed: song.bpm, open: 1 } : { level: rowOf(song, to.instance)?.level, tone: 0 })[to.port];
/** What a number is at a beat of the song, or null when there is no such number. A quiet row still has its level: `quiet` is another thing. */
export function numberAt(song, to, beat) { if (!rangeOf(song, to)) return null; const t = trackIn(song.tracks, to); return t ? valueAt(t.keys, beat) : plainly(song, to); }
export function putNumber(song, to, at, v) {
  const r = rangeOf(song, to), tracks = r && Number.isFinite(v) ? putIn(song.tracks, to, at, num(v, r[0], r[1]), { from: plainly(song, to), long: LONG_MOST }) : null;
  return tracks && J(tracks) !== J(song.tracks) ? { ...song, tracks } : null;
}
/** Without the change at that beat, or with none at all (`at` null). */
export function dropNumber(song, to, at = null) { const tracks = dropFrom(song.tracks, to, at); return J(tracks) === J(song.tracks) ? null : { ...song, tracks }; }
export function easeNumber(song, to, at, on) { const tracks = easeIn(song.tracks, to, at, on); return J(tracks) === J(song.tracks) ? null : { ...song, tracks }; }
/** Its speed all through: [{ beat, bpm }], one where it changes, as midi_file.js has them. */
export function speedsOf(song) {
  const t = trackIn(song.tracks, { instance: SONG, port: 'speed' }), out = [{ beat: 0, bpm: t ? valueAt(t.keys, 0) : song.bpm }];
  if (t) for (let b = TICK, end = Math.min(longOf(song), t.keys.at(-1)[0]); b <= end; b += TICK) { const bpm = valueAt(t.keys, b); if (bpm !== out.at(-1).bpm) out.push({ beat: b, bpm }); }
  return out;
}

// ---- what plays when: for band.js, a MIDI file, and a sound file ----
/** A spot as what plays it needs it. `base`: the beat its clip would have begun at, so a note of it is at `base` + `at` + so many times around. */
const partOf = (song, row, s, past) => ({ row: row.id, clip: s.clip, phrase: song.clips[s.clip], sound: row.sound || null, quiet: row.quiet === true, at: past + s.at, until: past + endOf(s), base: past + s.at - startsFrom(song, s) });
/** Where in the song a beat of playing is: one that goes round begins again. */
export const beatIn = (song, beat) => { const long = longOf(song); return song.again && long ? beat % long : beat; };
/** What is in the middle of playing at a beat: for starting anywhere. */
export function soundingAt(song, beat) {
  const here = beatIn(song, beat);
  return song.rows.flatMap((r) => { const s = spotAt(song, r.id, here); return s ? [partOf(song, r, s, beat - here)] : []; });
}
/** What begins from beat `a` up to, and not at, beat `b` of playing, in order. Asked again and again with the next piece of time, it gives each one once. */
export function comingUp(song, a, b) {
  const long = longOf(song), out = []; if (!long || !(b > a) || !Number.isFinite(b)) return out;
  for (let n = song.again ? Math.floor(Math.max(0, a) / long) : 0; n * long < b; n += 1) {
    for (const r of song.rows) for (const s of r.spots) if (n * long + s.at >= a && n * long + s.at < b) out.push(partOf(song, r, s, n * long));
    if (!song.again) break;
  }
  return out.sort(byPlace);
}
/** Every note of it once through, from beat `a` up to `b`, in order, moved into the song's key as band.js moves them: [{ row, at, long, midi or hit, level }]. A row that is quiet has none. */
export function notesIn(song, a = 0, b = longOf(song)) {
  const out = [];
  for (const r of song.rows) {
    if (r.quiet) continue;
    for (const s of r.spots) {
      const p = song.clips[s.clip], by = moveTo(p, { key: song.key, mode: COMMON.mode }), base = s.at - startsFrom(song, s), lo = Math.max(a, s.at), hi = Math.min(b, endOf(s));
      for (let t = base + Math.max(0, Math.floor((lo - base) / p.beats)) * p.beats; t < hi; t += p.beats) {
        for (const n of p.notes) { const at = t + n.at; if (at >= lo && at < hi) out.push({ row: r.id, at, long: n.long == null ? null : Math.min(n.long, endOf(s) - at), ...(n.hit ? { hit: n.hit } : { midi: n.midi + by }), level: n.level }); }
      }
    }
  }
  return out.sort(byPlace);
}
