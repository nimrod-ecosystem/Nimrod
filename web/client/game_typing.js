// game_typing.js — A REAL KEYBOARD TYPES INTO A WORD GAME (row 2.745). Any game with letters to pick can use it.
//
// Mike, 2026-12-23, on the crossword: "Is there a more standard way that crossword puzzle apps work?" On a computer they are
// typed. Checked first: no word game here listened to a keyboard; note, story and the rest have their own keys for their own work.
//
// WHOSE LETTER IS IT. On a screen a letter can already mean something: M is the menu, F is full screen, and a switch box may
// send a letter as its press. So a letter goes to the game only when
//   * the game says it wants one now (`active`), and
//   * the last touch was in this game, or it is the only panel there (a mouse clicked elsewhere takes the keyboard with it), and
//   * nobody bound that key themselves (input_keyboard.js `boundByPerson`): a switch keeps working in the middle of a word.
// Then it is the game's alone, so typing FAMILY does not go full screen and open the menu. Enter, Escape, Space, the arrows and
// anything with Ctrl, Alt or the Windows key are never taken.

import { isTyping, boundByPerson } from './input_keyboard.js';
import { pressesClaimed } from './input.js';

const games = new Set();
let lastTouched = null;       // the mount of the game touched last, or null when the touch was elsewhere

/**
 * `alone()`: is this the only panel (true / false / null when nobody can say)? `active()`: does the game want letters now?
 * `onLetter('a')`, `onErase()`. Returns a function that stops it.
 */
export function listenForTyping({ mount, alone = () => null, active = () => true, onLetter, onErase }) {
  const doc = mount.ownerDocument;
  const mine = (e) => {
    const inside = mount.contains(e.target);
    if (!inside && e.target !== doc.body && e.target !== doc.documentElement) return false;   // another panel's button has it
    return inside || lastTouched === mount || (lastTouched === null && games.size === 1 && alone() === true);
  };
  const onTouch = (e) => { if (mount.contains(e.target)) lastTouched = mount; else if (lastTouched === mount) lastTouched = null; };
  const onKey = (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || isTyping(e.target) || pressesClaimed()) return;
    const letter = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : null;
    if (!letter && e.key !== 'Backspace') return;
    if (!active() || !mine(e) || boundByPerson(e)) return;
    e.preventDefault();
    e.stopPropagation();
    if (!letter) onErase?.();
    else if (!e.repeat) onLetter(letter);        // a key held down is one letter
  };
  games.add(mount);
  // On the document, so it is asked before the screen's own keys, which listen on the window.
  doc.addEventListener('keydown', onKey);
  doc.addEventListener('pointerdown', onTouch, true);
  return () => {
    games.delete(mount);
    if (lastTouched === mount) lastTouched = null;
    doc.removeEventListener('keydown', onKey);
    doc.removeEventListener('pointerdown', onTouch, true);
  };
}
