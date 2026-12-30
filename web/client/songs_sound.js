// songs_sound.js - A SONG AS A SOUND FILE (row 2.878, beta): a .wav that plays anywhere, made without playing it.
//
// CHECKED FIRST: recorder.js encodeWav writes the file, and songs_play.js plays a song. Nothing new makes a sound here.
//
//   *** IT IS THE SAME PLAYER, INTO A FILE. *** The browser has a sound card that is only arithmetic (OfflineAudioContext). The song is played into that, as fast as the computer can, and
//   nothing comes out of a speaker. FOR handing over every note at once: simpler, and it would work in a browser that can't stop on the way (Firefox, when this was written). AGAINST, and it
//   won: what changes over a song would be worked out twice, in two ways, and the file would not be what somebody heard.
//
//   It stops ten times a second of the song to hand over what is next, as the player does for a speaker.
//
//   ONE CHANNEL, since everything here is made in one: two would be the same sound twice, and a file twice the size.
//   AS LOUD AS IT GOES: the whole file is turned up or down by one amount, so its loudest moment is just under full. Loud and soft in it stay as far apart as they were.
import { createBand, SONG_TEMPO } from './band.js';
import { createSongPlayer } from './songs_play.js';
import { msOf } from './midi_file.js';
import { encodeWav } from './recorder.js';
import { changeSong, longOf, speedsOf } from './songs.js';

export const RATE = 44100;             // what a CD has, so every program takes it
export const MINUTES_MOST = 15;        // about 160 megabytes of memory while it is made, and 80 of file. A guess at what a small computer has to spare
const BLOCK = 128;                     // how many samples a browser works out at a time
const STEP_S = 0.1;                    // as songs_play.js looks
const READY_S = 0.1;                   // band.js begins a tenth of a second after it is told: that is taken off the front
const END_S = 0.6;                     // and what still rings at the end fades over about half a second
const PEAK = 0.9;                      // a little under full: a program that makes an MP3 of it can go over by that much

/** How long a file of it would be, in seconds. One that goes round is in it once. Pure. */
export const secondsOf = (song) => msOf(speedsOf(song))(longOf(song)) / 1000 + END_S;

/**
 * -> { wav, seconds }, or { why } in words, or { stopped: true }. `instrumentFor`: as createBand's. `onPart(0 to 1)`: how far it is. `stopped()`: true when it is not wanted any more.
 * `make(channels, length, rate)`: the sound card.
 */
export async function soundOfSong(song, { instrumentFor = undefined, onPart = () => {}, stopped = () => false, make = (c, n, r) => new OfflineAudioContext(c, n, r) } = {}) {
  if (!longOf(song)) return { why: 'Nothing in this song is heard yet.' };
  const seconds = secondsOf(song), looks = new Set(), one = song.again ? changeSong(song, { again: false }) : song;
  if (seconds > MINUTES_MOST * 60) return { why: `This song is longer than ${MINUTES_MOST} minutes, which is the most a sound file can be here.` };
  const length = Math.ceil((READY_S + seconds) * RATE); let ac = null, band = null, player = null;
  // It goes by itself when nobody holds on to it. Chrome has a close() on it that only says no, and what makes the sound closes what it was given.
  try { ac = make(1, length, RATE); ac.close = undefined; } catch { return { why: 'There is not enough memory here for a sound file of this song.' }; }
  if (typeof ac.suspend !== 'function') return { why: 'This browser can’t make a sound file. Chrome and Edge can.' };
  const every = (fn) => { looks.add(fn); return () => looks.delete(fn); };
  try {
    band = createBand({ fx: null, volume: 1, tempos: SONG_TEMPO, makeContext: () => ac, every, hidden: () => false, ...(instrumentFor ? { instrumentFor } : {}) });
    player = createSongPlayer({ band, song: () => one, every });
    if (!player.play(0)) return { why: 'The sound file could not be made.' };
    const got = await new Promise((done, fail) => {
      const step = (s) => {
        if (Math.ceil((s * RATE) / BLOCK) * BLOCK >= length) return;       // a stop is moved on to the next block, and one at the very end is refused
        ac.suspend(s).then(() => {
          if (stopped()) { done(null); return; }           // left where it is: nothing holds on to it, so it goes by itself
          for (const f of [...looks]) f();
          onPart(Math.min(1, s / (READY_S + seconds))); step(s + STEP_S); return ac.resume();
        }).catch(fail);
      };
      step(STEP_S); ac.startRendering().then(done, fail);
    });
    if (!got || stopped()) return { stopped: true };
    const y = got.getChannelData(0).subarray(Math.round(READY_S * RATE)); let top = 0;
    for (let i = 0; i < y.length; i += 1) { const v = Math.abs(y[i]); if (v > top) top = v; }
    if (!(top > 0.0001)) return { why: 'Nothing in this song is heard. Turn a row on, or make it louder.' };
    for (let i = 0; i < y.length; i += 1) y[i] *= PEAK / top;
    return { wav: encodeWav(y, RATE), seconds };
  } catch (err) { console.error('songs: a sound file', err); return { why: 'The sound file could not be made.' }; } finally { player?.destroy(); band?.destroy(); }
}
