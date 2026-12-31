// output.js - the OUTPUT BUS: a module says WHAT, the person's settings decide HOW.
//
// The mirror of input.js, and it exists for the same reason. The input bus stopped
// modules caring which switch someone owns. This stops them caring how that person
// wants to be told things. A module emits a VERB - "alert", "say" - and never learns
// whether it became speech, a banner, a tone, a blinking light or a message on another
// device in the house.
//
//   module -> verb -> [route by the PERSON'S settings, arbitrate, log] -> channels
//
// WHY THIS IS NOT A NOTIFICATION LIBRARY. Two things make it different, and both come
// from the same place the input bus did:
//
// 1. ROUTING IS A PROPERTY OF THE PERSON, not the app. The WheelTrak usability study
//    found notification preferences scattered across phone call, text and email, and
//    that most participants did NOT want their children or spouses notified because of
//    the care burden it created. That is not a feature request, it is a statement that
//    "how you tell me" belongs to the user, per verb, and travels with them. Same shape
//    as input bindings, same per-user storage.
//
// 2. EVERY UNDELIVERED MESSAGE IS RECORDED, with the reason. A notification that was
//    never spoken because something more urgent was already speaking is not nothing -
//    it is the output-side twin of a false activation, and nobody measures it either.
//    `onDelivery` sees the drops as well as the deliveries.
//
// ARBITRATION IS THE HARD PART, and Cici learned it the expensive way: there is one
// pair of ears. Two modules speaking at once is not twice the information, it is none.
// So each channel declares how many things it can do at once (speech: 1, a screen
// banner: 3), higher priority preempts lower, and a preempted message is put BACK in
// the queue rather than lost - unless it has been preempted so often it is stale, at
// which point saying it late is worse than not saying it.
//
// EVERYTHING EXPIRES. A message about something that happened five minutes ago,
// delivered now because the queue was busy, is noise that trains someone to ignore the
// channel. `ttlMs` is on every item and the default is deliberately short.
//
// Timers and the clock are injectable, so all of the above is tested as arithmetic.

import { loginOver, loginPaused, onLoginPause } from './auth.js';

// Ascending urgency. The order IS the priority - index in this array.
export const VERBS = ['status', 'say', 'notify', 'alert'];

// A channel is a way of reaching a person. `remote` (another device in the house) is
// named here but has no adapter yet; naming it costs nothing and keeps the routing
// vocabulary from having to change when it arrives.
export const CHANNELS = ['screen', 'speech', 'sound', 'light', 'remote'];

// The closed set of reasons a message did not arrive. Closed like input.js's REJECTIONS,
// and for the same reason: a research payload validates against it.
export const DROPS = [
  'no-channel',      // the person's routing sends this verb nowhere
  'no-adapter',      // routed to a channel this device does not have
  'muted',           // the channel is off right now (quiet hours, headphones out)
  'expired',         // it waited longer than it was worth
  'preempted',       // something more urgent took the channel, too many times
  'queue-full',      // the channel is saturated and this was the least urgent
  'failed',          // the adapter threw
  // A DISTINCT reason from `preempted`, on purpose. Preempted means something ELSE, more
  // urgent, took the channel; cancelled means the ORIGINATING caller superseded its own
  // earlier message — a stale word on an AAC board, the last of several rapid presses.
  // Same telemetry question either can't answer alone: "was this dropped by a priority
  // conflict, or because the source itself decided its own last thing no longer mattered."
  'cancelled',
];

export const DELIVERY_TOPIC = 'output/delivery';   // live diagnostic, not the record

// What a person gets by default, before they have expressed any preference. Chosen so a
// screen with no settings still WORKS: the loud things are loud, the quiet things are
// quiet, and nothing is silent. Bindable/configurable must never mean arrives inert -
// the same rule the input bus ships under.
export const DEFAULT_ROUTING = {
  status: ['screen'],
  say: ['speech'],
  notify: ['screen', 'sound'],
  alert: ['screen', 'speech', 'sound'],
};

// WHAT SOMEBODY CHOSE ON THE NOTIFICATIONS PAGE, as it is saved (one record on their own row). The page and every screen of theirs
// read it through here, so the two cannot disagree about what a record means.
export const OUTPUT_KEY = 'output-routing';
export const RECORD_VERSION = 1;
/** A saved record, checked: an unknown verb or channel is dropped, and a record from a future version is ignored whole (a half
 *  understood one could silence somebody's alerts). PURE. */
export function readOutputRecord(saved) {
  const mine = saved?.v === RECORD_VERSION ? saved : null;
  const known = (list) => (Array.isArray(list) ? list : []).filter((c) => CHANNELS.includes(c));
  return { v: RECORD_VERSION,
    routing: Object.fromEntries(VERBS.map((v) => [v, known(Array.isArray(mine?.routing?.[v]) ? mine.routing[v] : DEFAULT_ROUTING[v])])),
    muted: known(mine?.muted) };
}
// What a screen takes from it: whether each kind of message is SPOKEN or makes a SOUND, and what is muted. Not the rest: a screen has
// no banner of its own yet, and "another device" for everything read aloud would post every sentence to the person's other devices.
export const ROOM_CHANNELS = Object.freeze(['speech', 'sound']);
/** Apply a saved record to a screen's output bus. */
export function applyOutputRecord(output, saved) {
  if (!output) return;
  const rec = readOutputRecord(saved);
  output.setRouting(Object.fromEntries(VERBS.map((v) => [v, CHANNELS.filter((c) => (ROOM_CHANNELS.includes(c) ? rec.routing[v] : DEFAULT_ROUTING[v]).includes(c))])));
  for (const c of ROOM_CHANNELS) output.setMuted(c, rec.muted.includes(c));
}
// *** A PERSON SPEAKING IS NOT THE SCREEN READING ALOUD. *** The talk board's words are somebody's own voice, and "Asked Sam to come" is
// the answer to somebody asking for help: neither goes quiet because "Read aloud" was turned off. They take the usual way out.
export const OWN_VOICE_SOURCES = Object.freeze(['board', 'come-ask']);

export const priorityOf = (verb) => Math.max(0, VERBS.indexOf(verb));

export function createOutputBus({
  bus = null,
  channels = {},                 // name -> adapter
  routing = DEFAULT_ROUTING,
  now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  onDelivery = null,             // every outcome, delivered or dropped
  defaultTtlMs = 20000,
  queueLimit = 12,               // per channel
  maxPreemptions = 2,
  ownVoice = OWN_VOICE_SOURCES,  // the sources a person's "not spoken" and mutes do not reach
} = {}) {
  const isOwnVoice = (item) => !!item.source && ownVoice.includes(item.source);
  const queues = new Map();      // channel -> [item]
  const running = new Map();     // channel -> [{item, cancel}]
  const muted = new Set();
  let route = { ...routing };
  let seq = 0;

  const adapterFor = (name) => channels[name] || null;
  const concurrencyOf = (name) => Math.max(1, Number(adapterFor(name)?.concurrency) || 1);
  const queueOf = (name) => (queues.has(name) ? queues.get(name) : (queues.set(name, []), queues.get(name)));
  const runningOf = (name) => (running.has(name) ? running.get(name) : (running.set(name, []), running.get(name)));

  function report(item, channel, { delivered = false, reason = null } = {}) {
    const rec = {
      at: now(),
      id: item.id,
      verb: item.verb,
      priority: item.priority,
      channel,
      source: item.source || null,
      delivered,
      reason,
      // How long it sat between being emitted and being resolved. The output-side twin
      // of input latency, and the number that says whether a channel is oversubscribed.
      waitedMs: now() - item.at,
    };
    try { onDelivery?.(rec); } catch (err) { console.error('output log sink threw', err); }
    bus?.publish(DELIVERY_TOPIC, rec);
    // The caller's own `onReport` (emit, below): every outcome of THIS message, on every channel it went to.
    if (typeof item.onReport === 'function') {
      try { item.onReport({ ...rec }); } catch (err) { console.error('output onReport threw', err); }
    }
    return rec;
  }

  // ---- the queue ----------------------------------------------------------------

  const expired = (item) => now() - item.at >= item.ttlMs;

  // Highest priority first; among equals, oldest first, so a burst of the same verb
  // still comes out in the order it happened.
  function takeNext(name) {
    const q = queueOf(name);
    let best = -1;
    for (let i = 0; i < q.length; i++) {
      if (expired(q[i])) { report(q[i], name, { reason: 'expired' }); q.splice(i, 1); i--; continue; }
      if (best < 0 || q[i].priority > q[best].priority) best = i;
    }
    return best < 0 ? null : q.splice(best, 1)[0];
  }

  function start(name, item) {
    const adapter = adapterFor(name);
    const run = { item, cancel: null, done: false };
    runningOf(name).push(run);

    const finish = (outcome) => {
      if (run.done) return;
      run.done = true;
      const list = runningOf(name);
      const at = list.indexOf(run);
      if (at >= 0) list.splice(at, 1);
      if (outcome) report(item, name, outcome);
      pump(name);
    };
    run.finish = finish;

    let result;
    try {
      // The caller's `onReport` stays here: a channel is handed the message, not the caller's callback.
      const { onReport: _mine, ...plain } = item;
      result = adapter.present(plain, { done: () => finish({ delivered: true }) });
    } catch (err) {
      console.error(`output channel "${name}" threw`, err);
      finish({ reason: 'failed' });
      return;
    }
    // An adapter may return a promise, return a cancel function, or call done() itself.
    // All three are normal: speech resolves when it stops speaking, a banner resolves on
    // a timer, a tone resolves immediately.
    if (typeof result === 'function') run.cancel = result;
    else if (result && typeof result.then === 'function') {
      result.then(() => finish({ delivered: true }), (err) => {
        console.error(`output channel "${name}" failed`, err);
        finish({ reason: 'failed' });
      });
    } else if (result && typeof result.cancel === 'function') {
      run.cancel = result.cancel;
      if (result.done && typeof result.done.then === 'function') {
        result.done.then(() => finish({ delivered: true }), () => finish({ reason: 'failed' }));
      }
    }
  }

  // Take the channel away from the least urgent thing on it, if this is more urgent.
  function preemptFor(name, item) {
    const list = runningOf(name);
    if (list.length < concurrencyOf(name)) return true;
    let victim = null;
    for (const run of list) if (!victim || run.item.priority < victim.item.priority) victim = run;
    if (!victim || victim.item.priority >= item.priority) return false;

    try { victim.cancel?.(); } catch (err) { console.error('cancel threw', err); }
    const evicted = victim.item;
    victim.finish(null);                       // removed from `running`, no record yet

    evicted.preemptions = (evicted.preemptions || 0) + 1;
    // Put it back - being interrupted is not the same as being unwanted. But a message
    // that keeps losing the channel is getting stale, and saying it long after the
    // moment has passed is worse than not saying it.
    if (evicted.preemptions <= maxPreemptions && !expired(evicted)) {
      queueOf(name).push(evicted);
      report(evicted, name, { reason: 'preempted' });
    } else {
      report(evicted, name, { reason: 'preempted' });
    }
    return true;
  }

  function pump(name) {
    const list = runningOf(name);
    while (list.length < concurrencyOf(name)) {
      const item = takeNext(name);
      if (!item) return;
      start(name, item);
    }
  }

  // SOMEBODY MAY HAVE SIGNED OUT OR IN (auth.js): what is being said stops at once, and that, what waited, and what is pressed
  // meanwhile are kept, in order, until the site has said who is here. The same person: said then, unless it has grown too old.
  // Anybody else, or nobody: dropped.
  let kept = [];                 // { name, item }
  const offLogin = onLoginPause((what) => {
    if (what === 'left') return;                   // quiet still
    if (what === 'quiet') {
      const was = [...running].flatMap(([name, list]) => list.map((r) => ({ name, item: r.item })));
      for (const [name, q] of queues) was.push(...q.splice(0).map((item) => ({ name, item })));
      kept.push(...was.sort((a, b) => a.item.at - b.item.at));
      for (const list of running.values()) for (const run of [...list]) {
        try { run.cancel?.(); } catch (err) { console.error('cancel threw', err); }
        run.finish(null);          // no record yet: it is still to be said
      }
      return;
    }
    const left = kept; kept = [];
    for (const { name, item } of left) {
      if (what !== 'on') report(item, name, { reason: 'muted' });
      else if (expired(item)) report(item, name, { reason: 'expired' });
      else enqueue(name, item);
    }
    if (what !== 'on') silence();
  });

  function enqueue(name, item) {
    if (!adapterFor(name)) return report(item, name, { reason: 'no-adapter' });
    if (muted.has(name) && !isOwnVoice(item)) return report(item, name, { reason: 'muted' });
    if (loginPaused()) {
      if (loginOver()) return report(item, name, { reason: 'muted' });
      kept.push({ name, item });
      return null;
    }

    if (runningOf(name).length < concurrencyOf(name)) { start(name, item); return null; }
    // QUEUED BEFORE THE VICTIM IS EVICTED (2026-10-09, found by the two-step "Say it again?" work): evicting pumps
    // the channel, and the slot it frees must go to THIS item - the most urgent - not to whatever was already
    // waiting. Pushed after, an alert lost the slot it had just won to an older queued `say`. If nothing can be
    // evicted, it comes straight back out and takes the ordinary queue path below.
    const q0 = queueOf(name);
    q0.push(item);
    if (preemptFor(name, item)) { pump(name); return null; }
    q0.splice(q0.indexOf(item), 1);

    const q = queueOf(name);
    if (q.length >= queueLimit) {
      // Saturated. Drop the least urgent thing waiting - which may well be this one.
      let worst = item, worstAt = -1;
      q.forEach((x, i) => { if (x.priority < worst.priority) { worst = x; worstAt = i; } });
      if (worstAt >= 0) q.splice(worstAt, 1);
      report(worst, name, { reason: 'queue-full' });
      if (worst === item) return null;
    }
    q.push(item);
    return null;
  }

  // ---- the front door -------------------------------------------------------------

  // `onReport(rec)` (row 2.66, optional): told every outcome of THIS message - the same record `onDelivery` and
  // DELIVERY_TOPIC get, channel by channel, including one that happens before `emit` returns (a voice that fails
  // at once). It is how a game knows its answer has finished being said, with or without a bus (quiz_flow.js
  // createSpeechWatch); a channel is never handed it.
  function emit({ verb = 'notify', text = '', source = null, data = null, ttlMs = null,
                  priority = null, exclude = [], onReport = null, owner = null, within = null, through = null } = {}) {
    const v = VERBS.includes(verb) ? verb : 'notify';
    const item = {
      id: `o${++seq}`,
      verb: v,
      priority: Number.isFinite(priority) ? Number(priority) : priorityOf(v),
      text: String(text || ''),
      source, data,
      at: now(),
      ttlMs: Number.isFinite(ttlMs) && ttlMs > 0 ? Number(ttlMs) : defaultTtlMs,
      preemptions: 0,
      ...(typeof onReport === 'function' ? { onReport } : {}),
      // Whose words they are (module.js ownedOutput), and what still sounds while the screen is muted (audio_bus.js THROUGH): an `alert`
      // is by definition the message that was meant to interrupt.
      ...(owner != null && owner !== '' ? { owner: String(owner), ...(Array.isArray(within) && within.length ? { within: within.map(String) } : {}) } : {}),
      ...(through || v === 'alert' || (source && ownVoice.includes(source)) ? { through: through || 'alarm' } : {}),
    };

    // `exclude` exists for exactly one caller: the remote receiver, re-emitting a
    // message that ARRIVED from another device. Without it, a person whose routing
    // includes `remote` would post it straight back out and the two devices would talk
    // to each other forever. Excluding a channel here still lets the person's own
    // screen/speech/sound choices apply — it only forbids the bounce.
    const names = ((isOwnVoice(item) ? DEFAULT_ROUTING[v] : route[v]) || []).filter((c) => !exclude.includes(c));
    if (!names.length) { report(item, null, { reason: 'no-channel' }); return item.id; }
    // One item, several channels: each gets its own copy, because they succeed and fail
    // independently. Speech being busy must not stop the banner appearing.
    for (const name of names) enqueue(name, { ...item });
    return item.id;
  }

  // Convenience, and the names modules will actually type.
  const say = (text, opts = {}) => emit({ ...opts, verb: 'say', text });
  const notify = (text, opts = {}) => emit({ ...opts, verb: 'notify', text });
  const alert = (text, opts = {}) => emit({ ...opts, verb: 'alert', text });
  const status = (text, opts = {}) => emit({ ...opts, verb: 'status', text });

  function setRouting(next) {
    route = {};
    for (const v of VERBS) {
      const list = (next && next[v]) || [];
      route[v] = list.filter((c) => CHANNELS.includes(c));
    }
    return { ...route };
  }

  function setMuted(name, on) {
    if (on) muted.add(name); else muted.delete(name);
    if (!on) pump(name);
    return [...muted];
  }

  // *** CANCEL ONE MESSAGE BY ID, NOT THE WHOLE CHANNEL. *** `silence()` already existed for
  // "stop everything, now" (the panic button, sleep) — this is the missing piece: a caller
  // taking back ONE thing IT SAID, the moment a newer one supersedes it. Without this, a
  // module wanting "the last press is the one worth hearing" or "a stale AAC word must not
  // keep talking over the one just tapped" had no honest way to ask for that through the bus
  // at all, which is the actual reason several modules called `voice.js` directly instead of
  // going through `say()` — MIKE_CHANGE_LIST.md's own finding, not a guess made while adding
  // this. Checks the queue first (cheap, no side effect on anything running), then whichever
  // channel has it in flight. Returns whether anything was actually found and cancelled, so a
  // caller can tell "the thing I cancelled was already done" from "I found and stopped it".
  function cancel(id) {
    if (!id) return false;
    for (const [name, q] of queues) {
      const i = q.findIndex((x) => x.id === id);
      if (i >= 0) {
        const [it] = q.splice(i, 1);
        report(it, name, { reason: 'cancelled' });
        return true;
      }
    }
    for (const [name, list] of running) {
      const run = list.find((r) => r.item.id === id);
      if (run) {
        try { run.cancel?.(); } catch (err) { console.error('cancel threw', err); }
        run.finish({ reason: 'cancelled' });
        return true;
      }
    }
    const i = kept.findIndex((k) => k.item.id === id);
    if (i >= 0) { const [{ name, item }] = kept.splice(i, 1); report(item, name, { reason: 'cancelled' }); return true; }
    return false;
  }

  // Stop everything, now. The caregiver-facing panic button, and what a screen does when
  // it goes to sleep - the output-side twin of the input bus's releaseAll().
  function silence() {
    for (const { name, item } of kept.splice(0)) report(item, name, { reason: 'muted' });
    for (const [name, list] of running) {
      // ORDER MATTERS. Finishing a running item pumps the channel, so if the queue is
      // still full the "silence" immediately starts the next thing and the screen keeps
      // talking. Empty the queue first, then stop what is in flight.
      const q = queueOf(name);
      while (q.length) report(q.pop(), name, { reason: 'muted' });
      for (const run of [...list]) {
        try { run.cancel?.(); } catch (err) { console.error('cancel threw', err); }
        run.finish({ reason: 'muted' });
      }
    }
  }

  return {
    emit, say, notify, alert, status,
    // This bus calls a message's `onReport` (emit, above). A caller that needs it checks for this first.
    reports: true,
    cancel,
    setRouting, getRouting: () => ({ ...route }),
    setMuted, isMuted: (name) => muted.has(name),
    silence,
    pending: (name) => queueOf(name).length,
    active: (name) => runningOf(name).length,
    channels: () => Object.keys(channels),
    destroy() { offLogin(); silence(); queues.clear(); running.clear(); },
  };
}
