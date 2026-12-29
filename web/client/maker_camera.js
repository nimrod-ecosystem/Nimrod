// maker_camera.js — WHERE THE PICTURE IS SEEN FROM, on the line of time (row 2.878, beta): the camera of a scene that plays by itself. Mike, 2026-12-29: "automating things over time".
//
// Checked first (register.py --find camera orbit view): orbit3d.js is the eye the Module Maker, the World Builder, and the maps already turn and zoom with, so a view here is only where that
// eye was. look_around3d.js glides between set places to stand in a room, in a time of its own, and its eye goes straight: from one side of a room to another that is through a wall.
// concert_stage.js has one fixed picture. New here: which view at which second, and going round from one to the next.
//
//   line.views: [{ at: second, room: its letter, turn, tilt, to: [x, y, z] what is in the middle, span: how much of the room, glide?: true }, { at: second, back: true }]
//
//   A VIEW STAYS until the next one. The next is a cut, or with `glide` the picture has moved there by its second, round the room and slow at both ends. Before the first one, after one
//   that says `back`, and when a line that plays once is over, it follows whoever walks, as it does with none.
//   LESS MOTION: only cuts. A view stands still until the next one's second.
//   ANOTHER ROOM than the one somebody is in: only on a line that plays once, because that ends. On one that goes round they could be left where they see nothing they do.
import { mixEye } from './orbit3d.js';
import { moment, eased } from './maker_timeline.js';

export const VIEWS_MOST = 60;         // as maker_timeline.js MOMENTS_MOST. A guess
const round = (v, to) => Math.round(v * to) / to, within = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), num = Number.isFinite;
/** The farthest its middle may be from the room's, and the least and most it may show, in meters: a room is at most 12 long (world_plan.js METRES), and from outside twice that is small. */
const FAR = 24, NEAR = 0.2, WIDE = 60;

function cleanView(v) {
  if (!v || !num(v.at)) return null;
  const at = moment(v.at);
  if (v.back === true) return { at, back: true };
  if (typeof v.room !== 'string' || !/^\w{1,8}$/.test(v.room) || !num(v.turn) || !num(v.tilt) || !num(v.span) || !Array.isArray(v.to) || v.to.length !== 3 || !v.to.every(num)) return null;
  return { at, room: v.room, turn: round(((v.turn % 360) + 360) % 360, 10), tilt: round(within(v.tilt, -90, 90), 10), to: v.to.map((x) => round(within(x, -FAR, FAR), 100)), span: round(within(v.span, NEAR, WIDE), 100), ...(v.glide === true ? { glide: true } : {}) };
}
/** Views as kept, made safe and in order, one to a second. Always a list. Pure. */
export function cleanViews(raw) {
  const out = new Map();
  for (const one of Array.isArray(raw) ? raw : []) { const v = cleanView(one); if (v && (out.has(v.at) || out.size < VIEWS_MOST)) out.set(v.at, v); }
  return [...out.values()].sort((a, b) => a.at - b.at);
}
/** The view at a second: { room, turn, tilt, at: what is in the middle, span }, or null when it follows whoever walks. `held`: only cuts. Pure. */
export function viewAt(views, s, { held = false } = {}) {
  let i = -1; while (i + 1 < (views || []).length && views[i + 1].at <= s) i += 1;
  const a = views?.[i], b = views?.[i + 1];
  if (!a || a.back) return null;
  const eye = (v) => ({ turn: v.turn, tilt: v.tilt, at: v.to, span: v.span });
  if (!held && glides(views, i + 1)) return { room: a.room, ...mixEye(eye(a), eye(b), eased((s - a.at) / (b.at - a.at))) };
  return { room: a.room, ...eye(a) };
}
/** Whether number `i` could be moved to, from the one before it: they are in one room. And whether it is. Pure. */
export const canGlide = (views, i) => { const a = views?.[i - 1], b = views?.[i]; return !!a && !!b && !a.back && !b.back && a.room === b.room; };
export const glides = (views, i) => canGlide(views, i) && views[i].glide === true;
/** The seconds the picture changes at, over `passes` times through: a cut from a light room to a dark one is a flash like any other, and so is a fast move. Pure. */
export function viewChanges({ views = [], long, again }, passes = 1) {
  const all = views.filter((v) => v.at <= long), out = []; if (!all.length) return out;
  for (let n = 0; n < passes; n++) { if (n && all[0].at > 0) out.push(n * long); for (const v of all) out.push(n * long + v.at); }
  return again ? out : [...out, long];
}
/** With this view in the list, in the place of the one at its second: { views, i }, or null when there is no room or it is none. Pure. */
export function putView(views, view) {
  const was = views || [], old = was.find((v) => v.at === moment(view?.at)), next = cleanViews([...was, { ...(old?.glide ? { glide: true } : {}), ...view }]), i = next.findIndex((v) => v.at === moment(view?.at));
  return i < 0 || !cleanView(view) ? null : { views: next, i };
}
/** Number `i` at another second, or null when that second has one. Pure. */
export function moveView(views, i, at) {
  const s = moment(at); if (!views?.[i] || views.some((v, n) => n !== i && v.at === s)) return null;
  const next = cleanViews(views.map((v, n) => (n === i ? { ...v, at: s } : v)));
  return { views: next, i: next.findIndex((v) => v.at === s) };
}
export const glideView = (views, i, on) => views.map((v, n) => { const { glide: _, ...rest } = v; return n === i ? { ...rest, ...(on ? { glide: true } : {}) } : v; });
