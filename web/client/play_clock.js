// play_clock.js — HOW LONG A GAME WAS REALLY PLAYED since it last paid points. Pure: no DOM, no network, no timer of its own.
//
// Every game already says when it is being played, paused, or left alone (game_start.js `createPlayWatch`). That is told to the bar and then
// forgotten; this keeps the time, by panel, until points are paid (points.js asks), and tells whoever adds up the day (time_record.js). What does not count: a pause, the Start screen, a hidden
// panel, and the wait at the end that a game took for somebody having left.

const rows = new Map();          // a panel's id -> { ms: played and not yet paid for, from: when the last press was, or null }
const told = new Set();          // who is told of each stretch as it is counted: fn(panel's id, ms)
export function onPlayed(fn) { told.add(fn); return () => told.delete(fn); }
const count = (id, r, now) => {
  const ms = r.from == null ? 0 : Math.max(0, now - r.from);
  r.ms += ms;
  if (ms) for (const f of told) { try { f(id, ms); } catch (err) { console.error('play clock', err); } }
};
const waiting = new Map();       // a panel's id -> what to do once, the first time it is played
const rowOf = (id) => { let r = rows.get(id); if (!r) rows.set(id, (r = { ms: 0, from: null })); return r; };

/** Somebody pressed or answered. The time since the press before it was play: a longer wait than the game allows would have ended in `left`. */
export function played(id, now = Date.now()) {
  if (!id) return;
  const r = rowOf(id);
  count(id, r, now);
  r.from = now;
  const go = waiting.get(id);
  if (go) { waiting.delete(id); go(); }
}
/** Call `fn` once, when this panel is first played (so nothing is read for a panel nobody touches). -> forget it */
export function whenPlayed(id, fn) {
  if (!id) return () => {};
  waiting.set(id, fn);
  return () => { if (waiting.get(id) === fn) waiting.delete(id); };
}
/** Paused: up to now counts. */
export function stopped(id, now = Date.now()) {
  const r = rows.get(id);
  if (!r) return;
  count(id, r, now);
  r.from = null;
}
/** Left alone, or ended: the time since the last press does not count. */
export function left(id) { const r = rows.get(id); if (r) r.from = null; }

/** The time played since this was last asked, in ms, and it starts again. null: this cannot say (a panel that never tells, or one that pays
 *  while it says nobody is playing), which is not the same as no time at all. */
export function takePlayed(id, now = Date.now()) {
  const r = id ? rows.get(id) : null;
  if (!r || (r.from == null && !r.ms)) return null;
  count(id, r, now);
  const ms = r.ms;
  r.ms = 0;
  if (r.from != null) r.from = now;
  return ms;
}
