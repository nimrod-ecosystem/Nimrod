// escape_design.js — AN ESCAPE ROOM SOMEBODY MAKES THEMSELVES, AS DATA, AND THE RULES IT TURNS INTO (row 2.786, 2026-12-25).
//
// Mike, 2026-12-25: "a level maker where you can build your own escape room, and you could take that as granular as you want".
// Checked first (register.py --find level maker, builder, editor, dungeon tiles): the Brick builder makes models and dungeons
// out of bricks; nothing makes a room of puzzles. This file has no page and no picture: modules/escape_maker.js is the maker,
// rooms3d/made.js draws what was made, and the finished room is played by the same rules and player as the ready-made ones.
//
//   design { format, id, name, story, ending, updated, look: { walls, floor, light, beams, panel }, pieces: [piece] }
//   piece  { id: 'p1', type, wall, slot: 0..2, nudge (cm), size (%), finish, name, say, lock?, holds: [hold] }
//   lock   { kind, length, answer: 'any' | [numbers] | 'WORD', hints: ['', '', ''], done }     only on things that open
//   hold   { kind: 'key', for, name, look } | { kind: 'clue', for, how, tells, text } | { kind: 'note', title, text } | { kind: 'thing', name, look, say }
//
// EVERY WORD AND NUMBER CAN BE LEFT OUT. What is empty is written here, from what the thing is, so four presses make a room and
// somebody who wants to can still set each one by hand.
//
// NO ROOM THAT CANNOT BE FINISHED CAN BE PLAYED: `walk` goes through the design as a player would (what can be reached, which
// key is where) and `checkDesign` says what is wrong in words, with the piece it is about. A lock with no clue is only advice:
// the last hint is the answer, so nobody is ever stuck at one.
import { QUEST_FORMAT, questProblems } from './escape_quest.js';
import { shuffle } from './rng.js';

export const DESIGN_FORMAT = 'nimrod-room-design-1';
export const WALLS = Object.freeze(['north', 'east', 'south', 'west']);
export const SLOTS = 3;              // three things fit side by side on a six-metre wall without touching
export const NUDGE_CM = 40;          // farther than this and neighbours stand in each other
export const SIZE = Object.freeze({ min: 70, max: 120 });   // in percent. Smaller: too small to press on a phone. Larger: into the ceiling
export const TEXT = Object.freeze({ name: 40, say: 240, story: 600, hint: 200 });   // letters. What fits its button or line without scrolling
const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];

/** What can stand in a room. `opens`: can be locked and hold two things. `shows`: a clue is drawn on it. The rest can hide one. */
export const TYPES = Object.freeze({
  door: { label: 'The way out', the: 'the door', group: 'opens', finish: 'oak', say: 'The way out.', done: 'The door swings open.' },
  chest: { label: 'A chest', the: 'the chest', group: 'opens', finish: 'oak', say: 'A small chest on a table.', done: 'The lid springs up.' },
  trunk: { label: 'A trunk', the: 'the trunk', group: 'opens', finish: 'leather', say: 'An old travelling trunk.', done: 'The lid of the trunk swings back.' },
  cupboard: { label: 'A cupboard', the: 'the cupboard', group: 'opens', finish: 'walnut', say: 'A cupboard with two doors.', done: 'Both doors swing open.' },
  desk: { label: 'A desk', the: 'the desk', group: 'opens', finish: 'oak', say: 'A desk with a drawer in it.', done: 'The drawer slides out.' },
  bookcase: { label: 'A bookcase', the: 'the bookcase', group: 'opens', finish: 'walnut', say: 'Books, and a little panel between them.', done: 'The panel between the books swings open.' },
  safe: { label: 'A safe', the: 'the safe', group: 'opens', finish: 'iron', say: 'A heavy iron safe in the wall.', done: 'The safe swings open.' },
  painting: { label: 'A painting', the: 'the painting', group: 'shows', finish: 'brass', say: 'A painting in a heavy frame.', find: 'Behind it you find' },
  board: { label: 'A blackboard', the: 'the blackboard', group: 'shows', finish: 'oak', say: 'A blackboard, wiped clean.', find: 'On the ledge under it you find' },
  letter: { label: 'A letter', the: 'the letter', group: 'shows', finish: 'pine', say: 'A sheet of paper on a little table. Nothing is written on it.', find: 'Under the paper you find' },
  armchair: { label: 'An armchair', the: 'the armchair', group: 'stands', finish: 'redcloth', say: 'A good deep armchair.', find: 'Down the side of the cushion you find' },
  plant: { label: 'A plant', the: 'the plant', group: 'stands', finish: '', say: 'It has been watered.', find: 'In the pot, under the leaves, you find' },
  coat: { label: 'A coat', the: 'the coat', group: 'stands', finish: '', say: 'A heavy winter coat.', find: 'In the pocket you find' },
  globe: { label: 'A globe', the: 'the globe', group: 'stands', finish: '', say: 'The whole world, on a stool.', find: 'Behind it you find' },
  cat: { label: 'A cat', the: 'the cat', group: 'stands', finish: '', say: 'Prrrr.', find: 'The cat gets up, stretches, and was lying on' },
  fireplace: { label: 'A fireplace', the: 'the fireplace', group: 'stands', finish: 'stone', say: 'A good warm fire.', find: 'On the shelf over it you find' },
  window: { label: 'A window', the: 'the window', group: 'stands', finish: 'redcloth', say: 'It does not open.', find: 'On the sill you find' },
  clock: { label: 'A tall clock', the: 'the tall clock', group: 'stands', finish: 'walnut', say: 'It goes on ticking.', find: 'On top of it you find' },
  telescope: { label: 'A telescope', the: 'the telescope', group: 'stands', finish: '', say: 'Everything in it is upside down.', find: 'Inside the end of it you find' },
  cauldron: { label: 'A cauldron', the: 'the cauldron', group: 'stands', finish: '', say: 'It smells of soup.', find: 'At the bottom of it you find' },
});
export const TYPE_IDS = Object.freeze(Object.keys(TYPES));
export const opens = (type) => TYPES[type]?.group === 'opens';

export const PICTURES = Object.freeze(['leaf', 'fish', 'moon', 'bird', 'star', 'key']);
export const COLORS = Object.freeze(['red', 'blue', 'green', 'yellow', 'purple', 'white']);
/** What keeps something shut. `len` is how many wheels, buttons or levers: at least two to be a puzzle, six fit on one plate. */
export const LOCKS = Object.freeze({
  none: { label: 'Nothing. It just opens' },
  key: { label: 'A key', has: () => 'It has a keyhole.' },
  pictures: { label: 'Turning pictures', len: [2, 5, 3], code: true, has: (n) => `It has ${n} turning pictures.`, faces: PICTURES.map((p) => `the ${p}`), one: 'Picture' },
  numbers: { label: 'Number wheels', len: [2, 5, 3], code: true, has: (n) => `It has ${n} number wheels.`, faces: Array.from({ length: 10 }, (_, i) => String(i)), one: 'Wheel' },
  word: { label: 'A word', len: [2, 6, 4], code: true, has: (n) => `It has ${n} turning letters.`, one: 'Letter' },
  colors: { label: 'Colored buttons, in order', len: [3, 5, 4], code: true, order: true, has: () => `It has ${COLORS.length} colored buttons.`, faces: COLORS, one: 'Button' },
  levers: { label: 'Levers, up or down', len: [3, 6, 4], code: true, has: (n) => `It has ${n} levers.`, faces: ['up', 'down'], one: 'Lever' },
});
export const isCode = (p) => !!LOCKS[p?.lock?.kind]?.code;
/** How a clue gives a code away, easiest first. */
export const HOWS = Object.freeze({ plain: 'Written out', jumbled: 'Mixed up, with dots that number them', first: 'Only the first half', last: 'Only the last half', own: 'In my own words' });
export const LOOKS = Object.freeze({ key: 'A key', coin: 'A coin', gem: 'A gem', wheel: 'A brass wheel', bottle: 'A little bottle' });
export const ROOM_LOOKS = Object.freeze({
  walls: { plaster: 'Plaster', greenwall: 'Green paper', bluewall: 'Blue paper', brick: 'Brick', stone: 'Stone', panelling: 'Wooden planks', rock: 'Bare rock' },
  floor: { floorboards: 'Floorboards', stone: 'Stone', marble: 'Marble', brick: 'Brick' },
  light: { evening: 'Evening, warm', day: 'Day, bright', night: 'Night, blue', candles: 'Candles, dim' },
});
export const FINISHES = Object.freeze({ oak: 'Oak', walnut: 'Walnut', pine: 'Pine', leather: 'Leather', stone: 'Stone', marble: 'Marble', brick: 'Brick', iron: 'Iron', brass: 'Brass', copper: 'Copper', silver: 'Silver',
  red: 'Red paint', blue: 'Blue paint', green: 'Green paint', yellow: 'Yellow paint', purple: 'Purple paint', white: 'White paint', black: 'Black paint', redcloth: 'Red cloth', bluecloth: 'Blue cloth', greencloth: 'Green cloth', linen: 'Linen' });
const KEYS = ['A brass key', 'An iron key', 'A silver key', 'A copper key', 'A small black key', 'A key with a red ribbon', 'A key with a blue ribbon'];
const KEY_INK = ['brass', 'iron', 'silver', 'copper', 'black', 'red', 'blue'];
const WORDS = ['LAMP', 'MOON', 'BIRD', 'ROSE', 'STAR', 'DOOR', 'GOLD', 'TIME', 'SNOW', 'KING'];

// ---- reading and keeping -----------------------------------------------------------------------------------------------------
const line = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').slice(0, max) : '');
const oneOf = (table, v, otherwise) => (Object.hasOwn(table, v) ? v : otherwise);
const whole = (v, lo, hi, otherwise) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : otherwise);
const list = (v) => (Array.isArray(v) ? v : []);
export const newId = (rand = Math.random) => `r${Array.from({ length: 10 }, () => Math.floor(rand() * 36).toString(36)).join('')}`;

export function readLock(v, type) {
  if (!opens(type)) return null;
  const kind = oneOf(LOCKS, v?.kind, 'none'), K = LOCKS[kind], out = { kind, hints: [0, 1, 2].map((i) => line(v?.hints?.[i], TEXT.hint)), done: line(v?.done, TEXT.say) };
  if (!K.code) return out;
  if (kind === 'word') {
    const w = String(v?.answer ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, K.len[1]);
    out.answer = w.length >= K.len[0] ? w : WORDS[0];
    out.length = out.answer.length;
    return out;
  }
  const a = v?.answer, right = Array.isArray(a) && a.length >= K.len[0] && a.length <= K.len[1] && a.every((x) => Number.isInteger(x) && x >= 0 && x < K.faces.length) && (!K.order || new Set(a).size === a.length);
  out.answer = right ? [...a] : 'any';
  out.length = right ? a.length : whole(v?.length, K.len[0], K.len[1], K.len[2]);
  return out;
}
export function readHold(v) {
  const k = v?.kind, to = typeof v?.for === 'string' ? v.for : '';
  if (k === 'key') return { kind: 'key', for: to, name: line(v.name, TEXT.name), look: oneOf(LOOKS, v.look, 'key') };
  if (k === 'clue') return { kind: 'clue', for: to, how: oneOf(HOWS, v.how, 'plain'), tells: v.tells !== false, text: line(v.text, TEXT.say) };
  if (k === 'note') return { kind: 'note', title: line(v.title, TEXT.name), text: line(v.text, TEXT.say) };
  if (k === 'thing') return { kind: 'thing', name: line(v.name, TEXT.name), look: oneOf(LOOKS, v.look, 'gem'), say: line(v.say, TEXT.say) };
  return null;
}
/** How many things it can hold. */
export const roomIn = (type) => (type === 'door' ? 0 : opens(type) ? 2 : 1);
/** The first free place, `wall` first: { wall, slot } or null when the room is full. */
export function freePlace(pieces, wall = WALLS[0]) {
  for (const w of [wall, ...WALLS.filter((x) => x !== wall)]) for (const slot of [1, 0, 2]) if (!pieces.some((p) => p.wall === w && p.slot === slot)) return { wall: w, slot };
  return null;
}
const nextPieceId = (pieces) => { let n = 1; while (pieces.some((p) => p.id === `p${n}`)) n += 1; return `p${n}`; };
/** A new piece of this type, ready to put in. */
export const newPiece = (pieces, type, at) => ({ id: nextPieceId(pieces), type, wall: at.wall, slot: at.slot, nudge: 0, size: 100, finish: '', name: '', say: '', lock: readLock(null, type), holds: [] });

/** A design from anywhere (a saved row, a file), made safe and whole; null when it is not one. The one way out is put in if it is missing. */
export function readDesign(v) {
  if (!v || typeof v !== 'object' || v.format !== DESIGN_FORMAT) return null;
  const d = { format: DESIGN_FORMAT, id: /^r[a-z0-9]{4,20}$/.test(v.id) ? v.id : newId(), name: line(v.name, TEXT.name) || 'My escape room', story: line(v.story, TEXT.story), ending: line(v.ending, TEXT.story), updated: whole(v.updated, 0, 1e15, 0),
    look: { walls: oneOf(ROOM_LOOKS.walls, v.look?.walls, 'plaster'), floor: oneOf(ROOM_LOOKS.floor, v.look?.floor, 'floorboards'), light: oneOf(ROOM_LOOKS.light, v.look?.light, 'evening'), beams: v.look?.beams !== false, panel: !!v.look?.panel }, pieces: [] };
  for (const q of list(v.pieces)) {
    if (!Object.hasOwn(TYPES, q?.type) || (q.type === 'door' && d.pieces.some((p) => p.type === 'door'))) continue;
    const own = { wall: q.wall, slot: q.slot }, taken = !WALLS.includes(own.wall) || ![0, 1, 2].includes(own.slot) || d.pieces.some((p) => p.wall === own.wall && p.slot === own.slot);
    const at = taken ? freePlace(d.pieces, WALLS.includes(own.wall) ? own.wall : WALLS[0]) : own;
    if (!at) break;
    d.pieces.push({ id: /^p\d{1,3}$/.test(q.id) && !d.pieces.some((p) => p.id === q.id) ? q.id : nextPieceId([...d.pieces, ...list(v.pieces).filter((x) => x && typeof x === 'object')]), type: q.type, ...at,
      nudge: whole(q.nudge, -NUDGE_CM, NUDGE_CM, 0), size: whole(q.size, SIZE.min, SIZE.max, 100), finish: oneOf(FINISHES, q.finish, ''), name: line(q.name, TEXT.name), say: line(q.say, TEXT.say),
      lock: readLock(q.lock, q.type), holds: list(q.holds).map(readHold).filter(Boolean).slice(0, roomIn(q.type)) });
  }
  if (!d.pieces.some((p) => p.type === 'door')) {
    if (d.pieces.length >= WALLS.length * SLOTS) d.pieces.pop();
    d.pieces.push(newPiece(d.pieces, 'door', freePlace(d.pieces)));
  }
  return d;
}
export const blankDesign = (rand = Math.random) => readDesign({ format: DESIGN_FORMAT, id: newId(rand), name: 'My escape room', pieces: [{ id: 'p1', type: 'door', wall: 'north', slot: 1 }] });

// ---- words for things ----------------------------------------------------------------------------------------------------------
const low = (s) => (/^(A|An|The) /.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const up = (s) => s[0].toUpperCase() + s.slice(1);
export const labelOf = (p) => p.name || TYPES[p.type].label;
export const theOf = (p) => (p.name ? low(p.name) : TYPES[p.type].the);
const byId = (d, id) => d.pieces.find((p) => p.id === id) || null;
/** What the thing that opens `id` is called, and what it is made of. */
export function keyOf(d, id) {
  const h = d.pieces.flatMap((p) => p.holds).find((x) => x.kind === 'key' && x.for === id), n = Math.max(0, d.pieces.findIndex((p) => p.id === id)) % KEYS.length, look = h?.look || 'key';
  return { label: h?.name || (look === 'key' ? KEYS[n] : LOOKS[look]), look, ink: KEY_INK[n] };
}
export const holdId = (p, i) => `${p.id}_${i}`;
/** The letters on one wheel of a word lock: the right one and five others, always the same for the same word. */
export function lettersOf(word, k) {
  const out = [word[k]];
  let s = [...word].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7) + k * 101;
  while (out.length < 6) { s = (s * 137 + 11) % 9973; const c = String.fromCharCode(65 + (s % 26)); if (!out.includes(c)) out.push(c); }
  return out.sort();
}
const COUNT = (p) => p.lock.length;
/** Which parts of a code a clue gives away: [0, 1, ...]. */
export function partsOf(h, n) { const half = Math.ceil(n / 2), all = Array.from({ length: n }, (_, k) => k); return h.how === 'first' ? all.slice(0, half) : h.how === 'last' ? all.slice(half) : all; }
/** A clue or a note, in words. {p1.1} and {mix_...} are filled in from the game being played. */
export function clueText(d, h, hid) {
  if (h.kind === 'note') return h.text || 'Nothing is written on it.';
  const t = byId(d, h.for);
  if (!isCode(t)) return h.text || 'The writing is too faded to read.';
  const n = COUNT(t), say = partsOf(h, n).map((k) => `{${t.id}.${k + 1}}`), lead = h.tells ? `For ${theOf(t)}: ` : '';
  if (h.how === 'own' && h.text) return h.text.replace(/\{(all|\d+)\}/g, (_, k) => (k === 'all' ? say.join(', ') : Number(k) >= 1 && Number(k) <= n ? `{${t.id}.${Number(k)}}` : ''));
  if (h.how === 'jumbled') return `${lead}{mix_${hid}}.`;
  if (h.how === 'first' || h.how === 'last') return `${lead}the ${h.how} ${say.length === 1 ? 'one is' : `${say.length} are`} ${say.join(', ')}.`;
  return `${lead}${say.join(', ')}.`;
}

// ---- going through it as a player would -------------------------------------------------------------------------------------------
/**
 * What happens in the order it can happen: [{ do: 'find', p, i, h, hid } | { do: 'open', p, clues: [hid] }], and who stays shut.
 * A code is opened once every clue to it that can be found has been; one with no clue in reach comes last (its hint still helps).
 */
export function walk(d) {
  const order = [], open = new Set(), found = new Set(), keys = new Set(), clues = {};
  const all = d.pieces.flatMap((p) => p.holds.map((h, i) => ({ p, h, i, hid: holdId(p, i) })));
  const shut = () => d.pieces.filter((p) => opens(p.type) && !open.has(p.id));
  const openUp = (p) => { open.add(p.id); order.push({ do: 'open', p, clues: clues[p.id] || [] }); };
  for (;;) {
    const next = all.find((x) => !found.has(x.hid) && (!opens(x.p.type) || open.has(x.p.id)));
    if (next) {
      found.add(next.hid); order.push({ do: 'find', ...next });
      if (next.h.kind === 'key') keys.add(next.h.for);
      if (next.h.kind === 'clue') (clues[next.h.for] ||= []).push(next.hid);
      continue;
    }
    const mine = (p) => all.filter((x) => x.h.kind === 'clue' && x.h.for === p.id), s = shut();
    const p = s.find((x) => x.lock.kind === 'none' && x.type !== 'door') || s.find((x) => x.lock.kind === 'key' && keys.has(x.id) && x.type !== 'door')
      || s.find((x) => isCode(x) && mine(x).length && mine(x).every((c) => found.has(c.hid)) && x.type !== 'door')
      || s.find((x) => isCode(x) && clues[x.id] && x.type !== 'door') || s.find((x) => isCode(x) && x.type !== 'door')
      || s.find((x) => x.type === 'door' && (x.lock.kind !== 'key' || keys.has(x.id)));
    if (!p) break;
    openUp(p);
  }
  return { order, open, found, keys, shut: shut(), out: d.pieces.some((p) => p.type === 'door' && open.has(p.id)) };
}
/** What is wrong with it: { ok, problems: [{ id, say }], advice: [{ id, say }] }. A problem means it cannot be played; advice is only that. */
export function checkDesign(d) {
  const problems = [], advice = [], w = walk(d), all = d.pieces.flatMap((p) => p.holds.map((h, i) => ({ p, h, hid: holdId(p, i) })));
  const place = (id) => w.order.findIndex((o) => o.do === 'open' && o.p.id === id);
  for (const p of w.shut) {
    const at = all.filter((x) => x.h.kind === 'key' && x.h.for === p.id);
    const why = !at.length ? 'there is no key for it in the room' : at.some((x) => x.p.id === p.id) ? 'its key is locked inside it' : `its key is in ${theOf(at[0].p)}, which cannot be opened`;
    (p.type === 'door' ? problems : advice).push({ id: p.id, say: `Nobody can open ${theOf(p)}: ${why}.` });
  }
  for (const p of d.pieces.filter((x) => isCode(x) && w.open.has(x.id))) {
    const mine = all.filter((x) => x.h.kind === 'clue' && x.h.for === p.id), early = w.order[place(p.id)].clues, known = new Set(mine.filter((x) => early.includes(x.hid)).flatMap((x) => partsOf(x.h, COUNT(p))));
    if (!mine.length) advice.push({ id: p.id, say: `Nothing in the room tells how to open ${theOf(p)}. Only the hints do.` });
    else if (!early.length) advice.push({ id: p.id, say: `The clue for ${theOf(p)} can only be found after it is open.` });
    else if (known.size < COUNT(p)) advice.push({ id: p.id, say: `The clues for ${theOf(p)} give only part of the answer.` });
  }
  for (const x of all) {
    const t = byId(d, x.h.for);
    if (x.h.kind === 'clue' && !isCode(t)) advice.push({ id: x.p.id, say: `The clue in ${theOf(x.p)} is not for anything with a code.` });
    if (x.h.kind === 'key' && t?.lock?.kind !== 'key') advice.push({ id: x.p.id, say: `The key in ${theOf(x.p)} does not fit anything.` });
  }
  for (const p of d.pieces) if (opens(p.type) && p.type !== 'door' && !p.holds.length) advice.push({ id: p.id, say: `${up(theOf(p))} is empty.` });
  if (d.pieces.find((p) => p.type === 'door').lock.kind === 'none') advice.push({ id: d.pieces.find((p) => p.type === 'door').id, say: 'The way out is not locked, so anybody can walk straight out.' });
  if (!problems.length) for (const say of questProblems(roomOf(d))) problems.push({ id: '', say });
  return { ok: !problems.length, problems, advice };
}

// ---- into a room the rules can play --------------------------------------------------------------------------------------------------
/** The room, in escape_quest.js's format. Where the eye stands is filled in by rooms3d/made.js, which knows the furniture. */
export function roomOf(d) {
  const views = {}, things = [], items = {}, puzzles = {}, notes = {}, goals = [], w = walk(d), mixes = {};
  const early = Object.fromEntries(w.order.filter((o) => o.do === 'open').map((o) => [o.p.id, o.clues.map((c) => `n_${c}`)]));
  WALLS.forEach((k, i) => {
    const here = d.pieces.filter((p) => p.wall === k).sort((a, b) => a.slot - b.slot).map(theOf);
    views[k] = { label: here.length ? up(here.slice(0, 2).join(' and ')) : 'A bare wall', left: WALLS[(i + 3) % 4], right: WALLS[(i + 1) % 4] };
  });
  const answerOf = (p) => Array.from({ length: COUNT(p) }, (_, k) => `{${p.id}.${k + 1}}`).join(', ');
  /** Something held: its item or its note, and what a press on it does. */
  const held = (p, h, i) => {
    const hid = holdId(p, i);
    if (h.kind === 'key' || h.kind === 'thing') {
      const id = h.kind === 'key' ? `key_${h.for || 'none'}` : `thing_${hid}`, k = h.kind === 'key' ? keyOf(d, h.for) : { label: h.name || LOOKS[h.look] };
      items[id] ||= { label: k.label, say: h.say || (h.kind === 'key' ? (h.look === 'key' ? 'It must open something.' : 'It must fit somewhere.') : 'You may keep it.') };
      return { item: id, label: k.label, gone: `had:${id}` };
    }
    const text = clueText(d, h, hid);
    if (h.kind === 'clue' && h.how === 'jumbled' && isCode(byId(d, h.for))) mixes[hid] = byId(d, h.for);
    notes[`n_${hid}`] = { title: h.title || (opens(p.type) ? `A paper in ${theOf(p)}` : up(theOf(p))), text };
    return { note: `n_${hid}`, label: 'A paper', text };
  };
  for (const p of d.pieces) {
    const T = TYPES[p.type], id = p.id, label = labelOf(p), say = p.say || T.say, wall = p.wall, open = `open_${id}`;
    if (!opens(p.type)) {
      const h = p.holds[0], x = h ? held(p, h, 0) : null, one = { id, label, in: [wall] };
      if (!x) things.push({ ...one, taps: [{ say }] });
      else if (x.item) things.push({ ...one, taps: [{ if: [x.gone], say }, { give: [x.item], say: `${p.say ? `${p.say} ` : ''}${T.find} ${low(x.label)}.` }] });
      else if (T.group === 'shows') {
        views[`v_${id}`] = { label: up(theOf(p)), back: wall };
        things.push({ ...one, taps: [{ go: `v_${id}`, note: x.note, say: p.say ? `${p.say} ${x.text}` : x.text }] }, { id: `${id}_close`, label, node: id, in: [`v_${id}`], taps: [{ say: x.text }] });
      } else things.push({ ...one, taps: [{ if: [`note:${x.note}`], say: x.text }, { note: x.note, say: `${p.say ? `${p.say} ` : ''}${T.find} a scrap of paper. ${x.text}` }] });
      continue;
    }
    const L = p.lock, K = LOCKS[L.kind], locked = L.kind !== 'none', done = L.done || T.done, inside = p.type === 'door' ? wall : `v_${id}`;
    if (p.type === 'door') things.push({ id, label, in: [wall], taps: [{ if: [open], set: ['out'], say: 'You walk out.' }, locked ? { go: `l_${id}`, say: `${say} ${K.has(COUNT(p))}` } : { set: [open, 'out'], say: 'You walk out.' }] });
    else {
      views[`v_${id}`] = { label: up(theOf(p)), back: wall };
      things.push({ id, label, in: [wall], taps: [{ if: [open], go: `v_${id}`, say: 'It is open.' }, locked ? { go: `l_${id}`, say: `${say} ${K.has(COUNT(p))}` } : { go: `v_${id}`, set: [open], say: `${p.say ? `${p.say} ` : ''}${done}` }] });
      p.holds.forEach((h, i) => {
        const x = held(p, h, i), one = { id: `in_${holdId(p, i)}`, label: x.label, node: `${id}.in${i}`, in: [`v_${id}`] };
        things.push(x.item ? { ...one, when: [open, `!${x.gone}`], taps: [{ give: [x.item], say: `You take ${low(x.label)}.` }] } : { ...one, when: [open], taps: [{ note: x.note, say: x.text }] });
      });
    }
    if (locked) views[`l_${id}`] = { label: `The lock on ${theOf(p)}`, back: wall };
    if (L.kind === 'key') {
      const k = keyOf(d, id);
      items[`key_${id}`] ||= { label: k.label, say: 'It must open something.' };
      things.push({ id: `${id}_hole`, label: k.look === 'key' ? 'The keyhole' : 'The place where something fits', node: `${id}.hole`, in: [`l_${id}`], when: [`!${open}`], taps: [
        { with: `key_${id}`, take: [`key_${id}`], set: [open], go: inside, say: done }, { ask: true, say: k.look === 'key' ? 'A keyhole, and no key in it.' : 'Something is missing here.' }] });
    }
    if (K.code) {
      const n = K.order ? COLORS.length : COUNT(p), inputs = Array.from({ length: n }, (_, k) => (K.order ? { id: `d${k}`, label: `The ${COLORS[k]} button`, word: COLORS[k] }
        : { id: `d${k}`, label: `${K.one} ${k + 1}`, faces: L.kind === 'word' ? lettersOf(L.answer, k) : [...K.faces] }));
      const answer = L.kind === 'word' ? inputs.map((x, k) => x.faces.indexOf(L.answer[k])) : L.answer;
      puzzles[id] = { kind: K.order ? 'order' : 'dials', inputs, answer, ...(K.order ? { take: COUNT(p), next: 'It stays in.', again: 'All the buttons come back out.' } : {}), clue: early[id] || [], then: { say: done, set: [open], go: inside } };
      inputs.forEach((x, k) => things.push({ id: `${id}_d${k}`, label: x.label, short: K.order ? COLORS[k] : String(k + 1), tag: 'below', node: `${id}.d${k}`, in: [`l_${id}`], when: [`!${open}`], taps: [{ turn: `${id}.d${k}` }] }));
    }
  }
  // The hints, in the order things can be done. A maker's own words go before these.
  for (const o of w.order) {
    const p = o.p, the = theOf(p);
    if (o.do === 'find') {
      if (o.h.kind === 'thing') continue;
      const key = o.h.kind === 'key', close = opens(p.type);
      goals.push({ id: `find_${o.hid}`, until: key ? `had:key_${o.h.for || 'none'}` : `note:n_${o.hid}`, ...(close ? { after: [`open_${p.id}`], at: [`v_${p.id}`] } : {}),
        hints: close ? [`${up(the)} is open. Look inside.`, `Press ${the}, then press what is in it.`] : ['Something in this room is worth a closer look. Turn round, and press things.', `Press ${the}.`] });
      continue;
    }
    const L = p.lock, K = LOCKS[L.kind], own = (hints) => hints.map((h, i) => L.hints[i] || h), one = { id: `open_${p.id}`, until: `open_${p.id}` };
    if (L.kind === 'none') { if (p.type !== 'door') goals.push({ ...one, hints: [`Not everything in here is locked.`, `Press ${the}.`] }); continue; }
    if (L.kind === 'key') goals.push({ ...one, after: [`had:key_${p.id}`], at: [`l_${p.id}`], hints: own([`You carry something that opens ${the}.`, `Press ${the}. Pick ${low(keyOf(d, p.id).label)} from what you carry, then press the lock.`, `Press ${the}, pick ${low(keyOf(d, p.id).label)}, then press the lock.`]) });
    else {
      const told = o.clues.map((c) => notes[`n_${c}`].title).map((t) => `"${t}"`).join(' and ');
      goals.push({ ...one, after: o.clues.map((c) => `note:n_${c}`), at: [`l_${p.id}`], hints: own([`${up(the)} is locked. ${K.has(COUNT(p))}`, told ? `Open the notebook and read ${told}.` : 'Nothing written in the room gives this one away. The next hint is the answer.',
        `${K.order ? 'Press the buttons in this order' : 'The answer'}: ${answerOf(p)}.`]) });
    }
  }
  const door = d.pieces.find((p) => p.type === 'door');
  goals.push({ id: 'leave', until: 'out', ...(door.lock.kind === 'none' ? {} : { after: [`open_${door.id}`] }), hints: [door.lock.kind === 'none' ? 'Is that door even locked?' : 'The way out is open!', `Press ${theOf(door)} to walk out.`] });
  // A mystery lock is worked on when nothing else can be: its goal has no `after`, so it is put behind the others by its place here.
  const { story, ending } = d;
  return {
    format: QUEST_FORMAT, id: d.id, title: d.name, start: door.wall, views, things, items, puzzles, notes, goals,
    story: story || 'The door has closed behind you. Somebody has left things here for you to find. Look around.',
    ending: { say: ending || 'You are out. Well done!' },
    deal: (rand) => ({ mix: Object.fromEntries(Object.entries(mixes).map(([hid, t]) => [hid, shuffle(Array.from({ length: COUNT(t) }, (_, k) => k), rand)])) }),
    words: (go) => Object.fromEntries(Object.entries(mixes).map(([hid, t]) => [`mix_${hid}`, go.extra.mix[hid].map((k) => `${wordAt(puzzles[t.id], go.deal[t.id], k)} is ${ORDINAL[k]}`).join(', ')])),
  };
}
const wordAt = (p, deal, k) => (p.kind === 'order' ? p.inputs[deal.answer[k]].word : p.inputs[k].faces[deal.answer[k]]);
/** One part of a code in the game being played, for drawing it: a number into the lock's faces, or a letter. */
export const faceAt = (room, go, id, k) => { const p = room.puzzles[id], a = go.deal[id].answer[k]; return p.kind === 'order' ? a : p.inputs[k].faces.length === 6 && /^[A-Z]$/.test(p.inputs[k].faces[a]) ? p.inputs[k].faces[a] : a; };

// ---- one made by chance -----------------------------------------------------------------------------------------------------------------
export const LEVELS = Object.freeze({ easy: 'Easy', middle: 'Middling', hard: 'Hard' });
export const LOCKS_MAX = 7;          // the six things that open, and the way out
/**
 * A room made by chance that can be finished: `locks` things to open, the way out last. Each one opened holds what the next one
 * needs, or half of it, so everything found is used. The maker then changes whatever they like.
 */
export function mixDesign(rand = Math.random, { locks = 4, level = 'easy', name = 'A mixed room' } = {}) {
  const pickOne = (a) => a[Math.min(a.length - 1, Math.floor(rand() * a.length))], places = shuffle(WALLS.flatMap((wall) => [0, 1, 2].map((slot) => ({ wall, slot }))), rand);
  const n = whole(locks, 1, LOCKS_MAX, 4), pieces = [], add = (type) => { const p = newPiece(pieces, type, places.shift()); pieces.push(p); return p; };
  const chain = shuffle(TYPE_IDS.filter((t) => opens(t) && t !== 'door'), rand).slice(0, n - 1).map(add);
  chain.push(add('door'));
  const shows = shuffle(['painting', 'board', 'letter'], rand), hides = shuffle(['armchair', 'plant', 'coat', 'globe', 'cat', 'fireplace', 'window', 'clock'], rand);
  let kinds = [];
  const hard = level === 'hard', put = (hold, before) => {
    // Into the newest empty thing that is opened before, else out in the room.
    const inIt = chain.slice(0, before).reverse().find((c) => !c.holds.length), out = hold.kind === 'key' ? hides : shows;
    if (inIt) inIt.holds.push(hold); else if (out.length && places.length) add(out.shift()).holds.push(hold); else chain.slice(0, before).find((c) => c.holds.length < 2)?.holds.push(hold);
  };
  chain.forEach((p, i) => {
    if (!kinds.length) kinds = shuffle(['key', 'pictures', 'numbers', 'colors', 'word', 'levers'], rand);
    const kind = kinds.shift(), len = LOCKS[kind].len;
    p.lock = readLock({ kind, ...(kind === 'word' ? { answer: pickOne(WORDS) } : len ? { length: Math.min(len[1], len[2] + (hard ? 1 : 0)) } : {}) }, p.type);
    if (kind === 'key') { put({ kind: 'key', for: p.id, name: '', look: 'key' }, i); return; }
    const clue = (how) => ({ kind: 'clue', for: p.id, how, tells: !hard, text: '' });
    const halves = i > 0 && (hard ? rand() < 0.6 : level === 'middle' && rand() < 0.35);
    if (halves) { put(clue('first'), i); put(clue('last'), i); } else put(clue(level === 'easy' ? 'plain' : 'jumbled'), i);
  });
  // Nothing opened for nothing, and a few things that are only nice to look at.
  for (const c of chain) if (c.type !== 'door' && !c.holds.length) c.holds.push({ kind: 'thing', name: '', look: pickOne(['gem', 'coin', 'bottle']), say: '' });
  for (const t of hides.splice(0, 3)) if (places.length) add(t);
  const some = (table) => pickOne(Object.keys(table));
  return readDesign({ format: DESIGN_FORMAT, id: newId(rand), name, pieces, look: { walls: some(ROOM_LOOKS.walls), floor: some(ROOM_LOOKS.floor), light: some(ROOM_LOOKS.light), beams: rand() < 0.5, panel: rand() < 0.4 } });
}
/**
 * Put what `id` needs somewhere in the room, for somebody who would rather not choose: its key in a thing to look behind, its
 * clue on a thing to read, or in something that is opened before it. Returns where it went (a piece), or null when there is no
 * place left. MUTATES `d`.
 */
export function helpOpen(d, id, rand = Math.random) {
  const p = byId(d, id), kind = p?.lock?.kind;
  if (!kind || kind === 'none') return null;
  const key = kind === 'key', group = key ? 'stands' : 'shows', hold = readHold(key ? { kind: 'key', for: id } : { kind: 'clue', for: id });
  const some = (a) => a[Math.min(a.length - 1, Math.floor(rand() * a.length))];
  // What can be opened without it.
  const order = walk(d).order.filter((o) => o.do === 'open').map((o) => o.p), mine = order.findIndex((x) => x.id === id);
  const before = (mine < 0 ? order : order.slice(0, mine)).filter((x) => x.type !== 'door');
  let host = some(d.pieces.filter((x) => TYPES[x.type].group === group && !x.holds.length)) || before.find((x) => !x.holds.length);
  const at = freePlace(d.pieces, p.wall);
  if (!host && at) {
    const may = TYPE_IDS.filter((t) => TYPES[t].group === group), unused = may.filter((t) => !d.pieces.some((x) => x.type === t));
    host = newPiece(d.pieces, some(unused.length ? unused : may), at);
    d.pieces.push(host);
  }
  host ||= before.find((x) => x.holds.length < roomIn(x.type));
  if (!host) return null;
  host.holds.push(hold);
  return host;
}
