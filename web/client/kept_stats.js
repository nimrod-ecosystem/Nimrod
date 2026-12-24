// kept_stats.js — A GAME'S OWN NUMBERS ARE NEVER LOWERED BY ANOTHER COPY OF THEM (row 2.767).
//
// Mike, 2026-12-24: *"don't just throw away all the old statistics right away. You should maintain the same numbers."*
//
// A game keeps its best score and its counts under one key of its panel's row, `stats`. Two copies of that key can meet:
//   * the game was started before its row had arrived (a slow connection, the site waking up), so it began from nothing;
//   * the same dashboard is open on a phone and a computer.
// state.js settles most keys by "the last one wins, whole", which is right for a setting and wrong here: one brick broken
// before the row arrived wrote `best: 1` over a best of 57.
//
// THE RULE: a number in both copies is the higher one. A best only goes up, and so does a count of games.
//   AGAINST: two devices that each finished a game from the same count of 10 come to 11, not 12. Adding the two changes needs a
//   base both agree on, which a game started too early does not have. A count one short was preferred to one that drops.
// A record made of several numbers (Beanstalk's `{ feet, flowers }`) is kept whole: the first number that differs decides.
// A list of words (`{ w }`, Word Hands) keeps the words of both. Anything else is the newer copy's.
//
// Used by state.js and local_store.js (a write that meets a newer row) and by every game that reads `stats`.

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const words = (v) => Array.isArray(v) && v.every((x) => isObj(x) && typeof x.w === 'string');

const record = (v) => isObj(v) && Object.values(v).length > 0 && Object.values(v).every(Number.isFinite);
function better(a, b) {
  for (const k of Object.keys(a)) if (a[k] !== b[k]) return a[k] > (Number.isFinite(b[k]) ? b[k] : -Infinity) ? a : b;
  return b;
}

/** `older` and `newer`, one doc of numbers: nothing either had is lost. Pure. */
export function keepStats(older, newer) {
  if (!isObj(older)) return isObj(newer) ? { ...newer } : {};
  if (!isObj(newer)) return { ...older };
  const out = { ...older, ...newer };
  for (const [k, a] of Object.entries(older)) {
    const b = newer[k];
    if (typeof a === 'number' && Number.isFinite(a)) out[k] = Number.isFinite(b) ? Math.max(a, b) : a;
    else if (words(a) && words(b)) {
      const have = new Set(b.map((x) => x.w));
      out[k] = [...a.filter((x) => !have.has(x.w)), ...b];
    } else if (record(a) && record(b)) out[k] = better(a, b);
    else if (b === undefined || b === null) out[k] = a;
  }
  return out;
}

/** A row and the keys changed here since it was read: the change wins, except that `stats` keeps the higher numbers. Pure. */
export function rebaseRow(row, changed) {
  const out = { ...(row || {}), ...(changed || {}) };
  if (isObj(row?.stats) && isObj(changed?.stats)) out.stats = keepStats(row.stats, changed.stats);
  return out;
}
