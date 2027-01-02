// dashboards.js — THE READY-MADE DASHBOARDS (row 2.34), AS DATA; how one is made the first time a
// person picks it; and a person's dashboards as spoken routes ("computer please go to my room").
//
// Mike, 2026-09-30: *"We should just have multiple prebuilt dashboards. The room being one. Another
// being just a very basic like the original Nimrod theme. Another being like what we currently have
// before rooms. The 2d with options for transparency and live backgrounds. Maybe have a dashboard
// select part in the transport bar where you can jump between them."*
//
// *** OFFERED, NOT FORCED (Code's recommendation on row 2.34, question 2; no answer came, so it is the
// default). *** Nobody is given three dashboards they did not ask for. The picker (dashboard_picker.js,
// opened from the bar's Home button) offers each ready-made one that this person has not made yet
// ("+ Room"); picking it -- by a press, a switch or by voice -- makes it, once, and goes there.
//   FOR made-at-first-sign-in: everything is one press away from the first minute, with nothing to
//     wait for. AGAINST, and it wins: three screens appear in somebody's Dashboards list that they did
//     not make, each with panels that start (a YouTube schedule, a word game) on a screen they never
//     opened -- and "who made these?" is a question the product should never make anybody ask.
//
// *** A PLAIN COPY, NOT A PREFAB (the prefab question stays open, §setting-scope-prefabs). *** Making
// one copies the record below into an ordinary screen: its own modules, its own settings doc, its own
// layout. Changing this file later changes the ready-made one OFFERED, never one somebody already made.
//
// *** EACH CARRIES ITS OWN THEME (row 2.34 chat note (a); step 6 R3). *** On the dashboard path (Stage
// 4) the theme -- and since this change the panel backgrounds -- follow the dashboard that is showing.
// On today's path a swap keeps the boot screen's (kiosk.js `showScreen`: "only the arrangement is
// documented as belonging to the incoming screen"); see the report on Mike's list.
//
// WHAT IS STAMPED. A made dashboard's settings doc carries `prebuilt: '<key>'` (written FIRST, right
// after the screen is created), `prebuiltRefs` (each module's id as it is made) and `prebuiltDone: true`
// (written LAST, with the layout and the theme). So the maker is re-entrant the way game/game.js is: a
// page closed half-way leaves a stamped, unfinished dashboard that the next pick FINISHES rather than
// making a second one; and a screen somebody happened to NAME "My room" has no stamp and is never adopted.

import { normalizeLayout, PLACED_DEFAULTS, HELPER_SPOT } from './layout.js';
// (row 2.145 step 5d) The site's saved default of a ready-made dashboard (`dashboards`). Already loaded with this file:
// room_presets.js, imported below, imports it -- so no page fetches one more file for it.
import { NIMROD_DEFAULTS, defaultFor } from './nimrod_defaults.js';
import { THEMES, DEFAULT_THEME, DEVICE_THEME, resolveThemeId } from './theme.js';
import { roomPreset, DEFAULT_PRESET as ROOM_DEFAULT_PRESET } from './room_presets.js';
// The 3D room's presets (data only; its renderer is loaded by the arrangement when a dashboard has one).
import { ROOM3D_PRESETS, ROOM3D_DEFAULT_PRESET } from './room3d.js';
import { STARTER_MODULES, isOffered } from './modules_catalog.js';
import { STARTER_SCHEDULE } from './local_store.js';
import { profileSetup } from './game/game.js';
import { PHRASES, ROUTES, spokenTable, normalize, routeAction, phraseControl, SPEECH_DEVICE } from './input_speech.js';
import { SYSTEM_TOPICS } from './actions.js';
import { DASHBOARD_GO_TOPIC as NEST_GO_TOPIC, SCREEN_BACK_TOPIC, SCREEN_HOME_TOPIC } from './dashboard_nest.js';

export const PANEL_SURFACES = Object.freeze(['solid', 'veil', 'clear']);
// The corner clock's corners a record may set (arrangement.js CLOCK_CORNERS; see recordProblems).
export const RECORD_CLOCK_CORNERS = Object.freeze(['off', 'tl', 'tr', 'bl', 'br']);

// The settings-doc keys the maker writes. Exported so a suite, a diagnostic page and Home can read them.
export const PREBUILT_KEY = 'prebuilt';
export const PREBUILT_REFS_KEY = 'prebuiltRefs';
export const PREBUILT_DONE_KEY = 'prebuiltDone';
// The modules a dashboard keeps in place (2026-10-02, the tutorial): their INSTANCE ids, on the dashboard's
// settings doc. A record names them by ref (`locked: ['nimrod', 'settings']`); the maker writes the ids.
// What "locked" means is home_profile.js's to say (`isLocked`, and the Change tray that honours it).
export const LOCKED_KEY = 'locked';
// The pairs a dashboard's panels flip between (kiosk.js QUICK SWAP): { panel id: module type }. A record writes them by ref.
export const QUICK_SWAPS_KEY = 'quickSwaps';
// The panel a dashboard OPENS with being edited (2026-10-02, the builder; edit_mode.js reads it): its
// INSTANCE id, on the dashboard's settings doc. A record names it by ref (`editPanel: 'editing'`). The same
// string as edit_mode.js's own (dashboards_test checks the two agree); not imported, because edit_mode.js
// brings Nimrod's words (cat_help.js) and the settings reader with it, and every page reads this file.
export const EDIT_PANEL_KEY = 'editPanel';

// =====================================================================================================
// THE THREE, AS DATA. Every value below is a starting point (Rule 1), argued, and on Mike's list:
//
// ROOM ("+ Room")
//   scene     the room the room module calls its default (room_presets.js DEFAULT_PRESET, 'theRoom':
//             Design's room-is-the-screen room, whose furniture carries the controls). Design's four
//             other rooms are the same `scene.preset`, one value away.
//   modules   the profile game's own picture and name sign (game/game.js `profileSetup`: an empty
//             classic frame with no words, and Design's name plate with the person's name). Reused, not
//             copied, so the room and the profile cannot start different.
//   where     both hang on the BACK wall, the picture left of the window and the sign high on the right
//             -- x/y are the centre in % of the room, w/h in %. Code's guess: clear of the window
//             (x 50, y 26) and of the furniture below y 55.
//   theme     the default (cream and green). FOR: the room IS the backdrop, and a live theme would draw a
//             second moving world behind it that nobody sees but the Pi pays for (Design's Pi budget:
//             "one live scene"). AGAINST: the bar and the menu are drawn in the theme's colours, and
//             somebody may want them warmer in a room -- the menu's Colours row changes it.
//   panels    'clear': what hangs in the room should read as a thing ON the wall, not a card in front of it.
// BASIC ("+ Basic")
//   Mike: "a very basic like the original Nimrod theme". The default theme (cream and green), solid panels,
//   no live background; photos and a clock side by side (Design's own Basic: "Photos" and "Clock").
// CLASSIC 2D ("+ Classic 2D")
//   Mike: "what we currently have before rooms. The 2d with options for transparency and live
//   backgrounds." Today's starter screen, exactly (modules_catalog.js STARTER_MODULES in the same four-up
//   order local_store.js seeds, with the same YouTube schedule), see-through panels ('veil') over a live
//   background. WHICH live background: 'fall', the one Design's prototype draws behind its Classic 2D and
//   the first in Mike's own list ("fall, winter, castle..."). Guess.
// =====================================================================================================

// =====================================================================================================
// *** THE STARTING POINTS FOR HOME (Mike, 2026-10-02). *** "I'm expecting the home page to be your profile,
// and you add whatever modules you want to make it your own. Maybe actually start with some premade example
// ones that people can edit however they want ... We want: Static 2D like Nimrod theme, live theme's like
// fall, some of the editable rooms/scenes design built, 3d if possible." So the same records are the
// examples Home offers up front (home_profile.js, modules.html): each is made ONCE, on the pick, as a plain
// copy the person then edits -- the same maker, the same stamp, the same "offered, not forced" rule.
//   `kind` says what sort of starting point it is, so Home can say it in words ('static' 2D, a 'live'
//   2D scene, a 'room'). `title` is what Home's card calls it; `label` stays the bar tray's short name.
//   Two more of Design's rooms (guide-and-rooms, 2026-09-29) join The room: the Study (its wall's own
//   module slot holds your photos) and the Fireside attic (night, snow out of the window, your name over
//   the fireplace). Code's picks of Design's five: three rooms that differ (the controls-in-furniture
//   room, a day room with a module slot, a night room), not three of a kind. Living room and Bedroom are
//   one Scene press away on Home. The positions are Code's, clear of each room's own furniture (checked
//   by picture, `run_suite.py --shot`), and the editor moves anything.
//   3D (2026-10-02): a CSS-3D room (room3d.js, scene kind 'room3d'), after the rooms -- see EXAMPLE_ORDER.
// *** THE BAR'S TRAY STILL OFFERS THREE (PREBUILT_ORDER). *** A tray is a scanning surface: five more stops
// is five more presses before "Close" comes round again for somebody with one switch. Home is where the
// choosing happens; every one made is in the tray afterwards like any dashboard. Guess, on Mike's list.
// =====================================================================================================
export const EXAMPLE_KINDS = Object.freeze({
  static: 'Flat and still',
  live: 'Flat, with a moving scene',
  room: 'A room',
  room3d: 'A room in 3D',
});
// *** THE ORDER EVERY LIST OF STARTING POINTS AND SCENES KEEPS (Mike, 2026-10-02): "The still themes like
// Nimrod light should come first: Still, live, rooms, 3d." *** Home's cards (EXAMPLE_ORDER), the bar's tray
// (PREBUILT_ORDER) and the Scene tray (home_profile.js sceneChoices / SCENE_KINDS) all follow it, and the
// suites check each against it (`inKindOrder`).
export const KIND_ORDER = Object.freeze(['static', 'live', 'room', 'room3d']);
/** True when `kinds` never goes back a step in KIND_ORDER (still, then live, then rooms, then 3D). */
export function inKindOrder(kinds) {
  const at = (k) => KIND_ORDER.indexOf(k);
  return (kinds || []).every((k, i, a) => at(k) >= 0 && (i === 0 || at(a[i - 1]) <= at(k)));
}
// The landing dashboard's key: what everyone lands on (home_dashboard.js `openOn`). 2026-10-04 (DECISIONS.md, "The
// landing is a very simple profile page"): "Your people" (`people` below), superseding Start here (2026-10-02), which
// stays one press away ("More") and is a choice of its own under "Open on" (START_KEY).
export const LANDING_KEY = 'people';
export const START_KEY = 'start';
// The two dashboards that can be "where you land" (home_dashboard.js `openOn` 'landing' / 'start').
export const LANDING_KEYS = Object.freeze([LANDING_KEY, START_KEY]);
// Nimrod at the bottom of Your people: an overlay (layout.js `place: 'overlay'`, 9a7d972) in the bottom right-hand
// corner, 36% of the width by 11% of the height, 2% in from the right, its bottom edge at 88.5%. Every number a
// starting point the editor changes (Move / Smaller / Transform). ARGUED: BOTTOM because Mike said "at the bottom";
// RIGHT because that is where a phone puts the thumb that presses it and where a page's own "help" bubble sits;
// 36% x 11% because his face and "Ask Nimrod" must fit side by side on a phone's 375px (about 135px) and it must not
// cover more than one row of a card on a 1280x720 screen; its bottom at 88.5%, not 98%, because on a phone the bar is
// a row along the bottom of the window (about 8% of it) and covered him there (seen at 375x812). NOT in the switch
// lap (`scan: false`, layout.js's overlay default argues it): "Ask Nimrod" is also the last stop on the page itself,
// so a switch reaches him without the overlay taking the lap's first stop. [Guesses, on Mike's list.]
// *** HIDDEN SINCE 2026-12-24 (Mike: "always above your home page, like really big ... in the way of everything"). *** The
// bar's "Ask Nimrod" opens him now (kiosk.js explainHelp); this is where he is if somebody shows him again in the editor.
// The numbers live in layout.js, which also puts away the ones made before (putHelperAway).
export { HELPER_SPOT };

export const ROOM_SPOTS = Object.freeze({
  picture: Object.freeze({ x: 28, y: 30, w: 16, h: 24 }),
  sign: Object.freeze({ x: 74, y: 12, w: 22, h: 10 }),
});
// The Fireside attic: the name over the fireplace (the room's own picture frame is below it at y 24),
// your picture to its left, between the left wall (x 16) and that frame.
export const FIRESIDE_SPOTS = Object.freeze({
  picture: Object.freeze({ x: 27, y: 26, w: 13, h: 19 }),
  sign: Object.freeze({ x: 50, y: 7, w: 22, h: 8 }),
});
export const CLASSIC_THEME = 'fall';

// =====================================================================================================
// *** THE LANDING HOME AND THE TUTORIAL (Mike, 2026-10-02, DECISIONS.md second set, item 3). ***
// "The home dashboard that the site lands on clockwise from top left: pictures, settings (launches on
// themes tab), devices, Nimrod." A quad's slots are TL, TR, BL, BR (STARTER_MODULES' order), so clockwise
// from the top left is TL photos, TR settings, BR devices, BL Nimrod: slots [photos, settings, nimrod,
// devices]. (2026-10-02 evening: the PROFILE replaces the pictures top left -- see the record.) It is the FIRST example (EXAMPLE_ORDER), so it is what a new person's Home shows on the stage,
// TRIED, not made -- "offered, not forced" stands: nothing is made on an account by looking, and one press
// (Make this my Home, or Save on the bar) makes it. Code's guess, on Mike's list:
// the other reading, making it at first sign-in, would put a dashboard on every account that signs in once.
//   settings   the settings PANEL (modules/settings.js), opened on its Theme page (`startPage`).
//   devices    modules/devices.js: every device, and where each one is set up.
//   Nimrod     modules/nimrod.js, saying Mike's words (`intro: 'landing'`).
//   look       (2026-10-07) the DEFAULT look: "Best for this device" and clear panels (argued at `people`).
//              It was the plain Nimrod look, solid: four solid panels read as four things, but Mike's default
//              now is a moving theme where the device can run it, and transparent panels.
//
// "Have there be a special tutorial dashboard you can always go to that has Nimrod and settings locked into
// the bottom two slots." The same four, with Nimrod BL and the settings BR, both LOCKED (`locked`: on the
// dashboard's settings doc, as instance ids). Locked, argued (home_profile.js has the rest): the edit bar
// does not remove, switch or move them while on this dashboard, and says why. NOT a lock with no key: the
// Change tray offers Unlock, one press, because the person who wants the opposite -- somebody who has
// learned the site and wants this dashboard for something else -- has a perfectly good reason, and a lock
// with no way out is the undismissable-gate failure in a smaller coat. The top two were the pictures and
// the devices, Code's pick (the two things a first visit most often sets up). 2026-10-04: the top left
// follows the landing's to the PROFILE (Mike's 2026-10-02 evening ruling moved the landing's; the tutorial's
// pick was ours, so it goes with it, and the guide's "Replace the profile" now lands on the top left here
// too). The top right stays the devices: whether it should be a scoreboard is an open DECIDE on Mike's list.
//   It is in the bar's tray (PREBUILT_ORDER, LAST, so the three before it keep their places and a switch
//   user's habits) and spoken as "tutorial"; it is not one of Home's cards (Nimrod and the ⚙ menu reach it).
// =====================================================================================================
export const PREBUILT_DASHBOARDS = Object.freeze({
  // *** YOUR PEOPLE: THE LANDING (Mike, 2026-10-04). *** "Starting out with a very simple profile page, like facebook
  // or something ... Maybe it can still be a dashboard if it's that simple? And yes, probably keep a Nimrod at the
  // bottom as a helper overlaid on the screen." One panel filling the window (modules/people.js). Nimrod was over it,
  // bottom right (modules/helper.js, HELPER_SPOT), until 2026-12-24: he is a button on the bar now, and that panel is hidden. Not one of Home's cards (EXAMPLE_ORDER): it is where you
  // land, as the tutorial is a place you go.
  // *** ITS LOOK IS THE DEFAULT, NOT A LOOK OF ITS OWN (Mike, 2026-10-07: "I kind of want a live theme to be a
  // default ... for less powerful devices it should be the Nimrod theme"; "The default should be transparent
  // background on panels"). *** "Best for this device" (theme_default.js) and clear panels, here and on Start here
  // and the tutorial, the three places anybody lands. It was the plain Nimrod look, solid ("it is read, not looked
  // at"): AGAINST the change, cards read best on solid panels over a still page - but the cards draw their own
  // surfaces, so a clear panel only shows the page or the scene AROUND them. The ready-made looks (Basic, Photos with
  // a clock, Classic 2D, the rooms, the builder) keep their own: each is the look its name promises.
  // (Made before 2026-10-07, a landing keeps the look it was made with: what is saved is never changed.)
  people: Object.freeze({
    key: 'people', label: 'Your people', name: 'Your people', kind: 'static', title: 'Your people',
    blurb: 'You and the people you keep in touch with. Big buttons call them or leave them a message. Ask Nimrod is on the bar.',
    modules: [
      { ref: 'people', type: 'people' },
      { ref: 'helper', type: 'helper' },
    ],
    layout: {
      preset: 'full', slots: ['people'],
      placed: [{ ref: 'helper', place: 'overlay', ...HELPER_SPOT, scan: false, shown: false }],
    },
    settings: { theme: DEVICE_THEME, panelSurface: 'clear' },
  }),
  // *** PROFILE, NOT PICTURES, TOP LEFT (Mike, 2026-10-02 evening: "Four modules clockwise from top left:
  // Profile (I know I said photos before. Changing it.), settings, Devices, Nimrod/AI.") *** Clockwise from the
  // top left is TL profile, TR settings, BR devices, BL Nimrod: slots [profile, settings, nimrod, devices].
  // The profile panel is stored with NO subject on purpose: modules/profile.js then shows whoever is looking
  // (`defaultSubject`), so the one record serves every person rather than naming one.
  start: Object.freeze({
    key: 'start', label: 'Start', name: 'My Home', kind: 'static', title: 'Start here',
    blurb: 'Four to begin with: your profile, the settings, your devices, and Nimrod, who shows you around.',
    modules: [
      { ref: 'profile', type: 'profile' },
      { ref: 'settings', type: 'settings', state: { startPage: 'sc-theme' } },
      { ref: 'nimrod', type: 'nimrod', state: { intro: 'landing' } },
      { ref: 'devices', type: 'devices' },
    ],
    layout: { preset: 'quad', slots: ['profile', 'settings', 'nimrod', 'devices'] },
    settings: { theme: DEVICE_THEME, panelSurface: 'clear' },   // the default look (see `people` above)
  }),
  tutorial: Object.freeze({
    key: 'tutorial', label: 'Tutorial', name: 'Tutorial', kind: 'static', title: 'The tutorial',
    blurb: 'Nimrod and the settings, always in the bottom two places, with your profile and your devices above.',
    modules: [
      // No subject, as the landing's: modules/profile.js then shows whoever is looking.
      { ref: 'profile', type: 'profile' },
      { ref: 'devices', type: 'devices' },
      { ref: 'nimrod', type: 'nimrod', state: { intro: 'tutorial' } },
      { ref: 'settings', type: 'settings' },
    ],
    layout: { preset: 'quad', slots: ['profile', 'devices', 'nimrod', 'settings'] },
    locked: ['nimrod', 'settings'],
    settings: { theme: DEVICE_THEME, panelSurface: 'clear' },   // the default look (see `people` above)
  }),
  // *** YOUR DATA (Mike, 2026-12-15). *** "An interactive dashboard. Four panels clockwise from top left: Data viz
  // (charts/graphs/etc.), Data manager (sort and filter your data to choose what's being viewed.), Data info (pertinent
  // information about/from the data), Timeline (visual timeline of selected data)." A quad's slots are TL, TR, BL, BR,
  // so clockwise from the top left (TL charts, TR manager, BR info, BL timeline) is slots [charts, manager, timeline,
  // info]. The Charts and Timeline here start on "the data chosen in a Data manager panel" (data_hub.js); each is the
  // ordinary module, so either can be switched back to plays or history in its settings. Any kind of data, not health
  // only: "You never know what you might want to cross reference."
  data: Object.freeze({
    key: 'data', label: 'Your data', name: 'Your data', kind: 'static', title: 'Your data',
    blurb: 'Charts, a chooser, a summary and a timeline of your own tables: test results, medicines, anything with dates. '
      + 'Read from folders on your computer, never sent to the site.',
    modules: [
      { ref: 'charts', type: 'charts', state: { from: 'data' } },
      { ref: 'manager', type: 'datamanager' },
      { ref: 'timeline', type: 'timeline', state: { source: 'data' } },
      { ref: 'info', type: 'datainfo' },
    ],
    layout: { preset: 'quad', slots: ['charts', 'manager', 'timeline', 'info'] },
    settings: { theme: DEVICE_THEME, panelSurface: 'clear' },   // the default look (see `people` above)
  }),
  // *** MED TRACKER (Mike, 2027-01-01; row 2.870): "Is there like a default med tracker dashboard, like we have the default dashboards up top?" ***
  // There was not: "Your data" starts on everything in every table. This is its panels with the one chart large, and with medications and blood
  // pressure picked until somebody picks something else. `start` holds the groups' own ids, never a name from anybody's tables.
  meds: Object.freeze({
    key: 'meds', label: 'Med tracker', name: 'Med tracker', kind: 'static', title: 'Med tracker',
    blurb: 'Every medicine as a bar from its start to its stop, going up and down with the dose, with blood pressure or any test over it. '
      + 'Read from folders on your computer, never sent to the site.',
    modules: [
      { ref: 'charts', type: 'charts', state: { from: 'data', dataShow: 'together' } },
      { ref: 'manager', type: 'datamanager', state: { start: ['meds', 'bp'] } },
      { ref: 'info', type: 'datainfo' },
    ],
    layout: { preset: 'main', slots: ['charts', 'manager', 'info'] },
    settings: { theme: DEVICE_THEME, panelSurface: 'clear' },   // the default look (see `people` above)
  }),
  // *** THROUGH HISTORY (Mike, 2026-12-26; row 2.714). *** "Where one's a timeline, one module is a timeline, another module is a map. The
  // other module is whatever the verse is ... And then, the next module next to it could have any information or other notes about it."
  // They follow one choice (history_hub.js). It starts on everything (Mike, the same evening, having seen it on religion and philosophy: "I
  // would start it out with like the selection module ... default with everything"), so the second panel is the chooser, and swaps with the map.
  history: Object.freeze({
    key: 'history', label: 'Through history', name: 'Through history', kind: 'static', title: 'Through history',
    blurb: 'A discovery, a song, a saying, or a verse, when it was on a timeline, and what else was happening in the world then. '
      + 'Choose what comes up, shuffle, and swap the chooser for a map.',
    modules: [
      { ref: 'history', type: 'history' },
      { ref: 'choose', type: 'history_choose' },
      { ref: 'timeline', type: 'timeline', state: { source: 'history' } },
      { ref: 'notes', type: 'history_notes' },
    ],
    layout: { preset: 'quad', slots: ['history', 'choose', 'timeline', 'notes'] },
    quickSwaps: { choose: 'history_map' },
    settings: { theme: DEVICE_THEME, panelSurface: 'clear' },   // the default look (see `people` above)
  }),
  // *** DID YOU KNOW, WITH ITS MAP AND TIMELINE (Mike, 2026-12-30; row 2.907). *** "Just using that same dashboard, but instead of where it has
  // the Bible verse, have it did you know." Through history's own panels, following the card (`leads`; history_hub.js `lead`). The map and
  // not the chooser in the second place: the card is the choice here. Facts with a date to start with: a third
  // of them have none (287 of 837 on 2026-12-30), and three empty panels beside a card is no way to meet it. Either is a setting.
  facts: Object.freeze({
    key: 'facts', label: 'Did you know', name: 'Did you know', kind: 'static', title: 'Did you know, on a map and a timeline',
    blurb: 'A fact at a time, where it was on a map, when it was on a timeline, and what else was happening in the world then.',
    modules: [
      { ref: 'facts', type: 'didyouknow', state: { show: 'fact', leads: true, onlyDated: true } },
      { ref: 'map', type: 'history_map' },
      { ref: 'timeline', type: 'timeline', state: { source: 'history' } },
      { ref: 'notes', type: 'history_notes' },
    ],
    layout: { preset: 'quad', slots: ['facts', 'map', 'timeline', 'notes'] },
    settings: { theme: DEVICE_THEME, panelSurface: 'clear' },   // the default look (see `people` above)
  }),
  // *** WORD QUESTS (Mike, 2026-12-24). *** The Quests panel and the games it counts, on ONE dashboard, because points are kept with a
  // dashboard: a game on another one would not move these quests. Clockwise from the top left: quests, Word Hands, Trivia, Did you
  // know. Word Hands and not Word Forge in the second place because it is the one he asked for; the others are a Switch module away.
  quests: Object.freeze({
    key: 'quests', label: 'Word quests', name: 'Word quests', kind: 'static', title: 'Word quests',
    blurb: 'A few word games to play each day, and points for playing them: Word Hands, Trivia and Did you know, with your quests beside them.',
    modules: [
      { ref: 'quests', type: 'quests' },
      { ref: 'hands', type: 'word_hands' },
      { ref: 'facts', type: 'didyouknow', state: { show: 'fact' } },   // facts: the mix would bring in first words (“yes”)
      { ref: 'trivia', type: 'trivia' },
    ],
    layout: { preset: 'quad', slots: ['quests', 'hands', 'facts', 'trivia'] },
    settings: { theme: DEVICE_THEME, panelSurface: 'clear' },   // the default look (see `people` above)
  }),
  room: Object.freeze({
    key: 'room', label: 'Room', name: 'My room', kind: 'room', title: 'The room',
    blurb: 'A room to furnish. Your picture and your name sign hang on its wall.',
    modules: [
      { ref: 'picture', type: 'button', start: 'picture' },
      { ref: 'sign', type: 'button', start: 'sign' },
    ],
    layout: {
      preset: 'full', slots: [null],
      scene: { kind: 'room', preset: ROOM_DEFAULT_PRESET },
      placed: [
        { ref: 'picture', place: 'scene', surface: 'back', ...ROOM_SPOTS.picture },
        { ref: 'sign', place: 'scene', surface: 'back', ...ROOM_SPOTS.sign },
      ],
    },
    settings: { theme: DEFAULT_THEME, panelSurface: 'clear' },
  }),
  basic: Object.freeze({
    key: 'basic', label: 'Basic', name: 'Basic', kind: 'static', title: 'Plain Nimrod',
    blurb: 'The original Nimrod look: cream and green, solid panels, photos and a clock.',
    modules: [
      { ref: 'photos', type: 'photos' },
      { ref: 'clock', type: 'clock' },
    ],
    layout: { preset: 'side', slots: ['photos', 'clock'] },
    settings: { theme: DEFAULT_THEME, panelSurface: 'solid' },
  }),
  // *** PHOTOS WITH A CLOCK (Mike, 2026-10-03: "I'd like to make a dashboard that's full screen photos with a
  // small clock overlay somewhere"). *** The photos fill the dashboard (one 'full' slot) and the clock is left
  // UNPLACED, which is what makes it the corner clock (layout.js HUD_TYPES; arrangement.js SMALL_CLOCK_FIELD):
  // small, no panel chrome, on a backing checked for contrast over white and black in every theme. The corner is
  // the dashboard's own `kiosk.clock.corner` (the maker writes it beside the layout, `kiosk` below).
  //   corner    TOP RIGHT: the bar is along the bottom and floats over the panels while it is up, so a bottom
  //             corner would be covered by it; top right is where a phone or a TV puts the time (and where
  //             home_profile.js OVERLAY_CORNERS starts). Guess, on Mike's list; "Show a small clock" moves it.
  //   look      the plain Nimrod look, solid panels: a still example, so in the Still group (KIND_ORDER).
  photoclock: Object.freeze({
    key: 'photoclock', label: 'Photos + clock', name: 'Photos with a clock', kind: 'static', title: 'Photos with a clock',
    blurb: 'Your photos filling the screen, with a small clock in the corner.',
    modules: [
      { ref: 'photos', type: 'photos' },
      { ref: 'clock', type: 'clock' },
    ],
    layout: { preset: 'full', slots: ['photos'] },
    kiosk: { clock: { corner: 'tr' } },
    settings: { theme: DEFAULT_THEME, panelSurface: 'solid' },
  }),
  classic: Object.freeze({
    key: 'classic', label: 'Classic 2D', name: 'Classic 2D', kind: 'live', title: 'Fall, moving',
    blurb: 'See-through panels over a moving background: photos, videos, a word game and a clock.',
    // STARTER_MODULES is [photos, youtube, wordforge, clock] -- the quad's TL, TR, BL, BR, as seeded.
    modules: STARTER_MODULES.map((type) => (type === 'youtube'
      ? { ref: type, type, state: { schedule: STARTER_SCHEDULE.map((d) => ({ ...d })) } }
      : { ref: type, type })),
    layout: { preset: 'quad', slots: [...STARTER_MODULES] },
    settings: { theme: CLASSIC_THEME, panelSurface: 'veil' },
  }),
  study: Object.freeze({
    key: 'study', label: 'Study', name: 'My study', kind: 'room', title: 'Study',
    blurb: 'Design’s study: brick walls, a desk and an autumn window. Your photos show on the screen on its wall.',
    modules: [{ ref: 'photos', type: 'photos' }],
    layout: {
      preset: 'full', slots: [null],
      scene: { kind: 'room', preset: 'study' },
      // `slot`: the room's own module slot (room_presets.js, the study's `photos` item), so the photos sit
      // exactly where Design drew the screen on the wall.
      placed: [{ ref: 'photos', place: 'scene', slot: 'photos' }],
    },
    settings: { theme: DEFAULT_THEME, panelSurface: 'clear' },
  }),
  // The concert stage (row 2.841's place) as a dashboard, 2026-12-27: photos on its big screen (the place's own spot,
  // room_presets.js), a small clock in the corner, and nothing in front of the band. A still theme: the stage is the one thing moving.
  stage: Object.freeze({
    key: 'stage', label: 'Concert stage', name: 'Concert stage', kind: 'room', title: 'Concert stage (beta)',
    blurb: 'A band on a stage, with your photos on the big screen behind them. Any other panel can go on that screen instead.',
    modules: [{ ref: 'photos', type: 'photos' }, { ref: 'clock', type: 'clock' }],
    layout: {
      preset: 'full', slots: [null],
      scene: { kind: 'room', preset: 'concertPlace' },
      placed: [{ ref: 'photos', place: 'scene', slot: 'screen' }],
    },
    kiosk: { clock: { corner: 'bl' } },       // the editing card opens at the top right, and Done is at the top left
    settings: { theme: 'dusk', panelSurface: 'veil' },
  }),
  fireside: Object.freeze({
    key: 'fireside', label: 'Fireside', name: 'Fireside attic', kind: 'room', title: 'Fireside attic',
    blurb: 'Design’s attic at night: a fire, snow out of the window, your picture and your name on the wall.',
    modules: [
      { ref: 'picture', type: 'button', start: 'picture' },
      { ref: 'sign', type: 'button', start: 'sign' },
    ],
    layout: {
      preset: 'full', slots: [null],
      scene: { kind: 'room', preset: 'fireside' },
      placed: [
        { ref: 'picture', place: 'scene', surface: 'back', ...FIRESIDE_SPOTS.picture },
        { ref: 'sign', place: 'scene', surface: 'back', ...FIRESIDE_SPOTS.sign },
      ],
    },
    settings: { theme: DEFAULT_THEME, panelSurface: 'clear' },
  }),
  // THE 3D ROOM (2026-10-02, Mike's "3d if possible"). room3d.js's box room: CSS 3D transforms, no library.
  // Photos in the back wall's slot and a clock in the left wall's -- the two things the bench Pi was measured
  // with (photos + clock on its walls, 1080p, drift on and off: the table is on Mike's list). The camera
  // drift is OFF here (room3d.js argues why); `layout.scene.options.drift: 'on'` turns it on. The theme
  // is the default: every colour of the room is a theme token, so this one is cream and green.
  room3d: Object.freeze({
    key: 'room3d', label: '3D room', name: 'My 3D room', kind: 'room3d', title: 'A room in 3D',
    blurb: 'A room drawn in 3D, in your colors. Your photos hang on its back wall and a clock on the side wall.',
    modules: [
      { ref: 'photos', type: 'photos' },
      { ref: 'clock', type: 'clock' },
    ],
    layout: {
      preset: 'full', slots: [null],
      scene: { kind: 'room3d', preset: ROOM3D_DEFAULT_PRESET },
      placed: [
        { ref: 'photos', place: 'scene', slot: 'back' },
        { ref: 'clock', place: 'scene', slot: 'left' },
      ],
    },
    settings: { theme: DEFAULT_THEME, panelSurface: 'clear' },
  }),
  // ===================================================================================================
  // *** THE BUILDER (Mike, 2026-10-02). *** "The profile/dashboard/module builder could all be one dashboard
  // clockwise from top left: The module you're editing, settings, modules, Nimrod/AI." A quad's slots are
  // TL, TR, BL, BR, so clockwise from the top left is TL editing, TR settings, BR modules, BL Nimrod:
  // slots [editing, options, nimrod, library].
  //   editing   the module being edited, OPENED IN EDIT MODE (`editPanel`): press a thing in it and its
  //             options show top right. It starts as your name sign (the profile game's sign, with your
  //             name) -- Code's pick: "your profile top left" is Mike's other sentence, and the sign is the
  //             profile piece with the most to choose on it (words, font, colour, sign). Switch module puts
  //             any other module there to edit it instead. On Mike's list.
  //   options   modules/edit_options.js: the options of what is chosen (the settings panel's place, see
  //             that file for why it is its own module this round).
  //   library   modules/library_slot.js: the modules library, mounted inside it once it is registered.
  //   Nimrod    the guide, as on the landing dashboard and the tutorial (`intro: 'tutorial'`: his tutorial
  //             hello, the nearest of his two to "you are building something").
  //   look      the plain Nimrod look, solid panels: options are read, and read best on solid.
  // Nothing locked: it is a workbench, and everything on it is somebody's to change. Not a Home card (it is
  // not a Home); reached from Home's ⚙ menu ("The builder…") and by voice ("open the builder").
  // ===================================================================================================
  builder: Object.freeze({
    key: 'builder', label: 'Builder', name: 'Builder', kind: 'static', title: 'The builder',
    blurb: 'Edit one thing at a time. What you are editing is top left, with its options top right. The Modules library is bottom right and Nimrod is bottom left.',
    modules: [
      { ref: 'editing', type: 'button', start: 'sign' },
      { ref: 'options', type: 'options' },
      { ref: 'nimrod', type: 'nimrod', state: { intro: 'tutorial' } },
      { ref: 'library', type: 'library_slot' },
    ],
    layout: { preset: 'quad', slots: ['editing', 'options', 'nimrod', 'library'] },
    editPanel: 'editing',
    settings: { theme: DEFAULT_THEME, panelSurface: 'solid' },
  }),
  // *** THE MODULE MAKER (row 2.878). *** Mike, 2026-12-27: "something like Godot ... maybe more of a dashboard that has like the scene maker".
  // The picture big, and what it is made of down the side. Four ordinary panels: any of them can be swapped, as anywhere.
  maker: Object.freeze({
    key: 'maker', label: 'Module Maker', name: 'Module Maker', kind: 'static', title: 'The Module Maker',
    blurb: 'Make a place out of things and wires, then press Play and walk around in it. The picture is the big one, with its things, its numbers, and its wires down the side.',
    modules: [
      { ref: 'view', type: 'module_maker' },
      { ref: 'things', type: 'maker_things' },
      { ref: 'numbers', type: 'maker_numbers' },
      { ref: 'wires', type: 'maker_wires' },
    ],
    layout: { preset: 'strip', slots: ['view', 'things', 'numbers', 'wires'] },
    settings: { theme: DEFAULT_THEME, panelSurface: 'solid' },
  }),
});

// The order the bar's tray offers them in. 2026-10-02 (Mike: "Still, live, rooms, 3d"): Basic (still),
// Classic 2D (moving), the room -- then the tutorial, LAST ("a special tutorial dashboard you can always go
// to"), which is a place to go rather than a look. It was the room first (row 2.34: "the new thing"); Mike's
// order replaces that, so a switch user's habit of the room being the first stop changes once.
// (Not the rooms or the builder: see the block above EXAMPLE_KINDS -- a tray is a scanning surface.)
export const PREBUILT_ORDER = Object.freeze(['basic', 'classic', 'room', 'tutorial']);

// The order HOME offers its starting points in: Mike's own list, in his order (static 2D, a live theme,
// Design's rooms, then 3D). 3D is the CSS-3D room (room3d.js), appended after the rooms once the bench Pi
// held it at 1080p with drift on (2026-10-02, the numbers on Mike's list). A WebGL room would need three.js
// vendored (~650 KB) -- still Mike's call, and not what this card is.
// 2026-10-02 (second set): the landing Home ('start') goes FIRST -- it is what the site lands on.
// 2026-10-02 (third set): "Still, live, rooms, 3d" -- which this already is: the two still ones (the landing
// and Plain Nimrod, both the Nimrod light theme), the moving one, Design's rooms, the 3D room. Checked by
// `inKindOrder` in the suites so a new card cannot quietly land out of place.
// 2026-10-03: Photos with a clock joins the Still group, after Plain Nimrod (Mike: "full screen photos with a
// small clock overlay"). Not in PREBUILT_ORDER: the bar's tray stays three stops plus the tutorial (see above).
// 2026-12-15: Your data (the four data panels) joins the Still group, after Photos with a clock.
// 2026-12-24: Word quests joins the Still group, after Your data.
// 2026-12-26: Through history joins it too, after Word quests.
// 2026-12-27: the Concert stage joins the rooms, last of them.
// 2026-12-30: Did you know, on a map and a timeline, joins the Still group, after Through history.
// 2027-01-01: Med tracker joins it, after Your data.
// 2027-01-02: and the bar's Starters button has the same ones, in this order, with the tutorial last (bar_tabs.js). Mike: "a starter button and it
// kicks over to those ... we have like a timeline one and like a health tracker one". FOR all of them over a few: they are behind one button, so
// they cost a switch one stop until it is pressed. That was why the picker has four (PREBUILT_ORDER), and it still has.
export const EXAMPLE_ORDER = Object.freeze(['start', 'basic', 'photoclock', 'data', 'meds', 'quests', 'history', 'facts', 'classic', 'room', 'study', 'fireside', 'stage', 'room3d']);

/** Home's cards: one per starting point, in EXAMPLE_ORDER, in words (`kindLabel`). */
export function exampleCards(order = EXAMPLE_ORDER) {
  return order.filter((k) => PREBUILT_DASHBOARDS[k]).map((k) => {
    const r = PREBUILT_DASHBOARDS[k];
    return { key: k, title: r.title || r.label, blurb: r.blurb, kind: r.kind, kindLabel: EXAMPLE_KINDS[r.kind] || '', name: r.name };
  });
}

const clone = (v) => JSON.parse(JSON.stringify(v));

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** JSON with every object's keys in order: two layouts or two settings rows compared by what they hold, not by the
 *  order their keys were written in (a placed panel's entry gains keys in the order it was edited). PURE. */
const stable = (v) => JSON.stringify(v, (k, x) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((y) => [y, x[y]])) : x));

// =====================================================================================================
// *** THE SITE'S OWN DEFAULT OF A READY-MADE DASHBOARD (row 2.145 step 5d, 2026-11-01). *** Mike's go keeps the site's
// defaults in the repo (row 2.145, DN 1): one of the site's owners, on a dashboard made from a ready-made one, presses
// "Save as the site default" in the editor; Code puts it into nimrod_defaults.js (`dashboards`, [key]) and commits it.
// From that deploy on, a ready-made dashboard is made from the record HERE with that saved default laid over it:
//   layout     the whole layout, by REF, as the record writes it (where every panel is: its cell, a placed panel's place
//              and size, a page's order) -- in place of the record's
//   modules    { <ref>: its starting settings } -- in place of that module's `state`. NOT for a module the profile game
//              starts (`start`: the picture and the name sign): their start is made for each person (their name on the
//              sign), and one person's saved start would put that name on everybody's.
//   settings   the record's OWN look keys (`settings`: the theme, the panel backgrounds), each in place of the record's;
//              any other key is not the record's and is left out
// A part the saved default does not have keeps the record's, so a later change to the record in the code still reaches
// what the owner did not change. *** AND IT IS CHECKED: *** the record with the default laid over it must pass
// `recordProblems`, or the record in the code is used as it is (said once in the console) -- a saved default that
// would make a dashboard missing one of its panels never reaches anybody. (dashboards_test checks every one the site
// ships too, so it fails a suite before it could.)
// A DASHBOARD SOMEBODY ALREADY MADE IS A COPY: nothing here changes it. Its editor's "Put back the site default" (a
// panel's settings, a placed panel's Transform, a part of a page's place and height) reads the default from here, so
// putting back brings the saved default to an existing dashboard, one thing at a time, by a person's press.
// =====================================================================================================
let warnedDefault = false;
/** `base` (a record) with the saved default `over` laid over it (above), or `base` itself when `over` is not one or the
 *  result would not be a sound record. PURE (a console line once). */
export function withSiteDefault(base, over) {
  if (!isObj(base) || !isObj(over)) return base;
  const rec = withSiteDefaultRaw(base, over);
  const problems = recordProblems(rec);
  if (problems.length) {
    if (!warnedDefault) { warnedDefault = true; console.warn(`dashboards: the saved site default of "${base.key}" is not used (${problems.join('; ')})`); }
    return base;
  }
  return rec;
}

/** One ready-made dashboard as a concrete record (a deep copy, so nothing edits the table): the picture
 *  and the sign get the profile game's starting settings, the sign with `personName` on it.
 *  (row 2.145 step 5d) With the site's saved default for it laid over it (`withSiteDefault`, nimrod_defaults.js
 *  `dashboards`); `defaults: null` is the record exactly as the code writes it. */
export function prebuiltRecord(key, { personName = '', defaults = NIMROD_DEFAULTS } = {}) {
  const base = PREBUILT_DASHBOARDS[key];
  if (!base) return null;
  const over = defaults ? defaultFor('dashboards', [key], defaults) : null;
  const rec = clone(over ? withSiteDefault(base, over) : base);
  const setup = profileSetup(personName);
  for (const m of rec.modules) {
    if (m.start === 'picture') m.state = { ...setup.picture };
    else if (m.start === 'sign') m.state = { ...setup.sign };
    delete m.start;
  }
  return rec;
}

/**
 * (row 2.145 step 5, 2026-10-31) Which ready-made dashboard a dashboard was made from, from its settings doc's stamp
 * (`prebuilt`, written first by the maker): { key, label }, or null for a dashboard somebody made themselves. PURE.
 */
export function prebuiltMadeFrom(doc) {
  const key = doc && typeof doc === 'object' ? doc[PREBUILT_KEY] : null;
  const base = typeof key === 'string' ? PREBUILT_DASHBOARDS[key] : null;
  return base ? { key, label: base.title || base.label || key } : null;
}

/**
 * (row 2.145 step 5) HOW THE READY-MADE DASHBOARD STARTS ONE OF ITS PANELS: the site's default for that panel's settings
 * on a dashboard made from it (the editor's "Changed from the site default", site_defaults.js). `doc` is the dashboard's
 * settings doc (its stamp and `prebuiltRefs`: ref -> instance id); `instanceId` a panel's id.
 *   -> { key, label, ref, state } (`state`: the record's own starting settings, {} when it has none), or null when the
 *      dashboard was not made from a ready-made one, or the panel is not one the maker made. PURE.
 * A picture's or sign's start (`start`) is the profile game's, read with NO person's name: the words a sign was made with
 * for one person are that person's own, so they show as changed from the site's, which is true.
 */
export function prebuiltStartOf(doc, instanceId, { defaults = NIMROD_DEFAULTS } = {}) {
  const made = prebuiltMadeFrom(doc);
  if (!made || !instanceId) return null;
  const refs = doc[PREBUILT_REFS_KEY] && typeof doc[PREBUILT_REFS_KEY] === 'object' ? doc[PREBUILT_REFS_KEY] : {};
  const ref = Object.keys(refs).find((r) => refs[r] === instanceId);
  if (!ref) return null;
  const m = (prebuiltRecord(made.key, { defaults })?.modules || []).find((x) => x.ref === ref);
  return m ? { ...made, ref, state: m.state && typeof m.state === 'object' ? clone(m.state) : {} } : null;
}

/**
 * (row 2.145 step 5d) WHERE THE READY-MADE DASHBOARD PUTS ITS PANELS, for a dashboard made from it: the record's layout
 * (with the site's saved default, `withSiteDefault`) in THIS dashboard's instance ids (its `prebuiltRefs`), normalised
 * as every saved layout is. The site default of a placed panel's Transform and of a part of a page's place (the one
 * editor, editor_targets.js). -> { key, label, layout }, or null for a dashboard not made from a ready-made one. PURE.
 */
export function prebuiltLayoutOf(doc, { defaults = NIMROD_DEFAULTS } = {}) {
  const made = prebuiltMadeFrom(doc);
  if (!made) return null;
  const refs = isObj(doc[PREBUILT_REFS_KEY]) ? doc[PREBUILT_REFS_KEY] : {};
  const rec = prebuiltRecord(made.key, { defaults });
  return rec ? { ...made, layout: layoutFor(rec, refs) } : null;
}

/** A layout in instance ids as the record would write it, BY REF (`refOf`: id -> ref): only the ready-made one's own
 *  panels (one added since is no part of it), a placed panel's link to another dashboard left out (`opens`: an id on
 *  this account), and a room's own furniture left out (`recipe`: the room's default is its own kind, `rooms`). PURE. */
export function layoutByRef(layout, refOf) {
  if (!isObj(layout)) return null;
  const map = refOf instanceof Map ? refOf : new Map(Object.entries(refOf || {}));
  const L = normalizeLayout(layout, [...map.keys()]);
  const out = { preset: L.preset, slots: L.slots.map((id) => (id ? map.get(id) : null)) };
  if (Array.isArray(L.placed)) {
    out.placed = L.placed.map(({ id, opens: _o, ...e }) => ({ ref: map.get(id), ...e })); // eslint-disable-line no-unused-vars
  }
  if (L.scene) {
    const { recipe: _r, ...scene } = L.scene;  // eslint-disable-line no-unused-vars
    out.scene = scene;
  }
  return out;
}
/** A layout by ref as compared (`stable`), with a placed panel's unwritten numbers filled (layout.js PLACED_DEFAULTS):
 *  a panel moved and moved back reads as never moved, though its entry now writes its scale and turn out. PURE. */
const layoutSig = (L) => stable(L && { ...L, placed: (L.placed || []).map((e) => ({ ...PLACED_DEFAULTS, ...e })) });

/** Words for why a dashboard cannot be saved as its ready-made one's default (row 2.145 step 5d). */
export const PREBUILT_DEFAULT_WORDS = Object.freeze({
  notMade: 'This dashboard was not made from a ready-made one, so it has no ready-made default to save.',
  same: 'This dashboard is the site default already: there is nothing to save.',
  unsound: 'This cannot be the ready-made dashboard’s default as it is',
});

/**
 * (row 2.145 step 5d) "SAVE AS THE SITE DEFAULT" FOR A WHOLE DASHBOARD MADE FROM A READY-MADE ONE: its entry for
 * nimrod_defaults.js (`dashboards`, [key]), as the server keeps it waiting for Code. PURE.
 *   doc       the dashboard's settings doc (its stamp, `prebuiltRefs`, its look)
 *   layout    the dashboard's layout as it is now (instance ids)
 *   changed   { <instanceId>: { <key>: value } } its panels' settings that differ from the site default (the one editor
 *             works them out, site_defaults.js: only settings a module declares, never a secret)
 * -> { entry: { kind, path, body } | null, why }. THE ENTRY IS THE DASHBOARD AS IT IS, against the record IN THE CODE
 * (no saved default): only the parts that differ from it are written, and since a save replaces the whole entry, a part
 * the owner put back to the code's is dropped from the default too (everything back to the code's, with a saved default in
 * the site: the entry is the code's layout, so the save takes the default back to the code's). Each module's start is the site default as it is
 * now with this dashboard's changes on it; one whose start comes out as the code's is left out. Checked with
 * `recordProblems` (the same check `withSiteDefault` makes when a dashboard is made from it): `why` says what is wrong.
 */
export function prebuiltDefaultEntry(doc, layout, changed = {}, { defaults = NIMROD_DEFAULTS } = {}) {
  const made = prebuiltMadeFrom(doc);
  if (!made) return { entry: null, why: PREBUILT_DEFAULT_WORDS.notMade };
  const base = PREBUILT_DASHBOARDS[made.key];
  const refs = isObj(doc[PREBUILT_REFS_KEY]) ? doc[PREBUILT_REFS_KEY] : {};
  const refOf = new Map(Object.entries(refs).filter(([, id]) => typeof id === 'string' && id).map(([r, id]) => [id, r]));
  const now = prebuiltRecord(made.key, { defaults }) || base;
  const body = {};
  const lay = layoutByRef(layout, refOf);
  if (lay && layoutSig(lay) !== layoutSig(layoutByRef(layoutFor(base, refs), refOf))) body.layout = lay;
  const modules = {};
  for (const m of base.modules) {
    if (m.start) continue;
    const id = refs[m.ref];
    const start = (now.modules.find((x) => x.ref === m.ref) || {}).state || {};
    const st = { ...clone(start), ...(id && isObj(changed?.[id]) ? clone(changed[id]) : {}) };
    if (stable(st) !== stable(m.state || {})) modules[m.ref] = st;
  }
  if (Object.keys(modules).length) body.modules = modules;
  const settings = {};
  for (const k of Object.keys(base.settings || {})) {
    if (doc[k] !== undefined && doc[k] !== null && stable(doc[k]) !== stable(base.settings[k])) settings[k] = clone(doc[k]);
  }
  if (Object.keys(settings).length) body.settings = settings;
  if (!Object.keys(body).length) {
    // The record exactly as the code writes it. With no saved default that is nothing to save; with one, it is a save
    // that takes the saved one back to the code's -- written as the layout (an entry is never empty), which IS the code's.
    if (!(defaults && defaultFor('dashboards', [made.key], defaults)) || !lay) return { entry: null, why: PREBUILT_DEFAULT_WORDS.same };
    body.layout = lay;
  }
  const problems = recordProblems(withSiteDefaultRaw(base, body));
  if (problems.length) return { entry: null, why: `${PREBUILT_DEFAULT_WORDS.unsound}: ${problems.join('; ')}.` };
  return { entry: { kind: 'dashboards', path: [made.key], body }, why: '' };
}
/** `withSiteDefault` without its fallback: the record as the saved default would make it, sound or not (for the check). */
function withSiteDefaultRaw(base, over) {
  const rec = clone(base);
  if (isObj(over.layout)) rec.layout = clone(over.layout);
  if (isObj(over.modules)) for (const m of rec.modules || []) if (!m.start && isObj(over.modules[m.ref])) m.state = clone(over.modules[m.ref]);
  if (isObj(over.settings) && isObj(rec.settings)) {
    for (const k of Object.keys(rec.settings)) if (Object.prototype.hasOwnProperty.call(over.settings, k)) rec.settings[k] = over.settings[k];
  }
  return rec;
}

/** The record's layout with module REFS turned into instance ids (`refs`: ref -> id), normalised the way
 *  every saved layout is -- so what is saved is exactly what layout.js would keep. */
export function layoutFor(rec, refs = {}) {
  const L = rec.layout || {};
  const raw = {
    preset: L.preset,
    slots: (L.slots || []).map((r) => (r ? refs[r] || null : null)),
    ...(L.scene ? { scene: clone(L.scene) } : {}),
    ...(Array.isArray(L.placed) ? {
      placed: L.placed.map(({ ref, ...e }) => ({ ...e, id: refs[ref] })).filter((e) => e.id),
    } : {}),
  };
  return normalizeLayout(raw, Object.values(refs));
}

/** The record's locked refs as instance ids (`refs`: ref -> id); refs with no id are left out. */
export function lockedIds(rec, refs = {}) {
  return (Array.isArray(rec?.locked) ? rec.locked : []).map((r) => refs[r]).filter(Boolean);
}

/** The record's settings doc as made, with its refs turned into instance ids: the lock list and the panel
 *  it opens with being edited. What the maker writes, and what a preview of it is seeded with. */
export function recordSettings(rec, refs = {}) {
  const out = { ...(rec?.settings || {}) };
  // 2026-10-03 (Photos with a clock): the record's screen-level `kiosk` keys beside the layout -- the corner
  // clock's corner. The maker writes the layout into the same `kiosk` (and merges, never replaces).
  if (rec?.kiosk && typeof rec.kiosk === 'object') out.kiosk = clone(rec.kiosk);
  if (Array.isArray(rec?.locked)) out[LOCKED_KEY] = lockedIds(rec, refs);
  if (rec?.editPanel && refs[rec.editPanel]) out[EDIT_PANEL_KEY] = refs[rec.editPanel];
  // (row 2.714) Its panels that come with a quick swap: { ref: the other module's type }.
  if (isObj(rec?.quickSwaps)) out[QUICK_SWAPS_KEY] = Object.fromEntries(Object.entries(rec.quickSwaps).filter(([r]) => refs[r]).map(([r, type]) => [refs[r], type]));
  return out;
}

/** A settings row's instance ids renamed by `map` (oldId -> newId): what a preview's ids become when it is
 *  made. Only the keys that hold ids (the lock list, the panel being edited); the rest is left as it is. */
export function remapSettingsIds(row, map = {}) {
  if (!row || typeof row !== 'object') return row;
  const out = { ...row };
  if (Array.isArray(out[LOCKED_KEY])) out[LOCKED_KEY] = out[LOCKED_KEY].map((id) => map[id] || id);
  if (typeof out[EDIT_PANEL_KEY] === 'string' && map[out[EDIT_PANEL_KEY]]) out[EDIT_PANEL_KEY] = map[out[EDIT_PANEL_KEY]];
  if (isObj(out[QUICK_SWAPS_KEY])) out[QUICK_SWAPS_KEY] = Object.fromEntries(Object.entries(out[QUICK_SWAPS_KEY]).map(([id, type]) => [map[id] || id, type]));
  return out;
}

/**
 * WHAT IS WRONG WITH A RECORD, as sentences (empty = valid). The suite runs it over all three, so a
 * record that names a module nobody registered, a theme that is gone, a room that is not a room, or a
 * layout that would silently drop one of its own modules fails a check rather than a person's screen.
 * `knownTypes` (optional): the registered module types.
 */
export function recordProblems(rec, { knownTypes = null } = {}) {
  const out = [];
  if (!rec || typeof rec !== 'object') return ['not a record'];
  if (!rec.key || !PREBUILT_DASHBOARDS[rec.key]) out.push(`unknown key ${rec.key}`);
  for (const k of ['label', 'name', 'blurb', 'title']) if (typeof rec[k] !== 'string' || !rec[k].trim()) out.push(`no ${k}`);
  if (!EXAMPLE_KINDS[rec.kind]) out.push(`kind ${rec.kind} is not one of ${Object.keys(EXAMPLE_KINDS).join('/')}`);
  const refs = {};
  const mods = Array.isArray(rec.modules) ? rec.modules : [];
  if (!mods.length) out.push('no modules');
  for (const m of mods) {
    if (!m || !m.ref || !m.type) { out.push('a module without a ref or a type'); continue; }
    if (refs[m.ref]) out.push(`ref ${m.ref} twice`);
    if (knownTypes && !knownTypes.has(m.type)) out.push(`${m.type} is not a registered module`);
    refs[m.ref] = `id-${m.ref}`;
  }
  const L = rec.layout || {};
  const usedRefs = [...(L.slots || []).filter(Boolean), ...(L.placed || []).map((p) => p.ref)];
  for (const r of usedRefs) if (!refs[r]) out.push(`the layout names ${r}, which is not one of its modules`);
  // A lock names modules that are ON the dashboard (a lock on something not shown keeps nothing in place).
  if (rec.locked !== undefined) {
    if (!Array.isArray(rec.locked)) out.push('locked is not a list');
    else for (const r of rec.locked) if (!usedRefs.includes(r)) out.push(`locked names ${r}, which is not on the dashboard`);
  }
  // The panel it opens with being edited is one of its own, ON the dashboard.
  if (rec.editPanel !== undefined && !(typeof rec.editPanel === 'string' && usedRefs.includes(rec.editPanel))) {
    out.push(`editPanel names ${rec.editPanel}, which is not on the dashboard`);
  }
  for (const [r, type] of Object.entries(rec.quickSwaps || {})) {
    if (!usedRefs.includes(r)) out.push(`quickSwaps names ${r}, which is not on the dashboard`);
    if (knownTypes && !knownTypes.has(type)) out.push(`quick swap ${type} is not a registered module`);
  }
  const lay = layoutFor(rec, refs);
  const kept = [...lay.slots.filter(Boolean), ...(lay.placed || []).map((p) => p.id)];
  if (kept.length !== usedRefs.length) out.push(`the layout keeps ${kept.length} of its ${usedRefs.length} modules`);
  if (L.scene && L.scene.kind === 'room3d') {
    // The 3D room: a preset room3d.js has, a scene that survives normalizeLayout, slots it really has.
    if (!ROOM3D_PRESETS[L.scene.preset]) out.push(`3D room ${L.scene.preset} does not exist`);
    if (!lay.scene || lay.scene.kind !== 'room3d') out.push('the scene does not survive normalizeLayout');
    const slots = ROOM3D_PRESETS[L.scene.preset]?.recipe?.slots || [];
    for (const p of L.placed || []) {
      if (p.slot && !slots.some((s) => s.id === p.slot)) out.push(`the 3D room has no slot called ${p.slot}`);
    }
  } else if (L.scene) {
    if (L.scene.kind !== 'room') out.push(`scene ${L.scene.kind} is not a room`);
    else if (!roomPreset(L.scene.preset)) out.push(`room ${L.scene.preset} does not exist`);
    if (!lay.scene) out.push('the scene does not survive normalizeLayout');
    // A module placed IN one of the room's slots: that slot has to be an item of that room.
    const items = roomPreset(L.scene.preset)?.recipe?.items || [];
    for (const p of L.placed || []) {
      if (p.slot && !items.some((it) => it.id === p.slot)) out.push(`the room has no slot called ${p.slot}`);
    }
  } else if ((L.placed || []).some((p) => p.slot)) {
    out.push('a module is placed in a room slot, but there is no room');
  }
  if (rec.kind === 'room' && !(L.scene && L.scene.kind === 'room')) out.push('a room with no room scene');
  if (rec.kind === 'room3d' && !(L.scene && L.scene.kind === 'room3d')) out.push('a 3D room with no 3D room scene');
  // The corner clock's corner, when a record sets one: one of arrangement.js CLOCK_CORNERS (written out here, as
  // EDIT_PANEL_KEY is, so every page that reads this file does not load the arrangement; overlay_test checks
  // the two lists agree). Only `clock` rides in `kiosk`: the layout is the record's own `layout`.
  if (rec.kiosk !== undefined) {
    const k = rec.kiosk;
    if (!k || typeof k !== 'object' || Object.keys(k).some((x) => x !== 'clock')) out.push('kiosk may only carry clock');
    else if (k.clock && !RECORD_CLOCK_CORNERS.includes(k.clock.corner)) out.push(`clock corner ${k.clock.corner} is not one of ${RECORD_CLOCK_CORNERS.join('/')}`);
  }
  const s = rec.settings || {};
  // A theme, or a choice that is a rule (theme.js resolveThemeId: "With the seasons", "Best for this device").
  if (!s.theme || resolveThemeId(s.theme) !== s.theme) out.push(`theme ${s.theme} does not exist`);
  if (!PANEL_SURFACES.includes(s.panelSurface)) out.push(`panel backgrounds ${s.panelSurface} is not one of ${PANEL_SURFACES.join('/')}`);
  return out;
}

/**
 * MAKING ONE, THE FIRST TIME IT IS PICKED. Over the four factories every page shares (the same ones
 * game/game.js takes), so signed in and signed out run this identical code:
 *   profiles                  the screens client: list, get, create, addModule
 *   makeSettings(pid)         a screen's settings doc
 *   makeInstanceState(pid, id) one module instance's state
 *   personId(), personName()  whose they are (read when used; a kiosk learns them after it boots)
 * Returns { made(list), offered(list), starters(list), ensure(key), stampOf(pid) }.
 */
export function createDashboardMaker({ profiles, makeSettings, makeInstanceState,
                                       personId = () => '', personName = () => '', dashboardsBy = () => 'person' } = {}) {
  if (!profiles || typeof makeSettings !== 'function' || typeof makeInstanceState !== 'function') {
    throw new Error('createDashboardMaker: profiles, makeSettings and makeInstanceState are required');
  }
  const read = (v) => { try { return (typeof v === 'function' ? v() : v) || ''; } catch { return ''; } };
  const stamps = new Map();          // pid -> { key, refs, done } | null   (read once per screen)
  const inflight = new Map();        // key -> Promise: a second pick while the first is making it waits

  async function withDoc(handle, fn) {
    await Promise.resolve(handle?.load?.()).catch(() => {});
    try {
      const out = await fn(handle);
      await Promise.resolve(handle?.flush?.()).catch(() => {});
      return out;
    } finally { try { handle?.destroy?.(); } catch { /* gone */ } }
  }
  const readDoc = (pid) => withDoc(makeSettings(pid), (h) => ({ ...(h?.get?.() || {}) }));
  const patchDoc = (pid, fn) => withDoc(makeSettings(pid), (h) => { h.set(fn(h.get?.() || {})); });

  async function stampOf(pid) {
    if (stamps.has(pid)) return stamps.get(pid);
    let s = {};
    try { s = await readDoc(pid); } catch { s = {}; }
    const st = typeof s[PREBUILT_KEY] === 'string' && PREBUILT_DASHBOARDS[s[PREBUILT_KEY]]
      ? { key: s[PREBUILT_KEY], refs: { ...(s[PREBUILT_REFS_KEY] || {}) }, done: s[PREBUILT_DONE_KEY] === true }
      : null;
    stamps.set(pid, st);
    return st;
  }
  // This person's screens only: a room made for somebody else on the account is not this person's room. (2026-12-13,
  // dashboards_scope.js) Unless the account keeps its dashboards together: then anybody's Room is the account's Room,
  // and "+ Room" is not offered a second time.
  const mine = (s) => read(dashboardsBy) === 'account' || !read(personId) || !s.person_id || s.person_id === read(personId);

  /** key -> { id, name, done } for each ready-made one this person already has (the first, if two). */
  async function made(list) {
    const out = {};
    for (const s of Array.isArray(list) ? list : []) {
      if (!s || !s.id || !mine(s)) continue;
      const st = await stampOf(s.id);
      if (st && !out[st.key]) out[st.key] = { id: s.id, name: s.name, done: st.done };
    }
    return out;
  }
  /** Every one to start from, for the bar: [{ key, label, blurb, have }], `have` when this person has made it. Reads; never makes anything. */
  async function starters(list) {
    const m = await made(list);
    return [...EXAMPLE_ORDER, 'tutorial'].map((key) => ({ key, label: PREBUILT_DASHBOARDS[key].label, blurb: PREBUILT_DASHBOARDS[key].blurb, have: !!m[key] }));
  }
  /** The keys still to offer, in PREBUILT_ORDER. Reads; never makes anything. */
  async function offered(list) {
    const m = await made(list);
    return PREBUILT_ORDER.filter((k) => !m[k]);
  }

  async function build(key) {
    let list = [];
    try { list = (await profiles.list()) || []; } catch { list = []; }
    const have = (await made(list))[key];
    if (have && have.done) return { id: have.id, created: false };
    const rec = prebuiltRecord(key, { personName: read(personName) });
    let pid = have ? have.id : null;
    let created = false;
    if (!pid) {
      const s = await profiles.create(rec.name, read(personId));
      pid = s.id; created = true;
      // STAMP FIRST: from here on, a page that dies half-way leaves a screen the next pick finishes.
      await patchDoc(pid, () => ({ [PREBUILT_KEY]: key, [PREBUILT_REFS_KEY]: {} }));
      stamps.set(pid, { key, refs: {}, done: false });
    }
    const screen = await profiles.get(pid);
    const ids = new Set(((screen && screen.modules) || []).map((m) => m.id));
    const doc = await readDoc(pid);
    const refs = { ...(doc[PREBUILT_REFS_KEY] || {}) };
    for (const m of rec.modules) {
      if (refs[m.ref] && ids.has(refs[m.ref])) continue;
      if (!isOffered(m.type)) continue;            // in alpha (alpha.js): made without it, its place left empty
      const mod = await profiles.addModule(pid, m.type);
      // Its starting settings go in BEFORE anything can mount it (game/game.js's order).
      if (m.state) await withDoc(makeInstanceState(pid, mod.id), (h) => { h.set({ ...m.state }); });
      refs[m.ref] = mod.id;
      await patchDoc(pid, () => ({ [PREBUILT_REFS_KEY]: { ...refs } }));
    }
    const layout = layoutFor(rec, refs);
    // DONE LAST, with the arrangement and the look, in one write.
    await patchDoc(pid, (cur) => ({
      ...recordSettings(rec, refs),
      kiosk: { ...(cur.kiosk || {}), ...(rec.kiosk || {}), layout },
      [PREBUILT_KEY]: key, [PREBUILT_REFS_KEY]: { ...refs }, [PREBUILT_DONE_KEY]: true,
    }));
    stamps.set(pid, { key, refs: { ...refs }, done: true });
    return { id: pid, created };
  }

  /** The ready-made dashboard `key` for this person: found if they have it, made (once) if not.
   *  Resolves { id, created }. Two picks at once make ONE (the second waits on the first). */
  function ensure(key) {
    if (!PREBUILT_DASHBOARDS[key]) return Promise.reject(new Error(`no ready-made dashboard called "${key}"`));
    if (inflight.has(key)) return inflight.get(key);
    const p = build(key).finally(() => { inflight.delete(key); });
    inflight.set(key, p);
    return p;
  }

  return { made, offered, starters, ensure, stampOf, forget: (pid) => stamps.delete(pid) };
}

// =====================================================================================================
// SPOKEN: "computer please go to my room" -- input_speech.js's ROUTES shape, added at runtime the way the
// music favourites are (kiosk.js `applyDashboards`), never written into anybody's bindings.
// =====================================================================================================

/** Payload `{ id }` (a dashboard) or `{ prebuilt: '<key>' }` (a ready-made one: found, or made once).
 *  Defined in dashboard_nest.js since row 2.38 (the room, the arrangement and the dashboard module publish
 *  it too, and that file imports nothing); re-exported here, where it has always been imported from. */
export const DASHBOARD_GO_TOPIC = NEST_GO_TOPIC;
// "go to" / "open" + the dashboard's name. A setting would be the next step (music's are); argued: two
// starters cover what people say, and a third ("show") collides with "show the menu"-shaped commands.
export const DEFAULT_GO_STARTERS = Object.freeze(['go to', 'open']);

// The ready-made ones, by phrase, whether or not they exist yet ("go to my room" makes it the first time:
// that IS picking it). Four words at most, plain lowercase (speech_test's rule for every route).
// [unverified on the bench: "dashboards" and "classic" in the small Vosk model.]
export const PREBUILT_ROUTES = Object.freeze({
  'dashboard-room': { topic: DASHBOARD_GO_TOPIC, payload: { prebuilt: 'room' }, label: 'Go to the room',
    phrases: ['go to my room', 'go to the room', 'show me my room', 'open my room'] },
  'dashboard-basic': { topic: DASHBOARD_GO_TOPIC, payload: { prebuilt: 'basic' }, label: 'Go to the basic dashboard',
    phrases: ['go to basic', 'basic dashboard', 'open basic'] },
  'dashboard-classic': { topic: DASHBOARD_GO_TOPIC, payload: { prebuilt: 'classic' }, label: 'Go to the classic dashboard',
    phrases: ['go to classic', 'classic dashboard', 'open classic'] },
  // 2026-10-02: Mike, "a special tutorial dashboard you can always go to", reached "by voice 'tutorial'".
  // The bare word is a phrase on purpose: it is the one word somebody lost on the site will say.
  // [unverified on the bench: "tutorial" in the small Vosk model.]
  'dashboard-tutorial': { topic: DASHBOARD_GO_TOPIC, payload: { prebuilt: 'tutorial' }, label: 'Go to the tutorial',
    phrases: ['tutorial', 'go to the tutorial', 'open the tutorial', 'show me the tutorial'] },
  // 2026-10-02: the builder. Never the bare word "builder": "word builder" is a game, and a recogniser that
  // hears half of it must not open the wrong thing. [unverified on the bench: "builder" in the small model.]
  'dashboard-builder': { topic: DASHBOARD_GO_TOPIC, payload: { prebuilt: 'builder' }, label: 'Go to the builder',
    phrases: ['open the builder', 'go to the builder', 'show me the builder', 'module builder'] },
  'dashboard-maker': { topic: DASHBOARD_GO_TOPIC, payload: { prebuilt: 'maker' }, label: 'Go to the Module Maker',
    phrases: ['open the module maker', 'open module maker', 'go to module maker', 'module maker'] },
  // The picker itself: the same `system/dashboards` a switch or a room's object sends.
  'dashboard-picker': { topic: SYSTEM_TOPICS.dashboards, payload: {}, label: 'Choose a dashboard',
    phrases: ['my dashboards', 'show my dashboards', 'choose a dashboard', 'change dashboard'] },
});

// *** ROW 2.38: THE WAY BACK, SPOKEN. *** Once an object can open another dashboard a person can be several
// dashboards deep, and "the way back is always there" (chat's §7.3.4) has to include the voice.
//   "go back" ALREADY EXISTS -- it is the `back` verb (input_speech.js PHRASES), and it is reused: kiosk.js
//     sends an UNANSWERED `back` (the panel in front of you has nothing to cancel) back along the trail. So
//     these are only the phrases that cannot mean anything else: "previous dashboard", "go home".
//   "go home" is new: nothing else said it. Home = the dashboard this screen started on.
// [unverified on the bench: "dashboard" in the small Vosk model, as for the routes above.]
export const NAV_ROUTES = Object.freeze({
  'dashboard-back': { topic: SCREEN_BACK_TOPIC, payload: {}, label: 'Back to the previous dashboard',
    phrases: ['previous dashboard', 'last dashboard', 'back a dashboard', 'go back a dashboard'] },
  'dashboard-home': { topic: SCREEN_HOME_TOPIC, payload: {}, label: 'Home: the dashboard this screen started on',
    phrases: ['go home', 'go to home', 'take me home', 'home dashboard'] },
});

const ACTION_SAFE = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9._-]/g, '-').slice(0, 36);

/**
 * THE PERSON'S DASHBOARDS AS SPOKEN ROUTES, plus the ready-made ones. Returns `{ routes, skipped }`
 * (music_favourites.js's shape). `list` is what the picker lists ([{ id, name }]).
 *
 * *** A DASHBOARD'S OWN NAME WINS OVER A READY-MADE PHRASE. *** The person's dashboards are made first;
 * a ready-made phrase already taken by one of them is dropped from the ready-made route. So somebody
 * who has their own screen called "My room" goes to THEIRS on "go to my room", never to a new room made
 * behind their back. (A made room is itself called "My room", so the two then agree.)
 * `taken`: every phrase already spoken for (default: input_speech's verbs and routes). Nothing made here
 * can duplicate one -- `duplicatePhrases` over the combined table stays empty.
 */
//
// *** THE BARE NAME (row 2.88, Mike 2026-10-14 via chat CA item 4): "computer please pictures". *** `bare` (on by
// default) adds the dashboard's name ON ITS OWN, after the starters, marked `wakeOnly`: input_speech.js takes a
// wakeOnly phrase only when it was SAID TO THE SCREEN (the wake phrase, or inside the command window), even on a
// screen whose wake gate is off. FOR (chat's suggestion, taken): "pictures" or "youtube" said in a sentence is talk,
// not a command, and a screen that changes dashboard mid-conversation is the failure every exact-match rule here
// exists to stop. AGAINST: "go to kitchen" still works without the wake phrase on a gate-off screen and the bare
// name does not - two rules for one dashboard. Kept: the bare word is the one far likelier to be said in passing.
// A bare name already taken (a verb, a route like "opposites", another dashboard) is skipped with a reason, so the
// existing commands keep their words; a dashboard's bare name is matched before any module's ("trivia" goes to a
// dashboard called Trivia, not the Trivia module opened by voice), as chat suggested.
export function dashboardSpeechRoutes(list, { starters = DEFAULT_GO_STARTERS, taken = spokenTable(PHRASES, ROUTES),
                                              prebuilt = true, nav = true, bare = true } = {}) {
  const used = new Map();
  for (const [id, phrases] of Object.entries(taken || {})) {
    for (const p of Array.isArray(phrases) ? phrases : []) { const k = normalize(p); if (k) used.set(k, `taken:${id}`); }
  }
  const routes = {};
  const skipped = [];
  const starts = (Array.isArray(starters) ? starters : [starters]).map(normalize).filter(Boolean);
  const seenIds = new Set();
  for (const d of Array.isArray(list) ? list : []) {
    if (!d || !d.id) continue;
    let rid = `dashboard-go-${ACTION_SAFE(d.id)}`;
    if (seenIds.has(rid)) continue;
    seenIds.add(rid);
    const n = String(d.name || '').trim();
    if (!n) continue;
    if (/\d/.test(n)) { skipped.push({ name: n, phrase: null, why: 'digits' }); continue; }
    const nn = normalize(n);
    if (nn.replace(/ /g, '').length < 3) { skipped.push({ name: n, phrase: null, why: 'short' }); continue; }
    const phrases = [];
    for (const st of starts) {
      const p = `${st} ${nn}`;
      const owner = used.get(p);
      if (owner === rid) continue;
      if (owner) { skipped.push({ name: n, phrase: p, why: owner.startsWith('taken:') ? 'taken' : 'twice' }); continue; }
      used.set(p, rid);
      phrases.push(p);
    }
    const wakeOnly = [];
    if (bare) {
      const owner = used.get(nn);
      if (owner && owner !== rid) skipped.push({ name: n, phrase: nn, why: owner.startsWith('taken:') ? 'taken' : 'twice' });
      else if (!owner) { used.set(nn, rid); phrases.push(nn); wakeOnly.push(nn); }
    }
    if (phrases.length) {
      routes[rid] = { topic: DASHBOARD_GO_TOPIC, payload: { id: d.id, name: n }, label: `Go to ${n}`, phrases,
        ...(wakeOnly.length ? { wakeOnly } : {}) };
    }
  }
  const tables = [...(prebuilt ? [PREBUILT_ROUTES] : []), ...(nav ? [NAV_ROUTES] : [])];
  for (const table of tables) {
    for (const [rid, r] of Object.entries(table)) {
      const phrases = r.phrases.filter((p) => { const k = normalize(p); if (used.has(k)) return false; used.set(k, rid); return true; });
      if (phrases.length) routes[rid] = { ...r, payload: { ...r.payload }, phrases };
    }
  }
  return { routes, skipped };
}

/** The routes as actions (input_speech's SPEECH_ACTIONS shape), for `registry.registerAll`. */
export function dashboardSpeechActions(routes) {
  return Object.entries(routes || {}).map(([id, r]) => ({
    id: routeAction(id), label: r.label, topic: r.topic, payload: r.payload, group: 'Spoken',
  }));
}

/** The routes' bindings (input_speech's ROUTE_BINDINGS shape): runtime extras, never saved. */
export function dashboardSpeechBindings(routes) {
  return Object.entries(routes || {}).map(([id, r]) => ({
    id: `default/speech-${id}`,
    actionId: routeAction(id),
    device: SPEECH_DEVICE,
    control: phraseControl(id),
    edge: 'press',
    role: 'universal',
    holdMs: 0, debounceMs: 0, lockoutMs: 0,
    label: `Say “${r.phrases[0]}”`,
  }));
}

/** What the routes make speakable, so a host re-attaches speech only when it changed. */
export function dashboardsSignature(routes) {
  return JSON.stringify(Object.entries(routes || {}).map(([id, r]) => [id, r.phrases]).sort());
}

// =====================================================================================================
// THE ONE SETTING (Rule 1): whether the picker offers the ready-made ones at all. ON by default -- they
// are how anybody finds them; OFF for a screen whose person scans by switch and does not want three more
// stops in the tray (each made one is still in the list, as any dashboard is).
// =====================================================================================================
export const DASHBOARD_OFFERS_KEY = 'dashboardOffers';
export const DASHBOARD_OFFERS_FIELD = Object.freeze({
  key: DASHBOARD_OFFERS_KEY, label: 'Offer the ready-made dashboards (Basic, Classic 2D, Room, Tutorial) under Home',
  kind: 'toggle', level: 'advanced', default: true, onLabel: 'Yes', offLabel: 'No',
});
export const offersOn = (row) => !(row && row[DASHBOARD_OFFERS_KEY] === false);

// ROW 2.88, A SETTING (Mike, 2026-10-15: "Yes to a setting on by default"): a dashboard's name on its own after the
// wake phrase ("computer please pictures"). ON by default, as built (05d244a); OFF for a screen where a dashboard is
// named after a word people say to the screen for something else. The screen's, as the offers row is.
export const DASHBOARD_BARE_KEY = 'dashboardBareNames';
export const DASHBOARD_BARE_FIELD = Object.freeze({
  key: DASHBOARD_BARE_KEY, label: 'Open a dashboard by saying its name alone, after the wake phrase',
  kind: 'toggle', level: 'standard', default: true, onLabel: 'Yes', offLabel: 'No',
});
export const bareNamesOn = (row) => !(row && row[DASHBOARD_BARE_KEY] === false);
