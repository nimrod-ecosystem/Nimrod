// spoken_choices.js -- SAY A CHOICE'S OWN WORDS TO PRESS IT, during conversation mode (row 2.797, beta).
//
// Mike, 2026-12-25: "the one where you're delivering and you're picking whether the cart goes right or left. You just say like
// right, left, right. You would never say, computer, please make the train go left."
//
// Checked first (register, catalog, repo): the voice games list their words themselves (`speech/grammar`: word_games, dressup,
// town, the quizzes), and control_walk.js reads a panel's controls for a switch. This is the second one, for a voice.
//
// READ OFF THE SCREEN, NOT LISTED BY EACH GAME, argued. AGAINST: a picture with no words on it cannot be said. FOR, and it wins:
// a list is one more thing every game has to keep right, and a forgotten choice fails with no error. What is drawn is what a
// person reads out. A picture says its words with `data-say="left"` ("left|west" for two); a control `data-walk-skip` marks is
// left out here too, and so is a link, which would leave the game.
//
// WHAT COUNTS AS SAYING ONE: the whole of what was said, give or take small words ("go left", "the left one", "left please").
// "I left my cup over there" is talk. Words that fit two different controls press neither. The caller says which panel is being
// played: nothing else on the screen is pressed, so talk beside a to-do list cannot press Delete.

import { walkStops, WALK_SELECTOR } from './control_walk.js';

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
// Words around a choice that do not change which one it is. "one" is here for "the left one", so it goes only from the end.
const LEAD = new Set(['um', 'uh', 'okay', 'ok', 'please', 'go', 'turn', 'take', 'pick', 'choose', 'press', 'say', 'the', 'a', 'an', 'to', 'i', 'want', 'it', 's', 'is', 'lets', 'let']);
const TAIL = new Set(['please', 'one', 'now', 'button']);

/** Lower case, no punctuation, and a number the same whether it was written or said ("3", "three"). Other alphabets stay. */
export function plainWords(text) {
  return String(text ?? '').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean)
    .map((w) => { const n = NUMBERS.indexOf(w); return n < 0 ? w : String(n); });
}
/** The words that say WHICH: small words off both ends, and at least one word always left. */
export function coreWords(text) {
  const w = plainWords(text);
  while (w.length > 1 && LEAD.has(w[0])) w.shift();
  while (w.length > 1 && (TAIL.has(w[w.length - 1]) || (w[w.length - 1] === '1' && w.length > 1))) w.pop();
  return w;
}

/** What a control is called: `data-say`, else its label, else the words on it. */
function saysOf(el) {
  const own = el.getAttribute('data-say');
  if (own) return own.split('|');
  return [el.getAttribute('aria-label') || el.textContent || ''];
}
const SELECTOR = `${WALK_SELECTOR},[data-say]`;
const NOT_PRESSED = 'a[href],input:not([type="checkbox"]):not([type="radio"]):not([type="button"]),select,textarea';

/** The choices drawn in `root` now: [{ el, says }]. */
export function choicesIn(root) {
  return walkStops(root, { selector: SELECTOR }).filter((el) => !el.matches(NOT_PRESSED))
    .map((el) => ({ el, says: saysOf(el).filter((s) => plainWords(s).length) })).filter((c) => c.says.length);
}

/** The one choice `text` says, or null: for none, and for two. Exactly its words first, then without the small ones. */
export function choiceFor(text, choices) {
  for (const how of [plainWords, coreWords]) {
    const said = how(text).join(' ');
    if (!said) return null;
    const hits = choices.filter((c) => c.says.some((s) => how(s).join(' ') === said));
    if (hits.length) return hits.length === 1 ? hits[0] : null;
  }
  return null;
}

/** Press what was said, in the panels being played. Returns the words of the choice pressed, or null (nothing was). */
export function pressSpoken(text, roots) {
  const hit = choiceFor(text, [roots].flat().filter(Boolean).flatMap(choicesIn));
  if (!hit) return null;
  const { el } = hit;
  // A drawing's parts have no click() of their own.
  if (typeof el.click === 'function') el.click();
  else el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  return hit.says[0].trim();
}
