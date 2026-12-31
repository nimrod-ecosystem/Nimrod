// maker_view.js — THE MODULE MAKER'S PICTURE: Build, where a thing is picked and slid along a grid, and Play, where somebody walks round in it (row 2.878).
//
// Mike, 2026-12-27: "the game view versus building view with a grid". ONE PICTURE FOR BOTH, in one place: a browser keeps only so many 3D pictures, and a
// small computer draws one well and two badly (a guess about a Pi; nobody has measured it).
//
// Checked first: orbit3d.js turns and zooms the view with Tinkercad's hands, scene3d.js draws, world_room3d.js makes the room. New here: a grid, the near
// walls taken away, and somebody to be.
//
//   A WALL BETWEEN THE EYE AND THE ROOM IS NOT DRAWN, nor what hangs on it. FOR see-through walls: you would know they are there. AGAINST: everything behind
//   one goes gray, and the floor shows where the wall is anyway.
import { createScene3d, node, part, box, ball, lathe } from './scene3d.js';
import { createOrbit, eyeFrom } from './orbit3d.js';
import { roomScene, poseOf, pointAt } from './world_room3d.js';
import { attachHandles3d } from './handles3d.js';
import { PRESS, middleOf, canOf, isSmall, askOf } from './world_handles.js';
import { WALL, WALLS, TURN_STEP, doorsOf, sizeOf, keepIn, reach, thingIn, changeThing } from './world_place.js';
import { isButton, labelOf, paperOf, bodyOf } from './world_things.js';
import { stand } from './cast_body.js';
import { workOut, whereIs } from './maker_people.js';
import { frameOf } from './cast_paper.js';
import { createWalker, WALK } from './walker.js';
import { locks } from './maker_puzzles.js';

export const GRID_M = 0.5;           // one square: the house's own cell, so a wall is always on a line
const FLAT = 0.05;                   // lower than this is a rug: walked over (world_place.js openSpot)
const REACH_M = 1.3;                 // how near somebody has to be to press a thing: an arm and a step
const BACK_M = 4.2, HIGH = 28;       // how far behind and how steeply the eye follows. A guess, to be tried
const DRAG_FROM = 8, SPOT_MIN = 40;  // px, as the World Builder

/** What stops somebody in a room: a box for each thing on the floor. `boxOf(t)` its size at 1. Pure. */
export function solidsOf(place, room, now, boxOf) {
  const out = [];
  for (const was of place.rooms[room].things) {
    const live = now[was.id] || {}, t = { ...was, ...Object.fromEntries(['x', 'z', 'y', 'turn', 'size'].filter((k) => Number.isFinite(live[k])).map((k) => [k, live[k]])) };
    if (t.wall || live.shown === false) continue;
    const b = boxOf(t);
    if (b[1] * t.size < FLAT) continue;
    const kept = keepIn(place, room, t, b), [rx, rz] = reach(kept, b);
    out.push({ id: t.id, x: kept.x, z: kept.z, y: kept.y, w: rx * 2, d: rz * 2, h: b[1] * kept.size });
  }
  return out;
}
/** Which walls are between an eye that way and the room. `turn` as orbit3d.js has it: 0 looks from the front. Pure. */
export function nearWalls(turn, tilt) {
  if (tilt > 80) return [];                           // from straight above, no wall is in the way
  const a = (turn * Math.PI) / 180, ex = Math.sin(a), ez = Math.cos(a);
  return WALLS.filter((w) => WALL[w].dx * ex + WALL[w].dz * ez > 0.15);
}
/** The door somebody just walked into, if there is one there. `bumped` is walker.js's. Pure. */
export function doorAt(place, room, size, at, bumped) {
  if (!WALLS.includes(bumped)) return null;
  const { dx, dz } = WALL[bumped], along = -dz * at[0] + dx * at[2];
  return doorsOf(place, room).find((d) => d.wall === bumped && Math.abs(along - d.along) < d.wide / 2 && at[1] < 0.3) || null;
}
/** Just inside a door, facing in: { at, turn }. */
export function inside(size, d) {
  const { dx, dz } = WALL[d.wall], off = WALK.radius + 0.12;
  return { at: [dx * (size[0] / 2 - off) - dz * d.along, 0, dz * (size[2] / 2 - off) + dx * d.along], turn: (Math.atan2(-dx, -dz) * 180) / Math.PI };
}

/** Somebody to be: 1.3 metres, made of a few round shapes, with legs and arms that can swing. */
function somebody() {
  const limb = (name, x, y, long, thick, mat) => node(name, { at: [x, y, 0], parts: [part(box(thick, long, thick, thick * 0.35), mat, [0, -long / 2, 0])] });
  return node('who', { noRect: true, kids: [
    node('who.body', { parts: [part(lathe([[0, 0.42], [0.15, 0.42], [0.18, 0.6], [0.15, 0.86], [0.07, 0.92], [0, 0.92]], 24), 'blue'), part(ball(0.17, 24), 'cream', [0, 1.09, 0]),
      part(ball(0.176, 24, 0.75), 'walnut', [0, 1.15, -0.02]), part(ball(0.022, 10), 'black', [-0.06, 1.08, 0.158]), part(ball(0.022, 10), 'black', [0.06, 1.08, 0.158])] }),
    limb('who.left', -0.08, 0.46, 0.46, 0.11, 'walnut'), limb('who.right', 0.08, 0.46, 0.46, 0.11, 'walnut'),
    limb('who.arm1', -0.2, 0.84, 0.34, 0.08, 'blue'), limb('who.arm2', 0.2, 0.84, 0.34, 0.08, 'blue')] });
}
/** The room's scene with its walls apart, a grid, and somebody in it. */
export function stageOf(place, room, maker, { now = {}, playing = false } = {}) {
  const made = roomScene(place, room, maker, { now }), [w, , d] = made.size, kids = made.root.kids;
  const shell = kids.find((k) => k.name === 'shell'), all = shell.parts;
  shell.parts = all.slice(0, 1);                       // the floor; then three to a wall, in props3d.js roomShell's own order
  ['north', 'south', 'east', 'west'].forEach((k, i) => kids.push(node(`wall.${k}`, { parts: all.slice(1 + i * 3, 4 + i * 3), noRect: true })));
  kids.find((k) => k.name === 'ceiling').show = false;
  if (playing) kids.push(somebody());
  else {
    const lines = [], thin = 0.012;
    for (let x = -w / 2; x <= w / 2 + 0.001; x += GRID_M) lines.push(part(box(thin, 0.004, d, 0), 'white', [x, 0.004, 0]));
    for (let z = -d / 2; z <= d / 2 + 0.001; z += GRID_M) lines.push(part(box(w, 0.004, thin, 0), 'white', [0, 0.004, z]));
    kids.push(node('grid', { parts: lines, noRect: true, noShadow: true }));
  }
  return made;
}

/**
 * The picture in `el`. `project` is maker_project.js's; `maker` world_things.js's. `still()`: nothing should glide or swing.
 * `row()` the person's own brick models, for names. `snap()`: a turn and a size go by steps when they are dragged. Gives { ways, go(way), press, jump, hold(way, on), refresh, on, destroy }.
 */
export function mountMakerView(el, { project, maker, row = () => null, still = () => false, snap = () => true, raf = (f) => requestAnimationFrame(f), dropRaf = (h) => cancelAnimationFrame(h), pads = () => navigator.getGamepads?.() || [], makeScene = createScene3d, onSay = () => {}, onAsk = () => {} } = {}) {

  el.innerHTML = '<canvas aria-hidden="true"></canvas><div class="mk-spots"></div>';
  const canvas = el.querySelector('canvas'), spots = el.querySelector('.mk-spots');
  let size = [1, 1, 1], scene = null, light = null, dead = false, frame = null, last = 0, drag = null, stale = false, swing = 0, walker = null, padJump = false, padUse = false, opened = new Map(), wantRoom = false, resting = false;
  let handles = null, late = false;               // the arrows and knobs on the picked thing (Build only); `late`: something changed while one was held
  const held = new Set(), nudges = [];
  // The people (cast_paper.js) in the picture: { name, it: the drawing's node, thing, p: what the line has for them, or none, show: what the room had them as, at }.
  const stands = (f, how, get) => stand((j) => get(`${f.name}.it.${j}`), paperOf(f.thing.of), how);
  let figures = [], troupe = { place: null }, stood = new Map();
  /** What the line has for whom, worked out once for a place and a line. */
  const people = () => {
    const { place: pl, line } = project.get();
    if (troupe.place !== pl || troupe.line !== line) troupe = { place: pl, line, all: workOut(pl, line, maker) };
    return troupe.all;
  };
  const walkOff = () => new Set([...people().values()].filter((p) => p.walks.length && here() === p.home.room).map((p) => p.thing.id));       // nobody who walks is in the way of whoever plays
  /** Where somebody on the line is now, or null for one who is where the place has them. `t` a thing of the shown room. */
  const whereNow = (t) => { const s = project.second?.() ?? null, p = s !== null && people().get(keyOf(t.id)); return p ? whereIs(p, s, { held: project.pace().held || still() }) : null; };
  /** Those of a room just made, and whoever comes into it from another: out of sight until they do. */
  function gather(made) {
    const kids = made.root.kids, r = room(), inIt = (name, thing, p) => { const k = kids.find((q) => q.name === name), it = k && find(k, `${name}.it`); if (it) figures.push({ name, id: `${r}/${name}`, it, thing, p, show: k.show !== false, at: [...k.at] }); };
    figures = [];
    for (const p of people().values()) if (p.home.room !== r && p.walks.some((w) => w.track?.steps.some((x) => x.room === r))) { const n = maker.get(p.thing).node(`way.${p.who}`); kids.push(Object.assign(n, { scale: p.thing.size, show: false })); inIt(`way.${p.who}`, p.thing, p); }
    for (const t of place().rooms[r].things) if (paperOf(t.of)) inIt(t.id, t, people().get(`${place().id}.${place().rooms[r].id}.${t.id}`) || null);
  }
  const find = (n, name) => (n.name === name ? n : (n.kids || []).reduce((got, k) => got || find(k, name), null));
  /** Everybody where they are at this moment, turned to whoever looks. `fresh`: the room was just made, and is not drawn yet. True when somebody moved, or stands another way. */
  function act(fresh = false) {
    if (!figures.length || !scene && !fresh) return false;
    const s = project.second?.() ?? null, held = project.pace().held || still(), turn = facing().turn, line = project.get().line; let any = false;
    for (const f of figures) {
      const w = f.p && s !== null ? whereIs(f.p, s, { held }) : null, how = w?.how || {}, key = JSON.stringify(how), paper = paperOf(f.thing.of), body = bodyOf(f.thing);
      // The next half second's drawings are begun now: making one takes longer than a step does.
      if (w && !body && project.playing() && !held) for (const ahead of [0.1, 0.2, 0.3, 0.4, 0.5]) if (s + ahead <= line.long) frameOf(paper, whereIs(f.p, s + ahead).how);
      // A drawing that is not made yet is waited for: until then they stand as they did. Building, the room is drawn again when it comes.
      if (body) { if (fresh) stands(f, how, (n) => find(f.it, n)); else if (key !== stood.get(f.id)) { stands(f, how, (n) => scene.node(n)); any = true; } stood.set(f.id, key); }
      else if (key !== stood.get(f.id) && (frameOf(paper, how) || !project.playing() || !stood.has(f.id))) { stood.set(f.id, key); if (!fresh) { for (const q of f.it.pictures) q.how = how; scene.repaint(`${f.name}.it`); any = true; } }
      if (fresh && !body) for (const q of f.it.pictures) q.how = JSON.parse(stood.get(f.id));
      const n = fresh ? null : scene.node(f.name); if (!n) continue;
      const show = w ? (f.show || f.name.startsWith('way.')) && w.room === room() : f.show, at = w ? [w.at[0], w.at[1], w.at[2]] : f.at;
      const way = body ? w?.turn ?? f.thing.turn : turn;        // paper turns to whoever looks. A body looks where it goes
      if (n.show !== show || n.at.some((v, i) => v !== at[i]) || (body && n.turn[1] !== way)) any = true;
      n.show = show; n.at = at; n.turn = [0, way, 0];
    }
    return any;
  }
  // The line of time may say where it is seen from (maker_project.js view), and that can be another room than the one somebody is in, `here`.
  const onLine = () => project.view?.() || null, here = () => project.room(), room = () => onLine()?.room || here(), elsewhere = () => project.playing() && room() !== here(), hereSize = () => sizeOf(place(), here());
  let shownRoom = '', lineEye = '', before = null, gliding = false;        // before: where the eye was before a moment on the line was looked at
  const place = () => project.get().place, back = () => (project.looking?.() ?? project.seen?.() ?? null) !== null, now = () => (project.playing() || back() ? project.nowIn(room()) : {});       // back: looking at how it was
  const solidsHere = () => { const off = walkOff(); return solidsOf(place(), here(), project.nowIn(here()), boxOf).filter((b) => !off.has(b.id)); };
  const boxOf = (t) => maker.get(t).size, keyOf = (id) => (id[0] === 'd' ? `${place().id}.${id}` : `${place().id}.${place().rooms[room()].id}.${id}`);
  /** What it is called: by whoever built it, or by what it is. */
  const nameOf = (id, or) => project.does?.(keyOf(id))?.name || or;
  /** Something happens when it is pressed: it is a button, it says something, or it is locked. */
  const presses = (id, of = '') => { if (!of) return true;       // a door: pressed, it is gone through, so nobody has to steer to change rooms
    const d = project.does?.(keyOf(id)); return isButton(of) || !!(d && (d.say || d.later || locks(d))); };
  const orbit = createOrbit({
    bounds: () => ({ lo: [-size[0] / 2, 0, -size[2] / 2], hi: [size[0] / 2, size[1], size[2] / 2] }),
    framing: () => ({ at: [0, size[1] * 0.3, 0], span: Math.hypot(size[0], size[2]) * 0.95 }),
    onChange: (rough) => aim(rough),
  });
  /** The picked thing, when it stands in this room and somebody is building: { key, t }. */
  function chosen() {
    const key = project.picked(), t = !project.playing() && !back() && key && place().rooms[room()].things.find((x) => keyOf(x.id) === key);
    return t ? { key, t } : null;
  }
  const pulled = (t, c) => { const next = { ...t, ...askOf(t, c, { snap: snap() !== false }) }; return keepIn(place(), room(), next, boxOf(next)); };
  handles = attachHandles3d({ host: el, unit: PRESS.up, step: { move: PRESS.along, turn: TURN_STEP },
    project: (p) => { const s = scene?.spotOf(p); return s ? [s[0], s[1]] : null; },
    onPreview(c) {
      const t = chosen()?.t, n = t && scene?.node(t.id); if (!n) return null;
      const next = pulled(t, c); Object.assign(n, poseOf(size, next)); scene.render({ rough: true }); return { at: middleOf(size, next, boxOf(next)) };
    },
    onCommit(c) {
      const t = chosen()?.t, kept = !!t && project.change({ place: changeThing(place(), room(), t.id, pulled(t, c)) });
      if (late || (c.by === 'drag' && !kept)) { late = false; show(); }
    },
    onCancel() { late = false; show(); } });
  // Numbers has a button for each of these. A switch that went through both would have twice as far to go.
  handles.el.setAttribute('data-walk-skip', '');
  orbit.turnBy(0, 0);            // it lays the page, so not before the handles are there
  /** On the picked thing, while it is in sight and is not being slid. */
  function layHandles() {
    const got = scene && !drag ? chosen() : null, off = got && whereNow(got.t), r = got && scene.rectOf(got.t.id), at = r && middleOf(size, got.t, boxOf(got.t)), mid = at && scene.spotOf(at);
    const seen = mid && mid[0] >= 0 && mid[1] >= 0 && mid[0] <= el.clientWidth && mid[1] <= el.clientHeight;
    handles.show(seen && !(off && (off.room !== room() || off.at[0] !== got.t.x || off.at[2] !== got.t.z)) ? { id: got.key, at, name: nameOf(got.t.id, labelOf(got.t.of, row())), can: canOf(got.t, { small: isSmall(el.clientWidth, el.clientHeight) }) } : null);
  }
  function show() {
    if (dead) return;
    // One is held: the picture is made again when it is let go. Unless what it is on is gone, or somebody pressed Play: then it is let go now.
    if (handles.busy()) { if (chosen()) late = true; else handles.cancel(); return; }
    const made = stageOf(place(), room(), maker, { now: now(), playing: project.playing() });
    size = made.size; light = made.light; gather(made); act(true);
    if (!scene) { try { scene = makeScene(canvas, { root: made.root, light, room: size, onReady: () => aim(), onLost: () => aim(), onFail: (e) => { console.error('module maker: the picture', e); scene = null; delete el.dataset.wait; el.dataset.plain = '1'; lay(); } }); } catch (e) { console.error('module maker: the picture', e); scene = null; } }
    else { scene.replace(made.root, size); scene.light(light); }
    el.dataset.plain = scene ? '0' : '1';
    if (project.playing() && walker) walker.world({ size: hereSize(), solids: solidsHere() });
    // What was held when the picture went to another room is let go: it is not somebody asking for it back.
    if (room() !== shownRoom && elsewhere()) { held.clear(); nudges.length = 0; }
    shownRoom = room(); follow(); pose(); aim();
  }
  /** Building, a moment on the line is looked at: the eye goes where the line has it, and can be turned on from there. Done looking, it is back where it was. */
  function follow() {
    if (project.playing()) return;
    const v = onLine(), key = v ? JSON.stringify(v) : '';
    if (key === lineEye) return;
    lineEye = key;
    if (v) { before ||= orbit.state(); orbit.put(v); } else if (before) { orbit.put(before); before = null; }
  }
  /** How it is seen now, for walking and for which walls are in the way: { turn, tilt }. */
  const facing = () => { const v = project.playing() && onLine(), s = v || orbit.state(); return { turn: s.turn, tilt: project.playing() && !v ? Math.min(75, s.tilt) : s.tilt }; };
  /** Somebody walks while a scene shows another room: the picture is theirs again until it is played anew. True: that is what this press was for. */
  function takeBack() {
    if (!elsewhere()) return false;
    project.takeView(); held.clear(); nudges.length = 0; show(); return true;
  }
  function cam() {
    const s = orbit.state(), v = project.playing() && onLine();
    // `wide`: on a panel that is taller than wide, as much is seen across as whoever set the view saw.
    if (v) return { ...eyeFrom(v, 40), wide: v.span };
    if (!project.playing() || !walker) return { ...orbit.camera(40), wide: back() && onLine() ? orbit.spot().span : 0 };
    const p = walker.state().at, t = (s.turn * Math.PI) / 180, h = (Math.max(8, Math.min(75, s.tilt)) * Math.PI) / 180;
    return { look: [p[0], p[1] + 0.9, p[2]], eye: [p[0] + Math.sin(t) * Math.cos(h) * BACK_M, p[1] + 0.9 + Math.sin(h) * BACK_M, p[2] + Math.cos(t) * Math.cos(h) * BACK_M], fov: 45, wide: 0 };
  }
  function aim(rough = false) {
    if (dead) return;
    if (scene) {
      const c = cam(), s = facing(), gone = nearWalls(s.turn, s.tilt), put = (n, on) => { const q = scene.node(n); if (q) q.show = on; };
      scene.camera(c); act();
      for (const w of WALLS) put(`wall.${w}`, !gone.includes(w));
      for (const t of place().rooms[room()].things) if (t.wall) put(t.id, !gone.includes(t.wall));
      for (const d of doorsOf(place(), room())) put(d.id, !gone.includes(d.wall));
      // Not `onReady`: a browser that waits for the picture instead does not say that. A drawing that says false is not there yet.
      if (scene.render({ rough: rough === true }) === false) el.dataset.wait = '1'; else delete el.dataset.wait;
    }
    lay();
  }
  /** Real buttons over what can be pressed, so a finger, a keyboard, a screen reader, and one switch press the same thing. */
  function lay() {
    if (dead || drag || handles.busy()) return;
    layHandles();
    const playing = project.playing(), base = `${place().id}.${place().rooms[room()].id}`, list = [];
    const is = now(), away = elsewhere();        // what is in a room nobody is in can't be pressed
    if (!away) for (const t of place().rooms[room()].things) if (!playing || (presses(t.id, t.of) && is[t.id]?.shown !== false)) list.push({ id: `${base}.${t.id}`, name: t.id, label: nameOf(t.id, labelOf(t.of, row())) });
    if (!away) for (const d of doorsOf(place(), room())) if (!playing || presses(d.id)) list.push({ id: `${place().id}.${d.id}`, name: d.id, label: nameOf(d.id, d.to ? `Door to ${place().rooms[d.to].name}` : 'Door to outside') });
    const key = list.map((x) => `${x.id}|${x.label}`).join();
    if (spots.dataset.key !== key) { spots.dataset.key = key; spots.innerHTML = list.map((x) => `<button type="button" class="mk-spot" data-spot="${x.id}" data-name="${x.name}"><span></span></button>`).join(''); list.forEach((x, i) => { spots.children[i].firstChild.textContent = x.label; }); }
    for (const b of spots.children) {
      const r = scene ? scene.rectOf(b.dataset.name) : null;
      b.hidden = !!scene && !r;
      b.setAttribute('aria-pressed', String(project.picked() === b.dataset.spot));
      if (!r) continue;
      const w = Math.max(SPOT_MIN, r.w), h = Math.max(SPOT_MIN, r.h);
      Object.assign(b.style, { left: `${r.x + r.w / 2 - w / 2}px`, top: `${r.y + r.h / 2 - h / 2}px`, width: `${w}px`, height: `${h}px`, zIndex: String(Math.max(1, 800 - Math.round(r.far * 40))) });
    }
  }

  // ---- build: picking and dragging ----
  const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function floorAt(e, y) { return scene ? pointAt(scene.eye(), canvas.clientWidth, canvas.clientHeight, ...at(e), 1, y) : null; }
  function down(e) {
    const b = e.target.closest?.('[data-spot]');
    if (!b || project.playing() || (e.button ?? 0) !== 0) return;
    const t = thingIn(place(), room(), b.dataset.name);
    drag = t && !t.wall && !whereNow(t) ? { id: e.pointerId, t, from: floorAt(e, t.y), x: e.clientX, y: e.clientY, going: false, to: null, b } : null;
    if (drag) { try { b.setPointerCapture(e.pointerId); } catch { /* a test's pointer */ } }
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.going && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_FROM) return;
    const p = floorAt(e, drag.t.y);
    if (!p || !drag.from) return;
    if (!drag.going) { drag.going = true; project.pick(drag.b.dataset.spot); handles.show(null); }
    // To half a square, and to anywhere with Alt held: a grid is a help, and sometimes it is in the way.
    const snap = (v) => (e.altKey ? v : Math.round(v / (GRID_M / 2)) * (GRID_M / 2));
    drag.to = keepIn(place(), room(), { ...drag.t, x: snap(drag.t.x + p[0] - drag.from[0]), z: snap(drag.t.z + p[2] - drag.from[2]) }, boxOf(drag.t));
    const n = scene.node(drag.t.id); if (n) n.at = [drag.to.x, n.at[1], drag.to.z];
    scene.render({ rough: true });
  }
  let swallow = false;
  function up(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag; drag = null;
    if (d.going) { swallow = true; setTimeout(() => { swallow = false; }, 0); if (!d.to || !project.change({ place: changeThing(place(), room(), d.t.id, { x: d.to.x, z: d.to.z }) })) show(); }
  }
  const offDrag = () => { if (!drag) return; const going = drag.going; drag = null; if (going) show(); };
  function click(e) {
    const b = e.target.closest?.('[data-spot]');
    if (swallow) { swallow = false; return; }
    if (b && project.playing()) pressThing(b.dataset.name); else if (b) project.pick(b.dataset.spot); else if (e.target === canvas || e.target === spots) project.pick(null);
  }

  // ---- play ----
  function pressThing(id) {
    const key = keyOf(id), does = project.does?.(key), t = thingIn(place(), room(), id), d = !t && doorsOf(place(), room()).find((x) => x.id === id);
    if (resting || project.won?.() || (!t && !d)) return;
    if (project.locked?.(key)) { if (does.code) { held.clear(); nudges.length = 0; onAsk(key, id, nameOf(id, t ? labelOf(t.of, row()) : 'Door')); } else onSay(does.shut || 'It is locked. Something else opens it.'); return; }
    if (d) { walkThrough(d); return; }
    // Which words is settled before the press is sent: a wire from it may be what changes them.
    const later = !!does?.later && !!now()[id]?.later, words = project.wordsOf?.(key, later ? 'later' : 'say');
    project.send(key, 'pressed'); if (later) project.send(key, 'saidlater');
    if (!isButton(t.of)) { onSay(words || (locks(does) ? 'It is open, and there is nothing in it.' : 'Nothing yet.')); return; }
    const cap = scene?.node(`${id}.it.cap`);
    if (cap && !opened.has(id)) { const z = cap.at[2]; cap.at[2] = z - 0.02; opened.set(id, setTimeout(() => { opened.delete(id); const c = scene?.node(`${id}.it.cap`); if (c) c.at[2] = z; wake(); }, 180)); }
    onSay(words || 'Pressed.'); wake();
  }
  /** The nearest thing that does something, within reach of its edge. */
  function press() {
    if (!project.playing() || !walker) return false;
    if (takeBack()) return true;
    const p = walker.state().at, near = [...doorsOf(place(), room()).filter((d) => presses(d.id)).map((d) => { const q = inside(size, d).at; return { t: d, far: Math.hypot(q[0] - p[0], q[2] - p[2]) }; }), ...place().rooms[room()].things.filter((t) => presses(t.id, t.of) && now()[t.id]?.shown !== false && (whereNow(t)?.room ?? room()) === room()).map((t) => {
      const w = t.wall && WALL[t.wall], on = whereNow(t), q = on ? [on.at[0], on.at[2]] : w ? [w.dx * size[0] / 2 - w.dz * t.along, w.dz * size[2] / 2 + w.dx * t.along] : [t.x, t.z];
      const b = t.wall ? [0, 0, 0] : boxOf(t);
      return { t, far: Math.hypot(q[0] - p[0], q[1] - p[2]) - (Math.min(b[0], b[2]) * t.size) / 2 };
    })].filter((x) => x.far <= REACH_M).sort((a, b) => a.far - b.far)[0];
    if (!near) { onSay('There is nothing to press here. Walk up to something first.'); return false; }
    pressThing(near.t.id); return true;
  }
  function pose() {
    if (!walker || !scene?.node('who')) return;
    const s = walker.state(), n = scene.node('who'); n.show = !elsewhere(); const k = s.air ? 28 : s.moving && !still() ? Math.sin(swing) * 32 : 0;
    n.at = [...s.at]; n.turn = [0, s.turn, 0];
    for (const [q, by] of [['who.left', k], ['who.right', -k], ['who.arm1', -k], ['who.arm2', k]]) { const l = scene.node(q); if (l) l.turn = [by, 0, 0]; }
  }
  function asked(dt) {
    let x = 0, y = 0;
    if (resting || project.won?.()) return { x, z: 0, jump: false };
    if (held.has('left')) x -= 1; if (held.has('right')) x += 1; if (held.has('up')) y += 1; if (held.has('down')) y -= 1;
    for (const n of nudges) { if (n.way === 'up') y += 1; else if (n.way === 'down') y -= 1; else if (n.way === 'left') x -= 1; else x += 1; n.left -= dt; }
    for (let i = nudges.length; i--;) if (nudges[i].left <= 0) nudges.splice(i, 1);
    let jump = false, pad = null;
    try { pad = [...pads()].find((q) => q?.connected); } catch { pad = null; }
    if (pad) {
      const ax = pad.axes?.[0] || 0, ay = pad.axes?.[1] || 0, btn = (i) => !!pad.buttons?.[i]?.pressed;
      if (Math.hypot(ax, ay) > 0.25) { x += ax; y -= ay; }         // a quarter of the way: a worn stick rests a little off its middle
      if (btn(0) && !padJump) jump = true; if (btn(2) && !padUse) press();
      padJump = btn(0); padUse = btn(2);
    }
    if (elsewhere()) { if (jump || held.size || nudges.length) takeBack(); return { x: 0, z: 0, jump: false }; }
    const t = (facing().turn * Math.PI) / 180;              // up is away from the eye, whichever way it looks
    return { x: x * Math.cos(t) - y * Math.sin(t), z: -x * Math.sin(t) - y * Math.cos(t), jump };
  }
  function tick(ms) {
    frame = null;
    if (dead || !project.playing() || !walker) return;
    const dt = last ? Math.min(0.25, (ms - last) / 1000) : 0; last = ms;
    if (stale) { stale = false; show(); }
    const v = onLine(), key = v ? JSON.stringify(v) : '', turned = key !== lineEye;
    if (turned) { lineEye = key; if (room() !== shownRoom) show(); }
    const moved = act(), was = JSON.stringify(walker.state().at), s = walker.step(dt, asked(dt));
    if (s.moving) swing += dt * 9;
    const d = s.bumped && doorAt(place(), here(), hereSize(), s.at, s.bumped);
    if (d && !(resting || project.won?.())) { if (project.locked?.(keyOf(d.id))) { pressThing(d.id); pose(); aim(true); } else walkThrough(d); } else if (was !== JSON.stringify(s.at) || s.moving || wantRoom || turned || moved) { wantRoom = false; pose(); aim(true); } else if (gliding) aim();        // the view has stopped: once more, sharp
    gliding = turned || moved;
    frame = raf(tick);
  }
  let shut = null;
  function walkThrough(d) {
    const does = project.does?.(keyOf(d.id));
    if (!d.to && locks(does)) { project.door(d.id, true); project.finish(project.wordsOf(keyOf(d.id))); return; }          // a locked door to outside is the way out (maker_puzzles.js)
    if (!d.to) { onSay(project.wordsOf?.(keyOf(d.id)) || 'That door goes outside, and there is nothing out there yet.'); pose(); aim(true); return; }
    project.door(d.id, true);
    project.enter(d.to);
    const to = doorsOf(place(), d.to).find((x) => x.id === d.id);
    if (to) { const p = inside(hereSize(), to); walker.put(p.at, p.turn); }
    clearTimeout(shut); shut = setTimeout(() => project.door(d.id, false), 1500);       // it closes behind you: a second and a half, so it is seen open
    onSay(project.wordsOf?.(keyOf(d.id)) || place().rooms[d.to].name); pose(); aim(true);
  }
  const wake = () => { wantRoom = true; if (!project.playing()) aim(); };
  function begin() {
    // The first clear place on the floor, near the front.
    before = null; lineEye = ''; show();
    const size = hereSize(), solids = solidsHere(), clear = ([x, z]) => solids.every((b) => Math.abs(x - b.x) > b.w / 2 + WALK.radius || Math.abs(z - b.z) > b.d / 2 + WALK.radius);
    const tries = []; for (let z = size[2] / 2 - 0.6; z > -size[2] / 2; z -= 0.4) for (const x of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) if (Math.abs(x) < size[0] / 2 - 0.4) tries.push([x, z]);
    const [x, z] = tries.find(clear) || [0, 0];
    walker = createWalker({ size, solids, at: [x, 0, z], turn: 180 });
    orbit.look('front'); orbit.turnBy(0, HIGH); last = 0; held.clear(); nudges.length = 0; stale = true; resting = false;
    frame = raf(tick);
  }
  function end() { lineEye = ''; before = null; if (frame != null) dropRaf(frame); frame = null; walker = null; held.clear(); nudges.length = 0; clearTimeout(shut); for (const h of opened.values()) clearTimeout(h); opened.clear(); orbit.look('corner'); show(); }

  let was = false;
  const offProject = project.subscribe((what) => {
    if (what === 'pick') { if (handles.busy()) handles.cancel(); lay(); return; }        // what was held is not the picked one now
    if (project.playing() !== was) { was = !was; if (was) begin(); else end(); return; }
    // Many wires can move in one moment, and each would make the room again: while playing it is made once a frame.
    if (project.playing() && what === 'now') { stale = true; return; }
    show();
  });
  const offOrbit = orbit.bind(el, { onTake() { handles.cancel(); offDrag(); } });
  const on = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: offDrag, click };
  for (const [k, f] of Object.entries(on)) el.addEventListener(k, f);
  const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => aim()) : null; watch?.observe(el);
  const later = () => { if (project.playing()) stale = true; else show(); };
  project.setEye?.(() => (scene && !project.playing() ? { room: room(), ...orbit.spot() } : null));
  if (project.playing()) { was = true; begin(); } else { orbit.look('corner'); show(); }
  return {
    orbit, refresh: later, elsewhere, press, on: () => !!scene, where: () => walker?.state() || null, tick, look: () => orbit.state(),
    jump() { if (!resting && takeBack()) return; if (!resting && !project.won?.()) walker?.jump(); },
    /** Press what has this id, wherever somebody stands. */
    pressThing,
    /** Somebody is working out a code: they stand still until it is done. */
    rest(on) { resting = !!on; held.clear(); nudges.length = 0; },
    /** A key held down, or let go. */
    hold(way, down1, again = false) { if (again && elsewhere()) return; if (down1) held.add(way); else held.delete(way); },
    letGo() { held.clear(); },
    /** One press of a button on the page: about a step and a half, so a switch gets somewhere and can still stop where it wants. */
    nudge(way) { nudges.length = 0; nudges.push({ way, left: 0.45 }); },
    destroy() {
      if (dead) return; dead = true;
      if (frame != null) dropRaf(frame); clearTimeout(shut); for (const h of opened.values()) clearTimeout(h);
      project.setEye?.(null); offProject(); offOrbit(); watch?.disconnect(); for (const [k, f] of Object.entries(on)) el.removeEventListener(k, f);
      handles.destroy(); scene?.destroy(); scene = null; el.innerHTML = '';
    },
  };
}
