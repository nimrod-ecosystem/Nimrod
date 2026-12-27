// score_pass.js — SCORES PASSED BETWEEN TWO CONNECTED PEOPLE WHEN THEY PLAY (row 2.727, beta). The device's half of
// web/server/score_pass.py, whose header says why nothing is kept standing on the site.
//
// A panel calls `passScores` once a round is finished. It asks who shares this game both ways and takes what is waiting from
// them, keeps the latest of each ON THIS DEVICE, then sends a short summary of this person's rounds and says which letters it
// has, so the site deletes those. `friendLines` reads what is kept, for a chart, a line in a game or the Scoreboard.
//
// NOBODY SHARES THE GAME: the first answer says so, and no scores are sent at all.
//
// "THIS WEEK" IS THE SEVEN DAYS ENDING ON THE LAST DAY THEY PLAYED (Mike: "if you don't play for a week, then ... you're just
// going off of their most recent week, maybe they'll say, instead of this week"). So a friend who last played ten days ago
// still has a week to compare with, and `when` says which week it was.
//
// EACH DEVICE KEEPS ITS OWN COPY, and a person's rounds are the ones this device can read (history_place.js). AGAINST: a phone
// and a tablet can hold different friends' scores until the friend plays again. The other way is a copy kept on the site.

import { dayMonth } from './date_words.js';
import { authHeaders } from './auth.js';

// = score_pass.py GAMES (test_score_pass.py compares them).
export const SCORE_GAMES = Object.freeze({ word_hands: 'Word Hands' });
export const SPAN_DAYS = Object.freeze({ week: 7, month: 30, year: 365, all: Infinity });   // = word_hands_stats.js SPANS
export const FRIEND_SCORES_CHANGED = 'nimrod-friend-scores';     // a window event: what is kept here changed
const DAY = 24 * 3600 * 1000;
const PRE = 'nimrod.friendScores.';

const pad = (n) => String(n).padStart(2, '0');
/** The local day of a moment: "2026-12-22". */
export function dayOf(ms) { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
/** Whole days from one "YYYY-MM-DD" to another (a clock change does not count as a day). */
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

/**
 * The summary that is sent: { day, series: { 'solo:3': { week: [average, best, how many], ... }, 'solo:game8': ... } }, or null
 * with no rounds. PURE. `rows` are finished rounds: { at (ms), way, round, points, total, rounds, end } (word_hands_stats.js
 * roundsOf). A span ends on the last day played, not today.
 */
export function summaryOf(rows) {
  const ok = (rows || []).filter((r) => r && Number.isFinite(r.at) && Number.isFinite(r.points) && Number.isFinite(r.round) && /^[a-z]{1,12}$/.test(r.way || ''));
  if (!ok.length) return null;
  const day = dayOf(Math.max(...ok.map((r) => r.at)));
  const lists = new Map();
  const add = (name, r, v) => {
    const ago = daysBetween(dayOf(r.at), day);
    for (const [span, days] of Object.entries(SPAN_DAYS)) {
      if (ago >= days) continue;
      if (!lists.has(name)) lists.set(name, {});
      (lists.get(name)[span] ||= []).push(v);
    }
  };
  for (const r of ok) {
    add(`${r.way}:${r.round}`, r, r.points);
    if (r.end && Number.isFinite(r.total)) add(`${r.way}:game${r.rounds}`, r, r.total);
  }
  const series = {};
  for (const [name, spans] of lists) {
    series[name] = {};
    for (const [span, v] of Object.entries(spans)) series[name][span] = [Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10, Math.max(...v), v.length];
  }
  return { day, series };
}

const box = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const keyOf = (personId, game) => `${PRE}${personId}.${game}`;
/** What this device keeps for one person and game: { mine: summary | null, friends: { id: { name, day, series } } }. */
export function keptScores({ personId, game, storage = box() }) {
  try {
    const d = JSON.parse(storage?.getItem(keyOf(personId, game)) || 'null');
    return { mine: d?.mine || null, friends: d?.friends && typeof d.friends === 'object' ? d.friends : {} };
  } catch { return { mine: null, friends: {} }; }
}

/** What is kept after an answer from the site: whoever is no longer in `with` is forgotten. PURE. */
export function takeAnswer(kept, answer, mine = null) {
  const friends = {};
  for (const w of answer.with || []) {
    const sent = (answer.scores || []).find((s) => s.from === w.id);
    const had = kept.friends[w.id];
    if (sent) friends[w.id] = { name: w.name, day: sent.day, series: sent.series };
    else if (had) friends[w.id] = { ...had, name: w.name };
  }
  return { mine: mine || kept.mine, friends };
}

/**
 * A round is finished: pass scores with everybody who shares this game both ways. Quiet: never throws, and a site that cannot be
 * reached changes nothing (the next round tries again). Resolves true when the site answered.
 */
export async function passScores({ personId, game, rows, user = null, base = '', storage = box(),
  fetchImpl = (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null) } = {}) {
  if (!personId || !SCORE_GAMES[game] || !fetchImpl) return false;
  const post = async (body) => {
    const r = await fetchImpl(`${base}/api/people/${encodeURIComponent(personId)}/score-pass`, { method: 'POST', credentials: 'same-origin',
      headers: { ...authHeaders(user), 'Content-Type': 'application/json' }, body: JSON.stringify({ game, ...body }) });
    return r.ok ? r.json() : null;
  };
  try {
    const mine = summaryOf(rows);
    const answer = await post({});
    if (!answer) return false;
    const next = takeAnswer(keptScores({ personId, game, storage }), answer, mine);
    const anybody = !!answer.with?.length;
    if (anybody) storage.setItem(keyOf(personId, game), JSON.stringify(next));
    else storage.removeItem(keyOf(personId, game));
    try { globalThis.dispatchEvent?.(new CustomEvent(FRIEND_SCORES_CHANGED, { detail: { personId, game } })); } catch { /* no window */ }
    // Only now, with theirs written down here: the site deletes what this says it has.
    const got = (answer.scores || []).map((s) => s.id);
    if (anybody && (mine || got.length)) await post({ summary: mine, got });
    return true;
  } catch { return false; }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDay = (day) => { const [, m, d] = day.split('-').map(Number); return dayMonth(d, MONTHS[m - 1]); };
/** Which days a friend's numbers are about: "last 7 days", or "most recent week, to Dec 3" once that week is over. PURE. */
export function whenWords(day, span, now) {
  if (span === 'all') return 'every game';
  const old = daysBetween(day, dayOf(now)) >= SPAN_DAYS[span];
  if (!old) return { week: 'last 7 days', month: 'last 30 days', year: 'last year' }[span];
  return `most recent ${span}, to ${shortDay(day)}`;
}

/**
 * Friends' numbers for one series ('solo:3', 'computer:game8'), best average first:
 * [{ id, name, avg, best, n, when, old }]. `old`: their span ended before yours began. PURE over what is kept.
 */
export function friendLines({ personId, game, series, span = 'week', now = Date.now(), storage = box() }) {
  const { friends } = keptScores({ personId, game, storage });
  return Object.entries(friends).map(([id, f]) => {
    const three = f.series?.[series]?.[span];
    if (!three) return null;
    const when = whenWords(f.day, span, now);
    return { id, name: f.name, avg: three[0], best: three[1], n: three[2], when, old: when.startsWith('most recent') };
  }).filter(Boolean).sort((a, b) => b.avg - a.avg);
}

const WAYS = { solo: 'on your own', computer: 'against the computer', friend: 'with somebody' };
/** The Scoreboard's tables: whole games, one for each way and length anybody here has: [{ series, title, rows }], you among them. */
export function boards({ personId, game, span = 'week', now = Date.now(), storage = box() }) {
  const kept = keptScores({ personId, game, storage });
  if (!Object.keys(kept.friends).length) return [];
  const names = new Set(Object.values(kept.friends).flatMap((f) => Object.keys(f.series || {})).filter((s) => s.includes(':game')));
  return [...names].sort().map((series) => {
    const rows = friendLines({ personId, game, series, span, now, storage });
    const me = kept.mine?.series?.[series]?.[span];
    if (me) rows.push({ id: '', name: 'You', avg: me[0], best: me[1], n: me[2], when: whenWords(kept.mine.day, span, now), old: false });
    rows.sort((a, b) => b.avg - a.avg);
    const [way, len] = series.split(':game');
    return { series, title: `${SCORE_GAMES[game]}, ${WAYS[way] || way}, ${len} rounds`, rows };
  }).filter((b) => b.rows.some((r) => r.id));
}
