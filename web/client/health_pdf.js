// health_pdf.js -- THE BRIEF FOR A PHONE, AS A PDF (2026-12-02; note GA 2, row 2.263, after the HTML phone copy).
//
// WHY A SECOND FORMAT: the phone copy (health_phone.js) is an .html file, and the place it travels is Google Drive. Drive's
// own viewer is reported to show an .html file as its source text, not as a page (a community answer, not Google's word;
// not yet checked on Mike's phone: his list). Drive shows a PDF as a page, offline, on any phone. So "Save a copy for my
// phone" now writes both, side by side, from the same brief and results.csv.
//
// NO LIBRARY, NOTHING LOADED: a few hundred lines that write PDF 1.4 by hand. The text uses the reader's own Helvetica
// (one of the fourteen fonts every PDF reader has), so nothing is embedded; the charts are drawn as lines, a band and dots.
// The whole file is plain ASCII (other bytes are written as octal escapes), so its length in characters IS its length in
// bytes and the cross-reference table can be counted in characters.
// THE LIMIT, SAID OUT LOUD: Helvetica covers Western European letters (WinAnsi). A character outside it (Greek, Cyrillic,
// Chinese, an emoji) is written as "?" and counted; the page says so ("N characters could not be written in the PDF; the
// .html copy has them"). Embedding a font would lift this, at the cost of a large file and a font to ship.
//
// THE PAGE: phone-shaped by default (5 by 8.9 inches, 9:16), so a phone shows it at full width with no zoom and the text
// is readable as it opens; Letter and A4 are offered for someone who will print it (Rule 1: a choice, not a fixed size).
// Every page carries "As of <date>" and its page number at the foot: it is a copy, and it goes out of date.
// Pure: text in, text out.

import { SECTIONS, itemsOf, itemView, sortItems, goDocRows, BRIEF_CREDIT } from './health_brief.js';
import { byTest, latestResults, rangeWord, resultWords } from './health_results.js';

export const PHONE_PDF = 'Brief for phone.pdf';
/** Page sizes in points (72 to the inch). `phone` is the default (see the header). */
export const PDF_PAGES = Object.freeze({
  phone: Object.freeze({ w: 360, h: 640, label: 'Phone-shaped' }),
  letter: Object.freeze({ w: 612, h: 792, label: 'Letter' }),
  a4: Object.freeze({ w: 595.28, h: 841.89, label: 'A4' }),
});

// ---- characters: Unicode -> WinAnsi bytes -------------------------------------------------------------------------
// 32..126 are themselves; 160..255 are Latin-1, which WinAnsi matches; these few above 255 have their own WinAnsi byte.
const WIN_EXTRA = new Map([[0x2018, 0x91], [0x2019, 0x92], [0x201C, 0x93], [0x201D, 0x94], [0x2022, 0x95], [0x2013, 0x96],
  [0x2014, 0x97], [0x2026, 0x85], [0x20AC, 0x80], [0x2122, 0x99], [0x2212, 0x2D]]);
/** A string -> { bytes: [codes 0..255], lost: count of characters written as "?" }. PURE. */
export function toWinAnsi(s) {
  const bytes = [];
  let lost = 0;
  for (const ch of String(s ?? '').normalize('NFC')) {
    const c = ch.codePointAt(0);
    if (c === 9 || c === 10 || c === 13) bytes.push(32);
    else if (c >= 32 && c <= 126) bytes.push(c);
    else if (c >= 160 && c <= 255) bytes.push(c === 160 ? 32 : c);
    else if (WIN_EXTRA.has(c)) bytes.push(WIN_EXTRA.get(c));
    else if (c < 32 || (c >= 127 && c < 160) || c === 0xFE0F || c === 0x200D) { /* a control or joiner: nothing to draw */ }
    else { bytes.push(63); lost += 1; }
  }
  return { bytes, lost };
}

// ---- widths: Helvetica and Helvetica-Bold, from Adobe's metrics, in 1/1000 of the size, for 32..126 ------------------
const W_REG = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722,
  778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556,
  556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const W_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722,
  778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611,
  611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
const W_HIGH = { 0x80: [556, 556], 0x85: [1000, 1000], 0x91: [222, 278], 0x92: [222, 278], 0x93: [333, 500], 0x94: [333, 500],
  0x95: [350, 350], 0x96: [556, 556], 0x97: [1000, 1000], 0x99: [1000, 1000] };
function byteWidth(b, bold) {
  if (b >= 32 && b <= 126) return (bold ? W_BOLD : W_REG)[b - 32];
  if (W_HIGH[b]) return W_HIGH[b][bold ? 1 : 0];
  return 611; // a Latin-1 letter: wider than most, so a wrapped line errs short, never past the margin
}
/** The width of `s` in points at `size`. PURE. */
export function textWidth(s, size, bold = false) {
  return toWinAnsi(s).bytes.reduce((n, b) => n + byteWidth(b, bold), 0) * size / 1000;
}

/**
 * Wrap runs ([{ text, bold }]) to `width` points at `size`. -> lines, each [{ text, bold, x }] (x from the line's start). A
 * word wider than the line is broken by characters. PURE.
 */
export function wrapRuns(runs, width, size) {
  const words = [];
  for (const r of runs) {
    String(r.text ?? '').split(/(\s+)/).forEach((w) => {
      if (w === '') return;
      if (/^\s+$/.test(w)) { if (words.length) words[words.length - 1].space = true; return; }
      words.push({ text: w, bold: !!r.bold, space: false });
    });
  }
  const lines = [];
  let line = [], x = 0;
  const flush = () => { if (line.length) lines.push(line); line = []; x = 0; };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const ww = textWidth(w.text, size, w.bold);
    const sp = textWidth(' ', size, w.bold);
    if (ww > width) { // too long for any line: break it up
      flush();
      let piece = '';
      for (const ch of w.text) {
        if (piece && textWidth(piece + ch, size, w.bold) > width) { lines.push([{ text: piece, bold: w.bold, x: 0 }]); piece = ''; }
        piece += ch;
      }
      line = [{ text: piece, bold: w.bold, x: 0 }]; x = textWidth(piece, size, w.bold) + (w.space ? sp : 0);
      continue;
    }
    if (line.length && x + ww > width) flush();
    line.push({ text: w.text, bold: w.bold, x });
    x += ww + (w.space ? sp : 0);
  }
  flush();
  return lines;
}

// ---- the PDF itself ---------------------------------------------------------------------------------------------------
const pdfString = (s) => {
  const { bytes } = toWinAnsi(s);
  let out = '(';
  for (const b of bytes) {
    if (b === 40 || b === 41 || b === 92) out += '\\' + String.fromCharCode(b);
    else if (b < 32 || b > 126) out += '\\' + b.toString(8).padStart(3, '0');
    else out += String.fromCharCode(b);
  }
  return out + ')';
};
const n = (v) => String(Math.round(v * 100) / 100);
const hex = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h); const v = m ? parseInt(m[1], 16) : 0; return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => c / 255); };
const rgb = (h, op) => `${hex(h).map(n).join(' ')} ${op}`;
// The phone copy's light colours (health_phone.js STYLE). A PDF has no dark mode; the reader's own may invert it.
const INK = '#0A3323', MUTED = '#5d7064', RULE = '#d9d6bd', LINK = '#105666';
const tint = (h, a) => '#' + hex(h).map((c) => Math.round((1 - a * (1 - c)) * 255).toString(16).padStart(2, '0')).join('');

/** Lays text and drawings down the pages. */
function createLayout(page) {
  const m = page.w <= 400 ? 22 : 54; // margin: narrow on a phone-shaped page, an inch-ish on paper
  const foot = 26;
  const width = page.w - 2 * m;
  const pages = [];
  let ops = null, y = 0;
  const start = () => { ops = []; pages.push(ops); y = page.h - m; };
  start();
  const ensure = (h) => { if (y - h < m + foot) start(); };
  const text = (x, yy, size, bold, s, color = INK) => ops.push(`BT ${rgb(color, 'rg')} /F${bold ? 2 : 1} ${n(size)} Tf ${n(x)} ${n(yy)} Td ${pdfString(s)} Tj ET`);
  const para = (runs, { size = 11, lead = 1.35, indent = 0, color = INK, before = 0, after = 4, bullet = '' } = {}) => {
    const lines = wrapRuns(runs, width - indent, size);
    if (!lines.length) return;
    y -= before;
    lines.forEach((ln, i) => {
      ensure(size * lead);
      y -= size * lead;
      if (i === 0 && bullet) text(m + indent - 10, y, size, false, bullet, color);
      for (const seg of ln) text(m + indent + seg.x, y, size, seg.bold, seg.text, color);
    });
    y -= after;
  };
  const heading = (s, size = 14) => {
    ensure(size * 1.4 + 40); // never a heading alone at a page's foot
    y -= 12 + size * 1.2;
    text(m, y, size, true, s);
    y -= 5;
    ops.push(`${rgb(RULE, 'RG')} 1.5 w ${n(m)} ${n(y)} m ${n(m + width)} ${n(y)} l S`);
    y -= 6;
  };
  return {
    page, m, width, pages, text, para, heading, ensure,
    get y() { return y; }, set y(v) { y = v; },
    draw: (s) => ops.push(s),
  };
}

function circle(cx, cy, r) {
  const k = 0.5523 * r;
  return `${n(cx + r)} ${n(cy)} m ${n(cx + r)} ${n(cy + k)} ${n(cx + k)} ${n(cy + r)} ${n(cx)} ${n(cy + r)} c `
    + `${n(cx - k)} ${n(cy + r)} ${n(cx - r)} ${n(cy + k)} ${n(cx - r)} ${n(cy)} c `
    + `${n(cx - r)} ${n(cy - k)} ${n(cx - k)} ${n(cy - r)} ${n(cx)} ${n(cy - r)} c `
    + `${n(cx + k)} ${n(cy - r)} ${n(cx + r)} ${n(cy - k)} ${n(cx + r)} ${n(cy)} c h`;
}
const day = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));

/** One test's chart, drawn the way health_results.js `resultSVG` draws it: band, line, a dot per result (hollow when out of range). */
function chart(L, group) {
  const rows = group.rows;
  if (!rows.length) return;
  const h = 104;
  L.ensure(h + 8);
  const top = L.y - 4, bottom = top - h;
  const pad = { l: 40, r: 8, t: 6, b: 18 };
  const x0 = L.m + pad.l, x1 = L.m + L.width - pad.r, yTop = top - pad.t, yBot = bottom + pad.b;
  const last = rows[rows.length - 1];
  const lows = rows.map((r) => r.low).filter((v) => v != null);
  const highs = rows.map((r) => r.high).filter((v) => v != null);
  const band = { low: lows.length ? lows[lows.length - 1] : null, high: highs.length ? highs[highs.length - 1] : null };
  const vals = [...rows.map((r) => r.value), ...(band.low != null ? [band.low] : []), ...(band.high != null ? [band.high] : [])];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const span = hi - lo; lo -= span * 0.08; hi += span * 0.08;
  const t0 = day(rows[0].date), t1 = day(last.date);
  const X = (d) => (t1 === t0 ? (x0 + x1) / 2 : x0 + ((day(d) - t0) / (t1 - t0)) * (x1 - x0));
  const Y = (v) => yBot + ((v - lo) / (hi - lo)) * (yTop - yBot);
  if (band.low != null || band.high != null) {
    const a = Y(band.low ?? lo), b = Y(band.high ?? hi);
    L.draw(`${rgb(tint(LINK, 0.14), 'rg')} ${n(x0)} ${n(a)} ${n(x1 - x0)} ${n(b - a)} re f`);
  }
  L.draw(`${rgb(RULE, 'RG')} 1 w ${n(x0)} ${n(yBot)} m ${n(x1)} ${n(yBot)} l S`);
  if (rows.length > 1) {
    L.draw(`${rgb(LINK, 'RG')} 2 w 1 J 1 j ` + rows.map((r, i) => `${n(X(r.date))} ${n(Y(r.value))} ${i ? 'l' : 'm'}`).join(' ') + ' S');
  }
  for (const r of rows) {
    const w = rangeWord(r);
    const out = w === 'high' || w === 'low';
    L.draw(`${rgb(out ? '#ffffff' : LINK, 'rg')} ${rgb(LINK, 'RG')} 2 w ${circle(X(r.date), Y(r.value), 4)} B`);
  }
  const rawLo = Math.min(...rows.map((r) => r.value)), rawHi = Math.max(...rows.map((r) => r.value));
  for (const v of [...new Set([band.low ?? rawLo, band.high ?? rawHi])]) {
    const s = String(Math.round(v * 100) / 100);
    L.text(x0 - 5 - textWidth(s, 8.5), Y(v) - 3, 8.5, false, s, MUTED);
  }
  L.text(x0, bottom + 4, 8.5, false, rows[0].date, MUTED);
  if (rows.length > 1) L.text(x1 - textWidth(last.date, 8.5), bottom + 4, 8.5, false, last.date, MUTED);
  L.y = bottom - 4;
}

/** A small table: Date, Value, Range, newest first. */
function table(L, group) {
  const size = 10, lead = 15;
  const cols = [0, L.width * 0.36, L.width * 0.7];
  // Kept together when it fits on one page (a row alone on the next page has no header); a longer one runs on.
  const whole = (group.rows.length + 1) * lead + 4;
  if (whole < L.page.h * 0.6) L.ensure(whole);
  const row = (cells, bold) => {
    L.ensure(lead);
    L.y -= lead;
    cells.forEach((c, i) => L.text(L.m + cols[i], L.y + 4, size, bold, c));
    L.draw(`${rgb(RULE, 'RG')} 0.6 w ${n(L.m)} ${n(L.y)} m ${n(L.m + L.width)} ${n(L.y)} l S`);
  };
  row(['Date', 'Value', 'Range'], true);
  for (const r of [...group.rows].reverse()) {
    const w = rangeWord(r);
    row([r.date, `${r.value}${r.unit ? ` ${r.unit}` : ''}`, w], w === 'high' || w === 'low');
  }
  L.y -= 6;
}

/** Assemble pages of drawing operators into a PDF file (ASCII). */
function assemble(pages, page, { title, made }) {
  const objs = [];
  const add = (body) => { objs.push(body); return objs.length; };
  const catalog = add('');
  const pagesObj = add('');
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = [];
  for (const ops of pages) {
    const stream = ops.join('\n');
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${n(page.w)} ${n(page.h)}] `
      + `/Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  const d = made.toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const info = add(`<< /Title ${pdfString(title)} /Producer (Nimrod) /CreationDate (D:${d}Z) >>`);
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}

/**
 * The brief as a PDF. `doc`: a parsed brief (health_brief.js). `results`: parsed results.csv rows. -> { pdf: string (ASCII,
 * one character per byte), pages, lost: characters written as "?" }. Same contents and order as the .html phone copy.
 * `page`: a PDF_PAGES key (default 'phone'). `withIds`: include insurance and ID numbers.
 * `asof`: the date in words, from the page that asks (this file loads nothing to write one); without it, 2026-12-27. PURE.
 */
export function phoneFilePDF(doc, results = [], { now = new Date(), withIds = false, title = 'Patient brief', page = 'phone', asof: said = '' } = {}) {
  const made = now instanceof Date ? now : new Date(now);
  const asof = said || made.toISOString().slice(0, 10);
  const size = PDF_PAGES[page] || PDF_PAGES.phone;
  const L = createLayout(size);
  let lost = 0;
  const count = (s) => { lost += toWinAnsi(s).lost; return s; };

  L.y -= 18; L.text(L.m, L.y, 18, true, count(title));
  L.y -= 26; L.text(L.m, L.y, 20, true, `As of ${asof}`);
  L.y -= 4;

  const info = goDocRows(doc, { withIds }).filter((r) => r.text);
  L.heading(SECTIONS[0].title);
  if (!info.length) L.para([{ text: 'Nothing filled in yet.' }]);
  for (const r of info) {
    L.para([{ text: count(r.stem), bold: true }], { after: 0, before: 3 });
    L.para([{ text: count(r.text) }], { after: 2 });
  }
  const list = (key) => {
    const items = key === 'next' ? sortItems(itemsOf(doc, key)).filter((it) => itemView(it).status !== 'done') : itemsOf(doc, key);
    if (!items.length) return;
    L.heading(SECTIONS.find((x) => x.key === key).title);
    for (const it of items) {
      const v = itemView(it);
      const tags = [v.importance === 'high' ? '[high]' : '', v.by ? `[by ${v.by}]` : '', v.ask ? `[ask: ${v.ask}]` : ''].filter(Boolean).join(' ');
      L.para([...(v.stem ? [{ text: count(`${v.stem}:`), bold: true }, { text: ' ' }] : []), { text: count(v.text) },
        ...(tags ? [{ text: ' ' }, { text: count(tags), bold: v.importance === 'high' }] : [])], { indent: 12, bullet: '•', before: 2 });
      for (const q of v.questions) L.para([{ text: count(q) }], { indent: 26, bullet: '-', after: 2 });
    }
  };
  list('next'); list('know');
  if (results.length) {
    L.heading('Test results');
    for (const r of latestResults(results)) {
      const w = rangeWord(r);
      const out = w === 'high' || w === 'low';
      L.para([{ text: count(`${r.test}:`), bold: true }, { text: ` ${r.value}${r.unit ? ` ${count(r.unit)}` : ''} ` },
        { text: w, bold: out }, { text: ` ${r.date}` }], { indent: 12, bullet: '•', before: 2 });
    }
    for (const g of byTest(results)) {
      // A test's name, chart and table kept on one page when they fit (about 40 + 112 + 15 a row); a long one runs on.
      const block = 40 + 112 + (g.rows.length + 1) * 15 + 10;
      L.ensure(block < L.page.h * 0.75 ? block : 150);
      L.para([{ text: count(g.test), bold: true }], { size: 12.5, before: 10, after: 2 });
      L.para([{ text: count(resultWords(g.rows[g.rows.length - 1])) }], { size: 9.5, color: MUTED, after: 0 });
      chart(L, g);
      table(L, g);
    }
  }
  list('terms'); list('log');
  L.para([{ text: `A copy, made from the brief in the Nimrod folder; it does not update by itself. ${BRIEF_CREDIT.text}.` }],
    { size: 9, color: MUTED, before: 16 });

  // The foot of every page: as of, and which page of how many (a copy goes out of date; a page alone says whose and when).
  L.pages.forEach((ops, i) => {
    const s = `As of ${asof}  -  page ${i + 1} of ${L.pages.length}`;
    ops.push(`BT ${rgb(MUTED, 'rg')} /F1 8.5 Tf ${n(L.m)} ${n(L.m - 4)} Td ${pdfString(s)} Tj ET`);
  });
  return { pdf: assemble(L.pages, size, { title: `${title}, as of ${asof}`, made }), pages: L.pages.length, lost };
}
