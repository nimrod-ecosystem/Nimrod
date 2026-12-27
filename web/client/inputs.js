// inputs.js - the INPUTS panel: what someone presses, and what it does.
//
// Slices 1 and 2 built a bus that can bind anything to anything and log every decision.
// This is the surface, and it is where the feature stops being infrastructure: an OT sits
// down with someone, plugs in whatever switch they already own, presses it, picks what it
// should do, and watches a live readout say whether the presses are landing.
//
// WHAT YOU BIND IS A VERB, NOT A FEATURE. Nine things - Primary select, Next, Previous,
// and so on - not one entry per module capability. See actions.js for why that turned out
// to be the right model and why my first attempt was not. The consequence here is that
// this panel got shorter and much less clever: a flat list of nine, no grouping, nothing
// to browse.
//
// BINDINGS ARE PER PERSON, NOT PER SCREEN. *** CORRECTED 2026-09-13 — this used to say "per
// USER," and that stopped being true the day people existed as their own scope; `home.js`
// curries `makePersonState` with whichever person is selected in the people bar, and needed
// no change here to become per-person. Which switch someone uses and how long they can hold
// it is a fact about the PERSON. It does not change between their bedside screen and their
// living-room screen, and making them re-enter it on each one is precisely the per-device
// toil this project exists to avoid. Set it up once, ever. This only became possible with
// verbs: a binding that said "photos/next" was inherently about a screen's contents; one that
// says "next" is not. (Server side: the real path is per-person state; `/api/user-state` is
// now a LEGACY ALIAS that resolves to the account's default person — see app.py's own
// comment. There is currently no account-wide/shared layer at all — Revision 9, 2026-09-13.)
//
// THE SCREEN PICKER IS STILL HERE and means something different now - it chooses which
// screen you are TESTING against, because focus moves among that screen's panels. The
// bindings do not change when you switch screens; what they resolve to does.
//
// WHY IT RUNS ON ITS OWN PRIVATE BUS - and what that does NOT mean. Pressing a switch
// here must not reach a screen someone ELSE is watching in another room, so the bus is
// private to this page. But the page itself is fair game, and an earlier version of this
// comment got that wrong: THE BINDER IS A PANEL LIKE ANY OTHER AND THE SWITCH BEING BOUND
// CAN DRIVE IT. If you cannot operate the binder with the control you are binding, you do
// not actually know it works - you only know a log line appeared.
//
// So the binder registers a verb map for itself and joins the focus ring in front of the
// selected screen's panels. Next and Previous walk the binding rows; Primary select
// re-captures the highlighted row's control. The input bus configuring itself with itself.
//
// SAVING: this panel autosaves, and both exits flush. That was written down once as "NO
// SAVE BUTTON" full stop, which was wrong and Mike overturned it. The binder is the exact
// place an explicit save earns its keep: you spend an afternoon dialling in a switch, try
// six things you dislike, and want the state you had when you opened it back. Autosave has
// no revert point. So `commit: 'auto' | 'explicit'` is a per-surface DECLARATION (settings
// slice 2 onward), the binder is the strongest candidate for `explicit`, and the revert
// point is "how it was when I opened this" - never the shipped defaults.
//
// EVERY NUMBER HERE IS IN MILLISECONDS, which nobody thinks in. So capture measures the
// real hold and offers it back - "held 340ms, require 200?" - and the live strip names
// WHY a press was refused in plain words. A person tunes by watching.

import { createBus } from './bus.js';
import { createDefaultRegistry, VERBS, FOCUS_VERBS, MEDIA_VERBS, MASTER_VERBS, verbTopic,
         MODULE_VERBS, DIRECTION_ACTIONS, SYSTEM_ACTIONS, ROLE_CYCLE_ACTION, ROOM_HOLD_ACTION, ACTION_VERBS, CURSOR_ACTIONS, MENU_ACTIONS } from './actions.js';
import { SPEECH_ACTIONS, NEAR_MISS_ACTIONS } from './input_speech.js';
import { SUBTITLE_ACTIONS } from './subtitles.js';
import { createInputBus, normalizeBinding, GATES, ROLES, EDGES } from './input.js';
import { normalizeRecord, INPUTS_KEY, RECORD_VERSION,
  exportBindings, parseBindingsImport } from './input_runtime.js';
import { createVerbRouter } from './input_router.js';
import { attachKeyboard, DEFAULT_BINDINGS, KEYBOARD_DEVICE, KEY_SETS, keySetOf, withKeySet } from './input_keyboard.js';
import { attachPointer, pointerLabel, POINTER_DEVICE, TOUCH_DEVICE } from './input_pointer.js';
import { createGamepads, controlLabel, padDefaults, padName, isJoyCon } from './input_gamepad.js';
import { speak } from './voice.js';
import { confirmInPlace } from './ask_in_place.js';
import { getManifest } from './module.js';
import { BUTTON_WORDS } from './buttons_host.js';
// (2026-12-21) The Byte Button on a Dial (unit_host.js): eight more words a screen hears over the network, picked the same way.
import { BYTE_WORDS, BYTE_BUTTON_DEVICE, byteLabel } from './unit_host.js';

// (row 2.443, 2026-12-04) THE ACCOUNT'S NIMROD BUTTONS (a Core2, an AtomS3R, a Dial running firmware/dual_buttons) as a
// device on this page. Their words reach a SCREEN over the network (drive.js onDevice), not this page, so a press here
// cannot be captured: their three words are picked from a list instead. On a screen, kiosk.js sends a bound word
// through the input bus as a press of this device; an unbound word keeps doing what it does by itself
// (buttons_host.js). Which colour is which word is the device's own setting (Swap colours), so the list names words.
export const NIMROD_BUTTONS_DEVICE = 'buttons';
export const BUTTON_WORD_LABEL = Object.freeze({ yes: 'Yes', no: 'No', other: 'Other (both together)', problem: 'Problem (a joystick to the right)' });

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Re-exported so every existing importer keeps working; the definitions now live with the
// headless runtime that the kiosk also uses.
export { INPUTS_KEY, RECORD_VERSION } from './input_runtime.js';

// Mike's wording, and he is right that it carries weight: these words get said out loud
// in front of the person they describe. "Them only" and "patient" both put someone in
// the third person in their own room.
const GATE_LABEL = { both: 'Everyone', moderator: 'Moderator only', participant: 'Participant only' };
const ROLE_LABEL = { universal: 'Anyone', moderator: 'Moderator', participant: 'Participant' };
const EDGE_LABEL = { press: 'on press', release: 'on release' };

const VERB_LABEL = Object.fromEntries([...VERBS, ...FOCUS_VERBS, ...MEDIA_VERBS, ...ACTION_VERBS].map((v) => [v.id, v.label]));
const isFocusVerb = (verb) => FOCUS_VERBS.some((v) => v.id === verb);
const isMasterVerb = (verb) => MASTER_VERBS.includes(verb);

// This page, as a focus target. Not a module type — it never appears on a screen — so it
// is added to the router's map rather than to MODULE_VERBS, which stays the table of what
// real modules answer to.
export const BINDER_ID = 'binder';
const BINDER_TYPE = 'binder';
const BINDER_VERBS = {
  [BINDER_TYPE]: {
    next: 'binder/next',
    prev: 'binder/prev',
    select: 'binder/select',
    back: 'binder/back',
  },
};
const ROUTER_MAPS = { ...MODULE_VERBS, ...BINDER_VERBS };

// *** THE ACTIONS THAT ARE BINDABLE BUT WERE NOT PICKABLE (2026-09-30, second wiring pass). ***
// The screen's own controls (full screen, the menu, the bar, the screen picker), holding on a room
// object, answering the voice's "Did you mean that?" by switch, and the voice games' "play ..."
// routes were all registered actions - a binding to one fires - and none could be chosen here, so
// the only way to bind a switch to one was an import file. Now they are offered, AFTER the
// everyday list, in labelled groups. Argued, because the list's length is a real cost:
//   * FOR one flat list (as the everyday part is): nothing to learn, and this panel said "no
//     grouping" on purpose.
//   * FOR grouping, and it wins for these: nine more rows of mixed kinds in one flat list is harder
//     to scan than the same rows under four labels, and a group label is NOT a stop - a native
//     <select> steps options only, whether by arrow key or by a switch driving it - so the labels
//     cost a reader nothing and cost a switch walk nothing. The everyday part stays flat and first,
//     so the thing reached for most is where it was, and still what is offered.
//   * AGAINST hiding them behind a "More…" control: that is a second thing to find, for actions
//     Mike asked to be ADDED alongside the rest (row 2.28: "It's just in addition to them").
// Every action here is also registered on this page's own registry below, so a binding made here
// is live on the page's test bus, exactly as it will be on a screen.
const EXTRA_ACTION_GROUPS = [
  { label: 'The screen', actions: SYSTEM_ACTIONS.filter((a) => a.id !== ROLE_CYCLE_ACTION) },
  { label: 'Answering “Did you mean that?”', actions: NEAR_MISS_ACTIONS },
  { label: 'Voice games', actions: SPEECH_ACTIONS },
  // Row 2.47: scroll the subtitles back and return to the latest line - a switch can read back too.
  { label: 'Subtitles', actions: SUBTITLE_ACTIONS },
  { label: 'Room', actions: [ROOM_HOLD_ACTION] },
  // 2026-10-02 (Mike: brick breaker's "launch" and "stop", the menu's "close", the cursor by command):
  // registered in createDefaultRegistry, offered here so a switch can be bound to each.
  { label: 'Games and menus', actions: ACTION_VERBS.map((v) => ({ id: verbTopic(v.id), label: v.label })) },
  { label: 'The cursor', actions: CURSOR_ACTIONS },
  { label: 'A controller’s cross pad', actions: DIRECTION_ACTIONS },
  // 2026-10-02: the settings menu's tabs and "Switch module" (actions.js MENU_ACTIONS).
  { label: 'The settings menu', actions: MENU_ACTIONS },
];
export const EXTRA_ACTIONS = EXTRA_ACTION_GROUPS.flatMap((g) => g.actions);

// A measured hold turned into a threshold worth suggesting: comfortably under what they
// managed, rounded to something a person would type, never so low it is meaningless.
export function suggestHold(heldMs) {
  const target = Math.floor((heldMs * 0.7) / 50) * 50;
  return target >= 100 ? target : 0;
}

export function mountInputs(root, {
  profiles, user = null, makeUserState = null, initialProfileId = null,
  // *** "NOTHING ON THE DEVICES TAB SAYS WHOSE SETUP IS ON SCREEN." *** Mike, 2026-09-13
  // (Revision 9), looking at the live tab. `personId` was already being passed in from
  // `home.js` and silently dropped — nothing here destructured it. `personName` is the one
  // this file actually needs to render; `personId` is kept too since a future caller may need
  // it for something this pass does not.
  personId = null, personName = '',
  // Seams: the test drives the whole panel with no hardware and no server.
  makeInput = null, makeGamepads = null, makeRouter = null,
  attachKeys = attachKeyboard, attachPtr = attachPointer,
  // Injected so the test can assert what WOULD have been said without a speech engine,
  // and so a browser with no synthesis is simply quiet rather than broken.
  say = speak,
  saveDebounceMs = 350,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  // IN A PANEL (2026-12-03; modules/settings_pages.js): the screen's own keys walk this page, so this binder hears a
  // press ONLY while capturing (input.js `onlyWhileCapturing`), and its capture claims the press from the screen
  // (input.js `pressesClaimed`). Before, it heard nothing at all here, and binding by pressing worked only on the
  // settings page. The devices are still attached, so a key, a click, a switch on a gamepad can all be bound here.
  screenOwnsInput = false,
} = {}) {
  let list = [];
  let current = null;
  let screenModules = [];
  let state = null;
  let input = null;
  let router = null;
  let pads = null;
  let detach = [];
  let saveTimer = null;
  // *** RENAMED FROM `cursor` ON 2026-08-30. *** The word now means one thing in this
  // project — the pointer on screen, drawn by `cursor.js` — and this was the other meaning:
  // which ROW in a list a one-switch user has walked to. Two senses that never met in one
  // file, right up until something started driving a real pointer. See docs/glossary.md.
  let highlight = -1;              // which binding row the VERBS are pointed at
  // *** DEVICE-FIRST NAVIGATION, 2026-09-13 (Revision 9). *** Mike, looking at the live tab:
  // "you need to be able to control/see how each device is set up... add remove devices."
  // `null` is the "All devices" view — today's flat tables, unchanged, for anyone who prefers
  // them. Picking a chip narrows Devices to that one device's own card and Bindings to that
  // device's rows only, so "which device am I working on" has a literal answer on screen.
  let selectedDevice = null;
  let addingDevice = false;        // the "+ Add a device" form is open
  // *** A MOUSE/TOUCH CAPTURE'S RESOLUTION AND A NATIVE CLICK ARE THE SAME PHYSICAL
  // GESTURE, AND THE BROWSER FIRES BOTH. *** Found 2026-09-13, Mike: "every time I click
  // anywhere it deletes a row." A press-release with a mouse or a finger ALSO completes as
  // an ordinary `click` on whatever element the gesture physically landed on, a beat after
  // `up()` resolves the capture synchronously (input.js's `up()`). Before this flag, that
  // trailing click ran through the same delegated handler below UNGUARDED, so "press a
  // control" could double as "delete that row" or "remove that device" purely because the
  // capturing click happened to land on one. ONLY pointer/touch: a gamepad button or a
  // keyboard key generates no such trailing click of its own, and flagging those too was
  // caught, before shipping, swallowing the next deliberate mouse click a person makes
  // afterward (e.g. accepting the "Require 200ms" offer). Consumed by the very next click.
  let suppressNextClick = false;
  let binderOffs = [];
  let record = { v: RECORD_VERSION, gate: 'both', speak: false, splitPairs: false, bindings: [], devices: [] };

  const localBus = createBus();
  const actions = createDefaultRegistry();
  // The speech actions are the speech layer's (input_speech.js), not the default registry's - a
  // screen registers them where it attaches speech. This page offers them (EXTRA_ACTION_GROUPS), so
  // it registers them too, or a switch bound to one here would be refused as an unknown action.
  actions.registerAll([...NEAR_MISS_ACTIONS, ...SPEECH_ACTIONS, ...SUBTITLE_ACTIONS]);
  // home.js remounts a panel onto the SAME element, so listeners hung on `root` outlive
  // the panel that added them - one dead handler per visit to the tab.
  const listeners = new AbortController();
  const on = (type, fn) => root.addEventListener(type, fn, { signal: listeners.signal });

  root.innerHTML = `
    <div class="home">
      <div class="h-intro">
        <h1>Devices</h1>
        <p>Bind a switch, a button on a game controller, a key or a click to what someone needs to
          do. You bind the <em>action</em>, such as Primary select or Next. Whichever panel they are
          on decides what that action does. Set it up once. It follows you to every screen.</p>
      </div>
      <div data-body><p class="h-loading">Loading…</p></div>
    </div>`;

  const el = (sel) => root.querySelector(sel);

  // ---- persistence (per USER) --------------------------------------------------

  const payload = () => ({ ...record, v: RECORD_VERSION });

  function save() {
    if (!state) return;
    clearTimer(saveTimer);
    saveTimer = setTimer(() => { saveTimer = null; state.set({ [INPUTS_KEY]: payload() }); }, saveDebounceMs);
  }

  function flush() {
    if (saveTimer == null || !state) return;
    clearTimer(saveTimer);
    saveTimer = null;
    state.set({ [INPUTS_KEY]: payload() });
  }

  function push() {
    if (!input) return;
    pads?.setSplitPairs?.(record.splitPairs);
    // The connected controllers' ready-made buttons, as on a screen (input_runtime.js), so one can work this page too.
    input.setBindings([...record.bindings, ...(pads?.list() || []).flatMap((p) => padDefaults(p, record))]);
    input.setDevices(record.devices);
    input.setGate(record.gate);
  }

  // ---- the device bus ------------------------------------------------------------
  //
  // A DEVICE'S OWN ROW, so hold/debounce/lockout live on the SWITCH rather than being
  // retyped onto every binding made on it. `record.devices` holds only devices somebody has
  // actually set a default for; `knownDevices()` below is the bigger list — everything that
  // could show a row — because a device with nothing configured yet is still worth a row
  // showing "0 (none set)" and an easy way to change that.
  function deviceRecord(device) {
    return record.devices.find((d) => d.device === device) || null;
  }

  function editDevice(device, patch) {
    const existing = deviceRecord(device);
    const next = { ...(existing || { device, label: '', holdMs: 0, debounceMs: 0, lockoutMs: 0 }), ...patch };
    record.devices = [...record.devices.filter((d) => d.device !== device), next];
    push(); save();
  }

  // Every device worth showing a row for: everything already bound (so a switch mid-use
  // always has a row, configured or not), plus keyboard/mouse/touch (always available —
  // touch joins them 2026-09-12, since unlike a gamepad the browser never hides it behind a
  // "used at least once" gate, so there's nothing stopping it from being offered up front the
  // same way mouse always is), plus any gamepad currently plugged in. NOT everything ever
  // seen — a switch unplugged months ago and never bound to anything does not deserve a
  // permanent row.
  function knownDevices() {
    const set = new Map();
    const add = (device) => { if (device && !set.has(device)) set.set(device, true); };
    add(KEYBOARD_DEVICE); add(POINTER_DEVICE); add(TOUCH_DEVICE);
    (pads?.list() || []).forEach((p) => add(p.device));
    record.bindings.forEach((b) => add(b.device));
    (record.devices || []).forEach((d) => add(d.device));
    return [...set.keys()];
  }

  // ---- add / remove --------------------------------------------------------------
  //
  // *** "A DEVICE ROW CANNOT BE ADDED OR REMOVED." *** Mike, Revision 9. `knownDevices()`
  // above used to derive its list ENTIRELY from what already exists elsewhere (a fixed
  // constant, a plugged-in gamepad, an existing binding) — there was no way to create a row
  // before anything pointed at it, which is the whole point of adding one. The one-line fix
  // is the last clause just added above: a device that has been explicitly SAVED (via
  // `addDevice` below, before it is ever bound) now gets a row too.

  // The three permanent classes are never removable — they are not something somebody
  // "added," they are the machine's own keyboard/mouse/touchscreen, and there is always
  // exactly one row for each regardless of what is plugged in.
  function removableDevice(device) {
    return device !== KEYBOARD_DEVICE && device !== POINTER_DEVICE && device !== TOUCH_DEVICE;
  }

  function slugify(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'device';
  }

  // Classes a person can actually pre-create. Gamepad is deliberately absent: its id comes
  // from the hardware's own vendor/product string the first time it is pressed
  // (`input_gamepad.js`), so there is nothing honest to create ahead of that — the add flow
  // guides toward plugging it in instead, rather than inventing a placeholder id that could
  // never actually match what shows up.
  const ADDABLE_CLASSES = [
    { id: 'keyboard', label: 'A switch the computer sees as a keyboard key', prefix: 'keyboard' },
    { id: 'pointer', label: 'A switch the computer sees as a mouse click', prefix: 'pointer' },
    { id: 'touch', label: 'A touchscreen', prefix: 'pointer:touch' },
  ];

  // *** THE HONESTY LINE BELONGS IN THE ADD FLOW, NOT A FOOTNOTE. *** Mike, Revision 9: the
  // moment somebody adds a SECOND keyboard- or pointer-class device, say plainly that the
  // browser cannot tell it apart from the first, right where they are about to be misled —
  // not as a caveat they had to already know to go looking for. Keyboard/pointer/touch all
  // qualify: the fixed permanent row for that class already exists, so anything added here is
  // always at least the second of its kind. Confirmed on the input side 09-12 (`input.js`'s
  // own `deviceClass` comment; `input_pointer.js`'s header) — this is that finding placed
  // where a person is about to act on it, not just recorded in a commit.
  function addDeviceHonesty(classId) {
    if (classId === 'keyboard') {
      return 'A browser cannot tell 2 keyboards apart. This row lets you name a second '
        + 'switch and set its timing ahead of time. But for now, pressing it also does whatever '
        + 'is bound to the Keyboard row above.';
    }
    if (classId === 'pointer' || classId === 'touch') {
      return 'A browser cannot tell 2 ' + (classId === 'touch' ? 'touchscreens' : 'mice')
        + ' apart. This row lets you name a second one and set its timing ahead of time. '
        + 'But for now, using it also does whatever is bound to the ' + (classId === 'touch' ? 'Touch' : 'Mouse')
        + ' row above.';
    }
    return '';
  }

  function addDevice(classId, name) {
    const cls = ADDABLE_CLASSES.find((c) => c.id === classId);
    if (!cls || !name.trim()) return null;
    const id = `${cls.prefix}:${slugify(name)}-${Date.now().toString(36).slice(-4)}`;
    editDevice(id, { label: name.trim() });
    return id;
  }

  // (2026-11-30) Both questions here are asked IN PLACE (ask_in_place.js), not with the browser's confirm(): this tab
  // also sits in a panel on a screen (modules/settings_pages.js), where a switch or the Dial cannot reach that box.
  async function removeDevice(device, anchor) {
    if (!removableDevice(device)) return;
    const n = record.bindings.filter((b) => b.device === device).length;
    const label = deviceRecord(device)?.label || deviceName(device);
    if (!(await confirmInPlace(anchor, { yes: 'Yes, remove', lines: [`Remove ${label} and its ${n} binding${n === 1 ? '' : 's'}?`] }))) return;
    // *** DELETE WITH ITS BINDINGS, NOT ORPHANED. *** Mike, Revision 9, item 6: because
    // `knownDevices()` also derives rows from bindings, dropping only the device record would
    // bring the row straight back on the next render — and leave a control that still fires
    // from a device the person thought they had removed.
    record.devices = record.devices.filter((d) => d.device !== device);
    record.bindings = record.bindings.filter((b) => b.device !== device);
    if (selectedDevice === device) selectedDevice = null;
    push(); save();
    renderDevicePicker(); renderDevices(); renderBindings();
  }

  // *** THE WAY BACK FROM A BAD STATE MUST NOT BE "PASTE THIS JSON I HAND-BUILT FOR YOU." ***
  // Added 2026-09-13 after a real account's bindings were silently mangled by the
  // capture/click bug (now fixed): every row's control had been overwritten to whatever a
  // stray mouse click landed on, and the only way back in the moment was generating an
  // import file by hand and walking someone through pasting it. That is a support call, not
  // a feature. This is the same restore, as a button.
  async function resetToDefaults(anchor) {
    if (!(await confirmInPlace(anchor, { yes: 'Yes, put it all back', lines: ['Put every binding and device back to how a new setup starts?', 'This cannot be undone.'] }))) return;
    const fresh = normalizeRecord(null, DEFAULT_BINDINGS);
    record.bindings = fresh.bindings;
    record.devices = [];
    selectedDevice = null;
    push(); save();
    renderDevicePicker(); renderDevices(); renderBindings();
  }

  // ---- naming ------------------------------------------------------------------

  function deviceName(device) {
    if (device === KEYBOARD_DEVICE) return 'Keyboard';
    if (device === POINTER_DEVICE) return 'Mouse';
    // "Touch" rather than "iPad" — the device is whatever has a touchscreen (a phone, a
    // tablet, a touch monitor), and `pointerType` cannot say which one; naming it after one
    // product would be a guess this file has no way to back up.
    if (device === TOUCH_DEVICE) return 'Touch';
    if (device === NIMROD_BUTTONS_DEVICE) return 'Nimrod buttons';
    if (device === BYTE_BUTTON_DEVICE) return 'Byte Button';
    const pad = (pads?.list() || []).find((s) => s.device === device);
    return pad ? padName(pad) : device.startsWith('gamepad:057e') ? padName({ device }) : device;
  }

  function controlName(device, control) {
    if (device === KEYBOARD_DEVICE) return control.replace(/^key:/, '').toUpperCase();
    if (device === POINTER_DEVICE || device === TOUCH_DEVICE) return pointerLabel(control);
    if (device === NIMROD_BUTTONS_DEVICE) return BUTTON_WORD_LABEL[control] || control;
    if (device === BYTE_BUTTON_DEVICE) return `Button ${String(control).replace(/^b/, '')}`;
    const pad = (pads?.list() || []).find((s) => s.device === device);
    return controlLabel(control, { mapping: pad?.mapping || '', device });
  }

  // (row 2.780) A CONTROLLER'S OWN CARD: what its buttons already do, a switch for that, and for Joy-Cons, one each.
  const actionName = (id) => actions.get(id)?.label || id;
  function controllerHTML(device) {
    const pad = (pads?.list() || []).find((s) => s.device === device);
    if (!pad && !isJoyCon(device)) return '';
    const ready = pad ? padDefaults(pad, record) : [];
    const by = new Map();
    for (const b of ready) by.set(b.actionId, [...(by.get(b.actionId) || []), controlName(device, b.control)]);
    return `
      ${pad && pad.mapping === 'standard' ? `
        <label class="i-speak"><input type="checkbox" data-pad-ready${ready.length ? ' checked' : ''}> Use the ready-made buttons (beta)</label>
        ${ready.length ? `<ul class="h-hint">${[...by].map(([id, names]) =>
          `<li><b>${names.map(esc).join(', ')}</b>: ${esc(actionName(id))}</li>`).join('')}</ul>` : ''}
        <p class="h-hint">A button you bind yourself below does what you chose instead.</p>` : ''}
      ${pad && pad.mapping !== 'standard' ? `<p class="h-hint">This browser does not say which button is which on this
        controller, so its buttons do nothing until you bind them below. Chrome and Edge know the most controllers.</p>` : ''}
      ${isJoyCon(device) ? `
        <label class="i-speak"><input type="checkbox" data-split-pairs${record.splitPairs ? ' checked' : ''}> Two Joy-Cons are two
          controllers, one for each person (beta)</label>
        <p class="h-hint">Off, a left and a right one work together as one controller. On, hold each one sideways.</p>` : ''}`;
  }

  const verbOf = (actionId) => (String(actionId).startsWith('verb/') ? String(actionId).slice(5) : null);

  // ---- rendering ---------------------------------------------------------------

  function verbOptions(selected) {
    const one = (v) => `<option value="${verbTopic(v.id)}"${verbTopic(v.id) === selected ? ' selected' : ''}>${esc(v.label)}</option>`;
    const act = (a) => `<option value="${esc(a.id)}"${a.id === selected ? ' selected' : ''}>${esc(a.label)}</option>`;
    const group = (g) => `<optgroup label="${esc(g.label)}">${g.actions.map(act).join('')}</optgroup>`;
    // The media four ride after the focus pair (Mike, row 2.28: "Adding audio shouldn't take
    // away any other controls. It's just in addition to them."). The everyday list stays FLAT and
    // FIRST - it is what an OT reaches for, and Primary select is still what is offered - and the
    // actions added 2026-09-30 follow it in labelled groups (EXTRA_ACTION_GROUPS, argued there).
    return `${VERBS.map(one).join('')}${FOCUS_VERBS.map(one).join('')}${MEDIA_VERBS.map(one).join('')}` +
      `<option value="system/role-cycle"${selected === 'system/role-cycle' ? ' selected' : ''}>Cycle who may act</option>` +
      EXTRA_ACTION_GROUPS.map(group).join('');
  }

  // WHERE A BINDING ACTS (row 2.443): everywhere, or only while one kind of module is in front. Offered: the kinds on
  // the chosen screen, plus any kind a binding already names (so a row for a module not on this screen keeps its
  // choice). In that module it replaces the everywhere bindings on the same control (input.js activeFor).
  function moduleTitle(type) {
    try { return getManifest(type)?.title || type; } catch { return type; }
  }
  function whereOptions(selected) {
    const types = [...new Set([...screenModules.map((m) => m.type), ...record.bindings.map((b) => b.module)]
      .filter((t) => t && t !== BINDER_TYPE))];
    if (selected && !types.includes(selected)) types.push(selected);
    return `<option value=""${selected ? '' : ' selected'}>Everywhere</option>` + types.map((t) =>
      `<option value="${esc(t)}"${t === selected ? ' selected' : ''}>Only in ${esc(moduleTitle(t))}</option>`).join('');
  }

  function renderScreens() {
    const host = el('[data-who]');
    if (!host) return;
    host.innerHTML = list.length
      ? list.map((p) =>
        `<button class="h-chip${current && p.id === current.id ? ' on' : ''}" data-who-id="${esc(p.id)}">${esc(p.name)}</button>`).join('')
      : '<span class="h-none">No screens yet — make one on the Screens tab.</span>';
  }

  function renderFocus() {
    const host = el('[data-focus]');
    if (!host) return;
    const m = router?.focused();
    const reach = router?.reachable() || [];
    if (!m) {
      host.innerHTML = `<p class="h-none">Nothing on this screen answers to a control yet.
        A clock has nothing to press. Add photos, a video panel or a game on the Screens tab.</p>`;
      return;
    }
    const targets = router.targets();
    const answers = VERBS.filter((v) => targets[v.id]);
    const silent = VERBS.filter((v) => !targets[v.id]);
    const onBinder = m.id === BINDER_ID;
    root.querySelector('.home')?.classList.toggle('i-has-focus', onBinder);
    if (onBinder) {
      host.innerHTML = `
        <div class="i-focus">${reach.map((x) =>
          `<button class="h-chip${x.id === m.id ? ' on' : ''}" data-focus-id="${esc(x.id)}">${
            x.id === BINDER_ID ? 'This page' : esc(x.type)}</button>`).join('')}</div>
        <p class="h-hint"><b>This page</b> is the one picked. Your control now works the list of
          bindings on this page itself. <code>Next</code> and <code>Previous</code> move through the
          rows. <code>Primary select</code> lets you press a new control for the highlighted row.
          <code>${esc(VERB_LABEL['focus-next'])}</code> moves on to the screen.</p>`;
      return;
    }
    host.innerHTML = `
      <div class="i-focus">${reach.map((x) =>
        `<button class="h-chip${x.id === m.id ? ' on' : ''}" data-focus-id="${esc(x.id)}">${
          x.id === BINDER_ID ? 'This page' : esc(x.type)}</button>`).join('')}</div>
      <p class="h-hint"><b>${esc(m.type)}</b> answers:
        ${answers.map((v) => `<code>${esc(v.label)}</code>`).join(' ') || '<i>nothing</i>'}
        ${silent.length ? `<br>Does nothing here: ${silent.map((v) => esc(v.label)).join(', ')}.` : ''}</p>`;
  }

  // THE DEVICE BUS'S OWN PANEL. Devices are not first-class the way bindings are — this is
  // that fixed. Set a switch's hold/debounce/lockout ONCE here and every binding on it that
  // has not overridden its own uses it, immediately, everywhere that switch is bound —
  // instead of a caregiver retyping the same number into every row that switch appears in.
  // *** THE DEVICE PICKER — CHIPS AS THE WAY IN, PER MIKE'S RULING (Revision 9, item 3): ***
  // "build 2 as the navigation INTO 3." One row of chips: All devices, then one per known
  // device, then + Add a device. Picking one narrows both Devices and Bindings below to it.
  function renderDevicePicker() {
    const host = el('[data-device-picker]');
    if (!host) return;
    const known = knownDevices();
    const chip = (id, label, on) =>
      `<button class="h-chip${on ? ' on' : ''}" data-device-chip="${esc(id)}">${esc(label)}</button>`;
    host.innerHTML = `
      <div class="i-devchips" data-walk-section>
        ${chip('', 'All devices', selectedDevice === null)}
        ${known.map((d) => chip(d, deviceRecord(d)?.label || deviceName(d), selectedDevice === d)).join('')}
        <button class="h-chip i-add-device" data-add-device-toggle>+ Add a device</button>
      </div>
      ${addingDevice ? `
      <div class="i-adddev">
        <select data-adddev-class>${ADDABLE_CLASSES.map((c) =>
          `<option value="${c.id}">${esc(c.label)}</option>`).join('')}</select>
        <input type="text" data-adddev-name placeholder="What do you call it? For example, Tray switch">
        <button class="h-btn h-primary" data-adddev-save>Add</button>
        <p class="h-hint" data-adddev-honesty>${esc(addDeviceHonesty(ADDABLE_CLASSES[0].id))}</p>
        <!-- (2026-12-26) The Nimrod controllers (the Dial, the dual buttons) are set up over the USB cable on their own page,
             which until now was linked only from a small line under Bindings: somebody looking here could not find it. -->
        <p class="i-adddev-usb" data-adddev-usb>A Nimrod Dial or button? Plug it in by USB, then
          <a class="h-btn" href="/add_device.html">set it up over USB</a></p>
      </div>` : ''}
    `;
  }

  function renderDevices() {
    const host = el('[data-devices]');
    if (!host) return;
    const known = knownDevices();
    if (!known.length) {
      host.innerHTML = '<p class="h-hint">No controller seen yet — plug one in and press a '
        + 'button on it. Browsers hide a controller until it is used.</p>';
      return;
    }

    // *** ONE DEVICE'S OWN CARD, not a row in somebody else's table. *** Mike, Revision 9,
    // item 3: "selecting a device chip shows that device's own card: its label, its hold /
    // debounce / lockout, its bindings, and Remove."
    if (selectedDevice && known.includes(selectedDevice)) {
      const device = selectedDevice;
      const d = deviceRecord(device) || { label: '', holdMs: 0, debounceMs: 0, lockoutMs: 0 };
      const numField = (f, title) => `<label>${title}<input type="number" data-df="${f}"
        min="0" step="50" value="${d[f]}"></label>`;
      host.innerHTML = `
        <div class="i-devcard" data-device="${esc(device)}">
          <div class="h-card-head">
            <h3>${esc(deviceName(device))}</h3>
            ${removableDevice(device)
              ? '<button class="h-x" data-remove-device title="Remove this device">Remove</button>' : ''}
          </div>
          ${removableDevice(device) ? `<p class="h-hint">saved as <code>${esc(device)}</code></p>` : ''}
          <label>Label<input type="text" data-df="label" placeholder="${esc(deviceName(device))}"
            value="${esc(d.label)}"></label>
          <div class="i-devnums">
            ${numField('holdMs', 'Hold')}
            ${numField('debounceMs', 'Debounce')}
            ${numField('lockoutMs', 'Lockout')}
          </div>
          ${controllerHTML(device)}
        </div>`;
      return;
    }

    // "ALL DEVICES" — today's flat table, unchanged, for anyone who prefers it (chat's
    // suggestion, Revision 9 item 3: keep it reachable, not replaced).
    host.innerHTML = `
      <table class="i-tab">
        <thead><tr>
          <th>Device</th><th>Label</th>
          <th title="Every binding on this device uses this hold time, unless the binding sets its own">Hold</th>
          <th title="Every binding on this device uses this Debounce time, unless the binding sets its own">Debounce</th>
          <th title="Every binding on this device uses this Lockout time, unless the binding sets its own">Lockout</th>
          <th></th>
        </tr></thead>
        <tbody>${known.map((device) => {
          const d = deviceRecord(device) || { label: '', holdMs: 0, debounceMs: 0, lockoutMs: 0 };
          const numField = (f) => `<input type="number" data-df="${f}" min="0" step="50" value="${d[f]}">`;
          return `
          <tr data-device="${esc(device)}">
            <td>${esc(deviceName(device))}
              <span class="h-hint">${device === KEYBOARD_DEVICE || device === POINTER_DEVICE || device === TOUCH_DEVICE ? '' : `saved as <code>${esc(device)}</code>`}</span></td>
            <td><input type="text" data-df="label" placeholder="${esc(deviceName(device))}"
              value="${esc(d.label)}"></td>
            <td>${numField('holdMs')}</td>
            <td>${numField('debounceMs')}</td>
            <td>${numField('lockoutMs')}</td>
            <td>${removableDevice(device)
              ? `<button class="h-x" data-remove-device title="Remove">×</button>` : ''}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>`;
  }

  function renderExport() {
    const ta = el('[data-export-text]');
    if (ta) ta.value = JSON.stringify(exportBindings(record), null, 2);
  }

  function renderBindings() {
    renderKeySet();
    renderExport();   // every bindings change is a devices/gate change candidate too
    const host = el('[data-bindings]');
    if (!host) return;
    // *** DEVICE-FIRST: THE TABLE NARROWS TO WHAT'S SELECTED. *** A chip's whole job is to
    // answer "which device am I working on" — a table still showing every OTHER device's
    // bindings underneath it would answer that question and then immediately contradict it.
    const rows = selectedDevice
      ? record.bindings.filter((b) => b.device === selectedDevice)
      : record.bindings;

    // *** A FILTER MUST NEVER LOOK LIKE DATA LOSS. *** Mike, 2026-09-13, minutes after this
    // shipped: "selecting anything in the bindings section just deleted it and now the
    // bindings section is empty." Confirmed nothing was deleted — clicking a device with no
    // bindings on it correctly narrows to an empty table, exactly as designed — but nothing
    // on screen said "you're filtered" or offered a way back, so a correct empty view read
    // as catastrophe. This banner is the fix: visible whenever the filter is hiding
    // anything, names how much, and the way back is the same "All devices" chip, one click.
    const hidden = record.bindings.length - rows.length;
    const filterBanner = selectedDevice && hidden > 0
      ? `<p class="i-filter-banner">Showing only <b>${esc(deviceName(selectedDevice))}</b>. ${hidden} more
          binding${hidden === 1 ? '' : 's'} on other devices. They are not deleted, just not shown here.
          <button class="h-btn" data-device-chip="">Show all ${record.bindings.length}</button></p>`
      : '';

    if (!rows.length) {
      host.innerHTML = filterBanner + (selectedDevice
        ? `<p class="h-none">Nothing is bound to ${esc(deviceName(selectedDevice))} yet. Choose an action below, press “Press a control…”, then press the control.</p>`
        : '<p class="h-none">Nothing is bound yet. Choose an action below, press “Press a control…”, then press the control.</p>');
      return;
    }
    host.innerHTML = filterBanner + `
      <table class="i-tab">
        <thead><tr>
          <th>Does what</th><th>Control</th>
          <th title="Everywhere, or only while one kind of module is in front">Where</th><th>When</th>
          <th title="How long it must be held before it counts">Hold</th>
          <th title="Ignore a second press this soon after the last">Debounce</th>
          <th title="After it works, do not let it repeat for this long">Lockout</th>
          <!-- RENAMED FROM "Who", Revision 9 item 4 (chat's suggestion, both agreed): this
               column is ROLE (Anyone/Moderator/Participant) — who may act in a session, not a
               person picker. Sitting next to a question about per-person setups, "Who" read
               as one. Values untouched; Mike can revert this one word if he disagrees. -->
          <th>May act</th><th></th>
        </tr></thead>
        <tbody>${rows.map((b, i) => {
          // BLANK MEANS "USES THE DEVICE'S OWN SETTING" — the placeholder shows what that
          // currently resolves to, so leaving a field blank is a visible choice, not a
          // mystery zero. Typing a number here overrides this one binding only; clearing the
          // field back to empty (an empty string reaches `edit()` as 0 today via the existing
          // number-field coercion, so this is a display convenience, not yet a way to CLEAR an
          // override back to "inherit" from the table — see the Devices panel to change the
          // device itself instead).
          const dd = input?.deviceDefaults?.(b.device) || { holdMs: 0, debounceMs: 0, lockoutMs: 0 };
          // WHICH LEVEL A VALUE COMES FROM, SAID OUT LOUD — Mike, 2026-09-17: "every settings
          // row must show which level its value comes from," and it has to be testable, not
          // just inferable from a placeholder nobody reads as meaningful. `data-source` carries
          // the same two levels `effective()` in input.js already resolves through (binding,
          // else device) — nothing new is decided here, only shown.
          const numField = (f) => {
            const inherited = b[f] == null;
            const src = inherited
              ? `<span class="h-hint i-source" data-source="device">from device: ${dd[f]}</span>`
              : `<span class="h-hint i-source" data-source="binding">this binding's own</span>`;
            return `<input type="number" data-f="${f}" min="0" step="50"
              value="${b[f] == null ? '' : b[f]}" placeholder="${dd[f]}"><br>${src}`;
          };
          return `
          <tr data-bid="${esc(b.id)}"${i === highlight ? ' class="i-highlight"' : ''}>
            <td><select data-f="actionId">${verbOptions(b.actionId)}</select></td>
            <td>${b.device === NIMROD_BUTTONS_DEVICE || b.device === BYTE_BUTTON_DEVICE
              ? `<label class="i-word">${esc(deviceName(b.device))}: <select data-f="control">${(b.device === BYTE_BUTTON_DEVICE ? BYTE_WORDS : BUTTON_WORDS).map((w) =>
                  `<option value="${w}"${w === b.control ? ' selected' : ''}>${esc(controlName(b.device, w))}</option>`).join('')}</select></label>`
              : `<button class="h-btn i-ctl" data-repress title="Press a different control">
                  ${esc(deviceName(b.device))}: ${esc(controlName(b.device, b.control))}</button>`}</td>
            <td><select data-f="module">${whereOptions(b.module || '')}</select></td>
            <td><select data-f="edge">${EDGES.map((e) =>
              `<option value="${e}"${e === b.edge ? ' selected' : ''}>${EDGE_LABEL[e]}</option>`).join('')}</select></td>
            <td>${numField('holdMs')}</td>
            <td>${numField('debounceMs')}</td>
            <td>${numField('lockoutMs')}</td>
            <td><select data-f="role">${ROLES.map((r) =>
              `<option value="${r}"${r === b.role ? ' selected' : ''}>${ROLE_LABEL[r]}</option>`).join('')}</select></td>
            <td><button class="h-x" data-del title="Remove">×</button></td>
          </tr>`;
        }).join('')}</tbody>
      </table>
      <p class="h-hint">A blank Hold, Debounce or Lockout box uses that switch's own setting. See
        <b>Devices</b> above to set it once for every binding on that switch. Then you do not have
        to type it into each row.</p>`;
  }

  // (row 2.843) WHAT TYPES THESE KEYS. A browser cannot tell a switch box from a keyboard, so it is asked, here where the
  // devices are. Shown for All devices and for the Keyboard, which is what such a box arrives as.
  function renderKeySet() {
    const host = el('[data-key-set]');
    if (!host) return;
    host.hidden = !!selectedDevice && selectedDevice !== KEYBOARD_DEVICE;
    const now = keySetOf(record.bindings);
    host.innerHTML = `
      <h3>What sends Space and Enter? (beta)</h3>
      <p class="h-hint">Many switch boxes type Space and Enter, and a browser cannot tell them from a keyboard. Pick what you have.</p>
      <div class="i-devchips" data-walk-section>${KEY_SETS.map((s) =>
        `<button class="h-chip${s.id === now ? ' on' : ''}" data-key-set-id="${s.id}" aria-pressed="${s.id === now}">${esc(s.label)}</button>`).join('')}</div>
      <p class="h-hint">${now === 'keyboard'
        ? 'Now: Space is Pause or play, and Next while Step through is on. Enter chooses.'
        : now ? 'Step through is on for this person’s screens, unless they chose Point and click.'
          : 'Now: your own choice for Space or Enter, listed under Bindings.'}
        To use any other key, press it under Bindings.</p>`;
  }

  function renderGate() {
    const host = el('[data-gate]');
    if (!host) return;
    // Disabled, not removed: shows the shape of what is coming rather than an empty box,
    // and nothing has to change here again when the people tab makes it real — just this
    // `disabled` attribute (and the card's greyed-out styling) comes off.
    host.innerHTML = GATES.map((g) =>
      `<button class="h-btn${g === record.gate ? ' h-primary' : ''}" data-gate="${g}" disabled>${GATE_LABEL[g]}</button>`).join('');
    const sp = el('[data-speak]');
    if (sp) sp.checked = !!record.speak;
  }

  function body() {
    el('[data-body]').innerHTML = `
      <!-- "SAY WHOSE IT IS." Mike, Revision 9, 2026-09-13: unconditional — build regardless
           of how the rest of this tab's redesign is ruled on. Every device and binding below
           is per PERSON, and until this line existed nothing on the page said which one. -->
      <p class="i-whose">${personName
        ? `Setting up for <b>${esc(personName)}</b>`
        : 'Setting up for <b>no one in particular</b> — choose a person above to save this to them'}</p>

      <div class="h-card i-gate-pending">
        <div class="h-card-head"><h2>Who may act right now</h2></div>
        <!-- GREYED OUT, 2026-09-12 — Mike's own instruction, reading this tab: this is about
             which PERSON may act, and that question does not have an honest answer until the
             people tab (cross-account calls/communication/permissions — see
             connections_design.md, groups_and_permissions_v1.csv, session_model_and_people.md
             in docs/from_chat/) exists to say who the other person even is. The underlying
             gate mechanism (GATES, record.gate, gatePermits) is untouched — only this settings
             card is disabled, so nothing here regresses when the people tab lands; it just
             stops offering a control that currently has nobody real behind it. -->
        <p class="h-hint">Coming with the people tab.</p>
        <div class="i-gate" data-gate aria-disabled="true"></div>
      </div>

      <div class="h-card">
        <div class="h-card-head"><h2>Say what I press</h2></div>
        <p class="h-hint">Says the control and what it now does out loud each time you bind one. For
          anyone setting this up who cannot watch the screen.</p>
        <label class="i-speak"><input type="checkbox" data-speak> Speak it</label>
      </div>

      <div class="h-card">
        <div class="h-card-head"><h2>Devices</h2><span class="h-hint">set a switch's timing once,
          for every binding on it</span></div>
        <div data-device-picker></div>
        <div data-key-set></div>
        <div class="i-devs" data-devices></div>
      </div>

      <div class="h-card">
        <div class="h-card-head"><h2>Bindings</h2><span class="h-hint">shared by every screen</span></div>
        <div data-bindings></div>
        <div class="i-add">
          <select data-new-action>${verbOptions(verbTopic('select'))}</select>
          <button class="h-btn h-primary" data-add>Press a control…</button>
          <span class="h-hint" data-addmsg></span>
        </div>
        <!-- (row 2.443) A Nimrod button's press goes to a screen, not to this page, so it is picked, not pressed. -->
        <div class="i-add i-add-word">
          <label>or a Nimrod button: <select data-new-word><optgroup label="Nimrod buttons">${BUTTON_WORDS.map((w) =>
            `<option value="${w}">${esc(BUTTON_WORD_LABEL[w])}</option>`).join('')}</optgroup>
            <optgroup label="Byte Button (on a Dial)">${BYTE_WORDS.map((w) =>
            `<option value="${BYTE_BUTTON_DEVICE}:${w}">${esc(byteLabel(w))}</option>`).join('')}</optgroup></select></label>
          <button class="h-btn" data-add-word>Bind this button</button>
          <a class="h-hint" href="/add_device.html">Add a Nimrod button</a>
        </div>
        <p class="h-hint">A Nimrod button you bind here does what you choose instead of what it does by itself.
          Set Where to one module, and it does that only there.</p>
        <!-- "RESET TO DEFAULTS" as a real button, not a paste-JSON workaround. Added
             2026-09-13 after a real account's bindings were silently mangled by the
             capture/click bug (now fixed) — the only way back was hand-building an import
             file. That should never be the only way back from a bad state this panel itself
             can cause. -->
        <p class="i-reset-row"><button class="h-btn" data-reset-defaults>Go back to how a new setup starts…</button>
          <span class="h-hint">Replaces every binding and device above with what a brand-new setup
            gets. For undoing a setup that went wrong, not for everyday use.</span></p>
      </div>

      <div class="h-card">
        <div class="h-card-head"><h2>Hand this setup to someone else</h2></div>
        <p class="h-hint">A small piece of text. It holds only what you changed from how a new setup
          starts. Copy it to give someone your setup. Paste one in to use theirs. Pressing Use this
          setup replaces the bindings and devices above. Nothing else on the account changes.</p>
        <textarea data-export-text readonly rows="4" style="width:100%;font:12px/1.4 ui-monospace,Menlo,Consolas,monospace"></textarea>
        <div class="i-add">
          <button class="h-btn" data-export-copy>Copy</button>
          <span class="h-hint" data-export-msg></span>
        </div>
        <textarea data-import-text rows="4" placeholder="Paste a setup someone gave you…"
          style="width:100%;font:12px/1.4 ui-monospace,Menlo,Consolas,monospace;margin-top:8px"></textarea>
        <div class="i-add">
          <button class="h-btn h-primary" data-import-go>Use this setup</button>
          <span class="h-hint" data-import-msg></span>
        </div>
      </div>

      <div class="h-card">
        <div class="h-card-head"><h2>Try it on a screen</h2></div>
        <p class="h-hint">An action goes to whichever panel is picked. Choose the screen. Then move
          from panel to panel the way they will: with a switch, not a mouse.</p>
        <div class="h-who" data-who></div>
        <div data-focus></div>
        <div class="i-log" data-log><span class="h-none">Press something.</span></div>
      </div>`;
    renderGate();
    renderDevicePicker();
    renderDevices();
    renderBindings();
    renderScreens();
    renderFocus();
  }

  // ---- the live strip ----------------------------------------------------------

  const REASON_TEXT = {
    unbound: 'nothing is bound to that control',
    'role-gated': 'blocked — not their turn right now',
    'unknown-action': 'bound to something that no longer exists',
    debounce: 'too soon after the last press (debounce)',
    lockout: 'too soon to repeat (lockout)',
    'too-short': 'let go too early for the hold time',
    'auto-release': 'never released — released automatically',
  };

  const lines = [];
  function onActivation(rec) {
    const host = el('[data-log]');
    if (!host) return;
    const verb = verbOf(rec.actionId);
    const label = verb ? (VERB_LABEL[verb] || verb) : (actions.get(rec.actionId)?.label || rec.actionId || '—');

    let what;
    if (!rec.accepted) {
      what = REASON_TEXT[rec.reason] || rec.reason;
    } else if (verb && isFocusVerb(verb)) {
      what = `moved to ${router?.focused()?.type || 'nothing'}`;
    } else if (verb && isMasterVerb(verb)) {
      // Louder/quieter move the whole screen's volume, whatever has focus - so this is not the
      // "panel has nothing for that" case below, and saying so would be wrong.
      what = 'the whole screen’s volume';
    } else if (verb) {
      const target = router?.targets()[verb];
      const panel = router?.focused()?.type;
      // Accepted by the bus, but the focused panel has no meaning for it. This is the
      // most confusing outcome in the whole feature — the switch worked and nothing
      // happened — so it is said out loud instead of looking like silence.
      what = target ? `→ ${panel} (${target.topic})` : `${panel || 'no panel'} has nothing for that`;
    } else {
      what = 'went through';
    }

    lines.unshift(`<div class="${rec.accepted ? 'i-ok' : 'i-no'}">
      <b>${esc(deviceName(rec.device))}: ${esc(controlName(rec.device, rec.control))}</b>
      → ${esc(label)} · ${esc(what)}${rec.heldMs ? ` · held ${rec.heldMs}ms` : ''}</div>`);
    lines.length = Math.min(lines.length, 40);
    host.innerHTML = lines.join('');
    if (verb && isFocusVerb(verb)) renderFocus();
  }

  // ---- driving the binder with the control being bound --------------------------

  // *** THE SWITCH WALKS THE SAME ROWS THE TABLE ACTUALLY SHOWS. *** Introduced 2026-09-13
  // alongside the device filter: `highlight` used to index `record.bindings` directly, which
  // was always exactly what was on screen because nothing ever hid a row. Once a device chip
  // can narrow the table, that stops being true — a one-switch user scanning past the end of
  // a filtered list must never land on a row that isn't there, which is a dead cursor with no
  // way to see why. Everything below walks THIS list, never the raw record.
  function visibleBindings() {
    return selectedDevice ? record.bindings.filter((b) => b.device === selectedDevice) : record.bindings;
  }

  function moveHighlight(delta) {
    const rows = visibleBindings();
    const n = rows.length;
    if (!n) { highlight = -1; return; }
    // Wraps, because with one switch there is only one direction and a dead end at the
    // bottom of the list means reaching for a mouse.
    highlight = highlight < 0 ? (delta > 0 ? 0 : n - 1) : (highlight + delta + n) % n;
    renderBindings();
    el(`[data-bid="${CSS.escape(rows[highlight].id)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }

  function selectHighlight() {
    const b = visibleBindings()[highlight];
    if (!b) { moveHighlight(1); return; }
    // Re-press the highlighted row. Note what happens next and why it is right: capture
    // blocks every binding, so the very control that just triggered this is now the one
    // being captured. That IS the gesture - "this row, that control" - and capture's
    // timeout is the way out if the person changes their mind, since their switch cannot
    // cancel it while capture owns the bus.
    capture(({ device, control, heldMs }) => {
      edit(b.id, { device, control });
      // The re-press may have landed on a device nothing has ever bound before — the chip
      // row and the flat table both derive their list from record.bindings, so both need
      // telling, not just the table this row lives in.
      renderDevicePicker(); renderDevices(); renderBindings();
      confirmBound(b.id, device, control, heldMs);
    });
  }

  function clearHighlight() {
    highlight = -1;
    renderBindings();
  }

  // ---- capture -----------------------------------------------------------------

  // CAPTURE ALWAYS CONFIRMS. It used to clear the message on success and then leave it
  // blank unless the hold was long enough to be worth suggesting a threshold for — so a
  // quick tap, which is most of them, bound the control and said NOTHING. The row changed
  // somewhere in a dense table and that was the entire feedback. Mike's words: "it's not
  // very obvious that a setting was ever made."
  //
  // Silence is the worst possible answer here, because the person doing this often cannot
  // see the table and the whole question they are asking is "did that work?".
  // Set only while the left-click warning below is showing — the proceed callback a
  // "Bind it anyway" press should run. A fresh capture always clears it: whatever the
  // last warning was waiting on is void the moment a new press-and-pick starts.
  let pendingDangerousBind = null;

  // Bare left click, unqualified — the one control every mouse and touch device shares,
  // and the one `input_pointer.js`'s own onDown cannot tell apart from a real switch that
  // merely PRESENTS as a mouse (see that file's header). Bind anything to it and every
  // ordinary click anywhere under a module — trivia's answer buttons, YouTube's settings
  // fields — gets intercepted as a generic switch press instead of reaching what it
  // actually landed on. Found 2026-09-27 live on the deployed kiosk (Mike: "Mouse over
  // buttons doesn't work on trivia now... clicking in the module clicks the selected box,
  // not the one you're actually clicking on"), the same mechanism as an earlier incident
  // (commit f92f744, 2026-09-20) that was only ever cleaned from the local dev database,
  // never the live account.
  const isBareLeftClick = (device, control) => device === POINTER_DEVICE && control === 'button:0';

  function capture(onPicked) {
    const msg = el('[data-addmsg]');
    const say = (t) => { if (msg) msg.textContent = t; };
    pendingDangerousBind = null;
    say('press the control now…');
    input.beginCapture({
      onCandidate: ({ device, control }) => say(`${deviceName(device)}: ${controlName(device, control)} — now let go`),
      onDone: ({ device, control, heldMs }) => {
        // ONLY pointer/touch: a mouse or finger press-release is the one gesture the
        // browser ALWAYS also dispatches as a native `click` on whatever it landed on,
        // a beat after this handler runs. A gamepad button or a keyboard key generates
        // no such event on its own — flagging it here would swallow the very next
        // deliberate click a person makes with their actual mouse (e.g. "Require Xms"),
        // which is a real regression this was caught doing before shipping.
        if (device === POINTER_DEVICE || device === TOUCH_DEVICE) suppressNextClick = true;
        // Warn BEFORE the binding is made, not after: once it exists, the very next
        // ordinary click this page sees IS the hijack this is warning about, and by then
        // it is too late to ask calmly. Nothing commits unless "Bind it anyway" is
        // pressed — saying nothing just leaves the old binding (or no binding at all)
        // in place, the same safe-by-inaction shape every other unanswered prompt here
        // already has.
        if (isBareLeftClick(device, control)) {
          warnBareLeftClick(() => onPicked({ device, control, heldMs }));
          return;
        }
        onPicked({ device, control, heldMs });
      },
      onTimeout: () => say('nothing pressed — try again'),
    });
  }

  // Mike's own approved wording (2026-09-28), unchanged: say exactly what it does, not a
  // generic "are you sure?". A dismissible warning, not a blocked screen — declining just
  // means the press is dropped, matching capture()'s own onTimeout ("nothing pressed").
  function warnBareLeftClick(proceed) {
    const msg = el('[data-addmsg]');
    if (!msg) { proceed(); return; }
    pendingDangerousBind = proceed;
    msg.innerHTML = `<b>Wait —</b> this makes left-click confirm whatever's highlighted, `
      + `everywhere, instead of clicking what you point at. `
      + `<button class="h-btn" data-bindanyway>Bind it anyway</button> `
      + `<button class="h-btn" data-canceldanger>Never mind</button>`;
  }

  // Said after every capture, hold offer or not. `bid` names the row so the confirmation
  // can repeat what the control now MEANS — "Left click → Next" is the fact being
  // checked; "Left click" alone only proves the press was heard.
  function confirmBound(bid, device, control, heldMs) {
    const msg = el('[data-addmsg]');
    if (!msg) return;
    const b = record.bindings.find((x) => x.id === bid);
    const verb = b ? verbOf(b.actionId) : '';
    const meaning = verb ? (VERB_LABEL[verb] || verb) : (actions.get(b?.actionId)?.label || '');
    const what = `${deviceName(device)}: ${controlName(device, control)}${meaning ? ` → ${meaning}` : ''}`;
    const suggested = suggestHold(heldMs);
    msg.innerHTML = `<b>Bound.</b> ${esc(what)}`
      + (heldMs ? ` · held ${heldMs}ms` : '')
      + (suggested
        ? ` <button class="h-btn" data-usehold="${esc(bid)}" data-ms="${suggested}">Require ${suggested}ms</button>`
        : '');
    speakPress(what);
    // And a flash on the row itself, because someone watching the TABLE rather than the
    // message line needs to be told too, and an animation is the only thing that draws an
    // eye to one row of many.
    const row = el(`[data-bid="${CSS.escape(bid)}"]`);
    if (row) {
      row.classList.remove('i-just-bound');
      void row.offsetWidth;                       // restart the animation, not queue it
      row.classList.add('i-just-bound');
    }
  }

  // SPEAK WHAT YOU PRESSED — the input bus feeding the output bus, which is the point of
  // having built both. Off by default and remembered per person: a clinician in a shared
  // room does not want a laptop announcing every press, and someone who cannot see the
  // screen needs exactly that. `voice.js` is best-effort everywhere else too, so a browser
  // with no speech simply stays quiet rather than erroring.
  function speakPress(text) {
    if (!record.speak) return;
    // speak() already cancels anything in flight, which is what we want: the last press
    // is the one worth hearing, not a queue of them.
    try { say(text); } catch (e) { console.error('inputs: speak', e); }
  }

  // ---- wiring ------------------------------------------------------------------

  function edit(bid, patch) {
    const b = record.bindings.find((x) => x.id === bid);
    if (!b) return;
    Object.assign(b, patch);
    // A shipped row somebody pointed elsewhere is theirs now (input.js `own`).
    if (('actionId' in patch || 'control' in patch) && String(b.id).startsWith('default/')) b.own = true;
    push();
    save();
    renderKeySet();
  }

  on('click', (e) => {
    // The click trailing a just-resolved capture belongs to the physical press that
    // completed it, not to whatever it happened to land on. See the flag's own comment.
    if (suppressNextClick) { suppressNextClick = false; return; }

    const who = e.target.closest('[data-who-id]');
    if (who) { select(who.dataset.whoId); return; }

    const foc = e.target.closest('[data-focus-id]');
    if (foc) { router?.setFocus(foc.dataset.focusId); renderFocus(); return; }

    const devChip = e.target.closest('[data-device-chip]');
    if (devChip) {
      selectedDevice = devChip.dataset.deviceChip || null;   // '' -> null -> "All devices"
      addingDevice = false;
      highlight = -1;   // last position belonged to the old view's row order
      renderDevicePicker(); renderDevices(); renderBindings();
      return;
    }

    if (e.target.closest('[data-add-device-toggle]')) {
      addingDevice = !addingDevice;
      renderDevicePicker();
      return;
    }

    const removeDev = e.target.closest('[data-remove-device]');
    if (removeDev) {
      const device = removeDev.closest('[data-device]')?.dataset.device;
      if (device) removeDevice(device, removeDev);
      return;
    }

    const keySet = e.target.closest('[data-key-set-id]');
    if (keySet) {
      const id = keySet.dataset.keySetId;
      record.bindings = withKeySet(record.bindings, id).map((b, i) => normalizeBinding(b, `b${i + 1}`));
      push(); save();
      renderDevices(); renderBindings();
      el(`[data-key-set-id="${id}"]`)?.focus();     // redrawn under them: keep their place
      return;
    }

    const resetB = e.target.closest('[data-reset-defaults]');
    if (resetB) { resetToDefaults(resetB); return; }

    const addDevSave = e.target.closest('[data-adddev-save]');
    if (addDevSave) {
      const cls = el('[data-adddev-class]')?.value;
      const name = el('[data-adddev-name]')?.value || '';
      const id = addDevice(cls, name);
      if (id) {
        selectedDevice = id;
        addingDevice = false;
        renderDevicePicker(); renderDevices(); renderBindings();
      }
      return;
    }

    const gate = e.target.closest('[data-gate]');
    if (gate && gate.dataset.gate) {
      record.gate = gate.dataset.gate;
      push(); save(); renderGate(); renderExport();
      return;
    }

    const exportCopy = e.target.closest('[data-export-copy]');
    if (exportCopy) {
      const ta = el('[data-export-text]');
      const msg = el('[data-export-msg]');
      ta?.select();
      navigator.clipboard?.writeText(ta?.value || '')
        .then(() => { if (msg) msg.textContent = 'Copied.'; })
        .catch(() => { if (msg) msg.textContent = 'Could not copy — select the text and copy it by hand.'; });
      return;
    }

    const importGo = e.target.closest('[data-import-go]');
    if (importGo) {
      const ta = el('[data-import-text]');
      const msg = el('[data-import-msg]');
      try {
        const next = parseBindingsImport(ta?.value || '');
        // A FULL REPLACE, not a merge — "hand someone your setup" means they now HAVE that
        // setup, the same way opening someone else's saved profile would, not a blend of
        // theirs and whatever was already here.
        record.bindings = next.bindings;
        record.devices = next.devices;
        record.gate = next.gate;
        record.splitPairs = next.splitPairs;
        selectedDevice = null;   // whatever was picked may not exist in the imported setup
        push(); save(); renderGate(); renderDevicePicker(); renderDevices(); renderBindings();
        if (ta) ta.value = '';
        if (msg) msg.textContent = `Now using ${next.bindings.length} binding${next.bindings.length === 1 ? '' : 's'}`
          + (next.devices.length ? ` and ${next.devices.length} device${next.devices.length === 1 ? '' : 's'}.` : '.');
      } catch (err) {
        if (msg) msg.textContent = `That setup could not be used: ${err.message}`;
      }
      return;
    }

    const del = e.target.closest('[data-del]');
    if (del) {
      record.bindings = record.bindings.filter((b) => b.id !== del.closest('[data-bid]').dataset.bid);
      push(); save();
      // Deleting a binding can take a device's only mention with it — if that device has no
      // saved settings of its own and isn't one of the three fixed classes, it drops out of
      // knownDevices() entirely, and a filter pointed at it would otherwise show a ghost card.
      if (selectedDevice && !knownDevices().includes(selectedDevice)) selectedDevice = null;
      renderDevicePicker(); renderDevices(); renderBindings();
      return;
    }

    const repress = e.target.closest('[data-repress]');
    if (repress) {
      const bid = repress.closest('[data-bid]').dataset.bid;
      highlight = visibleBindings().findIndex((b) => b.id === bid);   // mouse and switch agree
      capture(({ device, control, heldMs }) => {
        edit(bid, { device, control });
        renderDevicePicker(); renderDevices(); renderBindings();
        confirmBound(bid, device, control, heldMs);
      });
      return;
    }

    const useHold = e.target.closest('[data-usehold]');
    if (useHold) {
      edit(useHold.dataset.usehold, { holdMs: Number(useHold.dataset.ms) });
      renderBindings();
      el('[data-addmsg]').textContent = '';
      return;
    }

    if (e.target.closest('[data-bindanyway]')) {
      const proceed = pendingDangerousBind;
      pendingDangerousBind = null;
      proceed?.();
      return;
    }

    if (e.target.closest('[data-canceldanger]')) {
      pendingDangerousBind = null;
      const msg = el('[data-addmsg]');
      if (msg) msg.textContent = '';
      return;
    }

    if (e.target.closest('[data-add-word]')) {
      const actionId = el('[data-new-action]').value;
      const picked = String(el('[data-new-word]')?.value || '');
      // A Byte Button's value is "bytebutton:b3"; a Nimrod button's is the bare word, as it always was.
      const device = picked.startsWith(`${BYTE_BUTTON_DEVICE}:`) ? BYTE_BUTTON_DEVICE : NIMROD_BUTTONS_DEVICE;
      const control = device === BYTE_BUTTON_DEVICE ? picked.slice(BYTE_BUTTON_DEVICE.length + 1) : picked;
      if (!(device === BYTE_BUTTON_DEVICE ? BYTE_WORDS : BUTTON_WORDS).includes(control)) return;
      const id = `b${record.bindings.length + 1}-${device}-${control}-${Date.now().toString(36).slice(-4)}`;
      record.bindings.push(normalizeBinding({ id, actionId, device, control }));
      push(); save();
      renderDevicePicker(); renderDevices(); renderBindings();
      confirmBound(id, device, control, 0);
      return;
    }

    if (e.target.closest('[data-add]')) {
      const actionId = el('[data-new-action]').value;
      capture(({ device, control, heldMs }) => {
        const id = `b${record.bindings.length + 1}-${device}-${control}`.replace(/[^a-zA-Z0-9:#+_-]/g, '_');
        record.bindings.push(normalizeBinding({ id, actionId, device, control }));
        push(); save();
        // A press CAN be the first thing ever bound on a device nobody has touched before —
        // the chip row and flat table both read record.bindings, so a device-only render
        // would leave the newly-created row invisible until something unrelated refreshed it.
        renderDevicePicker(); renderDevices(); renderBindings();
        confirmBound(id, device, control, heldMs);
      });
    }
  });

  on('change', (e) => {
    const padReady = e.target.closest('[data-pad-ready]');
    if (padReady) {
      editDevice(padReady.closest('[data-device]').dataset.device, { ready: padReady.checked });
      renderDevices();
      return;
    }
    const halves = e.target.closest('[data-split-pairs]');
    if (halves) {
      record.splitPairs = halves.checked;
      push(); save();
      pads?.poll();                  // the pair becomes its halves (or one again) now, not at the next press
      if (!(pads?.list() || []).some((p) => p.device === selectedDevice)) {
        selectedDevice = (pads?.list() || []).find((p) => isJoyCon(p.device))?.device || selectedDevice;
      }
      renderDevicePicker(); renderDevices(); renderBindings();
      return;
    }
    const sp = e.target.closest('[data-speak]');
    if (sp) { record.speak = sp.checked; save(); if (sp.checked) speakPress('Speaking is on'); return; }

    const addClass = e.target.closest('[data-adddev-class]');
    if (addClass) {
      const hint = el('[data-adddev-honesty]');
      if (hint) hint.textContent = addDeviceHonesty(addClass.value);
      return;
    }

    const devField = e.target.closest('[data-df]');
    if (devField) {
      const device = devField.closest('[data-device]').dataset.device;
      const key = devField.dataset.df;
      // A device has no tier above it to inherit from, so unlike a binding's fields, blank
      // here just means zero -- there is nothing left to fall back to.
      const value = devField.type === 'number' ? Math.max(0, Number(devField.value) || 0) : devField.value;
      editDevice(device, { [key]: value });
      // A label edit changes the chip's own text, and any binding on this device shows its
      // placeholders from the same record — both need telling, not just the bindings table.
      renderDevicePicker();
      renderBindings();   // placeholders on any binding using this device just changed
      return;
    }

    const field = e.target.closest('[data-f]');
    if (!field) return;
    const bid = field.closest('[data-bid]').dataset.bid;
    const key = field.dataset.f;
    // EMPTY MEANS INHERIT FROM THE DEVICE, not zero -- only for the three conditioning
    // fields, which are the only ones that have a device to fall back to. Every other
    // `data-f` field (actionId, edge, role) is untouched by this.
    const inheritable = key === 'holdMs' || key === 'debounceMs' || key === 'lockoutMs';
    const value = field.type !== 'number' ? field.value
      : (inheritable && field.value.trim() === '') ? null
      : Math.max(0, Number(field.value) || 0);
    edit(bid, { [key]: value });
    // Deliberately NOT re-rendering: the control already shows its own new value, and
    // rebuilding the table under someone mid-edit throws away their focus and their place.
    if (field.type === 'number') field.value = value == null ? '' : String(value);
    // The "which level" badge next to a conditioning field would otherwise go stale the
    // instant someone types — still reading "from device" after the field just became this
    // binding's own override, exactly the "blank looks like a mystery zero" confusion this
    // badge exists to prevent. Updated in place, same reason the table itself is not rebuilt.
    if (inheritable) {
      const badge = field.parentElement?.querySelector('.i-source');
      if (badge) {
        const b = record.bindings.find((x) => x.id === bid);
        const dd = input?.deviceDefaults?.(b?.device) || { holdMs: 0, debounceMs: 0, lockoutMs: 0 };
        if (value == null) {
          badge.dataset.source = 'device';
          badge.textContent = `from device: ${dd[key]}`;
        } else {
          badge.dataset.source = 'binding';
          badge.textContent = "this binding's own";
        }
      }
    }
  });

  // ---- lifecycle ---------------------------------------------------------------

  function teardown() {
    flush();
    binderOffs.forEach((off) => off());
    binderOffs = [];
    highlight = -1;
    detach.forEach((off) => off());
    detach = [];
    if (router) { router.destroy(); router = null; }
    if (pads) { pads.destroy(); pads = null; }
    if (input) { input.destroy(); input = null; }
    if (state) { state.destroy(); state = null; }
    lines.length = 0;
  }

  // Choosing a screen changes only what the verbs RESOLVE to. The bindings are the
  // person's and do not move.
  async function select(pid) {
    const p = list.find((x) => x.id === pid);
    if (!p) return;
    current = p;
    try {
      const full = await profiles.get(pid);
      screenModules = [...(full.modules || [])].sort((a, b) => (a.position || 0) - (b.position || 0));
    } catch (err) {
      console.error('could not read the screen', err);
      screenModules = [];
    }
    renderScreens();
    renderFocus();
  }

  async function refresh() {
    state = makeUserState(INPUTS_KEY);
    await state.load().catch(() => {});
    const saved = (state.get() || {})[INPUTS_KEY];

    // Normalized on the way IN, so the table never renders `undefined` into a number
    // field. A binding that will not normalize is dropped rather than taking every other
    // binding on the person's account down with it.
    //
    // THE DEFINITION LIVES IN `input_runtime.js`, NOT HERE. The kiosk reads the same rows
    // through the same function, because a record that means one thing in the binder and
    // another at the bedside is a switch that works in the clinic and not at the bed.
    record = normalizeRecord(saved, DEFAULT_BINDINGS);

    input = (makeInput || createInputBus)({ bus: localBus, actions, onActivation, onlyWhileCapturing: !!screenOwnsInput,
      // (row 2.443) "Try it on a screen": a binding set to one module acts here while that module is the one picked.
      moduleNow: () => { const f = router?.focused?.(); return f && f.type !== BINDER_TYPE ? f.type : ''; } });
    push();
    router = (makeRouter || createVerbRouter)({
      bus: localBus,
      // The binder goes FIRST in the ring, so a fresh page is already driveable before
      // focus has been moved anywhere.
      modules: () => [{ id: BINDER_ID, type: BINDER_TYPE, position: -1 }, ...screenModules],
      maps: ROUTER_MAPS,
      onChange: () => renderFocus(),
    });
    // INSTANCE ADDRESSING (2026-09-10): the router now publishes a verb to the FOCUSED
    // instance's own scoped topic (`bus.instanceTopic(m.id, topic)`), not the bare type-keyed
    // one — see input_router.js `dispatch`. The binder is a real target in that same ring
    // (`BINDER_ID`, above), so it needs the same scoped subscription a `mountModule`-mounted
    // panel gets automatically via `ctx.bus.scope(instanceId)`. This page never goes through
    // `mountModule` — it is not a module type, see the comment on `BINDER_ID` — so it asks
    // `localBus` for that same scoping directly rather than duplicating what `scope` already
    // does. `binderScope.subscribe` answers on both the bare topic and `binder/…#binder`, so
    // nothing that already published the bare topic (an older test, say) stops working either.
    const binderScope = localBus.scope(BINDER_ID);
    binderOffs = [
      binderScope.subscribe('binder/next', () => moveHighlight(1)),
      binderScope.subscribe('binder/prev', () => moveHighlight(-1)),
      binderScope.subscribe('binder/select', () => selectHighlight()),
      binderScope.subscribe('binder/back', () => clearHighlight()),
    ];
    pads = (makeGamepads || createGamepads)({
      input,
      onConnect: (p) => { padDefaults(p, record).forEach(input.addBinding); renderDevicePicker(); renderDevices(); },
      onDisconnect: (p) => { padDefaults(p, record).forEach((b) => input.removeBinding(b.id)); renderDevicePicker(); renderDevices(); },
    });
    pads.setSplitPairs?.(record.splitPairs);
    pads.start();
    // `ignore` — a press that lands on one of THIS PAGE'S OWN controls is unambiguously
    // "interacting with the settings page," never "testing a bound switch in open space."
    // See `input_pointer.js`'s own comment on `ignore` for the bug this closes: without it,
    // anyone whose switch is already bound to anything (a real mouse click reads identically
    // to one, per this adapter's own header) found every click on a device chip or dropdown
    // here ALSO firing as a live press, yanking the scan highlight and the scroll position
    // out from under the click mid-press.
    const isPageChrome = (e) => !!e.target.closest?.('button, select, input, textarea, a, [contenteditable]');
    detach = [attachKeys(input, {}), attachPtr(input, { target: root, ignore: isPageChrome })];

    body();

    list = await profiles.list();
    renderScreens();
    const target = list.find((p) => p.id === initialProfileId) || list[0];
    if (target) await select(target.id);
  }

  return {
    refresh, select,
    current: () => current,
    bindings: () => record.bindings.map((b) => ({ ...b })),
    highlight: () => highlight,
    // Kept so nothing outside breaks on the rename; `highlight` is the name to use.
    cursor: () => highlight,
    gate: () => record.gate,
    input: () => input,
    router: () => router,
    flush,
    destroy() { teardown(); listeners.abort(); },
  };
}
