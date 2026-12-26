// brick_board.js — A GAME BOARD BUILT FROM NIMROD BRICKS: ITS ROAD READ AS A PATH, AND A FIRST BOARD. No DOM.
//
// Mike, 2026-12-25: "a collection of like 160 by 160 by 5 bricks, to make the base of the board. And then on top of it ... paths
// that you build ... so it's just one lane. And then you could have them splinter off ... And then in the spots where there
// aren't the lanes, you could put up whatever sort of decorations". And on which squares are the path: "that would just be
// pieces we already have".
//
// *** SO THE PIECES SAY IT, AND NOBODY NUMBERS ANYTHING. *** A road is a flat-topped piece (part 'flat') with `road` on; each 40 mm
// cell of it is a space. A one-cell road piece can be marked start, bonus or surprise. The start piece has an arrow (its turn),
// and the order follows from that: `boardPath`. FOR: a road moved, turned or undone is still right, since nothing is stored about
// it anywhere else. AGAINST: two lanes side by side cannot be told apart, so a road keeps one empty cell beside it, and
// `problems` says where it does not.
//
// AT A FORK a stretch of road between two forks goes one way, and from every space there is a way home to Start: a long way round and
// a short cut both lead on. A road that stops is a problem and not an end: nobody in the game is ever sent back, so they would be
// stuck there.
//
// The board on the screen is the game's; a printed one is the same data. The base and the flat piece are both parts the CAD side
// already makes (modl_160x160x5_sockets_v1, and row 2.82's closed-face plate the other way up).

import { GRID, newId, normalizeBuild, roadCells, heightAt, ROAD_WAYS, SPACE_KINDS } from './brick_builder.js';
import { isoProject } from './brick_parts.js';

export { SPACE_KINDS };
const key = (x, z) => `${x},${z}`;
const where = (c) => `${c.x + 1} across and ${c.z + 1} back`;

/**
 * The road of a build as spaces in order: { spaces: [{ x, z, y, kind, next: [index] }], problems: [sentence] }. `x`, `z` are cells,
 * `y` the top in mm, `kind` 'start' | 'challenge' | 'bonus' | 'surprise'. spaces[0] is Start. `next`: one way on, two or more a
 * choice, first the one furthest left as you come to it, then clockwise. `stars`: 1 to 5 on a challenge that says what it is worth (left out:
 * the game's own number). `problems` is empty for a board that plays. Pure.
 */
export function boardPath(build) {
  const problems = [];
  const all = roadCells(build?.parts || []);
  if (!all.length) return { spaces: [], problems: ['There is no road on it yet.'] };
  const covered = all.filter((c) => heightAt(build.parts, c.x, c.z) > c.y);
  if (covered.length) problems.push(`Something stands on the road, ${where(covered[0])}.`);
  const at = new Map(all.filter((c) => !covered.includes(c)).map((c) => [key(c.x, c.z), c]));
  const cells = [...at.values()];
  const beside = new Map(cells.map((c) => [c, ROAD_WAYS.map(([dx, dz]) => at.get(key(c.x + dx, c.z + dz))).filter((n) => n && n.y === c.y)]));
  const starts = cells.filter((c) => c.space === 'start');
  if (!starts.length) return { spaces: [], problems: [...problems, 'There is no Start piece.'] };
  if (starts.length > 1) problems.push('There is more than one Start piece.');
  const wide = cells.find((c) => [[1, 0], [0, 1], [1, 1]].every(([dx, dz]) => at.get(key(c.x + dx, c.z + dz))?.y === c.y));
  if (wide) problems.push(`The road is two lanes wide, ${where(wide)}. Leave a space between lanes.`);
  const start = starts[0];
  const [dx, dz] = ROAD_WAYS[start.rot];
  const out = beside.get(start).find((n) => n.x === start.x + dx && n.z === start.z + dz);
  if (!out) return { spaces: [], problems: [...problems, 'The arrow on the Start piece does not point along the road. Turn it.'] };

  // The stretches between forks. Start is two ends: 'S' where the road leaves it, 'E' where it comes back.
  const fork = (c) => c === start || beside.get(c).length !== 2;
  const stretches = []; const seen = new Set();
  for (const from of cells.filter(fork)) for (const first of beside.get(from)) {
    if (seen.has(`${key(from.x, from.z)}>${key(first.x, first.z)}`)) continue;
    const run = [from]; let was = from; let c = first;
    while (!fork(c)) { run.push(c); const on = beside.get(c).find((n) => n !== was); was = c; c = on; }
    run.push(c);
    const last = run[run.length - 2];
    seen.add(`${key(from.x, from.z)}>${key(first.x, first.z)}`).add(`${key(c.x, c.z)}>${key(last.x, last.z)}`);
    const end = (cell, next) => (cell !== start ? cell : next === out ? 'S' : 'E');
    stretches.push({ a: end(from, first), b: end(c, last), run });
  }
  // Which way each stretch goes. First one way from Start to where the road comes back into it. Then, again and again, a way across
  // between two places already in the order, which goes from the earlier to the later. So everywhere has a way in from Start and a
  // way on to it, however the road splits. What is left over leads away from the rest and does not come back: said below.
  const next = new Map(cells.map((c) => [c, []]));
  const line = ['S']; const laid = new Set();
  const lay = (steps) => { for (const { s: st, turned } of steps) { laid.add(st); const run = turned ? [...st.run].reverse() : st.run; for (let k = 0; k + 1 < run.length; k++) next.get(run[k]).push(run[k + 1]); } };
  const back = (steps) => [...steps].reverse().map(({ s: st, turned, from, to }) => ({ s: st, turned: !turned, from: to, to: from }));
  /** A way from `from`, over stretches not laid yet and places not in the order, to one that `ends` says: the shortest for the
   *  first of its first steps that has one. Each first step is looked down by itself, or a way round and back would be missed. */
  const ways = (n, steps) => stretches.flatMap((st) => (laid.has(st) || steps.some((q) => q.s === st) ? []
    : [[st.a, st.b, false], [st.b, st.a, true]].filter(([a]) => a === n).map(([a, b, turned]) => ({ s: st, turned, from: a, to: b }))));
  const wayFrom = (from, ends) => {
    for (const first of ways(from, [])) {
      const been = new Set([first.to]); const queue = [[first]];
      while (queue.length) {
        const steps = queue.shift(); const n = steps[steps.length - 1].to;
        if (ends(n)) return steps;
        if (line.includes(n)) continue;
        for (const q of ways(n, steps)) if (!been.has(q.to)) { been.add(q.to); queue.push([...steps, q]); }
      }
    }
    return null;
  };
  const main = wayFrom('S', (n) => n === 'E');
  if (main) { lay(main); line.push(...main.map((q) => q.to)); }
  for (let went = true; went;) {
    went = false;
    for (const u of [...line]) {
      const across = wayFrom(u, (n) => n !== u && line.includes(n)) || wayFrom(u, (n) => n === u);
      if (!across) continue;
      const v = across[across.length - 1].to; const first = line.indexOf(u) <= line.indexOf(v);
      const steps = first ? across : back(across);
      lay(steps);
      line.splice(line.indexOf(first ? u : v) + 1, 0, ...steps.slice(0, -1).map((q) => q.to));
      went = true;
      break;
    }
  }
  for (let out1; (out1 = line.map((u) => wayFrom(u, () => true)).find(Boolean));) { lay(out1); if (!line.includes(out1[0].to)) line.push(out1[0].to); }

  // The choices at a fork in a steady order: clockwise from the way in, so left stays left each time.
  const way = (a, b) => ROAD_WAYS.findIndex(([x, z]) => b.x === a.x + x && b.z === a.z + z);
  const into = new Map(); for (const c of cells) for (const n of next.get(c)) if (!into.has(n)) into.set(n, c);
  for (const c of cells) {
    const back = into.has(c) ? way(c, into.get(c)) : 2;
    next.get(c).sort((a, b) => ((way(c, a) - back + 4) % 4) - ((way(c, b) - back + 4) % 4));
  }

  // Numbered as they are walked: the main way first, each side way after it.
  const order = new Map(); const todo = [start];
  while (todo.length) {
    let c = todo.pop();
    while (c && !order.has(c)) {
      order.set(c, order.size);
      const [on, ...others] = next.get(c).filter((n) => !order.has(n));
      todo.push(...others.reverse());
      c = on;
    }
  }
  const lost = cells.filter((c) => !order.has(c));
  if (lost.length) problems.push(`${lost.length === 1 ? 'One space of road is' : `${lost.length} spaces of road are`} never reached from Start, the first ${where(lost[0])}.`);
  const spaces = [...order.keys()].map((c) => ({ x: c.x, z: c.z, y: c.y, kind: c === start ? 'start' : c.space && c.space !== 'start' ? c.space : 'challenge', ...(c.stars && c !== start ? { stars: c.stars } : {}), next: next.get(c).map((n) => order.get(n)) }));
  const home = new Set([0]);
  for (let went = true; went;) { went = false; spaces.forEach((q, k) => { if (!home.has(k) && q.next.some((n) => home.has(n))) { home.add(k); went = true; } }); }
  // The last space of a road that ends; or, going round and round with no way back, the first space of that.
  const stops = spaces.filter((q, k) => !q.next.length || (!home.has(k) && spaces.every((r, m) => home.has(m) || r.next.length)));
  if (stops.length) problems.push(`The road stops, ${where(stops[0])}. Join it back to the road.`);
  return { spaces, problems };
}

/** Where a playing piece stands on a space: a point in the picture `buildSvg` draws of the same build, unturned. Pure. */
export function boardPoint(space) {
  const [x, y] = isoProject((space.x + 0.5) * GRID, space.y, (space.z + 0.5) * GRID);
  return { x, y };
}

/** One line on a board's road, for the builder; '' when there is no road. Pure. */
export function boardWords(build) {
  if (!roadCells(build?.parts || []).length) return '';
  const { spaces, problems } = boardPath(build);
  if (problems.length) return `The road: ${problems.join(' ')}`;
  const forks = spaces.filter((s) => s.next.length > 1).length;
  return `The road is ready to play: ${spaces.length} spaces${forks ? `, ${forks} ${forks === 1 ? 'fork' : 'forks'}` : ''}.`;
}

// ---- a board written as a map ---------------------------------------------------------------------------------------------
// One letter a cell. FOR a map: a person or an AI can draw one in a text box and see the board in it.
//   > < ^ v  Start, and which way it goes     #  road     B  bonus     ?  surprise
//   T tree    L light tower    M mound    W water    1 to 5  worth that many stars
//   H a house of two cells by two (its other three cells: h)    .  nothing
const BASE = 4;                                  // cells in a 160 mm base plate, and the longest road piece: both fit a 180 mm printer
const GRASS = '#6f9a5b'; const KERB = '#565b63'; const WATER = '#4f8fb8'; const TRUNK = '#8a6040'; const LEAF = '#3f7a4d';
const STARTS = Object.freeze({ '>': 0, v: 1, '<': 2, '^': 3 });
const SIGNS = Object.freeze({ B: 'bonus', '?': 'surprise' });
const STANDS = Object.freeze({     // [size mm (wide, deep, high), color], from the ground up
  T: [[40, 40, 40, TRUNK], [40, 40, 40, LEAF]], M: [[40, 40, 40, LEAF]],
  L: [[40, 40, 40, 'theme3'], [40, 40, 40, 'theme1'], [40, 40, 40, 'theme5']],
  H: [[80, 80, 40, 'theme3'], [40, 80, 40, 'theme1']],
});

/** A map's text as rows: { rows, w, d, is(x, z) }, anything missing a '.'. Pure. */
export function mapRows(text) {
  const rows = String(text ?? '').split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
  return { rows, w: Math.max(0, ...rows.map((r) => r.length)), d: rows.length, is: (x, z) => rows[z]?.[x] || '.' };
}
/** The base plates under a map, each given to `add(x, z, wide, deep)` in cells. */
export function basePlates(w, d, add) {
  for (let z = 0; z < d; z += BASE) for (let x = 0; x < w; x += BASE) add(x, z, Math.min(BASE, w - x), Math.min(BASE, d - z));
}
/**
 * Straight runs of one letter as pieces: [{ x, z, w, d }] in cells. Cut so that no cut falls on the line between two base plates: these
 * pieces are what holds those together, so a map keeps its marked spaces off that line too (columns and rows 4, 5, 8, 9, counted
 * from 1). Pure.
 */
export function cutRuns({ w, d, is }, letter) {
  const out = []; const used = new Set();
  for (const along of [true, false]) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
    const cell = (i) => (along ? [x + i, z] : [x, z + i]);
    const free = (i) => is(...cell(i)) === letter && !used.has(key(...cell(i)));
    let n = 0; while (free(n)) n += 1;
    if (!n || (along && n === 1 && (is(x, z + 1) === letter || is(x, z - 1) === letter))) continue;   // left for the other way
    const from = along ? x : z;
    let len = Math.min(n, BASE);
    if (len > 1 && len < n && (from + len) % BASE === 0) len -= 1;
    for (let i = 0; i < len; i++) used.add(key(...cell(i)));
    out.push({ x, z, w: along ? len : 1, d: along ? 1 : len });
  }
  return out;
}

/** A map's text as a board: base plates, road pieces and decorations, with enough dowels to hold it. Null when it is empty. Pure. */
export function boardFromMap(text, { name = 'Game board' } = {}) {
  const map = mapRows(text); const { w, d, is } = map;
  if (!w) return null;
  const parts = [];
  const add = (part, x, z, cw, cl, h, colour, more = {}) => parts.push({ id: `p${parts.length + 1}`, part, w: cw * GRID, l: cl * GRID, h, x: x * GRID, z: z * GRID, y: 0, rot: 0, colour, ...more });
  basePlates(w, d, (x, z, cw, cl) => add('baseplate', x, z, cw, cl, 5, GRASS));
  const runs = (letter, colour, more) => { for (const r of cutRuns(map, letter)) add('flat', r.x, r.z, r.w, r.d, 10, colour, more); };
  runs('#', KERB, { road: 1 });
  runs('W', WATER, {});
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
    const c = is(x, z);
    if (c in STARTS) add('flat', x, z, 1, 1, 10, 'theme1', { road: 1, space: 'start', rot: STARTS[c] });
    else if (/[1-5]/.test(c)) add('flat', x, z, 1, 1, 10, 'theme3', { road: 1, stars: Number(c) });
    else if (SIGNS[c]) add('flat', x, z, 1, 1, 10, c === 'B' ? 'theme5' : 'theme4', { road: 1, space: SIGNS[c] });
    else for (const [sw, sd, h, colour] of STANDS[c] || []) add('brick', x, z, sw / GRID, sd / GRID, h, colour);
  }
  return normalizeBuild({ id: newId(), name, floor: { w: w * GRID, d: d * GRID }, parts: settleOrder(parts), dowels: { mode: 'practical' } });
}
/** Heights by adding up what is under each part, in the order put down, so a stack keeps its order when it settles. */
export function settleOrder(parts) {
  const tops = new Map();
  return parts.map((p) => {
    const cells = []; for (let x = p.x; x < p.x + p.w; x += GRID) for (let z = p.z; z < p.z + p.l; z += GRID) cells.push(key(x, z));
    const y = Math.max(0, ...cells.map((k) => tops.get(k) || 0));
    for (const k of cells) tops.set(k, y + p.h);
    return { ...p, y };
  });
}

/** Our boards. 12 by 12 cells is nine base plates, 480 mm square: a table's middle. */
export const BOARDS = Object.freeze({
  garden: Object.freeze({ name: 'Garden road', map: `
>#B###?###B#
#....#.....#
?.Hh.5.T...?
#.hh.#...L.#
#....#.....#
#.T..#.WWW.#
B....B.WWW.B
#..T.#.WWW.#
#....#.....#
#.M..#.T.Hh#
?....#...hh?
##B##?###B##` }),
});
export function boardBuild(id = 'garden') { const b = BOARDS[id]; return b ? boardFromMap(b.map, { name: b.name }) : null; }
