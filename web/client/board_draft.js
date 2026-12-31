// board_draft.js - THE CHANGES TO A BOARD DRAFT, for making a board in the one editor (row 2.184; Mike, 2026-11-02:
// "The make an AAC board setup is not useable. We should switch it to the same editor as everything else.").
// docs/for_chat/proposal_board_in_editor_20261102.md, after its Goldfish gate.
//
// PURE: every function takes a board and returns a new one; nothing here touches the screen or storage. modules/board.js
// keeps the draft (`boardDraft` on the panel's row, as the board maker always did) and makes it the board only on Save
// - a board somebody is talking with is never half-made.
//
// The rules are the board maker's own (board_editor.js), moved here so the one editor and the old form cannot differ:
//   * A CARD WITH NO WORD IS NOT A CARD: emptying the word empties the slot.
//   * A SMALLER GRID IS REFUSED WHILE THE SLOTS IT WOULD DROP STILL HOLD WORDS; changing the columns moves cards, which
//     is the one reflow allowed (a person deliberately reshaping their own board, seeing it as they do).
//   * A HOLE STAYS A HOLE: removing a word leaves its slot empty, so no other card moves (aac_vocab.js).

import { normalizeBoard, gridOf, firstFree } from './aac_vocab.js';
import { cleanName, suggestNames, sameName, freeName as freeNameOf } from './home_dashboard.js';   // Home's own Save as: the same names, tidied the same way

export const MAX_DIM = 12;               // aac_vocab.js's bound on a stored board (board_editor.js MAX_DIM)
// How many steps Undo remembers. 50, argued: more than a person makes in one sitting on one board, and a draft of a 12 × 12
// board is small enough that fifty copies cost nothing. Not a setting: nobody chooses it in advance.
export const DRAFT_UNDO_MAX = 50;

const clampDim = (v, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= MAX_DIM ? n : fallback;
};
let seq = 0;
const newId = () => `c-${Date.now().toString(36)}-${(++seq).toString(36)}`;
const lastFilled = (b) => { for (let i = b.cells.length - 1; i >= 0; i--) if (b.cells[i]) return i; return -1; };

/** A deep copy of a board as a draft to work on (its own id kept, so Save replaces what it came from). */
export function draftOf(board) {
  return normalizeBoard(JSON.parse(JSON.stringify(board || {})));
}

/** Change one card. A patch that leaves it with no word empties the slot. */
export function setCell(board, i, patch) {
  const b = normalizeBoard(board);
  const cells = b.cells.slice();
  while (cells.length <= i) cells.push(null);
  const was = cells[i] || { id: newId(), word: '' };
  const next = { ...was, ...(patch || {}) };
  const word = String(next.word ?? '').trim();
  cells[i] = word ? { ...next, word } : null;
  return normalizeBoard({ ...b, cells });
}

/** Change the grid. Returns { board, note }: `note` says why when it is refused (the board is then unchanged). */
export function setGrid(board, cols, rows) {
  const b = normalizeBoard(board);
  const g = gridOf(b);
  const c = clampDim(cols, b.cols || g.cols);
  const r = clampDim(rows, b.rows || g.rows);
  const need = lastFilled(b) + 1;
  if (c * r < need) {
    return { board: b, note: `That size holds ${c * r} cards, and ${need} are in use. Empty the last cards first.` };
  }
  return { board: normalizeBoard({ ...b, cols: c, rows: r }), note: '' };
}

export const MOVES = Object.freeze({ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] });

/** Move card `i` one slot (`left`, `right`, `up`, `down`), trading places with whatever is there (a card or a hole).
 *  Returns { board, to }; `to` is null when there is no slot that way (the board is then unchanged). */
export function moveCell(board, i, dir) {
  const b = normalizeBoard(board);
  const step = MOVES[dir];
  const g = gridOf(b);
  const cols = b.cols || g.cols;
  const size = (b.cols && b.rows) ? b.cols * b.rows : g.cells;
  if (!step || !b.cells[i]) return { board: b, to: null };
  const col = i % cols, row = Math.floor(i / cols);
  const nc = col + step[0], nr = row + step[1];
  const to = nr * cols + nc;
  if (nc < 0 || nc >= cols || nr < 0 || to >= size) return { board: b, to: null };
  const cells = b.cells.slice();
  while (cells.length <= Math.max(i, to)) cells.push(null);
  [cells[i], cells[to]] = [cells[to], cells[i]];
  return { board: normalizeBoard({ ...b, cells }), to };
}

/** A new card, in slot `at` if it is empty, else the first empty slot. Returns { board, at, note }. */
export function addCell(board, at = -1, word = 'New word') {
  const b = normalizeBoard(board);
  const g = gridOf(b);
  const size = (b.cols && b.rows) ? b.cols * b.rows : g.cells;
  const slot = (Number.isInteger(at) && at >= 0 && at < size && !b.cells[at]) ? at : firstFree(b);
  if (slot < 0 || slot >= size) return { board: b, at: -1, note: 'The board is full. Make it bigger, or empty a card first.' };
  return { board: setCell(b, slot, { id: newId(), word }), at: slot, note: '' };
}

/** Take a card off, leaving its slot empty (no other card moves). */
export function removeCell(board, i) {
  const b = normalizeBoard(board);
  if (i < 0 || i >= b.cells.length || !b.cells[i]) return b;
  const cells = b.cells.slice();
  cells[i] = null;
  return normalizeBoard({ ...b, cells });
}

/** The empty slots of a board, as slot numbers, in reading order. */
export function emptySlots(board) {
  const b = normalizeBoard(board);
  const out = [];
  for (let i = 0; i < gridOf(b).cells; i++) if (!b.cells[i]) out.push(i);
  return out;
}

// =====================================================================================================
// SAVE AND SAVE AS (Mike, 2026-12-27: "if you save it, maybe have like save and save as").
//
// A panel used to hold ONE board of its own (`board` on its row), and saving anything replaced it. It still does, under the
// same key ('custom'), so a board saved before today is read exactly as it was and nothing is moved. Save as puts more
// beside it, in `moreBoards`, each chosen by `own:<its id>`.
// =====================================================================================================
export const CUSTOM_KEY = 'custom';
const OWN_PREFIX = 'own:';

/** Every board of the person's own on this panel's row: [{ key, board }], the first one (`board`) first. */
export function ownBoards(row) {
  const r = row || {};
  const out = [];
  if (r.board && r.board.cells) out.push({ key: CUSTOM_KEY, board: normalizeBoard(r.board) });
  for (const raw of Array.isArray(r.moreBoards) ? r.moreBoards : []) {
    if (!raw || !raw.cells || !raw.id) continue;
    const key = OWN_PREFIX + raw.id;
    if (!out.some((x) => x.key === key)) out.push({ key, board: normalizeBoard(raw) });
  }
  return out;
}

/** Put `board` on the row: over the one at `key`, or as a new one when `key` is null or gone. Nothing else of the person's
 *  is touched. Returns { key, patch }: where it is now, and what to write. */
export function putBoard(row, key, board) {
  const own = ownBoards(row);
  // Its versions' own id. Not its key: 'custom' is used again after a delete, and the next board would get the last one's versions.
  const b = normalizeBoard({ ...board, kept: board?.kept || own.find((x) => x.key === key)?.board.kept || newKept() });
  const more = own.filter((x) => x.key !== CUSTOM_KEY);
  if (key && own.some((x) => x.key === key)) {
    if (key === CUSTOM_KEY) return { key, patch: { board: b } };
    return { key, patch: { moreBoards: more.map((x) => (x.key === key ? { ...b, id: x.board.id } : x.board)) } };
  }
  if (more.length === own.length) return { key: CUSTOM_KEY, patch: { board: b } };      // the first one of their own
  const made = { ...b, id: `own-${newId()}` };
  return { key: OWN_PREFIX + made.id, patch: { moreBoards: [...more.map((x) => x.board), made] } };
}

/** An id for a board's list of versions: the time, and a bit of chance for two devices at once. */
const newKept = () => `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
/** What a version of a board holds: all of it but the two ids, so going back keeps the board where it is. PURE. */
export function boardThing(board) { const { id, kept, ...thing } = normalizeBoard(board); return thing; }

export { sameName };
const nameless = (b) => JSON.stringify({ ...normalizeBoard(b), name: '', id: '', kept: '' });

/**
 * What pressing Save does:
 *   'empty'    no card has a word yet            'nothing'  it is as it was saved
 *   'new'      keep it as a new board            'name'     ask for a name first (Save as)
 *   'rename'   only the name changed             'ask'      it would replace the saved board: ask first
 *   'taken'    another board has that name
 * `saved`: the person's own board as it is saved. `builtIn`: the board that came with Nimrod, when that is what was opened.
 * Neither: a new board. `names`: the person's OTHER boards.
 */
export function saveStep({ draft, saved = null, builtIn = null, names = [] } = {}) {
  const d = normalizeBoard(draft);
  if (!d.cells.some(Boolean)) return 'empty';
  const taken = names.some((n) => sameName(n, d.name));
  const from = builtIn ? normalizeBoard(builtIn) : saved ? normalizeBoard(saved) : null;
  if (!from) return taken ? 'name' : 'new';
  const cards = nameless(d) !== nameless(from);
  const renamed = d.name !== from.name;
  if (!cards && !renamed) return 'nothing';
  if (builtIn) return taken || sameName(d.name, from.name) ? 'name' : 'new';
  if (renamed && taken) return 'taken';
  return cards ? 'ask' : 'rename';
}

/** The question Save asks, the same in the editor and the old board maker. */
export const overWords = (was, name) => `This will save over your board “${was}”.${sameName(was, name) ? '' : ` It will be called “${name}”.`} To keep “${was}” as it is, choose Save as.`;

/**
 * DELETING A BOARD OF YOUR OWN. The last one deleted is kept on the row (`deletedBoard`), so it can be put back: at once, or on
 * another day. One, not a list: a list of everything ever deleted would be a second place boards pile up. The panel then shows
 * the board next to it in the list, or Yes / No / Other when there is none. Returns { board, next, patch }, or null for
 * anything that is not a board of their own (the ones that came with Nimrod stay).
 */
export function dropBoard(row, key) {
  const own = ownBoards(row);
  const i = own.findIndex((x) => x.key === key);
  if (i < 0) return null;
  const left = own.filter((x) => x.key !== key);
  const board = own[i].board;
  const next = left.length ? left[Math.min(i, left.length - 1)].key : 'yesno';
  return { board, next, patch: { boardId: next, deletedBoard: { key, board },
    ...(key === CUSTOM_KEY ? { board: null } : { moreBoards: left.filter((x) => x.key !== CUSTOM_KEY).map((x) => x.board) }) } };
}

/** Put back the board last deleted, under its own name (or with a number, if another has it now). { key, name, patch } or null. */
export function undropBoard(row) {
  const was = row?.deletedBoard;
  if (!was || !was.board?.cells) return null;
  const own = ownBoards(row);
  const board = normalizeBoard({ ...was.board, name: freeName(was.board.name, own.map((x) => x.board.name)) });
  const more = own.filter((x) => x.key !== CUSTOM_KEY).map((x) => x.board);
  const put = was.key !== CUSTOM_KEY && !own.some((x) => x.key === was.key)
    ? { key: was.key, patch: { moreBoards: [...more, board] } } : putBoard(row, null, board);
  return { key: put.key, name: board.name, patch: { ...put.patch, boardId: put.key, deletedBoard: null } };
}

/** `name`, or `name 2`, `name 3`... when one of `names` has it. */
export const freeName = (name, names = []) => freeNameOf(name, names, 'My board');

/** Ready names for Save as, each one free: a switch cannot type, so a name has to be one press. */
export function boardNames(name, names = []) {
  const now = cleanName(name) || 'My board';
  return suggestNames({ current: now, saved: { [now]: {} } }).filter((n) => !sameName(n, now) && !names.some((x) => sameName(x, n)));
}

/** An undo stack: push the board before a change; `back()` gives the one before, or null. */
export function createUndo(max = DRAFT_UNDO_MAX) {
  const stack = [];
  return {
    push(board) { stack.push(JSON.stringify(board)); while (stack.length > max) stack.shift(); },
    back() { const s = stack.pop(); return s ? normalizeBoard(JSON.parse(s)) : null; },
    size: () => stack.length,
    boards: () => stack.map((s) => JSON.parse(s)),      // what Undo could still bring back
    clear() { stack.length = 0; },
  };
}

/** A blank board of the shape somebody asked for. Named, because an unnamed board is one more
 *  thing to work out later from a switcher that says "board". */
export function blankBoard({ cols = 3, rows = 2, name = 'My board' } = {}) {
  return normalizeBoard({ id: `own-${Date.now().toString(36)}`, name, cols, rows, cells: [] });
}
