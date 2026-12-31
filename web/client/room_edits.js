// room_edits.js - A DASHBOARD'S ROOM, REARRANGED: move, size, turn round, take out and add its furniture.
// Row 2.110 step 1 (the scene editor). PURE: every function takes a room recipe and returns a new one.
//
// Mike, 2026-10-18: *"There was supposed to be a scene editor that could be used to move/change the objects on the
// themes/rooms/etc. I was going to adjust some things on the themes to make the default versions how I want them."*
// Step 1 is a dashboard's own room (arrangement.js "THE DASHBOARD'S ROOM, EDITED IN PLACE"): what Town's Rearrange
// already does for a Town place (town_edits.js, modules/town.js), on the recipe a dashboard's room is drawn from
// (`layout.scene.recipe`, room_scene.js `normalizeRecipe`). Step 2 is "Copy as the default"; step 3 (the themes' own
// objects) waits on chat and Design.
//
// *** TOWN'S BOUNDS, NOT TOWN'S FUNCTIONS, argued. *** The numbers are town_edits.js's own (imported, so the two editors
// cannot drift): where a wall thing and a floor thing may go, how big or small, how many things. The functions are
// not reused, because a dashboard's room differs from a Town place in three ways that matter (measured 2026-10-21):
//   1. ITS PIECES ARE KNOWN BY ID. A door ("Opens"), a look and the switch's selection all name a piece by its id, and
//      a piece with no id of its own is named by its PLACE in the list (room_doors.js `recipeItemIds`). Town's
//      operations work by index and add pieces with no id - so taking one out would renumber the pieces after it, and
//      a door would move to the wrong piece. Here every piece is given its id before anything changes (`withIds`),
//      and a new piece gets one of its own.
//   2. WHAT STANDS ON THE FLOOR is the renderer's rule (room_scene.js `isFloor`: FURNITURE's own `on`, a cat, a brick
//      build), not town's (which takes everything but a few wall pieces for a wall thing: a cat would be lifted onto
//      the wall, a door dropped onto the floor).
//   3. A ROOM HAS MORE THAN TOWN CAN DRAW: doors, speakers, side walls. Town's `cleanRecipe` keeps only what its flat
//      drawing knows, so it is never run here; nothing is taken out that the person did not take out.
// WHAT IS EDITED: furniture, the cat, and brick builds. A panel's place in the room (a module, a frame, the clock, the
// calendar, a sign) is the placement editor's, not this.
// WALLS (Design's room builder, System18 builders/, 2026-10-24: "Wall things hang on a chosen wall ... The inspector has a
// 'Which wall' choice, and dragging past a corner moves a thing onto the next wall"): a wall thing's x and y are stage
// percent on every wall, and the wall it hangs on is the one its x falls on (room_scene.js `wallAt`, the same rule as
// `wallFor` here). So it moves like anything else, and its wall follows; "Which wall" puts it in the middle of the one
// chosen. It is not TURNED on a side wall: it is drawn through the wall's slant, and a turn on top of that is a shape no
// wall has.
import { FURNITURE, FURNITURE_GROUPS, MOUNT_KINDS, ROOM_SHELLS, furniturePicture } from './room_parts.js';
export { furniturePicture as pieceThumb };
import { DEFAULT_PALETTE } from './color_picker.js';
import { recipeItemIds } from './room_doors.js';
import { defaultsEntry } from './nimrod_defaults.js';
import { heldBy, holdsField } from './room_things.js';
import { WALL_Y, FLOOR_Y, X_RANGE, SCALE_RANGE, SCALE_STEP, RECIPE_MAX_ITEMS } from './town_edits.js';

// One press of "Left or right" or "Nearer or further": Town's Rearrange's step (modules/town.js MOVE_STEP), so a
// person who has rearranged a Town place finds the room moves the same.
export const MOVE_STEP = 4;
// The most things a room may hold: Town's bound (RECIPE_MAX_ITEMS, argued there), counting only what this editor
// adds. A built-in room has at most 11 things.
export const ROOM_MAX_ITEMS = RECIPE_MAX_ITEMS;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round1 = (v) => Math.round(v * 10) / 10;
const copy = (r) => JSON.parse(JSON.stringify(r || {}));

/** Whether the renderer stands it on the floor (room_scene.js `isFloor`, the same rule, without importing the renderer). */
export const standsOnFloor = (it) => (it.kind === 'furniture' ? FURNITURE[it.part]?.on === 'floor'
  : it.kind === 'build' ? true : MOUNT_KINDS[it.kind]?.on === 'floor');
/** Whether this editor edits it: furniture, the cat, a brick build. */
export const isEditablePiece = (it) => !!it && typeof it === 'object' && ['furniture', 'cat', 'build'].includes(it.kind);
const onSideWall = (it) => !standsOnFloor(it) && (it.wall === 'left' || it.wall === 'right');
/** Whether it can be moved here (anything this edits; a wall thing's wall follows it). */
export const isMovable = (it) => isEditablePiece(it);
/** Whether it can be turned (not on a side wall, which draws it through its own slant). */
export const isTurnable = (it) => isEditablePiece(it) && !onSideWall(it);
/** The room's shell (room_parts.js), the renderer's own fallback for an unknown one. */
export const shellOf = (recipe) => ROOM_SHELLS[recipe?.shell] || ROOM_SHELLS.room;
/** Which wall a stage x falls on (room_scene.js `wallAt`, the same rule; the suite checks they agree). PURE. */
export function wallFor(shell, x) {
  const b = shell.back;
  if (shell.left && x < b.l) return 'left';
  if (shell.right && x > b.r) return 'right';
  return 'back';
}
/** The walls a shell has, as "Which wall" options. PURE. */
export function wallOptions(shell) {
  return [...(shell.left ? [{ value: 'left', label: 'The left wall' }] : []), { value: 'back', label: 'The back wall' },
    ...(shell.right ? [{ value: 'right', label: 'The right wall' }] : [])];
}
/** The middle of a wall, as a stage x. PURE. */
const wallMiddle = (shell, wall) => round1(wall === 'left' ? shell.back.l / 2 : wall === 'right' ? (shell.back.r + 100) / 2
  : (shell.back.l + shell.back.r) / 2);

/** The recipe with every item carrying the id it is drawn with, so nothing is renumbered by a change. */
export function withIds(recipe) {
  const r = copy(recipe);
  r.items = Array.isArray(r.items) ? r.items : [];
  const ids = recipeItemIds(r);
  r.items.forEach((it, i) => { if (it && typeof it === 'object' && ids[i]) it.id = ids[i]; });
  return r;
}
const indexOf = (r, id) => recipeItemIds(r).indexOf(id);

/** The item drawn as `id`, or null. */
export function pieceOf(recipe, id) {
  const r = recipe && Array.isArray(recipe.items) ? recipe : null;
  const i = r && id ? indexOf(r, id) : -1;
  return i >= 0 ? r.items[i] : null;
}

const stylesOf = (it) => (it.kind === 'furniture' && Object.hasOwn(FURNITURE, it.part) ? FURNITURE[it.part].styles : null);

const ownColor = (it) => (it.kind === 'furniture' && Object.hasOwn(FURNITURE, it.part) ? FURNITURE[it.part].color || '' : '');

/** A piece's rows, as settings_fields.js fields (edit mode draws them; the switch menu walks them). `shell`: the room's
 * (shellOf), for a wall thing's "Which wall". */
export function pieceFields(it, shell = ROOM_SHELLS.room) {
  if (!isEditablePiece(it)) return [];
  const out = [];
  // "Which wall" (Design's room builder): only for a wall thing, only in a room with more than one wall.
  if (!standsOnFloor(it) && wallOptions(shell).length > 1) {
    out.push({ key: 'wall', label: 'Which wall', kind: 'choice', level: 'essential', default: 'back', options: wallOptions(shell),
      note: 'it goes to the middle of that wall; moving it past a corner moves it onto the next wall too' });
  }
  if (isMovable(it)) {
    const floor = standsOnFloor(it);
    const [lo, hi] = floor ? FLOOR_Y : WALL_Y;
    out.push({ key: 'x', label: 'Left or right', kind: 'number', min: X_RANGE[0], max: X_RANGE[1], step: MOVE_STEP, level: 'essential',
      default: 50, note: '‹ moves it left, › right' });
    out.push(floor
      ? { key: 'y', label: 'Nearer or further', kind: 'number', min: lo, max: hi, step: MOVE_STEP, level: 'essential', default: 90,
        note: '‹ moves it further back, › nearer' }
      : { key: 'y', label: 'Higher or lower', kind: 'number', min: lo, max: hi, step: MOVE_STEP, level: 'essential', default: 30,
        note: '‹ moves it up, › down' });
  }
  out.push({ key: 'size', label: 'Size', kind: 'number', min: SCALE_RANGE[0], max: SCALE_RANGE[1], step: SCALE_STEP, level: 'essential',
    default: 1, note: '1 is its usual size' });
  // ROTATION (chat's note CO, 2026-10-25: "transform controls like position, rotation, scale"): the turn handle's number.
  // A step of 15 degrees for ‹ and ›, the handle itself any whole degree. Not on a side wall (drawn through its slant).
  if (isTurnable(it)) out.push({ key: 'rotate', label: 'Rotation', kind: 'number', min: -180, max: 180, step: 15, level: 'essential',
    default: 0, unit: '°', note: '‹ turns it left, › right; the round handle above a chosen piece turns it too' });
  out.push({ key: 'facing', label: 'Facing', kind: 'choice', level: 'essential', default: 'drawn',
    options: [{ value: 'drawn', label: 'As drawn' }, { value: 'turned', label: 'Turned round' }] });
  // (row 2.808) A module in the piece (room_things.js). Any drawn piece may hold one; a cat and a brick model do not.
  if (stylesOf(it)) out.push({ key: 'style', label: 'Which kind', kind: 'choice', level: 'essential', default: '', options: stylesOf(it) });
  // Its color, as the room has always drawn one a recipe gives (`color` on the item). First on the list: the color it comes in, which takes `color` off again.
  if (ownColor(it)) out.push({ key: 'color', label: 'Color', kind: 'color', level: 'standard', default: ownColor(it),
    options: [{ name: 'The color it comes in', hex: ownColor(it) }, ...DEFAULT_PALETTE] });
  if (it.kind === 'furniture') out.push(holdsField(FURNITURE[it.part]?.holds || ''));
  return out;
}
/** What those rows show now. */
export function pieceValues(it) {
  if (!isEditablePiece(it)) return {};
  return { x: Number(it.x) || 0, y: Number(it.y) || 0, size: Number(it.scale) || 1, rotate: Number(it.rot ?? it.rotate) || 0, facing: it.flip ? 'turned' : 'drawn',
    ...(stylesOf(it) ? { style: it.style || '' } : {}),
    ...(ownColor(it) ? { color: it.color || ownColor(it) } : {}),
    ...(it.kind === 'furniture' ? { holds: heldBy(it, FURNITURE[it.part]) || '' } : {}),
    ...(standsOnFloor(it) ? {} : { wall: it.wall === 'left' || it.wall === 'right' ? it.wall : 'back' }) };
}

/**
 * The recipe with piece `id` changed by `patch` ({ x?, y?, size?, facing?, holds? }), each kept inside its bounds; a thing
 * standing on another (a lamp on a table, `ground`) moves up and down with it, as in Town. Null: no such piece, or
 * not one this edits.
 */
export function withPieceEdit(recipe, id, patch = {}) {
  const r = withIds(recipe);
  const i = indexOf(r, id);
  const it = i >= 0 ? r.items[i] : null;
  if (!isEditablePiece(it) || !patch || typeof patch !== 'object') return null;
  const shell = shellOf(r);
  const wallThing = !standsOnFloor(it);
  // "Which wall": the middle of the wall chosen (one the room has); the move below may then carry it on from there.
  if (wallThing && 'wall' in patch && wallOptions(shell).some((o) => o.value === patch.wall) && !('x' in patch)) {
    it.x = wallMiddle(shell, patch.wall);
  }
  if (isMovable(it) && 'x' in patch && Number.isFinite(Number(patch.x))) it.x = round1(clamp(Number(patch.x), X_RANGE[0], X_RANGE[1]));
  // A wall thing hangs on the wall its x falls on (Design: "dragging past a corner moves a thing onto the next wall").
  if (wallThing && ('x' in patch || 'wall' in patch)) {
    const w = wallFor(shell, Number(it.x) || 0);
    if (w === 'back') delete it.wall; else it.wall = w;
    if (w !== 'back') delete it.rot;   // not turned on a side wall (isTurnable)
  }
  if (isMovable(it) && 'y' in patch && Number.isFinite(Number(patch.y))) {
    const [lo, hi] = standsOnFloor(it) ? FLOOR_Y : WALL_Y;
    const was = Number(it.y) || 0;
    const y = round1(clamp(Number(patch.y), lo, hi));
    if (Number.isFinite(it.ground)) it.ground = round1(clamp(it.ground + (y - was), lo, hi));
    it.y = y;
  }
  if ('size' in patch && Number.isFinite(Number(patch.size))) {
    const s = round1(clamp(Number(patch.size), SCALE_RANGE[0], SCALE_RANGE[1]));
    if (s === 1) delete it.scale; else it.scale = s;
  }
  if ('holds' in patch && it.kind === 'furniture') {
    const made = FURNITURE[it.part]?.holds || '', next = heldBy({ holds: patch.holds }) || '';
    if (next === made) delete it.holds; else it.holds = next;
  }
  if ('style' in patch && stylesOf(it)?.some((s) => s.value === patch.style)) { if (patch.style) it.style = patch.style; else delete it.style; }
  if ('color' in patch && ownColor(it) && /^#[0-9a-f]{6}$/i.test(String(patch.color))) { if (patch.color.toLowerCase() === ownColor(it).toLowerCase()) delete it.color; else it.color = patch.color; }
  if ('facing' in patch) { if (patch.facing === 'turned') it.flip = true; else delete it.flip; }
  // Kept as `rot` (Design's village format: x, y = the foot, scale, rot, flip; README 2026-10-25), in -180..180.
  if (isTurnable(it) && 'rotate' in patch && Number.isFinite(Number(patch.rotate))) {
    let d = ((Math.round(Number(patch.rotate)) % 360) + 360) % 360;
    if (d > 180) d -= 360;
    if (d === 0) delete it.rot; else it.rot = d;
    delete it.rotate;   // the first day's name for it (2549e18, deployed): moved onto `rot` at its next change
  }
  return r;
}

/** The recipe without piece `id` (its door goes with it). Null: no such piece, or not one this edits. */
export function withoutPiece(recipe, id) {
  const r = withIds(recipe);
  const i = indexOf(r, id);
  if (i < 0 || !isEditablePiece(r.items[i])) return null;
  r.items.splice(i, 1);
  return r;
}

/** The pieces "Add a piece" offers: every drawn piece and every world's, by group (room_parts.js FURNITURE_GROUPS).
 *  `lockOf(id)`: true for one still to be earned (unlockables.js); it stays in the list and says so. */
export function addOptions({ lockOf = null } = {}) {
  const out = [{ value: '', label: 'Choose a piece to add' }];
  const seen = new Set();
  for (const [group, ids] of FURNITURE_GROUPS) {
    for (const id of ids) {
      if (seen.has(id) || !FURNITURE[id]) continue;
      seen.add(id);
      out.push({ value: id, label: `${FURNITURE[id].label || id} (${lockOf?.(id) ? 'locked, earned by playing' : group})`, group });
    }
  }
  return out;
}

// *** "COPY AS THE DEFAULT" (row 2.110 step 2). *** Mike wants to "make the default versions how I want them": a room
// rearranged on a dashboard, copied as an entry for the site's defaults file, so it can be put in and committed (the
// defaults are code, reviewed like code; the page cannot write the site's files). SINCE 2026-10-25 IN DESIGN'S SHAPE
// (item 42.3: "one file, nimrod_defaults.json ... It matches what Code built on dashboards. Send that to the same file,
// under the same keys"): `{ format: 'nimrod-defaults', version: 1, made, rooms: { <preset>: <recipe> } }`, merged into
// nimrod_defaults.js. Its starting room's name when it has one; a room with no preset is offered as a new one, `myRoom`.
const ID_RE = /^[A-Za-z_$][\w$]*$/;
/** The room as one site default (row 2.145 step 5c: an owner's "Save as the site default", site_defaults.js):
 *  `{ kind: 'rooms', path: [<preset>], body }`, every piece with its id. The same name rule as `presetText`. PURE. */
export function presetEntry(recipe, { preset = '' } = {}) {
  return { kind: 'rooms', path: [ID_RE.test(String(preset || '')) ? preset : 'myRoom'], body: withIds(recipe) };
}
/** The room as a nimrod_defaults entry (JSON text), saying in `made` when and from which dashboard. PURE. */
export function presetText(recipe, { preset = '', from = '', date = '' } = {}) {
  const { path, body } = presetEntry(recipe, { preset });
  const made = [date, from ? `rearranged on the dashboard "${String(from).replace(/[\r\n]+/g, ' ')}"` : ''].filter(Boolean).join(', ');
  return defaultsEntry('rooms', path, body, { made });
}

/**
 * A COPY OF PIECE `id` (row 2.145, 2026-11-02: the one editor's Duplicate, which said "Copying a piece of furniture is not
 * built yet"): the same piece with all its settings, a step to the right (to the left when there is no room on the right),
 * under a new id of its own. `{ recipe, id }`, or `{ recipe: null, why }` (no such piece, or the room is full). Its door
 * (which dashboard it opens) is NOT copied: a door belongs to one thing, and two that open the same place would be a
 * surprise nobody asked for. The step is 6 points of the 0-100 width: far enough to see it is two, near enough to find. PURE.
 */
export const COPY_STEP = 6;
export function withPieceCopy(recipe, id) {
  const r = withIds(recipe);
  const i = indexOf(r, id);
  if (i < 0 || !isEditablePiece(r.items[i])) return { recipe: null, why: 'There is no such piece.' };
  // One cat per screen (the shell's one Nimrod): the cat is not copied.
  if (r.items[i].kind === 'cat') return { recipe: null, why: 'There is only one cat.' };
  if (r.items.filter(isEditablePiece).length >= ROOM_MAX_ITEMS) return { recipe: null, why: 'This room is full. Take something out first.' };
  const it = JSON.parse(JSON.stringify(r.items[i]));
  delete it.opens;          // a door carried on the item itself (older recipes) is not copied either
  const part = it.part || 'piece';
  const used = new Set(recipeItemIds(r));
  let n = 1;
  while (used.has(`${part}-${n}`)) n += 1;
  it.id = `${part}-${n}`;
  const x = Number(it.x);
  if (Number.isFinite(x)) it.x = x + COPY_STEP <= X_RANGE[1] ? x + COPY_STEP : Math.max(X_RANGE[0], x - COPY_STEP);
  r.items.splice(i + 1, 0, it);
  return { recipe: r, id: it.id };
}

/**
 * The recipe with a new `part` in the middle of its wall or floor, and its id: `{ recipe, id }`, or `{ recipe: null,
 * why }` (not a piece, or the room is full). Town's places for a new piece (town_edits.js `addPiece`).
 */
export function withNewPiece(recipe, part) {
  if (!part || !FURNITURE[part]) return { recipe: null, why: 'There is no such piece.' };
  const r = withIds(recipe);
  if (r.items.filter(isEditablePiece).length >= ROOM_MAX_ITEMS) return { recipe: null, why: 'This room is full. Take something out first.' };
  const used = new Set(recipeItemIds(r));
  let n = 1;
  while (used.has(`${part}-${n}`)) n += 1;
  const id = `${part}-${n}`;
  r.items.push(FURNITURE[part].on === 'floor' ? { id, kind: 'furniture', part, x: 50, y: 92 } : { id, kind: 'furniture', part, x: 50, y: 30 });
  return { recipe: r, id };
}
