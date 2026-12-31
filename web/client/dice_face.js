// dice_face.js — DICE ANYBODY CAN USE: a roll of one or more, and how a die looks (row 2.878, beta).
//
// Mike, 2026-12-29: "no game should have like dice as its asset ... we should maybe even have multiple sets of dice for whatever things you want, but they
// shouldn't belong to a game. They should just be an asset that's out in the open."
//
// Checked first (register.py --find dice; the repo): the roll itself is rng.js `rollDie`. The board game drew a die of its own and Brick Adventure wrote the number
// in words. spoken_roll.js hears a real one. This is the drawing, and several at once. The panel that rolls them is modules/dice.js; a game takes what it needs.
//
//   rollDice({ dice, sides }, rand)     { rolls: [n], total }
//   dieHtml(n, { sides, look })         one die. Spots up to six, as on a real one, and a number on a die with more sides
//   DICE_CSS                            put it once in the panel. A die is as big as `--die` says
import { rollDie } from './rng.js';
import { esc } from './esc.js';

/** The dice games usually come with. */
export const DICE_SIDES = Object.freeze([4, 6, 8, 10, 12, 20]);
/** Five is the most any common game rolls at once, and still fits a phone across. */
export const DICE_MOST = 5;
/** THE SETS. Colors are the theme's, so a set fits the room it is in; the spots are always the theme's own words' color on its own paper, or the reverse, so they can be read. */
export const DICE_LOOKS = Object.freeze([['paper', 'Light, with dark spots'], ['ink', 'Dark, with light spots'], ['brick', 'Edged in the theme’s brick colors']]);
export const lookOfDice = (v) => (DICE_LOOKS.some(([id]) => id === v) ? v : 'paper');

const whole = (v, lo, hi, dflt) => { const n = Math.round(Number(v)); return v != null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };
/** PURE for a given `rand`. */
export function rollDice({ dice = 1, sides = 6 } = {}, rand = Math.random) {
  const s = whole(sides, 2, 100, 6), rolls = Array.from({ length: whole(dice, 1, DICE_MOST, 1) }, () => rollDie(s, rand));
  return { rolls, total: rolls.reduce((a, b) => a + b, 0) };
}
/** "You rolled a 4.", "You rolled 3 and 5, which makes 8." PURE. */
export function rollWords({ rolls = [], total = 0 } = {}, who = 'You') {
  if (!rolls.length) return '';
  if (rolls.length === 1) return `${who} rolled ${[8, 11, 18].includes(rolls[0]) ? 'an' : 'a'} ${rolls[0]}.`;
  const last = rolls.at(-1), first = rolls.slice(0, -1);
  return `${who} rolled ${first.join(', ')}${first.length > 1 ? ',' : ''} and ${last}, which makes ${total}.`;
}

// Where the spots go in a three by three, as on a real die.
const SPOTS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
/** `n` null: not rolled yet, a blank face. `index` picks the brick color when there are several. */
export function dieHtml(n, { sides = 6, look = 'paper', index = 0, turning = false } = {}) {
  const spots = sides <= 6 && SPOTS[n];
  const face = n == null ? '' : spots ? Array.from({ length: 9 }, (_, i) => `<i${spots.includes(i) ? ' data-on' : ''}></i>`).join('') : `<b>${esc(n)}</b>`;
  return `<span class="nd" data-look="${lookOfDice(look)}" data-die="${n == null ? '' : esc(n)}"${spots ? ' data-spots' : ''}${turning ? ' data-turning' : ''} style="--nd-edge:var(--brick-${(index % 5) + 1},currentColor)" role="img" aria-label="${n == null ? 'A die, not rolled yet' : `A die showing ${esc(n)}`}">${face}</span>`;
}

// A third of a second to turn: long enough to see that it is a new roll, even of the same number, and over before anybody waits for it.
export const DICE_CSS = `.nd{--die-size:var(--die,64px);--nd-ink:var(--text-strong,var(--text,CanvasText));--nd-paper:var(--surface,Canvas);flex:none;display:grid;place-items:center;box-sizing:border-box;
  width:var(--die-size);height:var(--die-size);padding:calc(var(--die-size)*.1);border-radius:18%;background:var(--nd-paper);color:var(--nd-ink);border:calc(var(--die-size)*.04) solid var(--nd-ink);text-shadow:none}
.nd[data-look="ink"]{background:var(--nd-ink);color:var(--nd-paper);border-color:var(--nd-paper)}
.nd[data-look="brick"]{border-color:var(--nd-edge);border-width:calc(var(--die-size)*.09);padding:calc(var(--die-size)*.05)}
.nd[data-spots]{grid-template:repeat(3,1fr) / repeat(3,1fr)}
.nd i{width:62%;height:62%;border-radius:50%}
.nd i[data-on]{background:currentColor}
.nd b{font-size:calc(var(--die-size)*.46);line-height:1;font-variant-numeric:tabular-nums}
.nd[data-turning]{animation:nd-turn .33s ease-out}
@keyframes nd-turn{from{transform:rotate(-70deg) scale(.8)}to{transform:none}}
@media (prefers-reduced-motion:reduce){.nd[data-turning]{animation:none}}`;
