// data_groups.js -- PLAIN CATEGORIES FOR WHAT TO SHOW: Medications, Blood pressure, Blood work and its usual panels (2026-12-27).
//
// Mike, 2026-12-27, on choosing data by tables and one long list of series: "the way to select everything is a lot to
// parse". He asked to say "medications" and then "blood pressure" and see the two together: so, categories that open like a drop-down, blood work in the panels a patient portal uses, one thing or "show
// all" in each. So this sorts the series the Data manager already reads into those groups, by what they are called.
//
// IT SORTS, IT DOES NOT CHANGE. No file is written, no name is changed: a series keeps its own name wherever it is drawn.
// A name nobody listed is not guessed at: it goes under "Other tests" (in its own panel's name, when the table gives
// one), or under its own table's name when the table is not a table of tests. So everything read is in some group.
//
// IT IS ABOUT NAMES ONLY. Which tests are in a panel is how laboratories sell them, not what a result means; nothing here
// reads a value, compares one, or says two things have to do with each other.
//
// PURE: tables in, groups out.

import { seriesOf } from './data_table.js';

// Words around a test's name that say where it was measured or how, not which test it is. Dropped from both the list below
// and the names read, so "Sodium, serum" and "SODIUM LEVEL" are both sodium. ("total" and "ionized" are NOT here: they
// name different tests.)
const FILLER = new Set(['serum', 'plasma', 'blood', 'level', 'lvl', 'quant', 'quantitative', 'automated', 'auto', 'whole', 'the']);
/** A name as compared: lower case, no punctuation, no filler words, one space between. PURE. */
export function plainName(name) {
  const words = String(name || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9%#]+/g, ' ').trim().split(' ').filter(Boolean);
  const kept = words.filter((w) => !FILLER.has(w));
  return (kept.length ? kept : words).join(' ');
}

// THE TESTS A BLOOD PANEL HOLDS: [id, the name shown, other names it is written as]. The usual American panels.
const T = {
  sodium: ['Sodium', 'na'], potassium: ['Potassium', 'k'], chloride: ['Chloride', 'cl'],
  co2: ['Carbon dioxide (bicarbonate)', 'co2', 'carbon dioxide', 'carbon dioxide total', 'total co2', 'co2 total', 'bicarbonate', 'hco3', 'bicarb'],
  bun: ['BUN (urea nitrogen)', 'bun', 'urea nitrogen', 'urea nitrogen bun', 'bun urea nitrogen'],
  creatinine: ['Creatinine', 'creat', 'creatinine enzymatic'],
  glucose: ['Glucose', 'glucose random', 'glucose fasting', 'glucose poc', 'poc glucose', 'glucose point of care', 'glucose fingerstick', 'poct glucose', 'glucose poct', 'glucose meter'],
  calcium: ['Calcium', 'ca', 'calcium total'], gap: ['Anion gap', 'anion gap calculated'],
  egfr: ['eGFR (kidney filtering estimate)', 'egfr', 'gfr', 'estimated gfr', 'gfr estimated', 'egfr ckd epi', 'egfr creatinine', 'glomerular filtration rate'],
  albumin: ['Albumin'], protein: ['Total protein', 'protein total', 'protein'],
  alp: ['Alkaline phosphatase', 'alp', 'alk phos', 'alkaline phosphatase total'],
  alt: ['ALT', 'alt sgpt', 'sgpt', 'alanine aminotransferase', 'alanine aminotransferase alt', 'alt alanine aminotransferase', 'sgpt alt'],
  ast: ['AST', 'ast sgot', 'sgot', 'aspartate aminotransferase', 'aspartate aminotransferase ast', 'ast aspartate aminotransferase', 'sgot ast'],
  bili: ['Total bilirubin', 'bilirubin total', 'bilirubin', 'bili total', 'tbili'],
  wbc: ['White blood cells', 'wbc', 'white blood cell count', 'white cell count', 'wbc count', 'leukocytes'],
  rbc: ['Red blood cells', 'rbc', 'red blood cell count', 'red cell count', 'rbc count', 'erythrocytes'],
  hgb: ['Hemoglobin', 'hgb', 'hb', 'hemoglobin hgb'], hct: ['Hematocrit', 'hct', 'hematocrit hct'],
  mcv: ['MCV'], mch: ['MCH'], mchc: ['MCHC'], rdw: ['RDW', 'rdw cv', 'rdw sd', 'red cell distribution width'],
  plt: ['Platelets', 'plt', 'platelet count', 'platelet', 'platelets count'], mpv: ['MPV', 'mean platelet volume'],
  neut: ['Neutrophils', 'neutrophils %', '% neutrophils', 'neutrophils absolute', 'absolute neutrophils', 'neutrophil', 'neutrophils #', 'anc', 'absolute neutrophil count'],
  lymph: ['Lymphocytes', 'lymphocytes %', '% lymphocytes', 'lymphocytes absolute', 'absolute lymphocytes', 'lymphocyte', 'lymphocytes #', 'absolute lymphocyte count'],
  mono: ['Monocytes', 'monocytes %', '% monocytes', 'monocytes absolute', 'absolute monocytes', 'monocyte', 'monocytes #', 'absolute monocyte count'],
  eos: ['Eosinophils', 'eosinophils %', '% eosinophils', 'eosinophils absolute', 'absolute eosinophils', 'eosinophil', 'eosinophils #', 'absolute eosinophil count'],
  baso: ['Basophils', 'basophils %', '% basophils', 'basophils absolute', 'absolute basophils', 'basophil', 'basophils #', 'absolute basophil count'],
  chol: ['Total cholesterol', 'cholesterol', 'cholesterol total'], ldl: ['LDL cholesterol', 'ldl', 'ldl calculated', 'ldl cholesterol calculated', 'ldl chol calc'],
  hdl: ['HDL cholesterol', 'hdl'], trig: ['Triglycerides', 'triglyceride'],
  mg: ['Magnesium', 'mg', 'mag'], phos: ['Phosphorus', 'phosphate', 'phos', 'phosphorus inorganic'],
  tsh: ['TSH', 'thyroid stimulating hormone', 'tsh thyroid stimulating hormone'], ft4: ['Free T4', 't4 free', 'thyroxine free', 'free thyroxine'], t3: ['T3', 'free t3', 't3 free', 't3 total', 'total t3'],
  pt: ['PT (clotting time)', 'pt', 'prothrombin time', 'protime'], inr: ['INR', 'pt inr', 'inr pt'], ptt: ['PTT', 'aptt', 'ptt activated', 'activated partial thromboplastin time', 'partial thromboplastin time'],
  a1c: ['Hemoglobin A1c', 'a1c', 'hba1c', 'hgb a1c', 'glycated hemoglobin', 'hemoglobin a1c %'],
  iron: ['Iron', 'iron total'], ferritin: ['Ferritin'], tibc: ['TIBC', 'total iron binding capacity', 'iron binding capacity'],
  b12: ['Vitamin B12', 'b12', 'cobalamin'], folate: ['Folate', 'folic acid'], vitd: ['Vitamin D', 'vitamin d 25 hydroxy', '25 hydroxyvitamin d', 'vitamin d 25 oh', '25 oh vitamin d'],
};
const BMP = ['sodium', 'potassium', 'chloride', 'co2', 'bun', 'creatinine', 'glucose', 'calcium', 'gap', 'egfr'];
// A test in two panels is listed in both, as a portal does; it is one thing, so ticking it in one ticks it in the other.
export const BLOOD_PANELS = Object.freeze([
  { id: 'bmp', label: 'Basic metabolic panel', also: 'bmp chem 7 kidney electrolytes', tests: BMP },
  { id: 'cmp', label: 'Comprehensive metabolic panel', also: 'cmp liver', tests: [...BMP, 'albumin', 'protein', 'alp', 'alt', 'ast', 'bili'] },
  { id: 'cbc', label: 'Complete blood count', also: 'cbc', tests: ['wbc', 'rbc', 'hgb', 'hct', 'mcv', 'mch', 'mchc', 'rdw', 'plt', 'mpv', 'neut', 'lymph', 'mono', 'eos', 'baso'] },
  { id: 'minerals', label: 'Magnesium and phosphorus', also: 'minerals', tests: ['mg', 'phos'] },
  { id: 'lipid', label: 'Cholesterol (lipid panel)', also: '', tests: ['chol', 'ldl', 'hdl', 'trig'] },
  { id: 'thyroid', label: 'Thyroid', also: '', tests: ['tsh', 'ft4', 't3'] },
  { id: 'clotting', label: 'Clotting', also: 'coagulation', tests: ['pt', 'inr', 'ptt'] },
  { id: 'iron', label: 'Iron and vitamins', also: '', tests: ['iron', 'ferritin', 'tibc', 'b12', 'folate', 'vitd'] },
  { id: 'a1c', label: 'Hemoglobin A1c', also: 'sugar', tests: ['a1c'] },
]);
const BY_NAME = new Map();
for (const [id, names] of Object.entries(T)) for (const n of names) BY_NAME.set(plainName(n), id);

// The categories, in the order they are listed. Blood pressure is on its own because it is what people ask for by name.
export const CATEGORIES = Object.freeze([
  { id: 'meds', label: 'Medications', also: 'medicines meds drugs prescriptions' }, { id: 'bp', label: 'Blood pressure', also: 'bp' },
  { id: 'vitals', label: 'Other vital signs', also: 'vitals' }, { id: 'blood', label: 'Blood work', also: 'labs blood tests' },
  { id: 'urine', label: 'Urine tests', also: 'urinalysis labs' }, { id: 'tests', label: 'Other tests', also: 'labs results' },
  { id: 'given', label: 'Medicines given during a stay', also: 'medicines meds administered doses hospital' },
  { id: 'visits', label: 'Visits', also: 'appointments encounters stays' }, { id: 'procedures', label: 'Procedures and scans', also: 'imaging surgery operations' },
  { id: 'problems', label: 'Conditions', also: 'problems diagnoses' },
]);

const KINDS = [['meds', /^(med|medicines?|medications?|drugs?|prescriptions?|rx)( (starts?|stops?|stopped|changes?))?$/i], ['given', /^(medicines?|medications?|drugs?) (doses?|given|administered)$/i],
  ['visits', /^(visits?|encounters?|appointments?|admissions?|stays?|transfers?|discharges?)$/i], ['procedures', /^(procedures?|surger(y|ies)|operations?|imaging|scans?)$/i],
  ['problems', /^(problems?|conditions?|diagnos[ie]s)$/i]];
const MED_HEAD = /^(medications?|medicines?|drugs?)$/i;
const MED_FILE = /(^|[^a-z])(meds?|medications?|medicines?|prescriptions?)([^a-z]|$)/i;
const BP = /\b(blood pressure|systolic|diastolic|bp|mean arterial)\b/;
const VITAL = /\b(pulse|heart rate|respiratory rate|respirations?|resp rate|oxygen saturation|o2 sat(uration)?|spo2|pulse oximetry|bmi|body mass index|body weight|body height|body temperature|head circumference)\b/;
// Words another kind of table uses as well (a weather log's temperature): a vital sign only in a table of health.
const VITAL_SHARED = /^(temp|temperature|weight|height|pain( score| level)?)\b/;
const OTHER_FLUID = /\b(csf|cerebrospinal|fluid|stool|sputum|saliva|fecal)\b/;
const URINE = /\b(urine|urinary|urinalysis|ur|ua)\b/;
const lower = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9%#]+/g, ' ').trim();

/** The panel a table's own row names: its kind column, or the first part of an imported row's note. PURE. */
function ownPanel(r) {
  const p = String(r.kind || '').trim() || (r.source === 'portal download' ? String(r.note || '').split(';')[0].trim() : '');
  return /^flag\b/i.test(p) ? '' : p;
}
/** Which test in the blood panels a name is, or ''. PURE. */
export const bloodTest = (name) => (URINE.test(lower(name)) || OTHER_FLUID.test(lower(name)) ? '' : BY_NAME.get(plainName(name)) || '');

/** A medicine's name without its strength and form: "Examplol 10 mg tablet" -> "Examplol". The whole name when there is
 *  nothing before them. One name, every strength: the drawing still says which was which. PURE. */
export function medicineName(name) {
  const whole = String(name || '').replace(/\s+/g, ' ').trim();
  const cut = whole.replace(/\s*\(.*$/, '').replace(/[\s,]+\d.*$/, '').replace(/[\s,]+(tablets?|tabs?|capsules?|caps?|oral|solution|suspension|injection|syringe|patch|cream|ointment|liquid|ophthalmic|nasal|topical)\b.*$/i, '').trim();
  const n = cut || whole;
  return n === n.toUpperCase() || n === n.toLowerCase() ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : n;
}

const fileWords = (path) => { const f = String(path || '').split('/').pop().replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim(); return f.charAt(0).toUpperCase() + f.slice(1); };

/** Where one series goes: { cat, sub?, item, label }. `t` its table, `health` whether that table is one of health. PURE. */
function placeOf(s, t, health) {
  const r = s.rows[0];
  const name = lower(s.what);
  const as = (cat, label = s.what, sub = null, item = plainName(label)) => ({ cat, label, sub, item });
  for (const [cat, re] of KINDS) if (re.test(String(r.kind || '').trim())) return as(cat, cat === 'meds' || cat === 'given' ? medicineName(s.what) : s.what);
  if (t.source === 'todo' || t.source === 'games') return as(`table:${t.id}`);
  if (MED_HEAD.test(String(t.roles?.what || '').trim())) return as('meds', medicineName(s.what));
  if (BP.test(name)) return as('bp');
  if (VITAL.test(name) || (health && VITAL_SHARED.test(name))) return as('vitals');
  // A diary of events (no column of values) says what each one is: its own word is the group, so nothing is filed as a test.
  const kind = String(r.kind || '').trim();
  if (health && kind && t.roles?.value == null && !s.numeric) return /^(results?|tests?|labs?)$/i.test(kind) ? as('tests') : { ...as(`kind:${lower(kind)}`), catLabel: kind.charAt(0).toUpperCase() + kind.slice(1) };
  const panel = s.rows.map(ownPanel).find(Boolean) || '';
  const urine = URINE.test(name) || (s.rows.length > 0 && s.rows.every((x) => URINE.test(lower(ownPanel(x)))));
  if (urine) return as('urine');
  const fluid = OTHER_FLUID.test(name) || s.rows.every((x) => OTHER_FLUID.test(lower(ownPanel(x))));
  const id = fluid ? '' : bloodTest(s.what);
  if (id) return as('blood', T[id][0], null, id);
  if (MED_FILE.test(t.path || '') && !s.numeric) return as('meds', medicineName(s.what));
  const testTable = t.roles?.value != null && ['unit', 'low', 'high'].some((k) => t.roles[k] != null);
  if (testTable || (health && panel)) return as('tests', s.what, panel || null);
  return as(`table:${t.id}`);
}

/**
 * The tables' series in groups: [{ id, label, also, items, subs }]. An item is { id, label, words, keys, series }: `keys`
 * the series it stands for (one test in two tables, one medicine in two strengths), `words` every name it was written as.
 * A sub (a panel) is { id, label, also, items }, its items the same objects as the category's. Empty groups are left out. PURE.
 */
export function groupsOf(tables = []) {
  const cats = new Map(CATEGORIES.map((c) => [c.id, { ...c, items: new Map(), subs: new Map() }]));
  for (const t of tables) {
    const series = seriesOf(t.rows);
    const health = t.source === 'health' || t.source === 'remote'
      || series.some((s) => bloodTest(s.what) || BP.test(lower(s.what)) || VITAL.test(lower(s.what)));
    for (const s of series) {
      const p = placeOf(s, t, health);
      if (!cats.has(p.cat)) cats.set(p.cat, { id: p.cat, label: p.catLabel || fileWords(t.path || t.id), also: '', items: new Map(), subs: new Map() });
      const c = cats.get(p.cat);
      const id = `${c.id}#${p.item}`;
      if (!c.items.has(id)) c.items.set(id, { id, label: p.label, words: new Set(), keys: [], series: [], test: c.id === 'blood' ? p.item : '' });
      const it = c.items.get(id);
      it.keys.push(s.key); it.series.push(s); it.words.add(s.what);
      if (p.sub) {
        const sid = `${c.id}/${plainName(p.sub)}`;
        if (!c.subs.has(sid)) c.subs.set(sid, { id: sid, label: p.sub, also: '', items: new Set() });
        c.subs.get(sid).items.add(it);
      }
    }
  }
  const byLabel = (a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' });
  return [...cats.values()].filter((c) => c.items.size).map((c) => {
    const items = [...c.items.values()].map((it) => ({ ...it, words: [...it.words].join(' ') })).sort(byLabel);
    const find = new Map(items.map((it) => [it.id, it]));
    const subs = c.id === 'blood'
      ? BLOOD_PANELS.map((p) => ({ id: `blood/${p.id}`, label: p.label, also: p.also, items: p.tests.map((x) => find.get(`blood#${x}`)).filter(Boolean) })).filter((p) => p.items.length)
      : [...c.subs.values()].map((x) => ({ ...x, items: [...x.items].map((it) => find.get(it.id)).sort(byLabel) })).sort(byLabel);
    return { id: c.id, label: c.label, also: c.also, items, subs };
  });
}

// ---- what is picked: a list of ids. A category's or a panel's id means all of it, also what is added to it later. ----

/** Is this item picked, by itself or by its panel or category? PURE. */
export function itemPicked(cat, item, picks) {
  const p = picks instanceof Set ? picks : new Set(picks);
  return p.has(cat.id) || p.has(item.id) || cat.subs.some((s) => p.has(s.id) && s.items.some((x) => x.id === item.id));
}
/** 'all' | 'some' | 'none' of a list of items. PURE. */
export function pickedOf(cat, items, picks) {
  const p = new Set(picks);
  const n = items.filter((it) => itemPicked(cat, it, p)).length;
  return !n ? 'none' : n === items.length ? 'all' : 'some';
}
/** The picks after turning one id (a category, a panel or an item) on or off. PURE. */
export function togglePick(groups, picks, id, on) {
  const cat = groups.find((c) => id === c.id || c.subs.some((s) => s.id === id) || c.items.some((it) => it.id === id));
  if (!cat) return [...picks];
  const now = new Set(picks);
  if (on) { now.add(id); return [...now]; }
  const off = new Set((id === cat.id ? cat.items : cat.subs.find((s) => s.id === id)?.items || cat.items.filter((it) => it.id === id)).map((it) => it.id));
  const keep = cat.items.filter((it) => !off.has(it.id) && itemPicked(cat, it, now));
  // Panels picked whole that lose nothing stay picked whole; everything else still on is kept one by one.
  const whole = cat.subs.filter((s) => (now.has(cat.id) || now.has(s.id)) && !s.items.some((it) => off.has(it.id)));
  now.delete(cat.id);
  for (const s of cat.subs) now.delete(s.id);
  for (const it of cat.items) now.delete(it.id);
  for (const s of whole) now.add(s.id);
  for (const it of keep) if (!whole.some((s) => s.items.some((x) => x.id === it.id))) now.add(it.id);
  return [...now];
}
/**
 * Numeric series that are one test under one name in one unit, from more than one table, as one line: [{ ...series, from }],
 * `from` how many tables. The same day and value twice is one point. Another name or another unit stays a line of its own
 * (a percentage and a count are not one scale). PURE.
 */
export function joinSeries(series = []) {
  const by = new Map();
  for (const s of series) {
    const k = `${plainName(s.what)}|${String(s.unit || '').toLowerCase().replace(/\s+/g, '')}`;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(s);
  }
  return [...by.values()].map((list) => {
    if (list.length === 1) return { ...list[0], from: 1 };
    const seen = new Map();
    for (const r of list.flatMap((s) => s.rows)) {
      const id = `${r.when}|${r.value ?? r.text}`, had = seen.get(id);
      if (!had || (had.low == null && had.high == null && (r.low != null || r.high != null))) seen.set(id, r);
    }
    const rows = [...seen.values()].sort((a, b) => (a.when < b.when ? -1 : a.when > b.when ? 1 : 0));
    return { ...list[0], rows, latest: rows[rows.length - 1], from: new Set(list.map((s) => s.table)).size };
  });
}
/** The series keys the picks stand for. PURE. */
export function keysOf(groups, picks) {
  const p = new Set(picks);
  return [...new Set(groups.flatMap((c) => c.items.filter((it) => itemPicked(c, it, p)).flatMap((it) => it.keys)))];
}
