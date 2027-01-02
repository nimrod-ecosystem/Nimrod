// time_street.js — THE BUILDINGS OF A PLACE AND TIME, STANDING ALONG THE TIMELINE (2027-01-02). Data and pictures; the line is modules/timeline.js.
//
// Mike, 2027-01-02: "I'm not sure where we're at with the timeline. I was never happy with how it looked ... We can maybe put like buildings
// in the background and stuff and make it a little more interesting to see."
//
// CHECKED FIRST (register.py --find building, landmark, skyline): the buildings of eight places and times are drawn already, in bricks, for the
// colony game (stranded_buildings.js, with the colors in stranded.js ERAS), and brick_builder.js `buildSvg` makes a picture of one. Nothing is
// drawn again here. time_landmarks.js has the few things everybody knows, each at its own year; those stay under the line as they were.
//
// ONE STREET SO FAR, on purpose: Florence. Mike sees it before there are others. A row of STREETS is all another one takes.
//
// THEY ARE NOT DATED. A landmark stands at its year; these are what the place looked like, so they stand at even steps and the panel says what
// they are. AGAINST: somebody may take a building's place on the line for its date. The caption is there for that.
//
// LIGHT ENOUGH FOR A PI: each building is made once and kept as one picture, so a redraw of the line only places pictures, and going along moves one
// layer. Nothing here moves by itself.

import { buildSvg } from './brick_builder.js';
import { buildingParts, lookOf } from './stranded_buildings.js';
import { ERAS } from './stranded.js';

/** `place`: the choice (history_hub.js PLACES) it is for. `from`, `to`: the years it is right for. `row`: what stands along it, over and over. */
export const STREETS = Object.freeze([
  Object.freeze({ id: 'florence', place: 'florence', era: 'florence', from: 1300, to: 1600, row: Object.freeze(['house', 'hall', 'workshop', 'market', 'house', 'store']),
    says: 'Buildings like those in Florence in the 1400s, in Nimrod bricks' }),
]);
/** The street for a choice and the years in view, or null. PURE. */
export const streetFor = (choice, lo, hi) => STREETS.find((s) => s.place === choice?.place && hi > s.from && lo < s.to) || null;

const made = new Map();
/** One building of a street as a picture: { url, w, h } in the drawing's own units, so they keep their sizes beside each other. */
export function streetPicture(street, id) {
  const key = `${street.id}:${id}`;
  if (!made.has(key)) {
    const svg = buildSvg(buildingParts(id, lookOf(ERAS.find((e) => e.id === street.era))), { sockets: false });
    const [, , w, h] = (/viewBox="([^"]+)"/.exec(svg)?.[1] || '0 0 1 1').split(/\s+/).map(Number);
    made.set(key, { url: `data:image/svg+xml,${encodeURIComponent(svg.replace('<svg ', `<svg width="${w}" height="${h}" `))}`, w, h });
  }
  return made.get(key);
}
/**
 * Where they stand in a view: [{ id, x, n }], `x` from 0 to 1 along it. `step`: the years from one to the next. They are kept to the years, not to the
 * panel, so they go along with the line; a little past each end is here too, for one that is half in. PURE.
 */
export function streetAlong(street, lo, hi, step) {
  const out = [];
  if (!(step > 0) || !(hi > lo)) return out;
  for (let n = Math.ceil((Math.max(lo - step, street.from) - street.from) / step); street.from + n * step <= Math.min(hi + step, street.to); n++) {
    out.push({ id: street.row[n % street.row.length], n, x: (street.from + n * step - lo) / (hi - lo) });
  }
  return out;
}
