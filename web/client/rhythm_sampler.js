// rhythm_sampler.js - A SONG PLAYED ON A SAMPLER: a press sounds a pad, not the song's note (row 2.861). Mike, 2026-12-27: *"a 16-button
// version and ... you play it with an actual sampler. So then the samples are the actual sounds"*.
//
// NOTHING HERE MAKES A SOUND, KEEPS ONE, OR READS A DEVICE. The kits, and the recordings in them, are the Drum pads panel's (drum_kits.js,
// sound_names.js), read from where that panel keeps them and never changed. The sound goes out through the song (live_song.js), so the
// speaker, the mixer, the fader, and Hush reach it. Real pads come in through midi_in.js.
//
// A SAMPLER ANSWERS EVERY PRESS, right or not, and at full strength: that is what one does. The tune's note is still the soft backup for a
// note nobody pressed, so the song is whole either way.

import { READY_KITS, createClips, isFull, keyOf, padOfNote, readyKit } from './drum_kits.js';
import { SHARED_KEY, kitNamed, playKit, savedKits } from './sound_names.js';
import { createBoardSounds } from './board_sounds.js';
import { voiceOf } from './live_song.js';
import { VOICES } from './rhythm_tracks.js';

// The Drum pads panel's own store of recordings, on this device only. It says this name to itself (modules/drum_pads.js SOUND_DB), and
// rhythm_levels_test.html checks that the two are the same.
export const PAD_SOUNDS = 'nimrod-pad-sounds';
export const SONG_NOTES = 'song';

/** Which button a pad is, of `buttons`: null for any. Four across, as pads are, so four lanes are the four columns, and two are the halves. PURE. */
export const buttonOfPad = (i, buttons) => (buttons < 2 ? null : buttons === 2 ? Math.floor((i % 4) / 2) : i % buttons);
/** Which of `has` (the pads with a sound) a button plays. Sixteen buttons are the sixteen pads, empty ones too. PURE. */
export const padOfButton = (tile, buttons, has) => (buttons >= 16 ? tile : has[tile % has.length]);
/** One button has the whole kit: the pad goes with how high the tune's note is, low to high. PURE. */
export function padByHeight(midi, notes, has) {
  const all = notes.map((n) => n.midi), low = Math.min(...all), high = Math.max(...all);
  const up = high > low ? (Math.max(low, Math.min(high, midi)) - low) / (high - low) : 0;
  return has[Math.min(has.length - 1, Math.floor(up * has.length))];
}

/**
 * `song`: a live one. `lead`: the voice its tune is on. `kit`: the pads. `play`: that kit as an instrument. `can(pad)`: is its sound here?
 * Call `aim(tile, { pad, level })` before each press and `sound()` after it: a press that answered no note is heard all the same.
 * null when no pad has a sound: the song keeps its own notes.
 */
export function createSampler({ song, lead, kit, play, buttons = 4, can = () => true }) {
  const has = kit.pads.map((p, i) => (isFull(p) && can(p) ? i : -1)).filter((i) => i >= 0);
  if (!has.length) return null;
  const own = voiceOf(VOICES[lead]);
  let aimed = null;
  // The song's tune gets an instrument of two halves. A note the song plays itself is on the voice it always had. A note somebody pressed
  // comes with `dull` (live_song.js `press` says it on every one, and only there), and is a pad.
  song.instrument('tune', {
    play(ac, to, note) {
      if (!('dull' in note)) return own.play(ac, to, note);
      const a = aimed || {}; aimed = null;
      const i = a.pad ?? (a.tile == null || buttons < 2 ? padByHeight(note.midi, song.notes, has) : padOfButton(a.tile, buttons, has));
      return play.play(ac, to, { hit: `pad${i + 1}`, at: note.at, level: a.level ?? 1 });       // a pad is a hit: it ends by itself
    },
    quiet() { play.quiet?.(); },
  });
  return {
    has,
    aim(tile, { pad = null, level = 1 } = {}) { aimed = { tile, pad, level }; },
    sound() { if (aimed) song.press({ midi: song.noteAt(Math.max(0, song.ms()))?.midi ?? 60, long: 500 }); aimed = null; },
  };
}

/** The kits there are, for a panel: the ready ones and the ones somebody made. */
export function createPads(ctx) {
  let shared = null, clips = null, wanted = null, taken = null, dead = false, off = null;      // the kit whose recordings were asked for; the one a song is on: { name, kit }
  const row = () => { try { return shared?.get?.() || {}; } catch { return {}; } };
  const kit = (name) => kitNamed(name, row()) || readyKit('drums');
  // A song keeps the kit it began with, its keys too, whatever is done to it in another panel. The next song has it as it is then.
  const kitOf = (name) => (taken?.name === name ? taken.kit : kit(name));
  const loaded = (async () => {
    try { shared = typeof ctx.makeState === 'function' ? ctx.makeState(SHARED_KEY, { pollMs: 15000 }) : null; await shared?.load?.(); } catch { /* offline, or nothing kept yet */ }
    if (dead) return;
    // Only a handle that polls hears of a kit made or changed in Drum pads, as in modules/songs.js. A recording put on the kit in use is read then, to be there for the next song.
    try { shared?.startPolling?.(); off = shared?.subscribe?.(() => { if (!dead && wanted) read(wanted).catch((err) => console.error('rhythm: pads', err)); }); } catch (err) { console.error('rhythm: hearing of new kits', err); }
  })();
  const can = (p) => !p.file || !!clips?.get(p.file);
  async function read(name) {
    const files = [...new Set(kit(name).pads.filter((p) => p?.file).map((p) => p.file))];
    if (!files.length) return;
    clips ||= createClips({ sounds: ctx.padSounds || createBoardSounds({ dbName: PAD_SOUNDS, folder: false }) });
    await Promise.all(files.map((f) => clips.load(f)));
  }
  return {
    loaded, kit,
    /** [name, what to call it], the ready ones first. */
    list: () => [...Object.entries(READY_KITS).filter(([, k]) => k.pads.length).map(([k, v]) => [`kit:${k}`, v.name]), ...savedKits(row()).map((k) => [`kit:${k.id}`, k.name])],
    /** Its recordings, read into memory: a pad cannot wait for one. */
    async ready(name) { await loaded; wanted = name; await read(name); },
    sampler(name, o) { taken = { name, kit: kit(name) }; return createSampler({ ...o, kit: taken.kit, can, play: playKit(taken.kit, row(), { clip: (f) => clips?.get(f) || null }) }); },
    /** The pad a key of the keyboard is, by the kit's own keys or the number pad; -1 is none. */
    padOfKey(name, code) { const k = kitOf(name); return k.pads.findIndex((_, i) => keyOf(k, i) === code); },
    /** The pad a MIDI note is, or -1: a key on a piano, say. */
    padOfMidi: (name, note) => padOfNote(kitOf(name), note),
    destroy() { dead = true; if (typeof off === 'function') off(); try { shared?.destroy?.(); } catch { /* fine */ } },
  };
}
