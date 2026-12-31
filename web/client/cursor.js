// cursor.js — THE CURSOR: the one thing on screen that shows where the aim is.
//
// `aim.js` says WHERE somebody is pointing. This draws it. They are separate files because
// they fail separately: a screen with no cursor still routes the aim to a module that wants
// one, and a cursor with no aim is simply not shown.
//
// ---------------------------------------------------------------------------------------
// WHY THE SYSTEM CURSOR IS NOT ENOUGH, which is the obvious first objection
// ---------------------------------------------------------------------------------------
//
// A mouse pointer is about 12 px of thin gray arrow, drawn by the operating system, and:
//
//   * it is TOO SMALL for somebody with a brain injury looking at a screen across a room.
//     Every AAC and low-vision product on the market ships a large high-contrast pointer for
//     exactly this reason, and the OS setting for it is buried three menus deep on every
//     platform and does not travel with the person to the next machine.
//   * it CANNOT BE STYLED past a handful of stock shapes, so it cannot follow the person's
//     theme, and it cannot be made to read against both a bright photo and a dark video.
//   * IT DOES NOT EXIST FOR A TRACKER. A hand in front of a camera moves nothing the OS knows
//     about. The bedside build this ports from solved that by synthesising `mousemove` events
//     so the OS-adjacent cursor followed — a real trick that worked, and one that hides the
//     input from everything that wants to reason about it. Drawing our own is both simpler
//     and more honest.
//
// So the cursor is ours, it is a setting, and it is the same cursor whatever is driving it.
//
// ---------------------------------------------------------------------------------------
// IT IS SHELL-LEVEL, NOT A MODULE, and that is a deliberate exception worth defending
// ---------------------------------------------------------------------------------------
//
// Almost everything in this product is a module. This is not, for the same reason
// `press_overlay.js` is not: it has to draw ON TOP of whichever module is under it, and a
// module that could draw outside its own `ctx.mount` would break the one rule that lets two
// copies of anything share a screen. The shell owns the layer; modules stay honest.
//
// It follows press_overlay's shape exactly — mount into a root, read a settings getter, one
// bus subscription, `destroy()` puts everything back — so there is one pattern for "a thing
// the shell draws over everything", not two.
//
// ---------------------------------------------------------------------------------------
// WHAT IT DOES NOT DO
// ---------------------------------------------------------------------------------------
//
// * NO CLICKING. It is `pointer-events: none` and it never dispatches anything. Whatever is
//   producing the aim produces its presses through the input bus like every other device, so
//   a click has a binding, a role, timing and a log entry — none of which a synthetic event
//   would have had.
// * NO SMOOTHING, for the reason `aim.js` gives: it belongs to the producer, and adding it
//   here would make a mouse laggy to help a tracker that should be smoothing itself.
// * NO HIDING THE SYSTEM CURSOR BY DEFAULT. On a desktop, where somebody is using a real
//   mouse, taking their pointer away is rude and confusing. On a kiosk it is exactly right.
//   So it is a setting, and the kiosk is where it gets turned on.

import { LAYERS } from './layers.js';
import { PHONE_DEVICE, STICK_DEVICE } from './cursor_drive.js';

export const CURSOR_DEFAULTS = {
  // *** THE DEFAULT IS "tracking", AND IT IS THE ANSWER TO THE TWO-CURSORS PROBLEM. ***
  //
  // A mouse already draws a pointer. Drawing a second one on top of it by default would give
  // every desktop visitor two cursors, one of them lagging the other by a frame — which looks
  // exactly like a bug and would be the first thing anybody noticed about this feature.
  //
  // But a hand tracker moves NOTHING the operating system knows about, so on that screen there
  // is no pointer at all unless we draw one. Those are the two real cases and they want
  // opposite answers, so the default distinguishes them by WHO IS AIMING rather than picking
  // one and being wrong half the time.
  //
  //   'tracking'  draw it only when something other than a mouse is aiming   (default)
  //               A FINGER COUNTS, BUT ONLY WHILE IT IS ON THE GLASS (row 2.170, 2026-10-31). Both sides, as
  //               Mike asks (porting Rule 2): FOR leaving a finger out entirely: on a phone the finger already
  //               marks the spot, and a ring under it is redundant. AGAINST, and it decides it: on a big touch
  //               screen somebody across the room sees where a tap landed, and a dwell by finger needs its
  //               progress ring (talk.js argues both). What was wrong was never the ring under the finger; it
  //               was the ring STAYING after the finger left, parked on whatever game was under the last tap.
  //               aim.js `release` ends a lifted finger's aim, so the ring goes with the finger. 'never' is
  //               still one setting away for anybody who wants no ring at all.
  //   'always'    draw it whatever is aiming — for somebody who wants a big pointer with a
  //               mouse too, which is a real want and the reason this is not a boolean
  //   'never'     off
  show: 'tracking',
  size: 44,             // px across. Big, because the person this is for is looking from a bed.
  // *** THE DEFAULT SHAPE IS THE BEDSIDE ONE. *** `halo` is `cici_cursor.js`'s cursor: a ring
  // with a solid dot at its centre. Mike, 2026-09-03: *"default shape modeled on the CC one."*
  //
  // It is the default rather than `ring` because the two shapes answer different questions and
  // only one of them is the hard one. A ring says WHERE — good enough with a mouse, where you
  // already know roughly where you left it. The dot says EXACTLY WHERE, which is what somebody
  // has to know before committing a slow, effortful movement to a card. The private build
  // arrived at ring-plus-dot after living with a ring, and this is that finding carried over
  // rather than a fresh preference. `ring` is still one setting away for anybody who finds the
  // dot covers what they are pointing at.
  style: 'halo',        // 'halo' | 'ring' | 'dot' | 'crosshair'
  color: '#F7C948',    // amber, the bedside build's color, and readable on photos and video
  hideSystem: false,    // take the OS pointer away as well (kiosk: reasonable; desktop: rude)
  // A cursor that stays on screen forever after somebody stopped pointing is clutter, and on
  // a 24/7 panel it is also a static bright shape sitting in one spot. 0 = never fade.
  // Unset, a device's own time in IDLE_BY_DEVICE applies; a number set here, 0 included, is the person's and wins.
  idleMs: 0,
  // *** WITH A MOUSE, IT GOES TO SLEEP WHEN THE MOUSE IS STILL (row 2.918). *** Mike, 2026-12-30, of a television that is "mostly
  // sitting there, again, as a background": "I would rather have that cursor like go to sleep. So it's not always on the screen."
  // ONLY A MOUSE. Moving one costs a nudge, and the cursor is back where it was. A step by switch or voice, a hand a camera follows,
  // a phone or a stick is slower and dearer, so none of them is touched by this (the last two have their own time, below).
  //   10 seconds. FOR about 3, as video players do: gone sooner. AGAINST: somebody stops to read before pressing, and a cursor
  //   wanted big is wanted because it is hard to find. FOR a minute: more of that. AGAINST: it sits on the picture for all of it.
  restMs: 10000,
};
export const MOUSE_DEVICE = 'pointer:mouse';

// (2026-12-27) A DEVICE WHOSE CIRCLE FADES WITHOUT BEING ASKED. The joystick on a Dial, and only that. Switched to a USB
// mouse it moves the computer's own pointer and tells this page nothing, so its last circle stayed on the screen and
// looked like a cursor that had stopped working.
//   30 seconds. FOR shorter: a video player takes its pointer away after about three. AGAINST, and it decides it: the
//   person may move slowly, or stop to read before pressing, and a circle gone in the middle of that has to be found again.
//   FOR longer: more of that. AGAINST: a circle nothing moves is what was mistaken for a broken joystick.
// Not voice or a switch ("cursor left"): each step costs far more effort than a push of a stick, and somebody may rest for
// minutes between two. Not a hand tracker: it reports for as long as it can see a hand.
// The aim is kept: the next push goes on from there, and a press shows the circle again (cursor_drive.js `down`).
export const IDLE_BY_DEVICE = Object.freeze({ [STICK_DEVICE]: 30000, [PHONE_DEVICE]: 30000 });

export const STYLES = ['halo', 'ring', 'dot', 'crosshair'];
export const SHOW_MODES = ['tracking', 'always', 'never'];

// The size range, as numbers rather than a handful of stops. See the `size` setting below for
// why both exist.
export const SIZE_MIN = 16;
export const SIZE_MAX = 240;
export const SIZE_STEP = 2;

// Devices the operating system already draws a pointer for. A device NOT in this list — a hand
// tracker, a colored marker, a head pointer reporting through the aim rather than as a mouse —
// has nothing on screen unless this file draws it.
export const SYSTEM_DRAWN = ['pointer:mouse'];

// Declared as DATA so the shell renders it and a one-button cursor can walk it — the same
// rule every module setting follows, and the reason markup would not do. Sizes are named
// rather than numeric for the reason photos' interval is: with one switch you travel one way,
// one press at a time, so the NUMBER OF STOPS is the cost.
export const SETTINGS = [
  { key: 'show', label: 'Show a big cursor', kind: 'choice', default: 'tracking', level: 'essential',
    options: [
      { value: 'tracking', label: 'when a hand, a marker or a finger on the screen moves it, not a mouse' },
      { value: 'always', label: 'always, including with a mouse' },
      { value: 'never', label: 'never' },
    ] },
  // *** A NUMBER, NOT FOUR STOPS — and the paragraph above about "the number of stops is the
  // cost" is still true, which is why this is worth explaining rather than silently changing.
  //
  // Mike, 2026-09-03: *"scalable with fine control."* Four named sizes cannot deliver that.
  // The right size for a cursor is a function of one person's vision, one screen's size and
  // how far away they are sitting, and the gap between "large" and "very large" was 38px —
  // enough to be the difference between findable and covering the card underneath.
  //
  // The one-button cost is real and it is PAID rather than dodged: `stepValue` walks a number
  // field by `step`, so a switch user crossing this range one press at a time faces 112 presses
  // instead of 3. That is the reason the step is 2px rather than 1, and the reason this field
  // is still a number at every level (`essential` since row 2.913: finding the cursor is part of seeing the screen at all). A host
  // that wants coarse jumps for a switch can declare its own larger step; a caregiver with a
  // finger and a slider gets the fine control that was asked for.
  { key: 'size', label: 'Cursor size', kind: 'number', default: 44, level: 'essential',
    min: SIZE_MIN, max: SIZE_MAX, step: SIZE_STEP, unit: 'px' },
  { key: 'style', label: 'Cursor shape', kind: 'choice', default: 'halo', level: 'standard',
    options: [
      { value: 'halo', label: 'ring with a center dot' },
      { value: 'ring', label: 'ring' },
      { value: 'dot', label: 'dot' },
      { value: 'crosshair', label: 'crosshair' },
    ] },
  { key: 'color', label: 'Cursor color', kind: 'choice', default: '#F7C948', level: 'standard',
    options: [
      { value: '#F7C948', label: 'amber' },
      { value: '#4CC9F0', label: 'blue' },
      { value: '#B5E48C', label: 'green' },
      { value: '#FFFFFF', label: 'white' },
      { value: '#111111', label: 'black' },
    ] },
  { key: 'restMs', label: 'When the mouse is still, hide the cursor after', kind: 'choice', default: 10000, level: 'standard',
    note: 'Moving the mouse brings it back.',
    options: [
      { value: 3000, label: '3 seconds' },
      { value: 10000, label: '10 seconds' },
      { value: 30000, label: '30 seconds' },
      { value: 120000, label: '2 minutes' },
      { value: 0, label: 'Never' },
    ] },
];

// ---------------------------------------------------------------------------------------------------
// WHOSE CURSOR IT IS (row 2.913). Mike, 2026-12-30: "You want to be wiring everything at the account level". A cursor picked on
// one screen is the person's, on every screen of theirs. A screen may have its own instead ("Only on this screen"): the size that
// is right across a room is not the one for a phone. A cursor set on a screen before this was only ever that screen's, so it is
// read as its own and nothing changes there until somebody says otherwise. Pure: the host reads and writes the rows.
// ---------------------------------------------------------------------------------------------------
const PICKED = SETTINGS.map((f) => f.key);
const some = (row) => PICKED.filter((k) => row?.[k] != null);
export const WHERE_FIELD = Object.freeze({ key: 'where', label: 'Where this cursor is used', kind: 'choice', default: 'all', level: 'standard',
  options: [{ value: 'all', label: 'On all my screens' }, { value: 'here', label: 'Only on this screen' }] });
/** Has this screen a cursor of its own? */
export const cursorIsHere = (own) => some(own).length > 0;
/** The cursor in force: the screen's own answers, then the person's, then what was picked on this device with nobody known. */
export const cursorInForce = ({ own, person, device } = {}) => ({ ...(device || {}), ...(person || {}), ...(own || {}) });
/** What to write for a pick: `{ own?, person?, device? }`, whole rows. `person` is null where the screen has nobody. */
export function cursorPick(change, { own, person = null, device } = {}) {
  if (!person) return { own: { ...own, ...change }, device: { ...device, ...change } };
  return cursorIsHere(own) ? { own: { ...own, ...change } } : { person: { ...person, ...change } };
}
/** "Only on this screen" keeps the cursor showing as this screen's; "On all my screens" gives it to the person. */
export function cursorWhere(where, rows = {}) {
  const now = cursorInForce(rows);
  const shown = Object.fromEntries(PICKED.map((k) => [k, now[k] ?? CURSOR_DEFAULTS[k]]));
  if (where === 'here') return { own: { ...rows.own, ...shown } };
  const own = { ...rows.own };
  for (const k of PICKED) delete own[k];      // (how far a spoken "cursor left" goes is kept beside these, and stays)
  return { own, person: { ...rows.person, ...shown } };
}

// A ring is drawn as a ring rather than a filled circle on purpose: it does not hide what it is
// pointing at, which matters when the thing under it is a photograph of somebody's family.
// Every style carries a dark outline as well as its color, so it reads against a white sheet
// and a night sky without the person having to change it — the "do not use color alone" rule
// in module-input-spec, applied to contrast rather than meaning.
function paint(el, cfg) {
  const size = Math.max(8, Number(cfg.size) || CURSOR_DEFAULTS.size);
  const color = String(cfg.color || CURSOR_DEFAULTS.color);
  const style = STYLES.includes(cfg.style) ? cfg.style : CURSOR_DEFAULTS.style;
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  el.style.marginLeft = `${-size / 2}px`;
  el.style.marginTop = `${-size / 2}px`;
  el.dataset.style = style;
  el.style.setProperty('--cur-color', color);
  el.style.setProperty('--cur-ring', `${Math.max(2, Math.round(size / 11))}px`);
}

export function mountCursor(root, {
  bus,
  aimTopic = 'input/aim',
  settings = () => ({}),
  // The aim handle, if there is one. Used ONLY to place the cursor at the last known aim on
  // mount — a person whose movement is slow and effortful should not have to move again just
  // because a panel was swapped underneath them.
  aim = null,
  systemDrawn = SYSTEM_DRAWN,
  documentRef = (typeof document !== 'undefined' ? document : null),
  view = (typeof window !== 'undefined' ? window : null),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  if (!root) throw new Error('mountCursor: a root element is required');
  if (!bus) throw new Error('mountCursor: a bus is required');

  // The dot and the progress arc are CHILDREN rather than pseudo-elements because both have to
  // be addressed from script — the dot so `halo` can exist without a fourth `::before` fight
  // with `crosshair`, and the arc so a dwell can drive it every 100ms without touching the
  // stylesheet.
  root.innerHTML = '<div class="cur" data-cur hidden aria-hidden="true">'
    + '<i class="cur-dot"></i><i class="cur-fill" data-fill hidden></i></div>';
  const el = root.querySelector('[data-cur]');
  const fillEl = root.querySelector('[data-fill]');

  // *** STRUCTURE INLINE, APPEARANCE IN CSS — and the split is a safety one. ***
  //
  // Everything about how the cursor LOOKS lives in modules.css, which is right: it is design,
  // it wants to be themeable, and it is easy to read there. But three properties are not
  // decoration, and a page that mounts this without that stylesheet would be actively broken
  // rather than merely plain:
  //
  //   pointer-events:none — WITHOUT THIS THE CURSOR EATS EVERY CLICK on the screen it is
  //                         pointing at. It is a big element that follows the pointer, so it
  //                         sits under the mouse by definition. Caught by a test whose page
  //                         did not load the stylesheet, which is exactly the situation this
  //                         guards against.
  //   position:fixed      — otherwise it is in normal flow and shoves the page around.
  //   z-index             — otherwise it is drawn under the thing it is pointing at.
  //
  // So those three are set here where they cannot go missing, and the stylesheet may restate
  // them harmlessly.
  el.style.position = 'fixed';
  el.style.pointerEvents = 'none';
  // THE NUMBER COMES FROM THE SCALE, THE ASSIGNMENT STAYS INLINE. `LAYERS.cursor` is a JS
  // constant, so this still works on a page whose stylesheet failed to load -- which is the
  // situation the comment above says this guards against, and `var(--z-cursor)` would resolve
  // to nothing there and drop the z-index entirely.
  el.style.zIndex = String(LAYERS.cursor);
  let idleTimer = null;
  let at = null;                 // last aim actually drawn
  let systemHidden = false;
  let asleep = false;            // put away because the mouse is still; its place (`at`) is kept
  let drawnAs = '';              // the settings and window it was last drawn with (see `refresh`)

  const cfg = () => ({ ...CURSOR_DEFAULTS, ...(settings() || {}) });

  // The system pointer is hidden on the DOCUMENT rather than on our root, because our root is
  // `pointer-events:none` and the pointer is never over it — styling ourselves would do
  // nothing at all. Restored on destroy, and only ever touched when the setting asks.
  function syncSystem(want) {
    const body = documentRef?.body;
    if (!body) return;
    if (want && !systemHidden) { body.dataset.hideSystemCursor = '1'; systemHidden = true; }
    else if (!want && systemHidden) { delete body.dataset.hideSystemCursor; systemHidden = false; }
  }

  function hide() { el.hidden = true; }

  // Should this aim be drawn? An unknown `show` value draws it rather than not — a cursor that
  // silently vanished because a setting was mistyped is much harder to diagnose than one that
  // is unexpectedly present.
  function wanted(a, c) {
    if (c.show === 'never') return false;
    if (c.show === 'tracking') return !!a && !systemDrawn.includes(a.device);
    return true;
  }

  const look = () => JSON.stringify([cfg(), view?.innerWidth, view?.innerHeight]);
  // A browser says "the mouse moved" when the PAGE moves under a still one: every new picture, every line that scrolls by. Those carry
  // the same spot, and counting them would keep the cursor up all day on just the screens this is for.
  const still = (a) => !!a && !!at && a.device === MOUSE_DEVICE && at.device === MOUSE_DEVICE && a.x === at.x && a.y === at.y && (asleep || !el.hidden);
  // A press without a move is somebody there.
  const onDown = (e) => { if (asleep && e.pointerType === 'mouse') { try { place(at); } catch { /* never fatal */ } } };
  documentRef?.addEventListener?.('pointerdown', onDown, { capture: true, passive: true });

  function place(a) {
    const c = cfg();
    const want = wanted(a, c);
    asleep = false;
    clearTimer(idleTimer); idleTimer = null;      // first: one left running after it was turned off would still take the arrow away
    syncSystem(!!c.hideSystem && want);
    // No aim (a finger lifted: aim.js `release`) forgets the last one too, so `refresh()` on a settings change
    // cannot bring the ring back where nobody is pointing any more.
    if (!a) at = null;
    if (!want || !a) { hide(); return null; }
    const w = Number(view?.innerWidth) || 0;
    const h = Number(view?.innerHeight) || 0;
    if (!w || !h) { hide(); return null; }
    paint(el, c);
    el.style.left = `${a.x * w}px`;
    el.style.top = `${a.y * h}px`;
    el.hidden = false;
    at = { ...a };
    drawnAs = look();

    const own = settings()?.idleMs;
    const mouse = a.device === MOUSE_DEVICE;
    const idle = Math.max(0, Number(own ?? (mouse ? c.restMs : IDLE_BY_DEVICE[a.device]) ?? CURSOR_DEFAULTS.idleMs) || 0);
    if (idle > 0) idleTimer = setTimer(mouse ? function rest() {
      // Not in the middle of a dwell: holding still IS the press then, and its ring is how somebody sees it coming.
      if (el.dataset.dwelling === '1') { idleTimer = setTimer(rest, idle); return; }
      asleep = true;
      hide();
      syncSystem(true);          // the computer's own arrow with it: a small one left behind is still a cursor on the picture
    } : hide, idle);
    return at;
  }

  // An overlay must never be able to break the screen it is drawn on — the same catch
  // press_overlay uses, and for the same reason.
  const off = bus.subscribe(aimTopic, (a) => { try { if (!still(a)) place(a); } catch { /* never fatal */ } });

  // Pick up an aim that already happened, so a freshly mounted shell is not blank.
  const seed = aim?.latest?.();
  if (seed) { try { place(seed); } catch { /* never fatal */ } }

  return {
    place,                                   // exposed so a settings preview can move it
    hide,
    at: () => (at ? { ...at } : null),
    isVisible: () => !el.hidden,

    /**
     * *** HOW FAR THROUGH A DWELL, DRAWN ON THE CURSOR ITSELF. ***
     *
     * `input_dwell.js` reports progress and nothing in this repo drew it, which made dwell a
     * feature you had to already trust: hold still, see nothing, get a click at some point.
     * The whole reason a person can use dwell is that they can see it coming and move away
     * before it fires — an unindicated dwell is an input somebody has to guess the timing of,
     * and for the person this is for, guessing is the thing that does not work.
     *
     * Drawn as a conic sweep FILLING the ring rather than as a second shape, so the thing
     * growing is the cursor they are already looking at. `p` is 0..1; anything at or below 0
     * hides it entirely, so a screen with no dwell running is exactly the cursor it was.
     */
    progress(p) {
      const v = Math.max(0, Math.min(1, Number(p) || 0));
      if (!fillEl) return v;
      if (v <= 0) { fillEl.hidden = true; el.dataset.dwelling = ''; return 0; }
      fillEl.hidden = false;
      el.dataset.dwelling = '1';
      fillEl.style.setProperty('--cur-turn', `${v}turn`);
      return v;
    },
    // Re-read the settings without waiting for the next movement, so changing the size in a
    // panel shows the new size immediately rather than the next time somebody moves.
    // A row written for some other reason is not a change of the cursor's, and does not wake it.
    refresh: () => (still(at) && look() === drawnAs ? at : place(at)),
    isAsleep: () => asleep,
    destroy() {
      clearTimer(idleTimer);
      documentRef?.removeEventListener?.('pointerdown', onDown, { capture: true });
      try { off(); } catch { /* already gone */ }
      syncSystem(false);
      root.innerHTML = '';
    },
  };
}
