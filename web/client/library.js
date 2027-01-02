// library.js — THE MODULES LIBRARY: everything you can put on a screen, in one place, to look through.
//
// Mike, 2026-10-02: *"the shop to add items to your profile. Sandbox/game should also be a toggle on the
// shop (inventory, or items you can add to the scene.) Maybe we should call it something other than the
// shop so people don't think there's money involved. That could actually be the modules module. Where you
// could pick anything to add to any other module. So there could be categories like games, learning,
// visual, furniture, 3d etc. And be able to sort and filter."*
//
// And on Switch module: *"It should probably open the modules module in the place of the module you
// selected to switch. Then you could double click on the module you want in the modules module and it
// would replace the modules module."* And: *"Things like modules, pictures, themes where there are a lot of
// options shouldn't be set up to have to click through them all as default. That could be an option for
// switch users."*
//
// This file is the library itself, with no page and no module around it: the ITEMS (pure), the
// CATEGORIES, sorting and filtering (pure), the AI actions that put a module where another one is, and
// `mountLibrary` — the grid somebody looks through. `modules/library.js` is the module (type `library`,
// titled "Modules"); kiosk.js mounts the same module IN A PANEL'S PLACE for Switch module.
//
// =====================================================================================================
// THE DECISIONS, each argued, each a default (Rule 1) and on Mike's list:
//
// 1. NOT A SHOP, AND NO MONEY WORDS. "Modules" is the title (Mike's own suggestion), "Library" only in
//    code. Nothing here costs anything: the Nimrod Game's unlocks (unlocks.js) are points that "have no
//    real world value", and the library only shows what the game already says, with every way round it.
//
// 2. WHAT IS IN IT: modules (the catalog — the same descriptions the modules page shows). The rooms and
//    the live scenes had a card each once; they are chosen as a background now (above furnitureItems). FURNITURE (the room's pieces) WAS listed here too, never placeable; since 2026-11-24 it
//    is not (Mike: design assets are not modules; see libraryItems). `furnitureItems` stays for the asset library.
//    3D BRICKS (bricks module, row 2.76): ONE module, Bricks (modules/bricks.js), under the 3D chip — Mike,
//    2026-10-09: "there shouldn't be a separate module for each brick. Just a bricks module." Until then
//    every published part was a card of its own here (`brick:<id>`, never placeable); an old key like that
//    is read as the Bricks module with that part chosen (`byKey`, brick_parts.js `migrateBrickRef`).
//
// 3. CATEGORIES ARE TAGS, NOT FOLDERS: Brain games is a game AND learning; Photos is something to look at
//    AND about your people. One item, several chips. Derived from the catalog's own groups where no table
//    entry says otherwise (comfort -> To look at, practice -> Learning, record -> Keeping track), so a new
//    module lands somewhere sensible before anybody files it. The table is the override, and the suite
//    checks every catalog module ends up with at least one known chip.
//
// 4. POINTER, TOUCH AND KEYBOARD FIRST. One press (click, tap, Enter) shows what a thing is; a second
//    press on "Put it here" — or a double click — puts it there. Arrows walk the grid. A switch gets the
//    same stops ONE AT A TIME by default (it is never stranded), and "rows, then items" scanning is an
//    OPTION (`scan: 'rows'`), not the default — Mike: click-through "could be an option for switch users,
//    but would be very frustrating for most people". The search box is for a keyboard and is never a stop.
//    ORDER AND "FILTERS…" ARE STOPS (row 2.851, 2026-12-27; a switch used to go past them), and the filters once open. They come
//    after the categories, with what else narrows the list. FOR: "Recent", the commonest answer, is as near as it was. AGAINST:
//    they are drawn above it, so the light goes up and down again. A press on a drop-down lists its choices as buttons
//    (ask_in_place.js), and while that list is open it is all there is to walk.
//
// 5. WHAT IF NOBODY ANSWERS? In another panel's place, the library puts that panel back by itself after
//    `idleMs` with nobody touching it (default two minutes, the room's close-up wait; "Never" is a
//    choice). The panel it covers is hidden, not torn down, so coming back is instant and nothing is lost.
//    As a panel of its own it is just a panel: nothing waits on anybody.
//
// 6. RECENT FIRST. In a panel's place the top row is what the panel WAS (when it has been switched away
//    from it), then the last few modules switched to — the commonest answer is "the one I had a minute
//    ago". Sort: by name (default: predictable for somebody looking for a thing), recently used, most used.

import { CATALOG, USE, NOT_FOR_CAREGIVERS, titleFor, stageOf, pageStageOf, isOffered } from './modules_catalog.js';
import { ALPHA_WORDS, stageWords, canMove, moveModule } from './alpha.js';
import { inJam, jamWords } from './jam_games.js';
// LIVE AND BETA (2026-10-14, beta.js argues it): live first, beta in its own section with a badge, and hideable.
import { BETA_WORDS, FEEDBACK_HREF, betaShowOf, splitStages, hiddenWords } from './beta.js';
import { FURNITURE, FURNITURE_GROUPS } from './room_parts.js';
import { listScenes } from './livescene.js';
import { listManifests, getManifest } from './module.js';
import { lockWords, poolLabel, MODE_OPTIONS, POINTS_DISCLAIMER } from './unlocks.js';
import { registerAIAction } from './nimrod_ai.js';
import { PANEL_LIST_TOPIC, PLACE_MODULE_TOPIC } from './actions.js';
import { CLAUDE_PAGE, elsewhereHTML, themeQrColours } from './page_links.js';
// bricks module (row 2.76): an old per-part key read as the Bricks module (pure; registers nothing).
import { migrateBrickRef } from './brick_parts.js';
// (themes, 2026-10-06) The search, the order and the filters are the shared ones now (sort_filter.js): Mike, "use
// the setup that the modules module has as the global for things we want to sort and filter". Same rules, same
// markup, same look; the library keeps its own data attributes, its own switch scan and its own saved choices.
import { pressStop } from './control_walk.js';
import { filterWith, sortWith, byText, searchBoxHTML, selectHTML, chipsHTML, ensureSortFilterCss } from './sort_filter.js';

export const LIBRARY_TYPE = 'library';
export const LIBRARY_TITLE = 'Modules';

// ---------------------------------------------------------------------------------------------------
// CATEGORIES (decision 3). The order is the chip order: "Everything" first, then what most people come
// for, the room's things last.
// ---------------------------------------------------------------------------------------------------
export const CATEGORIES = Object.freeze([
  Object.freeze({ id: 'all', label: 'Everything' }),
  Object.freeze({ id: 'visual', label: 'To look at' }),
  Object.freeze({ id: 'games', label: 'Games' }),
  Object.freeze({ id: 'learning', label: 'Learning' }),
  Object.freeze({ id: 'people', label: 'People and talking' }),
  Object.freeze({ id: 'tracking', label: 'Keeping track' }),
  Object.freeze({ id: 'tools', label: 'Tools' }),
  // 2026-10-04 (Mike, on the voice-model steps: "maybe just a part of the AI module? Or in a set of AI modules?"):
  // the AI set - the guide, the AI characters' card, the voice model, and two settings pages (pageItems below).
  Object.freeze({ id: 'ai', label: 'AI' }),
  Object.freeze({ id: 'scenes', label: 'Scenes' }),
  // (2026-11-24) No "Furniture" chip: the furniture left this list (libraryItems, below).
  Object.freeze({ id: '3d', label: '3D bricks' }),
]);
export const CATEGORY_IDS = Object.freeze(CATEGORIES.map((c) => c.id));
const GROUP_CATEGORY = Object.freeze({ comfort: 'visual', practice: 'learning', record: 'tracking', ai: 'ai' });

// The overrides. A module not named here gets its catalog group's chip.
export const MODULE_CATEGORIES = Object.freeze({
  photos: ['visual', 'people'], personal: ['visual', 'people'], youtube: ['visual'], music: ['visual'],
  archive: ['visual', 'games'],   // (row 2.69) the Internet Archive: films, radio and books, and its old games when turned on
  livecams: ['visual'],           // (row 2.69) livecams: live nature cams from explore.org
  karaoke: ['visual', 'games'], director: ['visual'], camera: ['visual'], clock: ['visual', 'tools'],
  board: ['people', 'tools'], overlays: ['visual', 'scenes'], room: ['visual', 'scenes'],
  note: ['people', 'visual'], avatar: ['people', 'visual'], weather: ['visual'], pond: ['visual', 'games'],
  call: ['people'], pressgame: ['games'], comet: ['games'], comet_ambient: ['visual', 'games'],
  button: ['visual', 'people'], bank: ['learning', 'tools'], didyouknow: ['learning'], news: ['learning'], book_club: ['learning', 'people'], fridge_magnets: ['learning', 'visual'], word_finder: ['tools', 'learning'], ask_ball: ['games', 'people'], songofday: ['people'], timeline: ['learning'], dial: ['tools'], ai_office: ['ai', 'visual'],
  trivia: ['games', 'learning'], wordforge: ['games', 'learning'], lessons: ['learning'], algebra: ['learning'],
  word_games: ['games', 'learning'], spelling: ['learning', 'games'], think_games: ['learning', 'games'], quiz_mix: ['games', 'learning'],
  crossword: ['games', 'learning'], word_trellis: ['games', 'learning'], word_builder: ['games', 'learning'], brain_games: ['games', 'learning'], name_that: ['games', 'learning', 'people'],
  solitaire: ['games'], word_hands: ['games', 'learning'], brickbreaker: ['games'], rhythm: ['games'], sprint: ['tools'], quests: ['games', 'tracking'],
  brickdrop: ['games'],   // brick games (2026-10-09): Brick Drop, a wall of Nimrod bricks
  history: ['learning'], history_map: ['learning', 'visual'], history_choose: ['learning'], history_notes: ['learning'],   // row 2.714
  readout: ['tools'],   // row 2.878: Readout
  dice: ['games', 'tools'], hearts: ['games', 'tools'],   // row 2.878
  how_big: ['learning'],   // row 2.772: How big is it?
  lighthouse: ['games'],   // row 2.304 (game jam): Little Lighthouse
  night_sky: ['learning', 'visual'],   // the jam, round two (2026-12-25)
  beanstalk: ['games'],   // game jam (2026-12-25): Beanstalk
  whodunit: ['games'],   // Who Took the Pie?
  lamplighter: ['games'],   // the game jam, 2026-12-24: The Lamplighter
  band: ['visual', 'tools'],   // row 2.880: background music that changes with what is going on
  music_box: ['visual'],   // round two of the jam, 2026-12-25: Peg Music Box
  switchboard: ['games'],   // game jam: Switchboard
  escape_room: ['games'],   // row 2.786: Escape room
  brick_adventure: ['games'],   // row 2.803: Brick Adventure
  puzzle_lock: ['games', 'tools'],   // row 2.838: Hidden behind a puzzle
  escape_maker: ['games', 'tools'],   // row 2.786: Escape room maker
  game_maker: ['games', 'tools'],   // row 2.825: Game Maker
  made: ['games'],   // row 2.878: something built in the Module Maker
  module_maker: ['games', 'tools'], maker_things: ['tools'], maker_numbers: ['tools'], maker_wires: ['tools'],   // row 2.878: Module Maker
  stranded: ['games'],   // row 2.881: Stranded in Time
  inventory: ['games', 'tools'],   // row 2.896: Inventory
  living_village: ['visual', 'tools'],   // row 2.902: Living village
  world_builder: ['games', 'tools'],   // row 2.837: World Builder
  postcard_train: ['games'],   // row 2.767: Postcard Express
  sleeps: ['tools', 'people'],   // jam round two (2026-12-25): How Many Sleeps? (sleeps)
  quick_change: ['games'],   // game jam (2026-12-24): Quick change (quick_change)
  quilt: ['games'],   // game jam: Patchwork Quilt
  card_box: ['games'],   // game jam: The Card Box
  paint_pots: ['games'],   // game jam: Smudge's Studio
  game_jam: ['games'],   // row 2.767: the game jam
  good_jar: ['people'],   // row 2.771: Good things jar
  party_board: ['games', 'learning'],   // row 2.774: the party board game
  relay_run: ['games'],   // row 2.754: Relay Run
  kitchen_measures: ['tools'],   // second game jam (2026-12-24): Kitchen measures
  recipe_book: ['tools'],   // row 2.807 (2026-12-25): the Recipe book
  progress: ['tracking'], calculator: ['tools'], reading_log: ['tracking'], scoreboard: ['tracking', 'games'],
  charts: ['tracking', 'visual'],   // (2026-10-07, row 2.62) what played, drawn: keeping track, and something to look at
  play_objects: ['tracking', 'visual'],   // (2026-10-07, row 2.62 step 4) the same, as a stack, a pie or posters in a room
  bricks: ['3d', 'visual'],   // bricks module (row 2.76): every Nimrod part, one module, under the 3D chip
  brickbuilder: ['3d', 'tools'], buildit: ['games', '3d'], buildpieces: ['games', '3d', 'learning'],   // brick builder (2026-10-09): make a model; Build it
  electronics: ['games', 'learning', 'tools'],   // row 2.758: wire an ESP32 on the screen
  synth: ['learning', 'tools'],   // row 2.873: wire up a sound and play it
  instruments: ['learning', 'tools'],   // row 2.876: pick a sound and play it
  drum_pads: ['learning', 'tools'],   // row 2.876: sixteen pads to play
  clips: ['learning', 'tools'],   // row 2.876: loops to start and stop
  stems: ['learning', 'tools'],   // row 2.876: a song taken apart, to mix while it plays
  songs: ['learning', 'tools'],   // row 2.878: a song made of clips placed at bars
  video_maker: ['tools'],   // row 2.878: your own videos, cut and layered
  drawing: ['tools'],   // row 2.878: draw with shapes, or change one of our drawings
  studio: ['tools'],   // row 2.876: a real mixer or controller moving the music here, usable without seeing the screen
  pico: ['tools'],   // row 2.918: a small board on a USB cable, as a box with wires
  bedtime: ['tools'],   // row 2.876: a lullaby, and a house whose windows go dark one by one
  mixing_board: ['tools'],   // row 2.876: how loud each panel is
  the_pass: ['games'],   // row 2.772: The Pass
  greeting_card: ['people', 'visual'],   // row 2.772: Make a Card
  spell_it_out: ['people', 'tools'],   // row 2.772: Spell It Out
  ask_picture: ['learning', 'visual'],   // a question answered with a picture
  hello_window: ['learning', 'visual'],   // row 2.772: a window onto a town somewhere in the world
  indoor_weather: ['visual', 'tools'],   // row 2.771: Indoor weather, rain and other sounds made here
  stackline: ['games'], fill_plate: ['games', 'learning'], brickmosaic: ['games', 'visual'],   // brick games (2026-10-10): Stack to the line; Brick mosaic
  sortbricks: ['games'],   // brick games (2026-10-10): Sort the bricks (sortbricks)
  town: ['visual', 'scenes'],   // town (2026-10-12): the theme's town, a place to look at and rearrange
  story: ['visual'],   // story (2026-10-12): Story time, a picture story read aloud
  whoswho: ['games'],   // Design's game ideas (2026-10-12): Who's who (whoswho)
  what_to_wear: ['tools', 'visual'],   // game jam, round two (2026-12-24): What to wear (what_to_wear)
  dressup: ['games'],   // Design's game ideas (2026-10-12): Dress-up (dressup)
  voice_review: ['tracking'], nimrod: ['tools', 'ai'], devices: ['tools'], settings: ['tools'], whats_new: ['tools'], whats_left: ['tracking', 'tools', 'ai'], library: ['tools'],
  profile: ['people', 'ai'], voice_model: ['ai', 'tools'],
  adventure: ['games', 'ai'],   // (2026-10-12) talk with the town, or a free-form story: a game, told by an AI
  themes: ['visual', 'tools'],   // (2026-10-06) the theme picker as a panel: something to look at, and a setting
  people: ['people'], helper: ['ai', 'tools'],
});
export function categoriesFor(entry) {
  const own = MODULE_CATEGORIES[entry && entry.type];
  if (Array.isArray(own) && own.length) return [...own];
  const g = GROUP_CATEGORY[entry && entry.group];
  return g ? [g] : ['tools'];
}

// ---------------------------------------------------------------------------------------------------
// THE ITEMS (pure). One shape for every kind:
//   { key, kind, id, title, lead, why, needs, note, use, cats, type, settings, placeable, why_not, link }
// `type` is the module a pick puts in the place; `settings` the one choice made on it (a scene).
// `lockKey` is what the Nimrod Game is asked about (only modules are ever locked — unlocks.js).
// ---------------------------------------------------------------------------------------------------
const KIND_LABELS = Object.freeze({ module: 'Module', furniture: 'Furniture', page: 'Settings page' });
export const kindLabel = (k) => KIND_LABELS[k] || k;
const FURNITURE_WHY_NOT = 'A piece of furniture goes in a room. It cannot take a panel’s place. The rooms come '
  + 'with furniture. Putting one piece into a room of your own is not built yet.';

// `keep`: types listed even when they are in alpha and this login is not shown those (what a switched panel was before).
export function moduleItems({ catalog = CATALOG, manifests = listManifests(), keep = [] } = {}) {
  const registered = new Set((manifests || []).map((m) => m && m.type).filter(Boolean));
  return catalog.filter((c) => registered.has(c.type) && !NOT_FOR_CAREGIVERS[c.type] && (isOffered(c.type, catalog) || keep.includes(c.type))).map((c) => ({
    key: `module:${c.type}`, kind: 'module', id: c.type, type: c.type, title: titleFor(c, manifests),
    lead: c.lead, why: c.why, needs: c.needs, note: c.note || '', use: c.use, group: c.group,
    cats: categoriesFor(c), settings: null, placeable: true, whyNot: '', link: '', lockKey: `module:${c.type}`,
    stage: stageOf(c.type, catalog),   // live or beta (2026-10-14)
    // bricks module: a catalog entry's own page (Bricks: every part, on the bricks page) -- "See every brick".
    ...(typeof c.page === 'string' && c.page ? { page: c.page } : {}),
  }));
}

/**
 * bricks module (row 2.76): an OLD per-part key (`brick:<id>`, the library's cards before there was one Bricks
 * module) as the Bricks module's item with that part chosen -- or null. `items`: the library's items, to find it in.
 */
export function brickKeyItem(key, items = []) {
  const m = String(key || '').startsWith('brick:') ? migrateBrickRef(key) : null;
  const it = m ? (items || []).find((x) => x && x.key === `module:${m.type}`) : null;
  return it ? { ...it, settings: m.settings } : null;
}

// THE ROOMS WERE LISTED HERE, a card each, until 2026-12-27 (row 2.832). Mike: "once the two examples work, the 6 can come off
// the modules page". A room is a dashboard's background now (home_profile.js sceneChoices), beside the places. The Room module
// keeps its own card, and its "Which room" setting has the same six, so a panel or a dashboard with one of them is as it was.
// The live scenes left the same way on 2026-10-18 (row 2.103, Mike: "Every theme doesn't need listed separately and the themes
// we have now are replacing the live wallpapers from before"): the Themes module chooses one.

export function furnitureItems({ furniture = FURNITURE, groups = FURNITURE_GROUPS } = {}) {
  const groupOf = (id) => (groups.find(([, ids]) => ids.includes(id)) || ['Furniture'])[0];
  return Object.entries(furniture || {}).map(([id, f]) => ({
    key: `furniture:${id}`, kind: 'furniture', id, type: null, title: f.label,
    lead: `${groupOf(id)}: ${f.on === 'wall' ? 'hangs on the wall' : 'stands on the floor'}.`,
    why: 'One of the pieces the rooms are built from, drawn with Claude Design.',
    needs: 'A room.', note: '', use: null, group: null, cats: ['furniture'], settings: null,
    placeable: false, whyNot: FURNITURE_WHY_NOT, link: '', lockKey: `furniture:${id}`,
    stage: stageOf('room'),   // the rooms' pieces go with the rooms
  }));
}

// ---------------------------------------------------------------------------------------------------
// THE AI SET'S TWO SETTINGS PAGES (2026-10-04). Mike asked for the voice-model steps as a module "maybe just a
// part of the AI module? Or in a set of AI modules?" The set is the "AI" chip: Nimrod, the profile card (AI
// characters), the Voice model module - and these two. MODULES OR LINKS? Argued, both ways:
//   AS MODULES: one shape for everything in the set, and a panel could sit on a dashboard showing the state
//   (key set or not, today's spending against the limit; the wake phrase in force).
//   AS LINKS, and it decides it: both are ACCOUNT or DEVICE settings, not something to look at. The Claude page
//   is a form for a secret key that is typed on a keyboard, and page_links.js already rules that on a screen it
//   shows its address and a code to scan, never opens; a panel would be that same address card taking a place on
//   a dashboard for good. The wake phrases are rows in the settings menu (Voice, its own tab since 2026-12-10), per person, beside the other
//   speech rows - a second editor for them in a panel would be two things to keep in step (devices.js's rule).
// So they are in the library, findable under AI and by search, as "settings pages": not for a panel's place
// (like furniture, said rather than hidden), each with the one way in that fits where you are.
// ---------------------------------------------------------------------------------------------------
const MENU_TAB_WORDS = Object.freeze({ module: 'This panel', access: 'Accessibility', audio: 'Sound', calls: 'Calls', display: 'Display', theme: 'Theme',
  devices: 'Devices', voice: 'Voice', people: 'People', screen: 'This screen' });   // voice: its own tab, 2026-12-10
export const menuTabWord = (tab) => MENU_TAB_WORDS[tab] || String(tab || '');
const PAGE_WHY_NOT ='This is a settings page, not a panel. You open it. You do not put it on a dashboard.';
export const AI_PAGES = Object.freeze([
  Object.freeze({ id: 'claude', title: 'Claude on this account', path: CLAUDE_PAGE, menuTab: null,
    lead: 'Claude for one account: the key, which model talks, and the daily limit.',
    why: 'For an account whose owner chose to pay for Claude. The key is kept on the site\'s server for that account '
      + 'only, never in a screen’s browser. Everybody else keeps the free default: an AI on their own computer.',
    needs: 'A key from Anthropic (it is called an API key there), typed on a phone or computer.' }),
  Object.freeze({ id: 'wake', title: 'Wake phrases', path: '', menuTab: 'voice',
    lead: 'What you say first, so the screen knows a command is coming.',
    why: 'Each person’s own words for “computer please”. They sit beside the person’s other speech settings. You change '
      + 'them in the settings menu, so nothing else on a dashboard has to move.',
    needs: 'Spoken commands turned on for the person. The settings show when the menu is set to “Everything”.' }),
]);
export function pageItems({ pages = AI_PAGES } = {}) {
  return (pages || []).map((p) => ({
    key: `page:${p.id}`, kind: 'page', id: p.id, type: null, title: p.title, lead: p.lead, why: p.why, needs: p.needs,
    note: '', use: null, group: null, cats: ['ai'], settings: null, placeable: false, whyNot: PAGE_WHY_NOT, link: '',
    // Never locked: a settings page is not a thing the Nimrod Game hands out.
    path: p.path || '', menuTab: p.menuTab || null, lockKey: null,
    stage: p.stage || (p.path ? pageStageOf(p.path) : 'live'),   // a settings page is as live as the page it opens
  }));
}

// *** ONLY WHAT YOU CAN OPEN (row 2.158, Mike 2026-10-31). *** "Things like wake phrases shouldn't be in the list of
// modules or they should be modules you can open. There is no sense having modules listed that you cant open. Unless
// they are usable in other ways I'm unaware of." The "Wake phrases" settings page is menu rows, not a page: it leaves
// the list, and the settings menu's Devices tab is its home. "Claude on this account" stays: it is a page, and it opens.
// THE FURNITURE IS THE OPEN QUESTION, NOT DECIDED HERE: it is listed because Mike named it (2026-10-02, "categories like
// games, learning, visual, furniture, 3d"), as something to add, but nothing here can add a piece to a room yet. Either
// it gets a "Put it in a room" or it leaves too; that is his call (MIKE_CHANGE_LIST row 2.158).
// *** DECIDED 2026-11-24 (Mike, note GO 2): "All the design assets are still listed as individual modules on the site." ***
// The furniture LEAVES the Modules list (and its "Furniture" chip): a piece of a scene is not something to put on a screen,
// it belongs in the asset library (row 2.180), which is where `furnitureItems` is kept for. The rooms still
// come furnished.
export const openable = (it) => !!it && (it.kind !== 'page' || !!it.path);
export function libraryItems(opts = {}) {
  // bricks module (row 2.76): no card per published part any more -- the Bricks module (a module item) is all of them.
  // In alpha, a module's presets go off the list with it.
  const offered = presetItems(opts).filter((it) => !it.type || isOffered(it.type));
  return [...moduleItems(opts), ...offered, ...pageItems(opts)].filter(openable);
}

// *** TEXT (note FD 3, gated: a preset of Button, not a second module; Mike, row 2.218). *** A module listed again with the
// settings it starts with. "Text" is a Button with plain words, lined up on the left, at
// medium size: everything else about it is the Button's own settings, and a fix to one is a fix to both.
export const TEXT_PRESET = Object.freeze({ style: 'plain', frame: 'none', image: '', wordsAlign: 'left', wordsSize: 'medium',
  label: 'Your words here' });
export function presetItems({ manifests = listManifests() } = {}) {
  const has = (t) => (manifests || []).some((m) => m && m.type === t);
  const out = [];
  if (has('button')) {
    out.push({ key: 'preset:button:text', kind: 'preset', id: 'button:text', type: 'button', title: 'Text',
      lead: 'Words on the screen: a note, a heading, a reminder.',
      why: 'A Button set up as plain words. Change the words, their size, where they line up, the font and the colors in its '
        + 'settings, or press them in Edit to change them where they are.',
      needs: 'Nothing.', note: '', use: 'touch', group: 'comfort', cats: ['visual'],
      settings: { ...TEXT_PRESET }, placeable: true, whyNot: '', link: '', lockKey: 'module:button', stage: stageOf('button') });
  }
  // (row 2.223) Facts, Quotes and Words: Did you know with "Show only these" set, the way Text is a Button.
  if (has('didyouknow')) {
    for (const p of RESEARCH_PRESETS) {
      out.push({ key: `preset:didyouknow:${p.show}`, kind: 'preset', id: `didyouknow:${p.show}`, type: 'didyouknow', title: p.title,
        lead: p.lead, why: 'Did you know, showing only these. Its settings choose the topics and how often a new one comes.',
        needs: 'Nothing.', note: '', use: 'watch', group: 'practice', cats: ['learning'],
        settings: { show: p.show }, placeable: true, whyNot: '', link: '', lockKey: 'module:didyouknow', stage: stageOf('didyouknow') });
    }
  }
  return out;
}
export const RESEARCH_PRESETS = Object.freeze([
  Object.freeze({ show: 'fact', title: 'Facts', lead: 'A fact at a time, each checked against a source.' }),
  Object.freeze({ show: 'quote', title: 'Quotes', lead: 'Things people said or wrote, with who and where.' }),
  Object.freeze({ show: 'word', title: 'Words', lead: 'A word at a time: what it means, and an example.' }),
  Object.freeze({ show: 'proverb', title: 'Folk wisdom', lead: 'A proverb at a time: whose it is, and when somebody wrote it down.' }),
  Object.freeze({ show: 'verse', title: 'Bible verse of the day', lead: 'One verse a day, each checked against its Bible.' }),
]);

// ---------------------------------------------------------------------------------------------------
// FILTER, SEARCH AND SORT (pure).
// ---------------------------------------------------------------------------------------------------
export const SORTS = Object.freeze([
  Object.freeze({ id: 'name', label: 'By name' }),
  Object.freeze({ id: 'recent', label: 'Recently used' }),
  Object.freeze({ id: 'most', label: 'Most used' }),
]);
export const USE_FILTERS = Object.freeze([
  Object.freeze({ id: 'any', label: 'Anything' }),
  ...Object.entries(USE).map(([id, u]) => Object.freeze({ id, label: u.label })),
]);
const catLabel = (id) => (CATEGORIES.find((c) => c.id === id) || {}).label || id;
export function haystack(it) {
  // (2026-12-13) And the other names it goes by, from its manifest (`alsoKnownAs`: To-do is "tasks", "checklist").
  let aka = [];
  try { aka = getManifest(it.type)?.alsoKnownAs || []; } catch { aka = []; }
  return [it.title, it.lead, it.why, it.needs, it.note, it.type, it.id, kindLabel(it.kind), ...(it.cats || []).map(catLabel), ...aka, jamWords(it.type)]
    .filter(Boolean).join(' ').toLowerCase();
}
// The two facets, as sort_filter.js takes them: a category is a TAG (decision 3), "asks of them" is the catalog's `use`.
export const LIBRARY_FACETS = Object.freeze([
  Object.freeze({ id: 'category', label: 'Categories', any: 'all', test: (it, v) => (it.cats || []).includes(v) }),
  Object.freeze({ id: 'use', label: 'Asks of them', any: 'any', test: (it, v) => it.use === v }),
]);
/** Every typed word must appear somewhere in the item's words, any order, any case. The jam's mini games are in the Game jam, and here
 *  only when something is typed (jam_games.js). */
export function filterItems(items, { category = 'all', use = 'any', query = '' } = {}) {
  return filterWith(String(query || '').trim() ? items : (items || []).filter((it) => !inJam(it.type)), { query, text: haystack, facets: LIBRARY_FACETS, picked: { category, use } });
}
// The orders, as sort_filter.js takes them. `usage` (the ctx): { recent: [type...] newest first, counts: { type: n } }.
// Ties go by name.
const byName = byText((it) => it.title);
const recentRank = (it, usage) => {
  const recent = Array.isArray(usage && usage.recent) ? usage.recent : [];
  const i = it.type ? recent.indexOf(it.type) : -1;
  return i < 0 ? Infinity : i;
};
const useCount = (it, usage) => (it.type && Number(((usage && usage.counts) || {})[it.type])) || 0;
const LIBRARY_SORTS = Object.freeze([
  Object.freeze({ id: 'name', compare: byName }),
  Object.freeze({ id: 'recent', compare: (a, b, u) => (recentRank(a, u) - recentRank(b, u)) || byName(a, b) }),
  Object.freeze({ id: 'most', compare: (a, b, u) => (useCount(b, u) - useCount(a, u)) || byName(a, b) }),
]);
/** `usage`: { recent: [type...] newest first, counts: { type: n } }. Ties go by name. */
export function sortItems(items, sort = 'name', usage = {}) {
  return sortWith(items, sort, LIBRARY_SORTS, usage);
}

/** What was typed is somebody's name for a thing: one CALLED that comes before the ones whose words only mention it ("settings"
 *  is in the words of forty others). Exactly that name, then a name starting with it, then the rest in the order given. Pure. */
export function namedFirst(items, query = '') {
  const q = normName(query);
  if (!q) return items;
  const rank = (it) => { const n = normName(it.title); return n === q ? 0 : n.startsWith(q) ? 1 : 2; };
  return [0, 1, 2].flatMap((r) => items.filter((it) => rank(it) === r));
}

// ---------------------------------------------------------------------------------------------------
// NAMES, AS SOMEBODY SAYS THEM (for the AI actions): "the clock module", "Word Forge", "word_forge".
// ---------------------------------------------------------------------------------------------------
export function normName(s) {
  return String(s || '').toLowerCase().replace(/[’'"“”]/g, '').replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(the|a|an|my|module|panel|one|please|now)\b/g, ' ').replace(/\s+/g, ' ').trim();
}
/** A module type from what somebody called it, or null. Only modules the library offers. */
export function resolveModuleName(name, { manifests = listManifests(), catalog = CATALOG } = {}) {
  const n = normName(name);
  if (!n) return null;
  const types = moduleItems({ catalog, manifests });
  const variants = new Set([n, n.replace(/s$/, ''), `${n}s`]);
  const hit = types.find((it) => variants.has(normName(it.type.replace(/_/g, ' '))) || variants.has(it.type)
    || variants.has(normName(it.title)) || variants.has(normName(getManifest(it.type)?.title || '')));
  return hit ? hit.type : null;
}
/** A panel ({ id, type, title }) from an id, a title or a module's name. */
export function resolvePanel(where, panels = [], opts = {}) {
  const raw = String(where || '').trim();
  if (!raw || !Array.isArray(panels)) return null;
  const exact = panels.find((p) => p && p.id === raw);
  if (exact) return exact;
  const n = normName(raw);
  if (!n) return null;
  const byTitle = panels.find((p) => p && normName(p.title) === n);
  if (byTitle) return byTitle;
  const type = resolveModuleName(raw, opts);
  return panels.find((p) => p && (p.type === type || normName(String(p.type).replace(/_/g, ' ')) === n)) || null;
}
/** "calendar where the clock is" / "calendar | clock" -> { module, where }. */
export function parsePlaceArg(arg) {
  const s = String(arg || '').trim().replace(/^["“']|["”']$/g, '').replace(/[.!?]+$/, '');
  const m = s.match(/^(.+?)\s+where\s+(.+?)(?:\s+is(?:\s+now)?)?$/i)
    || s.match(/^(.+?)\s*[|,;]\s*(.+)$/)
    || s.match(/^(.+?)\s+(?:in place of|instead of)\s+(.+)$/i)
    || s.match(/^(.+?)\s+(?:in|into|over)\s+(.+)$/i);
  return m ? { module: m[1].trim(), where: m[2].trim() } : null;
}
/** "clock to calculator" / "clock for calculator" / "clock | calculator" -> { from, to }. */
export function parseSwapArg(arg) {
  const s = String(arg || '').trim().replace(/^["“']|["”']$/g, '').replace(/[.!?]+$/, '');
  const m = s.match(/^(.+?)\s+(?:to|for|with|into)\s+(.+)$/i) || s.match(/^(.+?)\s*[|,;]\s*(.+)$/);
  return m ? { from: m[1].trim(), to: m[2].trim() } : null;
}

// ---------------------------------------------------------------------------------------------------
// THE AI ACTIONS (nimrod_ai.js `registerAIAction`). Mike: *"If you have AI hooked up, you'd want to be able
// to say something like put the calendar module where the clock module is now, please."* Asked for, never
// taken: they wait for a press like every other AI action. Both end in the SAME place as the Switch
// module button — the library in that panel's place, the module picked — so the Nimrod Game's lock is
// asked exactly as it is for a press, and a locked module shows its ways to unlock instead.
//   place  [[place <module> where <panel>]]   the panel becomes that module
//   swap   [[swap <panel> to <module>]]       the same move, named from the panel's side
// WHY TWO NAMES FOR ONE MOVE: a small local model is better at copying the shape the person's sentence
// already had than at reordering it; "swap the clock for the calculator" and "put the calculator where the
// clock is" are both common. (Exchanging two panels' places is a different move and needs the arrangement
// to say where each one is; not built.)
// The panels are ASKED FOR on the bus (`PANEL_LIST_TOPIC`, answered synchronously by the kiosk), so a
// request naming a panel that is not on this screen is ignored before it is ever offered as a button.
// ---------------------------------------------------------------------------------------------------
function askPanels(env) {
  if (Array.isArray(env && env.panels)) return env.panels;
  let list = null;
  try { env?.publish?.(PANEL_LIST_TOPIC, { reply: (l) => { list = Array.isArray(l) ? l : []; } }); } catch { list = null; }
  return list;
}
const moduleTitle = (type) => titleFor({ type, title: (CATALOG.find((c) => c.type === type) || {}).title }, listManifests());
function placeValue(module, where, env) {
  const type = resolveModuleName(module);
  if (!type) return null;
  const panel = resolvePanel(where, askPanels(env) || []);
  return panel ? { type, panel } : null;
}
const offeredTypes = () => CATALOG.filter((c) => !NOT_FOR_CAREGIVERS[c.type] && isOffered(c.type)).map((c) => c.type).join(', ');
export const LIBRARY_AI_ACTIONS = Object.freeze([
  Object.freeze({
    name: 'place', args: '<module> where <panel>',
    // Read when it is asked for, so the AI is told of the modules this login is shown.
    get help() { return `put a module where a panel on this screen is (the panel's own settings are kept for switching back). Modules: ${offeredTypes()}`; },
    check: (arg, env) => {
      const p = parsePlaceArg(arg);
      const v = p && placeValue(p.module, p.where, env);
      return v ? `${v.type} where ${v.panel.id}` : null;
    },
    describe: (value, env) => {
      const p = parsePlaceArg(value); const v = p && placeValue(p.module, p.where, env);
      return v ? `Put ${moduleTitle(v.type)} where ${v.panel.title || moduleTitle(v.panel.type)} is` : 'Put a module in a panel’s place';
    },
    run: (value, env) => {
      const p = parsePlaceArg(value); const v = p && placeValue(p.module, p.where, env);
      if (v) env?.publish?.(PLACE_MODULE_TOPIC, { id: v.panel.id, type: v.type, from: 'ai' });
    },
  }),
  Object.freeze({
    name: 'swap', args: '<panel> to <module>',
    help: 'switch a panel on this screen to another module, in the same place (the same move as place)',
    check: (arg, env) => {
      const p = parseSwapArg(arg);
      const v = p && placeValue(p.to, p.from, env);
      return v ? `${v.panel.id} to ${v.type}` : null;
    },
    describe: (value, env) => {
      const p = parseSwapArg(value); const v = p && placeValue(p.to, p.from, env);
      return v ? `Switch ${v.panel.title || moduleTitle(v.panel.type)} to ${moduleTitle(v.type)}` : 'Switch a panel to another module';
    },
    run: (value, env) => {
      const p = parseSwapArg(value); const v = p && placeValue(p.to, p.from, env);
      if (v) env?.publish?.(PLACE_MODULE_TOPIC, { id: v.panel.id, type: v.type, from: 'ai' });
    },
  }),
]);
let aiOffs = null;
/** Registers `place` and `swap` with the AI's allow-list (once; again is a no-op). Returns the unregister. */
export function registerLibraryAIActions() {
  if (aiOffs) return aiOffs.off;
  const offs = LIBRARY_AI_ACTIONS.map((a) => registerAIAction(a));
  aiOffs = { off: () => { offs.forEach((f) => { try { f(); } catch { /* gone */ } }); aiOffs = null; } };
  return aiOffs.off;
}

// ---------------------------------------------------------------------------------------------------
// THE SETTINGS (Rule 1), declared here so the module and the switch host read the same ones.
//   sort 'name'       decision 6.
//   scan 'follow'     decision 4, through the person's own "How you choose things" (settings_fields.js
//                     CHOOSE_MODE_FIELD, 6fd7575): "point and click" (everybody's default) walks one stop at a
//                     time; "step through" (for a switch) scans rows, then the things in a row. One choice for
//                     every long list, rather than a second switch here that could disagree with it; "Off" and
//                     "Rows" are still here for a library that should differ.
//   cardSize 'medium' 150 px cards: four across a quarter of a 1280 screen, a title readable at arm's length.
//   idleMs 120000     decision 5.
// ---------------------------------------------------------------------------------------------------
export const CARD_SIZES = Object.freeze({ small: 112, medium: 150, large: 210 });
export const LIBRARY_DEFAULTS = Object.freeze({ sort: 'name', scan: 'follow', cardSize: 'medium', idleMs: 120000 });
export const LIBRARY_SETTINGS = Object.freeze([
  { key: 'sort', label: 'Order', kind: 'choice', default: LIBRARY_DEFAULTS.sort, level: 'essential',
    options: SORTS.map((s) => ({ value: s.id, label: s.label })),
    help: 'How the library is ordered. The few you used last are always in the row at the top as well.' },
  { key: 'scan', label: 'Switch scanning', kind: 'choice', default: LIBRARY_DEFAULTS.scan, level: 'standard',
    options: [{ value: 'follow', label: 'As “How you choose things” says' }, { value: 'off', label: 'Off — one thing at a time' },
      { value: 'rows', label: 'Rows, then the things in a row' }],
    help: 'For a switch: move a row at a time, then go into the row you want. You do not have to go through every card in turn.' },
  { key: 'cardSize', label: 'Card size', kind: 'choice', default: LIBRARY_DEFAULTS.cardSize, level: 'standard',
    options: [{ value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'large', label: 'Large' }],
    help: 'Bigger cards are easier to read and to hit; smaller ones fit more on the screen.' },
  { key: 'idleMs', label: 'In another panel’s place, put that panel back after', kind: 'choice', default: LIBRARY_DEFAULTS.idleMs,
    level: 'standard',
    options: [{ value: 60000, label: '1 minute' }, { value: 120000, label: '2 minutes' }, { value: 300000, label: '5 minutes' },
      { value: 0, label: 'Never' }],
    help: 'When Switch module opens the library in a panel’s place and nobody touches it, the panel comes back by itself.' },
]);

// ---------------------------------------------------------------------------------------------------
// THE GRID (DOM). `mountLibrary(root, opts)` -> { verb, next, prev, select, back, refresh, destroy, __probe }.
//   items      [] or () => []          what to show (libraryItems)
//   moreItems  async () => []          added when it resolves (anything a host fetches; the bricks list was, until row 2.76)
//   host       { mode: 'switch'|'panel'|'add', target: { id, type, title, base }, usage(), place(item), cancel(why),
//                bigger(), focus, autoPlace,
//                detailsBeside() }   — null: browse only (nothing can be put anywhere)
//              detailsBeside() true: the host shows a thing's details itself, so one press on a card it can place
//              puts it there and the list stays in view (the Modules page on a phone, 2026-12-23).
//              'add' (row 2.145, adding a module, stage 2; 2026-11-02): the one editor's Add. Like 'switch' (in a
//              panel's place, Cancel first, back and the wait cancel), but a pick ADDS a module; no target, no Bigger,
//              no "Over the dashboard" (LIBRARY_ADD_WORDS).
//   gate       an unlocks.js gate handle (or null: everything open)
//   prefs      { sort, scan, cardSize, idleMs, category, use } ; onPrefs(patch) saves a change
//   say(text)  reads a detail aloud (optional)
//   keys       true: handle arrow keys / Enter / Escape itself (a page with no input runtime). A key the
//              page's own keyboard already took (defaultPrevented) is left alone, so nothing moves twice.
//   isScreen   true on a real screen (ctx.isScreen): a settings page shows its address and a code to scan,
//              never opens (page_links.js). Off a screen it opens in a new tab.
//   openMenuTab(tab)  opens the settings menu on a tab (a settings page that is menu rows); absent, the
//              details name the tab instead.
//   betaShow   'section' | 'hide', or a getter (beta.js BETA_FIELD): beta things after the rest in their own
//              section (the default), or left out with a line saying how many. Read at every draw.
//   onBetaShow(v)  saves the choice when it is changed from the grid ("Hide these" / "Show them"); absent, the grid
//              has no such buttons and the choice is the ⚙ menu's.
// ---------------------------------------------------------------------------------------------------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CSS_ID = 'library-css';
const CSS = `
.lib{box-sizing:border-box;height:100%;width:100%;display:flex;flex-direction:column;gap:6px;padding:10px;
  color:var(--text);background:transparent;font:inherit;position:relative;overflow:hidden;min-height:0}
.lib *{box-sizing:border-box}
.lib button,.lib select,.lib input{font:inherit;color:var(--text)}
.lib-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lib-head h3{margin:0;font-size:1.05rem;flex:1 1 auto;min-width:6em}
.lib-btn{border:1px solid var(--see-line,var(--border));background:var(--see-btn-on,var(--surface-alt,var(--surface)));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);border-radius:10px;padding:6px 12px;
  cursor:pointer;min-height:40px}
.lib-btn[disabled]{opacity:.55;cursor:default}
.lib-btn.primary{border-color:var(--accent);font-weight:600}
/* (themes, 2026-10-06) The search box, the Order list, the Filters row, the chip rows and the chips are drawn by
   sort_filter.js and wear its look (.sf-*, the rules that were here, moved there unchanged). */
.lib-small{font-size:.85rem;color:var(--text-muted)}
.lib-row .lib-label{align-self:center;flex:0 0 auto}
/* CHOSEN (the selected card) is a 2px edge INSIDE, in the theme's --focus -- its accent, made to clear 3:1 on every
   surface (theme.js); the raw --accent measured 2.83:1 at worst, in default (2026-10-04). The switch cursor (.is-scan,
   below) is a ring OUTSIDE, offset, in --scan-ring: on a light theme the two share a hue, and inside-edge vs.
   outside-ring is what tells "chosen" from "lit". A pressed chip is the same edge (sort_filter.js). */
.lib-grid{flex:1 1 auto;min-height:0;overflow:auto;display:grid;gap:8px;align-content:start;padding:2px;
  grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--lib-card,150px)),1fr))}
.lib-card{display:flex;flex-direction:column;align-items:flex-start;gap:3px;text-align:left;border:1px solid var(--see-line,var(--border));
  background:var(--see-btn-on,var(--surface-alt,var(--surface)));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);border-radius:12px;padding:9px 10px;cursor:pointer;min-height:84px}
.lib-card[aria-selected=true]{border-color:var(--focus, var(--accent));box-shadow:inset 0 0 0 1px var(--focus, var(--accent))}
.lib-card .t{font-weight:600;line-height:1.2}
.lib-card .l{font-size:.85rem;color:var(--text-muted);line-height:1.25;display:-webkit-box;-webkit-line-clamp:3;
  -webkit-box-orient:vertical;overflow:hidden}
.lib-badge{font-size:.75rem;border:1px solid var(--border);border-radius:999px;padding:0 7px;color:var(--text-soft,var(--text-muted))}
.lib-card.is-off .t{color:var(--text-muted)}
.lib .aip{flex:1 0 100%}
.lib .is-scan{outline:3px solid var(--scan-ring, var(--highlight));outline-offset:2px}
.lib .is-row{outline:2px dashed var(--scan-ring, var(--highlight));outline-offset:2px;border-radius:12px}
.lib-detail{position:absolute;left:8px;right:8px;bottom:8px;max-height:72%;overflow:auto;background:var(--surface);
  border:2px solid var(--accent);border-radius:14px;padding:12px 14px;z-index:2}
.lib-detail[hidden]{display:none}
.lib-detail h4{margin:0 0 4px;font-size:1.05rem}
.lib-detail p{margin:4px 0}
.lib-detail .lib-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.lib-note{min-height:1.2em}
.lib-empty{grid-column:1/-1;padding:12px;color:var(--text-muted)}
/* LIVE AND BETA (2026-10-14): the beta section's heading and the "hidden" line span the grid; the badge is the same
   pill as the others, its words carry the meaning (never a color alone). */
.lib-beta{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;padding:10px 4px 2px;
  border-top:1px solid var(--border);margin-top:4px;font-size:.88rem;color:var(--text-muted)}
.lib-beta b{color:var(--text);font-size:.95rem}
.lib-beta a{color:var(--link, var(--text));display:inline-flex;align-items:center;min-height:44px}
.lib-badge.is-beta{font-weight:700;color:var(--text)}
`;
function ensureCss(doc) {
  if (!doc || doc.getElementById(CSS_ID)) return;
  const st = doc.createElement('style');
  st.id = CSS_ID;
  st.textContent = CSS;
  (doc.head || doc.documentElement).append(st);
}
const RECENT_MAX = 6;   // kiosk.js SWITCH_RECENT_MAX argues six
// (row 2.145, adding a module, stage 2; 2026-11-02) What the library says when the one editor's Add opens it.
export const LIBRARY_ADD_WORDS = Object.freeze({
  title: 'Add to this dashboard',
  cancel: 'Cancel',
  cancelTitle: 'nothing is added',
  place: 'Add it',
  then: ' and add it',
  placing: (t) => `Adding ${t}…`,
  failed: (t) => `${t} could not be added. Nothing changed.`,
});
// (A switch's words for the same three moments, as they were.)
const placingWords = (mode, t) => (mode === 'add' ? LIBRARY_ADD_WORDS.placing(t) : `Putting ${t} here…`);
const failedWords = (mode, t) => (mode === 'add' ? LIBRARY_ADD_WORDS.failed(t) : `${t} could not be put here. Nothing changed.`);

export function mountLibrary(root, {
  items = [], moreItems = null, host = null, gate = null, prefs = {}, onPrefs = null, say = null, keys = true,
  chooseMode = null, isScreen = false, openMenuTab = null, betaShow = null, onBetaShow = null, user = null,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t),
} = {}) {
  const doc = root.ownerDocument;
  ensureCss(doc);
  ensureSortFilterCss(doc);
  const win = doc.defaultView;
  let torn = false;
  const base = () => (typeof items === 'function' ? (items() || []) : [...(items || [])]);
  let extra = [];             // what `moreItems` brought, kept across a refresh
  let all = base();
  const p = { ...LIBRARY_DEFAULTS, category: 'all', use: 'any', ...(prefs || {}) };
  let query = '';
  let detail = null;          // the item whose details are open
  let armed = null;           // 'buy' armed for the open item
  let note = '';
  let busy = false;
  let showMore = false;
  // THE CURSOR. items mode: an index into the flat stops. rows mode: { row, item } (item -1 = the row lit).
  let cur = -1;
  let row = -1; let inRow = -1;
  let idleT = null;
  const mode = host && host.mode ? host.mode : 'browse';
  // How a switch walks it: the library's own choice, or (`follow`) the person's "How you choose things".
  const scanMode = () => {
    if (p.scan === 'rows' || p.scan === 'off') return p.scan;
    let m = 'point';
    try { m = typeof chooseMode === 'function' ? chooseMode() : chooseMode; } catch { m = 'point'; }
    return m === 'step' ? 'rows' : 'off';
  };
  const target = (host && host.target) || null;

  const usage = () => { try { return (host && host.usage && host.usage()) || { recent: [], counts: {} }; } catch { return { recent: [], counts: {} }; } };
  const lockOf = (it) => {
    if (!gate || !it || !it.lockKey) return null;
    try { const s = gate.check(it.lockKey); return s && s.locked ? s : null; } catch { return null; }
  };
  const gateMode = () => { try { return gate ? gate.mode() : 'sandbox'; } catch { return 'sandbox'; } };
  const canPlace = () => !!(host && typeof host.place === 'function');
  const detailsBeside = () => { try { return !!host?.detailsBeside?.(); } catch { return false; } };
  // "Over the dashboard" (2026-10-03): a host that can put a module over its dashboard says so with `overlay(item)`.
  const canOverlay = () => !!(host && typeof host.overlay === 'function');
  const placeWord = mode === 'switch' ? 'Put it here' : mode === 'add' ? LIBRARY_ADD_WORDS.place : 'Use it here';
  // In a panel's place for a moment (Switch module, the editor's Add): Cancel / Keep first, back and the wait put it away.
  const standIn = mode === 'switch' || mode === 'add';

  root.innerHTML = '';
  const el = doc.createElement('div');
  el.className = 'lib';
  el.dataset.mode = mode;
  el.innerHTML = `
    <div class="lib-head" data-lib-head></div>
    <div class="lib-tools sf-tools">
      ${searchBoxHTML({ attr: 'data-lib-q', label: 'Search the library' })}
      ${selectHTML({ attr: 'data-lib-sort', label: 'Order', options: SORTS })}
      <button type="button" class="lib-btn" data-lib-act="more" aria-expanded="false">Filters…</button>
    </div>
    <div class="lib-more sf-more" data-lib-more hidden>
      <label class="lib-small sf-small">Asks of them ${selectHTML({ attr: 'data-lib-use', options: USE_FILTERS })}</label>
      <label class="lib-small sf-small">The game ${selectHTML({ attr: 'data-lib-mode', options: MODE_OPTIONS.map(([id, label]) => ({ id, label })), disabled: !gate })}</label>
      <label class="lib-small sf-small">Switch scanning ${selectHTML({ attr: 'data-lib-scan', options: [{ id: 'follow', label: 'The same way as “How you choose things”' },
        { id: 'off', label: 'One at a time' }, { id: 'rows', label: 'Rows, then items' }] })}</label>
      <label class="lib-small sf-small">Cards ${selectHTML({ attr: 'data-lib-size', options: [{ id: 'small', label: 'Small' }, { id: 'medium', label: 'Medium' },
        { id: 'large', label: 'Large' }] })}</label>
      <span class="lib-small sf-small" data-lib-disclaimer></span>
    </div>
    <div class="lib-row sf-row" data-lib-recent></div>
    <div class="lib-row sf-row" data-lib-cats role="toolbar" aria-label="Categories"></div>
    <div class="lib-small lib-note" data-lib-note role="status" aria-live="polite"></div>
    <div class="lib-grid" data-lib-grid role="listbox" aria-label="Everything you can put here"></div>
    <div class="lib-detail" data-lib-detail hidden></div>`;
  root.append(el);
  const $ = (s) => el.querySelector(s);
  const qEl = $('[data-lib-q]');

  function savePrefs(patch) {
    Object.assign(p, patch);
    try { onPrefs?.(patch); } catch (err) { console.error('library: prefs', err); }
  }
  // LIVE AND BETA (2026-10-14): live first, then beta, each in the chosen order; beta left out when hidden.
  let betaOwn = null;         // the grid's own choice, when the host gave a value rather than a getter
  const betaMode = () => {
    if (betaOwn) return betaOwn;
    try { return betaShowOf(typeof betaShow === 'function' ? betaShow() : betaShow); } catch { return betaShowOf(null); }
  };
  const staged = () => {
    const { live, beta } = splitStages(namedFirst(sortItems(filterItems(all, { category: p.category, use: p.use, query }), p.sort, usage()), query));
    return betaMode() === 'hide' ? { list: live, beta: [], hidden: beta.length } : { list: [...live, ...beta], beta, hidden: 0 };
  };
  const visible = () => staged().list;
  function setBeta(v) {
    if (typeof betaShow !== 'function') betaOwn = betaShowOf(v);
    try { onBetaShow?.(betaShowOf(v)); } catch (err) { console.error('library: beta', err); }
    cur = -1; row = -1; inRow = -1;
    draw();
  }
  // bricks module: an old per-part key (`brick:<id>`) is the Bricks module with that part chosen.
  const byKey = (k) => all.find((it) => it.key === k) || brickKeyItem(k, all);
  function recentItems() {
    const u = usage();
    const out = [];
    const seen = new Set();
    const add = (type, hint) => {
      if (!type || seen.has(type) || (target && type === target.type)) return;
      const it = byKey(`module:${type}`);
      if (!it) return;
      seen.add(type);
      out.push({ it, hint });
    };
    if (target && target.base && target.base !== target.type) add(target.base, 'what this panel was');
    for (const t of (u.recent || [])) { if (out.length >= RECENT_MAX) break; add(t, 'recent'); }
    return out;
  }

  // ---- drawing ----
  function drawHead() {
    const h = $('[data-lib-head]');
    const title = mode === 'add' ? LIBRARY_ADD_WORDS.title
      : mode === 'switch' && target ? `Switch ${target.title || target.type} to…` : LIBRARY_TITLE;
    h.innerHTML = (mode === 'add'
      ? `<button type="button" class="lib-btn primary" data-lib-act="cancel" title="${esc(LIBRARY_ADD_WORDS.cancelTitle)}">${esc(LIBRARY_ADD_WORDS.cancel)}</button>`
      : mode === 'switch' && target
        ? `<button type="button" class="lib-btn primary" data-lib-act="cancel" title="put it back as it was">Keep ${esc(target.title || target.type)}</button>` : '')
      + `<h3>${esc(title)}</h3>`
      + (mode === 'switch' && host && typeof host.bigger === 'function'
        ? '<button type="button" class="lib-btn" data-lib-act="bigger" title="more room to look through">Bigger</button>' : '');
  }
  function cardHtml(it, sel) {
    const lock = lockOf(it);
    const badges = [];
    if (it.stage === 'beta') badges.push(BETA_WORDS.badge);
    if (it.stage === 'alpha') badges.push(ALPHA_WORDS.badge);
    if (it.kind !== 'module') badges.push(kindLabel(it.kind));
    if (lock) badges.push('locked');
    if (!it.placeable && mode !== 'browse') badges.push('not for a panel');
    return `<button type="button" class="lib-card${!it.placeable || lock ? ' is-off' : ''}" role="option" data-lib-key="${esc(it.key)}"
      aria-selected="${sel ? 'true' : 'false'}" data-help="${esc(it.lead)}" data-help-title="${esc(it.title)}"${it.stage === 'beta' || it.stage === 'alpha' ? ` data-lib-stage="${it.stage}"` : ''}>
      <span class="t">${esc(it.title)}</span><span class="l">${esc(it.lead)}</span>
      ${badges.length ? `<span>${badges.map((b) => `<span class="lib-badge${(b === BETA_WORDS.badge && it.stage === 'beta') || (b === ALPHA_WORDS.badge && it.stage === 'alpha') ? ' is-beta' : ''}">${esc(b)}</span>`).join(' ')}</span>` : ''}</button>`;
  }
  // The beta section's heading: what it is, in one line, the way to say what you think (not on a screen: a link there
  // could only open over the dashboard), and Hide when the host can keep that choice.
  const feedbackHtml = () => (isScreen ? ''
    : `<a href="${esc(FEEDBACK_HREF)}" target="_blank" rel="noopener" data-lib-act="feedback">${esc(BETA_WORDS.feedback)}</a>`);
  function betaHeadHtml() {
    return `<div class="lib-beta" data-lib-beta-head><b>${esc(BETA_WORDS.heading)}</b><span>${esc(BETA_WORDS.line)}</span>${feedbackHtml()}${
      typeof onBetaShow === 'function' ? `<button type="button" class="lib-btn" data-lib-act="beta-hide">${esc(BETA_WORDS.hide)}</button>` : ''}</div>`;
  }
  function betaHiddenHtml(n) {
    return n > 0 ? `<div class="lib-beta" data-lib-beta-hidden="${n}"><span>${esc(hiddenWords(n))}</span>${
      typeof onBetaShow === 'function' ? `<button type="button" class="lib-btn" data-lib-act="beta-show">${esc(BETA_WORDS.show)}</button>` : ''}</div>` : '';
  }
  function draw() {
    if (torn) return;
    drawHead();
    el.style.setProperty('--lib-card', `${CARD_SIZES[p.cardSize] || CARD_SIZES.medium}px`);
    $('[data-lib-sort]').value = p.sort;
    $('[data-lib-use]').value = p.use;
    $('[data-lib-scan]').value = p.scan;
    $('[data-lib-size]').value = p.cardSize;
    const gm = gateMode();
    $('[data-lib-mode]').value = gm;
    $('[data-lib-disclaimer]').textContent = gm === 'sandbox' ? 'Sandbox: nothing is locked.' : POINTS_DISCLAIMER;
    $('[data-lib-more]').hidden = !showMore;
    $('[data-lib-act="more"]').setAttribute('aria-expanded', String(showMore));
    const rec = recentItems();
    const rEl = $('[data-lib-recent]');
    rEl.hidden = !rec.length;
    rEl.innerHTML = rec.length ? `<span class="lib-small lib-label">Recent</span>${rec.map(({ it, hint }) =>
      `<button type="button" class="lib-chip sf-chip" data-lib-key="${esc(it.key)}" data-lib-recent-key="${esc(it.key)}" title="${esc(hint)}">${esc(it.title)}${hint === 'what this panel was' /* site text second pass 2026-10-13: must match the add() above */ ? ' (was)' : ''}</button>`).join('')}` : '';
    $('[data-lib-cats]').innerHTML = chipsHTML({ options: CATEGORIES, value: p.category, cls: 'lib-chip', attrOf: (c) => `data-lib-cat="${esc(c.id)}"` });
    const { list, beta, hidden } = staged();
    const firstBeta = beta.length ? list.indexOf(beta[0]) : -1;
    $('[data-lib-grid]').innerHTML = (list.length
      ? list.map((it, i) => (i === firstBeta ? betaHeadHtml() : '') + cardHtml(it, detail && detail.key === it.key)).join('')
      : `<div class="lib-empty">Nothing matches. <button type="button" class="lib-btn" data-lib-act="clear">Show everything</button></div>`)
      + betaHiddenHtml(hidden);
    $('[data-lib-note]').textContent = note;
    drawDetail();
    paintCursor();
  }
  function drawDetail() {
    const d = $('[data-lib-detail]');
    if (!detail) { d.hidden = true; d.innerHTML = ''; return; }
    const it = detail;
    const lock = lockOf(it);
    const gm = gateMode();
    const words = lock ? lockWords(lock, it.title, gm) : null;
    const u = it.use && USE[it.use] ? `${USE[it.use].label}. ${USE[it.use].hint}` : '';
    const acts = [];
    if (lock) {
      const pts = poolLabel(gm);
      const then = canPlace() && it.placeable
        ? (mode === 'switch' ? ' and put it here' : mode === 'add' ? LIBRARY_ADD_WORDS.then : ' and use it here') : '';
      acts.push(`<button type="button" class="lib-btn primary" data-lib-act="buy" ${lock.canBuy ? '' : 'disabled'}
        title="${esc(lock.canBuy ? 'two presses: the second one spends them' : 'not enough points yet')}">${esc(armed === 'buy'
        ? `Press again: use ${lock.cost} ${pts}${then}` : `Use ${lock.cost} ${pts}${then}`)}</button>`);
      if (lock.canFree) acts.push(`<button type="button" class="lib-btn" data-lib-act="free">${esc(`Unlock it free${then}`)}</button>`);
      acts.push(`<button type="button" class="lib-btn" data-lib-act="sandbox">${esc(`Sandbox: unlock everything${then}`)}</button>`);
    } else if (it.placeable && canPlace()) {
      acts.push(`<button type="button" class="lib-btn primary" data-lib-act="place" ${busy ? 'disabled' : ''}>${esc(placeWord)}</button>`);
    }
    // 2026-10-03: OVER THE DASHBOARD -- a module as a small panel floating in a corner (a clock: the small corner
    // clock), beside "Put it here", wherever the host can do it (Home: kiosk.js hands the press to the page).
    // Only modules: a scene is a backdrop, and furniture is not a panel. A locked one shows its ways
    // to unlock first, as "Put it here" does.
    if (!lock && it.placeable && it.kind === 'module' && canOverlay()) {
      acts.push(`<button type="button" class="lib-btn" data-lib-act="overlay" ${busy ? 'disabled' : ''}
        title="a small panel floating in a corner, over what is there. A clock becomes the small corner clock">Over the dashboard</button>`);
    }
    // A SETTINGS PAGE (the AI set, pageItems): off a screen, the page in a new tab; on a screen, its address and a
    // code (below, in the words), and nothing opens. A page that is menu rows opens the menu on its tab.
    let pageWords = '';
    if (it.kind === 'page') {
      if (it.path && !isScreen) {
        acts.push(`<a class="lib-btn primary" href="${esc(it.path)}" target="_blank" rel="noopener" data-lib-act="open-page">Open it (a new tab)</a>`);
      }
      if (it.path && isScreen) {
        try { pageWords = elsewhereHTML(it.path, { colours: themeQrColours(el), cls: 'lib-small lib-elsewhere' }); } catch { pageWords = ''; }
      }
      if (it.menuTab && typeof openMenuTab === 'function') {
        acts.push(`<button type="button" class="lib-btn primary" data-lib-act="menu-tab" data-lib-tab="${esc(it.menuTab)}">Open the settings menu: ${esc(menuTabWord(it.menuTab))}</button>`);
      } else if (it.menuTab) {
        pageWords += `<p class="lib-small" data-lib-menu-where>In the ⚙ settings menu, on its ${esc(menuTabWord(it.menuTab))} tab.</p>`;
      }
    }
    if (it.link) acts.push(`<a class="lib-btn" href="${esc(it.link)}" target="_blank" rel="noopener" data-lib-act="link">Open the 3D model</a>`);
    if (it.page) acts.push(`<a class="lib-btn" href="${esc(it.page)}" target="_blank" rel="noopener" data-lib-act="page">See every brick</a>`);
    acts.push('<button type="button" class="lib-btn" data-lib-act="close">Back to the list</button>');
    const why = !it.placeable ? it.whyNot
      : !canPlace() ? 'Open Modules on a dashboard (or Switch module there) to put this somewhere.' : '';
    // The site's owner moves a module in and out of alpha here (alpha.js). Not on a screen: anybody walking past can press one.
    if (it.kind === 'module' && !isScreen && canMove(it.type)) {
      const out = it.stage === 'alpha';
      acts.push(`<button type="button" class="lib-btn" data-lib-act="${out ? 'to-beta' : 'to-alpha'}" ${busy ? 'disabled' : ''}
        title="${esc(out ? ALPHA_WORDS.toBetaHow : ALPHA_WORDS.toAlphaHow)}">${esc(out ? ALPHA_WORDS.toBeta : ALPHA_WORDS.toAlpha)}</button>`);
    }
    const sw = it.stage === 'beta' ? BETA_WORDS : it.stage === 'alpha' && it.type ? stageWords(it.type) : null;
    const betaLine = sw ? `<p class="lib-small" data-lib-beta>${esc(sw.detail)} ${feedbackHtml()}</p>` : '';
    d.innerHTML = `<h4>${esc(it.title)} <span class="lib-badge">${esc(kindLabel(it.kind))}</span>${
      sw ? ` <span class="lib-badge is-beta">${esc(sw.badge)}</span>` : ''}</h4>${betaLine}
      ${it.picture ? `<img class="lib-pic" data-lib-pic src="${esc(it.picture)}" alt="" width="96" height="96" loading="lazy" style="float:right;margin:0 0 6px 10px">` : ''}
      <p>${esc(it.lead)}</p>${u ? `<p class="lib-small">${esc(u)}</p>` : ''}
      <p>${esc(it.why)}</p><p class="lib-small">What it needs: ${esc(it.needs)}</p>
      ${it.note ? `<p class="lib-small">${esc(it.note)}</p>` : ''}
      ${words ? `<p data-lib-lock>${esc(words.why)} ${esc(words.how)}</p>` : ''}
      ${why ? `<p class="lib-small" data-lib-whynot>${esc(why)}</p>` : ''}
      ${pageWords}
      <div class="lib-acts">${acts.join('')}</div>`;
    d.hidden = false;
  }

  // ---- the stops a switch / keyboard walks ----
  const q = (s) => [...el.querySelectorAll(s)];
  /** A drop-down's choices, open as buttons, or null. */
  const openList = () => q('.lib-tools .aip, .lib-more:not([hidden]) .aip').pop() || null;
  function headStops() { return q('[data-lib-head] button'); }
  function rows() {
    if (detail) return [q('[data-lib-detail] .lib-acts > *')];
    const list = openList(); if (list) return [[...list.querySelectorAll('button')]];
    const out = [];
    const head = headStops(); if (head.length) out.push(head);
    const rec = q('[data-lib-recent] .lib-chip'); if (rec.length) out.push(rec);
    out.push(q('[data-lib-cats] .lib-chip'));
    out.push(q('.lib-tools select, .lib-tools button, .lib-more:not([hidden]) select').filter((n) => !n.disabled));
    const cards = q('[data-lib-grid] .lib-card');
    const empty = q('[data-lib-grid] .lib-empty button');
    if (!cards.length) { if (empty.length) out.push(empty); return out.filter((r) => r.length); }
    // A grid row is the cards sharing a top edge (laid out); with no layout (a hidden document, a box
    // not on screen yet) it falls back to four across.
    const tops = cards.map((c) => c.offsetTop);
    if (cards[0].offsetWidth > 0) {
      let r = []; let t = tops[0];
      cards.forEach((c, i) => { if (tops[i] !== t) { out.push(r); r = []; t = tops[i]; } r.push(c); });
      if (r.length) out.push(r);
    } else {
      for (let i = 0; i < cards.length; i += 4) out.push(cards.slice(i, i + 4));
    }
    return out.filter((r) => r.length);
  }
  const flat = () => rows().flat();
  let still = false;          // true while a press is placed with the details beside: lighting a stop scrolls nothing
  function paintCursor() {
    for (const n of q('.is-scan,.is-row')) n.classList.remove('is-scan', 'is-row');
    let lit = null;
    if (scanMode() === 'rows' && !detail) {
      const rs = rows();
      if (row >= 0 && row < rs.length) {
        if (inRow >= 0 && inRow < rs[row].length) { lit = rs[row][inRow]; lit.classList.add('is-scan'); }
        else rs[row].forEach((n) => n.classList.add('is-row'));
      }
    } else {
      const f = flat();
      if (cur >= 0 && cur < f.length) { lit = f[cur]; lit.classList.add('is-scan'); }
    }
    if (still) return;
    if (lit) { try { lit.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } catch { /* old browser */ } }
    else if (scanMode() === 'rows' && row >= 0) { try { rows()[row]?.[0]?.scrollIntoView?.({ block: 'nearest' }); } catch { /* old browser */ } }
  }
  const litEl = () => {
    if (scanMode() === 'rows' && !detail) { const rs = rows(); return rs[row] && inRow >= 0 ? rs[row][inRow] || null : null; }
    return flat()[cur] || null;
  };
  function step(d) {
    poke();
    if (scanMode() === 'rows' && !detail) {
      const rs = rows();
      if (!rs.length) return;
      if (inRow >= 0) { const n = rs[row].length; inRow = ((inRow + d) % n + n) % n; }
      else row = row < 0 ? (d > 0 ? 0 : rs.length - 1) : ((row + d) % rs.length + rs.length) % rs.length;
    } else {
      const n = flat().length;
      if (!n) return;
      cur = cur < 0 ? (d > 0 ? 0 : n - 1) : ((cur + d) % n + n) % n;
    }
    paintCursor();
  }
  // Up / down in the grid: a whole row of cards (items mode); in rows mode, the rows.
  function vertical(d) {
    if (scanMode() === 'rows' || detail) { step(d); return; }
    const f = flat();
    const at = f[cur];
    const rs = rows();
    const ri = rs.findIndex((r) => r.includes(at));
    if (ri < 0) { step(d); return; }
    const col = rs[ri].indexOf(at);
    const nr = rs[Math.max(0, Math.min(rs.length - 1, ri + d))];
    const tgt = nr[Math.min(col, nr.length - 1)];
    cur = f.indexOf(tgt);
    poke(); paintCursor();
  }
  function selectVerb() {
    poke();
    if (scanMode() === 'rows' && !detail) {
      const rs = rows();
      if (row < 0) { row = 0; inRow = -1; paintCursor(); return; }
      if (inRow < 0) {
        // A row with one thing in it is taken by the select that would have entered it (picture_picker's rule).
        if (rs[row] && rs[row].length === 1) { press(rs[row][0]); return; }
        inRow = 0; paintCursor(); return;
      }
      const n = litEl(); if (n) press(n);
      return;
    }
    if (cur < 0) { cur = 0; paintCursor(); return; }       // the first select only lights the first stop
    const n = litEl(); if (n) press(n);
  }
  function backVerb() {
    poke();
    if (detail) { closeDetail(); return; }
    const list = openList(); if (list) { press(list.querySelector('[data-aip-cancel]')); return; }
    if (scanMode() === 'rows' && inRow >= 0) { inRow = -1; paintCursor(); return; }
    if (standIn) cancel('back');
  }
  // A press on a stop: exactly what a click on it does -- except that details opened by a press put the
  // cursor on their first button, where a pointer's click lights nothing.
  let pressing = false;
  function press(n) {
    if (!n || n.disabled) return;
    if (n.tagName === 'SELECT') { pressStop(n, { light: cursorOn }); return; }
    pressing = true;
    try { n.click(); } finally { pressing = false; }
  }

  // ---- what the presses do ----
  function openDetail(it, { focusPrimary = true } = {}) {
    detail = it; armed = null; note = '';
    // The cursor goes to the detail's first button ("Put it here") for a switch or a key; a pointer that
    // opened it lights nothing, and the next select lights the first button.
    cur = focusPrimary ? 0 : -1; row = 0; inRow = -1;
    draw();
    try { say?.(`${it.title}. ${it.lead}`); } catch { /* no voice */ }
  }
  function closeDetail() {
    const k = detail && detail.key;
    detail = null; armed = null;
    draw();
    cursorTo(k);   // back on the card it was about
  }
  /** The light on this stop, and the keyboard with it when it was in here (a button it was on may just have gone). */
  function cursorOn(n) {
    if (torn) return;
    const keyed = el.contains(doc.activeElement);
    cur = flat().indexOf(n);
    const rs = rows(); row = rs.findIndex((r) => r.includes(n)); inRow = row >= 0 ? rs[row].indexOf(n) : -1;
    poke(); paintCursor();
    if (keyed) { try { n.focus({ preventScroll: true }); } catch { /* not focusable */ } }
  }
  function cursorTo(k) {
    const f = flat();
    const i = f.findIndex((n) => n.dataset.libKey === k && n.classList.contains('lib-card'));
    if (i >= 0) { cur = i; const rs = rows(); row = rs.findIndex((r) => r.includes(f[i])); inRow = row >= 0 ? rs[row].indexOf(f[i]) : -1; }
    paintCursor();
  }
  // A press on a card where the host shows the details: placed at once, the cursor (and the keyboard) kept on that card,
  // and nothing scrolled: the page may be moving to what was picked.
  // (`keyed`: only a key's press keeps the keyboard here. After a touch it is free, so a switch drives the module.)
  async function placeBeside(it, keyed) {
    const focused = keyed && el.contains(doc.activeElement);
    const settle = () => {
      cursorTo(it.key);
      if (focused && (!doc.activeElement || doc.activeElement === doc.body)) flat()[flat().findIndex((n) => n.dataset.libKey === it.key && n.classList.contains('lib-card'))]?.focus?.({ preventScroll: true });
    };
    still = true;
    try { const going = place(it); settle(); await going; if (!torn) settle(); } finally { still = false; }
  }
  async function place(it) {
    if (!it || busy || torn) return false;
    if (!canPlace()) { openDetail(it); return false; }
    if (lockOf(it) || !it.placeable) { openDetail(it); return false; }
    busy = true; note = placingWords(mode, it.title); draw();
    let ok = false;
    try { ok = !!(await host.place(it)); } catch (err) { console.error('library: place', err); ok = false; }
    if (torn) return ok;               // it replaced this library: done
    busy = false;
    note = ok ? `${it.title} is here now.` : failedWords(mode, it.title);
    if (ok) { detail = null; armed = null; }
    draw();
    return ok;
  }
  async function overlay(it) {
    if (!it || busy || torn || !canOverlay() || lockOf(it) || !it.placeable || it.kind !== 'module') return false;
    busy = true; note = `Putting ${it.title} over the dashboard…`; draw();
    let ok = false;
    try { ok = !!(await host.overlay(it)); } catch (err) { console.error('library: overlay', err); ok = false; }
    if (torn) return ok;               // the host closed this library: done
    busy = false;
    note = ok ? `${it.title} is over the dashboard now.` : `${it.title} could not be put over the dashboard. Nothing changed.`;
    if (ok) { detail = null; armed = null; }
    draw();
    return ok;
  }
  async function unlock(how) {
    const it = detail;
    if (!it || !gate) return;
    if (how === 'buy' && armed !== 'buy') { armed = 'buy'; drawDetail(); paintCursor(); return; }
    let r = null;
    try {
      if (how === 'buy') r = await gate.buy(it.lockKey, { label: it.title });
      else if (how === 'free') r = await gate.unlockFree(it.lockKey);
      else if (how === 'sandbox') r = { ok: !!(await gate.setMode('sandbox')) };
    } catch (err) { console.error('library: unlock', err); r = null; }
    armed = null;
    if (torn) return;
    if (!r || !r.ok) { note = 'That did not unlock. Nothing was spent; press it again to retry.'; draw(); return; }
    if (canPlace() && it.placeable) { await place(it); return; }
    note = `${it.title} is unlocked.`; draw();
  }
  /** In or out of alpha (the site's owner; the server asks again). The list is read again, so the badge and the button follow. */
  async function moveStage(it, alpha) {
    if (!it || busy || torn) return;
    busy = true; draw();
    const r = await moveModule(it.type, alpha, { user });
    if (torn) return;
    busy = false;
    note = r.ok ? (alpha ? ALPHA_WORDS.movedTo(it.title) : ALPHA_WORDS.movedOut(it.title)) : r.why;
    all = [...base(), ...extra];
    if (detail) detail = byKey(detail.key) || null;
    draw();
  }
  function cancel(why) {
    clearTimer(idleT); idleT = null;
    try { host?.cancel?.(why); } catch (err) { console.error('library: cancel', err); }
  }

  // ---- the idle way out (decision 5) ----
  function poke() {
    if (!standIn || torn) return;
    clearTimer(idleT); idleT = null;
    const ms = Number(p.idleMs) || 0;
    if (ms > 0) idleT = setTimer(() => { idleT = null; if (!torn) cancel('idle'); }, ms);
  }

  // ---- events ----
  const onClick = (e) => {
    const t = e.target instanceof win.Element ? e.target : null;
    if (!t) return;
    poke();
    const keyEl = t.closest('[data-lib-key]');
    const act = t.closest('[data-lib-act]')?.dataset.libAct;
    const cat = t.closest('[data-lib-cat]')?.dataset.libCat;
    // Where the cursor follows a click, so a mixed pointer + switch user is never lost.
    const f = flat(); const at = f.indexOf(t.closest('button,a'));
    if (at >= 0) cur = at;
    if (cat) { savePrefs({ category: cat }); draw(); return; }
    if (act === 'cancel') { cancel('keep'); return; }
    if (act === 'bigger') { try { host?.bigger?.(); } catch (err) { console.error('library: bigger', err); } return; }
    if (act === 'more') { showMore = !showMore; draw(); return; }
    if (act === 'clear') { query = ''; qEl.value = ''; savePrefs({ category: 'all', use: 'any' }); draw(); return; }
    if (act === 'close') { closeDetail(); return; }
    if (act === 'place') { place(detail); return; }
    if (act === 'overlay') { overlay(detail); return; }
    if (act === 'to-alpha' || act === 'to-beta') { moveStage(detail, act === 'to-alpha'); return; }
    if (act === 'buy' || act === 'free' || act === 'sandbox') { unlock(act); return; }
    if (act === 'link' || act === 'open-page' || act === 'feedback') return;
    if (act === 'beta-hide') { setBeta('hide'); return; }
    if (act === 'beta-show') { setBeta('section'); return; }
    if (act === 'menu-tab') {
      const tab = t.closest('[data-lib-tab]')?.dataset.libTab;
      try { if (tab) openMenuTab?.(tab); } catch (err) { console.error('library: menu tab', err); }
      return;
    }
    if (keyEl) { const it = byKey(keyEl.dataset.libKey); 
      if (!it) return;
      if (it.placeable && canPlace() && !lockOf(it) && detailsBeside()) { if (!busy) placeBeside(it, e.detail === 0); return; }
      openDetail(it, { focusPrimary: pressing });
    }
  };
  const onDbl = (e) => {
    const t = e.target instanceof win.Element ? e.target.closest('[data-lib-key]') : null;
    if (!t) return;
    const it = byKey(t.dataset.libKey);
    if (it) place(it);
  };
  const onChange = (e) => {
    const t = e.target;
    poke();
    if (t.matches('[data-lib-sort]')) savePrefs({ sort: t.value });
    else if (t.matches('[data-lib-use]')) savePrefs({ use: t.value });
    else if (t.matches('[data-lib-scan]')) { savePrefs({ scan: t.value }); cur = -1; row = -1; inRow = -1; }
    else if (t.matches('[data-lib-size]')) savePrefs({ cardSize: t.value });
    else if (t.matches('[data-lib-mode]') && gate) { Promise.resolve(gate.setMode(t.value)).then(draw, draw); return; }
    else return;
    draw();
  };
  const onInput = (e) => { if (e.target === qEl) { query = qEl.value; poke(); detail = null; cur = -1; draw(); } };
  // Keys, only where nothing else took them (see the header): arrows walk, Enter presses, Escape backs out.
  const onKey = (e) => {
    if (!keys || torn || e.defaultPrevented || !el.contains(e.target)) return;
    const typing = e.target === qEl;
    const k = e.key;
    if (typing && k !== 'Escape' && k !== 'ArrowDown') return;
    let did = true;
    if (k === 'ArrowRight') step(1);
    else if (k === 'ArrowLeft') step(-1);
    else if (k === 'ArrowDown') { if (typing) { cur = -1; step(1); flat()[cur]?.focus?.(); } else vertical(1); }
    else if (k === 'ArrowUp') vertical(-1);
    else if (k === 'Escape') backVerb();
    else if (k === 'Enter' && e.target.tagName === 'SELECT') press(e.target);     // it did nothing there before; Space still opens the browser's own
    else did = false;
    if (did) { e.preventDefault(); const n = litEl(); if (n && !typing) n.focus?.(); }
  };
  el.addEventListener('click', onClick);
  el.addEventListener('dblclick', onDbl);
  el.addEventListener('change', onChange);
  el.addEventListener('input', onInput);
  el.addEventListener('pointerdown', poke, { passive: true });
  win.addEventListener('keydown', onKey);
  const offGate = gate && typeof gate.subscribe === 'function' ? gate.subscribe(() => { if (!torn) draw(); }) : null;

  draw();
  poke();
  if (typeof moreItems === 'function') {
    Promise.resolve().then(moreItems).then((got) => {
      if (torn || !Array.isArray(got) || !got.length) return;
      const have = new Set(all.map((it) => it.key));
      extra = got.filter((it) => it && !have.has(it.key));
      all = [...all, ...extra];
      draw();
    }).catch((err) => { console.error('library: more items', err); });
  }

  /** What a host asked for at open: show one item, or put it straight here (an AI request, already pressed). */
  async function openFor(type, { autoPlace = false } = {}) {
    const it = byKey(`module:${type}`);
    if (!it || torn) return false;
    if (autoPlace && !lockOf(it)) return place(it);
    openDetail(it);
    return false;
  }

  const verbs = { next: () => step(1), prev: () => step(-1), right: () => step(1), left: () => step(-1),
    down: () => vertical(1), up: () => vertical(-1), select: () => selectVerb(), back: () => backVerb() };
  return {
    verb(v) { if (torn || !verbs[v]) return false; verbs[v](); return true; },
    next: verbs.next, prev: verbs.prev, select: verbs.select, back: verbs.back,
    openFor,
    place: (key) => place(byKey(key)),
    setPrefs(patch = {}) { Object.assign(p, patch); if (!torn) draw(); },
    refresh() { if (torn) return; const b = base(); const have = new Set(b.map((it) => it.key)); all = [...b, ...extra.filter((it) => !have.has(it.key))]; draw(); },
    destroy() {
      torn = true;
      clearTimer(idleT); idleT = null;
      try { offGate?.(); } catch { /* gone */ }
      el.removeEventListener('click', onClick); el.removeEventListener('dblclick', onDbl);
      el.removeEventListener('change', onChange); el.removeEventListener('input', onInput);
      el.removeEventListener('pointerdown', poke);
      win.removeEventListener('keydown', onKey);
      root.innerHTML = '';
    },
    __probe: () => ({
      mode, prefs: { ...p }, scanMode: scanMode(), query, detail: detail ? detail.key : null, note, busy,
      count: all.length, shown: visible().map((it) => it.key),
      recent: recentItems().map(({ it, hint }) => ({ key: it.key, hint })),
      cursor: { cur, row, inRow, lit: litEl()?.dataset?.libKey || litEl()?.dataset?.libAct || litEl()?.dataset?.libCat || null },
      rows: rows().length, idle: !!idleT,
      beta: { mode: betaMode(), shown: staged().beta.map((it) => it.key), hidden: staged().hidden },
    }),
  };
}
