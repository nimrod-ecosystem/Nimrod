// mood_music.js - THE PAGE'S OWN MUSIC, IN A MOOD, WITH INSTRUMENTS THAT COME AND GO (row 2.876). Mike, 2026-12-29: *"you could just continue the same
// music from like game to game"*, *"oh, hey, this module was on, let's add this instrument"*.
//
// One for the page (moods.js `moodDoor` makes it), so closing a game does not end it. band.js plays; the moods are moods.js's.
//
// WHILE IT PLAYS, A GAME'S OWN BACKGROUND MUSIC WAITS (audio_bus.js GAME_BED_PRIORITY). Music that somebody plays or watches does not: a video, the
// rhythm game, Clips, or Song parts takes the speaker, and the mood comes back after.
//
// IT STOPS BY ITSELF after an hour, as the Background band does and for its reason: somebody who cannot reach the screen should not have
// to listen to it all day.

import { createBand } from './band.js';
import { MOODS, STOP_AFTER_MS, moodBy, moodParts, writeLine } from './moods.js';
import { PLACES } from './phrases.js';
import { createMusicOut } from './music_out.js';
import { instrumentFor as anySound, DEFAULT_SOUND, hasSound } from './sound_names.js';

const GUESTS_MAX = 6;                    // more at once than that is a crowd, and a Pi has them all to make
const SWAP_MS = 1500;                    // from one mood to another: about a bar

export function createMoodMusic({ audio = null, bus = null, instrumentFor = anySound, stopAfter = STOP_AFTER_MS, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id), ...options } = {}) {
  const band = createBand({ audio, audioId: 'mood', instrumentFor, ...options });
  let mood = MOODS[0]; let timer = null; let said = ''; let volume = 0.5; const guests = new Map(); const ears = new Set();
  const tell = () => { for (const fn of [...ears]) { try { fn(); } catch (err) { console.error('mood', err); } } };
  const write = (g) => writeLine(mood, g.line, { up: Number.isFinite(g.up) ? g.up : 0 });
  function start(g) { g.loop = band.loop({ phrase: write(g), sound: g.sound, level: g.level, tone: g.tone, step: true, anyway: true, name: g.owner }); }
  const off = band.on('state', tell);
  const lights = bus ? createMusicOut({ music: band, bus, follow: 'call' }) : null;       // for a light that a person has set to follow the music
  const api = {
    /** `spent`: how much of its hour is gone, when it takes up again on another page. */
    play(id, pace = 1, spent = 0) {
      const next = moodBy(id); if (!next) return false;
      const s = band.state(), on = s.playing || s.waiting, other = next !== mood; mood = next; said = '';
      const parts = moodParts(mood.id);
      for (const p of PLACES) band.part(p, parts[p] ? { ...parts[p], ms: SWAP_MS, anyway: true } : { level: 0, ms: SWAP_MS });
      band.tempo(mood.tempo * pace); band.open(mood.open, SWAP_MS);
      // A guest is written over the new chords from the next bar, as the parts are.
      for (const g of guests.values()) if (!on || !g.loop || g.loop.state() === 'over') start(g); else if (other) { g.loop.stop('bar'); start(g); }
      clearTimer(timer); timer = stopAfter ? setTimer(() => { api.stop(); said = 'The music stopped by itself.'; tell(); }, Math.max(1000, stopAfter - spent)) : null;
      if (!on && !band.play()) { clearTimer(timer); return false; }
      tell(); return true;
    },
    stop() { clearTimer(timer); timer = null; said = ''; band.stop(); for (const g of guests.values()) g.loop = null; tell(); },
    volume(v) { volume = Math.max(0, Math.min(1, v)); band.volume(volume); tell(); },
    /** Again with the same owner: what is given changes, and the rest stays. */
    join(owner, x = {}) {
      let g = guests.get(owner); if (!g && guests.size >= GUESTS_MAX) return false;
      const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
      const next = { owner, line: x.line ?? g?.line, up: num(x.up, -24, 24, g?.up ?? 0), sound: typeof x.sound === 'string' && hasSound(x.sound) ? x.sound : g?.sound ?? DEFAULT_SOUND, level: num(x.level, 0, 1, g?.level ?? 0.5), tone: num(x.tone, -1, 1, g?.tone ?? 0), loop: g?.loop || null };
      if (!writeLine(mood, next.line)) return false;
      const again = !g || g.line !== next.line || g.up !== next.up; const old = g?.loop; g = next; guests.set(owner, g);
      const s = band.state();
      if (s.playing || s.waiting) { if (again || !old) { old?.stop('bar'); start(g); } else { old.level(g.level, 400); old.tone(g.tone, 400); old.sound(g.sound); } }
      tell(); return true;
    },
    leave(owner) { const g = guests.get(owner); if (!g) return; guests.delete(owner); g.loop?.stop('bar'); tell(); },
    on(fn) { ears.add(fn); return () => ears.delete(fn); },
    /** For music_out.js: its notes, loudness, and beats, to wire. */
    band,
    state() { const s = band.state(); return { playing: s.playing, waiting: s.waiting, id: mood.id, name: mood.name, tempo: s.tempo, volume, guests: guests.size,
      say: said || (s.waiting ? `${mood.name}. Waiting for the other sound to stop.` : s.playing ? `Playing: ${mood.name}.` : '') }; },
    destroy() { clearTimer(timer); off(); lights?.destroy(); band.destroy(); guests.clear(); ears.clear(); },
  };
  return api;
}
