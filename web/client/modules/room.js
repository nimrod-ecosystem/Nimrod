// modules/room.js — A ROOM, AS A MODULE: so the room renderer can be tried on the modules page.
//
// Change list rows 2.33, 2.34 and 2.37. The renderer is `../room_scene.js` (Claude Design's rules,
// ported); the rooms are `../room_presets.js`. This file is only the module: settings as data, a
// mount, the verbs, and what a press does when nothing on the page answers it.
//
// *** WHAT IT IS NOT, YET: the room is not the screen here. *** Step 6 Stage R is where a dashboard's
// scene becomes a room and real modules mount in its slots. Here the room is ONE PANEL: its display
// objects (the cabinet, the bookshelf) lift a flat, labelled, empty slot — the place a transport bar
// or the edit menus will go — and its button objects publish the SAME verbs the plain bar's buttons
// will (`system/fullscreen`, `system/settings`) on the bus. Nothing in the kiosk answers those topics
// yet (kiosk.js is Stage R's to wire), so on a page where nobody claims the press:
//   * the flower pot puts THIS PANEL into full screen and out again — the nearest honest meaning of
//     "full screen on/off" for one panel;
//   * the door says, for a moment, where settings open on a real screen. It is a note at the top of
//     the panel that closes itself (never a dialog, never waiting on anybody).
//
// *** THE INVARIANT. *** A room takes no input and asks for none: left alone it is scenery with a
// clock on the wall. The one state a press can open — a lifted panel — goes back by itself after
// "Put a lifted panel back after" (default one minute), unless somebody chose "Never".
//
// *** NOTIFICATIONS. *** The lamp lights and the cat's ears perk up when the wake phrase is heard
// (`speech/listening`, the same event listening_cue.js answers — the on-screen cue still comes; the
// room only adds to it). Anything else can make the room react by publishing `room/notify` with
// `{ event: 'message' | 'call' | 'visitor' | 'timer' | 'wake' | <a custom name>, ms?, text?, cueShown? }`.
// *** THE ON-SCREEN CUE ALWAYS COMES TOO (room-add-ons §6). *** For a `room/notify` the room shows the
// event in words itself (a note at the top of the panel, `room_notify.js` CUES, or `text`) unless the
// publisher says `cueShown: true` — it drew its own, like the listening cue does for the wake phrase.
// WHICH OBJECT DOES WHAT is the room's own list of rules (`../room_notify.js`), stored in this
// instance's state row as `notify` (nothing stored = Design's defaults). `room/reactions` opens the
// editor (`../room_notify_editor.js`) inside the room; while it is open, room/next, room/prev,
// room/select and room/back drive it, and it closes by itself after "Put a lifted panel back after".
//
// *** NIMROD, THE HELP BUTTON (room-add-ons §2; Mike, room_as_home §7.1.2). *** Pressing the room's
// cat explains whatever was picked last — the object the scan landed on or the pointer rested on —
// or, with nothing picked, the room itself (`../cat_help.js`). He is out of the way of the thing he
// explains, and the room's own sleeping cat steps away while he talks. Petting him is the stroke
// (a pointer drawn across him) or holding the switch on him (`room/hold`); with "Cat help" off in
// his settings, a plain press pets him as it always did. WHY PRESS = HELP AND NOT A ROOM SETTING
// "pressing Nimrod: explains / pets": that setting would be a second switch for the same choice
// "Cat help: on/off" already makes, and two switches for one thing is how they end up disagreeing.

//
// *** THE SECOND PASS (row 2.37 items 4, 6, 7, 11, 13). *** All settings on the pieces that exist:
//   the window    shows the weather in a pane and opens the weather when pressed; your AI can visit
//                 (`room/visit` { text, src? }), never at night unless "any time" was chosen
//   the bookshelf is a library: each book a module, pressed = that module opens (`system/module`)
//   the desk, sofa, armchair and bed zoom into their area, with Back first and a return by itself
//   any animal    can be petted: the cat purrs (a setting); "Pet Nimrod" is also in his help bubble, so
//                 one switch can pet him — press him, then Pet — without a hold binding
//   zoom on focus stays this module's "Grow what the cursor is on" (off by default); the screen-wide
//                 version for panels is `../zoom_focus.js`.

import { registerModule, offeredManifests } from '../module.js';
import { normalizeField, fieldValue } from '../settings_fields.js';
import { mountRoomScene, RENDER_DEFAULTS, OBJECT_DEFAULTS, DEFAULT_BOOKS, MAX_BOOKS, moduleLabel, CLOSEUP_PARTS } from '../room_scene.js';
import { listPresets, presetRecipe, DEFAULT_PRESET } from '../room_presets.js';
import { generateRoom, nextSeed, ROOM_TYPES } from '../room_generate.js';   // (note GO, 2026-11-26) a room made from the pieces' facts

// (note GO, 2026-11-26) "Which room" can be a MADE room: `made:<type>`, drawn by room_generate.js from the row's
// `madeSeed`. "Make another bedroom" (this panel's menu row) moves the seed on, so the same screen keeps its room until
// somebody asks for another, and every screen with the same seed shows the same room.
export const MADE_BEDROOM = 'made:bedroom';
// (2026-11-26, later) Every kind room_generate.js can make: a bedroom, a living room, a study.
const madeName = (type) => String(ROOM_TYPES[type]?.label || type).toLowerCase();
const MADE_ROOMS = Object.keys(ROOM_TYPES).map((type) => ({ value: `made:${type}`,
  label: `A ${madeName(type)} made for you (the menu has “Make another ${madeName(type)}”)` }));
const madeType = (preset) => (typeof preset === 'string' && preset.startsWith('made:') ? preset.slice(5) : null);
const seedOf = (row) => ((Number(row?.madeSeed) >>> 0) || 1);
/** The recipe "Which room" stands for: a preset's, or a made room's from the row's seed. */
export function recipeFor(cfg, row = {}) {
  const type = madeType(cfg.preset);
  if (type) { try { return generateRoom({ type, seed: seedOf(row) }).recipe; } catch { /* an unknown type: the default */ } }
  return presetRecipe(type ? DEFAULT_PRESET : cfg.preset);
}
import { LISTENING_TOPIC } from '../input_speech.js';
import { WANTS_TO_SAY_TOPIC } from '../wants_to_say.js';   // (row 2.290) the "I have something to say" signal
import { playMotif, themeOf } from '../motif.js';               // (row 2.309) "Their theme" as a rule's sound
import { mountCatHelp } from '../cat_help.js';
import { readRules, objectsIn, cueFor, playSound } from '../room_notify.js';
import { mountNotifyEditor } from '../room_notify_editor.js';
import { flashLimit } from '../flash_limit.js';
import { toggleFullscreen } from '../fullscreen.js';   // the one way in and out (2026-12-11)
import { createRoomThings, mountThing } from '../room_things.js';
import { shortSoundLevel } from '../audio_bus.js';
import { LOOKS, LOOK_DEFAULT, normalizeLooks, LOOK_FIELD, builtActions } from '../brick_builds.js';

// Every default argued (Rule 1), and every one of them a setting:
//   preset 'theRoom'   the room whose furniture carries the controls: it is the one that shows what
//                      this renderer is FOR (objects that are buttons, displays that lift). Design's
//                      four starter rooms are one press away.
//   light 'auto'       Design's rule 5: follow the real clock. Fixed day/evening/night for anybody
//                      who wants the look without the change (a night owl, a screen in a dark room).
//   labels 'always'    Design: an object's meaning is never only its picture. "When pointed at" is
//                      for somebody who finds the chips busy and can point.
//   motion 'gentle'    the same ladder, words and default as `scene` and `wallpaper`.
//   liftReturnMs 60000 the invariant's way out (room_scene.js RENDER_DEFAULTS says why a minute).
//   zoom 'off'         Design (room-add-ons §1): zoom on focus is off by default, 1.1–1.5×.
//   signWords ''       empty keeps each room's own words; anything typed goes on every sign in it.
//   showSlots false    an editing aid (Design's "Show slot sizes"), not something a room shows.
// The second pass (every one on Mike's list, for and against):
//   shelf 'library'    Mike's own words for the bookshelf (§7.2.4) are newer than the prototype's "edit
//                      menus on the shelf", and the edit menus are not a module yet (the shelf lifted an
//                      EMPTY slot). "As the room has it" keeps the prototype's shelf.
//   books 'screen'     the modules on this screen (asked of the kiosk), else a few common ones.
//   windowShows 'weather'  the weather sits in one pane when the weather module has any; with no weather
//                      module or no place set, the window is exactly the view it was. Sends nothing.
//   windowPress 'weather'  pressing the window opens the weather (Mike: "Click the window for the
//                      weather"). Against: one more stop in the scan; "Nothing" removes it.
//   aiVisits 'news'    Design's middle choice: only when something has something to say, never at night.
//   closeups 'on'      desks, sofas, armchairs and beds zoom in (Mike, §7.2.13). Against: more stops in
//                      the scan for a switch user; "Off" removes them.
//   closeupReturnMs 120000  room_scene.js RENDER_DEFAULTS says why two minutes.
//   petSound true      room_scene.js RENDER_DEFAULTS says why: it answers the person's own press.
//   motionRate 'light' how often the room's always-on decoration is redrawn (room_scene.js createMotionClock):
//                      'light' = 6 a second (20 for falling leaves), measured on the bench Pi at ~0.4 cores
//                      against ~1.4 before; every slow thing steps by under a pixel, so it looks the same.
//                      'smooth' = 12 (30): finer steps, about double the work. 'full' = every frame, the
//                      old way (~1.4-2 cores on a Pi 400). Advanced: nobody should have to think about it.
export const MOTION_RATES = Object.freeze({
  light: { motionFps: 6, travelFps: 20 },
  smooth: { motionFps: 12, travelFps: 30 },
  full: { motionFps: 0, travelFps: 30 },
});
export const DEFAULTS = Object.freeze({
  preset: DEFAULT_PRESET, light: 'auto', labels: 'always', motion: 'gentle',
  liftReturnMs: RENDER_DEFAULTS.liftReturnMs, zoom: 'off', signWords: '', showSlots: false,
  shelf: OBJECT_DEFAULTS.shelf, books: 'screen', bookList: '', windowShows: OBJECT_DEFAULTS.windowShows,
  windowPress: OBJECT_DEFAULTS.windowPress,
  aiVisits: RENDER_DEFAULTS.aiVisits, closeups: OBJECT_DEFAULTS.closeups, closeupReturnMs: RENDER_DEFAULTS.closeupReturnMs,
  petSound: RENDER_DEFAULTS.petSound, motionRate: 'light',
});

export const SETTINGS = [
  { key: 'preset', label: 'Which room', kind: 'choice', default: DEFAULTS.preset, level: 'essential',
    options: [...listPresets(), ...MADE_ROOMS] },
  { key: 'light', label: 'Light', kind: 'choice', default: DEFAULTS.light, level: 'essential',
    options: [
      { value: 'auto', label: 'Follows the clock' },
      { value: 'day', label: 'Day' },
      { value: 'evening', label: 'Evening' },
      { value: 'night', label: 'Night' },
    ] },
  { key: 'labels', label: 'Labels on objects', kind: 'choice', default: DEFAULTS.labels, level: 'essential',
    options: [
      { value: 'always', label: 'Always' },
      { value: 'pointed', label: 'When pointed at' },
    ] },
  { key: 'signWords', label: 'Words on the signs', kind: 'text', default: DEFAULTS.signWords, level: 'standard',
    placeholder: 'The room’s own words', maxLength: 40 },
  { key: 'motion', label: 'Movement', kind: 'choice', default: DEFAULTS.motion, level: 'standard',
    options: [
      { value: 'gentle', label: 'gentle — the usual movement' },
      { value: 'calm', label: 'calm — slower' },
      { value: 'still', label: 'still — no movement at all' },
    ] },
  { key: 'motionRate', label: 'How smoothly it moves', kind: 'choice', default: DEFAULTS.motionRate, level: 'advanced',
    help: 'A smoother setting redraws the room more often. That is more work for a small computer.',
    options: [
      { value: 'light', label: 'Light on the computer (looks the same)' },
      { value: 'smooth', label: 'Smoother (about twice the work)' },
      { value: 'full', label: 'As often as the screen can (the most work)' },
    ] },
  { key: 'liftReturnMs', label: 'Put a panel lifted out of the furniture back after', kind: 'choice', default: DEFAULTS.liftReturnMs,
    level: 'standard',
    options: [
      { value: 30000, label: '30 seconds' },
      { value: 60000, label: '1 minute' },
      { value: 120000, label: '2 minutes' },
      { value: 0, label: 'Never (put it back yourself)' },
    ] },
  { key: 'zoom', label: 'Grow what the cursor is on', kind: 'choice', default: DEFAULTS.zoom, level: 'standard',
    options: [
      { value: 'off', label: 'Off' },
      { value: '1.1', label: 'A little (1.1×)' },
      { value: '1.25', label: 'Some (1.25×)' },
      { value: '1.5', label: 'A lot (1.5×)' },
    ] },
  { key: 'showSlots', label: 'Show the size of each space in the furniture', kind: 'toggle', default: DEFAULTS.showSlots, level: 'advanced',
    onLabel: 'Shown', offLabel: 'Hidden' },
  // ---- the second pass ----
  { key: 'shelf', label: 'The bookshelf', kind: 'choice', default: DEFAULTS.shelf, level: 'standard',
    help: 'A library. Each book is a module, such as Photos or Clock. Pressing a book opens it.',
    options: [
      { value: 'library', label: 'A library of modules' },
      { value: 'recipe', label: 'As the room has it' },
    ] },
  { key: 'books', label: 'Books on the shelf', kind: 'choice', default: DEFAULTS.books, level: 'standard',
    options: [
      { value: 'screen', label: 'This screen’s modules' },
      { value: 'few', label: 'A few common ones' },
      { value: 'named', label: 'The ones named below' },
    ] },
  { key: 'bookList', label: 'Name the books', kind: 'text', default: DEFAULTS.bookList, level: 'advanced',
    placeholder: 'Photos, Clock, Weather', maxLength: 300,
    help: 'The names of modules, separated by commas. Used when "Books on the shelf" is "The ones named below".' },
  { key: 'windowShows', label: 'The window shows', kind: 'choice', default: DEFAULTS.windowShows, level: 'standard',
    help: 'The weather comes from the Weather module, once it has a place set. The room sends nothing itself.',
    options: [
      { value: 'weather', label: 'The view and the weather' },
      { value: 'view', label: 'Just the view' },
    ] },
  { key: 'windowPress', label: 'Pressing the window', kind: 'choice', default: DEFAULTS.windowPress, level: 'standard',
    options: [
      { value: 'weather', label: 'Opens the weather' },
      { value: 'sounds', label: 'Opens the weather sounds' },
      { value: 'nothing', label: 'Does nothing' },
    ] },
  { key: 'aiVisits', label: 'Your assistant visits the window', kind: 'choice', default: DEFAULTS.aiVisits, level: 'standard',
    options: [
      { value: 'never', label: 'Never' },
      { value: 'news', label: 'When it has news (not at night)' },
      { value: 'anytime', label: 'When it has news, night too' },
    ] },
  { key: 'closeups', label: 'Look closer at a desk or sofa', kind: 'choice', default: DEFAULTS.closeups, level: 'standard',
    options: [
      { value: 'on', label: 'On: pressing one zooms in' },
      { value: 'off', label: 'Off' },
    ] },
  { key: 'closeupReturnMs', label: 'Go back to the whole room after', kind: 'choice', default: DEFAULTS.closeupReturnMs,
    level: 'standard',
    options: [
      { value: 30000, label: '30 seconds' },
      { value: 60000, label: '1 minute' },
      { value: 120000, label: '2 minutes' },
      { value: 300000, label: '5 minutes' },
      { value: 0, label: 'Never (press Back yourself)' },
    ] },
  { key: 'petSound', label: 'Sound when an animal is petted', kind: 'toggle', default: DEFAULTS.petSound, level: 'standard',
    onLabel: 'On', offLabel: 'Off' },
];

/** "Photos, weather, AAC board" -> module types, matched by type or by title. Unknown names dropped. */
export function booksFromList(text = '', manifests = null) {
  let all = manifests;
  if (!all) { try { all = offeredManifests(); } catch { all = []; } }
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const out = [];
  for (const raw of String(text || '').split(',')) {
    const n = norm(raw);
    if (!n) continue;
    const m = all.find((x) => norm(x.type) === n) || all.find((x) => norm(x.title) === n);
    if (m && !out.includes(m.type)) out.push(m.type);
    if (out.length >= MAX_BOOKS) break;
  }
  return out;
}

const FIELDS = Object.fromEntries(SETTINGS.map(normalizeField).filter(Boolean).map((f) => [f.key, f]));

/** What is in force, read through each declaration — the same reading the settings menu does. */
export function configFrom(row = {}) {
  const cfg = {};
  for (const f of Object.values(FIELDS)) cfg[f.key] = fieldValue(f, row || {});
  for (const k of ['preset', 'light', 'labels', 'motion', 'motionRate', 'zoom', 'shelf', 'books', 'windowShows', 'windowPress', 'aiVisits', 'closeups']) {
    if (!FIELDS[k].options.some((x) => x.value === cfg[k])) cfg[k] = DEFAULTS[k];
  }
  for (const k of ['liftReturnMs', 'closeupReturnMs']) {
    if (!FIELDS[k].options.some((x) => x.value === cfg[k])) cfg[k] = DEFAULTS[k];
  }
  cfg.signWords = String(cfg.signWords ?? '').slice(0, 40);
  cfg.bookList = String(cfg.bookList ?? '').slice(0, 300);
  cfg.showSlots = !!cfg.showSlots;
  cfg.petSound = !!cfg.petSound;
  // Per piece, not a row of the ⚙ menu: { objectId: 'bricks' | 'drawn' }, set on the piece in edit mode.
  cfg.looks = normalizeLooks(row?.looks);
  return cfg;
}

// *** A PIECE BUILT FROM NIMROD BRICKS (brick_builds.js): its Look, and the way into its bricks. *** The Look is
// stored per piece in this row's `looks` (the room has no per-object storage of its own, and the preset is not
// this module's to change). "Open its bricks" opens the bricks page filtered to that build's parts, with
// counts -- the honest "go into it" while the site has no 3D renderer: a real brick editor needs one, and that
// is Mike's decision (three.js), not this file's. The row and the action are brick_builds.js's (a dashboard's own
// room offers the same ones); re-exported here for whoever imported them from this module.
export { LOOK_FIELD };
/** The edit-mode target for a piece with a build: its rows plus Look, written to the right places. */
export function builtTarget(o, { keys = [], read = () => ({}), write = () => {} } = {}) {
  const b = o?.build;
  if (!b) return null;
  const fields = [LOOK_FIELD, ...keys.map((k) => SETTINGS.find((s) => s.key === k)).filter(Boolean)];
  return {
    id: o.id, label: o.name, el: o.el, also: o.also || [], fields,
    values: () => { const row = read() || {}; return { ...row, look: normalizeLooks(row.looks)[o.id] || o.look || LOOK_DEFAULT }; },
    set: (patch = {}) => {
      const { look, ...rest } = patch;
      if (look !== undefined && LOOKS.includes(look)) write({ looks: { ...normalizeLooks((read() || {}).looks), [o.id]: look } });
      if (Object.keys(rest).length) write(rest);
    },
    actions: builtActions(b),
  };
}

// *** EDIT MODE: WHICH OF THIS MODULE'S OWN ROWS BELONG TO WHICH OBJECT (edit_mode.js, 2026-10-02). ***
// Mike: "click on a button or piece of furniture ... and have access to any options for it." The room
// MODULE has no per-object storage (its objects come from a preset), so an object's options are the rows
// above that are ABOUT it -- the same rows, written to the same state row, as the ⚙ menu's. Nothing new is
// declared. An object none of them is about (a plant) honestly has nothing to set. A press on the walls or
// the floor chooses the whole room, whose options are every row above.
export function objectKeys(o = {}) {
  const keys = [];
  const add = (...ks) => { for (const k of ks) if (!keys.includes(k)) keys.push(k); };
  if (o.part === 'bookshelf' || o.role === 'library') add('shelf', 'books', 'bookList');
  if (o.window) add('windowShows', 'windowPress', 'aiVisits');
  if (CLOSEUP_PARTS.includes(o.part)) add('closeups', 'closeupReturnMs');
  if (o.animal) add('petSound');
  if (o.kind === 'sign') add('signWords');
  if (o.role === 'display') add('liftReturnMs', 'showSlots');
  // Anything that takes a press carries a label and can grow under the cursor: those two rows are about it.
  if (o.role && o.role !== 'pet') add('labels', 'zoom');
  return keys;
}

/** The books the renderer is given: null = ask the screen (then a few common ones). */
export function booksOption(cfg) {
  if (cfg.books === 'few') return DEFAULT_BOOKS.slice();
  if (cfg.books === 'named') { const named = booksFromList(cfg.bookList); return named.length ? named : DEFAULT_BOOKS.slice(); }
  return null;
}

// What the renderer is told, from what the settings say.
const renderOpts = (cfg) => ({
  light: cfg.light, labels: cfg.labels, motion: cfg.motion, liftReturnMs: cfg.liftReturnMs,
  zoom: cfg.zoom === 'off' ? null : Number(cfg.zoom), signWords: cfg.signWords, showSlots: cfg.showSlots,
  shelf: cfg.shelf, books: booksOption(cfg), windowShows: cfg.windowShows,
  windowPress: cfg.windowPress === 'nothing' ? 'recipe' : cfg.windowPress, aiVisits: cfg.aiVisits,
  closeups: cfg.closeups, closeupReturnMs: cfg.closeupReturnMs, petSound: cfg.petSound, looks: cfg.looks || {},
  ...(MOTION_RATES[cfg.motionRate] || MOTION_RATES.light),
});

/** The edit-mode target for a piece that holds a module: the module's own rows first, then the room's rows about the piece. */
export function thingTarget(o, rows, { keys = [], read = () => ({}), write = () => {} } = {}) {
  if (!rows) return null;
  return { id: o.id, label: o.name, el: o.el, also: o.also || [],
    fields: [...rows.fields, ...keys.map((k) => SETTINGS.find((s) => s.key === k)).filter(Boolean)],
    values: () => ({ ...(read() || {}), ...rows.values() }),
    set: (patch = {}) => { rows.set(patch); const mine = Object.fromEntries(Object.entries(patch).filter(([k]) => !k.startsWith('thing.'))); if (Object.keys(mine).length) write(mine); } };
}

registerModule(
  { type: 'room', title: 'Room', core: 'new',
    // `none`: the room, its art, its clock and its window's scene need no server, no files of the
    // person's and no network — the same answer `scene` gives. The frames' two sample pictures
    // are bundled with the site like the rest of it.
    dependsOn: 'none', importance: 'optional',
    description: 'A room you can look into: furniture, a window onto a live scene, a clock and a '
      + 'calendar on the wall. Its furniture can hold the screen’s controls.',
    settings: SETTINGS },
  (ctx) => {
    const { mount, state } = ctx;
    let cfg = configFrom({});
    let scene = null;
    let madeSeedShown = 1;     // the seed of the made room on show (note GO)
    let help = null;
    let host = null;
    let torn = false;
    // The modules held by this room's pieces (room_things.js): their rows are named after this panel's.
    const things = createRoomThings({ owner: ctx.instanceId || 'room', mount: (def, box) => mountThing(ctx, { ...def, box }) });
    let editor = null;          // the reactions editor, while it is open
    let editorIdle = null;
    const offs = [];
    const setT = typeof ctx.setTimer === 'function' ? ctx.setTimer : (fn, ms) => setTimeout(fn, ms);
    const clearT = typeof ctx.clearTimer === 'function' ? ctx.clearTimer : (id) => clearTimeout(id);

    // The room's notification rules, from its state row: null = Design's defaults.
    const rulesFrom = (row) => { const { rules, custom } = readRules(row || {}); return custom ? rules : null; };

    // ---- the reactions editor ----------------------------------------------------------------
    // THE INVARIANT'S WAY OUT, the same one a lifted panel has: nobody touching it for "Put a lifted
    // panel back after" closes it (0 = never, the person's own choice there already).
    function armEditor() {
      if (editorIdle != null) { clearT(editorIdle); editorIdle = null; }
      if (editor && cfg.liftReturnMs > 0) editorIdle = setT(() => { editorIdle = null; closeEditor(); }, cfg.liftReturnMs);
    }
    function closeEditor() {
      if (editorIdle != null) { clearT(editorIdle); editorIdle = null; }
      editor?.destroy();
      editor = null;
      return true;
    }
    function openEditor() {
      if (torn || !host || !scene) return null;
      if (editor) { armEditor(); return editor; }
      const row = state?.get?.() || {};
      editor = mountNotifyEditor(host, {
        rules: readRules(row).rules,
        objects: objectsIn(scene.recipe()),
        onChange: (rules) => { armEditor(); try { state?.set?.({ notify: rules }); } catch (err) { console.error('room: save rules', err); } },
        onTest: (rule) => {
          armEditor();
          scene?.testRule(rule);
          // The cue comes with the test too: a test shows exactly what the real thing will.
          scene?.toast(`Test: ${cueFor(rule)}`);
        },
        onDone: () => closeEditor(),
      });
      for (const ev of ['pointerdown', 'keydown']) editor?.el.addEventListener(ev, armEditor);
      armEditor();
      return editor;
    }
    function onSound(name, info = {}) {
      const level = shortSoundLevel(ctx.audio);
      // (row 2.309) "Their theme": the theme of whoever the event is about (motif.js), through the audio bus as a sound
      // effect; with nobody named, the event's own made theme.
      if (name === 'theme') {
        const who = typeof info?.who === 'string' && info.who.trim() ? info.who.trim() : String(info?.event || 'room');
        playMotif(themeOf({ name: who }), { bus: ctx.audio || null, owner: ctx.instanceId || null })
          .catch?.((err) => console.error('room: a theme', err));
        return;
      }
      playSound(name, { level });
    }

    // A press nobody on the page answered. See the header for why each of these is the honest one.
    function onUnclaimed(action, info = {}) {
      const { api } = info || {};
      if (torn) return;
      if (action === 'fullscreen.toggle') {
        // (2026-12-11) fullscreen.js, the one way in and out. The room's button means "the room fills the screen", so in
        // the browser's own full screen it still puts the room over the page (not `whole`).
        toggleFullscreen(mount, { doc: mount.ownerDocument }).then((r) => {
          if (r && r.entered === false && !r.ok && r.reason !== 'none') api?.toast('Full screen is not available here.');
        });
        return;
      }
      if (action === 'settings.open') { api?.toast('On a screen, this door opens Settings.'); return; }
      // Row 2.38: an object that opens another dashboard, pressed where nothing can swap the screen.
      if (action === 'dashboard.open') { api?.toast('On a screen, this opens another dashboard.'); return; }
      if (action === 'module.open') {
        const { module } = info || {};
        // The window's weather: what the room already knows says itself, even with no Weather panel here.
        if (module === 'weather') {
          const w = api?.weather?.();
          api?.toast(w?.spoken ? `Now: ${w.spoken}` : 'Add the Weather module to this screen and set a place, and the weather shows here.');
          return;
        }
        api?.toast(`${moduleLabel(module)} is not on this screen. Add it, and this book opens it.`);
        return;
      }
      api?.toast('Nothing here answers that yet.');
    }

    function apply(row) {
      const next = configFrom(row || {});
      const seed = seedOf(row);
      const presetChanged = next.preset !== cfg.preset || (madeType(next.preset) && seed !== madeSeedShown);
      cfg = next;
      if (!scene) return;
      if (presetChanged) { scene.setRecipe(recipeFor(cfg, row || {})); madeSeedShown = seed; }
      scene.setOptions(renderOpts(cfg));
      // The rules ride on the room as placed here, not on the preset: a new room keeps them.
      scene.setNotify(rulesFrom(row));
    }

    return {
      // For a test: the renderer, so a suite can look at what it drew without re-deriving it.
      __scene: () => scene,
      __things: () => things,
      __editor: () => editor,
      // The reactions editor, for a host that offers it (a settings row, an edit window).
      openReactions: () => openEditor(),
      // (note GO, 2026-11-26) This panel's own menu rows: a made bedroom, and another one of whatever kind is made (the
      // other kinds are in "Which room": one row here, so the switch walk is as long as it was).
      menuItems: () => {
        const row = state?.get?.() || {};
        const type = madeType(cfg.preset);
        const made = !!type && !!ROOM_TYPES[type];
        return [made
          ? { kind: 'item', id: 'room-make-another', label: `Make another ${madeName(type)}`, hint: 'the same pieces, placed again',
            run: () => state?.set?.({ madeSeed: nextSeed(seedOf(row)) }) }
          : { kind: 'item', id: 'room-make', label: 'Make a bedroom', hint: 'a bedroom made from the room’s pieces, the way a real one is',
            run: () => state?.set?.({ preset: MADE_BEDROOM, madeSeed: nextSeed(Date.now() >>> 0) }) }];
      },
      // EDIT MODE (edit_mode.js): each object, chosen by a press on it, with the rows about it (`objectKeys`).
      // No `whole` target: a press on the walls or the floor chooses the panel, i.e. every row of the room's.
      editTargets: () => {
        let objs = [];
        try { objs = scene?.objectEls?.() || []; } catch { objs = []; }
        const read = () => state?.get?.() || {};
        const write = (patch) => state?.set?.(patch);
        return objs.map((o) => thingTarget(o, things.rows(o.id), { keys: objectKeys(o), read, write })
          || builtTarget(o, { keys: objectKeys(o), read, write })
          || { id: o.id, label: o.name, el: o.el, also: o.also || [], keys: objectKeys(o) });
      },
      init() {
        mount.innerHTML = '';
        host = document.createElement('div');
        host.className = 'room-mod';
        host.setAttribute('data-room-mod', '');
        host.style.cssText = 'position:relative;width:100%;height:100%;min-height:120px;overflow:hidden';
        mount.append(host);
        cfg = configFrom(state?.get?.() || {});
        // Nimrod's help. Draws nothing until he is pressed (cat_help.js), so mounting it is free.
        help = mountCatHelp(host, {
          output: ctx.output || null,
          screen: 'room',
          onShow: () => scene?.catAway(true),
          onClose: () => scene?.catAway(false),
        });
        // Press Nimrod: help. The bubble also offers "Pet Nimrod", so ONE switch can pet him (press him,
        // then Pet) without a hold binding; a pointer can still stroke him, a held switch still pets.
        const onCatPress = ({ id, selected }) => !!help?.explain(selected || { kind: 'screen', screen: 'room' }, {
          actions: [{ id: 'pet', label: 'Pet Nimrod', run: () => scene?.pet(id) }],
        });
        // The screen's flash limit (flash_limit.js): a getter, so a changed setting reaches the pressed-object
        // flash, the reactions and the window's scene without a remount.
        madeSeedShown = seedOf(state?.get?.() || {});
        scene = mountRoomScene(host, recipeFor(cfg, state?.get?.() || {}), { ...renderOpts(cfg), bus: ctx.bus, onUnclaimed, onCatPress, onSound,
          onBuilt: (api) => things.sync(api), onLift: (e) => things.lift(e),
          flashLimit: () => flashLimit(ctx) });
        scene.setNotify(rulesFrom(state?.get?.() || {}));
        const sub = state?.subscribe?.((row) => apply(row));
        if (typeof sub === 'function') offs.push(sub);
        // THE VERBS. `next`/`prev` walk the room's objects in Design's scan order, `select` presses
        // the one the cursor is on, `back` puts a lifted panel back. Through `ctx.bus`, so each also
        // answers on this instance's own scoped alias (bus.js `scope`). While the reactions editor
        // is open, they drive it instead (its first stop, and `back`, is Done).
        const drive = (inEditor, inRoom) => () => { if (editor) { armEditor(); inEditor(editor); } else inRoom(); };
        ctx.bus?.subscribe?.('room/next', drive((e) => e.next(), () => scene?.focusNext()));
        ctx.bus?.subscribe?.('room/prev', drive((e) => e.prev(), () => scene?.focusPrev()));
        ctx.bus?.subscribe?.('room/select', drive((e) => e.select(), () => scene?.select()));
        ctx.bus?.subscribe?.('room/back', drive(() => closeEditor(), () => scene?.back()));
        ctx.bus?.subscribe?.('room/reactions', () => openEditor());
        // Holding the switch on an animal pets it (room-add-ons §9). Whatever turns a held switch
        // into a verb (input_longpress.js) publishes this; a press on Nimrod is his help instead.
        ctx.bus?.subscribe?.('room/hold', () => scene?.hold());
        // Your AI at the window (row 2.37 item 4): { text, label?, src?, ms? }. The setting decides.
        ctx.bus?.subscribe?.('room/visit', (p) => { scene?.visit(p && typeof p === 'object' ? p : { text: String(p || '') }); });
        // Objects react alongside the on-screen cue, never instead of it.
        ctx.bus?.subscribe?.(LISTENING_TOPIC, (p) => {
          if (!scene) return;
          if (p && p.on) scene.notify('wake', { ms: Number(p.ms) > 0 ? Math.min(30000, Number(p.ms) + 2000) : undefined });
          else scene.clearReactions();
        });
        // (row 2.290) "I have something to say" (wants_to_say.js): the room's objects react while it is up, beside the
        // pill (the cue is shown there, so no toast here); it ends when the signal does. With no rule of its own in this
        // room, it is the WAKE PHRASE'S reactions (Design's defaults: the lamp lights, the cat's ears perk), so Design's
        // five defaults stay Design's; a person who adds a "Wants to say something" rule gets that one instead.
        ctx.bus?.subscribe?.(WANTS_TO_SAY_TOPIC, (p) => {
          if (!scene) return;
          if (!(p && p.on)) { scene.clearReactions(); return; }
          let own = false;
          try { own = readRules(state?.get?.() || {}).rules.some((r) => r && r.on === 'wants-to-say'); } catch { own = false; }
          scene.notify(own ? 'wants-to-say' : 'wake', {});
        });
        ctx.bus?.subscribe?.('room/notify', (p) => {
          const event = typeof p === 'string' ? p : p?.event;
          if (!scene || !event) return;
          scene.notify(event, { ...(Number(p?.ms) > 0 ? { ms: Number(p.ms) } : {}), ...(typeof p?.who === 'string' && p.who ? { who: p.who } : {}) });
          // The cue ALWAYS comes too — even when no object in this room reacts to it.
          if (!p?.cueShown) {
            const known = ['wake', 'message', 'call', 'visitor', 'timer', 'wants-to-say'].includes(event);
            const text = typeof p?.text === 'string' && p.text.trim() ? p.text.trim()
              : cueFor(known ? event : { on: 'custom', name: event });
            scene.toast(text, Number(p?.ms) > 0 ? Math.min(30000, Number(p.ms)) : undefined);
          }
        });
      },
      onResize() { scene?.fit(); },
      // Parked while covered, like `scene`: nothing moves behind something else, and nothing is drawn.
      // `paused` (not 'still'): the room keeps its moving drawings and simply holds them, so coming back
      // is instant and does not rebuild the cat or the window.
      onHide() { scene?.setOptions({ paused: true }); things.hide(true); },
      onShow() { scene?.setOptions({ paused: false }); things.hide(false); },
      destroy() {
        torn = true;
        while (offs.length) { try { offs.pop()(); } catch { /* gone */ } }
        closeEditor();
        help?.destroy();
        help = null;
        things.destroy();
        scene?.destroy();
        scene = null;
        mount.innerHTML = '';
        host = null;
      },
    };
  },
);
