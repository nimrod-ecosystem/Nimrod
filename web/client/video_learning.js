// video_learning.js — A VIDEO PANEL SOMEBODY SAID IS FOR LEARNING COUNTS ITSELF, while its videos play.
//
// Mike, 2027-01-02, of a YouTube playlist for learning: "if he plays it in a Nimrod page, it'll ... automatically [be] counted", and "everything should be
// marked as easily as possible". Until now a learning video had to be marked by hand in Quests (school_day.js `markAward`).
//
// OFF UNTIL SOMEBODY TURNS IT ON, for each panel: most of what YouTube plays is not a lesson, and the page cannot tell. AGAINST: one more switch to find.
// ONLY A MOVING PICTURE COUNTS: the time that passed, and never more than it, so a skip ahead adds nothing, and a pause, a frozen video and a hidden panel
// count for nothing. AGAINST: a playlist left on with nobody there still counts. FOR: it is the honor system, as a card is, and two things hold it: the
// school day takes an hour of it a day (school_day.js, a setting), and its points taper as reading's do (point_rates.js).

import { createPointsLedger, SCHOOL_TYPE } from './points.js';
import { VIDEO_SOURCE } from './point_rates.js';

export const LEARNING_VIDEO = 'Learning video';      // the name it has in the list for marking by hand
export const COUNTS_FIELD = Object.freeze({ key: 'countsLearning', label: 'Count these videos as learning', kind: 'toggle', default: false, level: 'essential',
  onLabel: 'Yes', offLabel: 'No', note: 'While a video here plays, its minutes go to the school day in Quests by themselves. Turn it on for a playlist of lessons.' });

// Written each two minutes: an hour is thirty entries, about what a game writes, and a page closed by force loses less than two minutes.
const PAY_MINUTES = 2;
// Asked every few seconds (youtube.js). Longer than this between two answers, and the computer was asleep.
const GAP_MOST = 60000;

export function createVideoLearning({ on = () => false, makeEvents, bus = null, clock = () => Date.now() } = {}) {
  let ledger = null, read = null, last = null, ms = 0;      // last: { at, pos } while it plays
  const going = new Set();
  function pay(least) {
    const minutes = Math.floor(ms / 60000);
    if (minutes < least || typeof makeEvents !== 'function') return;
    ms -= minutes * 60000;
    try {
      ledger = ledger || createPointsLedger({ makeEvents, bus });
      // What today has earned already decides the taper. If it cannot be read, this page's own payments do.
      read = read || Promise.resolve(ledger.load()).catch(() => {});
      const mine = ledger, p = read.then(() => mine.award({ amount: minutes, minutes, type: SCHOOL_TYPE, source: VIDEO_SOURCE, subject: LEARNING_VIDEO, tags: ['video'], note: LEARNING_VIDEO }))
        .catch((err) => { ms += minutes * 60000; console.error('video learning', err); });
      going.add(p); p.finally(() => going.delete(p));
    } catch (err) { ms += minutes * 60000; console.error('video learning', err); }
  }
  return {
    /** The picture is moving, and is `pos` seconds in. */
    moved(pos) {
      const at = clock();
      if (!on()) { last = null; ms = 0; return; }
      if (last && pos > last.pos && at > last.at && at - last.at <= GAP_MOST) ms += at - last.at;
      last = { at, pos };
      pay(PAY_MINUTES);
    },
    /** It stopped, or another video is next: whole minutes are written, and the rest is kept for when it goes on. */
    stopped() { last = null; pay(1); },
    async destroy() { last = null; pay(1); await Promise.allSettled([...going]); try { ledger?.destroy(); } catch { /* gone */ } ledger = null; },
  };
}
