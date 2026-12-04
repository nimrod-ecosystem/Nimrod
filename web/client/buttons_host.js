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
// WITH NOTHING THE BUTTONS KNOW HOW TO DRIVE (no module, or one with no yes / no of its own), they are what Mike asked
// for first: "Yes", "No" or "Other", said aloud and shown on the screen (chat's suggestion, HR 5).

import { MODULE_VERBS } from './actions.js';

export const BUTTON_WORDS = Object.freeze(['yes', 'no', 'other']);
export const BUTTON_TOPICS = Object.freeze(Object.fromEntries(BUTTON_WORDS.map((w) => [w, `buttons/${w}`])));
export const BUTTON_SAID = Object.freeze({ yes: 'Yes', no: 'No', other: 'Other' });
export const PLAY_PAUSE_TOPIC = 'shell/play-pause';   // shell_verbs.js SHELL_PLAY_PAUSE: toggles the panel it names
const BOARD_PICK = 'board/pick';                      // actions.js BOARD_PICK_TOPIC
/** Modules whose buttons are play or pause, next, previous. */
export const BUTTON_MEDIA = Object.freeze(['music', 'youtube', 'photos', 'personal', 'lessons', 'educational']);

/**
 * What one word does on `target` ({ id, type }, or null): a list of `{ topic, payload }` for the screen's bus, or
 * `{ say }` when there is nothing to drive. Each press goes to THAT panel only (`topic#id`). PURE.
 */
export function buttonActions(target, word, verbs = MODULE_VERBS) {
  if (!BUTTON_WORDS.includes(word)) return [];
  const said = [{ say: BUTTON_SAID[word] }];
  if (!target || !target.id || !target.type) return said;
  const v = (verbs && verbs[target.type]) || {};
  const to = (topic, payload = {}) => ({ topic: `${topic}#${target.id}`, payload: { source: 'buttons', ...payload } });
  if (target.type === 'board') return [to(BOARD_PICK, { id: word })];
  if (target.type === 'didyouknow') {
    if (word === 'yes') return v.select ? [to(v.select)] : said;
    if (word === 'no') return v.next ? [to(v.next)] : said;
    return v.prev ? [to(v.prev)] : said;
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
  return said;
}

/**
 * The host. `selected()`: { id, type } or null; `say(text)` and `show(text)`: the screen's voice and its words on the
 * screen. Returns { press(word), destroy }.
 */
export function createButtonsHost({ bus, selected = () => null, say = () => {}, show = () => {}, verbs = MODULE_VERBS } = {}) {
  const offs = [];
  function press(word) {
    let target = null;
    try { target = selected() || null; } catch { target = null; }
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
