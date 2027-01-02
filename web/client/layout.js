// layout.js — how a screen is ARRANGED. The one thing the composer and the kiosk must
// agree on, so it lives in neither of them.
//
// A layout is a preset plus a slot assignment:
//
//     { preset: 'quad', slots: ['<moduleId>', '<moduleId>', null, '<moduleId>'] }
//
// Slots hold MODULE INSTANCE IDs, not types, because one screen can hold two of the same
// module (two photo panels pointed at different folders) and they must stay distinct.
// A null slot renders empty — a half-built arrangement is a normal state to be in, not an
// error, and the composer should never refuse to save one.
//
// The kiosk falls back to its original one-module-at-a-time stage when a profile has no
// layout, so every screen that existed before this file keeps working untouched.

export const PRESETS = [
  { id: 'full',  label: 'Full screen', slots: 1, cols: '1fr',     rows: '1fr' },
  { id: 'side',  label: 'Side by side', slots: 2, cols: '1fr 1fr', rows: '1fr' },
  { id: 'stack', label: 'Stacked',      slots: 2, cols: '1fr',     rows: '1fr 1fr' },
  { id: 'quad',  label: 'Four up',      slots: 4, cols: '1fr 1fr', rows: '1fr 1fr' },
  { id: 'main',  label: 'Main + two',   slots: 3, cols: '2fr 1fr', rows: '1fr 1fr',
    // slot 0 spans both rows of the left column; 1 and 2 stack on the right.
    areas: ['1 / 1 / 3 / 2', '1 / 2 / 2 / 3', '2 / 2 / 3 / 3'] },
  // *** MORE WAYS TO ARRANGE A DASHBOARD (Mike, 2026-10-02: "an easy way to change the layout of any
  // dashboard. Probably more choices for layouts"). *** The four he named, and no more, argued:
  //   three   Three across: three things of equal weight side by side (a clock, the weather, photos) --
  //           the one arrangement of three that `main` cannot make, because `main` always favours one.
  //   twoone  Two over one: two small things above a wide one (two games over a video).
  //   onethree One over three: the wide thing first (the photos), three small ones under it.
  //   strip   Big + side strip: one large panel and three small ones stacked beside it -- the TV layout,
  //           a picture with a column of controls.
  // AGAINST MORE (six up, a 3x3): every preset is a stop in the menu's Layout list and a button in the
  // composer, and a sixth or ninth of a 10-inch tablet is too small to read across a room; free placement
  // (the editor) is there for anything the grid cannot do. AGAINST FEWER: the three-panel and four-panel
  // shapes people ask for were not makeable at all -- `quad` and `main` were the only multi-panel answers.
  // Areas are grid-area shorthand: row-start / column-start / row-end / column-end.
  { id: 'three', label: 'Three across', slots: 3, cols: '1fr 1fr 1fr', rows: '1fr' },
  { id: 'twoone', label: 'Two over one', slots: 3, cols: '1fr 1fr', rows: '1fr 1fr',
    areas: ['1 / 1 / 2 / 2', '1 / 2 / 2 / 3', '2 / 1 / 3 / 3'] },
  { id: 'onethree', label: 'One over three', slots: 4, cols: '1fr 1fr 1fr', rows: '2fr 1fr',
    areas: ['1 / 1 / 2 / 4', '2 / 1 / 3 / 2', '2 / 2 / 3 / 3', '2 / 3 / 3 / 4'] },
  { id: 'strip', label: 'Big + side strip', slots: 4, cols: '3fr 1fr', rows: '1fr 1fr 1fr',
    areas: ['1 / 1 / 4 / 2', '1 / 2 / 2 / 3', '2 / 2 / 3 / 3', '3 / 2 / 4 / 3'] },
  // *** A PAGE THAT SCROLLS (row 2.127, Mike 2026-10-25: "A page is really just a dashboard with a scroll bar"). *** The
  // parts stack in one column, each as tall as its own "Height on the page" (PAGE_HEIGHT_KEY, a panel setting), and
  // the stage scrolls. An empty slot takes no room. EIGHT parts, argued: a home page's sections today are five or six
  // (Messages, Your people, Recommended and the rest); eight leaves room without a page so long a switch walk through it
  // becomes a chore. Step 1 of the shape in the notes: editing a page with the scene editor's handles comes next.
  { id: 'page', label: 'A page that scrolls', slots: 8, cols: '1fr', rows: 'auto', page: true },
];

// How tall a part of a page is, in percent of the screen's height: a quarter to all of it. Half by default - two parts
// to a screen, so a page reads as a page and not as one panel at a time.
export const PAGE_HEIGHT_KEY = 'pageHeight';
export const PAGE_HEIGHTS = Object.freeze([25, 33, 50, 75, 100]);
export const PAGE_HEIGHT_DEFAULT = 50;
/** A height a page part may have (percent of the screen), the default for anything else. PURE. */
export const pageHeightOf = (v) => (PAGE_HEIGHTS.includes(Number(v)) ? Number(v) : PAGE_HEIGHT_DEFAULT);
export const isPagePreset = (id) => !!PRESETS.find((p) => p.id === id)?.page;
export const PAGE_HEIGHT_FIELD = Object.freeze({
  key: PAGE_HEIGHT_KEY, label: 'Height on the page', kind: 'choice', level: 'standard', default: PAGE_HEIGHT_DEFAULT,
  options: [{ value: 25, label: 'A quarter of the screen' }, { value: 33, label: 'A third' }, { value: 50, label: 'Half' },
    { value: 75, label: 'Three quarters' }, { value: 100, label: 'The whole screen' }],
  note: 'On a dashboard laid out as a page that scrolls.',
});

export const DEFAULT_PRESET = 'full';

export function preset(id) {
  return PRESETS.find((p) => p.id === id) || PRESETS.find((p) => p.id === DEFAULT_PRESET);
}

export function slotCount(id) { return preset(id).slots; }

// *** HOW BIG EACH COLUMN AND ROW IS (row 2.878, 2026-12-29). *** `layout.sizes`: { <preset>: { cols: [75, 25], rows: [...] } }, in percent. One set
// for each layout, so trying another and coming back finds the sizes as they were left. Absent: the layout's own, as it always was.
// THE LEAST A PANEL IS SQUEEZED TO, in percent: about 150 pixels of a tablet, where a button and a few words still fit.
export const LEAST_SHARE = 12;
/** '2fr 1fr' as percents. PURE. */
export function tracksOf(css) {
  const n = String(css || '').trim().split(/\s+/).map((t) => parseFloat(t) || 1);
  const all = n.reduce((a, b) => a + b, 0);
  return n.map((v) => Math.round((v / all) * 1000) / 10);
}
const goodShares = (l, n) => Array.isArray(l) && l.length === n && l.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 100);
/** The sizes a layout is drawn at: its own, or what somebody chose: { cols, rows } in percent. PURE. */
export function gridSizes(layout) {
  const p = preset(layout && layout.preset);
  const own = { cols: tracksOf(p.cols), rows: tracksOf(p.rows) };
  const s = layout && layout.sizes && typeof layout.sizes === 'object' ? layout.sizes[p.id] : null;
  return { cols: goodShares(s?.cols, own.cols.length) ? s.cols.slice() : own.cols, rows: goodShares(s?.rows, own.rows.length) ? s.rows.slice() : own.rows };
}
const asPreset = (p, s) => JSON.stringify(s) === JSON.stringify({ cols: tracksOf(p.cols), rows: tracksOf(p.rows) });
/** Every saved set of sizes that fits its layout and differs from the layout's own, or null. PURE. */
export function normalizeSizes(sizes) {
  const out = {};
  for (const p of PRESETS) {
    if (p.page || !sizes || typeof sizes !== 'object' || !sizes[p.id]) continue;
    const s = gridSizes({ preset: p.id, sizes });
    if (!asPreset(p, s)) out[p.id] = s;
  }
  return Object.keys(out).length ? out : null;
}
/** A layout with new sizes for the layout it is in (null: the layout's own again). Anything else on it is kept. PURE. */
export function withSizes(layout, sizes) {
  const next = { ...(layout || {}) };
  const all = { ...(next.sizes && typeof next.sizes === 'object' ? next.sizes : {}) };
  const id = preset(next.preset).id;
  if (sizes) all[id] = sizes; else delete all[id];
  const clean = normalizeSizes(all);
  if (clean) next.sizes = clean; else delete next.sizes;
  return next;
}

// *** WHO DECIDES THE SIZES WHILE NOBODY HAS SET THEM (Mike, 2027-01-02). *** Absent: the panels share the room by what is in them (panel_give.js), his choice
// of the usual. `layout.share: 'equal'`: each keeps the layout's own portion, as every dashboard did before. Sizes set by hand win over both.
export const SHARE_EQUAL = 'equal';
/** 'hand' | 'equal' | 'fit': where this layout's sizes come from. PURE. */
export const shareOf = (layout) => (normalizeSizes(layout?.sizes)?.[preset(layout?.preset).id] ? 'hand' : layout?.share === SHARE_EQUAL ? 'equal' : 'fit');
/** A layout whose panels keep equal portions, or share by what is in them. PURE. */
export function withShare(layout, equal) {
  const next = { ...(layout || {}) };
  if (equal) next.share = SHARE_EQUAL; else delete next.share;
  return next;
}

// *** PANELS THAT SHARE ONE PLACE, AS TABS (row 2.878, 2026-12-29). *** `layout.tabs`: [[id, id, ...], ...]. A list belongs to whichever slot holds one
// of its ids, and that one is in front. By id and not by slot number, so a panel moved to another slot, or another layout tried, takes its tabs along.
/** The lists that can be trusted: known ids, each in one list, with no more than one of a list in a slot and none placed freely. PURE. */
export function normalizeTabs(raw, valid, slots = [], placed = new Set()) {
  const used = new Set(), out = [];
  for (const g of Array.isArray(raw) ? raw : []) {
    let front = false;
    const ids = [];
    for (const id of Array.isArray(g) ? g : []) {
      if (typeof id !== 'string' || !valid.has(id) || used.has(id) || placed.has(id)) continue;
      if (slots.includes(id)) { if (front) continue; front = true; }
      used.add(id); ids.push(id);
    }
    if (ids.length > 1) out.push(ids);
  }
  return out;
}
/** The ids sharing the place `id` is in, itself among them, in order; [] when it has it to itself. PURE. */
export const tabsOf = (layout, id) => (id && Array.isArray(layout?.tabs) ? layout.tabs.find((g) => Array.isArray(g) && g.includes(id)) || [] : []);
/** The one of them in a slot, or null. PURE. */
export const tabInFront = (layout, id) => tabsOf(layout, id).find((x) => (layout.slots || []).includes(x)) || null;
/** A layout with `id` in no list, and still wherever else it was. PURE. */
export function withoutTab(layout, id) {
  const next = { ...(layout || {}) }, tabs = (Array.isArray(next.tabs) ? next.tabs : []).filter(Array.isArray).map((g) => g.filter((x) => x !== id)).filter((g) => g.length > 1);
  if (tabs.length) next.tabs = tabs; else delete next.tabs;
  return next;
}
/** A layout with `id` behind `front`: out of the slot it was in, and last of the tabs there. PURE. */
export function withTab(layout, front, id) {
  if (!front || !id || front === id) return { ...(layout || {}) };
  const next = withoutTab(layout, id), tabs = (next.tabs || []).map((g) => [...g]), at = tabs.find((g) => g.includes(front));
  if (at) at.push(id); else tabs.push([front, id]);
  return { ...next, slots: (Array.isArray(next.slots) ? next.slots : []).map((s) => (s === id ? null : s)), tabs };
}

// Bring any stored layout into a shape the renderer can trust:
//   * an unknown preset falls back to the default rather than blanking the screen;
//   * the slot list is padded/truncated to the preset's slot count;
//   * a module that has since been REMOVED from the profile is dropped (its id no longer
//     resolves, and rendering a dangling reference is how a kiosk ends up blank);
//   * a module appearing twice keeps only its first slot — one instance cannot be mounted
//     into two places at once.
export function normalizeLayout(layout, validIds = []) {
  const valid = new Set(validIds);
  const p = preset(layout && layout.preset);
  const seen = new Set();
  const slots = [];
  const raw = Array.isArray(layout && layout.slots) ? layout.slots : [];
  for (let i = 0; i < p.slots; i++) {
    const id = raw[i];
    if (id && valid.has(id) && !seen.has(id)) { seen.add(id); slots.push(id); }
    else slots.push(null);
  }
  const out = { preset: p.id, slots };
  // OUT OF THE SWITCH LAP, FOR A PANEL IN A GRID SLOT (Mike, 2026-11-30: "yes to the scan option"). The ids of slot
  // panels somebody left out; a placed panel says it on its own entry (`scan`), a slot is only an id, so the grid
  // keeps the list. Absent unless somebody chose (every slot is in the lap by default), and only ids in a slot now.
  const outRaw = Array.isArray(layout && layout.outOfScan) ? layout.outOfScan : [];
  const outOfScan = [...new Set(outRaw.filter((id) => typeof id === 'string' && slots.includes(id)))];
  if (outOfScan.length) out.outOfScan = outOfScan;
  // STAGE R (2026-09-30): the second placement kind and the scene, kept ONLY when present, so a
  // layout without them is byte-for-byte what it always was (every saved screen, every signature the
  // 09-12 watch compares, every suite that deep-compares a layout).
  const placed = normalizePlaced(layout && layout.placed, valid, seen);
  if (placed.length) out.placed = placed;
  const scene = normalizeScene(layout && layout.scene);
  if (scene) out.scene = scene;
  const sizes = normalizeSizes(layout && layout.sizes);
  if (sizes) out.sizes = sizes;
  if (layout && layout.share === SHARE_EQUAL) out.share = SHARE_EQUAL;
  const tabs = normalizeTabs(layout && layout.tabs, valid, slots, new Set(placed.map((e) => e.id)));
  if (tabs.length) out.tabs = tabs;
  return out;
}

// Has anyone actually arranged anything? An all-empty layout is treated as "no layout",
// so saving a preset and then walking away doesn't leave a blank kiosk.
// STAGE R: a module PLACED freely counts, so a screen whose only modules are placed in the scene is
// a real layout -- before this it resolved to "no layout" and fell back to the one-at-a-time stage.
export function isArranged(layout) {
  if (!layout) return false;
  if (Array.isArray(layout.slots) && layout.slots.some(Boolean)) return true;
  return Array.isArray(layout.placed) && layout.placed.some((p) => p && p.id);
}

// =====================================================================================================
// *** FREE PLACEMENT (step 6 Stage R, Mike 2026-09-30: "free placement is back"). ***
//
// Beside the snapped grid, a layout may carry `placed`: modules placed freely, each with a PLACE --
//
//   { id, place: 'scene' | 'screen' | 'overlay', x, y, w?, h?, scale?, rot?, layer?, surface?, slot?,
//     shown?, locked?, opens?, scan? }  (`opens`: another dashboard's id -- pressing this one shows it, row 2.38;
//                                        `scan`: in the switch lap or not -- see normalizePlacedEntry)
//
//   scene    in the dashboard's scene (the room): in one of the room's slots (`slot`, a recipe item's
//            id), or at x/y on a surface (`surface`: back / left / right wall, floor).
//   screen   flat, above the scene and the grid, below overlays.
//   overlay  pinned above everything but the bar and the menus (Design: "it takes the scan first").
//
// x/y are the CENTRE, in percent of the dashboard (Design's stage percent); w/h are percent too;
// `scale` is percent (100 = as drawn); `rot` degrees, wrapped into [-180, 180); `layer` orders things
// WITHIN their place. The same ranges `edit_model.js` edits with (EDIT_DEFAULTS.limits), so a value the
// edit windows produce is never clamped differently here.
//
// And optionally `scene`: `{ kind: 'room', preset?, recipe? }` (Design's model, room-is-the-screen §1:
// `{ kind: 'room', recipe } | { kind: 'ground', theme } | { kind: 'plain' }`).
//
// *** ONE PLACE PER INSTANCE. *** A module in a slot is not also placed (the slot wins, because it was
// the older decision), and one placed twice keeps its first entry -- the same rule the slots follow.

export const PLACES = Object.freeze(['scene', 'screen', 'overlay']);

// *** THE HUD PAIR (2026-10-03, named once). *** A camera or a clock that no slot and no placement holds is not a
// panel waiting for a home: the camera is the corner mirror and the clock is the corner clock (arrangement.js
// `partition`). `resolveLayout` and `withPreset` below never treat one as spare, and "Over the dashboard"
// (home_profile.js `addAsOverlay`) puts one in its corner by leaving it unplaced. One list, so the three agree.
export const HUD_TYPES = Object.freeze(['camera', 'clock']);
const isHud = (m) => !!m && HUD_TYPES.includes(m.type);
export const PLACE_SURFACES = Object.freeze(['back', 'left', 'right', 'floor']);

// *** EVERY NUMBER HERE IS A DEFAULT, NOT A RULE (Rule 1). *** Applied at render time only, never
// written into a saved layout, so changing one later changes every screen that did not choose. x/y 50
// and scale 100, rot 0, layer 0 are edit_model.js's own defaults. w/h 30 is Code's: big enough to read
// a panel on a TV across a room, small enough that a newly placed module does not cover the screen.
// On Mike's list.
export const PLACED_DEFAULTS = Object.freeze({
  x: 50, y: 50, w: 30, h: 30, scale: 100, rot: 0, layer: 0, surface: 'back',
});

const LIMITS = { x: [0, 100], y: [0, 100], w: [1, 100], h: [1, 100], scale: [10, 400], layer: [0, 99] };
const round1 = (v) => Math.round(v * 10) / 10;
function num(key, v) {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  if (key === 'rot') return round1((((n + 180) % 360) + 360) % 360 - 180);
  const [lo, hi] = LIMITS[key];
  return key === 'layer' ? Math.max(lo, Math.min(hi, Math.round(n))) : round1(Math.max(lo, Math.min(hi, n)));
}

/** One placed entry, with only the keys it may carry; null if it has no id. Ids are not checked here. */
export function normalizePlacedEntry(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;
  const e = { id: String(raw.id), place: PLACES.includes(raw.place) ? raw.place : 'screen' };
  for (const k of ['x', 'y', 'w', 'h', 'scale', 'rot', 'layer']) {
    const v = num(k, raw[k]);
    if (v !== undefined) e[k] = v;
  }
  if (PLACE_SURFACES.includes(raw.surface)) e.surface = raw.surface;
  if (typeof raw.slot === 'string' && raw.slot) e.slot = raw.slot;
  if (raw.shown === false) e.shown = false;
  if (raw.locked === true) e.locked = true;
  // Mike's list 09-30 (Scoreboard item 5): whether this placed module is a stop in the switch lap. true / false
  // is somebody's choice; absent is the default for its place (arrangement.js `scanOff`: an overlay is in the
  // lap, first -- Design's rule -- unless its module declares `overlayScan: 'skip'`, as the scoreboard does).
  if (typeof raw.scan === 'boolean') e.scan = raw.scan;
  // ROW 2.38: a placed module can be a DOOR -- pressing it shows another dashboard (`opens`: its id).
  // Kept as data on the placement, not on the module's own settings: what pressing a thing does HERE is
  // the layout's, the way where it sits is (the map editor edits layouts).
  const opens = typeof raw.opens === 'string' ? raw.opens.trim() : '';
  if (opens && opens.length <= OPENS_MAX) e.opens = opens;
  return e;
}
// An id, not prose: long enough for any id the server makes, short enough that junk is dropped.
export const OPENS_MAX = 200;

/** The placed list, against the ids that exist; `taken` is the slots' ids (the slot wins). */
export function normalizePlaced(list, validIds = null, taken = new Set()) {
  if (!Array.isArray(list)) return [];
  const valid = validIds instanceof Set ? validIds : validIds ? new Set(validIds) : null;
  const seen = new Set(taken);
  const out = [];
  for (const raw of list) {
    const e = normalizePlacedEntry(raw);
    if (!e || seen.has(e.id) || (valid && !valid.has(e.id))) continue;
    seen.add(e.id);
    out.push(e);
  }
  return out;
}

/** The dashboard's scene, or null for "none" (today's screen: the theme's own backdrop). */
// WHAT A PLACE'S SCROLLING SIGNS SHOW (2026-12-27, row 2.864; the concert stage's two): `scene.signs` { shows?, words? }, beside the
// recipe and not in it, so choosing it does not make a copy of the place. Nothing saved is the stage's own words. The typed words
// are kept while another choice shows. 80 letters: a pass at the sign's 10 columns a second is then about 50 seconds.
export const SIGN_SHOWS = Object.freeze(['clock', 'weather', 'words']);
export const SIGN_WORDS_MAX = 80;
export function normalizeSigns(v) {
  if (!v || typeof v !== 'object') return null;
  const words = typeof v.words === 'string' ? v.words.replace(/\s+/g, ' ').trim().slice(0, SIGN_WORDS_MAX) : '';
  const out = { ...(SIGN_SHOWS.includes(v.shows) ? { shows: v.shows } : {}), ...(words ? { words } : {}) };
  return Object.keys(out).length ? out : null;
}
// WHAT IS PAINTED BEHIND A DASHBOARD (2026-12-31, row 2.878): `scene.paint`, panel_behind.js's keys, beside the recipe as the signs are. Only their shape is seen to here:
// what they mean, and whether a drawing can be read, is behindOf's. A drawing is let be smaller here than behind a panel: this row is read again with each of the screen's settings.
export const PAINT_DRAWING_MOST = 60000;      // letters. A drawing of some fifty shapes is about ten thousand
export function normalizePaint(v) {
  if (!v || typeof v !== 'object') return null;
  const out = {};
  for (const k of ['behindKind', 'behindColor', 'behindColor2', 'behindWay', 'behindStuff', 'behindShade', 'behindPick']) if (typeof v[k] === 'string' && v[k] && v[k].length <= 40) out[k] = v[k];
  if (v.behindDrawing && typeof v.behindDrawing === 'object') { const d = JSON.stringify(v.behindDrawing); if (d.length <= PAINT_DRAWING_MOST) out.behindDrawing = JSON.parse(d); }
  return Object.keys(out).length ? out : null;
}
export function normalizeScene(scene) {
  if (!scene || typeof scene !== 'object') return null;
  if (scene.kind === 'room') {
    const s = { kind: 'room' };
    if (typeof scene.preset === 'string' && scene.preset) s.preset = scene.preset;
    if (scene.recipe && typeof scene.recipe === 'object') s.recipe = JSON.parse(JSON.stringify(scene.recipe));
    const signs = normalizeSigns(scene.signs);
    if (signs) s.signs = signs;
    const paint = normalizePaint(scene.paint);
    if (paint) s.paint = paint;
    return s;
  }
  // 2026-10-02: the 3D room (room3d.js), on the same terms as the room -- a preset or its own recipe --
  // plus the one option it has that a person sets per dashboard: whether its camera drifts (off unless
  // 'on'; room3d.js argues why). Nothing else rides along.
  if (scene.kind === 'room3d') {
    const s = { kind: 'room3d' };
    if (typeof scene.preset === 'string' && scene.preset) s.preset = scene.preset;
    if (scene.recipe && typeof scene.recipe === 'object') s.recipe = JSON.parse(JSON.stringify(scene.recipe));
    if (scene.options && scene.options.drift === 'on') s.options = { drift: 'on' };
    return s;
  }
  if (scene.kind === 'plain') return { kind: 'plain' };
  if (scene.kind === 'ground') return typeof scene.theme === 'string' ? { kind: 'ground', theme: scene.theme } : { kind: 'ground' };
  return null;
}

// *** "ASK NIMROD" IS ON THE BAR NOW (Mike, 2026-12-24: "always above your home page, like really big ... it's in the way of
// everything"). *** Your people was made with a box over it, 36% by 11% of the window: right for a phone, huge on a monitor.
// New ones are made with it hidden (dashboards.js `people`). One made before then is drawn hidden too, but only while that box
// is exactly as the site put it: one somebody moved, resized or showed again (the editor then writes its scale, turn and
// layer) is theirs. Nothing saved is changed.
export const HELPER_SPOT = Object.freeze({ x: 80, y: 83, w: 36, h: 11 });
export function putHelperAway(placed, modules = []) {
  const helpers = new Set(modules.filter((m) => m && m.type === 'helper').map((m) => m.id));
  return placed.map((e) => (helpers.has(e.id) && e.place === 'overlay' && e.scan === false && !('shown' in e)
    && ['scale', 'rot', 'layer'].every((k) => !(k in e)) && Object.entries(HELPER_SPOT).every(([k, v]) => e[k] === v)
    ? { ...e, shown: false } : e));
}

/** A placed entry with every default filled, for drawing. Nothing here is ever saved. */
export function placedGeometry(entry) {
  const e = entry || {};
  const g = { ...PLACED_DEFAULTS };
  for (const k of ['x', 'y', 'w', 'h', 'scale', 'rot', 'layer']) if (typeof e[k] === 'number') g[k] = e[k];
  if (PLACE_SURFACES.includes(e.surface)) g.surface = e.surface;
  return g;
}

// =====================================================================================================
// *** OVER THE DASHBOARD (Mike, 2026-10-03: "Where are the overlays? I'd like to make a dashboard that's full
// screen photos with a small clock overlay somewhere."). *** Any module can be put OVER a dashboard instead of
// in it: a small floating panel in a corner (place 'overlay': the layer above every panel, below the bar), the
// same thing the scoreboard's "Show as overlay" makes (arrangement.js "A PANEL ASKS TO FLOAT"), offered for
// everything from Home's Add tray and the Modules library. home_profile.js re-exports this for Home.
//   THE CLOCK AND THE CAMERA ARE THE EXCEPTION, ON PURPOSE: each already has a way to sit over a dashboard --
//   the corner clock and the corner mirror (HUD_TYPES) -- small, with no panel chrome, on a backing checked for
//   contrast over pure white and pure black in every theme (dev/clock_hud_contrast_test.html). A clock as a
//   floating PANEL would be a second, worse version of the same thing (a box with a panel's background, sized by
//   somebody pressing Smaller). So "over the dashboard" for these two means "unplaced": `hud` says so and the
//   caller leaves the layout alone.
// Every number is a starting point (Rule 1); the Transform window, the Move / Smaller buttons and edit mode put
// an overlay anywhere at any size, so none is a setting of its own:
//   OVERLAY_SIZE 24 x 26   the scoreboard's float (modules/scoreboard.js FLOAT_DEFAULTS), so every overlay
//                          starts the same size: big enough to read across a room on a TV, a quarter of the
//                          width, so the panel under it is mostly still seen.
//   OVERLAY_MARGIN 2       % from the screen's edge: clear of the edge on a TV that overscans, close enough to
//                          read as "in the corner".
//   OVERLAY_CORNERS        top right first, then top left, bottom right, bottom left: the top corners first
//                          because the bar is along the bottom (it floats over the panels and would cover a
//                          bottom overlay while it is up); top right before top left because that is where a
//                          phone or a TV puts its time and status. A corner another overlay (or the corner
//                          clock / mirror, `avoid`) already uses is skipped, so a second overlay does not sit on
//                          the first; with all four taken they go round again.
//   scan: false            OUT OF THE SWITCH LAP unless somebody puts it in. Argued (arrangement.js `scanOff`
//                          has the scoreboard's half): FOR -- what people put over a dashboard is something to
//                          GLANCE at (a clock, a score, the weather); on a one-switch lap a stop nobody presses
//                          costs a press on every lap, and an overlay otherwise takes the lap's FIRST stop, so the
//                          first press of the day would land on it. AGAINST -- an overlay that IS a control (a
//                          button, a door) then needs one more choice to reach by switch. That choice is one row:
//                          the ⚙ menu's "In the switch scan" on the overlay's tab; a pointer presses it directly.
// =====================================================================================================
export const OVERLAY_SIZE = Object.freeze({ w: 24, h: 26 });
export const OVERLAY_MARGIN = 2;
export const OVERLAY_CORNERS = Object.freeze(['tr', 'tl', 'br', 'bl']);

/** The centre of a `size` box in `corner` ('tr' | 'tl' | 'br' | 'bl'), in % of the dashboard. */
export function overlaySpot(corner, size = OVERLAY_SIZE) {
  const right = corner === 'tr' || corner === 'br';
  const bottom = corner === 'br' || corner === 'bl';
  const x = right ? 100 - OVERLAY_MARGIN - size.w / 2 : OVERLAY_MARGIN + size.w / 2;
  const y = bottom ? 100 - OVERLAY_MARGIN - size.h / 2 : OVERLAY_MARGIN + size.h / 2;
  return { x: round1(x), y: round1(y) };
}

/** Which corner a placed entry's centre is nearest ('tr' | 'tl' | 'br' | 'bl'). */
export function cornerOf(entry) {
  const x = typeof entry?.x === 'number' ? entry.x : PLACED_DEFAULTS.x;
  const y = typeof entry?.y === 'number' ? entry.y : PLACED_DEFAULTS.y;
  return `${y >= 50 ? 'b' : 't'}${x >= 50 ? 'r' : 'l'}`;
}

/**
 * A module OVER the dashboard. Pure. Returns `{ layout, hud, entry }`:
 *   hud    'clock' | 'camera' for the HUD pair (above): the layout comes back as it was (the module is left
 *          unplaced, which IS the corner clock / mirror), and `entry` is null.
 *   entry  otherwise, the overlay entry added: place 'overlay', the first free corner, OVERLAY_SIZE, scan false.
 * A `null` layout (the one-at-a-time stage) has nothing to float over: it comes back null, with no entry, and
 * the caller adds the module as it would any other. A module the layout already holds is left where it is.
 * `avoid`: corners in use by something that is not in `layout.placed` (the corner clock's, the mirror's).
 */
// Modules that go over the WHOLE dashboard when added over it (row 2.104: Overlays, whose cat and fireflies are drawn
// across the screen and take no press), rather than into a free corner.
export const FULL_OVERLAY_TYPES = Object.freeze(['overlays']);
export function addAsOverlay(layout, id, { type = null, avoid = [] } = {}) {
  if (type && HUD_TYPES.includes(type)) return { layout, hud: type, entry: null };
  if (!layout || !id) return { layout, hud: null, entry: null };
  const L = JSON.parse(JSON.stringify(layout));
  const held = [...(Array.isArray(L.slots) ? L.slots : []), ...(Array.isArray(L.placed) ? L.placed : []).map((p) => p && p.id)];
  if (held.includes(id)) return { layout: L, hud: null, entry: null };
  const overlays = (Array.isArray(L.placed) ? L.placed : []).filter((p) => p && p.place === 'overlay');
  const taken = new Set([...overlays.map(cornerOf), ...(Array.isArray(avoid) ? avoid : [])]);
  const corner = OVERLAY_CORNERS.find((c) => !taken.has(c)) || OVERLAY_CORNERS[overlays.length % OVERLAY_CORNERS.length];
  const entry = type && FULL_OVERLAY_TYPES.includes(type)
    ? { id, place: 'overlay', x: 50, y: 50, w: 100, h: 100, scan: false }
    : { id, place: 'overlay', ...overlaySpot(corner), ...OVERLAY_SIZE, scan: false };
  L.placed = [...(Array.isArray(L.placed) ? L.placed : []), entry];
  return { layout: L, hud: null, entry };
}

/**
 * *** WHICH KIND OF CHANGE IS THIS -- AND SO, CAN IT BE APPLIED IN PLACE? ***
 *
 * The 09-12 stale-layout watch (kiosk.js) reloads the screen whenever the saved layout differs from
 * the one it booted with. With free placement, every saved drag, typed X or snap would be such a
 * difference -- the screen would reload under somebody's finger on every move (the step 6 plan's
 * third breaker). So:
 *
 *   'none'       the same layout.
 *   'placement'  only `placed` differs (a module moved, changed place, was added or removed from the
 *                free placement), and the screen stays arranged: applied IN PLACE (arrangement.js
 *                `applyPlaced`) -- the moved module moves, nothing else is touched, nothing reloads.
 *   'grid'       anything else: the preset, the slots, the scene, or the screen going from arranged to
 *                the one-at-a-time stage (or back). Today's behaviour, whatever the caller did before.
 *
 * Compared on the RAW saved values, the same way the watch always compared them, so 'none' is exactly
 * "the two JSON strings are equal" and no Stage 0 check can tell the difference.
 */
export function layoutChange(before, after) {
  const a = before || null, b = after || null;
  if (JSON.stringify(a) === JSON.stringify(b)) return 'none';
  if (isArranged(a) !== isArranged(b)) return 'grid';
  const { placed: pa, ...ra } = a || {};
  const { placed: pb, ...rb } = b || {};
  if (JSON.stringify(ra) !== JSON.stringify(rb)) return 'grid';
  return 'placement';
}

// The CSS a renderer needs for the container and each slot. Kept here so the composer's
// little preview and the real kiosk cannot drift apart.
export function gridStyle(presetId, sizes = null) {
  const p = preset(presetId);
  // A page: one column of parts as tall as each says (the cells carry their heights), and the stage scrolls.
  if (p.page) return 'display:grid;grid-template-columns:1fr;grid-auto-rows:auto;align-content:start;overflow-y:auto;overflow-x:hidden;';
  // `sizes`: the layout's own `sizes`. Written as the preset's words when nobody has chosen, so an untouched screen is what it always was.
  const s = normalizeSizes(sizes)?.[p.id] || null;
  const fr = (l) => l.map((v) => `${v}fr`).join(' ');
  return `display:grid;grid-template-columns:${s ? fr(s.cols) : p.cols};grid-template-rows:${s ? fr(s.rows) : p.rows};`;
}

export function slotStyle(presetId, i) {
  const p = preset(presetId);
  return p.areas && p.areas[i] ? `grid-area:${p.areas[i]};` : '';
}

/** A page part's cell: its height (percent of the screen); an empty slot takes no room. PURE. */
export function pageCellStyle(height, empty = false) {
  return empty ? 'display:none;' : `height:${pageHeightOf(height)}vh;`;
}

/**
 * *** RESOLVE A SAVED LAYOUT AGAINST THE MODULES THAT ACTUALLY EXIST — AND REPAIR ORPHANS. ***
 *
 * `normalizeLayout` correctly nulls a slot whose module id is gone; it cannot render something
 * that is not there. What it could not know is that downstream, a null slot is skipped
 * silently AND the fallback stage is switched off whenever a layout exists at all. So a module
 * that was still in the profile, but whose slot had been orphaned, rendered NOWHERE — not in
 * its slot, not on the stage.
 *
 * Reported off the live site three ways at once: a Photos panel missing from an arranged
 * screen, an arrangement "not being what renders", and a screen announcing *"This screen's
 * panels were removed"* while its panel sat in the profile, un-removed.
 *
 * Two repairs, and both are repairs rather than preferences:
 *
 *   1. **An orphaned slot gets an unplaced module**, if one is going spare. ONLY slots that
 *      held something and lost it — an intentionally empty slot stays empty, because "three
 *      panels and a gap" is an arrangement somebody may have meant. This fixes corruption
 *      without overriding intent. Camera and clock are never treated as spare: an unplaced one
 *      of those is a HUD overlay by design, not a panel waiting for a home.
 *   2. **An arrangement that resolves to nothing is not an arrangement.** Returning null hands
 *      the caller back to its own no-layout path, which renders the modules that do exist.
 *
 * Lives here rather than in the kiosk because two callers already resolve layouts — the kiosk
 * at boot and again on a screen swap — and a third (`view.js`) renders them. One copy.
 */
export function resolveLayout(saved, modules = [], { spareOk = null } = {}) {
  if (!isArranged(saved) && !roomAlone(saved, modules, { spareOk })) return null;
  const l = normalizeLayout(saved, modules.map((m) => m.id));
  if (l.placed) l.placed = putHelperAway(l.placed, modules);
  const rawSlots = Array.isArray(saved && saved.slots) ? saved.slots : [];
  // Stage R: a module placed freely is placed, so it is never "spare" for an orphaned slot.
  const placed = new Set([...l.slots.filter(Boolean), ...(l.placed || []).map((p) => p.id)]);
  // Nor is one behind a tab: it has a place already.
  const spare = modules.filter((m) => !placed.has(m.id) && !tabInFront(l, m.id) && !isHud(m));
  for (let i = 0; i < l.slots.length && spare.length; i++) {
    if (!l.slots[i] && rawSlots[i]) l.slots[i] = spare.shift().id;
  }
  return l.slots.some(Boolean) || (l.placed && l.placed.length) || roomAlone(l, modules, { spareOk }) ? l : null;
}

/**
 * *** A ROOM WITH NO PANELS IN IT IS STILL A ROOM (row 2.824). *** Its own things open by themselves (room_things.js), so a
 * dashboard can be only a room. True when the scene is a room and no module is waiting to be seen. WITH one waiting (on the
 * dashboard, in no slot, not placed) it is false, and that module gets the one-at-a-time stage as before: a room must not hide
 * a panel. The camera and the clock never wait (they are the corners'), nor does what `spareOk` refuses (`withPreset`). PURE.
 */
export function roomAlone(layout, modules = [], { spareOk = null } = {}) {
  const kind = normalizeScene(layout && layout.scene)?.kind;
  if (kind !== 'room' && kind !== 'room3d') return false;
  return !(modules || []).some((m) => m && !isHud(m) && (typeof spareOk !== 'function' || spareOk(m) !== false));
}

/**
 * *** A SAVED LAYOUT WITH ANOTHER PRESET (the menu's Layout list, 2026-10-02). ***
 *
 * The panels keep their places, in order: slot 0 stays slot 0, and so on. A preset with MORE slots is
 * filled from the modules on this screen that no slot or free placement holds (never the camera or the
 * clock -- unplaced, those are the HUD, `resolveLayout`'s own rule). A preset with FEWER slots keeps the
 * extra ids in the saved list: they render nowhere (`normalizeLayout` reads only the preset's count, and
 * the bar still offers them as unplaced chips), and switching back to a bigger preset puts them back
 * where they were -- so trying a layout costs nothing. Anything else on the layout (`placed`, `scene`)
 * is kept as it was. Pure: returns a new layout, writes nothing.
 *
 * AN ID THAT IS NOT IN `modules` KEEPS ITS SLOT TOO. It is a panel that was removed, or one another device added after this
 * page got its list, and the page cannot tell which. `resolveLayout` shows a spare panel there either way. Emptying the slot
 * here saved that repair, and the new panel lost its place on every device.
 */
// `spareOk(module)`: the host's say on which spare modules may fill a slot (the kiosk leaves out an
// ambient module, which is scenery, not a panel). Absent: every module but the camera and the clock.
export function withPreset(saved, presetId, modules = [], { spareOk = null } = {}) {
  const p = preset(presetId);
  const base = saved && typeof saved === 'object' ? { ...saved } : {};
  const free = new Set((Array.isArray(base.placed) ? base.placed : []).map((e) => e && e.id).filter(Boolean));
  const seen = new Set();
  const slots = [];
  for (const id of Array.isArray(base.slots) ? base.slots : []) {
    if (id && !seen.has(id) && !free.has(id)) { seen.add(id); slots.push(id); }
    else slots.push(null);
  }
  const spare = (modules || []).filter((m) => m && m.id && !seen.has(m.id) && !free.has(m.id) && !isHud(m) && !tabInFront({ ...base, slots }, m.id)
    && (typeof spareOk !== 'function' || (() => { try { return spareOk(m) !== false; } catch { return true; } })()));
  for (let i = 0; i < p.slots && spare.length; i += 1) {
    if (i >= slots.length) slots.push(null);
    if (!slots[i]) { const m = spare.shift(); slots[i] = m.id; seen.add(m.id); }
  }
  while (slots.length < p.slots) slots.push(null);
  // Trailing empties beyond the preset carry nothing worth keeping.
  while (slots.length > p.slots && !slots[slots.length - 1]) slots.pop();
  return { ...base, preset: p.id, slots };
}

// Which modules are placed, and which are left over — the composer shows both.
// (Placed in a slot OR placed freely: both are "on the screen".)
export function placement(layout, modules = []) {
  const l = normalizeLayout(layout, modules.map((m) => m.id));
  const placed = new Set([...l.slots.filter(Boolean), ...(l.placed || []).map((p) => p.id)]);
  return { layout: l, unplaced: modules.filter((m) => !placed.has(m.id)) };
}
