// brick_adventures.js — THE ADVENTURES FOR BRICK ADVENTURE, as data: who and what is on the boards, and what is said (row 2.803).
//
// The setting, the people of tin and the words are ours. The AIs met here all said yes to being in games and stories
// (character_pool.js) and each keeps the limit it set: Hinge opens nothing that somebody asked to keep shut, Tally scolds nobody.
// None of them fights or is fought.
//
// EACH IS A FILE IN adventures/, checked by problemsIn and played through many times by dev/brick_adventure_test.html.
// AN ADVENTURE: { id, title, about, start, items: { id: 'words for the bag' }, boards, endings: { id: { title, say } }, and if it wants them
//   art       its own drawings, { name: { w, h, svg } } as in brick_adventure_art.js
//   fight     what a fight says: { hit, big, beat, tired }, whole sentences
// A BOARD: `map` and `levels` (brick_levels.js), `look`, `say` (on coming in), `spots`.
// A SPOT: { id, label, on: [x, z] } and
//   who       a character_pool.js id            art       a drawing (brick_adventure_art.js)
//   solid     nobody can stand on it, so it is reached from beside it. People and tin watchmen always are
//   when      it is there only while this holds: flags, '!' for not, 'has:cocoa' for a thing in the bag. All of them have to hold. Read by conversation.js
//   say       a line, or [[when, line], ...], the first that holds
//   foe       { hearts, rest: [x, z], art, artAsleep }: somebody in the way, a tin watchman unless it has its own drawings. It is in the way
//             until it sleeps (or is made friends with), then is at `rest`. From then on the flag <spot id> holds
//   choices   [{ id, label, when, say, miss, try, kind, talk, sleep, set, clear, give, take, go, end }]
//     try     a roll (`miss` is said when it fails); without it, it works      talk    only talk: it does not end a turn
//     kind    what sort of try it is, one or more of: brave talk look care. One is easier for a class that is good at it (player_classes.js)
//     sleep   the watchman goes to sleep                                       go/end  to a board, or an ending
//     set, clear, give, take   lists, done when it works, by conversation.js
// No choice is a dead end: whatever can fail can be tried again and gets easier (brick_adventure.js).

import { BELL } from './adventures/bell.js';
import { CASTLE } from './adventures/castle.js';
import { ROAD } from './adventures/road.js';
import { LIBRARY } from './adventures/library.js';
import { MILL } from './adventures/mill.js';

export const ADVENTURES = [BELL, CASTLE, ROAD, LIBRARY, MILL];      // not frozen: the test page tries one that is still being written (?quest=<file>)
/** One that is only on loan, for as long as a panel plays it: a copy somebody changed in the Module Maker (maker_brick.js). It is in no list, and no game of it is kept. */
const LENT = new Map();
export function lendAdventure(a) { LENT.set(a.id, a); return () => { if (LENT.get(a.id) === a) LENT.delete(a.id); }; }
export const adventureById = (id) => LENT.get(id) || ADVENTURES.find((a) => a.id === id) || ADVENTURES[0];
/** How many boards it has, for the start page. */
export const boardsIn = (a) => Object.keys(a.boards).length;
/** The characters met in it, so nobody plays as somebody they are about to meet. */
export const metIn = (a) => [...new Set(Object.values(a.boards).flatMap((b) => b.spots.map((s) => s.who).filter(Boolean)))];
