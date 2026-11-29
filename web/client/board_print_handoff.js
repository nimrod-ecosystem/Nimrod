// board_print_handoff.js — how the board editor hands a board to the print page (row 2.300). A board somebody built lives
// in the panel's own saved settings, which print_board.html cannot reach; so "Print this board" leaves a copy in this
// browser's storage and opens the page, which reads it. Only on this browser, never sent anywhere: the page is on the same
// site, so the copy never leaves the computer. A per-viewer convenience, so a page that finds nothing still works (it
// offers the built-in boards).

import { normalizeBoard } from './aac_vocab.js';

export const PRINT_HANDOFF_KEY = 'nimrod:print-board';
const defaultStorage = () => { try { return globalThis.localStorage || null; } catch { return null; } };

/** Leave a board for the print page. Returns false where this browser keeps nothing. */
export function handOff(board, { storage = defaultStorage() } = {}) {
  try { storage?.setItem?.(PRINT_HANDOFF_KEY, JSON.stringify(normalizeBoard(board))); return !!storage; } catch { return false; }
}

/** The board left for the print page, or null. */
export function readHandoff({ storage = defaultStorage() } = {}) {
  try {
    const raw = storage?.getItem?.(PRINT_HANDOFF_KEY);
    const b = raw ? JSON.parse(raw) : null;
    return b && Array.isArray(b.cells) ? normalizeBoard(b) : null;
  } catch { return null; }
}

/**
 * "Print this board": leave the copy and open the page in a new tab. A screen that cannot open one (a kiosk) gets false,
 * and the editor says where to print from instead, in words. Nothing here prints by itself.
 */
// Opened without 'noopener' in the features, which makes window.open answer null in Chromium even when the tab opened, so
// the editor could never tell a kiosk that refused from a browser that obeyed; the opener link is cut afterwards instead.
export function openPrint(board, { storage = defaultStorage(), open = (u) => (typeof window !== 'undefined' ? window.open(u, '_blank') : null),
  base = 'print_board.html' } = {}) {
  handOff(board, { storage });
  let w = null;
  try { w = open(`${base}?from=editor`); } catch { w = null; }
  try { if (w) w.opener = null; } catch { /* already apart */ }
  return !!w;
}
