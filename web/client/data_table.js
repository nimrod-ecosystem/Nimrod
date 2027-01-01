// data_table.js -- ANY TABLE WITH DATES, READ AS ROWS THE DATA PANELS SHARE (2026-12-15; rows 2.612-2.617, Mike's
// four-panel data dashboard).
//
// Mike, 2026-12-15: "There probably shouldn't be separate modules for different types of data. You never know what you
// might want to cross reference." And (row 2.616) no new schema: tables come in as whoever made them wrote them (a
// spreadsheet's CSV, the medical records' tables, a results file, a log). So nothing here asks a file to be in a shape.
// It READS the shape it finds: which column is the date, which is the name of the thing measured, which is the number,
// and the unit, the normal range, an end date, a note, a source, a kind. A header with a familiar name decides
// ("date", "test", "value", "unit", "low", "high"); without one, the values decide (the first column that is mostly
// dates, the first that is mostly numbers). A WIDE table (a date, then one column per measure: weight, heart rate) is
// read as one series per numeric column. Any column it cannot place is kept as it was, in `extra`.
//
// The rows that come out are the one thing the Data manager, Charts, Timeline and Data info read:
//   { when, until, what, value, text, unit, low, high, note, source, kind, table, extra }
// `when` and `until` are days (YYYY-MM-DD), `value` a number or null (words-only results keep their words in `text`).
//
// PURE: text in, rows out. Nothing here reads a file, fetches or stores (the suite reads this file to keep it so).

import { csvFields, rangeWord } from './health_results.js';
import { dayOf as hl7Day } from './ccda.js';

export { rangeWord };

// Header words for each role, lower case, compared after dropping spaces, dashes and underscores.
export const ROLE_WORDS = Object.freeze({
  when: ['date', 'when', 'day', 'datetime', 'timestamp', 'time', 'start', 'started', 'startdate', 'from', 'effective',
    'effectivedate', 'collected', 'recorded', 'observed', 'resultdate', 'visitdate', 'datetaken'],
  until: ['until', 'end', 'enddate', 'ended', 'stop', 'stopped', 'stopdate', 'to', 'through'],
  what: ['test', 'what', 'name', 'item', 'measure', 'metric', 'series', 'title', 'label', 'testname', 'component',
    'observation', 'medication', 'medicine', 'drug', 'event', 'description'],
  value: ['value', 'result', 'reading', 'amount', 'score', 'quantity', 'qty', 'number', 'count', 'resultvalue', 'measurement'],
  unit: ['unit', 'units', 'uom'],
  low: ['low', 'reflow', 'rangelow', 'lownormal', 'normallow', 'lower', 'min', 'refmin'],
  high: ['high', 'refhigh', 'rangehigh', 'highnormal', 'normalhigh', 'upper', 'max', 'refmax'],
  note: ['note', 'notes', 'comment', 'comments', 'detail', 'details', 'flag', 'interpretation'],
  source: ['source', 'from_source', 'origin', 'where', 'facility', 'provider'],
  kind: ['kind', 'type', 'category', 'class', 'group', 'panel'],
});

// How sure a column must be, by its values, to be the date or the number when no header names it: four in five of
// its filled cells. Argued: a column of dates with a few "unknown" cells is still the date; a notes column with one
// date in it is not. [Plumbing, not a setting: it decides how a file is read, not what is shown.]
export const VALUE_SHARE = 0.8;
// How many filled cells are looked at to decide. [Plumbing.]
const SAMPLE = 40;

const flat = (h) => String(h || '').toLowerCase().replace(/[\s_\-./()]+/g, '');

// A unit at the end of a wide table's column name, as programs write it: "Glucose_mg_dL" is Glucose, in mg/dL (row 2.870).
// Only after an underscore and only these, so a column called "Walk_in" keeps its name.
const NAME_UNIT = /^(.+?)_(mg_dL|g_dL|ng_mL|mmol_L|mEq_L|U_L|K_uL|M_uL|mL_min|mmHg|bpm|fL|pg|pct)$/i;
/** A wide column's name -> { what, unit }. PURE. */
export function columnName(head) {
  const m = NAME_UNIT.exec(String(head || '').trim());
  return m ? { what: m[1].replace(/_/g, ' '), unit: /^pct$/i.test(m[2]) ? '%' : m[2].replace('_', '/') } : { what: head, unit: '' };
}

/** A cell as a day, 'YYYY-MM-DD', or '' when it is not one. Accepts 2026-03-01, 2026/3/1, 20260301(...), 3/1/2026. PURE. */
export function dayOfCell(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T\s])/.exec(s);
  // An HL7 stamp (20261112035900+0000): its day on the reader's clock, the one way ccda.js reads it.
  if (!m && /^\d{8}(?:\d{0,6})?(?:[+-]\d{4})?$/.test(s)) m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hl7Day(s));
  let y, mo, d;
  if (m) { [, y, mo, d] = m; } else {
    const u = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:$|\s)/.exec(s);   // the US way a spreadsheet writes it: month first
    if (!u) return '';
    [, mo, d, y] = u;
  }
  const yy = Number(y), mm = Number(mo), dd = Number(d);
  if (yy < 1000 || mm < 1 || mm > 12 || dd < 1 || dd > 31) return '';
  return `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

/** A cell as a number, or null. "1,234", "< 5" and "5.2 H" read as numbers; "Yellow" does not. PURE. */
export function numberOfCell(v) {
  const s = String(v ?? '').trim().replace(/^[<>≤≥=~]+\s*/, '').replace(/,(?=\d{3}\b)/g, '');
  const m = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?(?=\s*(?:[A-Za-z%*]{0,3})$)/i.exec(s);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}

function shareOf(cells, test) {
  const filled = cells.filter((c) => String(c ?? '').trim()).slice(0, SAMPLE);
  if (!filled.length) return 0;
  return filled.filter(test).length / filled.length;
}

/** The columns' roles, from the header and the values. -> { roles: {when: i, ...}, wide: [i...] }. PURE. */
export function rolesOf(head, body) {
  const roles = {};
  const taken = new Set();
  const names = head.map(flat);
  for (const [role, words] of Object.entries(ROLE_WORDS)) {
    const i = names.findIndex((n, k) => !taken.has(k) && words.includes(n));
    if (i >= 0) { roles[role] = i; taken.add(i); }
  }
  const col = (i) => body.map((r) => r[i]);
  if (roles.when == null) {
    const i = head.findIndex((_, k) => !taken.has(k) && shareOf(col(k), (c) => !!dayOfCell(c)) >= VALUE_SHARE);
    if (i >= 0) { roles.when = i; taken.add(i); }
  }
  // A "date" header whose cells are not dates is not the date after all (a column of words named "date").
  if (roles.when != null && shareOf(col(roles.when), (c) => !!dayOfCell(c)) < VALUE_SHARE) { taken.delete(roles.when); delete roles.when; }
  const numeric = head.map((_, k) => !taken.has(k) && shareOf(col(k), (c) => numberOfCell(c) != null) >= VALUE_SHARE);
  let wide = [];
  if (roles.value == null) {
    const nums = numeric.map((y, k) => (y ? k : -1)).filter((k) => k >= 0);
    if (roles.what == null && nums.length >= 2) wide = nums;                // a column per measure
    else if (nums.length) { roles.value = nums[0]; taken.add(nums[0]); }
  }
  for (const k of wide) taken.add(k);
  return { roles, wide, taken };
}

/**
 * A CSV's text -> { name, head, roles, wide, rows, problems, dated }. `name` is the table's name (its file), kept on
 * every row as `table`. Rows without a day are left out and counted in `problems` (a table with no date column at all
 * has `dated: false` and no rows: it cannot go on a timeline or a chart over time). PURE.
 */
export function readTable(text, { name = 'table' } = {}) {
  const lines = String(text ?? '').replace(/^﻿/, '').split(/\r\n|\n|\r/).filter((l) => l.trim());
  const out = { name, head: [], roles: {}, wide: [], rows: [], problems: 0, dated: false };
  if (lines.length < 2) return out;
  const split = splitterFor(lines[0]);
  const head = split(lines[0]).map((h) => h.trim());
  const body = lines.slice(1).map(split);
  const { roles, wide, taken } = rolesOf(head, body);
  out.head = head; out.roles = Object.fromEntries(Object.entries(roles).map(([r, i]) => [r, head[i]])); out.wide = wide.map((i) => head[i]);
  if (roles.when == null) return out;
  out.dated = true;
  const get = (r, role) => (roles[role] == null ? '' : String(r[roles[role]] ?? '').trim());
  const extraOf = (r) => {
    const e = {};
    head.forEach((h, k) => { if (!taken.has(k) && String(r[k] ?? '').trim()) e[h] = String(r[k]).trim(); });
    return e;
  };
  for (const r of body) {
    const when = dayOfCell(get(r, 'when'));
    if (!when) { out.problems += 1; continue; }
    const base = { when, until: dayOfCell(get(r, 'until')) || '', unit: get(r, 'unit'), note: get(r, 'note'),
      source: get(r, 'source'), kind: get(r, 'kind'), table: name, extra: extraOf(r),
      low: numberOfCell(get(r, 'low')), high: numberOfCell(get(r, 'high')) };
    if (wide.length) {
      for (const k of wide) {
        const raw = String(r[k] ?? '').trim();
        if (!raw) continue;
        const c = columnName(head[k]);
        out.rows.push({ ...base, what: c.what, unit: c.unit || base.unit, value: numberOfCell(raw), text: raw });
      }
      continue;
    }
    const raw = get(r, 'value');
    out.rows.push({ ...base, what: get(r, 'what') || name.replace(/\.[^.]+$/, ''), value: raw ? numberOfCell(raw) : null, text: raw });
  }
  return out;
}

// A spreadsheet's export is comma-separated; some write tabs or semicolons. The header decides. PURE.
function splitterFor(headLine) {
  const tabs = (headLine.match(/\t/g) || []).length, semis = (headLine.match(/;/g) || []).length, commas = (headLine.match(/,/g) || []).length;
  if (tabs > commas && tabs >= semis) return (l) => l.split('\t');
  if (semis > commas) return (l) => l.split(';');
  return csvFields;
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** The series in rows: [{ key, what, table, unit, rows (oldest first), numeric, latest }], by name. PURE. */
export function seriesOf(rows) {
  const by = new Map();
  for (const r of rows || []) {
    const key = seriesKey(r);
    if (!by.has(key)) by.set(key, { key, what: r.what, table: r.table, unit: r.unit, rows: [] });
    const s = by.get(key);
    s.rows.push(r);
    if (!s.unit && r.unit) s.unit = r.unit;
  }
  return [...by.values()].map((s) => {
    s.rows.sort((a, b) => cmp(a.when, b.when));
    const nums = s.rows.filter((r) => r.value != null);
    s.numeric = nums.length > 0 && nums.length >= s.rows.length / 2;
    s.latest = s.rows[s.rows.length - 1] || null;
    return s;
  }).sort((a, b) => a.what.localeCompare(b.what, undefined, { sensitivity: 'base' }) || cmp(a.table, b.table));
}
/** A series' key: its table and its name, so "Sodium" in two tables is two series until somebody joins them. PURE.
 * *** THE JOIN IS A PRINTABLE CHARACTER (2026-12-15) ***: the key travels through an HTML attribute (the Data manager's
 * tick boxes), and the HTML parser turns a NUL into U+FFFD, so with '\u0000' here no tick ever matched a series -- the
 * suite set the choice in code and never round-tripped it through the page. '␟' (the "unit separator" picture)
 * survives HTML and never appears in a file path or a test name. KEY_OLD_JOINS: the joins saved ticks may still hold. */
export const KEY_JOIN = '␟';
export const KEY_OLD_JOINS = Object.freeze(['\u0000', '�']);
export const seriesKey = (r) => `${r.table}${KEY_JOIN}${String(r.what || '').toLowerCase()}`;
/** A saved key in the join in force (ticks saved before 2026-12-15 used NUL, which pages turned into U+FFFD). PURE. */
export const fixKey = (k) => KEY_OLD_JOINS.reduce((s, j) => s.split(j).join(KEY_JOIN), String(k));

/** The rows a choice keeps: `{ tables, series, from, to, q }` (an empty list or '' keeps everything). PURE. */
export function chooseRows(rows, { tables = [], series = [], from = '', to = '', q = '' } = {}) {
  const t = new Set(tables || []), s = new Set((series || []).map(fixKey));
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  return (rows || []).filter((r) => (!t.size || t.has(r.table)) && (!s.size || s.has(seriesKey(r)))
    && (!from || (r.until || r.when) >= from) && (!to || r.when <= to)
    && (!words.length || words.every((w) => `${r.what} ${r.text} ${r.note} ${r.kind} ${r.source}`.toLowerCase().includes(w))));
}

/** What a series says in numbers: count, first and last day, latest, low/high/mean, how many out of range. PURE. */
export function seriesStats(s) {
  const nums = s.rows.filter((r) => r.value != null);
  const vals = nums.map((r) => r.value);
  const out = { count: s.rows.length, first: s.rows[0]?.when || '', last: s.latest?.when || '', latest: s.latest,
    latestWord: s.latest && s.latest.value != null ? rangeWord(s.latest) : '', min: null, max: null, mean: null, outOfRange: 0 };
  if (vals.length) {
    out.min = Math.min(...vals); out.max = Math.max(...vals);
    out.mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    out.outOfRange = nums.filter((r) => ['high', 'low'].includes(rangeWord(r))).length;
  }
  return out;
}

/** A number as people read it: at most 3 significant decimals, no trailing zeros. PURE. */
export const numWords = (n) => (n == null || !Number.isFinite(n) ? '' : String(Number(n.toPrecision(Math.abs(n) >= 1000 ? 6 : 4))));
