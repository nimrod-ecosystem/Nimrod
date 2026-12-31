// physics_materials.js - HOW A MATERIAL BEHAVES: bouncy, slippery, heavy, loud (row 2.834, 2026-12-29).
//
// Mike, 2026-12-29: "the physics material and the visual material are generally two separate things. But then, of course, those should
// all be stored. So this material is rubber, so we don't need to remake something that's rubbery for every single game."
//
// How a thing LOOKS is materials.js. This is how it BEHAVES, one list for every game. The two are apart and go together:
//
//   behavior('rubber')                            how rubber behaves
//   behavior('oak')                               a look's name answers too, by its family: oak behaves as wood
//   behavior('oak', { acts: 'rubber' })           looks like oak, behaves like rubber
//   behavior('ice', { restitution: 0.5 })         ice, but bouncier
//   soaked(behavior('bread'))                     bread left in the rain: heavier than water, so it sinks
//   meet(behavior('rubber'), behavior('stone'))   a rubber ball on a stone floor: what the two do together
//
// So ONE NAME on a thing is enough ({ mat: 'oak' }), and `acts` beside it only when it should behave as something it doesn't look like.
//
// THE WORDS ARE THE STANDARD ONES, so other people's come in and ours go out unchanged:
//   staticFriction, dynamicFriction   how it holds a thing at rest, and one sliding. 0 is no hold; most are 0 to 1
//   restitution                       bounce: 0 stops dead, 1 comes back as fast as it came
//   frictionCombine, restitutionCombine   which of two materials' numbers counts when they touch: average, minimum, maximum, multiply
//     These five are glTF's KHR_physics_rigid_bodies (a draft on 2026-12-29), which Blender, Babylon.js, and Godot have add-ons for.
//   density                           kilograms in a cubic meter; times a thing's volume it is its weight. OpenUSD's word (UsdPhysicsMaterialAPI)
//   loudness, sound                   0 to 1 when something hits it, and a word for what is heard. No standard has these; they are ours
//   dropped                           what it does when it lands: a word of DROPS. A game that lets things fall reads it
//   wet                               what water does to it: a word of WETS. soaked(b) is how it behaves then
//   solid                             false for water and light: things go into them. One with less density than water floats in it
//
// WHERE THE NUMBERS COME FROM: densities are ordinary textbook ones, rounded. The rest are judged, so that the order is right (rubber
// bounces more than wood, ice slides more than stone) and not measured: real friction and bounce belong to a pair of things and not to one.
//
// Not here: moving anything. No game on the site had a shared physics engine when this was written; one that comes reads these.
// Checked first (register.py --find physics / friction / bounce): Brick breaker has a bounce of its own, and nothing was shared.
//
// PEOPLE'S OWN: material_import.js puts what a .glb says on the material it brings in, as `physics`.

import { material, materialNames } from './materials.js';

const HARD = { frictionCombine: 'maximum', restitutionCombine: 'maximum' };      // the bouncier and the grippier of the two count
const SOFT = { frictionCombine: 'maximum', restitutionCombine: 'average' };      // it takes the bounce out of what lands on it
const SLICK = { frictionCombine: 'minimum', restitutionCombine: 'maximum' };     // whatever is on it slides
const as = (label, how, staticFriction, dynamicFriction, restitution, density, loudness, sound, dropped, wet) =>
  Object.freeze({ label, staticFriction, dynamicFriction, restitution, ...how, density, loudness, sound, dropped, wet, solid: true });

/** What a thing does when it is dropped, and what water does to it, each with how a person would say it. Ours: no standard has these. */
export const DROPS = Object.freeze({ rests: 'lands and stays there', bounces: 'bounces', breaks: 'breaks', squashes: 'squashes', drifts: 'drifts down slowly', spills: 'spreads out', stays: 'does not fall' });
export const WETS = Object.freeze({ same: 'stays as it is', slick: 'gets slippery', soaks: 'soaks it up and gets heavy', melts: 'melts' });

// One for each family of materials (materials.js FAMILIES), by the same name.
//                          hold  slide bounce weight loud  heard   dropped    wet
export const BEHAVIORS = Object.freeze({
  plain: as('Ordinary', HARD, 0.6, 0.5, 0.2, 700, 0.4, 'tap', 'rests', 'same'),
  wood: as('Wood', HARD, 0.5, 0.4, 0.4, 700, 0.6, 'knock', 'bounces', 'slick'),
  metal: as('Metal', HARD, 0.4, 0.3, 0.5, 7800, 1, 'clang', 'bounces', 'slick'),
  stone: as('Stone', HARD, 0.7, 0.6, 0.3, 2600, 0.6, 'clack', 'rests', 'slick'),
  glass: as('Glass', HARD, 0.35, 0.25, 0.5, 2500, 0.7, 'clink', 'breaks', 'slick'),
  plastic: as('Plastic', HARD, 0.4, 0.3, 0.55, 1000, 0.5, 'tap', 'bounces', 'slick'),
  rubber: as('Rubber', HARD, 1, 0.9, 0.85, 1100, 0.2, 'thump', 'bounces', 'slick'),
  ice: as('Ice', SLICK, 0.08, 0.04, 0.25, 900, 0.5, 'crack', 'breaks', 'slick'),
  cloth: as('Cloth', SOFT, 0.6, 0.5, 0.05, 300, 0.05, 'swish', 'rests', 'soaks'),
  paper: as('Paper', SOFT, 0.5, 0.4, 0.1, 700, 0.2, 'rustle', 'drifts', 'soaks'),
  gravel: as('Gravel', SOFT, 0.75, 0.6, 0.05, 1700, 0.7, 'crunch', 'spills', 'same'),
  earth: as('Earth', SOFT, 0.7, 0.6, 0.05, 1300, 0.2, 'thud', 'spills', 'soaks'),
  sand: as('Sand', SOFT, 0.6, 0.5, 0, 1600, 0.15, 'crunch', 'spills', 'soaks'),
  grass: as('Grass', SOFT, 0.6, 0.5, 0.1, 1200, 0.15, 'swish', 'rests', 'slick'),
  snow: as('Snow', { ...SOFT, frictionCombine: 'minimum' }, 0.25, 0.15, 0, 200, 0.15, 'crunch', 'spills', 'melts'),
  leaves: as('Leaves', SOFT, 0.5, 0.4, 0.1, 200, 0.2, 'rustle', 'drifts', 'same'),
  feathers: as('Feathers', SOFT, 0.5, 0.4, 0.05, 50, 0.05, 'swish', 'drifts', 'same'),
  scales: as('Fish scales', SLICK, 0.25, 0.15, 0.1, 1050, 0.3, 'slap', 'rests', 'slick'),
  skin: as('Skin', SOFT, 0.7, 0.6, 0.15, 1000, 0.2, 'pat', 'rests', 'slick'),
  bone: as('Bone', HARD, 0.4, 0.3, 0.35, 1800, 0.6, 'clack', 'bounces', 'slick'),
  food: as('Food', SOFT, 0.5, 0.4, 0.15, 950, 0.3, 'thud', 'squashes', 'same'),
  water: Object.freeze({ ...as('Water', SLICK, 0, 0, 0, 1000, 0.4, 'splash', 'spills', 'same'), solid: false }),
  light: Object.freeze({ ...as('Light', SLICK, 0, 0, 0, 0, 0, 'nothing', 'stays', 'same'), solid: false }),
});

const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
function actsAs(name) {
  return has(BEHAVIORS, name) ? name : material(name)?.family || '';
}

const COMBINE = ['average', 'minimum', 'maximum', 'multiply'];      // in the order the standard gives: the first that either one asks for is used
const MOST = { restitution: 1, loudness: 1 };             // over 1, a bounce is higher each time and never ends
/** What a file or a person says about a material, with only the parts that make sense kept. PURE. */
export function cleanPhysics(said) {
  const out = {};
  for (const k of ['staticFriction', 'dynamicFriction', 'restitution', 'density', 'loudness']) {
    if (Number.isFinite(said?.[k]) && said[k] >= 0) out[k] = Math.min(said[k], MOST[k] ?? Infinity);
  }
  if (out.density === 0) delete out.density;              // OpenUSD's way to write "not said"
  for (const k of ['frictionCombine', 'restitutionCombine']) if (COMBINE.includes(said?.[k])) out[k] = said[k];
  for (const [k, words] of [['dropped', DROPS], ['wet', WETS]]) if (has(words, said?.[k])) out[k] = said[k];
  if (typeof said?.sound === 'string' && /^[a-z]{1,20}$/.test(said.sound)) out.sound = said.sound;
  return out;
}

/**
 * How a material behaves: { name, label, staticFriction, dynamicFriction, restitution, frictionCombine, restitutionCombine, density, loudness,
 * sound, dropped, wet, solid }. `name`: one of BEHAVIORS, or any look on materials.js's list. `acts`: behave as this one instead. Anything else changes that one part.
 * Null when there is none of that name.
 */
export function behavior(name, { acts, ...changes } = {}) {
  const key = actsAs(acts || name);
  if (!key) return null;
  return { name: key, ...BEHAVIORS[key], ...cleanPhysics(material(acts || name)?.physics), ...cleanPhysics(changes) };
}
/** Every name behavior() answers to, looks included, with no repeats. For the behaviors alone, Object.keys(BEHAVIORS). */
export const behaviorNames = () => [...new Set([...Object.keys(BEHAVIORS), ...materialNames()])];

const SLICKER = 0.5;            // about what a wet road leaves of a dry one's hold, or a little less
const NO_GAPS = 2600;           // what stone weighs, with no air in it: the lighter a thing that soaks is, the more room there is in it for water
/** The same material wet through: slippery, heavy, or gone to water, by its `wet`. The rest as it was. PURE. */
export function soaked(b) {
  if (b.wet === 'slick') return { ...b, staticFriction: b.staticFriction * SLICKER, dynamicFriction: b.dynamicFriction * SLICKER };
  if (b.wet === 'soaks') return { ...b, density: b.density + BEHAVIORS.water.density * Math.max(0, 1 - b.density / NO_GAPS) };
  return b.wet === 'melts' ? { name: 'water', ...BEHAVIORS.water } : b;
}

function both(a, b, how) {
  if (how === 'minimum') return Math.min(a, b);
  if (how === 'maximum') return Math.max(a, b);
  return how === 'multiply' ? a * b : (a + b) / 2;
}
/** What two do when they touch: { staticFriction, dynamicFriction, restitution, loudness, sound }. The same whichever is first. PURE. */
export function meet(a, b) {
  const how = (k) => COMBINE.find((c) => (a[k] || 'average') === c || (b[k] || 'average') === c), f = how('frictionCombine');
  return {
    staticFriction: both(a.staticFriction, b.staticFriction, f), dynamicFriction: both(a.dynamicFriction, b.dynamicFriction, f),
    restitution: both(a.restitution, b.restitution, how('restitutionCombine')),
    loudness: Math.sqrt(a.loudness * b.loudness),          // a soft one hushes a loud one: a shoe on carpet, a mallet in felt
    sound: a.loudness === b.loudness ? [a.sound, b.sound].sort()[0] : (a.loudness > b.loudness ? a : b).sound,
  };
}

const word = (v, steps) => steps.find(([upTo]) => v <= upTo)[1];
/** It in plain words, for a person or an AI: "Rubber: very bouncy, grips, about as heavy as water, quiet. Dropped, it bounces. In water, it gets slippery." PURE. */
export function inWords(b) {
  if (!b.solid) return `${b.label}: ${b.density ? 'things go into it, and float or sink' : 'nothing to touch'}.`;
  return `${b.label}: ${[
    word(b.restitution, [[0.1, 'no bounce'], [0.3, 'a little bouncy'], [0.6, 'bouncy'], [Infinity, 'very bouncy']]),
    word(b.dynamicFriction, [[0.1, 'very slippery'], [0.2, 'slippery'], [0.6, 'some grip'], [Infinity, 'grips']]),
    word(b.density, [[400, 'light'], [900, 'floats on water'], [1400, 'about as heavy as water'], [4000, 'heavy'], [Infinity, 'very heavy']]),
    word(b.loudness, [[0.2, 'quiet'], [0.6, 'not very loud'], [Infinity, 'loud']]),
  ].join(', ')}. Dropped, it ${DROPS[b.dropped]}. In water, it ${WETS[b.wet]}.`;
}
