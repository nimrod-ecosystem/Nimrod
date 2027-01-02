// actions.js — the ACTION CATALOG: the list of things an input can be bound TO.
//
// bus.js already makes inputs interchangeable: any source can feed any topic through a
// binding, with zero change downstream. What it does NOT have is a way to ASK what is
// bindable. Today a module's inputs exist only as string literals inside its own file
// ("photos/next", "youtube/prev", "sprint/control"), which is fine for code and useless
// for a person: an Overwatch-style binder needs a list of actions with human labels
// before it can say "press the thing you want to use for THIS".
//
// So this is the catalog. A declaration is:
//
//   { id, label, topic, payload?, group? }
//     id       stable, machine-safe, and the thing BINDINGS PERSIST AGAINST.
//     label    what a caregiver reads in the binder ("Next photo").
//     topic    where an activation is published — an existing bus topic, unchanged.
//     payload  what to publish (some topics carry a value: sprint/control takes a verb).
//     group    how the binder groups the list ("Photos", "System").
//
// WHY BINDINGS KEY OFF `id` AND NOT `topic`: a saved profile has to survive a module
// renaming its internal topics. The id is the contract with a caregiver's saved setup;
// the topic is an implementation detail behind it. Point an id at a different topic and
// every saved binding follows automatically.
//
// WHAT A PERSON ACTUALLY BINDS is not one of these directly — it is a VERB, see below.
// The catalog machinery stays because a verb IS an action ("Primary select" published
// on `verb/select`); the verb layer just means the list a person reads is nine items
// long instead of one entry per module feature.
import { SHELL_SHUFFLE } from './shell_verbs.js';

const ID_RE = /^[a-z0-9][a-z0-9._/-]{0,63}$/;

// The gate control is itself an action, so a caregiver can put it on a physical switch
// instead of a keyboard — that was the point of the spec. input.js treats this id
// specially in one respect only: see ROLE_CYCLE_ACTION there.
export const ROLE_CYCLE_ACTION = 'system/role-cycle';
export const ROLE_CYCLE_TOPIC  = 'system/role-cycle';

// *** THE SCREEN'S OWN CONTROLS, AS TOPICS (2026-09-30, rows 2.33/2.34/2.37). *** A room's flower pot,
// door, bookshelf and picker publish these (room_scene.js ROOM_ACTIONS, with `payload.claim()`), and
// the kiosk answers them with the functions its own bar calls: full screen, the settings menu, the
// bar's panel buttons, the screen picker. Registered below as actions so a SWITCH can be bound to them
// too -- a decoration that is a control is an input device (room doc §3.1), and so is a switch.
// NOT on the remote-drive allowlist (drive.js stays frozen at eleven): "open this screen's menu" is not
// something a person at the far end of a socket gets by accident.
// The bar's Pause / Play, and promoting a panel (shell_verbs.js SHELL_PLAY_PAUSE / SHELL_PROMOTE /
// SHELL_DEMOTE, the same strings).
export const PLAY_PAUSE_TOPIC = 'shell/play-pause';
// (row 2.843) What Space does until somebody chooses: Pause or play, and Next while the person steps through choices.
// Its own action, so choosing plain "Pause or play" or plain "Next" for Space is a real choice and stands. The input bus
// (input.js `meaningOf`) turns it into one of the two at the press; a bus that is told nothing about stepping pauses.
export const PLAY_OR_NEXT_ACTION = 'shell/play-or-next';
export const PROMOTE_TOPIC = 'shell/promote';
export const DEMOTE_TOPIC = 'shell/demote';
export const FULL_SCREEN_TOPIC = 'shell/full-screen';   // { on }: row 2.806, kiosk.js answers
// edit_mode.js EDIT_PANEL_TOPIC, the same string (written out so this file imports nothing).
export const EDIT_PANEL_TOPIC = 'shell/edit-panel';
// *** THE BAR BY SWITCH (2026-10-02; transport_bar.js `createBarScan`). *** Pressed, the transport bar takes
// the switch: next / prev / select / back walk it (a group, then a button in it -- or one button at a time,
// the person's setting) instead of the panels. Pressed again, or back from the top, and the panels have it
// again. The way in for somebody who cannot point at the bar.
export const BAR_SCAN_TOPIC = 'shell/bar-scan';
// *** HARDWARE BUTTONS FOR WHAT IS ON THE BAR (Mike, 2026-12-28; bar_numbers.js argues it). *** The first eight, by place, and one that
// changes what the bar shows. EIGHT: the number he gave, and what a row of buttons on a small board usually has. Somebody with fewer
// binds fewer, and "change what the bar shows" then goes on by that many. Not on the remote-drive allowlist, like the rest of this list.
export const BAR_BUTTON_TOPIC = 'shell/bar-button';
export const BAR_TURN_TOPIC = 'shell/bar-turn';
export const BAR_BUTTON_ACTIONS = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8].map((n) => Object.freeze(
  { id: `${BAR_BUTTON_TOPIC}-${n}`, label: `Press button ${n} on the bar`, topic: BAR_BUTTON_TOPIC, payload: Object.freeze({ n }), group: 'System' })));

// ---------------------------------------------------------------------------------------
// *** A LIVE CALL'S CONTROLS (2026-10-02). *** Mike: during a call the transport bar shows "volume, mute my
// microphone, mute the speaker, show/hide their video, show/hide my video", reachable by scan, switch and
// voice. modules/call.js answers CALL_CONTROL_TOPIC (only while a call is live) and says what it is set to
// on CALL_CONTROLS_TOPIC, which both bars and the menu draw from.
//   payload: { mic | speaker | theirVideo | myVideo: 'on' | 'off' | 'toggle' } or { volume: 1 | -1 }
// EACH THING HAS AN ON, AN OFF AND A TOGGLE, argued: "mute my mic" said twice must leave it muted (MEDIA_VERBS'
// rule: a spoken command is idempotent), so voice presses on/off; a single switch has one press, so it
// binds the toggle; the bar's button is a toggle that says which way it is.
// ---------------------------------------------------------------------------------------
export const CALL_CONTROL_TOPIC = 'call/control';
export const CALL_CONTROLS_TOPIC = 'call/controls';
const callAct = (id, label, payload) => ({ id: `call/${id}`, label, topic: CALL_CONTROL_TOPIC, payload, group: 'Calls' });
export const CALL_ACTIONS = [
  callAct('mic-off', 'Call: mute my microphone', { mic: 'off' }),
  callAct('mic-on', 'Call: unmute my microphone', { mic: 'on' }),
  callAct('mic-toggle', 'Call: my microphone on or off', { mic: 'toggle' }),
  callAct('speaker-off', 'Call: mute the speaker', { speaker: 'off' }),
  callAct('speaker-on', 'Call: unmute the speaker', { speaker: 'on' }),
  callAct('speaker-toggle', 'Call: the speaker on or off', { speaker: 'toggle' }),
  callAct('their-video-off', 'Call: hide their video', { theirVideo: 'off' }),
  callAct('their-video-on', 'Call: show their video', { theirVideo: 'on' }),
  callAct('their-video-toggle', 'Call: their video shown or hidden', { theirVideo: 'toggle' }),
  callAct('my-video-off', 'Call: stop sending my video', { myVideo: 'off' }),
  callAct('my-video-on', 'Call: send my video again', { myVideo: 'on' }),
  callAct('my-video-toggle', 'Call: my video on or off', { myVideo: 'toggle' }),
  callAct('louder', 'Call: louder', { volume: 1 }),
  callAct('quieter', 'Call: quieter', { volume: -1 }),
];

// *** ANSWER, DECLINE, HANG UP (2026-10-02, call_notice.js). *** The Call panel has always listened on these
// three (modules/call.js CALL_ANSWER / CALL_DECLINE / CALL_HANGUP, the same strings, written out here so this
// file imports nothing), and the screen's incoming-call notice listens on the first two - but nothing a person
// could bind or say ever pressed them: the panel's own hint says "Say decline to refuse this call" and there
// was no such phrase. Registered so a switch can be bound to each, and the spoken routes "answer", "decline"
// and "hang up" press them (input_speech.js ROUTES). With no call ringing or live, nothing answers them.
export const CALL_ANSWER_TOPIC = 'call/answer';
export const CALL_DECLINE_TOPIC = 'call/decline';
export const CALL_HANGUP_TOPIC = 'call/hangup';
export const CALL_RING_ACTIONS = [
  { id: 'call/answer', label: 'Call: answer', topic: CALL_ANSWER_TOPIC, group: 'Calls' },
  { id: 'call/decline', label: 'Call: decline', topic: CALL_DECLINE_TOPIC, group: 'Calls' },
  { id: 'call/hang-up', label: 'Call: hang up', topic: CALL_HANGUP_TOPIC, group: 'Calls' },
];
// *** CALLING OUT FROM THE CALL PANEL (row 2.167, 2026-10-31). *** The panel's own walk: `next` / `prev` light one of
// the people it can call, `select` presses what is lit - or, while a call rings, answers it (what `select` on this
// panel has always done, so `call/answer` keeps meaning only "answer"; a spoken "answer" never calls anybody).
// CALL_OUTGOING_TOPIC: the panel says when it is calling out ({ state: 'dialing' | 'connected' | 'idle' }), so the
// screen refuses a call to it as busy meanwhile and treats a connected one as a call (kiosk.js).
export const CALL_SELECT_TOPIC = 'call/select';
export const CALL_NEXT_TOPIC = 'call/next';
export const CALL_PREV_TOPIC = 'call/prev';
export const CALL_OUTGOING_TOPIC = 'call/outgoing';
// A SWITCH'S BACK ON THE CALL PANEL (row 2.144, 2026-11-01): its own topic, not `call/hangup`, because the panel must tell
// a switch's Back from the bar's Hang up, a spoken "hang up" or a menu row, which all publish `call/hangup` and must
// always hang up. It hangs up exactly as before - except while the other end's request for subtitles is up on the panel,
// when Back is that box's "No" (call_caption_ask.js argues it: no single press ends a call while it is asked).
export const CALL_BACK_TOPIC = 'call/back';

export const SYSTEM_TOPICS = Object.freeze({
  fullscreen: 'system/fullscreen',
  settings: 'system/settings',
  modules: 'system/modules',
  dashboards: 'system/dashboards',
  // Row 2.38: the edit view (open it; pressed again, close it) and the map of the person's dashboards.
  edit: 'system/edit',
  map: 'system/map',
});

export const SYSTEM_ACTIONS = [
  {
    id: ROLE_CYCLE_ACTION,
    label: 'Cycle who may act (moderator / participant / both)',
    topic: ROLE_CYCLE_TOPIC,
    group: 'System',
  },
  { id: SYSTEM_TOPICS.fullscreen, label: 'Full screen on or off', topic: SYSTEM_TOPICS.fullscreen, group: 'System' },
  { id: SYSTEM_TOPICS.settings, label: 'Open the settings menu', topic: SYSTEM_TOPICS.settings, group: 'System' },
  { id: SYSTEM_TOPICS.modules, label: 'Show the panels on this screen (the bar)', topic: SYSTEM_TOPICS.modules, group: 'System' },
  { id: SYSTEM_TOPICS.dashboards, label: 'Choose a screen (Home)', topic: SYSTEM_TOPICS.dashboards, group: 'System' },
  // *** ROW 2.38: THE EDIT VIEW AND THE MAP, ON A SWITCH (Stage R left the way in unbuilt). *** `system/edit`
  // opens this dashboard's edit windows and, pressed again, closes them; while they are open they take the
  // scan (next / prev / select walk them, Close first; back closes). `system/map` opens the map of the
  // person's dashboards the same way; selecting a dashboard on it goes there. Not on the remote-drive
  // allowlist, for the reason the rest of this list is not.
  { id: SYSTEM_TOPICS.edit, label: 'Edit this dashboard (open or close the edit windows)', topic: SYSTEM_TOPICS.edit, group: 'System' },
  { id: SYSTEM_TOPICS.map, label: 'Map of your dashboards (open or close it)', topic: SYSTEM_TOPICS.map, group: 'System' },
  // *** HOME'S OWN BUTTONS, ON A SWITCH (Mike, 2026-10-01: "Is there some reason it shouldn't be able to?"
  // -- there wasn't one). *** The same `shell/host` press the bar, the ⚙ menu rows and the fallback bar
  // send (shell_verbs.js SHELL_HOST, written out here so this file imports nothing), so Save is one thing
  // however it is reached. On a screen that is not Home nothing answers them, which is harmless. Still NOT
  // on the remote-drive allowlist: binding is for the person's own switch, not a socket at the far end.
  { id: 'shell/host/save', label: 'Home: Save', topic: 'shell/host', payload: { act: 'save' }, group: 'System' },
  { id: 'shell/host/saveas', label: 'Home: Save as…', topic: 'shell/host', payload: { act: 'saveas' }, group: 'System' },
  { id: 'shell/host/picker', label: 'Home: Modules (open or close the list of modules)', topic: 'shell/host', payload: { act: 'picker' }, group: 'System' },
  { id: 'shell/host/history', label: 'Home: history', topic: 'shell/host', payload: { act: 'history' }, group: 'System' },
  // 2026-10-02: Home's edit bar (Scene / Add / Change…), opened WITH the scan -- next / prev / select / back
  // walk it, Close first, back leaves a tray and then the bar. It opens the bar; back and Close put it away.
  { id: 'shell/host/editbar', label: 'Home: the edit bar (scene, add, change)', topic: 'shell/host', payload: { act: 'editbar' }, group: 'System' },
  // 2026-10-02 (room_flat.js): flatten Home's 3D room to a 2D picture of it, or bake it again. A `shell/host`
  // act like the rows above, NOT a system/* topic (kiosk_test holds SYSTEM_TOPICS equal to room_scene's ROOM_ACTIONS).
  { id: 'shell/host/flatten', label: 'Home: flatten the 3D room to 2D (or re-bake it)', topic: 'shell/host', payload: { act: 'flatten' }, group: 'System' },
  // *** ROW 2.34: A SWITCH STRAIGHT TO A READY-MADE DASHBOARD. *** The picker is `system/dashboards` above;
  // these skip it, the way "computer please go to my room" does. `dashboard/go` (dashboards.js
  // DASHBOARD_GO_TOPIC, written out here so this file imports nothing): the person's own if they have it,
  // made once if not. Not on the remote-drive allowlist, for the reason the rest of this list is not.
  { id: 'dashboard/go/room', label: 'Go to the room dashboard', topic: 'dashboard/go', payload: { prebuilt: 'room' }, group: 'System' },
  { id: 'dashboard/go/basic', label: 'Go to the basic dashboard', topic: 'dashboard/go', payload: { prebuilt: 'basic' }, group: 'System' },
  { id: 'dashboard/go/classic', label: 'Go to the classic 2D dashboard', topic: 'dashboard/go', payload: { prebuilt: 'classic' }, group: 'System' },
  { id: 'dashboard/go/tutorial', label: 'Go to the tutorial', topic: 'dashboard/go', payload: { prebuilt: 'tutorial' }, group: 'System' },
  // *** ROW 2.38: THE WAY BACK OUT, ON A SWITCH. *** Once an object can open another dashboard, a person can
  // be three dashboards deep; these are Back (one step along the trail) and Home (the dashboard this screen
  // started on), the same `kiosk/back` / `kiosk/home` the breadcrumb, the tray and "go back" / "go home"
  // send (dashboard_nest.js, written out here so this file imports nothing). Nothing to go back to: nothing
  // happens. Not on the remote-drive allowlist, for the reason the rest of this list is not.
  { id: 'kiosk/back', label: 'Back to the previous dashboard', topic: 'kiosk/back', group: 'System' },
  { id: 'kiosk/home', label: 'Home: the dashboard this screen started on', topic: 'kiosk/home', group: 'System' },
  { id: 'nimrod-cat/next', label: 'Nimrod the cat: next step', topic: 'nimrod-cat/next', group: 'System' },
  { id: 'nimrod-cat/prev', label: 'Nimrod the cat: back a step', topic: 'nimrod-cat/prev', group: 'System' },
  // *** 2026-10-02: THE BAR'S PAUSE / PLAY AND "MAKE IT BIGGER", ON A SWITCH. *** The same topics the bar's
  // button, the panel's corner button and the menu's rows say (shell_verbs.js; written out here so this file
  // imports nothing -- transport_test checks the two agree). Pause / Play toggles the SELECTED panel: the one
  // shape a single switch can use (the spoken "pause" and "play" stay the idempotent verbs above, for the
  // reason MEDIA_VERBS gives). Bigger fills the dashboard, then the screen; Smaller goes back one level.
  // Not on the remote-drive allowlist, for the reason the rest of this list is not.
  { id: 'shell/play-pause', label: 'Pause or play the panel you picked', topic: PLAY_PAUSE_TOPIC, group: 'System' },
  { id: PLAY_OR_NEXT_ACTION, label: 'Pause or play (Next while Step through is on)', topic: PLAY_PAUSE_TOPIC, group: 'System' },
  { id: 'shell/promote', label: 'Make the panel you picked bigger (it fills its dashboard, then the screen)', topic: PROMOTE_TOPIC, group: 'System' },
  { id: 'shell/demote', label: 'Make it smaller again (one level)', topic: DEMOTE_TOPIC, group: 'System' },
  // Row 2.806: "enter full screen" and "exit full screen". On and off, so said twice it stays; `system/fullscreen` is the toggle.
  { id: 'shell/full-screen-on', label: 'Full screen on', topic: FULL_SCREEN_TOPIC, payload: { on: true }, group: 'System' },
  { id: 'shell/full-screen-off', label: 'Full screen off', topic: FULL_SCREEN_TOPIC, payload: { on: false }, group: 'System' },
  // 2026-10-02 (edit_mode.js): edit the chosen (focused) panel; pressed again, stop. `shell/edit-panel` with no
  // id means the focused panel and no `on` toggles (arrangement.js answers it).
  { id: 'shell/edit-panel', label: 'Edit the panel you picked', topic: EDIT_PANEL_TOPIC, payload: {}, group: 'System' },
  // 2026-10-02: the transport bar takes the switch (pressed again, or back from the top, it lets go). Not on
  // the remote-drive allowlist, for the reason the rest of this list is not.
  { id: BAR_SCAN_TOPIC, label: 'Walk the transport bar with the switch (press again to leave)', topic: BAR_SCAN_TOPIC, group: 'System' },
  ...BAR_BUTTON_ACTIONS,
  { id: BAR_TURN_TOPIC, label: 'Change what the bar shows (the next few buttons, then the rest of the bar)', topic: BAR_TURN_TOPIC, group: 'System' },
  // *** LOCK THIS SCREEN (2026-10-05; screen_lock.js SCREEN_LOCK_ACTION, the same string, written out here so
  // this file imports nothing). *** Ctrl+Shift+L by default (screen_lock.js LOCK_KEY_BINDINGS), movable to any
  // key or switch from Devices. Locked, everything on the screen keeps working and only the ways out and the
  // setup go. NOT a spoken route (anybody in the room can speak), and not on the remote-drive allowlist, for
  // the reason the rest of this list is not.
  { id: 'system/screen-lock', label: 'Lock or unlock this screen', topic: 'system/screen-lock', group: 'System' },
  // bar toggle (2026-10-06; bar_toggle.js BAR_TOGGLE_ACTION, the same string, written out here so this file imports
  // nothing). T by default (row 2.72; it was H), movable to any key or switch from Devices. Hiding the bar with it keeps it from coming
  // up by itself for a while (the screen's setting). Not a system/* topic of the room's (kiosk_test holds
  // SYSTEM_TOPICS equal to room_scene's ROOM_ACTIONS), and not on the remote-drive allowlist, for the reason the rest
  // of this list is not.
  { id: 'system/bar-toggle', label: 'Show or hide the bar', topic: 'system/bar-toggle', group: 'System' },
  // *** HUSH, MIRROR AND SAVE, ON A SWITCH (row 2.191, 2026-11-02). *** The three bar buttons with no other way to press
  // them (the Goldfish gate on the transport bar proposal found it: "turn a button off the bar, it can still be pressed
  // some other way" was false for exactly these). The same shell/* topics a placed bar's buttons say (shell_verbs.js
  // SHELL_HUSH, SHELL_MIRROR, SHELL_SAVE, written out here so this file imports nothing; transport_test checks they
  // agree), so each is one press however it is reached. Save keeps the switches since the dashboard was saved, as the
  // bar's Save does; on Home, Home's own Save above is the one. Not on the remote-drive allowlist, for the reason the
  // rest of this list is not.
  { id: 'shell/hush', label: 'Mute everything, on or off (calls, the talk board, and alarms are still heard)', topic: 'shell/hush', group: 'System' },
  { id: 'shell/mute-on', label: 'Mute everything', topic: 'shell/mute-on', group: 'System' },
  { id: 'shell/mute-off', label: 'Bring the sound back', topic: 'shell/mute-off', group: 'System' },
  { id: 'shell/sound', label: 'The bar: the sound of each panel', topic: 'shell/sound', group: 'System' },
  { id: 'shell/mirror', label: 'Mirror: the camera full screen, on or off', topic: 'shell/mirror', group: 'System' },
  { id: 'shell/save', label: 'Save this dashboard (keep the modules switched since it was saved)', topic: 'shell/save', group: 'System' },
];

// *** HOLDING ON A ROOM OBJECT (pet an animal, room-add-ons §9) IS ITS OWN ACTION, NOT A LONG PRESS. ***
// Argued both ways (2026-09-30):
//   * FOR turning a held switch on a focused room into `room/hold`: it is the gesture Design drew, and
//     it needs no binding.
//   * AGAINST, and it wins: on the dashboard path a long press is ALREADY the plain bar -- the way back
//     when a dashboard has gone wrong (input_longpress.js), which must mean one thing on every screen.
//     One hold meaning "pet the dog" on a room and "give me my controls back" everywhere else is the
//     gesture a switch user cannot predict; and when Stage 4 moves every screen onto the dashboard path
//     the two would fire together. So the long press stays the plain bar, and petting is a separate,
//     bindable action -- off until somebody binds it, like every other one.
export const ROOM_HOLD_ACTION = Object.freeze({
  id: 'room/hold', label: 'Hold on a room object (pet an animal)', topic: 'room/hold', group: 'Room',
});

// ---------------------------------------------------------------------------------
// THE VERB VOCABULARY - the thing a person binds to.
//
// Unity's model, and Mike is right that it is the correct one here. You do not bind a
// key to "fire the rifle in the player's right hand"; you bind it to PRIMARY FIRE, and
// whatever you are holding decides what that means. Here you bind your switch to
// PRIMARY SELECT once, and whatever is in front of you decides what that means.
//
// I ARGUED AGAINST THIS IN SLICE 1 AND I WAS WRONG, so the reasoning is worth recording
// rather than quietly reversing. My objection was that nine modules can be on screen at
// once, so a global "next" is ambiguous and would need a focus concept that did not
// exist. Both halves were true and the conclusion was still wrong: I was picturing
// someone with a mouse, who can simply click the panel they mean. A person with ONE
// SWITCH cannot. They cannot have nine switches either. So a small global vocabulary
// plus a way to move focus is not a complication to avoid - it is the only shape that
// works for the person this is for, and it is how a TV remote and every AAC scanner
// already behave. The focus concept had to be invented; that is `input_router.js`.
//
// WHAT THIS BUYS, beyond tone:
//   * The binder lists NINE things, not twenty grouped into nine collapsible headings.
//   * A binding stops referring to a screen's contents, so it can be PER USER: set your
//     switch up once, ever, and it follows you to any screen on any machine.
//   * A module written by someone else works with everybody's existing switches on the
//     day it ships, without anyone rebinding anything.
export const VERBS = [
  { id: 'select', label: 'Primary select', hint: 'the main "do it" — the one everybody needs' },
  { id: 'back',   label: 'Back or cancel', hint: '' },
  { id: 'next',   label: 'Next',           hint: 'forward through whatever is in front of you' },
  { id: 'prev',   label: 'Previous',       hint: '' },
  { id: 'up',     label: 'Up',             hint: '' },
  { id: 'down',   label: 'Down',           hint: '' },
  { id: 'left',   label: 'Left',           hint: '' },
  { id: 'right',  label: 'Right',          hint: '' },
  { id: 'menu',   label: 'Menu',           hint: '' },
];

// Moving the focus is itself bindable, because with one switch it has to be. These are
// the scanning controls, and they are the reason a single switch can reach a whole screen.
export const FOCUS_VERBS = [
  { id: 'focus-next', label: 'Move to the next panel', hint: 'with one switch, this is how you get anywhere' },
  { id: 'focus-prev', label: 'Move to the previous panel', hint: '' },
];

// ---------------------------------------------------------------------------------------
// THE MEDIA VERBS — row 2.28, voice commands. Mike, 2026-09-30: *"Pause, play, skip, volume
// up, volume down. Things like that. Mostly for Youtube right now."* Skip was already `next`.
//
// *** A SEPARATE SHIPPED LIST, LIKE FOCUS_VERBS, NOT FOUR MORE ROWS IN `VERBS`. *** Argued both
// ways, because both are real:
//
//   * FOR putting them in `VERBS`: they are shipped, they are global, and a switch user may well
//     want a dedicated pause switch. Being in the nine is what gets a verb onto every surface
//     that lists verbs (binder, remote, press overlay) for free.
//   * AGAINST, and it wins for now: the binder lists nine things ON PURPOSE (see the note above
//     and `inputs_test`'s "the list a person reads is short"), and the remote-drive wire list
//     is frozen at the eleven names (`drive.js`) - four more rows in `VERBS` would grow the one
//     and put pressure on the other, for verbs whose first customer is a SPOKEN phrase that
//     needs neither. Kept apart they are real actions (registered below, so a binding to one
//     fires), routed to the focused panel exactly like the nine, and shadow-proof against custom
//     verbs - and nothing that lists "the nine" changes.
//
// *** THEY ARE ALSO IN THE BINDER'S FLAT LIST NOW (Mike, 2026-09-30, row 2.28 call 1: "Adding
// audio shouldn't take away any other controls. It's just in addition to them.") *** So a switch
// can be bound to Pause or Louder from the page; the list grew from twelve to sixteen. `VERBS`
// itself is unchanged, so every surface that lists "the nine" (the remote, the press overlay, the
// keyboard module) and the remote-drive wire list (`drive.js`, frozen at eleven) are untouched.
//
// *** NO `toggle-play`. *** Considered and left out: a spoken command should be IDEMPOTENT.
// "Pause" said twice (or heard twice, or echoed by the room) leaves it paused; "toggle" heard
// twice leaves it PLAYING, which is the opposite of what was said. The person who wants the
// opposite is real - a one-switch user who wants play/pause on one switch - and that is served
// by `select` meaning play/pause on a module (the `sprint` shape: `select -> toggle`), which
// needs no new verb. Not built for YouTube here; flagged.
export const MEDIA_VERBS = [
  { id: 'play',        label: 'Play',    hint: 'carry on with whatever is paused' },
  { id: 'pause',       label: 'Pause',   hint: '' },
  { id: 'volume-up',   label: 'Louder',  hint: 'one step, on the whole screen’s volume' },
  { id: 'volume-down', label: 'Quieter', hint: 'one step, on the whole screen’s volume' },
];

// *** LOUDER AND QUIETER ARE THE MASTER'S, NOT A PANEL'S (Mike, 2026-09-30, row 2.28 call 4:
// "louder" "would control the audio busses master volume"). *** The router does not send these
// to the focused panel; `master_volume.js` answers them by moving the audio bus's master, so
// "louder" works whichever panel has focus - including a clock, or nothing. A panel's own volume
// (YouTube's "How loud the video is") stays a per-source level in that panel's settings.
export const MASTER_VERBS = ['volume-up', 'volume-down'];

// ---------------------------------------------------------------------------------------
// THE ACTION VERBS (2026-10-02). Mike, playing brick breaker on the live site: *"It'd be good for
// voice control: right, left, stop (stops the paddle), launch, pause (pauses and brings up settings),
// resume."* Right and left were already verbs, pause is a media verb and resume is `play` ("carry on
// with whatever is paused"). Three were missing, and each is a thing more than one module can mean:
//   launch  start the thing that goes: the ball, a round. Not `select`: in a one-switch game select
//           already means the ONE press (brick breaker: stop / start the gliding paddle), and a spoken
//           "launch" that stopped the paddle instead would be a command that does something else.
//   stop    stop what is MOVING, without pausing anything: the paddle. Not `pause`, which freezes the
//           whole game. The spoken word "stop" still means pause everywhere (input_speech.js PHRASES,
//           and the reason is there: said to a video it must not end anything) - except on a module
//           that declares "stop" as its own command while it has focus (a manifest's `voice`).
//   close   close the settings menu - IDEMPOTENT, unlike `menu`, which opens it when it is closed.
//           "Close the menu" said twice must not open it again. When no menu is open it goes to the
//           focused panel like any verb, and a panel with nothing for it is told nothing.
// A SHIPPED LIST, LIKE MEDIA_VERBS and for MEDIA_VERBS' reason: the binder's everyday list stays the
// nine plus focus plus media, and these are offered under their own heading (inputs.js); the router
// routes them to the focused panel exactly like the nine; remote drive (drive.js) is untouched.
export const ACTION_VERBS = [
  { id: 'launch', label: 'Launch', hint: 'start the ball (or whatever goes)' },
  { id: 'stop',   label: 'Stop', hint: 'stop what is moving or playing (a game is not paused by it)' },
  { id: 'close',  label: 'Close the menu', hint: 'closes it; never opens it' },
  // (row 2.190; Mike, 2026-11-02: "Maybe it should be previous/next page and keep back and next for highlighting buttons on
  // the board.") A module's PAGES: its boards, its faces. Back and Next keep moving through what is on the page.
  { id: 'page-next', label: 'Next page', hint: 'the next board or view of the panel you picked' },
  { id: 'page-prev', label: 'Previous page', hint: 'the board or view before it' },
  // (2026-11-08) A song's own jumps, for the panel you picked (the Music panel today). `stop` above serves it too.
  { id: 'rewind', label: 'Rewind', hint: 'jump back in what is playing' },
  { id: 'forward', label: 'Fast forward', hint: 'jump on in what is playing' },
  // (Mike, 2026-11-10) The song before or after it, for the panel you picked (the Music panel today).
  { id: 'track-prev', label: 'Previous track', hint: 'the song before this one' },
  { id: 'track-next', label: 'Next track', hint: 'the next song' },
];

export const verbTopic = (id) => `verb/${id}`;

// ---------------------------------------------------------------------------------------
// THE FOUR DIRECTIONS OF A CONTROLLER (row 2.780, 2026-12-25). A cross pad has four ways and no Next, so each way means
// "this way, if what is in front of you has one; else Next or Previous". Down in the falling bricks drops the brick; down
// in a quiz, or in an open menu, is Next. input_router.js answers them, because it is what knows the panel in front and
// whether a menu has the presses.
//   FOR one action that looks: no module needs to know a controller exists, and none is left with a dead cross pad.
//   AGAINST: `verb/down` bound straight to the pad is simpler, and does nothing in most modules (few map it).
export const DIRECTION_FALLBACK = Object.freeze({ up: 'prev', left: 'prev', down: 'next', right: 'next' });
export const directionTopic = (dir) => `direction/${dir}`;
export const DIRECTION_ACTIONS = Object.entries(DIRECTION_FALLBACK).map(([dir, verb]) => ({
  id: directionTopic(dir), topic: directionTopic(dir), group: 'Controller',
  label: `${dir[0].toUpperCase()}${dir.slice(1)} (or ${verb === 'next' ? 'Next' : 'Previous'}, where there is no ${dir})`,
}));

// ---------------------------------------------------------------------------------------
// THE CURSOR, BY COMMAND (2026-10-02). Mike: *"the cursor should have voice commands kind of like I
// just described for the brick breaker. Other general things like scroll up or down."* These are
// SCREEN actions, not verbs: the cursor is not a panel, so nothing here goes through focus. A switch
// can be bound to any of them (they are registered below and offered in the binder under "The
// cursor"), and input_speech.js ROUTES speaks them ("cursor left", "click", "scroll down").
// `cursor_drive.js` answers the topics: it moves the AIM (aim.js), so the big cursor (cursor.js)
// draws it and anything that follows the aim follows it; a click lands on whatever is under it.
// How far "a bit" and "a lot" go, and how far a scroll goes, are its settings (CURSOR_DRIVE_FIELDS).
export const CURSOR_TOPICS = Object.freeze({ move: 'cursor/move', click: 'cursor/click', scroll: 'cursor/scroll', look: 'cursor/look' });
const cursorMove = (dir, size, label) => ({ id: `cursor/${dir}${size === 'large' ? '-far' : ''}`, label,
  topic: CURSOR_TOPICS.move, payload: { dir, size }, group: 'Cursor' });
export const CURSOR_ACTIONS = [
  cursorMove('left', 'small', 'Cursor: left a bit'),
  cursorMove('right', 'small', 'Cursor: right a bit'),
  cursorMove('up', 'small', 'Cursor: up a bit'),
  cursorMove('down', 'small', 'Cursor: down a bit'),
  cursorMove('left', 'large', 'Cursor: left a lot'),
  cursorMove('right', 'large', 'Cursor: right a lot'),
  cursorMove('up', 'large', 'Cursor: up a lot'),
  cursorMove('down', 'large', 'Cursor: down a lot'),
  { id: 'cursor/click', label: 'Cursor: click where it is', topic: CURSOR_TOPICS.click, group: 'Cursor' },
  // (row 2.913) How it looks, for somebody who cannot find it (kiosk.js answers; the settings menu's Accessibility tab has the rest).
  { id: 'cursor/bigger', label: 'Cursor: bigger', topic: CURSOR_TOPICS.look, payload: { size: 'bigger' }, group: 'Cursor' },
  { id: 'cursor/smaller', label: 'Cursor: smaller', topic: CURSOR_TOPICS.look, payload: { size: 'smaller' }, group: 'Cursor' },
  { id: 'cursor/show', label: 'Cursor: show the big one', topic: CURSOR_TOPICS.look, payload: {}, group: 'Cursor' },
  { id: 'cursor/plain', label: 'Cursor: the ordinary one with a mouse', topic: CURSOR_TOPICS.look, payload: { show: 'tracking' }, group: 'Cursor' },
  { id: 'cursor/scroll-up', label: 'Scroll up (where the cursor is)', topic: CURSOR_TOPICS.scroll, payload: { dir: 'up' }, group: 'Cursor' },
  { id: 'cursor/scroll-down', label: 'Scroll down (where the cursor is)', topic: CURSOR_TOPICS.scroll, payload: { dir: 'down' }, group: 'Cursor' },
];

// ---------------------------------------------------------------------------------------
// THE SETTINGS MENU'S TABS, AND "SWITCH MODULE" (2026-10-02). Mike: "The settings menu needs to be
// broken up into tabs" and "modules on a dashboard should be as hot swappable as possible. Maybe a
// switch module button on the transport bar for the selected module." SCREEN actions, like the cursor's:
// the menu and the bar are not panels, so nothing here goes through focus. A switch can be bound to any
// of them (registered below, offered in the binder under "The settings menu"), and input_speech.js
// ROUTES speaks them ("next tab", "sound settings", "switch module").
//   menu/tab            { dir: 1 | -1 } steps the tabs; { tab } goes to one. Opens the menu when it is
//                       closed (settings.js answers it).
//   shell/switch-module  "switch the selected panel to another module": the kiosk opens the Modules
//                       library IN THAT PANEL'S PLACE (library.js; `{ type }` names the panel by its
//                       module), or a host page's own chooser where it has one.
// The tab ids are the kiosk's (kiosk.js MENU_TAB_DEFS); a host without one of them shows nothing for it.
export const MENU_TAB_TOPIC = 'menu/tab';
export const SWITCH_MODULE_TOPIC = 'shell/switch-module';
// (row 2.109, 2026-10-18) the selected panel (or `id`) between its own module and its quick-swap partner (kiosk.js).
export const QUICK_SWAP_TOPIC = 'shell/quick-swap';
// (HK 2 c, 2026-12-01; Mike, row 2.387: "select the module you want notifications to switch out with and then click the
// set notifications button") the selected panel (or `id`) becomes this dashboard's notifications space, or stops being it.
export const NOTIFY_SPACE_TOPIC = 'shell/notify-space';
// THE MODULES LIBRARY'S TWO SCREEN TOPICS (2026-10-02, library.js). Not bindable actions: each carries
// what no switch can supply.
//   shell/panel-list     { reply(list) } -- the kiosk answers AT ONCE with the panels on the screen,
//                        [{ id, type, title }]: how the AI's place / swap name a panel that is really there.
//   shell/place-module   { id, type } -- that panel becomes that module, through the library in its place
//                        (so the Nimrod Game's lock is asked exactly as for a press).
export const PANEL_LIST_TOPIC = 'shell/panel-list';
export const PLACE_MODULE_TOPIC = 'shell/place-module';
// (themes, 2026-10-06: 'theme', the Theme tab, beside Display.)
// (players, 2026-10-06: 'players', the Players tab, after People.)
// (2026-12-10, Mike: 'voice', the Voice tab, after Devices.)
// (2026-12-30, Mike, row 2.913: 'access', the Accessibility tab, right after the panel's own.)
export const MENU_TAB_IDS = Object.freeze(['module', 'access', 'audio', 'calls', 'display', 'theme', 'devices', 'voice', 'people', 'players', 'screen']);
const menuTab = (tab, label) => ({ id: `menu/tab-${tab}`, label, topic: MENU_TAB_TOPIC, payload: { tab }, group: 'Settings menu' });
export const MENU_ACTIONS = [
  { id: 'menu/next-tab', label: 'Settings menu: next tab', topic: MENU_TAB_TOPIC, payload: { dir: 1 }, group: 'Settings menu' },
  { id: 'menu/prev-tab', label: 'Settings menu: previous tab', topic: MENU_TAB_TOPIC, payload: { dir: -1 }, group: 'Settings menu' },
  // (row 2.913) every setting in one list, to sort and filter without typing.
  { id: 'menu/sort-filter', label: 'Settings menu: sort and filter', topic: MENU_TAB_TOPIC, payload: { by: true }, group: 'Settings menu' },
  menuTab('module', 'Settings menu: the panel you picked'),
  menuTab('access', 'Settings menu: accessibility'),   // (row 2.913)
  menuTab('audio', 'Settings menu: sound'),
  menuTab('calls', 'Settings menu: calls'),   // (row 2.913)
  menuTab('display', 'Settings menu: display'),
  menuTab('theme', 'Settings menu: theme'),   // themes (2026-10-06)
  menuTab('devices', 'Settings menu: devices'),
  menuTab('voice', 'Settings menu: voice'),   // (2026-12-10) its own tab
  menuTab('people', 'Settings menu: people'),
  menuTab('players', 'Settings menu: players'),   // players (2026-10-06)
  menuTab('screen', 'Settings menu: this screen'),
  { id: 'menu/switch-module', label: 'Show another module in the panel you picked', topic: SWITCH_MODULE_TOPIC, group: 'Settings menu' },
  // Mike, 2026-10-18: "set up modules as quick swap modules that can have a button or shortcut to quickly swap between
  // two modules on a dashboard". The pair is the panel's "Quick swap with" (kiosk.js); this swaps it.
  { id: 'menu/quick-swap', label: 'Quick swap: the panel you picked and its other module', topic: QUICK_SWAP_TOPIC, group: 'Settings menu' },
  // (row 2.714) One at random from the picked panel, keeping the same what its Shuffle says to (kiosk.js shufflePress).
  { id: 'menu/shuffle', label: 'Shuffle: one at random, in the panel you picked', topic: SHELL_SHUFFLE, group: 'Settings menu' },
  { id: 'menu/notify-space', label: 'Set notifications: the panel you picked is where they show', topic: NOTIFY_SPACE_TOPIC, group: 'Settings menu' },
];

// ---------------------------------------------------------------------------------------
// REVIEWING QUESTIONS (2026-10-03, pack_reviews.js). Mike: "Can I just play through and pass them? ... and
// just say if any are wrong?" SCREEN actions, like the cursor's: whichever Trivia panel is showing a
// question not yet reviewed answers them; with none showing, nothing does. A switch can be bound to either
// (a spare switch, or a long press) — deliberately NOT a stop in the player's own walk, so the person
// playing never spends a press on the reviewer's control. "That one is wrong" (input_speech.js ROUTES) and
// the W / O keys (pack_reviews.js REVIEW_KEY_BINDINGS) press these same two.
export const REVIEW_FLAG_TOPIC = 'review/flag';
export const REVIEW_PASS_TOPIC = 'review/pass';
export const REVIEW_ACTIONS = [
  { id: 'review/wrong', label: 'Reviewing questions: this question is wrong', topic: REVIEW_FLAG_TOPIC,
    group: 'Reviewing questions' },
  { id: 'review/fine', label: 'Reviewing questions: this question is fine', topic: REVIEW_PASS_TOPIC,
    group: 'Reviewing questions' },
];

// ---------------------------------------------------------------------------------------
// THE CHARTS, ASKED ALOUD (row 2.62 step 2; modules/charts.js). Mike's example: "Computer please, what did I play
// most this week?" SCREEN actions, like reviewing's: the first Charts panel on the screen answers in words, with its
// own choices of what to count, for the window asked; with no Charts panel on the screen, nothing does (a guess, on
// Mike's list). input_speech.js ROUTES carries the phrases; a switch can be bound to either too.
export const CHARTS_SAY_TOPIC = 'charts/say';
export const CHART_ACTIONS = [
  { id: 'charts/say-week', label: 'Charts: say what played most this week', topic: CHARTS_SAY_TOPIC,
    payload: { win: 'week' }, group: 'Charts' },
  { id: 'charts/say-today', label: 'Charts: say what played most today', topic: CHARTS_SAY_TOPIC,
    payload: { win: 'today' }, group: 'Charts' },
];

// ---------------------------------------------------------------------------------------
// HIDE PICTURE (2026-10-09; modules/photos.js, hidden_pictures.js). "Hide this picture" and "bring it back" (the newest
// one hidden). SCREEN actions, like the charts': they work wherever focus is, because a person looking at a picture
// says it about that picture whatever the switch last selected. With two slideshows on a screen the one showing and
// last pressed on answers (photos.js `claim`); with none, nothing does. input_speech.js ROUTES carries the phrases; a
// switch or a key can be bound to either too. NOT verbs, argued: a verb goes to the FOCUSED panel only, and on a
// screen of four panels "hide this picture" doing nothing because the clock had focus is a command that looks broken.
export const PHOTOS_HIDE_TOPIC = 'photos/hide';
export const PHOTOS_UNHIDE_TOPIC = 'photos/unhide';
// remove this picture (2026-10-10; removed_pictures.js): a third action beside Hide, a screen action for Hide's reason.
// "Bring it back" undoes whichever came last, a hide or a removal (photos.js unhideLast).
export const PHOTOS_REMOVE_TOPIC = 'photos/remove';
export const PHOTO_ACTIONS = [
  { id: 'photos/hide-picture', label: 'Photos: hide the picture on screen', topic: PHOTOS_HIDE_TOPIC, group: 'Photos' },
  { id: 'photos/bring-back', label: 'Photos: bring the last hidden or removed picture back', topic: PHOTOS_UNHIDE_TOPIC, group: 'Photos' },
  { id: 'photos/remove-picture', label: 'Photos: remove the picture on screen', topic: PHOTOS_REMOVE_TOPIC, group: 'Photos' },
];

// PICK UP A NEW VERSION (Mike, 2026-12-31): the same as pressing Reload on "A new version is ready", for a switch, a key, or a voice.
export const SCREEN_RELOAD_TOPIC = 'screen/reload';
export const RELOAD_ACTIONS = [{ id: 'screen/reload-page', label: 'Reload this screen (picks up a new version)', topic: SCREEN_RELOAD_TOPIC, group: 'Screen' },
  { id: 'screen/reload-every', label: 'Reload all my screens, each when nobody is using it', topic: 'screen/reload-all', group: 'Screen' }];

// CONVERSATION MODE (row 2.776, Mike 2026-12-25; input_speech.js "CONVERSATION MODE" holds the rules). On, off, and one that
// does whichever it is not, so a single switch can start it and stop it. SCREEN actions: they are about what the screen
// hears, not about a panel. With spoken commands off nothing listens for them, and nothing happens.
export const CONVERSATION_SET_TOPIC = 'speech/conversation/set';
export const CONVERSATION_ACTIONS = [
  { id: 'speech/conversation-on', label: 'Conversation mode: start', topic: CONVERSATION_SET_TOPIC, payload: { on: true }, group: 'Spoken' },
  { id: 'speech/conversation-off', label: 'Conversation mode: stop', topic: CONVERSATION_SET_TOPIC, payload: { on: false }, group: 'Spoken' },
  { id: 'speech/conversation', label: 'Conversation mode: start or stop', topic: CONVERSATION_SET_TOPIC, payload: { on: 'toggle' }, group: 'Spoken' },
];

// ---------------------------------------------------------------------------------------
// THE QUICK REACTIONS, EACH ONE BINDABLE (row 2.290, proposal_reaction_strip step 4, 2026-11-28): "ha!" on a key or a
// switch of its own. Each strip card (aac_vocab.js REACTIONS) is an action that presses that card on a board showing it:
// `board/pick` by the card's id, which the board already answers ("Choose a NAMED card, without pointing at it"). SCREEN
// actions, like the charts': they go to whichever board on the screen has the card, not to the focused panel, because a
// person pressing their "Ha!" switch means it whatever the cursor last chose. With no board showing the strip, nothing
// happens (a guess: speaking the word with no board would skip the board's own output rules and the signal card's job).
// The ids are written here, not read from aac_vocab.js (this file imports nothing); board_test checks they match.
export const BOARD_PICK_TOPIC = 'board/pick';
const REACTION_CARDS = [['mmhmm', 'Mm-hmm'], ['ha', 'Ha!'], ['really', 'Really?'], ['goon', 'Go on'], ['wait', 'Wait'],
  ['patient', 'Please be patient while I respond.'], ['tosay', 'I have something to say']];
export const REACTION_ACTIONS = REACTION_CARDS.map(([id, word]) => ({
  id: `board/card/${id}`, label: `Quick reactions: ${word}`, topic: BOARD_PICK_TOPIC, payload: { id }, group: 'Quick reactions' }));

// ---------------------------------------------------------------------------------------
// CUSTOM VERBS — Mike: *"a verb is just a variable. You bind something to verb X and then
// verb X performs this action in your module."*
//
// THAT IS EXACTLY WHAT IT IS, and nothing in the machinery ever assumed otherwise. `VERBS` is
// a list, `verbTopic` is string concatenation, and `verbTarget` is a lookup in a plain table.
// The nine shipped verbs are a curated DEFAULT, not a closed set - so this adds a registry
// rather than a mechanism.
//
// WHAT IT UNLOCKS, and Mike named both:
//   * HOME ASSISTANT. A bridge module that answers `verb/lights-dim` turns her switch into a
//     light switch with NO new input plumbing - same bus, same bindings, same gate, same
//     diagnostics. Remote drive proved the pattern: it is the same control path with a longer
//     wire, and so is this.
//   * THE STATE MACHINE / DIRECTOR. A screen can declare its own vocabulary instead of
//     borrowing `next` and hoping.
//
// AND THE REFRAME THAT MATTERS MOST: for somebody who cannot speak, A CUSTOM VERB IS A
// SENTENCE SHE CAN SAY WITH A SWITCH. `i-want-music` is not a control, it is an utterance -
// which puts this much closer to the AAC board than to a keybinding screen.
//
// *** THE ONE BOUNDARY IT MUST NOT CROSS, and it is the reason this is a registry and not
// just a spread operator: THE REMOTE-DRIVE WIRE ALLOWLIST STAYS FROZEN. ***
// `drive.js` and `drive.py` each hold their own copy of the eleven names deliberately, so
// that a boundary cannot widen because another file grew an entry. A custom verb is LOCAL BY
// DEFAULT and does not become remotely drivable by existing - if it ever should, that is an
// explicit decision on both sides of the wire, not a side effect of somebody adding a row.
// There is a test.
//
// TWO COSTS, both real:
//   * The binder lists nine things on purpose. Twenty custom verbs would undo that, so they
//     are grouped separately and belong behind the `advanced` complexity level.
//   * A custom verb means nothing on a module that has no mapping for it, exactly like a
//     built-in one. `respondsToVerbs` already handles that and the router already skips
//     panels with nothing to say.

// A custom id may not shadow a built-in. `select` meaning something else on one screen is the
// single worst thing this feature could do: every binding a person owns is keyed to that name.
const BUILT_IN_IDS = new Set([...VERBS, ...FOCUS_VERBS, ...MEDIA_VERBS, ...ACTION_VERBS].map((v) => v.id));

export function normalizeVerb(raw) {
  const id = String(raw?.id || '').trim();
  if (!ID_RE.test(id)) return null;
  if (BUILT_IN_IDS.has(id)) return null;      // never shadow a shipped verb
  return {
    id,
    label: String(raw.label || id),
    hint: String(raw.hint || ''),
    group: String(raw.group || 'Custom'),
    custom: true,
  };
}

// The effective vocabulary: the shipped nine, plus whatever this screen or person adds.
// Built-ins always come first and always win, so a saved binding can never be re-pointed by
// somebody adding a verb.
export function mergeVerbs(custom = [], base = VERBS) {
  const out = [...base];
  const seen = new Set(out.map((v) => v.id));
  for (const c of Array.isArray(custom) ? custom : []) {
    const v = normalizeVerb(c);
    if (!v || seen.has(v.id)) continue;
    seen.add(v.id);
    out.push(v);
  }
  return out;
}

// The effective verb table. A per-type overlay merges OVER the shipped defaults, which is
// what lets a screen say "here, Primary select means Skip" - the thing MODULE_VERBS was
// always documented as allowing and had no way to express.
export function mergeVerbMaps(overlay = {}, base = MODULE_VERBS) {
  const out = {};
  for (const [type, map] of Object.entries(base)) out[type] = { ...map };
  for (const [type, map] of Object.entries(overlay || {})) {
    if (!map || typeof map !== 'object') continue;
    out[type] = { ...(out[type] || {}), ...map };
  }
  return out;
}

// The DEFAULT meaning of each verb, per module type. Defaults, not rules: the intent is
// that a module's own settings can re-point them ("on this screen, Primary select should
// mean Skip"), which is why this is a plain data table and not logic.
//
// A verb absent from a type means that module has nothing to say to it - Photos does not
// answer "select", Quests answers nothing at all (the clock did too, until 2026-11-29). That is not an error, and the router
// uses it to decide which panels are worth stopping on while scanning.
//
// Every topic here is one a shipped module ALREADY subscribes to. Nothing was rewired.
export const MODULE_VERBS = {
  // *** THE COMMUNICATION BOARD, AND IT WAS MISSING ENTIRELY. ***
  //
  // Found 2026-09-05 by generating the module anatomy table: `board` was absent from this map,
  // which meant `verbTarget('board', 'select')` returned nothing and a switch press reached
  // NOTHING. `board.js` subscribes to `board/select` and `board/next` and says in its own
  // comment that "a single-switch setup binds only `board/select` and lets the clock do the
  // advancing" - and no verb could ever arrive there.
  //
  // WORSE THAN THAT: `input_router.js reachable()` filters by `respondsToVerbs`, so the board
  // could not be FOCUSED either. On a screen with a board and anything else, focus skipped it
  // entirely - so it could not be selected on the transport bar, and the settings menu could
  // never be about it.
  //
  // *** THIS IS THE MODULE THAT MATTERS MOST TO SOMEBODY WHO CANNOT SPEAK, AND IT WAS THE ONE
  // MODULE A SWITCH COULD NOT REACH. *** Touch always worked, which is exactly why it went
  // unnoticed: every test of it, and every look at it, used a mouse or a finger.
  //
  // `next` advances the scan and `select` takes whatever is lit - the two the module already
  // documents. Deliberately NO `back`: leaving is not a thing a board does, and a verb that
  // does nothing is a press somebody spent effort on for no result (see `call` below for the
  // same reasoning). `board/aim` and `board/pick` are not here either - they carry a position
  // or an index, which is not something a verb can supply.
  board:         { next: 'board/next', select: 'board/select', 'page-next': 'board/page-next', 'page-prev': 'board/page-prev' },
  // PLAY AND PAUSE (2026-10-02): a slideshow can wait for Start (its "When it opens" row) and be paused, so
  // the bar's one Pause / Play, Space and a switch reach it as they reach a video.
  photos:        { next: 'photos/next', prev: 'photos/prev', play: 'photos/play', pause: 'photos/pause' },
  // (row 2.223) Did you know: the next card, the one before, and `select` reads the card aloud.
  // Row 2.725. What's left: next / prev walk the buttons, select presses one, back leaves the form.
  whats_left:    { next: 'whats_left/next', prev: 'whats_left/prev', select: 'whats_left/select', back: 'whats_left/back' },
  // Row 2.715. Book club: next / prev walk what can be pressed, select presses it, back goes to all the books.
  book_club:     { next: 'book_club/next', prev: 'book_club/prev', select: 'book_club/select', back: 'book_club/back' },
  // the jam, round two (2026-12-25): the walk, and left and right straight to the last thing or the next.
  night_sky:     { next: 'night_sky/next', prev: 'night_sky/prev', select: 'night_sky/select', left: 'night_sky/backward', right: 'night_sky/onward', launch: 'night_sky/read' },
  // What's That Word?: next / prev walk its buttons, select presses the lit one, launch opens the microphone for a description.
  word_finder:   { next: 'word_finder/next', prev: 'word_finder/prev', select: 'word_finder/select', back: 'word_finder/back',
                   launch: 'word_finder/listen' },
  didyouknow:    { next: 'didyouknow/next', prev: 'didyouknow/prev', select: 'didyouknow/select' },
  news:          { next: 'news/next', prev: 'news/prev', select: 'news/select' },   // row 2.920: select reads the headline aloud
  // row 2.772: How big is it? `select` goes up a size (one switch is enough), prev goes down.
  history:       { next: 'history/next', prev: 'history/prev', select: 'history/select', play: 'history/play', pause: 'history/pause' },   // row 2.714: play and pause are its slideshow
  history_choose: { next: 'history_choose/next', prev: 'history_choose/prev', select: 'history_choose/select' },
  history_map:   { next: 'history_map/next', prev: 'history_map/prev', select: 'history_map/select' },
  history_notes: { next: 'history_notes/next', prev: 'history_notes/prev', select: 'history_notes/select' },
  how_big:       { next: 'how_big/next', prev: 'how_big/prev', select: 'how_big/select' },
  // (row 2.344) Ask the ball: `select` asks it, with no words needed.
  // (row 2.772) Fridge Magnets: next and select walk the rows of words; back leaves a row, or takes a word off.
  fridge_magnets: { next: 'fridge_magnets/next', prev: 'fridge_magnets/prev', select: 'fridge_magnets/select', back: 'fridge_magnets/back' },
  ask_ball:      { select: 'ask_ball/select', launch: 'ask_ball/flourish' },      // launch: the way of asking that is their class's, or a plain one
  // (row 2.878) Dice: a press rolls. Hearts: next gives one back, previous takes one, and one switch alone takes them and then fills them.
  dice:          { select: 'dice/select' },
  hearts:        { next: 'hearts/next', prev: 'hearts/prev', select: 'hearts/select' },
  // (row 2.309) Song of the day: `select` plays it, or stops it.
  songofday:     { select: 'songofday/select' },
  // (rows 2.117, 2.338) The timeline: Later and Earlier step through the dates; `select` reads the one chosen.
  timeline:      { next: 'timeline/next', prev: 'timeline/prev', select: 'timeline/select' },
  // (notes GY, HB 1) The Dial: turn right and left, press, and back up to the menu.
  dial:          { next: 'dial/next', prev: 'dial/prev', select: 'dial/select', back: 'dial/back' },
  personal:     { next: 'personal/next', prev: 'personal/prev' },
  educational:   { next: 'educational/next', prev: 'educational/prev', back: 'educational/skip' },
  // PLAY AND PAUSE (row 2.28). NOT volume-up/volume-down any more: Mike ruled 2026-09-30 that
  // "louder" moves the audio bus's MASTER (see MASTER_VERBS), so no panel answers them. The
  // video's own volume is still a setting, and `youtube/volume` still steps it for anything that
  // publishes it directly (a screen's own verb map can point a verb there).
  youtube:       { next: 'youtube/next', prev: 'youtube/prev',
                   play: 'youtube/play', pause: 'youtube/pause' },
  // THE DIRECTOR WAS MISSING, and it is on a real bedside screen — the starter
  // "Bedside" profile was photos + camera + clock + director (since 54de3637, row 2.93, it starts
  // with a plain YouTube panel instead; the director is still placed on screens). Absent from this table it is
  // never focusable and answers no verb, so a switch could not skip a segment on the one
  // screen that ships by default. Its "next" is the SEGMENT skip: the director advances by
  // being told the segment ended, and `reason` is what separates "she skipped it" from
  // "it finished" downstream.
  director:      { next: { topic: 'segment/done', payload: { reason: 'skipped' } },
                   select: { topic: 'segment/done', payload: { reason: 'skipped' } } },
  interstitials: { next: 'interstitial/next', prev: 'interstitial/prev', back: 'interstitial/skip' },
  // *** BOTH OF THESE USED TO SAY `wordforge/next`, WHICH SKIPS THE QUESTION. ***
  // Nothing reached `wordforge/answer`, so a one-switch player could skip forever and never
  // answer — the game was unplayable by exactly the person it is for. Now the same shape as
  // `trivia` on the line below: step the options, select the one you are on, and skip is its
  // own verb rather than the only one.
  wordforge:     { next: 'wordforge/next', prev: 'wordforge/prev',
                   select: 'wordforge/select', back: 'wordforge/skip' },
  // TRIVIA IS ANSWERABLE WITH ONE BUTTON, which is the whole reason it is shaped as four
  // choices with a walking highlight rather than as free recall. `next` moves the highlight and
  // wraps; `select` takes whatever it is on. `back` skips a question somebody does not want.
  trivia:        { next: 'trivia/next', prev: 'trivia/prev', select: 'trivia/select',
                   back: 'trivia/skip' },
  // (2026-11-29) play / pause: Math's Beginner level waits for Start, and its calculator levels pause (algebra.js).
  algebra:       { next: 'algebra/next', prev: 'algebra/prev', select: 'algebra/submit', back: 'algebra/skip',
                   play: 'algebra/resume', pause: 'algebra/pause' },
  // THE STANDALONE CALCULATOR (2026-09-28). `algebra` above has a calculator keypad inside it and
  // answers only `select` (Submit) - no verb ever reached its keys, so somebody with one switch could
  // submit an answer but not work one out. This one is a keypad and nothing else, so the verbs are
  // the keypad's: `next`/`prev` walk a highlight through the keys in a fixed reading order (the same
  // order they are drawn in, wrapping) and `select` presses whichever is lit. Deliberately NO `back`,
  // `menu` or the arrow verbs: a calculator has nowhere to go back to and no menu, and a verb that
  // does nothing is a press somebody spent effort on for no result (see `call` below).
  // (row 2.190, 2026-11-02) Previous page / Next page turn its face: Basic or Scientific.
  calculator:    { next: 'calculator/next', prev: 'calculator/prev', select: 'calculator/select',
                   'page-next': 'calculator/page-next', 'page-prev': 'calculator/page-prev' },
  // THE BUTTON (2026-09-28, change list row 2.26 — the game's name sign and picture). One face,
  // so one verb: `select` presses it, exactly as a click does. No `next`/`prev`: there is nothing
  // inside it to walk, and a verb that does nothing is a press spent for no result.
  button:        { select: 'button/select' },
  // 2026-10-02: the guide walks its choices; devices and What's new walk their lists.
  nimrod:        { next: 'nimrod/next', prev: 'nimrod/prev', select: 'nimrod/select', back: 'nimrod/back' },
  devices:       { next: 'devices/next', prev: 'devices/prev', select: 'devices/select' },
  brief:         { next: 'brief/next', prev: 'brief/prev', select: 'brief/select' },   // 2026-12-27, row 2.851: it had no moves at all
  // 2026-11-30 (the pages plan step 2): a settings page's tab as a module walks its controls (control_walk.js).
  page_devices:  { next: 'page_devices/next', prev: 'page_devices/prev', select: 'page_devices/select' },
  come_here: { next: 'come_here/next', prev: 'come_here/prev', select: 'come_here/select' },
  notifications: { next: 'notifications/next', prev: 'notifications/prev', select: 'notifications/select' },
  page_dashboards: { next: 'page_dashboards/next', prev: 'page_dashboards/prev', select: 'page_dashboards/select' },
  page_scenes: { next: 'page_scenes/next', prev: 'page_scenes/prev', select: 'page_scenes/select' },   // (row 2.421)
  page_media: { next: 'page_media/next', prev: 'page_media/prev', select: 'page_media/select' },
  page_notifications: { next: 'page_notifications/next', prev: 'page_notifications/prev', select: 'page_notifications/select' },
  page_remote: { next: 'page_remote/next', prev: 'page_remote/prev', select: 'page_remote/select' },
  page_records: { next: 'page_records/next', prev: 'page_records/prev', select: 'page_records/select' },
  page_rules: { next: 'page_rules/next', prev: 'page_rules/prev', select: 'page_rules/select' },
  whats_new:     { next: 'whats_new/next', prev: 'whats_new/prev', select: 'whats_new/select' },
  // THE SETTINGS PANEL (2026-10-03): it IS the screen's settings menu, drawn in a panel (modules/settings.js),
  // so a switch walks it with the menu's own four moves - next / prev the rows, select presses one (or steps
  // the tab row), back leaves a page or a list. Missing before, so a switch could not reach the panel at all.
  settings:      { next: 'settings/next', prev: 'settings/prev', select: 'settings/select', back: 'settings/back' },
  // themes (2026-10-06): the Themes panel (modules/themes.js) is the ⚙ menu's theme gallery in a panel - its rows by
  // next / prev, into a row and a tile by select, out of a row by back.
  themes:        { next: 'themes/next', prev: 'themes/prev', select: 'themes/select', back: 'themes/back' },
  // THE MODULES LIBRARY (2026-10-02, library.js): next/prev walk its stops (one at a time, or a row at a time
  // with "Switch scanning: rows"), up/down a row of cards, select shows a thing then puts it here, back closes
  // the details (and, in another panel's place, puts that panel back).
  library:       { next: 'library/next', prev: 'library/prev', select: 'library/select', back: 'library/back',
                   up: 'library/up', down: 'library/down', left: 'library/left', right: 'library/right' },
  // THE CLOCK (2026-11-29, Mike: "Clock doesn't show up with the other modules in a dashboard on the transport bar. It
  // needs to so you can swap it in/out. It should also be usable for timer, alarm, stopwatch, world clock.") It answered
  // nothing, so the bar left it off and nothing could reach its timer. Now: next / prev the next or previous of its kinds
  // (clock, timer, stopwatch, alarm, world clock, Pomodoro) - a turn of the Dial - but never while something is counting
  // or ringing; select (and play / pause) starts and pauses, switches the alarm on or off, and stops a ringing alarm.
  // NO `back`, argued: back from a panel goes back a dashboard (row 2.38) when the panel does not answer it, and a clock
  // that swallowed back to reset a timer would trap somebody on a dashboard with a clock in it. Reset is the panel's own
  // button, and turning away and back starts the kind afresh.
  clock:         { next: 'clock/next', prev: 'clock/prev', select: 'clock/select', play: 'clock/play', pause: 'clock/pause' },
  sprint:       { select: { topic: 'sprint/control', payload: 'toggle' },
                   next:   { topic: 'sprint/control', payload: 'start' },
                   back:   { topic: 'sprint/control', payload: 'pause' } },
  // The pond answers a switch, which is the whole reason it was worth porting: cursor and
  // click meant somebody who cannot reach could only ever watch it.
  pond:          { select: 'pond/splash', next: 'pond/stir' },
  // THE COMET'S VERBS ARE THE REASON IT WAS WORTH PORTING AT ALL. Cici's version moved only
  // with a pointer, so a switch user watched hearts drift past and could never touch one.
  // `next` steers the comet to the nearest heart; `select` blooms where it already is.
  comet:         { select: 'comet/spark', next: 'comet/seek', back: 'comet/exit' },
  // ONE GAMEPLAY VERB, AND THAT IS THE WHOLE GAME. Press. Everything clinical about this
  // module - latency, commissions, perseveration - is WHEN that one verb arrives relative
  // to the invite, so a second GAMEPLAY verb would be a second thing to get wrong for no
  // gain. That reasoning stands and is unchanged.
  //
  // *** `back` IS NOT A SECOND GAMEPLAY VERB — IT IS THE WAY OUT (Mike, 2026-09-03: they
  // should be able to set whatever they want to exit the game). *** It leaves the sitting and
  // returns the panel to its own start screen; it is never read as a press and never reaches
  // the trial record. It is deliberately `back` rather than a tenth verb in the vocabulary:
  // `back` is already "Back or cancel", it is already bindable to whatever somebody likes,
  // and `call` already uses it for exactly this shape (`back: 'call/back'`, its hang-up — leave the
  // thing you are in). A tenth verb would grow the binder for every module in the product to
  // give this one a word it already had.
  pressgame:     { select: 'pressgame/press', back: 'pressgame/exit' },
  // ANSWER and HANG UP - and, since row 2.167 (2026-10-31), the people the panel can CALL: with no call on,
  // `next` / `prev` walk them and `select` calls the lit one; while a call rings `select` answers, as it always
  // did; while one is placed, the one stop is Hang up. `back` hangs up, as always. (Before, `next` had no meaning
  // here - a call is not a thing to browse - and it still does nothing during one.)
  // Row 2.144 (2026-11-01): while the other end's request for subtitles is up on the panel, next / prev / select walk
  // ITS buttons and `back` is its "No" - so `back` has its own topic (CALL_BACK_TOPIC), which hangs up otherwise.
  call:          { next: 'call/next', prev: 'call/prev', select: 'call/select', back: 'call/back' },
  counter:       { select: { topic: 'counter/delta', payload: 1 },
                   up:     { topic: 'counter/delta', payload: 1 },
                   down:   { topic: 'counter/delta', payload: -1 } },
  // THE SCOREBOARD (row 2.40). `next`/`prev` walk a highlight through every button on it and
  // `select` presses the lit one - the calculator's shape, so every button (−1, +1, Set the target,
  // Show as overlay, Remove, Follow ...) is reachable by one switch. `up`/`down` are the counter's
  // own +1 / −1 on whichever counter is in front of you, the `counter` shape above, so the thing a
  // switch user does most costs one press instead of a walk. No `back`: there is nothing to leave.
  scoreboard:    { next: 'scoreboard/next', prev: 'scoreboard/prev', select: 'scoreboard/select',
                   up:   { topic: 'scoreboard/delta', payload: 1 },
                   down: { topic: 'scoreboard/delta', payload: -1 } },
  // THE ROOM (rows 2.33/2.37, 2026-09-30). Missing, so a switch could not reach a room at all: absent
  // from this table it is never focused (`respondsToVerbs`), and a press went nowhere. `next`/`prev`
  // walk its objects in Design's scan order, `select` presses the one the cursor is on, `back` puts a
  // lifted panel back (or closes the reactions editor) -- the four the module already subscribes to.
  // Holding on an animal is NOT here: see ROOM_HOLD_ACTION above.
  room:          { next: 'room/next', prev: 'room/prev', select: 'room/select', back: 'room/back' },
  // THE CHARTS (row 2.62 step 2). The scoreboard's shape: `next`/`prev` walk the panel's buttons (Say it, Show as a
  // list, Next view), `select` presses the lit one - and the first `select` with nothing lit SAYS the chart, so the
  // one thing somebody who cannot read the screen wants costs one press. No `back`: there is nothing to leave.
  charts:        { next: 'charts/next', prev: 'charts/prev', select: 'charts/select' },
  // A LESSON (row 2.92; modules/lesson_player.js). In Slides next/prev walk the buttons (the answers, Back, Next) and
  // select presses the lit one; in Watch, where nothing waits to be pressed, next/prev move a part on or back. back:
  // the part before, in either.
  // (2026-10-23, row 2.113, Mike: "The pause button on the transport bar isn't pausing the lesson." It had no pause or
  // play here, so the bar had nothing to send: they are the Lineup's own pause / play topics, which already held a beat.)
  lessons:       { next: 'lesson/next', prev: 'lesson/prev', select: 'lesson/select', back: 'lesson/back',
                   pause: 'lessons/pause', play: 'lessons/play' },
  lesson_player: { next: 'lesson/next', prev: 'lesson/prev', select: 'lesson/select', back: 'lesson/back',
                   pause: 'lessons/pause', play: 'lessons/play' },   // its first day's type
  // WHAT PLAYED, AS OBJECTS (row 2.62 step 4; modules/play_objects.js). The whole object is one press: `select` says it
  // and shows it as a list (pressed again, the list goes); `back` puts the list away. Nothing to walk inside it.
  play_objects:  { select: 'play_objects/select', back: 'play_objects/back' },
  // ROW 2.38. A dashboard placed INSIDE another (a billboard, a TV) is one thing to a switch: `select` goes
  // in (modules/view.js answers `dashboard/open`; the kiosk swaps the screen). `view` is its old name.
  // And a placed module that is a DOOR (`opens` on its placement) is routed as type `opens`
  // (arrangement.js `focusRing`), whose `select` opens it -- so even a clock that is a door is reachable.
  dashboard:     { select: 'dashboard/open' },
  view:          { select: 'dashboard/open' },
  opens:         { select: 'opens/press' },
  // A PIECE OF A DASHBOARD'S ROOM (2026-10-02, Mike's list 09-30): each pressable piece of the room the
  // dashboard is drawn in -- a 2D room's objects, a 3D room's doors, a flattened room's door hotspots -- is
  // one stop in the lap (arrangement.js `focusRing`, ROOM_PIECE_TYPE), and `select` on it is a click on it.
  // Only select: `back` on a piece stays unanswered, so it still goes back a dashboard (kiosk `backUnhandled`);
  // a close-up's or a lifted panel's own way back is a stop of its own, first.
  'room-piece':  { select: 'room-piece/press' },
  // THE WORD GAMES (row 2.31). Also missing: `word_games.js` answers next / prev / select / skip and no
  // verb could reach them. `back` is skip, exactly as trivia's is. (The spoken routes --
  // SPEECH_ACTIONS / SPEECH_BINDINGS -- are the speech wiring's, not this table's.)
  // (2026-11-28) It waits for Start now, so play / pause too: play starts it or goes on, as on every quiz game.
  word_games:    { next: 'word_games/next', prev: 'word_games/prev', select: 'word_games/select',
                   back: 'word_games/skip', play: 'word_games/resume', pause: 'word_games/pause' },
  // THE ROW 2.45 GAMES (public e42cc92). The three quiz games share word games' view (quiz_view.js), so
  // they answer the same four: next / prev walk the choices, select answers, back skips. Karaoke is a
  // sing-along over the video player: next / prev move through songs, play / pause are the media verbs.
  // (2026-11-28) Spelling waits for Start now, so play / pause too, as on every quiz game.
  spelling:      { next: 'spelling/next', prev: 'spelling/prev', select: 'spelling/select',
                   back: 'spelling/skip', play: 'spelling/resume', pause: 'spelling/pause' },
  // (2026-11-28) Simple math waits for Start now, so play / pause too (and Math, above, from 2026-11-29).
  simple_math:   { next: 'simple_math/next', prev: 'simple_math/prev', select: 'simple_math/select',
                   back: 'simple_math/skip', play: 'simple_math/resume', pause: 'simple_math/pause' },
  // (2026-11-28) Name that waits for Start now, so play / pause too: play starts it or goes on, as on every quiz game.
  name_that:     { next: 'name_that/next', prev: 'name_that/prev', select: 'name_that/select',
                   back: 'name_that/skip', play: 'name_that/resume', pause: 'name_that/pause' },
  karaoke:       { next: 'karaoke/next', prev: 'karaoke/prev', play: 'karaoke/play', pause: 'karaoke/pause' },
  // ROW 2.37. Solitaire: next / prev walk the list (cards that can move + Draw / Undo / New game, or a picked
  // card's legal places + Put it back), select takes the lit one, back puts a picked card back.
  solitaire:     { next: 'solitaire/next', prev: 'solitaire/prev', select: 'solitaire/select', back: 'solitaire/back' },
  // Row 2.711. Word Hands: next / prev walk what can be done now, select does it, back picks the last letter or word up.
  word_hands:    { next: 'word_hands/next', prev: 'word_hands/prev', select: 'word_hands/select', back: 'word_hands/back' },
  // The note: next / prev walk its buttons, select presses the lit one, back closes the change form or the history.
  note:          { next: 'note/next', prev: 'note/prev', select: 'note/select', back: 'note/back' },
  // ROW 2.37 item 10. Brick breaker: next / prev move the paddle a step (follow mode: aim right / left), select launches,
  // stops or starts the gliding paddle (follow: changes the angle), back pauses. Rhythm: every press verb is a tap on the beat.
  // 2026-10-02 (Mike: "right, left, stop, launch, pause, resume"): left / right move the paddle a step (as prev / next),
  // stop stops the gliding paddle, launch sends a resting ball, pause pauses (and opens this panel's settings, a
  // setting), play resumes. Every one of them is a switch binding as well as a spoken command.
  brickbreaker:  { next: 'brickbreaker/next', prev: 'brickbreaker/prev', select: 'brickbreaker/select', back: 'brickbreaker/back',
                   left: 'brickbreaker/left', right: 'brickbreaker/right', stop: 'brickbreaker/stop',
                   launch: 'brickbreaker/launch', pause: 'brickbreaker/pause', play: 'brickbreaker/resume' },
  // brick games (2026-10-09): Brick Drop. select is the one press (glide: drop it; scan: do the lit choice); next / prev
  // move the brick (scan: move the light, for two switches); left / right move it; up turns it and down drops it (the
  // arrow keys' own meaning, so no new verb); launch is drop too; stop stops the glide; back and pause pause.
  brickdrop:     { next: 'brickdrop/next', prev: 'brickdrop/prev', select: 'brickdrop/select', back: 'brickdrop/back',
                   left: 'brickdrop/left', right: 'brickdrop/right', up: 'brickdrop/turn', down: 'brickdrop/drop',
                   launch: 'brickdrop/drop', stop: 'brickdrop/stop', pause: 'brickdrop/pause', play: 'brickdrop/resume' },
  // Good things jar (row 2.771): next / prev walk its buttons, select presses the lit one, play takes a note out.
  good_jar:      { next: 'good_jar/next', prev: 'good_jar/prev', select: 'good_jar/select', play: 'good_jar/take', back: 'good_jar/back' },
  // Kitchen measures (second game jam, 2026-12-24): control_walk.js's walk over its buttons; a press presses the lit one.
  kitchen_measures: { next: 'kitchen_measures/next', prev: 'kitchen_measures/prev', select: 'kitchen_measures/select' },
  recipe_book: { next: 'recipe_book/next', prev: 'recipe_book/prev', select: 'recipe_book/select' },
  // Relay Run (row 2.754): one press is the whole game, so every "go" verb jumps.
  // Little Lighthouse (row 2.304): one press is the whole game, so every "go" verb turns the light.
  lighthouse:    { select: 'lighthouse/select', next: 'lighthouse/next', up: 'lighthouse/turn', launch: 'lighthouse/turn',
                   back: 'lighthouse/back', pause: 'lighthouse/pause', play: 'lighthouse/resume' },
  // Beanstalk (game jam, 2026-12-25): one press turns the vine, so every "go" verb turns it; two buttons can steer it.
  beanstalk:     { select: 'beanstalk/press', next: 'beanstalk/press', prev: 'beanstalk/press', down: 'beanstalk/press',
                   launch: 'beanstalk/press', left: 'beanstalk/left', right: 'beanstalk/right', back: 'beanstalk/back',
                   pause: 'beanstalk/pause', play: 'beanstalk/resume' },
  // Who Took the Pie?: next/prev walk the faces and "Another clue", select picks the lit one.
  whodunit:      { next: 'whodunit/next', prev: 'whodunit/prev', select: 'whodunit/select', back: 'whodunit/skip',
                   play: 'whodunit/resume', pause: 'whodunit/pause' },
  // the game jam, 2026-12-24: The Lamplighter. One press, whatever one switch is bound to.
  lamplighter:   { select: 'lamplighter/press', next: 'lamplighter/press', prev: 'lamplighter/press', down: 'lamplighter/press',
                   launch: 'lamplighter/press', back: 'lamplighter/back', pause: 'lamplighter/pause', play: 'lamplighter/resume' },
  // round two of the jam, 2026-12-25: Peg Music Box. next and select walk its buttons (control_walk.js); launch and down add a note.
  // Row 2.880, the Background band: play and pause start and stop it; launch plays its phrase once, over the rest.
  band:          { next: 'band/next', prev: 'band/prev', select: 'band/select', launch: 'band/cue', play: 'band/play', pause: 'band/stop' },
  music_box:     { select: 'music_box/select', next: 'music_box/next', prev: 'music_box/prev',
                   launch: 'music_box/peg', down: 'music_box/peg', pause: 'music_box/stop', play: 'music_box/play' },
  // Switchboard (game jam): select is the one press (flips the lit switch); next / prev move the highlight, for two switches.
  switchboard:   { select: 'switchboard/select', launch: 'switchboard/select', next: 'switchboard/next', prev: 'switchboard/prev',
                   back: 'switchboard/back', pause: 'switchboard/pause', play: 'switchboard/resume' },
  // Escape room (row 2.786): select turns the ringed statue; next / prev move the ring; left / right turn it either way.
  escape_room:   { select: 'escape_room/select', launch: 'escape_room/select', next: 'escape_room/next', prev: 'escape_room/prev',
                   left: 'escape_room/left', right: 'escape_room/right', back: 'escape_room/back', pause: 'escape_room/pause',
                   play: 'escape_room/resume' },
  // Brick Adventure (row 2.803): a turn walks its buttons, a press presses the lit one.
  brick_adventure: { select: 'brick_adventure/select', launch: 'brick_adventure/select', next: 'brick_adventure/next', prev: 'brick_adventure/prev',
                     back: 'brick_adventure/back' },
  // Escape room maker (row 2.786): the control walk goes from button to button; words and long lists need a hand.
  puzzle_lock:   { next: 'puzzle_lock/next', prev: 'puzzle_lock/prev', select: 'puzzle_lock/select' },   // row 2.838
  escape_maker:  { next: 'escape_maker/next', prev: 'escape_maker/prev', select: 'escape_maker/select' },
  // Game Maker (row 2.825): the shared light goes from button to button, and through a game's own buttons while one is played.
  game_maker:    { next: 'game_maker/next', prev: 'game_maker/prev', select: 'game_maker/select', back: 'game_maker/back',
                   pause: 'game_maker/pause', play: 'game_maker/resume' },
  // Module Maker (row 2.878): the shared light goes through its buttons. While playing they are the ways to walk, Jump, Press it, and Stop.
  module_maker:  { next: 'module_maker/next', prev: 'module_maker/prev', select: 'module_maker/select', back: 'module_maker/back' },
  // Something you made: its own ways to walk, and a lock's wheels.
  made:          { next: 'made/next', prev: 'made/prev', select: 'made/select', back: 'made/back' },
  maker_things:  { next: 'maker_things/next', prev: 'maker_things/prev', select: 'maker_things/select' },
  maker_numbers: { next: 'maker_numbers/next', prev: 'maker_numbers/prev', select: 'maker_numbers/select' },
  maker_wires:   { next: 'maker_wires/next', prev: 'maker_wires/prev', select: 'maker_wires/select', back: 'maker_wires/back' },
  // World Builder (row 2.837): the shared light goes round what is in the room, and round a chosen thing's own buttons.
  stranded:      { next: 'stranded/next', prev: 'stranded/prev', select: 'stranded/select' },   // row 2.881
  inventory:     { next: 'inventory/next', prev: 'inventory/prev', select: 'inventory/select', back: 'inventory/back',
                   'page-next': 'inventory/page-next', 'page-prev': 'inventory/page-prev' },   // row 2.896
  living_village: { next: 'living_village/next', prev: 'living_village/prev', select: 'living_village/select' },   // row 2.902
  world_builder: { next: 'world_builder/next', prev: 'world_builder/prev', select: 'world_builder/select', back: 'world_builder/back' },
  // Postcard Express (row 2.767): next / prev move the light, select sends the train.
  postcard_train: { next: 'postcard_train/next', prev: 'postcard_train/prev', select: 'postcard_train/select', launch: 'postcard_train/launch' },
  // quick_change (game jam, 2026-12-24): a quiz_view game, as whoswho. Before the curtain opens a press only says "ready".
  // sleeps (jam round two, 2026-12-25): the control walk (Next day, Say it, each day in the list), and say/next_day for a voice or a button.
  sleeps:        { next: 'sleeps/next', prev: 'sleeps/prev', select: 'sleeps/select' },
  quick_change:  { next: 'quick_change/next', prev: 'quick_change/prev', select: 'quick_change/select', back: 'quick_change/skip',
                   play: 'quick_change/resume', pause: 'quick_change/pause' },
  // The three late game jam entries: one press is the whole game, so every "go" verb is the press.
  quilt:         { select: 'quilt/press', next: 'quilt/next', prev: 'quilt/prev', down: 'quilt/press', launch: 'quilt/press',
                   back: 'quilt/back', pause: 'quilt/pause', play: 'quilt/resume' },
  card_box:      { select: 'card_box/press', next: 'card_box/next', prev: 'card_box/prev', down: 'card_box/press', launch: 'card_box/press',
                   back: 'card_box/back', pause: 'card_box/pause', play: 'card_box/resume' },
  paint_pots:    { select: 'paint_pots/press', next: 'paint_pots/next', prev: 'paint_pots/prev', down: 'paint_pots/press', launch: 'paint_pots/press',
                   back: 'paint_pots/back', pause: 'paint_pots/pause', play: 'paint_pots/resume' },
  game_jam:      { next: 'game_jam/next', prev: 'game_jam/prev', select: 'game_jam/select' },   // (row 2.767)
  // The party board game (row 2.774). Back leaves a challenge, then the board.
  party_board:   { next: 'party_board/next', prev: 'party_board/prev', select: 'party_board/select', skip: 'party_board/skip',
                   left: 'party_board/left', right: 'party_board/right',
                   back: 'party_board/back', pause: 'party_board/pause', play: 'party_board/resume' },
  relay_run:     { select: 'relay_run/select', next: 'relay_run/next', up: 'relay_run/jump', launch: 'relay_run/jump',
                   back: 'relay_run/back', pause: 'relay_run/pause', play: 'relay_run/resume' },
  // brick builder (2026-10-09): next / prev walk every button (the light), select presses the lit one (or puts the part
  // with nothing lit); left / right / up / down move the cursor a cell; launch puts the part. Build it: next / prev move
  // the light over the choices (or the builder's buttons), select takes the lit one; play starts, pause stops the light.
  brickbuilder:  { next: 'brickbuilder/next', prev: 'brickbuilder/prev', select: 'brickbuilder/select',
                   left: 'brickbuilder/left', right: 'brickbuilder/right', up: 'brickbuilder/up', down: 'brickbuilder/down',
                   launch: 'brickbuilder/put' },
  // Row 2.758, the Electronics bench: next / prev walk every button, select presses the lit one; left / right / up / down
  // move the ring a hole; launch uses what is in the hand there.
  electronics:   { next: 'electronics/next', prev: 'electronics/prev', select: 'electronics/select',
                   left: 'electronics/left', right: 'electronics/right', up: 'electronics/up', down: 'electronics/down',
                   launch: 'electronics/here' },
  // Row 2.873, the Synth bench: next / prev walk the sections and what is in them; launch plays the last note again (one switch is
  // an instrument); play starts the tune, pause silences it.
  synth:         { next: 'synth/next', prev: 'synth/prev', select: 'synth/select', launch: 'synth/note', play: 'synth/tune', pause: 'synth/stop' },
  // Row 2.876, Instruments: next / prev walk the sections; launch plays the last note again; play plays a few notes of the sound.
  instruments:   { next: 'instruments/next', prev: 'instruments/prev', select: 'instruments/select', launch: 'instruments/note', play: 'instruments/hear', pause: 'instruments/stop' },
  // Row 2.876, Drum pads: next / prev walk the pads and the rest; launch plays the last pad again; play plays every pad once.
  drum_pads:     { next: 'drum_pads/next', prev: 'drum_pads/prev', select: 'drum_pads/select', launch: 'drum_pads/note', play: 'drum_pads/hear', pause: 'drum_pads/stop' },
  // Row 2.876, Mixing board: next / prev walk the strips and what is in them. No pause: a Pause meant for a video must not mute the screen.
  mixing_board:  { next: 'mixing_board/next', prev: 'mixing_board/prev', select: 'mixing_board/select' },
  // Row 2.876, Clips: next / prev walk the columns and what is in them; play and launch start the first row, pause stops everything.
  clips:         { next: 'clips/next', prev: 'clips/prev', select: 'clips/select', launch: 'clips/row', play: 'clips/row', pause: 'clips/stop' },
  // Row 2.876, Song parts: next / prev walk the parts and what is on each; launch is the next song, play and pause start and stop it.
  stems:         { next: 'stems/next', prev: 'stems/prev', select: 'stems/select', launch: 'stems/song', play: 'stems/play', pause: 'stems/stop' },
  // Row 2.878, Songs: next / prev walk the page; play goes on from where the line is, and launch from the start.
  songs:         { next: 'songs/next', prev: 'songs/prev', select: 'songs/select', launch: 'songs/start', play: 'songs/play', pause: 'songs/stop' },
  // Row 2.878, Video maker: next / prev walk the page; play goes on from where the line is, and launch from the start.
  video_maker:   { next: 'video_maker/next', prev: 'video_maker/prev', select: 'video_maker/select', launch: 'video_maker/start', play: 'video_maker/play', pause: 'video_maker/stop' },
  // Row 2.878, Drawing: next / prev walk the page.
  drawing:       { next: 'drawing/next', prev: 'drawing/prev', select: 'drawing/select' },
  // Row 2.876, Studio gear: next / prev walk the controls; play says where everything is.
  studio:        { next: 'studio/next', prev: 'studio/prev', select: 'studio/select', play: 'studio/say' },
  // Row 2.918, Pico board: next / prev walk its messages and buttons.
  pico:          { next: 'pico/next', prev: 'pico/prev', select: 'pico/select' },
  // Row 2.876, Bedtime song: launch and play start the song, and pause stops it.
  bedtime:       { next: 'bedtime/next', prev: 'bedtime/prev', select: 'bedtime/select', launch: 'bedtime/start', play: 'bedtime/start', pause: 'bedtime/stop' },
  // The Pass (row 2.772): the light along the cooks, then along the choices.
  the_pass:      { next: 'the_pass/next', prev: 'the_pass/prev', select: 'the_pass/select' },
  // (row 2.772) Make a Card: the walk through its buttons; back leaves the big card.
  greeting_card: { next: 'greeting_card/next', prev: 'greeting_card/prev', select: 'greeting_card/select', back: 'greeting_card/back' },
  // Spell It Out (row 2.772): the walk's three verbs; right is the next letter, left the one before, up says it again, back closes it.
  spell_it_out:  { next: 'spell_it_out/next', prev: 'spell_it_out/prev', select: 'spell_it_out/select',
                   right: 'spell_it_out/letter', left: 'spell_it_out/back_letter', up: 'spell_it_out/again', back: 'spell_it_out/close' },
  // row 2.772: next, prev and select walk every button; the rest go straight to the common ones.
  ask_picture:   { next: 'ask_picture/next', prev: 'ask_picture/prev', select: 'ask_picture/select' },
  hello_window:  { next: 'hello_window/next', prev: 'hello_window/prev', select: 'hello_window/select',
                   right: 'hello_window/east', left: 'hello_window/west', up: 'hello_window/breakfast', down: 'hello_window/midnight',
                   launch: 'hello_window/hello' },
  // Indoor weather (row 2.771): next / prev move the light, select presses; play and pause are Play and Stop.
  indoor_weather: { next: 'indoor_weather/next', prev: 'indoor_weather/prev', select: 'indoor_weather/select', play: 'indoor_weather/play', pause: 'indoor_weather/pause' },
  // brick games (2026-10-10, row 2.76): Stack to the line is ONE press - select, next, prev, down and launch all drop the
  // sliding brick, so whatever one switch is bound to plays it; back and pause pause, play starts or goes on. Brick
  // mosaic: select (and launch, down) lays a row at once or finishes the picture, next is the next picture, play starts.
  stackline:     { select: 'stackline/drop', next: 'stackline/drop', prev: 'stackline/drop', down: 'stackline/drop',
                   launch: 'stackline/drop', back: 'stackline/back', pause: 'stackline/pause', play: 'stackline/resume' },
  brickmosaic:   { select: 'brickmosaic/press', launch: 'brickmosaic/press', down: 'brickmosaic/press',
                   next: 'brickmosaic/next', play: 'brickmosaic/resume' },
  // Rows 2.699, 2.713. Fill the plate: next / prev walk what can be done now, select does it, back steps back.
  fill_plate:    { next: 'fill_plate/next', prev: 'fill_plate/prev', select: 'fill_plate/select', back: 'fill_plate/back' },
  // sortbricks (2026-10-10, row 2.76): Sort the bricks. select (and down, launch) puts the brick in the lit place; next / prev
  // (and right / left) move the light; at one slot every one of them puts the brick in. back and pause pause, play starts.
  sortbricks:    { select: 'sortbricks/select', next: 'sortbricks/next', prev: 'sortbricks/prev', back: 'sortbricks/back',
                   left: 'sortbricks/prev', right: 'sortbricks/next', down: 'sortbricks/select', launch: 'sortbricks/select',
                   pause: 'sortbricks/pause', play: 'sortbricks/resume' },
  // town (2026-10-12): the Town. next / prev (and right / left) move the light over the places or the buttons, select
  // (and down, launch) opens the lit place or presses the lit button, back goes back a level (a place to the town).
  town:          { select: 'town/select', next: 'town/next', prev: 'town/prev', back: 'town/back',
                   left: 'town/prev', right: 'town/next', down: 'town/select', launch: 'town/select' },
  // story (2026-10-12): Story time. Every forward press turns the page (select, next, right, down, launch); prev, back and
  // left go back a page; up reads the page again; pause and play stop and go on.
  story:         { select: 'story/next', next: 'story/next', right: 'story/next', down: 'story/next', launch: 'story/next',
                   prev: 'story/prev', back: 'story/prev', left: 'story/prev', up: 'story/again',
                   pause: 'story/pause', play: 'story/resume' },
  // whoswho (2026-10-12, Design's game ideas): Who's who, a quiz_view game. next / prev walk the characters, select answers,
  // back skips; play / pause start-or-resume and pause.
  whoswho:       { next: 'whoswho/next', prev: 'whoswho/prev', select: 'whoswho/select', back: 'whoswho/skip',
                   play: 'whoswho/resume', pause: 'whoswho/pause' },
  // what_to_wear (game jam, round two, 2026-12-24): next / prev walk its buttons; select reads it aloud, or presses the lit one.
  what_to_wear:  { next: 'what_to_wear/next', prev: 'what_to_wear/prev', select: 'what_to_wear/select' },
  // dressup (2026-10-12, Design's game ideas): Dress-up. select (and down, launch) puts the lit outfit on; next / prev (and
  // right / left) move the light; back and pause pause, play starts.
  dressup:       { select: 'dressup/select', next: 'dressup/next', prev: 'dressup/prev', back: 'dressup/back',
                   left: 'dressup/prev', right: 'dressup/next', down: 'dressup/select', launch: 'dressup/select',
                   pause: 'dressup/pause', play: 'dressup/resume' },
  buildit:      { next: 'buildit/next', prev: 'buildit/prev', select: 'buildit/select',
                   left: 'buildit/left', right: 'buildit/right', up: 'buildit/up', down: 'buildit/down',
                   play: 'buildit/resume', pause: 'buildit/pause' },
  // row 2.898: Build from pieces. Next / prev go over the pieces, then the places; the arrows move the builder's cursor.
  buildpieces:  { next: 'buildpieces/next', prev: 'buildpieces/prev', select: 'buildpieces/select',
                   left: 'buildpieces/left', right: 'buildpieces/right', up: 'buildpieces/up', down: 'buildpieces/down' },
  // 2026-10-02 (games wait for Start; Space is Pause / Play): play / pause start-or-resume and pause, on every
  // game below. The quiz games answer `<type>/resume`, not `/play` (quiz_view.js: `/play` names a game).
  rhythm:        { next: 'rhythm/next', prev: 'rhythm/prev', select: 'rhythm/select', back: 'rhythm/back',
                   play: 'rhythm/play', pause: 'rhythm/pause', up: 'rhythm/faster', down: 'rhythm/slower' },
  // Row 2.45: the thinking games. next / prev walk the offered answers, select answers, back skips.
  think_games:   { next: 'think_games/next', prev: 'think_games/prev', select: 'think_games/select', back: 'think_games/skip',
                   play: 'think_games/resume', pause: 'think_games/pause' },
  // Row 2.45: word builder. next/prev walk the letters and stops, select adds a letter or presses a stop, back undoes a letter.
  word_builder:  { next: 'word_builder/next', prev: 'word_builder/prev', select: 'word_builder/select', back: 'word_builder/back',
                   play: 'word_builder/resume', pause: 'word_builder/pause' },
  // Row 2.712: crossword. next/prev walk the letters and buttons, select presses one, back undoes a letter.
  crossword:     { next: 'crossword/next', prev: 'crossword/prev', select: 'crossword/select', back: 'crossword/back',
                   play: 'crossword/resume', pause: 'crossword/pause' },
  // Word Trellis (2026-12-23): the same moves as the crossword.
  word_trellis:  { next: 'word_trellis/next', prev: 'word_trellis/prev', select: 'word_trellis/select', back: 'word_trellis/back',
                   play: 'word_trellis/resume', pause: 'word_trellis/pause' },
  // Row 2.45: brain games. next/prev walk the offered answers (or things to pick), select answers, back skips.
  brain_games:   { next: 'brain_games/next', prev: 'brain_games/prev', select: 'brain_games/select', back: 'brain_games/skip',
                   play: 'brain_games/resume', pause: 'brain_games/pause' },
  // Quiz mix (2026-10-06, a quiz_view game): the same moves as every answer game.
  quiz_mix:      { next: 'quiz_mix/next', prev: 'quiz_mix/prev', select: 'quiz_mix/select', back: 'quiz_mix/skip',
                   play: 'quiz_mix/resume', pause: 'quiz_mix/pause' },
  // Card sort (a quiz_view game): next / prev walk the piles, select sorts the card, back skips it.
  card_sort:     { next: 'card_sort/next', prev: 'card_sort/prev', select: 'card_sort/select', back: 'card_sort/skip',
                   play: 'card_sort/resume', pause: 'card_sort/pause' },
  // A profile card (a person or an AI character): next / prev walk its buttons, select presses one, back closes.
  profile:       { next: 'profile/next', prev: 'profile/prev', select: 'profile/select', back: 'profile/back' },
  // 2026-10-04, "Your people" (modules/people.js): next / prev walk its cards, or every button, as the person's "How you
  // choose things" says (people_page.js scanModeOf); select goes in or presses; back comes out or closes a window.
  people:        { next: 'people/next', prev: 'people/prev', select: 'people/select', back: 'people/back' },
  // Nimrod at the bottom (modules/helper.js): one button, so select presses it.
  helper:        { select: 'helper/select' },
  // Row 2.37 item 5. Avatar maker: next / prev walk the parts (or a part's options), select opens / keeps, back undoes / cancels.
  avatar:        { next: 'avatar/next', prev: 'avatar/prev', select: 'avatar/select', back: 'avatar/back' },
  // Row 2.32. Music: next / prev walk the favourites, select plays the lit one, back stops; play/pause resume/pause.
  // (2026-11-08) ...and stop, rewind and fast forward: the bar's and the panel's, and a bound switch's.
  music:         { next: 'music/next', prev: 'music/prev', select: 'music/select', back: 'music/back', play: 'music/resume', pause: 'music/pause',
                   stop: 'music/stop', rewind: 'music/rewind', forward: 'music/forward',
                   'track-prev': 'music/track-prev', 'track-next': 'music/track-next' },   // (2026-11-10)
  // Row 2.69. The Internet Archive: next / prev move through an item's files (past the last, the next item), play /
  // pause are the media verbs, and select is Play or Pause, so one switch has something to do there.
  archive:       { next: 'archive/next', prev: 'archive/prev', select: 'archive/select', play: 'archive/play', pause: 'archive/pause' },
  // Row 2.69. livecams (Live nature cams): next / prev change cam, play / pause, and select is Play or Pause.
  livecams:      { next: 'livecams/next', prev: 'livecams/prev', select: 'livecams/select', play: 'livecams/play', pause: 'livecams/pause' },
  // The weather: select reads now (or the lit day), next / prev walk the days, back returns to now.
  weather:       { next: 'weather/next', prev: 'weather/prev', select: 'weather/select', back: 'weather/back' },
  // 2026-10-04, the Voice model module (modules/voice_model.js): next / prev walk its buttons (the walk's own Back /
  // Skip this step / Done, next among them), select presses the lit one, back is the walk's Back.
  voice_model:   { next: 'voice_model/next', prev: 'voice_model/prev', select: 'voice_model/select', back: 'voice_model/back' },
  // 2026-10-12, Adventure (modules/adventure.js): next / prev walk every button, select presses the lit one (a choice), back
  // stops waiting or goes back to the start; play reads the page again, pause stops reading.
  adventure:     { next: 'adventure/next', prev: 'adventure/prev', select: 'adventure/select', back: 'adventure/back',
                   play: 'adventure/play', pause: 'adventure/pause' },
};

// What a verb does on a given module type, normalized to {topic, payload}.
export function verbTarget(type, verb, maps = MODULE_VERBS) {
  const hit = maps[type]?.[verb];
  if (!hit) return null;
  return typeof hit === 'string' ? { topic: hit, payload: undefined } : { ...hit };
}

export const verbsFor = (type, maps = MODULE_VERBS) => Object.keys(maps[type] || {});
export const respondsToVerbs = (type, maps = MODULE_VERBS) => verbsFor(type, maps).length > 0;

// Everything a person can bind, in one call. VERBS and FOCUS_VERBS are the whole list -
// deliberately flat and short, because the binder is read by someone holding a stopwatch
// and a participant, not browsing a menu.
export function createDefaultRegistry() {
  const reg = createActionRegistry();
  reg.registerAll(VERBS.map((v) => ({
    id: verbTopic(v.id), label: v.label, topic: verbTopic(v.id), group: 'Controls',
  })));
  reg.registerAll(FOCUS_VERBS.map((v) => ({
    id: verbTopic(v.id), label: v.label, topic: verbTopic(v.id), group: 'Controls',
  })));
  // Registered so a binding to one ACTUALLY FIRES (input.js refuses an unknown action) - the
  // spoken bindings in input_speech.js point at these. Not in the binder's flat list; see
  // MEDIA_VERBS above.
  reg.registerAll(MEDIA_VERBS.map((v) => ({
    id: verbTopic(v.id), label: v.label, topic: verbTopic(v.id), group: 'Media',
  })));
  // The action verbs (launch / stop / close) and the cursor's commands: registered so a switch binding
  // or a spoken phrase bound to one fires (input.js refuses an unknown action).
  reg.registerAll(ACTION_VERBS.map((v) => ({
    id: verbTopic(v.id), label: v.label, topic: verbTopic(v.id), group: 'Games and menus',
  })));
  reg.registerAll(CURSOR_ACTIONS);
  reg.registerAll(DIRECTION_ACTIONS);
  reg.registerAll(MENU_ACTIONS);
  reg.registerAll(SYSTEM_ACTIONS);
  reg.registerAll(CALL_ACTIONS);
  reg.registerAll(CALL_RING_ACTIONS);
  reg.registerAll(REVIEW_ACTIONS);
  reg.registerAll(CHART_ACTIONS);
  reg.registerAll(RELOAD_ACTIONS);
  reg.registerAll(PHOTO_ACTIONS);   // hide picture
  reg.registerAll(CONVERSATION_ACTIONS);   // row 2.776
  reg.registerAll(REACTION_ACTIONS);   // (row 2.290 step 4) each quick reaction on a switch of its own
  reg.register(ROOM_HOLD_ACTION);
  return reg;
}

export function createActionRegistry() {
  const actions = new Map();   // id -> frozen declaration

  function register(decl) {
    const { id, label, topic, payload, group = 'Other' } = decl || {};
    if (!ID_RE.test(String(id || ''))) {
      throw new Error(`registerAction: bad id ${JSON.stringify(id)} — must match ${ID_RE}`);
    }
    if (!topic || typeof topic !== 'string') {
      throw new Error(`registerAction "${id}": topic is required`);
    }
    if (!label || typeof label !== 'string') {
      throw new Error(`registerAction "${id}": label is required — the binder shows it to a person`);
    }
    if (actions.has(id)) console.warn(`action "${id}" re-registered`);

    const entry = Object.freeze({ id, label, topic, payload, group: String(group) });
    actions.set(id, entry);
    // Unregister only if OUR entry is still the one installed — a re-registration
    // (module remount) must not be undone by the old instance's cleanup.
    return () => { if (actions.get(id) === entry) actions.delete(id); };
  }

  function registerAll(list) {
    const offs = (list || []).map(register);
    return () => offs.forEach((off) => off());
  }

  // Sorted for display: by group, then label. The binder renders this directly.
  function list() {
    return [...actions.values()].sort(
      (a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label),
    );
  }

  function groups() {
    const out = new Map();
    for (const a of list()) {
      if (!out.has(a.group)) out.set(a.group, []);
      out.get(a.group).push(a);
    }
    return out;
  }

  return {
    register,
    registerAll,
    get: (id) => actions.get(id) || null,
    has: (id) => actions.has(id),
    list,
    groups,
    size: () => actions.size,
  };
}
