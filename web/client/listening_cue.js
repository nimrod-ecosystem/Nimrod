// listening_cue.js — WHAT HAPPENS WHEN THE SCREEN HEARS ITS WAKE PHRASE.
//
// Rows 2.28 and 2.36. Mike, 2026-09-30, on the "I'm listening" cue: *"This needs to be a setting.
// What do most things do for this? Is there a tone by default. I could see like a visual que on
// the screen also."* And on the video (AJ1): YouTube plays through a DIFFERENT speaker from the
// speakerphone, so the speakerphone's echo cancelling cannot remove it - duck the video while
// listening.
//
// `input_speech.js` announces the listening window on `speech/listening` and draws nothing. This
// file is three subscribers to that one event, each on its own and each a setting:
//
//   * THE CUE     a small "Listening" pill at the top of the screen. Non-modal: it takes no
//                 focus and `pointer-events:none`, so it can never block a press.
//   * THE TONE    one short earcon when the window opens.
//   * THE DUCK    the audio bus drops media while the window is open, so the microphone can hear
//                 the person over the video; it comes back the moment the window closes.
//
// *** EVERY ONE HAS ITS OWN WATCHDOG. *** The window's closing event is the normal way out; if it
// never arrives (a bus hiccup, a recogniser that died mid-window), each subscriber gives up on its
// own a little after the window's own length, and never later than `maxMs`. A cue stuck on screen
// is a small lie; a video stuck ducked is the audio bus's cardinal failure - quiet for no reason
// anybody in the room can see - and the bus's rule is that a failure never silences.
//
// *** ALL THREE ON BY DEFAULT, AND THE TONE IS THE ONE TO WATCH. *** What most do [verified
// 2026-09-30, How-To Geek, via row 2.36]: an Echo plays no sound by default and lights its ring.
// So the visual cue ON matches what people know. The tone ON departs from it, on purpose: in a
// house people glance at the light, but somebody lying in bed may not be looking at the screen,
// and the tone tells them to go on speaking. Row 2.36 asks Mike whether ON is right for everyone
// or only for her; it ships ON and is one setting either way. The duck ON because without it the
// video the command is ABOUT is the loudest thing the microphone hears.

//
// *** WHAT THE WAKE PHRASE DOES TO OTHER SOUND IS A CHOICE, AND A VOICE GAME PAUSES (note AN). ***
// Mike, 2026-09-30: *"The wake word should pause everything temporarily or at least duck volumes.
// User settings. I guess duck everything by default. Pause everything if you go into a voice
// activated game or anything like that."* So `effect` is 'duck' (default) | 'pause' | 'nothing',
// and a fourth subscriber pauses media while a voice game is waiting for an answer
// (`speech/answering`, which input_speech.js sends only while the microphone is on).
//
// *** "PAUSE" HERE IS THE AUDIO BUS'S PAUSE: MEDIA GOES SILENT, IT DOES NOT STOP. *** The same thing
// a call "set to pause" does (audio_bus.js CALL_MODES) - level 0 on every media source, through a
// source that asked for `silence`. A video keeps running under it and comes back where it has got
// to, not where it was. A true stop-and-resume needs each media module to honour a pause signal
// and resume only what IT paused - not built; on Mike's list. A command said in one breath
// ("computer please pause") opens no window, so it still never ducks or pauses anything.

//
// *** AND WHAT WAS HEARD, EVERY TIME THE WAKE PHRASE BEGINS AN UTTERANCE (row 2.401, 2026-12-01). *** Mike: "There
// should be a visual indication of some sort after the wake word." The paragraph above is why there was none for a
// command said in one breath. Now the same pill shows "Heard: go to my room" for a few seconds (HEARD_TOPIC), or
// "Heard “...”: not a command" when nothing came of it - so "it did not hear me" and "it heard me and did not
// understand" look different. ON by default (chat's ask, and it is the visual cue's own job). Never over an open
// window: that pill is already saying something.
//
// *** AND, BEHIND ITS OWN SETTING, A MARK WHILE THE MICROPHONE HEARS SOMEBODY TALKING (row 2.401 b). *** A small dot
// in the top corner while an utterance is open (HEARING_TOPIC). It answers the question before the wake phrase: is
// this screen hearing me at all? (A name like "Cici" written down as "Cece" never wakes the screen, and nothing else
// would show it heard.) OFF by default, argued: FOR on - the person setting up voice sees at once that they are heard;
// AGAINST - it is energy, not words, so on a screen in a room with a TV or visitors it lights for every sentence all
// day, motion at the edge of the eye of somebody who may be watching photos. The Voice menu says the same thing in
// words ("the microphone sends only silence" and the rest, speech_engines.js `hearingFrom`) without it. One setting.
//
// *** CONVERSATION MODE SAYS SO THE WHOLE TIME IT IS ON (row 2.776, 2026-12-25). *** A sign at the top with what it is doing, what
// it last heard, and a Stop button. NOT behind the "Show Listening" setting, argued: that pill confirms something the person
// just did; this one tells everybody else in the room that what they say is going to an AI or a game, and it holds the Stop.
import { LISTENING_TOPIC, ANSWERING_TOPIC, HEARD_TOPIC, HEARING_TOPIC, CONVERSATION_TOPIC } from './input_speech.js';
import { CONVERSATION_SET_TOPIC } from './actions.js';
import { DUCK_TO } from './audio_bus.js';
import { createSoundChannel } from './output_channels.js';

export const LISTENING_EFFECTS = ['duck', 'pause', 'nothing'];

export const LISTENING_DEFAULTS = Object.freeze({
  visual: true,
  // What followed the wake phrase, on the same pill (row 2.401). ON: see the header.
  heard: true,
  // How long "Heard: ..." stays. 3 s: long enough to read six words across a room, short enough to be gone before
  // whatever the command opened has finished arriving. A guess, and an option.
  heardMs: 3000,
  // How long "Heard ...: not a command" stays, at the least. 8 s: the person was talking across the room, has to look round and find it, and
  // it is what tells them (and whoever fixes this) what the words were taken for (Mike, 2026-12-31: six tries, no idea why). A guess.
  missMs: 8000,
  // The longest stretch of words shown; past it, an ellipsis (a dictated note can be a paragraph).
  heardChars: 60,
  // The "hearing you" mark (row 2.401 b). OFF: see the header.
  hearing: false,
  // OFF by default -- Mike, 2026-09-30 (row 2.39): "I feel like the tone would more likely confuse
  // her or throw her off." The visual cue carries "I heard you"; the tone stays one setting away.
  tone: false,
  // Kept for anything that still reads it: `effect` below is the setting now, and duck is its default.
  duck: true,
  // Mike: "duck everything by default".
  effect: 'duck',
  // Mike: "Pause everything if you go into a voice activated game". ON.
  gamePause: true,
  // A game that never says it closed (a crash, a lost event) cannot keep the room silent: the pause
  // gives up this long after the game last said anything. Ten minutes: every question and every
  // phase change re-announces, so a game in play refreshes it far more often than this; a stuck one
  // is ten quiet minutes, not an afternoon. A guess - no measurement - and a setting.
  gamePauseMaxMs: 600000,
  // How far the video drops while listening: the bus's own duck depth (Mike chose 0.5 on Cici for
  // a voice over a music bed). Whether that is enough for a Pi's recogniser to hear somebody over
  // a video is a BENCH measurement (row 2.28 test order), not something to guess here - so it is
  // a setting, and the bench number replaces this one.
  duckTo: DUCK_TO,
  // A subscriber that hears the window open and never hears it close gives up this long after the
  // window's own length...
  graceMs: 2000,
  // ...and never later than this, whatever the event claimed. Thirty seconds: well past any
  // window anybody would set, short enough that a stuck duck is a blip and not an afternoon.
  maxMs: 30000,
  label: 'Listening',
});

// *** THE SETTINGS, declared for the host's menu (the PERSON level: they are about how this
// person wants to be answered, and follow them). ***
export const LISTENING_FIELDS = [
  { key: 'listenVisual', label: 'Show “Listening” when the wake phrase is heard', kind: 'toggle',
    default: LISTENING_DEFAULTS.visual, level: 'standard' },
  { key: 'listenHeard', label: 'Show what was heard after the wake phrase', kind: 'toggle',
    default: LISTENING_DEFAULTS.heard, level: 'standard' },
  // The microphone in the corner (voice_mark.js): whether this screen is listening, and why when it is not.
  { key: 'listenMark', label: 'The microphone in the corner', kind: 'choice', default: 'always', level: 'standard',
    options: [
      { value: 'always', label: 'Shown while spoken commands are on' },
      { value: 'trouble', label: 'Only when it cannot listen' },
      { value: 'off', label: 'Not shown' },
    ],
    note: 'On a dashboard, a small microphone shows whenever this screen is listening. This is about the rest: crossed out, with the reason, when something is wrong.' },
  { key: 'listenHearing', label: 'Show a dot while the microphone hears somebody talking', kind: 'toggle',
    default: LISTENING_DEFAULTS.hearing, level: 'standard' },
  { key: 'listenTone', label: 'Play a tone when the wake phrase is heard', kind: 'toggle',
    default: LISTENING_DEFAULTS.tone, level: 'standard' },
  // Replaces the old `listenDuck` toggle: a saved `listenDuck: false` still reads as 'nothing'.
  { key: 'listenEffect', label: 'When the wake phrase is heard, other sound', kind: 'choice',
    default: LISTENING_DEFAULTS.effect, level: 'standard',
    options: [
      { value: 'duck', label: 'Turns down' },
      { value: 'pause', label: 'Goes silent' },
      { value: 'nothing', label: 'Carries on' },
    ] },
  { key: 'listenGamePause', label: 'Silence videos and music while a voice game waits for an answer',
    kind: 'toggle', default: LISTENING_DEFAULTS.gamePause, level: 'standard' },
];

/** The wake phrase's effect from a settings row: `listenEffect`, else the old `listenDuck`, else duck. */
export function effectFrom(values = {}) {
  const s = values || {};
  if (LISTENING_EFFECTS.includes(s.listenEffect)) return s.listenEffect;
  if (s.listenDuck === false) return 'nothing';
  return LISTENING_DEFAULTS.effect;
}

const clampLimit = (ms, graceMs, maxMs) => {
  const n = Number(ms);
  return Math.min(maxMs, Number.isFinite(n) && n >= 0 ? n + graceMs : maxMs);
};

// A small watchdog shared by all three: `arm(ms)` (re)starts it, `disarm()` stops it.
function watchdog({ onExpire, setTimer, clearTimer, graceMs, maxMs }) {
  let id = null;
  const disarm = () => { if (id !== null) { try { clearTimer(id); } catch { /* gone */ } id = null; } };
  return {
    arm(ms) {
      disarm();
      try { id = setTimer(() => { id = null; onExpire(); }, clampLimit(ms, graceMs, maxMs)); } catch { id = null; }
    },
    disarm,
  };
}

const subscribe = (bus, fn, topic = LISTENING_TOPIC) => (bus && typeof bus.subscribe === 'function'
  ? bus.subscribe(topic, (p) => { try { fn(p || {}); } catch (err) { console.error('listening cue', err); } })
  : () => {});

function ensureStyles(doc) {
  if (!doc || doc.querySelector('link[data-listening-cue-css]')) return;
  try {
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('./listening_cue.css', import.meta.url).href;
    link.setAttribute('data-listening-cue-css', '');
    doc.head.append(link);
  } catch { /* a page without a head still gets a working, unstyled cue */ }
}

/**
 * THE ON-SCREEN CUE. Mounted once into `host` (the kiosk's root, so it wears the screen's theme);
 * shown while the window is open.
 */
export function mountListeningCue(host, {
  bus,
  doc = host?.ownerDocument || (typeof document !== 'undefined' ? document : null),
  label = LISTENING_DEFAULTS.label,
  reducedMotion = false,
  graceMs = LISTENING_DEFAULTS.graceMs,
  maxMs = LISTENING_DEFAULTS.maxMs,
  // What followed the wake phrase (HEARD_TOPIC): shown for `heardMs`, never over an open window. false: off.
  heard = LISTENING_DEFAULTS.heard,
  heardMs = LISTENING_DEFAULTS.heardMs,
  heardChars = LISTENING_DEFAULTS.heardChars,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  if (!host || !doc) throw new Error('mountListeningCue: a host element is required');
  ensureStyles(doc);
  const el = doc.createElement('div');
  el.className = 'listen-cue';
  el.hidden = true;
  // `status`, polite: a screen reader mentions it when it can, and never interrupts for it.
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  const dot = doc.createElement('span');
  dot.className = 'lc-dot';
  dot.setAttribute('aria-hidden', 'true');
  const word = doc.createElement('span');
  word.className = 'lc-word';
  word.textContent = String(label || LISTENING_DEFAULTS.label);   // replaced per window below
  el.append(dot, word);
  el.classList.toggle('lc-still', !!reducedMotion);
  host.append(el);

  // Which of its two jobs the pill is doing: 'window' (a listening window is open) or 'heard' (a few seconds of what
  // was heard), or nothing. A window always wins: "Heard" never covers a question or "Say it again?".
  let showing = null;
  let heardTimer = null;
  const stopHeard = () => { if (heardTimer !== null) { try { clearTimer(heardTimer); } catch { /* gone */ } heardTimer = null; } };
  const hide = () => { el.hidden = true; showing = null; el.removeAttribute('data-heard'); };
  const dog = watchdog({ onExpire: hide, setTimer, clearTimer, graceMs, maxMs });
  const plain = String(label || LISTENING_DEFAULTS.label);
  const clip = (s) => { const t = String(s || '').trim(); return t.length > heardChars ? `${t.slice(0, Math.max(1, heardChars - 1)).trimEnd()}…` : t; };
  const offHeard = heard && bus && typeof bus.subscribe === 'function'
    ? bus.subscribe(HEARD_TOPIC, (p) => {
      try {
        if (showing === 'window' || !p) return;
        const words = clip(p.text);
        // The wake phrase alone opens a window (its own pill); alone with no window (two-step off) it still says so.
        word.textContent = p.thinking ? `Heard “${words}”: working out what you meant` : !words ? 'Heard you' : p.acted ? `Heard: ${words}` : `Heard “${words}”: not a command`;
        el.setAttribute('data-heard', p.acted || !words ? 'ok' : 'miss');
        el.hidden = false;
        showing = 'heard';
        stopHeard();
        // Working it out: until the answer takes its place, or a little past the time the AI has (spoken_meaning.js AI_MEANING_MS).
        heardTimer = setTimer(() => { heardTimer = null; if (showing === 'heard') hide(); }, p.thinking ? 12000
          : Math.max(500, Number(heardMs) || LISTENING_DEFAULTS.heardMs, p.acted || !words ? 0 : LISTENING_DEFAULTS.missMs));
      } catch (err) { console.error('listening cue: heard', err); }
    })
    : () => {};
  // *** A "DID YOU MEAN" WINDOW SHOWS ITS QUESTION (note AO). *** input_speech.js asks aloud when
  // what it heard was one word off a command, and the window carries the question, so somebody who
  // did not hear it - or cannot - can read what they are being asked. Set as TEXT, never markup.
  // The cue stays non-modal: the answer is a spoken yes, or a switch bound to Yes.
  const off = subscribe(bus, (p) => {
    if (p.on) {
      // two-step (2026-10-09): input_speech.js's "Say it again?" window carries its line the same way.
      word.textContent = (p.reason === 'confirm' || p.reason === 'retry') && typeof p.question === 'string' && p.question.trim()
        ? p.question : plain;
      stopHeard();
      el.removeAttribute('data-heard');
      el.hidden = false;
      showing = 'window';
      dog.arm(p.ms);
    } else { dog.disarm(); if (showing === 'window') hide(); }
  });

  return {
    shown: () => !el.hidden,
    text: () => word.textContent,
    setReducedMotion(v) { el.classList.toggle('lc-still', !!v); },
    destroy() { try { off(); } catch { /* gone */ } try { offHeard(); } catch { /* gone */ } stopHeard(); dog.disarm(); el.remove(); },
  };
}

/**
 * THE "HEARING YOU" MARK (row 2.401 b): a small dot in the top corner while the microphone hears somebody talking
 * (HEARING_TOPIC). Non-modal like the pill; its own watchdog, so a lost "ended" never leaves it lit.
 */
export function mountHearingMark(host, {
  bus,
  doc = host?.ownerDocument || (typeof document !== 'undefined' ? document : null),
  reducedMotion = false,
  // The longest an utterance runs (speech_engines.js SEGMENT_DEFAULTS.maxUtteranceMs, 20 s) and a little more.
  maxMs = 22000,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  if (!host || !doc) throw new Error('mountHearingMark: a host element is required');
  ensureStyles(doc);
  const el = doc.createElement('div');
  el.className = 'listen-hear';
  el.hidden = true;
  el.setAttribute('aria-hidden', 'true');   // a dot for the eye; the Voice menu says it in words
  el.classList.toggle('lc-still', !!reducedMotion);
  host.append(el);
  let dogId = null;
  const off = () => { el.hidden = true; if (dogId !== null) { try { clearTimer(dogId); } catch { /* gone */ } dogId = null; } };
  const unsub = bus && typeof bus.subscribe === 'function'
    ? bus.subscribe(HEARING_TOPIC, (p) => {
      if (p && p.on) {
        el.hidden = false;
        if (dogId !== null) { try { clearTimer(dogId); } catch { /* gone */ } }
        dogId = setTimer(() => { dogId = null; el.hidden = true; }, maxMs);
      } else off();
    })
    : () => {};
  return {
    shown: () => !el.hidden,
    destroy() { try { unsub(); } catch { /* gone */ } off(); el.remove(); },
  };
}

export const CONVERSATION_WORDS = Object.freeze({
  on: 'Conversation mode: listening',
  nobody: 'Conversation mode is on, but nothing here is answering. Open Nimrod to talk to your AI.',
  off: 'Conversation mode is off',
  cannot: 'This screen can only hear its own commands, so conversation mode cannot start.',
  heard: (words) => `Heard: ${words}`,
  stop: 'Stop',
  stopHelp: 'Stop conversation mode',
});

/** THE CONVERSATION SIGN (row 2.776): up for as long as conversation mode is on, with a Stop button. Takes no focus. */
export function mountConversationSign(host, {
  bus,
  doc = host?.ownerDocument || (typeof document !== 'undefined' ? document : null),
  reducedMotion = false,
  graceMs = LISTENING_DEFAULTS.graceMs,
  heard = LISTENING_DEFAULTS.heard,
  heardMs = LISTENING_DEFAULTS.heardMs,
  heardChars = LISTENING_DEFAULTS.heardChars,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  if (!host || !doc) throw new Error('mountConversationSign: a host element is required');
  ensureStyles(doc);
  const el = doc.createElement('div');
  el.className = 'listen-convo';
  el.hidden = true;
  el.classList.toggle('lc-still', !!reducedMotion);
  const dot = doc.createElement('span');
  dot.className = 'lc-dot';
  dot.setAttribute('aria-hidden', 'true');
  const word = doc.createElement('span');
  word.className = 'lc-word';
  word.setAttribute('role', 'status');
  const stop = doc.createElement('button');
  stop.type = 'button';
  stop.className = 'lc-stop';
  stop.textContent = CONVERSATION_WORDS.stop;
  stop.setAttribute('aria-label', CONVERSATION_WORDS.stopHelp);
  stop.addEventListener('click', (e) => {
    e.stopPropagation();        // a press on the sign is not a press on the panel under it
    try { bus?.publish?.(CONVERSATION_SET_TOPIC, { on: false }); } catch (err) { console.error('conversation sign', err); }
  });
  el.append(dot, word, stop);
  host.append(el);
  let base = CONVERSATION_WORDS.on;
  let on = false;
  let timer = null;             // "Heard: ..." back to the plain line, or the last line away
  const clear = () => { if (timer !== null) { try { clearTimer(timer); } catch { /* gone */ } timer = null; } };
  const hide = () => { clear(); on = false; el.hidden = true; };
  // The state ends by itself (input_speech.js); this only covers a closing event that never came.
  const dog = watchdog({ onExpire: hide, setTimer, clearTimer, graceMs, maxMs: Infinity });
  const off = subscribe(bus, (p) => {
    if (p.on) {
      on = true;
      dog.arm(p.ms);
      base = p.answered === false ? CONVERSATION_WORDS.nobody : CONVERSATION_WORDS.on;
      const t = heard && p.answered !== false ? String(p.heard || '').trim() : '';
      if (t) {
        clear();
        word.textContent = CONVERSATION_WORDS.heard(t.length > heardChars ? `${t.slice(0, heardChars - 1).trimEnd()}…` : t);
        timer = setTimer(() => { timer = null; if (on) word.textContent = base; }, heardMs);
      } else if (timer === null || !el.hasAttribute('data-on')) { clear(); word.textContent = base; }
      el.setAttribute('data-on', '');
      stop.hidden = false;
      el.hidden = false;
      return;
    }
    const was = on;
    dog.disarm();
    clear();
    on = false;
    el.removeAttribute('data-on');
    if (!was && p.reason !== 'cannot') { el.hidden = true; return; }
    // Said once on the way out, so nobody goes on talking to a screen that stopped listening.
    word.textContent = p.reason === 'cannot' ? CONVERSATION_WORDS.cannot : CONVERSATION_WORDS.off;
    stop.hidden = true;
    el.hidden = false;
    timer = setTimer(hide, heardMs);
  }, CONVERSATION_TOPIC);
  return {
    shown: () => !el.hidden,
    text: () => word.textContent,
    destroy() { try { off(); } catch { /* gone */ } clear(); dog.disarm(); el.remove(); },
  };
}

// The default tone: the output layer's `say` earcon, a step above the `status` one the command
// confirmation uses, so "I'm listening" and "got it" are two different sounds.
let sharedSound = null;
function defaultPlay(audio = null) {
  sharedSound = sharedSound || createSoundChannel();
  if (!sharedSound.available()) return;
  sharedSound.present({ verb: 'say', audio }, { done() {} });
}

/** THE TONE: one short earcon each time the window opens. None when it closes. */
export function attachListeningTone({ bus, audio = null, play = () => defaultPlay(audio) } = {}) {
  const off = subscribe(bus, (p) => {
    if (!p.on) return;
    try { play(); } catch (err) { console.error('listening tone', err); }
  });
  return { destroy() { try { off(); } catch { /* gone */ } } };
}

/**
 * THE DUCK: a `talk`-tier source on the audio bus, active while the window is open, so every
 * media source ducks under it exactly the way it does under a spoken cue - and comes back the
 * moment it is not, or when its own watchdog gives up on a closing event that never came.
 */
export function attachListeningDuck({
  bus,
  audio,
  id = 'speech-listening',
  duckTo = LISTENING_DEFAULTS.duckTo,
  // 'duck' (default) or 'pause': the same source, the same watchdog; 'pause' asks the bus to
  // silence media under it rather than duck it.
  mode = 'duck',
  topic = LISTENING_TOPIC,      // or CONVERSATION_TOPIC: the same duck for a whole conversation (row 2.776)
  graceMs = LISTENING_DEFAULTS.graceMs,
  maxMs = LISTENING_DEFAULTS.maxMs,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id2) => clearTimeout(id2),
} = {}) {
  try { audio?.register?.(id, { tier: 'talk', duck: duckTo, silence: mode === 'pause' }); } catch (err) { console.error('listening duck', err); }
  const release = () => { try { audio?.setActive?.(id, false); } catch (err) { console.error('listening duck', err); } };
  const dog = watchdog({ onExpire: release, setTimer, clearTimer, graceMs, maxMs });
  const off = subscribe(bus, (p) => {
    if (p.on) {
      dog.arm(p.ms);
      try { audio?.setActive?.(id, true); } catch (err) { console.error('listening duck', err); }
    } else {
      dog.disarm();
      release();
    }
  }, topic);
  return {
    destroy() {
      try { off(); } catch { /* gone */ }
      dog.disarm();
      release();
      try { audio?.unregister?.(id); } catch { /* gone */ }
    },
  };
}

/**
 * THE VOICE-GAME PAUSE: media silent while a voice game waits for an answer (`speech/answering`),
 * back the moment it stops waiting, the microphone goes off, or - if neither is ever said - the
 * watchdog runs out `maxMs` after the game last said anything.
 */
export function attachGamePause({
  bus,
  audio,
  id = 'speech-answering',
  maxMs = LISTENING_DEFAULTS.gamePauseMaxMs,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id2) => clearTimeout(id2),
} = {}) {
  try { audio?.register?.(id, { tier: 'talk', silence: true }); } catch (err) { console.error('game pause', err); }
  const release = () => { try { audio?.setActive?.(id, false); } catch (err) { console.error('game pause', err); } };
  // graceMs 0: the limit is `maxMs` itself, counted from the last announcement.
  const dog = watchdog({ onExpire: release, setTimer, clearTimer, graceMs: 0, maxMs });
  const off = bus && typeof bus.subscribe === 'function'
    ? bus.subscribe(ANSWERING_TOPIC, (p) => {
      try {
        if (p && p.on) {
          dog.arm(maxMs);
          audio?.setActive?.(id, true);
        } else { dog.disarm(); release(); }
      } catch (err) { console.error('game pause', err); }
    })
    : () => {};
  return {
    destroy() {
      try { off(); } catch { /* gone */ }
      dog.disarm();
      release();
      try { audio?.unregister?.(id); } catch { /* gone */ }
    },
  };
}

/**
 * All of them at once, each following its setting (LISTENING_FIELDS; unset = its default).
 * The one call the kiosk makes.
 */
export function attachListening({ bus, audio = null, host = null, settings = {}, play,
                                  reducedMotion = false, duckTo } = {}) {
  const s = settings || {};
  const want = (key, dflt) => (typeof s[key] === 'boolean' ? s[key] : dflt);
  const parts = [];
  // Before the pill, which steps below it while both show (listening_cue.css).
  if (host) {
    try { parts.push(mountConversationSign(host, { bus, reducedMotion, heard: want('listenHeard', LISTENING_DEFAULTS.heard) })); }
    catch (err) { console.error('conversation sign', err); }
  }
  if (want('listenVisual', LISTENING_DEFAULTS.visual) && host) {
    try { parts.push(mountListeningCue(host, { bus, reducedMotion, heard: want('listenHeard', LISTENING_DEFAULTS.heard) })); }
    catch (err) { console.error('listening cue', err); }
  }
  if (want('listenHearing', LISTENING_DEFAULTS.hearing) && host) {
    try { parts.push(mountHearingMark(host, { bus, reducedMotion })); } catch (err) { console.error('hearing mark', err); }
  }
  if (want('listenTone', LISTENING_DEFAULTS.tone)) {
    parts.push(attachListeningTone(play ? { bus, play } : { bus, audio }));
  }
  const effect = effectFrom(s);
  if (effect !== 'nothing' && audio) {
    parts.push(attachListeningDuck({ bus, audio, mode: effect, ...(duckTo !== undefined ? { duckTo } : {}) }));
    parts.push(attachListeningDuck({ bus, audio, mode: effect, id: 'speech-conversation', topic: CONVERSATION_TOPIC, maxMs: Infinity,
      ...(duckTo !== undefined ? { duckTo } : {}) }));
  }
  if (want('listenGamePause', LISTENING_DEFAULTS.gamePause) && audio) {
    parts.push(attachGamePause({ bus, audio }));
  }
  return { destroy() { parts.forEach((p) => { try { p.destroy(); } catch { /* gone */ } }); parts.length = 0; } };
}
