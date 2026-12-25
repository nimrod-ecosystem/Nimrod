// puzzle.js — ONE PUZZLE, WRITTEN DOWN AS DATA, FOR A ROOM, A LEVEL MAKER OR A STORY TO READ (row 2.786, 2026-12-25).
//
// No DOM and no clock. escape_rooms.js holds the ready-made ones; modules/escape_room.js draws and plays them.
// Checked first (register.py --find escape / puzzle / dungeon / statue / potentiometer): nothing like it existed.
//
//   puzzle  { format, id, title, story, hint, scene, target: [x, y], inputs: [...], prize: { id, label, say } }
//   input   { id, label, kind: 'turn', at: [x, y], from, step, places, answer, real }
//   room    { format, id, title, puzzles: [puzzle, ...] }     played in order
//
// 'turn' is something with a few places it can face: place k faces `from + k * step` degrees (0 is up, clockwise). The
// puzzle is solved when every input stands at its `answer`. A new kind of input is a new row in KINDS.
//
// THE SAME PUZZLE ON A TABLE. Mike, 2026-12-25: the statues are "caps on like a potentiometer", and the light is "smoke
// and mirrors". So nothing here looks at the light, only at where each input stands. A common potentiometer turns about
// 270 degrees, not all the way round, so a statue has seven places 45 degrees apart (270 between the first and the last)
// and one way it does not face. `readingToPlace` turns a knob's reading, 0 to 1, into a place. Not tried on a real one yet.

export const PUZZLE_FORMAT = 'nimrod-puzzle-1';
export const ROOM_FORMAT = 'nimrod-room-1';

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const idOf = (v) => (typeof v === 'string' && ID_RE.test(v) ? v : '');
const spot = (v) => (Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(n)) ? [v[0], v[1]] : null);
const whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

const KINDS = {
  turn(raw) {
    const { places, step, from, answer } = raw;
    if (!whole(places, 2, 24) || !Number.isFinite(step) || step <= 0 || !Number.isFinite(from) || !whole(answer, 0, places - 1)) return null;
    return { places, step, from, answer };
  },
};

function readInput(raw) {
  const read = Object.hasOwn(KINDS, raw?.kind) ? KINDS[raw.kind](raw) : null;
  const at = spot(raw?.at);
  if (!read || !at || !idOf(raw.id) || !text(raw.label)) return null;
  return { id: raw.id, label: text(raw.label), kind: raw.kind, at, ...read, real: text(raw.real) };
}

/** A puzzle, checked, or null when it cannot be played (a maker's or a stranger's file is not trusted). */
export function readPuzzle(raw) {
  if (raw?.format !== PUZZLE_FORMAT || !idOf(raw.id) || !text(raw.title) || !Array.isArray(raw.inputs)) return null;
  const inputs = raw.inputs.map(readInput), target = spot(raw.target);
  if (!inputs.length || inputs.includes(null) || !target || new Set(inputs.map((i) => i.id)).size !== inputs.length) return null;
  const prize = { id: idOf(raw.prize?.id) || 'prize', label: text(raw.prize?.label) || 'the prize', say: text(raw.prize?.say) || 'It opens!' };
  return { format: PUZZLE_FORMAT, id: raw.id, title: text(raw.title), story: text(raw.story), hint: text(raw.hint),
    scene: text(raw.scene), target, inputs, prize };
}

/** A room, checked: every puzzle in it has to be playable, or the room is null (a gap would strand the player). */
export function readRoom(raw) {
  if (raw?.format !== ROOM_FORMAT || !idOf(raw.id) || !text(raw.title) || !Array.isArray(raw.puzzles)) return null;
  const puzzles = raw.puzzles.map(readPuzzle);
  if (!puzzles.length || puzzles.includes(null)) return null;
  return { format: ROOM_FORMAT, id: raw.id, title: text(raw.title), puzzles };
}

/** A new go at a puzzle: { places: { id: place }, moves, solved }. Every input starts somewhere that is not its answer. */
export function startPuzzle(puzzle, rand = Math.random) {
  const places = {};
  for (const i of puzzle.inputs) {
    const k = Math.min(i.places - 2, Math.floor(rand() * (i.places - 1)));   // one of the others
    places[i.id] = k >= i.answer ? k + 1 : k;
  }
  return { places, moves: 0, solved: false };
}

export const inputOf = (puzzle, id) => puzzle.inputs.find((i) => i.id === id) || null;
export const isRight = (input, go) => go.places[input.id] === input.answer;
export const rightCount = (puzzle, go) => puzzle.inputs.filter((i) => isRight(i, go)).length;
/** Which way an input faces, 0 to 360 (0 up, clockwise). */
export const facing = (input, go) => (((input.from + go.places[input.id] * input.step) % 360) + 360) % 360;

/** Put an input at a place. MUTATES `go`; returns what happened: 'move', then 'right' or 'wrong' if that changed, 'solved'. */
export function putAt(puzzle, go, id, place) {
  const input = inputOf(puzzle, id);
  if (!input || go.solved || !whole(place, 0, input.places - 1) || go.places[id] === place) return [];
  const was = isRight(input, go);
  go.places[id] = place;
  go.moves += 1;
  const events = ['move'], now = isRight(input, go);
  if (now !== was) events.push(now ? 'right' : 'wrong');
  if (rightCount(puzzle, go) === puzzle.inputs.length) { go.solved = true; events.push('solved'); }
  return events;
}

/** Turn an input one place on (`d` 1) or back (-1). Past the last place is the first, so one switch reaches them all. */
export function turnBy(puzzle, go, id, d = 1) {
  const input = inputOf(puzzle, id);
  if (!input) return [];
  return putAt(puzzle, go, id, (((go.places[id] + d) % input.places) + input.places) % input.places);
}

/** The place a real knob's reading (0 to 1, end to end) stands for: the nearest one. null when it is not a number. */
export function readingToPlace(input, reading) {
  if (typeof reading !== 'number' || !Number.isFinite(reading)) return null;
  return Math.round(Math.max(0, Math.min(1, reading)) * (input.places - 1));
}
