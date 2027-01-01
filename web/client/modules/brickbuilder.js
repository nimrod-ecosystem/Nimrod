// modules/brickbuilder.js — THE BRICK BUILDER: MAKE A MODEL FROM NIMROD PARTS (2026-10-09).
//
// Mike, 2026-10-09: "We need some sort of builder on the site for making models out of the bricks as well as building
// rooms/dashboards." The model and its moves are ../brick_builder.js, the page around them ../brick_builder_view.js
// (both argued there: things fall down, one cursor, pick up + put down, every move a button a switch can reach). This
// file is the module: where a person's models are kept, the rows for them, and the verbs.
//
// *** WHERE A MODEL IS KEPT, ARGUED. *** Two places, both from a press or by themselves:
//   ON OUR SERVER, by itself after every change, in ONE ROW SHARED BY THE PERSON'S BUILDERS (`ctx.makeState
//   ('brick_builder')`, the shape `bank` and `scoreboard` use), one key per model (`build_<id>`), so two devices
//   changing two models never overwrite each other (state.js keeps a refused write's other keys). A model is a
//   person's own small layout data: parts, sizes, places and colour names -- no picture, no sound -- which the server
//   may hold (storage_line.py; test_storage_line.py checks a real model passes). AGAINST: "keep everything a person
//   makes on their own machine". A model is the same kind of thing as a screen's layout, which is kept here; and a
//   model kept only on one device would not be in the builder on the next one.
//   IN THE NIMROD FOLDER, from "Save to my Nimrod folder": `Data/Brick models/<name>.json` (user_folders.js, the
//   "things you export" folder), or a download where there is no folder. "Open a file" reads one back, and reads
//   the published furniture's own files too (design-assets/bricks/scenes/*.json).
//   A model is saved only once something is put in it, so opening the builder makes no empty models.
//
// *** FROM THE SCREEN TO THE PRINTER (2026-12-24). *** Mike: "have it give you the inventory of like, hey, these are the
// pieces you would need to print ... then you could decide on dowels", and "I can just merge them in Nimrod and then have
// it exported as an object that can be used". Under the model: the list of pieces, the dowels (../brick_joints.js: none,
// a practical few, every joined hole, or your own), and the whole model as one STL (../brick_merge.js). Each says what
// it cannot do: a piece bigger than the build plate, a hole a dowel cannot share, pieces that are not joined.
//
// *** AN AI BUILDS TOO (2026-12-25). *** Mike: "It would be nice to get AI doing that as well." Say what to build, and the AI
// set up on this device (ai.js: one on the person's own computer, or their own key) writes a plan; or copy the question, put it
// to any AI in its own app, and paste its answer, which needs nothing set up. Both are read and checked by brick_models.js, and
// become an ordinary model here. A 3D file (STL) opens as bricks (brick_from_shape.js). Nothing is asked of an AI until the press.
//
// HARD-CODED, argued: the folder's name "Brick models" (inside Data, beside the person's other exports; a new
// SUBFOLDERS kind of its own was argued against -- nothing reads it on another device yet, and Data's README already
// says "things you export"). The delete press asks twice within DELETE_MS (5 s): nothing waits on the second press --
// if nobody gives it, nothing is deleted.

import { boardBuild, boardWords } from '../brick_board.js';
import { dungeonBuild } from '../brick_dungeon.js';
import { mixTiles, layoutBuild, tilesOf, swapTiles, turnTile, walkAreas, tilePlan } from '../brick_tiles.js';
import { SETS, SET_IDS, setBuild, buildSteps, stepPictures, stepsText } from '../brick_sets.js';
import { registerModule } from '../module.js';
import {
  SCHEMA, FLOOR_CELLS, GRID, newBuild, normalizeBuild, toFile, fromFile, fileNameFor, exampleBuild, EXAMPLE_LABELS, cleanName, colourCss } from '../brick_builder.js';
import { LOOK_TOPIC } from '../orbit3d.js';
import { mountBuilderView } from '../brick_builder_view.js';
import { dowelPlan, dowelFits, piecesHeld, inventory, inventoryText, fitsBed, printPieces, DOWEL_ID } from '../brick_joints.js';
import { sizesOf, buildAt } from '../brick_print.js';
import { mergeParts, toStl, dowelTris } from '../brick_merge.js';
import { SHARED_KEY, BUILD_PREFIX, modelsFor, modelById, modelSvg, readPlan, planWords, askForModel } from '../brick_models.js';
import { BUILDING_IDS, TIME_IDS, pastBuilding } from '../brick_buildings.js';
import { SHAPE_SIZES, modelFromStl } from '../brick_from_shape.js';
import { createAI } from '../ai.js';
import { SUBFOLDERS, kindFolder, allowAgain, subfolder, handleStore } from '../user_folders.js';
import { newWords } from '../browser_translate.js';

export const TYPE = 'brickbuilder';
export const TITLE = 'Brick builder';
export { SHARED_KEY, BUILD_PREFIX };
export const FOLDER_NAME = 'Brick models';
export const DELETE_MS = 5000;

// Build plates people have, square, mm: 180 a small printer's, 220 and 256 the common ones, 300 and 350 the big ones.
// 256 is the default because it is the plate Nimrod's own parts are printed on.
const BEDS = [180, 220, 256, 300, 350];
const FLOORS = [8, 12, 16, 24, 32];
export const DEFAULTS = Object.freeze({ floorCells: FLOOR_CELLS, sockets: true, sides: true, bedMm: 256, joined: 'filled', shapeCells: 12 });
/** The settings in a stored row, each one of its choices. Pure. */
export function readConfig(v) {
  const pick = (list, x, d) => (list.includes(Number(x)) ? Number(x) : d);
  return { floorCells: pick(FLOORS, v?.floorCells, DEFAULTS.floorCells), sockets: v?.sockets !== false, sides: v?.sides !== false,
    bedMm: pick(BEDS, v?.bedMm, DEFAULTS.bedMm), joined: v?.joined === 'open' ? 'open' : 'filled', shapeCells: pick(SHAPE_SIZES, v?.shapeCells, DEFAULTS.shapeCells) };
}
const SETTINGS = [
  { key: 'floorCells', label: 'A new model starts on a floor of', kind: 'choice', default: FLOOR_CELLS, level: 'essential',
    options: FLOORS.map((n) => ({ value: n, label: `${n * GRID} mm square (${n} × ${n} bricks)` })),
    note: 'It grows by itself to fit a big part, and "Bigger floor" makes it bigger.' },
  { key: 'sockets', label: 'Draw the sockets on every part', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No, plain faces',
    note: 'Plain faces are quicker to draw on a slow computer.' },
  { key: 'sides', label: 'Parts snap to the sides of others', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No, only on top',
    note: 'Point at the side of a part and the one in your hand goes against it, hole to hole.' },
  { key: 'bedMm', label: 'Your build plate', kind: 'choice', default: DEFAULTS.bedMm, level: 'standard',
    options: BEDS.map((n) => ({ value: n, label: `${n} mm` })), note: 'Used to say which pieces are too big for your printer.' },
  { key: 'joined', label: 'In one solid object, joined holes are', kind: 'choice', default: DEFAULTS.joined, level: 'standard',
    options: [{ value: 'filled', label: 'Filled in' }, { value: 'open', label: 'Left open' }],
    note: 'Filled in is stronger. Holes on the outside stay open either way, so other parts still join on.' },
  { key: 'shapeCells', label: 'A 3D file opened as bricks is', kind: 'choice', default: DEFAULTS.shapeCells, level: 'standard',
    options: SHAPE_SIZES.map((n) => ({ value: n, label: `${n} bricks long (${n * GRID} mm)` })), note: 'Longer keeps more of its shape, and takes more bricks.' },
];

/** The saved models in a shared row, newest first: [{ id, name, parts, ... }]. Pure. */
export function savedBuilds(row) {
  const out = [];
  for (const [k, v] of Object.entries(row || {})) {
    if (!k.startsWith(BUILD_PREFIX) || !v || typeof v !== 'object') continue;
    const b = normalizeBuild(v);
    if (b) out.push(b);
  }
  return out.sort((a, b) => (b.updated - a.updated) || a.name.localeCompare(b.name));
}
/** "Model 3": the first free name. */
export function nextName(list, base = 'Model') {
  const taken = new Set((list || []).map((b) => String(b.name).toLowerCase()));
  let n = 1;
  while (taken.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** What a model is, to tell whether it changed since it was saved. */
const sigOf = (b) => JSON.stringify([b.name, b.floor, b.parts, b.dowels || null]);
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional',
    description: 'make a model from Nimrod bricks, plates and brackets, in any size on the 40 mm grid: put parts down, '
      + 'stack them, snap them to each other, turn them, color them, undo; list the pieces to print, or download it as one '
      + 'solid object; by mouse, touch, keys or one switch',
    settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let shared = null;
    let view = null;
    let dead = false;
    let cfg = { ...DEFAULTS };
    let open = null;            // the id of the model on the board
    let saved = [];             // the person's models
    let unsavedNew = true;      // the model on the board has never been saved (empty)
    let deleteArmed = 0;
    let holes = false;          // the joined holes are shown, to place dowels by hand
    let holeAt = 0;             // the one the buttons act on
    let printed = { key: '', plan: null, inv: null };
    let picked = -1, tilesDrawn = '';      // the tile picked up (its place in reading order), and what the little plan shows
    let mixed = null;      // the last tile dungeon: { id, sig }
    let listed = '', stepAt = 0, stepFor = '', stepDrawn = '';
    let lastSaved = '';
    const ours = modelsFor();   // the models anybody can start from (brick_models.js)
    let oursAt = 0;
    let pastAt = [0, 0];        // the building and the time shown (brick_buildings.js)
    let asking = null;          // an AI is being asked: how to cancel it
    const offs = [];
    const now = () => (typeof ctx.now === 'function' ? ctx.now() : Date.now());
    const doc = mount.ownerDocument || (typeof document !== 'undefined' ? document : null);

    const row = () => { try { return (shared || state)?.get?.() || {}; } catch { return {}; } };
    function refreshList() { saved = savedBuilds(row()); }

    function persist(build) {
      if (dead || !build) return;
      const b = normalizeBuild({ ...build, updated: now() });
      const key = `${BUILD_PREFIX}${b.id}`;
      const sig = sigOf(b);
      if (sig === lastSaved && !unsavedNew) return;
      if (unsavedNew && !b.parts.length) return;   // an empty new model is not kept
      lastSaved = sig;
      unsavedNew = false;
      try { (shared || state)?.set?.({ [key]: b }); } catch (err) { console.error('brick builder: save', err); }
      try { state?.set?.({ open: b.id }); } catch { /* fine */ }
      refreshList();
      syncExtra();
    }

    function openBuild(b, { isNew = false } = {}) {
      const n = normalizeBuild(b) || newBuild({ floorCells: cfg.floorCells });
      open = n.id;
      unsavedNew = isNew;
      lastSaved = isNew ? '' : sigOf(n);
      holes = false; holeAt = 0;
      view?.load(n);
      if (!isNew) { try { state?.set?.({ open: n.id }); } catch { /* fine */ } }
      if (isNew && n.parts.length) persist(n);
      syncExtra();
    }
    function freshName() { refreshList(); return nextName(saved); }

    // ---- the host's own rows (models, files) -----------------------------------------------------------------
    const SIZE_TIMES = [0.5, 1, 2, 4];      // each twice the last (brick_print.js); at 8 a small house is over two meters, and more pieces than a model holds
    const DOWELS = [['none', 'None'], ['practical', 'Enough to hold it'], ['all', 'Every joined hole'], ['own', 'Place my own']];
    const btn = (act, label) => `<button type="button" class="n-btn is-tool bb-btn" data-act="${act}">${label}</button>`;
    const EXTRA = '<div class="bb-row" data-group="print"><p class="bb-lab">To print</p>'
      + '<ul data-print style="flex-basis:100%;margin:0;padding-left:1.2em"></ul><p data-print-note style="flex-basis:100%;margin:0"></p>'
      + `${btn('copyList', 'Copy the list')}${btn('stl', 'Download as one object (STL)')}</div>`
      + '<div class="bb-row" data-group="sizes"><p class="bb-lab">Pick a size to print</p>'
      + '<label class="bb-own">About how big, in mm <input type="number" data-want min="40" max="10000" step="10" inputmode="numeric" style="width:6rem"></label>'
      + `${SIZE_TIMES.map((t) => btn(`size:${t}`, '')).join('')}<p data-size-note style="flex-basis:100%;margin:0"></p></div>`
      + `<div class="bb-row" data-group="dowels"><p class="bb-lab">Dowels</p>${DOWELS.map(([m, l]) => btn(`dowels:${m}`, l)).join('')}`
      + `${btn('holePrev', '◀ Hole')}${btn('holeNext', 'Hole ▶')}${btn('joint', 'Dowel here')}${btn('holes', 'Show the holes')}</div>`
      + '<div class="bb-row" data-group="steps"><p class="bb-lab">Put it together</p><div data-step-pics style="flex-basis:100%;display:grid;grid-template-columns:repeat(auto-fit,minmax(9rem,1fr));gap:.35rem"></div>'
      + `<p data-step-words style="flex-basis:100%;margin:0"></p>${btn('stepPrev', '◀ Step')}${btn('stepNext', 'Step ▶')}${btn('copySteps', 'Copy the steps')}</div>`
      + '<div class="bb-row" data-group="models"><p class="bb-lab">Your models</p>'
      + '<label class="bb-own">Name <input type="text" data-name maxlength="60" size="14"></label>'
      + `${btn('modelPrev', '◀ Previous')}${btn('modelNext', 'Next ▶')}${btn('modelNew', 'New model')}${btn('modelCopy', 'Make a copy')}`
      + `${btn('modelDelete', 'Delete this model')}</div>`
      + `<div class="bb-row" data-group="sets"><p class="bb-lab">Sets to print</p>${SET_IDS.map((k) => btn(`set:${k}`, esc(SETS[k].label))).join('')}</div>`
      + `<div class="bb-row" data-group="start"><p class="bb-lab">Start from</p>${Object.entries(EXAMPLE_LABELS).map(([k, v]) => btn(`example:${k}`, esc(v))).join('')}${btn('example:board', 'A game board')}${btn('example:dungeon', 'A dungeon')}<p data-board-note style="flex-basis:100%;margin:0"></p></div>`
      + `<div class="bb-row" data-group="tiles"><p class="bb-lab">A new dungeon from tiles</p>${btn('tiles:both', 'Outdoors, then in')}${btn('tiles:indoor', 'All indoors')}${btn('tiles:outdoor', 'All outdoors')}</div>`
      + `<div class="bb-row" data-group="move-tiles"><p class="bb-lab">Move the tiles</p><div data-tiles style="flex-basis:100%;display:grid;gap:.35rem;max-width:18rem"></div><p data-tiles-note style="flex-basis:100%;margin:0"></p>${btn('tileTurn', '↻ Turn this tile')}</div>`
      + `<div class="bb-row" data-group="ours"><p class="bb-lab">Our models</p><div data-ours style="flex:0 0 140px;height:120px"></div>`
      + `${btn('oursPrev', '◀ Previous')}${btn('oursNext', 'Next ▶')}${btn('oursUse', 'Start from this one')}</div>`
      + '<div class="bb-row" data-group="past"><p class="bb-lab">Buildings from other times</p><div data-past style="flex:0 0 140px;height:120px"></div><p data-past-name style="flex:1 1 9rem;margin:0"></p>'
      + `${btn('pastPrev', '◀ Building')}${btn('pastNext', 'Building ▶')}${btn('timePrev', '◀ Time')}${btn('timeNext', 'Time ▶')}${btn('pastUse', 'Start from this building')}</div>`
      + '<div class="bb-row" data-group="ask"><p class="bb-lab">Let an AI build it</p>'
      + '<label class="bb-own" style="flex:1 1 100%">Build <input type="text" data-ask maxlength="200" style="flex:1;min-width:0" placeholder="a rowing boat"></label>'
      + `${btn('askMine', 'Ask my AI')}${btn('askCopy', 'Copy the question for another AI')}`
      + '<label class="bb-own" style="flex:1 1 100%">Its answer <textarea data-plan rows="3" style="flex:1;min-width:0;font:inherit;color:inherit;background:var(--surface);border:2px solid var(--bb-edge);border-radius:10px" placeholder="Paste it here"></textarea></label>'
      + `${btn('askBuild', 'Build from the answer')}<p data-ask-note style="flex-basis:100%;margin:0"></p></div>`
      + `<div class="bb-row" data-group="files"><p class="bb-lab">Files</p>${btn('toFolder', 'Save to my Nimrod folder')}${btn('openFile', 'Open a file')}`
      + '<input type="file" accept=".json,.stl,application/json,model/stl" data-file hidden></div>';

    function syncExtra() {
      if (!view) return;
      const root = view.el;
      const nameEl = root.querySelector('[data-name]');
      const b = view.editor.get();
      if (nameEl && doc?.activeElement !== nameEl && nameEl.value !== b.name) nameEl.value = b.name;
      const others = saved.filter((s) => s.id !== open).length;
      for (const a of ['modelPrev', 'modelNext']) { const el = root.querySelector(`[data-act="${a}"]`); if (el) el.disabled = others === 0; }
      const del = root.querySelector('[data-act="modelDelete"]');
      if (del) {
        del.disabled = unsavedNew;
        del.textContent = deleteArmed > now() ? 'Press again to delete it' : 'Delete this model';
      }
      syncPrint(b);
      syncSizes(b);
      const road = boardWords(b); const roadEl = root.querySelector('[data-board-note]');
      if (newWords(roadEl, road)) roadEl.textContent = road;
      syncOurs();
      syncPast();
      syncTiles(b);
      view.render();
    }

    // ---- our models, and asking an AI --------------------------------------------------------------------------
    function syncOurs() {
      const el = view.el.querySelector('[data-ours]'); const m = ours[oursAt];
      if (el.dataset.ours !== m.id) {
        el.dataset.ours = m.id;
        el.innerHTML = modelSvg(m.build, { sockets: false });
        el.firstChild.style.cssText = 'width:100%;height:100%';
      }
      view.el.querySelector('[data-act="askMine"]').textContent = asking ? 'Stop asking' : 'Ask my AI';
    }
    const pastNow = () => pastBuilding(BUILDING_IDS[pastAt[0]], TIME_IDS[pastAt[1]]);
    const pastWords = (m) => `${m.name}, ${m.when}, ${m.place}`;
    function syncPast() {
      const el = view.el.querySelector('[data-past]'); const at = pastAt.join();
      if (el.dataset.past === at) return;      // drawn already: this runs after every change to the model
      const m = pastNow();
      el.dataset.past = at;
      el.innerHTML = modelSvg(m.build, { sockets: false });
      el.firstChild.style.cssText = 'width:100%;height:100%';
      view.el.querySelector('[data-past-name]').textContent = pastWords(m);
    }
    /** The next building (which 0) or the next time (1), round to the first again. */
    function stepPast(which, by) {
      const n = [BUILDING_IDS, TIME_IDS][which].length;
      pastAt[which] = (pastAt[which] + by + n) % n;
      syncPast();
      const m = pastNow();
      view.tell(`${pastWords(m)}: ${count(m.build.parts.length, 'part')}.`);
      return true;
    }
    const wanted = () => view.el.querySelector('[data-ask]').value.trim();
    function askNote(problems = []) {
      view.el.querySelector('[data-ask-note]').textContent = problems.length ? `Left out: ${problems.slice(0, 4).join(' ')}${problems.length > 4 ? ` And ${problems.length - 4} more.` : ''}` : '';
    }
    /** A model an AI or a file made, opened as the person's own. */
    function openMade(b, words, problems = []) {
      openBuild(b, { isNew: true });
      askNote(problems);
      view.tell(`${b.name}: ${count(b.parts.length, 'part')}. ${words}`);
      return true;
    }
    async function askMine() {
      if (asking) { asking.abort(); return; }
      if (!wanted()) { view.tell('Say what to build first.'); view.el.querySelector('[data-ask]').focus(); return; }
      const mine = asking = new AbortController();
      const before = open;
      syncOurs();
      askNote();
      view.tell('Asking your AI. An AI on your own computer can take several minutes. You can keep building.');
      let r;
      try { r = await askForModel(ctx.ai || createAI(), wanted(), { signal: mine.signal }); } catch (err) { console.error('brick builder: ask', err); r = { ok: false, reason: 'That did not work.' }; }
      asking = null;
      if (dead) return;
      syncOurs();
      if (!r.ok) { view.tell(r.cancelled ? 'Stopped.' : `${r.reason} You can copy the question for another AI instead.`); return; }
      // What was on the board is kept already, unless it was empty.
      openMade(r.build, open === before ? 'It is your own model now.' : 'Your other model is saved too.', r.problems);
    }
    async function askCopy() {
      try { await navigator.clipboard.writeText(planWords(wanted())); view.tell('Copied. Paste it to any AI, then paste its answer here.'); } catch { view.tell('This browser would not let it be copied.'); }
    }
    function askBuild() {
      const el = view.el.querySelector('[data-plan]');
      const { build, problems } = readPlan(el.value, { name: wanted() || freshName() });
      if (!build) { askNote(); view.tell(`That could not be built. ${problems[0]}`); return false; }
      el.value = '';
      return openMade(build, 'It is your own model now.', problems);
    }

    // ---- what to print, and the dowels ------------------------------------------------------------------------
    /** The dowel plan and the list for the model as it is: worked out once for each change. */
    function toPrint(b = view.editor.get()) {
      const key = JSON.stringify([b.parts, b.dowels || null, cfg.bedMm]);
      if (printed.key !== key) { const plan = dowelPlan(b); printed = { key, plan, inv: inventory(b, { bed: cfg.bedMm, plan }) }; }
      return printed;
    }
    function syncPrint(b) {
      const { plan, inv } = toPrint(b);
      const root = view.el;
      const mode = view.editor.dowels().mode;
      if (!plan.joints.length) holes = false;
      holeAt = plan.joints.length ? holeAt % plan.joints.length : 0;
      const html = inv.rows.map((r) => `<li><b>${r.count} ×</b> ${esc(r.title)}${r.fits ? '' : ' <b>(too big for your build plate)</b>'} <button type="button" class="n-btn is-tool bb-btn" data-act="pieceFile" data-piece="${esc(r.id)}" aria-label="Get the file for ${esc(r.title)}">Get its file</button></li>`).join('')
        + (inv.dowels ? `<li><b>${inv.dowels} ×</b> Dowel, 10 mm <button type="button" class="n-btn is-tool bb-btn" data-act="pieceFile" data-piece="${DOWEL_ID}" aria-label="Get the file for the dowel">Get its file</button></li>` : '');
      const list = root.querySelector('[data-print]');
      if (listed !== html || !list.childElementCount) { list.innerHTML = html; listed = html; }      // kept beside: the light on a button changes innerHTML
      syncSteps(b, plan);
      const note = printNote(b, plan, inv, mode);
      const noteEl = root.querySelector('[data-print-note]');
      if (newWords(noteEl, note)) noteEl.textContent = note;
      const el = (a) => root.querySelector(`[data-act="${a}"]`);
      for (const [m] of DOWELS) el(`dowels:${m}`).setAttribute('aria-pressed', String(m === mode));
      for (const a of ['holePrev', 'holeNext', 'joint']) el(a).hidden = !holes;
      el('holes').disabled = !plan.joints.length;
      el('holes').textContent = holes ? 'Back to building' : 'Show the holes';
      el('joint').textContent = plan.on.has(plan.joints[holeAt]?.key) ? 'Take this dowel out' : 'Dowel here';
      el('copyList').disabled = el('stl').disabled = !b.parts.length;
    }
    /** The sizes this model can be printed at, the one nearest what was asked for said. Only the lengths: the pieces are worked out on a press. */
    function syncSizes(b) {
      const root = view.el, want = Number(root.querySelector('[data-want]').value) || 0, rows = b.parts.length ? sizesOf(b, want, { bed: cfg.bedMm }) : null;
      root.querySelector('[data-group="sizes"]').hidden = !b.parts.length;
      for (const t of SIZE_TIMES) {
        const el = root.querySelector(`[data-act="size:${t}"]`), r = rows?.find((x) => x.times === t && x.made);
        el.hidden = !r;
        const say = r ? `${r.long} mm${r.near ? ' (closest)' : ''}` : '';
        if (newWords(el, say)) el.textContent = say;
      }
      root.querySelector('[data-want]').closest('label').hidden = !rows;
      const small = rows?.find((r) => r.times < 1 && !r.made), note = !rows ? 'Sizes work for models made of bricks on the 40 mm grid, with plates only on the ground.'
        : `Measured along its longest side. Each size takes about eight times the plastic of the one before.${small ? ` ${small.long} mm would need a smaller brick, and there isn't one yet.` : ''}`;
      const el = root.querySelector('[data-size-note]');
      if (newWords(el, note)) el.textContent = note;
    }
    /** The model at a size, as a model of its own: cut for the build plate, on a base, with dowels. The one it came from is kept. */
    function pickSize(times) {
      const from = view.editor.get(), made = SIZE_TIMES.includes(times) ? buildAt(from, times, { bed: cfg.bedMm }) : null;
      if (!made) { view.tell('That size is too big, or takes too many pieces, for the Brick builder. Try a smaller one.'); return false; }
      persist(from);
      openBuild(made, { isNew: true });
      const { inv } = toPrint();
      view.tell(`${made.name}: ${count(inv.parts, 'piece')} and ${count(inv.dowels, 'dowel')}, on a base, cut to fit a ${cfg.bedMm} mm build plate. The one you had is still in your models.`);
      return true;
    }
    /** The tiles from above, each a button: press one to pick it up, another to change them over. */
    function syncTiles(b) {
      const t = tilesOf(b); const root = view.el;
      root.querySelector('[data-group="move-tiles"]').hidden = !t;
      if (!t) { picked = -1; tilesDrawn = ''; return; }
      if (picked >= t.tiles.length) picked = -1;
      const box = root.querySelector('[data-tiles]');
      const key = `${b.id}|${JSON.stringify(b.parts)}`;
      if (key !== tilesDrawn) {
        tilesDrawn = key;
        box.style.gridTemplateColumns = `repeat(${t.w}, minmax(0, 1fr))`;
        const html = t.tiles.map((_, i) => `<button type="button" class="n-btn is-tool bb-btn" data-act="tile:${i}" style="padding:3px;aspect-ratio:1" aria-label="${tileName(t, i)}">${tilePlan(b, i, colourCss)}</button>`);
        // The buttons themselves are kept when only what is on them changed, so a switch's light stays where it was.
        if (box.children.length === html.length) [...box.children].forEach((el, i) => { el.innerHTML = tilePlan(b, i, colourCss); el.setAttribute('aria-label', tileName(t, i)); });
        else box.innerHTML = html.join('');
        const areas = walkAreas(b);
        root.querySelector('[data-tiles-note]').textContent = areas === 1 ? 'A figure can walk everywhere.' : `It is in ${areas} parts that a figure cannot walk between.`;
      }
      [...box.children].forEach((el, i) => el.setAttribute('aria-pressed', String(i === picked)));
      root.querySelector('[data-act="tileTurn"]').disabled = picked < 0;
    }
    const tileName = (t, i) => `Tile ${(i % t.w) + 1} across, ${Math.floor(i / t.w) + 1} from the back`;
    function pressTile(i) {
      const b = view.editor.get(); const t = tilesOf(b);
      if (!t || !t.tiles[i]) return false;
      const was = picked;
      picked = was === i || was >= 0 ? -1 : i;
      if (was >= 0 && was !== i) view.editor.setParts(swapTiles(b, was, i), 'tiles');
      syncExtra();
      view.tell(was === i ? 'Put back.' : was >= 0 ? `Changed over. ${view.el.querySelector('[data-tiles-note]').textContent}` : `${tileName(t, i)}, picked up. Press another to change them over, or turn it.`);
      return true;
    }
    /** The steps for the model as it is: one shown at a time, where the dowels go first, then how it looks after. */
    function syncSteps(b, plan) {
      const steps = b.parts.length > 1 ? buildSteps(b, plan) : [];
      view.el.querySelector('[data-group="steps"]').hidden = !steps.length;
      if (stepFor !== b.id) { stepFor = b.id; stepAt = 0; }
      stepAt = Math.max(0, Math.min(stepAt, steps.length - 1));
      const key = steps.length ? `${stepAt}|${printed.key}` : '';
      if (key === stepDrawn) return;
      stepDrawn = key;
      if (!steps.length) return;
      const pics = stepPictures(b, steps, stepAt);
      const box = view.el.querySelector('[data-step-pics]');
      box.innerHTML = [pics.before, pics.join, pics.after].filter(Boolean).map((s) => `<div style="height:11rem">${s}</div>`).join('');
      for (const s of box.querySelectorAll('svg')) s.style.cssText = 'width:100%;height:100%';
      view.el.querySelector('[data-step-words]').textContent = `Step ${stepAt + 1} of ${steps.length}. ${steps[stepAt].words}`;
      view.el.querySelector('[data-act="stepPrev"]').disabled = stepAt === 0;
      view.el.querySelector('[data-act="stepNext"]').disabled = stepAt === steps.length - 1;
    }
    /** One piece of the list as its own STL: printed as many times as the list says, and put together with dowels. */
    function pieceFile(id) {
      const b = view.editor.get();
      if (id === DOWEL_ID) {
        download(`${id}.stl`, toStl(dowelTris(), id), 'model/stl');
        view.tell(`Downloaded ${id}.stl. Print ${toPrint().inv.dowels} of it, standing up.`);
        return true;
      }
      const piece = printPieces(b).find((q) => q.id === id);
      if (!piece) return false;
      const p = piece.parts[0];
      const m = piece.parts.length > 1 ? mergeParts(piece.parts, { joined: cfg.joined }) : mergeParts([{ ...p, x: 0, y: 0, z: 0, rot: 0, tip: p.part === 'flat' ? 2 : 0, to: undefined }]);   // a flat top prints best face down
      if (!m.closed) { view.tell('That piece could not be made here.'); return false; }
      const n = toPrint().inv.rows.find((r) => r.id === id)?.count || 1;
      download(`${id}.stl`, toStl(m.tris, id), 'model/stl');
      view.tell(`Downloaded ${id}.stl. Print ${n} of it.`);
      return true;
    }
    function printNote(b, plan, inv, mode) {
      if (!b.parts.length) return 'Nothing yet. The pieces are listed here as you build.';
      const say = [`${count(inv.parts, 'piece')}, ${count(plan.joints.length, 'joined hole')}.`];
      const apart = piecesHeld(b, plan, true);
      if (apart > 1) say.push(`The model is ${apart} separate groups: their holes do not meet.`);
      if (mode !== 'none' && plan.bare) say.push(`${count(plan.bare, 'pair')} of touching pieces ${plan.bare === 1 ? 'has' : 'have'} no dowel between them.`);
      if (mode === 'all' && plan.blocked) say.push(`${count(plan.blocked, 'joined hole')} cannot take one: the dowel on the other side of a thin wall fills it.`);
      return say.join(' ');
    }
    /** The joined holes for the view to draw, while they are shown. */
    function marks() {
      if (!holes || !view) return null;
      const { plan } = toPrint();
      return plan.joints.map((j, i) => ({ key: j.key, pid: j.a, i: j.ai, on: plan.on.has(j.key), lit: i === holeAt }));
    }
    function setDowels(mode) {
      const { plan } = toPrint();
      holes = mode === 'own' && plan.joints.length > 0;
      view.editor.setDowels(mode, mode === 'own' ? [...plan.on] : []);      // your own starts from what is there
      syncExtra();
      const n = toPrint().plan.on.size;
      view.tell(!plan.joints.length ? 'No holes meet yet. Put two parts together first.'
        : mode === 'none' ? 'No dowels.' : mode === 'own' ? 'Press a hole on the model to put a dowel in it, or take it out.' : `${count(n, 'dowel')}.`);
      return true;
    }
    function toggleHole(key) {
      const { plan } = toPrint();
      const i = plan.joints.findIndex((j) => j.key === (key || plan.joints[holeAt]?.key));
      if (i < 0) return false;
      holeAt = i;
      const k = plan.joints[i].key; const own = [...plan.on];
      const had = plan.on.has(k);
      if (!had && !dowelFits(view.editor.get(), own, k)) {
        view.tell('No room: the dowel on the other side of this wall fills the hole.');
        syncExtra();
        return false;
      }
      view.editor.setDowels('own', had ? own.filter((x) => x !== k) : [...own, k]);
      view.tell(`${had ? 'Taken out' : 'A dowel'}. ${count(toPrint().plan.on.size, 'dowel')} in all.`);
      return true;
    }
    async function copyText(text, what) {
      try { await navigator.clipboard.writeText(text); view.tell('Copied.'); } catch { view.tell(`This browser would not let ${what} be copied.`); }
    }
    function copyList() { const b = view.editor.get(); copyText(inventoryText(b, toPrint(b).inv), 'the list'); }
    function download(name, data, type) {
      const a = doc.createElement('a');
      a.href = URL.createObjectURL(new Blob([data], { type }));
      a.download = name;
      doc.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    function toOneObject() {
      const b = view.editor.get();
      if (!b.parts.length) return false;
      const name = fileNameFor(b).replace(/json$/, 'stl');
      try {
        const m = mergeParts(b.parts, { joined: cfg.joined });
        if (!m.closed) { view.tell('This model could not be made into one solid object, so nothing was downloaded.'); return false; }
        download(name, toStl(m.tris, b.name), 'model/stl');
        const say = [`Downloaded ${name}: ${m.size.map((n) => Math.round(n)).join(' × ')} mm.`];
        if (m.pieces > 1) say.push(`It is ${m.pieces} separate pieces, not one: some parts do not touch.`);
        if (!fitsBed(m.size, cfg.bedMm)) say.push(`That is bigger than your ${cfg.bedMm} mm build plate.`);
        if (m.covered) say.push(`${count(m.covered, 'hole')} another part covers ${m.covered === 1 ? 'is' : 'are'} filled in.`);
        view.tell(say.join(' '));
        return true;
      } catch (err) { console.error('brick builder: one object', err); view.tell('That could not be made here.'); return false; }
    }

    function step(dir) {
      refreshList();
      if (!saved.length) return false;
      const i = saved.findIndex((s) => s.id === open);
      const next = saved[(i < 0 ? 0 : i + (dir > 0 ? 1 : -1) + saved.length) % saved.length];
      if (!next || next.id === open) return false;
      openBuild(next);
      view.tell(`Opened: ${next.name}.`);
      return true;
    }

    async function toFolder() {
      const b = view.editor.get();
      const text = toFile(b);
      const name = fileNameFor(b);
      try {
        const store = handleStore();
        const k = await kindFolder('data', { store });
        if (k && k.holder && k.source !== 'none' && await allowAgain(k.holder, 'readwrite') === 'granted') {
          let dir = k.source === 'own' ? k.holder : await subfolder(k.holder, 'data');
          if (!dir) dir = await k.holder.getDirectoryHandle(SUBFOLDERS.data || 'Data', { create: true });
          const sub = await dir.getDirectoryHandle(FOLDER_NAME, { create: true });
          const fh = await sub.getFileHandle(name, { create: true });
          const out = await fh.createWritable();
          try { await out.write(text); } finally { await out.close(); }
          view.tell(`Saved in your Nimrod folder: Data / ${FOLDER_NAME} / ${name}.`);
          return 'folder';
        }
      } catch (err) { console.error('brick builder: folder', err); }
      // No Nimrod folder on this device (or no leave to write in it): the file is downloaded instead.
      try {
        download(name, text, 'application/json');
        view.tell(`Downloaded ${name}. Set up your Nimrod folder to keep models there.`);
      } catch (err) { console.error('brick builder: download', err); view.tell('That could not be saved here.'); }
      return 'download';
    }
    async function readFile(file) {
      try {
        if (/\.stl$/i.test(file.name)) {
          const got = modelFromStl(await file.arrayBuffer(), { cells: cfg.shapeCells, name: file.name.replace(/\.stl$/i, ''), colour: view.editor.hand().colour });
          if (!got.ok) { view.tell(got.reason); return false; }
          return openMade(got.build, `It is ${got.size.map((n) => n * GRID).join(' × ')} mm.${got.left ? ' Small pieces that did not touch the rest are left out.' : ''}`);
        }
        const b = fromFile(await file.text());
        if (!b) { view.tell('That file is not a model of Nimrod parts.'); return false; }
        openBuild({ ...b, name: cleanName(b.name) }, { isNew: true });
        persist(view.editor.get());
        view.tell(`Opened ${file.name}: ${b.parts.length} part${b.parts.length === 1 ? '' : 's'}.`);
        return true;
      } catch (err) { console.error('brick builder: open', err); view.tell('That file could not be read.'); return false; }
    }

    function onAct(act, el) {
      if (act.startsWith('dowels:')) return setDowels(act.slice(7));
      if (act === 'joint') return toggleHole(el?.dataset?.joint);
      if (act === 'holes') { holes = !holes; syncExtra(); view.tell(holes ? 'Dark holes have a dowel. Press one to change it.' : 'Building again.'); return true; }
      if (act === 'holePrev' || act === 'holeNext') {
        const n = toPrint().plan.joints.length;
        if (!n) return false;
        holeAt = (holeAt + (act === 'holeNext' ? 1 : -1) + n) % n;
        syncExtra();
        view.tell(`Hole ${holeAt + 1} of ${n}.`);
        return true;
      }
      if (act === 'copyList') { copyList(); return true; }
      if (act === 'stl') return toOneObject();
      if (act === 'pieceFile') return pieceFile(el?.dataset?.piece);
      if (act === 'stepPrev' || act === 'stepNext') {
        stepAt += act === 'stepNext' ? 1 : -1;
        syncExtra();
        view.tell(view.el.querySelector('[data-step-words]').textContent);
        return true;
      }
      if (act === 'copySteps') { copyText(stepsText(buildSteps(view.editor.get(), toPrint().plan)), 'the steps'); return true; }
      if (act.startsWith('size:')) return pickSize(Number(act.slice(5)));
      if (act.startsWith('set:')) {
        const b = setBuild(act.slice(4));
        if (!b) return false;
        openBuild(b, { isNew: true });
        view.tell(`${b.name}: ${count(b.parts.length, 'piece')} and ${count(toPrint().plan.on.size, 'dowel')}. ${SETS[act.slice(4)].about}`);
        return true;
      }
      if (act === 'modelPrev') return step(-1);
      if (act === 'modelNext') return step(1);
      if (act === 'modelNew') {
        openBuild(newBuild({ name: freshName(), floorCells: cfg.floorCells }), { isNew: true });
        view.tell('A new model. Put a part down to start it.');
        return true;
      }
      if (act === 'modelCopy') {
        const b = view.editor.get();
        openBuild({ ...b, id: null, name: cleanName(`${b.name} (copy)`) }, { isNew: true });
        persist(view.editor.get());
        view.tell('A copy. Changes now go to the copy.');
        return true;
      }
      if (act === 'modelDelete') {
        if (unsavedNew) return false;
        if (deleteArmed <= now()) {
          deleteArmed = now() + DELETE_MS;
          view.tell('Press Delete again to delete this model. Nothing happens if you do not.');
          setTimeout(() => { if (!dead) syncExtra(); }, DELETE_MS + 50);
          syncExtra();
          return true;
        }
        deleteArmed = 0;
        const gone = view.editor.get();
        try { (shared || state)?.set?.({ [`${BUILD_PREFIX}${gone.id}`]: null }); } catch (err) { console.error('brick builder: delete', err); }
        refreshList();
        if (saved.length) openBuild(saved[0]); else openBuild(newBuild({ name: freshName(), floorCells: cfg.floorCells }), { isNew: true });
        view.tell(`Deleted: ${gone.name}.`);
        return true;
      }
      if (act.startsWith('example:')) {
        const b = act === 'example:board' ? boardBuild() : act === 'example:dungeon' ? dungeonBuild() : exampleBuild(act.slice(8));
        if (!b) return false;
        openBuild({ ...b, name: b.name }, { isNew: true });
        view.tell(`${b.name}${/board|dungeon/.test(act) ? '' : ', from big pieces'}: ${b.parts.length} parts. It is your own model now.`);
        return true;
      }
      if (act.startsWith('tile:')) return pressTile(Number(act.slice(5)));
      if (act === 'tileTurn') {
        if (picked < 0) return false;
        view.editor.setParts(turnTile(view.editor.get(), picked), 'tiles');
        syncExtra();
        view.tell(`Turned. ${view.el.querySelector('[data-tiles-note]').textContent}`);
        return true;
      }
      if (act.startsWith('tiles:')) {
        picked = -1;
        // Pressing again to see another one takes the place of the last, if nobody changed it: a list of forty nearly alike is no use.
        const again = mixed && mixed.id === open && mixed.sig === sigOf(view.editor.get());
        const b = layoutBuild(mixTiles({ place: act.slice(6) }), again ? { id: open } : {});
        openBuild(b, { isNew: true });
        mixed = { id: open, sig: sigOf(view.editor.get()) };
        view.tell(`${b.name}: 9 tiles, ${count(b.parts.length, 'piece')}. Nothing joins one tile to the next, so you can move them. Press again for another.`);
        return true;
      }
      if (act === 'oursPrev' || act === 'oursNext') {
        oursAt = (oursAt + (act === 'oursNext' ? 1 : -1) + ours.length) % ours.length;
        syncOurs();
        view.tell(`${ours[oursAt].name}, ${count(ours[oursAt].build.parts.length, 'part')}.`);
        return true;
      }
      if (act === 'oursUse') return openMade({ ...modelById(ours[oursAt].id).build, id: null }, 'It is your own model now.');
      if (act === 'pastPrev' || act === 'pastNext') return stepPast(0, act === 'pastNext' ? 1 : -1);
      if (act === 'timePrev' || act === 'timeNext') return stepPast(1, act === 'timeNext' ? 1 : -1);
      if (act === 'pastUse') return openMade({ ...pastNow().build, id: null }, 'It is your own model now.');
      if (act === 'askMine') { askMine(); return true; }
      if (act === 'askCopy') { askCopy(); return true; }
      if (act === 'askBuild') return askBuild();
      if (act === 'toFolder') { toFolder(); return true; }
      if (act === 'openFile') { view.el.querySelector('[data-file]')?.click(); return true; }
      return false;
    }

    return {
      async init() {
        try { shared = typeof ctx.makeState === 'function' ? ctx.makeState(SHARED_KEY) : null; } catch { shared = null; }
        try { await state?.load?.(); } catch { /* defaults */ }
        try { await shared?.load?.(); } catch { /* nothing saved yet, or offline */ }
        if (dead) return;
        const own = state?.get?.() || {};
        cfg = readConfig(own);
        refreshList();
        const first = saved.find((s) => s.id === own.open) || saved[0] || null;
        mountView(first || newBuild({ name: nextName(saved), floorCells: cfg.floorCells }));
        open = view.editor.get().id;
        unsavedNew = !first;
        lastSaved = first ? sigOf(first) : '';
        syncExtra();
        view.tell(first ? `${first.name}: ${first.parts.length} part${first.parts.length === 1 ? '' : 's'}.` : 'Put a part down to start a model.');
        const sub = (t, fn) => { try { const off = bus?.subscribe?.(t, fn); if (typeof off === 'function') offs.push(off); } catch { /* no bus */ } };
        sub(`${TYPE}/next`, () => view.scan(1));
        sub(`${TYPE}/prev`, () => view.scan(-1));
        sub(`${TYPE}/select`, () => view.select());
        sub(`${TYPE}/left`, () => view.press('left'));
        sub(`${TYPE}/right`, () => view.press('right'));
        sub(`${TYPE}/up`, () => view.press('up'));
        sub(`${TYPE}/down`, () => view.press('down'));
        sub(`${TYPE}/put`, () => view.press('put'));
        sub(LOOK_TOPIC, (p) => { if (view.el.getClientRects().length) view.press(`look:${p?.way}`); });      // said aloud, while this is on the screen
        try {
          const off = state?.subscribe?.((v) => {
            if (dead || !v) return;
            const next = readConfig(v); const was = cfg;
            if (JSON.stringify(next) === JSON.stringify(was)) return;
            cfg = next;
            if (next.sockets !== was.sockets || next.sides !== was.sides) { const b = view.editor.get(); const hand = view.editor.hand(); view.destroy(); view = null; mountView(b, hand); }
            syncExtra();
          });
          if (typeof off === 'function') offs.push(off);
        } catch { /* no live settings */ }
        try {
          const off = shared?.subscribe?.(() => { if (!dead) { refreshList(); syncExtra(); } });
          if (typeof off === 'function') offs.push(off);
        } catch { /* fine */ }
      },
      onResize() { view?.render(); },
      onHide() { try { (shared || state)?.flush?.(); } catch { /* fine */ } },
      destroy() {
        dead = true;
        asking?.abort();
        for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
        try { (shared || state)?.flush?.(); } catch { /* fine */ }
        try { shared?.destroy?.(); } catch { /* fine */ }
        view?.destroy();
        view = null;
        mount.innerHTML = '';
      },
      __probe: () => ({
        build: view?.editor.get() || null, hand: view?.editor.hand() || null, cursor: view?.editor.cursor() || null,
        saved: saved.map((s) => s.id), open, unsavedNew, lit: view?.lit() || null, say: view?.say() || '', cfg: { ...cfg },
        row: row(),
      }),
      __view: () => view,
      __readFile: (file) => readFile(file),
    };

    /** Why these parts cannot be one solid piece, or null when they can (the same join that makes the file). */
    function notSolid(parts) {
      try {
        const m = mergeParts(parts);
        return m.pieces > 1 ? 'They do not all touch, so they cannot be one piece. Move them together first, or group them.' : m.closed ? null : 'Those could not be made into one solid piece. You can group them instead.';
      } catch (err) { console.error('brick builder: merge', err); return 'Those could not be merged here.'; }
    }
    function mountView(b, hand = null) {
      view = mountBuilderView(mount, { doc, build: b, hand, sockets: cfg.sockets, sides: cfg.sides, select: true, look: true, solid: notSolid, extraHtml: EXTRA, onAct, marks, onChange: (x) => persist(x) });
      view.el.querySelector('[data-want]')?.addEventListener('input', () => { syncSizes(view.editor.get()); });
      const nameEl = view.el.querySelector('[data-name]');
      nameEl?.addEventListener('change', () => { if (view.editor.rename(nameEl.value)) persist(view.editor.get()); });
      const fileEl = view.el.querySelector('[data-file]');
      fileEl?.addEventListener('change', () => { const f = fileEl.files?.[0]; if (f) readFile(f); fileEl.value = ''; });
    }
  },
);

export { SCHEMA };
