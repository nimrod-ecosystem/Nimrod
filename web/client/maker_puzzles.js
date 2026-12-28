// maker_puzzles.js — A THING THAT SAYS SOMETHING, AND A THING THAT IS LOCKED, for anything in a Module Maker project (row 2.878).
//
// Checked first (register.py --find puzzle lock code): escape_design.js has seventeen kinds of furniture with six kinds of lock, each its own kind of
// piece. puzzle_lock.js hides a panel. Neither can be put on a chair somebody chose. Two small parts can, and wires join them to everything else:
//   say     words shown when it is pressed, or what is inside once it is open
//   code    up to eight letters and numbers that open it
//   locked  a door with no code: something has to open it by a wire
//   later   what it says instead, once a wire has told it to: somebody who has been helped says something else
//   hidden  not there when Play starts, until a wire shows it
// KEPT IN THE PROJECT, by address, not in the place: a place is the World Builder's too, and it would drop what it does not know.
//   A LOCKED DOOR TO OUTSIDE IS THE WAY OUT: going through it, once open, is the end, and what it says are the last words.
import { normalizePort } from './links.js';
import { starterHouse, addThing, changeThing, doorsOf, named } from './world_place.js';

export const SAY_MOST = 240;          // letters, as escape_design.js TEXT.say: what fits under the picture without scrolling
export const CODE_MOST = 8;           // as many as fit side by side on a phone, and as anybody wants to press through
const words = (v, most) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, most) : '');
export const cleanCode = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_MOST) : '');

export function cleanOne(d) {
  const say = words(d?.say, SAY_MOST), code = cleanCode(d?.code), later = words(d?.later, SAY_MOST);
  return { ...(say ? { say } : {}), ...(later ? { later } : {}), ...(d?.hidden === true ? { hidden: true } : {}), ...(code ? { code } : {}), ...(!code && d?.locked === true ? { locked: true } : {}) };
}
/** Every thing's, by address, made safe. One with nothing in it is left out. Pure. */
export function cleanDoes(raw) {
  const out = {};
  for (const [k, v] of Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})) {
    if (!/^[\w-]{1,40}(\.[rtd]\d{1,9}){1,2}$/.test(k)) continue;
    const one = cleanOne(v);
    if (Object.keys(one).length) out[k] = one;
  }
  return out;
}
/** Is anything in here that came after the first locks and notes? A page from before would drop it (maker_project.js FORMATS). */
export const newerParts = (does) => Object.values(does || {}).some((d) => d.later || d.hidden);
export const locks = (d) => !!(d?.code || d?.locked);
export const wheelOf = (code) => (/^\d+$/.test(code) ? '0123456789' : /^[A-Z]+$/.test(code) ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ');
export function wants(code) {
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
/** The scenes a project can start from. The words are what a game asks for (maker_ask.js); `house` has its own first wires (modules/module_maker.js). */
export const STARTS = Object.freeze({
  house: Object.freeze({ label: 'A house', make: null }),
  escape: Object.freeze({ label: 'An escape room', make: escapeStart }),
  adventure: Object.freeze({ label: 'An adventure', make: adventureStart }),
});
