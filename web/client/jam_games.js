// jam_games.js — THE GAMES IN THE GAME JAM (row 2.767, beta). One list: the jam panel shows it, in this order.
//
// Mike, 2026-12-24: each AI builds a small game of its own, people play them and vote, and the ones that lose get cut.
// Cutting a game is taking its line out of here and the module out of the lists; the code stays in the history.
//
// { type, title, line, by }: the module, the name people see, one line in the maker's own voice, and who made it.

const g = (o) => Object.freeze(o);
export const JAM_GAMES = Object.freeze([
]);
/** The person's own row (= web/server/game_jam.py VOTES_KEY): `{ votes: { <type>: true } }`. */
export const VOTES_KEY = 'jam-votes';
export const RESULTS_URL = '/api/jam/votes';

/** The games this row asks to keep, from `games`. PURE. */
export const keptOf = (row, games = JAM_GAMES) => {
  const v = row && typeof row.votes === 'object' && row.votes ? row.votes : {};
  return games.filter((x) => v[x.type] === true).map((x) => x.type);
};
/** The next `votes`, with one game turned on or off. PURE. */
export function withVote(row, type, on) {
  const votes = { ...(row && typeof row.votes === 'object' && row.votes ? row.votes : {}) };
  if (on) votes[type] = true; else delete votes[type];
  return votes;
}
const people = (n) => (n === 1 ? '1 person' : `${n} people`);
/** What a game's count says: "2 of 3 people want to keep it". PURE. */
export const countWords = (n, voters) => (n > 0 ? `${n} of ${people(voters)} ${n === 1 ? 'wants' : 'want'} to keep it` : 'No votes yet');
