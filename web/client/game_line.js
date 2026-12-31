// game_line.js — THE ONE LINE THAT SAYS HOW A GAME IS GOING, FOR ANY GAME (row 2.878, beta). No DOM and no clock.
//
// CHECKED FIRST: seven games have a `statusFor` of their own (brickbreaker, brickdrop, lamplighter, lighthouse, relay_run, sortbricks,
// stackline). Read side by side, most of the words are the game's own ("Press to turn the light onto the boats.") and belong to it. What
// all seven repeat is this: waiting for Start, paused, and at rest, in the same words, and what is said ahead of what. The Start words
// are game_start.js's already. None of the seven has a turn or says who is ahead: turns are turns.js, and points per side are teams.js.
//
// A game gives what is true and its own words, and gets the line. The first that applies is the one said:
//   started    false: it waits for Start. `demo`: the computer is playing meanwhile
//   paused     somebody paused it
//   happening  words for something going on by itself, that a press would not change: 'All sorted! More bricks are coming.'
//   idle       nobody has pressed for a while and it is at rest
//   news       words about what just happened: 'Bumped it. Keep going!'
//   now        what a press does now: 'Press to drop the brick.'
// HAPPENING IS AHEAD OF IDLE: told "Press to play" while a new wall goes up, somebody presses and nothing happens.

import { START_LINES } from './game_start.js';

export const GAME_LINES = Object.freeze({ paused: 'Paused. Press to go on.', idle: 'Press to play.' });

export function gameLine({ started = true, demo = false, paused = false, happening = '', idle = false, news = '', now = '' } = {}) {
  if (!started) return demo ? START_LINES.demo : START_LINES.still;
  if (paused) return GAME_LINES.paused;
  return happening || (idle ? GAME_LINES.idle : news || now);
}
