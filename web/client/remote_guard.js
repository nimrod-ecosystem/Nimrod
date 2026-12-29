// remote_guard.js — WHAT A PRESS FROM A PHONE MAY NOT START: a camera or a microphone (row 2.795).
//
// sender.js `asRemotePress` marks a press that came over the network, and the call code asks it before answering or opening
// anything. That mark lasts only until the press returns. A dashboard takes seconds to open and may start its own camera
// panel, and a click may start a module's microphone from a timer. So for a while after such a press this file refuses the
// browser's camera, microphone, and speech recognition too, whichever module asks.
//
// WHAT IS STILL ALLOWED: what the room had on already. A person who points with their face, or speaks to the screen, must not
// lose that because somebody chose a dashboard from a phone. And a touch, a click, or a key on this screen ends the wait at
// once: that is somebody in the room.
//
// The two waits, argued. PRESS_MS 3000: a module opens what it opens within a second or two of a press. BOARD_MS 30000: a
// Raspberry Pi can take twenty seconds to load a dashboard's page and its panels. A dashboard may open by loading the page
// again (screen_switch.js), so its wait, and what was on, are carried over in this tab's sessionStorage.
//
// WITHOUT sender.js's mark NOTHING IS PRESSED: `run` answers false. A phone that presses nothing is better than one that can
// answer a call.

import * as sender from './sender.js';

export const PRESS_MS = 3000;
export const BOARD_MS = 30000;
const KEY = 'nimrod.remote.guard';

export function createRemoteGuard({
  win = (typeof window !== 'undefined' ? window : null),
  media = win?.navigator?.mediaDevices || null,
  store = (() => { try { return win?.sessionStorage || null; } catch { return null; } })(),
  now = () => Date.now(),
  press = sender.asRemotePress,
} = {}) {
  let until = 0;
  let before = [];                       // what the room had on when the press came: 'audio' | 'video' | 'speech'
  const live = [];                       // the tracks this page was given
  let speech = false;                    // speech recognition was started from the room
  try {
    const kept = JSON.parse(store?.getItem(KEY) || 'null');
    store?.removeItem(KEY);
    if (kept && kept.until > now() && kept.until <= now() + BOARD_MS) { until = kept.until; before = Array.isArray(kept.on) ? kept.on : []; }
  } catch { /* nothing kept */ }

  const on = () => {
    const kinds = new Set(before);
    for (const t of live) if (t.readyState === 'live') kinds.add(t.kind);
    if (speech) kinds.add('speech');
    return [...kinds];
  };
  const blocked = () => now() < until;
  const refusal = () => new DOMException('Somebody in the room opens the camera and microphone, not a phone.', 'NotAllowedError');

  const rawGet = media?.getUserMedia;
  const guarded = typeof rawGet === 'function' ? async function getUserMedia(c) {
    if (blocked()) {
      const has = on();
      if ((c?.audio && !has.includes('audio') && !has.includes('speech')) || (c?.video && !has.includes('video'))) throw refusal();
    }
    const stream = await rawGet.call(media, c);
    try {
      for (let i = live.length - 1; i >= 0; i -= 1) if (live[i].readyState !== 'live') live.splice(i, 1);
      live.push(...stream.getTracks());
    } catch { /* a stand-in stream in a test */ }
    return stream;
  } : null;
  if (guarded) media.getUserMedia = guarded;

  const Rec = win?.SpeechRecognition || win?.webkitSpeechRecognition || null;
  const rawStart = Rec?.prototype?.start;
  const start = typeof rawStart === 'function' ? function start(...a) {
    if (blocked() && !on().some((k) => k === 'speech' || k === 'audio')) throw refusal();
    speech = true;
    return rawStart.apply(this, a);
  } : null;
  if (start) Rec.prototype.start = start;

  const room = (e) => { if (e.isTrusted) { until = 0; before = []; try { store?.removeItem(KEY); } catch { /* none */ } } };
  for (const t of ['pointerdown', 'keydown']) win?.addEventListener?.(t, room, { capture: true, passive: true });

  return {
    /** Do `fn` as a press from somewhere else. `board`: it opens a dashboard. false: nothing was pressed. */
    run(fn, { board = false } = {}) {
      if (typeof press !== 'function') return false;
      if (!blocked()) before = on();
      until = Math.max(until, now() + (board ? BOARD_MS : PRESS_MS));
      if (board) { try { store?.setItem(KEY, JSON.stringify({ until, on: before })); } catch { /* the page may not reload */ } }
      press(fn);
      return true;
    },
    blocked,
    destroy() {
      if (guarded && media.getUserMedia === guarded) media.getUserMedia = rawGet;
      if (start && Rec.prototype.start === start) Rec.prototype.start = rawStart;
      for (const t of ['pointerdown', 'keydown']) win?.removeEventListener?.(t, room, { capture: true });
    },
  };
}
