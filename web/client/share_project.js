// share_project.js - A MODULE MAKER PROJECT AS A FILE TO GIVE SOMEBODY (row 2.878, beta): what goes in it, what is said about it first, and what is done with one that comes in. No page.
//
// Mike, 2026-12-29: "it should be the exact game"; "anything anyone makes can be modded and changed".
//
// CHECKED FIRST: share_file.js is the site's file for this, with a row for each kind of thing. This is the row for a project. maker_project.js fromFile already made a project from anybody
// safe, and is used both ways: what is written has been through it too, so somebody's own panels and settings are left out before the file is made, not only when it is opened.
//
//   { project, models: [brick builds], sounds: [synth sounds], kits: [drum kits], brought: [{ id, name, scale }] }
//
//   WHAT A PROJECT ONLY NAMES GOES WITH IT: brick models and sounds somebody made are kept beside their projects, and without them whoever opens the file would see gaps, and hear another
//   instrument. A MODEL BROUGHT IN FROM A FILE is that file, on one device: `brought` names them, and the files go beside this in a zip (share_zip.js), when somebody lets them.
//   LEFT OUT, AND SAID: a recording on a drum pad. It may be somebody's voice, and whether one may ever go along is not decided. Whoever opens it finds that pad silent.
//
//   *** IT IS SAID BEFORE IT IS SAVED. *** `insideOf` says in words what is in it, and `wordsIn` is every word somebody typed. A lock's code is in the file for anybody who looks.
//
//   *** NOTHING IN A FILE IS RUN, FETCHED, OR FOLLOWED. *** Each part goes through its own checker, which hands back a clean copy. `about` is for a person, or an AI, who reads the file. It is made
//   here from the project, and what a file has there is not read back.
import { fromFile, readdressed, endsOfPlace, DAY, DAY_PORTS, ROW_LETTERS } from './maker_project.js';
import { houseId } from './world_place.js';
import { BUILD_PREFIX, modelById } from './brick_models.js';
import { newId as newBuildId, normalizeBuild } from './brick_builder.js';
import { SOUND_PREFIX, savedSounds, savedKits } from './sound_names.js';
import { KIT_PREFIX, normalizeKit } from './drum_kits.js';
import { normalizePatch } from './synth.js';
import { endOfNames } from './maker_names.js';
import { endOfBar } from './maker_bar.js';
import { endOfTalks } from './maker_talking.js';
import { endOfSongs } from './maker_music.js';
import { codeWords } from './maker_puzzles.js';
import { wireSentence } from './wires.js';
import { renumbered, typedIn, withDrawings } from './maker_drawings.js';

export const PROJECT_MOST = 1000000;     // letters, as save_as.js FILE_MOST: a version of a project may be no longer than that either
export const PARTS_MOST = 100;           // of each: models, sounds, and kits. More than anybody would put in one project. A guess
const IN_FILE = 'shared';                // the project's id in a file: its own has the time it was made in it, and it is given another when it is opened
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v), J = JSON.stringify;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listed = (all, most = 12) => { const some = all.slice(0, most).map((x) => `“${x}”`); return all.length > most ? `${some.join(', ')}, and ${all.length - most} more` : some.length > 2 ? `${some.slice(0, -1).join(', ')}, and ${some.at(-1)}` : some.join(' and '); };

/** Every string in it, by what `f` gives back for it: the same thing with those changed. */
const eachWord = (v, f) => (typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map((x) => eachWord(x, f)) : plain(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, eachWord(x, f)])) : v);
/** Every instrument named in the songs, changed. Only `sound` is one: a song called "mine:a" stays that. */
const eachSound = (v, f) => (Array.isArray(v) ? v.map((x) => eachSound(x, f)) : plain(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'sound' && typeof x === 'string' ? f(x) : eachSound(x, f)])) : v);
const MOVE = /^(m-[\w-]{1,60})\.(\d{1,4})$/;             // a movement of a model that was brought in (models_kept.js movesFor)
const BRICK = /^brick:([\w-]{1,40})$/, MINE = /^mine:([\w-]{1,80})$/, KIT = /^kit:([\w-]{1,40})$/;
const ofIn = (project) => { const out = []; eachWord(project.place, (s) => { out.push(s); return s; }); return out; };
const soundsIn = (project) => { const out = new Set(); eachSound(project.songs || {}, (s) => { out.add(s); return s; }); return out; };
const found = (list, re) => [...new Set([...list].map((s) => re.exec(s)?.[1]).filter(Boolean))];
const noFiles = (kit) => ({ ...kit, pads: kit.pads.map((p) => (p?.file ? null : p)) });

/** The models brought in from files that a project shows, or takes a movement from: their ids. Pure. */
export const broughtIn = (project) => [...new Set([...found(ofIn(project), MINE), ...found([...ofIn(project), ...(project.line?.people || []).map((d) => d.move || '')], MOVE)])];
/** With the ids of those changed. Pure. */
export function rebrought(project, to) {
  const id = (x) => to.get(x) || x, line = project.line, moved = (w) => { const m = MOVE.exec(w); return m ? `${id(m[1])}.${m[2]}` : w; };
  return { ...project, place: eachWord(project.place, (w) => { const m = MINE.exec(w)?.[1]; return m ? `mine:${id(m)}` : moved(w); }),
    ...(line?.people ? { line: { ...line, people: line.people.map((d) => (d.move ? { ...d, move: moved(d.move) } : d)) } } : {}) };
}

/**
 * A project and what it names, ready for a file: { raw, left: what can't go with it, in words }. `bricks` and `sounds`: the rows somebody's own are kept in. `brought`: the models from
 * files that go along, [{ id, name, scale }], in the order their files are in the zip. In the file each has a number for a name: its own id says whose device it was on. Pure.
 */
export function packProject(all, { bricks = {}, sounds = {}, brought = [] } = {}) {
  const goes = new Map(brought.map((m, i) => [m.id, `m-${i + 1}`])), stays = broughtIn(all).filter((id) => !goes.has(id)), project = renumbered(rebrought(all, new Map([...goes, ...stays.map((id, i) => [id, `m-out${i + 1}`])])));
  const left = [], models = found(ofIn(project), BRICK).map((id) => modelById(id, bricks)).filter((m) => m?.own).map((m) => m.build);
  const files = stays.length; if (files) left.push(count(files, 'model you brought in from a file', 'models you brought in from files'));
  const names = soundsIn(project), kits = found(names, KIT).map((id) => savedKits(sounds).find((k) => k.id === id)).filter(Boolean);
  const pads = kits.flatMap((k) => k.pads).filter((p) => p?.file).length; if (pads) left.push(count(pads, 'recording on a drum pad', 'recordings on drum pads'));
  for (const k of kits) for (const p of k.pads) if (p?.tone) names.add(p.tone);
  const patches = found(names, MINE).map((id) => savedSounds(sounds).find((s) => s.id === id)).filter(Boolean);
  if ([models, kits, patches].some((l) => l.length > PARTS_MOST)) left.push(`any models or sounds past the first ${PARTS_MOST}`);
  const got = fromFile(project, { id: IN_FILE }); if (got.project) left.push(...got.left);
  return { raw: { project, models, sounds: patches, kits: kits.map(noFiles), brought: brought.map((m, i) => ({ id: `m-${i + 1}`, name: m.name, scale: m.scale })) }, left };
}

const cleanBrought = (list) => (Array.isArray(list) ? list : []).slice(0, PARTS_MOST).filter((m) => plain(m)).map((m, i) => ({ id: `m-${i + 1}`, name: String(m.name || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 60) || 'A model', scale: m.scale > 0 && m.scale <= 1 ? m.scale : 1 }));
const cleaned = (list, clean) => { const out = [], seen = new Set(); for (const x of (Array.isArray(list) ? list : []).slice(0, PARTS_MOST)) { const c = clean(x); if (c && !seen.has(c.id)) { seen.add(c.id); out.push({ ...c, updated: 0 }); } } return out; };
/** The row for share_file.js. `may(type)`: whether a module may be opened here from a file. */
export const projectKind = ({ may = () => true } = {}) => ({
  noun: 'project', most: PROJECT_MOST, nameOf: (t) => t.project.name,
  readMe: 'This is a project from Nimrod’s Module Maker. To play it or change it, go to https://nimrodecosystem.com/modules?m=module_maker , press Projects, and press "Choose a file". It opens as a copy that is yours. '
    + 'Under "about" is what is in it, in words. The project itself is under "thing", and it is only data: nothing in it is a program.',
  about: aboutProject,
  read(raw) {
    const got = fromFile(raw?.project, { id: IN_FILE, may });
    if (!got.project) return { thing: null, problems: [got.why], advice: [] };
    return { thing: { project: got.project, models: cleaned(raw.models, normalizeBuild), sounds: cleaned(raw.sounds, normalizePatch), kits: cleaned(raw.kits, (k) => { const c = normalizeKit(k); return c && noFiles(c); }), brought: cleanBrought(raw.brought) }, problems: [], advice: got.left };
  },
});

/**
 * One that was opened, to be kept here: { project, bricks, sounds }, the last two what to put in those rows. Null with `why` when there is no room.
 * NOTHING SOMEBODY HAS IS WRITTEN OVER: a model with the same id that is not the same model is given another id, and one that is the same is not kept twice.
 */
export function unpackProject(thing, { bricks = {}, sounds = {}, id = houseId() } = {}) {
  const bare = (x) => J({ ...x, id: '', updated: 0 });
  /** `clean`: what is kept here, read the way the file's is, or an older one would look like another. */
  const keep = (list, row, prefix, fresh, clean) => {
    const to = new Map(), put = {};
    for (const x of list) {
      const had = Object.hasOwn(row, prefix + x.id) && row[prefix + x.id] ? clean(row[prefix + x.id]) : null;
      if (had && bare(had) === bare(x)) continue;
      const as = had || /^base-|^__/.test(x.id) ? fresh() : x.id;
      if (as !== x.id) to.set(x.id, as);
      put[prefix + as] = { ...x, id: as, updated: Date.now() };
    }
    return { to, put };
  };
  let n = 0; const fresh = (c) => () => `${c}${Date.now().toString(36)}${(n += 1).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const b = keep(thing.models, bricks, BUILD_PREFIX, () => newBuildId(), normalizeBuild), s = keep(thing.sounds, sounds, SOUND_PREFIX, fresh('s'), normalizePatch);
  const toned = thing.kits.map((k) => ({ ...k, pads: k.pads.map((p) => { const mine = p?.tone && MINE.exec(p.tone)?.[1]; return mine && s.to.has(mine) ? { ...p, tone: `mine:${s.to.get(mine)}` } : p; }) }));
  const k = keep(toned, sounds, KIT_PREFIX, fresh('k'), normalizeKit), put = { ...s.put, ...k.put };
  if (J({ ...bricks, ...b.put }).length > ROW_LETTERS || J({ ...sounds, ...put }).length > ROW_LETTERS) return { project: null, why: 'There is no room here for the models and sounds that come with it.' };
  let p = readdressed(thing.project, id);
  p = { ...p, place: eachWord(p.place, (w) => { const is = BRICK.exec(w)?.[1]; return is && b.to.has(is) ? `brick:${b.to.get(is)}` : w; }) };
  if (p.songs) p = { ...p, songs: eachSound(p.songs, (w) => { const m = MINE.exec(w)?.[1], q = KIT.exec(w)?.[1]; return m && s.to.has(m) ? `mine:${s.to.get(m)}` : q && k.to.has(q) ? `kit:${k.to.get(q)}` : w; }) };
  return { project: p, bricks: b.put, sounds: put };
}

// ---- in words ----
const rowOf = (thing) => Object.fromEntries(thing.models.map((m) => [BUILD_PREFIX + m.id, m]));
const pagesOf = (talk) => Object.values(talk.nodes || {});
const saidIn = (n) => (typeof n.say === 'string' ? [n.say] : (n.say || []).map((x) => x[1]));
/** Every word somebody may have typed that is in it: [[what it is, the words]]. Pure. */
export function wordsIn(thing) {
  const p = thing.project, out = [], put = (what, ...all) => { for (const w of all) if (typeof w === 'string' && w.trim()) out.push([what, w]); };
  put('The name', p.name); put('Said when Play starts', p.story); if (p.place.name !== p.name) put('The place', p.place.name);
  for (const r of Object.values(p.place.rooms)) put('A room', r.name);
  for (const d of Object.values(p.does || {})) { put('A name', d.name); put('Something it says', d.say, d.later, d.shut); put('A hint', ...(d.hints || [])); }
  for (const m of p.line?.moments || []) put('Said on the line of time', m.say);
  for (const t of Object.values(p.talks || {})) { put('A talk', t.title); for (const n of pagesOf(t)) { put('Said in a talk', ...saidIn(n)); put('A choice in a talk', ...(n.choices || []).map((c) => c.label)); } }
  for (const n of Object.values(p.names || {})) put('A name for wires', n?.label);
  for (const b of p.bar || []) put('A button', b.label);
  for (const g of Object.values(p.groups || {})) put('A group', g.name);
  for (const w of p.place.routes || []) put('A route', w.name);
  for (const s of Object.values(p.songs || {})) { put('A song', s.name); put('A row in a song', ...s.rows.map((r) => r.name)); put('A clip', ...Object.values(s.clips).map((c) => c.name)); }
  for (const d of Object.values(p.drawings || {})) put('In a drawing', ...typedIn(d));
  put('A model from a file', ...thing.brought.map((m) => m.name)); put('A model you built', ...thing.models.map((m) => m.name)); put('A sound you made', ...thing.sounds.map((s) => s.name)); put('A drum kit you made', ...thing.kits.map((k) => k.name));
  for (const k of thing.kits) put('A drum pad', ...k.pads.map((q) => q?.name));
  // And whatever else reads like words, wherever it is: a game or a story that was taken apart, a group in a module that was looked into, who speaks in a talk. FOR naming each of those here too:
  // a better label. AGAINST, and it won: the next thing a project can hold would be left off this list until somebody remembered it, and this list is what a person goes by.
  // A drawing's lines are numbers with letters among them, and all that is typed in one is listed above.
  const seen = new Set(out.map(([, w]) => w)), { map: _, ...place } = p.place, { drawings: __, ...rest } = p;
  eachWord({ ...thing, project: { ...rest, place } }, (w) => { if (/\s|\p{Lu}\p{Ll}/u.test(w.trim()) && !seen.has(w)) { seen.add(w); put('Also in it', w); } return w; });
  return out;
}
/** What is in it, for whoever is about to give it away: sentences. `left`: from packProject. Pure. */
export function insideOf(thing, left = []) {
  const p = thing.project, rooms = Object.values(p.place.rooms), things = rooms.reduce((n, r) => n + r.things.length, 0), does = Object.values(p.does || {}), out = [];
  const codes = does.filter((d) => d.code), typed = wordsIn(thing).length;
  if (p.module) out.push(`The module it opens${p.module.list ? ', and the game or story you changed in it' : ''}.`);
  else out.push(`${count(rooms.length, 'room')}, ${count(things, 'thing')}, and ${count(p.wires.length, 'wire')}.`);
  out.push(`Everything you typed: ${count(typed, 'name or sentence', 'names and sentences')}. You can read them all below. If a real name is in there, it goes in the file.`);
  if (codes.length) out.push(`${count(codes.length, 'lock code')}. Somebody who opens the file as text can read ${codes.length === 1 ? 'it' : 'them'}.`);
  const named = (o, one, many) => { if (o.length) out.push(`${count(o.length, one, many)}: ${listed(o)}.`); };
  named(Object.values(p.songs || {}).map((s) => s.name), 'song'); named(Object.values(p.talks || {}).map((t) => t.title), 'talk'); named(Object.values(p.drawings || {}).map((d) => d.name), 'drawing');
  named(thing.models.map((m) => m.name), 'model you built', 'models you built'); named(thing.sounds.map((s) => s.name), 'sound you made', 'sounds you made'); named(thing.kits.map((k) => k.name), 'drum kit you made', 'drum kits you made');
  if (thing.brought.length) out.push(`${count(thing.brought.length, 'model you brought in from a file', 'models you brought in from files')}: ${listed(thing.brought.map((m) => m.name))}. The files go along as they are, with anything their maker wrote in them. If somebody else made them, check that you may pass them on.`);
  if (left.length) out.push(`Not in it: ${left.join(', ')}. Whoever opens it won’t have ${left.length === 1 && /^1 |^one /.test(left[0]) ? 'that' : 'those'}.`);
  out.push('Nothing else about you is in it: not your login, your other projects, or anything on your screens.');
  return out;
}

/** What is in it, line by line, for a person or an AI who reads the file: what is there, what each wire does, and what can be changed. Made from a clean copy. Pure. */
export function aboutProject(thing) {
  const p = thing.project, does = p.does || {}, out = [], row = withDrawings(rowOf(thing), p), places = p.module ? [] : endsOfPlace(p.place, row, does);
  const ends = [{ id: DAY, name: 'The time of day', kind: DAY, sends: DAY_PORTS, takes: [] }, endOfNames(p.names), endOfBar(p.bar), endOfTalks(p.talks), endOfSongs(p.songs), ...places].filter(Boolean);
  out.push(`“${p.name}”.${p.story ? ` When Play starts it says: “${p.story}”` : ''}`);
  if (p.module) out.push(`It opens the module "${p.module.type}"${p.module.list ? ', with a changed copy of what that plays under project.module.list' : ''}.`);
  for (const r of p.module ? [] : Object.values(p.place.rooms)) {
    const inIt = places.filter((e) => e.id.startsWith(`${p.place.id}.${r.id}.`) && e.part.thing);
    out.push(`Room “${r.name}”: ${inIt.length ? inIt.map((e) => `${e.short} (${e.id})`).join(', ') : 'nothing in it'}.`);
  }
  for (const e of places) {
    const d = does[e.id]; if (!d) continue;
    const is = [d.hidden && 'is hidden when Play starts', d.say && `says “${d.say}”`, d.later && `later says “${d.later}”`, d.shut && `says “${d.shut}” while it is locked`, d.code && (d.mixed ? `has a new code of ${d.code.length} each time` : `opens with ${d.kind ? codeWords(d, d.code) : d.code}`), d.locked && 'is locked until a wire opens it', d.about && `is a clue for ${places.find((x) => x.id === d.about)?.name || d.about}`].filter(Boolean);
    if (is.length) out.push(`${e.name} (${e.id}) ${is.join(', ')}.`);
  }
  for (const w of p.wires) out.push(`Wire: ${wireSentence(w, ends)}`);
  if (p.line) {
    const at = (e) => { const x = ends.find((y) => y.id === e.instance); return `“${x?.takes.find((q) => q.id === e.port)?.label || e.port}” in ${x?.name || e.instance}`; };
    out.push(`The line of time is ${count(p.line.long, 'second')} long${p.line.again ? ', and goes round' : ''}.`);
    for (const m of p.line.moments || []) out.push(`At ${count(m.at, 'second')}: ${m.say ? `“${m.say}” is said` : m.talk ? `the talk “${p.talks?.[m.talk]?.title || m.talk}” begins` : `${at(m.to)} happens`}.`);
    for (const t of p.line.tracks) out.push(`${at(t.to)} changes over time, at ${t.keys.map(([s, v]) => `${s} s: ${v}`).join(', ')}.`);
  }
  out.push('What can be changed, under "thing": every name and every sentence; "place.rooms" has each thing with where it stands (x, z, turn, size) and its look (mat, hue); "does" has what a thing says, its code, and its hints, by its address; "wires" goes from what one thing sends to what another takes; "line" is what happens at which second.');
  out.push('An address is the place, the room, and the thing, with dots between. Keep addresses as they are, and give a new thing a number that has not been used in the place.');
  const kinds = new Map(); for (const e of ends) { const says = `sends ${e.sends.map((q) => q.id).join(', ') || 'nothing'}; takes ${e.takes.map((q) => q.id).join(', ') || 'nothing'}`; kinds.set(says, [...(kinds.get(says) || []), e.short || e.name]); }
  for (const [says, who] of kinds) out.push(`For wires, ${[...new Set(who)].slice(0, 12).join(', ')}: ${says}.`);
  out.push('Nimrod checks the file when it is opened, and leaves out what it does not know.');
  return out;
}
