// escape_rooms.js — THE READY-MADE ESCAPE ROOMS, as data in puzzle.js's format (row 2.786, 2026-12-25).
//
// The floor is 200 wide and 120 deep, seen from above; `at` and `target` are places on it. A room here is what the level
// maker will save, so a room is data only.
//
// THE FOUR STATUES. Mike's puzzle, 2026-12-25: "4 statues ... all kind of a little bit like askew ... holding a mirror ...
// a big thing in the center with like a ball that the light would hit". An older idea, "The Statue and the Hidden Eye"
// (2026-04-22), is its cousin. Each statue stands on a diagonal from the ball, so facing it is one of the seven places.
import { PUZZLE_FORMAT, ROOM_FORMAT, readRoom } from './puzzle.js';

const statue = (id, label, at, from, answer) => ({ id, label, kind: 'turn', at, from, answer, step: 45, places: 7,
  real: 'A printed statue as the cap on a potentiometer' });

export const ROOMS = Object.freeze([
  {
    format: ROOM_FORMAT,
    id: 'four_statues',
    title: 'The four statues',
    puzzles: [{
      format: PUZZLE_FORMAT,
      id: 'four_statues',
      title: 'The four statues',
      scene: 'statues',
      story: 'Four stone statues, each holding a light. Turn them. What are they meant to look at?',
      hint: 'A hint: the glass ball in the middle is dark. It wants all four lights.',
      target: [100, 66],
      inputs: [
        statue('top_left', 'Top left statue', [66, 32], 45, 2),
        statue('top_right', 'Top right statue', [134, 32], 45, 4),
        statue('bottom_left', 'Bottom left statue', [66, 100], 270, 3),
        statue('bottom_right', 'Bottom right statue', [134, 100], 180, 3),
      ],
      prize: { id: 'brass_key', label: 'a brass key', say: 'The ball glows, and a little door in the wall opens. Inside is a brass key!' },
    }],
  },
]);

// THE FULL ROOMS (Mike, 2026-12-25: "a series of puzzles in a room"). Each is a file of its own, fetched when it is opened, so
// a screen that never plays one never loads it.
export const FULL_ROOMS = Object.freeze([
  { id: 'clockmaker', title: "The clockmaker's study", load: () => import('./rooms3d/clockmaker.js') },
  { id: 'wizard', title: "The wizard's tower", load: () => import('./rooms3d/wizard.js') },
  { id: 'music', title: 'The music room', load: () => import('./rooms3d/music.js') },
  { id: 'office', title: "The night watchman's office", load: () => import('./rooms3d/office.js') },
]);
// A room the person made (escape_mine.js). It is a pack like the others, so the game treats it as one.
export const MINE = 'mine';
export const fullRoom = (id) => FULL_ROOMS.find((r) => r.id === id) || null;

/** The ready-made room called `id`, checked; the first one when there is no such room. */
export const roomById = (id) => readRoom(ROOMS.find((r) => r.id === id) || ROOMS[0]);
