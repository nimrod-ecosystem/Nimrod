// word_hands_ways.js — THE OTHER WAYS YOU COULD HAVE GONE OUT IN A ROUND (Mike, 2026-12-27: "word combinations you could have used to end
// the round at any point", "things you could have done with the face up card had you chosen that", "the total score versus what you got").
// Pure: no DOM, no clock. The panel (modules/word_hands.js) shows it between rounds.
//
// CHECKED FIRST: "you could have gone out" (word_hands.js `throwAway`) tells one way, for one turn, on your own only. The search is the
// same one, `bestWords`; what is new is a line kept for each turn (`g.tries`), since the cards of an earlier turn are gone by the count.
//
// WHICH WORDS: the ordinary ones Hard plays from, up to eight letters. AGAINST the whole list a person may play: nearly every hand could
// go out in words nobody has met, so the button would be lit every round and teach nothing.
// ONE WAY FOR EACH HAND, the one that scores most: a big hand can be laid in hundreds of ways.

import { bestWords, faceLabel } from './word_hands.js';

// Words looked through before a rest: about a tenth of the list, which here is 5 to 10 thousandths of a second.
const LOOKS = 4000;
const okTry = (t) => t && /^[a-zQ]+$/.test(t.hand) && [t.top, t.got].every((f) => f == null || /^[a-zQ]$/.test(f));
const counts = (faces) => { const n = {}; for (const f of faces) n[f] = (n[f] || 0) + 1; return n; };

/** The hands of one turn: with the card that was taken, and with the face-up one when that was passed by. */
function handsOf(t) {
  const out = [];
  if (t.got) out.push({ faces: [...t.hand, t.got], top: null });
  if (t.top && !t.took) out.push({ faces: [...t.hand, t.top], top: t.top });
  return out;
}

/**
 * The search, one hand a step, so a slow computer can draw and answer presses in between: a generator that returns
 * [{ words, left, points, turn, faceUp }], the most points first. `faceUp`: the card on the thrown pile it needed, or null.
 * `used`: the words the person went out with, which are not another way.
 */
export function* searchWays(tries, vocab, pts, { used = null } = {}) {
  const hands = (Array.isArray(tries) ? tries : []).filter(okTry).flatMap((t) => handsOf(t).map((h) => ({ ...h, turn: t.turn })));
  // Only the words the round's cards could ever spell are looked at for each hand: a few hundred out of tens of thousands.
  const most = {};
  for (const h of hands) for (const [f, n] of Object.entries(counts(h.faces))) most[f] = Math.max(most[f] || 0, n);
  const near = [];
  for (let i = 0; i < vocab.length; i++) {
    if (Object.entries(counts(vocab[i].key)).every(([f, n]) => n <= (most[f] || 0))) near.push(vocab[i]);
    if (i % LOOKS === LOOKS - 1) yield;
  }
  yield;
  // The same cards in the same piles is the same way: ACT is not another one beside CAT.
  const same = (words) => words.map((w) => [...w].sort().join('')).sort().join(' ');
  const found = new Map();
  const looked = new Set();
  const skip = used?.length ? same(used) : null;
  for (const h of hands) {
    const id = `${h.faces.slice().sort().join('')}|${h.top || ''}`;
    if (looked.has(id)) continue;
    looked.add(id);
    const way = bestWords(h.faces, near, pts, { leave: 1 });
    // The face-up card thrown straight back was not needed: any card would have done.
    if (way && same(way.words) !== skip && !found.has(same(way.words))) {
      found.set(same(way.words), { words: way.words, left: way.left, points: way.value, turn: h.turn, faceUp: h.top && way.left[0] !== h.top ? h.top : null });
    }
    yield;
  }
  return [...found.values()].sort((a, b) => b.points - a.points || a.turn - b.turn);
}

const better = (ways, got) => ways.filter((w) => w.points > got);

/** What the button says. `ways` null: still looking. The star and the words say there is a better one, not a color. */
export function waysLabel(ways, got, out) {
  if (!ways) return 'Looking for ways out';
  const other = out ? 'Other ways out' : 'Ways you could have gone out';
  if (!ways.length) return out ? 'No other ways out' : 'No ways out this round';
  const n = better(ways, got).length;
  return n ? `★ ${other}: ${ways.length}, ${n} ${n === 1 ? 'scores' : 'score'} more` : `${other}: ${ways.length}`;
}
/** The one line on the page, when a way out would have scored more; else ''. */
export function betterLine(ways, got) {
  const [top] = better(ways || [], got);
  return top ? `★ ${top.words.map((w) => w.toUpperCase()).join(' and ')} would have scored ${top.points}${top.faceUp ? `, with the face-up ${faceLabel(top.faceUp)}` : ''}.` : '';
}
/** When it could have been done, in words. */
export const whenWords = (w) => `Turn ${w.turn + 1}, ${w.faceUp ? `if you had taken the face-up ${faceLabel(w.faceUp)}` : 'with the cards you had'}`;
