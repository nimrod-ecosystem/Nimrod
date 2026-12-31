// model_tags.js — WHAT A MODEL, OR ONE PIECE OF IT, IS, WHAT IT IS MADE OF, AND HOW IT IS WALKED ON (row 2.895). No DOM, and nothing to load.
//
// Mike, 2026-12-29: "Maybe even when we build buildings, we could start labeling, like tagging ... Where if something's a floor, or ground tag, maybe we start
// putting that in the metadata of all the things we build. So no matter, if I drop a building in there, they know that, hey, it's ground and it's grass".
//
// CHECKED FIRST (register.py --find tag / material / walk / floor): materials.js names what things are made of, and motion_kit.js has tags on movements. Nothing
// said what a model is, only which menu it is in.
//
// THREE WORDS, ALL OPTIONAL, KEPT IN THE THING'S OWN DATA:
//   is     ['floor']             what it is, most exact word first. IS below is the list, and a person may use a word of their own
//   of     'oak'                 what it is made of: a material's name (materials.js), the one word that also draws it and says how it slides and bounces
//   walk   { how, cost }         how it is walked on, where that is not what anybody would think. Nearly always left out
//
// WHY `is` AND `of` ARE APART, and not one list of tags as Unity and Godot have. FOR one list: simpler. AGAINST, and it wins: "grass" could be the plant or
// what the ground is made of, and "turn all the grass to snow" could not tell.
//
// WHY `walk` IS NEARLY ALWAYS LEFT OUT. Mike: "even if it's like something that doesn't seem like you would want to walk on, like a frying pan ... Maybe in some
// universe you're a tiny character that's walking on a frying pan". So ANYTHING SOLID CAN BE WALKED ON by somebody small enough. Whether the top is flat, wide,
// and low enough is a matter of its shape and theirs, and worked out from those. Only what a shape cannot say is written down.
//
// THE NEAREST WORD WINS, each of the three by itself: what a person said about it in their place, then the piece's own, then the whole model's.

/** How something is walked on. `no`: not at all, whatever its shape. */
export const HOW = Object.freeze({ walk: 'Walk on it', wade: 'Wade through it', swim: 'Swim', climb: 'Climb it', no: 'Not for walking on' });
/** word -> { label, walk? }. The same words for our own things, so that a search finds all of them. A new one is a row here.
 *  A path costs half: somebody goes up to twice as far to stay on it. A guess, to be tried, and the thing's own `walk` can say another. */
export const IS = Object.freeze({
  ground: { label: 'Ground' }, floor: { label: 'Floor' }, path: { label: 'Path', walk: { cost: 0.5 } }, road: { label: 'Road', walk: { cost: 0.5 } }, bridge: { label: 'Bridge' },
  stairs: { label: 'Stairs' }, ladder: { label: 'Ladder', walk: { how: 'climb' } },
  building: { label: 'Building' }, wall: { label: 'Wall' }, door: { label: 'Door' }, window: { label: 'Window' }, roof: { label: 'Roof' }, chimney: { label: 'Chimney' }, pillar: { label: 'Pillar' }, fence: { label: 'Fence' }, tent: { label: 'Tent' },
  hill: { label: 'Hill' }, rock: { label: 'Rock' }, water: { label: 'Water' }, sky: { label: 'Sky', walk: { how: 'no' } },
  tree: { label: 'Tree' }, trunk: { label: 'Tree trunk' }, bush: { label: 'Bush' }, plant: { label: 'Plant' }, flower: { label: 'Flower' }, crop: { label: 'Crop' },
  furniture: { label: 'Furniture' }, seat: { label: 'Seat' }, table: { label: 'Table' }, bed: { label: 'Bed' }, storage: { label: 'Storage' }, rug: { label: 'Rug' },
  light: { label: 'Light' }, fire: { label: 'Fire', walk: { how: 'no' } }, clock: { label: 'Clock' }, picture: { label: 'Picture' }, sign: { label: 'Sign' }, banner: { label: 'Banner' }, button: { label: 'Button' },
  vehicle: { label: 'Vehicle' }, wheel: { label: 'Wheel' }, sail: { label: 'Sail' }, machine: { label: 'Machine' }, tool: { label: 'Tool' }, container: { label: 'Container' },
  person: { label: 'Person', walk: { how: 'no' } }, animal: { label: 'Animal', walk: { how: 'no' } },
  food: { label: 'Food' }, book: { label: 'Book or paper' }, clothes: { label: 'Clothes' }, toy: { label: 'Toy' }, decoration: { label: 'Decoration' },
});
/** The most words for what one thing is, and the longest one. Enough for "door, wall, building", and a saved model of 300 pieces stays small. */
const IS_MOST = 4, WORD_MOST = 24;
/** How much a walk can cost: from a tenth to ten times. Past that, one square would be worth a trip across town, and `no` says it better. */
const COST = Object.freeze([0.1, 10]);

const word = (v) => (typeof v === 'string' ? v.toLowerCase().replace(/[^\p{L}\p{N} -]/gu, '').replace(/\s+/g, ' ').trim().slice(0, WORD_MOST).trim() : '');
const cleanWalk = (w) => {
  if (!w || typeof w !== 'object') return null;
  const out = {}, cost = Number(w.cost);
  if (Object.hasOwn(HOW, w.how ?? '')) out.how = w.how;
  if (w.cost != null && Number.isFinite(cost) && cost > 0) out.cost = Math.max(COST[0], Math.min(COST[1], cost));
  return Object.keys(out).length ? out : null;
};
/**
 * Only the tags of anything, as they are kept: {} when it has none, so `{ ...rest, ...readTags(x) }` adds nothing to an untagged thing. A material's name is
 * kept though there is none of that name here: it may be one a person brought in, on their other computer. Pure.
 */
export function readTags(x) {
  const out = {}; if (!x || typeof x !== 'object') return out;
  const is = [...new Set((Array.isArray(x.is) ? x.is : [x.is]).map(word).filter(Boolean))].slice(0, IS_MOST);
  if (is.length) out.is = is;
  if (typeof x.of === 'string' && /^[\w:.-]{1,60}$/.test(x.of)) out.of = x.of;
  const walk = cleanWalk(x.walk); if (walk) out.walk = walk;
  return out;
}
/** The tags of something from the nearest to the farthest, each word from the first that has it. `walk` is taken a part at a time: a cost here, a how there. Pure. */
export function nearest(...from) {
  const all = from.map(readTags), out = {};
  for (const t of all) { if (t.is && !out.is) out.is = t.is; if (t.of && !out.of) out.of = t.of; if (t.walk) out.walk = { ...t.walk, ...out.walk }; }
  return out;
}
/** One piece of a brick model, with what its model says for all of it. A piece that says what it is keeps the model's word after it: a door of a building. Pure. */
export function pieceTags(build, part) {
  const own = readTags(part), all = readTags(build), t = nearest(own, all);
  if (own.is && all.is) t.is = [...new Set([...own.is, ...all.is])].slice(0, IS_MOST);
  return t;
}
/**
 * A model's pieces tagged by their color, for one written down as a plan: `by` { '4': ['roof', 'wood'], p6: ['light', 'glass'] }, the theme's color by its number,
 * or one piece by its id, which wins. Pure.
 */
export function tagged(build, { is, of, walk, by = {} } = {}) {
  const parts = build.parts.map((p) => { const [a, b] = by[p.id] || by[String(p.colour).replace(/^theme/, '')] || []; return { ...p, ...readTags({ is: a, of: b }) }; });
  return { ...build, ...readTags({ is, of, walk }), parts };
}
/** "Floor, path", or a person's own word as they wrote it. */
export const isWords = (t) => (t?.is || []).map((w, i) => { const l = Object.hasOwn(IS, w) ? IS[w].label : w; return i ? l.toLowerCase() : l[0].toUpperCase() + l.slice(1); }).join(', ');
