// live_song.js - A SONG WHOSE PARTS ARE PLAYED AS IT GOES (row 2.872). Mike, 2026-12-27: *"that note would just not play unless you click
// it, or it has like a backup sound that plays"*, *"the tempo of the music could actually change"*, *"if the music could be sort of
// generated from the game as opposed to just placed inside of it"*.
//
// THE SAME SONGS AS EVER: the notes are rhythm_tracks.js's (`partsOf`), which `renderTrack` mixes whole. This plays them one by one, so a
// part can drop out, change its instrument, or speed up while it goes. The mixed song stays, for a device this is too much for
// (`liveEnough`), and for anything that only wants music underneath.
//
// *** ONE SOUND ENGINE. *** The rhythm game, the synths, and later the dashboard's music all play through this. The way to the speaker is
// game_tones.js's (the arbiter, the mixer's effects, a chosen speaker), not another of its own.
//
// `audio` LEFT OUT: whoever uses it answers to the speaker arbiter itself (the rhythm game does), and pauses it when told to.
//
// AN INSTRUMENT is { play(ac, to, { midi, at, long, level, dull, up }) -> { stop(at) } }: `at` in the context's seconds, `long` in seconds
// (null: until `stop`), `dull` for a note somebody missed. A KIT is the same with `hit` for `midi`. `voiceOf` makes one from plain data.
// One that keeps things sounding on its own may have `quiet()`, called when it is replaced and when the song is destroyed.
//
// THE CLOCK is the sound card's. `ms()` is where the song is, in the milliseconds it was written in (chartOf's), whatever its speed.

import { createGameTones } from './game_tones.js';
import { MUSIC_GROUP, GAME_MUSIC_PRIORITY } from './audio_bus.js';
import { STEPS, VOICES, FINISH, TRACK_RATE, partsOf, hitSamples, midiOf } from './rhythm_tracks.js';

export const PARTS = Object.freeze(['tune', 'bass', 'chords', 'drums']);
// How far ahead notes are handed to the sound card, and how often. FOR shorter: a change of speed is heard sooner. AGAINST: a page busy
// drawing for longer than this leaves a gap. A fifth of a second is a dozen frames.
const AHEAD_S = 0.2, LOOK_MS = 50;
const AHEAD_HIDDEN_S = 1.5;             // browsers run a hidden page's timers once a second
const START_S = 0.1;                    // from play to the first bar, so its first notes are not already late
const LATE_S = 0.05;                    // a note later than this is left out: heard, it would be a wrong beat
export const SPEEDS = Object.freeze({ min: 0.5, max: 2 });   // past these the drums stop sounding like drums
// How open the music is, as the highest sound let through: 0 is behind a door, 1 is everything there is.
const SHUT_HZ = 300, OPEN_HZ = 16000;
export const openHz = (x) => SHUT_HZ * (OPEN_HZ / SHUT_HZ) ** clamp(x, 0, 1);

function clamp(v, lo, hi) { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : hi; }
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// ---- instruments -------------------------------------------------------------------------------------------------------------
const waves = new WeakMap();            // AudioContext -> Map(overtones -> { wave, top })
function waveFor(ac, overtones) {
  let mine = waves.get(ac);
  if (!mine) waves.set(ac, mine = new Map());
  let w = mine.get(overtones);
  if (!w) {
    const n = Math.max(...overtones.map((o) => o[0])) + 1;
    const real = new Float32Array(n), imag = new Float32Array(n);
    for (const [k, a] of overtones) imag[k] += a;
    let top = 0;
    for (let i = 0; i < 512; i += 1) { let y = 0; for (const [k, a] of overtones) y += a * Math.sin((2 * Math.PI * k * i) / 512); top = Math.max(top, Math.abs(y)); }
    mine.set(overtones, w = { wave: ac.createPeriodicWave(real, imag, { disableNormalization: true }), top: top || 1 });
  }
  return w;
}

/** An instrument from plain data: { overtones, fall, level }, as VOICES has. */
export function voiceOf(data) {
  return {
    play(ac, to, { midi, at, long = null, level = 1, dull = false, up = 0.004 }) {
      const o = ac.createOscillator(), g = ac.createGain();
      const { wave, top } = waveFor(ac, data.overtones);
      const f = hz(midi);
      o.setPeriodicWave(wave);
      // A MISSED NOTE: the same one, softer, a third of a half step flat, with its brightness gone. FOR a different sound altogether: it is
      // clearer. AGAINST, and it decides it: the tune still has to make sense to somebody who misses most of it.
      o.frequency.value = dull ? f * 2 ** (-0.33 / 12) : f;
      const peak = (data.level * level * (dull ? 0.5 : 1)) / top;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(peak, at + up);
      g.gain.setTargetAtTime(0, at + up, data.fall * (dull ? 0.4 : 1));
      let soft = null;
      if (dull) { soft = ac.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = f * 1.2; o.connect(soft); soft.connect(g); } else o.connect(g);
      g.connect(to);
      o.onended = () => { try { g.disconnect(); soft?.disconnect(); } catch { /* gone */ } };
      if (data.ping && !dull) {
        const [times, loud, fall] = data.ping, p = ac.createOscillator(), h = ac.createGain();
        p.frequency.value = f * times;
        h.gain.setValueAtTime(loud * level, at); h.gain.setTargetAtTime(0, at, fall);
        p.connect(h); h.connect(to); p.onended = () => { try { h.disconnect(); } catch { /* gone */ } };
        p.start(at); p.stop(at + fall * 6);
      }
      const stop = (t = ac.currentTime) => { try { g.gain.setTargetAtTime(0, Math.max(t, at), 0.02); o.stop(Math.max(t, at) + 0.12); } catch { /* already over */ } };
      o.start(at);
      if (long != null) stop(at + long);
      return { stop };
    },
  };
}

const hits = new WeakMap();             // AudioContext -> Map(hit -> AudioBuffer)
/** A kit from a function that gives a hit's samples: (hit, rate) -> Float32Array, or null for one it does not have. */
export function kitOf(samples) {
  return {
    play(ac, to, { hit, at, level = 1, long = null, tune = 0 }) {
      let mine = hits.get(ac);
      if (!mine) hits.set(ac, mine = new Map());
      let kit = mine.get(samples);
      if (!kit) mine.set(samples, kit = new Map());
      if (!kit.has(hit)) {
        const y = samples(hit, TRACK_RATE);
        let b = null;
        if (y?.length) { b = ac.createBuffer(1, y.length, TRACK_RATE); b.getChannelData(0).set(y); }
        kit.set(hit, b);
      }
      const buffer = kit.get(hit);
      if (!buffer) return { stop() {} };
      const s = ac.createBufferSource(), g = ac.createGain();
      s.buffer = buffer; g.gain.value = level;
      if (tune) s.playbackRate.value = 2 ** (tune / 12);       // in half steps, for a kit somebody tuned (drum_kits.js)
      s.connect(g); g.connect(to);
      s.onended = () => { try { g.disconnect(); } catch { /* gone */ } };
      s.start(at);
      if (long != null) { g.gain.setTargetAtTime(0, at + long, 0.001); s.stop(at + long + 0.01); }   // cut short, without a click
      return { stop(t = ac.currentTime) { try { s.stop(Math.max(t, at)); } catch { /* already over */ } } };
    },
  };
}
const plainKit = kitOf((hit, rate) => hitSamples(hit, rate));
const plain = new Map(Object.entries(VOICES).map(([k, v]) => [k, voiceOf(v)]));
const instrumentOf = (x) => (typeof x === 'string' ? plain.get(x) : typeof x?.play === 'function' ? x : x?.overtones ? voiceOf(x) : null);

// ---- the way through -----------------------------------------------------------------------------------------------------------
// parts -> how open -> rounded off -> out; the tune and the pressed notes also into the echo. A pressed note is not muffled.
let curve = null;
export const WIDE = 3;                          // how far past full the mix may go before it is rounded off
/** `names`: the parts. `echoed`: the ones that are heard again, quieter. Exported for band.js. */
export function wire(ac, out, names = PARTS, echoed = ['tune']) {
  const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  if (!curve) { curve = new Float32Array(2049); for (let i = 0; i < 2049; i += 1) curve[i] = Math.tanh(((i - 1024) / 1024) * WIDE * FINISH.drive); }
  const round = ac.createWaveShaper(); round.curve = curve; round.connect(out);
  const all = gain(1 / WIDE, round);
  const door = ac.createBiquadFilter(); door.type = 'lowpass'; door.frequency.value = OPEN_HZ; door.Q.value = -3; door.connect(all);
  const parts = Object.fromEntries(names.map((p) => [p, gain(1, door)]));
  const pressed = gain(1, all);
  const echo = ac.createDelay(4), back = gain(FINISH.echo, echo);      // 4 s: three steps of the slowest song at half speed is 2.5
  for (const p of echoed) parts[p].connect(echo);
  pressed.connect(echo); echo.connect(back); back.connect(door);
  return { all, door, parts, pressed, echo, off() { for (const n of [round, all, door, echo, back, pressed, ...Object.values(parts)]) { try { n.disconnect(); } catch { /* gone */ } } } };
}

// What is being HEARD now, in the context's seconds. The browser says which moment reached the speaker and when; a browser that does not
// is asked for its delay. It is not past what has been made (a context the browser has put to sleep).
// EVENED OUT: a Pi's answers wander by 30 ms from one moment to the next (measured 2026-12-27), and a note drawn by them would shiver. So
// the page's own clock carries it, moved a twentieth of the way to each new answer; a tenth of a second out is a real jump, and is taken.
/** heard(ac) -> seconds. `fresh()` before a new beginning. `now` is performance.now, or a test's own. */
export function heardClock(now = () => performance.now()) {
  let ahead = null;
  const heard = (ac) => {
    try {
      const s = ac.getOutputTimestamp?.();
      if (s && s.contextTime > 0 && s.performanceTime > 0) {
        const said = s.contextTime - s.performanceTime / 1000;
        ahead = ahead == null || Math.abs(said - ahead) > 0.1 ? said : ahead + (said - ahead) / 20;
        return Math.min(ac.currentTime, now() / 1000 + ahead);
      }
    } catch { /* asked the other way */ }
    return ac.currentTime - (Number(ac.outputLatency) || Number(ac.baseLatency) || 0);
  };
  heard.fresh = () => { ahead = null; };
  return heard;
}

/** The song mixed by the browser itself, through the same parts: for a suite, and for `liveEnough`. An AudioBuffer. */
export async function mixLive(id, { song = partsOf(id), rate = TRACK_RATE, from = 0, bars = null, make = (n, r) => new OfflineAudioContext(1, n, r), change = null } = {}) {
  const count = Math.min(song.bars - from, bars || song.bars);
  const per = song.stepMs / 1000;
  const ac = make(Math.ceil((count * STEPS * per + (bars ? 0 : 1.5)) * rate), rate);
  const w = wire(ac, ac.destination);
  w.echo.delayTime.value = FINISH.echoSteps * per;
  change?.(w, ac);
  for (const e of song.events) {
    const at = (e.step - from * STEPS) * per;
    if (at < 0 || e.step >= (from + count) * STEPS) continue;
    if (e.hit) plainKit.play(ac, w.parts.drums, { hit: e.hit, at, level: e.loud, long: e.steps ? e.steps * per : null });
    else plain.get(e.voice).play(ac, w.parts[e.part], { midi: e.midi, at, long: e.steps * per, level: e.loud, up: e.up });
  }
  return ac.startRendering();
}

// A song has to be made this many times faster than it plays before it is played live. FOR lower: more devices get it. AGAINST: the same
// computer is drawing the game at the time, and sound that breaks up is worse than sound that cannot change. A guess until a Pi is measured.
export const LIVE_ENOUGH = 8;
let enough = null;
/** Whether this device can play a song live: { ok, times } (how many times faster than it plays). Measured once for the page, on a few bars. */
export function liveEnough({ now = () => performance.now(), mix = mixLive } = {}) {
  enough = enough || (async () => {
    try {
      await mix('night-train', { from: 3, bars: 1 });           // the first one also loads what the browser needs
      const t0 = now();
      const made = await mix('night-train', { from: 3, bars: 4 });
      const times = (made.duration * 1000) / Math.max(0.1, now() - t0);
      return { ok: times >= LIVE_ENOUGH, times };
    } catch { return { ok: false, times: 0 }; }
  })();
  return enough;
}

// ---- the song ------------------------------------------------------------------------------------------------------------------
/** `song`: the parts of one that is not Nimrod's own (midi_song.js), in `partsOf`'s shape. The calls are in the header of this file's row in docs, and below. `every`, `hidden`: a suite's timer and page. */
export function createLiveSong({ id, song = partsOf(id), audio = null, audioId = 'live-song', volume = 0.5, fx = undefined, makeContext = undefined,
  every = (fn, ms) => { const t = setInterval(fn, ms); return () => clearInterval(t); },
  hidden = () => typeof document !== 'undefined' && document.hidden, now = () => performance.now() } = {}) {
  const events = [...song.events].sort((a, b) => a.step - b.step);
  const notes = Object.freeze(events.filter((e) => e.part === 'tune').map((e) => Object.freeze({
    i: e.i, ms: Math.round(e.step * song.stepMs), long: Math.round(e.steps * song.stepMs), midi: e.midi })));
  const last = song.bars * STEPS;
  const levels = Object.fromEntries(PARTS.map((p) => [p, 1]));
  const played = {};                     // part -> an instrument somebody chose
  const told = { end: new Set(), bar: new Set() };
  const live = new Set();                // { h, until, own, i }: notes handed over and not over yet; `own`, a tune note's own way out
  let loudOf = null;                     // the game's say on how loud each tune note is
  const taken = new Set();               // tune notes somebody pressed: the song's own copy is not wanted as well
  let w = null, ac = null, stopLook = null;
  let wants = false, running = false, dead = false;
  let speed = 1, door = 1;
  let at = 0;                            // the step it stands at while it is not running
  let anchors = [];                      // [{ step, t, per }]: from `t`, a step takes `per` seconds
  let next = 0, sent = 0, bar = -1, shown = -Infinity, late = 0;

  const speaker = createGameTones({ audio, audioId, channel: 'media', tier: 'media', group: MUSIC_GROUP, groupPriority: GAME_MUSIC_PRIORITY,
    volume, ...(fx === undefined ? {} : { fx }), ...(makeContext ? { makeContext } : {}),
    onLevel: (level) => { if (level === 0) halt(); else if (wants && !running) go(); } });

  function graph() {
    const n = speaker.node();
    if (!n) return null;
    if (w && ac === n.ac) return w;
    ac = n.ac;
    w = wire(ac, n.out);
    for (const p of PARTS) w.parts[p].gain.value = levels[p];
    w.door.frequency.value = openHz(door);
    return w;
  }
  const per = () => song.stepMs / 1000 / speed;
  const stepAt = (t) => { let a = anchors[0]; for (const b of anchors) if (b.t <= t) a = b; return a.step + (t - a.t) / a.per; };
  const timeOf = (step) => { let a = anchors[0]; for (const b of anchors) if (b.step <= step) a = b; return a.t + (step - a.step) * a.per; };
  const hears = heardClock(now); const heard = () => hears(ac);
  function here() {
    if (!running) return at;
    shown = Math.max(shown, stepAt(heard()));         // it does not step back when the browser changes its mind about the delay
    return shown;
  }

  function hand(e, t) {
    const pace = anchors[anchors.length - 1].per;
    const inst = played[e.part] || (e.hit ? plainKit : plain.get(e.voice));
    const what = e.hit ? { hit: e.hit, at: t, level: e.loud, long: e.steps ? e.steps * pace : null } : { midi: e.midi, at: t, long: e.steps * pace, level: e.loud, up: e.up };
    let own = null;
    if (e.part === 'tune') {
      if (taken.has(e.i)) return;
      if (loudOf) { let l = 1; try { l = clamp(loudOf(notes[e.i]), 0, 1); } catch (err) { console.error('live song: how loud', err); } if (l === 0) return; what.level *= l; }
      own = ac.createGain(); own.connect(w.parts.tune);
    }
    try { live.add({ h: inst.play(ac, own || w.parts[e.part], what), until: t + (what.long || 0.5) + 0.2, own, i: e.i }); } catch (err) { console.error('live song: a note', err); }
  }
  function drop(n) { live.delete(n); try { n.own?.disconnect(); } catch { /* gone */ } }
  // The song's own copy of a note somebody pressed: gone in a few milliseconds if it is sounding, and before it starts if it is not.
  function hush(i) {
    taken.add(i);
    for (const n of live) if (n.own && n.i === i) { n.own.gain.setTargetAtTime(0, ac.currentTime, 0.004); n.h?.stop?.(ac.currentTime); }
  }
  function look() {
    if (!running) return;
    const t = ac.currentTime;
    sent = Math.max(sent, t + (hidden() ? AHEAD_HIDDEN_S : AHEAD_S));
    for (; next < events.length; next += 1) {
      const when = timeOf(events[next].step);
      if (when >= sent) break;
      if (when < t - LATE_S) { late += 1; continue; }
      hand(events[next], Math.max(when, t));
    }
    for (const n of live) if (n.until < t) drop(n);
    while (anchors.length > 1 && anchors[1].t < t - 5) anchors.shift();      // 5 s: far longer than any speaker's delay
    const step = here();
    const b = Math.floor(step / STEPS);
    if (b > bar && b < song.bars) { bar = b; tell('bar', b); }
    if (step >= last) { api.stop(); tell('end'); }
  }
  function tell(what, x) { for (const fn of [...told[what]]) { try { fn(x); } catch (err) { console.error('live song', err); } } }

  function go() {
    if (dead || running || !graph()) return false;
    try { Promise.resolve(ac.resume?.()).catch(() => {}); } catch { /* it was never asleep */ }
    const t = ac.currentTime + START_S;
    anchors = [{ step: at, t, per: per() }];
    next = events.findIndex((e) => e.step >= at - 1e-6);
    if (next < 0) next = events.length;
    sent = 0; hears.fresh(); shown = at > 0 ? at : -Infinity; running = true;
    for (const n of notes) if (n.ms >= at * song.stepMs - 1) taken.delete(n.i);
    w.all.gain.cancelScheduledValues(ac.currentTime);
    w.all.gain.setTargetAtTime(1 / WIDE, ac.currentTime, 0.01);
    w.echo.delayTime.value = FINISH.echoSteps * per();
    // Chords last a bar: the ones it stopped in the middle of are taken up again.
    for (const e of events) if (e.part === 'chords' && e.step < at - 1e-6 && e.step + e.steps > at + 0.5) hand({ ...e, steps: e.step + e.steps - at }, t);
    stopLook = every(look, LOOK_MS);
    look();
    return true;
  }
  function halt() {
    if (!running) return;
    at = Math.max(0, Math.min(last, here()));
    running = false;
    stopLook?.(); stopLook = null;
    const t = ac.currentTime;
    w.all.gain.cancelScheduledValues(t);
    w.all.gain.setTargetAtTime(0, t, 0.01);
    for (const n of live) n.h?.stop?.(t + 0.05);
    live.clear();
  }

  const api = {
    id, seconds: (last * song.stepMs) / 1000, notes,
    /** From where it stands. False: there is no sound to be had here, so play the mixed one. */
    play() {
      if (dead) return false;
      wants = true;
      if (at >= last) { at = 0; bar = -1; }
      speaker.setActive(true);
      if (running || speaker.level() === 0) return true;       // somebody else has the speaker: it starts when they are done
      if (go()) return true;
      wants = false; speaker.setActive(false);
      return false;
    },
    pause() { wants = false; halt(); speaker.setActive(false); },
    stop() { api.pause(); at = 0; bar = -1; },
    ms: () => here() * song.stepMs,
    noteAt(ms) { let best = null; for (const n of notes) if (!best || Math.abs(n.ms - ms) < Math.abs(best.ms - ms)) best = n; return best; },
    /** One note now, whatever its part's level. `missed`: the softer, duller one. */
    press(note, { missed = false } = {}) {
      const midi = typeof note?.midi === 'string' ? midiOf(note.midi) : Number(note?.midi);
      if (dead || !Number.isFinite(midi) || !graph()) return { stop() {} };
      const inst = played.tune || plain.get(song.lead);
      const long = note.long == null ? null : note.long / 1000 / speed;
      if (notes[note.i] && notes[note.i].midi === midi && notes[note.i].ms === note.ms) hush(note.i);
      try {
        const n = { h: inst.play(ac, w.pressed, { midi, at: ac.currentTime, long, level: 1, dull: missed }), until: ac.currentTime + (long ?? 3600) + 0.2 };
        live.add(n);
        return { stop() { if (live.delete(n)) n.h?.stop?.(ac.currentTime); } };
      } catch (err) { console.error('live song: a pressed note', err); return { stop() {} }; }
    },
    part(name, level, ms = 80) {
      if (!(name in levels)) return;
      levels[name] = clamp(level, 0, 1);
      if (w) w.parts[name].gain.setTargetAtTime(levels[name], ac.currentTime, Math.max(1, ms) / 3000);   // a third of the time: 95% there by its end
    },
    open(x, ms = 400) { door = clamp(x, 0, 1); if (w) w.door.frequency.setTargetAtTime(openHz(door), ac.currentTime, Math.max(1, ms) / 3000); },
    speed(x) {
      const s = clamp(x, SPEEDS.min, SPEEDS.max);
      if (s === speed) return speed;
      speed = s;
      if (running) {                                           // from the first moment nothing has been handed over for
        const t = Math.max(ac.currentTime, sent), step = stepAt(t);
        anchors = anchors.filter((a) => a.t < t);
        anchors.push({ step, t, per: per() });
        w.echo.delayTime.setTargetAtTime(FINISH.echoSteps * per(), t, 0.1);
      }
      return speed;
    },
    /** Another sound for a part, from now on: an instrument, an instrument's data, or the name of one of VOICES. null: the song's own. */
    instrument(name, inst) { if (!(name in levels)) return;
      const was = played[name], x = instrumentOf(inst); if (x) played[name] = x; else delete played[name];
      if (was && was !== x) { try { was.quiet?.(); } catch { /* it had nothing sounding */ } } },
    on(what, fn) { told[what]?.add(fn); return () => told[what]?.delete(fn); },
    /** How loud each tune note is played, asked as it is about to be placed: (note) -> 0 to 1. null: all of them in full. */
    tuneLevel(fn) { loudOf = typeof fn === 'function' ? fn : null; },
    volume: (v) => speaker.setVolume(v),
    setSink(id2) { const was = running; halt(); speaker.setSink(id2); w?.off(); w = null; ac = null; if (was) go(); },
    /** `late`: notes left out because the page was too busy to hand them over. `delay`: from a press to its sound, in ms, as the browser tells it. */
    state: () => ({ playing: running, waiting: wants && !running, speed, open: door, levels: { ...levels }, late, handed: live.size,
      delay: ac ? ((Number(ac.baseLatency) || 0) + (Number(ac.outputLatency) || 0)) * 1000 : null }),
    destroy() { if (dead) return; api.pause(); dead = true; for (const p of PARTS) api.instrument(p, null); w?.off(); w = null; speaker.destroy(); told.end.clear(); told.bar.clear(); },
  };
  return api;
}
