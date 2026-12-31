// stranded_world.js — A WORLD FOR STRANDED IN TIME: what is in one, what each part may do, and whether one can be played (row 2.881). No DOM, and no rules: those are stranded.js.
//
// Mike, 2026-12-28: "maybe you could just have two versions of it, like a historical one where you go through time or whatever, and then just a sort of like ... a fantasy version".
// One game, and what changes is the list it is given: `ctx.givenWorld`, or the historical one (stranded_history.js) when there is none.
//
//   A WORLD { schema, id, name, about, intro, real, goal, start, places, jobs, buildings, troubles, research, carry, endings }, plain JSON. stranded_history.js shows one of everything.
//     Things are kept by id, a letter first, and `order` says which comes first: nothing goes by the order of the keys. `real`: false when it is made up, and then no history is shown.
//   WHAT A THING DOES is `gives`, from the lists below, with a number. FOR a fixed set: anybody's world can be played, checked, and read out, and nothing in one is code. AGAINST: a new kind
//   of help has to be written here first.
//
// TWO CHECKS, as in maker_lists.js. `shape`: could it be shown at all; if not, `world` is null. The full one: why it can't be played yet, in words. That is said, and it is kept anyway.
import { STRANDED_BUILDINGS } from './stranded_buildings.js';
import { HISTORY_WORLD } from './stranded_history.js';
import { SKYBOAT_WORLD } from './stranded_skyboat.js';

export const WORLD_SCHEMA = 'nimrod.stranded.v1';
export const WORLD_MOST = 100000;     // letters, as the Game Maker's SET_MOST (maker_project.js), so one can be kept there
const set = (rows) => Object.freeze(Object.fromEntries(rows.map(([id, label, least, most]) => [id, Object.freeze({ label, least, most })])));
// THE MOST OF EACH IS A GUESS: a few times what the historical world uses, so there is room to play, and one thing can't win a game by itself.
/** What a building, or something worked out, can do. */
export const EFFECTS = set([
  ['grow', 'More food from each farmer in spring, summer, and fall', 1, 5], ['spring', 'More food from each farmer in spring', 1, 5], ['summer', 'More food from each farmer in summer', 1, 5],
  ['room', 'Room for more farmers', 1, 12], ['trees', 'More trees cut each season somebody gathers', 1, 5], ['wood', 'More wood from each person gathering', 1, 5],
  ['craft', 'More goods from each wood', 1, 5], ['goods', 'More goods each season somebody makes goods', 1, 8], ['trade', 'Goods every season', 1, 8],
  ['parts', 'More parts each season somebody works on the machine', 1, 4], ['study', 'Studying goes faster', 1, 4], ['build', 'Less work for every building', 1, 3],
  ['keeps', 'Food keeps, and is safe', 1, 1], ['calm', 'All trouble does half the harm', 1, 1], ['dry', 'A bad season in the fields does half the harm', 1, 1], ['kept', 'Losing wood or food does half the harm', 1, 1],
  ['people', 'People come to live with you, once', 1, 6], ['trust', 'The neighbors trust you more, once', 1, 3],
]);
/** What a trouble can do: one thing each, because there is one line that says how it went. */
export const TROUBLE_EFFECTS = set([
  ['crop', 'Changes what the fields grow, in percent', -100, 100], ['wood', 'Wood that is lost', 1, 20], ['food', 'Food that is lost, in percent, unless it is kept safe', 1, 100],
  ['warm', 'Times as much wood to keep warm', 2, 4], ['buys', 'Food for each person making goods', 1, 6],
]);
/** What somebody can take along to the next place. */
export const CARRY_EFFECTS = set([['food', 'More food', 1, 30], ['wood', 'More wood', 1, 30], ['goods', 'More goods', 1, 30], ['people', 'More people', 1, 4], ['need', 'Fewer parts to make', -6, -1]]);
export const START = set([['people', 'People', 2, 20], ['food', 'Food', 0, 99], ['wood', 'Wood', 0, 99], ['goods', 'Goods', 0, 99]]);
export const BESIDE = Object.freeze(['river', 'woods', 'road', 'field', 'machine']);
export const LOOKS = Object.freeze(Object.keys(STRANDED_BUILDINGS));
/** Whose shapes the buildings are drawn in: the historical places, which each have their own (stranded_buildings.js). */
export const PLACE_LOOKS = Object.freeze(Object.keys(HISTORY_WORLD.places));
const JOB_IDS = Object.keys(HISTORY_WORLD.jobs), ENDS = Object.keys(HISTORY_WORLD.endings);
export const TEXT = Object.freeze({ name: 60, place: 80, does: 160, about: 400, intro: 600 });     // letters: a button, a line, and what fits beside the map without much scrolling
export const COUNT = Object.freeze({ places: 24, buildings: 30, troubles: 20, research: 20, carry: 8 });  // ARGUED: more is a long way to go through with one switch. A guess

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const okId = (id) => /^[a-z][\w-]{0,39}$/i.test(id) && !(id in Object.prototype);
const lists = new WeakMap();
/** A part of a world as a list, each with its `id`, in order. The same list every time it is asked for. Pure. */
export function inOrder(part) {
  if (!part) return [];
  if (!lists.has(part)) lists.set(part, Object.freeze(Object.entries(part).map(([id, x]) => Object.freeze({ id, ...x })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.id < b.id ? -1 : 1))));
  return lists.get(part);
}
const deep = (v) => { if (v && typeof v === 'object') { Object.values(v).forEach(deep); Object.freeze(v); } return v; };
export const HISTORY = deep(HISTORY_WORLD), SKYBOAT = deep(SKYBOAT_WORLD);
/** The ones that come with the game, first the one somebody new gets. */
export const OUR_WORLDS = Object.freeze([HISTORY, SKYBOAT]);
/** The world a game is in: its own copy, or the historical one, which is never copied, so that a fact put right is right in every camp. Pure. */
export const worldOf = (g) => g?.world || HISTORY;

class Bad extends Error {}
/** Is it a world? { world, problems, advice }. `world` is null only when it could not be shown; `shape`: ask only that. The world given back is a clean copy. Pure. */
export function checkWorld(raw, { shape = false } = {}) {
  const no = (why) => { throw new Bad(why); };
  const text = (v, most, what) => { const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : ''; return t || no(`${what} needs some words.`); };
  const maybe = (v, most) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '');
  const num = (v, least, most, what) => (Number.isInteger(v) && v >= least && v <= most ? v : no(`${what} has to be a whole number from ${least} to ${most}.`));
  const gives = (v, from, what) => Object.fromEntries(Object.entries(obj(v) || {}).map(([k, n]) => (Object.hasOwn(from, k) ? [k, num(n, from[k].least, from[k].most, `“${from[k].label}” for ${what}`)] : no(`${what} does something this game can't do.`))));
  const part = (v, most, what, f) => {
    if (!obj(v)) return no(`The ${what} are missing.`);
    const all = Object.entries(v); if (all.length > most) return no(`There can be ${most} ${what} at most.`);
    return Object.fromEntries(all.map(([id, x], i) => { if (!okId(id) || !obj(x)) no(`One of the ${what} is not right.`); return [id, { order: Number.isFinite(x.order) ? x.order : (i + 1) * 10, ...f(x, id) }]; }));
  };
  let w;
  try {
    if (!obj(raw) || raw.schema !== WORLD_SCHEMA) no('That is not a world for this game.');
    const real = raw.real === true, label = (x, what) => text(x.label, TEXT.name, what);
    const buildings = part(raw.buildings, COUNT.buildings, 'buildings', (x) => { const l = label(x, 'A building');
      if (!LOOKS.includes(x.look)) no(`${l} needs a drawing.`); if (!BESIDE.includes(x.likes)) no(`${l} needs something to stand beside.`);
      return { label: l, does: text(x.does, TEXT.does, `What ${l} does`), wood: num(x.wood, 0, 30, `Wood for ${l}`), work: num(x.work, 1, 12, `Work for ${l}`), likes: x.likes, look: x.look, gives: gives(x.gives, EFFECTS, l), ...(x.again === true ? { again: true } : {}) }; });
    const places = part(raw.places, COUNT.places, 'places', (x) => { const l = text(x.place, TEXT.place, 'A place');
      if (!Array.isArray(x.colors) || x.colors.length !== 3 || !x.colors.every((c) => /^#[0-9a-f]{6}$/i.test(c))) no(`${l} needs three colors.`);
      if (!PLACE_LOOKS.includes(x.look)) no(`${l} needs a way to build.`); if (!(x.woods >= 0 && x.woods <= 1)) no(`${l} needs to say how much of it is woods.`);
      if (Object.keys(obj(x.names) || {}).some((id) => !Object.hasOwn(buildings, id))) no(`${l} has its own name for a building that is not there.`);
      if (real && !Number.isInteger(x.year)) no(`${l} needs a year.`);
      return { place: l, about: text(x.about, TEXT.about, `A line about ${l}`), crop: text(x.crop, TEXT.name, `What grows in ${l}`), goods: text(x.goods, TEXT.name, `What people make in ${l}`), colors: [...x.colors], look: x.look, woods: x.woods,
        names: Object.fromEntries(Object.entries(obj(x.names) || {}).map(([id, v]) => [id, text(v, TEXT.name, 'A name')])), ...(real ? { year: x.year, when: text(x.when, TEXT.name, `When ${l} is`), ...(maybe(x.page, 120) ? { page: maybe(x.page, 120) } : {}) } : {}) }; });
    const troubles = part(raw.troubles, COUNT.troubles, 'troubles', (x) => { const warn = text(x.warn, TEXT.does, 'A trouble'), does = gives(x.gives, TROUBLE_EFFECTS, 'A trouble');
      if (Object.keys(does).length > 1) no('A trouble can do one thing.'); if (!Array.isArray(x.when) || !x.when.every((s) => [0, 1, 2, 3].includes(s))) no('A trouble needs to say which seasons it comes in.');
      return { warn, when: [...new Set(x.when)].sort(), odds: num(x.odds, 1, 20, 'How likely a trouble is'), gives: does, ...(maybe(x.said, TEXT.does) ? { said: maybe(x.said, TEXT.does) } : {}), ...(maybe(x.none, TEXT.does) ? { none: maybe(x.none, TEXT.does) } : {}) }; });
    const research = Object.fromEntries(Object.entries(obj(raw.research) || {}).map(([place, all]) => { if (!Object.hasOwn(places, place)) no('There is something to work out in a place that is not there.');
      return [place, part(all, COUNT.research, 'things to work out', (x) => { const l = label(x, 'Something to work out');
        for (const n of Array.isArray(x.needs) ? x.needs : []) if (!Object.hasOwn(all, n) && !Object.hasOwn(buildings, n)) no(`${l} needs something that is not there.`);
        if (real && x.year !== undefined && !Number.isInteger(x.year)) no(`${l} needs a year.`);
        return { label: l, does: text(x.does, TEXT.does, `What ${l} does`), wood: num(x.wood ?? 0, 0, 30, `Wood for ${l}`), goods: num(x.goods ?? 0, 0, 30, `Goods for ${l}`), work: num(x.work, 1, 12, `Work for ${l}`), needs: [...(Array.isArray(x.needs) ? x.needs : [])], gives: gives(x.gives, EFFECTS, l),
          ...(real && Number.isInteger(x.year) ? { year: x.year, when: text(x.when, TEXT.name, `When ${l} was`), ...(maybe(x.fact, 120) ? { fact: maybe(x.fact, 120) } : {}) } : {}) }; })]; }));
    w = { schema: WORLD_SCHEMA, id: okId(raw.id || '') ? raw.id : 'mine', name: text(raw.name, TEXT.name, 'The world'), about: maybe(raw.about, TEXT.about), goal: { name: text(raw.goal?.name, TEXT.name, 'What is being mended'), label: text(raw.goal?.label, TEXT.name, 'What is being mended'), broken: text(raw.goal?.broken, TEXT.does, 'What is being mended'), power: text(raw.goal?.power, TEXT.does, 'What runs out') }, intro: text(raw.intro, TEXT.intro, 'How the world starts'), real,
      start: Object.fromEntries(Object.entries(START).map(([k, s]) => [k, num(raw.start?.[k], s.least, s.most, `${s.label} at the start`)])), places,
      jobs: Object.fromEntries(JOB_IDS.map((id) => [id, { label: text(raw.jobs?.[id]?.label, TEXT.name, 'A job'), does: text(raw.jobs?.[id]?.does, TEXT.does, 'What a job does') }])), buildings, troubles, research,
      carry: part(raw.carry ?? {}, COUNT.carry, 'things to take along', (x) => { const l = label(x, 'Something to take along'); return { label: l, does: text(x.does, TEXT.does, `What ${l} does`), gives: gives(x.gives, CARRY_EFFECTS, l) }; }),
      endings: Object.fromEntries(ENDS.map((id) => [id, { title: text(raw.endings?.[id]?.title, TEXT.name, 'An ending'), words: text(raw.endings?.[id]?.words, TEXT.about, 'An ending') }])) };
    if (JSON.stringify(w).length > WORLD_MOST) no('This world is too big to keep.');
  } catch (err) { if (!(err instanceof Bad)) throw err; return { world: null, problems: [err.message], advice: [] }; }
  return shape ? { world: w, problems: [], advice: [] } : { world: w, ...playable(w) };
}
function playable(w) {
  const problems = [], advice = [], builds = inOrder(w.buildings), troubles = inOrder(w.troubles);
  if (!Object.keys(w.places).length) problems.push('It needs a place to land.');
  if (!builds.length) problems.push('It needs something to build.'); else if (builds.length < 3) advice.push('With fewer than three buildings, there is not much to choose from.');
  for (const [s, name] of ['spring', 'summer', 'fall', 'winter'].entries()) if (!troubles.some((t) => t.when.includes(s))) advice.push(`Nothing ever happens in ${name}.`);
  if (troubles.length && troubles.every((t) => Object.keys(t.gives).length && !(t.gives.crop > 0) && !t.gives.buys)) advice.push('There is trouble every season, and never a quiet one.');
  for (const [place, all] of Object.entries(w.research)) {
    const got = new Set(Object.keys(w.buildings)); let more = true;
    while (more) { more = false; for (const [id, e] of Object.entries(all)) if (!got.has(id) && e.needs.every((n) => got.has(n))) { got.add(id); more = true; } }
    for (const [id, e] of Object.entries(all)) if (!got.has(id)) problems.push(`In ${w.places[place].place}, nobody could ever work out ${e.label.toLowerCase()}, because what it needs comes after it.`);
  }
  if (!w.goal.power.includes('{n}')) advice.push('What runs out doesn’t say how long is left. Put {n} where the number of seasons goes.');
  if (!Object.keys(w.carry).length) advice.push('There is nothing to take along when somebody gets away.');
  return { problems, advice };
}
