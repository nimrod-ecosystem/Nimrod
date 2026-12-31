// maker_walls.js: BRICKBREAKER, TAKEN APART: its walls, brick by brick, and its kinds of bricks (row 2.878, beta). One of the kinds in maker_lists.js, which says what the
// shape is; maker_stranded.js is the pattern. What a set of walls is, and whether one is right, is brick_walls.js.
//
// A brick is changed two ways: a row is typed as letters, or picked a place at a time, which one switch can do. Whatever wall is changed is the one that comes up in the
// middle (`trying`), so what somebody did is what they see.
import { COUNT, GIVES, LETTERS, OUR_WALLS, SET_KEY, TEXT, WALLS_ROW, checkWalls, fitRow, inOrder, ownWalls, roomIn, rowsOfShape } from './brick_walls.js';
import { WALL_SHAPES, WALL_SHAPE_NAMES } from './breakout.js';

const edit = (s, f) => { const x = structuredClone(s); f(x); return x; };
const opt = (value, label = String(value)) => ({ value: String(value), label });
const last = (part) => Math.max(0, ...Object.values(part).map((x) => x.order)) + 10;
const freeId = (base, taken) => { let n = 1; while (Object.hasOwn(taken, `${base}${n}`)) n += 1; return `${base}${n}`; };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const GAP = '.';
const COLORS = [['row', 'The color of its row'], [0, 'The theme’s first brick color'], [1, 'The theme’s second brick color'], [2, 'The theme’s third brick color'], [3, 'The theme’s fourth brick color']];
/** What is in a place, by its name: a letter alone says little to somebody counting along a row. */
const inWords = (s, c) => (c === GAP ? 'a gap' : s.kinds[c].name);

/** The paddle and the ball go back to how they were with the next wall. A ball somebody was given is theirs. */
const doesWords = (g) => (g ? `When it goes: ${GIVES[g].label.toLowerCase()}${g === 'ball' ? '' : ', until the next wall'}. Its mark is ${GIVES[g].mark}.` : 'When it goes, nothing else happens.');

// KEPT HERE: it is what the Module Maker shows of a set of walls, through maker_lists.js. The walls themselves are brick_walls.js, for any game.
function wallParts(s) {
  const words = (label, at, k, most, long) => ({ label, v: at(s)[k] || '', most, long, set: (v) => edit(s, (x) => { at(x)[k] = v; }) });
  const number = (label, at, k) => ({ label, v: at(s)[k], number: true, set: (v) => edit(s, (x) => { at(x)[k] = Number(v); }) });
  const kinds = inOrder(s.kinds), walls = inOrder(s.walls), what = () => [...kinds.map((k) => opt(k.id, `${k.name} (${k.id})`)), opt(GAP, 'A gap')];
  const parts = [{ title: 'The walls', rows: [
    { say: [words('Its name', (x) => x, 'name', TEXT.name)], acts: [] }, { say: [words('One line about it', (x) => x, 'about', TEXT.about, true)], acts: [] },
    { say: [s.after === 'more' ? 'After the last wall, new ones are made fresh for as long as somebody plays.' : 'After the last wall, it goes round to the first.'],
      acts: [{ label: s.after === 'more' ? 'Go round to the first instead' : 'Make new ones after the last instead', go: () => edit(s, (x) => { x.after = s.after === 'more' ? 'again' : 'more'; }) }] },
    { say: [`In a row, a letter is a brick and a dot is a gap: ${kinds.map((k) => `${k.id} is ${k.name}`).join(', ')}.`], acts: [] }] }];
  walls.forEach((w, i) => {
    const at = (x) => x.walls[w.id], change = (f) => edit(s, (x) => { f(at(x), x); if (x.walls[w.id]) x.trying = w.id; }), put = (n, c, k) => change((y) => { y.rows[n] = y.rows[n].slice(0, c) + k + y.rows[n].slice(c + 1); });
    const rows = [{ say: [{ label: 'Its name', v: w.name, most: TEXT.name, set: (v) => change((y) => { y.name = v; }) }], acts: [walls.length > 1 && s.trying !== w.id && { label: 'Show this one', go: () => change(() => {}) }] }];
    w.rows.forEach((r, n) => rows.push({ say: [{ label: `Row ${n + 1}`, v: r, most: roomIn(w.across, n), set: (v) => change((y) => { y.rows[n] = v; }) }], acts: [
      { label: 'Change one', title: 'Which one, from the left?', options: () => [...r].map((c, p) => opt(p, `${p + 1}: ${inWords(s, c)}`)), go: (p) => ({ title: 'What goes there?', options: what, go: (k) => put(n, Number(p), k) }) },
      { label: 'Fill the row', title: 'With what?', options: what, go: (k) => change((y) => { y.rows[n] = k.repeat(roomIn(w.across, n)); }) },
      w.rows.length > COUNT.rows[0] && { label: 'Take this row out', go: () => change((y) => { y.rows = y.rows.filter((_, m) => m !== n).map((t, m) => fitRow(t, roomIn(w.across, m))); }) }] }));
    rows.push({ say: [`${w.across} bricks across, and one more in every other row, which is moved over half a brick.`], acts: [
      w.rows.length < COUNT.rows[1] && { label: 'Another row', title: 'Full of what?', options: what, go: (k) => change((y) => { y.rows.push(k.repeat(roomIn(w.across, y.rows.length))); }) },
      { label: 'Wider or narrower', title: 'How many bricks across?', options: () => Array.from({ length: COUNT.across[1] - COUNT.across[0] + 1 }, (_, k) => opt(COUNT.across[0] + k)), go: (a) => change((y) => { y.across = Number(a); y.rows = y.rows.map((t, m) => fitRow(t, roomIn(y.across, m))); }) },
      { label: 'Make the right side match the left', go: () => change((y) => { y.rows = y.rows.map((t) => [...t].map((c, p) => t[Math.min(p, t.length - 1 - p)]).join('')); }) },
      walls.length < COUNT.walls && { label: 'Another like this', go: () => edit(s, (x) => { const id = freeId('wall', x.walls); x.walls[id] = { ...structuredClone(at(x)), name: `${w.name} again`.slice(0, TEXT.name), order: last(x.walls) }; x.trying = id; }) },
      i > 0 && { label: 'Play it earlier', go: () => change((y, x) => { const before = x.walls[walls[i - 1].id], o = y.order; y.order = before.order; before.order = o; if (y.order === before.order) before.order += 1; }) },
      { label: 'Take this wall away', go: () => edit(s, (x) => { delete x.walls[w.id]; if (x.trying === w.id) delete x.trying; }) }] });
    parts.push({ title: `Wall ${i + 1}: ${w.name}`, rows });
  });
  if (walls.length < COUNT.walls) parts.push({ title: 'More walls', rows: [{ say: [], acts: [{ label: 'New wall', title: 'Starting from what?', options: () => WALL_SHAPES.map((id) => opt(id, cap(WALL_SHAPE_NAMES[id]))), go: (shape) => edit(s, (x) => {
    const id = freeId('wall', x.walls); x.walls[id] = { order: last(x.walls), name: `Wall ${walls.length + 1}`, across: 8, rows: rowsOfShape(shape, { kind: kinds[0].id }) }; x.trying = id; }) }] }] });
  const free = LETTERS.filter((l) => !Object.hasOwn(s.kinds, l));
  parts.push({ title: 'Kinds of bricks', rows: [...kinds.map((k) => { const at = (x) => x.kinds[k.id]; return {
    say: [words(`${k.id}: its name`, at, 'name', TEXT.name), number('Hits it takes', at, 'hits'), number('Points', at, 'points'), doesWords(k.gives)],
    acts: [{ label: 'What it does', title: 'When this brick goes?', options: () => [opt('', 'Nothing else'), ...Object.entries(GIVES).map(([id, g]) => opt(id, g.label))], go: (id) => edit(s, (x) => { at(x).gives = id; }) },
      { label: 'Another color', title: 'What color is it?', options: () => COLORS.map(([v, l]) => opt(v, l)), go: (c) => edit(s, (x) => { at(x).color = c === 'row' ? 'row' : Number(c); }) },
      kinds.length > 1 && { label: 'Take this kind away', go: () => edit(s, (x) => { delete x.kinds[k.id]; for (const w of Object.values(x.walls)) w.rows = w.rows.map((r) => r.replaceAll(k.id, GAP)); }) }] }; }),
  { say: [], acts: [free.length && { label: 'New kind of brick', go: () => edit(s, (x) => { x.kinds[free[0]] = { order: last(x.kinds), name: 'New brick', hits: 1, points: 1, gives: '', color: 'row' }; }) }] }] });
  return parts.map((p) => ({ ...p, rows: p.rows.map((r) => ({ ...r, acts: r.acts.filter(Boolean) })) }));
}

export const BRICK_WALLS = {
  noun: 'set of walls', row: WALLS_ROW,
  about: 'A set is walls of bricks, one after another, and what each kind of brick does.',
  all: async (row) => [...OUR_WALLS, ...ownWalls(row)].map((s) => ({ name: s.name, list: s })),
  shape: (raw) => { const r = checkWalls(raw, { shape: true }); return { list: r.set, why: r.problems[0] || '' }; },
  wrong: (s) => { const { problems, advice } = checkWalls(s); return { problems, advice }; },
  parts: wallParts,
  given: (s) => ({ givenWalls: s }),
  keep: (s, id, now) => { const { trying, ...walls } = structuredClone(s); return { [SET_KEY + id]: { walls, updated: Math.round(now) } }; },
  kept: 'It is with your walls now. In Brick breaker’s settings, pick walls somebody drew.', keepLabel: 'Keep it with my walls',
};
