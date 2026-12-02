// health_brief.js -- THE PATIENT BRIEF: ONE RECORD, READ AND WRITTEN AS A FILE (2026-12-02; notes GA and GG, rows 2.262 to 2.266
// and 2.276). First piece of the build order both proposals put first: the record itself. Pure functions: no DOM, no network,
// no storage. Nothing here reads or sends a person's details anywhere; where the file lives is the caller's (a later piece:
// `Data/Health/brief.md` in the person's OWN Nimrod folder, never the site's server, never this repository).
//
// WHAT IT IS. Mike, 2026-11-13: "a hard copy ... Answers to all the questions they'd have on our way in the door", "A blank doc you
// fill out ahead of time to bring to the ER with you". Row 2.276 (Mike's yes, 2026-11-20): its shape is the five sections of Peter
// Yang's patient-brief skill (MIT, github.com/petergyang/fuck-cancer): Patient information, What to do next, What we know, Medical
// terms, Care log (newest first). One record feeds the Go doc, the 911 card, the shareable page and the dashboards: every one of
// those is a VIEW of this file, never a second copy (the skill's own rule, "Never create a second tracker").
//
// DECISIONS TAKEN AS THE PROPOSALS SUGGESTED (Mike's list 2026-11-13 and 2026-11-20, unanswered; "when Mike is away, take the
// best guess and say so"): one Markdown file is THE record (GG decision 1), importance is three words (GG 2), insurance and ID
// numbers are left off the printed Go doc unless chosen (GA 4). Each is one constant or one option below.
//
// THE FORMAT, so a person, a family already using the skill, or a medical Claude can write it by hand:
//   ## What to do next
//   1. **Ask about the new medicine:** why the dose changed {importance: high; ask: the specialist; by: 2026-12-01}
//      1. Is the new dose for good?
// A section is a heading; an item is a numbered (or bulleted) line with an optional bold stem; its fields go in a trailing
// `{key: value; ...}` block, never after " - " (prose uses dashes: the gate's change 5). Indented lines under an item are its
// own (its questions, a continuation). Fields: importance (high | normal | low), ask (who to ask), needs (resources), by (a
// deadline, YYYY-MM-DD), status (pending | done), added (YYYY-MM-DD). Any missing field is fine: its default is SHOWN, never
// written (an imported brief has none).
//
// ROUND TRIP (the gate's change 5): a file read and written back is the same bytes, line endings and all, unless an item was
// edited, and then only that item's lines change. Anything this file does not understand (a family's own section, a nested
// list, prose, Google's escapes) is kept verbatim where it was. A Google Docs brief with tabs: only a "Log" tab maps to the
// Care log; any other is its own section.
//
// CURRENT AND HISTORY ARE NEVER MOVED BY THE MACHINE (the gate's change 6): nothing here moves a What we know line to the Care
// log. That is a person's press, later.
// TWO WRITERS (the gate's change 4): `saveDecision` compares a hash of the text that was read with the file on disk now; on a
// difference the caller writes `conflictName()` beside it and never overwrites.

/** The five sections, in the skill's order. `aka`: other titles that mean the same (a Google Docs tab called Log). */
export const SECTIONS = Object.freeze([
  Object.freeze({ key: 'info', title: 'Patient information', aka: Object.freeze([]) }),
  Object.freeze({ key: 'next', title: 'What to do next', aka: Object.freeze([]) }),
  Object.freeze({ key: 'know', title: 'What we know', aka: Object.freeze([]) }),
  Object.freeze({ key: 'terms', title: 'Medical terms', aka: Object.freeze([]) }),
  Object.freeze({ key: 'log', title: 'Care log', aka: Object.freeze(['log']) }),
]);
export const SECTION_KEYS = Object.freeze(SECTIONS.map((s) => s.key));

/** Importance, as three words (GG decision 2, suggested), and the defaults shown for a field nobody wrote. */
export const IMPORTANCE = Object.freeze(['high', 'normal', 'low']);
export const STATUS = Object.freeze(['pending', 'done']);
export const FIELD_ORDER = Object.freeze(['importance', 'ask', 'needs', 'by', 'status', 'added']);
export const FIELD_DEFAULTS = Object.freeze({ importance: 'normal', status: 'pending' });
/** How many items the short view shows: a setting's default, not a cap (GG 2; the gate's default 9 argues 3). */
export const SHORT_DEFAULT = 3;

/** The credit, on the brief's own page and in an exported file; NOT on the printed Go doc or the 911 card (the gate's change 8). */
export const BRIEF_CREDIT = Object.freeze({ text: 'Shape: patient brief by Peter Yang (MIT)', href: 'https://github.com/petergyang/fuck-cancer' });

/**
 * The Go doc's stems (GA 1's fields, as stems inside Patient information, so the skill's shape holds). Our own words; the AAP/ACEP
 * Emergency Information Form and Vial of Life only informed which questions an emergency room asks (no reuse grant found for
 * either). A blank brief starts with these, empty, to fill in.
 */
export const GO_DOC_STEMS = Object.freeze([
  'Name', 'Date of birth', 'Address', 'How they communicate', 'What is normal for them', 'Conditions', 'Medications and doses',
  'Allergies', 'Devices', 'Doctors', 'Preferred hospital', 'Contacts', 'Advance directive',
]);
/** Stems left off the printed Go doc unless chosen (GA decision 4, suggested): numbers somebody could misuse if a page is lost. */
export const ID_STEM = /\b(insurance|member|policy|medicare|medicaid|social security|ssn|passport|driver'?s? licen[cs]e|id number|identification)\b/i;

const HEADING = /^(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/;
const ITEM = /^(\d{1,4}[.)]|[-*+])[ \t]+(.*)$/;
const FIELDS = /[ \t]*\{([^{}]*)\}[ \t]*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The text as lines, each with its own ending, so joining them gives the same bytes back. PURE. */
function linesOf(text) {
  const s = String(text ?? '');
  const out = s.match(/[^\r\n]*(?:\r\n|\n|\r)|[^\r\n]+$/g) || [];
  return out;
}
const body = (raw) => raw.replace(/(?:\r\n|\n|\r)$/, '');
const ending = (raw) => (raw.match(/(?:\r\n|\n|\r)$/) || [''])[0];
const indented = (line) => /^[ \t]+\S/.test(line);

/** Which of the five a heading is, or null (a family's own section, kept as it is). PURE. */
export function sectionKey(title) {
  const t = String(title || '').replace(/[*_`]/g, '').replace(/[:.\s]+$/, '').trim().toLowerCase();
  for (const s of SECTIONS) if (t === s.title.toLowerCase() || s.aka.includes(t)) return s.key;
  return null;
}

/** `key: value; key: value` -> an ordered list of [key, value], or null when it is not a fields block (prose in braces). */
function parseFields(inner) {
  const parts = String(inner).split(';').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  const out = [];
  for (const p of parts) {
    const m = p.match(/^([a-z][a-z ]{0,30}?)\s*:\s*(.*)$/i);
    if (!m) return null;
    out.push([m[1].trim().toLowerCase(), m[2].trim()]);
  }
  return out;
}

/** One item's first line (without its marker) -> { stem, text, fields: [[k, v]] }. PURE. */
function parseItemLine(rest) {
  let s = String(rest);
  let fields = [];
  const fm = s.match(FIELDS);
  if (fm) {
    const f = parseFields(fm[1]);
    if (f) { fields = f; s = s.slice(0, fm.index); }
  }
  let stem = '';
  const sm = s.match(/^\*\*(.+?)\*\*[ \t]*:?[ \t]*(.*)$/);
  if (sm) { stem = sm[1].replace(/[ \t]*:[ \t]*$/, '').trim(); s = sm[2]; }
  return { stem, text: s.trim(), fields };
}

/**
 * Read a brief. -> { blocks, eol } where blocks are, in file order:
 *   { kind: 'head', raw }                                   anything before the first heading
 *   { kind: 'heading', raw, level, title, key }             a section starts
 *   { kind: 'item', raw, section, marker, stem, text, fields, subs: [raw lines], edited: false }
 *   { kind: 'other', raw, section }                         a blank line, prose, anything else
 * `section` is the index of the heading block the line sits under (-1 before any). PURE.
 */
export function parseBrief(text) {
  const lines = linesOf(text);
  const crlf = lines.filter((l) => l.endsWith('\r\n')).length;
  const eol = crlf > lines.length / 2 ? '\r\n' : '\n';
  const blocks = [];
  let section = -1;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = body(raw);
    const h = line.match(HEADING);
    if (h) {
      blocks.push({ kind: 'heading', raw, level: h[1].length, title: h[2], key: sectionKey(h[2]) });
      section = blocks.length - 1;
      continue;
    }
    if (section < 0) { blocks.push({ kind: 'head', raw }); continue; }
    const it = line.match(ITEM);
    if (it) {
      const subs = [];
      while (i + 1 < lines.length && indented(body(lines[i + 1]))) subs.push(lines[++i]);
      blocks.push({ kind: 'item', raw: raw + subs.join(''), section, marker: it[1], ...parseItemLine(it[2]), subs,
        firstEnding: ending(raw), edited: false });
      continue;
    }
    blocks.push({ kind: 'other', raw, section });
  }
  return { blocks, eol };
}

/** The file's text again: the same bytes for anything not edited. PURE. */
export function serializeBrief(doc) {
  return (doc?.blocks || []).map((b) => (b.kind === 'item' && b.edited ? itemRaw(b, doc.eol) : b.raw)).join('');
}

/** An item's questions: the numbered or bulleted lines indented under it. PURE. */
export function questionsOf(item) {
  return (item?.subs || []).map((l) => body(l).trim().match(ITEM)).filter(Boolean).map((m) => m[2].trim());
}

/** An item as people see it: every field with its default shown (never written). PURE. */
export function itemView(item) {
  const f = Object.fromEntries((item?.fields || []).map(([k, v]) => [k, v]));
  const importance = IMPORTANCE.includes(String(f.importance).toLowerCase()) ? String(f.importance).toLowerCase() : FIELD_DEFAULTS.importance;
  const status = STATUS.includes(String(f.status).toLowerCase()) ? String(f.status).toLowerCase() : FIELD_DEFAULTS.status;
  return { stem: item?.stem || '', text: item?.text || '', importance, ask: f.ask || '', needs: f.needs || '',
    by: DATE.test(f.by || '') ? f.by : '', status, added: DATE.test(f.added || '') ? f.added : '', questions: questionsOf(item) };
}

/** The items of one of the five sections (every heading with that key, in file order). PURE. */
export function itemsOf(doc, key) {
  const heads = new Set((doc?.blocks || []).map((b, i) => (b.kind === 'heading' && b.key === key ? i : -1)).filter((i) => i >= 0));
  return (doc?.blocks || []).filter((b) => b.kind === 'item' && heads.has(b.section));
}

/** The sections a family added that are not one of the five: kept, listed by title, never dropped. PURE. */
export function otherSections(doc) {
  const heads = (doc?.blocks || []).filter((b) => b.kind === 'heading');
  // A heading above the level the five use is the file's title ("# Sam's brief"), not a section.
  const lv = Math.min(...heads.filter((b) => b.key).map((b) => b.level), 6);
  return heads.filter((b) => !b.key && b.level >= lv).map((b) => b.title);
}

const RANK = { high: 0, normal: 1, low: 2 };
/**
 * Sorted for a person (the gate's default 9, argued there): importance first, then the deadline, dated before undated (a dated
 * thing is likelier to be missed); file order breaks ties; done after everything. PURE; returns a new list.
 */
export function sortItems(items) {
  return (items || []).map((it, i) => ({ it, i, v: itemView(it) })).sort((a, b) => {
    if ((a.v.status === 'done') !== (b.v.status === 'done')) return a.v.status === 'done' ? 1 : -1;
    if (RANK[a.v.importance] !== RANK[b.v.importance]) return RANK[a.v.importance] - RANK[b.v.importance];
    if (!!a.v.by !== !!b.v.by) return a.v.by ? -1 : 1;
    if (a.v.by && b.v.by && a.v.by !== b.v.by) return a.v.by < b.v.by ? -1 : 1;
    return a.i - b.i;
  }).map((x) => x.it);
}

/** The short view: the top `n` not done (a setting, SHORT_DEFAULT; "Show all" is the whole sorted list). PURE. */
export function shortView(doc, key = 'next', n = SHORT_DEFAULT) {
  const k = Number.isFinite(Number(n)) && Number(n) >= 0 ? Math.floor(Number(n)) : SHORT_DEFAULT;
  return sortItems(itemsOf(doc, key)).filter((it) => itemView(it).status !== 'done').slice(0, k);
}

// ---- writing ----------------------------------------------------------------------------------------------------------------
// A value never holds what would end its block or its line: braces and semicolons are the block's own marks.
const cleanValue = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').replace(/[{}]/g, '').replace(/;/g, ',').trim();
// Words that end in a brace pair would read back as fields: the pair becomes round brackets.
const cleanText = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').replace(/\{([^{}]*)\}\s*$/, '($1)').trim();
const cleanStem = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').replace(/\*\*/g, '').replace(/[ \t]*:[ \t]*$/, '').trim();

function fieldsText(fields) {
  const list = (fields || []).filter(([, v]) => String(v ?? '').trim() !== '');
  if (!list.length) return '';
  const known = FIELD_ORDER.flatMap((k) => list.filter(([kk]) => kk === k));
  const rest = list.filter(([k]) => !FIELD_ORDER.includes(k));
  return ` {${[...known, ...rest].map(([k, v]) => `${k}: ${cleanValue(v)}`).join('; ')}}`;
}

function itemRaw(b, eol) {
  const stem = b.stem ? `**${b.stem}:**${b.text ? ' ' : ''}` : '';
  const first = `${b.marker} ${stem}${b.text}${fieldsText(b.fields)}`.replace(/[ \t]+$/, '');
  // Its first line keeps the ending it had (none only at the very end of a file with no questions under it).
  const end = b.firstEnding || (b.subs.length ? eol : '');
  return first + end + b.subs.join('');
}

/**
 * Change one item: any of stem, text, the fields by name (a value '' removes the field: its default shows again), or questions
 * (a list of strings, written as the item's indented numbered lines). Only that item's lines change. Returns the doc.
 */
export function setItem(doc, item, patch = {}) {
  if (!doc || !item || item.kind !== 'item') return doc;
  if ('stem' in patch) item.stem = cleanStem(patch.stem);
  if ('text' in patch) item.text = cleanText(patch.text);
  const map = new Map(item.fields);
  for (const k of FIELD_ORDER) {
    if (!(k in patch)) continue;
    const v = cleanValue(patch[k]);
    if (v === '') map.delete(k); else map.set(k, v);
  }
  item.fields = [...map.entries()];
  if (Array.isArray(patch.questions)) {
    const qs = patch.questions.map((q) => cleanText(q)).filter(Boolean);
    // The last one keeps the ending the item's last line had (none at the very end of a file).
    const tail = item.subs.length ? ending(item.subs[item.subs.length - 1]) : item.firstEnding;
    item.subs = qs.map((q, i) => `   ${i + 1}. ${q}${i < qs.length - 1 ? doc.eol : (tail || '')}`);
    if (item.subs.length && !item.firstEnding) item.firstEnding = doc.eol;
  }
  item.edited = true;
  return doc;
}

/** The heading block index for a section, adding the heading where the five belong when the file has none. Returns the index. */
function sectionAt(doc, key) {
  const at = doc.blocks.findIndex((b) => b.kind === 'heading' && b.key === key);
  if (at >= 0) return at;
  const s = SECTIONS.find((x) => x.key === key);
  // Where it goes: right after the nearest earlier one of the five (before whatever heading follows it); with none earlier,
  // before the first later one; with neither, at the end.
  const order = SECTION_KEYS.indexOf(key);
  const isFive = (b, test) => b.kind === 'heading' && b.key && test(SECTION_KEYS.indexOf(b.key));
  let insert = doc.blocks.length;
  let prev = -1;
  doc.blocks.forEach((b, i) => { if (isFive(b, (o) => o < order)) prev = i; });
  if (prev >= 0) {
    const nextHead = doc.blocks.findIndex((b, i) => i > prev && b.kind === 'heading');
    if (nextHead >= 0) insert = nextHead;
  } else {
    const later = doc.blocks.findIndex((b) => isFive(b, (o) => o > order));
    if (later >= 0) insert = later;
  }
  // The level the five already use in this file (a title line above them is often one level up), else ##.
  const level = doc.blocks.find((b) => b.kind === 'heading' && b.key)?.level || 2;
  endLine(doc, insert);
  // A blank line under the heading (the item goes after it), and one more before the heading that follows, if any.
  const blank = () => ({ kind: 'other', raw: doc.eol, section: -2 });
  const before = doc.blocks[insert - 1];
  const blocks = [];
  if (before && body(before.raw).trim() !== '') blocks.push(blank());
  blocks.push({ kind: 'heading', raw: `${'#'.repeat(level)} ${s.title}${doc.eol}`, level, title: s.title, key }, blank());
  if (insert < doc.blocks.length) blocks.push(blank());
  doc.blocks.splice(insert, 0, ...blocks);
  renumberSections(doc);
  return insert + blocks.findIndex((b) => b.kind === 'heading');
}

/** The block before `at` must end its line, or a new block would be glued onto it. */
function endLine(doc, at) {
  const prev = doc.blocks[at - 1];
  if (!prev) return;
  const text = prev.kind === 'item' && prev.edited ? itemRaw(prev, doc.eol) : prev.raw;
  if (ending(text)) return;
  if (prev.kind === 'item') {
    prev.edited = true;   // its own words unchanged; only the line now ends
    if (prev.subs.length) prev.subs[prev.subs.length - 1] += doc.eol; else prev.firstEnding = doc.eol;
    return;
  }
  prev.raw += doc.eol;
}

function renumberSections(doc) {
  let section = -1;
  doc.blocks.forEach((b, i) => {
    if (b.kind === 'heading') section = i;
    else if (b.kind !== 'head') b.section = section;
  });
}

/**
 * Add an item to one of the five sections, after its last item (the heading is added, in its place, when the file has none).
 * `data`: { stem, text, importance, ask, needs, by, status, added, questions }. Returns the new item. The doc is changed in place.
 */
export function addItem(doc, key, data = {}) {
  if (!doc || !SECTION_KEYS.includes(key)) return null;
  const head = sectionAt(doc, key);
  let at = head + 1;
  let last = 0;
  let numbered = true;
  for (let i = head + 1; i < doc.blocks.length && doc.blocks[i].kind !== 'heading'; i++) {
    const b = doc.blocks[i];
    if (b.kind === 'item') {
      at = i + 1;
      const n = parseInt(b.marker, 10);
      if (Number.isFinite(n)) last = Math.max(last, n); else numbered = false;
    }
  }
  if (at === head + 1) {
    // No item yet: after the heading and the blank line under it, if there is one.
    if (doc.blocks[at] && doc.blocks[at].kind === 'other' && !body(doc.blocks[at].raw).trim()) at += 1;
  }
  endLine(doc, at);
  const marker = numbered ? `${last + 1}.` : (doc.blocks.slice(head + 1).find((b) => b.kind === 'item')?.marker || '-');
  const item = { kind: 'item', raw: '', section: head, marker, stem: '', text: '', fields: [], subs: [], edited: true, firstEnding: doc.eol };
  doc.blocks.splice(at, 0, item);
  renumberSections(doc);
  setItem(doc, item, data);
  return item;
}

/** A blank brief: the five headings, and the Go doc's questions under Patient information, empty, to fill in. PURE. */
export function blankBrief({ eol = '\n', title = 'Patient brief', stems = GO_DOC_STEMS } = {}) {
  const out = [`# ${title}`, ''];
  for (const s of SECTIONS) {
    out.push(`## ${s.title}`, '');
    if (s.key === 'info') { stems.forEach((st, i) => out.push(`${i + 1}. **${cleanStem(st)}:**`)); out.push(''); }
  }
  return out.join(eol);
}

/**
 * The Go doc's rows: Patient information as { stem, text }, the Go doc's own questions first in their order, the rest after,
 * and ID and insurance numbers left out unless `withIds` (GA decision 4, suggested). Empty answers kept, so a printed blank
 * shows the line to write on. PURE.
 */
export function goDocRows(doc, { withIds = false } = {}) {
  const rows = itemsOf(doc, 'info').map((it) => ({ stem: it.stem, text: it.text }))
    .filter((r) => withIds || !ID_STEM.test(r.stem));
  const pos = (r) => { const i = GO_DOC_STEMS.findIndex((s) => s.toLowerCase() === r.stem.toLowerCase()); return i < 0 ? GO_DOC_STEMS.length : i; };
  return rows.map((r, i) => ({ r, i })).sort((a, b) => pos(a.r) - pos(b.r) || a.i - b.i).map((x) => x.r);
}

// ---- two writers ------------------------------------------------------------------------------------------------------------
/** A short hash of a text (FNV-1a, 32 bits, hex): enough to see the file changed, not a security measure. PURE. */
export function hashText(text) {
  let h = 0x811c9dc5;
  const s = String(text ?? '');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
/** 'write' when the file on disk is still the one that was read, else 'conflict' (write `conflictName()` beside it). PURE. */
export function saveDecision(readHash, diskText) {
  if (diskText == null) return readHash === hashText('') || readHash == null ? 'write' : 'conflict';
  return hashText(diskText) === readHash ? 'write' : 'conflict';
}
/** The file a conflicting save goes to: `brief.conflict-YYYYMMDD-HHMMSS.md`, local time. PURE given `when`. */
export function conflictName(when = new Date()) {
  const d = when instanceof Date ? when : new Date(when);
  const p = (n) => String(n).padStart(2, '0');
  return `brief.conflict-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.md`;
}
/** A synced copy that clashed (Syncthing's `.sync-conflict`) or one of ours: shown as "two versions of the brief", never hidden. */
export const isConflictFile = (name) => /^brief\.(?:conflict-[\d-]+|sync-conflict-[^.]*)\.md$/i.test(String(name || ''))
  || /\.sync-conflict-[^.]*\.md$/i.test(String(name || ''));
/** Where the record lives in a person's Nimrod folder (the gates: one spelling, the capital H; two would be two folders on a Pi). */
export const BRIEF_PATH = Object.freeze(['Data', 'Health', 'brief.md']);
