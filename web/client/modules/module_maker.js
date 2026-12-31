// modules/module_maker.js — THE MODULE MAKER: a dashboard of tools for making a place, a game, or anything else out of things and wires (row 2.878, beta).
//
// Mike, 2026-12-27: "I was picturing something like Godot ... it would be maybe more of a dashboard that has like the scene maker"; "not even just a video
// game maker. Maybe it's a module maker." 2026-12-28: yes to the first version, and to somebody who walks and jumps.
//
// Time (maker_timeline_view.js) and Projects are opened from the picture's own bar, and are no panels of their own.
//
// FOUR PANELS, and each does one thing: Build and Play (the picture), Things (what is here, and what can be added), Numbers (the picked one, typed), and Wires. They
// share maker_project.js and never speak to each other, so any can be left out, swapped, or put on another dashboard. ON ONE PANEL ALONE (a phone, or somebody who
// added only the first), the picture's own bar opens the other three beside it, so nothing here needs four panels.
//
// What it stands on is in maker_project.js, maker_view.js, walker.js, wires_panel.js, and world_*.js. NOT HERE YET: rules, making a room's shape (the World Builder's
// floor plan does it), and a project from an AI. Saving, versions, and opening a file are save_as.js.
//
//   KEYS WORK ONLY WHILE PLAYING, and only while the picture has the keyboard: W A S D and the arrows walk, Space jumps, E presses, Escape stops. Everywhere else Space
//   is still play and pause (Mike's ruling of 2026-10-02), and in Step through it is still Next.
//   ONE SWITCH: every button on the page is in the walk, and while playing they are Forward, Back, Left, Right, Jump, Press it, and Stop.
import { registerModule, mountModule, extendCtx, offeredManifests } from '../module.js';
import { bindWalk } from '../control_walk.js';
import { openChoiceDialog } from '../choice_picker.js';
import { createWalkLight, walkLightFields, WALK_LIGHT_DEFAULTS } from '../walk_light.js';
import { flashLimit } from '../flash_limit.js';
import { createMarkedButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';
import { mountBarList } from '../maker_bar_view.js';
import { MADE_MAX, makeMade, listMade, toldApart, createMadeRows } from '../maker_made.js';
import { btn, lackLine, putStyle, createPlaying, SPEAK_FIELD } from '../maker_play.js';
import { reducedMotionOf } from '../game_kit.js';
import { escapeHtml as esc } from '../card_face.js';
import { SHARED_KEY } from '../brick_models.js';
import { skyFrom } from '../sky.js';
import { getManifest } from '../module.js';
import { allPortsOf, SET } from '../wires.js';
import { namedEnds } from '../ports.js';
import { DASHBOARD_GO_TOPIC } from '../dashboard_nest.js';
import { mountWiresPanel } from '../wires_panel.js';
import { musicFor } from '../maker_music.js';
import { songsIn, ROW as SONG_BOOK } from '../songs_kept.js';
import { drawingsIn, ROW as DRAWING_BOOK } from '../drawing_kept.js';
import { isDrawn, drawnOf, drawnIn, withDrawing, withDrawings } from '../maker_drawings.js';
import { SHARED_KEY as SOUNDS } from '../sound_names.js';
import { ROW, createProject, openProject, readProject, fromFile } from '../maker_project.js';
import { createSaved, readSaved, handOver, FILE_MOST } from '../save_as.js';
import { BY_MOST, cleanBy, makeShare, readShareFile } from '../share_file.js';
import { projectKind, packProject, unpackProject, insideOf, wordsIn, broughtIn, rebrought } from '../share_project.js';
import { makeShareZip, openShareZip, isZip } from '../share_zip.js';
import { myModels } from '../models_kept.js';
import { freeName } from '../home_dashboard.js';
import { createSaveView } from '../save_as_view.js';
import { STARTS, SAY_MOST, NAME_MOST, CODE_MOST, HINT_MOST, STORY_MOST, FACES, faceOf, locks } from '../maker_puzzles.js';
import { MAKER_ASK_TOPIC, takeAsk } from '../maker_ask.js';
import { SHARED_KEY as OLD_ROOMS, ROOM_PREFIX, savedRooms } from '../escape_mine.js';
import { bringRoom } from '../escape_bring.js';
import { mountMakerView } from '../maker_view.js';
import { stepWords } from '../maker_trace.js';
import { LINE } from '../maker_timeline.js';
import { mountLine } from '../maker_timeline_view.js';
import { GUIDES, readGuide, mountGuide } from '../maker_guide.js';
import { createOpened, mayOpen } from '../maker_opened.js';
import { selectionFor, renderOptions } from '../edit_mode.js';
import { VIEWS, MOVES } from '../orbit3d.js';
import { SIZES, TURN_STEP, nextSize, nextTurn, freeSize, freeTurn, addThing, removeThing, changeThing, keepIn, openSpot, thingIn, tintRoom, sizeOf, BODY } from '../world_place.js';
import { shelf, forWall, canHue, hasLight, canBody, bodyOf, createMaker } from '../world_things.js';
import { newWords } from '../browser_translate.js';

export const MAKER_TYPES = Object.freeze({ view: 'module_maker', things: 'maker_things', numbers: 'maker_numbers', wires: 'maker_wires' });
/** What Numbers shows for a thing: [{ key, label, value, step, min, max, unit }]. Pure. */
export function numbersOf(t, size) {
  const [w, h, d] = size, n = (key, label, step, min, max, unit) => ({ key, label, value: Math.round((Number(t[key]) || 0) * 100) / 100, step, min, max, unit });
  return [...(t.wall ? [n('along', 'Left or right', 0.25, -Math.max(w, d) / 2, Math.max(w, d) / 2, 'meters')] : [n('x', 'Left or right', 0.25, -w / 2, w / 2, 'meters'), n('z', 'Back or front', 0.25, -d / 2, d / 2, 'meters')]),
    n('y', 'How high', 0.1, 0, h, 'meters'), ...(t.wall ? [] : [n('turn', 'Turned', TURN_STEP, 0, 359, 'degrees')]), n('size', 'Size', 0.25, SIZES[0], SIZES.at(-1), 'times')];
}
/** A typed number made one the place can keep: a whole degree, and a size to two places between the smallest and the biggest (world_place.js). Pure. */
export function fitNumber(key, v) {
  if (!Number.isFinite(v)) return null;
  if (key === 'turn') return freeTurn(v);
  if (key === 'size') return freeSize(v);
  return v;
}
/** One press of + or -, from wherever it is: to the next step there is, so 1.1 goes to 1.25 or 1, and 50 degrees to 90 or 45. Pure. */
export function stepNumber(key, had, by) {
  if (key === 'size') return nextSize(had, Math.sign(by));
  if (key === 'turn') return by > 0 ? nextTurn(had) : freeTurn((Math.ceil(had / TURN_STEP) - 1) * TURN_STEP);
  return Math.round(((Number(had) || 0) + Number(by)) * 1000) / 1000;
}

/** The first project: the starter house, with a button that works a lamp and a wall that goes round the colors in a day, so Play shows something at once. */
export function firstWires(project) {
  const { place } = project.get(), lamp = place.rooms.a?.things.find((t) => t.of === 'floorlamp');
  if (!lamp || !place.rooms.b) return;
  const got = addThing(place, 'a', 'button', { wall: 'north', y: 1.2 });
  if (!got) return;
  const made = changeThing(got.place, 'a', got.id, { along: 0.95 }), at = (r, t) => `${place.id}.${place.rooms[r].id}${t ? `.${t}` : ''}`;
  project.change({ place: made });
  project.addWire({ from: { instance: at('a', got.id), port: 'pressed' }, to: { instance: at('a', lamp.id), port: 'toggle' } });
  project.addWire({ from: { instance: 'day', port: 'hour' }, to: { instance: at('b'), port: 'wallhue' } });
  project.settled();
}

/** Start what was asked for. Only when it is known what is kept, or a project changed on another device could be put away in an older form. */
function begin(project, kind, sure) {
  if (!kind.room && !Object.hasOwn(STARTS, kind)) return;
  if (!sure) { project.tell('Your other projects could not be checked, so nothing was started. Try New again when the connection is back.'); return; }
  if (kind.room) {      // a room from the Escape room maker, as a copy: what is kept there is not written
    if (bringRoom(kind.room, 'x')) project.start('', (id) => bringRoom(kind.room, id)); else project.tell('That room could not be read. It is still in the Escape room maker.');
    return;
  }
  if (!project.start(kind)) return;
  if (kind === 'house') firstWires(project); else if (Object.hasOwn(GUIDES, kind)) project.setGuide({ id: kind, project: project.get().id, played: false, away: false });
}

/** The shared project for a module's context, made the first time any of the four asks. */
function projectFor(ctx) {
  const row = (k) => { try { return ctx.makeState?.(k) || null; } catch { return null; } };
  const root = ctx.rootBus || ctx.bus;
  return openProject(root, () => {
    const state = row(ROW), bricks = row(SHARED_KEY), old = row(OLD_ROOMS), ask = takeAsk();
    const p = createProject({ state, rootBus: root, brickRow: () => { try { return bricks?.get?.() || {}; } catch { return {}; } },
      panels: () => { try { return (ctx.screenPanels?.() || []).filter((x) => !Object.values(MAKER_TYPES).includes(x.type)); } catch { return []; } },
      portsOfPanel: (type, id) => namedEnds(root, id, allPortsOf(type, getManifest(type)).filter((p) => !p.id.startsWith(SET))),   // a panel's setting takes a rule, which the Edit panel makes
       titleOf: (type) => getManifest(type)?.title || type,
       clock: () => new Date(ctx.clock?.now ? ctx.clock.now() : Date.now()), lessMotion: reducedMotionOf(ctx), flashLimit: () => flashLimit(ctx), makeMusic: musicFor(ctx, () => p.rowFor(SOUNDS)) });
    p.opened = createOpened({ project: p, panelRec: (id) => ctx.panelRec?.(id) || null, manifestOf: getManifest });
    p.canOpen = () => { let here = []; try { here = (ctx.screenPanels?.() || []).filter((x) => mayOpen(x.type) && ctx.panelRec?.(x.id)?.state); } catch { here = []; }
      return [...here.map((x) => ({ value: `panel:${x.id}`, label: `${x.name} (on this dashboard)` })), ...offeredManifests().filter((m) => mayOpen(m.type, m)).map((m) => ({ value: `type:${m.type}`, label: m.title || m.type })).sort((a, b) => a.label.localeCompare(b.label))]; };
    const rows = new Map(); p.rowFor = (k) => { if (!rows.has(k)) rows.set(k, row(k)); return rows.get(k); };
    // Asked each time: Songs may be a panel on another screen.
    p.songBook = async () => { const h = p.rowFor(SONG_BOOK); await h?.load?.(); if (h?.answered && !await h.answered()) throw new Error('not known'); return songsIn(h?.get?.()); };
    p.drawingBook = async () => { const h = p.rowFor(DRAWING_BOOK); await h?.load?.(); if (h?.answered && !await h.answered()) throw new Error('not known'); return drawingsIn(h?.get?.()); };
    p.made = createMadeRows({ here: state, keepHere: p.keepBeside, openLogin: (o) => ctx.makeMadeRow?.(o) }); const end = p.destroy; p.destroy = () => { p.made.destroy(); end(); };
    p.bricks = bricks; p.old = old; p.handOver = ctx.handOver; p.models = ctx.models; Promise.resolve(old?.load?.()).catch(() => {});
    // Not saved over a project that is still on its way: a row that has not been read yet looks empty.
    p.settling = p.ready.then((sure) => { if (ask) begin(p, ask, sure); else if (!state?.get?.()?.project) firstWires(p); });
    return p;
  });
}
const thingOf = (project) => { const e = project.ends().find((x) => x.id === project.picked()); return e ? { e, t: e.part.thing ? thingIn(project.get().place, e.room, e.part.thing) : null } : null; };
const makerFor = (project) => createMaker({ row: () => project.thingRow() });
const own = (o, k) => !!o && Object.hasOwn(o, k), NO_ROOM = 'There is no room to keep that drawing. Delete a project you do not need first.';
/** Somebody's drawings, as they are now, or null when that could not be found out, which is said. */
async function drawingsOf(project) { try { return await project.drawingBook?.() || []; } catch { project.tell('Your drawings could not be checked. Try again when the connection is back.'); return null; } }
const boxFor = (project) => { const maker = makerFor(project); return (t) => maker.get(t).size; };
const STOP_FIRST = '<p>Press Stop to change things.</p>';

// ---- An open module's settings, and what it sends and takes (maker_opened.js) ----
/** Whose settings these are, in words, before any of them. */
function whichHtml(o) {
  const name = esc(o.title());
  if (!o.isCopy()) return `<div class="mk-which"><p><b>This is the real one.</b> A change here changes ${name} on your dashboard, and Undo does not take it back.</p><div class="mk-row">${btn('copyit', 'Make a copy to change instead')}</div></div>`;
  return `<div class="mk-which"><p><b>This is your copy.</b> A change here stays in this project${o.real() ? `, and ${name} on your dashboard stays as it is` : ''}.</p>${o.real() ? `<div class="mk-row">${btn('usereal', 'Change the real one instead')}${btn('putback', 'Put these settings on the real one')}</div>` : ''}</div>`;
}
function mountSettings(el, project) {
  const o = project.opened;
  let was = '', view = null, off = null;
  const gone = () => { view?.destroy(); view = null; try { off?.(); } catch { /* gone */ } off = null; was = ''; };
  return {
    draw() {
      if (project.playing()) { gone(); el.innerHTML = `<h2>Settings</h2>${STOP_FIRST}`; return; }
      // Made again when it is another module or another keeper; otherwise a box being typed in stays.
      if (was === o.key()) { if (!/^(INPUT|TEXTAREA)$/.test(el.ownerDocument.activeElement?.tagName || '') || !el.contains(el.ownerDocument.activeElement)) view?.refresh(); return; }
      gone(); was = o.key();
      el.innerHTML = `${whichHtml(o)}<div data-opts></div>`;
      const rec = o.rec();
      view = renderOptions(el.lastChild, selectionFor(rec), { typed: true });
      if (!o.isCopy()) off = rec.state.subscribe?.(() => { const at = el.ownerDocument.activeElement; if (!(el.contains(at) && /^(INPUT|TEXTAREA)$/.test(at.tagName))) view?.refresh(); });
    },
    act(a) { if (a === 'copyit') o.makeCopy(); else if (a === 'usereal') o.useReal(); else if (a === 'putback') o.putBack(); },
    destroy: gone,
  };
}
/** Its parts and rules, for one that is a list, with its settings a press away. For any other, the settings. */
function mountParts(el, project) {
  const o = project.opened;
  let tab = 'parts', spots = [], all = null, asked = null, inner = null, drawn = '';
  const has = () => !!o.lists();
  const row = () => { const k = o.lists().row; return k ? project.rowFor(k)?.get?.() || {} : null; };
  /** A game or a story to start from. Asked for once, as the stories are files. */
  function look() {
    const L = o.lists(); if (asked === L) return;
    asked = L; all = null;                      // another module opened has others
    const h = L.row ? project.rowFor(L.row) : null;
    Promise.resolve(h?.load?.()).catch(() => {}).then(() => L.all(row())).catch(() => []).then((got) => { if (asked !== L) return; all = got; if (el.isConnected) draw(); });
  }
  const spot = (x) => spots.push(x) - 1;
  const press = (x) => btn(`spot:${spot(x)}`, x.label, x.options ? ' aria-haspopup="dialog"' : '');
  const box = (b) => { const i = spot(b), name = esc(b.label);
    return b.long ? `<label class="mk-word"><span>${name}</span><textarea data-spot="${i}" maxlength="${b.most}" rows="3">${esc(b.v)}</textarea></label>`
      : `<label class="mk-word${b.number ? ' mk-few' : ''}"><span>${name}</span><input data-spot="${i}" ${b.number ? 'type="number" step="1"' : `type="text" maxlength="${b.most}"`} value="${esc(b.v)}" autocomplete="off"></label>`; };
  /** A rule reads as one sentence, with a box where a number or new words stand. Anything else is its boxes, then what is so. */
  const inSentence = (b) => `<input class="mk-in" data-spot="${spot(b)}" aria-label="${esc(b.label)}" ${b.number ? 'type="number" step="1"' : `type="text" maxlength="${b.most}"`} value="${esc(b.v)}" autocomplete="off">`;
  const rowHtml = (r) => { const acts = r.acts.filter(Boolean), said = r.say.filter((x) => typeof x === 'string').join(' ');
    return `<div class="mk-part">${r.rule ? `<p>${r.say.map((x) => (typeof x === 'string' ? esc(x) : inSentence(x))).join('')}</p>` : `${r.say.filter((x) => typeof x !== 'string').map(box).join('')}${said ? `<p>${esc(said)}</p>` : ''}`}${acts.length ? `<div class="mk-row">${acts.map(press).join('')}</div>` : ''}</div>`; };
  function partsHtml() {
    const L = o.lists(), t = o.taken();
    if (!t) {
      look();
      return `<h2>Take one apart</h2><p>${esc(L.about)} Pick one, and you get a copy of it to change.</p>${!all ? '<p>Looking…</p>' : !all.length ? '<p>None could be found.</p>' : `<div class="mk-row">${all.map((x) => press({ label: x.name, go: () => ({ take: x.list }) })).join('')}</div>`}`;
    }
    if (!t.list) return `<p role="status"><b>This ${L.noun} can’t be read.</b> ${esc(t.why)}</p><div class="mk-row">${btn('leavelist', 'Put it down')}</div>`;
    return `<div class="mk-which"><p><b>This is your copy.</b> The ${L.noun} you started from stays as it is.</p><div class="mk-row">${L.keep ? btn('keep', L.keepLabel) : ''}${btn('leavelist', `Pick another ${L.noun}`)}</div></div>
      <div role="status">${t.problems.length ? `<p><b>It can’t be played yet:</b></p><ul>${t.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '<p>It can be played.</p>'}${t.advice.length ? `<ul>${t.advice.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}</div>
      ${L.parts(t.list).map((p) => `<h3>${esc(p.title)}</h3>${p.rows.map(rowHtml).join('')}`).join('')}`;
  }
  function draw() {
    const on = has() && !project.playing(), parts = on && tab === 'parts';
    if (el.children.length !== 2) { el.innerHTML = '<div data-tabs></div><div data-in></div>'; inner = null; drawn = ''; }
    const [top, body] = el.children;
    top.innerHTML = on ? `<div class="mk-row" style="margin-bottom:.6em">${btn('tab:parts', 'Parts and rules', `${parts ? ' is-go' : ''} aria-pressed="${parts}"`)}${btn('tab:settings', 'Settings', `${parts ? '' : ' is-go'} aria-pressed="${!parts}"`)}</div>` : '';
    if (!parts) { if (!inner) { body.innerHTML = '<div></div>'; inner = mountSettings(body.firstChild, project); drawn = ''; } inner.draw(); return; }
    inner?.destroy(); inner = null;
    spots = [];
    const html = partsHtml();
    if (html === drawn) return;
    const at = el.ownerDocument.activeElement, key = at && body.contains(at) ? at.dataset.spot ?? at.dataset.act : null, typed = at?.dataset?.spot !== undefined;
    drawn = html; body.innerHTML = html;
    if (key != null) [...body.querySelectorAll(typed ? '[data-spot]' : '[data-act]')].find((x) => (typed ? x.dataset.spot : x.dataset.act) === key)?.focus({ preventScroll: true });
  }
  /** What a press or a pick gave: a list to keep, one to take, or something else to choose first. */
  function took(got) {
    if (!got) return;
    if (got.take) { o.setList(got.take, 'This is your copy. Change what you like.'); return; }
    if (typeof got.options !== 'function') { o.setList(got); return; }
    if (project.choosing) return;
    const shut = () => { project.choosing = null; };
    project.choosing = openChoiceDialog({ title: got.title, value: null, options: got.options(), onCancel: shut, onPick: (v) => { shut(); took(got.go(v)); } });
  }
  const typed = (e) => { const x = spots[e.target.dataset?.spot]; if (!x?.set) return; if (!o.setList(x.set(e.target.value))) { drawn = ''; draw(); } };
  el.addEventListener('change', typed);
  return {
    draw,
    act(a, arg) {
      if (a === 'tab') { tab = arg; draw(); [...el.querySelectorAll('[data-act]')].find((b) => b.dataset.act === `tab:${arg}`)?.focus({ preventScroll: true }); }
      else if (a === 'spot') { const x = spots[arg]; took(x?.options ? x : x?.go()); }
      else if (a === 'leavelist') { asked = null; o.leaveList(); }
      else if (a === 'keep') {
        const L = o.lists(), t = o.taken(), h = project.rowFor(L.row);
        if (t.problems.length) { project.tell(`It can’t be played yet, so it was not put there. ${t.problems[0]}`); return; }
        if (!h) { project.tell('That could not be saved here.'); return; }
        try { h.set(L.keep(t.list, project.get().id, Date.now())); project.tell(L.kept); } catch (err) { console.error('module maker: keep', err); project.tell('That could not be saved.'); }
      } else inner?.act(a, arg);
    },
    destroy() { inner?.destroy(); inner = null; el.removeEventListener('change', typed); },
  };
}
function mountSignals(el, project) {
  const lines = (list, none) => (list.length ? `<ul>${list.map((p) => `<li>${esc(p.label || p.id)}</li>`).join('')}</ul>` : `<p>${none}</p>`);
  return { act() {}, draw() {
    const e = project.ends()[0];
    el.innerHTML = `<h2>${esc(project.opened.title())}</h2><h3>It sends</h3>${lines(e?.sends || [], 'Nothing yet.')}<h3>It takes</h3>${lines(e?.takes || [], 'Nothing yet.')}<p>Wires join these to other things. Press Play to run the wires.</p>`;
  } };
}
/** A pane that is one thing for a place, and another for an open module. */
const either = (place, module) => (el, project, root, light, keepLight) => {
  let now = null, kind = null;
  const pick = () => { const k = !!project.get().module; if (k !== kind) { now?.destroy?.(); el.innerHTML = '<div></div>'; kind = k; now = (k ? module : place)(el.firstChild, project, root, light, keepLight); } return now; };
  return { draw: () => pick().draw(), act: (...a) => pick().act(...a), destroy() { now?.destroy?.(); now = null; kind = null; } };
};

// ---- Things ----
function mountThings(el, project, root, light, keepLight = (f) => f()) {
  let adding = false;
  const box = boxFor(project);
  function draw() {
    const place = project.get().place, room = project.room(), all = project.ends().filter((e) => e.room === room && e.kind !== 'room');
    if (project.playing()) { el.innerHTML = `<h2>Things</h2>${STOP_FIRST}`; return; }
    el.innerHTML = adding
      ? `<h2>Add something</h2><div class="mk-row">${btn('list', '◀ Back', ' is-go')}</div><h3>From Drawing</h3><div class="mk-row">${btn('draw:hang', 'Hang a drawing on the wall', ' aria-haspopup="dialog"')}${btn('draw:stand', 'Stand a drawing up', ' aria-haspopup="dialog"')}</div>${shelf(project.bricks?.get?.() || {}, { people: true }).map((g) => `<h3>${esc(g.group)}</h3><div class="mk-row">${g.items.map((i) => btn(`add:${i.of}`, i.label)).join('')}</div>`).join('')}`
      : `<h2>Things in ${esc(place.rooms[room].name)}</h2><div class="mk-row">${Object.entries(place.rooms).map(([k, r]) => btn(`room:${k}`, r.name, ` aria-pressed="${k === room}"`)).join('')}</div>
        <h3>Here</h3><div class="mk-row">${all.map((e) => btn(`pick:${e.id}`, e.name.replace(` in ${place.rooms[room].name}`, ''), ` aria-pressed="${project.picked() === e.id}"`)).join('')}${btn('add', 'Add something', ' is-go')}</div>`;
  }
  /** One more thing, in the first free spot. `more`: what else changes with it. */
  function add(of, on, more = {}) {
    const place = project.get().place, room = project.room(), got = addThing(place, room, of, on ? { wall: 'north', y: on.up } : {}); if (!got) return false;
    const was = thingIn(got.place, room, got.id), sized = Object.keys(more).length ? boxFor({ thingRow: () => withDrawings(project.thingRow(), more) }) : box, t = openSpot(got.place, room, was, sized), full = was.wall && t === was, kept = keepIn(got.place, room, t, sized(t));
    adding = false; project.change({ ...more, place: changeThing(got.place, room, got.id, kept) }, full ? 'There is no free spot on this wall, so it’s in the middle. Move it where you want it.' : ''); project.pick(`${place.id}.${place.rooms[room].id}.${got.id}`); return true;
  }
  /** A list of somebody's drawings, to put one in the room. The project gets a copy (maker_drawings.js). */
  async function pickDrawing(hang) {
    const all = await drawingsOf(project); if (!all || project.playing() || !el.isConnected) return;
    if (!all.length) { project.tell('You have no drawings yet. Make one in Drawing first.'); return; }
    const shut = () => { project.choosing = null; }; project.choosing?.close?.();
    project.choosing = openChoiceDialog({ title: hang ? 'Hang which drawing?' : 'Stand which drawing up?', options: all.map((d, i) => ({ value: String(i), label: d.name })), onCancel: shut, onPick: (v) => {
      shut(); const d = all[Number(v)], had = project.get().drawings, got = own(had, d.id) ? { drawings: had } : withDrawing(had, d);
      if (got.why) { project.tell(got.why); return; } if (!project.fits(got)) { project.tell(NO_ROOM); return; }
      add(drawnOf(d.id), hang ? { up: 1.5 } : null, got);
    } });
  }
  // What is added can have a colon in its own name, `brick:<id>` or `cast:<id>` (world_things.js), and that came apart: every one of them went in as "Something that is gone".
  function act(a, first, more) {
    const arg = more === undefined ? first : `${first}:${more}`;
    if (a === 'draw') { pickDrawing(arg === 'hang'); return; }
    if (a === 'list') adding = false; else if (a === 'room') { project.enter(arg); return; } else if (a === 'pick') { project.pick(arg); return; }
    else if (a === 'add' && !arg) adding = true;
    else if (a === 'add') { if (add(arg, forWall(arg))) return; }
    draw();
  }
  // The models somebody brought in are kept on this device, and it has to be asked for them once. Without this they were on the shelf in the World Builder and not here.
  if (!myModels.list().length) myModels.load().then((all) => { if (all.length && el.isConnected) keepLight(draw); });
  return { draw, act };
}

// ---- Numbers ----
function mountNumbers(el, project) {
  const box = boxFor(project);
  let was = '';
  function draw() {
    const got = thingOf(project);
    if (project.playing()) { was = ''; el.innerHTML = `<h2>Numbers</h2>${STOP_FIRST}`; return; }
    if (!got) { was = ''; el.innerHTML = '<h2>Numbers</h2><p>Pick something, in the picture or in the list of things.</p>'; return; }
    const { e, t } = got, place = project.get().place, r = place.rooms[e.room];
    const hue = (key, label, v) => `<div class="mk-num"><span>${label}</span>${btn(`step:${key}:-15`, '−', ` aria-label="${label}: less"`)}<input type="number" inputmode="decimal" data-num="${key}" min="0" max="359" step="15" value="${Number.isFinite(v) ? v : ''}" placeholder="its own" aria-label="${label}">${btn(`step:${key}:15`, '+', ` aria-label="${label}: more"`)}</div>`;
    const rows = t ? numbersOf(t, sizeOf(place, e.room)).map((n) => `<div class="mk-num"><span>${n.label} (${n.unit})</span>${btn(`step:${n.key}:${-n.step}`, '−', ` aria-label="${n.label}: less"`)}<input type="number" inputmode="decimal" data-num="${n.key}" step="${n.step}" value="${n.value}" aria-label="${n.label}, in ${n.unit}">${btn(`step:${n.key}:${n.step}`, '+', ` aria-label="${n.label}: more"`)}</div>`).join('')
      + (canHue(t) ? hue('hue', 'Color, 0 to 359', t.hue) : '') + (canBody(t.of) ? `<div class="mk-row">${btn('body', bodyOf(t) ? 'Make it a paper cutout' : 'Give it a 3D body (beta)')}</div>` : '') + (isDrawn(t.of) ? `<div class="mk-row">${btn('hang', t.wall ? 'Stand it on the floor' : 'Hang it on the wall')}${btn('newest', 'Use the newest one from Drawing')}</div><p>This is a copy. A change you make in Drawing comes here when you press that.</p>` : '') : e.kind === 'room' ? hue('wallhue', 'Wall color, 0 to 359', r.wallhue) + hue('floorhue', 'Floor color, 0 to 359', r.floorhue) : '<p>A door’s look is changed in the World Builder, for now.</p>';
    const d = project.does(e.id) || {}, word = (key, label, v, most) => `<label class="mk-word"><span>${label}</span><input type="text" data-word="${key}" maxlength="${most}" value="${esc(v || '')}" autocomplete="off"></label>`;
    const does = e.kind === 'room' ? '' : `<h3>When somebody plays</h3>${word('name', 'What it is called', d.name, NAME_MOST)}${word('say', e.kind === 'door' ? 'What it says when they go through' : locks(d) ? 'What it says once it is open' : 'What it says when it is pressed', d.say, SAY_MOST)}${lockHtml(e, d, word)}${clueHtml(e, d)}`
      + (e.kind !== 'door' && (d.say || d.later) ? word('later', 'What it says later, when a wire tells it to', d.later, SAY_MOST) : '')
      + (e.kind !== 'door' ? `<div class="mk-row" style="margin-bottom:.5em">${btn('hidden', d.hidden ? 'Have it there from the start' : 'Hide it, for a wire to show')}</div>` : '')
      + (locks(d) ? word('shut', 'What it says while it is locked', d.shut, SAY_MOST) : '')
      + (!d.code ? `<div class="mk-row">${btn('lock', d.locked ? 'Take the lock off' : 'Lock it, for a wire to open')}</div>` : '');
    const html = `<h2>${esc(e.name)}</h2>${rows}${does}<div class="mk-row">${t && hasLight(t.of) ? btn('light', t.off ? 'Turn it on' : 'Turn it off') : ''}${t ? btn('take', 'Take it away') : ''}${e.kind === 'room' ? '' : btn('whole', 'The room itself')}</div>`;
    if (html === was) return;                // a box being typed in is not swept away by something else changing
    const had = el.ownerDocument.activeElement, key = had && el.contains(had) ? had.dataset.num || had.dataset.word || had.dataset.act : null;
    was = html; el.innerHTML = html;
    if (key) [...el.querySelectorAll('[data-num],[data-word],[data-act]')].find((x) => (x.dataset.num || x.dataset.word || x.dataset.act) === key)?.focus();
  }
  /** A list to choose from: a button with what is chosen, which opens the shared list (choice_picker.js). */
  const LISTS = {
    kind: { title: 'A code opens it, made of', of: () => [['', 'Letters and numbers'], ...Object.entries(FACES).map(([k, f]) => [k, f.label])] },
    about: { title: 'It is a clue for', of: (e) => [['', 'Nothing'], ...project.ends().filter((x) => x.id !== e.id && project.does(x.id)?.code).map((x) => [x.id, x.name])] },
  };
  const pick = (key, e, d) => { const L = LISTS[key], now = L.of(e).find(([v]) => v === (d[key] || ''))?.[1] || 'Something that is gone';
    return `<div class="mk-word"><span>${L.title}</span><div class="mk-row">${btn(`choose:${key}`, now, ` aria-haspopup="dialog" aria-label="${esc(`${L.title}: ${now}`)}"`)}</div></div>`; };
  function choose(key, e) {
    if (project.choosing) return;
    const shut = () => { project.choosing = null; };
    project.choosing = openChoiceDialog({ title: LISTS[key].title, value: project.does(e.id)?.[key] || '', options: LISTS[key].of(e).map(([value, label]) => ({ value, label })), onCancel: shut, onPick: (v) => { shut(); project.setDoes(e.id, { [key]: v }); } });
  }
  /** What its code is made of, and the code: typed, or pressed round for pictures, colors, and levers. */
  function lockHtml(e, d, word) {
    return `${pick('kind', e, d)}`
      + (d.kind ? `<div class="mk-row">${[...d.code].map((c, i) => btn(`face:${i}`, faceOf(d, c), ` aria-label="Part ${i + 1}: ${faceOf(d, c)}. Press for the next one"`)).join('')}</div><div class="mk-row">${btn('longer', 'One more')}${d.code.length > 1 ? btn('shorter', 'One less') : ''}${btn('nocode', 'No code')}</div>`
        : word('code', 'The code (empty for none)', d.code, CODE_MOST))
      + (d.code ? `<div class="mk-row">${btn('mixed', d.mixed ? 'Keep the same code' : 'A new code each time')}</div>${[0, 1, 2].map((i) => word(`hint${i}`, `Hint ${i + 1}${i ? '' : ' (the answer comes last by itself)'}`, d.hints?.[i], HINT_MOST)).join('')}` : '');
  }
  function clueHtml(e, d) {
    const all = project.ends().filter((x) => x.id !== e.id && project.does(x.id)?.code);
    if (!all.length && !d.about) return '';
    return `${pick('about', e, d)}${d.about ? '<p>{all} in its words is the whole code, and {1} is the first part.</p>' : ''}`;
  }
  /** The project's copy of a drawing, changed for the one that is in Drawing now. */
  async function newest(of) {
    const all = await drawingsOf(project); if (!all || project.playing() || !el.isConnected) return;
    const mine = drawnIn(of, project.thingRow()), d = mine && all.find((x) => x.id === mine.id);
    if (!d) { project.tell('That one is not in your Drawing. The copy here stays as it is.'); return; }
    const got = withDrawing(project.get().drawings, d); if (got.why) { project.tell(got.why); return; }
    if (!project.fits(got)) { project.tell(NO_ROOM); return; }
    if (!project.change(got, `“${d.name}” is the newest one now.`)) project.tell('It is the newest one already.');
  }
  function set(key, v) {
    const got = thingOf(project); if (!got) return;
    const { e, t } = got, place = project.get().place;
    if (key === 'wallhue' || key === 'floorhue') { project.change({ place: tintRoom(place, e.room, key === 'wallhue' ? 'walls' : 'floor', v === null ? null : ((v % 360) + 360) % 360) }); return; }
    if (!t) return;
    const n = key === 'hue' ? (v === null ? undefined : ((v % 360) + 360) % 360) : fitNumber(key, v);
    if (n === null) { was = ''; draw(); return; }
    const next = { ...t, [key]: n };
    if (!project.change({ place: changeThing(place, e.room, t.id, keepIn(place, e.room, next, box(next))) })) { was = ''; draw(); }
  }
  function act(a, arg, by) {
    const got = thingOf(project); if (!got) return;
    const { e, t } = got, place = project.get().place;
    if (a === 'step') {
      const r = place.rooms[e.room], had = t ? t[arg] : r[arg];
      set(arg, stepNumber(arg, had, Number(by)));
    } else if (a === 'body' && t) project.change({ place: changeThing(place, e.room, t.id, { ...t, look: bodyOf(t) ? '' : BODY }) });
    else if (a === 'hang' && t) {
      const next = t.wall ? { ...t, wall: undefined, along: undefined, x: 0, z: 0, y: 0, turn: 0 } : { ...t, wall: 'north', along: 0, y: 1.5, x: undefined, z: undefined, turn: undefined };
      project.change({ place: changeThing(place, e.room, t.id, keepIn(place, e.room, openSpot(place, e.room, next, box), box(next))) });
    } else if (a === 'newest' && t) newest(t.of);
    else if (a === 'choose') choose(arg, e);
    else if (a === 'hidden') project.setDoes(e.id, { hidden: !project.does(e.id)?.hidden });
    else if (a === 'mixed') project.setDoes(e.id, { mixed: !project.does(e.id)?.mixed });
    else if (a === 'nocode') project.setDoes(e.id, { kind: '', code: '' });
    else if (['face', 'longer', 'shorter'].includes(a)) {
      const d = project.does(e.id), c = [...d.code], n = FACES[d.kind].faces.length;
      if (a === 'face') c[arg] = String((Number(c[arg]) + 1) % n); else if (a === 'longer') c.push('0'); else c.pop();
      project.setDoes(e.id, { code: c.join('') });
    } else if (a === 'lock') project.setDoes(e.id, { locked: !project.does(e.id)?.locked });
    else if (a === 'light' && t) project.change({ place: changeThing(place, e.room, t.id, { off: t.off ? undefined : true }) });
    else if (a === 'take' && t) project.change({ place: removeThing(place, e.room, t.id) }, 'Taken away. Undo brings it back.');
    else if (a === 'whole') project.pick(`${place.id}.${place.rooms[e.room].id}`);
  }
  el.addEventListener('change', (ev) => { const i = ev.target.closest?.('[data-num],[data-word]');
    if (i?.dataset.word) { const got = thingOf(project); const h = /^hint(\d)$/.exec(i.dataset.word), more = !h ? { [i.dataset.word]: i.value } : { hints: [0, 1, 2].map((k) => (k === Number(h[1]) ? i.value : project.does(got.e.id)?.hints?.[k] || '')) };
      if (got && !project.setDoes(got.e.id, more)) { was = ''; draw(); } return; }
    if (i) set(i.dataset.num, i.value.trim() === '' && /hue$/.test(i.dataset.num) ? null : i.value.trim() === '' ? NaN : Number(i.value)); });
  return { draw, act };
}

// ---- Wires ----
function mountWires(el, project, root, light) {
  el.innerHTML = '<div data-held></div><div data-list></div><div data-mine></div><div data-happened></div>';
  const [held, list, mine, past] = el.children, own = mountBarList(mine, project, { btn }); let pastWas = '';
  const panel = mountWiresPanel(list, { stepped: (b) => light?.()?.lightOn(b), wiring: { bus: root, rec: (id) => (project.get().module && id === project.moduleAt() ? project.opened.inside(id) : null), notes: { get: () => project.notes(), set: (n) => project.setNotes(n) }, ends: () => project.allEnds(), addWire: project.addWire, dropWire: project.dropWire,
    list: () => { const bad = project.broken(); return project.get().wires.map((w) => { const id = `link:${w.from.instance}/${w.from.port}>${w.to.instance}/${w.to.port}`; return { id, kind: 'link', from: w.from, to: w.to, off: bad.get(id) || '' }; }); } } });
  return { draw() { const on = project.playing(); held.innerHTML = on ? `<h2>Wires</h2>${STOP_FIRST}` : ''; list.hidden = mine.hidden = on || project.looking() !== null; if (!on) { panel.refresh(); own.draw(); } paintPast(); },
    act(a, by) { if (own.act(a, by)) return; const n = project.happened()?.length || 0, i = project.looking(); if (a === 'happened' && n) project.look(i === null ? 0 : (i + Number(by) + n) % n); else if (a === 'happenedoff') project.look(null); },
    back() { if (project.looking() === null) return panel.back(); project.look(null); return true; },
    destroy() { panel.destroy(); own.destroy(); queueMicrotask(() => project.look(null)); } };        // after, because the page is in the middle of putting this away
  /** What went along the wires the last time it was played: a line, or one step of it with the picture as it was then. Next goes round, so one button is enough. */
  function paintPast() {
    const steps = project.playing() ? null : project.happened(), i = project.looking(), at = el.ownerDocument.activeElement, key = past.contains(at) ? at.dataset.act : '';
    let html = '';
    if (steps && i !== null) {
      const w = stepWords(steps[i], i, steps.length, project.allEnds());
      html = `<h2>What happened</h2><div role="status"><p><b>${esc(w.when)}</b></p><p>${esc(w.what)}</p></div><div class="mk-row">${btn('happened:1', 'Next', ' is-go')}${btn('happened:-1', 'Back')}${btn('happenedoff', 'Done')}</div>${project.get().module ? '' : '<p>The picture shows how it was just after.</p>'}`;
    } else if (steps) html = steps.length ? `<p>The last time you played, ${steps.length === 1 ? 'one thing' : `${steps.length} things`} went along the wires${steps.some((s) => s.from.instance === LINE) ? ' or happened on the line' : ''}.</p><div class="mk-row">${btn('happened:0', 'See what happened')}</div>` : '<p>The last time you played, nothing went along a wire.</p>';
    if (pastWas === html) return;
    past.innerHTML = pastWas = html;
    if (key) (past.querySelector(`[data-act="${key}"]`) || past.querySelector('button'))?.focus({ preventScroll: true });
  }
}
// ---- Projects ----
const DELETE_MS = 5000;              // Delete asks twice within this, as the Escape room maker does
function mountProjects(el, project, root, light, keepLight = (f) => f()) {
  let sure = '', timer = null, fileSaid = '', madeSaid = '', gone = false, dropped = null;        // dropped: { id, name, raw, versions, said }, the project deleted last, so it can be brought back
  const NOT_MADE = { unknown: 'Your other modules could not be checked, so nothing was changed. Try again when the connection is back.', full: 'There is no room for it on your login. Delete a module you do not need first.', no: 'That could not be saved. Try again in a moment.',
    screen: 'A screen in a room can play these, and can’t change them. Do this on your own phone or computer, signed in. Your project is still here.' };
  project.saved ||= createSaved({ kind: 'project' });
  const saves = createSaveView({ saved: project.saved, doc: el.ownerDocument, btn, redraw: () => draw(), others: () => project.list().map((p) => p.name),
    now: () => { const p = project.get(); return { id: p.id, name: p.name, thing: readProject(p) || p }; },         // its parts in one order, so the same project is seen to be the same
    goBack: (thing, v) => (!readProject(thing) ? 'A newer Module Maker saved that version. Reload the page and try again.' : project.putBack(thing, `Version ${v.n} is back.`) ? `Version ${v.n} is back. Undo gives you what you had.` : `It is the same as Version ${v.n} already.`),
    saveAs: (name) => { const was = project.get().name, g = readGuide(project.guide()), with1 = g?.project === project.get().id; const made = project.copyAs(name); if (made && with1) project.setGuide({ ...g, project: project.get().id }); return made ? `This is “${name}” now. “${was}” is kept as it was.` : project.note(); } });
  /** The one that was just deleted. Its versions are not deleted with it: they can be files in somebody's own folder, and nobody was asked about those. */
  function droppedHtml() {
    if (!dropped) return '';
    const { name, versions: n, said } = dropped, v = n === 1 ? 'version' : 'versions';
    return `<p role="status" data-dropped>“${esc(name)}” is deleted.${n ? ` You also saved ${n} ${v} of it. ${n === 1 ? 'That one is' : 'Those are'} still here.` : ''}${said ? ` ${esc(said)}` : ''}</p><div class="mk-row">${btn('undrop', 'Bring it back')}${n ? btn('dropv', sure === 'v:' ? `Delete ${n} ${v}?` : `Delete the ${v} too`) : ''}</div>`;
  }
  async function drop(id) {
    const raw = project.keptAs(id); if (!project.remove(id)) return;
    const d = dropped = { id, name: String(raw?.name || 'A project').slice(0, 60), raw, versions: 0, said: '' }; draw(); focusOn('undrop');
    try { d.versions = (await project.saved.list(id)).versions.length; } catch { d.versions = 0; }
    if (!gone && dropped === d && d.versions) draw();
  }
  async function dropVersions() {
    const d = dropped; if (!d) return;
    try { await project.saved.removeAll(d.id); d.versions = (await project.saved.list(d.id)).versions.length; } catch { /* said below */ }
    d.said = d.versions ? 'They could not all be deleted. Try again.' : 'Its versions are deleted too.';
    if (!gone && dropped === d) { draw(); focusOn(d.versions ? 'dropv' : 'undrop'); }
  }
  const focusOn = (a) => [...el.querySelectorAll('[data-act]')].find((b) => b.dataset.act === a)?.focus({ preventScroll: true });
  /** What somebody was on stays where they were, when the buttons are made again. */
  function draw() {
    const at = el.contains(el.ownerDocument.activeElement) ? el.ownerDocument.activeElement : null, key = at?.dataset.act, box = at?.matches('[data-svname]') ? [at.selectionStart, at.selectionEnd] : null;
    keepLight(paint);        // also when it is drawn later, once a save is kept
    if (box) { const b = el.querySelector('[data-svname]'); if (b) { b.focus({ preventScroll: true }); b.setSelectionRange(...box); return; } }
    if (key || box) ([...el.querySelectorAll('[data-act]')].find((b) => b.dataset.act === key) || (/^sv:/.test(key || 'sv:') ? el.querySelector('[data-act="sv:save"]') : null))?.focus({ preventScroll: true });
  }
  function openFile() {
    const pick = Object.assign(el.ownerDocument.createElement('input'), { type: 'file', accept: '.json,application/json,.zip,application/zip' });
    pick.addEventListener('change', () => { if (pick.files[0]) takeFile(pick.files[0]); });
    pick.click();
  }
  // ---- a file to give somebody (share_project.js) ----
  let giving = null, by = '';           // giving: { sounds, files, models } while what is in the file is being looked at; `shown` what was last said of it
  const kinds = { project: projectKind({ may: (type) => !!getManifest(type) && mayOpen(type, getManifest(type)) }) }, bricksNow = () => { try { return project.bricks?.get?.() || {}; } catch { return {}; } };
  /** The rows the things a project only names are kept in, once they are known to be all here. */
  async function rowsNow() {
    const sounds = project.rowFor?.(SOUNDS); await Promise.all([project.bricks, sounds].map((r) => r?.load?.()));
    for (const r of [project.bricks, sounds]) if (r?.answered && !await r.answered()) throw new Error('not known');
    return { bricks: bricksNow(), soundRow: sounds, sounds: sounds?.get?.() || {} };
  }
  const modelsOf = () => project.models || myModels;
  /** The models from files that go along: those that are used now, are on this device, and were not taken out. */
  const goes = () => (giving.models ? broughtIn(project.get()).filter((id) => giving.files.get(id)).map((id) => ({ id, name: giving.files.get(id).name, scale: giving.files.get(id).scale })) : []);
  async function filesNow() { const out = new Map(); for (const id of broughtIn(project.get())) out.set(id, await modelsOf().filesOf(id)); return out; }
  /** What the file would have in it now: { thing, left } or { why }. */
  function packed() {
    const { raw, left } = packProject(readProject(project.get()) || project.get(), { bricks: bricksNow(), sounds: giving.sounds, brought: goes() }), r = kinds.project.read(raw);
    return r.thing ? { thing: r.thing, left } : { why: r.problems[0] };
  }
  function giveHtml() {
    const top = '<h3>Give it to somebody</h3><p>A file with this project in it, for anybody to open, play, and change. Where it goes is up to you. Nimrod keeps no copy.</p>';
    if (!giving) return `${top}<div class="mk-row">${btn('give', 'See what is in the file first')}</div>`;
    const got = packed(); if (got.why) return `${top}<p role="status">${esc(got.why)}</p><div class="mk-row">${btn('giveno', 'Cancel')}</div>`;
    giving.shown = JSON.stringify(got);
    return `${top}<h4>What is in it</h4><ul data-inside>${insideOf(got.thing, got.left).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <div class="mk-row">${btn('givewords', giving.words ? 'Hide what you typed' : 'Read everything you typed that is in it', ` aria-expanded="${giving.words}"`)}</div>
      ${giving.words ? `<ul data-words>${wordsIn(got.thing).map(([what, w]) => `<li>${esc(what)}: “${esc(w)}”</li>`).join('')}</ul>` : ''}
      ${[...giving.files.values()].some(Boolean) ? `<div class="mk-row">${btn('givemodels', giving.models ? 'Leave out the models from files' : 'Put the models from files in')}</div>` : ''}
      <label class="mk-word"><span>Who made it. Leave it empty and the file does not say</span><input type="text" data-by maxlength="${BY_MOST}" value="${esc(by)}" autocomplete="off"></label>
      <div class="mk-row">${btn('givego', 'Save the file')}${btn('giveno', 'Cancel')}</div>`;
  }
  async function give() {
    const was = giving.shown, got = packed(); if (got.why) { fileSaid = got.why; draw(); return; }
    if (JSON.stringify(got) !== was) { fileSaid = 'It was changed since you looked. This is what is in it now.'; draw(); focusOn('givego'); return; }
    const f = makeShare('project', got.thing, { by: cleanBy(by), kinds });
    let text = f.text, name = f.filename, type; const its = goes();
    if (text && its.length) { const files = its.map((m) => giving.files.get(m.id).files); text = await makeShareZip(text, files).catch(() => null); name = name.replace(/\.json$/, '.zip'); type = 'application/zip'; if (gone || !giving) return; if (!text) f.problems.push('The models from files are too big to go along. Leave them out, and try again.'); }
    if (text) { (project.handOver || handOver)(el.ownerDocument, name, text, type); fileSaid = `“${name}” is saved.${by.trim() && !cleanBy(by) ? ' It does not say who made it: a web address can’t go there.' : ''}`; giving = null; } else fileSaid = f.problems[0];
    draw(); focusOn(giving ? 'givego' : 'give');
  }
  /** One that somebody gave them: what comes with it is kept beside their own first, so the project is not open with gaps in it. */
  async function takeShared(file) {
    const zip = await isZip(file) ? await openShareZip(file) : null; if (gone) return;
    if (zip?.why) { fileSaid = zip.why; draw(); return; }
    const r = await readShareFile(zip ? zip.main : file, { kinds }); if (gone) return;
    if (!r.thing) { fileSaid = r.problems[0]; draw(); return; }
    let rows = null; try { rows = await rowsNow(); } catch { /* said below */ }
    if (gone) return;
    if (!rows || !await project.ready) { fileSaid = 'What you have here could not be checked, so nothing was opened. Try again when the connection is back.'; draw(); return; }
    const got = unpackProject(r.thing, rows), put = (row, patch) => { if (Object.keys(patch).length) { if (!row?.set) throw new Error('no row'); row.set(patch); } };
    if (!got.project) { fileSaid = got.why; draw(); return; }
    got.project.name = freeName(got.project.name, [project.get().name, ...project.list().map((p) => p.name)]);
    // Kept on this device, as if they had been brought in here. One that can't be read leaves a plain box where it stood, and is said.
    const to = new Map(), missed = [];
    for (const [i, m] of r.thing.brought.entries()) {
      let added = null; try { const files = zip ? await zip.group(i + 1) : []; added = files.length ? (await modelsOf().add(files, { scale: m.scale })).added[0] : null; } catch { /* said below */ }
      if (added) to.set(m.id, added.id); else missed.push(m.name);
    }
    if (gone) return; got.project = rebrought(got.project, to);
    try { put(project.bricks, got.bricks); put(rows.soundRow, got.sounds); } catch (err) { console.error('module maker: what came with a file', err); fileSaid = 'What comes with it could not be kept, so it was not opened.'; draw(); return; }
    fileSaid = project.takeIn(got.project) ? [`“${got.project.name}” is open.`, r.by ? `The file says ${r.by} made it.` : '', Object.keys(got.bricks).length ? 'The models that came with it are with yours in the Brick Builder.' : '', Object.keys(got.sounds).length ? 'The sounds that came with it are with yours.' : '', to.size ? 'The models from files are kept on this device only.' : '', missed.length ? `These models could not be read: ${missed.join(', ')}.` : '',
      r.advice.length ? `Left out, because a file can come from anybody: ${r.advice.join(' and ')}.` : ''].filter(Boolean).join(' ') : project.note();
    draw();
  }
  async function takeFile(file) {
    let text = '';
    if (file.size <= FILE_MOST * 4) { try { text = await file.text(); } catch { text = ''; } }
    const got = readSaved(text); if (!got) { await takeShared(file); return; }
    const r = got.kind === 'project' ? fromFile(got.thing, { may: (type) => !!getManifest(type) && mayOpen(type, getManifest(type)) }) : { project: null, why: 'That is not a file of a saved project.' };
    if (r.project && !await project.ready) { r.project = null; r.why = 'Your other projects could not be checked, so nothing was opened. Try again when the connection is back.'; }
    if (r.project) { const taken = [project.get().name, ...project.list().map((p) => p.name)]; r.project.name = freeName(got.name, taken); if (!project.takeIn(r.project)) { r.project = null; r.why = project.note(); } }
    fileSaid = r.project ? `“${r.project.name}” is open.${r.left.length ? ` Left out, because a file can come from anybody: ${r.left.join(' and ')}.` : ''}` : r.why;
    draw();
  }
  function paint() {
    if (project.playing()) { el.innerHTML = `<h2>Projects</h2>${STOP_FIRST}`; return; }
    const others = project.list(), rooms = savedRooms(project.old?.get?.());
    el.innerHTML = `<h2>Projects</h2><label class="mk-word"><span>The name of this one</span><input type="text" data-pname maxlength="60" value="${esc(project.get().name)}" autocomplete="off"></label>
      <label class="mk-word"><span>What it says when Play starts</span><input type="text" data-story maxlength="${STORY_MOST}" value="${esc(project.get().story || '')}" autocomplete="off"></label>
      ${finishHtml()}
      ${saves.html()}
      ${madeHtml()}
      ${giveHtml()}
      ${guideHtml(others)}
      <h3>Start a new one</h3><div class="mk-row">${Object.entries(STARTS).map(([k, s]) => btn(`new:${k}`, s.label)).join('')}</div>
      <h3>Open a file</h3><p>One you downloaded, or somebody gave you. It opens as another project.</p><div class="mk-row">${btn('file', 'Choose a file')}</div><p role="status" data-filesaid>${esc(fileSaid)}</p>
      <h3>Open a module</h3><p>It runs here, with its settings and wires beside it.</p><div class="mk-row">${btn('module', 'Choose a module', ' aria-haspopup="dialog"')}</div>
      ${others.length ? `<h3>Your others</h3>${others.map((p) => `<div class="mk-row mk-kept"><span>${esc(p.name)}</span>${p.ok ? btn(`open:${p.id}`, 'Open', ` aria-label="Open ${esc(p.name)}"`) : ''}${btn(`drop:${p.id}`, sure === p.id ? 'Delete it?' : 'Delete', ` aria-label="${sure === p.id ? 'Press again to delete' : 'Delete'} ${esc(p.name)}"`)}</div>`).join('')}` : ''}
      ${droppedHtml()}
      ${rooms.length ? `<h3>From the Escape room maker</h3>${rooms.map((r) => `<div class="mk-row mk-kept"><span>${esc(r.name)}</span>${btn(`copy:${r.id}`, 'Copy it here', ` aria-label="Copy ${esc(r.name)} here"`)}</div>`).join('')}` : ''}
      <p>This one is kept when you start or open another.</p>`;
  }
  /** A guide somebody left, while the project it is for is still here. */
  function guideHtml(others) {
    const g = readGuide(project.guide()), here = g?.project === project.get().id;
    if (!g || (here && !g.away) || (!here && !others.some((p) => p.id === g.project && p.ok))) return '';
    return `<h3>The guide</h3><p>“${esc(GUIDES[g.id].label)}” is where you left it.</p><div class="mk-row">${btn('guideon', 'Go on with the guide')}</div>`;
  }
  /** This one as a module, and the ones there are. */
  function madeHtml() {
    const all = listMade(project.made.get()), open = project.get(), here = all.some((m) => m.id === open.id);
    return `<h3>As a module</h3>${open.module ? '<p>Only a place you built can be saved as a module so far. This project is a module you opened.</p>' : `<p>${here ? 'This is saved as a module. Your changes since then are not in it until you save it again.' : 'Put this on any dashboard, as a panel of its own. Add “Something you made” there, and choose it.'}</p><div class="mk-row">${btn('made', here ? 'Save it to the module again' : 'Save it as a module')}</div>`}<p role="status" data-madesaid>${esc(madeSaid)}</p>
      ${toldApart(all).map((m) => `<div class="mk-row mk-kept"><span>${esc(m.label)}</span>${btn(`unmake:${m.id}`, sure === `m:${m.id}` ? 'Delete it?' : 'Delete', ` aria-label="${sure === `m:${m.id}` ? 'Press again to delete' : 'Delete'} the module ${esc(m.label)}"`)}</div>`).join('')}`;
  }
  async function saveMade() {
    const open = project.get(), all = listMade(project.made.get()), here = all.some((m) => m.id === open.id), rec = makeMade(open);
    if (!rec) return;
    if (!here && all.length >= MADE_MAX) madeSaid = `${MADE_MAX} modules is the most. Delete one first.`;
    else { const said = await project.made.keep(open.id, rec); madeSaid = said !== 'ok' ? NOT_MADE[said] : here ? `Saved. Every panel with “${open.name}” has it now.` : `“${open.name}” is a module now.`; }
  }
  /** Only where there is something to get out of: a house is not finished by anybody. */
  function finishHtml() {
    const f = project.canFinish();
    return !f ? '' : `<p role="status">${f.ok ? 'It can be finished.' : `<b>It can’t be finished:</b> ${esc(f.say)}`}</p>`;
  }
  const calm = () => { clearTimeout(timer); timer = null; sure = ''; };
  function act(a, arg, arg2) {
    if (a === 'give') { calm(); fileSaid = ''; Promise.all([rowsNow(), filesNow()]).then(([r, files]) => { giving = { sounds: r.sounds, files, models: true, shown: '', words: false }; }, () => { fileSaid = 'Your models and sounds could not be checked, so there is no file yet. Try again when the connection is back.'; }).then(() => { if (gone) return; draw(); focusOn(giving ? 'givego' : 'give'); }); return; }
    if (a === 'giveno') { calm(); giving = null; draw(); focusOn('give'); return; }
    if (a === 'givego') { calm(); if (giving) give().catch((err) => { console.error('module maker: a file to give', err); fileSaid = 'That could not be saved as a file.'; if (!gone) draw(); }); return; }
    if (a === 'givemodels') { calm(); if (giving) giving.models = !giving.models; draw(); focusOn('givemodels'); return; }
    if (a === 'givewords') { calm(); if (giving) giving.words = !giving.words; draw(); focusOn('givewords'); return; }
    if (a === 'made') { calm(); project.ready.then(async (ok) => { if (ok) await saveMade(); else madeSaid = NOT_MADE.unknown; if (gone) return; draw(); [...el.querySelectorAll('[data-act]')].find((b) => b.dataset.act === 'made')?.focus({ preventScroll: true }); }); return; }
    if (a === 'unmake') {
      const was = sure; calm(); if (was === `m:${arg}`) { project.made.drop(arg).then((said) => { madeSaid = said === 'ok' ? 'Deleted. The project it was made from is still here, if you kept it.' : NOT_MADE[said]; if (gone) return; draw(); [...el.querySelectorAll('[data-act]')].find((b) => b.dataset.act === 'made')?.focus({ preventScroll: true }); }); return; } else { sure = `m:${arg}`; timer = setTimeout(() => { calm(); draw(); }, DELETE_MS); }
      draw(); [...el.querySelectorAll('[data-act]')].find((b) => b.dataset.act === `unmake:${arg}`)?.focus({ preventScroll: true }); return;
    }
    if (a === 'sv') { calm(); fileSaid = ''; saves.act(arg, arg2); } else if (a === 'file') { calm(); openFile(); } else if (a === 'module') {
      calm(); if (project.choosing) return;
      const shut = () => { project.choosing = null; };
      project.choosing = openChoiceDialog({ title: 'Open a module', value: '', options: project.canOpen(), onCancel: shut, onPick: (v) => { shut(); const [k, id] = v.split(/:(.*)/s);
        project.ready.then((ok) => { if (!ok) project.tell('Your other projects could not be checked, so nothing was opened. Try again when the connection is back.'); else if (!project.opened.open(k === 'panel' ? { panel: id } : { type: id })) project.tell('That one could not be opened here.'); }); } });
    } else if (a === 'guideon') { calm(); const g = readGuide(project.guide()); if (g && (g.project === project.get().id || project.open(g.project))) project.setGuide({ ...g, away: false });
    } else if (a === 'copy') { calm(); const room = project.old?.get?.()?.[ROOM_PREFIX + arg]; project.ready.then((ok) => begin(project, { room: room || {} }, ok)); } else if (a === 'new') { calm(); project.ready.then((ok) => begin(project, arg, ok)); } else if (a === 'open') { calm(); project.open(arg); } else if (a === 'drop') {
      if (sure === arg) { calm(); drop(arg); return; } else { calm(); sure = arg; timer = setTimeout(() => { calm(); draw(); }, DELETE_MS); }
      draw();
      [...el.querySelectorAll('[data-act]')].find((b) => b.dataset.act === `drop:${arg}`)?.focus({ preventScroll: true });
    } else if (a === 'undrop') {
      calm(); const d = dropped; if (d && project.bringBack(d.id, d.raw)) { dropped = null; draw(); focusOn(`open:${d.id}`); } else if (d) { d.said = project.note() || 'It could not be brought back.'; draw(); }
    } else if (a === 'dropv') {
      const was = sure; calm(); if (was === 'v:') { dropVersions(); return; }
      sure = 'v:'; timer = setTimeout(() => { calm(); draw(); }, DELETE_MS); draw(); focusOn('dropv');
    }
  }
  const offOld = project.old?.subscribe?.(() => { if (!project.playing() && !el.contains(el.ownerDocument.activeElement)) draw(); });
  const offMade = project.made.subscribe(() => { if (!project.playing() && !el.contains(el.ownerDocument.activeElement)) draw(); });
  const named = (ev) => {
    if (ev.target.matches?.('[data-story]')) { project.setStory(ev.target.value); return; }
    if (ev.target.matches?.('[data-pname]') && !project.rename(ev.target.value)) draw(); };
  const typed = (ev) => { if (ev.target.matches?.('[data-svname]')) saves.typed(ev.target.value); else if (ev.target.matches?.('[data-by]')) by = ev.target.value; };
  const enter = (ev) => { if (ev.key === 'Enter' && ev.target.matches?.('[data-svname]')) { ev.preventDefault(); saves.act('asgo'); } };
  el.addEventListener('change', named); el.addEventListener('input', typed); el.addEventListener('keydown', enter);
  return { draw, act, takeFile, destroy() { calm(); saves.destroy(); el.removeEventListener('input', typed); el.removeEventListener('keydown', enter); try { gone = true; offOld?.(); offMade(); } catch { /* gone */ } el.removeEventListener('change', named); } };
}
const PANES = { things: either(mountThings, mountParts), numbers: either(mountNumbers, mountSignals), wires: mountWires, time: (el, project, root, light) => mountLine(el, project, { btn, stopFirst: STOP_FIRST, light, maker: makerFor(project) }), projects: mountProjects };
const NAMES = { things: 'Things', numbers: 'Numbers', wires: 'Wires', time: 'Time', projects: 'Projects' };
const MODULE_NAMES = { things: 'Settings', numbers: 'Sends and takes', wires: 'Wires', projects: 'Projects' };

/** One of the four, as a module: `pane` null is the picture. */
function make(type, pane) {
  return (ctx) => {
    const { mount, bus, state } = ctx, doc = mount.ownerDocument, root = ctx.rootBus || bus;
    let el = null, held = null, project = null, offs = [], light = null, view = null, side = null, sideName = '', guide = null, cfg = { snap: true, speak: true, ...WALK_LIGHT_DEFAULTS }, said = '', more = false, only = null, dead = false, openView = null, hand = null;        // hand: playing it (maker_play.js)
    /** Draw again, and somebody stepping through with a switch keeps their place: on the button that does the same, or on what is where it was. By place alone, a button more
     *  or less above it would put the light on its neighbor. */
    const keepLight = (draw) => {
      const lit = light?.current(), key = lit?.dataset?.act, home = lit?.closest('[data-pane]')?.dataset.pane, n = lit ? light.stops().indexOf(lit) : -1;
      draw();
      if (!lit || dead || !light.awake() || light.current()) return;
      const all = light.stops(); light.lightOn((key && all.find((b) => b.dataset.act === key && b.closest('[data-pane]')?.dataset.pane === home)) || all[Math.max(0, Math.min(n, all.length - 1))]);
    };
    const act = (b) => keepLight(() => {
      const [a, ...rest] = b.dataset.act.split(':'), home = b.closest('[data-pane]')?.dataset.pane;
      // An address has no colon in it, and a step has its number after one. What can be added may have one in its name: mountThings puts that together again.
      if (home) { (side && home === sideName ? side : only).act(a, rest[0], rest[1]); return; }
      (DO[a] || hand?.acts[a])?.(rest.join(':'));
    });
    const say = (t) => { said = t; const p = el?.querySelector('[data-said]'); if (p && newWords(p, t)) p.textContent = t; };
    const DO = {
      play() { hand.play(); }, stop() { project.stop(); }, undo() { project.undo(); }, redo() { project.redo(); },
      side(name) { side?.destroy?.(); side = null; sideName = sideName === name ? '' : name; bars(); },
      board() {
        let took = false; root.publish(DASHBOARD_GO_TOPIC, { prebuilt: 'maker', source: type, instanceId: ctx.instanceId || null, claim: () => { took = true; } });
        if (!took) say('That works on a screen. Press Use it here to put the Module Maker on one, then press Open it big there.');   // the Modules page has no dashboards to change
      },
      guideshow() { project.ready.then((ok) => { begin(project, 'clock', ok); el?.querySelector('.mk-top button')?.focus({ preventScroll: true }); }); },
      guideno() { project.noGuide(); el.querySelector('.mk-top button')?.focus({ preventScroll: true }); },
      guideaway() { project.setGuide({ ...readGuide(project.guide()), away: true }); project.tell('The guide is put away. To pick it up again, press Go on with the guide in Projects.'); el.querySelector('.mk-top button')?.focus({ preventScroll: true }); },
      guidedone() { project.setGuide(null); el.querySelector('.mk-top button')?.focus({ preventScroll: true }); },
      looks() { more = !more; bars(); }, look(way) { say(view.orbit.go(way) || ''); },
    };
    /** Its three panels are here already: no need to offer the dashboard. */
    const beside = () => { try { return !ctx.screenPanels || ctx.screenPanels().some((p) => p.type !== MAKER_TYPES.view && Object.values(MAKER_TYPES).includes(p.type)); } catch { return true; } };
    function bars() {
      if (!el || pane) return;
      stand();
      const open = project.get().module, names = open ? (project.opened.lists() ? { ...MODULE_NAMES, things: 'Parts and settings' } : MODULE_NAMES) : NAMES;
      hand.fresh();
      if (project.playing()) { project.choosing?.close(); project.choosing = null; }
      if (sideName && !names[sideName]) { side?.destroy?.(); side = null; sideName = ''; }       // a module opened in the middle has no line of time
      const playing = project.playing(), had = doc.activeElement?.closest?.('[data-act]'), key = had && el.contains(had) ? had.dataset.act : null, gone = (yes) => (yes ? ' disabled' : ''), asking = hand.settle();
      el.querySelector('.mk-top').innerHTML = playing ? `<div class="mk-row">${btn('stop', '■ Stop', ' is-go')}<span>${esc(open ? project.opened.title() : project.get().place.rooms[project.room()].name)}</span></div>`
        : `<div class="mk-row">${btn('play', '▶ Play', ' is-go')}${btn('undo', 'Undo', gone(!project.canUndo()))}${btn('redo', 'Redo', gone(!project.canRedo()))}${Object.entries(names).map(([k, v]) => btn(`side:${k}`, v, ` aria-pressed="${sideName === k}"`)).join('')}${open ? '' : btn('looks', 'View', ` aria-pressed="${more}"`)}${beside() ? '' : btn('board', 'Open it big')}</div>`
          + (more && !open ? `<div class="mk-row">${[...Object.entries(VIEWS).map(([k, v]) => [k, v.label]), ...Object.entries(MOVES)].map(([k, v]) => btn(`look:${k}`, v)).join('')}</div>` : '');
      el.querySelector('.mk-bottom').innerHTML = asking || (playing && !open ? hand.moves() : '')
        + `<p role="status" data-said>${esc(project.note() || said || (open ? (playing ? 'The wires are running. Press Stop to change things.' : project.opened.taken()?.problems.length ? 'It can’t be played yet. The reasons are in Parts and settings.' : `${project.opened.title()} is running here. ${project.opened.isCopy() ? 'This is your copy.' : 'Its settings are the real ones, from your dashboard.'}`) : playing ? (project.get().story ? `${project.get().story} ` : '') + 'W A S D or the arrows walk, Space jumps, and E presses a button. Drag with the right mouse button, or two fingers, to look around.' : (project.room() !== project.firstRoom() ? `Play starts here, in ${project.get().place.rooms[project.room()].name}. Saved as a module, it starts in ${project.get().place.rooms[project.firstRoom()].name}. ` : '') + 'Press a thing to pick it, and drag it to move it. The right mouse button, or two fingers, turns the view.'))}</p>${lackLine(project)}`;
      hand.bar();
      const box = el.querySelector('.mk-side'); box.hidden = !sideName || playing; box.classList.toggle('has-parts', sideName === 'things' && !!open && !!project.opened.lists());
      if (sideName && !side && !playing) { box.dataset.pane = sideName; box.innerHTML = '<div></div>'; side = PANES[sideName](box.firstChild, project, root, () => light, keepLight); side.draw(); }
      guide?.draw();
      if (key) (el.querySelector(`[data-act="${key}"]`) || el.querySelector('.mk-top button'))?.focus({ preventScroll: true });
    }
    let shown = null, inst = null;
    /** What is in the middle: the place, or the module that is open. */
    function stand() {
      const o = project.opened, key = o.key() && o.runKey();
      if (key === shown) return;
      try { inst?.destroy(); } catch (err) { console.error('module maker: closing the module', err); } inst = null; o.live(null); shown = key;
      const stage = el.querySelector('.mk-stage'), box = el.querySelector('.mk-mod');
      box.innerHTML = ''; box.hidden = !key; stage.hidden = !!key;
      if (!key) { if (!view) view = openView(); return; }
      view?.destroy(); view = null; hand.drop();
      const host = doc.createElement('div'); host.style.cssText = 'position:absolute;inset:0'; box.append(host);
      const t = project.get().module.type, list = o.taken();
      if (list?.problems.length) { host.innerHTML = `<div style="padding:12px"><p><b>${esc(o.title())} can’t play this yet.</b></p><p>${esc(list.problems[0])}</p></div>`; return; }
      try {
        if (!getManifest(t)) throw new Error(`no module "${t}" on this page`);
        inst = mountModule(t, extendCtx(ctx, { mount: host, bus: root, instanceId: project.moduleAt(), state: o.stateForLive(), events: o.events(), ...o.given() }));
        o.live(inst, host); inst.init();
      } catch (err) { console.error('module maker: opening a module', err); try { inst?.destroy(); } catch { /* gone */ } inst = null; o.live(null); host.innerHTML = '<p style="padding:12px">This one could not be opened here.</p>'; }
    }
    function onKey(e) {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if (typing || e.ctrlKey || e.metaKey || project.get().module) return;
      const mine = () => { e.preventDefault(); e.stopPropagation(); };
      if (!project.playing()) {
        const way = e.type === 'keydown' && view?.orbit.keyWay(e);
        if (way) { mine(); DO.look(way); }
        return;
      }
      hand.key(e, mine);
    }
    const letGo = () => view?.letGo(), marked = createMarkedButtons(ctx, { picked: true, moves: ['next', 'prev', 'select'].map((v) => `${type}/${v}`) });      // only while it plays: nothing to build with is marked
    return {
      ...marked.impl,
      init() {
        putStyle(doc);
        held = projectFor(ctx); project = held.project;
        mount.innerHTML = pane ? `<div class="mk"><div class="mk-pane" data-pane="${pane}"></div></div>`
          : '<div class="mk"><div class="mk-main"><div class="mk-top"></div><div class="mk-guide"></div><div class="mk-mid"><div class="mk-stage" tabindex="0" role="group" aria-label="The picture"></div><div class="mk-mod" role="group" aria-label="The module" hidden></div><div class="mk-side" hidden></div></div><div class="mk-own" data-bar-has></div><div class="mk-bottom"></div></div></div>';
        el = mount.firstElementChild;
        el.addEventListener('click', (e) => { const b = e.target.closest?.('[data-act]'); if (b && el.contains(b) && !b.disabled) act(b);
          // Pressed with a finger or a mouse: the keys go back to walking, or Space would press that button again and not jump.
          if (!pane && e.detail > 0 && project.playing()) el.querySelector('.mk-stage')?.focus({ preventScroll: true }); });
        const apply = (s) => { marked.set(s); for (const k of Object.keys(WALK_LIGHT_DEFAULTS)) cfg[k] = s?.[k] ?? WALK_LIGHT_DEFAULTS[k]; cfg.snap = s?.snap !== false; cfg.speak = s?.speak !== false; };
        apply(state?.get?.()); const offState = state?.subscribe?.(apply); if (offState) offs.push(offState);
        light = createWalkLight(el, { settings: () => cfg, ctx, flash: () => flashLimit(ctx), within: () => hand?.asking() || null, onAwake: () => hand?.names() });
        // An open list gets the presses: it lies over the page.
        const on = () => project.choosing || light;
        offs.push(bindWalk(bus, type, { next: () => on().next(), prev: () => on().prev(), select: () => on().select() }));
        if (pane) {
          only = PANES[pane](el.firstChild, project, root, () => light, keepLight);
          only.draw(); offs.push(project.subscribe((what) => { if (what !== 'now') keepLight(() => only.draw()); }));
          if (only.back) offs.push(bus.subscribe(`${type}/back`, () => only.back()));
          return;
        }
        hand = createPlaying({ ctx, project, root, el, view: () => view, light: () => light, bars, say, speaks: () => cfg.speak, onEscape() { project.stop(); el.querySelector('[data-act="play"]')?.focus({ preventScroll: true }); } });
        const row = () => project.thingRow();
        const maker = createMaker({ row, sky: () => { const { time, weather } = skyFrom(null, { now: Date.now() }); return { time, weather }; }, later: () => view?.refresh() });
        const reduced = () => ctx.reducedMotion ?? !!doc.defaultView.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        openView = () => mountMakerView(el.querySelector('.mk-stage'), { project, maker, row, still: reduced, snap: () => cfg.snap, onSay: (t) => hand.say(t), onAsk: (...a) => hand.ask(...a), ...(ctx.makerIO || {}) });
        el.addEventListener('keydown', onKey); el.addEventListener('keyup', onKey); el.addEventListener('focusout', letGo); doc.defaultView.addEventListener('blur', letGo);
        offs.push(() => doc.defaultView.removeEventListener('blur', letGo));
        marked.attach(el);
        guide = mountGuide(el.querySelector('.mk-guide'), el, { project, btn, still: reduced });
        offs.push(project.subscribe((what) => { if (what === 'pick') guide.draw(); if (what === 'now') return; if (what === 'all') said = ''; if (project.playing() && side) { side.destroy?.(); side = null; } keepLight(() => { bars(); side?.draw(); }); }));
        offs.push(root.subscribe(MAKER_ASK_TOPIC, () => { project.settling.then(() => project.ready).then((ok) => { const kind = !dead && takeAsk(); if (kind) begin(project, kind, ok); }); }));
        offs.push(bus.subscribe(`${type}/back`, () => { if (hand.unwarn()) return; if (project.choosing) project.choosing.back?.(); else if (hand.back()) return; else if (project.playing()) project.stop(); else if (sideName) DO.side(sideName); else if (more) DO.looks(); }));
        bars();
      },
      onResize() {},
      onHide() { light?.sleep(); if (!pane) project?.stop(); },      // nobody is there to play it, and a hidden picture would go on being drawn
      destroy() {
        hand?.end(); marked.destroy();
        if (dead) return; dead = true;
        for (const off of offs) { try { off?.(); } catch { /* gone */ } } offs = [];
        if (project) { project.choosing?.close(); project.choosing = null; } light?.destroy(); guide?.destroy(); side?.destroy?.(); only?.destroy?.(); try { inst?.destroy(); } catch { /* gone */ } inst = null; project?.opened?.live(null); view?.destroy(); view = null; held?.close(); mount.innerHTML = '';
      },
    };
  };
}
const settings = walkLightFields();
registerModule({ type: 'module_maker', title: 'Module Maker', core: 'new', dependsOn: 'local', importance: 'optional', settings: [
  { key: 'snap', label: 'Turn and size in steps when dragging', kind: 'toggle', default: true, level: 'standard', note: 'Off: any whole degree, and any size from half to double. The buttons go by steps either way.' }, SPEAK_FIELD, PANEL_BUTTONS_FIELD, ...settings],
  description: 'Make a place out of things and wires, then press Play and walk around in it. Build it on a grid, and wire a button to a lamp or the time of day to the color of a wall.' }, make(MAKER_TYPES.view, null));
registerModule({ type: 'maker_things', title: 'Maker: Things', core: 'new', dependsOn: 'local', importance: 'optional', settings,
  description: 'The things in the Module Maker’s room, and everything you can add to it. It goes beside the Module Maker.' }, make(MAKER_TYPES.things, 'things'));
registerModule({ type: 'maker_numbers', title: 'Maker: Numbers', core: 'new', dependsOn: 'local', importance: 'optional', settings,
  description: 'Type exactly where the picked thing goes, how big it is, and its color. It goes beside the Module Maker.' }, make(MAKER_TYPES.numbers, 'numbers'));
registerModule({ type: 'maker_wires', title: 'Maker: Wires', core: 'new', dependsOn: 'local', importance: 'optional', settings,
  description: 'What sets off what: a button turns on a lamp, or a clock colors a wall. It goes beside the Module Maker.' }, make(MAKER_TYPES.wires, 'wires'));
