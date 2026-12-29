// cursor_drive.js — THE CURSOR, MOVED AND CLICKED BY COMMAND: a voice, or a switch.
//
// Mike, 2026-10-02: *"the cursor should have voice commands kind of like I just described for the brick
// breaker. Other general things like scroll up or down."* So: "cursor left" (a bit), "cursor left a lot",
// "click", "scroll down" - spoken (input_speech.js ROUTES) or bound to a switch (actions.js
// CURSOR_ACTIONS, offered in the binder under "The cursor"). Both arrive here as the same three topics:
//
//   cursor/move    { dir: 'left' | 'right' | 'up' | 'down', size: 'small' | 'large' }
//   cursor/click   (no payload)  press whatever is under the cursor
//   cursor/scroll  { dir: 'up' | 'down' }  scroll whatever is under the cursor (or the page)
//
// IT MOVES THE AIM, NOT A PICTURE. `aim.js` is "where somebody is pointing, whatever is doing the
// pointing"; this is one more producer of it, as the device CURSOR_DEVICE. So the big cursor
// (`cursor.js`) draws it - its default 'tracking' mode draws any aim that is not the mouse, which this
// is - and anything that follows the aim follows it (brick breaker's paddle over its field, the comet).
// It starts from wherever the aim last was (the mouse, a tracker), or the middle of the screen.
//
// *** A CLICK IS DISPATCHED, AND IT SAYS SO. *** cursor.js deliberately never clicks: "whatever is
// producing the aim produces its presses through the input bus like every other device". That holds
// here - the command itself is a press on the input bus (`cursor/click`, bound, gated, logged) - and
// what it DOES is press the element under the aim, because nothing else could: there is no mouse
// button to press. The events carry `nimrodCursor: true`, and `input_pointer.js` skips them, so a
// person whose mouse button is bound to Select does not get a second action out of one "click".
//
// Scrolling finds the nearest thing under the cursor that can scroll (a list, a menu's page), and
// scrolls the page if nothing can. A shell-level piece like cursor.js, for cursor.js's reason: it acts
// on whatever is on screen, which no module may reach.

import { CURSOR_TOPICS } from './actions.js';

export const CURSOR_DEVICE = 'command';
// (2026-12-27) The joystick's glide names itself apart from a voice or a switch, so the big cursor can fade the one and
// leave the others (cursor.js IDLE_BY_DEVICE).
export const STICK_DEVICE = 'command:joystick';
// A phone's trackpad (row 2.795): its circle fades as the joystick's does, for the same reason.
export const PHONE_DEVICE = 'command:phone';

// How far each command goes. PERCENT OF THE SCREEN'S SHORTER SIDE, so "a bit" up is as far as "a bit"
// left on a wide screen. Each argued, and each a setting (CURSOR_DRIVE_FIELDS):
//   stepSmall 4    about one large button at kiosk size: small enough to land on a thing, few enough
//                  steps (about twelve) to cross half the screen by voice.
//   stepLarge 20   a fifth of the screen: three or four commands corner to corner.
//   scrollPercent 60  most of a screen, keeping some of what was just read in view.
//   glideSpeed 60  (2026-12-21) a joystick pushed all the way: 60% of the shorter side a second, so a 1080-high screen
//                  is crossed top to bottom in under two seconds and side to side in about three. A half push goes a
//                  quarter as fast (the speed rises with the square of the push), which is what makes a small target
//                  reachable: the same curve a mouse's acceleration gives, the other way up.
//
// THE JOYSTICK AS A MOUSE (2026-12-21; Mike: "I'd prefer the joystick to work like a mouse"). A Joystick 2 on a Dial
// (firmware/dial_wifi) sends how far it is pushed each way, -4..4, when that changes and again while it is held;
// `glide` keeps the cursor moving at that speed between them, so the cursor moves smoothly although each word is one
// request over the internet. `down` and `up` are the stick's press: a click when it lets go on the same thing, a drag
// when the cursor moved in between (pointermove is sent while it is held). Two numbers, not settings (Rule 1, argued):
//   GLIDE_STALE_MS 1000  nothing heard for a second stops the cursor. The Dial repeats a held push every 0.4 s, so this
//                  is two lost requests and a half; any longer and a dropped Wi-Fi leaves the cursor sailing to the edge.
//   GLIDE_TICK_MS 16     a step about once a frame. A slower tick looks like stutter; a faster one draws nothing more.
export const CURSOR_DRIVE_DEFAULTS = Object.freeze({ stepSmall: 4, stepLarge: 20, scrollPercent: 60, glideSpeed: 60, padSpeed: 100 });
export const GLIDE_STALE_MS = 1000;
export const GLIDE_TICK_MS = 16;
export const GLIDE_LEVELS = 4;
export const CURSOR_DRIVE_FIELDS = [
  { key: 'stepSmall', label: 'How far "cursor left" (a bit) moves it', kind: 'number', default: 4,
    level: 'advanced', min: 1, max: 15, step: 1, unit: '% of the screen' },
  { key: 'stepLarge', label: 'How far "cursor left a lot" moves it', kind: 'number', default: 20,
    level: 'advanced', min: 5, max: 50, step: 5, unit: '% of the screen' },
  { key: 'scrollPercent', label: 'How far "scroll down" goes', kind: 'number', default: 60,
    level: 'advanced', min: 10, max: 100, step: 10, unit: '% of what scrolls' },
  { key: 'glideSpeed', label: 'How fast a joystick pushed all the way moves it', kind: 'number', default: 60,
    level: 'advanced', min: 10, max: 300, step: 10, unit: '% of the screen a second' },
  { key: 'padSpeed', label: 'How fast a phone used as a trackpad moves it', kind: 'number', default: 100,
    level: 'advanced', min: 25, max: 400, step: 25, unit: '%' },
];
// THE PHONE'S TRACKPAD (row 2.795). Two numbers, argued:
//   PAD_SPAN 400  a finger moved 400 of a phone's own pixels, slowly, crosses the screen's shorter side: about the width of
//                 a phone, so one swipe does it and a small move stays small. `padSpeed` is the person's say.
//   PAD_HOLD_MS 10000  a held left button lets go by itself after this long with nothing heard, without a click: the
//                 joystick's rule and its number (unit_host.js JOY_PRESS_MAX_MS), for a phone that dropped off Wi-Fi.
export const PAD_SPAN = 400;
export const PAD_HOLD_MS = 10000;

const DIRS = Object.freeze({ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] });
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, dflt) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : dflt);

/** The nearest element at or above `el` that can scroll vertically, else the page's scroller. */
export function scrollableFrom(el, doc = (typeof document !== 'undefined' ? document : null), view = (typeof window !== 'undefined' ? window : null)) {
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    if (n === doc?.documentElement || n === doc?.body) break;
    const oy = view?.getComputedStyle ? view.getComputedStyle(n).overflowY : '';
    if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return doc?.scrollingElement || doc?.documentElement || null;
}

export function attachCursorDrive({
  bus,
  aim,
  settings = () => ({}),
  documentRef = (typeof document !== 'undefined' ? document : null),
  view = (typeof window !== 'undefined' ? window : null),
  // The glide's clock and ticker, injectable so the suite runs it without waiting.
  now = () => Date.now(),
  every = (fn, ms) => setInterval(fn, ms),
  stopEvery = (h) => clearInterval(h),
  later = (fn, ms) => setTimeout(fn, ms),
  cancel = (h) => clearTimeout(h),
} = {}) {
  if (!bus) throw new Error('attachCursorDrive: a bus is required');
  if (!aim || typeof aim.report !== 'function') throw new Error('attachCursorDrive: an aim is required');

  const cfg = () => ({ ...CURSOR_DRIVE_DEFAULTS, ...(settings() || {}) });
  const size = () => ({ w: Number(view?.innerWidth) || 0, h: Number(view?.innerHeight) || 0 });
  // Where the cursor is now: the last aim from anything, or the middle of the screen.
  function here() {
    const a = aim.latest?.();
    return a ? { x: a.x, y: a.y } : { x: 0.5, y: 0.5 };
  }

  function move(p) {
    const d = DIRS[p?.dir];
    const { w, h } = size();
    if (!d || !w || !h) return null;
    const c = cfg();
    const pct = p?.size === 'large' ? num(c.stepLarge, CURSOR_DRIVE_DEFAULTS.stepLarge) : num(c.stepSmall, CURSOR_DRIVE_DEFAULTS.stepSmall);
    const px = Math.min(w, h) * clamp(pct, 0.5, 100) / 100;
    const at = here();
    return aim.report(CURSOR_DEVICE, clamp(at.x + (d[0] * px) / w, 0, 1), clamp(at.y + (d[1] * px) / h, 0, 1));
  }

  function underCursor() {
    const { w, h } = size();
    if (!w || !h || !documentRef?.elementFromPoint) return null;
    const at = here();
    const px = at.x * w;
    const py = at.y * h;
    const el = documentRef.elementFromPoint(px, py);
    return el ? { el, px, py } : null;
  }

  // One pointer or mouse event at the cursor. `buttons` 1 while it is held (a press, a drag).
  function fire(t, type, pointer, buttons, button = 0) {
    const base = { bubbles: true, cancelable: true, composed: true, clientX: t.px, clientY: t.py, button, view };
    let ev;
    try {
      ev = pointer && typeof PointerEvent === 'function'
        ? new PointerEvent(type, { ...base, pointerType: 'mouse', isPrimary: true, buttons })
        : new MouseEvent(type, { ...base, buttons });
    } catch { ev = new MouseEvent(type, base); }
    ev.nimrodCursor = true;   // input_pointer.js skips it: see the header
    t.el.dispatchEvent(ev);
  }

  let held = null;   // what a press went down on, until it lets go

  /** Press where the cursor is, and hold (the joystick's press; `click` is this and `up` at once). */
  function down() {
    const t = underCursor();
    if (!t) return null;
    if (held) up({ click: false });
    // The joystick's circle may have faded: say the same aim again, so what is being pressed is seen.
    const a = aim.latest?.();
    if (a?.device === STICK_DEVICE || a?.device === PHONE_DEVICE) aim.report(a.device, a.x, a.y);
    fire(t, 'pointerdown', true, 1);
    fire(t, 'mousedown', false, 1);
    // Something that takes typing or a key (a text box, a button) gets keyboard focus, as a real click gives it.
    const focusable = t.el.closest?.('input, textarea, select, button, a[href], [tabindex]');
    try { focusable?.focus?.({ preventScroll: true }); } catch { /* not focusable */ }
    held = t;
    return t.el;
  }

  /** Let go where the cursor is now: a click when that is what it went down on (or inside it), as a mouse does.
   *  `{ click: false }` lets go without one (a press that never heard its release). */
  function up({ click: clicks = true } = {}) {
    if (!held) return null;
    const from = held;
    held = null;
    const t = underCursor() || from;
    fire(t, 'pointerup', true, 0);
    fire(t, 'mouseup', false, 0);
    const same = t.el === from.el || from.el.contains?.(t.el);
    if (clicks && same) fire(t, 'click', false, 0);
    return same ? t.el : null;
  }

  function click() {
    const el = down();
    if (!el) return null;
    up();
    return el;
  }

  // ---- a phone's trackpad (row 2.795): by the distance a finger moved, not by a direction and a size ----
  let padHold = null;
  const padPx = () => { const { w, h } = size(); return (Math.min(w, h) / PAD_SPAN) * clamp(num(cfg().padSpeed, CURSOR_DRIVE_DEFAULTS.padSpeed), 1, 1000) / 100; };
  function padHeard() {
    if (padHold != null) { cancel(padHold); padHold = null; }
    if (held) padHold = later(() => { padHold = null; up({ click: false }); }, PAD_HOLD_MS);
  }
  function nudge(dx, dy) {
    const { w, h } = size();
    if (!w || !h) return null;
    const at = here(), k = padPx();
    const a = aim.report(PHONE_DEVICE, clamp(at.x + (dx * k) / w, 0, 1), clamp(at.y + (dy * k) / h, 0, 1));
    const u = held ? underCursor() : null;
    if (u) { fire(u, 'pointermove', true, 1); fire(u, 'mousemove', false, 1); }
    padHeard();
    return a;
  }
  /** Two fingers: scroll what is under the cursor by this much. A map or a list of its own hears a wheel first, and may take it. */
  function scrollPx(dx, dy) {
    const t = underCursor(), k = padPx();
    if (t && typeof WheelEvent === 'function') {
      const ev = new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, clientX: t.px, clientY: t.py, deltaX: dx * k, deltaY: dy * k, view });
      ev.nimrodCursor = true;
      if (!t.el.dispatchEvent(ev)) return t.el;
    }
    const s = scrollableFrom(t?.el || null, documentRef, view);
    if (!s) return null;
    s.scrollLeft += dx * k; s.scrollTop += dy * k;
    return s;
  }
  /** The right button: a menu where the page has one of its own. The browser's own menu cannot be opened by a page. */
  function right() {
    const t = underCursor();
    if (!t) return null;
    fire(t, 'pointerdown', true, 2, 2); fire(t, 'mousedown', false, 2, 2);
    fire(t, 'pointerup', true, 0, 2); fire(t, 'mouseup', false, 0, 2);
    fire(t, 'contextmenu', false, 0, 2);
    return t.el;
  }
  /** One word of the trackpad's, as the wire has it (server/bar_relay.py parse_pad). */
  function pad({ op, x = 0, y = 0 } = {}) {
    if (op === 'move') return nudge(x, y);
    if (op === 'scroll') return scrollPx(x, y);
    if (op === 'click') return click();
    if (op === 'right') return right();
    if (op === 'down') { const el = down(); padHeard(); return el; }
    if (op === 'up') { const el = up(); padHeard(); return el; }
    return null;
  }

  // ---- the glide (the joystick as a mouse; see the header) ----
  let glideV = { x: 0, y: 0 };
  let heardAt = 0;
  let steppedAt = 0;
  let ticker = null;
  const level = (v) => clamp(Math.round(Number(v) || 0), -GLIDE_LEVELS, GLIDE_LEVELS);
  const speedOf = (l) => Math.sign(l) * (Math.abs(l) / GLIDE_LEVELS) ** 2;
  function stopGlide() {
    glideV = { x: 0, y: 0 };
    if (ticker != null) { try { stopEvery(ticker); } catch { /* gone */ } ticker = null; }
  }
  function step() {
    const t = now();
    if (t - heardAt > GLIDE_STALE_MS) { stopGlide(); return null; }
    // A tab that was asleep must not jump the cursor across the screen: at most a tenth of a second at a time.
    const dt = clamp((t - steppedAt) / 1000, 0, 0.1);
    steppedAt = t;
    const { w, h } = size();
    if (!w || !h) return null;
    const px = Math.min(w, h) * (clamp(num(cfg().glideSpeed, CURSOR_DRIVE_DEFAULTS.glideSpeed), 1, 1000) / 100) * dt;
    const at = here();
    const a = aim.report(STICK_DEVICE, clamp(at.x + (speedOf(glideV.x) * px) / w, 0, 1),
      clamp(at.y + (speedOf(glideV.y) * px) / h, 0, 1));
    if (held) {   // a drag: what is under the cursor hears it move
      const u = underCursor();
      if (u) { fire(u, 'pointermove', true, 1); fire(u, 'mousemove', false, 1); }
    }
    return a;
  }
  /** Move at this speed until told otherwise, or until nothing is heard for GLIDE_STALE_MS. { x, y }: -4..4 each;
   *  + is right and down. 0, 0 stops. */
  function glide(p) {
    glideV = { x: level(p?.x), y: level(p?.y) };
    heardAt = now();
    if (!glideV.x && !glideV.y) { stopGlide(); return null; }
    if (ticker == null) { steppedAt = heardAt; ticker = every(step, GLIDE_TICK_MS); }
    return { ...glideV };
  }

  function scroll(p) {
    const dir = p?.dir === 'up' ? -1 : p?.dir === 'down' ? 1 : 0;
    if (!dir) return null;
    const t = underCursor();
    const s = scrollableFrom(t?.el || null, documentRef, view);
    if (!s) return null;
    const page = s === documentRef?.scrollingElement || s === documentRef?.documentElement;
    const span = page ? (Number(view?.innerHeight) || 0) : s.clientHeight;
    const by = dir * Math.round(span * clamp(num(cfg().scrollPercent, CURSOR_DRIVE_DEFAULTS.scrollPercent), 1, 100) / 100);
    try { s.scrollBy ? s.scrollBy({ top: by, behavior: 'auto' }) : (s.scrollTop += by); }
    catch { s.scrollTop += by; }
    return s;
  }

  // A command must never break the screen it is acting on (cursor.js's rule for the same layer).
  const safe = (fn) => (p) => { try { return fn(p); } catch (err) { console.error('cursor drive', err); return null; } };
  const offs = [
    bus.subscribe(CURSOR_TOPICS.move, safe(move)),
    bus.subscribe(CURSOR_TOPICS.click, safe(click)),
    bus.subscribe(CURSOR_TOPICS.scroll, safe(scroll)),
  ];

  return {
    move, click, scroll, here, down, up, glide, step, pad: safe(pad),
    get gliding() { return ticker != null; },
    get holding() { return held != null; },
    destroy() {
      stopGlide();
      if (padHold != null) cancel(padHold);
      for (const off of offs) { try { off(); } catch { /* gone */ } }
      offs.length = 0;
    },
  };
}
