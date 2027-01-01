// panel_behind.js - "WHAT IS BEHIND IT", FOR ONE PANEL (row 2.878, beta): the choice, as it is kept and as rows in the panel's settings. fill_paint.js paints it, in panel_theme.js's layer.
//
// Kept on the panel's own row under keys no module declares, as `instancePanelSurface` is. A key for each part and not one object: a settings row writes one key, and going back to a
// material finds the one that was picked before.
// A DRAWING IS A COPY, as in the Module Maker (maker_drawings.js argues it): on a dashboard somebody shares, Drawing is on another login.
import { readDrawing } from './drawing.js';
import { SHADES } from './drawing_shade.js';
import { material, materialNames } from './materials.js';
import { normalizeHex } from './color_picker.js';

export const BEHIND = Object.freeze({ kind: 'behindKind', color: 'behindColor', second: 'behindColor2', way: 'behindWay', stuff: 'behindStuff', shade: 'behindShade', pick: 'behindPick', drawing: 'behindDrawing' });
const ONE_MOST = 200000;       // letters: maker_drawings.js's own, said again here because that file brings the 3D program with it, and every dashboard loads this one
const KINDS = [['', 'Nothing'], ['color', 'A color'], ['two', 'Two colors'], ['stuff', 'A material'], ['shader', 'A shader'], ['drawing', 'One of your drawings']];
const WAYS = { down: ['From top to bottom', [0, 0, 0, 1]], across: ['From left to right', [0, 0, 1, 0]], corner: ['From corner to corner', [0, 0, 1, 1]], round: ['From the middle out', null] };
const FIRST = Object.freeze({ color: '#2f6fe0', second: '#2e7d32', way: 'down', stuff: 'oak', shade: Object.keys(SHADES)[0] });
const listed = (o, k, d) => (typeof k === 'string' && Object.hasOwn(o, k) ? k : d);

let seen = { raw: null, got: null };
/** The one that is kept, made safe. The same object in, the same drawing out: this is asked at every change of a panel's row. */
function drawingOf(raw) {
  if (!raw || typeof raw !== 'object') return null; if (seen.raw === raw) return seen.got;
  let got = null; try { got = JSON.stringify(raw).length <= ONE_MOST ? readDrawing(raw) : null; } catch { got = null; }
  seen = { raw, got }; return got;
}
/** What a row asks for, as a fill for fill_paint.js, or null. `first`: what it is while nobody has chosen (a whole dashboard's: place_paint.js). PURE. */
export function behindOf(row, first = '') {
  const r = row || {}, a = normalizeHex(r[BEHIND.color]) || FIRST.color;
  switch (r[BEHIND.kind] || first) {
    case 'color': return a;
    case 'two': { const w = listed(WAYS, r[BEHIND.way], FIRST.way), stops = [[0, a, 1], [1, normalizeHex(r[BEHIND.second]) || FIRST.second, 1]]; return WAYS[w][1] ? { kind: 'linear', own: true, at: WAYS[w][1], stops } : { kind: 'radial', own: true, at: [0.5, 0.5, 0.5, 0.5, 0.5, 0], stops }; }
    case 'stuff': return { kind: 'stuff', of: material(r[BEHIND.stuff]) ? r[BEHIND.stuff] : FIRST.stuff };
    case 'shader': return { kind: 'shader', of: listed(SHADES, r[BEHIND.shade], FIRST.shade) };
    case 'drawing': { const drawing = drawingOf(r[BEHIND.drawing]); return drawing?.items.length ? { kind: 'drawing', drawing } : null; }
    default: return null;
  }
}
/** The rows. `mine`: somebody's drawings, or null until they are known. `solid`: the panel would hide it. `contrast`: High contrast is on. `place`: behind a whole dashboard, where another background is how it is taken away. */
export function behindFields(row, { mine = null, solid = false, contrast = false, place = false } = {}) {
  const r = row || {}, kind = r[BEHIND.kind] || (place ? 'two' : ''), level = 'standard', choice = (key, label, options, d, more = {}) => ({ key, label, kind: 'choice', level, default: d, options: options.map(([value, l]) => ({ value, label: l })), ...more });
  const said = !kind ? undefined : contrast ? 'High contrast is on, and it comes first' : solid ? place ? 'The panels are solid, so it shows only between them' : 'This panel is see-through while something is behind it' : undefined;
  const out = [place ? choice(BEHIND.kind, 'Behind the panels (beta)', KINDS.slice(1), 'two', { status: said }) : choice(BEHIND.kind, 'What is behind it (beta)', KINDS, '', { status: said, level: r[BEHIND.kind] ? level : 'advanced' })];      // one more press for a switch on every panel's menu, so it waits under "Everything" (and Search has it) until it is used
  if (kind === 'color' || kind === 'two') out.push({ key: BEHIND.color, label: kind === 'two' ? 'The first color' : 'The color behind it', kind: 'color', level, default: FIRST.color });
  if (kind === 'two') out.push({ key: BEHIND.second, label: 'The second color', kind: 'color', level, default: FIRST.second }, choice(BEHIND.way, 'Which way they go', Object.entries(WAYS).map(([k, w]) => [k, w[0]]), FIRST.way));
  if (kind === 'stuff') out.push(choice(BEHIND.stuff, 'Which material', materialNames().map((n) => [n, material(n).label]), FIRST.stuff));
  if (kind === 'shader') out.push(choice(BEHIND.shade, 'Which shader', Object.entries(SHADES), FIRST.shade));
  if (kind === 'drawing') {
    const had = r[BEHIND.drawing], all = (mine || []).filter((d) => d.items.length), gone = had && !all.some((d) => d.id === r[BEHIND.pick]);
    out.push(choice(BEHIND.pick, 'Which drawing', [...(had ? [] : [['', mine ? all.length ? 'None yet' : 'You have none yet. Make one in Drawing' : 'Looking for your drawings…']]), ...(gone ? [[r[BEHIND.pick], String(had.name || 'The one here')]] : []), ...all.map((d) => [d.id, d.name])], '',
      { note: `The ${place ? 'dashboard' : 'panel'} has a copy. To bring in a change you make in Drawing, pick another one and then this one again.` }));
  }
  return out;
}
/** What to keep when a drawing is picked: { set }, or { why }. */
export function pickBehind(id, mine, { most = ONE_MOST, where = 'a panel' } = {}) {
  const d = (mine || []).find((x) => x.id === id); if (!d) return { set: { [BEHIND.pick]: '', [BEHIND.drawing]: null } };
  return JSON.stringify(d).length > most ? { why: `“${d.name}” is too big to go behind ${where}. One with fewer shapes will fit.` } : { set: { [BEHIND.pick]: id, [BEHIND.drawing]: d } };
}
