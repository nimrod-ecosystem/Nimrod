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
//     `does`: { [address]: { say?, code?, locked? } }, what somebody gave a thing to say and what locks it (maker_puzzles.js).
//     `names` and `bar`: what its wires can call, and its buttons on the transport bar (maker_names.js, maker_bar.js, maker_bar_view.js).
//     `groups` and `graph`: the boxes of the picture of its wires, and where they stand (graph_notes.js).
//   MORE THAN ONE: the one being worked on is `project`, and each of the others is `kept_<its id>`, a key of its own, so two devices with two projects do
//   not write over each other. Starting or opening one puts the last one there in the same write, so nothing somebody made is lost by it.
//   WHAT IS SO NOW IS NEVER KEPT. Playing can turn every lamp off, and Stop puts them all back.
import { normalizeLink, normalizePort, linkTopic } from './links.js';
import { createLinkRunner } from './link_runner.js';
import { createTrace } from './maker_trace.js';
import { cleanLine, valueAt, heldAt, placeOn, moment, trackOf, slowFor, eases, momentsIn, changesLight, hasPeople, LINE, BEAT_MS } from './maker_timeline.js';
import { viewAt } from './maker_camera.js';
import { cleanTalk, cleanTalks, createTalking, endOfTalks, TALKS } from './maker_talking.js';
import { cleanDrawings, heldDrawings, withDrawings } from './maker_drawings.js';
import { cleanSongs, endOfSongs, playPort, overPort as songOver, SONGS, STOP, LOUD } from './maker_music.js';
import { createPorts, keepValue } from './ports.js';
import { portsOfThing, portsOfDoor, portsOfRoom } from './world_ports.js';
import { starterHouse, houseId, readPlace, sizeOf, doorsOf, isNewer, lastOf } from './world_place.js';
import { labelOf } from './world_things.js';
import { keepNotes, readdressNotes } from './graph_notes.js';
import { linkId, pressIn, DO } from './wires.js';
import { NAMES, cleanNames, endOfNames, placeWires, callName } from './maker_names.js';
import { BAR, cleanBar, endOfBar } from './maker_bar.js';
import { cleanDoes, cleanOne, puzzlePorts, locks, canFinish, levelOf, dealCode, withCode, codeWords, cleanCode, STORY_MOST, STARTS } from './maker_puzzles.js';

export const ROW = 'module_maker';
export const FORMAT = 'nimrod.project.v1';
// One with `does` in it says so, and only then: a page left open on the first version would save it with every lock and note gone, and that version leaves
// alone what it does not know.
export const FORMAT_2 = 'nimrod.project.v2';
// And a third, the same way, for one with something hidden or something said later.
export const FORMAT_3 = 'nimrod.project.v3';
// And a fourth: codes that are pictures, that change, clues that follow them, hints, and a story.
export const FORMAT_4 = 'nimrod.project.v4';
// And a fifth: a module opened in it (maker_opened.js).
export const FORMAT_5 = 'nimrod.project.v5';
// And a sixth: one that is a list, taken apart (maker_lists.js).
export const FORMAT_6 = 'nimrod.project.v6';
// And a seventh: a lock that is a safe's dial (safe_dial.js).
export const FORMAT_7 = 'nimrod.project.v7';
// And an eighth, the last number needed: it says by name what a page has to know to open it, so two things made at the same time do not both want number nine.
export const FORMAT_8 = 'nimrod.project.v8';
const ON_LINE = { moments: (line) => !!line?.moments?.length, ease: eases, views: (line) => !!line?.views?.length, people: hasPeople };       // what was added to the line later: maker_timeline.js
const NEEDS = Object.freeze(['line', 'names', 'bar', 'groups', 'graph', 'talks', 'songs', 'drawings', ...Object.keys(ON_LINE)]), needsOf = (p) => NEEDS.filter((n) => (ON_LINE[n] ? ON_LINE[n](p.line) : p[n]));       // line: maker_timeline.js. names: maker_names.js. bar: maker_bar.js. groups and graph: graph_notes.js. talks: maker_talking.js. songs: maker_music.js. drawings: maker_drawings.js
const FORMATS = [FORMAT, FORMAT_2, FORMAT_3, FORMAT_4, FORMAT_5, FORMAT_6, FORMAT_7, FORMAT_8];
/** Whether this page knows everything in a project that says this. */
const known = (p) => FORMATS.includes(p?.format) && (p.format !== FORMAT_8 || (Array.isArray(p.needs) && p.needs.length > 0 && p.needs.every((n) => NEEDS.includes(n))));
const formatOf = (does, story, module) => (levelOf(does, story) === 7 ? FORMAT_7 : module?.list ? FORMAT_6 : module ? FORMAT_5 : FORMATS[levelOf(does, story) - 1]);
/** A talk no moment names any more is not held: Undo has the whole project from before. */
const heldTalks = (talks, line) => Object.fromEntries(Object.entries(talks || {}).filter(([id]) => line?.moments?.some((m) => m.talk === id)));
const stamped = ({ needs: _, names, bar, groups, graph, talks: all, songs, drawings: drawn, ...p1 }) => { const talks = heldTalks(all, p1.line), drawings = heldDrawings(drawn, p1.place), p = { ...p1, ...(Object.keys(talks).length ? { talks } : {}), ...(songs && Object.keys(songs).length ? { songs } : {}), ...(Object.keys(drawings).length ? { drawings } : {}), ...(groups ? { groups } : {}), ...(graph ? { graph } : {}), ...(names && Object.keys(names).length ? { names } : {}), ...(bar?.length ? { bar } : {}) }, needs = needsOf(p); return { ...p, format: needs.length ? FORMAT_8 : formatOf(p.does, p.story, p.module), ...(needs.length ? { needs } : {}) }; };
export const SET_MOST = 100000;       // letters of a module's settings: a row holds two megabytes, and thirty projects share it
/** The module opened in a project, made safe: { type, panel, copy, set, list? }, or null. `list`: the game or story it plays, when that is being changed. What is in it is for
 *  maker_lists.js to check, each time it is used. Pure. */
export function cleanModule(m) {
  if (!m || typeof m !== 'object' || !/^\w[\w-]{0,59}$/.test(m.type || '')) return null;
  let set = m.set && typeof m.set === 'object' && !Array.isArray(m.set) ? m.set : {};
  try { const text = JSON.stringify(set); set = text.length <= SET_MOST ? JSON.parse(text) : {}; } catch { set = {}; }
  let list = null;
  if (m.list && typeof m.list === 'object' && !Array.isArray(m.list)) { try { const text = JSON.stringify(m.list); list = text.length <= SET_MOST ? JSON.parse(text) : null; } catch { list = null; } }
  return { type: m.type, panel: typeof m.panel === 'string' ? m.panel.slice(0, 80) : '', copy: m.copy === true, set, ...(list ? { list } : {}) };
}
const cleanStory = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, STORY_MOST) : '');
export const KEPT = 'kept_';
export const PROJECTS_MAX = 30;       // about ten kilobytes each, and a row holds two megabytes (server storage_line.py). A list longer than this is hard to use
export const ROW_LETTERS = 1900000;   // a row holds two megabytes: as songs_kept.js, with some left for what is kept beside
export const UNDO_MOST = 50;          // as the World Builder: each step is a few kilobytes
export const WIRES_MAX = 200;         // five for each of the most things one room can have (world_place.js THINGS_MAX, 40). A guess
export const DAY = 'day';
const OURS = [DAY, NAMES, BAR, TALKS, SONGS];      // the ends every project has under the same words: one that plays beside others is given its own (`apart`)
export const DAY_PORTS = [
  { id: 'hour', direction: 'out', class: 'continuous', type: 'number', range: [0, 24], label: 'All day long' },
  { id: 'minute', direction: 'out', class: 'event', type: 'signal', label: 'A new minute' },
].map(normalizePort);
const EVENTS = Object.freeze({ on: ['on', true], off: ['on', false], show: ['shown', true], hide: ['shown', false], open: ['open', true], close: ['open', false] });

export const newProject = (now = Date.now()) => { const id = houseId(now); return { format: FORMAT, id, name: 'My first project', place: starterHouse(id), room: 'a', wires: [] }; };

/** A project as kept, made safe, or null. Pure. */
export function readProject(p) {
  if (!p || typeof p !== 'object' || !known(p)) return null;
  const place = readPlace(p.place);
  if (!place) return null;
  const wires = (Array.isArray(p.wires) ? p.wires : []).slice(0, WIRES_MAX).map((w) => { const l = normalizeLink(w); return l && { ...l, was: Array.isArray(w.was) ? w.was.slice(0, 2).map((x) => String(x || '').slice(0, 80)) : [] }; }).filter(Boolean);
  const does = cleanDoes(p.does), story = cleanStory(p.story), module = cleanModule(p.module), line = cleanLine(p.line);
  return stamped({ format: '', id: place.id, name: String(p.name || place.name).slice(0, 60), place, room: place.rooms[p.room] ? p.room : Object.keys(place.rooms)[0], wires, ...(Object.keys(does).length ? { does } : {}), ...(story ? { story } : {}), ...(module ? { module } : {}), ...(line ? { line, talks: cleanTalks(p.talks, line) } : {}), songs: cleanSongs(p.songs), drawings: cleanDrawings(p.drawings), names: cleanNames(p.names), bar: cleanBar(p.bar), ...keepNotes({ ...p.graph, groups: p.groups }) });
}

/** The same project with another id, so both can be kept: every address in it is written over again. Pure. */
export function readdressed(p, id) {
  const old = p.place.id, to = (a) => (a === old || String(a).startsWith(`${old}.`) ? id + a.slice(old.length) : a);
  const { groups, graph, ...rest } = p;
  return { ...rest, id, place: { ...p.place, id }, ...readdressNotes({ groups, graph }, to), wires: p.wires.map((w) => ({ ...w, from: { ...w.from, instance: to(w.from.instance) }, to: { ...w.to, instance: to(w.to.instance) } })),
    ...(p.does ? { does: Object.fromEntries(Object.entries(p.does).map(([k, d]) => [to(k), d.about ? { ...d, about: to(d.about) } : d])) } : {}),
    ...(p.line ? { line: { ...p.line, tracks: p.line.tracks.map((t) => ({ ...t, to: { ...t.to, instance: to(t.to.instance) } })),
      ...(p.line.moments ? { moments: p.line.moments.map((m) => (m.to ? { ...m, to: { ...m.to, instance: to(m.to.instance) } } : m.who ? { ...m, who: to(m.who) } : m)) } : {}),
      ...(p.line.people ? { people: p.line.people.map((d) => ({ ...d, who: to(d.who), ...(d.go?.by ? { go: { ...d.go, by: to(d.go.by) } } : {}) })) } : {}) } } : {}) };
}
/**
 * A project out of a file, which may have come from anybody: { project, left: what was left out, in words } or { project: null, why }. It is another one, with
 * an id of its own. LEFT OUT: a wire to a panel, as that was a panel on somebody else's screen, and an open module's settings, which can hold an address, or
 * code (a shader's). A list taken apart stays: maker_lists.js checks one each time it is used. `may(type)`: whether a module may be opened here. Pure but for the id.
 */
export function fromFile(raw, { id = houseId(), may = () => true } = {}) {
  if (typeof raw?.format === 'string' && /^nimrod\.project\./.test(raw.format) && !known(raw)) return { project: null, why: 'This was made by a newer Module Maker. Reload the page and try again.' };
  const got = readProject(raw);
  if (!got) return { project: null, why: 'There is no project in that file that can be read.' };
  if (got.module && !may(got.module.type)) return { project: null, why: 'That project opens a module that can’t be opened from a file.' };
  const old = got.place.id, here = (a) => OURS.includes(a) || a === old || a.startsWith(`${old}.`), wires = got.wires.filter((w) => here(w.from.instance) && here(w.to.instance));
  const gone = got.wires.length - wires.length, left = [], m = got.module;
  if (gone) left.push(gone === 1 ? 'one wire to a panel' : `${gone} wires to panels`);
  if (m && Object.keys(m.set).length) left.push('the module’s settings');
  const { groups, graph, ...rest } = got;
  return { project: readdressed({ ...rest, ...readdressNotes({ groups, graph }, (a) => (here(a) ? a : null)), wires, ...(m ? { module: { ...m, panel: '', copy: true, set: {} } } : {}) }, id), left };
}

/**
 * Everything in a place that a wire can end on: [{ id: its address, name, kind, room, part, sends, takes }]. `part`: { thing } | { door } | {} for the room.
 * `kind` is what it is, so a wire whose end is gone, or is now something else, can say so and not move to a guess. Pure.
 */
export function endsOfPlace(place, row = null, does = {}) {
  const out = [], put = (id, name, kind, room, part, own, short = name) => { const ports = [...own, ...puzzlePorts(does[id], { button: own.some((p) => p.id === 'pressed') })]; out.push({ id, name, short, kind, room, part, sends: ports.filter((p) => p.direction === 'out'), takes: ports.filter((p) => p.direction === 'in') }); };
  const doors = new Set();
  for (const [letter, r] of Object.entries(place.rooms)) {
    put(`${place.id}.${r.id}`, r.name, 'room', letter, {}, portsOfRoom());
    const size = sizeOf(place, letter), seen = {};
    for (const t of r.things) {
      const label = does[`${place.id}.${r.id}.${t.id}`]?.name || labelOf(t.of, row); seen[label] = (seen[label] || 0) + 1;       // two lamps in a room: "Lamp" and "Lamp 2"
      put(`${place.id}.${r.id}.${t.id}`, `${label}${seen[label] > 1 ? ` ${seen[label]}` : ''} in ${r.name}`, t.of, letter, { thing: t.id }, portsOfThing(t, { size }), `${label}${seen[label] > 1 ? ` ${seen[label]}` : ''}`);
    }
    for (const d of doorsOf(place, letter)) {
      if (doors.has(d.id)) continue;                                                 // one door is in two rooms
      doors.add(d.id); put(`${place.id}.${d.id}`, `${does[`${place.id}.${d.id}`]?.name || 'Door'} in ${r.name}`, 'door', letter, { door: d.id }, portsOfDoor());
    }
  }
  return out;
}
/** The wires that cannot run, and why: Map(linkId -> words). `kindOf(address)` gives what is there now, or null; `has(address, port)` if it still has that. Pure. */
export function brokenWires(wires, kindOf, has = () => true) {
  const out = new Map();
  for (const w of wires) [w.from, w.to].forEach((e, i) => {
    const now = kindOf(e.instance), was = w.was?.[i];
    if (!now) out.set(linkId(w), 'One end is gone.'); else if (was && was !== now) out.set(linkId(w), 'One end is now something else.'); else if (!has(e.instance, e.port)) out.set(linkId(w), 'One end does not do that any more.');
  });
  return out;
}

/**
 * The project, shared. `state` its row; `rootBus` the screen's bus; `panels()` the dashboard's own [{ id, type, name }] and `portsOfPanel(type, id)` their ports.
 */
export function createProject({ state = null, rootBus, panels = () => [], portsOfPanel = () => [], titleOf = (type) => type, brickRow = () => null, clock = () => new Date(), rand = Math.random, setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h), lessMotion = () => false, flashLimit = () => Infinity, apart = '', makeMusic = null }) {
  // `makeMusic(onOver)`: what is heard (maker_music.js createMusic), or null where nothing is.
  // `apart`: one that plays beside others (maker_made.js) has a time of day of its own, or each would hear every one's.
  const placed = (id) => (apart ? `${apart}.${id}` : id), dayAt = placed(DAY);
  let along = 0, upTo = -1, beatAt = 0, slowed = null;        // the line of time while it plays: seconds along it, up to where what happens has happened, when that was last looked at, and how much slower it goes
  let tookBack = false, eye = null;        // tookBack: somebody took the camera back, until it is played again. eye: how the picture says where it is seen from
  const listeners = new Set();        // who shows and says what the line says
  let talking = null;        // the talks of this play (maker_talking.js). While one is up the line stands still
  let music = null;          // the song of this play, made with the first one that is asked for
  let guide = null, offered = false, project = newProject(+clock()), undo = [], redo = [], picked = null, playing = false, now = {}, runner = null, ports = new Map(), offs = [], tick = null, dead = false, mine = '', note = '', inside = null, won = '', deal = {}, trace = null, step = null, began = 0, seen = null, beat = null;       // seen: the moment on the line being looked at.       // deal: each lock's code for this time of playing.   inside: the room being played in, which is not a change to the project
  const subs = new Set(), tell = (what) => { for (const f of [...subs]) { try { f(what); } catch (err) { console.error('module maker: a pane', err); } } };
  const read = () => { try { return state?.get?.() || {}; } catch { return {}; } };
  const newer = () => { const p = read().project; return !!p && ((typeof p.format === 'string' && !known(p)) || isNewer(p.place)); };
  /** Somebody's own things, with this project's drawings beside them: what world_things.js is asked with. */
  const thingRow = () => withDrawings(brickRow(), project);
  /** The address the open module runs under, so wires find it as they find a panel. */
  const moduleAt = () => `${project.place.id}.m`;
  const ends = () => {
    const m = project.module;
    if (!m) return endsOfPlace(project.place, thingRow(), project.does);
    const all = portsOfPanel(m.type);
    return [{ id: moduleAt(), name: `${titleOf(m.type)} here`, kind: `module:${m.type}`, type: m.type, room: project.room, part: {}, sends: all.filter((x) => x.direction === 'out'), takes: all.filter((x) => x.direction === 'in') }];
  };
  const typeAt = (id) => (project.module && id === moduleAt() ? project.module.type : panelOf(id)?.type);
  const panelOf = (id) => panels().find((p) => p.id === id) || null;
  /** Its names, its buttons on the bar, what can be picked in its talks, and its songs. */
  const own = () => [endOfNames(project.names), endOfBar(project.bar), endOfTalks(project.talks), endOfSongs(project.songs)].filter(Boolean);
  /** What the line can reach: everything in the place, and the songs. */
  const lineEnds = () => [...ends(), endOfSongs(project.songs)].filter(Boolean);
  const allEnds = () => [{ id: DAY, name: 'The time of day', kind: DAY, sends: DAY_PORTS, takes: [] }, ...own(), ...ends(),
    ...panels().map((p) => { const all = portsOfPanel(p.type, p.id); return { id: p.id, name: p.name || p.type, kind: `panel:${p.type}`, sends: all.filter((x) => x.direction === 'out'), takes: all.filter((x) => x.direction === 'in') }; })
      .filter((p) => p.sends.length || p.takes.length)];
  const kindOf = (id) => (id === DAY ? DAY : [...own(), ...ends()].find((e) => e.id === id)?.kind || (panelOf(id) ? `panel:${panelOf(id).type}` : null));

  const hasPort = (id, port) => { const e = allEnds().find((x) => x.id === id); return !!e && [...e.sends, ...e.takes].some((p) => p.id === port); };
  const broken = () => brokenWires(project.wires, kindOf, hasPort);

  function load() {
    const kept = read().project;
    if (!kept) return;
    const text = JSON.stringify(kept);
    if (text === mine) return;                        // our own save coming back
    const got = readProject(kept);
    if (!got) { note = newer() ? 'This was saved by a newer Module Maker. Reload the page to open it.' : 'The kept project could not be read. It is put aside when something is changed.'; tell('all'); return; }
    lookOff(); mine = text; project = got; undo = []; redo = []; if (picked && !kindOf(picked)) picked = null;
    if (playing) stop(); else tell('all');
  }
  function save() {
    if (newer()) { note = 'That was not saved: a newer Module Maker saved this project. Reload the page.'; return; }
    const was = read().project;
    mine = JSON.stringify(project);
    try { state?.set?.({ project: JSON.parse(mine), ...(was && !readProject(was) ? { aside: was } : {}) }); } catch (err) { console.error('module maker: save', err); note = 'That could not be saved.'; }
  }
  /** One change somebody made: kept, with the way back. What is picked goes when it is gone. */
  /** No longer looking back at a step of the last play: everything is as the project has it. */
  const lookOff = () => { if (step === null && seen === null) return false; step = null; seen = null; now = {}; inside = null; return true; };
  /** Look back at step `i` of what went along the wires (maker_trace.js), as everything was once it was done, with what it changed picked. Null: no longer. */
  function look(i) {
    if (playing || dead) return;
    const s = i === null ? null : trace?.steps()[i];
    if (!s) { if (lookOff()) tell('all'); return; }
    const e = ends().find((x) => x.id === s.to.instance);
    seen = null; step = i; now = s.after.now; inside = [e?.room, s.after.room].find((r) => r && project.place.rooms[r]) || null; picked = e ? e.id : null; tell('all');
  }
  // ---- the line of time (maker_timeline.js) ----
  /** Everything on the line as it is at a moment, over what is so already. What is gone, or does not have that number any more, is left out. */
  function onLine(s, over = now, at = valueAt) {
    const out = { ...over }, all = lineEnds();
    for (const t of project.line?.tracks || []) if (all.find((e) => e.id === t.to.instance)?.takes.some((p) => p.id === t.to.port && p.class === 'continuous')) out[t.to.instance] = { ...out[t.to.instance], [t.to.port]: at(t.keys, s) };
    return out;
  }
  /** Whether something that happens on the line can reach a light or a color, through the wires too. What is outside this project may be anything, so that counts. */
  function lit(to, seen = new Set()) {
    const key = to.instance === NAMES ? `${NAMES}/${to.port}` : to.instance;
    if (to.instance === SONGS) return false;        // a song is not seen, and one that is over is at least a bar long
    if (to.instance !== NAMES && !to.instance.startsWith(`${project.place.id}.`)) return true;
    if (changesLight(to.port)) return true;
    if (seen.has(key)) return false;
    seen.add(key); return project.wires.some((w) => w.from.instance === to.instance && (to.instance !== NAMES || w.from.port === to.port) && lit(w.to, seen));
  }
  /** How the line plays on this screen: { held: with nothing sliding, limit: flashes a second, lit, slow: how many times slower than it was made }. Asked at every beat, so a setting changed meanwhile counts at once. */
  function pace() {
    const line = project.line || null, { wires } = project, held = lessMotion() === true, limit = flashLimit();
    if (!slowed || slowed.line !== line || slowed.wires !== wires || slowed.held !== held || slowed.limit !== limit) slowed = { line, wires, held, limit, lit, slow: slowFor(line, limit, { held, lit }) };
    return slowed;
  }
  /** Where one that was saved as a module begins, whichever room was being worked on when it was. Play here begins in that room: to try it, somebody should not have to walk there first. */
  const firstRoom = () => Object.keys(project.place.rooms)[0];
  /** Seconds along the line while it plays, between two beats too, or what goes by it would move in twenty steps a second. */
  const soFar = () => along + (talking?.now() ? 0 : Math.max(0, +clock() - beatAt) / 1000 / pace().slow);
  /** The second of the line everybody is at (maker_people.js): now, or the moment being looked at. Null when nobody plays or looks: they are where the place has them. */
  const second = () => (!project.line || project.module || dead ? null : playing ? placeOn(project.line, soFar()) : seen);
  /** Where the picture is seen from by the line, now or at the moment being looked at (maker_camera.js viewAt), or null: it is the picture's own. */
  function view() {
    const line = project.line; if (!line?.views || project.module || dead) return null;
    if (!playing) { const v = seen === null ? null : viewAt(line.views, seen); return v && project.place.rooms[v.room] ? v : null; }
    if (tookBack) return null;
    const s = soFar(), { held } = pace();
    if (!line.again && s >= line.long) return null;
    const v = viewAt(line.views, placeOn(line, s), { held });
    return v && project.place.rooms[v.room] && !(line.again && v.room !== inside) ? v : null;
  }
  /** Look at a moment, with nothing playing: the picture has it. Null: no longer. */
  function seeAt(s) {
    if (playing || dead) return;
    if (s === null) { if (lookOff()) tell('all'); return; }
    if (step !== null) lookOff();
    seen = moment(s, project.line?.long); now = onLine(seen, {}); tell('all');
  }
  /** Something on the line happens. It is written down with what goes along the wires, so somebody can look back at it. */
  function happen(m) {
    const to = m.to || { instance: LINE, port: 'say' }, told = m.talk ? { ...m, title: project.talks?.[m.talk]?.title } : m;
    trace.carry({ link: { from: { instance: LINE, port: String(m.at) }, to }, took: told, gave: told }, () => {
      if (m.talk) { talking?.begin(m.talk); return; }
      if (m.say) { let first = true; const by = (m.who && ends().find((x) => x.id === m.who)?.short) || ''; for (const f of [...listeners]) { try { f(m.say, first, by); } catch (err) { console.error('module maker: saying', err); } first = false; } return; }
      if (to.instance === NAMES) { if (project.names?.[to.port]) callName(rootBus, to.port, { from: LINE, instance: placed(NAMES) }); return; }
      const e = lineEnds().find((x) => x.id === to.instance);
      if (e?.takes.some((p) => p.id === to.port && p.class === 'event')) took(e, to.port, { value: 1 }); else if (e?.sends.some((p) => p.id === to.port)) send(e.id, to.port);
    });
  }
  /** While it plays, once a beat. */
  function runLine() {
    beat = null; if (dead || !playing || !project.line || project.module || talking?.now()) return;
    const t = +clock(), { held, slow } = pace(); along += Math.max(0, t - beatAt) / 1000 / slow; beatAt = t;
    // First what happens, then the numbers: the line has those for as long as it runs, whatever a wire set just now.
    const due = momentsIn(project.line, upTo, along); upTo = along;
    for (const m of due) { happen(m); if (dead || !playing) return; }
    now = onLine(placeOn(project.line, along), now, held ? heldAt : valueAt); if (project.line.tracks.length) { loud(); tell('now'); }       // with none, nothing in the room is changed by the time alone
    if (talking?.now()) return;        // it goes on when they have finished talking
    if (project.line.again || along < project.line.long) beat = setTimer(runLine, BEAT_MS);
  }
  // ---- songs (maker_music.js) ----
  let lacks = '';
  /** How loud the music is now: as the line or a wire last said, or all the way. */
  const loud = () => music?.level(now[SONGS]?.[LOUD] ?? 1);
  function sing(port) {
    if (port === STOP) { music?.stop(); return; }
    const id = Object.keys(project.songs || {}).find((k) => playPort(k) === port); if (!id || !makeMusic) return;
    try { music ||= makeMusic((was) => { if (dead || !playing) return; if (lacks) { lacks = ''; tell('all'); } send(SONGS, songOver(was)); }, (words) => { if (dead || !playing || words === lacks) return; lacks = words; tell('all'); }); loud(); music.play(id, project.songs[id]); } catch (err) { console.error('module maker: a song', err); }
  }
  const startTalks = () => createTalking({ find: (id) => project.talks?.[id] || null,
    onTurn(t) { tell('all'); let first = true; for (const f of [...listeners]) { try { f(t.say, first, t.by, true); } catch (err) { console.error('module maker: a talk', err); } first = false; } },
    onEnd(port) { if (!dead && playing) send(TALKS, port); },
    // On from the second it came up at. Not while the line is in the middle of a beat: that one goes on by itself.
    onDone() { if (dead || !playing) return; beatAt = +clock(); tell('all'); if (beat === null) beat = setTimer(runLine, BEAT_MS); } });
  function change(next, say = '') {
    if (playing || !next) return false;
    const to = stamped({ ...project, ...next });
    if (JSON.stringify(to) === JSON.stringify(project)) return false;
    const at = seen; lookOff(); undo.push(project); if (undo.length > UNDO_MOST) undo.shift(); redo = [];
    project = to; note = say; if (picked && !kindOf(picked)) picked = null;
    // Somebody at a moment on the line stays there: a change to it is seen where it is.
    if (at !== null && project.line) { seen = moment(at, project.line.long); now = onLine(seen, {}); }
    save(); tell('all'); return true;
  }
  function go(from, to, say) { if (playing || !from.length) return false; lookOff(); to.push(project); const was = from.pop(); // A number is not used twice, or a wire kept by Undo would come to work the next thing put in (world_place.js).
    const { at, inside: within } = project.graph || {};      // where the boxes of the picture stand is not a step, so they stay where they are now
    project = stamped({ ...was, ...keepNotes({ in: was.graph?.in, at, inside: within, groups: was.groups }), place: { ...was.place, last: Math.max(lastOf(was.place), lastOf(project.place)) } }); note = say; if (picked && !kindOf(picked)) picked = null; save(); tell('all'); return true; }

  // ---- the picture of the wires ----
  const notes = () => ({ ...project.graph, groups: project.groups || {} });
  /** Its groups and places (node_graph.js). A group made, named, or taken apart is a step to undo. A box moved is kept, and is not one: ten of them would be ten presses. */
  function setNotes(n) {
    if (playing || dead) return false;
    const next = { groups: undefined, graph: undefined, ...keepNotes(n) }, of = (p) => JSON.stringify([p.groups, p.graph?.in]);
    if (of(next) !== of(project)) return change(next);
    project = stamped({ ...project, ...next }); save(); return true;
  }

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
    if (key === SONGS && port !== LOUD) sing(port);
    else if (port === 'unlock') unlock(key);
    else if (port === 'saylater') setNow(key, { later: true });
    else if (port === 'toggle') {
      const t = e.part.thing && project.place.rooms[e.room].things.find((x) => x.id === e.part.thing);
      setNow(key, { on: !(now[key]?.on ?? !t?.off) });
    } else if (EVENTS[port]) {
      const [k, v] = EVENTS[port];
      if (e.part.door) door(e.part.door, v); else setNow(key, { [k]: v });
    // The line has it for as long as it runs. Both would be two values in turn, twenty times a second.
    } else if (Number.isFinite(env.value) && !(beat !== null && trackOf(project.line, { instance: key, port }))) { setNow(key, { [port]: env.value }); if (key === SONGS) loud(); }
  }
  const send = (id, port, value = 1) => ports.get(id)?.emit(port, value) || false;
  /** A door opened or closed, by a wire or by somebody walking into it. It says so once, however it was. */
  function door(id, open) {
    const key = `${project.place.id}.${id}`;
    if (!!now[key]?.open === !!open) return;
    setNow(key, { open: !!open }); send(key, open ? 'opened' : 'closed');
  }
  // ---- locks ----
  const doesOf = (key) => project.does?.[key] || null;
  /** Locked now? A wire that opens a door opens a locked one. */
  const locked = (key) => locks(doesOf(key)) && !now[key]?.unlocked && !now[key]?.open;
  function unlock(key) { if (!playing || !locked(key)) return false; setNow(key, { unlocked: true }); send(key, 'unlocked'); return true; }
  const tryCode = (key, text) => locked(key) && !!doesOf(key).code && cleanCode(text) === codeOf(key) && unlock(key);
  const codeOf = (key) => deal[key] || doesOf(key)?.code || '';
  /** What a thing says, with the code in it when it is a clue. `which` is 'say' or 'later'. */
  function wordsOf(key, which = 'say') {
    const d = doesOf(key), of = d?.about && doesOf(d.about);
    return !d?.[which] ? '' : of?.code ? withCode(d[which], of, codeOf(d.about)) : d[which];
  }
  /** The hints for a lock: somebody's own, then where its clue is, then the answer. */
  function hintsOf(key) {
    const d = doesOf(key); if (!d?.code) return [];
    const at = Object.keys(project.does).find((k) => project.does[k].about === key), clue = at && ends().find((e) => e.id === at);
    const look = clue ? `Look at this: ${clue.name}.` : 'Look around for something that could be a code.';
    return [...(d.hints || []).filter(Boolean), look, `The answer: ${codeWords(d, codeOf(key))}.`];
  }

  function sayDay() {
    const d = clock(), p = ports.get(DAY);
    if (!p) return;
    p.emit('hour', d.getHours() + d.getMinutes() / 60);
    tick = setTimer(() => { if (dead || !playing) return; sayDay(); p.emit('minute', true); }, 60000 - (d.getSeconds() * 1000 + d.getMilliseconds()));
  }
  function play() {
    if (playing || dead) return;
    lookOff(); began = beatAt = +clock(); along = 0; upTo = -1; talking = startTalks(); tookBack = false; trace = createTrace({ state: () => ({ now, room: inside }), seconds: () => Math.max(0, (+clock() - began) / 1000) });
    playing = true; now = Object.fromEntries(Object.entries(project.does || {}).filter(([, d]) => d.hidden).map(([k]) => [k, { shown: false }])); deal = Object.fromEntries(Object.entries(project.does || {}).filter(([, d]) => d.mixed).map(([k, d]) => [k, dealCode(d, rand)])); picked = null; note = ''; won = ''; inside = apart ? firstRoom() : project.room;
    const all = project.module ? [] : ends(), used = new Set(project.wires.flatMap((w) => [w.from.instance, w.to.instance])), bad = broken();
    for (const e of [{ id: DAY, sends: DAY_PORTS, takes: [] }, ...[endOfTalks(project.talks), endOfSongs(project.songs)].filter(Boolean), ...all]) {
      // Everything can send, wired or not: a press costs nothing when nobody listens. It listens only where a wire ends.
      const p = createPorts({ rootBus, instanceId: OURS.includes(e.id) ? placed(e.id) : e.id, manifest: { ports: [...e.sends, ...e.takes] } });
      ports.set(e.id, p);
      if (used.has(e.id)) for (const t of e.takes) offs.push(p.on(t.id, (v, env) => took(e, t.id, env)));
    }
    const ours = project.wires.filter((w) => !bad.has(linkId(w))), wires = apart ? placeWires(ours, apart, OURS) : ours;
    // A button in a panel beside this one is pressed as a switch would press it (screen_links.js does the same for a dashboard's own wires).
    const presses = new Map(wires.filter((w) => w.to.port.startsWith(DO)).map((w) => [`${w.to.instance}/${w.to.port}`, w.to]));
    for (const to of presses.values()) offs.push(rootBus.subscribe(linkTopic(rootBus, to), () => pressIn(rootBus, to.instance, typeAt(to.instance), to.port.slice(DO.length))));
    runner = createLinkRunner({ rootBus, onCarry: trace.carry, store: { all: () => wires }, portsOf: (id) => { const e = allEnds().find((x) => x.id === (OURS.find((o) => placed(o) === id) || id)); return e ? [...e.sends, ...e.takes] : []; } });
    runner.start(); sayDay(); tell('all'); runLine();       // after: the picture has somebody in it first
    send(`${project.place.id}.${project.place.rooms[inside].id}`, 'entered');       // somebody is in the first room as soon as it starts
  }
  function stop() {
    if (!playing) return;
    playing = false; inside = null; won = ''; deal = {}; clearTimer(tick); tick = null; clearTimer(beat); beat = null; talking?.destroy(); talking = null; music?.stop(); lacks = '';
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
  // ---- more than one ----
  /** The others, newest first: [{ id, name }]. A kept one that cannot be read is still listed, so it is not lost without a word. */
  const list = () => Object.entries(read()).filter(([k, v]) => k.startsWith(KEPT) && v && typeof v === 'object').map(([k, v]) => ({ id: k.slice(KEPT.length), name: String(v.name || 'A project').slice(0, 60), ok: !!readProject(v) })).sort((a, b) => (a.id < b.id ? 1 : -1));
  const no = (words) => { note = words; tell('all'); return false; };
  function swap(next) {
    const row = read(), was = row.project;
    if (newer()) return no('A newer Module Maker saved the project that is open. Reload the page first.');
    const good = was ? readProject(was) : null;
    if (good && !row[KEPT + next.id] && list().length >= PROJECTS_MAX) return no(`${PROJECTS_MAX + 1} projects is the most. Delete one first.`);
    if (playing) stop();
    lookOff(); trace = null; project = stamped(next); undo = []; redo = []; picked = null; note = '';
    mine = JSON.stringify(project);
    try { state?.set?.({ project: JSON.parse(mine), ...(good ? { [KEPT + good.id]: was } : was ? { aside: was } : {}), [KEPT + next.id]: null }); } catch (err) { console.error('module maker: save', err); note = 'That could not be saved.'; }
    tell('all'); return true;
  }
  function open(id) {
    const got = readProject(read()[KEPT + id]);
    return got ? swap(got) : no('That one could not be read. It is still kept.');
  }
  /** A module in a project of its own. */
  const openModule = (module, name) => { const m = cleanModule(module); return !!m && swap({ ...newProject(+clock()), name: String(name).slice(0, 60), module: m }); };
  /** A version of this one, in the place of what is here now. One step to undo. False when it can't be read, or nothing is different. */
  function putBack(raw, say) {
    const got = readProject(raw);
    if (!got || got.id !== project.id || JSON.stringify(got) === JSON.stringify(readProject(project))) return false;
    // A number is not used twice, as with Undo.
    return change({ does: undefined, story: undefined, module: undefined, line: undefined, names: undefined, bar: undefined, songs: undefined, drawings: undefined, groups: undefined, graph: undefined, ...got, place: { ...got.place, last: Math.max(lastOf(got.place), lastOf(project.place)) } }, say);
  }
  /** Another one just like this, under its own name, and that one is open. This one is kept as it is. */
  const copyAs = (name) => swap({ ...readdressed(project, houseId(+clock())), name: String(name).slice(0, 60) });
  const setModule = (more, say) => !!project.module && change({ module: cleanModule({ ...project.module, ...more }) }, say);
  /** Its settings, in a copy. `quiet`: the module wrote it itself, which is not a step to undo, and goes on while playing. */
  function moduleSet(patch, { quiet = false } = {}) {
    if (!project.module) return false;
    const set = { ...project.module.set, ...patch };
    let fits = false; try { fits = JSON.stringify(set).length <= SET_MOST; } catch { fits = false; }
    if (!fits) return false;
    if (!quiet) return change({ module: { ...project.module, set } });
    if (JSON.stringify(set) !== JSON.stringify(project.module.set)) { project = { ...project, module: cleanModule({ ...project.module, set }) }; save(); }
    return true;
  }
  /** A new one from a scene to start from. */
  function start(kind, make = STARTS[kind]?.make) {
    const blank = newProject(+clock()), from = make ? make(blank.id) : {};
    return swap({ ...blank, ...from, name: from.name || 'A new project' });
  }
  /** The guide beside the projects (maker_guide.js), as it is kept. `quiet`: nobody is told, for something noticed while drawing. */
  function setGuide(g, quiet = false) {
    guide = g; if (g) offered = true;
    try { state?.set?.({ guide: g, ...(g ? { offered: true } : {}) }); } catch (err) { console.error('module maker: the guide', err); }
    if (!quiet) tell('all');
  }
  /** Whether somebody has been asked if they want a guide. Once they have answered, or started one, they are not asked again. */
  const wasOffered = () => (state ? read().offered === true : offered);
  function noGuide() { offered = true; try { state?.set?.({ offered: true }); } catch (err) { console.error('module maker: the guide', err); } tell('all'); }
  /** Something of it kept beside the projects, or with null taken away (maker_made.js). False, and it says why, when it can't be. */
  function keepBeside(key, value) {
    if (newer()) return no('A newer Module Maker saved the project that is open. Reload the page first.');
    try { state?.set?.({ [key]: value }); } catch (err) { console.error('module maker: save', err); return no('That could not be saved.'); }
    return true;
  }
  const remove = (id) => { if (!read()[KEPT + id]) return false; state?.set?.({ [KEPT + id]: null }); return no('Deleted.') || true; };
  /** One of the others as it is kept, to hold on to before it is deleted, and it put back, under the id its versions are kept by. */
  const keptAs = (id) => read()[KEPT + id] || null;
  function bringBack(id, raw) {
    if (!raw || project.id === id || read()[KEPT + id]) return no('That one is here already.');
    if (list().length >= PROJECTS_MAX) return no(`${PROJECTS_MAX + 1} projects is the most. Delete one first.`);
    return keepBeside(KEPT + id, raw) && (no('It is back, under Your others.') || true);
  }
  /** Once what is kept has come, and is known to be the last of it: true, or false when it could not be asked. */
  const ready = Promise.resolve(state?.load?.()).then(() => (state?.answered ? state.answered() : true)).catch(() => false);

  const offRow = state?.subscribe?.(load);
  load();
  return {
    get: () => project, room: () => inside || project.room, picked: () => picked, playing: () => playing, note: () => note, nowIn, ends, allEnds, kindOf,
    placed, broken, thingRow, status: () => runner?.status() || [], canUndo: () => !playing && undo.length > 0, canRedo: () => !playing && redo.length > 0,
    pick(id) { if (picked === id) return; picked = id && kindOf(id) ? id : null; tell('pick'); },
    /** Which room is looked at. Kept with the project, but not a step to undo. */
    enter(letter) {
      if (!project.place.rooms[letter] || letter === (inside || project.room)) return;
      picked = null; lookOff();
      if (playing) inside = letter; else { project = { ...project, room: letter }; save(); }
      tell('all');
      if (playing) send(`${project.place.id}.${project.place.rooms[letter].id}`, 'entered');
    },
    /** What it starts with is not a step somebody took: nothing to undo, and nothing to say about it. */
    settled() { undo = []; redo = []; note = ''; tell('all'); },
    guide: () => (state ? read().guide || null : guide), setGuide, wasOffered, noGuide, keepBeside, kept: read,
    change, notes, setNotes, undo: () => go(undo, redo, 'Undone.'), redo: () => go(redo, undo, 'Done again.'), addWire,
    dropWire: (id) => change({ wires: project.wires.filter((w) => linkId(w) !== id) }, 'Removed.'),
    play, stop, look, looking: () => step, seeAt, seen: () => seen, pace, view, second, firstRoom, takeView() { tookBack = true; }, setEye(f) { eye = f; }, eye: () => eye?.() || null, onWords(f) { listeners.add(f); return () => listeners.delete(f); }, happened: () => trace?.steps() || null, send, door, does: doesOf, locked, unlock, tryCode, codeOf, wordsOf, hintsOf, won: () => won,
    /** The talk that is up: { say, by, choices, end }, or null. What is picked in it, and out of it. */
    talk: () => talking?.now() || null, tellTalk: (i) => !!talking?.choose(i), leaveTalk: () => !!talking?.leave(),
    /** Talks that were taken apart here and kept as projects of their own: [{ name, talk }]. */
    madeTalks: () => list().map(({ id, name }) => ({ name, talk: cleanTalk(keptAs(id)?.module?.list) })).filter((t) => t.talk),
    /** Which of its songs plays, or null. Whether the project would still fit in its row with this in it. */
    song: () => music?.now() || null, /** What the song that plays has that is not on this device, in words, or ''. */ lacks: () => lacks, lineEnds, fits(more) { try { return JSON.stringify({ ...read(), project: { ...project, ...more } }).length < ROW_LETTERS; } catch { return false; } },
    /** Out of the last door. It goes on being played, so Stop still puts everything back. */
    finish(words) { if (!playing || won) return; won = words || 'You got out!'; tell('all'); },
    /** What a thing says and what locks it, changed: `more` is { say?, later?, code?, locked?, hidden?, kind?, mixed?, about?, hints? }. */
    setDoes(key, more) { const { [key]: had, ...rest } = project.does || {}, one = cleanOne({ ...had, ...more }); return change({ does: Object.keys(one).length ? { ...rest, [key]: one } : rest }); },
    tell: (words) => { note = words; tell('all'); }, list, open, start, remove, keptAs, bringBack, putBack, copyAs, takeIn: (next) => swap(next), rename: (name) => { const v = String(name || '').trim().slice(0, 60); return !!v && change({ name: v }); }, canFinish: () => (project.module ? null : canFinish(project)), openModule, setModule, moduleSet, moduleAt, setStory: (v) => change({ story: cleanStory(v) }), ready, subscribe(f) { subs.add(f); return () => subs.delete(f); },
    destroy() { if (dead) return; stop(); dead = true; music?.destroy(); try { offRow?.(); } catch { /* gone */ } subs.clear(); },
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
