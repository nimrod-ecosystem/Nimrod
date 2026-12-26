// word_hands_friend.js — WORD HANDS WITH SOMEBODY IN ANOTHER HOUSE (row 2.717): the game as the site sends it
// (web/server/turn_games.py `view`), turned into the shape the table already draws and the rules already arrange
// (word_hands.js). Pure: no DOM, no network.
//
// SO THE TABLE IS THE SAME TABLE. Moving cards about, piles, words, the scoreboard and the count are the ones used on your
// own; only taking and throwing go to the site, because the site holds the deck and the other hand. One phase is new:
// 'wait', the other person's turn, when your own cards can still be moved about.

import * as R from './word_hands.js';

const YOU = 'You';
const nameOf = (v) => v.with?.name || 'Somebody';
const base = (v) => ({ mode: 'friend', gid: v.id, sizes: v.sizes, spelling: [], called: null, last: [], deck: [] });
const didOf = (d) => (d ? { ...d } : null);

/** The words these two agree do not count, and the ones only one of them has said that about (`by`: 'me' | 'them'). */
export const agreedOut = (v) => (v?.doubts || []).filter((d) => d.by === 'both').map((d) => d.word);
export const doubtOf = (v, word) => (v?.doubts || []).find((d) => d.word === word)?.by || '';

/** Where this person's own cards lie, to be laid the same way when the site next answers. */
export const layOf = (g) => ({ round: g.round, hand: R.me(g).hand.map((c) => c.id), words: R.me(g).words, groups: R.me(g).groups || [], spelling: g.spelling });

/** The game to play on: the site's answer, with this person's cards lying as they left them (`lay`, from `layOf`). */
export function friendGame(v, lay = null) {
  const kept = lay && lay.round === v.round ? lay : null;
  const have = new Set(v.hand.map((c) => c.id));
  const at = new Map((kept?.hand || []).map((id, i) => [id, i]));
  const hand = v.hand.slice().sort((a, b) => (at.get(a.id) ?? 1e3) - (at.get(b.id) ?? 1e3));      // a new card goes at the end
  const still = (ids) => (ids || []).filter((id) => have.has(id));
  const whole = (lists) => (lists || []).filter((ids) => ids.every((id) => have.has(id)));
  const [me, them] = v.players;
  const g = { ...base(v), round: v.round, spelling: still(kept?.spelling), pile: v.top ? [v.top] : [], out: v.out,
    players: [{ name: YOU, computer: false, hand, words: whole(kept?.words), groups: (kept?.groups || []).map(still).filter((x) => x.length), total: me.total, turns: me.turns, did: didOf(me.did) },
      { name: nameOf(v), computer: false, hand: [], words: [], groups: [], total: them.total, turns: them.turns, did: didOf(them.did) }] };
  g.phase = v.ended ? 'over' : v.turn === 0 ? v.phase : 'wait';
  if (g.phase === 'take' && them.did?.threw) g.last = [{ name: nameOf(v), ...them.did }];
  if (v.ended) {
    const last = v.rounds.length ? friendRound(v, v.rounds.length - 1) : null;
    Object.assign(g, { endedBy: v.ended, round: last ? last.round : v.round, out: last ? last.out : null,
      results: last ? last.results : v.players.map(() => ({ words: [], left: [], points: 0 })) });
  }
  return g;
}

/** Round `i` as it was counted, for the page between rounds. An older round is null in `rounds`: the site keeps the last one. */
export function friendRound(v, i) {
  const r = v.rounds[i];
  return { ...base(v), round: i, phase: 'counted', pile: [], out: r.out,
    results: r.hands.map((h) => ({ words: h.words.map((w) => R.spell(w)), left: h.left, points: h.points })),
    players: r.hands.map((h, k) => ({ name: k ? nameOf(v) : YOU, computer: false, hand: [], words: [], groups: [], total: h.total, turns: 0, did: didOf(r.did[k]) })) };
}

/**
 * The words sent with a thrown card: [[card ids]]. The ones set down; or, on the last turn and when words are counted for
 * you, the best common words in the hand when those are worth more (word_hands.js `count` does the same on your own).
 * NOT before the last turn: every card in a word is going out, and going out has to be found.
 */
export function layFor(g, thrown, { common, pts, countForMe = true }) {
  const p = R.me(g);
  const mine = p.words.filter((ids) => !ids.includes(thrown));
  if (g.out == null || g.out === 0 || countForMe === false) return mine;
  const hand = p.hand.filter((c) => c.id !== thrown);
  const worth = (lists) => lists.flat().reduce((n, id) => n + (pts[hand.find((c) => c.id === id).f] || 0), 0);
  const spare = hand.slice();
  const best = R.bestWords(hand.map((c) => c.f), common, pts).words
    .map((w) => (R.facesOf(w) || []).map((f) => spare.splice(spare.findIndex((c) => c.f === f), 1)[0].id));
  return worth(best) > worth(mine) ? best : mine;
}

/** One game on the opening page, in words. `seen`: how many of its rounds have been looked at here. */
export function gameWords(v, seen = 0) {
  const n = nameOf(v);
  if (v.ended) return `See how your game with ${n} ended`;
  if (v.rounds.length > seen) return `Your game with ${n}: a round is counted`;
  return v.turn === 0 ? `Your game with ${n}: your turn` : `Your game with ${n}: waiting for them`;
}
