// points.js — the POINTS LEDGER: the one place a "you earned N points" fact lives.
//
// A whole curriculum can be run as one points game: a finished sprint, a correct answer
// in a learning game, a chore, a photo tagged for somebody — all of them award points,
// and a dashboard shows the totals. That only works if every source speaks ONE language
// into ONE record. This file is that language.
//
// TWO SEAMS, DELIBERATELY DIFFERENT:
//
//   1. THE RECORD (durable)  — a PROFILE-SCOPED append-only stream named `points`.
//      Reached with ctx.makeEvents('points'), which every module already has on its
//      ctx. Per-instance handles (ctx.events) are keyed to ONE module instance, so a
//      game's points would be invisible to a dashboard instance; a well-known shared
//      stream key fixes that with no server change (the API's stream key is just a
//      string). Append-only means points can never be silently edited away.
//
//   2. THE NUDGE (live)      — the bus topic `points/award`. A mounted dashboard can
//      react the instant points are earned instead of waiting for its next poll.
//
// THE RULE THAT KEEPS THEM HONEST: **only the SOURCE appends.** A consumer that both
// listened on the bus and appended would double-count. Consumers read the stream for
// truth and listen on the bus for immediacy. `award()` below does both halves once.
//
// EVENT SHAPE — kind `points`, data:
//   { amount, mult, type, source, tags, note, minutes?, latencyMs? }
//     amount  base points (the "atom" ~= one small win ~= ~1 minute of focused work).
//             NEGATIVE is legal and meaningful: a penalty, or spending points on a reward.
//     mult    multiplier (1 default; 1.5 stretch hours; 2 alongside family/for-Mom)
//     type    the ledger's category — see TYPES below. Mirrors the "Type" column of the
//             points-tracker spreadsheet this model came from, so the two stay portable.
//     source  who awarded them ('sprint', 'quests', 'wordforge', …) — totals group by it
//     tags    free labels (subject, quest, task)
//     note    human note (the sprint's task label, the reward bought)
//     own     optional — a game's own score for this, when `amount` is what that was worth in the pool (point_rates.js, 2026-12-31)
//     well    optional — how well it went, 0 to 1, when not as well as it could; `of`: the game's own points had it (point_rates.js)
//     played  optional — the minutes really played for it, to a hundredth; with `own`. Entries from before have neither, and count as they did
//     slower  optional — how many times slower than usual this person plays this game, when they do (point_rates.js `slowerOf`)
//     great   optional — how many of the last answers were right the first time, 0 to 1, when it paid more for it (point_rates.js `greatOf`)
//     full    optional — what `amount` would have been without the day's taper (point_rates.js `tapered`), when that took some off
//     inside  optional — points of the INSIDE kind that came with it (2027-01-02, below). `amount` is not that kind and does not include it
//     minutes optional — focused MINUTES this event represents. Only school-time events
//             carry it, and it is what the weekly hours engine counts (see below).
//     latencyMs optional — MIKE_CHANGE_LIST.md §0a item 6, quests fifth and last. Most
//             awards have no real stimulus to time (tapping a task you already finished is
//             self-initiated, like sprint's phase advances — see sprint.js's own header on
//             why THAT module doesn't time it either). The one place quests.js shows something
//             and times the response is confirm-to-buy: the reward store's two-tap purchase
//             (see quests.js's `buy()`) shows "tap again to confirm" and the second tap answers it,
//             which is a real shown-then-answered gap the same shape as call's ring-to-answer.
//             Only that caller ever sets it. Never fabricated as 0 or null when absent — the
//             same rule as every other latency field in this codebase.
//   The server stamps `id` and `created_at`; the client clock is never the record.
//
// EARNING vs SPENDING. One stream carries both, separated by `type`: a `Reward` event is
// a purchase (stored NEGATIVE), everything else is earning. So balance is just the sum of
// the whole log, while "earned" and "spent" stay separately reportable — the same split
// the spreadsheet model draws between its Daily Log and its purchases list.
//
// *** 2026-09-28: THERE IS NO LONGER ONE BALANCE — THERE ARE CURRENCIES, AND THE ONE ABOVE IS
// NOW THE TOTAL. *** Kept rather than deleted, because it is still true of `sumPoints` and it
// is the reasoning the currencies were built on. Register 262-263, Mike: *"play and school
// points would be like two different currencies. That would go together into total points.
// You can trade school points for play points, but not the other way around."* So:
//   - A CURRENCY is a row of DATA (`DEFAULT_CURRENCIES` below): id, name, icon, and which
//     earning TYPES feed it. School and Play are just the first two rows; games may get their
//     own later ("more of an economy"). The names are placeholders; the ids are the keys.
//   - Each currency's balance is DERIVED from the same log — earnings of the types that feed
//     it, minus the spends that name it (`currency` on a Reward event), plus/minus exchanges.
//     Nothing about an award call changed: the currency comes from the event's `type`.
//   - The TOTAL is the sum of the currencies, and `sumPoints` still returns it, so every
//     existing caller keeps its meaning.
//   - An EXCHANGE (`type: 'Exchange'`) is ONE event that debits `from` by `amount` and credits
//     `to` by `amount x rate`. It is neither earning nor spending; its only effect on the total
//     is `amount x (rate - 1)` — nothing at the default 1:1. Which directions exist, and at what
//     rate, is DATA too (`DEFAULT_EXCHANGES`); a direction with no row is not allowed.
//   - "Earned" and "spent" keep their old meaning and leave exchanges out, so
//     total = earned - spent + (the net of any exchanges).
//
// *** 2027-01-02: THE TWO ARE OUTSIDE AND INSIDE POINTS, AND THEY DO NOT ADD UP TO ONE NUMBER ANY MORE. *** Mike: "real world points, you know, that he
// can spend on maybe exterior points because they work outside of the Nimrod system, and then interior points being points that you can use for unlocks
// and things". So `school` is now called Outside (chores, learning, reading: it buys rewards) and `play` is called Inside (it buys unlocks). THE IDS ARE
// THE SAME, so everything earned before is where it was and worth what it was.
//   - One entry from a learning game pays both: `amount` outside and `inside` inside. AGAINST two entries: every count of answers, quests and pace would
//     see two. So `sumPoints`, and everything else that reads `pointsValue`, counts what was EARNED once, and leaves `inside` out.
//   - WHAT WAS EARNED BEFORE THAT DAY COUNTS AS BOTH. Until then the scoreboard and the unlocks counted every point, so leaving the old ones out of
//     Inside would have made a number smaller and locked things again. An entry written since always says what came inside, 0 as well, so ONE
//     THAT SAYS NOTHING IS AN OLD ONE, and whatever it did to the outside points (earned, spent, traded) it did to the inside ones too. AGAINST a date:
//     the oldest entries reach a browser added up, with no day on them (db.py `points_rollup`, which keeps the two sorts apart).
//   - THE ALL-TIME TOTAL (`allTimeByCurrency`): "when they subtract points for whatever, there should also be an all-time". Nothing bought, traded or taken
//     off for a penalty lowers it. Only an entry that was a mistake, and was taken back, does.
//
// A POINT IS A MINUTE OF SUBJECT CREDIT. This is the rule the whole economy turns on, and
// it is about understanding rather than seat time: **games do not pay for time spent.**
// They pay for correct answers, and each point earned also discharges one minute of that
// SUBJECT's required time. Someone who understands quickly finishes their hours quickly;
// someone who stares at a wall for an hour earns nothing from it.
//
// So an event can carry BOTH a currency value and `minutes` of subject credit, and for a
// game those are the same number. A sprint is the other shape: it pays for focused time
// at ~1 point per minute, and records those minutes.
//
// SCHOOL TIME IS STILL NOT PAID TWICE. The weekly banding (x1.5 stretch / x2 overtime) is
// a TOP-UP on the stretch/overtime portion only — it must never re-pay the base.
//
// THE WHOLE LOG COUNTS, THOUGH A LIST READ IS CAPPED (the server returns the newest 500, whatever `limit` asks; found
// 2026-11-08: past that the oldest points dropped out of every balance, silently). When the server says there are more than
// it sent, the ledger asks once for the rest ADDED UP (db.py `points_rollup`) and keeps every event it has seen since, so a
// window that slides loses nothing. The groups read as events with no id or date, oldest, and every sum below works on them
// unchanged; never a client cache of the total (a cached total can drift from an immutable log; a derived one can't).
// A DAILY OR WEEKLY FIGURE ONLY SEES EVENTS, NOT GROUPS (a group has no date). "WAS THIS ALREADY PAID" SEES BOTH (2026-11-12): a
// group keeps every tag its events carried, so a tour step, a video's quiz or a review paid long ago is not paid again.

import { takePlayed, whenPlayed } from './play_clock.js';
import { greatOf, isGamePay, isReading, rateOf, slowerOf, taperKey, tapered, worthOf } from './point_rates.js';

// The ledger's categories. The first four mirror the points-tracker spreadsheet's "Type"
// column; `School` is focused school time (carries `minutes`); `Reward` is a purchase.
// `Play` (added 2026-09-28, Mike -- register 250/257: "Arcade only... points from playing a
// game shouldn't go towards screen time or anything like that") is arcade-style play only
// (Comet, balloons, pond, press games) -- Word Forge, Trivia and algebra keep paying School,
// because those pay for correct answers against the curriculum this ledger is built on.
// "Play" is a working name from the register, not a spreadsheet column; say so if it should
// change. WHAT PLAY CANNOT DO IS NOT ENFORCED HERE: a per-user setting for which classes may
// buy which rewards (register 250 §2) is separate, not-yet-built work in the reward store
// (quests.js) -- this file only makes the category exist and stops it defaulting to Bonus.
// 2026-09-28, later the same day: WHAT PLAY CANNOT BUY IS NOW ENFORCED — by currencies (below)
// and each reward's `accepts` list in quests.js, not by a check on types.
// `Exchange` (added the same day) is a School -> Play trade; only `exchange()` writes it.
export const TYPES = ['Obligatory', 'Bonus', 'Idea', 'Penalty', 'School', 'Reward', 'Play', 'Exchange'];
export const REWARD_TYPE = 'Reward';
export const SCHOOL_TYPE = 'School';
export const EXCHANGE_TYPE = 'Exchange';

// ---------- currencies (register 262-263): DATA, not two hard-coded names ----------
//
// WHY THIS LIVES HERE AND NOT IN A currencies.js: a balance per currency has to understand
// every event shape this file defines — a Reward spend, an Exchange, the fallbacks for types it
// does not know — and `pointsValue` has to know what an Exchange is worth to the total. Split
// out, the two files would each need the other's rules. One file is the ledger's language.
//
// `icon` was null until design delivered: Mike, *"The different currencies should probably have
// different icons. We'll have to go to design for this."* The slot existed so the design could land
// as data, and on 2026-09-29 it did — Claude Design's two coins (a book on a shield for School, a
// star for Play), in `web/client/design-assets/points/`, credited in ATTRIBUTIONS.md. An ABSOLUTE
// path, like `/packs/…`, so a module on any page reaches it. A custom currency may still carry a
// glyph or null; quests.js draws whichever it gets.
// `name` was a placeholder too (*"We'll probably need different names than play and school"*), and since 2027-01-02 is Mike's outside and inside;
// `id` is what the record is keyed by and should not change when the name does.
export const DEFAULT_CURRENCIES = [
  { id: 'school', name: 'Outside', icon: '/design-assets/points/school.svg', say: 'for real things',
    feeds: ['Obligatory', 'Bonus', 'Idea', 'Penalty', 'School'] },
  { id: 'play', name: 'Inside', icon: '/design-assets/points/play.svg', say: 'for things on the site', feeds: ['Play'] },
];

// Which trades are allowed, and at what rate: `to` receives `amount x rate`. A direction with
// no row is NOT allowed — so Play -> School is refused by the absence of a row, which is the
// rule Mike gave ("not the other way around"), and a later game currency is refused until
// somebody writes it a row. The 1:1 rate is a default; quests.js exposes it as a setting.
export const DEFAULT_EXCHANGES = [{ from: 'school', to: 'play', rate: 1 }];

// THE HOME CURRENCY — where anything the data cannot place lands. School, argued: (1) every
// event recorded before 2026-09-28 fed School, because Play did not exist; (2) `award()` already
// turns an unknown type into `Bonus`, which feeds School, so the read side and the write side
// agree; (3) the alternative — a point that belongs to no currency — would make the total and
// the sum of the currencies disagree, which is the one thing Mike's "go together into total
// points" rules out. The cost, stated: a type written by some future client this code does not
// know would be spendable as School. Revisable; it is a default, not a rule. A custom currency
// list without a `school` row uses its FIRST row instead.
export const HOME_CURRENCY = 'school';
/** The currency `inside` goes to. */
export const INSIDE_CURRENCY = 'play';

const currencyList = (currencies) =>
  (Array.isArray(currencies) && currencies.length ? currencies : DEFAULT_CURRENCIES);

function homeCurrencyId(currencies) {
  const list = currencyList(currencies);
  return list.some((c) => c.id === HOME_CURRENCY) ? HOME_CURRENCY : list[0].id;
}

// A currency id as the data knows it; anything else (absent, deleted, misspelled) is the home.
function resolveCurrencyId(id, currencies) {
  const list = currencyList(currencies);
  return list.some((c) => c.id === id) ? id : homeCurrencyId(list);
}

// The parts of a well-formed Exchange event, or null. Malformed exchanges count for NOTHING —
// not in any balance and not in the total — rather than being guessed at.
export function exchangeParts(ev) {
  const d = (ev && ev.data) || {};
  if (d.type !== EXCHANGE_TYPE) return null;
  const amount = Number(d.amount);
  const rate = Number(d.rate);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (!Number.isFinite(rate) || rate <= 0) return null;
  if (typeof d.from !== 'string' || !d.from || typeof d.to !== 'string' || !d.to) return null;
  return { from: d.from, to: d.to, amount, rate };
}

/**
 * Which currency one event belongs to.
 *   - an earning event: the currency its `type` feeds (unknown or missing type -> home)
 *   - a Reward (spend): the `currency` it records. *** A LEGACY SPEND — one written before
 *     2026-09-28, with no `currency` field — COUNTS AGAINST SCHOOL (the home currency), because
 *     every point earned before today's `Play` type fed School, so School is what it spent. ***
 *   - an Exchange: null — it moves points BETWEEN two currencies; see `balancesByCurrency`.
 */
export function currencyOf(ev, currencies = DEFAULT_CURRENCIES) {
  const list = currencyList(currencies);
  const d = (ev && ev.data) || {};
  if (d.type === EXCHANGE_TYPE) return null;
  if (d.type === REWARD_TYPE) return resolveCurrencyId(d.currency, list);
  const hit = list.find((c) => Array.isArray(c.feeds) && c.feeds.includes(d.type));
  return hit ? hit.id : homeCurrencyId(list);
}

// { currencyId -> balance } over the whole log. Every currency in the data is present, at 0 if
// nothing touched it. The values sum to `sumPoints(events)`, every `inside`, and what is old and so counts as both; the tests hold it to that.
export function balancesByCurrency(events, currencies = DEFAULT_CURRENCIES) {
  const list = currencyList(currencies);
  const out = {};
  for (const c of list) out[c.id] = 0;
  let old = 0;
  for (const e of pointsEvents(events)) {
    const d = e.data || {}, both = INSIDE_CURRENCY in out && saysNoInside(e);
    if (d.type === EXCHANGE_TYPE) {
      const x = exchangeParts(e);
      if (!x) continue;
      const from = resolveCurrencyId(x.from, list), to = resolveCurrencyId(x.to, list);
      out[from] -= x.amount;
      out[to] += x.amount * x.rate;
      if (both && from !== INSIDE_CURRENCY) old -= x.amount;
      if (both && to !== INSIDE_CURRENCY) old += x.amount * x.rate;
      continue;
    }
    const id = currencyOf(e, list), v = pointsValue(e);
    out[id] += v;
    if (both && id !== INSIDE_CURRENCY) old += v;
    if (INSIDE_CURRENCY in out) out[INSIDE_CURRENCY] += insideValue(e);
  }
  if (old > 0) out[INSIDE_CURRENCY] += old;      // below zero it took nothing from an unlock before, and does not now
  return out;
}

/** An entry from before 2027-01-02, which counts as both kinds (above). PURE. */
export const saysNoInside = (ev) => ev?.data?.inside == null;

/** What came with an entry as inside points, beside its `amount`. PURE. */
export function insideValue(ev) {
  const d = ev?.data || {}, n = Number(d.inside), m = Number(d.mult);
  return n > 0 && Number.isFinite(n) ? n * (m > 0 && Number.isFinite(m) ? m : 1) : 0;
}

/** { currencyId -> everything ever earned }: spending, trading and penalties do not lower it. An entry taken back does. PURE. */
export function allTimeByCurrency(events, currencies = DEFAULT_CURRENCIES) {
  const list = currencyList(currencies), out = Object.fromEntries(list.map((c) => [c.id, 0]));
  for (const e of pointsEvents(events)) {
    const d = e.data || {}, v = pointsValue(e);
    if (d.type === EXCHANGE_TYPE || d.type === REWARD_TYPE) continue;
    if (v > 0 || (Array.isArray(d.tags) && d.tags.some((t) => UNDO.test(t)))) {
      const id = currencyOf(e, list);
      out[id] += v;
      if (INSIDE_CURRENCY in out && id !== INSIDE_CURRENCY && saysNoInside(e)) out[INSIDE_CURRENCY] += v;
    }
    if (INSIDE_CURRENCY in out) out[INSIDE_CURRENCY] += insideValue(e);
  }
  return out;
}

// The total across currencies ("go together into total points").
export function totalOfBalances(balances) {
  return Object.values(balances || {}).reduce((n, v) => n + (Number(v) || 0), 0);
}

// The exchange row for from -> to, or null when that direction is not allowed.
export function findExchange(from, to, exchanges = DEFAULT_EXCHANGES) {
  if (!from || !to || from === to) return null;
  const hit = (Array.isArray(exchanges) ? exchanges : [])
    .find((x) => x && x.from === from && x.to === to && Number(x.rate) > 0);
  return hit ? { from, to, rate: Number(hit.rate) } : null;
}

/**
 * Would this exchange be allowed right now? Pure, so a module can EXPLAIN a refusal rather
 * than only suffer one. `{ ok, reason, rate, gets, have }`, reason one of:
 *   'not-allowed'  no row for that direction (Play -> School, by default)
 *   'bad-amount'   zero, negative, or not a number
 *   'short'        more than the `from` balance (checked against the TRUE balance)
 */
export function checkExchange({ from, to, amount } = {}, events = [],
                              { currencies = DEFAULT_CURRENCIES, exchanges = DEFAULT_EXCHANGES } = {}) {
  const row = findExchange(from, to, exchanges);
  const n = Number(amount);
  const have = balancesByCurrency(events, currencies)[from];
  if (!row) return { ok: false, reason: 'not-allowed', have };
  if (!Number.isFinite(n) || n <= 0) return { ok: false, reason: 'bad-amount', have, rate: row.rate };
  if (!(Number(have) >= n)) return { ok: false, reason: 'short', have: Number(have) || 0, rate: row.rate };
  return { ok: true, reason: null, rate: row.rate, gets: n * row.rate, have };
}

// ---------- paying from more than one currency, in order (the Nimrod Game, 2026-10-03) ----------
//
// Mike: *"Learning just adds a second type of points. In game mode all the points would just be the game
// points."* So with learning off, an unlock (unlocks.js) is paid from EVERY currency: the game's own (Play)
// first, then School for whatever is left. That is a spend that can touch two balances, and this is the one
// place that decides how. Pure, so a module can show the price against what it would draw before anybody
// presses anything.
//
// RULES, each argued:
//   * IN THE ORDER GIVEN. The caller decides (unlocks.js: Play first), because which currency a person would
//     rather keep is about what the purchase is, not about the ledger.
//   * A BALANCE BELOW ZERO GIVES NOTHING. A debt in one currency must never be "paid" by spending it deeper.
//   * ALL OR NOTHING. Short of the whole amount, nothing is drawn: half an unlock is not a thing.
//   * EXACT, NOT ROUNDED. Fractional points are real (pointsValue's header); the parts carry them as they are.
/** `{ ok, parts: [{ currency, amount }], have, short }` — what paying `amount` from `order` would draw. */
export function planSpend(amount, balances = {}, order = []) {
  const n = Number(amount);
  const list = (Array.isArray(order) ? order : []).filter((c, i, a) => c && a.indexOf(c) === i);
  const avail = (c) => Math.max(0, Number(balances && balances[c]) || 0);
  const have = list.reduce((s, c) => s + avail(c), 0);
  if (!Number.isFinite(n) || n <= 0 || have < n) {
    return { ok: false, parts: [], have, short: Number.isFinite(n) && n > 0 ? n - have : 0 };
  }
  const parts = [];
  let left = n;
  for (const c of list) {
    if (left <= 0) break;
    const take = Math.min(avail(c), left);
    if (take > 0) { parts.push({ currency: c, amount: take }); left -= take; }
  }
  return { ok: true, parts, have, short: 0 };
}

// ---------- inflation (row 2.40): PRICES rise over time, POINTS never shrink ----------
//
// Mike, 2026-09-30: *"inflation as an option to the overall game."* OFF by default, and when it is
// on it does exactly one thing: a reward's PRICE in the store goes up by a rate per period. It is a
// lesson about money - what a point buys changes, so saving has a cost as well as a reward.
//
// *** IT NEVER TOUCHES A POINT ALREADY EARNED. *** Row 2.20's rule: nothing may take away earned
// School points without the person choosing it. So inflation is a function of (base price, rate,
// periods elapsed) that the STORE reads, and nothing here writes to the ledger. The alternative -
// shrinking balances each month - is the same arithmetic for the learner and a very different
// thing to do to them: it would be the ledger taking points away on a timer.
//
// *** WHOLE PERIODS, NOT A CREEP. *** Prices change on a date (a calendar month, week or year after
// inflation was turned on), the way a shop reprices, so there is a before and an after to point at:
// "was 10, now 11". A price that crept every second would have no "was".
//
// *** ROUNDING, ARGUED. *** The exact price compounds (base x (1 + rate)^periods) and is rounded to
// the NEAREST whole point only when shown or charged. The two alternatives both lie:
//   - rounding each period and compounding on the rounded price: at 2% a 10-point reward rounds
//     back to 10 every month and NEVER rises (or, rounding up, rises 10% a month, five times the
//     rate that was set);
//   - rounding up the final price: a 10-point reward jumps to 11 in month one - a 10% rise for a
//     2% setting - which teaches the wrong number.
// Nearest keeps every price within half a point of the true one, and a small price moves when the
// true price has really moved by half a point (10 -> 11 in month three at 2%), which is itself the
// lesson: small prices move in steps. Never below the base price: inflation only rises.
export const INFLATION_PERIODS = ['week', 'month', 'year'];
export const INFLATION_DEFAULTS = Object.freeze({
  on: false,
  // 2% a month: the example the request gave. Real inflation is nearer 2-3% a YEAR [training
  // knowledge], which a learner would take years to notice; a month makes it visible in a season.
  // Both are one setting apart.
  ratePct: 2,
  period: 'month',
});

// A local calendar step from `ms`: `n` weeks, months or years. A month from 31 January is the last
// day of February, not 3 March.
export function addPeriods(ms, n, period = 'month') {
  const d = new Date(ms);
  if (period === 'week') { d.setDate(d.getDate() + 7 * n); return d.getTime(); }
  const months = period === 'year' ? 12 * n : n;
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d.getTime();
}

// How many WHOLE periods have passed from `sinceMs` to `nowMs` (0 before the first one ends, and 0
// for a clock that runs backwards - a clock error must never raise a price).
export function periodsBetween(sinceMs, nowMs, period = 'month') {
  const s = Number(sinceMs); const t = Number(nowMs);
  if (!Number.isFinite(s) || !Number.isFinite(t) || t <= s) return 0;
  if (period === 'week') {
    let n = Math.floor((t - s) / (7 * 86400000)) + 1;
    while (n > 0 && addPeriods(s, n, 'week') > t) n -= 1;
    return n;
  }
  const a = new Date(s); const b = new Date(t);
  let n = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (period === 'year') n = Math.floor(n / 12);
  n += 1;
  while (n > 0 && addPeriods(s, n, period) > t) n -= 1;
  return Math.max(0, n);
}

// The inflation settings as numbers this file can trust. Anything unusable is "off".
export function inflationConfig({ on, ratePct, period, sinceMs } = {}) {
  const r = Number(ratePct);
  const since = Number(sinceMs);
  return {
    on: on === true && Number.isFinite(since),
    ratePct: Number.isFinite(r) && r > 0 ? r : INFLATION_DEFAULTS.ratePct,
    period: INFLATION_PERIODS.includes(period) ? period : INFLATION_DEFAULTS.period,
    sinceMs: Number.isFinite(since) ? since : null,
  };
}

const priceAfter = (base, ratePct, n) => {
  const b = Number(base);
  if (!Number.isFinite(b) || b <= 0) return Number.isFinite(b) ? b : 0;
  // Capped so years of a high rate give a very large number rather than Infinity on screen.
  return Math.min(1e12, Math.max(b, Math.round(b * (1 + ratePct / 100) ** n)));
};

/** A reward's price at `nowMs`. Off (or no start date): the base price, unchanged. */
export function inflatedPrice(base, cfg = {}, nowMs = Date.now()) {
  const c = inflationConfig(cfg);
  if (!c.on) return Number(base) || 0;
  return priceAfter(base, c.ratePct, periodsBetween(c.sinceMs, nowMs, c.period));
}

/**
 * THE PRICE HISTORY, for "was 10, now 11": `{ base, now, was, changedAt, steps }`. `was` is the
 * price before the most recent change and `changedAt` when that change happened; both null while
 * the price has not moved. `steps` lists every change `{ at, price }`, oldest first (capped at the
 * last 24, so a price that has been rising for years does not become a page).
 */
export function priceHistory(base, cfg = {}, nowMs = Date.now()) {
  const c = inflationConfig(cfg);
  const b = Number(base) || 0;
  const out = { base: b, now: b, was: null, changedAt: null, steps: [] };
  if (!c.on) return out;
  const periods = Math.min(periodsBetween(c.sinceMs, nowMs, c.period), 10000);
  let prev = b;
  for (let n = 1; n <= periods; n++) {
    const p = priceAfter(b, c.ratePct, n);
    if (p !== prev) { out.steps.push({ at: addPeriods(c.sinceMs, n, c.period), price: p, was: prev }); prev = p; }
  }
  if (out.steps.length > 24) out.steps = out.steps.slice(-24);
  const last = out.steps[out.steps.length - 1];
  out.now = prev;
  if (last) { out.was = last.was; out.changedAt = last.at; }
  return out;
}

/** The extra for so many right in a row: `bonus` at every `every`th, else 0. `every` 0 turns it off. PURE. */
export const streakBonus = (streak, every, bonus) => (every > 0 && streak > 0 && streak % every === 0 ? bonus : 0);

export const POINTS_STREAM = 'points';        // well-known shared stream key
export const POINTS_TOPIC  = 'points/award';  // bus topic — live nudge, NOT the record
export const POINTS_KIND   = 'points';        // event kind within the stream

// ---------- pure helpers (no I/O — the math the dashboard and the tests share) ----------

/**
 * What one award is actually worth: base x multiplier.
 *
 * *** IT USED TO ROUND TO A WHOLE POINT, AND THAT HAD TO GO. *** Chat's #5 scores a trivia
 * answer at **1 / 0.75 / 0.5 / 0.25** by guess. Through `Math.round` those become **1 / 1 / 1 /
 * 0** — every guess but the last worth the same, and the last worth nothing. The scheme cannot
 * exist while the ledger rounds.
 *
 * *** THE RECORD KEEPS WHAT HAPPENED. ROUNDING IS A DISPLAY CHOICE. *** That is the same rule
 * this project already holds for content, and it is the safer half of the trade: a stored 0.75
 * can always be shown as 1, and a stored 1 can never be shown as 0.75.
 *
 * WHAT THIS DOES NOT BREAK, checked rather than assumed: affordability in `quests.js` is
 * `balance >= r.cost` against the TRUE balance, so a fractional balance simply cannot offer a
 * reward it will then refuse. The only exposure was a DISPLAYED balance overstating what could
 * be spent, and the displays floor for exactly that reason — see `fmtPoints`.
 */
export function pointsValue(ev) {
  const d = (ev && ev.data) || {};
  // AN EXCHANGE IS WORTH ITS EFFECT ON THE TOTAL: `to` gains amount x rate, `from` loses amount,
  // so the total moves by amount x (rate - 1) — zero at 1:1. Everything that sums pointsValue
  // (the total, a day's total, by-source) therefore stays equal to the sum of the currencies.
  if (d.type === EXCHANGE_TYPE) {
    const x = exchangeParts(ev);
    return x ? x.amount * x.rate - x.amount : 0;
  }
  const amount = Number(d.amount);
  if (!Number.isFinite(amount)) return 0;
  const mult = Number(d.mult);
  return amount * (Number.isFinite(mult) && mult > 0 ? mult : 1);
}

/**
 * A points figure as somebody reads it.
 *
 * *** FLOOR, NEVER ROUND, FOR ANYTHING THAT BEHAVES LIKE A BALANCE. *** Rounding 3.75 to 4 puts
 * a 4 on screen beside a reward costing 4 that the button correctly refuses — the number and the
 * control disagree, and the person cannot tell which is lying. Flooring can only ever understate,
 * which is the direction that keeps a promise.
 *
 * Fractions below a whole point are shown to two decimals rather than hidden: somebody who just
 * earned 0.75 for a second-guess answer should see that it counted.
 */
export function fmtPoints(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  if (Number.isInteger(v)) return String(v);
  return Math.abs(v) < 1 ? String(Math.round(v * 100) / 100) : String(Math.floor(v));
}

// A shared stream may one day carry other kinds; totals only ever count `points`.
export function pointsEvents(events) {
  return (events || []).filter((e) => e && e.kind === POINTS_KIND);
}

// The TOTAL: the whole log summed. Purchases are negative, so this is earned - spent (plus the
// net of any exchanges, which is 0 at 1:1). Until 2027-01-02 it was the sum of `balancesByCurrency`; what came `inside` is not in it.
export function sumPoints(events) {
  return pointsEvents(events).reduce((n, e) => n + pointsValue(e), 0);
}

const isSpend = (e) => (e.data && e.data.type) === REWARD_TYPE;
const isExchange = (e) => (e.data && e.data.type) === EXCHANGE_TYPE;

// Everything that isn't a purchase — penalties included, exactly as the Daily Log sums them.
// NOT exchanges: trading School for Play is not something you did to earn points.
export function sumEarned(events) {
  return pointsEvents(events).filter((e) => !isSpend(e) && !isExchange(e))
    .reduce((n, e) => n + pointsValue(e), 0);
}

// Purchases, reported POSITIVE ("you have spent 110") though stored negative.
export function sumSpent(events) {
  return -pointsEvents(events).filter(isSpend).reduce((n, e) => n + pointsValue(e), 0);
}

// AN ENTRY TAKEN BACK (time marked by mistake) stays in the log beside an entry of the opposite amount tagged `undo:<its id>`. The
// points come right by themselves; the minutes helpers below leave the first one out.
export const undoTag = (id) => `undo:${id}`;
const UNDO = /^undo:\d+$/;
export function undoneIds(events) {
  const out = new Set();
  for (const e of pointsEvents(events)) for (const t of Array.isArray(e.data?.tags) ? e.data.tags : []) if (UNDO.test(t)) out.add(Number(t.slice(5)));
  return out;
}

// Focused minutes recorded by school-time events — the input to the weekly hours engine.
export function sumMinutes(events, sinceMs = null) {
  const gone = undoneIds(events);
  return pointsEvents(events)
    .filter((e) => !gone.has(e.id))
    .filter((e) => (e.data && e.data.type) === SCHOOL_TYPE)
    .filter((e) => sinceMs == null || new Date(e.created_at).getTime() >= sinceMs)
    .reduce((n, e) => n + (Number(e.data.minutes) || 0), 0);
}

// Minutes of credit per SUBJECT — the six-subject view Ohio's requirement is written in.
// Counts every event carrying `minutes`, whichever engine produced it: a sprint's focused
// time and a game's correct answers both discharge the same requirement.
export function minutesBySubject(events, sinceMs = null) {
  const out = {}, gone = undoneIds(events);
  for (const e of pointsEvents(events)) {
    if (gone.has(e.id)) continue;
    const m = Number(e.data && e.data.minutes);
    if (!Number.isFinite(m) || m <= 0) continue;
    if (sinceMs != null && new Date(e.created_at).getTime() < sinceMs) continue;
    const subj = (e.data && e.data.subject) || 'Unassigned';
    out[subj] = (out[subj] || 0) + m;
  }
  return out;
}

// Local start-of-week (Monday 00:00) — the boundary the weekly hours target resets on.
export function weekStart(now = Date.now()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));   // Sunday(0) back 6, Monday(1) back 0
  return d.getTime();
}

// { source -> total }, for the dashboard's "where did today's points come from".
// An exchange contributes its NET (0 at 1:1) under the source that wrote it (`quests`), so the
// sources still add up to the total. Day totals (`sumPointsOn`) do the same; and because an
// exchange is written as `quests`, it can never count against a GAME's daily cap.
export function sumBySource(events) {
  const out = {};
  for (const e of pointsEvents(events)) {
    const src = (e.data && e.data.source) || 'unknown';
    out[src] = (out[src] || 0) + pointsValue(e);
  }
  return out;
}

// LOCAL calendar day of a server ISO timestamp — "today" means the player's today, not UTC's.
export function dayKey(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function sumPointsOn(events, key) {
  return pointsEvents(events)
    .filter((e) => dayKey(e.created_at) === key)
    .reduce((n, e) => n + pointsValue(e), 0);
}

export function todayKey(now = Date.now()) { return dayKey(new Date(now).toISOString()); }

// What ONE source has already paid out today. This is what a DAILY CAP is built on:
// a game meant to be dipped into between other things must not turn into an income
// stream just because it was left open for six hours.
export function sumPointsOnBySource(events, key, source) {
  return pointsEvents(events)
    .filter((e) => dayKey(e.created_at) === key && (e.data && e.data.source) === source)
    .reduce((n, e) => n + pointsValue(e), 0);
}

// ---------- the handle ----------

// A ledger over the shared stream. `makeEvents` is ctx.makeEvents — a module never
// builds a storage URL itself.
//
//   award({amount, source, mult, tags, note})  append the record + publish the nudge
//   spend({amount, currency, ...})             a Reward event that names the currency paid
//   spendFrom({amount, from: [ids], ...})      paid from several currencies in order, or null if short
//   exchange({from, to, amount})               one Exchange event, or null if refused
//   subscribe(fn)                              fn({events,total}) on every refresh
//   total() / totalToday()                     derived from the loaded window (the TOTAL)
//   balances()                                 { currencyId -> balance }, summing to total()
//
// The caller owns the lifecycle: call destroy() in the module's destroy(), because
// handles a module makes itself are not the ones the runtime disposes.
export function createPointsLedger({ makeEvents, bus = null, instanceId = null, limit = 1000, pollMs = 4000,
                                     currencies = DEFAULT_CURRENCIES,
                                     exchanges = DEFAULT_EXCHANGES } = {}) {
  if (typeof makeEvents !== 'function') {
    throw new Error('createPointsLedger: ctx.makeEvents is required');
  }
  const stream = makeEvents(POINTS_STREAM, { limit, pollMs });
  // The minutes played for a payment. A panel that does not say when it is played: the time since it last paid (or since it opened), and no
  // more than five minutes of it, which is as long as a game waits before it takes somebody for having left (game_start.js GAME_IDLE_MS).
  const UNTOLD_MS = 5 * 60 * 1000;
  let paidAt = Date.now();
  const paidHere = [];            // this sitting's, until the stream has them
  const lately = [];              // how well each answer of this sitting went, one that paid nothing included
  let before = null;              // ...and the last few from before it: { source, wells }
  function minutesPlayed() {
    const t = Date.now(), told = takePlayed(instanceId, t), ms = told ?? Math.min(UNTOLD_MS, Math.max(0, t - paidAt));
    paidAt = t;
    return Math.round(ms / 600) / 100;
  }

  // ---- what the capped list leaves out (the header above) ----
  let older = [];                 // the groups, as events
  let boundary = null;            // the oldest event's id when the ledger asked; everything from here on is in `held`
  const held = new Map();         // id -> event
  let seenCache = null, merged = null;
  let askedAt = -Infinity;
  let gotOlder = false, dead = false;
  const rolledListeners = new Set();
  const ROLLUP_RETRY_MS = 60000;  // a failed ask is tried again on a later refresh, no sooner than this: it is a read of the whole log
  function askForOlder(cache) {
    const list = cache.events || [];
    if (gotOlder || typeof stream.rollup !== 'function' || !list.length) return;
    if (boundary == null && !(Number(cache.total) > list.length)) return;   // the server sent the whole log: nothing to ask
    const t = Date.now();
    if (t - askedAt < ROLLUP_RETRY_MS) return;
    askedAt = t;
    if (boundary == null) boundary = list[0].id;
    Promise.resolve(stream.rollup(boundary)).then((r) => {
      if (dead) return;
      older = (r?.groups || []).map((g) => ({ id: null, kind: g.kind, data: g.data, created_at: null, rolled: g.n }));
      gotOlder = true;
      merged = null;
      for (const fn of [...rolledListeners]) { try { fn(); } catch (err) { console.error('points: subscriber', err); } }
    }).catch((err) => console.error('points: the older points could not be read', err));
  }
  function all() {
    const cache = stream.get() || {};
    if (cache === seenCache && merged) return merged;
    seenCache = cache;
    askForOlder(cache);
    const list = cache.events || [];
    if (boundary == null) { merged = list; return merged; }
    for (const e of list) if (e && e.id >= boundary) held.set(e.id, e);
    merged = [...older, ...[...held.values()].sort((a, b) => a.id - b.id)];
    return merged;
  }
  const view = () => ({ ...stream.get(), events: all() });
  // Read once somebody plays, so the first payment already knows their pace.
  const offPlayed = whenPlayed(instanceId, () => { Promise.resolve(stream.load?.()).catch((err) => console.error('points: the pace could not be read', err)); });
  const offOwn = stream.subscribe?.(() => { all(); });

  async function award({ amount, source, mult = 1, type = 'Bonus', tags = [], note = '',
                         minutes = null, subject = null, latencyMs = null, currency = null, well = 1, of = null } = {}) {
    const n = Number(amount);
    if (!Number.isFinite(n) || n === 0) return null;           // nothing earned, nothing recorded
    // An Exchange cannot be recorded honestly without from/to/rate, and award() has none of
    // them — so it records nothing rather than guessing (and never throws into a module).
    if (type === EXCHANGE_TYPE) return null;
    const m = Number(mult);
    const data = {
      amount: n,
      mult: Number.isFinite(m) && m > 0 ? m : 1,
      type: TYPES.includes(type) ? type : 'Bonus',
      source: String(source || 'unknown'),
      tags: Array.isArray(tags) ? tags.filter(Boolean).map(String) : [],
      note: String(note || ''),
    };
    if (Number.isFinite(Number(minutes)) && Number(minutes) > 0) data.minutes = Number(minutes);
    if (isGamePay(data)) {
      data.own = n;
      data.played = minutesPlayed();
      if (well < 1) data.well = Math.max(0, Number(well) || 0);
      if (Number(of) > 0 && Number(of) !== n) data.of = Number(of);
      const known = pointsEvents(all()).map((e) => e.data), slower = slowerOf(known.length ? known : paidHere.map((p) => p.data), data.source);
      const rate = { ...rateOf(data.source) };
      rate.worth *= slower;
      if (slower > 1) data.slower = slower;
      let great = 0;
      if (rate.learning) {
        if (before?.source !== data.source) {
          if (before) lately.length = 0;
          before = { source: data.source, wells: known.filter((d) => d?.source === data.source && d.own > 0).slice(-10).map((d) => d.well ?? 1) };
        }
        lately.push(data.well ?? 1);
        great = greatOf([...before.wells, ...lately]);
        if (great > 0) data.great = great;
      }
      const got = worthOf({ of: data.of ?? n, well: data.well ?? 1, minutes: data.played, great }, rate);
      data.amount = got.points;
      if (data.minutes) data.minutes = got.minutes;
    }
    const reading = isReading(data);
    if (reading || data.own != null) {
      const day = todayKey(), key = taperKey(data), held = pointsEvents(all());
      const today = held.length ? held.filter((e) => dayKey(e.created_at) === day).map((e) => e.data) : paidHere.filter((p) => p.day === day).map((p) => p.data);
      const sum = today.filter((d) => d?.amount > 0 && taperKey(d) === key).reduce((t, d) => t + (Number(d.full) || Number(d.amount) || 0), 0);
      const lands = tapered(sum, data.amount);
      if (lands < data.amount) {
        data.full = data.amount;
        data.amount = lands;
        if (reading) data.own = n;      // the school day counts what was read, before the taper (school_day.js reads `own`)
      }
      if (currencyOf({ data }, currencies) !== INSIDE_CURRENCY && data.amount > 0) data.inside = data.amount;
      paidHere.push({ day, data });
    }
    if (subject) data.subject = String(subject);
    if (Number.isFinite(latencyMs) && latencyMs >= 0) data.latencyMs = latencyMs;
    // Only a spend names its currency; an earning's currency is derived from its type.
    if (data.type === REWARD_TYPE) data.currency = resolveCurrencyId(currency, currencies);
    // Said even when it is nothing: an entry that does not say is an old one (`saysNoInside`). Taking back an old one is as old as it is.
    if (data.inside == null && currencyOf({ data }, currencies) !== INSIDE_CURRENCY) {
      const back = data.tags.find((t) => UNDO.test(t)), was = back && pointsEvents(all()).find((e) => undoTag(e.id) === back);
      if (!was || !saysNoInside(was)) data.inside = 0;
    }
    await stream.append(POINTS_KIND, data);                    // 1. the record (durable, first)
    // The message says what the GAME scored, as it did before 2026-12-31: a rule on “Points just earned” (automation_topics.js) follows it, and what
    // lands for one quick answer is often less than half a point, which would reach that rule as 0.
    const value = Math.round((data.own ?? data.amount) * data.mult);
    if (bus) bus.publish(POINTS_TOPIC, { ...data, value });    // 2. the nudge (live)
    return { ...data, value };
  }

  // Spending is an award with the sign flipped and the Reward type — one stream, one
  // append path, so a purchase can no more be silently edited away than a point earned.
  // Since 2026-09-28 it RECORDS WHICH CURRENCY PAID (`currency`); none named = the home
  // currency, written explicitly so the record never depends on today's fallback rule.
  // It does not check the balance — the reward store does, against the chosen currency.
  const spend = ({ amount, currency = null, note = '', source = 'quests', tags = [],
                   latencyMs = null } = {}) => {
    const n = Math.abs(Number(amount) || 0);
    return n ? award({ amount: -n, mult: 1, type: REWARD_TYPE, source, tags, note, latencyMs, currency })
             : Promise.resolve(null);
  };

  // Trade one currency for another: ONE append-only Exchange event, debit and credit together.
  // One event rather than a debit/credit PAIR because a pair can be half-written (the second
  // append fails and the School is gone with no Play to show for it); one event cannot.
  // REFUSES — returns null, records nothing, never throws — a direction with no row in the
  // exchange data, a non-positive amount, or more than the `from` balance. `exchanges` may be
  // passed per call so a module's rate SETTING applies without rebuilding the ledger.
  async function exchange({ from, to, amount, source = 'quests', note = '',
                            exchanges: rows = exchanges } = {}) {
    const verdict = checkExchange({ from, to, amount }, all(), { currencies, exchanges: rows });
    if (!verdict.ok) return null;
    const data = {
      amount: Number(amount), mult: 1, type: EXCHANGE_TYPE,
      from, to, rate: verdict.rate, inside: 0,      // `saysNoInside`
      source: String(source || 'quests'), tags: ['exchange'], note: String(note || ''),
    };
    await stream.append(POINTS_KIND, data);
    const value = data.amount * data.rate - data.amount;       // its effect on the total
    if (bus) bus.publish(POINTS_TOPIC, { ...data, value });
    return { ...data, value, gets: verdict.gets };
  }

  // Pay `amount` from several currencies in order (`planSpend` above): one Reward event per currency that
  // pays, each naming it, so every balance stays derivable from the log. Short: null, NOTHING recorded.
  // Two appends can be half-written (the second fails); the caller writes what was bought FIRST (unlocks.js
  // does), so a half-written spend leaves the person with the thing and some points, never points gone for
  // nothing. Throws only what an append throws.
  async function spendFrom({ amount, from = [], note = '', source = 'quests', tags = [], latencyMs = null } = {}) {
    const plan = planSpend(amount, balancesByCurrency(all(), currencies), from);
    if (!plan.ok) return null;
    const out = [];
    for (const p of plan.parts) {
      out.push(await spend({ amount: p.amount, currency: p.currency, note, source, tags, latencyMs }));
    }
    return out;
  }

  return {
    award,
    // A question that ended with nothing to pay (its answer was shown, or it was skipped): its time is not the next one's.
    missed: () => { minutesPlayed(); lately.push(0); },
    spend,
    spendFrom,
    exchange,
    currencies: () => currencyList(currencies),
    balances: () => balancesByCurrency(all(), currencies),
    allTime: () => allTimeByCurrency(all(), currencies),
    load: () => stream.load(),
    startPolling: () => stream.startPolling(),
    subscribe: (fn) => {
      const tell = () => fn(view());
      rolledListeners.add(tell);
      const off = stream.subscribe(tell);
      return () => { rolledListeners.delete(tell); off?.(); };
    },
    get: view,
    events: () => pointsEvents(all()),
    total: () => sumPoints(all()),          // the balance
    earned: () => sumEarned(all()),
    spent: () => sumSpent(all()),
    totalToday: (now = Date.now()) => sumPointsOn(all(), todayKey(now)),
    minutesThisWeek: (now = Date.now()) => sumMinutes(all(), weekStart(now)),
    subjectsThisWeek: (now = Date.now()) => minutesBySubject(all(), weekStart(now)),
    todayFrom: (source, now = Date.now()) => sumPointsOnBySource(all(), todayKey(now), source),
    bySource: () => sumBySource(all()),
    destroy: () => {
      dead = true;
      rolledListeners.clear();
      offPlayed();
      try { if (typeof offOwn === 'function') offOwn(); } catch { /* gone */ }
      return stream.destroy();
    },
  };
}
