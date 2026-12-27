// input_keyboard.js - the keyboard as a device on the input bus.
//
// The first device adapter, and the one that makes "bindable" honest. Everything in this
// feature is meant to be bindable to whatever hardware someone has, but BINDABLE MUST
// NEVER MEAN ARRIVES UNCONFIGURED - a screen that does nothing until a caregiver maps it
// is useless at a bedside. So the shipped defaults live on the keyboard, and the
// gamepad/HID adapters that follow are additions, not prerequisites.
//
// An adapter's whole job is to turn a platform event into `down(device, control)` and
// `up(device, control)`. It makes no decisions - no edges, no timing, no roles. Those
// belong to input.js so that every device gets them identically.
//
// CONTROL NAMES are canonical and stable, because bindings persist against them:
// modifiers in a fixed order, then the key, lowercased - "key:ctrl+shift+e", "key:arrowright".
//
// THREE THINGS THAT LOOK LIKE DETAIL AND ARE NOT:
//   * `e.repeat` is ignored. A held key auto-repeats at the OS level; forwarding that
//     would fake a machine-gun of presses the person never made and poison the
//     false-activation numbers with the platform's own behavior.
//   * `blur` releases everything. Hold a key, alt-tab, let go - the keyup lands in
//     another window and never arrives here. That is a stuck key by any other name, and
//     the max-hold watchdog would eventually paper over it 12 seconds later.
//   * Default is only prevented when something is actually bound. An unbound keystroke
//     has to keep working, or the adapter breaks typing everywhere on the page.
//
// TYPING IS NOT INPUT. Keystrokes inside a text field belong to the field. The adapter
// stands down whenever the focus is somewhere a person is writing.
//
// *** A TEXT BOX IS NOT A TRAP (2026-12-27). *** A switch that types a key could press a text box, which puts the keyboard in
// it, and from then on its own keys were typing: Space wrote a space, and nothing the person had could leave. So a key that is
// a switch's (input.js `switchKey`) still acts in a text box when the last thing pressed was a switch's key too. Anything else,
// a click, a touch or an ordinary key, means somebody is writing: from then on every key types, Space and Enter included.
//   FOR asking what was pressed last, over a rule about the box: the box is the same one whoever opened it, and a helper with
//     the real keyboard starts typing in it at once, with nothing to turn off.
//   AGAINST: somebody typing by keyboard while Step through is on, who opened the box with Enter, has a first Space or arrow
//     read as a switch's. One letter first ends that.
// A HELPER WHO TYPES AND LEAVES THE KEYBOARD THERE: the same switch key three times in a row moves on (box_exit.js argues it).
//   Only for a key that types something (Space, Enter), or one the person set themselves: a shipped arrow pressed three times is
//   somebody moving through their own words.

import { ROLE_CYCLE_ACTION, PLAY_PAUSE_TOPIC, PLAY_OR_NEXT_ACTION, verbTopic } from './actions.js';
import { createBoxExit } from './box_exit.js';

export const KEYBOARD_DEVICE = 'keyboard';

// Fixed order so the same chord always produces the same string.
export function keyControl(e) {
  const mods = [];
  if (e.ctrlKey) mods.push('ctrl');
  if (e.altKey) mods.push('alt');
  if (e.shiftKey) mods.push('shift');
  if (e.metaKey) mods.push('meta');
  const key = String(e.key || '').toLowerCase();
  if (['control', 'alt', 'shift', 'meta'].includes(key)) return null;  // a bare modifier is not a control
  return `key:${[...mods, key].join('+')}`;
}

const EDITABLE = ['input', 'textarea', 'select'];
export function isTyping(target) {
  if (!target) return false;
  const tag = String(target.tagName || '').toLowerCase();
  return EDITABLE.includes(tag) || target.isContentEditable === true;
}

// THE SHIPPED DEFAULTS. Arrows, Enter, and left/right to change panel - a TV remote,
// because that is the interaction model a scanning or single-switch user already lives
// in, and because it means a screen (and the binder itself) can be DRIVEN before anyone
// has configured anything.
//
// The gate toggle is Ctrl+Shift+E, not the F1 the original spec asked for: F1 is
// browser-reserved (Help), and this project's rule is that the dashboard behaves the same
// in desktop dev as in the Pi kiosk - a key the browser eats fails that on one side only.
// It follows the Ctrl+Shift+L precedent Cici set for its edit toggle.
//
// THE MENU IS ESCAPE **AND** M, and the reason for two is worth writing down because the
// obvious objection to Escape turns out to be narrower than it looks.
//
// Escape is the universal convention for "open the menu / get me out", and Mike reaches
// for it by habit, which is the strongest argument any key has. The browser only eats it
// in ONE situation: while a page is in ELEMENT fullscreen, the kind a page requests
// itself (the kiosk's F). Chromium launched with --kiosk is fullscreen at the BROWSER
// level and does not exit on Escape, and a windowed dev browser never did. So Escape is
// free on the Pi, free on a desktop, and taken only in the mode a person opted into.
//
// `M` is bound to the same verb so there is always a key that cannot be eaten. Two
// bindings on one action is ordinary here - the record is a list - and it costs nothing.
// The kiosk's mirror moved off M to C, which was the better mnemonic anyway (it is the
// CAMERA mirror).
//
// *** SPACE IS PLAY / PAUSE (Mike, 2026-10-02 late: "I think space should be universal for
// play/pause and primary select will launch"). *** It used to be Next as well as ArrowDown. It is
// now the bar's one Pause / Play (actions.js `shell/play-pause`, the SAME action the bar's button
// and a bound switch press), for whichever panel is selected - a video, a song, a game. Argued:
//   FOR: Space is play / pause in every video player and most games a person has ever used, so it
//     is the key people already reach for; Mike already uses it that way; and one pause that means
//     the same on every panel is the point of the bar's button (kiosk.js `playPauseSelected`).
//   AGAINST: a switch interface that types a space was a second Next for free, and a keyboard-only
//     scanner loses a big key. ArrowDown is still Next, and a switch that types a space can be
//     bound back to Next in one step (or bound to anything) - it is an ordinary binding.
// A PERSON'S SAVED BINDINGS ARE THEIRS: this list is only what an account with nothing saved gets
// (input_runtime.js `normalizeRecord`). Somebody who saved a setup keeps Space doing whatever their
// record says - including Next, if that is what it said - until they change it. Silently re-pointing
// a key somebody set up is the thing that file refuses to do for a v1 record, for the same reason.
//
// *** AND NEXT WHILE THE PERSON STEPS THROUGH CHOICES (Mike, 2026-12-26, row 2.843; updates the ruling above). *** The
// AGAINST came true: Space and Enter are what switch interfaces send as they come (AbleNet's Blue2 and Pretorian's APPlicator
// both do; Grid 3 reads Space as move on and Enter as choose), so in Step through the first switch only paused. Argued:
//   FOR: somebody stepping needs Next on the key their box already sends, with nothing to set up first.
//   AGAINST: one key meaning two things is harder to say. So the action's own name says both halves, and a person can pick
//     plain "Pause or play", plain "Next" or anything else for Space, and that stands in either mode.
// A saved record's untouched shipped Space row is read as this one (input_runtime.js `shippedSpace`).
//
// All of these are ordinary bindings: rebind them, or move them onto a switch, and the
// keyboard simply stops being the only way in.
const kb = (id, control, actionId, label) => ({
  id, actionId, device: KEYBOARD_DEVICE, control,
  edge: 'press', role: 'universal', holdMs: 0, debounceMs: 0, lockoutMs: 0, label,
});

export const DEFAULT_BINDINGS = [
  kb('default/role-cycle', 'key:ctrl+shift+e', ROLE_CYCLE_ACTION, 'Cycle who may act'),
  kb('default/next', 'key:arrowdown', verbTopic('next'), 'Next'),
  kb('default/prev', 'key:arrowup', verbTopic('prev'), 'Previous'),
  kb('default/select', 'key:enter', verbTopic('select'), 'Primary select'),
  kb('default/focus-next', 'key:arrowright', verbTopic('focus-next'), 'Next panel'),
  kb('default/focus-prev', 'key:arrowleft', verbTopic('focus-prev'), 'Previous panel'),
  kb('default/play-pause', 'key: ', PLAY_OR_NEXT_ACTION, 'Pause or play'),
  kb('default/menu', 'key:escape', verbTopic('menu'), 'Menu'),
  kb('default/menu-m', 'key:m', verbTopic('menu'), 'Menu'),
];

// THE UNTOUCHED SHIPPED SPACE ROW, as saved before row 2.843: read as today's shipped one. Not when a person changed the row
// (`own`), and not beside another binding of theirs on Space, which would then start winning over a pause they have today.
export const shippedSpace = (b, all = []) => b.id === 'default/play-pause' && b.device === KEYBOARD_DEVICE && b.control === 'key: '
  && b.actionId === PLAY_PAUSE_TOPIC && !b.own
  && !all.some((o) => o !== b && o.device === b.device && o.control === b.control && !o.module);

// ---------------------------------------------------------------------------------------
// WHAT TYPES THESE KEYS (row 2.843): ready-made answers for the Devices page. Only the pairs a switch interface sends as it
// comes (Space and Enter, the sources above), in either order, since which switch is under which hand is the person's.
// Any other key is one press under Bindings. Hold, debounce and lockout are left unset on a switch's keys, so the
// Keyboard card's own times apply to both switches at once.
// ---------------------------------------------------------------------------------------
const SPACE = 'key: ', ENTER = 'key:enter';
const fromBox = (id, control, verb, label) => ({ id, device: KEYBOARD_DEVICE, control, actionId: verbTopic(verb), label, own: true, fromSwitch: true });
export const KEY_SETS = Object.freeze([
  { id: 'keyboard', label: 'An ordinary keyboard', rows: () => DEFAULT_BINDINGS.filter((b) => b.control === SPACE || b.control === ENTER) },
  { id: 'space-next', label: 'Two switches: Space is Next, Enter chooses',
    rows: () => [fromBox('switch/space', SPACE, 'next', 'Next'), fromBox('switch/enter', ENTER, 'select', 'Primary select')] },
  { id: 'enter-next', label: 'Two switches: Enter is Next, Space chooses',
    rows: () => [fromBox('switch/enter', ENTER, 'next', 'Next'), fromBox('switch/space', SPACE, 'select', 'Primary select')] },
]);
const onPair = (b) => b.device === KEYBOARD_DEVICE && !b.module && (b.control === SPACE || b.control === ENTER);
/** The bindings with Space and Enter answered by set `id`; every other binding, and one set for a single module, is kept. */
export function withKeySet(bindings, id) {
  const set = KEY_SETS.find((s) => s.id === id);
  return set ? [...(bindings || []).filter((b) => !onPair(b)), ...set.rows()] : [...(bindings || [])];
}
/** Which set these bindings are, or '' when Space or Enter does something a person chose key by key. */
export function keySetOf(bindings) {
  const says = (list) => list.filter(onPair).map((b) => `${b.control}>${b.actionId}>${b.fromSwitch === true}`).sort().join('|');
  const now = says(bindings || []);
  return KEY_SETS.find((s) => says(s.rows()) === now)?.id || '';
}

const attached = new Set();     // { input, device } of every keyboard listening on this page
/** Did somebody bind this key themselves (a switch box that sends a letter)? The shipped keys above do not count, unless they changed one. */
export function boundByPerson(e) {
  const control = keyControl(e);
  return !!control && [...attached].some(({ input, device }) => (input.listBindings?.() || [])
    .some((b) => b.device === device && b.control === control && (b.own === true || !String(b.id).startsWith('default/'))));
}

export function attachKeyboard(input, { target = window, device = KEYBOARD_DEVICE } = {}) {
  if (!input) throw new Error('attachKeyboard: an input bus is required');
  const me = { input, device };
  attached.add(me);

  // On the way DOWN to the box, before its own keys see the press: some boxes keep every key to themselves (chat.js).
  let bySwitch = false;                 // was the last thing pressed a switch's key?
  const exit = createBoxExit();
  const onFirst = (e) => {
    const control = keyControl(e);
    if (!control || input.isCapturing()) return;
    const mine = !!input.switchKey?.(device, control);
    const inBox = isTyping(e.target);
    if (e.repeat) {                     // a switch held down does not fill the box with spaces
      if (inBox && bySwitch && mine) { e.preventDefault(); e.stopPropagation(); }
      else if (inBox && mine) exit.held(e.target, e.key);
      return;
    }
    let act = inBox && bySwitch && mine;
    if (inBox && mine && !act && (e.key === 'Enter' || e.key.length === 1 || boundByPerson(e))) act = exit.press(e.target, e.key);
    else exit.clear();
    bySwitch = mine && (act || !inBox);
    if (!act) return;
    e.preventDefault();
    e.stopPropagation();                // one press, one meaning: the box does not also send or save on it
    input.down(device, control);
  };
  const onPoint = () => { bySwitch = false; exit.clear(); };
  const onLeave = () => exit.clear();          // the keyboard went somewhere else

  const onDown = (e) => {
    if (e.repeat || isTyping(e.target)) return;
    const control = keyControl(e);
    if (!control) return;
    // WHILE CAPTURING, FORWARD EVERYTHING. The "only bound keys" rule below is what makes
    // an unbound keystroke keep working normally — but during a capture the whole point is
    // that the control is NOT bound yet, so that rule silently ate every key and "press a
    // control" did nothing at all. Capture has to see keys the bus has never heard of.
    if (!input.isCapturing() && !input.hasBinding(device, control)) return;
    e.preventDefault();
    input.down(device, control);
  };

  // Released with modifiers already lifted ("ctrl+shift+e" down, shift up, e up) would
  // compute a DIFFERENT control name and orphan the press. So a keyup releases every
  // held control whose base key matches, regardless of the modifiers still down.
  const baseKey = (control) => control.replace(/^key:/, '').split('+').pop();

  const onUp = (e) => {
    const key = String(e.key || '').toLowerCase();
    for (const [dev, control] of input.heldControls()) {
      if (dev !== device) continue;
      if (baseKey(control) === key) input.up(dev, control);
    }
  };

  // Alt-tabbing away is not letting go, so this releases as `auto` - same class as the
  // max-hold watchdog. A release-edge binding must not fire because someone switched
  // windows; that is a false activation, and it gets logged as one.
  const onBlur = () => {
    for (const [dev, control] of input.heldControls()) {
      if (dev === device) input.up(dev, control, { auto: true });
    }
  };

  target.addEventListener('keydown', onFirst, true);
  target.addEventListener('pointerdown', onPoint, true);
  target.addEventListener('focusout', onLeave, true);
  target.addEventListener('keydown', onDown);
  target.addEventListener('keyup', onUp);
  target.addEventListener('blur', onBlur);

  return () => {
    attached.delete(me);
    target.removeEventListener('keydown', onFirst, true);
    target.removeEventListener('pointerdown', onPoint, true);
    target.removeEventListener('focusout', onLeave, true);
    exit.clear();
    target.removeEventListener('keydown', onDown);
    target.removeEventListener('keyup', onUp);
    target.removeEventListener('blur', onBlur);
  };
}
