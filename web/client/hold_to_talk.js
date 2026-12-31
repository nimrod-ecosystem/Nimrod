// hold_to_talk.js -- A BUTTON ON THIS DEVICE'S SCREEN: HOLD IT, SAY A COMMAND, LET GO (row 2.806, beta).
//
// Mike, 2026-12-25, about his phone: "that could be another optional thing, is like a press to command button ... hold down and
// just be like, give it commands ... enter full screen, exit full screen, you know, switch this panel to that module."
//
// Checked first (register, catalog, repo): the commands are input_speech.js's, all of them. A phone could already hear them, but
// only by listening all the time (Spoken commands, with this browser's own voice typing) and with the wake phrase each time.
// Nothing here had a button to hold. This is that button and a recogniser that is on only while it is held.
//
// HOLDING IT IS THE WAKE PHRASE. What is said goes to `hear(text, { held: true })` (attachSpeech), so "computer please" is not
// needed, and is no harm when said out of habit.
//
// OFF UNTIL TURNED ON, AND FOR THIS DEVICE ONLY (the menu's Voice tab; the device's own row). A button on a phone is no use on
// the TV the same person also has. The browser's voice typing sends the sound to the browser's maker, so the row says so.
//
// NOTHING IS LEFT LISTENING: letting go, the page being hidden and HOLD_MAX_MS each end it. A finger that slides off is still holding.

import { zVar } from './layers.js';
import { browserHasVoiceTyping, browserVoiceMaker } from './nimrod_helper.js';

export const HOLD_KEY = 'holdToTalk';
export const HOLD_SIDE_KEY = 'holdToTalkSide';
/** The two rows. `maker`: who the browser sends the sound to. */
export const holdFields = (maker = browserVoiceMaker()) => [
  { key: HOLD_KEY, label: 'Hold-to-talk button on this device (beta)', kind: 'toggle', default: false, level: 'standard', onLabel: 'On', offLabel: 'Off',
    // `status`, not `note`: a row that is stepped does not show its note, and who hears it has to be read before it is turned on.
    status: `hold it, say a command, let go; while you hold it, the sound goes to ${maker} to be written down` },
  { key: HOLD_SIDE_KEY, label: 'Hold-to-talk button is on the', kind: 'choice', default: 'right', level: 'standard',
    options: [{ value: 'right', label: 'Right' }, { value: 'left', label: 'Left' }] },
];
export const holdOptionsFrom = (row = {}) => ({ on: row?.[HOLD_KEY] === true, side: row?.[HOLD_SIDE_KEY] === 'left' ? 'left' : 'right' });

// The numbers, argued. HOLD_MAX_MS 30 s: longer than any command or question; a press the browser never says ended must not
// leave a microphone on. TAP_MS 300: a quicker press is a tap, and nobody says a word in that, so it is told how it works.
// SETTLE_MS 3 s: how long after letting go the browser has to finish writing. It is mostly under a second; past this it is
// not coming, and a press for full screen would be refused anyway (browsers allow that for about 5 s after a touch).
// NOTE_MS 4 s: the line beside the button, read at a glance.
export const HOLD_MAX_MS = 30000, TAP_MS = 300, SETTLE_MS = 3000, NOTE_MS = 4000;

/** Said on `window` ({ detail: { on } }) as talk_note.js opens and shuts the microphone: a dashboard on the page goes quiet and rests its own listening. */
export const NOTE_LISTENING = 'nimrod-note-listening';
/** Asked on `window` by talk_note.js: which microphone is chosen here? A dashboard fills in `detail.value` (its Microphone row) and `detail.pick(value)`. */
export const NOTE_MIC = 'nimrod-note-mic';
/** Said on `window` ({ detail: { text } }) by talk_note.js: an answer to read aloud, if this screen does that; '' stops it. */
export const NOTE_ANSWER = 'nimrod-note-answer';

export const HOLD_WORDS = Object.freeze({
  label: 'Hold to talk', listening: 'Listening. Let go when you are done.', tap: 'Hold it down while you talk.', nothing: 'I did not hear anything.',
  blocked: 'The microphone is blocked for this site. Allow it in the browser’s site settings.', noMic: 'No microphone was found, or another program is using it.', failed: 'Voice typing did not answer. Is this device online?',
  needsListening: 'Conversation mode needs Spoken commands turned on in Settings.',
  asked: 'Press Ask to send it.',
  heard: (t) => `Heard: ${t}`, unknown: (t) => `“${t}” is not a command I know.`, near: (p) => `Did you mean “${p}”? Hold and say yes.`,
});

/** What to show for what attachSpeech made of it (its `onHeard` report). */
export function holdNote(text, h) {
  if (h?.say) return h.say;      // the host's own line, when it knows better
  if (h?.nearMiss) return HOLD_WORDS.near(h.nearMiss);
  const did = h && (h.verb || h.route || h.open || h.playAs || h.switchTo || h.dnd || h.settings != null || h.intercom || h.comeAsk || h.conversation || h.confirm != null
    || ((h.ask || h.answer) && h.sent));
  return did ? HOLD_WORDS.heard(text) : HOLD_WORDS.unknown(text);
}

/**
 * One held press of the browser's voice typing. `start()`, then `stop()`; `onDone({ text, detail, error })` once, after the last
 * words are written. Null where the browser has none. Interim words are kept too: some engines never call the last ones final.
 * `onWords(text)`: all of it so far, each time more is written (talk_note.js shows it as it is said).
 * `start(track)`: hear with this audio track. Without one, or where the browser takes none, it is the browser's own default microphone.
 */
export function heldRecognizer({ view = typeof window !== 'undefined' ? window : null, lang = 'en-US', onDone, onWords = null, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const Ctor = view && (view.SpeechRecognition || view.webkitSpeechRecognition);
  if (!Ctor) return null;
  const rec = new Ctor();
  Object.assign(rec, { lang, continuous: true, interimResults: true, maxAlternatives: 1 });
  let results = null, error = null, done = false, late = null;
  const written = () => {
    const parts = [...(results || [])].map((r) => String(r?.[0]?.transcript || '').trim()).filter(Boolean);
    // Chrome on Android gives each result as everything so far ("enter", "enter full", "enter full screen") [training knowledge].
    const kept = parts.filter((p, i) => !(i + 1 < parts.length && parts[i + 1].toLowerCase().startsWith(p.toLowerCase())));
    return kept.join(' ').trim();
  };
  const finish = () => {
    if (done) return;
    done = true;
    clearTimer(late);
    onDone?.({ text: written(), error });
  };
  rec.onresult = (e) => { results = e.results; if (!done) onWords?.(written()); };
  rec.onerror = (e) => { error = e?.error || 'failed'; };
  rec.onend = finish;
  return {
    start(track = null) {
      if (track && track.readyState === 'live') { try { rec.start(track); return; } catch { /* its own microphone, then */ } }
      try { rec.start(); } catch { error = 'failed'; finish(); }
    },
    stop() { try { rec.stop(); } catch { /* it ended by itself */ } if (!done) late = setTimer(finish, SETTLE_MS); },
    drop() { done = true; clearTimer(late); try { rec.abort(); } catch { /* over */ } },
  };
}

const CSS = `
.hold-talk{position:absolute;bottom:max(96px,16%);display:flex;align-items:center;gap:10px;pointer-events:none;z-index:${zVar('transport')};max-width:calc(100% - 24px)}
.hold-talk[data-side="right"]{right:12px;flex-direction:row-reverse}.hold-talk[data-side="left"]{left:12px}
.hold-talk button{pointer-events:auto;flex:none;width:64px;height:64px;border-radius:50%;border:2px solid var(--focus);background:var(--surface);color:var(--text);
  display:grid;place-items:center;cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.hold-talk button[aria-pressed="true"]{background:var(--focus);color:var(--surface)}
.hold-talk svg{width:30px;height:30px;pointer-events:none}
.hold-talk p{margin:0;padding:8px 14px;border-radius:12px;background:var(--surface);color:var(--text);border:1px solid var(--border);font:600 1rem/1.35 system-ui,sans-serif;overflow-wrap:anywhere}
.hold-talk p:empty{display:none}`;
const MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';

/**
 * The button in `host`. `hear(text)` -> attachSpeech's report of what it did. `before()` as a press starts and `after()` once its
 * words are in: the host quiets the screen and rests its own listening. Returns { set({ on, side }), holding, el, destroy }.
 */
export function mountHoldToTalk(host, { hear, before = null, after = null, view = typeof window !== 'undefined' ? window : null,
  makeRecognizer = heldRecognizer, now = () => Date.now(), setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  const doc = host.ownerDocument;
  const el = doc.createElement('div');
  el.className = 'hold-talk'; el.hidden = true; el.dataset.side = 'right';
  el.innerHTML = `<style>${CSS}.hold-talk[hidden]{display:none}</style><button type="button" aria-label="${HOLD_WORDS.label}" aria-pressed="false">${MIC}</button><p role="status"></p>`;
  host.append(el);
  const btn = el.querySelector('button'), line = el.querySelector('p');
  let rec = null, held = false, from = 0, cap = null, noteTimer = null, rested = false;
  function note(text, stay = false) {
    clearTimer(noteTimer);
    line.textContent = text;
    if (text && !stay) noteTimer = setTimer(() => { line.textContent = ''; }, NOTE_MS);
  }
  const call = (f) => { try { f?.(); } catch (err) { console.error('hold to talk', err); } };
  function rest(on) { if (rested !== on) { rested = on; call(on ? before : after); } }
  function finish(mine, { text, error }) {
    if (rec !== mine) return;
    rec = null;
    release();                    // it ended while still held (an error, or the browser's own limit)
    rest(false);
    if (text) {
      let h = null;
      try { h = hear(text); } catch (err) { console.error('hold to talk: a command', err); }
      note(holdNote(text, h));
    } else if (now() - from < TAP_MS + SETTLE_MS && el.dataset.tap === '1') note(HOLD_WORDS.tap);
    else note(error === 'not-allowed' || error === 'service-not-allowed' ? HOLD_WORDS.blocked : error === 'audio-capture' ? HOLD_WORDS.noMic
      : error && error !== 'no-speech' && error !== 'aborted' ? HOLD_WORDS.failed : HOLD_WORDS.nothing);
  }
  function press() {
    if (held || el.hidden) return;
    if (rec) { rec.drop(); rec = null; }
    held = true; from = now(); el.dataset.tap = '';
    rest(true);
    btn.setAttribute('aria-pressed', 'true');
    note(HOLD_WORDS.listening, true);
    cap = setTimer(release, HOLD_MAX_MS);
    const mine = makeRecognizer({ view, onDone: (r) => finish(mine, r) });
    rec = mine;
    if (mine) mine.start(); else { release(); rest(false); note(HOLD_WORDS.failed); }
  }
  function release() {
    if (!held) return;
    held = false;
    clearTimer(cap);
    btn.setAttribute('aria-pressed', 'false');
    el.dataset.tap = now() - from < TAP_MS ? '1' : '';
    if (rec) { note('', true); rec.stop(); }
  }
  const on = [];
  const listen = (t, type, f) => { t.addEventListener(type, f); on.push(() => t.removeEventListener(type, f)); };
  listen(btn, 'pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); try { btn.setPointerCapture(e.pointerId); } catch { /* a made-up pointer */ } press(); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(btn, t, release);
  listen(btn, 'contextmenu', (e) => e.preventDefault());       // a long press on a phone
  // A key held down on it, for a keyboard or a switch set up as one.
  const isKey = (e) => e.key === ' ' || e.key === 'Enter';
  listen(btn, 'keydown', (e) => { if (isKey(e)) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) press(); } });
  listen(btn, 'keyup', (e) => { if (isKey(e)) { e.preventDefault(); e.stopPropagation(); release(); } });
  listen(btn, 'blur', release);
  listen(doc, 'visibilitychange', () => { if (doc.hidden) release(); });
  function stop() { release(); if (rec) { rec.drop(); rec = null; } rest(false); note(''); }
  return {
    el, holding: () => held,
    set({ on: want, side }) { el.dataset.side = side === 'left' ? 'left' : 'right'; if (!want) stop(); el.hidden = !want; },
    destroy() { stop(); clearTimer(noteTimer); for (const f of on) f(); el.remove(); },
  };
}

export { browserHasVoiceTyping as canHoldToTalk };
