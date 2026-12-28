// sound_names.js — A SOUND BY ITS NAME: what a phrase, a game or a dashboard saves, and the instrument it gets back (row 2.876).
//
// A saved thing holds a NAME and not the sound, so a sound somebody changes is changed everywhere it is used:
//   'bell', 'square', 'bass'...  a voice of the songs (rhythm_tracks.js VOICES)
//   'ready:flute'                a ready-made sound (synth.js READY)
//   'mine:<id>'                  one somebody made, from the shared row of the Synth bench and Instruments
//   'kit:drums', 'kit:<id>'      sixteen pads, ready-made or somebody's own (drum_kits.js)
//
//   instrumentFor(name, row, { clip })  ->  { play(ac, to, note), quiet?() }, live_song.js's shape.
// `row` is what the shared row holds now (ctx.makeState(SHARED_KEY).get()). `clip` is drum_kits.js's createClips().get, for pads with a
// recording. A name nobody knows, such as a sound that was deleted, gets the warm keys (or the drums, for a kit), so what is
// playing does not go silent.

import { normalizePatch, readySound, READY } from './synth.js';
import { instrumentOf } from './synth_play.js';
import { voiceOf } from './live_song.js';
import { VOICES } from './rhythm_tracks.js';
import { factsOf } from './instruments.js';
import { READY_KITS, readyKit, normalizeKit, kitInstrument, KIT_PREFIX, FIRST_MIDI, PADS } from './drum_kits.js';

export const SHARED_KEY = 'synth';        // the row the sounds and the kits are kept in, one key each
export const SOUND_PREFIX = 'sound_';
const MUSIC_SCHEMA = 'nimrod.music.v1';   // the background music's own file has this name too; import it from there once both are on main
export const DEFAULT_SOUND = 'ready:keys';
export const DEFAULT_KIT = 'kit:drums';

const savedIn = (row, prefix, clean) => Object.entries(row || {}).filter(([k, v]) => k.startsWith(prefix) && v && typeof v === 'object')
  .map(([, v]) => clean(v)).filter(Boolean).sort((a, b) => b.updated - a.updated);
/** The sounds kept in a shared row, newest first. PURE. */
export const savedSounds = (row) => savedIn(row, SOUND_PREFIX, normalizePatch);
/** The kits kept in it, newest first. PURE. */
export const savedKits = (row) => savedIn(row, KIT_PREFIX, normalizeKit);

const split = (name) => { const [, from, id] = /^(ready|mine|kit):([\w-]{1,40})$/.exec(String(name)) || []; return { from, id }; };
/** The sound (synth.js's data) a name stands for, or null. PURE. */
export function soundNamed(name, row = {}) {
  const { from, id } = split(name);
  return from === 'ready' ? (Object.hasOwn(READY, id) ? readySound(id) : null) : from === 'mine' ? savedSounds(row).find((s) => s.id === id) || null : null;
}
/** The kit (drum_kits.js's data) a name stands for, or null. PURE. */
export function kitNamed(name, row = {}) {
  const { from, id } = split(name);
  return from !== 'kit' ? null : Object.hasOwn(READY_KITS, id) ? readyKit(id) : savedKits(row).find((k) => k.id === id) || null;
}
/** What fits it: { schema, kind, id, name, family, range: [low, high] midi, held, tags, role? }, where `id` is the name to ask for it by, or null for a name nobody knows. A kit's range is its pads. PURE. */
export function soundFacts(name, row = {}) {
  const kit = kitNamed(name, row);
  if (kit) return { schema: MUSIC_SCHEMA, kind: 'kit', id: name, name: kit.name, family: 'kit', range: [FIRST_MIDI, FIRST_MIDI + PADS - 1], held: false, tags: [], role: 'beat' };
  const patch = soundNamed(name, row);
  return patch && { schema: MUSIC_SCHEMA, kind: 'instrument', id: name, name: patch.name, ...factsOf(patch, split(name).from === 'ready' ? split(name).id : null) };
}
/** Is there such a sound now? PURE. */
export const hasSound = (name, row = {}) => Object.hasOwn(VOICES, String(name)) || !!soundNamed(name, row) || !!kitNamed(name, row);

/** An instrument for a name. A new one each time, so two players do not cut each other's notes. */
export function instrumentFor(name, row = {}, { clip = null } = {}) {
  if (Object.hasOwn(VOICES, String(name))) return voiceOf(VOICES[name]);
  if (split(name).from === 'kit') return playKit(kitNamed(name, row) || kitNamed(DEFAULT_KIT), row, { clip });
  return instrumentOf(soundNamed(name, row) || soundNamed(DEFAULT_SOUND));
}
/** An instrument for a kit that is in hand, saved or not. */
export const playKit = (kit, row = {}, { clip = null } = {}) => kitInstrument(kit, { clip, tone: (name) => instrumentOf(soundNamed(name, row) || soundNamed(DEFAULT_SOUND)) });
