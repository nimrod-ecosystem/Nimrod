// scene_sets.js — WHAT STANDS IN A THEME'S SCENE: a concert, and later an office or a town (row 2.841, 2027-01-02).
//
// Mike: the theme is where you are, and the set is what stands there. Any set can go with any theme, drawn with that theme's things. This file is the
// one list of them, and what a set asks of a theme. Nothing is drawn or loaded here, so a menu can read it.
//
// A SET
//   id, label, what     its name, and what somebody sees, in plain words: "set" alone tells nobody anything (Mike)
//   picture             async () => SVG markup, a small picture to pick it by. Null for None
//   places              how many people stand in it, and whether it has one special place (scene_people.js sends them)
//   own                 the scenes that are this set already, so it is not offered there
//
// WHAT A SET ASKS OF A THEME: a spot, for now. `spots[scene]` is where it stands, in percent of the screen: { left, width, top, bottom }. What is in
// front of it there is the scene's own business (`within: true`: the scene's render puts the set among its own things, as Winter's snow falls before and behind the
// band). Without that, livescene.js stands it in front of the whole scene. A theme with no spot does not offer that set.
// A ROOM (`room: true`) asks for no spot: it has walls of its own, fills the screen in every theme but its `own`, and takes the theme's colors
// and materials (scene_inside.js). Its windows show the theme's scene, so that Winter and Cyberpunk are not one room in two colors.
//
// TO ADD ONE: an entry here, and the drawing in livescene.js where the scene draws its set.

const set = (o) => Object.freeze({ picture: null, places: null, own: [], spots: {}, room: false, ...o });
// Out of doors in most scenes the ground begins about two thirds of the way down, and the boards stand on it. Seen in each, 2027-01-02.
const OUT = Object.freeze({ left: 13, width: 74, top: 12, bottom: 4 }), all = (spot, ...scenes) => Object.fromEntries(scenes.map((s) => [s, spot]));
// Where the ground is water, it is a pier, and higher up, so that its legs show.
const PIER = Object.freeze({ left: 13, width: 74, top: 4, bottom: 13, water: true });
const WHOLE = Object.freeze({ left: 0, width: 100, top: 0, bottom: 0 });
export const NO_SET = 'none';
export const SETS = Object.freeze([
  set({ id: NO_SET, label: 'None', what: 'The theme’s own scene, with nothing added' }),
  set({ id: 'concert', label: 'A concert', what: 'A band, a singer, lights, and two signs', places: Object.freeze({ most: 5, now: true }), own: ['concert'],
    picture: () => import('./concert_stage.js').then((m) => m.stageStillSvg()),
    // Winter: the clearing between its trees. Cyberpunk: the street, short of its two nearest walls.
    // Not indoors (Steampunk, Cozy, Hanukkah, where it would stand in front of the candles), under water, or in Nimrod's own, which has no ground.
    // Diwali's is farther back, so that the rangoli on the ground is not covered.
    spots: Object.freeze({ winter: Object.freeze({ left: 13, width: 72, top: 12, bottom: 5, within: true }), cyberpunk: Object.freeze({ left: 9, width: 82, top: 10, bottom: 3, within: true }),
      ...all(OUT, 'fall', 'night', 'spring', 'summer', 'halloween', 'harvest', 'christmas', 'valentines', 'stPatricks', 'easter', 'lunarNewYear', 'medieval'),
      ...all(PIER, 'newYear', 'july4'), diwali: Object.freeze({ left: 19, width: 62, top: 12, bottom: 18 }) }) }),
]);

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export const setById = (id) => SETS.find((s) => s.id === id) || null;
/** Where a set stands in a scene, or null when it cannot. */
export const setSpot = (id, scene) => spotOf(setById(id), scene);
export const spotOf = (s, scene) => (!s || !scene || s.own.includes(scene) ? null : has(s.spots, scene) ? s.spots[scene] : s.room ? WHOLE : null);
/** The sets somebody can pick in this scene, None first. Empty when there is nothing to pick. */
export const setsFor = (scene) => { const fit = SETS.filter((s) => spotOf(s, scene)); return fit.length ? [SETS[0], ...fit] : []; };

/** What is kept: a set's id. One choice for every theme, so it stays when the theme is changed, and shows wherever it can stand. */
export const SCENE_SET_KEY = 'sceneSet';
/** The name it had for a few hours on 2027-01-02, a yes or no. Still read, for anybody who said yes then. */
export const OLD_CONCERT_KEY = 'sceneConcert';
/** The set in a scene, from a screen's row: its id, or 'none'. PURE. */
export function setIn(row, scene) {
  const picked = typeof row?.[SCENE_SET_KEY] === 'string' ? row[SCENE_SET_KEY] : row?.[OLD_CONCERT_KEY] === true && scene === 'winter' ? 'concert' : NO_SET;
  return setSpot(picked, scene) ? picked : NO_SET;
}
/** Every scene's own choices that come from the set: { winter: { set: 'concert', concert: true } }. PURE.
 *  `scenes`: the site's own, for a set that is a room; the ones with a spot are known here. */
export function setChoices(row, scenes = []) {
  const out = {};
  for (const scene of new Set([...SETS.flatMap((s) => Object.keys(s.spots)), ...scenes])) { const id = setIn(row, scene); if (id !== NO_SET) out[scene] = { set: id, [id]: true }; }
  return out;
}
/** The settings row for a scene, or null when no set can stand there. */
export function setField(scene) {
  const list = setsFor(scene);
  return list.length ? { key: SCENE_SET_KEY, label: 'What’s in the scene (beta)', kind: 'choice', level: 'standard', default: NO_SET,
    options: list.map((s) => ({ value: s.id, label: s.id === NO_SET ? s.label : `${s.label}: ${s.what.charAt(0).toLowerCase()}${s.what.slice(1)}` })) } : null;
}
