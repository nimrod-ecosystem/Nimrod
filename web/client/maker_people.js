// maker_people.js — WHAT PEOPLE DO ON THE LINE OF TIME: at a second, somebody sets off for a place, or begins a movement (row 2.878, beta). No picture, no clock.
//
// Checked first (register.py --find route walk movement): place_routes.js has where somebody is on their way, and at which moment, through the doors and round the furniture, and it
// is used here as it is: each walk is a route with two points, gone once. movement_list.js has every movement. New here: which of them at which second, one after the other.
//
//   line.people: [{ at: second, who: its address, go: { room: letter, x, z, by?: the address of what they go to } }, { at: second, who, move: a movement's id, or '' to stand still }]
//   What somebody says is one of the line's moments, with `who` (maker_timeline.js).
//
//   WHERE THEY ARE COMES FROM THE SECOND, never from the one before, so a slow computer, a look at any moment, and two screens all have them in the same place.
//   SET OFF AGAIN before they are there: they go on from where they are. Nowhere to walk to it: they stay, and the page says so.
//   LESS MOTION: nobody walks. They are where they were until the second they would have come, and then they are there.
import { moment } from './maker_timeline.js';
import { trackOf, whereAt } from './place_routes.js';
import { STROLL } from './world_place.js';
import { poseOf } from './world_room3d.js';
import { paperOf } from './world_things.js';
import { ourMovements, catCan, canGoOnTop } from './movement_list.js';
import { PAPER, STEPS } from './cast_paper.js';

export const PEOPLE_MOST = 100;       // some ten things each for ten people. A guess
const ADDRESS = /^[\w.-]{1,120}$/, num = Number.isFinite, tidy = (v) => Math.round(Math.min(50, Math.max(-50, v)) * 100) / 100;
function cleanOne(d) {
  if (!d || !num(d.at) || !ADDRESS.test(d.who || '')) return null;
  const at = moment(d.at), { who, go } = d;
  if (go) return /^\w{1,8}$/.test(go.room || '') && num(go.x) && num(go.z) ? { at, who, go: { room: go.room, x: tidy(go.x), z: tidy(go.z), ...(ADDRESS.test(go.by || '') ? { by: go.by } : {}) } } : null;
  return typeof d.move === 'string' && /^[\w.-]{0,80}$/.test(d.move) ? { at, who, move: d.move } : null;
}
const same = (a, b) => a.at === b.at && a.who === b.who && !a.go === !b.go;
/** As kept, made safe and in order: at one second somebody sets off once, and begins one movement. The later one counts. Always a list. Pure. */
export function cleanPeople(raw) {
  const out = [];
  for (const x of Array.isArray(raw) ? raw : []) { const d = cleanOne(x), i = d ? out.findIndex((o) => same(o, d)) : -1; if (i >= 0) out[i] = d; else if (d && out.length < PEOPLE_MOST) out.push(d); }
  return out.sort((a, b) => a.at - b.at);
}
/** With this in it: { people, i: where it is }, or null when there is no room or it is nothing. Pure. */
export function putDoing(people, d) {
  const made = cleanOne(d); if (!made) return null;
  const next = cleanPeople([...(people || []), made]), i = next.findIndex((x) => same(x, made));
  return i < 0 ? null : { people: next, i };
}
/** Number `i` changed. Null when somebody does something of that kind at that second already. Pure. */
export function changeDoing(people, i, change) {
  const old = people?.[i], made = old && cleanOne({ ...old, ...change });
  return !made || people.some((x, n) => n !== i && same(x, made)) ? null : putDoing(people.filter((_, n) => n !== i), made);
}

/** What somebody can do, for a list to pick from: [{ id, name }] by name. Not the ones that go across a stage: here they walk. */
export function movesFor(paper) {
  const cat = !!PAPER.find((p) => p.id === paper)?.cat;
  return ourMovements().filter(({ motion: m }) => m.target === 'body' && m.id !== 'walk' && !m.tags.includes('piece') && !(m.tracks?.root?.x || []).some(([, v]) => Math.abs(v) > 60) && (cat ? catCan(m) : !m.tags.includes('cat')))
    .map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}
const MOVES = new Map(ourMovements().map((r) => [r.id, r.motion]));
/** Wide enough for the drawing's shoulders, and a person's height. The stand is smaller. */
const WHO = Object.freeze({ wide: 0.44, tall: 1.3 });
/** How long somebody's mouth moves: 0.35 s to a word, near how fast people talk, and never so short that it is missed. */
const talkFor = (say) => Math.max(1.5, say.split(/\s+/).length * 0.35);

/**
 * Everybody the line has something for, worked out once for a place and a line: a Map of address -> { who, thing, paper, home: { room, at }, walks, moves, says }. A walk is
 * { d, at, from, track, long, lost: no way there }. `maker` world_things.js createMaker's. Pure.
 */
export function workOut(place, line, maker) {
  const out = new Map(), people = line?.people || [], says = (line?.moments || []).filter((m) => m.who && m.say), walk = new Set(people.filter((d) => d.go).map((d) => d.who));
  if (!people.length && !says.length) return out;
  const address = (r, t) => `${place.id}.${r.id}.${t.id}`;
  // Whoever walks is not in anybody's way: they may be gone from there by then.
  const clear = { ...place, rooms: Object.fromEntries(Object.entries(place.rooms).map(([k, r]) => [k, { ...r, things: r.things.filter((t) => !walk.has(address(r, t))) }])) };
  for (const [room, r] of Object.entries(place.rooms)) for (const thing of r.things) {
    const who = address(r, thing), paper = paperOf(thing.of), mine = people.filter((d) => d.who === who);
    if (!paper || thing.wall || (!mine.length && !says.some((m) => m.who === who))) continue;
    const p = { who, thing, paper, home: { room, at: [thing.x, thing.y, thing.z] }, walks: [], moves: mine.filter((d) => !d.go), says: says.filter((m) => m.who === who) };
    for (const d of mine) {
      if (!d.go) continue;
      const from = onWay(p, d.at), here = place.rooms[from.room], there = place.rooms[d.go.room];
      const track = there && trackOf(clear, { go: 'once', speed: STROLL, who: null, points: [{ room: here.id, x: from.at[0], y: from.at[1], z: from.at[2] }, { room: there.id, x: d.go.x, z: d.go.z }] }, maker, { who: { ...WHO, tall: WHO.tall * thing.size, wide: WHO.wide * thing.size } });
      const ok = !!track?.steps.length && !track.missed.length; p.walks.push({ d, at: d.at, from, track: ok ? track : null, long: ok ? track.long : 0, lost: !ok });
    }
    out.set(who, p);
  }
  return out;
}
const lastBy = (list, s) => { let i = -1; while (i + 1 < list.length && list[i + 1].at <= s) i += 1; return i; };
function onWay(p, s) {
  for (let i = lastBy(p.walks, s); i >= 0; i--) { const w = p.walks[i]; if (w.lost) continue; const at = whereAt(w.track, s - w.at); return { room: at.room, at: at.at, moving: at.moving && s - w.at < w.long, turn: at.turn }; }
  return { ...p.home, moving: false };
}
/** The same with nobody walking: where they last came to before they set off again. */
function thereYet(p, s) {
  const real = p.walks.filter((w) => !w.lost);
  for (let i = lastBy(real, s); i >= 0; i--) { const w = real[i]; if (Math.min(s, real[i + 1]?.at ?? Infinity) - w.at >= w.long) { const at = whereAt(w.track, w.long); return { room: at.room, at: at.at, moving: false }; } }
  return { ...p.home, moving: false };
}
/** Where somebody is at a second of the line, and how they stand: { room, at, moving, turn, how }, `how` as cast_paper.js has it. `turn`: the way they walked last, for one with a 3D body; not there until they have. Pure. */
export function whereIs(p, s, { held = false } = {}) {
  const w = held ? thereYet(p, s) : onWay(p, s), d = p.moves[lastBy(p.moves, s)], m = d && MOVES.get(d.move), into = d ? s - d.at : 0, long = m ? m.duration / 1000 : 1;
  const say = p.says[lastBy(p.says, s)], talk = !!say && s - say.at < talkFor(say.say), how = {}, step = (t) => Math.floor((t % 1) * STEPS) % STEPS;
  if (w.moving) how.walk = step(s / (MOVES.get('walk').duration / 1000));
  // One that is made once is over after its time. On a walk, only what leaves the legs alone: a wave, a nod.
  if (m && (m.loop || into < long) && (!w.moving || canGoOnTop(m))) Object.assign(how, { move: m.id, n: held ? Math.floor((m.still || 0) * STEPS) % STEPS : step(into / long) });
  if (talk) how.talk = held || Math.floor((s - say.at) * 4) % 2 === 0 ? 1 : 0;       // four times a second open or shut, as talking looks
  return { ...w, how };
}
/** Where somebody goes to be at something: { room, x, z, by }. `end` one of maker_project.js ends(). They stop at the nearest floor to it. Null for what is nowhere. Pure. */
export function goalOf(place, end, size, doors) {
  const r = place.rooms[end?.room]; if (!r) return null;
  const spot = (at) => ({ room: end.room, x: tidy(at[0]), z: tidy(at[2]), by: end.id });
  if (end.part.door) { const at = doors(end.room, end.part.door); return at && spot(at); }
  const t = end.part.thing && r.things.find((x) => x.id === end.part.thing);
  return end.part.thing ? t ? spot(poseOf(size(end.room), t).at) : null : spot([0, 0, 0]);
}
