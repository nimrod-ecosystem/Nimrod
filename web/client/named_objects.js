// named_objects.js — ASK FOR A THING BY NAME, AND GET THE ONE THAT SUITS THE THEME (row 2.904). Trees only, to start.
//
// Mike, to Design, 2026-12-28: "call object tree ... because it's this theme, it's calling that specific tree". A name reads like a folder,
// more exact as it goes, and its last word is a word of model_tags.js IS, so find and replace and this list mean the same thing by it.
//
//   namedInner('outdoor/plant/tree', { theme, kind, seed })          the flat drawing's inside, for somebody else's <svg>, at once
//   await namedSvg('outdoor/plant/tree', { look: 'paper', kind })    a whole <svg> in any look
//   namedKinds('outdoor/plant/tree', { look })                       the kinds there are, for a picker
//
// CHECKED FIRST: roadside_art.js already gives a theme's own tree, in eight kinds, and village_kit.js has two more in paper and cartoon. Nothing
// is drawn here: this says which of those a name means. roadside_art.js could not pick among several, and knows nothing of the village's.
//
// WHY ITS OWN FILE, and not in artwork.js, which lists the site's drawings: that one opens every kit there is, and a room wants one tree.
// WHY NOT count_objects.js objectSvg, which also takes a name and a theme: it is pictures to count, with one drawing of each and no looks.
// THE VILLAGE'S ARE FETCHED WHEN SOMEBODY ASKS (so namedSvg is async): they bring the village and every movement with them.
//
// NOT THE SAME AS AN ID IN artwork.js. Those are in cards and messages people have sent, and `tree` there is a Christmas tree. A name here has
// slashes, which an id cannot have, so neither can be taken for the other.
import { ROADSIDE_PIECES, roadsideKinds, roadsidePiece, roadsideInner } from './roadside_art.js';
import { mulberry32 } from './rng.js';
import { hashOf } from './mixed_order.js';

export const TREE = 'outdoor/plant/tree';
export const NAMED_LOOKS = Object.freeze({ flat: 'Flat', paper: 'Paper', cartoon: 'Cartoon' });
const VILLAGE_LOOK = { paper: 'crafted', cartoon: 'toon' };

/** Each name: `flat`, its piece in roadside_art.js; `village`, which piece of village_kit.js a kind is there; `main`, the color that is a kind's own. */
export const NAMED = Object.freeze({
  [TREE]: Object.freeze({ label: 'Tree', flat: 'tree', village: Object.freeze({ round: 'tree', pine: 'pine' }), main: Object.freeze({ bare: 'trunk' }) }),
});

/** MORE KINDS A THEME MAY PICK FROM: { name: { theme: ['pine', 'bare'] } }. The kind a theme has today is always one of them, and comes first. Empty
    until somebody chooses them, so nothing looks different yet. Here and not in roadside.js, which is Design's and is replaced whole. */
export const MORE_KINDS = Object.freeze({ [TREE]: Object.freeze({}) });

const has = (o, k) => !!o && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const HEX = /^#[0-9a-f]{6}$/i;
// A tree's own dark side is about 0.78 of its leaves (#557c46 to #6f9a5a), so a color somebody picks is darkened by as much.
const darker = (hex) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.78).toString(16).padStart(2, '0')).join('')}`;

/** One of a list, the same one every time for the same seed. No seed: the first. PURE. */
export function seeded(list, seed) {
  if (seed == null || seed === '' || list.length < 2) return list[0];
  return list[Math.floor(mulberry32(hashOf(String(seed)))() * list.length)];
}

/** The kinds of a thing in a look: [{ id, label }]. */
export function namedKinds(name, { look = 'flat' } = {}) {
  if (!has(NAMED, name) || !has(NAMED_LOOKS, look)) return [];
  const all = roadsideKinds(NAMED[name].flat);
  return look === 'flat' ? all : all.filter((k) => has(NAMED[name].village, k.id));
}

/** Which kind it is: the one asked for, or one of the theme's by the seed. A look without that kind has its first one. '' for no such name. PURE. */
export function namedKind(name, { theme = 'default', look = 'flat', kind = '', seed, original = false, more = MORE_KINDS } = {}) {
  const there = namedKinds(name, { look }).map((k) => k.id);
  if (!there.length) return '';
  if (there.includes(kind)) return kind;
  const own = roadsidePiece(NAMED[name].flat, { theme, look: original ? 'own' : 'theme' }).kind, set = more?.[name];
  const t = typeof theme === 'string' ? theme : theme?.from || theme?.id;
  const list = [...new Set([own, ...(!original && has(set, t) ? set[t] : [])])].filter((k) => there.includes(k));
  return list.length ? seeded(list, seed) : there[0];
}

/** The flat drawing, inside only, in namedBox's box, standing on its bottom edge. `color`: the thing's own color, in place of the theme's.
    `original`: the first drawing, whatever the theme. '' for no such name. */
export function namedInner(name, { color = '', ...opts } = {}) {
  const kind = namedKind(name, { ...opts, look: 'flat' });
  if (!kind) return '';
  const { flat, main } = NAMED[name], props = {};
  if (HEX.test(color)) { if (main[kind]) props[main[kind]] = color; else Object.assign(props, { crown: color, dark: darker(color), light: '' }); }
  return roadsideInner(flat, { theme: opts.theme, look: opts.original ? 'own' : 'theme', kind, props });
}
export const namedBox = (name) => (has(NAMED, name) ? ROADSIDE_PIECES[NAMED[name].flat].box : null);

let drawn = 0;
/** A whole <svg> in any look. The village's have their own colors, whatever the theme. Decoration: hidden from a screen reader. */
export async function namedSvg(name, { look = 'flat', time = 'day', ...opts } = {}) {
  const kind = namedKind(name, { ...opts, look });
  if (!kind) return '';
  if (look === 'flat') {
    const [w, h] = namedBox(name);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%" preserveAspectRatio="xMidYMax meet" overflow="visible" aria-hidden="true" focusable="false">${namedInner(name, { ...opts, kind })}</svg>`;
  }
  const { pieceAlone } = await import('./village_kit.js');
  return pieceAlone(NAMED[name].village[kind], { look: VILLAGE_LOOK[look], time, uid: `no${++drawn}-` });
}
