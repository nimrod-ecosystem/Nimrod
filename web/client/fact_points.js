// fact_points.js — A POINT FOR A "DID YOU KNOW" SOMEBODY OPENED THEMSELVES. One rule, for every place a fact can be opened (the
// Did you know panel, a button between rounds of a game).
//
// Mike, 2026-12-24: "maybe even let that count as a point ... that would, I think, be more of a manual flipping, not if they're
// just on in the background ... if he actually went and clicked and said, okay, this is a did you know".
//
// CHECKED FIRST: the points are points.js's, and "was this already paid" is a tag on the entry, as a review's and a tour
// step's are. Nothing here keeps a record of its own.
//
// THREE RULES, ARGUED:
//   * ONLY SOMEBODY WHO IS THERE. `opened(item)` is a press, and pays. A card that comes by itself is `came(item)`: see below.
//   * IT HAS TO STAY UP A MOMENT (OPEN_MS). Without it, holding Next is the quickest way to earn on the whole site.
//   * ONCE FOR EACH FACT, for good (the tag `fact:<id>`). AGAINST: reading one again months later is worth something too. FOR:
//     Previous and Next between two cards would pay for ever, and there are thousands of facts to get through.
//
// A CARD THAT CAME BY ITSELF, for somebody who sits and reads while they go by (Mike, 2027-01-02: an hour a day of history "where you just pick
// a place and time and scroll through it"). It counts for the time it was up, a minute at most, and ONLY WHEN SOMEBODY PRESSES AFTERWARDS:
// a press on the panel starts it, what goes by is held, and the next press counts it. ASK_MS after the last press the panel may say so (`asking`).
// AWAY_MS after it, what was held is let go. So a page left running earns nothing for what nobody was there to read, and a panel nobody has
// pressed never asks. AGAINST a question about what went by: it can be got wrong, and it stops the reading. AGAINST a press: it proves a hand and
// not a reader. It is the lighter of the two, and one switch can do it.
//
// WHAT WAS READ is in the tag `read:<kind>`, for the day's hours (school_day.js): 'history', 'topic' (one science topic, followed), or none of
// these, which is Did you know.
//
// School points, as the word games' are: it is reading something that was checked, not an arcade game.

import { createPointsLedger, SCHOOL_TYPE } from './points.js';
import { FACT_SOURCE, READ_TAG } from './point_rates.js';
import { READ_TIME, tellTime } from './time_record.js';

export { FACT_SOURCE, READ_TAG };
// Five seconds: about the time a one-sentence fact takes to read (some 20 words, at 240 words a minute). Longer would cost a quick
// reader a point they earned; shorter pays for flipping.
export const OPEN_MS = 5000;
export const FACT_POINTS_FIELD = Object.freeze({ key: 'factPoints', label: 'Points for each one you open yourself', kind: 'choice',
  default: 1, level: 'standard',
  options: [{ value: 0, label: 'None' }, { value: 1, label: '1' }, { value: 2, label: '2' }, { value: 5, label: '5' }],
  note: 'For a press on Next, Previous or Read it, once for each card, after it has been up for a few seconds. A card that comes by itself counts for the time it was up, once somebody presses again. The Quests panel shows the points.' });

// Five minutes: about as long as five cards at a minute each, so nobody is asked at every card. Twice that before it is let go, so there are five
// whole minutes to answer in, for somebody whose press takes a while.
export const ASK_MS = 5 * 60000;
export const AWAY_MS = 2 * ASK_MS;
const CARD_MS = 60000;            // a card is a minute at most, as one opened by a press is
export const ASK_WORDS = 'Still reading? Press any button here to count these.';

/** What reading this is for the day's hours. `areas`: history_hub.js `areasOf(item)`; `chosen`: somebody picked the topic; `history`: a history panel. PURE. */
export function readingKind(areas = [], { chosen = false, history = false } = {}) {
  return chosen && areas.some((a) => a === 'science' || a === 'math') ? 'topic' : history ? 'history' : 'facts';
}

export const factTag = (id) => `fact:${id}`;
/** Whether this fact was paid for already, from the points themselves. PURE. */
export const factPaid = (events, id) => (events || []).some((e) => Array.isArray(e?.data?.tags) && e.data.tags.includes(factTag(id)));

/**
 * `points()` what one is worth now (0: nothing is paid, and nothing is asked of the server).
 * `kindOf(item)`: 'facts', 'history' or 'topic' (`readingKind`). `onAsk()`: `asking()` changed.
 * -> { opened(item)  a press brought it, or asked for it again (again while it waits changes nothing)
 *      came(item)    it came by itself
 *      there()       any other press on the panel
 *      closed()      nothing is up any more
 *      away(on)      the panel is not on the screen: what comes by is not read
 *      asking()      a press is wanted, or what went by will not count
 *      destroy() }
 */
export function createFactPoints({ makeEvents, bus = null, points = () => 1, openMs = OPEN_MS, kindOf = () => 'facts', onAsk = () => {}, clock = () => Date.now(),
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  let ledger = null;
  let timer = null;
  let waiting = null;             // the id the timer is for
  let loaded = false;
  let dead = false;
  const paid = new Set();         // paid from here, before the points are read back
  let pressedAt = null;           // the last press here (null: nobody has started, or they went away)
  let up = null;                  // { item, at }: the card that came by itself and is up now
  let held = new Map();           // id -> { item, ms }: those before it, until a press says somebody read them
  let asked = false;
  let hidden = false;
  let reading = null;             // { item, at }: the card a press brought, for the time record (not for points: those are once a card)
  const readFor = (item, ms) => { if (ms >= openMs) tellTime(READ_TIME + kindOf(item), Math.min(CARD_MS, ms)); };
  const readDone = () => { if (reading) readFor(reading.item, clock() - reading.at); reading = null; };
  const askNow = (on) => { if (asked !== on) { asked = on; try { onAsk(on); } catch (err) { console.error('fact points: ask', err); } } };
  function stopWait() {
    if (timer != null) clearTimer(timer);
    timer = null; waiting = null;
  }
  /** The card that was up by itself has gone: its time is held. */
  function settle() {
    const ms = up ? Math.min(CARD_MS, clock() - up.at) : 0;
    if (ms >= openMs && !paid.has(up.item.id)) held.set(up.item.id, { item: up.item, ms: Math.min(CARD_MS, ms + (held.get(up.item.id)?.ms || 0)) });
    up = null;
  }
  const gone = () => pressedAt == null || clock() - pressedAt >= AWAY_MS;
  function closed() { stopWait(); readDone(); settle(); }
  function came(item) {
    stopWait(); readDone(); settle();
    if (gone()) { pressedAt = null; held = new Map(); askNow(false); return; }
    if (!dead && !hidden && item?.id) up = { item, at: clock() };
    askNow(held.size > 0 && Number(points()) > 0 && clock() - pressedAt >= ASK_MS);
  }
  function there() {
    if (dead) return;
    const these = gone() ? [] : [...held.values()];
    if (gone()) up = null;
    held = new Map(); pressedAt = clock(); askNow(false);
    for (const h of these) readFor(h.item, h.ms);
    if (these.length) payHeld(these);
  }
  async function payHeld(these) {
    const each = Number(points()) || 0;
    if (dead || !(each > 0) || typeof makeEvents !== 'function') return null;
    for (const h of these) paid.add(h.item.id);
    try {
      ledger = ledger || createPointsLedger({ makeEvents, bus });
      if (!loaded) { await ledger.load(); loaded = true; }
      if (dead) return null;
      // One entry for each kind, and not one a card: the Log is for reading too.
      const kinds = new Map();
      for (const h of these) if (!factPaid(ledger.events(), h.item.id)) { const k = kindOf(h.item); kinds.set(k, [...(kinds.get(k) || []), h]); }
      for (const [kind, list] of kinds) {
        await ledger.award({ amount: Math.round(list.reduce((n, h) => n + (h.ms / CARD_MS) * each, 0) * 100) / 100, source: FACT_SOURCE, type: SCHOOL_TYPE,
          tags: [FACT_SOURCE, READ_TAG + kind, ...list.map((h) => factTag(h.item.id))], note: `Read as they came: ${list.length} ${list.length === 1 ? 'card' : 'cards'}` });
      }
      return these.length;
    } catch (err) {
      for (const h of these) paid.delete(h.item.id);
      console.error('fact points', err);
      return null;
    }
  }
  async function pay(item) {
    const amount = Number(points()) || 0;
    if (dead || !(amount > 0) || paid.has(item.id) || typeof makeEvents !== 'function') return null;
    paid.add(item.id);
    try {
      ledger = ledger || createPointsLedger({ makeEvents, bus });
      // Read once: this panel's own payments are in `paid` from then on. (Opening it on a second screen at the same moment
      // could pay twice; a point is not worth a lock.) If the points cannot be read, nothing is paid and it may be tried again.
      if (!loaded) { await ledger.load(); loaded = true; }
      if (dead || factPaid(ledger.events(), item.id)) return null;
      return await ledger.award({ amount, source: FACT_SOURCE, type: SCHOOL_TYPE, tags: [FACT_SOURCE, READ_TAG + kindOf(item), factTag(item.id)],
        note: `Did you know: ${String(item.word || item.text || item.id).slice(0, 80)}` });
    } catch (err) {
      paid.delete(item.id);
      console.error('fact points', err);
      return null;
    }
  }
  return {
    opened(item) {
      if (dead || !item?.id) return;
      // This card pays by itself below, so its time by itself is not counted as well.
      if (up?.item.id === item.id) up = null; else settle();
      there();
      if (reading?.item.id !== item.id) { readDone(); reading = { item, at: clock() }; }
      if (waiting === item.id) return;
      stopWait();
      if (!(Number(points()) > 0) || paid.has(item.id)) return;
      waiting = item.id;
      timer = setTimer(() => { timer = null; waiting = null; pay(item); }, openMs);
    },
    came, there, closed,
    away(on) { hidden = !!on; if (hidden) closed(); },
    asking: () => asked,
    destroy() { stopWait(); if (!dead) readDone(); up = null; held = new Map(); dead = true; try { ledger?.destroy(); } catch { /* gone */ } ledger = null; },
  };
}
