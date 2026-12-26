// escape_mine.js — THE ESCAPE ROOMS A PERSON MADE: where they are kept, and which one the game opens (row 2.786, 2026-12-25).
//
// The Escape room maker (modules/escape_maker.js) writes this row and argues what is in it; the Escape room game reads it. In a
// file of its own so the game does not fetch the maker, and one of them can be on a screen without the other.
import { readDesign, checkDesign } from './escape_design.js';

export const SHARED_KEY = 'escape_maker';
export const ROOM_PREFIX = 'room_';

/** The rooms kept in the shared row, newest first. Anything that is not one is left out. Pure. */
export function savedRooms(row) {
  return Object.entries(row || {}).filter(([k, v]) => k.startsWith(ROOM_PREFIX) && v && typeof v === 'object').map(([, v]) => readDesign(v)).filter(Boolean)
    .sort((a, b) => b.updated - a.updated || a.name.localeCompare(b.name));
}
/** The room the game opens for "One I made": the one chosen, else the newest that can be finished; null when there is none. Pure. */
export function roomToPlay(row) {
  const all = savedRooms(row).filter((d) => checkDesign(d).ok);
  return all.find((d) => d.id === row?.play) || all[0] || null;
}
