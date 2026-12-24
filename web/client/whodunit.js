// whodunit.js — THE RULES OF "WHO TOOK THE PIE?": who is in the line-up, what the clues say, and who is left. Pure, no DOM.
//
// A case is a small silly crime, a few drawn faces, and clues about how the one who did it LOOKS. A clue is one trait, true of
// that person and not of somebody else still possible, so each clue rules at least one face out and the last leaves one. At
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
//   easy    three faces, two clues that say what somebody HAS. The first rules one out, the second leaves one.
//   medium  four faces, three clues.
//   hard    six faces, four clues, and a clue may say what somebody does NOT have, which is harder to look for.
//   expert  four faces who each say something, and one of them is fibbing. More than four is a page of reading.
// `cross`: whether the faces a clue rules out are crossed out for you, unless the setting says otherwise. At hard, working
// that out is the game.
export const LEVELS = Object.freeze({
  easy: Object.freeze({ label: 'Easy', faces: 3, clues: 2, nots: false, cross: true }),
  medium: Object.freeze({ label: 'Medium', faces: 4, clues: 3, nots: false, cross: true }),
  hard: Object.freeze({ label: 'Hard', faces: 6, clues: 4, nots: true, cross: false }),
  expert: Object.freeze({ label: 'Expert', faces: 4, clues: 0, nots: true, cross: false, fib: true }),
});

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
].map((c) => Object.freeze(c)));

const SAW = Object.freeze(['The mail carrier', 'The baker', 'A neighbor', 'The bus driver', 'The cat', 'The night guard', 'The parrot next door']);
/** Where somebody wrongly accused really was: "Gus was watering the cactus." */
export const ALIBIS = Object.freeze(['watering the cactus', 'stuck in an elevator', 'at tap class', 'asleep in the bath', 'teaching a dog to sit',
  'winning at checkers', 'looking for lost keys', 'on the phone all day', 'counting ducks', 'untangling the lights']);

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

/** Clues that lead to `who`, each ruling out as few as it can, or null when they do not come to `want` of them. */
function cluesTo(people, who, { want, nots, colors, rand }) {
  let left = people;
  const out = [];
  while (left.length > 1) {
    const useful = allClues({ nots, colors }).filter((c) => fits(who.look, c) && !out.some((o) => o.trait === c.trait))
      .map((c) => ({ c, left: left.filter((p) => fits(p.look, c)) })).filter((x) => x.left.length < left.length);
    if (!useful.length || out.length >= want) return null;
    const most = Math.max(...useful.map((x) => x.left.length));
    const next = pick(useful.filter((x) => x.left.length === most), rand);
    out.push(next.c);
    left = next.left;
  }
  return out.length === want ? out : null;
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
 * `shown` is how many clues are up, and `out` the names wrongly accused so far. `avoid`: the ids of cases just played.
 */
export function makeCase({ level = 'easy', rand = Math.random, avoid = [], colors = true } = {}) {
  const at = LEVELS[level] ? level : 'easy';
  const L = LEVELS[at];
  const story = pick(CASES.filter((c) => !avoid.includes(c.id)), rand) || CASES[0];
  for (let i = 0; i < TRIES; i++) {
    const alibis = shuffle([...ALIBIS], rand);
    const people = shuffle([...NAMES], rand).slice(0, L.faces).map((name, k) => ({ name, look: makeLook(rand), alibi: alibis[k] }));
    const who = pick(people, rand);
    const done = (clues) => ({ ...story, level: at, fib: !!L.fib, people, who: who.name, clues, shown: L.fib ? 0 : 1, out: [] });
    if (L.fib) { if (sayings(people, who, { colors, rand })) return done([]); continue; }
    const found = cluesTo(people, who, { want: L.clues, nots: L.nots, colors, rand });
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
  banana: `<path d="M22 22Q20 78 78 84Q88 82 84 74Q48 64 34 20Q28 12 22 22Z" fill="#f5d33c" ${S}/><path d="M34 50Q44 40 40 34" fill="none" ${S}/>`,
});
export const pictureOf = (id) => `<svg viewBox="0 0 100 100" aria-hidden="true" data-thing="${PICTURES[id] ? id : ''}">${PICTURES[id] || ''}</svg>`;
