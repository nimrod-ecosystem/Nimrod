// notify_stop.js -- THE POP-UP AND THE CORNER NOTICES, IN THE SWITCH LAP (2026-12-02).
//
// The gap (found 2026-12-01, HK 2): a notification shown as the pop-up over the dashboard, or as a notice in the corner,
// had OK and its answers for a pointer only. A switch, a key or the Dial could not reach them; only the Notifications
// MODULE swapped into a space was walked. For somebody who uses a switch, "Robin: come here" could be heard and seen and
// not answered.
//
// WHAT THIS DOES: while at least one of those notices is up (notify_host.js draws them into the screen's own pop-up and
// its notice column), the switch lap has ONE MORE STOP, "the notices". On it, a turn (next / prev) lights each answer and
// OK in turn, across every notice up, in reading order; a press presses the lit one (control_walk.js, the one walk every
// page-module shares, so the first press lights and does not press). When the last notice goes, the stop goes, and focus
// goes back to the panel it came from.
//
// WHY A STOP IN THE LAP AND NOT THE CALL NOTICE'S WAY (call_notice.js: while it rings, every verb is the notice's).
// A call rings for two minutes and answering it is the point; a notification can wait thirty (notify.js KEEP_MIN), and
// while it waits the person may be in the middle of a game or a photo. Taking every verb for that long would leave a
// switch user unable to do anything else until they answer or it goes: the undismissable-gate failure in a softer form.
// As a stop, nothing they were doing is interrupted, and the notice is one lap away. AGAINST: one lap away is presses,
// for somebody whose every press is effort, and the call notice's way would be zero. The lap is short (a dashboard has a
// few panels), and a person who wants it sooner can bind "Panel" (focus-next) and get there in one.
//
// WHERE IN THE LAP: LAST, after the panels and the room's pieces. FOR first: the lap runs front to back (arrangement.js
// `focusRing`) and the pop-up is in front of everything. BUT the router focuses the lap's FIRST stop whenever nobody has
// chosen one (input_router.js `focused`), so first would put a screen nobody had pressed on straight onto the notices: its
// next "next photo" would light an answer instead. Last never changes what an untouched screen's press does, and from the
// last panel it is one step (the lap wraps). A guess, on Mike's list.
//
// FOCUS IS NOT MOVED TO IT WHEN IT ARRIVES. The next press after a notification arrives does what it did before (the next
// photo); argued: a press that changes meaning because something appeared is a press done blind. AGAINST: a switch user
// has to go round. Same reasoning as the room's pieces (arrangement.js "WHERE IN THE LAP").
//
// NOTHING WAITS ON IT. With nobody pressing, every notice still goes by itself when it is too old, and the stop with it.

import { createControlWalk, walkVerbs } from './control_walk.js';

/** The stop's id in the lap, and the type the router routes for it: the Notifications module's three verbs. */
export const NOTIFY_STOP_ID = 'notify:notices';
export const NOTIFY_STOP_TYPE = 'notifications';
/** What is a stop inside it: the buttons of the notifications the screen draws (answers, OK; never Do not disturb's). */
export const NOTIFY_STOP_SELECTOR = '.notify-live .notify-btn';

/** Where the screen's own host draws them: its pop-up and its notice column, both directly in the screen's root. */
export function notifyRoots(host) {
  if (!host || typeof host.querySelectorAll !== 'function') return [];
  return [...host.querySelectorAll(':scope > .notify-pop, :scope > .live-notices')];
}

/**
 * bus      the screen's bus (the router publishes the stop's verbs on its instance topics)
 * host     the screen's root element (where notify_host.js puts the pop-up and the notice column)
 * onGone   told when the stop goes while it had the focus, so the screen puts the focus back
 * Returns { ring(list), focus(id), sync(), live(), focused(), walk, destroy }.
 */
export function createNotifyStop({ bus, host, onGone = null } = {}) {
  const roots = () => notifyRoots(host);
  // The walk over two places at once (the pop-up and the column), as one root: the walk only asks a root for its
  // controls and whether it holds an element. A real root (the screen's) would let the walk take the lit look off
  // every other walk on the screen.
  const union = {
    querySelectorAll: (sel) => roots().flatMap((r) => [...r.querySelectorAll(sel)]),
    contains: (n) => roots().some((r) => r === n || r.contains(n)),
  };
  const walk = createControlWalk(union, { selector: NOTIFY_STOP_SELECTOR, follow: false });
  let on = false;
  let torn = false;
  const live = () => !torn && walk.stops().length > 0;

  // The "which one" look: the pop-up's box, and each notification notice in the column, while the stop has the focus.
  function paintRing() {
    for (const r of roots()) {
      const els = r.classList.contains('notify-pop') ? [r] : [...r.querySelectorAll(':scope > .notify-live')];
      for (const el of els) { if (on) el.dataset.scanStop = '1'; else delete el.dataset.scanStop; }
    }
  }

  const offs = [];
  if (bus && typeof bus.subscribe === 'function') {
    const v = walkVerbs(NOTIFY_STOP_TYPE);
    const topic = (t) => (typeof bus.instanceTopic === 'function' ? bus.instanceTopic(NOTIFY_STOP_ID, t) : `${t}#${NOTIFY_STOP_ID}`);
    offs.push(bus.subscribe(topic(v.next), () => { if (live()) walk.next(); }));
    offs.push(bus.subscribe(topic(v.prev), () => { if (live()) walk.prev(); }));
    offs.push(bus.subscribe(topic(v.select), () => { if (live()) walk.select(); }));
  }

  return {
    /** The lap with the stop in it, last, while a notice is up; the lap unchanged otherwise. */
    ring: (list) => (live() ? [...(list || []), { id: NOTIFY_STOP_ID, type: NOTIFY_STOP_TYPE }] : list),
    /** The router's focus moved (to `id`): the ring goes on or off, and the lit button goes when it leaves. */
    focus(id) {
      const was = on;
      on = id === NOTIFY_STOP_ID && live();
      if (was && !on) walk.clear();
      paintRing();
    },
    /** After the host drew (a notice came or went): new notices get the ring; the last one going gives the focus back. */
    sync() {
      if (on && !live()) {
        on = false;
        walk.clear();
        paintRing();
        try { onGone?.(); } catch (err) { console.error('notify stop: giving the focus back', err); }
        return;
      }
      paintRing();
    },
    live,
    focused: () => on,
    walk,
    destroy() {
      torn = true;
      for (const off of offs) { try { off?.(); } catch { /* gone */ } }
      offs.length = 0;
      on = false;
      paintRing();
      walk.destroy();
    },
  };
}
