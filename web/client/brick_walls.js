// brick_walls.js: WALLS OF BRICKS SOMEBODY DREW, one after another, and the kinds of bricks in them (row 2.878, beta).
//
// Mike, 2026-12-29: "We can open up Brickbreaker next." This is what is inside it as a list: a set of walls. modules/brickbreaker.js plays one, maker_walls.js takes
// one apart in the Module Maker, and breakout.js has the rules. How fast the ball goes, how wide the paddle is, and how many balls there are stay in the panel's
// settings, so a set plays at the speed of whoever is playing it.
//
//   a set   { schema, name, about, after, kinds: { a: kind }, walls: { id: wall } }            after: 'again' (round to the first) or 'more' (walls made fresh, for good)
//   a kind  { order, name, hits, points, gives, color }       its id is one letter. `gives`: '' or one of GIVES. `color`: 'row', or 0 to 3 for one of the theme's four
//   a wall  { order, name, across, rows: ['aab.baa', ...] }   a letter for each brick, and a dot for a gap. Every other row is moved over half a brick, so it has one more
//
// TWO CHECKS, as in maker_lists.js. `shape`: could it be shown; if not, `set` is null. The full one also says why it can't be played yet.
import { DRAWN_GIVES, ROWS_MOST, WALL_SHAPES, WALL_SHAPE_NAMES, makeWall } from './breakout.js';

export const WALLS_SCHEMA = 'nimrod.walls.v1';
export const WALLS_ROW = 'brick_walls', SET_KEY = 'walls_';      // where somebody's own are kept
export const TEXT = Object.freeze({ name: 60, about: 400 });     // letters: a button, and what fits beside a panel
// ARGUED: 40 walls is an hour or more of play. Eight kinds is as many as anybody can tell apart. Fewer than 5 across is a brick wider than the paddle, and more than 12 is
// thinner than the ball can be followed to. Nine hits is one figure on the brick. The set stays far below what a project keeps (maker_project.js SET_MOST).
export const COUNT = Object.freeze({ walls: 40, kinds: 8, across: [5, 12], rows: [1, ROWS_MOST], hits: [1, 9], points: [0, 99] });
export const LETTERS = Object.freeze([...'abcdefgh']);
const LONG = 120;       // hits in one wall: past this it takes many minutes at the slow speed, which is worth saying and no reason to refuse it
/** What a brick can do when it goes. `mark` is on the brick, so it is never told by color alone. */
export const GIVES = Object.freeze({
  wide: { label: 'The paddle gets wider', mark: '↔' },
  slow: { label: 'The ball slows down', mark: '−' },
  fast: { label: 'The ball speeds up', mark: '+' },
  ball: { label: 'One more ball', mark: '●' },
});
if (Object.keys(GIVES).join() !== DRAWN_GIVES.join()) console.error('brick_walls: what a brick can do is not what breakout.js knows');

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const okId = (v) => typeof v === 'string' && /^[a-z][\w-]{0,39}$/i.test(v);
/** The parts of one, in order. What is kept can come back with its keys in any order, so the order is written down. */
export const inOrder = (part) => Object.entries(obj(part) || {}).map(([id, x]) => ({ ...x, id })).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
/** How many bricks fit in row `i` of a wall `across` wide. */
export const roomIn = (across, i) => across + (i % 2);
const GAP = '.';
/** A row made to fit: more gaps, or cut. */
export const fitRow = (row, room) => row.slice(0, room).padEnd(room, GAP);

class Bad extends Error {}
/** Is it a set of walls? { set, problems, advice }. The set given back is a clean copy. PURE. */
export function checkWalls(raw, { shape = false } = {}) {
  const no = (why) => { throw new Bad(why); };
  const tidy = (v, most) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '');
  const words = (v, what) => tidy(v, TEXT.name) || no(`${what} needs a name.`);
  const num = (v, [least, most], what) => (Number.isInteger(v) && v >= least && v <= most ? v : no(`${what} has to be a whole number from ${least} to ${most}.`));
  const order = (x, i) => (Number.isFinite(x.order) ? x.order : (i + 1) * 10);
  let set;
  try {
    if (!obj(raw) || raw.schema !== WALLS_SCHEMA) no('That is not a set of walls.');
    const kindsIn = Object.entries(obj(raw.kinds) || {}), wallsIn = Object.entries(obj(raw.walls) || {});
    if (!kindsIn.length) no('It needs a kind of brick.');
    if (kindsIn.length > COUNT.kinds) no(`There can be ${COUNT.kinds} kinds of bricks at most.`);
    if (wallsIn.length > COUNT.walls) no(`There can be ${COUNT.walls} walls at most.`);
    const kinds = Object.fromEntries(kindsIn.map(([id, k], i) => {
      if (!LETTERS.includes(id) || !obj(k)) no('One of the kinds of bricks is not right.');
      const name = words(k.name, `Brick ${id}`);
      if (k.gives && !Object.hasOwn(GIVES, k.gives)) no(`${name} does something this game can’t do.`);
      return [id, { order: order(k, i), name, hits: num(k.hits, COUNT.hits, `Hits for ${name}`), points: num(k.points, COUNT.points, `Points for ${name}`), gives: k.gives || '', color: [0, 1, 2, 3].includes(k.color) ? k.color : 'row' }];
    }));
    const letters = Object.keys(kinds).sort();
    const walls = Object.fromEntries(wallsIn.map(([id, w], i) => {
      if (!okId(id) || !obj(w)) no('One of the walls is not right.');
      const name = words(w.name, 'A wall'), across = num(w.across, COUNT.across, `Bricks across in ${name}`);
      if (!Array.isArray(w.rows) || w.rows.length < COUNT.rows[0] || w.rows.length > COUNT.rows[1]) no(`${name} can have from ${COUNT.rows[0]} to ${COUNT.rows[1]} rows.`);
      const rows = w.rows.map((r, n) => {
        const t = typeof r === 'string' ? r.trim().toLowerCase().replace(/ /g, GAP) : '', room = roomIn(across, n), odd = [...t].find((c) => c !== GAP && !Object.hasOwn(kinds, c));
        if (odd !== undefined) no(`There is no brick called “${odd}”. Use ${letters.join(', ')}, or a dot for a gap.`);
        if (t.length > room) no(`Row ${n + 1} of ${name} has room for ${room} bricks, and that is ${t.length}.`);
        return fitRow(t, room);
      });
      return [id, { order: order(w, i), name, across, rows }];
    }));
    set = { schema: WALLS_SCHEMA, id: okId(raw.id) ? raw.id : 'mine', name: words(raw.name, 'The set'), about: tidy(raw.about, TEXT.about), after: raw.after === 'more' ? 'more' : 'again', kinds, walls,
      ...(okId(raw.trying) && Object.hasOwn(walls, raw.trying) ? { trying: raw.trying } : {}) };     // the wall somebody is working on, so the maker shows that one
  } catch (err) { if (!(err instanceof Bad)) throw err; return { set: null, problems: [err.message], advice: [] }; }
  if (shape) return { set, problems: [], advice: [] };
  const problems = [], advice = [], all = inOrder(set.walls);
  if (!all.length) problems.push('It needs a wall.');
  for (const w of all) {
    const bricks = [...w.rows.join('')].filter((c) => c !== GAP), hits = bricks.reduce((n, c) => n + set.kinds[c].hits, 0);
    if (!bricks.length) problems.push(`${w.name} has no bricks in it.`);
    else if (hits > LONG) advice.push(`${w.name} takes ${hits} hits. That is a long time on one wall.`);
  }
  const used = new Set(all.flatMap((w) => [...w.rows.join('')])), ball = inOrder(set.kinds).find((k) => k.gives === 'ball' && used.has(k.id));
  if (ball) advice.push(`${ball.name} gives one more ball, and that only counts when Balls per game is set to a number.`);
  return { set, problems, advice };
}

// ---- the ones that come with the game ----
/** One of breakout.js's shapes, written as rows. PURE. */
export function rowsOfShape(shape, { rows = 4, across = 8, kind = 'a' } = {}) {
  const out = Array.from({ length: rows }, (_, i) => Array(roomIn(across, i)).fill(GAP));
  for (const b of makeWall({ rows, cols: across, shape })) out[b.row][b.col] = kind;
  return out.map((r) => r.join(''));
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const listed = (l) => Object.fromEntries(l.map(([id, x], i) => [id, { order: (i + 1) * 10, ...x }]));
const SHAPES_SET = {
  schema: WALLS_SCHEMA, id: 'shapes', name: 'Seven shapes', about: 'The whole wall, then six shapes cut out of it.', after: 'again',
  kinds: listed([['a', { name: 'Brick', hits: 1, points: 1, gives: '', color: 'row' }]]),
  walls: listed(WALL_SHAPES.map((s) => [s, { name: cap(WALL_SHAPE_NAMES[s]), across: 8, rows: rowsOfShape(s) }])),
};
const KINDS_SET = {
  schema: WALLS_SCHEMA, id: 'surprises', name: 'Bricks that do things', about: 'Some bricks take two hits, and some change the ball or the paddle when they go.', after: 'more',
  kinds: listed([['a', { name: 'Brick', hits: 1, points: 1, gives: '', color: 'row' }], ['b', { name: 'Strong brick', hits: 2, points: 2, gives: '', color: 'row' }],
    ['c', { name: 'Wide brick', hits: 1, points: 1, gives: 'wide', color: 0 }], ['d', { name: 'Slow brick', hits: 1, points: 1, gives: 'slow', color: 2 }]]),
  walls: listed([
    ['gate', { name: 'The gate', across: 8, rows: ['aaaaaaaa', 'abaacaaba', 'aa.aa.aa', 'aaa...aaa'] }],
    ['window', { name: 'The window', across: 8, rows: ['bbbbbbbb', 'aa.....aa', 'aa.cd.aa', 'aa.....aa', 'aaaaaaaa'] }],
    ['pond', { name: 'The pond', across: 8, rows: ['..aaaa..', '.abbdbba.', 'abbccbba', '.abbdbba.', '..aaaa..'] }],
  ]),
};
const deep = (v) => { if (v && typeof v === 'object') { Object.values(v).forEach(deep); Object.freeze(v); } return v; };
export const OUR_WALLS = Object.freeze([deep(SHAPES_SET), deep(KINDS_SET)]);

/** What stages.js is given: each wall, with what breakout.js lays. PURE. */
export const stagesOf = (set) => inOrder(set.walls).map((w) => ({ id: w.id, name: w.name, what: { name: w.name, across: w.across, rows: w.rows, kinds: set.kinds } }));
/** Somebody's own, from the row they are kept in: newest first, and only what can be played. PURE. */
export const ownWalls = (row) => Object.entries(obj(row) || {}).filter(([k]) => k.startsWith(SET_KEY)).sort((a, b) => (Number(b[1]?.updated) || 0) - (Number(a[1]?.updated) || 0))
  .flatMap(([k, v]) => { const c = checkWalls(v?.walls); return c.set && !c.problems.length ? [{ ...c.set, id: k }] : []; });
