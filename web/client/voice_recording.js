// voice_recording.js — RECORDING WHAT A PERSON SAYS, SO A RECOGNISER CAN LEARN THEIR VOICE (row 2.44).
//
// Mike, 2026-09-30: *"All of this would be a good way for the AI to learn her or anyone else's voice.
// Maybe leave voice recording off as default, but I would want it on for the AI to go through. It
// could be used for training."* Chat's note on the row: every corrected transcript - what was SAID
// and what was MEANT - is a training pair. Training itself runs later, on another computer with a GPU
// (not here); this file only COLLECTS the pairs.
//
// ---------------------------------------------------------------------------------------
// WHAT IT DOES, AND THE FOUR THINGS IT NEVER DOES
// ---------------------------------------------------------------------------------------
//
//   microphone ─▶ speech_engines.js cuts utterances (it already does, for the recognisers)
//                    │  onUtterance: begin · 16 kHz audio · end        onCaption: the transcripts
//                    ▼
//   createVoiceRecorder ─▶ one TRAINING PAIR per utterance group, when the transcript is final:
//        { said: { text, confidence, engine, others }, meant: '', clips: [room.wav, phone1.wav] }
//                    ▼
//   a pair store ON THIS DEVICE (IndexedDB) ─▶ the review panel: play it, read what the recogniser
//                                               wrote, type or confirm what was meant, or delete it
//                                          ─▶ "export to a folder" (fs_sink.js's folder discipline)
//
//   1. IT NEVER OPENS A MICROPHONE. It hears only what the recogniser already cut. With speech (or
//      subtitles) off there is no recogniser, and this records nothing - there is no code path here
//      that asks for a microphone at all.
//   2. IT IS OFF FOR EVERYBODY BY DEFAULT. `voiceRecording` is a per-PERSON setting (the person's row,
//      like speech and subtitles), false unless somebody turns it on for that one person. Mike means to
//      turn it on for one person himself; nothing here does.
//   3. NOTHING GOES TO OUR SERVER. The pairs live in this browser's own storage on this screen, and
//      leave it only when somebody at the screen presses Export and picks a folder. Argued below.
//   4. IT IS NEVER HIDDEN. While it is on and the recogniser is listening, the screen says
//      "Recording voice for training" (`mountRecordingIndicator`). NO SETTING HIDES IT - the same
//      standard as "Microphone on: <phone>" (phone_mic.js). If it cannot save (storage full), the
//      notice says that instead of quietly dropping.
//
// ---------------------------------------------------------------------------------------
// WHERE THE PAIRS ARE KEPT, ARGUED
// ---------------------------------------------------------------------------------------
//
//   (a) IndexedDB on this screen (CHOSEN, the default store). FOR: always there, no prompt, survives a
//       reload, never leaves the device. AGAINST: invisible to a file manager, and gone if the browser's
//       data is cleared - or if the kiosk's browser runs in a private/incognito profile [NOT CHECKED on
//       the Pis: on Mike's list]. So Export exists.
//   (b) A folder somebody picked (fs_sink.js). FOR: real files a training script can read. AGAINST: the
//       browser only lets a page write there after a PRESS on that page (permission does not survive a
//       reload by default - fs_sink.js measured it), so a kiosk that restarts overnight would stop
//       recording silently until somebody pressed a button. That is why it is the EXPORT, not the store.
//   (c) The speech service on this machine (web/speech_service) already receives every utterance and
//       could write files beside itself. FOR: files on disk, no browser storage. AGAINST: a protocol
//       change and Python work, and the transcripts are assembled HERE (the ranker), not there. A
//       later option, not built.
//
// ---------------------------------------------------------------------------------------
// WHAT IT RECORDS THAT IT SHOULD NOT, SAID PLAINLY
// ---------------------------------------------------------------------------------------
//
// The cut is an ENERGY gate (speech_engines.js says so): anybody speaking near the microphone - staff,
// visitors, a TV - is recorded too, and no speaker identification exists to tell them apart. Mike: the
// room has recording signs. The review panel is where somebody deletes what is not the person. A
// "record only when the speaker match says it is them" option needs the speaker engine that does not
// exist yet (subtitles.js lists what it needs).
//
// THE SCREEN'S OWN VOICE IS THE EXCEPTION, because the screen knows when it is talking (screen_speech.js,
// 2026-10-04): what was heard while it spoke is not kept - see MIN_CUT_MS below. Its OTHER sounds (a video,
// music, a game's effects) are not covered: they reach the microphone too, and nothing here knows when.

import { keptPlace } from './auth.js';
import { noticeStack } from './live_notices.js';

export const VOICE_RECORDING_TOPIC = 'voice-recording/state';
export const PAIR_VERSION = 1;
export const CLIP_RATE = 16000;          // what speech_capture.js hands every recogniser

export const VOICE_RECORDING_DEFAULTS = Object.freeze({
  // OFF for everybody. A profile can carry it on; this file never turns it on.
  on: false,
  // Days a pair is kept. 30, the same default recorder.js argued for recordings: long enough for a
  // family member to get round to reviewing a batch and for the pairs to be exported to the training
  // computer; short enough that a forgotten store does not become a year of somebody's room. 0 = keep
  // until somebody deletes it (the right choice while actively training; a choice, not the default).
  keepDays: 30,
  // A ceiling on how many pairs this screen holds. A 5-second utterance is ~160 KB (16 kHz, 16-bit),
  // two ears double it; 1000 pairs is roughly 160-320 MB, which a Pi's SD card can spare and a phone's
  // browser may not. At the ceiling it PAUSES and says so - it never deletes somebody's unreviewed
  // recordings to make room. [A guess at the right size; a setting.]
  maxPairs: 1000,
  // Keep utterances nobody could make out (no words). ON: the recogniser failing on this person's
  // speech is exactly what training is for - those are the most valuable clips, and "some things will
  // be missed" was Mike's worry (row 2.42). Off for somebody who only wants the clear ones.
  keepUnclear: true,
});

export const KEEP_DAY_CHOICES = Object.freeze([7, 30, 90, 0]);

// *** THE SCREEN'S OWN VOICE (2026-10-04, screen_speech.js). *** The screen's speaker is in the room, and while
// it reads a question and its answers the microphone hears it. A training pair of the screen's synthetic voice
// labelled as the person is exactly the pair this file exists not to make. So, with a tracker (`screenSpeech`):
//   * an utterance whose VOICE BEGAN while the screen was talking, or inside the tail after it stopped, is not
//     kept at all (on a raw microphone the energy gate cuts the screen's sentence as an utterance of its own);
//   * an utterance that began BEFORE the screen spoke and ran into it is CUT where the screen began - the
//     person's own words before that are clean audio and are kept - and MARKED (`overlap`), because the
//     transcript then covers more than the audio: it is never counted as reviewed, and the Euphonia export
//     leaves it out until somebody has listened. ARGUED against only marking it (keeping the screen's voice
//     in the audio with a flag): every reader of the pairs would have to know to check the flag, and the one
//     that forgets trains on the screen's voice. A cut clip with a mark is safe for a reader who knows nothing.
//   * the quiet run-up before the voice began (the segmenter's pre-roll) is trimmed where it sits in the tail;
//     a cut that lands only in the trailing silence after the voice stopped is not marked (nothing was lost).
// With no tracker - speech off, so the screen never says anything, or an older host - nothing changes.
// Shorter than this after a cut, it is not anybody's words: the segmenter's own minimum (speech_engines.js
// SEGMENT_DEFAULTS.minSpeechMs, "shorter than this, it was a knock or a cough"), reused rather than invented.
export const MIN_CUT_MS = 200;

// Not settings, argued: plumbing nobody in a room can judge.
// A group whose transcript never became final (an engine went away) is saved with what it has after
// this long - the ranker itself gives up after 15 s (GIVE_UP_MS), so this only catches a recogniser
// that stopped mid-group.
export const PENDING_MS = 30000;
// How often an attached recorder tidies expired pairs. The sweep also runs at every attach.
export const SWEEP_EVERY_MS = 6 * 3600 * 1000;

export const VOICE_RECORDING_FIELDS = [
  { key: 'voiceRecording', label: 'Record this person’s voice for training', kind: 'toggle',
    default: VOICE_RECORDING_DEFAULTS.on, level: 'standard',
    note: 'Off unless you turn it on. When the screen is listening for speech, each thing said is kept ON THIS '
        + 'SCREEN, with what the speech program wrote down. Somebody can then add what was meant, so a speech '
        + 'program can learn this voice. The screen shows when it is recording. Anybody near the microphone '
        + 'is recorded too.' },
  { key: 'voiceRecordingKeepDays', label: 'Voice recordings: keep for', kind: 'choice',
    default: VOICE_RECORDING_DEFAULTS.keepDays, level: 'standard',
    options: [
      { value: 7, label: 'A week' },
      { value: 30, label: 'A month' },
      { value: 90, label: 'Three months' },
      { value: 0, label: 'Until somebody deletes them' },
    ],
    note: 'Tidied up whenever this screen is running. Each recording carries its own keep-until date.' },
  { key: 'voiceRecordingMaxPairs', label: 'Voice recordings: most to keep on this screen', kind: 'number',
    default: VOICE_RECORDING_DEFAULTS.maxPairs, min: 50, max: 20000, step: 50, level: 'advanced',
    note: 'At this many it pauses and says so. It never deletes recordings to make room.' },
  { key: 'voiceRecordingKeepUnclear', label: 'Voice recordings: keep what could not be made out', kind: 'toggle',
    default: VOICE_RECORDING_DEFAULTS.keepUnclear, level: 'advanced',
    note: 'When the speech program misses somebody’s words, that is what training is for.' },
];

/** A person's row -> this file's options. Each unset or broken key is its default. */
export function voiceRecordingOptionsFrom(values = {}) {
  const v = values || {};
  const k = Number(v.voiceRecordingKeepDays);
  const m = Number(v.voiceRecordingMaxPairs);
  return {
    on: v.voiceRecording === true,
    keepDays: v.voiceRecordingKeepDays !== null && v.voiceRecordingKeepDays !== '' && typeof v.voiceRecordingKeepDays !== 'boolean'
      && Number.isFinite(k) && k >= 0 ? Math.round(k) : VOICE_RECORDING_DEFAULTS.keepDays,
    maxPairs: typeof v.voiceRecordingMaxPairs !== 'boolean' && Number.isFinite(m) && m >= 1
      ? Math.round(m) : VOICE_RECORDING_DEFAULTS.maxPairs,
    keepUnclear: typeof v.voiceRecordingKeepUnclear === 'boolean' ? v.voiceRecordingKeepUnclear : VOICE_RECORDING_DEFAULTS.keepUnclear,
  };
}

// ---------------------------------------------------------------------------------------
// WAV from the 16-bit frames the recogniser already has. Pure. (recorder.js's encodeWav takes floats;
// these are integers already, and converting twice would only lose the last bit.)
// ---------------------------------------------------------------------------------------
export function encodeWav16(samples, sampleRate = CLIP_RATE) {
  const n = samples ? samples.length : 0;
  const buf = new ArrayBuffer(44 + n * 2);
  const view = new DataView(buf);
  const str = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  str(36, 'data'); view.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) view.setInt16(44 + i * 2, samples[i], true);
  return buf;
}

export function newPairId(at, rand = Math.random) {
  let s = '';
  for (let i = 0; i < 3; i++) s += Math.floor(rand() * 0x10000).toString(16).padStart(4, '0');
  return `vp-${Math.round(Number(at) || 0).toString(36)}-${s}`;
}

/**
 * One training pair, as it is written. Pure. EVERY FIELD THAT CANNOT BE RECONSTRUCTED LATER is here
 * from the first write - who it is for, when, which engine wrote the words and how sure it was, and
 * when it should be gone (recorder.js's argument: a field absent at write time cannot be supplied).
 * `meant` starts EMPTY: only a person may say what was meant. Nothing here guesses it.
 *
 * EXCEPT A PHRASE THE PERSON WAS SHOWN AND ASKED TO READ (`prompt`, 2026-10-02, voice_model.js): then what
 * was meant is known before a word is said - it is the phrase on the screen - so `meant` is the phrase,
 * `prompt` says which (its text, its place in the list, the list's name), and it counts as reviewed.
 * [A guess: reviewed, so 100 read phrases do not land in "To review". "All" still shows them, to delete a
 * cough.] Nothing else ever fills `meant` in.
 */
export function buildPair({
  id, personId = null, at = 0, caption = null, clips = [], keepDays = VOICE_RECORDING_DEFAULTS.keepDays,
  finalTranscript = true, prompt = null,
  // Cut where the screen started talking ({ cutAtMs }, from the start of the pair), or null. Never reviewed.
  overlap = null,
} = {}) {
  const c = caption || {};
  const text = String(c.text || '').trim();
  const conf = Number(c.confidence);
  const kd = Math.max(0, Number(keepDays) || 0);
  const pr = cleanPrompt(prompt);
  return {
    v: PAIR_VERSION,
    kind: 'voice-training-pair',
    id: id || newPairId(at),
    personId: personId || null,
    at,
    producer: 'human',
    said: {
      text,
      confidence: c.confidence != null && Number.isFinite(conf) ? conf : null,
      engine: c.engine || null,
      slot: c.slot || null,
      ear: c.ear || null,
      final: !!finalTranscript,
      // The other ear's words when two ears disagreed (row 2.46): a reviewer sees both.
      others: Array.isArray(c.others) ? c.others.map((o) => ({ ear: o.ear || null, text: String(o.text || ''),
        confidence: Number.isFinite(Number(o.confidence)) && o.confidence != null ? Number(o.confidence) : null })) : [],
      words: Array.isArray(c.words) ? c.words.slice(0, 200) : [],
      // subtitle learning (2026-10-09): the utterance group the subtitles drew this as, so a line corrected on the
      // screen ("what I said was ...") finds the recording it came from.
      caption: c.id ? String(c.id) : null,
    },
    unclear: !text,
    meant: pr ? pr.text : '',
    meantAt: pr ? at : null,
    // A read phrase counts as reviewed - unless the screen talked over it, when somebody must listen first.
    reviewed: !!pr && !overlap,
    ...(pr ? { prompt: pr } : {}),
    ...(overlap ? { overlap: { screenSpeech: true, cutAtMs: Math.max(0, Math.round(Number(overlap.cutAtMs) || 0)) } } : {}),
    clips: clips.map((k) => ({ ear: String(k.ear || 'room'), file: `${String(k.ear || 'room')}.wav`,
                               sampleRate: Number(k.sampleRate) || CLIP_RATE,
                               durationMs: Math.round(Number(k.durationMs) || 0),
                               offsetMs: Math.round(Number(k.offsetMs) || 0) })),
    keepDays: kd,
    keepUntil: kd > 0 && at ? at + kd * 86400000 : null,
  };
}

/** A phrase to read: { text, index, list }, or null when there is no text. Pure. */
export function cleanPrompt(p) {
  const text = p && typeof p === 'object' ? String(p.text ?? '').trim().slice(0, 1000) : '';
  if (!text) return null;
  const i = Number(p.index);
  return { text, index: p.index != null && Number.isFinite(i) ? Math.round(i) : null, list: p.list ? String(p.list) : null };
}

/** Past its own keep-until date? A pair with none is KEPT (the safe direction; fs_sink.js). Pure. */
export function pairExpired(pair, now = Date.now()) {
  const u = pair && pair.keepUntil;
  return typeof u === 'number' && u > 0 && now >= u;
}

/** What a reviewer typed (or confirmed). Pure: trims, bounds, and marks it reviewed. */
export function withMeant(pair, meant, at = Date.now()) {
  const m = String(meant ?? '').trim().slice(0, 1000);
  return { ...pair, meant: m, meantAt: at, reviewed: true };
}

/**
 * subtitle learning (2026-10-09): a subtitle line was CORRECTED on the screen ("what I said was ...", or "Fix this
 * line"), and this is the recording it came from. Pure. What was meant is what the person said it was; `by` is how
 * ('voice' | 'hand'). `ownVoice`: the speech program named the voice as this pair's own person. ONLY THEN is it
 * counted as reviewed - otherwise it waits in "To review" with the words already filled in, and the Euphonia export
 * leaves it out until somebody has listened (`euphoniaSamples`), because the recorder keeps ANYBODY near the
 * microphone under its person, and a correction of a visitor's line must not train this person's model on the
 * visitor's voice. A pair somebody already reviewed keeps its reviewer's words: a later correction does not overrule
 * a person who listened.
 */
export function withCorrection(pair, meant, { by = 'hand', ownVoice = false, at = Date.now() } = {}) {
  const m = String(meant ?? '').trim().slice(0, 1000);
  if (!pair || !m) return pair;
  if (pair.reviewed && pair.meantFrom !== 'correction') return pair;
  return { ...pair, meant: m, meantAt: at, meantFrom: 'correction', meantBy: by === 'voice' ? 'voice' : 'hand',
           reviewed: !!ownVoice && !pair.overlap };
}

// ---------------------------------------------------------------------------------------
// THE STORES. Same interface, all async:
//   add(pair, clips: [{ ear, wav }])   list({ personId })   audio(id, ear)   update(id, patch)
//   remove(id)   count({ personId })   sweep(now) -> ids removed   clear()
// ---------------------------------------------------------------------------------------

export function createMemoryPairStore() {
  const pairs = new Map();
  const audio = new Map();
  const mine = (p, personId) => personId === undefined || p.personId === (personId || null);
  return {
    kind: 'memory',
    async add(pair, clips = []) {
      for (const c of clips) audio.set(`${pair.id}|${c.ear}`, c.wav);
      pairs.set(pair.id, JSON.parse(JSON.stringify(pair)));
      return pair.id;
    },
    async list({ personId } = {}) {
      return [...pairs.values()].filter((p) => mine(p, personId)).sort((a, b) => b.at - a.at).map((p) => ({ ...p }));
    },
    async get(id) { const p = pairs.get(id); return p ? { ...p } : null; },
    async audio(id, ear) { return audio.get(`${id}|${ear}`) || null; },
    async update(id, patch = {}) {
      const p = pairs.get(id);
      if (!p) return null;
      const next = { ...p, ...patch, id: p.id };
      pairs.set(id, next);
      return { ...next };
    },
    async remove(id) {
      const p = pairs.get(id);
      if (!p) return false;
      for (const c of p.clips || []) audio.delete(`${id}|${c.ear}`);
      pairs.delete(id);
      return true;
    },
    async count({ personId } = {}) { return [...pairs.values()].filter((p) => mine(p, personId)).length; },
    async sweep(now = Date.now()) {
      const gone = [];
      for (const p of [...pairs.values()]) if (pairExpired(p, now)) { await this.remove(p.id); gone.push(p.id); }
      return gone;
    },
    async clear() { pairs.clear(); audio.clear(); },
  };
}

export const IDB_NAME = 'nimrod-voice-training';

function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

/**
 * The default store: this browser's IndexedDB, on this screen. Pairs and audio in two object stores,
 * so listing never loads audio. A deletion removes the pair AND its clips in ONE transaction - a
 * half-deleted pair (a transcript with its audio gone, or audio nobody can find) is worse than either
 * (fs_sink.js: "a session is deleted whole").
 */
export function createIdbPairStore({ idb = (typeof indexedDB !== 'undefined' ? indexedDB : null), name = null,
  storage = (typeof navigator !== 'undefined' ? navigator.storage : null) } = {}) {
  if (!idb) throw new Error('createIdbPairStore: this browser has no IndexedDB');
  let dbp = null;
  // *** ASK THE BROWSER TO KEEP THIS DATA (2026-10-02). *** Checked on the bench: the kiosk's profile is on the
  // SD card and recordings survive a reboot. But without `persist()` the browser counts them as data it may
  // evict under disk pressure. So before the FIRST save, ask once. The answer (true/false/null when the browser
  // has no such call) is kept for `persisted()`. A refusal saves anyway: "Export to a folder" stays the backup.
  let persistAsk = null;
  const askPersist = () => {
    if (!persistAsk) {
      persistAsk = Promise.resolve()
        .then(() => (typeof storage?.persist === 'function' ? storage.persist() : null))
        .then((v) => (v == null ? null : !!v), () => false);
    }
    return persistAsk;
  };
  const open = () => {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = idb.open(name || keptPlace(IDB_NAME), 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('pairs')) db.createObjectStore('pairs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => { dbp = null; rej(r.error); };
    });
    return dbp;
  };
  const tx = async (stores, mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(stores, mode);
      let out;
      Promise.resolve(fn(t)).then((v) => { out = v; }, (e) => { try { t.abort(); } catch { /* gone */ } rej(e); });
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('aborted'));
    });
  };
  const all = () => tx(['pairs'], 'readonly', (t) => req(t.objectStore('pairs').getAll()));
  const mine = (p, personId) => personId === undefined || p.personId === (personId || null);
  const api = {
    kind: 'indexeddb',
    /** Whether the browser agreed to keep this data: true / false / null (no such call), or undefined before any save. */
    persisted() { return persistAsk ? persistAsk : Promise.resolve(undefined); },
    async add(pair, clips = []) {
      await askPersist();
      return tx(['pairs', 'audio'], 'readwrite', (t) => {
        const a = t.objectStore('audio');
        for (const c of clips) a.put(c.wav, `${pair.id}|${c.ear}`);
        t.objectStore('pairs').put(pair);
        return pair.id;
      });
    },
    async list({ personId } = {}) { return (await all()).filter((p) => mine(p, personId)).sort((a, b) => b.at - a.at); },
    get(id) { return tx(['pairs'], 'readonly', (t) => req(t.objectStore('pairs').get(id))).then((p) => p || null); },
    audio(id, ear) { return tx(['audio'], 'readonly', (t) => req(t.objectStore('audio').get(`${id}|${ear}`))).then((a) => a || null); },
    update(id, patch = {}) {
      return tx(['pairs'], 'readwrite', async (t) => {
        const s = t.objectStore('pairs');
        const p = await req(s.get(id));
        if (!p) return null;
        const next = { ...p, ...patch, id: p.id };
        s.put(next);
        return next;
      });
    },
    remove(id) {
      return tx(['pairs', 'audio'], 'readwrite', async (t) => {
        const s = t.objectStore('pairs');
        const p = await req(s.get(id));
        if (!p) return false;
        const a = t.objectStore('audio');
        for (const c of p.clips || []) a.delete(`${id}|${c.ear}`);
        s.delete(id);
        return true;
      });
    },
    async count({ personId } = {}) { return (await all()).filter((p) => mine(p, personId)).length; },
    async sweep(now = Date.now()) {
      const gone = [];
      for (const p of await all()) {
        if (!pairExpired(p, now)) continue;
        try { if (await api.remove(p.id)) gone.push(p.id); } catch { /* reported by being still there */ }
      }
      return gone;
    },
    clear() { return tx(['pairs', 'audio'], 'readwrite', (t) => { t.objectStore('pairs').clear(); t.objectStore('audio').clear(); return true; }); },
    close() { if (dbp) dbp.then((db) => db.close()).catch(() => {}); dbp = null; },
  };
  return api;
}

// ---------------------------------------------------------------------------------------
// THE RECORDER
// ---------------------------------------------------------------------------------------
/**
 * `attach(recognizer)` - a ranked recogniser (speech_engines.js) with onUtterance / onCaption /
 * onStatus. `update(row)` - the person's row (or options). While the options say off, events are
 * ignored and nothing is buffered; turning it off drops anything half-heard.
 *
 * state(): { on, attached, listening, recording, saved, paused: null | 'full' | 'failed', pending }
 *   `recording` is what the notice shows: on AND attached to a recogniser that has not stopped.
 */
export function createVoiceRecorder({
  store,
  personId = null,
  now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  pendingMs = PENDING_MS,
  sweepEveryMs = SWEEP_EVERY_MS,
  rand = Math.random,
  bus = null,
  onChange = null,
  onSaved = null,
  // When the screen itself is talking (screen_speech.js), so its own voice is not kept. See MIN_CUT_MS above.
  screenSpeech = null,
} = {}) {
  if (!store) throw new Error('createVoiceRecorder: a store is required');
  let screen = screenSpeech;
  // The earliest moment in [t0, t1] that is the screen talking (or its tail), or null. A tracker that throws
  // is treated as silent: the recorder behaves as it did before trackers existed, never stops recording.
  const screenAt = (t0, t1) => {
    if (!screen || typeof screen.firstBusy !== 'function') return null;
    try { const v = screen.firstBusy(t0, t1); return v == null || !Number.isFinite(Number(v)) ? null : Number(v); }
    catch { return null; }
  };
  const gated = new Set();          // uids whose voice began while the screen was talking: ignored to their end
  const MS_PER_SAMPLE = 1000 / CLIP_RATE;
  let opts = voiceRecordingOptionsFrom({});
  let rec = null;
  let offs = [];
  let listening = false;
  let saved = 0;
  let count = null;                 // pairs in the store for this person, once known
  let paused = null;
  let sweepTimer = null;
  let destroyed = false;
  // *** HELD: SOMETHING ELSE IS TALKING THROUGH THIS ROOM'S SPEAKER. *** (Kiosk wiring, 2026-09-30.)
  // While an intercom is open the recogniser hears the CALLER through the speaker, and a training
  // pair of somebody who is not the person - somebody who never agreed to be recorded - is exactly the
  // pair this file must not keep. `hold(reason, on)`: while any reason holds, nothing new is begun and
  // anything half-heard is DROPPED (not saved - it may already have the caller in it). Reasons, so two
  // holders (an intercom, later a call) cannot release each other's hold.
  const holds = new Set();
  const clips = new Map();          // uid -> { ear, group, frames: [], samples, t0, done, endT }
  const groups = new Map();         // gid -> { caption, final, firstT, uids: Set }
  const writes = new Set();
  // *** READING PHRASES (2026-10-02, voice_model.js). *** `prompt(p)` arms a phrase the person is being
  // shown. The FIRST utterance group to BEGIN while it is armed takes it (its pair's `meant` is the phrase);
  // a second group begun under the same phrase is an ordinary recording, for review - one phrase, one pair.
  // A group that is cancelled or dropped before it is saved gives the phrase back. Saved (or refused),
  // `onPrompt` listeners hear `{ ok, pair, prompt, why }`, and the page shows the next phrase. Everything
  // else - on/off, held, the ceiling - applies exactly as to any recording.
  let prompt = null;
  let promptGroup = null;           // the group holding the armed phrase, until it is saved or dropped
  const promptSubs = new Set();
  function notifyPrompt(ev) {
    for (const fn of [...promptSubs]) { try { fn(ev); } catch (err) { console.error('voice recording onPrompt', err); } }
  }

  const state = () => ({
    on: opts.on, attached: !!rec, listening, recording: opts.on && !!rec && listening && !paused && !holds.size,
    saved, paused, pending: groups.size, count, held: holds.size ? [...holds] : null,
    prompt: prompt ? { ...prompt } : null,
  });
  let lastSig = '';
  function changed() {
    const s = state();
    const sig = JSON.stringify(s);
    if (sig === lastSig) return;
    lastSig = sig;
    try { onChange?.(s); } catch (err) { console.error('voice recording onChange', err); }
    try { bus?.publish?.(VOICE_RECORDING_TOPIC, s); } catch (err) { console.error('voice recording publish', err); }
  }

  function dropAll() { clips.clear(); groups.clear(); gated.clear(); promptGroup = null; }

  function groupOf(gid, t) {
    let g = groups.get(gid);
    if (!g) { g = { caption: null, final: false, firstT: t, uids: new Set() }; groups.set(gid, g); }
    return g;
  }

  function onUtterance(u) {
    if (destroyed || !opts.on || !u || !u.uid) return;
    // Held: nothing begun now is kept, and an utterance that began before the hold was dropped by it.
    if (holds.size) return;
    if (u.type === 'begin') {
      const start = Number(u.t) || now();
      // Where the VOICE began: after the pre-roll when the recogniser says so (`onset`), else the start.
      const onset = Number.isFinite(Number(u.onset)) && u.onset != null ? Number(u.onset) : start;
      // THE SCREEN WAS TALKING WHEN THIS VOICE BEGAN (or had stopped less than the tail ago): its own.
      if (screenAt(onset, onset) !== null) { gated.add(u.uid); return; }
      const gid = u.group || `solo:${u.uid}`;
      const fresh = !groups.has(gid);
      // `pos`: the time of the next frame, from the samples seen (frames arrive in order, 16 kHz). `t0` is the
      // time of the first sample KEPT - later than `start` when a pre-roll in the tail is trimmed.
      clips.set(u.uid, { ear: u.ear || 'room', group: gid, frames: [], samples: 0, t0: start, pos: start, onset,
                         cutAt: null, done: false, endT: null, voiceEnd: null });
      const g = groupOf(gid, start);
      g.uids.add(u.uid);
      if (fresh && prompt && promptGroup === null) { g.prompt = prompt; promptGroup = gid; }
      return;
    }
    if (gated.has(u.uid)) {
      if (u.type === 'end' || u.type === 'cancel') gated.delete(u.uid);
      return;
    }
    const c = clips.get(u.uid);
    if (!c) return;
    if (u.type === 'audio' && u.pcm && !c.done) {
      if (c.cutAt !== null) return;           // cut: the rest of it is the screen's
      // COPIED: the frame belongs to the audio thread's message and the engines' sockets.
      const f = u.pcm instanceof Int16Array ? u.pcm.slice() : Int16Array.from(u.pcm);
      const from = c.pos;
      const to = from + f.length * MS_PER_SAMPLE;
      c.pos = to;
      const hit = screenAt(from, to);
      if (hit !== null) {
        // The quiet run-up before the voice began, sitting in the screen's tail: trimmed off the front.
        if (!c.samples && from < c.onset) { c.t0 = to; return; }
        // The screen started talking over it: keep what came before, and nothing after.
        const keep = Math.max(0, Math.min(f.length, Math.floor((hit - from) / MS_PER_SAMPLE)));
        if (keep > 0) { c.frames.push(f.slice(0, keep)); c.samples += keep; }
        c.cutAt = from + keep * MS_PER_SAMPLE;
        return;
      }
      c.frames.push(f);
      c.samples += f.length;
      return;
    }
    if (u.type === 'cancel') {
      clips.delete(u.uid);
      const g = groups.get(c.group);
      if (g) { g.uids.delete(u.uid); if (!g.uids.size) groups.delete(c.group); }
      if (promptGroup === c.group && !groups.has(c.group)) promptGroup = null;   // a knock gives the phrase back
      return;
    }
    if (u.type === 'end') {
      c.done = true;
      c.endT = Number(u.t) || now();
      if (Number.isFinite(Number(u.voiceEnd)) && u.voiceEnd != null) c.voiceEnd = Number(u.voiceEnd);
      maybeSave(c.group);
    }
    staleCheck();
  }

  function onCaption(c) {
    if (destroyed || !opts.on || !c || !c.id || holds.size) return;
    const g = groups.get(c.id);
    if (!g) return;                     // a group begun before recording came on, or already saved
    g.caption = c;
    if (c.final) { g.final = true; maybeSave(c.id); }
    staleCheck();
  }

  function onStatus(s) {
    const was = listening;
    listening = !!s && ['listening', 'blocked'].includes(s.state);
    if (s && s.state === 'stopped') flushPending();
    if (was !== listening) changed();
  }

  function maybeSave(gid, force = false) {
    const g = groups.get(gid);
    if (!g) return;
    const members = [...g.uids].map((uid) => clips.get(uid)).filter(Boolean);
    if (!force && (!g.final || members.some((m) => !m.done))) return;
    groups.delete(gid);
    for (const uid of g.uids) clips.delete(uid);
    if (promptGroup === gid) promptGroup = null;
    // A clip cut by the screen's voice down to less than a word is nobody's words (MIN_CUT_MS).
    const done = members.filter((m) => m.done && m.samples > 0
      && (m.cutAt === null || m.samples * MS_PER_SAMPLE >= MIN_CUT_MS));
    if (!done.length) return;                  // no audio: a phrase it held is armed again for the next try
    const text = String(g.caption?.text || '').trim();
    // A READ PHRASE IS KEPT EVEN WHEN NOTHING WAS MADE OUT: the words are known (they were on the screen).
    if (!text && !opts.keepUnclear && !g.prompt) return;
    save(g, done, !!g.final);
  }

  function staleCheck() {
    const t = now();
    for (const [gid, g] of [...groups]) {
      const members = [...g.uids].map((uid) => clips.get(uid)).filter(Boolean);
      const allDone = members.length && members.every((m) => m.done);
      const last = Math.max(...members.map((m) => m.endT || 0));
      if (allDone && t - last >= pendingMs) maybeSave(gid, true);
    }
  }

  function flushPending() { for (const gid of [...groups.keys()]) maybeSave(gid, true); dropAll(); }

  function save(g, members, final) {
    if (count !== null && count >= opts.maxPairs) {
      if (paused !== 'full') { paused = 'full'; changed(); }
      if (g.prompt) notifyPrompt({ ok: false, pair: null, prompt: { ...g.prompt }, why: 'full' });
      return;
    }
    const at = Math.min(...members.map((m) => m.t0));
    const pairClips = [];
    const wavs = [];
    const seenEar = new Map();
    for (const m of members) {
      // One clip per ear; a second utterance from the same ear in one group gets its own name.
      const n = (seenEar.get(m.ear) || 0) + 1;
      seenEar.set(m.ear, n);
      const ear = n > 1 ? `${m.ear}-${n}` : m.ear;
      const flat = new Int16Array(m.samples);
      let o = 0;
      for (const f of m.frames) { flat.set(f, o); o += f.length; }
      pairClips.push({ ear, sampleRate: CLIP_RATE, durationMs: (m.samples / CLIP_RATE) * 1000, offsetMs: m.t0 - at });
      wavs.push({ ear, wav: encodeWav16(flat, CLIP_RATE) });
    }
    // Cut by the screen's voice while the person's voice was still going (a cut in the trailing silence
    // after it stopped lost nothing, and is not marked). With no `voiceEnd` from the recogniser, any cut is.
    const cuts = members.filter((m) => m.cutAt !== null && (m.voiceEnd === null || m.cutAt < m.voiceEnd));
    const overlap = cuts.length ? { cutAtMs: Math.min(...cuts.map((m) => m.cutAt)) - at } : null;
    const pair = buildPair({ id: newPairId(at, rand), personId, at, caption: g.caption, clips: pairClips,
                             keepDays: opts.keepDays, finalTranscript: final, prompt: g.prompt || null, overlap });
    if (count !== null) count += 1;
    const w = Promise.resolve()
      .then(() => store.add(pair, wavs))
      .then(() => {
        saved += 1;
        if (paused === 'failed') paused = null;
        try { onSaved?.(pair); } catch (err) { console.error('voice recording onSaved', err); }
        if (pair.prompt) notifyPrompt({ ok: true, pair, prompt: { ...pair.prompt }, why: null });
        changed();
      })
      .catch((err) => {
        console.error('voice recording: could not save', err);
        if (count !== null) count -= 1;
        // SAID, not swallowed: the notice changes to "could not save" (a full disk, storage refused).
        paused = 'failed';
        if (pair.prompt) notifyPrompt({ ok: false, pair: null, prompt: { ...pair.prompt }, why: 'failed' });
        changed();
      })
      .finally(() => writes.delete(w));
    writes.add(w);
  }

  function sweepNow() {
    return Promise.resolve()
      .then(() => store.sweep(now()))
      .then(async (gone) => {
        try { count = await store.count({ personId }); } catch { /* unknown stays unknown */ }
        if (paused === 'full' && count !== null && count < opts.maxPairs) paused = null;
        changed();
        return gone || [];
      })
      .catch((err) => { console.error('voice recording: sweep', err); return []; });
  }
  function armSweep() {
    if (sweepTimer != null || !rec || !opts.on) return;
    sweepTimer = setTimer(() => { sweepTimer = null; sweepNow().finally(armSweep); }, sweepEveryMs);
  }
  function disarmSweep() { if (sweepTimer != null) { try { clearTimer(sweepTimer); } catch { /* gone */ } sweepTimer = null; } }

  function unhook() {
    for (const off of offs) { try { off?.(); } catch { /* gone */ } }
    offs = [];
  }
  function hook() {
    unhook();
    if (!rec || !opts.on) return;
    if (typeof rec.onUtterance === 'function') offs.push(rec.onUtterance(onUtterance));
    if (typeof rec.onCaption === 'function') offs.push(rec.onCaption(onCaption));
    if (typeof rec.onStatus === 'function') offs.push(rec.onStatus(onStatus));
    try { onStatus(rec.status?.()); } catch { listening = false; }
    sweepNow();
    armSweep();
  }

  return {
    /** The person's row (or already-made options). Turning it off drops anything half-heard. */
    update(row = {}) {
      const was = opts.on;
      opts = voiceRecordingOptionsFrom(row);
      if (paused === 'full' && count !== null && count < opts.maxPairs) paused = null;
      if (was && !opts.on) { unhook(); disarmSweep(); dropAll(); listening = false; paused = null; }
      if (!was && opts.on) hook();
      changed();
    },
    /** A recogniser to listen to. Only a ranked recogniser has utterances; any other is ignored. */
    attach(recognizer) {
      if (rec === recognizer) return;
      this.detach();
      rec = recognizer && typeof recognizer.onUtterance === 'function' ? recognizer : null;
      hook();
      changed();
    },
    detach() {
      if (!rec) return;
      flushPending();
      unhook();
      disarmSweep();
      rec = null;
      listening = false;
      changed();
    },
    /**
     * Stop keeping anything while `reason` holds (an open intercom: the recogniser would hear the
     * caller). Taking a hold DROPS whatever is half-heard; releasing the last one resumes. The notice
     * goes while held - it is not recording - and comes back by itself.
     */
    hold(reason = 'hold', on = true) {
      const r = String(reason || 'hold');
      const had = holds.size;
      if (on) holds.add(r); else holds.delete(r);
      if (!had && holds.size) dropAll();
      changed();
      return holds.size > 0;
    },
    /**
     * Arm a phrase being shown to the person ({ text, index, list }), or null for none. The next utterance
     * to begin takes it. A new phrase lets go of the old one; a group already holding the old one keeps it
     * (they were saying the old phrase).
     */
    prompt(p) {
      prompt = cleanPrompt(p);
      promptGroup = null;
      changed();
    },
    /** fn({ ok, pair, prompt, why }) when a phrase's recording is saved (ok) or refused ('full' / 'failed'). */
    onPrompt(fn) {
      if (typeof fn !== 'function') return () => {};
      promptSubs.add(fn);
      return () => { promptSubs.delete(fn); };
    },
    /** The screen-speech tracker (screen_speech.js), or null for none. Takes effect from the next utterance. */
    setScreenSpeech(s) { screen = s || null; },
    /** Whose recordings these are (the screen learns its person after it starts). */
    setPersonId(id) {
      if ((id || null) === personId) return;
      personId = id || null;
      count = null;
      if (rec && opts.on) sweepNow();
    },
    state,
    options: () => ({ ...opts }),
    sweep: sweepNow,
    /** Resolves when every write in flight has landed (tests; a page about to close). */
    settle: () => Promise.allSettled([...writes]),
    destroy() { this.detach(); destroyed = true; dropAll(); prompt = null; promptSubs.clear(); },
  };
}

// ---------------------------------------------------------------------------------------
// THE NOTICE. "Recording voice for training", while it is. Non-modal, no presses. NO SETTING HIDES IT.
// ---------------------------------------------------------------------------------------

/** The words, from the recorder's state. Pure. '' = nothing to show. */
export function recordingText(s = {}) {
  if (!s.on || !s.attached) return '';
  if (s.paused === 'full') return 'Voice recording paused: this screen has kept as many as it may';
  if (s.paused === 'failed') return 'Voice recording could not save';
  // Held (an intercom is open): not recording, so nothing to say - the intercom's own notice is up.
  if (s.held && s.held.length) return '';
  if (!s.listening) return '';
  return 'Recording voice for training';
}

export function mountRecordingIndicator(host, {
  recorder = null,
  bus = null,
  doc = host?.ownerDocument || (typeof document !== 'undefined' ? document : null),
} = {}) {
  if (!host || !doc) throw new Error('mountRecordingIndicator: a host element is required');
  const el = doc.createElement('div');
  el.className = 'live-note rec-live';
  el.hidden = true;
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  const dot = doc.createElement('span');
  dot.className = 'ml-dot';
  dot.setAttribute('aria-hidden', 'true');
  const word = doc.createElement('span');
  word.className = 'ml-word';
  el.append(dot, word);
  noticeStack(host, doc).append(el);
  function show(s) {
    const t = recordingText(s || {});
    word.textContent = t;
    el.hidden = !t;
    el.dataset.phase = s && s.paused ? 'paused' : 'live';
  }
  show(recorder ? recorder.state() : {});
  const offBus = bus && typeof bus.subscribe === 'function' ? bus.subscribe(VOICE_RECORDING_TOPIC, (s) => show(s)) : () => {};
  return {
    shown: () => !el.hidden,
    text: () => word.textContent,
    refresh() { show(recorder ? recorder.state() : {}); },
    destroy() { try { offBus(); } catch { /* gone */ } el.remove(); },
  };
}

// ---------------------------------------------------------------------------------------
// EXPORT: the pairs, as files, into a folder somebody picked (fs_sink.js's discipline: a folder per
// pair, the audio first and the manifest LAST, so an interrupted export leaves audio with no manifest
// rather than a manifest promising files that are not there).
// ---------------------------------------------------------------------------------------
export function pairFolderName(pair) {
  const d = new Date(Number(pair.at) || 0);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `voice-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${String(pair.id).slice(-8)}`;
}

export async function exportPairs(dir, store, { personId, onlyReviewed = false } = {}) {
  if (!dir) throw new Error('exportPairs: no folder');
  const pairs = (await store.list({ personId })).filter((p) => !onlyReviewed || p.reviewed);
  const written = [];
  const failed = [];
  for (const p of pairs) {
    try {
      const sub = await dir.getDirectoryHandle(pairFolderName(p), { create: true });
      for (const c of p.clips || []) {
        const wav = await store.audio(p.id, c.ear);
        if (!wav) continue;
        const fh = await sub.getFileHandle(c.file, { create: true });
        const w = await fh.createWritable();
        try { await w.write(wav); } finally { await w.close(); }
      }
      const fh = await sub.getFileHandle('pair.json', { create: true });
      const w = await fh.createWritable();
      try { await w.write(JSON.stringify(p, null, 2)); } finally { await w.close(); }
      written.push(p.id);
    } catch (err) { console.error('voice export', err); failed.push(p.id); }
  }
  return { written, failed };
}

// ---------------------------------------------------------------------------------------
// EXPORT FOR EUPHONIA'S TRAINING NOTEBOOK (2026-10-02; the page is voice_model.js)
// ---------------------------------------------------------------------------------------
//
// Google's Euphonia toolkit (github.com/google/project-euphonia-app, Apache-2.0) trains on what its app
// uploads to a Firebase bucket: numbered folders, each holding `recording.wav` and `phrase.txt` (from its
// README and notebook, read 2026-10-02 - private repo MIKE_LIST_20260930.md row 2.52). The notebook copies
// `gs://<bucket>/data/` down; a person running it on their own computer points that cell at the `data`
// folder written here instead.
//
//   <picked folder>/data/0/recording.wav     the pair's audio, 16 kHz mono 16-bit (the room's ear if two)
//                       /0/phrase.txt        what was MEANT (the phrase read, or what a reviewer typed)
//                       /1/...  up to N-1
//                   /nimrod-export.json      folder -> recording, written LAST, outside data/
//
// *** home voice training (2026-10-07): THE NUMBERS ARE 0..N-1, BARE, WITH NO GAPS. *** The first version wrote
// 001, 002, ... (padded, from 1) because the notebook's rule was "NOT KNOWN". The 2026-10-07 read (private repo
// docs/for_chat/euphonia_read_20261007.md, section 7) answered it: the notebook counts the folders, then opens
// `data/0`, `data/1`, ... with `str(i)` for i in range(count), and never checks a file exists. So a padded name,
// a start at 1, or ONE gap (a recording whose audio could not be read) crashes it. Hence: a number is handed out
// only when a sample has been written whole, and a sample that fails part-way has its half-written folder
// removed where the browser allows it (the next sample reuses the number and overwrites both files anyway).
// Still one level under data/, no trailing newline, and nimrod-export.json maps each folder back to its
// recording, so a bad sample can be found and deleted. web/tools/train_my_voice.py (the home training script)
// trains on the folders the index lists, so an older export's higher-numbered folders left in a re-used folder
// are ignored by it; Euphonia's own notebook would count them, so an EMPTY folder is still best for that.
// Only pairs with what was meant AND audio go in: a pair with no words is not a training sample. Nor a pair
// cut where the screen started talking (`overlap`) that nobody has listened to yet: its words may run past
// its audio (2026-10-04, screen_speech.js).
export const EUPHONIA_DATA = 'data';
export const EUPHONIA_AUDIO = 'recording.wav';
export const EUPHONIA_PHRASE = 'phrase.txt';
export const EUPHONIA_INDEX = 'nimrod-export.json';

/** The training samples among `pairs`, oldest first, numbered 0..N-1 (bare, no gaps: the notebook's own rule,
 * home voice training 2026-10-07). which: 'meant' (default) | 'prompted'. Pure. */
export function euphoniaSamples(pairs = [], { which = 'meant', ear = 'room' } = {}) {
  // subtitle learning: a CORRECTED line whose voice was not named as this person waits for a listen (withCorrection).
  const ok = (pairs || []).filter((p) => p && String(p.meant || '').trim() && (p.clips || []).length
    && (which !== 'prompted' || p.prompt) && !(p.overlap && !p.reviewed)
    && !(p.meantFrom === 'correction' && !p.reviewed));
  ok.sort((a, b) => ((Number(a.at) || 0) - (Number(b.at) || 0)) || String(a.id).localeCompare(String(b.id)));
  return ok.map((p, i) => {
    const clip = p.clips.find((c) => c.ear === ear) || p.clips[0];
    return { folder: String(i), pairId: p.id, ear: clip.ear, phrase: String(p.meant).trim(),
             at: p.at, prompt: p.prompt || null, ...(p.meantFrom === 'correction' ? { from: 'correction' } : {}) };
  });
}

async function writeFile(dir, name, data) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  try { await w.write(data); } finally { await w.close(); }
}

/**
 * Write `personId`'s training samples into `dir` (a folder somebody picked) in Euphonia's layout. Per sample
 * the audio first and phrase.txt second; the index last. The folders are numbered as they are WRITTEN (home voice
 * training, 2026-10-07), so one that fails leaves no gap: data/0..N-1 for the N written. An older export's
 * higher-numbered folders are not removed (the index says which are this export's).
 */
export async function exportEuphonia(dir, store, { personId, which = 'meant', ear = 'room' } = {}) {
  if (!dir) throw new Error('exportEuphonia: no folder');
  const samples = euphoniaSamples(await store.list({ personId }), { which, ear });
  const data = await dir.getDirectoryHandle(EUPHONIA_DATA, { create: true });
  const done = [];
  const failed = [];
  for (const s of samples) {
    const folder = String(done.length);
    let made = false;
    try {
      const wav = await store.audio(s.pairId, s.ear);
      if (!wav) throw new Error('the recording has no audio');
      const sub = await data.getDirectoryHandle(folder, { create: true });
      made = true;
      await writeFile(sub, EUPHONIA_AUDIO, wav);
      await writeFile(sub, EUPHONIA_PHRASE, s.phrase);
      done.push({ ...s, folder });
    } catch (err) {
      console.error('voice export (Euphonia)', err);
      failed.push(s.pairId);
      // Half written: take it away where the browser can, so a last folder with no phrase.txt is not left behind.
      if (made && typeof data.removeEntry === 'function') { try { await data.removeEntry(folder, { recursive: true }); } catch { /* the next sample overwrites it */ } }
    }
  }
  await writeFile(dir, EUPHONIA_INDEX, JSON.stringify({
    kind: 'nimrod-euphonia-export', v: 2,
    layout: `${EUPHONIA_DATA}/<number>/${EUPHONIA_AUDIO} + ${EUPHONIA_PHRASE}`,
    // v2 (2026-10-07): numbered 0..count-1, bare, with no gaps. v1 was 001.. (padded, from 1).
    numbering: '0..count-1', count: done.length,
    samples: done.map((s) => ({ folder: s.folder, pairId: s.pairId, ear: s.ear, at: s.at, phrase: s.phrase,
                                promptIndex: s.prompt ? s.prompt.index : null,
                                // subtitle learning: a sample whose words came from a subtitle correction.
                                ...(s.from ? { from: s.from } : {}) })),
    failed,
  }, null, 2));
  return { written: done.map((s) => s.pairId), failed, samples: done };
}
