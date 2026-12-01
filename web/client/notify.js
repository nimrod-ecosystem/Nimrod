// notify.js -- NOTIFICATIONS, STEPS 1 AND 2: "COME HERE WHEN YOU HAVE A MINUTE", ONE PERSON TO ANOTHER, AND ANSWERS
// (note HI 3; Code's proposal docs/for_chat/notifications_proposal_20261130.md, "Order of building" steps 1 and 2).
// PURE: no DOM, no network.
//
// THE MAILBOX: the recipient's own per-person events (`/api/people/{id}/events/notify`, NOTIFY_STREAM), the per-person
// mailbox the remote output channel already uses. Append-only, so a sent notification is a record; nothing is deleted.
// Every screen of the recipient reads it (notify_host.js) and shows what is waiting.
//
// SEEN: one row on the recipient's own person state (NOTIFY_SEEN_KEY, `{ upTo, ids }`, `seenRow`): what they have pressed
// OK on, each one by itself. Pressing OK on one of their screens clears it from all of them, and clears nothing else.
//
// THE NUMBERS (Rule 1), each argued:
//   KEEP_MIN 30   how long a "come here" waits to be seen before it is let go unseen. FOR longer: somebody out of the
//                 room for an hour comes back to it. AGAINST, and it wins for "come here": by then it is stale, and an
//                 hour-old "come here" read as new sends somebody to a room nobody needs them in any more. A setting on
//                 the seen row (`keepMin`), so a household that wants longer has it.
// WHAT IT IS NOT: a way to call for help. "Come here when you have a minute" is a household message; the boundary in
// the private aac_design.md section 8 stands (the emergency kind is step 5, with that line beside it).

export const NOTIFY_STREAM = 'notify';
export const NOTIFY_SEEN_KEY = 'notifySeen';
export const NOTIFY_DEFAULTS = Object.freeze({ keepMin: 30 });
export const KEEP_MAX = 24 * 60;

/**
 * The kinds a person can send. `words`: what the recipient's screen shows and says after the sender's name. `answers`
 * (step 2): the buttons on the notice; a press sends that answer back to the sender's own screens (a REPLY, below).
 * Data, not code (Rule 1): a new kind or other answers is a row here, and later a household's own.
 *   come-here   Mike's, by name (note HI 3).
 *   hungry      Mike's example of a question with answers ("are you hungry", note HI 3).
 * The answers are Code's words; say if you want others.
 */
export const NOTIFY_KINDS = Object.freeze([
  Object.freeze({ id: 'come-here', label: 'Come here when you have a minute', words: 'come here when you have a minute',
    answers: Object.freeze(['On my way', 'In a few minutes', 'Not right now']) }),
  Object.freeze({ id: 'hungry', label: 'Are you hungry?', words: 'are you hungry?',
    answers: Object.freeze(['Yes', 'No', 'Later']) }),
]);
/** A reply: what a press on an answer sends back. Not a kind anybody picks; it shows as "Robin: On my way". */
export const REPLY_KIND = Object.freeze({ id: 'reply', label: 'An answer', words: '', answers: Object.freeze([]) });
export const kindOf = (id) => NOTIFY_KINDS.find((k) => k.id === id) || (id === REPLY_KIND.id ? REPLY_KIND : null);
export const ANSWER_MAX = 80;

const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, Number(v))) : d);
export const keepMinOf = (seen) => num(seen?.keepMin, 1, KEEP_MAX, NOTIFY_DEFAULTS.keepMin);

/** The letter to append to the recipient's mailbox: `{ kind, data }`. Null for a kind that does not exist. PURE. */
export function notifyLetter(kind, { fromId = '', fromName = '', toId = '', toName = '' } = {}) {
  const k = kindOf(kind);
  if (!k || k === REPLY_KIND || !toId) return null;
  return { kind: k.id, data: { from: String(fromId || ''), fromName: String(fromName || '').slice(0, 80), to: String(toId),
    toName: String(toName || '').slice(0, 80) } };
}

/**
 * The reply to notification `n` (from `waiting`), with `answer` (one of its kind's answers): `{ kind: 'reply', data }`,
 * for the SENDER's mailbox. Null when there is nobody to send it back to, or the answer is not one of the kind's. PURE.
 */
export function replyLetter(n, answer, { fromId = '', fromName = '' } = {}) {
  const k = kindOf(n?.kind);
  if (!k || k === REPLY_KIND || !n.from || !k.answers.includes(answer)) return null;
  return { kind: REPLY_KIND.id, data: { re: Number(n.id) || 0, reKind: k.id, answer: String(answer).slice(0, ANSWER_MAX),
    from: String(fromId || ''), fromName: String(fromName || '').slice(0, 80), to: n.from } };
}

const when = (e) => { const t = Date.parse(e?.created_at || ''); return Number.isFinite(t) ? t : NaN; };

/**
 * What is waiting for the person, oldest first: mailbox rows of a known kind, above `seen.upTo`, sent within keepMin of
 * `now`. Each `{ id, kind, from, fromName, sentAt, words }`. PURE.
 */
export function waiting(events, seen, now) {
  const upTo = Number(seen?.upTo) || 0;
  const keep = keepMinOf(seen) * 60 * 1000;
  const done = seenIds(seen);
  const out = [];
  for (const e of Array.isArray(events) ? events : []) {
    const k = kindOf(e?.kind);
    if (!k) continue;
    const id = Number(e.id);
    if (!Number.isFinite(id) || id <= upTo || done.has(id)) continue;
    const t = when(e);
    if (!Number.isFinite(t) || now - t > keep || t - now > keep) continue;
    const isReply = k === REPLY_KIND;
    const answer = isReply ? String(e.data?.answer || '').slice(0, ANSWER_MAX) : '';
    if (isReply && !answer) continue;
    out.push({ id, kind: k.id, from: String(e.data?.from || ''), fromName: String(e.data?.fromName || ''), sentAt: t,
      words: isReply ? answer : k.words, answers: isReply ? [] : [...k.answers], ...(isReply ? { re: Number(e.data?.re) || 0, reKind: String(e.data?.reKind || '') } : {}) });
  }
  return out.sort((a, b) => a.id - b.id);
}

/**
 * The seen row after OK on notification `id`. PURE.
 * `{ upTo, ids }`: everything at or below `upTo` is done with, and `ids` are the ones above it pressed OK one by one.
 * (Fixed 2026-11-30: the row was `upTo` alone, so OK on a newer notice also cleared an OLDER one still waiting - two
 * people asking at once, the first never seen.) `upTo` moves up only over rows that are seen, too old, or not
 * notifications at all, read from `events` (the mailbox) at `now`; without them it stays where it was. A row written
 * before the fix (`upTo` alone) reads the same as before. `ids` keeps at most SEEN_IDS_MAX, the newest.
 */
export const SEEN_IDS_MAX = 200;
export function seenRow(seen, id, events = [], now = NaN) {
  let upTo = Number(seen?.upTo) || 0;
  const ids = new Set((Array.isArray(seen?.ids) ? seen.ids : []).map(Number).filter((n) => Number.isFinite(n) && n > upTo));
  const n = Number(id) || 0;
  if (n > upTo) ids.add(n);
  const keep = keepMinOf(seen) * 60 * 1000;
  const rows = (Array.isArray(events) ? events : []).filter((e) => Number(e?.id) > upTo).sort((a, b) => Number(a.id) - Number(b.id));
  for (const e of rows) {
    const eid = Number(e.id);
    const t = when(e);
    const gone = !kindOf(e?.kind) || ids.has(eid) || (Number.isFinite(now) && Number.isFinite(t) && now - t > keep);
    if (!gone) break;
    upTo = eid;
  }
  const left = [...ids].filter((x) => x > upTo).sort((a, b) => a - b).slice(-SEEN_IDS_MAX);
  // `ids` is always written, even empty: a state handle MERGES a patch (state.js `set`), so a key left out would keep
  // its old list.
  return { ...(seen || {}), upTo, ids: left };
}
const seenIds = (seen) => new Set(Array.isArray(seen?.ids) ? seen.ids.map(Number) : []);

/** What a notice says: "Robin: come here when you have a minute." / a reply, "Robin: On my way". PURE. */
export const noticeWords = (n) => `${n.fromName || 'Somebody'}: ${n.words}`;
/** What is said out loud: "Robin asks: come here when you have a minute." / "Robin answers: On my way." PURE. */
export const spokenWords = (n) => {
  const w = String(n.words || '').replace(/[.?!]+$/, '');
  const end = /\?$/.test(n.words || '') ? '?' : '.';
  return `${n.fromName || 'Somebody'} ${n.kind === REPLY_KIND.id ? 'answers' : 'asks'}: ${w}${end}`;
};

/** Held while the person's Do not disturb is on (the proposal: everything but emergency and calls holds). PURE. */
export const heldBy = (dndPhase) => dndPhase === 'on';
