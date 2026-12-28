// rhythm_part.js - THE PLAYER IS PART OF THE MUSIC (row 2.861). Mike, 2026-12-27: *"that note would just not play unless you click it, or it
// has like a backup sound that plays ... if you're missing a bunch in a row"* the music changes too.
//
// THIS FILE DECIDES WHAT SOUNDS. It makes no sound and keeps no time: the live song does both (live_song.js, row 2.872), so there is one engine.
//   song.notes                     the tune: [{ ms, long, midi }], in order
//   song.tuneLevel((note) => v)    asked as each note is placed: how loud, 0 to 1
//   song.press(note, { missed })   that note now, on the song's own instrument, its own copy silenced; returns { stop() }
//   song.open(v)                   how open the whole song is, 0 to 1, moving smoothly
//
// A MISS IS HEARD ON THE BEAT. Nobody knows a note was missed until its window has closed, up to a third of a second late, and a sound then
// would be off the beat. So with 'soft' every note sounds softly at its own moment and a press brings it out in full: a missed note stayed soft.
//   FOR 'silent', as Mike first put it: the plainest "that was you". AGAINST as the default: a person who presses late, or has one switch, would
//   hear a song with its tune gone, and lose the thing that says where the beat is. It is a choice.
// A NOTE NOBODY IS ASKED FOR (an easier level, fewer buttons) always plays itself: leaving it out would be blaming somebody for nothing.

export const MISSED_NOTES = ['soft', 'silent', 'whole'];     // 'whole': the song as recorded, and no part to play. The caller makes none.
const SOFT = 0.3;                // a soft note against a pressed one. FOR less: more to gain by pressing. AGAINST: lost under the drums on a small speaker.
// THE MUSIC DULLS after a few misses in a row. Three, argued: FOR two: it answers sooner. AGAINST: two misses is one hard moment. It goes down a
// step at a time to a floor that is still music, and one hit brings back half of what was lost, a second one the rest.
const DULL_AFTER = 3, DULL_STEP = 0.15, DULL_FLOOR = 0.4;
// AND SOMEBODY WHO HAS STOPPED PRESSING IS LISTENING: after this many in a row with no press at all the song plays itself, whole and open, until
// the next press. FOR more: a person resting between tries. AGAINST: a dull song is a poor thing to leave playing to somebody.
const LISTEN_AFTER = 8;

/**
 * A live song with the few things of an <audio> that rhythm_song.js uses, so one judge, one wait, and one pause serve both kinds of song.
 * `play` is refused when there is no sound to be had: the caller plays the mixed song.
 */
export function asAudio(song) {
  let paused = true, level = 1;
  return {
    get currentTime() { return Math.max(0, song.ms()) / 1000; },
    get paused() { return paused; },
    get volume() { return level; },
    set volume(v) { level = v; song.volume(v); },
    play() { if (!song.play()) return Promise.reject(new Error('no sound')); paused = false; return Promise.resolve(); },
    pause() { paused = true; song.pause(); },
    addEventListener(what, fn) { if (what === 'ended') song.on('end', () => { paused = true; fn(); }); },
    setSinkId(id) { song.setSink(id); },
    removeAttribute(name) { if (name === 'src') song.destroy(); },       // rhythm_song.js `stop`: done with it
  };
}

/** How open the music is after `misses` in a row. PURE. */
export const openAfter = (misses) => (misses < DULL_AFTER ? 1 : Math.max(DULL_FLOOR, 1 - (misses - DULL_AFTER + 1) * DULL_STEP));

/**
 * `asked`: the notes this level asks for ([{ ms, end? }], rhythm_song.js `view().notes`). Call `step(missed)` every frame, `press` with each
 * answer rhythm_song.js gives, and `held` when a long note is let go.
 */
export function createPart({ song, asked = [], missedNote = 'soft', dulls = true }) {
  const byMs = new Map(asked.map((n, i) => [Math.round(n.ms), i]));
  const tuneOf = new Map();          // a note asked for -> the tune's own
  for (const n of song.notes) { const i = byMs.get(Math.round(n.ms)); if (i != null) tuneOf.set(i, n); }
  const askedFor = new Set(tuneOf.values());
  const counted = new Set();         // asked notes that have had their say
  const pressed = new Set();         // tune notes a press has already sounded: not again
  const ringing = new Map();         // asked note -> a long one being held
  let sweep = 0, misses = 0, hits = 0, untouched = 0, open = 1;
  const listening = () => untouched >= LISTEN_AFTER;
  const settle = () => {
    if (!dulls) return;
    const v = listening() || hits > 1 ? 1 : hits ? (1 + openAfter(misses)) / 2 : openAfter(misses);
    if (Math.abs(v - open) > 0.001) { open = v; song.open(v); }
  };
  function missedOne(i) { if (counted.has(i)) return; counted.add(i); if (hits) { hits = 0; misses = 0; } misses += 1; settle(); }
  song.tuneLevel((n) => (pressed.has(n) ? 0 : !askedFor.has(n) || listening() ? 1 : missedNote === 'silent' ? 0 : SOFT));

  return {
    step(missed) {
      for (; sweep < asked.length && (counted.has(sweep) || missed(sweep)); sweep += 1) if (!counted.has(sweep)) { untouched += 1; missedOne(sweep); }
    },
    /** An answer from rhythm_song.js `press`: { verdict, i, hold? }. */
    press(j) {
      if (!j) return;
      if (listening()) misses = 0;            // back from listening: from the start, not from where they left off
      untouched = 0;
      const n = tuneOf.get(j.i);
      if (n) pressed.add(n);
      if (j.verdict !== 'hit') {
        missedOne(j.i); settle();
        // Every press is answered with a sound: the right note, soft and dull, so it is a near miss and not a buzzer.
        if (n) song.press(n, { missed: true });
        return;
      }
      counted.add(j.i);
      hits += 1; settle();
      const h = n ? song.press(n) : null;
      if (h && j.hold) ringing.set(j.i, h);
    },
    /** A long note was let go, `share` of the way through it. */
    held(i, share) { if (share < 1) { try { ringing.get(i)?.stop(); } catch { /* over already */ } } ringing.delete(i); },
    state: () => ({ open, misses, listening: listening() }),
  };
}
