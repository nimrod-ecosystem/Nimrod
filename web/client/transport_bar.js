// transport_bar.js — THE CHIPS ON A TRANSPORT BAR: which panels there are, which one is lit, and
// what pressing each one does. Step 6 Stage 3b (2026-09-30).
//
// Moved VERBATIM out of kiosk.js's `renderMods` so there is ONE implementation of the chips, drawn by
// two bars: the kiosk shell's own PLAIN bar (the one no dashboard can remove), and the transport bar
// MODULE a dashboard places (`modules/transport_bar.js`, Mike 2026-09-30: "They are modules ...
// placed in the dashboard"). Everything the chips read is handed in -- the arrangement's state, the
// input runtime (for which panels a switch can reach) and the three moves -- so the body below is the
// kiosk's own code, comments and all, apart from being at module level. The documented fixes it
// carries (G4 grid chips, G9 unplaced reachable, D16 no self-deleting chip, PRIORITY.md #3 stable
// order) are pinned by transport_test and re-proven by the step 6 revert harness against THIS file.
//
// *** AND THE NIMROD BUTTON (row 2.37, 2026-09-30), ALSO ONCE, FOR BOTH BARS. *** Mike (room_as_home
// §7.1.2): Nimrod the cat *"tells you about whatever you selected when you click on him."* On a room
// the room's own cat is that button; everywhere else it is this one, on the bar. `drawHelpButton` makes
// the button both bars show; `mountBarHelp` is the one cat a SHELL brings for it (the placed bar says
// SHELL_HELP and the shell's cat answers -- one cat per screen, not one per bar). "Cat help" off (the
// person's own setting, cat_guide.js) = NO BUTTON, not a button that does nothing.

import { readCatPrefs } from './cat_guide.js';
import { getManifest } from './module.js';
import { mountCatHelp, selectionFrom } from './cat_help.js';
import { panelVolumeFrom, toggleMutePatch } from './panel_sound.js';
import { verbTopic, BAR_SCAN_TOPIC } from './actions.js';
import { SHUFFLE_KEEPS } from './shell_verbs.js';
import { newWords } from './browser_translate.js';

export const HELP_ACT = 'help';

/** Is the Nimrod button offered? The person's "Cat help" (on by default). Unreadable = on. */
export function helpOn(storage) {
  try { return readCatPrefs(storage).help !== false; } catch { return true; }
}

/**
 * The Nimrod button, the same on both bars: put into `parent` before `before` (the gear, so the way
 * out stays last). `onPress` is what the bar does with it. Returns the button.
 */
export function drawHelpButton(parent, { before = null, onPress = null, doc = parent?.ownerDocument } = {}) {
  if (!parent || !doc) return null;
  const b = doc.createElement('button');
  b.type = 'button';
  b.dataset.act = HELP_ACT;
  b.className = 'k-help';
  // (2026-12-24) "Ask Nimrod": the words of the big button that sat over Home, which this one replaced.
  b.textContent = 'Ask Nimrod';
  b.title = 'Nimrod explains what is picked. Pick a panel or a setting, then press this button';
  b.setAttribute('aria-label', 'Ask Nimrod: explain what is picked');
  b.addEventListener('click', () => { try { onPress?.(); } catch (err) { console.error('transport bar: help', err); } });
  if (before && before.parentNode === parent) parent.insertBefore(b, before);
  else parent.append(b);
  return b;
}

/**
 * The shell's cat, for the bar's button: explains the picked thing -- an open menu's cursor row, a
 * selected thing that carries `data-help`, else the focused panel (`focused()`: an arrangement record,
 * `{ type, el }`), else the screen. Made on the first press (cat_help draws nothing until then anyway).
 * `output` is a getter: the shell's output bus can arrive after the bar does.
 */
export function mountBarHelp(host, { output = () => null, storage, focused = () => null, doc = host?.ownerDocument } = {}) {
  let cat = null;
  const proxy = {
    say: (...a) => output()?.say?.(...a),
    cancel: (...a) => output()?.cancel?.(...a),
  };
  function getSelection() {
    let s = null;
    try { s = selectionFrom(doc, { scope: host }); } catch { s = null; }
    if (s && s.kind !== 'screen') return s;
    let r = null;
    try { r = focused?.() || null; } catch { r = null; }
    return r ? { kind: 'module', type: r.type, el: r.el || null } : s;
  }
  return {
    /** Explain what is picked. Null when "Cat help" is off (or there is nowhere to stand). */
    explain() {
      if (!host) return null;
      if (!cat) {
        const opts = { output: proxy, screen: 'kiosk', getSelection, doc };
        if (storage !== undefined) opts.storage = storage;
        cat = mountCatHelp(host, opts);
      }
      return cat ? cat.explain() : null;
    },
    shown: () => !!cat?.shown(),
    close: () => cat?.close(),
    destroy() { try { cat?.destroy(); } catch { /* already gone */ } cat = null; },
  };
}

// ---------------------------------------------------------------------------------------------------
// *** PAUSE / PLAY, ONE BUTTON FOR WHATEVER PANEL IS SELECTED (2026-10-02). *** Drawn the same on both
// bars from the shell's state ({ can, paused, name }); the shell does the pausing (kiosk.js argues it).
// DIMMED, NEVER HIDDEN, when the selected panel has nothing to pause (D16: a button that vanishes costs a
// switch user a press to learn it went), and it says so in its title. A FIXED WIDTH, so "Pause" turning
// into "Play" never moves a button after it (PRIORITY.md #3's same-position rule).
export const PLAY_PAUSE_ACT = 'playpause';
export function paintPlayPause(btn, s = {}) {
  if (!btn) return;
  const can = !!(s && s.can);
  const paused = !!(s && s.paused);
  const name = (s && s.name) || 'the panel you picked';
  btn.disabled = !can;
  btn.textContent = paused ? '▶ Play' : '⏸ Pause';
  btn.setAttribute('aria-pressed', paused ? 'true' : 'false');
  btn.style.minWidth = '6.2em';
  btn.title = !can ? `${name} has nothing to pause` : paused ? `play ${name} again` : `pause ${name}`;
}

// *** STOP, REWIND, FAST FORWARD (Mike, 2026-11-08), both bars. *** Hidden unless the picked panel has them (`mediaControls`,
// the Music panel today), as the page pair is, so every other panel's bar and switch walk are as they were. Dimmed, not
// hidden, while that panel cannot act (nothing playing; a player that cannot jump), so they do not move under a switch.
// `root` holds the buttons; `s` is kiosk.js `mediaState()`, or null.
// (row 2.894) SOMETHING SOMEBODY BUILT has only the ones it answers, by its own words: `s.own` is { rewind: { label, near? } }.
// Their words, not "Rewind", because that is what the thing is called there; the sign beside them stays, so it is still known.
const OWN_MEDIA = { mediastop: ['stop', '⏹ ', ''], mediarewind: ['rewind', '⏪ ', ''], mediaforward: ['forward', '', ' ⏩'],
  mediatrackprev: ['track-prev', '⏮ ', ''], mediatracknext: ['track-next', '', ' ⏭'] };
export const OWN_MEDIA_VERBS = Object.freeze(Object.values(OWN_MEDIA).map(([verb]) => verb));
function paintOwnMedia(root, s) {
  for (const [act, [verb, before, after]] of Object.entries(OWN_MEDIA)) {
    const b = root?.querySelector?.(`[data-act="${act}"]`), it = s?.own?.[verb];
    if (!b) continue;
    if (!it) {                                       // back to its usual words, for the next panel
      if (b.dataset.words) { b.textContent = b.dataset.words; delete b.dataset.words; delete b.dataset.near; }
      if (s?.own) b.hidden = true;
      continue;
    }
    b.dataset.words ||= b.textContent;
    if (it.near) b.dataset.near = '1'; else delete b.dataset.near;        // a phone has it gray (screen_bar.js)
    b.hidden = false; b.disabled = false; b.textContent = `${before}${it.label}${after}`; b.title = `${it.label}, in ${s.name || 'the panel you picked'}`;
  }
  return !!s?.own;
}
export function paintMediaButtons(root, s) {
  if (paintOwnMedia(root, s)) return;
  const set = (act, off, title, label) => {
    const b = root?.querySelector?.(`[data-act="${act}"]`);
    if (!b) return;
    b.hidden = !s;
    b.disabled = !!off;
    if (title) b.title = title;
    if (label) b.textContent = label;
  };
  const name = s?.name || 'the panel you picked';
  const jump = s ? `${s.seekSec} seconds` : '';
  const seekWhy = !s?.playing ? 'nothing is playing' : (s?.canSeek ? '' : 'this plays somewhere that cannot jump from here');
  set('mediastop', !s?.playing, s?.playing ? `stop ${name}` : 'nothing is playing');
  set('mediarewind', !s?.canSeek, seekWhy || `back ${jump}`, s ? `⏪ Rewind ${s.seekSec}s` : null);
  set('mediaforward', !s?.canSeek, seekWhy || `on ${jump}`, s ? `Fast forward ${s.seekSec}s ⏩` : null);
  // (Mike, 2026-11-10) Previous track and Next track, the same way: shown with the others, dimmed when they cannot act.
  const one = !s?.playing ? 'nothing is playing' : 'this favorite has no other song to go to from here';
  set('mediatrackprev', !(s?.playing && s?.canPrev), s?.playing && s?.canPrev ? 'the song before this one' : one);
  set('mediatracknext', !(s?.playing && s?.canNext), s?.playing && s?.canNext ? 'the next song' : one);
}

// *** THE PERSON BUTTON (Mike, 2026-11-06, ruling 34; Design's who_is_here_bar_20261106). *** Who this screen is for, on the bar, and one
// press from changing it: "Who: Dana", "Who: Dana + 2" with players beside them, "Who?" with nobody. It opens the menu's existing page; a
// reload still does the switching (kiosk.js says why). HIDDEN, not dimmed, where it is not offered (a preview, a locked screen, the row
// turned off): there it can never do anything, so it should not cost a switch a stop. The first piece of Design's: the bar's views,
// Undo and playing together are not here yet.
//   THE ROW. FOR on by default: Mike asked for it, and an aide should see whose screen this is. AGAINST: one more stop on a one-switch
// walk, and a name on a bar that has run out of room. So it is a row, and a long name is cut short by kiosk.css, whole in its title.
export const WHO_ACT = 'who';
export const BAR_PERSON_KEY = 'barPerson';
export const BAR_PERSON_FIELD = Object.freeze({
  key: BAR_PERSON_KEY, label: 'The person button on the bar (who this screen is for)', kind: 'toggle',
  level: 'standard', default: true, onLabel: 'Shown', offLabel: 'Hidden',
});
/** The button's words: `name` the screen's person (or nothing), `others` how many more are playing. PURE. */
export function whoWords(name, others = 0) {
  const who = String(name || '').trim();
  const more = Number(others) > 0 ? ` + ${Number(others)}` : '';
  if (!who) return { label: more ? `Who: nobody${more}` : 'Who?', title: 'this screen is not for anybody yet: press to choose' };
  return { label: `Who: ${who}${more}`, title: `this screen is for ${who}${more ? `, with ${Number(others)} more playing` : ''}: press to change` };
}
/** Draw it on either bar. `s`: { label, title }, or null where it is not offered. */
export function paintWho(btn, s) {
  if (!btn) return;
  btn.hidden = !s;
  if (!s) return;
  if (newWords(btn, s.label)) btn.textContent = s.label;
  btn.title = s.title || '';
}

// ---------------------------------------------------------------------------------------------------
// *** BIGGER / SMALLER, FOR THE SELECTED PANEL (2026-10-02 evening). *** The panel corner's press
// (arrangement.js `promote`, kiosk.js `promotePanel`), on both bars: one level at a time, and at the top
// (the panel fills the screen) the same press goes back down, as the corner does. It is here because a
// corner is a small target in a panel's corner, and the bar is where a finger or a switch already goes.
// Drawn from the shell's state ({ can, smaller, name }); dimmed with no panel selected (D16). Fixed width,
// like Pause / Play, so the words changing never moves a button after it.
//   SMALLER IS ITS OWN BUTTON (2026-10-03). Mike, after the deploy: "Promote works now but there's no way to
// demote it." The one button said Smaller only at the screen level, so a panel filling its dashboard had no
// way back on either bar (and the corner said "fill the screen" too). Now Bigger is always one level up --
// dimmed at the top -- and Smaller, right after it, is one level down, live whenever anything is bigger and
// dimmed (never hidden, D16) otherwise. State: { can, top, promoted, name } (kiosk.js `biggerState`).
export const BIGGER_ACT = 'bigger';
export const SMALLER_ACT = 'smaller';
export function paintBigger(btn, s = {}) {
  if (!btn) return;
  const can = !!(s && s.can);
  const top = !!(s && s.top);
  const name = (s && s.name) || 'the panel you picked';
  btn.disabled = !can || top;
  btn.textContent = '⤢ Bigger';
  btn.style.minWidth = '6.2em';
  btn.title = !can ? 'no panel is picked' : top ? `${name} already fills the screen` : `make ${name} bigger, one step at a time`;
}
export function paintSmaller(btn, s = {}) {
  if (!btn) return;
  const on = !!(s && s.promoted);
  btn.disabled = !on;
  btn.textContent = '⤡ Smaller';
  btn.style.minWidth = '6.2em';
  btn.title = on ? 'make it smaller, one step at a time' : 'nothing is bigger now';
}

// *** MIRROR, DIMMED WITH NO CAMERA (row 2.191, 2026-11-02). *** Mirror shows the camera full screen; on a dashboard
// with no camera panel it used to look live and do nothing (kiosk.js `toggleMirrorFull` returned quietly), which is
// D16's "a button that does nothing" exactly. The shell says whether there is a camera (`mirror: { can, on }`).
export function paintMirror(btn, s = {}) {
  if (!btn) return;
  const can = !!(s && s.can);
  btn.disabled = !can;
  btn.setAttribute('aria-pressed', can && s.on ? 'true' : 'false');
  btn.title = can ? (s.on ? 'back from the camera, full screen (C)' : 'the camera, full screen (C)')
    : 'there is no camera on this dashboard';
}

// *** ✎ EDIT PANEL ON BOTH BARS (row 2.191, 2026-11-02). *** Mike: "I think edit and promote could maybe just go on the
// bar. Mouse users will use the bar. It's not just a switch thing. It's for everyone." The panel corner's ✎, for the
// picked panel. State { can, on, name } (kiosk.js `editPanelState`): dimmed with no panel picked (D16); while a panel is
// being edited it reads "Stop editing" and is pressed (aria-pressed), as the corner's ✎ does. Fixed width, so the words
// changing never moves a button after it.
export const EDIT_PANEL_ACT = 'editpanel';
export function paintEditPanel(btn, s = {}) {
  if (!btn) return;
  const on = !!(s && s.on);
  const can = on || !!(s && s.can);
  const name = (s && s.name) || 'the panel you picked';
  btn.disabled = !can;
  btn.textContent = on ? '✎ Stop editing' : '✎ Edit panel';
  btn.style.minWidth = '8.4em';
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.title = on ? 'stop editing' : can ? `edit ${name}, right where it is` : 'no panel is picked';
}

// ---------------------------------------------------------------------------------------------------
// *** SAVE AND ⇄ SWAP, ON BOTH BARS (row 2.109). *** The shell's state says what they can do (kiosk.js `saveState`,
// `swapState`): Save is dimmed until a panel was switched since the dashboard was saved, and then reads "Save •";
// Swap is dimmed while the picked panel has no "Quick swap with". Painted here, once, so the plain bar and a placed bar
// cannot disagree. Dimmed, never hidden (D16).
export function paintSave(btn, s = {}) {
  if (!btn) return;
  const n = Math.max(0, Number(s && s.n) || 0);
  btn.disabled = !n;
  btn.textContent = n ? 'Save •' : 'Save';
  btn.title = (s && s.title) || 'nothing has changed on this dashboard';
}
export function paintSwap(btn, s = {}) {
  if (!btn) return;
  btn.disabled = !(s && s.can);
  btn.textContent = '⇄ Swap';
  btn.title = (s && s.title) || 'the panel you picked has no quick swap (set it in its settings)';
}
/** (HK 2 c) "🔔 Set notifications": dimmed with no panel picked; pressed (aria-pressed) on the panel that is the space. */
export function paintNotifySpace(btn, s = {}) {
  if (!btn) return;
  const on = !!(s && s.on);
  btn.disabled = !(s && s.can);
  btn.textContent = on ? '🔔 Notifications here ✓' : '🔔 Set notifications';
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.title = (s && s.title) || 'no panel is picked';
}

// ---------------------------------------------------------------------------------------------------
// *** A PRESS THAT WAKES THE BAR IS NOT ALSO A PRESS ON IT (2026-10-02, late), BOTH BARS. *** Measured: a
// tap on the calculator's "=" where the hidden plain bar sat sent its click to `.k-controls`. Both bars come
// back on a press's pointerdown, and the rest of that press is hit-tested AGAIN -- a touch's tap at its point
// when it lifts, a mouse's release where it is -- by which time the bar is there. So the key the person was
// looking at and pressing lost the press: to the bar under a finger, to nothing at all under a mouse (its
// click goes to what the press and the release share). A mouse whose pointer is already near the bar has
// woken it before any press, so this is the touch screen's case most of all.
//
// WHERE THE PRESS GOES, ARGUED: to whatever was under it when it began, not nowhere. The bar was not on the
// screen when the press started, so what the person aimed at is what they could see -- a key, a photo, a
// game's button -- and the module under the finger is exactly as pressable as it looked. AGAINST: a person
// who taps the bottom edge only to call the bar up presses whatever is there too. But that is a visible,
// pressable thing they put their finger on; "a press does nothing" would make every first tap on a touch
// screen a dud, and teach that the screen ignores you. The press-only-wakes option is still there for
// anybody who wants it: a mouse near the bar, a key, or a switch wakes it without pressing anything.
//
// HOW: the bar sits out that one press -- `pointer-events:none`, inline, from its pointerdown until the press
// has been aimed. The click (which is hit-tested before it is dispatched) ends it; so does a cancelled press;
// and a release with no click after it (a drag, a long press) ends it `settleMs` later. (Should a release
// never be reported at all, the next press ends it: a bar is never left unpressable.)
// `WAKE_PRESS_SETTLE_MS`, argued rather than chosen: a tap's click comes straight after the finger lifts, but
// a browser that still waits to see whether a tap is the first of a double-tap holds it ~300 ms -- so 400
// covers that. It only matters when no click comes, and a person cannot see a bar appear, aim and press it
// again inside 400 ms. Not a setting: it answers "when has this press been delivered", which nobody chooses.
export const WAKE_PRESS_SETTLE_MS = 400;
/** The bar `el` sits out the press `ev` (the pointerdown that woke it). Returns a function that ends it now. */
export function sitOutWakePress(el, ev, { settleMs = WAKE_PRESS_SETTLE_MS } = {}) {
  const w = el?.ownerDocument?.defaultView;
  if (!w || !ev || ev.type !== 'pointerdown' || el.dataset.waking) return () => {};
  const prev = el.style.pointerEvents;
  el.dataset.waking = '1';
  el.style.pointerEvents = 'none';
  let t = null;
  const id = ev.pointerId;
  const done = () => {
    clearTimeout(t); t = null;
    w.removeEventListener('click', done, true);
    w.removeEventListener('pointerup', onEnd, true);
    w.removeEventListener('pointercancel', done, true);
    w.removeEventListener('pointerdown', onNext, true);
    if (!el.dataset.waking) return;
    delete el.dataset.waking;
    el.style.pointerEvents = prev;
  };
  const onEnd = (e) => {
    if (e && id !== undefined && e.pointerId !== id) return;
    clearTimeout(t);
    t = setTimeout(done, settleMs);
  };
  // The backstop, should a release never be reported: the next press means this one is over.
  const onNext = (e) => { if (e !== ev) done(); };
  w.addEventListener('click', done, true);
  w.addEventListener('pointerup', onEnd, true);
  w.addEventListener('pointercancel', done, true);
  w.addEventListener('pointerdown', onNext, true);
  return done;
}

// ---------------------------------------------------------------------------------------------------
// *** A LIVE CALL'S CONTROLS ON THE BAR (2026-10-02). *** From the call panel's own report
// (actions.js CALL_CONTROLS_TOPIC; modules/call.js): shown only while a call is live, gone the moment it
// ends. Each button says what pressing it DOES ("Mute my mic", then "Unmute my mic") and is lit while the
// thing is off, so somebody walking in can see why nobody hears them. A video control on an audio-only
// call is DIMMED rather than missing (D16). `send(payload)` is the bar's way to say CALL_CONTROL_TOPIC.
// The group is `display:contents` inside the bar's own row of buttons, so it wraps with them.
// *** AND HANG UP (call loadouts, 2026-10-09). *** Mike: "the transport bar has standard buttons for mic/cam on/off".
// The mic and camera were here; Hang up was not ("nothing on this bar is destructive", createBarScan's header).
// It is now, LAST in the group, when the host hands `hangUp` (the topic every Call panel and the call view hang up
// on, actions.js CALL_HANGUP_TOPIC). ONE PRESS with a pointer, as every call app has it. From a SWITCH OR A KEY (a
// click with no pointer behind it, `detail === 0` - the bar scan presses with `el.click()`), the first press only
// asks: "Press again to hang up", for HANG_CONFIRM_MS, and a second press inside it hangs up. Argued:
//   FOR asking every time: a hang-up cannot be undone. AGAINST, for a pointer: the person pointing at "Hang up"
//   meant it, and a second click on the most-used button in a call is the friction people leave apps over.
//   FOR asking from a switch: a select a moment late lands on whatever the scan lit next, and on a bar where Hang up
//   is the last stop that is a call ended by accident. If nobody presses again, nothing happens: the call goes on.
export const HANG_CONFIRM_MS = 5000;
export function drawCallControls(el, s, send, hangUp = null) {
  if (!el) return;
  el.innerHTML = '';
  const live = !!(s && s.live);
  el.hidden = !live;
  el.style.display = live ? 'contents' : 'none';
  if (!live) { if (el.__hangArm) { try { clearTimeout(el.__hangArm.timer); } catch { /* gone */ } el.__hangArm = null; } return; }
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'this call');
  const pct = Math.round((Number(s.volume) || 0) * 100);
  const b = (act, label, off, title, payload, disabled = false) => {
    const btn = el.ownerDocument.createElement('button');
    btn.type = 'button';
    btn.dataset.call = act;
    btn.textContent = label;
    btn.title = title;
    btn.style.minWidth = '7.4em';
    btn.disabled = !!disabled;
    if (off) btn.dataset.on = '1';
    btn.setAttribute('aria-pressed', off ? 'true' : 'false');
    btn.addEventListener('click', () => { if (!btn.disabled) { try { send?.(payload); } catch (err) { console.error('transport bar: call', err); } } });
    el.append(btn);
  };
  b('mic', s.mic ? 'Mute my mic' : 'Unmute my mic', !s.mic,
    s.mic ? 'they can hear this room — press to mute your microphone' : 'your microphone is muted — they cannot hear you',
    { mic: 'toggle' }, s.hasMic === false);
  b('speaker', s.speaker ? 'Mute speaker' : 'Unmute speaker', !s.speaker,
    s.speaker ? 'press to stop hearing them in this room' : 'their sound is muted in this room', { speaker: 'toggle' });
  b('their', s.theirVideo ? 'Hide their video' : 'Show their video', !s.theirVideo,
    !s.video ? 'this is an audio call: there is no video of them' : s.theirVideo ? 'show their name instead of their picture' : 'their picture is hidden',
    { theirVideo: 'toggle' }, !s.video);
  b('mine', s.myVideo ? 'Hide my video' : 'Show my video', !s.myVideo,
    !s.sending ? 'no camera is being sent on this call' : s.myVideo ? 'stop sending your camera — they will not see you' : 'they cannot see you — press to send your camera again',
    { myVideo: 'toggle' }, !s.sending);
  b('quieter', 'Call quieter', false, `the call is at ${pct}%`, { volume: -1 });
  b('louder', 'Call louder', false, `the call is at ${pct}%`, { volume: 1 });
  if (typeof hangUp === 'function') {
    const armed = !!el.__hangArm;
    const btn = el.ownerDocument.createElement('button');
    btn.type = 'button';
    btn.dataset.call = 'hangup';
    btn.textContent = armed ? 'Press again to hang up' : 'Hang up';
    btn.title = armed ? 'press again to end this call; wait and nothing happens' : 'end this call';
    btn.style.minWidth = '7.4em';
    if (armed) btn.dataset.on = '1';
    btn.addEventListener('click', (e) => {
      const disarm = () => { if (el.__hangArm) { try { clearTimeout(el.__hangArm.timer); } catch { /* gone */ } el.__hangArm = null; } };
      if (el.__hangArm || (e && e.detail > 0)) {
        disarm();
        btn.textContent = 'Hang up'; btn.title = 'end this call'; delete btn.dataset.on;
        try { hangUp(); } catch (err) { console.error('transport bar: hang up', err); }
        return;
      }
      // From a switch or a key: ask first. The label changes in place; the wait ends by itself.
      const timer = setTimeout(() => {
        el.__hangArm = null;
        if (btn.isConnected) { btn.textContent = 'Hang up'; btn.title = 'end this call'; delete btn.dataset.on; }
      }, HANG_CONFIRM_MS);
      el.__hangArm = { timer };
      btn.textContent = 'Press again to hang up';
      btn.title = 'press again to end this call; wait and nothing happens';
      btn.dataset.on = '1';
    });
    el.append(btn);
  }
}

// *** A PIECE OF THE ROOM, SELECTED (2026-10-02; Mike's list 09-30 ~1341). *** When the switch scan is on a
// piece of a dashboard's room (a door, the window -- arrangement.js `focusedTarget`), BOTH bars say so the
// same way, from here:
//   * the piece has its own chip, lit, with its name (`drawChips`, from `barModel`'s `piece`), and no panel's
//     chip is lit;
//   * Switch module is dimmed, its title saying why (`PIECE_SWITCH_TITLE`): a piece is not a panel;
//   * Back and Next -- the selected PANEL's previous / next thing -- are dimmed too (`paintPieceInert`). They
//     would do nothing (kiosk.js `panelSubject`), and a button that does nothing must say so (D16). Pause is
//     dimmed already: the shell reports it can't, for a piece.
/** The selected stop when it is a piece of the room (arrangement.js `focusedTarget`), else null. */
export function pieceOf(arr) {
  try { const t = arr?.focusedTarget?.(); return t && t.kind === 'piece' ? t : null; } catch { return null; }
}
export const PIECE_SWITCH_TITLE = (label) => `${label} is a piece of the room, not a panel. Switch module is for panels`;
// The buttons that act on the selected panel's content, dimmed while a piece is selected.
export const PIECE_INERT_ACTS = Object.freeze(['back', 'next']);
/** Dim `PIECE_INERT_ACTS` under `scope` while `piece` is selected (title says why); put them back after. */
export function paintPieceInert(scope, piece) {
  if (!scope || typeof scope.querySelector !== 'function') return;
  for (const act of PIECE_INERT_ACTS) {
    const b = scope.querySelector(`[data-act="${act}"]`);
    if (!b) continue;
    if (b.dataset.baseTitle === undefined) b.dataset.baseTitle = b.title || '';
    b.disabled = !!piece;
    b.title = piece ? `${piece.label} is picked: ${act === 'next' ? 'Next' : 'Back'} is for panels` : b.dataset.baseTitle;
  }
}
function drawPieceChip(modsEl, piece, focus) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'k-dot on k-piece';
  b.dataset.piece = piece.id;
  b.textContent = piece.label;
  b.setAttribute('aria-current', 'true');
  b.setAttribute('aria-label', `In the room: ${piece.label}, picked`);
  b.title = 'a piece of the room is picked: the select action presses it, and the ⚙ menu shows its options';
  // Pressed: it stays selected, as a panel's chip does.
  b.addEventListener('click', () => { try { focus?.(piece.id); } catch { /* it has gone */ } });
  modsEl.append(b);
}

/**
 * The model both bars draw from, read fresh from an arrangement (`arrangement.js`) and an input
 * runtime-like object (`{ router }`). Pure reads; nothing is kept.
 */
export function barModel(arr, runtime, { audio = null, order = BAR_ORDER_FIELD.default } = {}) {
  if (!arr) return null;
  // 2026-10-02: with the scan on a PIECE of the dashboard's room (arrangement.js `focusedTarget`), that piece
  // is what is lit -- its own chip, `piece` -- and no panel's.
  const piece = pieceOf(arr);
  return {
    layout: arr.layout(), profile: arr.profile() || { modules: [] }, slotRecs: arr.slotRecs,
    placedRecs: arr.placedRecs || [],             // Stage R: modules placed freely are panels too
    // `primary` is a place in the list; the panel itself, on a screen that shows one at a time, is `stageRec`.
    stageRec: arr.stageRec?.() || null, clockRec: arr.clockRec?.() || null,     // (the corner clock: it rings)
    behindRecs: [arr.ambientRec?.(), arr.cameraRec?.()].filter(Boolean),           // behind everything, and the corner camera: heard, and no button
    stageDefs: arr.stageDefs(), primary: arr.primary(), focusId: piece ? piece.id : arr.focusedRec()?.id,
    piece: piece ? { id: piece.id, label: piece.label } : null,
    runtime: runtime || null,
    focusPlaced: arr.focusPlaced, showUnplaced: arr.showUnplaced, showPrimary: arr.showPrimary,
    instanceTitle: arr.instanceTitle,
    order,                                        // how the panels are listed (`panelsInOrder`)
    audio,                                        // 2026-10-02: a TV's sound, on its chip
  };
}

// *** A TV'S SOUND, ON ITS CHIP (2026-10-02). *** Mike, on a TV in a room showing a live dashboard that
// plays sound: "It has to be accessible through the transport bar and settings menu." A panel that is a
// DASHBOARD (a TV, a billboard: modules/view.js nested) and has sound on it gets a second, small button
// right after its chip: "Sound" / "Muted", pressed to toggle the whole TV (panel_sound.js, the panel's own
// row, so the menu's rows and another device agree with it). Volume and each thing on the TV are the
// menu's Sound tab. Only dashboards: every sound-making panel getting one would double a bar that already
// has to fit nine chips on a small tablet (transport_test), and the menu has the rest.
const NESTED_TYPES = new Set(['dashboard', 'view']);
function drawSoundToggle(modsEl, rec, audio) {
  if (!rec || !NESTED_TYPES.has(rec.type) || !rec.state || !audio?.sourcesOf) return;
  let has = false;
  try { has = (audio.sourcesOf(rec.id) || []).length > 0; } catch { has = false; }
  if (!has) return;
  const row = rec.state.get?.() || {};
  const muted = panelVolumeFrom(row) === 0;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'k-dot-sound';
  b.dataset.soundFor = rec.id;
  let on = !!muted;
  b.textContent = muted ? 'Muted' : 'Sound';
  b.setAttribute('aria-pressed', muted ? 'true' : 'false');
  b.setAttribute('aria-label', `${rec.title || rec.type}: ${muted ? 'muted, press for sound' : 'sound on, press to mute'}`);
  b.title = muted ? 'sound off on this panel — press for sound' : 'press to mute this panel';
  b.addEventListener('click', () => {
    try { rec.state.set(toggleMutePatch(rec.state.get?.() || {})); } catch (err) { console.error('transport bar: sound', err); }
    on = !on;                     // kept here, not read off the button: the browser may have translated its word
    b.textContent = on ? 'Muted' : 'Sound';
  });
  modsEl.append(b);
}

// *** THE TRANSPORT BAR. ***
//
// This used to return immediately whenever a layout was present, on the reasoning that there
// is "nothing to switch between — it's all visible". That was true of SWITCHING and wrong
// about the bar: what Mike saw on the live site was `Screens · Next · Mirror · Hush · ⚙ · ⛶`
// with no per-module buttons at all (G4), on exactly the screens where naming a panel matters
// most — and it is why the gear could not show panel settings either, since both were reading
// the same missing concept.
//
// So on a grid the buttons still exist; pressing one MOVES FOCUS rather than swapping the
// stage, because on a grid there is nothing to swap. Same button, two meanings, and the
// difference is a property of the screen rather than of the control — which is what keeps it
// one bar instead of two.
// *** WHAT ORDER THE PANELS ARE LISTED IN (row 2.894, 2027-01-02, beta). *** Mike: "When you see the modules in the dashboards, when you see them
// on the transport bar, I think maybe that should go alphabetical too ... alphabetical would be easier to scan and find what you're looking for
// ... But there could be a setting somewhere". It was the order they were put on the dashboard, which nobody looking at the bar can see.
// FOR THE ALPHABET: a name is found without reading them all, and a panel put on or off the screen does not move the others (PRIORITY.md #3).
// AGAINST: a new module goes in the middle, so the ones after it move one along. That is once, when somebody changes the dashboard.
// Panel ▸ and the switch lap keep going across the screen as they did, so the lit button can jump about in this list as they go.
// NO "MOST USED": what is counted (kiosk.js `switchCounts`) is how often a module was CHOSEN from the library, not how often its panel is used, so
// a list by it would say something untrue. It would also move by itself, under a switch.
export const BAR_ORDER_KEY = 'barOrder';
export const BAR_ORDER_FIELD = Object.freeze({
  key: BAR_ORDER_KEY, label: 'The order of the modules on the bar', kind: 'choice', level: 'standard', default: 'name',
  options: Object.freeze([Object.freeze({ value: 'name', label: 'Alphabetical' }), Object.freeze({ value: 'place', label: 'As they are arranged on the dashboard' }),
    Object.freeze({ value: 'added', label: 'The order they were added' })]),
});
export const barOrderFrom = (row) => (BAR_ORDER_FIELD.options.some((o) => o.value === row?.[BAR_ORDER_KEY]) ? row[BAR_ORDER_KEY] : BAR_ORDER_FIELD.default);

/** The ids on a layout, across and then down: its panels in their slots, then those placed freely, a row at a time. PURE. */
export function placeOrder(layout) {
  const free = (layout?.placed || []).filter((e) => e?.id).map((e) => ({ id: e.id, x: Number(e.x) || 0, y: Number(e.y) || 0, h: Number(e.h) || 0 })).sort((a, b) => a.y - b.y);
  const rows = [];
  // Nobody lines panels up to the pixel: one that starts above the middle of the row's first is in that row.
  for (const e of free) { const r = rows[rows.length - 1]; if (r && e.y <= r[0].y + r[0].h / 2) r.push(e); else rows.push([e]); }
  return [...(layout?.slots || []).filter(Boolean), ...rows.flatMap((r) => r.sort((a, b) => a.x - b.x).map((e) => e.id))];
}
/** `list` in the order asked for. Two with one name, and those not on the screen when it goes by place, keep the order they were added. PURE. */
export function panelsInOrder(list, order, { nameOf = (d) => d.type, idOf = (d) => d.id, layout = null } = {}) {
  if (order === 'name') return [...list].sort((a, b) => String(nameOf(a)).localeCompare(String(nameOf(b)), undefined, { sensitivity: 'base', numeric: true }));
  if (order !== 'place' || !layout) return [...list];
  const at = new Map(placeOrder(layout).map((id, i) => [id, i])), of = (d) => at.get(idOf(d)) ?? at.size;
  return [...list].sort((a, b) => of(a) - of(b));
}

/** Draw the chips into `modsEl` (emptied first). `m` is a `barModel`. */
export function drawChips(modsEl, m) {
  if (!modsEl || !m) return;
  const { layout, profile, slotRecs, placedRecs = [], stageDefs, primary, focusId, runtime,
          focusPlaced, showUnplaced, showPrimary, instanceTitle, order } = m;
  modsEl.innerHTML = '';
  if (layout) {
    // *** ONE STABLE ORDER, FROM `profile.modules`, WHETHER A PANEL IS PLACED OR NOT. ***
    //
    // PRIORITY.md #3: "panels rearranging when focus changes, which violates the same-position
    // rule the whole product depends on."
    //
    // This used to draw every PLACED panel first and then every unplaced one, so the moment a
    // panel moved between those two groups the whole bar reshuffled. Measured on a five-panel
    // screen, pressing one off-screen chip:
    //
    //     Photos, Trivia, Word Forge, Quests, Pond  ->  Trivia, Word Forge, Photos, Pond
    //
    // Three buttons that had nothing to do with the swap moved under the finger. For somebody
    // scanning this bar with one switch, a button that moves is a press spent on the wrong
    // thing -- which is exactly what the same-position rule exists to prevent.
    //
    // (2027-01-02: now in the order chosen, `panelsInOrder` above. Alphabetical and added keep this rule.)
    // `profile.modules` is the stable identity order both halves were already derived from,
    // so ordering by it costs nothing and cannot reshuffle: being placed or unplaced becomes
    // a STATE the chip carries (`k-off`), not a position it moves to.
    //
    // *** ONLY PANELS THE ROUTER WILL ACTUALLY FOCUS GET A BUTTON. ***
    //
    // `reachable()` is the router's own list -- a module type absent from the verb map is
    // never focused, which is deliberate and documented there. The CLOCK was the standing
    // example (it declared no verbs until 2026-11-29): focusing a panel like that would
    // strand a switch on a panel with nothing to press.
    //
    // My first version listed every slot and produced a Clock button that did nothing when
    // pressed -- a control that lies about what it can do, which on this bar is worse than a
    // missing one: somebody with one switch spends a press finding out.
    //
    // *** D16, AND IT IS FIXED RATHER THAN ASKED ABOUT. ***
    //
    // A module with no verbs (quests, trivia, word forge...) HAD a chip while it was
    // unplaced, because pressing it did something real -- it brought the panel on screen.
    // The moment it landed it stopped being `reachable`, and its chip disappeared. **So
    // pressing a button deleted that button, and there was no way to send the panel back.**
    //
    // Chat, and this is the whole of it: *"a control that removes itself when pressed is the
    // failure mode Nimrod exists to prevent. Somebody using one switch cannot recover from
    // it, and on a bedside screen nobody is there to undo it... An empty control area is a
    // correct answer. A vanishing button is not."*
    //
    // So the chip STAYS, and `input_router.setFocus` now accepts any panel on the screen
    // while switch-cycling still visits only panels that answer a verb. What remains is the
    // honesty problem the original filter existed for -- a button must not lie about what it
    // can do -- and that is answered by SAYING SO on the chip rather than by removing it.
    const focusable = new Set((runtime?.router?.reachable?.() || []).map((m) => m.id));
    // Stage R: placed in a slot OR placed freely -- both are on the screen, both are focused by a press.
    const placedIds = new Set([...layout.slots.filter(Boolean), ...(layout.placed || []).map((p) => p.id)]);
    const recOf = (id) => slotRecs.find((r) => r.id === id) || placedRecs.find((r) => r.id === id);
    for (const def of panelsInOrder(profile.modules, order, { layout, nameOf: (d) => { const r = recOf(d.id); return r ? r.title || r.type : instanceTitle(d); } })) {
      // An unplaced camera is the mirror overlay, not a panel, the same exclusion `unplacedDefs` makes.
      // *** THE CLOCK GETS A BUTTON (2026-11-29). *** Mike: "Clock doesn't show up with the other modules in a
      // dashboard on the transport bar. It needs to so you can swap it in/out." It was left off twice over: an
      // unplaced clock is the corner clock, and a placed one answered no keys. It answers keys now (actions.js), so
      // a clock in a panel is a chip like any other (and Switch module swaps it out); an unplaced one is an off chip
      // that brings it into the panel you picked, out of its corner (arrangement.js `showUnplaced`).
      if (def.type === 'camera') continue;
      const placed = placedIds.has(def.id);
      if (placed) {
        const rec = recOf(def.id);
        if (!rec) continue;
        // NOT `continue` any more -- see D16 above. The chip is drawn either way, and says
        // which kind of chip it is instead of disappearing.
        const noControls = focusable.size && !focusable.has(rec.id);
        const b = document.createElement('button');
        b.className = 'k-dot' + (rec.id === focusId ? ' on' : '')
          + (noControls ? ' k-nover' : '');
        if (noControls) {
          b.title = 'nothing on this panel answers a button — pressing it puts the '
            + 'outline here, and the controls stay empty';
        }
        b.textContent = rec.title || rec.type;
        b.dataset.id = rec.id;
        b.addEventListener('click', () => focusPlaced(rec.id));
        modsEl.append(b);
        drawSoundToggle(modsEl, rec, m.audio);
      } else {
        const b = document.createElement('button');
        b.className = 'k-dot k-off';
        b.textContent = instanceTitle(def);
        b.dataset.id = def.id;
        b.title = def.type === 'clock'
          ? 'the small clock in the corner, or hidden — press to show it big, in the panel you picked'
          : 'not showing on this screen now — press to show it in the panel you picked';
        b.addEventListener('click', () => { showUnplaced(def); });
        modsEl.append(b);
      }
    }
    // A selected piece of the room: its own chip, last (after the panels, as in the switch lap).
    if (m.piece) drawPieceChip(modsEl, m.piece, focusPlaced);
    return;
  }

  // One at a time on this screen, so there is no arrangement to go by: that choice is the order they come up in.
  const titleOf = (d) => { try { return getManifest(d.type)?.title || ''; } catch { return ''; } };
  panelsInOrder(stageDefs.map((d, j) => [d, j]), order, { nameOf: ([d]) => titleOf(d) || d.type, idOf: ([d]) => d.id }).forEach(([d, j]) => {
    const b = document.createElement('button');
    b.className = 'k-dot' + (j === primary ? ' on' : '');
    // The module's own title ("YouTube", "Your people's cards"), as the classic path's chips use; its type, capitalised
    // by the CSS, only for a module with no title (2026-10-17: a page part's chip read "Page_people").
    const title = titleOf(d);
    b.textContent = title || d.type;
    if (title) b.style.textTransform = 'none';
    b.dataset.i = j;
    b.addEventListener('click', () => showPrimary(j));
    modsEl.append(b);
  });
}

// ===================================================================================================
// *** THE BAR BY SWITCH: A GROUP, THEN A BUTTON IN IT (2026-10-02; Mike's list 09-30 ~684, "Not built:
// Design's row/column switch scan of the bar"; Design's home-dashboard spec, "Row-column scanning"). ***
//
// Until now a switch could not press this bar at all: its buttons answered a pointer, and a switch reached
// the same things only through actions bound one by one. `BAR_SCAN_TOPIC` (actions.js; bindable) hands the
// bar the switch: next / prev / select / back walk IT instead of the panels, and the panels' router is
// paused meanwhile (the tray's, the menu's and the library's rule: one holder of the scan at a time).
//
// THE GROUPS, in the order the eye reads the bar (both bars draw them in this order, so DOM order IS it):
//   page       a host page's own buttons (Home: Modules, Save, Save as, History) -- only on Home
//   panels     the chips (and a TV's Sound, and a selected piece of the room)
//   call       a live call's controls -- only while a call is live, and gone the moment it ends
//   transport  Home, Back, Pause, Next, Panel, Switch module, Mirror, Hush: what acts on the content
//   menu       Nimrod, ⚙ and ⛶ -- the screen's own, last, where the plain bar has always kept them
// Argued: FOR five (Design drew "rows"; this bar is one row, so its rows are these runs of like buttons),
// each contiguous on screen so the dashed scope reads as one thing, and none so long the walk inside it
// is the old linear walk again. AGAINST splitting `transport` (8 stops) into "this panel" (Back, Pause,
// Next, Panel, Switch) and "the screen" (Home, Mirror, Hush): Home sits first and Mirror/Hush last, so the
// two halves would not be contiguous, and a group you cannot see as one block is worse than a longer one.
// Measured on a busy bar (4 page + 6 chips + 6 call + 8 + 3 = 27 stops): one at a time is up to 26 presses
// to the last, groups first at most 4 + 7 = 11.
//
// THE MODES -- a setting (`BAR_SCAN_FIELD`, on the person's row beside "How you choose things"):
//   rows  a group, then a button in it. The first press lights a GROUP, never a button; select goes into
//         it (its first button lit, nothing pressed); select presses; back comes out, and back from the
//         groups gives the switch back to the panels. A group with one button is pressed by the select
//         that would have gone into it (choice_picker.js's rule, so nobody learns two).
//   one   every button that can act, in the bar's order, the first press only lighting the first.
//   follow (the default) the person's "How you choose things": step through -> rows, point and click ->
//         one. Argued: FOR rows always -- only switch users scan this bar, and rows is fewer presses.
//         AGAINST, and it wins: the library already maps the same setting the same way (library.js
//         `scanMode`: step -> rows), and one rule across the product is what lets somebody learn it once.
//         The person who said "step through" is the person who said they use a switch; somebody who did
//         not gets the walk with nothing to learn, which can never strand them.
// A STRAY PRESS DOES NOTHING: the press that hands the bar the switch lights nothing; the next lights a
// group (rows) or the first button (one); only a select on something already lit presses it. And nothing
// on this bar is destructive anyway -- every toggle says which way it is. (2026-10-09, call loadouts: the call's
// Hang up IS on it now, last in the call's group, and a press from this scan only ASKS - "Press again to hang
// up" - so a late select can never end a call by itself. See HANG_CONFIRM_MS.)
//
// TWO QUIET ROUNDS GO BACK UP (Design: "After two quiet rounds the scan goes back up to rows"): two full
// laps of a group with no select and the groups are lit again; two laps of the groups (or of every button,
// one at a time) and the bar lets go. That last step is mine: on Design's page the bar WAS the screen; here
// the panels need the switch too, and a person who has seen everything twice and chosen nothing is the
// person least helped by staying. `quietLaps` (2, Design's number; 0 = never) is an option, not a menu row:
// it is how a scan behaves rather than a preference anybody has asked to change.
// NOBODY PRESSING: after `idleMs` (the kiosk passes the edit view's wait, which the host page's edit bar
// already uses -- the same patience for the same job) it lets go. Holding the scan is never a gate: the
// panels keep playing and a pointer works throughout.
// ANOTHER HOLDER TAKING THE SCAN (the menu, the tray, the library, a ringing call) is noticed at the next
// verb, before it is acted on, and once a second while held (`CHECK_MS`, below): the bar lets go WITHOUT
// handing the panels the switch. Somebody giving the panels the switch back underneath it (the router
// un-paused) is the same.
// THE CURSOR (Design): a solid 4px outline and a 7px inset bar on the lit button -- a shape and a bar, not
// colour alone -- and a dashed outline on the group being scanned and on the bar while it holds the scan.
// Never animated. Colours are the theme's (`--scan-ring`, else `--focus`). The lit button carries
// `data-cursor`, so "land the switch scan on it and Nimrod says what it does" (hover_info.js) reads it.
// ===================================================================================================
export const BAR_SCAN_KEY = 'barScan';
export const BAR_SCAN_MODES = Object.freeze(['follow', 'rows', 'one']);
export const BAR_SCAN_DEFAULTS = Object.freeze({ mode: 'follow', quietLaps: 2 });
export const BAR_SCAN_FIELD = Object.freeze({
  key: BAR_SCAN_KEY, label: 'Stepping through the bar with a switch', kind: 'choice', level: 'standard',
  default: BAR_SCAN_DEFAULTS.mode,
  options: Object.freeze([
    Object.freeze({ value: 'follow', label: 'The same way as “How you choose things”' }),
    Object.freeze({ value: 'rows', label: 'A group, then a button in it' }),
    Object.freeze({ value: 'one', label: 'One button at a time' }),
  ]),
});
/** The walk a person gets: their own choice, else what "How you choose things" implies. */
export function barScanModeOf(v, chooseMode = 'point') {
  if (v === 'rows' || v === 'one') return v;
  return chooseMode === 'step' ? 'rows' : 'one';
}
// How often a held scan checks whether something else has taken it (see above). Not a UI number: it is
// how long a stale outline may linger after the menu or a call took the scan. Every verb checks at once,
// so a press is never sent to the wrong holder.
const CHECK_MS = 1000;
// *** THE GROUPS YOU CAN SEE (row 2.191, Mike 2026-11-02: chat's groups approved). *** The old "transport" group (8 to 13
// buttons of three kinds) is split in three, so the eye and the switch see the same blocks, in this order:
//   go       ⌂ Home, ▦ Dashboards
//   play     Back, Pause, Next, the page pair, Panel ▸        -- what acts on the picked panel's content
//   arrange  Switch module, Save, ⇄ Swap, ⤢ Bigger, ⤡ Smaller, ✎ Edit panel (and Mirror, off the bar) -- FOLDED behind
//            "Arrange ▸" unless the screen says otherwise (ARRANGE_OPEN_FIELD); it opens in place, beside play
//   music    "Music ▸": a playlist, or a mood, in rows above the bar (music_section.js, 2026-12-29)
//   sound    "Sound ▸" and the rows it opens above the bar (sound_section.js, 2026-12-27)
//   screen   Mute (was Hush), the cat, ⚙, ⛶, ▾ Hide (was "menu"; it moved here: it acts on the whole screen, not one panel)
// The earlier argument against splitting (the halves were not side by side) is gone: the bar was reordered so they are.
// A thin gap marks where a group starts (`data-group-start`), not a box: the bar gets no longer.
export const BAR_GROUP_NAMES = Object.freeze({
  game: 'this game', picked: 'the panel you picked', page: 'this page', panels: 'the panels', call: 'this call', go: 'go somewhere', play: 'play and move',
  arrange: 'arrange the panels', places: 'the buttons of the open tab', tabs: 'what the bar shows', always: 'Home, who this is for, sound, settings, full screen and hide', music: 'music: a playlist, or a mood', sound: 'the sound of each panel', screen: 'sound, help, settings, full screen and hide',
});
export const BAR_ACT_GROUPS = Object.freeze({
  who: 'go', gohome: 'go', home: 'go',
  back: 'play', playpause: 'play', next: 'play', pageprev: 'play', pagenext: 'play', panel: 'play',
  shuffle: 'play', shufflekeep0: 'play', shufflekeep1: 'play', shufflekeep2: 'play',
  mediarewind: 'play', mediastop: 'play', mediaforward: 'play', mediatrackprev: 'play', mediatracknext: 'play',
  arrange: 'arrange', switch: 'arrange', save: 'arrange', swap: 'arrange', notifyspace: 'arrange', bigger: 'arrange', smaller: 'arrange',
  editpanel: 'arrange', mirror: 'arrange', pdf: 'arrange',
  music: 'music', sound: 'sound', hush: 'screen', help: 'screen', comment: 'screen', settings: 'screen', fs: 'screen', hidebar: 'screen',
});

/** Shuffle and what it keeps the same (row 2.714; shell_verbs.js SHELL_SHUFFLE), on either bar: hidden while the picked panel has none. */
export function paintShuffle(bar, s) {
  const go = bar?.querySelector?.('[data-act="shuffle"]');
  if (go) {
    go.hidden = !s; go.disabled = !s?.others;
    go.title = s?.others ? `one at random, from ${s.others}` : 'nothing else matches: turn off one of the things kept the same';
  }
  for (let n = 0; n < SHUFFLE_KEEPS; n++) {
    const b = bar?.querySelector?.(`[data-act="shufflekeep${n}"]`), k = s?.keep?.[n];
    if (!b) continue;
    b.hidden = !k;
    if (!k) continue;
    b.textContent = `${k.on ? '✓ ' : ''}${k.label}`; b.title = `Shuffle keeps this the same: ${k.on ? 'on' : 'off'}`;
    b.setAttribute('aria-pressed', String(k.on)); b.dataset.on = k.on ? '1' : '0';
  }
}

const PICKED_CSS_ID = 'nimrod-picked-bar';
/**
 * THE PICKED PANEL'S OWN FEW BUTTONS, on either bar (2026-12-27; panel_buttons.js has the hand-over, and who can still reach them).
 * `s`: { id, name, items: [{ key, label, title, off, on, sign }], nav } | null, from the shell. They stand together, after a call's controls,
 * under the panel's name: a press inside a panel picks it without moving what Back, Pause and Next act on (kiosk.js notePicked), so
 * whose buttons these are is said, not guessed. `nav`: they have a Previous and a Next for the same panel as the bar's own Back and
 * Next, so those two are put away while these are here.
 * Repainted in place while the buttons are the same ones, so a press does not drop the keyboard or a switch's place.
 */
export function paintPickedBar(actionsEl, s, send) {
  if (!actionsEl) return;
  const doc = actionsEl.ownerDocument;
  if (!doc.getElementById(PICKED_CSS_ID)) {
    const st = doc.createElement('style');
    st.id = PICKED_CSS_ID;
    st.textContent = '[data-picked-bar]{display:inline-flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;padding:0 8px;border-inline:1px solid rgba(255,255,255,.3)}'
      + '[data-picked-bar][hidden]{display:none}[data-picked-name]{font-size:.82rem;font-weight:700;color:var(--bar-text,#f3f7f4)}'
      + '[data-picked-bar] button:disabled{opacity:.5;cursor:default}'
      // On a phone a long name took the room of a button and a half. It is whole in the group's own label and its title.
      + '[data-picked-narrow] [data-picked-name]{max-width:7em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
      // ...and the group needs no edges there, being whole rows. With both, a panel's own keep to two rows in a wide font as well.
      + '[data-picked-narrow] [data-picked-bar]{gap:6px;padding:0;border:0}[data-picked-narrow] [data-picked-bar] button{padding-inline:10px}'
      // A button whose sign is enough (the star) shows only that on a phone, or a third row covered more of the screen. Its words are still
      // there for a screen reader and a translator. Not on a bar with tabs, where each button has a place of its own size.
      + '[data-picked-narrow]:not([data-tabs] *) [data-picked-words]{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}'
      + '[data-picked-nav]>[data-act="back"],[data-picked-nav]>[data-act="next"]{display:none!important}';
    (doc.head || doc.documentElement).append(st);
  }
  let el = actionsEl.querySelector(':scope > [data-picked-bar]');
  const items = s?.items || [];
  if (!el) {
    if (!items.length) return;
    el = doc.createElement('span');
    el.dataset.pickedBar = '';
    el.setAttribute('role', 'group');
    const call = actionsEl.querySelector(':scope > [data-call-controls]');
    if (call) call.after(el); else actionsEl.prepend(el);
  }
  el.hidden = !items.length;
  actionsEl.toggleAttribute('data-picked-nav', !!(items.length && s.nav));
  // 480: where kiosk.css says a phone begins. The screen's own width, not the window's, for a screen can be shown small in a page.
  if (items.length) actionsEl.toggleAttribute('data-picked-narrow', (actionsEl.closest('.kiosk') || doc.documentElement).clientWidth <= 480);
  if (!items.length) { el.innerHTML = ''; delete el.dataset.for; return; }
  const sig = JSON.stringify([s.id, items.map((it) => it.key), items.filter((it) => it.row).map((it) => it.key)]);
  if (el.dataset.for !== sig) {
    // The keyboard stays on the button that is still there: a fold's own (panel_buttons.js data-bar-fold) changes all those after it.
    const had = el.contains(doc.activeElement) ? doc.activeElement.dataset.picked : null;
    el.dataset.for = sig;
    el.innerHTML = '';
    const name = doc.createElement('span');
    name.dataset.pickedName = '';
    el.append(name);
    for (const it of items) {
      const b = doc.createElement('button');
      b.type = 'button';
      b.dataset.picked = it.key;
      if (it.row) b.dataset.row = '';               // opens the bar's row (bar_row.js)
      if (it.does) b.dataset.does = it.does;        // 'prev' or 'next': where a bar with tabs puts it (bar_tabs.js)
      b.addEventListener('click', () => { if (!b.disabled) { try { send(s.id, it.key); } catch (err) { console.error('transport bar: picked panel', err); } } });
      el.append(b);
      if (had === it.key) b.focus({ preventScroll: true });
    }
  }
  el.querySelector('[data-picked-name]').title = s.name || '';
  el.setAttribute('aria-label', s.name || BAR_GROUP_NAMES.picked);
  el.querySelector('[data-picked-name]').textContent = s.name || '';
  items.forEach((it) => {
    const b = [...el.querySelectorAll('[data-picked]')].find((x) => x.dataset.picked === it.key);
    if (newWords(b, it.label)) {
      b.textContent = it.label;
      const cut = it.sign ? it.label.indexOf(' ') : -1;
      if (cut > 0) { const w = doc.createElement('span'); w.dataset.pickedWords = ''; w.textContent = it.label.slice(cut); b.replaceChildren(it.label.slice(0, cut), w); }
    }
    b.title = it.title || it.label;
    b.disabled = !!it.off;
    const down = it.chosen ?? it.on;      // one that is on or off says which; `on` alone can be only a switch's light
    if (down == null) b.removeAttribute('aria-pressed'); else b.setAttribute('aria-pressed', String(!!down));
    if (it.expanded == null) b.removeAttribute('aria-expanded'); else b.setAttribute('aria-expanded', String(!!it.expanded));
    b.dataset.on = it.on ? '1' : '0';
  });
}

/** Which group a bar button belongs to (both bars: the plain one and the placed module). */
export function barGroupOf(el) {
  if (!el || typeof el.closest !== 'function') return 'play';
  if (el.closest('[data-call-controls]')) return 'call';
  if (el.closest('[data-picked-bar]')) return 'picked';
  if (el.closest('.tb-game')) return 'game';
  if (el.closest('.tb-host')) return 'page';
  if (el.closest('[data-mods], .tb-mods')) return 'panels';
  if (el.closest('[data-sound-mix]')) return 'sound';
  if (el.closest('[data-music-mix]')) return 'music';
  if (el.closest('[data-pdf-mix]')) return 'arrange';
  return BAR_ACT_GROUPS[el.dataset?.act] || 'play';
}

// *** "ARRANGE ▸" (row 2.191). *** One button stands for the folded group. Pressed, the group opens beside play and the
// button reads "◂" (fold it again). It folds BY ITSELF only when nobody can be looking: the bar tucks or hides, or the
// switch scan lets go of the bar -- never on a timer while somebody might be using it, which would move the highlight
// from under a slow switch user. It carries a dot, and says why in its name, while something in it is waiting: Save
// has changes, or a panel is bigger (Smaller can act). No flash, no sound.
//   FOR folding: the bar is 10 to 14 buttons instead of 15 to 19, and a switch user steps past one stop, not six.
//   AGAINST: one more press for Bigger, Edit panel and Save. So it is a setting, "Arrange buttons on the bar": folded
// (the default, chat's suggestion Mike approved) or always shown.
export const ARRANGE_ACT = 'arrange';
export const ARRANGE_OPEN_KEY = 'barArrangeOpen';
export const ARRANGE_OPEN_FIELD = Object.freeze({
  key: ARRANGE_OPEN_KEY, label: 'Arrange buttons on the bar (Switch module, Bigger, Edit panel, Save…)', kind: 'toggle',
  level: 'standard', default: false, onLabel: 'Always shown', offLabel: 'Folded behind “Arrange ▸”',
});
/** Whether a settings row keeps the arrange group always open: its own choice, else `dflt` (the field's, or a host's). */
export function arrangeOpenFrom(row, dflt = ARRANGE_OPEN_FIELD.default) {
  const v = row ? row[ARRANGE_OPEN_KEY] : undefined;
  return typeof v === 'boolean' ? v : !!dflt;
}
/** Put the "Arrange ▸" button in `actionsEl`, before the first arrange button. Returns it (or the one already there). */
export function drawArrangeToggle(actionsEl, onPress, doc = actionsEl?.ownerDocument) {
  if (!actionsEl || !doc) return null;
  const had = actionsEl.querySelector(`:scope > [data-act="${ARRANGE_ACT}"]`);
  if (had) return had;
  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.dataset.act = ARRANGE_ACT;
  btn.dataset.opens = 'arrange';       // the bar scan: pressing this goes INTO the group it opens (createBarScan)
  btn.textContent = 'Arrange ▸';
  btn.addEventListener('click', () => { try { onPress?.(); } catch (err) { console.error('transport bar: arrange', err); } });
  const first = [...actionsEl.querySelectorAll(':scope > [data-act]')].find((b) => BAR_ACT_GROUPS[b.dataset.act] === 'arrange');
  actionsEl.insertBefore(btn, first || null);
  return btn;
}
// *** COMMENT (row 2.856; Mike, 2026-12-27: "It should be anywhere, maybe somewhere on the transport bar"). *** talk_note.js's button, in the
// same place on both bars: before the gear, so a game's bar has it behind "More". Only for the site's owner: a page that has the
// comment window says so on <html> (COMMENT_FLAG), and without that no bar draws a thing. The window is the page's, outside any
// screen, so the press is said on `window`, not on a screen's bus.
export const COMMENT_ACT = 'comment';
export const COMMENT_FLAG = 'commentButton';
export const COMMENT_OPEN = 'nimrod-note-open';
export const COMMENT_DRAWN = 'nimrod-note-drawn';
export function drawCommentButton(actionsEl) {
  const doc = actionsEl?.ownerDocument;
  if (!doc) return null;
  // 'on': the site's owner. 'ask': anybody else with an AI set up, who has the question part only (row 2.910).
  const flag = doc.documentElement.dataset[COMMENT_FLAG], on = flag === 'on' || flag === 'ask';
  let b = actionsEl.querySelector(`:scope > [data-act="${COMMENT_ACT}"]`);
  if (!b && on) {
    b = doc.createElement('button');
    b.type = 'button'; b.dataset.act = COMMENT_ACT; b.dataset.barGroup = 'screen';
    b.textContent = flag === 'on' ? '💬 Ask or comment' : '💬 Ask'; b.title = flag === 'on' ? 'ask about what is showing, or leave a comment on it' : 'ask an AI about what is showing';
    b.addEventListener('click', () => { doc.defaultView.dispatchEvent(new CustomEvent(COMMENT_OPEN)); });
    actionsEl.insertBefore(b, actionsEl.querySelector(':scope > [data-act="settings"]'));
    doc.defaultView.dispatchEvent(new CustomEvent(COMMENT_DRAWN));
  }
  if (b) b.hidden = !on;
  return b;
}
/**
 * Mark each button with its group, mark where each group starts, and fold or open the arrange group. Idempotent: the
 * bars call it on every repaint. `byHand`: opened by a press, not by the setting that keeps it open. `waiting`: reasons the folded group carries a dot ("unsaved changes").
 */
export function paintBarGroups(actionsEl, { open = false, byHand = false, waiting = [] } = {}) {
  if (!actionsEl) return;
  ensureBarGroupCss(actionsEl.ownerDocument);
  drawCommentButton(actionsEl);
  actionsEl.dataset.arrange = open ? 'open' : 'folded';
  actionsEl.toggleAttribute('data-arranging', byHand);   // somebody pressed it open: the panels show their edges (kiosk.css)
  let last = null;
  for (const b of actionsEl.querySelectorAll(':scope > [data-act]')) {
    const g = BAR_ACT_GROUPS[b.dataset.act] || 'play';
    b.dataset.barGroup = g;
    const shows = !b.hidden && !(actionsEl.hasAttribute('data-picked-nav') && (b.dataset.act === 'back' || b.dataset.act === 'next')) && !(g === 'arrange' && !open && b.dataset.act !== ARRANGE_ACT);
    if (shows && g !== last) { if (last !== null) b.dataset.groupStart = ''; else delete b.dataset.groupStart; last = g; }
    else delete b.dataset.groupStart;
  }
  const t = actionsEl.querySelector(`:scope > [data-act="${ARRANGE_ACT}"]`);
  if (!t) return;
  const why = (waiting || []).filter(Boolean);
  t.textContent = open ? '◂' : (why.length ? 'Arrange • ▸' : 'Arrange ▸');
  t.setAttribute('aria-expanded', open ? 'true' : 'false');
  const say = open ? 'fold the arrange buttons away' : `Arrange${why.length ? `, ${why.join(', ')}` : ''}: Switch module, Bigger, Smaller, Edit panel, Save, Save as PDF`;
  t.title = say;
  t.setAttribute('aria-label', open ? 'Fold the arrange buttons' : `Arrange${why.length ? `, ${why.join(', ')}` : ''}`);
}
const BAR_GROUP_CSS_ID = 'nimrod-bar-groups';
function ensureBarGroupCss(doc) {
  if (!doc || doc.getElementById(BAR_GROUP_CSS_ID)) return;
  const st = doc.createElement('style');
  st.id = BAR_GROUP_CSS_ID;
  st.textContent = '[data-arrange="folded"]>[data-bar-group="arrange"]:not([data-act="arrange"],[data-place]){display:none!important}'
    + '[data-group-start]{margin-inline-start:.9em!important}';
  (doc.head || doc.documentElement).append(st);
}
/** The reasons a folded arrange group carries a dot, from the shell's save and bigger states. */
export function arrangeWaiting(saveS, biggerS) {
  const out = [];
  if (saveS && Number(saveS.n) > 0) out.push('unsaved changes');
  if (biggerS && biggerS.promoted) out.push('something is bigger');
  return out;
}
function isStop(el) {
  if (!el || el.disabled || el.hidden) return false;
  if (el.closest('[data-pointer-only]')) return false;        // opens something no switch here can close (save_pdf.js)
  try {
    if (!el.getClientRects().length) return false;            // display:none, or inside it
    const v = el.ownerDocument?.defaultView?.getComputedStyle?.(el)?.visibility;
    return v !== 'hidden';                                     // a tucked placed bar
  } catch { return false; }
}
/** A button's identity across a redraw (the chips are re-made on every change). */
export function stopKey(el) {
  const d = el?.dataset || {};
  if (d.act) return `act:${d.act}`;
  if (d.game) return `game:${d.game}`;
  if (d.picked) return `picked:${d.picked}`;
  if (d.host) return `host:${d.host}`;
  if (d.call) return `call:${d.call}`;
  if (d.piece) return `piece:${d.piece}`;
  if (d.soundFor) return `sound:${d.soundFor}`;
  if (d.soundKey) return `mix:${d.soundKey}`;
  if (d.musicKey) return `music:${d.musicKey}`;
  if (d.tabKey) return `tab:${d.tabKey}`;
  if (d.clockSet) return `clock:${d.clockSet}`;
  if (d.id) return `id:${d.id}`;
  if (d.i != null) return `i:${d.i}`;
  return `text:${(el?.textContent || '').trim()}`;
}
/**
 * A BAR WITH TABS (bar_tabs.js) has three, whatever is on the screen: the open tab's buttons by their places (and the rows of a menu that is open,
 * after them; on Modules the panels come before them), the tabs, and the ones always there. A game's own come first. By place and not by the order in the page, which is the old bar's.
 */
function tabGroups(root) {
  const key = (el) => (el.closest('.tb-game') ? 'game' : el.dataset.tab ? 'tabs' : el.dataset.always ? 'always' : 'places');
  const at = (el) => Number(el.dataset.place || el.dataset.tabAt) || (el.dataset.list ? Number(el.dataset.list) - 1000 : 0) || (el.closest('[data-bar-menu]') ? 99 : 0);
  const all = [...root.querySelectorAll('button')].filter(isStop);
  return ['game', 'places', 'tabs', 'always'].map((k) => ({ key: k, name: BAR_GROUP_NAMES[k], stops: all.map((el, i) => ({ el, i })).filter((x) => key(x.el) === k)
    .sort((a, b) => at(a.el) - at(b.el) || a.i - b.i).map((x) => x.el) })).filter((g) => g.stops.length);
}
/** The bar's groups, in order, each with the buttons that can act now: [{ key, name, stops: [el] }]. */
export function barGroups(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return [];
  if (root.dataset?.tabs) return tabGroups(root);
  const out = [];
  const byKey = new Map();
  for (const el of root.querySelectorAll('button')) {
    if (!isStop(el)) continue;
    const key = barGroupOf(el);
    let g = byKey.get(key);
    if (!g) { g = { key, name: BAR_GROUP_NAMES[key] || key, stops: [] }; byKey.set(key, g); out.push(g); }
    g.stops.push(el);
  }
  return out;
}

const RING = 'var(--scan-ring, var(--focus, currentColor))';
const LOOKS = {
  scope: { outline: `2px dashed ${RING}`, outlineOffset: '3px', boxShadow: null },
  group: { outline: `3px dashed ${RING}`, outlineOffset: '2px', boxShadow: null },
  item: { outline: `4px solid ${RING}`, outlineOffset: '2px', boxShadow: `inset 0 -7px 0 ${RING}` },
};

/**
 * The bar's switch scan. Everything about the screen is handed in, so the shell decides who holds the
 * scan and this only walks a bar:
 *   bus         the screen's bus: the verbs, and BAR_SCAN_TOPIC (toggles)
 *   barRoot()   THE bar now: the placed module's `.tb-bar`, or the shell's plain `.k-controls`
 *   mode()      'rows' | 'one' (`barScanModeOf`)
 *   othersHold() something else holds the scan (the menu, the tray, the edit view, the library, a call...)
 *   pause(on)   the panels' router; isPaused() whether it still is
 *   show(on)    keep the bar on screen while held (the kiosk's `holdBar`)
 *   idleMs()    let go after this long with nobody pressing (0 = never)
 * Returns { enter, leave, toggle, held, probe, destroy }.
 */
export function createBarScan({
  bus = null,
  barRoot = () => null,
  mode = () => 'one',
  othersHold = () => false,
  pause = () => {},
  isPaused = () => true,
  show = () => {},
  idleMs = () => 0,
  quietLaps = BAR_SCAN_DEFAULTS.quietLaps,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (t) => clearTimeout(t),
} = {}) {
  const safe = (fn, dflt) => { try { return fn(); } catch { return dflt; } };
  const laps0 = Number.isInteger(quietLaps) && quietLaps >= 0 ? quietLaps : BAR_SCAN_DEFAULTS.quietLaps;
  let held = false;
  let level = null;               // null (nothing lit yet) | 'groups' | 'items'
  let gk = null, gAt = 0;         // the lit group: its key, and where it was
  let sk = null, sAt = 0;         // the lit button: its key, and where it was
  let laps = 0;
  let gone = null;                // { key, had }: a panel's own button that was pressed, and those of that panel that were there then
  let rootEl = null;
  let mo = null;
  let idleT = null, checkT = null;
  const painted = new Map();      // el -> what it looked like before
  const offs = [];

  const modeNow = () => (safe(mode, 'one') === 'rows' ? 'rows' : 'one');
  const rootNow = () => safe(barRoot, null) || null;

  // Where the cursor is, read fresh against the bar as it is drawn now.
  function where() {
    const gs = barGroups(rootNow());
    const rows = modeNow() === 'rows';
    if (!gs.length || level === null) return { gs, rows, gi: -1, list: [], si: -1 };
    let gi = -1;
    if (rows) {
      gi = gs.findIndex((g) => g.key === gk);
      if (gi < 0) { gi = Math.min(gAt, gs.length - 1); if (level === 'items') { level = 'groups'; sk = null; } }
      gk = gs[gi].key; gAt = gi;
      if (level === 'groups') return { gs, rows, gi, list: [], si: -1 };
    } else if (level === 'groups') {
      level = 'items';
    }
    const list = rows ? gs[gi].stops : gs.flatMap((g) => g.stops);
    let si = list.findIndex((el) => stopKey(el) === sk);
    // A panel's own button that went away when it was pressed (Auto scroll): the light goes to the first of those that came in its place
    // (Slower), not to whatever stands where it stood. They come a moment after the press, so this is asked again until the next press.
    if (gone && !list.some((el) => stopKey(el) === gone.key)) {
      const to = list.findIndex((el) => el.dataset.picked && !gone.had.has(stopKey(el)));
      if (to >= 0) { si = to; gone = null; }
    }
    if (si < 0) si = Math.min(sAt, list.length - 1);
    sk = stopKey(list[si]); sAt = si;
    return { gs, rows, gi, list, si };
  }

  function unpaint() {
    for (const [el, was] of painted) {
      try {
        el.style.outline = was.outline; el.style.outlineOffset = was.outlineOffset; el.style.boxShadow = was.boxShadow;
        delete el.dataset.barScan;
        delete el.dataset.cursor;
        if (was.current == null) el.removeAttribute('aria-current'); else el.setAttribute('aria-current', was.current);
      } catch { /* gone */ }
    }
    painted.clear();
  }
  function look(el, kind) {
    if (!el) return;
    if (!painted.has(el)) {
      painted.set(el, { outline: el.style.outline, outlineOffset: el.style.outlineOffset, boxShadow: el.style.boxShadow,
        current: el.getAttribute('aria-current') });
    }
    const l = LOOKS[kind];
    el.style.outline = l.outline;
    el.style.outlineOffset = l.outlineOffset;
    if (l.boxShadow) el.style.boxShadow = l.boxShadow;
    el.dataset.barScan = kind;
    if (kind === 'item') { el.dataset.cursor = ''; el.setAttribute('aria-current', 'true'); }
  }
  function paint() {
    unpaint();
    if (!held) return;
    const r = rootNow();
    if (r) look(r, 'scope');
    const w = where();
    if (level === null || w.gi < 0 && !w.list.length) return;
    if (w.rows) {
      for (const el of w.gs[w.gi].stops) { if (level === 'groups' || el !== w.list[w.si]) look(el, 'group'); }
    }
    const lit = level === 'items' ? w.list[w.si] : null;
    if (lit) {
      look(lit, 'item');
      try { lit.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } catch { /* no layout */ }
    }
  }

  function watch(on) {
    try { mo?.disconnect(); } catch { /* gone */ }
    mo = null;
    rootEl = null;
    if (!on) return;
    rootEl = rootNow();
    const MO = rootEl?.ownerDocument?.defaultView?.MutationObserver;
    if (!rootEl || typeof MO !== 'function') return;
    // A redraw (chips re-made, the call's controls coming and going, a button dimmed): paint again. Only
    // what changes the stops is watched, so painting (style, data-*) never wakes it.
    mo = new MO(() => { if (held) { if (!stillMine()) return; paint(); } });
    mo.observe(rootEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden'] });
  }
  function armIdle() {
    if (idleT != null) { clearTimer(idleT); idleT = null; }
    if (!held) return;
    const ms = Number(safe(idleMs, 0)) || 0;
    if (ms > 0) idleT = setTimer(() => { idleT = null; leave(); }, ms);
  }
  function armCheck() {
    if (checkT != null) { clearTimer(checkT); checkT = null; }
    if (!held) return;
    checkT = setTimer(() => { checkT = null; if (stillMine()) armCheck(); }, CHECK_MS);
  }
  function stopTimers() {
    if (idleT != null) { clearTimer(idleT); idleT = null; }
    if (checkT != null) { clearTimer(checkT); checkT = null; }
  }

  /** Still ours? Another holder took the scan, or the panels were given it back: let go, quietly. */
  function stillMine() {
    if (!held) return false;
    if (safe(othersHold, false) || !safe(isPaused, true)) { drop(); return false; }
    return true;
  }
  // Let go WITHOUT touching the router: whoever has the scan now is in charge of it.
  function drop() {
    if (!held) return;
    held = false;
    stopTimers();
    watch(false);
    unpaint();
    safe(() => show(false));
  }

  function enter() {
    if (held) return true;
    if (safe(othersHold, false) || !rootNow()) return false;
    held = true;
    level = null; gk = null; gAt = 0; sk = null; sAt = 0; laps = 0; gone = null;
    safe(() => pause(true));
    safe(() => show(true));
    watch(true);
    paint();
    armIdle();
    armCheck();
    return true;
  }
  function leave() {
    if (!held) return;
    drop();
    if (!safe(othersHold, false)) safe(() => pause(false));
  }

  function press(el) {
    laps = 0;
    gone = el.dataset.picked ? { key: stopKey(el), had: new Set([...(rootNow()?.querySelectorAll('[data-picked]') || [])].map(stopKey)) } : null;
    try { el.click(); } catch (err) { console.error('transport bar: switch press', err); }
    if (held && rootNow()?.dataset?.tabs) follow(el);
  }
  /** A bar with tabs: a tab, or More, sends the light to the first button it brought, and one that opens rows sends it into them. */
  function follow(el) {
    const goes = el.dataset.goes, opened = el.dataset.opens === 'menu' && el.getAttribute('aria-expanded') === 'true';
    if (!goes && !opened) return;
    const gs = barGroups(rootNow()), gi = gs.findIndex((g) => g.key === 'places');
    const to = gi < 0 ? null : gs[gi].stops.find((s) => !opened || s.closest('[data-bar-menu]'));
    if (!to) return;
    const rows = modeNow() === 'rows', list = rows ? gs[gi].stops : gs.flatMap((g) => g.stops);
    level = 'items'; gk = 'places'; gAt = gi; sk = stopKey(to); sAt = list.indexOf(to);
  }

  function step(v) {
    const w = where();
    gone = null;
    if (!w.gs.length) { if (v === 'back') leave(); return; }
    const d = v === 'prev' ? -1 : 1;
    if (level === null) {
      if (v === 'back') { leave(); return; }
      // The first press only LIGHTS: a group (rows), or the first button (one at a time).
      if (w.rows) { level = 'groups'; gAt = d < 0 && v !== 'select' ? w.gs.length - 1 : 0; gk = w.gs[gAt].key; }
      else { level = 'items'; const all = w.gs.flatMap((g) => g.stops); sAt = d < 0 && v !== 'select' ? all.length - 1 : 0; sk = stopKey(all[sAt]); }
      laps = 0;
      // The bar comes back on the last tab (bar_tabs.js), and Modules may hold two dozen buttons before the tabs. So when every button is taken in
      // turn and another tab than Control is open, the first light is on Control: one press and it is there, a step or two and the tab that was
      // open is. The lap that starts in the middle is not counted, or somebody with one lap would be let go before they saw the rest.
      const now = rootNow()?.dataset?.tabNow;
      if (!w.rows && now && now !== 'control' && !(d < 0 && v !== 'select')) {
        const all = w.gs.flatMap((g) => g.stops), at = all.findIndex((el) => el.dataset.tab === 'control');
        if (at > 0) { sAt = at; sk = stopKey(all[at]); laps = -1; }
      }
      paint();
      return;
    }
    if (level === 'groups') {
      if (v === 'back') { leave(); return; }
      if (v === 'select') {
        const g = w.gs[w.gi];
        if (g.stops.length === 1) {
          const only = g.stops[0];
          press(only);
          if (!stillMine()) return;
          // (row 2.191) A folded group's own opener ("Arrange ▸"): the select that opened it goes INTO the group, its
          // first button lit, so a switch user is where they were heading rather than back at the groups.
          if (only.dataset?.opens && !rootNow()?.dataset?.tabs) {
            const now = barGroups(rootNow());
            const gi2 = now.findIndex((x) => x.key === g.key);
            const first = gi2 >= 0 ? now[gi2].stops.find((s) => s !== only) : null;
            if (first) { level = 'items'; gk = g.key; gAt = gi2; sAt = now[gi2].stops.indexOf(first); sk = stopKey(first); laps = 0; }
          }
          paint();
          return;
        }
        level = 'items'; sAt = 0; sk = stopKey(g.stops[0]); laps = 0;
        paint();
        return;
      }
      const n = w.gs.length;
      const to = ((w.gi + d) % n + n) % n;
      if ((d > 0 && to === 0) || (d < 0 && to === n - 1)) laps += 1;
      gAt = to; gk = w.gs[to].key;
      if (laps0 && laps >= laps0) { leave(); return; }
      paint();
      return;
    }
    // level === 'items'
    if (v === 'back') {
      if (w.rows) { level = 'groups'; sk = null; laps = 0; paint(); } else leave();
      return;
    }
    if (v === 'select') { press(w.list[w.si]); if (stillMine()) paint(); return; }
    const n = w.list.length;
    const to = ((w.si + d) % n + n) % n;
    if ((d > 0 && to === 0) || (d < 0 && to === n - 1)) laps += 1;
    sAt = to; sk = stopKey(w.list[to]);
    if (laps0 && laps >= laps0) {
      if (w.rows) { level = 'groups'; sk = null; laps = 0; paint(); } else leave();
      return;
    }
    paint();
  }

  function onVerb(v) {
    if (!held || !stillMine()) return;
    step(v);
    if (held) armIdle();
  }
  if (bus && typeof bus.subscribe === 'function') {
    for (const [verb, as] of [['next', 'next'], ['prev', 'prev'], ['select', 'select'], ['back', 'back'],
      ['focus-next', 'next'], ['focus-prev', 'prev']]) {
      offs.push(bus.subscribe(verbTopic(verb), () => onVerb(as)));
    }
    // The menu key opens the menu (its own handler, subscribed first): it has the scan now.
    for (const t of [verbTopic('menu'), 'shell/menu']) offs.push(bus.subscribe(t, () => { if (held) stillMine(); }));
    offs.push(bus.subscribe(BAR_SCAN_TOPIC, (p) => {
      try { p?.claim?.(); } catch { /* a publisher's claim must not stop the press */ }
      if (held) leave(); else enter();
    }));
  }

  /** Take the switch, with the light on the open tab's first button: for somebody who asked for that tab by its name. */
  function enterPlaces() {
    if (!enter()) return false;
    const gs = barGroups(rootNow()), gi = gs.findIndex((g) => g.key === 'places');
    if (gi >= 0) { level = 'items'; gk = 'places'; gAt = gi; sk = stopKey(gs[gi].stops[0]); sAt = modeNow() === 'rows' ? 0 : gs.flatMap((g) => g.stops).indexOf(gs[gi].stops[0]); paint(); }
    return true;
  }

  return {
    enter,
    enterPlaces,
    leave,
    toggle: () => (held ? (leave(), false) : enter()),
    held: () => held,
    /** For a suite and a diagnostic page: where the scan is. */
    probe() {
      const r = rootNow();
      const w = held ? where() : { gs: [], gi: -1, list: [], si: -1 };
      const lit = held && level === 'items' ? w.list[w.si] : null;
      return {
        held, mode: modeNow(), level: held ? level : null,
        group: held && w.gi >= 0 ? w.gs[w.gi].key : (held && lit ? barGroupOf(lit) : null),
        cursor: lit ? (lit.textContent || '').trim() : null,
        groups: w.gs.map((g) => g.key), laps,
        root: r ? (r.classList?.contains('tb-bar') ? 'tb-bar' : r.classList?.contains('k-controls') ? 'k-controls' : r.tagName) : null,
      };
    },
    destroy() {
      leave();
      offs.splice(0).forEach((off) => { try { off?.(); } catch { /* gone */ } });
    },
  };
}
