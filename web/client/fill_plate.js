// fill_plate.js — FILL THE PLATE: the rules, with no page around them (rows 2.699 and 2.713).
//
// A baseplate of 40 mm sockets, some already used, and a tray of Nimrod pieces that covers the rest exactly. Four ways:
//   plain   cover every socket (chat's puzzle, 2026-12-21, which Mike liked and asked for on the site)
//   words   each square of a piece has a letter: the more words that read across or down, the more points
//   find    the same, with a few words that have to be in it
//   square  the hardest: every row and every column has to be a word
// Mike, 2026-12-22, on the word version: "I don't know if it would be possible to make it so like everything in every
// direction has to be a word ... maybe it could be like the win condition is you have to have these words in it. Or maybe
// the score could be based on the more words you get, the higher the score is."
//
// EVERY PLATE HAS AN ANSWER, because it is made from one: the free sockets are covered at random with the pieces, then (in
// the word games) letters are put in so that whole rows, or whole columns, are common words, and the tray is those pieces.
// `sol` is that answer; "Show me" follows it. Any other way that works is just as right.
//
// A PIECE is { id, t, shape }: `shape` is its squares as it is turned now, [row, column, letter], from the top left. Turning
// it moves the letters round with it, and they stay upright: a letter on its side is hard to read, and M and W, or N and Z,
// would be each other.
//
// The words are the word builder's (word_builder_words.js, word_builder_accept.js) and the screen's own filter
// (word_filter.js); nothing here lists a word.

import { ACCEPT } from './word_builder_accept.js';
import { TIER, LEFT_OUT } from './word_builder_words.js';
import { heldBack, DEFAULT_WORD_LEVEL } from './word_filter.js';

// The printed parts' names and shapes, as in the brick files (sizes in mm, 40 to a square).
const line = (n) => Array.from({ length: n }, (_, c) => [0, c]);
export const PIECES = Object.freeze({
  b11: { name: 'Brick 40 x 40', cells: line(1) },
  i2: { name: 'Plate 80 x 40', cells: line(2) },
  i3: { name: 'Plate 120 x 40', cells: line(3) },
  b14: { name: 'Brick 160 x 40', cells: line(4) },
  sq: { name: 'Plate 80 x 80', cells: [[0, 0], [0, 1], [1, 0], [1, 1]] },
  L: { name: 'L plate 80 x 80', cells: [[0, 0], [1, 0], [1, 1]] },
  T: { name: 'T plate 120 x 80', cells: [[0, 0], [0, 1], [0, 2], [1, 1]] },
});

// Chat's four plates, as they were. `used`: how many sockets are already taken, from and to. `goals`: how many words "find
// these words" asks for: about one for every four or five squares, so there are always other pieces to work round.
export const PLATES = Object.freeze({
  s: { label: '120 x 120', R: 3, C: 3, used: [0, 1], goals: 2, mix: ['b11', 'i2', 'i3', 'L', 'sq'] },
  m: { label: '160 x 160', R: 4, C: 4, used: [0, 2], goals: 3, mix: ['i2', 'i3', 'L', 'sq', 'T', 'b14', 'b11'] },
  w: { label: '160 x 320', R: 4, C: 8, used: [1, 3], goals: 4, mix: ['i2', 'i3', 'L', 'sq', 'T', 'b14'] },
  l: { label: '240 x 240', R: 6, C: 6, used: [2, 4], goals: 4, mix: ['i3', 'L', 'sq', 'T', 'b14', 'i2'] },
});
export const PLAYS = Object.freeze(['plain', 'words', 'find', 'square']);
export const WORD_MIN = 3;      // as Word builder: two-letter words are mostly ones nobody says
const UNDO_KEPT = 40;           // steps back that are saved: more than the pieces on any plate, twice over

const shuffle = (a, rand) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const pick = (a, rand) => a[Math.floor(rand() * a.length)];

// ---- shapes -----------------------------------------------------------------------------------------
export function norm(cells) {
  const r0 = Math.min(...cells.map((p) => p[0]));
  const c0 = Math.min(...cells.map((p) => p[1]));
  return cells.map(([r, c, ch]) => (ch ? [r - r0, c - c0, ch] : [r - r0, c - c0])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
const quarter = (cells) => norm(cells.map(([r, c, ch]) => [c, -r, ch]));
/** A quarter turn, or on to the next turn that looks different. A shape that is the same every way comes back as it was. */
export function turned(cells) {
  const was = JSON.stringify(norm(cells));
  let s = cells;
  for (let i = 0; i < 4; i++) { s = quarter(s); if (JSON.stringify(s) !== was) return s; }
  return norm(cells);
}
export const canTurn = (cells) => JSON.stringify(turned(cells)) !== JSON.stringify(norm(cells));
/** The sockets a shape covers with its top left at [r, c]. */
export const cellsAt = (shape, [r, c]) => shape.map(([dr, dc, ch]) => [r + dr, c + dc, ch]);
const keyOf = (r, c) => `${r}.${c}`;
const same = (a, b) => a.t === b.t && a.at[0] === b.at[0] && a.at[1] === b.at[1] && JSON.stringify(a.shape) === JSON.stringify(b.shape);

// ---- words ------------------------------------------------------------------------------------------
const ACCEPT_SET = new Set(ACCEPT);
/** Does this count as a word on a screen at `level`? */
export const isWord = (w, level = DEFAULT_WORD_LEVEL) => w.length >= WORD_MIN && (ACCEPT_SET.has(w) || Object.hasOwn(TIER, w)) && !heldBack(w, level);
/** The common words a plate may be made from. */
export const commonWords = (tier = 1, level = DEFAULT_WORD_LEVEL) => Object.keys(TIER)
  .filter((w) => TIER[w] <= tier && !LEFT_OUT.includes(w) && !heldBack(w, level));

/** Every unbroken line of letters, across then down: { word, cells: ['r.c'] }. `at(r, c)` gives a letter or nothing. */
export function linesOf(R, C, at) {
  const out = [];
  const walk = (n, m, where) => {
    for (let a = 0; a < n; a++) {
      let word = '', cells = [];
      for (let b = 0; b <= m; b++) {
        const [r, c] = where(a, b);
        const ch = b < m ? at(r, c) : null;
        if (ch) { word += ch; cells.push(keyOf(r, c)); } else { if (word) out.push({ word, cells }); word = ''; cells = []; }
      }
    }
  };
  walk(R, C, (a, b) => [a, b]);
  walk(C, R, (a, b) => [b, a]);
  return out;
}
/**
 * The words in those lines, each once, longest first: { word, cells }. A word inside a longer one counts as well (CART has
 * CAR and ART in it): "the more words you get, the higher the score". AGAINST: a long word is worth a lot. It should be.
 */
export function wordsIn(lines, ok = isWord) {
  const found = new Map();
  for (const { word, cells } of lines) {
    for (let i = 0; i + WORD_MIN <= word.length; i++) {
      for (let j = i + WORD_MIN; j <= word.length; j++) {
        const w = word.slice(i, j);
        if (!found.has(w) && ok(w)) found.set(w, cells.slice(i, j));
      }
    }
  }
  return [...found].map(([word, cells]) => ({ word, cells })).sort((a, b) => b.word.length - a.word.length || a.word.localeCompare(b.word));
}
/** A point for every letter in every word: simple to say, and a longer word is worth more. */
export const pointsOf = (words) => words.reduce((n, w) => n + w.word.length, 0);

// ---- making a plate ---------------------------------------------------------------------------------
/** Cover a plate at random: { used: ['r.c'], sol: [{ t, shape, at }] }. Chat's way: the first empty socket gets a piece that
 *  fits, larger ones tried a little sooner, and back up when nothing does. */
function tile({ R, C, used, mix }, rand) {
  const count = used[0] + Math.floor(rand() * (used[1] - used[0] + 1));
  const all = Array.from({ length: R * C }, (_, i) => [Math.floor(i / C), i % C]);
  const taken = new Set(shuffle(all.slice(), rand).slice(0, count).map(([r, c]) => keyOf(r, c)));
  const block = [...taken];
  const sol = [];
  let steps = 0;
  const solve = () => {
    if (++steps > 4000) return false;         // chat's limit: past it, a fresh start is quicker than going on
    const hole = all.find(([r, c]) => !taken.has(keyOf(r, c)));
    if (!hole) return true;
    const tries = mix.flatMap((t) => {
      const ways = [norm(PIECES[t].cells)];
      for (let s = turned(ways[0]); ways.length < 4 && !ways.some((w) => JSON.stringify(w) === JSON.stringify(s)); s = turned(s)) ways.push(s);
      return ways.map((shape) => ({ t, shape, rank: shape.length * rand() }));
    }).sort((a, b) => b.rank - a.rank);
    for (const { t, shape } of tries) {
      const at = [hole[0] - shape[0][0], hole[1] - shape[0][1]];
      const cells = cellsAt(shape, at);
      if (!cells.every(([r, c]) => r >= 0 && c >= 0 && r < R && c < C && !taken.has(keyOf(r, c)))) continue;
      cells.forEach(([r, c]) => taken.add(keyOf(r, c)));
      sol.push({ t, shape, at });
      if (solve()) return true;
      sol.pop();
      cells.forEach(([r, c]) => taken.delete(keyOf(r, c)));
    }
    return false;
  };
  // At least three pieces of two kinds, or there is nothing to work out.
  return solve() && sol.length >= 3 && new Set(sol.map((s) => s.t)).size > 1 ? { used: block, sol } : null;
}

// Letters for the squares no word reaches: the commonest in English, so they make words by luck as often as they can.
const SPARE = 'eeeaaioorsttnnlldh';
/** Fill one line of `n` squares with common words, end to end, and spare letters where no word fits. */
function fillLine(n, byLength, rand) {
  let word = '';
  const put = [];
  while (n - word.length >= WORD_MIN) {
    const room = n - word.length;
    // Lengths that leave nothing over, or room for another word; else whatever fits.
    const lens = Object.keys(byLength).map(Number).filter((k) => k <= room);
    const neat = lens.filter((k) => k === room || room - k >= WORD_MIN);
    const k = pick(neat.length ? neat : lens, rand);
    if (!k) break;
    const w = pick(byLength[k], rand);
    put.push(w);
    word += w;
  }
  while (word.length < n) word += pick(SPARE, rand);
  return { word, put };
}
// How many ways of filling a plate are tried, the one with the most points being kept: enough that words cross by luck, and
// a few thousandths of a second. The suite prints what it gives.
const FILLS = 40;
function letterPlate({ R, C }, used, words, rand, level) {
  const off = new Set(used);
  const byLength = {};
  for (const w of words) (byLength[w.length] ||= []).push(w);
  let best = null;
  for (let i = 0; i < FILLS || (!best && i < FILLS * 10); i++) {
    const down = rand() < 0.5;
    const letters = new Map();
    const put = [];
    // The free runs of each row (or each column), filled one by one.
    for (const run of linesOf(R, C, (r, c) => (off.has(keyOf(r, c)) ? null : 'x')).filter((l) => l.cells.length > 1 && isDown(l) === down)) {
      const { word, put: p } = fillLine(run.cells.length, byLength, rand);
      put.push(...p);
      run.cells.forEach((k, j) => letters.set(k, word[j]));
    }
    fillLonely(R, C, off, letters, rand);
    const lines = linesOf(R, C, (r, c) => letters.get(keyOf(r, c)));
    if (rude(lines, level)) continue;
    const points = pointsOf(wordsIn(lines, (w) => isWord(w, level)));
    if (new Set(put).size > 1 && (!best || points > best.points)) best = { letters, put: [...new Set(put)], points };
  }
  return best;
}
const isDown = ({ cells }) => cells[0].split('.')[1] === cells[1].split('.')[1];
function fillLonely(R, C, off, letters, rand) {
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const k = keyOf(r, c); if (!off.has(k) && !letters.has(k)) letters.set(k, pick(SPARE, rand)); }
}
/** Does the answer happen to spell something the screen holds back, or the word lists leave out? */
function rude(lines, level) {
  return lines.some(({ word }) => {
    for (let i = 0; i < word.length; i++) for (let j = i + WORD_MIN; j <= word.length; j++) { const w = word.slice(i, j); if (LEFT_OUT.includes(w) || heldBack(w, level)) return true; }
    return false;
  });
}

/** A square of common words, across and down, all different where they can be: n strings, or null. */
export function wordSquare(n, words, rand, level = DEFAULT_WORD_LEVEL) {
  const list = words.filter((w) => w.length === n);
  const starts = new Set(list.flatMap((w) => Array.from({ length: n }, (_, i) => w.slice(0, i + 1))));
  for (let go = 0; go < 30; go++) {
    const order = shuffle(list.slice(), rand);
    const rows = [];
    let steps = 0;
    const add = () => {
      if (rows.length === n) return true;
      for (const w of order) {
        if (++steps > 60000) return false;     // a bad first word: another one is quicker (the suite times it)
        if (rows.includes(w)) continue;
        let fits = true;
        for (let c = 0; fits && c < n; c++) fits = starts.has(rows.map((x) => x[c]).join('') + w[c]);
        if (!fits) continue;
        rows.push(w);
        if (add()) return true;
        rows.pop();
      }
      return false;
    };
    if (add() && !rude(linesOf(n, n, (r, c) => rows[r][c]), level)) return rows;
  }
  return null;
}

/**
 * A NEW GAME, as plain data that can be saved. `play` one of PLAYS, `plate` one of PLATES, `tier` how common the words are
 * (1 the commonest), `turn` whether the pieces start turned any way or the way they go.
 * "square" has no used sockets, and is 3 by 3 on the smallest plate and 4 by 4 on the others: there are very few squares of
 * five common words, and none of six that anybody would enjoy.
 */
export function newGame({ play = 'plain', plate = 'm', tier = 1, turn = true, level = DEFAULT_WORD_LEVEL, rand = Math.random } = {}) {
  const how = PLAYS.includes(play) ? play : 'plain';
  const id = PLATES[plate] ? plate : 'm';
  const p = how === 'square' ? { ...PLATES[id === 's' ? 's' : 'm'], used: [0, 0] } : PLATES[id];
  // Everyday words alone make only a couple of dozen 4 by 4 squares (counted in the suite), so a square uses common ones too.
  const words = how === 'plain' ? [] : commonWords(how === 'square' ? Math.max(2, tier) : tier, level);
  for (let i = 0; i < 200; i++) {
    const made = tile(p, rand);
    if (!made) continue;
    let letters = null, goals = [], par = 0;
    if (how === 'square') {
      const rows = wordSquare(p.R, words, rand, level) || wordSquare(p.R, commonWords(3, level), rand, level);
      if (!rows) return null;
      letters = new Map(rows.flatMap((w, r) => [...w].map((ch, c) => [keyOf(r, c), ch])));
    } else if (how !== 'plain') {
      const got = letterPlate(p, made.used, words, rand, level);
      if (!got) continue;
      letters = got.letters;
      par = got.points;
      // The longest words: a short one is likelier to turn up by itself.
      if (how === 'find') {
        goals = got.put.sort((a, b) => b.length - a.length).slice(0, p.goals);
        if (goals.length < p.goals) continue;   // the used sockets broke up too many lines
      }
    }
    const sol = made.sol.map((s) => (letters ? { ...s, shape: s.shape.map(([r, c]) => [r, c, letters.get(keyOf(r + s.at[0], c + s.at[1]))]) } : s));
    const tray = shuffle(sol.map((s, n) => {
      let shape = s.shape;
      if (turn) for (let k = Math.floor(rand() * 4); k > 0; k--) shape = turned(shape);
      return { id: n, t: s.t, shape };
    }), rand);
    return { v: 1, play: how, plate: id, R: p.R, C: p.C, used: made.used, sol, goals, par, tray, placed: [], hist: [], won: false };
  }
  return null;
}

// ---- playing ----------------------------------------------------------------------------------------
export const ownerAt = (g, r, c) => g.placed.find((p) => cellsAt(p.shape, p.at).some(([a, b]) => a === r && b === c)) || null;
export const usedAt = (g, r, c) => g.used.includes(keyOf(r, c));
export function fits(g, shape, at) {
  return cellsAt(shape, at).every(([r, c]) => r >= 0 && c >= 0 && r < g.R && c < g.C && !usedAt(g, r, c) && !ownerAt(g, r, c));
}
/** Every place a piece fits the way it is turned now, in reading order of its top left square. */
export function placesFor(g, piece) {
  const out = [];
  for (let r = 0; r < g.R; r++) for (let c = 0; c < g.C; c++) if (fits(g, piece.shape, [r, c])) out.push([r, c]);
  return out;
}
/** Where a piece goes when this socket is touched: its first square there, or any other of its squares that lets it fit. */
export function placeFrom(g, piece, r, c) {
  for (const [dr, dc] of piece.shape) if (fits(g, piece.shape, [r - dr, c - dc])) return [r - dr, c - dc];
  return null;
}
const remember = (g) => { g.hist.push(JSON.stringify([g.tray, g.placed])); if (g.hist.length > UNDO_KEPT) g.hist.shift(); };

export const isFull = (g) => g.used.length + g.placed.reduce((n, p) => n + p.shape.length, 0) === g.R * g.C;
export const boardLines = (g) => {
  const at = new Map(g.placed.flatMap((p) => cellsAt(p.shape, p.at)).map(([r, c, ch]) => [keyOf(r, c), ch]));
  return linesOf(g.R, g.C, (r, c) => at.get(keyOf(r, c)));
};
/** The words on the plate now. */
export const wordsNow = (g, level) => (g.play === 'plain' ? [] : wordsIn(boardLines(g), (w) => isWord(w, level)));
/** The rows and columns that are words, of all of them ("square"). */
export function linesDone(g, level) {
  const whole = boardLines(g).filter((l) => l.cells.length === g.R);
  return whole.filter((l) => isWord(l.word, level)).length;
}
/** Is this what the game asked for? "words" has no end of its own: it is full, or it is not. "find" is done as soon as its
 *  words are there. AGAINST: the plate may not be full. FOR: somebody who found every word asked for has done it. */
export function isDone(g, level) {
  if (g.play === 'plain') return isFull(g);
  if (g.play === 'find') { const have = new Set(wordsNow(g, level).map((w) => w.word)); return g.goals.every((w) => have.has(w)); }
  if (g.play === 'square') return linesDone(g, level) === g.R * 2;
  return false;
}

export function turnPiece(g, id) {
  const p = g.tray.find((x) => x.id === id);
  if (!p || !canTurn(p.shape)) return false;
  p.shape = turned(p.shape);
  return true;
}
export function put(g, id, at, level) {
  const p = g.tray.find((x) => x.id === id);
  if (g.won || !p || !fits(g, p.shape, at)) return false;
  remember(g);
  g.tray = g.tray.filter((x) => x !== p);
  g.placed.push({ ...p, at });
  g.won = isDone(g, level);
  return true;
}
export function lift(g, id) {
  const p = g.placed.find((x) => x.id === id);
  if (g.won || !p) return false;
  remember(g);
  g.placed = g.placed.filter((x) => x !== p);
  g.tray.push({ id: p.id, t: p.t, shape: p.shape });
  return true;
}
export function undo(g) {
  if (!g.hist.length) return false;
  [g.tray, g.placed] = JSON.parse(g.hist.pop());
  g.won = false;
  return true;
}

/**
 * "SHOW ME", errorless: the next step of the plate's own answer. { kind: 'lift', id } for a piece that is somewhere else in
 * it, or { kind: 'put', id, shape, at }; null when the plate is that answer already. Two pieces that are alike, letters and
 * all, can change places.
 */
export function hintFor(g) {
  const wrong = g.placed.find((p) => !g.sol.some((s) => same(s, p)));
  if (wrong) return { kind: 'lift', id: wrong.id };
  const next = g.sol.find((s) => !g.placed.some((p) => same(s, p)));
  if (!next) return null;
  // The same piece, whichever way it is turned.
  const alike = (a, b) => { let s = norm(a); for (let i = 0; i < 4; i++) { if (JSON.stringify(s) === JSON.stringify(b)) return true; s = quarter(s); } return false; };
  const p = g.tray.find((x) => x.t === next.t && alike(x.shape, next.shape));
  return p ? { kind: 'put', id: p.id, shape: next.shape, at: next.at } : null;
}
/** Do what "Show me" showed. */
export function follow(g, hint, level) {
  if (hint.kind === 'lift') return lift(g, hint.id);
  const p = g.tray.find((x) => x.id === hint.id);
  if (!p) return false;
  p.shape = hint.shape;
  return put(g, hint.id, hint.at, level);
}

/** The parts on the plate: [{ name, n }], in the order above. A finished plate is a layout that can be printed. */
export const partsList = (g) => Object.entries(PIECES).map(([t, { name }]) => ({ name, n: g.placed.filter((p) => p.t === t).length })).filter((x) => x.n);

/** A saved game, if it is one that can still be played; anything else is null. */
export function readSaved(g) {
  try {
    if (!g || g.v !== 1 || !PLAYS.includes(g.play) || !PLATES[g.plate] || !(g.R > 0 && g.R <= 8 && g.C > 0 && g.C <= 8)) return null;
    const s = JSON.parse(JSON.stringify(g));
    const okPiece = (p) => PIECES[p.t] && Array.isArray(p.shape) && p.shape.length === PIECES[p.t].cells.length;
    if (![s.sol, s.tray, s.placed, s.goals, s.hist, s.used].every(Array.isArray) || ![...s.tray, ...s.placed, ...s.sol].every(okPiece)) return null;
    if (s.tray.length + s.placed.length !== s.sol.length || ![...s.placed, ...s.sol].every((p) => Array.isArray(p.at))) return null;
    return s;
  } catch { return null; }
}
