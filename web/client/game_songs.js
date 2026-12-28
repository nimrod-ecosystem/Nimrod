// game_songs.js - NIMROD'S OWN SONGS, FOR ANY GAME (Mike, 2026-12-27: *"those would be good for like any game ... a few songs or some
// songs like that as like the default background music"*).
//
// THE SONGS ARE NOT HERE. They are written, as notes, in rhythm_tracks.js, which the rhythm game plays from too: a song added there is
// in every game. This file only turns one into something an <audio> can play, and keeps it.
//
// MADE ONCE FOR THE PAGE, THE FIRST TIME A GAME PLAYS IT, and kept until the page goes. FOR letting one go when its game ends: about 5 MB
// of memory each. AGAINST, and it decides it: making one is seconds of work on a slow computer, a paused game would do it all again, and
// two games on one screen would do it twice.

import { TRACKS, TRACK_RATE, renderTrack } from './rhythm_tracks.js';
import { encodeWav } from './recorder.js';

export const GAME_SONGS = Object.freeze(TRACKS.map((t) => t.id));
const ready = new Map();       // id -> its address
const making = new Map();      // id -> the promise of it

/** A song's address: a string when it is already made, else a promise of one (null: this browser cannot make it). */
export function gameSongUrl(id, { render = renderTrack } = {}) {
  if (ready.has(id)) return ready.get(id);
  if (!making.has(id)) {
    making.set(id, (async () => {
      try {
        const made = await render(id);
        if (!made) return null;
        ready.set(id, URL.createObjectURL(new Blob([encodeWav(made, TRACK_RATE)], { type: 'audio/wav' })));
        return ready.get(id);
      } catch (err) { console.error('game songs', err); return null; } finally { making.delete(id); }
    })());
  }
  return making.get(id);
}

/** What game_music.js plays from. A suite hands in its own. */
export const NIMROD_SONGS = Object.freeze({ ids: GAME_SONGS, url: gameSongUrl });
