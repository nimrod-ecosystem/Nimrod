// breakout.js — THE RULES AND THE PHYSICS OF BRICK-BREAKER, with no DOM and no clock of its own.
//
// Row 2.37 item 10 ("Rhythm and brick-breaker games on floor tiles and bricks", MIKE_CHANGE_LIST.md,
// private repo; room_as_home_20260930.md §7). `modules/brickbreaker.js` is the panel; this file is
// what it asks. Split the way klondike.js / solitaire.js are, for the same reason: the suite can
// step a game a thousand times a second with no browser frame in the way (the headless test browser
// is a hidden document where requestAnimationFrame never fires, so NOTHING here waits for one).
//
// EVERYTHING IS IN FIELD UNITS: the field is FIELD_W (100) wide and FIELD_H (62.5) tall - 16:10,
// the shape of a wall panel and near enough to a quarter of a 1080p screen. The panel scales it.
// Speeds are field units per second, times are milliseconds.
//
// `step(g, dt, opts)` MUTATES `g` and returns what happened (['paddle', 'brick', 'miss', ...]).
// Mutating rather than copying is deliberate: this runs every frame on a Pi 400, and a game state
// is one object that nothing else holds.
//
// HOW A BALL COMES OFF A THING is bounce.js (row 2.878, 2026-12-29), for any game. A WALL SOMEBODY DREW (brick_walls.js) is laid by
// `drawnWall`, and `nextUp` is asked which one is next; with no `nextUp`, everything here is as it was.
import { bounceOff, clamp, keepIn, keepLively, landsAt, offPaddle, stepsFor, touches } from './bounce.js';
import { glide, follow } from './glide.js';
import { changeHearts } from './hearts.js';

export const FIELD_W = 100;
export const FIELD_H = 62.5;

// ---- the settings' values, named here so the module and the suite read the same numbers ---------
// Ball speed, field units per second. SLOW IS THE DEFAULT (the module's DEFAULTS): at 28 a ball
// takes about two seconds to fall the height of the field, which leaves a one-switch player time
// to see where it is going and press. 'fast' is still slower than most commercial breakouts.
export const BALL_SPEEDS = Object.freeze({ 'very-slow': 18, slow: 28, medium: 42, fast: 60 });
// Paddle width, field units (of 100). Wide by default: a miss is gentle here, but a catch is the fun.
export const PADDLE_WIDTHS = Object.freeze({ normal: 18, wide: 26, 'very-wide': 38 });
// How fast the sweeping paddle glides, field units per second (one-switch play).
export const SWEEP_SPEEDS = Object.freeze({ slow: 22, medium: 34, fast: 50 });
// How far one next/prev press moves the paddle, field units.
export const STEP_SIZES = Object.freeze({ small: 6, medium: 10, large: 16 });
export const CONTROLS = Object.freeze(['sweep', 'steps', 'follow']);

// ---- constants that are NOT settings, each argued -------------------------------------------------
export const BALL_R = 1.6;        // big enough to follow at kiosk distance; small enough to fit between bricks
export const PADDLE_H = 2.2;
export const PADDLE_Y = FIELD_H - 5;   // the paddle's top edge: a margin under it so a miss is SEEN going past
// The steepest rebound off the paddle's end, from straight up. 60 degrees is the classic value: any
// wider and a ball can skim sideways for seconds, which reads as "nothing is happening".
export const MAX_BOUNCE = Math.PI / 3;
// NEVER-ENDING LOOPS ARE REFUSED. A ball going straight up and down between the paddle and an empty
// column, or skimming almost flat between the walls, would play forever without anything changing.
// So after every bounce a ball keeps at least 12% of its speed sideways and 35% up or down.
export const MIN_VX_FRAC = 0.12;
export const MIN_VY_FRAC = 0.35;
// The wall: rows of bricks laid IN A RUNNING BOND (every other row shifted half a brick, with half
// bricks at the ends), because these are going to be the room's own wall bricks and a wall of
// stacked rectangles is not what a brick wall looks like. Not a setting: it changes nothing about
// how the game plays, only whether it looks like a wall.
const WALL_TOP = 6, WALL_SIDE = 3, BRICK_GAP = 0.8, BRICK_H = 3.4;
export const ROWS_MOST = 8;       // eight rows end well above the paddle, with room to see the ball come

// *** A NEW SHAPE EACH WALL (row 2.178, Mike 2026-11-01: "yes to different levels"). *** Each shape keeps some of the
// full wall's bricks, so a shape is never harder to reach than the full wall is - it only looks different, and has fewer
// bricks. The first wall of a game is always the full one (what everybody already knows); then the list, in order, round
// again. A shape that would leave fewer than MIN_SHAPE_BRICKS on a small wall (2 rows of 5) is dealt as the full wall.
export const WALL_SHAPES = Object.freeze(['full', 'stripes', 'pyramid', 'doorway', 'checker', 'diamond', 'frame']);
export const WALL_SHAPE_NAMES = Object.freeze({ full: 'the whole wall', stripes: 'stripes', pyramid: 'a pyramid',
  doorway: 'a doorway', checker: 'a checkerboard', diamond: 'a diamond', frame: 'a frame' });
const MIN_SHAPE_BRICKS = 4;

// *** FASTER WITH EACH WALL (row 2.178: "increasing difficulty options"), Comet's challenge (row 2.165) in this game's
// terms. *** Off by default (the module's setting). BY WALLS CLEARED, not by the clock: a player who is not keeping up
// clears no walls, so it never gets faster under them. HARDER_STEP a fifth of their chosen speed per wall: a wall takes a
// minute or more at the slow speed, so twice the speed is about five walls in, ten minutes or so - and the step is small
// enough not to notice as a jump. [A fixed number: on Mike's list, Rule 1.] The CAP is the setting (HARDER_TOPS, as
// Comet's), because how fast is too fast is what differs between players. A new game starts at their chosen speed.
export const HARDER_STEP = 0.2;
export const HARDER_TOPS = Object.freeze([1.5, 2, 3]);
/** How much faster than chosen the ball goes after `walls` cleared this game, up to `top`. PURE. */
export function harderSpeed(walls, top = 2) {
  const cap = HARDER_TOPS.includes(Number(top)) ? Number(top) : 2;
  const n = Math.max(0, Math.floor(Number(walls) || 0));
  return Math.min(cap, 1 + HARDER_STEP * n);
}
/** Whether brick `col` of `n` in row `row` of `rows` stays in `shape`. PURE. */
export function keepsBrick(shape, row, col, n, rows) {
  const mid = (n - 1) / 2;
  const across = n > 1 ? Math.abs(col - mid) / mid : 0;          // 0 in the middle, 1 at either end
  const down = rows > 1 ? row / (rows - 1) : 1;                  // 0 at the top row, 1 at the bottom
  switch (shape) {
    case 'stripes': return row % 2 === 0;
    case 'pyramid': return across <= 0.25 + 0.75 * down;          // narrow at the top, the whole width at the bottom
    case 'doorway': return !(across < 0.3 && down > 0.4);         // a way through the middle of the lower rows
    case 'checker': return (row + col) % 2 === 0;
    case 'diamond': return across + Math.abs(down - 0.5) * 2 * 0.6 <= 0.85;
    case 'frame': return row === 0 || row === rows - 1 || col === 0 || col === n - 1;
    default: return true;
  }
}

/** Bricks for one wall. `rows` of `cols` whole bricks; odd rows are shifted half a brick. `shape`: WALL_SHAPES. */
export function makeWall({ rows = 4, cols = 8, shape = 'full' } = {}) {
  const all = makeFullWall({ rows, cols });
  if (!WALL_SHAPES.includes(shape) || shape === 'full') return all;
  const nRows = Math.max(...all.map((b) => b.row)) + 1;
  const perRow = new Map();
  for (const b of all) perRow.set(b.row, (perRow.get(b.row) || 0) + 1);
  const kept = all.filter((b) => keepsBrick(shape, b.row, b.col, perRow.get(b.row), nRows));
  return kept.length >= MIN_SHAPE_BRICKS ? kept : all;
}

// *** A WALL MADE FRESH EACH TIME (Mike, 2026-12-13: "procedurally generated levels that get harder as you go through.
// That way you're not always playing the same levels"; the go 2026-12-14). *** The seven shapes above come round again
// every seven walls; a made wall is never the same one twice. Like a shape, it keeps only bricks of the full wall, so no
// brick is ever harder to reach than in the full wall. What grows as walls come down is HOW FULL it is: MADE_FILL_START
// of the bricks at the first made wall, MADE_FILL_STEP more each wall after, up to the whole wall. Mirrored left to right,
// because a lopsided scatter reads as broken, not as a level. [Fixed numbers, argued: half full is plainly a different
// wall from the full one and still plainly a wall; a tenth more a wall means a full wall again after five or six, about
// as long as the seven shapes take. On Mike's list, Rule 1; they are not settings because no player's play turns on
// them, only how quickly the walls fill up.]
// COST: a few dozen random numbers per wall, nothing next to drawing one frame, so it is the same on a Pi as on a desktop.
// The shapes stay as a choice for somebody who would rather know what comes next.
export const MADE_FILL_START = 0.5;
export const MADE_FILL_STEP = 0.1;
// *** BRICKS THAT TAKE TWO HITS (an option, off by default). *** From the third wall of a game, a share of a made wall's
// bricks take two hits: TOUGH_STEP of them more each wall, up to TOUGH_MOST. Shown by a thick ring inside the brick,
// not by colour alone, and the ring goes at the first hit. OFF by default for the reason "faster" is (row 2.165): harder
// play under somebody who is already finding it hard is a setback. [Fixed numbers, argued: a tenth more a wall is felt
// without being a jump; at most four in ten keeps the wall mostly one-hit bricks. On Mike's list.]
export const TOUGH_FROM_WALL = 2;
export const TOUGH_STEP = 0.1;
export const TOUGH_MOST = 0.4;
/** How full a made wall is after `walls` cleared this game. PURE. */
export const madeFill = (walls) => Math.min(1, MADE_FILL_START + MADE_FILL_STEP * Math.max(0, Math.floor(Number(walls) || 0) - 1));
/** The share of a made wall's bricks that take two hits after `walls` cleared (0 before TOUGH_FROM_WALL). PURE. */
export const toughShare = (walls) => {
  const n = Math.floor(Number(walls) || 0);
  return n < TOUGH_FROM_WALL ? 0 : Math.min(TOUGH_MOST, TOUGH_STEP * (n - TOUGH_FROM_WALL + 1));
};
/**
 * A wall made fresh: `walls` cleared so far this game sets how full it is. `rand` () -> [0, 1) (Math.random; a suite
 * passes its own). `tough`: some bricks take two hits (`hits: 2`). Never fewer than MIN_SHAPE_BRICKS. PURE but for rand.
 */
export function madeWall({ rows = 4, cols = 8, walls = 1, rand = Math.random, tough = false } = {}) {
  const all = makeFullWall({ rows, cols });
  const fill = madeFill(walls);
  const perRow = new Map();
  for (const b of all) perRow.set(b.row, (perRow.get(b.row) || 0) + 1);
  // One draw per mirrored pair: brick col and brick (n - 1 - col) of a row stay or go together.
  const keep = new Map();
  for (const b of all) {
    const n = perRow.get(b.row);
    const twin = Math.min(b.col, n - 1 - b.col);
    const k = `${b.row}.${twin}`;
    if (!keep.has(k)) keep.set(k, rand() < fill);
  }
  let kept = fill >= 1 ? all : all.filter((b) => keep.get(`${b.row}.${Math.min(b.col, perRow.get(b.row) - 1 - b.col)}`));
  if (kept.length < MIN_SHAPE_BRICKS) kept = all;
  const share = tough ? toughShare(walls) : 0;
  if (share > 0) for (const b of kept) if (rand() < share) b.hits = 2;
  return kept;
}

function makeFullWall({ rows = 4, cols = 8 } = {}) {
  const r = clamp(Math.round(Number(rows) || 4), 1, ROWS_MOST);
  const c = clamp(Math.round(Number(cols) || 8), 2, 12);
  const bw = (FIELD_W - 2 * WALL_SIDE - (c - 1) * BRICK_GAP) / c;
  const pitch = bw + BRICK_GAP;
  const left = WALL_SIDE, right = FIELD_W - WALL_SIDE;
  const bricks = [];
  for (let row = 0; row < r; row++) {
    const y = WALL_TOP + row * (BRICK_H + BRICK_GAP);
    const shift = row % 2 ? -pitch / 2 : 0;
    let col = 0;
    for (let i = 0; i <= c; i++) {
      let x0 = left + shift + i * pitch;
      let x1 = x0 + bw;
      x0 = Math.max(x0, left); x1 = Math.min(x1, right);
      if (x1 - x0 < bw * 0.3) continue;          // a sliver is not a brick
      bricks.push({ id: `${row}.${col}`, row, col, x: x0, y, w: x1 - x0, h: BRICK_H, alive: true });
      col++;
    }
  }
  return bricks;
}

// *** A WALL SOMEBODY DREW (row 2.878, 2026-12-29). *** `what`: { across, rows: ['aab.', ...], kinds: { a: { hits, points, gives, color } } }, checked by brick_walls.js. A letter is
// a brick of that kind in the full wall's place, so a drawn wall sits where every wall does.
export function drawnWall({ across, rows, kinds }) {
  return makeFullWall({ rows: rows.length, cols: across }).flatMap((b) => {
    const kind = rows[b.row]?.[b.col], k = kind && Object.hasOwn(kinds, kind) ? kinds[kind] : null;
    return k ? [{ ...b, kind, hits: k.hits, points: k.points, gives: k.gives || '', color: k.color }] : [];
  });
}
// What a brick can do when it goes, until the next wall. ARGUED: a quarter wider and a fifth slower are seen without being a jump, and each stops at a most: the widest paddle
// there is a setting for, and a ball between three fifths and one and a half times the speed somebody chose. `ball` counts only when balls are counted.
export const DRAWN_GIVES = Object.freeze(['wide', 'slow', 'fast', 'ball']);
const WIDER = 1.25, SLOWER = 0.8, FASTER = 1.2, PACE = [0.6, 1.5];
// THE BALLS LEFT are hearts (hearts.js), said in words here. More can be earned than a game starts with, and an earned one is kept.
const ballsAfter = (g, by) => changeHearts({ left: g.livesLeft, most: g.startLives, past: true }, by).left;
function give(g, what) {
  if (what === 'wide') { g.paddle.w = Math.max(g.paddle.w, Math.min(PADDLE_WIDTHS['very-wide'], g.paddle.w * WIDER)); setPaddleX(g, g.paddle.x); }
  else if (what === 'slow' || what === 'fast') g.pace = clamp((g.pace || 1) * (what === 'slow' ? SLOWER : FASTER), ...PACE);
  else if (what === 'ball' && g.livesLeft != null) g.livesLeft = ballsAfter(g, 1);
}
/** The wall `nextUp` says: one that was drawn, or one made fresh. With neither, the whole wall, so there is something to play. */
function layNext(g, movedOn) {
  let what = null;
  try { what = g.nextUp(movedOn); } catch (err) { console.error('breakout: which wall is next', err); }
  const drawn = Array.isArray(what?.rows) ? drawnWall(what) : [];
  g.wallName = drawn.length || what?.made ? what.name || '' : '';
  g.shape = drawn.length ? 'drawn' : what?.made ? 'made' : 'full';
  g.bricks = drawn.length ? drawn : what?.made ? madeWall({ rows: g.rows, cols: g.cols, walls: what.made, rand: g.rand }) : makeWall({ rows: g.rows, cols: g.cols });
  g.pace = 1; g.paddle.w = g.paddleW; g.upNext = '';
}

export const aliveCount = (g) => g.bricks.reduce((n, b) => n + (b.alive ? 1 : 0), 0);

/** A new game: a full wall, the ball resting on a still paddle, nothing moving until somebody presses. `nextUp(movedOn)`: for walls somebody drew, the one to
 *  lay, { name, across, rows, kinds } or { name, made: n }; `movedOn` is true when the last one just came down. */
export function newGame({ rows = 4, cols = 8, paddle = 'wide', lives = 0, shapes = false, made = false, tough = false,
  rand = Math.random, nextUp = null } = {}) {
  const w = PADDLE_WIDTHS[paddle] || PADDLE_WIDTHS.wide;
  const g = {
    bricks: makeWall({ rows, cols }),
    rows, cols,
    shapes: !!shapes && !made,   // a new shape each wall (WALL_SHAPES); the first is always the full wall
    made: !!made,                // a wall made fresh each time (madeWall); the first is still the full wall
    tough: !!tough,              // made walls: some bricks take two hits, from the third wall
    rand,
    shape: 'full',
    paddle: { x: FIELD_W / 2, w, dir: 1, moving: false },
    ball: { x: FIELD_W / 2, y: PADDLE_Y - BALL_R, vx: 0, vy: 0, r: BALL_R },
    phase: 'ready',          // ready | play | cleared | again | paused
    before: null,            // the phase a pause interrupted
    wait: 0,                 // ms until the phase moves on by itself (ready: auto-launch; cleared/again: next wall)
    broken: 0,               // bricks broken this game (the score)
    points: 0,               // what they were worth: the same number, unless somebody drew bricks worth more
    paddleW: w, pace: 1,     // the paddle's own width, and how much faster than chosen the ball goes, to come back to with the next wall
    nextUp: typeof nextUp === 'function' ? nextUp : null, wallName: '', upNext: '',
    walls: 0,                // walls cleared this game
    misses: 0,
    catches: 0,
    livesLeft: Number(lives) > 0 ? Math.round(Number(lives)) : null,   // null = lives off
    aim: 0,                  // follow mode: -1 left, 0 straight, 1 right
  };
  g.startLives = g.livesLeft;
  if (g.nextUp) layNext(g, false);
  return g;
}

function restOnPaddle(g) {
  g.ball.x = clamp(g.paddle.x, BALL_R, FIELD_W - BALL_R);
  g.ball.y = PADDLE_Y - BALL_R;
  g.ball.vx = 0; g.ball.vy = 0;
}

/** Launch the resting ball. The angle comes from the aim in follow mode, else a gentle random lean. */
export function launch(g, { speed = BALL_SPEEDS.slow, rand = Math.random, control = 'sweep' } = {}) {
  if (g.phase !== 'ready') return false;
  const fast = speed * (g.pace || 1);
  let a;
  if (control === 'follow' && g.aim) a = g.aim * (MAX_BOUNCE * 0.6);
  else {
    const side = rand() < 0.5 ? -1 : 1;
    a = side * (0.25 + rand() * 0.35);           // 14 to 34 degrees off vertical
  }
  g.ball.vx = Math.sin(a) * fast;
  g.ball.vy = -Math.cos(a) * fast;
  g.phase = 'play';
  g.wait = 0;
  return true;
}

// Keep a moving ball at the current speed, and out of the never-ending loops above.
const LIVELY = Object.freeze({ across: MIN_VX_FRAC, up: MIN_VY_FRAC, middle: FIELD_W / 2 });
const normalizeBall = (g, speed) => keepLively(g.ball, speed, LIVELY);

function paddleBounds(g) { const h = g.paddle.w / 2; return [h, FIELD_W - h]; }

/** Put the paddle's centre at x (a pointer). Clamped to the field. */
export function setPaddleX(g, x) {
  const [lo, hi] = paddleBounds(g);
  const n = Number(x);
  if (!Number.isFinite(n)) return;
  g.paddle.x = clamp(n, lo, hi);
  if (g.phase === 'ready') restOnPaddle(g);
}

/** Move the paddle by dx (a next/prev press). */
export function nudgePaddle(g, dx) { setPaddleX(g, g.paddle.x + dx); }

// Where a falling ball will cross the paddle's line, bouncing off the side walls on the way.
// Used by follow mode (and by the suite's one-switch player). Null while the ball is going up.
export const landingX = (g) => landsAt(g.ball, BALL_R, FIELD_W, PADDLE_Y);

/** Pause, or go on from a pause. */
export function togglePause(g) {
  if (g.phase === 'paused') { g.phase = g.before || 'ready'; g.before = null; return false; }
  g.before = g.phase; g.phase = 'paused';
  return true;
}

/**
 * Pause (`on` true) or go on (`on` false), and NOTHING if it is already so. The spoken "pause" and
 * "resume" use this, not the toggle: a command heard twice must leave the game the way it was asked
 * for (input_speech.js: "a spoken command should be IDEMPOTENT"). Returns true when it changed.
 */
export function setPaused(g, on) {
  if ((g.phase === 'paused') === !!on) return false;
  togglePause(g);
  return true;
}

function moveBall(g, dt, speed, events) {
  const b = g.ball;
  // Sub-steps no longer than half a ball radius, so a fast ball or a long frame cannot pass
  // through a brick or the paddle between two looks.
  const n = stepsFor(speed * dt / 1000, BALL_R);
  const h = dt / 1000 / n;
  for (let i = 0; i < n && g.phase === 'play'; i++) {
    const py = b.y;
    b.x += b.vx * h; b.y += b.vy * h;
    // side walls and the top
    for (let hit = keepIn(b, BALL_R, FIELD_W); hit > 0; hit--) events.push('wall');
    // the paddle: only a ball coming DOWN onto its top edge, so it cannot catch one from below
    const p = g.paddle;
    if (b.vy > 0 && py + BALL_R <= PADDLE_Y + 0.6 && b.y + BALL_R >= PADDLE_Y
        && Math.abs(b.x - p.x) <= p.w / 2 + BALL_R * 0.8) {
      offPaddle(b, speed, (b.x - p.x) / (p.w / 2), MAX_BOUNCE);
      b.y = PADDLE_Y - BALL_R;
      normalizeBall(g, speed);
      g.catches++;
      events.push('paddle');
      continue;
    }
    // one brick per sub-step
    for (const k of g.bricks) {
      if (!k.alive || !touches(b, BALL_R, k)) continue;
      // A brick that takes two hits (madeWall `tough`) loses its ring at the first and goes at the second.
      const cracked = (k.hits || 1) > 1;
      if (cracked) k.hits -= 1;
      else { k.alive = false; g.broken++; g.points += k.points ?? 1; if (k.gives) { give(g, k.gives); events.push('gives'); } }
      bounceOff(b, BALL_R, k);
      normalizeBall(g, speed);
      events.push(cracked ? 'crack' : 'brick');
      break;
    }
    if (!aliveCount(g)) {
      g.phase = 'cleared'; g.walls++;
      events.push('cleared');
      return;
    }
    // below the paddle: the ball is gone
    if (b.y - BALL_R > FIELD_H) {
      g.misses++;
      events.push('miss');
      if (g.livesLeft != null) {
        g.livesLeft = ballsAfter(g, -1);
        if (g.livesLeft <= 0) { g.phase = 'again'; events.push('again'); return; }
      }
      g.phase = 'ready';
      restOnPaddle(g);
      return;
    }
  }
}

/**
 * Advance the game by `dt` milliseconds.
 *   opts.speed        ball speed (field units/s)
 *   opts.sweep        sweeping paddle speed
 *   opts.control      'sweep' | 'steps' | 'follow'
 *   opts.autoLaunchMs how long a resting ball waits before it goes by itself (0 = only on a press)
 *   opts.restMs       how long "wall down" / "again" shows before the next wall starts by itself
 *   opts.idle         true when nobody has pressed anything since the game came to rest (see module)
 *   opts.rand         randomness for the launch lean
 * Returns the events, in order.
 */
export function step(g, dt, opts = {}) {
  const events = [];
  const d = Math.max(0, Math.min(Number(dt) || 0, 250));   // a long stall (a hidden tab) is not a teleport
  if (!d || g.phase === 'paused') return events;
  const chosen = Number(opts.speed) > 0 ? Number(opts.speed) : BALL_SPEEDS.slow, speed = chosen * (g.pace || 1);
  const control = CONTROLS.includes(opts.control) ? opts.control : 'sweep';

  // ---- the paddle ----
  const p = g.paddle;
  const [lo, hi] = paddleBounds(g);
  if (control === 'sweep') glide(p, (Number(opts.sweep) || SWEEP_SPEEDS.slow) * d / 1000, lo, hi);
  else if (control === 'follow' && g.phase === 'play') {
    // Glides under the ball (faster than the ball can move sideways, so it always gets there),
    // placed so the ball meets it off-centre by the aim: that is what steers the rebound.
    const land = landingX(g);
    const want = (land == null ? g.ball.x : land) - g.aim * p.w * 0.3;
    follow(p, want, speed * 1.5 * d / 1000, lo, hi);
  }
  p.x = clamp(p.x, lo, hi);

  // ---- the phases ----
  if (g.phase === 'ready') {
    restOnPaddle(g);
    const auto = Number(opts.autoLaunchMs) || 0;
    if (auto > 0 && !opts.idle) {
      g.wait += d;
      if (g.wait >= auto) { launch(g, { speed: chosen, rand: opts.rand || Math.random, control }); events.push('launch'); }
    }
    return events;
  }
  if (g.phase === 'cleared' || g.phase === 'again') {
    g.wait += d;
    if (g.wait >= (Number(opts.restMs) || 3000)) { events.push(...nextWall(g)); }
    return events;
  }
  if (g.phase === 'play') moveBall(g, d, speed, events);
  if (g.phase !== 'play') g.wait = 0;
  return events;
}

/** After "wall down" or "again": the next wall goes up and the ball rests on the paddle. */
export function nextWall(g) {
  const again = g.phase === 'again';
  if (again) {
    g.broken = 0; g.points = 0; g.walls = 0; g.misses = 0; g.catches = 0;
    g.livesLeft = g.startLives != null ? g.startLives : g.livesLeft;
  }
  // The next shape in the list by walls cleared this game (a game starting again starts at the full wall).
  if (g.nextUp) layNext(g, !again);         // after the last ball, the same drawn wall goes up again: nobody is sent back to the first
  else if (g.made && g.walls > 0) {
    g.shape = 'made';
    g.bricks = madeWall({ rows: g.rows, cols: g.cols, walls: g.walls, rand: g.rand || Math.random, tough: g.tough });
  } else {
    g.shape = g.shapes ? WALL_SHAPES[g.walls % WALL_SHAPES.length] : 'full';
    g.bricks = makeWall({ rows: g.rows, cols: g.cols, shape: g.shape });
  }
  g.phase = 'ready'; g.wait = 0;
  restOnPaddle(g);
  return [again ? 'restart' : 'wall'];
}
