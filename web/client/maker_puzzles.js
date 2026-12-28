// maker_puzzles.js — A THING THAT SAYS SOMETHING, AND A THING THAT IS LOCKED, for anything in a Module Maker project (row 2.878).
//
// Checked first (register.py --find puzzle lock code): escape_design.js has seventeen kinds of furniture with six kinds of lock, each its own kind of
// piece. puzzle_lock.js hides a panel. Neither can be put on a chair somebody chose. Two small parts can, and wires join them to everything else:
//   say     words shown when it is pressed, or what is inside once it is open
//   code    up to eight letters and numbers that open it
//   locked  a door with no code: something has to open it by a wire
// KEPT IN THE PROJECT, by address, not in the place: a place is the World Builder's too, and it would drop what it does not know.
//   A LOCKED DOOR TO OUTSIDE IS THE WAY OUT: going through it, once open, is the end, and what it says are the last words.
import { normalizePort } from './links.js';
import { starterHouse, addThing, changeThing, doorsOf } from './world_place.js';

export const SAY_MOST = 240;          // letters, as escape_design.js TEXT.say: what fits under the picture without scrolling
export const CODE_MOST = 8;           // as many as fit side by side on a phone, and as anybody wants to press through
const words = (v, most) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, most) : '');
export const cleanCode = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_MOST) : '');

export function cleanOne(d) {
  const say = words(d?.say, SAY_MOST), code = cleanCode(d?.code);
  return { ...(say ? { say } : {}), ...(code ? { code } : {}), ...(!code && d?.locked === true ? { locked: true } : {}) };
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
export const locks = (d) => !!(d?.code || d?.locked);
export const wheelOf = (code) => (/^\d+$/.test(code) ? '0123456789' : /^[A-Z]+$/.test(code) ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ');
export function wants(code) {
  const n = code.length, one = n === 1, kind = /^\d+$/.test(code) ? (one ? 'number' : 'numbers') : /^[A-Z]+$/.test(code) ? (one ? 'letter' : 'letters') : 'letters and numbers';
  return kind === 'letters and numbers' ? `It is locked. It wants ${n} ${kind} in all.` : `It is locked. It wants ${n} ${kind}.`;
}
const signal = (id, label, direction) => normalizePort({ id, label, direction, class: 'event', type: 'signal', cardinality: 'many' });
/** What this adds to what a wire can end on. `button`: it says it was pressed already. Pure. */
export const puzzlePorts = (d, { button = false } = {}) => (!d ? [] : [...(button ? [] : [signal('pressed', 'Pressed', 'out')]),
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
/** The scenes a project can start from. The words are what a game asks for (maker_ask.js); `house` has its own first wires (modules/module_maker.js). */
export const STARTS = Object.freeze({
  house: Object.freeze({ label: 'A house', make: null }),
  escape: Object.freeze({ label: 'An escape room', make: escapeStart }),
});
