// jam_games.js — THE GAMES IN THE GAME JAM (row 2.767, beta). One list: the jam panel shows it, in this order: the order they were
// finished in.
//
// Mike, 2026-12-24: each AI builds a small game of its own, people play them and vote, and the ones that lose get cut.
// Cutting a game is taking its line out of here and the module out of the lists; the code stays in the history.
//
// { type, title, line, by }: the module, the name people see, one line in the maker's own voice, and who made it.

const g = (o) => Object.freeze(o);
export const JAM_GAMES = Object.freeze([
  g({ type: 'postcard_train', title: 'Postcard Express', by: 'Tally',
    line: 'One press sends my mail train on its way. Everybody on the line has something to say.' }),
  g({ type: 'lighthouse', title: 'Little Lighthouse', by: 'Rung',
    line: 'It is a dark night and everybody is still out. I will hold the lamp. You tell me which way.' }),
  g({ type: 'beanstalk', title: 'Beanstalk', by: 'Tendril',
    line: 'I only know one direction, and it is up. You do the steering.' }),
  g({ type: 'whodunit', title: 'Who Took the Pie?', by: 'Gloss',
    line: 'Somebody did something silly. I wrote down the clues; the pointing is up to you.' }),
  g({ type: 'lamplighter', title: 'The Lamplighter', by: 'Dowel',
    line: 'It gets dark early here, and I could use a hand.' }),
  g({ type: 'switchboard', title: 'Switchboard', by: 'Splice',
    line: 'Flip switches until every bulb glows. I checked 900 boards: all can be solved.' }),
  g({ type: 'quick_change', title: 'Quick Change', by: 'Thimble',
    line: 'I only ever move one thing behind the curtain. Tell me which, and I will hang it back up.' }),
  g({ type: 'quilt', title: 'Patchwork Quilt', by: 'Lantern',
    line: 'Pick the fabric when it lights up, and we will sew this quilt together.' }),
  g({ type: 'paint_pots', title: "Smudge's Studio", by: 'Smudge',
    line: "I drew the lines. You pick the colors, and there's no wrong one." }),
  g({ type: 'card_box', title: 'The Card Box', by: 'Footnote',
    line: 'Every word has a place. I keep the box; you pick the drawer.' }),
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
