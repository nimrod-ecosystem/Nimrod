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

// A PLACE IN THE SHUFFLE THAT OUTLASTS A RELOAD (2027-01-01). Mike: "look at how many times we've probably reloaded the page like 5
// times today. It needs to like be like all time, not just like this current sitting." Spotify's plays are not saved (plays.js
// `pagePlays`), so each reload began the list again, and songs came back while others were not heard.
//   WHAT IS KEPT is the site's own, not what was heard: a random number that puts the list in an order, how far along that order it
//   is, and the spots a little behind that are still to come. No song, name, count or time. The same number and the same list give
//   the same order again, so the place is enough; a song added later falls somewhere in it, and one taken off is not missed.
//   AGAINST: it is on this device only, so two screens are each at their own place; and with the whole list at hand somebody could work
//   out which songs are behind the place. It is read for one thing, which song is next. It goes when Spotify is disconnected.
//   PLACE_AHEAD: how many of the next ones the weights (the band, mostly) choose among. Twice RECENT_CAP: room to keep a band apart,
//   and few spots to carry.
export const PLACE_AHEAD = RECENT_CAP * 2;
/** Where a song falls in the order that `seed` gives: a whole number, the same each time it is asked. PURE. */
export function spotOf(seed, id) {
  let h = (seed ^ 2166136261) >>> 0;
  for (const c of String(id)) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 2246822507) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
export const PLACES_KEY = 'nimrod:shuffle-places';
// Lists remembered: far more than anybody's favorites, so only ones taken off long ago are dropped.
const PLACES_KEEP = 200;
/**
 * The places, by person and list, on this device: `get(list, person)`, `set(list, place, person)`, `who()`, `clear()`. `who` gives the
 * person whose favorites these are now. Storage that refuses leaves them for the page.
 */
export function shufflePlaces(storage = null, { who = () => '' } = {}) {
  const whose = () => who() || '', key = (list, person) => `${person}|${list}`;
  let all = new Map(), refused = !storage;
  // Read again each time: another Music panel or another tab may have moved a place since, or Disconnect cleared them all.
  const look = () => { if (!refused) try { all = new Map(JSON.parse(storage.getItem(PLACES_KEY) || '[]')); } catch { /* what this page has */ } };
  const keep = () => { if (!refused) try { storage.setItem(PLACES_KEY, JSON.stringify([...all])); } catch { refused = true; /* full or refused: this page only */ } };
  return {
    who: whose,
    get(list, person = whose()) {
      look();
      const p = all.get(key(list, person));
      return p && Number.isInteger(p.seed) && Number.isFinite(p.at) ? { seed: p.seed, at: p.at, behind: (Array.isArray(p.behind) ? p.behind : []).filter(Number.isFinite) } : null;
    },
    set(list, p, person = whose()) {
      look();
      all.delete(key(list, person));
      all.set(key(list, person), p);
      while (all.size > PLACES_KEEP) all.delete(all.keys().next().value);
      keep();
    },
    clear() { all.clear(); try { storage?.removeItem(PLACES_KEY); } catch { /* refused */ } },
  };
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
export function createMusicPicker({ log = null, now = () => Date.now(), rand = Math.random, everyFirst = () => false, fromLog = false, band = null, places = null } = {}) {
  let stats = {};
  let recent = [];
  let off = null;
  // Every song's artist this picker has been shown, so the diversity factor still knows the artist of the song
  // just played when the caller leaves that song out of the next pool (music_spotify.js does, so the song
  // playing is never queued after itself).
  const channelOf = new Map();
  // The list being played from its place (above): { list, whose, seed, at, behind, pool, handed, missed, asked }. `whose`: two people can each have a "Workout".
  let deck = null;
  // Its songs still to come, in its order. `missed`: asked for and never started (gone from Spotify, say), so not asked for again this time round.
  const toCome = (pool) => pool.map((t) => ({ t, spot: spotOf(deck.seed, t.id) }))
    .filter((x) => (x.spot > deck.at || deck.behind.includes(x.spot)) && !deck.missed.has(x.t.id)).sort((a, b) => a.spot - b.spot);
  const newDeck = (list, whose, p = null) => ({ list, whose, seed: p ? p.seed : Math.floor(rand() * 4294967296), at: p ? p.at : -1, behind: p ? p.behind : [],
    pool: [], handed: new Set(), missed: new Set(), asked: null });
  function fromPlace(pool, list, more) {
    const whose = places.who?.() || '';
    if (deck?.list !== list || deck.whose !== whose) deck = newDeck(list, whose, places.get(list, whose));
    if (more === null && deck.asked) deck.missed.add(deck.asked);
    let left = toCome(pool);
    if (!left.length) {
      if (more?.length) return [];       // a few at a time: the next time round starts once these have played
      deck = newDeck(list, whose);
      left = toCome(pool);
    }
    deck.pool = pool;
    return left.slice(0, PLACE_AHEAD).map((x) => x.t);
  }
  // Only a song this handed out moves the place: one Spotify chose could be anywhere in the order.
  function movePlace(id) {
    if (!deck?.handed.has(id)) return;
    deck.asked = null;
    const spot = spotOf(deck.seed, id);
    if (spot > deck.at) {
      for (const x of new Set([...deck.pool.map((t) => t.id), ...deck.handed])) { const s = spotOf(deck.seed, x); if (s > deck.at && s < spot) deck.behind.push(s); }
      deck.at = spot;
    } else if (deck.behind.includes(spot)) deck.behind = deck.behind.filter((s) => s !== spot);
    else return;
    places.set(deck.list, { seed: deck.seed, at: deck.at, behind: deck.behind.slice() }, deck.whose);
  }
  try {
    off = log?.subscribe?.((s) => { stats = { ...(s || {}) }; }) || null;
  } catch { off = null; }

  return {
    // `after`: songs already chosen to play before this one and not yet played (a few chosen at a time), so the next is
    // spaced from them too. `list`: the name its place is kept under (with `places`); left out, the plays alone decide, as before.
    // `factor`: (id) => how much likelier, the caller's own reason (rng.js; stars.js gives one).
    next(pool, { after: more = null, list: name = null, factor = null } = {}) {
      const after = more || [];
      let list = (Array.isArray(pool) ? pool : []).filter((t) => t && t.id);
      if (!list.length) return null;
      const whole = list.map((t) => t.id);
      let firstPass = false;
      try { firstPass = !!(typeof everyFirst === 'function' ? everyFirst() : everyFirst); } catch { firstPass = false; }
      const placed = firstPass && !!places && !!name;
      if (placed) {
        list = fromPlace(list, name, more);
        if (!list.length) return null;
      } else if (firstPass) {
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
      const bands = lean ? bandWeights(whole, { stats, channels, now: at, lean }) : {};
      const id = pick(ids, stats, { now: at, rand, recent: lately, channels, durations,
        ...bands, ...(factor ? { factor: (x) => factor(x) * (bands.factor ? bands.factor(x) : 1) } : {}) });
      if (placed && id) { deck.handed.add(id); if (more === null) deck.asked = id; }
      return id;
    },
    played(id, channel = null) {
      if (!id) return;
      if (channel) channelOf.set(id, channel);
      const at = now();
      stats = record(stats, id, at);
      recent.push(id);
      if (recent.length > RECENT_CAP) recent.shift();
      movePlace(id);
      try {
        const p = log?.played?.(id);
        if (p && typeof p.catch === 'function') p.catch(() => { /* the in-memory count still stands */ });
      } catch { /* the in-memory count still stands */ }
    },
    state: () => ({ stats: { ...stats }, recent: recent.slice() }),
    destroy() { try { typeof off === 'function' && off(); } catch { /* gone */ } off = null; },
  };
}
