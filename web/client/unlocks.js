// unlocks.js — THE NIMROD GAME: two switches (Game on/off, Learning on/off), what is locked while the game is
// on, and how a thing is unlocked (points, a free single unlock, or turning the game off). Nimrod's node A
// (nimrod_guide_data.js `mode`) is where somebody meets it; Home's Add and Switch trays (modules.html) and the
// library (library.js) are where it gates; the settings page drawn here ("Nimrod Game") is where it is changed.
//
// Mike, 2026-10-02: *"Start using the site in game or learning mode (being game mode with separate
// education points) ... It would add a scoreboard somewhere and you would start getting points for doing
// things in the tutorial, and as a default everything you can build with is not unlocked, but mention that
// is just for the game's sake and they can switch to sandbox mode as far as unlocks go. When introducing
// points say that they have no real world value and we do not sell any form of coins or other
// microtransactions. Individual items should also be available for unlocks, if you don't want to use the
// points, but don't want to go to sandbox mode. Items can also be bought with the credit system we were
// going to have for points. It would also open up the Nimrod Game settings menu in the settings menu
// window ... If it's closed suggest opening it again or going to the tutorial dashboard."*
//
// Mike, 2026-10-03, and it REPLACES the one three-way mode the file had the day before: *"Learning and game
// shouldn't be mutually exclusive. Learning just adds a second type of points. In game mode all the points
// would just be the game points."*
//
// =====================================================================================================
// THE DECISIONS, each argued, each a default (Rule 1) and on Mike's list:
//
// 1. TWO SWITCHES ON THE PROFILE'S `settings` DOCUMENT (`gameOn`, `learningOn`), BOTH OFF BY DEFAULT.
//    WHERE: the same reserved per-profile document theme and the lesson Quest/Sandbox switch already live
//    in (lessons.js PROFILE_SETTINGS_KEY argues that seam). The points ledger and the unlock log are
//    per-profile streams too, so the switches, the points they pay into and what has been unlocked can never
//    disagree. COST, stated: a person with several dashboards has switches per dashboard (the points
//    ledger's own scope); a person-wide setting is the "person level" the settings chain names, later.
//    GAME OFF IS SANDBOX (everything addable, no locks), and it is the default: (a) register 257.2,
//    "Sandbox is default for new profiles", is Mike's ruling for the lesson gate, and two defaults that
//    disagree would be a trap; (b) a default of game on would lock things on every screen that exists the
//    day this ships, including screens set up for somebody who cannot press "unlock"; (c) Mike: "start
//    using the site in game or learning mode" — something you start, i.e. opt in. LEARNING OFF by default
//    for the same reason (c), and because the tour pays nothing to somebody who never opted in (7).
//
// 1a. MIGRATION (2026-10-03). The day before, the profile stored ONE `gameMode`: 'game' | 'learning' |
//    'sandbox'. It is READ as the switches, never rewritten: 'game' -> game on, learning off; 'learning' ->
//    both on (it was "game mode with separate education points"); 'sandbox' -> both off. A switch written
//    since wins over the old mode, switch by switch. Read-time, like settings_fields.js's `legacy`: nothing
//    in storage moves until the person changes something, and a profile nobody touches keeps meaning what
//    it meant. The first change writes BOTH switches, so from then on the old key is simply not consulted.
//
// 2. THE UNIT OF UNLOCK IS A MODULE TYPE ("module:<type>"), first. "Things you can build with" are modules,
//    scenes/rooms and bricks; modules first because: (a) they are the one thing with ONE add path (Home's
//    Add tray, and the Switch tray that adds in place) and a catalog to explain them from; (b) scenes are
//    also what a person picks for comfort and for less motion (a still scene, reduced motion), and locking
//    the calm option behind a game is the wrong trade; (c) bricks are published open models — printable
//    parts the site gives away — and a game lock on something given away is a lie about what it costs.
//    The key carries its kind so scenes ("scene:<id>") can join later as data, not a new mechanism.
//
// 3. UNLOCKS GATE ADDING, NEVER REMOVING. Nothing here can take a module off a screen, hide one, or stop
//    one running: a thing already on somebody's screen stays, whatever the switches say. Only `check()`
//    exists, and only the Add tray and the add-in-place half of a switch ask it. Changing a switch writes
//    the two switches and nothing else (the suite holds it to that).
//
// 4. THE STARTER SET (never locked): see STARTER_ITEMS, each line with its reason. Communication is in it
//    because row 2.21 says the lesson gate "never gates communication", and this gate keeps the same rule.
//
// 5. COSTS. One number for every item (`unlockCost`, default 5), and the tour pays `tourStepPoints`
//    (default 1) per step, once each. A point is the ledger's atom, "~ one small win" (points.js); a tour
//    page read is a small win. The tour is ~30 steps, so a whole tour buys about six things — a real
//    handful, not everything (about thirty are locked). A price per item is a design pass, and Mike has
//    said games may get their own currencies; one number is the honest starting point.
//
// 6. WHICH POINTS ARE WHICH — READ FROM THE LEDGER, NEVER REWRITTEN. points.js already has two currencies,
//    School and Play, derived from each award's type (a lesson pays School, Comet pays Play). The switches
//    change how that one record is COUNTED, not what was written:
//      * LEARNING OFF: "all the points would just be the game points". Game points = every currency
//        together, so the lesson's School points count toward the game too.
//      * LEARNING ON: "learning just adds a second type of points". Game points = Play; School points are
//        their own total, shown beside them.
//    WHY READ-TIME, argued. FOR writing every award as Play while learning is off: the record would say
//    plainly what each point was. AGAINST, and it wins: (a) every game and the lessons create their own
//    ledger (a dozen modules), so routing at write time would put the Nimrod Game's switches into each of
//    them; (b) a School award carries subject MINUTES that the weekly hours engine counts, and retyping it
//    as Play would drop a child's school time out of the hours; (c) a record that depends on a switch's
//    position the day it was written could not be re-counted when the person turns learning on later; read
//    time, turning learning on shows the split of everything already earned. The record keeps what
//    happened; the view is the person's choice (the same rule pointsValue's header holds for rounding).
//    The ONE thing this file writes by switch is the tour's own award (7).
//
// 7. THE TOUR PAYS ONLY WHEN THE GAME OR LEARNING IS ON. With learning on it pays School (Bonus: points.js's
//    School type is focused school time with minutes; a tour step is not a minute of a subject), with the
//    game on and learning off it pays Play. Both off is the default for everybody who never chose; a tour
//    that wrote points into the ledger of somebody who never opted in would be a record nobody asked for.
//    Games keep paying as they always have, whatever the switches — this file does not touch them. Each step
//    pays ONCE EVER (not once per switch position): otherwise flipping a switch would farm the tour.
//    LEARNING WITH THE GAME OFF STILL PAYS, AND IS SHOWN (the coordinator's question, argued). FOR no points
//    in a sandbox: sandbox means "no game". AGAINST, and it wins: Learning is its own switch, and School
//    points are their own reward — a family can want them counted without a single thing being locked.
//    Somebody who wants no points at all turns both off.
//
// 8. UNLOCKS ARE BOUGHT WITH GAME POINTS FIRST, THEN SCHOOL — `schoolUnlocks`, default ON. Argued both ways:
//      * FOR Play only: "kept apart" — School points are for school, and spending them on a game unlock
//        blurs the line learning exists to draw; and row 2.20, School points shrink only by a person's choice.
//      * AGAINST, and it wins as the default: (a) with learning on the tour pays School, so Play-only would
//        mean the tour — the main early income, ~six unlocks — buys nothing the moment learning is turned
//        on: turning on the switch that "just adds a second type of points" would take spending away;
//        (b) points.js already lets School be traded 1:1 for Play (DEFAULT_EXCHANGES), so Play-only is only
//        a detour through the reward store, not a wall; (c) row 2.20 is kept: a purchase is two presses,
//        the person's choice, and nothing happens if nobody presses again.
//    Game points are spent first so School is touched only for what is left. "School points can unlock: No"
//    is one setting away for the family that wants School kept for school rewards. With learning off the
//    setting changes nothing: there are no School points to keep apart.
//    "THE CREDIT SYSTEM WE WERE GOING TO HAVE FOR POINTS" IS points.js's CURRENCIES; buying is
//    `ledger.spendFrom()`, the reward store's own record. It is a point SINK ("We need some kind of point sink").
//
// 6-8 SINCE 2027-01-02 (Mike: points that "work outside of the Nimrod system, and then interior points being points that you can use for unlocks"):
//    the two are OUTSIDE (School above) and INSIDE (Play), apart whether learning is on or off, and spending one leaves the other alone.
//      * Game points are the inside points. Every game pays them, a learning game beside its outside ones, so what decision 8(a) feared (learning on,
//        and nothing to unlock with) does not happen, and `schoolUnlocks` starts OFF. Turned on, it does what 8 says.
//      * The tour pays inside points, whichever switch is on: it is about the site.
//      * With learning off the outside points are kept and not shown on the card. What was earned before that day counts as both, so no number
//        got smaller and nothing locked again (points.js `saysNoInside`).
//
// 9. THINGS EARNED BY PLAYING (2026-12-24, row 2.754): unlockables.js lists them (a baton to hold, a piece of track for a
//    room). The same question (`check`), the same switch (game off is sandbox, all open) and the same free unlock; they
//    are earned by a game's counts (`played`), not bought. Kept on the PERSON when the host gives `personId` and
//    `makePersonState`, else on this dashboard. Counted with the game OFF too, so turning it on later loses nothing.
// =====================================================================================================

import { POINTS_DISCLAIMER } from './nimrod_guide_data.js';
import { forWhoever, personOf, whenPersonKnown } from './person_known.js';
import { createPointsLedger, allTimeByCurrency, fmtPoints, planSpend, pointsEvents,
         DEFAULT_CURRENCIES } from './points.js';
import { PROFILE_SETTINGS_KEY } from './lessons.js';
import { CATALOG, isOffered } from './modules_catalog.js';
import { createScoreSource } from './score_source.js';
import { UNLOCKABLES, unlockableOf, unlockableKeys, EARNED_KEY, earnedKeys, withPlayed, withFree } from './unlockables.js';
import { REVIEW_POINT_DEFAULTS, REVIEW_POINT_CHOICES, REVIEW_POINT_ROWS, reviewPointPrefs } from './review_points.js';

export { POINTS_DISCLAIMER };

// ---------- the two switches (decision 1) ----------
export const GAME_ON_KEY = 'gameOn';
export const LEARNING_ON_KEY = 'learningOn';
export const DEFAULT_FLAGS = Object.freeze({ game: false, learning: false });

// ---------- the old three-way mode, read as the switches (decision 1a) ----------
export const GAME_MODE_KEY = 'gameMode';                       // the key the old mode was saved under
export const GAME_MODES = Object.freeze(['game', 'learning', 'sandbox']);
export const DEFAULT_GAME_MODE = 'sandbox';
export const LEGACY_MODE_FLAGS = Object.freeze({
  game: Object.freeze({ game: true, learning: false }),
  learning: Object.freeze({ game: true, learning: true }),     // "game mode with separate education points"
  sandbox: Object.freeze({ game: false, learning: false }),
});

const isBool = (v) => typeof v === 'boolean';
/** The switches in force: each switch's own key, else the old mode, else off. Pure; reading never writes. */
export function gameFlagsFrom(values) {
  const v = values && typeof values === 'object' ? values : {};
  const old = LEGACY_MODE_FLAGS[v[GAME_MODE_KEY]] || DEFAULT_FLAGS;
  return {
    game: isBool(v[GAME_ON_KEY]) ? v[GAME_ON_KEY] : old.game,
    learning: isBool(v[LEARNING_ON_KEY]) ? v[LEARNING_ON_KEY] : old.learning,
  };
}
/** Has this profile ever chosen? Either switch saved, or a real old mode. (Presence counts, settings_fields.js.) */
export const modeChosen = (values) => !!values && (isBool(values[GAME_ON_KEY]) || isBool(values[LEARNING_ON_KEY])
  || GAME_MODES.includes(values[GAME_MODE_KEY]));
/** The old name for a combination, for callers that still ask for a mode (library.js, modules.html). Learning on
 *  with the game off has no old name: as a gate it is sandbox, which is what those callers ask about. */
export const modeOfFlags = (f) => (f && f.game ? (f.learning ? 'learning' : 'game') : 'sandbox');
export const gameModeFrom = (values) => modeOfFlags(gameFlagsFrom(values));

// What the old three-way `setMode` writes (the library's select, the "switch to sandbox" escape in a lock).
// 'sandbox' turns the GAME off and leaves learning alone, argued: the escape is "unlock everything", and
// unlocking has nothing to do with whether School points are counted. 'game' turns learning off, so a
// three-way select that shows "Game" reads back as "Game".
export const SET_MODE_PATCHES = Object.freeze({
  game: Object.freeze({ game: true, learning: false }),
  learning: Object.freeze({ game: true, learning: true }),
  sandbox: Object.freeze({ game: false }),
});
// What a guide `game-mode` act sets: ONE switch each. The guide's list (nimrod_guide_data.js GAME_MODES) must
// be keys of this; the suite checks it.
export const GAME_ACTS = Object.freeze({
  game: Object.freeze({ game: true }),
  sandbox: Object.freeze({ game: false }),
  learning: Object.freeze({ learning: true }),
  'learning-off': Object.freeze({ learning: false }),
});
const asFlags = (flagsOrMode) => (typeof flagsOrMode === 'string'
  ? (LEGACY_MODE_FLAGS[flagsOrMode] || DEFAULT_FLAGS)
  : { ...DEFAULT_FLAGS, ...(flagsOrMode || {}) });

// ---------- the settings (Rule 1: each a person's choice) ----------
export const GAME_SETTINGS_KEY = 'nimrodGame';
export const GAME_DEFAULTS = Object.freeze({
  tourStepPoints: 1,        // decision 5
  unlockCost: 5,            // decision 5
  freeUnlocks: true,        // Mike: "Individual items should also be available for unlocks, if you don't want to use the points"
  schoolUnlocks: false,     // decision 8, as it is since 2027-01-02
  // Points for reviewing questions (Mike, 2026-10-06): review_points.js argues each number. Kept here, beside the
  // tour's, because they are the same kind of thing — what the screen's points pay for — and this page is where
  // those are changed.
  ...REVIEW_POINT_DEFAULTS,
});
export const TOUR_STEP_CHOICES = Object.freeze([0, 1, 2, 5]);
export const UNLOCK_COST_CHOICES = Object.freeze([1, 2, 5, 10, 20, 50]);
export function gameSettingsFrom(values) {
  const raw = (values && values[GAME_SETTINGS_KEY]) || {};
  const n = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);
  return {
    tourStepPoints: n(raw.tourStepPoints, GAME_DEFAULTS.tourStepPoints),
    unlockCost: Math.max(1, n(raw.unlockCost, GAME_DEFAULTS.unlockCost)),
    freeUnlocks: isBool(raw.freeUnlocks) ? raw.freeUnlocks : GAME_DEFAULTS.freeUnlocks,
    schoolUnlocks: isBool(raw.schoolUnlocks) ? raw.schoolUnlocks : GAME_DEFAULTS.schoolUnlocks,
    ...reviewPointPrefs(raw),
  };
}

// ---------- which points are which (decisions 6-8) ----------
// The same name as the Quests panel's, because it is the same number.
export const GAME_POINTS_LABEL = 'Inside points';
const currencyName = (id, currencies = DEFAULT_CURRENCIES) => {
  const c = (currencies || []).find((x) => x.id === id);
  return `${c ? c.name : id} points`;
};
// The game's own currency and School's, by id (points.js DEFAULT_CURRENCIES).
const PLAY = 'play';
const SCHOOL = 'school';

/** What the tour pays, by the switches (decision 7): `{ type, currency }` or null. */
export function tourPayFor(flags) {
  const f = asFlags(flags);
  if (f.game || f.learning) return { type: 'Play', currency: PLAY };
  return null;
}
/** What an unlock is paid with (decision 8): `{ currencies, label }` in spending order, or null (game off). */
export function unlockPool(flags, prefs = GAME_DEFAULTS) {
  const f = asFlags(flags);
  if (!f.game) return null;
  const p = { ...GAME_DEFAULTS, ...(prefs || {}) };
  return p.schoolUnlocks ? { currencies: [PLAY, SCHOOL], label: 'points' } : { currencies: [PLAY], label: GAME_POINTS_LABEL };
}
/** "Game points" / "points": what an unlock's price is in. Takes the switches, or an old mode name. */
export function poolLabel(flagsOrMode, prefs = GAME_DEFAULTS) {
  const pool = unlockPool(asFlags(flagsOrMode), prefs);
  return pool ? pool.label : 'points';
}

/** Everything ever earned into one currency (points.js `allTimeByCurrency`): "spending a reward is not something to see a number drop for"
 *  (modules/scoreboard.js). */
export const earnedIn = (events, currency, currencies = DEFAULT_CURRENCIES) => allTimeByCurrency(events, currencies)[currency] || 0;
const spendable = (balances, list) => (list || []).reduce((s, c) => s + Math.max(0, Number(balances && balances[c]) || 0), 0);

/**
 * THE CARD'S NUMBERS (pure). `{ label, value, detail, parts: [{ label, value }], balance }`, or null when both
 * switches are off. `value` is the headline the scoreboard shows big; `detail` is its one line under it, and
 * with learning on it names BOTH totals.
 *   game on,  learning off: inside points
 *   game on,  learning on:  inside points (headline), outside points beside them
 *   game off, learning on:  outside points alone
 */
export function scoreFor(flags, events = [], { prefs = GAME_DEFAULTS, balances = null, currencies = DEFAULT_CURRENCIES } = {}) {
  const f = asFlags(flags);
  if (!f.game && !f.learning) return null;
  const school = { label: currencyName(SCHOOL, currencies), value: earnedIn(events, SCHOOL, currencies) };
  if (!f.game) return { label: school.label, value: school.value, detail: school.label, parts: [school], balance: 0 };
  const pool = unlockPool(f, prefs);
  const bal = spendable(balances || {}, pool.currencies);
  const game = { label: GAME_POINTS_LABEL, value: earnedIn(events, PLAY, currencies) };
  if (!f.learning) return { label: game.label, value: game.value, detail: `${GAME_POINTS_LABEL}. ${fmtPoints(bal)} to spend`, parts: [game], balance: bal };
  return { label: game.label, value: game.value,
    detail: `${game.label}: ${fmtPoints(game.value)}. ${school.label}: ${fmtPoints(school.value)}. ${fmtPoints(bal)} to spend`,
    parts: [game, school], balance: bal };
}

// ---------- items ----------
export const ITEM_KINDS = Object.freeze(['module', 'piece', 'furniture', 'hold', 'wear']);     // 'scene' is decision 2's later kind
export const moduleItem = (type) => `module:${type}`;
export const itemKind = (item) => String(item || '').split(':')[0];
export const itemId = (item) => String(item || '').split(':').slice(1).join(':');
/** The Add tray's key ('photos', 'piece:picture') as an item. */
export const itemForAddKey = (key) => (String(key || '').startsWith('piece:') ? String(key) : moduleItem(key));

// Decision 4. Never locked, whatever the switches — with the reason for each.
export const STARTER_ITEMS = Object.freeze({
  // The landing Home's four (dashboards.js `start`): locking what the site lands on would lock somebody
  // out of rebuilding their own first screen.
  'module:photos': 'the landing Home, and a person’s own people',
  'module:settings': 'the landing Home',
  'module:nimrod': 'the landing Home; the guide who explains all this',
  'module:devices': 'the landing Home',
  // A person's own people and voice (row 2.21: never gates communication).
  'module:personal': 'a person’s own people',
  'module:note': 'a person’s own people',
  'module:call': 'communication',
  'module:board': 'communication (the AAC board)',
  'module:music': 'a person’s own music',
  // The starter screen (modules_catalog.js STARTER_MODULES) — what a new screen already has.
  'module:youtube': 'the starter screen',
  'module:wordforge': 'the starter screen',
  'module:clock': 'the starter screen; a clock is not a reward',
  // The game's own tools.
  'module:scoreboard': 'where the game’s points are shown',
  'module:whats_new': 'what changed on the site',
  // The library (library.js) is where things are unlocked from: locking it would lock the way to unlocking.
  'module:library': 'where everything is found and unlocked',
  // bricks module (row 2.76): decision 2(c) above -- the parts are published open models, given away; a game lock
  // on the one module that shows them would be a lie about what they cost.
  'module:bricks': 'the Nimrod parts, which are given away',
  // The profile's old pieces (home_profile.js ADD_PIECES): a person's picture and their name.
  'piece:picture': 'a person’s own picture',
  'piece:sign': 'a person’s own name',
});
export const isStarter = (item) => Object.prototype.hasOwnProperty.call(STARTER_ITEMS, item);
/** Everything the game can lock: every catalog module that is not a starter. */
export function lockableItems(catalog = CATALOG) {
  return catalog.map((c) => moduleItem(c.type)).filter((it) => !isStarter(it));
}

// ---------- the unlock log (append-only, like lessons.js's: an unlock is earned and cannot be lost) ----------
export const UNLOCKS_STREAM = 'unlocks';
export const UNLOCK_KIND = 'unlocked';
export const UNLOCK_SOURCE = 'unlocks';          // `source` on a purchase in the points ledger
export const UNLOCK_TOPIC = 'game/unlocked';     // bus nudge (the record is the stream)
export const MODE_TOPIC = 'game/mode';           // bus nudge when a switch changes
export function unlockedFrom(events) {
  const out = new Set();
  for (const e of events || []) if (e && e.kind === UNLOCK_KIND && e.data && e.data.item) out.add(String(e.data.item));
  return out;
}

// ---------- the tour ----------
export const TOUR_SOURCE = 'nimrod-tour';
export const stepTag = (nodeId) => `step:${nodeId}`;
/** Has this tour step ever paid (whatever the switches)? Read from the ledger — the record is the only truth. */
export function tourStepPaid(events, nodeId) {
  const tag = stepTag(nodeId);
  return pointsEvents(events).some((e) => e.data && e.data.source === TOUR_SOURCE
    && Array.isArray(e.data.tags) && e.data.tags.includes(tag));
}

// ---------- THE ONE QUESTION: may this be ADDED now, and if not, why and how? (pure) ----------
//   { item, locked, reason, cost, currency, currencies, label, have, short, canBuy, canFree }
//   reason: 'sandbox' | 'starter' | 'unlocked' | 'kind' (a kind this game does not gate) | 'locked'
//   `flags` are the switches; an old caller may pass `mode` ('game' | 'learning' | 'sandbox') instead.
export function lockState(item, { flags = null, mode = DEFAULT_GAME_MODE, unlocked = new Set(), prefs = GAME_DEFAULTS,
  balances = {} } = {}) {
  const key = String(item || '');
  const p = { ...GAME_DEFAULTS, ...(prefs || {}) };
  const pool = unlockPool(flags || mode, p);
  const open = (reason) => ({ item: key, locked: false, reason, cost: 0, currency: pool ? pool.currencies[0] : null,
    currencies: pool ? [...pool.currencies] : [], label: pool ? pool.label : 'points', have: 0, short: 0, canBuy: false, canFree: false });
  if (!pool) return open('sandbox');
  if (isStarter(key)) return open('starter');
  const earned = unlockableOf(key);
  if (itemKind(key) !== 'module' && !earned) return open('kind');
  if (unlocked && unlocked.has(key)) return open('unlocked');
  // Decision 9: earned by playing, so no price. `earn` is how, for lockWords.
  if (earned) return { ...open('locked'), locked: true, earn: earned.earn.how, canFree: p.freeUnlocks !== false };
  const cost = Math.max(1, Number(p.unlockCost) || GAME_DEFAULTS.unlockCost);
  const have = spendable(balances, pool.currencies);
  return { item: key, locked: true, reason: 'locked', cost, currency: pool.currencies[0], currencies: [...pool.currencies],
    label: pool.label, have, short: Math.max(0, cost - have), canBuy: have >= cost, canFree: p.freeUnlocks !== false };
}

/** What a locked thing says: why it is locked, and every way to open it. Site copy: no names, no "her".
 *  The third argument (an old mode name) is only used when the state does not carry its own label. */
export function lockWords(state, label = 'This', mode = 'game') {
  if (!state || !state.locked) return { why: '', how: '' };
  const pts = state.label || poolLabel(mode);
  const ways = [state.earn || `use ${state.cost} ${pts} (you have ${fmtPoints(state.have)})`];
  if (state.canFree) ways.push('unlock it free');
  ways.push('turn the game off (sandbox), which unlocks everything');
  return {
    why: `${label} is locked while the game is on. That is only for the game’s sake.`,
    how: `${state.earn ? 'To earn it' : 'To add it'}: ${ways.join(', or ')}.`,
  };
}

// ---------- THE HANDLE ----------
// `makeState(key)` and `makeEvents(key, opts)` are a module's ctx.makeState / ctx.makeEvents (profile-
// scoped), or Home's equivalents for its own dashboard. Never throws into a caller: a write that fails
// rejects its own promise, and everything else reads what it has.
// Whose row of what they have earned: `who` (a module's ctx) is whoever the screen is for, and changes when that does, so nothing one
// person earns is put on another's row. `personId` is one named person for as long as the gate lives (a player, at the end of a game).
export function createUnlockGate({ makeState, makeEvents, bus = null, pollMs = 4000, makePersonState = null, personId = null, who = null } = {}) {
  if (typeof makeState !== 'function' || typeof makeEvents !== 'function') {
    throw new Error('createUnlockGate: makeState and makeEvents are required');
  }
  const settings = makeState(PROFILE_SETTINGS_KEY);
  const log = makeEvents(UNLOCKS_STREAM, { limit: 1000, pollMs });
  const ledger = createPointsLedger({ makeEvents, bus, pollMs });
  // Decision 9: the person's row of what they have earned, or this dashboard's when nobody is chosen (or offline).
  const openEarned = (pid) => {
    let row = null;
    try { row = pid && typeof makePersonState === 'function' ? makePersonState(pid, EARNED_KEY) : null; }
    catch (err) { console.error('unlocks: the person’s row', err); }
    return row || makeState(EARNED_KEY);
  };
  let earnedRow = who ? null : openEarned(personId);      // with `who`: null until theirs is read
  let polling = false;
  const subs = new Set();
  const paidHere = new Set();      // steps paid by THIS handle, before the append is back in the window
  const offs = [];
  let torn = false;

  const values = () => { try { return settings.get() || {}; } catch { return {}; } };
  const logEvents = () => { try { return (log.get() || {}).events || []; } catch { return []; } };
  const flags = () => gameFlagsFrom(values());
  const mode = () => modeOfFlags(flags());
  const prefs = () => gameSettingsFrom(values());
  const earnedDoc = () => { try { return earnedRow?.get() || {}; } catch { return {}; } };
  const unlocked = (doc = earnedDoc()) => new Set([...unlockedFrom(logEvents()), ...earnedKeys(doc)]);
  const balances = () => { try { return ledger.balances(); } catch { return {}; } };
  const events = () => { try { return ledger.events(); } catch { return []; } };
  const snapshot = () => ({ flags: flags(), mode: mode(), chosen: modeChosen(values()), prefs: prefs(), unlocked: unlocked(), balances: balances(),
    score: scoreFor(flags(), events(), { prefs: prefs(), balances: balances() }) });
  const notify = () => { if (torn) return; const s = snapshot(); for (const f of [...subs]) { try { f(s); } catch (err) { console.error('unlocks: subscriber', err); } } };
  for (const h of [settings, log, ledger, earnedRow]) {
    try { const off = h?.subscribe?.(notify); if (typeof off === 'function') offs.push(off); } catch { /* no subscribe */ }
  }
  const publish = (topic, payload) => { try { bus?.publish?.(topic, payload); } catch (err) { console.error('unlocks: publish', err); } };
  const check = (item, doc) => lockState(item, { flags: flags(), unlocked: unlocked(doc), prefs: prefs(), balances: balances() });

  const kept = who ? forWhoever(who, {
    open: openEarned,
    arrived: (row) => { earnedRow = row; if (polling) row?.startPolling?.(); notify(); return row?.subscribe?.(notify); },
    left: () => { earnedRow = null; notify(); },
  }) : null;
  let writing = Promise.resolve();      // every write of a row so far, so a row opened again reads what was just put in it
  function put(row, doc) {
    row.set({ counts: doc.counts, earned: doc.earned });
    const sent = Promise.resolve(row.flush?.());
    writing = Promise.allSettled([writing, sent]);
    return sent;
  }
  /**
   * `change(doc)` gives the new row, or null to leave it. The row is the one of whoever the screen was for WHEN THIS WAS CALLED, which is
   * when the thing was earned: it may take a moment to be read, and the screen can be somebody else's by then. Before a screen first
   * knows whose it is, it is whoever that turns out to be. It is changed only once it has been read, so nothing in it is written over.
   * Resolves true if they are still the one the screen is for, so a caller does not tell the next person what somebody else earned.
   */
  async function onTheirRow(change) {
    if (kept) {
      if (who.personKnown?.get?.().settled === false) await whenPersonKnown(who);
      const pid = personOf(who);
      await kept.ready();
      if (torn) return false;            // the panel closed before it was read
      if (personOf(who) !== pid) {
        const before = writing;
        const mine = (async () => {
          await before;
          const row = openEarned(pid);
          try {
            await row.load?.();
            const doc = change(row.get() || {});
            if (doc) { row.set({ counts: doc.counts, earned: doc.earned }); await row.flush?.(); }
          } finally { try { row.destroy?.(); } catch { /* gone */ } }
        })();
        writing = mine.catch(() => null);
        await mine;
        return false;
      }
    }
    if (!earnedRow) return false;
    const doc = change(earnedDoc());
    if (doc) await put(earnedRow, doc);
    return true;
  }

  async function writeSettings(patch) {
    settings.set(patch);
    await settings.flush?.();
    notify();
  }

  /** Change one switch or both. Writes `gameOn` AND `learningOn` and NOTHING ELSE (decisions 1a, 3).
   *  A patch with no boolean `game` or `learning` in it: null, nothing written. */
  async function setFlags(patch = {}) {
    const p = patch || {};
    if (!isBool(p.game) && !isBool(p.learning)) return null;
    const cur = flags();
    const next = { game: isBool(p.game) ? p.game : cur.game, learning: isBool(p.learning) ? p.learning : cur.learning };
    await writeSettings({ [GAME_ON_KEY]: next.game, [LEARNING_ON_KEY]: next.learning });
    publish(MODE_TOPIC, { mode: modeOfFlags(next), ...next });
    return next;
  }

  return {
    async load() {
      await Promise.allSettled([settings.load(), log.load(), ledger.load(), kept ? kept.ready() : earnedRow.load?.()]);
      notify();
      return snapshot();
    },
    flags, mode, prefs, unlocked, balances, check, snapshot, setFlags,
    chosen: () => modeChosen(values()),
    ledger: () => ledger,
    events,
    /** The old three-way choice (SET_MODE_PATCHES). Unknown mode: null, nothing written. */
    async setMode(m) {
      const patch = SET_MODE_PATCHES[m];
      if (!patch) return null;
      await setFlags(patch);
      return m;
    },
    async setPrefs(patch = {}) {
      const next = gameSettingsFrom({ [GAME_SETTINGS_KEY]: { ...prefs(), ...patch } });
      await writeSettings({ [GAME_SETTINGS_KEY]: next });
      return next;
    },
    /** A free single unlock. { ok, reason }: 'already' when it was never locked, 'free-off' when the
     *  setting is off. */
    async unlockFree(item) {
      let c = null;
      const still = await onTheirRow((doc) => {
        c = check(item, doc);
        return c.locked && c.canFree && unlockableOf(c.item) ? withFree(doc, c.item, new Date().toISOString()) : null;
      });
      if (!c) return { ok: false, reason: 'closed' };
      if (!c.locked) return { ok: true, reason: 'already' };
      if (!c.canFree) return { ok: false, reason: 'free-off' };
      const data = { item: c.item, how: 'free' };
      if (!unlockableOf(c.item)) await log.append(UNLOCK_KIND, data);
      if (still) publish(UNLOCK_TOPIC, data);
      notify();
      return { ok: true, reason: null };
    },
    /** Buy with points: { ok, reason } — 'short' when the pool cannot pay. THE UNLOCK IS WRITTEN FIRST,
     *  then the spend: if a spend's append fails, the person has the thing for less, never the points
     *  gone with nothing to show (the same direction points.js's one-event Exchange argues). */
    async buy(item, { label = '' } = {}) {
      const c = check(item);
      if (!c.locked) return { ok: true, reason: 'already' };
      if (c.earn) return { ok: false, reason: 'earn' };       // decision 9: never for points
      if (!c.canBuy) return { ok: false, reason: 'short', short: c.short };
      const data = { item: c.item, how: 'points', cost: c.cost, currency: c.currency, currencies: c.currencies };
      await log.append(UNLOCK_KIND, data);
      publish(UNLOCK_TOPIC, data);
      let paid = null;
      try {
        paid = await ledger.spendFrom({ amount: c.cost, from: c.currencies, source: UNLOCK_SOURCE,
          note: `Unlocked ${label || itemId(c.item)}`, tags: ['unlock', c.item] });
      } catch (err) { console.error('unlocks: the spend did not record (the unlock stands)', err); }
      notify();
      return { ok: true, reason: null, cost: c.cost, currency: c.currency,
        paid: Array.isArray(paid) ? paid.filter(Boolean).map((r) => ({ currency: r.currency, amount: -r.amount })) : [] };
    },
    /** What a game just did (decision 9): `played('relay_run', { legs: 1 })`. Returns the items this earned, as
     *  [{ key, label, what }] (usually none, and none if the screen is somebody else's by the time it is written). Counted
     *  whatever the switches say. Call it when it happens: it is theirs from then, and it does its own waiting. */
    async played(game, counts = {}) {
      let earned = [];
      const still = await onTheirRow((doc) => { const r = withPlayed(doc, game, counts, new Date().toISOString()); earned = r.earned; return r.row; });
      if (!still) return [];
      for (const key of earned) publish(UNLOCK_TOPIC, { item: key, how: 'played' });
      notify();
      return earned.map((key) => ({ key, label: UNLOCKABLES[key].label, what: UNLOCKABLES[key].what }));
    },
    /** The row itself (counts and what was earned), for a game that shows how far along somebody is. */
    earnedRow: () => earnedDoc(),
    /** One tour step: pays `tourStepPoints` once ever, by the switches (decision 7). Returns the award
     *  (with `label`, the points it was paid in) or null. */
    async payTourStep(nodeId) {
      if (!nodeId) return null;
      const pay = tourPayFor(flags());
      const amount = prefs().tourStepPoints;
      if (!pay || !(amount > 0)) return null;
      if (paidHere.has(nodeId) || tourStepPaid(ledger.events(), nodeId)) return null;
      paidHere.add(nodeId);
      try {
        const r = await ledger.award({ amount, type: pay.type, source: TOUR_SOURCE,
          tags: ['tour', stepTag(nodeId)], note: `Nimrod tour: ${nodeId}` });
        return r ? { ...r, label: pay.currency === SCHOOL ? currencyName(SCHOOL) : GAME_POINTS_LABEL } : r;
      } catch (err) { paidHere.delete(nodeId); console.error('unlocks: tour step', err); return null; }
    },
    /** The card's numbers (scoreFor), or null when both switches are off. */
    score() { return scoreFor(flags(), events(), { prefs: prefs(), balances: balances() }); },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    startPolling() { polling = true; try { settings.startPolling?.(); log.startPolling?.(); ledger.startPolling(); earnedRow?.startPolling?.(); } catch { /* offline */ } },
    destroy() {
      torn = true;
      subs.clear();
      for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
      kept?.destroy();
      for (const h of [settings, log, ledger, kept ? null : earnedRow]) { try { h?.destroy?.(); } catch { /* gone */ } }
    },
  };
}

// ---------- the scoreboard card ----------
// "It would add a scoreboard somewhere." The scoreboard is ONE module (row 2.40: "we probably have a bunch
// of modules drawing their own scoreboards. We shouldn't have that"), so the game does not draw its own: it
// PUBLISHES its score on the score contract (score_source.js) and, when a switch is turned on, puts a card
// following that score on the profile's shared scoreboard row — so every Scoreboard panel on the dashboard
// shows it. The card's shape is modules/scoreboard.js `newCounter` for a followed source (the suite checks
// the two still agree; importing the module here would register it as a side effect of loading Nimrod).
// BOTH TOTALS, with learning on: the headline is the game points and the card's line under it names both
// (scoreFor's `detail`) — the score contract's own `detail` slot, so modules/scoreboard.js needs no change.
export const GAME_SCORE_SOURCE = 'nimrod-game';
export const GAME_SCORE_CARD_LABEL = 'Nimrod Game';
export const SCOREBOARD_ROW = 'scoreboard';      // modules/scoreboard.js SCOREBOARD_STATE
export function withGameCard(counters = []) {
  const list = Array.isArray(counters) ? counters.filter((c) => c && c.id) : [];
  if (list.some((c) => c.source === GAME_SCORE_SOURCE)) return null;     // already there: nothing to write
  const ids = new Set(list.map((c) => c.id));
  let i = list.length + 1;
  while (ids.has(`c${i}`)) i += 1;
  return [...list, { id: `c${i}`, label: GAME_SCORE_CARD_LABEL, value: 0, target: null, period: 'none',
    periodKey: null, last: null, source: GAME_SCORE_SOURCE }];
}
export async function ensureGameCard(makeState) {
  if (typeof makeState !== 'function') return false;
  let row = null;
  try {
    row = makeState(SCOREBOARD_ROW);
    await row.load();
    const next = withGameCard((row.get() || {}).counters);
    if (!next) return false;
    row.set({ counters: next });
    await row.flush?.();
    return true;
  } catch (err) { console.error('unlocks: scoreboard card', err); return false; }
  finally { try { row?.destroy?.(); } catch { /* gone */ } }
}

// ---------- NIMROD'S NODE-A HOOK ----------
// What modules/nimrod.js calls (four lines there): `arrive(node)` on every FORWARD arrival (pays the tour
// step; on a node that shows the game page, checks the settings panel answered) and `act(a)` for a
// `game-mode` act (sets one switch, GAME_ACTS). Returns null when the host gives no makeState/makeEvents.
//
// THE MENU-OPEN CHECK (Mike: "make sure the settings menu is still open ... If it's closed suggest opening
// it again or going to the tutorial dashboard"). The settings panel answers SETTINGS_SHOWN_TOPIC when it is
// asked to show a page (one line in modules/settings.js); no answer within PANEL_ANSWER_MS = no panel on
// this dashboard, and Nimrod suggests the settings menu or the tutorial. 400 ms, argued: the bus is in-page
// and synchronous, so a panel that is there answers at once; the wait only covers a panel still mounting.
// It is a mechanism's timeout, not a person's preference, so it is not a setting.
export const SETTINGS_SHOWN_TOPIC = 'settings-module/shown';
export const GAME_SETTINGS_PAGE = 'sc-game';
export const PANEL_ANSWER_MS = 400;
export const PANEL_CLOSED_NOTE = 'The settings panel is not on this dashboard, so the game’s settings cannot open '
  + 'beside me. Open the settings menu (the gear on the bar, This screen tab, “Nimrod Game”). Or go to the '
  + 'tutorial dashboard, where the settings always are. Both are buttons below.';
// What Nimrod says after a switch changes: one sentence per switch, joined (flagsNote).
export const FLAG_NOTES = Object.freeze({
  gameOn: 'The game is on. This tour and the things you do earn inside points. Some things to build with are '
    + 'locked until you unlock them. A “Nimrod Game” card on the scoreboard keeps the score.',
  gameOff: 'The game is off (sandbox): everything you can build with is unlocked. Nothing you unlocked is lost if '
    + 'you turn it back on.',
  learningOn: 'Learning is on. What you learn earns outside points too. They are a second kind, kept apart from '
    + 'the inside points. The scoreboard shows both.',
  learningOff: 'Learning is off: the scoreboard shows inside points only. Outside points are still kept.',
});
export const flagsNote = (f) => {
  const x = asFlags(f);
  return `${x.game ? FLAG_NOTES.gameOn : FLAG_NOTES.gameOff} ${x.learning ? FLAG_NOTES.learningOn : FLAG_NOTES.learningOff}`;
};
// The help line for each `game-mode` act (modules/nimrod.js shows MODE_HELP[a.mode]); a key per GAME_ACTS.
export const MODE_HELP = Object.freeze({
  game: 'Turns the game on: inside points for what you do, and things to build with unlock as you go.',
  sandbox: 'Turns the game off (sandbox): everything unlocked. Learning stays as it is.',
  learning: 'Turns learning on: outside points for what you learn, shown beside the inside points.',
  'learning-off': 'Turns learning off: outside points are kept, and not shown on the scoreboard.',
});

export function createGuideGameHook(ctx, { onNote = () => {}, waitMs = PANEL_ANSWER_MS } = {}) {
  if (!ctx || typeof ctx.makeState !== 'function' || typeof ctx.makeEvents !== 'function') return null;
  let gate;
  try { gate = createUnlockGate({ makeState: ctx.makeState, makeEvents: ctx.makeEvents, bus: ctx.bus || null }); }
  catch (err) { console.error('unlocks: no game for the guide', err); return null; }
  let torn = false;
  let answers = 0;
  const offs = [];
  // `onNote(text, nodeId)`: nodeId is the step a note is about (null for a switch change), so the guide can
  // drop a note that arrives after the person has already moved on.
  const note = (t, nodeId = null) => { if (!torn && t) { try { onNote(t, nodeId); } catch (err) { console.error('unlocks: note', err); } } };
  try {
    const off = ctx.bus?.subscribe?.(SETTINGS_SHOWN_TOPIC, () => { answers += 1; });
    if (typeof off === 'function') offs.push(off);
  } catch { /* no bus */ }
  const score = createScoreSource(ctx.bus, { source: GAME_SCORE_SOURCE, label: GAME_SCORE_CARD_LABEL, instance: ctx.instanceId || null });
  const publishScore = () => {
    const s = gate.score();
    if (!s) return;
    score.set(s.value, { label: `${GAME_SCORE_CARD_LABEL}: ${s.label}`, detail: s.detail });
  };
  offs.push(gate.subscribe(publishScore));
  const ready = gate.load().catch(() => null);

  return {
    gate,
    ready: () => ready,
    /** Call BEFORE the node's auto acts run, so the panel's answer to them is counted. */
    async arrive(node) {
      if (!node || torn) return;
      const before = answers;
      const wantsPanel = (node.acts || []).some((a) => a && a.kind === 'settings-page' && a.auto && a.page === GAME_SETTINGS_PAGE);
      await ready;
      if (torn) return;
      const paid = await gate.payTourStep(node.id);
      if (wantsPanel) {
        await new Promise((r) => { setTimeout(r, Math.max(0, waitMs)); });
        if (torn) return;
        if (answers === before) { note(PANEL_CLOSED_NOTE, node.id); return; }
      }
      if (paid) note(`+${fmtPoints(paid.value)} ${paid.label || 'points'} for a new step of the tour.`, node.id);
    },
    /** A `game-mode` act: sets the ONE switch it names (GAME_ACTS). Returns true when it was one. */
    async act(a) {
      if (!a || a.kind !== 'game-mode' || torn) return false;
      await ready;
      if (torn) return true;
      try {
        const patch = GAME_ACTS[a.mode];
        if (!patch) return true;
        const f = await gate.setFlags(patch);
        if (!f) return true;
        if (f.game || f.learning) await ensureGameCard(ctx.makeState);
        publishScore();
        note(flagsNote(f));
      } catch (err) { console.error('unlocks: set a switch', err); note('That did not save. Press it again to retry.'); }
      return true;
    },
    destroy() {
      torn = true;
      for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
      try { score.destroy(); } catch { /* gone */ }
      gate.destroy();
    },
  };
}

// ---------- THE "NIMROD GAME" SETTINGS PAGE ----------
// One page, drawn here, used wherever a host calls `gameSettingsPage` (the settings PANEL's `sc-game` page, the
// settings MENU's "Nimrod Game" row): the disclaimer, the TWO SWITCHES, the numbers, the free-unlock and
// School-unlock choices, the points, and every locked thing with its two ways to unlock. A purchase is two
// presses.
//
// THE TWO SWITCHES AS settings_fields.js ROWS (GAME_MODE_FIELDS), for a host that draws rows itself: two
// `toggle`s, Game then Learning, `essential` (no level may hide whether things are locked). Read their values
// with `gameFlagValues(values)` (the old mode migrated) — NOT `fieldValue` on the raw row, which knows nothing
// of the old `gameMode` — and write a press with `gate.setFlags({ game | learning: value })`, which writes both
// keys and nothing else. The page below draws the same two rows as buttons (`gameFlagRowsHTML`).
export const GAME_MODE_FIELDS = Object.freeze([
  Object.freeze({ key: GAME_ON_KEY, label: 'Game', kind: 'toggle', default: false, level: 'essential',
    onLabel: 'On: points, and things unlock as you go', offLabel: 'Off (sandbox): everything unlocked',
    note: 'Locking is only for the game’s sake. Nothing already on a screen is ever taken off it.' }),
  Object.freeze({ key: LEARNING_ON_KEY, label: 'Learning', kind: 'toggle', default: false, level: 'essential',
    onLabel: 'On: outside points too, kept apart from the inside points', offLabel: 'Off: inside points only',
    note: 'Works with the game on or off.' }),
]);
const FLAG_OF_KEY = Object.freeze({ [GAME_ON_KEY]: 'game', [LEARNING_ON_KEY]: 'learning' });
/** `{ gameOn, learningOn }` in force, for GAME_MODE_FIELDS (the old mode migrated). */
export function gameFlagValues(values) {
  const f = gameFlagsFrom(values);
  return { [GAME_ON_KEY]: f.game, [LEARNING_ON_KEY]: f.learning };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SELECT_STYLE = 'width:100%;padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:var(--text);margin:4px 0 10px';
// The old three-way choice, for a host that still draws one (library.js's filter row). New hosts use the switches.
export const MODE_OPTIONS = Object.freeze([
  ['sandbox', 'Sandbox — the game off, everything unlocked'],
  ['game', 'Game — inside points, things unlock as you go'],
  ['learning', 'Game and learning — outside points too'],
]);
const titleOfType = (type, catalog = CATALOG) => {
  const c = catalog.find((x) => x.type === type);
  if (c && c.title) return c.title;
  return String(type).replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase());
};

/** The two switches as rows: a button each (one press flips it; a switch user reaches it), On/Off in words,
 *  `aria-pressed` for a screen reader, and the field's note under it. */
export function gameFlagRowsHTML(flags) {
  const f = asFlags(flags);
  return GAME_MODE_FIELDS.map((field) => {
    const k = FLAG_OF_KEY[field.key];
    const on = !!f[k];
    return `<div class="st-item" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 8px">
      <span class="st-label" style="flex:1 1 100%">${esc(field.label)}</span>
      <button type="button" class="st-item" data-game-flag="${esc(k)}" aria-pressed="${on ? 'true' : 'false'}">${esc(on ? field.onLabel : field.offLabel)}</button>
      <span class="st-hint" style="display:block;flex:1 1 100%">${esc(field.note)}</span>
    </div>`;
  }).join('');
}

// "Points for reviewing questions" (review_points.js): four choices, the same kind of row as the tour's. A saved
// number that is not one of the choices is still offered, so opening the page never changes it.
function reviewPointRowsHTML(prefs, opt) {
  return `<p class="st-label" style="margin-top:6px" data-review-points-rows>Reviewing questions</p>
    <p class="st-hint" style="display:block;margin:0 0 6px">A question pays the same points whether it is passed or marked wrong. Each question pays once. A review done too quickly to be a real look still counts as a review, but earns no points.</p>
    ${REVIEW_POINT_ROWS.map(([k, label, words]) => {
    const cur = Number(prefs[k]);
    const choices = REVIEW_POINT_CHOICES[k].includes(cur) ? REVIEW_POINT_CHOICES[k] : [...REVIEW_POINT_CHOICES[k], cur].sort((a, b) => a - b);
    return `<label class="st-label" for="ng-${k}">${esc(label)}</label>
    <select id="ng-${k}" data-game-pref="${k}" style="${SELECT_STYLE}">${opt(choices.map((n) => [n, words(n)]), cur)}</select>`;
  }).join('')}`;
}

export function gameSettingsHTML(snap, { armed = null, catalog = CATALOG } = {}) {
  const s = snap || {};
  const flags = s.flags ? asFlags(s.flags) : asFlags(s.mode || DEFAULT_GAME_MODE);
  const prefs = { ...GAME_DEFAULTS, ...(s.prefs || {}) };
  const balances = s.balances || {};
  const unlocked = s.unlocked || new Set();
  const pool = unlockPool(flags, prefs);
  const opt = (pairs, cur) => pairs.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`).join('');
  // (alpha.js) A module this login is not shown is not something to earn.
  const locked = [...lockableItems(catalog.filter((c) => isOffered(c.type, catalog))), ...unlockableKeys()].map((it) => lockState(it, { flags, prefs, balances, unlocked })).filter((st) => st.locked);
  const pts = pool ? pool.label : 'points';
  const rows = !pool ? '<p class="st-hint" style="display:block">The game is off (sandbox): nothing is locked.</p>'
    : !locked.length ? '<p class="st-hint" style="display:block">Everything is unlocked.</p>'
      : locked.map((st) => {
        const made = unlockableOf(st.item);
        if (made) {
          return `<div class="st-item" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center" data-locked-row="${esc(st.item)}">
          <span class="st-label" style="flex:1 1 100%">${esc(made.label)}, ${esc(made.what)} <span class="st-hint">locked. To earn it, ${esc(st.earn)}.</span></span>
          ${st.canFree ? `<button type="button" class="st-item" data-game-free="${esc(st.item)}">Unlock it free</button>` : ''}
        </div>`;
        }
        const t = titleOfType(itemId(st.item), catalog);
        const buy = armed === st.item ? `Press again: use ${st.cost} ${pts}` : `Use ${st.cost} ${pts}`;
        return `<div class="st-item" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center" data-locked-row="${esc(st.item)}">
          <span class="st-label" style="flex:1 1 100%">${esc(t)} <span class="st-hint">locked</span></span>
          <button type="button" class="st-item" data-game-buy="${esc(st.item)}" ${st.canBuy ? '' : 'disabled'}
            title="${esc(st.canBuy ? 'Two presses: the second one spends them' : `You have ${fmtPoints(st.have)}`)}">${esc(buy)}</button>
          ${st.canFree ? `<button type="button" class="st-item" data-game-free="${esc(st.item)}">Unlock it free</button>` : ''}
        </div>`;
      }).join('');
  const school = flags.learning
    ? `<p class="st-label" data-game-school>${esc(currencyName(SCHOOL))}: ${esc(fmtPoints(Math.max(0, Number(balances[SCHOOL]) || 0)))}</p>` : '';
  const schoolPref = flags.game ? `
    <label class="st-label" for="ng-school">Outside points can unlock things too</label>
    <select id="ng-school" data-game-pref="schoolUnlocks" style="${SELECT_STYLE}">${opt([['true', 'Yes, after the inside points'], ['false', 'No, inside points only']], String(prefs.schoolUnlocks))}</select>` : '';
  return `<p class="st-hint" style="display:block;margin:0 0 8px" data-game-disclaimer>${esc(POINTS_DISCLAIMER)}</p>
    ${gameFlagRowsHTML(flags)}
    ${pool ? `<p class="st-label" data-game-balance>${esc(pts === 'points' ? 'Points' : pts)}: ${esc(fmtPoints(spendable(balances, pool.currencies)))} to spend</p>` : ''}
    ${school}
    <label class="st-label" for="ng-step">Points for each new step of Nimrod’s tour</label>
    <select id="ng-step" data-game-pref="tourStepPoints" style="${SELECT_STYLE}">${opt(TOUR_STEP_CHOICES.map((n) => [n, n === 0 ? 'None' : String(n)]), prefs.tourStepPoints)}</select>
    <label class="st-label" for="ng-cost">What one unlock costs</label>
    <select id="ng-cost" data-game-pref="unlockCost" style="${SELECT_STYLE}">${opt(UNLOCK_COST_CHOICES.map((n) => [n, `${n} points`]), prefs.unlockCost)}</select>
    <label class="st-label" for="ng-free">Unlock single things free</label>
    <select id="ng-free" data-game-pref="freeUnlocks" style="${SELECT_STYLE}">${opt([['true', 'Yes'], ['false', 'No — points or sandbox only']], String(prefs.freeUnlocks))}</select>
    ${schoolPref}
    ${reviewPointRowsHTML(prefs, opt)}
    <p class="st-label" style="margin-top:6px">Locked things to build with</p>
    <div data-game-locked>${rows}</div>`;
}

const BOOL_PREFS = new Set(['freeUnlocks', 'schoolUnlocks']);
/** Draw the page into `el` against a gate (createUnlockGate), and keep it current. Returns { destroy }. */
export function mountGameSettings(el, gate, { catalog = CATALOG } = {}) {
  let armed = null;
  let torn = false;
  const draw = () => {
    if (torn || !el.isConnected) return;
    el.innerHTML = gameSettingsHTML(gate.snapshot(), { armed, catalog });
  };
  const onChange = async (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    try {
      if (t.matches('[data-game-pref]')) {
        const k = t.dataset.gamePref;
        await gate.setPrefs({ [k]: BOOL_PREFS.has(k) ? t.value === 'true' : Number(t.value) });
      }
    } catch (err) { console.error('unlocks: settings', err); }
    draw();
  };
  const onClick = async (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-game-flag],[data-game-buy],[data-game-free]') : null;
    if (!b || b.disabled) return;
    try {
      if (b.dataset.gameFlag) { armed = null; const k = b.dataset.gameFlag; await gate.setFlags({ [k]: !gate.flags()[k] }); }
      else if (b.dataset.gameFree) { armed = null; await gate.unlockFree(b.dataset.gameFree); }
      else if (armed !== b.dataset.gameBuy) { armed = b.dataset.gameBuy; }      // first press: arm
      else { const it = armed; armed = null; await gate.buy(it, { label: titleOfType(itemId(it), catalog) }); }
    } catch (err) { console.error('unlocks: unlock', err); }
    draw();
  };
  el.addEventListener('change', onChange);
  el.addEventListener('click', onClick);
  const off = gate.subscribe(draw);
  el.innerHTML = '<p class="st-hint">Loading…</p>';
  Promise.resolve(gate.load()).then(draw, draw);
  return {
    destroy() {
      torn = true; off();
      el.removeEventListener('change', onChange); el.removeEventListener('click', onClick);
    },
  };
}

/** A settings page def ({ title, render }) for a host that has the profile makers. */
export function gameSettingsPage({ makeState, makeEvents, bus = null, makePersonState = null, personId = null } = {}) {
  return {
    title: 'Nimrod Game',
    render(el) {
      let gate = null;
      try { gate = createUnlockGate({ makeState, makeEvents, bus, makePersonState, personId }); }
      catch { el.innerHTML = '<p class="st-hint">The Nimrod Game needs this screen to be signed in.</p>'; return; }
      const m = mountGameSettings(el, gate);
      // Let go when the page is gone: the next change after the menu closes finds it detached.
      const off = gate.subscribe(() => { if (!el.isConnected) { off(); m.destroy(); gate.destroy(); } });
    },
  };
}
