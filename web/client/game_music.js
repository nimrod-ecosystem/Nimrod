// game_music.js — music under a game. Shared, because more than one module wants it.
//
// *** WHY THIS EXISTS AT ALL: THE PORT DROPPED THE MUSIC AND SHOULD NOT HAVE. ***
// Cici's pressgame streamed meditation tracks off the external drive through a manifest. That
// exact mechanism could not come across, and "so it has no music" was the wrong conclusion.
// Mike, 2026-08-29: *"The games should still have music."*
//
// TWO SOURCES:
//
//   1. A LINKED FOLDER, exactly like photos. `{sourceId, album}` → the registry → a listing →
//      audio files, shuffled. THE PLATFORM NEVER HOLDS THE BYTES; it holds a label and an address.
//   2. NIMROD'S OWN SONGS (game_songs.js), which need nothing: no files, no folder, nothing to
//      404 — so a game has music the first time anybody opens it.
//
// *** THE HUM IS GONE (Mike, 2026-12-27). *** Until then the second source was a synthesised low hum, and it also played
// while a folder was looked for. *"I don't want that going on anyone as a default ... I don't see any situation where I would
// ever just use that low rumble hum if I was playing the game."* So nothing plays while a folder is looked for (`wait`):
// a moment of quiet, rather than half a bar of one song and then another.
//
// FALLING BACK IS NOT FAILING. A folder that is unreachable, empty, or full of photos rather
// than music plays Nimrod's songs rather than nothing, and says so through `state()`. Silence
// is indistinguishable from "music is broken".
//
// AUTOPLAY IS BLOCKED UNTIL SOMEBODY TOUCHES SOMETHING, on every browser, by design. So
// `play()` can be refused, and that is not an error — it records `blocked` and the caller
// tries again on the next press.
//
// IT IS UNDER THE GAME, NOT A PERFORMANCE. The default volume is low and there is no track display, no
// skip button and no "now playing".

import { resolveListing, quietResolve } from './media_sources.js';
import { MUSIC_GROUP, GAME_BED_PRIORITY } from './audio_bus.js';
import { NIMROD_SONGS } from './game_songs.js';
import { clamp01 } from './clamp.js';

export const MUSIC_MODES = ['songs', 'folder', 'wait', 'off'];

const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i;
export const isAudioPath = (p) => AUDIO_EXT.test(String(p || ''));

export function createGameMusic({
  sources = null,                 // a media-sources client, or null for Nimrod's songs only
  // (2026-10-10) the quiet lister: a folder on another computer is never asked from here (no local-network box); the
  // music falls back to the songs, as for any folder that does not answer. ef10c19 did the same for the photo panels.
  resolve = quietResolve(resolveListing),
  volume = 0.3,
  // *** THE SPEAKER ARBITER. *** Optional, and the module keeps working without one - but
  // WITHOUT it this plays at full volume under a spoken cue and alongside a video, which
  // is the exact failure audio_bus.js exists to stop. Pass one.
  audio = null,
  audioId = 'game-music',
  // Injectable so the whole file is testable with no audio hardware and no network.
  makeAudio = (src) => (typeof Audio === 'function' ? new Audio(src) : null),
  songs = NIMROD_SONGS,           // { ids, url(id) -> an address, or a promise of one }
  // (source, album, listing, error) after each folder listing `useFolder` makes - the listing when it came, the error
  // when it did not. The press game's "Music folder" row is built from these (media_sources.js createAlbumChooser), so
  // its choices cost no listing of their own. Never asked to answer; a throw from it is dropped.
  onListing = null,
  // (2026-12-26) Which of the folder's tracks is next, from the shared randomizer (game_music_host.js). Null: any but the last.
  choose = null,
} = {}) {
  const songList = () => (songs?.ids || []).map((song) => ({ song }));
  let mode = 'songs';
  let vol = clamp01(volume);
  // What the arbiter last told us to play at. 1 until it says otherwise, so a missing bus
  // means full volume rather than silence - a broken coordinator must never mute a game.
  let gain = 1;
  let playing = false;
  let blocked = false;            // autoplay refused; retry on the next gesture
  let sinkId = '';                // a speaker chosen for this panel (speakers.js followPanelSpeaker); '' = the screen's
  let note = '';                  // why it is not the folder that was asked for
  let playlist = songList();
  let current = null;
  let el = null;
  let left = null;                // { track, at }: where a stopped track goes on from
  let turn = 0;                   // which start is the latest: a song still being made for an older one is not played
  let coming = false;             // a song is being made, and starts when it is
  let choice = 0;                 // which source was chosen last: a folder that answers after another choice is not played


  // Never the same track twice running, which is the one thing a listener notices.
  function pick() {
    if (playlist.length <= 1) return playlist[0] || null;
    if (choose) { const t = choose(playlist); if (playlist.includes(t)) return t; }
    let t;
    do { t = playlist[Math.floor(Math.random() * playlist.length)]; } while (t === current);
    return t;
  }

  function start() {
    halt();
    const from = left && playlist.includes(left.track) ? left : null;
    left = null;
    const track = from ? from.track : pick();
    if (!track) return;
    current = track;
    const mine = turn;
    const url = track.song ? songs.url(track.song) : track.url;
    if (url && typeof url.then === 'function') {
      coming = true;
      url.then((u) => { if (mine === turn) { coming = false; sound(track, u, 0); } }, () => { if (mine === turn) drop(track); });
    } else sound(track, url, from ? from.at : 0);
  }

  function sound(track, url, at) {
    if (!url) { drop(track); return; }
    const a = makeAudio(url);
    if (!a) { note = note || 'this browser cannot play audio files'; return; }
    el = a;
    if (sinkId) { try { Promise.resolve(a.setSinkId?.(sinkId)).catch(() => {}); } catch { /* the default speaker */ } }
    a.volume = vol * gain;
    if (at > 0) { try { a.currentTime = at; } catch { /* from its start */ } }
    a.addEventListener('ended', () => { if (el === a) { el = null; if (playing) start(); } });
    a.addEventListener('error', () => { if (el === a) { el = null; drop(track); } });
    const p = a.play?.();
    if (p && typeof p.catch === 'function') p.catch(() => { if (el === a) blocked = true; });
  }

  // A single unplayable track must not end the music. Drop it and move on; if they are ALL
  // unplayable, a folder gives way to the songs, and the songs to a reason.
  function drop(track) {
    playlist = playlist.filter((t) => t !== track);
    if (playlist.length) { if (playing) start(); return; }
    if (mode === 'folder') fallback('none of those files would play');
    else { halt(); note = note || 'this device cannot play the songs'; }
  }

  // Stop what is sounding, or what was about to. `keep`: go on from here next time.
  function halt(keep = false) {
    turn += 1;
    coming = false;
    if (!el) return;
    if (keep && !blocked && current) left = { track: current, at: Number(el.currentTime) || 0 };
    try { el.pause?.(); } catch { /* already stopped */ }
    el = null;
  }

  function useSongs(why = '') {
    choice += 1;
    note = why;
    if (mode === 'songs' && playlist.length) return;     // already: nothing to start again
    mode = 'songs'; playlist = songList(); current = null; left = null;
    halt();
    if (playing && gain > 0) start();
  }
  const fallback = (why) => useSongs(why);

  // Push the current volume x arbiter gain at whatever is actually making the sound.
  function enact() { if (el) el.volume = vol * gain; }

  // JOIN THE MUSIC GROUP. `media` tier, so a voice cue ducks this; group `music` at game
  // priority, so a video or the person's own music outranks it and a second game preempts the first.
  if (audio) {
    audio.register(audioId, {
      tier: 'media', group: MUSIC_GROUP, groupPriority: GAME_BED_PRIORITY,
      onGain: (level) => {
        const before = gain;
        gain = level;
        enact();
        // LEVEL 0 IS "SOMEBODY ELSE HAS THE SPEAKER" - a video is playing, or a hush is on.
        // Stop rather than play silently: an <audio> element grinding through a track nobody
        // can hear still burns a Pi's CPU and still ends, so the playlist would march on
        // while she heard none of it.
        if (level === 0) halt(true);
        else if (before === 0 && playing && !el && !coming) start();
      },
    });
  }

  // Send the music to a speaker (a device id; '' = back to the screen's own): what is playing moves at once.
  function setSink(id) {
    const next = String(id || '');
    if (next === sinkId) return;
    sinkId = next;
    if (el) { try { Promise.resolve(el.setSinkId?.(next)).catch(() => {}); } catch { /* the default speaker */ } }
  }

  return {
    setSink,
    // Point at a linked folder. Returns what it found, and falls back on its own if that is
    // nothing usable.
    async useFolder(sourceId, album = '') {
      mode = 'folder'; note = ''; playlist = []; current = null; left = null;
      halt();
      if (!sources || !sourceId) { fallback('no music folder chosen'); return { tracks: 0 }; }
      const told = (source, listing, err) => { try { onListing?.(source, album, listing, err); } catch { /* not ours */ } };
      const mine = choice += 1;
      let source = null;
      try {
        const all = await sources.list();
        source = (all || []).find((s) => s.id === sourceId) || null;
        if (mine !== choice) return { tracks: 0 };
        if (!source) { fallback('that music folder is not connected'); return { tracks: 0 }; }
        const listing = await resolve(source, album);
        told(source, listing, null);
        if (mine !== choice) return { tracks: 0 };
        playlist = (listing.items || []).filter((it) => isAudioPath(it.path || it.url));
        if (!playlist.length) { fallback('no music in that folder'); return { tracks: 0 }; }
      } catch (err) {
        if (source) told(source, null, err);
        if (mine === choice) fallback('that music folder could not be reached');
        return { tracks: 0, error: String(err) };
      }
      if (playing && gain > 0) start();
      return { tracks: playlist.length };
    },

    /** Nimrod's own songs. */
    useSongs() { useSongs(); },
    /** Nothing yet: where the music comes from is still being looked for. `play()` is remembered. */
    wait() { choice += 1; mode = 'wait'; note = ''; playlist = []; current = null; left = null; halt(); },
    off() { choice += 1; mode = 'off'; playlist = []; this.pause(); },

    play() {
      if (mode === 'off') return;
      playing = true;
      audio?.setActive?.(audioId, true);
      if ((el || coming) && !blocked) return;   // already sounding, or about to
      if (gain === 0) return;                   // somebody else has the speaker: onGain starts it when they are done
      blocked = false;
      start();
    },

    pause() {
      playing = false;
      halt(true);
      audio?.setActive?.(audioId, false);
    },

    setVolume(v) {
      vol = clamp01(v);
      enact();
      return vol;
    },

    // Everything a caller might want to SAY to somebody, including why it is not doing what
    // they asked. `note` is the difference between "music is off" and "your folder is empty".
    state: () => ({ mode, playing, blocked, note, tracks: playlist.length, volume: vol,
                    gain, ducked: gain > 0 && gain < 1, yielded: gain === 0 }),

    destroy() { this.pause(); audio?.unregister?.(audioId); playlist = []; current = null; left = null; },
  };
}
