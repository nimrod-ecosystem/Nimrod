// whodunit.js — THE RULES OF "WHO TOOK THE PIE?": who is in the line-up, what the clues say, and who is left. Pure, no DOM.
//
// A case is a small silly crime, a few drawn faces, and clues about how the one who did it LOOKS. A clue is one trait, true of
// that person. It rules out one face, or two, or now and then nobody, and all of them together leave exactly one. At
// the hardest level the faces speak instead, and only the one who did it is fibbing.
//
// THE FACES are avatar.js records, made here from a short list of parts that can be told apart at a small size. What a clue is
// about: glasses, hats, beards, flowers, bows, hair and shirts. SKIN AND FACE SHAPE ARE LEFT OUT: accusing somebody by those
// is not a game to make. There is no setting for it, for the same reason. Nobody is "he" or "she": a drawing does not say.
//
// THE NAMES ARE MADE UP, and none is a character of the site's (character_pool.js, cast.js): those have personalities, and
// being caught with the pie would be put on them.

import { HAIR_COLORS, SKIN, FACES, EYES, BROWS } from './avatar.js';
import { shuffle } from './rng.js';

// Short, and unlike each other in sound, so a heard one is hard to mistake for another.
export const NAMES = Object.freeze(['Flo', 'Gus', 'Pip', 'Dot', 'Hank', 'Mabel', 'Otis', 'Ruby', 'Walt', 'Zelda', 'Basil', 'Tilda', 'Ned', 'Clive']);

// Hair and shirt colors that stay apart from each other when a face is small. Brown is left out beside black, and pink
// beside red. No white or blue hair: short, it is drawn as a smooth cap of color and reads as a hat (the avatar's side sweep
// does too, in any color, so it is left out).
const HAIR = Object.freeze([['black', 'black'], ['ginger', 'red'], ['blonde', 'blonde'], ['grey', 'gray']]);
const SHIRTS = Object.freeze([['red', 'red'], ['green', 'green'], ['blue', 'blue'], ['purple', 'purple'], ['white', 'white']]);
const STYLES = Object.freeze({ short: ['short'], long: ['long', 'wavy'], curly: ['curly'], bald: ['none'] });
const HATS = Object.freeze(['beanie', 'cap']);

/** Each trait: how a clue says it, how it says the opposite, and who has it. `color` ones can be turned off. */
export const TRAITS = Object.freeze([
  { id: 'glasses', yes: 'with glasses', no: 'without glasses', has: (l) => l.glasses !== 'none' },
  { id: 'hat', yes: 'wearing a hat', no: 'not wearing a hat', has: (l) => HATS.includes(l.extra) },
  { id: 'beard', yes: 'with a beard', no: 'without a beard', has: (l) => l.facial === 'beard' },
  { id: 'flower', yes: 'with a flower in their hair', no: 'without a flower', has: (l) => l.extra === 'flower' },
  { id: 'bow', yes: 'with a bow in their hair', no: 'without a bow', has: (l) => l.extra === 'bow' },
  { id: 'long', yes: 'with long hair', no: 'without long hair', has: (l) => STYLES.long.includes(l.hair) },
  { id: 'curly', yes: 'with curly hair', no: 'without curly hair', has: (l) => STYLES.curly.includes(l.hair) },
  { id: 'bald', yes: 'with no hair', no: 'who has hair', has: (l) => l.hair === 'none' },
  ...HAIR.map(([id, name]) => ({ id: `hair-${id}`, color: true, yes: `with ${name} hair`, no: `without ${name} hair`,
    has: (l) => l.hair !== 'none' && l.hairColor === id })),
  ...SHIRTS.map(([id, name]) => ({ id: `shirt-${id}`, color: true, yes: `in a ${name} shirt`, no: `not in a ${name} shirt`, has: (l) => l.top === id })),
].map((t) => Object.freeze(t)));
const TRAIT = new Map(TRAITS.map((t) => [t.id, t]));

/** Does this look fit this clue? A clue is `{ trait, yes }`. */
export const fits = (look, clue) => TRAIT.get(clue.trait).has(look) === clue.yes;
export const clueWords = (clue) => TRAIT.get(clue.trait)[clue.yes ? 'yes' : 'no'];

// THE LEVELS, ARGUED. `faces` is what is looked at and `clues` what is held in mind; both grow a little at a time.
//   easy    three faces, two or three clues that say what somebody HAS.
//   medium  four faces, two to four clues.
//   hard    six faces, up to four clues, and a clue may say what somebody does NOT have, which is harder to look for.
//   expert  four faces who each say something, and one of them is fibbing. More than four is a page of reading.
// `clues` is the most there can be. Four, because on a phone a fifth pushes the faces off the bottom.
// Nobody is crossed out for you at any of them (modules/whodunit.js `crossOut` argues it).
export const LEVELS = Object.freeze({
  easy: Object.freeze({ label: 'Easy', faces: 3, clues: 3, nots: false }),
  medium: Object.freeze({ label: 'Medium', faces: 4, clues: 4, nots: false }),
  hard: Object.freeze({ label: 'Hard', faces: 6, clues: 4, nots: true }),
  expert: Object.freeze({ label: 'Expert', faces: 4, clues: 0, nots: true, fib: true }),
});

// THE TELLING, for whoever adds one: something silly and harmless, and a reason that made perfect sense at the time, in the
// words of the one who did it. Nobody is hurt or made fun of. `pic` is the drawing, when it is not the case's own.
export const CASES = Object.freeze([
  { id: 'pie', crime: 'Somebody ate the last slice of pie.', why: 'It was on the windowsill. It was looking at me.' },
  { id: 'cookies', crime: 'Somebody emptied the cookie jar.', why: 'I only had one. Then I only had one more.' },
  { id: 'sock', crime: 'Somebody took one sock from every pair.', why: 'I am making a very long snake.' },
  { id: 'cake', crime: 'Somebody took a bite out of the birthday cake.', why: 'I was checking that it was cake.' },
  { id: 'umbrella', crime: 'Somebody borrowed the umbrella and kept it.', why: 'It stopped raining, so I stopped thinking about it.' },
  { id: 'duck', crime: 'Somebody put a rubber duck in the town fountain.', why: 'It looked like it needed a day out.' },
  { id: 'clock', crime: 'Somebody set every clock in town to lunchtime.', why: 'I was hungry.' },
  { id: 'teapot', crime: 'Somebody filled the teapot with lemonade.', why: 'It was too hot for tea.' },
  { id: 'cheese', crime: 'Somebody nibbled the prize cheese.', why: 'I let everybody blame the mouse. I am sorry, mouse.' },
  { id: 'gnome', crime: 'Somebody painted the garden gnome purple.', why: 'I asked the gnome first. It did not say no.' },
  { id: 'balloon', crime: 'Somebody let go of all the balloons.', why: 'They wanted to see the roof.' },
  { id: 'banana', crime: 'Somebody took a bite of every banana in the shop.', why: 'I was looking for the best one.' },
  { id: 'pie-face', pic: 'pie', crime: 'Somebody drew a smile on every pie.', why: 'They looked sad before.' },
  { id: 'pie-hat', pic: 'pie', crime: 'Somebody swapped the pie for a hat.', why: 'I was hungry, and I had a spare hat.' },
  { id: 'pie-crust', pic: 'pie', crime: 'Somebody ate the pie and left the crust.', why: 'I was saving you the best part.' },
  { id: 'cookie-bites', pic: 'cookies', crime: 'Somebody took one small bite of each cookie.', why: 'I was making sure they all matched.' },
  { id: 'cookie-note', pic: 'cookies', crime: 'Somebody left a thank-you note in the empty cookie jar.', why: 'It would have been rude not to.' },
  { id: 'cookie-chips', pic: 'cookies', crime: 'Somebody picked out all the chocolate chips.', why: 'They were in the way of the cookie.' },
  { id: 'sock-eyes', pic: 'sock', crime: 'Somebody glued googly eyes on all the socks.', why: 'Now they can find each other.' },
  { id: 'sock-tree', pic: 'sock', crime: 'Somebody hung forty socks in the big tree.', why: 'I was told to hang them out. I went all out.' },
  { id: 'sock-statue', pic: 'sock', crime: 'Somebody put socks on the town statue.', why: 'It had cold feet. I checked.' },
  { id: 'cake-candles', pic: 'cake', crime: 'Somebody blew out the candles before the song.', why: 'It looked like a fire to me.' },
  { id: 'cake-sponge', pic: 'cake', crime: 'Somebody put frosting on a sponge from the sink.', why: 'The recipe said to start with a sponge.' },
  { id: 'cake-name', pic: 'cake', crime: 'Somebody ate the name off the birthday cake.', why: 'It did not say whose cake it was. Not after that.' },
  { id: 'umbrella-library', pic: 'umbrella', crime: 'Somebody opened forty umbrellas in the library.', why: 'I heard there was a flood of new books.' },
  { id: 'umbrella-garden', pic: 'umbrella', crime: 'Somebody planted an umbrella in the flower bed.', why: 'I was hoping for a bigger one by spring.' },
  { id: 'duck-theater', pic: 'duck', crime: 'Somebody gave a duck the best seat in the theater.', why: 'It had a ticket. I did not ask where it got one.' },
  { id: 'duck-race', pic: 'duck', crime: 'Somebody entered a rubber duck in the swimming race.', why: 'It came third. I am very proud.' },
  { id: 'duck-card', pic: 'duck', crime: 'Somebody got a library card for a duck.', why: 'It only wanted to look at the bills.' },
  { id: 'clock-cuckoo', pic: 'clock', crime: 'Somebody taught the cuckoo clock to say “later.”', why: 'It was early, and I was in bed.' },
  { id: 'clock-freezer', pic: 'clock', crime: 'Somebody hid all the clocks in the freezer.', why: 'I wanted to freeze time.' },
  { id: 'teapot-sweater', pic: 'teapot', crime: 'Somebody knitted a sweater for the teapot.', why: 'It was shivering. That may have been the table.' },
  { id: 'teapot-fern', pic: 'teapot', crime: 'Somebody planted a fern in the good teapot.', why: 'It was already a pot.' },
  { id: 'teapot-meeting', pic: 'teapot', crime: 'Somebody put the teapot in charge of the meeting.', why: 'It was the only one letting off steam quietly.' },
  { id: 'cheese-holes', pic: 'cheese', crime: 'Somebody cut the holes out of the cheese.', why: 'I am saving the holes for later.' },
  { id: 'cheese-wheel', pic: 'cheese', crime: 'Somebody rolled a wheel of cheese down Main Street.', why: 'They told me it was a wheel. I believed them.' },
  { id: 'cheese-menu', pic: 'cheese', crime: 'Somebody wrote a cheese menu for the mouse.', why: 'It was getting tired of the usual.' },
  { id: 'gnome-inch', pic: 'gnome', crime: 'Somebody moves the garden gnome one inch every night.', why: 'It wants to see the pond. We are nearly there.' },
  { id: 'gnome-ticket', pic: 'gnome', crime: 'Somebody gave the garden gnome a parking ticket.', why: 'It has been parked there for eleven years.' },
  { id: 'gnome-garden', pic: 'gnome', crime: 'Somebody gave the garden gnome its own tiny gnome.', why: 'Everybody needs a hobby.' },
  { id: 'balloon-mayor', pic: 'balloon', crime: 'Somebody tied balloons to the mayor’s chair.', why: 'I promised the meeting would be uplifting.' },
  { id: 'balloon-elevator', pic: 'balloon', crime: 'Somebody filled the elevator with balloons.', why: 'The sign said it holds ten. It did not say ten what.' },
  { id: 'balloon-quiet', pic: 'balloon', crime: 'Somebody popped a balloon in the quiet room.', why: 'I was letting the quiet out.' },
  { id: 'banana-phone', pic: 'banana', crime: 'Somebody swapped the office phone for a banana.', why: 'It gets better reception.' },
  { id: 'banana-apple', pic: 'banana', crime: 'Somebody wrote “apple” on all the bananas.', why: 'We were out of apples. Nobody had to know.' },
  { id: 'banana-sun', pic: 'banana', crime: 'Somebody put sunscreen on all the bananas.', why: 'They kept peeling.' },
  { id: 'hat-sign', pic: 'hat', crime: 'Somebody put a hat on the stop sign.', why: 'It has been standing out there all winter.' },
  { id: 'hat-lunch', pic: 'hat', crime: 'Somebody hid a sandwich under every hat in the shop.', why: 'I like to plan ahead.' },
  { id: 'fish-castle', pic: 'fish', crime: 'Somebody built the goldfish a bigger castle.', why: 'The old one had no guest room.' },
  { id: 'fish-lessons', pic: 'fish', crime: 'Somebody signed the goldfish up for swimming lessons.', why: 'It keeps going around in circles.' },
  { id: 'book-ending', pic: 'book', crime: 'Somebody told everybody how the mystery book ends.', why: 'It was the butler. Oh no. I did it again.' },
  { id: 'book-smell', pic: 'book', crime: 'Somebody sorted the library books by smell.', why: 'You can find the old ones with your eyes shut.' },
  { id: 'spoon-bent', pic: 'spoon', crime: 'Somebody bent every spoon in the cafe.', why: 'I tried it with my mind. Then I used my hands.' },
  { id: 'spoon-lawn', pic: 'spoon', crime: 'Somebody dug up the lawn with the good spoon.', why: 'I heard there was a fork in the road. I wanted the set.' },
  { id: 'bell-run', pic: 'bell', crime: 'Somebody rang the doorbell and ran away.', why: 'I was delivering a surprise. That was the surprise.' },
  { id: 'bell-band', pic: 'bell', crime: 'Somebody put a bell on the cat, and one on the dog.', why: 'We are starting a band.' },
  { id: 'mail-potato', pic: 'envelope', crime: 'Somebody mailed a potato to the mayor.', why: 'It had the right number of stamps.' },
  { id: 'mail-beach', pic: 'envelope', crime: 'Somebody tried to mail themselves to the beach.', why: 'It was cheaper than the train.' },
  { id: 'snowman-inside', pic: 'snowman', crime: 'Somebody brought the snowman indoors.', why: 'It looked cold.' },
  { id: 'snowman-nose', pic: 'snowman', crime: 'Somebody ate the snowman’s nose.', why: 'I did not know whose carrot it was.' },
  { id: 'pumpkin-mayor', pic: 'pumpkin', crime: 'Somebody carved the mayor’s face on a pumpkin.', why: 'I can only carve two faces, and the other one is a potato.' },
  { id: 'pumpkin-bowling', pic: 'pumpkin', crime: 'Somebody took a pumpkin bowling.', why: 'It was a strike. I would do it again.' },
  { id: 'chair-wall', pic: 'chair', crime: 'Somebody turned all the chairs to face the wall.', why: 'It is a very good wall.' },
  { id: 'chair-legs', pic: 'chair', crime: 'Somebody sawed the legs off the best chair.', why: 'It wobbled. I kept going. Now it is a cushion.' },
  { id: 'sandwich-middle', pic: 'sandwich', crime: 'Somebody took the middle out of every sandwich.', why: 'I left the bread. That is the part that takes hours.' },
  { id: 'sandwich-lost', pic: 'sandwich', crime: 'Somebody ate the sandwich in the lost and found.', why: 'I lost it. Then I found it.' },
  { id: 'paint-door', pic: 'paint', crime: 'Somebody painted a door on the brick wall.', why: 'I was tired of walking the long way around.' },
  { id: 'paint-wet', pic: 'paint', crime: 'Somebody touched the wet paint.', why: 'The sign said it was wet. I had to be sure.' },
  { id: 'lamp-town', pic: 'lamp', crime: 'Somebody left every light in town on.', why: 'I was looking for the switch.' },
  { id: 'lamp-party', pic: 'lamp', crime: 'Somebody wore the lampshade to the party.', why: 'They said it was a light lunch.' },
].map((c) => Object.freeze(c)));

const SAW = Object.freeze(['The mail carrier', 'The baker', 'A neighbor', 'The bus driver', 'The cat', 'The night guard', 'The parrot next door',
  'A pigeon', 'The librarian', 'Somebody’s grandma', 'The ice cream truck driver', 'A very small dog', 'The whole choir']);
/** Where somebody wrongly accused really was: "Gus was watering the cactus." */
export const ALIBIS = Object.freeze(['watering the cactus', 'stuck in an elevator', 'at tap class', 'asleep in the bath', 'teaching a dog to sit',
  'winning at checkers', 'looking for lost keys', 'on the phone all day', 'counting ducks', 'untangling the lights',
  'arguing with a goose', 'stuck in a sweater', 'learning the tuba', 'waiting for toast', 'naming the clouds', 'folding one very large map']);

const pick = (list, rand) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];

/** One random look, from parts that show at a small size. */
export function makeLook(rand) {
  const style = pick(['short', 'short', 'long', 'long', 'curly', 'bald'], rand);
  // Half the faces have nothing on their head, so a hat says something. A clue has to be something you can SEE: a hat hides
  // short hair, or that there is none, so it goes with long or curly hair; and a beard shows a hair color, so not on a bald one.
  const extra = style === 'bald' || rand() < 0.5 ? 'none' : pick(style === 'short' ? ['flower', 'bow'] : [...HATS, 'flower', 'bow'], rand);
  return {
    face: pick(FACES, rand).id, skin: pick(SKIN, rand).id, eyes: pick(EYES.filter((e) => e.id !== 'happy'), rand).id,
    brows: pick(BROWS.filter((b) => b.id !== 'none'), rand).id, mouth: pick(['small', 'flat', 'smirk'], rand),
    hair: pick(STYLES[style], rand), hairColor: pick(HAIR, rand)[0], extra,
    glasses: rand() < 0.45 ? pick(['round', 'square', 'big'], rand) : 'none', facial: style !== 'bald' && rand() < 0.35 ? 'beard' : 'none',
    top: pick(SHIRTS, rand)[0], bg: pick(['sky', 'mint', 'peach', 'lilac', 'sand'], rand),
  };
}

const allClues = ({ nots, colors }) => TRAITS.filter((t) => colors || !t.color)
  .flatMap((t) => (nots ? [{ trait: t.id, yes: true }, { trait: t.id, yes: false }] : [{ trait: t.id, yes: true }]));

// HOW MANY A CLUE RULES OUT. Mike, 2026-12-25: "it seems like one clue always eliminates one person... make it a little less
// predictable." So the number is drawn, with these weights, from what the line-up allows. One is still the usual, so there is
// something to do with most clues; nobody is rare, once in a case and not first, because a second one stops being a joke.
const RULES_OUT = Object.freeze({ 0: 2, 1: 5, 2: 4, 3: 1 });
// How often a case that is already down to one has a spare clue left. Without any, "no more clues" would say it is solved, and
// with one each time, a clue left would.
const SPARE = 0.4;

// `all`: how many would solve it. A first clue that does that is halved, or Easy, with two to rule out, is mostly over at once.
const pickSize = (sizes, rand, all) => {
  const w = (s) => RULES_OUT[s] / (s === all ? 2 : 1);
  let at = rand() * sizes.reduce((n, s) => n + w(s), 0);
  return sizes.find((s) => (at -= w(s)) < 0) ?? sizes[sizes.length - 1];
};

/** Clues that lead to `who`, at least two and at most `most`, or null when these faces do not come to that. */
function cluesTo(people, who, { most, nots, colors, rand }) {
  let left = people;
  let idle = false;
  const out = [];
  while (left.length > 1 && out.length < most) {
    const useful = allClues({ nots, colors }).filter((c) => fits(who.look, c) && !out.some((o) => o.trait === c.trait))
      .map((c) => { const l = left.filter((p) => fits(p.look, c)); return { c, left: l, gone: left.length - l.length }; })
      // One that rules out nobody says what they HAVE. "Without a bow", when there is no bow to be seen, is only odd.
      .filter((x) => x.gone in RULES_OUT && (x.gone || (x.c.yes && out.length && !idle)));
    if (!useful.length) return null;
    const size = pickSize([...new Set(useful.map((x) => x.gone))].sort(), rand, out.length ? 0 : left.length - 1);
    const next = pick(useful.filter((x) => x.gone === size), rand);
    if (!size) idle = true;
    out.push(next.c);
    left = next.left;
  }
  if (left.length > 1) return null;
  if (out.length < 2 || (out.length < most && !idle && rand() < SPARE)) {
    const more = allClues({ nots: false, colors }).filter((c) => fits(who.look, c) && !out.some((o) => o.trait === c.trait));
    if (more.length) out.push(pick(more, rand));
  }
  return out.length < 2 ? null : out;
}

/** Who could have done it, when each says one thing and only the one who did it is fibbing? */
export const couldBeFibbing = (people) => people.filter((x) => people.every((p) => fits(x.look, p.says) === (p !== x)));

function sayings(people, who, { colors, rand }) {
  const all = allClues({ nots: true, colors });
  const used = new Set();
  for (const p of people) {
    const c = pick(all.filter((x) => fits(who.look, x) === (p !== who) && !used.has(x.trait)), rand);
    if (!c) return false;
    used.add(c.trait);
    p.says = c;
  }
  return couldBeFibbing(people).length === 1;
}

// Most line-ups work within a few tries (the suite makes many cases). The limit only stops a bad `rand` going round for ever.
const TRIES = 2000;

/**
 * A new case: `{ id, crime, why, level, fib, people: [{ name, look, alibi, says? }], who, clues: [{ trait, yes, text }], shown, out }`.
 * `shown` is how many clues are up, and `out` the names wrongly accused so far, `marks` the ones the player crossed out. `avoid`: the ids of cases just played.
 */
export function makeCase({ level = 'easy', rand = Math.random, avoid = [], colors = true } = {}) {
  const at = LEVELS[level] ? level : 'easy';
  const L = LEVELS[at];
  const story = pick(CASES.filter((c) => !avoid.includes(c.id)), rand) || CASES[0];
  for (let i = 0; i < TRIES; i++) {
    const alibis = shuffle([...ALIBIS], rand);
    const people = shuffle([...NAMES], rand).slice(0, L.faces).map((name, k) => ({ name, look: makeLook(rand), alibi: alibis[k] }));
    const who = pick(people, rand);
    const done = (clues) => ({ ...story, level: at, fib: !!L.fib, people, who: who.name, clues, shown: L.fib ? 0 : 1, out: [], marks: [] });
    if (L.fib) { if (sayings(people, who, { colors, rand })) return done([]); continue; }
    const found = cluesTo(people, who, { most: L.clues, nots: L.nots, colors, rand });
    if (!found) continue;
    const saw = shuffle([...SAW], rand);
    return done(found.map((c, k) => ({ ...c, text: `${saw[k]} saw somebody ${clueWords(c)}.` })));
  }
  return null;
}

export const personOf = (c, name) => c.people.find((p) => p.name === name) || null;
export const moreClues = (c) => c.shown < c.clues.length;
/** The names the clues that are up have ruled out (`cross`), and the ones wrongly accused. */
export const ruledOut = (c, { cross = true } = {}) => c.people.filter((p) => c.out.includes(p.name)
  || (cross && !c.fib && c.clues.slice(0, c.shown).some((k) => !fits(p.look, k)))).map((p) => p.name);

/** What somebody looks like, in words: for a screen reader, and for being said aloud. */
export function describeLook(look) {
  const hair = HAIR.find(([id]) => id === look.hairColor)?.[1] || HAIR_COLORS.find((h) => h.id === look.hairColor)?.name || '';
  const style = look.hair === 'none' ? 'no hair' : `${STYLES.long.includes(look.hair) ? 'long' : STYLES.curly.includes(look.hair) ? 'curly' : 'short'} ${hair} hair`;
  return [style, look.glasses !== 'none' && 'glasses', look.facial === 'beard' && 'a beard', HATS.includes(look.extra) && 'a hat',
    look.extra === 'flower' && 'a flower', look.extra === 'bow' && 'a bow', `a ${SHIRTS.find(([id]) => id === look.top)?.[1] || ''} shirt`]
    .filter(Boolean).join(', ');
}

// THE THING IN EACH CASE, drawn flat like the faces, in a 100 by 100 box. The colors are the things' own (a pie is brown in
// any theme); the outline is currentColor, so it shows on a dark theme too.
const S = 'stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"';
const PICTURES = Object.freeze({
  pie: `<path d="M12 62L86 40Q92 58 84 74Z" fill="#e0a458" ${S}/><path d="M12 62L84 74L82 84L14 70Z" fill="#a4343a" ${S}/><path d="M40 34q-5-7 0-13M56 30q-5-7 0-13" fill="none" ${S}/>`,
  cookies: `<path d="M26 34H74V80Q74 90 64 90H36Q26 90 26 80Z" fill="#bfe0ee" ${S}/><rect x="22" y="20" width="56" height="14" rx="5" fill="#c1583a" ${S}/><circle cx="58" cy="76" r="11" fill="#d29a5a" ${S}/><circle cx="55" cy="74" r="2"/><circle cx="62" cy="78" r="2"/>`,
  sock: `<path d="M36 12H64V52L82 70Q90 84 74 88Q62 90 50 78L38 64Q36 60 36 54Z" fill="#5a8fd0" ${S}/><path d="M36 24H64M36 36H64" ${S}/>`,
  cake: `<path d="M14 50H66Q64 58 70 62Q64 68 72 72Q68 80 74 86H14Z" fill="#f2b8c6" ${S}/><path d="M14 66H70" ${S}/><path d="M34 50V32" ${S}/><path d="M34 30Q28 22 34 14Q40 22 34 30Z" fill="#f0b429" ${S}/>`,
  umbrella: `<path d="M10 52Q14 14 50 14Q86 14 90 52Q80 44 70 52Q60 44 50 52Q40 44 30 52Q20 44 10 52Z" fill="#c1443c" ${S}/><path d="M50 52V80Q50 90 60 88Q66 86 66 80" fill="none" ${S}/>`,
  duck: `<path d="M16 58Q24 90 56 88Q86 86 84 58Q70 66 58 56Q66 48 64 36Q60 18 42 20Q26 24 28 42Q30 52 34 56Q24 62 16 58Z" fill="#f5c52e" ${S}/><path d="M28 38L12 44L28 48Z" fill="#e07b28" ${S}/><circle cx="42" cy="34" r="3"/>`,
  clock: `<circle cx="50" cy="52" r="36" fill="#f6efdc" ${S}/><path d="M50 52V26M50 52L54 32" ${S}/><path d="M50 18V22M50 82V86M16 52H20M80 52H84" ${S}/>`,
  teapot: `<path d="M72 58Q84 54 92 38" fill="none" ${S}/><path d="M24 54Q6 52 10 66Q14 76 26 72" fill="none" ${S}/><path d="M28 44H68Q80 70 62 84H34Q16 70 28 44Z" fill="#6bb3a0" ${S}/><path d="M34 44Q48 28 62 44Z" fill="#6bb3a0" ${S}/><circle cx="48" cy="32" r="5" fill="#f0d24a" ${S}/>`,
  cheese: `<path d="M10 58L70 26Q88 36 90 58Z" fill="#f7d560" ${S}/><path d="M10 58H90V82H10Z" fill="#f0bd3a" ${S}/><circle cx="32" cy="70" r="6" fill="#c98f1e"/><circle cx="60" cy="72" r="5" fill="#c98f1e"/><circle cx="62" cy="46" r="5" fill="#c98f1e"/>`,
  gnome: `<path d="M36 66L28 92H72L64 66" fill="#8a55c4" ${S}/><circle cx="50" cy="48" r="13" fill="#f0c6a2" ${S}/><path d="M34 52Q50 92 66 52Q50 66 34 52Z" fill="#fff" ${S}/><path d="M50 6L70 44H30Z" fill="#8a55c4" ${S}/>`,
  balloon: `<path d="M34 50Q36 74 50 92M66 46Q60 74 50 92" fill="none" ${S}/><ellipse cx="34" cy="32" rx="19" ry="22" fill="#d9534a" ${S}/><ellipse cx="66" cy="28" rx="19" ry="22" fill="#4f86d6" ${S}/>`,
  hat: `<path d="M28 62V28Q50 18 72 28V62Z" fill="#4a5568" ${S}/><path d="M28 52H72V62H28Z" fill="#c1443c" ${S}/><path d="M10 62H90Q90 74 50 74Q10 74 10 62Z" fill="#4a5568" ${S}/>`,
  fish: `<path d="M70 50L92 30V70Z" fill="#f08a2c" ${S}/><path d="M10 50Q40 14 74 50Q40 86 10 50Z" fill="#f5a03c" ${S}/><path d="M44 34Q54 50 44 66" fill="none" ${S}/><circle cx="28" cy="46" r="3"/>`,
  book: `<path d="M50 28Q32 16 10 22V78Q32 72 50 84Q68 72 90 78V22Q68 16 50 28Z" fill="#f6efdc" ${S}/><path d="M50 28V84M20 36Q32 34 40 39M20 50Q32 48 40 53M80 36Q68 34 60 39M80 50Q68 48 60 53" fill="none" ${S}/>`,
  spoon: `<path d="M46 50L20 84Q14 92 22 90L54 56Z" fill="#c9d1d9" ${S}/><ellipse cx="66" cy="34" rx="16" ry="22" transform="rotate(42 66 34)" fill="#c9d1d9" ${S}/>`,
  bell: `<circle cx="50" cy="80" r="8" fill="#c98f1e" ${S}/><path d="M50 14Q76 16 76 50Q76 64 86 74H14Q24 64 24 50Q24 16 50 14Z" fill="#f0c53a" ${S}/>`,
  envelope: `<path d="M10 26H90V78H10Z" fill="#f6efdc" ${S}/><path d="M10 26L50 56L90 26" fill="none" ${S}/><path d="M70 60H82V72H70Z" fill="#c1443c" ${S}/>`,
  snowman: `<circle cx="50" cy="68" r="23" fill="#fff" ${S}/><circle cx="50" cy="34" r="16" fill="#fff" ${S}/><path d="M50 34L68 39L50 41Z" fill="#f08a2c" ${S}/><path d="M36 20H64M42 20V6H58V20" fill="#4a5568" ${S}/><circle cx="44" cy="30" r="2.5"/><circle cx="55" cy="29" r="2.5"/><circle cx="50" cy="62" r="2.5"/><circle cx="50" cy="74" r="2.5"/>`,
  pumpkin: `<path d="M48 30Q46 16 56 12" fill="none" ${S}/><path d="M50 30Q86 18 90 54Q90 88 50 86Q10 88 10 54Q14 18 50 30Z" fill="#ee8a2e" ${S}/><path d="M50 30Q34 56 50 86Q66 56 50 30Z" fill="#f5a03c" ${S}/>`,
  chair: `<path d="M30 12H70V54H30Z" fill="#b9783f" ${S}/><path d="M22 54H78V64H22Z" fill="#d29a5a" ${S}/><path d="M28 64V90M72 64V90" ${S}/>`,
  sandwich: `<path d="M12 66H88V80H12Z" fill="#e0b070" ${S}/><path d="M10 58Q20 70 30 58Q40 70 50 58Q60 70 70 58Q80 70 90 58V50H10Z" fill="#7bb661" ${S}/><path d="M14 44H86V52H14Z" fill="#f7d560" ${S}/><path d="M12 44Q14 20 50 20Q86 20 88 44Z" fill="#e0b070" ${S}/>`,
  paint: `<path d="M20 34Q50 0 80 34" fill="none" ${S}/><path d="M18 34H82L76 88H24Z" fill="#c9d1d9" ${S}/><path d="M18 34H82L80 50Q72 46 70 58Q66 66 62 54Q50 46 44 60Q38 72 34 52Q26 46 20 50Z" fill="#4f86d6" ${S}/>`,
  lamp: `<path d="M50 52V82" ${S}/><path d="M32 82H68V90H32Z" fill="#b9783f" ${S}/><path d="M34 14H66L82 54H18Z" fill="#f7d560" ${S}/>`,
  banana: `<path d="M22 22Q20 78 78 84Q88 82 84 74Q48 64 34 20Q28 12 22 22Z" fill="#f5d33c" ${S}/><path d="M34 50Q44 40 40 34" fill="none" ${S}/>`,
});
export const pictureOf = (id) => `<svg viewBox="0 0 100 100" aria-hidden="true" data-thing="${PICTURES[id] ? id : ''}">${PICTURES[id] || ''}</svg>`;
