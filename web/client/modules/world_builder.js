// modules/world_builder.js — WORLD BUILDER: a house in Nimrod bricks that you can go into, and decorate from the inside (row 2.837,
// 2026-12-27, beta).
//
// Mike, 2026-12-27: "you make your house out of the Nimrod bricks and you stick a door on there, and then you have like the model version of
// it, but that also opens up"; "how the escape room player controller is, where you can just look at the few different views of it, and then
// you can place whatever object wherever you want"; "when you go into the house, you can set the wallpaper and change it".
//
// WHAT IS HERE: a starter house, doors that open, everything in the rooms can be changed, and a FLOOR PLAN where walls move, rooms are added and
// taken away, and doors are put in (../world_plan.js). A door and a window have a shape and a material, and a window looks out on the real
// sky: the time of day, and the weather when a Weather panel is on the screen (sky.js, ../window_view.js). NOT HERE YET: more places, and going up a level (../world_place.js says what is kept
// ready for them).
//
// CHECKED FIRST (register.py --find world / house / room / level / furniture): nothing here built a place and went into it. What it stands on:
// ../world_place.js the data, ../world_things.js what can go in, ../world_room3d.js a room as a scene; and, already here, scene3d.js and
// look_around3d.js (the escape rooms' picture and views), props3d.js, brick_models.js, and walk_light.js.
//
//   FIND AND REPLACE (../place_rules.js, row 2.895): "everything made of wood" is turned to snow, and back again.
//   ROUTES (../place_routes.js): on the floor plan, points somebody walks between, dragged or moved with buttons, and a dot to see them walk it.
//   EVERYTHING THAT CAN BE PRESSED IS A REAL BUTTON over its place in the picture, as the escape rooms have it, so a finger, a keyboard, a
//   screen reader and one switch press the same thing. A thing can be dragged, and the buttons under the picture do all that dragging does.
//   WHILE A THING IS CHOSEN the switch goes round its own buttons only. Done lets it go.
//   NO 3D ON THIS SCREEN: the same buttons as a plain list of names, and everything still works.
//   KEPT for the person (`ctx.makeState('world_builder')`), after every change. Undo goes back through this visit.
import { registerModule } from '../module.js';
import { bindWalk } from '../control_walk.js';
import { createWalkLight, walkLightFields, WALK_LIGHT_DEFAULTS } from '../walk_light.js';
import { flashLimit } from '../flash_limit.js';
import { escapeHtml as esc } from '../card_face.js';
import { createScene3d } from '../scene3d.js';
import { attachHandles3d } from '../handles3d.js';
import { PRESS, middleOf, canOf, askOf } from '../world_handles.js';
import { createLook3d, PART_MS } from '../look_around3d.js';
import { SHARED_KEY, BUILD_PREFIX } from '../brick_models.js';
import { createOrbit, flatView, LOOK_TOPIC } from '../orbit3d.js';
import { createBrickEye } from '../brick_model_window.js';
import { linksOpenHere, pageAddress } from '../page_links.js';
import { WALL, WALLS, TURN_STEP, nextSize, nextTurn, THINGS_MAX, HOME, starterHouse, houseId, lastOf, isNewer, readPlace, sizeOf, doorsOf, thingIn, paintRoom, tintRoom, addThing, removeThing, changeThing, changeDoor, keepIn, openSpot, modelOf } from '../world_place.js';
import { planOf, doorKey, joins, pushWall, addDoor, dropDoor, slideDoor, addRoom, dropRoom, withPlan, nameRoom, ROOM_NAMES } from '../world_plan.js';
import { material, hued } from '../materials.js';
import { skyFrom, SKY_TICK_MS } from '../sky.js';
import { WINDOW_VIEWS } from '../window_view.js';
import { shelf, labelOf, canWear, canHue, hasLight, isBrick, forWall, createMaker, HUES, WALL_LOOKS, FLOOR_LOOKS, THING_LOOKS, CLOTH_LOOKS, DOOR_LOOKS, WINDOW_LOOKS, BRICK_LOOKS } from '../world_things.js';
import { dressed, found, choices, addRule, changeRule, removeRule, settle, canTurn, matWord, findWords, ruleWords, TO_LOOKS } from '../place_rules.js';
import { IS } from '../model_tags.js';
import { myModels, mineOf, mineId, isMine } from '../models_kept.js';
import { GO, shapePoints, addRoute, changeRoute, removeRoute, changePoint, addPoint, dropPoint, trackOf, whereAt, walkerOf, ontoFloor } from '../place_routes.js';
import { roomScene, lightFor, poseOf, viewsOf, waysIn, pointAt } from '../world_room3d.js';

export const TYPE = 'world_builder';
export const TITLE = 'World Builder';
export const SURE_MS = 5000;       // Start over asks twice within this, as the Game Maker's Delete does
export const STEP = PRESS.along;          // metres a press moves a thing: ten presses for half the starter room. Dragging is for in between
export const RISE = PRESS.up;           // metres up or down: the thickness of a table top and what stands on it
export const UNDO_MOST = 50;       // steps kept. Each is a few kilobytes
const DRAG_FROM = 8;               // px a finger moves before it is a drag and not a press by a hand that is not steady
const SPOT_MIN = 48;               // as the escape rooms: a small thing far away can still be hit

export const DEFAULTS = Object.freeze({ snap: true, ...WALK_LIGHT_DEFAULTS });
export const SETTINGS = [
  { key: 'snap', label: 'Turn and size in steps when dragging', kind: 'toggle', default: true, level: 'standard', note: 'Off: any whole degree, and any size from half to double. The buttons go by steps either way.' },
  ...walkLightFields()];

const STYLE_ID = 'world-builder-style';
const CSS = `
.wb{box-sizing:border-box;width:100%;height:100%;overflow:hidden;color:var(--text);background:var(--surface);font-family:var(--font);line-height:1.4}
.wb *{box-sizing:border-box}
.wb h2{margin:0;font-size:1.3em}.wb h3{margin:.7em 0 .3em;font-size:1em}.wb p{margin:.3em 0}
.wb-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.wb .n-btn{touch-action:manipulation}
.wb-page{display:grid;grid-template-rows:auto minmax(40cqh,1fr) minmax(0,auto);gap:8px;height:100%;padding:12px}
/* The house keeps at least 40% of the panel, and the buttons scroll in what is left: they took all of it on the Modules page. 40% is a
   little under the 54% a room keeps (.wb-bar), since this page has a title too. Below 300px that would leave less than two rows of 48px
   buttons, so there the title, its message, and the gaps give way. */
.wb-acts{min-height:0;overflow:auto;align-content:flex-start;padding:6px;margin:-6px}
@container (max-height:300px){.wb-page{gap:4px;padding:6px}.wb-page > :first-child{display:flex;flex-wrap:wrap;gap:0 .8em;align-items:baseline}.wb-page h2{font-size:1.05em}.wb-page p{margin:0}}
.wb-model{min-height:0;display:grid;place-items:center;overflow:hidden}.wb-model{touch-action:none;cursor:grab}.wb-model svg{display:block;width:100%;height:100%;max-height:100%}
.wb-in{display:grid;grid-template-rows:minmax(0,1fr) auto;height:100%}
.wb-stage{position:relative;overflow:hidden;isolation:isolate;min-height:0;background:var(--surface-alt,var(--surface));text-shadow:none}
.wb-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}.wb-stage canvas[hidden]{display:none}
.wb[data-wait="1"] .wb-stage canvas{visibility:hidden}
.wb[data-wait="1"] .wb-stage::before{content:"Opening the room. The first time takes a few seconds.";position:absolute;inset:0;display:grid;place-items:center;padding:1rem;text-align:center}
.wb-where{position:absolute;left:8px;top:8px;z-index:900;margin:0;padding:.2em .7em;border-radius:999px;background:var(--surface);opacity:.92;pointer-events:none}
.wb-spot{position:absolute;padding:0;border:2px solid transparent;border-radius:12px;background:none;color:inherit;font:inherit;cursor:pointer;touch-action:none}
.wb-spot > span{position:absolute;left:50%;top:50%;translate:-50% -50%;width:max-content;max-width:12em;padding:.2em .6em;border-radius:8px;background:var(--surface);color:var(--text);font-weight:600;line-height:1.2;opacity:0;pointer-events:none}
.wb-spot[data-door] > span{opacity:.95}
.wb-spot:is(:hover,:focus-visible,.is-scan,[aria-pressed="true"]){border-color:var(--accent)}
.wb-spot:is(:hover,:focus-visible,.is-scan){z-index:850 !important}
.wb-spot:is(:hover,:focus-visible,.is-scan) > span{opacity:1}
.wb-spot:is(:focus-visible,.is-scan){outline:4px solid var(--scan-ring,var(--focus,currentColor));outline-offset:2px}
.wb-spot[aria-pressed="true"]{border-width:3px;border-style:dashed;cursor:grab}.wb-spot[aria-pressed="true"] > span{opacity:0}
.wb[data-gliding="1"] :is(.wb-spots,.h3){visibility:hidden}
.wb .h3{z-index:900}
.wb[data-plain="1"] .wb-stage{overflow:auto;padding:3em 8px 8px}
.wb[data-plain="1"] .wb-spots{display:flex;flex-wrap:wrap;gap:8px}
.wb[data-plain="1"] .wb-spot{position:static;min-height:48px;padding:.4em .9em;border-color:var(--border)}
.wb[data-plain="1"] .wb-spot[aria-pressed="true"]{border-color:var(--accent)}
.wb[data-plain="1"] .wb-spot > span{position:static;translate:none;opacity:1;padding:0}
.wb-plan{touch-action:none;display:grid;place-items:center;container-type:size;background:var(--surface)}
.wb-sheet{position:relative;width:min(100cqw,calc(100cqh*var(--r)));aspect-ratio:var(--r)}
.wb-sheet svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.wb-plan .wb-spot{translate:-50% -50%}
.wb-spot[data-room]{touch-action:none}.wb-spot[data-room] > span{opacity:.95}.wb-spot[data-room][aria-pressed="true"] > span{opacity:.95}
.wb-spot[data-wall]{border:2px dashed var(--accent);background:color-mix(in srgb,var(--accent) 22%,transparent);cursor:grab}
.wb-plan .wb-spot:is([data-wall],[data-door])[aria-pressed="true"]{border:4px solid var(--accent);background:color-mix(in srgb,var(--accent) 70%,var(--surface))}
.wb-plan .wb-spot[data-door] > span{opacity:0}.wb-plan .wb-spot[data-door]:is(:hover,:focus-visible,.is-scan) > span{opacity:1}
.wb-spot[data-point]{border:2px solid var(--accent);border-radius:50%;background:color-mix(in srgb,var(--surface) 70%,transparent);cursor:grab}.wb-spot[data-point] > span{opacity:1;padding:0;background:none}
.wb-plan .wb-spot[data-point][aria-pressed="true"]{border:4px solid var(--accent)}.wb-plan .wb-spot[data-point][aria-pressed="true"] > span{opacity:1}
.wb-plan .wb-spot[data-door]{border-color:var(--accent);background:color-mix(in srgb,var(--surface) 55%,transparent)}
.wb-bar{max-height:46cqh;overflow:auto;padding:8px 10px 10px;border-top:1px solid var(--border)}
.wb{container-type:size}
.wb-bar p[role=status]:empty{display:none}
.wb-rules{height:100%;overflow:auto;padding:12px}.wb-rules .wb-row + .wb-row{margin-top:8px}
.wb-dot{display:inline-block;width:1.3em;height:1.3em;margin-right:.5em;border-radius:50%;border:1px solid var(--border);vertical-align:-.3em}
`;
const MOVES_PAGE = '/movements.html';
const btn = (act, label, more = '') => `<button type="button" class="n-btn${/is-go/.test(more) ? ' is-go' : ''}" data-act="${esc(act)}"${more.replace('is-go', '')}>${esc(label)}</button>`;
const pick = (act, looks, now) => looks.map((l) => `<button type="button" class="n-btn" data-act="${esc(`${act}:${l.id}`)}" aria-pressed="${l.id === now}">${l.color ? `<span class="wb-dot" style="background:${l.color}"></span>` : ''}${esc(l.label)}${l.id === now ? ' ✓' : ''}</button>`).join('');
// Under every list of materials. In a tab of its own, so the house stays as it is; not a stop for a switch, which couldn't come back from there.
const UP_CLOSE = '<p><a class="n-btn" href="/materials.html" target="_blank" rel="noopener" data-walk-skip>See the materials up close ↗</a></p>';

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', fit: false,
    description: 'a small house made of Nimrod bricks that opens up: go in, walk through its doors from room to room, change the wallpaper, the floors, the doors, and the windows, '
      + 'and put furniture anywhere, from the site’s own things or from models built out of bricks',
    settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx, doc = mount.ownerDocument, win = doc.defaultView;
    const now = () => (ctx.clock?.now ? ctx.clock.now() : Date.now());
    const setT = ctx.setTimer || ((f, ms) => setTimeout(f, ms)), clearT = ctx.clearTimer || ((h) => clearTimeout(h));
    const still = () => ctx.reducedMotion ?? !!win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    let el = null, dead = false, cfg = { ...DEFAULTS };
    let place = starterHouse(), updated = 0, undo = [];
    let page = 'model';              // model | plan | in | rules
    let ask = null, askTo = '', back = '';      // the find and replace being made: { is, of }; what its second step shows, 'looks' or 'things'; the room to go back to
    let mark = null;                 // on the plan, what is chosen: { room } | { room, wall } | { door }
    let way = null;                  // on the plan, the routes: { id, n } the one chosen and which of its points, either may be null
    let walks = null;                // somebody seen walking it: { from, timer }
    let play = null;                 // inside, things seen moving: { from, only, timer }. `only` one thing, while its movement is being chosen
    let frame = null;                // the part of the plan that is seen, held still while something is dragged
    let cut = true, sure = 0, note = '';
    // Looking at the house in bricks, and at its plan: orbit3d.js, so both are got around as the Brick Builder and the maps are (row 2.884). Each stays as it was
    // left while this panel is open. `looks`: its buttons are out; they are folded away, since a switch goes past every one.
    let looks = false, bricksNow = null, unbind = null, watchPlan = null, fitted = null;
    const modelBox = { querySelector: (s) => q('.wb-model')?.querySelector(s) || null, getBoundingClientRect: () => q('.wb-model').getBoundingClientRect() };
    const houseEye = createBrickEye({ build: () => bricksNow, board: modelBox, redraw: () => { if (!dead && page === 'model' && q('.wb-model')) q('.wb-model').innerHTML = houseSvg(); } });
    const houseSvg = () => houseEye.picture(bricksNow.parts, { sockets: false, title: `${place.name}, in bricks` });
    /** The plan, flat: x right and z down, in cells. No farther than all of it, and no nearer than about a door's own width across. */
    const planEye = createOrbit({ turns: false, onChange: () => { if (!drag) layPlan(); },
      bounds: () => ({ lo: [fitted.x, 0, fitted.z], hi: [fitted.x + fitted.w, 0, fitted.z + fitted.d] }),
      framing: () => ({ at: [fitted.x + fitted.w / 2, 0, fitted.z + fitted.d / 2], span: planSpan() }),
      limits: () => ({ lo: [fitted.x, 0, fitted.z], hi: [fitted.x + fitted.w, 0, fitted.z + fitted.d], near: 4, far: planSpan() }) });
    /** How many cells the shorter side of the picture shows when all of the plan is in it. */
    const planSpan = () => { const s = q('.wb-stage'), w = Math.max(1, s.clientWidth), h = Math.max(1, s.clientHeight); return Math.min(w, h) * Math.max(fitted.w / w, fitted.d / h); };
    const lookEye = () => (page === 'model' ? (q('.wb-model') ? houseEye.orbit : null) : page === 'plan' ? planEye : null);
    /** The button for them, and them. */
    const lookBtns = () => btn('looks', 'More ways to look', ` aria-expanded="${looks}"`) + (looks ? (page === 'model' ? houseEye.orbit : planEye).html((act, label, more) => (/:(in|out)$/.test(act) ? '' : btn(act, label, more))) : '');
    /** The mouse and fingers, on the picture that is there now. */
    function bindLook() {
      unbind?.(); unbind = null; watchPlan?.disconnect(); watchPlan = null;
      if (page === 'model' && q('.wb-model')) unbind = houseEye.orbit.bind(q('.wb-model'), { empty: () => true });
      if (page !== 'plan') return;
      // A room is what is behind its walls, doors, and points: dragged, the view slides, and pressed, it is chosen as before.
      unbind = planEye.bind(q('.wb-stage'), { empty: (e) => !e.target.closest?.('.wb-spot:is([data-wall],[data-door],[data-point])'), onTake: letGo });
      if (win.ResizeObserver) { watchPlan = new win.ResizeObserver(() => { if (!dead && !drag && planEye.state().at) layPlan(); }); watchPlan.observe(q('.wb-stage')); }
    }
    /** A second finger came down: what the first had hold of goes back. */
    function letGo() { if (!drag?.plan) return; const d = drag; drag = null; if (!d.on) return; if (d.door) mark = { door: d.arg }; note = ''; bar(); layPlan(); }
    let offOnce = '', picker = null;       // a brought-in model somebody pressed once to take off this device; and what chooses files
    let room = '', at = 'north';     // which room, and which way: a wall, or 'above'
    let sel = null, panel = '';      // the thing chosen, or a door's id; what the bar shows: '' | walls | floor | add | list | one of OF_ONE
    let eye = null, scene = null, size = [1, 1, 1], lamp = null, going = null, drag = null, dragged = false;
    const views = {};
    let handles = null;              // the arrows and knobs on the chosen thing
    let light = null, offLight = () => {}, shared = null, bricks = null;
    const offs = [];
    const q = (s) => el.querySelector(s);

    // ---- what is kept -----------------------------------------------------------------------------------------------------------------
    const read = (h) => { try { return h?.get?.() || {}; } catch { return {}; } };
    const brickRow = () => read(bricks);
    const five = () => {
      const css = win.getComputedStyle(el), c = [1, 2, 3, 4, 5].map((n) => css.getPropertyValue(`--brick-${n}`).trim());
      return c.every((x) => /^#[0-9a-f]{6}$/i.test(x)) ? c : undefined;       // undefined: the site's own five
    };
    // The sky outside, for a window that looks out on it. A room that a finger is changing, or that is being left, is made again after that.
    let reading = null, sky = null, ticking = null, late = false;
    const again3d = () => { if (dead || page !== 'in') return; roads.place = null; if (drag || going != null || handles?.busy()) late = true; else { late = false; redo(); } };
    const maker = createMaker({ row: brickRow, five, sky: () => sky, later: again3d });
    function lookOut() {
      const { time, weather, ground = null } = skyFrom(reading, { now: now() }), next = { time, weather, ground };
      if (JSON.stringify(next) === JSON.stringify(sky)) return;
      sky = next;
      if (page === 'in' && place.rooms[room].things.some((t) => t.of === 'window' && !t.view)) again3d();
    }
    /** Once a minute, and only while somebody is inside. */
    function watchSky(on) {
      if (ticking != null) { clearT(ticking); ticking = null; }
      if (!on || dead) return;
      if (!doc.hidden) lookOut();
      ticking = setT(() => { ticking = null; watchSky(page === 'in'); }, SKY_TICK_MS);
    }
    function load() {
      const kept = read(shared || state).home, got = kept && readPlace(kept.place);
      if (kept && !got && !newer()) console.error('world builder: the kept house could not be read, so the starter house is shown. The kept one is put aside when something is changed.');
      place = got || starterHouse(houseId(now())); updated = got ? Number(kept.updated) || 0 : 0;
      // Every house was called the same once. This one gets its own name from when it was last changed, so each device gives it the same one.
      if (place.id === HOME) place = { ...place, id: updated ? `h${Math.round(updated).toString(36)}` : houseId(now()) };
    }
    // A page left open for days is older than the house another device saved. It neither shows that house as the starter one nor writes over it.
    const newer = () => isNewer(read(shared || state).home?.place);
    const NEWER = 'This house was saved by a newer World Builder. Reload the page to open it.';
    function save() {
      if (newer()) { note = `That was not saved. ${NEWER}`; return; }
      const was = read(shared || state).home;
      updated = Math.round(now());
      // One that is damaged is put aside, not written over: what is wrong with it may be one letter. Only the last one is kept.
      try { (shared || state)?.set?.({ home: { place: structuredClone(place), updated }, ...(was && !readPlace(was.place) ? { aside: was } : {}) }); }
      catch (err) { console.error('world builder: save', err); note = 'That could not be saved.'; }
    }
    /** A change somebody made: kept, and the way back remembered. */
    function change(next, say = '') {
      if (!next || next === place) return;
      undo.push({ place, room }); if (undo.length > UNDO_MOST) undo.shift();
      place = next; note = say; save();
    }

    // ---- the model ----------------------------------------------------------------------------------------------------------------------
    function modelPage() {
      if (newer()) return `<div class="wb-page"><div><h2>${TITLE}</h2><p role="status">${NEWER}</p></div></div>`;
      bricksNow = modelOf(dressed(place, { row: brickRow() }), { cut, base: false });
      return `<div class="wb-page"><div><h2>${esc(place.name)}</h2><p role="status">${esc(note)}</p></div><div class="wb-model">${houseSvg()}</div>`
        + `<div class="wb-row wb-acts">${Object.entries(place.rooms).map(([id, r]) => btn(`enter:${id}`, `Go into: ${r.name}`, ' is-go')).join('')}`
        + `${btn('side', 'Turn it')}${btn('look:in', '+ Closer')}${btn('look:out', '− Farther')}${lookBtns()}${btn('cut', cut ? 'Show the whole walls' : 'Cut the walls away')}${undo.length ? btn('undo', 'Undo') : ''}${btn('plan', 'Change the rooms')}${btn('rules', 'Find and replace')}${btn('copy', 'Put a copy in the Brick Builder')}`
        + `${btn('fresh', sure > now() ? 'Press again to start over' : 'Start over')}</div></div>`;
    }
    // ---- find and replace -----------------------------------------------------------------------------------------------------------------
    const some = (n) => (n === 1 ? '1 thing' : `${n} things`);
    function rulesPage() {
      const say = (w = '') => `<p role="status">${esc([w, note].filter(Boolean).join(' '))}</p>`, group = (name, b) => (b.length ? `<h3>${esc(name)}</h3>${row(...b)}` : ''), r = brickRow();
      const page1 = (head, body) => `<div class="wb-rules"><h2>Find and replace</h2>${head}${body}</div>`;
      if (!ask) {
        const list = place.rules || [];
        return page1(say(list.length ? '' : 'Find everything of one kind, and turn all of it into something else. You can switch it off again.'),
          row(btn('norules', '◀ Back', ' is-go'), btn('newrule', 'New find and replace'), btn('undo', 'Undo', gone0()))
          + list.map((k) => `<h3>${esc(ruleWords(k, r))}${k.off ? ' (off)' : ''}</h3>${row(btn(`flip:${k.id}`, k.off ? 'Switch it on' : 'Switch it off', ` aria-pressed="${!k.off}"`), btn(`settle:${k.id}`, 'Make it permanent'), btn(`drop:${k.id}`, 'Take it away'))}`).join(''));
      }
      const all = found(place, ask, { row: r }).all;
      if (askTo) {
        const things = shelf(r).map((g) => group(g.group, g.items.filter((i) => all.some((x) => x.thing && canTurn(x.thing, { thing: i.of }, r))).map((i) => btn(`tothing:${i.of}`, i.label)))).join('');
        return page1(say(`${findWords(ask)}: turn it into what?`), row(btn('tofind', '◀ Back', ' is-go'), btn(`turnto:${askTo === 'looks' ? 'things' : 'looks'}`, askTo === 'looks' ? 'Another thing instead' : 'Another material instead'))
          + (askTo === 'looks' ? row(pick('tolook', TO_LOOKS, '')) : things || '<p>None of these can be another thing. A wall or a floor can be another material.</p>'));
      }
      const c = choices(place, r), n = (k, w) => (k === 'is' ? found(place, { ...ask, is: [w] }, { row: r }) : found(place, { ...ask, of: w }, { row: r })).all.length;
      // Only what would still find something, so the two lists narrow each other; what is chosen stays, to be let go of.
      const one = (k, w, label) => { const on = k === 'is' ? ask.is?.[0] === w : ask.of === w, m = n(k, w); return m || on ? [btn(`find${k}:${w}`, `${label} (${m})${on ? ' ✓' : ''}`, ` aria-pressed="${on}"`)] : []; };
      const exact = c.of.filter(([w]) => !c.family.some(([f]) => f === w));
      return page1(say(ask.is || ask.of ? `${findWords(ask)}: ${some(all.length)}.` : 'Find what? Choose what it is, what it is made of, or both.'),
        row(btn('norule', '◀ Back', ' is-go'), btn('turnto:looks', 'Next ▶', all.length ? '' : ' disabled'))
        + group('What it is', c.is.flatMap(([w]) => one('is', w, Object.hasOwn(IS, w) ? IS[w].label : w)))
        + group('What it is made of', c.family.flatMap(([w]) => one('of', w, matWord(w))))
        + group('Only one kind', exact.flatMap(([w]) => one('of', w, matWord(w)))));
    }
    function makeRule(to) {
      const r = brickRow(), { all, can } = found(place, ask, { to, row: r }), got = can ? addRule(place, { find: ask, to }) : null;
      if (!can) { note = 'None of them can be turned into that. Try something else.'; draw(); return; }
      if (!got) { note = `That is as many as one house can have (${(place.rules || []).length}). Take one away first.`; ask = null; askTo = ''; draw(); return; }
      ask = null; askTo = '';
      change(got.place, can < all.length ? `Changed ${can} of ${all.length}. The others are made in colors of their own, or go somewhere else.` : `Changed ${some(can)}.`); draw();
    }
    const inPage = () => '<div class="wb-in"><div class="wb-stage"><canvas aria-hidden="true"></canvas><p class="wb-where" role="status"></p><div class="wb-spots"></div></div><div class="wb-bar"></div></div>';

    // ---- the floor plan ------------------------------------------------------------------------------------------------------------------------
    const boxOf = (t) => maker.get(t).size;
    const SIDE = { north: 'Back wall', east: 'Right wall', south: 'Front wall', west: 'Left wall' };
    const floorColor = (r) => { const c = material(r.floor).color; return Number.isFinite(r.floorhue) ? hued(c, r.floorhue) : c; };
    const nameOf = (id) => place.rooms[id]?.name || '';
    function gateWord(plan, d) {
      const j = joins(plan, d) || [], [a, b] = j;
      return b === 'out' ? `Door outside from: ${nameOf(a)}` : `Door between: ${nameOf(a)} and ${nameOf(b)}`;
    }
    const planPage = () => '<div class="wb-in"><div class="wb-stage wb-plan"><p class="wb-where" role="status"></p><div class="wb-sheet"><svg aria-hidden="true" preserveAspectRatio="none"></svg><div class="wb-spots"></div></div></div><div class="wb-bar"></div></div>';
    // ---- routes, on the plan ------------------------------------------------------------------------------------------------------------------
    const PACE = 0.3;                // metres a second a press changes a route's speed by: four presses from a stroll to a run
    const routeNow = () => (way?.id && (place.routes || []).find((r) => r.id === way.id)) || null;
    const letterOf = (id) => Object.keys(place.rooms).find((k) => place.rooms[k].id === id);
    /** A point of a route in the plan's own cells, or null when its room is gone; and back again: the room there, or null in a wall. */
    const onPlan = (plan, p) => { const r = plan.rooms[letterOf(p.room)]; return r ? [r.x + r.w / 2 + p.x / place.cell, r.z + r.d / 2 + p.z / place.cell] : null; };
    function offPlan(plan, [x, z]) {
      const hit = Object.entries(plan.rooms).find(([, r]) => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d);
      return hit ? { room: place.rooms[hit[0]].id, x: (x - hit[1].x - hit[1].w / 2) * place.cell, z: (z - hit[1].z - hit[1].d / 2) * place.cell } : null;
    }
    // Finding the way takes a moment, so it is done once for a house and a route, and not while a finger moves.
    let worked = { place: null, id: '', track: null };
    function track() {
      const r = routeNow(); if (!r) return null;
      if (worked.place !== place || worked.id !== r.id) worked = { place, id: r.id, track: trackOf(place, r, maker, { who: walkerOf(place, r, maker) }) };
      return worked.track;
    }
    function routeSvg(plan, points) {
      const line = (pts, more) => `<polyline points="${pts.map((p) => p.map((v) => v.toFixed(2)).join(',')).join(' ')}" fill="none" stroke="var(--accent)" stroke-width=".16" stroke-linejoin="round"${more}/>`;
      if (drag?.pt) return line([...points, ...(routeNow().go === 'around' ? points.slice(0, 1) : [])], ' stroke-dasharray=".3 .3"');
      const at = (room, v) => onPlan(plan, { room: place.rooms[room].id, x: v[0], z: v[2] });
      const steps = (track()?.steps || []).filter((s) => !s.still);
      // Through a door, the line goes on from where the last room left it: a gap there looked as if there were no way.
      return steps.map((s, i) => line([...(i && steps[i - 1].room !== s.room ? [at(steps[i - 1].room, steps[i - 1].to)] : []), at(s.room, s.from), at(s.room, s.to)], ' stroke-linecap="round"')).join('') + '<circle class="wb-walks" r=".3" fill="var(--accent)" stroke="var(--surface)" stroke-width=".1" visibility="hidden"/>';
    }
    /** The dot, where they are now. Ten times a second: it is a dot, and this runs on small computers too. */
    function walkOn() {
      if (!walks) return;
      const t = track(), dot = page === 'plan' && el.querySelector('.wb-walks');
      if (dead || !t || page !== 'plan') { walkOff(); return; }
      if (dot) { const w = whereAt(t, (now() - walks.from) / 1000), p = onPlan(planOf(place), { room: place.rooms[w.room].id, x: w.at[0], z: w.at[2] }); dot.setAttribute('cx', p[0].toFixed(2)); dot.setAttribute('cy', p[1].toFixed(2)); dot.setAttribute('visibility', 'visible'); }
      walks.timer = setT(walkOn, 100);
    }
    function walkOff() { if (walks) clearT(walks.timer); walks = null; }
    function wayBar(say, back) {
      const r = routeNow(), p = r && way.n != null ? r.points[way.n] : null, on = (yes) => ` aria-pressed="${!!yes}"`;
      if (!r) return say(note ? '' : 'A route is where somebody walks. Choose one, or make one.') + row(btn('noways', '◀ Back', ' is-go'), ...(place.routes || []).map((x) => btn(`way:${x.id}`, x.name)), btn('newway:line', 'New: between two points'), btn('newway:square', 'New: a square'), btn('newway:circle', 'New: a circle'), back);
      if (panel === 'who') {
        const all = Object.values(place.rooms).flatMap((k) => k.things.filter((t) => !t.wall).map((t) => ({ id: `${k.id}.${t.id}`, label: `${labelOf(t.of, brickRow())}, ${k.name}` })));
        return say('Who walks it?') + row(btn('close', '◀ Back', ' is-go'), btn('waywho:', 'Nobody yet', on(!r.who)), pick('waywho', all, r.who ? `${r.who.room}.${r.who.thing}` : null));
      }
      if (p) return say(`${r.name}, point ${way.n + 1}${p.wait ? `. A wait of ${p.wait} ${p.wait === 1 ? 'second' : 'seconds'}` : ''}.`) + row(btn(`way:${r.id}`, 'Done', ' is-go'), btn('nudge:left', '← Left'), btn('nudge:right', 'Right →'), btn('nudge:up', '↑ Up'), btn('nudge:down', '↓ Down'),
        btn('ptwait:1', 'Wait longer'), btn('ptwait:-1', 'Wait less', p.wait ? '' : ' disabled'), btn('ptface', Number.isFinite(p.face) ? 'Turn while waiting' : 'Choose which way to look'), ...(Number.isFinite(p.face) ? [btn('ptnoface', 'Look any way')] : []),
        btn('newpt', 'Add a point after it'), btn('nopt', 'Take this point away', r.points.length < 3 ? ' disabled' : ''), back);
      const t = track(), lost = t ? t.missed.map((n) => n + 1) : null, bad = !t ? 'There is no way between these points.' : lost.length ? `Nobody can get to ${lost.length === 1 ? 'point' : 'points'} ${lost.join(', ')}, so ${lost.length === 1 ? 'it is' : 'they are'} passed by.` : '';
      return say(`${r.name}. ${bad}`) + row(btn('ways', 'Done', ' is-go'), btn('walk', walks ? 'Stop' : 'See them walk', t ? '' : ' disabled'), ...r.points.map((x, n) => btn(`pt:${n}`, `Point ${n + 1}`)), btn('newpt', 'Add a point'),
        pick('waygo', Object.entries(GO).map(([id, label]) => ({ id, label })), r.go), btn('pace:-1', 'Slower', r.speed <= PACE ? ' disabled' : ''), btn('pace:1', 'Faster'), btn('panel:who', 'Who walks it'), btn('noway', 'Take the route away'), back);
    }
    /** The plan, drawn: `plan` is the one under a finger, or the place's own. */
    function layPlan(plan = planOf(place)) {
      if (dead || page !== 'plan') return;
      const all = Object.entries(plan.rooms), sheet = q('.wb-sheet'), box = q('.wb-spots'), r1 = (n) => Math.round(n * 1000) / 1000;
      if (!drag) {                          // two cells round the house: a door outside is seen to lead there, and a wall has somewhere to go
        const x = Math.min(...all.map(([, r]) => r.x)) - 3, z = Math.min(...all.map(([, r]) => r.z)) - 3;
        fitted = { x, z, w: Math.max(...all.map(([, r]) => r.x + r.w)) + 3 - x, d: Math.max(...all.map(([, r]) => r.z + r.d)) + 3 - z };
        const s = q('.wb-stage'); frame = s.clientWidth && s.clientHeight ? planEye.frame(flatView(0, 90), s.clientWidth, s.clientHeight) : null; frame = frame ? { x: frame.x, z: frame.y, w: frame.w, d: frame.h } : fitted;
      }
      const f = frame, c = place.cell;
      sheet.style.setProperty('--r', String(r1(f.w / f.d)));
      const rect = (x, z, w, d, fill, more = '') => `<rect x="${r1(x)}" y="${r1(z)}" width="${r1(w)}" height="${r1(d)}" fill="${fill}"${more}/>`;
      const svg = sheet.querySelector('svg'); svg.setAttribute('viewBox', `${f.x} ${f.z} ${f.w} ${f.d}`);
      svg.innerHTML = all.map(([, r]) => rect(r.x - 1, r.z - 1, r.w + 2, r.d + 2, 'currentColor')).join('')
        + all.map(([id, r]) => rect(r.x, r.z, r.w, r.d, floorColor(place.rooms[id]))).join('')
        + plan.doors.map((d) => (d.along === 'x' ? rect(d.x, d.z, d.n, 1, '#e8c27a') : rect(d.x, d.z, 1, d.n, '#e8c27a'))).join('')
        // What stands in a room is drawn faintly, to see what a wall or a door will come to. Under a finger it is left out: it has not moved yet.
        + (drag ? '' : all.map(([id, r]) => place.rooms[id].things.filter((t) => !t.wall).map((t) => {
          const [w, , d] = boxOf(t).map((v) => (v * t.size) / c), x = r.x + r.w / 2 + t.x / c, z = r.z + r.d / 2 + t.z / c;
          return rect(x - w / 2, z - d / 2, w, d, '#ffffff', ` fill-opacity=".34" stroke="#000" stroke-opacity=".4" stroke-width=".06" transform="rotate(${-t.turn} ${r1(x)} ${r1(z)})"`);
        }).join('')).join(''))
        + (routeNow() ? routeSvg(plan, (drag?.pt ? drag.points : routeNow().points).map((p) => onPlan(plan, p)).filter(Boolean)) : '');
      const list = way ? (drag?.pt ? drag.points : routeNow()?.points || []).map((p, n) => ({ p: onPlan(plan, p), n })).filter((x) => x.p).map(({ p, n }) => ({ act: `pt:${n}`, words: String(n + 1), kind: 'point', on: way.n === n, x: p[0], z: p[1], w: 0, d: 0 })) : all.map(([id, r]) => ({ act: `room:${id}`, words: nameOf(id), kind: 'room', on: mark?.room === id, x: r.x, z: r.z, w: r.w, d: r.d }));
      const m = !way && mark?.room && plan.rooms[mark.room];
      if (m) for (const wall of WALLS) {
        const { dx, dz } = WALL[wall];
        list.push({ act: `wall:${wall}`, words: SIDE[wall], kind: 'wall', on: mark.wall === wall, x: dx > 0 ? m.x + m.w : dx < 0 ? m.x - 1 : m.x, z: dz > 0 ? m.z + m.d : dz < 0 ? m.z - 1 : m.z, w: dx ? 1 : m.w, d: dz ? 1 : m.d });
      }
      // The door under a finger keeps its button, whatever place it has come to: taken out of the page, it would let go of the finger.
      if (!way) for (const d of plan.doors) list.push({ act: `gate:${drag?.door && mark?.door === doorKey(d) ? drag.arg : doorKey(d)}`, words: gateWord(plan, d), kind: 'door', on: mark?.door === doorKey(d), x: d.x, z: d.z, w: d.along === 'x' ? d.n : 1, d: d.along === 'x' ? 1 : d.n });
      // What is out of the picture has no button: a keyboard that went to one would scroll the picture away. "See all of it" brings them back.
      if (!drag && frame !== fitted) list.splice(0, list.length, ...list.filter((t) => t.x + t.w > f.x && t.x < f.x + f.w && t.z + t.d > f.z && t.z < f.z + f.d));
      const old = new Map([...box.children].map((b) => [b.dataset.act, b])), pc = (v, all2) => `${r1((v / all2) * 100)}%`;
      box.toggleAttribute('data-walk-skip', !!(mark || panel || way));
      list.forEach((t, i) => {
        let b = old.get(t.act); old.delete(t.act);
        if (!b) { b = Object.assign(doc.createElement('button'), { type: 'button', className: 'wb-spot' }); b.dataset.act = t.act; b.dataset[t.kind] = '1'; b.append(doc.createElement('span')); }
        if (b.firstChild.textContent !== t.words) b.firstChild.textContent = t.words;
        b.setAttribute('aria-pressed', String(!!t.on));
        const least = t.kind === 'room' ? '0px' : `${SPOT_MIN}px`;      // a wall is thin on a phone, and still has to be held
        b.style.cssText = `left:${pc(t.x + t.w / 2 - f.x, f.w)};top:${pc(t.z + t.d / 2 - f.z, f.d)};width:max(${least},${pc(t.w, f.w)});height:max(${least},${pc(t.d, f.d)});z-index:${{ room: 1, wall: 10, door: 20, point: t.on ? 31 : 30 }[t.kind]}`;
        if (box.children[i] !== b) box.insertBefore(b, box.children[i] || null);
      });
      for (const b of old.values()) b.remove();
      q('.wb-where').textContent = way ? 'Routes' : 'Floor plan';
    }
    const row = (...b) => `<div class="wb-row">${b.join('')}</div>`;
    function planBar() {
      const say = (w = '') => `<p role="status">${esc([w, note].filter(Boolean).join(' '))}</p>`, plan = planOf(place), back = btn('undo', 'Undo', gone0());
      if (way) return wayBar(say, back);
      if (panel === 'names' && mark?.room) return say(`What is this room?`) + row(btn('close', '◀ Back', ' is-go'), ...ROOM_NAMES.map((n) => btn(`named:${n}`, n === nameOf(mark.room) ? `${n} ✓` : n, ` aria-pressed="${n === nameOf(mark.room)}"`)));
      const door = mark?.door && plan.doors.find((d) => doorKey(d) === mark.door);
      if (door) return say(`${gateWord(plan, door)}.`) + row(btn('unmark', 'Done', ' is-go'), ...(door.along === 'x' ? [btn('slide:-1', '← Left'), btn('slide:1', 'Right →')] : [btn('slide:-1', '↑ Up'), btn('slide:1', '↓ Down')]), btn('doorlook', 'Change its look'), btn('nodoor', 'Take the door away'), back);
      if (mark?.wall) return say(`${nameOf(mark.room)}: ${SIDE[mark.wall].toLowerCase()}.`) + row(btn(`room:${mark.room}`, '◀ Back', ' is-go'), btn('shift:1', 'Move it out'), btn('shift:-1', 'Move it in'), btn('newdoor', 'Put a door here'), btn('newroom', 'Add a room here'), back);
      if (mark?.room) return say(`${nameOf(mark.room)}. Choose one of its walls to move it, or to add a door or a room.`)
        + row(btn('unmark', 'Done', ' is-go'), ...WALLS.map((w) => btn(`wall:${w}`, SIDE[w])), btn('panel:names', 'Name this room'), btn(`enter:${mark.room}`, 'Go inside'), btn('noroom', 'Take this room away', Object.keys(plan.rooms).length < 2 ? ' disabled' : ''), back);
      return say(note ? '' : 'Choose a room, or a door.') + row(btn('model', 'Back to the model', ' is-go'), btn('ways', 'Routes'), btn('look:in', '+ Closer'), btn('look:out', '− Farther'), lookBtns(), back);
    }
    /** What is chosen, if it is still there. */
    function keepMark() {
      if (way?.id && !routeNow()) way = { id: null, n: null };
      if (way?.n != null && !routeNow().points[way.n]) way = { ...way, n: null };
      if (!way?.id && panel === 'who') panel = '';
      if (mark?.room && !place.rooms[mark.room]) mark = null;
      if (mark?.door && !planOf(place).doors.some((d) => doorKey(d) === mark.door)) mark = null;
      if (!mark?.room && panel === 'names') panel = '';
    }
    /** A new plan, kept. `on`: a door to have chosen, or a room, by where it is on that plan. */
    function build(plan, say = '', on = null) {
      const lost = planOf(place).doors.length, next = plan && withPlan(place, plan, boxOf);
      if (!next) { note = 'That is as big as a house can be.'; bar(); layPlan(); return false; }
      const gone = plan.doors.length < lost && !on?.fewer;
      change(next.place, [say, gone ? 'A door had no wall left to be in, so it is gone.' : ''].filter(Boolean).join(' '));
      if (on?.door) mark = { door: doorKey({ x: on.door.x - next.x, z: on.door.z - next.z }) };
      if (on?.room) mark = { room: on.room };
      keepMark(); bar(); layPlan();
      return true;
    }
    const no = (why) => { note = why; bar(); layPlan(); };

    // ---- inside: the picture ---------------------------------------------------------------------------------------------------------------
    const ceiling = () => ({ ceiling: { show: at !== 'above' } });
    function open() {
      stopGoing(); eye?.destroy(); scene = null;
      eye = createLook3d({ stage: q('.wb-stage'), views, still, onLay: lay, ...(ctx.now3d ? { now: ctx.now3d } : {}),
        makeScene: (c, o) => (scene = (ctx.makeScene || createScene3d)(c, o)),
        onState(s) { if (!dead && el) for (const [k, v] of Object.entries(s)) el.dataset[k] = v ? '1' : '0'; } });
      const s = seenNow();
      size = s.size; lamp = s.light; Object.assign(views, viewsOf(size));
      eye.build({ root: s.root, room: s.size, view: at, light: lightFor(lamp, at), pose: ceiling() });
      handles?.destroy();
      handles = attachHandles3d({ host: q('.wb-stage'), project: (p) => { const s = scene?.spotOf(p); return s ? [s[0], s[1]] : null; }, unit: RISE, step: { move: STEP, turn: TURN_STEP },
        onPreview(c) {
          const t = thingIn(place, room, sel), n = t && scene.node(sel); if (!n) return null;
          const next = pulled(t, c); Object.assign(n, poseOf(size, next)); eye.draw(); follow(); return { at: midOf(next) };
        },
        onCommit(c) { const t = thingIn(place, room, sel), was = place; if (t) alter(asks(t, c)); if (late || (c.by === 'drag' && place === was)) { late = false; redo(); } },
        onCancel() { late = false; redo(); } });
      // The bar has a button for each of these already. A switch that went through both would have twice as far to go.
      handles.el.setAttribute('data-walk-skip', '');
      eye.show({ view: at, pose: ceiling() });
    }
    /** What a handle asks for: world_handles.js, the same as in the Module Maker. In steps, unless somebody turned that off. */
    const asks = (t, c) => askOf(t, c, { snap: cfg.snap !== false }), midOf = (t) => middleOf(size, t, maker.get(t).size);
    const pulled = (t, c) => { const next = { ...t, ...asks(t, c) }; return keepIn(place, room, next, maker.get(next).size); };
    /** The dashed line round the chosen thing, while a handle moves it: the rest is put right when it is let go. */
    function follow() {
      const b = q('.wb-spots')?.querySelector('[aria-pressed="true"]'), r = b && eye.rectOf(sel); if (!r) return;
      b.style.left = `${r.x.toFixed(1)}px`; b.style.top = `${r.y.toFixed(1)}px`; b.style.width = `${r.w.toFixed(1)}px`; b.style.height = `${r.h.toFixed(1)}px`;
    }
    /** Where they belong now: on the chosen thing, when it is in sight and nothing else is being done with it. */
    function layHandles() {
      const t = sel && !panel && !play && !drag?.on && going == null && eye.on() && eye.rectOf(sel) ? thingIn(place, room, sel) : null;
      const mid = t && scene.spotOf(midOf(t)), stage = q('.wb-stage'), seen = mid && mid[0] >= 0 && mid[1] >= 0 && mid[0] <= stage.clientWidth && mid[1] <= stage.clientHeight;
      handles?.show(seen ? { id: t.id, name: labels().get(t.id), at: midOf(t), can: canOf(t) } : null);
    }
    /** The room as it is now, put into the picture that is there: no new canvas, so nothing flashes. */
    function redo() {
      if (!eye?.on() || !scene) { lay(); return; }
      eye.settle();
      const s = seenNow();
      size = s.size; lamp = s.light; Object.assign(views, viewsOf(size));
      try { scene.replace(s.root, s.size); } catch (err) { console.error('world builder: the room', err); return; }
      eye.put(ceiling()); scene.camera(views[at]);
      eye.show({ view: at, pose: ceiling(), light: lightFor(lamp, at) }); eye.settle();
      playOn();
    }

    // ---- inside: things that move -----------------------------------------------------------------------------------------------------------------
    // FOR always moving: a house with somebody walking about in it is alive. AGAINST, and it wins while somebody is building: a thing that will not stand still
    // is hard to choose, a switch's light would have to follow it, and a small computer would never rest. So it is a button, and nothing is chosen meanwhile.
    /** A thing as find and replace has it. */
    const seenAs = (id) => dressed(place, { row: brickRow(), room: id }).rooms[id].things;
    let roads = { place: null, list: [], things: new Map() };
    /** Everybody who walks a route, and it worked out, once for a house as it is: { r, road, home, t }. */
    function walkers() {
      if (roads.place !== place) {
        roads = { place, things: new Map(), list: [] };
        for (const r of place.routes || []) {
          const home = !r.off && r.who && letterOf(r.who.room), t = home && seenAs(home).find((x) => x.id === r.who.thing);
          if (!t || t.wall || roads.list.some((w) => w.home === home && w.t.id === t.id)) continue;       // nobody is in two places: their first route is the one
          const road = trackOf(place, r, maker, { who: walkerOf(place, r, maker) }); if (road) roads.list.push({ r, road, home, t });
        }
      }
      return roads.list;
    }
    const thingsNow = () => { walkers(); if (!roads.things.has(room)) roads.things.set(room, seenAs(room)); return roads.things.get(room); };
    /** Every movement there is, the site's own too, on their own page, opened at the one this person is doing (`id`). A screen on a wall does not leave what it shows, so there it is an address (page_links.js). */
    let links = false;
    const allMoves = (id) => { const words = 'See every movement'; return `<p>${links ? `<a href="${MOVES_PAGE}${id ? `?id=${encodeURIComponent(id)}` : ''}" target="_blank" rel="noopener" data-walk-skip>${words}</a>` : `${words}: open ${esc(pageAddress(MOVES_PAGE))} on your phone or computer.`}</p>`; };
    const anyMoves = () => place.rooms[room].things.some((t) => t.move) || (place.routes || []).some((r) => r.who && !r.off);
    /** The room, and with things moving, whoever comes into it from another one: out of sight until they do. */
    function seenNow() {
      const s = roomScene(place, room, maker);
      if (play && !play.only) for (const w of walkers()) if (w.home !== room && w.road.steps.some((x) => x.room === room)) s.root.kids.push(Object.assign(maker.get(w.t).node(`way.${w.r.id}`), { show: false, scale: w.t.size }));
      return s;
    }
    const WALKS = /walk/i, WAITS = /idle|stand|breath/i;
    /** A brought-in model in the pose it has now. `walk`: { moving, speed } for one on a route. Its movement, or null when there is none or it is still being read. */
    function posed(t, name, seconds, walk = null) {
      if (!isMine(t.of)) return null;
      const id = mineId(t.of), own = (is) => { const n = (myModels.about(id)?.moves || []).findIndex((x) => is.test(x)); return n < 0 ? '' : `${id}.${n}`; };
      const rest = walk && !walk.moving ? own(WAITS) : '', what = rest || t.move || (walk ? own(WALKS) : ''); if (!what) return null;
      const go = myModels.mover(id, what); if (!go) return null;
      // Feet that keep up with the floor. Between half and twice as fast: past that it looks like a film run wrong, and sliding looks better.
      const rate = walk?.moving && go.pace > 0 ? Math.min(2, Math.max(0.5, walk.speed / (go.pace * t.size))) : 1;
      // One that waits, with no movement for it, stands as its walk begins: how it was made is mostly with both arms out.
      scene.reshape(`${name}.it`, go.parts(walk && !walk.moving && !rest ? 0 : seconds === null ? go.long / 4 : seconds * rate));
      return go;
    }
    function playOff() {
      if (!play) return;
      clearT(play.timer); const { only } = play; play = null;
      const t = only && scene && page === 'in' && thingsNow().find((x) => x.id === only), look = t && isMine(t.of) && myModels.look(mineId(t.of));
      if (look) { scene.reshape(`${only}.it`, look.parts); eye.draw(); }
    }
    /** Everything where it is at this moment, and again soon. */
    function playOn() {
      if (!play) return;
      clearT(play.timer); play.timer = null;
      if (dead || page !== 'in' || !eye?.on() || !scene) { playOff(); return; }
      const from = win.performance.now(), seconds = (now() - play.from) / 1000, walking = play.only ? [] : walkers(); let done = false;
      const along = (w, name) => {
        const n = scene.node(name), at = whereAt(w.road, seconds); if (!n) return;
        n.show = at.room === room; if (!n.show) return;
        const go = posed(w.t, name, seconds, { moving: at.moving, speed: w.r.speed });
        n.at = at.at; n.turn = [0, at.turn - (go?.front || 0), 0];
      };
      for (const t of thingsNow()) {
        if (play.only && play.only !== t.id) continue;
        const w = walking.find((x) => x.home === room && x.t.id === t.id);
        if (w) along(w, t.id); else if (t.move) done = !!posed(t, t.id, play.only && still() ? null : seconds);
      }
      for (const w of walking) if (w.home !== room) along(w, `way.${w.r.id}`);
      eye.draw();
      if (play.only && still() && done) return;       // less motion asked for: one picture of it says which one it is
      // Thirty pictures a second at most, and never busy more than a third of the time: on a small computer it moves in steps, and a press still lands at once.
      play.timer = setT(playOn, Math.max(1000 / 30, (win.performance.now() - from) * 2));
    }
    /** Look another way in the same room. */
    function turn(to) { at = to; bar(); eye.show({ view: at, pose: ceiling(), light: lightFor(lamp, at) }); }

    const labels = () => {
      const seen = new Map(), all = dressed(place, { row: brickRow(), room }).rooms[room].things.map((t) => [t.id, labelOf(t.of, brickRow())]), count = new Map();
      for (const [, l] of all) count.set(l, (count.get(l) || 0) + 1);
      return new Map(all.map(([id, l]) => { if (count.get(l) < 2) return [id, l]; seen.set(l, (seen.get(l) || 0) + 1); return [id, `${l} ${seen.get(l)}`]; }));
    };
    const DIM = 0.25;                // four steps from as bright as it is down to a quarter: few enough to press through
    const OF_ONE = ['shape', 'mat', 'hue', 'light', 'frame', 'view', 'cloth', 'brickas', 'moves'];        // what the bar shows that belongs to the thing or the door that is chosen
    const gateOf = (id) => (id && doorsOf(place, room).find((d) => d.id === id)) || null;
    const doorWord = (d) => (d.to ? `Door to: ${place.rooms[d.to].name}` : d.wall === 'south' ? 'Front door' : 'Door outside');
    /** The buttons over the picture, each on its thing. */
    function lay() {
      if (dead || page !== 'in' || !eye) return;
      if (!handles?.busy()) layHandles();
      const box = q('.wb-spots'), stage = q('.wb-stage'), on = eye.on(), W = stage.clientWidth, H = stage.clientHeight, names = labels();
      const all = [...doorsOf(place, room).map((d) => ({ q: `door:${d.id}`, node: d.id, words: doorWord(d), door: 1 })), ...(play && !play.only ? [] : place.rooms[room].things).map((t) => ({ q: `thing:${t.id}`, node: t.id, words: names.get(t.id), door: 0 }))];
      const list = all.map((t) => ({ t, r: on ? eye.rectOf(t.node) : { x: 0, y: 0, w: 1, h: 1 } })).filter((x) => x.r);
      if (on) list.sort((a, b) => (a.r.x + a.r.w / 2) - (b.r.x + b.r.w / 2) || a.r.y - b.r.y);      // left to right, as a person reads
      const old = new Map([...box.children].map((b) => [b.dataset.act, b]));
      box.toggleAttribute('data-walk-skip', !!(sel || panel));
      list.forEach(({ t, r }, i) => {
        let b = old.get(t.q);
        if (!b) { b = Object.assign(doc.createElement('button'), { type: 'button', className: 'wb-spot' }); b.dataset.act = t.q; b.append(doc.createElement('span')); if (t.door) b.dataset.door = '1'; }
        old.delete(t.q);
        if (b.firstChild.textContent !== t.words) b.firstChild.textContent = t.words;
        if (!t.door) b.setAttribute('aria-pressed', String(t.node === sel));
        if (on) {
          const w = Math.max(SPOT_MIN, r.w), h = Math.max(SPOT_MIN, r.h), x = Math.max(0, Math.min(W - w, r.x + r.w / 2 - w / 2)), y = Math.max(0, Math.min(H - h, r.y + r.h / 2 - h / 2));
          // A small thing in front of a large one is on top of it, and the one that is chosen is on top of all.
          b.style.cssText = `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;z-index:${t.node === sel ? 840 : Math.max(1, 800 - Math.round(Math.sqrt(w * h) / 3))}`;
        } else b.style.cssText = '';
        if (box.children[i] !== b) box.insertBefore(b, box.children[i] || null);
      });
      for (const b of old.values()) b.remove();
      // A name near the edge of the picture moves in, so all of it can be read.
      for (const b of box.children) {
        const s = b.firstChild; if (!on) { s.style.translate = ''; continue; }
        const mid = b.offsetLeft + b.offsetWidth / 2, half = s.offsetWidth / 2 + 4, by = Math.max(half, Math.min(W - half, mid)) - mid;
        s.style.translate = by ? `calc(-50% + ${by.toFixed(1)}px) -50%` : '';
      }
      q('.wb-where').textContent = `${place.rooms[room].name}${on ? `: ${views[at].label.toLowerCase()}` : ''}`;
    }

    // ---- inside: the buttons under it ---------------------------------------------------------------------------------------------------------
    function barHtml() {
      const r = place.rooms[room], t = sel && thingIn(place, room, sel), gate = t ? null : gateOf(sel), one = t || gate, say = `<p role="status">${esc(note)}</p>`;
      if (play && !play.only) return say + row(btn('play', 'Stop', ' is-go'), ...(at !== 'above' ? [btn('look:left', '◀ Look left'), btn('look:right', 'Look right ▶')] : []), btn('above', at === 'above' ? 'Stand up in the room' : 'Look from above'), btn('model', 'Back to the model'));
      const on = !!eye?.on(), look = on ? [btn('above', at === 'above' ? 'Stand up in the room' : 'Look from above')] : [];
      if (panel === 'walls') return say + row(btn('close', '◀ Done', ' is-go'), btn('panel:wallhue', 'Color'), pick('walls', WALL_LOOKS, r.walls)) + UP_CLOSE;
      if (panel === 'floor') return say + row(btn('close', '◀ Done', ' is-go'), btn('panel:floorhue', 'Color'), pick('floor', FLOOR_LOOKS, r.floor)) + UP_CLOSE;
      const tint = (act, hue) => say + row(btn('close', '◀ Done', ' is-go'), btn(`${act}:`, 'Its own color', ` aria-pressed="${!Number.isFinite(hue)}"`), pick(act, HUES, String(hue)));
      if (panel === 'wallhue' || panel === 'floorhue') return tint(panel, r[panel]);
      if (panel === 'hue' && t) return tint('hue', t.hue);
      if (panel === 'light' && t) {
        const b = t.brightness ?? 1;
        return say + row(btn('close', '◀ Done', ' is-go'), btn('light', t.off ? 'Turn it on' : 'Turn it off'), btn('dimmer', 'Dimmer', b <= DIM ? ' disabled' : ''), btn('brighter', 'Brighter', b >= 1 ? ' disabled' : ''),
          btn('lighthue:', 'Its own color', ` aria-pressed="${!Number.isFinite(t.lighthue)}"`), pick('lighthue', HUES, String(t.lighthue)));
      }
      const came = (act, on, words = 'As it came') => btn(`${act}:`, words, ` aria-pressed="${on}"`), shut = btn('close', '◀ Done', ' is-go');
      if (panel === 'mat' && one) return say + row(shut, came('mat', !one.mat, t && isBrick(t.of) ? 'Its own colors' : undefined), pick('mat', THING_LOOKS, one.mat)) + UP_CLOSE;
      if (panel === 'frame' && gate) return say + row(shut, came('frame', !gate.frame), pick('frame', THING_LOOKS, gate.frame)) + UP_CLOSE;
      if (panel === 'shape' && one) return say + row(shut, pick('shape', gate ? DOOR_LOOKS : WINDOW_LOOKS, one.shape || 'square'));
      if (panel === 'brickas' && t) return say + row(shut, pick('brickas', BRICK_LOOKS, t.look));
      if (panel === 'moves' && t) return say + row(shut, came('moveas', !t.move, 'Stand still'), pick('moveas', movesOf(t), t.move)) + (myModels.about(mineId(t.of))?.body ? '<p>You can bring in more: a .bvh file, or a .glb of another person. Their movements will be here too.</p>' : '') + allMoves(t.move);
      if (panel === 'view' && t) return say + row(shut, pick('view', WINDOW_VIEWS, t.view || ''));
      if (panel === 'cloth' && t) return say + row(shut, pick('cloth', [{ id: 'none', label: 'No curtains' }, ...CLOTH_LOOKS], t.cloth || 'linen'));
      if (panel === 'add') return say + row(btn('close', '◀ Back', ' is-go'), btn('bring', 'Bring in your own'), ...(myModels.list().length ? [btn('panel:mine', 'Take one off this device')] : [])) + shelf(brickRow()).map((g) => `<h3>${esc(g.group)}</h3>${row(...g.items.map((i) => btn(`add:${i.of}`, i.label)))}`).join('');
      if (panel === 'mine') return say + '<p>These are the models you brought in. Where one of them stands, there will be a plain box.</p>' + row(btn('panel:add', '◀ Back', ' is-go'), ...myModels.list().map((m) => btn(`offdevice:${m.id}`, offOnce === m.id ? `Press again: ${m.name} is gone for good` : m.name)));
      if (panel === 'list') { const names = labels(); return say + row(btn('close', '◀ Back', ' is-go'), ...r.things.map((x) => btn(`thing:${x.id}`, names.get(x.id))), ...doorsOf(place, room).map((d) => btn(`dress:${d.id}`, `Change the look of: ${doorWord(d)}`))); }
      if (gate) return `<p role="status">${esc(doorWord(gate))}. ${esc(note)}</p>` + row(btn('done', 'Done', ' is-go'), btn('panel:shape', 'Shape'), btn('panel:mat', 'Material'), btn('panel:frame', 'Frame'), btn('undo', 'Undo', gone0()), ...look);
      if (t) {
        const gone = (yes) => (yes ? ' disabled' : '');
        const ruled = place.rules && dressed(place, { row: brickRow(), room }).rooms[room].things.find((x) => x.id === sel) !== t ? 'A find and replace changes how this looks. ' : '';
        return `<p role="status">${esc(labels().get(sel))}. ${ruled}${esc(note)}</p>` + row(btn('done', 'Done', ' is-go'), btn('move:left', '← Left'), btn('move:right', 'Right →'),
          ...(t.wall ? [btn('move:up', 'Up'), btn('move:down', 'Down'), btn('nextwall', 'To the next wall')]
            : [btn('move:away', '↑ Farther'), btn('move:near', '↓ Closer'), btn('spin', 'Turn it'), btn('move:up', 'Raise it'), btn('move:down', 'Lower it', gone(!t.y))]),
          btn('bigger', 'Bigger', gone(nextSize(t.size, 1) === t.size)), btn('smaller', 'Smaller', gone(nextSize(t.size, -1) === t.size)),
          ...(hasLight(t.of) ? [btn('panel:light', 'Light')] : []), ...(canWear(t) ? [btn('panel:mat', 'Material')] : []), ...(canHue(t) ? [btn('panel:hue', 'Color')] : []), ...(t.of === 'window' ? [btn('panel:shape', 'Shape'), btn('panel:view', 'What is outside'), btn('panel:cloth', 'Curtains')] : []), ...(isBrick(t.of) ? [btn('panel:brickas', 'Bricks or smooth')] : []), ...(on && movesOf(t).length ? [btn('panel:moves', 'Movement')] : []),
          btn('take', 'Take it away'), btn('undo', 'Undo', gone(!undo.length)), ...look);
      }
      return say + row(...(on && at !== 'above' ? [btn('look:left', '◀ Look left'), btn('look:right', 'Look right ▶')] : []), ...look, btn('panel:walls', 'Wallpaper'), btn('panel:floor', 'Floor'),
        btn('panel:add', 'Add something'), btn('panel:list', 'Things and doors here'), ...(on && anyMoves() ? [btn('play', 'See them move')] : []), btn('rules', 'Find and replace'), btn('undo', 'Undo', gone0()), btn('model', 'Back to the model'));
    }
    const movesOf = (t) => (isMine(t.of) ? myModels.movesFor(mineId(t.of), () => { if (!dead && page === 'in') bar(); }).map((m) => ({ id: m.id, label: m.from && m.from !== m.name ? `${m.name}, from ${m.from}` : m.name })) : []);
    const gone0 = () => (undo.length ? '' : ' disabled');
    let barWas = '', ruleStep = '';
    function bar() {
      if (page === 'model' || page === 'rules') return;
      const shows = page === 'in' && panel === 'moves' && sel && thingIn(place, room, sel)?.move ? sel : null;       // the one being chosen is seen at once
      if (play?.only && play.only !== shows) playOff();
      if (shows && !play && eye?.on()) { play = { from: now(), only: shows, timer: null }; playOn(); }
      const html = page === 'plan' ? planBar() : barHtml(), box = q('.wb-bar'), mode = `${page}|${panel}|${sel}|${at === 'above'}|${mark?.room}|${mark?.wall}|${!!mark?.door}|${way ? `${way.id}.${way.n != null}` : ''}`;
      if (box.dataset.html === html) return;
      const had = doc.activeElement?.closest?.('[data-act]'), act = had && box.contains(had) ? had.dataset.act : null, lit = light.current(), litAct = lit && box.contains(lit) ? lit.dataset.act : null;
      box.innerHTML = html; box.dataset.html = html;
      const same = (a) => [...box.querySelectorAll('[data-act]')].find((b) => b.dataset.act === a && !b.disabled);
      // A keyboard keeps its place, and in a new set of buttons goes to the first.
      if (act) (same(act) || box.querySelector('button'))?.focus({ preventScroll: true });
      if (mode !== barWas) { box.scrollTop = 0; box.parentElement.querySelector('.wb-spots').toggleAttribute('data-walk-skip', !!(sel || panel || (page === 'plan' && (mark || way)))); light.restart(); }
      else if (litAct && light.current() && !box.contains(light.current())) { const to = light.stops().indexOf(same(litAct)); if (to >= 0) { light.restart(); for (let i = 0; i < to; i++) light.next(); } }
      barWas = mode;
    }
    function draw() {
      if (dead || !el) return;
      watchSky(page === 'in');
      if (page !== 'model' && page !== 'plan') { unbind?.(); unbind = null; watchPlan?.disconnect(); watchPlan = null; }
      if (page !== 'in') { playOff(); handles?.destroy(); handles = null; }
      if (page === 'model' || page === 'rules') {
        const had = doc.activeElement?.closest?.('[data-act]'), act = had && el.contains(had) ? had.dataset.act : null, lit = light.current()?.dataset.act;
        eye?.destroy(); eye = scene = null;
        for (const k of ['plain', 'wait', 'gliding']) delete el.dataset[k];
        const list = page === 'rules' ? '.wb-rules' : '.wb-acts', top = el.querySelector(list)?.scrollTop, step = page === 'rules' ? `${!!ask}|${askTo}` : 'model';
        el.innerHTML = page === 'rules' ? rulesPage() : modelPage(); barWas = '';
        if (top && step === ruleStep && el.querySelector(list)) el.querySelector(list).scrollTop = top;      // a choice made far down the list leaves the list where it was
        ruleStep = step;
        bindLook();
        const all = [...el.querySelectorAll('[data-act]')];
        if (act) (all.find((b) => b.dataset.act === act && !b.disabled) || all[0])?.focus({ preventScroll: true });
        if (lit) { light.restart(); for (let i = Math.max(0, light.stops().findIndex((b) => b.dataset.act === lit)); i > 0; i--) light.next(); }
      } else if (page === 'plan') {
        eye?.destroy(); eye = scene = null; for (const k of ['plain', 'wait', 'gliding']) delete el.dataset[k];
        el.innerHTML = planPage(); barWas = ''; bar(); layPlan(); bindLook();
      } else { el.innerHTML = inPage(); barWas = ''; open(); bar(); lay(); }
    }

    // ---- inside: going through a door -----------------------------------------------------------------------------------------------------------
    function stopGoing() { if (going != null) { clearT(going); going = null; } }
    function enter(id, way) {
      stopGoing();
      const first = page !== 'in', here = el.contains(doc.activeElement);
      page = 'in'; room = id; at = way; sel = mark = null; panel = '';
      if (first) { note = ''; draw(); if (here) el.querySelector('.wb-bar button')?.focus({ preventScroll: true }); return; }
      bar(); redo(); light.restart();
    }
    function leave() { const here = el.contains(doc.activeElement); stopGoing(); page = 'model'; sel = mark = null; panel = ''; note = ''; draw(); if (here) el.querySelector('[data-act]')?.focus({ preventScroll: true }); }
    function through(d) {
      if (going != null) return;
      const on = () => { going = null; if (dead || page !== 'in') return; if (d.to && place.rooms[d.to]) enter(d.to, at === 'above' ? 'above' : d.wall); else leave(); };
      note = '';
      if (still() || !eye.on()) { on(); return; }
      eye.show({ view: at, pose: { ...ceiling(), [`${d.id}.beyond`]: { show: true }, [`${d.id}.leaf`]: { turn: [0, -78, 0] } } });
      going = setT(on, PART_MS + 100);         // the door has finished opening, and it was seen to
    }

    // ---- inside: changing a thing ---------------------------------------------------------------------------------------------------------------
    /** The chosen thing with something about it changed, kept inside the room. */
    function alter(more, say = '') {
      const t = thingIn(place, room, sel); if (!t) return;
      const next = keepIn(place, room, { ...t, ...more }, maker.get({ ...t, ...more }).size);
      if (JSON.stringify(next) === JSON.stringify(t)) { note = 'It is as far as it goes.'; bar(); return; }
      change(changeThing(place, room, sel, next), say); bar(); redo();
    }
    function choose(id) {
      const t = thingIn(place, room, id); if (!t) return;
      sel = id; panel = ''; note = '';
      if (eye.on()) { eye.settle(); if (!eye.rectOf(id)) at = t.wall || 'above'; }       // chosen from the list, and behind you
      bar(); eye.show({ view: at, pose: ceiling(), light: lightFor(lamp, at) });
    }
    /** The chosen door with something about its look changed. It is one door, so the room on the other side sees it too. */
    function dress(more) {
      const d = gateOf(sel); if (!d || Object.entries(more).every(([k, v]) => d[k] === v)) return;
      change(changeDoor(place, sel, more)); bar(); redo();
    }
    /** A window's own choices. The one it has already changes nothing. */
    function reshape(more) {
      const t = thingIn(place, room, sel); if (t?.of !== 'window') return;
      const is = { shape: t.shape || 'square', view: t.view || '', cloth: t.cloth || 'linen' };
      if (Object.entries(more).some(([k, v]) => is[k] !== v)) alter(more);
    }
    const colorRoom = (part, h, key) => { if (String(place.rooms[room][key] ?? '') === (h || '')) return; change(tintRoom(place, room, part, h ? Number(h) : null)); bar(); redo(); };
    /** One step brighter or dimmer, and never quite out: Turn it off does that. It goes on too, or a press would seem to do nothing. */
    const glow = (by) => { const t = thingIn(place, room, sel); if (!t || !hasLight(t.of)) return; const b = Math.min(1, Math.max(DIM, (t.brightness ?? 1) + by)); alter({ brightness: b < 1 ? b : undefined, off: undefined }); };
    /** The wall in front of you. With no picture nobody is looking anywhere, so left and right stay the same in every room. */
    const facing = () => (eye.on() && at !== 'above' ? at : 'north');
    const DO = {
      enter(id) { if (place.rooms[id]) enter(id, 'north'); },
      side() { houseEye.orbit.quarter(); },
      looks() { looks = !looks; if (page === 'model') draw(); else bar(); },
      cut() { cut = !cut; draw(); },
      rules() { stopGoing(); back = page === 'in' ? room : ''; page = 'rules'; ask = null; askTo = ''; sel = mark = null; panel = ''; note = ''; draw(); },
      norules() { const to = back; ask = null; askTo = ''; if (to && place.rooms[to]) enter(to, at); else leave(); },
      newrule() { ask = {}; askTo = ''; note = ''; draw(); },
      norule() { ask = null; askTo = ''; note = ''; draw(); },
      tofind() { askTo = ''; note = ''; draw(); },
      turnto(what) { if (!ask) return; askTo = what; note = ''; draw(); },
      findis(w) { if (!ask) return; const { is, ...rest } = ask; ask = is?.[0] === w ? rest : { ...rest, is: [w] }; note = ''; draw(); },
      findof(w) { if (!ask) return; const { of, ...rest } = ask; ask = of === w ? rest : { ...rest, of: w }; note = ''; draw(); },
      tolook(of) { if (ask) makeRule({ of }); },
      tothing(thing) { if (ask) makeRule({ thing }); },
      flip(id) { const k = place.rules?.find((x) => x.id === id); if (k) { change(changeRule(place, id, { off: !k.off }), k.off ? 'It is on.' : 'It is off, and everything is as it was.'); draw(); } },
      settle(id) { let next = settle(place, id, { row: brickRow() });
        // Another thing in a place may be wider than the one that was there: kept inside the walls, as it was drawn.
        for (const [k, r] of Object.entries(next.rooms)) for (const t of r.things) if (thingIn(place, k, t.id)?.of !== t.of) next = changeThing(next, k, t.id, keepIn(next, k, t, maker.get(t).size));
        change(next, 'Those things are changed now, for good. Undo brings it back.'); draw(); },
      drop(id) { change(removeRule(place, id), 'Taken away. Undo brings it back.'); draw(); },
      model() { leave(); },
      plan() { const here = el.contains(doc.activeElement); planEye.fit(); page = 'plan'; mark = null; way = null; panel = ''; looks = false; note = ''; draw(); if (here) el.querySelector('.wb-bar button')?.focus({ preventScroll: true }); },
      room(id) { if (!place.rooms[id]) return; mark = { room: id }; panel = ''; note = ''; bar(); layPlan(); },
      wall(w) { if (!mark?.room || !WALL[w]) return; mark = { room: mark.room, wall: w }; panel = ''; note = ''; bar(); layPlan(); },
      gate(key) { if (!planOf(place).doors.some((d) => doorKey(d) === key)) return; mark = { door: key }; panel = ''; note = ''; bar(); layPlan(); },
      unmark() { mark = null; panel = ''; note = ''; bar(); layPlan(); },
      ways() { walkOff(); way = { id: null, n: null }; mark = null; panel = ''; note = ''; bar(); layPlan(); },
      noways() { walkOff(); way = null; panel = ''; note = ''; bar(); layPlan(); },
      way(id) { if (way?.id !== id) walkOff(); way = { id, n: null }; panel = ''; note = ''; keepMark(); bar(); layPlan(); },
      newway(shape) {
        const k = place.rooms[room] ? room : Object.keys(place.rooms)[0], [w, , d] = sizeOf(place, k), least = 1.2, n = (place.routes || []).length + 1;      // 60 cm from each wall, where somebody can stand
        const got = addRoute(place, { name: `Route ${n}`, go: shape === 'line' ? 'back' : 'around', points: ontoFloor(place, k, maker, shapePoints(shape, { room: place.rooms[k].id, wide: Math.max(0.5, w - least), deep: Math.max(0.5, d - least) })) });
        if (!got) { note = 'That is as many routes as one house can have.'; bar(); return; }
        way = { id: got.id, n: null }; change(got.place, 'Drag its points where you like, into any room.'); bar(); layPlan();
      },
      noway() { if (!way?.id) return; walkOff(); const id = way.id; way = { id: null, n: null }; change(removeRoute(place, id), 'Taken away. Undo brings it back.'); bar(); layPlan(); },
      waygo(go) { if (!routeNow()) return; change(changeRoute(place, way.id, { go })); bar(); layPlan(); },
      pace(by) { const r = routeNow(); if (!r) return; change(changeRoute(place, way.id, { speed: Math.max(PACE, r.speed + Number(by) * PACE) })); bar(); layPlan(); },
      waywho(id) { if (!routeNow()) return; const [k, thing] = (id || '').split('.'); change(changeRoute(place, way.id, { who: id ? { room: k, thing } : null })); panel = ''; bar(); layPlan(); },
      walk() { if (walks) { walkOff(); bar(); layPlan(); return; } if (!track()) return; walks = { from: now(), timer: null }; bar(); walkOn(); },
      pt(n) { if (!routeNow()?.points[Number(n)]) return; way = { ...way, n: Number(n) }; panel = ''; note = ''; bar(); layPlan(); },
      nudge(to) {
        const r = routeNow(), p = r?.points[way.n], plan = planOf(place), from = p && onPlan(plan, p); if (!from) return;
        const [dx, dz] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[to], by = STEP / place.cell;
        // A wall is a cell thick: past it is the next room, if there is one.
        for (let k = 1; k * by <= 1 + by; k++) { const next = offPlan(plan, [from[0] + dx * by * k, from[1] + dz * by * k]); if (next) { change(changePoint(place, r.id, way.n, next)); bar(); layPlan(); return; } }
        no('There is no floor that way.');
      },
      ptwait(by) { const p = routeNow()?.points[way.n]; if (!p) return; change(changePoint(place, way.id, way.n, { wait: Math.max(0, (p.wait || 0) + Number(by)) })); bar(); layPlan(); },
      ptface() { const p = routeNow()?.points[way.n]; if (!p) return; const face = Number.isFinite(p.face) ? (p.face + TURN_STEP) % 360 : 0; change(changePoint(place, way.id, way.n, { face }), `Looking ${{ 0: 'to the front', 90: 'to the right', 180: 'to the back', 270: 'to the left' }[face] || 'to a corner'}.`); bar(); layPlan(); },
      ptnoface() { if (routeNow()?.points[way.n]) { change(changePoint(place, way.id, way.n, { face: undefined })); bar(); layPlan(); } },
      newpt() {
        const r = routeNow(); if (!r) return;
        // Halfway to the next one, when that is in the same room; or a step to the side of the one before.
        const n = way.n ?? r.points.length - 1, a = r.points[n], b = r.points[(n + 1) % r.points.length], mid = b.room === a.room && b !== a ? { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 } : { x: a.x + STEP, z: a.z + STEP };
        const next = addPoint(place, r.id, n, { room: a.room, ...mid });
        if (next === place) { no('That is as many points as one route can have.'); return; }
        way = { ...way, n: n + 1 }; change(next, 'There is a new point. Move it where you like.'); bar(); layPlan();
      },
      nopt() { const n = way?.n; if (n == null || !routeNow()) return; way = { ...way, n: null }; change(dropPoint(place, way.id, n), 'Taken away. Undo brings it back.'); bar(); layPlan(); },
      shift(by) {
        if (!mark?.wall) return;
        const got = pushWall(place, planOf(place), mark.room, mark.wall, Number(by));
        if (got.by) build(got.plan); else no(Number(by) > 0 ? 'It cannot go out any farther.' : 'It cannot go in any farther: a room needs space to stand in.');
      },
      newdoor() {
        if (!mark?.wall) return;
        const got = addDoor(place, planOf(place), mark.room, mark.wall, null, boxOf);
        if (got) build(got.plan, 'There is a door. Slide it where you like.', { door: got.door }); else no('There is no place for a door in that wall.');
      },
      newroom() {
        if (!mark?.wall) return;
        const got = addRoom(place, planOf(place), mark.room, mark.wall, boxOf);
        if (got && build(got.plan, '', { room: got.id })) { note = `There is a new room, called ${nameOf(got.id)}.`; bar(); } else if (!got) no('There is no space for a room there.');
      },
      slide(by) { const got = mark?.door && slideDoor(planOf(place), mark.door, Number(by), { press: true }); if (got) build(got.plan, '', { door: got.door }); else no('It is as far as it goes.'); },
      nodoor() { if (mark?.door) build(dropDoor(planOf(place), mark.door), 'Taken away. Undo brings it back.', { fewer: true }); },
      noroom() { const plan = mark?.room && dropRoom(planOf(place), mark.room); if (plan) build(plan, `${nameOf(mark.room)} is gone, with what was in it. Undo brings it back.`, { fewer: true }); },
      named(n) { if (!mark?.room || !ROOM_NAMES.includes(n)) return; if (n !== nameOf(mark.room)) change(nameRoom(place, mark.room, n)); panel = ''; bar(); layPlan(); },
      copy() {
        const b = { ...modelOf(place, { cut: false }), updated: Math.round(now()) };
        try { if (!bricks) throw new Error('no shared row'); bricks.set({ [BUILD_PREFIX + b.id]: b }); note = `Done. “${b.name}” is with your models in the Brick Builder. Changing one does not change the other.`; }
        catch (err) { console.error('world builder: copy', err); note = 'That could not be saved.'; }
        draw();
      },
      fresh() {
        if (sure <= now()) { sure = now() + SURE_MS; draw(); return; }
        sure = 0; change(starterHouse(houseId(now())), 'This is the starter house again. Undo brings yours back.'); draw();
      },
      undo() {
        const was = undo.pop(); if (!was) return;
        // What is put in after this gets a number of its own, not the one of what was just undone.
        place = { ...was.place, last: Math.max(lastOf(place), lastOf(was.place)) }; note = 'Undone.'; save();
        if (page === 'model' || page === 'rules') { draw(); return; }
        if (page === 'plan') { keepMark(); bar(); layPlan(); return; }
        if (!place.rooms[room]) { leave(); return; }
        if (was.room !== room && place.rooms[was.room]) { room = was.room; sel = null; panel = ''; }
        if (sel && !thingIn(place, room, sel) && !gateOf(sel)) { sel = null; if (OF_ONE.includes(panel)) panel = ''; }
        bar(); redo();
      },
      look(way) {
        const o = lookEye(); if (o) { const said = o.go(way); if (!said) return; note = said; if (page === 'plan') bar(); else q('[role=status]').textContent = said; return; }
        note = ''; turn(views[at][way] || 'north'); },
      above() { note = ''; turn(at === 'above' ? 'north' : 'above'); },
      panel(p) { panel = p; note = ''; bar(); lay(); layPlan(); },
      close() { panel = ''; note = ''; bar(); lay(); layPlan(); },
      done() { sel = null; panel = ''; note = ''; bar(); lay(); },
      door(id) { const d = doorsOf(place, room).find((x) => x.id === id); if (d) { sel = null; panel = ''; bar(); through(d); } },
      thing: choose,
      walls(m) { change(paintRoom(place, room, 'walls', m)); bar(); redo(); },
      floor(m) { change(paintRoom(place, room, 'floor', m)); bar(); redo(); },
      mat(m) { if (gateOf(sel)) dress({ mat: m || '' }); else if (thingIn(place, room, sel)?.mat !== (m || '')) alter({ mat: m || '', hue: undefined }); },          // a new material comes in its own color
      hue(h) { const t = thingIn(place, room, sel); if (t && String(t.hue ?? '') !== (h || '')) alter({ hue: h ? Number(h) : undefined }); },
      wallhue(h) { colorRoom('walls', h, 'wallhue'); },
      floorhue(h) { colorRoom('floor', h, 'floorhue'); },
      lighthue(h) { const t = thingIn(place, room, sel); if (t && hasLight(t.of) && String(t.lighthue ?? '') !== (h || '')) alter({ lighthue: h ? Number(h) : undefined, off: undefined }); },
      dimmer() { glow(-DIM); },
      brighter() { glow(DIM); },
      light() { const t = thingIn(place, room, sel); if (t && hasLight(t.of)) alter({ off: t.off ? undefined : true }, t.off ? 'It is on.' : 'It is off.'); },
      frame(m) { dress({ frame: m || '' }); },
      shape(s) { if (gateOf(sel)) dress({ shape: s }); else reshape({ shape: s }); },
      view(v) { reshape({ view: v || '' }); },
      cloth(c) { reshape({ cloth: c }); },
      dress(id) { const d = gateOf(id); if (!d) return; sel = id; panel = ''; note = ''; if (at !== 'above') at = d.wall; bar(); eye.show({ view: at, pose: ceiling(), light: lightFor(lamp, at) }); lay(); },
      doorlook() {
        const plan = planOf(place), d = mark?.door && plan.doors.find((x) => doorKey(x) === mark.door); if (!d) return;
        const id = joins(plan, d)[0], gate = doorsOf(place, id).find((x) => x.key === mark.door);
        enter(id, gate.wall); DO.dress(gate.id);
      },
      /** A file from the person's own computer. It stays there: models_kept.js. */
      bring() {
        picker = doc.createElement('input'); picker.type = 'file'; picker.multiple = true; picker.accept = '.glb,.gltf,.bin,.vrm,.obj,.mtl,.stl,.bvh,image/*';
        const mine = picker; mine.addEventListener('change', () => brought([...mine.files])); mine.click();
      },
      async offdevice(id) {
        const m = myModels.about(id); if (!m) return;
        if (offOnce !== id) { offOnce = id; bar(); return; }
        offOnce = ''; note = (await myModels.remove(id)) ? `${m.name} is off this device.` : 'That could not be done.';
        if (dead) return; if (!myModels.list().length) panel = 'add'; bar(); redo();
      },
      add(of) {
        const wall = forWall(of, brickRow()), on = facing(), r = addThing(place, room, of, wall ? { wall: on, y: wall.up } : { turn: (WALL[on].turn + 360) % 360 });
        if (!r) { note = `A room holds ${THINGS_MAX} things, and this one is full.`; bar(); return; }
        const asked = thingIn(r.place, room, r.id), t = openSpot(r.place, room, asked, (x) => maker.get(x).size);
        change(changeThing(r.place, room, r.id, keepIn(r.place, room, t, maker.get(t).size)), wall ? (t === asked ? "There is no free spot on this wall, so it's in the middle. Move it where you want it." : 'It is on the wall. Move it where you like.') : 'It is in the room. Move it where you like.');
        sel = r.id; panel = ''; bar(); redo();
      },
      move(way) {
        const t = thingIn(place, room, sel); if (!t) return;
        const up = { up: RISE, down: -RISE }[way];
        if (up) { alter({ y: t.y + up }); return; }
        if (t.wall) { alter({ along: t.along + (way === 'right' ? STEP : -STEP) }); return; }
        const w = waysIn(facing()), [x, z] = way === 'left' || way === 'right' ? w.right : w.away, k = way === 'right' || way === 'away' ? STEP : -STEP;
        alter({ x: t.x + x * k, z: t.z + z * k });
      },
      spin() { const t = thingIn(place, room, sel); if (t && !t.wall) alter({ turn: nextTurn(t.turn) }); },
      nextwall() {
        const t = thingIn(place, room, sel); if (!t?.wall) return;
        const wall = WALLS[(WALLS.indexOf(t.wall) + 1) % 4];
        if (at !== 'above') at = wall;
        alter({ wall, along: 0 });
      },
      bigger() { const t = thingIn(place, room, sel); if (t) alter({ size: nextSize(t.size, 1) }); },
      smaller() { const t = thingIn(place, room, sel); if (t) alter({ size: nextSize(t.size, -1) }); },
      moveas(m) { const t = thingIn(place, room, sel); if (t && isMine(t.of) && (t.move || '') !== (m || '')) alter({ move: m || undefined }); },
      play() { if (play && !play.only) { playOff(); bar(); redo(); return; } if (!eye?.on()) return; playOff(); sel = null; panel = ''; note = ''; play = { from: now(), only: null, timer: null }; bar(); redo(); },
      brickas(l) { const t = thingIn(place, room, sel); if (t && t.look !== (l || '')) alter({ look: l || '' }); },
      take() { if (!thingIn(place, room, sel)) return; change(removeThing(place, room, sel), 'Taken away. Undo brings it back.'); sel = null; panel = ''; bar(); redo(); },
    };
    async function brought(files) {
      if (!files.length || page !== 'in') return;
      const here = room, [w, h, d] = sizeOf(place, room); note = 'Reading it.'; bar();
      const { added, notes } = await myModels.add(files, { most: [w / 2, h, d / 2] });       // half the room at most each way: there is still a way past it
      if (dead) return;
      if (page !== 'in' || room !== here) { note = notes.join(' '); if (page === 'in') bar(); return; }
      const seen = added.filter((m) => !m.only); for (const m of seen) DO.add(mineOf(m.id));
      note = [seen.length ? 'It is in the room, and stays on this device.' : '', added.length > seen.length ? 'The movements are ready, and stay on this device. Choose a person you brought in, then Movement.' : '', ...notes].filter(Boolean).join(' '); bar();
    }
    function onClick(e) {
      const b = e.target.closest?.('[data-act]');
      if (!b || !el.contains(b) || b.disabled) return;
      if (dragged) { dragged = false; if (b.classList.contains('wb-spot')) return; }
      const cutAt = b.dataset.act.indexOf(':'), word = cutAt < 0 ? b.dataset.act : b.dataset.act.slice(0, cutAt), arg = cutAt < 0 ? undefined : b.dataset.act.slice(cutAt + 1);
      if (!Object.hasOwn(DO, word) || (going != null && word !== 'model')) return;
      if (word !== 'fresh') sure = 0;
      if (word !== 'offdevice') offOnce = '';
      DO[word](arg);
    }
    // A key held down on a button is one press; the ones that move a thing may repeat.
    const onKey = (e) => { if (e.repeat && (e.key === 'Enter' || e.key === ' ') && !/^(move|shift|slide|nudge):/.test(e.target.closest?.('[data-act]')?.dataset.act || 'move:')) e.preventDefault(); const o = !drag && lookEye(), to = o && o.keyWay(e); if (to) { e.preventDefault(); e.stopPropagation(); DO.look(to); } };

    // ---- dragging: the thing's own foot follows the finger, so holding it by the top is the same ---------------------------------------------------
    function onDown(e) {
      dragged = false;
      if (page === 'plan') {                // a wall or a door on the plan
        const b = e.target.closest?.('.wb-spot[data-wall],.wb-spot[data-door],.wb-spot[data-point]'); if (!b || e.button) return;
        const [kind, arg] = b.dataset.act.split(':'), plan = planOf(place);
        if (kind === 'pt') { const { points } = routeNow(); drag = { plan, pt: true, n: Number(arg), points, start: onPlan(plan, points[Number(arg)]), by: e.pointerId, from: [e.clientX, e.clientY], cell: q('.wb-sheet').clientWidth / frame.w, on: false, next: null }; return; }
        const door = kind === 'gate' && plan.doors.find((d) => doorKey(d) === arg);
        drag = { plan, kind, arg, door, by: e.pointerId, from: [e.clientX, e.clientY], cell: q('.wb-sheet').clientWidth / frame.w, on: false, next: null };
        return;
      }
      const b = e.target.closest?.('.wb-spot[data-act^="thing:"]');
      if (!b || !eye?.on() || e.button || going != null) return;
      eye.settle();
      const id = b.dataset.act.slice(6), t = thingIn(place, room, id), foot = t && scene.spotOf(poseOf(size, t).at);
      if (foot) drag = { id, by: e.pointerId, from: [e.clientX, e.clientY], foot, t, on: false };
    }
    function onMove(e) {
      if (!drag || e.pointerId !== drag.by) return;
      const dx = e.clientX - drag.from[0], dy = e.clientY - drag.from[1];
      if (!drag.on) {
        if (Math.hypot(dx, dy) < DRAG_FROM) return;
        drag.on = true;
        if (drag.pt) { walkOff(); panel = ''; way = { ...way, n: drag.n }; try { q('.wb-stage').setPointerCapture(e.pointerId); } catch { /* as below */ } } else if (drag.plan) { mark = drag.door ? { door: drag.arg } : { room: mark.room, wall: drag.arg }; try { q('.wb-stage').setPointerCapture(e.pointerId); } catch { /* as below */ } }
      }
      if (drag.pt) {
        const next = offPlan(drag.plan, [drag.start[0] + dx / drag.cell, drag.start[1] + dy / drag.cell]);
        if (next) { drag.next = next; drag.points = drag.points.map((p, i) => (i === drag.n ? { ...p, ...next } : p)); layPlan(); }       // over a wall it waits at the last floor it was on
        return;
      }
      if (drag.plan) {
        const { plan, door, arg, cell } = drag, w = WALL[arg], far = Math.round((door ? (door.along === 'x' ? dx : dy) : dx * w.dx + dy * w.dz) / cell);
        if (far === drag.far) return;
        drag.far = far;
        const got = door ? slideDoor(plan, arg, far) : pushWall(place, plan, mark.room, arg, far);
        drag.next = got && (door || got.by) ? got : null;
        if (door) mark = { door: doorKey(drag.next?.door || door) };
        layPlan(drag.next?.plan || plan);
        return;
      }
      if (!drag.held) {
        drag.held = true; sel = drag.id; panel = ''; note = '';       // its buttons come when it is let go: a new bar makes the picture another size under the finger
        try { q('.wb-stage').setPointerCapture(e.pointerId); } catch { /* it still follows while over the picture */ }
      }
      const { t } = drag, stage = q('.wb-stage'), wall = t.wall && WALL[t.wall];
      const p = pointAt(views[at], stage.clientWidth, stage.clientHeight, drag.foot[0] + dx, drag.foot[1] + dy, ...(wall ? (wall.dx ? [0, (wall.dx * size[0]) / 2] : [2, (wall.dz * size[2]) / 2]) : [1, t.y]));
      if (!p) return;
      const next = keepIn(place, room, { ...t, ...(wall ? { along: -wall.dz * p[0] + wall.dx * p[2], y: p[1] } : { x: p[0], z: p[2] }) }, maker.get(t).size), n = scene.node(t.id);
      drag.next = next;
      if (n) { n.at = poseOf(size, next).at; eye.draw(); lay(); }
    }
    function onUp(e) {
      if (!drag || e.pointerId !== drag.by) return;
      const d = drag; drag = null;
      if (late) win.setTimeout(again3d, 0);         // a picture came while the finger was down
      if (!d.on) return;
      dragged = e.type === 'pointerup';           // the click that comes with letting go is not a press
      win.setTimeout(() => { dragged = false; }, 0);
      if (d.pt) { if (d.next && e.type === 'pointerup') change(changePoint(place, way.id, d.n, d.next)); bar(); layPlan(); return; }
      if (d.plan) {
        if (d.door) mark = { door: d.arg };
        if (d.next && e.type === 'pointerup') build(d.next.plan, '', d.door ? { door: d.next.door } : null); else { note = ''; bar(); layPlan(); }
        return;
      }
      if (d.next && e.type === 'pointerup') change(changeThing(place, room, d.id, d.next));
      bar(); redo();
    }
    const apply = (s = {}) => { cfg = { ...DEFAULTS }; for (const k of Object.keys(DEFAULTS)) if (s?.[k] !== undefined) cfg[k] = s[k]; };

    return {
      init() {
        if (!doc.getElementById(STYLE_ID)) doc.head.append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS }));
        const row = (k) => { try { return ctx.makeState?.(k) || null; } catch { return null; } };
        shared = row(TYPE); bricks = row(SHARED_KEY);
        mount.innerHTML = `<div class="wb" aria-label="${TITLE}"></div>`;
        el = mount.firstElementChild;
        el.addEventListener('click', onClick); el.addEventListener('keydown', onKey);
        el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove);
        el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp);
        apply(state?.get?.());
        light = createWalkLight(el, { settings: () => cfg, ctx, flash: () => flashLimit(ctx), setTimer: setT, clearTimer: clearT });
        offLight = bindWalk(bus, TYPE, light);
        load(); draw();
        linksOpenHere({ isScreen: ctx.isScreen === true }).then((yes) => { links = yes; if (!dead && page === 'in' && panel === 'moves') bar(); });
        myModels.load().then((all) => { if (!dead && all.length && page === 'in') bar(); });
        const told = bus?.subscribe?.('weather/now', (p) => { if (!p || typeof p !== 'object') return; reading = { ...p, at: Number.isFinite(p.at) ? p.at : now() }; if (page === 'in') lookOut(); });
        if (typeof told === 'function') offs.push(told);
        const aloud = bus?.subscribe?.(LOOK_TOPIC, (p) => { if (!dead && lookEye() && !newer() && el.getClientRects().length) DO.look(p?.way); }); if (typeof aloud === 'function') offs.push(aloud);
        try { bus?.publish?.('weather/ask', {}); } catch { /* no Weather panel here: the time of day is enough */ }
        const sub = (h, fn) => { const off = h?.subscribe?.(fn); if (typeof off === 'function') offs.push(off); };
        // Changed on another device: shown when nobody is inside. Inside, what this person is doing wins.
        const again = () => { if (dead || page !== 'model') return; if ((Number(read(shared || state).home?.updated) || 0) > updated) { load(); undo = []; draw(); } };
        sub(state, (s) => { apply(s); again(); });
        if (shared && shared !== state) sub(shared, again);
        const off = bus?.subscribe?.(`${TYPE}/back`, () => { if (page === 'model') return; if (page === 'rules') { if (askTo) DO.tofind(); else if (ask) DO.norule(); else DO.norules(); return; } if (play && !play.only) DO.play(); else if (panel) DO.close(); else if (page === 'plan' && way) { if (way.n != null) DO.way(way.id); else if (way.id) DO.ways(); else DO.noways(); } else if (page === 'plan' && mark) { if (mark.wall) DO.room(mark.room); else DO.unmark(); } else if (sel) DO.done(); else leave(); });
        if (typeof off === 'function') offs.push(off);
      },
      onResize() {},                  // look_around3d.js watches its own size
      onHide() { stopGoing(); walkOff(); watchSky(false); drag = null; light?.sleep(); const was = play; if (was) clearT(was.timer); play = null; if (page === 'in') redo(); else layPlan(); play = was; },
      onShow() { if (page === 'in') { watchSky(true); if (play) redo(); } },
      destroy() {
        if (play) clearT(play.timer); play = null;
        dead = true; stopGoing(); walkOff(); watchSky(false);
        unbind?.(); watchPlan?.disconnect(); offLight(); light?.destroy(); handles?.destroy(); eye?.destroy(); eye = scene = null;
        for (const off of offs) { try { off(); } catch { /* gone */ } }
        try { shared?.flush?.(); } catch { /* gone */ }
        mount.innerHTML = '';
      },
      __probe: () => ({ page, room, at, sel, mark, way, walks: !!walks, play, panel, note, place, undo: undo.length, going: going != null, picker, brought, cut, side: Math.floor(houseEye.orbit.state().turn / 90) % 4, looks: lookEye()?.state() || null, frame, sky, on3d: !!eye?.on(), scene, views, size }),
    };
  },
);
