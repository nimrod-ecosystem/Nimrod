// unlockables.js — WHAT A PERSON EARNS BY PLAYING A CHARACTER'S GAME, and how. One list; unlocks.js asks it.
//
// Mike, 2026-12-24 (row 2.754): *"there could be like a whole line of relay items ... that could be items that you use to
// build your rooms and your world and your outfits ... and then people can unlock it through playing your game ... okay, now I
// have this track unlocked, and now I have this baton unlocked for my character."*
//
// Checked first (register, module catalog): unlocks.js already had the switches, the log and "off is sandbox"; it only ever
// locked modules. This is the list it lacked, not a second system.
//
// THE KEY is "<kind>:<name>", unlocks.js's own shape: 'furniture:<piece>' is what the library already calls a room piece
// (library.js furnitureItems); 'hold:<prop>' is a thing for an avatar's hand (props_kit.js PROPS);
// 'wear:<piece>' is clothing (wardrobe.js EARNED_ITEMS).
//
// *** SOMETHING NOT ON THIS LIST IS OPEN. *** So nothing that was free before is locked by this file, and a thing is locked only
// because somebody made it to be earned. The one exception by hand: the baton was drawn for the AI office and nothing let a
// person hold it, so nobody loses it.
//
// `earn`: `{ game, count, need, how }`. The game reports counts as they happen (unlocks.js `gate.played('relay_run', { legs: 1 })`)
// and they add up across days and panels, so nobody has to do it in one sitting. `how` is said to the person, after "To earn it,".
// NOT FOR POINTS, argued: FOR, points would have one more use. AGAINST, and it wins: "play the game, get the thing" is the whole
// idea. The free single unlock (a setting, on) is there for somebody who cannot play the game.

const item = (o) => Object.freeze({ ...o, earn: Object.freeze(o.earn) });
export const UNLOCKABLES = Object.freeze({
  // One leg is the smallest whole thing the run has, so the first item comes from the first go.
  'hold:baton': item({ label: 'Relay baton', line: 'relay', what: 'for an avatar to hold',
    earn: { game: 'relay_run', count: 'legs', need: 1, how: 'finish one leg of the Relay Run' } }),
  // Four legs is a relay race.
  'furniture:relayTrack': item({ label: 'Running track', line: 'relay', what: 'for a room',
    earn: { game: 'relay_run', count: 'legs', need: 4, how: 'finish four legs of the Relay Run, a whole relay' } }),
  // The party game. The hat is for finishing, not winning, so it comes from the first game however it went. Ten stars is about three
  // or four games.
  'wear:hat.brickRoad': item({ label: 'Brick Road party hat', line: 'party', what: 'for an avatar to wear',
    earn: { game: 'party_board', count: 'games', need: 1, how: 'finish one game of Brick Road' } }),
  'furniture:brickStar': item({ label: 'Brick star', line: 'party', what: 'for a room',
    earn: { game: 'party_board', count: 'stars', need: 10, how: 'win ten stars in Brick Road' } }),
  // Brick Adventure. Any ending: they are all good ones.
  'furniture:hillBell': item({ label: 'Hill bell', line: 'adventure', what: 'for a room',
    earn: { game: 'brick_adventure', count: 'endings', need: 1, how: 'reach an ending in Brick Adventure' } }),
  // The escape rooms: solve a puzzle and it is yours to use (kept_puzzles.js). The game counts every puzzle, as '<room>.<puzzle>',
  // so one given a line here later is earned by whoever has solved it already, the next time they open an escape room.
  'furniture:secretShelf': item({ label: 'Bookshelf with a secret', line: 'escape', what: 'for a room',
    earn: { game: 'escape_room', count: 'clockmaker.books', need: 1, how: 'open the shelf of boats in the escape room "The clockmaker\'s study"' } }),
  'furniture:secretClock': item({ label: 'Grandfather clock with a secret', line: 'escape', what: 'for a room',
    earn: { game: 'escape_room', count: 'clockmaker.hour', need: 1, how: 'set the tall clock in the escape room "The clockmaker\'s study"' } }),
  'furniture:secretPiano': item({ label: 'Piano with a secret', line: 'escape', what: 'for a room',
    earn: { game: 'escape_room', count: 'music.piano', need: 1, how: 'play the bird\'s song on the piano in the escape room "The music room"' } }),
  'furniture:secretBells': item({ label: 'Bells with a secret', line: 'escape', what: 'for a room',
    earn: { game: 'escape_room', count: 'music.bells', need: 1, how: 'ring the bells in the right order in the escape room "The music room"' } }),
});
/** Whose line an item is in: a character who said yes to having one (proposal_characters_20261224.md), or a game of its own. */
export const LINES = Object.freeze({ relay: 'Relay', party: 'Brick Road', adventure: 'Brick Adventure', escape: 'Escape room' });

export const unlockableOf = (key) => (Object.prototype.hasOwnProperty.call(UNLOCKABLES, key) ? UNLOCKABLES[key] : null);
export const unlockableKeys = () => Object.keys(UNLOCKABLES);
/** A game's items, in the list's order: [{ key, label, what, need, count, how }]. */
export const itemsFrom = (game) => Object.entries(UNLOCKABLES).filter(([, u]) => u.earn.game === game)
  .map(([key, u]) => ({ key, label: u.label, what: u.what, need: u.earn.need, count: u.earn.count, how: u.earn.how }));

// THE RECORD: one row, `{ counts: { relay_run: { legs: 3 } }, earned: { 'hold:baton': { at, how } } }`, kept on the PERSON where
// there is one, so an item follows them from one dashboard to another (the module unlocks are per dashboard, unlocks.js 1).
export const EARNED_KEY = 'unlockables';
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
export const earnedKeys = (row) => new Set(Object.keys(obj(obj(row).earned)));
export const countOf = (row, game, count) => Math.max(0, Number(obj(obj(obj(row).counts)[game])[count]) || 0);

/** Add what a game just did: `{ row, earned }`, the next row and the keys newly earned. Pure. An item whose count is already
 *  there (the list changed, or a write from another screen was lost) is earned at the next report. */
export function withPlayed(row, game, add = {}, at = null) {
  const r = obj(row);
  const mine = { ...obj(obj(r.counts)[game]) };
  for (const [k, n] of Object.entries(obj(add))) if (Number(n) > 0) mine[k] = countOf(r, game, k) + Number(n);
  const next = { counts: { ...obj(r.counts), [game]: mine }, earned: { ...obj(r.earned) } };
  const fresh = [];
  for (const it of itemsFrom(game)) {
    if (next.earned[it.key] || countOf(next, game, it.count) < it.need) continue;
    next.earned[it.key] = { at, how: 'played' };
    fresh.push(it.key);
  }
  return { row: next, earned: fresh };
}
/** Open one without playing (the free single unlock). Pure. */
export const withFree = (row, key, at = null) => ({ counts: { ...obj(obj(row).counts) },
  earned: { ...obj(obj(row).earned), [key]: { at, how: 'free' } } });
