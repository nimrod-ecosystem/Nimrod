// word_hands_stats.js — HOW A ROUND OF WORD HANDS COMPARES WITH THE ONES BEFORE IT, AND THE ROUNDS AS A TABLE (row 2.722).
// Pure: no DOM, no network, no clock of its own.
//
// Mike, 2026-12-22: "like how this is as far as your average like third round or your average game up to the third round, or
// ... your currently 5th best 4th round this week". And: "you shouldn't be rebuilding any of this stuff ... you just output the
// data in the right format for our already made stats package."
//
// SO THERE IS ONE RECORD AND TWO READERS. Each finished round is one row on the person's game-results history (history_place.js
// `games`: this device by default, their Nimrod folder or with us when they choose). The panel reads it back for the few lines
// below; the Data manager offers it as a table (`roundsTable`, in data_table.js's own shape), so Charts, Timeline and Data
// info show it with nothing added to them.
//
// THE ROW: { game: 'word_hands', concept: 'round 3', gid, round: 3, rounds: 8, hand: 5, points, total, way: 'solo'|'computer'|'friend',
// level?, computers?, end?, won?, words: ['cat', ...] (since 2026-12-24, for word_hands_hub.js), letterPoints? (only when they were
// not the first ones), plainQ? (the words made with the plain Q card) }. `concept` is what the history's own totals count by when old rows are rolled up.

export const ROUND_KIND = 'round';                 // = history_place.js HISTORY_KINDS.games.kinds, storage_line.py HISTORY_STREAMS
export const STATS_GAME = 'word_hands';
const DAY_MS = 24 * 3600 * 1000;
// "THIS WEEK" IS THE LAST SEVEN DAYS, said that way on the screen. AGAINST a calendar week: on a Monday morning every
// round would be the best of the week.
export const WEEK_DAYS = 7;

/** The row for the round `g` has just counted. `letterPoints`: "A1 B3 ...", when they were not the first ones (word_hands.js FIRST_POINTS_TEXT). */
export function roundRow(g, { letterPoints = '' } = {}) {
  const r = g.round + 1;
  const mine = g.players[0].total;
  const last = r >= g.sizes.length;
  const best = Math.max(...g.players.map((p) => p.total));
  return { game: STATS_GAME, concept: `round ${r}`, gid: g.gid || '', round: r, rounds: g.sizes.length, hand: g.sizes[g.round],
    points: g.results[0].points, total: mine, way: g.mode, words: [...(g.results[0].words || [])], ...(g.results[0].plainQ ? { plainQ: g.results[0].plainQ.slice() } : {}), ...(letterPoints ? { letterPoints } : {}),
    ...(g.mode === 'computer' ? { level: g.level, computers: g.players.length - 1 } : {}),
    ...(last ? { end: true, ...(g.mode === 'solo' ? {} : { won: mine === best }) } : {}) };
}

/** The rounds in a stream of events, oldest first: [{ at (ms), ...row }]. Anything unreadable is left out. */
export function roundsOf(events) {
  const out = [];
  const had = new Set();       // a round played with somebody shows on every screen of yours, and two of them may keep it
  for (const e of events || []) {
    const d = e && e.kind === ROUND_KIND ? e.data : null;
    if (!d || d.game !== STATS_GAME || !Number.isFinite(d.points) || !Number.isFinite(d.round)) continue;
    const at = Date.parse(e.created_at);
    const once = d.gid ? `${d.gid}:${d.round}` : '';
    if (!Number.isFinite(at) || had.has(once)) continue;
    if (once) had.add(once);
    out.push({ ...d, at });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Two lists of rounds as one, each round once. Oldest first. */
export function joinRounds(a, b) {
  const id = (r) => (r.gid ? `${r.gid}:${r.round}` : String(r.at));
  const had = new Set(a.map(id));
  return [...a, ...b.filter((r) => !had.has(id(r)))].sort((x, y) => x.at - y.at);
}

const mean = (ns) => ns.reduce((a, b) => a + b, 0) / ns.length;
/** 1 -> "best", 2 -> "2nd best". */
export function bestWords(n) {
  if (n === 1) return 'best';
  const t = n % 100;
  const s = t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
  return `${n}${s} best`;
}
const pts = (n) => `${Math.round(n)} ${Math.round(n) === 1 ? 'point' : 'points'}`;

// LIKE WITH LIKE: a round is compared with the same round of the same way of playing (on your own, or against the computer),
// because a round on your own ends by different rules. The level is not split further: that would leave most people one or two
// rounds to compare with.
const like = (rows, me) => rows.filter((r) => r.way === me.way && r.round === me.round);
const others = (rows, me) => rows.filter((r) => !(r.gid === me.gid && r.round === me.round));

/**
 * The lines for a round just counted (`me`: its row; `rows`: every round kept, this one among them or not). At most four, each
 * said only when there is something to compare with, so a first game shows none rather than "your best of 1".
 */
export function roundLines(rows, me, now) {
  const before = like(others(rows, me), me);
  if (!before.length) return [];
  const out = [];
  const avg = mean(before.map((r) => r.points));
  out.push(`Your average round ${me.round} is ${pts(avg)}.`);
  const week = before.filter((r) => now - r.at < WEEK_DAYS * DAY_MS);
  const rank = (list) => 1 + list.filter((r) => r.points > me.points).length;
  if (rank(before) === 1 && before.length > 1) out.push(`This is your best round ${me.round} yet, of ${before.length + 1}.`);
  else if (week.length) out.push(`It is your ${bestWords(rank(week))} round ${me.round} in the last ${WEEK_DAYS} days, of ${week.length + 1}.`);
  if (me.round > 1) out.push(`You have ${me.total} after round ${me.round}. Your average by then is ${Math.round(mean(before.map((r) => r.total)))}.`);
  if (me.end) {
    const games = before.filter((r) => r.rounds === me.rounds);
    if (games.length) out.push(`It is your ${bestWords(1 + games.filter((r) => r.total > me.total).length)} game of this length, of ${games.length + 1}.`);
  }
  return out;
}

// HOW FAR BACK A ROUND IS COMPARED (Mike, 2026-12-22: "what your average for the week is, what the best for the week is, average
// for month, year, whatever ... you can even filter which ones you want"). The last 7, 30 and 365 days, for WEEK_DAYS' reason.
export const SPANS = Object.freeze([
  Object.freeze({ value: 'week', label: 'the last 7 days', days: 7 }), Object.freeze({ value: 'month', label: 'the last 30 days', days: 30 }),
  Object.freeze({ value: 'year', label: 'the last year', days: 365 }), Object.freeze({ value: 'all', label: 'every game', days: Infinity }),
]);
export const spanOf = (v) => SPANS.find((s) => s.value === v) || SPANS[0];
/**
 * The round just counted beside your others, as rows for the Charts module's own bars (modules/charts.js `barSvg`):
 * { n (how many it is compared with), points: [{ label, value, on }], total: the same for the points so far }. This round is
 * in neither the average nor the best, so a bar longer than "Your best" is a new best.
 */
export function roundBars(rows, me, now, span) {
  const before = like(others(rows, me), me);
  const near = before.filter((r) => now - r.at < spanOf(span).days * DAY_MS);
  const bars = (mine, label, of) => [{ label, value: mine, on: true },
    ...(near.length ? [{ label: 'Your average', value: Math.round(mean(near.map(of))) }, { label: 'Your best', value: Math.max(...near.map(of)) }] : [])];
  return { n: near.length, ever: before.length, points: bars(me.points, 'This round', (r) => r.points),
    total: me.round > 1 ? bars(me.total, `After round ${me.round}`, (r) => r.total) : [] };
}

/** The one line while a round is being played: `{ way, round }`. '' with nothing to say. */
export function playLine(rows, { way, round }) {
  const before = rows.filter((r) => r.way === way && r.round === round);
  if (!before.length) return '';
  return `Your round ${round}: average ${Math.round(mean(before.map((r) => r.points)))}, best ${Math.max(...before.map((r) => r.points))}`;
}

const WAY = { solo: 'on your own', computer: 'against the computer', friend: 'with somebody' };
const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** The rounds as a table the data panels read (data_table.js's row). One series for each round number, and one for whole games. */
export function roundsTable(events, { name = 'games:Word Hands' } = {}) {
  const rows = [];
  const used = new Set();
  for (const r of roundsOf(events)) {
    const row = (what, value, text) => ({ when: dayOf(r.at), until: '', what, value, text, unit: 'points', low: null, high: null,
      note: WAY[r.way] || '', source: '', kind: 'Game', table: name, extra: { round: r.round, hand: r.hand } });
    if (Array.isArray(r.words)) {
      const fresh = new Set(r.words.filter((w) => !used.has(w)));
      r.words.forEach((w) => used.add(w));
      for (const [what, n] of [['words in a round', r.words.length], ['new words in a round', fresh.size]]) {
        rows.push({ ...row(`Word Hands, ${what}`, n, `${n} ${n === 1 ? 'word' : 'words'}, ${WAY[r.way] || ''}`), unit: 'words' });
      }
    }
    rows.push(row(`Word Hands, round ${r.round}`, r.points, `${pts(r.points)}, ${WAY[r.way] || ''}`));
    if (r.end) rows.push(row(`Word Hands, whole game of ${r.rounds}`, r.total, `${pts(r.total)}, ${WAY[r.way] || ''}${r.won ? ', won' : ''}`));
  }
  return { name, head: [], roles: { when: 'day', what: 'round', value: 'points' }, wide: [], rows, problems: 0, dated: rows.length > 0 };
}
