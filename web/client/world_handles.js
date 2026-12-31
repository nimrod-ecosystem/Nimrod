// world_handles.js — WHAT AN ARROW OR A KNOB MEANS IN A ROOM (rows 2.878, 2.884): handles3d.js draws them and says "that far along that line"; this says what
// that is for a thing on the floor or on a wall. Pure: nothing is changed here.
//
// Checked first: handles3d.js has the handles and nothing of rooms; world_place.js has the steps, and keepIn, which the page calls after this. The World Builder
// had the rules below in itself (modules/world_builder.js `asks`, `middleOf`); they are written here so that the Module Maker's are the same.
import { WALL, SIZES, TURN_STEP, nextSize, nextTurn, freeSize, freeTurn } from './world_place.js';
import { poseOf } from './world_room3d.js';

/** Meters one press of an arrow goes: along the floor, and up, which is less because a table top is thin. As the World Builder's buttons. */
export const PRESS = Object.freeze({ along: 0.25, up: 0.1 });

/** The middle of a thing in the room. What hangs is kept by its middle, and what stands by its foot. `box`: how big it is at size 1; `size`: the room's. */
export const middleOf = (size, t, box) => { const { at } = poseOf(size, t); return t.wall ? [...at] : [at[0], at[1] + (box[1] * t.size) / 2, at[2]]; };

/**
 * Px: a picture lower or narrower than this is `small`. All of the handles reach 106 to every side of the middle (handles3d.js: 84, and half a button), which is
 * 212, and the things round the picked one have to be reached too. The 28 more is a guess. Seen in a browser 2026-12-29, 145 high: a knob out of reach, and
 * the handles over three other things.
 */
export const SMALL = 240;
export const isSmall = (w, h) => w > 0 && h > 0 && Math.min(w, h) < SMALL;
/**
 * Which handles it has: what hangs goes along its wall and up, and is not turned. In a `small` picture, only those with no other way there: what stands is slid
 * with a finger on itself, so its arrows go, and what hangs keeps the two along its wall. The page has every number beside the picture as well.
 */
export const canOf = (t, { small = false } = {}) => (small ? (t.wall ? { move: WALL[t.wall].dx ? 'z' : 'x', scale: true } : { move: '', turn: true, scale: true }) : t.wall ? { move: WALL[t.wall].dx ? 'yz' : 'xy', scale: true } : { move: 'xyz', turn: true, scale: true });

/**
 * What a handle asks for, as a change to the thing: `c` is what handles3d.js gives. Moving goes anywhere. A press turns and sizes by the steps there are, and so
 * does a drag when `snap`; without it, any whole degree and any size.
 */
export function askOf(t, c, { snap = true } = {}) {
  if (c.kind === 'move') {
    const [x, up, z] = c.move, y = t.y + (c.by === 'press' ? Math.sign(up) * PRESS.up : up), wall = t.wall && WALL[t.wall];
    return wall ? { along: t.along - wall.dz * x + wall.dx * z, y } : { x: t.x + x, y, z: t.z + z };
  }
  const turn = c.kind === 'turn';
  if (c.by === 'press') return turn ? { turn: nextTurn(t.turn) } : { size: nextSize(t.size, c.scale > 1 ? 1 : -1) };
  if (!snap) return turn ? { turn: freeTurn(t.turn + c.turn) } : { size: freeSize(t.size * c.scale) };
  if (turn) return { turn: freeTurn(Math.round((t.turn + c.turn) / TURN_STEP) * TURN_STEP) };
  const far = (s) => Math.abs(Math.log(s / (t.size * c.scale)));          // twice as big and half as big are as far off as each other
  return { size: SIZES.reduce((a, b) => (far(b) < far(a) ? b : a)) };
}
