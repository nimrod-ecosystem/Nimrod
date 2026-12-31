// rhythm_song.js — PLAYING A BEAT SABER MAP SOMEBODY BROUGHT (row 2.222, note FE 4; proposal_teams_beatmaps_20261106 and
// proposal_rhythm_levels_20261108, both gated). beatmap.js reads the map; `judgeNote` (rhythm_beat.js) judges a press against
// its notes; this is the song itself: its clock, which note is lit, what has been missed, and how it ended. The panel
// (modules/rhythm.js) draws it. No DOM here, and the song's element is handed in, so a suite needs no real song.
//
// *** THE SONG'S OWN CLOCK. *** "Now" is the song's position, so a stall in the song never makes a press late. Nothing is judged
// or missed while it is paused or buffering (the gate: `now` comes from the song, never from the animation frames).
//
// PLAYED THROUGH AN <audio> ON THE AUDIO BUS (the media tier), never decoded into memory: a four-minute song is about 85 MB of
// samples on a Pi 400. A spoken word ducks it, a call pauses it, Hush silences it, as any video.
//
// THE THREE WAYS TO PLAY (the row "How to play a song"):
//   one   ONE BUTTON: every note is one press of anything. The default, Code's guess while Mike rules (on his list): the only way
//         a single switch can play, and one a beginner finishes. AGAINST: it ignores the map's colours and lanes, which are the
//         game for an experienced player; they are one setting away.
//   two   TWO BUTTONS: the map's two colours are the left and right targets. A touch on one, or Back for left and Next for right.
//         Opt-in, because it changes what a scanning person's two switches mean.
//   four  FOUR LANES: the map's four columns are four targets to touch.
//   A press that names no side (one switch, in any way of playing) always counts: the panel's own rule, "a switch or a key always
//   counts".
//
// NOTHING ENDS A SONG BUT THE SONG (no fail, as the game has always been): a miss is just not a hit. A song nobody plays along to
// plays to its end (the gate: the beat's idle stop would cut the music mid-song).
//
// *** THE SONG WAITS (an option, off by default; proposal_rhythm_levels_20261108, the five kinds' "novel", gate change 5). *** For a
// person who cannot keep time: on each note's moment the song stops, the note stays lit, and any press answers it (the right target,
// in two buttons or four lanes; a switch that names none always counts) and the song goes on. It is a game, so waiting for a press is
// the game itself (CLAUDE.md, the windmill case). But it has an EXIT, the gate's condition, because a song stopped on a note with
// nobody there is a silent screen forever: a note waits `waitMs`, then is missed and the song goes on; after `giveUpAfter` notes in
// a row like that the song stops waiting and plays to its end as any song does (a song nobody played along to then goes back to
// Start). A press brings the waiting back. The wait's clock is the wall clock (the song's own is standing still), and it does not
// run while the song is paused, silenced by a call, or not yet started.
//   Why OFF by default: it changes the song itself, stopping the music on every note, which a player who keeps time does not want;
//   FOR on: the person it is for cannot turn it on. It is one row away, on the panel and in "every Rhythm panel".
//   The wait (10 s) and the give-up count (3) are rows, argued where they are declared below.
//
// *** EACH TARGET IS JUDGED ON ITS OWN (2026-12-27, row 2.861). *** A press that names a target is measured against that target's notes, and a
// note's window is capped by the gap to its neighbor ON THE SAME TARGET. Before, the nearest note of any lane took the press, so two notes
// at once in two lanes, or a quick run across them, called right presses wrong. One press is still one answer.
//
// NOTES TO HOLD: a note with an `end` is pressed on its moment and held until then. The press is the note, and holding is extra points, so
// letting go early costs only the rest of them. *** A SWITCH THAT DOES NOT SAY WHEN IT IS LET GO GETS THE WHOLE HOLD *** (most send one
// press and nothing more): a person is not marked down for what their switch cannot say.
//
// THINNING: `thinNotes` with a minimum gap, and a note thinned away is never shown and never judged. The gap's default is worked out,
// not fixed (`autoGapMs`), and the screen's flash limit sets a floor under it. WHEN A RING FILLS (rhythm_stage.js, with motion off) is
// worked out once, ahead (`lightTimes`), and does not depend on the presses, so a run of presses can never make them come faster.
import { noteWindowMs, WINDOWS, WINDOW_MAX_FRACTION } from './rhythm_beat.js';
import { createSongScore, tempoTimes, TEMPO_WORTH_DEFAULT } from './rhythm_score.js';
import { thinNotes, LANES } from './beatmap.js';
import { spell, wordsWhole } from './typed_words.js';
import { MUSIC_GROUP, VIDEO_PRIORITY } from './audio_bus.js';
import { maxPerMinute, minFlashPeriodMs, normalizeFlashLimit, FLASH_LIMIT_DEFAULT } from './flash_limit.js';

// A press looks no further than this for its note: twice the widest window.
const REACH_MS = 2 * Math.max(...Object.values(WINDOWS));

export const PLAY_MODES = Object.freeze(['one', 'two', 'three', 'four', 'six', 'eight', 'sixteen']);
export const PLAY_MODE_DEFAULT = 'one';
// TYPING (Mike, 2026-12-28: *"maybe just a typing variation of the game"*): every note is a letter of a word (typed_words.js), and its key is the
// button. The eight lanes are the eight fingers. Not one of the ways a level FOLDS DOWN: which button a note is comes from its letter, and not from
// the level. A press that names no letter (a switch) still counts for any, and a touch on a lane counts for that finger's.
export const TYPING = 'type';
export const WAYS_TO_PLAY = Object.freeze([...PLAY_MODES, TYPING]);
// A LETTER THAT WAS NOT ASKED FOR. FOR 'miss': typing is about the right letter. AGAINST it, and it decides it: a slip already costs the time it
// took, and a finger on the key beside is not a missed beat. The coordinator's pick (2026-12-29), not Mike's yet: it is a setting.
export const WRONG_LETTERS = Object.freeze(['ignore', 'miss']);
// The least time between two letters, unless somebody sets one: 60 words a minute, well past what most people type. Nimrod's own songs are never quicker
// at their own tempo, so all of their notes are kept. FOR none, for a level somebody brings too: it is their level. AGAINST: a hard one is several times as
// fast, which nobody types.
export const TYPE_GAP_MS = 200;
// How early notes show before their moment. Two seconds by default (Design). FOR less: harder, and a busy map is less crowded. AGAINST, and it
// sets it: a press that takes effort needs warning, and unlike the beat game's steady tick a map's next note cannot be felt coming.
export const LEAD_CHOICES = Object.freeze([500, 1000, 1500, 2000, 3000, 4000]);
export const LEAD_DEFAULT = 2000;
// The minimum gap between notes. 0 is "worked out for this person" (`autoGapMs`); the rest are chosen.
export const GAP_CHOICES = Object.freeze([0, 200, 300, 400, 600, 800, 1000, 1500]);
// THE SONG WAITS: how long one note waits for its press. 10 seconds by default. FOR shorter: the music keeps moving, and stop-start
// music is hard to listen to. FOR longer: a switch press can take somebody several seconds to make. 10 s is long enough for a slow,
// deliberate press and short enough that a song with nobody playing is not mostly silence; a missed note costs nothing (no fail).
export const WAIT_CHOICES = Object.freeze([5000, 10000, 20000, 30000, 60000]);
export const WAIT_DEFAULT = 10000;
// ...and how many notes in a row may go by unpressed before the song stops waiting. 3 by default. FOR 1: a person who walked away
// does not leave the room listening to a song that stops every ten seconds. FOR more: a slow player who misses two still gets the
// third. 3 notes is half a minute of stopping at the default wait, then the song plays on; a press brings the waiting back.
export const GIVE_UP_CHOICES = Object.freeze([1, 2, 3, 5, 10]);
export const GIVE_UP_DEFAULT = 3;

/** The targets a song is played on: one, two for the colours, four for the lanes. PURE. */
export const targetsFor = (mode) => ({ two: 2, three: 3, four: LANES, six: 6, eight: 8, sixteen: 16, [TYPING]: 8 }[mode] || 1);
// HOW A LEVEL FOLDS DOWN TO THE BUTTONS SOMEBODY PICKED (Mike, 2026-12-27: *"set like how many buttons you want"*, and *"if we're using
// custom maps people made, we'd need a way to collapse it"*). A map's note has a color (a hand), a place (four across, three high) and a
// way to cut (eight ways, or any). What each number of buttons keeps:
//   1 the rhythm   2 the hand   3 and 4 where it is, across   6 the hand, and left / up or down / right   8 the hand, and all four ways
//   16 the hand, and all eight ways, slants too
// SIXTEEN IS THE MOST, argued. FOR more: hand, place and way together are over a hundred. AGAINST: the way is what the game itself asks for;
// the place is only where to look. Sixteen is also what a drum pad has (Mike, 2026-12-27: a version for *"an actual sampler"*). With eight, a slanted cut goes to its left or right key, and its up or down key
// is taken too. A note with no way to cut goes to a key by its place, so they spread out, and any key of its hand is taken.
const WAY = [2, 1, 0, 3, 0, 3, 0, 3];                       // a cut (0 up, 1 down, 2 left, 3 right, 4 to 7 slanted) as a key: left, down, up, right
const ALSO = { 4: 2, 5: 2, 6: 1, 7: 1 };                    // a slanted cut's other key
const THIRD = [1, 1, 0, 2, 0, 2, 0, 2];                     // the same for six buttons: left, up or down, right
const EVERY = [3, 4, 0, 7, 1, 6, 2, 5];                     // for sixteen, from left round to right: left, up left, down left, up, down, down right, up right, right
const handOf = (note) => (note.colour === 1 ? 1 : 0);
/** Is `tile` a right answer for a note, besides the target it comes to? PURE. */
export function alsoTakes(note, mode, tile) {
  const each = mode === 'sixteen' ? 8 : mode === 'eight' ? 4 : mode === 'six' ? 3 : 0;
  if (!each || tile == null || Math.floor(tile / each) !== handOf(note)) return false;
  return !(note.cut in WAY) || (each === 4 && ALSO[note.cut] === tile % each);
}
/** Which target a note comes to. PURE. */
export function tileOfNote(note, mode) {
  if (!note) return null;
  if (mode === 'two') return note.colour === 1 ? 1 : 0;
  if (mode === 'four') return note.lane;
  if (mode === TYPING) return note.finger ?? 0;
  if (mode === 'three') return note.lane === 0 ? 0 : note.lane === 3 ? 2 : 1;
  const place = (note.lane || 0) + (note.row || 0);
  // One of Nimrod's songs says which of sixteen itself (`pad`): its tune, low to high.
  if (mode === 'sixteen') return note.pad ?? handOf(note) * 8 + (EVERY[note.cut] ?? ((note.lane || 0) + 4 * (note.row || 0)) % 8);
  if (mode === 'eight') return handOf(note) * 4 + (WAY[note.cut] ?? place % 4);
  if (mode === 'six') return handOf(note) * 3 + (THIRD[note.cut] ?? place % 3);
  return 0;
}
// Notes on one target this close together are one swing of a saber in the map (a stack, a slide), so here they are one press. FOR more: 90 ms
// is still eleven presses a second. AGAINST: past it, a fast run of real notes would start to lose some.
export const ONE_SWING_MS = 90;
// The shortest hold worth asking for, and the rest a hand gets between letting go and that target's next note.
export const HOLD_MIN_MS = 300;
export const HOLD_REST_MS = 200;
/** The notes as they are played: one swing is one press, and a hold ends in time for its target's next note. PURE. */
export function fitNotes(notes, mode) {
  const last = new Map();
  const kept = (notes || []).filter((n) => {
    const at = tileOfNote(n, mode);
    if (n.ms - (last.get(at) ?? -Infinity) < ONE_SWING_MS) return false;
    last.set(at, n.ms);
    return true;
  });
  const next = new Map();
  for (let i = kept.length - 1; i >= 0; i -= 1) {
    const n = kept[i], at = tileOfNote(n, mode);
    if (n.end != null) {
      const { end, ...plain } = n;
      const to = Math.min(end, (next.get(at) ?? Infinity) - HOLD_REST_MS);
      kept[i] = to - n.ms >= HOLD_MIN_MS ? { ...plain, end: to } : plain;
    }
    next.set(at, n.ms);
  }
  return kept;
}
/**
 * A LEVEL AS PLAIN TIMES AND LANES, for something else that plays one (a sign made of light tiles, a program on a small board):
 *   [{ ms, lane, also?: [lane], end? }]   in order of time
 * `ms` is from the start of the song's file. `lane` counts from 0 at the left; in 'eight' it is the left hand's left, down, up, right (0 to 3),
 * then the right hand's (4 to 7). `also`: other lanes that count for this note. `end`: a note to hold, and when to let go. `gapMs`: the least
 * time between two notes, for an easier one. The game itself plays these same notes, so the two agree. `notes` are what a level's
 * `difficulty(d)` gives (beatmap.js) or `chartOf(id, level)` for one of Nimrod's own songs (rhythm_tracks.js). PURE.
 */
export function plainLevel(notes, mode = 'eight', { gapMs = 0 } = {}) {
  return fitNotes(thinNotes(notes || [], gapMs), mode).map((n) => {
    const lane = tileOfNote(n, mode);
    const also = Array.from({ length: targetsFor(mode) }, (_, i) => i).filter((i) => i !== lane && alsoTakes(n, mode, i));
    return { ms: Math.round(n.ms), lane, ...(also.length ? { also } : {}), ...(n.end != null ? { end: Math.round(n.end) } : {}) };
  });
}
/**
 * The gap "worked out for this person": for one button, the gap at which a note keeps the person's whole window (a window is capped
 * at 40% of the gap, so window / 0.4); a person with a generous window so gets a dense map thinned to what they can play. For two
 * buttons or more, none: somebody choosing those wants the map's own notes, and can set a gap. PURE.
 */
export function autoGapMs(windowSetting, mode) {
  if (mode === TYPING) return TYPE_GAP_MS;
  if (mode !== PLAY_MODE_DEFAULT) return 0;
  const w = typeof windowSetting === 'number' ? windowSetting : (WINDOWS[windowSetting] ?? WINDOWS.generous);
  return Math.round(w / WINDOW_MAX_FRACTION);
}
/** The gap in force: the chosen or worked-out one, never under what the screen's flash limit allows. PURE. */
export function gapInForce({ gapMs = 0, windowSetting = 'generous', mode = PLAY_MODE_DEFAULT, flashLimit = FLASH_LIMIT_DEFAULT, fastest = 1 } = {}) {
  const chosen = Number(gapMs) > 0 ? Number(gapMs) : autoGapMs(windowSetting, mode);
  const perMinute = maxPerMinute(normalizeFlashLimit(flashLimit));
  return Math.max(chosen, Number.isFinite(perMinute) && perMinute > 0 ? (60000 / perMinute) * fastest : 0);
}
/**
 * When each note's tile is lit: from `leadMs` before its moment (later if the note before is still open, or if the flash limit says
 * it must wait) until its judging window closes. One note lit at a time, and every light starts at least the limit's period after
 * the one before. PURE.
 */
export function lightTimes(notes, { leadMs = LEAD_DEFAULT, window: windowSetting = 'generous', offsetMs = 0, flashLimit = FLASH_LIMIT_DEFAULT, fastest = 1 } = {}) {
  const list = Array.isArray(notes) ? notes : [];
  const period = minFlashPeriodMs(normalizeFlashLimit(flashLimit)) * fastest;
  const lead = Math.max(0, Number(leadMs) || 0);
  const late = Number(offsetMs) || 0;
  const out = [];
  let on = -Infinity, off = -Infinity;
  list.forEach((n, i) => {
    if (i && n.ms === list[i - 1].ms) { out.push({ ...out[i - 1] }); return; }   // two at once light together: one change on the screen
    on = Math.max(Number(n.ms) - lead, off, on + period);
    off = Number(n.ms) + noteWindowMs(list, i, windowSetting) + late;
    out.push({ on, off });
  });
  return out;
}

/**
 * One song, once. `url`: the song; `notes`: beatmap.js's. Returns
 *   start() -> Promise<{ ok, reason? }>   (a browser may refuse sound before a press: reason 'blocked')
 *   pause() resume() stop()
 *   step()        catch up: the notes that have been missed; call every frame
 *   press({ tile?, side?, by?, letter? }) -> { verdict, i, delta, tile, tier?, hold? } | null   null: not judged (paused, buffering, or nowhere near a
 *                 note). `by`: which finger or key, when `release(by)` will say it was let go; without it a long note is held for them
 *                 `letter`: the key, when typing. One not asked for is { verdict: 'ignored', i }, i being the note that is due, unless `wrongLetter` is 'miss'
 *   release(by)   -> { i, share } | null
 *   view() -> { t, notes, lights, answered(i), missed(i), holding(i), windowOf(i) }   what rhythm_stage.js draws from
 *   result() -> { hits, total, misses, presses, ...rhythm_score.js's }, state()
 * A SONG THAT CHANGES SPEED: `speed()` is how fast it is going now, 1 being as written, and `fastest` the most it will. Its notes are in the
 * song's own time, but a hand and an eye are not: how close counts, how late somebody's presses land, and the least time between two flashes
 * are the same at any speed. The flash limit is worked out for `fastest` from the start, so speeding up cannot pass it.
 * `smooth`: fill in between the media element's own ticks (it says its time in steps, and notes drawn from that stutter).
 * `onEnded(result)` once, when the song plays out; `onFailed()` once, when the song will not play.
 * The song waits (`waits: true`): `onWait(i)` when a note stops the song, `onWaitOver(i, why)` when it goes on ('press' | 'timeout'),
 * `onGiveUp()` when it stops waiting; state() says `waiting`.
 */
export function createSongRun({
  url, notes = [], mode = PLAY_MODE_DEFAULT, window: windowSetting = 'generous', offsetMs = 0, gapMs = 0,
  flashLimit = FLASH_LIMIT_DEFAULT, leadMs = LEAD_DEFAULT, audio = null, audioId = 'rhythm:song', channel = 'media',
  makeAudio = (src) => (typeof Audio === 'function' ? new Audio(src) : null), onEnded = null, onFailed = null,
  waits = false, waitMs = WAIT_DEFAULT, giveUpAfter = GIVE_UP_DEFAULT,
  wallNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  onWait = null, onWaitOver = null, onGiveUp = null, onHeld = null, smooth = false,
  speed = () => 1, fastest = 1, tempoWorth = TEMPO_WORTH_DEFAULT,
  words = [], wrongLetter = 'ignore', rand = Math.random,
} = {}) {
  const m = WAYS_TO_PLAY.includes(mode) ? mode : PLAY_MODE_DEFAULT, typing = m === TYPING;
  const thin = thinNotes(notes, gapInForce({ gapMs, windowSetting, mode: m, flashLimit, fastest }));
  // Typing, a finger is wanted for the next letter, so nothing is held; and which way to cut says nothing about a key.
  const list = typing ? spell(thin.map(({ end, cut, ...n }) => ({ ...n, cut: 8 })), words, rand) : fitNotes(thin, m);
  const targets = list.map((n) => tileOfNote(n, m));
  const asked = typeof windowSetting === 'number' ? windowSetting : (WINDOWS[windowSetting] ?? WINDOWS.generous);
  const most = new Array(list.length);          // as far as each note's window may go: its share of the gap beside it
  const windowNow = (i) => Math.max(10, Math.min(asked * speed(), most[i]));
  const lateNow = () => (Number(offsetMs) || 0) * speed();
  // The gap that counts is to the next note the same press could answer: the same button, or when typing the same letter.
  const answersTo = typing ? list.map((n) => n.letter) : targets;
  for (const at of new Set(answersTo)) {
    const own = [];
    answersTo.forEach((x, i) => { if (x === at) own.push(i); });
    const ownNotes = own.map((i) => list[i]);
    own.forEach((i, k) => { most[i] = noteWindowMs(ownNotes, k, Infinity); });
  }
  const points = createSongScore(list.length, { pace: () => tempoTimes(speed(), tempoWorth) });
  const holding = new Map();      // who -> the long note they are holding ('auto:i' when nobody will say it was let go)
  const lights = lightTimes(list, { leadMs, window: windowSetting, offsetMs, flashLimit, fastest });
  const answered = new Map();     // i -> verdict: a press has been judged against this note
  const missed = new Set();       // no press came in its window (a press a little later still gets told "late")
  const closed = { has: (i) => answered.has(i) || missed.has(i) };
  let hits = 0, presses = 0, gain = 1, wanted = false, buffering = false, finished = false, dead = false;
  // The song waits. `held`: the note the song is stopped on (-1: none); `heldSince`: when the wait (wall clock) began or last resumed.
  const waitFor = Math.max(1000, Number(waitMs) || WAIT_DEFAULT);
  const giveUp = Math.max(1, Math.round(Number(giveUpAfter) || GIVE_UP_DEFAULT));
  let waiting = !!waits, held = -1, heldSince = 0, unpressed = 0;
  const el = makeAudio(url);
  if (el) { try { el.preload = 'auto'; } catch { /* a fake */ } }
  const tell = (f, ...a) => { try { f?.(...a); } catch (err) { console.error('rhythm song: waits', err); } };
  const enact = () => {
    if (!el) return;
    try { el.volume = Math.max(0, Math.min(1, gain)); } catch { /* not ready */ }
    if (gain === 0) { try { el.pause?.(); } catch { /* fine */ } } else if (wanted && held < 0 && el.paused) { try { el.play?.()?.catch?.(() => {}); } catch { /* fine */ } }
  };
  // The wait runs only while the song is wanted and audible; anything else (a pause, a call) starts it again when it ends.
  const waitRuns = () => wanted && gain !== 0 && !finished && !dead;
  function hold(i) {
    held = i; heldSince = wallNow();
    try { el?.pause?.(); } catch { /* fine */ }
    tell(onWait, i);
  }
  function letGo(why) {
    const i = held;
    held = -1;
    if (why === 'press') unpressed = 0;
    else if (++unpressed >= giveUp) { waiting = false; tell(onGiveUp); }
    enact();
    tell(onWaitOver, i, why);
  }
  try {
    audio?.register?.(audioId, { tier: 'media', group: MUSIC_GROUP, groupPriority: VIDEO_PRIORITY, channel,
      onGain: (level) => { gain = Number(level) || 0; enact(); } });
  } catch (err) { console.error('rhythm song: audio bus', err); }
  const active = (on) => { try { audio?.setActive?.(audioId, on); } catch { /* advice only */ } };
  const result = () => ({ ...points.state(), hits, total: list.length, misses: missed.size, presses, ...(typing ? { words: wordsWhole(list, (i) => answered.get(i) === 'hit') } : {}) });
  // BETWEEN THE ELEMENT'S TICKS the wall clock fills in, by a tenth of a second at most: longer without a tick is a stall, and time stops.
  const FILL_MAX = 100;
  let tickAt = -1, tickWall = 0, said = 0;
  const songNow = () => {
    const raw = Number(el?.currentTime || 0) * 1000;
    if (!smooth || !el || el.paused || buffering || held >= 0) { tickAt = -1; said = raw; return raw; }
    const w = wallNow();
    if (raw !== tickAt) { tickAt = raw; tickWall = w; }
    const t = raw + Math.max(0, Math.min(FILL_MAX, w - tickWall));
    said = t < said && said - t < FILL_MAX ? said : t;       // a tick a little behind what was said does not run time backward
    return said;
  };
  const missNote = (i) => { missed.add(i); points.miss(); };
  function endHold(who, at) {
    const i = holding.get(who);
    if (i == null) return null;
    holding.delete(who);
    const n = list[i];
    const share = Math.max(0, Math.min(1, (at - n.ms) / (n.end - n.ms)));
    points.hold(share);
    tell(onHeld, i, share);
    return { i, share };
  }
  /** A hit: counted, and a long note taken hold of. */
  function hit(i, delta, by) {
    hits += 1;
    const tier = points.hit(delta, windowNow(i));
    if (list[i].end != null) holding.set(by ?? `auto:${i}`, i);
    return { tier, hold: list[i].end != null };
  }
  /** The nearest note not yet answered, on `target` (null: on any), within twice its window. -1: none. */
  // `also`: a note on another target that this press is a right answer for too (`alsoTakes`).
  // `letter`: only a note of that letter.
  function nearest(t, target, also = false, letter = null) {
    let lo = 0, hi = list.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid].ms < t) lo = mid + 1; else hi = mid; }
    let best = -1, far = Infinity;
    const look = (j) => {
      const d = Math.abs(list[j].ms - t);
      if (d < far && !answered.has(j) && (letter == null || list[j].letter === letter) && (target == null || (also ? alsoTakes(list[j], m, target) : targets[j] === target)) && d <= 2 * windowNow(j)) { best = j; far = d; }
      return d <= REACH_MS * Math.max(1, speed());
    };
    for (let j = lo - 1; j >= 0 && look(j); j -= 1);
    for (let j = lo; j < list.length && look(j); j += 1);
    return best;
  }
  // While the song waits on a note it is stopped by us, not paused: a press there is an answer, not "go on".
  const judgeable = () => !!el && wanted && !finished && !dead && (held >= 0 || (!el.paused && !buffering));
  let cursor = 0;                 // the first note not yet answered or missed, for the waits' look-ahead
  let swept = 0;                  // every note before this is over
  function step(atEnd = false) {
    if (atEnd) held = -1;
    if (held >= 0) {
      if (!waitRuns()) { heldSince = wallNow(); return; }      // paused or silenced: the wait starts again when it is back
      if (wallNow() - heldSince >= waitFor) { missNote(held); letGo('timeout'); }
      return;
    }
    if (!atEnd && !judgeable()) return;
    for (const [who, i] of [...holding]) if (atEnd || songNow() - lateNow() >= list[i].end) endHold(who, list[i].end);
    if (waiting && !atEnd) {
      while (cursor < list.length && closed.has(cursor)) cursor += 1;
      if (cursor < list.length && Number(list[cursor].ms) + lateNow() <= songNow()) { hold(cursor); return; }
    }
    const t = atEnd ? Infinity : songNow() - lateNow();
    while (swept < list.length && closed.has(swept)) swept += 1;
    for (let i = swept; i < list.length && list[i].ms <= t; i += 1) if (!closed.has(i) && t - list[i].ms > windowNow(i)) missNote(i);
  }
  el?.addEventListener?.('waiting', () => { buffering = true; });
  el?.addEventListener?.('playing', () => { buffering = false; });
  el?.addEventListener?.('ended', () => {
    if (finished || dead) return;
    finished = true; wanted = false;
    step(true);                       // whatever was left at the very end is missed
    active(false);
    try { onEnded?.(result()); } catch (err) { console.error('rhythm song: ended', err); }
  });
  el?.addEventListener?.('error', () => {
    if (finished || dead) return;
    finished = true; wanted = false;
    active(false);
    try { onFailed?.(); } catch (err) { console.error('rhythm song: failed', err); }
  });
  return {
    async start() {
      if (!el) return { ok: false, reason: 'no-audio' };
      wanted = true;
      active(true);
      try { await el.play?.(); return { ok: true }; } catch { return { ok: false, reason: 'blocked' }; }
    },
    pause() { wanted = false; try { el?.pause?.(); } catch { /* fine */ } active(false); },
    async resume() {
      if (finished || dead || !el) return { ok: false };
      wanted = true; active(true);
      if (held >= 0) { heldSince = wallNow(); return { ok: true }; }   // back to the note it was waiting on
      try { await el.play?.(); return { ok: true }; } catch { return { ok: false, reason: 'blocked' }; }
    },
    stop() {
      if (dead) return;
      dead = true; wanted = false;
      try { el?.pause?.(); el?.removeAttribute?.('src'); el?.load?.(); } catch { /* a fake, or gone */ }
      active(false);
      try { audio?.unregister?.(audioId); } catch { /* gone */ }
    },
    step,
    /** The panel's speaker ("Its sound comes out of"). */
    setSink(id) { try { Promise.resolve(el?.setSinkId?.(id)).catch(() => {}); } catch { /* the default speaker */ } },
    /** A press, judged against the nearest note not yet answered. Far from any note it is not an answer, and takes no note away. */
    press({ tile = null, side = null, by = null, letter = null } = {}) {
      if (!judgeable()) return null;
      const typed = typing && letter != null, notAsked = (i) => ({ verdict: 'ignored', i, delta: 0, tile: targets[i] });
      presses += 1;
      step();                         // catch up first: a note whose moment has just come is waited on, and this press answers it
      if (held >= 0) {                // the song is waiting on this note: any press answers it, and the song goes on
        const i = held;
        const named = tile != null ? tile : side;
        if (typed && letter !== list[i].letter && wrongLetter !== 'miss') return notAsked(i);      // and it goes on waiting
        const verdict = typed ? (letter === list[i].letter ? 'hit' : 'wrong') : named != null && m !== PLAY_MODE_DEFAULT && named !== targets[i] && !alsoTakes(list[i], m, named) ? 'wrong' : 'hit';
        answered.set(i, verdict);
        const got = verdict === 'hit' ? hit(i, 0, by) : (points.miss(), {});
        letGo('press');
        return { verdict, i, delta: 0, tile: targets[i], ...got };
      }
      // Somebody is back: the song waits again, from the next note (after this press is judged, so it cannot stop on this one).
      if (waits && !waiting) { waiting = true; unpressed = 0; }
      const t = songNow() - lateNow();
      const named = m === PLAY_MODE_DEFAULT ? null : (tile != null ? tile : side);
      const inTime = (j) => j >= 0 && Math.abs(t - list[j].ms) <= windowNow(j);
      // Its own target's note first; then a note due now on another target, which this press was wrong for; then its own, early or late.
      let i = nearest(t, typed ? null : named, false, typed ? letter : null), verdict = 'hit';
      if (typed && !inTime(i)) {
        // Another letter is due, or none near is this one: it was not asked for. Its own a little early or late is told so, as anywhere.
        const due = nearest(t, null);
        if (inTime(due) || i < 0) { if (due >= 0 && wrongLetter !== 'miss') return notAsked(due); if (inTime(due)) { i = due; verdict = 'wrong'; } }
      }
      if (!typed && !inTime(i) && named != null) { const k = nearest(t, named, true); if (inTime(k)) i = k; }
      if (verdict === 'hit' && !inTime(i)) {
        const other = named == null || typed ? -1 : nearest(t, null);
        if (inTime(other)) { i = other; verdict = 'wrong'; } else if (i >= 0) verdict = t < list[i].ms ? 'early' : 'late';
      }
      if (i < 0) return null;
      const delta = t - list[i].ms;
      answered.set(i, verdict);
      missed.delete(i);
      return { verdict, i, delta, tile: targets[i], ...(verdict === 'hit' ? hit(i, delta, by) : (points.miss(), {})) };
    },
    /** The finger or key `by` was let go. */
    release(by) { return by == null ? null : endHold(by, songNow() - lateNow()); },
    view: () => ({ t: songNow(), notes: list, lights, answered: (i) => answered.has(i), missed: (i) => missed.has(i), held,
      holding: (i) => { for (const x of holding.values()) if (x === i) return true; return false; }, windowOf: windowNow }),
    result,
    state: () => ({ mode: m, total: list.length, ...result(), wanted, buffering, finished, playing: judgeable(),
      waiting: held >= 0 && wanted, waits: waiting,
      at: el ? Number(el.currentTime || 0) : 0 }),
  };
}
