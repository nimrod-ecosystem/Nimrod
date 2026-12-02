// health_results.js -- TEST RESULTS FROM A FILE: Data/Health/results.csv (2026-12-02; note GA 2, row 2.263). Pure functions.
//
// Mike, 2026-11-13: "dashboards with info from all of [the person's] tests ... So I can have any information and it's
// visualization on my phone anytime I might need it." The GA proposal: one CSV in the person's own Data folder, because Mike or
// a medical Claude can write it, a spreadsheet opens it, and nothing is locked in. The GG gate's change 3: the brief's "latest
// result" is COMPUTED from this file, never typed into the brief a second time.
//
// THE FILE: a header line, then one row per measurement:
//   date,test,value,unit,low,high,note,source
//   2026-11-20,Sodium,138,mmol/L,135,145,,the hospital portal
// Columns found by their header names, in any order; only date, test and value are needed. Quoted fields ("a, b") and
// doubled quotes ("") as a spreadsheet writes them. A row that cannot be read is listed with its line number, never dropped
// without a word.
//
// OUT OF RANGE IS SAID IN A WORD, not only a colour (the proposals; dataviz: never colour alone): 'high', 'low' or 'in range',
// and 'no range' when the row gives none.
//
// THE CHART (`resultSVG`): one test, a line over time, the normal range as a light band behind it, a dot (8 px) per result
// with its own label on hover (an SVG <title>, so it also works in a saved file with no scripts: the GA gate's change 10).
// One series, one colour (currentColor: the page's link ink), so there is no palette to validate; text stays in the page's
// text colour. The values are also a table beside it on the page, so nothing is chart-only.

export const RESULTS_FILE = 'results.csv';
export const RESULTS_HEADER = 'date,test,value,unit,low,high,note,source';
const NEEDED = ['date', 'test', 'value'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** One CSV line -> fields, with quotes as a spreadsheet writes them. PURE. */
export function csvFields(line) {
  const out = [];
  let cur = '';
  let q = false;
  const s = String(line ?? '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out.map((f) => f.trim());
}

const num = (v) => { const n = Number(String(v ?? '').replace(/,/g, '').trim()); return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n : null; };

/**
 * Read the file. -> { rows: [{ line, date, test, value, unit, low, high, note, source }], problems: [{ line, why }], missing: [col] }.
 * `missing`: needed columns the header lacks (then no rows). PURE.
 */
export function parseResults(text) {
  const lines = String(text ?? '').replace(/^﻿/, '').split(/\r\n|\n|\r/);
  const head = lines.findIndex((l) => l.trim() !== '');
  if (head < 0) return { rows: [], problems: [], missing: [...NEEDED] };
  const cols = csvFields(lines[head]).map((c) => c.toLowerCase());
  const missing = NEEDED.filter((c) => !cols.includes(c));
  if (missing.length) return { rows: [], problems: [], missing };
  const at = (f, name) => { const i = cols.indexOf(name); return i < 0 ? '' : (f[i] ?? ''); };
  const rows = [];
  const problems = [];
  for (let i = head + 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const f = csvFields(lines[i]);
    const date = at(f, 'date');
    const test = at(f, 'test');
    const value = num(at(f, 'value'));
    if (!DATE.test(date)) { problems.push({ line: i + 1, why: 'the date is not written as YYYY-MM-DD' }); continue; }
    if (!test) { problems.push({ line: i + 1, why: 'there is no test name' }); continue; }
    if (value == null) { problems.push({ line: i + 1, why: 'the value is not a number' }); continue; }
    rows.push({ line: i + 1, date, test, value, unit: at(f, 'unit'), low: num(at(f, 'low')), high: num(at(f, 'high')),
      note: at(f, 'note'), source: at(f, 'source') });
  }
  return { rows, problems, missing: [] };
}

/** 'high' | 'low' | 'in range' | 'no range'. PURE. */
export function rangeWord(r) {
  if (!r || (r.low == null && r.high == null)) return 'no range';
  if (r.high != null && r.value > r.high) return 'high';
  if (r.low != null && r.value < r.low) return 'low';
  return 'in range';
}

/** The rows by test, each oldest first; tests in the order they first appear. PURE. */
export function byTest(rows) {
  const m = new Map();
  for (const r of rows || []) {
    const key = r.test.trim().toLowerCase();
    if (!m.has(key)) m.set(key, { test: r.test.trim(), rows: [] });
    m.get(key).rows.push(r);
  }
  for (const g of m.values()) g.rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.line - b.line));
  return [...m.values()];
}

/** The newest result of each test, out of range first, then by name. PURE. */
export function latestResults(rows) {
  const order = { high: 0, low: 0, 'in range': 1, 'no range': 1 };
  return byTest(rows).map((g) => g.rows[g.rows.length - 1])
    .sort((a, b) => order[rangeWord(a)] - order[rangeWord(b)] || a.test.localeCompare(b.test));
}

/** A result in words, for a list or for reading aloud: "Sodium 138 mmol/L on 2026-11-20, in range (135 to 145)". PURE. */
export function resultWords(r) {
  const range = r.low != null && r.high != null ? ` (${r.low} to ${r.high})` : r.low != null ? ` (at least ${r.low})` : r.high != null ? ` (at most ${r.high})` : '';
  return `${r.test} ${r.value}${r.unit ? ` ${r.unit}` : ''} on ${r.date}, ${rangeWord(r)}${range}`;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));

/**
 * One test's results as a static SVG: the line over time, the range band, a dot per result with its words on hover, the
 * first and last dates and the value scale's two ends. No scripts. `w`, `h` in px. PURE.
 */
export function resultSVG(group, { w = 320, h = 140 } = {}) {
  const rows = group?.rows || [];
  if (!rows.length) return '';
  const pad = { l: 44, r: 12, t: 10, b: 24 };
  const last = rows[rows.length - 1];
  const lows = rows.map((r) => r.low).filter((v) => v != null);
  const highs = rows.map((r) => r.high).filter((v) => v != null);
  const band = { low: lows.length ? lows[lows.length - 1] : null, high: highs.length ? highs[highs.length - 1] : null };
  const vals = [...rows.map((r) => r.value), ...(band.low != null ? [band.low] : []), ...(band.high != null ? [band.high] : [])];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const span = hi - lo; lo -= span * 0.08; hi += span * 0.08;
  const t0 = day(rows[0].date), t1 = day(last.date);
  const x = (d) => (t1 === t0 ? pad.l + (w - pad.l - pad.r) / 2 : pad.l + ((day(d) - t0) / (t1 - t0)) * (w - pad.l - pad.r));
  const y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (h - pad.t - pad.b);
  const fmt = (v) => String(Math.round(v * 100) / 100);
  const bandRect = band.low != null || band.high != null
    ? `<rect x="${pad.l}" width="${w - pad.l - pad.r}" y="${y(band.high ?? hi).toFixed(1)}" height="${(y(band.low ?? lo) - y(band.high ?? hi)).toFixed(1)}" fill="currentColor" opacity="0.12"><title>Normal range${band.low != null ? ` from ${band.low}` : ''}${band.high != null ? ` to ${band.high}` : ''}</title></rect>`
    : '';
  const pts = rows.map((r) => `${x(r.date).toFixed(1)},${y(r.value).toFixed(1)}`).join(' ');
  const dots = rows.map((r) => {
    const word = rangeWord(r);
    const out = word === 'high' || word === 'low';
    return `<circle cx="${x(r.date).toFixed(1)}" cy="${y(r.value).toFixed(1)}" r="4" fill="${out ? 'var(--surface, #fff)' : 'currentColor'}" stroke="currentColor" stroke-width="2"><title>${esc(resultWords(r))}</title></circle>`;
  }).join('');
  const label = `${group.test}: ${rows.length} result${rows.length === 1 ? '' : 's'}, the latest ${resultWords(last)}`;
  const axis = 'fill="var(--text-muted, #555)" font-size="11"';
  // The value labels are numbers a reader knows: the normal range's own ends where there is one, else the lowest and
  // highest result (never the padded edges of the drawing, which mean nothing).
  const rawLo = Math.min(...rows.map((r) => r.value)), rawHi = Math.max(...rows.map((r) => r.value));
  const marks = [...new Set([band.low ?? rawLo, band.high ?? rawHi])];
  const valueLabels = marks.map((v) => `<text x="${pad.l - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" ${axis}>${esc(fmt(v))}</text>`).join('');
  return `<svg class="hr-chart" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(label)}" xmlns="http://www.w3.org/2000/svg">`
    + `<title>${esc(label)}</title>${bandRect}`
    + `<line x1="${pad.l}" x2="${w - pad.r}" y1="${h - pad.b}" y2="${h - pad.b}" stroke="var(--border, #ccc)" stroke-width="1"/>`
    + (rows.length > 1 ? `<polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>` : '')
    + dots
    + valueLabels
    + `<text x="${pad.l}" y="${h - 6}" ${axis}>${esc(rows[0].date)}</text>`
    + (rows.length > 1 ? `<text x="${w - pad.r}" y="${h - 6}" text-anchor="end" ${axis}>${esc(last.date)}</text>` : '')
    + '</svg>';
}
