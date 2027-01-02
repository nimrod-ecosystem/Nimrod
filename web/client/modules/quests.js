// quests.js — the QUEST BOARD: the consumer end of the points ledger.
//
// Every point source (the sprint timer, and every learning game after it) appends to one
// shared, profile-scoped `points` stream. This module is what reads it back: the balance,
// what was earned and spent, the school hours logged this week, the task catalog you earn
// from, and the reward store you spend into.
//
// It is modelled directly on the points-tracker spreadsheet the household already uses —
// Task Menu, Daily Log, Rewards Store, Weekly Hours, Dashboard — so the two stay
// portable in both directions and the spreadsheet can remain the family-readable mirror.
//
// THE LEDGER IS THE RECORD, AND IT IS APPEND-ONLY. Nothing here edits or deletes a past
// entry, because the whole point of a points game is that the score can't be quietly
// rewritten. Logging a task appends; buying a reward appends a NEGATIVE entry. A mistake
// is corrected by logging its opposite, which stays visible in the log.
//
// TWO ENGINES, NEVER DOUBLE-COUNTED. Discrete tasks pay per event. School TIME pays ~1
// point per focused minute, once, when a sprint finishes — and each of those events also
// records its `minutes`, so the weekly x1 / x1.5 stretch / x2 overtime banding can be
// paid later as a TOP-UP on the stretch/overtime portion only. Until that lands, this
// module SHOWS the band and says the top-up is unpaid rather than implying it was paid.
//
// CONTENT-AS-MEANING. The task catalog and the reward store are DATA in per-profile
// state, not code — seeded below from the spreadsheet, editable per profile, and a learner
// modding them is itself part of the curriculum. Color and voice come from the theme.
//
// NAMING. This is `quests`, not `progress`. `progress` already means something else in
// this ecosystem — the Cici game-stats dashboard (accuracy, reaction time, omissions per
// session) that is being ported as its own module over a `gameplay` telemetry stream.
// Those are different instruments: this one is an ECONOMY (a balance you earn and spend,
// where the number motivates), that one is a MEASUREMENT (evidence for a therapist).
// They share the substrate — a profile-scoped append-only stream — and nothing else.
//
// TESTABILITY: ctx.now() is injectable (default Date.now), like sprint.js.
//
// TWO CURRENCIES (2026-09-28, register 262-263). The ledger now derives a balance per currency
// (School and Play by default — see points.js's header). This module is where that becomes a
// store: each reward lists the currencies it `accepts`, a purchase is paid in exactly ONE of
// them and records which, the header shows the total AND each currency, and School can be
// traded for Play (never back) at a rate that is a setting.
//
// OUTSIDE AND INSIDE POINTS (2027-01-02, points.js's header): School is called Outside and Play is called Inside. A reward here is a real thing, so it
// is bought with outside points unless its own "Paid with" says otherwise; inside points are for what the site unlocks. The header shows each kind by
// itself, with its all-time total, and no sum of the two: a point of one cannot do what a point of the other does.

import { shownTime } from '../clock_hours.js';
import { registerModule, getManifest } from '../module.js';
import {
  createPointsLedger, POINTS_TOPIC, pointsValue, fmtPoints,
  weekStart, insideValue, allTimeByCurrency,
  DEFAULT_CURRENCIES, DEFAULT_EXCHANGES, EXCHANGE_TYPE, HOME_CURRENCY, INSIDE_CURRENCY,
  checkExchange, exchangeParts, currencyOf,
  INFLATION_DEFAULTS, INFLATION_PERIODS, inflationConfig, inflatedPrice, priceHistory, dayKey,
} from '../points.js';
import { GOAL_SETTINGS, goalConfig, goalsToday, questTag, QUEST_TAG } from '../quest_goals.js';   // today's quests (2026-12-24)
import { DAY_SETTINGS, MARK_MINUTES, dayConfig, schoolDay, minutesSince, lastMarked, markAward, unmarkAward, sayMinutes } from '../school_day.js';   // the school day (2026-12-30)
import { TIME_SPANS, timeDays, timeRows, timeSums } from '../time_record.js';   // time by module (2027-01-02)
import { barSvg, lineSvg } from '../chart_line.js';

export const SOURCE = 'quests';

// Seeded from the points-tracker's "Task Menu" tab. `double` = eligible for the x2
// multiplier (helping family / doing it for Mom). Negative base = a penalty.
//
// THIS IS NOT ONLY A CHORE LIST FOR A CHILD. The board is per-profile, so an adult keeps
// their own — same mechanic, own habits, own numbers. The health and habit entries below
// are the seed for that; a household edits its own copy of this list rather than living
// with someone else's idea of what counts.
//
// One caution worth stating once, in the place it belongs. Attaching points to FOOD is
// the one entry here that can misfire, because scoring what a young person eats can teach
// something nobody wanted to teach. The seeded list is therefore deliberately asymmetric:
// the food entries reward SKILL and initiative (cooking, planning, choosing well), and
// the subtraction is small and aimed at a habit rather than a meal. An adult's own board
// can be as blunt as they like — it's theirs. Edit freely; this is data, not doctrine.
export const DEFAULT_TASKS = [
  { task: 'Clean the litter box',        type: 'Obligatory', base: 5,   double: false, note: 'opt-in, then required' },
  { task: 'Do the dishes',               type: 'Bonus',      base: 15,  double: false, note: 'anytime, no penalty' },
  { task: 'Take out garbage & recycling', type: 'Bonus',     base: 8,   double: false, note: '' },
  { task: 'Cook a real meal',            type: 'Bonus',      base: 15,  double: false, note: 'more than pouring cereal' },
  { task: 'Scan & tag a photo',          type: 'Bonus',      base: 1,   double: true,  note: '~1 per photo; doubles for Mom' },
  { task: "Look up a word's meaning",    type: 'Bonus',      base: 2,   double: false, note: 'curiosity pays' },
  { task: 'Pitch a good project idea',   type: 'Idea',       base: 5,   double: false, note: 'must be a real idea' },
  { task: 'Help someone at the facility', type: 'Bonus',     base: 1,   double: true,  note: 'log actual minutes as base' },
  { task: 'Bike ride / walk',            type: 'Bonus',      base: 30,  double: false, note: 'offsets screen time' },
  { task: 'Guild Game session (host it)', type: 'Obligatory', base: 60, double: true,  note: 'weekly commitment' },
  { task: 'Mow the lawn',                type: 'Obligatory', base: 60,  double: false, note: 'higher-trust job' },
  { task: 'Missed a mandatory task',     type: 'Penalty',    base: -40, double: false, note: "lose what you'd have earned" },
  // Penalties for the small things that make a house unpleasant. Priced well under the
  // missed-obligation penalty: these are corrections, not punishments.
  { task: 'Left dirty dishes out',       type: 'Penalty',    base: -10, double: false, note: 'the sink is right there' },
  { task: 'Garbage left out of a bin',   type: 'Penalty',    base: -10, double: false, note: 'anywhere but a bin' },
  { task: 'Left a mess for someone else', type: 'Penalty',   base: -15, double: false, note: 'someone else has to do it' },

  // --- health & habits (an adult's board seeds with these too) ---
  { task: 'Cooked a real meal from scratch', type: 'Bonus',  base: 20,  double: true,  note: 'skill + it feeds someone' },
  { task: 'Packed a proper lunch',       type: 'Bonus',      base: 8,   double: false, note: 'planning counts' },
  { task: 'Ate the vegetables',          type: 'Bonus',      base: 5,   double: false, note: '' },
  { task: 'Drank water instead of soda', type: 'Bonus',      base: 3,   double: false, note: '' },
  { task: 'Junk food instead of a meal', type: 'Penalty',    base: -5,  double: false, note: 'instead of, not as well as' },
  { task: 'Smoked a cigarette',          type: 'Penalty',    base: -60, double: false, note: 'an hour of work, gone' },
];

// Seeded from the "Rewards Store" tab. Needs cost fewer points per dollar than wants.
//
// `accepts` — WHICH CURRENCIES MAY PAY (ids from points.js's currency data). Outside points, all of them, since 2027-01-02 (screen time was alone in
// that before): Mike, *"Points from playing a game shouldn't go towards screen time or anything like that"*, and outside points are for what is outside
// the site. Listed explicitly rather than left absent, so a currency added later does not silently become able to buy these too.
const OUTSIDE = ['school'];
export const DEFAULT_REWARDS = [
  { reward: 'Treat out (bike there)',        kind: 'Want', cost: 50,  note: '', accepts: OUTSIDE },
  { reward: 'Screen time — 1 hr, solo',      kind: 'Want', cost: 60,  note: 'free with a real-life friend', accepts: OUTSIDE },
  { reward: 'Screen time — 1 hr, w/ friend', kind: 'Want', cost: 30,  note: 'half price', accepts: OUTSIDE },
  { reward: 'Movie night — you pick',        kind: 'Want', cost: 40,  note: '', accepts: OUTSIDE },
  { reward: 'A new video game',              kind: 'Want', cost: 800, note: 'wants cost more per dollar', accepts: OUTSIDE },
  { reward: 'Clothes ($20)',                 kind: 'Need', cost: 150, note: 'needs cost fewer per dollar', accepts: OUTSIDE },
  { reward: 'A day off',                     kind: '—',    cost: 200, note: 'plus banked stretch hours', accepts: OUTSIDE },
];

// WHICH CURRENCY PAYS, when a reward accepts more than one. A REVISABLE DEFAULT, not a rule:
// Play first, because it is the LESS FLEXIBLE currency — it buys fewer things and cannot be
// traded back — so spending it first keeps School, which buys everything, for later. Only a
// currency that covers the WHOLE cost is chosen: no split purchases in v1 (one purchase, one
// currency, one record of which). Currencies not named here come after, in the data's order.
export const SPEND_ORDER = ['play', 'school'];

// The exchange control's fixed steps. Fixed buttons rather than a slider, because a slider is
// not reachable with one switch and three buttons are. 60 is an hour of the "a point is a
// minute" economy; 10 and 30 are the small change.
export const EXCHANGE_STEPS = [10, 30, 60];

// THE ONE SETTING: the School -> Play rate. `advanced`, following algebra.js's rule that
// what prices the economy is advanced. Stored as how much Play ONE School buys.
const [HOME_CUR, PLAY_CUR] = DEFAULT_CURRENCIES;
const rateLabel = (rate) => (rate >= 1
  ? `1 ${HOME_CUR.name} for ${rate} ${PLAY_CUR.name}`
  : `${1 / rate} ${HOME_CUR.name} for 1 ${PLAY_CUR.name}`);
// INFLATION (row 2.40) - three more settings, `advanced` for the same reason as the rate: they
// price the economy. The math and the argument for it live in points.js ("inflation").
const PERIOD_WORD = { week: 'week', month: 'month', year: 'year' };
export const INFLATION_RATES = [1, 2, 5, 10];
export const QUESTS_SETTINGS = [
  ...DAY_SETTINGS,
  ...GOAL_SETTINGS,
  { key: 'exchangeRate', label: `Trading ${HOME_CUR.name} for ${PLAY_CUR.name} points`,
    kind: 'choice', default: 1, level: 'advanced',
    options: [0.5, 1, 2].map((value) => ({ value, label: rateLabel(value) })) },
  { key: 'inflation', label: 'Inflation: reward prices rise over time', kind: 'toggle',
    default: INFLATION_DEFAULTS.on, level: 'advanced', onLabel: 'On', offLabel: 'Off',
    note: 'Only prices change. Points already earned are never touched.' },
  { key: 'inflationRate', label: 'How much prices rise each time', kind: 'choice',
    default: INFLATION_DEFAULTS.ratePct, level: 'advanced',
    options: INFLATION_RATES.map((value) => ({ value, label: `${value}%` })) },
  { key: 'inflationPeriod', label: 'How often prices rise', kind: 'choice',
    default: INFLATION_DEFAULTS.period, level: 'advanced',
    options: INFLATION_PERIODS.map((value) => ({ value, label: `Every ${PERIOD_WORD[value]}` })) },
];

// The one sentence the store says while inflation is on. Plain, and the same everywhere.
export function inflationLine(cfg) {
  const c = inflationConfig(cfg);
  if (!c.on) return '';
  return `Prices rise ${c.ratePct}% every ${PERIOD_WORD[c.period]}. Points you already have are not touched.`;
}

// "was 10, now 11": the plain history line for one reward, or '' while its price has not moved.
export function priceLine(base, cfg, nowMs) {
  const h = priceHistory(base, cfg, nowMs);
  if (h.was == null) return '';
  const when = new Date(h.changedAt);
  const date = Number.isNaN(when.getTime()) ? '' : ` since ${when.getMonth() + 1}/${when.getDate()}`;
  return `was ${h.was}, now ${h.now}${date}${h.base !== h.was ? ` (first ${h.base})` : ''}`;
}

/** The rewards with today's price in `cost` and the list price kept in `baseCost`. */
export function pricedRewards(rewards, cfg, nowMs) {
  return (rewards || []).map((r) => {
    const base = Number(r && r.cost) || 0;
    return { ...r, baseCost: base, cost: inflatedPrice(base, cfg, nowMs) };
  });
}

// The exchange data with the setting applied. Today there is ONE exchange row (School -> Play)
// and the setting prices it; when there are more, each needs its own setting, and this is the
// line that has to learn which is which.
export function exchangesAt(rate, exchanges = DEFAULT_EXCHANGES) {
  const r = Number(rate);
  if (!Number.isFinite(r) || r <= 0) return exchanges;
  return exchanges.map((x, i) => (i === 0 ? { ...x, rate: r } : x));
}

// Which currency ids a reward accepts, as the data knows them.
//
// A SAVED REWARD WITH NO `accepts` is paid with the home currency (outside), as the ones that come with the board are. Worked out at READ time, never
// written back, so an explicit `accepts` on a saved reward always wins.
export function acceptsOf(reward, currencies = DEFAULT_CURRENCIES) {
  const ids = currencies.map((c) => c.id);
  if (!reward) return ids;
  const accepts = Array.isArray(reward.accepts) ? reward.accepts : [ids.includes(HOME_CURRENCY) ? HOME_CURRENCY : ids[0]];
  return ids.filter((id) => accepts.includes(id));
}

// THE CHOICES A REWARD CAN BE SET TO, built from the currency data rather than naming School and
// Play: every currency, then each one alone. Mike, 2026-09-28: "Start out as school only as default,
// but let the user decide." A short list of stops, not a checklist, because one switch walks a
// choice one press at a time.
export function acceptChoices(currencies = DEFAULT_CURRENCIES) {
  const ids = currencies.map((c) => c.id);
  const name = (id) => (currencies.find((c) => c.id === id) || {}).name || id;
  return [
    { accepts: ids, label: ids.map(name).join(' or ') },
    ...ids.map((id) => ({ accepts: [id], label: `${name(id)} only` })),
  ];
}

export function choiceIndexOf(reward, currencies = DEFAULT_CURRENCIES) {
  const have = acceptsOf(reward, currencies);
  const i = acceptChoices(currencies).findIndex((c) =>
    c.accepts.length === have.length && c.accepts.every((id) => have.includes(id)));
  return i < 0 ? 0 : i;
}

const nameOf = (id, currencies = DEFAULT_CURRENCIES) =>
  (currencies.find((c) => c.id === id) || {}).name || id;

/**
 * Which ONE currency pays for this reward, or why none can: `{ currency, why }`.
 * Affordability is the TRUE balance (`>= cost`), which for whole-number costs is exactly what
 * the floored display says — 59.75 shows as 59 and cannot buy a 60, so the number and the
 * button agree (see `fmtPoints`).
 */
export function chooseCurrency(reward, balances = {}, { currencies = DEFAULT_CURRENCIES, order = SPEND_ORDER } = {}) {
  const accepted = acceptsOf(reward, currencies);
  const cost = Number(reward && reward.cost) || 0;
  if (!accepted.length) return { currency: null, why: 'No kind of points can buy this' };
  const ranked = [...order.filter((id) => accepted.includes(id)),
                  ...accepted.filter((id) => !order.includes(id))];
  for (const id of ranked) {
    if ((Number(balances[id]) || 0) >= cost) return { currency: id, why: null };
  }
  const have = (id) => fmtPoints(Number(balances[id]) || 0);
  if (ranked.length === 1) {
    const id = ranked[0];
    return { currency: null,
      why: accepted.length < currencies.length
        ? `${nameOf(id, currencies)} points only — you have ${have(id)} of ${cost}`
        : `Needs ${cost} ${nameOf(id, currencies)} — you have ${have(id)}` };
  }
  return { currency: null,
    // "Play or School", not "Play and School": one purchase is paid in one currency.
    why: `Needs ${cost} ${ranked.map((id) => nameOf(id, currencies)).join(' or ')} — you have ${ranked.map((id) => `${have(id)} ${nameOf(id, currencies)}`).join(', ')}` };
}

// An AMOUNT (a price, what a trade gives) is shown exactly — flooring is for balances only, and
// a trade that gives 2.5 must not say 2.
const fmtAmount = (n) => String(Math.round(Number(n) * 100) / 100);
const plural = (n, word) => `${fmtAmount(n)} ${word} point${Number(n) === 1 ? '' : 's'}`;

// The "Weekly Hours" tab's X / Y / Z.
export const DEFAULT_HOURS = { hoursPerDay: 4, schoolDays: 5, stretchHours: 5 };

// ---------- pure helpers ----------

export function weeklyTarget(h = DEFAULT_HOURS) {
  const x = Number(h.hoursPerDay) || DEFAULT_HOURS.hoursPerDay;
  const y = Number(h.schoolDays) || DEFAULT_HOURS.schoolDays;
  const z = Number(h.stretchHours) || DEFAULT_HOURS.stretchHours;
  return { base: x * y, target: x * y + z };
}

// Which weekly band the logged hours land in. `topUp` is the EXTRA the banding would owe
// beyond the base rate already paid per sprint: stretch hours earn a further 0.5x and
// overtime a further 1.0x. Reported, not yet paid — see the module header.
export function hoursBand(hours, h = DEFAULT_HOURS, pointsPerHour = 60) {
  const { base, target } = weeklyTarget(h);
  const hrs = Math.max(0, Number(hours) || 0);
  const baseHrs = Math.min(hrs, base);
  const stretchHrs = Math.min(Math.max(hrs - base, 0), Math.max(target - base, 0));
  const overHrs = Math.max(hrs - target, 0);
  const label = overHrs > 0 ? 'overtime (x2 zone)' : stretchHrs > 0 ? 'stretch (x1.5 zone)' : 'base';
  return {
    baseHrs, stretchHrs, overHrs, label, target,
    topUp: Math.round((stretchHrs * 0.5 + overHrs * 1.0) * pointsPerHour),
  };
}

export function fmtHours(hours) {
  const h = Math.max(0, Number(hours) || 0);
  const whole = Math.floor(h);
  const mins = Math.round((h - whole) * 60);
  return mins ? `${whole}h ${mins}m` : `${whole}h`;
}

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- the module ----------

registerModule(
    // `server`, and this is the same value the absent default already produced - declared so it
    // is a statement rather than a silence. Measured 2026-09-05 with every handle rejecting:
    // it mounts and renders, but it renders ZEROS. Its whole job is showing what was recorded,
    // so without the platform it is running and useless, which is precisely what `server`
    // means for the recovery ladder.
  { type: 'quests', title: 'Quests',
    dependsOn: 'server', description: 'Points, tasks and rewards', settings: QUESTS_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const now = ctx.now || (() => Date.now());

    let ledger = null;
    let tasks = DEFAULT_TASKS;
    let rewards = DEFAULT_REWARDS;
    let hoursCfg = { ...DEFAULT_HOURS };
    let pointsPerHour = 60;
    let exchangeRate = 1;         // the one setting — how much Play one School buys
    let choiceAsked = false;      // has the one-time "School only is a choice" notice been answered
    // Today's quests first: they are what changes, and what a game just moved. A page about tasks asks for those (adulting.js).
    let tab = ctx.startTab === 'tasks' ? 'tasks' : 'today';
    let goalCfg = goalConfig();
    const collecting = new Set(); // extras on their way, so a second press before the first is saved pays nothing
    let dayTimer = null;
    let dayCfg = dayConfig();
    let marking = null;           // marking time by hand: null, { what: null } (choosing what) or { what: 'Reading' } (choosing how long)
    let saving = false;           // a mark on its way, so a second press before it is saved marks nothing
    const undoing = new Set();
    let doubling = false;         // the x2 toggle, only offered on double-eligible tasks
    let pendingBuy = null;        // index of a reward awaiting its confirm tap
    let pendingBuyAt = null;      // when it was armed — MIKE_CHANGE_LIST.md §0a item 6
    let pendingBuyCurrency = null; // the currency the confirm tap was TOLD it would pay with
    let pendingEx = null;         // 'from>to:amount' of a trade awaiting its confirm tap
    let pendingBuyPrice = null;   // the price the confirm tap was TOLD (inflation can move it)
    let flash = '';
    // Inflation (row 2.40): off unless the setting is on. `sinceMs` is when it was turned on - the
    // date every price step counts from - kept in this module's own state, never in the ledger.
    let inflation = { on: false, ratePct: INFLATION_DEFAULTS.ratePct, period: INFLATION_DEFAULTS.period, sinceMs: null };
    let localSince = null;        // the start this instance wrote, until the saved row echoes it back
    const priced = () => pricedRewards(rewards, inflation, now());

    const currencies = DEFAULT_CURRENCIES;
    const el = (sel) => mount.querySelector(sel);
    let timeSpan = 'week';
    const events = () => (ledger ? ledger.events() : []);
    const balances = () => (ledger ? ledger.balances() : Object.fromEntries(currencies.map((c) => [c.id, 0])));
    const exchanges = () => exchangesAt(exchangeRate);
    const disarm = () => { pendingBuy = null; pendingBuyAt = null; pendingBuyCurrency = null; pendingEx = null; pendingBuyPrice = null; };

    // ---- actions (both APPEND; nothing is ever edited) ----

    async function logTask(i) {
      const t = tasks[i];
      if (!t) return;
      const mult = doubling && t.double ? 2 : 1;
      const res = await ledger.award({
        amount: Number(t.base) || 0,
        mult,
        type: t.type,
        source: SOURCE,
        tags: ['task'],
        note: t.task,
      }).catch((err) => { console.error('quests: log failed', err); return null; });
      flash = res
        ? (res.value >= 0 ? `+${res.value} — ${t.task}` : `${res.value} — ${t.task}`)
        : 'Could not save that — try again.';
      doubling = false;
      render();
    }

    // ---- today's quests (quest_goals.js) ----
    const today = () => dayKey(new Date(now()).toISOString());
    const goals = () => goalsToday(events(), goalCfg, today());
    async function collect(id) {
      const day = today();
      const key = questTag(id, day);
      const goal = goals().find((x) => x.id === id);
      if (!goal?.finished || goal.collected || collecting.has(key) || !(goalCfg.bonus > 0)) return;
      collecting.add(key);
      render();
      const res = await ledger.award({ amount: goalCfg.bonus, type: 'Bonus', source: SOURCE, tags: [QUEST_TAG, key], note: `Quest: ${goal.say}` })
        .catch((err) => { console.error('quests: collect failed', err); return null; });
      if (!res) collecting.delete(key);
      flash = res ? `+${res.value} — ${goal.say}` : 'Could not save that — try again.';
      render();
    }

    // ---- the school day (school_day.js) ----
    async function mark(minutes, what = marking?.what) {
      if (saving || !what || !(minutes > 0)) return;
      saving = true;
      const res = await ledger.award(markAward(what, minutes)).catch((err) => { console.error('quests: mark failed', err); return null; });
      saving = false;
      if (res) marking = null;
      flash = res ? `${what}: ${sayMinutes(minutes)} marked` : 'Could not save that — try again.';
      render();
    }
    async function unmark(id) {
      const m = schoolDay(events(), dayCfg, today()).marked.find((x) => x.id === id);
      if (!m || undoing.has(id)) return;
      undoing.add(id);
      const res = await ledger.award(unmarkAward(m)).catch((err) => { console.error('quests: take back failed', err); return null; });
      if (!res) undoing.delete(id);
      flash = res ? `Taken back: ${m.what}, ${sayMinutes(m.minutes)}` : 'Could not save that — try again.';
      render();
    }

    // Two taps to buy: one misclick should not cost 800 points. The gap between them is
    // the one place this module shows something and times the response — see points.js's
    // header on `latencyMs`. Only the CONFIRMING tap carries it: the first tap is what
    // starts the clock, not an answer to anything yet.
    //
    // THE FIRST TAP CHOOSES THE CURRENCY AND SAYS SO ("Tap again to buy with Play points"), and
    // the confirm pays in THAT currency or not at all. If the balances moved between the taps
    // (another device, a nudge) and it no longer covers the cost, nothing is spent and the
    // flash says why — quietly paying with a different currency than the one the person
    // confirmed would be spending something they did not agree to spend.
    //
    // WITH INFLATION ON, THE PRICE IS TODAY'S (`priced()`), and the confirm pays the price the first
    // tap showed or nothing: a price that rose between the two taps (a month turned over) is said,
    // not quietly charged - the same rule as the currency.
    async function buy(i) {
      const r = priced()[i];
      if (!r) return;
      if (pendingBuy !== i) {
        const pick = chooseCurrency(r, balances(), { currencies });
        if (!pick.currency) { disarm(); flash = pick.why; render(); return; }
        disarm();
        pendingBuy = i; pendingBuyAt = now(); pendingBuyCurrency = pick.currency; pendingBuyPrice = r.cost;
        flash = `Tap again to buy with ${nameOf(pick.currency)} points — ${r.reward}`; render(); return;
      }
      const latencyMs = pendingBuyAt != null ? Math.max(0, now() - pendingBuyAt) : null;
      const cur = pendingBuyCurrency;
      const agreed = pendingBuyPrice;
      disarm();
      if (agreed != null && agreed !== r.cost) {
        flash = `The price of ${r.reward} went up from ${agreed} to ${r.cost} — nothing was spent. Tap again to buy at the new price.`;
        render(); return;
      }
      if (!cur || !((Number(balances()[cur]) || 0) >= (Number(r.cost) || 0))) {
        flash = `Not enough ${nameOf(cur)} points any more — nothing was spent.`;
        render(); return;
      }
      const res = await ledger.spend({
        amount: r.cost, currency: cur, source: SOURCE, tags: ['reward'], note: r.reward,
        ...(latencyMs != null ? { latencyMs } : {}),
      }).catch((err) => { console.error('quests: buy failed', err); return null; });
      flash = res ? `Bought ${r.reward} — ${plural(r.cost, nameOf(cur))}` : 'Could not save that — try again.';
      render();
    }

    // Trade School for Play: two taps, like buying, and for the same reason. The ledger refuses
    // anything the exchange data does not allow; the refusal is explained here, not thrown.
    async function trade(from, to, amount) {
      const key = `${from}>${to}:${amount}`;
      const verdict = checkExchange({ from, to, amount }, events(), { currencies, exchanges: exchanges() });
      if (pendingEx !== key) {
        disarm();
        if (!verdict.ok) { flash = refusal(verdict, from); render(); return; }
        pendingEx = key;
        flash = `Tap again to trade ${plural(amount, nameOf(from))} for ${plural(verdict.gets, nameOf(to))}`;
        render(); return;
      }
      disarm();
      if (!verdict.ok) { flash = refusal(verdict, from); render(); return; }
      const res = await ledger.exchange({
        from, to, amount, source: SOURCE, exchanges: exchanges(),
        note: `${nameOf(from)} for ${nameOf(to)}`,
      }).catch((err) => { console.error('quests: trade failed', err); return null; });
      flash = res
        ? `Traded ${plural(amount, nameOf(from))} for ${plural(res.gets, nameOf(to))}`
        : 'Could not trade that — nothing was changed.';
      render();
    }

    // *** SAVING A REWARD'S CURRENCIES. *** Every reward is written with an explicit `accepts`, so the
    // read-time rule in `acceptsOf` (defaults and "screen time" names) stops mattering the moment a
    // person has made a choice. The whole list is written because that is what this module's state
    // holds -- the same list the store reads.
    function saveRewards(next, extra = {}) {
      rewards = next;
      state.set({ rewards: next.map((r) => ({ ...r, accepts: acceptsOf(r, currencies) })), ...extra });
      render();
    }

    function cycleAccepts(i) {
      const r = rewards[i];
      if (!r) return;
      disarm();
      const choices = acceptChoices(currencies);
      const next = choices[(choiceIndexOf(r, currencies) + 1) % choices.length];
      saveRewards(rewards.map((x, j) => (j === i ? { ...x, accepts: next.accepts } : x)));
      flash = `${r.reward} can now be bought with ${next.label}`;
      render();
    }

    // THE ONE-TIME QUESTION (Mike, 2026-09-28: "Have it ask the first time in the store, so you know
    // it's an option"). Answering it either way records it; "let Play buy it" opens every
    // School-only reward to every currency. Not answering changes nothing: the School-only default
    // stands and the store works -- the notice is information, never a gate.
    function answerChoice(allowAll) {
      disarm();
      const all = currencies.map((c) => c.id);
      const next = allowAll
        ? rewards.map((r) => (restrictedRewards().includes(r) ? { ...r, accepts: all } : r))
        : rewards;
      choiceAsked = true;
      saveRewards(next, { currencyChoiceAsked: true });
    }

    function restrictedRewards() {
      const n = currencies.length;
      return rewards.filter((r) => acceptsOf(r, currencies).length < n);
    }

    function refusal(verdict, from) {
      if (verdict.reason === 'short') {
        return `Not enough ${nameOf(from)} points — you have ${fmtPoints(verdict.have)}. Nothing was traded.`;
      }
      if (verdict.reason === 'not-allowed') return 'That trade is not allowed.';
      return 'Nothing to trade.';
    }

    // ---- render ----

    // A currency's icon, when the data has one (a design task — null today, so nothing is drawn).
    // An image path/URL becomes an <img>; anything else (a glyph) is shown as text. Decorative
    // either way: the name beside it is what a screen reader reads.
    function iconHtml(c) {
      if (!c.icon) return '';
      const s = String(c.icon);
      return /^(https?:|data:|\/|\.)|\.(svg|png|jpe?g|webp|gif)$/i.test(s)
        ? `<img class="q-cur-icon" src="${esc(s)}" alt="">`
        : `<span class="q-cur-icon" aria-hidden="true">${esc(s)}</span>`;
    }

    function renderHeader() {
      const evs = events();
      const bal = balances(), ever = allTimeByCurrency(evs, currencies);
      // The week is counted by the same rule as the day (school_day.js), so the two bars agree.
      const hrs = minutesSince(evs, dayCfg, weekStart(now())) / 60;
      const band = hoursBand(hrs, hoursCfg, pointsPerHour);
      const pct = band.target ? Math.min(100, Math.round((hrs / band.target) * 100)) : 0;

      // Floored, not rounded -- see `fmtPoints`. A balance shown as more than can be spent is
      // a number that disagrees with the button beside it.
      el('[data-currencies]').innerHTML = currencies.map((c) =>
        `<div class="q-purse" data-currency="${esc(c.id)}">${iconHtml(c)}<b data-amount>${fmtPoints(bal[c.id] || 0)}</b>
          <span class="q-purse-words"><strong>${esc(c.name)} points</strong>${c.say ? `<span>${esc(c.say)}</span>` : ''}<span>All time: <b data-ever>${fmtPoints(ever[c.id] || 0)}</b></span></span></div>`,
      ).join('');
      el('[data-hours]').textContent = `${fmtHours(hrs)} / ${band.target}h`;
      el('[data-band]').textContent = band.label;
      el('[data-bar]').style.width = `${pct}%`;
      // Say plainly that the banding bonus is not in the balance yet.
      el('[data-topup]').textContent = band.topUp
        ? `stretch/overtime bonus not yet paid: +${band.topUp}`
        : '';

      // Where the credit went. A point earned in a game is also a minute of that subject,
      // so this is the six-subject view, not a second scoreboard.
      const subjects = ledger ? ledger.subjectsThisWeek(now()) : {};
      const rows = Object.entries(subjects).sort((a, b) => b[1] - a[1]);
      el('[data-subjects]').innerHTML = rows.length
        ? rows.map(([name, mins]) =>
            `<span class="q-subj"><b>${esc(name)}</b> ${fmtHours(mins / 60)}</span>`).join('')
        : '';
      el('[data-flash]').textContent = flash;
    }

    function renderDay() {
      if (!dayCfg.show) return '';
      if (marking) {
        const btns = marking.what
          ? MARK_MINUTES.map((n) => `<button type="button" class="q-ask-btn" data-mark-min="${n}">${esc(sayMinutes(n))}</button>`)
          : dayCfg.learning.map((w, i) => `<button type="button" class="q-ask-btn" data-mark-what="${i}">${esc(w)}</button>`);
        return `<div class="q-day" data-day role="group" aria-label="Mark learning time"><p class="q-item-name">${esc(marking.what ? `${marking.what}: how long?` : 'What did you do?')}</p>
          <div class="q-day-btns">${btns.join('')}<button type="button" class="q-ask-btn" data-mark-back>Back</button></div></div>`;
      }
      const d = schoolDay(events(), dayCfg, today());
      // Two the same are one button: the newest goes first, and pressing again takes back the one before it.
      const shown = d.marked.filter((m) => !undoing.has(m.id)).filter((m, i, all) => !all.slice(0, i).some((n) => n.what === m.what && n.minutes === m.minutes));
      const last = lastMarked(events());
      return `<div class="q-day" data-day>
        <p class="q-item-name">School day: ${esc(sayMinutes(d.minutes))} of ${esc(sayMinutes(d.need))}</p>
        <span class="q-track" role="progressbar" aria-label="School day" aria-valuemin="0" aria-valuemax="${d.need}" aria-valuenow="${Math.min(d.need, Math.floor(d.minutes))}"><i style="width:${Math.floor(d.share * 100)}%"></i></span>
        <p class="q-item-note">${d.share >= 1 ? 'Done for today.' : `${esc(sayMinutes(Math.ceil(d.left)))} to go.`}${d.parts.length ? ` ${d.parts.map((p) => `${esc(p.name)}: ${esc(sayMinutes(p.minutes))}${p.full ? ' (the most for a day)' : ''}`).join(' · ')}` : ''}</p>
        <div class="q-day-btns"><button type="button" class="q-collect" data-mark>Mark learning time</button>
          ${last ? `<button type="button" class="q-ask-btn" data-mark-again>Add ${esc(last.what)}, ${esc(sayMinutes(last.minutes))}</button>` : ''}
          ${shown.map((m) => `<button type="button" class="q-ask-btn" data-unmark="${esc(m.id)}">Take back ${esc(m.what)}, ${esc(sayMinutes(m.minutes))}</button>`).join('')}</div></div>`;
    }

    function renderToday() { return renderDay() + (marking ? '' : renderGoals()); }

    function renderGoals() {
      const list = goals();
      if (!list.length) return '<p class="q-empty">No quests are set. Choose some in this panel’s settings.</p>';
      return `<div class="q-list">${list.map((x) => {
        const got = x.collected || collecting.has(questTag(x.id, today()));
        const right = !x.finished ? `<span class="q-item-pts">${x.done} of ${x.need}</span>`
          : got || !goalCfg.bonus ? '<span class="q-item-pts">Done</span>'
            : `<button type="button" class="q-collect" data-collect="${esc(x.id)}" aria-label="Collect ${esc(goalCfg.bonus)} points: ${esc(x.say)}">Collect +${esc(goalCfg.bonus)}</button>`;
        return `<div class="q-item q-goal" data-goal="${esc(x.id)}" data-done="${x.finished ? 1 : 0}">
              <span class="q-item-main">
                <span class="q-item-name">${esc(x.say)}</span>
                ${x.how && !x.finished ? `<span class="q-item-note">${esc(x.how)}</span>` : ''}
                <span class="q-track" aria-hidden="true"><i style="width:${Math.round((x.done / x.need) * 100)}%"></i></span>
              </span>${right}</div>`;
      }).join('')}</div>
        <p class="q-item-note q-goal-note">New quests every day. Games on this dashboard count.</p>`;
    }

    function renderTasks() {
      const anyDouble = tasks.some((t) => t.double);
      return `
        <div class="q-toolbar">
          ${anyDouble ? `<label class="q-toggle"><input type="checkbox" data-double ${doubling ? 'checked' : ''}> x2 (with family / for Mom)</label>` : ''}
        </div>
        <div class="q-list">
          ${tasks.map((t, i) => `
            <button class="q-item" data-task="${i}" data-kind="${esc(t.type)}">
              <span class="q-item-main">
                <span class="q-item-name">${esc(t.task)}</span>
                ${t.note ? `<span class="q-item-note">${esc(t.note)}</span>` : ''}
              </span>
              <span class="q-item-pts">${t.base >= 0 ? '+' : ''}${esc(t.base)}${t.double ? '<i class="q-x2">x2</i>' : ''}</span>
            </button>`).join('')}
        </div>`;
    }

    // The trade control: one block per allowed exchange IN THE DATA (so Play -> School has no
    // control at all, because it has no row), a few fixed steps, each a real button whose label
    // says the whole trade. A step the `from` balance cannot cover is disabled and says how much
    // there is — the same convention as an unaffordable reward.
    function renderExchange(bal) {
      return exchanges().map((x) => {
        const from = x.from, to = x.to;
        const have = Number(bal[from]) || 0;
        const steps = EXCHANGE_STEPS.map((n) => {
          const key = `${from}>${to}:${n}`;
          const ok = have >= n;
          const say = `Trade ${plural(n, nameOf(from))} for ${plural(n * x.rate, nameOf(to))}`;
          return `
            <button class="q-item q-ex-step" data-exchange="${n}" data-exchange-from="${esc(from)}" data-exchange-to="${esc(to)}"
                    aria-label="${esc(ok ? say : `${say} — you have ${fmtPoints(have)}`)}" ${ok ? '' : 'disabled'}>
              <span class="q-item-main">
                <span class="q-item-name">${esc(say)}</span>
                ${ok ? '' : `<span class="q-item-note">you have ${esc(fmtPoints(have))}</span>`}
              </span>
              <span class="q-item-pts">${pendingEx === key ? 'confirm?' : '⇄'}</span>
            </button>`;
        }).join('');
        const why = have < Math.min(...EXCHANGE_STEPS)
          ? `Earn ${nameOf(from)} points to trade — you have ${fmtPoints(have)}.` : '';
        return `
          <div class="q-exchange" data-exchange-block="${esc(from)}>${esc(to)}">
            <div class="q-ex-head">Trade ${esc(nameOf(from))} for ${esc(nameOf(to))} <span>(${esc(rateLabel(x.rate))} · one way)</span></div>
            <div class="q-ex-why" data-exchange-why>${esc(why)}</div>
            <div class="q-list">${steps}</div>
          </div>`;
      }).join('');
    }

    function renderRewards() {
      const bal = balances();
      const t = now();
      const shown = priced();
      const infl = inflationLine(inflation);
      // Rewards first — buying is what the store is for; trading is below it.
      const restricted = choiceAsked ? [] : restrictedRewards();
      const notice = restricted.length ? `
        <div class="q-ask" data-ask role="note">
          <p>${esc(restricted.length === rewards.length ? 'Everything here' : restricted.map((r) => r.reward).join(', '))} can be bought with
            ${esc(restricted.map((r) => acceptChoices(currencies)[choiceIndexOf(r, currencies)].label)
              .filter((v, k, a) => a.indexOf(v) === k).join(' / '))}. That is a choice, and you can
            change it for any reward with its "Paid with" button.</p>
          <button class="q-ask-btn" data-ask-keep>Keep it that way</button>
          <button class="q-ask-btn" data-ask-allow>Let every kind of points buy them</button>
        </div>` : '';
      const choices = acceptChoices(currencies);
      return `
        ${notice}
        ${infl ? `<p class="q-inflation" data-inflation>${esc(infl)}</p>` : ''}
        <div class="q-list">
          ${shown.map((r, i) => {
            const pick = chooseCurrency(r, bal, { currencies });
            const afford = !!pick.currency;
            const paid = choices[choiceIndexOf(r, currencies)].label;
            const history = infl ? priceLine(r.baseCost, inflation, t) : '';
            return `
            <div class="q-reward-row">
            <button class="q-accepts" data-accepts="${i}" aria-label="${esc(r.reward)}: paid with ${esc(paid)}. Press to change.">Paid with: ${esc(paid)}</button>
            <button class="q-item" data-buy="${i}" data-kind="${esc(r.kind)}" ${afford ? `data-pay="${esc(pick.currency)}"` : 'disabled'}>
              <span class="q-item-main">
                <span class="q-item-name">${esc(r.reward)}</span>
                <span class="q-item-note">${esc(r.kind)}${r.note ? ' · ' + esc(r.note) : ''}${afford ? ` · pays with ${esc(nameOf(pick.currency))}` : ''}</span>
                ${history ? `<span class="q-item-note q-price-was" data-price-history>${esc(history)}</span>` : ''}
                ${afford ? '' : `<span class="q-item-why" data-why>${esc(pick.why)}</span>`}
              </span>
              <span class="q-item-pts" data-price="${esc(r.cost)}">${pendingBuy === i ? 'confirm?' : '-' + esc(r.cost)}</span>
            </button>
            </div>`;
          }).join('')}
        </div>
        ${renderExchange(bal)}`;
    }

    // ---- time (time_record.js): real time, by kind and by module, and each day's ----
    function renderTime() {
      const sums = timeSums(timeRows(timeDays(), events()), { span: timeSpan, now: now(), nameOf: (t) => getManifest(t)?.title });
      const chart = (title, rows) => {
        const said = rows.map((r) => ({ ...r, on: true, say: sayMinutes(r.value) }));
        return `<div><h3 class="q-item-name">${esc(title)}</h3>${barSvg(said, { numbered: false, valW: 250 })}
          <table class="pc-table pc-sr"><caption>${esc(title)}</caption><tbody>${said.map((r) => `<tr><th scope="row">${esc(r.label)}</th><td>${esc(r.say)}</td></tr>`).join('')}</tbody></table></div>`;
      };
      const most = Math.max(...sums.days.map((d) => d.value));
      return `<div class="q-day-btns" role="group" aria-label="Over what time">${TIME_SPANS.map(([id, label]) => `<button type="button" class="q-ask-btn" data-span="${id}" aria-pressed="${id === timeSpan}">${label}</button>`).join('')}</div>
        ${sums.total < 1 ? '<p class="q-empty">Less than a minute so far. Games, reading and videos on this dashboard count here as they are used.</p>'
    : `<p class="q-item-name" data-time-total>${esc(sayMinutes(sums.total))} in all</p><div class="q-time">${chart('By kind', sums.groups)}${chart('By module', sums.modules)}
          ${sums.days.length > 1 && most > 0 ? `<div><h3 class="q-item-name">Minutes each day</h3>${lineSvg({ buckets: sums.days }, { bars: true })}
          <table class="pc-table pc-sr"><caption>Each day</caption><tbody>${sums.days.map((d) => `<tr><th scope="row">${esc(d.key)}</th><td>${esc(sayMinutes(d.value))}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`}
        <p class="q-item-note">This is time spent, and not points or school minutes. Videos and reading are counted on this device only, from January 2, 2027. Which video or card it was is not kept here.</p>`;
    }

    function renderLog() {
      const evs = [...events()].reverse().slice(0, 40);
      if (!evs.length) return `<p class="q-empty">Nothing logged yet. Finish a sprint on the Focus timer or tap a task.</p>`;
      return `
        <table class="q-log">
          <thead><tr><th>When</th><th>What</th><th>Base</th><th>x</th><th>Points</th></tr></thead>
          <tbody>
            ${evs.map((e) => {
              const d = e.data || {};
              const when = new Date(e.created_at);
              const stamp = Number.isNaN(when.getTime()) ? '' :
                `${when.getMonth() + 1}/${when.getDate()} ${shownTime(`${when.getHours()}:${String(when.getMinutes()).padStart(2, '0')}`)}`;
              const v = pointsValue(e);
              // A trade reads as a trade; everything else names the currency it landed in (or,
              // for a purchase, the one it was paid from) beside its source.
              const x = d.type === EXCHANGE_TYPE ? exchangeParts(e) : null;
              const what = x
                ? `Traded ${fmtAmount(x.amount)} ${nameOf(x.from)} for ${fmtAmount(x.amount * x.rate)} ${nameOf(x.to)}`
                : (d.note || d.source || '');
              const curTag = d.type === EXCHANGE_TYPE ? '' : nameOf(currencyOf(e, currencies)) + (insideValue(e) > 0 ? ` and ${nameOf(INSIDE_CURRENCY)}` : '');
              return `<tr data-kind="${esc(d.type || '')}">
                <td>${esc(stamp)}</td>
                <td>${esc(what)}${curTag ? `<span class="q-cur-tag">${esc(curTag)}</span>` : ''}<span class="q-src">${esc(d.source || '')}</span></td>
                <td>${esc(d.own ?? d.amount)}</td>
                <td>${esc(d.mult)}</td>
                <td class="${v < 0 ? 'q-neg' : 'q-pos'}">${v >= 0 ? '+' : ''}${fmtPoints(v)}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>`;
    }

    // Pressed with a key, the button that was pressed is drawn over: the keyboard goes on from the next one.
    function focusIn(sel) { if (document.activeElement === document.body || mount.contains(document.activeElement)) el(sel)?.focus({ preventScroll: true }); }

    function render() {
      if (!mount.querySelector('.quests')) return;

      for (const b of mount.querySelectorAll('[data-tab]')) {
        b.classList.toggle('on', b.dataset.tab === tab);
      }
      el('[data-panel]').innerHTML =
        tab === 'today' ? renderToday() :
        tab === 'tasks' ? renderTasks() :
        tab === 'rewards' ? renderRewards() :
        tab === 'time' ? renderTime() :
        renderLog();

      renderHeader();

      const dbl = el('[data-double]');
      if (dbl) dbl.addEventListener('change', (e) => { doubling = e.target.checked; });
      for (const b of mount.querySelectorAll('[data-task]')) {
        b.addEventListener('click', () => logTask(Number(b.dataset.task)));
      }
      for (const b of mount.querySelectorAll('[data-span]')) {
        b.addEventListener('click', () => { timeSpan = b.dataset.span; render(); focusIn(`[data-span="${timeSpan}"]`); });
      }
      for (const b of mount.querySelectorAll('[data-collect]')) {
        b.addEventListener('click', () => collect(b.dataset.collect));
      }
      el('[data-mark]')?.addEventListener('click', () => { marking = { what: null }; flash = ''; render(); focusIn('[data-mark-what]'); });
      el('[data-mark-back]')?.addEventListener('click', () => { const step = !!marking?.what; marking = step ? { what: null } : null; render(); focusIn(step ? '[data-mark-what]' : '[data-mark]'); });
      for (const b of mount.querySelectorAll('[data-mark-what]')) {
        b.addEventListener('click', () => { marking = { what: dayCfg.learning[Number(b.dataset.markWhat)] }; render(); focusIn('[data-mark-min]'); });
      }
      for (const b of mount.querySelectorAll('[data-mark-min]')) {
        b.addEventListener('click', () => { mark(Number(b.dataset.markMin)).then(() => focusIn('[data-mark]')); });
      }
      el('[data-mark-again]')?.addEventListener('click', () => { const l = lastMarked(events()); if (l) mark(l.minutes, l.what).then(() => focusIn('[data-mark]')); });
      for (const b of mount.querySelectorAll('[data-unmark]')) {
        b.addEventListener('click', () => { unmark(Number(b.dataset.unmark)).then(() => focusIn('[data-mark]')); });
      }
      for (const b of mount.querySelectorAll('[data-buy]')) {
        b.addEventListener('click', () => buy(Number(b.dataset.buy)));
      }
      for (const b of mount.querySelectorAll('[data-accepts]')) {
        b.addEventListener('click', () => cycleAccepts(Number(b.dataset.accepts)));
      }
      el('[data-ask-keep]')?.addEventListener('click', () => answerChoice(false));
      el('[data-ask-allow]')?.addEventListener('click', () => answerChoice(true));
      for (const b of mount.querySelectorAll('[data-exchange]')) {
        b.addEventListener('click', () =>
          trade(b.dataset.exchangeFrom, b.dataset.exchangeTo, Number(b.dataset.exchange)));
      }
    }

    return {
      init() {
        mount.innerHTML = `<link rel="stylesheet" href="${esc(new URL('../charts.css', import.meta.url).href)}">
          <div class="quests">
            <div class="q-head" data-currencies></div>
            <div class="q-hours">
              <div class="q-hours-row"><span data-hours>0h / 25h</span><span class="q-band" data-band></span></div>
              <div class="q-track"><i data-bar></i></div>
              <div class="q-topup" data-topup></div>
              <div class="q-subjects" data-subjects></div>
            </div>
            <div class="q-flash" data-flash></div>
            <div class="q-tabs">
              <button class="q-tab on" data-tab="today">Today</button>
              <button class="q-tab" data-tab="tasks">Tasks</button>
              <button class="q-tab" data-tab="rewards">Rewards</button>
              <button class="q-tab" data-tab="time">Time</button>
              <button class="q-tab" data-tab="log">Log</button>
            </div>
            <div class="q-panel" data-panel></div>
          </div>`;

        for (const b of mount.querySelectorAll('[data-tab]')) {
          b.addEventListener('click', () => { tab = b.dataset.tab; marking = null; disarm(); flash = ''; render(); });
        }

        ledger = createPointsLedger({ makeEvents: ctx.makeEvents, bus });
        ledger.subscribe(() => render());
        ledger.load().then(() => ledger.startPolling()).catch(() => {});

        // THE LIVE NUDGE. Any source publishing `points/award` — the sprint timer, a game,
        // a future companion — refreshes this dashboard immediately instead of at the next
        // poll. We only REFRESH here; we never append, or the points would double-count.
        bus.subscribe(POINTS_TOPIC, () => { ledger.load().catch(() => {}); });

        // A named task can also be logged from anywhere on the bus (a button, a game, an AI).
        bus.subscribe('quests/log', (payload) => {
          const name = typeof payload === 'string' ? payload : payload && payload.task;
          const i = tasks.findIndex((t) => t.task === name);
          if (i >= 0) logTask(i);
        });

        state.subscribe((s) => {
          const snap = s || {};
          goalCfg = goalConfig(snap);
          dayCfg = dayConfig(snap);
          tasks = Array.isArray(snap.tasks) && snap.tasks.length ? snap.tasks : DEFAULT_TASKS;
          rewards = Array.isArray(snap.rewards) && snap.rewards.length ? snap.rewards : DEFAULT_REWARDS;
          hoursCfg = {
            hoursPerDay: Number(snap.hoursPerDay) || DEFAULT_HOURS.hoursPerDay,
            schoolDays: Number(snap.schoolDays) || DEFAULT_HOURS.schoolDays,
            stretchHours: Number(snap.stretchHours) || DEFAULT_HOURS.stretchHours,
          };
          pointsPerHour = Number(snap.pointsPerHour) || 60;
          const rate = Number(snap.exchangeRate);
          exchangeRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
          choiceAsked = snap.currencyChoiceAsked === true;
          // INFLATION. Turned on with no start date: the start is NOW, written once. Turned off:
          // the start is cleared, so turning it on again starts from the list prices rather than
          // jumping to wherever the old clock had got to.
          const on = snap.inflation === true;
          const saved = snap.inflationSince != null && Number.isFinite(Number(snap.inflationSince))
            ? Number(snap.inflationSince) : null;
          let sinceMs = null;
          if (on) {
            sinceMs = saved ?? localSince;
            if (sinceMs == null) { sinceMs = localSince = now(); state.set({ inflationSince: sinceMs }); }
          } else {
            localSince = null;
            if (snap.inflationSince != null) state.set({ inflationSince: null });
          }
          inflation = {
            on,
            ratePct: Number(snap.inflationRate) || INFLATION_DEFAULTS.ratePct,
            period: INFLATION_PERIODS.includes(snap.inflationPeriod) ? snap.inflationPeriod : INFLATION_DEFAULTS.period,
            sinceMs,
          };
          render();
        });

        render();
        // Midnight: a panel left open shows the new day's quests by itself.
        const t = new Date(now());
        const toMidnight = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, 0, 0, 1) - t;
        dayTimer = setTimeout(function turn() { render(); dayTimer = setTimeout(turn, 24 * 3600 * 1000); }, Math.max(1000, toMidnight));
      },

      onResize() {},
      onHide() { state.flush(); },
      destroy() { clearTimeout(dayTimer); if (ledger) { ledger.destroy(); ledger = null; } },
    };
  },
);
