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

import { hourOptions } from './clock_hours.js';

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
//   emergency   Mike's "emergency mode" (note HI 3, step 5). URGENT: shown with weight and said through the screen's
//               urgent route (the output bus's `alert`, the person's own "Urgent" row). COMES THROUGH Do not disturb by
//               default (Mike, 2026-11-30, row 2.382), a setting per kind (`comesThrough`). A HOUSEHOLD MESSAGE: it
//               reaches people on this account and nobody else. aac_design.md section 8 stands, in its own words, beside
//               it wherever it is chosen: "It does not summon help." "The facility's call system, or a telephone, is what
//               calls for help." (EMERGENCY_BOUNDARY below).
// `through`: whether the kind comes through Do not disturb when the person has not said.
export const NOTIFY_KINDS = Object.freeze([
  Object.freeze({ id: 'come-here', label: 'Come here when you have a minute', words: 'come here when you have a minute',
    answers: Object.freeze(['On my way', 'In a few minutes', 'Not right now']), later: 'In a few minutes', through: false }),
  Object.freeze({ id: 'hungry', label: 'Are you hungry?', words: 'are you hungry?',
    answers: Object.freeze(['Yes', 'No', 'Later']), through: false }),
  Object.freeze({ id: 'emergency', label: 'Emergency: come now', words: 'emergency: come now',
    answers: Object.freeze(['On my way', 'I can’t come']), through: true, urgent: true }),
  // (note IB 2, rows 2.482 / 2.487) "request intercom with <name>": a Yes opens a sound-only intercom from the screen that
  // asked (intercom_ask.js). Comes through Do not disturb by default (IC 1: "during DND it rings as an audio call"), a
  // setting per kind like the others. Not urgent: it is a question, not an alarm.
  Object.freeze({ id: 'intercom', label: 'Intercom: may we talk?', words: 'may we talk on the intercom?',
    answers: Object.freeze(['Yes', 'Not now']), through: true }),
]);
/** aac_design.md section 8's own sentences, unchanged: said beside the emergency kind wherever it is chosen. */
export const EMERGENCY_BOUNDARY = 'It does not summon help. The facility’s call system, or a telephone, is what calls for help.';
/** A reply: what a press on an answer sends back. Not a kind anybody picks; it shows as "Robin: On my way". */
export const REPLY_KIND = Object.freeze({ id: 'reply', label: 'An answer', words: '', answers: Object.freeze([]) });
/**
 * "It is your turn in Word Hands" (row 2.717): written by the site when the other person has thrown their card
 * (web/server/app.py `_turn_told`), so not a kind anybody picks. QUIET: it goes to the corner, not the pop-up, and is not
 * said out loud: a game is not worth stopping somebody's film for. One for each game, the newest.
 *   keepMin 12 hours, not the 30 minutes of "come here": it is as true after a night's sleep, and playing takes it away
 *   (the site marks it seen). AGAINST longer: somebody who is not going to play should not have it in the corner for days.
 */
export const TURN_KIND = Object.freeze({ id: 'your-turn', label: 'Your turn in a game', words: '', answers: Object.freeze([]), quiet: true, keepMin: 12 * 60 });
/**
 * "Alex stopped sharing with you. ..." (row 2.831): written by the site when somebody ends a connection (web/server/come_asks.py),
 * so nobody counts on a "come here" that would not arrive. QUIET, as "your turn" is: in the corner and never said.
 *   keepMin 7 days: it is news until it is read, and somebody away for a weekend still needs it. AGAINST longer: their card is
 *   gone from Your people by then, which says the same.
 */
export const ENDED_KIND = Object.freeze({ id: 'sharing-ended', label: 'A connection ended', words: '', answers: Object.freeze([]), quiet: true, keepMin: 7 * 24 * 60 });
const SITE_KINDS = [TURN_KIND, ENDED_KIND];          // the site writes these; their words travel in the letter
export const kindOf = (id) => NOTIFY_KINDS.find((k) => k.id === id) || [REPLY_KIND, ...SITE_KINDS].find((k) => k.id === id) || null;
/** Is it shown quietly: in the corner, and never said? PURE. */
export const isQuiet = (id) => !!kindOf(id)?.quiet;
const wordsOf = (k, d) => (k === REPLY_KIND ? String(d?.answer || '') : SITE_KINDS.includes(k) ? String(d?.words || '') : k.words).slice(0, ANSWER_MAX);
export const ANSWER_MAX = 80;

const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, Number(v))) : d);
export const keepMinOf = (seen) => num(seen?.keepMin, 1, KEEP_MAX, NOTIFY_DEFAULTS.keepMin);
const keepMsOf = (k, seen) => (k?.keepMin || keepMinOf(seen)) * 60 * 1000;

// THE EMERGENCY'S CHIME (note KE 3 b; Mike, row 2.642: no notification or alarm jarring, the emergency included, "a calm
// screen with a sound going with it"). While an urgent notice is up and nobody has pressed OK or an answer, the screen
// plays a soft chime (room_notify.js 'chime-soft', two low triangle notes) every URGENT_REPEAT_SEC: persistence, not
// volume. It never gets louder or faster, and it stops by itself when the notice goes (keepMin), so nobody answering
// never means a chime for ever. The words are said once, as before; the repeat is the chime alone.
//   30 s, argued: FOR shorter, somebody in headphones or another room hears it sooner; AGAINST, and it decides it: a
//   chime every few seconds is the alarm row 2.642 rules out. FOR longer: a quiet house. A setting on the person's row
//   (`urgentRepeatSec`, the Notifications card): 15 s to 10 minutes, or 0 for once with no repeat.
export const URGENT_REPEAT_SEC = 30;
export const URGENT_REPEAT_MIN = 15;
export const URGENT_REPEAT_MAX = 600;
export const URGENT_REPEATS = Object.freeze([
  Object.freeze({ value: 15, label: 'every 15 seconds' }),
  Object.freeze({ value: 30, label: 'every 30 seconds (the usual)' }),
  Object.freeze({ value: 60, label: 'every minute' }),
  Object.freeze({ value: 120, label: 'every 2 minutes' }),
  Object.freeze({ value: 0, label: 'once, no repeat' }),
]);
/** Seconds between an emergency's chimes for this person (0: once, no repeat). PURE. */
export const urgentRepeatSecOf = (seen) => (seen?.urgentRepeatSec === 0 || seen?.urgentRepeatSec === '0'
  ? 0 : num(seen?.urgentRepeatSec, URGENT_REPEAT_MIN, URGENT_REPEAT_MAX, URGENT_REPEAT_SEC));

// HOW IT SHOWS ON THE PERSON'S SCREENS (chat note HK 2 b, 2026-12-01; Mike, row 2.387: "pop up over the dashboard" by
// default). A choice of the person's, on their notifications row (`show`), read by every screen of theirs:
//   popup   a panel floating over the dashboard, outside the saved layout, while something waits, gone when nothing
//           does (notify_host.js). It never takes focus and covers only its own box; nobody pressing OK, each goes when
//           it is too old (keepMin), so it is never an undismissable gate.
//   corner  the notice column in the corner, as before (live_notices.js).
// AN URGENT KIND (emergency) GOES TO THE CORNER EITHER WAY, ahead of everything there - the column every other "this is
// happening now" notice uses - so it is never inside a panel somebody has learned to glance past.
//   space   (step c; Mike: "when you get a notification, it replaces whatever is in that space") the panel the dashboard's
//           "Set notifications" picked becomes the Notifications module while something waits, and goes back by itself
//           when nothing does (kiosk.js, the stall switch's own swap). Never saved into the dashboard. A dashboard with no
//           space picked uses the panel nearest the top-left (Mike, 2026-12-13; kiosk.js notifySpaceUsual); one with a
//           single panel shows the pop-up instead, so a notification is never shown nowhere.
export const NOTIFY_SHOW = Object.freeze([
  Object.freeze({ value: 'popup', label: 'A pop-up over the dashboard' }),
  Object.freeze({ value: 'corner', label: 'A notice in the corner' }),
  Object.freeze({ value: 'space', label: 'In a space on the dashboard (the top-left panel, or the one picked with “Set notifications” on the bar)' }),
]);
/** How the person's notifications show: 'popup' (the default) unless their row says 'corner' or 'space'. */
export const showOf = (seen) => (seen?.show === 'corner' || seen?.show === 'space' ? seen.show : 'popup');
/**
 * (Mike, 2026-12-14: "It should be a module that takes over the panel how I have it set. Popups can be an option.") How
 * they show on THIS dashboard: the person's own choice when they made one; else, a panel picked here with "Set
 * notifications" means there (`picked`), and the pop-up otherwise. Argued: FOR the pop-up whatever was picked, the choice
 * lives in one place. AGAINST, and it decides it: picking a panel for notifications IS saying where they go, and a person
 * who never opened the setting should not have to say it twice. Choosing "A pop-up" on the Notifications page still wins.
 */
export const showHere = (seen, picked = false) => (['popup', 'corner', 'space'].includes(seen?.show) ? seen.show : (picked ? 'space' : 'popup'));

/** The letter to append to the recipient's mailbox: `{ kind, data }`. Null for a kind that does not exist. PURE. */
export function notifyLetter(kind, { fromId = '', fromName = '', toId = '', toName = '' } = {}) {
  const k = kindOf(kind);
  if (!k || k === REPLY_KIND || SITE_KINDS.includes(k) || !toId) return null;
  // `words` (push step 2, 2026-12-11): the kind's words travel in the letter, so the server's push to a phone (webpush.py)
  // says them without a second copy of NOTIFY_KINDS. Shown on a lock screen only where that device chose it.
  return { kind: k.id, data: { from: String(fromId || ''), fromName: String(fromName || '').slice(0, 80), to: String(toId),
    toName: String(toName || '').slice(0, 80), words: k.words } };
}

// OK ON A QUESTION SAYS IT WAS SEEN (Mike, 2027-01-01: what is an answer for "if the person who asked ... doesn't see it"). It is no answer,
// so it is none of the kinds' own: the asker is told "Robin saw it". AGAINST, and said: somebody may not want it known that they looked.
// Leaving the question alone still tells nothing but that nobody answered.
export const SEEN_ANSWER = 'Saw it';
const isSeen = (n) => n.kind === REPLY_KIND.id && n.words === SEEN_ANSWER;

// "IN A FEW MINUTES" LEAVES A REMINDER (Mike, 2027-01-02: "maybe something stays up as a reminder until he clicks OK, and then maybe it
// shows on my screen too that like, hey, I'm waiting ... by the time the round finishes, you might have had 1,000 other thoughts and forgot").
//   WHO ANSWERED  a small line in the corner of every screen of theirs, with OK and no sound. It is on their own notifications row
//                 (`later`), so a reload or another dashboard still has it.
//   WHO ASKED     the answer itself stays, in the corner, as "Robin: In a few minutes. Still waiting." It is in their mailbox already.
// IT ENDS when whoever answered presses OK (the one who asked is told that), or answers a newer "come here" from the same person; each
// side's OK also clears its own. WITH NOBODY PRESSING ANYTHING both go by themselves after LATER_KEEP_MS, three hours from the answer.
// FOR shorter: a promise of "a few minutes" is stale by then. AGAINST, and it decides it: a long game is exactly when it is forgotten, and
// one small line costs little. Longer, and it would still be there the next morning about something long over.
export const LATER_KEEP_MS = 3 * 60 * 60 * 1000;
export const DONE_ANSWER = 'Pressed OK on the reminder';
const isDone = (n) => n.kind === REPLY_KIND.id && n.words === DONE_ANSWER;
/** Is `answer` to kind `id` one that leaves a reminder? PURE. */
export const leavesReminder = (id, answer) => !!answer && kindOf(id)?.later === answer;
/** Is letter `e` an answer that leaves whoever asked waiting ("In a few minutes")? PURE. */
const isWaits = (e) => e?.kind === REPLY_KIND.id && leavesReminder(e.data?.reKind, e.data?.answer);
/** How long letter `e` shows, for this person. PURE. */
const keepOf = (e, seen) => (isWaits(e) ? LATER_KEEP_MS : keepMsOf(kindOf(e?.kind), seen));
/** The reminders still up on a person's notifications row, oldest first: [{ id, kind, from, fromName, at }]. PURE. */
export const remindersOf = (seen, now) => (Array.isArray(seen?.later) ? seen.later : [])
  .filter((r) => r && Number(r.id) > 0 && kindOf(r.kind)?.later && now - r.at < LATER_KEEP_MS && r.at - now < LATER_KEEP_MS);
/** The row after answering `n` with `answer`: its reminder is there or not, and an older one for the same person and kind is over. PURE. */
export function reminderRow(seen, n, answer, now) {
  const later = remindersOf(seen, now).filter((r) => r.from !== n.from || r.kind !== n.kind);
  if (leavesReminder(n.kind, answer)) later.push({ id: Number(n.id), kind: n.kind, from: n.from, fromName: n.fromName || '', at: now });
  return { ...(seen || {}), later };
}
/** The row after OK on reminder `id`. PURE. */
export const reminderDone = (seen, id, now) => ({ ...(seen || {}), later: remindersOf(seen, now).filter((r) => r.id !== Number(id)) });
/** What the reminder says: "Sam is waiting: come here when you have a minute". PURE. */
export const reminderWords = (r) => `${r.fromName || 'Somebody'} is waiting: ${kindOf(r.kind).words}`;

/**
 * The reply to notification `n` (from `waiting`), with `answer` (one of its kind's answers): `{ kind: 'reply', data }`,
 * for the SENDER's mailbox. Null when there is nobody to send it back to, or the answer is not one of the kind's. PURE.
 */
export function replyLetter(n, answer, { fromId = '', fromName = '' } = {}) {
  const k = kindOf(n?.kind);
  if (!k || k === REPLY_KIND || !n.from || !(k.answers.includes(answer) || (answer === SEEN_ANSWER && k.answers.length) || (answer === DONE_ANSWER && k.later))) return null;
  return { kind: REPLY_KIND.id, data: { re: Number(n.id) || 0, reKind: k.id, answer: String(answer).slice(0, ANSWER_MAX),
    from: String(fromId || ''), fromName: String(fromName || '').slice(0, 80), to: n.from } };
}

const alwaysShown = (e) => e?.data?.login === 'other' && e.data.always === true;

const when = (e) => { const t = Date.parse(e?.created_at || ''); return Number.isFinite(t) ? t : NaN; };

/**
 * What is waiting for the person, oldest first: mailbox rows of a known kind, above `seen.upTo`, sent within keepMin of
 * `now`. Each `{ id, kind, from, fromName, sentAt, words }`. PURE.
 */
export function waiting(events, seen, now) {
  const upTo = Number(seen?.upTo) || 0;
  const done = seenIds(seen);
  const out = [];
  for (const e of Array.isArray(events) ? events : []) {
    const k = kindOf(e?.kind);
    if (!k) continue;
    const waits = isWaits(e);
    const keep = waits ? LATER_KEEP_MS : alwaysShown(e) ? Math.max(keepMsOf(k, seen), NOTIFY_DEFAULTS.keepMin * 60 * 1000) : keepMsOf(k, seen);
    const id = Number(e.id);
    if (!Number.isFinite(id) || id <= upTo || done.has(id)) continue;
    const t = when(e);
    if (!Number.isFinite(t) || now - t > keep || t - now > keep) continue;
    const isReply = k === REPLY_KIND;
    const words = wordsOf(k, e.data);
    if (!words) continue;
    // `other`: it came from another login (web/server/come_asks.py). `always`: from a parent or guardian this person's login
    // said yes to, so neither Do not disturb nor a very short wait hides it.
    const other = !isReply && e.data?.login === 'other';   // (an answer that comes back is told as any answer is)
    out.push({ ...(other ? { other } : {}), ...(other && e.data?.always === true ? { always: true } : {}), id, kind: k.id, from: String(e.data?.from || ''), fromName: String(e.data?.fromName || ''), sentAt: t,
      words, answers: [...k.answers], ...(k === TURN_KIND ? { gid: String(e.data?.gid || '') } : {}), ...(isReply ? { re: Number(e.data?.re) || 0, reKind: String(e.data?.reKind || '') } : {}), ...(waits ? { waits } : {}) });
  }
  // A newer answer from the same person about the same kind (the reminder's OK is one) is the end of the waiting.
  const over = (n) => n.waits && (events || []).some((e) => e?.kind === REPLY_KIND.id && Number(e.id) > n.id && String(e.data?.from || '') === n.from && e.data?.reKind === n.reKind);
  const newest = new Map(out.filter((n) => n.gid).sort((a, b) => a.id - b.id).map((n) => [n.gid, n.id]));
  return out.filter((n) => (!n.gid || newest.get(n.gid) === n.id) && !over(n)).sort((a, b) => a.id - b.id);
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
  const rows = (Array.isArray(events) ? events : []).filter((e) => Number(e?.id) > upTo).sort((a, b) => Number(a.id) - Number(b.id));
  // OK on "your turn" is OK on the older ones about the same game, which are not shown.
  const gid = rows.find((e) => Number(e.id) === n && e.kind === TURN_KIND.id)?.data?.gid;
  if (gid) rows.filter((e) => e.kind === TURN_KIND.id && e.data?.gid === gid && Number(e.id) < n).forEach((e) => ids.add(Number(e.id)));
  for (const e of rows) {
    const eid = Number(e.id);
    const t = when(e);
    const gone = !kindOf(e?.kind) || ids.has(eid) || (Number.isFinite(now) && Number.isFinite(t) && now - t > keepOf(e, seen));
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
export const noticeWords = (n) => isSeen(n) ? `${n.fromName || 'Somebody'} saw it` : isDone(n) ? `${n.fromName || 'Somebody'} pressed OK on the reminder` : n.waits ? `${n.fromName || 'Somebody'}: ${n.words}. Still waiting.` : `${n.fromName || 'Somebody'}${n.kind === ENDED_KIND.id ? '' : ':'} ${n.words}`;   // (an ended connection's words carry on from the name)
/** What is said out loud: "Robin asks: come here when you have a minute." / "Robin answers: On my way." /
 * an urgent kind: "Emergency from Robin: come now." PURE. */
export const spokenWords = (n) => {
  if (kindOf(n?.kind)?.urgent) return `Emergency from ${n.fromName || 'somebody'}: come now.`;
  if (isSeen(n) || isDone(n)) return `${noticeWords(n)}.`;
  const w = String(n.words || '').replace(/[.?!]+$/, '');
  const end = /\?$/.test(n.words || '') ? '?' : '.';
  return `${n.fromName || 'Somebody'} ${n.kind === REPLY_KIND.id ? 'answers' : 'asks'}: ${w}${end}`;
};

/** Held while the person's Do not disturb is on (the proposal: everything but emergency and calls holds). PURE. */
export const heldBy = (dndPhase) => dndPhase === 'on';

/**
 * Does kind `id` come through Do not disturb for this person? Their own choice on their notifications row
 * (`seen.through[id]`, the Notifications page) when they made one, else the kind's default (`through`). An ANSWER comes
 * through when the question it answers would have: "On my way" to an emergency reaches the sender whatever they set. PURE.
 */
export function comesThrough(id, seen, reKind = '') {
  const k = kindOf(id === REPLY_KIND.id ? reKind : id);
  if (!k || k === REPLY_KIND || SITE_KINDS.includes(k)) return false;
  const own = seen?.through?.[k.id];
  return typeof own === 'boolean' ? own : !!k.through;
}
/** Is notification `n` (from `waiting`) held now? PURE. */
export const heldNow = (n, dndPhase, seen) => heldBy(dndPhase) && !n?.always && !comesThrough(n?.kind, seen, n?.reKind);
/** The row after choosing whether kind `id` comes through (`on`). PURE. */
export const throughRow = (seen, id, on) => ({ ...(seen || {}), through: { ...(seen?.through || {}), [id]: !!on } });
/** Is kind `id` urgent (said through the urgent route, shown with weight)? An answer to one is not. PURE. */
export const isUrgent = (id) => !!kindOf(id)?.urgent;

// ---- WHILE IT WAS ON (step 4, 2026-12-01) ----------------------------------------------------------------------------
// A letter held by Do not disturb shows the moment it ends, if it is not too old by then (notify_host.js). One that
// went too old while it was held would otherwise never be seen at all: somebody asked, and nobody ever knew. So when Do
// not disturb ends, those are listed once, in one notice, by name and time ("While Do not disturb was on: Sam, 2:10 pm:
// come here when you have a minute"), with OK. Argued against the other way (start a held letter's clock when Do not
// disturb ends, so it shows as new): an hour-old "come here" read as new sends somebody to a room nobody needs them in
// any more (KEEP_MIN's own argument); a list says what happened without pretending it is happening now.

/** Letters sent at or after `since` (ms), not seen, and too old to show at `now`: what a summary lists. PURE. */
export function missedWhile(events, seen, since, now) {
  const from = Number(since);
  if (!Number.isFinite(from)) return [];
  const upTo = Number(seen?.upTo) || 0;
  const done = seenIds(seen);
  const out = [];
  for (const e of Array.isArray(events) ? events : []) {
    const k = kindOf(e?.kind);
    const id = Number(e?.id);
    const t = when(e);
    if (!k || !Number.isFinite(id) || id <= upTo || done.has(id) || !Number.isFinite(t)) continue;
    if (t < from || now - t <= keepOf(e, seen)) continue;   // before it began, or still fresh enough to show by itself
    const words = wordsOf(k, e.data);
    if (!words) continue;
    out.push({ id, kind: k.id, fromName: String(e.data?.fromName || ''), sentAt: t, words });
  }
  return out.sort((a, b) => a.id - b.id);
}

const clockAt = (t) => { try { return new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', ...hourOptions() }); } catch { return ''; } };
/** The summary's lines: ["Sam, 2:10 PM: come here when you have a minute", ...]. `at` formats a time (a seam). PURE. */
export const missedLines = (list, at = clockAt) => (list || []).map((n) => `${n.fromName || 'Somebody'}, ${at(n.sentAt)}: ${n.words}`);
/** What is said once: "While do not disturb was on, 2 messages came. They are on the screen." PURE. */
export const missedSpoken = (list) => {
  const n = (list || []).length;
  return n ? `While do not disturb was on, ${n === 1 ? 'a message' : `${n} messages`} came. ${n === 1 ? 'It is' : 'They are'} on the screen.` : '';
};

// ---- GROUPS (step 3, 2026-11-30; Mike named "notification groups") --------------------------------------------------
// A group is a named list of the account's own people ("Upstairs"); sending to it puts one letter in each person's own
// mailbox, so each answers for themselves. The list is the ACCOUNT's (the server's `/api/me/notify-groups`,
// notify_groups.py), so every screen on the login offers the same groups. Only people the account looks after can be on
// one: a card for somebody whose profile lives on another login is read by their own login's screens, not this card's,
// so a letter there would reach nobody (`reachable`). GROUPS_MAX and GROUP_NAME_MAX are the server's storage limits,
// mirrored so the page says so before a save is refused.
export const NOTIFY_GROUPS_KEY = 'notify-groups';
export const GROUPS_MAX = 40;
export const GROUP_NAME_MAX = 40;

/** People a letter can reach from this account: the ones it looks after (`home` not false), with an id. PURE. */
export const reachable = (people) => (Array.isArray(people) ? people : []).filter((p) => p && p.id && p.home !== false);

/**
 * Who "come here" can go to: them, and anybody with their own login who said this one may ask (`can_ask`, the server's word:
 * web/server/come_asks.py). THAT KIND ONLY, so `reachable` stays what every other letter, and every group, uses. PURE.
 */
export const canAsk = (p) => p?.home === false && (p.can_ask === true || p.come_theirs?.on === true);
export const comeReachable = (people) => (Array.isArray(people) ? people : []).filter((p) => p && p.id && (p.home !== false || canAsk(p)));

/** A group's name as the server keeps it: trimmed, inner spaces made one, at most GROUP_NAME_MAX; '' when empty. PURE. */
export const groupName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').split(/\s+/).filter(Boolean).join(' ').slice(0, GROUP_NAME_MAX);

/** A fresh group id (the server's shape: lowercase letters, digits, dashes). */
export const newGroupId = () => `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * The account's groups as a screen uses them: `[{ id, name, members: [{ id, name }] }]`, in the row's order, members in
 * the order the group lists them, anybody no longer reachable left out. PURE.
 */
export function groupsOf(row, people) {
  const byId = new Map(reachable(people).map((p) => [p.id, p]));
  return (Array.isArray(row?.groups) ? row.groups : []).filter((g) => g && g.id && groupName(g.name)).map((g) => ({
    id: String(g.id), name: groupName(g.name),
    members: (Array.isArray(g.people) ? g.people : []).filter((id, i, a) => byId.has(id) && a.indexOf(id) === i)
      .map((id) => ({ id, name: byId.get(id).name || '' })),
  }));
}

// Changes to the ROW ITSELF, not to the `groupsOf` view: the view leaves out anybody this screen does not know yet (added
// on another screen a moment ago), and saving the view would drop them. PURE; each returns a new row.
const rowGroups = (row) => (Array.isArray(row?.groups) ? row.groups.filter((g) => g && g.id) : []);
/** Add a group named `name` (no people yet). Unchanged when the name is empty or GROUPS_MAX are already kept. */
export function addGroup(row, name, id = newGroupId()) {
  const n = groupName(name);
  const gs = rowGroups(row);
  if (!n || gs.length >= GROUPS_MAX) return { groups: gs };
  return { groups: [...gs, { id, name: n, people: [] }] };
}
export const renameGroup = (row, id, name) => { const n = groupName(name);
  return { groups: rowGroups(row).map((g) => (g.id === id && n ? { ...g, name: n } : g)) }; };
export const removeGroup = (row, id) => ({ groups: rowGroups(row).filter((g) => g.id !== id) });
/** Put person `pid` on group `id` (`on`) or take them off. */
export const setMember = (row, id, pid, on) => ({ groups: rowGroups(row).map((g) => {
  if (g.id !== id) return g;
  const people = (Array.isArray(g.people) ? g.people : []).filter((x) => x !== pid);
  return { ...g, people: on ? [...people, pid] : people };
}) });
