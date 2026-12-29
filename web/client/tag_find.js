// tag_find.js — FINDING THINGS BY WHAT THEY ARE AND WHAT THEY ARE MADE OF, and how each is walked on (row 2.895). No DOM.
//
// Mike, 2026-12-29: "anything you tag, you're going to search by that and replace, maybe like a sort of find and replace for any aspect of, okay, I want to make
// all the grass ones snow for this season change in the game."
//
// The words themselves are model_tags.js, which loads nothing, so that every brick can carry them. This half needs to know that oak is a wood (materials.js).
import { IS, HOW, readTags } from './model_tags.js';
import { material } from './materials.js';

/** The family of a material: 'oak' -> 'wood'. '' when there is no material of that name here. */
export const familyOf = (of) => (of && material(of)?.family) || '';
/**
 * Is this one of the ones asked for? `ask`: { is, of }, either left out for any. `of` is a material or a family: 'oak' finds the oak, and 'wood' the oak, the
 * pine, and all the rest. Asked for nothing, it finds nothing: "replace everything" by leaving a box empty would be a nasty surprise. Pure.
 */
export function fits(tags, ask = {}) {
  const t = readTags(tags), { is, of } = readTags(ask);
  if (!is && !of) return false;
  if (is && !is.every((w) => t.is?.includes(w))) return false;
  if (!of) return true;
  return !!t.of && (t.of === of || familyOf(t.of) === of);
}
/** What is in a list of tags, to choose from: { is: [[word, how many]], of: [[material, how many]], family: [[family, how many]] }, most first. Pure. */
export function counted(list) {
  const n = { is: new Map(), of: new Map(), family: new Map() }, add = (k, w) => { if (w) n[k].set(w, (n[k].get(w) || 0) + 1); };
  for (const x of list) { const t = readTags(x); for (const w of t.is || []) add('is', w); add('of', t.of); add('family', familyOf(t.of)); }
  return Object.fromEntries(Object.entries(n).map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))]));
}
// Nobody can stand on these, whatever they are shaped like. Everything else that has a top can be stood on by somebody small enough. By what it is made of, and
// not by the word "water", so a river turned to ice for the winter can be walked on with nothing more said.
const FAMILY_WALK = Object.freeze({ water: { how: 'swim' }, light: { how: 'no' } });
/** How it is walked on, all filled in: { how, cost }. Its own word, then the most exact thing it is, then what it is made of, then plain walking. Pure. */
export function walkOf(tags) {
  const t = readTags(tags), from = [t.walk, ...(t.is || []).map((w) => (Object.hasOwn(IS, w) ? IS[w].walk : null)), FAMILY_WALK[familyOf(t.of)]];
  return { how: from.find((w) => w?.how)?.how || 'walk', cost: from.find((w) => w?.cost)?.cost || 1 };
}
/** "Preferred", "Climb it" ..., for a person to read. */
export const walkWords = (tags) => { const { how, cost } = walkOf(tags); return HOW[how] + (how === 'no' || cost === 1 ? '' : cost < 1 ? ', and liked best' : ', if there is no better way'); };
