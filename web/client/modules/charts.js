// modules/charts.js — CHARTS OF WHAT PLAYED ON THIS SCREEN: bars, a line over time, a pie, one number, or a list.
// Row 2.62, step 2. Mike, 2026-10-07: *"It would be nice for people to be able to visualize Spotify/Youtube plays ...
// There should be a data visualization module or set of modules."*
//
// ONE MODULE WITH A "SHOW AS" CHOICE, NOT FIVE MODULES. Argued:
//   * FOR five (a Bar chart, a Pie chart ... each its own module): each is one word in the Modules list, and a person
//     looking for "a pie" finds it by name.
//   * FOR one (chosen): all five answer the SAME questions (which plays, counted how, over when) and read the same
//     table aloud, so five modules would be five copies of the same settings and the same reading, drifting apart.
//     Changing how it is shown is a setting on the panel already there - and "Next view" walks the ready-made ones -
//     rather than removing a panel and adding another. Row 2.53 says most people never wire anything: one panel that
//     starts as "Top played this week" and has a button to see it other ways is the smaller thing to learn.
//   The library's search finds it under "chart", "graph", "bars", "pie" (the catalog entry's lead).
//
// *** WHOSE PLAYS IT SHOWS: THIS SCREEN'S OWN, AND NOBODY ELSE'S. *** Every play on this device carries the screen it
// was played on (plays.js), and this panel counts only the rows for the screen it is on (`ctx.profileId`). Argued:
//   * FOR a wider view (every play on this device): a family tablet where everybody's music shares a chart; a poster
//     of "the house's top songs".
//   * AGAINST, and it wins as the default: a screen belongs to one person (plays.js header), and a shared device is
//     exactly where one person's listening would show on another's screen without either choosing it. Mike: who sees
//     a person's listening "falls under the blanket of a larger permission like media or data" with finer ones at the
//     advanced level - and that permission is not built. So this shows the screen's own, and a "this device's, all
//     screens" choice waits for that permission (on Mike's list). A person with two screens on ONE device sees each
//     screen's plays on that screen, not both together; a per-person total needs the person on the row (not there).
// With no screen at all (a page trying the module out), it shows an EXAMPLE, labelled as one, never the device's plays.
//
// *** OR EVERYTHING IN THE NIMROD FOLDER, CHOSEN (row 2.91, Mike via chat CF 4, 2026-10-16: option (a), "her plays and
// his together on one chart, wherever he looks", "as an option"; "the default stays the browser"). *** "Plays from":
// this dashboard on this device (the default, unchanged), or every play in the person's Nimrod folder - every device
// that copies its plays there, every dashboard - merged with this device's own (a play copied there from here is
// counted once). The folder is the person's own place (history_place.js), and choosing it is the explicit choice the
// argument above waits for; it is never the default. How the files of another computer reach the folder (Google Drive
// on both, or a copy) is the folder's business; history_place.js `readAll` reads one level of folders too.
//
// SPOTIFY IS NOT COUNTED (play_charts.js header: its developer rules on listening statistics). No cover art, no
// thumbnails: the two services' rules on showing them are unchecked (row 2.62), so nothing here draws a picture of a
// song or a video.
//
// THE READING. Every chart is also a plain table (`<table>` in the panel: hidden from sight but read by a screen
// reader, and shown by "Show as a list"), and a sentence spoken aloud ("Say it", the first switch press, or
// "computer please, what played most" - actions.js CHART_ACTIONS). All three come from one model
// (play_charts.js `chartModel`), so the drawing, the table and the voice cannot disagree.
//
// NOTHING LEAVES THE DEVICE: it reads this browser's own record (plays.js `devicePlays`) and writes nothing but its own
// settings. Names for YouTube ids come from the YouTube panel on the screen (PLAY_LABELS_TOPIC), held in memory only.

import { registerModule } from '../module.js';
import { devicePlays, mergePlays } from '../plays.js';
import {
  chartModel, chartTable, spokenAnswer, normalizeChart, seriesColours, SERIES_TOKENS, CHART_DEFAULTS,
  WINDOWS, WINDOW_WORDS, SHOW_AS, SHOW_WORDS, WHAT_CHOICES, sourceWord, PLAY_LABELS_TOPIC, PLAY_KIND,
} from '../play_charts.js';
import { CHARTS_SAY_TOPIC } from '../actions.js';
// (2026-12-15, Mike's data dashboard; rows 2.612-2.617) OR THE DATA CHOSEN IN A DATA MANAGER PANEL: any table with dates
// and numbers (health results, a weather log, a spreadsheet), a line over time for each thing chosen, with its normal
// range where the table gives one. One Charts module for plays and for data, not a second charts module for data.
import { dataHub, emptyWords, seriesLabel, uncheckedWords } from '../data_hub.js';
import { seriesStats, numWords } from '../data_table.js';
import { resultSVG, dateTicks, CHART_PAD } from '../health_results.js';
import { groupsOf, joinSeries } from '../data_groups.js';

// The ready-made views "Next view" walks, in order. The first is what a new panel shows (row 2.53: most people never
// configure anything, so the default has to be the useful one). Each sets how it is shown, what is counted and over
// when; which player and how many stay as the person set them.
export const VIEWS = Object.freeze([
  Object.freeze({ id: 'top-week', label: 'Top played this week', show: 'bar', count: 'item', win: 'week' }),
  Object.freeze({ id: 'each-day', label: 'Plays each day this month', show: 'line', count: 'item', win: 'month' }),
  Object.freeze({ id: 'today', label: 'Plays today', show: 'number', count: 'item', win: 'today' }),
  Object.freeze({ id: 'kinds', label: 'What played, by kind, this week', show: 'pie', count: 'source', win: 'week' }),
  Object.freeze({ id: 'all-time', label: 'Most played of all time', show: 'list', count: 'item', win: 'all' }),
]);

/** The ready-made view after the one these settings match (the first when they match none). Pure. */
export function nextView(settings) {
  const s = normalizeChart(settings);
  const at = VIEWS.findIndex((v) => v.show === s.show && v.count === s.count && v.win === s.win);
  return VIEWS[(at + 1) % VIEWS.length];
}

// How often the panel reads the device's record again by itself: another tab on this device may have played
// something, and "today" turns over at midnight. Once a minute costs one IndexedDB read. [Plumbing; not a setting.]
export const REFRESH_MS = 60 * 1000;
// The longest label drawn inside a bar chart; the full name is always in the table. [Plumbing.]
export const LABEL_MAX = 42;

// Where the plays come from (row 2.91, above). Kept beside the chart's own settings, not in them: it changes what is
// read, not how it is counted.
export const FROM_CHOICES = Object.freeze(['auto', 'screen', 'folder', 'data']);
// How chosen data is shown, and how many of its charts at once (a panel is small; Next shows the next ones).
// 'together' (2026-12-27, Mike: "maybe if you wanted to compare that to medications ... That might end up being like a lot on
// the screen at once"): every chart in one column on ONE time line, with medicines and visits as bars and dots above them,
// so a day is the same place in each. Argued against one chart with everything on it: sodium and a heart rate share no
// scale, and ten lines cross. It is the default for a panel nobody has set; one set to 'lines' stays as it was.
export const DATA_SHOWS = Object.freeze(['together', 'lines', 'latest', 'count']);
// How many medicines and visits are drawn at once; "Next" shows the rest. Twelve names is about one panel's height. [Plumbing.]
export const LANES_MANY = 12;
const dayMs = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const msDay = (t) => new Date(t).toISOString().slice(0, 10);

/** Chosen things in words that belong on a time line, one lane each: [{ id, label, spans: [{ when, until, what }] }]. A
 *  medicine, a visit, or anything with an end date. A medicine in two strengths is one lane of two bars. PURE. */
export function lanesOf(v) {
  const groups = groupsOf((v.tables || []).map((t) => ({ ...t, rows: v.rows.filter((r) => r.table === t.id) })));
  return groups.flatMap((c) => c.items.map((it) => {
    const list = it.series.filter((s) => !s.numeric && (c.id === 'meds' || c.id === 'visits' || s.rows.some((r) => r.until)));
    const spans = [...new Map(list.flatMap((s) => s.rows).map((r) => [`${r.when}|${r.until}|${r.what}`, { when: r.when, until: r.until, what: r.what, open: c.id === 'meds' && !r.until }])).values()]
      .sort((a, b) => (a.when < b.when ? -1 : a.when > b.when ? 1 : 0));
    return { id: it.id, label: it.label, spans, keys: list.map((s) => s.key) };
  })).filter((l) => l.spans.length);
}
/** The one time line's two days: the dates chosen, else the charts' first and last, else the lanes'. PURE. */
export function sharedDays(choice, numeric, lanes) {
  const days = numeric.length ? numeric.flatMap((s) => s.rows.map((r) => r.when)) : lanes.flatMap((l) => l.spans.flatMap((s) => [s.when, s.until || s.when]));
  if (!days.length) return null;
  days.sort();
  let from = choice?.from || days[0], to = choice?.to || days[days.length - 1];
  if (to < from) to = from;
  // One day only: two weeks each side, so it has somewhere to stand.
  if (from === to) { from = msDay(dayMs(from) - 14 * 864e5); to = msDay(dayMs(to) + 14 * 864e5); }
  return { from, to };
}
const inDays = (l, d) => l.spans.some((s) => s.when <= d.to && (s.open || (s.until || s.when) >= d.from));
/** How wide to draw in a panel `px` wide, so that the writing in it is the size it was made: drawn at one width and shrunk,
 *  its dates could not be read on a phone. 40: the panel's own edges. Between the narrowest phone and a wide panel. PURE. */
export const drawWidth = (px) => Math.round(Math.max(260, Math.min(900, (Number(px) || 640) - 40)));
/** The lanes as one drawing, lined up with resultSVG at the same width. PURE. */
export function lanesSvg(lanes, { from, to }, w = 640) {
  const row = 34, h = lanes.length * row + CHART_PAD.b + 6, right = w - CHART_PAD.r;
  const x = (d) => Math.min(right, Math.max(CHART_PAD.l, CHART_PAD.l + ((dayMs(d) - dayMs(from)) / (dayMs(to) - dayMs(from))) * (right - CHART_PAD.l)));
  const n = (v) => v.toFixed(1);
  const axis = dateTicks(from, to, w).map((t) => `<line x1="${n(x(t.day))}" x2="${n(x(t.day))}" y1="0" y2="${h - CHART_PAD.b}" stroke="var(--border)" stroke-width="1"/>`
    + `<text x="${n(x(t.day))}" y="${h - 6}" text-anchor="middle" fill="var(--text-muted)" font-size="11">${t.label}</text>`).join('')
    || `<text x="${CHART_PAD.l}" y="${h - 6}" fill="var(--text-muted)" font-size="11">${from}</text><text x="${right}" y="${h - 6}" text-anchor="end" fill="var(--text-muted)" font-size="11">${to}</text>`;
  const body = lanes.map((l, i) => {
    const y = i * row + 24;
    const marks = l.spans.filter((s) => s.when <= to && (s.open || (s.until || s.when) >= from)).map((s) => {
      const words = `<title>${esc(`${s.what}, ${s.when}${s.until ? ` to ${s.until}` : s.open ? ', no end date in the table' : ''}`)}</title>`;
      if (s.until) return `<rect x="${n(x(s.when))}" y="${y - 5}" width="${n(Math.max(3, x(s.until) - x(s.when)))}" height="10" rx="3" fill="currentColor" fill-opacity="0.35" stroke="currentColor">${words}</rect>`;
      const dash = s.open ? `<line x1="${n(x(s.when))}" x2="${right}" y1="${y}" y2="${y}" stroke="currentColor" stroke-width="2" stroke-dasharray="3 5"/>` : '';
      const dot = s.when >= from ? `<circle cx="${n(x(s.when))}" cy="${y}" r="5" fill="currentColor"/>` : '';
      return `<g>${words}${dash}${dot}</g>`;
    }).join('');
    return `<g data-lane="${esc(l.id)}"><text x="${CHART_PAD.l}" y="${y - 10}" fill="var(--text)" font-size="13">${esc(clip(l.label))}</text>${marks}</g>`;
  }).join('');
  return `<svg class="hr-chart" viewBox="0 0 ${w} ${h}" width="100%" aria-hidden="true" focusable="false">${axis}${body}</svg>`;
}
// (row 2.683, Mike: "open tasks by person") HOW MANY OF THE CHOSEN LINES, BY WHO: one bar per value of a line's `source`
// (in a to-do list, #owner; in a health table, where it came from), for any table, numbers or words. A line with none is
// "No one named". With the To-do list's "To do", "Doing" and "Waiting for a check" ticked in the Data manager, it is the
// open tasks by person. Sub-tasks count too (todo_table.js gives each task a line). PURE.
export function countBySource(series = []) {
  const by = new Map();
  for (const s of series || []) for (const r of s.rows || []) { const k = String(r.source || ''); by.set(k, (by.get(k) || 0) + 1); }
  return [...by].map(([k, value]) => ({ key: k, label: k ? k.replace(/^./, (c) => c.toUpperCase()) : 'No one named', value }))
    .sort((a, b) => b.value - a.value || (!a.key) - (!b.key) || a.label.localeCompare(b.label));
}
export const DATA_MANY = Object.freeze([2, 4, 6, 9, 12]);
// How far back the folder is read, at most (a year and a month: the longest window short of "all time"). [Plumbing.]
export const FOLDER_SPAN_MS = 396 * 24 * 3600 * 1000;
/** This device's plays and the folder's, each play once (one copied to the folder from here is the same play). Pure. */
// mergePlays lives in plays.js since 2026-10-17 (the pickers merge the folder's plays too); exported here as before.
export { mergePlays };

const SETTINGS = [
  { key: 'show', label: 'Show as', kind: 'choice', default: CHART_DEFAULTS.show, level: 'standard',
    options: SHOW_AS.map((v) => ({ value: v, label: SHOW_WORDS[v] })) },
  { key: 'what', label: 'Which plays', kind: 'choice', default: CHART_DEFAULTS.what, level: 'standard',
    note: 'Spotify plays are left out. Spotify’s developer rules say an app should not make listening statistics from them.',
    options: WHAT_CHOICES.map((v) => ({ value: v, label: v === 'all' ? 'Everything played on this screen' : sourceWord(v) })) },
  { key: 'count', label: 'Count each', kind: 'choice', default: CHART_DEFAULTS.count, level: 'standard',
    options: [{ value: 'item', label: 'Song, video or photo' }, { value: 'source', label: 'Kind (YouTube, photos, music …)' },
      { value: 'by', label: 'Artist or channel (where one was kept)' }] },
  { key: 'win', label: 'Over what time', kind: 'choice', default: CHART_DEFAULTS.win, level: 'standard',
    options: WINDOWS.map((v) => ({ value: v, label: v === 'all' ? 'All time' : WINDOW_WORDS[v].charAt(0).toUpperCase() + WINDOW_WORDS[v].slice(1) })) },
  { key: 'top', label: 'How many to show', kind: 'choice', default: CHART_DEFAULTS.top, level: 'standard',
    options: [3, 5, 10, 20].map((n) => ({ value: n, label: String(n) })) },
  { key: 'sayTop', label: 'How many it says aloud', kind: 'choice', default: CHART_DEFAULTS.sayTop, level: 'advanced',
    options: [1, 3, 5].map((n) => ({ value: n, label: String(n) })) },
  { key: 'from', label: 'What it charts', kind: 'choice', default: 'auto', level: 'standard',
    note: 'The Nimrod folder holds the plays of every device that copies its plays there (People: where history is kept). '
      + 'Another computer’s plays show here once its folder and this one are the same, for example through Google Drive.',
    options: [{ value: 'auto', label: 'The chosen data if a Data manager panel is here, else this dashboard’s plays' },
      { value: 'screen', label: 'This dashboard, on this device' },
      { value: 'folder', label: 'Everything in the Nimrod folder: every device, every dashboard' },
      { value: 'data', label: 'The data chosen in a Data manager panel' }] },
  { key: 'dataShow', label: 'Chosen data shown as', kind: 'choice', default: 'together', level: 'standard',
    note: 'Only when it charts the data chosen in a Data manager panel.',
    options: [{ value: 'together', label: 'Stacked on one time line, with medicines and visits' }, { value: 'lines', label: 'A line over time for each' }, { value: 'latest', label: 'The latest of each, as a list' },
      { value: 'count', label: 'How many, by who (for a to-do list: open tasks by person)' }] },
  { key: 'dataMany', label: 'How many charts at once', kind: 'choice', default: 6, level: 'standard',
    note: 'Only for chosen data. Next shows the next ones.',
    options: DATA_MANY.map((n) => ({ value: n, label: String(n) })) },
];
export const CHART_SETTINGS = SETTINGS;

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clip = (s, n = LABEL_MAX) => { const t = String(s || ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// ---------------------------------------------------------------------------------------------
// THE DRAWINGS (pure: a model in, markup out). Colours are CSS variables only: `--pc-1` ... set on the panel from the
// theme's tokens that read on its surface (play_charts.js `seriesColours`), each falling back to a theme token.
// The SVG is a picture of the table that follows it, so it is `aria-hidden`; the table is what is read.
// ---------------------------------------------------------------------------------------------
const pc = (i) => `var(--pc-${i + 1}, var(${SERIES_TOKENS[i % SERIES_TOKENS.length]}))`;

/** Bars, longest is full width. `numbered: false`: a comparison, not a ranking - no numbers, a 0 has its row, and `on` marks one. */
export function barSvg(rows, { numbered = true } = {}) {
  const list = (rows || []).filter((r) => r && (r.value > 0 || !numbered));
  if (!list.length) return '';
  const W = 640, rowH = 68, pad = 6, valW = 64;
  const max = Math.max(1, ...list.map((r) => r.value));
  const H = list.length * rowH + pad;
  const body = list.map((r, i) => {
    const y = pad + i * rowH;
    const w = Math.max(4, ((W - valW - 4) * r.value) / max);
    return `<text x="0" y="${y + 22}" class="pc-svg-label">${esc(clip(numbered ? `${i + 1}. ${r.label}` : r.label))}</text>`
      + `<rect x="0" y="${y + 32}" width="${w.toFixed(1)}" height="26" rx="4" ${numbered || r.on ? `fill="${pc(0)}"` : `fill="none" stroke="${pc(0)}" stroke-width="3"`} class="pc-bar"/>`
      + `<text x="${(w + 8).toFixed(1)}" y="${y + 54}" class="pc-svg-value">${r.value}</text>`;
  }).join('');
  return `<svg class="pc-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMinYMin meet" aria-hidden="true" focusable="false">${body}</svg>`;
}

export function lineSvg(series) {
  const b = series?.buckets || [];
  if (!b.length) return '';
  const W = 640, H = 280, padL = 52, padR = 20, padT = 16, padB = 42;
  const iw = W - padL - padR, ih = H - padT - padB;
  const max = Math.max(1, ...b.map((x) => x.value));
  const xAt = (i) => padL + (b.length === 1 ? iw / 2 : (iw * i) / (b.length - 1));
  const yAt = (v) => padT + ih - (ih * v) / max;
  const ticks = [...new Set([0, Math.round(max / 2), max])];
  const grid = ticks.map((v) => `<line x1="${padL}" y1="${yAt(v).toFixed(1)}" x2="${W - padR}" y2="${yAt(v).toFixed(1)}" class="pc-grid"/>`
    + `<text x="${padL - 10}" y="${(yAt(v) + 7).toFixed(1)}" class="pc-svg-axis" text-anchor="end">${v}</text>`).join('');
  const every = b.length <= 8 ? 1 : Math.ceil(b.length / 6);
  // A date under the last dot is wider than the room beside it (padR), so it ends at the edge.
  const ends = (x, i) => i > 0 && i === b.length - 1 && String(x.label).length > 4;
  // The last one is always named, so a name just before it is left out: they would be on top of each other.
  const xl = b.map((x, i) => (((i % every === 0 && b.length - 1 - i >= every * 0.7) || i === b.length - 1)
    ? `<text x="${ends(x, i) ? W : xAt(i).toFixed(1)}" y="${H - 8}" class="pc-svg-axis" text-anchor="${ends(x, i) ? 'end' : 'middle'}">${esc(x.label)}</text>` : '')).join('');
  const pts = b.map((x, i) => `${xAt(i).toFixed(1)},${yAt(x.value).toFixed(1)}`).join(' ');
  const dots = b.map((x, i) => `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(x.value).toFixed(1)}" r="5" fill="${pc(0)}"/>`).join('');
  return `<svg class="pc-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">`
    + `${grid}${xl}<polyline points="${pts}" fill="none" stroke="${pc(0)}" stroke-width="3" stroke-linejoin="round" class="pc-line"/>${dots}</svg>`;
}

/** A pie, slices clockwise from the top in the rows' order, each numbered as the legend is. `colours` is how many
 *  series colours read on this theme (they repeat past that; the numbers and the legend tell slices apart). */
export function pieSvg(rows, { colours = 3 } = {}) {
  const list = (rows || []).filter((r) => r && r.value > 0);
  const sum = list.reduce((n, r) => n + r.value, 0);
  if (!sum) return '';
  const S = 260, c = S / 2, R = 122;
  const n = Math.max(1, Number(colours) | 0);
  let a0 = -Math.PI / 2;
  const parts = list.map((r, i) => {
    const frac = r.value / sum;
    const a1 = a0 + frac * Math.PI * 2;
    const fill = r.rest ? 'var(--surface-alt)' : pc(i % n);
    const mid = (a0 + a1) / 2;
    const lx = c + Math.cos(mid) * R * 0.64, ly = c + Math.sin(mid) * R * 0.64;
    const num = !r.rest && frac >= 0.06 ? `<text x="${lx.toFixed(1)}" y="${(ly + 8).toFixed(1)}" class="pc-slice-num" text-anchor="middle">${i + 1}</text>` : '';
    let shape;
    if (frac >= 0.9999) shape = `<circle cx="${c}" cy="${c}" r="${R}" fill="${fill}" class="pc-slice${r.rest ? ' pc-rest' : ''}"/>`;
    else {
      const large = frac > 0.5 ? 1 : 0;
      const x0 = c + Math.cos(a0) * R, y0 = c + Math.sin(a0) * R, x1 = c + Math.cos(a1) * R, y1 = c + Math.sin(a1) * R;
      shape = `<path d="M${c},${c} L${x0.toFixed(2)},${y0.toFixed(2)} A${R},${R} 0 ${large} 1 ${x1.toFixed(2)},${y1.toFixed(2)} Z" fill="${fill}" class="pc-slice${r.rest ? ' pc-rest' : ''}"/>`;
    }
    a0 = a1;
    return shape + num;
  }).join('');
  return `<svg class="pc-svg pc-pie" viewBox="0 0 ${S} ${S}" aria-hidden="true" focusable="false">${parts}</svg>`;
}

export function pieLegend(rows, { colours = 3 } = {}) {
  const list = (rows || []).filter((r) => r && r.value > 0);
  const sum = list.reduce((n, r) => n + r.value, 0);
  const n = Math.max(1, Number(colours) | 0);
  if (!sum) return '';
  return `<ol class="pc-legend" aria-hidden="true">${list.map((r, i) => `<li><span class="pc-sw${r.rest ? ' pc-rest' : ''}" style="background:${r.rest ? 'var(--surface-alt)' : pc(i % n)}"></span>`
    + `<span class="pc-leg-label">${r.rest ? '' : `${i + 1}. `}${esc(r.label)}</span>`
    + `<span class="pc-leg-value">${r.value} (${Math.round((r.value / sum) * 100)}%)</span></li>`).join('')}</ol>`;
}

export function tableHtml(model, { visible = false } = {}) {
  const t = chartTable(model);
  const body = t.rows.length
    ? t.rows.map(([a, b]) => `<tr><th scope="row">${esc(a)}</th><td>${esc(b)}</td></tr>`).join('')
    : `<tr><td colspan="2">${esc(model.emptyText || 'Nothing has played yet.')}</td></tr>`;
  return `<table class="pc-table${visible ? '' : ' pc-sr'}" data-reading>`
    + `<caption>${esc(t.caption)}</caption>`
    + `<thead><tr><th scope="col">${esc(t.head[0])}</th><th scope="col">${esc(t.head[1])}</th></tr></thead>`
    + `<tbody>${body}</tbody></table>`;
}

// ---------------------------------------------------------------------------------------------
// AN EXAMPLE, for a page with no screen (trying the module out): made-up plays, labelled as an example everywhere.
// ---------------------------------------------------------------------------------------------
export function examplePlays(now = Date.now()) {
  const day = 24 * 3600 * 1000;
  const out = [];
  const names = ['Example song A', 'Example song B', 'Example video C', 'Example song D', 'Example photo E'];
  const sources = ['folder', 'folder', 'youtube', 'folder', 'photos'];
  const counts = [7, 5, 4, 2, 1];
  counts.forEach((k, i) => {
    for (let j = 0; j < k; j += 1) {
      out.push({ kind: PLAY_KIND, created_at: new Date(now - ((i + j) % 6) * day * 0.4 - j * 60000).toISOString(),
        data: { source: sources[i], id: `example-${i}`, title: names[i] } });
    }
  });
  return out;
}

// The Charts panels mounted on this page, oldest first: the first one answers a spoken question, so two panels never
// talk over each other. Module scope on purpose - it is a fact about the page, not about one panel.
const live = [];

registerModule(
  { type: 'charts', title: 'Charts', core: 'new',
    description: 'What played on this screen, as bars, a line over time, a pie, one number or a list; or the data chosen in a Data manager panel, a line over time for each. It is read aloud when asked.',
    // `local`: it reads this device's own record and needs no server at all.
    dependsOn: 'local', importance: 'optional', settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const now = ctx.now || (() => Date.now());
    const me = String(ctx.instanceId || `charts-${Math.random().toString(36).slice(2)}`);
    const screen = ctx.profileId ? String(ctx.profileId) : null;
    const plays = ctx.plays || (screen ? devicePlays() : null);
    const labels = new Map();          // `${source}:${id}` -> a name a player on the screen gave; memory only
    const asked = new Set();           // ids already asked about, so drawing never asks twice
    let cfg = normalizeChart({});
    let asList = false;
    let lit = -1;
    let rootEl = null;
    let dead = false;
    let timer = null;
    let off = null;
    let lastSpeech = null;
    let lastSaid = '';
    let colours = 3;
    let again = null;
    let from = 'auto';                 // row 2.91: 'screen' | 'folder' | 'data' | 'auto' (data when a Data manager is on the page)
    let folderRows = null;             // the folder's plays, last read (null: not read, or not choosing it)
    let folderNote = '';               // why the folder could not be read, in words
    let folderAsk = 0;                 // which read is the newest
    const hub = ctx.dataHub || dataHub();
    let dataShow = 'together', dataMany = 6, dataPage = 0, lanePage = 0, drawnAt = 0;
    let offHub = null;

    const ownEvents = () => (plays ? plays.get().events || [] : examplePlays(now()));
    const fromFolder = () => from === 'folder' && !!plays && Array.isArray(folderRows);
    // 'auto' (the default since 2026-12-15): the chosen data when a Data manager panel is on this page, else this dashboard's
    // plays. Mike built his own data dashboard from the modules and his Charts panel kept showing plays.
    const showsData = () => from === 'data' || (from === 'auto' && hub.get().status !== 'none');
    const events = () => (fromFolder() ? mergePlays(ownEvents(), folderRows) : ownEvents());
    // From the folder: every dashboard's (no screen filter), since that is what was chosen.
    const model = (over = {}) => chartModel(events(), { ...cfg, ...over }, { screen: fromFolder() ? null : screen, now: now(), labels });

    /** Read the Nimrod folder's plays (row 2.91), when chosen. Never prompts: an unreadable folder is said, and the
     *  chart shows this dashboard's plays meanwhile. */
    async function readFolder() {
      if (from !== 'folder' || !plays) { folderRows = null; folderNote = ''; return; }
      const ask = ++folderAsk;
      const folder = ctx.history?.folder;
      if (!folder || typeof folder.readAll !== 'function') {
        folderRows = null;
        folderNote = 'This device has no Nimrod folder to read, so this shows this dashboard’s own plays.';
        return;
      }
      let rows = [];
      try {
        const st = typeof folder.status === 'function' ? await folder.status() : 'ready';
        if (st !== 'ready') {
          if (ask !== folderAsk) return;
          folderRows = null;
          folderNote = st === 'permission'
            ? 'The Nimrod folder needs “Allow it again” (People: where history is kept). Until then, this dashboard’s own plays.'
            : 'The Nimrod folder can’t be read on this device right now, so this shows this dashboard’s own plays.';
          return;
        }
        // 'plays': the folder's stream (history_place.js HISTORY_KINDS.plays), not the rows' kind.
        rows = await folder.readAll('plays', { since: cfg.win === 'all' ? null : now() - FOLDER_SPAN_MS });
      } catch { rows = []; }
      if (ask !== folderAsk) return;
      folderRows = Array.isArray(rows) ? rows.filter((r) => r && r.kind === PLAY_KIND) : [];
      folderNote = '';
    }

    function say(text) {
      lastSaid = text;
      if (!text || !ctx.output?.say) return;
      try {
        if (lastSpeech && ctx.output.cancel) ctx.output.cancel(lastSpeech);
        lastSpeech = ctx.output.say(text, { source: 'charts' });
      } catch (e) { console.error('charts: say', e); }
    }
    const sayChart = (over = {}) => say(spokenAnswer(model(over), { limit: cfg.sayTop }));

    // Names for the ids on show that kept none: asked of the players on the screen, once per id.
    function askLabels(m) {
      const want = {};
      for (const r of m.rows || []) {
        if (r.rest || !r.source || cfg.count !== 'item') continue;
        const key = `${r.source}:${r.key}`;
        if (asked.has(key) || labels.has(key)) continue;
        asked.add(key);
        (want[r.source] = want[r.source] || []).push(r.key);
      }
      if (!Object.keys(want).length) return;
      try {
        bus.publish(PLAY_LABELS_TOPIC, { ids: want, answer: (source, map) => {
          if (dead || !map || typeof map !== 'object') return;
          let changed = false;
          for (const [id, name] of Object.entries(map)) {
            if (typeof name === 'string' && name.trim()) { labels.set(`${source}:${id}`, name.trim().slice(0, 200)); changed = true; }
          }
          if (changed && again == null) again = setTimeout(() => { again = null; render(); }, 0);
        } });
      } catch (e) { console.error('charts: labels', e); }
    }

    // The theme's tokens, as they are on this panel, so the bars use one that reads on its surface.
    function paintColours() {
      try {
        const cs = getComputedStyle(rootEl);
        const vars = {};
        for (const t of ['--surface', ...SERIES_TOKENS]) vars[t] = cs.getPropertyValue(t).trim();
        if (!vars['--surface']) return;
        const ok = seriesColours(vars);
        colours = Math.max(1, Math.min(6, ok.length || 1));
        ok.slice(0, 6).forEach((c, i) => rootEl.style.setProperty(`--pc-${i + 1}`, `var(${c.token})`));
      } catch { /* the CSS fallbacks draw it */ }
    }

    function bodyHtml(m) {
      if (m.kind === 'number') {
        return `<p class="pc-num"><span class="pc-big" data-total>${m.total}</span>`
          + `<span class="pc-num-words">${m.total === 1 ? 'play' : 'plays'} ${esc(m.settings.win === 'all' ? 'in all' : WINDOW_WORDS[m.settings.win])}</span></p>`;
      }
      if (m.kind === 'list') return '';      // the table IS the list (and says when it is empty)
      if (m.empty) return `<p class="pc-empty" data-empty>${esc(m.emptyText)}</p>`;
      if (m.kind === 'line') return lineSvg(m.series);
      if (m.kind === 'pie') return `<div class="pc-pie-wrap">${pieSvg(m.rows, { colours })}${pieLegend(m.rows, { colours })}</div>`;
      return barSvg(m.rows);
    }

    // ---- the data chosen in a Data manager panel (2026-12-15) ----
    function dataModel() {
      const v = hub.view();
      const together = dataShow === 'together';
      const numeric = together ? joinSeries(v.series.filter((s) => s.numeric)) : v.series.filter((s) => s.numeric);
      const allLanes = together ? lanesOf(v) : [];
      const onLane = new Set(allLanes.flatMap((l) => l.keys));
      const words = v.series.filter((s) => !s.numeric && !onLane.has(s.key));
      const days = together ? sharedDays(v.choice, numeric, allLanes) : null;
      const lanes = days ? allLanes.filter((l) => inDays(l, days)) : [];
      const lanePages = Math.max(1, Math.ceil(lanes.length / LANES_MANY));
      if (lanePage >= lanePages) lanePage = lanePages - 1;
      const lanesShown = lanes.slice(lanePage * LANES_MANY, lanePage * LANES_MANY + LANES_MANY);
      const pages = Math.max(1, Math.ceil(numeric.length / dataMany));
      if (dataPage >= pages) dataPage = pages - 1;
      const shown = numeric.slice(dataPage * dataMany, dataPage * dataMany + dataMany);
      return { v, empty: emptyWords(v), numeric, words, pages, shown, days, lanes, lanesShown, lanePages, lanesOut: allLanes.length - lanes.length };
    }
    function dataSpoken(d) {
      if (d.empty) return d.empty;
      if (dataShow === 'count') { const c = countBySource(d.v.series); return c.length ? `By who: ${c.map((x) => `${x.label} ${x.value}`).join(', ')}.` : 'Nothing chosen to count.'; }
      const each = d.shown.map((s) => { const st = seriesStats(s); return `${seriesLabel(s, d.v.series)} ${numWords(st.latest?.value)}${s.unit ? ` ${s.unit}` : ''} on ${st.last}${st.latestWord === 'high' || st.latestWord === 'low' ? `, ${st.latestWord}` : ''}`; });
      const latest = each.length ? `The latest: ${each.join('; ')}.` : '';
      const lanes = d.lanesShown.length ? `On the time line: ${d.lanesShown.map((l) => l.label).join('; ')}.` : '';
      return [latest, lanes].filter(Boolean).join(' ') || 'Nothing chosen has numbers or an end date.';
    }
    function renderData() {
      const d = dataModel();
      const btn = (a, label, extra = '') => `<button type="button" class="pc-btn" data-walk data-act="${a}"${extra}>${esc(label)}</button>`;
      if (d.empty) {
        rootEl.innerHTML = `<div class="pc" data-charts data-kind="data"><p class="pc-title" data-title>Chosen data</p><p class="pc-empty" data-empty>${esc(d.empty)}</p></div>`;
        return;
      }
      if (dataShow === 'count') {
        const c = countBySource(d.v.series);
        const total = c.reduce((n, x) => n + x.value, 0);
        const tableC = `<table class="pc-table${asList ? '' : ' pc-sr'}" data-reading><caption>How many, by who</caption>`
          + '<thead><tr><th scope="col">Who</th><th scope="col">How many</th></tr></thead><tbody>'
          + c.map((x) => `<tr data-who="${esc(x.key)}"><th scope="row">${esc(x.label)}</th><td>${x.value}</td></tr>`).join('') + '</tbody></table>';
        rootEl.innerHTML = `<div class="pc" data-charts data-kind="data-count" data-list="${asList ? '1' : '0'}">
            <p class="pc-title" data-title>Chosen data: ${total} line${total === 1 ? '' : 's'}, by who</p>
            ${asList ? '' : `<div class="pc-body" data-body>${barSvg(c)}</div>`}${tableC}
            <div class="pc-btns">${btn('say', 'Say it')}${btn('aslist', asList ? 'Show the chart' : 'Show as a list', ` aria-pressed="${asList ? 'true' : 'false'}"`)}</div>
            <p class="pc-said" role="status" aria-live="polite" data-said>${esc(lastSaid)}</p></div>`;
        paintLit();
        return;
      }
      const wide = drawWidth(drawnAt = rootEl.clientWidth);
      const row = (s) => { const st = seriesStats(s); return { s, st, label: seriesLabel(s, d.v.series), latest: `${numWords(st.latest?.value)}${s.unit ? ` ${s.unit}` : ''}` }; };
      const list = (dataShow === 'latest' || asList ? d.numeric : d.shown).map(row);
      const table = `<table class="pc-table${dataShow === 'latest' || asList ? '' : ' pc-sr'}" data-reading><caption>The latest of each chosen</caption>`
        + '<thead><tr><th scope="col">What</th><th scope="col">Latest</th><th scope="col">Range</th><th scope="col">On</th></tr></thead><tbody>'
        + list.map((x) => `<tr data-series="${esc(x.s.key)}"><th scope="row">${esc(x.label)}</th><td>${esc(x.latest)}</td><td>${esc(x.st.latestWord)}</td><td>${esc(x.st.last)}</td></tr>`).join('')
        + '</tbody></table>';
      const lanesFig = asList || !d.lanesShown.length ? '' : `<figure class="pc-fig" data-lanes><figcaption><strong>Medicines, visits and other dates</strong></figcaption>${lanesSvg(d.lanesShown, d.days, wide)}
        <p class="pc-note">A bar runs from a start date to an end date in your tables; a break in between may not show. Dashes mean the table has no end date.</p></figure>`;
      const laneRows = asList ? d.lanes : d.lanesShown;
      const laneTable = laneRows.length ? `<table class="pc-table${asList ? '' : ' pc-sr'}" data-lanes-reading><caption>Medicines, visits and other dates</caption><thead><tr><th scope="col">What</th><th scope="col">When</th></tr></thead><tbody>${
        laneRows.map((l) => `<tr><th scope="row">${esc(l.label)}</th><td>${l.spans.map((s) => esc(`${s.when}${s.until ? ` to ${s.until}` : s.open ? ', no end date' : ''}`)).join('<br>')}</td></tr>`).join('')}</tbody></table>` : '';
      const lanesNote = d.lanesOut > 0 ? `<p class="pc-note" data-lanes-out>${d.lanesOut} more ${d.lanesOut === 1 ? 'is' : 'are'} outside these dates.</p>` : '';
      const lanePaging = asList || d.lanePages < 2 ? '' : `<div class="pc-btns">${btn('lprev', 'Earlier names', lanePage > 0 ? '' : ' disabled')}${btn('lnext', 'More names', lanePage < d.lanePages - 1 ? '' : ' disabled')}<span class="pc-note">${lanePage + 1} of ${d.lanePages}</span></div>`;
      const charts = dataShow === 'latest' || asList || !d.shown.length ? '' : `<div class="pc-multi${d.days ? ' pc-stack' : ''}" data-body>${d.shown.map((s) => {
        const x = row(s);
        const svg = resultSVG({ test: x.label, rows: s.rows.filter((r) => r.value != null).map((r) => ({ ...r, date: r.when, test: x.label })) },
          d.days ? { ...d.days, w: wide, h: 130 } : {});
        const out = x.st.latestWord === 'high' || x.st.latestWord === 'low';
        return `<figure class="pc-fig" data-series="${esc(s.key)}"><figcaption><strong>${esc(x.label)}</strong> ${esc(x.latest)}${out ? ` <span class="pc-flag">${esc(x.st.latestWord)}</span>` : ''} <span class="pc-note">${esc(x.st.last)}${s.from > 1 ? `, from ${s.from} tables` : ''}</span></figcaption>${svg}</figure>`;
      }).join('')}</div>`;
      const paging = dataShow === 'latest' || asList || d.pages < 2 ? ''
        : `${btn('dprev', 'Earlier ones', dataPage > 0 ? '' : ' disabled')}${btn('dnext', `Next ${dataMany}`, dataPage < d.pages - 1 ? '' : ' disabled')}<span class="pc-note" data-page>${dataPage + 1} of ${d.pages}</span>`;
      const wordsOnly = d.words.length ? `<p class="pc-note" data-words-only>${d.words.length} chosen thing${d.words.length === 1 ? ' is' : 's are'} in words, not numbers (the Timeline and Data info show ${d.words.length === 1 ? 'it' : 'them'}).</p>` : '';
      const unchecked = uncheckedWords(d.v);   // (JY 3) a table the import rebuilt and no check has passed since
      rootEl.innerHTML = `<div class="pc" data-charts data-kind="data" data-list="${dataShow === 'latest' || asList ? '1' : '0'}">
          <p class="pc-title" data-title>Chosen data: ${[d.numeric.length || !d.lanes.length ? `${d.numeric.length} with numbers` : '', d.lanes.length ? `${d.lanes.length} on the time line` : ''].filter(Boolean).join(', ')}</p>
          ${unchecked ? `<p class="pc-note" data-unchecked>${esc(unchecked)}</p>` : ''}
          ${lanesFig}${lanePaging}${charts}${d.numeric.length || !d.lanes.length ? table : ''}${laneTable}${lanesNote}${wordsOnly}
          <div class="pc-btns">${btn('say', 'Say it')}${dataShow === 'latest' ? '' : btn('aslist', asList ? 'Show the charts' : 'Show as a list', ` aria-pressed="${asList ? 'true' : 'false'}"`)}${paging}</div>
          <p class="pc-said" role="status" aria-live="polite" data-said>${esc(lastSaid)}</p></div>`;
      paintLit();
    }

    function render() {
      if (dead || !rootEl) return;
      if (showsData()) { renderData(); return; }
      paintColours();
      const m = model();
      const listShown = m.kind === 'list' || (asList && m.kind !== 'number');
      const btn = (act, label, extra = '') => `<button type="button" class="pc-btn" data-walk data-act="${act}"${extra}>${esc(label)}</button>`;
      const more = m.more && (m.kind === 'bar' || m.kind === 'list') ? `<p class="pc-note">${m.more} more not shown.</p>` : '';
      const example = plays ? '' : '<p class="pc-note" data-example>An example, not real plays. On a screen, this shows that screen’s own plays.</p>';
      const fromWords = from !== 'folder' || !plays ? ''
        : `<p class="pc-note" data-from>${esc(fromFolder() ? 'Every device and dashboard in the Nimrod folder.' : folderNote)}</p>`;
      rootEl.innerHTML = `
        <div class="pc" data-charts data-kind="${esc(m.kind)}" data-list="${listShown ? '1' : '0'}">
          <p class="pc-title" data-title>${esc(m.title)}</p>
          ${example}
          ${fromWords}
          ${listShown ? '' : `<div class="pc-body" data-body>${bodyHtml(m)}</div>`}
          ${tableHtml(m, { visible: listShown })}
          ${more}
          <div class="pc-btns">
            ${btn('say', 'Say it')}
            ${m.kind === 'list' || m.kind === 'number' ? '' : btn('aslist', asList ? 'Show the chart' : 'Show as a list', ` aria-pressed="${asList ? 'true' : 'false'}"`)}
            ${btn('view', `Next view: ${nextView(cfg).label}`)}
          </div>
          <p class="pc-said" role="status" aria-live="polite" data-said>${esc(lastSaid)}</p>
        </div>`;
      paintLit();
      askLabels(m);
    }

    // ---- the walk (the scoreboard's: hidden until the first verb; the first select says the chart) ----
    const walk = () => [...mount.querySelectorAll('[data-walk]')];
    function paintLit() {
      const list = walk();
      if (lit >= list.length) lit = list.length ? list.length - 1 : -1;
      list.forEach((b, i) => { if (i === lit) { b.dataset.on = '1'; b.setAttribute('aria-current', 'true'); } else { delete b.dataset.on; b.removeAttribute('aria-current'); } });
    }
    function moveLit(d) {
      const n = walk().length;
      if (!n) return;
      lit = lit < 0 ? (d > 0 ? 0 : n - 1) : ((lit + d) % n + n) % n;
      paintLit();
    }
    function selectLit() {
      if (lit < 0) { if (showsData()) say(dataSpoken(dataModel())); else sayChart(); render(); return; }
      act(walk()[lit]);
    }

    function setCfg(patch) {
      cfg = normalizeChart({ ...cfg, ...patch });
      try { state?.set?.(patch); } catch { /* memory only */ }
      render();
    }
    function act(b) {
      if (!b || dead) return;
      const a = b.dataset.act;
      if (a === 'say') { if (showsData()) say(dataSpoken(dataModel())); else sayChart(); render(); return; }
      if (a === 'dnext' || a === 'dprev') { dataPage = Math.max(0, dataPage + (a === 'dnext' ? 1 : -1)); render(); return; }
      if (a === 'lnext' || a === 'lprev') { lanePage = Math.max(0, lanePage + (a === 'lnext' ? 1 : -1)); render(); return; }
      if (a === 'aslist') { asList = !asList; try { state?.set?.({ asList }); } catch { /* memory only */ } render(); return; }
      if (a === 'view') { const v = nextView(cfg); setCfg({ show: v.show, count: v.count, win: v.win }); }
    }
    function onClick(e) {
      const b = e.target instanceof Element ? e.target.closest('[data-act]') : null;
      if (b && mount.contains(b)) act(b);
    }

    function applyState(s) {
      const snap = s || {};
      cfg = normalizeChart({ ...CHART_DEFAULTS, ...Object.fromEntries(SETTINGS.map((d) => [d.key, snap[d.key]]).filter(([, v]) => v !== undefined)) });
      asList = snap.asList === true;
      const was = from;
      from = FROM_CHOICES.includes(snap.from) ? snap.from : 'auto';
      dataShow = DATA_SHOWS.includes(snap.dataShow) ? snap.dataShow : 'together';
      dataMany = DATA_MANY.includes(Number(snap.dataMany)) ? Number(snap.dataMany) : 6;
      if (from !== was) { folderRows = null; folderNote = ''; if (from === 'folder') readFolder().then(() => { if (!dead) render(); }); }
    }

    function reload() {
      if (!plays || typeof plays.loadAll !== 'function') { render(); return; }
      Promise.resolve(plays.loadAll()).catch(() => {}).then(() => readFolder()).catch(() => {}).then(() => { if (!dead) render(); });
    }

    return {
      __probe: () => ({ cfg: { ...cfg }, asList, lit, screen, example: !plays, from, dataShow, dataMany, dataPage, fromFolder: fromFolder(), folderNote, labels: Object.fromEntries(labels),
        said: lastSaid, colours, first: live[0] === me, model: model() }),
      init() {
        let cssHref = '';
        try { cssHref = new URL('../charts.css', import.meta.url).href; } catch { /* unstyled, still works */ }
        mount.innerHTML = `${cssHref ? `<link rel="stylesheet" data-charts-css href="${esc(cssHref)}">` : ''}<div class="pc-wrap" data-charts-root></div>`;
        rootEl = mount.querySelector('[data-charts-root]');
        mount.addEventListener('click', onClick);
        applyState(state?.get?.());
        state?.subscribe?.((s) => { if (dead) return; applyState(s); render(); });
        live.push(me);
        bus.subscribe('charts/next', () => moveLit(1));
        bus.subscribe('charts/prev', () => moveLit(-1));
        bus.subscribe('charts/select', () => selectLit());
        // "Computer please, what played most": the first Charts panel on the page answers, for the window asked.
        bus.subscribe(CHARTS_SAY_TOPIC, (p) => {
          if (dead || live[0] !== me) return;
          const win = p && WINDOWS.includes(p.win) ? p.win : cfg.win;
          // A spoken question is about things played, so a panel showing a line or a number answers with its top items.
          const show = cfg.show === 'line' || cfg.show === 'number' ? 'bar' : cfg.show;
          sayChart({ win, show });
          render();
        });
        if (plays && typeof plays.subscribe === 'function') off = plays.subscribe(() => render());
        offHub = hub.subscribe(() => { if (from === 'data' || from === 'auto') render(); });
        render();
        reload();
        timer = setInterval(reload, REFRESH_MS);
      },
      onResize() { if (!dead && rootEl && dataShow === 'together' && showsData() && rootEl.clientWidth && rootEl.clientWidth !== drawnAt) render(); },
      onShow() { reload(); },
      onHide() { try { state?.flush?.(); } catch { /* nothing to do */ } },
      destroy() {
        dead = true;
        const i = live.indexOf(me);
        if (i >= 0) live.splice(i, 1);
        if (timer != null) { clearInterval(timer); timer = null; }
        if (again != null) { clearTimeout(again); again = null; }
        try { typeof off === 'function' && off(); } catch { /* gone */ }
        try { offHub?.(); } catch { /* gone */ }
        mount.removeEventListener('click', onClick);
        try { if (lastSpeech && ctx.output?.cancel) ctx.output.cancel(lastSpeech); } catch { /* gone */ }
      },
    };
  },
);
