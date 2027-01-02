// bar_tabs.js: TABS ON THE TRANSPORT BAR. Control, Modules, Dashboards, Sound, Ask, Themes, eight places for the open tab's buttons, and a line that
// says what a button does. Row 2.894, 2027-01-01, beta.
//
// Mike, 2027-01-01: "Maybe have buttons up top that show like which, almost like tabs", and "something happened when I switched which module I
// was on. All the buttons on the transport bar moved". Only Control changes from one panel to the next, and there only the words do.
//
// CHECKED FIRST (register, catalog, repo): no tabs that hold somebody else's buttons. So these are THE BAR'S OWN BUTTONS, the same elements,
// each given a place and a tab. Nothing is drawn twice and nothing is wired again, a phone used as the bar (screen_bar.js) reads them as
// before, and turning the tabs off puts every one back where it was. New here: the tabs, More, and the few buttons no bar had.
//
//   A PLACE IS FOR GOOD. Back, Pause and Next are the first three in Control, Next panel the seventh, More the eighth. A button that cannot act
//     is gray there, and a place nobody uses is an empty box. FOR gray over gone: a hand learns where things are. AGAINST: gray is clutter.
//     A switch steps past gray ones and boxes, so they cost it nothing.
//   MODULES HAS EVERY PANEL AT ONCE (Mike, 2027-01-01: "I would really like to see all the modules that are in the dashboard hopefully listed on
//     the same page", and "at least 10"). They have rows of their own above the tabs, where Sound has its rows, and the buttons that change them
//     keep the places. So the bar grows upward and no button anywhere on it moves. They lie over the
//     bottom of the panels, as an open menu does (bar_menu.js), so no panel changes size. AGAINST a sixth tab for those buttons: picking a panel
//     and then making it bigger would be three presses and not two. More is there only past what fits (listRows).
//   THEMES (Mike, 2027-01-01: "quickly switch between themes and see them on the screen behind you"): each in its own colors, in rows like the panels'.
//     A press wears it, and saves it where the settings' Theme row does, so there is one choice and not two. The first place goes back to the
//     one before this visit. FOR saving at once, over trying and then a Save: nobody is left with a theme that is gone tomorrow. AGAINST: a press
//     by mistake is kept, so the way back stays there after the tab is closed. No little pictures here: a wall of scenes is slow to draw on a
//     small computer, and the screen behind is the picture. The settings' list has them, one press away.
//   A STARTER SET (Mike, 2027-01-02: "time, weather, did you know, and music being like a starter set of things that you could always have readily
//     handy"): after the panels, "+ Clock" and the rest the dashboard does not have. One goes in the panel that is picked, and a way back to what
//     was there stands first after it. FOR in the rows, over a button that opens them: they are to be at hand. AGAINST: up to four more stops for
//     a switch, so they come after every panel. Nothing is added to the dashboard: the panel shows something else, as after Switch module.
//   A SET, beside the theme (Mike, 2027-01-02: "that could be in the themes tab ... you can select your theme. You could also select like the set"):
//     what stands in the theme's scene, like a concert (scene_sets.js). One button that says which it is now, and its choices take the place of
//     the themes' rows while it is open, each with a picture, for "set" alone tells nobody what it is. FOR one button: one more stop for a switch,
//     however many sets there come to be. Where nothing can stand in a theme it is gray, and says which themes have room, so that it does not
//     come and go as themes are tried.
//   STARTER DASHBOARDS behind one button on Dashboards (Mike, the same day: "a starter button and it kicks over to those"). Their rows are where
//     the panels' are, so nothing else moves, and the button puts them away. Four of them were mixed in with somebody's own, behind More.
//   EIGHT is how many hardware buttons somebody may have (bar_numbers.js), and two rows of four on a phone.
//   ALWAYS THERE, in a row of their own along the bottom: Home, who this screen is for, Mute, Settings, Pin (bar_toggle.js), Full screen, Hide, and Hang up during a call, whichever tab is open.
//     WHO was the last of Dashboards' buttons, behind More, and nobody found it (Mike, 2027-01-01: "I can't see where I can change users on the
//     transport bar anymore ... one of the things that's like always up there").
//     HOME was there too, and on a paired screen it went nowhere (Mike, later that day: "I can't get out of this dashboard at all ... put a home
//     button down with the where you choose what user and the settings and stuff, and move all that stuff to the bottom"). They were at the right
//     of the tabs' row. AGAINST a row of their own: the bar is a row taller. FOR: eight of a full width, under the eight places, and the bottom of
//     the bar is the same whatever is open above it. A PHONE HAS SEVEN A FINGERTIP WIDE AND NOT EIGHT, so during a call Hang up has its place there and it is in Dashboards until the
//     call ends. FOR it being the one to go: changing person opens the page again, which would end the call. AGAINST: it is not where it was.
//   MORE ONLY WHERE IT LEADS SOMEWHERE (Mike, 2027-01-01: "there shouldn't be a more button unless there's somewhere to go to"). What is left
//     over goes in the empty places at the end, and in More's own, when it fits. Where nothing behind it can act now, its place is empty.
//     AGAINST: the eighth place is then not always More. FOR: a press that only shows one button, or gray ones, is a press wasted.
//   THE LAST TAB, AND ITS PAGE, when the bar goes away and comes back, however long that is (Mike, 2027-01-01: "sometimes it just drops away when
//     I'm still doing something or thinking. Then I go back and I have to go back and find where I was ... let's try having it stay on the last
//     tab you selected always for a while"). It was Control again, so that a switch started from the same place: for that, the scan's first
//     light is on the Control tab when another is open and every button is taken in turn (transport_bar.js), and by rows Control is the first
//     button of the tabs' row. One for a screen's bars (`shell.kept`), so a bar drawn again has it. NOT KEPT past a reload: a page that starts
//     again starts on Control, which is where somebody looks first. AGAINST: after an update it has to be picked again.
//   A GAME THAT FILLS THE SCREEN keeps its own row (row 2.718): its buttons, and More, which brings the tabs. AGAINST having the tabs there all
//     along: two more rows off the game on a phone. FOR, and it is why its buttons stay when More is open: nobody looks for them in a tab.
//
// IN PLACE OF HOVERING (Mike: "if you hover over a thing, it gives you the tooltip"; hover_info.js has the same idea for a page): a pointer, the
// keyboard, and a switch's light say it by being there. A finger held on a button says it, and letting go then does not press. Somebody who
// cannot hold has "What is this?": the next touch, anywhere on the screen, explains and does not press.
import { newWords } from './browser_translate.js';
import { placeMenus } from './bar_menu.js';
import { barColors } from './bar_theme.js';
import { paintedTheme, onColor, isDeviceTheme, THEME_PAINTED_EVENT } from './theme.js';
import { THEME_SORTS, isMovingTheme } from './theme_gallery.js';
import { explainAt } from './cat_help.js';
import { FEEDBACK_HREF } from './beta.js';
import { COMMENT_FLAG, COMMENT_OPEN } from './transport_bar.js';
import { createClockSection } from './clock_section.js';

export const BAR_TABS_KEY = 'barTabs', BAR_LINE_KEY = 'barLine';
export const BAR_TABS_FIELD = Object.freeze({
  key: BAR_TABS_KEY, label: 'The bar’s buttons (beta)', kind: 'toggle', level: 'standard', default: false,
  onLabel: 'In tabs, the new way', offLabel: 'All in one row, the old way',
});
export const BAR_LINE_FIELD = Object.freeze({
  key: BAR_LINE_KEY, label: 'The line on the bar that says what a button does', kind: 'choice', level: 'standard', default: 'shown',
  options: Object.freeze([Object.freeze({ value: 'shown', label: 'Shown' }), Object.freeze({ value: 'aloud', label: 'Shown, and read aloud for a switch or a finger held down' }),
    Object.freeze({ value: 'off', label: 'Off' })]),
});
/** Whether a screen's row has the tabs: its own choice, else the page's. PURE. */
export const barTabsFrom = (row, dflt = BAR_TABS_FIELD.default) => (typeof row?.[BAR_TABS_KEY] === 'boolean' ? row[BAR_TABS_KEY] : !!dflt);
export const barLineFrom = (row) => (BAR_LINE_FIELD.options.some((o) => o.value === row?.[BAR_LINE_KEY]) ? row[BAR_LINE_KEY] : BAR_LINE_FIELD.default);

export const TABS = Object.freeze([['control', 'Control', 'the buttons for the panel you picked'], ['modules', 'Modules', 'the panels here, and changing them'],
  ['dashboards', 'Dashboards', 'save this dashboard, or go to another'], ['sound', 'Sound', 'music, and how loud each panel is'],
  ['ask', 'Ask', 'ask an AI, find out what something is, or leave a comment'], ['themes', 'Themes', 'press a theme to see it on this screen']].map(([id, label, say]) => Object.freeze({ id, label, say })));
export const PLACES = 8;
// How long a finger rests before it is asking and not pressing. 500 is a phone's own long press, so it is what a hand already knows.
export const HOLD_MS = 500;
// "What is this?" waits this long for the touch it explains, then lets touches press again: nobody is left with a screen that only explains.
export const WHAT_MS = 15000;
// Under this many pixels across, the eight places are two rows of four: the smallest button on the wide one (Full screen) would be under a
// fingertip, 44 pixels.
export const NARROW_PX = 860;
// Under this, the words of six tabs do not fit beside each other at a fingertip (44 pixels) each, so the old row, which scrolls sideways, stays.
// The narrowest phones sold now are 360.
export const LEAST_PX = 350;
/** A theme's name as a button has it, and the rest for the line: "Medieval — a castle and its village" is "Medieval". PURE. */
export function themeName(label) {
  const [head, ...rest] = String(label || '').split(' — '), note = /^(.*\S) \((.*)\)$/.exec(head);
  return { name: note ? note[1] : head, more: [note?.[2], ...rest].filter(Boolean).join(', ') };
}

/**
 * Eight places from `fixed` (places 1 to 7, null for an empty one) and `more` (what did not fit). Page 0 has the fixed ones, and the pages after
 * it the rest, seven at a time, and the eighth is More. What fits in the empty places after the last fixed one, and the eighth, goes there: eight
 * places come back then, and not seven, and there is no More. PURE.
 */
export function pageOf(fixed, more, page) {
  const rest = more.filter(Boolean), room = PLACES - 1, last = fixed.slice(0, room).findLastIndex(Boolean) + 1;
  if (rest.length && rest.length <= PLACES - last) return { page: 0, pages: 1, places: Array.from({ length: PLACES }, (_, i) => (i < last ? fixed[i] : rest[i - last]) || null) };
  const pages = 1 + Math.ceil(rest.length / room), at = ((page % pages) + pages) % pages;
  const now = at === 0 ? fixed.slice(0, room) : rest.slice((at - 1) * room, at * room);
  return { page: at, pages, places: Array.from({ length: room }, (_, i) => now[i] || null) };
}

/**
 * How many rows of panels the Modules tab shows. PURE. `per` across, `room` the height of the screen, in the bar's own pixels.
 * 10 is Mike's "at least", on any screen. 3 rows of 8 on a wide bar, and 4 of 4 on a phone's, is the most: with the rest of the bar that is about a
 * quarter of a 1080 screen, and half of a phone. In between, as many as leave half the screen to the panels: the rest of the bar is about 190 pixels
 * wide, 270 on a phone, and a row is 50.
 */
export const LEAST_PANELS = 10;
export function listRows(per, room, narrow = false) {
  const least = Math.ceil(LEAST_PANELS / per), most = narrow ? 4 : 3;
  return Math.max(least, Math.min(most, Math.floor((room / 2 - (narrow ? 270 : 190)) / 50)));
}

const CSS_ID = 'nimrod-bar-tabs';
function ensureCss(doc) {
  if (doc.getElementById(CSS_ID)) return;
  const st = doc.createElement('style'); st.id = CSS_ID;
  const W = '[data-tabs]', N = '[data-tabs="narrow"]';
  const place = Array.from({ length: PLACES }, (_, i) => `${W} [data-place="${i + 1}"]{grid-column:${i * 6 + 1}/span 6;grid-row:5}`
    + `${N} [data-place="${i + 1}"]{grid-column:${(i % 4) * 15 + 1}/span 15;grid-row:${i < 4 ? 5 : 6}}`).join('');
  // The tabs share their row by the length of their words: Dashboards is long and Ask is short.
  const tab = `${W} .bt-tabs{display:flex;gap:0 4px;min-width:0;grid-column:1/-1;grid-row:4}${W} .bt-tabs [data-tab]{flex:1 1 auto;min-width:44px!important;padding-inline:2px}`
    + `${N} .bt-tabs{grid-column:1/-1;grid-row:7;gap:0 2px}`
    // Something on that tab is waiting to be saved. In the corner, so the words, and the tabs beside it, stay where they are.
    + `${W} [data-tab]{position:relative}${W} [data-tab][data-waiting]::after{content:"•";position:absolute;right:3px;top:0;font-size:1.3em;line-height:1}`;
  // The last row, in eight places under the eight above. Hang up's is kept for it, so a call that starts moves nothing.
  const always = ['gohome', 'who', 'hush', 'settings', 'pin', 'fs', 'hidebar', 'hang']
    .map((k, i) => `${W} [data-always="${k}"]{grid-column:${i * 6 + 1}/span 6;grid-row:7}`).join('')
    // A phone: who it is for has a name in it, so that one is wider. Hang up has its place during a call.
    + [['gohome', 1, 8], ['who', 9, 12], ['hang', 9, 12], ['hush', 21, 8], ['settings', 29, 8], ['pin', 37, 8], ['fs', 45, 8], ['hidebar', 53, 8]]
      .map(([k, a, n]) => `${N} [data-always="${k}"]{grid-column:${a}/span ${n};grid-row:8}`).join('');
  st.textContent = `.k-controls${W},.tb-bar${W}{display:grid;grid-template-columns:repeat(48,minmax(0,1fr));gap:0 6px;align-items:stretch;box-sizing:border-box;padding:6px 10px;width:min(74rem,100%);margin-inline:auto}`
    + `.kiosk>.k-controls${W}{width:min(74rem,calc((100% - 4.4vmin)/var(--bar-zoom,1)));max-height:calc(66vh/var(--bar-zoom,1))}`
    + `.kiosk.k-embed>.k-controls${W}{margin-inline:auto}`
    // Seven in a phone's last row, each a fingertip: the bar has all of the width but a line of it on each side.
    + `.kiosk>.k-controls${N}{width:calc((100% - 4px)/var(--bar-zoom,1));max-width:none}`
    + `.k-controls${N},.tb-bar${N}{grid-template-columns:repeat(60,minmax(0,1fr));gap:0 3px;padding:6px 3px}`
    + `.v-dock-bottom>.v-chrome:has(>${W}){width:100%}`
    + `${W} :is(.k-actions,.tb-actions:not(.tb-game),.k-mods,.tb-mods,.k-call,.tb-call,[data-picked-bar]){display:contents!important}`
    // Every panel, on the Modules tab: small buttons, in rows of their own. 44 pixels tall, a fingertip.
    + `${W} :is(.bt-looks,.bt-starts,.bt-sets){display:none}`
    + `:is(${W}[data-tab-now="modules"] :is(.k-mods,.tb-mods),${W}[data-tab-now="themes"] :is(.bt-looks:not([data-away]),.bt-sets[data-open]),${W}[data-tab-now="dashboards"] .bt-starts[data-open]):not([hidden]){display:grid!important;grid-column:1/-1;grid-row:3;grid-template-columns:repeat(8,minmax(0,1fr));gap:0 6px;margin:0;padding:0;border:0}`
    + `:is(${N}[data-tab-now="modules"] :is(.k-mods,.tb-mods),${N}[data-tab-now="themes"] :is(.bt-looks:not([data-away]),.bt-sets[data-open]),${N}[data-tab-now="dashboards"] .bt-starts[data-open]):not([hidden]){grid-template-columns:repeat(4,minmax(0,1fr));gap:0 5px}`
    + `${W} [data-tab-off],${W} [data-picked-name],${W} [data-act="arrange"]{display:none!important}`
    + `${W} .tb-game{grid-column:1/-1;grid-row:1}${W} [data-bar-menu]{grid-column:1/-1;grid-row:2;margin-bottom:4px}`
    + `${W} :is([data-place],[data-list],[data-tab],[data-always]){min-width:0!important;max-width:none!important;margin:6px 0 0!important;padding:3px 5px;box-sizing:border-box;min-height:44px;font-size:.92rem;line-height:1.15;`
    + 'white-space:normal!important;overflow-wrap:break-word;text-transform:none;border-radius:9px;opacity:1}'
    + `${W} button[data-place]{font-weight:600;color:var(--bar-text,#f3f7f4);background:var(--bar-btn,#12241b);border:1px solid var(--bar-edge,#6d8277);min-height:48px;cursor:pointer}`
    + `${W} button[data-list]{font-size:.88rem;font-weight:600;color:var(--bar-text,#f3f7f4);background:none;border:1px solid var(--bar-edge,#6d8277);cursor:pointer;opacity:1}${W} button[data-list]:hover{background:var(--bar-hover,#1f382b)}`
    // A theme's button wears that theme (its own --bar-… are on it), with a line of its accent.
    + `${W} button[data-list][data-look]{background:var(--bar-solid,none);border-bottom:4px solid var(--bar-pick,var(--bar-edge,#6d8277))}${W} button[data-list][data-look]:hover{background:var(--bar-btn,#1f382b)}`
    + `${W} button[data-place]:disabled{font-weight:400;color:var(--bar-off,#a3b5ab);background:none;border:1px dashed var(--bar-line,#5b6f64);cursor:default}`
    + `${W} button[data-place]:hover:not(:disabled){background:var(--bar-hover,#1f382b)}`
    // Which one it is now: a tick and a thick edge, not a color alone.
    + `${W} button:is([data-place],[data-list]):is(.on,[aria-current="true"]:not([data-bar-scan]),[aria-pressed="true"]){box-shadow:inset 0 0 0 3px var(--bar-text,#f3f7f4)}${W} button:is([data-place],[data-list]):is(.on,[data-now])::before{content:"✓ "}`
    + `${W} .bt-sets button{position:relative}${W} .bt-sets button::before{position:absolute;left:7px;top:3px}`      // the tick, in the corner: over the picture it made the row taller
    // A set's picture over its name. 54 pixels: a stage and the people on it can be told apart, and the row is not twice a theme's.
    + `${W} .bt-sets img,${W} .bt-sets i{display:block;box-sizing:border-box;width:96px;max-width:100%;height:54px;margin:2px auto 3px;object-fit:cover;border-radius:6px}${W} .bt-sets i{border:2px dashed var(--bar-edge,#6d8277)}`
    + `${W} .bt-handy[data-list]{border-style:dashed;font-weight:400}`
    + `${W} .k-dot[data-list].k-off{border-style:dashed;font-weight:400}${W} .k-dot[data-list].on{background:var(--bar-pick,var(--accent));color:var(--bar-on-pick,var(--on-accent))}`
    + `${W} .bt-slot{border:1px dotted var(--bar-line,#44554b);border-radius:9px;min-height:48px}${W} .tb-status[data-place]{width:auto!important;height:auto!important;color:var(--bar-text,#f3f7f4)}`
    + `${W} [data-tab]{font:inherit;font-size:.95rem;font-weight:600;color:var(--bar-soft,#cfe0d6);background:none;border:1px solid transparent;border-bottom:4px solid transparent;border-radius:9px 9px 0 0;cursor:pointer}`
    + `${W} [data-tab]:hover{background:var(--bar-hover,rgba(255,255,255,.10))}`
    + `${W} [data-tab][aria-pressed="true"]{background:var(--bar-pick,#F7F4D5);color:var(--bar-on-pick,#0A3323);border-bottom-color:var(--bar-mark,#ffd36e)}`
    + `${W} [data-always="pin"][aria-pressed="true"]{box-shadow:inset 0 0 0 3px var(--bar-text,#f3f7f4)}`
    + `${W} [data-always]:not([data-on="1"]){background:var(--bar-btn,#12241b)}${W} [data-always]{font-weight:600}${W} [data-always]:not([data-on="1"]){color:var(--bar-soft,#cfe0d6)}`
    + `${W} .bt-line{grid-column:1/-1;grid-row:6;margin-top:6px;padding:4px 4px 0;border-top:1px solid var(--bar-line,#35463d);color:var(--bar-text,#f3f7f4);font-size:.95rem;line-height:1.35;height:calc(1.35em + 5px);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}`
    + `${W} .bt-line[hidden]{display:none}${W} .bt-line b{color:var(--bar-mark,#ffd36e)}`
    + `${N} .bt-line{grid-row:4;margin-top:0;padding:0 4px;border:0;font-size:.88rem;white-space:normal;height:2.7em}`
    + `${N} :is([data-place],[data-list],[data-always]){font-size:.84rem;padding:2px 3px}${N} [data-tab]{font-size:.78rem;padding:2px 1px;border-width:4px 1px 1px;border-radius:0 0 9px 9px}${N} [data-tab][aria-pressed="true"]{border-top-color:var(--bar-mark,#ffd36e)}`
    // The longest word a button has is "notifications": smaller on a phone, so it is not broken in two.
    + `${N} [data-act="notifyspace"]{font-size:.7rem;padding-inline:1px}`
    // ...and "Pinned", and Hide with its arrow, and a name, which takes a line under "Who:".
    + `${W} [data-always="who"]{font-size:.84rem}${N} [data-always="who"]{font-size:.7rem;padding-inline:1px}${N} :is([data-always="pin"],[data-always="hidebar"],[data-always="gohome"]){font-size:.68rem;padding-inline:0}${N} [data-always="pin"]{font-size:.62rem}`
    // There is a line to read here, and gray words: what is behind the bar showed through both.
    + `.k-controls${W},.tb-bar${W}{background:var(--bar-bg,rgba(10,22,16,.94))}`
    + `${W}[data-what]{outline:3px dashed var(--bar-mark,#ffd36e);outline-offset:2px}`
    // A held finger must not select the words or open the browser's own menu.
    + `${W}{-webkit-touch-callout:none;user-select:none}${W} input{user-select:text}`
    + place + tab + always
    // A game has the bar folded to its own row: last, as the rule for the holders above would bring them back.
    + `${W}[data-game="folded"]>:not(.tb-game){display:none!important}`;
  (doc.head || doc.documentElement).append(st);
}

// The order the keyboard goes through the bar's buttons: as they are placed. Anything not named here keeps its turn after these.
const ORDER = ['mediatrackprev', 'back', 'playpause', 'mediatracknext', 'next', '@call', '@picked', 'mediarewind', 'mediaforward', 'mediastop', 'pageprev', 'pagenext',
  'shuffle', 'shufflekeep0', 'shufflekeep1', 'shufflekeep2', 'panel', 'switch', 'bigger', 'smaller', 'editpanel', 'swap', 'notifyspace', '+clock', 'save', 'pdf', '+editdash', '+starters', '+boards'];
const LAST = ['+more', 'gohome', 'who', 'hush', 'settings', '+pin', 'fs', 'hidebar'];

/**
 * The tabs, for one bar (the plain one, and a placed one, each have theirs).
 *   root, actions, mods   the bar, its buttons, and where the panels' buttons are
 *   host()                a host page's own buttons (Home's), or null
 *   sections()            { sound, music }: sound_section.js and music_section.js, as made for this bar
 *   on(), line()          whether the tabs are on; 'shown' | 'aloud' | 'off'
 *   screen()              the element "What is this?" explains things in
 *   shell                 what only the shell can do: boards(), goBoard(kind, id), editDashboard(), editing(), askMore(), askWho(), themes(), pickTheme(id), themeMenu(), barDark(on), clock(), setClock(patch), help(), pin(), pinned(), say(words). Any may be missing.
 *   show()                bring this bar up, or keep it up
 * Returns { sync, open, tab, active, reset, destroy }.
 */
export function createBarTabs({ root, actions, mods, host = () => null, sections = () => ({}), on = () => false, line = () => 'shown', screen = () => null, shell = {}, show = () => {},
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t) } = {}) {
  const doc = root.ownerDocument, win = doc.defaultView;
  let active = false, tab = TABS[0].id, page = 0, dead = false, before = null, boards = null, who = null, told = null, wide = null, away = null;
  let hold = null, held = false, what = null;
  const safe = (fn, dflt = null) => { try { return fn() ?? dflt; } catch (err) { console.error('bar tabs', err); return dflt; } };
  const has = (name) => typeof shell[name] === 'function';

  /* ---------- what is new on the bar ---------- */
  const mk = (key, label, title, press) => {
    const b = doc.createElement('button');
    b.type = 'button'; b.dataset.tabKey = key; b.textContent = label; b.title = title;
    b.addEventListener('click', (e) => { if (!b.disabled) safe(() => press(e)); });
    return b;
  };
  const strip = doc.createElement('div');
  strip.className = 'bt-tabs'; strip.setAttribute('role', 'group'); strip.setAttribute('aria-label', 'what the bar shows');
  const tabEls = TABS.map((t, i) => {
    const b = mk(`tab-${t.id}`, t.label, t.say, () => open(t.id));
    b.dataset.tab = t.id; b.dataset.tabAt = i; b.dataset.goes = 'places'; strip.append(b); return b;
  });
  const slots = Array.from({ length: PLACES }, (_, i) => { const s = doc.createElement('i'); s.className = 'bt-slot'; s.setAttribute('aria-hidden', 'true'); s.dataset.slot = i + 1; return s; });
  const info = doc.createElement('div'); info.className = 'bt-line';
  const infoB = doc.createElement('b'), infoS = doc.createElement('span'); info.append(infoB, infoS);
  const more = mk('more', 'More', 'more buttons for this tab', () => { page += 1; sync(); keep(); idle(); });
  more.dataset.goes = 'places';
  const sec = () => safe(sections, {});
  const menu = (which, only) => () => {
    const s = sec(), it = s[which]; if (!it) return;
    clock?.fold();
    const was = it.isOpen() && (!only || it.only?.() === only);
    if (was) it.fold(); else if (only && it.isOpen()) it.toggle(true, only); else it.toggle(true, only);
    sync();
  };
  const picked = () => safe(() => sec().sound?.pickedRow?.());
  const sound = (op) => () => { sec().sound?.pressPicked?.(op); sync(); tell(E[op], 'press'); };
  const E = {
    more,
    pin: mk('pin', 'Pin', '', () => { shell.pin(); sync(); tell(E.pin, 'press'); }),
    lists: mk('lists', 'Playlists', 'play one of your playlists', menu('music', 'list')),
    moods: mk('moods', 'Moods', 'play music in a mood, like calm or happy', menu('music', 'mood')),
    down: mk('down', 'Quieter', '', sound('down')), up: mk('up', 'Louder', '', sound('up')),
    mute: mk('mute', 'Mute this panel', '', sound('mute')), solo: mk('solo', 'Only this one', '', sound('solo')),
    every: mk('every', 'Every panel', 'how loud each panel is, each with its own Mute', menu('sound')),
    editdash: mk('editdash', 'Edit dashboard', '', () => { shell.editDashboard(); sync(); }),
    ai: mk('ai', 'Ask my AI', '', () => ask('ask')),
    what: mk('what', 'What is this?', 'press this, then touch anything once. It is explained, and not pressed. Free, with no AI', (e) => whatIs(e)),
    askmore: mk('askmore', 'Ask for more', 'ask for a book, a topic, or a lesson to be added. It goes on a list, and whoever owns this account says yes first', () => shell.askMore()),
    comment: mk('comment', 'Leave a comment', 'tell the team something about what is showing', () => ask('comment')),
    change: mk('change', 'Request a change', 'opens the project’s page on GitHub in a new tab. It needs a GitHub account, and anybody can read what is written there', () => win.open(FEEDBACK_HREF, '_blank', 'noopener')),
  };
  Object.assign(E, {
    wasTheme: mk('wasTheme', 'The one before', '', () => wear(before1)),
    auto: mk('auto', 'Pick for me', 'the theme that suits this device, picked for you', () => wear('device')),
    pictures: mk('pictures', 'With pictures', 'every theme with a picture of it, and making your own, in the settings', () => shell.themeMenu()),
    darkbar: mk('darkbar', 'Keep the bar dark', '', () => { shell.barDark(!shell.barDark()); sync(); tell(E.darkbar, 'press'); }),
  });
  E.set = mk('set', 'Set', '', () => openSets(!setOpen));
  E.clock = mk('clock', 'Small clock', 'a small clock in a corner of the dashboard, or of one module', () => { clock.toggle(); sync(); });
  E.starters = mk('starters', 'Starters', 'ready-made dashboards to start from, like one of your health, and one that puts things on a timeline', () => openStarts(!starting));
  for (const k of ['lists', 'moods', 'every', 'clock']) E[k].dataset.opens = 'menu';         // the switch's walk goes into the rows (transport_bar.js)
  E.change.dataset.pointerOnly = '';       // it leaves the site, and somebody using one switch could not come back
  const ask = (part) => win.dispatchEvent(new win.CustomEvent(COMMENT_OPEN, { detail: { part } }));
  // The small clock's own rows (clock_section.js). It and the bar's other menus put each other away.
  const foldRest = () => { for (const k of ['sound', 'music', 'pdf', 'row']) sec()[k]?.fold?.(); };
  const clockNow = () => (has('clock') ? safe(() => shell.clock()) : null);
  const clock = has('clock') ? createClockSection({ root, model: clockNow, set: (p) => shell.setClock(p), onOpen: foldRest }) : null;
  let boardEls = [];

  /* ---------- to start from ---------- */
  const starts = doc.createElement('div');
  starts.className = 'bt-starts'; starts.setAttribute('role', 'group'); starts.setAttribute('aria-label', 'starter dashboards');
  let starting = false, handyEls = [], handySig = '';
  function openStarts(on1) {
    if (starting === on1) return;
    starting = on1; page = 0; if (on1) { foldRest(); clock?.fold(); }
    sync(); keep(); safe(show);
    told = null; if (on1) say('Starters', 'Press one to open it. One with a + is made for you first, and is then yours to change.'); else idle();
  }
  // After the panels, which are drawn again whenever they change, so these are put back at the end each time.
  function drawHandy() {
    const m = has('handy') && !hostButtons().some((b) => b.dataset.host === 'switch') ? safe(() => shell.handy()) : null, sig = JSON.stringify(m || '');
    if (sig !== handySig) {
      handySig = sig;
      for (const b of handyEls) b.remove();
      const one = (key, type, label, title) => {
        const b = mk(key, label, title, async () => { await shell.useHandy(type); if (!dead) { sync(); idle(); } });
        b.className = 'bt-handy'; return b;
      };
      handyEls = !m ? [] : [...(m.back ? [one('handy-back', m.back.type, `↩ ${m.back.label}`, `puts ${m.back.label} back where ${m.on} is`)] : []),
        ...m.list.map((x) => one(`handy-${x.type}`, x.type, `+ ${x.label}`, `shows it where ${m.on} is. The way back to ${m.on} is then here`))];
    }
    const at = [...mods.children].slice(-handyEls.length || Infinity);
    if (handyEls.some((b, i) => at[i] !== b)) mods.append(...handyEls);
  }

  /* ---------- the themes ---------- */
  const looks = doc.createElement('div');
  looks.className = 'bt-looks'; looks.setAttribute('role', 'group'); looks.setAttribute('aria-label', 'themes');
  let before1 = null, tried = false, lookSig = null, toNow = false;       // the theme from before this visit, whether one was picked in it, what is drawn, and "open on the page it is on"
  const themesNow = () => (has('themes') ? safe(() => shell.themes()) : null);
  function wear(id) {
    const m = themesNow();
    if (!id || !m || id === m.now) return;
    if (!tried || id === before1) before1 = m.now || null;
    tried = true;
    shell.pickTheme(id);
    sync(); safe(show);
    told = null; tell(lookOf(id) || E.auto, 'press');
  }
  // What stands in the theme's scene.
  const stands = doc.createElement('div');
  stands.className = 'bt-sets'; stands.setAttribute('role', 'group'); stands.setAttribute('aria-label', 'what is in the scene');
  let setOpen = false, setSig = null;
  const setsNow = () => (has('sets') ? safe(() => shell.sets()) : null);
  function openSets(on1) {
    if (setOpen === on1) return;
    setOpen = on1; page = 0; if (!on1) toNow = true;
    sync(); keep(); safe(show);
    told = null; if (on1) say('What’s in the scene', 'Press one to see it on this screen. It shows in every theme with room for it.'); else idle();
  }
  // A picture is drawn as an image, apart from the page: the same stage may be standing behind the bar, and the two would share their parts.
  async function picture(s, box) {
    try { const svg = await s.picture(); if (!dead && box.isConnected) { const im = doc.createElement('img'); im.alt = ''; im.src = `data:image/svg+xml,${encodeURIComponent(svg)}`; box.replaceWith(im); } } catch (err) { console.error('bar tabs: a set’s picture', err); }
  }
  function drawSets() {
    const m = setsNow(); if (!m) return;
    const room = (m.where || []).map((w) => themeName(w).name);      // the first three are named: what fits on the line
    const list = m.list || [], now = list.find((s) => s.id === m.now), sig = list.map((s) => s.id).join();
    if (!list.length) setOpen = false;
    off(E.set, !list.length);
    put(E.set, now ? `Set: ${now.label.toLowerCase()}` : 'Set');
    E.set.title = list.length ? 'what’s in the scene, like a band on a stage. Press to see them' : `what’s in the scene, like a band on a stage. This theme has no room for one. Themes that have: ${room.slice(0, 3).join(', ')}${room.length > 3 ? `, and ${room.length - 3} more` : ''}`;
    attr(E.set, 'aria-expanded', String(setOpen)); attr(stands, 'data-open', setOpen); attr(looks, 'data-away', setOpen);
    if (!setOpen) return;
    if (sig !== setSig) {
      setSig = sig;
      const made = list.map((s) => {
        const b = mk(`set-${s.id}`, s.label, s.what, () => { shell.pickSet(s.id); sync(); safe(show); told = null; tell(b, 'press'); }), box = doc.createElement('i');
        b.dataset.set = s.id; b.prepend(box); return [s, b, box];
      });
      stands.replaceChildren(...made.map(([, b]) => b));
      for (const [s, , box] of made) if (s.picture) picture(s, box);
    }
    for (const b of stands.children) { const on1 = b.dataset.set === m.now; attr(b, 'aria-pressed', String(on1)); attr(b, 'data-now', on1); }
  }
  const lookOf = (id) => [...looks.children].find((b) => b.dataset.look === id) || null;
  const themeVars = (id) => { const v = paintedTheme(id)?.vars || {}; return { ...v, '--on-accent': v['--accent'] ? onColor(v['--accent']) : '' }; };
  function drawLooks() {
    const m = themesNow(); if (!m) return;
    const s = JSON.stringify(m.list);
    if (s !== lookSig) {
      lookSig = s;
      const sorted = m.list.map((t) => ({ value: t.id, label: t.label })).sort(THEME_SORTS[0].compare), names = sorted.map((t) => themeName(t.label).name);
      looks.replaceChildren(...sorted.map((t, i) => {
        const n = themeName(t.label), twin = names.filter((x) => x === n.name).length > 1;
        const say1 = [n.more, safe(() => isMovingTheme(t.value), false) ? `${n.more ? 'Its' : 'its'} picture moves` : ''].filter(Boolean).join('. ');
        const b = mk(`look-${t.value}`, twin ? t.label : n.name, say1 || 'colors only, no picture', () => wear(t.value));
        b.dataset.look = t.value;
        return b;
      }));
    }
    for (const b of looks.children) {
      const on1 = b.dataset.look === m.now, c = safe(() => barColors(themeVars(b.dataset.look)));
      for (const [k, v] of Object.entries(c || {})) if (b.style.getPropertyValue(k) !== v) b.style.setProperty(k, v);
      attr(b, 'aria-pressed', String(on1)); attr(b, 'data-now', on1);
    }
    const was = before1 && before1 !== m.now ? before1 : null, t = was && m.list.find((x) => x.id === was);
    off(E.wasTheme, !was);
    put(E.wasTheme, was ? `Back to ${t ? themeName(t.label).name : isDeviceTheme(was) ? 'the one picked for me' : 'the one before'}` : 'The one before');
    E.wasTheme.title = was ? 'the theme you had before' : 'the way back to the theme you have now, when you have picked another';
    attr(E.auto, 'aria-pressed', String(isDeviceTheme(m.now)));
    const dark = has('barDark') && !!safe(() => shell.barDark());
    attr(E.darkbar, 'aria-pressed', String(dark)); E.darkbar.title = dark ? 'the bar is dark green in every theme. Press for the theme’s colors' : 'the bar stays dark green, whatever the theme';
  }

  /* ---------- which buttons, and where ---------- */
  const act = (name) => actions.querySelector(`:scope > [data-act="${name}"]`);
  const up = (el) => (el && !el.hidden ? el : null);                // it can act on this screen, if not at this moment
  const inCall = (k) => { const c = actions.querySelector(':scope > [data-call-controls]'); return c && !c.hidden ? [...c.querySelectorAll('button')].filter((b) => (b.dataset.call === 'hangup') === k) : []; };
  function hostButtons() {
    const h = safe(host);
    return h ? [...h.children] : [];
  }
  // Who is always there, but for a phone in a call.
  const whoStays = () => !(wide === false && inCall(true)[0]);
  const LAYOUT = {
    control() {
      const nav = actions.hasAttribute('data-picked-nav');
      const own = [...actions.querySelectorAll(':scope > [data-picked-bar]:not([hidden]) button')];
      const mine = (d) => (nav ? own.find((b) => b.dataset.does === d) : null), theirs = (b) => !!b?.dataset.words;
      const first = mine('prev') || up(act('mediatrackprev')), third = mine('next') || up(act('mediatracknext'));
      const rest = [...inCall(false), ...own.filter((b) => b !== first && b !== third), up(act('mediarewind')), up(act('mediaforward')), up(act('mediastop')),
        up(act('pageprev')), up(act('pagenext')), up(act('shuffle')), ...[0, 1, 2].map((n) => up(act(`shufflekeep${n}`))),
        // The panel's own Previous and Next do what the bar's do. Where a track button has the place, Back and Next are not here at all: in
        // Music they move the light from one of its buttons to the next, and the bar has nothing that presses the one lit. A switch and the
        // keys move it without them. Something somebody built, with its own word for "the one before", may mean something else by Back.
        ...(nav ? [] : [theirs(first) ? up(act('back')) : null, theirs(third) ? up(act('next')) : null])].filter(Boolean);
      return [[first || up(act('back')), up(act('playpause')), third || up(act('next')), ...Array.from({ length: 3 }, (_, i) => rest[i] || null), up(act('panel'))], rest.slice(3)];
    },
    modules() {
      const mine = hostButtons().find((b) => b.dataset.host === 'switch'), big = up(act('bigger')), small = up(act('smaller'));
      return [[mine || up(act('switch')), big, small, up(act('editpanel')), up(act('swap')), up(act('notifyspace')), clockNow() ? E.clock : null], []];
    },
    dashboards() {
      const all = hostButtons().filter((b) => b.dataset.host !== 'switch'), save = all.find((b) => b.dataset.host === 'save');
      const rest = [...all.filter((b) => b !== save), ...boardEls, whoStays() ? null : up(act('who'))].filter(Boolean);
      return [[save || up(act('save')), up(act('pdf')), has('editDashboard') ? E.editdash : null, starts.children.length ? E.starters : null, ...Array.from({ length: 3 }, (_, i) => rest[i] || null)], rest.slice(3)];
    },
    sound: () => [[sec().music?.only ? E.lists : null, sec().music?.only ? E.moods : null, E.down, E.up, E.mute, E.solo, E.every], []],
    ask: () => [[E.ai, E.what, has('askMore') ? E.askmore : null, doc.documentElement.dataset[COMMENT_FLAG] === 'on' ? E.comment : null, E.change, null, null], []],
    themes: () => [[E.wasTheme, E.auto, has('themeMenu') ? E.pictures : null, has('barDark') ? E.darkbar : null, has('sets') ? E.set : null, null, null], []],
  };

  /* ---------- drawing ---------- */
  const attr = (el, name, v) => { if (v == null || v === false) { if (el.hasAttribute(name)) el.removeAttribute(name); } else if (el.getAttribute(name) !== String(v)) el.setAttribute(name, v === true ? '' : v); };
  const put = (el, words) => { if (newWords(el, words)) el.textContent = words; };
  const off = (b, yes) => { if (b.disabled !== !!yes) b.disabled = !!yes; };
  function paintOwn() {
    const r = tab === 'sound' ? picked() : null, name = safe(() => sec().sound?.pickedName?.(), '') || 'The panel you picked', none = `${name} makes no sound here`;
    const row = tab === 'sound' && r;
    off(E.down, !row || row.low); off(E.up, !row || row.high); off(E.mute, !row); off(E.solo, !row);
    const at = row ? (row.muted ? 'muted' : `at ${Math.round(row.volume * 100)}%`) : '';
    E.down.title = row ? `makes ${name} quieter. It is ${at}` : none; E.up.title = row ? `makes ${name} louder. It is ${at}` : none;
    put(E.mute, row?.muted ? 'Unmute this panel' : 'Mute this panel'); E.mute.title = row ? (row.muted ? `${name} is muted. Press for its sound` : `no sound from ${name}`) : none;
    E.solo.title = row ? (row.solo ? `only ${name} is heard now. Press to hear the rest` : `you hear ${name}, and the other panels go quiet until you press it again`) : none;
    attr(E.mute, 'aria-pressed', String(!!row?.muted)); attr(E.solo, 'aria-pressed', String(!!row?.solo));
    const m = sec().music;
    for (const [b, yes] of [[E.lists, m?.isOpen?.() && m.only?.() === 'list'], [E.moods, m?.isOpen?.() && m.only?.() === 'mood'], [E.every, sec().sound?.isOpen?.()]]) attr(b, 'aria-expanded', String(!!yes));
    if (clock?.isOpen()) clock.paint();
    attr(E.clock, 'aria-expanded', String(!!clock?.isOpen()));
    const pinned = has('pinned') && !!safe(() => shell.pinned());
    put(E.pin, pinned ? 'Pinned' : 'Pin'); attr(E.pin, 'aria-pressed', String(pinned));
    E.pin.title = pinned ? 'the bar stays up. Press to let it go away by itself again' : 'keeps the bar up, and the panels make room for it. Press it again, or Hide, to undo it';
    const editing = has('editing') && !!safe(() => shell.editing());
    put(E.editdash, editing ? 'Stop editing' : 'Edit dashboard'); E.editdash.title = editing ? 'put the editing windows away' : 'move and size the panels on this dashboard. Set up dashboards is where its modules are chosen';
    attr(E.editdash, 'aria-pressed', String(editing)); attr(E.starters, 'aria-expanded', String(starting));
    const flag = doc.documentElement.dataset[COMMENT_FLAG], can = flag === 'on' || flag === 'ask';
    off(E.ai, !can || who === false);
    E.ai.title = !can || who === false ? 'no AI is set up to answer here yet' : who ? `asks about what is showing. It goes to: ${who}` : 'asks an AI about what is showing. It says which one, and if it costs, before anything is sent';
  }
  function order() {
    const call = actions.querySelector(':scope > [data-call-controls]'), own = actions.querySelector(':scope > [data-picked-bar]');
    const at = (k) => (k === '@call' ? [call] : k === '@picked' ? [own] : k === '+boards' ? boardEls : k === '+more' ? [more] : k === '+pin' ? [E.pin] : k === '+editdash' ? [E.editdash] : k === '+starters' ? [E.starters] : k === '+clock' ? [E.clock] : [act(k)]);
    const head = ORDER.flatMap(at).filter(Boolean), tail = LAST.flatMap(at).filter(Boolean), named = new Set([...head, ...tail]);
    const want = [...head, ...[...actions.children].filter((c) => !named.has(c)), ...tail];
    if (want.some((c, i) => actions.children[i] !== c)) { const f = doc.activeElement; actions.append(...want); if (f && actions.contains(f) && doc.activeElement !== f) f.focus({ preventScroll: true }); }
  }
  // A panel's own button that goes away when it is pressed can bring others in its place (Auto scroll: Slower, Faster, Stop). Pressed on a page
  // behind More, those were on the first page and this one stayed up, so Stop had to be looked for. So the page goes to the first of them.
  // They come a moment after the press, so it is asked until they do, or something else is pressed. transport_bar.js moves a switch's light the same way.
  let swap = null;                // { key, had }: the one pressed, and those of that panel that were there then
  const ownNow = () => [...actions.querySelectorAll(':scope > [data-picked-bar]:not([hidden]) button[data-picked]')];
  const pressedOwn = (e) => { const b = e.target.closest?.('button'); if (b && root.contains(b)) swap = b.dataset.picked ? { key: b.dataset.picked, had: new Set(ownNow().map((x) => x.dataset.picked)) } : null; };
  function turned(fixed, rest) {
    if (!swap || tab !== 'control') return null;
    const now = ownNow(), came = now.find((b) => !swap.had.has(b.dataset.picked));
    if (!came || now.some((b) => b.dataset.picked === swap.key)) return null;
    swap = null;
    for (let n = 0, p; (p = pageOf(fixed, rest, n)), n < p.pages; n++) if (p.places.includes(came)) return p;
    return null;
  }
  /** Draw it all again from what the bar is now. Writes only what differs, so the watch below settles. */
  function sync() {
    if (dead) return;
    const around = roomOf();
    if (around !== seenIn) { seenIn = around; size?.observe(around); }
    const width = around.clientWidth / (Number(win.getComputedStyle(root).zoom) || 1);
    // HOME ON A PHONE KEEPS THE ONE ROW TOO. Its bar does not go away (modules.html `barFloats`), so the tabs would have a third of the phone for
    // good. AGAINST: the same dashboard has two looks there. On a screen the bar comes up when asked and goes, so a phone has the tabs.
    // No width yet (not on the page): as it was, or a bar being built would flash from one to the other.
    const room = !width ? active : width >= NARROW_PX || (width >= LEAST_PX && !root.closest('.k-embed'));
    const want = room && !!safe(on);
    if (want !== active) { if (want) start(); else stop(); }
    if (!active) return;
    if (width) wide = width >= NARROW_PX;
    attr(root, 'data-tabs', wide ? 'wide' : 'narrow');
    paintOwn();
    const [fixed, rest] = LAYOUT[tab]();
    const p = turned(fixed, rest) || pageOf(fixed, rest, page), page0 = page;
    // Modules and Themes: every one in its own rows, and More in its place when there are more than those rows hold.
    if (tab === 'themes') { drawLooks(); drawSets(); }
    if (tab === 'modules') drawHandy();
    const box = tab === 'modules' ? mods : tab === 'themes' ? (setOpen ? stands : looks) : tab === 'dashboards' && starting ? starts : null;
    attr(starts, 'data-open', box === starts);
    const panels = box ? [...box.children].filter((b) => b.tagName === 'BUTTON') : [], per = wide === false ? 4 : 8;
    const zoom = Number(win.getComputedStyle(root).zoom) || 1, fits = per * listRows(per, (around.clientHeight || 0) / zoom, wide === false);
    const pages = box ? Math.max(1, Math.ceil(panels.length / fits)) : p.pages;
    page = box ? (toNow ? Math.max(0, Math.floor(panels.findIndex((b) => b.hasAttribute('data-now')) / fits)) : page0) % pages : p.page;
    toNow = false;
    const shown = panels.slice(page * fits, (page + 1) * fits);
    // Somebody already past the first page keeps the way back.
    const leads = pages > 1 && (box || page > 0 || rest.some((b) => b && !b.disabled));
    const places = p.places.length === PLACES ? p.places : [...p.places, leads ? more : null];
    put(more, pages > 1 && page > 0 ? `More (${page + 1} of ${pages})` : 'More');
    more.title = page + 1 < pages ? (tab === 'modules' ? 'more of the panels on this dashboard' : tab === 'themes' ? 'more themes' : box ? 'more starter dashboards' : 'more buttons for this tab') : tab === 'modules' ? 'back to the first panels' : tab === 'themes' ? 'back to the first themes' : box ? 'back to the first starter dashboards' : 'back to the first buttons';
    order();
    const hang = inCall(true)[0] || null, keep = new Map([[hang, 'hang'], ...[...(whoStays() ? ['gohome', 'who'] : ['gohome']), 'hush', 'settings', 'fs', 'hidebar'].map((k) => [up(act(k)), k]), [has('pin') ? E.pin : null, 'pin']]);
    attr(root, 'data-hang', !!hang); attr(root, 'data-who', whoStays() && !!up(act('who'))); attr(root, 'data-tab-now', tab);
    const all = [...actions.children, ...mods.children, ...looks.children, ...stands.children, ...starts.children, ...actions.querySelectorAll('[data-call-controls] button,[data-picked-bar] button'), ...hostButtons()];
    for (const el of all) {
      if (el.matches('[data-call-controls],[data-picked-bar],.bt-slot') || el === info) continue;
      const i = places.indexOf(el), k = keep.get(el), l = shown.indexOf(el);
      attr(el, 'data-always', k || null); attr(el, 'data-place', i >= 0 ? i + 1 : null); attr(el, 'data-list', l >= 0 ? l + 1 : null); attr(el, 'data-tab-off', i < 0 && l < 0 && !k);
    }
    const grown = shown.length ? `${tab} ${shown.length}/${per} ${around.clientWidth}x${around.clientHeight}` : '';
    for (const m of [mods, looks, stands, starts]) attr(m, 'data-bar-grown', !!grown && m === box);
    if (grown !== grew) { grew = grown; placeMenus(root); }
    slots.forEach((s, i) => { attr(s, 'data-place', places[i] ? null : i + 1); attr(s, 'data-tab-off', !!places[i]); });
    // Home's own Save stands in the ordinary one's place, and is never off: it is lit while something is not saved (transport_bar.js drawHost).
    const hostSave = hostButtons().find((b) => b.dataset.host === 'save'), waiting = hostSave ? hostSave.dataset.primary === '1' : !!up(act('save')) && !act('save').disabled;
    tabEls.forEach((b, i) => {
      attr(b, 'aria-pressed', String(TABS[i].id === tab));
      const dot = TABS[i].id === 'dashboards' && waiting;            // as Arrange had: something there is waiting
      attr(b, 'data-waiting', dot); attr(b, 'aria-label', dot ? `${TABS[i].label}, with changes that are not saved` : null);
    });
    const how = safe(line, 'shown');
    if (info.hidden !== (how === 'off' && !what)) info.hidden = how === 'off' && !what;
    if (told && !told.isConnected) idle();
  }

  /* ---------- the dashboards ---------- */
  function drawBoards(m) {
    boards = m;
    for (const b of boardEls) b.remove();
    boardEls = [];
    if (!m) return;
    const go = (kind, id, label, title, now = false) => {
      const b = mk(`board-${kind}-${id}`, label, title, async () => {
        if (kind === 'offer') say('', `Making ${label.replace(/^\+ /, '')}…`);
        const r = await shell.goBoard(kind, id);
        if (dead) return;
        if (r?.note) say('', r.note);
        readBoards();
      });
      if (now) { b.dataset.now = ''; b.disabled = true; }
      boardEls.push(b);
    };
    if (m.back) go('back', m.back.id, `← ${m.back.name || 'The last one'}`, 'one dashboard back');
    if (m.home && m.home.id !== m.back?.id) go('home', m.home.id, `⇤ ${m.home.name || 'First one'}`, 'the dashboard this screen started on');
    if (m.leave) go('leave', '', 'Set up dashboards', 'opens the page where you choose which modules a dashboard has, and make new ones. It has a way back to this one');
    for (const d of m.list || []) go('board', d.id, d.name || 'Dashboard', d.id === m.current ? 'the dashboard you are on' : `shows your ${d.name || 'other'} dashboard`, d.id === m.current);
    actions.append(...boardEls);
    starts.replaceChildren(...(m.offers || []).map((o) => mk(`board-offer-${o.key}`, `${o.have ? '' : '+ '}${o.label}`, `${o.have ? 'opens the one you have.' : 'a ready-made one you do not have yet.'} ${o.blurb || ''}`.trim(), async () => {
      if (!o.have) say('', `Making ${o.label}…`);
      const r = await shell.goBoard('offer', o.key);
      if (dead) return;
      if (r?.note) say('', r.note); else openStarts(false);
      readBoards();
    })));
    if (!starts.children.length) starting = false;
  }
  async function readBoards() {
    if (!has('boards')) return;
    const m = await Promise.resolve().then(() => shell.boards()).catch((err) => { console.error('bar tabs: dashboards', err); return null; });
    if (dead || !active || !m) return;
    const sig = JSON.stringify(m);
    if (sig === JSON.stringify(boards)) return;
    drawBoards(m); sync();
  }
  async function readWho() {
    if (!has('askWho')) return;
    const w = await Promise.resolve().then(() => shell.askWho()).catch(() => null);
    if (dead || !active) return;
    who = w; paintOwn(); if (told === E.ai) tell(E.ai, 'again');
  }

  /* ---------- the line ---------- */
  const nameOf = (b) => (b.dataset.soundKey || b.dataset.soundFor || !/\p{L}{2}/u.test(b.textContent) ? b.getAttribute('aria-label') || b.title : b.textContent).replace(/\s+/g, ' ').trim();
  function wordsFor(b) {
    const name = nameOf(b);
    let text = (b.title || '').trim();
    if (!text && b.classList.contains('k-dot')) text = b.classList.contains('on') ? 'the panel you picked. Control has its buttons' : 'picks this panel. Its buttons are then in Control';
    if (text.toLowerCase() === name.toLowerCase()) text = '';
    const say1 = name ? `${name[0].toUpperCase()}${name.slice(1)}` : '';
    return [say1, text ? `${text[0].toUpperCase()}${text.slice(1)}${/[.!?]$/.test(text) ? '' : '.'}` : ''];
  }
  function say(name, text, aloud = false) {
    put(infoB, name && text ? `${name}:` : name); put(infoS, `${name && text ? ' ' : ''}${text}`);
    if (aloud && safe(line) === 'aloud' && has('say')) shell.say([name, text].filter(Boolean).join('. '));
  }
  function tell(b, via) {
    if (!b || !active) return;
    if (b === told && via !== 'again' && via !== 'press' && via !== 'hold') return;
    told = b;
    say(...wordsFor(b), via === 'scan' || via === 'hold');
  }
  function idle() {
    told = null;
    if (what) return;
    const on1 = mods.querySelector('.k-dot.on')?.textContent?.trim();
    say('', on1 ? `${on1} is picked. Control has its buttons.` : 'Point at a button, or hold a finger on it, to see what it does.');
  }

  /* ---------- "What is this?" ---------- */
  const EATS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'];
  function endWhat() {
    if (!what) return;
    clearTimer(what.t);
    for (const t of EATS) what.el.removeEventListener(t, eat, true);
    what = null; attr(root, 'data-what', null); sync();
  }
  function eat(e) {
    // The press on "What is this?" itself, and the tabs: somebody may want what is on another one.
    const own = e.target.closest?.('[data-tab],[data-tab-key="what"],[data-tab-key="more"]');
    if (own && root.contains(own)) return;
    e.stopPropagation(); e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault();
    if (e.type !== 'click') return;
    const b = e.target.closest?.('button');
    endWhat(); safe(show);
    if (b && root.contains(b)) { told = null; tell(b, 'hold'); return; }
    const w = safe(() => explainAt(e.target));
    told = null;
    say(w?.title || (b ? nameOf(b) : ''), w?.text || (b?.title || 'There is nothing written about that yet.'), true);
  }
  function whatIs(e) {
    if (what) { endWhat(); idle(); return; }
    // A switch or a key has no finger to point with: what is picked is explained.
    const el = safe(screen);
    if (!(e?.detail > 0) || !el) { shell.help?.(); return; }
    what = { el, t: setTimer(() => { endWhat(); idle(); }, WHAT_MS) };
    for (const t of EATS) el.addEventListener(t, eat, { capture: true, passive: false });
    attr(root, 'data-what', true); told = null; sync();
    say('What is this?', 'Touch anything once. It is explained, and not pressed.', true);
  }

  /* ---------- a finger, a pointer, the keyboard, the switch's light ---------- */
  const buttonAt = (e) => { const b = e.target.closest?.('button'); return b && root.contains(b) ? b : null; };
  const letGo = () => { clearTimer(hold); hold = null; };
  const LISTEN = {
    pointerover(e) { if (e.pointerType !== 'touch') tell(buttonAt(e), 'pointer'); },
    pointerleave() { if (!what) idle(); },
    focusin(e) { tell(buttonAt(e), 'focus'); },
    pointerdown(e) {
      held = false; letGo();
      const b = buttonAt(e);
      if (!b || e.pointerType === 'mouse' || what) return;
      hold = setTimer(() => { hold = null; held = true; safe(show); tell(b, 'hold'); }, HOLD_MS);
    },
    pointerup: letGo, pointercancel: letGo,
    contextmenu(e) { if (held || hold) e.preventDefault(); },
    click(e) { if (held && e.detail > 0) { held = false; e.preventDefault(); e.stopPropagation(); } },
  };
  let eye = null, queued = false, seenIn = null, grew = '';
  const roomOf = () => root.closest('.kiosk') || root.parentElement || root;
  const soon = () => { if (queued || dead) return; queued = true; win.queueMicrotask(() => { queued = false; sync(); }); };

  function start() {
    active = true;
    if (TABS.some((t) => t.id === shell?.kept?.tab)) { tab = shell.kept.tab; page = shell.kept.page || 0; if (tab === 'dashboards') readBoards(); if (tab === 'ask') readWho(); }
    ensureCss(doc);
    before = [...actions.children];
    root.prepend(strip); root.append(looks, stands, starts, info, ...slots);
    actions.append(...Object.values(E));
    for (const [t, fn] of Object.entries(LISTEN)) root.addEventListener(t, fn, { capture: t === 'click' || t === 'pointerdown' });
    root.addEventListener('click', pressedOwn, true);
    eye = new win.MutationObserver((list) => {
      let lit = null, redraw = false;
      for (const m of list) {
        if (m.attributeName === 'data-cursor') { if (m.target.hasAttribute('data-cursor')) lit = m.target; } else if (m.attributeName === 'title') continue; else if (!info.contains(m.target)) redraw = true;
      }
      if (lit) tell(lit, 'scan');
      // The button the line is about changed its words (Pause is Play now): so does the line. Asked beside the light, not instead of it: a
      // press draws the light again on the same button, in the same moment as its new words.
      if (told && !what && root.contains(told) && list.some((m) => m.attributeName !== 'data-cursor' && told.contains(m.target))) tell(told, 'again');
      if (redraw) soon();
    });
    doc.addEventListener(THEME_PAINTED_EVENT, soon);       // picked in the settings, or on another screen
    eye.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'title', 'data-cursor', 'data-picked-nav'] });
    idle();
  }
  function stop() {
    active = false; endWhat(); letGo(); clock?.fold();
    eye?.disconnect(); eye = null; doc.removeEventListener(THEME_PAINTED_EVENT, soon);
    for (const [t, fn] of Object.entries(LISTEN)) root.removeEventListener(t, fn, { capture: t === 'click' || t === 'pointerdown' });
    root.removeEventListener('click', pressedOwn, true); swap = null;
    looks.replaceChildren(); looks.removeAttribute('data-bar-grown'); lookSig = null; looks.removeAttribute('data-away'); stands.replaceChildren(); for (const a of ['data-bar-grown', 'data-open']) stands.removeAttribute(a); setOpen = false; setSig = null; starts.replaceChildren(); starts.removeAttribute('data-bar-grown'); starting = false; handySig = '';
    for (const el of [strip, looks, stands, starts, info, ...slots, ...Object.values(E), ...boardEls, ...handyEls]) el.remove();
    boardEls = []; handyEls = []; boards = null; away = null; tab = TABS[0].id; page = 0;
    mods.removeAttribute('data-bar-grown'); mods.style.maxHeight = mods.style.overflow = ''; if (grew) { grew = ''; placeMenus(root); }
    for (const a of ['data-tabs', 'data-tab-now', 'data-hang', 'data-who', 'data-what']) root.removeAttribute(a);
    for (const el of root.querySelectorAll('[data-place],[data-list],[data-always],[data-tab-off]')) for (const a of ['data-place', 'data-list', 'data-always', 'data-tab-off']) el.removeAttribute(a);
    const was = (before || []).filter((c) => c.parentNode === actions), since = [...actions.children].filter((c) => !was.includes(c));
    actions.append(...was);
    for (const c of since) actions.insertBefore(c, act('settings'));        // drawn while the tabs were on (talk_note.js): before the gear, where it goes
    before = null;
  }
  /** For a bar of this screen that is drawn again: the tab somebody picked, and the page they went to. */
  function keep() { const k = shell?.kept; if (k) { k.tab = tab; k.page = page; } }
  /** Show a tab. */
  function open(id) {
    if (dead || !TABS.some((t) => t.id === id)) return;
    if (id !== tab) { foldRest(); clock?.fold(); starting = false; setOpen = false; }
    if (id === 'themes' && id !== tab) { tried = false; toNow = true; }
    away = null; tab = id; page = 0; sync(); keep(); safe(show);
    if (!active) return;
    told = null;
    const t = TABS.find((x) => x.id === id);
    if (!what) say(t.label, `${t.say[0].toUpperCase()}${t.say.slice(1)}.`);
    if (id === 'dashboards') readBoards();
    if (id === 'ask') readWho();
    // Its rows at once: what is making that noise is most of why somebody opens it. AGAINST: a taller bar. "Every panel" puts them away.
    if (id === 'sound') { sec().sound?.toggle?.(true); sync(); }
  }
  // Watched with the tabs off as well: a window made wider has room for them. Given at once by the browser, so a bar put on the page later is measured then.
  const size = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(soon) : null;
  size?.observe(root);
  sync();
  return {
    sync, open,
    tab: () => tab, active: () => active, boards: readBoards,
    /** The bar is going away. Called before its rows are folded, which spares a small computer the meters, so that `back` can open them again. */
    rest() { clock?.fold(); if (!active || away) return; away = { sound: tab === 'sound' && !!sec().sound?.isOpen?.() }; if (!what) idle(); },
    /** The bar is back: the same tab and page, its rows, and its lists read again. Asked at every touch, so it is nothing when the bar was not away. */
    back() {
      if (!away) return;
      const { sound } = away; away = null;
      if (!active) return;
      if (tab === 'dashboards') readBoards();
      if (tab === 'ask') readWho();
      if (sound) sec().sound?.toggle?.(true);
      sync();
    },
    destroy() { size?.disconnect(); if (active) stop(); dead = true; clock?.destroy(); },
  };
}
