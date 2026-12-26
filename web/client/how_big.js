// how_big.js — A LADDER OF SIZES, from an atom to the universe: the rungs, the words and where things stand (AI jam, 2026-12-24).
//
// Checked first (register, catalog, repo search): the timeline zooms through time; nothing shows size. modules/how_big.js is the
// panel, how_big_draw.js the pictures. No DOM here.
//
// THE THINGS STAND IN A ROW AT THEIR TRUE SIZES, each beside the one before it, and the view backs away from one to the next. So the
// thing you were just looking at is still there, small, next to the new one: that is the whole idea, and why there is no
// table of numbers. Each rung is between 2 and about 200 times the last on earth; the jumps in space are what they are.
//
// `size` is in meters, along `as`: how tall, long or wide it is. `w` and `h` are the picture's shape with that size as 1.
// SIZES OF LIVING THINGS ARE ABOUT, and say so. Each figure and note was read on the page it names, or one beside it, 2026-12-24. The atom is twice the
// Bohr radius. A person's height and a small ant's length are middling ones chosen here.

const LY = 9.4607e15, KM = 1000;
const wiki = (page, title) => Object.freeze({ url: `https://en.wikipedia.org/wiki/${page}`, title: `${title} (Wikipedia)` });
const nasa = (page, title) => Object.freeze({ url: `https://science.nasa.gov/${page}`, title: `${title} (NASA)` });
const rung = (id, name, the, many, size, as, w, h, note, source, exact = false) => Object.freeze({ id, name, the, many, size, as, w, h, note, source, exact });

export const RUNGS = Object.freeze([
  rung('atom', 'A hydrogen atom', 'the atom', 'hydrogen atoms', 1.06e-10, 'wide', 1, 1, 'The simplest atom, and the most common one in the universe.', wiki('Hydrogen_atom', 'Hydrogen atom')),
  rung('dna', 'A strand of DNA', 'the DNA', 'strands of DNA', 2e-9, 'wide', 1, 2.3, 'The instructions for making you are written along it.', wiki('DNA', 'DNA')),
  rung('virus', 'A flu virus', 'the virus', 'flu viruses', 1e-7, 'wide', 1, 1, 'Too small for an ordinary microscope. It takes an electron microscope to see one.', wiki('Influenza_A_virus', 'Influenza A virus')),
  rung('bacterium', 'A bacterium', 'the bacterium', 'bacteria', 2e-6, 'long', 1, 0.42, 'This kind is E. coli. Most sorts of it live in people and do no harm.', wiki('Escherichia_coli', 'Escherichia coli')),
  rung('blood', 'A red blood cell', 'the blood cell', 'red blood cells', 7.5e-6, 'wide', 1, 1, 'It carries oxygen round your body.', wiki('Red_blood_cell', 'Red blood cell')),
  rung('hair', 'A human hair', 'the hair', 'hairs', 1e-4, 'wide', 1, 2.3, 'That is how thick one is. Some people’s are nearly twice this, and some are much finer.', wiki('Hair%27s_breadth', 'Hair’s breadth')),
  rung('sand', 'A grain of sand', 'the grain of sand', 'grains of sand', 5e-4, 'wide', 1, 0.86, 'Anything from a sixteenth of a millimeter to 2 millimeters counts as sand.', wiki('Grain_size', 'Grain size')),
  rung('ant', 'An ant', 'the ant', 'ants', 5e-3, 'long', 1, 0.5, 'Some kinds are smaller than this, and a few are several times longer.', wiki('Ant', 'Ant')),
  rung('penny', 'A penny', 'the penny', 'pennies', 0.01905, 'wide', 1, 1, 'A United States penny is three quarters of an inch across.', wiki('Penny_(United_States_coin)', 'Penny'), true),
  rung('ball', 'A tennis ball', 'the tennis ball', 'tennis balls', 0.067, 'wide', 1, 1, 'Yellow ones came in in 1972, because they are easier to see on television.', wiki('Tennis_ball', 'Tennis ball')),
  rung('cat', 'A cat', 'the cat', 'cats', 0.46, 'long', 1.3, 0.86, 'That is without the tail, which adds about another 9 inches.', wiki('Cat', 'Cat')),
  rung('person', 'A person', 'the person', 'people', 1.7, 'tall', 0.36, 1, 'Most grown-ups are a little over this or a little under.', wiki('Human_height', 'Human height')),
  rung('giraffe', 'A giraffe', 'the giraffe', 'giraffes', 5.5, 'tall', 0.62, 1, 'A big male. Its legs alone are taller than many people.', Object.freeze({ url: 'https://www.nationalgeographic.com/animals/mammals/facts/giraffe', title: 'Giraffe (National Geographic)' })),
  rung('whale', 'A blue whale', 'the whale', 'blue whales', 30, 'long', 1, 0.27, 'The biggest animal alive today. This is one of the longest.', wiki('Blue_whale', 'Blue whale')),
  rung('liberty', 'The Statue of Liberty', 'the Statue of Liberty', 'Statues of Liberty', 93, 'tall', 0.34, 1, 'From the ground to the tip of the torch. The statue by itself is about half of that.', wiki('Statue_of_Liberty', 'Statue of Liberty'), true),
  rung('eiffel', 'The Eiffel Tower', 'the Eiffel Tower', 'Eiffel Towers', 330, 'tall', 0.4, 1, 'In the sun the iron swells, and the top can lean away by as much as 7 inches.', wiki('Eiffel_Tower', 'Eiffel Tower'), true),
  rung('everest', 'Mount Everest', 'Mount Everest', 'Mount Everests', 8849, 'tall', 2.3, 1, 'Measured from sea level. Nepal and China agreed on this number in 2020.', wiki('Mount_Everest', 'Mount Everest'), true),
  rung('canyon', 'The Grand Canyon', 'the Grand Canyon', 'Grand Canyons', 446 * KM, 'long', 1, 0.3, 'Seen from above, and measured along the river at the bottom.', { url: 'https://www.nps.gov/grca/faqs.htm', title: 'Grand Canyon (National Park Service)' }),
  rung('moon', 'The Moon', 'the Moon', 'Moons', 3476 * KM, 'wide', 1, 1, 'A little more than a quarter as wide as the Earth.', nasa('moon/facts/', 'Moon facts'), true),
  rung('earth', 'The Earth', 'the Earth', 'Earths', 12756 * KM, 'wide', 1, 1, 'Home. It is a little wider round the middle than from pole to pole.', nasa('earth/facts/', 'Earth facts'), true),
  rung('jupiter', 'Jupiter', 'Jupiter', 'Jupiters', 139822 * KM, 'wide', 1, 1, 'The biggest of the planets that go round the Sun.', nasa('jupiter/jupiter-facts/', 'Jupiter facts')),
  rung('sun', 'The Sun', 'the Sun', 'Suns', 1391400 * KM, 'wide', 1, 1, 'It is a star. Its light takes about eight minutes to get here.', nasa('sun/facts/', 'Sun facts')),
  rung('orbit', 'The Earth’s path round the Sun', 'the Earth’s path', 'of the Earth’s paths', 2.992e11, 'wide', 1, 1, 'Once round it is a year.', nasa('earth/facts/', 'Earth facts')),
  rung('neptune', 'Neptune’s path round the Sun', 'Neptune’s path', 'of Neptune’s paths', 9e12, 'wide', 1, 1, 'The farthest planet. Once round it takes about 165 years.', nasa('neptune/neptune-facts/', 'Neptune facts')),
  rung('proxima', 'The way to the next star', 'the way to the next star', 'trips to the next star', 4.24 * LY, 'long', 1, 0.24, 'The nearest star after the Sun is Proxima Centauri. Its light takes more than four years to get here.', wiki('Proxima_Centauri', 'Proxima Centauri')),
  rung('galaxy', 'The Milky Way', 'the Milky Way', 'Milky Ways', 1e5 * LY, 'wide', 1, 0.62, 'Our galaxy. The Sun is one of at least 100 billion stars in it.', nasa('universe/exoplanets/our-milky-way-galaxy-how-big-is-space/', 'Our Milky Way galaxy: how big is space?')),
  rung('andromeda', 'The way to the next big galaxy', 'the way to the next big galaxy', 'trips to the next big galaxy', 2.5e6 * LY, 'long', 1, 0.3, 'It is called Andromeda. On a very dark night you can see it with no telescope.', wiki('Andromeda_Galaxy', 'Andromeda Galaxy')),
  rung('universe', 'Everything we can see', 'everything we can see', 'universes', 9.3e10 * LY, 'wide', 1, 1, 'The part of the universe whose light has had time to reach us. Nobody knows how much more there is.', wiki('Observable_universe', 'Observable universe')),
]);
export const START_ID = 'person';     // where it opens: the one size everybody already knows
export const indexOf = (id) => Math.max(0, RUNGS.findIndex((r) => r.id === id));
export const rungAt = (v) => (Number.isInteger(v) && v >= 0 && v < RUNGS.length ? v : indexOf(START_ID));

/** The next rung in this direction, turning round at the ends: { at, dir }. */
export function onward(at, dir = 1) {
  const d = dir < 0 ? -1 : 1, to = at + d;
  return to < 0 || to >= RUNGS.length ? { at: at - d, dir: -d } : { at: to, dir: d };
}

// ---- words ------------------------------------------------------------------------------------------
const BIG = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']];
/** 0.11, 7.5, 63, 1,400, 2.5 million: as many figures as somebody would say. `keep`: whole numbers stay exact under a million. */
export function sayNumber(n, { keep = false } = {}) {
  for (const [v, word] of BIG) if (n >= v * 0.9995) return `${sayNumber(n / v)} ${word}`;
  if (keep && n >= 100) return Math.round(n).toLocaleString('en-US');
  const p = 10 ** (Math.floor(Math.log10(n)) - 1);
  return Number((Math.round(n / p) * p).toPrecision(6)).toLocaleString('en-US', { maximumFractionDigits: 2 });
}
const unit = (n, one, many, o) => { const t = sayNumber(n, o); return `${t} ${t === '1' ? one : many}`; };
/** The size in words: `units` 'us' or 'metric'. Below a millimeter and beyond the planets the two are the same. */
export function sizeWords(r, units = 'us') {
  const m = r.size, o = { keep: r.exact };
  let t;
  if (m < 1e-6) t = unit(m * 1e9, 'nanometer', 'nanometers', o);
  else if (m < 4e-4) t = unit(m * 1e6, 'micrometer', 'micrometers', o);
  else if (m >= 0.1 * LY) t = unit(m / LY, 'light-year', 'light-years', o);
  else if (units === 'metric') t = m < 0.01 ? unit(m * 1000, 'millimeter', 'millimeters', o) : m < 1 ? unit(m * 100, 'centimeter', 'centimeters', o) : m < 10000 ? unit(m, 'meter', 'meters', o) : unit(m / KM, 'kilometer', 'kilometers', o);
  else if (m < 1) t = unit(m / 0.0254, 'inch', 'inches', o);
  else if (m < 10000) {
    // A person is said in feet and inches; nobody says 5.6 feet.
    const inches = Math.round(m / 0.0254);
    t = m < 3 ? `${Math.floor(inches / 12)} feet ${inches % 12} inches` : unit(m / 0.3048, 'foot', 'feet', o);
  } else t = unit(m / 1609.344, 'mile', 'miles', o);
  return `${r.exact ? '' : 'About '}${t} ${r.as}`;
}
/** Beside the one before it: "About 3 people, end to end, would be as tall as the giraffe." '' at the bottom rung. */
export function besideWords(i) {
  const r = RUNGS[i], last = RUNGS[i - 1];
  if (!last) return '';
  const n = r.size / last.size, t = n < 10 ? String(Math.round(n * 2) / 2).replace('.5', ' and a half') : sayNumber(n);
  return `About ${t} ${last.many}, ${last.as === 'wide' ? 'side by side' : 'end to end'}, would be as ${r.as} as ${r.the}.`;
}
// ---- the same difference, between two things you know ---------------------------------------------------------------
// Mike, 2026-12-25: "the difference between the moon to the earth ... is the same as the difference between the person and the ape ...
// I just want it to be something that references it in relation to what you see every day." "3.7 times wider" says little about two
// things nobody has stood beside; a penny and a tennis ball are the same distance apart in size, and those have been in your hand.
/** The things most people have seen, smallest first. All of them are rungs, so their sizes and pictures are the ones already checked. */
export const EVERYDAY = Object.freeze(['sand', 'ant', 'penny', 'ball', 'cat', 'person', 'giraffe', 'whale', 'liberty', 'eiffel']);
// How far out a pair may be and still be "about the same", as a ratio. A quarter: by eye, 3 times and 3.7 times look alike.
const CLOSE_ENOUGH = 1.25;
/**
 * Two everyday things as far apart in size as rung `i` and the one before it: { small, big, ratio, near } (rung numbers), or null at
 * the bottom. Of the pairs that are close enough, the one with the more ordinary things, else the closest. Not the very two being shown.
 */
export function likePair(i) {
  const r = RUNGS[i], last = RUNGS[i - 1];
  if (!last) return null;
  const want = r.size / last.size, all = [];
  EVERYDAY.forEach((a, m) => EVERYDAY.slice(m + 1).forEach((b) => {
    const small = indexOf(a), big = indexOf(b);
    if (big === i || small === i - 1) return;
    const ratio = RUNGS[big].size / RUNGS[small].size, off = Math.max(ratio / want, want / ratio);
    // What fits in a room or a yard before what has to be visited.
    all.push({ small, big, ratio, near: off <= CLOSE_ENOUGH, off, far: big > indexOf('giraffe') ? 1 : 0 });
  }));
  all.sort((x, y) => (y.near - x.near) || (x.near ? x.far - y.far : 0) || x.off - y.off);
  const { small, big, ratio, near } = all[0];
  return { small, big, ratio, near };
}
const lead = (name) => name.replace(/^(A|An|The) /, (t) => t.toLowerCase());
const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** "The Moon next to the Earth is like a penny next to a tennis ball." "roughly" when no pair is close. '' at the bottom rung. */
export function likeWords(i) {
  const p = likePair(i);
  return p ? `${cap(RUNGS[i - 1].the)} next to ${RUNGS[i].the} is ${p.near ? '' : 'roughly '}like ${lead(RUNGS[p.small].name)} next to ${lead(RUNGS[p.big].name)}.` : '';
}
/** Where rung `i` stands between the smallest and the biggest, 0 to 1, each step the same number of times bigger. */
export const alongAt = (i) => Math.log(RUNGS[i].size / RUNGS[0].size) / Math.log(RUNGS[RUNGS.length - 1].size / RUNGS[0].size);

/** What is read aloud. */
export const rungWords = (i, units) => [`${RUNGS[i].name}.`, `${sizeWords(RUNGS[i], units)}.`, besideWords(i), likeWords(i), RUNGS[i].note].filter(Boolean).join(' ');
/** A light-year is not a word everybody has, so the first rung that uses it says what it is. */
export const LIGHT_YEAR = 'A light-year is how far light goes in a year: about 6 trillion miles, or 9.5 trillion kilometers.';

// ---- where things stand ---------------------------------------------------------------------------------
const GAP = 0.14;                      // of the bigger one: far enough apart to see two things, near enough to compare them
/** From the middle of rung i to the middle of the next, in meters. */
const stride = (i) => { const a = RUNGS[i], b = RUNGS[i + 1]; return (a.w * a.size + b.w * b.size) / 2 + GAP * b.size; };
/** Pixels to a meter when rung i is the one being looked at, in a picture `W` by `H`. */
export const zoomFor = (i, W, H) => { const r = RUNGS[i]; return Math.min((0.62 * H) / (r.h * r.size), (0.56 * W) / (r.w * r.size)); };

/**
 * What to draw with the view at `u` (2.5 is half way from rung 2 to rung 3): [{ i, x, px }], smallest first. `x` is the middle, in
 * pixels, and `px` how many pixels its size is. Only what is big enough to see and in the picture.
 */
export function placed(u, W, H) {
  const k = Math.min(RUNGS.length - 1, Math.max(0, Math.floor(u))), f = Math.min(1, Math.max(0, u - k));
  const z0 = zoomFor(k, W, H), z1 = f > 0 ? zoomFor(k + 1, W, H) : z0;
  const z = Math.exp(Math.log(z0) + (Math.log(z1) - Math.log(z0)) * f);
  // How far across the view has moved, in step with how far out it is, so it backs away in a straight line and does not swing.
  const across = f > 0 ? ((1 / z - 1 / z0) / (1 / z1 - 1 / z0)) * stride(k) : 0;
  const home = W * 0.64, out = [];
  // Measured from rung k, never from the first: a meter is lost in a number that also holds the universe.
  const put = (i, d) => {
    const r = RUNGS[i], px = r.size * z, x = home + (d - across) * z, half = (r.w * px) / 2;
    if (px >= 0.4 && x + half > 0 && x - half < W) out.push({ i, x, px });
    return x;
  };
  let d = 0;
  for (let i = k; i >= Math.max(0, k - 3); i--) { put(i, d); if (i > 0) d -= stride(i - 1); }
  if (k + 1 < RUNGS.length) put(k + 1, stride(k));
  return out.sort((a, b) => a.i - b.i);
}
