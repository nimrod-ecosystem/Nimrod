// safe_dial.js — THE DIAL OF A SAFE: turn it to a number, set it, and on to the next. No DOM but `dialPicture`, no clock (row 2.885, 2026-12-28).
//
// Mike, 2026-12-28: "I could see using that for like a safe cracking type game, or like an escape room for like a safe cracking like type puzzle".
// Checked first (register.py --find safe / dial / combination / crack): safes to look at, and locks whose numbers are pressed round one by one.
// Nothing with one dial. TWO PLACES USE THIS, so a safe is the same wherever it stands: an escape room (escape_quest.js, puzzle kind `safe`)
// and the Module Maker (maker_puzzles.js, a lock made of `dial`).
//
//   state   [the number it is at, ...the numbers set so far]
//   answer  [number, number, ...]
//
// TWO WAYS IN. Know the numbers from a clue. Or crack it: at the next right number the needle jumps and there is a small click. The click is
// also said and drawn, so nobody has to hear it.
//
// THE WAY IT IS TURNED DOES NOT MATTER, argued. A real one goes right, left, right. FOR that: it feels like a safe. AGAINST, and it won: with
// one switch it is twice the presses for no more thinking, and a step too far would lose everything.
//
// A WRONG NUMBER STARTS THE NUMBERS AGAIN AT ONCE, not after the last one. A real safe says nothing until the end, which is only waiting here.

/** 0 to 9. A real one has a hundred; ten can each be reached in five presses or fewer, and be read from across a room. */
export const MARKS = 10;
export const NUMBERS = Object.freeze(Array.from({ length: MARKS }, (_, n) => String(n)));
const upTo = (rand, n) => Math.min(n - 1, Math.floor(rand() * n));

/** `many` numbers, no two the same side by side, and not starting with the 0 it stands at: each one has to be turned to. */
export function dealDial(many, rand = Math.random) {
  const out = [];
  for (let was = 0; out.length < many; was = out.at(-1)) out.push((was + 1 + upTo(rand, MARKS - 1)) % MARKS);
  return out;
}
export const startDial = () => [0];
export const turnDial = (st, by) => [(((st[0] + by) % MARKS) + MARKS) % MARKS, ...st.slice(1)];
/** Set the number it is at. A wrong one lets go of those set before; the dial stays where it is. */
export const setDial = (st, answer) => (st[0] === answer[st.length - 1] ? [...st, st[0]] : [st[0]]);
export const dialOpen = (st, answer) => st.length - 1 === answer.length;
/** Is it at the next right number? */
export const dialFeels = (st, answer) => !dialOpen(st, answer) && st[0] === answer[st.length - 1];
/** What to do next, for a hint or a test: -1 or 1 to turn, the shorter way, 0 to set, or null when it is open. */
export function dialNext(st, answer) {
  if (dialOpen(st, answer)) return null;
  const up = (((answer[st.length - 1] - st[0]) % MARKS) + MARKS) % MARKS;
  return up === 0 ? 0 : up <= MARKS / 2 ? 1 : -1;
}
/** Can this be where a dial stands, on the way to `answer`? */
export const dialFits = (st, answer) => Array.isArray(st) && st.length >= 1 && st.length <= answer.length + 1
  && Number.isInteger(st[0]) && st[0] >= 0 && st[0] < MARKS && st.slice(1).every((v, i) => v === answer[i]);

/** What just happened, in words. `set`: the handle was pressed, and it was not a turn. */
export function dialSays(was, now, answer, set = false) {
  if (!set) return `The dial is at ${now[0]}.${dialFeels(now, answer) ? ' There is a small click, and the needle jumps.' : ''}`;
  if (now.length > was.length) return `${now.at(-1)}. Something inside drops into place: ${now.length - 1} of ${answer.length}.`;
  return was.length > 1 ? `${was[0]}. Nothing. What had dropped into place slips back, so begin with the first number again.` : `${was[0]}. Nothing drops into place.`;
}

/** The needle's lean, in degrees: resting to the left, over to the right at a right number. */
export const needleLean = (st, answer) => (dialFeels(st, answer) ? 42 : -42);
/** How far the dial is turned so that its number is at the top. The numbers go round clockwise. */
export const dialLean = (st) => st[0] * (360 / MARKS);

/** Its buttons where there is no 3D one, as [what to do, the word on it, its name read out]: -1 and 1 turn it, 0 sets it. */
export const dialButtons = (st) => [[-1, '◀', `The number before. The dial is at ${st[0]}`], [0, `Set ${st[0]}`, `Set ${st[0]}`], [1, '▶', `The next number. The dial is at ${st[0]}`]];
/** One of those pressed: { state, say, open }. */
export function pressDial(st, answer, by) {
  const now = by ? turnDial(st, by) : setDial(st, answer);
  return { state: now, say: dialSays(st, now, answer, !by), open: dialOpen(now, answer) };
}

/** The dial, flat, for where there is no 3D one: an SVG in the page's own colors. The words beside it say the same, so it is not read out. */
export function dialPicture(st, answer) {
  const step = 360 / MARKS;
  const marks = NUMBERS.map((n, i) => `<g transform="rotate(${i * step} 50 50)"><path d="M50 12v6"/><text x="50" y="30" fill="currentColor" stroke="none">${n}</text></g>`).join('');
  const lamps = answer.map((_, i) => `<circle cx="125" cy="${50 + (i - (answer.length - 1) / 2) * 14}" r="5" fill="${i < st.length - 1 ? 'currentColor' : 'none'}"/>`).join('');
  return `<svg viewBox="0 0 140 100" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2"><circle cx="50" cy="50" r="40"/>`
    + `<g transform="rotate(${-dialLean(st)} 50 50)" font-size="11" text-anchor="middle">${marks}</g>`
    + `<circle cx="50" cy="50" r="12"/><path d="M50 9l-5 -8h10z" fill="currentColor"/>`
    + `<path d="M98 42a10 10 0 0 1 16 0"/><path stroke-width="3" d="M106 54V41" transform="rotate(${needleLean(st, answer)} 106 54)"/>${lamps}</svg>`;
}
