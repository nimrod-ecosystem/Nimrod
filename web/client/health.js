// health.js — IS THIS PANEL ACTUALLY BROKEN?
//
// `recovery.js` decides what to DO about a fault. It never decides whether there is one, and
// that separation is the whole reason both halves are testable: the ladder can be walked at a
// fake clock without anything being broken, and this can be reasoned about without anything
// rebooting.
//
// ---------------------------------------------------------------------------------------
// THE HARD PART IS NOT ERRORS. IT IS SILENCE.
//
// A module that throws is easy and rare. The failure that actually happens at a bedside is a
// panel that is UP, drawing, apparently fine, and has not changed in forty minutes — a
// YouTube player wedged on a spinner, a slideshow whose source stopped answering, a director
// whose segment never ended. Nothing threw. Nothing is in the console. From across the room
// it looks exactly like a screen that is working.
//
// THE COLLECTOR ALREADY LEARNED THIS EXACT LESSON: *"stuck was indistinguishable from
// finished... quietly returning a fraction for a month is the worst outcome available."* It
// now says it is stalled and where it got to. This is that idea applied to a panel.
//
// So a module is healthy when it is DOING something, and the only reliable evidence of that
// is that it says so. A panel that has published nothing for longer than it should have is
// the primary signal; an error is a bonus.
//
// ---------------------------------------------------------------------------------------
// WHY MODULES DO NOT HAVE TO CHANGE.
//
// They already publish. `photos/next` fires on every advance, the director publishes
// `segment/done` and `segment/progress`, a player reports its state. This watches the bus for
// ANY topic a module owns — its own prefix — and treats that as a heartbeat. **A module that
// was already talking is already monitored**, which is what makes this cheap enough to be
// worth having.
//
// A module that genuinely has nothing to say can declare `idle: true` and is never judged
// silent. The clock is the obvious one: it redraws every second and publishes nothing, and
// calling it dead would be the tool's fault rather than the clock's.
//
// ---------------------------------------------------------------------------------------
// FALSE POSITIVES ARE THE ONLY FAILURE MODE THAT MATTERS.
//
// A missed fault costs a person an afternoon of a broken panel — bad, and the thing this
// exists to reduce. A FALSE fault swaps away a panel somebody was watching, or reboots a
// screen that was fine. **The second is worse**, because it breaks a thing that was working
// and it destroys trust in every alert that follows. Every default here is set to under-report
// rather than over-report, and `expectMs` is deliberately generous.
//
// EVERYTHING IS PURE. It takes observations and returns a verdict.

// A panel is judged silent only after this long with nothing from it. A module may declare
// its own; this is the fallback for one that does not.
export const DEFAULT_EXPECT_MS = 15 * 60 * 1000;

// How long a panel is given to say anything at all after it mounts. Some modules do real work
// before their first publish — a media listing over a facility connection is not fast — and
// judging one at ten seconds would mostly measure the network.
export const DEFAULT_SETTLE_MS = 2 * 60 * 1000;

export const FAULT_KINDS = ['stalled', 'errored', 'empty'];

// What "it should have said something by now" means, per module type, in ms. Data rather than
// logic, the same as MODULE_VERBS — and `idle` is not a special case in the code, it is a row.
//
// THESE ARE UPPER BOUNDS ON SILENCE, NOT EXPECTED INTERVALS. A slideshow on its slowest
// setting advances once a minute; sixty minutes of silence from one is genuinely wrong.
export const HEALTH_EXPECT = {
  photos:      { expectMs: 60 * 60 * 1000 },
  personal:    { expectMs: 60 * 60 * 1000 },
  youtube:     { expectMs: 90 * 60 * 1000 },
  educational: { expectMs: 60 * 60 * 1000 },
  director:    { expectMs: 60 * 60 * 1000 },
  // Draws constantly, publishes nothing. Silence is its normal state.
  clock:       { idle: true },
  keyboard:    { idle: true },
  camera:      { idle: true },
  pond:        { idle: true },
  comet:       { idle: true },
  pressgame:   { idle: true },
  call:        { idle: true },
  counter:     { idle: true },
  // Games only move when somebody plays them, and nobody playing is not a fault.
  wordforge:   { idle: true },
  algebra:     { idle: true },
  trivia:      { idle: true },
  word_games:  { idle: true },
  // Row 2.45's three answer games: the same reasoning as word_games. Sing along is a video
  // player (it mounts youtube inside) and says its heartbeat as `karaoke/progress`, so it gets
  // youtube's own bound.
  spelling:    { idle: true },
  simple_math: { idle: true },
  think_games: { idle: true },
  word_builder: { idle: true },
  crossword:   { idle: true },   // row 2.712: a clue waits for as long as it takes
  word_trellis: { idle: true },
  // 2026-10-12: a story nobody is answering sits on its page; that is not a stall.
  adventure: { idle: true },
  brain_games: { idle: true },
  quiz_mix: { idle: true },
  name_that:   { idle: true },
  // Row 2.37's card game: a table nobody is playing is a table, not a stalled panel.
  solitaire:   { idle: true },
  word_hands:  { idle: true },   // row 2.711: a card table too; it waits for a press
  // Row 2.37 item 10's two games come to rest when nobody plays: a still wall or a stopped beat is not a stall.
  brickbreaker: { idle: true },
  rhythm:      { idle: true },
  // brick games (2026-10-09): Brick Drop comes to rest when nobody presses, like brick breaker. A still wall is not a stall.
  brickdrop:   { idle: true },
  history:     { idle: true }, history_map: { idle: true }, history_choose: { idle: true }, history_notes: { idle: true },   // row 2.714: they move only when pressed, or every so often
  readout:     { idle: true },   // row 2.878: it waits for its wire
  dice:        { idle: true },   // row 2.878: dice nobody is rolling
  hearts:      { idle: true },   // row 2.878: they change when a game says so
  how_big:     { idle: true },   // row 2.772: a picture that waits for its next one
  lighthouse:  { idle: true },   // row 2.304: with nobody pressing it comes to rest
  beanstalk:   { idle: true },   // game jam (2026-12-25): Beanstalk: with nobody pressing, it rests
  whodunit:    { idle: true },   // a case waits for as long as it takes
  lamplighter: { idle: true },   // the game jam, 2026-12-24: The Lamplighter waits on a roof
  band:        { idle: true },   // row 2.880: a band nobody has started is quiet, not a stall
  music_box:   { idle: true },   // round two of the jam, 2026-12-25: Peg Music Box stands still until somebody plays it
  switchboard: { idle: true },   // game jam: with nobody pressing, the board rests
  escape_room: { idle: true },   // row 2.786: a puzzle waits for as long as it takes
  brick_adventure: { idle: true },   // row 2.803: an adventure waits for as long as it takes
  puzzle_lock: { idle: true },   // row 2.838: a shelf of books, still until somebody presses one
  escape_maker: { idle: true },  // row 2.786: a room nobody is building is a room, not a stall
  game_maker: { idle: true },    // row 2.825: a list of games waits for as long as it takes, and a game nobody plays rests
  made: { idle: true },   // row 2.878: a room somebody built, still until somebody walks
  module_maker: { idle: true }, maker_things: { idle: true }, maker_numbers: { idle: true }, maker_wires: { idle: true },   // row 2.878: something half made waits for as long as it takes
  stranded: { idle: true },   // row 2.881: a camp waits for as long as it takes
  inventory: { idle: true },   // row 2.896: a bag waits to be opened
  living_village: { idle: true },   // row 2.902: a picture; nothing has to be pressed
  world_builder: { idle: true },   // row 2.837: a house nobody is changing is a house, not a stall
  postcard_train: { idle: true },   // row 2.767: the train waits for as long as it takes
  sleeps: { idle: true },   // jam round two (2026-12-25): How Many Sleeps? rests on the nearest day and waits on nobody
  quick_change: { idle: true },   // game jam (2026-12-24): Quick change waits for an answer; its light rests
  quilt:       { idle: true },   // game jam: comes to rest with nobody pressing
  card_box:    { idle: true },   // game jam: comes to rest with nobody pressing
  paint_pots:  { idle: true },   // game jam: comes to rest with nobody pressing
  game_jam:    { idle: true },   // row 2.767: a list of games and a vote
  good_jar:    { idle: true },   // row 2.771: a jar on a shelf
  party_board: { idle: true },   // row 2.774: it waits for whoever's turn it is
  relay_run:   { idle: true },   // row 2.754: with nobody pressing, the runner stands still
  // bricks module (row 2.76): a picture of one part. It publishes nothing, and a still picture is not a stall.
  bricks:      { idle: true },
  // brick builder (2026-10-09): a model nobody is building is a model, and a game nobody is playing comes to rest.
  brickbuilder: { idle: true },
  electronics: { idle: true },   // row 2.758: a circuit nobody is wiring is a circuit, not a stall
  synth: { idle: true },   // row 2.873: a synth nobody is playing is quiet, not a stall
  instruments: { idle: true },   // row 2.876: the same
  drum_pads: { idle: true },   // row 2.876: the same
  clips: { idle: true },   // row 2.876: the same
  stems: { idle: true },   // row 2.876: the same
  songs: { idle: true },   // row 2.878: the same
  video_maker: { idle: true },   // row 2.878: the same
  drawing: { idle: true },   // row 2.878: the same
  studio: { idle: true },   // row 2.876: the same
  pico: { idle: true },   // row 2.918: a board that may not say anything all day
  bedtime: { idle: true },   // row 2.876: the same
  mixing_board: { idle: true },   // row 2.876: the same
  the_pass: { idle: true },   // row 2.772: an order that waits as long as it takes
  greeting_card: { idle: true },   // row 2.772: a card on the screen, still until somebody changes it
  spell_it_out: { idle: true },   // row 2.772: letters on a page, waiting for the next press
  ask_picture: { idle: true },   // waits to be asked
  hello_window: { idle: true },   // row 2.772: left alone it is a window, and it moves on by itself
  indoor_weather: { idle: true },   // row 2.771: quiet until somebody presses Play, and quiet again when its time is up
  buildit:     { idle: true },
  buildpieces: { idle: true },   // row 2.898: a model waits for as long as it takes
  // brick games (2026-10-10): Stack to the line comes to rest when nobody presses; a finished brick mosaic is a picture.
  stackline:   { idle: true },
  brickmosaic: { idle: true },
  fill_plate:  { idle: true },   // row 2.699: a puzzle waits for as long as it takes
  sortbricks:  { idle: true },   // brick games (2026-10-10): Sort the bricks comes to rest when nobody presses
  town:        { idle: true },   // town (2026-10-12): left alone the town is a picture; it changes only when pressed
  home_controls: { idle: true }, // home_controls (2026-10-25): it waits for a press, and looks for changes every few seconds
  village:     { idle: true },   // village (2026-10-25): a picture; it redraws only when its settings or the hour's light change
  story:       { idle: true },   // story (2026-10-12): rests between stories, and on "The end" when that is chosen
  whoswho:     { idle: true },   // Design's game ideas (2026-10-12): Who's who waits for an answer; its light rests
  what_to_wear: { idle: true },   // game jam, round two (2026-12-24): it rests until the weather changes or somebody presses
  dressup:     { idle: true },   // Design's game ideas (2026-10-12): Dress-up comes to rest when nobody presses
  karaoke:     { expectMs: 90 * 60 * 1000 },
  // Row 2.69, the Internet Archive: idle, argued. It may be showing a book, waiting at the end of an item ("At the end:
  // Stop"), or paused, and none of those is a stall. A file that will not play is skipped by the panel itself, and three
  // in a row stop it and try the next item a minute later (modules/archive.js), so the recovery ladder is not needed.
  archive:     { idle: true },
  // Row 2.69, livecams (Live nature cams): idle, argued. A cam that does not start, or stops, is skipped by the panel
  // itself after 20 seconds; every cam off is said and tried again by itself; a pause carries on by itself
  // (modules/livecams.js). Nothing for the recovery ladder to do, and a paused or all-off panel is not a stall.
  livecams:    { idle: true },
  // *** ADDED 2026-08-31, AND ALL FOUR WERE ALREADY WRONG. ***
  //
  // `trivia`, `bank`, `wallpaper` and `board` shipped without rows, so they fell to the
  // 15-minute default and were judged STALLED for doing exactly what they are supposed to do.
  // A board nobody has touched for twenty minutes is a board. A wallpaper publishes nothing at
  // all — it is the `clock` case precisely. An editor with nobody typing at it is an editor.
  //
  // The consequence was not cosmetic: a false fault feeds the recovery ladder, and the ladder
  // SWAPS THE PANEL AWAY. So a quiet communication board would have been replaced under
  // somebody who was about to use it — which is the false positive this file's own header calls
  // the only failure mode that matters, arriving through a missing table row rather than
  // through a bad judgement.
  //
  // Found because the board happened to become the chosen fallback in `kiosk_test`, so the
  // fault never cleared and the ladder climbed on. Nothing was watching for the general case,
  // which is why `modules_catalog_test` now fails if a registered module has no row here.
  bank:        { idle: true },
  // (row 2.223) a card that may change only when Next is pressed: silence is its ordinary state.
  didyouknow:  { idle: true },
  news:        { idle: true },   // row 2.920: a quiet panel between stories
  night_sky:   { idle: true },   // it moves on by itself, or waits
  book_club:   { idle: true },   // row 2.715: books and notes, waiting to be read
  word_finder: { idle: true },   // it waits until somebody has lost a word
  whats_left:  { idle: true },   // row 2.725: two bars, waiting to be read
  kitchen_measures: { idle: true },   // second game jam: the last answer, waiting to be read
  recipe_book: { idle: true },   // row 2.807: the recipe, on the step it was left on
  // (row 2.344) a ball that answers only when asked: silence is its ordinary state.
  fridge_magnets: { idle: true },   // a door of words, still until somebody picks one
  ask_ball:    { idle: true },
  // (row 2.309) a song that plays only when asked: silence is its ordinary state.
  songofday:   { idle: true },
  // (rows 2.117, 2.338) a timeline that moves only when stepped: stillness is its ordinary state.
  timeline:    { idle: true },
  // (notes GY, HB 1) the Dial waits for a turn or a press; its clock redraws once a minute.
  dial:        { idle: true },
  // (Design 82, HD 2) the AI office draws only when a number arrives: stillness is its ordinary state.
  ai_office:   { idle: true },
  wallpaper:   { idle: true },
  board:       { idle: true },
  // Same as wallpaper, added the same day it shipped rather than left to be found the hard way:
  // draws constantly, publishes nothing, and nobody looking at it is not a fault.
  scene:       { idle: true },
  overlays:    { idle: true },   // row 2.104: scenery, nothing to report
  // Both from earlier the same week, found missing while adding scene's own row above rather
  // than left for the next person to rediscover the hard way. Settings publishes nothing while
  // nobody is using it, which is nearly always; ambient_drift never occupies a slot at all
  // (kiosk.js's partition() and recovery.js's fallback ranking both already exclude it), but a
  // false "stalled" judgement is worth avoiding regardless of whether anything could act on it.
  settings:      { idle: true },
  nimrod:        { idle: true },
  devices:       { idle: true },
  settings:      { idle: true },   // (row 2.748) the settings menu in a panel: quiet is normal
  page_devices:  { idle: true },   // (2026-11-30) the settings page's Devices tab: a page to read and change; quiet is normal
  come_here: { idle: true },   // (2026-11-30) Ask someone to come: buttons that wait for a press; quiet is normal
  notifications: { idle: true },   // (2026-12-01) the waiting list: empty and still is normal
  todo:          { idle: true },   // (2026-12-10) the To-do list: a list to read and tick; quiet is normal
  brief:         { idle: true },   // (2026-12-14) the Patient brief: a page to read; quiet is normal
  datamanager:   { idle: true },   // (2026-12-15) the Data manager: ticks; quiet is normal
  datainfo:      { idle: true },   // (2026-12-15) Data info: a summary to read; quiet is normal
  shader:        { idle: true },   // (2026-12-15) Shader: a moving picture; nothing to answer
  page_dashboards: { idle: true },   // (2026-11-30) a settings page's tab: quiet is normal
  page_scenes: { idle: true },   // (2026-12-04, row 2.421) the Scenes tab: quiet is normal
  page_media: { idle: true },   // (2026-11-30) a settings page's tab: quiet is normal
  page_notifications: { idle: true },   // (2026-11-30) a settings page's tab: quiet is normal
  page_remote: { idle: true },   // (2026-11-30) a settings page's tab: quiet is normal
  page_records: { idle: true },   // (2026-11-30) a settings page's tab: quiet is normal
  page_rules: { idle: true },   // (2026-11-30) a settings page's tab: quiet is normal
  whats_new:     { idle: true },
  // The Modules library (2026-10-02): a grid to look through; nobody looking is not a fault.
  library:       { idle: true },
  // The Themes panel (2026-10-06): a gallery to look through; nobody looking is not a fault.
  themes:        { idle: true },
  // 2026-10-02: the builder's place for the library, the panel editor's options, a profile card, card sort
  // (which waits for Start): each left alone is a thing to look at, not a fault.
  library_slot:  { idle: true },
  kept_private:  { idle: true },
  options:       { idle: true },
  profile:       { idle: true },
  // 2026-10-04: Your people (faces, names, buttons) and Nimrod at the bottom: left alone, each is a page, not a fault.
  people:        { idle: true },
  // row 2.102 (2026-10-17): the page's parts, each a module (modules/page_parts.js) - the same page, so the same answer.
  page_you:          { idle: true },
  page_messages:     { idle: true },
  page_recommended:  { idle: true },
  page_people:       { idle: true },
  page_connect:      { idle: true },
  page_ais:          { idle: true },
  // row 2.92 (2026-10-17): a lesson. Slides waits for Next on purpose; Watch reaches its end and stays there.
  lesson_player:     { idle: true },
  helper:        { idle: true },
  card_sort:     { idle: true },
  ambient_drift: { idle: true },
  comet_ambient: { idle: true },
  quests:      { idle: true },
  sprint:      { idle: true },
  progress:    { idle: true },
  lessons:     { idle: true },
  video_quiz:  { idle: true },   // 2026-10-17: the transcript quiz; it waits for a transcript
  // A form plus a list. It publishes nothing on the bus, and nobody typing into it for a
  // while is not a fault — the same reasoning as `quests`/`sprint` just above.
  reading_log: { idle: true },
  // Counters and followed scores. It publishes nothing but "which scores am I showing", and a
  // scoreboard nobody has pressed all day is a scoreboard doing its job.
  scoreboard:  { idle: true },
  // Charts of what played (row 2.62 step 2). It publishes nothing; a chart nobody presses is a chart doing its job.
  charts:      { idle: true },
  // What played, as a stack, a pie or posters (row 2.62 step 4): the same - it publishes nothing, and is looked at.
  play_objects: { idle: true },
  // A keypad and a display. It sends on its ports only when somebody presses a key, and nobody
  // pressing one for a while is not a fault - the same reasoning as `algebra` above.
  calculator:  { idle: true },
  // A sign or a framed picture. It publishes nothing unless somebody presses it, and a sign
  // nobody has pressed all week is a sign doing its job.
  button:      { idle: true },
  // A room: scenery with a clock on the wall. It publishes only when somebody presses a piece of
  // its furniture, and a room nobody has touched all day is a room doing its job.
  room:        { idle: true },
  // A note on the wall (row 2.37). It publishes nothing, and a note nobody has changed all week is a
  // note doing its job.
  note:        { idle: true },
  // The weather (row 2.37). It publishes `weather/state` on every scheduled check, place or no place, so
  // silence means its timer stopped. Twice the slowest refresh on offer (3 h).
  weather:     { expectMs: 6 * 60 * 60 * 1000 },
  // Music by name (row 2.32): a row of favourites nobody has asked for is a panel doing its job. What it
  // plays is watched where it plays (the YouTube panel's own watchdog, the audio bus).
  music:       { idle: true },
  // The avatar maker (row 2.37 item 5): a face nobody is editing is a face, not a stalled panel.
  avatar:      { idle: true },
  // A dashboard placed as a panel (a billboard, a frame showing another dashboard, row 2.38) is a container:
  // its own panels are watched; the container doing nothing is not a stall.
  dashboard:   { idle: true },
  view:        { idle: true },
  // The voice recordings (row 2.44): a list nobody is reviewing is a list, not a stalled panel.
  voice_review: { idle: true },
  // The voice model's steps (2026-10-04): one step on screen, waiting on nobody; nobody pressing is not a fault.
  voice_model: { idle: true },
};

export function expectFor(type, table = HEALTH_EXPECT) {
  const row = table[type] || {};
  return {
    idle: !!row.idle,
    expectMs: Number.isFinite(row.expectMs) ? row.expectMs : DEFAULT_EXPECT_MS,
    settleMs: Number.isFinite(row.settleMs) ? row.settleMs : DEFAULT_SETTLE_MS,
  };
}

// ---------------------------------------------------------------------------------------
// judgePanel — one panel, one verdict. PURE.
//
// `panel`  { id, type, mountedAt, lastSeenAt, lastErrorAt, reportedEmpty }
// `now`    ms
//
// Returns `{ ok, kind, since, why }`. `kind` is null when it is fine.
// ---------------------------------------------------------------------------------------
export function judgePanel(panel = {}, now = 0, table = HEALTH_EXPECT) {
  const { idle, expectMs, settleMs } = expectFor(panel.type, table);
  const mountedAt = Number(panel.mountedAt) || 0;
  const good = (kind = null, why = '') => ({ ok: !kind, kind, since: null, why });

  // AN ERROR IS BELIEVED IMMEDIATELY, because unlike silence it is unambiguous — something
  // said so. Reported even for an `idle` module: a clock that threw is still broken.
  if (panel.lastErrorAt) {
    return { ok: false, kind: 'errored', since: Number(panel.lastErrorAt),
             why: panel.errorText || 'the panel reported an error' };
  }

  // A PANEL THAT SAYS IT HAS NOTHING TO SHOW IS NOT BROKEN SOFTWARE, and this is the one that
  // would otherwise be mistaken for it: "no photo source connected" is a setup state with a
  // human repair, and rebooting a screen over it would be absurd. Reported so a person can be
  // told, and marked so the ladder can skip straight past the machine remedies.
  if (panel.reportedEmpty) {
    return { ok: false, kind: 'empty', since: Number(panel.emptySince) || mountedAt,
             why: panel.emptyText || 'the panel has nothing to show' };
  }

  if (idle) return good();                 // silence is its normal state

  // Still settling. Some modules do real work before their first publish, and judging one at
  // ten seconds would mostly measure the network.
  const seen = Number(panel.lastSeenAt) || 0;
  if (!seen && now - mountedAt < settleMs) return good();
  if (!seen) {
    // IT MOUNTED AND NEVER SAID A WORD. Worth reporting as stalled from the MOUNT, not from
    // now — the fault is as old as the panel, and dating it from the moment somebody noticed
    // would restart the grace period every time it was checked.
    return { ok: false, kind: 'stalled', since: mountedAt,
             why: 'the panel has not said anything since it mounted' };
  }

  if (now - seen > expectMs) {
    return { ok: false, kind: 'stalled', since: seen,
             why: 'the panel has been silent longer than it should be' };
  }
  return good();
}

// Everything on a screen at once. Returns only the faults, worst first — an error is more
// certain than silence, and a fault that is older is more certain than a fresh one.
export function judgeScreen(panels = [], now = 0, table = HEALTH_EXPECT) {
  const rank = { errored: 0, stalled: 1, empty: 2 };
  return (panels || [])
    .map((p) => ({ panel: p, ...judgePanel(p, now, table) }))
    .filter((v) => !v.ok)
    .map((v) => ({ module: v.panel.id, type: v.panel.type, kind: v.kind, since: v.since, why: v.why }))
    .sort((a, b) => (rank[a.kind] - rank[b.kind]) || (a.since - b.since));
}

// ---------------------------------------------------------------------------------------
// createHealthWatch — the only impure part, and it is thin on purpose.
//
// It listens for heartbeats and remembers the last one per panel. It does not decide anything
// and it does not act; a host asks it for panels and hands those to `judgeScreen`.
//
// A HEARTBEAT IS ANY PUBLISH ON A TOPIC THE MODULE OWNS, which is why no module had to change:
// `photos/next` from a slideshow, `segment/done` from the director. Prefix matching is crude
// and it is the right kind of crude — it cannot go stale when a module adds a topic.
// ---------------------------------------------------------------------------------------
export function createHealthWatch({ bus, now = () => Date.now() } = {}) {
  if (!bus) throw new Error('createHealthWatch: a bus is required');
  const panels = new Map();     // id -> record
  const offs = [];

  function add(id, type) {
    const t = now();
    panels.set(id, { id, type, mountedAt: t, lastSeenAt: 0, lastErrorAt: 0 });
    return panels.get(id);
  }
  function forget(id) { panels.delete(id); }

  function beat(id) {
    const p = panels.get(id);
    if (!p) return;
    p.lastSeenAt = now();
    // A HEARTBEAT CLEARS AN ERROR. A panel that recovered on its own must not stay marked
    // broken forever — otherwise one transient blip pins it at "faulty" until a remount, and
    // the ladder acts on a fault that is no longer there.
    p.lastErrorAt = 0;
    p.reportedEmpty = false;
  }

  function fail(id, text = '') {
    const p = panels.get(id);
    if (!p) return;
    p.lastErrorAt = now();
    p.errorText = String(text || '');
  }

  function empty(id, text = '') {
    const p = panels.get(id);
    if (!p) return;
    if (!p.reportedEmpty) p.emptySince = now();
    p.reportedEmpty = true;
    p.emptyText = String(text || '');
  }

  // One subscription per panel prefix rather than a wildcard, because the bus has no wildcard
  // and adding one for this would be a bigger change than the feature.
  function watch(id, type, prefixes = null) {
    const rec = add(id, type);
    for (const prefix of prefixes || [type]) {
      // Topics are `<prefix>/<something>`; a module owns its own prefix by convention and
      // MODULE_VERBS already relies on that.
      for (const topic of [`${prefix}/next`, `${prefix}/prev`, `${prefix}/shown`,
                           `${prefix}/state`, 'segment/done', 'segment/progress']) {
        offs.push(bus.subscribe(topic, (payload, _topic, meta) => {
          // *** A MESSAGE THAT NAMES ITS PANEL IS THAT PANEL'S HEARTBEAT ONLY (2026-09-29). ***
          // Two photos panels on one screen used to count each other's `photos/next`, so a
          // frozen slideshow beside a working one never looked frozen. photos.js now tags its
          // own advances (`meta.slideshow = 'photos:<panel id>'`); a tag naming another panel
          // is not this one's pulse. An untagged message (a switch, the verb router) still
          // counts for every panel of the type, as before.
          const owner = meta && (meta.panel || meta.slideshow);
          if (owner && owner !== id && owner !== `${type}:${id}`) return;
          beat(id);
        }));
      }
    }
    return rec;
  }

  return {
    watch, forget, beat, fail, empty,
    has: (id) => panels.has(id),
    panels: () => [...panels.values()].map((p) => ({ ...p })),
    // The whole point, in one call.
    faults: (table = HEALTH_EXPECT) => judgeScreen([...panels.values()], now(), table),
    destroy() {
      offs.forEach((off) => { try { off(); } catch { /* already gone */ } });
      offs.length = 0;
      panels.clear();
    },
  };
}
