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
 * (notes HB 3 and HF 1, 2026-11-28) MIKE'S REVISIONS TO CHAT'S EXTRAS:
 *   * QUIET MODE IN: an entry after his eight. A press turns the screen's Hush on or off (`shell/hush`, the bar's own Hush,
 *     the same one), and it shows which it is now (the shell says on `shell/state`). Turning leaves it.
 *   * "WHO'S HOME" OUT.
 *   * VOLUME UNDER MUSIC (no longer an entry of its own): Music is a small ring of its own (play or pause, next song,
 *     previous song, volume, back), and in Volume turning moves the whole screen's volume (master_volume.js).
 *   * THE TEAM'S STATUS UNDER AI: built (team_office.js).
 *   * HER OWN BOARD SHORTCUTS, AN OPTION, OFF BY DEFAULT: cards named in the panel's settings make a "Board" entry, a ring of
 *     those cards; a press says the card exactly as touching it on the board does (`board/pick` by its id).
 *   * NOT YET: timers (under Clock; nothing on the site to set one), and calling or intercom to a room (the Dial has no
 *     microphone, so it must start the intercom on the room's speaker device: that device's part is not built).
 * EVERY RING ENDS IN "BACK": the Dial's knob may only press, so a press must always have a way out.
 */
export const DIAL_QUIET = Object.freeze({ id: 'quiet', label: 'Quiet' });
export const DIAL_BOARD = Object.freeze({ id: 'board', label: 'Board' });
export const MUSIC_RING = Object.freeze([
  { id: 'playpause', label: 'Play or pause', icon: 'play' }, { id: 'next-song', label: 'Next song', icon: 'nextsong' },
  { id: 'prev-song', label: 'Previous song', icon: 'prevsong' }, { id: 'volume', label: 'Volume', icon: 'volume' },
  { id: 'up', label: 'Back', icon: 'back' },
]);
export const HUSH_TOPIC = 'shell/hush';        // shell_verbs.js SHELL_HUSH, written out so this file stays pure
export const BOARD_PICK = 'board/pick';        // actions.js BOARD_PICK_TOPIC
/**
 * (Mike, 2026-11-30: "yes to the Dial") WHILE ANYBODY'S DO NOT DISTURB IS ON, QUIET READS "End do not disturb", and a
 * press there ends it (`dnd/end`, dnd.js DND_ACTIONS, written out here so this file stays pure; the screen ends every
 * Do not disturb it shows, as the spoken "end do not disturb" does). "On" here is any phase but off: counting down,
 * paused or on, since End ends each of them. Still two presses from the menu, one to open the entry and one to end it,
 * so a stray press does not end it. The screen tells the Dial on `dnd/state` { active } (dnd_host.js via kiosk.js).
 * AGAINST: the Dial loses its Hush while a Do not disturb is on. FOR: Mike asked for it, and a room in Do not disturb
 * is already quiet; Hush comes back the moment it ends.
 */
export const DND_END_TOPIC = 'dnd/end';
export const DND_END_LABEL = 'End do not disturb';

/** What waits behind each entry that is not built: its title and the lines it shows. */
export const DIAL_WAITING = Object.freeze({
  thermostat: ['Needs Home Assistant', 'set up for this home'],
  lights: ['Needs Home Assistant', 'set up for this home'],
  computers: ['Not built yet:', 'choose a screen to control'],
  ai: ['Needs the device team', 'on this computer'],
  scenes: ['Not built yet:', 'lights, music and a screen', 'together'],
  suggest: ['Not built yet:', 'ideas for right now'],
});

export const DIAL_START = Object.freeze({ at: 'menu', index: 0, sub: 0, inner: null, playing: false, quiet: false, dnd: false });

/** The menu as the knob shows it: Quiet named "End do not disturb" while one is on. PURE. */
export function dialMenuShown(menu = DIAL_MENU, state = null) {
  return state?.dnd === true ? menu.map((m) => (m.id === DIAL_QUIET.id ? { ...m, label: DND_END_LABEL } : m)) : menu;
}

/** The ring for her board shortcuts: each card named, then Back. `cards`: [{ id, label }]. PURE. */
export function boardRing(cards = []) {
  return [...cards.map((c) => ({ id: `card:${c.id}`, card: c.id, label: c.label, icon: 'suggest' })), { id: 'up', label: 'Back', icon: 'back' }];
}

/** The menu a screen shows: Mike's eight without the entries `hide` names, then Quiet, then Board when it has cards. Never
 *  empty: hiding everything shows the clock. PURE. */
export function dialMenu(hide = [], { boardCards = [] } = {}) {
  const off = new Set((Array.isArray(hide) ? hide : []).map(String));
  const left = [...DIAL_MENU, DIAL_QUIET, ...(boardCards.length ? [DIAL_BOARD] : [])].filter((m) => !off.has(m.id));
  return left.length ? left : DIAL_MENU.filter((m) => m.id === 'clock');
}

/** A state as the reducer keeps it, every value checked. PURE. */
export function dialState(s, menu = DIAL_MENU) {
  const n = menu.length;
  const index = Number.isInteger(s?.index) ? ((s.index % n) + n) % n : 0;
  const at = s?.at === 'menu' || menu.some((m) => m.id === s?.at) ? s.at : 'menu';
  return { at, index, sub: Number.isInteger(s?.sub) && s.sub >= 0 ? s.sub : 0, inner: s?.inner === 'volume' ? 'volume' : null,
    playing: s?.playing === true, quiet: s?.quiet === true, dnd: s?.dnd === true };
}

const say = (topic, payload = {}) => ({ topic, payload: { source: 'dial', ...payload } });
const turn = (i, d, n) => ((i + d) % n + n) % n;

/**
 * One word from the knob: `{ state, actions }`. `menu` is the menu in force (dialMenu); `cards` her board shortcuts. PURE.
 *   menu    next/prev turn the ring (wrapping); select opens the entry; back stays.
 *   music   a ring of its own; select plays or pauses, changes the song, opens Volume, or goes back; in Volume, turning
 *           moves the screen's volume and select or back return to the ring.
 *   quiet   select turns Hush on or off (ends Do not disturb instead while one is on); turning or back leaves.
 *   board   a ring of her cards; select says the card; Back (or back) leaves.
 *   others  select or back return to the menu; turning does nothing.
 */
export function dialStep(state, word, { menu = DIAL_MENU, cards = [] } = {}) {
  const s = dialState(state, menu);
  const actions = [];
  if (!DIAL_WORDS.includes(word)) return { state: s, actions };
  const leave = () => { s.at = 'menu'; s.sub = 0; s.inner = null; };
  if (s.at === 'menu') {
    if (word === 'next') s.index = turn(s.index, 1, menu.length);
    else if (word === 'prev') s.index = turn(s.index, -1, menu.length);
    else if (word === 'select') { s.at = menu[s.index].id; s.sub = 0; s.inner = null; }
    return { state: s, actions };
  }
  if (s.at === 'music') {
    if (s.inner === 'volume') {
      if (word === 'next') actions.push(say(verbTopic('volume-up')));
      else if (word === 'prev') actions.push(say(verbTopic('volume-down')));
      else s.inner = null;
      return { state: s, actions };
    }
    if (word === 'next' || word === 'prev') { s.sub = turn(s.sub, word === 'next' ? 1 : -1, MUSIC_RING.length); return { state: s, actions }; }
    if (word === 'back') { leave(); return { state: s, actions }; }
    const item = MUSIC_RING[s.sub % MUSIC_RING.length].id;
    if (item === 'playpause') { actions.push(say(s.playing ? 'music/pause' : 'music/resume')); s.playing = !s.playing; }
    else if (item === 'next-song') actions.push(say('music/track-next'));
    else if (item === 'prev-song') actions.push(say('music/track-prev'));
    else if (item === 'volume') s.inner = 'volume';
    else leave();
    return { state: s, actions };
  }
  if (s.at === 'quiet') {
    // While a Do not disturb is on, the press ends it instead (above); the screen's `dnd/state` confirms it.
    if (word === 'select' && s.dnd) { actions.push(say(DND_END_TOPIC)); s.dnd = false; }
    else if (word === 'select') { actions.push(say(HUSH_TOPIC)); s.quiet = !s.quiet; } else leave();
    return { state: s, actions };
  }
  if (s.at === 'board') {
    const ring = boardRing(cards);
    if (word === 'next' || word === 'prev') { s.sub = turn(s.sub, word === 'next' ? 1 : -1, ring.length); return { state: s, actions }; }
    const item = ring[s.sub % ring.length];
    if (word === 'back' || item.id === 'up') leave();
    else actions.push(say(BOARD_PICK, { id: item.card }));
    return { state: s, actions };
  }
  if (word === 'select' || word === 'back') leave();
  return { state: s, actions };
}
