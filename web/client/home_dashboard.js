// home_dashboard.js — THE HOME PAGE AS A DASHBOARD: its settings, where a signed-in person lands, the
// save history, and the DRAFT that makes Save mean something. Rows 2.29 and 2.30 (2026-09-30).
//
// Mike, 2.29: "what is currently the modules tab should just be the home page", and on first sign-in
// it "opens up with the profile module. In the edit view. The settings menu can have a setting to
// open up in edit or live view." 2.30: "An option to save that module ... save as or maybe a warning
// popup if you're going to overwrite ... a save history ... save last X versions ... A way to select
// which module your viewing." The page is `modules.html`; this file is everything on it that can be
// tested without a page: pure functions and one small factory (`createDraft`).
//
// *** EXPLICIT SAVE, ON THIS PAGE ONLY. *** Everywhere else in the product a change saves as it is made
// (composer.js, the kiosk's own menu). Here, a SETTING changed on the module you are looking at is held
// in a draft until Save; what the module does while you use it (a score, where a slideshow is up to)
// is not a setting and saves as it always did. That split is `isSetting` below: a key the module
// DECLARES in its settings (settings_fields.js), plus the per-panel background. The real kiosk is not
// touched by any of this -- it never loads this file -- so a screen nobody is at keeps autosaving.
//
// *** NOTHING HERE WAITS ON ANYBODY. *** A draft that is never saved is simply never written; a page
// left with unsaved changes asks only as the browser's own "leave this page?", which a person at a
// computer answers and a screen nobody is at never shows (the kiosk is not this page).
//
// DEFAULTS, every one a setting (Mike's Rule 1), argued where it is declared:
//   openIn 'edit'           Mike: first sign-in opens the profile "in the edit view".
//   keepVersions 20         Mike's own question ("keep the last 20?"). Design's prototype said 10; 20 is
//                           cheap (a version is a few hundred bytes of settings) and costs nobody a
//                           version they wanted. Choices 5 / 10 / 20 / 50, Design's.
//   warnOverwrite true      Design: "Warn before saving over", On by default.
//   chromeSurface 'follow'  Mike: "follow scene settings ... Make see through the default". Following
//                           reads the screen's own panel background; a screen that never chose one,
//                           or chose clear panels, gets see-through here (see `chromeSurfaceFor`).
//   welcomeDone false       kept as saved; nothing on Home reads it since the ready-made cards left it (2026-12-27).
//   barHideMs 6000          in full screen the bar tucks itself away after this long (Design: 6 s). FOR
//                           6: entering full screen is itself a press on the bar, and the next thing
//                           somebody new wants is often the way back out, so the bar should still be
//                           there to be read; the kiosk's own bar uses 3 s for a screen nobody is at.
//                           AGAINST: 6 s of bar over a full-screen photo is 6 s of the photo covered.
//                           Design's number wins until somebody sits at it; 0 ("Never") is one press
//                           away for anybody who wants the bar to stay.
//
// *** WHERE THE PAGE'S ACTIONS LIVE (2026-09-30 follow-up). *** Design put Modules, Save, Save as and
// History INSIDE the real transport bar, and the page settings INSIDE the one ⚙ menu. The page hands the
// embedded kiosk a `host` (kiosk.js); what that host shows is built here (`homeBarItems`, `homeMenuModel`,
// `homeShellLabel`) so the bar and the menu can be checked without a page. Every one of them names an
// `act`, and the page's ONE `press(act)` does it -- Save is the same thing from the bar, the menu, the
// fallback bar and a switch.

import { fieldsFor } from './settings_fields.js';

export const HOME_STATE_KEY = 'home';            // per-PERSON state key for the settings below
// *** YOUR HOME IS YOUR PROFILE (Mike, 2026-10-02): "The profiles are wrong. That's what the rooms and stuff
// are for ... I'm expecting the home page to be your profile, and you add whatever modules you want to make
// it your own." *** The picker's first row is the person's Home: a dashboard they started from one of the
// examples (dashboards.js EXAMPLE_ORDER) and then made their own. The subject keeps the id 'profile' -- it
// is in links (`?m=profile`), the cat's "Open my profile" and saved walks -- and its title is Your Home.
export const PROFILE_SUBJECT = 'profile';        // the picker's "Your Home" row
export const HOME_TITLE = 'Your Home';
export const HISTORY_PREFIX = 'history-';        // + an instance id, on the screen it lives on
export const PROFILE_HISTORY_KEY = 'history';    // on the profile's own screen
export const KEEP_CHOICES = Object.freeze([5, 10, 20, 50]);
export const CHROME_SURFACES = Object.freeze(['solid', 'veil', 'clear']);
// The key kiosk.js stores a panel's own background under, on the panel's state row.
export const INSTANCE_SURFACE_KEY = 'instancePanelSurface';
// Keys on a SCREEN's settings row that are not settings somebody changes from a menu: the arrangement
// (composer.js owns it, and it autosaves there), the links between modules, and /game/'s stamp.
export const SCREEN_ROW_NOT_SETTINGS = Object.freeze(['kiosk', 'links', 'game']);

// Full screen's bar delay: the choices, in ms (0 = never tuck). Kept in step with shell_verbs.js's.
export const BAR_HIDE_CHOICES = Object.freeze([0, 3000, 6000, 10000, 30000]);

// `homeId` (2026-10-02): WHICH dashboard is this person's Home -- the one made when they picked a starting
// point. null until they pick one. Not a menu row: it changes by
// picking ("Start from an example…" makes another and makes it Home; the old one stays in My dashboards).
// `hoverLine` (2026-10-02, Mike: "Hover over anything and Nimrod tells you what it does"): the one-line
// explanation along the bottom of the page (hover_info.js), shown while Nimrod himself is not on the stage
// (when he is, his own box says it). ON: it is the feature asked for, and a line that takes no pointer
// events and covers nothing costs nobody anything; OFF is one press for somebody who finds words changing
// under the mouse busy.
// `openOn` (Mike, 2026-10-02: "The default home shouldn't be the one I had now ... The home page is gone now
// ... that should be what you land on. It should be the dashboard we discussed in the tutorial part."):
// WHERE A SIGNED-IN PERSON LANDS. 'landing' -- the landing dashboard ("Start here": the profile, the settings on
// its Theme page, the devices, Nimrod) -- for everybody, by default; 'home' -- the Home they made their own.
//   WHY 'landing' EVEN FOR SOMEBODY WITH A HOME: Mike's own case. He had picked a room as his Home before the
//   landing dashboard existed (`homeId`), so the page put that room in front of him and the landing dashboard
//   he had just asked for was nowhere to be seen. The landing is where Nimrod, the settings and the devices
//   are; somebody who wants their own Home first says so once (this row) and it sticks.
//   AGAINST: a person who made a Home and returns every day presses My Home every day until they find this
//   row -- one press, and one more to stop it ever again. The other way round strands nobody either.
// *** 2026-10-04 (DECISIONS.md, "The landing is a very simple profile page"): THREE CHOICES. *** 'landing' is now
// "Your people" (dashboards.js LANDING_KEY), the default; 'start' is the four-up Start here it superseded, kept as a
// choice of its own for somebody who wants to land on it ("so someone can still choose the full Start here"); 'home'
// is unchanged. 'landing' keeps its name so a row saved with it (or with nothing) lands on the new default. Start
// here is also one press from Your people ("More").
export const OPEN_ON_CHOICES = Object.freeze(['landing', 'start', 'home']);
// The landing's name, in the words the bar and the menu use for it (dashboards.js `people`.title).
export const LANDING_TITLE_DEFAULT = 'Your people';
export const START_TITLE = 'Start here';
// `arriveIn` (Mike, 2026-10-02 evening, on a screenshot of the landing drawn inside the page: "It's supposed to
// be a dashboard, not a dashboard on a webpage. The dashboard should be the whole screen."): HOW a signed-in
// person arrives. 'dashboard' -- the dashboard `openOn` names, filling the browser window, no page around it
// (modules.html's land view, `body.is-land`); its bar's Edit is one press to this page as the editor. 'page' --
// this page, the editor, as it was.
//   FOR 'dashboard' by default: it is what was asked for, and the dashboard IS the product; the editor is where
//   you go to change things. AGAINST: somebody who comes here mostly to build lands one press away from their
//   tools every time -- so it is a row, and 'page' sticks once chosen. A link that asks for something
//   particular (`?m=<type>`, `?example=`, `?edit=1`) always gets the editor: it asked for it.
export const ARRIVE_CHOICES = Object.freeze(['dashboard', 'page']);
// `landSide` (Mike, 2026-10-13, on the live site: "The home page doesn't have a sidebar, so you can't get to anywhere
// else on the site."): the site's sidebar (site_nav.js) BESIDE the dashboard filling the window. Until now the land view
// put it away with everything else, by the 2026-10-02 ruling above ("the dashboard should be the whole screen"), and so
// Home -- the page a signed-in person arrives on -- was the one page with no way to the rest of the site but Edit.
//   FOR shown, and it is the default: it is the newer word, and it agrees with 2026-10-08's "Every tab should have the
//   sidebar"; this page is a person at a computer (a real screen runs kiosk.html, which never loads it), and a page
//   you arrive on that leads nowhere is a dead end. AGAINST: the dashboard loses the sidebar's 212px (at 1280x720 the
//   four quarters are 534 wide, not 640), which is the thing 10-02 asked for. So it is a row, not a rule ("Filling the
//   window, keep the site's sidebar"): 'No' (false) is 10-02's whole window, and the bar's ⛶ Full screen is the whole
//   SCREEN either way. 'No' strands nobody: the
//   bar (and its ⚙ Settings, where this row is) comes back on any press, and Edit opens the editing page, which
//   always has the sidebar.
export const HOME_DEFAULTS = Object.freeze({
  openIn: 'edit', keepVersions: 20, warnOverwrite: true, chromeSurface: 'follow', welcomeDone: false,
  barHideMs: 6000, homeId: null, hoverLine: true, openOn: 'landing', arriveIn: 'dashboard', landSide: true,
});
// An id, not prose (layout.js OPENS_MAX's reasoning): long enough for any id the server makes.
const HOME_ID_MAX = 200;

// What the page's settings panel shows, in order. Each row CYCLES on a press and wraps (Design, and
// settings_fields.js's one-switch rule: a control that stops at its end strands somebody there).
export const HOME_SETTINGS = Object.freeze([
  { key: 'openOn', label: 'Open on',
    options: [['landing', 'Your people'], ['start', 'Start here'], ['home', 'My Home']] },
  { key: 'arriveIn', label: 'When I arrive, show',
    options: [['dashboard', 'The dashboard, filling the window'], ['page', 'The editing page']] },
  // (In plain words, no "dashboard": the row is also on the plain ⚙ menu over Your people, people_page_test.)
  { key: 'landSide', label: 'Filling the window, keep the site’s sidebar',
    options: [[true, 'Yes, beside it'], [false, 'No, the whole window']] },
  { key: 'openIn', label: 'Open my Home in',
    options: [['edit', 'Edit view'], ['live', 'Live view']] },
  { key: 'keepVersions', label: 'Keep the last',
    options: KEEP_CHOICES.map((n) => [n, `${n} saved versions`]) },
  { key: 'warnOverwrite', label: 'Warn before saving over',
    options: [[true, 'On'], [false, 'Off']] },
  { key: 'chromeSurface', label: 'Menu and bar background',
    options: [['follow', 'Follow the screen'], ['solid', 'Solid'], ['veil', 'See-through'], ['clear', 'Fully clear']] },
  // (2026-10-02, late: also the dashboard filling the window, where the bar floats over the panels the same way.)
  { key: 'barHideMs', label: 'In full screen or filling the window, tuck the bar away after',
    options: BAR_HIDE_CHOICES.map((ms) => [ms, ms ? `${ms / 1000} seconds` : 'Never']) },
  { key: 'hoverLine', label: 'Explain what the pointer is on (a line along the bottom)',
    options: [[true, 'On'], [false, 'Off']] },
]);

const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));

/** Stored settings -> every key present and valid. Anything unknown falls back to its default. */
export function readHomeSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const out = { ...HOME_DEFAULTS };
  for (const row of HOME_SETTINGS) {
    if (row.options.some(([v]) => v === r[row.key])) out[row.key] = r[row.key];
  }
  out.welcomeDone = r.welcomeDone === true;
  out.homeId = typeof r.homeId === 'string' && r.homeId.trim() && r.homeId.length <= HOME_ID_MAX ? r.homeId : null;
  return out;
}

/** The next value of one setting, wrapping at the end. */
export function cycleHomeSetting(settings, key) {
  const row = HOME_SETTINGS.find((r) => r.key === key);
  if (!row) return { ...settings };
  const at = row.options.findIndex(([v]) => v === settings[key]);
  return { ...settings, [key]: row.options[(at + 1) % row.options.length][0] };
}

export function homeSettingLabel(settings, key) {
  const row = HOME_SETTINGS.find((r) => r.key === key);
  const hit = row && row.options.find(([v]) => v === settings[key]);
  return hit ? hit[1] : '';
}

/** The menu and bar background on this page. "Follow" takes the screen's own panel background when it
 *  chose one, and see-through when it did not (Mike: see-through is the default).
 *
 *  *** CLEAR PANELS GIVE A SEE-THROUGH MENU, NOT A CLEAR ONE (2026-10-09). *** Panels became clear by default on
 *  2026-10-07 (a2b73f1), so "follow" turned every new account's ⚙ menu Fully clear -- a choice nobody made -- and on
 *  the editing page its rows were white words with no ground on the page's white: 1.00:1, invisible
 *  (dev/menu_contrast_test.html measures it). The menu is not a panel: what is behind it is the panels themselves
 *  (photos, a scene), so it keeps a ground of its own. FOR: the default reads on every theme, and clear panels stay
 *  clear. AGAINST: somebody who made their panels clear on purpose and wants the menu and bar to match now picks
 *  "Fully clear" here -- one row, and it is still offered, with its halo now on every word. */
export function chromeSurfaceFor(settings, screenPanelSurface) {
  const pick = settings && settings.chromeSurface;
  if (CHROME_SURFACES.includes(pick)) return pick;
  return screenPanelSurface === 'solid' ? 'solid' : 'veil';
}

// ---------------------------------------------------------------------------------------------------
// WHAT THE BAR AND THE MENU SHOW (the host, 2026-09-30 follow-up).
//
// `view` is what the page knows right now: { title, target, dirty, busy, pickerOpen, docCurrent,
// settings }. `target` is the page's HOME.target (null while nothing is open, `{ live, kind }` after).
// ---------------------------------------------------------------------------------------------------
/** The status, in words (Design: "what state the module is in, in words"). */
// *** ARRIVING ON THE DASHBOARD (`land`, 2026-10-02, late). *** Start here is only TRIED until it is saved, so on
// every arrival the bar said "Not made yet — Save makes it" with Save lit amber: a warning on a landing, about
// nothing anybody did. There, a tried dashboard with nothing changed is quiet -- Save un-lit (still pressable:
// it still makes it) and a line that says how to keep it -- and lights the moment something is changed, as
// everywhere else. KEPT A LINE rather than nothing: the status is a fixed box on the bar, so an empty one reads
// as a gap, and "only tried until saved" is still true and worth one quiet sentence. AGAINST keeping it: it is
// one more thing on a bar that is meant to be out of the way. The editing page keeps the loud version: there,
// somebody is building, and "not made yet" is the news.
// *** `autosave` (2026-10-04): OVER YOUR PEOPLE A CHANGE SAVES BY ITSELF (modules.html "SAVING BY ITSELF"). *** The page
// says which: 'saving' (a change being saved), 'waiting' (the landing is made when the ⚙ menu closes), 'on' (nothing
// waiting). There "Try it, then Save to keep it" is not true any more, so it says what is.
export function homeStatusText({ target = null, dirty = false, docCurrent = null, land = false, autosave = null } = {}) {
  if (!target) return '';
  if (autosave === 'saving') return 'Saving…';
  if (autosave === 'waiting') return 'Kept when you close the settings';
  if (!target.live && land && target.kind !== 'module') {
    return dirty ? 'Unsaved changes' : autosave === 'on' ? 'What you change here is kept' : 'Try it, then Save to keep it';
  }
  if (!target.live) return target.kind !== 'module' ? 'Not made yet — Save makes it' : 'Not on your screen yet — Save adds it';
  if (dirty) return 'Unsaved changes';
  return docCurrent ? `Saved as “${docCurrent}”` : 'Not saved under a name yet';
}

/**
 * The bar's first group, in Design's order. Every button is always there; one that cannot act now is
 * DISABLED (dimmed), never left out. Save is the primary button while there is something to save.
 * Settings / Close settings and Full screen are NOT here: they are the bar's own ⚙ and ⛶ (`homeShellLabel`).
 */
// *** "SWITCH MODULE", ON THE REAL BAR (Mike, 2026-10-02: "modules on a dashboard should be as hot swappable
// as possible"). *** On your Home, the bar's Panel ▸ already chooses a panel; Switch module swaps THAT one
// for another in the same place (home_profile.js swapInLayout). It is a host item, so it is drawn by the
// placed bar like Save, with no change to the bar itself. Dimmed where it cannot act (a module page, a Home
// not made yet), never hidden. `canSwitch`: the page says whether a live Home is on the stage.
// *** "MY HOME" / "START HERE" (2026-10-02, the landing). *** Everybody lands on the landing dashboard; their own
// Home is ONE press away, and so is the way back: one button that says where it goes. `onHome`: the page's
// own Home is what is on the stage (the button then goes to the landing). Never dimmed: with no Home made
// yet, My Home opens the Dashboards page, where one is picked.
// (2026-10-04: the landing is named, not assumed: `landingTitle` is Your people, or Start here for somebody whose "Open
// on" says so.)
export function placeButton({ onHome = false, hasHome = false, landingTitle = LANDING_TITLE_DEFAULT } = {}) {
  return onHome
    ? { act: 'myhome', label: landingTitle, title: landingTitle === START_TITLE
      ? 'four to begin with: your profile, the settings, your devices and Nimrod'
      : `${landingTitle}: the page you see first` }
    : { act: 'myhome', label: 'My Home', title: hasHome ? 'the Home you made your own' : 'you have not picked a Home yet: this opens the Dashboards page, to pick one' };
}
// *** "MORE" AND THE WAY BACK (2026-10-04). *** Your people's "More" shows Start here, filling the window as the landing
// does; the bar then carries the way back, first, in words. Only after More (`moreFrom`): somebody whose "Open on" is
// Start here lands there with the bar they had.
export const PEOPLE_ITEM = Object.freeze({ act: 'people', label: '‹ Your people', title: 'back to your people: the page you see first' });

// *** THE DASHBOARD, FILLING THE WINDOW, AND THE EDITOR (2026-10-02 evening, `arriveIn`). *** One button, in
// the SAME first place on both, says where it goes: on the dashboard it is Edit (this page, as the editor), on
// the editor it is Dashboard (back). Same place, so a switch user's habit holds either way.
export const EDIT_ITEM = Object.freeze({ act: 'edit', label: 'Edit',
  title: 'the editing page: Modules, Save, History and the edit bar' });
export const LAND_ITEM = Object.freeze({ act: 'land', label: 'Dashboard',
  title: 'the dashboard on its own, filling the window' });

export function homeBarItems({ title = '', target = null, dirty = false, busy = false, pickerOpen = false,
  docCurrent = null, canSwitch = false, switchOpen = false, onHome = false, hasHome = false, land = false,
  landingTitle = LANDING_TITLE_DEFAULT, moreFrom = false, autosave = null } = {}) {
  const t = target;
  // Lit while there is something to save: a change, or (on the editing page) a dashboard not made yet. Arriving
  // on the dashboard, only a change lights it (`homeStatusText` argues it). A change the page is saving by itself
  // (`autosave`) does not: the page hands it over as `dirty: false`.
  const quietTry = !!t && !t.live && land && t.kind !== 'module';
  const save = { act: 'save', label: 'Save', title: 'keep what you changed', disabled: !t || busy,
    primary: !!t && (dirty || (!t.live && !quietTry)) };
  const status = { kind: 'status', text: homeStatusText({ target: t, dirty, docCurrent, land, autosave }), dirty: !!dirty };
  // ON THE DASHBOARD: Edit, the other place, and Save -- a setting changed from the ⚙ menu here is held for
  // Save like anywhere on this page, so Save stays where it can be pressed. The rest is the editor's.
  // (2026-10-04: over Your people it saves by itself instead; Save stays for a save that failed there.)
  if (land) return [...(moreFrom ? [{ ...PEOPLE_ITEM }] : []), { ...EDIT_ITEM }, placeButton({ onHome, hasHome, landingTitle }), save, status];
  return [
    { ...LAND_ITEM },
    { act: 'picker', label: `Modules: ${title || '…'}`, title: 'choose what you are looking at', expanded: !!pickerOpen },
    placeButton({ onHome, hasHome, landingTitle }),
    save,
    { act: 'saveas', label: 'Save as…', title: 'keep a copy under a new name', disabled: !t || busy },
    { act: 'history', label: 'History', title: 'your last saves; restoring deletes nothing', disabled: !t || !t.live || busy },
    { act: 'switch', label: 'Switch module', title: 'another module in the place of the one Panel ▸ chose',
      disabled: !canSwitch || busy, expanded: !!switchOpen },
    status,
  ];
}

/** Words for the bar's own gear and full-screen buttons on Home: the gear says what it opens, the
 *  settings (Mike, 2026-12-25: it had the settings icon "but it says edit ... It should just be universal"), and ⛶ IS Full
 *  screen. Null = leave that button as it is. */
export function homeShellLabel(act, { menuOpen = false, full = false } = {}) {
  if (act === 'settings') return menuOpen ? '⚙ Close settings' : '⚙ Settings';
  if (act === 'fs') return full ? '⛶ Leave full screen' : '⛶ Full screen';
  return null;
}

// *** `plain` (2026-10-04): THE ⚙ MENU OVER YOUR PEOPLE (kiosk.js "THE ⚙ MENU IN PLAIN WORDS"). *** The rows that only act
// on a panel or a module are left out (Modules, Edit the chosen panel, Switch module, Edit bar), and the rest say what
// they do without those words. Edit… stays first: it is the way to all of them, as on the plain bar.
const PLAIN_EDIT_HINT = 'the editing page: Save, History and more';
const PLAIN_TUTORIAL_HINT = 'try Nimrod’s tutorial here: Nimrod and the settings, always in the bottom two places';
const PLAIN_SETTING_WORDS = Object.freeze({ arriveIn: Object.freeze({ dashboard: 'The page on its own, filling the window' }) });
const PLAIN_MENU_LEAVES = Object.freeze(['picker', 'editpanel', 'switch', 'editbar']);

/**
 * The ⚙ menu's section for this page (settings.js items, each with the `act` the page's press does).
 * The same actions as the bar, so they are reachable even when no placed bar is there (the plain bar's
 * ⚙ opens this menu), then the page's settings -- each row cycles on a press and wraps -- then the
 * welcome and Nimrod's walk. Rows that cannot act are disabled (the menu's scan skips them).
 */
export function homeMenuModel({ title = '', target = null, dirty = false, busy = false, docCurrent = null,
  settings = HOME_DEFAULTS, catReady = true, canSwitch = false, canEdit = false, onHome = false, hasHome = false,
  canEditPanel = false, land = false, landingTitle = LANDING_TITLE_DEFAULT, plain = false, autosave = null } = {}) {
  const s = readHomeSettings(settings);
  const t = target;
  const item = (act, label, extra = {}) => ({ kind: 'item', id: `home:${act}`, act, label, ...extra });
  const place = placeButton({ onHome, hasHome, landingTitle });
  const settingWords = (key) => (plain && PLAIN_SETTING_WORDS[key]?.[s[key]]) || homeSettingLabel(s, key);
  const rows = [
    { kind: 'heading', id: 'home-head', label: 'This page (Home)' },
    // The bar's first button, as the menu's first row (a switch walking the menu reaches it the same way).
    land ? item('edit', 'Edit…', { hint: plain ? PLAIN_EDIT_HINT : EDIT_ITEM.title }) : item('land', 'The dashboard, filling the window', { hint: 'leave the editing page' }),
    item('picker', `Modules: ${title || '…'}`, { hint: 'choose what you are looking at' }),
    item('myhome', place.label, { hint: place.title }),
    // 2026-10-04: the two places you can land, each a row (a switch reaches both; "Open on" picks which is first).
    item('people', 'Your people', { hint: 'you and your people, with ways to reach them: the page you see first' }),
    item('more', 'Start here…', { hint: 'four to begin with: your profile, the settings, your devices and Nimrod' }),
    // EDIT MODE (edit_mode.js): the chosen panel (the bar's Panel ▸), edited in place -- press a thing in it
    // and its options show. The same as its ✎ corner. `canEditPanel`: a dashboard with panels is on the stage.
    item('editpanel', 'Edit the chosen panel', { hint: 'press a thing in it to see its options; Done or Escape stops', disabled: !canEditPanel }),
    // THE BUILDER (dashboards.js `builder`): what you edit, its options, the modules library and Nimrod.
    item('builder', 'The builder…', { hint: 'edit one thing at a time: what you are editing top left, its options top right' }),
    item('save', 'Save', { hint: homeStatusText({ target: t, dirty, docCurrent, land, autosave }) || 'nothing open', disabled: !t || busy }),
    item('saveas', 'Save as…', { hint: 'a copy under a new name', disabled: !t || busy }),
    item('history', 'History…', { hint: `your last ${s.keepVersions} saves`, disabled: !t || !t.live || busy }),
    item('switch', 'Switch module…', { hint: 'another module in the place of the chosen one', disabled: !canSwitch || busy }),
    // The edit bar (Scene / Add / Change…) sits above the stage, outside this menu: this row is how a switch
    // walking the menu gets to it -- the bar then takes the scan and the menu goes (one holder at a time).
    // `canEdit`: the page says whether Your Home is on the stage (on a module page there is no bar).
    item('editbar', 'Edit bar…', { hint: 'scene, add, change: go to the bar above, so a switch can use it', disabled: !canEdit }),
    // (2026-12-27) The ready-made ones are on the Dashboards page only: this row goes there, so a switch can.
    item('examples', 'Dashboards…', { hint: 'the Dashboards page: yours, the ready-made ones, and which is your Home' }),
    ...HOME_SETTINGS.map((r) => item(`set:${r.key}`, r.label, { hint: settingWords(r.key) })),
    // 2026-10-02: the tutorial dashboard, where Nimrod and the settings always are -- the way back to him
    // when he has been switched away (Mike: "If it's closed suggest ... going to the tutorial dashboard").
    item('tutorial', 'Nimrod’s tutorial', { hint: plain ? PLAIN_TUTORIAL_HINT : 'try the tutorial dashboard here: Nimrod and the settings, always in the bottom two places' }),
    item('cat', 'Show me how', { hint: 'Nimrod the cat walks you through this page', disabled: !catReady }),
  ];
  return plain ? rows.filter((it) => !PLAIN_MENU_LEAVES.includes(it.act)) : rows;
}

// ---------------------------------------------------------------------------------------------------
// WHERE A VISITOR LANDS (row 2.29).
//
// Signed OUT: the page it always was -- the parts, described, one of them running. Signed IN: Home.
// Without `?m=`, Home opens on the person's profile, in the view their setting says, with the welcome
// card until they have said not to show it. With `?m=<type>`, the module they asked for, live -- a
// link to one module is a request to look at it, not to edit it.
// ---------------------------------------------------------------------------------------------------
// `land` (2026-10-02 evening, `arriveIn`): the dashboard fills the window, no page around it -- only for a plain
// arrival (no `?m=`, no `?example=`, no `?edit=1`: each of those asked for the editor) and only when the person's
// row says 'dashboard' (the default). The view is then live (the ⚙ menu shut): a drawer over the left of the
// dashboard is not "the whole screen"; `openIn` applies on the editor.
export function homeLanding({ signedIn = false, wanted = null, known = () => false, settings = HOME_DEFAULTS,
  edit = false, example = false } = {}) {
  const s = readHomeSettings(settings);
  if (!signedIn) {
    return { home: false, subject: wanted && known(wanted) ? wanted : null, view: 'live', welcome: false, land: false };
  }
  if (wanted && wanted !== PROFILE_SUBJECT && known(wanted)) {
    return { home: true, subject: wanted, view: 'live', welcome: false, place: s.openOn, land: false };
  }
  // `place` (2026-10-02): which the Home subject shows first -- the landing dashboard, or the person's own Home
  // (`openOn`). `?m=profile` is a link to YOUR Home (the cat's "Open my profile"). 2026-10-04: 'start' too (Start
  // here as where you land); the page shows it as the landing, under its own name.
  const place = wanted === PROFILE_SUBJECT ? 'home' : s.openOn;
  const land = !wanted && !edit && !example && s.arriveIn === 'dashboard';
  return { home: true, subject: PROFILE_SUBJECT, view: land ? 'live' : s.openIn, welcome: !s.welcomeDone, place, land };
}

/**
 * WHAT THE HOME SUBJECT SHOWS (2026-10-02). `place` 'landing' | 'home'; `previewKey` an example being tried
 * (wins); `homeId` the person's own Home; `landingId` the landing dashboard if they have made it.
 *   -> { show: 'example', key, landing }   tried on the stage, nothing made
 *   -> { show: 'live', id, landing }       a dashboard of theirs, live
 * The landing is the made one when there is one, else the example tried. 'home' with no Home made yet is
 * the landing (there is nothing else to show), and says so (`landing: true`).
 */
export function homeShows({ place = 'landing', previewKey = null, homeId = null, landingId = null, landingKey = 'start' } = {}) {
  if (previewKey) return { show: 'example', key: previewKey, landing: false };
  // (A Home that IS the made landing is shown as your Home here: which button was pressed decides the words.)
  if (place === 'home' && homeId) return { show: 'live', id: homeId, landing: false };
  if (landingId) return { show: 'live', id: landingId, landing: true };
  return { show: 'example', key: landingKey, landing: true };
}

// ---------------------------------------------------------------------------------------------------
// THE SAVE HISTORY (row 2.30; change list C$7).
//
// One JSON doc per thing that can be saved, stored as ordinary state on the screen it belongs to:
//   { current: <the name it was last saved under> | null,
//     saved:   { <name>: <snapshot> },            -- "Save as" copies, kept until somebody saves over one
//     versions:[ { name, at, snapshot, restoredFrom? } ] }   -- newest first, the last `keep` of them
// A snapshot is `{ <state key>: { <setting>: value } }` -- settings only (see the header).
//
// *** RESTORING NEVER DELETES. *** A restore opens the old version as unsaved changes (Design); saving
// it then adds a NEW version on top, so the one you restored over is still in the list.
// *** PRUNING HAPPENS ONLY ON A SAVE. *** Lowering "Keep the last" deletes nothing by itself; the next
// save trims to the new number. So trying a smaller number and changing your mind costs nothing.
// ---------------------------------------------------------------------------------------------------
export const emptyHistory = () => ({ current: null, saved: {}, versions: [] });

export function readHistory(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const saved = r.saved && typeof r.saved === 'object' ? r.saved : {};
  const versions = Array.isArray(r.versions)
    ? r.versions.filter((v) => v && typeof v.name === 'string' && typeof v.at === 'number' && v.snapshot)
    : [];
  const current = typeof r.current === 'string' && Object.prototype.hasOwnProperty.call(saved, r.current)
    ? r.current : null;
  return { current, saved: { ...saved }, versions: versions.map((v) => ({ ...v })) };
}

export const cleanName = (name) => String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, 60);

export const sameName = (a, b) => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();
/** `name`, or `name 2`, `name 3`... when one of `names` has it. `none`: what to call one with no name. PURE. */
export function freeName(name, names = [], none = 'My project') {
  const base = cleanName(name) || none;
  let out = base;
  // Cut a little first: a name as long as one may be would lose the number again, and never be free.
  for (let n = 2; names.some((x) => sameName(x, out)); n++) out = `${base.slice(0, 55).trim()} ${n}`;
  return out;
}

export function wouldOverwrite(doc, name) {
  const n = cleanName(name);
  return !!n && Object.prototype.hasOwnProperty.call(readHistory(doc).saved, n);
}

/**
 * What pressing Save (or choosing a name in Save as) should do:
 *   'name'   nothing has a name yet -- ask for one (Save as)
 *   'warn'   it would replace a saved one, and the person wants to be asked
 *   'commit' just save
 */
export function saveDecision({ doc, name = null, warn = true, saveAs = false } = {}) {
  const d = readHistory(doc);
  const target = saveAs ? cleanName(name) : (d.current || null);
  if (!target) return { action: 'name', name: null };
  if (warn && wouldOverwrite(d, target)) return { action: 'warn', name: target };
  return { action: 'commit', name: target };
}

/** Save `snapshot` under `name`: it becomes the current save, and the newest version. */
export function commitVersion(doc, { name, snapshot, at = Date.now(), keep = HOME_DEFAULTS.keepVersions, restoredFrom = null } = {}) {
  const d = readHistory(doc);
  const n = cleanName(name);
  if (!n) throw new Error('commitVersion: a name is required');
  const k = KEEP_CHOICES.includes(keep) ? keep : (Number.isFinite(keep) && keep > 0 ? Math.floor(keep) : HOME_DEFAULTS.keepVersions);
  const v = { name: n, at, snapshot: clone(snapshot || {}) };
  if (restoredFrom != null) v.restoredFrom = restoredFrom;
  return {
    current: n,
    saved: { ...d.saved, [n]: clone(snapshot || {}) },
    versions: [v, ...d.versions].slice(0, k),
  };
}

export function versionSnapshot(doc, i) {
  const v = readHistory(doc).versions[i];
  return v ? clone(v.snapshot) : null;
}

// ---------------------------------------------------------------------------------------------------
// A SAVE AS A FILE TOO (row 2.878, 2026-12-29, beta). The history above stays with the account, so it is on every device. Each press of Save also puts a file in
// the Nimrod folder, on the shared Save (save_as.js, handed in as `saved` made with `ask: false`: a switch cannot answer the browser's question).
//   With no folder set up, nothing is kept here: the account has it already. A folder that cannot be written to now gets what it missed at a later Save.
//   A key or a password typed into a setting is left out: a file gets copied and handed on. (Its own box stays empty if the file is opened somewhere else.)
//   A file is not opened from here yet. History is still the way back.
// ---------------------------------------------------------------------------------------------------
// WHICH ONES: a field that says `secret: true` (`secretNames`), and these names as well, for a row whose fields are not loaded here. Not "ends in key" or "in
// phrase": notesKey and bassPhrase are somebody's music.
export const PRIVATE_KEY = /(api_?key|ck_?key|remote\d*_?key|(access|auth|private|secret)_?key|token|secret|password|passcode|pass_?phrase)$/i;
/** The names of the fields that say they are secret. PURE. */
export const secretNames = (fields) => new Set((fields || []).filter((f) => f?.secret === true).map((f) => f.key));
/** Words with any password in a web address taken out: name:password@, the same with no http:// in front, and one after a question mark (?pwd=). The rest of
 *  the address stays. Wherever an address is, not only in the boxes known to take one. PURE. */
export function plainAddress(s) {
  return s.replace(/^(?!mailto:|tel:)[^\s/:@]+:(?!\d{1,5}(?:[/?#]|$))[^\s/@][^\s@]*@(?=[^\s@]+$)/i, '')
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^/\s?#"<>]*@/gi, '$1')
    // A password with / ? or # in it as it is. Not a port, as in http://host:8080/@page.
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/:@"<>]+:(?!\d{1,5}(?:[/?#]|$))[^\s"<>]*@/gi, '$1')
    .replace(/([?&](?:password|passwd|pwd|pass|passcode|access_token|auth_token|token|api_?key|key|secret|auth|sig|signature)=)[^&#\s"<>]*/gi, '$1');
}
/** The same settings with keys and passwords left out. `secret`: names to leave out besides. PURE. */
export function withoutKeys(v, secret = new Set()) {
  if (typeof v === 'string') return plainAddress(v);
  if (Array.isArray(v)) return v.map((x) => withoutKeys(x, secret));
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => !secret.has(k) && !PRIVATE_KEY.test(k)).map(([k, x]) => [k, withoutKeys(x, secret)]));
}
/** Which files are this dashboard's, or this module's: the dashboard's id, or the panel's. PURE. */
export const fileIdOf = (pid, key) => String(key === PROFILE_HISTORY_KEY ? pid : String(key).replace(HISTORY_PREFIX, '')).replace(/[^\w-]/g, '').slice(-60);
/** The newest save in `doc`, into the folder. 'none' (no folder), or what the folder said: 'saved', 'not-allowed', 'failed'. Does not throw: the save itself is done. */
export async function saveFile(saved, { pid, key, doc, secret } = {}) {
  try {
    const v = readHistory(doc).versions[0], id = fileIdOf(pid, key);
    if (!v || !id || (await saved.list(id)).folder === 'none') return 'none';
    return (await saved.save(id, v.name, withoutKeys(v.snapshot, secret))).folder;
  } catch (err) { console.error('home: the file of a save', err); return 'failed'; }
}

/** Ready-made names for Save as (Design: choosing a name is one press; typing with one switch is slow). */
export function suggestNames(doc, { base = '', day = '' } = {}) {
  const d = readHistory(doc);
  const out = [];
  const add = (n) => { const c = cleanName(n); if (c && !out.includes(c)) out.push(c); };
  if (d.current) add(`${d.current} (copy)`);
  add(base);
  if (day) add(`${base || 'My'} for ${day}`.trim());
  add('Evening');
  add('For visitors');
  for (const n of Object.keys(d.saved)) add(n);
  return out.slice(0, 7);
}

// ---------------------------------------------------------------------------------------------------
// WHICH KEYS ARE SETTINGS.
// ---------------------------------------------------------------------------------------------------
/** A module instance's row: what its manifest declares, plus the per-panel background. */
export function settingKeysFor(manifest) {
  const keys = new Set(fieldsFor(manifest).map((f) => f.key));
  keys.add(INSTANCE_SURFACE_KEY);
  return (k) => keys.has(k);
}
/** A screen's settings row: everything but the arrangement, the links and the game's stamp. */
export const isScreenSetting = (k) => !SCREEN_ROW_NOT_SETTINGS.includes(k);

// ---------------------------------------------------------------------------------------------------
// THE DRAFT.
//
// `wrap(handle, key, isSetting)` returns a state handle with the SAME shape as `state.js`'s, which the
// kiosk and every module use unchanged. A `set()` is split: settings go to the draft (and every
// subscriber sees them at once, so the module and the menu show the change), everything else goes
// straight to the real handle. `get()` and subscribers see the real row with the draft on top.
//
// A wrapped row can be re-wrapped (the embed rebuilds itself); the draft is kept by KEY, so it survives.
// `seed()` puts values in the draft without calling it a change (a preview's starting setup);
// `restore()` puts a saved snapshot back AS a change. `commitLive()` writes every draft row to the real
// handle it was wrapped around and clears it; a page saving somewhere else (a preview that becomes
// real) reads `pending()`, writes it itself, and calls `reset()`.
// ---------------------------------------------------------------------------------------------------
//
// *** A MODULE SETTING ITSELF UP IS NOT AN EDIT. *** `isUserEdit()` is asked on every held write. Photos
// picks its only source by itself as it starts (`state.set({ sourceId })`), with nobody touching
// anything; holding that as "Unsaved changes" put a leave-this-page question in front of somebody who
// had changed nothing (found by module_try_test). So a setting written when the host says nobody is
// editing goes straight through, as it always did; the page answers "was there a press or a key just
// now". Default: every write is an edit (the pure suite, and any host that does not say).
export function createDraft({ onChange = () => {}, isUserEdit = () => true } = {}) {
  const rows = new Map();       // key -> { base, isSetting, subs:Set<fn> }
  const overlays = new Map();   // key -> { setting: value }
  let dirty = false;

  const changed = () => { try { onChange(); } catch (err) { console.error('home draft: onChange', err); } };
  const merged = (key) => {
    const e = rows.get(key);
    const base = e ? (e.base.get() || {}) : {};
    return { ...base, ...clone(overlays.get(key) || {}) };
  };
  const notifyRow = (key) => {
    const e = rows.get(key);
    if (!e) return;
    for (const fn of [...e.subs]) { try { fn(); } catch (err) { console.error('home draft: subscriber', err); } }
  };

  function wrap(base, key, isSetting = () => true) {
    if (!base) return base;
    const entry = { base, isSetting, subs: new Set() };
    rows.set(key, entry);
    return {
      ...base,
      async load(...a) { await base.load?.(...a); return merged(key); },
      get: () => merged(key),
      set(patch = {}) {
        const own = {}; const held = {};
        const editing = !!isUserEdit();
        for (const [k, v] of Object.entries(patch || {})) (editing && entry.isSetting(k) ? held : own)[k] = v;
        if (Object.keys(own).length) base.set(own);
        if (Object.keys(held).length) {
          overlays.set(key, { ...(overlays.get(key) || {}), ...clone(held) });
          dirty = true;
          notifyRow(key);
          changed();
        }
      },
      subscribe(fn) {
        const w = () => fn(merged(key));
        entry.subs.add(w);
        const off = base.subscribe ? base.subscribe(w) : () => {};
        return () => { entry.subs.delete(w); try { off(); } catch { /* already gone */ } };
      },
    };
  }

  function seed(key, values = {}) {
    overlays.set(key, { ...(overlays.get(key) || {}), ...clone(values) });
    notifyRow(key);
  }

  /** Every drafted row's settings as they stand: the real row's settings with the draft on top. */
  function snapshot() {
    const out = {};
    for (const key of new Set([...rows.keys(), ...overlays.keys()])) {
      const e = rows.get(key);
      const base = e ? (e.base.get() || {}) : {};
      const pick = {};
      for (const [k, v] of Object.entries(base)) if (!e || e.isSetting(k)) pick[k] = v;
      out[key] = { ...clone(pick), ...clone(overlays.get(key) || {}) };
    }
    return out;
  }

  /** Put a saved snapshot back, as unsaved changes. Keys the snapshot does not name are left alone. */
  function restore(snap = {}) {
    for (const [key, values] of Object.entries(snap || {})) {
      overlays.set(key, { ...(overlays.get(key) || {}), ...clone(values || {}) });
      notifyRow(key);
    }
    dirty = true;
    changed();
  }

  function pending() {
    const out = {};
    for (const [key, ov] of overlays) if (Object.keys(ov).length) out[key] = clone(ov);
    return out;
  }

  // (2026-10-04: it clears only what it WROTE. A change made while it writes -- easy once a page saves by itself,
  // modules.html "SAVING BY ITSELF" -- used to be cleared with the rest, unwritten. It is kept for the next save.)
  async function commitLive() {
    const sent = [...overlays].map(([key, ov]) => [key, clone(ov)]);
    for (const [key, ov] of sent) {
      const e = rows.get(key);
      if (!e || !Object.keys(ov).length) continue;
      e.base.set(clone(ov));
      await e.base.flush?.();
    }
    for (const [key, ov] of sent) {
      const now = overlays.get(key);
      if (!now) continue;
      const left = {};
      for (const [k, v] of Object.entries(now)) if (!(k in ov) || JSON.stringify(ov[k]) !== JSON.stringify(v)) left[k] = v;
      if (Object.keys(left).length) overlays.set(key, left); else overlays.delete(key);
    }
    dirty = [...overlays.values()].some((ov) => Object.keys(ov).length > 0);
    for (const key of rows.keys()) notifyRow(key);
    changed();
  }

  function discard() {
    const keys = [...overlays.keys()];
    overlays.clear();
    dirty = false;
    for (const key of keys) notifyRow(key);
    changed();
  }

  /** A new subject: forget every row and every draft (nothing is written). */
  function reset() {
    rows.clear(); overlays.clear(); dirty = false;
    changed();
  }

  return {
    wrap, seed, snapshot, restore, pending, commitLive, discard, reset,
    dirty: () => dirty,
    wrapped: () => [...rows.keys()],
  };
}

/** Rename a snapshot's rows (a preview's ids -> the real ones it became). Unmapped rows are dropped. */
export function remapSnapshot(snap, map) {
  const out = {};
  for (const [key, values] of Object.entries(snap || {})) {
    const to = map[key];
    if (to) out[to] = clone(values);
  }
  return out;
}
