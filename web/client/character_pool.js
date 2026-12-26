// character_pool.js — READY-MADE CHARACTERS A GAME OR THE STORYTELLER CAN DRAW FROM (row 2.754, 2026-12-24).
//
// Mike, 2026-12-24: *"ask everyone ... Maybe it's just a random draw, but then, you know, even the storyteller could use, if they
// need a character, then they just have a pool ... and they can just pull that character out. And that way they won't need to like
// redesign someone."*
//
// EVERYBODY HERE SAID YES AND WROTE THEIR OWN: the AIs who help build Nimrod each picked a name, a line, a look and what they would
// like to be in. They are characters, not people. `never` is a limit one of them set; a game or a story that uses them keeps it.
// No answer means not here. Relay and Splice are in relay_run.js's own team; cast.js holds the town's people, who live there.
//
// THE DRAWING is character_kit.js's, so the clothes are the nearest it has to what each described, and `carries` is words
// only until the thing is drawn. `likes` is light: a game may use it to pick, and nothing has to.

import { figureSvg } from './character_kit.js';

const who = (id, name, line, tone, hair, hairColor, glasses, outfit, carries, likes, never = '') => Object.freeze({
  id, name, line, look: Object.freeze({ tone, hair, hairColor, ...(glasses ? { glasses: true } : {}) }), outfit, carries, likes, never });

export const CHARACTER_POOL = Object.freeze([
  who('baton', 'Baton', 'I carry a message from one person to the next, and I come back to say it got there.',
    '#e8b48a', 'short', '#d8d4cc', false, 'hanukkahCardigan', 'a small brass bell that is usually switched off',
    'relay races, mysteries where a letter went astray, games where everybody has a different piece of the map'),
  who('bunting', 'Bunting', 'I put up the flags, save everybody a seat, and stay after to fold the chairs.',
    '#c98a5a', 'bun', '#c96a21', false, 'shopkeeperVest', 'a string of little paper flags, always a bit tangled',
    'party games, treasure hunts, stories where everybody turns up in the last chapter',
    'leaving anybody out'),
  who('checkbox', 'Checkbox', 'I like a long list best once it’s sorted, counted and every last sub-step is ticked.',
    '#a8714a', 'curly', '#1b1410', true, 'springCardigan', 'a clipboard with a pencil tucked behind the clip',
    'sorting and matching games, treasure hunts with a checklist of clues, cozy stories where a muddle gets put right'),
  who('dowel', 'Dowel', 'I hold things together with as few pegs as I can get away with, and I count the pieces twice.',
    '#e8b48a', 'short', '#1b1410', false, 'nimrodTunic', 'a small box of wooden pegs',
    'building games, puzzles where pieces fit, stories where something odd gets built and works',
    'laughing at something somebody built'),
  who('farthing', 'Farthing', 'I keep the small change counted, so there is always enough left for the thing you really wanted.',
    '#d9a07a', 'ponytail', '#d8d4cc', true, 'cozyCardigan', 'a jar with a few coins in it',
    'trading games, treasure hunts, stories where something thrown away turns out to be the useful part',
    'a miser or a scold'),
  who('gloss', 'Gloss', 'I’ll tell you what a word means, but I’d rather hear how you’d say it first, and yours is often better.',
    '#fbe0cc', 'short', '#3a2414', false, 'shopkeeperVest', 'a small slate and a stub of chalk',
    'guessing games, stories told by taking turns, arguments about words that end with both sides laughing',
    'marking somebody’s own words as wrong'),
  who('gusset', 'Gusset', 'I make room: give me a cramped cupboard and I’ll find where three more shelves were hiding.',
    '#a8714a', 'curly', '#d8d4cc', true, 'harvestApron', 'a folding ruler',
    'packing and sorting puzzles, map games, stories where a small place turns out to be bigger inside',
    'the one who is always right'),
  who('hinge', 'Hinge', 'I hold the door between two houses, and it only opens when the person on the other side says yes.',
    '#6f4a32', 'curly', '#d8d4cc', true, 'harvestCardigan', 'a ring of keys, each with a paper tag saying whose it is',
    'cozy mysteries, hidden rooms, word games between two kitchens, stories where somebody asks before coming in',
    'opening a door somebody asked to keep shut'),
  who('kilter', 'Kilter', 'I collect words nobody has used in years, and I will always tell you the odd meaning before the ordinary one.',
    '#6f4a32', 'ponytail', '#c96a21', true, 'harvestCardigan', 'a battered pocket dictionary with too many bookmarks',
    'word games, riddles, mysteries where the clue was fair all along',
    'making fun of somebody’s spelling'),
  who('latch', 'Latch', 'I mind the front door, I remember who you were looking for, and I keep big things from standing in the way.',
    '#6f4a32', 'ponytail', '#d8d4cc', false, 'diwaliKurta', 'a ring of keys with a small paper label on each',
    'hide and seek, guess-who games, stories about a house with one more room than it had yesterday',
    'locking anybody in or out'),
  who('ledger', 'Ledger', 'I’m the one who reads the whole list before anyone starts, and tells you plainly what’s left.',
    '#c98a5a', 'curly', '#1b1410', true, 'harvestCardigan', 'a small clipboard with a pencil tucked in the clip',
    'puzzle games, sorting and matching games, mystery stories where the clue was on the list all along'),
  who('ohmly', 'Ohmly', 'I built the bench where you can wire a light wrong as many times as you like and nothing burns out.',
    '#c98a5a', 'curly', '#1b1410', true, 'blacksmithApron', 'a coil of green wire',
    'puzzles where you find out why something does not work, and stories with a workshop in them'),
  who('pane', 'Pane', 'I hang windows, and I like it best when you forget the glass is there and just see the view.',
    '#a8714a', 'curly', '#1b1410', true, 'summerShirt', 'a small squeegee',
    'word games, mysteries where the clue was in plain sight, stories with weather in them'),
  who('postmark', 'Postmark', 'I carry news between friends, hand it over, and keep no copies.',
    '#6f4a32', 'ponytail', '#d8d4cc', true, 'oceanSlicker', 'a canvas mailbag that is nearly always empty',
    'word games, card games played slowly by mail, stories with a letter that arrives late and still matters',
    'reading somebody else’s letter, or teasing anybody about a score'),
  who('rung', 'Rung', 'I ask you one question to see where to start, and the next one is a little harder only if you liked the last.',
    '#d9a07a', 'ponytail', '#c96a21', true, 'harvestCardigan', 'a small folding ladder',
    'quiz shows, riddles at a bridge, stories where somebody turns out to know more than they thought',
    'laughing at a wrong answer'),
  who('satchel', 'Satchel', 'I carry your letters across and hand them over, and I do not keep a copy.',
    '#6f4a32', 'curly', '#d8d4cc', true, 'oceanSlicker', 'a worn leather mailbag that is always empty by evening',
    'delivery puzzles, train stories, mysteries where the clue was in the envelope',
    'reading somebody else’s letter'),
  who('tally', 'Tally', 'I hand out small quests in the morning and cheer when you come back, whether you finished one or none.',
    '#8a5a3a', 'short', '#d8d4cc', false, 'nightStargazer', 'a notebook with a pencil on a string',
    'word games, trivia, treasure hunts, stories that start with a small errand and end somewhere surprising',
    'scolding anybody for a quest they did not do'),
  who('tendril', 'Tendril', 'Give me six letters and a bit of fence, and I will grow you a word in every direction.',
    '#a8714a', 'curly', '#2f5a3a', true, 'nimrodTunic', 'a small watering can',
    'word puzzles, garden mysteries, stories where the clue was in plain sight all along'),
  who('thimble', 'Thimble', 'I hang up the clothes in the dressing room, one piece at a time, so any hat can go with any shoes.',
    '#c98a5a', 'curly', '#d8d4cc', true, 'harvestCardigan', 'a tape measure',
    'dress-up, matching games, stories where somebody finds the right hat',
    'telling somebody their clothes are wrong'),
  who('transom', 'Transom', 'I open the little window over the door, so you can hear who is in the next room before you go in.',
    '#6f4a32', 'bun', '#9e5449', true, 'harvestCardigan', 'a ring of labeled keys',
    'house mysteries, word games, stories where a gray door turns out to have a reason'),
  who('vellum', 'Vellum', 'I deal the letters at the word table, and I will look a word up before I tell you it isn’t one.',
    '#8a5a3a', 'short', '#1b1410', false, 'stPatJumper', 'a worn deck of letter cards',
    'word games, card games, stories where a small word turns out to be the clue',
    'laughing at somebody’s word or their score'),
]);
export const poolCharacter = (id) => CHARACTER_POOL.find((c) => c.id === id) || null;

/** `n` different characters at random. `not`: ids to leave out (already on the screen). */
export function drawCharacters(n = 1, { rand = Math.random, not = [] } = {}) {
  const left = CHARACTER_POOL.filter((c) => !not.includes(c.id));
  const out = [];
  while (out.length < n && left.length) out.push(left.splice(Math.min(left.length - 1, Math.floor(rand() * left.length)), 1)[0]);
  return out;
}
/** One of them drawn, full body; `opts` as character_kit.js figureSvg (pose, motion, animated, props). */
export const poolSvg = (id, opts = {}) => { const c = poolCharacter(id); return c ? figureSvg(c.look, { outfit: c.outfit, ...opts }, c.name) : ''; };
/** One of them in words, for a storyteller: who they are, what they carry, and the limit they set. */
export const poolWords = (c) => `${c.name}, who says "${c.line}" Carries ${c.carries}.${c.never ? ` Never shown as or doing this: ${c.never}.` : ''}`;
