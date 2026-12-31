// art_shows.js — WHAT EACH DRAWING CAN SHOW: on or off, one of several, how many, any color, growing in steps (row 2.902).
//
// Mike, 2026-12-30: "for all the artwork we have ... add different columns to it for what kind of notifications they can be used for, or what kind of
// data they can represent. For example, a stoplight ... one of three lights can be lit at any time. And then each one could have a flashing state".
//
// CHECKED FIRST (register.py --find artwork, tag, catalog, inventory): artwork.js is the list of drawings, model_tags.js says what a thing IS, and the
// village's pieces carry those tags. None said what a drawing can SHOW, and there was no spreadsheet of them. This adds those columns to that list; it draws
// nothing and names no drawing that is not there.
//
// EVERY DRAWING can be counted, shown or not, sized, turned and moved (data_hat.js WAYS). Those are never written here. What IS here is what only
// this drawing has, read off the code that draws it:
//   { key, kind, ... }   key: the word its own drawing code reads, so a hat of way `own:<key>` works
//     kind 'number'      whole steps from `range[0]` to `range[1]` (candles lit, rows of a wall)
//     kind 'pick'        one of `of`, and only one at a time (a scale that tips left, level, or right)
//     kind 'onoff'       there are two states
//     kind 'color'       any color at all
//     kind 'text'        letters, `most` of them
//   STAGES: drawings that are the same thing further along, in order. Mike: "this is the corn on day 1. This is the corn on day 2".
import { PIECES } from './village_kit.js';

const n = (key, label, range) => Object.freeze({ key, kind: 'number', label, range: Object.freeze(range) });
const pick = (key, label, of) => Object.freeze({ key, kind: 'pick', label, of: Object.freeze(of) });

/** id -> what only it can show. `village/<piece>` is a piece of village_kit.js, `person` anybody drawn with character_kit.js. */
export const SHOWS = Object.freeze({
  'village/countTable': [n('count', 'How many things are on it', [0, 10]), pick('object', 'What is on it', ['loaf', 'apple', 'egg', 'coin', 'cup', 'candle', 'sack', 'key', 'duck', 'ball', 'star'])],
  'village/breadLoaves': [n('count', 'How many loaves', [1, 8])],
  'village/wallBuild': [n('rows', 'Rows built', [0, 6])],
  'village/candleStand': [n('count', 'Candles', [1, 7])],
  'village/marketScale': [pick('tilt', 'Which way it tips', [-1, 0, 1])],
  'village/letterSign': [Object.freeze({ key: 'text', kind: 'text', label: 'Letters', most: 8 })],
  'village/hangingBanner': [Object.freeze({ key: 'color', kind: 'color', label: 'Its color' })],
  person: [pick('pose', 'What they are doing', ['stand', 'wave', 'talk', 'think', 'happy', 'sleep', 'point', 'listen', 'puzzled']), Object.freeze({ key: 'outfit', kind: 'pick', label: 'What they wear', of: null })],
});
/** Things further along, in order: a name, and the village pieces from first to last. */
export const STAGES = Object.freeze({
  plant: Object.freeze({ label: 'Something growing', steps: Object.freeze(['flowers', 'bush', 'tree']) }),
  home: Object.freeze({ label: 'Somewhere to live', steps: Object.freeze(['tent', 'cottage', 'timberHouse', 'castleKeep']) }),
});

/** What only this drawing can show: [] for one that has nothing of its own. */
export const showsOf = (id) => (Object.hasOwn(SHOWS, id) ? SHOWS[id] : []);

const words = (s) => (s.kind === 'number' ? `${s.key} ${s.range[0]} to ${s.range[1]}` : s.kind === 'pick' ? `${s.key}: ${s.of ? s.of.join(' / ') : 'any'}` : s.kind === 'text' ? `${s.key}, ${s.most} letters` : s.key);
const cell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const ART_COLUMNS = Object.freeze(['id', 'name', 'where it is from', 'is', 'made of', 'file type', 'bytes', 'places on the site that use it', 'a number', 'one of several', 'any color', 'words', 'grows as']);

/** One row for each village piece. `uses` { id: how many places }, `bytes` { id: size of the drawing } when somebody has counted them. PURE. */
export function villageRows({ uses = {}, bytes = {} } = {}) {
  return Object.entries(PIECES).map(([k, p]) => {
    const id = `village/${k}`, of = (kind) => showsOf(id).filter((s) => s.kind === kind).map(words).join('; ');
    const grows = Object.entries(STAGES).filter(([, s]) => s.steps.includes(k)).map(([g, s]) => `${g} ${s.steps.indexOf(k) + 1} of ${s.steps.length}`).join('; ');
    return [id, p.label, 'village_kit.js', (p.is || []).join(' '), p.of || '', 'SVG', bytes[id] ?? '', uses[id] ?? 0, of('number'), of('pick'), of('color'), of('text'), grows];
  });
}
/** Rows as a spreadsheet file's text, the most used first. PURE. */
export const artCsv = (rows) => [ART_COLUMNS, ...[...rows].sort((a, b) => (b[7] - a[7]) || String(a[0]).localeCompare(String(b[0])))].map((r) => r.map(cell).join(',')).join('\r\n');
