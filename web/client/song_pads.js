// song_pads.js - THE DRUM PADS THAT HOLD A RECORDING, HEARD IN A SONG (row 2.878, beta).
//
// CHECKED FIRST: drum_kits.js createClips reads a recording into memory, sound_names.js instrumentFor takes it, and rhythm_sampler.js does this for the rhythm game. A song had nothing that
// did, so a pad with a recording was silent in it.
//
// *** A RECORDING IS READ BEFORE IT IS NEEDED. *** A pad cannot wait for one. It is on the device it was made on, and nowhere else: on another, the pad is silent, and `missing` says how many.
import { createClips } from './drum_kits.js';
import { createBoardSounds } from './board_sounds.js';
import { instrumentFor as anySound, kitNamed, soundNamed } from './sound_names.js';
import { PAD_SOUNDS } from './rhythm_sampler.js';

/** The recordings a song's kits have on their pads, by file name. `row`: what somebody's own sounds and kits are kept in. Pure. */
export function recordingsIn(song, row = {}) {
  const kits = new Set([...JSON.stringify(song || {}).matchAll(/"(kit:[^"\\]{1,80})"/g)].map((m) => m[1]));       // a row's sound, or a clip's own
  return [...new Set([...kits].flatMap((k) => (kitNamed(k, row)?.pads || []).filter((p) => p?.file).map((p) => p.file)))];
}
/** All that decides how a name sounds, to see whether it is another sound than before. Pure. */
const madeOf = (name, row) => { const kit = kitNamed(name, row); return JSON.stringify(kit ? [kit, kit.pads.map((p) => (p?.tone ? soundNamed(p.tone, row) : null))] : soundNamed(name, row)); };
/** `row()`: that row now. `sounds`: where recordings are kept, for a test; else the Drum pads panel's own store. */
export function createSongPads({ row, sounds = null, decode = undefined } = {}) {
  let clips = null, turn = 0;
  const get = (file) => clips?.get(file) || null;
  return {
    /** All of a song's are in memory, or are not on this device: how many are not. Never throws. */
    async ready(song) {
      turn += 1;
      const files = recordingsIn(song, row()); if (!files.length) return 0;
      try {
        clips ||= createClips({ sounds: sounds || createBoardSounds({ dbName: PAD_SOUNDS, folder: false }), ...(decode ? { decode } : {}) });
        await Promise.all(files.filter((f) => !get(f)).map((f) => clips.load(f)));
      } catch (err) { console.error('songs: recordings on pads', err); }
      return files.filter((f) => !get(f)).length;
    },
    /** For createBand. A recording that comes in later is heard from then on. */
    // band.js asks for a name once and holds on to what it gets, so this looks again whenever the row has changed: a kit that is changed while a song plays is heard from its next note.
    instrumentFor(name) {
      let seen = -1, made = '', now = null, before = [];
      const it = () => {
        if (seen === turn) return now;
        seen = turn; const next = madeOf(name, row());
        if (now && next === made) return now;
        if (now) before = [...before, now].filter((x) => x.sounding?.() || (x.quiet?.(), false));       // what it is playing rings out
        made = next; now = anySound(name, row(), { clip: get }); return now;
      };
      return { play: (...a) => it().play(...a), sounding: () => [...before, now].reduce((n, x) => n + (x?.sounding?.() || 0), 0), quiet() { for (const x of [...before, now]) x?.quiet?.(); before = []; } };
    },
    /** The row has changed. */
    changed() { turn += 1; },
  };
}
/** In words, or ''. */
export const missingWords = (n) => (n ? `${n === 1 ? 'One recording on its pads is' : `${n} recordings on its pads are`} not on this device, so ${n === 1 ? 'that pad is' : 'those pads are'} silent.` : '');
/** The same for what is played as drums, not as notes: band.js has a drum of its own for one a kit has not got. */
export const missingDrums = (n) => (n ? `${n === 1 ? 'One recording in this kit is' : `${n} recordings in this kit are`} not on this device, so the usual drum is heard in ${n === 1 ? 'its' : 'their'} place.` : '');
