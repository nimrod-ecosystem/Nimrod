// word_hands_hub.js — YOUR WORD HANDS STATS: scores, words, letters and pairs of letters, over any stretch of time (row 2.756).
//
// Mike, 2026-12-24: "have like a little stat hub and be like, okay, you use the letter T this many times for this many points ...
// graphs that show like what your scores have been like over time ... how many unique words ... if I use the word arm in April,
// then it could count as a unique word again in May ... how much do you use TH versus SH". And: "you're not building like a new
// data thing for this ... taking the pieces of it".
//
// SO IT IS PIECES. The rounds are the person's own game results (word_hands_stats.js); the bars and the line are the Charts
// module's drawings. This file counts, and says which buttons there are. TWO PLACES SHOW IT: the game, in place of a second look
// at the final score, and a Data info panel (modules/data_info.js). A game beside a Data info panel sends its press there
// (shown_elsewhere.js, as with a word's meaning).
//   wordstats/open  { rounds }   show the stats, with the rounds the game has now
//
// PURE: rounds and a view in, words and markup out. A view is { page, span, back }: `back` is how many games, months or years
// before the newest one.

import { barSvg, lineSvg } from './modules/charts.js';
import { parsePoints, faceLabel, FIRST_POINTS_TEXT } from './word_hands.js';
import { heldBack } from './word_filter.js';
import { watchShownOn, tellShownOn } from './shown_elsewhere.js';

export const HUB_OPEN = 'wordstats/open';
const TOPICS = { shown: 'wordstats/shown', ask: 'wordstats/ask', source: 'word-hands-stats' };
export const watchHubShown = (bus, onChange) => watchShownOn(bus, TOPICS, onChange);
export const tellHubShown = (bus, by) => tellShownOn(bus, TOPICS, by);

export const PAGES = Object.freeze([{ id: 'scores', label: 'Scores' }, { id: 'words', label: 'Words' },
  { id: 'letters', label: 'Letters' }, { id: 'pairs', label: 'Letter pairs' }].map(Object.freeze));
// THE YEAR IS THE PAST 365 DAYS, and any calendar month or year can be picked beside it (Mike was of two minds; "I guess maybe it
// makes more sense. Like, what did you get in the past 365 days? And then maybe ... you could look at like March or April").
export const TIMES = Object.freeze([
  { id: 'game', label: 'one game', one: true }, { id: 'week', label: 'the past 7 days', days: 7 }, { id: 'month', label: 'the past 30 days', days: 30 },
  { id: 'year', label: 'the past 365 days', days: 365 }, { id: 'onemonth', label: 'one month', one: true }, { id: 'oneyear', label: 'one year', one: true },
  { id: 'all', label: 'all time' }].map(Object.freeze));
export const newView = (o = {}) => ({ page: 'scores', span: 'all', back: 0, ...o });

const DAY = 24 * 3600 * 1000;
// How many bars: ten is a list read at a glance, and on a phone it is one screen.
const BARS = 10;
// THE GAMES BEFORE THIS ONE, on one line (Mike, 2026-12-26: points in each round go up anyway, as the hands grow; "I would rather see
// ... your most recent, 25 or however many fit on a graph neatly ... if you're getting better or worse"; and "let people select to
// zoom in or zoom out"). FITS: the line is drawn 568 wide with dots 10 wide (charts.js lineSvg), so forty leave a gap as wide as
// half a dot; more than that and each dot is the average of a few games. CLOSE: a list's worth, as BARS. Zooming out shows four
// times as many each time, so a thousand games are three presses away.
const FITS = 40, CLOSE = 10, WIDER = 4;
const zoomGames = (zoom) => (zoom < 0 ? CLOSE : FITS * WIDER ** zoom);
const WAYS = { solo: 'on your own', computer: 'against the computer', friend: 'with somebody' };
// Two letters, one sound: the pairs he named, and the others English has.
export const SOUND_PAIRS = Object.freeze(['th', 'sh', 'ch', 'wh', 'ph', 'ck', 'ng']);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const many = (n, one, more = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
const pad = (n) => String(n).padStart(2, '0');
const monthKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const yearKey = (ms) => String(new Date(ms).getFullYear());
const dayWords = (ms, year = false) => { const d = new Date(ms); return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}${year ? `, ${d.getFullYear()}` : ''}`; };
const gameKey = (r) => r.gid || `at${r.at}`;
const KEY = { game: gameKey, onemonth: (r) => monthKey(r.at), oneyear: (r) => yearKey(r.at) };

/** The games, months or years there are, newest first; null for a span that is a stretch of days. */
function keysOf(rows, span) {
  if (!KEY[span]) return null;
  return [...new Set(rows.slice().reverse().map(KEY[span]))];
}
/** The rounds a view is about, and what that stretch is called. */
export function pickRounds(rows, view, now) {
  const time = TIMES.find((t) => t.id === view.span) || TIMES.at(-1);
  const keys = keysOf(rows, time.id);
  if (keys) {
    const at = Math.max(0, Math.min(view.back || 0, keys.length - 1));
    const mine = rows.filter((r) => KEY[time.id](r) === keys[at]);
    const label = !mine.length ? time.label : time.id === 'game' ? `the game on ${dayWords(mine[0].at, true)}`
      : time.id === 'oneyear' ? keys[at] : `${MONTHS[Number(keys[at].slice(5)) - 1]} ${keys[at].slice(0, 4)}`;
    return { rows: mine, label, earlier: at < keys.length - 1, later: at > 0 };
  }
  return { rows: time.days ? rows.filter((r) => now - r.at < time.days * DAY) : rows, label: time.label, earlier: false, later: false };
}

/** A word's letters as its cards: "qu" is one card. */
const facesIn = (w, plain) => (plain ? [...w].map((c) => (c === 'q' ? 'Q' : c)) : [...w.replace(/qu/g, '1')].map((c) => (c === '1' ? 'q' : c)));
const tally = (list) => { const m = new Map(); for (const x of list) m.set(x, (m.get(x) || 0) + 1); return m; };
const ranked = (m) => [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
const mean = (ns) => ns.reduce((a, b) => a + b, 0) / ns.length;

/** Rounds put into days, months or years, whichever leaves a line that can be read: [{ label, rows }], oldest first. */
function stretches(rows) {
  if (!rows.length) return [];
  const long = rows.at(-1).at - rows[0].at;
  const [key, label] = long < 31 * DAY ? [(ms) => dayWords(ms, true), (ms) => dayWords(ms)]
    : long < 731 * DAY ? [monthKey, (ms) => MONTHS[new Date(ms).getMonth()].slice(0, 3)] : [yearKey, yearKey];
  const out = new Map();
  for (const r of rows) { const k = key(r.at); if (!out.has(k)) out.set(k, { label: label(r.at), rows: [] }); out.get(k).rows.push(r); }
  return [...out.values()];
}

/** Everything one view shows. `held(word)`: is it a word this screen keeps to itself? */
export function hubModel(all, view, { now = Date.now(), level } = {}) {
  const rows = (all || []).slice().sort((a, b) => a.at - b.at);
  const pick = pickRounds(rows, view, now);
  const wordsIn = (r) => (Array.isArray(r.words) ? r.words.filter((w) => typeof w === 'string' && /^[a-z]+$/.test(w)) : []);
  const words = pick.rows.flatMap(wordsIn);
  const inside = new Set(pick.rows);
  // NEW: the first time ever, as far as the rounds kept go back.
  const seen = new Set(), fresh = new Set();
  for (const r of rows) for (const w of wordsIn(r)) if (!seen.has(w)) { seen.add(w); if (inside.has(r)) fresh.add(w); }
  const letters = new Map(), pairs = [], worth = new Map();
  for (const r of pick.rows) {
    const pts = parsePoints(r.letterPoints || FIRST_POINTS_TEXT);
    for (const w of wordsIn(r)) {
      let sum = 0;
      for (const f of facesIn(w, Array.isArray(r.plainQ) && r.plainQ.includes(w))) { const l = letters.get(f) || { n: 0, points: 0 }; l.n += 1; l.points += pts[f] || 0; sum += pts[f] || 0; letters.set(f, l); }
      worth.set(w, Math.max(worth.get(w) || 0, sum));
      for (let i = 0; i + 1 < w.length; i += 1) pairs.push(w.slice(i, i + 2));
    }
  }
  const show = (w) => !heldBack(w, level);
  const ends = pick.rows.filter((r) => r.end);
  // LIKE WITH LIKE: a whole game of eight rounds and a short one of three are not on one line. The length played most is shown.
  const length = ranked(tally(ends.map((r) => r.rounds)))[0]?.[0] || 0;
  const games = ends.filter((r) => r.rounds === length);
  const since = rows.find((r) => Array.isArray(r.words));
  // A ROUND BESIDE THE SAME ROUND OF YOUR OTHER GAMES, all of them, played the same way: as between rounds (word_hands_stats.js).
  const beside = (r, of) => { const o = rows.filter((x) => x.way === r.way && x.round === r.round && !inside.has(x)).map(of);
    return o.length ? { average: Math.round(mean(o)), best: Math.max(...o) } : null; };
  const each = view.span === 'game' ? pick.rows.map((r) => ({ round: r.round, points: r.points, ...beside(r, (x) => x.points) })) : [];
  const last = pick.rows.at(-1);
  const game = view.span === 'game' && last?.end ? beside(last, (x) => x.total) : null;
  // LIKE WITH LIKE, as above: whole games as long as this one, played the same way, with the letters worth the same.
  const recent = view.span === 'game' && last ? rows.filter((r) => r.end && r.rounds === last.rounds && r.way === last.way
    && (r.letterPoints || '') === (last.letterPoints || '') && r.at <= last.at) : [];
  const zoom = view.zoom || 0, shownGames = recent.slice(-zoomGames(zoom));
  return { ...pick, view, each, game, recent: shownGames, zoomIn: zoom >= 0 && recent.length > CLOSE, zoomOut: recent.length > shownGames.length, rounds: pick.rows.length, points: pick.rows.reduce((n, r) => n + r.points, 0), length, games,
    finished: ends.length, played: ends.filter((r) => 'won' in r), words, different: tally(words), fresh, letters,
    pairs: tally(pairs), worth, show, wordsIn, partly: pick.rows.some((r) => !Array.isArray(r.words)), since: since ? since.at : 0 };
}

// ---- what each page says and draws -----------------------------------------------------------------------------
const chart = (svg, title) => (svg ? `<figure class="wh-hubfig"><figcaption>${esc(title)}</figcaption>${svg}</figure>` : '');
const line = (points, title) => (points.length > 1 ? chart(lineSvg({ buckets: points }), title) : '');
const bars = (rows, title) => chart(barSvg(rows), title);

const PAGE = {
  scores(m) {
    const facts = [`${many(m.rounds, 'round')}, ${many(m.points, 'point')}, ${many(Math.round(m.points / m.rounds), 'point')} a round.`];
    if (m.view.span === 'game') {
      const last = m.rows.at(-1);
      facts[0] = `${many(m.rounds, 'round')}. ${many(Number.isFinite(last.total) ? last.total : m.points, 'point')}.`;
      const top = m.rows.reduce((a, b) => (b.points > a.points ? b : a));
      facts.push(`Your best round was round ${top.round}, with ${many(top.points, 'point')}.`);
      if (m.game) facts.push(`${last.total > m.game.best ? 'Your best game yet. ' : ''}Your other games after ${many(last.round, 'round')}: average ${m.game.average}, best ${m.game.best}.`);
      const g = m.recent, like = `${WAYS[last.way] || ''}, ${many(last.rounds, 'round')} each`.replace(/^, /, '');
      // Four, so that each half is more than one game.
      if (g.length >= 4) {
        const half = Math.floor(g.length / 2), avg = (list) => Math.round(mean(list.map((r) => r.total)));
        const was = avg(g.slice(0, half)), is = avg(g.slice(-half));
        facts.push(`Your last ${half} games like this averaged ${is}. ${g.length % 2 ? `The first ${half} on the graph` : `The ${half} before`} averaged ${was}.`);
      } else if (g.length < 2) facts.push(`Your games ${like}, are put on a graph here from the second one on.`);
      const table = `<table class="wh-each"><caption>Each round, beside your other games</caption><thead><tr><th>Round</th><th>You</th><th>Average</th><th>Best</th></tr></thead><tbody>${m.each
        .map((e) => `<tr><th scope="row">${e.round}</th><td><b>${e.points}</b>${e.points > e.best ? ' new best' : ''}</td><td>${e.average ?? 'none yet'}</td><td>${e.best ?? 'none yet'}</td></tr>`).join('')}</tbody></table>`;
      const per = Math.ceil(g.length / FITS), dots = [];
      for (let to = g.length; to > 0; to -= per) { const some = g.slice(Math.max(0, to - per), to); dots.unshift({ label: dayWords(some.at(-1).at), value: Math.round(mean(some.map((r) => r.total))) }); }
      return { facts, draw: line(dots, `Points in your last ${g.length} games ${like}${per > 1 ? `. Each dot is the average of ${per} games` : ''}`) + table };
    }
    if (m.finished) facts.push(`${many(m.finished, 'whole game')}.`);
    if (m.view.span === 'all') facts.push(`The first one kept is from ${dayWords(m.rows[0].at, true)}.`);
    if (m.games.length) {
      const t = m.games.map((r) => r.total);
      facts.push(`Games of ${m.length} rounds: average ${Math.round(mean(t))}, best ${Math.max(...t)}.`);
    }
    if (m.played.length) facts.push(`Won ${m.played.filter((r) => r.won).length} of ${m.played.length} against somebody.`);
    // A few games are a point each; past what a line can label, the average of each day, month or year.
    const each = m.games.length <= 12;
    const pts = each ? m.games.map((r) => ({ label: dayWords(r.at), value: r.total }))
      : stretches(m.games).map((s) => ({ label: s.label, value: Math.round(mean(s.rows.map((r) => r.total))) }));
    const rounds = stretches(m.rows).map((s) => ({ label: s.label, value: Math.round(mean(s.rows.map((r) => r.points))) }));
    return { facts, draw: line(pts, each ? `Your games of ${m.length} rounds` : `Your average game of ${m.length} rounds`) + line(rounds, 'Average points in a round') };
  },
  words(m) {
    const shown = ranked(m.different).filter(([w]) => m.show(w));
    const facts = [`${many(m.words.length, 'word')}, ${m.different.size.toLocaleString('en-US')} different.`,
      m.view.span === 'all' ? '' : m.fresh.size ? `${many(m.fresh.size, 'word')} you had not used before.` : 'None you had not used before.'].filter(Boolean);
    const best = shown.slice().sort((a, b) => m.worth.get(b[0]) - m.worth.get(a[0]) || b[0].length - a[0].length)[0];
    const long = shown.slice().sort((a, b) => b[0].length - a[0].length || m.worth.get(b[0]) - m.worth.get(a[0]))[0];
    if (best) facts.push(`Worth the most: ${best[0].toUpperCase()}, ${many(m.worth.get(best[0]), 'point')}. Longest: ${long[0].toUpperCase()}.`);
    const news = [...m.fresh].filter(m.show);
    if (news.length) facts.push(`New: ${news.slice(-BARS).reverse().map((w) => w.toUpperCase()).join(', ')}${news.length > BARS ? `, and ${news.length - BARS} more` : ''}.`);
    const by = m.view.span === 'game' ? [] : stretches(m.rows);
    const seen = new Set();
    const diff = by.map((s) => ({ label: s.label, value: new Set(s.rows.flatMap(m.wordsIn)).size }));
    const fresh = by.map((s) => { let n = 0; for (const w of s.rows.flatMap(m.wordsIn)) if (m.fresh.has(w) && !seen.has(w)) { seen.add(w); n += 1; } return { label: s.label, value: n }; });
    return { facts, draw: line(diff, 'Different words') + line(fresh, 'Words you had not used before')
      + (shown[0]?.[1] > 1 ? bars(shown.slice(0, BARS).map(([w, value]) => ({ label: w.toUpperCase(), value })), 'The words you use most') : '') };
  },
  letters(m) {
    const list = [...m.letters].sort((a, b) => b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1));
    const total = list.reduce((n, [, l]) => n + l.n, 0);
    const rich = list.slice().sort((a, b) => b[1].points - a[1].points)[0];
    const none = 'abcdefghijklmnopqrstuvwxyz'.split('').filter((f) => !m.letters.has(f)).map(faceLabel);
    return { facts: [`${many(total, 'letter')} in words.`, `${faceLabel(rich[0])} brought in the most: ${many(rich[1].points, 'point')}.`,
      none.length && none.length < 13 ? `Not used: ${none.join(', ')}.` : ''].filter(Boolean),
    draw: bars(list.map(([f, l]) => ({ label: `${faceLabel(f)}, for ${many(l.points, 'point')}`, value: l.n })), 'How many times you used each letter') };
  },
  pairs(m) {
    const list = ranked(m.pairs);
    const sounds = SOUND_PAIRS.map((p) => ({ label: p.toUpperCase(), value: m.pairs.get(p) || 0 })).filter((r) => r.value).sort((a, b) => b.value - a.value);
    const n = (p) => m.pairs.get(p) || 0;
    return { facts: [`TH: ${many(n('th'), 'time')}. SH: ${many(n('sh'), 'time')}.`, `${many(m.pairs.size, 'different pair')} in your words.`],
      draw: bars(sounds, 'Two letters, one sound') + bars(list.slice(0, BARS).map(([p, value]) => ({ label: p.toUpperCase(), value })), 'The pairs you use most') };
  },
};

/** The words of a page, for a voice. */
export function hubWords(m) {
  if (!m.rounds) return m.view.span === 'all' ? 'No round has been kept yet. Finish one and it is counted here.' : `No round in ${m.label}.`;
  const kept = ['words', 'letters', 'pairs'].includes(m.view.page);
  if (kept && !m.words.length) return m.partly ? `The words of these rounds were not kept. Words are kept${m.since ? ` from ${dayWords(m.since, true)}` : ' from now on'}.` : 'No words in these rounds.';
  return [...PAGE[m.view.page](m).facts, kept && m.partly ? `Some rounds are from before ${dayWords(m.since, true)}, when words began to be kept.` : ''].filter(Boolean).join(' ');
}
/** One page. The drawings are pictures; the sentences say the same, and the numbers of every bar are in it. */
export function hubHtml(m) {
  const page = PAGES.find((p) => p.id === m.view.page) || PAGES[0];
  const some = m.rounds && (page.id === 'scores' || m.words.length);
  return `<section class="wh-hub" data-hub="${page.id}" data-span="${m.view.span}"><h3>${page.label}: ${esc(m.label)}</h3><p class="wh-hubsay">${esc(hubWords(m))}</p>`
    + `${some ? `<div class="wh-hubdraw">${PAGE[page.id](m).draw}</div>` : ''}</section>`;
}
/** The buttons of a view, in order: the other pages, the time, and the way to an earlier or a later one. */
export function hubItems(m) {
  const next = TIMES[(TIMES.findIndex((t) => t.id === m.view.span) + 1) % TIMES.length];
  return [...PAGES.filter((p) => p.id !== m.view.page).map((p) => ({ key: `hub:${p.id}`, label: p.label })),
    ...(m.view.page === 'scores' && m.zoomIn ? [{ key: 'hub:zoomin', label: 'Zoom in' }] : []),
    ...(m.view.page === 'scores' && m.zoomOut ? [{ key: 'hub:zoomout', label: 'Zoom out' }] : []),
    ...(m.earlier ? [{ key: 'hub:earlier', label: 'Earlier' }] : []), ...(m.later ? [{ key: 'hub:later', label: 'Later' }] : []),
    { key: 'hub:time', label: `Show ${next.label}` }];
}
/** The view after a press. */
export function hubPress(view, key) {
  const what = key.slice(4);
  if (what === 'earlier') return { ...view, back: (view.back || 0) + 1 };
  if (what === 'later') return { ...view, back: Math.max(0, (view.back || 0) - 1) };
  if (what === 'zoomin' || what === 'zoomout') return { ...view, zoom: Math.max(-1, (view.zoom || 0) + (what === 'zoomin' ? -1 : 1)) };
  if (what === 'time') return { ...view, back: 0, span: TIMES[(TIMES.findIndex((t) => t.id === view.span) + 1) % TIMES.length].id };
  return PAGES.some((p) => p.id === what) ? { ...view, page: what } : view;
}

export const HUB_CSS = `.wh-hub{width:100%;color:var(--text)}.wh-hub h3{margin:0 0 .3em;font-size:1.2em;color:var(--text-strong)}
.wh-hubsay{margin:0 0 .6em}.wh-hubdraw{display:flex;flex-wrap:wrap;gap:12px 28px}
.wh-hubfig{flex:1 1 260px;max-width:560px;margin:0}.wh-hubfig figcaption{font-weight:700;margin-bottom:4px}
.wh-hub .pc-svg{max-height:none}
.wh-each{flex:1 1 260px;max-width:560px;border-collapse:collapse;text-align:right}.wh-each caption{font-weight:700;text-align:left;margin-bottom:4px}
.wh-each th,.wh-each td{padding:.25em .4em;border-bottom:1px solid var(--border)}.wh-each tr>:first-child{text-align:left}`;
