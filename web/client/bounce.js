// bounce.js: THINGS THAT BUMP INTO EACH OTHER, flat: is a ball touching a box, which way does it come off, and where will it come down (row 2.878, beta).
//
// Mike, 2026-12-29: "the things bumping into each other ... collision boxes ... so many things have it anyways", and "No module should ever have an asset that's locked
// inside of it." This was inside Brickbreaker (breakout.js), which uses it from here now, with the same sums.
//
// Checked first (register.py --find bump, collision; the repo): nothing shared for flat things. walker.js keeps somebody out of the furniture in a room in 3D.
//
// A ball is { x, y, vx, vy }, by its middle, with `r` for its size. A box is { x, y, w, h }, by its top left corner. Any unit, as long as it is one.
// These CHANGE the ball they are given: they run for every step of every frame, on a small computer too. No page, no clock, and nothing by chance.
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Is the ball touching the box? The nearest point of the box is looked at, so a corner is round to it and not square. PURE. */
export function touches(ball, r, box) {
  const dx = ball.x - clamp(ball.x, box.x, box.x + box.w), dy = ball.y - clamp(ball.y, box.y, box.y + box.h);
  return dx * dx + dy * dy <= r * r;
}
/** Off the box, by the side it went into least. Only which way it is going changes, not how fast. */
export function bounceOff(ball, r, box) {
  const inX = Math.min(ball.x + r - box.x, box.x + box.w - (ball.x - r));
  const inY = Math.min(ball.y + r - box.y, box.y + box.h - (ball.y - r));
  if (inX < inY) ball.vx = ball.x < box.x + box.w / 2 ? -Math.abs(ball.vx) : Math.abs(ball.vx);
  else ball.vy = ball.y < box.y + box.h / 2 ? -Math.abs(ball.vy) : Math.abs(ball.vy);
}
/** Kept inside a field `w` wide, off its two sides and its top. The bottom is open: what happens there is the game's. Gives how many it hit. */
export function keepIn(ball, r, w) {
  let hit = 0;
  if (ball.x - r < 0) { ball.x = r; ball.vx = Math.abs(ball.vx); hit += 1; }
  if (ball.x + r > w) { ball.x = w - r; ball.vx = -Math.abs(ball.vx); hit += 1; }
  if (ball.y - r < 0) { ball.y = r; ball.vy = Math.abs(ball.vy); hit += 1; }
  return hit;
}
/** Off a paddle, which way by where on it: `off` is -1 at its left end, 0 in the middle, 1 at its right, and `most` is the widest angle from straight up. */
export function offPaddle(ball, speed, off, most) {
  const a = clamp(off, -1, 1) * most;
  ball.vx = Math.sin(a) * speed; ball.vy = -Math.cos(a) * speed;
}
/**
 * At `speed`, and never in a loop that changes nothing: at least `across` of the speed goes sideways, and `up` of it up or down (both 0 to 1). A ball going too
 * straight is turned toward `middle`, which is the same every time and away from the nearer wall.
 */
export function keepLively(ball, speed, { across, up, middle }) {
  const m = Math.hypot(ball.vx, ball.vy);
  if (!(m > 0)) return;
  ball.vx = (ball.vx / m) * speed; ball.vy = (ball.vy / m) * speed;
  const minX = across * speed, minY = up * speed;
  if (Math.abs(ball.vy) < minY) {
    ball.vy = (ball.vy < 0 ? -1 : 1) * minY;
    ball.vx = (ball.vx < 0 ? -1 : 1) * Math.sqrt(Math.max(0, speed * speed - minY * minY));
  }
  if (Math.abs(ball.vx) < minX) {
    ball.vx = (ball.x < middle ? 1 : -1) * minX;
    ball.vy = (ball.vy < 0 ? -1 : 1) * Math.sqrt(Math.max(0, speed * speed - minX * minX));
  }
}
/** How many small steps to cut `far` into, each half the ball's own radius at most, so a fast one can't go through a thing between two looks. PURE. */
export const stepsFor = (far, r) => Math.max(1, Math.ceil(far / (r * 0.5)));
/** Where a ball coming down will cross the line `y`, off the sides of a field `w` wide on the way. Null while it is going up. PURE. */
export function landsAt(ball, r, w, y) {
  if (!(ball.vy > 0)) return null;
  const t = (y - r - ball.y) / ball.vy;
  if (t < 0) return ball.x;
  const span = w - 2 * r;
  let x = (ball.x - r) + ball.vx * t;
  x = ((x % (2 * span)) + 2 * span) % (2 * span);
  return (x > span ? 2 * span - x : x) + r;
}
