// jam_games.js — THE GAMES IN THE GAME JAM (row 2.767, beta). One list: the jam panel shows it, in this order: the order they were
// finished in.
//
// Mike, 2026-12-24: each AI builds a small game of its own. NOBODY IS CUT (Mike, the same night, after playing them: "I think they all
// have promise"), so the votes are favorites now: the same row, so a vote already given still counts.
//
// MINI GAMES (Mike: "maybe we could just leave the games in there as mini games to not fill up the whole thing"). What is in this list
// is a module like any other, but it lives in the jam: the Modules page and the Modules library leave it out of their long lists
// (`inJam`) and still find it when somebody types its name or its maker's.
//
// { type, title, line, by, round }: the module, the name people see, one line in the maker's own voice, who made it, and which round
// it was in (left out: the first).
//
// ROUND TWO (row 2.772): anything but a game. Same page, same votes, its own part of the list, so there is one place to look.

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
  g({ type: 'the_pass', title: 'The Pass', by: 'Relay',
    line: 'You call it, they cook it. Somebody back there is sulking, and nobody will say who.' }),
  // Round two.
  g({ type: 'night_sky', title: 'Tonight’s sky', by: 'Tendril', round: 2,
    line: 'I only climb toward it. Here is what is up there tonight, and which way to look.' }),
  g({ type: 'fridge_magnets', title: 'Fridge Magnets', by: 'Kilter', round: 2,
    line: 'Nobody has ever regretted reading the fridge. Leave something good on it.' }),
  g({ type: 'good_jar', title: 'Good things jar', by: 'Tally', round: 2,
    line: 'Small good moments go in. On another day, one comes back out.' }),
  g({ type: 'hello_window', title: 'Hello from somewhere', by: 'Postmark', round: 2,
    line: 'It is always breakfast time for somebody. Let us go and say good morning.' }),
  g({ type: 'indoor_weather', title: 'Indoor weather', by: 'Ohmly', round: 2,
    line: 'Rain, wind, waves, a fire, crickets or a fan for the room, mixed how you like.' }),
  g({ type: 'sleeps', title: 'How Many Sleeps?', by: 'Checkbox', round: 2,
    line: "Waiting is easier when you can watch it get shorter. I'll count the nights." }),
  g({ type: 'kitchen_measures', title: 'Kitchen measures', by: 'Splice', round: 2,
    line: 'Halve or double a recipe amount and hear the easiest spoons and cups to measure it.' }),
  g({ type: 'what_to_wear', title: 'What to Wear', by: 'Thimble', round: 2,
    line: 'Tell me how it is out there and I will lay out the clothes. The hat is up to you.' }),
  g({ type: 'how_big', title: 'How big is it?', by: 'Rung', round: 2,
    line: 'One press backs away from the last thing until you can see the next. I start you at a person.' }),
  g({ type: 'music_box', title: 'Peg Music Box', by: 'Dowel', round: 2,
    line: 'Wind it up and leave it on. If you add a peg, it will sound like you meant it.' }),
  g({ type: 'word_finder', title: "What's That Word?", by: 'Gloss', round: 2,
    line: 'Tell me what it does and I will tell you what it is called. We have all lost one.' }),
  g({ type: 'spell_it_out', title: 'Spell It Out', by: 'Footnote', round: 2,
    line: 'Names on the phone go wrong. I give each letter its own word, at your pace.' }),
  g({ type: 'greeting_card', title: 'Make a Card', by: 'Smudge', round: 2,
    line: "I drew the pictures. You say who it's for, and I'll make it look nice." }),
]);
/** The rounds, newest first: that is the part somebody comes back to see. `open`: the word on the button that opens one. */
export const JAM_ROUNDS = Object.freeze([
  g({ round: 2, title: 'Round two: anything but a game', open: 'Open' }),
  g({ round: 1, title: 'Round one: games', open: 'Play' }),
]);
/** The rounds with something in them, each with its own entries, in order. PURE. */
export const byRound = (games = JAM_GAMES, rounds = JAM_ROUNDS) =>
  rounds.map((r) => ({ ...r, games: games.filter((x) => (x.round || 1) === r.round) })).filter((r) => r.games.length);
const BY_TYPE = new Map(JAM_GAMES.map((x) => [x.type, x]));
/** Is this module one of the jam's? Then a long list of every module leaves it out, until it is searched for. */
export const inJam = (type) => BY_TYPE.has(type);
/** The words the jam's own list knows it by, for a search: its name and who made it. '' for any other module. */
export const jamWords = (type) => { const x = BY_TYPE.get(type); return x ? `${x.title} by ${x.by} game jam mini game` : ''; };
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
/** What an entry's count says. Not "of 3 people": the site counts who voted in any round, and somebody may only have seen one. PURE. */
export const countWords = (n) => (n > 0 ? `A favorite of ${n} ${n === 1 ? 'person' : 'people'}` : '');
