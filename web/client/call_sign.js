// call_sign.js - "ON A CALL WITH <NAME>", IN WORDS, FOR AS LONG AS A CALL IS OPEN (Mike, 2026-12-29: "it should be sort of
// visible on the screen that, hey, this signal is going out. You are on a call, you know, it should be obvious").
//
// What there was: a small telephone among the status icons (status_icons.js), its words shown on a hover; and the call's
// own view was drawn over that column, so on most calls neither showed. The quiet check-in, the intercom, and a phone
// joined as a microphone each had a notice in words. A call now has one too, in the same column (live_notices.js), and the
// column is drawn above the call. NO SETTING HIDES IT.
//
// IT SAYS WHAT IS GOING OUT, not only that a call is on: the panel's own report of a live call (CALL_CONTROLS_TOPIC) says
// whether the microphone and the camera are being sent, so a muted microphone changes the words.
// NO BUTTON, argued: FOR one, the check-in's notice has End; AGAINST, and it wins, Hang up is already on the call's view and
// on the bar, and a second one in the corner is one more thing to press by accident.
// Not announced aloud: `aria-live` would talk over the person on the call each time somebody mutes.

import { CALL_CONTROLS_TOPIC } from './actions.js';
import { noticeStack } from './live_notices.js';
import { newWords } from './browser_translate.js';

/** The words for a call's state (call.js `controlsState`). Pure. '' when no call is live. */
export function callSignText(s) {
  if (!s || !s.live) return '';
  const hear = !!s.hasMic && s.mic !== false;
  const see = !!s.sending && s.myVideo !== false;
  const blurred = see && s.blurred === true;       // it answered by itself, just now (blurred_start.js)
  const what = blurred ? `${hear ? 'They can hear this room. ' : ''}The picture is blurred for a moment, then they can see this room`
    : hear && see ? 'They can hear and see this room'
    : hear ? 'They can hear this room'
      : see ? 'They can see this room, not hear it' : 'They can’t hear or see this room';
  return `On a call with ${s.name || 'someone'}. ${what}.`;
}

/** The notice, in `host`'s column. Returns { shown(), text(), destroy() }. */
export function mountCallSign(host, { bus, doc = host?.ownerDocument || (typeof document !== 'undefined' ? document : null) } = {}) {
  const el = doc.createElement('div');
  el.className = 'live-note call-sign';
  el.dataset.callSign = '';
  el.hidden = true;
  const dot = doc.createElement('span');
  dot.className = 'ml-dot';
  dot.setAttribute('aria-hidden', 'true');
  const word = doc.createElement('span');
  word.className = 'ml-word';
  el.append(dot, word);
  noticeStack(host, doc).append(el);
  const lives = new Map();      // a Call panel and the call's own view each report: one ending must not hide the other's
  const off = bus.subscribe(CALL_CONTROLS_TOPIC, (s) => {
    const id = (s && s.instanceId) || '';
    if (s && s.live) lives.set(id, s); else lives.delete(id);
    const t = callSignText([...lives.values()].at(-1));
    if (newWords(word, t)) word.textContent = t;
    el.hidden = !t;
  });
  return { shown: () => !el.hidden, text: () => word.textContent, destroy() { off(); el.remove(); } };
}
