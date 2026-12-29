// stranded.js — STRANDED IN TIME: THE RULES. A small game of seasons, workers, and what there is to live on (row 2.881, beta). No DOM.
//
// Mike, 2026-12-28: "resource management games that I really like ... starting a colony. And maybe it could be like starting out at any point in history.
// You could even set it to like random ... the brick builder type thing, as far as like building placement ... all the data stuff for the visualizations".
//
// CHECKED FIRST (register.py --find colony, resource, workers, turn; the module catalog): there was no game of this kind. It stands on what was here: brick_builder.js
// draws the map, history_hub.js and the research packs give the news, rng.js the luck, control_walk.js the one switch. Only these rules are new.
//
// THE STORY IS CODE'S GUESS, for Mike to change: a time machine breaks and leaves a few people in some year. They are guests there. They live through the
// seasons, make the parts, and jump again, with one thing from the place they leave. FOR it: it says why the year is random, a game is short, and nobody takes
// anybody's land. AGAINST: a town that grows through all of history is a bigger feeling, and this never has it. ERAS and `season` would serve either.
//
// ONE TURN IS ONE SEASON AND NOTHING RUNS ON A CLOCK, so it is the same game on one switch as with a mouse. The trouble in the next season is said now, because
// a choice needs something to go on.
//
// THE NUMBERS are a balance, tried by playing thousands of games by rule (dev/stranded_test.html keeps the result): somebody who feeds people first and
// then works on the machine gets away, somebody who presses Next and nothing else does not. They are here together, and nowhere else.
import { mulberry32 } from './rng.js';
import { STRANDED_BUILDINGS } from './stranded_buildings.js';
import { treeOf, entryOf, helpOf } from './stranded_research.js';

export const SEASONS = Object.freeze(['Spring', 'Summer', 'Fall', 'Winter']);
export const NUMBERS = Object.freeze({
  people: 6, food: 12, wood: 6, goods: 2,
  need: 9,                  // machine parts
  seasons: 12,              // three years, then the machine's battery is flat: a game of about a quarter of an hour [a guess]
  crop: Object.freeze([3, 3, 4, 0]),   // what one farmer adds to the harvest in each season; all of it comes in in fall
  fieldMost: 4,             // farmers one field has room for
  forage: Object.freeze([1, 1, 1, 0]), wood1: 2,   // wood1: from one tree
  keeps: 12, spoils: 4,     // food past `keeps` loses one in `spoils` every season, until there is a store
  share: 4, shareMore: 2,   // what the neighbors are owed the first fall, and how much more each year
  trust: 3, warm: 2,        // one wood keeps this many people warm in winter
});
export const LEVELS = Object.freeze({ gentle: { label: 'Gentle', need: 6, harm: 0.5 }, regular: { label: 'Regular', need: NUMBERS.need, harm: 1 } });

/** HOW LONG A GAME IS (Mike, 2026-12-28: "the length of the game", and a quick campaign). `need` is a share of the level's machine parts, so that a short game can be won
 *  and a long one is not over early; the shares come from playing hundreds of each (the table is on row 2.881). */
export const LENGTHS = Object.freeze({
  quick: { label: 'Quick, 2 years', seasons: 8, need: 0.6 }, regular: { label: 'Regular, 3 years', seasons: NUMBERS.seasons, need: 1 }, long: { label: 'Long, 5 years', seasons: 20, need: 2 },
});
export const partsFor = (level, length) => Math.max(1, Math.round(LEVELS[level].need * LENGTHS[length].need));

export const JOBS = Object.freeze([
  { id: 'farm', label: 'Farm', does: 'Grows food, and the harvest is in fall.' },
  { id: 'gather', label: 'Gather', does: 'Cuts one tree each for wood, which opens up land, and finds a little wild food except in winter.' },
  { id: 'build', label: 'Build', does: 'Puts up the building you picked.' },
  { id: 'craft', label: 'Make goods', does: 'Turns one wood into two goods, to trade and for the machine.' },
  { id: 'machine', label: 'Fix the machine', does: 'Makes one part from one wood and one of the goods.' },
  { id: 'study', label: 'Study', does: 'Works out what you picked on the Research page.' },
].map(Object.freeze));
const JOB_IDS = JOBS.map((j) => j.id);
/** The jobs there are in this place: Study only where there is something checked to work out (stranded_research.js). Pure. */
export const jobsIn = (g) => JOBS.filter((j) => j.id !== 'study' || treeOf(g.era));

// WHERE AND WHEN. Every line about a place is from the article named last, read 2026-12-28. `colors`: walls, roof, ground, for the bricks.
// `woods`: how much of the land starts under trees, a guess for the game and not a fact about the place.
// `names`: what a building is called there, where the plain name would be wrong for the time.
export const ERAS = Object.freeze([
  { id: 'catal', year: -7000, when: '7000 BC', place: 'Çatalhöyük, in what is now Turkey', crop: 'wheat', goods: 'obsidian tools',
    about: 'Mudbrick houses stand so close together that the rooftops are the streets, and people go in by ladder.', colors: ['#cfa777', '#a87c4f', '#d9c79a'], names: { workshop: 'Stone worker’s yard' }, page: 'Çatalhöyük', woods: 0.6 },
  { id: 'egypt', year: -1200, when: '1200 BC', place: 'the Nile, in Egypt', crop: 'emmer wheat and barley', goods: 'linen',
    about: 'The river floods every year, and farmers hold the water in basins to soak their fields.', colors: ['#d8b27a', '#b98b52', '#e3cf9c'], names: { water: 'Flood basin' }, page: 'Agriculture_in_ancient_Egypt', woods: 0.55 },
  { id: 'han', year: -100, when: '100 BC', place: 'China under the Han dynasty', crop: 'millet', goods: 'silk',
    about: 'Farmers work with iron plows and hoes, and both small farms and big ones raise silkworms.', colors: ['#d9cdb4', '#5f6b73', '#c9c08a'], names: {}, page: 'Economy_of_the_Han_dynasty', woods: 0.75 },
  { id: 'iceland', year: 930, when: 'AD 930', place: 'Iceland', crop: 'hay and barley', goods: 'wool cloth',
    about: 'Houses have birch frames with thick walls and roofs of turf. This year the island’s assembly, the Althing, begins.', colors: ['#7d6a4f', '#6f8f4a', '#9db06a'], names: { house: 'Turf house' }, page: 'Settlement_of_Iceland', woods: 0.7 },
  { id: 'cahokia', year: 1100, when: 'AD 1100', place: 'Cahokia, near the Mississippi River', crop: 'corn', goods: 'stone hoes',
    about: 'It is a city of 15,000 to 20,000 people and about 120 great earth mounds, with houses of poles and thatch.', colors: ['#b98d5a', '#d7b567', '#a9b56c'], names: { house: 'Thatched house' }, page: 'Cahokia', woods: 0.8 },
  { id: 'timbuktu', year: 1330, when: 'AD 1330', place: 'Timbuktu, in the Mali Empire', crop: 'rice', goods: 'salt',
    about: 'The town does well from trade in salt, gold, and ivory, and rice grows where the river floods.', colors: ['#d3a56c', '#b5824a', '#e6cf98'], names: { market: 'Caravan market' }, page: 'Timbuktu', woods: 0.55 },
  { id: 'victory', year: 1943, when: '1943', place: 'a town in the United States', crop: 'vegetables', goods: 'canned food',
    about: 'It is wartime, and there are 18 million victory gardens in the country, in backyards, on rooftops, and in parks.', colors: ['#e8e2d2', '#8c4a3c', '#8fae6b'], names: { water: 'Garden hose and pump', store: 'Warehouse', sawmill: 'Sawmill' }, page: 'Victory_garden', woods: 0.7 },
].map((e) => Object.freeze({ ...e, colors: Object.freeze(e.colors), names: Object.freeze(e.names) })));
export const eraById = (id) => ERAS.find((e) => e.id === id) || ERAS[0];
/** The era nearest a year. Pure. */
export const eraNear = (year) => ERAS.reduce((p, e) => (Math.abs(e.year - year) < Math.abs(p.year - year) ? e : p));
/** A year as somebody types it: "1200 BC", "AD 80", "1943", "-500". Null when it is none. Pure. */
export function readYear(text) {
  const m = /^\s*(?:ad|ce)?\s*(-?)\s*(\d{1,3}(?:,\d{3})+|\d{1,6})\s*(bce?|ad|ce)?\s*$/i.exec(String(text ?? ''));
  if (!m) return null;
  const n = Number(m[2].replaceAll(',', ''));
  return m[1] || /^bc/i.test(m[3] || '') ? -n : n;
}

// WHAT CAN BE BUILT. `w` and `d`, the ground it needs in cells, come with its drawing in stranded_buildings.js. `likes`: standing beside it takes one less season-of-work. Ten, and three are offered at a time, so no two games have the same town.
export const BUILDINGS = Object.freeze([
  { id: 'store', label: 'Storehouse', does: 'Food keeps, and mice stay out.', wood: 4, work: 3, likes: 'field' },
  { id: 'water', label: 'Water channel', does: 'Each farmer grows 1 more in spring, summer, and fall.', wood: 3, work: 4, likes: 'river' },
  { id: 'house', label: 'House', does: 'Two people come to live with you.', wood: 6, work: 3, likes: 'road' },
  { id: 'workshop', label: 'Workshop', does: 'Each wood makes 3 goods, not 2.', wood: 4, work: 3, likes: 'woods' },
  { id: 'market', label: 'Market', does: 'Brings 1 of the goods every season.', wood: 4, work: 3, likes: 'road' },
  { id: 'tools', label: 'Tool shed', does: 'Each person gathering brings 1 more wood.', wood: 3, work: 2, likes: 'woods' },
  { id: 'hall', label: 'Meeting hall', does: 'Trouble does half the harm, and the neighbors trust you more.', wood: 5, work: 4, likes: 'field' },
  { id: 'shed', label: 'Machine shed', does: 'One more part each season somebody works on the machine.', wood: 5, work: 4, likes: 'machine' },
  { id: 'farm', label: 'Second farm', does: 'Room for four more farmers.', wood: 3, work: 4, likes: 'river' },
  { id: 'sawmill', label: 'Wood yard', does: 'One more tree comes down each season somebody gathers.', wood: 4, work: 3, likes: 'woods' },
].map((b) => Object.freeze({ ...b, w: STRANDED_BUILDINGS[b.id].w, d: STRANDED_BUILDINGS[b.id].d })));
export const buildingById = (id) => BUILDINGS.find((b) => b.id === id) || null;
export const nameIn = (era, id) => era.names[id] || buildingById(id)?.label || '';
export const OFFERS = 3;

// THE LAND, in cells of 40 mm: a river down the left, a road along the front, and trees on most of the rest. Mike, 2026-12-28: "I would prefer just like free
// placement", "you need to cut down trees and things like that to reclaim more space", and "bigger". So a building goes on any cells it fits on, there are no plots,
// and each person gathering takes down one tree a season, which is where the wood comes from. The first clearing has room for the smaller buildings, and little or
// none for the ones six by six: those often want trees down first.
// The size is ARGUED: about two and a half times the ground of the first version, and what still draws in a blink. AGAINST: nobody will clear all of it in twelve seasons.
export const TREE = 4, RIVER = 4, ROAD = 4, TREES_ACROSS = 14, TREES_DEEP = 11;
export const LAND = Object.freeze({ w: RIVER + TREES_ACROSS * TREE, d: TREES_DEEP * TREE + ROAD });
export const FIELD = Object.freeze({ x: 20, z: 18, w: 6, d: 6 }), MACHINE = Object.freeze({ x: 30, z: 18, w: 6, d: 6 });
const ROAD_Z = LAND.d - ROAD, NEAR = 2;                    // cells: this close is beside
const MIDDLE = Object.freeze({ x: 28, z: 21 });
export const treeAt = (i) => ({ x: RIVER + (i % TREES_ACROSS) * TREE, z: Math.floor(i / TREES_ACROSS) * TREE, w: TREE, d: TREE });
const TREES = Object.freeze(Array.from({ length: TREES_ACROSS * TREES_DEEP }, (_, i) => i));
// Open from the start: the clearing, a way down to the road, and a way over to the river.
const openAtFirst = (i) => { const c = i % TREES_ACROSS, r = Math.floor(i / TREES_ACROSS); return (c > 2 && c < 9 && r > 3 && r < 7) || (c === 6 && r > 6) || (r === 5 && c < 3); };
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.z < b.z + b.d && b.z < a.z + a.d;
/** Cells between two pieces of ground: 0 when they touch. Pure. */
const gap = (a, b) => Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w, a.z - b.z - b.d, b.z - a.z - a.d);
const off = (a, p) => Math.hypot(a.x + a.w / 2 - p.x, a.z + a.d / 2 - p.z);
/** The trees still standing, as numbers for `treeAt`. The same land every time a game is opened. Pure. */
export function standing(g) {
  const r = mulberry32((g.seed ^ 0x51ab3c7) >>> 0), share = eraById(g.era).woods, down = new Set(g.cut);
  return TREES.filter((i) => r() < share && !openAtFirst(i) && !down.has(i));
}
/** The next `n` trees to come down: those with open ground beside them, nearest to where somebody asked (`g.mark`) or to the camp. Pure. */
export function nextTrees(g, n) {
  const up = new Set(standing(g)), to = g.mark || MIDDLE, out = [];
  const reach = (i) => { const c = i % TREES_ACROSS; return i >= TREES.length - TREES_ACROSS || c === 0 || [c < TREES_ACROSS - 1 && i + 1, i - 1, i >= TREES_ACROSS && i - TREES_ACROSS, i + TREES_ACROSS].some((k) => k !== false && !up.has(k)); };
  while (out.length < n) {
    let best = null;
    for (const i of up) if (reach(i) && (best == null || off(treeAt(i), to) < off(treeAt(best), to))) best = i;
    if (best == null) break;
    out.push(best); up.delete(best);
  }
  return out;
}
/** The ground something stands on. `turn` 1: a quarter round. Pure. */
export function groundOf({ id, x, z, turn = 0 }) { const b = buildingById(id) || { w: TREE, d: TREE }; return turn ? { x, z, w: b.d, d: b.w } : { x, z, w: b.w, d: b.d }; }
/** What is in the way of putting `at` ({ id, x, z, turn }) down: 'edge', 'river', 'road', 'field', 'machine', 'building', 'trees', or null when it fits.
 *  Trees come last, since those can be cut. Pure. */
export function inTheWay(g, at, up = standing(g)) {
  const a = groundOf(at);
  if (a.x < 0 || a.z < 0 || a.x + a.w > LAND.w || a.z + a.d > LAND.d) return 'edge';
  if (a.x < RIVER) return 'river';
  if (a.z + a.d > ROAD_Z) return 'road';
  if (overlap(a, FIELD)) return 'field';
  if (overlap(a, MACHINE)) return 'machine';
  if ([...g.built, ...(g.making ? [g.making] : [])].some((b) => overlap(a, groundOf(b)))) return 'building';
  return up.some((i) => overlap(a, treeAt(i))) ? 'trees' : null;
}
/** What a piece of ground is beside: some of river, woods, road, field, machine. Pure. */
export function besides(g, at, up = standing(g)) {
  const a = groundOf(at);
  return [a.x - RIVER <= NEAR && 'river', up.some((i) => gap(a, treeAt(i)) <= NEAR) && 'woods', ROAD_Z - a.z - a.d <= NEAR && 'road', gap(a, FIELD) <= NEAR && 'field', gap(a, MACHINE) <= NEAR && 'machine'].filter(Boolean);
}
export const goodSpot = (g, at, up) => besides(g, at, up).includes(buildingById(at.id)?.likes);
/** A few places it fits, well apart: the ones it likes first, then the nearest to the camp. For one switch, and for where it starts. Pure. */
export function someSpots(g, id, { turn = 0, most = 8, trees = standing(g) } = {}) {
  // Where a corner may not go: each thing in the way, grown by the building's own size. The same answer as `inTheWay` on every cell, and far quicker.
  const all = [], { w, d } = groundOf({ id, x: 0, z: 0, turn }), no = new Uint8Array(LAND.w * LAND.d);
  for (const b of [FIELD, MACHINE, ...g.built.map(groundOf), ...(g.making ? [groundOf(g.making)] : []), ...trees.map(treeAt)])
    for (let z = Math.max(0, b.z - d + 1); z < Math.min(LAND.d, b.z + b.d); z++) no.fill(1, z * LAND.w + Math.max(0, b.x - w + 1), z * LAND.w + Math.min(LAND.w, b.x + b.w));
  for (let z = 0; z <= ROAD_Z - d; z++) for (let x = RIVER; x <= LAND.w - w; x++) { const at = { id, x, z, turn }; if (!no[z * LAND.w + x]) all.push({ at, far: off(groundOf(at), MIDDLE) - (goodSpot(g, at, trees) ? 1000 : 0) }); }
  all.sort((a, b) => a.far - b.far);
  const out = [];
  for (const { at } of all) { if (out.length >= most) break; if (!out.some((o) => overlap(groundOf(o), groundOf(at)))) out.push(at); }
  return out;
}

// WHAT MAY HAPPEN, said a season ahead. `when`: the seasons it can come in.
export const EVENTS = Object.freeze([
  { id: 'quiet', when: [0, 1, 2, 3], odds: 3, warn: 'Nothing much is expected.' },
  { id: 'dry', when: [0, 1], odds: 2, warn: 'It looks like a dry season. Farmers will grow half as much.' },
  { id: 'fine', when: [0, 1], odds: 2, warn: 'It looks like good growing weather. Farmers will grow half again as much.' },
  { id: 'storm', when: [1, 2, 3], odds: 2, warn: 'A storm is coming. It could carry off 4 wood.' },
  { id: 'mice', when: [2, 3], odds: 2, warn: 'There are mice about. Without a storehouse they will eat a quarter of the food.' },
  { id: 'cold', when: [3], odds: 2, warn: 'It will be a hard winter. Keeping warm will take twice the wood.' },
  { id: 'buyers', when: [0, 1, 2], odds: 2, warn: 'Traders are on the way. They will leave 2 food for each person making goods.' },
].map(Object.freeze));
const eventById = (id) => EVENTS.find((e) => e.id === id) || EVENTS[0];
export const warningOf = (g) => eventById(g.next).warn;

export const CARRY = Object.freeze([
  { id: 'seeds', label: 'A sack of food', does: 'Start with 6 more food.', gives: { food: 6 } },
  { id: 'wood', label: 'Good tools', does: 'Start with 6 more wood.', gives: { wood: 6 } },
  { id: 'goods', label: 'Things to trade', does: 'Start with 4 more goods.', gives: { goods: 4 } },
  { id: 'friend', label: 'A friend', does: 'Somebody from here comes with you.', gives: { people: 1 } },
  { id: 'plans', label: 'Better plans', does: 'The machine needs 2 fewer parts.', gives: { need: -2 } },
].map(Object.freeze));

/** This game's own luck for one moment of it: the same every time that moment is played, so a saved game cannot be drawn again for a better one. */
const luck = (g, salt) => mulberry32((Math.imul(g.seed ^ 0x9e3779b9, 31) + g.season * 1009 + salt) >>> 0);
function drawEvent(g, season) {
  const r = luck(g, 1), some = EVENTS.filter((e) => e.when.includes(season % 4));
  let at = r() * some.reduce((n, e) => n + e.odds, 0);
  return (some.find((e) => (at -= e.odds) < 0) || some[0]).id;
}
function drawOffers(g) {
  const r = luck(g, 2), left = BUILDINGS.map((b) => b.id).filter((id) => id === 'house' || !g.built.some((b) => b.id === id)), out = [];
  while (left.length && out.length < OFFERS) out.push(left.splice(Math.floor(r() * left.length), 1)[0]);
  return out;
}

/** A new landing. `carry`: what came along from the last one. Pure. */
export function newGame({ era = ERAS[0].id, seed = 1, level = 'regular', length = 'regular', carry = null, jumps = 0 } = {}) {
  const N = NUMBERS, gives = CARRY.find((c) => c.id === carry)?.gives || {}, L = LEVELS[level] ? level : 'regular', T = Object.hasOwn(LENGTHS, length) ? length : 'regular';
  const people = N.people + (gives.people || 0);
  const g = { v: 2, era: eraById(era).id, seed: seed >>> 0, level: L, length: T, jumps, season: 0, people, food: N.food + (gives.food || 0), wood: N.wood + (gives.wood || 0), goods: N.goods + (gives.goods || 0),
    parts: 0, need: Math.max(1, partsFor(L, T) + (gives.need || 0)), crop: 0, trust: N.trust, jobs: { farm: 3, gather: 2, build: 0, craft: 1, machine: 0, study: 0 }, known: [], study: null, built: [], making: null, cut: [], mark: null, offers: [], next: 'quiet', log: [], told: [], over: null };
  g.jobs.gather += people - N.people;
  g.next = drawEvent(g, 0); g.offers = drawOffers(g);
  return g;
}

const whole = (n) => Number.isFinite(n) && n >= 0;
const onLand = (p) => p && whole(p.x) && whole(p.z) && p.x < LAND.w && p.z < LAND.d;
/** A game from the first version, which had twelve numbered plots: everything built is kept, put where it fits, with trees cleared for it if they must be. Pure. */
function fromPlots(s) {
  const g = { ...s, v: 2, cut: [], mark: null, built: [], making: null };
  const put = (id) => {
    const at = someSpots(g, id, { most: 1 })[0] || someSpots(g, id, { most: 1, trees: [] })[0] || { id, x: RIVER, z: 0, turn: 0 };
    g.cut = [...g.cut, ...standing(g).filter((i) => overlap(groundOf(at), treeAt(i)))];
    return at;
  };
  for (const b of s.built) g.built.push(put(b.id));
  if (s.making) g.making = { ...put(s.making.id), left: s.making.left };
  return g;
}
/** A saved game, if it is one that can be played on; else null. Pure. */
export function readSaved(s) {
  if (!s || typeof s !== 'object' || ![1, 2].includes(s.v) || !ERAS.some((e) => e.id === s.era) || !LEVELS[s.level]) return null;
  if (!['season', 'people', 'food', 'wood', 'goods', 'parts', 'need', 'crop', 'trust', 'seed', 'jumps'].every((k) => whole(s[k]))) return null;
  if (s.jobs && s.jobs.study === undefined) s = { ...s, jobs: { ...s.jobs, study: 0 } };      // from before there was research
  if (!s.jobs || !JOB_IDS.every((j) => whole(s.jobs[j])) || working(s) > s.people) return null;
  const ok = (b) => b && buildingById(b.id) && (s.v === 1 || onLand(b));
  if (![s.built, s.offers, s.log, s.told].every(Array.isArray) || !s.built.every(ok) || (s.making && !(ok(s.making) && whole(s.making.left)))) return null;
  if (s.v === 2 && (!Array.isArray(s.cut) || !s.cut.every((i) => TREES.includes(i)) || (s.mark && !onLand(s.mark)))) return null;
  const known = Array.isArray(s.known) ? s.known.filter((id) => entryOf(s.era, id)) : [], study = s.study && entryOf(s.era, s.study.id) && whole(s.study.left) ? s.study : null;
  return structuredClone({ ...(s.v === 1 ? fromPlots(s) : s), known, study, offers: s.offers.filter(buildingById) });
}

export const working = (g) => JOB_IDS.reduce((n, j) => n + (g.jobs[j] || 0), 0);
export const idle = (g) => g.people - working(g);
export const has = (g, id) => g.built.some((b) => b.id === id);
export const seasonName = (g) => SEASONS[g.season % 4];
export const yearNo = (g) => Math.floor(g.season / 4) + 1;
/** How many seasons the battery lasts, from the start. A game saved before there were lengths is a regular one. Pure. */
export const seasonsIn = (g) => (LENGTHS[g.length] || LENGTHS.regular).seasons;
export const seasonsLeft = (g) => Math.max(0, seasonsIn(g) - g.season);
/** What the neighbors are owed this year. Pure. */
export const shareOf = (g) => NUMBERS.share + (yearNo(g) - 1) * NUMBERS.shareMore;

/** How many can farm at once. Pure. */
export const farmRoom = (g) => NUMBERS.fieldMost * (has(g, 'farm') ? 2 : 1);
/** The trees that come down this season as things stand. Pure. */
export const cutting = (g) => nextTrees(g, g.jobs.gather + (g.jobs.gather && has(g, 'sawmill') ? 1 : 0));
/** One more (+1) or fewer (-1) in a job. The same game back when it cannot be. Pure. */
export function setJob(g, job, by) {
  const to = (g.jobs[job] || 0) + by;
  if (job === 'study' && !treeOf(g.era)) return g;
  if (g.over || to < 0 || (by > 0 && idle(g) < by) || (job === 'farm' && to > farmRoom(g))) return g;
  return { ...g, jobs: { ...g.jobs, [job]: to } };
}
/** Start a building at { id, x, z, turn }. Its wood is used now. Pure. */
export function startBuilding(g, at) {
  const b = buildingById(at?.id);
  if (!b || g.over || g.making || !g.offers.includes(b.id) || g.wood < b.wood || inTheWay(g, at)) return g;
  return { ...g, wood: g.wood - b.wood, making: { id: b.id, x: at.x, z: at.z, turn: at.turn ? 1 : 0, left: Math.max(1, b.work - (goodSpot(g, at) ? 1 : 0) - helpOf(g, 'build')) }, offers: [] };
}
/** Cut toward this piece of ground from now on. Pure. */
export function markTrees(g, at) { const a = groundOf(at); return g.over || !onLand(at) ? g : { ...g, mark: { x: Math.round(a.x + a.w / 2), z: Math.round(a.z + a.d / 2) } }; }

/** What this season would bring as things stand, before trouble: for the numbers beside the jobs. Pure. */
export function expected(g) {
  const s = g.season % 4, j = g.jobs, N = NUMBERS;
  const crop = N.crop[s] ? j.farm * (N.crop[s] + (has(g, 'water') ? 1 : 0) + helpOf(g, 'grow') + (s === 0 ? helpOf(g, 'spring') : s === 1 ? helpOf(g, 'summer') : 0)) : 0;
  const trees = cutting(g).length, wood = trees * N.wood1 + (has(g, 'tools') ? Math.min(trees, j.gather) : 0), craft = Math.min(j.craft, g.wood + wood);
  const goods = craft * (has(g, 'workshop') ? 3 : 2) + (has(g, 'market') ? 1 : 0) + (craft ? helpOf(g, 'goods') : 0);
  const fixed = Math.min(j.machine, g.wood + wood - craft, g.goods + goods);
  return { crop, forage: j.gather * N.forage[s], wood, craft, goods, fixed, parts: fixed + (fixed ? (has(g, 'shed') ? 1 : 0) + helpOf(g, 'parts') : 0), study: j.study && g.study ? j.study + helpOf(g, 'study') : 0, eats: g.people, warm: s === 3 ? Math.ceil(g.people / N.warm) : 0 };
}

/** ONE SEASON. The game after it, with what happened in `told` and a line in `log`. Pure. */
export function season(before) {
  if (before.over) return before;
  const g = structuredClone(before), N = NUMBERS, era = eraById(g.era), s = g.season % 4, ev = g.next, told = [], start = { food: g.food };
  const harm = LEVELS[g.level].harm * (has(g, 'hall') ? 0.5 : 1), kept = helpOf(g, 'kept') ? 0.5 : 1, x = expected(g);
  // The fields.
  let crop = x.crop;
  if (ev === 'dry' && crop) { const lost = Math.round(crop * 0.5 * harm * (helpOf(g, 'dry') ? 0.5 : 1)); crop -= lost; told.push(`It was dry, and the field grew ${lost} less.`); }
  if (ev === 'fine' && crop) { const more = Math.round(crop * 0.5); crop += more; told.push(`The weather was kind, and the field grew ${more} more.`); }
  g.crop += crop;
  let came = x.forage;
  if (s === 2 && g.crop) { came += g.crop; told.push(`The harvest came in: ${g.crop} food, mostly ${era.crop}.`); g.crop = 0; }
  if (ev === 'buyers' && g.jobs.craft) { came += 2 * g.jobs.craft; told.push(`Traders stopped by and left ${2 * g.jobs.craft} food for the ${era.goods}.`); }
  g.food += came;
  // Wood, goods, and the machine. The wood is trees, and where they stood is open ground after.
  const down = cutting(g); g.cut.push(...down);
  if (down.length < g.jobs.gather) told.push('There are no more trees that anybody can get to.');
  g.wood += x.wood - x.craft - x.fixed; g.goods += x.goods - x.fixed; g.parts += x.parts;
  if (x.parts) told.push(`The machine has ${x.parts} more ${x.parts === 1 ? 'part' : 'parts'}.`);
  if (g.jobs.machine > x.fixed) told.push('Some people at the machine had no wood or goods to work with.');
  if (ev === 'storm') { const lost = Math.min(g.wood, Math.round(4 * harm * kept)); g.wood -= lost; told.push(lost ? `The storm carried off ${lost} wood.` : 'The storm found no wood to carry off.'); }
  // The building.
  if (g.making && g.jobs.build) {
    g.making.left -= g.jobs.build;
    if (g.making.left <= 0) {
      const { id, x: bx, z: bz, turn } = g.making; g.built.push({ id, x: bx, z: bz, turn }); g.making = null;
      told.push(`${nameIn(era, id)}: finished.`);
      if (id === 'house') { g.people += 2; told.push('Two people came to live with you.'); }
      if (id === 'hall') g.trust += 1;
    }
  }
  // What somebody is working out.
  if (x.study) {
    g.study.left -= x.study;
    if (g.study.left <= 0) { const e = entryOf(g.era, g.study.id); g.known = [...(g.known || []), e.id]; g.study = null; told.push(`Worked out: ${e.label.toLowerCase()}. ${e.does}`); }
  }
  // Mice before supper, then supper, then what will not keep.
  if (ev === 'mice' && !has(g, 'store')) { const lost = Math.round(g.food * 0.25 * harm * kept); g.food -= lost; if (lost) told.push(`Mice ate ${lost} food.`); }
  const ate = Math.min(g.food, before.people); g.food -= ate;
  let short = before.people - ate;
  if (s === 3) {
    const need = x.warm * (ev === 'cold' ? 2 : 1), burned = Math.min(g.wood, need); g.wood -= burned;
    if (burned < need) { short += need - burned; told.push('There was not enough wood to keep everybody warm.'); }
  }
  let spoiled = 0;
  if (!has(g, 'store') && g.food > N.keeps) { spoiled = Math.floor((g.food - N.keeps) / N.spoils); g.food -= spoiled; if (spoiled) told.push(`${spoiled} food spoiled, with nowhere to keep it.`); }
  // The neighbors' share, in goods first and then in food.
  let paid = 0;
  if (s === 2) {
    const owed = shareOf(g), inGoods = Math.min(g.goods, owed), inFood = Math.min(g.food, owed - inGoods);
    g.goods -= inGoods; g.food -= inFood; paid = inGoods + inFood;
    if (paid === owed) told.push(`The neighbors came for their share, ${owed}, and went home happy.`);
    else { g.trust -= 1; told.push(`The neighbors came for ${owed} and you had ${paid}. They trust you less now.`); }
  }
  // Going short: somebody goes to live with the neighbors.
  if (short) {
    const gone = Math.min(g.people, Math.max(1, Math.round((short / 3) * harm))); g.people -= gone;
    told.push(`There was not enough to go around, and ${gone === 1 ? 'one person' : `${gone} people`} went to live with the neighbors.`);
    for (const j of ['study', 'craft', 'machine', 'build', 'gather', 'farm']) while (working(g) > g.people && g.jobs[j]) g.jobs[j] -= 1;
  }
  g.log.push({ jobs: before.jobs, people: before.people, came, ate, lost: Math.max(0, start.food + came - ate - g.food), food: g.food, wood: g.wood, goods: g.goods, parts: g.parts });
  g.season += 1;
  if (g.parts >= g.need) g.over = 'away';
  else if (g.people < 2 || g.trust <= 0) g.over = 'stayed';
  else if (g.season >= seasonsIn(g)) g.over = 'flat';
  g.next = drawEvent(g, g.season);
  if (!g.making) g.offers = drawOffers(g);
  g.told = told.length ? told : ['A quiet season.'];
  return g;
}

export const ENDINGS = Object.freeze({
  away: { title: 'It works!', words: 'The machine hums, the lights come on, and you are ready to go. What will you take with you?' },
  stayed: { title: 'You are staying', words: 'There are not enough of you left to run a camp. The neighbors make room, and before long you are neighbors too.' },
  flat: { title: 'The battery is flat', words: 'Three years was as long as it would last. The machine will not start now, but you have a home here, and people who know your names.' },
});

/** What was happening in the world: a line a season from the research, nearest first, and round again when there are no more. `all`: history_hub.js `historyItems`. Facts only. Pure. */
export function newsFor(all, year, n, { nowYear = new Date().getFullYear() } = {}) {
  const reach = Math.max(50, (nowYear - year) * 0.1);       // the same "about then" as history_hub.js alsoThen
  const near = all.filter((x) => x.e && x.item.kind === 'fact').map((x) => ({ item: x.item, off: Math.max(0, x.e.a - year, year - x.e.b) })).filter((x) => x.off <= reach).sort((p, q) => p.off - q.off);
  return near.length ? near[n % near.length].item : null;
}
