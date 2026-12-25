// talk_window.js — SPEAKING INTO A PANEL: a microphone button for a panel that takes words (row 2.748, Mike 2026-12-23: "I would
// like it to be like a microphone ... so that I can have modules open and be actively working on them while I speak to you").
//
// CHECKED FIRST: the site has one speech input (input_speech.js), and Nimrod's Talk button already opens its dictation window.
// This is that window by itself, for a panel without Nimrod's notes and reviews. It opens no microphone: the screen's own
// "Spoken commands" does (off unless somebody turned it on), with the engine chosen there, which decides where the sound goes.
// When that is off it says so and where to turn it on, so a press is never answered with nothing.

import { SPEECH_TOPICS, DELIVERY_TOPIC, AI_DEFAULTS } from './nimrod_ai.js';

export const TALK_WORDS = Object.freeze({
  start: 'Speak', stop: 'Listening… press to stop',
  help: 'Say it instead of typing. The screen writes down what you say.',
  off: 'This screen is not listening. Turn on “Spoken commands” under Voice in the settings menu (⚙); it says there where the sound goes. You can still type.',
});
// How long the speech layer has to say it heard the window open: it answers in the same moment when it is running, so 0.8 s
// is long enough to be sure and short enough to feel like an answer to the press (Nimrod's own number).
const ANSWER_MS = 800;

/**
 * `onText(words, heard)` for each thing said (`heard`: the speech layer's whole answer, with who said it when it could tell); `onChange()` when it opens, closes or has something to say.
 * `idleMs()` how long it stays open after the last words. Returns { on(), hint(), toggle(), stop(), hold(ms), release(), destroy() }.
 */
export function createTalkWindow({ bus, source, instanceId = null, idleMs = () => AI_DEFAULTS.listenMs, onText = () => {}, onChange = () => {} } = {}) {
  let on = false, held = false, heardBack = false, hint = '';
  let idle = null, wait = null, hush = null;
  const offs = [];
  const tell = () => { try { bus?.publish?.(SPEECH_TOPICS.grammar, { source, instanceId, open: on && !held, words: [], dictation: true, phase: 'chat' }); } catch (err) { console.error('talk window', err); } };
  const arm = () => { clearTimeout(idle); idle = setTimeout(stop, idleMs()); };
  function start() {
    if (on) return;
    on = true; heardBack = false; hint = '';
    tell(); arm();
    clearTimeout(wait);
    wait = setTimeout(() => { if (on && !heardBack) { stop(); hint = TALK_WORDS.off; onChange(); } }, ANSWER_MS);
    onChange();
  }
  function stop() {
    for (const t of [idle, wait, hush]) clearTimeout(t);
    const was = on;
    on = false; held = false; hint = '';
    if (was) { tell(); onChange(); }
  }
  function release() { clearTimeout(hush); if (held) { held = false; tell(); } }
  // The screen's own voice is not the person: shut while it speaks, for at most `ms` if nothing says it finished.
  function hold(ms) { if (!on) return; held = true; tell(); clearTimeout(hush); hush = setTimeout(release, ms); }
  const hear = (topic, fn) => { try { const off = bus?.subscribe?.(topic, fn); if (typeof off === 'function') offs.push(off); } catch { /* no bus */ } };
  hear(SPEECH_TOPICS.answering, (p) => { if (on && p?.on && (p.instanceId ?? null) === instanceId) heardBack = true; });
  hear(SPEECH_TOPICS.answer, (p) => {
    if (!on || held || p?.dictation !== true || (p.instanceId ?? instanceId) !== instanceId) return;
    const t = String(p.text || '').trim();
    if (t) { arm(); onText(t, p); }
  });
  return { on: () => on, hint: () => hint, toggle: () => (on ? stop() : start()), stop, hold, release,
    destroy() { stop(); for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } } } };
}
export { DELIVERY_TOPIC };
