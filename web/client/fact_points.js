// fact_points.js — A POINT FOR A "DID YOU KNOW" SOMEBODY OPENED THEMSELVES. One rule, for every place a fact can be opened (the
// Did you know panel, a button between rounds of a game).
//
// Mike, 2026-12-24: "maybe even let that count as a point ... that would, I think, be more of a manual flipping, not if they're
// just on in the background ... if he actually went and clicked and said, okay, this is a did you know".
//
// CHECKED FIRST: the points are points.js's, and "was this already paid" is a tag on the entry, as a review's and a tour
// step's are. Nothing here keeps a record of its own.
//
// THREE RULES:
//   * ONLY ONE SOMEBODY OPENED OR MOVED TO THEMSELVES, AT WHATEVER SPEED. It is the honor system (Mike, 2027-01-02). AGAINST: holding Next earns
//     quickly. FOR: how long a card was up never showed that it was read, and a quick reader lost points for being quick. Each kind still counts
//     for at most an hour of a school day (school_day.js), and its points taper (point_rates.js).
//   * ONE THAT CAME BY ITSELF, in auto scroll or a slideshow, does not count, in history as well (the same day). For a few hours it did, for the
//     time it was up and once somebody pressed; that is gone.
//   * ONCE FOR EACH FACT, for good (the tag `fact:<id>`). AGAINST: reading one again months later is worth something too. FOR:
//     Previous and Next between two cards would pay for ever, and there are thousands of facts to get through.
//
// WHAT WAS READ is in the tag `read:<kind>`, for the day's hours (school_day.js): 'history', 'topic' (one science topic, followed), or none of
// these, which is Did you know.
//
// School points, as the word games' are: it is reading something that was checked, not an arcade game.

import { createPointsLedger, SCHOOL_TYPE } from './points.js';
import { FACT_SOURCE, READ_TAG } from './point_rates.js';
import { READ_TIME, tellTime } from './time_record.js';

export { FACT_SOURCE, READ_TAG };
export const FACT_POINTS_FIELD = Object.freeze({ key: 'factPoints', label: 'Points for each one you open yourself', kind: 'choice',
  default: 1, level: 'standard',
  options: [{ value: 0, label: 'None' }, { value: 1, label: '1' }, { value: 2, label: '2' }, { value: 5, label: '5' }],
  note: 'For a press on Next, Previous or Read it, once for each card. Cards that come by themselves do not count. The Quests panel shows the points.' });

// For the record of time spent only (time_record.js), never for points: a card left up is a minute at most, and one flicked past is not reading time.
const CARD_MS = 60000, GLANCE_MS = 5000;

/** What reading this is for the day's hours. `areas`: history_hub.js `areasOf(item)`; `chosen`: somebody picked the topic; `history`: a history panel. PURE. */
export function readingKind(areas = [], { chosen = false, history = false } = {}) {
  return chosen && areas.some((a) => a === 'science' || a === 'math') ? 'topic' : history ? 'history' : 'facts';
}

export const factTag = (id) => `fact:${id}`;
/** Whether this fact was paid for already, from the points themselves. PURE. */
export const factPaid = (events, id) => (events || []).some((e) => Array.isArray(e?.data?.tags) && e.data.tags.includes(factTag(id)));

/**
 * `points()` what one is worth now (0: nothing is paid, and nothing is asked of the server).
 * `kindOf(item)`: 'facts', 'history' or 'topic' (`readingKind`).
 * -> { opened(item)  a press brought it, or asked for it again
 *      closed()      it is not up any more, or the panel is not on the screen
 *      destroy() }
 */
export function createFactPoints({ makeEvents, bus = null, points = () => 1, kindOf = () => 'facts', clock = () => Date.now() } = {}) {
  let ledger = null;
  let loading = null;
  let dead = false;
  const paid = new Set();         // paid from here, before the points are read back
  let reading = null;             // { item, at }: the card a press brought, for the time record
  function closed() {
    const ms = reading ? clock() - reading.at : 0;
    if (ms >= GLANCE_MS) tellTime(READ_TIME + kindOf(reading.item), Math.min(CARD_MS, ms));
    reading = null;
  }
  async function pay(item) {
    const amount = Number(points()) || 0;
    if (dead || !(amount > 0) || paid.has(item.id) || typeof makeEvents !== 'function') return null;
    paid.add(item.id);
    try {
      ledger = ledger || createPointsLedger({ makeEvents, bus });
      // Read once: this panel's own payments are in `paid` from then on. (Opening it on a second screen at the same moment
      // could pay twice; a point is not worth a lock.) If the points cannot be read, nothing is paid and it may be tried again.
      loading = loading || ledger.load();
      try { await loading; } catch (err) { loading = null; throw err; }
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
      if (reading?.item.id !== item.id) { closed(); reading = { item, at: clock() }; }
      pay(item);
    },
    closed,
    // Through history still calls these until its own change is in: one that came by itself only ends the one before it.
    came: closed, there() {}, away(on) { if (on) closed(); }, asking: () => false,
    destroy() { if (!dead) closed(); dead = true; try { ledger?.destroy(); } catch { /* gone */ } ledger = null; },
  };
}
export const ASK_WORDS = '';      // Through history's line, until its own change is in
