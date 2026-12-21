// unit_host.js — THE UNITS ON A DIAL, AS A SCREEN HEARS THEM: a keyboard, a joystick that is a mouse, a Byte Button.
//
// Mike, 2026-12-21: *"the dial can keep it's original functions and act as a multicontroller. Switch whatever it's
// connected to in Nimrod and you have a keyboard, joystick, and byte button."* And: *"I'd prefer the joystick to work
// like a mouse."* The Dial on Wi-Fi (firmware/dial_wifi) reads the units plugged into it and sends their words to the
// screens it drives (drive.py DEVICE_WORDS; the server sends them where the Dial's own words go). drive.js publishes each
// as its own topic (`keyboard/k41`, `joystick/move_2_0`, `bytebutton/b3`); this file hears them. Checked first (the
// register, 2026-12-21): the cursor already moves and clicks by command (cursor_drive.js), so the joystick drives THAT
// cursor rather than a second one; the Yes / No buttons already act on whatever is selected (buttons_host.js), so the
// Byte Button's first four reuse them. Nothing on the site typed from a keyboard somewhere else, so that part is new.
//
//   THE KEYBOARD. A key goes to whatever has the focus, as a key pressed on this screen's own keyboard would:
//     * in a text box, it types (the browser will not type a key a page makes, so this file puts the letter in and says
//       so with an `input` event); Backspace and Delete delete; Enter is a new line in a big box and sends a small box's
//       form when the form has a send button, as a real Enter does;
//     * anywhere else, a `keydown` and a `keyup` go to what has the focus, so the screen's keyboard bindings
//       (input_keyboard.js: the arrows, Enter, Space, Escape) and any game listening for keys hear it like their own.
//     Tab moves the focus to the next thing that takes it. Every event made here carries `nimrodRemote`, so it is not
//     taken for somebody touching this screen (drive.js markUsed).
//   THE JOYSTICK, A MOUSE. `move_X_Y` is cursor_drive's glide (how fast each way); `press` and `release` are its down and
//     up: a click, or a drag when the cursor moved while held. A press that never hears its release lets go by itself
//     after JOY_PRESS_MAX_MS, without a click: a lost request must not leave something held down.
//   THE BYTE BUTTON. A button the Devices page binds does what it was bound to (through this screen's input bus, as the
//     Nimrod buttons are). Unbound, 1 to 4 are the Nimrod buttons' Yes, No, Other and Problem, so it does something useful
//     before anybody sets it up; 5 to 8 say so on the screen. ARGUED: FOR all eight unset until chosen, nothing happens
//     that nobody asked for. AGAINST, and it wins: a new controller that does nothing reads as broken, and Yes / No /
//     Other / Problem are already the meaning every module understands (buttons_host.js BUTTON_OWN).
//
// JOY_PRESS_MAX_MS 10000 (Rule 1, argued; not a setting): longer than anybody holds a drag across a screen, short enough
// that a press whose release was lost does not leave a button held until the page is reloaded.

import { DEVICE_WORDS, deviceTopic } from './drive.js';
import { isTyping } from './input_keyboard.js';

export const UNIT_DEVICES = Object.freeze(['keyboard', 'joystick', 'bytebutton']);
export const BYTE_BUTTON_DEVICE = 'bytebutton';
export const BYTE_WORDS = DEVICE_WORDS.bytebutton;
export const BYTE_DEFAULTS = Object.freeze({ b1: 'yes', b2: 'no', b3: 'other', b4: 'problem' });
export const JOY_PRESS_MAX_MS = 10000;

const NAMED = Object.freeze({
  enter: 'Enter', backspace: 'Backspace', escape: 'Escape', tab: 'Tab', delete: 'Delete',
  up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
});

/** A keyboard word as a key: { key, text, shift }, or null. `text` is what it types ('' for none). PURE. */
export function keyOfWord(word) {
  const w = String(word || '');
  if (Object.prototype.hasOwnProperty.call(NAMED, w)) return { key: NAMED[w], text: w === 'enter' ? '\n' : '', shift: false };
  const m = /^k([0-9a-f]{2})$/.exec(w);
  if (!m) return null;
  const c = parseInt(m[1], 16);
  if (c < 0x20 || c > 0x7e) return null;
  const ch = String.fromCharCode(c);
  return { key: ch, text: ch, shift: ch >= 'A' && ch <= 'Z' };
}

/** A joystick word's speed: { x, y } (-4..4 each), or null. PURE. */
export function joyOfWord(word) {
  const m = /^move_(-?[0-4])_(-?[0-4])$/.exec(String(word || ''));
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
}

/** How a Byte Button word is named on the Devices page. PURE. */
export const byteLabel = (word) => `Byte Button ${String(word || '').replace(/^b/, '')}`;

const FOCUSABLE = 'input, textarea, select, button, a[href], [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

function makeKey(doc, type, init) {
  const K = doc?.defaultView?.KeyboardEvent || (typeof KeyboardEvent === 'function' ? KeyboardEvent : null);
  const e = K ? new K(type, init) : new Event(type, init);
  e.nimrodRemote = true;
  return e;
}

function moveFocus(doc, from) {
  const all = [...doc.querySelectorAll(FOCUSABLE)].filter((el) => !el.disabled && el.getClientRects().length);
  if (!all.length) return null;
  const at = all.indexOf(from);
  const next = all[(at + 1) % all.length];
  try { next.focus({ preventScroll: false }); } catch { /* not focusable after all */ }
  return next;
}

// Put a key into a text box, as typing would. True when it changed something.
function edit(el, k, word, doc) {
  const tag = String(el.tagName || '').toLowerCase();
  if (tag === 'select') return false;
  if (el.isContentEditable) {
    try {
      if (word === 'backspace') return doc.execCommand('delete');
      if (word === 'delete') return doc.execCommand('forwardDelete');
      if (word === 'enter') return doc.execCommand('insertParagraph');
      return k.text ? doc.execCommand('insertText', false, k.text) : false;
    } catch { return false; }
  }
  if (el.readOnly || el.disabled) return false;
  const big = tag === 'textarea';
  if (word === 'enter' && !big) {
    // A real Enter sends the form when it has a send button (the browser's "implicit submission").
    const form = el.form;
    if (form && form.querySelector('[type="submit"], button:not([type])') && typeof form.requestSubmit === 'function') {
      try { form.requestSubmit(); } catch { /* the form refused */ }
    }
    return false;
  }
  const v = String(el.value ?? '');
  let start = null;
  let end = null;
  try { start = el.selectionStart; end = el.selectionEnd; } catch { /* a number or email box keeps no selection */ }
  const max = Number(el.maxLength);
  const full = max > 0 && v.length >= max;
  if (start == null || end == null) {
    if (word === 'backspace') el.value = v.slice(0, -1);
    else if (k.text && !full) el.value = v + k.text;
    else return false;
  } else if (word === 'backspace') {
    if (start === end && start > 0) start -= 1;
    if (start === end) return false;
    el.setRangeText('', start, end, 'end');
  } else if (word === 'delete') {
    if (start === end && end < v.length) end += 1;
    if (start === end) return false;
    el.setRangeText('', start, end, 'end');
  } else if (k.text && !(full && start === end)) {
    el.setRangeText(k.text, start, end, 'end');
  } else return false;
  const IE = doc?.defaultView?.InputEvent;
  el.dispatchEvent(IE ? new IE('input', { bubbles: true, inputType: 'insertText', data: k.text || null }) : new Event('input', { bubbles: true }));
  return true;
}

/** Press a keyboard word on this page: { key, typed, target }, or null for a word that is not a key. */
export function typeKey(word, { documentRef = (typeof document !== 'undefined' ? document : null) } = {}) {
  const doc = documentRef;
  const k = keyOfWord(word);
  if (!k || !doc) return null;
  const active = doc.activeElement;
  const target = active && active !== doc.documentElement ? active : doc.body;
  if (!target) return null;
  const init = { key: k.key, bubbles: true, cancelable: true, composed: true, shiftKey: k.shift };
  const go = target.dispatchEvent(makeKey(doc, 'keydown', init));
  let typed = false;
  if (go && word === 'tab') moveFocus(doc, target);   // out of a text box too, as a real Tab goes
  else if (go && isTyping(target)) typed = edit(target, k, String(word), doc);
  target.dispatchEvent(makeKey(doc, 'keyup', init));
  return { key: k.key, typed, target };
}

/**
 * The screen's half of the units.
 *   cursor()  the screen's cursor_drive (null until it is up)
 *   buttons   buttons_host's handle ({ press(word) }), for the Byte Button's unbound 1 to 4
 *   route(w)  true when a Byte Button word was bound on the Devices page and has been sent through the input bus
 *   show(t)   a line on the screen ("Byte Button 6 is not set up")
 */
export function createUnitHost({
  bus,
  cursor = () => null,
  buttons = null,
  route = null,
  show = () => {},
  documentRef = (typeof document !== 'undefined' ? document : null),
  later = (fn, ms) => setTimeout(fn, ms),
  cancel = (h) => clearTimeout(h),
} = {}) {
  if (!bus) throw new Error('createUnitHost: a bus is required');
  let pressTimer = null;
  const stopTimer = () => { if (pressTimer != null) { try { cancel(pressTimer); } catch { /* gone */ } pressTimer = null; } };
  const theCursor = () => { try { return typeof cursor === 'function' ? cursor() : cursor; } catch { return null; } };

  function keyboard(word) { return typeKey(word, { documentRef }); }

  function joystick(word) {
    const c = theCursor();
    if (!c) return null;
    if (word === 'press') {
      stopTimer();
      const el = c.down?.();
      pressTimer = later(() => { pressTimer = null; try { c.up?.({ click: false }); } catch { /* gone */ } }, JOY_PRESS_MAX_MS);
      return el;
    }
    if (word === 'release') { stopTimer(); return c.up?.(); }
    const v = joyOfWord(word);
    return v ? c.glide?.(v) : null;
  }

  function byteButton(word) {
    if (!BYTE_WORDS.includes(word)) return null;
    try { if (route && route(word)) return { routed: word }; } catch (err) { console.error('units: route', err); }
    const b = BYTE_DEFAULTS[word];
    if (b && buttons && typeof buttons.press === 'function') { buttons.press(b); return { buttons: b }; }
    try { show(`${byteLabel(word)} is not set up yet: choose what it does on the Devices page`); } catch { /* not shown */ }
    return { unset: word };
  }

  const handlers = { keyboard, joystick, bytebutton: byteButton };
  const offs = [];
  for (const d of UNIT_DEVICES) {
    for (const w of DEVICE_WORDS[d]) {
      offs.push(bus.subscribe(deviceTopic(d, w), () => {
        try { handlers[d](w); } catch (err) { console.error('units:', d, err); }   // a unit must never break the screen
      }));
    }
  }
  return {
    keyboard, joystick, byteButton,
    destroy() {
      stopTimer();
      for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
    },
  };
}
