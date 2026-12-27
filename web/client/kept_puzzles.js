// kept_puzzles.js — PUZZLES A PERSON KEEPS: solved in an escape room, then used in a room of their own (row 2.838, 2026-12-26).
//
// Mike, 2026-12-26: "for every puzzle you complete, you unlock that puzzle ... you can just put the bookshelf in the room ... if you
// pull all the books out in the right order, it unlocks your hidden ... module or whatever you want."
//
// Looked first: how a puzzle is dealt, pressed and solved is escape_quest.js, used here as it is; what was earned is unlocks.js
// and unlockables.js; a piece of a room that opens a module is room_things.js. New here: which puzzles can be kept, with an answer
// the person chose. modules/puzzle_lock.js draws them.
//
// TO ADD ONE: a row here, a drawing in modules/puzzle_lock.js, a piece in room_parts.js, and a line in unlockables.js. Puzzles
// solved before that are already counted (modules/escape_room.js reports every one), so nobody has to solve one twice.
import { QUEST_FORMAT, startQuest, press as pressQuest } from './escape_quest.js';
import { SCALES, hzOf } from './music_box.js';

const BOOKS = [['red', '#a8342b'], ['blue', '#2f5f9e'], ['green', '#3d7a4b'], ['yellow', '#d9b23a'], ['purple', '#6a4590'], ['white', '#f4f2ec']];
const TAKE = 4;                                          // as many as in the escape rooms, so it is the puzzle they solved
const KEYS = SCALES.plain.map((l) => (l === 'c' ? 'high C' : l));      // the music room's piano has the same eight
// [color, its paint, its note]: the music room's five, low to high, so each is bigger than the next.
const BELLS = [['red', '#a8342b', 0], ['blue', '#2f5f9e', 2], ['green', '#3d7a4b', 4], ['yellow', '#d9b23a', 5], ['white', '#f4f2ec', 7]];
const HOURS = ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'];
const PAST = ["o'clock", 'quarter past', 'half past', 'quarter to'];
const timeWords = ([h, m]) => (m === 0 ? `${HOURS[h]} ${PAST[0]}` : `${PAST[m]} ${HOURS[m === 3 ? (h + 1) % 12 : h]}`);
const whole = (v, n) => Number.isInteger(v) && v >= 0 && v < n;
const inOrder = (n) => (a) => a.length === TAKE && new Set(a).size === TAKE && a.every((v) => whole(v, n));

export const KEPT = Object.freeze({
  books: Object.freeze({
    label: 'Bookshelf', piece: 'secretShelf', room: "The clockmaker's study", colors: BOOKS,
    puzzle: { kind: 'order', take: TAKE, next: 'The book slides out a little, and stays out.', again: 'All the books slide back in.',
      inputs: BOOKS.map(([c]) => ({ id: c, label: `The ${c} book`, word: c })) },
    quiet: 'A shelf of books.', set: 'Press four books, in the order that will open it.', solved: 'Something clicks behind the books.',
    blank: [],
    good: inOrder(BOOKS.length),
    words: (a) => a.map((v) => BOOKS[v][0]).join(', '),
    first: (a) => `The ${BOOKS[a[0]][0]} book comes first.`,
  }),
  clock: Object.freeze({
    label: 'Grandfather clock', piece: 'secretClock', room: "The clockmaker's study",
    // It stands at 12 o'clock: a clock that has stopped, not one that looks set.
    puzzle: { kind: 'dials', start: [0, 0], inputs: [{ id: 'hour', label: 'The hour', faces: HOURS }, { id: 'minute', label: 'The minutes', faces: ['00', '15', '30', '45'] }] },
    quiet: 'A tall clock. It has stopped.', set: 'Set the hands to the time that will open it.', solved: 'The clock strikes, slow and deep.',
    blank: [0, 0],
    good: (a) => a.length === 2 && whole(a[0], 12) && whole(a[1], 4) && a[0] + a[1] > 0,      // not 12 o'clock: it stands there already
    words: timeWords,
    first: (a) => `The big hand points to ${['12', '3', '6', '9'][a[1]]}.`,
  }),
  // NOBODY HAS TO HEAR IT: every key has its letter on it, stays down while it is part of the tune, and its letter is said in words.
  piano: Object.freeze({
    label: 'Piano', piece: 'secretPiano', room: 'The music room', keys: KEYS,
    puzzle: { kind: 'order', take: TAKE, next: 'The note rings, and the key stays down.', again: 'That was not the next note. The keys come up again.',
      inputs: KEYS.map((l, i) => ({ id: `k${i}`, label: `The key ${l}`, word: l })) },
    say: (i) => `${KEYS[i]}. `, tone: (i) => hzOf('plain', i) / 2,                        // as low as the one in the music room
    quiet: 'A piano. The lid is up.', set: 'Play four different notes, in the order that will open it.', solved: 'The four notes ring together, and something clicks inside.',
    blank: [],
    good: inOrder(KEYS.length),
    words: (a) => a.map((v) => KEYS[v]).join(', '),
    first: (a) => `The tune starts on ${KEYS[a[0]]}.`,
  }),
  // Nor these: every bell has its color in words on it, is a size of its own, and hangs lower once it is rung.
  bells: Object.freeze({
    label: 'Bells', piece: 'secretBells', room: 'The music room', colors: BELLS,
    puzzle: { kind: 'order', take: TAKE, next: 'The bell rings, and its ribbon stays down.', again: 'The ribbons all go back up.',
      inputs: BELLS.map(([c]) => ({ id: c, label: `The ${c} bell`, word: c })) },
    say: (i) => `${BELLS[i][0][0].toUpperCase()}${BELLS[i][0].slice(1)}. `, tone: (i) => hzOf('plain', BELLS[i][2]),
    quiet: 'Five bells on a beam.', set: 'Ring four different bells, in the order that will open it.', solved: 'The last bell rings on and on, and something clicks behind it.',
    blank: [],
    good: inOrder(BELLS.length),
    words: (a) => a.map((v) => BELLS[v][0]).join(', '),
    first: (a) => `The ${BELLS[a[0]][0]} bell comes first.`,
  }),
});
export const keptOf = (id) => (Object.hasOwn(KEPT, id) ? KEPT[id] : null);
export const goodAnswer = (id, a) => Array.isArray(a) && !!keptOf(id)?.good(a);

// How much may be tried before help is offered. Books, piano and bells: three wrong goes. The clock has no wrong go, so once round with each hand.
export const HINT_AFTER = Object.freeze({ books: 3, clock: 16, piano: 3, bells: 3 });

/** One go at a kept puzzle with this answer: { press(input), state(), solved(), stuck(), hint() }. No drawing, no clock. */
export function createGo(id, answer) {
  const k = KEPT[id];
  const room = { format: QUEST_FORMAT, id: `kept_${id}`, start: 'here', views: { here: {} }, items: {}, notes: {}, goals: [],
    puzzles: { p: { ...k.puzzle, answer, then: { say: k.solved } } },
    things: k.puzzle.inputs.map((i) => ({ id: i.id, label: i.label, in: ['here'], taps: [{ turn: `p.${i.id}` }] })) };
  const go = startQuest(room, () => 0);
  let tries = 0, hints = 0;
  return {
    press(input) {
      const r = pressQuest(room, go, input);
      if (r.events.includes(k.puzzle.kind === 'order' ? 'again' : 'move')) tries += 1;
      return r;
    },
    state: () => [...go.state.p],
    solved: () => go.solved.includes('p'),
    stuck: () => tries >= HINT_AFTER[id],
    /** The first press says a little, the next one all of it: nobody is kept out of their own things. */
    hint() { hints += 1; return hints === 1 ? k.first(answer) : `The answer is: ${k.words(answer)}.`; },
  };
}
