// synth_speaker.js — A PANEL THAT PLAYS A WIRED-UP SOUND: the way from a key to the speaker, for the Synth bench and Instruments
// (rows 2.873 and 2.876). Taken out of modules/synth.js when the second one needed it.
//
// The sound is synth_play.js's. The way out is game_tones.js's, so the panel's own speaker, the "Game sounds" fader, mute, Hush and a call
// all reach it. The speaker is asked for when a note is played, and given back once everything has died away.
//
// *** A NOTE ENDS BY ITSELF. ***  A key held down sounds for HOLD_MAX_S at most (30 s: longer than any note in a song, and a key can stick
// or a hand can rest on it). Whoever is there may not be able to stop it.

import { instrumentOf } from './synth_play.js';
import { createGameTones } from './game_tones.js';
import { followPanelSpeaker } from './speakers.js';

export const HOLD_MAX_S = 30;
const REST_LOOK_MS = 500;              // how often it looks whether everything has died away

/** createSynthSpeaker({ ctx, id, patch() or make(), tell(words), busy() }): `patch` gives a sound's data, or `make` an instrument (a kit of
 *  drum_kits.js). `busy` is true while more notes are coming, so the speaker is kept. */
export function createSynthSpeaker({ ctx, id, patch, make = () => instrumentOf(patch()), tell = () => {}, busy = () => false }) {
  const tones = createGameTones({ audio: ctx.audio || null, audioId: id, volume: 1,
    ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {}) });
  const unfollow = followPanelSpeaker(ctx.state, () => [tones]);
  let inst = null; let instAc = null; let restTimer = 0; let dead = false;
  function rest() {
    clearTimeout(restTimer);
    restTimer = setTimeout(() => { if (busy() || inst?.sounding()) rest(); else tones.setActive(false); }, REST_LOOK_MS);
  }
  /** The sound has been changed by more than a knob: what is sounding ends, and the next note is the new one. */
  function rewire() { inst?.quiet(); inst = null; }
  return {
    /** `seconds`: how long, or null until its `stop`. `wait`: how many seconds from now. `hit`: a kit's pad in place of a note; it ends by itself.
     *  `level`: 0 to 1, how hard. */
    play(midi, seconds = null, { wait = 0, hit = null, level = 1 } = {}) {
      const way = dead ? null : tones.node();
      if (!way) { tell('There is no sound to be had here.'); return null; }
      tones.resume();
      if (!inst || instAc !== way.ac) { inst = make(); instAc = way.ac; }
      tones.setActive(true); rest();
      if (tones.state().gain === 0) tell('The sound is off, or something else has the speaker.');
      return inst.play(way.ac, way.out, { midi, hit, at: way.ac.currentTime + wait, long: seconds || (hit ? null : HOLD_MAX_S), level });
    },
    set: (name, value) => { inst?.set?.(name, value); },
    rewire, sounding: () => inst?.sounding() || 0, state: () => tones.state(),
    hush() { rewire(); tones.setActive(false); },
    destroy() { dead = true; clearTimeout(restTimer); rewire(); try { unfollow?.(); } catch { /* gone */ } tones.destroy(); },
  };
}
