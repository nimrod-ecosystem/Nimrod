// maker_puzzles.js — A THING THAT SAYS SOMETHING, AND A THING THAT IS LOCKED, for anything in a Module Maker project (row 2.878).
//
// Checked first (register.py --find puzzle lock code): escape_design.js has seventeen kinds of furniture with six kinds of lock, each its own kind of
// piece. puzzle_lock.js hides a panel. Neither can be put on a chair somebody chose. Two small parts can, and wires join them to everything else:
//   say     words shown when it is pressed, or what is inside once it is open
//   code    up to eight letters and numbers that open it
//   locked  a door with no code: something has to open it by a wire
//   later   what it says instead, once a wire has told it to: somebody who has been helped says something else
//   hidden  not there when Play starts, until a wire shows it
//   kind    the code is pictures, colors, levers, or a safe's dial (safe_dial.js, turned and set one number at a time): each part of `code` is then a number into FACES[kind].faces
//   mixed   another code of the same length every time Play is pressed (what is kept only says how long)
//   about   the address of the lock this is a clue for. {all} in its words is that code, {1} its first part, and with neither the code is put after them
//   shut    what it says while it is locked. `say` is then for once it is open
//   name    what somebody calls it: "The captain's chest"
//   hints   up to three for its lock. After them there is one more, the answer, so nobody is stuck at a lock for good
// KEPT IN THE PROJECT, by address, not in the place: a place is the World Builder's too, and it would drop what it does not know.
//   A LOCKED DOOR TO OUTSIDE IS THE WAY OUT: going through it, once open, is the end, and what it says are the last words.
import { NAMES } from './maker_names.js';
import { normalizePort } from './links.js';
import { NUMBERS, dealDial } from './safe_dial.js';
import { GUIDES } from './maker_guide.js';
import { starterHouse, addThing, changeThing, doorsOf, named } from './world_place.js';

export const SAY_MOST = 240;          // letters, as escape_design.js TEXT.say: what fits under the picture without scrolling
export const CODE_MOST = 8;           // as many as fit side by side on a phone, and as anybody wants to press through
const words = (v, most) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, most) : '');
export const cleanCode = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_MOST) : '');

export const NAME_MOST = 40;          // as TEXT.name
export const HINT_MOST = 200;         // letters, as escape_design.js TEXT.hint
export const STORY_MOST = 600;        // and TEXT.story
/** Codes that are not letters and numbers. A picture beside each word, so neither color nor reading is needed to tell them apart. */
export const FACES = Object.freeze({
  pictures: { label: 'Pictures', one: 'picture', many: 'pictures', faces: ['🍃 leaf', '🐟 fish', '🌙 moon', '🐦 bird', '⭐ star', '🔑 key'] },
  colors: { label: 'Colors', one: 'color', many: 'colors', faces: ['🔴 red', '🔵 blue', '🟢 green', '🟡 yellow', '🟣 purple', '⚪ white'] },
  levers: { label: 'Levers', one: 'lever', many: 'levers', faces: ['⬆ up', '⬇ down'] },
  // `first`: what it is until somebody chooses. Not 000, which is where the dial stands: pressing Set three times would open it.
  dial: { label: 'A safe’s dial', one: 'number', many: 'numbers', faces: NUMBERS, first: '472', how: 'Turn the dial to each one, and set it.' },
});
const ADDRESS = /^[\w-]{1,40}(\.[rtd]\d{1,9}){1,2}$/;
export function cleanOne(d) {
  const kind = Object.hasOwn(FACES, d?.kind ?? '') ? d.kind : null, typed = cleanCode(d?.code);
  // Three to begin with: enough to be a puzzle, few enough to press through.
  const code = kind ? [...typed].filter((c) => Number(c) < FACES[kind].faces.length).join('') || FACES[kind].first || '000' : typed;
  const say = words(d?.say, SAY_MOST), later = words(d?.later, SAY_MOST), hints = [0, 1, 2].map((i) => words(d?.hints?.[i], HINT_MOST));
  const shut = words(d?.shut, SAY_MOST), name = words(d?.name, NAME_MOST);
  while (hints.length && !hints.at(-1)) hints.pop();
  return { ...(name ? { name } : {}), ...(shut ? { shut } : {}), ...(kind ? { kind } : {}), ...(code && d?.mixed === true ? { mixed: true } : {}), ...(code && hints.length ? { hints } : {}), ...(typeof d?.about === 'string' && ADDRESS.test(d.about) ? { about: d.about } : {}),
    ...(say ? { say } : {}), ...(later ? { later } : {}), ...(d?.hidden === true ? { hidden: true } : {}), ...(code ? { code } : {}), ...(!code && d?.locked === true ? { locked: true } : {}) };
}
/** Every thing's, by address, made safe. One with nothing in it is left out. Pure. */
export function cleanDoes(raw) {
  const out = {};
  for (const [k, v] of Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})) {
    if (!ADDRESS.test(k)) continue;
    const one = cleanOne(v);
    if (Object.keys(one).length) out[k] = one;
  }
  return out;
}
/** Which page first knew everything in here: 1 to 4, or 7 (5 and 6 are for a module opened in it). A page from before would drop what it does not know (maker_project.js FORMATS). */
export function levelOf(does, story = '') {
  const all = Object.values(does || {});
  if (all.some((d) => d.kind === 'dial')) return 7;
  return story || all.some((d) => d.kind || d.mixed || d.about || d.hints || d.shut || d.name) ? 4 : all.some((d) => d.later || d.hidden) ? 3 : all.length ? 2 : 1;
}
/** The code for one time of playing: what was typed, or a new one as long. Colors are not repeated while there are enough. Pure but for `rand`. */
export function dealCode(d, rand = Math.random) {
  if (!d?.code || !d.mixed) return d?.code || '';
  if (d.kind === 'dial') return dealDial(d.code.length, rand).join('');
  const from = d.kind ? FACES[d.kind].faces.map((_, i) => String(i)) : [...wheelOf(d.code)], out = [];
  const left = [...from];
  for (let i = 0; i < d.code.length; i++) out.push(d.kind === 'colors' && left.length ? left.splice(Math.floor(rand() * left.length), 1)[0] : from[Math.floor(rand() * from.length)]);
  // The wheels start at the first face, so a code that is only that would be open before it is worked out.
  if (out.every((c) => c === from[0])) out[out.length - 1] = from[1 + Math.floor(rand() * (from.length - 1))];
  return out.join('');
}
/** One part of a code as it is shown, and a whole one in words. */
export const faceOf = (d, c) => (d?.kind ? FACES[d.kind].faces[Number(c)] : c);
export const codeWords = (d, code) => [...code].map((c) => faceOf(d, c)).join(', ');
/** Words with a lock's code in them. `d` is that lock, `code` its code now. Pure. */
export function withCode(text, d, code) {
  if (!d?.code || !code) return text || '';
  const put = String(text || '').replace(/\{(all|\d)\}/g, (_, k) => (k === 'all' ? codeWords(d, code) : code[k - 1] ? faceOf(d, code[k - 1]) : ''));
  return /\{(all|\d)\}/.test(text || '') ? put : `${put}${put ? ' ' : ''}${codeWords(d, code)}.`;
}
export const locks = (d) => !!(d?.code || d?.locked);
export const wheelOf = (code) => (/^\d+$/.test(code) ? '0123456789' : /^[A-Z]+$/.test(code) ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ');
export function wants(d) {
  const code = typeof d === 'string' ? d : d.code;
  if (d.kind) return `It is locked. It wants ${code.length} ${code.length === 1 ? FACES[d.kind].one : FACES[d.kind].many}.${FACES[d.kind].how ? ` ${FACES[d.kind].how}` : ''}`;
  const n = code.length, one = n === 1, kind = /^\d+$/.test(code) ? (one ? 'number' : 'numbers') : /^[A-Z]+$/.test(code) ? (one ? 'letter' : 'letters') : 'letters and numbers';
  return kind === 'letters and numbers' ? `It is locked. It wants ${n} ${kind} in all.` : `It is locked. It wants ${n} ${kind}.`;
}
const signal = (id, label, direction) => normalizePort({ id, label, direction, class: 'event', type: 'signal', cardinality: 'many' });
/** What this adds to what a wire can end on. `button`: it says it was pressed already. Pure. */
export const puzzlePorts = (d, { button = false } = {}) => (!d ? [] : [...(button || !(d.say || d.later || locks(d)) ? [] : [signal('pressed', 'Pressed', 'out')]),
  ...(d.later ? [signal('saylater', 'Say the later words from now on', 'in'), signal('saidlater', 'Said its later words', 'out')] : []),
  ...(locks(d) ? [signal('unlocked', 'Unlocked', 'out'), signal('unlock', 'Unlock', 'in')] : [])]);

/**
 * An escape room to start from: { name, place, does, wires }. Two rooms, and three things to work out, each leading to the next:
 * the note behind the picture, the clock's hands on the chest, and what to count by the bed. The chest opens the bedroom by a wire, so there is one to see.
 */
export function escapeStart(id) {
  let place = { ...starterHouse(id), name: 'Escape room' };
  place = { ...place, rooms: { ...place.rooms, a: { ...place.rooms.a, name: 'Study' } } };
  const put = (room, of, at, more) => { const got = addThing(place, room, of, more); place = changeThing(got.place, room, got.id, at); return got.id; };
  const chest = put('a', 'chest', { x: 1.2, z: 1.6, turn: 180 });
  put('b', 'smalltable', { x: -0.7, z: 1.65 });
  for (const x of [-0.9, -0.7, -0.5]) put('b', 'candle', { x, z: 1.65, y: 0.55 });
  put('b', 'cat', { x: -0.3, z: 0.5 });
  put('b', 'plant', { x: 1.7, z: 0.4 }); put('b', 'plant', { x: -1.7, z: 1.6 });
  const at = (room, of) => `${place.id}.${place.rooms[room].id}.${place.rooms[room].things.find((t) => t.of === of).id}`;
  const door = (to) => `${place.id}.${doorsOf(place, 'a').find((d) => d.to === to).id}`, box = `${place.id}.${place.rooms.a.id}.${chest}`;
  return { name: 'My escape room', place,
    does: cleanDoes({
      [at('a', 'picture')]: { say: 'A note is tucked behind the picture: “The chest opens at the time on the clock. Four numbers.”' },
      [at('a', 'tallclock')]: { say: 'The clock has stopped. Its hands still show a time.' },
      [box]: { code: '1010', say: 'The chest is open. Inside is a lever, and when you pull it, the bedroom door unlocks.' },
      [door('b')]: { locked: true },
      [at('b', 'cupboard')]: { say: 'A card in the cupboard: “To go outside, count what is in this room. First the candles, then the cats, then the plants.”' },
      [door(null)]: { code: '312', say: 'You got out! Well done.' },
    }),
    wires: [{ from: { instance: box, port: 'unlocked' }, to: { instance: door('b'), port: 'unlock' }, was: ['chest', 'door'] }] };
}
/**
 * An adventure to start from: an inn, a hall, and a loft. Somebody asks for something, a key turns up on the way, and it changes when you come back.
 * Every wire it runs on is one somebody can look at and copy: a find opens a door, a find changes what is said, and what is said opens the way on.
 */
export function adventureStart(id) {
  const wide = 30, side = '#'.repeat(wide + 1), row = (i, k) => `#${'a'.repeat(10)}${i}${'b'.repeat(8)}${k}${'c'.repeat(10)}#`;
  const from = starterHouse(id), blank = (name, walls, floor) => ({ name, walls, floor, things: [] });
  let place = named({ ...from, name: 'The inn', map: [side, row('#', '#'), row('#', '#'), row('D', '#'), row('D', '#'), row('#', 'D'), row('#', 'D'), row('#', '#'), row('#', '#'), `####>>${'#'.repeat(wide - 5)}`].join('\n'),
    rooms: { a: { ...from.rooms.a, name: 'Inn' }, b: blank('Hall', 'bluewall', 'pine'), c: blank('Loft', 'greenwall', 'floorboards') } });
  const keys = {}, put = (key, room, of, at, more) => { const got = addThing(place, room, of, more); place = changeThing(got.place, room, got.id, at); keys[key] = `${place.id}.${place.rooms[room].id}.${got.id}`; };
  put('cat', 'a', 'cat', { x: 0.3, z: 0.5 });
  put('lantern', 'a', 'lantern', { x: 0.9, z: 0.6 });
  put('rug', 'b', 'rug', { x: 0, z: 0 });
  put('plant', 'b', 'plant', { x: -1.6, z: 1.5 }); put('stool', 'b', 'stool', { x: 1.5, z: -1.5 }); put('globe', 'b', 'globe', { x: 1.5, z: -1.5, y: 0.5 });
  put('chest', 'c', 'chest', { x: 1.2, z: -0.9 }); put('books', 'c', 'bookcase', { x: -0.6, z: -1.78 }); put('candle', 'c', 'candle', { x: 1.9, z: 1.5 });
  const door = (room, to) => `${place.id}.${doorsOf(place, room).find((d) => d.to === to).id}`;
  const wire = (a, port, was, b, takes, is) => ({ from: { instance: a, port }, to: { instance: b, port: takes }, was: [was, is] });
  return { name: 'My adventure', place,
    does: cleanDoes({
      [keys.cat]: { say: 'The cat opens one eye. “My lantern is gone, and I can’t sleep in the dark. I think it is up in the loft.”', later: '“That’s it. Much better.” The cat points its tail at the front door, and you hear it unlock.' },
      [keys.lantern]: { say: 'The lantern is lit, and the room is warm again.', hidden: true },
      [keys.plant]: { say: 'There is a small key under the pot. It fits the door to the loft.' },
      [keys.globe]: { say: 'It spins for a long time. Somebody has marked this inn with a dot.' },
      [keys.chest]: { say: 'The lantern is in here, still warm. You carry it down and set it beside the cat.' },
      [door('b', 'c')]: { locked: true },
      [door('a', null)]: { locked: true, say: 'The road is bright, and somebody is waving from the window. The end.' },
    }),
    wires: [wire(keys.plant, 'pressed', 'plant', door('b', 'c'), 'unlock', 'door'), wire(keys.chest, 'pressed', 'chest', keys.lantern, 'show', 'lantern'),
      wire(keys.chest, 'pressed', 'chest', keys.cat, 'saylater', 'cat'), wire(keys.cat, 'saidlater', 'cat', door('a', null), 'unlock', 'door')] };
}
/**
 * Can somebody get out? { ok, say }, or null when no door to outside is locked, so there is no end to get to. Goes through it as a player would: every room
 * that can be reached, everything there pressed, every wire that starts from what happened, round and round until nothing new does. A code always opens
 * (the last hint is the answer). A name (maker_names.js) is called when something that calls it happens, and its own buttons can be pressed. A wire from another panel or the time of day is taken to happen, since nothing here can say that it won't. Pure.
 */
export function canFinish({ place, room, does = {}, wires = [] }) {
  const key = (id) => `${place.id}.${id}`, thing = (r, t) => `${place.id}.${place.rooms[r].id}.${t.id}`, rooms = Object.keys(place.rooms);
  const doors = new Map(rooms.flatMap((r) => doorsOf(place, r).map((d) => [key(d.id), []]))); for (const r of rooms) for (const d of doorsOf(place, r)) doors.get(key(d.id)).push([r, d.to]);
  const ways = [...doors].filter(([k, at]) => at.some(([, to]) => !to) && locks(does[k])).map(([k]) => k);
  if (!ways.length) return null;
  const seen = new Set([room]), open = new Set(), shown = new Set(), later = new Set(), did = new Set(), here = `${place.id}.`;
  const free = (k) => !locks(does[k]) || !!does[k].code || open.has(k), fired = (w) => (w.from.instance !== NAMES && !w.from.instance.startsWith(here)) || did.has(`${w.from.instance}/${w.from.port}`);
  for (let before = -1; ;) {
    for (const r of seen) {
      did.add(`${key(place.rooms[r].id)}/entered`);
      for (const t of place.rooms[r].things) {
        const k = thing(r, t);
        if ((does[k]?.hidden && !shown.has(k)) || !free(k)) continue;
        did.add(`${k}/pressed`); if (does[k]?.code) did.add(`${k}/unlocked`); if (later.has(k)) did.add(`${k}/saidlater`);
      }
    }
    for (const [k, at] of doors) if (free(k) && at.some(([r]) => seen.has(r))) { did.add(`${k}/opened`); if (locks(does[k])) did.add(`${k}/unlocked`); for (const [r, to] of at) if (to) { seen.add(r); seen.add(to); } }
    for (const w of wires) if (fired(w)) { const { instance: k, port } = w.to; if (k === NAMES) did.add(`${k}/${port}`); else if (port === 'unlock' || port === 'open') open.add(k); else if (port === 'show') shown.add(k); else if (port === 'saylater') later.add(k); }
    const now = seen.size + open.size + shown.size + later.size + did.size;
    if (now === before) break; before = now;
  }
  if (ways.some((k) => free(k) && doors.get(k).some(([r]) => seen.has(r)))) return { ok: true, say: '' };
  const far = rooms.filter((r) => !seen.has(r)).map((r) => place.rooms[r].name);
  return { ok: false, say: `nothing that can be reached opens the way out.${far.length ? ` Nobody can get to: ${far.join(', ')}.` : ''}` };
}
/** The scenes a project can start from. The words are what a game asks for (maker_ask.js); `house` has its own first wires (modules/module_maker.js), and each in GUIDES a guide beside it. */
export const STARTS = Object.freeze({
  ...GUIDES,
  house: Object.freeze({ label: 'A house', make: null }),
  escape: Object.freeze({ label: 'An escape room', make: escapeStart }),
  adventure: Object.freeze({ label: 'An adventure', make: adventureStart }),
});
