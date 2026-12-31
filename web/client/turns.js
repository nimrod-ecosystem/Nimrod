// turns.js — WHOSE TURN IT IS, FOR ANY GAME (row 2.878, beta). No DOM, no clock, and nothing of any one game in it.
//
// Mike, 2026-12-29, on dice, turns, and hearts kept inside Brick Adventure and the board game: "they shouldn't belong to a game ...
// Anything built should go into the asset pool."
//
// CHECKED FIRST: teams.js `turnOrder` says who follows whom (team by team, when there are teams), and that stays there. Passing the
// turn on, counting the rounds, and checking a kept game's turn were written again in each game. This is those.
//
// THE TURN LIVES IN THE GAME'S OWN DATA, as three plain fields, so a game that is kept as data keeps its turn with it:
//   turn    where in the order it is, from 0
//   order   the players' numbers in the order they play. Left out: the players' own order
//   round   which round it is, from 1. Left out: this game does not count rounds
// AGAINST a box of its own (`g.turns.turn`): every game kept before this has the fields where they are now, and would have to be moved.

import { turnOrder } from './teams.js';

/** The three fields for a new game: `{ ...newTurns(players) }`. With teams, the teams take turns and everybody in them plays. PURE. */
export const newTurns = (players = []) => ({ order: turnOrder(players, { memberTurns: true }).map((t) => players.indexOf(t[0])), turn: 0, round: 1 });
/** How many turns there are in a round. PURE. */
export const turnsIn = (g) => (g.order || g.players).length;
/** The player whose turn it is, or null. PURE. */
export const whoseTurn = (g) => g?.players?.[g.order ? g.order[g.turn] : g.turn] || null;
/** Whose is the nth turn, from 0, when they go round and round: for a game that counts what has been asked and keeps no turn of its own. Null with nobody. PURE. */
export const playerAt = (players, n) => players?.[n % players.length] || null;
/** Is this the last turn of the round? PURE. */
export const isLastTurn = (g) => g.turn >= turnsIn(g) - 1;
/** On to the next turn, and to the next round after the last one. Returns true when a new round began. For "again", do not call it. */
export function passTurn(g) {
  const wrapped = isLastTurn(g);
  g.turn = wrapped ? 0 : g.turn + 1;
  if (wrapped && g.round !== undefined) g.round += 1;
  return wrapped;
}
/** "Ann, your turn", or "Your turn" for somebody with no name. PURE. */
export const turnWords = (p) => (p?.name ? `${p.name}, your turn` : 'Your turn');
/** Can a kept game's turn be gone on with? PURE. */
export function goodTurns(g) {
  const upTo = (v, n) => Number.isInteger(v) && v >= 0 && v < n, many = g?.players?.length || 0;
  if (g?.order !== undefined && !(Array.isArray(g.order) && g.order.every((i) => upTo(i, many)))) return false;
  return many > 0 && upTo(g.turn, turnsIn(g)) && (g.round === undefined || (Number.isInteger(g.round) && g.round >= 1));
}
