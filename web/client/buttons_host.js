// buttons_host.js -- THE YES / NO / OTHER BUTTONS ON A SCREEN (rows 2.413, 2.424; notes HQ 1 and HR 5). One per screen.
//
// Mike, 2026-12-04, first: "Blue button (farther from cable) = Yes (spoken out loud and shown on screen). Red = No. ... I'd
// like pressing both buttons to say other." Then, the same day (HR 5, which changes it): "the dual buttons should also
// work for the selected module. AAC board for yes, no, other. Music player/youtube/did you know/photos etc. blue =
// play/pause (read aloud for did you know). Red equals next track/picture/word/etc. Both together = previous track or
// whatever the case may be."
//
// THE BUTTONS SEND THREE WORDS, `buttons/yes`, `buttons/no`, `buttons/other` (drive.js DEVICE_WORDS): which button is
// which, and how close together "both" must be, are the device's to know (its settings), not this file's. Here: what
// each word DOES, on the module that is selected.
//
// WHICH MODULE IS "SELECTED", argued: the Dial's selected module when the Dial has one (dial_host.js), else the panel
// the switch is on (the one the bar's buttons act on, kiosk.js panelSubject). FOR the Dial first: Mike's tree is "select
// a module on the Dial, then the buttons work for it". FOR only the switch's panel: one idea of "selected" on a screen.
// The Dial's wins when it has one because that is the one he just chose; with no Dial in use the two are the same thing
// as before. [Code's call, on Mike's list.]
//
// IN THE DIAL'S MENUS (row 2.427, ruled; row 2.434): "blue = Select, red = Back while moving through the Dial's menus";
// both together = Home (Mike: "Good call"), a choice (`bothHome`, on by default). Once a module is selected, the
// buttons control it, as above. WHEN IS THE SCREEN "MOVING THROUGH THE DIAL'S MENUS", argued: once a Dial has been used
// on it (dial_host.js `used`) and the Dial is not on a module. FOR "always" (every screen has a Dial brain): one rule.
// AGAINST, and it wins: somebody with only the two buttons and a board would then press Select and Back on a menu they
// cannot turn, and could never answer Yes on the board. [Code's call, on Mike's list.]
//
// WITH NOTHING THE BUTTONS KNOW HOW TO DRIVE and no Dial in use (no module, or one with no yes / no of its own), they
// are what Mike asked for first: "Yes", "No" or "Other", said aloud and shown on the screen.

import { MODULE_VERBS } from './actions.js';

// (2026-12-04) 'problem': the fourth, from a joystick on the buttons firmware (Mike: "left for other and right for
// problem"). IT IS ALWAYS SAID AND SHOWN, on any module and in the Dial's menus, unless the person bound it on the
// Devices page: it is somebody telling the room something is wrong, not a way to drive a module, so no module's "next"
// or "back" may swallow it. [Code's call, on Mike's list.]
export const BUTTON_WORDS = Object.freeze(['yes', 'no', 'other', 'problem']);
export const BUTTON_TOPICS = Object.freeze(Object.fromEntries(BUTTON_WORDS.map((w) => [w, `buttons/${w}`])));
export const BUTTON_SAID = Object.freeze({ yes: 'Yes', no: 'No', other: 'Other', problem: 'Problem' });
/** The words that are always said, never a module's move. */
export const BUTTON_ALWAYS_SAID = Object.freeze(['problem']);
export const PLAY_PAUSE_TOPIC = 'shell/play-pause';   // shell_verbs.js SHELL_PLAY_PAUSE: toggles the panel it names
/** Modules whose buttons are play or pause, next, previous. */
export const BUTTON_MEDIA = Object.freeze(['music', 'youtube', 'photos', 'personal', 'lessons', 'educational']);
/**
 * (row 2.441) ONE SETUP EVERY MODULE UNDERSTANDS (Mike's aim): blue = select (play or pause for something that plays),
 * red = next, both = previous, through the module's own verbs (actions.js MODULE_VERBS). The exceptions, each Mike's:
 *   BUTTON_OWN   a module that decides for itself, handed the word: the board (only it knows whether the Yes / No /
 *                Other board is showing, where the three are its cards; any other board scans, as above).
 *   BUTTON_MAP   a module whose words mean something else: Brick breaker, "red moves the paddle right, blue moves it
 *                left"; both launches the ball (chat's suggestion; its `launch`). Holding a button to keep the paddle
 *                moving needs a "let go" from the device, which it does not send yet: a press is one step.
 */
export const BUTTON_OWN = Object.freeze({ board: 'board/buttons' });
export const BUTTON_MAP = Object.freeze({ brickbreaker: Object.freeze({ yes: 'left', no: 'right', other: 'launch' }) });
const GENERIC = Object.freeze({ yes: 'select', no: 'next', other: 'prev' });

/**
 * What one word does on `target` ({ id, type }, or null): a list of `{ topic, payload }` for the screen's bus, or
 * `{ say }` when there is nothing to drive. Each press goes to THAT panel only (`topic#id`). PURE.
 */
export function buttonActions(target, word, verbs = MODULE_VERBS) {
  if (!BUTTON_WORDS.includes(word)) return [];
  const said = [{ say: BUTTON_SAID[word] }];
  if (!target || !target.id || !target.type || BUTTON_ALWAYS_SAID.includes(word)) return said;
  const v = (verbs && verbs[target.type]) || {};
  const to = (topic, payload = {}) => ({ topic: `${topic}#${target.id}`, payload: { source: 'buttons', ...payload } });
  if (BUTTON_OWN[target.type]) return [to(BUTTON_OWN[target.type], { word })];
  if (BUTTON_MAP[target.type]) {
    const verb = BUTTON_MAP[target.type][word];
    return verb && v[verb] ? [to(v[verb])] : said;
  }
  if (BUTTON_MEDIA.includes(target.type)) {
    // The bar's own Play / Pause, on this panel. A module a scene opened (`voice:<type>`) is not a dashboard panel: it is
    // the selected one while it shows, so the bar's toggle is sent with no id and finds it (kiosk.js panelSubject).
    if (word === 'yes') {
      const own = String(target.id).startsWith('voice:') ? {} : { id: target.id };
      return [{ topic: PLAY_PAUSE_TOPIC, payload: { ...own, source: 'buttons' } }];
    }
    const step = target.type === 'music' ? (word === 'no' ? 'music/track-next' : 'music/track-prev') : (word === 'no' ? v.next : v.prev);
    return step ? [to(step)] : said;
  }
  // Everything else (Did you know, Solitaire, Card sort, the games that scan): select, next, previous, where it has them.
  const verb = GENERIC[word];
  return v[verb] ? [to(v[verb])] : said;
}
/**
 * The host. `selected()`: { id, type } or null; `say(text)` and `show(text)`: the screen's voice and its words on the
 * screen. Returns { press(word), destroy }.
 */
/** In the Dial's menus: what each word does there. PURE. */
export function menuWordFor(word, { bothHome = true } = {}) {
  if (word === 'yes') return 'select';
  if (word === 'no') return 'back';
  if (word === 'other') return bothHome ? 'home' : null;
  return null;
}

/**
 * `dial`: the screen's Dial brain (dial_host.js): { used, state, word(w), home() }, or null.
 */
export function createButtonsHost({ bus, selected = () => null, say = () => {}, show = () => {}, verbs = MODULE_VERBS,
  dial = null, bothHome = true, route = null } = {}) {
  const offs = [];
  function press(word) {
    // (row 2.443) A word the person has BOUND on the Devices page (everywhere, or in the module in front) goes where
    // they bound it, through the screen's input bus; `route(word)` says true when it took the press. Only an unbound
    // word gets the defaults below.
    try { if (route && route(word)) return [{ routed: word }]; } catch (err) { console.error('buttons: route', err); }
    // (row 2.427) In the Dial's menus, with a Dial in use: Select, Back, Home.
    let d = null;
    try { d = typeof dial === 'function' ? dial() : dial; } catch { d = null; }
    if (d && d.used && d.state && d.state.at !== 'module' && !BUTTON_ALWAYS_SAID.includes(word)) {
      const w = menuWordFor(word, { bothHome });
      try { if (w === 'home') d.home(); else if (w) d.word(w); } catch (err) { console.error('buttons: the Dial', err); }
      return w ? [{ dial: w }] : [];
    }
    // The Dial's selected module first (it is the one just chosen), else what the screen says is selected.
    let target = d && d.state && d.state.at === 'module' && d.state.mod ? { id: d.state.mod.id, type: d.state.mod.type } : null;
    if (!target) { try { target = selected() || null; } catch { target = null; } }
    const acts = buttonActions(target, word, verbs);
    for (const a of acts) {
      try {
        if (a.say) { say(a.say); show(a.say); } else bus.publish(a.topic, a.payload);
      } catch (err) { console.error('buttons: press', err); }
    }
    return acts;
  }
  for (const w of BUTTON_WORDS) offs.push(bus.subscribe(BUTTON_TOPICS[w], () => press(w)));
  return {
    press,
    destroy() { for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } } },
  };
}
