// dial_menu.js — THE DIAL'S MENU, AS DATA (notes GY, HB 1; rows 2.347, 2.348). Turn the knob to move, press to choose,
// "back" to go up. The same few words every switch already speaks (`next`, `prev`, `select`, `back`), so the Dial is a
// scanning device as well as a remote, and anything that sends those words can drive it.
//
// *** THE MENU IS DATA, NOT FIRMWARE. *** Mike's parents, in his order (DIAL_MENU, Design's note 83): clock, thermostat,
// lights, music, computers, AI, Scenes, give me suggestions. What each one does lives here, on the site, so a new entry
// or a changed action needs no reflash. The physical Dial (an M5Stack Dial, ESP32-S3) only has to send its turns and
// presses and show the screen it is given.
//
// WHAT THE FIRMWARE HAS TO DO: (a) send `next`/`prev` per detent and `select` per press over Wi-Fi: COMPILED 2026-12-04,
// not yet flashed (firmware/dial_wifi, on firmware/nimrod_device; the screen's brain is dial_host.js); (b) show the screen:
// not built. The screens are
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
//   * Scenes (row 2.422): the person's scenes; press one, then one of its things (it shows on the screen and is said),
//     then, for a dashboard of several, which module; a selected module has its own ring (`moduleRing`).
//   * Computers, Give me suggestions: not built yet; each says what it is waiting for. Never a dead end:
//     press or back always returns to the menu.
// AGAINST showing entries that do nothing yet: a menu of promises. FOR: it is Mike's menu, in his order, and an entry
// that says what it needs is how he finds out what is left. Hiding one is a setting (`hide` on the module).

import { DIAL_MENU } from './dial_screens.js';
import { verbTopic, MODULE_VERBS } from './actions.js';

export const DIAL_WORDS = Object.freeze(['next', 'prev', 'select', 'back']);
// (row 2.422) THE SCREEN'S DIAL BRAIN (dial_host.js) and the panels that show it: a panel asks (`dial/ask`), the brain
// answers and redraws with its face (`dial/face` { svg, at, state }), and a panel tells it its settings (`dial/config`).
export const DIAL_ASK_TOPIC = 'dial/ask';
export const DIAL_FACE_TOPIC = 'dial/face';
export const DIAL_CONFIG_TOPIC = 'dial/config';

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
 * EVERY RING ENDS IN "BACK" AND, SINCE ROW 2.422, "HOME": the Dial's knob may only press, so a press must always have a
 * way out (DIAL_BACK, DIAL_HOME below).
 */
export const DIAL_QUIET = Object.freeze({ id: 'quiet', label: 'Quiet' });
export const DIAL_BOARD = Object.freeze({ id: 'board', label: 'Board' });
/**
 * (row 2.422; Mike, 2026-12-04: "Every menu on the dial should have back and home options at the end.") Back goes up one
 * level, Home to the top menu. ARGUED, for a ring one level down, where the two go to the same place: FOR leaving Home
 * out there, one turn fewer (the dashboard picker's own rule, dashboard_picker.js). FOR both everywhere, and it wins:
 * Mike's words were "every menu", and the two are always the last two, in the same order, so a hand that has learned
 * "turn left twice from the start is Home" is never wrong. [Code's call, on Mike's list.]
 */
export const DIAL_BACK = Object.freeze({ id: 'up', label: 'Back', icon: 'back' });
export const DIAL_HOME = Object.freeze({ id: 'home', label: 'Home', icon: 'home' });
const ENDS = [DIAL_BACK, DIAL_HOME];
export const MUSIC_RING = Object.freeze([
  { id: 'playpause', label: 'Play or pause', icon: 'play' }, { id: 'next-song', label: 'Next song', icon: 'nextsong' },
  { id: 'prev-song', label: 'Previous song', icon: 'prevsong' }, { id: 'volume', label: 'Volume', icon: 'volume' },
  ...ENDS,
]);

// ---- (row 2.422) SCENES: a scene, then the thing in it, then the module's own ring ---------------------------------
//
// Mike: "after you select a scene on the dial, you use the dial to select a dashboard. If there are multiple modules on
// the dashboard, you use the dial to select which one, otherwise it selects the only module on the dashboard." And for a
// selected module, its own ring, "basically like the options on the transport bar": for the music player Playlist,
// play/pause, previous song, next song, back, home; "That's how it should be for modules where applicable like youtube,
// photos, did you know, etc."
//
// THE SCENES COME IN RESOLVED (dial_host.js makes them from the person's `scenes` row): [{ id, name, items: [{ name,
// action: { topic, payload }, modules: [{ id, type, name }] | null }] }]. A module item's one module is the box it opens
// in (`voice:<type>`, voice_open.js); a dashboard item's are its panels.
//
// A MODULE'S RING IS MADE FROM WHAT IT ALREADY ANSWERS (actions.js MODULE_VERBS), so nothing new is taught to a module,
// and each press is addressed to that one panel (`topic#instanceId`, bus.js), not to whatever the switch is on.

/** A module's spoken words for previous and next, where "previous" alone would not say what moves. */
const STEP_WORDS = {
  music: ['Previous song', 'Next song'], youtube: ['Previous video', 'Next video'], photos: ['Previous picture', 'Next picture'],
  personal: ['Previous message', 'Next message'], didyouknow: ['Previous one', 'Next one'], board: [null, 'Next card'],
  lessons: ['Previous slide', 'Next slide'],
};
const SELECT_WORDS = { didyouknow: 'Read it aloud', board: 'Say it', brain_games: 'Press', timeline: 'Read it', songofday: 'Play or stop' };
/** Modules whose ring has the screen's volume (the same Volume as the Music entry's). */
export const VOLUME_TYPES = Object.freeze(['music', 'youtube', 'personal', 'lessons']);
/** Modules whose ring has a Playlist entry: the person's favourites, the default first (row 2.423). */
export const PLAYLIST_TYPES = Object.freeze(['music']);

/**
 * A selected module's ring: [{ id, label, icon, topic? }], ending in Back and Home. `verbs`: that type's MODULE_VERBS
 * row ({ next: 'photos/next', ... }). PURE.
 */
export function moduleRing(type, verbs = {}) {
  const v = verbs && typeof verbs === 'object' ? verbs : {};
  const out = [];
  if (PLAYLIST_TYPES.includes(type)) out.push({ id: 'playlist', label: 'Playlist', icon: 'suggest' });
  if (v.play && v.pause) out.push({ id: 'playpause', label: 'Play or pause', icon: 'play' });
  const [pw, nw] = STEP_WORDS[type] || [];
  // Music's songs: the track verbs (the Music entry's own), not `music/next`, which moves through its list.
  if (type === 'music') {
    out.push({ id: 'm-prev', label: pw, icon: 'prevsong', topic: 'music/track-prev' });
    out.push({ id: 'm-next', label: nw, icon: 'nextsong', topic: 'music/track-next' });
  } else {
    if (v.prev) out.push({ id: 'm-prev', label: pw || 'Previous', icon: 'prevsong', topic: v.prev });
    if (v.next) out.push({ id: 'm-next', label: nw || 'Next', icon: 'nextsong', topic: v.next });
  }
  if (v.select && type !== 'music') out.push({ id: 'm-select', label: SELECT_WORDS[type] || 'Press', icon: 'play', topic: v.select });
  if (VOLUME_TYPES.includes(type)) out.push({ id: 'volume', label: 'Volume', icon: 'volume' });
  return [...out, ...ENDS];
}

/** The ring of scenes, of one scene's things, and of a dashboard's modules: each ends in Back and Home. PURE. */
export function scenesRing(scenes = []) {
  return [...(scenes || []).map((s, i) => ({ id: `scene:${i}`, label: s.name, icon: 'scenes' })), ...ENDS];
}
export function sceneRing(scene) {
  return [...((scene && scene.items) || []).map((it, i) => ({ id: `item:${i}`, label: it.name, icon: 'scenes' })), ...ENDS];
}
export function modsRing(mods = []) {
  return [...(mods || []).map((m, i) => ({ id: `mod:${i}`, label: m.name, icon: 'suggest' })), ...ENDS];
}
/** What Playlist says when the Music panel has no favourites (or there is no Music panel to ask). */
export const DIAL_PLAYLIST_WAITING = Object.freeze(['No playlists yet:', 'add one on the', 'Media page']);
export const MUSIC_PLAY = 'music/play';   // music_favourites.js MUSIC_PLAY_TOPIC, written out so this file stays pure
/**
 * (row 2.423) The Playlist ring: the person's favourites, the default one marked, then Back and Home. pl: what the
 * screen's Music panel answers (music/here { names, default }). PURE.
 */
export function playlistRing(pl = null) {
  const names = Array.isArray(pl?.names) ? pl.names : [];
  return [...names.map((n, i) => ({ id: `pl:${i}`, name: n, label: n === pl?.default ? `${n} (default)` : n, icon: 'suggest' })), ...ENDS];
}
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

/**
 * (Mike, 2026-12-12, row 2.568: "Maybe have it as a sub menu under: Notifications - send.") NOTIFICATIONS, after Quiet:
 * Send, and under Send "Ask about do not disturb" (`dnd/ask-start`, dnd.js DND_ACTIONS, written out so this file stays
 * pure): the screen asks the person's people, as the spoken "ask about do not disturb" does. Two presses below the
 * menu, so a stray turn and press never asks anybody. Send is a level of its own so more kinds of sending (a message
 * to a group) have a place to go without moving this one.
 * AGAINST: a ninth entry on a knob Mike set to eight. FOR: he asked for it there; it can be hidden like any entry
 * ("Notifications" in the panel's hide list).
 */
export const DIAL_NOTIFY = Object.freeze({ id: 'notify', label: 'Notifications', icon: 'notify' });
export const DND_ASK_START_TOPIC = 'dnd/ask-start';
export const DND_ASK_LABEL = 'Ask about do not disturb';
export const notifyRing = () => [{ id: 'send', label: 'Send', icon: 'notify' }, ...ENDS];
export const notifySendRing = () => [{ id: 'dnd-ask', label: DND_ASK_LABEL, icon: 'quiet' }, ...ENDS];

/** What waits behind each entry that is not built: its title and the lines it shows. */
export const DIAL_WAITING = Object.freeze({
  thermostat: ['Needs Home Assistant', 'set up for this home'],
  lights: ['Needs Home Assistant', 'set up for this home'],
  computers: ['Not built yet:', 'choose a screen to control'],
  ai: ['Needs the device team', 'on this computer'],
  scenes: ['No scenes yet:', 'make one on the', 'Scenes page'],
  suggest: ['Not built yet:', 'ideas for right now'],
});

// `scene` / `item`: which scene and which of its things (row 2.422); `mods`: the chosen dashboard's modules, when it has
// several; `mod`: the selected module { id, type, name }; `modPlaying`: what its Play or pause last asked for.
export const DIAL_START = Object.freeze({ at: 'menu', index: 0, sub: 0, inner: null, playing: false, quiet: false, dnd: false,
  scene: null, item: null, mods: null, mod: null, modPlaying: true, psub: 0 });
/** The levels under Scenes (and Notifications' Send): not entries of the top menu. */
const SCENE_LEVELS = new Set(['scene', 'mods', 'module']);
const NOTIFY_LEVELS = new Set(['notify-send']);

/** The menu as the knob shows it: Quiet named "End do not disturb" while one is on. PURE. */
export function dialMenuShown(menu = DIAL_MENU, state = null) {
  return state?.dnd === true ? menu.map((m) => (m.id === DIAL_QUIET.id ? { ...m, label: DND_END_LABEL } : m)) : menu;
}

/** The ring for her board shortcuts: each card named, then Back and Home. `cards`: [{ id, label }]. PURE. */
export function boardRing(cards = []) {
  return [...cards.map((c) => ({ id: `card:${c.id}`, card: c.id, label: c.label, icon: 'suggest' })), ...ENDS];
}

/** The menu a screen shows: Mike's eight without the entries `hide` names, then Quiet, Notifications, then Board when it
 *  has cards. Never empty: hiding everything shows the clock. PURE. */
export function dialMenu(hide = [], { boardCards = [] } = {}) {
  const off = new Set((Array.isArray(hide) ? hide : []).map(String));
  const left = [...DIAL_MENU, DIAL_QUIET, DIAL_NOTIFY, ...(boardCards.length ? [DIAL_BOARD] : [])].filter((m) => !off.has(m.id));
  return left.length ? left : DIAL_MENU.filter((m) => m.id === 'clock');
}

/** A state as the reducer keeps it, every value checked. PURE. */
export function dialState(s, menu = DIAL_MENU) {
  const n = menu.length;
  const index = Number.isInteger(s?.index) ? ((s.index % n) + n) % n : 0;
  const at = s?.at === 'menu' || menu.some((m) => m.id === s?.at) || SCENE_LEVELS.has(s?.at) || NOTIFY_LEVELS.has(s?.at) ? s.at : 'menu';
  const int = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
  const mod = s?.mod && typeof s.mod === 'object' && typeof s.mod.id === 'string' && typeof s.mod.type === 'string'
    ? { id: s.mod.id, type: s.mod.type, name: String(s.mod.name || s.mod.type) } : null;
  return { at, index, sub: Number.isInteger(s?.sub) && s.sub >= 0 ? s.sub : 0,
    inner: s?.inner === 'volume' || s?.inner === 'playlist' ? s.inner : null,
    playing: s?.playing === true, quiet: s?.quiet === true, dnd: s?.dnd === true,
    scene: int(s?.scene), item: int(s?.item), mods: Array.isArray(s?.mods) ? s.mods : null, mod, modPlaying: s?.modPlaying !== false,
    psub: int(s?.psub) ?? 0 };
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
export function dialStep(state, word, { menu = DIAL_MENU, cards = [], scenes = [], verbs = MODULE_VERBS, playlists = null } = {}) {
  const s = dialState(state, menu);
  const actions = [];
  if (!DIAL_WORDS.includes(word)) return { state: s, actions };
  const leave = () => { s.at = 'menu'; s.sub = 0; s.inner = null; s.scene = null; s.item = null; s.mods = null; s.mod = null; };
  const spin = (n) => { s.sub = turn(s.sub, word === 'next' ? 1 : -1, n); };
  // ---- (row 2.422) Scenes, a scene, a dashboard's modules, a module ----
  if (s.at === 'scenes') {
    const ring = scenesRing(scenes);
    if (word === 'next' || word === 'prev') { spin(ring.length); return { state: s, actions }; }
    const it = ring[s.sub % ring.length];
    if (word === 'back' || it.id === 'up' || it.id === 'home') { leave(); return { state: s, actions }; }
    s.at = 'scene'; s.scene = Number(it.id.slice(6)); s.sub = 0;
    actions.push({ say: it.label });
    return { state: s, actions };
  }
  const sceneNow = s.scene != null ? (scenes || [])[s.scene] : null;
  if (SCENE_LEVELS.has(s.at) && !sceneNow) { leave(); return { state: s, actions }; }   // the scene went away
  if (s.at === 'scene') {
    const ring = sceneRing(sceneNow);
    if (word === 'next' || word === 'prev') { spin(ring.length); return { state: s, actions }; }
    const it = ring[s.sub % ring.length];
    if (it.id === 'home') { leave(); return { state: s, actions }; }
    if (word === 'back' || it.id === 'up') { s.at = 'scenes'; s.sub = s.scene; s.scene = null; s.item = null; return { state: s, actions }; }
    const i = Number(it.id.slice(5));
    const thing = sceneNow.items[i];
    if (thing?.action) actions.push({ topic: thing.action.topic, payload: { ...thing.action.payload, source: 'dial' } });
    // A module item is said by the screen as it opens ("Opening Words."); a dashboard is said here.
    if (thing?.action?.topic !== 'speech/open') actions.push({ say: thing?.name || '' });
    s.item = i;
    const mods = Array.isArray(thing?.modules) ? thing.modules : [];
    if (mods.length > 1) { s.at = 'mods'; s.mods = mods; s.sub = 0; }
    else if (mods.length === 1) { s.at = 'module'; s.mods = null; s.mod = mods[0]; s.sub = 0; s.modPlaying = true; }
    return { state: s, actions };
  }
  if (s.at === 'mods') {
    const ring = modsRing(s.mods || []);
    if (word === 'next' || word === 'prev') { spin(ring.length); return { state: s, actions }; }
    const it = ring[s.sub % ring.length];
    if (it.id === 'home') { leave(); return { state: s, actions }; }
    if (word === 'back' || it.id === 'up') { s.at = 'scene'; s.sub = s.item ?? 0; s.mods = null; return { state: s, actions }; }
    s.mod = (s.mods || [])[Number(it.id.slice(4))] || null;
    if (s.mod) { s.at = 'module'; s.sub = 0; s.modPlaying = true; actions.push({ say: s.mod.name }); }
    return { state: s, actions };
  }
  if (s.at === 'module') {
    const m = s.mod;
    if (!m) { s.at = 'scene'; s.sub = s.item ?? 0; return { state: s, actions }; }
    if (s.inner === 'volume') {
      if (word === 'next') actions.push(say(verbTopic('volume-up')));
      else if (word === 'prev') actions.push(say(verbTopic('volume-down')));
      else s.inner = null;
      return { state: s, actions };
    }
    if (s.inner === 'playlist') {
      // (row 2.423) Turn to a playlist, press: that Music panel plays it. Back: its ring; Home: the top menu.
      const ring = playlistRing(playlists);
      if (word === 'next' || word === 'prev') { s.psub = turn(s.psub, word === 'next' ? 1 : -1, ring.length); return { state: s, actions }; }
      const it = ring[s.psub % ring.length];
      if (it.id === 'home') { leave(); return { state: s, actions }; }
      if (word !== 'back' && it.name) { actions.push(say(`${MUSIC_PLAY}#${m.id}`, { name: it.name })); s.modPlaying = true; }
      s.inner = null;
      return { state: s, actions };
    }
    const ring = moduleRing(m.type, verbs?.[m.type]);
    if (word === 'next' || word === 'prev') { spin(ring.length); return { state: s, actions }; }
    const it = ring[s.sub % ring.length];
    const up = () => {
      if (s.mods && s.mods.length > 1) { s.at = 'mods'; s.sub = Math.max(0, s.mods.findIndex((x) => x.id === m.id)); }
      else { s.at = 'scene'; s.sub = s.item ?? 0; s.mods = null; }
      s.mod = null; s.inner = null;
    };
    if (it.id === 'home') { leave(); return { state: s, actions }; }
    if (word === 'back' || it.id === 'up') { up(); return { state: s, actions }; }
    const v = verbs?.[m.type] || {};
    const to = (topic) => `${topic}#${m.id}`;
    if (it.id === 'playpause') { actions.push(say(to(s.modPlaying ? v.pause : v.play))); s.modPlaying = !s.modPlaying; }
    else if (it.topic) actions.push(say(to(it.topic)));
    else if (it.id === 'volume') s.inner = 'volume';
    else if (it.id === 'playlist') {
      s.inner = 'playlist';
      const names = Array.isArray(playlists?.names) ? playlists.names : [];
      s.psub = Math.max(0, names.indexOf(playlists?.default));   // on the default
    }
    return { state: s, actions };
  }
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
  // (row 2.568) Notifications: Send; under it, Ask about do not disturb.
  if (s.at === 'notify' || s.at === 'notify-send') {
    const ring = s.at === 'notify' ? notifyRing() : notifySendRing();
    if (word === 'next' || word === 'prev') { spin(ring.length); return { state: s, actions }; }
    const it = ring[s.sub % ring.length];
    if (it.id === 'home' || (word === 'back' && s.at === 'notify') || (it.id === 'up' && s.at === 'notify')) { leave(); return { state: s, actions }; }
    if (word === 'back' || it.id === 'up') { s.at = 'notify'; s.sub = 0; return { state: s, actions }; }
    if (it.id === 'send') { s.at = 'notify-send'; s.sub = 0; return { state: s, actions }; }
    if (it.id === 'dnd-ask') { actions.push(say(DND_ASK_START_TOPIC)); actions.push({ say: 'Asking about do not disturb' }); }
    return { state: s, actions };
  }
  if (s.at === 'board') {
    const ring = boardRing(cards);
    if (word === 'next' || word === 'prev') { s.sub = turn(s.sub, word === 'next' ? 1 : -1, ring.length); return { state: s, actions }; }
    const item = ring[s.sub % ring.length];
    if (word === 'back' || item.id === 'up' || item.id === 'home') leave();
    else actions.push(say(BOARD_PICK, { id: item.card }));
    return { state: s, actions };
  }
  if (word === 'select' || word === 'back') leave();
  return { state: s, actions };
}
