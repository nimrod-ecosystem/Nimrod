// spoken_roll.js — A REAL DICE ROLL, SAID ALOUD: "hey, I just rolled a 6", "Betty just rolled a 3" (row 2.776).
//
// Mike, 2026-12-25: *"that could be a setting in the game when you're playing. So if we're playing with real dice ... hopefully
// it'll know like when you're telling it like, hey, I just rolled a 6, hey, Betty just rolled a 3."*
//
// CHECKED FIRST: talk_window.js already gives a panel words without the wake phrase, and play_as.js matches players' names in a
// command. Nothing read a roll out of a sentence. This is that, and the few lines that join it to the talk window.
//
// *** NO AI, ARGUED. *** Mike guessed it would depend on which model somebody uses. FOR a model: any wording at all. AGAINST, and it
// wins: the sentences people say are a handful of shapes, a table around a board game must work with no AI set up, and a
// wrong guess moves somebody's piece. So a sentence this does not know is nothing (null) and the game keeps waiting; the
// number can always be pressed instead. Room talk stays here: nothing said to a game is sent anywhere by this file.
//
// *** WHAT IS NOT A ROLL: *** a question ("did you roll a 6?"), a wish ("I need a 6", "if I roll a 6"), a denial ("I didn't roll a
// 6"). They all have the number in them, so they are looked for first.

import { soundsAlike } from './input_speech.js';
import { createTalkWindow } from './talk_window.js';

const NUMBERS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
  twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
// What a recogniser writes for a number said on its own. Taken only where a number has to be (right after "rolled a").
const SOUNDS_LIKE = { won: 1, to: 2, too: 2, tree: 3, free: 3, for: 4, fore: 4, sicks: 6, sex: 6, ate: 8 };
const PLURALS = { ones: 1, twos: 2, threes: 3, fours: 4, fives: 5, sixes: 6 };
const ROLLED = new Set(['rolled', 'roll', 'rolls', 'got', 'threw', 'landed']);
const FILLER = new Set(['a', 'an', 'the', 'just', 'another', 'on', 'only', 'its', 'it', 'was', 'is', 'number', 'me']);
const NOT_A_ROLL = /\b(if|when|need|needs|needed|want|wants|wanted|hope|hoping|wish|unless|cant|cannot|didnt|dont|doesnt|never|not|did|does|do|what|who|gonna|will|should|could|would|can|let|lets)\b/;
const FIXES = /^(no|nope|wait|sorry|actually|i mean|i meant)\b/;
const ME = new Set(['i', 'ive', 'we', 'weve', 'me']);
const THEY = new Set(['he', 'she', 'they', 'you', 'hes', 'shes', 'theyve', 'youve']);
const LEAD = new Set(['hey', 'ok', 'okay', 'so', 'and', 'then', 'well', 'um', 'uh', 'yay', 'oh', 'yes', 'yeah', 'no', 'nope', 'wait', 'sorry',
  'actually', 'mean', 'meant', 'look', 'has', 'have', 'just', 'now', 'computer', 'please']);

const tokens = (t) => String(t ?? '').toLowerCase().replace(/[’']/g, '').replace(/-/g, ' ').replace(/[^a-z0-9\u00c0-\u024f\s]/g, ' ')
  .split(/\s+/).filter(Boolean);
const numberOf = (w, loose) => (/^\d{1,2}$/.test(w) ? Number(w)
  : Object.hasOwn(NUMBERS, w) ? NUMBERS[w] : loose && Object.hasOwn(SOUNDS_LIKE, w) ? SOUNDS_LIKE[w] : null);

/** The player a name means: { id } for exactly one, else null. A name one sound off counts when it is near only one. */
function playerNamed(words, players) {
  const said = words.join(' ');
  if (!said) return null;
  const rows = (players || []).map((p) => ({ id: p.id, names: [p.name, ...(p.names || [])].map((n) => tokens(n).join(' ')).filter(Boolean) }));
  const exact = rows.filter((r) => r.names.some((n) => n === said || n.split(' ')[0] === said));
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  const near = rows.filter((r) => r.names.some((n) => soundsAlike(n, said) || soundsAlike(n.split(' ')[0], said)));
  return near.length === 1 ? near[0] : null;
}

/**
 * A roll out of a sentence, or null when it is not one. PURE.
 *   players  [{ id, name, names? }]     current  whose turn it is     speaker  the id of who spoke, when that is known
 *   dice     how many dice (1)          sides    on each (6)
 * Returns { who, by, rolls, total, fits, fix, heard }:
 *   who    a player's id, or null when a name was said that no player has (`heard` is that name): ask, do not guess
 *   by     'name' | 'speaker' | 'turn': how `who` was decided ("I" with nobody known to be speaking is whoever's turn it is)
 *   fits   false when these dice cannot make that number ("I rolled a 9" with one die)
 *   fix    it began "no", "actually", "I meant": it changes the last roll
 */
export function rollFor(text, { players = [], current = null, speaker = null, dice = 1, sides = 6 } = {}) {
  const w = tokens(text);
  if (!w.length || w.length > 16 || /\?\s*$/.test(String(text))) return null;
  const line = w.join(' ');
  if (NOT_A_ROLL.test(line)) return null;
  const fix = FIXES.test(line);
  const max = dice * sides;
  const done = (rolls, who, by, heard = null) => {
    const total = rolls.reduce((a, b) => a + b, 0);
    const fits = rolls.length <= dice && total >= dice && total <= max && (rolls.length === 1 || rolls.every((n) => n >= 1 && n <= sides));
    return { who, by, rolls, total, fits, fix, heard };
  };
  // Every number from `i` on, joined by "and" or "plus"; anything else after them ("points", "cards") means it was not dice.
  const read = (i, loose) => {
    let k = i;
    while (k < w.length && FILLER.has(w[k])) k += 1;
    if (w[k] === 'double' || w[k] === 'doubles') {
      const n = PLURALS[w[k + 1]] ?? numberOf(w[k + 1] || '', false);
      return n != null && k + 2 >= w.length ? [n, n] : null;
    }
    const out = [];
    for (; k < w.length; k += 1) {
      if (out.length && (FILLER.has(w[k]) || w[k] === 'and' || w[k] === 'plus')) continue;
      const n = numberOf(w[k], loose && !out.length);
      if (n == null) return out.length && ['this', 'time', 'again', 'yay', 'too', 'now', 'there'].includes(w[k]) ? out : null;
      out.push(n);
    }
    return out.length ? out : null;
  };
  const mine = () => (speaker != null && players.some((p) => p.id === speaker) ? [speaker, 'speaker'] : [current, 'turn']);
  const at = w.findIndex((x) => ROLLED.has(x));
  if (at < 0) {
    // The number by itself, said at the table: "six", "a four", "it's a 5", "no, a 3". Never a look-alike word.
    let i = 0;
    while (i < w.length && LEAD.has(w[i]) || w[i] === 'i') i += 1;
    const rolls = read(i, false);
    return rolls ? done(rolls, current, 'turn') : null;
  }
  const rolls = read(at + 1, true);
  if (!rolls) return null;
  const before = w.slice(0, at).filter((x) => !LEAD.has(x));
  const last = before.at(-1);
  if (!before.length) return done(rolls, ...mine());
  if (ME.has(last)) return done(rolls, ...mine());
  if (THEY.has(last)) return done(rolls, current, 'turn');
  const name = before.slice(-3);
  for (let k = 0; k < name.length; k += 1) {
    const p = playerNamed(name.slice(k), players);
    if (p) return done(rolls, p.id, 'name');
  }
  return done(rolls, null, 'name', last);
}

/**
 * Listen for a roll while a game waits for one. `on(true)` when a roll is wanted, `on(false)` when it is not; the talk window's
 * own quiet time also shuts it, so a table that wandered off is not listened to. `bus` is the panel's own (`ctx.bus`). Opens no microphone: the screen's
 * "Spoken commands" does, and `hint()` says so when that is off.
 *   players(), current(), dice(), sides()   read when something is heard
 *   personOf(speaker) -> a player's id      from { who, person } when the speech program can tell voices apart
 *   onRoll(roll)                            rollFor's answer. Show it before moving: speech is sometimes wrong
 */
export function createRollListener({ bus, source, instanceId = null, players = () => [], current = () => null, dice = () => 1, sides = () => 6,
  personOf = (s) => s?.person ?? null, idleMs, onRoll = () => {}, onChange = () => {} } = {}) {
  const talk = createTalkWindow({ bus, source, instanceId, ...(idleMs ? { idleMs } : {}), onChange,
    onText: (text, heard) => {
      const r = rollFor(text, { players: players(), current: current(), dice: dice(), sides: sides(),
        speaker: heard?.speaker?.who ? personOf(heard.speaker) : null });
      if (r) onRoll(r);
    } });
  return { ...talk, listening: () => talk.on(), on: (want) => { if (!!want !== talk.on()) talk.toggle(); } };
}
