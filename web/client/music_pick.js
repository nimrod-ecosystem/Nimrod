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

// THE BAND AS WELL AS THE SONG. Mike, 2026-12-30: "if it's recently played this band, that makes it a little less likely to have that
// band play coming up. Not so much as it would if it's recently played that exact same song ... but I'm worried it then favors one-hit
// wonders". Checked first: rng.js already had `channelPenalty` (the band of the ONE song just played, x0.15) and nothing beyond it.
//   MEASURED (12 runs, first 40 songs; 100 songs by one band and 100 bands with one song each, so an even share is 50%): with only that
//   penalty the big band got 38%, and as every song plays once, its songs were left for the end: about 16 of them in a row. So it did
//   favor one-hit wonders. With this, 43% and about 11 in a row on `some`; 46% and 6 on `more`.
//   HOW: what counts is hearing a band MORE THAN ITS SHARE of the list, in songs: heard lately, less its share of all that was heard
//   lately. Over: less likely. Under: a little more, which a band with one song hardly ever is (its share of ten songs is a tenth of
//   one). A plain "this band played, so less of it" was the other way, and it is what takes from the big band and gives to the small.
//   `hours`: how long a song counts as heard lately, fading. 6, for "today". `per`: 0.3 makes one song over its share about a quarter
//   less likely; `most` 2 keeps it within half and double. The same song an hour ago is weighed at 0.03 (rng.js), so a band is always
//   the smaller nudge. `more` is the most that still keeps to that. `off`: the band makes no difference, also straight after.
export const BAND_LEANS = Object.freeze({
  some: Object.freeze({ per: 0.3, most: 2 }),
  more: Object.freeze({ per: 0.8, most: 5 }),
  off: Object.freeze({ per: 0, most: 1, channelPenalty: 1 }),
});
export const BAND_HOURS = 6;

/**
 * The options `pick` (rng.js) takes for the band: `{ factor?, channelPenalty? }`. `ids` the whole list, `channels` id -> band (one that
 * is the song's own id is a band nobody knows), `stats` as rng.js has them. Nothing is kept for it: it is read off the plays. PURE.
 */
export function bandWeights(ids, { stats = {}, channels = {}, now = 0, lean = 'some' } = {}) {
  const how = BAND_LEANS[lean] || BAND_LEANS.some;
  const out = how.channelPenalty == null ? {} : { channelPenalty: how.channelPenalty };
  if (!how.per || !ids?.length) return out;
  const bandOf = (id) => (channels[id] && channels[id] !== id ? channels[id] : null);
  const songs = new Map(), heard = new Map(), listed = new Set(ids);
  for (const id of listed) { const b = bandOf(id); if (b) songs.set(b, (songs.get(b) || 0) + 1); }
  let all = 0;
  for (const [id, st] of Object.entries(stats)) {
    const b = bandOf(id);
    // A song from another list counts when its band is in this one; a band that is not here says nothing about this list.
    if (!st?.last || !(b ? songs.has(b) : listed.has(id))) continue;
    const w = Math.exp(-Math.max(0, now - st.last) / (BAND_HOURS * 3600000));
    all += w;
    if (b) heard.set(b, (heard.get(b) || 0) + w);
  }
  if (!all) return out;
  out.factor = (id) => {
    const b = bandOf(id);
    if (!b) return 1;
    const over = (heard.get(b) || 0) - all * (songs.get(b) || 0) / listed.size;
    return Math.min(how.most, Math.max(1 / how.most, Math.exp(-how.per * over)));
  };
  return out;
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
// `band`: 'some' | 'more' | 'off', or what gives it (bandWeights above). Left out: only the band of the song just played, as before.
export function createMusicPicker({ log = null, now = () => Date.now(), rand = Math.random, everyFirst = () => false, fromLog = false, band = null } = {}) {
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
    // `after`: songs already chosen to play before this one and not yet played (a few chosen at a time), so the next is
    // spaced from them too.
    next(pool, { after = [] } = {}) {
      let list = (Array.isArray(pool) ? pool : []).filter((t) => t && t.id);
      if (!list.length) return null;
      const whole = list.map((t) => t.id);
      let firstPass = false;
      try { firstPass = !!(typeof everyFirst === 'function' ? everyFirst() : everyFirst); } catch { firstPass = false; }
      if (firstPass) {
        const count = (t) => Number(stats[t.id]?.n) || 0;
        const fewest = Math.min(...list.map(count));
        list = list.filter((t) => count(t) === fewest);
      }
      const ids = list.map((t) => t.id);
      const durations = {};
      for (const t of pool) if (t?.id && t.channel) channelOf.set(t.id, t.channel);
      for (const t of list) {
        if (t.durationSec > 0) durations[t.id] = t.durationSec;
      }
      const channels = Object.fromEntries(channelOf);
      let lately = recent;
      if (fromLog) {
        const before = ids.filter((id) => stats[id]?.last && !recent.includes(id)).sort((a, b) => stats[a].last - stats[b].last);
        lately = [...before, ...recent.filter((id) => ids.includes(id))].slice(-RECENT_CAP);
      }
      if (after.length) lately = [...lately, ...after].slice(-RECENT_CAP);
      const at = now();
      let lean = null;
      try { lean = typeof band === 'function' ? band() : band; } catch { lean = null; }
      return pick(ids, stats, { now: at, rand, recent: lately, channels, durations,
        ...(lean ? bandWeights(whole, { stats, channels, now: at, lean }) : {}) });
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
