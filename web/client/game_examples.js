// game_examples.js — THE GAMES THAT COME WITH THE GAME MAKER, as the same files anybody would write (row 2.825, 2026-12-26, beta).
// Each one passes checkGame like any other, and the first is the example an AI is shown (game_file.js `instructions`).

const star = (id) => ({ when: `${id} pressed`, do: [`hide ${id}`, 'add 1 to score', 'play chime',
  { 'pick one': ['left', 'middle', 'right'].filter((x) => x !== id).map((x) => `show ${x}`) }] });

/** THE PRESSING ONE. There is never more than one star to press, so with one switch it is press, press, press. Nothing is lost by being slow. */
export const CATCH_THE_STAR = Object.freeze({
  format: 'nimrod.game.v1',
  name: 'Catch the star',
  about: 'Press the star, and it jumps somewhere else.',
  start: 'play',
  pieces: {
    left: { kind: 'button', words: 'Star', picture: 'star' },
    middle: { kind: 'button', words: 'Star', picture: 'star' },
    right: { kind: 'button', words: 'Star', picture: 'star' },
    score: { kind: 'counter', words: 'Stars' },
    clock: { kind: 'timer', seconds: 30, words: 'Time' },
    done: { kind: 'words', words: 'Nice catching!' },
  },
  scenes: {
    play: { show: ['score', 'clock'], rules: [
      { when: 'scene starts', do: ['start clock', { 'pick one': ['show left', 'show middle', 'show right'] }] },
      star('left'), star('middle'), star('right'),
      { when: 'score reaches 10', do: ['play win'] },
      { when: 'clock ends', do: ['go to end'] },
    ] },
    end: { show: ['done', 'score'], ending: true, rules: [
      { when: 'scene starts', do: ['play win'] },
      { when: 'scene starts', if: 'score is at least 20', do: ['change done to That is a whole sky of stars!'] },
    ] },
  },
});

/** THE STORY. No clock at all, three ways to end, and a key that has to be found first. */
export const THREE_DOORS = Object.freeze({
  format: 'nimrod.game.v1',
  name: 'Three doors',
  about: 'A short story. Pick a door, and see what is behind it.',
  start: 'garden',
  pieces: {
    wall: { kind: 'words', words: 'At the end of the garden there is an old wall with three doors in it. One is humming. One smells of fresh bread. One is very small.' },
    humming: { kind: 'button', words: 'The humming door', picture: 'music' },
    bread: { kind: 'button', words: 'The bread door', picture: 'door' },
    small: { kind: 'button', words: 'The small door', picture: 'key' },
    key: { kind: 'counter' },
    hall: { kind: 'words', words: 'Behind it is a big empty hall. A very old cat is humming to itself. It stops, and looks at you. “Do you know the next part?” it asks.' },
    cat: { kind: 'picture', picture: 'cat', words: 'An old cat' },
    hum: { kind: 'button', words: 'Hum the next part', picture: 'music' },
    kitchen: { kind: 'words', words: 'Behind it is a warm kitchen with nobody in it. There is a loaf on the table, and a tiny key on a hook.' },
    take: { kind: 'button', words: 'Take the key', picture: 'key' },
    eat: { kind: 'button', words: 'Sit down and have some bread', picture: 'eat' },
    back: { kind: 'button', words: 'Back to the garden', picture: 'flower' },
    sang: { kind: 'words', words: 'You hum the next part. The cat joins in, and it turns out to be a very good song. You stay until it is finished.' },
    ate: { kind: 'words', words: 'It is still warm. The baker comes in, is not surprised at all, and puts the kettle on.' },
    stars: { kind: 'words', words: 'The tiny key fits. Behind the small door is the whole night sky, close enough to touch. You put one star in your pocket, and leave the rest.' },
    sky: { kind: 'picture', picture: 'star', words: 'A star' },
  },
  scenes: {
    garden: { show: ['wall', 'humming', 'bread', 'small'], rules: [
      { when: 'humming pressed', do: ['play pop', 'go to hall'] },
      { when: 'bread pressed', do: ['play pop', 'go to kitchen'] },
      { when: 'small pressed', if: 'key is 0', do: ['play low', 'change wall to The small door is locked. The keyhole is tiny. The other two doors are still there, one humming and one smelling of bread.'] },
      { when: 'small pressed', if: 'key is at least 1', do: ['play chime', 'go to stars_end'] },
    ] },
    hall: { show: ['cat', 'hall', 'hum', 'back'], rules: [
      { when: 'hum pressed', do: ['go to song_end'] },
      { when: 'back pressed', do: ['play pop', 'go to garden'] },
    ] },
    kitchen: { show: ['kitchen', 'take', 'eat', 'back'], rules: [
      { when: 'scene starts', if: 'key is at least 1', do: ['hide take'] },
      { when: 'take pressed', do: ['add 1 to key', 'hide take', 'play chime', 'change kitchen to A warm kitchen with nobody in it. There is a loaf on the table. The hook is empty, and the tiny key is in your hand.',
        'change wall to The old wall, with its three doors. One is humming, one smells of bread, and you have a tiny key for something.'] },
      { when: 'eat pressed', do: ['go to bread_end'] },
      { when: 'back pressed', do: ['play pop', 'go to garden'] },
    ] },
    song_end: { show: ['cat', 'sang'], ending: true, rules: [{ when: 'scene starts', do: ['play win'] }] },
    bread_end: { show: ['ate'], ending: true, rules: [{ when: 'scene starts', do: ['play win'] }] },
    stars_end: { show: ['sky', 'stars'], ending: true, rules: [{ when: 'scene starts', do: ['play win'] }] },
  },
});

/** THE ONE THAT MOVES: Brickbreaker, made of pieces and rules (row 2.878). One button plays it. Take a rule out, and that part of the game is gone. */
export const KNOCK_IT_DOWN = Object.freeze({
  format: 'nimrod.game.v1',
  name: 'Knock it down',
  about: 'Throw the ball, and stop the paddle under it. Knock out every brick.',
  start: 'play',
  pieces: {
    ball: { kind: 'ball', speed: 28 },
    paddle: { kind: 'paddle', wide: 26, speed: 22 },
    wall: { kind: 'bricks', rows: 3, across: 6 },
    go: { kind: 'button', words: 'Go, and stop' },
    score: { kind: 'counter', words: 'Bricks' },
    balls: { kind: 'counter', start: 3, words: 'Balls left' },
    won: { kind: 'words', words: 'The whole wall is down!' },
    lost: { kind: 'words', words: 'That was the last ball. Good playing.' },
  },
  scenes: {
    play: { show: ['ball', 'paddle', 'wall', 'go', 'score', 'balls'], rules: [
      { when: 'scene starts', do: ['press paddle'] },
      { when: 'go pressed', if: ['ball is waiting'], do: ['throw ball', 'play pop'] },
      { when: 'go pressed', if: ['ball is moving'], do: ['press paddle'] },
      { when: 'ball hits paddle', do: ['play tick'] },
      { when: 'wall loses a brick', do: ['add 1 to score', 'play chime'] },
      { when: 'ball falls', do: ['take 1 from balls', 'play low'] },
      { when: 'balls reaches 0', do: ['go to over'] },
      { when: 'wall all gone', do: ['go to down'] },
    ] },
    down: { show: ['won', 'score'], ending: true, rules: [{ when: 'scene starts', do: ['play win'] }] },
    over: { show: ['lost', 'score'], ending: true },
  },
});

export const EXAMPLES = Object.freeze([{ id: 'catch_the_star', game: CATCH_THE_STAR }, { id: 'three_doors', game: THREE_DOORS }, { id: 'knock_it_down', game: KNOCK_IT_DOWN }]);
