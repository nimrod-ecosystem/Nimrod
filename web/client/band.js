// band.js - A BAND THAT GOES ON PLAYING, WHOSE PARTS COME, GO, AND CHANGE WHILE IT DOES (row 2.880). Mike, 2026-12-28: *"we just need a way
// to wire any signal into audio manipulation"*, *"it plays this stem, this MIDI idea with that synthesizer, and then these parameters on it
// are adjusted because of these factors in the world"*.
//
// IT DOES NOT KNOW WHAT IT IS ANSWERING TO. It has calls (a part's level, phrase, or instrument; how open and how fast it is; a phrase
// once, now), and whoever holds it decides when. modules/band.js makes those calls out of settings and messages, which the site's own
// rules (automation.js) and buttons already know how to work: there is no second kind of wiring.
//
//   const band = createBand({ audio, audioId });
//   band.part('bells', { phrase: 'box', sound: 'spoon', level: 0.5 });
//   band.play(); band.open(0.4); band.tempo(90); band.cue({ phrase: 'question', sound: 'bell', at: 'bar' });
//
// AND WHAT IT IS PLAYING IS TOLD, for anything outside that wants to follow it (music_out.js: MIDI, wires, lights): on('note', fn) is given each
// note as it is handed over, up to AHEAD_S before it sounds, with `wait`, how many seconds that is. { cut: true } ends early what was told.
//
// WHY NOT live_song.js: a song has a beginning, an end, and notes to press; this goes round, each phrase at its own length, until it is
// stopped. The sounds, the kit, the way through to the speaker, and the pretend sound card for a suite are live_song.js's and game_tones.js's.
//
// NUMBERS, ARGUED:
//   AHEAD_S 0.25, looked at every 100 ms: a page can be busy for two looks and nothing is late. 1.5 s while the page is hidden, where a
//     browser looks once a second. FOR more: safer. AGAINST: a change of phrase is heard that much later.
//   FADE_MS 1500: a part comes in over a second and a half, so nothing jumps out at anybody. A game can ask for less.
//   WHAT DOES NOT FIT IS LEFT OUT (music_schema.js `fits`: another count to the bar, or other chords): `anyway: true` plays it all the same.
//     The key is no reason: every phrase is moved into the one the band is in. FOR: a message from anywhere cannot make it sound wrong.
//     AGAINST: somebody may want the clash, hence `anyway`.
//   A new phrase waits for the next bar, so it does not cut the old one in half.
//
// AND LOOPS (row 2.876, the Clips panel): `loop()` is a phrase that starts and stops when it is told, as many as LOOPS_MAX at once, each with
// a handle of its own. The six places are for music that is arranged; a loop is for a button. Same clock, same sounds, same way out.
//   A phrase with chords joins where the others are by then, so the chords agree. Any other starts from its own beginning. `step` says which.
//
// AND A SONG LAID OUT AHEAD OF TIME (the Module Maker's songs). play({ from: 64 }) begins at beat 64, and loop({ phrase, at: 64, until: 96 })
// is there from beat 64 to beat 96, which can be told long before. Beats, not seconds, so a change of speed moves nothing out of place.
// Begun partway through one, its notes are where they would be by then, and a held note that is already down is played for what is left of it.
//   heardBeat() is the beat coming out of the speaker, for a line on the screen: beat() is ahead of the ear, most of all over Bluetooth.
//   speeds([{ beat, bpm }]) is every change of speed, told ahead, each on its own beat: the times are the ones midi_file.js msOf gives, so a song
//     here and the MIDI file made of it agree. tempo() is for a hand: from the next notes that are not handed over yet, and it ends the list.
//   SET_MAX 1024 may be told ahead: sixteen rows with a clip in each bar of a 64-bar song. They are counted apart from LOOPS_MAX, which is for the
//     ones a finger starts. FOR counting only what sounds: it is what a Pi feels. AGAINST, and it won: one refused halfway through a song is a
//     hole in it. One that waits makes no sound card part and costs one comparison a look, and what sounds is as many rows as the song has.
//   SONG_TEMPO goes to 240, where midi_song.js halves a faster file. It is asked for, createBand({ tempos: SONG_TEMPO }): TEMPO is the sliders of
//     two panels, and holds back a mood or a song's parts when they are hurried, so it stays.
//   REST_BEATS 0.25: less than a sixteenth note left of a held note is left out. It would be a blip.

import { createGameTones } from './game_tones.js';
import { MUSIC_GROUP, GAME_MUSIC_PRIORITY } from './audio_bus.js';
import { kitOf, voiceOf, openHz, wire, heardClock, WIDE } from './live_song.js';
import { VOICES, hitSamples } from './rhythm_tracks.js';
import { PHRASES, PLACES, COMMON, phraseBy } from './phrases.js';
import { fits, moveTo } from './music_schema.js';

export const AHEAD_S = 0.25;
export const AHEAD_HIDDEN_S = 1.5;
export const LOOK_MS = 100;
export const FADE_MS = 1500;
export const BAR = 4;                    // beats
export const TEMPO = Object.freeze({ min: 40, max: 160, usual: 76 });
export const SONG_TEMPO = Object.freeze({ ...TEMPO, max: 240 });
const LATE_S = 0.05;                     // a note later than this is left out: a late one is worse than none
const CUES_MAX = 8;                      // phrases played once, at the same time. More is a noise, and a stuck button should not pile them up

/** What a loop's own filter lets through: -1 is muffled, 0 is everything, 1 is thin, with the low notes gone. One knob for both, as DJs' mixers
 *  have it: the two are never wanted at once. PURE. */
export const toneHz = (x) => ({ low: openHz(1 + Math.min(0, x)), high: THIN_HZ[0] * (THIN_HZ[1] / THIN_HZ[0]) ** Math.max(0, x) });
const THIN_HZ = [20, 3000];              // under all hearing, up to where only the ring of a sound is left
const LOUD_DB = [-45, -8];               // from one soft bell ringing out to every part at once, measured here before the volume. A guess until it is listened to
const LOOPS_MAX = 16;                    // two for each of the Clips panel's columns, one ending while the next begins; or a song's parts (stems.js) and a dozen more
const SET_MAX = 1024;                    // loops with a beat of their own to begin at: see the top
const REST_BEATS = 0.25;
const TAIL_S = 4;                        // how long a loop's way out stays after it ends: longer than any instrument here rings on

const clamp = (v, lo, hi, d = lo) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const ready = new Map(Object.entries(VOICES).map(([k, v]) => [k, voiceOf(v)]));
const kit = kitOf((hit, rate) => hitSamples(hit, rate));
/** The built-in instruments by name. `instrumentFor`, where somebody's own can be looked up, is given to createBand in its place. */
export const builtIn = (name) => ready.get(name) || null;

export function createBand({ audio = null, audioId = 'band', volume = 0.5, tempos = TEMPO, fx = undefined, makeContext = undefined, instrumentFor = builtIn,
  every = (fn, ms) => { const t = setInterval(fn, ms); return () => clearInterval(t); },
  hidden = () => typeof document !== 'undefined' && document.hidden, now = () => performance.now() } = {}) {
  const parts = Object.fromEntries(PLACES.map((p) => [p, { phrase: PHRASES[p][0], next: null, sound: null, level: 0, quietFrom: 0 }]));
  const cues = new Set();                // { phrase, sound, level, from }: played once
  const loops = new Set();               // { phrase, sound, level, from, base, until, out }: see loop()
  let tails = [];                        // { node, t }: the way out of a loop that is over, until it has rung out
  const live = new Set();                // { h, until, of, held }
  const insts = new Map();               // name -> the instrument, looked up once: one looked up for each note would forget what it is sounding
  const told = { state: new Set(), bar: new Set(), loop: new Set(), note: new Set() };
  let w = null, ac = null, stopLook = null;
  let wants = false, running = false, dead = false;
  let bpm = TEMPO.usual, door = 1, key = 0;
  let speeds = null;                     // [{ beat, bpm }] in order, when they are told ahead
  let at = 0;                            // the beat it stands at while it is not running, and began at while it is
  let exact = false;                     // `at` was asked for: it is not moved back to the bar
  const hears = heardClock(now); let shown = 0;
  let anchors = [], sent = 0, bar = -1, late = 0;
  let ear = null, heard = null;

  const tell = (what, x) => { for (const fn of [...told[what]]) { try { fn(x); } catch (err) { console.error('band', err); } } };
  const speaker = createGameTones({ audio, audioId, channel: 'media', tier: 'media', group: MUSIC_GROUP, groupPriority: GAME_MUSIC_PRIORITY,
    volume, ...(fx === undefined ? {} : { fx }), ...(makeContext ? { makeContext } : {}),
    onLevel: (level) => { if (level === 0) halt(); else if (wants && !running) go(); } });

  const beatAt = (t) => { let a = anchors[0]; for (const b of anchors) { if (b.t > t) break; a = b; } return a.beat + (t - a.t) / a.per; };
  const timeOf = (beat) => { let a = anchors[0]; for (const b of anchors) { if (b.beat > beat) break; a = b; } return a.t + (beat - a.beat) * a.per; };
  const per = () => anchors[anchors.length - 1].per;
  const bpmAt = (beat) => { let v = speeds[0].bpm; for (const s of speeds) { if (s.beat > beat) break; v = s.bpm; } return v; };
  // The clock from this beat, which is at `t`, on: one speed, or every one that is told ahead.
  function clockFrom(beat, t) {
    let a = { beat, t, per: 60 / (speeds ? bpmAt(beat) : bpm) }; anchors.push(a);
    for (const s of speeds || []) if (s.beat > beat) { a = { beat: s.beat, t: a.t + (s.beat - a.beat) * a.per, per: 60 / s.bpm }; anchors.push(a); }
  }
  const echoTo = (t) => w.echo.delayTime.setTargetAtTime(Math.min(4, (60 / bpm) * 1.5), t, 0.3);
  // Another speed, from the first note that is not handed over yet.
  function respeed() {
    const beat = beatAt(sent);
    anchors = anchors.filter((a) => a.t < sent); clockFrom(beat, sent); echoTo(sent);
    // Faster: a loop's end comes sooner than the note that was to last until it.
    for (const l of loops) if (l.until < Infinity && l.joined && cutTo(l)) tell('note', { id: l.name, cut: true, wait: Math.max(0, timeOf(l.until) - ac.currentTime) });
  }
  const nextBar = () => Math.ceil(beatAt(sent) / BAR - 1e-6) * BAR;
  const isBeat = (x) => typeof x === 'number' && Number.isFinite(x);
  const beatFor = (when) => (isBeat(when) ? Math.max(when, beatAt(sent)) : when === 'now' ? beatAt(sent) : when === 'beat' ? Math.ceil(beatAt(sent) - 1e-6) : nextBar());

  function graph() {
    const n = speaker.node();
    if (!n) return null;
    if (w && ac === n.ac) return w;
    ac = n.ac;
    w = wire(ac, n.out, [...PLACES, 'cue'], ['bells', 'call', 'cue']);
    for (const p of PLACES) w.parts[p].gain.value = parts[p].level;
    w.door.frequency.value = openHz(door);
    ear = null;
    try { ear = ac.createAnalyser(); ear.fftSize = 2048; w.all.connect(ear); } catch { ear = null; }        // for loud(); nothing is heard through it
    return w;
  }
  function sounder(name) {
    if (!name) return null;
    if (typeof name === 'object') return typeof name.play === 'function' ? name : null;
    if (!insts.has(name)) {
      let made = null;
      try { made = instrumentFor(name); } catch (err) { console.error('band: an instrument', err); }
      insts.set(name, made || builtIn(name));
    }
    return insts.get(name);
  }
  function hand(n, phrase, sound, to, level, beat, of = null, id = 'cue') {
    const when = timeOf(beat);
    if (when < ac.currentTime - LATE_S) { late += 1; return; }
    const beats = n.long != null && of && beat + n.long > of.until ? of.until - beat : n.long;       // a loop's last note ends with it
    const t = Math.max(when, ac.currentTime), long = beats == null ? null : beat < anchors[anchors.length - 1].beat ? timeOf(beat + beats) - when : beats * per();      // across a change of speed: to where it ends
    const midi = n.hit ? null : n.midi + moveTo(phrase, { key, mode: COMMON.mode });
    if (told.note.size) tell('note', { id, hit: n.hit || null, midi, level: n.level * level * (of ? of.level : parts[id] ? parts[id].level : 1), long, wait: t - ac.currentTime });
    try {
      // Somebody's own kit plays the hits it has; the built-in one plays the rest.
      const own = n.hit && typeof sound === 'string' && sound.startsWith('kit:') ? sounder(sound) : null;
      const h = n.hit ? own?.play(ac, to, { hit: n.hit, at: t, level: n.level * level, long }) || kit.play(ac, to, { hit: n.hit, at: t, level: n.level * level, long })
        : (sounder(sound) || sounder(phrase.sound) || builtIn('bell')).play(ac, to, { midi, at: t, long, level: n.level * level, up: long > 2 ? 0.3 : 0.004 });
      live.add({ h, until: t + (long || 1) + 1, of, held: !n.hit });
    } catch (err) { console.error('band: a note', err); }
  }
  // Every note of `phrase` between two beats, its first beat at `from`, round and round or once.
  function between(phrase, from, a, b, once, fn) {
    const first = Math.max(0, Math.floor((a - from) / phrase.beats));
    for (let k = first; from + k * phrase.beats < b && !(once && k > 0); k += 1) {
      for (const n of phrase.notes) { const beat = from + k * phrase.beats + n.at; if (beat >= a && beat < b) fn(n, beat); }
    }
  }
  // The held notes of a loop that began before `beat` and are not over: for one that is come upon partway.
  function already(l, beat) {
    const p = l.phrase, long = Math.max(0, ...p.notes.map((n) => (n.hit ? 0 : n.long || 0)));
    between(p, l.base, Math.max(l.from, beat - long), beat, false, (n, b) => {
      const left = n.hit || n.long == null ? 0 : b + n.long - beat;
      if (left >= REST_BEATS) hand({ ...n, long: left }, p, l.sound, outOf(l), 1, beat, l, l.name);
    });
  }
  // A loop's held notes that were handed over to end later than the loop now does. True: there were some.
  function cutTo(l) {
    const end = timeOf(l.until); let any = false;
    for (const n of live) if (n.of === l && n.held && n.until - 1 > end + 0.001) { any = true; n.until = end + 1; try { n.h?.stop?.(end); } catch { /* already over */ } }
    return any;
  }
  function outOf(l) {
    if (l.out && l.ac === ac) return l.out;
    l.ac = ac; l.out = ac.createGain(); l.out.gain.value = l.level;
    if (l.tone === null) l.out.connect(w.door);
    else {                                                 // a filter of its own: both halves are always there, so turning it does not click
      l.low = ac.createBiquadFilter(); l.low.type = 'lowpass'; l.high = ac.createBiquadFilter(); l.high.type = 'highpass';
      l.low.frequency.value = toneHz(l.tone).low; l.high.frequency.value = toneHz(l.tone).high;
      l.out.connect(l.low); l.low.connect(l.high); l.high.connect(w.door);
    }
    if (l.phrase.role === 'bells' || l.phrase.role === 'call') l.out.connect(w.echo);       // as those places are
    return l.out;
  }
  function over(l, t) { loops.delete(l); if (l.out) for (const node of [l.out, l.low, l.high]) if (node) tails.push({ node, t: t + TAIL_S }); tell('loop', l); }
  function sweep(t) { tails = tails.filter((x) => { if (x.t > t) return true; try { x.node.disconnect(); } catch { /* gone */ } return false; }); }
  function look() {
    if (!running) return;
    const t = ac.currentTime, was = sent;
    sent = Math.max(sent, t + (hidden() ? AHEAD_HIDDEN_S : AHEAD_S));
    if (sent > was) {
      const a = beatAt(was), b = beatAt(sent);
      for (const name of PLACES) {
        const p = parts[name];
        const swap = p.next && p.next.from < b ? Math.max(a, p.next.from) : null;
        // A part nobody can hear is not made, once it has faded: it costs nothing to have six and use two.
        const heard = p.level > 0 || t < p.quietFrom;
        const play = (from, to) => { if (heard && to > from) between(p.phrase, 0, from, to, false, (n, beat) => hand(n, p.phrase, p.sound, w.parts[name], 1, beat, null, name)); };
        play(a, swap ?? b);
        if (swap !== null) { p.phrase = p.next.phrase; p.next = null; play(swap, b); }
      }
      for (const c of cues) {
        between(c.phrase, c.from, a, b, true, (n, beat) => hand(n, c.phrase, c.sound, w.parts.cue, c.level, beat));
        if (c.from + c.phrase.beats <= b) cues.delete(c);
      }
      // One turned all the way down is not made, once it has faded, as with the parts.
      for (const l of loops) {
        const from = Math.max(a, l.from), to = Math.min(b, l.until), first = !l.joined && to > from;
        if (first) l.joined = true;
        if (to <= from || !(l.level > 0 || t < l.quietFrom)) continue;
        if (first && l.set && from > l.from) already(l, from);
        between(l.phrase, l.base, from, to, false, (n, beat) => hand(n, l.phrase, l.sound, outOf(l), 1, beat, l, l.name));
      }
    }
    const here = beatAt(t);
    for (const l of loops) { if (here >= l.until) over(l, t); else if (!l.begun && here >= l.from) { l.begun = true; tell('loop', l); } }
    if (tails.length) sweep(t);
    for (const n of live) if (n.until < t) live.delete(n);
    while (anchors.length > 1 && anchors[1].t < t - 1) anchors.shift();
    if (speeds) { const v = bpmAt(Math.max(at, here)); if (v !== bpm) { bpm = v; echoTo(t); } }
    const now = Math.floor(beatAt(t) / BAR);
    if (now > bar) { bar = now; tell('bar', bar); }
  }
  function go() {
    if (dead || running || !graph()) return false;
    try { Promise.resolve(ac.resume?.()).catch(() => {}); } catch { /* it was never asleep */ }
    const t = ac.currentTime + 0.1;                         // a tenth of a second to get the first notes ready
    if (!exact) at = Math.floor(at / BAR) * BAR;            // it takes up again from the start of a bar
    exact = false; shown = at; hears.fresh();
    for (const l of loops) l.joined = false;
    if (speeds) bpm = bpmAt(at);
    anchors = []; clockFrom(at, t); sent = t; bar = Math.ceil(at / BAR) - 1; running = true;
    w.echo.delayTime.value = Math.min(4, (60 / bpm) * 1.5);
    w.all.gain.cancelScheduledValues(ac.currentTime); w.all.gain.setTargetAtTime(1 / WIDE, ac.currentTime, 0.02);
    stopLook = every(look, LOOK_MS);
    look(); tell('state', api.state());
    return true;
  }
  function halt(jump = false) {              // a jump: gone sooner, as what comes next is a tenth of a second away
    if (!running) return;
    const t = ac.currentTime;
    at = Math.max(0, beatAt(t)); running = false;
    stopLook?.(); stopLook = null; cues.clear();
    w.all.gain.cancelScheduledValues(t); w.all.gain.setTargetAtTime(0, t, 0.1);       // a third of a second to be gone in
    for (const n of live) { try { n.h?.stop?.(t + (jump ? 0.05 : 0.4)); } catch { /* already over */ } }
    live.clear(); tell('note', { id: null, cut: true, wait: 0 }); if (!jump) tell('state', api.state());
  }

  const api = {
    /**
     * Starts it, or waits its turn at the speaker. False: there is no sound to be had here. `from`: the beat to begin at, 0 the first.
     * Loops made before it are there when it begins. WHILE IT PLAYS, OR WAITS TO, play({ from }) IS A JUMP: every loop is over, as with
     * stop(), so make again, after it, the ones the song still has to play. play() alone changes nothing then.
     */
    play({ from = null } = {}) {
      if (dead) return false;
      if (isBeat(from)) {
        if (wants) {
          const t = ac ? ac.currentTime : 0;
          for (const l of [...loops]) { l.out?.gain.setTargetAtTime(0, t, 0.02); over(l, t); }
          halt(true);
        }
        at = Math.max(0, from); exact = true;
      }
      wants = true; speaker.setActive(true);
      if (running) return true;
      if (speaker.level() === 0) { tell('state', api.state()); return true; }
      if (go()) return true;
      wants = false; speaker.setActive(false);
      return false;
    },
    stop() { const was = wants; wants = false; for (const l of [...loops]) over(l, ac ? ac.currentTime : 0); halt(); at = 0; exact = false; speaker.setActive(false); if (was) tell('state', api.state()); },
    /** Change a part, any of: its phrase (from the next bar), its instrument (from the next note), its level 0 to 1 (over `ms`). */
    part(name, { phrase, sound, level, ms = FADE_MS, anyway = false } = {}) {
      const p = parts[name];
      if (!p) return false;
      const ph = phrase == null ? null : phraseBy(phrase);
      if (ph && !anyway && !fits(ph, COMMON).ok) return false;
      if (ph && ph !== (p.next?.phrase || p.phrase)) { if (running) p.next = { phrase: ph, from: nextBar() }; else { p.phrase = ph; p.next = null; } }
      if (sound !== undefined && sound !== p.sound) {
        const old = p.sound; p.sound = sound;
        if (old && !PLACES.some((x) => parts[x].sound === old)) { try { sounder(old)?.quiet?.(); } catch { /* it had nothing sounding */ } insts.delete(old); }
      }
      if (level !== undefined) {
        const l = clamp(level, 0, 1, p.level);
        if (l !== p.level) {
          p.level = l;
          if (w) { w.parts[name].gain.setTargetAtTime(l, ac.currentTime, Math.max(1, ms) / 3000); p.quietFrom = ac.currentTime + ms / 1000; }
        }
      }
      return true;
    },
    /** A phrase once, over the rest: `at` the next 'bar' (usual), the next 'beat', or 'now'. False while it is not playing. */
    cue({ phrase, sound = null, level = 1, at: when = 'bar', anyway = false } = {}) {
      const ph = phraseBy(phrase);
      if (!running || !ph || cues.size >= CUES_MAX || (!anyway && !fits(ph, COMMON).ok)) return false;
      const b = beatAt(sent);
      cues.add({ phrase: ph, sound, level: clamp(level, 0, 1, 1), from: when === 'now' ? b : when === 'beat' ? Math.ceil(b - 1e-6) : nextBar() });
      return true;
    },
    /**
     * A phrase round and round until it is told to stop (or `once`), starting at the next 'bar' (usual), the next 'beat', or 'now'. One made
     * before play() starts with it. -> null, or its handle:
     *   state()      'waiting' for its moment, 'playing', 'ending', or 'over'
     *   stop(when)   at the next 'bar', 'beat', or 'now', or at a beat by its number. One that has not begun is taken back
     *   level(x, ms), phrase(p), sound(name)   louder or quieter; other notes, or another instrument, from here on
     *   tone(x, ms)  its own filter, for one made with `tone`: see toneHz
     *
     * SET AHEAD: `at` a number is the beat it begins at, and `until` the beat it ends before. It goes round from `at`, whatever its chords
     * (`step: true`: from beat 0, as the arranged places do), or from `base`, the beat its clip would have begun at, for one cut in two. Told late, it comes in now, where it would be by now. null when it is all
     * gone by already. Give each a name of its own if anything follows the notes (music_out.js, midi_out.js): a cut is told by name.
     */
    loop({ phrase, sound = null, level = 1, at: when = 'bar', step = null, once = false, tone = null, anyway = false, name = null, until = null, base = null } = {}) {
      const ph = phraseBy(phrase), set = isBeat(when);
      if (dead || !ph || [...loops].filter((x) => x.set === set).length >= (set ? SET_MAX : LOOPS_MAX) || (!anyway && !fits(ph, COMMON).ok)) return null;
      const from = set ? Math.max(0, when) : running ? beatFor(when) : Math.floor(at / BAR) * BAR;
      const end = Math.min(once ? from + ph.beats : Infinity, isBeat(until) ? until : Infinity), here = running ? Math.max(at, beatAt(ac.currentTime + 0.01)) : 0;
      if (end <= from || end <= here) return null;
      const own = !(step ?? (!set && !!ph.chords));        // round from its own beginning, or from the band's
      const l = { name: name || ph.id, phrase: ph, sound, level: clamp(level, 0, 1, 1), from, base: set && isBeat(base) ? base : own ? from : 0, until: end, once, set, begun: false, joined: false, ending: false, out: null, ac: null, low: null, high: null, tone: tone === null ? null : clamp(tone, -1, 1, 0), quietFrom: 0 };
      loops.add(l);
      if (running && when === 'now') {                     // a finger is waiting: what the last look has already gone past is handed over here
        l.from = beatAt(ac.currentTime + 0.01); if (own) l.base = l.from; if (once) l.until = l.from + ph.beats; l.joined = true;
        between(ph, l.base, l.from, Math.min(beatAt(sent), l.until), false, (n, beat) => hand(n, ph, sound, outOf(l), 1, beat, l, l.name));
      } else if (running && set && from < beatAt(sent)) {   // so is one that should have begun by the last look
        const a = Math.max(from, here); l.joined = true;
        if (l.level > 0) { if (a > from) already(l, a); between(ph, l.base, a, Math.min(beatAt(sent), l.until), false, (n, beat) => hand(n, ph, sound, outOf(l), 1, beat, l, l.name)); }
      }
      return {
        state: () => (!loops.has(l) ? 'over' : !l.begun ? 'waiting' : l.ending ? 'ending' : 'playing'),
        stop(how = 'bar') {
          if (!loops.has(l)) return;
          const t = running ? ac.currentTime : 0, u = running && how !== 'now' && !(isBeat(how) && how <= beatAt(t)) ? beatFor(how) : -1;
          if (!running || (!l.begun && l.from >= u)) l.until = -1; else l.until = Math.min(l.until, u);
          l.once = false; l.ending = true;
          if (l.until < 0) {                               // now: its way out closes in a moment, without a click
            if (l.out && running) l.out.gain.setTargetAtTime(0, t, 0.02);
            for (const n of live) if (n.of === l) { try { n.h?.stop?.(t + 0.1); } catch { /* already over */ } }
            if (running) tell('note', { id: l.name, cut: true, wait: 0 });
            over(l, t);
          } else {
            const end = timeOf(l.until);                   // a hit rings on; a held note that was already handed over is cut to fit
            cutTo(l);
            tell('note', { id: l.name, cut: true, wait: Math.max(0, end - t) });
            tell('loop', l);
          }
        },
        level(x, ms = 60) {
          const v = clamp(x, 0, 1, l.level); if (v === l.level) return;
          if (w && running) outOf(l);                      // made before it is wanted, so it fades in and does not jump
          l.level = v; if (l.out && w) { l.out.gain.setTargetAtTime(v, ac.currentTime, Math.max(1, ms) / 3000); l.quietFrom = ac.currentTime + ms / 1000; }
        },
        tone(x, ms = 60) {
          if (l.tone === null) return; l.tone = clamp(x, -1, 1, l.tone);
          if (l.low && w) { const f = toneHz(l.tone), s = Math.max(1, ms) / 3000; l.low.frequency.setTargetAtTime(f.low, ac.currentTime, s); l.high.frequency.setTargetAtTime(f.high, ac.currentTime, s); }
        },
        sound(name) { l.sound = name; },
        phrase(p) { const next = phraseBy(p); if (!next) return false; l.phrase = next; return true; },
      };
    },
    tempo(x) {
      const n = clamp(x, tempos.min, tempos.max, bpm);
      if (n === bpm && !speeds) return bpm;
      bpm = n; speeds = null;
      if (running) respeed();
      return bpm;
    },
    /**
     * Every change of speed, told ahead: [{ beat, bpm }], each from its beat until the next; before the first, the first. Before play() or
     * while it plays, and kept through stop() and a jump. null, or tempo(): no list, on at the speed it has. False: nothing in it is a speed.
     */
    speeds(list) {
      if (list === null) { if (speeds) api.tempo(bpm); return true; }
      const good = (Array.isArray(list) ? list : []).filter((s) => isBeat(s?.beat) && s.beat >= 0 && isBeat(s.bpm) && s.bpm > 0).sort((a, b) => a.beat - b.beat)
        .map((s) => ({ beat: s.beat, bpm: clamp(s.bpm, tempos.min, tempos.max) }));
      if (!good.length) return false;
      speeds = good.filter((s, i) => s.beat !== good[i + 1]?.beat);         // two at one beat: the later in the list
      if (running) respeed(); else bpm = bpmAt(at);
      return true;
    },
    /** 0 muffled to 1 everything. */
    open(x, ms = FADE_MS) { const n = clamp(x, 0, 1, door); if (n === door) return; door = n; if (w) w.door.frequency.setTargetAtTime(openHz(door), ac.currentTime, Math.max(1, ms) / 3000); },
    /** Its home note, 0 C to 11 B. */
    key(k) { key = Math.round(clamp(k, 0, 11, key)); },
    volume: (v) => speaker.setVolume(v),
    setSink(id) { const again = running; halt(); speaker.setSink(id); w?.off(); w = null; ac = null; if (again) go(); },
    on(what, fn) { told[what]?.add(fn); return () => told[what]?.delete(fn); },
    /** Would this go with what it is playing? As music_schema.js says it. */
    fits: (phrase) => { const ph = phraseBy(phrase); return ph ? fits(ph, { ...COMMON, key, tempo: bpm }) : { ok: false, sure: true, move: 0, why: ['no such phrase'] }; },
    /** How loud it is now, 0 to 1, before the volume, or null when that cannot be told. By the ear's own measure (decibels): LOUD_DB[0] is 0. */
    loud() {
      if (!running || !ear) return running ? null : 0;
      heard ||= new Float32Array(ear.fftSize); ear.getFloatTimeDomainData(heard);
      let sum = 0; for (const v of heard) sum += v * v;
      const db = 20 * Math.log10(Math.sqrt(sum / heard.length) * WIDE + 1e-9);
      return clamp((db - LOUD_DB[0]) / (LOUD_DB[1] - LOUD_DB[0]), 0, 1);
    },
    beat: () => (running ? Math.max(at, beatAt(ac.currentTime)) : at),
    /** The beat being HEARD now, for a line on the screen: ask in each frame. It holds still at the beginning until there is sound, and does not step back. */
    heardBeat() { if (!running) return at; shown = Math.max(shown, beatAt(hears(ac))); return shown; },
    state: () => ({ playing: running, waiting: wants && !running, tempo: bpm, open: door, key, late, cues: cues.size, loops: loops.size,
      parts: Object.fromEntries(PLACES.map((p) => [p, { phrase: (parts[p].next?.phrase || parts[p].phrase).id, sound: parts[p].sound, level: parts[p].level }])) }),
    destroy() {
      if (dead) return;
      api.stop(); dead = true;
      for (const s of insts.values()) { try { s?.quiet?.(); } catch { /* fine */ } }
      insts.clear();
      w?.off(); w = null; speaker.destroy(); told.state.clear(); told.bar.clear(); told.loop.clear(); told.note.clear();
    },
  };
  return api;
}
