// moods.js - MOODS, AS PLAIN DATA, AND THE CLOSEST ONE TO WHAT SOMEBODY TYPED (row 2.876). Mike, 2026-12-29: *"you just like type in a mood, be like,
// okay, sad. And then it starts from there"*.
//
// A MOOD: { id, name, words, tempo, open, mode, chords, parts }. `chords` are written as musicians write them (I, vi, bVII), one to a bar, and each
// part says how it is written (LINES below), on which sound, and how loud. The notes are made from those, so a new mood is one row here and no
// new notes. band.js plays them; mood_music.js is the one player for the page.
//
// ONE FAMILY OF NOTES: each major mood is in C and each minor one in A minor, which share their seven notes. FOR a key for each: more
// variety. AGAINST, and it decides it: going from one mood to another would clash for a moment every time. Moving the lot is one setting (band.key).
//
// WHAT WAS TYPED is matched against `words`, by a list and not by an AI: it works with no account and no network, and one switch can pick from the same
// list. A word that is not known is said to be not known. `slow`, `faster`, and the like are kept as a wish about the speed.
//
// NOTHING LOW AND HELD in any of them: the bass parts are plucked or struck. A steady hum was asked to be taken out of games.
//
// The moods were written by an AI (ai_written) and nobody has listened to them yet.

import { normalizePhrase } from './phrases.js';

const m = (id, name, tempo, open, mode, chords, parts, words) => Object.freeze({ id, name, tempo, open, mode, chords: Object.freeze(chords.split(' ')), parts: Object.freeze(parts), words: Object.freeze(words.split(', ')) });
const p = (line, sound, level) => Object.freeze({ line, sound, level });

export const MOODS = Object.freeze([
  m('happy', 'Happy', 112, 1, 'major', 'I V vi IV', { chords: p('offbeats', 'ready:epiano', 0.4), bass: p('walk', 'ready:pluck', 0.6), keys: p('ripple', 'ready:marimba', 0.4), beat: p('light', null, 0.4), call: p('tune', 'ready:flute', 0.45) },
    'happy, glad, joy, joyful, cheerful, cheer, cheer me up, good, great, sunny, smile, bright, upbeat, delighted, birthday, celebrate, party'),
  m('sad', 'Sad', 58, 0.6, 'minor', 'i VI III VII', { chords: p('held', 'ready:strings', 0.5), bass: p('roots', 'ready:cello', 0.35), keys: p('drops', 'ready:keys', 0.5), call: p('tune', 'ready:cello', 0.4) },
    'sad, unhappy, down, blue, cry, crying, tears, heartbroken, grief, grieving, sorrow, gloomy, miserable, melancholy, depressed, upset, hurt'),
  m('calm', 'Calm', 64, 0.75, 'major', 'I IV I V', { chords: p('held', 'pad', 0.5), bass: p('roots', 'ready:pluck', 0.35), keys: p('ripple', 'ready:kalimba', 0.35) },
    'calm, slow, relax, relaxed, relaxing, peace, peaceful, quiet, gentle, soft, soothing, chill, easy, rest, breathe, meditate, meditation, still, stressed, anxious, nervous, worried'),
  m('sleepy', 'Sleepy', 48, 0.45, 'major', 'I vi IV I', { chords: p('held', 'pad', 0.45), bells: p('drops', 'ready:musicbox', 0.4) },
    'sleepy, sleep, tired, bedtime, night, goodnight, good night, lullaby, drowsy, nap, bed, exhausted'),
  m('dreamy', 'Dreamy', 70, 0.8, 'major', 'IV I vi V', { chords: p('held', 'ready:choir', 0.4), keys: p('ripple', 'ready:vibes', 0.4), bells: p('drops', 'ready:bell', 0.35) },
    'dreamy, dream, daydream, floating, clouds, cloudy, magic, magical, wonder, space, stars, underwater'),
  m('playful', 'Playful', 118, 0.95, 'major', 'I ii V I', { chords: p('offbeats', 'ready:accordion', 0.35), bass: p('walk', 'ready:marimba', 0.55), beat: p('junk', null, 0.45), call: p('tune', 'ready:pluck', 0.45) },
    'playful, silly, funny, fun, goofy, bouncy, cheeky, circus, cartoon, mischievous, joke, laugh, games'),
  m('excited', 'Excited', 136, 1, 'major', 'I IV vi V', { chords: p('pulse', 'ready:keys', 0.4), bass: p('eighths', 'ready:pluck', 0.55), keys: p('ripple', 'ready:lead', 0.25), beat: p('drive', null, 0.5), call: p('tune', 'ready:brass', 0.35) },
    'excited, energetic, energy, dance, dancing, exercise, workout, run, running, fast, pumped, hyper, lively, wake up, awake'),
  m('brave', 'Brave', 96, 0.95, 'major', 'I bVII IV I', { chords: p('pulse', 'ready:strings', 0.45), bass: p('roots', 'ready:cello', 0.4), beat: p('march', null, 0.45), call: p('tune', 'ready:brass', 0.45) },
    'brave, grand, epic, hero, heroic, proud, strong, triumphant, victory, adventure, adventurous, bold, courage, confident, powerful, determined'),
  m('loving', 'Loving', 72, 0.75, 'major', 'I iii IV V', { chords: p('held', 'ready:strings', 0.4), bass: p('roots', 'ready:pluck', 0.4), keys: p('ripple', 'ready:keys', 0.4), call: p('tune', 'ready:flute', 0.35) },
    'loving, love, romantic, romance, warm, cozy, cosy, tender, sweet, kind, thankful, grateful, hug, home'),
  m('lonely', 'Lonely', 60, 0.65, 'minor', 'i iv VI v', { chords: p('held', 'pad', 0.35), keys: p('drops', 'ready:epiano', 0.5), call: p('tune', 'ready:harpsichord', 0.25) },
    'lonely, alone, lonesome, empty, missing, homesick, lost, rain, rainy, raining, nostalgic, wistful, thoughtful, bored'),
  m('mysterious', 'Mysterious', 78, 0.65, 'minor', 'i VII VI VII', { chords: p('held', 'ready:choir', 0.3), bass: p('walk', 'ready:pluck', 0.45), keys: p('drops', 'ready:vibes', 0.45), bells: p('ripple', 'ready:kalimba', 0.2) },
    'mysterious, mystery, curious, detective, sneaky, sneaking, secret, puzzle, puzzled, strange, weird, foggy, exploring'),
  m('spooky', 'Spooky', 74, 0.6, 'minor', 'i VI iv V', { chords: p('held', 'ready:organ', 0.25), bass: p('walk', 'ready:cello', 0.4), bells: p('drops', 'ready:musicbox', 0.45), call: p('tune', 'ready:choir', 0.35) },
    'spooky, scary, scared, creepy, haunted, ghost, halloween, monster, afraid, dark, eerie, witch'),
  m('tense', 'Tense', 122, 0.75, 'minor', 'i i VI V', { chords: p('pulse', 'ready:strings', 0.35), bass: p('eighths', 'ready:pluck', 0.55), beat: p('junk', null, 0.45), bells: p('drops', 'ready:vibes', 0.3) },
    'tense, suspense, chase, danger, dangerous, urgent, hurry, storm, stormy, battle, fight'),
  m('angry', 'Angry', 132, 0.9, 'minor', 'i VII VI V', { chords: p('pulse', 'ready:organ', 0.35), bass: p('eighths', 'ready:pluck', 0.6), beat: p('drive', null, 0.55), call: p('tune', 'ready:lead', 0.3) },
    'angry, mad, furious, rage, frustrated, annoyed, grumpy, loud, fierce'),
  m('focused', 'Focused', 84, 0.7, 'major', 'vi IV I V', { chords: p('held', 'ready:epiano', 0.4), bass: p('roots', 'ready:pluck', 0.45), keys: p('ripple', 'ready:kalimba', 0.25), beat: p('light', null, 0.25) },
    'focused, focus, study, studying, work, working, concentrate, concentration, reading, think, thinking, homework, busy'),
]);

/* ---------- from chords to notes ---------- */
const STEPS = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 }, MINOR_STEPS = { I: 0, II: 2, III: 3, IV: 5, V: 7, VI: 8, VII: 10 };
const HOME = { major: 60, minor: 57 }, SCALE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
/** A chord's three notes, its root between C3 and B3. A capital is a major chord and a small letter a minor one. PURE. */
export function chordNotes(name, mode = 'major') {
  const [, flat, numeral] = /^(b?)([IViv]+)$/.exec(name) || []; const up = numeral?.toUpperCase();
  if (!(up in STEPS)) return null;
  const root = 48 + ((HOME[mode] + (mode === 'minor' ? MINOR_STEPS : STEPS)[up] - (flat ? 1 : 0)) % 12);
  return [root, root + (numeral === up ? 4 : 3), root + 7];
}
const n = (at, long, midi, level = 0.8) => ({ at, long, midi, level });
const bars = (cs, fn) => cs.flatMap((c, i) => fn(c, i * 4, i));
/** A few numbers from 0 to 1 that are the same each time for the same words, so a mood has a tune of its own. */
function dice(seed) { let a = 7; for (const ch of seed) a = (a * 31 + ch.charCodeAt(0)) >>> 0; return () => { a = (Math.imul(a ^ (a >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return a / 4294967296; }; }
const RHYTHMS = [[[0, 1.5], [1.5, 0.5], [2, 2]], [[0, 1], [1, 1], [2, 1.5]], [[0, 2], [2, 1], [3, 1]], [[0.5, 0.5], [1, 1], [2, 1.5], [3.5, 0.5]]];

/** How a part is written: (each bar's chord, the mood) -> notes. */
const LINES = Object.freeze({
  // Each note of the chord goes to the nearest one in the next, so the chords slide and do not jump.
  held: (cs) => { let was = [52, 55, 60]; return bars(cs, (c, at) => { was = was.map((w) => c.flatMap((x) => [x - 12, x, x + 12]).reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a))); return [...new Set([...was, c[0] + 12])].map((x) => n(at, 3.9, x, 0.7)); }); },
  pulse: (cs) => bars(cs, (c, at) => [0, 2].flatMap((b) => c.map((x) => n(at + b, 1.7, x + 12, b ? 0.6 : 0.8)))),
  offbeats: (cs) => bars(cs, (c, at) => [1, 3].flatMap((b) => c.map((x) => n(at + b, 0.4, x + 12, 0.7)))),
  roots: (cs) => bars(cs, (c, at) => [n(at, 1.8, c[0] - 12), n(at + 2, 1.8, c[2] - 12, 0.6)]),
  walk: (cs) => bars(cs, (c, at) => [n(at, 0.8, c[0] - 12), n(at + 1, 0.8, c[1] - 12, 0.6), n(at + 2, 0.8, c[2] - 12, 0.75), n(at + 3, 0.8, c[1] - 12, 0.6)]),
  eighths: (cs) => bars(cs, (c, at) => Array.from({ length: 8 }, (_, i) => n(at + i / 2, 0.4, c[0] - 12 + (i === 7 ? 7 : 0), i % 2 ? 0.55 : 0.8))),
  ripple: (cs) => bars(cs, (c, at) => [0, 1, 2, 1, 0, 2, 1, 2].map((k, i) => n(at + i / 2, 0.45, c[k] + (i === 4 ? 24 : 12), i % 4 ? 0.5 : 0.75))),
  drops: (cs, mood) => { const r = dice(`${mood.id} drops`); return bars(cs, (c, at) => [n(at + Math.floor(r() * 3) / 2, 1.5, c[Math.floor(r() * 3)] + 24, 0.7), n(at + 2 + Math.floor(r() * 3) / 2, 1.5, c[Math.floor(r() * 3)] + 24, 0.5)]); },
  // Strong beats on the chord, the rest a step away: twice through the chords, the second time ending at home.
  tune: (cs, mood) => {
    const r = dice(mood.id), scale = SCALE[mood.mode], home = HOME[mood.mode], pick = [Math.floor(r() * 4), Math.floor(r() * 4)]; let was = home + 12;
    const inScale = (x) => scale.includes((((x - home) % 12) + 12) % 12);
    return bars(cs, (c, at, i) => RHYTHMS[pick[i % 2]].map(([b, long], k, all) => {
      if (k === 0 || b === 2) { const near = c.flatMap((x) => [x + 12, x + 24]).filter((x) => x >= 60 && x <= 81 && x !== was); was = near.sort((x, y) => Math.abs(x - was) - Math.abs(y - was))[r() < 0.7 ? 0 : 1]; }
      else { const way = was > 76 ? -1 : was < 64 ? 1 : r() < 0.5 ? -1 : 1; let x = was + way; while (!inScale(x)) x += way; was = x; }
      if (i === cs.length - 1 && k === all.length - 1) was = c.reduce((a, x) => (Math.abs(x + 12 - was) < Math.abs(a - was) ? x + 12 : a), c[0] + 12);
      return n(at + b, long * 0.92, was, b === 0 ? 0.85 : 0.7);
    }));
  },
});
const BEATS = Object.freeze({
  light: { kick: 'x.......x.......', hat: '..o...o...o...o.' },
  junk: { bottle0: 'x.....o.x.......', bottle2: '....x.......x...', chain0: '..o...o...o...o.' },
  drive: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.o.x.o.x.o.x.o.' },
  march: { kick: 'x.......x.......', snare: '....x.oo....x.x.' },
});
export const LINE_NAMES = Object.freeze([...Object.keys(LINES), ...Object.keys(BEATS)]);

const ROLE = { chords: 'chords', bass: 'bass', keys: 'keys', bells: 'bells', beat: 'beat', call: 'call' };
/** One line written over a mood's chords, as a phrase: a part of the mood itself, or one that a game or a panel adds. Null when there is no such line. */
export function writeLine(mood, line, { role = 'call', name = line, up = 0, sound = null } = {}) {
  const raw = { id: `mood:${mood.id}:${role}:${line}`, name: `${mood.name}: ${name}`, role, meter: '4/4', tags: [mood.id], ai_written: true, ...(sound ? { sound } : {}) };
  if (Object.hasOwn(BEATS, line)) return normalizePhrase({ ...raw, beats: 4, notes: Object.entries(BEATS[line]).flatMap(([hit, s]) => [...s].flatMap((x, i) => (x === '.' ? [] : [{ at: i / 4, hit, level: x === 'o' ? 0.4 : 0.8 }]))) });
  if (!Object.hasOwn(LINES, line)) return null;
  const twice = line === 'tune' || line === 'drops' ? [...mood.chords, ...mood.chords] : mood.chords; const cs = twice.map((c) => chordNotes(c, mood.mode));
  return normalizePhrase({ ...raw, beats: cs.length * 4, key: HOME[mood.mode], mode: mood.mode, chords: twice, notes: LINES[line](cs, mood).map((x) => ({ ...x, midi: x.midi + up })) });
}
const made = new Map();
/** A mood's parts, each { phrase, sound, level }: chords, bass, keys, bells, beat, call, or fewer. */
export function moodParts(id) {
  const mood = moodBy(id); if (!mood) return null;
  if (!made.has(mood.id)) made.set(mood.id, Object.freeze(Object.fromEntries(Object.entries(mood.parts).map(([part, x]) => [part, Object.freeze({ phrase: writeLine(mood, x.line, { role: ROLE[part], name: part, sound: x.sound }), sound: x.sound, level: x.level })]))));
  return made.get(mood.id);
}
export const moodBy = (id) => MOODS.find((x) => x.id === id) || null;

/* ---------- from words to a mood ---------- */
const FASTER = ['fast', 'faster', 'quick', 'quicker', 'quickly'], SLOWER = ['slow', 'slower', 'slowly'], NOT = ['not', 'no', 'dont', 'isnt', 'without', 'less', 'never'];
const FILLER = new Set('a an and the i im me my we it is am be to for of with in on up some something play playing put start music song songs tune tunes feel feeling mood want like more please make sound'.split(' '));
const PACE = 1.2;                        // a fifth faster or slower: plain to hear, and still the same mood
const stem = (w) => (w.length < 5 ? w : w.replace(/(ness|ful|ing|ly|ed|er|est|y|s)$/, '').replace(/i$/, ''));
// One letter missing, added, wrong, or two swapped: a slip, or a word a microphone misheard.
function slip(a, b) {
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4 || Math.max(a.length, b.length) < 5) return false;       // short words are too close to each other: some, home
  let i = 0; while (i < a.length && a[i] === b[i]) i += 1;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
/**
 * The closest mood to what was typed or said: { mood, pace, word }, or null when no word of it is known. The first mood named wins, and an exact word
 * wins over a near one. "Not sad" is not sad: a word after a "not" does not count. PURE.
 */
export function moodFor(text) {
  const said = String(text ?? '').toLowerCase().replace(/['’]/g, '').split(/[^\p{L}]+/u).filter(Boolean).slice(0, 40);
  if (!said.length) return null;
  const all = said.join(' '); const id = moodBy(all); if (id) return { mood: id, pace: 1, word: all };
  const pace = said.some((w) => FASTER.includes(w)) ? PACE : said.some((w) => SLOWER.includes(w)) ? 1 / PACE : 1;
  for (const x of MOODS) for (const w of x.words) if (w.includes(' ') && ` ${all} `.includes(` ${w} `)) return { mood: x, pace, word: w };
  const skip = new Set(said.flatMap((w, i) => (NOT.includes(w) ? [i, i + 1, ...(['too', 'so', 'very', 'feeling', 'that'].includes(said[i + 1]) ? [i + 2] : [])] : [])));
  const words = said.filter((w, i) => !skip.has(i) && !FILLER.has(w)); const asked = words.filter((w) => !FASTER.includes(w) && !SLOWER.includes(w));
  for (const same of [(a, b) => a === b, (a, b) => stem(a) === stem(b) && stem(a).length > 2, slip])
    for (const w of asked.length ? asked : words) for (const x of MOODS) if (x.words.some((k) => same(w, k))) return { mood: x, pace: asked.length ? pace : 1, word: w };
  return null;
}

/* ---------- the way in, for anything on the screen ---------- */
/**
 * set { text } or { id }      starts the mood closest to it, or changes to it at the next bar
 * stop, toggle, volume { value: 0 to 1 }, ask
 * join { owner, line, sound, level, tone, up }   "this panel is open, let us add this instrument": it plays while a mood does, until
 * leave { owner }                                ...it is said to have gone. joinMood() below does both
 * state { playing, waiting, id, name, say, volume, guests }     comes back whenever it changes
 */
/** It stops by itself after this: see mood_music.js. */
export const STOP_AFTER_MS = 60 * 60000;
export const MOOD_TOPICS = Object.freeze({ set: 'mood/set', stop: 'mood/stop', toggle: 'mood/toggle', volume: 'mood/volume', join: 'mood/join', leave: 'mood/leave', ask: 'mood/ask', state: 'mood/state' });
/** For a panel: its instrument is in the music while it is open. -> { change(what), leave() }. */
export function joinMood(bus, owner, part) {
  const say = (topic, x) => { try { bus.publish(topic, x); } catch (err) { console.error('mood', err); } };
  let now = { ...part, owner }; say(MOOD_TOPICS.join, now);
  return { change(x) { now = { ...now, ...x, owner }; say(MOOD_TOPICS.join, now); }, leave() { say(MOOD_TOPICS.leave, { owner }); } };
}
/**
 * The page's one door: listens from the start and loads the player when a mood is first asked for, so a screen that never plays one
 * loads nothing. The page keeps it, not a panel, so the music goes on from one game to the next.
 *
 * GOING TO ANOTHER DASHBOARD CAN LOAD THE PAGE AGAIN, so which mood is on is kept for this tab (`keep`), and it takes up again there, for what is
 * left of its hour. It starts from its first bar: a moment of quiet, not the same beat.
 */
const KEEP_KEY = 'nimrod:mood';
const tabKeep = () => { try { return globalThis.sessionStorage || null; } catch { return null; } };
export function moodDoor(bus, { load = () => import('./mood_music.js').then((x) => x.createMoodMusic), keep = tabKeep(), now = () => Date.now(), ...options } = {}) {
  let player = null; let coming = null; let dead = false; let volume = null; const guests = new Map();
  const say = (extra = {}) => { if (!dead) { try { bus.publish(MOOD_TOPICS.state, { playing: false, waiting: false, id: null, name: '', say: '', volume: volume ?? 0.5, guests: guests.size, ...(player?.state() || {}), ...extra }); } catch (err) { console.error('mood', err); } } };
  let kept = null;                       // { id, pace, since }: what is on, while it is
  const remember = (x) => { kept = x; try { if (x) keep?.setItem(KEEP_KEY, JSON.stringify({ ...x, volume })); else keep?.removeItem(KEEP_KEY); } catch { /* this page only */ } };
  async function get() {
    coming ||= load().then((make) => { if (dead) return null; player = make({ ...options, bus }); player.on(() => { const s = player.state(); if (kept && !s.playing && !s.waiting) remember(null); say(); }); if (volume !== null) player.volume(volume); for (const [o, g] of guests) player.join(o, g); return player; })
      .catch((err) => { console.error('mood: the player', err); coming = null; return null; });
    return coming;
  }
  let asked = 0;
  async function set(x) {
    const got = moodBy(x?.id) ? { mood: moodBy(x.id), pace: x.pace > 0.5 && x.pace < 2 ? x.pace : 1 } : moodFor(x?.text); const mine = asked += 1;
    if (!got) { say({ say: `That mood is not on the list. Some that are: ${MOODS.slice(0, 5).map((y) => y.name.toLowerCase()).join(', ')}.` }); return; }
    const pl = await get(); if (dead || mine !== asked) return;
    if (!pl) { say({ say: 'The music could not be loaded.' }); return; }
    const since = x?.since ?? now();
    if (!pl.play(got.mood.id, got.pace, now() - since)) { say({ say: 'There is no sound to be had here.' }); return; }
    remember({ id: got.mood.id, pace: got.pace, since });
  }
  const stop = () => { asked += 1; player?.stop(); };
  const offs = Object.entries({
    set, stop, toggle: (x) => { const s = player?.state(); if (s?.playing || s?.waiting) stop(); else set(x?.id || x?.text ? x : { id: s?.id || 'calm' }); }, ask: () => say(),
    volume: (x) => { const v = Number(x?.value); if (!Number.isFinite(v)) return; volume = Math.max(0, Math.min(1, v)); player?.volume(volume); if (kept) remember(kept); say(); },
    join: (x) => { if (typeof x?.owner !== 'string' || !x.owner || !LINE_NAMES.includes(x.line)) return; guests.set(x.owner, x); player?.join(x.owner, x); },
    leave: (x) => { if (guests.delete(x?.owner)) player?.leave(x.owner); },
  }).map(([k, fn]) => bus.subscribe(MOOD_TOPICS[k], fn));
  try {
    const was = JSON.parse(keep?.getItem(KEEP_KEY) || 'null');
    if (was && moodBy(was.id) && Number.isFinite(was.since) && was.since <= now()) { if (Number.isFinite(was.volume)) volume = was.volume; if (now() - was.since < STOP_AFTER_MS) set(was); else remember(null); }
  } catch { /* nothing kept */ }
  return { destroy() { dead = true; kept = null; for (const off of offs) off?.(); player?.destroy(); player = null; } };
}
