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
// SECTION BY SECTION, FOR A LONG PAGE (`sections`, row 2.854). One trip round the Devices tab was about 140 presses, and with two
// switches there is no going back. So a walk given `sections` lights a whole section first: a turn goes to the next section, a
// press goes in, and past the last thing inside is the section itself again, so somebody with only two switches gets out by
// going on. A section inside a section (one row of a table, in its card) is walked the same way.
//   FOR: every section is a few presses away, and no Back is needed. The library and Your people scan in rows this way too.
//   AGAINST: one more press to reach anything, and one more thing to learn. So a section holding one control is that control
//     (picture_picker's rule), and a short panel leaves `sections` out and walks one at a time as before.
//   WHERE THE LIGHT IS SAYS WHAT LEVEL IT IS ON: nothing else is kept, so a page that redraws cannot leave the two disagreeing.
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

/** ...and this as well on a whole section, where a press goes in and presses nothing (buttons.css draws it dashed). */
export const WALK_IN = 'is-walk-in';
/** What counts as a section on the site's own pages: what is already drawn as one, and anything marked. A drop-down's open list
 *  is one too: it opens on what is chosen now, and going round it reaches the choices above that. */
export const WALK_SECTIONS = 'section, fieldset, details, tr, .h-card, [data-ask-in-place], [data-walk-section]';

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
  // On the bar just now, and put away here (panel_buttons.js createMarkedButtons): the bar shows the light, and a press still reaches it.
  if (el.matches('[data-bar-carried] [data-bar]')) return true;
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
 *   `sections`  what counts as a section (WALK_SECTIONS); absent, every stop one at a time
 *   `leave`     stops whose press also leaves their section: a tab, whose page is what the person wants next
 *   `keep`      true: a panel that draws itself again keeps its light, in the same place, without the next press (which only lights
 *               a light that is gone). The site's own pages do it themselves (page_switch.js: they have more to decide)
 *   `within`    () => a window open over the page, whose stops are then the only ones; null when there is none
 *   A LIST THAT CAN GROW marks each thing in it `data-walk-key="<its id>"`: drawn again, the light stays on that thing rather than
 *   in that place. Without it, a note arriving at the top put the light on the note above, and the next press would change that one.
 *   `onPress`   (el) => true to say "handled": a page with its own idea of what a stop's press does
 * Returns { next, prev, select, current, stops, light, clear, destroy }.
 */
export function createControlWalk(root, { selector = WALK_SELECTOR, lit = WALK_LIT, wrap = true, follow = true,
  onPress = null, sections = null, leave = null, within = null, keep = false } = {}) {
  let cur = null;          // the lit element: a stop, or a section
  let curAt = -1;          // where it was, for a redraw that took it away
  let curIn = false;       // it is a section
  let curKey = null;       // the thing in a list it is in (`data-walk-key`), and which of that thing's stops it is
  let curNth = 0;
  let gone = false;
  const stops = () => walkStops(within?.() || root, { selector });
  function paint(el) {
    for (const o of root?.querySelectorAll?.(`.${lit}`) || []) if (o !== el) o.classList.remove(lit, WALK_IN);
    cur = el || null;
    curIn = false; curKey = null;
    if (!cur) { curAt = -1; return null; }
    const list = stops();
    curAt = list.indexOf(cur);
    if (curAt < 0 && sections && cur.matches(sections)) { curIn = true; curAt = list.findIndex((s) => cur.contains(s)); }
    const thing = cur.closest('[data-walk-key]');
    if (thing) { curKey = thing.dataset.walkKey; curNth = curIn ? 0 : list.filter((s) => thing.contains(s)).indexOf(cur); }
    cur.classList.add(lit);
    cur.classList.toggle(WALK_IN, curIn);
    // A section taller than most of the window is shown from its top (0.7: buttons.css keeps 15% clear above and below).
    let tall = false;
    try { tall = curIn && cur.getBoundingClientRect().height > 0.7 * cur.ownerDocument.documentElement.clientHeight; } catch { /* not in a page */ }
    try { cur.scrollIntoView?.({ block: tall ? 'start' : 'nearest', inline: 'nearest' }); } catch { /* an old browser */ }
    return cur;
  }

  // ---- section by section ----
  /** The page as it is now. A section counts when it holds two stops or more, and not when it holds just what the one round it does. */
  function plan() {
    const list = stops();
    const held = new Map();
    for (const s of list) for (let p = s.parentElement; p && p !== root; p = p.parentElement) if (p.matches(sections)) held.set(p, (held.get(p) || 0) + 1);
    const isSection = (p) => {
      const n = held.get(p) || 0;
      if (n < 2 || n >= list.length) return false;
      for (let q = p.parentElement; q && q !== root; q = q.parentElement) if (held.has(q)) return held.get(q) !== n;
      return true;
    };
    const real = new Set([...held.keys()].filter(isSection));
    const up = (el) => { for (let p = el.parentElement; p && p !== root; p = p.parentElement) if (real.has(p)) return p; return root; };
    /** What is walked inside `box`, in order: its own stops, and its sections as one thing each. */
    const inside = (box) => [...new Set(list.filter((s) => box.contains(s)).map((s) => {
      let top = s;
      for (let p = up(s); p !== box && p !== root; p = up(p)) top = p;
      return top;
    }))];
    /** What is lit when what was lit has been drawn away: what is in its place, a section for a section. */
    const place = () => {
      if (curAt < 0 || !list.length) return null;
      const same = curKey === null ? [] : list.filter((x) => x.closest('[data-walk-key]')?.dataset.walkKey === curKey);
      const s = same.length ? same[Math.min(curNth, same.length - 1)] : list[Math.min(curAt, list.length - 1)];
      return curIn && up(s) !== root ? up(s) : s;
    };
    return { list, up, inside, place, has: (el) => !!el && (list.includes(el) || real.has(el)), isSection: (el) => real.has(el) };
  }
  function stepSections(dir) {
    const p = plan();
    if (!p.list.length) return paint(null);
    let at = cur;
    if (!p.has(at)) {
      at = p.place();
      if (!at) { const all = p.inside(root); return paint(dir > 0 ? all[0] : all[all.length - 1]); }
      if (dir > 0) return paint(at);
    }
    const box = p.up(at);
    const all = p.inside(box);
    const to = all.indexOf(at) + dir;
    if (to >= 0 && to < all.length) return paint(all[to]);
    if (box !== root) return paint(box);                 // past either end: out, onto the section itself
    return paint(wrap ? all[dir > 0 ? 0 : all.length - 1] : at);
  }
  function selectSections() {
    const p = plan();
    if (!p.list.length) return null;
    if (!p.has(cur)) return paint(p.place() || p.inside(root)[0]);
    if (p.isSection(cur)) return paint(p.inside(cur)[0]);
    const el = cur;
    press(el);
    if (leave && el.matches(leave) && cur === el && root.contains(el)) {
      const box = plan().up(el);
      if (box !== root) paint(box);
    }
    return el;
  }

  function step(dir) {
    if (sections) return stepSections(dir);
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
    if (sections) return selectSections();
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
  // Nothing to light yet (a panel reading its file): `cur` stays, and the next drawing is asked again.
  const redrawn = keep && root ? new (root.ownerDocument.defaultView.MutationObserver)(() => {
    if (!cur || root.contains(cur)) return;
    if (sections) { const at = plan().place(); if (at) paint(at); return; }
    const list = stops();
    if (list.length) paint(list[Math.max(0, Math.min(curAt, list.length - 1))]);
  }) : null;
  redrawn?.observe(root, { childList: true, subtree: true });
  return {
    next: () => step(1),
    prev: () => step(-1),
    select,
    current: () => (cur && root?.contains(cur) ? cur : null),
    stops,
    light: (el) => paint(el && (stops().includes(el) || (sections && plan().isSection(el))) ? el : null),
    clear: () => paint(null),
    destroy() {
      gone = true;
      redrawn?.disconnect();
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
