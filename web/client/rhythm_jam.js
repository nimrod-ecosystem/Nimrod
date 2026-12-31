// rhythm_jam.js - PLAY ALONG, WITH NO SCORE (row 2.861). Mike, 2026-12-27: *"they could learn to play that like an instrument ... a jam
// version, where you could set up background music and just play like freestyle with those notes. Just like a fun thing, not necessarily a score."*
//
// THIS FILE DECIDES WHICH NOTE A BUTTON IS. It makes no sound: the song is live_song.js's, with its tune left out, and a press goes through that
// song's own `press`, on the instrument the tune was on.
//
// EACH BUTTON KEEPS ITS NOTE FOR THE WHOLE SONG, low on the left and high on the right. FOR moving them as the chords move: nothing could ever
// clash. AGAINST, and it decides it: *"learn to play that like an instrument"*. A button that is a different note each bar cannot be learned.
// So the notes are five of the song's own seven (a pentatonic scale), the ones that sit well over most chords.
//
// ONE BUTTON, OR TWO, CANNOT BE A SCALE, so there the song helps: one button plays the tune's own next note, whenever it is pressed, and two are
// the tune on the right and the chord's bass note on the left. Somebody with one switch plays the tune, in their own time.

const FIVE = [0, 2, 4, 7, 9];
const inFive = (home, midi) => FIVE.includes((((midi - home) % 12) + 12) % 12);
// How long a pressed note rings, in steps of the song (eight to a bar). FOR as long as it is held: more like a real instrument. AGAINST: many
// switches say only that they were pressed, and that note would never end. A quarter of a bar, then its own fall.
const RING_STEPS = 2;

/** Which five notes a song is in, as the lowest one's place in the octave (0 is C): the five its tune spends the most time on. PURE. */
export function homeOf(parts) {
  const tune = parts.events.filter((e) => e.part === 'tune');
  const time = (home) => tune.reduce((sum, e) => sum + (inFive(home, e.midi) ? e.steps : 0), 0);
  let best = 0;
  for (let h = 1; h < 12; h += 1) if (time(h) > time(best)) best = h;
  return best;
}

/** `n` notes of a song's five, low to high, around the middle of its tune. PURE. */
export function scaleFor(parts, n) {
  const home = homeOf(parts), tune = parts.events.filter((e) => e.part === 'tune').map((e) => e.midi).sort((a, b) => a - b);
  const middle = tune.length ? tune[Math.floor(tune.length / 2)] : 72;
  const all = Array.from({ length: 128 }, (_, m) => m).filter((m) => inFive(home, m));
  let at = all.findIndex((m) => m >= middle);
  at = Math.max(0, Math.min(all.length - n, at - Math.floor(n / 2)));
  return all.slice(at, at + n);
}

/** `song`: a live one. `parts`: partsOf(id). `buttons`: how many. `lookBack`: how long a note is seen going away, in ms. */
export function createJam({ song, parts, buttons = 4, lookBack = 2000 }) {
  const scale = buttons > 2 ? scaleFor(parts, buttons) : null;
  const bass = parts.events.filter((e) => e.part === 'bass').sort((a, b) => a.step - b.step);
  const ring = RING_STEPS * parts.stepMs;
  let sent = [], presses = 0, next = 0, lastAt = -Infinity;
  song.part('tune', 0);

  // The tune's own next note: the one nearest now for a first press, and then one after another. Left behind (or ahead) by more than a bar, it
  // goes back to where the song is.
  function tuneNote(at) {
    const notes = song.notes;
    if (!notes.length) return null;
    const bar = parts.stepMs * 8;
    if (at < lastAt || !notes[next] || Math.abs(notes[next].ms - at) > bar) next = Math.max(0, notes.indexOf(song.noteAt(at)));
    lastAt = at;
    const n = notes[next];
    next += 1;
    return n.midi;
  }
  function bassNote(at) {
    let low = bass[0];
    for (const e of bass) { if (e.step * parts.stepMs > at) break; if (e.step % 8 === 0) low = e; }
    return low ? low.midi + 12 : 48;          // up an octave: a small speaker has no lower one
  }

  return {
    scale,
    get presses() { return presses; },
    /** A press on button `tile`: heard at once. null: a switch that is no button in particular, and it plays the tune. Returns { tile, midi }. */
    press(tile) {
      const at = Math.max(0, song.ms()), any = tile == null;
      let i = any ? buttons - 1 : Math.max(0, Math.min(buttons - 1, Number(tile) || 0));
      const midi = scale && !any ? scale[i] : buttons === 2 && i === 0 ? bassNote(at) : tuneNote(at);
      if (midi == null) return null;
      if (scale && any) i = scale.reduce((best, m, k) => (Math.abs(m - midi) < Math.abs(scale[best] - midi) ? k : best), 0);     // shown on the nearest button
      presses += 1;
      song.press({ midi, long: ring });
      sent.push({ at, tile: i });
      if (sent.length > 64) sent = sent.slice(-64);         // far more than can be on their way at once by hand
      return { tile: i, midi };
    },
    /** THE NOTES GO BACK UP THE PATH: a pressed note leaves its button and travels away, as rhythm_stage.js's `songFrame` wants notes. */
    away(t) {
      sent = sent.filter((n) => n.at <= t && t - n.at < lookBack);
      // Going away is coming nearer, backward: as far from its moment now as it is from its press.
      return sent.map((n) => ({ ms: t + (t - n.at), tile: n.tile, colour: n.tile >= buttons / 2 ? 1 : 0, cut: 8, lane: 0, row: 0 })).reverse();
    },
  };
}
