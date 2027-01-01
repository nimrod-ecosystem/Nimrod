// ccda.js -- READING A PATIENT-PORTAL DOWNLOAD: C-CDA documents, as in an IHE XDM folder (2026-12-15; note JR item 2).
//
// What a person gets when they press "Download" in a patient portal: a folder (IHE_XDM/<name>/) of
// XML files, DOC0001.XML and so on, each one HL7 C-CDA document, usually a "Summarization of Episode Note" per visit. The
// sections inside are coded the same everywhere (LOINC): Results 30954-2, Vital signs 8716-3, Encounters 46240-8,
// Problems 11450-4, Medications 10160-0. This file turns ONE document's text into one plain shape. PURE: it is handed a
// DOMParser (the browser's), reads no file, keeps nothing and sends nothing; health_import.js reads the folder.
//
// WHAT IT KEEPS, argued: what the health folder already shows (numbers over time: health_results.js) and what a timeline
// needs (a date and a few words: visits, problems, medicines). The rest (insurance, care team, notes' full text) is left
// in the download, where it stays readable; a second copy of everything would be a second thing to keep in step.

export const HL7 = 'urn:hl7-org:v3';
const XSI = 'http://www.w3.org/2001/XMLSchema-instance';
const LOINC = '2.16.840.1.113883.6.1';
// Medicines are in two sections: Medications 10160-0 and Hospital discharge medications 10183-2 (row 2.637: the import
// read only the first). Medications administered (29549-3) are doses given during a visit,
// not spans: they are read apart, as `given` (row 2.870, 2027-01-01).
export const SECTION = Object.freeze({ results: '30954-2', vitals: '8716-3', encounters: '46240-8', problems: '11450-4', meds: '10160-0', dischargeMeds: '10183-2', given: '29549-3' });
// Kinds of value read as a number (the results file needs one); the rest are kept as words on the timeline.
const NUMERIC = new Set(['PQ', 'REAL', 'INT']);

const kids = (el, name) => (el ? [...el.children].filter((c) => c.localName === name) : []);
const kid = (el, name) => kids(el, name)[0] || null;
const path = (el, ...names) => names.reduce((e, n) => kid(e, n), el);
const all = (el, name) => (el ? [...el.getElementsByTagNameNS(HL7, name)] : []);
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/**
 * An HL7 timestamp's day, as the clock of the person reading it shows it: "20261112035900+0000" (UTC) is 11 November
 * for somebody in New York, because it was 10:59 PM there. A stamp with no time, or a time with no zone, is the day it
 * says. Anything shorter than a day -> ''.
 * WHY THE READER'S CLOCK (2026-12-16; the exact check of the portal import found it): portals write every time in UTC and
 * show it in local time, so taking the first eight digits put every evening reading on the next day. The portal's own
 * zone is not in the entries; the reader's clock is the same as the portal's for anybody living where the hospital is,
 * which is nearly everybody. Not a setting yet: no household has asked to read another zone's records in that zone.
 */
export function dayOf(v) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:(\d{2})(\d{2})?(\d{2})?(?:\.\d+)?)?(?:([+-])(\d{2})(\d{2})?)?/.exec(String(v || ''));
  if (!m) return '';
  const [, y, mo, d, h, mi, s, sign, oh, om] = m;
  if (h == null || !sign) return `${y}-${mo}-${d}`;
  const off = (sign === '-' ? -1 : 1) * (Number(oh) * 60 + Number(om || 0));
  const t = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi || 0), Number(s || 0)) - off * 60000);
  if (Number.isNaN(t.getTime())) return `${y}-${mo}-${d}`;
  const pad = (n) => String(n).padStart(2, '0');
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}
/** The date an element carries: effectiveTime's value, else its low, else its high. */
function whenOf(el) {
  const t = kid(el, 'effectiveTime');
  if (!t) return '';
  return dayOf(t.getAttribute('value')) || dayOf(kid(t, 'low')?.getAttribute('value')) || dayOf(kid(t, 'high')?.getAttribute('value'));
}
/**
 * A code's words: its own text (without the reference inside), else displayName, else a translation's, else (given the
 * document's `ids`) the words of the table cell its reference points to.
 * WHY THE LAST ONE (row 2.637, 2026-12-17): a portal writes most medicines as a code with no name at all, only
 * <originalText><reference value="#med12"/></originalText>, the name being in the section's displayed table. Skipping
 * those dropped nearly every medicine in a real download. It comes last so that no name the reader already gave
 * anything changes.
 */
function nameOf(code, ids = null) {
  if (!code) return '';
  const ot = kid(code, 'originalText');
  if (ot) {
    const words = clean([...ot.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(' '));
    if (words) return words;
  }
  const named = clean(code.getAttribute('displayName')) || clean(kids(code, 'translation').map((t) => t.getAttribute('displayName')).find(Boolean));
  if (named || !ids || !ot) return named;
  const ref = String(kid(ot, 'reference')?.getAttribute('value') || '');
  return ref.startsWith('#') ? wordsIn(ids.get(ref.slice(1))) : '';
}
/** An element's words, a space between its pieces (<content>Name</content><content>5 mg</content> -> "Name 5 mg"). */
function wordsIn(el) {
  if (!el) return '';
  const parts = [];
  const walk = (n) => { for (const c of n.childNodes) { if (c.nodeType === 3) parts.push(c.nodeValue); else if (c.nodeType === 1) walk(c); } };
  walk(el);
  return clean(parts.join(' '));
}
/** The document's displayed elements by their ID (what a reference's "#id" names). */
function idsOf(root) {
  const out = new Map();
  for (const el of root.getElementsByTagName('*')) { const id = el.getAttribute('ID'); if (id && !out.has(id)) out.set(id, el); }
  return out;
}
const loincOf = (code) => (code && code.getAttribute('codeSystem') === LOINC ? code.getAttribute('code') || '' : '');
const typeOf = (v) => String(v?.getAttributeNS(XSI, 'type') || v?.getAttribute('xsi:type') || '').replace(/^.*:/, '');
const num = (s) => { const n = Number(String(s ?? '').trim()); return s != null && String(s).trim() !== '' && Number.isFinite(n) ? n : null; };

/** One observation's value: { value (number or null), text, unit, type }. */
function valueOf(obs) {
  const v = kid(obs, 'value');
  if (!v) return null;
  const type = typeOf(v);
  if (NUMERIC.has(type)) return { type, value: num(v.getAttribute('value')), text: clean(v.getAttribute('value')), unit: clean(v.getAttribute('unit')) };
  if (type === 'IVL_PQ' || type === 'IVL_REAL') {
    const lo = kid(v, 'low')?.getAttribute('value'); const hi = kid(v, 'high')?.getAttribute('value');
    return { type, value: null, text: [lo, hi].filter(Boolean).join(' - '), unit: clean(kid(v, 'low')?.getAttribute('unit') || kid(v, 'high')?.getAttribute('unit')) };
  }
  if (type === 'CD' || type === 'CE' || type === 'CO') return { type, value: null, text: nameOf(v) || clean(v.getAttribute('code')), unit: '' };
  if (type === 'ST') return { type, value: null, text: clean(v.textContent), unit: '' };
  return { type, value: null, text: '', unit: '' };   // ED (a report) and the rest: in the download, not here
}
/** The normal range: { low, high } as numbers where given (an IVL_PQ, else "30 - 100" in its text). */
function rangeOf(obs) {
  const r = path(obs, 'referenceRange', 'observationRange');
  if (!r) return { low: null, high: null };
  const v = kid(r, 'value');
  let low = num(kid(v, 'low')?.getAttribute('value')), high = num(kid(v, 'high')?.getAttribute('value'));
  if (low == null && high == null) {
    const m = /(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)/.exec(clean(kid(r, 'text')?.textContent));
    if (m) { low = num(m[1]); high = num(m[2]); }
  }
  return { low, high };
}
const flagOf = (obs) => clean(kid(obs, 'interpretationCode')?.getAttribute('code'));

function sectionsOf(doc) {
  const out = {};
  for (const sec of all(doc, 'section')) {
    const code = kid(sec, 'code')?.getAttribute('code');
    for (const [k, c] of Object.entries(SECTION)) if (code === c) (out[k] ||= []).push(sec);
  }
  return out;
}

/** Results and vital signs: each observation with a value, its panel's name and date where it has none of its own. */
function measuresIn(sections) {
  const out = [];
  for (const sec of sections || []) {
    for (const obs of all(sec, 'observation')) {
      const v = valueOf(obs);
      if (!v || (v.value == null && !v.text)) continue;
      const org = obs.parentElement?.parentElement?.localName === 'organizer' ? obs.parentElement.parentElement : null;
      const code = kid(obs, 'code');
      const date = whenOf(obs) || whenOf(org);
      if (!date) continue;
      out.push({ date, test: nameOf(code), loinc: loincOf(code), panel: org ? nameOf(kid(org, 'code')) : '', ...v, ...rangeOf(obs), flag: flagOf(obs) });
    }
  }
  return out.filter((r) => r.test);
}

function encountersIn(sections) {
  const out = [];
  for (const sec of sections || []) {
    for (const enc of all(sec, 'encounter')) {
      const date = whenOf(enc);
      if (!date) continue;
      const where = clean(all(enc, 'playingEntity').map((p) => kid(p, 'name')?.textContent).find((x) => clean(x)) || '');
      const reasons = all(enc, 'observation').map((o) => nameOf(kid(o, 'value'))).filter(Boolean);
      out.push({ date, title: nameOf(kid(enc, 'code')) || 'Visit', where, detail: [...new Set(reasons)].slice(0, 3).join('; ') });
    }
  }
  return out;
}

function problemsIn(sections) {
  const out = [];
  for (const sec of sections || []) {
    for (const obs of all(sec, 'observation')) {
      if (kid(obs, 'code')?.getAttribute('code') === '33999-4') continue;   // the status observation inside a problem
      const name = nameOf(kid(obs, 'value'));
      if (!name) continue;
      out.push({ date: whenOf(obs) || whenOf(obs.parentElement?.parentElement), title: name });
    }
  }
  return out;
}

/** How much at a time and how often, as the entry says it: { dose, doseUnit, often }. Nothing worked out: a dose with no
 *  unit, or a unit that is a form ("{tbl}"), is said as it is. `often` only for a whole number of times a day. PURE. */
function doseIn(sa) {
  const q = kid(sa, 'doseQuantity');
  const dose = num(q?.getAttribute('value'));
  const unit = clean(q?.getAttribute('unit')).replace(/[{}[\]]/g, '');
  const p = kids(sa, 'effectiveTime').map((e) => kid(e, 'period')).find(Boolean);
  const every = num(p?.getAttribute('value')), in24 = { h: 24, d: 1 }[p?.getAttribute('unit')];
  const times = every > 0 && in24 ? in24 / every : 0;
  const whole = Math.round(times);
  const often = whole >= 1 && Math.abs(times - whole) < 0.02 ? (whole === 1 ? 'once a day' : `${whole} times a day`) : '';
  return { dose, doseUnit: dose == null ? '' : ({ U: 'units', tbl: 'tablets', drp: 'drops' }[unit] || unit), often };
}

function medsIn(sections, ids) {
  const out = [];
  for (const sec of sections || []) {
    for (const sa of all(sec, 'substanceAdministration')) {
      const name = nameOf(path(sa, 'consumable', 'manufacturedProduct', 'manufacturedMaterial', 'code'), ids)
        || clean(path(sa, 'consumable', 'manufacturedProduct', 'manufacturedMaterial', 'name')?.textContent);
      if (!name) continue;
      const t = kids(sa, 'effectiveTime').find((e) => kid(e, 'low') || kid(e, 'high'));
      out.push({ date: dayOf(kid(t, 'low')?.getAttribute('value')), until: dayOf(kid(t, 'high')?.getAttribute('value')), title: name, ...doseIn(sa) });
    }
  }
  return out;
}

/**
 * One C-CDA document's text -> { ok, title, date, results, vitals, encounters, problems, meds, why }.
 * `parse(text)` -> a Document (the browser's `new DOMParser().parseFromString(text, 'application/xml')`).
 * Not a C-CDA document (another XML file, a style sheet): ok false with the reason, nothing thrown.
 */
export function readCcda(text, { parse }) {
  const none = { ok: false, title: '', date: '', results: [], vitals: [], encounters: [], problems: [], meds: [], given: [] };
  let doc;
  try { doc = parse(String(text ?? '')); } catch (err) { return { ...none, why: `not readable: ${String(err?.message || err)}` }; }
  const root = doc?.documentElement;
  if (!root || root.localName !== 'ClinicalDocument' || root.namespaceURI !== HL7) return { ...none, why: 'not a C-CDA document' };
  const s = sectionsOf(root);
  const ids = idsOf(root);
  return {
    ok: true,
    title: clean(kid(root, 'title')?.textContent) || nameOf(kid(root, 'code')),
    date: whenOf(root) || dayOf(kid(root, 'effectiveTime')?.getAttribute('value')),
    results: measuresIn(s.results), vitals: measuresIn(s.vitals), encounters: encountersIn(s.encounters),
    problems: problemsIn(s.problems), meds: medsIn([...(s.meds || []), ...(s.dischargeMeds || [])], ids), given: medsIn(s.given, ids), why: '',
  };
}
