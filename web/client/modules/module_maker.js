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
import { createWalkLight, walkLightFields, scanningOn, WALK_LIGHT_DEFAULTS } from '../walk_light.js';
import { flashLimit } from '../flash_limit.js';
import { FLASH_ROW, shouldWarn, showFlashWarning, flashAgreed, agreeFlash } from '../flash_warning.js';
import { flashesFast, flashRate } from '../maker_timeline.js';
import { SYSTEM_TOPICS } from '../actions.js';
import { reducedMotionOf } from '../game_kit.js';
import { escapeHtml as esc } from '../card_face.js';
import { SHARED_KEY } from '../brick_models.js';
import { skyFrom } from '../sky.js';
import { getManifest } from '../module.js';
import { allPortsOf, SET } from '../wires.js';
import { DASHBOARD_GO_TOPIC } from '../dashboard_nest.js';
import { mountWiresPanel } from '../wires_panel.js';
import { ROW, createProject, openProject, readProject, fromFile } from '../maker_project.js';
import { createSaved, readSaved, FILE_MOST } from '../save_as.js';
import { freeName } from '../home_dashboard.js';
import { createSaveView } from '../save_as_view.js';
import { STARTS, SAY_MOST, NAME_MOST, CODE_MOST, HINT_MOST, STORY_MOST, FACES, wheelOf, faceOf, wants, locks } from '../maker_puzzles.js';
import { startDial, dialButtons, pressDial, dialPicture } from '../safe_dial.js';
import { MAKER_ASK_TOPIC, takeAsk } from '../maker_ask.js';
import { SHARED_KEY as OLD_ROOMS, ROOM_PREFIX, savedRooms } from '../escape_mine.js';
import { bringRoom } from '../escape_bring.js';
import { mountMakerView } from '../maker_view.js';
import { stepWords } from '../maker_trace.js';
import { mountLine } from '../maker_timeline_view.js';
import { GUIDES, readGuide, mountGuide } from '../maker_guide.js';
import { createOpened, mayOpen } from '../maker_opened.js';
import { selectionFor, renderOptions } from '../edit_mode.js';
import { VIEWS, MOVES } from '../orbit3d.js';
import { SIZES, TURN_STEP, nextSize, nextTurn, freeSize, freeTurn, addThing, removeThing, changeThing, keepIn, openSpot, thingIn, tintRoom, sizeOf } from '../world_place.js';
import { shelf, forWall, canHue, hasLight, createMaker } from '../world_things.js';

export const MAKER_TYPES = Object.freeze({ view: 'module_maker', things: 'maker_things', numbers: 'maker_numbers', wires: 'maker_wires' });
const STYLE_ID = 'module-maker-style';
const CSS = `
.mk{box-sizing:border-box;width:100%;height:100%;overflow:hidden;color:var(--text);background:var(--see-box,var(--surface));font-family:var(--font);line-height:1.4;container-type:size}
.mk *{box-sizing:border-box}.mk h2{margin:0 0 .4em;font-size:1.1em}.mk h3{margin:.8em 0 .3em;font-size:1em}.mk p{margin:.3em 0}
.mk .n-btn{touch-action:manipulation}.mk-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.mk-pane{height:100%;overflow:auto;padding:10px 12px}
.mk-main{display:grid;grid-template-rows:auto auto minmax(0,1fr) auto;height:100%}
.mk-guide{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:6px 10px;max-height:34cqh;overflow:auto;border-bottom:1px solid var(--border)}.mk-guide:empty{padding:0;border:0}.mk-guide p{margin:0}.mk-guide [data-gask]{font-weight:700}.mk-guide [data-gbtn]{flex:none}
.mk .mk-here{box-shadow:0 0 0 3px var(--surface),0 0 0 6px var(--scan-ring,var(--focus,var(--link)))}
.mk-top,.mk-bottom{padding:6px 8px;max-height:40cqh;overflow:auto}.mk-top{border-bottom:1px solid var(--border)}.mk-bottom{border-top:1px solid var(--border)}
.mk-mid{position:relative;min-height:0;display:flex}.mk-side{flex:0 0 min(320px,46%);overflow:auto;border-left:1px solid var(--border);padding:8px}.mk-side.has-parts{flex-basis:min(460px,46%)}.mk-side[hidden]{display:none}.mk-side{container-type:inline-size}
.mk-stage{position:relative;flex:1;min-width:0;overflow:hidden;isolation:isolate;touch-action:none;outline-offset:-4px}
.mk-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.mk-stage[data-plain="1"]{overflow:auto;padding:8px}.mk-stage[data-plain="1"] canvas{display:none}
/* Settings of an open module, in a narrow side: what changes a setting goes under its name. */
.mk .em-rows{grid-template-columns:minmax(0,1fr)}@container (max-width:260px){.mk .em-row{grid-template-columns:minmax(0,1fr)}.mk .em-c{grid-column:1;grid-row:auto;flex-wrap:wrap}}
.mk-stage[hidden]{display:none}.mk-mod{position:relative;flex:1;min-width:0;overflow:auto}.mk-mod[hidden]{display:none}.mk-which{border:2px solid var(--accent);border-radius:8px;padding:8px;margin:0 0 .6em}
.mk .h3{z-index:900}.mk-spots{position:absolute;inset:0}.mk-stage[data-plain="1"] .mk-spots{position:static;display:flex;flex-wrap:wrap;gap:8px}
.mk-spot{position:absolute;padding:0;border:2px solid transparent;border-radius:12px;background:none;color:inherit;font:inherit;cursor:pointer;touch-action:none}
.mk-spot[hidden]{display:none}.mk-stage[data-plain="1"] .mk-spot{position:static;min-height:48px;padding:.4em .9em;border-color:var(--border)}
.mk-spot>span{position:absolute;left:50%;top:50%;translate:-50% -50%;width:max-content;max-width:12em;padding:.2em .6em;border-radius:8px;background:var(--surface);color:var(--text);font-weight:600;opacity:0;pointer-events:none;text-shadow:none}
.mk-stage[data-plain="1"] .mk-spot>span{position:static;translate:none;opacity:1;padding:0}
.mk-spot:is(:hover,:focus-visible,.is-scan,[aria-pressed="true"]){border-color:var(--accent)}.mk-spot:is(:hover,:focus-visible,.is-scan)>span{opacity:1}
.mk-spot:is(:focus-visible,.is-scan){outline:4px solid var(--scan-ring,var(--focus,currentColor));outline-offset:2px}.mk-spot[aria-pressed="true"]{border:3px dashed var(--accent)}
.mk-num{display:grid;grid-template-columns:minmax(6em,1fr) 48px minmax(4em,6em) 48px;gap:6px;align-items:center;margin:.3em 0}
.mk-word{display:grid;gap:2px;margin:.5em 0}.mk-part{padding:.5em 0;border-top:1px solid var(--border);overflow-wrap:anywhere}.mk-few{max-width:9em}.mk-in{min-height:44px;width:min(100%,18em);font:inherit;color:var(--text);background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:0 .5em}.mk-in[type=number]{width:5em}.mk-word textarea{width:100%;min-height:5em;resize:vertical;font:inherit;color:var(--text);background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:.4em .6em}.mk-word :is(input,select),.mk-num input{width:100%;min-height:44px;font:inherit;text-align:center;color:var(--text);background:var(--surface);border:1px solid var(--border);border-radius:8px}
.mk .mk-word :is(input,select){text-align:start;padding:0 .6em}.mk-kept{margin:.4em 0}.mk-kept>span{flex:1 1 8em}.mk-wheels .n-btn[data-act^="wheel"]{min-width:48px;font-size:1.3em;font-weight:700}.mk-dial svg{display:block;height:min(9em,26vh);max-width:100%;margin:auto}.mk-wheels .n-btn[data-act^="dial"]{min-width:48px;font-size:1.3em;font-weight:700}.mk-won{font-size:1.2em;font-weight:700}
/* Too narrow for the name and its three on one line (they need 274): the name goes above. */
@container (max-width:290px){.mk-num{grid-template-columns:48px minmax(0,1fr) 48px}.mk-num>:first-child{grid-column:1/-1}}
/* A short panel is for the picture: one line of smaller buttons where they fit. */
@container (max-height:360px){.mk-top .n-btn,.mk-bottom .n-btn{padding:.2em .45em;font-size:.875rem}.mk-top,.mk-bottom{padding:3px 6px}.mk-main .mk-row{gap:3px}}
.mk .se-wires{list-style:none;margin:6px 0;padding:0;display:grid;gap:8px}.mk .se-wires li{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.mk .se-wires li>span{flex:1 1 12em}
`;
const btn = (act, label, more = '') => `<button type="button" class="n-btn${/is-go/.test(more) ? ' is-go' : ''}" data-act="${esc(act)}"${more.replace('is-go', '')}>${esc(label)}</button>`;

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
      portsOfPanel: (type) => allPortsOf(type, getManifest(type)).filter((p) => !p.id.startsWith(SET)),   // a panel's setting takes a rule, which the Edit panel makes
       titleOf: (type) => getManifest(type)?.title || type,
       clock: () => new Date(ctx.clock?.now ? ctx.clock.now() : Date.now()), lessMotion: reducedMotionOf(ctx), flashLimit: () => flashLimit(ctx) });
    p.opened = createOpened({ project: p, panelRec: (id) => ctx.panelRec?.(id) || null, manifestOf: getManifest });
    p.canOpen = () => { let here = []; try { here = (ctx.screenPanels?.() || []).filter((x) => mayOpen(x.type) && ctx.panelRec?.(x.id)?.state); } catch { here = []; }
      return [...here.map((x) => ({ value: `panel:${x.id}`, label: `${x.name} (on this dashboard)` })), ...offeredManifests().filter((m) => mayOpen(m.type, m)).map((m) => ({ value: `type:${m.type}`, label: m.title || m.type })).sort((a, b) => a.label.localeCompare(b.label))]; };
    const rows = new Map(); p.rowFor = (k) => { if (!rows.has(k)) rows.set(k, row(k)); return rows.get(k); };
    p.bricks = bricks; p.old = old; Promise.resolve(old?.load?.()).catch(() => {});
    // Not saved over a project that is still on its way: a row that has not been read yet looks empty.
    p.settling = p.ready.then((sure) => { if (ask) begin(p, ask, sure); else if (!state?.get?.()?.project) firstWires(p); });
    return p;
  });
}
const thingOf = (project) => { const e = project.ends().find((x) => x.id === project.picked()); return e ? { e, t: e.part.thing ? thingIn(project.get().place, e.room, e.part.thing) : null } : null; };
const boxFor = (project) => { const maker = createMaker({ row: () => { try { return project.bricks?.get?.() || {}; } catch { return {}; } } }); return (t) => maker.get(t).size; };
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
const either = (place, module) => (el, project, root) => {
  let now = null, kind = null;
  const pick = () => { const k = !!project.get().module; if (k !== kind) { now?.destroy?.(); el.innerHTML = '<div></div>'; kind = k; now = (k ? module : place)(el.firstChild, project, root); } return now; };
  return { draw: () => pick().draw(), act: (...a) => pick().act(...a), destroy() { now?.destroy?.(); now = null; kind = null; } };
};

// ---- Things ----
function mountThings(el, project) {
  let adding = false;
  const box = boxFor(project);
  function draw() {
    const place = project.get().place, room = project.room(), all = project.ends().filter((e) => e.room === room && e.kind !== 'room');
    if (project.playing()) { el.innerHTML = `<h2>Things</h2>${STOP_FIRST}`; return; }
    el.innerHTML = adding
      ? `<h2>Add something</h2><div class="mk-row">${btn('list', '◀ Back', ' is-go')}</div>${shelf(project.bricks?.get?.() || {}).map((g) => `<h3>${esc(g.group)}</h3><div class="mk-row">${g.items.map((i) => btn(`add:${i.of}`, i.label)).join('')}</div>`).join('')}`
      : `<h2>Things in ${esc(place.rooms[room].name)}</h2><div class="mk-row">${Object.entries(place.rooms).map(([k, r]) => btn(`room:${k}`, r.name, ` aria-pressed="${k === room}"`)).join('')}</div>
        <h3>Here</h3><div class="mk-row">${all.map((e) => btn(`pick:${e.id}`, e.name.replace(` in ${place.rooms[room].name}`, ''), ` aria-pressed="${project.picked() === e.id}"`)).join('')}${btn('add', 'Add something', ' is-go')}</div>`;
  }
  function act(a, arg) {
    if (a === 'list') adding = false; else if (a === 'room') { project.enter(arg); return; } else if (a === 'pick') { project.pick(arg); return; }
    else if (a === 'add' && !arg) adding = true;
    else if (a === 'add') {
      const place = project.get().place, room = project.room(), on = forWall(arg), got = addThing(place, room, arg, on ? { wall: 'north', y: on.up } : {});
      if (got) { const t = openSpot(got.place, room, thingIn(got.place, room, got.id), box), kept = keepIn(got.place, room, t, box(t)); adding = false; project.change({ place: changeThing(got.place, room, got.id, kept) }); project.pick(`${place.id}.${place.rooms[room].id}.${got.id}`); return; }
    }
    draw();
  }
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
      + (canHue(t) ? hue('hue', 'Color, 0 to 359', t.hue) : '') : e.kind === 'room' ? hue('wallhue', 'Wall color, 0 to 359', r.wallhue) + hue('floorhue', 'Floor color, 0 to 359', r.floorhue) : '<p>A door’s look is changed in the World Builder, for now.</p>';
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
    } else if (a === 'choose') choose(arg, e);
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
function mountWires(el, project, root) {
  el.innerHTML = '<div data-held></div><div data-list></div><div data-happened></div>';
  const [held, list, past] = el.children; let pastWas = '';
  const panel = mountWiresPanel(list, { wiring: { bus: root, rec: (id) => (project.get().module && id === project.moduleAt() ? project.opened.inside(id) : null), notes: { get: () => project.graphNotes?.[project.get().id] || {}, set: (n) => { project.graphNotes = { ...project.graphNotes, [project.get().id]: n }; } }, ends: () => project.allEnds(), addWire: project.addWire, dropWire: project.dropWire,
    list: () => { const bad = project.broken(); return project.get().wires.map((w) => { const id = `link:${w.from.instance}/${w.from.port}>${w.to.instance}/${w.to.port}`; return { id, kind: 'link', from: w.from, to: w.to, off: bad.get(id) || '' }; }); } } });
  return { draw() { const on = project.playing(); held.innerHTML = on ? `<h2>Wires</h2>${STOP_FIRST}` : ''; list.hidden = on || project.looking() !== null; if (!on) panel.refresh(); paintPast(); },
    act(a, by) { const n = project.happened()?.length || 0, i = project.looking(); if (a === 'happened' && n) project.look(i === null ? 0 : (i + Number(by) + n) % n); else if (a === 'happenedoff') project.look(null); },
    back() { if (project.looking() === null) return panel.back(); project.look(null); return true; },
    destroy() { panel.destroy(); queueMicrotask(() => project.look(null)); } };        // after, because the page is in the middle of putting this away
  /** What went along the wires the last time it was played: a line, or one step of it with the picture as it was then. Next goes round, so one button is enough. */
  function paintPast() {
    const steps = project.playing() ? null : project.happened(), i = project.looking(), at = el.ownerDocument.activeElement, key = past.contains(at) ? at.dataset.act : '';
    let html = '';
    if (steps && i !== null) {
      const w = stepWords(steps[i], i, steps.length, project.allEnds());
      html = `<h2>What happened</h2><div role="status"><p><b>${esc(w.when)}</b></p><p>${esc(w.what)}</p></div><div class="mk-row">${btn('happened:1', 'Next', ' is-go')}${btn('happened:-1', 'Back')}${btn('happenedoff', 'Done')}</div>${project.get().module ? '' : '<p>The picture shows how it was just after.</p>'}`;
    } else if (steps) html = steps.length ? `<p>The last time you played, ${steps.length === 1 ? 'one thing' : `${steps.length} things`} went along the wires.</p><div class="mk-row">${btn('happened:0', 'See what happened')}</div>` : '<p>The last time you played, nothing went along a wire.</p>';
    if (pastWas === html) return;
    past.innerHTML = pastWas = html;
    if (key) (past.querySelector(`[data-act="${key}"]`) || past.querySelector('button'))?.focus({ preventScroll: true });
  }
}
// ---- Projects ----
const DELETE_MS = 5000;              // Delete asks twice within this, as the Escape room maker does
function mountProjects(el, project) {
  let sure = '', timer = null, fileSaid = '';
  project.saved ||= createSaved({ kind: 'project' });
  const saves = createSaveView({ saved: project.saved, doc: el.ownerDocument, btn, redraw: () => draw(), others: () => project.list().map((p) => p.name),
    now: () => { const p = project.get(); return { id: p.id, name: p.name, thing: readProject(p) || p }; },         // its parts in one order, so the same project is seen to be the same
    goBack: (thing, v) => (!readProject(thing) ? 'A newer Module Maker saved that version. Reload the page and try again.' : project.putBack(thing, `Version ${v.n} is back.`) ? `Version ${v.n} is back. Undo gives you what you had.` : `It is the same as Version ${v.n} already.`),
    saveAs: (name) => { const was = project.get().name, g = readGuide(project.guide()), with1 = g?.project === project.get().id; const made = project.copyAs(name); if (made && with1) project.setGuide({ ...g, project: project.get().id }); return made ? `This is “${name}” now. “${was}” is kept as it was.` : project.note(); } });
  /** What somebody was on stays where they were, when the buttons are made again. */
  function draw() {
    const at = el.contains(el.ownerDocument.activeElement) ? el.ownerDocument.activeElement : null, key = at?.dataset.act, box = at?.matches('[data-svname]') ? [at.selectionStart, at.selectionEnd] : null;
    paint();
    if (box) { const b = el.querySelector('[data-svname]'); if (b) { b.focus({ preventScroll: true }); b.setSelectionRange(...box); return; } }
    if (key || box) ([...el.querySelectorAll('[data-act]')].find((b) => b.dataset.act === key) || (/^sv:/.test(key || 'sv:') ? el.querySelector('[data-act="sv:save"]') : null))?.focus({ preventScroll: true });
  }
  function openFile() {
    const pick = Object.assign(el.ownerDocument.createElement('input'), { type: 'file', accept: '.json,application/json' });
    pick.addEventListener('change', () => { if (pick.files[0]) takeFile(pick.files[0]); });
    pick.click();
  }
  async function takeFile(file) {
    let text = '';
    if (file.size <= FILE_MOST * 4) { try { text = await file.text(); } catch { text = ''; } }
    const got = readSaved(text), r = got?.kind === 'project' ? fromFile(got.thing, { may: (type) => !!getManifest(type) && mayOpen(type, getManifest(type)) }) : { project: null, why: 'That is not a file of a saved project.' };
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
      ${guideHtml(others)}
      <h3>Start a new one</h3><div class="mk-row">${Object.entries(STARTS).map(([k, s]) => btn(`new:${k}`, s.label)).join('')}</div>
      <h3>Open a file</h3><p>One you downloaded, or somebody gave you. It opens as another project.</p><div class="mk-row">${btn('file', 'Choose a file')}</div><p role="status" data-filesaid>${esc(fileSaid)}</p>
      <h3>Open a module</h3><p>It runs here, with its settings and wires beside it.</p><div class="mk-row">${btn('module', 'Choose a module', ' aria-haspopup="dialog"')}</div>
      ${others.length ? `<h3>Your others</h3>${others.map((p) => `<div class="mk-row mk-kept"><span>${esc(p.name)}</span>${p.ok ? btn(`open:${p.id}`, 'Open', ` aria-label="Open ${esc(p.name)}"`) : ''}${btn(`drop:${p.id}`, sure === p.id ? 'Delete it?' : 'Delete', ` aria-label="${sure === p.id ? 'Press again to delete' : 'Delete'} ${esc(p.name)}"`)}</div>`).join('')}` : ''}
      ${rooms.length ? `<h3>From the Escape room maker</h3>${rooms.map((r) => `<div class="mk-row mk-kept"><span>${esc(r.name)}</span>${btn(`copy:${r.id}`, 'Copy it here', ` aria-label="Copy ${esc(r.name)} here"`)}</div>`).join('')}` : ''}
      <p>This one is kept when you start or open another.</p>`;
  }
  /** A guide somebody left, while the project it is for is still here. */
  function guideHtml(others) {
    const g = readGuide(project.guide()), here = g?.project === project.get().id;
    if (!g || (here && !g.away) || (!here && !others.some((p) => p.id === g.project && p.ok))) return '';
    return `<h3>The guide</h3><p>“${esc(GUIDES[g.id].label)}” is where you left it.</p><div class="mk-row">${btn('guideon', 'Go on with the guide')}</div>`;
  }
  /** Only where there is something to get out of: a house is not finished by anybody. */
  function finishHtml() {
    const f = project.canFinish();
    return !f ? '' : `<p role="status">${f.ok ? 'It can be finished.' : `<b>It can’t be finished:</b> ${esc(f.say)}`}</p>`;
  }
  const calm = () => { clearTimeout(timer); timer = null; sure = ''; };
  function act(a, arg, arg2) {
    if (a === 'sv') { calm(); fileSaid = ''; saves.act(arg, arg2); } else if (a === 'file') { calm(); openFile(); } else if (a === 'module') {
      calm(); if (project.choosing) return;
      const shut = () => { project.choosing = null; };
      project.choosing = openChoiceDialog({ title: 'Open a module', value: '', options: project.canOpen(), onCancel: shut, onPick: (v) => { shut(); const [k, id] = v.split(/:(.*)/s);
        project.ready.then((ok) => { if (!ok) project.tell('Your other projects could not be checked, so nothing was opened. Try again when the connection is back.'); else if (!project.opened.open(k === 'panel' ? { panel: id } : { type: id })) project.tell('That one could not be opened here.'); }); } });
    } else if (a === 'guideon') { calm(); const g = readGuide(project.guide()); if (g && (g.project === project.get().id || project.open(g.project))) project.setGuide({ ...g, away: false });
    } else if (a === 'copy') { calm(); const room = project.old?.get?.()?.[ROOM_PREFIX + arg]; project.ready.then((ok) => begin(project, { room: room || {} }, ok)); } else if (a === 'new') { calm(); project.ready.then((ok) => begin(project, arg, ok)); } else if (a === 'open') { calm(); project.open(arg); } else if (a === 'drop') {
      if (sure === arg) { calm(); project.remove(arg); } else { calm(); sure = arg; timer = setTimeout(() => { calm(); draw(); }, DELETE_MS); }
      draw();
      [...el.querySelectorAll('[data-act]')].find((b) => b.dataset.act === `drop:${arg}`)?.focus({ preventScroll: true });
    }
  }
  const offOld = project.old?.subscribe?.(() => { if (!project.playing() && !el.contains(el.ownerDocument.activeElement)) draw(); });
  const named = (ev) => {
    if (ev.target.matches?.('[data-story]')) { project.setStory(ev.target.value); return; }
    if (ev.target.matches?.('[data-pname]') && !project.rename(ev.target.value)) draw(); };
  const typed = (ev) => { if (ev.target.matches?.('[data-svname]')) saves.typed(ev.target.value); };
  const enter = (ev) => { if (ev.key === 'Enter' && ev.target.matches?.('[data-svname]')) { ev.preventDefault(); saves.act('asgo'); } };
  el.addEventListener('change', named); el.addEventListener('input', typed); el.addEventListener('keydown', enter);
  return { draw, act, takeFile, destroy() { calm(); saves.destroy(); el.removeEventListener('input', typed); el.removeEventListener('keydown', enter); try { offOld?.(); } catch { /* gone */ } el.removeEventListener('change', named); } };
}
const PANES = { things: either(mountThings, mountParts), numbers: either(mountNumbers, mountSignals), wires: mountWires, time: (el, project) => mountLine(el, project, { btn, stopFirst: STOP_FIRST }), projects: mountProjects };
const NAMES = { things: 'Things', numbers: 'Numbers', wires: 'Wires', time: 'Time', projects: 'Projects' };
const MODULE_NAMES = { things: 'Settings', numbers: 'Sends and takes', wires: 'Wires', projects: 'Projects' };

/** One of the four, as a module: `pane` null is the picture. */
function make(type, pane) {
  return (ctx) => {
    const { mount, bus, state } = ctx, doc = mount.ownerDocument, root = ctx.rootBus || bus;
    let el = null, held = null, project = null, offs = [], light = null, view = null, side = null, sideName = '', guide = null, cfg = { snap: true, ...WALK_LIGHT_DEFAULTS }, said = '', more = false, only = null, dead = false, openView = null, ask = null;        // ask: the lock somebody is working on, { key, id, label, d: the lock, at, hint: how many were asked for }
    const act = (b) => {
      const [a, ...rest] = b.dataset.act.split(':'), home = b.closest('[data-pane]')?.dataset.pane;
      // An address has no colon in it, and a step has its number after one: what is left goes on as it is.
      if (home) { (side && home === sideName ? side : only).act(a, rest[0], rest[1]); return; }
      DO[a]?.(rest.join(':'));
    };
    const say = (t) => { said = t; const p = el?.querySelector('[data-said]'); if (p && p.textContent !== t) p.textContent = t; };
    let warned = null;        // the note that is asked before something that can flash is played
    const calm = () => warned?.dismiss();
    const playButton = () => el?.querySelector('.mk-top [data-act="play"]');
    /** True: it can flash fast, nobody has said to play it here yet, and it is being asked. Nothing plays until somebody says so, and a project that was put in its place meanwhile, or made faster, is asked about itself. */
    const askedFirst = () => {
      calm(); const { place, name } = project.get(), key = `maker:${place.id}`, rate = flashRate(project.get().line, project.pace());
      if (!shouldWarn({ canFlash: flashesFast(project.get().line, project.pace()), setting: ctx.flashWarning || 'first', limit: flashLimit(ctx), seen: flashAgreed(key, rate) })) return false;
      const w = showFlashWarning(el, { title: name, onSetting: () => { try { root.publish(SYSTEM_TOPICS.settings, { row: FLASH_ROW }); } catch { /* no menu here */ } },
        onClose: (had) => { warned = null; const b = playButton(); if (had) b?.focus({ preventScroll: true }); light?.lightOn(b); },       // back to what asked it
        onPlay: () => { if (project.get().place.id !== place.id || flashRate(project.get().line, project.pace()) > rate + 0.01) { DO.play(); return; } agreeFlash(key, rate); start(); } });
      // "Don't play" has the focus, so that a second press on Play's key does not start it.
      warned = { ...w, of: place.id }; const no = w.el?.querySelector('button'); no?.focus({ preventScroll: true }); light?.lightOn(no);
      return true;
    };
    const start = () => { project.play(); if (!project.get().module) el.querySelector('.mk-stage')?.focus({ preventScroll: true }); };
    const DO = {
      play() { if (!askedFirst()) start(); }, stop() { project.stop(); }, undo() { project.undo(); }, redo() { project.redo(); },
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
      go(way) { view.nudge(way); }, jump() { view.jump(); }, use() { view.press(); },
      again() { project.stop(); DO.play(); },
      hint() { const all = project.hintsOf(ask.key); ask.hint = Math.min(all.length, ask.hint + 1); ask.wrong = false; ask.told = ''; paintAsk(); },
      wheel(i) { const w = ask.w; ask.at[i] = w[(w.indexOf(ask.at[i]) + 1) % w.length]; ask.wrong = false; paintAsk(); },
      dial(by) {                                         // a safe's dial (safe_dial.js): turned, or what it is at is set
        const got = pressDial(ask.dial, ask.answer, Number(by)); ask.dial = got.state; ask.told = got.say;
        if (got.open) { ask.at = got.state.slice(1).map(String); DO.tryit(); } else paintAsk();
      },
      leave() { ask = null; view.rest(false); bars(); el.querySelector('.mk-stage')?.focus({ preventScroll: true }); },
      tryit() {
        const { key, id } = ask;
        if (!project.tryCode(key, ask.at.join(''))) { ask.wrong = true; paintAsk(); return; }
        DO.leave(); view.pressThing(id);                 // open now, so it says what is in it, or the door is gone through
      },
    };
    /** Its three panels are here already: no need to offer the dashboard. */
    const beside = () => { try { return !ctx.screenPanels || ctx.screenPanels().some((p) => p.type !== MAKER_TYPES.view && Object.values(MAKER_TYPES).includes(p.type)); } catch { return true; } };
    function openAsk(key, id, label) {
      const d = project.does(key), code = project.codeOf(key), w = d.kind ? FACES[d.kind].faces.map((_, i) => String(i)).join('') : wheelOf(code);
      if (ask?.key === key) return;
      ask = { key, id, label, d, w, hint: 0, at: Array.from(code, () => w[0]), next: 0, wrong: false, ...(d.kind === 'dial' ? { dial: startDial(), answer: [...code].map(Number) } : {}) }; view.rest(true); bars();
      el.querySelector('[data-act="wheel:0"],[data-act="dial:1"]')?.focus({ preventScroll: true });
    }
    const askWords = () => (ask.wrong ? 'That is not it. Try another.' : ask.told ? ask.told : ask.hint ? project.hintsOf(ask.key)[ask.hint - 1] : `${ask.label}: ${ask.d.shut ? `${ask.d.shut} ${wants(ask.d).replace('It is locked. ', '')}` : wants(ask.d)}`), wheelName = (i) => `${i + 1} of ${ask.at.length}: ${faceOf(ask.d, ask.at[i])}. Press for the next one`;
    /** The same buttons with other letters on them: made again, the light of somebody stepping through would go back to the start at every press. */
    function paintAsk() {
      if (ask.dial) { el.querySelector('.mk-dial').innerHTML = dialPicture(ask.dial, ask.answer); for (const [by, text, name] of dialButtons(ask.dial)) { const b = el.querySelector(`[data-act="dial:${by}"]`); b.textContent = text; b.setAttribute('aria-label', name); } } else ask.at.forEach((c, i) => { const b = el.querySelector(`[data-act="wheel:${i}"]`); if (b) { b.textContent = faceOf(ask.d, c); b.setAttribute('aria-label', wheelName(i)); } }); const p = el.querySelector('[data-said]'); if (p && p.textContent !== askWords()) p.textContent = askWords(); }
    const askBar = () => `<p role="status" data-said>${esc(askWords())}</p>${ask.dial ? `<div class="mk-dial">${dialPicture(ask.dial, ask.answer)}</div>` : ''}<div class="mk-row mk-wheels">${ask.dial ? dialButtons(ask.dial).map(([by, text, name]) => btn(`dial:${by}`, text, ` aria-label="${name}"`)).join('') : ask.at.map((c, i) => btn(`wheel:${i}`, faceOf(ask.d, c), ` aria-label="${wheelName(i)}"`)).join('')}${ask.dial ? '' : btn('tryit', 'Try it', ' is-go')}${btn('hint', 'Hint')}${btn('leave', 'Leave it')}</div>`;
    const wonBar = () => `<p role="status" data-said class="mk-won">${esc(project.won())}</p><div class="mk-row">${btn('again', 'Play again', ' is-go')}</div>`;
    function bars() {
      if (!el || pane) return;
      stand();
      const open = project.get().module, names = open ? (project.opened.lists() ? { ...MODULE_NAMES, things: 'Parts and settings' } : MODULE_NAMES) : NAMES;
      if (warned && (project.playing() || warned.of !== project.get().place.id)) calm();       // about another project now
      if (project.playing()) { project.choosing?.close(); project.choosing = null; }
      if (sideName && !names[sideName]) { side?.destroy?.(); side = null; sideName = ''; }       // a module opened in the middle has no line of time
      const playing = project.playing(), had = doc.activeElement?.closest?.('[data-act]'), key = had && el.contains(had) ? had.dataset.act : null, gone = (yes) => (yes ? ' disabled' : ''), lit = light?.current()?.dataset?.act;
      el.querySelector('.mk-top').innerHTML = playing ? `<div class="mk-row">${btn('stop', '■ Stop', ' is-go')}<span>${esc(open ? project.opened.title() : project.get().place.rooms[project.room()].name)}</span></div>`
        : `<div class="mk-row">${btn('play', '▶ Play', ' is-go')}${btn('undo', 'Undo', gone(!project.canUndo()))}${btn('redo', 'Redo', gone(!project.canRedo()))}${Object.entries(names).map(([k, v]) => btn(`side:${k}`, v, ` aria-pressed="${sideName === k}"`)).join('')}${open ? '' : btn('looks', 'View', ` aria-pressed="${more}"`)}${beside() ? '' : btn('board', 'Open it big')}</div>`
          + (more && !open ? `<div class="mk-row">${[...Object.entries(VIEWS).map(([k, v]) => [k, v.label]), ...Object.entries(MOVES)].map(([k, v]) => btn(`look:${k}`, v)).join('')}</div>` : '');
      if (!playing || project.won()) ask = null;
      el.querySelector('.mk-bottom').innerHTML = playing && project.won() ? wonBar() : ask ? askBar() : (playing && !open ? `<div class="mk-row">${btn('go:up', '↑ Forward')}${btn('go:down', '↓ Back')}${btn('go:left', '← Left')}${btn('go:right', '→ Right')}${btn('jump', 'Jump')}${btn('use', 'Press it')}</div>` : '')
        + `<p role="status" data-said>${esc(project.note() || said || (open ? (playing ? 'The wires are running. Press Stop to change things.' : project.opened.taken()?.problems.length ? 'It can’t be played yet. The reasons are in Parts and settings.' : `${project.opened.title()} is running here. ${project.opened.isCopy() ? 'This is your copy.' : 'Its settings are the real ones, from your dashboard.'}`) : playing ? (project.get().story ? `${project.get().story} ` : '') + 'W A S D or the arrows walk, Space jumps, and E presses a button. Drag with the right mouse button, or two fingers, to look around.' : 'Press a thing to pick it, and drag it to move it. The right mouse button, or two fingers, turns the view.'))}</p>`;
      const box = el.querySelector('.mk-side'); box.hidden = !sideName || playing; box.classList.toggle('has-parts', sideName === 'things' && !!open && !!project.opened.lists());
      if (sideName && !side && !playing) { box.dataset.pane = sideName; box.innerHTML = '<div></div>'; side = PANES[sideName](box.firstChild, project, root); side.draw(); }
      guide?.draw();
      if (key) (el.querySelector(`[data-act="${key}"]`) || el.querySelector('.mk-top button'))?.focus({ preventScroll: true });
      if (lit && !el.contains(light.current())) light.restart();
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
      view?.destroy(); view = null; ask = null;
      const host = doc.createElement('div'); host.style.cssText = 'position:absolute;inset:0'; box.append(host);
      const t = project.get().module.type, list = o.taken();
      if (list?.problems.length) { host.innerHTML = `<div style="padding:12px"><p><b>${esc(o.title())} can’t play this yet.</b></p><p>${esc(list.problems[0])}</p></div>`; return; }
      try {
        if (!getManifest(t)) throw new Error(`no module "${t}" on this page`);
        inst = mountModule(t, extendCtx(ctx, { mount: host, bus: root, instanceId: project.moduleAt(), state: o.stateForLive(), events: o.events(), ...o.given() }));
        o.live(inst, host); inst.init();
      } catch (err) { console.error('module maker: opening a module', err); try { inst?.destroy(); } catch { /* gone */ } inst = null; o.live(null); host.innerHTML = '<p style="padding:12px">This one could not be opened here.</p>'; }
    }
    const KEYS = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
    function onKey(e) {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if (typing || e.ctrlKey || e.metaKey || project.get().module) return;
      const mine = () => { e.preventDefault(); e.stopPropagation(); };
      if (!project.playing()) {
        const way = e.type === 'keydown' && view?.orbit.keyWay(e);
        if (way) { mine(); DO.look(way); }
        return;
      }
      // Somebody stepping through with a switch that types keys: they stay Next and Press, as everywhere.
      if (scanningOn(ctx)) return;
      if (ask && !e.altKey && e.type === 'keydown') {
        const c = e.key?.length === 1 && !ask.d.kind ? e.key.toUpperCase() : '', w = ask.w;
        if (c && w.includes(c)) { mine(); if (ask.next >= ask.at.length) ask.next = 0; ask.at[ask.next] = c; ask.next += 1; ask.wrong = false; paintAsk(); return; }
        if (ask.dial) {                                  // the arrows turn it and Enter sets it, unless Enter is for the button somebody is on
          const by = { ArrowLeft: -1, ArrowRight: 1, Enter: e.target.closest?.('button') ? null : 0 }[e.key];
          if (by !== undefined && by !== null) { mine(); DO.dial(by); return; }
          if (e.key !== 'Escape') return;
        }
        if (e.key === 'Backspace') { mine(); ask.next = Math.max(0, ask.next - 1); ask.at[ask.next] = w[0]; paintAsk(); return; }
        if (e.key === 'Enter' && !e.target.closest?.('[data-act^="wheel"],[data-act="leave"],[data-act="hint"]')) { mine(); DO.tryit(); return; }
        if (e.key === 'Escape') { mine(); DO.leave(); return; }
      }
      if (ask) return;
      // On a button somebody went to with the keyboard, Space presses it, as on any page.
      if (e.code === 'Space' && e.target.closest?.('button')) return;
      const way = KEYS[e.code];
      if (way) { mine(); view.hold(way, e.type === 'keydown'); return; }
      if (e.type !== 'keydown') { if (e.code === 'Space') mine(); return; }         // letting Space go would press the lit button
      if (e.code === 'Space') { mine(); if (!e.repeat) view.jump(); } else if (e.code === 'KeyE') { mine(); if (!e.repeat) view.press(); } else if (e.code === 'Escape') { mine(); project.stop(); el.querySelector('[data-act="play"]')?.focus({ preventScroll: true }); }
    }
    const letGo = () => view?.letGo();
    return {
      init() {
        if (!doc.getElementById(STYLE_ID)) doc.head.append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS }));
        held = projectFor(ctx); project = held.project;
        mount.innerHTML = pane ? `<div class="mk"><div class="mk-pane" data-pane="${pane}"></div></div>`
          : '<div class="mk"><div class="mk-main"><div class="mk-top"></div><div class="mk-guide"></div><div class="mk-mid"><div class="mk-stage" tabindex="0" role="group" aria-label="The picture"></div><div class="mk-mod" role="group" aria-label="The module" hidden></div><div class="mk-side" hidden></div></div><div class="mk-bottom"></div></div></div>';
        el = mount.firstElementChild;
        el.addEventListener('click', (e) => { const b = e.target.closest?.('[data-act]'); if (b && el.contains(b) && !b.disabled) act(b);
          // Pressed with a finger or a mouse: the keys go back to walking, or Space would press that button again and not jump.
          if (!pane && e.detail > 0 && project.playing()) el.querySelector('.mk-stage')?.focus({ preventScroll: true }); });
        const apply = (s) => { for (const k of Object.keys(WALK_LIGHT_DEFAULTS)) cfg[k] = s?.[k] ?? WALK_LIGHT_DEFAULTS[k]; cfg.snap = s?.snap !== false; };
        apply(state?.get?.()); const offState = state?.subscribe?.(apply); if (offState) offs.push(offState);
        light = createWalkLight(el, { settings: () => cfg, ctx, flash: () => flashLimit(ctx), within: () => (warned?.el?.isConnected ? warned.el : null) });
        // An open list gets the presses: it lies over the page.
        const on = () => project.choosing || light;
        offs.push(bindWalk(bus, type, { next: () => on().next(), prev: () => on().prev(), select: () => on().select() }));
        if (pane) {
          only = PANES[pane](el.firstChild, project, root);
          only.draw(); offs.push(project.subscribe((what) => { if (what !== 'now') only.draw(); }));
          if (only.back) offs.push(bus.subscribe(`${type}/back`, () => only.back()));
          return;
        }
        const row = () => { try { return project.bricks?.get?.() || {}; } catch { return {}; } };
        const maker = createMaker({ row, sky: () => { const { time, weather } = skyFrom(null, { now: Date.now() }); return { time, weather }; }, later: () => view?.refresh() });
        const reduced = () => ctx.reducedMotion ?? !!doc.defaultView.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        openView = () => mountMakerView(el.querySelector('.mk-stage'), { project, maker, row, still: reduced, snap: () => cfg.snap, onSay: say, onAsk: openAsk, ...(ctx.makerIO || {}) });
        el.addEventListener('keydown', onKey); el.addEventListener('keyup', onKey); el.addEventListener('focusout', letGo); doc.defaultView.addEventListener('blur', letGo);
        offs.push(() => doc.defaultView.removeEventListener('blur', letGo));
        guide = mountGuide(el.querySelector('.mk-guide'), el, { project, btn, still: reduced });
        offs.push(project.subscribe((what) => { if (what === 'pick') guide.draw(); if (what === 'now') return; if (what === 'all') said = ''; if (project.playing() && side) { side.destroy?.(); side = null; } bars(); side?.draw(); }));
        offs.push(root.subscribe(MAKER_ASK_TOPIC, () => { project.settling.then(() => project.ready).then((ok) => { const kind = !dead && takeAsk(); if (kind) begin(project, kind, ok); }); }));
        offs.push(bus.subscribe(`${type}/back`, () => { if (warned?.el?.isConnected) calm(); else if (project.choosing) project.choosing.back?.(); else if (ask) DO.leave(); else if (project.playing()) project.stop(); else if (sideName) DO.side(sideName); else if (more) DO.looks(); }));
        bars();
      },
      onResize() {},
      onHide() { light?.sleep(); if (!pane) project?.stop(); },      // nobody is there to play it, and a hidden picture would go on being drawn
      destroy() {
        calm();
        if (dead) return; dead = true;
        for (const off of offs) { try { off?.(); } catch { /* gone */ } } offs = [];
        if (project) { project.choosing?.close(); project.choosing = null; } light?.destroy(); guide?.destroy(); side?.destroy?.(); only?.destroy?.(); try { inst?.destroy(); } catch { /* gone */ } inst = null; project?.opened?.live(null); view?.destroy(); view = null; held?.close(); mount.innerHTML = '';
      },
    };
  };
}
const settings = walkLightFields();
registerModule({ type: 'module_maker', title: 'Module Maker', core: 'new', dependsOn: 'local', importance: 'optional', settings: [
  { key: 'snap', label: 'Turn and size in steps when dragging', kind: 'toggle', default: true, level: 'standard', note: 'Off: any whole degree, and any size from half to double. The buttons go by steps either way.' }, ...settings],
  description: 'Make a place out of things and wires, then press Play and walk around in it. Build it on a grid, and wire a button to a lamp or the time of day to the color of a wall.' }, make(MAKER_TYPES.view, null));
registerModule({ type: 'maker_things', title: 'Maker: Things', core: 'new', dependsOn: 'local', importance: 'optional', settings,
  description: 'The things in the Module Maker’s room, and everything you can add to it. It goes beside the Module Maker.' }, make(MAKER_TYPES.things, 'things'));
registerModule({ type: 'maker_numbers', title: 'Maker: Numbers', core: 'new', dependsOn: 'local', importance: 'optional', settings,
  description: 'Type exactly where the picked thing goes, how big it is, and its color. It goes beside the Module Maker.' }, make(MAKER_TYPES.numbers, 'numbers'));
registerModule({ type: 'maker_wires', title: 'Maker: Wires', core: 'new', dependsOn: 'local', importance: 'optional', settings,
  description: 'What sets off what: a button turns on a lamp, or a clock colors a wall. It goes beside the Module Maker.' }, make(MAKER_TYPES.wires, 'wires'));
