// rhythm_part.js - THE PLAYER IS PART OF THE MUSIC (row 2.861). Mike, 2026-12-27: *"that note would just not play unless you click it, or it
// has like a backup sound that plays ... if you're missing a bunch in a row"* the music changes too.
//
// THIS FILE DECIDES WHAT SOUNDS AND WHEN. It makes no sound of its own: a `player` does (the shared sound engine), so there is one engine.
//   player.tune                                  the song's tune: [{ ms, len, midi }], in order
//   player.note(n, { level, dull, ms, inSec })   play one of them on the song's own instrument; returns { stop() }
//   player.open(v)                               how open the whole song is, 0 to 1, moving smoothly
//
// A MISS IS HEARD ON THE BEAT. Nobody knows a note was missed until its window has closed, up to a third of a second late, and a sound then
// would be off the beat. So with 'soft' every note sounds softly at its own moment and a press brings it out in full: a missed note stayed soft.
//   FOR 'silent', as Mike first put it: the plainest "that was you". AGAINST as the default: a person who presses late, or has one switch, would
//   hear a song with its tune gone, and lose the thing that says where the beat is. It is a choice.
// A NOTE NOBODY IS ASKED FOR (an easier level, fewer buttons) always plays itself: leaving it out would be blaming somebody for nothing.

export const MISSED_NOTES = ['soft', 'silent', 'whole'];     // 'whole': the song as recorded, and no part to play. The caller makes none.
const SOFT = 0.3;                // a soft note against a pressed one. FOR less: more to gain by pressing. AGAINST: lost under the drums on a small speaker.
const AHEAD_MS = 120;            // how far ahead notes are handed over: several frames, so a slow one does not make a note late
// THE MUSIC DULLS after a few misses in a row. Three, argued: FOR two: it answers sooner. AGAINST: two misses is one hard moment. It goes down a
// step at a time to a floor that is still music, and one hit brings back half of what was lost, a second one the rest.
const DULL_AFTER = 3, DULL_STEP = 0.15, DULL_FLOOR = 0.4;
// AND SOMEBODY WHO HAS STOPPED PRESSING IS LISTENING: after this many in a row with no press at all the song plays itself, whole and open, until
// the next press. FOR more: a person resting between tries. AGAINST: a dull song is a poor thing to leave playing to somebody.
const LISTEN_AFTER = 8;

/** How open the music is after `misses` in a row. PURE. */
export const openAfter = (misses) => (misses < DULL_AFTER ? 1 : Math.max(DULL_FLOOR, 1 - (misses - DULL_AFTER + 1) * DULL_STEP));

/**
 * `asked`: the notes this level asks for ([{ ms, end? }], rhythm_song.js `view().notes`). `waits`: the song stops at each one until it is
 * answered, so nothing after it is handed over yet. Call `step(t, missed)` every frame with the song's own time, `press` with each answer
 * rhythm_song.js gives, `held` when a long note is let go, and `pause` when the song stops.
 */
export function createPart({ player, asked = [], missedNote = 'soft', dulls = true, waits = false }) {
  const tune = player.tune;
  const byMs = new Map(asked.map((n, i) => [Math.round(n.ms), i]));
  const askedOf = tune.map((n) => byMs.get(Math.round(n.ms)) ?? -1);        // a tune note -> the note asked for, or -1
  const tuneOf = new Map(); askedOf.forEach((i, k) => { if (i >= 0) tuneOf.set(i, k); });
  const given = new Map();           // tune note handed over -> what the player gave back
  const counted = new Set();         // asked notes that have had their say
  const done = new Set();            // tune notes a press has already sounded: not again
  const ringing = new Map();         // asked note -> a long one being held
  let next = 0, sweep = 0, misses = 0, hits = 0, untouched = 0, open = 1, last = 0;
  const listening = () => untouched >= LISTEN_AFTER;
  const setOpen = (v) => { if (Math.abs(v - open) > 0.001) { open = v; player.open?.(v); } };
  const settle = () => { if (dulls) setOpen(listening() || hits > 1 ? 1 : hits ? (1 + openAfter(misses)) / 2 : openAfter(misses)); };
  const stop = (h) => { try { h?.stop?.(); } catch { /* over already */ } };
  function missedOne(i) { if (counted.has(i)) return; counted.add(i); if (hits) { hits = 0; misses = 0; } misses += 1; settle(); }

  return {
    step(t, missed = () => false) {
      last = t;
      while (sweep < asked.length && (counted.has(sweep) || missed(sweep))) { if (!counted.has(sweep)) { untouched += 1; missedOne(sweep); } sweep += 1; }
      const gate = waits ? asked[sweep]?.ms ?? Infinity : Infinity;
      for (; next < tune.length && tune[next].ms <= t + AHEAD_MS && tune[next].ms <= gate; next += 1) {
        const n = tune[next], ask = askedOf[next];
        if (done.has(next) || t - n.ms > AHEAD_MS) continue;                 // sounded by an early press, or skipped past
        const level = ask < 0 || listening() ? 1 : missedNote === 'silent' ? 0 : SOFT;
        if (level) given.set(next, player.note(n, { level, dull: false, ms: n.len, inSec: Math.max(0, n.ms - t) / 1000 }));
      }
      for (const k of given.keys()) if (t > tune[k].ms + tune[k].len) given.delete(k);
    },
    /** An answer from rhythm_song.js `press`: { verdict, i, hold? }. */
    press(j) {
      if (!j) return;
      if (listening()) misses = 0;            // back from listening: from the start, not from where they left off
      untouched = 0;
      const k = tuneOf.get(j.i), n = tune[k];
      if (j.verdict !== 'hit') {
        missedOne(j.i); settle();
        // Every press is answered with a sound. This one is short and dull, and the right note, so it is a near miss and not a buzzer.
        if (n) player.note(n, { level: SOFT, dull: true, ms: Math.min(n.len, 150), inSec: 0 });
        return;
      }
      counted.add(j.i);
      hits += 1; settle();
      if (!n) return;
      stop(given.get(k)); given.delete(k); done.add(k);                       // the soft one gives way to the full one
      const h = player.note(n, { level: 1, dull: false, ms: n.len, inSec: 0 });
      if (j.hold) ringing.set(j.i, h);
    },
    /** A long note was let go, `share` of the way through it. */
    held(i, share) { if (share < 1) stop(ringing.get(i)); ringing.delete(i); },
    /** The song stopped: what was handed over and has not sounded yet is taken back, and comes again when it goes on. */
    pause() {
      for (const [k, h] of given) { stop(h); if (tune[k].ms > last) next = Math.min(next, k); }
      given.clear();
      for (const h of ringing.values()) stop(h);
      ringing.clear();
    },
    state: () => ({ open, misses, listening: listening(), next }),
  };
}
