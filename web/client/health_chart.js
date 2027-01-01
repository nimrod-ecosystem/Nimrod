// health_chart.js -- EVERYTHING CHOSEN ON ONE CHART: a bar for each medicine, and the lines over them, on one time line (row 2.870, 2027-01-01).
//
// Mike, 2027-01-01: "it should be like one graph ... Each one has its own bar going across ... on the bar it could say, oh, it was increased or
// decreased", "like a graph going up and down as it's increased or decreased", "whatever thing you're hovering over, it could show the key for that".
// Before this each chosen thing had a chart of its own, and two could not be seen at once without scrolling.
//
// CHECKED FIRST (register.py --find chart, bar, time, dose): modules/charts.js had the lanes and one small chart a test; timeline.js packs marks from
// any table into five rows and has no numbers. This replaces the first's stack; the small charts are still there as "A line over time for each".
//
// *** TWO UNITS ON ONE PICTURE, AND NOT SAYING THEY MATCH. *** Milligrams and a blood pressure share no scale, so where two lines cross, or that one is
// as high as another, means nothing. FOR leaving them apart: nobody can misread it. AGAINST, and it is what was asked for: then they cannot be seen
// together. So: things in one unit share one scale; of the rest only the one picked has its numbers, its range and a strong line; the others
// are thin and dashed; and the picture says so in a sentence under it. Nothing here works out whether two things go together.
//
// A BAR'S HEIGHT IS THE DOSE, against the same medicine's own highest in the same unit, never another medicine's: 5 mg of one is not "less" than 50 mg
// of another. A dose nobody wrote down is a plain bar of middle height, and is said.
//
// OR IN BLOCKS (Mike, 2027-01-01: "if it's 10, it has like 1 block. If it's 20, it has like 2 blocks, you know, going vertical ... So it almost looked
// like a MIDI readout"): as many blocks high as the dose, each worth the same of that one medicine, and the row says how much. `blockOf` says why that much.
//
// SEVERAL TABLES SAY THE SAME MEDICINE. Lines that start the same day at the same dose are one bar that names both. Where they DISAGREE nothing is
// chosen: both dates and both doses are kept, the part only some of them cover is drawn hollow, the bar wears a "?", and the words say who says what.
//
// PURE: no page, no file, nothing sent. Colors are CSS variables the panel sets (--hc-1 ... --hc-8), or paints handed in for the theme's look.

import { groupsOf } from './data_groups.js';
import { tableWords } from './data_hub.js';
import { numWords, rangeWord } from './data_table.js';
import { dateTicks } from './health_results.js';
import { esc } from './esc.js';
import { layEvents } from './main_events.js';

const DAY = 864e5;
const dayMs = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const msDay = (t) => new Date(t).toISOString().slice(0, 10);
const uniq = (a) => [...new Set(a)];
const min = (a) => a.reduce((m, x) => (x < m ? x : m), a[0]);
const max = (a) => a.reduce((m, x) => (x > m ? x : m), a[0]);

// Two tables that start one medicine within this many days of each other, while it runs in both, are taken to mean one start and to disagree on its
// day. A week, argued: an order written on Friday and entered on Monday is one start; a month apart is a second course.
export const SAME_START_DAYS = 7;
// How far back a start stretches the time line past the numbers shown: a medicine begun ten years ago would squeeze last month into a hair. An older
// one is drawn from the left edge with an arrow, and its words give its real start. Two years shows a year against the one before. Choosing dates wins.
export const REACH_DAYS = 730;
export const COLORS = 8;

const DOSE = /(\d+(?:[.,]\d+)*)\s*(mg|mcg|g|units?|meq|ml)\b(?!\s*\/)/i;
/** What a line says of its dose: { value, unit, basis }. `basis` 'dose' (the record gives the dose), 'name' (only the strength in its name: one tablet of
 *  it, maybe not the dose), or '' (nothing). PURE. */
export function doseOf(r) {
  if (r?.dose != null && Number.isFinite(Number(r.dose))) return { value: Number(r.dose), unit: r.doseUnit || '', basis: 'dose' };
  const col = Object.entries(r?.extra || {}).find(([k]) => /^(dose|dosage)$/i.test(k.trim()));
  // "10 mg/5 mL" is how strong a liquid is, not how much anybody took.
  const strong = /\d\s*(mg|mcg|g|units?|meq)\s*\/\s*[\d.]*\s*[a-z]/i.test(String(r?.what || ''));
  const from = (s, basis) => { const m = DOSE.exec(String(s || '')); return m ? { value: Number(m[1].replace(/,/g, '')), unit: m[2].toLowerCase().replace(/^unit$/, 'units'), basis } : null; };
  return (col && from(col[1], 'dose')) || (!strong && from(r?.what, 'name')) || { value: null, unit: '', basis: '' };
}
export const doseWords = (d) => (d?.value == null ? '' : `${numWords(d.value)}${d.unit ? ` ${d.unit}` : ''}${d.basis === 'name' ? ' (from its name)' : ''}`);
const sameDose = (a, b) => a.value === b.value && a.unit === b.unit;
const srcWords = (table) => tableWords(table).replace(/ \([^()]*\)$/, '');
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

/** One medicine's lines as bars, the same one from two tables once and what they disagree on kept. PURE. */
export function spansOf(rows, { lasts = true, doses = lasts } = {}) {
  const src = uniq(rows.map((r) => r.table));
  const stops = rows.filter((r) => /\bstop(s|ped)?$/i.test(String(r.kind || '').trim()));
  const runs = rows.filter((r) => !stops.includes(r)).map((r) => {
    // A "stopped" line ends what its own table left open.
    const stop = lasts && !r.until ? stops.filter((s) => s.table === r.table && s.when >= r.when).map((s) => s.when).sort()[0] : '';
    return { table: r.table, when: r.when, until: (lasts || r.until !== r.when ? r.until : '') || stop || '', dose: doses ? doseOf(r) : { value: null, unit: '', basis: '' }, what: r.what, often: r.often || '', seen: r.seen || '', note: r.note || '' };
  }).sort((a, b) => (a.when < b.when ? -1 : a.when > b.when ? 1 : 0));
  const out = [];
  const meets = (g, r) => {
    if (!sameDose(g.dose, r.dose) && g.dose.value != null && r.dose.value != null) return false;
    if (g.parts.some((p) => p.when === r.when)) return g.parts.some((p) => p.table !== r.table || p.until === r.until);
    return lasts && !g.parts.some((p) => p.table === r.table) && g.parts.some((p) => Math.abs(dayMs(p.when) - dayMs(r.when)) <= SAME_START_DAYS * DAY && (!p.until || p.until >= r.when));
  };
  for (const r of runs) {
    const g = out.find((x) => meets(x, r));
    if (g) { g.parts.push(r); if (g.dose.value == null || (g.dose.basis === 'name' && r.dose.basis === 'dose')) g.dose = r.dose; } else out.push({ dose: r.dose, parts: [r] });
  }
  for (const g of out) {
    const starts = uniq(g.parts.map((p) => p.when)).sort(), ends = uniq(g.parts.map((p) => p.until).filter(Boolean)).sort();
    const who = (key, v) => list(uniq(g.parts.filter((p) => p[key] === v).map((p) => srcWords(p.table))));
    g.when = starts[0]; g.sureFrom = starts[starts.length - 1];
    g.until = ends[ends.length - 1] || ''; g.sureTo = ends[0] || '';
    g.open = lasts && !g.until;
    g.seen = max(g.parts.map((p) => p.seen)) || '';
    g.often = uniq(g.parts.map((p) => p.often).filter(Boolean)).join(' or ');
    g.what = uniq(g.parts.map((p) => p.what)).join(' / ');
    g.from = uniq(g.parts.map((p) => srcWords(p.table)));
    g.differs = [];
    if (starts.length > 1) g.differs.push(`They disagree on the start: ${starts.map((d) => `${d} in ${who('when', d)}`).join(', ')}.`);
    if (ends.length > 1) g.differs.push(`They disagree on the end: ${ends.map((d) => `${d} in ${who('until', d)}`).join(', ')}.`);
  }
  // Two tables, one start day, two doses: both bars are kept and each says so. (One table giving two that day is two strengths, not a disagreement.)
  for (const a of out) for (const b of out) {
    if (a === b || a.when !== b.when || a.dose.value == null || b.dose.value == null || a.dose.basis !== b.dose.basis) continue;
    if (a.parts.some((p) => b.parts.some((q) => q.table === p.table))) continue;
    a.differs.push(`They disagree on the dose: ${doseWords(a.dose)} in ${list(a.from)}, ${doseWords(b.dose)} in ${list(b.from)}.`);
  }
  // Two tables that both have it running at once, from starts too far apart to be one: both are kept, and each says what the other has.
  if (lasts) for (const a of out) for (const b of out) {
    if (a === b || a.when === b.when || a.parts.some((p) => b.parts.some((q) => q.table === p.table))) continue;
    if (a.when < (b.until || '9999') && b.when < (a.until || '9999')) a.differs.push(`${list(b.from)} ${b.from.length > 1 ? 'have' : 'has'} it from ${b.when}${b.until ? ` to ${b.until}` : ', no end date'}${b.dose.value == null ? '' : `, ${doseWords(b.dose)}`}.`);
  }
  // How high each stands: its dose against the highest of the same unit and the same kind of saying, here. No dose, or another unit: null.
  const basis = out.some((g) => g.dose.basis === 'dose') ? 'dose' : 'name';
  const counted = out.filter((g) => g.dose.basis === basis);
  const units = uniq(counted.map((g) => g.dose.unit));
  const unit = units.sort((a, b) => counted.filter((g) => g.dose.unit === b).length - counted.filter((g) => g.dose.unit === a).length)[0];
  const same = counted.filter((g) => g.dose.unit === unit && g.dose.value > 0);
  const top = same.length ? Math.max(...same.map((g) => g.dose.value)) : 0;
  let before = null;
  for (const g of out) {
    g.level = top && same.includes(g) ? g.dose.value / top : null;
    g.change = '';
    if (g.level != null && before && g.when > before.when) g.change = g.dose.value > before.dose.value ? 'up' : g.dose.value < before.dose.value ? 'down' : '';
    if (g.level != null) before = g;
  }
  return { spans: out, sources: src };
}

const ORDER = ['meds', 'given', 'procedures', 'visits', 'problems'];
/** The chosen things that belong on a time line and have no numbers, one row each: [{ id, label, cat, spans, keys }]. PURE. */
export function lanesOf(v) {
  const groups = groupsOf((v.tables || []).map((t) => ({ ...t, rows: v.rows.filter((r) => r.table === t.id) })));
  const at = (c) => { const i = ORDER.indexOf(c); return i < 0 ? ORDER.length : i; };
  return groups.flatMap((c) => c.items.map((it) => {
    const mine = it.series.filter((s) => !s.numeric && (ORDER.slice(0, 4).includes(c.id) || s.rows.some((r) => r.until)));
    if (!mine.length) return null;
    return { id: it.id, label: it.label, cat: c.id, keys: mine.map((s) => s.key), ...spansOf(mine.flatMap((s) => s.rows), { lasts: c.id === 'meds', doses: c.id === 'meds' || c.id === 'given' }) };
  })).filter((l) => l?.spans.length).sort((a, b) => at(a.cat) - at(b.cat) || (a.spans[0].when < b.spans[0].when ? -1 : a.spans[0].when > b.spans[0].when ? 1 : a.label.localeCompare(b.label)));
}

/** The one time line's two days: the dates chosen, else from the first thing shown to the last (a start older than REACH_DAYS does not count). PURE. */
export function sharedDays(choice, numeric, lanes) {
  const nums = numeric.flatMap((s) => s.rows.map((r) => r.when));
  const ends = lanes.flatMap((l) => l.spans.flatMap((s) => [s.when, s.until, s.seen].filter(Boolean)));
  if (!nums.length && !ends.length) return null;
  const last = max([...nums, ...ends]);
  const reach = msDay(dayMs(last) - REACH_DAYS * DAY);
  const near = ends.filter((d) => d >= reach);
  let from = choice?.from || min([...nums, ...near]), to = choice?.to || last;
  if (to < from) to = from;
  // One day only: two weeks each side, so it has somewhere to stand.
  if (from === to) { from = msDay(dayMs(from) - 14 * DAY); to = msDay(dayMs(to) + 14 * DAY); }
  return { from, to };
}
export const inDays = (l, d) => l.spans.some((s) => s.when <= d.to && (s.open || (s.until || s.when) >= d.from));

/** The chosen numbers as lines, those in one unit on one scale: [{ id, label, unit, scale, rows }]. A series with no unit has a scale of its own. PURE. */
export function linesOf(numeric, days, label = (s) => s.what) {
  const lines = numeric.map((s) => {
    const rows = s.rows.filter((r) => r.value != null && r.when >= days.from && r.when <= days.to);
    const low = [...s.rows].reverse().find((r) => r.low != null)?.low ?? null, high = [...s.rows].reverse().find((r) => r.high != null)?.high ?? null;
    return { id: s.key, label: label(s), unit: s.unit || '', rows, low, high, tables: s.from || 1 };
  }).filter((l) => l.rows.length);
  const by = new Map();
  for (const l of lines) {
    const k = l.unit ? l.unit.toLowerCase().replace(/\s+/g, '') : `only ${l.id}`;
    const vals = [...l.rows.map((r) => r.value), l.low, l.high].filter((x) => x != null);
    const s = by.get(k) || { lo: Infinity, hi: -Infinity, unit: l.unit, n: 0 };
    s.lo = Math.min(s.lo, ...vals); s.hi = Math.max(s.hi, ...vals); s.n += 1;
    by.set(k, s); l.scale = s;
  }
  for (const s of by.values()) { if (s.lo === s.hi) { s.lo -= 1; s.hi += 1; } }
  return lines;
}

/** The days on which every one of these medicines is listed: { periods: [[from, to]], open: [names with no end written] }. PURE.
 *  A day only some of the tables cover counts. With no end written it runs to the day it was last listed, or to the last day shown; the chart says so. */
export function periodsOf(lanes, days) {
  const open = [];
  const each = lanes.map((l) => {
    const runs = l.spans.map((s) => { if (s.open) open.push(l.label); return [s.when, s.until || (s.seen > s.when ? s.seen : '') || days.to]; })
      .map(([a, b]) => [a < days.from ? days.from : a, b > days.to ? days.to : b]).filter(([a, b]) => a <= b).sort((p, q) => (p[0] < q[0] ? -1 : 1));
    const out = [];
    for (const [a, b] of runs) { const last = out[out.length - 1]; if (last && a <= last[1]) { if (b > last[1]) last[1] = b; } else out.push([a, b]); }
    return out;
  });
  const both = (p, q) => p.flatMap(([a, b]) => q.map(([c, d]) => [a > c ? a : c, b < d ? b : d]).filter(([x, y]) => x <= y));
  return { periods: each.length ? each.reduce(both) : [], open: uniq(open) };
}
export const inPeriods = (day, periods) => !periods || periods.some(([a, b]) => day >= a && day <= b);

/** Every day something starts, ends or is measured, in order: what Earlier and Later step through. PURE. */
export function daysOf(lanes, lines, { from, to }, events = []) {
  return uniq([...events.map((e) => e.day), ...lanes.flatMap((l) => [...l.spans.flatMap((s) => [s.when, s.until]), ...(l.notes || []).map((x) => x.when)]), ...lines.flatMap((l) => l.rows.map((r) => r.when))].filter((d) => d && d >= from && d <= to)).sort();
}

// ---- in words: the key for the thing picked, and what was so on the day picked -------------------------------------------------------
/** One bar in words. PURE. */
export function spanWords(s, { lasts = true } = {}) {
  const dose = doseWords(s.dose);
  const when = s.until ? `${s.when} to ${s.until}` : s.open ? `from ${s.when}, no end date${s.seen && s.seen > s.when ? ` (last listed ${s.seen})` : ''}` : s.when;
  const change = s.change === 'up' ? ', higher than before' : s.change === 'down' ? ', lower than before' : '';
  return `${when}${dose ? `: ${dose}${s.often ? `, ${s.often}` : ''}${change}` : lasts ? ': no dose written' : ''}. From ${list(s.from)}.${s.differs.length ? ` ${s.differs.join(' ')}` : ''}`;
}
const covers = (s, d) => s.when <= d && (s.until ? s.until >= d : s.open ? !s.seen || s.seen >= d : s.when === d);
/** What the chosen things say of one day: [{ id, label, words }]. A number is that day's, or the last one before it with its own day. PURE. */
export function dayFacts(lanes, lines, day) {
  const out = [];
  for (const l of lines) {
    const r = [...l.rows].reverse().find((x) => x.when <= day);
    if (!r) continue;
    const word = rangeWord(r);
    out.push({ id: l.id, label: l.label, words: `${numWords(r.value)}${l.unit ? ` ${l.unit}` : ''}${word === 'high' || word === 'low' ? `, ${word}` : ''}${r.when === day ? '' : ` (on ${r.when})`}` });
  }
  for (const l of lanes) {
    const on = l.spans.filter((s) => covers(s, day));
    if (on.length) out.push({ id: l.id, label: l.label, words: uniq(on.map((s) => `${doseWords(s.dose) || (l.cat === 'meds' ? 'no dose written' : 'that day')}${s.differs.length ? ' (tables disagree)' : ''}`)).join(' and ') });
  }
  return out;
}

// A stack higher than this is hard to count at a look, and 36 rows have to fit one screen. A guess of six, for Mike to change.
export const MOST_BLOCKS = 6;
/** What one block of a medicine is worth: the most that every one of its doses is a whole number of, so each stack counts exactly. When that makes too
 *  high a stack (5 mg and 300 mg), the smallest round amount that fits, and a dose between two steps has part of a block on top. null: no dose. PURE. */
export function blockOf(doses) {
  const all = uniq(doses.filter((v) => v > 0).map((v) => Math.round(v * 1000))).filter(Boolean);
  if (!all.length) return null;
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const even = all.reduce(gcd), top = max(all);
  if (top / even <= MOST_BLOCKS) return even / 1000;
  const least = top / MOST_BLOCKS, ten = 10 ** Math.floor(Math.log10(least));
  return ([1, 2, 2.5, 5, 10].map((n) => n * ten).find((v) => v >= least - 1e-6)) / 1000;
}
/** A lane's blocks: { step, unit, most }, `most` the height of its highest stack. No dose that can be counted: step null, one high. PURE. */
export function laneBlocks(l) {
  const counted = l.cat === 'meds' ? l.spans.filter((s) => s.level != null) : [];
  const step = blockOf(counted.map((s) => s.dose.value));
  return { step, unit: counted[0]?.dose.unit || '', most: step ? max(counted.map((s) => Math.ceil(s.dose.value / step - 1e-6))) : 1 };
}
export const blockWords = (b) => (b.step == null ? '' : `1 block = ${numWords(b.step)}${b.unit ? ` ${b.unit}` : ''}`);

// ---- the drawing ---------------------------------------------------------------------------------------------------------------------
// A row is at least this high, so its name (11px then) can be read beside it, and at most this, so three medicines do not fill a wall. At 12, 45
// medicines and two lines are about 670 high: one computer screen with its key and no scrolling, which is what was asked for. [Plumbing.]
export const ROW_MIN = 12, ROW_MAX = 40;
const DASHES = ['', '7 4', '2 4', '9 3 2 3', '4 3', '12 4', '1 3', '6 2 1 2'];
const clip = (s, px) => { const n = Math.max(4, Math.floor(px / 6.6)); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

/**
 * The one picture. `picked` the id with its numbers shown, `day` the day marked, `over` lays the lines over the bars, `h` the room there is,
 * `color(id)` a number from 1 to COLORS, `paint` (the theme's look) { defs, fill(n), edge }, `blocks` doses as stacked blocks, not as the height of a bar. -> { svg, x0, x1, w, h }. PURE.
 */
export function chartSvg({ lanes, lines, days, w = 640, h = 420, picked = '', day = '', over = false, color = () => 1, paint = null, blocks = false, events = [], during = null }) {
  const beside = blocks && w >= 820;      // room for what a block is worth beside the name, so no row needs a second line for it
  const gut = Math.round(beside ? 250 : Math.max(blocks ? 112 : 84, Math.min(170, w * 0.27))), right = 40;
  const x0 = gut, x1 = w - right;
  const X = (d) => x0 + ((Math.min(dayMs(days.to), Math.max(dayMs(days.from), dayMs(d))) - dayMs(days.from)) / (dayMs(days.to) - dayMs(days.from))) * (x1 - x0);
  // The main events, under the dates. A narrow drawing has less room for words beside each other, so it gets more rows.
  const placed = layEvents(events.filter((e) => e.day >= days.from && e.day <= days.to), { x0: w < 620 ? 4 : x0, x1, xOf: X, most: w < 620 ? 4 : 2 });
  const axisFoot = 24, foot = axisFoot + (placed.length ? 10 + 16 * (1 + max(placed.map((e) => e.row))) : 0);
  // In blocks a row is as high as its own highest stack. One height of block for the whole picture: the most that fits, from 3 to 11.
  const kinds = blocks ? lanes.map(laneBlocks) : [];
  const least = beside ? ROW_MIN : 30;      // a narrow one writes what a block is worth under the name
  const highs = (b) => kinds.map((k) => Math.max(least, k.most * (b + 1) + (b >= 8 ? 17 : 4)));      // 17: the dose in words above the stack
  const sum = (a) => a.reduce((s, x) => s + x, 0), tight = blocks ? sum(highs(4)) : lanes.length * ROW_MIN;      // the least the rows can take
  const plotH = !lines.length ? 0 : Math.max(lanes.length ? (lanes.length > 25 ? 96 : 120) : 190, lines.length * 17 + 12, lanes.length ? Math.min(h * 0.4, 260, h - foot - 8 - tight) : Math.min(h - foot, 420));
  const room = h - plotH - foot - 8;
  const even = lanes.length ? Math.max(ROW_MIN, Math.min(ROW_MAX, room / lanes.length)) : 0;
  let bh = 11;
  while (blocks && bh > 3 && sum(highs(bh)) > room) bh -= 1;
  const rows = blocks ? highs(bh) : lanes.map(() => even);
  const top = plotH + (lines.length && lanes.length ? 8 : 0), bottom = top + sum(rows);
  const ys = rows.reduce((a, x) => [...a, a[a.length - 1] + x], [top]);
  const H = Math.round(bottom + foot);
  const axisY = H - foot + axisFoot - 7;
  const n = (v) => v.toFixed(1);
  const col = (id) => `var(--hc-${color(id)}, currentColor)`;
  const txt = (x, y, s, extra = '') => `<text x="${n(x)}" y="${n(y)}" font-size="12" fill="var(--text)" ${extra}>${esc(s)}</text>`;
  const small = 'style="fill:var(--text-muted)" font-size="11"';
  // dateTicks leaves room for its own edges, so it is asked about a drawing that wide.
  const ticks = dateTicks(days.from, days.to, x1 - x0 + 56);
  const axis = ticks.length ? ticks.map((t) => `<line class="hc-date" x1="${n(X(t.day))}" x2="${n(X(t.day))}" y1="0" y2="${n(bottom)}" stroke="var(--border)" stroke-width="1"/><text x="${n(X(t.day))}" y="${axisY}" text-anchor="middle" ${small}>${t.label}</text>`).join('')
    : `<text x="${x0}" y="${axisY}" ${small}>${days.from}</text><text x="${x1}" y="${axisY}" text-anchor="end" ${small}>${days.to}</text>`;

  const bars = lanes.map((l, i) => {
    const rowH = rows[i], k = kinds[i], y = ys[i], base = y + rowH - 2, tall = rowH - 5, c = col(l.id), on = l.id === picked;
    const marks = l.spans.filter((s) => s.when <= days.to && (s.open || (s.until || s.when) >= days.from)).map((s) => {
      const title = `<title>${esc(`${l.label}: ${spanWords(s, { lasts: l.cat === 'meds' })}`)}</title>`;
      const at = `data-at="${s.when < days.from ? days.from : s.when}"`;
      if (!s.until && !s.open) return `<g ${at}>${title}${l.cat === 'given' ? `<rect x="${n(X(s.when) - 1.5)}" y="${n(y + 3)}" width="3" height="${n(tall)}" fill="${c}"/>` : `<circle cx="${n(X(s.when))}" cy="${n(y + rowH / 2)}" r="${n(Math.min(5, tall / 2))}" fill="${c}"/>`}</g>`;
      const count = blocks && l.cat === 'meds' ? (s.level == null ? 1 : s.dose.value / k.step) : 0;      // 0: not in blocks
      const hi = count ? Math.ceil(count - 1e-6) * (bh + 1) - 1 : tall * (s.level == null ? 0.6 : 0.3 + 0.7 * s.level), yy = base - hi;
      const end = s.until || (s.seen > s.when ? s.seen : s.when), a = X(s.when), b = Math.max(a + 3, X(end));
      const fill = paint ? paint.fill(color(l.id)) : c;
      // One stack from p to q: whole blocks, and part of one on top when the dose is between two steps.
      const stack = (p, q, paintOf) => Array.from({ length: Math.ceil(count - 1e-6) }, (_, j) => { const part = Math.min(1, count - j), t = Math.max(2, bh * part);
        return `<rect data-block x="${n(p)}" y="${n(base - j * (bh + 1) - t)}" width="${n(Math.max(3, q - p - 1))}" height="${n(t)}" rx="${Math.min(2, bh / 3).toFixed(1)}" ${paintOf}/>`; }).join('');
      const box = (p, q, sure) => (count ? stack(p, q, sure && s.level != null ? `fill="${fill}" fill-opacity="${over ? 0.4 : 1}"` : `fill="none" stroke="${c}" stroke-dasharray="3 2"`) : `<rect x="${n(p)}" y="${n(yy)}" width="${n(Math.max(3, q - p))}" height="${n(hi)}" rx="3" fill="${sure ? fill : 'none'}" fill-opacity="${over && sure ? 0.4 : 1}" stroke="${c}" stroke-width="${sure ? 1 : 1.5}"${sure ? '' : ' stroke-dasharray="3 2"'}/>`);
      // What every table agrees on is full; the days only some of them cover are hollow.
      const sa = X(s.sureFrom), sb = s.sureTo ? X(s.sureTo) : b;
      const body = !s.differs.length || (sa === a && sb >= b) ? box(a, b, true) : `${box(a, b, false)}${sb > sa ? box(sa, sb, true) : ''}`;
      const stitch = paint?.edge && b - a > 14 && !(count && bh < 7) ? `<line x1="${n(a + 4)}" x2="${n(b - 4)}" y1="${n(yy + 2.5)}" y2="${n(yy + 2.5)}" stroke="${paint.edge}" stroke-width="1" stroke-dasharray="4 3"/>` : '';
      // No end is written: the bar goes on, faint, to the edge. A short stub with nothing after it looked like a medicine that had ended.
      const faint = s.open && x1 - b > 3 ? (count ? stack(b, x1, s.level == null ? `data-going fill="none" stroke="${c}" stroke-dasharray="3 2" stroke-opacity="0.6"` : `data-going fill="${c}" fill-opacity="0.28"`) : `<rect data-going x="${n(b)}" y="${n(yy)}" width="${n(x1 - b)}" height="${n(hi)}" fill="${c}" fill-opacity="0.22"/>`) : '';
      const dash = s.open && count ? faint : s.open ? `${faint}<line x1="${n(b)}" x2="${n(x1)}" y1="${n(base - 2)}" y2="${n(base - 2)}" stroke="${c}" stroke-width="2" stroke-dasharray="3 5"/>` : '';
      const arrow = s.when < days.from ? `<path d="M${n(x0 + 6)} ${n(yy + hi / 2 - 4)}l-5 4l5 4" fill="none" stroke="var(--text)" stroke-width="1.5"/>` : '';
      const said = `${s.change === 'up' ? '▲ ' : s.change === 'down' ? '▼ ' : ''}${s.dose.value == null ? '' : `${numWords(s.dose.value)} ${s.dose.unit}`.trim()}${s.differs.length ? ' ?' : ''}`;
      const wide = said.length * 6.4 + 14;
      // Words on a tag of the page's own color: no bar's color has to be one that words read on.
      const long = s.open ? x1 : b;
      // In blocks the words stand above the stack, on the page itself.
      const tag = count ? (bh >= 8 && said && long - a >= wide - 8 ? txt(a + 1, yy - 3, said, 'style="font-size:10.5px"') : s.differs.length ? `<rect x="${n(a)}" y="${n(base - 10)}" width="8" height="10" rx="2" fill="var(--surface)"/>${txt(a + 1, base - 1, '?', 'style="font-size:10px;font-weight:700"')}` : '') : said && long - a >= wide && rowH >= 16 ? `<rect x="${n(a + 4)}" y="${n(base - 13)}" width="${n(wide - 6)}" height="12" rx="3" fill="var(--surface)"/>${txt(a + 7, base - 3.5, said, 'style="font-size:10.5px"')}`
        : (s.differs.length || s.change) && rowH >= 16 ? `<rect x="${n(a)}" y="${n(base - 13)}" width="11" height="12" rx="2" fill="var(--surface)"/>${txt(a + 1, base - 3.5, s.differs.length ? '?' : s.change === 'up' ? '▲' : '▼', 'style="font-size:10px;font-weight:700"')}`
        : s.differs.length ? `<rect x="${n(a)}" y="${n(yy)}" width="8" height="${n(hi)}" rx="2" fill="var(--surface)"/>${txt(a + 1, base - 1, '?', 'style="font-size:10px;font-weight:700"')}` : '';
      return `<g ${at}${s.differs.length ? ' data-differs' : ''}${s.level == null ? '' : ` data-level="${s.level.toFixed(2)}"`}>${title}${body}${stitch}${dash}${arrow}${tag}</g>`;
    }).join('');
    // A dot where a line of a table names this medicine. Its words are in the key, and by the pointer.
    const dots = (l.notes || []).filter((x) => x.when >= days.from && x.when <= days.to).map((x) => `<circle data-note data-at="${x.when}" cx="${n(X(x.when))}" cy="${n(base - Math.min(5, tall / 2))}" r="${rowH < 16 ? 3.5 : 4.5}" fill="var(--surface)" stroke="var(--text)" stroke-width="2"/>`).join('');
    return `<g data-lane="${esc(l.id)}" data-pick="${esc(l.id)}"><rect x="0" y="${n(y)}" width="${w}" height="${n(rowH)}" fill="${on ? 'var(--surface-alt)' : 'transparent'}"/>`
      + `<rect x="2" y="${n((blocks ? base - 5 : y + rowH / 2) - 5)}" width="6" height="10" rx="2" fill="${c}"/>${txt(13, blocks ? base - (beside ? 1 : 14) : y + rowH / 2 + 4, clip(l.label, beside ? gut - 116 : gut - 20), `${on ? 'font-weight="700"' : ''}${rowH < 16 ? ' style="font-size:11px"' : ''}`)}${
        blocks && l.cat === 'meds' ? `<text data-worth x="${beside ? gut - 98 : 13}" y="${n(base - 1)}" style="fill:var(--text-muted);font-size:10.5px">${esc(blockWords(k) || 'no dose written')}</text>` : ''}${marks}${dots}</g>`;
  }).join('');

  const fieldTop = 10, fieldBottom = over && lanes.length ? bottom - 4 : plotH - 6;
  const Y = (s, v) => fieldBottom - ((v - s.lo) / (s.hi - s.lo)) * (fieldBottom - fieldTop);
  const chosen = lines.find((l) => l.id === picked) || (lines.length === 1 ? lines[0] : null);
  let scale = '';
  if (chosen) {
    const s = chosen.scale, band = chosen.low != null || chosen.high != null;
    const ya = Y(s, chosen.high ?? s.hi), yb = Y(s, chosen.low ?? s.lo);
    const marks = uniq([s.lo, s.hi, chosen.low, chosen.high].filter((v) => v != null)).sort((p, q) => p - q).filter((v, i, a) => i === 0 || Math.abs(Y(s, v) - Y(s, a[i - 1])) > 11 || v === s.hi);
    scale = `${band ? `<rect data-range x="${x0}" y="${n(ya)}" width="${n(x1 - x0)}" height="${n(Math.max(1, yb - ya))}" fill="${col(chosen.id)}" fill-opacity="0.13"/>` : ''}`
      + marks.map((v) => `<text x="${x1 + 5}" y="${n(Y(s, v) + 4)}" data-scale ${small}>${esc(numWords(v))}</text>`).join('');
  }
  const draw = (l) => {
    const i = lines.indexOf(l), c = col(l.id), on = l === chosen, at = (r) => `${n(X(r.when))},${n(Y(l.scale, r.value))}`;
    // With "only while", a line stops where a stretch of days does: joined across, it would show days that are left out.
    const runs = (during ? during.map(([a, b]) => l.rows.filter((r) => r.when >= a && r.when <= b)) : [l.rows]).filter((x) => x.length > 1).map((x) => x.map(at).join(' '));
    const title = `<title>${esc(`${l.label}${l.unit ? `, ${l.unit}` : ''}`)}</title>`;
    return `<g data-series="${esc(l.id)}" data-pick="${esc(l.id)}" opacity="${on || !chosen ? 1 : 0.55}">${title}`
      + runs.map((pts) => `<polyline points="${pts}" fill="none" stroke="transparent" stroke-width="16"/><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="${on ? 3 : 1.5}" stroke-linejoin="round"${on || !DASHES[i % 8] ? '' : ` stroke-dasharray="${DASHES[i % 8]}"`}/>`).join('')
      + l.rows.map((r) => { const word = rangeWord(r), out = word === 'high' || word === 'low';
        return `<circle data-at="${r.when}" cx="${n(X(r.when))}" cy="${n(Y(l.scale, r.value))}" r="${on ? 4 : 2.5}" fill="${out ? 'var(--surface)' : c}" stroke="${c}" stroke-width="2"><title>${esc(`${l.label} ${numWords(r.value)}${l.unit ? ` ${l.unit}` : ''} on ${r.when}${out ? `, ${word}` : ''}`)}</title></circle>`; }).join('') + '</g>';
  };
  const names = lines.map((l, i) => {
    const y = 10 + i * 17, on = l === chosen;
    return `<g data-pick="${esc(l.id)}"><rect x="0" y="${y - 9}" width="${gut - 4}" height="17" fill="${on ? 'var(--surface-alt)' : 'transparent'}"/><line x1="1" x2="19" y1="${y}" y2="${y}" stroke="${col(l.id)}" stroke-width="${on ? 3 : 2}"${DASHES[i % 8] ? ` stroke-dasharray="${DASHES[i % 8]}"` : ''}/>${txt(24, y + 4, clip(l.label, gut - 30), on ? 'font-weight="700"' : '')}</g>`;
  }).join('');
  const drawn = `${scale}${lines.filter((l) => l !== chosen).map(draw).join('')}${chosen ? draw(chosen) : ''}`;
  // The days left out are faded and not gone, so a bar still shows where it really starts.
  const gaps = !during ? [] : [...during, [null]].map(([a], i) => [i ? X(during[i - 1][1]) : x0, a == null ? x1 : X(a)]).filter(([p, q]) => q - p > 0.5);
  const fade = gaps.map(([p, q]) => `<rect data-left-out x="${n(p)}" y="0" width="${n(q - p)}" height="${n(bottom)}" fill="var(--surface)" fill-opacity="0.82" pointer-events="none"/>`).join('');
  const mark = day && day >= days.from && day <= days.to ? `<line data-day x1="${n(X(day))}" x2="${n(X(day))}" y1="0" y2="${n(bottom)}" stroke="var(--text-strong)" stroke-width="2"/>` : '';
  const ey = H - foot + axisFoot + 10;
  const under = !placed.length ? '' : `<rect x="0" y="${n(ey - 10)}" width="${w}" height="${foot - axisFoot}" fill="var(--surface-alt)" fill-opacity="0.6"/>${w < 620 ? '' : txt(2, ey + 4, 'Main events', 'font-weight="700"')}`
    + placed.map((e) => `<g data-event="${esc(e.id)}" data-pick="event ${esc(e.id)}" data-at="${e.day}"><title>${esc(`${e.title}, ${e.day}`)}</title><line x1="${n(e.x)}" x2="${n(e.x)}" y1="0" y2="${n(ey - 6)}" stroke="var(--text-muted)" stroke-dasharray="2 4"/>`
      + `<rect x="${n(e.x - 11)}" y="${n(ey - 11)}" width="22" height="22" fill="transparent"/><path d="M${n(e.x)} ${n(ey - 6)}l6 6l-6 6l-6 -6z" fill="${day === e.day ? 'var(--accent)' : 'var(--text)'}"/>`
      + `${e.row ? `<line x1="${n(e.x)}" x2="${n(e.x)}" y1="${n(ey + 6)}" y2="${n(ey + e.row * 16)}" stroke="var(--text-muted)"/>` : ''}${e.words ? txt(e.side === 'right' ? e.x + 9 : e.x - 9, ey + 4 + e.row * 16, e.words, e.side === 'right' ? '' : 'text-anchor="end"') : ''}</g>`).join('');
  // The lines go on top of the bars only when asked; either way both are in this one picture, on the same days.
  const svg = `<svg class="hc-svg" viewBox="0 0 ${w} ${H}" width="100%" aria-hidden="true" focusable="false">${paint?.defs ? `<defs>${paint.defs}</defs>` : ''}${axis}${over || during ? `${bars}${fade}${drawn}` : `${drawn}${bars}`}${names}${under}${mark}</svg>`;
  return { svg, x0, x1, w, h: H };
}
/** The day at a place across the drawing. PURE. */
export const dayAt = (px, { x0, x1 }, days) => msDay(dayMs(days.from) + Math.round(Math.max(0, Math.min(1, (px - x0) / (x1 - x0))) * ((dayMs(days.to) - dayMs(days.from)) / DAY)) * DAY);
