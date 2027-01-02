// school_day.js — HOW MUCH OF TODAY'S LEARNING IS DONE, in minutes, whatever the learning was. Pure: no DOM, no network.
//
// Mike, 2026-12-30: "You want like a point to be like a minute ... so it's universal", and "I don't want it to be strictly based on the
// time spent ... I would rather count like a correct question for math for like a minute." And of Word Hands: "you would get like 100
// points in like one game ... that would be like more than a quarter of your school day."
//
// CHECKED FIRST: points.js already says a point is a minute, and the Focus timer, algebra, Word Forge and a lesson's transcript write
// `minutes` on what they pay. Word Hands, Trivia, the other word games and Did you know pay School points with no minutes, so the hours
// bar never saw them. Nothing let somebody mark time by hand except a whole task list that has no minutes in it.
//
// THE RATE IS READ, NEVER WRITTEN. What a game paid stays as it was paid; a rate says how many minutes one of its points counts for when
// the day is added up. So a rate can be changed at any time, and days already played follow it. AGAINST: last week's bar moves when a
// rate does. FOR: the first rates are guesses, and a wrong one should not be stuck in the record.
//
// HOW WELL IT WENT, WITH A CEILING FROM THE TIME (Mike, 2026-12-31: "I don't want to reward just spending time. I want to reward learning"). An entry says
// how well it went and how long was really played for it, and point_rates.js says what that is worth: up to a quarter more than the time, math up
// to twice. A setting takes the ceiling off. Entries from before 2026-12-31 do not say, so they count by the rate alone, as they did.
//
// WHAT COUNTS: School points only (an arcade game's are Play and never count), and never a chore, a quest's extra or a purchase.
//
// AT MOST AN HOUR A DAY OF EACH KIND (Mike, 2027-01-02: word games "maybe an hour per day of those ... not mandatory, but that's the max ... 60 per
// day per math games ... another even 60 per day of Did You Knows ... The history one could honestly be its own hour per day", and "any specific
// topic that was separate from history ... a separate hour"). So a day is some of each. Each kind's most is a setting.
//   It is counted HERE and the record is untouched: points past the hour are still points to spend. AGAINST: he may have meant those too. FOR: what
//   goes over the school day is points to spend everywhere else (point_rates.js), and it can be changed later without anybody losing any.
//   Trivia and Quiz mix were not named. They are a kind of their own, because a quiz is any subject.
//   Time marked by hand, the Focus timer and a lesson have no most: they are not games.
//   DAYS BEFORE LIMITS_FROM ARE AS THEY WERE: nobody knew of a limit then.
//
// MARKED TIME IS TAKEN AT SOMEBODY'S WORD. AGAINST: it can be made up. FOR: a book leaves no other trace; each one is in the Log with its
// time, for anybody who looks after the day to see; and a timer is there for whoever wants one (the Focus timer counts by itself).
// A mistake is taken back by an entry of the opposite amount (points.js `undoneIds`): the log keeps both.

import { SCHOOL_TYPE, dayKey, pointsEvents, pointsValue, undoneIds, undoTag } from './points.js';
import { WORD_GAMES } from './quest_goals.js';
import { GAMES, VIDEO_SOURCE, rateOf, worthOf } from './point_rates.js';
import { FACT_SOURCE, READ_TAG } from './fact_points.js';

export const MARK_SOURCE = 'marked';
export const MARK_TAG = 'marked';

// EACH STARTING RATE, ARGUED (minutes for one point), and each is a setting:
//   math    1     Mike's own: a right answer is about a minute.
//   facts   1     Mike's own: "give that a point".
//   words   1     what Word Forge has recorded since it was built. A word found or spelled is quicker than a math problem; AGAINST a
//                 lower rate: it would shrink hours already on the bar.
//   trivia  0.5   a question is answered in 10 to 20 seconds; half a minute pays for knowing it without making it the quickest day.
//   hands   1     a point there is a WORD set down, two or three a round of a couple of minutes. It was 0.25 for a day, by mistake: Mike's
//                 "100 points in 20 minutes" is the game's score, which never was what it paid.
export const RATE_STEPS = Object.freeze([0, 0.1, 0.25, 0.5, 1, 2]);
export const RATES = Object.freeze([
  { id: 'math', key: 'rateMath', label: 'Math', sources: ['algebra', 'simple_math'], rate: GAMES.algebra.worth },
  { id: 'words', key: 'rateWords', label: 'Word games', sources: [...WORD_GAMES, 'spelling'], rate: GAMES.wordforge.worth },
  { id: 'hands', key: 'rateHands', label: 'Word Hands', sources: ['word_hands'], rate: GAMES.word_hands.worth },
  { id: 'trivia', key: 'rateTrivia', label: 'Trivia', sources: ['trivia', 'quiz_mix'], rate: GAMES.trivia.worth },
  { id: 'facts', key: 'rateFacts', label: 'Did you know', sources: ['didyouknow'], rate: 1 },
].map(Object.freeze));
// The kinds, in the order the settings show them. `rates`: which rows above are in it.
export const KINDS = Object.freeze([
  { id: 'words', key: 'mostWords', label: 'Word games', rates: ['words', 'hands'] },
  { id: 'math', key: 'mostMath', label: 'Math games', rates: ['math'] },
  { id: 'facts', key: 'mostFacts', label: 'Did you know', rates: ['facts'] },
  { id: 'history', key: 'mostHistory', label: 'History', rates: [] },
  { id: 'topic', key: 'mostTopic', label: 'Following a science topic', rates: [] },
  { id: 'trivia', key: 'mostTrivia', label: 'Trivia and quizzes', rates: ['trivia'] },
  { id: 'video', key: 'mostVideo', label: 'Learning videos', rates: [] },      // the ones that count themselves (video_learning.js); marked by hand, one has no most
].map(Object.freeze));
export const MOST_DEFAULT = 60;
export const MOST_STEPS = Object.freeze([15, 30, 45, 60, 90, 120, 0]);      // 0: no limit
export const LIMITS_FROM = '2027-01-03';      // the first whole day after they were asked for
/** Which kind an entry is, or null for one with no limit. What was read says so itself (fact_points.js). PURE. */
export function kindOfEntry(d = {}) {
  const read = d.source === FACT_SOURCE && (d.tags || []).find((t) => String(t).startsWith(READ_TAG));
  const said = read && KINDS.find((k) => k.id === read.slice(READ_TAG.length));
  const group = RATES.find((r) => r.sources.includes(d.source));
  if (d.source === VIDEO_SOURCE) return KINDS.find((k) => k.id === 'video');
  return said || (group && KINDS.find((k) => k.rates.includes(group.id))) || null;
}
const OTHER_NAMES = Object.freeze({ sprint: 'Focus timer', lessons: 'Lessons', [MARK_SOURCE]: 'Marked' });

// Data, like the task list: a saved `learning` list of names replaces it.
export const DEFAULT_LEARNING = Object.freeze(['Reading', 'Learning video', 'Class or course', 'Writing', 'Project', 'Something else']);
// From one short chapter to an hour. Longer is marked twice, so one slip of a finger is an hour at most.
export const MARK_MINUTES = Object.freeze([5, 10, 15, 20, 30, 45, 60]);

const rateWords = (r) => (r === 0 ? 'Do not count them' : r >= 1 ? `1 point is ${r} ${r === 1 ? 'minute' : 'minutes'}` : `${Math.round(1 / r)} points are 1 minute`);
export const DAY_HOURS = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8]);
export const DAY_SETTINGS = [
  { key: 'schoolDay', label: 'School day: show how much is done today', kind: 'toggle', default: true, level: 'essential', onLabel: 'Yes', offLabel: 'No' },
  { key: 'hoursPerDay', label: 'School day: hours of learning in a day', kind: 'choice', default: 4, level: 'essential',
    options: DAY_HOURS.map((n) => ({ value: n, label: `${n} ${n === 1 ? 'hour' : 'hours'}` })) },
  ...KINDS.map((k) => ({ key: k.key, label: `School day: the most ${k.label} counts for in a day`, kind: 'choice', default: MOST_DEFAULT, level: 'standard',
    options: MOST_STEPS.map((n) => ({ value: n, label: n ? sayMinutes(n) : 'No limit' })),
    ...(k.id === 'words' ? { note: 'It is a limit, not a goal. Points past it can still be spent.' } : {}) })),
  { key: 'heldToTime', label: 'School day: hold a game to about the time it was played', kind: 'toggle', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No',
    note: 'Right answers decide how much counts. With this on, a game can count for up to a quarter more than the time it was played, and math for up to twice.' },
  ...RATES.map((r) => ({ key: r.key, label: `School day: what ${r.label} points count for`, kind: 'choice', default: r.rate, level: 'standard',
    options: RATE_STEPS.map((v) => ({ value: v, label: rateWords(v) })) })),
];

/** The settings in force, from the panel's saved row. PURE. */
export function dayConfig(s = {}) {
  const num = (v, d) => (v != null && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);
  const hours = num(s?.hoursPerDay, 4);
  const learning = (Array.isArray(s?.learning) ? s.learning : []).map((x) => String(x ?? '').trim()).filter(Boolean);
  return { show: s?.schoolDay !== false, held: s?.heldToTime !== false, hours: hours > 0 ? hours : 4, learning: learning.length ? learning : [...DEFAULT_LEARNING],
    most: Object.fromEntries(KINDS.map((k) => [k.id, num(s?.[k.key], MOST_DEFAULT)])),
    rates: Object.fromEntries(RATES.map((r) => [r.id, num(s?.[r.key], r.rate)])) };
}

/** How many minutes of learning one entry counts for. PURE. */
export function creditOf(ev, { rates, held } = dayConfig()) {
  const d = ev?.data || {};
  const value = d.own != null ? Number(d.own) * (Number(d.mult) > 0 ? Number(d.mult) : 1) : pointsValue(ev);
  const group = RATES.find((r) => r.sources.includes(d.source));
  // (Trivia wrote its points as Bonus until 2026-12-31, so they never reached the day. They were for right answers like the rest.)
  if (!(value > 0) || !(d.type === SCHOOL_TYPE || (group && d.type === 'Bonus'))) return 0;
  if (group) return worthOf({ of: Number(d.of) || value, well: d.well ?? 1, minutes: held && d.played != null ? Number(d.played) : null }, { worth: rates[group.id] * (Number(d.slower) > 1 ? Number(d.slower) : 1), most: rateOf(d.source).most }).minutes;
  const m = Number(d.minutes);
  return Number.isFinite(m) && m > 0 ? m : 0;
}

/** Each entry that counts, in order, with what it counts for after its kind's most for that day: [{ e, kind, minutes, full }]. PURE. */
function counted(events, cfg, wanted) {
  const all = pointsEvents(events), gone = undoneIds(all), sums = new Map(), out = [];
  for (const e of all) {
    if (gone.has(e.id) || !wanted(e)) continue;
    const m = creditOf(e, cfg);
    if (!(m > 0)) continue;
    const kind = kindOfEntry(e.data), day = dayKey(e.created_at), most = kind && day >= LIMITS_FROM ? Number(cfg.most?.[kind.id]) || Infinity : Infinity;
    const key = `${day} ${kind?.id}`, before = sums.get(key) || 0;
    sums.set(key, before + m);
    out.push({ e, kind, minutes: Math.max(0, Math.min(m, most - before)), full: before + m >= most });
  }
  return out;
}
/** Minutes of learning since `sinceMs`, by the same rule as the day's. PURE. */
export function minutesSince(events, cfg, sinceMs) {
  return counted(events, cfg, (e) => new Date(e.created_at).getTime() >= sinceMs).reduce((n, c) => n + c.minutes, 0);
}

const nameFor = (d) => (d.source === MARK_SOURCE ? d.subject || d.note : RATES.find((r) => r.sources.includes(d.source))?.label) || OTHER_NAMES[d.source] || d.source;
/** One day: { minutes, need, left, share (0 to 1), parts: [{ name, minutes, full (that is the most for a day) }] most first, marked: [{ id, what, minutes, at }] newest first }. PURE. */
export function schoolDay(events, cfg, day) {
  const parts = new Map(), marked = [];
  let minutes = 0;
  for (const { e, kind, minutes: m, full } of counted(events, cfg, (x) => dayKey(x.created_at) === day)) {
    minutes += m;
    const name = kind?.label || nameFor(e.data);
    parts.set(name, { minutes: (parts.get(name)?.minutes || 0) + m, full });
    if (e.data.source === MARK_SOURCE && e.id != null) marked.unshift({ id: e.id, what: name, minutes: m, at: e.created_at });
  }
  const need = Math.round(cfg.hours * 60);
  return { minutes, need, left: Math.max(0, need - minutes), share: Math.min(1, minutes / need),
    parts: [...parts].map(([name, p]) => ({ name, minutes: p.minutes, ...(p.full ? { full: true } : {}) })).sort((a, b) => b.minutes - a.minutes), marked };
}

/** The last time marked by hand, on any day: { what, minutes } or null. Offered again, so the usual half hour of reading is one press. PURE. */
export function lastMarked(events) {
  const all = pointsEvents(events), gone = undoneIds(all);
  const e = all.filter((x) => x.data?.source === MARK_SOURCE && Number(x.data.minutes) > 0 && x.created_at && !gone.has(x.id)).at(-1);
  return e ? { what: nameFor(e.data), minutes: Number(e.data.minutes) } : null;
}

/** What the ledger is given for time marked by hand, and to take one back. A minute is a point. */
export const markAward = (what, minutes) => ({ amount: minutes, type: SCHOOL_TYPE, minutes, subject: what, source: MARK_SOURCE, tags: [MARK_TAG], note: what });
export const unmarkAward = (m) => ({ amount: -m.minutes, type: SCHOOL_TYPE, source: MARK_SOURCE, tags: [MARK_TAG, undoTag(m.id)], note: `Taken back: ${m.what}` });

/** "45 minutes", "1 hour 5 minutes". Whole minutes, rounded down: it never says more is done than is. */
export function sayMinutes(n) {
  const all = Math.max(0, Math.floor(Number(n) || 0)), h = Math.floor(all / 60), m = all % 60;
  const w = (v, s) => `${v} ${s}${v === 1 ? '' : 's'}`;
  return h ? `${w(h, 'hour')}${m ? ` ${w(m, 'minute')}` : ''}` : w(m, 'minute');
}
