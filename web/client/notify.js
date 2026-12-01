// notify.js -- NOTIFICATIONS, STEP 1: "COME HERE WHEN YOU HAVE A MINUTE", ONE PERSON TO ANOTHER (note HI 3; Code's
// proposal docs/for_chat/notifications_proposal_20261130.md, "Order of building" step 1). PURE: no DOM, no network.
//
// THE MAILBOX: the recipient's own per-person events (`/api/people/{id}/events/notify`, NOTIFY_STREAM), the per-person
// mailbox the remote output channel already uses. Append-only, so a sent notification is a record; nothing is deleted.
// Every screen of the recipient reads it (notify_host.js) and shows what is waiting.
//
// SEEN: one row on the recipient's own person state (NOTIFY_SEEN_KEY, `{ upTo }`): the highest mailbox id they have
// pressed OK on. Pressing OK on one of their screens clears it from all of them.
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

/** The kinds, step 1 has one. `words` is what the recipient's screen shows and says after the sender's name. */
export const NOTIFY_KINDS = Object.freeze([
  Object.freeze({ id: 'come-here', label: 'Come here when you have a minute', words: 'come here when you have a minute' }),
]);
export const kindOf = (id) => NOTIFY_KINDS.find((k) => k.id === id) || null;

const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, Number(v))) : d);
export const keepMinOf = (seen) => num(seen?.keepMin, 1, KEEP_MAX, NOTIFY_DEFAULTS.keepMin);

/** The letter to append to the recipient's mailbox: `{ kind, data }`. Null for a kind that does not exist. PURE. */
export function notifyLetter(kind, { fromId = '', fromName = '', toId = '', toName = '' } = {}) {
  const k = kindOf(kind);
  if (!k || !toId) return null;
  return { kind: k.id, data: { from: String(fromId || ''), fromName: String(fromName || '').slice(0, 80), to: String(toId),
    toName: String(toName || '').slice(0, 80) } };
}

const when = (e) => { const t = Date.parse(e?.created_at || ''); return Number.isFinite(t) ? t : NaN; };

/**
 * What is waiting for the person, oldest first: mailbox rows of a known kind, above `seen.upTo`, sent within keepMin of
 * `now`. Each `{ id, kind, from, fromName, sentAt, words }`. PURE.
 */
export function waiting(events, seen, now) {
  const upTo = Number(seen?.upTo) || 0;
  const keep = keepMinOf(seen) * 60 * 1000;
  const out = [];
  for (const e of Array.isArray(events) ? events : []) {
    const k = kindOf(e?.kind);
    if (!k) continue;
    const id = Number(e.id);
    if (!Number.isFinite(id) || id <= upTo) continue;
    const t = when(e);
    if (!Number.isFinite(t) || now - t > keep || t - now > keep) continue;
    out.push({ id, kind: k.id, from: String(e.data?.from || ''), fromName: String(e.data?.fromName || ''), sentAt: t, words: k.words });
  }
  return out.sort((a, b) => a.id - b.id);
}

/** The seen row after OK on notification `id` (never goes backwards). PURE. */
export const seenRow = (seen, id) => ({ ...(seen || {}), upTo: Math.max(Number(seen?.upTo) || 0, Number(id) || 0) });

/** What a notice says: "Robin: come here when you have a minute." PURE. */
export const noticeWords = (n) => `${n.fromName || 'Somebody'}: ${n.words}`;
/** What is said out loud: "Robin asks: come here when you have a minute." PURE. */
export const spokenWords = (n) => `${n.fromName || 'Somebody'} asks: ${n.words}.`;

/** Held while the person's Do not disturb is on (the proposal: everything but emergency and calls holds). PURE. */
export const heldBy = (dndPhase) => dndPhase === 'on';
