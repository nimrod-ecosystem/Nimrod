// crossword.js — A SMALL CROSSWORD, WITH NO DOM (row 2.712): laying words out on a grid, and what has been filled in.
//
// AN OPEN-SOURCE FILLER WAS LOOKED FOR FIRST (note KY 3). The nearest is Crossword Layout Generator (Michael Wehar,
// JavaScript, listed as MIT): it is handed a list of answers and spreads all of them over a grid as big as they need. This
// needs the other way round: a fixed small grid and about a thousand possible words, choosing the ones that fit. So: a small
// one here, and nothing downloaded.
//
// A CRISS-CROSS GRID, NOT A FULL NEWSPAPER ONE, ARGUED. FOR a full grid (every letter in two words): it is the classic, and
// every letter can be got two ways. AGAINST: it needs tens of thousands of words with clues to fill, and the ones that make
// it work are the odd ones only crosswords use. The pools hold about a thousand words with a clue. So each word crosses at
// least one other, and no two letters touch unless they spell a word together.
//
// A PUZZLE is plain data, so it saves as it is:
//   { v, size, entries: [{ n, dir: 'a'|'d', r, c, word, clue, kind, from?, credit? }], got: [entry index], shown: ['r.c'] }

export const SIZES = Object.freeze([5, 7, 9]);
// How many whole layouts are tried for one puzzle, keeping the fullest. Measured in the suite: more than this adds under half
// a word on average, and each one costs time on a small computer.
export const TRIES = 12;
// The least that is still a crossword: two words that cross are one crossing, and that is a riddle.
export const LEAST_WORDS = 3;

const at = (r, c) => `${r}.${c}`;
const step = (dir) => (dir === 'a' ? [0, 1] : [1, 0]);
export const cellsOf = (e) => Array.from(e.word, (_, i) => at(e.r + step(e.dir)[0] * i, e.c + step(e.dir)[1] * i));

/** How many letters `word` would share if laid here, or 0 when it may not go here. `cells`: Map('r.c' -> { ch, a, d }). */
function crossings(cells, size, word, r, c, dir) {
  const [dr, dc] = step(dir);
  const n = word.length;
  if (r < 0 || c < 0 || r + dr * (n - 1) >= size || c + dc * (n - 1) >= size) return 0;
  if (cells.has(at(r - dr, c - dc)) || cells.has(at(r + dr * n, c + dc * n))) return 0;
  let shared = 0;
  for (let i = 0; i < n; i++) {
    const y = r + dr * i;
    const x = c + dc * i;
    const here = cells.get(at(y, x));
    if (here) {
      if (here.ch !== word[i] || here[dir]) return 0;
      shared += 1;
    } else if (cells.has(at(y + dc, x + dr)) || cells.has(at(y - dc, x - dr))) return 0;   // would touch a neighbor
  }
  return shared < n ? shared : 0;
}

function lay(cells, word, r, c, dir) {
  const [dr, dc] = step(dir);
  for (let i = 0; i < word.length; i++) {
    const k = at(r + dr * i, c + dc * i);
    const was = cells.get(k) || { ch: word[i] };
    cells.set(k, { ...was, [dir]: true });
  }
}

const shuffled = (list, rand) => {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
// "tire" and "tired" in one puzzle: each gives the other away.
const alike = (a, b) => a.startsWith(b) || b.startsWith(a);

function oneLayout(pool, size, rand) {
  const words = shuffled(pool, rand);
  const cells = new Map();
  const placed = [];
  const put = (p, r, c, dir) => { lay(cells, p.word, r, c, dir); placed.push({ ...p, r, c, dir }); };
  // The first word is a long one: the more letters there are, the more words can cross them.
  const first = words.find((p) => p.word.length >= size - 1) || words.reduce((a, b) => (b.word.length > a.word.length ? b : a));
  put(first, Math.floor(rand() * size), Math.floor(rand() * (size - first.word.length + 1)), 'a');
  for (;;) {
    let best = null;
    for (const p of words) {
      if (placed.some((q) => alike(q.word, p.word))) continue;
      for (const [k, cell] of cells) {
        if (cell.a && cell.d) continue;
        const dir = cell.a ? 'd' : 'a';
        const [r, c] = k.split('.').map(Number);
        for (let i = p.word.indexOf(cell.ch); i >= 0; i = p.word.indexOf(cell.ch, i + 1)) {
          const y = dir === 'd' ? r - i : r;
          const x = dir === 'd' ? c : c - i;
          const n = crossings(cells, size, p.word, y, x, dir);
          if (n && (!best || n > best.n)) best = { n, p, r: y, c: x, dir };
        }
      }
      if (best && best.n > 1) break;   // two crossings or more is as good as a small grid gives
    }
    if (!best) return { placed, letters: cells.size };
    put(best.p, best.r, best.c, best.dir);
  }
}

/** Entries in reading order with their numbers, as every crossword numbers them: one number for a square that starts two. */
function numbered(placed) {
  const starts = [...new Set(placed.map((p) => at(p.r, p.c)))]
    .sort((x, y) => { const [a, b] = x.split('.').map(Number); const [c, d] = y.split('.').map(Number); return a - c || b - d; });
  return placed.map((p) => ({ n: starts.indexOf(at(p.r, p.c)) + 1, ...p }))
    .sort((a, b) => a.dir.localeCompare(b.dir) || a.n - b.n);
}

/**
 * A new puzzle from `pool` (`[{ word, clue, kind, from? }]`, clues.js), or null when the pool cannot make one. `avoid`: words
 * used lately, left out while there are enough others.
 */
export function makePuzzle({ size = SIZES[0], pool = [], rand = Math.random, avoid = [] } = {}) {
  const fits = pool.filter((p) => p.word.length <= size);
  const old = new Set(avoid);
  const fresh = fits.filter((p) => !old.has(p.word));
  // "Enough": ten words to choose from for each row and column of the grid. Fewer, and the grid comes out half empty.
  const use = fresh.length >= size * 10 ? fresh : fits;
  if (use.length < LEAST_WORDS) return null;
  let best = null;
  for (let i = 0; i < TRIES; i++) {
    const g = oneLayout(use, size, rand);
    if (!best || g.placed.length > best.placed.length || (g.placed.length === best.placed.length && g.letters < best.letters)) best = g;
  }
  if (best.placed.length < LEAST_WORDS) return null;
  const entries = numbered(best.placed).map(({ n, dir, r, c, word, clue, kind, from, credit }) => ({ n, dir, r, c, word, clue, kind, ...(from ? { from } : {}), ...(credit ? { credit } : {}) }));
  return { v: 1, size, entries, got: [], shown: [] };
}

/** Every letter square: Map('r.c' -> { ch, known, n }). `known`: filled in; `n`: the number printed in it. */
export function squares(p) {
  const out = new Map();
  p.entries.forEach((e, i) => cellsOf(e).forEach((k, j) => {
    const was = out.get(k) || { ch: e.word[j], known: p.shown.includes(k), n: null };
    out.set(k, { ...was, known: was.known || p.got.includes(i), n: j === 0 ? e.n : was.n });
  }));
  return out;
}
/** One word's letters as they stand: the letter where it is known, null where it is not. */
export function pattern(p, i) {
  const sq = squares(p);
  return cellsOf(p.entries[i]).map((k) => (sq.get(k).known ? sq.get(k).ch : null));
}
/** The word made by putting `typed` into the empty squares, in order. */
export function merged(pat, typed) {
  let k = 0;
  return pat.map((ch) => ch || typed[k++] || '').join('');
}
/** Take entry `i` as filled in, and any other word its letters finish. */
export function fillIn(p, i) {
  if (!p.got.includes(i)) p.got.push(i);
  p.entries.forEach((_, j) => { if (!p.got.includes(j) && pattern(p, j).every(Boolean)) p.got.push(j); });
}
/** Show one square's letter. */
export function showSquare(p, k) {
  if (!p.shown.includes(k)) p.shown.push(k);
  p.entries.forEach((_, j) => { if (!p.got.includes(j) && pattern(p, j).every(Boolean)) p.got.push(j); });
}
export const isDone = (p) => p.got.length >= p.entries.length;
/** The next word still to find after `i` (from the first when `i` is null), or null. */
export function nextOpen(p, i = null) {
  const n = p.entries.length;
  for (let k = 1; k <= n; k++) { const j = ((i == null ? -1 : i) + k) % n; if (!p.got.includes(j)) return j; }
  return null;
}
export const nameOf = (e) => `${e.n} ${e.dir === 'a' ? 'across' : 'down'}`;

/** A saved puzzle, or null when it is not one (an older shape, or edited by hand). */
export function readSaved(v) {
  const ok = v && v.v === 1 && SIZES.includes(v.size) && Array.isArray(v.entries) && v.entries.length && Array.isArray(v.got) && Array.isArray(v.shown)
    && v.entries.every((e) => e && /^[a-z]+$/.test(e.word) && typeof e.clue === 'string' && (e.dir === 'a' || e.dir === 'd')
      && Number.isInteger(e.r) && Number.isInteger(e.c) && Number.isInteger(e.n) && e.word.length <= v.size);
  return ok ? JSON.parse(JSON.stringify(v)) : null;
}
