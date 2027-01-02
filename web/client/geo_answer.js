// geo_answer.js -- "HOW FAR SOUTH IS SAN FRANCISCO OF CLEVELAND?": a question about two towns, read and worked out with no AI (beta). No page.
//
// Mike, 2027-01-02: "I didn't want the distance from here to San Francisco, just like if you were to go straight south from here to where you
// would be in line with San Francisco, how far south would you go?"
//
// CHECKED FIRST (register, catalog, repo): nothing here worked out a distance between towns. The town lookup is my_place.js's (Open-Meteo), the
// map is world_map.js, the panel that shows the answer is modules/ask_picture.js. This file is the question, the sums, and the words.
//
// TWO DISTANCES, AND IT SAYS WHICH. "How far south" is the north to south part alone; "how far" is between the towns. Each answer names its own
// and offers the other one, by a button and by words that ask for it (`{ kind: 'other' }`).
//
// WHAT IS SENT: the towns' names, to Open-Meteo, to be found. Not who asked, and not where they are: "here" is the site's own saved place.
// A STATE OR A COUNTRY IS NOT MEASURED. It has no one point, and the lookup finds a village called Ohio in Illinois; so it says to name a town.

import { getJson, geocodeUrl, placeShort, cantFind } from './my_place.js';

/** Speech heard a question this answers: { text }. kiosk.js opens the panel on it. */
export const PICTURE_ASK_TOPIC = 'picture/ask';
export const HERE = 'here';

const DIRS = 'north|south|east|west';
const HERE_WORDS = /^(?:here|us|me|home|our house|my house|where (?:i|we) (?:am|are|live)|this (?:house|place|town))$/;

const clean = (s) => String(s ?? '').toLowerCase().replace(/[’‘]/g, "'").replace(/\bwhat's\b/g, 'what is').replace(/\bhow's\b/g, 'how is')
  .replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim()
  .replace(/^(?:(?:please|hey|so|okay|ok|and|but|um|uh) )+/, '').replace(/^(?:(?:can|could|would) you )?(?:please )?(?:tell me|show me|do you know|i wonder|i want to know) (?=how|what|is)/, '')
  .replace(/ please$/, '');
const town = (s) => { const t = String(s || '').trim().replace(/^(?:the city of|city of) /, ''); return HERE_WORDS.test(t) ? HERE : t; };

const HOW = '(?:how far|how many miles|how many kilometers|how much (?:farther|further|more))(?: (?:farther|further|straight|due|to the))*';
const AXIS = [
  // [pattern, which group is the direction, the town asked about, the town it is measured from ('' is here)]
  [new RegExp(`^${HOW} (${DIRS}) (?:of|from) (.+) is (.+)$`), 1, 3, 2],
  [new RegExp(`^${HOW} (${DIRS}) is (.+?) (?:of|from|than|compared to|compared with|relative to) (.+)$`), 1, 2, 3],
  [new RegExp(`^${HOW} is (.+?) (?:(?:to the|farther|further|straight|due) )*(${DIRS}) (?:of|from|than) (.+)$`), 2, 1, 3],
  [new RegExp(`^${HOW} (${DIRS}) from (.+?) (?:do|would|should) (?:i|you|we) (?:have to |need to )?(?:go|drive|travel) to (?:get to|reach|be (?:in line|level|even) with) (.+)$`), 1, 3, 2],
  [new RegExp(`^${HOW} (${DIRS}) (?:do|would|should) (?:i|you|we) (?:have to |need to )?(?:go|drive|travel) from (.+?) to (?:get to|reach|be (?:in line|level|even) with) (.+)$`), 1, 3, 2],
  [new RegExp(`^${HOW} (${DIRS}) (?:do|would|should) (?:i|you|we) (?:have to |need to )?(?:go|drive|travel) to (?:get to|reach|be (?:in line|level|even) with) (.+)$`), 1, 2, 0],
  [new RegExp(`^${HOW} (${DIRS}) is (.+)$`), 1, 2, 0],
];
const IS = new RegExp(`^is (.+?) (?:(?:to the|farther|further|more) )*(${DIRS}) (?:of|from|than) (.+)$`);
const BETWEEN = [
  /^(?:how far|how many miles|how many kilometers)(?: away)? is it (?:from|between) (.+?) (?:to|and) (.+)$/,
  /^(?:how many miles|how many kilometers|how far) (?:from|between) (.+?) (?:to|and) (.+)$/,
  /^what is the distance (?:from|between) (.+?) (?:to|and) (.+)$/,
  /^how far apart are (.+?) and (.+)$/,
  /^(?:how far|how many miles|how many kilometers)(?: away)? is (.+?)(?: away)? from (.+)$/,
];
const APART = /^(?:how far (?:apart (?:are they|are the two|are those)|is it between them|between them)|what is the distance between them)$/;
const OTHER = /^(?:(?:show |what is )?(?:me )?the other (?:one|distance|way))$/;
const SAME = new RegExp(`^${HOW} (${DIRS}) (?:is it|is that|are they)$`);

// "How far is the moon?" and "how far is the store?" name one thing and no town, so they are an AI's, not this. A few towns do start with "the".
const NOT_TOWNS = /^(?:the (?!hague\b|dalles\b|villages\b|woodlands\b|bronx\b)|a |an |my |your |our |(?:mars|venus|jupiter|saturn|uranus|neptune|pluto)$)/;
/**
 * What was asked: { kind: 'axis', dir, of, from, yes? } "how far <dir> is <of> of <from>"; { kind: 'between', of, from }; or null, not a question
 * this answers. About the two just answered, with no town said: { kind: 'other' }, 'between' or 'axis' with `of: null` (`askAgain` fills them in).
 * A town is its words as said, or HERE. PURE.
 */
export function pictureAskFor(raw) {
  const t = clean(raw);
  if (!t || t.length > 160) return null;
  if (OTHER.test(t)) return { kind: 'other' };
  if (APART.test(t)) return { kind: 'between', of: null, from: null };
  const same = SAME.exec(t);
  if (same) return { kind: 'axis', dir: same[1], of: null, from: null };
  for (const [re, d, a, b] of AXIS) {
    const m = re.exec(t);
    if (m) return two({ kind: 'axis', dir: m[d], of: town(m[a]), from: b ? town(m[b]) : HERE });
  }
  const is = IS.exec(t);
  if (is) return two({ kind: 'axis', dir: is[2], of: town(is[1]), from: town(is[3]), yes: true });
  for (const re of BETWEEN) { const m = re.exec(t); if (m) return two({ kind: 'between', of: town(m[1]), from: town(m[2]) }); }
  const one = /^how (?:far|many miles)(?: away)? is (.+?)(?: away)?$/.exec(t);
  return one && !/^(?:it|that|this|he|she)\b/.test(one[1]) && !NOT_TOWNS.test(one[1]) ? two({ kind: 'between', of: town(one[1]), from: HERE }) : null;
}
/** The question with its towns: as it is, or about the two in `last` ({ ask, other }, the answer before). null when there was none. PURE. */
export function askAgain(ask, last) {
  if (ask.kind === 'other') return last?.other || null;
  if (ask.of) return ask;
  return last ? { ...ask, of: last.ask.of, from: last.ask.from } : null;
}
const two = (ask) => (ask.of && ask.from && ask.of !== ask.from ? ask : null);

// ---- the towns ------------------------------------------------------------------------------------------------------------------
// How people say a few that the lookup knows by another name, or by the same name as somewhere else.
const SAID = Object.freeze({ 'new york city': 'new york', nyc: 'new york', 'washington dc': 'washington district of columbia', 'washington d c': 'washington district of columbia', dc: 'washington district of columbia',
  'd c': 'washington district of columbia', la: 'los angeles', 'l a': 'los angeles', vegas: 'las vegas', philly: 'philadelphia', 'saint louis': 'st louis', 'saint paul': 'st paul minnesota' });
// The states, less the two whose name on its own is a city to most people: New York and Washington.
const STATES = new Set(('alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|'
  + 'michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|'
  + 'south dakota|tennessee|texas|utah|vermont|virginia|west virginia|wisconsin|wyoming').split('|'));
const plain = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Another town of the same name at least this much of the size could be the one meant, so the answer says which it took. A quarter: Portland, Maine
// (68,000) is not named beside Oregon's (650,000), and the two Kansas Citys are.
const ALSO_BIG = 0.25;
// How many of a name to look through for the one in the state somebody said. There are more than five Springfields.
const LOOK_AT = 50;

/** The lookup's answer as the one town meant, or why not: { place: { name, full, lat, lon } } | { why: 'none' | 'area' }. PURE. */
export function townFrom(json, name, region = '') {
  const want = plain(name), where = plain(region);
  const hits = (Array.isArray(json?.results) ? json.results : []).filter((r) => r && Number.isFinite(r.latitude) && Number.isFinite(r.longitude) && plain(r.name) === want
    && (!where || [r.admin1, r.country, r.country_code].some((x) => plain(x) === where)));
  if (!hits.length) return { why: 'none' };
  const r = hits[0];
  if (/^(?:PCL|ADM|CONT|RGN)/.test(r.feature_code || '')) return { why: 'area' };
  const twin = hits.slice(1).some((x) => (x.population || 0) >= (r.population || 1) * ALSO_BIG);
  return { place: { name: twin || where ? [r.name, r.admin1 || r.country].filter(Boolean).join(', ') : r.name, full: [r.name, r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude } };
}

/** Is one of the places asked about nowhere the lookup knows ("how far is heaven")? Then the question is for an AI, if there is one. */
export async function noSuchTown(ask, net = {}) {
  if (!ask?.of) return false;
  return (await Promise.all([ask.of, ask.from].filter((t) => t && t !== HERE).map((t) => findTown(t, net)))).some((f) => f.why === 'none');
}

const kept = new Map();      // towns found since the page opened: the same one is not asked for twice
/** Find one town. `here`: the site's own place ({ name, lat, lon }) or null. { place } | { why: 'none' | 'area' | 'here' | 'net', err }. */
export async function findTown(said, { here = null, ...net } = {}) {
  if (said === HERE) return here ? { place: { name: placeShort(here.name), full: here.name, lat: here.lat, lon: here.lon, here: true } } : { why: 'here' };
  const q = SAID[said] || said;
  if (STATES.has(q)) return { why: 'area' };
  if (kept.has(q)) return kept.get(q);
  const words = q.split(' ');
  let found = { why: 'none' };
  try {
    // "Portland Maine" is nowhere's name, so then its last words are where it is: one, two, or three of them ("District of Columbia").
    for (let n = 0; n <= 3 && n < words.length; n += 1) {
      const name = words.slice(0, words.length - n).join(' ');
      found = townFrom(await getJson(geocodeUrl(name, 'en', LOOK_AT), net), name, words.slice(words.length - n).join(' '));
      if (found.why !== 'none') break;
    }
  } catch (err) { return { why: 'net', err }; }
  kept.set(q, found);
  return found;
}

// ---- the sums --------------------------------------------------------------------------------------------------------------------
const RAD = Math.PI / 180, MILE = 1609.344;
/** Meters to a degree, north to south and east to west, at a latitude: the usual series for the Earth's true shape (WGS 84). PURE. */
export const degreeNorth = (lat) => 111132.954 - 559.822 * Math.cos(2 * lat * RAD) + 1.175 * Math.cos(4 * lat * RAD);
export const degreeEast = (lat) => 111412.84 * Math.cos(lat * RAD) - 93.5 * Math.cos(3 * lat * RAD) + 0.118 * Math.cos(5 * lat * RAD);
const turn = (d) => ((d + 540) % 360) - 180;      // the short way round
/** Meters between two places over the ground, as a bird flies, on a round Earth: within about half a percent. PURE. */
export function between(a, b) {
  const h = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lon - a.lon) * RAD / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** The points of that line, for a flat map: the short way round, which bends on one. PURE. */
export function greatCircle(a, b, steps = 48) {
  const v = (p) => [Math.cos(p.lat * RAD) * Math.cos(p.lon * RAD), Math.cos(p.lat * RAD) * Math.sin(p.lon * RAD), Math.sin(p.lat * RAD)];
  const A = v(a), B = v(b), w = between(a, b) / 6371008.8;
  if (w < 1e-6 || Math.sin(w) < 1e-6) return [a, b];
  return Array.from({ length: steps + 1 }, (_, i) => {
    const f = i / steps, k = Math.sin((1 - f) * w) / Math.sin(w), m = Math.sin(f * w) / Math.sin(w), [x, y, z] = A.map((c, j) => k * c + m * B[j]);
    return { lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lon: Math.atan2(y, x) / RAD };
  });
}
/** How far <dir> `of` is from `from`: { dir, meters, degrees, corner }, `dir` the way it really is, `corner` where that line ends. PURE. */
export function along(asked, of, from) {
  const upDown = asked === 'north' || asked === 'south';
  const d = upDown ? of.lat - from.lat : turn(of.lon - from.lon);
  const meters = Math.abs(d) * (upDown ? degreeNorth((of.lat + from.lat) / 2) : degreeEast(from.lat));
  return { dir: upDown ? (d < 0 ? 'south' : 'north') : (d < 0 ? 'west' : 'east'), meters, degrees: Math.abs(d),
    corner: upDown ? { lat: of.lat, lon: from.lon } : { lat: from.lat, lon: from.lon + d } };
}
/** "about 257 miles". A thousand or more is to the nearest ten: the towns' middles are not known closer than that matters. PURE. */
export function farWords(meters, units = 'miles') {
  const n = units === 'km' ? meters / 1000 : meters / MILE, r = n >= 1000 ? Math.round(n / 10) * 10 : Math.round(n);
  const name = units === 'km' ? 'kilometer' : 'mile';
  return r < 1 ? `less than a ${name}` : `about ${r.toLocaleString('en-US')} ${name}${r === 1 ? '' : 's'}`;
}

/**
 * The answer. `ask` from pictureAskFor, `of` and `from` from findTown.
 * { head, note, say, other: { ask, label }, places, lines }: the words to read, the words to say, the other distance, and what world_map.js draws. PURE.
 */
export function answerFor(ask, of, from, { units = 'miles' } = {}) {
  const there = from.here ? `${from.name}, your place` : from.name;
  const places = [{ id: 'of', name: of.name, lat: of.lat, lon: of.lon, named: true }, { id: 'from', name: from.name, lat: from.lat, lon: from.lon, named: true }];
  if (ask.kind === 'between') {
    const far = farWords(between(from, of), units), s = along('south', of, from);
    return { head: `${of.name} is ${far} from ${there}.`, note: 'That is the straight line between them, as a bird flies. By road it is farther.',
      say: `${of.name} is ${far} from ${there}, in a straight line. By road it is farther. For just how far ${s.dir} it is, ask how far ${s.dir}.`,
      other: { ask: { kind: 'axis', dir: s.dir, of: ask.of, from: ask.from }, label: `How far ${s.dir} it is` },
      places, lines: [{ pts: greatCircle(from, of), label: far.replace(/^about /, '') }] };
  }
  const a = along(ask.dir, of, from), far = farWords(a.meters, units), upDown = a.dir === 'north' || a.dir === 'south';
  const level = a.meters < MILE;      // nearer than a mile is level: a town is wider than that
  const wrong = !level && a.dir !== ask.dir;
  const fact = level ? `${of.name} is almost exactly level with ${there}, ${upDown ? 'north to south' : 'east to west'}.`
    : `${of.name} is ${far} ${a.dir} of ${there}.`;
  const lead = !ask.yes ? (wrong ? `It is ${a.dir}, not ${ask.dir}. ` : '') : level || wrong ? 'No. ' : 'Yes. ';
  const which = `That is going straight ${a.dir} only, until you are level with ${of.name}.`;
  return { head: `${lead}${fact}`, note: `${level ? '' : `${which} `}It is ${a.degrees.toFixed(1)} degrees of ${upDown ? 'latitude' : 'longitude'}.`,
    say: `${lead}${fact} ${level ? '' : `${which} `}For the distance between them, ask how far apart they are.`,
    other: { ask: { kind: 'between', of: ask.of, from: ask.from }, label: 'How far apart they are' },
    places, lines: [{ pts: [from, a.corner], label: level ? '' : `${far.replace(/^about /, '')} ${a.dir}` }, { pts: [a.corner, of], dash: true }] };
}

const named = (said) => said.replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());
/** Why there is no answer, in words. PURE. */
export function whyNot(found, said) {
  if (found.why === 'here') return 'I do not know where you are yet. Name both towns, or set your town in the Weather panel.';
  if (found.why === 'area') return `${named(said)} is too big to measure to. Name a town in it.`;
  if (found.why === 'net') return cantFind(named(said), found.err);
  return `I do not know where ${named(said)} is, so I cannot measure it. If it is a town, try it with its state or country.`;
}
