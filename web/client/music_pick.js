// music_pick.js — WHAT PLAYS NEXT, CHOSEN BY THE SITE'S OWN WEIGHTED PICKER (rng.js). Row 2.55.
//
// Mike, 2026-10-07: *"Are we using our randomizer for a Spotify option? I like ours better for it's weights."*
// Until this file, only the YouTube panel used rng.js; Spotify played in Spotify's own order. This is the
// YouTube panel's way of choosing, lifted out so a second source can use it unchanged:
//   * the same `pick()` with the same weights (rng.js DEFAULTS): freshness (played less, more likely),
//     recency (played lately, less likely), duration (shorter, a little more often) and diversity (the same
//     artist as the one just played is down-weighted, as YouTube does for the same channel);
//   * the same history: the panel's plays, kept ON THIS DEVICE (plays.js `panelPlays`, row 2.58), and the counts
//     DERIVED from them, never a separate store of record;
//   * the same short in-memory "just played" list (RECENT_CAP, youtube.js's twelve).
// It is the piece a universal player (row H1) would share across every source; today Spotify uses it and
// youtube.js still has its own copy of these few lines (listed for Mike rather than moved under a parallel edit).
//
// PURE apart from the `log` handle it is given; `now` and `rand` are injectable for the suites.

import { pick, record, shuffle } from './rng.js';

// youtube.js's RECENT_CAP, the same number for the same reason: the in-memory "just played" window; the
// picker's own hard exclusion (rng.js excludeLast / excludeFrac) works inside it.
export const RECENT_CAP = 12;

/**
 * A whole list in the order to play it, for a player that takes one: shuffled, those played least first, and not opening on the one
 * played last. `idOf(item)` its id in `stats` (rng.js). PURE.
 */
export function leastPlayedFirst(items, { stats = {}, idOf = (t) => t.id, rand = Math.random } = {}) {
  const of = (t) => stats[idOf(t)] || { n: 0, last: 0 };
  const list = shuffle(items || [], rand).sort((a, b) => of(a).n - of(b).n);
  const last = Math.max(0, ...list.map((t) => of(t).last));
  if (list.length > 1 && last && of(list[0]).last === last) list.push(list.shift());
  return list;
}

/**
 * A picker over a pool of `{ id, channel?, durationSec? }`. Returns
 *   next(pool)    the id to play next (null for an empty pool)
 *   played(id, channel?)  count it: in memory now, and in the panel's plays for next time
 *   state()       { stats, recent } for the suites
 *   destroy()
 * `log` is the panel's plays (plays.js `panelPlays`: `subscribe(fn(stats))`, `played(id)`), or null to keep the
 * history in memory only.
 */
//
// (2026-11-26) EVERY SONG ONCE BEFORE ANY COMES BACK, `everyFirst`. Mike: "I felt like Spotify was playing a lot of the
// same songs on shuffle." Measured in the browser pane the same day (this picker, 50 runs each): one sitting of a 30-song
// list repeated about one song per 30 plays, and after a page reload (the in-memory "just played" list starts empty) a
// song came back after only 3 others. A weighted draw is not a deck. With `everyFirst` on, `next` draws only among the
// pool's songs with the FEWEST plays in the history, so every song in the list plays once before any plays twice, and
// the weights still choose the order inside that. It is read from the play history, so it survives a reload.
//   FOR it on by default: what people mean by "shuffle" (and what Spotify's own does); the complaint was repeats.
//   AGAINST: a favourite song waits a whole pass to come back, and a song added to a long list plays early (it has
//   no plays yet, which is the freshness weight's own lean, made strict). Off is a setting (music.js).
// (2026-12-26) `fromLog`: what was played last comes from the record and not only from this page, so after a reload the last few still
// wait their turn (shown.js). Off for songs, as before.
export function createMusicPicker({ log = null, now = () => Date.now(), rand = Math.random, everyFirst = () => false, fromLog = false } = {}) {
  let stats = {};
  let recent = [];
  let off = null;
  // Every song's artist this picker has been shown, so the diversity factor still knows the artist of the song
  // just played when the caller leaves that song out of the next pool (music_spotify.js does, so the song
  // playing is never queued after itself).
  const channelOf = new Map();
  try {
    off = log?.subscribe?.((s) => { stats = { ...(s || {}) }; }) || null;
  } catch { off = null; }

  return {
    next(pool) {
      let list = (Array.isArray(pool) ? pool : []).filter((t) => t && t.id);
      if (!list.length) return null;
      let firstPass = false;
      try { firstPass = !!(typeof everyFirst === 'function' ? everyFirst() : everyFirst); } catch { firstPass = false; }
      if (firstPass) {
        const count = (t) => Number(stats[t.id]?.n) || 0;
        const fewest = Math.min(...list.map(count));
        list = list.filter((t) => count(t) === fewest);
      }
      const ids = list.map((t) => t.id);
      const durations = {};
      for (const t of list) {
        if (t.channel) channelOf.set(t.id, t.channel);
        if (t.durationSec > 0) durations[t.id] = t.durationSec;
      }
      const channels = Object.fromEntries(channelOf);
      let lately = recent;
      if (fromLog) {
        const before = ids.filter((id) => stats[id]?.last && !recent.includes(id)).sort((a, b) => stats[a].last - stats[b].last);
        lately = [...before, ...recent.filter((id) => ids.includes(id))].slice(-RECENT_CAP);
      }
      return pick(ids, stats, { now: now(), rand, recent: lately, channels, durations });
    },
    played(id, channel = null) {
      if (!id) return;
      if (channel) channelOf.set(id, channel);
      const at = now();
      stats = record(stats, id, at);
      recent.push(id);
      if (recent.length > RECENT_CAP) recent.shift();
      try {
        const p = log?.played?.(id);
        if (p && typeof p.catch === 'function') p.catch(() => { /* the in-memory count still stands */ });
      } catch { /* the in-memory count still stands */ }
    },
    state: () => ({ stats: { ...stats }, recent: recent.slice() }),
    destroy() { try { typeof off === 'function' && off(); } catch { /* gone */ } off = null; },
  };
}
