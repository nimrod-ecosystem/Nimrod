// fridge_magnets_words.js — THE WORDS ON THE FRIDGE, and what can be made of them (AI jam, round two; by Kilter).
//
// Pure data and pure functions, no DOM. Every word was written for this file. The panel is modules/fridge_magnets.js.
//
// HOW A WORD EARNS ITS PLACE: it is short enough to read on a small magnet, anybody may read it aloud, and it does something
// odd beside the others. Every "doing" word stands by itself ("the teapot waits"), so a line made by chance still reads.

export const KINDS = Object.freeze(['little', 'like', 'thing', 'doing']);
export const KIND_NAMES = Object.freeze({ little: 'Little words', like: 'What it is like', thing: 'Things', doing: 'What it does',
  mine: 'My words' });

const w = (s) => Object.freeze(s.trim().split(/\s+/));
const LITTLE = w('the a my and under over in with of your is not until because every like behind near for but no when we you I it tonight');
// The ones that can stand between a doing word and a thing.
const PLACES = w('under over in with behind near');

export const SETS = Object.freeze({
  kitchen: Object.freeze({ label: 'Around the house',
    like: w('buttery sleepy polite crooked warm borrowed enormous patient velvet stubborn wobbly leftover'),
    thing: w('teapot sock window pancake umbrella spoon kitchen cushion ladder biscuit doorbell cupboard blanket kettle'),
    doing: w('hums waits naps giggles leans wanders sneezes sulks whistles hurries yawns simmers') }),
  storybook: Object.freeze({ label: 'Storybook',
    like: w('brave golden mossy secret royal tiny ancient silver muddy forgotten curious gentle'),
    thing: w('dragon castle fox lantern king forest boat crown giant bridge wolf garden map goose'),
    doing: w('sings dances hides travels roars dreams marches whispers returns bows sails listens') }),
  spooky: Object.freeze({ label: 'A little spooky',
    like: w('creaky foggy midnight pale dusty hollow moonlit peculiar shy cobwebbed nervous echoing'),
    thing: w('ghost owl attic shadow candle bat mirror stairway broom pumpkin raven skeleton clock hat'),
    doing: w('floats creaks lurks howls vanishes rattles flickers shivers tiptoes giggles waits knocks') }),
  sky: Object.freeze({ label: 'Up in the sky',
    like: w('starry distant weightless glowing blue endless quiet spinning cosmic bright cloudy frozen'),
    thing: w('moon rocket comet cloud planet kite telescope star balloon astronaut rainbow satellite sun wind'),
    doing: w('drifts glows orbits lands twinkles falls spins soars waves shines rises wobbles') }),
});
export const SET_IDS = Object.freeze(Object.keys(SETS));

const uniq = (xs) => [...new Set(xs)];
/** Every word of a kind for a set, or for all of them ('mix'). */
export function wordsOf(kind, set = 'mix') {
  if (kind === 'little') return LITTLE;
  return SETS[set] ? SETS[set][kind] : uniq(SET_IDS.flatMap((id) => SETS[id][kind]));
}

/** `n` different ones out of `list`, in a random order. `not` are left out while there are enough others. */
export function pickSome(list, n, rand = Math.random, not = []) {
  const fresh = list.filter((x) => !not.includes(x));
  const from = [...(fresh.length >= n ? fresh : list)];
  for (let i = from.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [from[i], from[j]] = [from[j], from[i]]; }
  return from.slice(0, n);
}

/** What somebody typed for their own words: separated by |, a comma or a new line; each once, none too long for a magnet. */
export function ownWords(text, longest = 24) {
  return uniq(String(text ?? '').split(/[|,\n]/).map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x && x.length <= longest));
}

/** A handful of magnets: `n` of each kind. The last handful is not dealt twice running. */
export function dealTray({ set = 'mix', n = 8, rand = Math.random, last = null, mine = [] } = {}) {
  const tray = {};
  for (const k of KINDS) tray[k] = pickSome(wordsOf(k, set), n, rand, last?.[k] || []);
  if (mine.length) tray.mine = pickSome(mine, n, rand, last?.mine || []);
  return tray;
}

// A line by chance. Letters stand for a kind: L what it is like, T a thing, D what it does, P a place word. "a" is left out of
// these, so none can come out as "a owl".
export const SHAPES = Object.freeze(['the L T D P my T', 'my T D and the T D', 'every L T D P the L T', 'P the L T my T D',
  'no T D like my L T', 'tonight the T D because the T is L', 'the T is not L but it D', 'you and I and the L T']);
export function surpriseLine({ set = 'mix', rand = Math.random } = {}) {
  const shape = SHAPES[Math.floor(rand() * SHAPES.length)].split(' ');
  const used = [];
  const one = (list) => { const [x] = pickSome(list, 1, rand, used); used.push(x); return x; };
  return shape.map((s) => (s === 'L' ? one(wordsOf('like', set)) : s === 'T' ? one(wordsOf('thing', set))
    : s === 'D' ? one(wordsOf('doing', set)) : s === 'P' ? one(PLACES) : s));
}

/** A line as it is read: a capital, and a full stop unless it has an ending of its own. */
export function sentence(words) {
  const s = (words || []).join(' ').trim();
  return s ? `${s[0].toUpperCase()}${s.slice(1)}${/[.!?…]$/.test(s) ? '' : '.'}` : '';
}

/** Kept lines as saved, with anything that is not one left out. */
export function readKept(raw) {
  return (Array.isArray(raw) ? raw : []).filter((k) => k && typeof k.id === 'string' && Array.isArray(k.words)
    && k.words.length && k.words.every((x) => typeof x === 'string')).map((k) => ({ id: k.id, words: [...k.words] }));
}
