// control_walk.js -- ONE WALK THROUGH A PANEL'S CONTROLS (2026-11-30).
//
// Mike, 2026-11-29: "That's what I meant a long time ago when I said all the pages should be modules. There shouldn't
// really be any difference between the pages and modules in dashboards." For a page to be a module it has to answer
// the keys the way a module does: a turn (next / prev) moves through what is on it, a press (select) presses the lit
// thing. Every page-module so far wrote that walk itself (people.js, profile.js, devices.js, whats_new.js,
// voice_model.js: the same dozen lines each, five times). This is the walk once, for any panel whose controls are
// ordinary buttons, links and form fields, so a page needs no walk of its own to become a module.
//
// WHAT IS A STOP: a control a pointer could press, in the order it is read (document order: top to bottom, left to
// right as written). Buttons, links with an address, form fields, a fold's summary, anything with a button-like role,
// and anything marked `data-walk-stop`. NOT a stop: something disabled, hidden (`hidden`, `inert`, `aria-hidden`,
// not drawn at all, inside a closed fold), or marked `data-walk-skip` (with everything inside it).
//   Argued against a list each page keeps: a page that adds a button would have to remember to add it here too, and
//   a forgotten one is a control a switch user cannot reach with no error anywhere. Reading the page itself cannot
//   forget. AGAINST: a page may have stops nobody needs (a "learn more" link per row); `data-walk-skip` takes them out.
//
// WHAT A PRESS DOES: what a click does, for a button, a link, a tick box, a summary. For a field that takes typing
// (text, number), it puts the keyboard there (focus), because a click on a text box does nothing else either; the next
// turn moves on, so nobody is held in it. For a DROP-DOWN (2026-12-27) it lists the choices as buttons right after it, the
// light on the one it is now, and back on the drop-down after (ask_in_place.js `chooseInPlace` argues it).
//
// THE FIRST PRESS LIGHTS, IT DOES NOT PRESS. With nothing lit, `select` lights the first stop and stops there.
// Argued: a press that lands on a control the person never saw lit would press it blind (on a settings page, a
// Remove button). AGAINST: one extra press. Every other walk in the site does the same (the menu, the library).
//
// A pointer press on a stop moves the light to it (`follow`), so a mixed mouse-and-switch user carries on from where
// the mouse was. The lit stop is the element itself, not a number: a page that redraws keeps the light on the same
// control when it is still there, and on the stop in the same place when it is gone.
//
// Nothing here waits on anybody: a walk with no stops does nothing on a turn or a press.

import { chooseInPlace } from './ask_in_place.js';

export const WALK_SELECTOR = [
  'button', 'a[href]', 'input:not([type="hidden"])', 'select', 'textarea', 'summary',
  '[role="button"]', '[role="link"]', '[role="checkbox"]', '[role="switch"]', '[role="tab"]', '[role="menuitem"]',
  '[data-walk-stop]',
].join(',');

/** The class the lit stop wears: the site's one switch-scan look (`--scan-ring`), shared with every walk. */
export const WALK_LIT = 'is-scan';

/** The three verbs a page-module answers, as topics: `<type>/next`, `<type>/prev`, `<type>/select`. */
export const walkVerbs = (type) => Object.freeze({ next: `${type}/next`, prev: `${type}/prev`, select: `${type}/select` });

// A field that takes typing is FOCUSED by a press, a drop-down lists its choices; everything else is clicked.
const TYPED = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number', 'date', 'time', 'datetime-local',
  'month', 'week', 'color', 'range']);
function takesTyping(el) {
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') return TYPED.has(String(el.type || 'text').toLowerCase());
  return el.isContentEditable === true;
}

/** What a switch's press does on one stop: the keyboard into a field, a drop-down's choices as buttons, a click on anything else.
 *  `light(el)`: the caller's light, moved into a drop-down's list and back out. */
export function pressStop(el, { light = null } = {}) {
  if (!el) return;
  if (el.tagName === 'SELECT') { chooseInPlace(el, { light }).catch((err) => console.error('control walk: a drop-down', err)); return; }
  if (takesTyping(el)) { try { el.focus({ preventScroll: true }); } catch { el.focus?.(); } return; }
  el.click();
}

function usable(el, root) {
  if (el.closest('[data-walk-skip]')) return false;
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
  const off = el.closest('[hidden], [inert], [aria-hidden="true"]');
  if (off && root.contains(off)) return false;
  // Inside a closed fold, only its summary is drawn.
  const fold = el.closest('details');
  if (fold && !fold.open && !(el.tagName === 'SUMMARY' && el.parentElement === fold)) return false;
  // Not drawn at all (display:none anywhere above it), or drawn invisible.
  if (!el.getClientRects().length) return false;
  try { if (el.ownerDocument.defaultView.getComputedStyle(el).visibility === 'hidden') return false; } catch { /* no styles */ }
  return true;
}

/** The stops inside `root`, in reading order. */
export function walkStops(root, { selector = WALK_SELECTOR } = {}) {
  if (!root || typeof root.querySelectorAll !== 'function') return [];
  const ok = [...root.querySelectorAll(selector)].filter((el) => usable(el, root));
  // A stop inside another stop (a button inside a role="button" card) is reached through the outer one.
  const okSet = new Set(ok);
  return ok.filter((el) => {
    for (let p = el.parentElement; p && p !== root; p = p.parentElement) if (okSet.has(p)) return false;
    return true;
  });
}

/**
 * A walk over `root`'s controls.
 *   `selector`  what counts as a stop (WALK_SELECTOR)
 *   `lit`       the class the lit stop wears (WALK_LIT)
 *   `wrap`      true: past the last stop is the first again (every walk in the site wraps)
 *   `follow`    true: a pointer press on a stop moves the light there
 *   `onPress`   (el) => true to say "handled": a page with its own idea of what a stop's press does
 * Returns { next, prev, select, current, stops, light, clear, destroy }.
 */
export function createControlWalk(root, { selector = WALK_SELECTOR, lit = WALK_LIT, wrap = true, follow = true,
  onPress = null } = {}) {
  let cur = null;          // the lit element
  let curAt = -1;          // where it was, for a redraw that took it away
  let gone = false;
  const stops = () => walkStops(root, { selector });
  function paint(el) {
    for (const o of root?.querySelectorAll?.(`.${lit}`) || []) if (o !== el) o.classList.remove(lit);
    cur = el || null;
    if (!cur) { curAt = -1; return null; }
    cur.classList.add(lit);
    curAt = stops().indexOf(cur);
    try { cur.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } catch { /* an old browser */ }
    return cur;
  }
  function step(dir) {
    const list = stops();
    if (!list.length) return paint(null);
    let at = cur ? list.indexOf(cur) : -1;
    if (at < 0) {
      // Nothing lit: a turn forward lights the first, back the last. Lit but redrawn away: from where it was.
      if (curAt < 0) return paint(dir > 0 ? list[0] : list[list.length - 1]);
      at = Math.min(curAt, list.length) - (dir > 0 ? 1 : 0);
    }
    let to = at + dir;
    if (to >= list.length) to = wrap ? 0 : list.length - 1;
    if (to < 0) to = wrap ? list.length - 1 : 0;
    return paint(list[to]);
  }
  function press(el) {
    try { if (typeof onPress === 'function' && onPress(el) === true) return; } catch (err) { console.error('control walk: a press', err); }
    // The drop-down may be drawn again by its own change: then the light goes on what is in its place.
    const at = curAt;
    pressStop(el, { light: (to) => {
      if (gone) return;
      const list = stops();
      if (list.length) paint(list.includes(to) ? to : list[Math.max(0, Math.min(at, list.length - 1))]);
    } });
  }
  function select() {
    const list = stops();
    if (!cur || !list.includes(cur)) {
      // The first press lights (the header argues it); a lit stop redrawn away lights its place.
      if (!list.length) return null;
      return paint(list[Math.max(0, Math.min(curAt, list.length - 1))] || list[0]);
    }
    press(cur);
    return cur;
  }
  const onClick = (e) => {
    if (!follow) return;
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    const list = stops();
    const hit = list.find((s) => s === t || s.contains(t));
    if (hit) paint(hit);
  };
  root?.addEventListener?.('click', onClick, true);
  return {
    next: () => step(1),
    prev: () => step(-1),
    select,
    current: () => (cur && root?.contains(cur) ? cur : null),
    stops,
    light: (el) => paint(el && stops().includes(el) ? el : null),
    clear: () => paint(null),
    destroy() {
      gone = true;
      root?.removeEventListener?.('click', onClick, true);
      paint(null);
    },
  };
}

/**
 * The walk, answering a module's three verbs on its bus (`walkVerbs(type)`). Returns the unsubscribe.
 * `bus` is the panel's own (ctx.bus): a verb reaches the panel the input router has lit, and only it.
 */
export function bindWalk(bus, type, walk) {
  if (!bus || typeof bus.subscribe !== 'function' || !walk) return () => {};
  const v = walkVerbs(type);
  const offs = [
    bus.subscribe(v.next, () => walk.next()),
    bus.subscribe(v.prev, () => walk.prev()),
    bus.subscribe(v.select, () => walk.select()),
  ];
  return () => { for (const off of offs) { try { off?.(); } catch { /* gone */ } } };
}
