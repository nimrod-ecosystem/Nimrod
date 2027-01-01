// health_import.js -- A PATIENT-PORTAL DOWNLOAD INTO THE HEALTH FOLDER (2026-12-15; note JR item 2).
//
// Mike tried to see a timeline of somebody's care from the hospital and there was nothing to show: the portal's download
// (an IHE XDM folder of C-CDA documents, ccda.js) sat in the health folder unread. This reads every document in it and
// writes two files the health folder already speaks:
//   results.csv   every numeric result and vital sign (health_results.js's format), so the Patient brief draws them as
//                 charts. Rows this import wrote before are REPLACED (they carry IMPORT_SOURCE); every other row, a line
//                 somebody typed or another program wrote, is kept as it was. Running it again is safe.
//   timeline.csv  date,kind,title,detail,source,until: the visits, the problems (from the first time each appears) and the
//                 medicines (from when each started). Made new each time: it is a view of the download.
// The download itself is never changed.
//
// SAME RULES AS THE REST OF THE HEALTH FOLDER: read and written on this device through the folder the browser was given
// (health_brief_file.js); nothing is sent anywhere.

import { readCcda } from './ccda.js';
import { RESULTS_HEADER, csvFields } from './health_results.js';
import { readHealthText, writeHealthText, healthFolderOf } from './health_brief_file.js';

export const IMPORT_SOURCE = 'portal download';
export const TIMELINE_FILE = 'timeline.csv';
// `until` (row 2.637 / MD 1, 2026-12-17): a medicine's last day, in its own column so the timeline draws it as a bar from
// its start to its stop (data_table.js reads a column named until as the end). It was the words "until 2026-02-01" in
// detail, which no reader took as a date, so every medicine was a dot. Last, so a reader by column name is not moved.
export const TIMELINE_HEADER = 'date,kind,title,detail,source,until';
// Where a portal's download is usually kept: a folder of this name in the health folder (any capitals).
export const DOWNLOAD_FOLDER = 'IHE_XDM';
// How deep to look for the documents under the folder chosen (IHE_XDM/<name>/DOC0001.XML is two down). Argued: deep
// enough for every portal layout seen, shallow enough that choosing a whole drive by mistake does not walk all of it.
export const DOWNLOAD_DEPTH = 3;

const esc = (s) => { const t = String(s ?? ''); return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
const line = (cells) => cells.map(esc).join(',');

/** The download folder inside the health folder, or null. Never creates. */
export async function downloadIn(root) {
  const h = await healthFolderOf(root);
  if (!h?.entries) return null;
  try { for await (const [name, e] of h.entries()) if (e.kind === 'directory' && name.toLowerCase() === DOWNLOAD_FOLDER.toLowerCase()) return e; } catch { /* not listable */ }
  return null;
}

async function xmlFiles(dir, depth, out) {
  if (!dir?.entries || depth < 0) return out;
  const subs = [];
  try {
    for await (const [name, e] of dir.entries()) {
      if (e.kind === 'file' && /\.xml$/i.test(name)) out.push(e);
      else if (e.kind === 'directory') subs.push(e);
    }
  } catch { /* not listable */ }
  for (const s of subs) await xmlFiles(s, depth - 1, out);
  return out;
}

/**
 * Read every document under `dir` (a folder handle). -> { docs, skipped, results, timeline }.
 * `onProgress(done, total)` after each file. Duplicates across documents (each visit's summary repeats recent results)
 * are kept once.
 */
export async function readDownload(dir, { parse, onProgress = null, depth = DOWNLOAD_DEPTH } = {}) {
  const files = await xmlFiles(dir, depth, []);
  const results = new Map(); const visits = new Map(); const problems = new Map(); const meds = new Map();
  let docs = 0, skipped = 0;
  for (let i = 0; i < files.length; i++) {
    let text = '';
    try { text = await (await files[i].getFile()).text(); } catch { skipped++; continue; }
    const d = readCcda(text, { parse });
    if (!d.ok) { skipped++; try { onProgress?.(i + 1, files.length); } catch { /* not load-bearing */ } continue; }
    docs++;
    for (const r of [...d.results, ...d.vitals]) {
      if (r.value == null) continue;
      const key = `${r.date}|${r.test.toLowerCase()}|${r.value}|${r.unit}`;
      const had = results.get(key);
      if (!had || (had.low == null && had.high == null && (r.low != null || r.high != null))) results.set(key, r);
    }
    for (const v of d.encounters) visits.set(`${v.date}|${v.title}|${v.where}`, v);
    for (const p of d.problems) {
      const k = p.title.toLowerCase(); const had = problems.get(k);
      if (!had || (p.date && (!had.date || p.date < had.date))) problems.set(k, p);
    }
    for (const m of d.meds) {
      const k = m.title.toLowerCase(); const had = meds.get(k);
      if (!had) meds.set(k, { ...m });
      else {
        if (m.date && (!had.date || m.date < had.date)) had.date = m.date;
        if (m.until && (!had.until || m.until > had.until)) had.until = m.until;
      }
    }
    try { onProgress?.(i + 1, files.length); } catch { /* not load-bearing */ }
  }
  const timeline = [
    ...[...visits.values()].map((v) => ({ date: v.date, kind: 'visit', title: v.title, detail: [v.where, v.detail].filter(Boolean).join(' - ') })),
    ...[...problems.values()].filter((p) => p.date).map((p) => ({ date: p.date, kind: 'problem', title: p.title, detail: '' })),
    ...[...meds.values()].filter((m) => m.date).map((m) => ({ date: m.date, kind: 'medicine', title: m.title, detail: '', until: m.until || '' })),
  ].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.kind.localeCompare(b.kind)));
  const rows = [...results.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.test.localeCompare(b.test)));
  return { docs, skipped, files: files.length, results: rows, timeline };
}

/**
 * THE DOWNLOAD'S MEDICINES, READ FRESH AND KEPT IN MEMORY (row 2.870, 2027-01-01). Mike chose "show all" medicines and saw about
 * two: the timeline table had been written before this site learned how a portal names them (row 2.637) and never again. A table
 * made once goes out of date; the download does not. So the data panels read it each time, and nothing is written.
 * -> { docs, skipped, undated: [names with no start date anywhere], rows } in data_table.js's shape, with `dose`, `doseUnit`,
 * `often`, and `seen` (the day of the newest document that lists it).
 *
 * ONE SOURCE, SAID OFTEN: each visit's document lists the medicines again. The same name, start and dose is one line, and its
 * end is what the NEWEST document says (an older one could not know it). A different dose or start is a line of its own.
 */
export async function readPortalMeds(dir, { parse, onProgress = null, depth = DOWNLOAD_DEPTH } = {}) {
  const files = await xmlFiles(dir, depth, []);
  const by = new Map(); const names = new Map(); const dated = new Set();
  let docs = 0, skipped = 0;
  for (let i = 0; i < files.length; i++) {
    let d = null;
    try { d = readCcda(await (await files[i].getFile()).text(), { parse }); } catch { d = null; }
    if (d?.ok) {
      docs++;
      for (const [kind, list] of [['medicine', d.meds], ['medicine given', d.given]]) for (const m of list) {
        const name = m.title.toLowerCase();
        if (kind === 'medicine') names.set(name, m.title);
        if (!m.date) continue;
        if (kind === 'medicine') dated.add(name);
        const key = [kind, name, m.date, m.dose, m.doseUnit, kind === 'medicine' ? '' : m.until].join('|');
        const had = by.get(key);
        if (!had || d.date >= had.seen) by.set(key, { ...m, kind, seen: d.date || had?.seen || '' });
      }
    } else skipped++;
    try { onProgress?.(i + 1, files.length); } catch { /* not load-bearing */ }
    if (i % 5 === 4) await new Promise((r) => setTimeout(r, 0));   // the page stays alive while a few hundred files are read
  }
  const rows = [...by.values()].map((m) => ({ when: m.date, until: m.until || '', what: m.title, value: null, text: '', unit: '', low: null, high: null,
    note: '', source: IMPORT_SOURCE, kind: m.kind, extra: {}, dose: m.dose, doseUnit: m.doseUnit, often: m.often, seen: m.seen }))
    .sort((a, b) => (a.when < b.when ? -1 : a.when > b.when ? 1 : a.what.localeCompare(b.what)));
  return { docs, skipped, undated: [...names].filter(([n]) => !dated.has(n)).map(([, t]) => t).sort(), rows };
}

/**
 * results.csv's text with the import's rows replaced by `rows`: every line not written by an import is kept as it was
 * (its header too, when it has the columns needed). PURE.
 */
export function mergeResults(existing, rows) {
  const lines = String(existing ?? '').replace(/^﻿/, '').split(/\r\n|\n|\r/);
  const head = lines.findIndex((l) => l.trim() !== '');
  let cols = head < 0 ? [] : csvFields(lines[head]).map((c) => c.toLowerCase());
  const usable = ['date', 'test', 'value'].every((c) => cols.includes(c));
  const kept = [];
  if (usable) {
    const src = cols.indexOf('source');
    for (let i = head + 1; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      if (src >= 0 && (csvFields(lines[i])[src] || '') === IMPORT_SOURCE) continue;
      kept.push(lines[i]);
    }
  } else cols = RESULTS_HEADER.split(',');
  const at = (r) => ({ date: r.date, test: r.test, value: r.text || String(r.value), unit: r.unit, low: r.low ?? '', high: r.high ?? '',
    note: [r.panel && r.panel !== r.test ? r.panel : '', r.flag && r.flag !== 'N' ? `flag ${r.flag}` : ''].filter(Boolean).join('; '),
    source: IMPORT_SOURCE });
  const out = [usable ? lines[head] : RESULTS_HEADER, ...kept, ...rows.map((r) => { const o = at(r); return line(cols.map((c) => o[c] ?? '')); })];
  return `${out.join('\n')}\n`;
}

/** timeline.csv's text. PURE. */
export function timelineText(events) {
  return `${[TIMELINE_HEADER, ...events.map((e) => line([e.date, e.kind, e.title, e.detail, IMPORT_SOURCE, e.until || '']))].join('\n')}\n`;
}

/**
 * Read the download in `dir` and write results.csv and timeline.csv into the health folder (`root`: the Nimrod folder or
 * `{ health }`, health_brief_file.js). -> { ok, reason, docs, skipped, results, events }.
 */
export async function importDownload(root, dir, { parse, onProgress = null } = {}) {
  const got = await readDownload(dir, { parse, onProgress });
  if (!got.docs) return { ok: false, reason: got.files ? 'None of the files there is a portal document (C-CDA).' : 'There are no XML files in that folder.', ...got, events: 0 };
  const before = await readHealthText(root, 'results.csv');
  const w1 = await writeHealthText(root, 'results.csv', mergeResults(before.found ? before.text : '', got.results));
  if (!w1.ok) return { ok: false, reason: w1.reason, docs: got.docs, skipped: got.skipped, results: 0, events: 0 };
  const w2 = await writeHealthText(root, TIMELINE_FILE, timelineText(got.timeline));
  if (!w2.ok) return { ok: false, reason: w2.reason, docs: got.docs, skipped: got.skipped, results: got.results.length, events: 0 };
  return { ok: true, reason: '', docs: got.docs, skipped: got.skipped, results: got.results.length, events: got.timeline.length };
}
