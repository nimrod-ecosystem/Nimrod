// walker.js — SOMEBODY WHO WALKS, JUMPS, AND STANDS ON THINGS, in a room with boxes in it. No picture, no keys, no clock of its own (row 2.878).
//
// Mike, 2026-12-27: "whatever spacebar would be would end up being jump"; 2026-12-28: "the walking and jumping and such for the character controller".
// Checked first (register.py --find walk jump gravity collide): Brick Adventure jumps in a flat picture by its own rules, and nothing moves a body in 3D.
//
// Boxes only, and each one square to the room. FOR a thing's real shape: walking under a table. AGAINST: every shape would need its own, and a small
// computer has to do this sixty times a second beside the picture. A turned thing has the box it reaches (world_place.js `reach`).
//
//   THE NUMBERS are metres and seconds. FOR real ones: a person walks 1.4 a second. Games go faster, since a room feels bigger on a screen.
export const WALK = Object.freeze({
  speed: 2.4,          // across the starter room in about two seconds
  gravity: 14,         // more than the world's 9.8, so a jump is over in under a second and lands where it was aimed
  jump: 0.95,          // how high: onto a table or a bed, not onto a wardrobe
  step: 0.22,          // walked up without a jump: a rug, a low step
  radius: 0.22,        // half a person's width
  tall: 1.3,           // a small person, so the camera sees over them and they fit under a door
  late: 0.1,           // a jump asked for this long before landing, or after walking off an edge, still counts: hands and switches are not exact
});
const NEAR = 1e-4;
/** How far apart two steps may be: longer ones are cut up, so nobody goes through a wall when a small computer stops to think. */
const LONGEST = 1 / 30;

/**
 * createWalker({ size, solids, at, turn }) -> { step, jump, state, put, world }.
 *   size    [wide, high, deep] of the room, its middle at 0,0
 *   solids  [{ x, z, y, w, h, d, id? }] boxes, y the bottom, w and d whole widths
 *   step(dt, { x, z, jump }) x and z the way asked for, up to 1 long, in the room's own directions. Gives back state().
 *   state() { at: [x, y, z], turn, moving, air, on: the id stood on or null, bumped: the id or wall walked into, or null }
 */
export function createWalker({ size, solids = [], at = [0, 0, 0], turn = 0, how = {} } = {}) {
  const H = { ...WALK, ...how };
  let room = size, boxes = solids, p = [...at], up = 0, facing = turn, on = null, bumped = null, moving = false, asked = Infinity, left = 0, grounded = true;
  const over = (b, x, z) => Math.abs(x - b.x) < b.w / 2 + H.radius - NEAR && Math.abs(z - b.z) < b.d / 2 + H.radius - NEAR;
  const inWay = (b, y) => y + H.step < b.y + b.h && y + H.tall > b.y;
  /** The highest thing under here that feet at `y` could be standing on. */
  function floorAt(x, z, y) {
    let best = 0, id = null;
    for (const b of boxes) { const top = b.y + b.h; if (over(b, x, z) && top <= y + H.step + NEAR && top > best) { best = top; id = b.id ?? null; } }
    return { y: best, id };
  }
  function roofAt(x, z, y) { let best = room[1]; for (const b of boxes) if (over(b, x, z) && b.y >= y + H.tall - 0.05 && b.y < best) best = b.y; return best; }
  /** One way at a time, so walking into a wall at a slant slides along it. */
  function slide(axis, by) {
    if (!by) return;
    const q = [...p]; q[axis] += by;
    const most = (axis ? room[2] : room[0]) / 2 - H.radius;
    if (Math.abs(q[axis]) > most) { q[axis] = Math.sign(q[axis]) * most; bumped = axis ? (by > 0 ? 'south' : 'north') : (by > 0 ? 'east' : 'west'); }
    const b = boxes.find((s) => over(s, q[0], q[2]) && inWay(s, p[1]) && !(over(s, p[0], p[2]) && inWay(s, p[1])));      // already inside one (a chair was put on them): let them out
    if (b) { bumped = b.id ?? 'thing'; const edge = (axis ? b.d : b.w) / 2 + H.radius, c = axis ? b.z : b.x; q[axis] = by > 0 ? Math.min(q[axis], Math.max(p[axis], c - edge)) : Math.max(q[axis], Math.min(p[axis], c + edge)); }
    p = q;
  }
  function tick(dt, x, z) {
    slide(0, x * H.speed * dt); slide(2, z * H.speed * dt);
    asked += dt; left += dt;
    if (grounded) left = 0;
    if (asked <= H.late && left <= H.late) { up = Math.sqrt(2 * H.gravity * H.jump); asked = Infinity; left = Infinity; grounded = false; }
    const f = floorAt(p[0], p[2], p[1]);
    if (grounded && up === 0 && p[1] - f.y <= H.step + NEAR) { p[1] = f.y; on = f.id; return; }       // walking: up and down a small step with no fall
    up -= H.gravity * dt;
    let y = p[1] + up * dt;
    const roof = roofAt(p[0], p[2], p[1]) - H.tall;
    if (up > 0 && y > roof) { y = Math.max(p[1], roof); up = 0; }
    if (up <= 0 && y <= f.y) { y = f.y; up = 0; grounded = true; on = f.id; } else { grounded = false; on = null; }
    p[1] = y;
  }
  const state = () => ({ at: [...p], turn: facing, moving, air: !grounded, on, bumped });
  return {
    state,
    jump() { asked = 0; },
    step(dt, { x = 0, z = 0, jump = false } = {}) {
      bumped = null;
      if (jump) asked = 0;
      const l = Math.hypot(x, z), k = l > 1 ? 1 / l : 1;          // going slantwise is not faster
      moving = l > 0.05;
      if (moving) facing = (Math.atan2(x, z) * 180) / Math.PI;
      // A page that was away for a minute comes back where it was, not a minute's fall later.
      for (let left1 = Math.min(0.25, Math.max(0, dt)); left1 > NEAR; left1 -= LONGEST) tick(Math.min(LONGEST, left1), moving ? x * k : 0, moving ? z * k : 0);
      return state();
    },
    put(where, way = facing) { p = [...where]; facing = way; up = 0; grounded = true; asked = Infinity; left = 0; },
    /** The room changed under them (a wire moved a chair, or they went through a door). */
    world(next) { room = next.size || room; boxes = next.solids || boxes; const m = [room[0] / 2 - H.radius, 0, room[2] / 2 - H.radius]; p = [Math.max(-m[0], Math.min(m[0], p[0])), p[1], Math.max(-m[2], Math.min(m[2], p[2]))]; if (floorAt(p[0], p[2], p[1]).y < p[1] - H.step) grounded = false; },
  };
}
