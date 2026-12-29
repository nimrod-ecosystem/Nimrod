// maker_names.js — A NAME ANYTHING IN A MADE MODULE CAN CALL (row 2.894). Mike, 2026-12-29: "you could create custom verbs ... this function is
// called rewind, and then anything throughout the whole node tree that calls rewind in that ends up being that function, so you don't have to wire
// it 1,000 times".
//
// CHECKED FIRST (register.py --find verb wire call name): actions.js has verbs, links.js and link_runner.js carry a wire, maker_project.js keeps a
// project's wires. So a name is only a SPOT IN THE MIDDLE that those same wires end on and start from:
//
//   names: { rewind: { label: 'Rewind' } }
//   wires: [ { from: <the tape's button>, to: { instance: 'names', port: 'rewind' } },        something calls it
//            { from: { instance: 'names', port: 'rewind' }, to: <the tape, back> } ]          what it does. More than one happen in the wires' order
//
// ONE ADDRESS FOR ITS IN AND ITS OUT, so a call goes straight through with the path it came by, and nothing has to pass it on. That is how
// link_runner.js can see two names that call each other, and stop: each happens once for one press.
//
//   A name: { label, in?: '<group id>', verb?: '<one of ANSWERS>' }. Its id never changes, so a new label breaks no wire.
//   `in` is the group it was made in. `findName` looks there first, then outward, so a tape player with a Rewind of its own keeps it inside a game.
//
// A NAME NIMROD HAS ALREADY. actions.js refuses a custom verb that is called what a shipped one is, so nobody can change what a person's Next
// button means everywhere. Here it is not refused: a name `rewind` says what Rewind does IN THIS MODULE (`answers`), and then the voice phrase, the
// bar's own Rewind, and a switch bound to it all work. NOT FOR next, prev, select, back, or menu: one switch walks a module with those, and a
// module that took them could leave somebody stuck in it. One called "Next" is only a name.
import { VERBS, MEDIA_VERBS, ACTION_VERBS, MASTER_VERBS } from './actions.js';
import { normalizePort, linkTopic, wrapValue } from './links.js';

export const NAMES = 'names';           // the instance its wires use, beside maker_project.js DAY
export const NAMES_MAX = 60;            // the most wires a project may have is 200, and a name with fewer than two or three is not worth having. A guess
export const NAME_LONG = 40;            // letters: it has to fit on a button
const WALK = ['next', 'prev', 'select', 'back', 'menu', 'close'];
/** The shipped verbs a made module may answer: [{ id, label }]. */
export const ANSWERS = Object.freeze([...MEDIA_VERBS, ...ACTION_VERBS, ...VERBS]
  .filter((v) => !WALK.includes(v.id) && !MASTER_VERBS.includes(v.id)).map((v) => Object.freeze({ id: v.id, label: v.label })));
const ID = /^[a-z][a-z0-9-]{0,29}$/, GROUP = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const answer = (id) => ANSWERS.some((v) => v.id === id);
const own = (o, k) => (isObj(o) && Object.hasOwn(o, k) ? o[k] : null);

/** Words for a button or a name, made safe. Pure. */
export const cleanLabel = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_LONG).trim() : '');
/** An id made from words, not one of `taken`. Pure. */
export function idFrom(words, taken = [], or = 'name') {
  const base = String(words || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '').slice(0, 24).replace(/-+$/, '') || or;
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

/** A project's `names`, from anywhere, made safe: always an object. One that can't be a name is left out. Pure. */
export function cleanNames(raw) {
  const out = {};
  for (const [id, v] of Object.entries(isObj(raw) ? raw : {})) {
    if (Object.keys(out).length >= NAMES_MAX) break;
    if (!ID.test(id) || !isObj(v)) continue;
    const group = typeof v.in === 'string' && GROUP.test(v.in) ? v.in : '';
    out[id] = { label: cleanLabel(v.label) || id, ...(group ? { in: group } : {}), ...(typeof v.verb === 'string' && v.verb !== id && answer(v.verb) ? { verb: v.verb } : {}) };
  }
  return out;
}

const ports = (names, direction) => Object.entries(names || {}).map(([id, n]) => normalizePort({ id, direction, class: 'event', type: 'signal', label: n.label })).filter(Boolean);
/** The names as one end that wires can use, as maker_project.js has the time of day, or null with none. Pure. */
export function endOfNames(names) {
  return Object.keys(names || {}).length ? { id: NAMES, name: 'Names', kind: NAMES, sends: ports(names, 'out'), takes: ports(names, 'in') } : null;
}

/** The groups around `at`, nearest first, then '' for the whole module. A group that is inside itself ends the list. Pure. */
export function groupsAround(groups, at = '') {
  const out = [];
  for (let g = at; g && !out.includes(g); g = own(groups, g)?.in || '') out.push(g);
  return [...out, ''];
}
/** The name something in the group `at` means by `words` (a label or an id): the nearest one, or null. Pure. */
export function findName(names, words, { groups = {}, at = '' } = {}) {
  const say = cleanLabel(words).toLowerCase(), all = Object.entries(names || {});
  if (!say) return null;
  for (const g of groupsAround(groups, at)) {
    const here = all.filter(([, n]) => (n.in || '') === g), hit = here.find(([, n]) => n.label.toLowerCase() === say) || here.find(([id]) => id === say);
    if (hit) return hit[0];
  }
  return null;
}
/** A new name: { names, id }, or { names, id: null, why } when there can't be one. The same words in the same group give the one that is there. Pure. */
export function addName(names, words, { at = '' } = {}) {
  const label = cleanLabel(words), was = names || {};
  if (!label) return { names: was, id: null, why: 'A name needs some words.' };
  const there = Object.entries(was).find(([, n]) => (n.in || '') === at && n.label.toLowerCase() === label.toLowerCase());
  if (there) return { names: was, id: there[0] };
  if (Object.keys(was).length >= NAMES_MAX) return { names: was, id: null, why: `${NAMES_MAX} names is the most.` };
  const id = idFrom(label, Object.keys(was)), verb = idFrom(label);
  return { id, names: { ...was, [id]: { label, ...(at ? { in: at } : {}), ...(verb !== id && answer(verb) ? { verb } : {}) } } };
}
/** New words for one. Everything that calls it still does. Pure. */
export function renameName(names, id, words) {
  const label = cleanLabel(words);
  return own(names, id) && label ? { ...names, [id]: { ...names[id], label } } : names;
}
const isName = (e, id) => e?.instance === NAMES && e.port === id;
/** Without it, and without the wires that ended on it or started from it: { names, wires }. Pure. */
export function dropName(names, wires, id) {
  const { [id]: _gone, ...left } = names || {};
  return { names: left, wires: (wires || []).filter((w) => !isName(w.from, id) && !isName(w.to, id)) };
}
/** What calls it and what it does, as the wires' other ends: { calledBy: [end], does: [end] }. Pure. */
export const nameUse = (wires, id) => ({ calledBy: (wires || []).filter((w) => isName(w.to, id)).map((w) => w.from), does: (wires || []).filter((w) => isName(w.from, id)).map((w) => w.to) });

/** The shipped verbs this module answers: { verb: name's id }. Only a name of the whole module: one inside a group is that group's own. Pure. */
export function answers(names) {
  const out = {};
  for (const [id, n] of Object.entries(names || {})) {
    const verb = n.verb || id;
    if (!n.in && answer(verb) && !Object.hasOwn(out, verb)) out[verb] = id;
  }
  return out;
}

/** Everything a press on `end` reaches, through any names: [end]. Each is looked at once, so names that call each other end here too. Pure. */
export function reaches(wires, end) {
  const out = [], seen = new Set(), key = (e) => `${e.instance}/${e.port}`;
  const go = (e) => {
    for (const w of wires || []) {
      if (w.from.instance !== e.instance || w.from.port !== e.port || seen.has(key(w.to))) continue;
      seen.add(key(w.to));
      if (w.to.instance === NAMES) go(w.to); else out.push(w.to);
    }
  };
  go(end);
  return out;
}

/**
 * Call a name with no wire: from a rule, a verb, or another module. `from` is who is calling, for the path. `instance` is where this module's names
 * are, when more than one made module is on the screen (`placeWires`).
 */
export function callName(rootBus, id, { from = 'called', instance = NAMES } = {}) {
  const at = { instance, port: id };
  rootBus.publish(linkTopic(rootBus, at), wrapValue({ value: true, class: 'event', provenance: [{ source: from, transform: 'origin' }, { source: `${instance}/${id}`, transform: 'call' }] }));
}
/** The wires with this module's own names and bar at an address of their own: two made modules on one dashboard would otherwise answer each other. Pure. */
export function placeWires(wires, module, mine = [NAMES, 'bar']) {
  const put = (e) => (mine.includes(e.instance) ? { ...e, instance: `${module}.${e.instance}` } : e);
  return (wires || []).map((w) => ({ ...w, from: put(w.from), to: put(w.to) }));
}
