// maker_project.js — THE ONE THING BEING MADE, which every pane of the Module Maker shows a side of (row 2.878).
//
// Mike, 2026-12-27: "something like Godot ... maybe more of a dashboard that has like the scene maker"; "you could say a clock and then wire it into
// the color". So the panes are ordinary panels, and what they share is here: the project, what is picked, and whether it is being built or played.
// A PANE NEVER TALKS TO ANOTHER PANE. Any of them can be left out or swapped, as on any dashboard, and the rest still work.
//
// Checked first (register.py --find project scene state machine): world_place.js is the place, links.js and link_runner.js the wires, world_ports.js what
// a thing sends and takes, world_room3d.js draws what is so `now`. What was missing is only what holds them together.
//
//   A PROJECT: { format, id, name, place, room, wires: [{ from, to, map?, was: [from's kind, to's kind] }] }
//     a thing's address on a wire is `<place>.r11.t12`; a room's `<place>.r11`; a door's `<place>.d13`. A panel on the same dashboard goes by its own id,
//     so a Clock beside this can turn a wall's color. `day` is the time of day, for a project with no clock near it.
//   KEPT in its own row, `module_maker`, not in the World Builder's `home`. FOR one row: the same house in both. AGAINST, and it won: a page left open
//     on an older version writes `home` with no wires in it, and an existing place opens here as your own copy anyway.
//   WHAT IS SO NOW IS NEVER KEPT. Playing can turn every lamp off, and Stop puts them all back.
import { normalizeLink, normalizePort, linkTopic } from './links.js';
import { createLinkRunner } from './link_runner.js';
import { createPorts, keepValue } from './ports.js';
import { portsOfThing, portsOfDoor, portsOfRoom } from './world_ports.js';
import { starterHouse, houseId, readPlace, sizeOf, doorsOf, isNewer, lastOf } from './world_place.js';
import { labelOf } from './world_things.js';
import { linkId, pressIn, DO } from './wires.js';

export const ROW = 'module_maker';
export const FORMAT = 'nimrod.project.v1';
export const UNDO_MOST = 50;          // as the World Builder: each step is a few kilobytes
export const WIRES_MAX = 200;         // five for each of the most things one room can have (world_place.js THINGS_MAX, 40). A guess
export const DAY = 'day';
const DAY_PORTS = [
  { id: 'hour', direction: 'out', class: 'continuous', type: 'number', range: [0, 24], label: 'All day long' },
  { id: 'minute', direction: 'out', class: 'event', type: 'signal', label: 'A new minute' },
].map(normalizePort);
const EVENTS = Object.freeze({ on: ['on', true], off: ['on', false], show: ['shown', true], hide: ['shown', false], open: ['open', true], close: ['open', false] });

export const newProject = (now = Date.now()) => { const id = houseId(now); return { format: FORMAT, id, name: 'My first project', place: starterHouse(id), room: 'a', wires: [] }; };

/** A project as kept, made safe, or null. Pure. */
export function readProject(p) {
  if (!p || typeof p !== 'object' || p.format !== FORMAT) return null;
  const place = readPlace(p.place);
  if (!place) return null;
  const wires = (Array.isArray(p.wires) ? p.wires : []).slice(0, WIRES_MAX).map((w) => { const l = normalizeLink(w); return l && { ...l, was: Array.isArray(w.was) ? w.was.slice(0, 2).map((x) => String(x || '').slice(0, 80)) : [] }; }).filter(Boolean);
  return { format: FORMAT, id: place.id, name: String(p.name || place.name).slice(0, 60), place, room: place.rooms[p.room] ? p.room : Object.keys(place.rooms)[0], wires };
}

/**
 * Everything in a place that a wire can end on: [{ id: its address, name, kind, room, part, sends, takes }]. `part`: { thing } | { door } | {} for the room.
 * `kind` is what it is, so a wire whose end is gone, or is now something else, can say so and not move to a guess. Pure.
 */
export function endsOfPlace(place, row = null) {
  const out = [], put = (id, name, kind, room, part, ports) => out.push({ id, name, kind, room, part, sends: ports.filter((p) => p.direction === 'out'), takes: ports.filter((p) => p.direction === 'in') });
  const doors = new Set();
  for (const [letter, r] of Object.entries(place.rooms)) {
    put(`${place.id}.${r.id}`, r.name, 'room', letter, {}, portsOfRoom());
    const size = sizeOf(place, letter), seen = {};
    for (const t of r.things) {
      const label = labelOf(t.of, row); seen[label] = (seen[label] || 0) + 1;       // two lamps in a room: "Lamp" and "Lamp 2"
      put(`${place.id}.${r.id}.${t.id}`, `${label}${seen[label] > 1 ? ` ${seen[label]}` : ''} in ${r.name}`, t.of, letter, { thing: t.id }, portsOfThing(t, { size }));
    }
    for (const d of doorsOf(place, letter)) {
      if (doors.has(d.id)) continue;                                                 // one door is in two rooms
      doors.add(d.id); put(`${place.id}.${d.id}`, `Door in ${r.name}`, 'door', letter, { door: d.id }, portsOfDoor());
    }
  }
  return out;
}
/** The wires that cannot run, and why: Map(linkId -> words). `kindOf(address)` gives what is there now, or null. Pure. */
export function brokenWires(wires, kindOf) {
  const out = new Map();
  for (const w of wires) [w.from, w.to].forEach((e, i) => {
    const now = kindOf(e.instance), was = w.was?.[i];
    if (!now) out.set(linkId(w), 'One end is gone.'); else if (was && was !== now) out.set(linkId(w), 'One end is now something else.');
  });
  return out;
}

/**
 * The project, shared. `state` its row; `rootBus` the screen's bus; `panels()` the dashboard's own [{ id, type, name }] and `portsOfPanel(type)` their ports.
 */
export function createProject({ state = null, rootBus, panels = () => [], portsOfPanel = () => [], brickRow = () => null, clock = () => new Date(), setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) }) {
  let project = newProject(+clock()), undo = [], redo = [], picked = null, playing = false, now = {}, runner = null, ports = new Map(), offs = [], tick = null, dead = false, mine = '', note = '', inside = null;       // inside: the room being played in, which is not a change to the project
  const subs = new Set(), tell = (what) => { for (const f of [...subs]) { try { f(what); } catch (err) { console.error('module maker: a pane', err); } } };
  const read = () => { try { return state?.get?.() || {}; } catch { return {}; } };
  const newer = () => { const p = read().project; return !!p && ((typeof p.format === 'string' && p.format !== FORMAT) || isNewer(p.place)); };
  const ends = () => endsOfPlace(project.place, brickRow());
  const panelOf = (id) => panels().find((p) => p.id === id) || null;
  const allEnds = () => [{ id: DAY, name: 'The time of day', kind: DAY, sends: DAY_PORTS, takes: [] }, ...ends(),
    ...panels().map((p) => { const all = portsOfPanel(p.type); return { id: p.id, name: p.name || p.type, kind: `panel:${p.type}`, sends: all.filter((x) => x.direction === 'out'), takes: all.filter((x) => x.direction === 'in') }; })
      .filter((p) => p.sends.length || p.takes.length)];
  const kindOf = (id) => (id === DAY ? DAY : ends().find((e) => e.id === id)?.kind || (panelOf(id) ? `panel:${panelOf(id).type}` : null));

  function load() {
    const kept = read().project;
    if (!kept) return;
    const text = JSON.stringify(kept);
    if (text === mine) return;                        // our own save coming back
    const got = readProject(kept);
    if (!got) { note = newer() ? 'This was saved by a newer Module Maker. Reload the page to open it.' : 'The kept project could not be read. It is put aside when something is changed.'; tell('all'); return; }
    mine = text; project = got; undo = []; redo = []; if (picked && !kindOf(picked)) picked = null;
    if (playing) stop(); else tell('all');
  }
  function save() {
    if (newer()) { note = 'That was not saved: a newer Module Maker saved this project. Reload the page.'; return; }
    const was = read().project;
    mine = JSON.stringify(project);
    try { state?.set?.({ project: JSON.parse(mine), ...(was && !readProject(was) ? { aside: was } : {}) }); } catch (err) { console.error('module maker: save', err); note = 'That could not be saved.'; }
  }
  /** One change somebody made: kept, with the way back. What is picked goes when it is gone. */
  function change(next, say = '') {
    if (playing || !next) return false;
    const to = { ...project, ...next };
    if (JSON.stringify(to) === JSON.stringify(project)) return false;
    undo.push(project); if (undo.length > UNDO_MOST) undo.shift(); redo = [];
    project = to; note = say; if (picked && !kindOf(picked)) picked = null;
    save(); tell('all'); return true;
  }
  function go(from, to, say) { if (playing || !from.length) return false; to.push(project); const was = from.pop(); // A number is not used twice, or a wire kept by Undo would come to work the next thing put in (world_place.js).
    project = { ...was, place: { ...was.place, last: Math.max(lastOf(was.place), lastOf(project.place)) } }; note = say; if (picked && !kindOf(picked)) picked = null; save(); tell('all'); return true; }

  // ---- wires ----
  function addWire(w) {
    const l = normalizeLink(w), at = allEnds();
    if (!l) return { ok: false, why: 'A wire needs two ends.' };
    const a = at.find((e) => e.id === l.from.instance), b = at.find((e) => e.id === l.to.instance), into = b?.takes.find((p) => p.id === l.to.port);
    if (!a?.sends.some((p) => p.id === l.from.port) || !into) return { ok: false, why: 'One end of that is not here.' };
    if (project.wires.length >= WIRES_MAX) return { ok: false, why: `${WIRES_MAX} wires is the most.` };
    if (project.wires.some((x) => linkId(x) === linkId(l))) return { ok: false, why: 'That wire is here already.' };
    if (into.cardinality === 'one' && project.wires.some((x) => x.to.instance === l.to.instance && x.to.port === l.to.port)) return { ok: false, why: 'Something else is wired to that already. Remove that wire first.' };
    change({ wires: [...project.wires, { ...l, was: [a.kind, b.kind] }] }, 'Added.');
    return { ok: true };
  }

  // ---- what is so now ----
  const setNow = (key, change1) => { now = { ...now, [key]: { ...now[key], ...change1 } }; tell('now'); };
  function took(e, port, env) {
    const key = e.id;
    if (port === 'toggle') {
      const t = e.part.thing && project.place.rooms[e.room].things.find((x) => x.id === e.part.thing);
      setNow(key, { on: !(now[key]?.on ?? !t?.off) });
    } else if (EVENTS[port]) {
      const [k, v] = EVENTS[port];
      if (e.part.door) door(e.part.door, v); else setNow(key, { [k]: v });
    } else if (Number.isFinite(env.value)) setNow(key, { [port]: env.value });
  }
  const send = (id, port, value = 1) => ports.get(id)?.emit(port, value) || false;
  /** A door opened or closed, by a wire or by somebody walking into it. It says so once, however it was. */
  function door(id, open) {
    const key = `${project.place.id}.${id}`;
    if (!!now[key]?.open === !!open) return;
    setNow(key, { open: !!open }); send(key, open ? 'opened' : 'closed');
  }
  function sayDay() {
    const d = clock(), p = ports.get(DAY);
    if (!p) return;
    p.emit('hour', d.getHours() + d.getMinutes() / 60);
    tick = setTimer(() => { if (dead || !playing) return; sayDay(); p.emit('minute', true); }, 60000 - (d.getSeconds() * 1000 + d.getMilliseconds()));
  }
  function play() {
    if (playing || dead) return;
    playing = true; now = {}; picked = null; note = ''; inside = project.room;
    const all = ends(), used = new Set(project.wires.flatMap((w) => [w.from.instance, w.to.instance])), bad = brokenWires(project.wires, kindOf);
    for (const e of [{ id: DAY, sends: DAY_PORTS, takes: [] }, ...all]) {
      // Everything can send, wired or not: a press costs nothing when nobody listens. It listens only where a wire ends.
      const p = createPorts({ rootBus, instanceId: e.id, manifest: { ports: [...e.sends, ...e.takes] } });
      ports.set(e.id, p);
      if (used.has(e.id)) for (const t of e.takes) offs.push(p.on(t.id, (v, env) => took(e, t.id, env)));
    }
    const wires = project.wires.filter((w) => !bad.has(linkId(w)));
    // A button in a panel beside this one is pressed as a switch would press it (screen_links.js does the same for a dashboard's own wires).
    const presses = new Map(wires.filter((w) => w.to.port.startsWith(DO)).map((w) => [`${w.to.instance}/${w.to.port}`, w.to]));
    for (const to of presses.values()) offs.push(rootBus.subscribe(linkTopic(rootBus, to), () => pressIn(rootBus, to.instance, panelOf(to.instance)?.type, to.port.slice(DO.length))));
    runner = createLinkRunner({ rootBus, store: { all: () => wires }, portsOf: (id) => { const e = allEnds().find((x) => x.id === id); return e ? [...e.sends, ...e.takes] : []; } });
    runner.start(); sayDay(); tell('all');
  }
  function stop() {
    if (!playing) return;
    playing = false; inside = null; clearTimer(tick); tick = null;
    runner?.destroy(); runner = null;
    for (const off of offs) { try { off?.(); } catch { /* gone */ } } offs = [];
    // What a steady input was last told belongs to that play: the next one starts from the project, not from there.
    for (const e of ends()) for (const t of e.takes) if (t.class === 'continuous') keepValue(rootBus, linkTopic(rootBus, { instance: e.id, port: t.id }), null);
    for (const p of ports.values()) p.dispose(); ports = new Map();
    now = {}; tell('all');
  }
  /** `now` for one room, by the ids world_room3d.js knows there. */
  function nowIn(letter) {
    const out = {}, r = project.place.rooms[letter];
    for (const e of ends()) if (now[e.id] && (e.part.door || e.room === letter)) out[e.part.thing || e.part.door || r.id] = now[e.id];
    return out;
  }
  const offRow = state?.subscribe?.(load);
  load();
  return {
    get: () => project, room: () => inside || project.room, picked: () => picked, playing: () => playing, note: () => note, nowIn, ends, allEnds, kindOf,
    broken: () => brokenWires(project.wires, kindOf), status: () => runner?.status() || [], canUndo: () => !playing && undo.length > 0, canRedo: () => !playing && redo.length > 0,
    pick(id) { if (picked === id) return; picked = id && kindOf(id) ? id : null; tell('pick'); },
    /** Which room is looked at. Kept with the project, but not a step to undo. */
    enter(letter) {
      if (!project.place.rooms[letter] || letter === (inside || project.room)) return;
      picked = null;
      if (playing) inside = letter; else { project = { ...project, room: letter }; save(); }
      tell('all');
      if (playing) send(`${project.place.id}.${project.place.rooms[letter].id}`, 'entered');
    },
    /** What it starts with is not a step somebody took: nothing to undo, and nothing to say about it. */
    settled() { undo = []; redo = []; note = ''; tell('all'); },
    change, undo: () => go(undo, redo, 'Undone.'), redo: () => go(redo, undo, 'Done again.'), addWire,
    dropWire: (id) => change({ wires: project.wires.filter((w) => linkId(w) !== id) }, 'Removed.'),
    play, stop, send, door, subscribe(f) { subs.add(f); return () => subs.delete(f); },
    destroy() { if (dead) return; stop(); dead = true; try { offRow?.(); } catch { /* gone */ } subs.clear(); },
  };
}

// ONE PROJECT TO A SCREEN, whichever pane asked first, and gone when the last pane goes.
const OPEN = new WeakMap();
export function openProject(rootBus, make) {
  let it = OPEN.get(rootBus);
  if (!it) { it = { project: make(), users: 0 }; OPEN.set(rootBus, it); }
  it.users += 1;
  let left = false;
  return { project: it.project, close() { if (left) return; left = true; if (--it.users === 0) { OPEN.delete(rootBus); it.project.destroy(); } } };
}
