// doc_text.js -- DOCUMENTS AS TEXT, IN THEIR PARTS, AND FINDING A WORD IN THEM (2026-12-15, Mike's data dashboard).
//
// Mike, 2026-12-15: "there should be a search feature where they can select the term they search for and view where
// they are mentioned in any document. Maybe that would be better to have in the info tab. A list of any docs mentioning
// it where you can click on the doc and it takes over the info tab ctrl F-ed to the term. Maybe even have it say which
// part of the doc it's in so they can tell when something pertinent was mentioned as opposed to the same thing being
// mentioned as background history."
//
// So a document is read into its PARTS (sections), each with its own heading, and a search answers with the document AND
// the part: "Assessment and plan (2)" reads differently from "Past medical history (2)". PURE: it is handed the file's
// text and, for XML, a DOMParser; it reads no file, keeps nothing and sends nothing (data_hub.js reads the folders).
//
// WHAT IT READS, argued:
//   - A portal's C-CDA documents (XML): every section's own title and its narrative text, which is what a clinician
//     wrote and the portal shows. The coded entries under it are the same facts again (the tables have those).
//   - Plain text and Markdown (.txt, .md): parts by Markdown headings, or by heading-like lines (a short line in
//     capitals, or a short line ending in a colon), which is how text copied out of a clinic's PDF usually looks.
//     That second rule is a GUESS that will sometimes split a list; a wrong split only makes a part smaller, and the
//     whole text is still searched.
//   - HTML (.htm, .html): parts by its h1-h3 headings.
//   - PDF: NOT read. Reading a PDF's text in the browser needs a PDF library (pdf.js, about 1 MB, a download for Mike to
//     approve). The count of PDFs left out is said on screen, so nobody takes "not found" for "not there".

export const DOC_EXT = /\.(xml|txt|md|markdown|htm|html)$/i;
export const PDF_EXT = /\.pdf$/i;
// The section titles read as background rather than this visit's findings. A HINT shown beside the part's name, never a
// filter: every part is listed and searched. [A guess at the usual C-CDA and clinic headings; a part it misses is just
// shown without the hint.]
// "History of present illness" is THIS visit's story, so it is not marked.
export const BACKGROUND_WORDS = /\b(past|family|social|previous|prior)\b|\bhistory\b(?! of (the )?present)/i;

const clean = (s) => String(s ?? '').replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const kids = (el, name) => (el ? [...el.children].filter((c) => c.localName === name) : []);
const kid = (el, name) => kids(el, name)[0] || null;

/** A day from a file name or text: 2026-07-17, 20260717, 7/17/2026 -> '2026-07-17', else ''. PURE. */
export function dayIn(s) {
  const t = String(s || '');
  let m = /(19|20)(\d{2})[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])/.exec(t);
  if (m) return `${m[1]}${m[2]}-${m[3]}-${m[4]}`;
  m = /\b(0?[1-9]|1[0-2])\/(0?[1-9]|[12]\d|3[01])\/((?:19|20)\d{2})\b/.exec(t);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return '';
}

/** A C-CDA narrative block (<text>) as lines: rows and paragraphs on their own line, cells split by " | ". */
function narrative(el) {
  const out = [];
  const walk = (n) => {
    if (n.nodeType === 3) { out.push(n.nodeValue); return; }
    if (n.nodeType !== 1) return;
    const name = n.localName;
    if (name === 'br') { out.push('\n'); return; }
    if (name === 'td' || name === 'th') out.push(' | ');
    for (const c of n.childNodes) walk(c);
    if (['paragraph', 'tr', 'item', 'caption', 'list', 'table', 'thead', 'tbody'].includes(name)) out.push('\n');
  };
  walk(el);
  return clean(out.join('').split('\n').map((l) => l.replace(/^\s*\|\s*/, '').trim()).join('\n'));
}

function readCcdaText(text, parse) {
  const doc = parse(text);
  const root = doc?.documentElement;
  if (!root || root.localName !== 'ClinicalDocument') return null;
  const title = clean(kid(root, 'title')?.textContent) || 'A clinical document';
  const enc = kid(kid(root, 'componentOf'), 'encompassingEncounter');
  const t = kid(enc, 'effectiveTime');
  const when = dayIn(kid(t, 'low')?.getAttribute('value') || t?.getAttribute('value') || '') || dayIn(kid(root, 'effectiveTime')?.getAttribute('value') || '');
  const org = clean(kid(kid(kid(enc, 'location'), 'healthCareFacility'), 'serviceProviderOrganization')?.textContent)
    || clean(kid(kid(kid(kid(root, 'custodian'), 'assignedCustodian'), 'representedCustodianOrganization'), 'name')?.textContent);
  const sections = [];
  const walk = (el, depth) => {
    for (const comp of kids(el, 'component')) {
      const sec = kid(comp, 'section');
      if (!sec) continue;
      const head = clean(kid(sec, 'title')?.textContent) || clean(kid(sec, 'code')?.getAttribute('displayName')) || 'A part with no title';
      const body = kid(sec, 'text') ? narrative(kid(sec, 'text')) : '';
      if (body) sections.push({ title: head, text: body, depth });
      walk(sec, depth + 1);
    }
  };
  walk(kid(kid(root, 'component'), 'structuredBody'), 0);
  return { kind: 'portal document', title, when, where: org.slice(0, 120), sections };
}

const HEADING_CAPS = /^[A-Z][A-Z0-9 /&,()'.-]{2,60}:?$/;
const HEADING_COLON = /^[A-Z][A-Za-z0-9 /&,()'-]{2,50}:$/;
// A page break (a form feed, as pdftotext and web/tools/pdf_text_copies.py write them) moves to the next page; each part
// says the page it starts on, so the original PDF can be opened there. Text with no page breaks has no pages.
function textParts(text) {
  const all = String(text || '').replace(/\r\n?/g, '\n');
  const paged = all.includes('\f');
  const lines = all.split('\n');
  const md = lines.some((l) => /^#{1,6}\s+\S/.test(l));
  const parts = [];
  let page = 1;
  let cur = { title: 'The start', text: [], page };
  for (const raw of lines) {
    const breaks = raw.split('\f').length - 1;
    const l = breaks ? raw.replace(/\f/g, '') : raw;
    if (breaks) { page += breaks; if (!cur.text.join('').trim()) cur.page = page; if (!l.trim()) continue; }
    const s = l.trim();
    const mdHead = md && /^#{1,6}\s+(\S.*)$/.exec(s);
    const isHead = mdHead || (!md && s.length >= 3 && (HEADING_CAPS.test(s) && /[A-Z]{3}/.test(s) || HEADING_COLON.test(s)));
    if (isHead) {
      if (cur.text.join('').trim()) parts.push(cur);
      cur = { title: clean(mdHead ? mdHead[1] : s.replace(/:$/, '')), text: [], page };
    } else cur.text.push(l);
  }
  if (cur.text.join('').trim()) parts.push(cur);
  return parts.map((p) => ({ title: p.title, text: clean(p.text.join('\n')), depth: 0, ...(paged ? { page: p.page } : {}) }));
}

function htmlParts(text, parse) {
  const doc = parse(text, 'text/html');
  const body = doc?.body;
  if (!body) return textParts(text);
  const parts = [];
  let cur = { title: clean(doc.title) || 'The start', text: [] };
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 1 && /^h[1-3]$/i.test(c.localName)) {
        if (cur.text.join('').trim()) parts.push(cur);
        cur = { title: clean(c.textContent) || 'A part', text: [] };
      } else if (c.nodeType === 1 && /^(script|style)$/i.test(c.localName)) { /* not text */ }
      else if (c.nodeType === 1) { walk(c); if (/^(p|div|tr|li|br|table|section)$/i.test(c.localName)) cur.text.push('\n'); }
      else if (c.nodeType === 3) cur.text.push(c.nodeValue);
    }
  };
  walk(body);
  if (cur.text.join('').trim()) parts.push(cur);
  return parts.map((p) => ({ title: p.title, text: clean(p.text.join(' ')), depth: 0 }));
}

/**
 * One document's text in parts. `name` is its path ('IHE_XDM/x/DOC0001.XML'); `parse(text, type)` a DOMParser's.
 * -> { ok, kind, title, when, where, sections: [{ title, text, depth }] }. PURE.
 */
export function readDocText(name, text, { parse = null } = {}) {
  const file = String(name || '').split('/').pop();
  const base = file.replace(/\.[^.]+$/, '');
  try {
    if (/\.xml$/i.test(file)) {
      if (!parse) return { ok: false };
      const d = readCcdaText(text, (t) => parse(t, 'application/xml'));
      return d && d.sections.length ? { ok: true, ...d } : { ok: false };
    }
    if (/\.html?$/i.test(file)) {
      const sections = parse ? htmlParts(text, parse) : textParts(text);
      return sections.length ? { ok: true, kind: 'page', title: base, when: dayIn(file) || dayIn(String(text).slice(0, 2000)), where: '', sections } : { ok: false };
    }
    const sections = textParts(text);
    return sections.length ? { ok: true, kind: 'text', title: base, when: dayIn(file) || dayIn(String(text).slice(0, 2000)), where: '', sections } : { ok: false };
  } catch { return { ok: false }; }
}

/** Where `q` (the whole phrase, any capitals) is in `text`: the start of each place. PURE. */
export function placesOf(text, q) {
  const t = String(text || '').toLowerCase(), w = String(q || '').trim().toLowerCase();
  if (!w) return [];
  const out = [];
  for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + w.length)) out.push(i);
  return out;
}

/** A few words either side of a place, for the list. PURE. */
export function snippetAt(text, at, len, room = 60) {
  const s = Math.max(0, at - room), e = Math.min(text.length, at + len + room);
  return `${s > 0 ? '…' : ''}${text.slice(s, e).replace(/\s+/g, ' ')}${e < text.length ? '…' : ''}`;
}

/**
 * Every document `q` is in, newest first: [{ doc, count, parts: [{ index, title, count, background, snippet }] }].
 * `from`/`to` (days) keep documents dated inside them; an undated one is always kept (its date is unknown, not wrong). PURE.
 */
export function searchDocs(docs, q, { from = '', to = '' } = {}) {
  const w = String(q || '').trim();
  if (!w) return [];
  const out = [];
  for (const doc of docs || []) {
    if (doc.when && ((from && doc.when < from) || (to && doc.when > to))) continue;
    const parts = [];
    doc.sections.forEach((s, index) => {
      const at = placesOf(s.text, w);
      const inTitle = placesOf(s.title, w).length;
      if (!at.length && !inTitle) return;
      parts.push({ index, title: s.title, count: at.length + inTitle, background: BACKGROUND_WORDS.test(s.title),
        snippet: at.length ? snippetAt(s.text, at[0], w.length) : s.title });
    });
    if (parts.length) out.push({ doc, count: parts.reduce((n, p) => n + p.count, 0), parts });
  }
  return out.sort((a, b) => (b.doc.when || '').localeCompare(a.doc.when || '') || b.count - a.count);
}

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Text as HTML with every place of `q` in a <mark data-hit>. PURE. */
export function markedHTML(text, q) {
  const t = String(text || ''), at = placesOf(t, q), n = String(q || '').trim().length;
  if (!at.length) return escHtml(t);
  let html = '', last = 0;
  for (const i of at) { html += `${escHtml(t.slice(last, i))}<mark data-hit>${escHtml(t.slice(i, i + n))}</mark>`; last = i + n; }
  return html + escHtml(t.slice(last));
}
