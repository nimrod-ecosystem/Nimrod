// mic_choice.js - WHICH MICROPHONE THIS SCREEN HEARS WITH, chosen by name, with a level you can see (chat's notes CW/CX,
// 2026-10-26; row 2.128).
//
// Mike, 2026-10-26, after a call where the far end heard nothing (the Pi was using a USB speaker's empty mic input):
// "Switching mics has to be something easy and intuitive for the end user." Until now a call always opened the
// computer's DEFAULT microphone (mic_owner.js, no device), and the only way to change it was a terminal on the Pi.
//
// TWO THINGS, both on the screen itself:
//   * a row, Devices -> Microphone: this computer's microphones BY NAME (as speakers.js does for speakers: the browser's
//     device ids are salted per site and change; a name is what a person recognises), first choice "This computer's
//     own default", which needs nothing set up;
//   * "Test the microphones": every microphone with a live level bar beside it, so a person says something and SEES
//     which one hears them, and a big "Use this one" beside each. It closes by itself after TESTER_IDLE_MS, and
//     Close/Escape close it; nothing waits on anybody (CLAUDE.md: never a gate).
// Calls open the chosen one (modules/call.js); a named microphone that is unplugged is not an error - the default is
// used until it is back. Per module comes later (row 2.128).
//
// NAMES NEED PERMISSION: a browser hides microphone names until the page may use one. A screen started by the kiosk
// launcher has it (--use-fake-ui-for-media-stream); elsewhere the tester asks once, when somebody opens it.

// ONE CHOICE FOR EVERYTHING ON THIS DEVICE (2026-12-27). *** Mike: "We should get the mic setup dialed in ... for voice
// commands, because I think that's a key issue." *** Found: this row was read by calls ONLY. Spoken commands, the intercom
// and Amplify took the ordered list on Home's Devices page, so "Use this one" here changed nothing they heard. Now the
// choice goes first (`micLadder`) and the list is what to fall back to; the call, intercom and phone microphone pages use
// it too (`openChosen`), remembered in this browser (`rememberMic`), because a microphone belongs to a computer.
// Conversation mode is spoken commands kept open, so it hears with the same one.
import { PROFILES } from './mic_owner.js';
import { newWords } from './browser_translate.js';

export const MIC_KEY = 'micUse';
export const MIC_LOCAL_KEY = 'nimrod.micUse';
export const IN_PREFIX = 'in:';
// How long the tester stays open with nobody touching it: long enough to try three microphones, short enough that a
// tester left open does not keep every microphone on for long.
export const TESTER_IDLE_MS = 60 * 1000;

let mics = [];                 // [{ id, label }], the last list read
const watchers = new Set();

/** This computer's microphones, by name. Reads the list fresh (`list` is mic_owner.js list(), or the browser's). */
export async function refreshMics({ list = null, md = (typeof navigator !== 'undefined' ? navigator.mediaDevices : null) } = {}) {
  let got = [];
  try {
    got = list ? await list() : ((await md?.enumerateDevices?.()) || []).filter((d) => d.kind === 'audioinput')
      .map((d) => ({ id: d.deviceId, label: d.label || '' }));
  } catch { got = []; }
  mics = (got || []).filter((m) => m && m.id && m.id !== 'default' && m.id !== 'communications')
    .map((m) => ({ id: String(m.id), label: String(m.label || '') }));
  for (const f of [...watchers]) { try { f(mics); } catch { /* a watcher's problem */ } }
  return knownMics();
}
export const knownMics = () => mics.map((m) => ({ ...m }));
export const watchMics = (fn) => { watchers.add(fn); return () => watchers.delete(fn); };
export function setMicsForTest(list) { mics = (list || []).map((m) => ({ id: String(m.id), label: String(m.label) })); }

/** The device id a "Microphone" value means: a microphone by name, else null (the computer's default). PURE. */
export function micIdFor(value, list = mics) {
  const s = String(value || '');
  if (!s.startsWith(IN_PREFIX)) return null;
  const name = s.slice(IN_PREFIX.length).toLowerCase();
  const hit = (list || []).find((m) => m.label.toLowerCase() === name) || (list || []).find((m) => name && m.label.toLowerCase().includes(name));
  return hit ? hit.id : null;
}

const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
/** The choice kept in this browser: a Microphone value, '' = the computer's own default. */
export function chosenMic(storage = store()) { try { return String(storage?.getItem(MIC_LOCAL_KEY) || ''); } catch { return ''; } }
export function rememberMic(value, storage = store()) {
  try { if (value) storage?.setItem(MIC_LOCAL_KEY, String(value)); else storage?.removeItem(MIC_LOCAL_KEY); } catch { /* private mode */ }
}
/** Device ids to try, best first: the chosen microphone when it is here, then the person's own ordered list. PURE. */
export function micLadder(value, have = mics, list = []) {
  const id = micIdFor(value, have || []);
  const rest = (Array.isArray(list) ? list : []).filter(Boolean);
  return id ? [id, ...rest.filter((x) => x !== id)] : rest;
}

/**
 * WHY A MICROPHONE DID NOT OPEN, in words with something to do about it. `err` is what getUserMedia threw (or { name }).
 * -> { kind: 'blocked' | 'none' | 'busy' | 'insecure' | 'other', line, fix }. One set of words for every page. PURE.
 */
export function micProblem(err, { secure = typeof isSecureContext === 'undefined' || isSecureContext } = {}) {
  const n = String(err?.name || err || '');
  if (!secure) return { kind: 'insecure', line: 'This page was not opened with a secure address, so the browser will not let it use a microphone.', fix: 'Open the site with its https address.' };
  if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') {
    return { kind: 'blocked', line: 'The microphone is blocked for this site.', fix: 'Allow it in the browser’s site settings (the button beside the address), and check that this device’s own privacy settings let the browser use the microphone.' };
  }
  if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') {
    return { kind: 'none', line: 'No microphone was found.', fix: 'Plug one in, or turn it on in this device’s sound settings.' };
  }
  if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') {
    return { kind: 'busy', line: 'The microphone would not start. Another program may be using it.', fix: 'Close other programs that use the microphone, or unplug it and plug it back in.' };
  }
  return { kind: 'other', line: 'The microphone could not be opened.', fix: 'Unplug it and plug it back in, or try another one.' };
}
export const micProblemText = (err, o) => { const p = micProblem(err, o); return `${p.line} ${p.fix}`; };

/**
 * getUserMedia with this browser's chosen microphone, for a page with no screen of its own (a phone, the call page).
 * Nothing chosen, or it is not plugged in: the constraints go through untouched, so the default is used, never silence.
 */
export async function openChosen(constraints, { md = (typeof navigator !== 'undefined' ? navigator.mediaDevices : null),
  gum = (c) => md.getUserMedia(c), value = chosenMic() } = {}) {
  let c = constraints;
  if (value && constraints?.audio) {
    let have = [];
    try { have = ((await md?.enumerateDevices?.()) || []).filter((d) => d.kind === 'audioinput').map((d) => ({ id: d.deviceId, label: d.label || '' })); } catch { have = []; }
    const id = micIdFor(value, have.filter((d) => d.id && d.id !== 'default' && d.id !== 'communications'));
    // `ideal`, not `exact`: unplugged between the list and the open is still a microphone.
    if (id) c = { ...constraints, audio: { ...(typeof constraints.audio === 'object' ? constraints.audio : {}), deviceId: { ideal: id } } };
  }
  return gum(c);
}

/** For the tester on a page with no microphone owner of its own: one microphone by its id, and letting it go. */
export const testOpen = (id, gum = (c) => navigator.mediaDevices.getUserMedia(c)) => gum({ audio: { deviceId: { exact: id } } });
export const testClose = (id, stream) => { for (const t of stream?.getTracks?.() || []) { try { t.stop(); } catch { /* stopped */ } } };

/** The microphones with their names, asking the browser's permission once when it hides them. -> { list, error }. */
export async function askForMics({ list = null, md = (typeof navigator !== 'undefined' ? navigator.mediaDevices : null),
  gum = (c) => md.getUserMedia(c) } = {}) {
  await refreshMics({ list, md });
  if (mics.length && mics.every((m) => m.label)) return { list: knownMics(), error: null };
  try {
    const s = await gum({ audio: true });
    for (const t of s?.getTracks?.() || []) { try { t.stop(); } catch { /* stopped */ } }   // the permission, not the sound
  } catch (err) { return { list: knownMics().filter((m) => m.label), error: err || { name: 'Error' } }; }
  await refreshMics({ list, md });
  return { list: knownMics(), error: mics.length ? null : { name: 'NotFoundError' } };
}

/** The Devices row, with the microphones known now. Null when there are fewer than two (nothing to choose). */
export function micField(list = mics) {
  const named = (list || []).filter((m) => m.label);
  if (named.length < 2) return null;
  return {
    key: MIC_KEY, label: 'Microphone', kind: 'choice', level: 'standard', default: '',
    options: [{ value: '', label: 'This computer’s own default' }, ...named.map((m) => ({ value: `${IN_PREFIX}${m.label}`, label: m.label }))],
    note: 'What calls, spoken commands and the intercom hear with on this device. "Test the microphones" shows which one '
      + 'hears you. A microphone unplugged later is not an error: another is used until it is back.',
  };
}

/**
 * Can this browser's voice typing be HANDED a microphone, so it hears with the chosen one? Desktop Chrome and Edge (Chromium's notice:
 * desktop, from 133; an older one ignores what it is handed). Not a phone, which gives the microphone to one of them at a time. PURE.
 */
export const canHandMic = (ua = (typeof navigator !== 'undefined' ? navigator.userAgent : '')) => /\bChrom(e|ium)\//.test(ua) && !/Android|Mobile/i.test(ua);

/**
 * The chosen microphone, open, with its name and a level. Raw, as spoken commands have it (mic_owner.js PROFILES).
 * -> { track, label, measured(), level(), silent(), ended(), stop() }; throws what getUserMedia throws. `silent()`: how long, in ms, it has sent
 * nothing but exact zeros (see DEAD_MIC_MS); 0 when it cannot be measured, so nothing is claimed that was not measured.
 */
export async function openMeter({ value = chosenMic(), md, gum, now = () => Date.now(),
  AudioContextImpl = (typeof AudioContext !== 'undefined' ? AudioContext : null) } = {}) {
  const stream = await openChosen({ audio: { ...PROFILES.raw } }, { value, ...(md ? { md } : {}), ...(gum ? { gum } : {}) });
  const track = stream.getAudioTracks()[0];
  let ctx = null, an = null, buf = null, since = null;
  try {
    ctx = new AudioContextImpl();
    Promise.resolve(ctx.resume?.()).catch(() => {});
    an = ctx.createAnalyser(); an.fftSize = 2048; buf = new Float32Array(an.fftSize);
    ctx.createMediaStreamSource(stream).connect(an);
  } catch { an = null; }
  const read = () => {
    if (!an || ctx.state !== 'running') { since = null; return false; }
    an.getFloatTimeDomainData(buf);
    if (!allZero(buf)) since = null; else if (since == null) since = now();
    return true;
  };
  return {
    track, label: track?.label || '',
    measured: () => !!an && ctx.state === 'running',      // a browser may hold sound back until the page is pressed: then a still bar means nothing
    level() { if (!read()) return 0; let sum = 0; for (const v of buf) sum += v * v; return Math.min(1, Math.sqrt(sum / buf.length) * 4); },   // levelOf's scale
    silent: () => (read() && since != null ? now() - since : 0),
    ended: () => track?.readyState === 'ended',
    stop() { for (const t of stream.getTracks()) { try { t.stop(); } catch { /* stopped */ } } try { ctx?.close?.(); } catch { /* closed */ } },
  };
}

/** A level from 0 to 1 from an analyser's time-domain samples (RMS, scaled so speech fills most of the bar). PURE. */
export function levelOf(samples) {
  if (!samples || !samples.length) return 0;
  let sum = 0;
  for (const v of samples) { const x = (v - 128) / 128; sum += x * x; }
  return Math.min(1, Math.sqrt(sum / samples.length) * 4);
}

// ---- A MICROPHONE THAT SENDS NOTHING AT ALL (2026-10-26, chat's note CY) ---------------------------------------
// Mike, after a call to the bench Pi: "I still couldn't hear speaking from the pi. The AAC buttons did work over the
// call though!" Measured on the bench that day, below the browser (pw-record, 3 s): the camera's microphone - the
// computer's default - delivered 175,104 samples, EVERY ONE exactly 0, with its capture level at 100% and nothing
// muted, and an audio-service restart did not bring it back. The call carried that silence faithfully; the board's
// clips were mixed in on top of it (call_mix.js), which is why the words got through and the voice did not. The USB
// microphone beside it, same room, same minute, never produced one all-zero stretch - not even through a call's
// noise suppression (its quietest second still read 0.0003).
//
// A working microphone always hears SOMETHING: the room, or its own electrical noise. So a run of exact zeros is a
// dead, unplugged-inside or hardware-muted microphone, never a quiet room - and nothing at either end of the call said so.
// This says so. It does NOT switch to another microphone by itself: a hardware mute switch also sends zeros, and
// quietly opening a different microphone would un-mute somebody who had just muted on purpose.
//
// How long a run of zeros before it is called dead: 5 s, argued. Long enough that a microphone still waking up (the
// first few hundred ms of a USB device can be empty) is not reported; short enough that the room hears it while the
// caller is still saying "hello? can you hear me?". Not a menu row: nobody could judge it from a menu.
export const DEAD_MIC_MS = 5000;
export const DEAD_MIC_TEXT = 'No sound is coming from this screen’s microphone, so they cannot hear you. '
  + 'Settings, Devices, “Test the microphones” shows which one hears you.';

/** True when every sample is exactly zero (float time-domain data). An empty buffer proves nothing: false. PURE. */
export function allZero(samples) {
  if (!samples || !samples.length) return false;
  for (let i = 0; i < samples.length; i += 1) if (samples[i] !== 0) return false;
  return true;
}

/**
 * Watch a live microphone track; call `onDead()` ONCE if it sends only exact zeros for `ms` while it is enabled and
 * the audio context is running. A muted (disabled) track, a stopped one, or a context that will not run counts for
 * nothing either way - this only reports what it actually measured. Returns { stop() }.
 */
export function watchDeadMic({ track, onDead = () => {}, ms = DEAD_MIC_MS, every = 250,
  AudioContextImpl = (typeof AudioContext !== 'undefined' ? AudioContext : null), Stream = (typeof MediaStream !== 'undefined' ? MediaStream : null),
  setTimer = (f, t) => setTimeout(f, t), clearTimer = (h) => clearTimeout(h), now = () => Date.now() } = {}) {
  let ctx = null, src = null, an = null, buf = null, timer = null, since = null, done = false;
  const stop = () => {
    if (done) return;
    done = true;
    if (timer != null) { try { clearTimer(timer); } catch { /* gone */ } }
    try { src?.disconnect?.(); } catch { /* gone */ }
    try { ctx?.close?.(); } catch { /* closed */ }
  };
  try {
    if (!track || !AudioContextImpl || !Stream) return { stop };
    ctx = new AudioContextImpl();
    try { Promise.resolve(ctx.resume?.()).catch(() => {}); } catch { /* it runs or it does not */ }
    src = ctx.createMediaStreamSource(new Stream([track]));
    an = ctx.createAnalyser();
    an.fftSize = 2048;
    if (typeof an.getFloatTimeDomainData !== 'function') { stop(); return { stop }; }
    buf = new Float32Array(an.fftSize);
    src.connect(an);
  } catch { stop(); return { stop }; }
  const tick = () => {
    timer = null;
    if (done) return;
    let counts = false;
    try { counts = ctx.state === 'running' && track.enabled !== false && track.readyState !== 'ended'; } catch { counts = false; }
    if (!counts) since = null;
    else {
      try { an.getFloatTimeDomainData(buf); } catch { buf.fill(1); }
      if (!allZero(buf)) since = null;
      else {
        if (since == null) since = now();
        if (now() - since >= ms) { stop(); try { onDead(); } catch { /* the caller's problem */ } return; }
      }
    }
    timer = setTimer(tick, every);
  };
  timer = setTimer(tick, every);
  return { stop };
}

/**
 * "Test the microphones": a box over `host` listing every microphone with a live level and "Use this one". `open(id)`
 * returns a MediaStream for a device (mic_owner.js acquire, or getUserMedia); `close(id, stream)` lets it go. `onPick(
 * value)` is called with the Microphone row's value. Returns { el, close() }.
 * `ask` (askForMics): the names, asking permission when they are hidden; what went wrong is said with what to do and "Try
 * again". Without it, `list` is shown as given. `also`: one more line (a microphone chosen elsewhere). `voice`: { line(),
 * onHeard(fn) }, what spoken commands are doing and the last thing they heard, so the whole path is checked in one place.
 */
export function openMicTester(host, { list = knownMics(), current = '', open, close: release = () => {}, onPick = () => {},
  AudioContextImpl = (typeof AudioContext !== 'undefined' ? AudioContext : null), setTimer = (f, ms) => setTimeout(f, ms),
  clearTimer = (h) => clearTimeout(h), raf = (f) => (typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame(f) : setTimeout(f, 50)),
  idleMs = TESTER_IDLE_MS, now = () => Date.now(), ask = null, also = '', voice = null } = {}) {
  const doc = host?.ownerDocument;
  if (!doc) return { el: null, close() {} };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const el = doc.createElement('div');
  el.dataset.micTester = '';
  el.dataset.walkOnly = '';      // open over a page, it is all a switch's light walks (page_switch.js)
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Test the microphones');
  // As tall as what is in it, and no wider than a comfortable line to read (44rem, the width private_network.js uses).
  el.style.cssText = 'position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(44rem,90vw);height:fit-content;max-height:90vh;'
    + 'z-index:2147482000;overflow:auto;padding:16px 18px;border-radius:14px;'
    + 'background:var(--surface,#fff);color:var(--text,#222);border:2px solid var(--accent,#2b6cb0);box-shadow:0 6px 24px rgba(0,0,0,.35);font-size:1.05rem';
  let named = [];
  const rows = () => (named.length ? named.map((m) => {
    const v = `${IN_PREFIX}${m.label}`;
    return `<div data-mic-row="${esc(m.id)}" style="display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin:8px 0">`
      + `<span style="flex:3 1 12rem">${esc(m.label)}${v === current ? ' <b>(in use)</b>' : ''}<span data-mic-dead hidden><br><b>No sound at all from this one</b> - it may be broken, muted, or need plugging in again.</span><span data-mic-why hidden></span></span>`
      + `<span style="flex:2 1 7rem;height:18px;border-radius:9px;background:var(--surface-alt,#eee);overflow:hidden"><span data-mic-level style="display:block;height:100%;width:0;background:var(--accent,#2b6cb0)"></span></span>`
      + `<button type="button" class="n-btn is-go" data-mic-use="${esc(v)}">Use this one</button></div>`;
  }).join('') : '<p>No microphones with names were found on this computer.</p>');
  el.innerHTML = `<h2 style="margin:0 0 6px">Which microphone hears you?</h2>`
    + `<p style="margin:0 0 12px">Say something. The bar beside the microphone that hears you moves. Then press “Use this one”. Calls, spoken commands and the intercom on this device all use it.</p>`
    + (also ? `<p data-mic-also style="margin:0 0 12px">${esc(also)}</p>` : '')
    + `<div data-mic-problem role="status" hidden style="margin:0 0 12px"><p style="margin:0 0 8px"></p><button type="button" class="n-btn is-go" data-mic-again>Try again</button></div>`
    + `<div data-mic-body></div>`
    + (voice ? '<p data-mic-voice role="status" style="margin:12px 0 0"></p>' : '')
    + `<div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:12px"><button type="button" class="n-btn" data-mic-use="">Use this computer’s own default${current ? '' : ' (in use)'}</button>`
    + `<button type="button" class="n-btn" data-mic-close>Close</button></div>`;
  doc.body.append(el);
  const live = [];             // { id, stream, analyser, buf, bar }
  let ctx = null, done = false, timer = null;
  try { ctx = AudioContextImpl ? new AudioContextImpl() : null; } catch { ctx = null; }
  // A context made without a press can start suspended, and then every bar reads silence (seen on the bench Pi,
  // 2026-10-26, in a browser without the kiosk's autoplay flag). Resuming is harmless when it is already running.
  try { Promise.resolve(ctx?.resume?.()).catch(() => {}); } catch { /* it plays or it does not */ }
  let round = 0;
  const letGo = () => { for (const e of live) { try { release(e.id, e.stream); } catch { /* gone */ } } live.length = 0; };
  function problem(err) {
    const box = el.querySelector('[data-mic-problem]');
    box.hidden = !err;
    if (err) box.querySelector('p').textContent = micProblemText(err);
  }
  async function show(found) {
    const mine = ++round;
    letGo();
    named = (found || []).filter((m) => m.label);
    el.querySelector('[data-mic-body]').innerHTML = rows();
    for (const m of named) {
      if (done || mine !== round) return;
      let stream = null, why = null;
      try { stream = await open?.(m.id); } catch (err) { stream = null; why = err; }
      if (why && !done && mine === round) {
        const w = el.querySelector(`[data-mic-row="${CSS.escape(m.id)}"] [data-mic-why]`);
        if (w) { w.hidden = false; w.innerHTML = `<br><b>${esc(micProblemText(why))}</b>`; }
      }
      if (!stream) continue;
      if (done || mine !== round) { try { release(m.id, stream); } catch { /* gone */ } return; }
      const entry = { id: m.id, stream, bar: el.querySelector(`[data-mic-row="${CSS.escape(m.id)}"] [data-mic-level]`) };
      try {
        if (ctx) {
          const src = ctx.createMediaStreamSource(stream);
          entry.analyser = ctx.createAnalyser();
          entry.analyser.fftSize = 512;
          entry.buf = new Uint8Array(entry.analyser.fftSize);
          src.connect(entry.analyser);
        }
      } catch { /* a bar that does not move; the choice still works */ }
      live.push(entry);
    }
  }
  async function look() {
    problem(null);
    round += 1; letGo();
    el.querySelector('[data-mic-body]').innerHTML = '<p>Looking for microphones…</p>';
    let got = null;
    try { got = await ask(); } catch (err) { got = { list: [], error: err }; }
    if (done) return;
    if (got?.error) { problem(got.error); if (!got.list?.length) { el.querySelector('[data-mic-body]').innerHTML = ''; return; } }
    await show(got?.list || []);
  }
  if (ask) look(); else show(list);
  let lastHeard = '', voiceAt = -Infinity, offHeard = null;
  try { offHeard = voice?.onHeard?.((text) => { lastHeard = String(text || '').trim() || lastHeard; voiceAt = -Infinity; arm(); }) || null; } catch { offHeard = null; }
  function paintVoice() {
    if (!voice || now() - voiceAt < 500) return;      // twice a second is plenty for a line of words
    voiceAt = now();
    let said = '';
    try { said = String(voice.line?.() || ''); } catch { said = ''; }
    const text = [said && `Spoken commands: ${said}`, lastHeard && `Last heard: “${lastHeard}”`].filter(Boolean).join('. ');
    const p = el.querySelector('[data-mic-voice]');
    if (p && newWords(p, text)) p.textContent = text;
  }
  const paint = () => {
    if (done) return;
    paintVoice();
    for (const e of live) {
      if (!e.analyser || !e.bar) continue;
      try { e.analyser.getByteTimeDomainData(e.buf); e.bar.style.width = `${Math.round(levelOf(e.buf) * 100)}%`; } catch { /* stopped */ }
      // A microphone sending exact zeros (see DEAD_MIC_MS): its bar would only sit still, which looks like a quiet room.
      try {
        if (typeof e.analyser.getFloatTimeDomainData === 'function' && ctx?.state !== 'suspended') {
          e.fbuf = e.fbuf || new Float32Array(e.analyser.fftSize);
          e.analyser.getFloatTimeDomainData(e.fbuf);
          const t = now();
          if (!allZero(e.fbuf)) e.zeroSince = null; else if (e.zeroSince == null) e.zeroSince = t;
          const dead = e.zeroSince != null && t - e.zeroSince >= DEAD_MIC_MS;
          const note = e.bar.closest('[data-mic-row]')?.querySelector('[data-mic-dead]');
          if (note && note.hidden === dead) note.hidden = !dead;
        }
      } catch { /* stopped */ }
    }
    raf(paint);
  };
  raf(paint);
  const arm = () => { if (timer != null) clearTimer(timer); timer = setTimer(() => close(), idleMs); };
  function close() {
    if (done) return;
    done = true;
    if (timer != null) clearTimer(timer);
    try { offHeard?.(); } catch { /* gone */ }
    letGo();
    try { ctx?.close?.(); } catch { /* closed */ }
    doc.removeEventListener('keydown', onKey, true);
    try { el.remove(); } catch { /* gone */ }
  }
  function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close(); } else arm(); }
  el.addEventListener('click', (e) => {
    arm();
    const use = e.target.closest?.('[data-mic-use]');
    if (use) { try { onPick(use.getAttribute('data-mic-use') || ''); } catch { /* the row's problem */ } close(); return; }
    if (e.target.closest?.('[data-mic-again]')) { if (ask) look(); return; }
    if (e.target.closest?.('[data-mic-close]')) close();
  });
  doc.addEventListener('keydown', onKey, true);
  arm();
  return { el, close, live: () => live.length };
}
