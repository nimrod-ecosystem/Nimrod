// brick_buildings.js — THE BUILDINGS OF OTHER TIMES AS MODELS: EACH BUILDING OF THE COLONY GAME, IN EACH OF ITS TIMES AND PLACES. No DOM.
//
// Mike, 2026-12-29: "you could take a sawmill building, you know, and modify it to make it however you want a sawmill building."
//
// CHECKED FIRST (register.py --find building, model, brick): stranded_buildings.js draws them all and stranded.js has the times with their
// colors, but only the colony game showed them; brick_models.js is the shared list, and has one house. Nothing is drawn or written again here.
//
// CHOSEN BY TWO THINGS, NOT FROM A LIST OF SEVENTY OR MORE, ARGUED. *For rows in brick_model_plans.js:* every game would have them at once.
// *Against, and it won:* "Our models" is stepped through one at a time, so the last would be some ninety presses away, and the names would say
// "Sawmill" once for every time. A building and a time are a few presses each, and stepping through the times shows how one building changed.
// A model started from one is the person's own, so World Builder and Build it have it from then on.
//
// HELD UP: parts that rest on nothing below them (an awning, a mill's wheel) are held by what they touch, or the builder would let them fall.

import { STRANDED_BUILDINGS, buildingParts, lookOf } from './stranded_buildings.js';
import { ERAS } from './stranded.js';
import { holdUp, buildFrom } from './brick_models.js';

export const BUILDING_IDS = Object.freeze(Object.keys(STRANDED_BUILDINGS));
export const TIME_IDS = Object.freeze(ERAS.map((e) => e.id));

/** One building in one time: { id, name, when, place, build }, a new copy each call. Null when there is no such one. Pure. */
export function pastBuilding(id, time) {
  const era = ERAS.find((e) => e.id === time);
  if (!era || !Object.hasOwn(STRANDED_BUILDINGS, id)) return null;
  const name = era.names[id] || STRANDED_BUILDINGS[id].label;
  return { id: `past-${id}-${time}`, name, when: era.when, place: era.place, build: buildFrom(holdUp(buildingParts(id, lookOf(era))).parts, `${name}, ${era.when}`) };
}
