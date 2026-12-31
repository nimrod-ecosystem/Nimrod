// shell_verbs.js — WHAT THE BAR'S BUTTONS SAY, AS TOPICS. Step 6 Stage 3b (2026-09-30).
//
// Mike, 2026-09-30: the transport bar, the settings menu and the edit menus are MODULES PLACED in a
// dashboard -- "They're not being drawn by a module. They're being placed in the dashboard." So a
// placed bar cannot call into the kiosk's closure the way the kiosk's own buttons do. It says what
// was pressed, on the bus, and the SHELL does it -- with the very same functions its own plain bar
// calls. One implementation of Next, Back, Hush, Settings and Full screen, however many things can
// press them: a placed bar, the plain bar, and later a flower pot or a door in a room (room doc §3.1,
// "a decoration that is a control is an input device").
//
// NOT ON THE DRIVE ALLOWLIST and not in the verb map: these are the screen's own chrome, not verbs a
// module answers, and a person on the far end of a socket does not get them by accident.

export const SHELL_NEXT = 'shell/next';            // Next: the focused panel's next thing
export const SHELL_PREV = 'shell/prev';            // Back
export const SHELL_PANEL = 'shell/panel';          // Panel ▸: move focus to the next panel
// Mute on/off: everything the site can silence (audio_bus.js argues what still sounds). The topic keeps the name it had when the
// button was Hush, because switches and Dials are bound to it.
export const SHELL_HUSH = 'shell/hush';
export const SHELL_MUTE_ON = 'shell/mute-on';      // said aloud, or a switch that should only ever mute
export const SHELL_MUTE_OFF = 'shell/mute-off';
export const SHELL_SOUND = 'shell/sound';          // "Sound ▸" on the bar, open or folded (sound_section.js)
export const muteTitle = (on, alarmsToo = false) => {
  const still = alarmsToo ? 'Calls and the talk board are still heard' : 'Calls, the talk board, and alarms are still heard';
  return on ? `everything is muted. Press to bring the sound back. ${still}` : `mute everything: voices, music, games, and videos. ${still}`;
};
// The words on the button say what is still heard: a title is not seen on a touch screen, or from across a room.
export const muteLabel = (on, alarmsToo = false) => (on ? (alarmsToo ? '🔇 Muted' : '🔇 Muted, not alarms') : 'Mute');
export const SHELL_MENU = 'shell/menu';            // the settings menu, open/closed
export const SHELL_FULLSCREEN = 'shell/fullscreen';
export const SHELL_HOME = 'shell/home';            // the screen picker (the bar's "Dashboards" since row 2.172)
// ⌂ Home (row 2.172, Mike 2026-11-01: "There should be a new home button that actually takes you to your home page"):
// signed in in a browser, your Home page; a screen let in by its own key, or signed out, its first dashboard. kiosk.js.
export const SHELL_GO_HOME = 'shell/go-home';
// Previous page / Next page (row 2.190): the picked panel's boards or views. kiosk.js turnPagePanel.
export const SHELL_PAGE_NEXT = 'shell/page-next';
export const SHELL_PAGE_PREV = 'shell/page-prev';
// SHUFFLE (row 2.714, Mike 2026-12-26: "shuffle" on the bar, with things to keep the same). A panel whose module has `shuffle()` ->
// { others, keep: [{ key, label, on }], go(), set(key) } gives the bars a Shuffle button, and one for each thing it can keep the same,
// while it is the picked panel. The bars say SHUFFLE ({} deals, { n } turns the n-th "keep" on or off); the panel says CHANGED when they
// change; SHELL_STATE carries `shuffle: { others, keep } | null`. kiosk.js shufflePress.
export const SHELL_SHUFFLE = 'shell/shuffle';
export const SHELL_SHUFFLE_CHANGED = 'shell/shuffle-changed';
export const SHUFFLE_KEEPS = 3;               // how many "keep the same" buttons a bar has room for
// Stop, Rewind and Fast forward (Mike, 2026-11-08): the picked panel's, while it has them. kiosk.js mediaPress.
export const SHELL_MEDIA_STOP = 'shell/media-stop';
export const SHELL_MEDIA_REWIND = 'shell/media-rewind';
export const SHELL_MEDIA_FORWARD = 'shell/media-forward';
// Previous track and Next track (Mike, 2026-11-10): the same way, either side of them. kiosk.js mediaPress.
export const SHELL_MEDIA_TRACK_PREV = 'shell/media-track-prev';
export const SHELL_MEDIA_TRACK_NEXT = 'shell/media-track-next';
// A GAME'S OWN BUTTONS ON THE BAR (row 2.718, Mike 2026-12-22: the bar "was covering up the buttons the whole time" on a
// phone, and "Maybe we should just make the transport bar like a part of the game"). A panel whose module has
// `barButtons()` ([{ key, label, on, off, chosen, near }], off = gray, nothing to press; chosen = one of several, and whether it is the one now; near = only for somebody at the screen, so a PRESS that says `far` is refused; or null for none now) lends them to the placed bar while it is the only thing on
// the screen. The panel says CHANGED `{ id }` when they change; SHELL_STATE carries `gameBar: { id, name, items } | null`; the
// bar says PRESS `{ id, key }` and SHOWN `{ id | null }`: whose buttons can be seen on it now. kiosk.js tells the module
// (a game whose picture goes under the bar says `barOver: true`; row 2.786)
// (`barPress(key)`, `barCarries(on)`), which draws its own buttons whenever the bar is not showing them. So a bar put
// away, a bar that fails, or a screen with no such bar leaves the game exactly as it was before this.
// ANY OTHER PANEL (2026-12-27; panel_buttons.js): with `barWith: 'picked'` its buttons join the usual bar, in a group of their own, while it is
// the picked panel: SHELL_STATE `pickedBar: { id, name, items, nav } | null`, and the same CHANGED and PRESS.
export const SHELL_GAME_BAR_CHANGED = 'shell/game-bar-changed';
export const SHELL_GAME_BAR_PRESS = 'shell/game-bar-press';
export const SHELL_GAME_BAR_SHOWN = 'shell/game-bar-shown';
export const SHELL_MIRROR = 'shell/mirror';        // the camera full screen
// Nimrod, the context help (row 2.37): the shell's one cat explains whatever is picked. One cat per
// screen, whichever bar was pressed -- two bars each bringing their own would be two cats.
export const SHELL_HELP = 'shell/help';

// "Switch module" (2026-10-02, Mike: "Maybe a switch module button on the transport bar for the selected
// module"): the selected panel's short list of other modules. The SAME topic actions.js registers as
// `menu/switch-module` (SWITCH_MODULE_TOPIC, written out here so this file imports nothing; transport_test
// checks the two agree), so the bar, a bound switch and "switch module" said aloud are one press.
export const SHELL_SWITCH_MODULE = 'shell/switch-module';

// *** PAUSE / PLAY, ON THE BAR, FOR WHATEVER PANEL IS SELECTED (2026-10-02). *** Mike: "Modules shouldn't
// really have a pause. That's a universal function ... maybe belong to the transport bar?" The bar's one
// button says this; the shell sends the focused panel the `pause` or `play` verb (actions.js MEDIA_VERBS),
// so a video, a song and a game all pause the same way. kiosk.js argues it. The same topic is the action
// a switch binds (actions.js SYSTEM_ACTIONS, written out there so that file imports nothing).
export const SHELL_PLAY_PAUSE = 'shell/play-pause';

// *** MAKE A PANEL BIGGER, ONE LEVEL AT A TIME (2026-10-02). *** Mike: "something that pops up in the
// bottom right corner of each module to make that module full screen in the dashboard and then fullscreen
// on the screen ... You're pretty much just promoting it to one level higher." PROMOTE `{ id? }` (absent:
// the selected panel): a panel fills its dashboard, then the screen. DEMOTE: one level back down. The
// corner button on each panel (arrangement.js), the menu's row, a bound switch and "make it bigger" /
// "make it smaller" said aloud all say these; kiosk.js answers.
export const SHELL_PROMOTE = 'shell/promote';
export const SHELL_DEMOTE = 'shell/demote';

// *** SAVE THIS DASHBOARD (row 2.109, Mike 2026-10-18: "an option to save/update the dashboard ... Maybe buttons/dropdown on
// the transport bar"). *** A switch lasts until the dashboard is saved; a placed bar's Save says this and kiosk.js
// `saveDashboard` keeps them. Its ⇄ Swap says actions.js QUICK_SWAP_TOPIC ('shell/quick-swap'), the same topic a bound
// switch and "quick swap" said aloud say. SHELL_STATE carries `save: { n, title }` and `swap: { can, title }`.
export const SHELL_SAVE = 'shell/save';

// The person button (Mike, 2026-11-06, ruling 34; Design's who_is_here_bar): who this screen is for, on the bar. kiosk.js `pressWho`.
// SHELL_STATE carries `who: { label, title }`, or null where it is not offered.
export const SHELL_WHO = 'shell/who';

// What the shell tells placed chrome after it acted, so a placed bar can show the same state the
// plain bar shows (Hush lit while it is on). Payload: { hushed } and/or { help } (whether the Nimrod
// button is offered: the person's "Cat help" setting, read by the shell) and/or { barHeld } (something
// above the modules -- Nimrod the cat -- is pointing at the bar, so a placed bar must not tuck away)
// and/or { playPause: { can, paused, title } } (2026-10-02: whether the selected panel can pause, and
// whether the shell last paused it -- the bar's Pause / Play button shows it).
export const SHELL_STATE = 'shell/state';

// *** A HOST PAGE'S OWN ACTIONS, ON THE ONE BAR (Home, rows 2.29/2.30 follow-up, 2026-09-30). ***
// Design's home-dashboard handoff put Modules, Save, Save as and History INSIDE the real transport bar,
// not on a page bar above it. The page that hosts an embedded kiosk hands it a `host` (kiosk.js); the
// placed bar draws the host's buttons and, like every other button on it, SAYS what was pressed. The
// shell answers by calling the host's `press(act)` -- the same function the page's own fallback bar
// and the ⚙ menu's rows call, so Save is one thing however it is reached. Payload: { act, from }.
export const SHELL_HOST = 'shell/host';

// *** IN FULL SCREEN, A PLACED BAR TUCKS ITSELF AWAY (Design: "the bar hides itself after 6 seconds").
// Any press, key, switch edge or pointer near it brings it back; a tucked bar hides nothing behind it
// and waits on nobody, so there is no state here only an input can leave -- the content goes on
// showing whether the bar ever comes back or not. The delay is a person's setting (Home: "Hide the bar
// in full screen"); 0 = never tuck. 6 s is Design's number, argued in home_dashboard.js.
export const FULLSCREEN_BAR_HIDE_DEFAULT_MS = 6000;
export const FULLSCREEN_BAR_HIDE_CHOICES_MS = Object.freeze([0, 3000, 6000, 10000, 30000]);

// *** THE PLAIN BAR. *** The screen's own bar, which no dashboard can restyle or remove (Design,
// room-is-the-screen, "The plain bar (the invariant)"). Published to summon it: by Escape, by a long
// switch press (`input_longpress.js`), or by anything else that has a reason to. Payload: { via }.
export const PLAIN_BAR_SHOW = 'shell/plain-bar';
// The long press, while it is being held: the ring starts after 250 ms ("Keep holding for the plain
// bar"), and ends -- fired or let go -- with RING_END. Payloads: { pressId, holdMs, ringAfterMs } and
// { pressId, fired }.
export const PLAIN_BAR_RING = 'shell/plain-bar-ring';
export const PLAIN_BAR_RING_END = 'shell/plain-bar-ring-end';

// The long-press length (Design: 1.5 s by default, settable from 1 to 3 s).
export const PLAIN_BAR_HOLD_DEFAULT_MS = 1500;
export const PLAIN_BAR_HOLD_MIN_MS = 1000;
export const PLAIN_BAR_HOLD_MAX_MS = 3000;
export const PLAIN_BAR_RING_AFTER_MS = 250;
// A placed bar that has not mounted after this long counts as not carrying the bar (Design).
export const PLAIN_BAR_MOUNT_GRACE_MS = 2000;
