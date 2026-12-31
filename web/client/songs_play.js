// songs_play.js - A SONG, PLAYED: FROM ANY BEAT, AND CHANGED WHILE IT GOES (row 2.878, beta). It stands between songs.js, which says what plays when, and band.js, which makes the sound.
//
//   *** IT HANDS OVER A FEW BARS AT A TIME. *** FOR the whole song at once: nothing to come back for. AGAINST, and it won: a long song is thousands of clips, and a change made while it plays
//   would mean taking most of them back.
//
//   *** A CHANGE IS HEARD WHERE IT IS. *** Everything handed over is held beside what the song says now. What is no longer in it stops, what is new comes in where it would be by now, and the
//   rest goes on without a break. So somebody can move a clip and hear it, with no Stop and Play in between.
//
// The clock is band.js's, and the sound card's under it. This looks ten times a second, only to hand over what is next and to turn what changes over the song.
import { SONG, longOf, beatIn, comingUp, soundingAt, numberAt, speedsOf } from './songs.js';

export const AHEAD = 16;              // beats handed over before they are due. A page that is out of sight is looked at once a second, which is four beats at the fastest: this is four times that
const LOOK_MS = 100;                  // as music_out.js: a fade in steps of a tenth of a second, each one smoothed by band.js, is not heard as steps
const TURN_MS = 120;                  // and each takes a little longer than the wait for the next, so they run together
const OPEN = Object.freeze({ instance: SONG, port: 'open' });

/** `band`: createBand's. `song()`: as it is now. `onEnd()`: it came to its end by itself. */
export function createSongPlayer({ band, song, onEnd = () => {}, every = (fn, ms) => { const t = setInterval(fn, ms); return () => clearInterval(t); } }) {
  const out = new Map();              // what was handed over: its key -> { part, loop }
  let paced = '', wants = false, upTo = 0, stopLook = null, now = null, dead = false;
  const level = (s, id, beat) => { const r = s.rows.find((x) => x.id === id); return !r || r.quiet ? 0 : numberAt(s, { instance: id, port: 'level' }, beat); };
  const turned = (s, id) => s.tracks.some((t) => t.to.instance === id && t.to.port === 'tone');       // a filter of its own costs a small computer something, so only a row that uses one has it
  const ids = new WeakMap(); let last = 0;
  const idOf = (phrase) => { if (!ids.has(phrase)) ids.set(phrase, last += 1); return ids.get(phrase); };       // a clip that was changed is another phrase
  const keyOf = (s, p) => [p.row, p.at, p.until, p.base, idOf(p.phrase), p.sound || '', turned(s, p.row)].join('|');

  function hand(s, p) {
    const key = keyOf(s, p); if (out.has(key)) return;
    const here = beatIn(s, Math.max(p.at, band.heardBeat()));
    const loop = band.loop({ phrase: p.phrase, sound: p.sound, at: p.at, until: p.until, base: p.base, anyway: true, name: `${p.row}:${p.at}`, level: level(s, p.row, here),
      ...(turned(s, p.row) ? { tone: numberAt(s, { instance: p.row, port: 'tone' }, here) } : {}) });
    if (loop) out.set(key, { part: p, loop });
  }
  /** Its speeds, told ahead, so a note is where the song and a file of it say. One that goes round has them for this time round and the next, since band.js counts its beats on. */
  function pace(s, beat, again = false) {
    const list = speedsOf(s), long = longOf(s), n = s.again && list.length > 1 && long ? Math.floor(beat / long) : 0, key = `${n}|${JSON.stringify(list)}|${s.again && long}`;
    if (key === paced && !again) return;
    paced = key; band.speeds(s.again && list.length > 1 ? [n, n + 1].flatMap((k) => list.map((x) => ({ beat: k * long + x.beat, bpm: x.bpm }))) : list);
  }
  /** What changes over the song, as it is at that beat of playing. */
  function turn(s, beat) {
    const here = beatIn(s, beat);
    band.key(s.key); pace(s, beat); band.open(numberAt(s, OPEN, here), TURN_MS);
    for (const { part, loop } of out.values()) {
      if (part.at > beat + 1) continue;                      // not begun, and what it begins at is for then
      loop.level(level(s, part.row, here), TURN_MS); if (turned(s, part.row)) loop.tone(numberAt(s, { instance: part.row, port: 'tone' }, here), TURN_MS);
    }
  }
  function handOver(s, beat) { const to = beat + AHEAD; if (to <= upTo) return; for (const p of comingUp(s, upTo, to)) hand(s, p); upTo = to; }
  function begin(from) {
    const s = now = song(), long = longOf(s); if (!long) return false;
    const at = from >= 0 && from < long ? from : 0;
    out.clear(); pace(s, at, true); turn(s, at);
    if (!band.play({ from: at })) { wants = false; return false; }
    wants = true; for (const p of soundingAt(s, at)) if (p.at < at) hand(s, p);
    upTo = at; handOver(s, at);
    stopLook ||= every(look, LOOK_MS);
    return true;
  }
  function look() {
    if (!wants || dead || !band.state().playing) return;     // it waits for the speaker: band.js goes on from where it was
    const beat = band.heardBeat();
    if (!now.again && beat >= longOf(now)) { stop(); onEnd(); return; }
    for (const [key, x] of out) if (x.loop.state() === 'over') out.delete(key);
    handOver(now, beat); turn(now, beat);
  }
  function stop() { const was = wants; wants = false; stopLook?.(); stopLook = null; out.clear(); if (was) band.stop(); return was; }
  return {
    /** From a beat of the song, playing already or not. False: there is nothing in it, or no sound to be had here. */
    play: (from = 0) => !dead && begin(from),
    stop,
    playing: () => wants,
    /** Which beat of the song is heard now, or null when it is not playing. */
    beat: () => (wants ? beatIn(now, band.heardBeat()) : null),
    /** The song was changed. */
    changed() {
      const s = song(); if (!wants || dead || s === now) return;
      const beat = band.heardBeat(), was = now, place = beatIn(was, beat);
      if (!longOf(s)) { stop(); onEnd(); return; }
      // Round again, and as long as before or not: which time round it is would be another beat, so it goes on from the same place in the song.
      if (beat >= longOf(was) && (longOf(s) !== longOf(was) || s.again !== was.again)) { begin(Math.min(place, longOf(s) - 0.25)); return; }
      now = s;
      const want = new Map([...soundingAt(s, beat), ...comingUp(s, beat, upTo)].map((p) => [keyOf(s, p), p]));
      for (const [key, x] of out) if (!want.has(key)) { x.loop.stop('now'); out.delete(key); }
      for (const p of want.values()) hand(s, p);
      turn(s, beat);
    },
    destroy() { if (dead) return; stop(); dead = true; },
    __out: () => [...out.values()].map((x) => ({ row: x.part.row, at: x.part.at, until: x.part.until, state: x.loop.state() })),
  };
}
