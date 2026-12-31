// place_rules.js — FIND AND REPLACE IN A PLACE SOMEBODY BUILDS (row 2.895, step 2). No page and no picture.
//
// Mike, 2026-12-29: "anything you tag, you're going to search by that and replace, maybe like a sort of find and replace for any aspect of, okay, I want to make
// all the grass ones snow for this season change in the game."
//
// CHECKED FIRST (register.py --find replace / season / rule): swap_pictures and the themes change a whole look at once; nothing changed some of the things in a
// place by what they are. The finding is tag_find.js.
//
// IT IS A RULE KEPT IN THE PLACE, and not a change to each thing. FOR changing each thing: nothing new to keep. AGAINST, and it wins: winter ends. A rule is
// switched off and every lawn is back as it was, also one somebody had made of moss; what is put in tomorrow follows it too; and a wire can switch it, so a
// game can start to snow. "Make it permanent" (settle) does change each thing, for whoever wants that.
//
//   A RULE: { id: 'k3', find: { is, of }, to: { of } or { thing }, off }     kept in `place.rules`, in the order they were made
//     find   what it looks for (tag_find.js fits)
//     to     `of` another material, or `thing` another thing in its place (a world_things.js name or a brick model)
//     off    true while it does nothing
//
// EVERY RULE LOOKS AT THE PLACE AS IT WAS BUILT, and not at what the rule before it made. So "oak to stone" and "stone to oak" together swap the two, where one
// after the other would make it all oak. Where two find the same thing, the later one is used.
//
// NOT DONE: single pieces inside a brick model (the roof of a house on a shelf). It is changed as a whole, by what the whole of it is.
import { stamped, RULES_MAX, cleanRule, lastOf } from './world_place.js';
import { readTags, isWords } from './model_tags.js';
import { material, FAMILIES } from './materials.js';
import { fits, counted } from './tag_find.js';
import { tagsOf, canWear, wearsFrame, forWall, isBrick, labelOf, WALL_LOOKS, FLOOR_LOOKS, THING_LOOKS } from './world_things.js';

const PARTS = Object.freeze([['walls', 'wall', 'wallhue'], ['floor', 'floor', 'floorhue']]);
// A thing in a place is never changed, only replaced by a new one (world_place.js), so what was worked out for it stays right, for the same shelf of models.
// Without this a brick model would be read again for every picture while a game is played.
const worked = new WeakMap();
function tags(t, row) { let got = worked.get(t); if (!got || got.row !== row || t.of.startsWith('mine:')) worked.set(t, got = { row, tags: tagsOf(t, row) }); return got.tags; }

const isOn = (rule, now) => (now && Object.hasOwn(now, rule.id) && typeof now[rule.id]?.on === 'boolean' ? now[rule.id].on : !rule.off);
/** Can this rule change this thing? A cat stays a cat in any material, and what is for a wall is not stood on the floor. */
export const canTurn = (t, to, row = null) => (to.thing ? (t.wall ? !!forWall(to.thing, row) : isBrick(to.thing) || !forWall(to.thing)) : canWear(t) && !wearsFrame(t.of));
/** What of one thing goes with it when another takes its place: where it is and how big. Its material and its color were the old one's own. */
const swapped = (t, of) => ({ id: t.id, of, y: t.y, size: t.size, mat: '', look: t.look, ...(t.wall ? { wall: t.wall, along: t.along } : { x: t.x, z: t.z, turn: t.turn }), ...(t.tags ? { tags: t.tags } : {}) });
function turned(t, to) {
  if (to.thing) return swapped(t, to.thing);
  const { hue, ...rest } = t;                          // a tint was chosen for the material that is gone: snow would come out green
  return { ...rest, mat: to.of };
}
function dressRoom(r, rules, row) {
  const out = { ...r };
  for (const [part, is, hue] of PARTS) {
    const rule = rules.findLast((k) => k.to.of && fits({ is: [is], of: r[part] }, k.find));
    if (rule) { out[part] = rule.to.of; delete out[hue]; }
  }
  out.things = r.things.map((t) => { const rule = rules.findLast((k) => canTurn(t, k.to, row) && fits(tags(t, row), k.find)); return rule ? turned(t, rule.to) : t; });
  return out;
}
/**
 * The place as it is seen, with its rules done: draw this one, and keep the other. The same place when it has none on. `row` the person's Brick builder row;
 * `now` as world_room3d.js has it: { [rule's id]: { on } } from a wire, over what is kept. `room` for only that one. Pure.
 */
export function dressed(place, { row = null, now = null, room = null } = {}) {
  const rules = (place.rules || []).filter((k) => isOn(k, now));
  if (!rules.length) return place;
  return { ...place, rooms: Object.fromEntries(Object.entries(place.rooms).map(([k, r]) => [k, room && k !== room ? r : dressRoom(r, rules, row)])) };
}
/** Everything in a place with its tags: [{ room, id, part, tags, thing }]. `part` 'walls' or 'floor' for those, and `id` for a thing. Pure. */
export function everything(place, row = null) {
  return Object.entries(place.rooms).flatMap(([room, r]) => [...PARTS.map(([part, is]) => ({ room, part, tags: readTags({ is: [is], of: r[part] }) })), ...r.things.map((t) => ({ room, id: t.id, thing: t, tags: tags(t, row) }))]);
}
/** What a rule would find, before it is made: { all: [...], can: how many of them it would change }. Without `to`, `can` is all of them. Pure. */
export function found(place, find, { to = null, row = null } = {}) {
  const all = everything(place, row).filter((x) => fits(x.tags, find));
  return { all, can: to ? all.filter((x) => (x.part ? !!to.of : canTurn(x.thing, to, row))).length : all.length };
}
/** The words and materials there are in this place to look for (tag_find.js counted). Pure. */
export const choices = (place, row = null) => counted(everything(place, row).map((x) => x.tags));

// ---- said to a person ---------------------------------------------------------------------------------------------------------------
const upper = (w) => w.charAt(0).toUpperCase() + w.slice(1);
/** A material's or a family's name as it is read: "Wood", "Blue wallpaper". */
export const matWord = (of) => TO_LOOKS.find((l) => l.id === of && !Object.hasOwn(FAMILIES, of))?.label || upper(Object.hasOwn(FAMILIES, of) ? of : material(of)?.label || of);
/** "Floor made of oak", "Anything made of wood", "Window". */
export const findWords = (find) => { const what = isWords(readTags(find)), of = find?.of ? `made of ${matWord(find.of).toLowerCase()}` : ''; return [what || (of ? 'Anything' : ''), of].filter(Boolean).join(' '); };
/** "Anything made of grass: now snow". */
export const ruleWords = (rule, row = null) => `${findWords(rule.find)}: now ${(rule.to.thing ? labelOf(rule.to.thing, row) : matWord(rule.to.of)).toLowerCase()}`;
/** Every material somebody can change a thing to: what a wall, a floor, and a thing can be, and what the outdoors is made of, each once. */
export const TO_LOOKS = Object.freeze([...new Map([...['grass', 'snow', 'ice', 'sand', 'earth', 'water', 'leaf'].filter((id) => material(id)).map((id) => ({ id, label: upper(material(id).label), color: material(id).color })), ...WALL_LOOKS, ...FLOOR_LOOKS, ...THING_LOOKS].map((l) => [l.id, l])).values()]);

// ---- changing them: each gives a new place, as world_place.js does ---------------------------------------------------------------
const withRules = (place, rules) => { const { rules: gone, ...p } = place; return stamped(rules.length ? { ...p, rules } : p); };
/** One more rule: { place, id }, or null when it says nothing to find or to change to, or there are as many as a place takes. */
export function addRule(place, rule) {
  const rules = place.rules || [], last = lastOf(place) + 1, clean = cleanRule({ ...rule, id: `k${last}` });
  return clean && rules.length < RULES_MAX ? { id: clean.id, place: withRules({ ...place, last }, [...rules, clean]) } : null;
}
/** Another thing to find, another to change to, or switched off and on. One that would make it say nothing is not done. */
export function changeRule(place, id, change) {
  return withRules(place, (place.rules || []).map((k) => (k.id === id ? cleanRule({ ...k, ...change, id }) || k : k)));
}
export const removeRule = (place, id) => withRules(place, (place.rules || []).filter((k) => k.id !== id));
/** Made permanent: each thing it finds is changed, and the rule is gone. It is done as if it were on and by itself, so another rule may find other things after it. */
export function settle(place, id, { row = null } = {}) {
  const rule = (place.rules || []).find((k) => k.id === id);
  if (!rule) return place;
  const done = dressed({ ...place, rules: [{ ...rule, off: false }] }, { row });
  return { ...removeRule(place, id), rooms: done.rooms };
}
