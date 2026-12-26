// nature_player.js — RAIN, WAVES OR THE WOODS BEHIND A GAME: ONE OF INDOOR WEATHER'S MIXES, PLAYED WITH NO PANEL (row 2.808, 2026-12-25).
//
// Mike, on Indoor weather: "should be used in conjunction with any rooms or even games". The sounds and the mixes are
// nature_sounds.js; the sound itself goes out through game_tones.js, as every game's does, so a voice, a call or a video turns
// it down, and Hush and the screen's faders reach it. A game gets it from its Music row (game_music_host.js 'nature').
//
// It has no time of its own to stop at: whoever plays it says when. A game's stops with the game.
import { createGameTones } from './game_tones.js';
import { SOUND_RATE, LEVEL_GAIN, MIXES, renderSound } from './nature_sounds.js';

const FADE_MS = 700;      // Indoor weather's own step: heard at once, without a jump

/** `play(name)` one of MIXES (the first for a name there is none of), `pause()`, `setVolume(0..1)`, `setSink(id)`, `destroy()`. */
export function createNaturePlayer({ audio = null, audioId = 'nature', volume = 0.3, makeAudioContext = null } = {}) {
  const tones = createGameTones({ audio, audioId, channel: 'media', volume, ...(makeAudioContext ? { makeContext: makeAudioContext, fx: null } : {}) });
  let loops = [], on = '', dead = false;
  function pause(ms = FADE_MS) {
    for (const l of loops) l.stop(ms);
    loops = []; on = '';
    tones.setActive(false);
  }
  function play(name) {
    const key = MIXES[name] ? name : Object.keys(MIXES)[0];
    if (dead || on === key) return;
    pause();
    on = key;
    tones.setActive(true); tones.resume();
    loops = Object.entries(MIXES[key].mix).map(([s, n]) => tones.loop(renderSound(s), { rate: SOUND_RATE, level: LEVEL_GAIN[n], fadeMs: FADE_MS })).filter(Boolean);
  }
  return { play, pause, setVolume: (v) => tones.setVolume(v),
    setSink(id) { const was = on; pause(0); tones.setSink(id); if (was) play(was); },
    state: () => ({ playing: on, loops: loops.length }),
    destroy() { pause(0); dead = true; tones.destroy(); } };
}
