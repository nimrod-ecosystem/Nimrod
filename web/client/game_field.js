// game_field.js — THE GAME MAKER'S THINGS THAT MOVE AND BUMP: a ball, a paddle, bricks, and a block (row 2.878, 2026-12-29, beta).
//
// Mike, 2026-12-29: "We can open up Brickbreaker next", and "everything about the game is what happens when something bumps something". So a ball only goes and
// bumps, and says what it bumped. What that is worth, what is heard, and when it is over are rules (game_file.js), written like every other rule.
//
// CHECKED FIRST (register.py --find ball, bump, bricks): the bumping is bounce.js, the paddle is glide.js, and the field and the wall are breakout.js's, so a game
// made here goes as Brickbreaker goes. Nothing about how a ball goes is said again here; this holds the pieces and says what happened.
//
//   ball     waits on the paddle (or low in the middle, with no paddle) until a rule throws it. Missed, it says so and waits again: nothing is over unless a rule says so.
//   paddle   glides, and stops on a press: one switch is enough. A finger or a mouse on the field puts it there, too.
//   bricks   a wall of them. One hit as often as it takes is gone.
//   block    stays where it is, and a ball comes off it: a wall, a bumper, a target.
// What is not showing (`here`) is not there to be bumped. No clock and no page, but for `fieldFace` and `moveField` at the end.
import { clamp, bounceOff, keepIn, keepLively, landsAt, offPaddle, stepsFor, touches } from './bounce.js';
import { glide, pressGlide } from './glide.js';
import { FIELD_W, FIELD_H, BALL_R, BALL_SPEEDS, SWEEP_SPEEDS, PADDLE_WIDTHS, PADDLE_H, PADDLE_Y, MAX_BOUNCE, MIN_VX_FRAC, MIN_VY_FRAC, makeWall } from './breakout.js';
import { escapeHtml as esc } from './card_face.js';

export const MOVERS = Object.freeze(['ball', 'paddle', 'bricks', 'block']);
export const isThing = (p) => MOVERS.includes(p?.kind);
export const STEP_MS = 33;        // the longest anything goes before the rules hear what it bumped: two frames of a screen, so a rule is never seen to be late
const LIVELY = Object.freeze({ across: MIN_VX_FRAC, up: MIN_VY_FRAC, middle: FIELD_W / 2 });
/** What a piece is when the file does not say: Brickbreaker's own slow ball and wide paddle. */
const speedOf = (p) => p.speed ?? (p.kind === 'ball' ? BALL_SPEEDS.slow : SWEEP_SPEEDS.slow), wideOf = (p) => p.wide ?? (p.kind === 'paddle' ? PADDLE_WIDTHS.wide : 16);
export const wallOf = (p) => makeWall({ rows: p.rows, cols: p.across });
export const boxOf = (p) => ({ x: p.left, y: p.top, w: wideOf(p), h: p.high ?? 6 });

/**
 * createField(pieces, { rand, here(id), helped }) -> { reset, put, tick, busy, going, throwBall, catchBall, press, aim, fill, waiting, view }
 * `helped`: the paddle goes under the ball by itself, not always by its middle. For trying a game out (game_file.js `tryOut`), so it is seen won as well as lost.
 */
export function createField(pieces, { rand = Math.random, here = () => true, helped = false } = {}) {
  const ids = (kind) => Object.keys(pieces).filter((id) => pieces[id].kind === kind);
  const balls = new Map(), paddles = new Map(), walls = new Map(), blocks = new Map(ids('block').map((id) => [id, boxOf(pieces[id])]));
  let off = 0;
  const there = (kind) => [...kind].filter(([id]) => here(id));
  const half = (id) => wideOf(pieces[id]) / 2, put = (id, x) => { paddles.get(id).x = clamp(x, half(id), FIELD_W - half(id)); };
  /** A waiting ball stays on the paddle, and goes where it goes. */
  const settle = () => { const on = there(paddles)[0]; for (const [, b] of balls) if (b.waiting) { b.x = on ? clamp(on[1].x, BALL_R, FIELD_W - BALL_R) : FIELD_W / 2; b.y = PADDLE_Y - BALL_R; b.vx = 0; b.vy = 0; } };
  const F = {
    /** Everything as it is at the start of a scene. */
    reset() {
      for (const id of ids('ball')) balls.set(id, { x: 0, y: 0, vx: 0, vy: 0, waiting: true });
      for (const id of ids('paddle')) paddles.set(id, { x: FIELD_W / 2, dir: 1, moving: false });
      for (const id of ids('bricks')) F.fill(id);
      settle();
    },
    fill(id) { walls.set(id, wallOf(pieces[id]).map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, hits: pieces[id].hits ?? 1 }))); },
    throwBall(id) {
      const b = balls.get(id);
      if (!b.waiting) return;
      settle(); b.waiting = false;
      offPaddle(b, speedOf(pieces[id]), ((rand() < 0.5 ? -1 : 1) * (0.25 + rand() * 0.35)) / MAX_BOUNCE, MAX_BOUNCE);      // as Brickbreaker's goes: 14 to 34 degrees off straight up
    },
    catchBall(id) { balls.get(id).waiting = true; settle(); },
    /** It stops, or it sets off again toward where a ball is coming down. */
    press(id) { const b = there(balls).map(([, x]) => x).find((x) => !x.waiting); pressGlide(paddles.get(id), b ? landsAt(b, BALL_R, FIELD_W, PADDLE_Y) ?? b.x : null); },
    /** A finger or a mouse: every paddle that is there goes to it. False with none. */
    aim(x) { const all = there(paddles); for (const [id, p] of all) { p.moving = false; put(id, x); } settle(); return all.length > 0; },
    waiting: (id) => balls.get(id).waiting,
    going: () => there(balls).some(([, b]) => !b.waiting),
    busy: () => F.going() || there(paddles).some(([, p]) => p.moving),
    /** On by `ms`, at most STEP_MS. What happened, in order, as the "when" lines of game_file.js. */
    tick(ms) {
      const said = [];
      for (const [id, p] of there(paddles)) {
        const b = helped && there(balls).map(([, x]) => x).find((x) => !x.waiting), to = b ? landsAt(b, BALL_R, FIELD_W, PADDLE_Y) : null;
        if (to !== null) put(id, to + off * half(id)); else glide(p, speedOf(pieces[id]) * ms / 1000, half(id), FIELD_W - half(id));
      }
      settle();
      for (const [id, b] of there(balls)) if (!b.waiting) move(id, b, ms / 1000, said);
      return said;
    },
    view: () => ({ balls: Object.fromEntries([...balls].map(([id, b]) => [id, { x: b.x, y: b.y, waiting: b.waiting }])), paddles: Object.fromEntries([...paddles].map(([id, p]) => [id, p.x - half(id)])),
      walls: Object.fromEntries([...walls].map(([id, all]) => [id, all.map((b) => b.hits)])) }),
  };
  /** Off a box, if it is touching one and not on its way off it already: one bump is one bump, not one for every look while it leaves. */
  function bump(b, box, speed) {
    if (!touches(b, BALL_R, box)) return false;
    const { vx, vy } = b;
    bounceOff(b, BALL_R, box);
    if (b.vx === vx && b.vy === vy) return false;
    keepLively(b, speed, LIVELY);
    return true;
  }
  function move(id, b, s, said) {
    const speed = speedOf(pieces[id]), n = stepsFor(speed * s, BALL_R), h = s / n;
    for (let i = 0; i < n; i++) {
      const was = b.y;
      b.x += b.vx * h; b.y += b.vy * h;
      if (keepIn(b, BALL_R, FIELD_W)) said.push(`${id} hits a side`);
      const on = b.vy > 0 && was + BALL_R <= PADDLE_Y + 0.6 && b.y + BALL_R >= PADDLE_Y && there(paddles).find(([k, p]) => Math.abs(b.x - p.x) <= half(k) + BALL_R * 0.8);      // coming down onto its top, as in breakout.js
      if (on) {
        offPaddle(b, speed, (b.x - on[1].x) / half(on[0]), MAX_BOUNCE); b.y = PADDLE_Y - BALL_R; keepLively(b, speed, LIVELY);
        off = rand() * 1.4 - 0.7;
        said.push(`${id} hits ${on[0]}`);
        continue;
      }
      const block = there(blocks).find(([, box]) => bump(b, box, speed));
      if (block) { said.push(`${id} hits ${block[0]}`); continue; }
      for (const [k, all] of there(walls)) {
        const brick = all.find((x) => x.hits > 0 && bump(b, x, speed));
        if (!brick) continue;
        brick.hits -= 1;
        said.push(`${id} hits ${k}`);
        if (!brick.hits) { said.push(`${k} loses a brick`); if (all.every((x) => !x.hits)) said.push(`${k} all gone`); }
        break;
      }
      if (b.y - BALL_R > FIELD_H) { b.waiting = true; settle(); said.push(`${id} falls`); return; }
    }
  }
  F.put = (id) => { if (balls.has(id)) F.catchBall(id); };       // a ball that was hidden and is shown again waits
  F.reset();
  return F;
}

// ---- how it looks: one drawing, and the same one moved. Colors are the theme's -------------------------------------------------------
const rect = (b, more) => `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${Math.min(1, b.h / 3)}" ${more}/>`;
/** `shown`: [id, piece] for each thing that is there. `picture(name)`: its drawing. */
export function fieldFace(shown, view, picture) {
  if (!shown.length) return '';
  const one = ([id, p]) => {
    if (p.kind === 'ball') return `<circle data-thing="${esc(id)}" r="${BALL_R}" cx="0" cy="0" class="gm-ball"/>`;
    if (p.kind === 'paddle') return rect({ x: 0, y: PADDLE_Y, w: wideOf(p), h: PADDLE_H }, `data-thing="${esc(id)}" class="gm-paddle"`);
    if (p.kind === 'bricks') return `<g data-wall="${esc(id)}">${wallOf(p).map((b) => rect(b, `class="gm-brick" data-row="${b.row % 2}"`)).join('')}</g>`;
    const b = boxOf(p), art = picture(p.picture);
    return art ? art.replace('<svg ', `<svg x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" `) : rect(b, 'class="gm-block"');
  };
  const names = [...new Set(shown.map(([, p]) => p.words || (p.kind === 'paddle' || p.kind === 'bricks' ? p.kind : `a ${p.kind}`)))].join(', ');
  const el = `<svg class="gm-field" data-field viewBox="0 0 ${FIELD_W} ${FIELD_H}" role="img" aria-label="${esc(`The field: ${names}`)}">`;
  return `${el}${shown.filter(([, p]) => p.kind !== 'ball').map(one).join('')}${shown.filter(([, p]) => p.kind === 'ball').map(one).join('')}</svg>`;
}
/** The same drawing, with everything where it is now. */
export function moveField(svg, view) {
  for (const el of svg.querySelectorAll('[data-thing]')) {
    const id = el.dataset.thing, b = view.balls[id];
    if (b) { el.setAttribute('cx', b.x.toFixed(2)); el.setAttribute('cy', b.y.toFixed(2)); } else el.setAttribute('x', view.paddles[id].toFixed(2));
  }
  for (const g of svg.querySelectorAll('[data-wall]')) view.walls[g.dataset.wall].forEach((hits, i) => {
    const el = g.children[i], now = String(hits);
    if (el.dataset.hits === now) return;
    el.dataset.hits = now; el.classList.toggle('is-gone', !hits); el.classList.toggle('is-tough', hits > 1);      // a brick that takes more than one has a ring round it
  });
}
/** Where on the field a finger is, left to right, in the field's own units. */
export function acrossField(svg, clientX) { const r = svg.getBoundingClientRect(); return r.width ? ((clientX - r.left) / r.width) * FIELD_W : FIELD_W / 2; }
