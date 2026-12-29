// lesson_record.js — WHO TOOK A LESSON, AND HOW THEY ANSWERED ITS QUESTIONS (Mike, 2026-12-13).
//
// Mike, on the first lesson video: "the questions for a lesson you watched (by user, and you should be able to set up
// multiple users on a lesson like you can with multiplayer games. So the system knows who took the lesson when it's
// multiple people watching.) You should be able to have it track/graph the lessons you take if you want. Also scores
// and progress on their questions."
//
// Until this file the only record was lessons.js's "watched" log: the PROFILE's, one per screen's person, used to open a
// topic's questions in Trivia and Word Forge. Nobody's answers were kept anywhere.
//
// WHERE IT IS KEPT: row `lesson-record`, one shape everywhere (asked_memory.js's pattern, argued there):
//   { players: { [playerId]: { [lessonKey]: { t: title, f: [finished at, ...], q: { [hash]: QUESTION } } } } }
//   QUESTION = { q: its words (cut at Q_WORDS), r: right, x: wrong, s: shown (nobody answered), last, at }
// QUESTIONS WITH THE SAME WORDS (2026-12-29): "How many are there?" comes five times in Numbers 0 to 9, about five pictures, and all five were kept as one
// question, so the end said "0 of 1 right" to somebody who had answered three. Each now has an entry of its own, `<hash>.<n>`, n from 1 in the order they come.
// A question asked in words of its own is under `<hash>`, as it always was. A row kept before is read as it is and nothing in it is changed: its one entry
// for all five counts as one question, as it did, until one of them is answered again, and stays in the row after that (`countedIn`).
// AGAINST, by number and not by what each one shows: a lesson changed to ask them in another order swaps their scores. FOR: a record is not given the choices
// and answers (below), and two can be alike in everything but the picture.
// A player who is a person from this login (`person:<id>`) keeps it on their OWN row (ctx.makePersonState), so it
// follows them to every screen; a guest (`name:<x>`) or the unnamed screen's player keeps it on the screen's row.
// lessonKey: a course's class is `course:<id>#<n>`, a lesson its id (the same topic lessons.js logs as watched).
//
// WHAT IS NOT KEPT, argued: the question's choices and answer. The lesson itself has them (the key finds it again), and
// a row rewritten at every answer should hold what only it knows: who answered, how, and when. AGAINST: a made lesson
// deleted later leaves its questions' words and scores with nothing to play them from. Accepted: the scores are still
// true, and "the questions again" is offered only for a lesson that can still be opened.
//
// BOUNDS: `f` keeps the last F_KEEP finishes (a count of more is not a different fact); questions are a lesson's own,
// so a row grows with the lessons taken, about 150 bytes a question (a whole course of 30 classes is under 50 KB).
// A REFUSED SAVE MERGES (state.js `merge`): two screens of one person keep both.

import { askedHash } from './asked_memory.js';

export const LESSON_RECORD_KEY = 'lesson-record';
export const F_KEEP = 50;
export const Q_WORDS = 200;
export const RESULTS = Object.freeze(['right', 'wrong', 'shown']);

const clone = (d) => (d && typeof d === 'object' ? d : {});
const lessonOf = (doc, pid, key) => clone(clone(clone(doc).players)[pid])[key] || null;

/** The document with one answer added for `pid` (result: 'right' | 'wrong' | 'shown'). `nth`: which of the lesson's questions in these same words, from 1; 0 for the only one. PURE. */
export function withAnswer(doc, pid, key, { title = '', question = '', nth = 0, result = 'shown', at = Date.now() } = {}) {
  if (!pid || !key || !question || !RESULTS.includes(result)) return clone(doc);
  const d = clone(doc);
  const players = { ...clone(d.players) };
  const mine = { ...clone(players[pid]) };
  const l = { t: title || mine[key]?.t || '', f: [...(mine[key]?.f || [])], q: { ...clone(mine[key]?.q) } };
  const h = `${askedHash(question)}${nth > 0 ? `.${nth}` : ''}`;
  const was = clone(l.q[h]);
  const n = (k) => (Number(was[k]) || 0);
  l.q[h] = { q: String(question).slice(0, Q_WORDS), r: n('r') + (result === 'right'), x: n('x') + (result === 'wrong'),
    s: n('s') + (result === 'shown'), last: result, at };
  mine[key] = l;
  players[pid] = mine;
  return { ...d, players };
}

/** The document with a finish noted for each of `pids`. PURE. */
export function withFinished(doc, pids, key, { title = '', at = Date.now() } = {}) {
  let d = clone(doc);
  for (const pid of [...new Set(pids || [])].filter(Boolean)) {
    const players = { ...clone(d.players) };
    const mine = { ...clone(players[pid]) };
    const was = mine[key] || {};
    mine[key] = { t: title || was.t || '', f: [...(was.f || []), at].slice(-F_KEEP), q: { ...clone(was.q) } };
    players[pid] = mine;
    d = { ...d, players };
  }
  return d;
}

/** state.js `merge(base, mine, theirs)`: every player's every lesson, both copies; a question's later answer wins. PURE. */
export function recordMerge(base, mine, theirs) {
  const m = clone(mine?.players), t = clone(theirs?.players);
  const players = {};
  for (const pid of new Set([...Object.keys(t), ...Object.keys(m)])) {
    const out = {};
    for (const key of new Set([...Object.keys(clone(t[pid])), ...Object.keys(clone(m[pid]))])) {
      const a = clone(t[pid]?.[key]), b = clone(m[pid]?.[key]);
      const f = [...new Set([...(a.f || []), ...(b.f || [])])].sort((x, y) => x - y).slice(-F_KEEP);
      const q = { ...clone(a.q) };
      for (const [h, v] of Object.entries(clone(b.q))) if (!q[h] || (Number(v?.at) || 0) >= (Number(q[h]?.at) || 0)) q[h] = v;
      out[key] = { t: b.t || a.t || '', f, q };
    }
    players[pid] = out;
  }
  return { data: { ...clone(theirs), ...clone(mine), players }, lost: [] };
}
export const RECORD_STATE_OPTIONS = Object.freeze({ merge: recordMerge });

/** The entries that each stand for a question: all but one kept for several questions in the same words, once one of those has an answer of its own since. PURE. */
function countedIn(l) {
  const all = Object.entries(clone(l?.q)), since = new Map(), at = (x) => Number(x?.at) || 0;
  for (const [h, x] of all) { const [words, nth] = h.split('.'); if (nth) since.set(words, Math.max(since.get(words) || 0, at(x))); }
  return all.filter(([h, x]) => !since.has(h) || at(x) > since.get(h)).map(([, x]) => x);
}

/**
 * One player's lessons, newest first: [{ key, title, finished, lastAt, asked, right, wrong, unanswered, score }].
 * `asked`: the questions answered or shown at least once; `score`: right of those answered by their LAST answer
 * (0..1, or null when none were answered), so a question got right the second time counts as right. PURE.
 */
export function lessonsTaken(doc, pid) {
  const mine = clone(clone(clone(doc).players)[pid]);
  const out = [];
  for (const [key, l] of Object.entries(mine)) {
    const qs = countedIn(l);
    const right = qs.filter((x) => x?.last === 'right').length;
    const wrong = qs.filter((x) => x?.last === 'wrong').length;
    const unanswered = qs.filter((x) => x?.last === 'shown').length;
    const times = [...(l?.f || []), ...qs.map((x) => Number(x?.at) || 0)];
    out.push({ key, title: String(l?.t || key), finished: (l?.f || []).length, lastAt: times.length ? Math.max(...times) : 0,
      asked: qs.length, right, wrong, unanswered, score: right + wrong ? right / (right + wrong) : null });
  }
  return out.sort((a, b) => b.lastAt - a.lastAt);
}

/** The words of a lesson's questions this player has not got right yet (wrong, or nobody answered). PURE. */
export function stillToGet(doc, pid, key) {
  return [...new Set(countedIn(lessonOf(doc, pid, key)).filter((x) => x && x.last !== 'right').map((x) => x.q))];
}

/** Where a player's record is kept: their own row for a person of this login, else the screen's. PURE. */
export const recordRowFor = (pid) => (typeof pid === 'string' && pid.startsWith('person:') ? `p:${pid.slice(7)}` : 's');

/**
 * The live record, for a panel. `ctx`: makeState, makePersonState. Without either it keeps nothing past the panel.
 * answer(pid, key, {...}), finished(pids, key, {...}), doc(pid), ready(pid), destroy().
 */
export function createLessonRecord(ctx) {
  const handles = new Map();
  const local = new Map();
  let dead = false;
  const rowFor = (pid) => {
    const key = recordRowFor(pid);
    if (handles.has(key)) return handles.get(key);
    let h = null;
    if (!dead) {
      try {
        h = key === 's' ? (typeof ctx?.makeState === 'function' ? ctx.makeState(LESSON_RECORD_KEY, { ...RECORD_STATE_OPTIONS }) : null)
          : (typeof ctx?.makePersonState === 'function' ? ctx.makePersonState(key.slice(2), LESSON_RECORD_KEY, { ...RECORD_STATE_OPTIONS }) : null);
      } catch { h = null; }
    }
    const e = { key, handle: h || null, ready: Promise.resolve() };
    if (e.handle) e.ready = Promise.resolve().then(() => e.handle.load?.()).catch(() => {})
      .then(() => { if (!dead) { try { e.handle?.startPolling?.(); } catch { /* none */ } } });
    handles.set(key, e);
    return e;
  };
  const docOf = (pid) => {
    const e = rowFor(pid);
    if (!e.handle) return local.get(e.key) || {};
    try { return e.handle.get?.() || {}; } catch { return {}; }
  };
  const put = (pid, next) => {
    const e = rowFor(pid);
    if (!e.handle) { local.set(e.key, next); return; }
    try { e.handle.set({ players: next.players || {} }); } catch (err) { console.error('lesson record: save', err); }
  };
  return {
    ready: (pid) => rowFor(pid).ready,
    doc: docOf,
    answer(pid, key, a) { if (!dead && pid) put(pid, withAnswer(docOf(pid), pid, key, a)); },
    finished(pids, key, a) { if (!dead) for (const pid of new Set(pids || [])) if (pid) put(pid, withFinished(docOf(pid), [pid], key, a)); },
    destroy() {
      dead = true;
      for (const e of handles.values()) { try { e.handle?.flush?.(); e.handle?.destroy?.(); } catch { /* gone */ } }
      handles.clear();
    },
  };
}
