// modules/rhythm.js — RHYTHM TILES: floor tiles light to a beat, and you press on the beat.
//
// Row 2.37 item 10 (MIKE_CHANGE_LIST.md, private repo; room_as_home_20260930.md §7): *"Floor tiles and
// bricks can be used for rhythm and brick-breaker games."* Built standalone first; the tiles are drawn
// from theme custom properties (`--floor-tile`, `--floor-tile-lit`) so the room's own floor can be the
// game later. The arithmetic (beat, judge, flash limit, patterns) is `../rhythm_beat.js`.
//
// ONE SWITCH WORKS BY DEFINITION: the whole game is one kind of press, at the right moment. Any press
// counts - select, next or prev, a key, a tap anywhere on the panel - unless `target` is set to "the
// lit tile", which is a harder game for a pointer.
//
// *** THE TIMING WINDOW DEFAULTS TO GENEROUS (±250 ms), ARGUED. ***
//   FOR generous: a switch is slow to close and slower to close on time - press-to-contact latency is
//   commonly a few hundred milliseconds and, after a brain injury, uneven from press to press. A
//   window a rhythm game for gamers would use (±50-100 ms) would read as "you missed" to someone who
//   pressed on the beat as well as their hand allows. Feeling in time is the point; the first
//   session has to feel like success.
//   AGAINST: at the default 60 bpm, ±250 ms is half of every beat, so a press at a random moment is
//   a hit half the time; a hit is weak evidence of timing. That is why points are off by default
//   (below), why tighter windows are one setting away, and why the window is capped at 40% of the gap
//   between beats (rhythm_beat.js) so at fast tempos "on the beat" still means something. There is
//   also a "my presses land late by" setting, which fixes a steady lateness better than widening.
// A press can only be judged ONCE PER BEAT (the first press nearest a beat is that beat's answer), so
// mashing the switch does not score: each beat's first mashed press lands half a beat early.
//
// *** FLASHING: THE SCREEN'S LIMIT WHEN ONE IS SET, the game's own range when not (2026-10-01). ***
// One tile lights per beat. The tempo tops out at the game's own 300 bpm (rhythm_beat.js argues it);
// a screen with a flash limit (the "Flashing can cause seizures" starting default, or the setting)
// caps it lower - 175 at 3 a second, 115 at 2, 55 at 1 - and slows the hit mark to fit. A hit shows as
// a mark INSIDE the tile that is already lit - never a second light. A limit changed mid-game restarts
// the beat at once. `dev/rhythm_test.html` counts every onset.
// THE WORDS UNDER THE TILES change at most about three times a second at ANY limit (STATUS_GAP_MS):
// that one is readability, not flashing - a line replaced faster than that cannot be read.
//
// HITS ARE SHOWN WITH MORE THAN COLOUR: a lit tile carries a big dot; a hit puts "✓ Hit!" in it; early
// and late say "◀ A little early" / "A little late ▶" under the tiles; the tally is a number.
//
// *** WHERE THE BEAT COMES FROM. *** Default: its own metronome, a click on the audio bus's "Game
// sounds" channel. `game_music.js` has no beat to follow (its ambient bed is a slow drone and a folder's
// tracks have no known tempo), so it is not used here; instead, `beatFrom: 'screen'` follows a tempo
// published on the screen (`tempo.js`, `tempo/value`) when there is one - which is how this game will
// play along with real music once something publishes the tempo of what is playing.
//
// ROUNDS, AND A GAME NOBODY PLAYS COMES TO REST. The beat starts on the first press (a game waiting
// for a press is ordinary; games are settled - CLAUDE.md). A round is a count-in, 16 beats to play,
// then a short rest showing how it went; the next round starts by itself. A round with no press in it
// at all stops the beat, so an empty room does not get a metronome ticking all night.
//
// *** A START BUTTON, AND THE COMPUTER PLAYING MEANWHILE (Mike, 2026-10-02 late). *** It opens waiting
// for Start (`autostart`, off; game_start.js argues it, and it replaces the old `startOn` row - a saved
// "as soon as it is on the screen" still reads as autostart on). Meanwhile the computer taps along
// (game_agent.js), a little off the beat and missing one now and then, SILENT unless `attractSound`, and
// never counted: no score, no points, no stats. Any press starts a real game, and the beat with it. A
// beat that stopped because nobody was playing brings the demo back after `attractAfterMs`.
// PAUSE / PLAY (the bar's button, Space, "pause"): `rhythm/pause` stops the beat; `rhythm/play` starts it
// (or starts the game). The verb map entries are actions.js's (lines handed to its owner).
//
// *** A MAP SOMEBODY BROUGHT (row 2.222; `../beatmap.js` reads it, `../rhythm_song.js` plays it). *** "Open a map..." takes a Beat
// Saber map's zip from this device. Nimrod ships no maps and no songs; the map is held in memory only, is never saved or sent, and
// goes when the panel does. With one opened, a real game plays the SONG instead of the beat, on Design's stage (`../rhythm_stage.js`),
// with the same timing settings; the demo keeps to the silent beat on the tiles. Nobody playing along: the song plays out, then back to Start.
//
// *** A SONG FIRST, NOT THE METRONOME (Mike, 2026-12-27, row 2.861: what was here was *"basically a metronome"*). *** Start plays one of
// Nimrod's own songs (`../rhythm_tracks.js`, made in code) and the next press after it the next one, so one switch goes through them
// all. "Songs" lists them, and the levels in a folder of the person's own (`../rhythm_library.js`), read there and never sent. The beat on
// the tiles is still here ("Start plays: the beat"), for practice and for a tempo on the screen.
//   FOR keeping the beat as the default: every panel already on a screen changes what Start does. AGAINST, and it wins: Mike has played it
//   and it is not the game he asked for, and it is one row back.
// THE KEYS: D, F, J and K are the four lanes (a row), heard only while a song plays, and never a key somebody bound to something else.
// THE TAP-ALONG TEST (`../rhythm_timing.js`) sets "My presses land late by" and "Show the notes later by" from taps.

import { keepStats } from '../kept_stats.js';
import { followPanelSpeaker } from '../speakers.js';
import { readMapZip, whyNot } from '../beatmap.js';
import * as library from '../rhythm_library.js';
import { TRACKS, TRACK_LEVELS, TRACK_RATE, chartOf, sectionsOf, renderTrack, partsOf } from '../rhythm_tracks.js';
import { encodeWav } from '../recorder.js';
import { isMidi, MIDI_ACCEPT } from '../midi_file.js';
import { readMidiSong } from '../midi_song.js';
import { howLate, timingFrom, CHECK_BEAT_MS, CHECK_BEATS, LATE_MIN, LATE_MAX, SHOW_MIN, SHOW_MAX, STEP_MS } from '../rhythm_timing.js';
import { createControlWalk } from '../control_walk.js';
import { mountScene, listScenes } from '../livescene.js';
import { filterWith, searchBoxHTML } from '../sort_filter.js';
import { boundByPerson, isTyping } from '../input_keyboard.js';
import { createSongRun, tileOfNote, targetsFor, lightTimes, WAYS_TO_PLAY, TYPING, WRONG_LETTERS, PLAY_MODE_DEFAULT, LEAD_CHOICES, LEAD_DEFAULT, GAP_CHOICES,
  WAIT_CHOICES, WAIT_DEFAULT, GIVE_UP_CHOICES, GIVE_UP_DEFAULT } from '../rhythm_song.js';
import {
  songFrame, paintFrame, stageLayout, nearestTarget, skinFor, themeAt, overScene, withPieces, piecesReady, arriveFor, NOTE_LEFT_DEFAULT, NOTE_RIGHT_DEFAULT,
  POP_MS, TARGET_LIT_MS, BURST_MS,
} from '../rhythm_stage.js';
import { registerModule } from '../module.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { createPointsLedger } from '../points.js';
import { createGameTones } from '../game_tones.js';
import { SETS, pieceFile } from '../play_pieces.js';
import { signsAt, signsSvg } from '../place_signs.js';
import { BACKDROPS, pickScene, sceneForSong } from '../scene_choice.js';
import { HOME_KEYS, fingerOf, wordNow, wordsToType } from '../typed_words.js';
import { createWordLevel, allowedWords } from '../word_filter.js';
import { createTempoTrail, tempoKey, addTempo, tempoWords, bpmAt, signWords } from '../rhythm_tempo.js';
import { TEMPO_WORTHS, TEMPO_WORTH_DEFAULT } from '../rhythm_score.js';
import { createFollow, levelAfter, FOLLOWS, FASTEST } from '../rhythm_follow.js';
import { hourAt, turnsOf, lookAt, bandFor, LOOKS, BAND_EARLY_MS } from '../rhythm_turns.js';
import { createMidiPlay } from '../midi_in.js';
import { createLiveSong, liveEnough } from '../live_song.js';
import { createPart, asAudio } from '../rhythm_part.js';
import { createJam } from '../rhythm_jam.js';
import { TEMPO_TOPIC, normalizeTempo } from '../tempo.js';
import {
  MAX_BPM, TEMPOS, WINDOWS, LIT_FRACTION, PATTERNS, clampBpm, lightEvery, windowMs, judge,
  roundOf, createPattern, maxBpmFor,
} from '../rhythm_beat.js';
import { flashLimit, maxPerMinute, minFlashPeriodMs, normalizeFlashLimit } from '../flash_limit.js';
import {
  autostartFields, attractFields, startOrWait, createPlayReporter, demoLimitMs, demoReturnMs,
  ATTRACT_DEFAULTS, START_VOICE, START_LINES, ensureStartStyle, startOverlayHtml,
} from '../game_start.js';
import { reducedMotionOf } from '../game_kit.js';
import { gameAgentFor, askAgent } from '../game_agent.js';
import { newWords } from '../browser_translate.js';

export const GAME = 'rhythm';
export const SCORE_LABEL = 'Rhythm: on the beat';

// The line under the tiles changes no more often than this (about three a second), so a burst of
// presses cannot make text flicker. The last word is shown when the gap allows. KEPT WITH NO FLASH
// LIMIT, argued: FOR dropping it, it was born beside the flash rule; AGAINST, and it wins, a line of
// words replaced faster than this cannot be read by anybody, so it is a reading floor, not a flash one.
// At a STRICTER flash limit the gap grows with it (`statusGapMs`).
export const STATUS_GAP_MS = 350;
export const statusGapMs = (limit) => Math.max(STATUS_GAP_MS, minFlashPeriodMs(limit));
// The hit mark INSIDE a lit tile. Under a flash limit it keeps the words' gap, exactly as before; with
// no limit it follows the beat (every hit is marked - the mark is the game's own feedback, and a tile
// can only be lit once a beat anyway).
export const markGapMs = (limit) => (Number.isFinite(normalizeFlashLimit(limit)) ? statusGapMs(limit) : 0);
// Clicks are scheduled this far ahead on the audio clock, so a late frame does not make a late click.
const LOOKAHEAD_MS = 120;
// Endless play (no rounds): the beat stops after this many beats with no press. Argued, not a setting.
export const IDLE_BEATS = 16;
// Tile notes, when sound is 'notes': a major pentatonic from middle C. Any two sound fine together,
// which is the point of a pentatonic - a random pattern still makes a tune rather than a clash.
const NOTES = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
const CLICK = { accent: 1175, beat: 880, ms: 30 };
const HIT_BLIP = { f: 1568, ms: 70 };
// In a song a hit is a tick, like a stick on a rim: a note of its own would be out of tune with most songs.
const SONG_TICK = { perfect: 2600, great: 2200, good: 1900, ms: 22 };
const LANE_KEYS = 'DFJK';                // both hands resting on a keyboard, the four most rhythm games use
/** Four different keys from what somebody typed, or the usual four. PURE. */
export function laneKeysOf(raw) {
  const k = [...new Set(String(raw || '').toLowerCase().replace(/[^a-z0-9;,./'[\]\\-]/g, ''))];
  return k.length === 4 ? k : [...LANE_KEYS.toLowerCase()];
}
/**
 * Each target's key, left to right. Three, six and eight have keys of their own: three beside each other; the home row with one more on
 * each side; and for eight the two sets everybody knows, W A S D and the arrows, in the order they are drawn (left, down, up, right). PURE.
 */
export function keysFor(mode, raw) {
  if (mode === 'three') return ['f', 'g', 'h'];
  if (mode === 'six') return ['s', 'd', 'f', 'j', 'k', 'l'];
  // Sixteen lie across the keyboard as they do across the screen: Q is a little left of A, A of W, and so on, left hand and then right.
  if (mode === 'sixteen') return [...'qawsedrfujikolp;'];
  if (mode === TYPING) return [...HOME_KEYS];
  if (mode === 'eight') return ['a', 's', 'w', 'd', 'arrowleft', 'arrowdown', 'arrowup', 'arrowright'];
  return laneKeysOf(raw);
}
const KEY_WORDS = { arrowleft: '←', arrowdown: '↓', arrowup: '↑', arrowright: '→' };
// The list draws this many of somebody's levels at a time: a Pi lays out a few hundred buttons in good time, a few thousand it does not.
const LIST_PAGE = 60;

// What can play the tune or the chords, by rhythm_tracks.js's own names (VOICES).
const INSTRUMENTS = [{ value: 'song', label: 'The song\'s own' }, { value: 'bell', label: 'Bells' }, { value: 'square', label: 'An old video game' }, { value: 'saw', label: 'A buzzy synth' },
  { value: 'pad', label: 'A soft, slow synth' }, { value: 'bass', label: 'A bass' }, { value: 'spoon', label: 'Spoons' }, { value: 'tub', label: 'A washtub' }];
export const DEFAULTS = Object.freeze({
  tempo: 60,              // one beat a second
  window: 'generous',
  pressOffset: 0,
  tiles: 4,               // one per beat of a 4/4 bar, so the walk is a bar
  pattern: 'walk',        // predictable first: you can see which tile is next
  target: 'any',
  countIn: 4,
  roundBeats: 16,
  restBeats: 4,
  sound: 'click',         // a click is the clearest timing cue; 'notes' is more musical
  hitSound: true,
  beatFrom: 'own',
  // game_start.js argues these: it waits for Start, and the computer taps along meanwhile, silently.
  autostart: false,
  autostartAlone: 'same',
  ...ATTRACT_DEFAULTS,
  stopWhenIdle: true,
  // *** A GOOD ROUND PAYS NOTHING BY DEFAULT. *** Both sides:
  //   FOR paying: a round on the beat is a real achievement, and points.js pays for achievement.
  //   AGAINST, and it wins for the default: with the generous window a random presser hits half the
  //   beats, so a "good round" is partly luck; paying for it by default puts luck in the economy.
  //   So a setting pays Play points for a round with at least `goodRoundPct` on the beat.
  roundPoints: 0,
  goodRoundPct: 75,
  // A map somebody brought (rhythm_song.js argues all three).
  playMode: PLAY_MODE_DEFAULT,
  minGapMs: 0,
  leadMs: LEAD_DEFAULT,
  noteArrive: 'auto',
  noteLeft: NOTE_LEFT_DEFAULT,
  noteRight: NOTE_RIGHT_DEFAULT,
  // The song waits for each press: off, and its wait and give-up count (rhythm_song.js argues all three).
  songWaits: false,
  songWaitMs: WAIT_DEFAULT,
  songGiveUp: GIVE_UP_DEFAULT,
  startWith: 'song',
  ownSong: TRACKS[0].id,
  ownLevel: 'Easy',
  // The player is part of the music, on Nimrod's own songs (rhythm_part.js argues both).
  missedNote: 'soft',
  missesDull: true,
  jam: false,
  pressSound: 'song',            // or a kit of the Drum pads panel, by its name (rhythm_sampler.js)
  // *** THE SONG'S SPEED FOLLOWS THE PLAYER, on Nimrod's own songs (rhythm_follow.js), and that is the default. ***
  //   FOR 'same': a song always sounds as it was written, and a best score was always made at one speed.
  //   FOR 'both': a level that is too hard is not fixed by a slower song alone. AGAINST it: somebody chose Easy for a reason.
  //   FOR 'speed', and it wins: Mike asked for it, a song that eases off helps most the person least likely to find a setting, and it goes
  //   no further than a quarter. The score is not changed for the speed: a slower song that also scored less would be told off twice.
  follow: 'speed',
  signs: 'place',
  // Percents of the song's own tempo. 125: rhythm_follow.js says why a quarter.
  startTempo: 100,
  topTempo: FASTEST,
  tuneSound: 'song',
  chordSound: 'song',
  tempoWorth: TEMPO_WORTH_DEFAULT,       // why, in rhythm_score.js
  laneKeys: LANE_KEYS,
  // Typing (rhythm_song.js argues the wrong letter). The words go with the level: easy songs have short, everyday ones.
  wrongLetter: 'ignore',
  typeWords: 'level',
  showLate: 0,
  // Each song in a place of its own. FOR the theme's own scene: it matches the rest of the screen. AGAINST, and it decides it: every song then
  // looks the same, and Mike asked for them to differ. Whoever has chosen the theme's scene keeps it.
  backdrop: 'song',
  backdropMotion: 'gentle',
  backdropShift: 'slow',
  // The band changes where the song turns (rhythm_turns.js). FOR the song as it was written: it is what people know. AGAINST, and it decides it:
  // Mike asked for it, the same tune three ways is less of the same, and one press here puts it back.
  bandShift: 'turns',
  pieces: 'theme',
  // The button is there by default, FOR: nobody finds a feature that is off. AGAINST: a screen nobody brings a map to carries a button
  // it will not use, and a system file picker is a poor thing to open by accident on a kiosk. So it is a row.
  mapButton: true,
});

const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'Beats hit this round. A Scoreboard on the same screen can show it instead.' }),
  { key: 'startWith', label: 'Start plays', kind: 'choice', default: 'song', level: 'essential',
    options: [{ value: 'song', label: 'A song' }, { value: 'beat', label: 'A beat on the tiles' }] },
  { key: 'ownSong', label: 'Which song Start plays', kind: 'choice', default: TRACKS[0].id, level: 'essential',
    options: TRACKS.map((t) => ({ value: t.id, label: `${t.title} (${t.feel.toLowerCase()})` })), note: 'The next press after a song plays the next one.' },
  { key: 'ownLevel', label: 'How hard those songs are', kind: 'choice', default: 'Easy', level: 'essential',
    options: TRACK_LEVELS.map((v) => ({ value: v, label: v })) },
  { key: 'tempo', label: 'Speed of the beat', kind: 'choice', default: 60, level: 'essential',
    // A speed that flashes more than three times a second says so where it is chosen (row 2.124, 2026-10-25): told, not
    // stopped - the photosensitivity setting is what limits it (Mike: not restricted by default).
    options: TEMPOS.map((b) => ({ value: b, label: `${b} a minute${b === 60 ? ' (one a second)' : b > 180 ? ' (flashes more than three times a second)' : ''}` })),
    note: `Up to ${MAX_BPM} a minute. If the screen has a flashing `
      + `limit, the beat slows to fit. A limit of 3 a second allows ${maxBpmFor(3)} a minute. 2 a second allows ${maxBpmFor(2)}. 1 a second allows ${maxBpmFor(1)}.` },
  { key: 'window', label: 'How close to the beat counts', kind: 'choice', default: 'generous', level: 'essential',
    options: [
      { value: 'tight', label: 'Close (a tenth of a second)' }, { value: 'normal', label: 'Fairly close' },
      { value: 'generous', label: 'Generous (a quarter of a second)' }, { value: 'very-generous', label: 'Very generous' },
    ] },
  { key: 'pressOffset', label: 'My presses land late by', kind: 'number', default: 0, min: LATE_MIN, max: LATE_MAX, step: STEP_MS, unit: 'thousandths of a second', level: 'standard',
    note: 'For a slow switch or a Bluetooth speaker. It moves "on the beat" to where the presses really land. "Check my timing", under Songs, sets it for you.' },
  { key: 'showLate', label: 'Show a song\'s notes later by', kind: 'number', default: 0, min: SHOW_MIN, max: SHOW_MAX, step: STEP_MS, unit: 'thousandths of a second', level: 'advanced',
    note: 'So a note lands when you hear it. "Check my timing" sets it for you.' },
  { key: 'tiles', label: 'Tiles', kind: 'choice', default: 4, level: 'standard',
    options: [3, 4, 5, 6, 8].map((v) => ({ value: v, label: String(v) })) },
  { key: 'pattern', label: 'Which tile lights next', kind: 'choice', default: 'walk', level: 'standard',
    options: [
      { value: 'walk', label: 'Along the row, left to right' }, { value: 'bounce', label: 'Along and back' },
      { value: 'random', label: 'Any tile (never the same one twice in a row)' },
    ] },
  { key: 'target', label: 'What counts as a press', kind: 'choice', default: 'any', level: 'standard',
    options: [{ value: 'any', label: 'Any press, anywhere (one switch)' }, { value: 'tile', label: 'Touching the lit tile' }],
    note: 'A switch or a key always counts. This choice is for touch or a mouse.' },
  { key: 'roundBeats', label: 'Beats in a round', kind: 'choice', default: 16, level: 'standard',
    options: [{ value: 8, label: '8' }, { value: 16, label: '16' }, { value: 32, label: '32' }, { value: 0, label: 'No rounds: keep going' }] },
  { key: 'countIn', label: 'Beats to get ready before a round', kind: 'choice', default: 4, level: 'advanced',
    options: [2, 4, 8].map((v) => ({ value: v, label: String(v) })) },
  { key: 'restBeats', label: 'Rest between rounds (beats)', kind: 'choice', default: 4, level: 'advanced',
    options: [2, 4, 8].map((v) => ({ value: v, label: String(v) })) },
  { key: 'sound', label: 'The beat sounds like', kind: 'choice', default: 'click', level: 'standard',
    options: [{ value: 'click', label: 'A click' }, { value: 'notes', label: 'A note for each tile' }, { value: 'off', label: 'Nothing: lights only' }] },
  { key: 'hitSound', label: 'A sound for a hit', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off' },
  { key: 'missedNote', label: 'A note in the song you do not press', kind: 'choice', default: 'soft', level: 'standard',
    options: [{ value: 'soft', label: 'Plays softly' }, { value: 'silent', label: 'Does not play' }, { value: 'whole', label: 'Plays as usual: keep the song whole' }],
    note: 'In Nimrod\'s own songs, the note you press is the note in the song. A level you bring is one recording, so it always plays whole.' },
  { key: 'missesDull', label: 'Missing a few in a row makes the music duller', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off',
    note: 'It opens up again as soon as you hit two. Not used when the song is kept whole.' },
  { key: 'jam', label: 'Just play along, with no score', default: false, level: 'essential', onLabel: 'On', offLabel: 'Off',
    note: 'In Nimrod\'s own songs, the tune is left out and the buttons are yours to play, low notes on the left. With one button, each press plays the next note of the tune. The song goes round until a whole time through with no press. A device too slow to play songs live gets the usual game.' },
  { key: 'pressSound', label: 'What your presses play', kind: 'choice', default: 'song', level: 'standard',
    options: [{ value: 'song', label: 'The song\'s own notes' }, { value: 'kit:drums', label: 'Drums' }, { value: 'kit:junk', label: 'Junkyard' }, { value: 'kit:marimba', label: 'Marimba notes' }],
    note: 'A sampler: each button is a pad, in Nimrod\'s own songs. Kits you made in Drum pads, with your own recordings, are under Songs. With one button, the pad goes with how high the tune is. Not used on a device too slow to play songs live.' },
  { key: 'follow', label: 'As you do well, a song gets', kind: 'choice', default: 'speed', level: 'standard',
    options: [{ value: 'speed', label: 'A little faster, and slower when you miss' }, { value: 'both', label: 'The same, and the next song can be harder or easier' }, { value: 'same', label: 'No different' }],
    note: 'For Nimrod\'s own songs. The speed goes up or down by a quarter at most, and the notes stay in tune. How close to the beat counts stays the same. On a device too slow to play songs live, only the next song changes. Not used when the song waits for you.' },
  { key: 'startTempo', label: 'A song starts at', kind: 'number', default: 100, min: 50, max: 200, step: 5, level: 'standard',
    note: 'Percent of its own tempo. 100 is as it was written. For Nimrod\'s own songs, on a device fast enough to play them live.' },
  { key: 'topTempo', label: 'The fastest a song gets', kind: 'number', default: FASTEST, min: 100, max: 200, step: 5, level: 'standard',
    note: 'Percent of its own tempo, too. A higher one leaves out notes that would come too close together at that speed.' },
  { key: 'tuneSound', label: 'What plays the tune', kind: 'choice', default: 'song', level: 'standard',
    options: INSTRUMENTS, note: 'In Nimrod\'s own songs. One you choose here plays all the way through.' },
  { key: 'chordSound', label: 'What plays the chords', kind: 'choice', default: 'song', level: 'standard', options: INSTRUMENTS },
  { key: 'tempoWorth', label: 'Points when a song is going faster', kind: 'choice', default: TEMPO_WORTH_DEFAULT, level: 'standard',
    options: [{ value: 'more', label: 'A good deal more: 5% faster is about 10% more' }, { value: 'even', label: 'As much more as it is faster' }, { value: 'none', label: 'The same at any speed' }],
    note: 'A song slower than usual never scores less for it. Changed during a song, it counts from the next one.' },
  { key: 'beatFrom', label: 'Where the beat comes from', kind: 'choice', default: 'own', level: 'advanced',
    options: [{ value: 'own', label: 'Its own metronome' }, { value: 'screen', label: 'A tempo on this screen, when there is one' }],
    note: 'A tempo faster than the limit lights a tile on every 2nd (or 4th) beat.' },
  ...autostartFields({ on: false }),
  ...attractFields({ on: true, sound: true }),
  { key: 'stopWhenIdle', label: 'A round with no presses', default: true, level: 'advanced',
    onLabel: 'Stops the beat', offLabel: 'Keeps going' },
  { key: 'roundPoints', label: 'Inside points for a good round', kind: 'number', default: 0, min: 0, max: 10, step: 1,
    level: 'advanced', note: '0 means rounds pay nothing.' },
  { key: 'goodRoundPct', label: 'A good round is at least', kind: 'choice', default: 75, level: 'advanced',
    options: [50, 75, 90, 100].map((v) => ({ value: v, label: `${v}% on the beat` })) },
  { key: 'mapButton', label: 'Opening maps from this device', default: true, level: 'standard', onLabel: 'Shown', offLabel: 'Hidden',
    note: 'Plays MIDI songs (.mid) and Beat Saber maps from this device, one file or a folder of them. They stay on this device.' },
  { key: 'playMode', label: 'How to play a song', kind: 'choice', default: PLAY_MODE_DEFAULT, level: 'standard',
    options: [
      { value: 'one', label: 'One button: any press, for every note' },
      { value: 'two', label: 'Two buttons: the map\'s two colours, left and right' },
      { value: 'three', label: 'Three lanes' },
      { value: 'four', label: 'Four lanes, as a map has them' },
      { value: 'six', label: 'Six: three for each hand' },
      { value: 'eight', label: 'Eight: each hand, and every way to cut' },
      { value: 'sixteen', label: 'Sixteen: each hand, and the slanted cuts too' },
      { value: TYPING, label: 'Typing: every note is a letter of a word' },
    ],
    note: 'For two buttons, Back is left and Next is right, and so are the two mouse buttons. A single switch always counts. A map with more is folded down to fit.' },
  { key: 'laneKeys', label: 'The four lanes\' keys, left to right', kind: 'text', default: LANE_KEYS, level: 'standard', maxLength: 8,
    note: 'Four different keys. With two buttons, the first two are left and the last two are right.' },
  { key: 'wrongLetter', label: 'Typing: a letter that was not asked for', kind: 'choice', default: 'ignore', level: 'standard',
    options: [{ value: 'ignore', label: 'Does nothing: try again' }, { value: 'miss', label: 'Is a miss' }], appliesWhen: (v) => v.playMode === TYPING },
  { key: 'typeWords', label: 'Typing: the words', kind: 'choice', default: 'level', level: 'standard',
    options: [{ value: 'level', label: 'Longer on a harder level' }, { value: 'short', label: 'Short: three or four letters' }, { value: 'any', label: 'Any length' }], appliesWhen: (v) => v.playMode === TYPING,
    note: 'Which words may be used at all is "Words the games may use", in the screen\'s own settings.' },
  { key: 'noteArrive', label: 'How a song\'s notes arrive', kind: 'choice', default: 'auto', level: 'standard',
    options: [
      { value: 'auto', label: 'Slide in, unless this device asks for less motion' },
      { value: 'slide', label: 'Slide in' },
      { value: 'ring', label: 'Nothing moves: a ring fills' },
    ] },
  { key: 'backdrop', label: 'The place you play in', kind: 'choice', default: 'song', level: 'essential',
    note: 'Only for this game. "Place", at the top of the game, changes it too.',
    options: [{ value: 'song', label: 'Each song has its own' }, { value: 'theme', label: 'The scene this screen\'s theme has' }, { value: 'clear', label: 'My own background' }, { value: 'plain', label: 'Plain and dark' }, ...listScenes()] },
  { key: 'signs', label: 'The tempo and score while you play', kind: 'choice', default: 'place', level: 'standard',
    options: [{ value: 'place', label: 'On signs in the place' }, { value: 'screen', label: 'In words along the bottom' }, { value: 'off', label: 'Not shown' }],
    note: 'Where there is no room for a sign, or the place has none, it is in words along the bottom.' },
  { key: 'backdropMotion', label: 'How much that scene moves', kind: 'choice', default: 'gentle', level: 'standard',
    options: [{ value: 'gentle', label: 'The usual' }, { value: 'calm', label: 'Slower' }, { value: 'still', label: 'Not at all' }],
    note: 'It is still by itself on a device that asks for less motion.' },
  { key: 'bandShift', label: 'As a song goes on, its instruments', kind: 'choice', default: 'turns', level: 'standard',
    options: [{ value: 'turns', label: 'Change where the song does' }, { value: 'same', label: 'Stay the same' }],
    note: 'In Nimrod\'s own songs, on a device fast enough to play them live. The notes stay the same.' },
  { key: 'backdropShift', label: 'The place behind a song changes', kind: 'choice', default: 'slow', level: 'standard',
    options: [{ value: 'slow', label: 'With each song, and slowly from day to evening' }, { value: 'song', label: 'With each song' }, { value: 'same', label: 'Not at all' }],
    note: 'For the scenes with a path, except the castle, which keeps the time of day.' },
  { key: 'pieces', label: 'The buttons and blocks', kind: 'choice', default: 'theme', level: 'standard',
    options: [{ value: 'theme', label: 'Things from the scene, where it has them' }, { value: 'simple', label: 'Plain circles and diamonds' }],
    note: 'Steampunk has gears, the castle has knights, and Halloween has a graveyard path. Left is round and right has four points in all of them.' },
  { key: 'noteLeft', label: 'The color of left notes (circles)', kind: 'color', default: NOTE_LEFT_DEFAULT, level: 'advanced',
    note: 'Left as it is, a theme may use its own.' },
  { key: 'noteRight', label: 'The color of right notes (diamonds)', kind: 'color', default: NOTE_RIGHT_DEFAULT, level: 'advanced',
    note: 'Left as it is, a theme may use its own.' },
  { key: 'minGapMs', label: 'Shortest time between notes in a song', kind: 'choice', default: 0, level: 'advanced',
    options: GAP_CHOICES.map((v) => ({ value: v, label: v ? `${v / 1000} seconds` : 'Worked out from "How close to the beat counts"' })),
    note: 'A busy map plays fewer notes. A note left out is not counted. A flashing limit on the screen can make this longer.' },
  { key: 'leadMs', label: 'How early a song\'s notes show', kind: 'choice', default: LEAD_DEFAULT, level: 'standard',
    options: LEAD_CHOICES.map((v) => ({ value: v, label: `${v / 1000} seconds` })),
    note: 'Longer gives more warning. Shorter is harder.' },
  { key: 'songWaits', label: 'A song waits for each press', default: false, level: 'standard', onLabel: 'Waits', offLabel: 'Plays on',
    note: 'For a player who cannot keep time: the song stops on each note until a press comes, then goes on.' },
  { key: 'songWaitMs', label: 'How long a song waits on a note', kind: 'choice', default: WAIT_DEFAULT, level: 'advanced',
    options: WAIT_CHOICES.map((v) => ({ value: v, label: `${v / 1000} seconds` })),
    note: 'Then the note is missed and the song goes on.' },
  { key: 'songGiveUp', label: 'Notes in a row with no press before a song stops waiting', kind: 'choice', default: GIVE_UP_DEFAULT,
    level: 'advanced', options: GIVE_UP_CHOICES.map((v) => ({ value: v, label: String(v) })),
    note: 'Then the song plays to its end. A press makes it wait again.' },
];

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const oneOf = (v, list, dflt) => (list.includes(v) ? v : dflt);

export const VERDICT_WORDS = Object.freeze({ hit: '✓ On the beat!', early: '◀ A little early', late: 'A little late ▶',
  wrong: '✗ That tile was not lit' });

registerModule(
  { type: GAME, title: 'Rhythm tiles', core: 'new', routesSound: true, everyFrame: true,   /* redraws every frame: the theme scene holds still behind it by default (scene_behind.js) */
    canFlash: true,   // row 2.124: up to five beats a second with no limit set (flash_warning.js shows a note, once)
    description: 'Notes come to a target as a song plays; press as each one lands. One switch, two buttons, four keys, a mouse or touch, or typing words. '
      + 'It comes with its own songs, and it can play Beat Saber maps from a folder on your own device. It keeps to the screen\'s flashing limit when one is set.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: START_VOICE },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const audio = ctx.audio || null;
    const rand = ctx.rand || Math.random;
    // THE CLOCK IS INJECTABLE (a hidden document never fires animation frames). Wall-clock time by
    // default, because a screen tempo's origin (tempo.js) is wall-clock time.
    const clock = ctx.clock || (() => {
      const raf = typeof requestAnimationFrame === 'function';
      return {
        now: () => Date.now(),
        request: (cb) => (raf ? requestAnimationFrame(cb) : setTimeout(() => cb(Date.now()), 16)),
        cancel: (h) => { if (raf) cancelAnimationFrame(h); else clearTimeout(h); },
      };
    })();
    const reducedMotion = reducedMotionOf(ctx);

    let cfg = { ...DEFAULTS };
    let screenTempo = null;        // the last tempo/value heard
    let run = null;                // { origin, interval, k0, meter, tileOf, windowMs, window }
    let lastSeen = -1;             // the last beat index handled
    let lastSounded = -1;          // the last beat index a click was scheduled for
    let judged = new Map();        // k -> 'hit' | 'early' | 'late' | 'wrong' | 'miss'
    let round = null;              // { index, hits, presses, beats }
    let lastResult = null;         // { hits, beats } of the round just finished
    let lit = null;                // { k, tile, until }
    let streak = 0;
    let quietBeats = 0;            // endless play: beats since the last press
    let stats = { bestRound: 0, rounds: 0 };
    let armed = false;
    let dead = false, hidden = false;
    let loopHandle = null;
    let status = '', statusAt = -1e9, statusWant = '';
    let markedK = null, lastMarkAt = -1e9;
    let rootEl = null, tilesEl = null, sayEl = null, scoreEl = null, tileEls = [];
    let score = null, ledger = null, tones = null, unSpeaker = null;   // the panel's own speaker (speakers.js followPanelSpeaker)
    // ---- waiting for Start, and the demo (game_start.js, game_agent.js) ----
    let started = true;           // false: the Start button is up; a run, if any, is the demo's (`run.demo`)
    let demo = false;             // the computer is tapping along
    let demoAt = 0;               // when this demo began (the game's clock)
    let demoRested = false;       // it ran its time: the tiles go still, Start stays
    let demoMemory = {};
    let agent = null;
    let restTimer = null;
    let overlayEl = null, lastOverlay = null;
    // ---- a map somebody brought: memory only (rhythm_song.js) ----
    let map = null;               // { name, read, info, picked, notes, url, problem }
    let song = null;              // the song playing; `run` is null meanwhile
    let songLimit = null;         // the flash limit it was started under
    let sinkId = null;            // the panel's speaker
    let mapEl = null, fileEl = null, diffsEl = null, forgetEl = null, openEl = null, mapSayEl = null, easeEl = null;
    let stageEl = null, stageSkin = null, stageFrom = 0, stageFrame = null, stageFrameTick = 0, stagePainted = false;
    let targetLitAt = [], lastTargetLitAt = -1e9, pops = [], bursts = [];
    let backSeed = 0, backUsed = false;  // which arrangement of a made place, and whether a song has been played in front of it
    let backEl = null, backdrop = null;   // the scene behind a song (livescene.js), mounted the first time a song shows
    let demoStage = null;         // the computer playing a song, silently, while it waits for Start: { notes, lights, from }
    let loading = null;           // a song of Nimrod's being made: the press that asked for it is still being answered
    let nextOwn = null;           // the song after the one just played
    let check = null;             // the tap-along test: { part: 'ear' | 'eye', from, taps, ear, notes, lights }
    // ---- the list of songs, and the person's own levels ----
    const lib = ctx.rhythmLibrary || library;
    let songsEl = null, resultEl = null, songsOpen = false, walk = null, choosing = '';     // choosing a place: 'list' from the songs, 'top' from the button above
    let own = { state: 'none', dir: null, levels: [], more: false, said: '', busy: false, asked: false }, scan = 0, find = '', shown = LIST_PAGE;
    const fingers = new Set();    // what is held down now, so leaving the page lets all of it go
    const readZip = ctx.readMapZip || readMapZip;
    const makeSongAudio = ctx.makeSongAudio || null;
    // A song of Nimrod's is played LIVE (live_song.js) where the device can keep up, so a press can be its note; if not, mixed whole.
    const makeLiveSong = ctx.makeLiveSong || (makeSongAudio ? null : createLiveSong);
    let pads = null, padsAsked = null, sampler = null, struck = null, midi = null;     // the kits, once wanted (rhythm_sampler.js); the song on one; the real pad just hit
    const kitOn = () => cfg.pressSound !== 'song';
    const wantsLive = () => cfg.jam || kitOn() || cfg.missedNote !== 'whole';
    let band = null, turns = null;                           // who is playing: { song, lead, look }; when the song turns, in ms (rhythm_turns.js)
    let signsSaid = '';     // what the signs in the place say now (place_signs.js)
    let trail = null;       // the tempo of the song playing, written down (rhythm_tempo.js)
    let follow = null, followFrom = null, nextLevel = null;     // how somebody is doing (rhythm_follow.js); where the next song starts from (null: the setting); its level, if not the one chosen
    let jam = null;                          // playing along (rhythm_jam.js), while one is on
    let words = null, wordsAsked = null, wordLevel = null, typedAt = -1e9;      // to type: word -> how common, once wanted; when the last letter was typed
    let liveOk = null, part = null;          // null: not asked yet; false once it could not, for as long as this panel is here
    // Not before a press: a browser keeps a live song silent and its clock still until then, and the mixed one says so (`start` below).
    // Two kinds of song are notes and can be: Nimrod's own (`own`), and a MIDI file of somebody's (`parts`). A recording cannot.
    const isNotes = (m) => !!(m?.own || m?.parts);
    const songParts = (m) => m.parts || partsOf(m.own);
    const bpmOfSong = (m) => (m?.parts ? Math.round(m.parts.bpm) : TRACKS.find((x) => x.id === m?.own)?.bpm || 0);
    const playsLive = () => isNotes(map) && liveOk === true && armed && !!makeLiveSong && (wantsLive() || !map.url);
    const songSink = { setSink(id) { sinkId = id; song?.setSink(id); } };
    const mapReady = () => (!!map?.url || playsLive()) && !!map.notes?.length;
    const report = createPlayReporter(bus, ctx);
    const setT = typeof ctx.setTimer === 'function' ? ctx.setTimer : (fn, ms) => setTimeout(fn, ms);
    const clearT = typeof ctx.clearTimer === 'function' ? ctx.clearTimer : (h) => clearTimeout(h);
    const demoRun = () => !!run && run.demo === true;
    const songFirst = () => cfg.startWith !== 'beat';
    const startLine = () => (choosing ? 'Pick a place.' : songsOpen ? 'Pick a song.' : demo && !demoRested ? START_LINES.demo : START_LINES.still);

    const now = () => clock.now();
    const beatAt = (k) => run.origin + k * run.interval;
    // THE SCREEN'S FLASH LIMIT, read fresh each time (the kiosk supplies a getter).
    const limitNow = () => flashLimit(ctx);
    const tempoNow = () => {
      const limit = limitNow();
      if (cfg.beatFrom === 'screen' && screenTempo) {
        const every = lightEvery(screenTempo.bpm, limit);
        return { bpm: screenTempo.bpm / every, origin: screenTempo.origin, meter: screenTempo.meter || 4, every, limit };
      }
      return { bpm: clampBpm(cfg.tempo, limit), origin: null, meter: 4, every: 1, limit };
    };

    // ---- the line under the tiles, never more than three changes a second ----------------------
    function wantStatus(text) {
      // Waiting for Start, the words say so and nothing else: the demo's verdicts are not the person's.
      statusWant = started && !songsOpen ? text : startLine();
      flushStatus();
    }
    function flushStatus() {
      if (statusWant === status || !sayEl) return;
      const t = now();
      if (t - statusAt < statusGapMs(limitNow())) return;   // shown on a later frame
      status = statusWant; statusAt = t;
      sayEl.textContent = status;
    }

    // ---- sound -------------------------------------------------------------------------------------
    function scheduleClicks(t) {
      if (!run || !armed || cfg.sound === 'off' || !tones) return;
      if (run.demo && cfg.attractSound !== true) return;     // the demo is silent unless asked
      let k = Math.max(lastSounded + 1, run.k0);
      for (; beatAt(k) - t < LOOKAHEAD_MS; k++) {
        const rel = k - run.k0;
        const info = roundOf(rel, rounds());
        if (info.phase === 'count' || info.phase === 'play') {
          const inSec = Math.max(0, (beatAt(k) - t) / 1000);
          if (cfg.sound === 'notes') tones.tone(NOTES[run.tileOf(rel) % NOTES.length], 180, { type: 'triangle', level: 0.6, inSec });
          else tones.tone(rel % run.meter === 0 ? CLICK.accent : CLICK.beat, CLICK.ms, { type: 'triangle', level: 0.7, inSec });
        }
        lastSounded = k;
      }
    }

    const rounds = () => ({ countIn: Number(cfg.countIn) || 0, roundBeats: Number(cfg.roundBeats) || 0,
      restBeats: Number(cfg.restBeats) || 0 });

    // ---- start and stop ----------------------------------------------------------------------------
    function start({ demo: isDemo = false } = {}) {
      if (dead) return;
      if (!isDemo && mapReady() && !map.own) { startSong(); return; }
      if (!isDemo && songFirst()) { playOwn(nextOwn || cfg.ownSong, nextLevel || cfg.ownLevel); return; }
      const tp = tempoNow();
      const interval = 60000 / tp.bpm;
      const t = now();
      let origin, k0;
      if (tp.origin != null) {
        // Follow the screen's grid: this run's first beat is the next of ITS beats (every nth).
        origin = tp.origin; k0 = Math.floor((t - origin) / interval) + 1;
      } else { origin = t + interval; k0 = 0; }   // own beat: the first one a beat from now
      run = { origin, interval, k0, limit: tp.limit, meter: Math.max(1, Math.round(tp.meter / tp.every)) || 4,
        tileOf: createPattern(cfg.pattern, cfg.tiles, Math.floor(rand() * 1e9) + 1), demo: !!isDemo };
      lastSeen = k0 - 1; lastSounded = k0 - 1;
      judged = new Map(); round = null; lit = null; streak = 0; quietBeats = 0;
      tones?.setActive(armed && cfg.sound !== 'off' && (!isDemo || cfg.attractSound === true));
      if (!isDemo) { clearRest(); report(true); }
      render('start');
      ensureLoop();
    }
    function stop(reason = '') {
      const real = !!run && !run.demo;
      run = null; lit = null; round = null;
      stopLoop();
      tones?.setActive(false);
      if (real) report(false);
      // A beat nobody was playing: the demo comes back after a while (`attractAfterMs`).
      if (real && reason === 'idle') scheduleDemo();
      render(reason);
      ensureLoop();                  // only if the words under the tiles are still waiting their turn
    }
    const restart = () => {
      if (song) { stopSong(); startSong(); return; }
      if (run) { const a = armed; const d = run.demo; stop(); armed = a; start({ demo: d }); }
    };

    // ---- a song ----------------------------------------------------------------------------------------
    function startSong() {
      if (dead || !mapReady()) return;
      if (cfg.playMode === TYPING && !words) { getWords().then(() => { if (!dead && !hidden && !song && started && !songsOpen && mapReady()) startSong(); }); return; }
      if (run) stop();
      songLimit = limitNow();
      let live = null;
      if (playsLive()) { try { live = makeLiveSong({ id: map.own || 'midi', ...(map.parts ? { song: map.parts } : {}), volume: 1, ...(audio?.effects ? { fx: audio.effects() } : {}) }); } catch (err) { console.error('rhythm: live song', err); } }
      if (!live && !map.url) { playMixed(); return; }
      const jamming = cfg.jam === true && !!live;
      const follows = isNotes(map) && !jamming && cfg.songWaits !== true;      // a song that waits is always on time
      const made = createSongRun({ url: map.url, notes: jamming ? [] : map.notes, mode: cfg.playMode, window: cfg.window,
        offsetMs: Number(cfg.pressOffset) || 0, gapMs: Number(cfg.minGapMs) || 0, leadMs: Number(cfg.leadMs) || 0, flashLimit: songLimit,
        audio, audioId: `${GAME}:song:${ctx.instanceId || 'rh'}`, onEnded: songEnded, onFailed: songFailed,
        waits: cfg.songWaits === true && !jamming, waitMs: Number(cfg.songWaitMs) || WAIT_DEFAULT, giveUpAfter: Number(cfg.songGiveUp) || GIVE_UP_DEFAULT,
        ...(live && follows ? { speed: () => follow?.state().speed ?? 1, fastest: topNow() / 100, tempoWorth: cfg.tempoWorth } : {}),
        ...typingOf(TRACK_LEVELS.indexOf(map.info?.difficulties?.[map.picked]?.difficulty)),
        wallNow: now, smooth: !live, onHeld: (i, share) => part?.held(i, share),
        onWait: () => { if (song === made) { wantStatus('Waiting for a press'); ensureLoop(); } },
        onWaitOver: (i, why) => { if (song === made && why === 'timeout') { wantStatus(`Playing ${map?.name || ''}`); ensureLoop(); } },
        onGiveUp: () => { if (song === made) { wantStatus('Playing on. A press makes it wait again.'); ensureLoop(); } },
        ...(live ? { makeAudio: () => asAudio(live) } : makeSongAudio ? { makeAudio: makeSongAudio } : {}) });
      song = made; hitLetters.clear();
      jam = jamming ? createJam({ song: live, parts: songParts(map), buttons: targetsFor(cfg.playMode), lookBack: Number(cfg.leadMs) || LEAD_DEFAULT }) : null;
      part = live && !jam && cfg.missedNote !== 'whole' ? createPart({ song: live, asked: made.view().notes, missedNote: cfg.missedNote, dulls: cfg.missesDull !== false }) : null;
      sampler = live && kitOn() && pads ? pads.sampler(cfg.pressSound, { song: live, lead: songParts(map).lead, buttons: targetsFor(cfg.playMode) }) : null;
      follow = follows ? createFollow({ total: made.view().notes.length, from: followFrom ?? startNow() / 100, home: startNow(), fastest: topNow(), moves: cfg.follow !== 'same', set: live ? (x) => live.speed(x) : null }) : null;
      trail = follow && live ? createTempoTrail(map.own ? sectionsOf(map.own) : { starts: [0] }) : null;       // a song that cannot change speed has no tempo to keep
      turns = map.own && !jam ? turnsOf(map.own) : null;
      band = live && !jam ? { song: live, lead: songParts(map).lead, look: 0, key: '0,song,song' } : null;
      playBand(0);                     // somebody's own choice of instruments, from the first note
      if (sinkId != null) song.setSink(sinkId);
      // The first song has the place as it was made, which is also what was up before Start; each one after has it arranged another way.
      if (backUsed && cfg.backdropShift !== 'same') newPlace();
      backUsed = true;
      paintSkin();
      stageFrom = 0; stageFrame = null; stagePainted = false; targetLitAt = []; pops = []; bursts = []; demoStage = null; check = null; showResult(null);
      judged = new Map(); lit = null; streak = 0; lastResult = null;
      round = { index: 0, hits: 0, presses: 0, beats: song.state().total };
      tones?.setActive(armed && cfg.hitSound === true);
      clearRest();
      report(true);
      status = ''; statusAt = -1e9;
      sayMap('');
      wantStatus(jam ? `Play along with ${map.name}` : `Playing ${map.name}`);
      render();
      ensureLoop();
      Promise.resolve(made.start()).then((r) => {
        if (song !== made || r?.ok) return;
        if (live) { stopSong(); playMixed(); return; }
        wantStatus(r?.reason === 'no-audio' ? 'This screen cannot play the song.' : 'Press to hear the song.');
        ensureLoop();
      }).catch((err) => console.error('rhythm: song', err));
    }
    // No sound to be had live after all: the same song mixed whole, then.
    async function playMixed() {
      const m = map;
      liveOk = false;
      if (m.own) { playOwn(m.own, TRACK_LEVELS[m.picked]); return; }
      wantStatus('Getting the song ready…'); render(); ensureLoop();
      await pickDifficulty(m.picked, { quiet: true });
      if (dead || map !== m || !started || hidden) return;
      if (mapReady()) startSong(); else { wantStatus('This screen cannot play the song.'); render(); ensureLoop(); }
    }
    function stopSong() {
      const s = song;
      if (follow) followFrom = cfg.follow === 'same' ? null : follow.state().speed;
      song = null; part = null; jam = null; follow = null; trail = null; sampler = null; band = null; turns = null; lit = null; round = null; fingers.clear();
      try { s?.stop(); } catch (err) { console.error('rhythm: song stop', err); }
      tones?.setActive(false);
      if (s) report(false);
    }
    function songEnded(r) {
      const pressed = (round?.presses || 0) > 0, played = !!jam, did = follow?.state() || null, went = trail?.result() || null;
      const of = map;
      stopSong();
      // PLAYING ALONG HAS NO END AND NO RESULT: round again, for as long as somebody is playing. Nothing is counted or kept.
      if (played) { if (pressed && !dead && !hidden) startSong(); else if (!dead) toStartScreen(); return; }
      nextOwn = of?.own ? TRACKS[(TRACKS.findIndex((t) => t.id === of.own) + 1) % TRACKS.length].id : null;
      if (did && of?.own && cfg.follow === 'both') {
        const to = levelAfter({ level: of.picked, levels: TRACK_LEVELS.length, share: did.share, speed: did.speed, fastest: topNow() });
        if (to !== of.picked) followFrom = null;                  // another level starts at the song's own speed
        nextLevel = TRACK_LEVELS[to];
      }
      lastResult = pressed ? { hits: r.hits, beats: r.total } : null;
      if (!pressed) { if (!dead) toStartScreen(); return; }     // a song nobody played along to: back to Start, the map still open
      // A best is kept for Nimrod's own songs only: a level of the person's own leaves nothing behind, not even its name.
      const key = of?.own ? bestKey(of.own, TRACK_LEVELS[of.picked], cfg.playMode) : null;
      const before = Number(stats[key]) || 0;
      stats = { ...stats, songs: (Number(stats.songs) || 0) + 1, ...(key ? { [key]: Math.max(before, r.score) } : {}),
        ...(key && went ? { [tempoKey(of.own, TRACK_LEVELS[of.picked])]: addTempo(stats[tempoKey(of.own, TRACK_LEVELS[of.picked])], went) } : {}) };
      try { state?.set?.({ stats }); } catch (err) { console.error('rhythm: save', err); }
      const pts = Math.round(Number(cfg.roundPoints) || 0);
      if (pts > 0 && ledger && r.total > 0 && r.hits >= Math.ceil((Number(cfg.goodRoundPct) || 75) / 100 * r.total)) {
        Promise.resolve(ledger.award({ amount: pts, source: GAME, type: 'Play', tags: [GAME],
          note: `Rhythm: ${r.hits} of ${r.total} on the beat in a song` })).catch((err) => console.error('rhythm: points', err));
      }
      scheduleDemo();
      showResult({ ...r, went, bpm: bpmOfSong(of), longest: r.best, name: of?.name || '', best: key && r.score > before && before > 0 ? 'new' : before, next: nextOwn });
      render('ended');
      ensureLoop();
    }
    function songFailed() {
      stopSong();
      wantStatus('This song will not play here.');
      render();
      ensureLoop();
    }
    const bestKey = (id, level, mode) => `best:${id}:${level}:${mode}`;
    function showResult(r) {
      if (!resultEl) return;
      resultEl.hidden = !r;
      if (!r) { resultEl.innerHTML = ''; return; }
      const bit = (n, words) => (n ? `<li><b>${n}</b> ${words}</li>` : '');
      resultEl.innerHTML = `<h3>${esc(r.name)}</h3><p class="rh-stars" role="img" aria-label="${r.stars} of 5 stars">${'★'.repeat(r.stars)}<span>${'★'.repeat(5 - r.stars)}</span></p>`
        + `<p class="rh-points"><b>${r.score.toLocaleString()}</b> points${r.best === 'new' ? ', your best yet' : r.best ? `. Your best is ${Math.max(r.best, r.score).toLocaleString()}` : ''}</p>`
        + `<ul>${bit(r.perfect, 'perfect')}${bit(r.great, 'great')}${bit(r.good, 'good')}${bit(r.total - r.hits, 'not hit')}${bit(r.longest, 'in a row at most')}${r.words ? `<li><b>${r.words.whole}</b> of ${r.words.of} words typed whole</li>` : ''}${r.went && r.bpm ? `<li>From <b>${bpmAt(r.bpm, r.went.start)}</b> to <b>${bpmAt(r.bpm, r.went.end)}</b> beats a minute${r.went.top > 100 ? `, <b>${bpmAt(r.bpm, r.went.top)}</b> at the fastest (${r.went.top}%)` : ''}${r.faster > 0 ? `. The speed earned <b>${r.faster.toLocaleString()}</b> of your points` : ''}</li>` : ''}${r.holds ? bit(r.held, `of ${r.holds} held to the end`) : ''}</ul>`;
    }
    /** One of Nimrod's own songs: made here, then played like any other. */
    function ownReader(id) {
      return { info: { title: TRACKS.find((t) => t.id === id)?.title || 'A song', difficulties: TRACK_LEVELS.map((difficulty) => ({ characteristic: 'Standard', difficulty })) },
        async song() {
          const made = await (ctx.renderTrack || renderTrack)(id, { stopped: () => dead });
          return made ? new Blob([encodeWav(made, TRACK_RATE)], { type: 'audio/wav' }) : null;
        },
        async difficulty(d) { return { notes: chartOf(id, d.difficulty), problems: [] }; } };
    }
    async function playOwn(id, level) {
      if (dead || loading) return;
      const track = TRACKS.find((t) => t.id === id) || TRACKS[0];
      const at = Math.max(0, TRACK_LEVELS.indexOf(level));
      const mine = loading = {};
      if (run) stop();
      nextOwn = null; showResult(null);
      // The same song again, at any level: its sound is already made.
      if (map?.own !== track.id) { const read = ownReader(track.id); forgetMap(); map = { name: track.title, own: track.id, read, info: read.info, picked: null, notes: null, url: null }; }
      const m = map;
      wantStatus('Getting the song ready…'); render(); ensureLoop();
      try { await pickDifficulty(at, { quiet: true }); } finally { if (loading === mine) loading = null; }
      if (dead || map !== m || !started) return;        // somebody chose something else, or left, while it was being made
      if (hidden) { toStartScreen(); return; }
      if (mapReady()) startSong(); else { wantStatus('This screen cannot play the song.'); render(); ensureLoop(); }
    }
    function songPress(tile, side, by = null, letter = null) {
      if (!song.state().playing) {                  // paused, or the browser refused sound until a press: this is that press
        Promise.resolve(song.resume()).catch(() => {});
        wantStatus(`${jam ? 'Play along with' : 'Playing'} ${map?.name || ''}`);
        render(); ensureLoop();
        return;
      }
      if (round) round.presses++;
      sampler?.aim(tile ?? (cfg.playMode === 'two' ? side : null), struck || {});
      if (jam) {                                    // no right or wrong: whatever was pressed is played
        const at = jam.press(tile ?? (cfg.playMode === 'two' ? side : null));
        if (at && lightTarget(at.tile)) bursts.push({ target: at.tile, side: at.tile >= targetsFor(cfg.playMode) / 2 ? 1 : 0, at: now() });
        render(); ensureLoop();
        return;
      }
      const j = song.press({ tile, side, by, letter });
      if (j?.verdict === 'ignored') {               // a slip: nothing is counted, and it says what is wanted
        sampler?.sound();
        lightTarget(tile ?? 0);
        wantStatus(`${letter.toUpperCase()} is not it. The next letter is ${song.view().notes[j.i].letter.toUpperCase()}.`);
        render(); ensureLoop();
        return;
      }
      part?.press(j);
      sampler?.sound();
      follow?.press(j);
      const lightOn = lightTarget(j ? (tile ?? side ?? j.tile) : (tile ?? side ?? 0));
      if (!j) { render(); return; }                 // nowhere near a note: not an answer
      if (j.verdict === 'hit') {
        streak++;
        if (round) round.hits++;
        hitLetters.add(j.i);
        if (cfg.hitSound && tones && !part) tones.tone(SONG_TICK[j.tier.id], SONG_TICK.ms, { type: 'triangle', level: 0.4 });
        pops = pops.filter((x) => x.target !== j.tile);       // one word over a target at a time
        pops.push({ word: j.tier.word, target: j.tile, at: now() });
        if (lightOn) bursts.push({ target: j.tile, side: song.view().notes[j.i]?.colour === 1 ? 1 : 0, at: now() });
      } else streak = 0;
      wantStatus(j.verdict === 'wrong' ? `✗ That was a different ${letter ? 'letter' : 'button'}` : VERDICT_WORDS[j.verdict]);      // a song has buttons, not lit tiles
      render();
      ensureLoop();
    }

    // ---- typing (typed_words.js) ---------------------------------------------------------------------------
    const hitLetters = new Set();       // the notes whose letter was typed in time, for the word on the stage
    // The word games' own list of common words, asked for only by somebody who types: it brings a dictionary with it. With none, there are still the little ones.
    function getWords() {
      if (!wordLevel) { wordLevel = createWordLevel({ makeState: ctx.makeState, who: ctx }); wordLevel.load(); }
      wordsAsked ||= import('../word_builder_words.js').then((m) => { words = m.HAND_TIER; }).catch((err) => { console.error('rhythm: words', err); words = {}; });
      return wordsAsked;
    }
    // `how`: which of the levels there are; a level with another name (Expert) is a hard one.
    const typingOf = (how) => (cfg.playMode !== TYPING ? {} : { wrongLetter: cfg.wrongLetter, rand,
      words: allowedWords(wordsToType(words || {}, { how: how < 0 ? TRACK_LEVELS.length - 1 : how, long: cfg.typeWords }), wordLevel?.get()) });

    // ---- the song's stage (rhythm_stage.js) ----------------------------------------------------------------
    // A press lights its target, the only thing on the stage that ever lights; a flash limit holds how often (mashing cannot strobe it).
    function lightTarget(i) {
      const t = now();
      if (t - lastTargetLitAt < minFlashPeriodMs(limitNow())) return false;
      lastTargetLitAt = t;
      targetLitAt[i] = t;
      return true;
    }
    // The next made place is arranged afresh, and starts its day again.
    function newPlace() {
      backSeed = 1 + Math.floor(rand() * 2 ** 31);
      if (backdrop?.made) { backdrop.destroy(); backdrop = null; }
    }
    function paintSkin() {
      const own = { left: cfg.noteLeft, right: cfg.noteRight };
      const page = (mount.ownerDocument || document).documentElement.getAttribute('data-live-scene');
      const scene = pickScene(cfg.backdrop, page, sceneForSong(map));
      stageSkin = cfg.backdrop === 'plain' ? skinFor(themeAt(mount), own) : overScene(skinFor(scene || themeAt(mount), own), scene);
      if (scene && cfg.pieces !== 'simple') stageSkin = withPieces(stageSkin, scene);
      piecesReady(stageSkin);        // asked for now, so they are drawn by the time the first note comes
      if (stageEl) stageEl.style.background = cfg.backdrop === 'plain' ? `linear-gradient(${stageSkin.ground[0]}, ${stageSkin.ground[1]})` : 'none';
      if (!backEl) return;
      const made = stageSkin.set?.backdrop || null, still = hidden || reducedMotion() || cfg.backdropMotion === 'still';
      backEl.toggleAttribute('data-still', !!made && still);
      if (made) { if (backdrop?.made !== made) { backdrop?.destroy(); backdrop = madeBackdrop(made, scene); } return; }
      if (!scene || backdrop?.made) { backdrop?.destroy(); backdrop = null; }
      if (!scene) return;
      const look = { scene, motion: hidden || reducedMotion() ? 'still' : cfg.backdropMotion };
      try { if (backdrop) backdrop.set(look); else backdrop = mountScene(backEl, { ...look, flashLimit: limitNow }); }
      catch (err) { console.error('rhythm: backdrop', err); }     // no scene is a plain stage, never a song that does not start
    }
    // A picture made for the game (play_pieces.js), in place of the scene of the same name: the village's own pieces, put where the roads
    // need them. Its drawing kit is 60 KB nothing else here uses, so it is loaded only for this.
    function madeBackdrop(id, scene) {
      const box = (mount.ownerDocument || document).createElement('div');
      box.className = 'ls'; box.dataset.scene = scene; box.setAttribute('aria-hidden', 'true');
      box.style.cssText = 'position:absolute;inset:0;overflow:hidden';      // livescene.js brings this rule only once it has drawn a scene
      backEl.replaceChildren(box);
      const drawn = id === 'castleRoads'
        ? Promise.all([import('../village_kit.js'), import('../play_pieces.js'), import('../medieval_theme.js')]).then(([kit, p, m]) => kit.sceneSvg({ ...p.BACKDROP_RECIPES[id], time: m.lightAt() }))
        : import('../play_places.js').then((p) => {
          const place = backSeed && cfg.backdropShift !== 'same' ? p.varied(p.PLACES[id], backSeed) : p.PLACES[id];
          looks = p.hoursOf(place); svgOf = p.placeSvg;
          return svgOf(place);
        });
      let looks = [], svgOf = null, at = 0;
      const put = (svg) => { box.insertAdjacentHTML('beforeend', svg); const el = box.lastElementChild; el?.setAttribute('preserveAspectRatio', 'xMidYMid slice'); return el; };
      drawn.then((svg) => { if (box.isConnected) put(svg); }).catch((err) => console.error('rhythm: made backdrop', err));
      return { made: id, look: () => at, destroy: () => box.remove(),
        // LATER IN THE DAY as the song goes on (Mike: *"just gradually shifting from one to another"*): the next picture comes up over the last one
        // so slowly that nobody sees it move (`rh-later`, rhythm.css), and then the one under it is taken away. Held still, it stays as it is.
        hour(look) {
          if (looks.length < 2 || cfg.backdropShift !== 'slow' || backEl.hasAttribute('data-still') || !box.firstElementChild) return;
          const to = Math.min(look, looks.length - 1);
          if (to <= at) return;
          at = to;
          const el = put(svgOf(looks[at], `-${at}`));
          el.classList.add('rh-later');
          el.addEventListener('animationend', (e) => { if (e.target !== el) return; while (el.previousElementSibling) el.previousElementSibling.remove(); el.classList.remove('rh-later'); });
        } };
    }
    const stageSize = () => {
      const r = stageEl?.getBoundingClientRect?.();
      return { w: Math.max(1, r?.width || 960), h: Math.max(1, r?.height || 540) };
    };
    const labelsFor = (mode) => {
      if (mode === 'sixteen' && midi?.on()) return Array.from({ length: 16 }, (_, i) => String(i + 1));      // real pads have numbers, not letters
      const k = keysFor(mode, cfg.laneKeys).map((x) => KEY_WORDS[x] || x.toUpperCase());
      return mode === 'one' ? ['Press'] : mode === 'two' ? [`${k[0]} or ${k[1]}`, `${k[2]} or ${k[3]}`] : k;
    };
    const jamSeconds = () => map?.parts?.seconds || TRACKS.find((x) => x.id === map?.own)?.seconds || 60;
    // The tempo and the score, on the place's own signs, or in words where there are none. Only drawn again when what they say changes.
    function putSigns(said) {
      const at = said && backdrop?.made ? signsAt(...Object.values(stageSize()), backdrop.made) : null;
      const key = at ? JSON.stringify([backdrop.made, at, said.left, said.right]) : '';
      let el = backEl?.querySelector('.rh-signs');
      if (key !== signsSaid || (key && !el)) {
        signsSaid = key;
        if (!key) el?.remove();
        else {
          if (!el) { el = backEl.ownerDocument.createElement('div'); el.className = 'rh-signs'; el.setAttribute('aria-hidden', 'true'); backEl.appendChild(el); }
          el.innerHTML = signsSvg(backdrop.made, at, said);
        }
      }
      return !!at;
    }
    function scoreHud(r) {
      const times = r.times * r.pace;
      if (cfg.signs === 'off') { putSigns(null); return { run: r.run, times }; }
      const said = signWords({ bpm: bpmOfSong(map), speed: trail ? follow?.state().speed ?? 1 : 1, score: r.score, times, run: r.run });
      return { run: r.run, times: 1, said: putSigns(cfg.signs === 'place' ? said : null) ? '' : said.words };
    }
    function paintStage() {
      if (!song || !stageEl) return;
      const t = now();
      const { playing, waiting } = song.state();
      pops = pops.filter((p) => t - p.at < POP_MS);
      bursts = bursts.filter((b) => t - b.at < BURST_MS);
      const fading = pops.length > 0 || bursts.length > 0 || targetLitAt.some((at) => at != null && t - at < TARGET_LIT_MS);
      // A song standing still (paused, buffering, waiting on a note) draws nothing new: a stopped screen costs a Pi nothing.
      if ((!playing || waiting) && !fading && stagePainted) return;
      const v = song.view();
      const r = song.result();
      if (jam) {
        drawStage({ t: v.t, notes: jam.away(v.t), lights: [], mode: cfg.playMode, targetOf: (n) => n.tile, hud: { run: 0, times: 1, done: v.t / 1000 / jamSeconds() } });
        stagePainted = true;
        return;
      }
      const last = v.notes[v.notes.length - 1];
      drawStage({ t: v.t - (Number(cfg.showLate) || 0) * (follow?.state().speed ?? 1), notes: v.notes, lights: v.lights, answered: v.answered, missed: v.missed, holding: v.holding, windowOf: v.windowOf,
        mode: cfg.playMode, hud: { ...scoreHud(r), done: last ? v.t / (last.end ?? last.ms) : 0,
          ...(cfg.playMode === TYPING ? { word: wordNow(v.notes, { from: stageFrom, state: (i) => (v.missed(i) ? 'missed' : v.answered(i) ? (hitLetters.has(i) ? 'hit' : 'missed') : '') }) } : {}) } });
      stagePainted = true;
    }
    // THE TEMPO, EASED (rhythm_follow.js): two buttons over the song, "-" and "=" on a keyboard, and "down" and "up" for a switch. They take the
    // place of the two buttons nobody wants in the middle of a song, so the row gets no longer.
    const canEase = () => !!(song && trail);
    const startNow = () => Math.max(50, Math.min(200, Number(cfg.startTempo) || 100));
    const topNow = () => Math.max(startNow(), Math.min(200, Number(cfg.topTempo) || FASTEST));
    function ease(by) {
      if (!canEase()) return;
      const changed = follow.ease(by), s = follow.state(), bpm = bpmAt(bpmOfSong(map), Math.round(s.speed * 100));
      wantStatus(changed ? `${by < 0 ? 'Slower' : 'Faster'}: ${bpm} beats a minute.` : by > 0 ? `${bpm} is the fastest you have earned so far.` : `${bpm} is as slow as it goes.`);
      render(); ensureLoop();
    }
    // What the band plays from here on. A kit has the tune's place while it is on, so then only the chords change.
    function playBand(look) {
      if (!band) return;
      const to = cfg.bandShift !== 'same' ? look : 0, key = [to, cfg.tuneSound, cfg.chordSound].join();
      if (key === band.key) return;
      const { tune, chords } = bandFor(band.lead, to), pick = (chosen, own) => (chosen === 'song' ? own : chosen);
      if (!sampler) band.song.instrument('tune', pick(cfg.tuneSound, tune));
      band.song.instrument('chords', pick(cfg.chordSound, chords));
      band.look = to; band.key = key;
    }
    // One frame of anything on the stage: a song, the computer playing one, or the test's own notes.
    function drawStage({ t, mode, hud = null, windowOf, ...what }) {
      const at = now();
      if (!hud || jam) putSigns(null);          // a demo and playing along have no score
      if (hud) {
        backdrop?.hour?.(turns ? lookAt(t, turns) : hourAt(hud.done, LOOKS));
        if (turns) playBand(lookAt(t + BAND_EARLY_MS, turns));
      }
      const { w, h } = stageSize();
      const layout = stageLayout(mode, w, h);
      stageFrame = songFrame({ t, mode, ...what, ...(windowOf ? { windowOf } : {}),
        arrive: arriveFor(cfg.noteArrive, reducedMotion()), leadMs: Number(cfg.leadMs) || LEAD_DEFAULT, windowSetting: cfg.window,
        offsetMs: (Number(cfg.pressOffset) || 0) * (follow?.state().speed ?? 1), targetOf: what.targetOf || ((n) => tileOfNote(n, mode)), layout, w, from: stageFrom });
      stageFrom = jam ? 0 : stageFrame.from;
      stageFrameTick += 1;
      let c = null;
      try {
        // Sharp on a big screen, but no more pixels than two to a point: this is a Pi's whole budget at 60 frames a second.
        const scale = Math.min(2, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
        const pw = Math.round(w * scale), ph = Math.round(h * scale);
        if (stageEl.width !== pw || stageEl.height !== ph) { stageEl.width = pw; stageEl.height = ph; }
        c = stageEl.getContext('2d');
        if (!c) return;
        c.setTransform(scale, 0, 0, scale, 0, 0);
        const over = (x) => layout[x.target] || layout[0];
        paintFrame(c, { frame: stageFrame, layout, mode, skin: stageSkin, w, h, reducedMotion: reducedMotion(), hud, scale, t: Math.max(0, t),
          font: getComputedStyle(stageEl).fontFamily || 'sans-serif',
          lit: layout.map((_, i) => targetLitAt[i] != null && at - targetLitAt[i] < TARGET_LIT_MS),
          labels: labelsFor(mode),
          bursts: bursts.map((b) => ({ x: over(b).x, y: over(b).y, r: over(b).r, side: b.side, age: (at - b.at) / BURST_MS })),
          pops: pops.map((p) => ({ word: p.word, x: over(p).x, y: over(p).y - over(p).r * 1.1, size: over(p).r * 0.45, age: (at - p.at) / POP_MS })) });
      } catch (err) { console.error('rhythm: stage', err); }
    }
    function clearStage() {
      paintSkin();
      stageFrom = 0; stageFrame = null; stagePainted = false; targetLitAt = []; pops = []; bursts = [];
    }
    // THE COMPUTER PLAYING A SONG while it waits for Start: every note met on its moment, with no sound and nothing counted.
    function paintDemo(t) {
      const at = t - demoAt;
      if (at >= demoLimitMs(cfg.attractForMs)) { demoRested = true; demoStage = null; wantStatus(startLine()); return; }
      const d = demoStage;
      while (d.next < d.notes.length && d.notes[d.next].ms <= at) { lightTarget(tileOfNote(d.notes[d.next], d.mode)); d.next += 1; }
      if (d.next >= d.notes.length) { demoAt = t; d.next = 0; stageFrom = 0; }
      drawStage({ t: at, mode: d.mode, notes: d.notes, lights: d.lights, answered: (i) => i < d.next, holding: (i) => i < d.next && at < (d.notes[i].end ?? 0) });
    }

    // ---- the tap-along test (rhythm_timing.js) --------------------------------------------------------
    function startCheck() {
      if (dead) return;
      closeSongs(); clearRest();
      if (run) stop();
      if (song) stopSong();
      started = true; demo = false; demoStage = null; showResult(null);
      if (!armed) { armed = true; tones?.resume(); }
      tones?.setActive(true);
      report(true);
      // A second and a half to read what to do before the first beat.
      check = { part: 'ear', from: now() + 1500, taps: [], ear: null, notes: [], lights: [] };
      for (let k = 0; k < CHECK_BEATS; k += 1) tones?.tone(k ? CLICK.beat : CLICK.accent, CLICK.ms, { type: 'triangle', level: 0.7, inSec: (1500 + k * CHECK_BEAT_MS) / 1000 });
      wantStatus('Listen, and press on each click.');
      render(); ensureLoop();
    }
    function stopCheck(words) {
      check = null; stageFrame = null;
      tones?.setActive(false);
      report(false);
      status = ''; statusAt = -1e9;
      wantStatus(words);
      render(); ensureLoop(); scheduleDemo();
    }
    function tickCheck(t) {
      const c = check;
      const at = t - c.from;
      if (c.part === 'eye') drawStage({ t: at, mode: 'one', notes: c.notes, lights: c.lights, answered: (i) => at > c.notes[i].ms + 120 });
      if (at < CHECK_BEATS * CHECK_BEAT_MS) return;
      const got = howLate(c.taps);
      if (c.part === 'ear') {
        if (!got) { stopCheck('Too few presses to tell. Nothing was changed.'); return; }
        // A flash limit under the test's own pace: the half with something lighting is left out, and the first half still counts.
        if (maxPerMinute(limitNow()) < 60000 / CHECK_BEAT_MS) { state?.set?.(timingFrom(got)); stopCheck('Done. Your timing is saved.'); return; }
        const notes = Array.from({ length: CHECK_BEATS }, (_, k) => ({ ms: k * CHECK_BEAT_MS, lane: 0, row: 0, colour: k % 2, cut: 8 }));
        check = { part: 'eye', from: t + 2500, taps: [], ear: got, notes, lights: lightTimes(notes, { leadMs: CHECK_BEAT_MS, window: 100, flashLimit: limitNow() }) };
        clearStage();
        wantStatus('Now watch, with no sound. Press as each one lands.');
        render();
        return;
      }
      const set = timingFrom(c.ear, got);
      state?.set?.(set);
      stopCheck(got ? 'Done. Your timing is saved.' : 'The first half is saved. There were too few presses in the second to tell.');
    }

    // ---- the list of songs ----------------------------------------------------------------------------
    const isOwnOpen = () => cfg.mapButton !== false;
    // THE PADS, wanted by whoever plays on them: a kit in place of the song's notes, sixteen buttons (the number pad is sixteen), or MIDI.
    // The kits bring the synths with them, so they are loaded only then.
    function getPads() {
      padsAsked ||= import('../rhythm_sampler.js').then(async (s) => { pads = s.createPads(ctx); buttonOfPad = s.buttonOfPad; await pads.loaded; return pads; })
        .catch((err) => { padsAsked = null; throw err; });
      return padsAsked;
    }
    let buttonOfPad = null, midiSaid = '';
    /** A real pad, 0 to 15, hit this hard: the button it is, and its own sound. */
    function padPress(i, level, by) {
      const at = i < 0 ? null : buttonOfPad(i, targetsFor(cfg.playMode)), two = cfg.playMode === 'two';
      if (song) fingers.add(by);
      struck = { pad: i < 0 ? null : i, level };
      try { press(two ? null : at, two ? at : null, by); } finally { struck = null; }
    }
    function onMidi(note, level) {
      if (!pads || songsOpen) return null;
      const by = `midi:${note}`;
      padPress(pads.padOfMidi(cfg.pressSound, note), level, by);       // a note that is no pad, on a keyboard, is a press like a switch's
      return { stop: () => letGo(by) };
    }
    const kitName = () => (kitOn() ? pads?.list().find(([k]) => k === cfg.pressSound)?.[1] || 'Drums' : 'the song\'s own notes');
    const midiBtn = (act, label, more = '') => `<button type="button" data-rh-act="${act}"${more}>${label}</button>`;
    function openSongs(what = '') {
      if (dead || songsOpen) return;
      choosing = what;
      if (song) stopSong();
      if (run) stop();
      if (check) stopCheck('');
      clearRest();
      demoStage = null; songsOpen = true; shown = LIST_PAGE;
      // THE RESULTS LIE IN THE LIST'S OWN PLACE, after it, so left up they are on top of it and take every press and scroll (Mike, 2026-12-28: *"the
      // game is effectively glitched into a lock"*). Put away, and not thrown away: Back brings them up again.
      resultEl.hidden = true;
      midiSaid = '';
      wantStatus('');                 // the list's own words, not the last song's
      paintSongs(); render(); ensureLoop();
      getPads().then(() => paintSongs()).catch((err) => console.error('rhythm: pads', err));       // the kits' names
      walk = createControlWalk(songsEl, { keep: true });
      if (isOwnOpen() && !own.asked) {
        own.asked = true;
        Promise.resolve(lib.keptFolder()).then(({ dir, state: st }) => {
          if (dead) return;
          own = { ...own, dir, state: st };
          if (st === 'ready') scanFolder(dir); else paintSongs();
        }).catch((err) => console.error('rhythm: levels folder', err));
      }
    }
    function closeSongs() {
      if (!songsOpen) return;
      songsOpen = false; choosing = '';
      walk?.destroy(); walk = null;
      songsEl.hidden = true; songsEl.innerHTML = '';
    }
    function backFromSongs() {
      closeSongs();
      if (!started) { toStartScreen(); return; }
      resultEl.hidden = !resultEl.innerHTML;
      render('back'); ensureLoop();
    }
    async function fillOwn(read) {
      const mine = ++scan;
      own = { ...own, busy: true, said: 'Looking for levels…', levels: [], more: false };
      paintSongs();
      try {
        const got = await read({ stopped: () => dead || mine !== scan, onProgress: (n, of) => {
          // Not on every one: a line changing faster than this cannot be read.
          if (mine !== scan || n % 10) return;
          own.said = `Reading ${n} of ${of}…`;
          const el = songsEl?.querySelector('[data-rh-own-say]'); if (el) el.textContent = own.said;
        } });
        if (dead || mine !== scan) return;
        own = { ...own, busy: false, levels: got.levels, more: got.more,
          said: got.levels.length ? `${got.levels.length} level${got.levels.length === 1 ? '' : 's'}${got.more ? ', the most this list holds' : ''}.` : 'No songs or levels there. A song is a .mid file; a level is a .zip, or a folder with an Info.dat in it.' };
      } catch (err) {
        console.error('rhythm: levels', err);
        if (dead || mine !== scan) return;
        own = { ...own, busy: false, said: 'That folder could not be read.' };
      }
      paintSongs();
    }
    const scanFolder = (dir) => fillOwn((o) => lib.levelsIn(dir, o));
    async function chooseFolder() {
      if (!lib.canKeepFolder()) { songsEl.querySelector('[data-rh-folder-files]')?.click(); return; }
      let dir = null;
      try { dir = await lib.pickLevelsFolder(); } catch (err) { console.error('rhythm: levels folder', err); own.said = 'The browser would not open that folder.'; paintSongs(); return; }
      if (dead || !dir) return;
      own = { ...own, dir, state: 'ready' };
      scanFolder(dir);
    }
    const matches = () => filterWith(own.levels, { query: find, text: (l) => `${l.title} ${l.artist} ${l.mapper}` });
    // How the tempo has gone in a song, from the level played most: the others may have too few plays to say anything.
    const tempoSaid = (t) => {
      const [level, rec] = TRACK_LEVELS.map((v) => [v, stats[tempoKey(t.id, v)]]).reduce((a, b) => ((Number(b[1]?.n) || 0) > (Number(a[1]?.n) || 0) ? b : a));
      const said = tempoWords(rec, { bpm: t.bpm, starts: sectionsOf(t.id).starts });
      return said ? `<span class="rh-tempo">${esc(`${level}. ${said}.`)}</span>` : '';
    };
    const PLACE_NAMES = { song: 'each song has its own', theme: 'the same as your theme', clear: 'my own background', plain: 'plain and dark' };
    const placeName = (k) => PLACE_NAMES[k] || listScenes().find((x) => x.value === k)?.label || PLACE_NAMES.theme;
    const sceneName = (id) => (id ? listScenes().find((x) => x.value === id)?.label || '' : '');
    // Every place there is, one press each, with the button you would press there as its picture.
    function placesHtml() {
      const all = [...BACKDROPS, ...listScenes().map((x) => x.value)];
      const pic = (id) => (Object.prototype.hasOwnProperty.call(SETS, id) ? `<img alt="" src="data:image/svg+xml,${encodeURIComponent(pieceFile(SETS[id].button))}">` : '');
      return '<div class="rh-songs-row"><button type="button" data-rh-close>Back</button></div><h3>The place you play in</h3><p>Only for this game. Your theme stays as it is.</p>'
        + `<div class="rh-songs-row rh-places" role="group" aria-label="The place you play in">${all.map((k) => { const n = placeName(k); return `<button type="button" data-rh-place="${esc(k)}" aria-pressed="${cfg.backdrop === k}">${pic(k)}${esc(n[0].toUpperCase() + n.slice(1))}</button>`; }).join('')}</div>`;
    }
    const levelWords = (d) => { const base = d.difficulty === 'ExpertPlus' ? 'Expert+' : d.difficulty; const n = d.label || base;
      return d.characteristic && d.characteristic !== 'Standard' ? `${n} (${d.characteristic})` : n; };
    function levelsHtml() {
      const list = matches();
      return list.slice(0, shown).map((l) => {
        const at = own.levels.indexOf(l);
        const by = [l.artist && `by ${l.artist}`, l.mapper && `level by ${l.mapper}`].filter(Boolean).join(', ');
        return `<li data-walk-key="${at}"><div class="rh-song"><b>${esc(l.title)}</b><span>${esc(by)}</span>${l.problem ? `<span class="rh-why">${esc(l.problem)}</span>` : ''}</div>`
          + `<div class="rh-levels">${l.read?.choices?.length > 1 ? `<button type="button" data-rh-tune="${at}" aria-label="${esc(`${l.title}: you play ${l.read.choices[l.read.tune].name}. Change`)}">You play: ${esc(l.read.choices[l.read.tune].name)}. Change</button>` : ''}${l.problem ? '' : l.difficulties.map((d, i) => (d.problem ? '' : `<button type="button" data-rh-play="${at}:${i}" aria-label="${esc(`${l.title}, ${levelWords(d)}`)}">${esc(levelWords(d))}</button>`)).join('')}</div></li>`;
      }).join('') + (list.length > shown ? '<li><button type="button" data-rh-more>Show more</button></li>' : '');
    }
    function paintSongs() {
      if (!songsOpen || !songsEl) return;
      if (choosing) { songsEl.innerHTML = placesHtml(); songsEl.hidden = false; return; }
      const pressed = (on) => ` aria-pressed="${on ? 'true' : 'false'}"`;
      const ways = { one: 'One button', two: 'Two buttons', three: 'Three', four: 'Four', six: 'Six', eight: 'Eight, every way to cut', sixteen: 'Sixteen', [TYPING]: 'Typing' };
      const best = (id, level) => Number(stats[bestKey(id, level, cfg.playMode)]) || 0;
      const keeps = lib.canKeepFolder();
      const top = songsEl.scrollTop;
      const typing = songsEl.contains(document.activeElement) && document.activeElement.matches('[data-rh-find]');
      songsEl.innerHTML = '<div class="rh-songs-row"><button type="button" data-rh-close>Back</button><button type="button" data-rh-check>Check my timing</button>'
        + '<button type="button" data-rh-beat>Just the beat</button></div>'
        + `<div class="rh-songs-row" role="group" aria-label="How to play">${WAYS_TO_PLAY.map((m) => `<button type="button" data-rh-way="${m}"${pressed(cfg.playMode === m)}>${ways[m]}</button>`).join('')}</div>`
        + `<div class="rh-songs-row"><button type="button" data-rh-jam${pressed(cfg.jam === true)}>Just play along, with no score</button></div>`
        + `<div class="rh-songs-row"><button type="button" data-rh-kit-next>Your presses play: ${esc(kitName())}. Change</button>${midi?.html(midiBtn) || ''}${midi?.on() ? '' : `<span role="status">${esc(midiSaid)}</span>`}</div>`
        + `<div class="rh-songs-row"><button type="button" data-rh-places>Place: ${esc(placeName(cfg.backdrop))}. Change</button></div>`
        + `<h3>Nimrod's songs</h3><ul>${TRACKS.map((t) => `<li><div class="rh-song"><b>${esc(t.title)}</b><span>${esc(t.feel)}, ${Math.floor(t.seconds / 60)}:${String(t.seconds % 60).padStart(2, '0')}${cfg.backdrop === 'song' ? `. ${esc(sceneName(sceneForSong({ own: t.id })))}` : ''}</span>${tempoSaid(t)}</div>`
          + `<div class="rh-levels">${cfg.jam === true ? `<button type="button" data-rh-own="${t.id}:${cfg.ownLevel}" aria-label="${esc(`Play along with ${t.title}`)}">Play</button>` : TRACK_LEVELS.map((v) => `<button type="button" data-rh-own="${t.id}:${v}" aria-label="${esc(`${t.title}, ${v}`)}">${v}${best(t.id, v) ? ` <small>best ${best(t.id, v).toLocaleString()}</small>` : ''}</button>`).join('')}</div></li>`).join('')}</ul>`
        + (!isOwnOpen() ? '' : `<h3>Your songs and levels</h3><p class="rh-own-note">Songs as MIDI files (.mid), played on Nimrod's own instruments, and Beat Saber maps you downloaded, still zipped or not. They are read on this device and never sent anywhere.${keeps ? '' : ' This browser can\'t remember a folder, so you choose the files each time.'}</p>`
          + `<div class="rh-songs-row">${own.state === 'ask' ? '<button type="button" data-rh-allow>Open my folder</button>' : ''}`
          + `<button type="button" data-rh-folder>${own.dir ? 'Choose another folder…' : 'Choose a folder…'}</button><button type="button" data-rh-pick-files>Choose files…</button>`
          + `${own.dir && own.state === 'ready' && !own.busy ? '<button type="button" data-rh-again>Look again</button>' : ''}${own.dir ? '<button type="button" data-rh-forget-folder>Forget the folder</button>' : ''}</div>`
          + `<input type="file" multiple accept=".zip,application/zip,${MIDI_ACCEPT}" data-rh-files hidden aria-label="MIDI songs, and Beat Saber maps as .zip files"><input type="file" webkitdirectory multiple data-rh-folder-files hidden aria-label="A folder of MIDI songs and Beat Saber maps">`
          + `<p data-rh-own-say role="status">${esc(own.said)}</p>${own.levels.length > 12 ? searchBoxHTML({ attr: 'data-rh-find', label: 'Find a song', placeholder: 'Find a song', value: find }) : ''}`
          + `<ul data-rh-list>${levelsHtml()}</ul>`);
      songsEl.hidden = false;
      songsEl.scrollTop = top;
      if (typing) { const box = songsEl.querySelector('[data-rh-find]'); box?.focus(); box?.setSelectionRange?.(find.length, find.length); }
    }
    async function playLevel(level, i) {
      if (!level?.read || loading) return;
      const mine = loading = {};
      forgetMap(); nextOwn = null; nextLevel = null;
      const m = map = { name: level.title, read: level.read, info: level.read.info, picked: null, notes: null, url: null };
      let ready = false;
      try { await pickDifficulty(i); ready = mapReady(); } finally { if (loading === mine) loading = null; }
      if (dead || map !== m) return;
      if (!ready) { own.said = mapSayEl?.textContent || 'That level could not be read.'; forgetMap(); paintMap(); sayMap(''); paintSongs(); return; }
      closeSongs();
      if (!startGame()) start();
    }
    function onSongsClick(e) {
      const b = e.target instanceof Element ? e.target.closest('button') : null;
      if (dead || !b || !songsEl.contains(b)) return;
      if (!armed) { armed = true; tones?.resume(); }
      const d = b.dataset;
      if (d.rhClose != null) { if (choosing === 'list') { choosing = ''; paintSongs(); wantStatus(''); } else backFromSongs(); return; }
      if (d.rhPlaces != null) { choosing = 'list'; paintSongs(); songsEl.scrollTop = 0; wantStatus(''); return; }
      if (d.rhPlace != null) {          // chosen: back to where the choice was asked for
        const from = choosing; choosing = '';
        state?.set?.({ backdrop: d.rhPlace });
        if (from === 'list') { paintSongs(); wantStatus(''); } else { backFromSongs(); wantStatus(`The place you play in: ${placeName(d.rhPlace)}.`); }
        return;
      }
      if (d.rhCheck != null) { startCheck(); return; }
      if (d.rhBeat != null) { closeSongs(); forgetMap(); paintMap(); nextOwn = null; started = true; state?.set?.({ startWith: 'beat' }); cfg.startWith = 'beat'; start(); return; }
      if (d.rhKitNext != null) {
        const all = ['song', ...(pads?.list() || []).map(([k]) => k)];
        state?.set?.({ pressSound: all[(all.indexOf(cfg.pressSound) + 1) % all.length] });
        paintSongs();
        return;
      }
      if (d.rhAct === 'midi') { getPads().then(() => midi?.press()).catch((err) => console.error('rhythm: midi', err)); return; }
      if (d.rhJam != null) { state?.set?.({ jam: cfg.jam !== true }); paintSongs(); return; }
      if (d.rhWay) { state?.set?.({ playMode: d.rhWay }); paintSongs(); return; }
      if (d.rhOwn) {
        const [id, level] = d.rhOwn.split(':');
        closeSongs(); started = true; demo = false;
        state?.set?.({ startWith: 'song', ownSong: id, ownLevel: level });
        nextOwn = null; nextLevel = null; followFrom = null;
        playOwn(id, level);
        return;
      }
      if (d.rhTune) {
        const read = own.levels[Number(d.rhTune)]?.read;
        if (!read) return;
        read.setTune((read.tune + 1) % read.choices.length);
        paintSongs();
        songsEl.querySelector(`[data-rh-tune="${Number(d.rhTune)}"]`)?.focus();
        return;
      }
      if (d.rhPlay) { const [at, i] = d.rhPlay.split(':').map(Number); playLevel(own.levels[at], i); return; }
      if (d.rhMore != null) { shown += LIST_PAGE; songsEl.querySelector('[data-rh-list]').innerHTML = levelsHtml(); return; }
      if (d.rhFolder != null) { chooseFolder(); return; }
      if (d.rhPickFiles != null) { songsEl.querySelector('[data-rh-files]')?.click(); return; }
      if (d.rhAgain != null) { scanFolder(own.dir); return; }
      if (d.rhAllow != null) {
        Promise.resolve(lib.allowFolder(own.dir)).then((ok) => { if (dead) return; if (ok) { own.state = 'ready'; scanFolder(own.dir); } else { own.said = 'The browser did not open the folder.'; paintSongs(); } });
        return;
      }
      if (d.rhForgetFolder != null) { scan += 1; Promise.resolve(lib.forgetLevelsFolder()).catch(() => {}); own = { state: 'none', dir: null, levels: [], more: false, said: '', busy: false, asked: true }; paintSongs(); }
    }
    function onSongsChange(e) {
      const el = e.target;
      if (!el?.matches?.('[data-rh-files], [data-rh-folder-files]') || !el.files?.length) return;
      const files = [...el.files];
      fillOwn((o) => lib.levelsFromFiles(files, o));
    }
    function onSongsInput(e) {
      if (!e.target?.matches?.('[data-rh-find]')) return;
      find = e.target.value; shown = LIST_PAGE;
      const list = songsEl.querySelector('[data-rh-list]'); if (list) list.innerHTML = levelsHtml();
    }

    // ---- keys and fingers in a song -------------------------------------------------------------------
    const letGo = (by) => { if (fingers.delete(by)) song?.release(by); };
    const letAllGo = () => { for (const by of [...fingers]) letGo(by); };
    // TYPING HAS THE WHOLE KEYBOARD while a song plays, as the lanes have their keys: M would open the menu in the middle of MOON. Space and Backspace do
    // nothing, since a typist presses them without meaning to and they would pause the song or leave it. A key somebody gave a job of its own keeps it
    // (a switch box may send Space). And for a moment after the song: the last word is often still being typed.
    //   A second and a half: FOR longer, a slow typist. AGAINST: a key that does nothing seems broken.
    const LAST_WORD_MS = 1500;
    function onTyped(e, key) {
      const letter = /^[a-z]$/.test(key) ? key : null;
      if ((!letter && key !== ' ' && key !== 'backspace') || isTyping(e.target) || boundByPerson(e)) return false;
      if (!song && now() - typedAt > LAST_WORD_MS) return false;
      e.preventDefault(); e.stopPropagation();
      if (!letter || e.repeat || !song) return true;
      typedAt = now();
      press(fingerOf(letter), null, `key:${key}`, letter);
      return true;
    }
    function onLaneKey(e) {
      if (!dead && !hidden && cfg.playMode === TYPING && !e.ctrlKey && !e.altKey && !e.metaKey && (song ? song.state().playing : !songsOpen) && onTyped(e, String(e.key || '').toLowerCase())) return;
      if (dead || hidden || !song || e.ctrlKey || e.altKey || e.metaKey || !song.state().playing) return;
      const key = String(e.key || '').toLowerCase();
      // The number pad is the sixteen pads (or the keys somebody gave them), where there are pads to play.
      const pad = pads && !isTyping(e.target) && !boundByPerson(e) && (kitOn() || cfg.playMode === 'sixteen') ? pads.padOfKey(cfg.pressSound, e.code) : -1;
      if (pad >= 0) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) padPress(pad, 1, `key:${key}`); return; }
      const at = cfg.playMode === TYPING ? -1 : keysFor(cfg.playMode, cfg.laneKeys).indexOf(key);
      if (at < 0 && canEase() && (key === '-' || key === '=' || key === '+') && !isTyping(e.target) && !boundByPerson(e)) { e.preventDefault(); e.stopPropagation(); ease(key === '-' ? -1 : 1); return; }
      if (at < 0 || isTyping(e.target) || boundByPerson(e)) return;
      e.preventDefault(); e.stopPropagation();       // the screen's own shortcut on that letter waits until the song is over
      if (e.repeat) return;
      const by = `key:${key}`;
      fingers.add(by);
      press(cfg.playMode === 'one' || cfg.playMode === 'two' ? null : at, cfg.playMode === 'two' ? (at > 1 ? 1 : 0) : null, by);
    }
    const noMenu = (e) => { if (song) e.preventDefault(); };
    const onLaneKeyUp = (e) => letGo(`key:${String(e.key || '').toLowerCase()}`);
    const onPointerUp = (e) => letGo(`finger:${e.pointerId}:${e.button === 2 ? 2 : 0}`);
    const onPointerCancel = (e) => { letGo(`finger:${e.pointerId}:0`); letGo(`finger:${e.pointerId}:2`); };

    // ---- opening a map --------------------------------------------------------------------------------
    function forgetMap() {
      if (song) stopSong();
      try { if (map?.url) URL.revokeObjectURL(map.url); } catch { /* gone */ }
      map = null;
    }
    const mapName = (file) => String(file?.name || 'the song').replace(/\.(zip|midi?|kar|rmi)$/i, '') || 'the song';
    const diffLabel = (d) => (d.characteristic && d.characteristic !== 'Standard' ? `${d.difficulty} (${d.characteristic})` : d.difficulty);
    function paintMap() {
      if (!mapEl) return;
      if (openEl) openEl.hidden = canEase() || cfg.mapButton === false;
      if (forgetEl) forgetEl.hidden = !map || !!map.own;
      if (!diffsEl) return;
      const list = map?.own ? [] : map?.info?.difficulties || [];
      diffsEl.innerHTML = list.length > 1 ? list.map((d, i) => `<button type="button" data-rh-diff="${i}"`
        + `${map.picked === i ? ' aria-pressed="true"' : ' aria-pressed="false"'}>${esc(diffLabel(d))}</button>`).join('') : '';
    }
    // The map's own line, beside its buttons: the words under the tiles belong to the game, and say "Start" until it starts.
    const sayMap = (text) => { if (mapSayEl) { mapSayEl.textContent = text; mapSayEl.hidden = !text; } };
    async function openMapFile(file) {
      if (dead || !file) return;
      if (song) { stopSong(); render('back'); }
      sayMap('Reading the map…');
      let read;
      try { read = await (isMidi(file.name) ? readMidiSong(file) : readZip(file)); } catch (err) { console.error('rhythm: map', err); read = { problem: 'That map could not be read.' }; }
      if (dead) return;
      if (read.problem) { sayMap(read.problem); return; }
      if (!read.info?.difficulties?.length) { sayMap('That map has no levels in it.'); return; }
      forgetMap();
      nextOwn = null; nextLevel = null;
      map = { name: read.info.title || mapName(file), read, info: read.info, picked: null, notes: null, url: null };
      paintMap();
      await pickDifficulty(read.info.difficulties.length === 1 ? 0 : easiest(read.info.difficulties));
    }
    // Opens on the map's easiest level: FOR the hardest: the map's own showpiece. AGAINST, and it wins: this game starts forgiving.
    const DIFF_ORDER = ['Easy', 'Normal', 'Hard', 'Expert', 'ExpertPlus'];
    const easiest = (list) => list.reduce((best, d, i) => (!whyNot(d) && (whyNot(list[best]) || rankOf(d) < rankOf(list[best])) ? i : best), 0);
    function rankOf(d) { const r = DIFF_ORDER.indexOf(d?.difficulty); return r < 0 ? DIFF_ORDER.length : r; }
    async function pickDifficulty(i, { quiet = false } = {}) {
      const say = quiet ? () => {} : sayMap;
      const m = map;
      const d = m?.info?.difficulties?.[i];
      if (!d || dead) return;
      if (song) { stopSong(); render('back'); }
      const no = whyNot(d);
      if (no) { m.picked = null; m.notes = null; say(no); paintMap(); return; }
      say('Reading the map…');
      let got;
      try { got = await m.read.difficulty(d); } catch (err) { console.error('rhythm: map', err); got = { notes: [], problems: ['This level could not be read.'] }; }
      if (dead || map !== m) return;
      if (!got?.notes?.length) {
        m.picked = null; m.notes = null;
        say(got?.problems?.[0] || 'This level has no notes to play.');
        paintMap();
        return;
      }
      const notes = !!m.own || typeof m.read.parts === 'function';
      if (notes && (kitOn() || cfg.playMode === 'sixteen')) {
        try { await (await getPads()).ready(cfg.pressSound); } catch (err) { console.error('rhythm: pads', err); }      // no kit: the song's own notes
        if (dead || map !== m) return;
      }
      if (notes && makeLiveSong && armed && wantsLive() && liveOk === null) {
        try { liveOk = (await (ctx.liveEnough || liveEnough)()).ok === true; } catch { liveOk = false; }
        if (dead || map !== m) return;
      }
      if (!m.url && !(notes && liveOk === true && armed && wantsLive())) {
        let blob = null;
        try { blob = await m.read.song(); } catch (err) { console.error('rhythm: song', err); }
        if (dead || map !== m) return;
        if (!blob) { say('The song in that map could not be read.'); paintMap(); return; }
        // Ogg does not play everywhere (older Safari): said here, not found out on the first note.
        const probe = makeSongAudio ? null : (typeof Audio === 'function' ? new Audio() : null);
        if (probe && !probe.canPlayType?.(blob.type || 'audio/ogg')) { say('This browser cannot play that map\'s song.'); paintMap(); return; }
        m.url = URL.createObjectURL(blob);
      }
      m.picked = i;
      m.notes = got.notes;
      m.parts = m.read.parts?.() || null;
      if (run && !run.demo) stop();     // a beat going: the next press plays the song
      paintMap();
      say(`${m.name} is ready. Any press plays it.`);
      render();
      ensureLoop();
    }
    function onMapClick(e) {
      if (dead || !(e.target instanceof Element)) return;
      if (e.target.closest('[data-rh-songs-open]')) { if (songsOpen) backFromSongs(); else openSongs(); return; }
      if (e.target.closest('[data-rh-slower]')) { ease(-1); return; }
      if (e.target.closest('[data-rh-faster]')) { ease(1); return; }
      if (e.target.closest('[data-rh-places-open]')) { if (songsOpen) { choosing = 'list'; paintSongs(); songsEl.scrollTop = 0; wantStatus(''); } else openSongs('top'); return; }
      if (e.target.closest('[data-rh-open]')) { try { fileEl?.click(); } catch (err) { console.error('rhythm: open', err); } return; }
      if (e.target.closest('[data-rh-forget]')) {
        forgetMap(); paintMap(); sayMap(''); showResult(null);
        lastResult = null;
        render('forgot'); ensureLoop();
        return;
      }
      const b = e.target.closest('[data-rh-diff]');
      if (b) pickDifficulty(Number(b.dataset.rhDiff));
    }
    function onMapFile() {
      const file = fileEl?.files?.[0];
      if (file) openMapFile(file);
      if (fileEl) fileEl.value = '';      // the same file can be opened again
    }

    // ---- Start, and back to the Start screen ----------------------------------------------------------
    function clearRest() { if (restTimer != null) { try { clearT(restTimer); } catch { /* gone */ } restTimer = null; } }
    function scheduleDemo() {
      const ms = demoReturnMs(cfg.attractAfterMs);
      if (!(ms > 0) || restTimer != null || dead) return;
      restTimer = setT(() => { restTimer = null; if (!dead && started && !run) toStartScreen(); }, ms);
    }
    const demoWanted = () => cfg.attract !== false && !reducedMotion();
    function toStartScreen() {
      if (dead) return;
      clearRest();
      if (run) stop();
      if (song) stopSong();
      closeSongs(); showResult(null);
      check = null; nextOwn = null; nextLevel = null; followFrom = null; demoStage = null;      // whoever comes next starts from the song's own speed
      started = false;
      demo = demoWanted();
      demoAt = now(); demoRested = false; demoMemory = {};
      agent = demo ? gameAgentFor(GAME, 'beat') : null;
      lastResult = null; streak = 0;
      report(false);
      status = ''; statusAt = -1e9;
      if (demo && !hidden) startDemo();
      wantStatus(startLine());
      render();
    }
    // A song's demo has no sound of its own, so somebody who asked for the demo's sounds hears the beat's.
    function startDemo() {
      if (!songFirst() || cfg.attractSound === true) { start({ demo: true }); return; }
      const mode = cfg.playMode;
      if (mode === TYPING && !words) { getWords().then(() => { if (!dead && !hidden && !started && demo && !demoRested && !run && !demoStage && !songsOpen) startDemo(); }); return; }
      const notes = chartOf(cfg.ownSong, cfg.ownLevel);
      const limit = limitNow();
      const thin = createSongRun({ notes, mode, window: cfg.window, gapMs: Number(cfg.minGapMs) || 0, leadMs: Number(cfg.leadMs) || LEAD_DEFAULT, flashLimit: limit, makeAudio: () => null, ...typingOf(TRACK_LEVELS.indexOf(cfg.ownLevel)) }).view();
      clearStage();
      demoStage = { mode, notes: thin.notes, lights: thin.lights, next: 0 };
      ensureLoop();
    }
    // ANY PRESS STARTS A REAL GAME, and the beat with it.
    function startGame() {
      if (dead || started) return false;
      if (run) stop();
      started = true; demo = false; demoStage = null; agent = null; demoMemory = {};
      if (!armed) { armed = true; tones?.resume(); }
      status = ''; statusAt = -1e9;
      start();
      return true;
    }
    // The computer's turn, every frame of the demo: the beat's state in, maybe a press out.
    function demoTick(t) {
      if (!demoRun()) return;
      if (t - demoAt >= demoLimitMs(cfg.attractForMs)) { demoRested = true; stop(); wantStatus(startLine()); return; }
      const k = Math.round((t - run.origin) / run.interval);
      if (k < run.k0) return;
      const info = roundOf(k - run.k0, rounds());
      const prior = judged.get(k);
      const obs = { game: GAME, kind: 'beat', t: t - demoAt, actions: ['press'],
        state: { phase: info.phase, beat: k, msFromBeat: t - beatAt(k), interval: run.interval,
          pressed: !!prior && prior !== 'miss', tiles: tileEls.length, lit: run.tileOf(k - run.k0) } };
      const a = askAgent(agent, obs, { rand, memory: demoMemory });
      if (a && a.act === 'press' && demoRun()) judgePress(t, a.tile == null ? null : Number(a.tile));
    }

    // ---- the loop ----------------------------------------------------------------------------------
    function ensureLoop() {
      if (loopHandle != null || dead || hidden) return;
      if (!run && !song && !demoStage && !check && statusWant === status) return;
      loopHandle = clock.request(frame);
    }
    function stopLoop() {
      if (loopHandle != null) { try { clock.cancel(loopHandle); } catch { /* gone */ } }
      loopHandle = null;
    }
    function frame() {
      loopHandle = null;
      if (dead) return;
      tick(now());
      ensureLoop();
    }

    function tick(t) {
      // A limit changed during a song: it starts again under the new limit, as the beat does just below.
      if (song && limitNow() !== songLimit) restart();
      if (song) {
        song.step();
        part?.step(song?.view().missed);
        if (song) follow?.step(song.view().missed);
        if (song && follow) trail?.at(song.view().t, follow.state().speed);
        streak = song.result().run;
        paintStage();
        render();
        return;
      }
      if (check) { tickCheck(t); render(); return; }
      if (demoStage) paintDemo(t);
      // A limit lowered (or raised) while the beat runs: the beat is re-made at the new cap at once,
      // rather than finishing the round too fast for the person the new limit is for.
      if (run && limitNow() !== run.limit) restart();
      if (run) {
        const win = windowMs(cfg.window, run.interval);
        // beats that have started since the last look
        const kNow = Math.floor((t - run.origin) / run.interval);
        for (let k = lastSeen + 1; k <= kNow && run; k++) onBeat(k, t);
        if (!run) { render(); return; }            // a round with nobody in it stopped the beat
        lastSeen = Math.max(lastSeen, kNow);
        if (run.demo) { demoTick(t); if (!run) { render(); return; } }
        // beats whose window has closed with no press: a miss (no mark, no sound - just not a hit)
        for (let k = Math.max(run.k0, kNow - 2); k <= kNow; k++) {
          if (!run) break;
          const info = roundOf(k - run.k0, rounds());
          if (info.phase === 'play' && !judged.has(k) && t - (Number(cfg.pressOffset) || 0) > beatAt(k) + win) {
            judged.set(k, 'miss'); streak = 0;
          }
        }
        if (lit && t >= lit.until) lit = null;
        if (run) scheduleClicks(t);
      }
      render();
    }

    function onBeat(k, t) {
      if (!run) return;
      const rel = k - run.k0;
      if (rel < 0) return;
      const info = roundOf(rel, rounds());
      if (info.phase === 'count' || info.phase === 'play') {
        lit = { k, tile: run.tileOf(rel), until: beatAt(k) + run.interval * LIT_FRACTION };
        if (t >= lit.until) lit = null;   // a stalled frame: that light has already been and gone
      } else lit = null;
      if (info.phase === 'count' && info.beat === 0) {
        round = { index: info.round, hits: 0, presses: 0, beats: Number(cfg.roundBeats) || 0 };
        lastResult = null;
      }
      // The words change on the beat's own events, never every frame: a verdict stays up until the
      // next one, and "Go!" does not paper over a press that was already judged.
      if (info.phase === 'count') wantStatus(`Get ready: ${info.left}`);
      else if (info.phase === 'play' && info.beat === 0 && !judged.has(k)) wantStatus('Go!');
      if (info.phase === 'play') {
        if (!round) round = { index: info.round, hits: 0, presses: 0, beats: Number(cfg.roundBeats) || 0 };
        if (!(round.beats > 0) && !run.demo) {
          quietBeats++;
          if (cfg.stopWhenIdle && quietBeats > IDLE_BEATS) { stop('idle'); return; }
        }
      }
      if (info.phase === 'rest' && info.beat === 0 && round) endRound();
    }

    function endRound() {
      const r = round;
      // THE DEMO NEVER COUNTS: no stats, no points, no "how it went" - and it goes round again.
      if (run?.demo) return;
      lastResult = { hits: r.hits, beats: r.beats };
      stats = { ...stats, rounds: (Number(stats.rounds) || 0) + 1, bestRound: Math.max(Number(stats.bestRound) || 0, r.hits) };
      try { state?.set?.({ stats }); } catch (err) { console.error('rhythm: save', err); }
      const pts = Math.round(Number(cfg.roundPoints) || 0);
      if (pts > 0 && ledger && r.beats > 0 && r.hits >= Math.ceil((Number(cfg.goodRoundPct) || 75) / 100 * r.beats)) {
        Promise.resolve(ledger.award({ amount: pts, source: GAME, type: 'Play', tags: [GAME],
          note: `Rhythm: ${r.hits} of ${r.beats} on the beat` })).catch((err) => console.error('rhythm: points', err));
      }
      if (cfg.stopWhenIdle && r.presses === 0) { stop('idle'); return; }
      wantStatus(`${r.hits} of ${r.beats} on the beat! Next round coming.`);
    }

    // ---- a press ------------------------------------------------------------------------------------
    function press(tile = null, side = null, by = null, letter = null) {
      if (dead || songsOpen) return;
      if (check) { check.taps.push(now() - check.from); return; }
      if (loading) return;           // its song is on the way
      if (startGame()) return;       // waiting for Start: any press is Start, and the beat begins
      if (song) { songPress(tile, side, by, letter); return; }
      if (!armed) { armed = true; tones?.resume(); if (run) tones?.setActive(cfg.sound !== 'off'); }
      quietBeats = 0;
      clearRest();
      if (!run) { start(); return; }
      const t = now();
      tick(t);                       // catch up first, so the press is judged against the beat as it is now
      if (!run) { start(); return; }
      judgePress(t, tile);
    }
    // One press, judged against the beat. The person's presses and the demo's both come here; only the
    // person's make a sound unless the demo was asked for its sounds, and only theirs are ever counted
    // (endRound and render leave a demo run out).
    function judgePress(t, tile) {
      const win = windowMs(cfg.window, run.interval);
      const j = judge(t, { origin: run.origin, interval: run.interval, window: win, offset: Number(cfg.pressOffset) || 0 });
      const info = roundOf(j.k - run.k0, rounds());
      if (info.phase !== 'play') { render(); return; }     // counting in, or resting: not judged
      if (round) round.presses++;
      const prior = judged.get(j.k);
      if (prior && prior !== 'miss') { render(); return; }     // one answer per beat
      let verdict = j.verdict;
      if (verdict === 'hit' && cfg.target === 'tile' && tile != null && tile !== run.tileOf(j.k - run.k0)) verdict = 'wrong';
      if (prior === 'miss' && verdict === 'hit') verdict = 'late';   // a window already closed is not reopened
      judged.set(j.k, verdict);
      if (verdict === 'hit') {
        streak++;
        if (round) round.hits++;
        if (cfg.hitSound && tones && (!run.demo || cfg.attractSound === true)) tones.tone(HIT_BLIP.f, HIT_BLIP.ms, { type: 'sine', level: 0.5 });
      } else streak = 0;
      wantStatus(VERDICT_WORDS[verdict]);
      render();
      ensureLoop();
    }

    // ---- drawing --------------------------------------------------------------------------------------
    function buildTiles() {
      const n = Math.max(1, Math.round(Number(cfg.tiles) || 4));
      if (tileEls.length === n) return;
      tilesEl.innerHTML = Array.from({ length: n }, (_, i) => `<div class="rh-tile" data-tile="${i}" role="img" aria-label="tile ${i + 1}">`
        + '<span class="rh-dot" aria-hidden="true"></span><span class="rh-mark" data-mark-text></span></div>').join('');
      tileEls = [...tilesEl.querySelectorAll('.rh-tile')];
    }
    function render(reason = '') {
      if (dead || !rootEl) return;
      buildTiles();
      const root = rootEl.querySelector('[data-rh]');
      if (easeEl && easeEl.hidden === canEase()) {
        easeEl.hidden = !canEase();
        mapEl.querySelector('[data-rh-places-open]').hidden = canEase();
        openEl.hidden = canEase() || cfg.mapButton === false;
      }
      if (root) {
        root.dataset.motion = reducedMotion() ? 'reduce' : 'full';
        root.dataset.running = run || song ? '1' : '0';
        root.dataset.song = song || demoStage || check?.part === 'eye' ? '1' : '0';
        root.dataset.over = songsOpen ? 'songs' : resultEl && !resultEl.hidden ? 'result' : '';
        root.dataset.started = started ? '1' : '0';
        root.dataset.demo = demoRun() ? '1' : '0';
      }
      if (overlayEl) {
        const html = started ? '' : startOverlayHtml({ demo: demo && !demoRested, note: false });
        if (html !== lastOverlay) { overlayEl.innerHTML = html; lastOverlay = html; }
        overlayEl.hidden = started || songsOpen;
      }
      // The hit mark is itself a change on the screen, so under a flash limit it keeps the same rule as
      // the lights: at the fastest tempos a hit whose mark would come too soon after the last one is
      // still counted, sounded and tallied - it just does not draw a mark. No limit: every hit is marked.
      const tNow = now();
      if (lit && judged.get(lit.k) === 'hit' && markedK !== lit.k && tNow - lastMarkAt >= markGapMs(limitNow())) {
        markedK = lit.k; lastMarkAt = tNow;
      }
      tileEls.forEach((el, i) => {
        const on = !!lit && lit.tile === i;
        const hit = on && markedK === lit.k;
        if ((el.dataset.lit === '1') !== on) el.dataset.lit = on ? '1' : '0';
        const mark = hit ? 'hit' : '';
        if ((el.dataset.mark || '') !== mark) {
          if (mark) el.dataset.mark = mark; else delete el.dataset.mark;
          el.querySelector('[data-mark-text]').textContent = hit ? '✓ Hit!' : '';
        }
      });
      // the words
      if (!started) {
        wantStatus(startLine());
      } else if (song) {
        // A song's words are set by its own events (startSong, songPress, the pause verb).
      } else if (check || loading) {
        // ...and so are the test's, and a song's on its way.
      } else if (!run) {
        if (reason || !status) {
          const what = mapReady() || songFirst() ? 'the song' : 'the beat';
          const after = nextOwn && TRACKS.find((x) => x.id === nextOwn);
          wantStatus(lastResult ? `${lastResult.hits} of ${lastResult.beats} on the beat. ${after ? `Press for the next song, ${after.title}${nextLevel && nextLevel !== TRACK_LEVELS[map?.picked] ? `, on ${nextLevel}` : ''}.` : 'Press to play again.'}`
            : (reason === 'back' ? `Stopped. Press to start ${what} again.`
              : reason === 'paused' ? 'Paused. Press to go on.' : `Press to start ${what}.`));
        }
      } else if (lastSeen < run.k0 && reason === 'start') wantStatus('Get ready…');
      flushStatus();
      // THE DEMO NEVER SCORES: nothing drawn, nothing published.
      if (!started) {
        if (scoreEl && scoreEl.textContent !== '') { scoreEl.textContent = ''; scoreEl.hidden = true; }
        return;
      }
      if (jam) { if (scoreEl && scoreEl.textContent !== '') { scoreEl.textContent = ''; scoreEl.hidden = true; } return; }     // no score: none drawn, none published
      const own = showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
      const hits = round ? round.hits : (lastResult ? lastResult.hits : 0);
      const of = round?.beats || lastResult?.beats || 0;
      const txt = own ? `✓ ${hits}${of ? ` of ${of}` : ''} on the beat${streak > 1 ? ` · ${streak} in a row` : ''}` : '';
      if (scoreEl && newWords(scoreEl, txt)) { scoreEl.textContent = txt; scoreEl.hidden = !txt; }
      try {
        score?.set(hits, { target: of || null, detail: `${streak} in a row · best round ${Math.max(Number(stats.bestRound) || 0, hits)}` });
      } catch (err) { console.error('rhythm: score', err); }
    }

    function onPointerDown(e) {
      if (dead || !(e.target instanceof Element) || !mount.contains(e.target)) return;
      if (e.target.closest('[data-rh-map], [data-rh-songs]')) return;     // their own buttons, not a press in the game
      const right = e.button === 2;
      if (e.button > 0 && !(song && right)) return;                        // the middle button, or a right click with no song: the browser's
      const by = `finger:${e.pointerId}:${right ? 2 : 0}`;
      if (song) fingers.add(by);
      if (song && e.target === stageEl && cfg.playMode !== PLAY_MODE_DEFAULT) {
        const r = stageEl.getBoundingClientRect();
        // Two buttons on a mouse are the two buttons: the right one is right, wherever it points.
        press(right && cfg.playMode === 'two' ? 1 : nearestTarget(stageLayout(cfg.playMode, r.width, r.height), e.clientX - r.left, e.clientY - r.top), null, by);
        return;
      }
      const t = e.target.closest('[data-tile]');
      press(t ? Number(t.dataset.tile) : null, null, by);
    }

    return {
      __probe: () => ({ cfg: { ...cfg }, running: !!run, run: run ? { ...run } : null, lit: lit ? { ...lit } : null,
        round: round ? { ...round } : null, lastResult, streak, armed, looping: loopHandle != null, status,
        judged: new Map(judged), stats: { ...stats }, tones: tones?.state() || null,
        started, demo, demoRun: demoRun(), demoRested, agent: agent?.id || null, restPending: restTimer != null,
        song: song ? song.state() : null, map: map ? { name: map.name, picked: map.picked, notes: map.notes?.length || 0, ready: mapReady() } : null,
        songsOpen, backdrop: backdrop ? backEl.querySelector('.ls')?.dataset.scene || null : null, own: { state: own.state, levels: own.levels.length, busy: own.busy, said: own.said }, loading: !!loading, nextOwn,
        check: check ? { part: check.part, from: check.from, taps: check.taps.length } : null, demoStage: demoStage ? { notes: demoStage.notes.length, next: demoStage.next } : null,
        place: backdrop?.made ? { id: backdrop.made, seed: backSeed, look: backdrop.look() } : null,
        follow: follow ? follow.state() : null, nextLevel, turns, band: band ? band.look : null,
        labels: song ? labelsFor(cfg.playMode) : null, typing: song && cfg.playMode === TYPING ? song.view().notes.map(({ ms, letter, finger, word }) => ({ ms, letter, finger, word })) : null, sampler: sampler ? { has: sampler.has.length } : null, pads: pads ? pads.list() : null, midi: !!midi?.on(),
        jam: jam ? { presses: jam.presses, scale: jam.scale } : null,
        stage: song || demoStage || check ? { frame: stageFrame, ticks: stageFrameTick, skin: stageSkin, lit: targetLitAt.slice(), pops: pops.slice() } : null }),
      __tick: () => { if (!dead) tick(now()); },
      __openMap: (file) => openMapFile(file),
      __pickLevel: (i) => pickDifficulty(i),
      init() {
        let cssHref = '';
        try { cssHref = new URL('../rhythm.css', import.meta.url).href; } catch { /* unstyled, still works */ }
        ensureStartStyle(mount.ownerDocument || (typeof document !== 'undefined' ? document : null));
        mount.innerHTML = `${cssHref ? `<link rel="stylesheet" data-rh-css href="${esc(cssHref)}">` : ''}`
          + '<div class="rh-wrap gs-host" data-rh-root><div class="rh" data-rh>'
          // The map's row is on top: the Start button (game_start.js) sits along the bottom of a panel and would cover it.
          + '<div class="rh-map" data-rh-map><button type="button" data-rh-songs-open>Songs</button><button type="button" data-rh-places-open>Place…</button><span class="rh-levels" data-rh-ease hidden role="group" aria-label="The tempo"><button type="button" data-rh-slower>Slower</button><button type="button" data-rh-faster>Faster</button></span><button type="button" data-rh-open title="A Beat Saber map, as a .zip, from this device. It stays on this device.">Open a map…</button>'
          + `<input type="file" accept=".zip,application/zip,${MIDI_ACCEPT}" data-rh-file hidden aria-label="A Beat Saber map, as a .zip, or a song as a MIDI file">`
          + '<span class="rh-levels" data-rh-diffs></span><button type="button" data-rh-forget hidden>Close the map</button>'
          + '<span class="rh-map-say" data-rh-map-say role="status" aria-live="polite" hidden></span></div>'
          + '<div class="rh-tiles" data-tiles></div><div class="rh-back" data-rh-back aria-hidden="true"></div><canvas class="rh-stage" data-rh-stage aria-label="The song: notes coming to a target"></canvas>'
          + '<div class="rh-songs" data-rh-songs hidden></div><div class="rh-result" data-rh-result hidden></div>'
          + '<div class="rh-bar"><p class="rh-say" role="status" aria-live="polite"></p><p class="rh-score" data-score hidden></p></div>'
          + '</div><div data-start-host hidden></div></div>';
        rootEl = mount.querySelector('[data-rh-root]');
        overlayEl = mount.querySelector('[data-start-host]');
        tilesEl = mount.querySelector('[data-tiles]');
        sayEl = mount.querySelector('.rh-say');
        scoreEl = mount.querySelector('[data-score]');
        mapEl = mount.querySelector('[data-rh-map]');
        fileEl = mount.querySelector('[data-rh-file]');
        diffsEl = mount.querySelector('[data-rh-diffs]');
        forgetEl = mount.querySelector('[data-rh-forget]');
        openEl = mount.querySelector('[data-rh-open]');
        easeEl = mount.querySelector('[data-rh-ease]');
        mapSayEl = mount.querySelector('[data-rh-map-say]');
        stageEl = mount.querySelector('[data-rh-stage]');
        mapEl.addEventListener('click', onMapClick);
        fileEl.addEventListener('change', onMapFile);
        mount.addEventListener('pointerdown', onPointerDown);
        songsEl = mount.querySelector('[data-rh-songs]');
        resultEl = mount.querySelector('[data-rh-result]');
        backEl = mount.querySelector('[data-rh-back]');
        songsEl.addEventListener('click', onSongsClick);
        songsEl.addEventListener('change', onSongsChange);
        songsEl.addEventListener('input', onSongsInput);
        stageEl.addEventListener('contextmenu', noMenu);
        window.addEventListener('keydown', onLaneKey, true);
        window.addEventListener('keyup', onLaneKeyUp, true);
        window.addEventListener('pointerup', onPointerUp, true);
        window.addEventListener('pointercancel', onPointerCancel, true);
        window.addEventListener('blur', letAllGo);

        try { ledger = typeof ctx.makeEvents === 'function' ? createPointsLedger({ makeEvents: ctx.makeEvents, instanceId: ctx.instanceId, bus }) : null; }
        catch (err) { ledger = null; console.error('rhythm: no points ledger', err); }
        score = createScoreSource(bus, { source: GAME, label: SCORE_LABEL, instance: ctx.instanceId || null,
          onShownChange: () => render() });
        tones = createGameTones({ audio, audioId: `${GAME}:${ctx.instanceId || 'rh'}`, volume: 0.5,
          ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {}) });

        midi = createMidiPlay({ state, tell: (words) => { midiSaid = words; paintSongs(); }, draw: () => paintSongs(), onNote: onMidi, ...(ctx.midi ? { midi: ctx.midi } : {}) });
        if (state?.get?.()?.midi === true) getPads().then(() => midi?.start()).catch((err) => console.error('rhythm: midi', err));
        const applyCfg = (snap) => {
          const s = snap || {};
          const was = cfg;
          const next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          next.tempo = clampBpm(next.tempo);
          if (!TRACKS.some((t) => t.id === next.ownSong)) next.ownSong = DEFAULTS.ownSong;
          next.ownLevel = oneOf(next.ownLevel, TRACK_LEVELS, DEFAULTS.ownLevel);
          if (!/^(song|kit:[\w-]{1,40})$/.test(next.pressSound)) next.pressSound = DEFAULTS.pressSound;
          next.bandShift = oneOf(next.bandShift, ['turns', 'same'], DEFAULTS.bandShift);
          next.follow = oneOf(next.follow, FOLLOWS, DEFAULTS.follow);
          for (const k of ['tuneSound', 'chordSound']) next[k] = oneOf(next[k], INSTRUMENTS.map((x) => x.value), 'song');
          next.signs = oneOf(next.signs, ['place', 'screen', 'off'], DEFAULTS.signs);
          next.tempoWorth = oneOf(next.tempoWorth, Object.keys(TEMPO_WORTHS), DEFAULTS.tempoWorth);
          if (next.ownLevel !== was.ownLevel || next.follow !== was.follow || next.startTempo !== was.startTempo || next.topTempo !== was.topTempo) { nextLevel = null; followFrom = null; }
          next.playMode = oneOf(next.playMode, WAYS_TO_PLAY, DEFAULTS.playMode);
          next.wrongLetter = oneOf(next.wrongLetter, WRONG_LETTERS, DEFAULTS.wrongLetter);
          next.typeWords = oneOf(next.typeWords, ['level', 'short', 'any'], DEFAULTS.typeWords);
          next.pattern = oneOf(next.pattern, PATTERNS, DEFAULTS.pattern);
          if (!Object.prototype.hasOwnProperty.call(WINDOWS, next.window)) next.window = DEFAULTS.window;
          if (s.ownScore !== undefined) next.ownScore = s.ownScore;
          // The old row: "The beat starts: as soon as it is on the screen" IS autostart on.
          if (s.autostart === undefined && s.startOn === 'open') next.autostart = true;
          cfg = next;
          if (s.stats && typeof s.stats === 'object') stats = keepStats(stats, s.stats);
          if (tileEls.length && Number(next.tiles) !== tileEls.length) { tileEls = []; }
          // A song restarts on the rows it is worked out from; the beat, on its own.
          const rows = song ? ['playMode', 'minGapMs', 'leadMs', 'window', 'pressOffset', 'songWaits', 'songWaitMs', 'songGiveUp', 'missedNote', 'missesDull', 'jam', 'follow', 'startTempo', 'topTempo', ...(next.playMode === TYPING ? ['wrongLetter', 'typeWords'] : [])]
            : ['tempo', 'tiles', 'pattern', 'beatFrom', 'countIn', 'roundBeats', 'restBeats'];
          if ((song || demoStage) && ['noteLeft', 'noteRight', 'backdrop', 'backdropMotion', 'backdropShift', 'pieces'].some((k) => next[k] !== was[k])) {
            if (next.backdropShift !== was.backdropShift) newPlace();
            paintSkin(); stagePainted = false;
          }
          if (songsOpen && next.backdrop !== was.backdrop) paintSongs();
          // Another kit in the middle of a song: once its sounds are in memory, from the top. Back to the song's own notes needs nothing.
          if (song && next.pressSound !== was.pressSound) {
            if (!kitOn()) return true;
            getPads().then((p) => p.ready(next.pressSound)).then(() => { if (song && !dead && cfg.pressSound === next.pressSound) restart(); }).catch((err) => console.error('rhythm: pads', err));
          }
          return rows.some((k) => next[k] !== was[k]);
        };
        applyCfg(state?.get?.());
        // Row 2.97: "Its sound comes out of" (the Sound tab) sends this game's sound to that speaker.
        unSpeaker = followPanelSpeaker(state, () => [tones, songSink]);
        state?.subscribe?.((s) => {
          if (applyCfg(s)) restart();
          paintMap();
          // "While nobody is playing" changed while it waits for Start: the demo follows at once.
          if (!started && !songsOpen && (demoWanted() !== demo || (demo && !demoRested && !!demoStage !== (songFirst() && cfg.attractSound !== true)))) { toStartScreen(); return; }
          tones?.setActive(!!run && armed && cfg.sound !== 'off' && (!run.demo || cfg.attractSound === true));
          render();
        });

        bus.subscribe(TEMPO_TOPIC, (raw) => {
          const t = normalizeTempo(raw);
          if (!t) return;
          const changed = !screenTempo || t.bpm !== screenTempo.bpm || t.origin !== screenTempo.origin;
          screenTempo = t;
          if (changed && cfg.beatFrom === 'screen') restart();
        });
        // Every press verb is a tap: one switch, two switches, or the scanning "next" switch all play.
        bus.subscribe(`${GAME}/select`, () => (songsOpen ? walk?.select() : press()));
        // In a song played on two buttons, Next is the right tile and Prev the left (rhythm_song.js).
        bus.subscribe(`${GAME}/next`, () => (songsOpen ? walk?.next() : press(null, cfg.playMode === 'two' ? 1 : null)));
        bus.subscribe(`${GAME}/prev`, () => (songsOpen ? walk?.prev() : press(null, cfg.playMode === 'two' ? 0 : null)));
        // back stops the beat (a person stopping it, not a gate: nothing waits behind it).
        bus.subscribe(`${GAME}/back`, () => {
          if (songsOpen) { backFromSongs(); return; }
          if (check) { stopCheck('Stopped. Nothing was changed.'); return; }
          if (song) { stopSong(); render('back'); ensureLoop(); return; }
          if (run && !run.demo) stop('back');
        });
        bus.subscribe(`${GAME}/slower`, () => ease(-1));
        bus.subscribe(`${GAME}/faster`, () => ease(1));
        // PAUSE / PLAY: the bar's button, Space, "pause" / "play" (once actions.js maps the verbs here).
        // Pause stops the beat; play starts it - or, waiting for Start, starts the game.
        bus.subscribe(`${GAME}/pause`, () => {
          if (song) { song.pause(); lit = null; wantStatus('Paused. Press to go on.'); render(); ensureLoop(); return; }
          if (started && run && !run.demo) stop('paused');
        });
        bus.subscribe(`${GAME}/play`, () => {
          if (songsOpen || check || loading) return;
          if (startGame()) return;
          if (song) { if (!song.state().playing) songPress(null, null); return; }
          if (!run) { quietBeats = 0; clearRest(); start(); }
        });
        // Back to the Start screen (and the demo).
        bus.subscribe(`${GAME}/attract`, () => toStartScreen());

        paintMap();
        render();
        // OPENS WAITING FOR START, unless this panel starts by itself (game_start.js).
        startOrWait(ctx, { fallback: DEFAULTS.autostart, values: () => cfg, waiting: () => !dead && !started, wait: toStartScreen, start: (late) => {
          if (late) { clearRest(); if (run) stop(); demo = false; demoStage = null; agent = null; status = ''; statusAt = -1e9; }   // the demo's beat is put away
          started = true; start();
        } });
      },
      onResize() {},
      onHide() {
        hidden = true; midi?.show(false);
        if (song) { stopSong(); render('hidden'); }
        if (check) stopCheck('');
        if (run) stop(run.demo ? '' : 'hidden');
        try { state?.flush?.(); } catch { /* nothing */ }
      },
      // Back on screen, still waiting: the demo picks up again (unless it had already run its time).
      onShow() { hidden = false; midi?.show(true); if (!started && demo && !demoRested && !run && !songsOpen) { if (demoStage) ensureLoop(); else startDemo(); } render(); },
      destroy() {
        try { unSpeaker?.(); } catch { /* gone */ } unSpeaker = null;
        forgetMap();          // the map goes when the panel does: nothing of it is kept
        dead = true;
        clearRest();
        stopLoop();
        run = null;
        mapEl?.removeEventListener('click', onMapClick);
        fileEl?.removeEventListener('change', onMapFile);
        mount.removeEventListener('pointerdown', onPointerDown);
        walk?.destroy(); walk = null;
        midi?.destroy(); midi = null; pads?.destroy(); wordLevel?.destroy(); wordLevel = null;
        backdrop?.destroy(); backdrop = null;
        songsEl?.removeEventListener('click', onSongsClick);
        songsEl?.removeEventListener('change', onSongsChange);
        songsEl?.removeEventListener('input', onSongsInput);
        stageEl?.removeEventListener('contextmenu', noMenu);
        window.removeEventListener('keydown', onLaneKey, true);
        window.removeEventListener('keyup', onLaneKeyUp, true);
        window.removeEventListener('pointerup', onPointerUp, true);
        window.removeEventListener('pointercancel', onPointerCancel, true);
        window.removeEventListener('blur', letAllGo);
        try { tones?.destroy(); } catch { /* gone */ }
        tones = null;
        try { score?.destroy(); } catch { /* gone */ }
        score = null;
        try { ledger?.destroy?.(); } catch { /* gone */ }
        ledger = null;
      },
    };
  },
);
