// maker_music.js - A SONG IN A SCENE (row 2.878, beta): which songs a project holds, what plays and stops them, and the sound while it plays. No DOM.
//
// CHECKED FIRST: songs.js has the song, songs_play.js plays one from any beat, and maker_talking.js holds a talk in a project. This is the same for a song, and the player is used as it is.
//
//   *** THE PROJECT HOLDS A COPY, *** as { m1: song } under `songs`, for the reason a talk is one: a scene sent to somebody else has its music with it. Bringing the same song in again
//   puts the newer one in its place, and what plays it stays.
//
//   *** IT IS PLAYED BY A WIRE, LIKE ANYTHING ELSE. *** FOR a kind of moment of its own, as a talk has: one more thing the line knows. AGAINST, and it won: as an end with "Play" and "Stop",
//   the line can call it, and so can a button, a door, or a name. How loud it is, is a number, so it can go down slowly on the line.
//
//   One song at a time: another one takes its place. The one that is playing goes on when it is asked for again, or a line that goes round every ten seconds would begin it every ten seconds.
//   It goes on while somebody talks, and past the end of the line, until it is over or somebody presses Stop.
import { normalizePort } from './links.js';
import { readSong, longOf } from './songs.js';
import { createSongPlayer } from './songs_play.js';
import { createBand, SONG_TEMPO } from './band.js';
import { createSongPads, missingWords } from './song_pads.js';

export const SONGS = 'songs';            // the instance its wires use, as maker_talking.js TALKS
export const SONGS_MOST = 4;             // four of the longest are a fifth of a row, which holds all of somebody's projects. A guess
export const SONG_LETTERS = 100000;      // as a talk: about 1,200 notes written out, or many more in clips that go round
export const STOP_AFTER_MIN = 60;        // as the Songs panel: one that goes round does not play all night in an empty room
const ID = /^m[1-9]\d{0,3}$/;
/** The least a speaker is turned down to. At nothing at all band.js could take it for somebody else having the speaker, and this can't be heard. */
const QUIET = 0.001;

/** One song made safe, or null when it can't be read, has nothing in it, or is too long to hold here. Pure. */
export function cleanSong(raw) {
  try { if (JSON.stringify(raw).length > SONG_LETTERS * 2) return null; } catch { return null; }
  const s = readSong(raw); return s && longOf(s) && JSON.stringify(s).length <= SONG_LETTERS ? s : null;
}
/** The songs a project holds, made safe. Pure. */
export function cleanSongs(raw) {
  const out = {};
  for (const [id, x] of Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})) { if (Object.keys(out).length >= SONGS_MOST) break; const s = ID.test(id) ? cleanSong(x) : null; if (s) out[id] = s; }
  return out;
}
/** With this one in it: { songs, id }, or { why } in words. The same song, changed or not, takes the place of the one there is. Pure. */
export function withSong(songs, raw) {
  const had = songs || {}, s = readSong(raw);
  if (!s) return { why: 'That song could not be read.' };
  if (!longOf(s)) return { why: `There is nothing in “${s.name}” yet.` };
  if (!cleanSong(s)) return { why: `“${s.name}” is too long to go in a project.` };
  const same = Object.keys(had).find((k) => had[k].id === s.id);
  if (!same && Object.keys(had).length >= SONGS_MOST) return { why: `${SONGS_MOST} songs is the most. Take one out first.` };
  let n = 1; while (had[`m${n}`]) n += 1;
  const id = same || `m${n}`; return { songs: { ...had, [id]: s }, id };
}

export const playPort = (id) => `${id}-play`, overPort = (id) => `${id}-over`;       // no dot: the line takes an end by its plain name (time_keys.js goodEnd)
export const STOP = 'stop', LOUD = 'level';
/** What plays each song, and that it is over, as one end for wires and the line. Null with no songs. Pure. */
export function endOfSongs(songs) {
  const all = Object.entries(songs || {}); if (!all.length) return null;
  const port = (direction, id, label, more = {}) => normalizePort({ id, direction, class: 'event', type: 'signal', label, ...more });
  return { id: SONGS, name: 'Music', kind: SONGS, part: {}, sends: all.map(([id, s]) => port('out', overPort(id), `“${s.name}” is over`)),
    takes: [...all.map(([id, s]) => port('in', playPort(id), `Play “${s.name}”`)), port('in', STOP, 'Stop the music'), port('in', LOUD, 'How loud the music is', { class: 'continuous', type: 'number', range: [0, 1] })] };
}

/**
 * The sound of one project's songs. It opens the speaker with the first song, not before.
 *   play(id, song)  -> true when it plays      stop()      level(0 to 1)      now() which one, or null      destroy()
 * `onOver(id)`: it came to its end by itself, or was stopped after an hour. `band`: more for createBand, for a test.
 */
export function createMusic({ audio = null, audioId = SONGS, instrumentFor = undefined, onOver = () => {}, setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h), every = undefined, band: more = {} } = {}) {
  let band = null, player = null, song = null, on = null, loud = 1, ending = null, dead = false;
  const over = () => { const was = on; on = null; clearTimer(ending); if (was && !dead) onOver(was); };
  function open() {
    if (band) return;
    band = createBand({ audio, audioId, volume: Math.max(QUIET, loud), tempos: SONG_TEMPO, ...(instrumentFor ? { instrumentFor } : {}), ...more });
    player = createSongPlayer({ band, song: () => song, onEnd: over, ...(every ? { every } : {}) });
  }
  function stop() { on = null; clearTimer(ending); player?.stop(); }
  return {
    play(id, s) {
      if (dead || !s) return false; if (on === id && player?.playing()) return true;
      stop(); open(); song = s; if (!player.play(0)) return false;
      on = id; ending = setTimer(() => { player.stop(); over(); }, STOP_AFTER_MIN * 60000); return true;
    },
    stop, now: () => on,
    level(v) { const n = Math.min(1, Math.max(0, v)); if (dead || n === loud) return; loud = n; band?.volume(Math.max(QUIET, n)); },
    destroy() { if (dead) return; stop(); dead = true; player?.destroy(); band?.destroy(); },
  };
}
/**
 * For something that starts by itself: a song it asks for waits until somebody has pressed something there. FOR playing at once: it is how it was made. AGAINST, and it won: a screen that
 * opens by itself would play music in a room where nobody asked for any, and whoever is there may not be able to stop it. `may()`: true when it need not wait.
 */
export function createWaiting(may) {
  let song = null;
  return { hold: (play) => (may() ? play() : (song = play, false)), drop() { song = null; }, press() { const play = song; song = null; play?.(); } };
}
/** How long a song waits for somebody's own sounds, and the recordings on their pads, before it plays without them. They are on this device, or were read already, so it is nearly always at once. */
export const OWN_WAIT_MS = 2000;
/** A player whose song begins once its sounds are here. FOR beginning at once: it is on time to the beat. AGAINST, and it won: band.js looks a sound up once, so a ready-made one would play in its place to the end.
 * `onLack(song, n)`: it plays, and `n` of its recordings are not here. 0 is said too: what was said of the last one is over. */
export function whenReady(m, ready, { onLack = () => {}, setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  let want = null, last = null, timer = null;
  const drop = () => { want = null; clearTimer(timer); };
  return { ...m,
    play(id, s) {
      if (want?.id === id || m.now() === id) return true;
      const soon = ready(s); if (!soon) { drop(); const on = m.play(id, s); if (on) onLack(s, 0); return on; }
      drop(); m.stop(); const mine = want = { id }, go = () => { if (want === mine) { drop(); m.play(id, s); } };
      timer = setTimer(go, OWN_WAIT_MS); soon.then((n) => { go(); if (last === mine && m.now() === id) onLack(s, n || 0); }, go); last = mine; return true;
    },
    stop() { drop(); last = null; m.stop(); }, now: () => want?.id || m.now(), destroy() { drop(); m.destroy(); } };
}
/** `makeMusic` for a project of this module (maker_project.js). `sounds()`: the row somebody's own instruments are in, opened with the first song. A sound that is not there is played on a ready one. `onLack(words)`: a recording of the song that plays is not on this device, or '' when none is missing. */
export const musicFor = (ctx, sounds, waiting = null) => (onOver, onLack = () => {}) => {
  let row = null, loaded = false, loading = Promise.resolve(); const own = () => { try { return row?.get?.() || {}; } catch { return {}; } };
  try { row = sounds(); loading = Promise.resolve(row?.load?.()).catch(() => {}).then(() => { loaded = true; }); } catch { loaded = true; /* the ready ones are there */ }
  const pads = createSongPads({ row: own, sounds: ctx.padSounds || null });
  // One with only ready-made sounds waits for nothing.
  const ready = (s) => { const t = JSON.stringify(s); return /"kit:/.test(t) || (!loaded && /"mine:/.test(t)) ? loading.then(() => pads.ready(s)) : null; };
  const m = whenReady(createMusic({ audio: ctx.audio || null, audioId: `music:${ctx.instanceId || SONGS}`, onOver, instrumentFor: pads.instrumentFor, ...(ctx.musicIO || {}) }), ready, { onLack: (s, n) => onLack(n ? `“${s.name}”: ${missingWords(n, s)}` : '') });
  return waiting ? { ...m, play: (id, s) => waiting.hold(() => m.play(id, s)), stop() { waiting.drop(); m.stop(); }, destroy() { waiting.drop(); m.destroy(); } } : m;
};
