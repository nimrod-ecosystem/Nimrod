// maker_stranded.js — A WORLD FOR STRANDED IN TIME, TAKEN APART: its places, buildings, troubles, and what can be worked out (row 2.881). One of the kinds in maker_lists.js, which
// says what the shape is; maker_brick.js is the pattern. What a world is, and whether one is right, is stranded_world.js.
//
// REAL HISTORY STAYS AS IT WAS CHECKED. While a world says it is real, its places and inventions can be taken out and their costs changed, but not reworded or added to: the game would tell
// somebody that it really happened. "Make it a made-up world" opens all of it, and takes the dates away. AGAINST: one more press before changing a name.
import { BESIDE, CARRY_EFFECTS, EFFECTS, HISTORY, LOOKS, OUR_WORLDS, START, TEXT, TROUBLE_EFFECTS, checkWorld, inOrder } from './stranded_world.js';
import { STRANDED_BUILDINGS } from './stranded_buildings.js';

export const WORLDS_ROW = 'stranded_worlds', WORLD_KEY = 'world_';
const SEASONS = ['spring', 'summer', 'fall', 'winter'];
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const edit = (w, f) => { const x = structuredClone(w); f(x); return x; };
const opt = (value, label = String(value)) => ({ value: String(value), label });
const freeId = (base, taken) => { let n = 1; while (Object.hasOwn(taken, `${base}${n}`)) n += 1; return `${base}${n}`; };
const last = (part) => Math.max(0, ...Object.values(part).map((x) => x.order)) + 10;
const and = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')}${l.length > 2 ? ',' : ''} and ${l.at(-1)}`);

// KEPT HERE: it is what the Module Maker shows of a world, through maker_lists.js. The world itself is stranded_world.js.
function worldParts(w) {
  // `at` finds the thing in a copy, so one box or press is one change.
  const words = (label, at, k, most, long) => ({ label, v: at(w)[k] || '', most, long, set: (v) => edit(w, (x) => { at(x)[k] = v; }) });
  const number = (label, at, k) => ({ label, v: at(w)[k], number: true, set: (v) => edit(w, (x) => { at(x)[k] = Number(v); }) });
  const doesWords = (gives, from) => { const l = Object.entries(gives).map(([k, n]) => (from[k].least === from[k].most ? from[k].label : `${from[k].label}: ${n}`)); return l.length ? `${l.join('. ')}.` : 'It does nothing yet.'; };
  /** Presses that change what something does. `one`: it can do one thing. */
  const doing = (at, from, one = false) => {
    const now = at(w).gives, more = Object.keys(from).filter((k) => one || !Object.hasOwn(now, k));
    const give = (k, n) => edit(w, (x) => { if (one) at(x).gives = {}; at(x).gives[k] = n; });
    return [more.length && { label: one ? 'Does something else' : 'Does more', title: 'What does it do?', options: () => more.map((k) => opt(k, from[k].label)), go: (k) => (from[k].least === from[k].most ? give(k, from[k].least)
      : { title: `${from[k].label}: how much?`, options: () => steps(from[k]).map((n) => opt(n)), go: (n) => give(k, Number(n)) }) },
    Object.keys(now).length && { label: 'Does less', title: 'What should it not do?', options: () => Object.keys(now).map((k) => opt(k, from[k].label)), go: (k) => edit(w, (x) => { delete at(x).gives[k]; }) }];
  };
  // Every number is a long way to go with one switch, so a wide range is offered in about twenty steps.
  const steps = ({ least, most }) => { const by = Math.max(1, Math.round((most - least) / 20)), l = []; for (let n = least; n <= most; n += by) if (n) l.push(n); return l.at(-1) === most ? l : [...l, most]; };
  const like = (at) => ({ label: 'Build it like', title: 'Whose colors and way of building?', options: () => inOrder(HISTORY.places).map((p) => opt(p.id, p.place)), go: (id) => edit(w, (x) => { at(x).look = id; at(x).colors = [...HISTORY.places[id].colors]; }) });
  const parts = [{ title: 'The world', rows: [
    { say: [words('Its name', (x) => x, 'name', TEXT.name)], acts: [] }, { say: [words('One line about it', (x) => x, 'about', TEXT.about, true)], acts: [] }, { say: [words('How it starts', (x) => x, 'intro', TEXT.intro, true)], acts: [] },
    { say: [w.real ? 'This is real history, so its places and inventions keep the words that were checked.' : 'This is a made-up world, so no dates or history are shown.'], acts: [w.real && { label: 'Make it a made-up world', go: () => edit(w, (x) => { x.real = false; }) }] },
    // What the parts are for. Real history keeps its time machine, as it keeps its other words.
    ...(w.real ? [] : [{ say: [words('What needs new parts', (x) => x.goal, 'name', TEXT.name), words('Its name on the map', (x) => x.goal, 'label', TEXT.name)], acts: [] },
      { say: [words('What went wrong', (x) => x.goal, 'broken', TEXT.does), words('What runs out. {n} is how many more seasons', (x) => x.goal, 'power', TEXT.does)], acts: [] }]),
    { say: ['A camp starts with', ...Object.keys(START).map((k) => number(START[k].label, (x) => x.start, k))], acts: [] }] }];
  for (const p of inOrder(w.places)) {
    const at = (x) => x.places[p.id], tree = w.research[p.id], rows = [w.real ? { say: [`${p.when}. ${p.about}`], acts: [] } : { say: [words('Its name', at, 'place', TEXT.place)], acts: [like(at)] }];
    if (!w.real) rows.push({ say: [words('About it', at, 'about', TEXT.about, true)], acts: [] }, { say: [words('What grows there', at, 'crop', TEXT.name), words('What people make there', at, 'goods', TEXT.name)], acts: [] });
    rows.push({ say: [`${Math.round(p.woods * 100)}% of it starts as woods.`], acts: [{ label: 'More or less woods', title: 'How much of it is woods?', options: () => [0, 0.2, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((n) => opt(n, `${n * 100}%`)), go: (n) => edit(w, (x) => { at(x).woods = Number(n); }) },
      { label: 'Take this place away', go: () => edit(w, (x) => { delete x.places[p.id]; delete x.research[p.id]; }) }] });
    for (const e of inOrder(tree)) {
      const one = (x) => x.research[p.id][e.id], nameOf = (id) => tree[id]?.label || w.buildings[id]?.label, free = [...Object.keys(tree).filter((id) => id !== e.id), ...Object.keys(w.buildings)].filter((id) => !e.needs.includes(id));
      rows.push({ say: [...(w.real ? [`To work out: ${e.label}${e.when ? ` (${e.when})` : ''}.`] : [words('To work out', one, 'label', TEXT.name)]), words('What it says it does', one, 'does', TEXT.does), doesWords(e.gives, EFFECTS), number('Wood', one, 'wood'), number('Goods', one, 'goods'), number('Seasons of work', one, 'work'), e.needs.length ? `First: ${and(e.needs.map(nameOf))}.` : ''].filter(Boolean),
        acts: [...doing(one, EFFECTS), free.length && { label: 'Something first', title: `What comes before ${e.label.toLowerCase()}?`, options: () => free.map((id) => opt(id, nameOf(id))), go: (id) => edit(w, (x) => one(x).needs.push(id)) },
          e.needs.length && { label: 'Not that first', title: 'What does it not need?', options: () => e.needs.map((id) => opt(id, nameOf(id))), go: (id) => edit(w, (x) => { one(x).needs = e.needs.filter((n) => n !== id); }) },
          { label: 'Take this away', go: () => edit(w, (x) => { delete x.research[p.id][e.id]; for (const o of Object.values(x.research[p.id])) o.needs = o.needs.filter((n) => n !== e.id); }) }] });
    }
    if (!w.real) rows.push({ say: [], acts: [{ label: 'Something new to work out', go: () => edit(w, (x) => { const all = (x.research[p.id] ||= {}); all[freeId('idea', { ...all, ...x.buildings })] = { order: last(all), label: 'A new idea', does: 'Each farmer grows 1 more in spring.', wood: 1, goods: 0, work: 2, needs: [], gives: { spring: 1 } }; }) }] });
    parts.push({ title: p.place, rows });
  }
  if (!w.real) parts.push({ title: 'More places', rows: [{ say: [], acts: [{ label: 'New place', title: 'Built like where?', options: () => inOrder(HISTORY.places).map((p) => opt(p.id, p.place)), go: (id) => edit(w, (x) => {
    x.places[freeId('place', x.places)] = { order: last(x.places), place: 'A new place', about: 'What is it like here?', crop: 'wheat', goods: 'cloth', colors: [...HISTORY.places[id].colors], look: id, names: {}, woods: 0.7 }; }) }] }] });
  parts.push({ title: 'The buildings', rows: [...inOrder(w.buildings).map((b) => { const at = (x) => x.buildings[b.id]; return {
    say: [words('Its name', at, 'label', TEXT.name), words('What it says it does', at, 'does', TEXT.does), doesWords(b.gives, EFFECTS), number('Wood', at, 'wood'), number('Seasons of work', at, 'work'), `Quicker to build beside the ${b.likes}. It looks like: ${STRANDED_BUILDINGS[b.look].label.toLowerCase()}.`],
    acts: [...doing(at, EFFECTS), { label: 'Beside something else', title: 'Where does it go up quicker?', options: () => BESIDE.map((k) => opt(k, `Beside the ${k}`)), go: (k) => edit(w, (x) => { at(x).likes = k; }) },
      { label: 'Another look', title: 'What does it look like?', options: () => LOOKS.map((k) => opt(k, STRANDED_BUILDINGS[k].label)), go: (k) => edit(w, (x) => { at(x).look = k; }) },
      { label: b.again ? 'Only one of these' : 'More than one of these', go: () => edit(w, (x) => { if (b.again) delete at(x).again; else at(x).again = true; }) },
      { label: 'Take this away', go: () => edit(w, (x) => { delete x.buildings[b.id]; for (const p of Object.values(x.places)) delete p.names[b.id]; for (const all of Object.values(x.research)) for (const e of Object.values(all)) e.needs = e.needs.filter((n) => n !== b.id); }) }] }; }),
  { say: [], acts: [{ label: 'New building', title: 'What does it look like?', options: () => LOOKS.map((k) => opt(k, STRANDED_BUILDINGS[k].label)), go: (look) => edit(w, (x) => { const taken = { ...x.buildings, ...Object.assign({}, ...Object.values(x.research)) };
    x.buildings[freeId('building', taken)] = { order: last(x.buildings), label: 'A new building', does: 'Brings 1 of the goods every season.', wood: 4, work: 3, likes: 'road', look, gives: { trade: 1 } }; }) }] }] });
  parts.push({ title: 'What may happen', rows: [...inOrder(w.troubles).map((t) => { const at = (x) => x.troubles[t.id], not = [0, 1, 2, 3].filter((s) => !t.when.includes(s)); return {
    say: [words('Said a season ahead', at, 'warn', TEXT.does), doesWords(t.gives, TROUBLE_EFFECTS), ...(Object.keys(t.gives).length && !t.gives.warm ? [words('How it went. {n} is how much', at, 'said', TEXT.does)] : []), number('How likely', at, 'odds'), t.when.length ? `It can come in ${and(t.when.map((s) => SEASONS[s]))}.` : 'It never comes.'],
    acts: [...doing(at, TROUBLE_EFFECTS, true), not.length && { label: 'In another season too', title: 'When else?', options: () => not.map((s) => opt(s, SEASONS[s])), go: (s) => edit(w, (x) => at(x).when.push(Number(s))) },
      t.when.length && { label: 'Not in a season', title: 'When does it not come?', options: () => t.when.map((s) => opt(s, SEASONS[s])), go: (s) => edit(w, (x) => { at(x).when = t.when.filter((n) => n !== Number(s)); }) },
      { label: 'Take this away', go: () => edit(w, (x) => { delete x.troubles[t.id]; }) }] }; }),
  { say: [], acts: [{ label: 'Something new', go: () => edit(w, (x) => { x.troubles[freeId('trouble', x.troubles)] = { order: last(x.troubles), when: [0, 1, 2], odds: 2, warn: 'It looks like good growing weather.', said: 'The field grew {n} more.', gives: { crop: 25 } }; }) }] }] });
  parts.push({ title: 'The jobs', rows: Object.keys(w.jobs).map((id) => ({ say: [words('Its name', (x) => x.jobs[id], 'label', TEXT.name), words('What it says it does', (x) => x.jobs[id], 'does', TEXT.does)], acts: [] })) });
  parts.push({ title: 'What can be taken along', rows: [...inOrder(w.carry).map((c) => { const at = (x) => x.carry[c.id]; return { say: [words('Its name', at, 'label', TEXT.name), words('What it says it does', at, 'does', TEXT.does), doesWords(c.gives, CARRY_EFFECTS)],
    acts: [...doing(at, CARRY_EFFECTS), { label: 'Take this away', go: () => edit(w, (x) => { delete x.carry[c.id]; }) }] }; }),
  { say: [], acts: [{ label: 'Something new', go: () => edit(w, (x) => { x.carry[freeId('thing', x.carry)] = { order: last(x.carry), label: 'Something else', does: 'Start with 2 more food.', gives: { food: 2 } }; }) }] }] });
  parts.push({ title: 'The endings', rows: [['away', 'When they make every part'], ['stayed', 'When too few are left'], ['flat', 'When time runs out']].map(([id, when]) => ({ say: [`${when}:`, words('Its name', (x) => x.endings[id], 'title', TEXT.name), words('What it says', (x) => x.endings[id], 'words', TEXT.about, true)], acts: [] })) });
  return parts.map((p) => ({ ...p, rows: p.rows.map((r) => ({ ...r, acts: r.acts.filter(Boolean) })) }));
}

export const STRANDED_WORLDS = {
  noun: 'world', row: WORLDS_ROW,
  about: 'A world is places, buildings, and what may happen there.',
  async all(row) {
    const own = Object.entries(obj(row)).filter(([k, v]) => k.startsWith(WORLD_KEY) && typeof v?.world?.name === 'string').sort((a, b) => (Number(b[1].updated) || 0) - (Number(a[1].updated) || 0));
    return [...OUR_WORLDS.map((x) => ({ name: x.name, list: x })), ...own.map(([, v]) => ({ name: v.world.name.slice(0, TEXT.name), list: v.world }))];
  },
  shape: (raw) => { const r = checkWorld(raw, { shape: true }); return { list: r.world, why: r.problems[0] || '' }; },
  wrong: (w) => { const { problems, advice } = checkWorld(w); return { problems, advice }; },
  parts: worldParts,
  given: (w) => ({ givenWorld: w }),
  keep: (w, id, now) => ({ [WORLD_KEY + id]: { world: structuredClone(w), updated: Math.round(now) } }), kept: 'It is with your worlds for Stranded in Time now.', keepLabel: 'Keep it with my worlds',
};
