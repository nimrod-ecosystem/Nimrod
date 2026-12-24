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
//   * ONLY A PRESS. The caller says `opened(item)` for a press and says nothing when a card comes by itself.
//   * IT HAS TO STAY UP A MOMENT (OPEN_MS). Without it, holding Next is the quickest way to earn on the whole site.
//   * ONCE FOR EACH FACT, for good (the tag `fact:<id>`). AGAINST: reading one again months later is worth something too. FOR:
//     Previous and Next between two cards would pay for ever, and there are thousands of facts to get through.
//
// School points, as the word games' are: it is reading something that was checked, not an arcade game.

import { createPointsLedger, SCHOOL_TYPE } from './points.js';

export const FACT_SOURCE = 'didyouknow';
// Five seconds: about the time a one-sentence fact takes to read (some 20 words, at 240 words a minute). Longer would cost a quick
// reader a point they earned; shorter pays for flipping.
export const OPEN_MS = 5000;
export const FACT_POINTS_FIELD = Object.freeze({ key: 'factPoints', label: 'Points for each one you open yourself', kind: 'choice',
  default: 1, level: 'standard',
  options: [{ value: 0, label: 'None' }, { value: 1, label: '1' }, { value: 2, label: '2' }, { value: 5, label: '5' }],
  note: 'For a press on Next, Previous or Read it, once for each card, after it has been up for a few seconds. Cards that come by themselves pay nothing. The Quests panel shows the points.' });

export const factTag = (id) => `fact:${id}`;
/** Whether this fact was paid for already, from the points themselves. PURE. */
export const factPaid = (events, id) => (events || []).some((e) => Array.isArray(e?.data?.tags) && e.data.tags.includes(factTag(id)));

/**
 * `points()` what one is worth now (0: nothing is paid, and nothing is asked of the server).
 * -> { opened(item), closed(), destroy() }. `opened` again with the same item while it waits changes nothing.
 */
export function createFactPoints({ makeEvents, bus = null, points = () => 1, openMs = OPEN_MS,
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  let ledger = null;
  let timer = null;
  let waiting = null;             // the id the timer is for
  let loaded = false;
  let dead = false;
  const paid = new Set();         // paid from here, before the points are read back
  function closed() {
    if (timer != null) clearTimer(timer);
    timer = null; waiting = null;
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
      return await ledger.award({ amount, source: FACT_SOURCE, type: SCHOOL_TYPE, tags: [FACT_SOURCE, factTag(item.id)],
        note: `Did you know: ${String(item.word || item.text || item.id).slice(0, 80)}` });
    } catch (err) {
      paid.delete(item.id);
      console.error('fact points', err);
      return null;
    }
  }
  return {
    opened(item) {
      if (dead || !item?.id || waiting === item.id) return;
      closed();
      if (!(Number(points()) > 0) || paid.has(item.id)) return;
      waiting = item.id;
      timer = setTimer(() => { timer = null; waiting = null; pay(item); }, openMs);
    },
    closed,
    destroy() { closed(); dead = true; try { ledger?.destroy(); } catch { /* gone */ } ledger = null; },
  };
}
