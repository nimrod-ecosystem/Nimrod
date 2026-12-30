// editor.js — THE ONE EDITOR: a scene tree, the view, an inspector (row 2.145 step 1, 2026-10-31).
//
// Mike, 2026-10-27: *"There should just be one thing built for this. It should feel like editing a scene in Godot or
// Blender."* The approved shape (docs/for_chat/proposals_dc_20261027.md, DC 2) is Godot's three docks:
//   1. THE SCENE TREE (left, can be put away): what is on the dashboard, as a tree (editor_targets.js buildTree).
//      Choosing a row chooses that thing in the view; choosing a thing in the view marks its row.
//   2. THE VIEW (middle): the real dashboard, live, exactly as it is. This file draws nothing over it: the area between
//      the tree and the inspector lets every press through, and edit mode (edit_mode.js) does the choosing, the outlines
//      and the handles there, unchanged.
//   3. THE INSPECTOR (right; a sheet along the bottom on a narrow screen): Transform (as numbers), then the thing's own
//      settings -- the SAME rows, drawn by the same renderer (edit_mode.js renderOptions), as the in-panel card.
//   A toolbar across the top: Done FIRST, then Undo, Redo, Add, Duplicate, Delete, and the list's own show / hide.
//
// *** STEP 1 IS ONLY THIS. *** Over what edit mode already edits -- a dashboard's panels and its room (and what a module
// lists of its own things: a village's pieces, a sign's words). Town, pages, words and the two layers (the site's
// default and a person's own) are later steps of the same proposal. Its look is the theme's plain one, tokens only: the
// editor's own design is Design's item 49, not delivered yet.
// *** STEP 2 (2026-10-31): ONE TRANSFORM. *** A room's, the village's and a placed panel's Transform read the same
// (editor_targets.js presentTransform: one order, size as a percent, where it stands as a percent of the stage), and
// their numbers can be TYPED between ‹ and › (edit_mode.js renderOptions `typed`; Enter keeps, Escape puts it back).
// And Town is in the list: an open place's things are its pieces (modules/town.js editTargets), "Open a place" on the
// Town's own row moves between its places.
// *** STEP 3 (2026-10-31): WORDS, AS TEXT NODES. *** A toolbar toggle, "Show the words" (off unless a person turns it
// on, or the page was opened with `?wording=1` -- kiosk.js), puts the words on the dashboard in the list
// (editor_words.js, editor_targets.js): a panel's OWN words (a sign's) are its row, tagged 'words', changed in its own
// Words row as before; the SITE's words in each panel are leaves under it, changed in a Words section here through
// wording edit's own draft list (wording_edit.js: a suggestion kept in this browser and copied for the site's next
// update -- "Use these words", "Put back the site's words", "Copy changes"). While they are shown, a press on words in
// the view CHOOSES them and presses nothing (a capture on the window, ahead of edit mode's); words outside the panels
// join "Words on this screen" when pressed. Not step 5: nothing is re-applied at load, nothing written to the site.
// *** STEP 4 (2026-10-31): PAGES. *** Two halves of the proposal's "Pages (the scrolling layout's sections) as targets":
//   * A DASHBOARD LAID OUT AS A PAGE (the layout "A page that scrolls"): its parts are rows straight under the dashboard,
//     in page order, with a Transform of where each is on the page and how tall (editor_targets.js pagePartTransformSel;
//     the move is arrangement.js movePagePart, in place and saved). No cell rows: a page's cells are not places.
//   * ANY OTHER PAGE OF THE SITE (`?wording=1`, page_editor.js): the same editor, opened with a `pageRoot` and no
//     arrangement (the PAGE SCOPE below). Its tree is the page and its parts -- header, links, main, sections, footer --
//     with each part's words under it (page_targets.js), changed exactly as a dashboard's site words are. Nothing on such a
//     page is moved or taken out (it is written in the site's code), and the tools say so. This replaced the wording bar:
//     one way to change the site's words, not two (wording_edit.js keeps the shared pieces only).
// *** STEP 5 (2026-10-31): THE TWO LAYERS, THE SITE'S DEFAULT AND A PERSON'S OWN (site_defaults.js). *** Mike's go keeps the
// site's defaults in the repo (row 2.145, DN 1). The inspector says what is changed from the site default, in words:
//   * a panel's settings: each changed row says "Changed from the site default: <its value>" with a "Put back the site
//     default" of its own (edit_mode.js renderOptions `defaults`), and a "Site default" section says how many are
//     changed and puts them all back at once. The site default is how the ready-made dashboard this one was made from
//     starts the panel (`siteDefaults.startOf`, dashboards.js prebuiltStartOf), else how its module comes. Putting back
//     is one step the toolbar's Undo takes back (the settings have no other history).
//   * the site's words: a suggestion is "Changed from the site default"; its button is "Put back the site default".
// Nothing here changes what anybody else sees: the site's defaults are the code.
// *** STEP 5C: THE SITE'S OWNERS SAVE, AND IT IS ONLY QUEUED. *** For an owner (`owner`, /api/me `site_owner`; a screen's
// key alone never is one), a room, a village scene or an open Town place has "Save as the site default" in its Site
// default section (its module's `siteDefault()`, edit_mode.js contract) -- in place of "Copy as the default", which
// everybody else keeps -- and the site's words have it in place of "Copy changes" (this page's changes, which then leave
// the draft list). The dashboard's or page's own row has "Copy the saved defaults" (for Code) and "Take out the ones the
// site has now". The server checks every save again and keeps it waiting; nothing reaches the site until Code commits it
// (web/tools/apply_site_defaults.py) and it is deployed. Nothing is fetched when the editor opens; only an owner's press.
// *** STEP 5D: WHERE THINGS ARE, AND A WHOLE READY-MADE DASHBOARD. *** On a dashboard made from a ready-made one, a placed
// panel's Transform (where it is, its size, turn, layer, where it sits) and a part of a page's (its place, its height)
// are compared with where the ready-made one puts it (`siteDefaults.layoutOf`, dashboards.js prebuiltLayoutOf; a part's
// height with its module's own default on any dashboard): a changed row says so, with its own "Put back the site
// default", and the Site default section's button puts back the settings AND the Transform, one Undo for both. An owner
// has "Save as the site default" on the dashboard's own row: the whole dashboard as its ready-made one's default
// (nimrod_defaults.js `dashboards`, made by the host: `siteDefaults.entryFor`, dashboards.js prebuiltDefaultEntry). A
// dashboard made from it after the next deploy starts from it; one already made is a copy, and changes only when somebody
// puts a thing back.
//
// *** HOW IT SITS ON WHAT IS THERE (nothing underneath it changes). ***
//   * The selection IS edit mode's. A row chosen here is `arr.editPanel(id, true)` then `arr.editSelect(target)`; a
//     thing chosen in the view arrives as edit mode's `edit/selected`, which this CLAIMS (so the little in-panel card
//     stays away while the inspector shows the same rows) and marks in the tree. One panel at a time, as edit mode is.
//   * A placed panel's Transform goes through the edit windows' own edit model (dashboard_editor.js, opened here with
//     no windows), so it is saved by the host's merge-save and undone by its Undo -- one copy of that rule, not two.
//   * A room or village piece's Transform is its own rows (`transformKeys`, edit_mode.js contract), written by its
//     target's `set` and undone by the room's own Undo.
//   * The kiosk holds it exactly as it holds the edit windows (kiosk.js openEditView): the switch scan, the "nobody
//     answering" close, the menu opening putting it away. It hands this the same `{ el, scan, close, isOpen }` shape.
//
// *** NEVER A GATE, NEVER A TRAP (CLAUDE.md). *** Off unless a person opens it: importing this file draws nothing, and
// nothing opens it at boot. Done is the first thing in it and the first stop of the switch walk, never dimmed. Escape
// leaves edit mode's choice first (edit mode's own Escape), and a second Escape closes the editor. Every number has ‹
// and ›, so a switch does everything a pointer can. The view keeps running underneath, and the host closes it after its
// own wait with no press (kiosk.js `editIdleMs`). Every change is saved as it is made: closing loses nothing.

import { mountWiresPanel } from './wires_panel.js';
import { openDashboardEditor } from './dashboard_editor.js';
import { renderOptions, ensureEditCss, targetsOf, targetAt, optionRows, EDIT_SELECTED_TOPIC, EDIT_ENDED_TOPIC, ADDED_EVENT } from './edit_mode.js';
import { displayValue, fieldValue } from './settings_fields.js';
// (row 2.145 step 5) The site's default and a person's own: pure, no fetch.
import { SITE_DEFAULT_WORDS, isChanged, changedFields, siteDefaultValue, putBackPatch, putBackAllPatch, undoPatchFor,
  createSiteDefaultsClient } from './site_defaults.js';
import { buildTree, nodeForEditing, nodeIdFor, splitSelection, sameTransformValue, ROOT_ID } from './editor_targets.js';
import { preset, PAGE_HEIGHT_KEY } from './layout.js';
// (row 2.145 step 3) The words. wording_edit.js is imported for its shared pieces only (nothing starts on import).
// FOR importing it here, at load: one draft list and one rule, not a copy. AGAINST: the kiosk now fetches that small file
// on every load (it is pure functions, and since step 4 it draws nothing at all: the editor is the one way in).
import { wordsElementAt, norm, readChanges, recordChange, showWordsInPlace, changesText, LINE_MAX } from './wording_edit.js';
import { createWordsScanner, wordsSource, WORDS_KINDS } from './editor_words.js';

export const SCENE_EDITOR_KIND = 'scene';

// What it says. Site copy: plain words, no "her screen", no names.
export const EDITOR_WORDS = Object.freeze({
  chooseFirst: 'Choose something in the list first.',
  nothingToUndo: 'Nothing to undo yet.',
  nothingToRedo: 'Nothing to redo.',
  noHistory: 'Its settings are kept as they change; there is no history to undo for them yet.',
  noRedo: 'Redo is not built for this yet. Undo steps back.',
  slotDelete: 'A panel in a cell of the layout is not taken out from here yet.',
  cannotTakeOut: 'This one cannot be taken out.',
  copyModule: 'Copying a module is not built yet.',
  // (Copying furniture is built, 2026-11-02; this is now only the cat's case -- there is one of it.)
  copyPiece: 'There is only one of this, so it cannot be copied.',
  cannotCopy: 'This one cannot be copied.',
  // (2026-11-02, stage 2: on a screen of its own Add now opens the library; this is what it says where modules cannot be
  // added -- a preview, an embed, a page of the site.)
  addHere: 'Modules are not added to this dashboard from here. Choose a room, a scene or an open Town place to add a piece to it.',
  // (2026-11-02, adding a module, stage 1) What the editor says as a module is added to the dashboard, and taken back.
  choosing: 'Choose what to add in the list of modules. Cancel adds nothing.',
  addCancelled: 'Nothing was added.',
  adding: 'Adding it...',
  addBusy: 'One thing is being added already.',
  addFailed: 'It could not be added. Nothing changed.',
  added: 'Added, in the middle on top. Move it or size it here; Undo takes it away.',
  addedCorner: 'Added in a corner of the screen. Undo takes it away.',
  addedStage: 'Added. This screen shows one thing at a time, so it takes its turn. Undo takes it away.',
  addUndone: 'Taken away again.',
  addUndoFailed: 'It could not be taken away. It is still on the dashboard.',
  slotTransform: 'Its place is its cell of the layout.',
  stageTransform: 'It fills the screen.',
  roomTransform: 'The room fills the screen behind the panels.',
  partTransform: 'It moves with its panel.',
  // (row 2.145 step 2, 2026-10-31) A room's piece with no Transform of its own was told "It moves with its panel", which
  // is not true of furniture: it is that moving it is not built there yet. Said so, plainly.
  room3dTransform: 'Moving the 3D room\'s furniture is not built yet.',
  pieceFixed: 'Moving this one is not built yet.',
  rootHelp: 'Choose something in the list, or press ✎ on a panel and then a thing in it. Its options show here.',
  cellHelp: 'Choose the panel in it to see its options.',
  emptyCell: 'Nothing is in this cell.',
  groupHelp: 'Panels placed freely. Choose one to move it with numbers.',
  // (row 2.145 step 3, 2026-10-31) The words.
  showWords: 'Show the words',
  hideWords: 'Hide the words',
  wordsShown: 'Words shown. A press on words chooses them, and does not press anything while the words are shown.',
  wordsTools: 'Words are changed in the inspector: "Use these words" or "Put back the site default".',
  wordsTransform: 'Words have no place of their own.',
  siteWordsTitle: 'Site words',
  siteWordsHelp: 'Words the site shows here. A change is a suggestion: it shows here at once, is kept in this browser, and is copied for the site\'s next update. Nothing is saved to the site.',
  wordsKeys: 'One line, up to 300 letters. Enter keeps them; Escape puts the box back. A switch cannot type here (there is no on-screen keyboard for this yet); the buttons below the box work with one.',
  wordsEmpty: 'Type the new words first. To go back to the site’s words, press "Put back the site default".',
  wordsKept: 'Kept as a suggestion, and shown here. "Copy changes" copies it for the site\'s next update.',
  wordsKeptNotShown: 'Kept as a suggestion. These words are not on the screen now, so nothing here changed.',
  wordsSame: 'These are the site\'s words; no change is kept for them.',
  wordsBack: 'The site\'s words are back, and the suggestion is dropped.',
  wordsAlready: 'These are the site\'s words already.',
  noCopy: 'This browser would not copy them.',
  screenWordsHelp: 'Words outside the panels: with the words shown, press words on the screen to list them here. Changes already kept for this page that are not on the screen now are here too.',
  ownWords: 'These words are this panel\'s own setting, kept with it (its Words row). They are not the site\'s words.',
  // (row 2.145 step 4, 2026-10-31) A dashboard laid out as a page, and any other page of the site.
  pagePartsHelp: 'Its parts are listed in order, top first. Choose one to change its place on the page or its height.',
  pageUndo: 'Moving a part back is a press the other way; there is no history for it yet.',
  pagePartDelete: 'A part of the page is not taken out from here yet.',
  pageRootHelp: 'This page is written in the site’s code. Its words can be changed here: choose them in the list, or press them on the page while the words are shown.',
  pageSectionHelp: 'Moving or taking out a part of this page is not built: the page is written in the site’s code. Its words can be changed: Show the words.',
  pageTools: 'This page is written in the site’s code: only its words are changed here.',
  pageWordsHelp: 'Words pressed on the page that are not listed under its parts, and changes already kept for this page that are not on it now.',
  // (row 2.145 step 5, 2026-10-31) The site's default and a person's own.
  siteDefaultTitle: 'Site default',
  siteDefaultModule: 'The site default is how this module comes.',
  siteDefaultSame: 'Everything shown here is the site default.',
  siteDefaultOwnValues: 'This is part of its room or scene, whose site default is the starting room or scene as a whole.',
  putBackAll: 'Put back the site default',
  putBackDone: 'The site default is back. Undo brings back what was there.',
  putBackNothing: 'This is the site default already.',
  putBackUndone: 'What was there before is back.',
  rootNotMade: 'Not made from a ready-made dashboard: each panel’s settings are compared with how its module comes.',
  wordsChanged: 'Changed from the site default.',
  // (row 2.145 step 5c) The site's owners: "Save as the site default" (queued for Code; nobody sees it until the site has it).
  siteDefaultWhole: 'Its site default is the one the site starts with.',
  siteDefaultWholeOwner: 'Its site default is the one the site starts with. "Save as the site default" keeps this one for the site’s next update: Code puts it in, and nobody sees it until then.',
  cannotSave: 'This one cannot be saved as the site default.',
  // (note GS, 2026-11-26) Said plainly: whether this person is an owner, and why not when it matters.
  ownerSignedIn: 'You are signed in as one of the site’s owners. A room, a scene, a Town place, a sign’s words and a dashboard made from a ready-made one each have “Save as the site default” under Site default.',
  ownerNoDashboardDefault: 'This dashboard was not made from a ready-made one, so the dashboard as a whole has no site default to save. Its rooms, scenes and signs can each be saved.',
  ownerNoPanelDefault: 'This has no site default of its own to save: its settings are kept with the dashboard. Save the dashboard as a whole when it was made from a ready-made one.',
  notOwnerScreenKey: 'Saving as the site default needs the site’s owner signed in on this browser. This page is running on a screen’s own key, and nobody is signed in here.',
  notOwnerListed: 'Only the site’s owners can save the site default. If you run this site: your account id (“user” at /api/me) must be in NIMROD_SITE_OWNERS, exactly, and the site restarted after it was set.',
  savedTitle: 'Saved for the site',
  savedHelp: 'What the site’s owners saved as site defaults waits here for Code to put into the site. Copy it to send to Code; once the site has it, take it out of the list.',
  noneSaved: 'Nothing is waiting.',
  tidyNone: 'None of them is in the site yet.',
  siteWordsHelpOwner: 'Words the site shows here. A change shows here at once and is kept in this browser; "Save as the site default" sends this page’s changes to wait for the site’s next update.',
  wordsSaved: 'Saved for the site: it reaches the site with the next update. The suggestions here are done.',
  nothingToSave: 'There is no change kept for this page to save.',
  // (row 2.145 step 5d) A placed panel's and a part of a page's Transform, and a whole dashboard.
  transformSame: 'Its Transform is the site default.',
  transformChanged: 'Its Transform is changed from the site default: each changed row says so above.',
  putBackRefused: 'It was not put back: it is locked, or it cannot be moved from here.',
  putBackPart: 'Its settings are back to the site default. Its Transform was not put back: it is locked, or it cannot be moved from here.',
});
/** (row 2.145 step 5d) What an owner's "Save as the site default" on a whole dashboard keeps, and what it does not. */
export const dashboardSaveHelp = (label) => `“Save as the site default” keeps this dashboard as the way the ready-made “${label}” starts: where its panels are, their settings and its look. It waits for the site’s next update; Code puts it in, and nobody sees it until then. Panels added here are not part of it, and nor is anything made for each person (a name sign’s words). Dashboards already made from it stay as they are; their “Put back the site default” brings it to them.`;
/** "Copied 2 saved defaults. Send them to Code." (row 2.145 step 5c) */
export const copiedSaved = (n) => `Copied ${n === 1 ? '1 saved default' : `${n} saved defaults`}. Send them to Code.`;
/** "Took out 2 that the site has now." (row 2.145 step 5c) */
export const tidied = (n) => `Took out ${n} that the site has now.`;
/** "2 settings here are changed from the site default." (row 2.145 step 5) */
export const changedCount = (n) => `${n === 1 ? '1 setting here is' : `${n} settings here are`} changed from the site default.`;
/** The site default's source, for a panel on a dashboard made from a ready-made one (row 2.145 step 5). */
export const madeFromReady = (label) => `The site default is how the ready-made “${label}” dashboard starts it.`;
/** The dashboard's own row, made from a ready-made one (row 2.145 step 5). */
export const rootMadeFrom = (label) => `Made from the ready-made “${label}”: its panels’ settings are compared with how that one starts them.`;
/** "Copied 2 changes. Send them to Code." -- the sentence the wording bar said (row 2.123), kept now that the editor is the one way in. */
export const copiedWords = (n) => `Copied ${n === 1 ? '1 change' : `${n} changes`}. Send them to Code.`;

/**
 * Why a chosen thing has no Transform section, in words (row 2.145 step 2). PURE.
 *   node        the tree's node (editor_targets.js): its kind and whether it is a thing in a panel
 *   sel         edit mode's selection for it (its `type`: 'room3d' for the 3D room)
 *   hasLayout   whether the dashboard has a layout of cells (else it is the one-at-a-time stage)
 */
export function transformWhy(node, sel = null, { hasLayout = true } = {}) {
  if (!node) return EDITOR_WORDS.stageTransform;
  if (node.kind === 'room') return EDITOR_WORDS.roomTransform;
  if (node.kind === 'piece') return sel?.type === 'room3d' ? EDITOR_WORDS.room3dTransform : EDITOR_WORDS.pieceFixed;
  if (node.targetId) return EDITOR_WORDS.partTransform;
  return hasLayout ? EDITOR_WORDS.slotTransform : EDITOR_WORDS.stageTransform;
}

const LEVELS = ['essential', 'standard', 'advanced'];
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const safe = (fn, fallback = null) => { try { const v = fn(); return v === undefined ? fallback : v; } catch { return fallback; } };
// (step 4: a page and its parts too -- chosen here, nothing on them is edit mode's.)
const GROUPISH = new Set(['dashboard', 'cell', 'group', 'page', 'pagesection']);
// (step 3) The site's words and "Words on this screen": chosen HERE, like a group (edit mode is left), since they are no
// panel's settings. A panel's own words ('words') are edit mode's part, chosen through it as before.
const WORDS_LOCAL = new Set([WORDS_KINDS.site, WORDS_KINDS.group]);
const VIEW_PRESSES = ['click', 'pointerdown', 'mousedown', 'touchstart'];
const HAS_LETTER = /\p{L}/u;
const TOOLS = ['undo', 'redo', 'add', 'duplicate', 'delete'];
const TOOL_LABELS = Object.freeze({ undo: 'Undo', redo: 'Redo', add: 'Add', duplicate: 'Duplicate', delete: 'Delete' });

/**
 * openSceneEditor(opts) -> { kind: 'scene', el, scan, close, isOpen, refresh, tree, selected, placedModel, choose }
 *   arr         the arrangement whose panels and room are edited (its `editPanel`, `editSelect`, `editing`, `editRecs`)
 *   bus         where edit mode publishes `edit/selected` and `edit/ended`
 *   mountIn     the element the editor's box is added to (the kiosk's own element)
 *   dashOpts    the options the host gives the edit windows (dashboard_editor.js openDashboardEditor): its baseLayout,
 *               its merge-save, its apply. Used for the placed panels' edit model, opened with no windows.
 *   level       'essential' | 'standard' | 'advanced', or a getter: which rows the inspector shows (the menu's level)
 *   notify(t)   a short spoken and shown notice (a refused Delete); absent: the status line alone
 *   onClose()   after it closed, any way
 *   onActivity() somebody chose something (a press in the view counts): the host's "nobody answering" wait restarts
 *   words       (row 2.145 step 3) open with the words shown (`?wording=1`, kiosk.js). Default false: a person turns them on.
 *   clipboard   where "Copy changes" writes (default the browser's); `now()` dates the copied lines. For the suite.
 *   pageRoot    (row 2.145 step 4) THE PAGE SCOPE: no arrangement, a page of the site instead (page_editor.js). Its tree is
 *               the page's parts and their words (`pageTargets`, page_targets.js -- handed in, so the kiosk, which never
 *               opens a page, never loads that file). Nothing in it is edit mode's; only words are changed.
 *   pageTargets { sections(root), rest(root), tree(root, { sections, words }) } (page_targets.js), with `pageRoot`
 *   list        (step 4) open with the list showing (default true); page_editor.js opens it hidden on a narrow screen
 *   siteDefaults (step 5) where this dashboard's site defaults come from (injectable; the kiosk hands it in):
 *               startOf(panelId) -> dashboards.js prebuiltStartOf for this dashboard, or null; madeFrom() -> { key, label }
 *               of the ready-made dashboard it was made from, or null. Absent: every panel's module defaults.
 *               (5c) client: the outbox (site_defaults.js createSiteDefaultsClient; a suite hands in a fake). Absent: the
 *               real one, made the first time an owner presses something -- nothing is fetched by opening the editor.
 *               (5d) layoutOf() -> dashboards.js prebuiltLayoutOf for this dashboard ({ key, label, layout } | null): the
 *               site default of a placed panel's and a part of a page's Transform. entryFor(changed) -> dashboards.js
 *               prebuiltDefaultEntry ({ entry, why }): an owner's save of the whole dashboard. Absent: neither offered.
 *   owner       (5c) this person is one of the site's owners (/api/me `site_owner`): "Save as the site default" and
 *               "Copy the saved defaults" are drawn. Default false. The server checks again on every save.
 *   adder       (row 2.145, adding a module, stage 1; 2026-11-02) the host's way to put a NEW module on this dashboard:
 *               add(type) -> Promise<{ ok, id, where: 'placed'|'corner'|'stage', why }>, the module added and the screen
 *               put together again; remove(id) -> Promise<{ ok, why }>, the same taken back (the editor's Undo). Absent:
 *               nothing is added from here (a preview, an embed, a page). (Stage 2) add(type, { settings }) also takes a
 *               scene's one choice; choose(nearPanelId) -> Promise<{ ok, type, settings } | { ok: false, cancelled, why }>
 *               is the chooser the toolbar's Add opens (kiosk.js: the Modules library). No `choose`: Add is off.
 */
export function openSceneEditor(opts = {}) {
  const { arr = null, bus = null, mountIn = null, dashOpts = null, level = 'standard', notify = null, onClose = null, onActivity = null,
    words: wordsAtOpen = false, clipboard = globalThis.navigator?.clipboard, now = () => new Date(),
    pageRoot = null, pageTargets = null, list: listAtOpen = true, siteDefaults = null, owner = false, adder = null, ownerWhy = '' } = opts;
  const pageScope = !arr && !!pageRoot && typeof pageTargets?.tree === 'function';
  if (!arr && !pageScope) throw new Error('openSceneEditor: an arrangement (or a page and its targets) is required');
  const doc = mountIn?.ownerDocument || pageRoot?.ownerDocument || (typeof document !== 'undefined' ? document : null);
  if (!doc) throw new Error('openSceneEditor: there is no page to draw on');
  const levelNow = () => { const v = safe(() => (typeof level === 'function' ? level() : level), 'standard'); return LEVELS.includes(v) ? v : 'standard'; };
  let closed = false;
  let box = null;
  let tree = null;
  let selectedId = ROOT_ID;
  let askingPrev = false, topBefore = 0;      // a question is showing (`sel.asking`), and where the settings were scrolled to before it
  let selectedPrev = null;        // (step 2) the row the inspector was last drawn for: its scroll is kept for the same one
  let chosenLocal = ROOT_ID;      // a row that is not a panel (the dashboard, a cell, a group): chosen here, not in edit mode
  let views = [];
  let lastNote = '';
  let scanKey = null;
  let scanIdx = -1;
  const offs = [];
  // (step 3) The words: shown or not, the scanner that finds them (only while shown), words pressed outside the panels,
  // each changed element's way back (`showWordsInPlace`), and which row each listed element is (for a press in the view).
  let wordsOn = false;
  let scanner = null;
  const clicked = [];
  const undoInPlace = new WeakMap();
  let leafByEl = new Map();
  const win = doc.defaultView || globalThis;
  const page = () => win.location?.pathname || '/';

  // ---- the placed panels' edit model: the edit windows' own, with no window open ----
  // (2026-11-02, adding a module) OPENED AGAIN after the screen is put together with a panel more or less: the model is
  // built once from the panels placed then, so a panel added later had no Transform, and every save was a list one short.
  // Its history starts again with it -- what was done before the add is not undone after it (the add's own Undo is).
  let placed = null;
  let offPlaced = null;
  function openPlaced() {
    if (pageScope) return;                 // (step 4) A page has no placed panels: no model.
    try { offPlaced?.(); } catch { /* gone */ }
    offPlaced = null;
    try { placed?.close(); } catch { /* gone */ }
    placed = null;
    try {
      const { onClose: _c, mountIn: _m, host: _h, windows: _w, onChange: hostChange, ...rest } = dashOpts || {};   // eslint-disable-line no-unused-vars
      placed = openDashboardEditor({
        ...rest, arr, host: doc.createElement('div'), windows: [], onClose: null,
        onChange: () => {
          try { hostChange?.(); } catch (err) { console.error('editor: host onChange', err); }
          render();
        },
      });
    } catch (err) { console.error('editor: the placed panels', err); placed = null; }
    // The toolbar follows the model AT ONCE (Undo lights the moment there is something to undo), not after the screen has
    // been moved (the host's onChange comes after its apply, a moment later): a quick second press must find it lit.
    // (row 2.145 step 5d) A change to the placed panels that is not a put back of ours is the newest thing done: the
    // toolbar's Undo is the model's again, not the last "Put back the site default".
    try { offPlaced = placed?.model?.subscribe?.((evt) => { if (evt && evt.type === 'items' && !puttingBack) putBackUndo = null; if (evt && evt.type === 'items' && box && !closed) { drawBar(tree?.nodes.get(selectedId) || null, editingNow()); paint(); } }) || null; }
    catch (err) { console.error('editor: following the placed model', err); }
  }
  openPlaced();
  const model = () => placed?.model || null;

  // ---- the box ----
  ensureEditCss(doc);
  ensureSceneCss(doc);
  box = doc.createElement('div');
  box.className = 'se';
  box.dataset.sceneEditor = '';
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', 'Editor');
  box.innerHTML = `<div class="se-bar" role="toolbar" aria-label="Editor tools" data-se-bar>
      <button type="button" class="se-btn n-btn is-soft em-btn em-done" data-se="done">Done</button>
      ${TOOLS.map((t) => `<button type="button" class="se-btn n-btn is-soft em-btn" data-se="${t}">${TOOL_LABELS[t]}</button>`).join('')}
      <button type="button" class="se-btn n-btn is-soft em-btn" data-se="words" aria-pressed="false">${EDITOR_WORDS.showWords}</button>
      ${dashOpts?.wiring ? '<button type="button" class="se-btn n-btn is-soft em-btn" data-se="wires" aria-expanded="false">Wires</button>' : ''}
      <button type="button" class="se-btn n-btn is-soft em-btn" data-se="list" aria-expanded="true">Hide the list</button>
      <span class="se-status" role="status" aria-live="polite" data-se-status></span>
      <span class="se-why" data-se-why></span>
    </div>
    <div class="se-main">
      <div class="se-tree" role="tree" aria-label="${pageScope ? 'What is on this page' : 'What is on this dashboard'}" data-se-tree></div>
      <div class="se-gap" aria-hidden="true"></div>
      <div class="se-ins" aria-label="Inspector" data-se-ins></div>
    </div>`;
  (mountIn || doc.body).append(box);
  const barEl = box.querySelector('[data-se-bar]');
  const treeEl = box.querySelector('[data-se-tree]');
  const insEl = box.querySelector('[data-se-ins]');
  const statusEl = box.querySelector('[data-se-status]');
  const whyEl = box.querySelector('[data-se-why]');
  // (step 4) Opened with the list put away (page_editor.js, on a narrow screen): "Show the list" brings it back.
  if (!listAtOpen) {
    treeEl.hidden = true;
    const lb = barEl.querySelector('[data-se="list"]');
    if (lb) { lb.setAttribute('aria-expanded', 'false'); lb.textContent = 'Show the list'; }
  }

  function note(text) {
    lastNote = String(text || '');
    if (statusEl) statusEl.textContent = lastNote;
    if (lastNote) { try { notify?.(lastNote); } catch { /* the line still says it */ } }
  }
  const activity = () => { try { onActivity?.(); } catch (err) { console.error('editor: activity', err); } };
  const editingNow = () => (pageScope ? null : safe(() => arr.editing(), null));
  // (step 4) What words are looked for in: the arrangement's panels, or a page's parts (and the rest of it) as last drawn.
  let pageRecs = [];
  const recsNow = () => (pageScope ? pageRecs : safe(() => arr.editRecs?.() || [], []) || []);
  const recOf = (id) => recsNow().find((r) => r && r.id === id) || null;
  const leaveEditMode = () => { const e = editingNow(); if (e) { try { arr.editPanel(e.id, false); } catch (err) { console.error('editor: leaving edit mode', err); } } };

  // =====================================================================================================
  // THE TOOLBAR: what each tool does for what is chosen, or why it does nothing here (said on the button and in the
  // line beside them -- a tool is never silently dead).
  // =====================================================================================================
  const on = (run) => ({ on: true, why: '', run });
  const off = (why) => ({ on: false, why, run: null });
  /** The chosen panel's `whole` target when it takes "Add a piece" (a room, a village's scene); else null. */
  function addTargetOf(panelId) {
    const rec = panelId ? recOf(panelId) : null;
    if (!rec) return null;
    return safe(() => targetsOf(rec).find((t) => t.whole && Array.isArray(t.fields) && t.fields.some((f) => f && f.key === 'addPiece')), null);
  }
  function toolsFor(node, editing) {
    // (step 3) Words chosen: the inspector's own buttons change them; every tool says so.
    if (node && WORDS_LOCAL.has(node.kind)) {
      const w = off(EDITOR_WORDS.wordsTools);
      return { undo: w, redo: w, add: w, duplicate: w, delete: w };
    }
    // (step 4) A page of the site: nothing on it is moved, copied or taken out from here.
    if (pageScope) { const p = off(EDITOR_WORDS.pageTools); return { undo: p, redo: p, add: p, duplicate: p, delete: p }; }
    const sel = editing ? safe(() => arr.editSelection(), null) : null;
    const act = (id) => (sel?.actions || []).find((a) => a.id === id && typeof a.run === 'function') || null;
    const m = model();
    const group = !node || !editing || GROUPISH.has(node.kind);
    const placedPanel = !group && !!node.place && !node.targetId && !!m && !!safe(() => m.item(node.panelId), null);
    const t = {};
    // Undo / Redo: the placed panels' history (also from the dashboard's own row: a panel taken out is undone there),
    // else the chosen thing's own Undo (a room's, a village's), else nothing to step back through.
    // (step 5) A "Put back the site default" just made on this thing comes FIRST: Undo takes it back (its settings have
    // no other history). (5d: before the placed panels' history too -- it is the newest thing done, and its Transform
    // part is a step of that history, which it takes back with the rest. A move of any placed panel afterwards forgets it.)
    if (!group && putBackUndo && putBackUndo.nodeId === node.id) {
      t.undo = on(() => undoPutBack());
      t.redo = off(EDITOR_WORDS.noRedo);
    } else if (placedPanel || (group && m)) {
      // (2026-11-02) A module added from here is undone after what was done to the panels since (the model's history
      // starts again at the add, so whatever it holds is newer).
      t.undo = m.canUndo() ? on(() => m.undo()) : addUndo ? on(() => { undoAdd(); }) : off(EDITOR_WORDS.nothingToUndo);
      t.redo = m.canRedo() ? on(() => m.redo()) : off(EDITOR_WORDS.nothingToRedo);
    } else if (group) {
      t.undo = off(EDITOR_WORDS.chooseFirst); t.redo = off(EDITOR_WORDS.chooseFirst);
    } else {
      // (step 4) A part of a page: its own Undo if its module has one (a room's), else what moving it back is.
      t.undo = act('undo') ? on(() => act('undo').run()) : off(node.pagePart && !node.targetId ? EDITOR_WORDS.pageUndo : EDITOR_WORDS.noHistory);
      t.redo = off(EDITOR_WORDS.noRedo);
    }
    // Delete
    if (group) t.delete = off(EDITOR_WORDS.chooseFirst);
    else if (placedPanel) {
      t.delete = on(() => {
        const id = node.panelId;
        leaveEditMode();
        if (!m.remove(id)) note('It is locked, so it was not taken out.');
      });
    } else if (act('remove')) t.delete = on(() => act('remove').run());
    else if (node.kind === 'panel' && node.pagePart) t.delete = off(EDITOR_WORDS.pagePartDelete);
    else if (node.kind === 'panel' && !node.place) t.delete = off(EDITOR_WORDS.slotDelete);
    else t.delete = off(EDITOR_WORDS.cannotTakeOut);
    // Duplicate
    if (group) t.duplicate = off(EDITOR_WORDS.chooseFirst);
    else if (act('copy')) t.duplicate = on(() => act('copy').run());
    else if (node.kind === 'panel') t.duplicate = off(EDITOR_WORDS.copyModule);
    else if (node.kind === 'piece') t.duplicate = off(EDITOR_WORDS.copyPiece);
    else t.duplicate = off(EDITOR_WORDS.cannotCopy);
    // Add: into the chosen room or scene (its own "Add a piece" row, chosen and put under the cursor). Anything else
    // (2026-11-02, stage 2): a new module on this dashboard, chosen in the library the host opens (`adder.choose`) in
    // the chosen panel's place -- or the first panel's, for the dashboard, a cell or a group.
    const into = !group && node.panelId && addTargetOf(node.panelId) ? node.panelId : null;
    const near = !group && node.panelId ? node.panelId : null;
    t.add = into ? on(() => addInto(into))
      : canChoose() ? on(() => { chooseAndAdd(near); })
        : off(EDITOR_WORDS.addHere);
    return t;
  }
  // =====================================================================================================
  // THE SITE'S DEFAULT (row 2.145 step 5). Putting back writes through the selection's own `patch` (the panel's row, one
  // write), and remembers what was there for the toolbar's Undo -- one step, for the thing it was done on.
  // =====================================================================================================
  let putBackUndo = null;          // { nodeId, patch } -- the patch that puts back what was there
  let renderTimer = null;
  /** Draw everything again once the press that asked is done (a row's own listener has already drawn its rows). */
  function laterRender() {
    if (closed || renderTimer !== null) return;
    renderTimer = win.setTimeout(() => { renderTimer = null; if (!closed) render(); }, 0);
  }
  /** Put `fields` of `node` (its selection `sel`) back to the site default. One field: only if it is changed. */
  function putBack(node, sel, fields, start) {
    if (closed || !node || !sel || typeof sel.patch !== 'function') return false;
    const vals = safe(() => sel.values(), {}) || {};
    const patch = fields.length === 1 ? (isChanged(fields[0], vals, start) ? putBackPatch(fields[0], start) : {})
      : putBackAllPatch(fields, vals, start);
    if (!Object.keys(patch).length) { note(EDITOR_WORDS.putBackNothing); return false; }
    const before = undoPatchFor(patch, vals);
    if (!sel.patch(patch)) return false;
    putBackUndo = { nodeId: node.id, patch: before };
    note(EDITOR_WORDS.putBackDone);
    laterRender();
    return true;
  }
  function undoPutBack() {
    const u = putBackUndo;
    putBackUndo = null;
    if (!u) return false;
    const node = tree?.nodes.get(u.nodeId) || null;
    let ok = false;
    // (step 5d) A placed panel's Transform was put back through the edit model: its own Undo takes that step back.
    if (u.modelStep) ok = writing(() => model()?.undo?.() === true) || ok;
    if (u.tpatch) { const tf = safe(() => node?.transform?.(), null); ok = (!!tf && writing(() => tf.patch(u.tpatch) === true)) || ok; }
    if (u.patch) { const sel = safe(() => node?.fields?.(), null); ok = !!sel?.patch?.(u.patch) || ok; }
    if (!ok) return false;
    note(EDITOR_WORDS.putBackUndone);
    return true;
  }

  // ---- (row 2.145 step 5d) A PLACED PANEL'S AND A PART OF A PAGE'S TRANSFORM, against the site default ----
  // `tdefs` is the node's transformDefaults() (editor_targets.js): { values, write, from }. A row is changed when it HAS a
  // site default and its value differs from it (numbers to a tenth). Putting back writes through the Transform's own
  // `patch`: the edit model's ONE step for a placed panel (so its Undo is the model's, as for every move of it), the
  // part's place and height for a part of a page (remembered here for the toolbar's Undo, which a part has no other of).
  let puttingBack = false;          // a write of our own is under way: the placed model's event is not somebody's move
  function writing(fn) { puttingBack = true; try { return safe(fn, false); } finally { puttingBack = false; } }
  const hasKey = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const tfRowChanged = (tdefs, key, vals) => hasKey(tdefs?.values, key) && !sameTransformValue(vals?.[key], tdefs.values[key]);
  const tfChangedKeys = (tf, tdefs) => { const vals = safe(() => tf.values(), {}) || {}; return Object.keys(tdefs?.values || {}).filter((k) => tfRowChanged(tdefs, k, vals)); };
  /** What putting back `keys` (all of them: null) of a Transform writes, and what was there. */
  function transformPatch(tf, tdefs, keys = null) {
    const vals = safe(() => tf.values(), {}) || {};
    const patch = {};
    const before = {};
    for (const k of (keys || Object.keys(tdefs.values)).filter((x) => tfRowChanged(tdefs, x, vals))) {
      patch[k] = hasKey(tdefs.write, k) ? tdefs.write[k] : tdefs.values[k];
      before[k] = vals[k];
    }
    return { patch, before };
  }
  /** A Transform's rows `keys` put back to the site default (one row's own button). */
  function putBackTransform(node, tf, tdefs, keys) {
    if (closed || !node || !tf || typeof tf.patch !== 'function' || !tdefs) return false;
    const { patch, before } = transformPatch(tf, tdefs, keys);
    if (!Object.keys(patch).length) { note(EDITOR_WORDS.putBackNothing); return false; }
    if (!writing(() => tf.patch(patch) === true)) { note(EDITOR_WORDS.putBackRefused); laterRender(); return false; }
    putBackUndo = tf.type === 'placed' ? null : { nodeId: node.id, tpatch: before };
    note(EDITOR_WORDS.putBackDone);
    laterRender();
    return true;
  }
  /** The Site default section's "Put back the site default": everything changed on the chosen thing -- its settings (as
   *  5b) and its Transform (5d) -- one press, and one Undo. */
  function putBackAll(node) {
    if (closed || !node) return false;
    const defs = safe(() => node.defaults?.(), null);
    const settings = editingNow() ? splitSelection(safe(() => arr.editSelection(), null)).settings : null;
    let sPatch = {};
    let sBefore = null;
    if (defs?.stateRow && settings && typeof settings.patch === 'function') {
      const vals = safe(() => settings.values(), {}) || {};
      sPatch = putBackAllPatch(shownFields(settings), vals, defs.start);
      sBefore = undoPatchFor(sPatch, vals);
    }
    const tdefs = safe(() => node.transformDefaults?.(), null);
    const tf = tdefs ? safe(() => node.transform?.(), null) : null;
    const t = tf && typeof tf.patch === 'function' ? transformPatch(tf, tdefs) : { patch: {}, before: {} };
    const hasS = Object.keys(sPatch).length > 0;
    const hasT = Object.keys(t.patch).length > 0;
    if (!hasS && !hasT) { note(EDITOR_WORDS.putBackNothing); return false; }
    const tOk = hasT ? writing(() => tf.patch(t.patch) === true) : false;
    const sOk = hasS ? settings.patch(sPatch) === true : false;
    if (!tOk && !sOk) { note(EDITOR_WORDS.putBackRefused); laterRender(); return false; }
    putBackUndo = { nodeId: node.id, patch: sOk ? sBefore : null,
      tpatch: tOk && tf.type !== 'placed' ? t.before : null, modelStep: tOk && tf.type === 'placed' };
    note(hasT && !tOk ? EDITOR_WORDS.putBackPart : EDITOR_WORDS.putBackDone);
    laterRender();
    return true;
  }
  /** The rows of `sel` shown at the menu's level, as fields: what "N changed" counts and "Put back" puts back. */
  const shownFields = (sel) => safe(() => optionRows(sel, { level: levelNow() }).map((r) => r.field), []) || [];

  // ---- (row 2.145 step 5c) THE SITE'S OWNERS: save as the site default, queued for Code (site_defaults.js) ----
  let ownerNow = owner === true;
  // (note GS) Why not, when the server said (site_owner.py `owner_status`): 'screen-key' or 'not-listed' is said under Site
  // default; 'none-set' (a site with no owners) and '' (not asked) say nothing.
  let whyNot = typeof ownerWhy === 'string' ? ownerWhy : '';
  const whyNotWords = () => (ownerNow ? '' : whyNot === 'screen-key' ? EDITOR_WORDS.notOwnerScreenKey
    : whyNot === 'not-listed' ? EDITOR_WORDS.notOwnerListed : '');
  let outbox = null;
  const client = () => outbox || (outbox = siteDefaults?.client || createSiteDefaultsClient());
  let saveSaid = null;            // { nodeId, text }: the Site default section's own line for the last save
  /** Save the chosen thing as a whole (a room, a village scene, a Town place) as the site default. */
  async function saveSiteDefault(node = tree?.nodes.get(selectedId) || null) {
    if (closed || !node) return false;
    const defs = safe(() => node.defaults?.(), null);
    const entry = ownerNow ? safe(() => defs?.saveAs?.(), null) : null;
    if (!entry) { note(EDITOR_WORDS.cannotSave); return false; }
    saveSaid = { nodeId: node.id, text: SITE_DEFAULT_WORDS.saving };
    note(SITE_DEFAULT_WORDS.saving);
    refreshSiteDefault();
    const r = await client().save(entry);
    if (closed) return r.ok;
    saveSaid = { nodeId: node.id, text: r.ok ? SITE_DEFAULT_WORDS.saved : r.why };
    note(saveSaid.text);
    refreshSiteDefault();
    return r.ok;
  }
  /** Save this page's word changes (the draft list's, for this page) as the site default; kept, they leave the list. */
  async function saveWordsAsDefault() {
    if (closed || !ownerNow) return false;
    const rows = readChanges().filter((c) => c.page === page()).map((c) => ({ page: c.page, old: c.old, new: c.new }));
    if (!rows.length) { note(EDITOR_WORDS.nothingToSave); return false; }
    note(SITE_DEFAULT_WORDS.saving);
    const r = await client().saveWords(rows);
    if (closed) return r.ok;
    if (!r.ok) { note(r.why); return false; }
    // Saved for the site: the suggestions here are done (a change back to the original drops it, wording_edit.js).
    for (const c of rows) recordChange({ page: c.page, old: c.old, now: c.old });
    note(EDITOR_WORDS.wordsSaved);
    render();
    return true;
  }
  /** Copy what is waiting (the server's own copy text) for Code. */
  async function copySaved() {
    if (closed || !ownerNow) return null;
    const r = await client().list();
    if (closed) return null;
    if (!r.ok) { note(r.why); return null; }
    const saves = Array.isArray(r.data?.saves) ? r.data.saves : [];
    if (!saves.length) { note(EDITOR_WORDS.noneSaved); return ''; }
    const text = String(r.data?.copy || '');
    try {
      if (!clipboard?.writeText) throw new Error('no clipboard');
      await clipboard.writeText(text);
      note(copiedSaved(saves.length));
    } catch { note(EDITOR_WORDS.noCopy); }
    return text;
  }
  /** Take out of the waiting list the ones the site already has (the server marks them `in_site`). */
  async function tidySaved() {
    if (closed || !ownerNow) return 0;
    const r = await client().list();
    if (closed) return 0;
    if (!r.ok) { note(r.why); return 0; }
    const done = (Array.isArray(r.data?.saves) ? r.data.saves : []).filter((s) => s && s.in_site === true);
    let n = 0;
    for (const s of done) { const w = await client().withdraw(s.id); if (w.ok) n += 1; }
    if (!closed) note(done.length ? tidied(n) : EDITOR_WORDS.tidyNone);
    return n;
  }
  /** (step 5d) Each panel's settings that differ from the site default, by its id: { <id>: { <key>: value in force } }.
   *  Only panels made with a ready-made start (`defaults().start`), only settings their module declares and that can be
   *  compared (site_defaults.js: never a secret, never a read-only row), EVERY one of them -- not only the menu's level: a
   *  save is the dashboard as it is. */
  function changedStates() {
    const out = {};
    for (const n of tree?.list || []) {
      if (n.kind !== 'panel' || n.targetId || !n.panelId) continue;
      const defs = safe(() => n.defaults?.(), null);
      if (!defs?.stateRow || !defs.start) continue;
      const sel = safe(() => n.fields(), null);
      if (!sel) continue;
      const vals = safe(() => sel.values(), {}) || {};
      const ch = Object.fromEntries(changedFields(sel.fields || [], vals, defs.start).map((f) => [f.key, fieldValue(f, vals)]));
      // A part of a page's height is kept on the panel's own row too (not a setting its module declares): when it is
      // changed from the site default, it is part of the panel's start as well, so the page saved is the page as it is.
      if (n.pagePart) {
        const tdefs = safe(() => n.transformDefaults?.(), null);
        const tf = tdefs ? safe(() => n.transform?.(), null) : null;
        if (tf && tfChangedKeys(tf, tdefs).includes(PAGE_HEIGHT_KEY)) ch[PAGE_HEIGHT_KEY] = safe(() => tf.values()[PAGE_HEIGHT_KEY], null);
      }
      if (Object.keys(ch).length) out[n.panelId] = ch;
    }
    return out;
  }
  /** (step 5d) An owner, on the dashboard's own row: this dashboard as its ready-made one's site default (`dashboards`,
   *  [its key]), queued for Code like every other save. The entry is the host's to make (`siteDefaults.entryFor`,
   *  dashboards.js prebuiltDefaultEntry): it knows the dashboard's stamp and its look. */
  async function saveDashboardDefault() {
    if (closed || !ownerNow || typeof siteDefaults?.entryFor !== 'function') return false;
    const got = safe(() => siteDefaults.entryFor(changedStates()), null);
    if (!got?.entry) {
      saveSaid = { nodeId: ROOT_ID, text: got?.why || EDITOR_WORDS.cannotSave };
      note(saveSaid.text);
      fillDashboardDefault();
      return false;
    }
    saveSaid = { nodeId: ROOT_ID, text: SITE_DEFAULT_WORDS.saving };
    note(SITE_DEFAULT_WORDS.saving);
    fillDashboardDefault();
    const r = await client().save(got.entry);
    if (closed) return r.ok;
    saveSaid = { nodeId: ROOT_ID, text: r.ok ? SITE_DEFAULT_WORDS.saved : r.why };
    note(saveSaid.text);
    fillDashboardDefault();
    return r.ok;
  }
  function setOwner(v, why = undefined) {
    const want = v === true;
    const whyChanged = typeof why === 'string' && why !== whyNot;
    if (typeof why === 'string') whyNot = why;
    if (closed || (want === ownerNow && !whyChanged)) return ownerNow;
    ownerNow = want;
    render();
    return ownerNow;
  }

  // =====================================================================================================
  // *** A NEW MODULE ON THIS DASHBOARD (row 2.145, adding a module, stage 1; 2026-11-02). *** The host adds it and puts
  // the screen together again (`adder.add`); then the placed model is opened again (it is built once, from the panels
  // placed then) and the new panel is chosen, so where it is and its size are what is on show. A corner clock or mirror,
  // or a screen that shows one thing at a time, has nothing here to choose: the status line says where it went. Undo
  // takes it off the screen again (`adder.remove`), after anything done to the panels since. WHAT IS ADDED (stage 2,
  // 2026-11-02) is chosen in the Modules library the host opens (`adder.choose`, kiosk.js `chooseFromEditor`): the
  // toolbar's Add, with anything but a room or a scene chosen. Option A of Mike's list 2026-11-02 item 14, built as the
  // default while he decides (proposal_editor_add_module_20261102.md); B would be a list in the dashboard's row instead.
  // =====================================================================================================
  let addUndo = null;              // { id, where }: the module the last add put on this dashboard
  let adding = false;
  const canChoose = () => !pageScope && !!adder && typeof adder.choose === 'function' && typeof adder.add === 'function';
  /** Add: the library opens; a pick is added (`addModule`); Cancel, back or its wait adds nothing. */
  async function chooseAndAdd(near = null) {
    if (closed) return { ok: false, why: '' };
    if (!canChoose()) { note(EDITOR_WORDS.addHere); return { ok: false, why: EDITOR_WORDS.addHere }; }
    if (adding) { note(EDITOR_WORDS.addBusy); return { ok: false, why: EDITOR_WORDS.addBusy }; }
    adding = true;
    note(EDITOR_WORDS.choosing);
    let pick = null;
    try { pick = await adder.choose(near); } catch (err) { console.error('editor: choosing a module', err); pick = null; }
    adding = false;
    if (closed) return { ok: false, why: '' };
    if (!pick || !pick.ok || !pick.type) {
      const why = pick?.cancelled ? EDITOR_WORDS.addCancelled : (pick?.why || EDITOR_WORDS.addFailed);
      note(why);
      render();
      return { ok: false, why };
    }
    return addModule(pick.type, pick.settings || null);
  }
  async function addModule(type, settings = null) {
    if (closed) return { ok: false, why: '' };
    if (pageScope || !adder || typeof adder.add !== 'function') { note(EDITOR_WORDS.addHere); return { ok: false, why: EDITOR_WORDS.addHere }; }
    if (adding) return { ok: false, why: EDITOR_WORDS.addBusy };
    adding = true;
    note(EDITOR_WORDS.adding);
    let r = null;
    try { r = await adder.add(type, settings ? { settings } : undefined); } catch (err) { console.error('editor: adding a module', err); r = null; }
    adding = false;
    if (closed) return r || { ok: false, why: '' };
    if (!r || !r.ok) { const why = r?.why || EDITOR_WORDS.addFailed; note(why); render(); return { ok: false, why }; }
    openPlaced();
    putBackUndo = null;
    addUndo = { id: r.id, where: r.where };
    const said = r.where === 'corner' ? EDITOR_WORDS.addedCorner : r.where === 'stage' ? EDITOR_WORDS.addedStage : EDITOR_WORDS.added;
    if (r.where === 'placed' && r.id) choose(nodeIdFor(r.id));
    else render();
    note(said);
    return r;
  }
  async function undoAdd() {
    const u = addUndo;
    if (closed || !u || !adder || typeof adder.remove !== 'function') return false;
    if (adding) { note(EDITOR_WORDS.addBusy); return false; }
    addUndo = null;
    const e = editingNow();
    if (e && e.id === u.id) leaveEditMode();
    // (stage 2) Busy while the screen is put together again: an Add pressed meanwhile would open the library over a panel
    // that the rebuild then takes away (found by kiosk_test).
    adding = true;
    let r = null;
    try { r = await adder.remove(u.id); } catch (err) { console.error('editor: taking an added module back', err); r = null; }
    adding = false;
    if (closed) return !!r?.ok;
    if (!r || !r.ok) { addUndo = u; note(r?.why || EDITOR_WORDS.addUndoFailed); render(); return false; }
    openPlaced();
    chosenLocal = ROOT_ID;
    render();
    note(EDITOR_WORDS.addUndone);
    return true;
  }
  function addInto(panelId) {
    try { arr.editPanel(panelId, true); arr.editSelect(null); } catch (err) { console.error('editor: add', err); return; }
    const b = insEl.querySelector('[data-se-sec="s"] [data-em-focus="addPiece:p"]');
    if (!b) return;
    if (scanKey !== null) { scanKey = keyOf(b); paint(); }
    try { b.focus({ preventScroll: true }); } catch { /* not focusable */ }
  }
  function runTool(id) {
    if (closed) return;
    const node = tree?.nodes.get(selectedId) || null;
    const t = toolsFor(node, editingNow())[id];
    if (!t) return;
    if (!t.on) { note(t.why); return; }
    note('');
    try { t.run(); } catch (err) { console.error(`editor: ${id}`, err); }
    render();
  }

  // =====================================================================================================
  // CHOOSING A ROW.
  // =====================================================================================================
  function choose(nodeId) {
    if (closed || !tree) return false;
    const n = tree.nodes.get(nodeId);
    if (!n) return false;
    note('');
    if (GROUPISH.has(n.kind) || WORDS_LOCAL.has(n.kind)) {
      chosenLocal = n.id;
      if (editingNow()) leaveEditMode();    // edit mode's `edit/ended` draws it again
      // (step 4) A part of a page chosen in the list is brought into view on the page (the view is the page itself).
      if (n.kind === 'pagesection' && n.el?.isConnected) { try { n.el.scrollIntoView?.({ block: 'nearest' }); } catch { /* not laid out */ } }
      render();
      return true;
    }
    chosenLocal = ROOT_ID;
    let ok = false;
    try { ok = arr.editPanel(n.panelId, true) !== false && !!editingNow(); } catch (err) { console.error('editor: choose', err); ok = false; }
    if (!ok) { note('That one cannot be edited from here.'); render(); return false; }
    try { arr.editSelect(n.targetId || null); } catch (err) { console.error('editor: choose', err); }
    render();
    return true;
  }

  // =====================================================================================================
  // DRAWING. Each draw is from what is there NOW (the tree is built again): a room drawn again, a piece taken out, a
  // panel placed or removed all show without anybody telling this.
  // =====================================================================================================
  /** The tree as it is now: with the words while they are shown (step 3), else exactly steps 1 and 2's. */
  function buildNow() {
    if (pageScope) {
      // (step 4) A page: its parts found again on every draw (a part opened or shown since is in it), each a stand-in
      // panel record { id, el } for the words, plus the rest of the page. page_targets.js never throws.
      const sections = safe(() => pageTargets.sections(pageRoot), []) || [];
      pageRecs = [...sections, ...[safe(() => pageTargets.rest?.(pageRoot), null)].filter(Boolean)];
      const pageWords = wordsOn ? wordsSource({ recs: pageRecs, profileName: '', scanner, page: page(), drafts: readChanges(), clicked }) : null;
      return safe(() => pageTargets.tree(pageRoot, { sections, words: pageWords }), null);
    }
    const words = wordsOn ? wordsSource({
      recs: safe(() => arr.editRecs?.() || [], []) || [], profileName: safe(() => arr.profile()?.name, '') || '',
      scanner, page: page(), drafts: readChanges(), clicked,
    }) : null;
    const startOf = typeof siteDefaults?.startOf === 'function' ? (id) => siteDefaults.startOf(id) : null;
    // (step 5d) Where the ready-made dashboard puts its panels: a placed panel's and a part of a page's site default.
    const siteLayout = typeof siteDefaults?.layoutOf === 'function' ? () => siteDefaults.layoutOf() : null;
    return safe(() => buildTree(arr, { placedModel: model(), words, startOf, siteLayout }), null);
  }
  /** Keep a built tree, and which row each listed element is (a press on words in the view finds its row by it). */
  function keepTree(next) {
    tree = next || { root: null, nodes: new Map(), list: [] };
    leafByEl = new Map();
    for (const n of tree.list) if (n.kind === WORDS_KINDS.site && n.words?.el) leafByEl.set(n.words.el, n.id);
  }
  function render() {
    if (closed || !box) return;
    const focusKey = doc.activeElement && box.contains(doc.activeElement) ? keyOf(doc.activeElement) : null;
    keepTree(buildNow());
    const editing = editingNow();
    let id = editing ? nodeForEditing(tree, editing) : null;
    if (!id) id = tree.nodes.has(chosenLocal) ? chosenLocal : ROOT_ID;
    selectedId = id;
    const node = tree.nodes.get(id) || null;
    // (step 2) Drawn again for the SAME thing, the inspector and the list stay where they were scrolled to (a press
    // low in a long list of rows must not jump it to the top). A different thing starts at the top.
    const sameThing = id === selectedPrev;
    const insTop = sameThing ? insEl.scrollTop : 0;
    const treeTop = treeEl.scrollTop;
    selectedPrev = id;
    // A question (Save, Delete) starts at the top, its answers under it; answered, the settings are back where they were.
    const asks = asksNow();
    if (asks && !askingPrev) topBefore = insTop;
    const top = !sameThing || (asks && !askingPrev) ? 0 : askingPrev && !asks ? topBefore : insTop;
    askingPrev = asks;
    insEl.toggleAttribute('data-se-asking', asks);
    box.toggleAttribute('data-se-asks', asks);
    drawBar(node, editing);
    drawTree();
    drawInspector(node, editing);
    try { insEl.scrollTop = top; treeEl.scrollTop = treeTop; } catch { /* not laid out */ }
    keepInView();
    paint();
    if (focusKey) { const n = stops(true).find((b) => keyOf(b) === focusKey); try { n?.focus({ preventScroll: true }); } catch { /* gone */ } }
  }
  const asksNow = () => !!editingNow() && safe(() => arr.editSelection(), null)?.asking === true;
  function drawBar(node, editing) {
    const t = toolsFor(node, editing);
    const why = new Map();      // a reason -> the tools it is for
    for (const id of TOOLS) {
      const b = barEl.querySelector(`[data-se="${id}"]`);
      if (!b) continue;
      b.disabled = !t[id].on;
      b.title = t[id].on ? TOOL_LABELS[id] : t[id].why;
      if (!t[id].on) why.set(t[id].why, [...(why.get(t[id].why) || []), TOOL_LABELS[id]]);
    }
    // The reasons, said once in a line (a disabled button cannot be pressed to ask why). (row 2.145 step 4: a reason
    // several tools share is said once, after their names -- on a page all five share one, and five copies of it took
    // half a phone's screen.)
    whyEl.textContent = [...why].map(([text, names]) => `${names.join(', ')}: ${text}`).join('  ');
    statusEl.textContent = lastNote;
  }
  function drawTree() {
    treeEl.innerHTML = tree.list.map((n) => `<button type="button" class="se-row" role="treeitem" data-se-node="${esc(n.id)}"
      data-se-kind="${esc(n.kind)}" aria-level="${n.depth + 1}" aria-selected="${n.id === selectedId}" style="--se-d:${n.depth}">${esc(n.label)}</button>`).join('');
  }
  function section(key, sel, { typed = false, defaults = null } = {}) {
    const wrap = doc.createElement('section');
    wrap.className = 'se-sec';
    wrap.dataset.seSec = key;
    const host = doc.createElement('div');
    wrap.append(host);
    insEl.append(wrap);
    // (row 2.145 step 2) Transform's numbers can be TYPED as well as stepped: a box between ‹ and › (edit_mode.js
    // renderOptions `typed`). Never a switch stop (stops() below takes buttons and links only).
    // (step 5) `defaults`: each changed row says so and has its own "Put back the site default".
    views.push(renderOptions(host, sel, { level: levelNow(), onDone: null, typed, defaults }));
  }
  function plain(key, title, text) {
    const wrap = doc.createElement('section');
    wrap.className = 'se-sec';
    wrap.dataset.seSec = key;
    wrap.innerHTML = `<div class="em-opts"><strong class="em-title">${esc(title)}</strong><p class="em-help">${esc(text)}</p></div>`;
    insEl.append(wrap);
  }
  function drawInspector(node, editing) {
    for (const v of views) { try { v.destroy(); } catch { /* gone */ } }
    views = [];
    insEl.innerHTML = '';
    const head = doc.createElement('div');
    head.className = 'se-head em-opts';
    insEl.append(head);
    if (node && WORDS_LOCAL.has(node.kind)) { drawWords(node, head); return; }
    if (!node || !editing || GROUPISH.has(node.kind)) {
      // The dashboard, a cell, a group: what it is, in words. Nothing to set on them in step 1.
      let help = EDITOR_WORDS.rootHelp;
      if (node?.kind === 'cell') {
        const panel = node.children()[0];
        help = panel ? `${panel.label}. ${EDITOR_WORDS.cellHelp}` : EDITOR_WORDS.emptyCell;
      } else if (node?.kind === 'group') help = EDITOR_WORDS.groupHelp;
      // (step 4) A page of the site, and one of its parts.
      else if (node?.kind === 'page') help = EDITOR_WORDS.pageRootHelp;
      else if (node?.kind === 'pagesection') help = EDITOR_WORDS.pageSectionHelp;
      else {
        const L = safe(() => arr.layout(), null);
        if (L) help = `Laid out as “${preset(L.preset).label}”. ${preset(L.preset).page ? EDITOR_WORDS.pagePartsHelp : help}`;
        // (step 5) Where its site default comes from: the ready-made dashboard it was made from, or each module's own.
        if (!pageScope && (!node || node.kind === 'dashboard')) {
          const made = safe(() => siteDefaults?.madeFrom?.(), null);
          help = `${help} ${made?.label ? rootMadeFrom(made.label) : EDITOR_WORDS.rootNotMade}`;
        }
      }
      // (note GS) An owner is told so, plainly, on the dashboard's own row; and when the dashboard has nothing to save whole.
      const isDash = !pageScope && (!node || node.kind === 'dashboard');
      const madeNow = isDash ? safe(() => siteDefaults?.madeFrom?.(), null) : null;
      const ownerLines = ownerNow && (isDash || node?.kind === 'page')
        ? `<p class="em-help" data-se-owner>${esc(EDITOR_WORDS.ownerSignedIn)}</p>${isDash && !madeNow?.label
          ? `<p class="em-help" data-se-owner-none>${esc(EDITOR_WORDS.ownerNoDashboardDefault)}</p>` : ''}` : '';
      head.innerHTML = `<strong class="em-title" data-se-title>${esc(node?.label || (pageScope ? 'This page' : 'This dashboard'))}</strong><p class="em-help" data-se-help>${esc(help)}</p>${ownerLines}`;
      // (5d) An owner, a dashboard made from a ready-made one: save it whole as that one's site default.
      if (ownerNow && !pageScope && (!node || node.kind === 'dashboard')) drawDashboardDefault();
      // (5c) The site's owners: what is waiting for Code, on the dashboard's or the page's own row.
      if (ownerNow && (!node || node.kind === 'dashboard' || node.kind === 'page')) drawSaved();
      return;
    }
    const sel = safe(() => arr.editSelection(), null);
    head.innerHTML = `<strong class="em-title" data-se-title>${esc(sel?.label || node.label)}</strong>${sel?.help ? `<p class="em-help" data-se-help>${esc(sel.help)}</p>` : ''}`;
    const split = splitSelection(sel);
    // A QUESTION: only it and its answers. With the place and size rows between them, the answers were below the edge on a phone.
    if (sel?.asking) { if (split.settings) section('s', split.settings); freshHead(); return; }
    // TRANSFORM first: a placed panel's (the edit model's), else a piece's own rows, else why it has none. Both are
    // presented one way (editor_targets.js presentTransform), and its numbers take typing (step 2).
    // (step 4) ...or a part of a page's: its place on the page and its height (editor_targets.js pagePartTransformSel).
    const tf = (node.place || node.pagePart) && !node.targetId ? safe(() => node.transform(), null) : split.transform;
    // (step 5d) A placed panel's or a part of a page's Transform rows are compared with the site default too (where the
    // ready-made dashboard puts it, editor_targets.js transformDefaults), each changed row with its own Put back.
    const tdefs = tf && (node.place || node.pagePart) && !node.targetId ? safe(() => node.transformDefaults?.(), null) : null;
    const tfDefaults = tdefs ? {
      words: SITE_DEFAULT_WORDS,
      changed: (f, vals) => tfRowChanged(tdefs, f.key, vals),
      siteShown: (f) => displayValue(f, tdefs.values[f.key]),
      putBack: (f) => { putBackTransform(node, tf, tdefs, [f.key]); },
    } : null;
    if (tf) section('t', tf, { typed: true, defaults: tfDefaults });
    else plain('t', 'Transform', transformWhy(node, sel, { hasLayout: !!safe(() => arr.layout(), null) }));
    // ...then its own settings (and its buttons: Take it out, Copy as the default...).
    // (step 5) Compared with the site's default when they are the panel's own row (node.defaults(), site_defaults.js).
    const defs = safe(() => node.defaults?.(), null);
    // (5c) For an owner, "Copy as the default" becomes the Site default section's "Save as the site default": the same
    // entry, kept for Code by the server instead of copied by hand. Everybody else keeps the copy.
    const settings = ownerNow && typeof defs?.saveAs === 'function' && split.settings
      ? { ...split.settings, actions: (split.settings.actions || []).filter((a) => a.id !== 'default') } : split.settings;
    const cmp = defs && defs.stateRow && settings ? defs : null;
    const rowDefaults = cmp ? {
      words: SITE_DEFAULT_WORDS,
      changed: (f, vals) => isChanged(f, vals, cmp.start),
      siteShown: (f, vals) => displayValue(f, siteDefaultValue(f, vals, cmp.start)),
      putBack: (f) => { putBack(node, settings, [f], cmp.start); },
    } : null;
    if (settings && (settings.fields.length || (settings.actions || []).length)) section('s', settings, { defaults: rowDefaults });
    // (step 3) A panel's own words: the same rows (its Words row is above), and what they are, in words.
    if (node.kind === WORDS_KINDS.own) plain('w', 'Words', EDITOR_WORDS.ownWords);
    // (step 5) The site default, for this thing as a whole.
    if (defs || tdefs) drawSiteDefault(node, settings, defs);
  }
  /** (row 2.145 step 5) The "Site default" section: where the site default comes from, how many rows are changed from it,
   *  and "Put back the site default" for all of them at once. A thing that keeps its own values (a room piece) says
   *  whose site default it is part of. */
  function drawSiteDefault(node, settings, defs) {
    const wrap = doc.createElement('section');
    wrap.className = 'se-sec';
    wrap.dataset.seSec = 'd';
    insEl.append(wrap);
    fillSiteDefault(wrap, node, settings, defs);
  }
  function fillSiteDefault(wrap, node, settings, defs) {
    let text = defs ? EDITOR_WORDS.siteDefaultOwnValues : '';
    let n = 0;
    // (5c) A thing that is saved as a whole (a room, a village scene, a Town place): its site default is the site's own.
    const canSave = typeof defs?.saveAs === 'function';
    if (defs?.stateRow && settings) {
      n = changedFields(shownFields(settings), safe(() => settings.values(), {}) || {}, defs.start).length;
      text = `${defs.from?.label ? madeFromReady(defs.from.label) : EDITOR_WORDS.siteDefaultModule} ${n ? changedCount(n) : EDITOR_WORDS.siteDefaultSame}`;
    } else if (canSave) text = ownerNow ? EDITOR_WORDS.siteDefaultWholeOwner : EDITOR_WORDS.siteDefaultWhole;
    // (step 5d) Its Transform (a placed panel, a part of a page): the same or changed, put back with the rest.
    const tdefs = safe(() => node.transformDefaults?.(), null);
    const tf = tdefs ? safe(() => node.transform?.(), null) : null;
    const tn = tf ? tfChangedKeys(tf, tdefs).length : 0;
    if (tf) text = `${text} ${tn ? EDITOR_WORDS.transformChanged : EDITOR_WORDS.transformSame}`.trim();
    const save = ownerNow && canSave;
    const said = save && saveSaid && saveSaid.nodeId === node.id ? saveSaid.text : '';
    // (note GS) Plainly: an owner on something with nothing of its own to save; a person who is not an owner, and why.
    const why = canSave ? whyNotWords() : '';
    const none = ownerNow && !canSave && defs?.stateRow ? EDITOR_WORDS.ownerNoPanelDefault : '';
    wrap.innerHTML = `<div class="em-opts" role="group" aria-label="${esc(EDITOR_WORDS.siteDefaultTitle)}">
      <strong class="em-title">${esc(EDITOR_WORDS.siteDefaultTitle)}</strong>
      <p class="em-help" data-se-def-help>${esc(text)}</p>${why ? `<p class="em-help" data-se-def-why>${esc(why)}</p>` : ''}${none ? `<p class="em-help" data-se-def-none>${esc(none)}</p>` : ''}
      ${n || tn || save ? `<div class="em-act">${n || tn ? `<button type="button" class="n-btn is-soft em-btn" data-se-d="back" data-em-focus="dback">${esc(EDITOR_WORDS.putBackAll)}</button>` : ''}${save
        ? `<button type="button" class="n-btn is-soft em-btn" data-se-d="save" data-em-focus="dsave">${esc(SITE_DEFAULT_WORDS.save)}</button>` : ''}</div>` : ''}
      ${said ? `<p class="em-help" role="status" data-se-def-status>${esc(said)}</p>` : ''}</div>`;
  }
  /** (5d) An owner, on the dashboard's own row, when it was made from a ready-made one (and the host can make its
   *  entry): "Save as the site default" for the whole dashboard, and what became of the last press. */
  function drawDashboardDefault() {
    const made = safe(() => siteDefaults?.madeFrom?.(), null);
    if (!made?.label || typeof siteDefaults?.entryFor !== 'function') return;
    const wrap = doc.createElement('section');
    wrap.className = 'se-sec';
    wrap.dataset.seSec = 'r';
    insEl.append(wrap);
    fillDashboardDefault(wrap, made);
  }
  function fillDashboardDefault(wrap = insEl.querySelector('[data-se-sec="r"]'), made = safe(() => siteDefaults?.madeFrom?.(), null)) {
    if (!wrap || !made?.label) return;
    const said = saveSaid && saveSaid.nodeId === ROOT_ID ? saveSaid.text : '';
    wrap.innerHTML = `<div class="em-opts" role="group" aria-label="${esc(EDITOR_WORDS.siteDefaultTitle)}">
      <strong class="em-title">${esc(EDITOR_WORDS.siteDefaultTitle)}</strong>
      <p class="em-help" data-se-def-help>${esc(dashboardSaveHelp(made.label))}</p>
      <div class="em-act"><button type="button" class="n-btn is-soft em-btn" data-se-d="savedash" data-em-focus="savedash">${esc(SITE_DEFAULT_WORDS.save)}</button></div>
      ${said ? `<p class="em-help" role="status" data-se-def-status>${esc(said)}</p>` : ''}</div>`;
  }
  /** (5c) The site's owners, on the dashboard's or the page's own row: what is waiting for Code, copied, and tidied. */
  function drawSaved() {
    const wrap = doc.createElement('section');
    wrap.className = 'se-sec';
    wrap.dataset.seSec = 'o';
    wrap.innerHTML = `<div class="em-opts" role="group" aria-label="${esc(EDITOR_WORDS.savedTitle)}">
      <strong class="em-title">${esc(EDITOR_WORDS.savedTitle)}</strong>
      <p class="em-help">${esc(EDITOR_WORDS.savedHelp)}</p>
      <div class="em-act"><button type="button" class="n-btn is-soft em-btn" data-se-d="copyall" data-em-focus="copyall">${esc(SITE_DEFAULT_WORDS.copyAll)}</button>
        <button type="button" class="n-btn is-soft em-btn" data-se-d="tidy" data-em-focus="tidy">${esc(SITE_DEFAULT_WORDS.tidy)}</button></div></div>`;
    insEl.append(wrap);
  }
  /** The "Site default" section drawn again in place (after a value changed in the rows above it). */
  function refreshSiteDefault() {
    const wrap = insEl.querySelector('[data-se-sec="d"]');
    const node = tree?.nodes.get(selectedId);
    if (!wrap || !node) return;
    const defs = safe(() => node.defaults?.(), null);
    if (!defs && !safe(() => node.transformDefaults?.(), null)) return;
    const sel = editingNow() ? safe(() => arr.editSelection(), null) : null;
    fillSiteDefault(wrap, node, splitSelection(sel).settings, defs);
  }

  // =====================================================================================================
  // THE SITE'S WORDS IN THE INSPECTOR (row 2.145 step 3). Transform: none (words have no place of their own). Words: the
  // site's words as they are in the code (read-only), a box with the new words, and three buttons:
  //   Use these words        the change, into wording edit's draft list (wording_edit.js recordChange), and shown in
  //                          place at once (`showWordsInPlace`, marked while the words are shown)
  //   Put back the site default   the change dropped, the element as it was (step 5's name for it: the site's words ARE
  //                          the site default, and the button says so as every other one does)
  //   Copy changes (N)       the whole list, in the one copied format (`changesText`), for the site's next update
  // ONE LINE (wording_edit.js `norm`: the copied lines and the apply tool hold words on one line), so Enter keeps them and
  // there is no Shift+Enter. Up to LINE_MAX letters, as the original. Escape in the box with typing in it puts the box
  // back and is used up there (the editor stays); in a box with nothing new, it is Escape as anywhere in the editor.
  // A SWITCH: the box is not a stop (a switch cannot type, and there is no on-screen keyboard for it in the client yet --
  // the help line says so); the three buttons are, so a switch can read the words, put them back and copy the list.
  // =====================================================================================================
  function draftFor(original) {
    return readChanges().find((c) => c.page === page() && c.old === original) || null;
  }
  function drawWords(node, head) {
    if (node.kind === WORDS_KINDS.group) {
      head.innerHTML = `<strong class="em-title" data-se-title>${esc(node.label)}</strong><p class="em-help" data-se-help>${esc(pageScope ? EDITOR_WORDS.pageWordsHelp : EDITOR_WORDS.screenWordsHelp)}</p>`;
      return;
    }
    const w = node.words || {};
    const draft = draftFor(w.original);
    const count = readChanges().length;
    // (5c) An owner saves this page's changes as the site default (queued for Code) where everybody else copies them.
    const here = readChanges().filter((c) => c.page === page()).length;
    head.innerHTML = `<strong class="em-title" data-se-title>${esc(EDITOR_WORDS.siteWordsTitle)}</strong><p class="em-help" data-se-help>${esc(ownerNow ? EDITOR_WORDS.siteWordsHelpOwner : EDITOR_WORDS.siteWordsHelp)}</p>`;
    plain('t', 'Transform', EDITOR_WORDS.wordsTransform);
    const wrap = doc.createElement('section');
    wrap.className = 'se-sec';
    wrap.dataset.seSec = 'w';
    const notShown = draft && !(w.el && w.changed);
    wrap.innerHTML = `<div class="em-opts" role="group" aria-label="Words">
      <strong class="em-title">Words</strong>
      <p class="em-help">The site's words: <q data-se-original>${esc(w.original)}</q></p>
      ${draft ? `<p class="em-help" data-se-draft>Suggested: <q>${esc(draft.new)}</q>${notShown ? ' (not on the screen now)' : ''}</p>
      <p class="em-help em-def" data-se-changed>${esc(EDITOR_WORDS.wordsChanged)}</p>` : ''}
      <label class="se-wl">New words<textarea class="se-words" data-se-words data-em-focus="box" rows="3" maxlength="${LINE_MAX}" autocomplete="off">${esc(draft ? draft.new : w.original)}</textarea></label>
      <div class="em-act">
        <button type="button" class="n-btn is-soft em-btn" data-se-w="use" data-em-focus="use">Use these words</button>
        <button type="button" class="n-btn is-soft em-btn" data-se-w="back" data-em-focus="back">${esc(SITE_DEFAULT_WORDS.putBack)}</button>
        ${ownerNow ? `<button type="button" class="n-btn is-soft em-btn" data-se-w="save" data-em-focus="save">${esc(SITE_DEFAULT_WORDS.save)} (${here})</button>`
          : `<button type="button" class="n-btn is-soft em-btn" data-se-w="copy" data-em-focus="copy">Copy changes (${count})</button>`}
      </div>
      <p class="em-help" data-se-words-help>${esc(EDITOR_WORDS.wordsKeys)}</p></div>`;
    insEl.append(wrap);
  }
  /** The chosen site words, or null. */
  const chosenWords = () => { const n = tree?.nodes.get(selectedId); return n && n.kind === WORDS_KINDS.site ? n : null; };
  function useWords(node = chosenWords(), text = null) {
    if (closed || !node) return false;
    const w = node.words || {};
    const ta = insEl.querySelector('[data-se-words]');
    const nw = norm(text != null ? text : ta ? ta.value : '');
    if (!nw) { note(EDITOR_WORDS.wordsEmpty); return false; }
    recordChange({ page: page(), old: w.original, now: nw.slice(0, LINE_MAX) });
    let shown = false;
    if (w.el && w.el.isConnected) {
      // One way back per element: the element is put back first, so its way back is always to the site's own words.
      const prev = undoInPlace.get(w.el);
      if (prev) { prev(); undoInPlace.delete(w.el); }
      if (nw !== w.original) { undoInPlace.set(w.el, showWordsInPlace(w.el, nw)); shown = true; }
    }
    scanner?.forget();
    note(nw === w.original ? EDITOR_WORDS.wordsSame : shown ? EDITOR_WORDS.wordsKept : EDITOR_WORDS.wordsKeptNotShown);
    render();
    return true;
  }
  function putBackWords(node = chosenWords()) {
    if (closed || !node) return false;
    const w = node.words || {};
    const had = !!draftFor(w.original);
    if (had) recordChange({ page: page(), old: w.original, now: w.original });   // withChange: back to the original drops it
    const undo = w.el ? undoInPlace.get(w.el) : null;
    if (undo) { undo(); undoInPlace.delete(w.el); }
    scanner?.forget();
    note(had || undo ? EDITOR_WORDS.wordsBack : EDITOR_WORDS.wordsAlready);
    render();
    return had || !!undo;
  }
  async function copyWords() {
    const list = readChanges();
    const text = changesText(list, now().toISOString().slice(0, 10));
    try {
      if (!clipboard?.writeText) throw new Error('no clipboard');
      await clipboard.writeText(text);
      note(copiedWords(list.length));
    } catch { note(EDITOR_WORDS.noCopy); }
    return text;
  }

  // =====================================================================================================
  // WORDS SHOWN, AND A PRESS ON WORDS IN THE VIEW (row 2.145 step 3).
  // While the words are shown, a press on words anywhere outside the editor's box CHOOSES them and presses nothing: a
  // capture listener on the WINDOW (it runs before edit mode's, which is on the panel's box) takes the press, the
  // pointer-down that comes before it and the mouse-down, as the wording bar did. Which words: wording edit's own rule
  // (wording_edit.js `wordsElementAt`). Then:
  //   * words listed under a panel: that row;
  //   * a panel's own words (a sign's): its row, through edit mode, as a press in edit mode would choose it;
  //   * words inside a panel that are not listed (a clock's time, words over the cap, words the panel built since the
  //     list was drawn): the list is drawn again and looked at once more; still not there, the press is the panel's;
  //   * words outside every panel: they join "Words on this screen" and are chosen.
  // A touch is not cancelled (that would cancel the click a touch makes), only kept from the page.
  // Words hidden: nothing is listened to; steps 1 and 2 exactly.
  // =====================================================================================================
  function panelAt(t) {
    const recs = recsNow();
    const holding = recs.filter((r) => r && r.el && typeof r.el.contains === 'function' && r.el.contains(t));
    return holding.find((r) => holding.every((o) => o === r || !r.el.contains(o.el))) || null;
  }
  function ownWordsAt(t, rec) {
    if (!rec) return null;
    const tg = safe(() => targetAt(targetsOf(rec), t), null);
    const id = tg ? nodeIdFor(rec.id, tg.id) : null;
    return id && tree?.nodes.get(id)?.kind === WORDS_KINDS.own ? id : null;
  }
  function wordsHit(t) {
    const el = wordsElementAt(t);
    if (!el || box.contains(el)) return null;
    const rec = panelAt(t);
    const find = () => leafByEl.get(el) || ownWordsAt(t, rec);
    let id = find();
    if (id) return { id };
    if (rec) {
      render(); id = find();
      if (id) return { id };
      // (step 4) On a page of the site, words not listed under its part (past its first 30, or put there since) are
      // still the site's words: they join the list when pressed. In a dashboard's panel, the press is the panel's.
      if (!pageScope) return null;
    }
    const shown = norm(el.textContent);
    if (!shown || shown.length > LINE_MAX || !HAS_LETTER.test(shown) || el.closest?.('[data-live-words], [role="timer"], [aria-live], [hidden]')) return null;
    return { add: el };
  }
  function onViewPress(e) {
    if (closed || !wordsOn) return;
    const n = e.target;
    const t = n && n.nodeType === 1 ? n : n?.parentElement || null;
    if (!t || !t.isConnected || box.contains(t)) return;
    const hit = wordsHit(t);
    if (!hit) return;
    if (e.type !== 'touchstart') e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
    if (e.type !== 'click') return;
    activity();
    if (hit.add) {
      if (!clicked.includes(hit.add)) clicked.push(hit.add);
      render();
      const id = leafByEl.get(hit.add);
      if (id) choose(id);
      return;
    }
    choose(hit.id);
  }
  // *** ANY PANEL, CHOSEN BY PRESSING IT IN THE VIEW (row 2.145, a "not yet" of step 1; 2026-11-02). *** Until now only a
  // press INSIDE the panel being edited chose anything there; a press on another panel did what that panel does (an AAC
  // card spoke, a game moved) while the editor was open. Now it chooses that panel, as its row in the list would. Left to
  // their owners: the panel already being edited (edit mode chooses inside it), the words while they are shown (above),
  // the editor itself, a panel's corner buttons and handles, a dialog over the page, and anything outside every panel
  // (the bar). Not on a page of the site (no panels there).
  function onPanelPick(e) {
    if (closed || pageScope) return;
    const n = e.target;
    const t = n && n.nodeType === 1 ? n : n?.parentElement || null;
    if (!t || !t.isConnected || box.contains(t)) return;
    // (2026-11-02, stage 2) Nor the library the Add opened in a panel's place (`.k-libslot`): a press there is a pick.
    if (t.closest?.('.em-card, .em-bar, .em-handles, .k-promote, .k-editc, .k-barc, .k-libslot, [role="dialog"], [data-sound-dialog]')) return;
    if (wordsOn && wordsHit(t)) return;
    let id = null;
    try { id = arr.panelAt?.(t) || null; } catch { id = null; }
    if (!id) return;
    const cur = editingNow();
    if (cur && cur.id === id) return;
    if (e.type !== 'touchstart') e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
    if (e.type !== 'click') return;
    activity();
    choose(nodeIdFor(id));
  }
  if (!pageScope) for (const ev of VIEW_PRESSES) win.addEventListener(ev, onPanelPick, true);
  function setWords(on) {
    const want = !!on;
    if (closed || want === wordsOn) return wordsOn;
    wordsOn = want;
    if (want) {
      scanner = createWordsScanner({ win });
      for (const ev of VIEW_PRESSES) win.addEventListener(ev, onViewPress, true);
      // Changed words are marked only while the words are shown (a ring left on a dashboard after would be noise).
      try { doc.documentElement.dataset.seWordsShown = ''; } catch { /* no page */ }
    } else {
      for (const ev of VIEW_PRESSES) win.removeEventListener(ev, onViewPress, true);
      try { scanner?.destroy(); } catch { /* gone */ }
      scanner = null;
      try { delete doc.documentElement.dataset.seWordsShown; } catch { /* no page */ }
      if (WORDS_LOCAL.has(tree?.nodes.get(selectedId)?.kind)) chosenLocal = ROOT_ID;
    }
    const b = barEl.querySelector('[data-se="words"]');
    if (b) { b.setAttribute('aria-pressed', String(want)); b.textContent = want ? EDITOR_WORDS.hideWords : EDITOR_WORDS.showWords; }
    note(want ? EDITOR_WORDS.wordsShown : '');
    render();
    return wordsOn;
  }

  // =====================================================================================================
  // THE SWITCH WALK: every button in the editor, in the order drawn -- Done first (it is the first thing drawn) --
  // skipping a text box (a switch cannot type; its ✓ is the stop) and anything disabled or put away. The kiosk calls
  // next / prev / select while the editor holds the scan, and back (true: used here; false: the kiosk closes it).
  // =====================================================================================================
  function keyOf(el) {
    if (!el || !el.dataset) return null;
    if (el.dataset.se) return `bar:${el.dataset.se}`;
    if (el.dataset.seNode) return `tree:${el.dataset.seNode}`;
    const sec = el.closest?.('[data-se-sec]');
    if (sec && el.dataset.emFocus) return `${sec.dataset.seSec}:${el.dataset.emFocus}`;
    return null;
  }
  function stops(withInputs = false) {
    if (!box) return [];
    const sel = withInputs ? 'button, a[href], input, textarea' : 'button, a[href]';
    // While a question is showing, a switch goes round its answers only (Cancel is one of them): the whole toolbar and list
    // would be between Cancel and the next answer. A mouse, a finger, and Tab still reach everything.
    const within = !withInputs && askingPrev && !insEl.hidden ? insEl : box;
    return [...within.querySelectorAll(sel)].filter((b) => !b.disabled && !b.hidden && !b.closest('[hidden]') && keyOf(b));
  }
  function current() {
    if (scanKey === null) return null;
    const list = stops();
    if (!list.length) return null;
    const hit = list.find((b) => keyOf(b) === scanKey);
    if (hit) return hit;
    // The stop went (a row taken out, a tool now disabled): the one now in its place.
    const n = list[Math.max(0, Math.min(scanIdx, list.length - 1))];
    scanKey = keyOf(n);
    return n;
  }
  function paint() {
    if (!box) return null;
    box.querySelectorAll('.se-scan').forEach((n) => n.classList.remove('se-scan'));
    const n = current();
    if (n) {
      n.classList.add('se-scan');
      scanIdx = stops().indexOf(n);
      try { n.scrollIntoView?.({ block: 'nearest' }); } catch { /* not laid out */ }
    }
    return n;
  }
  function step(d) {
    const list = stops();
    if (!list.length) return null;
    const cur = current();
    const i = cur ? list.indexOf(cur) : -1;
    const n = i < 0 ? (d > 0 ? 0 : list.length - 1) : (i + Math.sign(d || 1) + list.length) % list.length;
    scanKey = keyOf(list[n]);
    scanIdx = n;
    return paint();
  }
  const picker = () => doc.querySelector('.pp-dialog, .chp-dialog')?.ppSwitch || null;
  const scan = {
    stops: () => stops(),
    current: () => current(),
    // A picker over the page (picture_picker.js, choice_picker.js) takes the switch while it is open: nothing else can reach it.
    next: () => (picker() ? picker().next() : step(1)),
    prev: () => (picker() ? picker().prev() : step(-1)),
    select() {
      if (picker()) { picker().select(); return true; }
      const c = current();
      if (!c) return false;
      c.click();
      paint();
      return true;
    },
    /** Back: out of edit mode's choice first (true); with nothing chosen, false -- the host closes the editor. */
    back() {
      if (closed) return false;
      if (picker()) { picker().back(); return true; }
      if (wires) { if (!wires.panel.back()) showWires(false); paint(); return true; }
      if (editingNow()) { leaveEditMode(); render(); return true; }
      // (step 3) Out of chosen words to the dashboard's row, as out of edit mode's choice.
      if (WORDS_LOCAL.has(tree?.nodes.get(selectedId)?.kind)) { chosenLocal = ROOT_ID; render(); return true; }
      return false;
    },
    holds: () => false,
    reset() { scanKey = null; scanIdx = -1; paint(); },
  };

  // =====================================================================================================
  // EVENTS.
  // =====================================================================================================
  // WIRES (row 2.878; wires_panel.js): in the place of the list and the inspector until pressed again. Same walk, same Back.
  let wires = null;
  function showWires(on) {
    const main = box.querySelector('.se-main');
    if (!on) { wires?.panel.destroy(); wires?.el.remove(); wires = null; } else if (!wires) {
      const el = doc.createElement('div');
      el.className = 'se-wirebox';
      main.after(el);
      wires = { el, panel: mountWiresPanel(el, { wiring: dashOpts.wiring, onActivity: activity }) };
    }
    main.hidden = !!wires;
    barEl.querySelector('[data-se="wires"]')?.setAttribute('aria-expanded', String(!!wires));
    paint();
  }
  barEl.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button[data-se]') : null;
    if (!b || b.disabled || !barEl.contains(b)) return;
    const id = b.dataset.se;
    if (id === 'done') { close('done'); return; }
    if (id === 'words') { setWords(!wordsOn); activity(); return; }
    if (id === 'wires') { showWires(!wires); activity(); return; }
    if (id === 'list') {
      const show = treeEl.hidden;
      treeEl.hidden = !show;
      b.setAttribute('aria-expanded', String(show));
      b.textContent = show ? 'Hide the list' : 'Show the list';
      paint();
      return;
    }
    runTool(id);
  });
  treeEl.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-se-node]') : null;
    if (!b || !treeEl.contains(b)) return;
    choose(b.dataset.seNode);
  });
  // A pointer press moves the switch cursor too (when one is showing), so the two never disagree about where it is.
  // Capture: the inspector's own rows stop their clicks (edit_mode.js renderOptions), and they redraw themselves.
  box.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button, a[href]') : null;
    if (!b || !box.contains(b)) return;
    if (scanKey !== null && keyOf(b)) scanKey = keyOf(b);
    queueMicrotask(() => { if (!closed) paint(); });
    // (step 5: a words box kept by its ✓ changes a value too -- the Site default section's count follows.)
    if (insEl.contains(b) && (b.matches('[data-em-run]') || b.matches('[data-em-step]') || b.matches('[data-em-keep]') || b.matches('[data-em-sugpick]'))) laterFollow();
  }, true);
  // ...and a number typed and kept (Enter in a Transform box) the same. (step 5: and words kept by Enter in their box.)
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target instanceof Element && e.target.matches('[data-em-num], [data-em-text]') && insEl.contains(e.target)) laterFollow();
  }, true);
  // (step 5) "Put back the site default" for everything changed on the chosen thing (the Site default section).
  insEl.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-se-d]') : null;
    if (!b || !insEl.contains(b)) return;
    activity();
    // (5c) The site's owners: save this thing as the site default; copy, or tidy, what is waiting for Code.
    if (b.dataset.seD === 'save') { saveSiteDefault(); return; }
    if (b.dataset.seD === 'copyall') { copySaved(); return; }
    if (b.dataset.seD === 'tidy') { tidySaved(); return; }
    // (5d) The whole dashboard, as its ready-made one's default (the dashboard's own row, an owner).
    if (b.dataset.seD === 'savedash') { saveDashboardDefault(); return; }
    if (b.dataset.seD !== 'back') return;
    const node = tree?.nodes.get(selectedId) || null;
    if (node) putBackAll(node);
  });
  // (step 3) The Words section's buttons, and its box: Enter keeps the words; Escape with typing in it puts the box back
  // and is used up here (the editor's own Escape below ignores a key already used).
  insEl.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-se-w]') : null;
    if (!b || !insEl.contains(b)) return;
    const node = chosenWords();
    if (!node) return;
    activity();
    if (b.dataset.seW === 'use') useWords(node);
    else if (b.dataset.seW === 'back') putBackWords(node);
    else if (b.dataset.seW === 'copy') copyWords();
    else if (b.dataset.seW === 'save') saveWordsAsDefault();
  });
  insEl.addEventListener(ADDED_EVENT, () => laterFollow());
  insEl.addEventListener('keydown', (e) => {
    const ta = e.target instanceof Element && e.target.matches('[data-se-words]') ? e.target : null;
    if (!ta) return;
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); useWords(); return; }
    if (e.key === 'Escape' && ta.value !== ta.defaultValue) { e.preventDefault(); e.stopPropagation(); ta.value = ta.defaultValue; }
  });
  // (row 2.145 step 2) AFTER A CHANGE MADE IN THE INSPECTOR, THE LIST FOLLOWS. A press there can change what is in the
  // list, not only a value: a piece taken out or copied ("Take it out", "Copy it"), a Town place opened ("Open a place"
  // puts its things in the list), a piece added. So once the press is done the tree is built again, and if it differs
  // (or edit mode's choice has moved) the editor is drawn again; if it is the same, only the toolbar is (Undo may have
  // lit). FOR checking first: drawing the inspector again on every ‹ › would be wasted work on a Pi 400 for the usual
  // press, which changes a number and nothing in the list. AGAINST: the tree is built twice for a press that does change it.
  // A TIMER, NOT A MICROTASK: a real press runs microtasks between this capture listener and the row's own, and drawing
  // here would take the button away before its row's listener saw it pressed (edit_mode.js renderOptions checks it is
  // still there). One pending at a time.
  let followTimer = null;
  // *** THE THING BEING CHANGED STAYS IN VIEW ON A PHONE. *** On a narrow screen the toolbar, the list and the settings lie over
  // most of the panel, and could cover the very card being typed on. So while a card or an empty slot of a board is chosen
  // there, the list folds to one row (`data-se-part`, the CSS below) and the panel moves up or down until that card is in the
  // space left between them. It goes back when something else is chosen, or the editor closes.
  //   Only for things their module draws again as they change (edit_mode.js `redraws`): the rest have handles drawn over them,
  //   which would be left behind. Only the CSS `translate`, so nothing is laid out again and no size changes.
  let moved = null;           // { cell, y }: the panel moved, and how far
  function putPanelBack() { if (moved) { moved.cell.style.translate = ''; moved = null; } }
  function keepInView() {
    const e = closed ? null : editingNow();
    const sel = e?.target ? safe(() => arr.editSelection(), null) : null;
    const part = !!sel?.refresh && sel.target?.id !== undefined && tree.nodes.get(nodeIdFor(e.id))?.wholeId !== e.target;
    box.toggleAttribute('data-se-part', part);
    const main = box.querySelector('.se-main');
    if (!part || doc.defaultView?.getComputedStyle(main).flexDirection !== 'column') { putPanelBack(); return; }
    const row = treeEl.querySelector('[aria-selected="true"]');
    if (row && !treeEl.hidden) treeEl.scrollTop += row.getBoundingClientRect().top - treeEl.getBoundingClientRect().top - 6;
    const el = (mountIn || doc).querySelector('[data-editing] [data-edit-selected]');
    const cell = el?.closest('[data-editing]');
    if (!cell) return;                                   // being drawn again: it stays where it is until it is there
    if (moved && moved.cell !== cell) putPanelBack();
    const gap = box.querySelector('.se-gap').getBoundingClientRect(), at = el.getBoundingClientRect();
    const was = moved ? moved.y : 0;
    const y = Math.round(shiftIntoView({ top: at.top - was, bottom: at.bottom - was }, gap));
    if (y) { cell.style.translate = `0 ${y}px`; moved = { cell, y }; } else putPanelBack();
  }
  /** The chosen thing's name and what it says, as they are now: an AAC board's Save turns its options into a question. */
  function freshHead() {
    const sel = editingNow() ? safe(() => arr.editSelection(), null) : null;
    const title = insEl.querySelector('[data-se-title]'), help = insEl.querySelector('[data-se-help]');
    if (!sel?.refresh || !title || !help) return;
    title.textContent = sel.label;
    help.textContent = sel.help;
    help.classList.toggle('em-ask', !!sel.asking);
    if (sel.asking) { help.setAttribute('role', 'alert'); help.scrollIntoView?.({ block: 'nearest' }); } else help.removeAttribute('role');
  }
  const sigOf = (tr) => (tr?.list || []).map((n) => `${n.id}|${n.label}|${n.kind}`).join('\n');
  function laterFollow() {
    if (closed || followTimer !== null) return;
    const win = doc.defaultView || globalThis;
    followTimer = win.setTimeout(() => {
      followTimer = null;
      if (closed) return;
      const next = buildNow();
      const editing = editingNow();
      const id = next && editing ? nodeForEditing(next, editing) : null;
      if (!next || sigOf(next) !== sigOf(tree) || asksNow() !== askingPrev || (editing && id !== selectedId)) { render(); return; }
      keepTree(next);
      drawBar(tree.nodes.get(selectedId) || null, editing);
      freshHead();
      refreshSiteDefault();      // (step 5) its count of changed rows, as they are now
      keepInView();
      paint();
    }, 0);
  }
  // ESCAPE. While edit mode has something chosen, its own capture listener takes the key first (and leaves); so a key
  // that reaches here is a second one, or one with nothing chosen: it closes the editor. Bubble phase, and claimed, so
  // the same key does not also open the menu (input_keyboard.js binds Escape to it on window).
  function onKey(e) {
    if (closed || e.key !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault();
    e.stopPropagation();
    if (editingNow()) { leaveEditMode(); render(); return; }
    // (step 3) Chosen words are left first too, the same way: the dashboard's row, the editor still open.
    if (WORDS_LOCAL.has(tree?.nodes.get(selectedId)?.kind)) { chosenLocal = ROOT_ID; render(); return; }
    close('escape');
  }
  doc.addEventListener('keydown', onKey);
  if (bus && typeof bus.subscribe === 'function') {
    offs.push(bus.subscribe(EDIT_SELECTED_TOPIC, (p) => {
      if (closed || !p || typeof p !== 'object') return;
      // Only this dashboard's choice (a nested dashboard's edit mode publishes on the same bus).
      const e = editingNow();
      if (!e || e.id !== p.panelId) return;
      try { p.claim?.(); } catch { /* nothing to claim */ }
      render();
      activity();
    }));
    offs.push(bus.subscribe(EDIT_ENDED_TOPIC, () => { if (!closed) render(); }));
  }

  function close(reason = 'done') {
    if (closed) return;
    closed = true;
    doc.removeEventListener('keydown', onKey);
    // (step 3) The words' watch and the window's listeners go with it. Words changed in place stay as they are shown (the
    // change is kept to copy), as the wording bar left them; their mark goes with the words being shown.
    for (const ev of VIEW_PRESSES) win.removeEventListener(ev, onViewPress, true);
    for (const ev of VIEW_PRESSES) win.removeEventListener(ev, onPanelPick, true);
    try { scanner?.destroy(); } catch { /* gone */ }
    scanner = null;
    try { delete doc.documentElement.dataset.seWordsShown; } catch { /* no page */ }
    for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
    // Edit mode's choice ends with the editor (its in-panel card would otherwise come back on a panel nobody chose).
    leaveEditMode();
    for (const v of views) { try { v.destroy(); } catch { /* gone */ } }
    views = [];
    try { offPlaced?.(); } catch { /* gone */ }
    try { placed?.close(); } catch { /* gone */ }
    addUndo = null;
    putPanelBack();
    (doc.defaultView || globalThis).removeEventListener?.('resize', keepInView);
    try { box.remove(); } catch { /* gone */ }
    try { onClose?.(reason); } catch (err) { console.error('editor: onClose', err); }
  }

  (doc.defaultView || globalThis).addEventListener?.('resize', keepInView);      // a phone turned round
  // Already something chosen when it opened: chosen again, so this claims it (the in-panel card goes) and shows it.
  const was = editingNow();
  if (was) { try { arr.editSelect(was.target); } catch { /* gone */ } }
  // (step 3) Opened with the words shown (`?wording=1`): only when the opener asked. It draws (setWords renders).
  if (wordsAtOpen) setWords(true); else render();

  return {
    kind: SCENE_EDITOR_KIND,
    el: box,
    scan,
    close: () => close('done'),
    isOpen: () => !closed,
    refresh: render,
    tree: () => tree,
    selected: () => selectedId,
    placedModel: () => model(),
    choose,
    // (2026-11-02) A new module on this dashboard, and its Undo (stage 1); the toolbar's Add, chosen in the library (stage 2).
    addModule,
    chooseAndAdd,
    tools: () => toolsFor(tree?.nodes.get(selectedId) || null, editingNow()),
    // (step 3) The words: shown or not, shown or hidden, and the Words section's three buttons (for a host and the suite).
    words: () => wordsOn,
    showWords: (on = true) => setWords(on),
    useWords: (text = null) => useWords(chosenWords(), text),
    putBackWords: () => putBackWords(chosenWords()),
    copyWords,
    // (row 2.145 step 5c) The site's owners: whether this person is one (page_editor.js sets it once /api/me answers), and
    // the saves (each resolves true when the server kept it -- queued for Code, never applied by the page).
    owner: () => ownerNow,
    setOwner,
    saveSiteDefault: () => saveSiteDefault(),
    saveWords: () => saveWordsAsDefault(),
    copySaved,
    tidySaved,
  };
}

// =====================================================================================================
// THE LOOK: the theme's tokens only (theme.js sets them), solid like edit mode's card -- a question you have to read
// should not be see-through. The editor's own design is Design's item 49; this is the plain look until it comes.
// THE NUMBERS (Rule 1):
//   tree 240px    FOR: a module's name ("Who's who", "Cell 3 of 4") at 15px fits on one line, indented two levels.
//                 AGAINST: the view is narrower by that much -- so also never more than 35% of the width.
//   inspector 340px  edit mode's own card width (edit_mode.js .em-card), so a row reads the same in both.
//                 AGAINST: the view loses it; never more than 45% of the width.
//   700px         FOR: below it the tree (240) and the inspector (340) with their gaps leave under 100px of view
//                 between them, so the inspector becomes a sheet along the bottom and the tree a band at the top --
//                 every phone, and a small tablet held upright. AGAINST: a 768px upright tablet keeps the two
//                 columns with about 150px of view between them; the list can be put away (Hide the list) there.
//   sheet 45%     FOR: more than half the view stays visible above it; AGAINST: a long list of rows scrolls inside it.
//   folded list 58px  one 44px row with the list's own padding, while a board's card is being changed on a narrow screen: the
//                 name of what is chosen still shows, and the rest scrolls. AGAINST: finding another row takes a scroll there.
//   list band 30% the tree on a narrow screen: a few rows, scrolling; less than the sheet, which holds the rows to set.
//   indent 16px   a level of the tree. FOR: four levels (dashboard, cell, panel, its part) stay inside 240px with room
//                 for the name; AGAINST: a deeper tree (Town's places, step 2) will want less -- a token then, not now.
//   rows 44px     the touch size every button here already has (edit_mode.js .em-btn), so a row is pressable too.
//   (row 2.145 step 3, 2026-10-31) THE WORDS:
//   words box 3 rows  FOR: a 300-letter line wraps to about four lines at the inspector's width, so three show most of a
//                 long one and all of a short one; AGAINST: a very long one scrolls inside it (it can be made taller).
//   site words in italics, "Words on this screen" soft like the other groups: told apart from panels by SHAPE, not
//                 colour (the theme's tokens are the only colours here).
//   changed words: a double ring in the theme's --focus while the words are shown (`html[data-se-words-shown]`), so a
//                 dashboard is not left ringed after; told from edit mode's rings (dashed, dotted, solid) by shape.
// No ResizeObserver or animation frame: the layout is the browser's, from CSS alone.
// =====================================================================================================
/** How far to move something so it is inside `room` ({ top, bottom }, both): 0 when it is already. Too tall for it: its top shows. */
export function shiftIntoView(at, room) {
  if (at.top < room.top || at.bottom - at.top > room.bottom - room.top) return room.top - at.top;
  return Math.min(0, room.bottom - at.bottom);
}

const CSS_ID = 'se-css';
export function ensureSceneCss(doc = (typeof document !== 'undefined' ? document : null)) {
  if (!doc || doc.getElementById(CSS_ID)) return;
  const s = doc.createElement('style');
  s.id = CSS_ID;
  s.textContent = `
.se{position:absolute;inset:0;z-index:var(--z-menus,600);display:flex;flex-direction:column;gap:8px;padding:8px;box-sizing:border-box;
  pointer-events:none;font:15px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;color:var(--text)}
.se-bar,.se-tree,.se-ins{pointer-events:auto;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:12px;
  box-shadow:0 6px 24px color-mix(in srgb,var(--text) 25%,transparent)}
.se-bar{flex:none;display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px}
.se-btn:disabled{opacity:.55;cursor:not-allowed}
.se-status{font-weight:650}
.se-why{flex-basis:100%;color:var(--text-soft,var(--text));font-size:.85rem}
.se-why:empty,.se-status:empty{display:none}
.se-main{flex:1;min-height:0;display:flex;gap:8px;align-items:stretch}
.se-main[hidden]{display:none}
.se-wirebox{flex:1;min-height:0;overflow:auto}
.se-wire-pick{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
.se-wires{list-style:none;margin:6px 0;padding:0;display:grid;gap:6px}
.se-wires li{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.se-wires li>span{flex:1 1 14em}
.se-tree{flex:none;width:min(240px,35%);overflow:auto;padding:6px;box-sizing:border-box}
.se-tree[hidden]{display:none}
.se-gap{flex:1;min-width:0}
.se-ins{flex:none;width:min(340px,45%);overflow:auto;box-sizing:border-box}
.se-ins[data-se-asking] .se-sec{border-top:0}
.se-ins[data-se-asking] .se-sec :is(.em-head,.em-help){display:none}
.se-ins[data-se-asking] .se-sec .em-opts{padding-top:0}
.se-ins[data-se-asking] .em-act{display:inline-flex;margin:8px 8px 0 0}
.se-row{display:block;width:100%;min-height:44px;margin:0 0 2px;padding:6px 8px 6px calc(8px + var(--se-d,0) * 16px);text-align:start;
  border:1px solid transparent;border-radius:8px;background:transparent;color:var(--text);font:inherit;cursor:pointer}
.se-row[data-se-kind="dashboard"],.se-row[data-se-kind="cell"],.se-row[data-se-kind="group"]{color:var(--text-soft,var(--text))}
.se-row[aria-selected="true"]{background:var(--surface-alt,var(--surface));border-color:var(--focus,var(--accent));font-weight:700;color:var(--text)}
.se-row:focus-visible{outline:3px solid var(--focus,var(--accent));outline-offset:2px}
.se .se-scan{outline:3px solid var(--focus,var(--accent));outline-offset:2px;box-shadow:0 0 0 2px var(--surface)}
.se-head{padding-bottom:0}
.se-sec{border-top:1px solid var(--border)}
.se-row[data-se-kind="wordsgroup"]{color:var(--text-soft,var(--text))}
.se-row[data-se-kind="sitewords"]{font-style:italic}
.se-btn[aria-pressed="true"]{border-color:var(--focus,var(--accent));box-shadow:inset 0 0 0 2px var(--focus,var(--accent))}
.se-wl{display:grid;gap:4px;margin:6px 0;font-weight:650}
.se-words{width:100%;min-height:72px;box-sizing:border-box;padding:6px 8px;border:1px solid var(--border);border-radius:8px;
  background:var(--surface);color:var(--text);font:400 15px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;resize:vertical}
.se-words:focus-visible{outline:3px solid var(--focus,var(--accent));outline-offset:2px}
html[data-se-words-shown] [data-wording-changed]{outline:3px double var(--focus,var(--accent));outline-offset:2px}
@media (max-width:700px){
  .se-main{flex-direction:column}
  .se-tree{width:auto;max-height:30%}
  .se-ins{width:auto;max-height:45%}
  /* A question has the room it needs, so its answers are in view under it (2026-12-30: 22px too tall on GitHub, so the question had scrolled up to show
     Cancel). The list of things makes way until it is answered: only the answers can be reached then. */
  .se[data-se-asks] .se-tree{display:none}
  .se[data-se-asks] .se-ins{flex:0 1 auto;max-height:none}
  .se[data-se-asks] .se-why{max-height:2.8em;overflow:auto}
  .se[data-se-part] .se-tree{flex:none;height:58px;max-height:none}
  .se[data-se-part] .se-why{max-height:2.8em;overflow:auto}
}`;
  (doc.head || doc.documentElement).append(s);
}
