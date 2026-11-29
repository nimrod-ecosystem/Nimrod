// dial_menu.js — THE DIAL'S MENU, AS DATA (notes GY, HB 1; rows 2.347, 2.348). Turn the knob to move, press to choose,
// "back" to go up. The same few words every switch already speaks (`next`, `prev`, `select`, `back`), so the Dial is a
// scanning device as well as a remote, and anything that sends those words can drive it.
//
// *** THE MENU IS DATA, NOT FIRMWARE. *** Mike's parents, in his order (DIAL_MENU, Design's note 83): clock, thermostat,
// lights, music, computers, AI, Scenes, give me suggestions. What each one does lives here, on the site, so a new entry
// or a changed action needs no reflash. The physical Dial (an M5Stack Dial, ESP32-S3) only has to send its turns and
// presses and show the screen it is given.
//
// WHAT THE FIRMWARE THEN HAS TO DO, PROPOSED, NOT BUILT (the device is not in hand): (a) send `next`/`prev` per detent
// and `select` per press over Wi-Fi, the way the AtomS3R sends its button today; (b) show the screen. The screens are
// SVG (dial_screens.js). The ESP32 is unlikely to draw SVG itself (Design's note, inferred), so the likely shape is the
// page drawing the SVG onto a 240 by 240 canvas and sending the pixels; Code's guess, to be measured with the device.
//
// THE PURE PART: `dialStep(state, word)` is the whole behaviour, `{ state, actions }`, with no page, no bus and no clock,
// so the suite can walk it and the firmware could one day run the same table. `actions` are `{ topic, payload }` for the
// screen's bus; the module publishes them.
//
// WHAT EACH ENTRY DOES TODAY:
//   * Clock: shows the time. Press or back: the menu.
//   * Music: turn for the next or previous song, press to pause or play, back for the menu. It sends the music panel's
//     own verbs (`music/track-next`, `music/track-prev`, `music/pause`, `music/resume`), so it works on any screen with a
//     Music panel; with none, nothing answers and nothing plays. The Dial cannot see whether music is playing, so
//     "Playing" and "Paused" are what it last asked for.
//   * Thermostat, Lights: need Home Assistant (row 2.125). Until a screen has it, they say so, in words.
//   * AI (2026-11-28): the device team's stations and how far each has got (team_office.js), where the page was told the
//     team's address; otherwise it says it needs the team.
//   * Computers, Scenes, Give me suggestions: not built yet; each says what it is waiting for. Never a dead end:
//     press or back always returns to the menu.
// AGAINST showing entries that do nothing yet: a menu of promises. FOR: it is Mike's menu, in his order, and an entry
// that says what it needs is how he finds out what is left. Hiding one is a setting (`hide` on the module).

import { DIAL_MENU } from './dial_screens.js';
import { verbTopic } from './actions.js';

export const DIAL_WORDS = Object.freeze(['next', 'prev', 'select', 'back']);

/**
 * (note HB 3, 2026-11-28) CHAT'S EXTRA ENTRIES, EACH OFF UNTIL CHOSEN, after Mike's own. Only those with something on the
 * site to drive are here: Volume turns the whole screen's volume (master_volume.js answers `verb/volume-up` and
 * `verb/volume-down` whatever has focus). Quiet mode, timers and intercom wait until there is something for them to move;
 * "who is home" is a privacy question first (answers to GX-HD, HB 1).
 */
export const DIAL_EXTRAS = Object.freeze([{ id: 'volume', label: 'Volume' }]);

/** What waits behind each entry that is not built: its title and the lines it shows. */
export const DIAL_WAITING = Object.freeze({
  thermostat: ['Needs Home Assistant', 'set up for this home'],
  lights: ['Needs Home Assistant', 'set up for this home'],
  computers: ['Not built yet:', 'choose a screen to control'],
  ai: ['Needs the device team', 'on this computer'],
  scenes: ['Not built yet:', 'lights, music and a screen', 'together'],
  suggest: ['Not built yet:', 'ideas for right now'],
});

export const DIAL_START = Object.freeze({ at: 'menu', index: 0, playing: false });

/** The menu a screen shows: Mike's, without the entries `hide` names, then the extras chosen. Never empty: hiding everything
 *  shows the clock. PURE. */
export function dialMenu(hide = [], extras = []) {
  const off = new Set((Array.isArray(hide) ? hide : []).map(String));
  const on = new Set((Array.isArray(extras) ? extras : []).map(String));
  const left = [...DIAL_MENU.filter((m) => !off.has(m.id)), ...DIAL_EXTRAS.filter((m) => on.has(m.id))];
  return left.length ? left : DIAL_MENU.filter((m) => m.id === 'clock');
}

/** A state as the reducer keeps it, every value checked. PURE. */
export function dialState(s, menu = DIAL_MENU) {
  const n = menu.length;
  const index = Number.isInteger(s?.index) ? ((s.index % n) + n) % n : 0;
  const at = s?.at === 'menu' || menu.some((m) => m.id === s?.at) ? s.at : 'menu';
  return { at, index, playing: s?.playing === true };
}

/**
 * One word from the knob: `{ state, actions }`. `menu` is the menu in force (dialMenu). PURE.
 *   menu    next/prev turn the ring (wrapping); select opens the entry; back stays.
 *   music   next/prev change the song; select pauses or plays; back returns to the menu.
 *   others  select or back return to the menu; turning does nothing.
 */
export function dialStep(state, word, { menu = DIAL_MENU } = {}) {
  const s = dialState(state, menu);
  const actions = [];
  if (!DIAL_WORDS.includes(word)) return { state: s, actions };
  if (s.at === 'menu') {
    if (word === 'next') s.index = (s.index + 1) % menu.length;
    else if (word === 'prev') s.index = (s.index - 1 + menu.length) % menu.length;
    else if (word === 'select') s.at = menu[s.index].id;
    return { state: s, actions };
  }
  if (s.at === 'music') {
    if (word === 'next') actions.push({ topic: 'music/track-next', payload: { source: 'dial' } });
    else if (word === 'prev') actions.push({ topic: 'music/track-prev', payload: { source: 'dial' } });
    else if (word === 'select') {
      actions.push({ topic: s.playing ? 'music/pause' : 'music/resume', payload: { source: 'dial' } });
      s.playing = !s.playing;
    } else s.at = 'menu';
    return { state: s, actions };
  }
  if (s.at === 'volume') {
    if (word === 'next') actions.push({ topic: verbTopic('volume-up'), payload: { source: 'dial' } });
    else if (word === 'prev') actions.push({ topic: verbTopic('volume-down'), payload: { source: 'dial' } });
    else s.at = 'menu';
    return { state: s, actions };
  }
  if (word === 'select' || word === 'back') s.at = 'menu';
  return { state: s, actions };
}
