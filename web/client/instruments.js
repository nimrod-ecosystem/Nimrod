// instruments.js — PICK A SOUND AND HEAR IT: which sounds there are, what each plays to be heard, and three plain knobs (row 2.876).
//
// Mike, 2026-12-27: "the contact is the one I was thinking of where you can kind of pick the different synths and just like hear them
// out more." The page is modules/instruments.js. The sounds are synth.js's own (READY), and the ones somebody saved on the Synth bench.
// Pure: no page, no clock, no speaker.
//
// *** THE THREE KNOBS WORK ON ANY SOUND, whatever it is wired from. ***  "Darker / Brighter" turns every filter, "Quick / Slow start" and
// "Short / Long end" turn every envelope, each by the same amount to the ear. FOR one knob picked for each sound, as Kontakt has: it can
// be the best one for that sound. AGAINST: a sound somebody saved would have none. A knob with nothing to turn is not shown.

import { READY, BLOCKS, cleanValue, heardBlocks, normalizePatch } from './synth.js';

export const KINDS = Object.freeze([
  { id: 'keys', label: 'Keys', keys: ['keys', 'epiano', 'harpsichord', 'organ', 'accordion'] },
  { id: 'struck', label: 'Struck and plucked', keys: ['bell', 'musicbox', 'marimba', 'vibes', 'kalimba', 'pluck'] },
  { id: 'blown', label: 'Bowed and blown', keys: ['strings', 'cello', 'flute', 'brass', 'lead'] },
  { id: 'low', label: 'Low', keys: ['bass', 'sub', 'wobbass', 'growl'] },
  { id: 'drone', label: 'Drones that keep changing', keys: ['pad', 'tide', 'floating', 'choir', 'engine', 'wind'] },
  { id: 'self', label: 'They play by themselves', keys: ['lights', 'night', 'squelch', 'clockwork'] },
  { id: 'strange', label: 'Strange', keys: ['space', 'robot', 'whale', 'talker', 'marbles', 'radio'] },
]);
/** Every ready-made one, in the order of the page. `start` (One tone) is for wiring from, not for playing, so it is only on the bench. */
export const INSTRUMENTS = Object.freeze(KINDS.flatMap((k) => k.keys));

// What each plays when it is picked: [key, when, how long], in seconds. Short, because somebody going through them all hears every one.
// A slow sound gets a chord it has time to grow into, and wind has no tune to it.
const RUN = [[60, 0, 0.25], [64, 0.25, 0.25], [67, 0.5, 0.25], [72, 0.75, 0.8]];
// The ones that go on changing get one long note: four seconds is enough to hear it move, and a person going through them all is not kept.
const LONG = (...keys) => keys.map((k) => [k, 0, 4]);
const LOW = [[48, 0, 0.45], [48, 0.5, 0.2], [51, 0.75, 0.45], [43, 1.25, 0.9]];
const PHRASES = { cello: [[48, 0, 0.8], [55, 0.8, 0.8], [52, 1.6, 1.2]], bass: LOW, sub: LOW, wobbass: [[48, 0, 1.3], [43, 1.3, 1.3]], growl: [[48, 0, 1.3], [43, 1.3, 1.3]],
  tide: LONG(48, 55), floating: LONG(60), choir: LONG(55, 60), engine: LONG(48), whale: LONG(62), lights: LONG(60), night: LONG(48), squelch: LONG(48), clockwork: LONG(60),
  talker: LONG(52), marbles: LONG(60), radio: LONG(64),
  pad: [[55, 0, 2.2], [60, 0, 2.2], [64, 0, 2.2]], strings: [[55, 0, 1.6], [60, 0, 1.6], [64, 0, 1.6]], organ: [[55, 0, 1.4], [60, 0, 1.4], [64, 0, 1.4]], wind: [[60, 0, 2.4]] };
export const phraseOf = (key) => (Object.hasOwn(PHRASES, key) ? PHRASES[key] : RUN);
export const phraseSeconds = (phrase) => Math.max(...phrase.map(([, at, long]) => at + long));

export const FEEL_MAX = 3;             // steps each way: far enough that the ends are plainly different, few enough to step back from
// `by`: what one step multiplies by. Two thirds of an octave; three times as slow; twice as long. Guesses, for ears to settle.
export const FEELS = Object.freeze({
  bright: { label: 'Brightness', less: 'Darker', more: 'Brighter', type: 'filter', knobs: ['cutoff'], by: 2 ** (2 / 3) },
  start: { label: 'Start', less: 'Quicker', more: 'Slower', type: 'envelope', knobs: ['attack'], by: 3 },
  end: { label: 'End', less: 'Shorter', more: 'Longer', type: 'envelope', knobs: ['release', 'decay'], by: 2 },
});
/** The knobs that would do something to this sound. */
export function feelsOf(patch) {
  const heard = heardBlocks(patch);
  return Object.keys(FEELS).filter((k) => patch.blocks.some((b) => b.type === FEELS[k].type && heard.has(b.id)));
}
/** Steps made safe: whole, within FEEL_MAX, and 0 for anything that is not a number. */
export function cleanFeel(raw) {
  return Object.fromEntries(Object.keys(FEELS).map((k) => { const n = Math.round(Number(raw?.[k])); return [k, Number.isFinite(n) ? Math.max(-FEEL_MAX, Math.min(FEEL_MAX, n)) : 0]; }));
}
/** The sound with the knobs turned. The one given is not touched, so 0 is always exactly the sound as it was made. */
export function withFeel(patch, raw) {
  const feel = cleanFeel(raw);
  const next = normalizePatch(patch);
  for (const [k, f] of Object.entries(FEELS)) {
    if (!feel[k]) continue;
    for (const b of next.blocks) if (b.type === f.type) for (const n of f.knobs) b.set[n] = cleanValue(b.type, n, b.set[n] * f.by ** feel[k]);
  }
  return next;
}
/** What to tell a playing instrument when one sound became another by its knobs: [['b3.cutoff', 900], ...]. */
export function knobsMoved(was, now) {
  return now.blocks.flatMap((b, i) => Object.keys(BLOCKS[b.type].knobs).filter((n) => was.blocks[i].set[n] !== b.set[n]).map((n) => [`${b.id}.${n}`, b.set[n]]));
}
/** "Brighter, 2 of 3", or "Brightness: as it was made". */
export function sayFeel(key, step) {
  return step ? `${FEELS[key][step > 0 ? 'more' : 'less']}, ${Math.abs(step)} of ${FEEL_MAX}` : `${FEELS[key].label}: as it was made`;
}
export const readyName = (key) => READY[key].name;

// What fits with what (Mike, 2026-12-27: "so we can know what themes work with other"), in the names the phrases of the background music
// use too: music_schema.js, whose list of tags these come from. `role` is where it usually goes, and is no limit. `range` is
// [lowest, highest] midi note it is good at, by its octaves; a guess, for ears.
const FACTS = { keys: [36, 96, 'warm'], organ: [36, 84, 'calm', 'warm'], bell: [60, 96, 'calm', 'bright'], musicbox: [60, 96, 'playful', 'calm'], marimba: [48, 96, 'playful', 'warm'],
  pluck: [40, 88, 'bright', 'playful'], strings: [36, 88, 'warm', 'calm'], flute: [60, 96, 'calm'], brass: [40, 82, 'bright', 'driving'], bass: [36, 60, 'driving'],
  epiano: [36, 96, 'warm', 'dreamy'], harpsichord: [36, 88, 'bright', 'grand'], accordion: [48, 88, 'happy', 'playful'], vibes: [48, 96, 'calm', 'dreamy'], kalimba: [52, 96, 'playful', 'soft'],
  cello: [36, 76, 'warm', 'sad'], lead: [48, 96, 'bright', 'driving'], sub: [36, 60, 'dark', 'soft'], wobbass: [36, 60, 'dark', 'driving'], growl: [36, 60, 'dark', 'tense'],
  tide: [36, 72, 'calm', 'dreamy'], floating: [48, 84, 'dreamy', 'soft'], choir: [48, 76, 'mysterious', 'dreamy'], engine: [36, 60, 'dark', 'mysterious'], whale: [48, 84, 'strange', 'calm'],
  lights: [48, 84, 'bright', 'driving'], night: [36, 60, 'driving', 'dark'], squelch: [36, 60, 'driving', 'strange'], clockwork: [48, 84, 'playful', 'mysterious'],
  talker: [40, 72, 'strange', 'playful'], marbles: [48, 84, 'playful', 'strange'], radio: [48, 84, 'strange', 'tense'],
  pad: [36, 84, 'calm', 'warm'], wind: [36, 84, 'calm', 'strange'], space: [48, 96, 'strange', 'calm'], robot: [36, 84, 'strange', 'playful'] };
/** The keys of what a sound plays to be heard that begin it: what "Keep it going" holds down. */
export const droneKeys = (key) => phraseOf(key).filter(([, at]) => at === 0).map(([midi]) => midi);
/** Does a long note keep sounding, or die away by itself? From how it is wired. PURE. */
export function isHeld(patch) {
  const heard = heardBlocks(patch); const envs = patch.blocks.filter((b) => b.type === 'envelope' && heard.has(b.id));
  return !envs.length || envs.some((b) => b.set.sustain >= 0.3);
}
// The low ones are here to be picked. Nothing that chooses music by itself may take these: Mike asked for no low hum under the games.
export const LOW_HUM = Object.freeze(['sub', 'wobbass', 'growl', 'engine']);
const ROLES = { keys: 'keys', organ: 'chords', bell: 'bells', musicbox: 'bells', marimba: 'bells', pluck: 'keys', strings: 'chords', bass: 'bass', pad: 'chords', epiano: 'keys', harpsichord: 'keys', accordion: 'chords', vibes: 'bells', kalimba: 'bells', cello: 'chords', sub: 'bass', wobbass: 'bass', growl: 'bass', tide: 'chords' };
/** { family, range, held, tags, role? } of a sound: `key` is a ready-made one's, or null for one somebody made. PURE. */
export function factsOf(patch, key = null) {
  const [low, high, ...tags] = (key && Object.hasOwn(FACTS, key) && FACTS[key]) || [36, 96];
  return { family: KINDS.find((k) => k.keys.includes(key))?.id || 'mine', range: [low, high], held: isHeld(patch), tags, ...(key && Object.hasOwn(ROLES, key) ? { role: ROLES[key] } : {}) };
}
