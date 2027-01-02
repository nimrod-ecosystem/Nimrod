// arrangement.js -- WHAT IS ON THIS SCREEN, AND WHERE. Step 6 of the port, Stage 1 (2026-09-30).
//
// The arrangement-owner half of the kiosk, moved out of kiosk.js as a plain factory: resolving the
// saved layout against the modules that exist (and repairing orphans), partitioning the modules into
// slots / the one-at-a-time stage / the HUD overlays / the ambient layer, mounting all of it (the
// failed-slot notices and the empty-screen sentences included), which panel the bar and the ring are
// about (focus, and the unplaced swap), the rebuild a screen swap runs, `showModule`, recovery's hands
// (`recFor` / `remountPanel` / `swapPanel`), the mirror/clock corners, and the screen's links.
//
// *** A PURE MOVE. *** Every function below was cut from kiosk.js and pasted here unchanged, comments
// included, apart from three things handed in as getters -- `runtime()`, `health()`, `profileId()`,
// each built or changed by the shell after this factory exists -- and the three boot-time overlay
// mounts becoming `mountOverlays()`. Proven by a moved-code diff, the calculator port's method. So the
// long comments below still say "this file" and "the kiosk" where they meant kiosk.js: they are the
// history of THIS code, and rewriting them in the same commit would make the move unprovable.
//
// NOT A MODULE YET. Stage 2 puts `modules/view.js` over this, Stage 3 lets the shell mount it as a
// module on the modules page, Stage 4 flips the real kiosk. Until then kiosk.js is the only caller,
// and the kiosk's public handle is unchanged.
//
// WHAT STAYS IN THE SHELL (kiosk.js): sign-in and push, the one-per-screen arbiters (audio, camera,
// mic, output, the drive socket, the call transport), the input runtime and cursor, the health watch
// and the recovery LADDER (it calls the hands here), burn-in, the bar's auto-hide, fullscreen, the
// caregiver hotkeys, the transport bar and the settings menu (they READ this arrangement), and the
// screen stack (`kiosk/show`, `kiosk/back`).
//
// *** THE STATE, AND THE ROOM LEFT IN IT FOR SCENE PLACEMENT. *** Two values are this arrangement's
// own: `profile` (the screen record; its `.modules` are what can be shown) and `layout` (whatever
// `resolveLayout` returned: null, or `{ preset, slots }`). Everything else here is derived from those
// two, or is a mounted record. Callers read ALL of it through functions (`arr.layout()`,
// `arr.stageRec()`, ...), never a captured value, because a swap replaces it. That is the room:
// Mike's 2026-09-30 ruling brings free placement back, so a second placement kind -- a module placed
// IN THE SCENE (x/y, rotation, layer, wall: Design's room recipe, `kind: "module"` items) beside the
// snapped slots -- arrives as one more field on `layout` (`layout.placed`), one more record list beside
// `slotRecs`, and one more place that `partition()`'s placed ids, `recFor()` and `focusRing()` look.
// No caller's shape changes for it. (What it needed OUTSIDE this file -- layout.js dropped unknown
// keys, the composer's save did too, the 09-12 reload watch would reload the screen on every drag --
// is listed in the step 6 plan's 2026-09-30 revision.)
//
// *** STAGE R (2026-09-30): BUILT. *** `layout.placed` (layout.js says what an entry is) is mounted by
// `mountPlaced()` into three layers this file adds to the dashboard, each on the one depth scale
// (layers.css): the SCENE (behind the grid -- the room, when the dashboard's `layout.scene` is one, and
// a module in one of its slots or freely on its walls), the SCREEN (flat, above the grid) and the
// OVERLAY (above everything but the bar and the menus). `placedRecs` sits beside `slotRecs`;
// `partition()`, `unplacedDefs()`, `focusRing()`, `focusedRec()`, `paintFocus()`, `recFor()`,
// `showModule()`, recovery's hands, `applyModules()` and `destroy()` all look there too, and every
// placed record is `watchRec`-ed like a slot. A placement change is applied IN PLACE by
// `applyPlaced()`: the moved module is re-styled (or re-parented onto another layer) -- the same
// instance, nothing remounted -- which is what lets the 09-12 watch leave placement-only changes alone
// (`layoutChange` in layout.js). A layout with nothing placed creates none of it: no layer, no import
// of the room renderer (it is loaded only when a layout names a room), no change to any ring.

import {
  withSizes, withShare, shareOf,
  normalizeLayout, isArranged, resolveLayout, gridStyle, slotStyle, placedGeometry, layoutChange, normalizePlacedEntry,
  isPagePreset, pageCellStyle, FULL_OVERLAY_TYPES, normalizeSigns, normalizePaint, SIGN_WORDS_MAX, tabsOf, tabInFront, withTab, withoutTab,
} from './layout.js';

// Re-exported so the shell (kiosk.js already imports this file) can classify a change without a new
// import line.
export { layoutChange };
import { getManifest } from './module.js';
import { DEFAULT_WORDS, readSign, signRows } from './sign_words.js';
import { MODULE_CATEGORIES } from './library.js';   // which modules are games (`gameAlone`)
import { EDIT_DEFAULTS as MODEL_EDIT_DEFAULTS } from './edit_model.js';   // a drag stops where the Transform rows stop (note GS 2)
const MODEL_LIMITS = MODEL_EDIT_DEFAULTS.limits;
import { SCENE_BEHIND_KEY } from './scene_behind.js';
import { writePosition } from './restart.js';
import { createScreenLinks } from './screen_links.js';
import { SCENE_INSTANCE, SCENE_PARTS, listenSceneParts, setSceneParts } from './livescene.js';
import { DASHBOARD_GO_TOPIC, OPENS_TYPE, OPENS_PRESS_TOPIC } from './dashboard_nest.js';
// Row 2.38, the map editor: a change that only moves a room object's door is applied in place too
// (room_doors.js argues where a door is saved and why that is not a rebuild).
import { hasSigns, isPainted } from './room_presets.js';
import { createPlacePaint } from './place_paint.js';   // (row 2.878) a color, a pattern, a shader, or a drawing behind the dashboard
import { BEHIND, behindFields } from './panel_behind.js';
import { classifyLayoutChange, sceneDoorChanges, sceneDoors, withDoor, withLook, sceneLooks, tidyScene, sceneRecipe } from './room_doors.js';
import { LOOK_FIELD, LOOK_DEFAULT, builtActions } from './brick_builds.js';
export { classifyLayoutChange };
import { SHELL_PROMOTE, SHELL_DEMOTE } from './shell_verbs.js';
import { QUICK_SWAP_TOPIC, verbTopic } from './actions.js';
// 2026-10-02: EDIT ANY MODULE IN PLACE (edit_mode.js argues it). This file owns which panel is being edited
// on this dashboard, the ✎ corner beside ⤢, and the `shell/edit-panel` verb.
import { createEditMode, EDIT_PANEL_TOPIC, editSettingsFrom, ensureEditCss } from './edit_mode.js';
import { moveKeeping } from './dom_move.js';
import { createClockPlace, clockOnOf } from './clock_place.js';   // the corner clock on one panel (row 2.954)
import { wantSceneClock } from './scene_clock.js';   // ...and in the scene itself
import { drawTabs } from './panel_tabs.js';     // panels that share one place (row 2.878)
import { giveRoom, watchRoom, roomSign } from './panel_give.js';   // panels share the room by what is in them, until somebody sizes them
import { WAKE_VERBS } from './panel_ring.js';
import { drawLines } from './panel_lines.js';   // the edges between the panels (row 2.878)
import { cornerShowCss } from './panel_corners.js';   // corner on hover (2026-10-09): when the corner shows
// Row 2.62 step 4: a room's own objects as things an automation can drive (room_drive.js argues the shape).
import { ROOM_DRIVE_FIELDS, ROOM3D_DRIVE_FIELDS, roomTargetId, emptyHandle } from './room_drive.js';

// =====================================================================================================
// *** MAKE A PANEL BIGGER, ONE LEVEL AT A TIME (2026-10-02). *** Mike: "something that pops up in the
// bottom right corner of each module to make that module full screen in the dashboard and then fullscreen
// on the screen. I guess that would just keep going all the way up and down with nested things. You're
// pretty much just promoting it to one level higher."
//
// THIS FILE OWNS ONE LEVEL: a panel FILLS ITS DASHBOARD (`promote(id)`) -- a slot's cell takes the whole
// grid, a module placed flat on the screen takes the whole dashboard, and every other panel is hidden
// (visibility, never unmounted: they keep playing, as a hidden panel does by default, and come back exactly
// as they were). Pressed again it answers `{ level: 'top' }` and the SHELL takes the next level up (kiosk.js:
// the screen). A nested dashboard (a TV) is one panel of the dashboard it sits in, so it promotes the same
// way, one level at a time; its own panels are reached by going IN (its opener covers them), where they are
// this file's panels again. `demote()` is one level down.
//
// NOT HERE: a module drawn INSIDE A ROOM (in a room's slot, or on one of its walls) has the room's own
// perspective around it; lifting it out to fill the dashboard is the room's close-up's job (room_objects),
// so it gets no corner and promoting it answers `{ level: 'top' }` (the shell's level: the screen).
//
// THE CORNER BUTTON: on every panel this file draws (`corners`, on by default; a nested dashboard passes
// false -- its opener is over it), bottom right, shown on hover or keyboard focus and while promoted. It
// SAYS what was pressed (SHELL_PROMOTE { id }) and the shell decides, so the corner, the menu row, a switch
// and "make it bigger" are one press. 44px: the WCAG 2.5.5 touch-target size, the same floor every other
// control here keeps -- a fixed number on purpose, not a preference (a smaller corner is a missed press).
//
// *** IT TAKES ITS OWN PRESSES, AND ONLY WHILE IT IS SHOWN (2026-10-02 evening). *** Mike, on the bench, a
// 2x2: "clicking on it doesn't grow any of the modules. It seems to pull up the transport bar." The corner
// sits in `.k-cell`/`.k-stage`, which pass presses through (`pointer-events:none`, kiosk.css: the ambient
// layer behind the gaps must stay reachable; `.k-mod` takes them back). The corner INHERITED that, so every
// press on it -- mouse or touch -- fell through to the module underneath, whose pointerdown brought the bar
// up. The suites pressed it with `button.click()`, which skips hit-testing, so they never saw it
// (screen_controls_test now presses where the browser would). So the corner says `pointer-events:auto`
// itself -- but only while it is SHOWN: an invisible 44px button would quietly eat a press meant for the
// panel (a calculator's "=" sits right there). Shown = hovered, focused, promoted, or `data-corners="up"`
// on the kiosk, which kiosk.js sets for the bar's time after any press, so a screen with no hover (touch)
// gets them too: tap once, the bar AND the corners come up; tap a corner.
//   *** CORNER ON HOVER (Mike, 2026-10-09): "should only show when you have the cursor in the area." ***
// Superseded what the paragraph above and "THE WAY BACK" below say about WHEN it shows: panel_corners.js
// decides now -- the panel under the mouse (with a short grace), the panel a finger tapped (the bar's
// time), keyboard focus inside it. Not every panel after any click, not a mouse click's leftover focus,
// and not a ⤡ left up on a panel made bigger (it still reads ⤡ and still goes down: hover or tap it).
//   NOT HOVER AFTER A TOUCH: Chrome gives the spot under a finger `:hover` before it hit-tests the tap, so
// the hover rule woke a hidden corner in time to take a tap meant for the panel (measured with real touch
// input). kiosk.js marks `<html data-press="touch">` on a touch/pen press and clears it on a mouse's.
//   NEVER UNDER THE BAR: a bottom-row corner can sit under the transport bar (a 2x2's lower-left one, under
// the placed bar, measured). kiosk.js lifts any corner that overlaps a bar that is showing, through
// `--k-corner-lift` on the button; 0 everywhere else.
//   THE WAY BACK (2026-10-03). Mike, after the deploy: "Promote works now but there's no way to demote it."
// A panel filling its dashboard kept ⤢ ("fill the screen"), and both bars said Bigger: every visible press
// went UP. On a kiosk that is already full screen the screen level looks like the dashboard level, and its ⤡
// came back down to that same ⤢ -- a loop with no way out by pointer. So a panel made bigger at ANY level
// reads ⤡ and its corner says SHELL_DEMOTE: the spot that made it bigger is the way back, one level a press.
// It stays shown while promoted (`[data-promoted]>.k-promote`), not only on hover. Going further up is the
// bars' Bigger, the menu's row, a switch, or "full screen" -- not this corner.
//   OVERLAYS STAY OVER A PANEL THAT FILLS ITS DASHBOARD, AND STEP ASIDE WHEN ONE FILLS THE SCREEN (2026-10-03,
// "Over the dashboard"). Before this, every placed module -- overlays too -- was hidden the moment any panel
// filled the dashboard, while the corner clock stayed until the screen level. Argued:
//   FOR staying: an overlay is something somebody put OVER the dashboard on purpose -- a small clock over the
//   photos is the case it exists for -- and making the photos bigger is "show me this more", not "take my clock
//   away". It is also what the corner clock already does, so the two kinds of small clock now agree.
//   AGAINST: an overlay covers a corner of the panel you made bigger. The next level (Bigger again, "full
//   screen") hides every overlay and the corner clock and mirror with them, so a true full view is one press on.
// A panel that IS an overlay and was made bigger is never hidden by this (`:not([data-promoted])`).
// =====================================================================================================
const PROMOTE_CSS_ID = 'k-promote-css';
const PROMOTE_PX = 44;
function ensurePromoteCss() {
  if (typeof document === 'undefined' || document.getElementById(PROMOTE_CSS_ID)) return;
  const s = document.createElement('style');
  s.id = PROMOTE_CSS_ID;
  s.textContent = `
.k-promote{position:absolute;right:calc(6px + var(--k-corner-shift, 0px));bottom:calc(6px + var(--k-corner-lift, 0px));z-index:calc(var(--z-panel-contents,300) + 20);
  width:${PROMOTE_PX}px;height:${PROMOTE_PX}px;margin:0;padding:0;border-radius:10px;cursor:pointer;
  border:1px solid var(--border);background:var(--surface);color:var(--text);
  font:600 22px/1 system-ui,-apple-system,Segoe UI,sans-serif;opacity:0;pointer-events:none;transition:opacity .15s}
${cornerShowCss('.k-promote')}
/* THE SWAP BUTTON (row 2.714; Mike, 2026-12-26: "a little swap button up top"): on a panel with a quick swap, top right, always there, because
   it is the way to the panel's other half and not a tool for arranging. A module keeps its top line clear of it by [data-has-swap]. */
.k-swapc{position:absolute;right:6px;top:calc(6px + var(--k-dodge-tr, 0px));z-index:calc(var(--z-panel-contents,300) + 20);
  width:${PROMOTE_PX}px;height:${PROMOTE_PX}px;margin:0;padding:0;border-radius:10px;cursor:pointer;pointer-events:auto;
  border:1px solid var(--border);background:var(--surface);color:var(--text);font:600 22px/1 system-ui,-apple-system,Segoe UI,sans-serif}
@media (prefers-reduced-motion: reduce){.k-promote{transition:none}}
[data-promoted-panel]>.k-stage>.k-cell:not([data-promoted]),
[data-promoted-panel]>.k-placed:not(.k-placed-overlay)>.k-pcell:not([data-promoted]){visibility:hidden}
[data-promoted-panel][data-shows-behind]>.k-stage>.k-cell:not([data-promoted]),
[data-promoted-panel][data-shows-behind]>.k-placed:not(.k-placed-overlay)>.k-pcell:not([data-promoted]){visibility:visible;pointer-events:none}
.kiosk[data-promoted="screen"] .k-placed-overlay>.k-pcell:not([data-promoted]){visibility:hidden}
/* Kept in view means BEHIND: a module placed freely is in a layer above the grid, so it sat on top of the panel made bigger, and its
   box took the presses (the panel takes them back from its cell). Important, because the layer's own depth is inline. */
[data-promoted-panel]:has(>.k-stage>.k-cell[data-promoted])>.k-placed-screen{z-index:calc(var(--z-panels, 200) - 1)!important}
[data-promoted-panel][data-shows-behind]>.k-placed:not(.k-placed-overlay)>.k-pcell:not([data-promoted])>.k-mod{pointer-events:none!important}
[data-promoted-panel]>.k-stage>.k-cell[data-promoted]{grid-area:1/1/-1/-1!important;z-index:5}
[data-promoted-panel]>.k-placed>.k-pcell[data-promoted]{inset:0!important;left:0!important;top:0!important;
  width:100%!important;height:100%!important;transform:none!important;display:flex!important;z-index:99!important}
.kiosk[data-promoted="screen"] .k-mirror,.kiosk[data-promoted="screen"] .k-clock{visibility:hidden}`;
  document.head.append(s);
}

// Where a dashboard remembers its panels switched to another module (`switchPanel`): { id: type }.
export const PANEL_SWITCHES_KEY = 'panelSwitches';
// The dashboard's ROOM, as one more thing edit mode can edit beside its panels (see "THE DASHBOARD'S ROOM,
// EDITED IN PLACE" below). A fixed name, not a module instance's id.
export const ROOM_PANEL_ID = 'scene:room';
// THE ROOM'S PIECES IN THE SWITCH LAP (2026-10-02; "THE ROOM'S PIECES" below). Each pressable piece is a ring
// stop `scene:room/<key>` of this type; actions.js MODULE_VERBS routes its `select` to this topic on that stop.
export const ROOM_PIECE_TYPE = 'room-piece';
export const ROOM_PIECE_PRESS_TOPIC = 'room-piece/press';
export const ROOM_PIECE_PREFIX = `${ROOM_PANEL_ID}/`;
// THE DASHBOARD'S BACKGROUND (B1, 2026-11-26; layout.js BACKGROUNDS argues it), as one more thing edit mode can edit: chosen
// by a press on nothing else while editing, or the menu's "Edit the background". A fixed name, like the room's.
export const BACKGROUND_PANEL_ID = 'scene:background';
export const BACKGROUND_KEY = 'background';
// *** KEYS MOVE THE CHOSEN THING (proposal_edit_moves_things step 1, 2026-11-26: "Dragging is not the only way, or Edit
// moves nothing for somebody who cannot drag"). *** In Edit, with handles on the chosen thing: an arrow moves it, Shift
// and an arrow moves it further, + and - make it bigger and smaller; a grid panel's arrow swaps it with the panel that
// way. THE NUMBERS are the screen's settings (Mike, 2026-11-26: "Please make them a setting."; edit_mode.js
// EDIT_STEP_FIELDS, read by editSettingsFrom): 1% of what it sits in, Shift 5%, a size step 10%, unless chosen otherwise.
// These three are only what is used where no settings doc is handed in.
export const NUDGE_STEP = 0.01;
export const NUDGE_BIG_STEP = 0.05;
export const NUDGE_GROW = 1.1;
const NUDGE_DIRS = Object.freeze({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] });
/** The cell a grid panel's arrow goes to: the nearest whose middle is that way from `from`'s middle, else null. PURE. */
export function neighbourCell(from, cells, [dx, dy]) {
  if (!from || !Array.isArray(cells)) return null;
  const mid = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const a = mid(from);
  let best = null, bestScore = Infinity;
  for (const c of cells) {
    if (!c || !c.rect || c.rect === from) continue;
    const b = mid(c.rect);
    const along = (b.x - a.x) * dx + (b.y - a.y) * dy;      // how far that way
    if (along <= 1) continue;
    const across = Math.abs((b.x - a.x) * dy) + Math.abs((b.y - a.y) * dx);   // how far off the line
    const score = along + across * 2;
    if (score < bestScore) { bestScore = score; best = c; }
  }
  return best;
}
// A PANEL THAT FLOATS ON REQUEST (Mike's list 09-30, Scoreboard item 5; "A PANEL ASKS TO FLOAT" below).
// `shell/place { id, place?: 'overlay' | 'slot', x?, y?, w?, h?, scan?, claim?, reply? }`: a panel asks this
// dashboard to float it over the others, put it back, or put it in / take it out of the switch lap.
// `panel/placed#<id> { id, place, scan }`: what this dashboard tells a panel about where it now is.
export const PLACE_REQUEST_TOPIC = 'shell/place';
export const PLACED_TOPIC = 'panel/placed';

// =================================================================================================
// *** A MOVE THAT KEEPS WHAT IS PLAYING (2026-10-02; Mike's list 09-30, ~row 1325: "Changing a Room row
// reloads a video sitting in the room"). *** `moveKeeping` (dom_move.js, re-exported here): every place this
// file moves a module that is already in the page uses it, so an embedded video carries on.
// Argued against the other way, keeping the module boxes where they are and swapping only the room beneath:
//   FOR it: works in every browser, no fallback.
//   AGAINST it: a module in a room is drawn BY the room -- inside its slot, at its stage's scale, under a 3D
//   wall's transform -- so its box has to be inside the room's own elements. Outside them, every room's
//   projection would have to be redone by hand beside it, and a 3D wall's transform cannot be borrowed by an
//   element that is not inside that wall at all. The only way to "swap the room beneath" is for each renderer to
//   keep its slots, stage and walls as the SAME elements across a redraw -- a promise every later change to
//   room_scene.js and room3d.js would have to keep, for a shape change that adds and removes slots.
// =================================================================================================
export { moveKeeping };

const MIRROR_SIZES = ['sm', 'md', 'lg'];
const CORNERS = ['tr', 'br', 'bl', 'tl'];
const KDEF = { mirror: { size: 'lg', corner: 'tr' }, clock: { corner: 'bl' } };
// =====================================================================================================
// *** "SHOW A SMALL CLOCK" (Mike, 2026-10-03: "full screen photos with a small clock overlay somewhere"). ***
// The corner clock has always been here -- an UNPLACED clock module, drawn small in a corner with no panel
// chrome, on a backing checked for contrast over pure white and pure black in every theme
// (dev/clock_hud_contrast_test.html) -- but nothing on any screen said so, and its corner (`settings.kiosk.
// clock.corner`) had no control at all. Now it is a row on the ⚙ menu's Display tab (kiosk.js) and a choice in
// Add: off, or one of the four corners.
//   'off' HIDES the corner clock and keeps the clock module (its own settings -- 12 or 24 hours, the date --
//   are kept, and turning it back on is instant). Argued against removing the module on 'off': removing loses
//   those settings and makes "on" a module to make again; hiding costs one small panel left mounted.
//   The default stays bottom left (KDEF), as it always was: nobody's corner clock moves.
// Exported so the kiosk's row, Home and the suites name the same five.
// =====================================================================================================
export const CLOCK_CORNERS = Object.freeze(['off', 'tl', 'tr', 'bl', 'br']);
export const SMALL_CLOCK_KEY = 'clockCorner';
export const SMALL_CLOCK_FIELD = Object.freeze({
  key: SMALL_CLOCK_KEY, label: 'Show a small clock', kind: 'choice', level: 'standard', default: KDEF.clock.corner,
  options: [
    { value: 'off', label: 'Off' }, { value: 'tl', label: 'Top left' }, { value: 'tr', label: 'Top right' },
    { value: 'bl', label: 'Bottom left' }, { value: 'br', label: 'Bottom right' }, { value: 'scene', label: 'In the scene' },
  ],
  hint: 'in the scene: in Winter a snowman writes it in the snow, and in Cyberpunk a man on the street has it on his sign; other themes show the corner clock. On a phone, a corner clock steps to another corner while somebody is standing there',
});
// *** NOT OVER A GAME THAT FILLS THE SCREEN (Mike, 2026-12-25: "the clock keeps forcing itself on top of the game, so I
// can't play the game because it's blocking the buttons"). *** A clock no panel holds is the corner clock, bottom left
// unless somebody says otherwise, and on a phone that is where a game keeps its buttons. While the only panel to see is a
// game, the corner clock and the corner mirror step aside (kiosk.css `data-game-alone`): hidden, still running, back when
// the game is not alone. A clock whose alarm or timer has gone off shows whatever is on the screen, until it is answered.
//   GAMES ONLY: photos with a small clock over them is a dashboard somebody asks for (dashboards.js has it ready made).
//   ALSO WHEN A CORNER WAS CHOSEN: it was chosen for the dashboard, often before the game was put on it, and a covered
//   button cannot be pressed. AGAINST, and why this is a row and not a rule: somebody may want the time while they play.
export const CLOCK_GAMES_KEY = 'clockOverGames';
export const CLOCK_GAMES_FIELD = Object.freeze({
  key: CLOCK_GAMES_KEY, label: 'Small clock and mirror over a full-screen game', kind: 'toggle', level: 'standard', default: false,
  onLabel: 'Show', offLabel: 'Hide', hint: 'an alarm or a finished timer still shows',
});
export const clockOverGames = (s) => s?.kiosk?.clock?.overGames === true;
/** Is this kind of module a game? Its library chips say so; one that is also something to look at (films, a pond) is not. */
export const isGameType = (type) => { const c = MODULE_CATEGORIES[type] || []; return c.includes('games') && !c.includes('visual'); };
/** The corner the corner clock is set to in a settings doc (`off` included), or the default. Pure. */
export function clockCornerOf(s) {
  const c = s && s.kiosk && s.kiosk.clock && s.kiosk.clock.corner;
  return CLOCK_CORNERS.includes(c) ? c : KDEF.clock.corner;
}
/** In the scene (scene_clock.js)? Kept beside the corner, which is where the clock goes in a theme whose scene has no place for it. Pure. */
export const clockInScene = (s) => s?.kiosk?.clock?.scene === true && clockCornerOf(s) !== 'off';
/** What "Show a small clock" says, and what choosing one of its values writes. Pure, both. */
export const clockChoiceOf = (s) => (clockInScene(s) ? 'scene' : clockCornerOf(s));
export const clockChoices = Object.freeze([...CLOCK_CORNERS, 'scene']);
export function clockPatchFor(value, s = null) {
  if (value !== 'scene') return { corner: value, scene: false };
  const c = clockCornerOf(s);
  return { corner: c === 'off' ? KDEF.clock.corner : c, scene: true };
}
const wrap = (i, n) => ((i % n) + n) % n;

export function createArrangement({
  bus, user, storage, embedded = false, settings,
  // The DOM the shell drew. The arrangement fills these; it never creates or removes them.
  kioskEl, stageEl, mirrorEl, clockEl, ambientEl,
  // The shell's hands: how a module instance is mounted, torn down and watched (they hold the
  // per-instance state handles and the health watch, which stay in the shell), and how the bar is
  // redrawn once the arrangement has changed what it lists.
  mountInstance, destroyRec, watchRec = (rec) => rec, renderMods: renderModsHost = () => {},
  // One module at a time: the one asked for is up (showPrimary), so what was opened while it loaded can name it.
  stageUp = () => {},
  // GETTERS, NOT VALUES. Each is built or changed by the shell AFTER this factory exists -- the input
  // runtime, the health watch, the screen id a swap changes -- so a value captured here would be null
  // (or the boot screen's) forever. The same reason kiosk.js's `childCtx` hands modules getters.
  runtime = () => null, health = () => null, profileId = () => null,
  // The screen's flash limit (flash_limit.js), a getter, for the dashboard's room. Absent: the room uses flash_limit.js's
  // default (no limit, since 8a89e31).
  flashLimit = undefined,
  // The corner "make it bigger" button on each panel (the header above PROMOTE_CSS_ID). A nested
  // dashboard passes false: its opener covers its panels, and going in is how they are reached.
  corners = true,
  // EDIT MODE ON THE DASHBOARD'S ROOM (2026-10-02; see ROOM_PANEL_ID below). Both optional.
  //   layoutStore  { get() -> the layout as SAVED, save(next) }: where a changed door or Room row is written.
  //                Absent: the change is applied on the screen and kept in memory only (a preview page).
  //                (2026-10-04: `save(next, base)` -- where the change waited on the screen before saving, the
  //                layout it was made FROM comes too, so a host whose doc changed meanwhile (another device)
  //                can merge rather than lay a stale copy over it. A host may ignore it.)
  //   listDashboards() -> Promise<[{ id, name }]>: the choices for what a room object opens.
  layoutStore = null,
  listDashboards = null,
  // ROW 2.62 STEP 4 (room_drive.js): `driveRoom(id, handle, fields)` -> a wrapped handle, the host's automation engine's
  // `wrapState`. Each object of this dashboard's room is registered through it while the room is mounted, so a rule can
  // drive its size, turn, colour and place. Absent (a preview, an embed with no engine): nothing is registered.
  driveRoom = null,
  // ROW 2.110: `notify(text)`, a short spoken and shown notice (the shell's output.notify): "This room is full",
  // "Nothing to undo". Absent: nothing is said, and the press simply does nothing.
  notify = null,
  // (row 2.858) What this screen's person's signs say (sign_words.js): { get() -> { words, colors }, set(patch) }. The host calls
  // `syncSigns()` when it changed somewhere else. Absent (a preview): a place's signs keep to what is saved with the place.
  sign = null,
  // (row 2.754) A room piece still to be earned: `pieceLock(id)` -> the words that say how, or '' (unlocks.js's answer).
  pieceLock = null,
  // B1 (2026-11-26): `background()` -> { title, help?, fields, values(), set(patch) } | null, the host's rows for the
  // dashboard's background: first what is in the slot (BACKGROUND_KEY, the layout's `scene` or the theme's own backdrop),
  // then the settings of what is in it (the theme's scene: how it moves, the village's look). The host writes them all.
  // Absent: the background is not offered in edit mode (a preview, a nested dashboard).
  background = null,
  // (row 2.878) What is painted behind this dashboard: { fields(row), pick(id) -> { set } | { why }, contrast() }, the host's, which knows somebody's drawings. Absent (a preview): it is drawn, and
  // its rows have no drawings.
  placePaint = null,
  // `panelActions(id)` -> [{ id, label, note?, run }], the host's buttons for a whole panel being edited (kiosk.js: behind the others).
  panelActions = null,
  // (2026-12-27) `sceneMotion()` -> how a moving scene moves on this screen now ('gentle' | 'calm' | 'still'), the host's answer:
  // its "Moving theme scene" row, less movement, a slow computer, a panel that asks for stillness. For a place whose backdrop IS a
  // moving scene (the concert stage), which no other setting reached. Absent: the place moves unless the device asks for less.
  sceneMotion = null,
} = {}) {
  // THE ARRANGEMENT'S OWN STATE (see the header). Set by `setProfile` and `resolve`, read by every
  // caller through `arr.profile()` / `arr.layout()`.
  let profile = null;
  let layout = null;
  // Every redraw of the bar is also when a panel's corner may need drawing (a remount, a swap, a switch
  // replaces what is in a cell): one place, so no path that changes a cell can leave one without it.
  function renderMods() {
    try { syncTabs(); } catch (err) { console.error('arrangement: tabs', err); }
    try { ensureCorners(); } catch (err) { console.error('arrangement: corners', err); }
    // A panel being edited that was remounted, swapped or taken off: edit mode follows it, or ends.
    try { editMode?.refresh(); } catch (err) { console.error('arrangement: edit mode', err); }
    try { syncShowsBehind(); } catch { /* before the promote state exists (boot) */ }
    try { syncGameAlone(); } catch { /* the same */ }
    clockPlace?.sync();
    try { syncPlaceMotion(); } catch { /* the same */ }
    renderModsHost();
  }

  // ---- the mirror/clock corners: what kiosk.js's header calls the kiosk LAYOUT, in `settings.kiosk`
  function applyLayout(s) {
    const k = (s && s.kiosk) || {};
    const m = { ...KDEF.mirror, ...(k.mirror || {}) };
    const c = { ...KDEF.clock, ...(k.clock || {}) };
    kioskEl.dataset.mirrorSize = MIRROR_SIZES.includes(m.size) ? m.size : KDEF.mirror.size;
    kioskEl.dataset.mirrorCorner = CORNERS.includes(m.corner) ? m.corner : KDEF.mirror.corner;
    // ('off' too, 2026-10-03: "Show a small clock: Off" -- kiosk.css hides the corner clock; SMALL_CLOCK_FIELD.)
    kioskEl.dataset.clockCorner = CLOCK_CORNERS.includes(c.corner) ? c.corner : KDEF.clock.corner;
    overGames = clockOverGames(s);
    const inScene = !!clockEl && clockInScene(s);
    if (inScene) kioskEl.dataset.clockIn = 'scene'; else delete kioskEl.dataset.clockIn;
    wantSceneClock(kioskEl, inScene);
    clockPlace?.set(inScene ? null : clockOnOf(s));
    try { syncGameAlone(); } catch { /* before the promote state exists (boot) */ }
  }
  let overGames = false;
  // The corner clock in a corner of one panel (clock_place.js). Only on a laid-out screen: with one panel shown at a time, the dashboard is the panel.
  const clockPlace = !clockEl ? null : createClockPlace({ root: kioskEl, clock: clockEl, stage: stageEl, find: (id) => {
    if (!layout) return null;
    const mod = (slotRecs.find((r) => r.id === id) || placedRecs.find((r) => r.id === id))?.el, box = mod?.closest?.('.k-cell, .k-pcell');
    return box ? { box, mod: mod.closest('.k-mod') } : tabInFront(layout, id) ? 'away' : null;
  } });
  /** The one panel there is to see: made bigger, alone in the slots, or on the one-at-a-time stage. Or null. */
  function aloneRec() {
    if (promoted) return recFor(promoted) || null;
    if (!layout) return stageRec;
    const held = layout.slots.filter(Boolean);
    return held.length === 1 ? slotRecs.find((r) => r.id === held[0]) || null : null;
  }
  function syncGameAlone() {
    const r = overGames ? null : aloneRec();
    if (r && isGameType(r.type)) kioskEl.dataset.gameAlone = '1'; else delete kioskEl.dataset.gameAlone;
  }

  // persist a mirror change into the profile settings (merges with theme/voice/clock)
  function patchMirror(patch) {
    const cur = settings.get().kiosk || {};
    settings.set({ kiosk: { ...cur, mirror: { ...KDEF.mirror, ...(cur.mirror || {}), ...patch } } });
  }
  // ...and the corner clock's corner, the same way ("Show a small clock", SMALL_CLOCK_FIELD).
  function patchClock(patch) {
    const cur = settings.get().kiosk || {};
    settings.set({ kiosk: { ...cur, clock: { ...KDEF.clock, ...(cur.clock || {}), ...patch } } });
  }
  // live bedside tuning of the mirror -> persisted to the profile settings
  function cycleMirrorSize(dir) {
    const i = MIRROR_SIZES.indexOf(kioskEl.dataset.mirrorSize);
    const j = Math.max(0, Math.min(MIRROR_SIZES.length - 1, (i < 0 ? MIRROR_SIZES.length - 1 : i) + dir));
    patchMirror({ size: MIRROR_SIZES[j] });
  }
  function cycleMirrorCorner() {
    const i = CORNERS.indexOf(kioskEl.dataset.mirrorCorner);
    patchMirror({ corner: CORNERS[wrap((i < 0 ? 0 : i) + 1, CORNERS.length)] });
  }

  // *** THIS SCREEN'S LINKS (2026-09-28, port-order step 5). *** A link joins one module instance's
  // port to another's, and per the 2026-09-17 ruling (a dashboard is a module that contains modules)
  // it is the CONTAINING screen's own structure: an array `links` beside `layout` on this screen's
  // settings doc, `settings.kiosk.links`, written with real instance ids. `screen_links.js` reads it and
  // owns the runner; THE RUNNER EXISTS ONLY WHILE THAT ARRAY IS NON-EMPTY, so a screen with no links
  // creates nothing and behaves exactly as it always has. There is no patch-bay UI; links are authored
  // by data. NOT in an embed: an embed is a preview host on somebody else's page showing one panel, and
  // wiring a visitor's preview into a real screen's links is not what it is for. Composition
  // identity (does a link enter a screen's fingerprint?) is deliberately untouched: NEW_CORE_SPEC.md
  // §1/§2 still lists it as [design]. `settings` is read lazily, at each `sync()`, never here.
  const screenLinks = embedded ? null : createScreenLinks({
    rootBus: bus, settings: () => settings.get(), modules: () => profile.modules, manifestOf: getManifest,
    // (2026-11-28, note HD 2) the page's theme scene as one more target: its snow, rain and light.
    scene: { instance: SCENE_INSTANCE, ports: SCENE_PARTS, listen: listenSceneParts, clear: () => setSceneParts(null) },
  });

  // *** A SLOT WHOSE MODULE NO LONGER EXISTS IS AN ORPHAN, AND ORPHANS USED TO EAT PANELS. ***
  //
  // `normalizeLayout` nulls any slot holding an id that is not in the profile — correctly, it
  // cannot render a module that is gone. But two things downstream then conspired:
  //
  //   * `mountLayout` skips a null slot with a bare `continue`, silently; and
  //   * `partition()` only fills `stageDefs` when there is NO layout at all.
  //
  // So a module that exists but whose slot was orphaned renders NOWHERE. Not in its slot, and
  // not on the stage either, because the stage is switched off whenever a layout is present.
  // A screen composed of Photos, Comet and Clock came up with no Photos panel anywhere and no
  // error, and a screen whose ONLY module was Photos came up announcing "This screen's panels
  // were removed" — while the panel sat in the profile, un-removed and unrendered.
  //
  // `isArranged` is checked against the RAW saved layout, which is why an all-orphaned layout
  // still counted as arranged and switched the stage off on its way to rendering nothing.
  //
  // Two repairs, and both are repairs rather than preferences:
  // The resolve-and-repair lives in layout.js, because the kiosk resolves a layout twice (boot
  // and screen swap) and view.js renders them too — one copy, or they drift.
  // An ambient module is scenery, not a panel waiting for a place (`partition` below).
  const spareOk = (m) => { try { return getManifest(m.type)?.mount !== 'ambient'; } catch { return true; } };
  // Called at boot and by a screen swap -- the same one line both used, so one copy.
  function resolve(savedLayout) {
    // Stage R: a PLACEMENT change that arrived before anything was mounted (the shell's boot gap,
    // between reading the saved layout and resolving it) is what gets resolved, so the screen comes up
    // with the move rather than without it. Only a placement change: a grid change is the shell's.
    if (lateLayout !== undefined) {
      if (layoutChange(savedLayout, lateLayout) === 'placement') savedLayout = lateLayout;
      lateLayout = undefined;
    }
    layout = resolveLayout(savedLayout, profile.modules, { spareOk });
  }
  let lateLayout;                           // see `applyPlaced`, before the first mount

  let stageDefs = [];
  let cameraDef = null, clockDef = null, ambientDef = null;

  // The partition, as a FUNCTION so a swapped-in screen goes through exactly the same rules
  // as one mounted at boot. Two code paths deciding where a camera goes is how a swapped
  // screen ends up subtly different from the same screen opened directly.
  function partition() {
    // Stage R: a module PLACED freely is placed, exactly as one in a slot is -- so a camera placed in
    // the scene is a panel, not the HUD mirror.
    const placedIds = new Set(layout
      ? [...layout.slots.filter(Boolean), ...(layout.placed || []).map((p) => p.id)] : []);
    stageDefs = [];
    cameraDef = null; clockDef = null; ambientDef = null;
    for (const mod of profile.modules) {
      if (placedIds.has(mod.id)) continue;                    // it lives in a slot
      if (layout && tabInFront(layout, mod.id)) continue;     // it is behind a tab: a clock there is not the corner clock too
      if (mod.type === 'camera') cameraDef = mod;
      else if (mod.type === 'clock') clockDef = mod;
      // A HEADLESS MOUNT, not a third hardcoded type -- a module DECLARES `mount: 'ambient'`
      // on its own manifest rather than kiosk.js naming it, so any future module can opt in
      // without this file changing again.
      else if (getManifest(mod.type)?.mount === 'ambient') ambientDef = mod;
      else if (!layout) stageDefs.push(mod);                  // no layout: the old stage
    }
  }

  // persistent HUD overlays (mounted once, left running)
  // The HUD overlays — the mirror and the corner clock. Same rule as the slots below, and here
  // it is worse if broken: this runs during BOOT, so a camera that throws on a machine with no
  // webcam used to reject before the stage was ever built and leave the whole kiosk on its
  // loading screen. An overlay is decoration on top of the screen; it cannot be allowed to
  // prevent the screen.
  async function mountOverlay(def, el) {
    const host = document.createElement('div'); host.className = 'k-mod';
    el.append(host); el.hidden = false;
    try {
      return await mountInstance(def, host);
    } catch (err) {
      console.error(`kiosk: ${def.type} overlay failed to start`, err);
      // Put the corner back the way it was. A HUD that cannot draw should leave no trace —
      // an empty translucent rectangle in the corner of a bedside screen is a thing somebody
      // has to wonder about, and there is nothing they could do about it.
      host.remove(); el.hidden = true;
      return null;
    }
  }
  let cameraRec = null;
  let clockRec = null;
  let ambientRec = null;
  // At boot, once `partition()` has run. (A swap mounts the same three lines inside `applyModules`.)
  async function mountOverlays() {
    cameraRec = cameraDef ? await mountOverlay(cameraDef, mirrorEl) : null;
    clockRec = clockDef ? await mountOverlay(clockDef, clockEl) : null;
    ambientRec = ambientDef ? await mountOverlay(ambientDef, ambientEl) : null;
  }

  // ---- a LAID-OUT stage: every slot mounted at once, in its grid position ----
  const slotRecs = [];
  // Which panels threw on mount, so the empty-screen message below can tell "nothing was ever
  // put here" apart from "what was put here would not start" — two situations that need
  // completely different things from the person reading them.
  const failedSlots = [];
  // A human name for a module WITHOUT mounting it — the manifest is readable from the registry
  // for exactly this reason. A panel that failed to start has no instance to ask for a title.
  const instanceTitle = (def) => getManifest(def.type)?.title || def.type;
  async function mountLayout() {
    // Each mount reports on its OWN panels. This list was filled here and never emptied, so after a
    // screen swap the empty-screen sentence below named the previous screen's failures as well.
    failedSlots.length = 0;
    stageEl.classList.add('k-grid');
    given = null;
    stageEl.setAttribute('style', gridStyle(layout.preset, layout.sizes));
    // A PAGE THAT SCROLLS (row 2.127): parts stacked, each as tall as its own "Height on the page" (kiosk.js applies it
    // from the panel's row); an empty slot takes no room.
    const page = isPagePreset(layout.preset);
    if (page) stageEl.dataset.page = ''; else delete stageEl.dataset.page;
    // ONE ABOVE ANOTHER ON A PHONE (row 2.714): a module whose panels are for reading asks for it (manifest `stackOnPhone`), and
    // kiosk.css does it by the window's width, so turning the phone or widening the window needs nothing drawn again.
    const stack = !page && layout.slots.filter(Boolean).length > 1
      && layout.slots.some((id) => getManifest(profile.modules.find((m) => m.id === id)?.type)?.stackOnPhone);
    if (stack) stageEl.dataset.stackOnPhone = ''; else delete stageEl.dataset.stackOnPhone;
    for (let i = 0; i < layout.slots.length; i++) {
      const cell = document.createElement('div');
      // `mod-box` lets the module size itself against this cell (see modules.css).
      cell.className = 'k-cell mod-box';
      cell.setAttribute('style', page ? pageCellStyle(null, !layout.slots[i]) : slotStyle(layout.preset, i));
      // *** NAME THE CELL, so anything that needs to find one does not count children. ***
      // Added for the guided tour, which has a beat about the live-view corner and had no way
      // to say so: the only selector available was `.k-cell:nth-child(2)`, which points at a
      // POSITION rather than at that panel. Move the layout and a positional selector keeps
      // resolving and starts highlighting the wrong quadrant — silently, which is worse than
      // highlighting nothing. `data-kind` breaks loudly instead, and `record_walkthrough.py`
      // is what hears it.
      cell.setAttribute('data-slot', String(i));
      stageEl.append(cell);
      const id = layout.slots[i];
      if (!id) continue;                                      // an empty slot is allowed
      const def = profile.modules.find((m) => m.id === id);
      if (!def) continue;
      cell.setAttribute('data-kind', def.type);
      const host = document.createElement('div'); host.className = 'k-mod';
      cell.append(host);
      // *** ONE PANEL MUST NOT BE ABLE TO TAKE THE SCREEN DOWN. ***
      //
      // This `await` used to be bare, and that single missing try/catch produced three of the
      // bugs reported off the live site at once. `mountInstance` calls `instance.init()`
      // unguarded, so ANY module throwing on mount rejected here — which aborted the whole
      // loop. Everything in a LATER slot was never built, and `slotRecs` stayed empty, so the
      // check below then announced *"This screen's panels were removed"* on a screen whose
      // panels had not been removed at all. A screen with one module that failed to start
      // rendered as a screen with nothing on it and a message blaming the person for it.
      //
      // Now: the cell says which panel could not start, in that cell, and every other slot
      // still mounts. That is the honest failure — a broken panel is one broken rectangle,
      // not a broken screen — and it is the same rule the Devices tab already follows, where
      // a camera that will not open must not take the switch bindings down with it.
      //
      // Deliberately not a modal, never a gate, and it says what to do rather than reporting a
      // stack trace: this can appear in front of a patient.
      try {
        slotRecs.push(watchRec(await mountInstance(def, host)));
      } catch (err) {
        console.error(`kiosk: ${def.type} failed to start`, err);
        failedSlots.push(def.type);
        host.remove();
        const oops = document.createElement('div');
        oops.setAttribute('data-panel-failed', def.type);
        oops.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;'
          + 'justify-content:center;text-align:center;padding:4vmin;'
          + 'font:500 clamp(14px,1.9vmin,20px)/1.5 -apple-system,BlinkMacSystemFont,'
          + 'Segoe UI,Roboto,sans-serif;color:var(--text-soft,#5d7064)';
        oops.textContent = `${instanceTitle(def)} could not start. The rest of this screen is fine.`;
        cell.append(oops);
      }
    }

    // *** A SCREEN WITH NOTHING ON IT MUST SAY SO. ***
    //
    // Mike, 2026-09-02: *"Pressing play on the landing page kiosk literally shows nothing."*
    // A saved layout keeps the IDS of the modules that were in its slots. Remove those modules
    // in the composer and the layout still names three slots, so this loop built three cells,
    // found no module for any of them, skipped each one — and produced a perfectly black
    // full-screen page with a control bar at the bottom and no explanation anywhere.
    //
    // Nothing was broken in a way any log would show. Every `continue` above was correct. The
    // defect is that the correct behavior for one slot, repeated for all of them, adds up to a
    // screen that looks like a crash.
    //
    // The composer already guards this — it greys out Open with "a screen needs at least one
    // module to open" — but the kiosk is reachable directly, and the landing page's demo frame
    // reaches it that way. A guard on one door is not a guard.
    //
    // Deliberately NOT a modal and NOT a gate: it is text in the middle of the screen, the
    // control bar stays live, and Screens still gets you out. This can appear in front of a
    // patient, so it says what to do rather than reporting a fault, and it never blocks.
    //
    // Stage R: the modules placed freely are mounted HERE, before this check, so a screen whose panels
    // are all placed in the scene is not announced as empty -- and one whose placed modules all failed
    // names them, the same as failed slots.
    if (canSize()) drawLines(stageEl, { layout: shownLayout, show: showSizes, keep: keepSizes });
    await mountPlaced();
    showSpots();
    // The room's ✎ corner: a room with nothing in it yet has no panel whose corners would draw it.
    try { ensureRoomCorner(); } catch { /* not load-bearing */ }
    // (Row 2.824) A room that was drawn is not a screen with nothing on it.
    if (!slotRecs.length && !placedRecs.length && (!roomScene || failedSlots.length)) {
      const empty = document.createElement('div');
      empty.setAttribute('data-empty', '');
      empty.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;'
        + 'justify-content:center;text-align:center;padding:8vmin;'
        + 'font:500 clamp(18px,2.6vmin,28px)/1.5 -apple-system,BlinkMacSystemFont,'
        + 'Segoe UI,Roboto,sans-serif;color:#cfe0d6';
      // THREE DIFFERENT SITUATIONS, THREE DIFFERENT SENTENCES. They used to be two, and the
      // "removed" one was being shown for the case where nothing had been removed at all —
      // every panel had failed to start. Telling somebody their panels were removed when they
      // were not sends them to fix the wrong thing.
      // *** THEY SAY "Home" BECAUSE THAT IS THE BUTTON ON THE BAR IN FRONT OF THEM. ***
      // All three used to say "Open Screens", and BOTH halves of that went stale in one day:
      // the bar's button is now `Home` (Mike's call) and the tab it leads to is now
      // `Dashboards` (PRIORITY.md #4). So the sentence named a control that exists nowhere.
      // A message that sends somebody to a label they cannot find is worse than no message,
      // and it is the third piece of stale copy this session -- after Lessons pointing at a
      // settings panel that was never built, and the catalog claiming lessons to watch.
      empty.textContent = failedSlots.length
        ? `Nothing on this screen could start (${failedSlots.join(', ')}). Press Dashboards to check it.`
        : layout.slots.length
          ? 'The panels on this screen were removed. Press Dashboards to add some again.'
          : 'Nothing has been added to this screen yet. Press Dashboards to add something.';
      stageEl.append(empty);
    }

    // *** PAINT THE RING, HERE, BECAUSE onFocus ONLY FIRES WHEN FOCUS MOVES. ***
    //
    // Focus starts unset and `focused()` falls back to the first panel — so a grid kiosk came
    // up with a switch already pointed at a panel and no ring anywhere, and the only way to
    // find out where it pointed was to press something and watch what happened. Naming it up
    // front is the entire point of naming it.
    //
    // It lives at the end of `mountLayout` rather than after the input runtime is built,
    // because `mountLayout` runs LATER than that — the first version put it there and painted
    // nothing, since `slotRecs` was still empty. Here it also covers a screen SWAP, which
    // re-runs this function and would otherwise leave the ring on a cell that no longer exists.
    // (Stage R: the first stop of the RING, which is the first slot unless something is placed as an
    // overlay -- an overlay takes the scan first. With nothing placed, exactly `slotRecs[0]` as before.)
    // (2026-10-02: a dashboard whose every panel failed to start can still have a room: its first piece then.)
    // (Scoreboard item 5: the first stop of the LAP -- a panel kept out of it is never where focus starts.)
    const first = ringRecs()[0] || roomStops()[0];
    if (first) {
      try { runtime()?.router?.setFocus?.(first.id); } catch { /* focus is not load-bearing */ }
      paintFocus(first.id);
      renderMods();
    }
    roomOpened();
  }

  // ---- how wide and how tall (row 2.878; panel_lines.js) ----
  // Only where a change can be kept: a dashboard inside a dashboard is pressed as one thing, and a preview is nobody's.
  const canSize = () => corners && !embedded && !!layoutStore && !!layout && !isPagePreset(layout.preset);
  // What nobody has sized is shared by what is in it (panel_give.js): `given`, for this screen now, drawn and never saved.
  let given = null, giving = null, settleLater = false;
  const inPlaces = () => slotRecs.map((r) => ({ mount: r.el, room: () => r.instance?.room?.() }));
  const shownLayout = () => (given && layout ? withSizes(layout, given) : layout);
  function settleSizes() {
    if (!canSize() || !stageEl.classList.contains('k-grid')) return;
    if (shareOf(layout) !== 'fit') { if (given) { given = null; showSizes(); } return; }
    // One filling the dashboard, or one above another on a phone: no edges to move. Asked again when they are back.
    settleLater = !!promoted;
    if (promoted || ('stackOnPhone' in stageEl.dataset && matchMedia('(max-width:600px)').matches)) return;
    given = null;
    given = giveRoom(stageEl, { layout, show: showSizes, panels: inPlaces() });
  }
  function roomOpened() {
    if (!canSize()) return;
    giving = giving || watchRoom({ stage: stageEl, root: stageEl.ownerDocument, bus, verbs: WAKE_VERBS.map(verbTopic), settle: settleSizes, sign: () => roomSign(stageEl, inPlaces()) });
    giving.opened();
  }
  /** Panels that share the room by what is in them ('fit'), or keep the layout's own portions ('equal'). Sizes set by hand are let go. Saved. */
  function keepShare(how) {
    if (!canSize()) return false;
    const to = (l) => withShare(withSizes(l, null), how === 'equal');
    layout = to(layout);
    given = null; showSizes(); settleSizes();
    const base = savedBase();
    if (base) saveLayout(to(base), base);
    return true;
  }
  /** The same choice as a button among a panel's edit options. */
  function shareActions(id) {
    if (!canSize() || !layout.slots.includes(id) || layout.slots.filter(Boolean).length < 2) return [];
    const fit = shareOf(layout) === 'fit';
    return [{ id: 'share-room', label: fit ? 'Give the panels equal portions' : 'Share the room by what’s in the panels',
      note: fit ? 'now each gets the room it needs' : shareOf(layout) === 'hand' ? 'now they are the sizes somebody set' : 'now each keeps its own portion, whatever is in it',
      run: () => { keepShare(fit ? 'equal' : 'fit'); try { editMode?.select(null); } catch { /* not being edited */ } } }];
  }
  function showSizes(sizes = null) {
    const s = sizes ? withSizes(layout, sizes) : shownLayout();
    const [, cols, rows] = /columns:([^;]+);grid-template-rows:([^;]+);/.exec(gridStyle(s.preset, s.sizes)) || [];
    if (!cols) return;
    stageEl.style.gridTemplateColumns = cols;
    stageEl.style.gridTemplateRows = rows;
  }
  /** The panels are this size from now on (null: the layout's own again): drawn in place, and saved where a swap is. */
  function keepSizes(sizes = null) {
    if (!canSize()) return false;
    // Set by hand to just the layout's own portions: that is a choice too, and it stays.
    const to = (l) => { const n = withSizes(l, sizes); return withShare(n, !!sizes && shareOf(n) !== 'hand'); };
    layout = to(layout);
    given = null;
    showSizes();
    if (!sizes) settleSizes();
    const base = savedBase();
    if (base) saveLayout(to(base), base);
    return true;
  }

  // ---- panels that share one place, as tabs (row 2.878; panel_tabs.js) ----
  function syncTabs() {
    if (!layout || !stageEl) return;
    for (const cell of stageEl.querySelectorAll(':scope > .k-cell[data-slot]')) {
      const front = layout.slots[Number(cell.dataset.slot)] || null;
      const tabs = tabsOf(layout, front).map((id) => profile?.modules?.find((m) => m.id === id)).filter(Boolean).map((d) => ({ id: d.id, title: instanceTitle(d) }));
      const was = 'tabbed' in cell.dataset;
      drawTabs(cell, { tabs, front, show: (id) => { showUnplaced(profile.modules.find((m) => m.id === id)).catch((err) => console.error('arrangement: a tab', err)); } });
      if (was !== 'tabbed' in cell.dataset) { try { recFor(front)?.instance?.onResize?.(); } catch { /* not load-bearing */ } }
    }
  }
  /**
   * Put panel `id` behind the one in front, `front`, as a tab. It leaves the slot it was in (left empty, as a panel that floats leaves its own).
   * Saved: this is the arrangement. Which tab is in front is not, as with any panel swapped in from the bar.
   */
  async function putBehind(id, front) {
    await showTurn;
    const def = profile?.modules?.find((m) => m.id === id);
    if (!canSize() || !def || id === front || !layout.slots.includes(front) || placedRecs.some((r) => r.id === id) || getManifest(def.type)?.mount === 'ambient') return false;
    const base = savedBase();
    const rec = slotRecs.find((r) => r.id === id), cell = rec?.el?.closest?.('.k-cell');
    if (rec) {
      if (promoted === id) unmarkPromoted();
      destroyRec(rec);
      slotRecs.splice(slotRecs.indexOf(rec), 1);
      if (cell) { cell.innerHTML = ''; cell.removeAttribute('data-kind'); delete cell.dataset.focused; }
    }
    const at = layout.slots.indexOf(front);
    layout = withTab(layout, front, id);
    partition();
    dropHud();                         // the corner clock or camera, now that it has a place
    if (base) {
      // One brought in from the bar and not saved there is saved now, or its tabs would belong to nothing.
      const slots = Array.isArray(base.slots) ? [...base.slots] : [];
      if (!slots.includes(front) && !tabInFront(base, front)) { while (slots.length <= at) slots.push(null); slots[at] = front; }
      saveLayout(withTab({ ...base, slots }, front, id), base);
    }
    focusPlaced(front);                // and the bar is drawn again
    return true;
  }
  /** Take `id`, which is behind another, out of the tabs. It stays on the dashboard, with its chip on the bar. */
  async function takeFromTabs(id) {
    await showTurn;
    if (!canSize() || !tabInFront(layout, id) || layout.slots.includes(id)) return false;
    const base = savedBase();
    layout = withoutTab(layout, id);
    // Saved in front, and another brought forward since: the one in front now is what is kept there.
    if (base) { const front = tabInFront(base, id) === id ? tabsOf(base, id).find((x) => layout.slots.includes(x)) : null;
      saveLayout(withoutTab(front ? { ...base, slots: base.slots.map((s) => (s === id ? front : s)) } : base, id), base); }
    partition();
    await raiseHud();
    renderMods();
    return true;
  }

  // ---- the stage: one module at a time, mounted lazily --------------------
  let primary = 0;
  let stageRec = null;
  // Counted, as a module takes a while to load on a slow computer (2027-01-01): after two quick presses on Next the first one's module could
  // come last, and the bar then drove one nobody could see, while the other was never put away.
  let stageTurn = 0;
  async function showPrimary(i) {
    if (!stageDefs.length) { renderMods(); return; }
    const turn = ++stageTurn;
    primary = wrap(i, stageDefs.length);
    destroyRec(stageRec); stageRec = null;
    stageEl.innerHTML = '';
    const host = document.createElement('div'); host.className = 'k-mod';
    stageEl.append(host);
    // Guarded for the same reason as the slots: `mountInstance` runs `init()` unguarded, so a
    // module that throws used to reject out of here — leaving a blank stage, no message, and a
    // rejected promise in whatever called this. On a one-module screen that is the entire
    // display gone. Now the panel says so and the controls below still work, so somebody can
    // press Screens and get out.
    try {
      const rec = await mountInstance(stageDefs[primary], host);
      if (turn !== stageTurn) { destroyRec(rec); return; }       // another was asked for meanwhile
      stageRec = watchRec(rec);
    } catch (err) {
      if (turn !== stageTurn) return;
      const def = stageDefs[primary];
      console.error(`kiosk: ${def.type} failed to start`, err);
      stageRec = null;
      host.remove();
      const oops = document.createElement('div');
      oops.setAttribute('data-panel-failed', def.type);
      oops.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;'
        + 'justify-content:center;text-align:center;padding:8vmin;'
        + 'font:500 clamp(18px,2.6vmin,28px)/1.5 -apple-system,BlinkMacSystemFont,'
        + 'Segoe UI,Roboto,sans-serif;color:#cfe0d6';
      oops.textContent = `${instanceTitle(def)} could not start. Open Screens to check this screen.`;
      stageEl.append(oops);
    }
    // Keep the focus ring in step when the stage was changed by a number key or a dot,
    // or the next switch press would resume from wherever focus was last left.
    runtime()?.router.setFocus(stageDefs[primary].id);
    // Where she is, remembered on the device. Written whatever the restart mode is, so
    // turning "pick up where she left off" on later does not start by forgetting.
    writePosition(user, profileId(), primary, storage);
    renderMods();
    try { stageUp(); } catch { /* the module is up all the same */ }
  }
  // *** WHAT THE BAR IS ABOUT: THE FOCUSED INSTANCE. ***
  //
  // One function, because the bar, the ring on the panel and the settings menu must never
  // disagree about which panel they mean. Mike's call, 2026-09-05: input focus and the bar's
  // subject are ONE concept — *a bar pointing at one panel while the switch drives another is
  // worse than no bar.* So this reads `router.focused()` rather than keeping a second idea of
  // it alongside.
  //
  // On a laid-out screen every panel is mounted, so focus picks between the slots. On a stage
  // screen only one panel is mounted at a time, so the focused one IS the mounted one.
  function focusedRec() {
    if (!layout) return stageRec;
    // Stage R: every panel -- slots and placed -- in ring order. With nothing placed, `slotRecs`.
    const all = panelRecs();
    if (!all.length) return null;
    const id = runtime()?.router?.focused?.()?.id;
    return all.find((r) => r.id === id) || ringRecs()[0] || all[0];
  }

  /**
   * *** THE MODULES ON THE SCREEN THAT NO SLOT IS SHOWING. ***
   *
   * G9, from Mike testing the live site: *"I added more than three modules to a screen. Only
   * three appear on the bar and the rest are unreachable."* Measured in `transport_test`: a
   * `main` preset has three slots, five modules on the profile, and two of them — Quests and
   * Pond — appear in NO slot, on NO stage and on NO button. `partition()` fills `stageDefs`
   * only when there is no layout at all, so an unplaced module on an arranged screen is not
   * hidden, it is absent. (That is also the whole of *"Quests did not appear on the bar"*:
   * Quests was one of the unplaced ones. With no layout it gets a button like everything else.)
   *
   * Leaving a module unplaced is a legitimate thing to do — the composer treats placed and
   * unplaced as first-class, and "I am not using that one right now" is a real answer. What is
   * not legitimate is that there was then no way back to it from the screen itself.
   */
  function unplacedDefs() {
    if (!layout) return [];
    const placed = new Set([...layout.slots.filter(Boolean), ...(layout.placed || []).map((p) => p.id)]);
    return profile.modules.filter((m) => !placed.has(m.id)
      // The HUD pair are not panels. An unplaced camera is the mirror overlay and an unplaced
      // clock is the corner clock — both already on screen, neither belonging in a slot.
      // Behind a tab, either one is a panel, and its chip is how a switch reaches it.
      && ((m.type !== 'camera' && m.type !== 'clock') || !!tabInFront(layout, m.id)));
  }

  /**
   * Put an unplaced module into the slot that has focus, and let the one that was there become
   * unplaced in its turn. Nothing is saved: this is what the screen is showing NOW, and a
   * reload comes back to the arrangement somebody actually made.
   *
   * Swapping rather than adding a slot, because the arrangement is the person's — growing a
   * `quad` into a five-panel grid on a button press would rewrite a decision they made in the
   * composer. Swapping says "show me that one instead", which is what pressing its name means.
   */
  // One at a time, in the order asked: two quick presses would each take the panel out and put their own in.
  let showTurn = Promise.resolve();
  function showUnplaced(def) {
    const run = showTurn.then(() => showUnplacedNow(def));
    showTurn = run.catch(() => {});
    return run;
  }
  async function showUnplacedNow(def) {
    if (!layout || !def) return;
    if (layout.slots.includes(def.id)) { focusPlaced(def.id); return; }      // the press before this one brought it
    // Stage R: a module PLACED freely is already on the screen. Pressing its name focuses it, as a
    // placed slot's chip does -- it must never be swapped into a slot, which would mount it twice.
    if (def && placedRecs.some((r) => r.id === def.id)) { focusPlaced(def.id); return; }
    const focused = focusedRec();
    let i = focused ? layout.slots.indexOf(focused.id) : -1;
    // One behind a tab comes forward in its own place, whichever panel has the focus.
    const front = tabInFront(layout, def.id);
    if (front) i = layout.slots.indexOf(front);
    if (i < 0) i = layout.slots.findIndex(Boolean);
    if (i < 0) i = 0;
    const cell = stageEl.querySelector(`[data-slot="${i}"]`);
    if (!cell) return;

    const outgoingId = layout.slots[i];
    const outgoing = slotRecs.find((r) => r.id === outgoingId);
    if (outgoing) {
      if (front && promoted === outgoingId) unmarkPromoted();
      destroyRec(outgoing);
      slotRecs.splice(slotRecs.indexOf(outgoing), 1);
    }
    // *** THE CORNER CLOCK, BROUGHT INTO A PANEL (2026-11-29, the bar's Clock chip). *** One instance, one mount: it
    // leaves its corner while it is in the panel (two mounts of one clock would count two timers). A clock swapped
    // OUT of a panel this way goes back to being the corner clock, which is what an unplaced clock is.
    if (def.type === 'clock' && clockRec && clockRec.id === def.id) {
      destroyRec(clockRec); clockRec = null; clockDef = null;
      clockEl.innerHTML = ''; clockEl.hidden = true;
    }
    const outgoingDef = outgoing ? profile.modules.find((m) => m.id === outgoing.id) : null;
    cell.innerHTML = '';
    cell.setAttribute('data-kind', def.type);
    const host = document.createElement('div');
    host.className = 'k-mod';
    cell.append(host);
    layout.slots[i] = def.id;
    if (outgoingDef && outgoingDef.type === 'clock' && !clockRec && !tabInFront(layout, outgoingDef.id)) {
      clockDef = outgoingDef;
      clockRec = await mountOverlay(outgoingDef, clockEl);
    }
    try {
      slotRecs.push(watchRec(await mountInstance(def, host)));
      try { runtime()?.router?.setFocus?.(def.id); } catch { /* focus is not load-bearing */ }
      paintFocus(def.id);
    } catch (err) {
      // Same rule as the mount loop: a panel that will not start is one broken rectangle, not
      // a broken screen — and here somebody pressed a button, so it has to say what happened.
      console.error(`kiosk: ${def.type} failed to start`, err);
      const oops = document.createElement('div');
      oops.setAttribute('data-panel-failed', def.type);
      oops.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;'
        + 'justify-content:center;text-align:center;padding:4vmin;'
        + 'font:500 clamp(14px,1.9vmin,20px)/1.5 -apple-system,BlinkMacSystemFont,'
        + 'Segoe UI,Roboto,sans-serif;color:var(--text-soft,#5d7064)';
      oops.textContent = `${instanceTitle(def)} could not start. The rest of this screen is fine.`;
      cell.append(oops);
    }
    renderMods();
    if (!front) roomOpened();      // another module in the place. Not for a tab: its edges would jump at each press
  }

  // What pressing a PLACED panel's chip does: move focus there and repaint the ring and the bar.
  // A function so `showModule` (below) does exactly the same thing rather than a look-alike.
  function focusPlaced(id) {
    try { runtime()?.router?.setFocus?.(id); } catch { /* focus is not load-bearing */ }
    // A panel kept out of the lap cannot take the router's focus; the ring is painted where focus really is,
    // so the ring and the switch never point at two different panels (the 09-05 rule).
    paintFocus(scanOff(id) ? (ringFocusId() || id) : id);
    renderMods();
  }

  // The ring on the panel. Split out of `onFocus` so the bar can call it too — pressing a
  // button on the bar and cycling focus with a switch have to leave the screen in the same
  // state, or the two controls are describing different screens.
  function paintFocus(id) {
    if (!layout) return;
    for (const cell of stageEl.querySelectorAll('.k-cell')) delete cell.dataset.focused;
    // Stage R: the placed boxes carry the ring too. Their outline is drawn inline (kiosk.css's ring
    // rule is for `.k-cell`), in the same colour: the theme's --focus, 3:1 on every surface (theme.js),
    // not the raw --accent it used to be (2026-10-04). A placed box can sit in the room, whose wood is
    // mixed FROM --accent, so it also gets a 2px band of --surface in the gap between box and ring.
    for (const m of placedMeta.values()) { delete m.wrap.dataset.focused; m.wrap.style.outline = ''; m.wrap.style.boxShadow = ''; }
    const rec = slotRecs.find((r) => r.id === id);
    const cell = rec?.el?.closest?.('.k-cell');
    if (cell) cell.dataset.focused = '1';
    // Stacked on a phone, the panel a switch just moved to can be out of view. Only the stage moves, never the page around it.
    if (cell && 'stackOnPhone' in stageEl.dataset && stageEl.scrollHeight > stageEl.clientHeight + 1) {
      const c = cell.getBoundingClientRect(), s = stageEl.getBoundingClientRect();
      if (c.top < s.top) stageEl.scrollTop += c.top - s.top;
      else if (c.bottom > s.bottom) stageEl.scrollTop += Math.min(c.bottom - s.bottom, c.top - s.top);
    }
    const pm = placedMeta.get(id);
    if (pm && placedRecs.some((r) => r.id === id)) pm.wrap.dataset.focused = '1';
    syncRingAlone();   // fullscreen border: the ring itself (placed boxes inline, cells by kiosk.css)
    // A piece of the dashboard's room (THE ROOM'S PIECES, below): the room draws it, in its own scan look;
    // focus anywhere else takes that off.
    if (roomScene && typeof roomScene.focusTarget === 'function') {
      const stop = isPieceId(id) ? roomStops().find((s) => s.id === id) : null;
      try { roomScene.focusTarget(stop ? stop.el : null); } catch (err) { console.error('arrangement: the room\'s focus', err); }
    }
  }

  // ---- fullscreen border (Mike, 2026-10-08) -------------------------------------------------------------
  // "There is a thin yellow border around the fullscreen modules... That's not necessary bc they are the only
  // module. I don't think there should be any border on a full screen module." The ring (kiosk.css, and inline on
  // a placed box above) answers ONE question: which panel will the next press act on. THE RULE: no ring while the
  // focused panel is the only panel a press could move to that can be seen -- a one-panel dashboard, a panel made
  // bigger to fill its dashboard or the screen (the others are hidden then), a dashboard whose other modules are
  // all kept out of the switch scan. A control INSIDE the panel keeps its own focus ring; only "which panel" goes.
  //   NOT "no ring whenever a panel fills the screen" (Mike's words, read literally): a panel made bigger still has
  //   the overlays someone put over it (a small clock, the scoreboard), and while one of those is in the switch scan
  //   a press can go to it -- so "which one" is a real question again, and the ring stays to answer it. The case
  //   for the literal reading: one rule, nothing to count. Against it: a switch user stepping between the photos and
  //   a floating scoreboard would see a ring on the scoreboard and then NOTHING when the scan comes back, which reads
  //   as the scan having stopped.
  // Marked on the focused cell / placed box as `data-ring-alone`, never by taking `data-focused` away: the bar, the
  // cat and the info line all read `data-focused` to know what is selected, and it IS still selected.
  function ringStopsShown() {
    const ontop = (r) => placedMeta.get(r.id)?.entry?.place === 'overlay';
    let n = 0;
    for (const r of slotRecs) if (r && (!promoted || promoted === r.id)) n++;
    for (const r of placedRecs) {
      if (!r || scanOff(r.id)) continue;
      if (promoted && promoted !== r.id && !ontop(r)) continue;          // hidden under a panel filling the dashboard
      if (promoteTop && promoteTop !== r.id && promoted !== r.id && ontop(r)) continue;   // overlays step aside at the screen level
      n++;
    }
    return n + roomStops().length;
  }
  function syncRingAlone() {
    if (!layout || !stageEl) return false;
    let alone = false;
    try { alone = ringStopsShown() <= 1; } catch { alone = false; }   // (counting is never worth a missing ring)
    for (const cell of stageEl.querySelectorAll(':scope > .k-cell')) {
      if (alone && cell.dataset.focused) cell.dataset.ringAlone = '1'; else delete cell.dataset.ringAlone;
    }
    for (const m of placedMeta.values()) {
      const on = !!m.wrap.dataset.focused && !alone;
      if (alone && m.wrap.dataset.focused) m.wrap.dataset.ringAlone = '1'; else delete m.wrap.dataset.ringAlone;
      // The placed box's ring is inline (kiosk.css's rule is for `.k-cell`): the theme's --focus, 3:1 on every surface
      // (theme.js); a 2px band of --surface between box and ring, because a box can sit on the room's wood.
      m.wrap.style.outline = on ? '3px solid var(--focus, var(--accent,#839958))' : '';
      m.wrap.style.outlineOffset = on ? '2px' : '';
      m.wrap.style.boxShadow = on ? '0 0 0 2px var(--surface, Canvas)' : '';
    }
    return alone;
  }

  // =================================================================================================
  // *** STAGE R: MODULES PLACED FREELY -- in the scene, flat on the screen, or an overlay. ***
  //
  // Mike, 2026-09-30: "free placement is back". Design's model (room-is-the-screen §1): a dashboard has
  // a scene (a room, a ground, or plain) and every module has a place. The grid above is the SNAPPED
  // kind; this is the PLACED kind, beside it, from `layout.placed` (layout.js says what an entry is).
  //
  // THREE LAYERS, each created only when something is placed there, each on the one depth scale
  // (layers.css -- no module invents a z-index):
  //   scene    ambient + 50: behind the grid, above the ambient drift. The room is drawn here.
  //   screen   panels + 50: flat, above the grid's panels.
  //   overlay  floating: above everything on the screen, BELOW the bar (500) and the menus (600) --
  //            the way out must stay on top of anything a person places.
  // Each layer passes presses through (`pointer-events:none`); the placed boxes take them back.
  //
  // IN A ROOM, a module placed with a `slot` mounts in that slot of the room (room_scene.js `slots()`:
  // a `kind:'module'` wall mount, or a display object's slot -- the cabinet, the bookshelf). One placed
  // freely sits on the room's own 960x540 stage, so it scales with the room, at the box `itemBox()`
  // gives a `kind:'module'` item there: a side wall's perspective matrix included.
  //
  // NO ROOM (no scene, or a plain one): a scene-placed module sits on the scene layer at x/y.
  // =================================================================================================
  const placedRecs = [];                    // the live array, like `slotRecs`
  const placedMeta = new Map();             // id -> { entry, wrap, where }
  const placedLayers = {};                  // place -> the layer element
  let roomScene = null;                     // the room renderer's handle, while the scene is a room
  let roomHost = null;                      // the element the room is drawn in (edit mode's box for it)
  let roomFree = null;                      // the layer on the room's stage for freely placed modules
  let placedMounted = false;                // mountPlaced ran for this arrangement (applyPlaced's guard)
  const LAYER_Z = {
    scene: 'calc(var(--z-ambient, 100) + 50)',
    screen: 'calc(var(--z-panels, 200) + 50)',
    overlay: 'var(--z-floating, 400)',
  };
  const placedOf = () => (layout && layout.placed) || [];
  // The scene kinds that are drawn as a room the modules can sit in: Design's 2D room, and room3d.js.
  const isRoomScene = (scene) => !!scene && (scene.kind === 'room' || scene.kind === 'room3d');

  // Every panel on a laid-out screen, in RING ORDER: overlays first (Design: an overlay "takes the scan
  // first"), then the slots, then flat-on-screen, then the scene. With nothing placed: `slotRecs`.
  // (Scoreboard item 5: a placed panel kept OUT of the switch lap -- `scanOff` -- is still a panel: the bar, the
  // menu's "Settings for" and edit mode reach it. It is listed LAST, after every panel the lap reaches.)
  function panelRecs() {
    if (!placedRecs.length) return [...slotRecs.filter((r) => !scanOff(r.id)), ...slotRecs.filter((r) => scanOff(r.id))];
    const by = (place) => placedOf().filter((e) => e.place === place)
      .map((e) => placedRecs.find((r) => r.id === e.id)).filter(Boolean);
    const all = [...by('overlay'), ...slotRecs, ...by('screen'), ...by('scene')];
    return [...all.filter((r) => !scanOff(r.id)), ...all.filter((r) => scanOff(r.id))];
  }
  // The panels that are stops in the switch lap, in ring order.
  const ringRecs = () => panelRecs().filter((r) => !scanOff(r.id));

  // =================================================================================================
  // *** IN THE SWITCH LAP, OR NOT (Mike's list 09-30, Scoreboard item 5: a floating scoreboard must not
  // "steal the switch scan unless chosen"). *** A placed entry's `scan` (layout.js) is somebody's CHOICE:
  // true = a stop in the lap, false = not. With no choice, the default for its place: every place is in the
  // lap, and an overlay takes it FIRST (Design's rule, unchanged) -- unless the overlay's module declares
  // `overlayScan: 'skip'` on its manifest. Argued:
  //   FOR the module saying it: whether an overlay is something to PRESS (a door, a control) or something to
  //   GLANCE AT (a score, a count) is a fact about the module, and the scoreboard is the second kind -- on a
  //   one-switch lap, a stop nobody needs to press costs a press on every lap, and taking the FIRST stop means
  //   the first press of the day lands on it.
  //   AGAINST: two places decide (the manifest's default, the entry's choice). The entry always wins, and only
  //   overlays read the manifest, so the default can be overridden in one line of the saved layout.
  // A panel out of the lap is NOT out of reach: a pointer presses it directly, and its own buttons offer the
  // choice back (the scoreboard's "Switch scan"). Nothing waits on it either way, so no screen can strand anyone.
  // =================================================================================================
  // A PANEL IN A GRID SLOT (Mike, 2026-11-30: "yes to the scan option"): in the lap unless somebody left it out
  // (layout.js `outOfScan`). Asked because a clock in a panel answers keys now, so it is a stop: FOR the default in,
  // Mike: "a switch user could set an alarm or timer"; the row is there for a screen where that stop is a wasted press.
  // The LAST stop is refused (`setSlotScan`): a lap with no stops would leave a switch nothing to press, and the way
  // back in (the ⚙ menu's row) is reached from a stop.
  function scanOff(id) {
    if (slotRecs.some((r) => r.id === id)) return Array.isArray(layout?.outOfScan) && layout.outOfScan.includes(id);
    const e = placedMeta.get(id)?.entry;
    if (!e || !placedRecs.some((r) => r.id === id)) return false;
    if (typeof e.scan === 'boolean') return !e.scan;
    if (e.place !== 'overlay') return false;
    const def = profile?.modules?.find((m) => m.id === id);
    try { return getManifest(def?.type)?.overlayScan === 'skip'; } catch { return false; }
  }

  function layerFor(place) {
    if (placedLayers[place]) return placedLayers[place];
    const el = document.createElement('div');
    el.className = `k-placed k-placed-${place}`;
    el.dataset.place = place;
    el.style.cssText = `position:absolute;inset:0;pointer-events:none;z-index:${LAYER_Z[place]}`;
    kioskEl.append(el);
    placedLayers[place] = el;
    return el;
  }

  // The dashboard's scene, when it is a room. Loaded on demand: a screen with no room never imports
  // the renderer (its art, its live window) at all.
  async function mountRoom() {
    const scene = layout && layout.scene;
    if (!isRoomScene(scene) || roomScene) return;
    // 2026-10-02: a ROOM3D scene (room3d.js: the same idea built from CSS 3D transforms) mounts here too,
    // lazily, with the same handle shape -- `slots()` for modules in its slots, `stage`, `objects()`,
    // `destroy()` -- plus `faceBox()` for a module placed freely on one of its walls (`styleWrap`).
    if (scene.kind === 'room3d') {
      try {
        const { mountRoom3d } = await import('./room3d.js');
        // This device's "3D detail" (room_lod.js DETAIL_FIELD, a screen setting): loaded with the renderer.
        const { lodOptionsFor } = await import('./room_lod.js');
        if (roomScene) return;                // a second call that raced this one already mounted it
        roomItemBox = null;
        const host = document.createElement('div');
        host.className = 'k-room k-room3d';
        host.style.cssText = 'position:absolute;inset:0;pointer-events:auto';
        layerFor('scene').append(host);
        roomHost = host;
        // `bus`: a piece of its furniture that is a door publishes `dashboard/go` on it, as a 2D room's does.
        let detail = 'auto';
        try { detail = (settings?.get?.() || {}).room3dDetail || 'auto'; } catch { detail = 'auto'; }
        roomScene = mountRoom3d(host, scene, { bus, ...lodOptionsFor(detail), ...(scene.options || {}) });
      } catch (err) {
        console.error('arrangement: the 3D room could not be drawn', err);
        roomScene = null;
      }
      attachRoomDrive();
      return;
    }
    try {
      const [rs, { presetRecipe }, { ROOM_SHELLS }, { createRoomThings }] = await Promise.all([
        import('./room_scene.js'), import('./room_presets.js'), import('./room_parts.js'), import('./room_things.js')]);
      roomThings = roomThings || createRoomThings({ owner: 'room',
        mount: ({ key, type, thing }, box) => mountInstance({ id: key, type, thing }, box), unmount: destroyRec });
      const { mountRoomScene } = rs;
      // What a module placed freely on a wall needs to be drawn the way the room draws its own mounts.
      roomItemBox = rs.itemBox; roomShells = ROOM_SHELLS; roomW = rs.W; roomH = rs.H;
      const host = document.createElement('div');
      host.className = 'k-room';
      host.style.cssText = 'position:absolute;inset:0;pointer-events:auto';
      layerFor('scene').append(host);
      roomHost = host;
      // Row 2.37: the same objects (library shelf, weather window, close-ups) as the room module turns on.
      const recipe = scene.recipe || presetRecipe(scene.preset);
      placeMotionNow = recipe.backdrop?.kind === 'scene' ? placeMotion() : null;
      signsWere = '';
      roomScene = mountRoomScene(host, recipe,
        { bus, ...(placeMotionNow ? { motion: placeMotionNow } : {}), ...rs.OBJECT_DEFAULTS, onBuilt: (api) => roomThings.sync(api), onLift: (e) => { if (roomThings.scene() === roomScene) roomThings.lift(e); }, signs: hasSigns(recipe) ? signsShow(scene.signs) : null, ...(scene.options || {}), ...(flashLimit !== undefined ? { flashLimit } : {}) });
      // What is behind the panels here, light or dark, when the place says so: kiosk.css keeps their words readable by it.
      const behind = roomScene.recipe?.().behind;
      if (behind) kioskEl.dataset.placeBehind = behind;
      syncPlacePaint();
    } catch (err) {
      // A room that will not draw leaves the screen's own backdrop; the modules still mount (flat).
      console.error('arrangement: the room could not be drawn', err);
      roomScene = null;
    }
    attachRoomDrive();
  }

  // =================================================================================================
  // *** THE ROOM'S OWN OBJECTS, DRIVABLE (row 2.62 step 4; room_drive.js argues the shape). *** While a room is
  // mounted, each of its objects (not the modules placed in it: they have their own panel numbers) is registered with
  // the host's automation engine (`driveRoom`, its `wrapState`) under `roomTargetId(room, item)`, through a handle that
  // holds nothing. What the engine drives comes back on that handle and is handed to the renderer's `driveItem` - one
  // object drawn again, the recipe and the layout never written. `room` is this dashboard's screen id, so two
  // dashboards' rooms with a "sofa0" each are two targets. A room drawn again (`redrawRoom`) or taken down unregisters
  // them first (the engine keeps the RULES, as it does for a panel that goes, and starts them again when they return).
  // =================================================================================================
  // THE MODULES HELD BY THE ROOM'S PIECES (room_things.js, row 2.808), mounted by this host as any panel is, but not panels: no
  // chip, no focus, no place in the layout. They outlive a room drawn again (moving the sofa does not stop the music box).
  let roomThings = null;        // made with the first 2D room (mountRoom), so a screen with no room loads none of it
  let roomDrives = [];
  const roomKey = () => { try { return String(profileId() || 'here'); } catch { return 'here'; } };
  function attachRoomDrive() {
    detachRoomDrive();
    const scene = roomScene;
    if (!scene || typeof driveRoom !== 'function' || typeof scene.driveItem !== 'function') return;
    const three = scene.kind === 'room3d';
    const fields = three ? ROOM3D_DRIVE_FIELDS : ROOM_DRIVE_FIELDS;
    const room = roomKey();
    let objs = [];
    try { objs = scene.objects?.() || []; } catch { objs = []; }
    for (const o of objs) {
      if (!o || !o.id) continue;
      const id = roomTargetId(room, o.id);
      let h = null;
      try { h = driveRoom(id, emptyHandle(), fields); } catch (err) { console.error('arrangement: room drive', err); h = null; }
      if (!h || typeof h.subscribe !== 'function') continue;
      const draw = (row) => { try { if (roomScene === scene) scene.driveItem(o.id, row || {}); } catch (err) { console.error('arrangement: room drive', err); } };
      const off = h.subscribe(draw);
      draw(h.get?.());                       // a rule already running when the room mounts lands now
      roomDrives.push({ id, room, item: o.id, name: o.name || o.id, fields, handle: h, off });
    }
  }
  function detachRoomDrive() {
    const list = roomDrives;
    roomDrives = [];
    for (const d of list) {
      try { d.off?.(); } catch { /* gone */ }
      try { d.handle.destroy?.(); } catch { /* gone */ }
    }
  }
  /** The room's objects as the Automation window lists them: `{ id, title, fields, target: { room, item } }`. */
  const roomDriveTargets = () => roomDrives.map((d) => ({ id: d.id, title: `In the room: ${d.name}`, fields: d.fields,
    target: { room: d.room, item: d.item } }));

  // =================================================================================================
  // *** SPOTS (2026-12-27; Mike: "you can have the screen in the back be where you put your module"). *** A spot is a place the
  // picture itself has for a panel: the concert stage's big screen (room_presets.js `spotsOf`: a module slot with a `spot` name).
  // What is in one is an ordinary placed panel (`place: 'scene'`, `slot: '<spot id>'`, as the study's photos always were), so it is
  // drawn behind the panels in front, has its settings, and is a stop in the switch lap with nothing added here.
  // WHAT IS NEW IS CHOOSING: `putInSpot(spot, id)` puts one of this dashboard's panels there. A panel that was somewhere else
  // changes places with the one that was there, as switching any two panels does; one that was not showing takes the place, and
  // the other waits in the list. Chosen in edit mode (press the spot, `roomTargets`) or from the menu, a row a switch or a
  // keyboard reaches (kiosk.js `spotItems`), since edit mode itself takes presses.
  // =================================================================================================
  function spots() {
    if (!roomScene || is3dScene(layout?.scene)) return [];
    let map = null;
    try { map = roomScene.slots(); } catch { return []; }
    return [...map.values()].filter((s) => s.kind === 'module' && s.item?.spot).map((s) => ({
      id: s.id, label: s.item.spot, el: s.el.parentElement || s.el,
      holds: placedOf().find((e) => e.place === 'scene' && e.slot === s.id)?.id || null,
    }));
  }
  /** On an upright screen, where a place is wider than the screen, it starts on the spot that holds a panel (room_scene.js). */
  const showSpots = () => { try { roomScene?.showSpot?.(spots().find((s) => s.holds)?.id || null); } catch { /* where it was */ } };
  /** What can go in a spot: this dashboard's panels, by name (a second one of a name is numbered). Nothing that only covers or
   *  only sounds: those are not looked at in a place. */
  function spotChoices() {
    const seen = new Map();
    const list = (profile?.modules || []).filter((m) => spareOk(m) && !FULL_OVERLAY_TYPES.includes(m.type)).map((m) => {
      const name = instanceTitle(m), n = (seen.get(name) || 0) + 1;
      seen.set(name, n);
      return { value: m.id, label: n > 1 ? `${name} ${n}` : name };
    });
    return [{ value: '', label: 'Nothing' }, ...list];
  }
  const spotField = (s, key = 'spot') => ({ key, label: `On ${s.label.charAt(0).toLowerCase()}${s.label.slice(1)}`, kind: 'choice', acts: true,
    level: 'essential', default: '', options: spotChoices(), note: 'a panel that is somewhere else changes places with this one' });
  /** Put panel `id` ('' for nothing) in spot `spotId`. One at a time with every other placement (`placeTurn`). */
  function putInSpot(spotId, id) {
    const run = placeTurn.then(() => putInSpotNow(spotId, id || null))
      .catch((err) => { console.error('arrangement: a spot', err); return { ok: false, reason: 'not applied' }; });
    placeTurn = run;
    return run;
  }
  async function putInSpotNow(spotId, id) {
    const spot = spots().find((s) => s.id === spotId);
    const base = savedBase();
    if (!spot || !base) return { ok: false, reason: 'no such spot here' };
    if (id && !spotChoices().some((c) => c.value === id)) return { ok: false, reason: 'not on this dashboard' };
    const occ = spot.holds;
    if (id === occ) return { ok: true, place: 'scene' };
    const from = id ? placedMeta.get(id)?.entry || null : null;
    const cell = id ? layout.slots.indexOf(id) : -1;
    // Emptied, with nothing else on the dashboard, there would be no arrangement left to draw the place behind (layout.js `roomAlone`).
    if (!id && !slotRecs.length && placedOf().length <= 1) {
      say('This is the only panel showing. Put another one here instead.');
      return { ok: false, reason: 'the only panel showing' };
    }
    if (promoted && (promoted === id || promoted === occ)) unmarkPromoted();
    const list = Array.isArray(base.placed) ? base.placed.filter(Boolean) : [];
    const was = (x) => list.find((e) => e.id === x) || placedMeta.get(x)?.entry || { id: x };
    // Its own choices go with a panel (its door, whether the switch stops on it); where it stood stays behind for the other one.
    const WHERE = ['place', 'x', 'y', 'w', 'h', 'scale', 'rot', 'layer', 'surface', 'slot', 'shown'];
    const own = (e) => Object.fromEntries(Object.entries(e).filter(([k]) => !WHERE.includes(k)));
    const where = (e) => Object.fromEntries(Object.entries(e).filter(([k]) => WHERE.includes(k)));
    const quiet = cell >= 0 && scanOff(id);
    const inSpot = id ? { ...own(was(id)), ...(quiet ? { scan: false } : {}), place: 'scene', slot: spotId } : null;
    const other = occ && from ? { ...own(was(occ)), ...where(was(id)) } : null;
    // Out of the grid, and the one that was in the spot into its cell: the same instances, so what is playing carries on.
    if (cell >= 0) {
      const r = floatFromSlot(id, {}, undefined, { place: 'screen', save: false });
      if (!r.ok) return r;
      if (occ) await backToGrid(occ, { cell, save: false });
    }
    const placed = list.map((e) => (e.id === occ ? inSpot : e.id === id ? other : e)).filter(Boolean);
    if (inSpot && !placed.includes(inSpot)) placed.push(inSpot);
    if (other && !placed.includes(other)) placed.push(other);
    const slots = Array.isArray(base.slots) ? base.slots.map((s) => (id && s === id ? (cell >= 0 && occ) || null : s)) : [];
    if (cell >= 0 && occ && !slots.includes(occ)) slots[cell] = occ;
    const next = { ...base, slots, placed };
    if (!placed.length) delete next.placed;
    const r = await applyPlaced(next);
    if (!r?.applied) return { ok: false, reason: r?.reason || 'not applied' };
    saveLayout(next, base);
    showSpots();
    for (const x of [id, occ]) if (x && recFor(x)) afterMove(x);
    renderMods();
    const a = editMode?.active?.();
    if (a && a.id === ROOM_PANEL_ID && a.target === spotId) editMode.select(spotId);      // its card says what is there now
    return { ok: true, place: 'scene' };
  }
  // THE PLACE'S SCROLLING SIGNS (2026-12-27, row 2.864): the time, the weather, or typed words, saved on the scene beside its recipe
  // (layout.js normalizeSigns). Changed in place: the room is not drawn again. The weather is the dashboard's own Weather panel's.
  // (2026-12-30, row 2.858) Mostly they show the person's one saved message, which a sign beside the screen can show too (`sign`, above),
  // and how its colors go. Both are the person's, not the place's, so neither is saved here. The words typed for this place alone are.
  const ownRows = sign ? signRows(sign) : null;
  const WHEN_OWN = { which: (v) => !v.shows, said: (v) => !v.shows, colors: (v) => v.shows !== 'clock' };
  const ownFields = (keys) => (ownRows ? ownRows.fields().filter((f) => keys.includes(f.key)).map((f) => ({ ...f, appliesWhen: WHEN_OWN[f.key] })) : []);
  const signFields = () => [
    { key: 'shows', label: 'On the scrolling signs', kind: 'choice', level: 'essential', default: '', note: 'the weather comes from a Weather panel on this dashboard',
      options: [{ value: '', label: sign ? 'Your sign’s words' : DEFAULT_WORDS }, { value: 'clock', label: 'The time' }, { value: 'weather', label: 'The weather' }, { value: 'words', label: sign ? 'Other words, only here' : 'Your own words' }] },
    ...ownFields(['which', 'said']),
    { key: 'words', label: 'The signs’ words', kind: 'text', level: 'essential', default: '', maxLength: SIGN_WORDS_MAX, placeholder: DEFAULT_WORDS, appliesWhen: (v) => v.shows === 'words',
      note: 'when the stage is still, only five letters or fewer fit' },
    ...ownFields(['colors']),
  ];
  const signNow = () => { try { return readSign(sign?.get?.()); } catch { return readSign(null); } };
  /** What the place's signs are to show: what is saved with the place, or the person's own message, in the person's colors. */
  function signsShow(saved) {
    const s = normalizeSigns(saved) || {}, own = signNow(), colors = own.colors ? { colors: own.colors } : {};
    if (s.shows) return { ...s, ...colors };
    return own.words ? { shows: 'words', words: own.words, ...colors } : own.colors ? colors : null;
  }
  let signsWere = '';
  /** The person's message changed, here or somewhere else. */
  function syncSigns() {
    if (!signs()) return;
    const next = signsShow(layout.scene.signs), say = JSON.stringify([next, signNow()]);
    if (say === signsWere) return;
    signsWere = say;
    roomScene.setOptions({ signs: next });
    showSignsCard();
  }
  function showSignsCard() {
    const a = editMode?.active?.();
    if (a && a.id === ROOM_PANEL_ID && a.target === 'signs') editMode.select('signs');      // its card says what they show now
  }
  /** What the signs here show, and its rows; null where the place has none. */
  function signs() {
    if (!roomScene || is3dScene(layout?.scene) || !hasSigns(sceneRecipe(layout?.scene))) return null;
    return { fields: signFields(), values: { shows: '', words: '', ...(ownRows ? ownRows.values() : {}), ...(normalizeSigns(layout.scene.signs) || {}) } };
  }
  function setSigns(all) {
    const { which, said, colors, ...patch } = all || {};
    const run = placeTurn.then(async () => {
      if (ownRows && (which !== undefined || said !== undefined || colors !== undefined)) {
        if (!signs()) return { ok: false, reason: 'no signs here' };
        if (!(await ownRows.set({ which, said, colors }))) { notify?.('The sign could not be changed just now'); return { ok: false, reason: 'not saved' }; }
        syncSigns();
        if (which !== undefined) showSignsCard();
        if (!Object.keys(patch).length) return { ok: true };
      }
      const base = savedBase();
      if (!signs() || !isRoomScene(base?.scene)) return { ok: false, reason: 'no signs here' };
      const next = normalizeSigns({ ...(base.scene.signs || {}), ...patch });
      const withSigns = (scene) => { const { signs: _was, ...rest } = scene; return next ? { ...rest, signs: next } : rest; };      // eslint-disable-line no-unused-vars
      layout = { ...layout, scene: withSigns(layout.scene) };
      roomScene.setOptions({ signs: signsShow(next) });
      saveLayout({ ...base, scene: withSigns(base.scene) }, base);
      showSignsCard();
      return { ok: true };
    }).catch((err) => { console.error('arrangement: the signs', err); return { ok: false, reason: 'not applied' }; });
    placeTurn = run;
    return run;
  }
  // WHAT IS PAINTED BEHIND THE DASHBOARD (row 2.878; place_paint.js), kept and changed as the signs are: `scene.paint`, and nothing is drawn again but the paint.
  const wall = createPlacePaint({ env: () => ({ still: placeMotion() === 'still', flashLimit: typeof flashLimit === 'function' ? flashLimit() : flashLimit, contrast: (() => { try { return !!placePaint?.contrast?.(); } catch { return false; } })() }) });      // (early in boot the host can't say yet; its first paint of the theme asks again)
  function syncPlacePaint() {
    if (!roomScene || !isPainted(layout?.scene)) { wall.off(); return; }
    wall.put(roomHost?.querySelector('.rs-fill'), kioskEl, layout.scene.paint);
  }
  /** Its rows and what they are now, or null where nothing is painted. */
  function paint() {
    if (!roomScene || !isPainted(layout?.scene)) return null;
    const row = layout.scene.paint || {}, fields = placePaint?.fields?.(row) || behindFields(row, { place: true });
    return { fields, values: { ...row } };
  }
  function setPaint(patch) {
    const run = placeTurn.then(async () => {
      const base = savedBase();
      if (!paint() || !isPainted(base?.scene)) return { ok: false, reason: 'nothing is painted here' };
      let p = { ...(patch || {}) };
      if (BEHIND.pick in p) { const got = placePaint?.pick?.(p[BEHIND.pick]) || {}; if (!got.set) { if (got.why) notify?.(got.why); return { ok: false, reason: got.why || 'no drawings here' }; } p = got.set; }
      const next = normalizePaint({ ...(base.scene.paint || {}), ...p });
      const withPaint = (scene) => { const { paint: _was, ...rest } = scene; return next ? { ...rest, paint: next } : rest; };      // eslint-disable-line no-unused-vars
      layout = { ...layout, scene: withPaint(layout.scene) };
      syncPlacePaint();
      saveLayout({ ...base, scene: withPaint(base.scene) }, base);
      const a = editMode?.active?.(); if (a && a.id === ROOM_PANEL_ID && a.target === 'room') editMode.select('room');      // its card has the rows that go with it
      return { ok: true };
    }).catch((err) => { console.error('arrangement: the paint', err); return { ok: false, reason: 'not applied' }; });
    placeTurn = run;
    return run;
  }
  // HOW A PLACE'S OWN MOVING SCENE MOVES: the host's answer, and still while a video plays in one of its spots. A video is a new
  // picture many times a second, inside a scene the browser is also moving; scene_behind.js measured what a game that redraws
  // like that loses on a Pi 400 (62 pictures a second alone, 27 with a scene moving behind). A video itself was not measured.
  // "Keeps moving", chosen for that panel, still wins.
  let placeMotionNow = null;
  function placeMotion() {
    let m = null;
    try { m = typeof sceneMotion === 'function' ? sceneMotion() : null; } catch { m = null; }
    if (m === 'light') m = 'still';                    // (row 2.930) a place has no lighter version; still there, as before
    const held = m !== 'still' && placedOf().some((e) => {
      if (e.place !== 'scene' || !e.slot || e.shown === false) return false;
      const rec = placedRecs.find((r) => r.id === e.id);
      return !!rec && !!(rec.instance?.manifest || getManifest(rec.type))?.showsVideo && rec.state?.get?.()?.[SCENE_BEHIND_KEY] !== 'moving';
    });
    return held ? 'still' : m || 'gentle';
  }
  function syncPlaceMotion() {
    if (!roomScene || !placeMotionNow) return;
    const m = placeMotion();
    if (m === placeMotionNow) return;
    placeMotionNow = m;
    roomScene.setOptions({ motion: m });
  }

  // Where one entry goes: `{ el, where }`, where is 'slot' | 'room' | 'flat'.
  function containerFor(entry) {
    if (entry.place === 'scene' && roomScene) {
      const slot = entry.slot ? roomScene.slots().get(entry.slot) : null;
      if (slot && slot.el) return { el: slot.el, where: 'slot' };
      // A 3D room: freely placed on one of its faces (the face is the element; `styleWrap` sizes it).
      if (typeof roomScene.faceBox === 'function') {
        const fb = roomScene.faceBox(entry.surface, placedGeometry(entry));
        if (fb && fb.el) return { el: fb.el, where: 'face' };
      }
      if (!roomFree) {
        roomFree = document.createElement('div');
        roomFree.className = 'k-placed-room';
        roomFree.style.cssText = 'position:absolute;inset:0;pointer-events:none';
        roomScene.stage.append(roomFree);
      }
      return { el: roomFree, where: 'room' };
    }
    return { el: layerFor(entry.place), where: 'flat' };
  }

  // The box's geometry, for where it is. Nothing here mounts or remounts anything.
  let roomItemBox = null, roomShells = null, roomW = 960, roomH = 540;
  function styleWrap(wrap, entry, where) {
    const g = placedGeometry(entry);
    const s = wrap.style;
    s.position = 'absolute';
    // A module whose manifest says `passesPresses` (the Overlays module, row 2.104) is over things without being in
    // their way: its box takes no press, so the panels under it work as before.
    s.pointerEvents = passes(wrap.dataset.kind) ? 'none' : 'auto';
    // Shown/Hidden (the Layers window): a hidden module is not drawn, and is still mounted.
    s.display = entry.shown === false ? 'none' : 'flex';
    s.zIndex = String(g.layer);
    for (const k of ['inset', 'left', 'top', 'width', 'height', 'transform', 'transformOrigin']) s[k] = '';
    const turn = g.rot ? ` rotate(${g.rot}deg)` : '';
    if (where === 'slot') {
      s.inset = '0';
      if (turn) s.transform = turn.trim();
      return;
    }
    if (where === 'face' && typeof roomScene?.faceBox === 'function') {
      // x/y/w/h stay the dashboard's percent; room3d.js turns them into a box on the face such that the
      // module's centre is drawn at x/y and its drawn size is w/h (the perspective run backwards).
      const b = roomScene.faceBox(entry.surface, g);
      s.left = `${b.left}%`; s.top = `${b.top}%`; s.width = `${b.width}%`; s.height = `${b.height}%`;
      s.transform = `translate(-50%, -50%)${turn}${g.scale !== 100 ? ` scale(${g.scale / 100})` : ''}`;
      return;
    }
    if (where === 'room' && roomItemBox) {
      const wall = entry.surface === 'left' || entry.surface === 'right' ? entry.surface : undefined;
      const shell = roomShells?.[roomScene?.recipe?.()?.shell] || undefined;
      const box = roomItemBox({ kind: 'module', x: g.x, y: g.y, w: (g.w / 100) * roomW, h: (g.h / 100) * roomH,
        wall, scale: g.scale / 100 }, shell);
      s.left = `${box.left}%`; s.top = `${box.top}%`;
      s.width = `${box.w}px`; s.height = `${box.h}px`;
      // (2026-11-27) On a side wall the box is a four-corner map with its origin at the module's top-left (room_scene.js
      // sideWallQuad): a turn goes after it, inside the wall's perspective, about the module's own middle.
      s.transform = box.sideQuad && turn
        ? `${box.transform} translate(${box.w / 2}px, ${box.h / 2}px)${turn} translate(${-box.w / 2}px, ${-box.h / 2}px)`
        : `${box.transform}${turn}`;
      s.transformOrigin = box.origin;
      return;
    }
    s.left = `${g.x}%`; s.top = `${g.y}%`; s.width = `${g.w}%`; s.height = `${g.h}%`;
    s.transform = `translate(-50%, -50%)${turn}${g.scale !== 100 ? ` scale(${g.scale / 100})` : ''}`;
  }

  // A placed module's box, drawn where its entry says and recorded in `placedMeta`. (Its own function so a
  // panel FLOATED out of its slot -- `floatFromSlot` -- gets exactly the box a mounted one does.)
  const passes = (type) => { try { return !!getManifest(type)?.passesPresses; } catch { return false; } };
  // (row 2.104) press-through and see-through, whatever Panel backgrounds says: it is laid over other things.
  function pressThrough(host, type) {
    if (passes(type)) { host.style.pointerEvents = 'none'; host.style.background = 'transparent'; host.dataset.passesPresses = ''; }
    else if ('passesPresses' in host.dataset) { host.style.pointerEvents = ''; host.style.background = ''; delete host.dataset.passesPresses; }
  }
  function placedWrap(def, entry) {
    const wrap = document.createElement('div');
    // `mod-box` so the module sizes itself against this box, as a slot's cell does.
    wrap.className = 'k-pcell mod-box';
    wrap.dataset.placed = def.id;
    wrap.dataset.place = entry.place;
    wrap.dataset.kind = def.type;
    const { el, where } = containerFor(entry);
    styleWrap(wrap, entry, where);
    el.append(wrap);
    placedMeta.set(def.id, { entry, wrap, where });
    return wrap;
  }

  async function mountPlacedOne(entry) {
    const def = profile.modules.find((m) => m.id === entry.id);
    if (!def) return null;
    const wrap = placedWrap(def, entry);
    const host = document.createElement('div'); host.className = 'k-mod';
    host.style.cssText = 'flex:1;min-width:0;min-height:0';
    pressThrough(host, def.type);
    wrap.append(host);
    syncDoor(def.id);
    // The same rule as a slot: one module that will not start is one broken box, not a broken screen.
    try {
      const rec = watchRec(await mountInstance(def, host));
      placedRecs.push(rec);
      // A panel SAVED hidden is told so as it mounts (hide = mute, ad7dc49): it was playing after a reload.
      if (entry.shown === false) { try { rec.instance?.onHide?.(); } catch { /* not load-bearing */ } }
      tellPlace(def.id);
      return rec;
    } catch (err) {
      console.error(`kiosk: ${def.type} (placed) failed to start`, err);
      failedSlots.push(def.type);
      host.remove();
      const oops = document.createElement('div');
      oops.setAttribute('data-panel-failed', def.type);
      oops.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;'
        + 'justify-content:center;text-align:center;padding:2vmin;'
        + 'font:500 clamp(14px,1.9vmin,20px)/1.5 -apple-system,BlinkMacSystemFont,'
        + 'Segoe UI,Roboto,sans-serif;color:var(--text-soft,#5d7064)';
      oops.textContent = `${instanceTitle(def)} could not start. The rest of this screen is fine.`;
      wrap.append(oops);
      return null;
    }
  }

  async function mountPlaced() {
    placedMounted = true;
    if (!layout) return;
    if (!placedOf().length && !isRoomScene(layout.scene)) return;
    await mountRoom();
    for (const entry of placedOf()) await mountPlacedOne(entry);
  }

  // =================================================================================================
  // *** ROW 2.38: A PLACED MODULE CAN BE A DOOR (`opens` on its entry, layout.js). ***
  // Pressing it shows that dashboard: `dashboard/go { id }`, the verb the kiosk already answers with its
  // load-then-swap and back stack. Two ways to press it, the same two every panel has:
  //   POINTER   a clear button over the whole box. While a module is a door, pressing it IS opening
  //             it -- the module underneath is still drawn (a picture frame still shows its picture), it
  //             just does not take the press as well. FOR: one press, one meaning, which is what a
  //             switch user can predict. AGAINST: a door whose module had its own buttons loses them
  //             here; the edit windows (or removing `opens`) are how it gets them back.
  //   SCAN      the ring reports the door as type `opens` (focusRing), so `select` on it reaches
  //             `opens/press` on that instance (actions.js MODULE_VERBS.opens) and this opens it. A door
  //             is always reachable, even when its module answers no verb at all (a clock).
  // The press carries `claim()` like a room object's: nobody claiming (an embed, a preview) is not an
  // error, it is just a page with nowhere to go.
  // =================================================================================================
  const doorOf = (id) => {
    const o = placedMeta.get(id)?.entry?.opens;
    return typeof o === 'string' && o ? o : null;
  };
  function openDoor(id, source) {
    const target = doorOf(id);
    if (!target) return false;
    let claimed = false;
    try {
      bus?.publish?.(DASHBOARD_GO_TOPIC, { id: target, source, moduleId: id, claim: () => { claimed = true; } });
    } catch (err) { console.error('arrangement: open', err); }
    return claimed;
  }
  function syncDoor(id) {
    const meta = placedMeta.get(id);
    if (!meta) return;
    const target = doorOf(id);
    if (!target) {
      meta.door?.remove(); meta.door = null;
      try { meta.doorOff?.(); } catch { /* gone */ }
      meta.doorOff = null;
      delete meta.wrap.dataset.opens;
      return;
    }
    meta.wrap.dataset.opens = target;
    if (!meta.door) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'k-door';
      b.setAttribute('aria-label', 'open this');
      b.title = 'open this';
      // Above the module in its own box; clear, so what the module draws is what is seen.
      b.style.cssText = 'position:absolute;inset:0;z-index:calc(var(--z-panel-contents, 300) + 10);margin:0;padding:0;border:0;'
        + 'background:transparent;cursor:pointer';
      b.addEventListener('click', (e) => { e.stopPropagation(); openDoor(id, 'placed'); });
      meta.wrap.append(b);
      meta.door = b;
    }
    if (!meta.doorOff && bus?.subscribe) {
      const topic = bus.instanceTopic ? bus.instanceTopic(id, OPENS_PRESS_TOPIC) : `${OPENS_PRESS_TOPIC}#${id}`;
      meta.doorOff = bus.subscribe(topic, () => { openDoor(id, 'scan'); });
    }
  }
  function dropDoor(meta) {
    if (!meta) return;
    try { meta.doorOff?.(); } catch { /* gone */ }
    meta.doorOff = null;
  }

  function removePlaced(id) {
    const at = placedRecs.findIndex((r) => r.id === id);
    if (at >= 0) destroyRec(placedRecs.splice(at, 1)[0]);
    dropDoor(placedMeta.get(id));
    placedMeta.get(id)?.wrap.remove();
    placedMeta.delete(id);
  }

  function teardownPlaced() {
    while (placedRecs.length) destroyRec(placedRecs.pop());
    for (const m of placedMeta.values()) dropDoor(m);
    placedMeta.clear();
    dropPieceSubs();                        // the room's stops go with the room
    detachRoomDrive();                      // ...and its objects' targets (row 2.62 step 4; the rules stay)
    roomThings?.sync(null);
    wall.off();
    try { roomScene?.destroy(); } catch { /* already gone */ }
    roomScene = null; roomFree = null; roomHost = null;
    delete kioskEl?.dataset.placeBehind;
    for (const k of Object.keys(placedLayers)) { placedLayers[k].remove(); delete placedLayers[k]; }
    placedMounted = false;
  }

  // =================================================================================================
  // *** THE HUD PAIR FOLLOW A PLACEMENT CHANGE (2026-10-02; Mike's list 09-30, Stage R item 6: "a removed
  // camera doesn't return to the corner until the next rebuild"). *** `partition()` is the one rule: an
  // UNPLACED camera is the corner mirror, an unplaced clock the corner clock (and an unplaced ambient module
  // the ambient mount). `applyPlaced` changes what is placed WITHOUT a rebuild, so it has to re-run that rule
  // and act on the difference, or the corner stays as the last rebuild left it:
  //   * placed now, in a corner before -> the corner one is torn down BEFORE the panel mounts (`dropHud`),
  //     so one camera is never opened by two instances at once;
  //   * in a corner now, placed before -> it mounts in its corner AFTER the panel is torn down (`raiseHud`).
  // Each answers the ids it moved, so `applyPlaced` can say so (`hud: { dropped, raised }`).
  // =================================================================================================
  const hudSlots = () => [
    { def: () => cameraDef, rec: () => cameraRec, set: (r) => { cameraRec = r; }, el: mirrorEl },
    { def: () => clockDef, rec: () => clockRec, set: (r) => { clockRec = r; }, el: clockEl },
    { def: () => ambientDef, rec: () => ambientRec, set: (r) => { ambientRec = r; }, el: ambientEl },
  ];
  function dropHud() {
    const dropped = [];
    for (const h of hudSlots()) {
      const rec = h.rec();
      if (!rec || (h.def() && h.def().id === rec.id)) continue;
      destroyRec(rec);
      h.set(null);
      if (h.el) { h.el.innerHTML = ''; h.el.hidden = true; }
      dropped.push(rec.id);
    }
    return dropped;
  }
  async function raiseHud() {
    const raised = [];
    for (const h of hudSlots()) {
      const def = h.def();
      if (!def || h.rec() || !h.el) continue;
      const rec = await mountOverlay(def, h.el);
      h.set(rec);
      if (rec) raised.push(def.id);
    }
    return raised;
  }

  /**
   * *** A PLACEMENT CHANGE, APPLIED IN PLACE. ***
   *
   * `next` is a saved layout (raw, as `settings.kiosk.layout` holds it). If it differs from what is
   * mounted only in its free placement (`layoutChange` says 'placement'), each placed module is
   * brought to its new place WITHOUT a remount: moved (re-styled), moved to another layer (the same
   * element re-parented), added (only it mounts), removed (only it is torn down). Nothing else on the
   * screen is touched and nothing reloads -- which is the whole reason the 09-12 watch can leave a
   * placement change alone.
   *
   * Anything else -- a grid change -- is refused (`applied: false`): the caller does what it always did
   * (the kiosk reloads; a dashboard module rebuilds). Before the first mount, the layout is only
   * recorded, and `resolve` / `mountLayout` use it.
   *
   * Resolves `{ applied, moved, added, removed, hud: { dropped, raised } }` (id lists; `hud`: the camera /
   * clock that left or came back to a corner, see `dropHud`), or `{ applied: false, reason }`.
   */
  async function applyPlaced(next) {
    const none = { applied: false, moved: [], added: [], removed: [] };
    if (!profile) { lateLayout = next; return { ...none, applied: true, deferred: true }; }
    const r = resolveLayout(next, profile.modules, { spareOk });
    const cur = layout;
    // Refused when the SHAPE differs: no layout on either side, another preset, another scene. The
    // slots are not compared: the caller classified the saved values already (`layoutChange`), and the
    // mounted slots may differ from the saved ones on purpose -- the unplaced swap is "what the screen
    // shows NOW" and is never saved -- so a move must not undo it, or be refused because of it.
    if (!r || !cur || r.preset !== cur.preset) return { ...none, reason: 'grid' };
    // Row 2.38: scenes that differ ONLY in which dashboard the room's objects open are not a rebuild --
    // each changed object becomes (or stops being) a door, in place (room_scene.js `setObjectOpens`).
    const doors = JSON.stringify(r.scene || null) === JSON.stringify(cur.scene || null) ? []
      : sceneDoorChanges(cur.scene || null, r.scene || null);
    if (!doors) return { ...none, reason: 'grid' };
    // The mounted slots, with the new placement (one place per instance: a placed id in a slot is dropped).
    const inSlots = new Set(cur.slots.filter(Boolean));
    const nextPlaced = (r.placed || []).filter((e) => !inSlots.has(e.id));
    const l = { ...cur };
    delete l.placed;
    if (nextPlaced.length) l.placed = nextPlaced;
    if (doors.length) l.scene = r.scene;      // row 2.38: the scene as saved, its doors moved
    if (!isArranged(l)) return { ...none, reason: 'grid' };
    if (!placedMounted) { layout = l; return { ...none, applied: true, deferred: true }; }
    const before = new Map(placedOf().map((e) => [e.id, e]));
    const after = l.placed || [];
    const keep = new Set(after.map((e) => e.id));
    const out = { applied: true, moved: [], added: [], removed: [], doors: doors.map((d) => d.id), hud: { dropped: [], raised: [] } };
    for (const id of before.keys()) if (!keep.has(id)) { removePlaced(id); out.removed.push(id); }
    layout = l;
    // The HUD pair, by the same rule as a rebuild (see `dropHud`): what is placed now leaves its corner first.
    partition();
    out.hud.dropped = dropHud();
    for (const d of doors) { try { roomScene?.setObjectOpens?.(d.id, d.opens); } catch (err) { console.error('arrangement: door', err); } }
    if (after.length || isRoomScene(l.scene)) await mountRoom();
    for (const entry of after) {
      const meta = placedMeta.get(entry.id);
      if (!meta) { await mountPlacedOne(entry); out.added.push(entry.id); continue; }
      if (JSON.stringify(meta.entry) === JSON.stringify(entry)) continue;
      const { el, where } = containerFor(entry);
      if (meta.wrap.parentNode !== el) moveKeeping(el, meta.wrap);    // re-parented, not remounted (and kept playing)
      meta.wrap.dataset.place = entry.place;
      styleWrap(meta.wrap, entry, where);
      const rec = placedRecs.find((r) => r.id === entry.id);
      const wasShown = meta.entry.shown !== false, isShown = entry.shown !== false;
      if (rec && wasShown !== isShown) {
        try { (isShown ? rec.instance?.onShow : rec.instance?.onHide)?.call(rec.instance); } catch { /* not load-bearing */ }
      }
      try { rec?.instance?.onResize?.(); } catch { /* not load-bearing */ }
      meta.entry = entry; meta.where = where;
      syncDoor(entry.id);                   // row 2.38: `opens` added, changed or taken off
      tellPlace(entry.id);                  // Scoreboard item 5: a panel that now floats (or no longer) is told
      out.moved.push(entry.id);
    }
    // ...and what is no longer placed goes back to its corner, now that its panel is gone.
    out.hud.raised = await raiseHud();
    dropEmptyLayers();
    // The ring stays where focus is -- on a room piece too, not only a panel (THE ROOM'S PIECES).
    const fid = ringFocusId();
    if (fid) paintFocus(fid);
    renderMods();
    return out;
  }

  // Empty layers go, so a screen whose last overlay was removed has no empty overlay layer.
  function dropEmptyLayers() {
    for (const k of Object.keys(placedLayers)) {
      if (k === 'scene' && roomScene) continue;
      if (!placedLayers[k].children.length) { placedLayers[k].remove(); delete placedLayers[k]; }
    }
  }

  // =================================================================================================
  // *** A PANEL ASKS TO FLOAT (Mike's list 09-30, Scoreboard item 5: "'Show as overlay' is one big counter
  // for now -- a true floating overlay needs the dashboard to mount things in front"). ***
  // `shell/place` (PLACE_REQUEST_TOPIC) from a panel of THIS dashboard (another dashboard's panel is not ours,
  // and is not claimed): the dashboard does it, IN PLACE -- the same instance, never remounted, so a count, a
  // game, a video carries on -- saves it where the edit view saves (`layoutStore`), and tells the panel where
  // it now is (`panel/placed#<id>`, PLACED_TOPIC). Three requests:
  //   place: 'overlay'  from a grid slot: out of the slot (left EMPTY -- "three panels and a gap" is a layout
  //                     a person may mean, and filling it with something else would rewrite their grid) and
  //                     into the overlay layer at x/y/w/h (the panel's own suggestion; the edit view moves and
  //                     resizes it from there like any placed thing). Already placed: its place becomes overlay.
  //   place: 'slot'     back into the grid: the first EMPTY slot (where it came from, when nothing else took
  //                     it). No empty slot: flat on the screen in the same box -- never a full grid rewritten.
  //   scan: true|false  in or out of the switch lap (`scanOff`), as somebody chose.
  // `reply({ ok, place?, reason? })` says what happened; `claim()` that this dashboard took it.
  // =================================================================================================
  function tellPlace(id) {
    if (!id || typeof bus?.publish !== 'function') return;
    const e = placedMeta.get(id)?.entry;
    const place = e && placedRecs.some((r) => r.id === id) ? e.place : slotRecs.some((r) => r.id === id) ? 'slot' : null;
    if (!place) return;
    const topic = bus.instanceTopic ? bus.instanceTopic(id, PLACED_TOPIC) : `${PLACED_TOPIC}#${id}`;
    try { bus.publish(topic, { id, place, scan: !scanOff(id) }); } catch (err) { console.error('arrangement: telling a panel where it is', err); }
  }
  /** The layout as SAVED, when the host keeps one; else the one mounted. A copy, to change and save. */
  function savedBase() {
    let raw = null;
    try { raw = layoutStore?.get?.() || null; } catch { raw = null; }
    const b = raw && typeof raw === 'object' ? raw : layout;
    return b ? JSON.parse(JSON.stringify(b)) : null;
  }
  function saveLayout(next, base = undefined) {
    try { layoutStore?.save?.(next, base); } catch (err) { console.error('arrangement: saving a placement', err); }
  }
  function afterMove(id) {
    try { recFor(id)?.instance?.onResize?.(); } catch { /* not load-bearing */ }
    tellPlace(id);
    const fid = ringFocusId();
    if (fid) paintFocus(fid);
    renderMods();
  }
  // `place` (note GS 2, 2026-11-26): 'overlay' for a panel asking to float; 'screen' when the whole dashboard turns into
  // free placement (`freePlacement`, which saves once for all of them: `save: false` here).
  function floatFromSlot(id, q, scan, { place = 'overlay', save = true } = {}) {
    const at = slotRecs.findIndex((r) => r.id === id);
    const rec = slotRecs[at];
    const cell = rec?.el?.closest?.('.k-cell');
    const def = profile?.modules?.find((m) => m.id === id);
    if (!rec || !cell || !def) return { ok: false, reason: 'not in a slot here' };
    const entry = normalizePlacedEntry({ id, place, x: q.x, y: q.y, w: q.w, h: q.h,
      ...(typeof scan === 'boolean' ? { scan } : {}) });
    if (promoted === id) unmarkPromoted();
    // Out of the slot: the cell is left empty, with nothing of this panel on it.
    slotRecs.splice(at, 1);
    cell.querySelectorAll(':scope > .k-promote, :scope > .k-editc, :scope > .k-barc, :scope > .k-swapc').forEach((b) => b.remove());
    cell.removeAttribute('data-kind');
    delete cell.dataset.focused;
    layout = { ...layout, slots: layout.slots.map((s) => (s === id ? null : s)), placed: [...(layout.placed || []), entry] };
    // Into the overlay layer: the SAME host element, re-parented.
    const wrap = placedWrap(def, entry);
    rec.el.style.cssText = 'flex:1;min-width:0;min-height:0';
    moveKeeping(wrap, rec.el);              // the wrap is already in the page, so a video in it carries on
    placedRecs.push(rec);
    syncDoor(id);
    const base = save ? savedBase() : null;
    if (base) {
      saveLayout({ ...base, slots: (Array.isArray(base.slots) ? base.slots : []).map((s) => (s === id ? null : s)),
        placed: [...(Array.isArray(base.placed) ? base.placed : []).filter((e) => e && e.id !== id), entry] });
    }
    afterMove(id);
    return { ok: true, place };
  }
  // ONE AT A TIME, in the order asked (2026-11-26): two moves in flight (two key presses faster than a save) each read the
  // saved layout and applied it when done, so the older could finish last and put the panel back. Each waits its turn now.
  let placeTurn = Promise.resolve();
  function movePlaced(id, entry) {
    const run = placeTurn.then(() => movePlacedNow(id, entry));
    placeTurn = run.catch(() => {});
    return run;
  }
  async function movePlacedNow(id, entry) {
    const base = savedBase();
    if (!base) return { ok: false, reason: 'no layout' };
    const list = Array.isArray(base.placed) ? base.placed : [];
    const next = { ...base, placed: list.some((e) => e && e.id === id) ? list.map((e) => (e && e.id === id ? entry : e)) : [...list, entry] };
    let r = null;
    try { r = await applyPlaced(next); } catch (err) { console.error('arrangement: a placement', err); r = null; }
    if (!r || !r.applied) return { ok: false, reason: r?.reason || 'not applied' };
    saveLayout(next, base);                 // (the base too: the screen was waited on -- see `layoutStore`)
    return { ok: true, place: entry.place };
  }
  // `cell`: that empty slot and no other; `save: false`: the caller saves (`putInSpot`).
  async function backToGrid(id, { cell: want = null, save = true } = {}) {
    const meta = placedMeta.get(id);
    const rec = placedRecs.find((r) => r.id === id);
    if (!meta || !rec) return { ok: false, reason: 'not placed here' };
    const i = layout.slots.findIndex((s, n) => !s && (want === null || n === want) && stageEl.querySelector(`[data-slot="${n}"]`));
    if (i < 0) return movePlaced(id, { ...meta.entry, place: 'screen' });
    const cell = stageEl.querySelector(`[data-slot="${i}"]`);
    if (promoted === id) unmarkPromoted();
    placedRecs.splice(placedRecs.indexOf(rec), 1);
    dropDoor(meta);
    meta.door?.remove();
    rec.el.removeAttribute('style');
    moveKeeping(cell, rec.el);
    cell.setAttribute('data-kind', rec.type);
    meta.wrap.remove();
    placedMeta.delete(id);
    const rest = (layout.placed || []).filter((e) => e.id !== id);
    layout = { ...layout, slots: layout.slots.map((s, n) => (n === i ? id : s)) };
    if (rest.length) layout.placed = rest; else delete layout.placed;
    // The slots stay in slot order (the lap runs through them in that order).
    const slotOf = (r) => Number(r.el?.closest?.('.k-cell')?.dataset.slot);
    const after = slotRecs.findIndex((r) => slotOf(r) > i);
    slotRecs.splice(after < 0 ? slotRecs.length : after, 0, rec);
    dropEmptyLayers();
    const base = save ? savedBase() : null;
    if (base) {
      const slots = Array.isArray(base.slots) ? [...base.slots] : [];
      while (slots.length <= i) slots.push(null);
      slots[i] = id;
      const next = { ...base, slots };
      const placed = (Array.isArray(base.placed) ? base.placed : []).filter((e) => e && e.id !== id);
      if (placed.length) next.placed = placed; else delete next.placed;
      saveLayout(next);
    }
    afterMove(id);
    return { ok: true, place: 'slot', slot: i };
  }
  // In or out of the lap for a panel in a grid slot (`scanOff`): written on the mounted layout and saved with its base,
  // the way a page part's move is (nothing remounts). Refused for the last stop, so a lap is never empty.
  function setSlotScan(id, on) {
    if (!on && !scanOff(id) && ringRecs().length + roomStops().length <= 1) return { ok: false, reason: 'the last stop in the switch scan' };
    const mk = (L) => {
      const out = (Array.isArray(L.outOfScan) ? L.outOfScan : []).filter((x) => x !== id);
      if (!on) out.push(id);
      const n = { ...L };
      if (out.length) n.outOfScan = out; else delete n.outOfScan;
      return n;
    };
    const base = savedBase();
    layout = mk(layout);
    if (base) saveLayout(mk(base), base);
    afterMove(id);
    return { ok: true, place: 'slot', scan: !!on };
  }
  async function placePanel(id, q) {
    const scan = typeof q.scan === 'boolean' ? q.scan : undefined;
    const want = q.place;
    if (want !== undefined && want !== 'overlay' && want !== 'slot') return { ok: false, reason: 'unknown place' };
    if (slotRecs.some((r) => r.id === id)) {
      if (want === 'overlay') return floatFromSlot(id, q, scan);
      // (2026-11-30) A panel in a grid slot can be left out of the lap too (`scanOff`); it stays in its slot.
      if (scan !== undefined) return setSlotScan(id, scan);
      return { ok: true, place: 'slot' };
    }
    if (want === 'slot') return backToGrid(id);
    const cur = placedMeta.get(id)?.entry;
    if (!cur) return { ok: false, reason: 'not placed here' };
    const entry = { ...cur };
    if (want === 'overlay' && cur.place !== 'overlay') { entry.place = 'overlay'; delete entry.surface; delete entry.slot; }
    if (scan !== undefined) entry.scan = scan;
    return movePlaced(id, entry);
  }
  // =================================================================================================
  // *** A PART OF A PAGE MOVED UP OR DOWN (row 2.145 step 4, 2026-10-31: "Pages (the scrolling layout's sections) as
  // targets"). *** On a dashboard laid out as a page that scrolls (layout.js `page`), the one editor's "Place on the page"
  // moves one part among the others. `toIndex` is its new place among the FILLED slots (0 is the top): an empty slot
  // takes no room on a page (layout.js pageCellStyle), so it is not a place anybody can see or choose.
  //   IN PLACE: the part's CELL is moved (`moveKeeping`), so its height (on the cell, kiosk.js) goes with it and nothing
  //   is mounted again -- a video in it carries on. The cells are numbered again in their new order (`data-slot`), the
  //   slots and the switch lap follow (`slotRecs` stays in slot order, as `backToGrid` keeps it), and the change is saved
  //   where the edit view saves (`layoutStore`, with its base: the kiosk's 09-12 watch is told, so nothing reloads).
  //   Refused (false) on any other layout: a grid's cells are places on the screen, and moving a panel between them is
  //   the edit windows' work, not this.
  // =================================================================================================
  function movePagePart(id, toIndex) {
    if (!layout || !isPagePreset(layout.preset) || !id) return false;
    const to0 = Math.round(Number(toIndex));
    if (!Number.isFinite(to0)) return false;
    const cellsNow = () => [...stageEl.querySelectorAll(':scope > .k-cell[data-slot]')];
    const all = cellsNow();
    const cell = slotRecs.find((r) => r.id === id)?.el?.closest?.('.k-cell') || null;
    if (!cell || !all.includes(cell)) return false;
    const filled = all.filter((c) => layout.slots[Number(c.dataset.slot)]);
    const from = filled.indexOf(cell);
    if (from < 0) return false;
    const to = Math.max(0, Math.min(filled.length - 1, to0));
    if (to === from) return true;
    const rest = filled.filter((c) => c !== cell);
    // Before the part now at that place; to the bottom, straight after the last part (an empty cell after it stays after).
    const before = to < rest.length ? rest[to] : rest[rest.length - 1].nextSibling;
    moveKeeping(stageEl, cell, before);
    const was = layout.slots.slice();
    const order = cellsNow(), places = order.map((c) => Number(c.dataset.slot));
    const slots = places.map((n) => was[n] ?? null);
    order.forEach((c, i) => c.setAttribute('data-slot', String(i)));
    layout = { ...layout, slots };
    const slotOf = (r) => Number(r.el?.closest?.('.k-cell')?.dataset.slot);
    slotRecs.sort((a, b) => slotOf(a) - slotOf(b));
    const base = savedBase();
    if (base) {
      // A part this page does not know of (another device added it since) is saved where it is, not what stands in for it here.
      const kept = Array.isArray(base.slots) ? base.slots : [];
      const saved = places.map((n, i) => (kept[n] && !profile?.modules?.some((m) => m.id === kept[n]) ? kept[n] : slots[i]));
      // Ids a saved list keeps past the preset's count (withPreset: kept for a switch back to a bigger layout) stay.
      const extra = kept.slice(slots.length).filter((s) => !s || !saved.includes(s));
      saveLayout({ ...base, slots: [...saved, ...extra] }, base);
    }
    afterMove(id);
    return true;
  }
  const offPlaceVerb = typeof bus?.subscribe === 'function' ? bus.subscribe(PLACE_REQUEST_TOPIC, (p) => {
    const q = p && typeof p === 'object' ? p : null;
    const id = q && typeof q.id === 'string' ? q.id : null;
    if (!id || !layout) return;
    if (!slotRecs.some((r) => r.id === id) && !placedRecs.some((r) => r.id === id)) return;   // not ours
    try { q.claim?.(); } catch { /* nobody to tell */ }
    Promise.resolve().then(() => placePanel(id, q)).catch((err) => {
      console.error('arrangement: a panel asking to float', err);
      return { ok: false, reason: 'error' };
    }).then((r) => { try { q.reply?.(r); } catch { /* nobody to tell */ } });
  }) : null;

  async function applyModules() {
    // Only the MODULES are torn down. Their state/events handles go with them, which is right:
    // those are per-instance and the incoming screen has its own.
    // (A panel made bigger is made ordinary first: what fills the dashboard next is a new arrangement.)
    if (promoted) { delete kioskEl.dataset.promotedPanel; promoted = null; }
    stageTurn += 1;                         // one still loading is put away when it comes
    destroyRec(stageRec); stageRec = null;
    destroyRec(cameraRec); cameraRec = null;
    destroyRec(clockRec); clockRec = null;
    destroyRec(ambientRec); ambientRec = null;
    while (slotRecs.length) destroyRec(slotRecs.pop());
    teardownPlaced();                       // Stage R: placed modules, the room, and their layers
    stageEl.innerHTML = ''; stageEl.className = 'k-stage'; stageEl.removeAttribute('style');
    mirrorEl.innerHTML = ''; mirrorEl.hidden = true;
    clockEl.innerHTML = ''; clockEl.hidden = true;
    ambientEl.innerHTML = ''; ambientEl.hidden = true;

    partition();
    cameraRec = cameraDef ? await mountOverlay(cameraDef, mirrorEl) : null;
    clockRec = clockDef ? await mountOverlay(clockDef, clockEl) : null;
    ambientRec = ambientDef ? await mountOverlay(ambientDef, ambientEl) : null;
    if (layout) await mountLayout(); else await showPrimary(0);
    renderMods();
    // The instances just changed, so every link's two ends may now resolve differently.
    screenLinks?.sync();
  }

  // *** BRING THE MODULE OF THIS TYPE FORWARD, EXACTLY AS PRESSING ITS CHIP DOES. ***
  // For a host that knows a TYPE ("Trivia") rather than an instance id - `modules.html`'s embed.
  // Resolves true if a panel of that type is now the one the bar is about, false if this screen
  // has no such PANEL. The HUD pair and ambient modules are not panels and have no chip, so they
  // are false here on purpose rather than "handled" by pretending.
  async function showModule(type) {
    if (!type) return false;
    // A module PLACED in a slot is a panel whatever its type -- that is `partition()`'s own rule --
    // so it is looked for first. Only an UNPLACED camera/clock/ambient module is not a panel here.
    if (layout) {
      // (Stage R: a module placed freely is a panel too.)
      const rec = slotRecs.find((r) => r.type === type) || placedRecs.find((r) => r.type === type);
      if (rec) { focusPlaced(rec.id); return true; }
    }
    if (type === 'camera' || type === 'clock' || getManifest(type)?.mount === 'ambient') return false;
    if (layout) {
      const def = unplacedDefs().find((d) => d.type === type);
      if (!def) return false;
      await showUnplaced(def);
      return true;
    }
    const j = stageDefs.findIndex((d) => d.type === type);
    if (j < 0) return false;
    if (j !== primary || !stageRec) await showPrimary(j);   // already showing: do not remount it
    return true;
  }

  // FOCUS IS THE STAGE. In single-stage mode one module is mounted at a time, so "focus
  // the next panel" and "show the next module" are the same act; wiring onChange to
  // showPrimary is what lets ONE switch reach every module on the screen. In a laid-out
  // screen everything is already visible, so focus merely moves.
  // (Stage R: on a laid-out screen the ring is every panel -- `panelRecs()`, overlays first. With
  // nothing placed it is the slots, exactly as it was.)
  // (Row 2.38: a placed module that is a DOOR is reported as type `opens`, so the router routes `select`
  // on it to the door -- see `syncDoor`. Nothing else reads the ring's types.)
  // (2026-10-02: and after the panels, the pieces of the dashboard's ROOM -- see "THE ROOM'S PIECES" below.)
  // (Scoreboard item 5: only the panels IN the lap -- `ringRecs`, see `scanOff`.)
  const focusRing = () => (layout
    ? [...ringRecs().map((r) => ({ id: r.id, type: doorOf(r.id) ? OPENS_TYPE : r.type })),
       ...roomStops().map((s) => ({ id: s.id, type: ROOM_PIECE_TYPE }))]
    : stageDefs.map((d) => ({ id: d.id, type: d.type })));

  // =================================================================================================
  // *** THE ROOM'S PIECES, IN THE SWITCH LAP (2026-10-02). *** Mike's list 09-30: "room objects (2D or 3D)
  // aren't in a switch user's scan on a dashboard yet." Each renderer already had its walk (`scanTargets()`:
  // room_scene.js in Design's order, row by row and left to right; room3d.js its doors left to right as drawn;
  // a flattened room is a 2D room, so its door hotspots come the 2D way) -- but only the room MODULE drove it.
  // Here the dashboard's lap reads it: ONE STOP PER PRESSABLE PIECE, IN THE ROOM'S OWN ORDER, and `select` on
  // a stop is a click on that piece (so a door opens its dashboard, a cabinet lifts, the window opens the
  // weather -- whatever a click does, and nothing a click does not).
  //
  // WHERE IN THE LAP: AFTER THE PANELS. A guess, argued (on Mike's list):
  //   FOR after: (1) the ring already runs front to back -- overlays, the grid, flat on the screen, the scene --
  //   and the room IS the scene, the back of it; (2) focus starts on the first stop, and a door there would make
  //   a stray first press LEAVE the dashboard; (3) the panels are what people come for (photos, a call), so
  //   they should not sit behind six pieces of furniture on every lap; (4) on a dashboard that is mostly room
  //   (Home), there are few panels, so the doors come round almost at once anyway.
  //   AGAINST: on a dashboard whose room is its menu, the doors ARE the point and cost a press per panel first.
  //   The ring is one list in one place (here), so turning it round is a one-line change if Mike wants it.
  //
  // SKIPPED, because pressing them does nothing: anything the room draws as no button at all (a lamp, a 3D
  // piece that is not a door, a hotspot that is not one), and a 2D DISPLAY piece with no module in its slot (it
  // would lift an empty box). NOT stops while a panel fills the dashboard (`promoted`): the room cannot be seen.
  //
  // A STOP'S NAME is `scene:room/<key>`: `o:<object id>` for a piece, `b:<module>` for a book, `back` for a
  // close-up's or a lifted panel's way out -- stable while the piece is there, so focus stays on it across a
  // repaint. A press that CHANGES the room (a close-up, a lifted panel, its way back) takes the pressed stop away;
  // focus then goes on from the room's FIRST stop, which is the way out whenever there is one (the room puts it
  // first), so the next select is "Back" rather than a jump to the first panel.
  // =================================================================================================
  const pieceSubs = new Map();               // stop id -> unsubscribe
  function pieceKey(el, i) {
    if (el.dataset?.id) return `o:${el.dataset.id}`;
    if (el.dataset?.book) return `b:${el.dataset.book}`;
    const obj = el.closest?.('[data-object]')?.dataset?.object;
    if (obj) return `o:${obj}`;
    if (el.classList?.contains('rs-lift-back') || el.classList?.contains('rs-closeup-back')) return 'back';
    return `i:${i}`;
  }
  function pieceDoesSomething(el) {
    if (!el || el.disabled) return false;
    const wrap = el.closest?.('.rs-obj-wrap');
    if (wrap && wrap.dataset.role === 'display') {
      let slot = null;
      try { slot = roomScene?.slots?.().get(wrap.dataset.id) || null; } catch { slot = null; }
      return !!slot?.el?.querySelector?.('.k-pcell');
    }
    return true;
  }
  function roomStops() {
    if (!layout || !roomScene || promoted || typeof roomScene.scanTargets !== 'function') return [];
    let els = [];
    try { els = roomScene.scanTargets() || []; } catch (err) { console.error('arrangement: the room\'s stops', err); return []; }
    const seen = new Set();
    const out = [];
    els.forEach((el, i) => {
      if (!pieceDoesSomething(el)) return;
      let key = pieceKey(el, i);
      if (seen.has(key)) key = `${key}~${i}`;
      seen.add(key);
      const id = `${ROOM_PIECE_PREFIX}${key}`;
      out.push({ id, el });
      if (!pieceSubs.has(id) && bus?.subscribe) {
        const topic = bus.instanceTopic ? bus.instanceTopic(id, ROOM_PIECE_PRESS_TOPIC) : `${ROOM_PIECE_PRESS_TOPIC}#${id}`;
        pieceSubs.set(id, bus.subscribe(topic, () => { pressPiece(id); }));
      }
    });
    return out;
  }
  const isPieceId = (id) => typeof id === 'string' && id.startsWith(ROOM_PIECE_PREFIX);
  function dropPieceSubs() {
    for (const off of pieceSubs.values()) { try { off(); } catch { /* gone */ } }
    pieceSubs.clear();
  }
  /** `select` on a stop: a click on that piece, exactly as a pointer's. True if there was one to press. */
  function pressPiece(id) {
    const stop = roomStops().find((s) => s.id === id);
    if (!stop) return false;
    try { stop.el.click(); } catch (err) { console.error('arrangement: pressing a room piece', err); }
    const now = roomStops();
    const next = now.some((s) => s.id === id) ? id : now[0]?.id;
    if (next && next !== id) { try { runtime()?.router?.setFocus?.(next); } catch { /* focus is not load-bearing */ } }
    if (next) { paintFocus(next); renderMods(); }
    return true;
  }
  /** The ring stop focus is on: the router's, when it is one of the ring's; else the panel `focusedRec` names. */
  function ringFocusId() {
    let id = null;
    try { id = runtime()?.router?.focused?.()?.id || null; } catch { id = null; }
    if (isPieceId(id) && roomStops().some((s) => s.id === id)) return id;
    return focusedRec()?.id || null;
  }

  // =================================================================================================
  // *** WHAT THE BAR AND THE MENU ARE ABOUT WHEN THE SCAN IS ON A PIECE OF THE ROOM (2026-10-02; Mike's
  // list 09-30, "with focus on a piece, the bar and the menu still describe the first panel"). ***
  // `focusedTarget()` is the RING STOP focus is on, described: a panel (`kind: 'panel'`, its record), or a
  // piece of the dashboard's room (`kind: 'piece'`): its words, the element, and its OPTIONS -- the very
  // target edit mode shows for it (`roomTargets`, ca64e17: a piece's "Opens"), or, for a stop that is not
  // an object of its own (a book on the shelf, a close-up's or a lifted panel's way back), the room itself
  // (`whole`: Home's Room rows). One description, so the bar, the menu and edit mode cannot disagree.
  //
  // WHY A SECOND FUNCTION AND NOT A CHANGE TO `focusedRec()`. Argued (the coordinator asked):
  //   FOR changing it: one answer to "what is selected", which is the 09-05 rule.
  //   AGAINST, and it wins: `focusedRec()` answers "WHICH PANEL", and over twenty callers ask exactly that
  //   to ACT on a panel -- Next, Back, Pause, Switch module, bigger, the unplaced swap (`showUnplaced`
  //   needs a slot), the cat, view.js's brief, the placed bar's Switch button (files other agents hold).
  //   A piece is not a panel: it has no state row, no instance, no `<type>/next`. Returning it from
  //   `focusedRec()` would hand all of them a record they would half-understand; returning null would
  //   silently change each of them at once, in files this change does not own. So `focusedRec()` keeps
  //   meaning "the panel", and the places that DESCRIBE the selection (the bar's lit chip, the menu's
  //   subject) or must not act on a panel while a piece is selected read this instead (kiosk.js).
  // =================================================================================================
  function pieceTarget(id) {
    if (!isPieceId(id)) return null;
    const stop = roomStops().find((s) => s.id === id);
    if (!stop) return null;
    const key = id.slice(ROOM_PIECE_PREFIX.length);
    let targets = [];
    try { targets = roomTargets() || []; } catch (err) { console.error('arrangement: a piece\'s options', err); targets = []; }
    const objId = key.startsWith('o:') ? key.slice(2).replace(/~\d+$/, '') : null;
    const own = objId ? targets.find((t) => !t.whole && t.id === objId) || null : null;
    const room = targets.find((t) => t.whole) || null;
    // A stop that is not an object (a book, a way back) is named by its own words, as the room draws them.
    const said = (el) => String(el?.getAttribute?.('aria-label') || el?.title || el?.textContent || '').trim();
    const label = own ? String(own.label || own.id) : (said(stop.el) || (room ? room.label : 'The room'));
    return {
      kind: 'piece', id, label, el: stop.el, rec: roomEditRec(),
      target: own || room, whole: !own, objectId: own ? own.id : null,
    };
  }
  function focusedTarget() {
    const piece = pieceTarget(ringFocusId());
    if (piece) return piece;
    const rec = focusedRec();
    return rec ? { kind: 'panel', id: rec.id, label: rec.title || rec.type, el: rec.el || null, rec } : null;
  }
  /** While the room's own options are still loading (Home's Room rows, the dashboards a piece can open):
   *  a promise that settles when they are in; null when there is nothing to wait for. */
  function roomTargetsPending() {
    const waits = [roomRowsLoading, dashLoading].filter(Boolean);
    return waits.length ? Promise.allSettled(waits).then(() => true) : null;
  }

  // ---- recovery's hands. The ladder that decides when to use them (kiosk.js `recoveryStep`) stays
  // in the shell: it cannot live inside the thing it may have to replace.
  const swappedBack = new Map();          // module id -> the def it replaced

  function recFor(id) {
    if (stageRec?.id === id) return stageRec;
    return slotRecs.find((r) => r.id === id) || placedRecs.find((r) => r.id === id) || null;
  }

  // Put a fresh record where the old one was: the stage, a slot, or (Stage R) a placed module.
  // Its box is named again too (2026-12-27): the name stayed the first module's, so help described a panel that was no longer
  // there, and a panel switched away from Overlays still could not be pressed.
  function replaceRec(id, fresh) {
    const meta = placedMeta.get(id);
    (meta?.wrap || fresh?.el?.closest?.('.k-cell'))?.setAttribute('data-kind', fresh.type);
    if (meta) { meta.wrap.style.pointerEvents = passes(fresh.type) ? 'none' : 'auto'; pressThrough(fresh.el, fresh.type); }
    if (stageRec?.id === id) { stageRec = fresh; return; }
    for (const list of [slotRecs, placedRecs]) {
      const at = list.findIndex((r) => r.id === id);
      if (at >= 0) { list[at] = fresh; return; }
    }
  }

  async function remountPanel(id) {
    const rec = recFor(id);
    if (!rec) return false;
    const def = profile.modules.find((m) => m.id === id) || { id, type: rec.type };
    const host = rec.el;
    destroyRec(rec);
    host.innerHTML = '';
    const fresh = watchRec(await mountInstance(def, host));
    replaceRec(id, fresh);
    return true;
  }

  // `stateKey` (optional, 2026-10-13, stalled playback - playback_stall.js): the row the stand-in reads and writes, so a
  // photos panel standing in for a stuck video never writes its settings into the video's row. Left out, it is exactly
  // what recovery has always mounted.
  async function swapPanel(id, toType, { stateKey = null } = {}) {
    const rec = recFor(id);
    if (!rec || !toType) return false;
    const host = rec.el;
    // Remembered so the panel can come BACK. A module that recovers should get its slot
    // again without anybody driving there, and without this the swap is permanent.
    swappedBack.set(id, { id, type: rec.type });
    health().forget(id);
    destroyRec(rec);
    host.innerHTML = '';
    const fresh = watchRec(await mountInstance({ id, type: toType, ...(stateKey ? { stateKey } : {}) }, host));
    replaceRec(id, fresh);
    return true;
  }

  // =================================================================================================
  // *** "SWITCH MODULE" (2026-10-02). *** Mike: "modules on a dashboard should be as hot swappable as
  // possible. Maybe a switch module button on the transport bar for the selected module."
  //
  // A panel switched to another type KEEPS ITS INSTANCE ID: its place (slot, placement, layer), its chip,
  // its focus, its doors - everything that is about WHERE it is. What changes is the type, and the ROW its
  // settings live in: `<id>--<type>` (`stateKey`, read by both mounting hosts). So, argued:
  //   * THE NEW TYPE STARTS FRESH: a clock does not inherit a photo slideshow's keys from a shared row.
  //   * THE OLD ONE IS KEPT: switching back to the original type reads the panel's own row again, and
  //     back to a type it was switched to before reads that type's row - everything as it was left.
  //     AGAINST: rows that are never cleaned up, one per type a panel was ever switched to. They are
  //     small, and losing somebody's settings because they tried another module for a minute is worse.
  //   * IT IS REMEMBERED, on the dashboard's own settings doc (`panelSwitches: { id: type }`), and
  //     applied whenever the arrangement is given its modules (`setProfile`). FOR: "hot swappable" means
  //     the TV keeps showing what it was switched to; a switch that undoes itself at the next restart is a
  //     control that lies. AGAINST: a stray press changes a saved dashboard for everybody using it -
  //     which is why the list it comes from puts the panel's original module first (kiosk.js), one press.
  //   * NOT RECOVERY'S `swapPanel`, which stays exactly as it was: a temporary fallback that is never
  //     saved, and comes back by itself.
  // =================================================================================================
  // *** KEPT UNTIL SAVED (row 2.109, Mike 2026-10-18). *** "Should a dashboard remember a switch at all?" Mike: "There
  // should be an option to save/update the dashboard, as well as save as. Maybe buttons/dropdown on the transport bar."
  // So a switch is no longer written the moment it is made: it is held here (`unsaved`: panel id -> the type it shows,
  // '' = back to its own module), shown at once, and written to `panelSwitches` only by "Save this dashboard"
  // (`saveSwitches`); "Put it back as it was" (`revertSwitches`) undoes them; a reload without saving shows the dashboard
  // as last saved. The kiosk's bar says when there is something to save (kiosk.js `paintSave`).
  const unsaved = new Map();
  const switchKey = (id, type) => `${id}--${type}`.slice(0, 64);
  function readSwitches() {
    let sw = null;
    try { sw = settings?.get?.()?.[PANEL_SWITCHES_KEY]; } catch { sw = null; }
    return sw && typeof sw === 'object' && !Array.isArray(sw) ? sw : {};
  }
  // The saved switches with the unsaved ones over them: what the dashboard shows now.
  function effectiveSwitches() {
    const sw = { ...readSwitches() };
    for (const [id, t] of unsaved) { if (t) sw[id] = t; else delete sw[id]; }
    return sw;
  }
  function withSwitches(p) {
    if (!p || !Array.isArray(p.modules)) return p;
    const sw = effectiveSwitches();
    if (!Object.keys(sw).length) return p;
    let changed = false;
    const modules = p.modules.map((m) => {
      const t = m && sw[m.id];
      if (!m || typeof t !== 'string' || !t || t === m.type || !getManifest(t)) return m;
      changed = true;
      return { ...m, type: t, switchedFrom: m.type, stateKey: switchKey(m.id, t) };
    });
    return changed ? { ...p, modules } : p;
  }
  async function switchPanel(id, toType) {
    const rec = recFor(id);
    const def = profile?.modules?.find((m) => m.id === id);
    if (!rec || !def || !toType) return false;
    if (toType === rec.type) return true;
    const base = def.switchedFrom || def.type;
    // An unknown type is refused before anything is torn down (back to what it was is always allowed:
    // it was mounted here before).
    if (toType !== base && !getManifest(toType)) return false;
    const next = toType === base
      ? (() => { const { switchedFrom, stateKey, ...rest } = def; void switchedFrom; void stateKey; return { ...rest, type: base }; })()
      : { ...def, type: toType, switchedFrom: base, stateKey: switchKey(id, toType) };
    const host = rec.el;
    try { health()?.forget?.(id); } catch { /* not load-bearing */ }
    destroyRec(rec);
    host.innerHTML = '';
    let fresh = null;
    try {
      fresh = watchRec(await mountInstance(next, host));
    } catch (err) {
      // The new module would not start: the panel goes back to what it was, so nobody is left with a
      // dead box. (The old one started before; if it now will not either, that is recovery's to handle.)
      console.error(`arrangement: switching to ${toType} failed`, err);
      host.innerHTML = '';
      replaceRec(id, watchRec(await mountInstance(def, host)));
      renderMods();
      return false;
    }
    replaceRec(id, fresh);
    profile = { ...profile, modules: profile.modules.map((m) => (m.id === id ? next : m)) };
    stageDefs = stageDefs.map((d) => (d.id === id ? next : d));
    // Held until saved (above): unsaved when it differs from what the dashboard has saved for this panel.
    const savedType = readSwitches()[id] || base;
    if (toType === savedType) unsaved.delete(id); else unsaved.set(id, toType === base ? '' : toType);
    const fid = ringFocusId();
    if (fid) paintFocus(fid);
    renderMods();
    roomOpened();
    return true;
  }
  /** What panel `id` is SAVED as: its saved switch, else its own module (row 2.109; quick swap's home). */
  const savedTypeOf = (id) => { const d = profile?.modules?.find((m) => m.id === id); return d ? (readSwitches()[id] || d.switchedFrom || d.type) : null; };
  /** The panels switched since the dashboard was last saved (row 2.109). */
  const unsavedSwitches = () => [...unsaved.keys()];
  /** "Save this dashboard": the switches made since, written to the dashboard's own settings (`panelSwitches`). */
  function saveSwitches() {
    if (!unsaved.size) return false;
    try { settings?.set?.({ [PANEL_SWITCHES_KEY]: effectiveSwitches() }); } catch (err) { console.error('arrangement: saving the switches', err); return false; }
    unsaved.clear();
    renderMods();
    return true;
  }
  /** "Put it back as it was": every panel switched since the last save goes back to what is saved for it. */
  async function revertSwitches() {
    const ids = [...unsaved.keys()];
    const saved = readSwitches();
    for (const id of ids) {
      const def = profile?.modules?.find((m) => m.id === id);
      if (!def) { unsaved.delete(id); continue; }
      try { await switchPanel(id, saved[id] || def.switchedFrom || def.type); } catch (err) { console.error('arrangement: putting a switch back', err); }
      unsaved.delete(id);
    }
    renderMods();
    return ids.length;
  }
  /** What a panel was before it was switched (its original type), or its own type. */
  const baseTypeOf = (id) => { const d = profile?.modules?.find((m) => m.id === id); return d ? (d.switchedFrom || d.type) : null; };

  // *** REPLACE ONE SLOT'S MODULE WITH ANOTHER INSTANCE (Home's edit flow, 2026-10-02). *** Not a switch:
  // the slot gets a DIFFERENT instance (its own id and row), and the arrangement's module list and layout
  // say so - the shape the Home page's editor saves. Its caller saves the dashboard; this only mounts.
  async function replaceSlot(oldId, def) {
    const at = slotRecs.findIndex((r) => r.id === oldId);
    if (at < 0 || !def?.id) return false;
    const host = slotRecs[at].el;
    try { health()?.forget?.(oldId); } catch { /* not load-bearing */ }
    destroyRec(slotRecs[at]);
    host.innerHTML = '';
    profile = { ...profile, modules: [...profile.modules.filter((m) => m.id !== oldId), { ...def }] };
    if (layout) layout = { ...layout, slots: layout.slots.map((s) => (s === oldId ? def.id : s)),
      ...(layout.tabs ? { tabs: layout.tabs.map((g) => g.map((x) => (x === oldId ? def.id : x))) } : {}) };
    slotRecs[at] = watchRec(await mountInstance(def, host));
    renderMods();
    roomOpened();
    return true;
  }

  // ---- MAKE A PANEL BIGGER (the header above PROMOTE_CSS_ID) ---------------------------------------
  let promoted = null;                      // the id filling this dashboard, or null
  let promoteTop = null;                    // the id the SHELL has taken further up (its corner says "smaller")
  // The box a panel's corner sits on, and whether it can fill the dashboard in place.
  function promoteBox(id) {
    if (!layout) return stageRec && stageRec.id === id ? { box: stageEl, fills: false } : null;
    const s = slotRecs.find((r) => r.id === id);
    if (s) { const cell = s.el?.closest?.('.k-cell'); return cell ? { box: cell, fills: true } : null; }
    const m = placedMeta.get(id);
    if (m && placedRecs.some((r) => r.id === id)) return { box: m.wrap, fills: m.where === 'flat' };
    return null;
  }
  // (2026-11-26) A SEE-THROUGH PANEL KEEPS THE OTHERS IN VIEW WHEN IT IS MADE BIGGER. Mike: "Panels behind did you know
  // should be visible when it is set to a see through background", then, asked whether every see-through panel should:
  // "Yes." So while the panel's background is clear or veil (its own "Panel backgrounds" row first, then the
  // dashboard's or the screen's), the others stay where they are behind it; on a solid one they step aside. A module
  // can still say `bigHidesBehind` in its manifest to have them step aside (none does today). Read again on each
  // renderMods, so a background changed while it is bigger is followed.
  function syncShowsBehind() {
    const pb = promoted ? promoteBox(promoted) : null;
    let on = false;
    try {
      const box = pb?.box;
      const kind = box?.getAttribute?.('data-kind') || box?.querySelector?.('[data-kind]')?.getAttribute('data-kind') || '';
      if (box && !(kind && getManifest(kind)?.bigHidesBehind)) {
        const surface = box.querySelector?.('.k-mod[data-panel-surface]')?.dataset.panelSurface
          || box.closest?.('[data-panel-surface]')?.dataset.panelSurface || '';
        on = surface === 'clear' || surface === 'veil';
      }
    } catch { on = false; }
    if (on) kioskEl.dataset.showsBehind = '1'; else delete kioskEl.dataset.showsBehind;
  }
  function unmarkPromoted() {
    if (!promoted) return;
    const pb = promoteBox(promoted);
    if (pb) delete pb.box.dataset.promoted;
    delete kioskEl.dataset.promotedPanel;
    delete kioskEl.dataset.showsBehind;
    const rec = recFor(promoted);
    promoted = null;
    syncRingAlone();   // fullscreen border: the others are back, so "which panel" is a question again
    if (settleLater) settleSizes();
    try { rec?.instance?.onResize?.(); } catch { /* not load-bearing */ }
  }
  /** Fill this dashboard with panel `id`. `{ level: 'dashboard' }` if it now does; `{ level: 'top' }` when
   *  it already fills it (or cannot in place -- a room's module), so the shell takes the next level up;
   *  null when `id` is not a panel here. */
  function promote(id) {
    const pb = promoteBox(id);
    if (!pb) return null;
    if (!pb.fills || promoted === id) return { level: 'top', id };
    unmarkPromoted();
    promoted = id;
    pb.box.dataset.promoted = '1';
    kioskEl.dataset.promotedPanel = id;
    syncShowsBehind();
    syncRingAlone();   // fullscreen border
    try { recFor(id)?.instance?.onResize?.(); } catch { /* not load-bearing */ }
    renderMods();
    return { level: 'dashboard', id };
  }
  /** One level down, at this dashboard: true if a panel stopped filling it. */
  function demote() {
    if (!promoted) return false;
    unmarkPromoted();
    renderMods();
    return true;
  }
  /** The shell's level above this one: the panel it took up (its corner then reads "smaller"), or null. */
  function setPromoteTop(id) {
    promoteTop = id || null;
    syncRingAlone();   // fullscreen border: at the screen level the overlays step aside too
    clockPlace?.sync();
    try { ensureCorners(); } catch { /* not load-bearing */ }
  }
  // The room's own ✎ corner (edit mode on the dashboard's room, ROOM_PANEL_ID): bottom right of the room,
  // shown on hover or focus as a panel's is. Only while the scene is a mounted room.
  function ensureRoomCorner() {
    if (!corners || typeof document === 'undefined' || !roomHost) return;
    let e = roomHost.querySelector(':scope > .k-editc');
    if (!editCornerOn() || !roomEditRec()) { e?.remove(); return; }
    if (!e) {
      ensureEditCss(document);
      e = document.createElement('button');
      e.type = 'button';
      e.className = 'k-editc';
      e.textContent = '✎';
      e.dataset.for = ROOM_PANEL_ID;
      e.addEventListener('click', (ev) => {
        ev.stopPropagation();
        try { bus?.publish?.(EDIT_PANEL_TOPIC, { id: ROOM_PANEL_ID, from: 'corner' }); } catch (err) { console.error('arrangement: edit the room', err); }
      });
      roomHost.append(e);
    }
    const editing = editMode?.active()?.id === ROOM_PANEL_ID;
    const say = editing ? 'Stop editing the room' : 'Edit the room: press a piece of furniture, or the walls, to see its options';
    e.setAttribute('aria-label', say);
    e.setAttribute('aria-pressed', String(editing));
    e.title = say;
  }
  function ensureCorners() {
    if (!corners || typeof document === 'undefined') return;
    try { ensureRoomCorner(); } catch (err) { console.error('arrangement: the room corner', err); }
    const want = layout ? [...slotRecs, ...placedRecs] : [stageRec].filter(Boolean);
    if (!want.length) return;
    ensurePromoteCss();
    for (const r of want) {
      const pb = promoteBox(r.id);
      // A module in a room keeps the room's own close-up (see the header): no corner.
      if (!pb || (layout && !pb.fills)) continue;
      let b = pb.box.querySelector(':scope > .k-promote');
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.className = 'k-promote';
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const topic = b.dataset.down === '1' ? SHELL_DEMOTE : SHELL_PROMOTE;
          try { bus?.publish?.(topic, { id: b.dataset.for, from: 'corner' }); } catch (err) { console.error('arrangement: promote', err); }
        });
        pb.box.append(b);
      }
      // ⤡ on a panel made bigger AT ANY LEVEL (filling its dashboard, or the screen): see "THE WAY BACK" above.
      const down = promoteTop === r.id || promoted === r.id;
      const t = r.title || r.type;
      b.dataset.for = r.id;
      if (down) b.dataset.down = '1'; else delete b.dataset.down;
      b.textContent = down ? '⤡' : '⤢';
      const say = down ? `Make ${t} smaller` : `Make ${t} bigger`;
      b.setAttribute('aria-label', say);
      b.title = say;
      // The panel's quick swap (kiosk.js QUICK SWAP; the pairs are on the dashboard's own settings).
      const partner = settings?.get?.()?.quickSwaps?.[r.id];
      let w = pb.box.querySelector(':scope > .k-swapc');
      if (typeof partner !== 'string' || !partner) { w?.remove(); delete pb.box.dataset.hasSwap; }
      else {
        if (!w) {
          w = document.createElement('button');
          w.type = 'button';
          w.className = 'k-swapc';
          w.addEventListener('click', (ev) => {
            ev.stopPropagation();
            try { bus?.publish?.(QUICK_SWAP_TOPIC, { id: w.dataset.for, from: 'corner' }); } catch (err) { console.error('arrangement: swap', err); }
          });
          pb.box.append(w);
          pb.box.dataset.hasSwap = '';
        }
        const other = r.type === partner ? savedTypeOf(r.id) : partner, m = getManifest(other);
        w.dataset.for = r.id;
        w.textContent = m?.swapIcon || '⇄';
        w.title = `Show ${m?.title || other} here`;
        w.setAttribute('aria-label', w.title);
      }
      // THE ✎ CORNER (2026-10-02, edit_mode.js): beside ⤢, shown when it is; pressing it edits this panel
      // (or stops). It SAYS what was pressed on the bus, so the corner, a menu row and a switch are one press.
      let e = pb.box.querySelector(':scope > .k-editc');
      if (!editCornerOn()) { e?.remove(); pb.box.querySelector(':scope > .k-barc')?.remove(); continue; }
      if (!e) {
        ensureEditCss(document);
        e = document.createElement('button');
        e.type = 'button';
        e.className = 'k-editc';
        e.textContent = '✎';
        e.addEventListener('click', (ev) => {
          ev.stopPropagation();
          try { bus?.publish?.(EDIT_PANEL_TOPIC, { id: e.dataset.for, from: 'corner' }); } catch (err) { console.error('arrangement: edit', err); }
        });
        pb.box.append(e);
      }
      e.dataset.for = r.id;
      const editing = editMode?.active()?.id === r.id;
      const sayE = editing ? `Stop editing ${t}` : `Edit ${t}: press a thing in it to see its options`;
      e.setAttribute('aria-label', sayE);
      e.setAttribute('aria-pressed', String(editing));
      e.title = sayE;
      // THE BAR'S CORNER BUTTON (row 2.171; Mike, 2026-11-02: "Maybe show/hide transport bar should have a button by
      // edit/promote."). Beside ✎, shown when the corner is: the same press as the bar's own "▾ Hide" and the T key
      // (bar_toggle.js `system/bar-toggle`), so its quiet period and every way back are the same. Only where the ✎ is.
      let h = pb.box.querySelector(':scope > .k-barc');
      if (!h) {
        h = document.createElement('button');
        h.type = 'button';
        h.className = 'k-barc';
        h.textContent = '▾';
        const sayH = 'Hide or show the bar (the T key does the same)';
        h.setAttribute('aria-label', sayH);
        h.title = sayH;
        h.addEventListener('click', (ev) => {
          ev.stopPropagation();
          try { bus?.publish?.('system/bar-toggle', { from: 'corner' }); } catch (err) { console.error('arrangement: bar', err); }
        });
        pb.box.append(h);
      }
    }
  }

  // ---- EDIT MODE (edit_mode.js) ----------------------------------------------------------------------
  // One panel of this dashboard at a time. Built only where there is a page to draw on, and only for a
  // dashboard that draws corners (a NESTED one is pressed as one thing: going in is how its panels are
  // edited, as it is how they are reached).
  const editCornerOn = () => { try { return editSettingsFrom(settings?.get?.() || {}).corner; } catch { return true; } };
  const editPanels = () => [...(layout ? [...slotRecs, ...placedRecs] : [stageRec]), ...hudRecs(), roomEditRec(), backgroundEditRec()].filter(Boolean);
  // *** THE MIRROR AND THE CORNER CLOCK, EDITED IN PLACE (Edit step 4, 2026-11-26; Mike: "It's supposed to be so you can
  // move the objects around"). *** The camera and the clock that no slot holds sit in a corner of the screen (`partition`).
  // In Edit they are two more things to choose (while the background is being edited, a press on one; the one editor's
  // list): a Move grip drags either to the corner nearest where it is let go, the mirror's size handle steps through its
  // sizes, and the keys do both (an arrow: the corner that way; + and -: the mirror's size). Written where the bar's
  // corner keys write them (`patchMirror`, `patchClock`). Not while the mirror is hidden or the clock is off.
  function hudOf(id) {
    if (!id || !kioskEl) return null;
    if (cameraRec && cameraRec.id === id && mirrorEl && !mirrorEl.hidden) return { rec: cameraRec, el: mirrorEl, kind: 'mirror' };
    if (clockRec && clockRec.id === id && clockEl && !clockEl.hidden && kioskEl.dataset.clockCorner !== 'off') return { rec: clockRec, el: clockEl, kind: 'clock' };
    return null;
  }
  function hudRecs() { return [cameraRec, clockRec].filter((r) => r && hudOf(r.id)); }
  const hudCorner = (kind) => (kind === 'mirror' ? kioskEl.dataset.mirrorCorner : kioskEl.dataset.clockCorner) || '';
  function setHudCorner(kind, corner) {
    if (!/^[tb][lr]$/.test(corner || '') || corner === hudCorner(kind)) return false;
    if (kind === 'mirror') patchMirror({ corner }); else patchClock({ corner });
    return true;
  }
  // *** THE BACKGROUND, EDITED LIKE A MODULE (B1, 2026-11-26; Mike: "The backgrounds should really be just another type of
  // module"). *** One more thing edit mode edits, beside the panels and the room: its box is the stage (behind and around
  // every panel), its one target the whole of it, its card the slot's choice (the theme's scene, or plain) and then the
  // settings of what is in it, as the host words them (kiosk.js: how the scene moves, the village's look and people).
  // Only on an arranged dashboard (the slot is saved with the layout) whose scene is not a room (the room is edited as
  // itself, ROOM_PANEL_ID; B3 puts it in this slot).
  let bgRec = null;
  function backgroundEditRec() {
    if (typeof background !== 'function' || !layout || !stageEl || isRoomScene(layout.scene)) { bgRec = null; return null; }
    let d = null;
    try { d = background(); } catch (err) { console.error('arrangement: the background', err); d = null; }
    if (!d) { bgRec = null; return null; }
    const title = String(d.title || 'Background');
    if (bgRec && bgRec.title === title) { bgRec.desc = d; return bgRec; }
    const rec = {
      id: BACKGROUND_PANEL_ID, type: 'background', title, el: stageEl, desc: d,
      // A panel in front of it is not it: a press there goes on to the panel's own edit (BACKGROUND PRESSES below).
      passThrough: '.k-cell, .k-pcell',
      // The host's rows read afresh on each choice: they depend on what is in the slot now.
      instance: { editTargets: () => { try { const now = background(); if (now) rec.desc = now; } catch { /* the last rows */ } return [backgroundTarget(rec)]; } },
      // No state row of its own: the slot is the layout's, the rest the host's.
      state: { get: () => ({}), set: () => {} },
    };
    bgRec = rec;
    return rec;
  }
  // Its rows are the host's (kiosk.js backgroundInfo): first what is in the slot (BACKGROUND_KEY: Home's one list of
  // backdrops -- a still theme, a moving one, a room, a 3D room; home_profile.js sceneChoices), then what is in it has to
  // tune. The slot IS the layout's `scene` (none: the theme's own backdrop), so nothing new is stored.
  function backgroundTarget(rec) {
    const d = rec.desc || {};
    const fields = (() => { try { return Array.isArray(d.fields) ? d.fields : []; } catch { return []; } })();
    return {
      id: 'background', whole: true, label: bgTitle(rec), el: stageEl,
      help: d.help || 'What is behind every panel on this dashboard.',
      fields,
      values: () => { try { return d.values?.() || {}; } catch { return {}; } },
      set: (patch = {}) => {
        const p = { ...(patch || {}) };
        try { d.set?.(p); } catch (err) { console.error('arrangement: a background setting', err); }
        // What is in the slot decides the rows: drawn again once the host has done it.
        if (BACKGROUND_KEY in p) reselectBackground();
      },
    };
  }
  const bgTitle = (rec) => rec?.title || 'Background';
  // The card is drawn again when the slot changes (its rows depend on what is in it).
  const reselectBackground = () => setTimeout(() => {
    try { if (editMode?.active?.()?.id === BACKGROUND_PANEL_ID) editMode.select(null); } catch { /* gone */ }
  }, 0);

  // ---- THE DASHBOARD'S ROOM, EDITED IN PLACE (2026-10-02) ---------------------------------------------
  // Mike: "click on a button or piece of furniture or whatever else and have access to any options for it."
  // A dashboard whose scene is a room (Design's 2D room, or room3d.js) offers the ROOM as one more thing to
  // edit, beside its panels: `ROOM_PANEL_ID`, with its own ✎ corner (bottom right of the room, on hover) and
  // the same verb (`shell/edit-panel { id: 'scene:room' }`). While it is being edited:
  //   * a press on a piece of furniture CHOOSES it and never opens its door; its option is the one the map
  //     editor's Opens window already edits -- which dashboard it opens (room_doors.js `withDoor`), applied
  //     in place (`applyPlaced`, no rebuild) and saved where the editor saves it (`layoutStore`);
  //   * a press on the walls or the floor chooses the room itself: Home's Room rows (home_profile.js
  //     SCENE_ROWS -- shape, walls, floor, light, window; a 3D room's drift and depth), written the way
  //     Home writes them (`setRoomRow`). A row change IS a new room, so the room is drawn again and the
  //     modules in it are moved into the new one (re-parented, never remounted);
  //   * a module sitting in the room is not the room: a press on it reaches it (`passThrough`).
  // Its colours are NOT rows (nothing anywhere sets them yet), so none is offered here.
  // *** ITS FURNITURE, REARRANGED (row 2.110 step 1, 2026-10-21; room_edits.js argues it). *** A piece of furniture, the
  // cat or a brick build also has Left or right, Nearer or further (Higher or lower, on the wall), Size and Facing, and
  // two buttons, Take it out and Undo; the room itself has "Add a piece". Every change is saved at once, as Town's
  // Rearrange saves, and Undo steps back through this screen's changes (ROOM_UNDO_MAX). A 2D room only: a 3D room keeps
  // its furniture in another list (room3d.js), not built yet.
  let roomRec = null;                      // { rec, scene }: rebuilt when the room is drawn again
  let roomRowsLib = null;                   // home_profile.js, loaded the first time the room is edited
  let roomEditsLib = null;                  // room_edits.js, with it (row 2.110)
  const roomUndo = [];                      // the room's scenes before each furniture change, newest last
  let roomRowsLoading = null;
  let dashChoices = null;                   // [{ id, name }] for "Opens", fetched the first time
  let dashLoading = null;
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const is3dScene = (s) => !!s && s.kind === 'room3d';
  /** The layout as SAVED when the host says, else the one mounted (both include the scene as drawn). */
  function roomBase() {
    let raw = null;
    try { raw = layoutStore?.get?.() || null; } catch { raw = null; }
    if (raw && raw.scene && layout && layout.scene && raw.scene.kind === layout.scene.kind) return clone(raw);
    return layout ? clone(layout) : null;
  }
  // `keep`: the thing to choose again (row 2.110: what was chosen BEFORE the room was drawn again -- drawing it again
  // re-enters edit mode on the room itself, so reading the choice afterwards would lose the piece being moved).
  const reselectRoom = (keep) => {
    const a = editMode?.active();
    if (a && a.id === ROOM_PANEL_ID) { try { editMode.select(keep !== undefined ? keep : a.target); } catch { /* gone */ } }
  };
  const chosenInRoom = () => { try { const a = editMode?.active(); return a && a.id === ROOM_PANEL_ID ? a.target : undefined; } catch { return undefined; } };
  function loadRoomRows() {
    if (roomRowsLib || roomRowsLoading) return;
    // (row 2.110: and the furniture's own rows, room_edits.js, with them.)
    roomRowsLoading = Promise.all([import('./home_profile.js'), import('./room_edits.js')])
      .then(([m, e]) => { roomRowsLib = m; roomEditsLib = e; reselectRoom(); })
      .catch((err) => { console.error('arrangement: room rows', err); })
      .finally(() => { roomRowsLoading = null; });
  }
  function loadDashChoices() {
    if (dashChoices || dashLoading || typeof listDashboards !== 'function') return;
    dashLoading = Promise.resolve().then(() => listDashboards()).then((list) => {
      dashChoices = (Array.isArray(list) ? list : []).filter((d) => d && d.id).map((d) => ({ id: String(d.id), name: String(d.name || d.id) }));
      reselectRoom();
    }).catch(() => { dashChoices = null; }).finally(() => { dashLoading = null; });
  }
  /** What a room object opens, as a settings field: Nothing, or one of the person's other dashboards. */
  function opensField(current) {
    const here = (() => { try { return profileId() || null; } catch { return null; } })();
    const opts = [{ value: '', label: 'Nothing' }];
    for (const d of dashChoices || []) if (d.id !== here) opts.push({ value: d.id, label: d.name });
    if (current && !opts.some((o) => o.value === current)) opts.push({ value: current, label: current });
    return { key: 'opens', label: 'Opens', kind: 'choice', default: '', level: 'essential', options: opts };
  }
  /** A changed room scene, applied and saved. Doors move in place; anything else redraws the room. */
  async function writeRoomScene(scene) {
    const base = roomBase();
    if (!base || !scene) return false;
    const was = chosenInRoom();
    const next = { ...base, scene };
    let r = null;
    try { r = await applyPlaced(next); } catch (err) { console.error('arrangement: room', err); r = null; }
    if (!r || !r.applied) await redrawRoom(next);
    // (The base too: the screen was waited on, and the doc may have changed meanwhile -- see `layoutStore`.)
    try { layoutStore?.save?.(next, base); } catch (err) { console.error('arrangement: saving the room', err); }
    reselectRoom(was);
    return true;
  }
  /**
   * A layout saved ELSEWHERE -- another device, or a merge after this screen's own write was refused as stale
   * (2026-10-04, doc_merge.js) -- brought onto the screen the least disruptive way this screen's own edits
   * already use: a placement or a door in place (`applyPlaced`); a change to the room's scene alone (a look, a
   * Room row) by drawing the room again with its modules moved across (`redrawRoom`, as `writeRoomScene`
   * does), then any placement with it. Anything else is refused (`applied: false`) and the caller rebuilds.
   * `prev` is the layout as SAVED before (the mounted slots may differ from it on purpose, see `applyPlaced`).
   * Nothing is saved: the change came from the doc.
   */
  async function applySaved(prev, next) {
    if (!layout || !profile) return { applied: false, reason: 'not mounted' };
    const a = prev || null, b = next || null;
    const kind = classifyLayoutChange(a, b);
    if (kind === 'none') return { applied: true, how: 'none' };
    if (kind === 'placement') {
      let r = null;
      try { r = await applyPlaced(b); } catch (err) { console.error('arrangement: a saved placement', err); r = null; }
      if (!r || !r.applied) return { applied: false, reason: 'placement refused' };
      reselectRoom();
      return { applied: true, how: 'placement' };
    }
    // The room's scene alone (same kind of room, everything beside the scene and the placement the same).
    const sa = a && a.scene, sb = b && b.scene;
    if (!isRoomScene(sa) || !isRoomScene(sb) || sa.kind !== sb.kind || !isRoomScene(layout.scene)) {
      return { applied: false, reason: 'grid' };
    }
    const { scene: _sa, placed: _pa, ...ra } = a;      // eslint-disable-line no-unused-vars
    const { scene: _sb, placed: _pb, ...rb } = b;      // eslint-disable-line no-unused-vars
    if (JSON.stringify(ra) !== JSON.stringify(rb)) return { applied: false, reason: 'grid' };
    let drawn = false;
    try { drawn = await redrawRoom(b); } catch (err) { console.error('arrangement: a saved room', err); drawn = false; }
    if (!drawn) return { applied: false, reason: 'room' };
    try { await applyPlaced(b); } catch (err) { console.error('arrangement: a saved placement', err); }
    reselectRoom();
    return { applied: true, how: 'room' };
  }
  /**
   * The room drawn again from a new scene (a Room row changed), and every module placed in it MOVED into the
   * new one: their boxes are re-parented, never remounted.
   * (2026-10-02, Mike's list 09-30 ~row 1325: "Changing a Room row reloads a video sitting in the room.") The
   * OLD room now stays in the page, its modules still in it, until the new one is drawn beside it; each box is
   * then moved from one place in the page to the other (`moveKeeping`), never taken out, so an embedded video
   * carries on. Only then does the old room go. (Before, the boxes were taken out first and put back after,
   * and an iframe taken out of the page reloads.) The two rooms overlap for the one step between, in the same
   * layer, the new one on top.
   */
  async function redrawRoom(nextRaw) {
    if (!layout || !profile) return false;
    const r = resolveLayout(nextRaw, profile.modules, { spareOk });
    if (!r || !isRoomScene(r.scene)) return false;
    const oldScene = roomScene, oldHost = roomHost;
    wall.off();
    delete kioskEl?.dataset.placeBehind;       // the next room says its own
    dropPieceSubs();
    detachRoomDrive();                      // the new room registers its own objects as it mounts (row 2.62 step 4)
    roomScene = null; roomFree = null; roomHost = null;
    layout = { ...layout, scene: r.scene };
    try {
      await mountRoom();
      for (const [id, m] of placedMeta) {
        if (m.where === 'flat') continue;
        // A new room that would not draw leaves `roomScene` null: the box goes flat on the scene layer, as at a boot.
        const { el, where } = containerFor(m.entry);
        moveKeeping(el, m.wrap);
        styleWrap(m.wrap, m.entry, where);
        m.where = where;
        try { placedRecs.find((x) => x.id === id)?.instance?.onResize?.(); } catch { /* not load-bearing */ }
      }
    } finally {
      if (typeof roomScene?.things !== 'function') roomThings?.sync(null);      // a 3D room, or none: nothing holds them now
      // The old room goes whatever happened above, so the screen is not left showing two rooms.
      try { oldScene?.destroy(); } catch { /* already gone */ }
      try { if (oldHost && oldHost !== roomHost) oldHost.remove(); } catch { /* already gone */ }
    }
    showSpots();
    renderMods();
    return true;
  }
  function roomEditRec() {
    if (!roomScene || !roomHost || !layout || !isRoomScene(layout.scene)) { roomRec = null; return null; }
    if (roomRec && roomRec.scene === roomScene) return roomRec.rec;
    const three = is3dScene(layout.scene);
    const rec = {
      id: ROOM_PANEL_ID, type: three ? 'room3d' : 'room-scene', title: three ? '3D room' : 'Room',
      // (A panel in a spot is not passed: while the room is edited, pressing it chooses the spot. Its own ✎ edits the panel.)
      el: roomHost, passThrough: '.k-pcell:not(.rs-mount[data-spot] *)',
      instance: { editTargets: () => roomTargets() },
      // No state row of its own: every target reads and writes the layout.
      state: { get: () => ({}), set: () => {} },
    };
    roomRec = { rec, scene: roomScene };
    return rec;
  }
  function roomTargets() {
    if (!roomScene) return [];
    loadRoomRows();
    loadDashChoices();
    let objs = [];
    try { objs = roomScene.objectEls?.() || []; } catch { objs = []; }
    // A piece built from Nimrod bricks (brick_builds.js) also gets its Look and "Open its bricks" -- the rows the
    // room MODULE's own pieces have (modules/room.js builtTarget), in 2D and 3D alike. Here the Look is saved on
    // the piece's recipe item, like its door (room_doors.js withLook), since a dashboard's room has no row of its own.
    const three = is3dScene(layout?.scene);
    const lib = roomRowsLib;
    const ed = three ? null : roomEditsLib;           // furniture rows: a 2D room only (above)
    const recipeNow = () => { try { return sceneRecipe(roomBase()?.scene || null); } catch { return null; } };
    const out = objs.filter((o) => o && o.el).map((o) => {
      const built = !!o.build;
      const piece = ed ? ed.pieceOf(recipeNow(), o.id) : null;
      const arrange = !!piece && ed.isEditablePiece(piece);
      const held = o.thing ? roomThings?.rows(o.id) : null;      // its module's own settings, once it is open
      return {
        id: o.id, label: o.name, el: o.el, also: o.also || [],
        // THE ONE EDITOR'S TRANSFORM SECTION (row 2.145 step 1, 2026-10-31; editor.js): which of the rows below are where
        // it stands, how big it is and which way it is turned, so the editor's inspector shows them first, under
        // "Transform", and the rest under the piece's own settings. Only a piece this file arranges has them.
        // (row 2.145 step 2, 2026-10-31: which way it faces and which wall it hangs on are where it stands too -- Godot's
        // flip is a scale of -1 -- so they join its Transform. "Which wall" is only a row for a wall thing; edit_mode.js
        // keeps only the keys a piece really has.)
        ...(arrange ? { transformKeys: ['x', 'y', 'size', 'rotate', 'facing', 'wall'] } : {}),
        help: arrange ? `${o.name}: where it stands, how big it is, which way it faces, ${built ? 'how it is drawn, ' : ''}and which dashboard it opens when it is pressed, or nothing.`
          : built ? `${o.name}: how it is drawn, and which dashboard it opens when it is pressed, or nothing.`
            : `${o.name}: which dashboard it opens when it is pressed, or nothing.`,
        fields: [...(arrange ? ed.pieceFields(piece, ed.shellOf(recipeNow())) : []), ...(built ? [LOOK_FIELD] : []), ...(held ? held.fields : []),
          opensField((sceneDoors(roomBase()?.scene || null) || {})[o.id] || '')],
        values: () => {
          const scene = roomBase()?.scene || null;
          const v = { opens: (sceneDoors(scene) || {})[o.id] || '' };
          if (built) v.look = (sceneLooks(scene) || {})[o.id] || LOOK_DEFAULT;
          if (arrange) Object.assign(v, ed.pieceValues(ed.pieceOf(sceneRecipe(scene), o.id)));
          if (held) Object.assign(v, held.values());
          return v;
        },
        ...(built || arrange ? { actions: [
          ...(arrange ? [
            { id: 'remove', label: 'Take it out', note: 'Undo puts it back', run: () => { removePiece(o.id); } },
            // (row 2.145) the editor's Duplicate (editor.js maps a part's 'copy' to it); not for the one cat.
            ...(piece?.kind !== 'cat' ? [{ id: 'copy', label: 'Copy it', note: 'A step to the side; Undo takes it away',
              run: () => { copyPiece(o.id); } }] : []),
            { id: 'undo', label: 'Undo', run: () => { undoRoom(); } },
          ] : []),
          ...(built ? builtActions(o.build) : []),
        ] } : {}),
        set: (patch) => {
          if (!patch) return;
          held?.set(patch);
          const base = roomBase();
          if (!base) return;
          let s = base.scene;
          if ('opens' in patch) s = withDoor(s, o.id, patch.opens || null) || s;
          if (built && 'look' in patch) s = withLook(s, o.id, patch.look) || s;
          if (arrange && ['x', 'y', 'size', 'rotate', 'facing', 'wall', 'holds', 'style', 'color'].some((k) => k in patch)) {
            const r = ed.withPieceEdit(sceneRecipe(s), o.id, patch);
            if (r) s = { ...clone(s), recipe: r };
          }
          if (s !== base.scene) { keepUndo(base.scene); writeRoomScene(tidyScene(s)); }
        },
      };
    });
    // The places in the picture that hold a panel (SPOTS, above).
    for (const s of spots()) {
      out.push({ id: s.id, label: s.label, el: s.el, help: `${s.label}: which of this dashboard’s panels shows there.`,
        fields: [spotField(s)], values: () => ({ spot: spots().find((x) => x.id === s.id)?.holds || '' }),
        set: (patch) => { if (patch && 'spot' in patch) putInSpot(s.id, patch.spot); } });
    }
    const lit = signs() ? [...(roomHost?.querySelectorAll('.cs-sign') || [])] : [];      // (none until the stage has loaded)
    if (lit.length) {
      out.push({ id: 'signs', label: 'The scrolling signs', el: lit[0], also: lit.slice(1), help: 'The scrolling signs: the time, the weather, or your own words.',
        fields: signFields(), values: () => signs()?.values || {}, set: (patch) => { if (patch) setSigns(patch); } });
    }
    // The walls and the floor: the room itself, last (it holds everything above).
    const root = roomScene.root || roomHost;
    // Your pictures or a video behind the panels (room_presets.js behindPanels): no walls, floor, or furniture to set.
    const bare = !three && recipeNow()?.backdrop?.kind === 'clear';
    const painted = paint();
    const rows = () => { try { return roomRowsLib ? roomRowsLib.roomRows(roomBase()) : []; } catch { return []; } };
    const fieldRows = bare ? [] : lib ? (three ? lib.ROOM3D_ROWS : lib.ROOM_ROWS) : [];
    // (B3, 2026-11-26) THE ROOM IS WHAT IS IN THE BACKGROUND SLOT: its card starts with the slot's own row (the host's,
    // as the background's card does), so a room can be swapped for a theme's scene, or another room, from here.
    const slot = (() => {
      if (typeof background !== 'function') return null;
      try { const d = background(); const f = (d?.fields || []).find((x) => x && x.key === BACKGROUND_KEY); return f ? { d, f } : null; } catch { return null; }
    })();
    out.push({
      id: 'room', label: bare ? 'The background' : 'The room', el: root, whole: true,
      help: painted ? 'What is behind the panels. It is in front while you edit it.' : bare ? 'What is behind the panels. It is in front while you edit it. Press it to choose which panel shows there.' : three ? 'The room itself: whether the camera drifts, and how deep the room is.'
        : `The room itself: its shape, its walls and floor, its light, and what is out of the window${ed ? '; and a piece of furniture to add' : ''}.`,
      fields: [...(slot ? [slot.f] : []), ...(painted ? painted.fields : []), ...fieldRows.map((row) => ({ key: row.key, label: row.label, kind: 'choice', level: 'essential',
        default: row.options()[0]?.[0], options: row.options().map(([value, label]) => ({ value, label })) })),
      // "Add a piece" (row 2.110): choosing one puts it in the middle of its wall or floor, and chooses it.
      ...(ed && !bare ? [{ key: 'addPiece', label: 'Add a piece', kind: 'choice', adds: true, thumbOf: ed.pieceThumb, level: 'essential', default: '', options: ed.addOptions({ lockOf: lockOfPiece }),
        note: 'it goes in the middle of the wall or the floor, chosen, to move from there' }] : [])],
      values: () => ({ ...(paint()?.values || {}), ...Object.fromEntries(rows().map((x) => [x.key, x.value])), ...(ed && !bare ? { addPiece: '' } : {}),
        ...(slot ? { [BACKGROUND_KEY]: (() => { try { return slot.d.values?.()?.[BACKGROUND_KEY]; } catch { return undefined; } })() } : {}) }),
      ...(ed && !bare ? { actions: [{ id: 'undo', label: 'Undo', run: () => { undoRoom(); } },
        // Step 2 (room_edits.js presetText): the room as a starting room, copied, to go into the site's own rooms.
        { id: 'default', label: 'Copy as the default', note: 'this room, ready to become a starting room', run: () => { copyRoomDefault(); } }],
        // (row 2.145 step 5c) The room as a site default, for an owner's "Save as the site default" in the one editor.
        siteDefault: () => { const scene = roomBase()?.scene || null; return scene && roomEditsLib ? roomEditsLib.presetEntry(sceneRecipe(scene), { preset: scene.preset || '' }) : null; } } : {}),
      set: (patch) => {
        if (!patch) return;
        if (slot && BACKGROUND_KEY in patch) { try { slot.d.set?.({ [BACKGROUND_KEY]: patch[BACKGROUND_KEY] }); } catch (err) { console.error('arrangement: the background', err); } return; }
        if (Object.keys(patch).some((k) => Object.values(BEHIND).includes(k))) { setPaint(patch); return; }
        if (ed && patch.addPiece) { addRoomPiece(patch.addPiece); return; }
        if (!lib) return;
        let L = roomBase();
        for (const [k, v] of Object.entries(patch)) { if (k === 'addPiece') continue; const n = L && lib.setRoomRow(L, k, v); if (n) L = n; }
        if (L && L.scene) writeRoomScene(L.scene);
      },
    });
    return out;
  }
  // ---- the furniture's buttons (row 2.110) ----
  // How many changes Undo can step back through: Town's Rearrange's 30 (modules/town.js `keep`), for the same reason -
  // enough for a session of moving things about, and a few KB of recipes at most.
  const ROOM_UNDO_MAX = 30;
  const say = (text) => { try { notify?.(text); } catch { /* said nothing */ } };
  function keepUndo(scene) {
    if (!scene) return;
    roomUndo.push(clone(scene));
    if (roomUndo.length > ROOM_UNDO_MAX) roomUndo.shift();
  }
  async function undoRoom() {
    const prev = roomUndo.pop();
    if (!prev) { say('Nothing to undo.'); return false; }
    return writeRoomScene(prev);
  }
  async function removePiece(id) {
    const base = roomBase();
    const r = base && roomEditsLib ? roomEditsLib.withoutPiece(sceneRecipe(base.scene), id) : null;
    if (!r) return false;
    keepUndo(base.scene);
    await writeRoomScene({ ...clone(base.scene), recipe: r });
    try { editMode?.select?.('room'); } catch { /* the room is chosen anyway */ }
    return true;
  }
  /** Copy the room as an entry for the site's defaults file, nimrod_defaults.js (row 2.110 step 2, Design's item 42.3). */
  async function copyRoomDefault({ clipboard = (typeof navigator !== 'undefined' ? navigator.clipboard : null) } = {}) {
    const scene = roomBase()?.scene || null;
    const r = scene && roomEditsLib ? sceneRecipe(scene) : null;
    if (!r) return null;
    const text = roomEditsLib.presetText(r, { preset: scene.preset || '', from: profile?.name || '',
      date: new Date().toISOString().slice(0, 10) });
    try {
      if (!clipboard?.writeText) throw new Error('no clipboard');
      await clipboard.writeText(text);
      say('Copied: this room, as a starting room for the site.');
      return text;
    } catch {
      say('This browser would not copy it.');
      return null;
    }
  }
  /** (row 2.145, 2026-11-02) Copy a piece: room_edits.js withPieceCopy, how it is drawn too; its door is not copied. */
  async function copyPiece(id) {
    const base = roomBase();
    const got = base && roomEditsLib?.withPieceCopy ? roomEditsLib.withPieceCopy(sceneRecipe(base.scene), id) : null;
    if (!got || !got.recipe) { say(got?.why || 'That piece cannot be copied.'); return false; }
    keepUndo(base.scene);
    let s = { ...clone(base.scene), recipe: got.recipe };
    const look = (sceneLooks(base.scene) || {})[id];
    if (look) s = withLook(s, got.id, look) || s;
    await writeRoomScene(tidyScene(s));
    try { if (editMode?.active?.()?.id === ROOM_PANEL_ID) editMode.select(got.id); } catch { /* not chosen; it is there */ }
    return true;
  }
  const lockOfPiece = (id) => { try { return pieceLock?.(id) || ''; } catch { return ''; } };
  async function addRoomPiece(part) {
    const shut = lockOfPiece(part);
    if (shut) { say(shut); return false; }
    const base = roomBase();
    const got = base && roomEditsLib ? roomEditsLib.withNewPiece(sceneRecipe(base.scene), part) : null;
    if (!got || !got.recipe) { say(got?.why || 'That piece cannot be added.'); return false; }
    keepUndo(base.scene);
    await writeRoomScene({ ...clone(base.scene), recipe: got.recipe });
    // The new piece chosen, so its rows are the next thing shown.
    try { if (editMode?.active?.()?.id === ROOM_PANEL_ID) editMode.select(got.id); } catch { /* not chosen; it is there */ }
    return true;
  }

  // ---- HANDLES ON THE CHOSEN PIECE (row 2.110, chat's note CO; room_handles.js argues them) ----
  // Mike: "You should be able to click on things to select them and maybe have handles to drag something selected." Edit
  // mode's choice is the selection; while it is a piece this editor arranges, its handles are drawn over it, and a drag
  // ends in ONE change, saved as the rows save it (one Undo step). The rows stay in the card as its numbers, and for a
  // switch. Drawn again after the room is drawn again (the piece is a new element then).
  let roomHandles = null;
  let handlesLib = null;
  function dropHandles() { try { roomHandles?.destroy(); } catch { /* gone */ } roomHandles = null; }
  // The same handles on any panel's chosen thing that asks for them (edit_mode.js `handles`): the village's pieces, so
  // there is one editor, not two (chat's note CP). The module saves the change; the handles are drawn again over the
  // piece it redraws, once the save has drawn it.
  function syncTargetHandles(a) {
    let t = null;
    try { t = editMode?.chosenTarget?.() || null; } catch { t = null; }
    const h = t?.handles;
    const host = promoteBox(a.id)?.box || recFor(a.id)?.el || null;
    if (!h?.el || !host || typeof h.onCommit !== 'function') return;
    const draw = (lib) => {
      if (editMode?.active?.()?.target !== a.target || !h.el.isConnected) return;
      roomHandles = lib.attachHandles({ el: h.el, host, piece: h.piece || {}, floor: h.floor !== false, movable: h.movable !== false,
        turnable: h.turnable ?? h.movable !== false,
        geometry: typeof h.geometry === 'function' ? h.geometry : h.geometry === 'svg' ? lib.svgGeometry : lib.htmlGeometry,
        onCommit: (patch) => {
          if (!patch) return;
          try { h.onCommit(patch); } catch (err) { console.error('arrangement: handles', err); }
          // Chosen again once the module has redrawn, so the rows show the new numbers and the handles sit on the new piece.
          setTimeout(() => { try { if (editMode?.active?.()?.target === a.target) editMode.select(a.target); } catch { /* gone */ } }, 0);
        } });
    };
    if (handlesLib) draw(handlesLib);
    else import('./room_handles.js').then((m) => { handlesLib = m; draw(m); }).catch((err) => console.error('arrangement: handles', err));
  }
  // (note GS 2, 2026-11-26) A PLACED PANEL, chosen as a whole, gets the same handles on its own box. Mike: "edit just looks
  // like stuff from the settings menu. It's supposed to be so you can move the objects around." Its move is a "Move" grip
  // above it (room_handles.js `grip`), so a press inside it still chooses its words or its picture. A drag writes the
  // same entry fields the Transform rows do (x, y the centre in percent; scale in percent; rot), through `movePlaced`: one
  // save per gesture. Only a panel laid flat on the screen or over the dashboard (`where` 'flat', containerFor): one in a
  // room or on a 3D face is drawn through that surface, and keeps its rows.
  function syncPanelHandles(a) {
    const meta = placedMeta.get(a.id);
    if (!meta || meta.where !== 'flat' || !meta.wrap?.isConnected) return false;
    let t = null;
    try { t = editMode?.chosenTarget?.() || null; } catch { t = null; }
    if (t && !t.whole) return false;
    const host = meta.wrap.parentElement;
    if (!host) return false;
    const draw = (lib) => {
      if (editMode?.active?.()?.id !== a.id || !meta.wrap.isConnected) return;
      // `meta.asked`: the newest place asked for and not yet saved (keys pressed faster than a save: each builds on the
      // last, never on the place before it).
      const g = placedGeometry(meta.asked || meta.entry);
      roomHandles = lib.attachHandles({ el: meta.wrap, host, piece: { x: g.x, y: g.y, size: g.scale, rotate: g.rot },
        floor: false, movable: true, turnable: true, grip: true,
        onCommit: (patch) => {
          if (!patch) return;
          const entry = { ...(meta.asked || meta.entry) };
          meta.asked = entry;
          // The edit model's own limits (edit_model.js EDIT_DEFAULTS.limits), so a drag stops where a ‹ › row stops.
          const L = MODEL_LIMITS;
          if ('x' in patch) entry.x = clampTo(patch.x, L.x[0], L.x[1]);
          if ('y' in patch) entry.y = clampTo(patch.y, L.y[0], L.y[1]);
          if ('size' in patch) entry.scale = Math.round(clampTo(patch.size, L.scale[0], L.scale[1]));
          if ('rotate' in patch) entry.rot = patch.rotate;
          movePlaced(a.id, entry).then(() => {
            if (meta.asked === entry) meta.asked = null;
            try { if (editMode?.active?.()?.id === a.id) syncRoomHandles(); } catch { /* gone */ }
          }).catch((err) => { if (meta.asked === entry) meta.asked = null; console.error('arrangement: panel handles', err); });
        } });
    };
    if (handlesLib) draw(handlesLib);
    else import('./room_handles.js').then((m) => { handlesLib = m; draw(m); }).catch((err) => console.error('arrangement: handles', err));
    return true;
  }
  const clampTo = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));

  // (note GS 2 step 3, 2026-11-26) A GRID PANEL, chosen as a whole, gets a Move grip and a size handle. Mike: "yes to the
  // edit order, free placement for grids". Dropped on another cell, the two swap places (in place: the same elements,
  // so a video carries on). A cell cannot be made bigger in a grid, so the size handle turns the dashboard into FREE
  // PLACEMENT: every panel becomes a placed panel exactly where its cell is, and then this one takes the new size. One
  // press, nothing else moves, and from then on every panel has the placed panel's handles. Not on a page that
  // scrolls (its parts stack by order and height: their own rows).
  function syncSlotHandles(a) {
    const rec = slotRecs.find((r) => r.id === a.id);
    const cell = rec?.el?.closest?.('.k-cell');
    // Not on a page that scrolls, and not when the grid has ONE cell: nothing to swap with, and a stray drag of the size
    // handle would turn a one-panel dashboard into free placement (it is in the corner of the whole screen). AGAINST:
    // somebody may want the one panel smaller; on Mike's list.
    if (!rec || !cell || !layout || isPagePreset(layout.preset) || (layout.slots || []).length < 2) return false;
    let t = null;
    try { t = editMode?.chosenTarget?.() || null; } catch { t = null; }
    if (t && !t.whole) return false;
    const draw = (lib) => {
      if (editMode?.active?.()?.id !== a.id || !cell.isConnected) return;
      const before = { transform: cell.style.transform, z: cell.style.zIndex };
      const putBack = () => { cell.style.transform = before.transform; cell.style.zIndex = before.z; };
      roomHandles = lib.attachHandles({ el: cell, host: cell.parentElement || stageEl, piece: { x: 0, y: 0, size: 1 },
        floor: false, movable: true, turnable: false, grip: true, geometry: lib.transformGeometry,
        onCommit: (patch) => {
          putBack();
          if (!patch) return;
          if ('size' in patch) {
            const k = Number(patch.size) || 1;
            freePlacement().then((ok) => {
              if (!ok) return;
              const meta = placedMeta.get(a.id);
              if (!meta) return;
              const g = placedGeometry(meta.entry);
              const L = MODEL_LIMITS;
              return movePlaced(a.id, { ...meta.entry, w: clampTo(g.w * k, 2, L.x[1]), h: clampTo(g.h * k, 2, L.y[1]) });
            }).then((r) => { if (r && r.ok === false) console.error('arrangement: sizing after free placement', r.reason); }).then(() => { try { if (editMode?.active?.()?.id === a.id) syncRoomHandles(); } catch { /* gone */ } })
              .catch((err) => console.error('arrangement: free placement', err));
            return;
          }
          // Where the grip was let go: the middle of the cell, moved by the drag, is over which cell?
          const r = cell.getBoundingClientRect();
          const px = r.left + r.width / 2 + (Number(patch.x) || 0), py = r.top + r.height / 2 + (Number(patch.y) || 0);
          const over = [...stageEl.querySelectorAll(':scope > .k-cell[data-slot]')].find((c) => {
            const b = c.getBoundingClientRect();
            return px >= b.left && px <= b.right && py >= b.top && py <= b.bottom;
          });
          if (over && over !== cell) swapSlot(a.id, Number(over.dataset.slot));
          try { if (editMode?.active?.()?.id === a.id) syncRoomHandles(); } catch { /* gone */ }
        } });
    };
    if (handlesLib) draw(handlesLib);
    else import('./room_handles.js').then((m) => { handlesLib = m; draw(m); }).catch((err) => console.error('arrangement: handles', err));
    return true;
  }
  // (Edit step 4) THE MIRROR AND THE CORNER CLOCK's handles (hudOf, above): a Move grip, and the mirror's size handle.
  // Let go anywhere: it goes to the corner nearest where it was let go. Its size: dragged out by more than an eighth,
  // the next size up; in by as much, the next one down (MIRROR_SIZES has three, so a drag is a step, not a free size).
  const HUD_SIZE_STEP = 0.12;
  function syncHudHandles(a) {
    const h = hudOf(a.id);
    if (!h) return false;
    let t = null;
    try { t = editMode?.chosenTarget?.() || null; } catch { t = null; }
    if (t && !t.whole) return false;
    const host = h.el.parentElement || kioskEl;
    const redraw = () => setTimeout(() => { try { if (editMode?.active?.()?.id === a.id) syncRoomHandles(); } catch { /* gone */ } }, 0);
    const draw = (lib) => {
      if (editMode?.active?.()?.id !== a.id || !h.el.isConnected) return;
      const before = { transform: h.el.style.transform, z: h.el.style.zIndex };
      const putBack = () => { h.el.style.transform = before.transform; h.el.style.zIndex = before.z; };
      roomHandles = lib.attachHandles({ el: h.el, host, piece: { x: 0, y: 0, size: 1 }, floor: false, movable: true, turnable: false,
        grip: true, scalable: h.kind === 'mirror', geometry: lib.transformGeometry,
        onCommit: (patch) => {
          putBack();
          if (!patch) return;
          if ('size' in patch) {
            const k = Number(patch.size) || 1;
            if (k > 1 + HUD_SIZE_STEP) cycleMirrorSize(1); else if (k < 1 - HUD_SIZE_STEP) cycleMirrorSize(-1);
          } else {
            const r = h.el.getBoundingClientRect(), kr = kioskEl.getBoundingClientRect();
            const px = r.left + r.width / 2 + (Number(patch.x) || 0), py = r.top + r.height / 2 + (Number(patch.y) || 0);
            setHudCorner(h.kind, `${py < kr.top + kr.height / 2 ? 't' : 'b'}${px < kr.left + kr.width / 2 ? 'l' : 'r'}`);
          }
          redraw();
        } });
    };
    if (handlesLib) draw(handlesLib);
    else import('./room_handles.js').then((m) => { handlesLib = m; draw(m); }).catch((err) => console.error('arrangement: handles', err));
    return true;
  }
  /** The corner an arrow key sends a corner thing to: the same row or column, toward the arrow. PURE. */
  const cornerToward = (corner, [dx, dy]) => {
    const c = /^[tb][lr]$/.test(corner || '') ? corner : 'br';
    return `${dy < 0 ? 't' : dy > 0 ? 'b' : c[0]}${dx < 0 ? 'l' : dx > 0 ? 'r' : c[1]}`;
  };
  /** Move grid panel `id` to slot `to`; what was there takes its slot. In place, saved once. True if it moved. */
  function swapSlot(id, to) {
    if (!layout || !Array.isArray(layout.slots)) return false;
    const from = layout.slots.indexOf(id);
    if (from < 0 || !(to >= 0) || to >= layout.slots.length || to === from) return false;
    const cellA = stageEl.querySelector(`:scope > .k-cell[data-slot="${from}"]`);
    const cellB = stageEl.querySelector(`:scope > .k-cell[data-slot="${to}"]`);
    const recA = slotRecs.find((r) => r.id === id);
    if (!cellA || !cellB || !recA) return false;
    const otherId = layout.slots[to] || null;
    const recB = otherId ? slotRecs.find((r) => r.id === otherId) : null;
    if (promoted === id || (otherId && promoted === otherId)) unmarkPromoted();
    for (const c of [cellA, cellB]) c.querySelectorAll(':scope > .k-promote, :scope > .k-editc, :scope > .k-barc, :scope > .k-swapc').forEach((b) => b.remove());
    moveKeeping(cellB, recA.el);
    if (recB) moveKeeping(cellA, recB.el);
    cellB.setAttribute('data-kind', recA.type);
    if (recB) cellA.setAttribute('data-kind', recB.type); else cellA.removeAttribute('data-kind');
    const swapped = (slots) => slots.map((s, n) => (n === from ? (otherId || null) : n === to ? id : s));
    layout = { ...layout, slots: swapped(layout.slots) };
    const slotOf = (r) => Number(r.el?.closest?.('.k-cell')?.dataset.slot);
    slotRecs.sort((x, y) => slotOf(x) - slotOf(y));
    const base = savedBase();
    if (base && Array.isArray(base.slots)) {
      const bf = base.slots.indexOf(id);
      if (bf >= 0) saveLayout({ ...base, slots: base.slots.map((s, n) => (n === bf ? (otherId || null) : n === to ? id : s)) }, base);
    }
    afterMove(id);
    if (otherId) afterMove(otherId);
    return true;
  }
  /** Every grid panel becomes a placed panel where its cell is (place 'screen'), in place, saved once. */
  async function freePlacement() {
    if (!layout || !slotRecs.length) return !!layout;
    const layer = layerFor('screen');
    const lr = layer.getBoundingClientRect();
    if (!(lr.width > 0 && lr.height > 0)) return false;
    const pct = (v, total) => Math.round((v / total) * 1000) / 10;
    const entries = [];
    for (const rec of [...slotRecs]) {
      const cell = rec.el?.closest?.('.k-cell');
      if (!cell) continue;
      const b = cell.getBoundingClientRect();
      const q = { x: pct(b.left + b.width / 2 - lr.left, lr.width), y: pct(b.top + b.height / 2 - lr.top, lr.height),
        w: pct(b.width, lr.width), h: pct(b.height, lr.height) };
      const r = floatFromSlot(rec.id, q, undefined, { place: 'screen', save: false });
      if (r?.ok) entries.push(placedMeta.get(rec.id)?.entry);
    }
    const base = savedBase();
    if (base) {
      const moved = new Set(entries.filter(Boolean).map((e) => e.id));
      saveLayout({ ...base, slots: (Array.isArray(base.slots) ? base.slots : []).map((s) => (moved.has(s) ? null : s)),
        placed: [...(Array.isArray(base.placed) ? base.placed : []).filter((e) => e && !moved.has(e.id)), ...entries.filter(Boolean)] }, base);
    }
    return true;
  }
  /** (note GS 2 step 2) Whether `syncRoomHandles` draws handles for panel `id` with `t` chosen: the same conditions. */
  function handlesApplyTo(id, t) {
    if (t?.handles) return true;
    const whole = !t || !!t.whole;
    if (id === ROOM_PANEL_ID) {
      if (!t || t.id === 'room' || !roomScene || !roomEditsLib || is3dScene(layout?.scene)) return false;
      try { return !!roomEditsLib.isEditablePiece(roomEditsLib.pieceOf(sceneRecipe(roomBase()?.scene || null), t.id)); } catch { return false; }
    }
    if (hudOf(id)) return whole;
    const meta = placedMeta.get(id);
    if (meta) return whole && meta.where === 'flat';
    if (slotRecs.some((r) => r.id === id)) return whole && !!layout && !isPagePreset(layout.preset) && (layout.slots || []).length >= 2;
    return false;
  }
  function syncRoomHandles() {
    dropHandles();
    const a = editMode?.active?.();
    if (a && hudOf(a.id) && syncHudHandles(a)) return;
    if (a && a.id !== ROOM_PANEL_ID && placedMeta.has(a.id) && syncPanelHandles(a)) return;
    if (a && a.id !== ROOM_PANEL_ID && slotRecs.some((r) => r.id === a.id) && syncSlotHandles(a)) return;
    if (a && a.id !== ROOM_PANEL_ID && a.target) { syncTargetHandles(a); return; }
    if (!a || a.id !== ROOM_PANEL_ID || !a.target || a.target === 'room' || !roomScene || !roomEditsLib || is3dScene(layout?.scene)) return;
    const piece = roomEditsLib.pieceOf(sceneRecipe(roomBase()?.scene || null), a.target);
    if (!piece || !roomEditsLib.isEditablePiece(piece)) return;
    let obj = null;
    try { obj = (roomScene.objectEls?.() || []).find((o) => o.id === a.target) || null; } catch { obj = null; }
    if (!obj?.el) return;
    const draw = (lib) => {
      if (editMode?.active?.()?.target !== a.target) return;
      const v = roomEditsLib.pieceValues(piece);
      roomHandles = lib.attachHandles({ el: obj.el, host: roomHost, piece: { ...v, flip: !!piece.flip },
        floor: roomEditsLib.standsOnFloor(piece), movable: roomEditsLib.isMovable(piece), turnable: roomEditsLib.isTurnable(piece),
        onCommit: (patch) => { if (patch) arrangePiece(a.target, patch); } });
    };
    if (handlesLib) draw(handlesLib);
    else import('./room_handles.js').then((m) => { handlesLib = m; draw(m); }).catch((err) => console.error('arrangement: handles', err));
  }
  function arrangePiece(id, patch) {
    const base = roomBase();
    const r = base && roomEditsLib ? roomEditsLib.withPieceEdit(sceneRecipe(base.scene), id, patch) : null;
    if (!r) return false;
    keepUndo(base.scene);
    writeRoomScene(tidyScene({ ...clone(base.scene), recipe: r }));
    return true;
  }

  const editBoxOf = (id) => (id === ROOM_PANEL_ID ? roomHost : null) || (id === BACKGROUND_PANEL_ID ? stageEl : null)
    || hudOf(id)?.el || promoteBox(id)?.box || recFor(id)?.el || null;
  /** (row 2.145, 2026-11-02) The panel a pressed element is in: the SMALLEST panel box holding it (a module in a room's
   *  slot is inside the room's box too), or null. For the one editor's "press a panel to choose it". */
  function panelAt(node) {
    if (!node || typeof node.closest !== 'function') return null;
    let best = null, bestArea = Infinity;
    for (const r of editPanels()) {
      const b = editBoxOf(r.id);
      if (!b || typeof b.contains !== 'function' || !b.contains(node)) continue;
      let area = Infinity;
      try { const rr = b.getBoundingClientRect(); area = rr.width * rr.height; } catch { area = Infinity; }
      if (area < bestArea || best === null) { best = r.id; bestArea = area; }
    }
    return best;
  }
  const editMode = corners && typeof document !== 'undefined' ? createEditMode({
    bus, doc: document,
    recs: editPanels,
    boxOf: editBoxOf,
    settings: () => { try { return settings?.get?.() || {}; } catch { return {}; } },
    onChange: (now) => {
      if (!now) settleSizes();      // somebody finished editing a panel: what is in it may need another size
      try { ensureCorners(); } catch { /* not load-bearing */ }
      try { syncRoomHandles(); } catch (err) { console.error('arrangement: handles', err); }
    },
    // (note GS 2 step 2) Which chosen things get handles here, so their options card waits behind "Options".
    handlesFor: (id, t) => handlesApplyTo(id, t),
    panelActions: (id) => [...(typeof panelActions === 'function' && spotChoices().some((c) => c.value && c.value === id) ? panelActions(id) : []), ...shareActions(id)],
  }) : null;
  // `shell/edit-panel { id?, on? }`: a panel of THIS dashboard (another dashboard's id is not ours), or,
  // with no id, the focused one. `on` absent toggles.
  // (2026-10-02: with the scan on a piece of the room and no id, it is the ROOM that is edited, that piece
  // chosen -- `focusedTarget`, so "Edit" means what the bar and the menu say is selected. `target`: the
  // thing to choose once editing, as a piece's own menu row asks.)
  const offEditVerb = editMode && typeof bus?.subscribe === 'function' ? bus.subscribe(EDIT_PANEL_TOPIC, (p) => {
    const q = p && typeof p === 'object' ? p : {};
    let id = q.id || null;
    let pick = typeof q.target === 'string' ? q.target : null;
    if (!id && q.on !== false) {
      let t = null;
      try { t = focusedTarget(); } catch { t = null; }
      if (t && t.kind === 'piece' && t.rec) { id = ROOM_PANEL_ID; pick = pick || t.objectId; }
    }
    if (!id) id = (q.on === false ? editMode.active()?.id : focusedRec()?.id) || null;
    if (!id || !editPanels().some((r) => r.id === id)) return;
    if (q.on === false) { if (editMode.active()?.id === id) editMode.leave('verb'); return; }
    if (q.on === true) editMode.enter(id); else editMode.toggle(id);
    if (pick && editMode.active()?.id === id) { try { editMode.select(pick); } catch { /* not one of its things */ } }
  }) : null;
  // *** BACKGROUND PRESSES (B1, 2026-11-26). *** While something is being edited, a press on NOTHING (the bare stage, the
  // theme's scene behind the panels) chooses the background: the plan's "a press on nothing else chooses it". While the
  // background is being edited, a press on a panel in front of it edits that panel (the panels are inside the background's
  // box, so they would otherwise be dead to a press). Capture on the kiosk, so this runs before edit mode's own listener
  // on the box. Edit mode's own controls, the corners and the handles are never "nothing".
  const onBackgroundPress = (e) => {
    const a = editMode?.active?.();
    if (!a) return;
    const node = e.target instanceof Element ? e.target : null;
    if (!node || node.closest('.em-card, .em-bar, .em-handles, .k-editc, .k-promote, .k-barc, .k-swapc')) return;
    if (a.id === BACKGROUND_PANEL_ID) {
      const id = panelAt(node);
      if (!id || id === BACKGROUND_PANEL_ID) return;
      e.preventDefault(); e.stopPropagation();
      if (e.type === 'click') { try { editMode.enter(id); } catch (err) { console.error('arrangement: edit that panel', err); } }
      return;
    }
    const nothing = node === kioskEl || node === stageEl || !!node.closest('.ls');
    if (!nothing || !backgroundEditRec()) return;
    if (e.type === 'click') { try { editMode.enter(BACKGROUND_PANEL_ID); } catch (err) { console.error('arrangement: edit the background', err); } }
  };
  const BG_PRESS_EVENTS = ['click', 'pointerdown', 'mousedown', 'touchstart'];
  // On the stage too, registered before edit mode ever puts its own listener there, so this one runs first: on a kiosk the
  // stage is inside `.kiosk` (and a press stopped there never reaches the stage), but a host may draw them side by side.
  const bgPressEls = [kioskEl, stageEl].filter((e) => e && typeof e.addEventListener === 'function');
  if (editMode) for (const el of bgPressEls) for (const ev of BG_PRESS_EVENTS) el.addEventListener(ev, onBackgroundPress, true);
  // KEYS MOVE THE CHOSEN THING (NUDGE_STEP above). On the window, capturing, so it is heard before the kiosk's own arrow
  // keys (which move the panel ring): while a thing with handles is chosen, an arrow is about it. Not while somebody is
  // in a box, a list or the options card (the keys are theirs there), nor with Ctrl, Alt or the Command key.
  function onEditKey(e) {
    const a = editMode?.active?.();
    if (!a || e.ctrlKey || e.metaKey || e.altKey) return;
    const tgt = e.target instanceof Element ? e.target : null;
    // (`.se`: the one editor's own box, whose keys walk its rows.)
    if (tgt && tgt.closest('input, select, textarea, [contenteditable=""], [contenteditable="true"], .em-card, .se, .chp-dialog, .pp-dialog')) return;
    const dir = NUDGE_DIRS[e.key] || null;
    // The screen's own steps (edit_mode.js EDIT_STEP_FIELDS).
    let es = null;
    try { es = editSettingsFrom(settings?.get?.() || {}); } catch { es = null; }
    const by = { step: es?.step || NUDGE_STEP, big: es?.bigStep || NUDGE_BIG_STEP, grow: es?.grow || NUDGE_GROW };
    const grow = e.key === '+' || e.key === '=' ? by.grow : e.key === '-' || e.key === '_' ? 1 / by.grow : null;
    if (!dir && !grow) return;
    if (!roomHandles || typeof roomHandles.nudge !== 'function') {
      // (Edit step 4, 2026-11-26) A thing with no handles whose module moves it with its own buttons -- an AAC board's
      // card ("◂ Move left", into the board editor's draft, which reaches the board only on Save, Undo and
      // all): an arrow presses the button that way, through the selection (which finds the card again once redrawn).
      if (!dir) return;
      const way = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key];
      let act = null;
      try { act = (editMode.selection?.()?.actions || []).find((x) => x && x.id === `move-${way}` && typeof x.run === 'function') || null; } catch { act = null; }
      if (!act) return;
      e.preventDefault(); e.stopPropagation();
      try { act.run(); } catch (err) { console.error('arrangement: a move button', err); }
      try { editMode?.touch?.(); } catch { /* the idle clock as it is */ }
      return true;
    }
    let done = false;
    // The whole panel chosen (not a thing in it, which moves itself): only then is a grid panel's arrow a swap.
    const chosen = (() => { try { return editMode.chosenTarget?.() || null; } catch { return null; } })();
    const whole = !a.target || !chosen || !!chosen.whole;
    const inGrid = whole && slotRecs.some((r) => r.id === a.id) && !placedMeta.has(a.id);
    const hud = whole ? hudOf(a.id) : null;
    if (hud) {
      // (Edit step 4) A corner thing: an arrow sends it to the corner that way; + and - step the mirror's size.
      if (dir) done = setHudCorner(hud.kind, cornerToward(hudCorner(hud.kind), dir));
      else if (hud.kind === 'mirror') { cycleMirrorSize(grow > 1 ? 1 : -1); done = true; }
      if (done) setTimeout(() => { try { if (editMode?.active?.()?.id === a.id) syncRoomHandles(); } catch { /* gone */ } }, 0);
    } else if (dir && inGrid) {
      const cell = recFor(a.id)?.el?.closest?.('.k-cell');
      const cells = [...stageEl.querySelectorAll(':scope > .k-cell[data-slot]')].map((c) => ({ el: c, rect: c.getBoundingClientRect() }));
      const from = cells.find((c) => c.el === cell)?.rect || null;
      const to = neighbourCell(from, cells, dir);
      if (to) {
        done = swapSlot(a.id, Number(to.el.dataset.slot));
        try { if (done && editMode?.active?.()?.id === a.id) syncRoomHandles(); } catch { /* gone */ }
      }
    } else if (dir) {
      const step = e.shiftKey ? by.big : by.step;
      done = roomHandles.nudge({ x: dir[0] * step, y: dir[1] * step });
    } else {
      done = roomHandles.nudge({ k: grow });
    }
    // Taken even when nothing could move (the edge of the grid): an arrow here never also walks the panel ring.
    e.preventDefault(); e.stopPropagation();
    try { editMode?.touch?.(); } catch { /* the idle clock as it is */ }
    return done;
  }
  const keyWin = editMode && kioskEl?.ownerDocument?.defaultView;
  if (keyWin) keyWin.addEventListener('keydown', onEditKey, true);
  /** Edit panel `id` (on true), stop (false), or toggle (undefined). True if `id` is a panel here. */
  function editPanel(id, on) {
    if (!editMode || !id || !editPanels().some((r) => r.id === id)) return false;
    if (on === false) { if (editMode.active()?.id === id) editMode.leave('call'); return true; }
    return on === true ? editMode.enter(id) : (editMode.toggle(id), true);
  }

  // Every mounted record, and the links runner. The shell tears down everything else.
  function destroy() {
    wall.destroy();
    clockPlace?.destroy(); wantSceneClock(kioskEl, false);
    dropHandles();
    giving?.stop();
    try { offEditVerb?.(); editMode?.destroy(); } catch { /* already gone */ }
    try { for (const el of bgPressEls) for (const ev of BG_PRESS_EVENTS) el.removeEventListener(ev, onBackgroundPress, true); } catch { /* already gone */ }
    try { keyWin?.removeEventListener('keydown', onEditKey, true); } catch { /* already gone */ }
    try { offPlaceVerb?.(); } catch { /* already gone */ }
    screenLinks?.destroy();
    destroyRec(stageRec); destroyRec(cameraRec); destroyRec(clockRec); destroyRec(ambientRec);
    while (slotRecs.length) destroyRec(slotRecs.pop());
    teardownPlaced();
  }

  return {
    // ---- the state, read through functions: a swap replaces what they return ----
    profile: () => profile,
    layout: () => layout,
    // (B1) Whether edit mode can edit the dashboard's background here now (the ⚙ menu's "Edit the background…" asks).
    canEditBackground: () => !!backgroundEditRec(),
    stageDefs: () => stageDefs,
    primary: () => primary,
    stageRec: () => stageRec,
    slotRecs,                          // the live array: mutated in place, never replaced
    placedRecs,                        // Stage R: the same, for modules placed freely
    placed: () => placedOf().map((e) => ({ ...e })),
    // Row 2.38: which dashboard a placed module opens (null: it is not a door), and pressing it.
    opensOf: (id) => doorOf(id),
    openDoor: (id) => openDoor(id, 'call'),
    // Row 2.38, the map editor: the room's objects (not the modules in it) and the door each one is,
    // while this dashboard's scene is a mounted room; [] otherwise.
    roomObjects: () => { try { return roomScene?.objects?.() || []; } catch { return []; } },
    // Row 2.62 step 4: the room's objects an automation can drive, for the Automation window (room_drive.js).
    roomDriveTargets,
    panelRecs,                         // every panel on a laid-out screen, in ring order
    roomScene: () => roomScene,        // the room renderer, while the dashboard's scene is a room
    cameraRec: () => cameraRec,
    clockRec: () => clockRec,
    ambientRec: () => ambientRec,
    screenLinks,                       // null on an embed, or never built
    // What `partition()` decided would be the HUD, before anything mounts (Stage 2: view.js's pure
    // `partition` export answers from this rather than keeping a second copy of the rule).
    hudDefs: () => ({ camera: cameraDef, clock: clockDef, ambient: ambientDef }),
    // ---- changing what is on the screen ----
    // (2026-10-02: with any panel switches this dashboard remembers applied - see `switchPanel`.)
    setProfile(next) { profile = withSwitches(next); },
    resolve,
    partition,
    mountOverlays,
    mountLayout,
    mountPlaced,
    applyPlaced,
    // 2026-10-04: a layout saved elsewhere, applied in place where it can be (`applySaved` says how).
    applySaved,
    showPrimary,
    applyModules,
    // ---- focus: which panel the bar, the ring and the menu are about ----
    focusedRec,
    // (2026-10-02: the stop focus is on, panel OR piece of the room -- see "WHAT THE BAR AND THE MENU ARE ABOUT".)
    focusedTarget,
    pieceTarget,
    roomTargetsPending,
    focusPlaced,
    focusRing,
    paintFocus,
    unplacedDefs,
    showUnplaced,
    showModule,
    instanceTitle,
    // ---- recovery's hands (the ladder that calls them stays in the shell) ----
    recFor,
    remountPanel,
    swapPanel,
    // ---- "Switch module" and Home's replace (2026-10-02) ----
    switchPanel,
    baseTypeOf,
    unsavedSwitches,
    saveSwitches,
    revertSwitches,
    savedTypeOf,
    replaceSlot,
    // ---- make a panel bigger (2026-10-02; the header above PROMOTE_CSS_ID) ----
    promote,
    demote,
    promotedId: () => promoted,
    setPromoteTop,
    // ---- edit any module in place (2026-10-02; edit_mode.js) ----
    editPanel,
    editing: () => editMode?.active() || null,
    panelAt,
    editSelect: (targetId = null) => editMode?.select(targetId) || null,
    editSelection: () => editMode?.selection() || null,
    // The records edit mode can edit -- the panels, then the room (row 2.145 step 1, 2026-10-31: the one editor's scene
    // tree, editor_targets.js, is built from exactly these, so a row in it is always one `editPanel` accepts).
    editRecs: () => editPanels(),
    // (row 2.145 step 4) A part of a page moved among the others, in place and saved (above). False on any other layout.
    movePagePart,
    canSize,
    keepSizes,
    // The layout at the sizes it is drawn now, and how the panels share the room while nobody has sized them (panel_give.js).
    shownLayout,
    keepShare,
    settleSizes,
    putBehind,
    takeFromTabs,
    // The room's slots (room_scene.js `slots()`), while the scene is a mounted room; an empty Map otherwise.
    roomSlots: () => { try { return roomScene?.slots?.() || new Map(); } catch { return new Map(); } },
    // The spots of the place behind this dashboard, each with its row, and putting a panel in one (SPOTS).
    spots: () => spots().map((s) => ({ id: s.id, label: s.label, holds: s.holds, field: spotField(s, s.id) })),
    putInSpot,
    /** The place's scrolling signs: { fields, values }, or null; and choosing what they show. */
    signs, setSigns, syncSigns,
    paint, setPaint, syncPlacePaint,
    syncPlaceMotion,
    // ---- the mirror/clock corners ----
    applyLayout,
    patchMirror,
    patchClock,
    cycleMirrorSize,
    cycleMirrorCorner,
    destroy,
  };
}
