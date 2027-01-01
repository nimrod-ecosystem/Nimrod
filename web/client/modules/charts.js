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
import { dataHub, emptyWords, seriesLabel, tableWords, uncheckedWords } from '../data_hub.js';
import { seriesStats, numWords, chooseRows } from '../data_table.js';
import { mountChartPicker } from '../chart_picker.js';
import { createPanelButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';
import { resultSVG } from '../health_results.js';
import { joinSeries } from '../data_groups.js';
import { lanesOf, sharedDays, inDays, linesOf, daysOf, chartSvg, dayAt, dayFacts, periodsOf, inPeriods, spanWords, blockWords, laneBlocks, COLORS } from '../health_chart.js';
import { createMainEvents, notesNaming, saveEventsFile, openEventsFile } from '../main_events.js';
import { contrast, luminance, themeOn, pageTheme, paintedThemeId } from '../theme.js';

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
// 'together' (2026-12-27; ONE picture since 2027-01-01, Mike: "it should be like one graph"): health_chart.js draws the medicines as bars and the
// numbers as lines over them on one time line, and says there how two units share a picture without seeming to match. The default.
export const DATA_SHOWS = Object.freeze(['together', 'lines', 'latest', 'count']);
export { lanesOf, sharedDays };
// How the one chart looks: doses as stacked blocks (the default since 2027-01-01, Mike: "it almost looked like a MIDI readout") or as the height of a bar,
// each in flat colors or made of something from the theme (materials.js). [value, the setting's words, the button's words]. The button goes round them.
const LOOK_WORDS = Object.freeze([['blocks', 'Blocks, one for each step of dose', 'blocks'], ['blocks-theme', 'Blocks made of something from the theme', 'theme blocks'],
  ['plain', 'Bars, higher for a higher dose', 'bars'], ['theme', 'Bars made of something from the theme', 'theme bars']]);
export const DATA_LOOKS = Object.freeze(LOOK_WORDS.map(([v]) => v));
// What the bars are made of in each theme, by materials.js's names and levels; a theme not here is felt, the crafted look's own. High contrast stays plain.
const MADE_OF = Object.freeze({ forge: ['brass', 'drawn'], steampunk: ['brass', 'drawn'], medieval: ['wool', 'crafted'], winter: ['yarn', 'crafted'], christmas: ['yarn', 'crafted'], contrast: null });
// Eight colors in an order where neighbors stay apart for the usual kinds of color blindness (the order is what makes it so), for a light and a dark
// panel. More than eight things: a color comes round again, and every row and line has its name beside it, so a color is never the only way to tell.
const HUES = Object.freeze({ light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'], dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'] });
const HEX6 = /^#[0-9a-f]{6}$/i;
const toward = (a, b, k) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;
/** The eight colors for a panel's surface, each moved toward its words' color until it stands out from it (3 to 1, the least for a shape). PURE. */
export function huesFor(surface, ink) {
  const s = HEX6.test(surface) ? surface : '#ffffff', i = HEX6.test(ink) ? ink : luminance(s) > 0.3 ? '#000000' : '#ffffff';
  return HUES[luminance(s) > 0.3 ? 'light' : 'dark'].map((c) => { let out = c; for (let k = 0.1; contrast(out, s) < 3 && k <= 1; k += 0.1) out = toward(c, i, k); return out; });
}
/** How wide to draw in a panel `px` wide, so that the writing in it is the size it was made: drawn at one width and shrunk,
 *  its dates could not be read on a phone. 40: the panel's own edges. Between the narrowest phone and a wide panel. PURE. */
export const drawWidth = (px) => Math.round(Math.max(260, Math.min(1500, (Number(px) || 640) - 40)));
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
    options: [{ value: 'together', label: 'One chart on one time line, with medicines as bars' }, { value: 'lines', label: 'A line over time for each' }, { value: 'latest', label: 'The latest of each, as a list' },
      { value: 'count', label: 'How many, by who (for a to-do list: open tasks by person)' }] },
  { key: 'dataLook', label: 'How that one chart looks', kind: 'choice', default: 'blocks', level: 'standard',
    note: 'Only for one chart on one time line. The numbers are the same either way.',
    options: LOOK_WORDS.map(([value, label]) => ({ value, label })) },
  { key: 'dataOver', label: 'Lay the lines over the medicines', kind: 'toggle', default: false, level: 'standard',
    note: 'Off: the lines are above the medicines in the same picture.' },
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
    dependsOn: 'local', importance: 'optional', settings: [...SETTINGS, PANEL_BUTTONS_FIELD] },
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
    let dataShow = 'together', dataMany = 6, dataPage = 0, drawnAt = 0;
    // The one chart: what is picked and the day marked (memory only: each is a name or a day from somebody's tables), the look, and the last drawing.
    let picked = '', atDay = '', over = false, look = 'blocks', drawn = null, paints = null, paintsFor = '';
    const slot = new Map();            // a thing keeps its color while other things come and go
    const colorOf = (id) => { if (!slot.has(id)) slot.set(id, (slot.size % COLORS) + 1); return slot.get(id); };
    let offHub = null;
    // "What to show" is on the bar while this panel is picked, and opens the bar's row (bar_row.js). With no bar it is on the panel, and opens here.
    let pickEl = null, pickShut = null;
    const own = createPanelButtons(ctx, { items: () => (showsData() && hub.get().pick ? [{ key: 'show', label: 'What to show', row: true }] : []),
      press: () => {}, redraw: () => { if (!own.here()) shutPicker(); if (!dead && rootEl) render(); }, row: (key, el) => mountChartPicker(el, { hub }) });
    function shutPicker() { pickShut?.(); pickShut = null; pickEl?.remove(); pickEl = null; }
    function togglePicker() {
      if (pickEl) { shutPicker(); render(); return; }
      pickEl = mount.ownerDocument.createElement('div');
      pickEl.className = 'pc-events'; pickEl.dataset.picker = '';
      rootEl.after(pickEl);
      pickShut = mountChartPicker(pickEl, { hub });
      render();
      pickEl.scrollIntoView?.({ block: 'nearest' });
    }
    // The main events somebody marked, and the box to add and take them away: a part of its own, because the chart is drawn again whenever a table arrives.
    let events2 = [], evEl = null, evSaid = '';
    const marked = createMainEvents({ ...(ctx.folderStore ? { store: ctx.folderStore } : {}), onList: (l) => { events2 = l; if (!dead && rootEl) { render(); paintEvents(); } } });
    function paintEvents() {
      if (!evEl) return;
      const was = { day: evEl.querySelector('[data-ev-day]')?.value || '', title: evEl.querySelector('[data-ev-title]')?.value || '' };
      evEl.innerHTML = `<p class="pc-note">Mark the days that matter, and they stand under the chart. They are kept in this browser on this device, and are not sent to the site. Another device does not have them, and clearing this browser’s data removes them, so save them to a file after you change them.</p>
        <div class="pc-btns"><label class="pc-note">Day <input type="date" class="pc-in" data-ev-day value="${esc(was.day || atDay)}"></label><label class="pc-note">What happened <input type="text" class="pc-in" maxlength="80" data-ev-title value="${esc(was.title)}"></label>
        <button type="button" class="pc-btn" data-walk data-act="evadd">Add it</button></div>
        <ul class="pc-evs">${events2.map((e) => `<li>${esc(e.day)}: ${esc(e.title)} <button type="button" class="pc-btn" data-walk data-act="evdel" data-ev="${esc(e.id)}" aria-label="Remove ${esc(e.title)}">Remove</button></li>`).join('')}</ul>
        <div class="pc-btns"><button type="button" class="pc-btn" data-walk data-act="evsave"${events2.length ? '' : ' disabled'}>Save them to a file</button><button type="button" class="pc-btn" data-walk data-act="evload">Load them from a file</button></div>
        <p class="pc-said" role="status" data-ev-said>${esc(evSaid)}</p>`;
      paintLit();
    }
    async function addEvent(day, title) {
      evSaid = await marked.add(day, title) || `Added: ${title.trim()}.`;
      if (dead) return;
      if (evSaid.startsWith('Added') && evEl) { evEl.innerHTML = ''; }
      if (evEl) paintEvents(); else { lastSaid = evSaid; render(); }
    }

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
      // Where a note names a medicine: in every dated line of the tables in use, chosen or not. Worked out once for each set of tables.
      const tables = hub.get().tables;
      if (named.tables !== tables) named = { tables, by: new Map(), rows: tables.flatMap((t) => t.rows) };
      for (const l of lanes) {
        if (l.cat !== 'meds') continue;
        if (!named.by.has(l.id)) { const own = new Set(l.keys), mine = new Set(v.series.filter((s) => own.has(s.key)).flatMap((s) => s.rows)); named.by.set(l.id, notesNaming(named.rows, l.label, mine)); }
        l.notes = named.by.get(l.id);
      }
      const pages = Math.max(1, Math.ceil(numeric.length / dataMany));
      if (dataPage >= pages) dataPage = pages - 1;
      const shown = numeric.slice(dataPage * dataMany, dataPage * dataMany + dataMany);
      // "Only while": the days its medicines are listed, from every table in use, shown or not.
      const asked = together && days ? v.choice.during || [] : [];
      const whiles = asked.length ? { names: asked.map((w) => w.label), missing: asked.some((w) => !w.keys.length),
        ...periodsOf(asked.map((w) => { const rows = w.keys.length ? chooseRows(tables.flatMap((t) => t.rows), { tables: v.choice.tables, series: w.keys }) : []; return lanesOf({ tables, rows })[0] || { label: w.label, spans: [] }; }), days) } : null;
      return { v, whiles, empty: emptyWords(v), numeric, words, pages, shown, days, lanes, lanesOut: allLanes.length - lanes.length };
    }
    function dataSpoken(d) { return d.empty || [d.v.more, chosenSpoken(d)].filter(Boolean).join(' '); }
    function chosenSpoken(d) {
      if (dataShow === 'count') { const c = countBySource(d.v.series); return c.length ? `By who: ${c.map((x) => `${x.label} ${x.value}`).join(', ')}.` : 'Nothing chosen to count.'; }
      const now = dataShow === 'together' && (picked || atDay) ? keyOf(d).say : '';
      if (now) return now;
      const each = d.shown.map((s) => { const st = seriesStats(s); return `${seriesLabel(s, d.v.series)} ${numWords(st.latest?.value)}${s.unit ? ` ${s.unit}` : ''} on ${st.last}${st.latestWord === 'high' || st.latestWord === 'low' ? `, ${st.latestWord}` : ''}`; });
      const latest = each.length ? `The latest: ${each.join('; ')}.` : '';
      const lanes = d.lanes.length ? `On the time line: ${d.lanes.map((l) => l.label).join('; ')}.` : '';
      return [latest, lanes].filter(Boolean).join(' ') || 'Nothing chosen has numbers or an end date.';
    }
    /** The key under the one chart: the thing picked, and everything there is on the day marked. -> { html, say }. */
    function keyOf(d, id = picked, day = atDay) {
      const lines = d.days ? linesOf(d.whiles ? d.shown.map((s) => ({ ...s, rows: s.rows.filter((r) => inPeriods(r.when, d.whiles.periods)) })) : d.shown, d.days, (s) => seriesLabel(s, d.v.series)) : [];
      const lane = d.lanes.find((l) => l.id === id), line = lines.find((l) => l.id === id) || (!lane && lines.length === 1 ? lines[0] : null);
      const sw = (x) => `<span class="pc-sw" style="background:var(--hc-${colorOf(x)})"></span>`;
      let html = '', say = '';
      if (lane) {
        const all = lane.spans.map((s) => spanWords(s, { lasts: lane.cat === 'meds' }));
        const worth = inBlocks() && lane.cat === 'meds' ? blockWords(laneBlocks(lane)) : '';
        html = `<p><strong>${sw(lane.id)} ${esc(lane.label)}</strong>${worth ? ` ${esc(worth)}.` : ''}</p><ul>${all.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
        say = `${lane.label}. ${all.join(' ')}`;
      } else if (line) {
        const range = line.low != null || line.high != null ? ` The range its table gives: ${[line.low, line.high].map((x) => (x == null ? 'none' : numWords(x))).join(' to ')}.` : '';
        const what = `in ${line.unit || 'no unit its table gives'}, ${numWords(Math.min(...line.rows.map((r) => r.value)))} to ${numWords(Math.max(...line.rows.map((r) => r.value)))} in these dates.${range}`;
        html = `<p><strong>${sw(line.id)} ${esc(line.label)}</strong> ${esc(what)} The numbers at the right edge are its own.</p>`;
        say = `${line.label}, ${what}`;
      }
      if (day && d.days) {
        const facts = dayFacts(d.lanes, lines, day);
        const mainly = events2.filter((e) => e.day === day).map((e) => e.title), notes = (lane?.notes || []).filter((x) => x.when === day);
        if (mainly.length) { html = `<p data-main-event><strong>Main event:</strong> ${esc(mainly.join('; '))}</p>${html}`; say = `Main event: ${mainly.join('; ')}. ${say}`; }
        if (notes.length) { html = `<p data-note-words><strong>Written ${esc(day)} in ${esc(list(notes.map((x) => tableWords(x.table))))}:</strong> ${notes.map((x) => esc(x.text)).join('<br>')}</p>${html}`; say = `Written that day: ${notes.map((x) => x.text).join(' ')} ${say}`; }
        html += `<p><strong>On ${esc(day)}</strong></p>${facts.length ? `<ul class="pc-day">${facts.map((f) => `<li>${sw(f.id)} ${esc(f.label)}: ${esc(f.words)}</li>`).join('')}</ul>` : '<p>Nothing chosen is written for that day.</p>'}`;
        say += ` On ${day}: ${facts.length ? facts.map((f) => `${f.label}, ${f.words}`).join('; ') : 'nothing chosen is written'}.`;
      }
      return { html: html || '<p class="pc-note">Point at anything, press it, or use Next thing and Later, to see its own units here.</p>', say: say.trim(), lines };
    }
    let named = { tables: null, by: new Map(), rows: [] };
    const list = (a) => [...new Set(a)].join(' and ');
    const inBlocks = () => look.startsWith('blocks');
    /** What the bars are made of, for the theme's look: loaded when it is first wanted, and drawn again when it is here. */
    function paintNow(hues) {
      if (!/theme/.test(look)) return null;
      const id = (() => { try { return paintedThemeId(themeOn(rootEl) || pageTheme()); } catch { return ''; } })();
      const made = id in MADE_OF ? MADE_OF[id] : ['felt', 'crafted'];
      if (!made) return null;
      const want = `${made.join()}|${hues.join()}`;
      if (paintsFor === want) return paints;
      paintsFor = want; paints = null;
      import('../materials.js').then((M) => {
        if (dead || paintsFor !== want) return;
        const uid = `hc${me.replace(/[^a-z0-9]/gi, '')}`;
        const all = hues.map((color, i) => M.materialPaint(made[0], `${uid}${i + 1}`, { color, level: made[1], px: 64 }));
        paints = { defs: all.map((x) => x.defs).join(''), fill: (n) => all[n - 1].fill, edge: 'var(--surface)' };
        render();
      }).catch((e) => console.error('charts: the theme look', e));
      return null;
    }
    // How high the panel's window is, not how high what is in it has grown: measured from the content, a tall chart made room for a taller one.
    function roomHigh() {
      const win = mount.ownerDocument?.defaultView || globalThis;
      for (let n = mount; n && n !== mount.ownerDocument?.body; n = n.parentElement) {
        if (/auto|scroll|hidden/.test(win.getComputedStyle(n).overflowY) && n.clientHeight) return Math.min(n.clientHeight, win.innerHeight || Infinity);
      }
      return win.innerHeight || 600;
    }
    function oneChart(d) {
      const key = keyOf(d), ids = [...key.lines.map((l) => l.id), ...d.lanes.map((l) => l.id)];
      if (picked && !ids.includes(picked)) picked = '';      // an event's mark picks its day only
      if (atDay && (atDay < d.days.from || atDay > d.days.to)) atDay = '';
      ids.forEach(colorOf);
      let vars = {};
      try { const cs = getComputedStyle(rootEl); vars = { s: cs.getPropertyValue('--surface').trim(), t: cs.getPropertyValue('--text').trim() }; } catch { /* the light ones */ }
      const hues = huesFor(vars.s, vars.t);
      hues.forEach((c, i) => rootEl.style.setProperty(`--hc-${i + 1}`, c));
      drawn = { key: key.html, ...chartSvg({ lanes: d.lanes, lines: key.lines, days: d.days, w: drawWidth(rootEl.clientWidth), h: Math.max(260, roomHigh() - 250), picked, day: atDay, over, color: colorOf, paint: paintNow(hues), blocks: inBlocks(), events: events2, during: d.whiles?.periods || null }), d, ids };
      const scales = new Set(key.lines.map((l) => l.scale)).size;
      return `<figure class="pc-fig pc-one" data-one><div data-plot>${drawn.svg}</div><figcaption class="pc-note">${[
        d.whiles ? whileWords(d.whiles) : '',
        scales > 1 ? 'Lines in different units are on different scales, so where two cross or look alike means nothing by itself.' : '',
        d.lanes.some((l) => l.spans.some((s) => s.level != null)) ? (inBlocks() ? 'More blocks is a higher dose of that one medicine. What a block is worth is by its name.' : 'A taller bar is a higher dose of that one medicine.') : '',
        inBlocks() && d.lanes.some((l) => l.cat === 'meds' && l.spans.some((s) => s.level == null)) ? 'An empty outline: no dose is written there, or not in that medicine’s own unit.' : '',
        d.lanes.some((l) => l.spans.some((s) => s.differs.length)) ? 'A question mark: your tables disagree there, and a hollow part is in only some of them.' : '',
        d.lanes.some((l) => l.spans.some((s) => s.open)) ? inBlocks() ? 'Faint: no end date is written.' : 'Faint with dashes: no end date is written.' : '',
        d.lanes.some((l) => l.notes?.some((x) => x.when >= d.days.from && x.when <= d.days.to)) ? 'A dot: another line of your tables names that medicine. Press it, or use Next thing and Later, to read it.' : ''].filter(Boolean).join(' ')}</figcaption></figure>`;
    }
    function whileWords(w) {
      if (w.missing) return 'Only while: one of the medicines picked for it is not in these tables, so every day is faded.';
      const names = list(w.names);
      if (!w.periods.length) return `Only while ${names} ${w.names.length > 1 ? 'are all' : 'is'} listed: there is no such day in these dates, so every day is faded.`;
      return `Only while ${names} ${w.names.length > 1 ? 'are all' : 'is'} listed. Other days are faded, and their numbers are left out.${w.open.length ? ` No end date is written for ${list(w.open)}, so the last day it is listed, or the last day shown, is used.` : ''}`;
    }
    /** The visit or procedure picked, on the day marked, when it is not a main event yet: offered, never decided. */
    function asEvent(d) {
      const l = d.lanes.find((x) => x.id === picked && (x.cat === 'visits' || x.cat === 'procedures'));
      return l && atDay && l.spans.some((s) => s.when === atDay) && !events2.some((e) => e.day === atDay && e.title.toLowerCase() === l.label.slice(0, 80).toLowerCase()) ? l : null;
    }
    function stepThing(by) {
      if (!drawn?.ids.length) return;
      const i = drawn.ids.indexOf(picked);
      picked = drawn.ids[i < 0 ? (by > 0 ? 0 : drawn.ids.length - 1) : (i + by + drawn.ids.length) % drawn.ids.length];
      render();
    }
    function stepDay(by) {
      if (!drawn) return;
      const all = daysOf(drawn.d.lanes, keyOf(drawn.d).lines, drawn.d.days, events2).filter((x) => inPeriods(x, drawn.d.whiles?.periods));
      if (!all.length) return;
      const next = by > 0 ? all.find((x) => x > atDay) : [...all].reverse().find((x) => !atDay || x < atDay);
      if (next) atDay = next;
      render();
    }
    /** A place on the drawing -> the thing and the day there. */
    function under(e) {
      const svg = e.target instanceof Element ? e.target.closest('.hc-svg') : null;
      if (!svg || !drawn) return null;
      const box = svg.getBoundingClientRect();
      const x = ((e.clientX - box.left) / (box.width || 1)) * drawn.w;
      return { id: e.target.closest('[data-pick]')?.dataset.pick || '', day: x < drawn.x0 - 4 ? '' : e.target.closest('[data-at]')?.dataset.at && (e.target.tagName === 'circle' || e.target.closest('[data-event]')) ? e.target.closest('[data-at]').dataset.at : dayAt(x, drawn, drawn.d.days) };
    }
    let hover = '';
    /** A note's own words in a bubble by its dot: the one pointed at, or the one picked with the buttons. Under it the key says them too. */
    function paintPop(dot = null) {
      const plot = mount.querySelector('[data-plot]');
      plot?.querySelector('[data-pop]')?.remove();
      const at = dot || (picked && atDay ? [...(plot?.querySelectorAll('[data-note]') || [])].find((c) => c.dataset.at === atDay && c.closest('[data-lane]').dataset.lane === picked) : null);
      const lane = at && drawn?.d.lanes.find((l) => l.id === at.closest('[data-lane]').dataset.lane);
      if (!lane) return;
      const words = lane.notes.filter((x) => x.when === at.dataset.at).map((x) => x.text).join(' ');
      const pop = mount.ownerDocument.createElement('div');
      pop.className = 'pc-pop'; pop.dataset.pop = ''; pop.setAttribute('aria-hidden', 'true');      // the key says the same words
      pop.textContent = `${at.dataset.at}: ${clip(words, 220)}`;
      plot.append(pop);
      const p = plot.getBoundingClientRect(), c = at.getBoundingClientRect();
      pop.style.left = `${Math.max(0, Math.min(p.width - pop.offsetWidth, c.left - p.left + 14))}px`;
      pop.style.top = `${c.bottom - p.top + 8 + pop.offsetHeight > p.height ? Math.max(0, c.top - p.top - pop.offsetHeight - 8) : c.bottom - p.top + 8}px`;
    }
    function onMove(e) {
      if (e.pointerType === 'touch' || !drawn) return;
      const u = under(e), box = mount.querySelector('[data-key]');
      const k = u?.id ? `${u.id}|${u.day}` : '';
      if (!box || k === hover) return;
      hover = k;
      paintPop(e.target.matches('[data-note]') ? e.target : null);
      box.setAttribute('aria-live', 'off');   // a pointer passing over is not read aloud; what is pressed is
      box.innerHTML = (k ? keyOf(drawn.d, u.id, u.day) : keyOf(drawn.d)).html;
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
      drawnAt = rootEl.clientWidth;
      const row = (s) => { const st = seriesStats(s); return { s, st, label: seriesLabel(s, d.v.series), latest: `${numWords(st.latest?.value)}${s.unit ? ` ${s.unit}` : ''}` }; };
      const list = (dataShow === 'latest' || asList ? d.numeric : d.shown).map(row);
      const table = `<table class="pc-table${dataShow === 'latest' || asList ? '' : ' pc-sr'}" data-reading><caption>The latest of each chosen</caption>`
        + '<thead><tr><th scope="col">What</th><th scope="col">Latest</th><th scope="col">Range</th><th scope="col">On</th></tr></thead><tbody>'
        + list.map((x) => `<tr data-series="${esc(x.s.key)}"><th scope="row">${esc(x.label)}</th><td>${esc(x.latest)}</td><td>${esc(x.st.latestWord)}</td><td>${esc(x.st.last)}</td></tr>`).join('')
        + '</tbody></table>';
      const one = dataShow === 'together' && d.days;
      const laneRows = d.lanes;
      const laneTable = laneRows.length ? `<table class="pc-table${asList ? '' : ' pc-sr'}" data-lanes-reading><caption>Medicines, visits and other dates</caption><thead><tr><th scope="col">What</th><th scope="col">When</th></tr></thead><tbody>${
        laneRows.map((l) => `<tr><th scope="row">${esc(l.label)}</th><td>${l.spans.map((s) => esc(spanWords(s, { lasts: l.cat === 'meds' }))).join('<br>')}</td></tr>`).join('')}</tbody></table>` : '';
      const lanesNote = d.lanesOut > 0 ? `<p class="pc-note" data-lanes-out>${d.lanesOut} more ${d.lanesOut === 1 ? 'is' : 'are'} outside these dates.</p>` : '';
      const charts = asList || dataShow === 'latest' ? '' : one ? oneChart(d) : !d.shown.length ? '' : `<div class="pc-multi" data-body>${d.shown.map((s) => {
        const x = row(s);
        const svg = resultSVG({ test: x.label, rows: s.rows.filter((r) => r.value != null).map((r) => ({ ...r, date: r.when, test: x.label })) });
        const out = x.st.latestWord === 'high' || x.st.latestWord === 'low';
        return `<figure class="pc-fig" data-series="${esc(s.key)}"><figcaption><strong>${esc(x.label)}</strong> ${esc(x.latest)}${out ? ` <span class="pc-flag">${esc(x.st.latestWord)}</span>` : ''} <span class="pc-note">${esc(x.st.last)}${s.from > 1 ? `, from ${s.from} tables` : ''}</span></figcaption>${svg}</figure>`;
      }).join('')}</div>`;
      const paging = dataShow === 'latest' || asList || d.pages < 2 ? ''
        : `${btn('dprev', 'Earlier ones', dataPage > 0 ? '' : ' disabled')}${btn('dnext', `Next ${dataMany}`, dataPage < d.pages - 1 ? '' : ' disabled')}<span class="pc-note" data-page>${dataPage + 1} of ${d.pages}</span>`;
      const wordsOnly = d.words.length ? `<p class="pc-note" data-words-only>${d.words.length} chosen thing${d.words.length === 1 ? ' is' : 's are'} in words, not numbers (the Timeline and Data info show ${d.words.length === 1 ? 'it' : 'them'}).</p>` : '';
      const steps = one && !asList && drawn?.ids.length ? `<div class="pc-foot" data-foot><div class="pc-btns">${btn('tprev', 'Previous thing')}${btn('tnext', 'Next thing')}${btn('dayprev', 'Earlier')}${btn('daynext', 'Later')}${d.shown.length && d.lanes.length ? btn('over', over ? 'Lines above the bars' : 'Lines over the bars', ` aria-pressed="${over}"`) : ''}${btn('look', `Look: ${LOOK_WORDS.find(([v]) => v === look)[2]}`)}${btn('events', 'Main events', ` aria-expanded="${!!evEl}"`)}${asEvent(d) ? btn('evmark', 'Mark this as a main event') : ''}</div><div class="pc-key" data-key aria-live="polite">${drawn.key}</div></div>` : '';
      const unchecked = uncheckedWords(d.v);   // (JY 3) a table the import rebuilt and no check has passed since
      rootEl.innerHTML = `<div class="pc${one && !asList ? ' pc-is-one' : ''}" data-charts data-kind="data" data-list="${dataShow === 'latest' || asList ? '1' : '0'}">
          <p class="pc-title" data-title>Chosen data: ${[d.numeric.length || !d.lanes.length ? `${d.numeric.length} with numbers` : '', d.lanes.length ? `${d.lanes.length} on the time line` : ''].filter(Boolean).join(', ')}</p>
          ${unchecked ? `<p class="pc-note" data-unchecked>${esc(unchecked)}</p>` : ''}
          ${d.v.more ? `<p class="pc-note" role="status" data-more-coming>${esc(d.v.more)}</p>` : ''}
          ${charts}${steps}${d.numeric.length || !d.lanes.length ? table : ''}${laneTable}${lanesNote}${wordsOnly}
          <div class="pc-btns">${own.here() && hub.get().pick ? btn('picker', 'What to show', ` aria-expanded="${!!pickEl}"`) : ''}${btn('say', 'Say it')}${dataShow === 'latest' ? '' : btn('aslist', asList ? 'Show the charts' : 'Show as a list', ` aria-pressed="${asList ? 'true' : 'false'}"`)}${paging}</div>
          <p class="pc-said" role="status" aria-live="polite" data-said>${esc(lastSaid)}</p></div>`;
      paintLit();
      if (one && !asList) paintPop();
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
    const walk = () => [...mount.querySelectorAll('[data-walk],[data-picker] button')];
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
      const b = walk()[lit];
      if (!b?.closest('[data-picker]')) { act(b); return; }
      b.click();      // a page of names gives way to another: the light goes to the first of it
      lit = pickEl ? walk().indexOf(pickEl.querySelector('button')) : -1;
      paintLit();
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
      if (a === 'tnext' || a === 'tprev') { stepThing(a === 'tnext' ? 1 : -1); return; }
      if (a === 'daynext' || a === 'dayprev') { stepDay(a === 'daynext' ? 1 : -1); return; }
      if (a === 'over') { over = !over; try { state?.set?.({ dataOver: over }); } catch { /* memory only */ } render(); return; }
      if (a === 'look') { look = DATA_LOOKS[(DATA_LOOKS.indexOf(look) + 1) % DATA_LOOKS.length]; try { state?.set?.({ dataLook: look }); } catch { /* memory only */ } render(); return; }
      if (a === 'picker') { togglePicker(); return; }
      if (a === 'events') {
        if (evEl) { evEl.remove(); evEl = null; } else { evEl = mount.ownerDocument.createElement('div'); evEl.className = 'pc-events'; evEl.dataset.events = ''; evSaid = ''; rootEl.after(evEl); paintEvents(); }
        render(); evEl?.scrollIntoView?.({ block: 'nearest' }); return;
      }
      if (a === 'evadd') { addEvent(evEl.querySelector('[data-ev-day]').value, evEl.querySelector('[data-ev-title]').value); return; }
      if (a === 'evdel') { marked.remove(b.dataset.ev).then((bad) => { if (dead) return; evSaid = bad || 'Removed.'; paintEvents(); }); return; }
      if (a === 'evsave' || a === 'evload') {
        const view = ctx.folderView || mount.ownerDocument.defaultView;
        (a === 'evsave' ? saveEventsFile(events2, { view, now: new Date(now()) }) : openEventsFile({ view }).then((got) => (got.list ? marked.addAll(got.list) : got.words)))
          .then((words) => { if (dead) return; evSaid = words; paintEvents(); });
        return;
      }
      if (a === 'evmark') { const l = asEvent(dataModel()); if (l) addEvent(atDay, l.label); return; }
      if (a === 'aslist') { asList = !asList; try { state?.set?.({ asList }); } catch { /* memory only */ } render(); return; }
      if (a === 'view') { const v = nextView(cfg); setCfg({ show: v.show, count: v.count, win: v.win }); }
    }
    function onClick(e) {
      const b = e.target instanceof Element ? e.target.closest('[data-act]') : null;
      if (b && mount.contains(b)) { act(b); return; }
      const u = under(e);
      if (!u) return;
      if (u.id && !u.id.startsWith('event ')) picked = u.id;
      if (u.day) atDay = u.day;
      render();
    }

    function applyState(s) {
      const snap = s || {};
      cfg = normalizeChart({ ...CHART_DEFAULTS, ...Object.fromEntries(SETTINGS.map((d) => [d.key, snap[d.key]]).filter(([, v]) => v !== undefined)) });
      asList = snap.asList === true;
      own.set(snap);
      const was = from;
      from = FROM_CHOICES.includes(snap.from) ? snap.from : 'auto';
      dataShow = DATA_SHOWS.includes(snap.dataShow) ? snap.dataShow : 'together';
      dataMany = DATA_MANY.includes(Number(snap.dataMany)) ? Number(snap.dataMany) : 6;
      over = snap.dataOver === true;
      look = DATA_LOOKS.includes(snap.dataLook) ? snap.dataLook : 'blocks';
      if (from !== was) { folderRows = null; folderNote = ''; if (from === 'folder') readFolder().then(() => { if (!dead) render(); }); }
    }

    function reload() {
      if (!plays || typeof plays.loadAll !== 'function') { render(); return; }
      Promise.resolve(plays.loadAll()).catch(() => {}).then(() => readFolder()).catch(() => {}).then(() => { if (!dead) render(); });
    }

    return {
      ...own.impl,
      __probe: () => ({ cfg: { ...cfg }, asList, lit, screen, example: !plays, from, dataShow, dataMany, dataPage, picked, atDay, over, look, fromFolder: fromFolder(), folderNote, labels: Object.fromEntries(labels),
        said: lastSaid, colours, first: live[0] === me, model: model() }),
      init() {
        let cssHref = '';
        try { cssHref = new URL('../charts.css', import.meta.url).href; } catch { /* unstyled, still works */ }
        mount.innerHTML = `${cssHref ? `<link rel="stylesheet" data-charts-css href="${esc(cssHref)}">` : ''}<div class="pc-wrap" data-charts-root></div>`;
        rootEl = mount.querySelector('[data-charts-root]');
        mount.addEventListener('click', onClick);
        mount.addEventListener('pointermove', onMove);
        applyState(state?.get?.());
        state?.subscribe?.((s) => { if (dead) return; applyState(s); own.changed(); render(); });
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
        offHub = hub.subscribe(() => { own.changed(); if (from === 'data' || from === 'auto') render(); });
        render();
        marked.load();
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
        shutPicker();
        mount.removeEventListener('click', onClick);
        mount.removeEventListener('pointermove', onMove);
        try { if (lastSpeech && ctx.output?.cancel) ctx.output.cancel(lastSpeech); } catch { /* gone */ }
      },
    };
  },
);
