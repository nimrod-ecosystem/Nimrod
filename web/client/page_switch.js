// page_switch.js -- A PAGE THAT IS NOT A DASHBOARD ANSWERS A SWITCH (row 2.852, 2026-12-27).
//
// A dashboard turns keys, controllers and the person's own buttons into moves (input_runtime.js), and a panel walks its
// controls with them (control_walk.js). The stand-alone pages had neither, and somebody setting up a new device may land on
// the settings page first. This joins the two for a page, so a page needs no walk and no input code of its own.
//
// AN ORDINARY KEYBOARD STAYS ORDINARY. A person's own bindings and a connected controller always work. The keys Nimrod ships
// with do not, because on a page the arrows scroll, Tab moves, and Enter and Space press what the keyboard is on:
//   ENTER, with the keyboard on nothing, starts the light. While the light is on, Enter chooses and Space is Next. That is
//     what a two-switch box sends as it comes, so a box nobody has set up can reach Devices and be set up there.
//   SPACE is also Next when the person's own choice, or their switch setup, is Step through ("How you choose things").
//   The light goes out on Tab, Escape, or a press of the mouse or a finger: somebody is using the page the ordinary way.
//   FOR waiting for Enter, over Space starting it too: Space scrolls every page, and people with a keyboard use that.
//   AGAINST: a switch that sends Space, pressed first, only scrolls. So the page says which one starts (`SWITCH_HINT`).
//   A BUTTON CLICKED WITH THE MOUSE keeps the browser's keyboard on it, unseen. That counts as "on nothing" here, or a helper's
//     last click would leave the person's switches pressing that one button. The light starts on it, so the way on is short.
//
// A CLICK ON A CONTROL IS A CLICK, whatever a mouse button is bound to (input_pointer.js `ignore`; module_try.js has the bug
// this avoids). A switch that arrives as a mouse click moves the light when the pointer is over nothing that can be pressed.
//
// A WHOLE NEW VIEW, OR A WINDOW OVER THE PAGE, PUTS THE LIGHT OUT (`view`, `[data-walk-only]`), and the next press only lights
// the first thing there. Putting it in the same place, as after a small redraw, would be a trap: a call that ended as somebody
// pressed Mute would leave that press on "Video call", and one press too many on "Video call" would land on "Hang up".
//   AGAINST: for a moment nothing is lit. Any press lights it, and it presses nothing.
//   A window closed gives the light back to what opened it. While one is open the light walks only what is in it.
//
// WHILE THE PAGE SENDS PRESSES TO ANOTHER SCREEN (`away`; the Remote tab's "Send what I press"), the walk stops and the moves
// go on the page's bus, which that tab listens to.

import { createBus } from './bus.js';
import { mountInputRuntime, INPUTS_KEY } from './input_runtime.js';
import { DEFAULT_BINDINGS, isTyping } from './input_keyboard.js';
import { switchWalks } from './input.js';
import { VERBS, FOCUS_VERBS, verbTopic, PLAY_OR_NEXT_ACTION, PLAY_PAUSE_TOPIC } from './actions.js';
import { POINTER_DEVICE, TOUCH_DEVICE, pointerControl } from './input_pointer.js';
import { createState } from './state.js';
import { createProfilesClient } from './profile.js';
import { pickCurrent, readLastPerson } from './people.js';
import { createControlWalk, walkStops, WALK_SELECTOR, WALK_SECTIONS } from './control_walk.js';
import { CHOOSE_MODE_KEY, chooseModeFrom } from './settings_fields.js';

// What each move does here. A page is one panel, so "Next panel" is Next: somebody whose switch is set to it still gets on.
const MOVES = Object.freeze({ next: 'next', prev: 'prev', select: 'select', 'focus-next': 'next', 'focus-prev': 'prev' });
const MOVE_TOPICS = new Set(Object.keys(MOVES).map(verbTopic));
const ALL_VERBS = [...VERBS, ...FOCUS_VERBS].map((v) => v.id);
const ALL_TOPICS = new Set(ALL_VERBS.map(verbTopic));
const SPACE = 'key: ', ENTER = 'key:enter';

/** Is this binding one Nimrod ships with, unchanged? PURE. (Space's shipped action is read as one of two, input.js `meaningOf`.) */
export function isShippedKey(b) {
  if (!b || b.own === true || b.fromSwitch === true) return false;
  return DEFAULT_BINDINGS.some((d) => d.id === b.id && d.device === b.device && d.control === b.control
    && (d.actionId === b.actionId || (d.actionId === PLAY_OR_NEXT_ACTION && [verbTopic('next'), PLAY_PAUSE_TOPIC].includes(b.actionId))));
}

/** The line a page shows until the person has a switch set up. */
export const SWITCH_HINT = 'Using switches that send Space and Enter? Press Enter to start. Then Space moves on and Enter chooses. (beta)';

/**
 *   `root`       what the light walks
 *   `skip`       a selector for controls the light goes past
 *   `leave`      a selector for the page's tabs: pressing one puts the light back on the row, one turn from the tab's own page
 *   `bus`        the page's bus: the moves go there while `away()` is true
 *   `makeState`  (personId) => a handle on that person's bindings row, or null for the shipped keys only
 *   `view`       () => what the page is showing; when it changes the light goes out (above)
 *   `hint`       an element for `SWITCH_HINT`, shown while no switch is set up
 * Returns { setPerson, walking, current, runtime, destroy }.
 */
export function mountPageSwitch({ root, skip = '', leave = null, bus = null, makeState = null, away = () => false, view = () => null, hint = null,
  target = window, makeGamepads = undefined } = {}) {
  const doc = root.ownerDocument;
  const own = createBus();
  const selector = skip ? WALK_SELECTOR.split(',').map((s) => `${s}:not(${skip})`).join(',') : WALK_SELECTOR;
  function windowNow() { return [...root.querySelectorAll('[data-walk-only]')].pop() || null; }
  const walk = createControlWalk(root, { selector, follow: false, sections: WALK_SECTIONS, leave, within: windowNow });
  root.setAttribute('data-page-walk', '');

  let walking = false;        // the light is on
  let walked = false;         // it has been, on this visit: a switch is in use, so a text box lets its keys out (box_exit.js)
  let resume = null;          // the control the light, or the mouse, was last on
  let pointed = null;         // what the browser's keyboard is on because of a click
  let handle = null, offHandle = null, turn = 0, gone = false;
  let runtime = null;

  const isAway = () => { try { return !!away(); } catch { return false; } };
  const bindings = () => runtime?.input.listBindings() || [];
  const stepMode = () => chooseModeFrom((handle?.get?.() || {})[CHOOSE_MODE_KEY], { switchSetUp: switchWalks(bindings()) }).mode === 'step';
  const active = () => doc.activeElement;
  const free = () => { const el = active(); return !el || el === doc.body || el === doc.documentElement || el === pointed; };

  // May the keyboard act on this key now? The browser keeps every key this says no to.
  function hears(device, control) {
    const now = runtime.input.activeAt(device, control);
    const wanted = isAway() ? ALL_TOPICS : MOVE_TOPICS;
    if (now.some((b) => !isShippedKey(b) && wanted.has(b.actionId))) return true;
    if (!now.some((b) => isShippedKey(b) && wanted.has(b.actionId))) return false;
    if (isAway()) return free();
    if (control !== ENTER && control !== SPACE) return false;
    if (walking) return true;
    if (isTyping(active())) return walked;
    return free() && (control === ENTER || stepMode());
  }

  function stop() {
    if (!walking) return;
    walking = false;
    resume = walk.current() || resume;
    walk.clear();
  }
  function move(how) {
    if (!walking) {
      walking = walked = true;
      if (resume && walk.light(resume)) return;       // the first press lights, it does not press (control_walk.js)
    }
    dark = false;
    walk[how]();
    look();                  // the press may have drawn a text box in what was lit's place, and put the keyboard in it
    // Left with the light somewhere else, the browser's keyboard would still be in the text box.
    const at = active();
    if (at && isTyping(at) && at !== walk.current()) at.blur();
  }

  const offs = ALL_VERBS.map((id) => own.subscribe(verbTopic(id), (payload, _t, meta) => {
    if (isAway()) { stop(); bus?.publish(verbTopic(id), payload, meta); return; }
    if (MOVES[id]) move(MOVES[id]);
  }));

  // A PRESS OFTEN DRAWS ITS PART OF THE PAGE AGAIN, and the light went with it: seen in a browser, choosing what the box sends
  // left nothing lit until the next press. `select` on a light that is gone only puts it back in its place, it does not press.
  let shown = view(), over = windowNow(), back = null, dark = false;
  function look() {
    const v = view(), w = windowNow();
    if (v === shown && w === over) { if (walking && !dark && !walk.current()) walk.select(); return; }
    const closed = v === shown && !w;
    if (v === shown && !over) back = walk.current() || resume;
    shown = v; over = w;
    if (closed && !walking) { resume = back; return; }
    if (closed && walk.light(back)) { dark = false; return; }
    resume = null;
    if (walking) { walk.clear(); dark = true; }
  }
  const redrawn = new (doc.defaultView.MutationObserver)(look);
  redrawn.observe(root, { childList: true, subtree: true });

  const isControl = (e) => !!e.target?.closest?.(`${WALK_SELECTOR},label,[contenteditable]`);
  runtime = mountInputRuntime({ bus: own, modules: () => [], maps: {}, fallback: DEFAULT_BINDINGS, target,
    ignore: isControl, keyHears: hears, stepping: () => walking || walked || stepMode(), ...(makeGamepads === undefined ? {} : { makeGamepads }) });

  // Somebody is using the page the ordinary way.
  const onKey = (e) => { if (e.key === 'Tab' || e.key === 'Escape') { stop(); pointed = null; } };
  const onPoint = (e) => {
    if (e.nimrodCursor) return;
    const device = e.pointerType === 'touch' ? TOUCH_DEVICE : POINTER_DEVICE;
    if (isControl(e) || !runtime.input.hasBinding(device, pointerControl(e.button))) stop();
  };
  const onClick = (e) => {
    if (!(e.detail > 0)) return;                      // made by a key or by the light, not by a pointer
    pointed = active();
    const hit = walkStops(root, { selector }).find((s) => s === e.target || s.contains(e.target));
    if (hit) resume = hit;
    setTimeout(() => { if (!walking && !gone) walk.clear(); }, 0);   // a drop-down's list, answered by mouse, hands the light back
  };
  target.addEventListener('keydown', onKey, true);
  target.addEventListener('pointerdown', onPoint, true);
  target.addEventListener('click', onClick, true);

  function paintHint() {
    if (!hint) return;
    hint.textContent = SWITCH_HINT;
    hint.hidden = switchWalks(bindings());
  }

  // One at a time and only the last one asked for: two quick changes must not leave the first person's buttons in force.
  let line = Promise.resolve();
  function setPerson(id) {
    const mine = ++turn;
    line = line.then(async () => {
      if (gone || mine !== turn) return;
      const next = id && makeState ? makeState(id) : null;
      if (!next) { paintHint(); return; }
      const old = handle;
      try { offHandle?.(); } catch { /* gone */ }
      handle = next;
      await runtime.useState(next);
      try { old?.destroy?.(); } catch { /* gone */ }
      if (gone) return;
      offHandle = next.subscribe?.(() => paintHint()) || null;
      paintHint();
    }).catch((err) => console.error('page switch: a person', err));
    return line;
  }
  paintHint();

  return {
    setPerson,
    walking: () => walking,
    current: () => walk.current(),
    runtime,
    destroy() {
      gone = true;
      redrawn.disconnect();
      offs.forEach((off) => { try { off(); } catch { /* gone */ } });
      try { offHandle?.(); } catch { /* gone */ }
      target.removeEventListener('keydown', onKey, true);
      target.removeEventListener('pointerdown', onPoint, true);
      target.removeEventListener('click', onClick, true);
      walk.destroy();
      runtime.destroy();
      root.removeAttribute('data-page-walk');
    },
  };
}

/**
 * The same for a page that is not about one person: call, and the pages beside it. The buttons are those of the person chosen in
 * this browser on Home, else the login's first one, as on the settings page. Makes the hint too, as the first thing in `app`.
 * The light goes past two things (PASSED):
 *   a link that opens another tab: a switch has no way back from it;
 *   the "beta" banner, as the settings page's own banner is: it is first on the page, so it, and not Stop, was what the next
 *   press lit once a check-in had started (seen in a browser). AGAINST: a switch cannot put that banner away.
 * Returns what mountPageSwitch does.
 */
export const PASSED = 'a[target="_blank"], .beta-banner *';
export function mountAccountPageSwitch({ app, user = null, storage = undefined, root = app.ownerDocument.body, ...opts }) {
  const profiles = createProfilesClient({ user });
  const hint = app.ownerDocument.createElement('p');
  hint.dataset.switchHint = ''; hint.hidden = true;
  // As wide as the page under it: these pages are not all one width.
  const main = app.querySelector('main');
  if (main) hint.style.maxWidth = app.ownerDocument.defaultView.getComputedStyle(main).maxWidth;
  app.prepend(hint);
  const page = mountPageSwitch({ root, hint, skip: PASSED, view: () => app.dataset.view || '', makeState: (id) => createState({ url: profiles.personStateURL(id, INPUTS_KEY), user }), ...opts });
  page.ready = profiles.people().then((list) => page.setPerson(pickCurrent(list, readLastPerson(storage))?.id))
    .catch((err) => console.error('page switch: whose buttons', err));     // the shipped keys still work
  return page;
}
