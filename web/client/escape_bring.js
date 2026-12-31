// escape_bring.js — A ROOM FROM THE ESCAPE ROOM MAKER, AS A MODULE MAKER PROJECT (row 2.878, 2026-12-28).
//
// Mike, 2026-12-28: "any make your own games should go through the game maker now". So a room somebody made comes across, as a COPY: the design given
// is not changed, and the row it is kept in is not written here.
//
// WHAT A THING IN THE ROOM BECOMES. A lock's code is a code, and one that is new each game is new each time Play is pressed. A key is a wire: opening or
// pressing what holds it unlocks what it fits, so there is nothing to carry. A clue is words that know which lock they are for. The first paper in a thing
// is what the thing says; a second is a sheet of paper that is there once it is opened. The words somebody wrote are used as they are.
// WHAT DOES NOT COME: the beams, the wooden panel, the hour of the light, keys and gems as things to see, and the letters left out of a word's wheels.
import { readDesign, opens, partsOf, labelOf, theOf, TYPES, LOCKS, LOOKS } from './escape_design.js';
import { named, addThing, changeThing, changeDoor, doorsOf, keepIn, sizeOf, SIZES, WALL } from './world_place.js';
import { createMaker, canWear } from './world_things.js';
import { cleanDoes } from './maker_puzzles.js';

const SIDE = 12, STEP = 1.9;          // cells of half a metre: the six-metre room it was. Three things to a wall, this far apart (rooms3d/made.js)
/** What stands for each on the shelf (world_things.js). `on`: what it is put on, and how high that is. */
export const STANDS = Object.freeze({
  chest: { of: 'chest' }, trunk: { of: 'trunk' }, cupboard: { of: 'cupboard' }, desk: { of: 'desk' }, bookcase: { of: 'bookcase' }, safe: { of: 'safe' }, painting: { of: 'picture' }, board: { of: 'blackboard' },
  letter: { of: 'letter', on: 'smalltable', up: 0.55 }, armchair: { of: 'armchair' }, plant: { of: 'plant' }, coat: { of: 'coat' }, globe: { of: 'globe', on: 'stool', up: 0.5 }, cat: { of: 'cat' },
  fireplace: { of: 'fireplace' }, window: { of: 'window' }, clock: { of: 'tallclock' }, telescope: { of: 'telescope' }, cauldron: { of: 'cauldron' },
});
const TURN = Object.freeze({ north: 0, east: 270, south: 180, west: 90 });
const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
const low = (s) => (/^(A|An|The) /.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const nearest = (pct) => SIZES.reduce((a, b) => (Math.abs(b * 100 - pct) < Math.abs(a * 100 - pct) ? b : a));

/** The floor plan: one room, and the way out where the door was. */
function planOf(door) {
  const rows = Array.from({ length: SIDE + 2 }, (_, z) => [...(z === 0 || z === SIDE + 1 ? '#'.repeat(SIDE + 2) : `#${'a'.repeat(SIDE)}#`)]);
  const { dx, dz } = WALL[door.wall], along = Math.round(((door.slot - 1) * STEP + door.nudge / 100) / 0.5), right = door.wall === 'north' || door.wall === 'east' ? along : -along;
  for (const i of [0, 1]) { const k = SIDE / 2 + right + i; rows[dx ? k : dz > 0 ? SIDE + 1 : 0][dx ? (dx > 0 ? SIDE + 1 : 0) : k] = '>'; }
  return rows.map((r) => r.join('')).join('\n');
}
function clueWords(d, h, lock) {
  const n = lock.lock.length, at = partsOf(h, n).map((k) => `{${k + 1}}`), lead = h.tells ? `For ${theOf(lock)}: ` : '';
  if (h.how === 'own' && h.text) return h.text;
  // Told out of order, so it is still something to work out. The order is turned round, and not mixed: the words are kept, and the code is what changes.
  if (h.how === 'jumbled') return `${lead}${at.map((s, i) => `${s} is ${ORDINAL[i]}`).reverse().join(', ')}.`;
  if (h.how === 'first' || h.how === 'last') return `${lead}the ${h.how} ${at.length === 1 ? 'one is' : `${at.length} are`} ${at.join(', ')}.`;
  return `${lead}{all}.`;
}
/** A lock as maker_puzzles.js keeps it. */
function lockOf(p) {
  const L = p.lock;
  if (!L || L.kind === 'none') return {};
  if (L.kind === 'key') return { locked: true };
  const code = L.answer === 'any' ? '0'.repeat(L.length) : L.kind === 'word' ? L.answer : L.answer.join('');
  return { code, ...(L.answer === 'any' ? { mixed: true } : {}), ...(LOCKS[L.kind].faces && L.kind !== 'numbers' ? { kind: L.kind } : {}), hints: L.hints };
}

/** `raw` a design as kept, `id` the new project's. Gives { name, place, does, wires, story }, or null when it is not a design. Pure. */
export function bringRoom(raw, id) {
  const d = readDesign(raw);
  if (!d) return null;
  const maker = createMaker(), door = d.pieces.find((p) => p.type === 'door'), at = {}, does = {}, wires = [], kind = {};
  let place = named({ format: 'nimrod.place.v1', id, kind: 'house', name: d.name, cell: 0.5, high: 2.5, inside: null, map: planOf(door), doors: {}, rooms: { a: { name: 'The room', walls: d.look.walls, floor: d.look.floor, things: [] } } });
  const room = `${id}.${place.rooms.a.id}`, [w, , deep] = sizeOf(place, 'a');
  /** One thing, its back to a wall, `slot` along it, and `out` metres farther into the room than against the wall. */
  function stand(of, p, { y = 0, out = 0, size = 1, mat = '' } = {}) {
    const { dx, dz } = WALL[p.wall], a = (p.slot - 1) * STEP + p.nudge / 100, probe = { of, mat: '', look: '' }, hung = ['picture', 'blackboard', 'coat', 'window'].includes(of);
    const got = addThing(place, 'a', of, hung ? { wall: p.wall, y: { picture: 1.6, blackboard: 1.5, coat: 1.4, window: 1.45 }[of] } : { y, turn: TURN[p.wall] });
    const back = (maker.get(probe).size[2] * size) / 2 + 0.03 + out;                    // three centimetres off the wall, so the two do not flicker
    const t = got.place.rooms.a.things.at(-1), next = { ...t, size, mat: canWear(t) ? mat : '', ...(hung ? { along: a } : { y, x: dx ? dx * (w / 2 - back) : -dz * a, z: dz ? dz * (deep / 2 - back) : dx * a }) };
    place = changeThing(got.place, 'a', got.id, keepIn(got.place, 'a', next, maker.get(probe).size));
    kind[`${room}.${got.id}`] = of;
    return `${room}.${got.id}`;
  }
  const out = `${id}.${doorsOf(place, 'a')[0].id}`;
  place = changeDoor(place, doorsOf(place, 'a')[0].id, { mat: door.finish || TYPES.door.finish });
  at[door.id] = out; kind[out] = 'door';
  for (const p of d.pieces) {
    if (p === door) continue;
    const s = STANDS[p.type], size = nearest(p.size);
    if (s.on) stand(s.on, p);
    at[p.id] = stand(s.of, p, { size, mat: p.finish, y: s.up || 0 });
  }
  const wire = (from, port, to, takes) => wires.push({ from: { instance: from, port }, to: { instance: to, port: takes }, was: [kind[from], kind[to]] });
  for (const p of d.pieces) {
    const T = TYPES[p.type], me = at[p.id], box = opens(p.type), L = p.lock, lead = p.say || T.say, says = [], one = { ...(box ? lockOf(p) : {}), ...(p.name ? { name: labelOf(p) } : {}) };
    p.holds.forEach((h, i) => {
      const to = d.pieces.find((x) => x.id === h.for);
      if (h.kind === 'key' || h.kind === 'thing') {
        const what = low(h.name || (h.kind === 'key' ? 'A key' : LOOKS[h.look]));
        says.push(`${box ? 'Inside is' : T.find} ${what}.${h.say ? ` ${h.say}` : ''}${h.kind === 'key' && to && to !== p ? ` It fits ${theOf(to)}.` : ''}`);
        // Its key locked inside it opens nothing, as it did.
        if (h.kind === 'key' && to?.lock?.kind === 'key' && to !== p) wire(me, 'pressed', at[to.id], 'unlock');
        return;
      }
      const lock = h.kind === 'clue' && to?.lock && LOCKS[to.lock.kind].code ? to : null;
      const text = lock ? clueWords(d, h, lock) : h.text || (h.kind === 'note' ? 'Nothing is written on it.' : 'The writing is too faded to read.'), titled = h.title ? `${h.title}: ${text}` : text;
      if (!says.length && !one.about) { says.push(box || T.group !== 'shows' ? `${box ? 'Inside is a paper.' : `${T.find} a scrap of paper.`} ${titled}` : titled); if (lock) one.about = at[lock.id]; return; }
      if (!lock) { says.push(titled); return; }
      const paper = stand('letter', p, { out: 0.75 + 0.1 * i });
      does[paper] = { name: 'A paper', say: titled, about: at[lock.id], hidden: true };
      wire(me, 'pressed', paper, 'show');
      says.push('There is a paper too. You put it on the floor, where you can read it.');
    });
    if (p.type === 'door') {
      does[me] = { ...one, say: d.ending || 'You are out. Well done!', shut: L.kind === 'none' ? '' : lead };
      // A way out that was not locked is still the end: the room lets go of it as soon as somebody is in there.
      if (L.kind === 'none') { does[me].locked = true; wire(room, 'entered', me, 'unlock'); }
    } else if (box && L.kind !== 'none') does[me] = { ...one, shut: lead, say: [L.done || T.done, ...says].join(' ') };
    else does[me] = { ...one, say: [...(p.say || !says.length || box ? [box && !p.say ? T.done : lead] : []), ...says].join(' ') };
  }
  kind[room] = 'room';
  for (const w1 of wires) if (w1.from.instance === room) w1.was[0] = 'room';
  return { name: d.name, place, does: cleanDoes(does), wires, story: d.story || 'The door has closed behind you. Somebody has left things here for you to find. Look around.' };
}
