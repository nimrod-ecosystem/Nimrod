// editor_targets.js — THE ONE EDITOR'S MODEL: everything on a dashboard that can be edited, as ONE TREE (row 2.145
// step 1, 2026-10-31). No DOM: editor.js draws it.
//
// Mike, 2026-10-27: *"This setup isn't good. There should just be one thing built for this. It should feel like editing a
// scene in Godot or Blender."* The proposal (docs/for_chat/proposals_dc_20261027.md, DC 2, approved) is three areas -- a
// scene tree, the view, an inspector -- over ONE small interface that every editable thing answers:
//   id, parent, label, kind, transform (or none), fields(), set(), children()
// Step 1 (this file and editor.js) is that interface, the tree and the inspector over what EDIT MODE already edits: a
// dashboard's panels and its room. Nothing here is a second editor: a node's settings ARE edit mode's selection for it
// (edit_mode.js `selectionFor`), so a row in the inspector is the same row, written the same way, as the in-panel card's.
//
// *** THE TREE. ***
//   dash                        the dashboard ('dashboard')
//     cell:<i>                  each cell of its layout preset, in order ('cell'); its panel under it
//       panel:<id>              a panel ('panel'); its own things under it (edit_mode.js `targetsOf`): a sign's words
//         panel:<id>/<target>   ('part'), a village's pieces
//     place:<overlay|screen|scene>  panels placed freely, by where they sit ('group', edit_model.js PLACE_LABELS)
//       panel:<id>
//     panel:scene:room          the dashboard's room ('room', arrangement.js ROOM_PANEL_ID)
//       panel:scene:room/<id>   its furniture ('piece'; a piece's id is its recipe id, room_edits.js withIds: stable)
// No layout (the old one-at-a-time stage): the panel showing sits under `dash` directly.
// A panel's `whole` target (a room's walls and floor, a village's scene) is NOT a row of its own: it IS the panel, so the
// panel's row stands for it (`wholeId`), the way edit mode chooses it when nothing else is.
// Every panel row is one of the arrangement's `editRecs()` -- exactly the records `editPanel` accepts -- so choosing a row
// can never ask edit mode for a panel it does not know.
//
// *** TRANSFORM. *** Where a thing stands, its size, its turn, as numbers (every number with ‹ and ›, for one switch):
//   a placed panel      x, y, size, turn, layer, where it sits, which wall: the placed list, through the SAME edit model
//                       the edit windows use (dashboard_editor.js), so its save is their merge-save and Undo is theirs.
//   a room / village    the piece's own rows its target names as `transformKeys` (edit_mode.js contract).
//   piece
//   anything else       none: a panel in a grid cell is placed by its cell; a room has no place of its own.
// (row 2.145 step 2, 2026-10-31) ALL OF THEM SHOWN ONE WAY: `presentTransform` below -- the same order, size as a
// percent, where it stands as a percent of the stage -- whatever units each owner keeps them in.
//
// *** WORDS (row 2.145 step 3, 2026-10-31). *** Only while the editor's Words are shown (`buildTree(arr, { words })`,
// editor_words.js `wordsSource`; absent, the tree is exactly steps 1 and 2's):
//       panel:<id>/<target>          a thing holding the panel's OWN words (a sign's words) is kind 'words', not 'part'
//                                    -- the same row, the same id, its label its words ("Words: “Ada”")
//       words:<id>:<words>[#n]       the SITE's words shown in that panel ('sitewords'), after its things
//     words:screen                   "Words on this screen" ('wordsgroup'), last: words pressed outside the panels, and
//       words:screen:<words>[#n]     this page's other changes in the draft list ('sitewords')
// A 'sitewords' node belongs to no panel's settings (`panelId` null, its panel in `owner`): fields() is null, set() does
// nothing -- its words are changed through the draft list, in the inspector (editor.js). The id is the ORIGINAL words,
// so it stays the same while a change is shown in place and after a reload (a change is not shown again at load).
//
// *** A DASHBOARD LAID OUT AS A PAGE (row 2.145 step 4, 2026-10-31). *** The proposal's "Pages (the scrolling layout's
// sections) as targets": on the layout preset "A page that scrolls" (layout.js `page`) a cell is not a place on the screen
// -- it is a part of the page, stacked in order, and an empty one takes no room. So there are no cell rows:
//   dash
//     panel:<id>               each FILLED part, in page order ('panel', `pagePart`: 1 is the top), labelled
//                              "Part 2 of the page: Photos"; its own things and words under it as anywhere
//   (placed panels and the room after, as on any dashboard)
// Its Transform is where it is on the page: "Place on the page" (1 to the number of parts; ‹ up, › down, typed in the box
// like any number) and "Height on the page" (layout.js PAGE_HEIGHT_FIELD, the same row the menu has). `pagePartTransformSel`.
// The words and the parts of every OTHER page of the site are page_targets.js's (the editor opened over a page).
//
// *** WHERE A THING IS, AGAINST THE SITE DEFAULT (row 2.145 step 5d, 2026-11-01). *** A placed panel's Transform and a part
// of a page's have a site default too: where the ready-made dashboard this one was made from puts it (`siteLayout`,
// dashboards.js prebuiltLayoutOf). `node.transformDefaults()` says it, row by row, and each Transform selection has a
// `patch` that writes several rows as one step (a placed panel's through edit_model.js setMany, so its Undo is the model's).
import { targetsOf, selectionFor } from './edit_mode.js';
import { normalizeField } from './settings_fields.js';
import { preset, isPagePreset, PAGE_HEIGHT_FIELD, PAGE_HEIGHT_KEY, PAGE_HEIGHTS, pageHeightOf, placedGeometry } from './layout.js';
import { PLACES, SURFACES, PLACE_LABELS, SURFACE_LABELS, EDIT_DEFAULTS as MODEL_DEFAULTS, normalizeItem } from './edit_model.js';
import { getManifest } from './module.js';
import { ROOM_PANEL_ID, BACKGROUND_PANEL_ID } from './arrangement.js';
import { WORDS_GROUP_ID } from './editor_words.js';

export const ROOT_ID = 'dash';
/** A panel's node id, or one of its things'. */
export const nodeIdFor = (panelId, targetId = null) => (targetId ? `panel:${panelId}/${targetId}` : `panel:${panelId}`);

const safe = (fn, fallback) => { try { const v = fn(); return v === undefined ? fallback : v; } catch { return fallback; } };
const titleOf = (rec) => rec?.title || safe(() => getManifest(rec?.type)?.title, null) || rec?.type || rec?.id || 'A panel';

// =====================================================================================================
// THE PLACED PANEL'S TRANSFORM ROWS (edit_model.js's own numbers: its limits and its normal steps, so a ›
// here moves a panel exactly as a + in the Transform window does).
// =====================================================================================================
// (row 2.145 step 2, 2026-10-31: decimals 1 on x, y, size and turn -- see presentTransform below, which sets them.)
const [X_LO, X_HI] = MODEL_DEFAULTS.limits.x;
const [Y_LO, Y_HI] = MODEL_DEFAULTS.limits.y;
const [S_LO, S_HI] = MODEL_DEFAULTS.limits.scale;
const [L_LO, L_HI] = MODEL_DEFAULTS.limits.layer;
export const PLACED_TRANSFORM_FIELDS = Object.freeze([
  { key: 'x', label: 'Left or right', kind: 'number', min: X_LO, max: X_HI, step: MODEL_DEFAULTS.steps.x[0], unit: '%', level: 'essential',
    default: 50, note: '‹ moves it left, › right' },
  { key: 'y', label: 'Up or down', kind: 'number', min: Y_LO, max: Y_HI, step: MODEL_DEFAULTS.steps.y[0], unit: '%', level: 'essential',
    default: 50, note: '‹ moves it up, › down' },
  { key: 'scale', label: 'Size', kind: 'number', min: S_LO, max: S_HI, step: MODEL_DEFAULTS.steps.scale[0], unit: '%', level: 'essential',
    default: 100, note: '100 is its usual size' },
  // 175, not 180, argued: the model keeps a turn in -180..<180 (edit_model.js clampValue: 180 IS -180), so with 180 as the
  // top a › from 175 would land on -180 and a ‹ from -180 would try 180, be turned back into -180, and never move. With
  // 175 the row goes round both ways. AGAINST: 180 itself is not offered by ‹ ›; it is -180, which is the same turn.
  { key: 'rot', label: 'Rotation', kind: 'number', min: -180, max: 175, step: MODEL_DEFAULTS.steps.rot[0], unit: '°', level: 'essential',
    default: 0, note: '‹ turns it left, › right' },
  { key: 'layer', label: 'Layer', kind: 'number', min: L_LO, max: L_HI, step: MODEL_DEFAULTS.steps.layer[0], level: 'essential',
    default: 0, note: 'higher is in front' },
  { key: 'place', label: 'Where it sits', kind: 'choice', level: 'essential', default: 'screen',
    options: PLACES.map((p) => ({ value: p, label: PLACE_LABELS[p] || p })) },
  { key: 'surface', label: 'Which wall', kind: 'choice', level: 'essential', default: 'back',
    options: SURFACES.map((s) => ({ value: s, label: SURFACE_LABELS[s] || s })),
    appliesWhen: (v) => v?.place === 'scene' },
]);
const PLACED_KEYS = PLACED_TRANSFORM_FIELDS.map((f) => f.key);

/**
 * A placed panel's Transform as a selection (edit_mode.js's shape, so renderOptions draws it): read from the edit model
 * (`model.item(id)`), written through it -- one undoable step per press, saved by its host (dashboard_editor.js).
 */
export function placedTransformSel(model, id, { title = '' } = {}) {
  if (!model || !id) return null;
  return {
    panelId: id, type: 'placed', title, target: null, label: 'Transform', help: '',
    // (step 2: through the same presentation as every other Transform, so a placed panel reads like a room piece.)
    fields: presentFields(PLACED_TRANSFORM_FIELDS.map((f) => normalizeField(f)).filter(Boolean)),
    transformKeys: PLACED_KEYS.slice(),
    actions: [],
    values: () => safe(() => model.item(id), null) || {},
    set: (key, value) => {
      try {
        if (key === 'place') return model.setPlace(value, { id });
        if (key === 'surface') return model.setSurface(value, { id });
        return model.set(key, value, { id, via: 'type' });
      } catch (err) { console.error('editor: transform', err); return false; }
    },
    // (row 2.145 step 5d) Several rows in ONE undoable step ("Put back the site default": edit_model.js setMany).
    patch: (p) => { try { return typeof model.setMany === 'function' && model.setMany(p, { id }) === true; } catch (err) { console.error('editor: transform', err); return false; } },
  };
}

/** (row 2.145 step 5d) A placed entry of a layout as the Transform's rows read it (the edit model's own normalising,
 *  edit_model.js normalizeItem over layout.js placedGeometry -- exactly what `placedTransformSel` shows for it). PURE. */
export function placedSiteValues(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const g = placedGeometry(entry);
  const it = normalizeItem({ id: entry.id, x: g.x, y: g.y, scale: g.scale, rot: g.rot, layer: g.layer, place: entry.place, surface: g.surface });
  const out = { x: it.x, y: it.y, scale: it.scale, rot: it.rot, layer: it.layer, place: it.place };
  // Which wall matters only in the scene: elsewhere it is not a row, and is not compared or put back.
  if (it.place === 'scene') out.surface = it.surface;
  return out;
}
/** Whether a Transform row's value is its site default's. PURE. Numbers within 0.05 of each other are the same: every
 *  owner keeps them to a tenth (edit_model.js round1), so 0.05 is half the smallest step a value can really differ by --
 *  a float's last digit never reads as "changed", and a tenth always does. */
export function sameTransformValue(a, b) {
  if (typeof a === 'number' || typeof b === 'number') return Number.isFinite(Number(a)) && Math.abs(Number(a) - Number(b)) < 0.05;
  return (a ?? null) === (b ?? null);
}

// =====================================================================================================
// A PART OF A PAGE'S TRANSFORM (row 2.145 step 4, 2026-10-31): where it is on the page, and how tall.
//   Place on the page   1 (the top) to the number of parts, step 1. ‹ moves it up, › down; › on the last goes round to
//                       the top (settings_fields.js stepValue), so one switch reaches every place. Written through
//                       `arr.movePagePart` (arrangement.js: the cell moved in place, the order saved where the edit view
//                       saves). No new number: its range is the parts that are there.
//   Height on the page  layout.js PAGE_HEIGHT_FIELD, as it is (its five heights, its level): the same row the menu's
//                       panel tab has, written to the same place (the panel's own row, `pageHeight`), which the kiosk
//                       applies to the cell. One row, two ways to reach it -- not a second copy of the rule.
// =====================================================================================================
export const PAGE_ORDER_KEY = 'order';
/** The filled parts of a page, in order (their ids), or null when the arrangement is not laid out as a page. PURE. */
export function pageParts(layout) {
  if (!layout || !isPagePreset(layout.preset) || !Array.isArray(layout.slots)) return null;
  return layout.slots.filter(Boolean);
}
/** A part of a page's Transform as a selection (edit_mode.js's shape), or null when `id` is not a part of a page. */
export function pagePartTransformSel(arr, id, { title = '' } = {}) {
  if (!arr || !id) return null;
  const parts = pageParts(safe(() => arr.layout(), null));
  if (!parts || !parts.includes(id)) return null;
  const recNow = () => safe(() => (arr.editRecs?.() || []).find((r) => r && r.id === id), null);
  const fields = presentFields([
    normalizeField({ key: PAGE_ORDER_KEY, label: 'Place on the page', kind: 'number', min: 1, max: parts.length, step: 1,
      level: 'essential', default: 1, note: '‹ moves it up, › down' }),
    normalizeField(PAGE_HEIGHT_FIELD),
  ].filter(Boolean));
  return {
    panelId: id, type: 'pagepart', title, target: null, label: 'Transform', help: '',
    fields,
    transformKeys: [PAGE_ORDER_KEY, PAGE_HEIGHT_KEY],
    actions: [],
    values: () => {
      const now = pageParts(safe(() => arr.layout(), null)) || [];
      const st = safe(() => recNow()?.state?.get?.(), null) || {};
      return { [PAGE_ORDER_KEY]: now.indexOf(id) + 1, [PAGE_HEIGHT_KEY]: pageHeightOf(st[PAGE_HEIGHT_KEY]) };
    },
    set: (key, value) => {
      try {
        if (key === PAGE_ORDER_KEY) return typeof arr.movePagePart === 'function' && arr.movePagePart(id, Number(value) - 1) !== false;
        if (key === PAGE_HEIGHT_KEY) {
          const rec = recNow();
          if (!rec?.state?.set) return false;
          rec.state.set({ [PAGE_HEIGHT_KEY]: pageHeightOf(value) });
          return true;
        }
        return false;
      } catch (err) { console.error('editor: a part of the page', err); return false; }
    },
    // (row 2.145 step 5d) "Put back the site default": its place (moved as ‹ › move it) and its height AS GIVEN -- null is
    // "not chosen", so the part follows the default height from then on, as a module setting put back does.
    patch: (p) => {
      try {
        let ok = true;
        if (p && Object.prototype.hasOwnProperty.call(p, PAGE_ORDER_KEY)) {
          const at = pageParts(safe(() => arr.layout(), null))?.indexOf(id) ?? -1;
          if (at + 1 !== Number(p[PAGE_ORDER_KEY])) ok = typeof arr.movePagePart === 'function' && arr.movePagePart(id, Number(p[PAGE_ORDER_KEY]) - 1) !== false;
        }
        if (p && Object.prototype.hasOwnProperty.call(p, PAGE_HEIGHT_KEY)) {
          const rec = recNow();
          if (!rec?.state?.set) return false;
          const h = p[PAGE_HEIGHT_KEY];
          rec.state.set({ [PAGE_HEIGHT_KEY]: h === null || h === undefined ? null : pageHeightOf(h) });
        }
        return ok;
      } catch (err) { console.error('editor: a part of the page', err); return false; }
    },
  };
}

// =====================================================================================================
// ONE TRANSFORM, HOWEVER EACH THING KEEPS ITS NUMBERS (row 2.145 step 2, 2026-10-31).
// Mike's "editing a scene in Godot or Blender": a thing's place, size and turn read the same whatever it is. Underneath
// they are kept four ways, and none of them changes here (each owner keeps its own units, bounds and rounding):
//   a room piece (room_edits.js)   x, y: stage percent (3-97; a wall's or a floor's band)  size: x1, 0.5-1.6   turn: degrees
//   a Town piece (town_edits.js)   the same as a room's (its bounds are Town's: room_edits.js imports them)   no turn
//   a village piece (village.js)   x, y: stage PIXELS (0-1600, 0-900)   size: x1, 0.1-4   turn: degrees
//   a placed panel (edit_model.js) x, y: percent 0-100   size: PERCENT 10-400 ('scale')   turn: degrees ('rot')
// THIS IS DISPLAY ONLY: settings_fields.js's own `displayScale` / `displayDecimals` / `unit` (the row divides by it;
// stepping, wrapping and bounds stay in the stored units), on a COPY of each field. So:
//   * SIZE IS A PERCENT EVERYWHERE ("100 %"). FOR: the placed panels already say it so, and a percent is what a person
//     types ("make it 120"). AGAINST: a room's "1.2" was what its own card said; the in-panel card still says that, the
//     inspector says "120 %". The in-panel card is the small fallback (edit_mode.js); the editor is the place with numbers.
//   * WHERE IT STANDS IS A PERCENT OF THE STAGE EVERYWHERE. A room's, Town's and a placed panel's already are. The
//     village's are pixels on a stage whose size is its rows' own top (0..1600 across, 0..900 down: village.js declares
//     them so), so a position row whose range is 0..N with N over 100 is shown as N/100 a percent. FOR: read from the
//     row's own declaration, so nothing here names the village or copies its stage size. AGAINST: it is a rule about a
//     range, not a declared unit -- a future row kept in pixels on a stage NOT starting at 0 would show as it is kept
//     (pixels with a % after them would be wrong, so such a row keeps no % either: see `stage` below). One decimal: a
//     village step (10 px) is 0.6 % across, and "50.6 %" is honest where "51 %" is not.
//   * X, Y, A PLACED PANEL'S SIZE AND TURN SHOW ONE DECIMAL (`decimals: 1`): every owner keeps them to a tenth
//     (room_edits.js round1, town_edits.js round1, edit_model.js clampValue round1), so a typed 33.5 is shown 33.5,
//     not 34. A room's and the village's turn stay whole degrees: their owners round them so.
//   * A TURN GOES ROUND (`wraps: 360`): typed 190 is -170, as the edit windows already take it (edit_model.js clampValue).
//   * THE ORDER IS ONE ORDER: where it stands, its size, its turn, which way it faces, which wall; then a placed panel's
//     layer and where it sits. Each keeps its own words for up and down ("Nearer or further" on a floor, "Higher or
//     lower" on a wall, "Up or down" for a panel): they say which way a press moves it, which one word could not.
// =====================================================================================================
// (row 2.145 step 4: a part of a page's two rows last -- they are never shown beside the others, only in this order.)
export const TRANSFORM_ORDER = Object.freeze(['x', 'y', 'size', 'scale', 'rotate', 'rot', 'facing', 'wall', 'layer', 'place', 'surface',
  'order', 'pageHeight']);
const TURN_KEYS = new Set(['rotate', 'rot']);
const orderOf = (k) => { const i = TRANSFORM_ORDER.indexOf(k); return i < 0 ? TRANSFORM_ORDER.length : i; };

/** One Transform row, as the inspector shows it (a copy; the field itself is untouched). PURE. */
export function presentField(f) {
  if (!f || f.kind !== 'number') return f;
  const out = { ...f };
  if (f.key === 'x' || f.key === 'y') {
    out.decimals = Math.max(Number(f.decimals) || 0, 1);
    const stage = f.min === 0 && Number(f.max) > 100;     // kept in pixels on a stage this wide (the village's)
    if (stage || (Number(f.min) >= 0 && Number(f.max) <= 100)) {
      out.unit = '%';
      out.displayScale = stage ? Number(f.max) / 100 : 1;
      out.displayDecimals = 1;
    }
  } else if (f.key === 'size') {
    out.displayScale = 0.01;
    out.displayDecimals = 0;
    out.unit = '%';
    out.unitOne = '';
    out.note = '100 % is its usual size';
    out.why = out.note;
  } else if (f.key === 'scale') {
    out.decimals = Math.max(Number(f.decimals) || 0, 1);
    out.displayDecimals = 1;
  }
  if (TURN_KEYS.has(f.key)) {
    out.wraps = 360;
    out.unit = '°';
    if (f.key === 'rot') { out.decimals = Math.max(Number(f.decimals) || 0, 1); out.displayDecimals = 1; }
  }
  return out;
}
/** Transform rows in the one order, each presented. PURE. */
export function presentFields(fields) {
  return (Array.isArray(fields) ? fields : []).filter(Boolean).map((f, i) => [f, i])
    .sort((a, b) => (orderOf(a[0].key) - orderOf(b[0].key)) || (a[1] - b[1])).map(([f]) => presentField(f));
}
/** A Transform selection, presented (above): the same rows, written the same way, shown the one way. PURE. */
export function presentTransform(sel) {
  return sel ? { ...sel, fields: presentFields(sel.fields) } : sel;
}

/** A selection split in two: its Transform rows (`transformKeys`, presented) and the rest, its own settings. PURE. */
export function splitSelection(sel) {
  if (!sel) return { transform: null, settings: null };
  const keys = new Set(Array.isArray(sel.transformKeys) ? sel.transformKeys : []);
  const fields = Array.isArray(sel.fields) ? sel.fields : [];
  const tf = fields.filter((f) => keys.has(f.key));
  const rest = () => (Array.isArray(sel.fields) ? sel.fields : []).filter((f) => !keys.has(f.key));
  return {
    transform: tf.length ? presentTransform({ ...sel, label: 'Transform', help: '', fields: tf, actions: [] }) : null,
    settings: { ...sel, label: 'Settings', help: '', fields: rest(),
      // A thing whose options change as it is used (edit_mode.js `redraws`): this half brings itself up to date from it.
      ...(typeof sel.refresh === 'function' ? { refresh() {
        sel.refresh();
        this.fields = rest(); this.actions = sel.actions; this.suggest = sel.suggest; this.asking = sel.asking;
      } } : {}) },
  };
}

// =====================================================================================================
// THE TREE.
// =====================================================================================================
/**
 * buildTree(arr, { placedModel, words }) -> { root, nodes: Map<id, node>, list: [node] (depth first, the order drawn) }
 *   arr          the arrangement (its `editRecs`, `layout`, `placed`, `profile`, `stageRec`)
 *   placedModel  the edit model of the placed panels (dashboard_editor.js), for their Transform; absent: none shown
 *   words        (row 2.145 step 3) editor_words.js `wordsSource(...)` while the editor's Words are shown; absent: no words
 *   startOf      (row 2.145 step 5) (panelId) => how the ready-made dashboard this one was made from starts that panel
 *                (dashboards.js prebuiltStartOf: { key, label, ref, state }), or null; absent: no ready-made start
 * Each node: { id, parent, label, kind, depth, panelId, targetId, wholeId, place, transform(), fields(), set(k, v),
 *   children(), defaults() }. Never throws: a panel whose module will not list its things is a row with nothing under it.
 * (step 5) defaults() -> { stateRow, start, from } for a panel or a thing in one, else null:
 *   stateRow   its settings are the panel's own row (compared with the site's default, site_defaults.js); false for a
 *              thing that keeps its own values (a room piece's place, in the room's recipe)
 *   start      the ready-made start's settings for the panel ({} when it has none), or null: the module's own defaults
 *   from       { key, label } of that ready-made dashboard, or null
 *   saveAs     (5c) () => { kind, path, body } | null when the thing as a whole can be saved as a site default (its
 *              module's `siteDefault`, edit_mode.js contract), else null
 * (step 5d) siteLayout () => { key, label, layout } | null: where the ready-made dashboard this one was made from puts its
 *              panels, in this dashboard's ids (dashboards.js prebuiltLayoutOf); absent: no ready-made layout.
 * (5d) transformDefaults() -> { values, write, from } for a placed panel or a part of a page, else null:
 *   values     its Transform rows' site default, by key -- only the rows that HAVE one: a placed panel's x, y, size, turn,
 *              layer, where it sits (and which wall, in the scene), when the ready-made layout places it too; a part of a
 *              page's place, when the ready-made layout is a page with it on, and its height always (the ready-made
 *              start's, else the height's own default, as a module setting's site default is its module's own)
 *   write      what "Put back the site default" writes for a key, where that is not the value itself (a height that is
 *              the default's own is written null: not chosen, so it follows the default from then on)
 *   from       { key, label } of the ready-made dashboard, or null
 */
export function buildTree(arr, { placedModel = null, words = null, startOf = null, siteLayout = null } = {}) {
  const nodes = new Map();
  const list = [];
  const kids = new Map();
  const recs = safe(() => (typeof arr?.editRecs === 'function' ? arr.editRecs() : []) || [], []);
  const recById = new Map(recs.filter((r) => r && r.id).map((r) => [r.id, r]));

  function add(n) {
    const node = {
      parent: null, depth: 0, panelId: null, targetId: null, wholeId: null, place: null, ...n,
      children: () => (kids.get(node.id) || []).map((id) => nodes.get(id)).filter(Boolean),
      transform: () => transformOf(node),
      fields: () => fieldsOf(node),
      set: (key, value) => { const s = fieldsOf(node); return s ? s.set(key, value) : false; },
      defaults: () => defaultsOf(node),
      transformDefaults: () => transformDefaultsOf(node),
    };
    if (nodes.has(node.id)) return nodes.get(node.id);    // one record in two places: listed once, first place wins
    nodes.set(node.id, node);
    list.push(node);
    if (node.parent) kids.set(node.parent, [...(kids.get(node.parent) || []), node.id]);
    return node;
  }
  /** The panel's row, then its things under it. */
  function addPanel(rec, parent, depth, place = null, { pagePart = null, of = 0 } = {}) {
    if (!rec || !rec.id || nodes.has(nodeIdFor(rec.id))) return;
    const room = rec.id === ROOM_PANEL_ID;
    const targets = safe(() => targetsOf(rec), []);
    const whole = targets.find((t) => t.whole) || null;
    // (step 4) A part of a page says where it is on the page: "Part 2 of the page: Photos".
    add({ id: nodeIdFor(rec.id), parent, depth, label: pagePart ? `Part ${pagePart} of the page: ${titleOf(rec)}` : titleOf(rec),
      kind: room ? 'room' : 'panel', panelId: rec.id, wholeId: whole ? whole.id : null, place, pagePart, parts: pagePart ? of : 0 });
    for (const t of targets) {
      if (t.whole || t.unlisted) continue;
      // (step 2: a thing with a Transform of its own -- a village's or Town's piece -- is a 'piece' like a room's; a
      // sign's words are a 'part'.)
      const piece = room || (Array.isArray(t.transformKeys) && t.transformKeys.length > 0);
      // (step 3) A part holding the panel's own words is 'words', labelled by them -- only while Words are shown.
      const own = !piece && words ? safe(() => words.ownLabel(rec, t), null) : null;
      add({ id: nodeIdFor(rec.id, t.id), parent: nodeIdFor(rec.id), depth: depth + 1, label: own || String(t.label || t.id),
        kind: piece ? 'piece' : own ? 'words' : 'part', panelId: rec.id, targetId: t.id });
    }
    // (step 3) The site's words shown in it, after its things.
    if (words) {
      for (const w of safe(() => words.panel(rec, { title: titleOf(rec) }), []) || []) {
        add({ id: w.id, parent: nodeIdFor(rec.id), depth: depth + 1, label: w.label, kind: 'sitewords', owner: rec.id, words: w.words });
      }
    }
  }
  function transformOf(node) {
    // (Only a panel the model holds: one placed after the editor opened is not in it -- it shows no Transform rather than
    // rows that would write nowhere. Closing and opening the editor picks it up.)
    if (node.place && !node.targetId && placedModel && safe(() => placedModel.item(node.panelId), null)) {
      return placedTransformSel(placedModel, node.panelId, { title: node.label });
    }
    // (step 4) A part of a page: its place on the page and its height.
    if (node.pagePart && !node.targetId) return pagePartTransformSel(arr, node.panelId, { title: node.label });
    if (node.targetId) return splitSelection(fieldsOf(node)).transform;
    return null;
  }
  function fieldsOf(node) {
    const rec = node.panelId ? recById.get(node.panelId) : null;
    if (!rec) return null;
    const targets = safe(() => targetsOf(rec), []);
    const t = node.targetId ? targets.find((x) => x.id === node.targetId) : targets.find((x) => x.whole);
    return safe(() => selectionFor(rec, t || null), null);
  }
  /** (step 5) What the site's default is for this node's settings (see above). */
  function defaultsOf(node) {
    if (!node.panelId || !recById.has(node.panelId)) return null;
    const sel = fieldsOf(node);
    if (!sel) return null;
    const got = typeof startOf === 'function' ? safe(() => startOf(node.panelId), null) : null;
    return {
      stateRow: sel.stateRow !== false,
      start: got && got.state && typeof got.state === 'object' ? got.state : null,
      from: got ? { key: got.key, label: got.label } : null,
      // (5c) () => { kind, path, body } | null: this thing as a site default (a room, a village scene, a Town place).
      saveAs: typeof sel.siteDefault === 'function' ? sel.siteDefault : null,
    };
  }
  /** (step 5d) The site default of a placed panel's or a part of a page's Transform (see above), or null. */
  function transformDefaultsOf(node) {
    if (!node.panelId || node.targetId || !recById.has(node.panelId) || !(node.place || node.pagePart)) return null;
    const site = typeof siteLayout === 'function' ? safe(() => siteLayout(), null) : null;
    const from = site && site.key ? { key: site.key, label: site.label } : null;
    if (node.place) {
      // Only where the ready-made layout places it too: one it puts in a cell has no free place to put back to.
      const e = (Array.isArray(site?.layout?.placed) ? site.layout.placed : []).find((x) => x && x.id === node.panelId);
      const values = e ? placedSiteValues(e) : null;
      return values ? { values, write: {}, from } : null;
    }
    const values = {};
    const write = {};
    const there = pageParts(site?.layout || null);
    const now = pageParts(safe(() => arr.layout(), null)) || [];
    // Its place: only when the ready-made layout is a page with it on, at a place this page has.
    if (there && there.includes(node.panelId) && there.indexOf(node.panelId) < now.length) values[PAGE_ORDER_KEY] = there.indexOf(node.panelId) + 1;
    const got = typeof startOf === 'function' ? safe(() => startOf(node.panelId), null) : null;
    const h = got?.state?.[PAGE_HEIGHT_KEY];
    const started = PAGE_HEIGHTS.includes(Number(h));
    values[PAGE_HEIGHT_KEY] = pageHeightOf(h);
    write[PAGE_HEIGHT_KEY] = started ? Number(h) : null;
    return { values, write, from: got ? { key: got.key, label: got.label } : from };
  }

  const profile = safe(() => arr.profile(), null);
  add({ id: ROOT_ID, label: profile?.name || 'This dashboard', kind: 'dashboard' });
  const layout = safe(() => arr.layout(), null);
  const parts = pageParts(layout);
  if (parts) {
    // (step 4) Laid out as a page: its parts in page order, straight under the dashboard; an empty slot is no part.
    // Numbered among the FILLED slots (a part that would not start is still a part on the page, so it keeps its number).
    parts.forEach((id, i) => { if (recById.has(id)) addPanel(recById.get(id), ROOT_ID, 1, null, { pagePart: i + 1, of: parts.length }); });
  }
  if (layout && Array.isArray(layout.slots)) {
    const p = preset(layout.preset);
    if (!parts) layout.slots.forEach((slotId, i) => {
      const rec = slotId ? recById.get(slotId) : null;
      const cellId = `cell:${i}`;
      add({ id: cellId, parent: ROOT_ID, depth: 1, kind: 'cell',
        label: `Cell ${i + 1} of ${layout.slots.length}${rec ? '' : ' (empty)'}`, cell: i, preset: p.label });
      if (rec) addPanel(rec, cellId, 2);
    });
    const placed = safe(() => arr.placed(), []) || [];
    for (const where of ['overlay', 'screen', 'scene']) {
      const here = placed.filter((e) => e && e.id && (e.place || 'screen') === where && recById.has(e.id));
      if (!here.length) continue;
      const gid = `place:${where}`;
      add({ id: gid, parent: ROOT_ID, depth: 1, kind: 'group', label: PLACE_LABELS[where] || where, place: null });
      for (const e of here) addPanel(recById.get(e.id), gid, 2, where);
    }
  } else {
    const stage = safe(() => arr.stageRec(), null);
    if (stage && recById.has(stage.id)) addPanel(recById.get(stage.id), ROOT_ID, 1);
  }
  // (Edit step 4, 2026-11-26) Anything else edit mode edits that no slot or placement holds: the mirror and the corner clock.
  for (const r of recs) {
    if (r && r.id && r.id !== ROOM_PANEL_ID && r.id !== BACKGROUND_PANEL_ID && !nodes.has(nodeIdFor(r.id))) addPanel(r, ROOT_ID, 1);
  }
  const roomRec = recById.get(ROOM_PANEL_ID);
  if (roomRec) addPanel(roomRec, ROOT_ID, 1);
  // (B1, 2026-11-26) The dashboard's background, a row like a panel's: what is behind every panel, and its settings.
  const bgRec = recById.get(BACKGROUND_PANEL_ID);
  if (bgRec) addPanel(bgRec, ROOT_ID, 1);
  // (step 3) "Words on this screen", last, only when it has something in it.
  if (words) {
    const here = safe(() => words.screen(), []) || [];
    if (here.length) {
      add({ id: WORDS_GROUP_ID, parent: ROOT_ID, depth: 1, kind: 'wordsgroup', label: 'Words on this screen' });
      for (const w of here) add({ id: w.id, parent: WORDS_GROUP_ID, depth: 2, label: w.label, kind: 'sitewords', owner: null, words: w.words });
    }
  }
  return { root: nodes.get(ROOT_ID), nodes, list };
}

/** Which row edit mode's choice is (`arr.editing()`: { id, target }); a `whole` target is its panel's row. Null: none. */
export function nodeForEditing(tree, editing) {
  if (!tree || !editing || !editing.id) return null;
  const panel = tree.nodes.get(nodeIdFor(editing.id));
  if (!panel) return null;
  if (!editing.target || editing.target === panel.wholeId) return panel.id;
  const part = tree.nodes.get(nodeIdFor(editing.id, editing.target));
  return part ? part.id : panel.id;
}
