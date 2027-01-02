// scene_people.js — WHO IS STANDING IN THE BACKGROUND: how a scene says it has places for people, and how a panel puts people there.
//
// Mike, 2027-01-02: "it would be nice to even be able to set them up as like in the scene ... have them be actually in the theme", of the
// weather's people, and "you could end up visualizing other data with using people like that". So nothing here is about the weather: a panel
// sends people, and whichever scene is up draws them its own way (the concert stage as its band, with one of them on its big screen).
//
// TO GIVE A SCENE PLACES: add it to PLACES, and in the scene call onScenePeople(fn) and draw what comes, left to right (scene_people_art.js
// draws one person). TO SEND PEOPLE: setScenePeople(own id, people), and setScenePeople(own id, null) when the panel goes.
//
//   people = { list: [P, ...], now: P or null }    left to right; `now` is for the scene's one special place, where it has one
//   P = { id, look, outfit, short, label, number, words, icon, state, over: { behind, front } }
//     state                 what they are doing, where the set has a way to show it: 'working', 'waiting', 'resting', or 'finished'
//     look, outfit, short   character_kit.js figureBody's look and outfit, and short sleeves. look null: the scene's own person, in these clothes
//     label, number, words  plain text ("Mon", "48°", "Rain, high 48"); the scene writes them as text
//     over                  SVG in the figure's own space (200 wide, feet at 304, the sky over them from -118 to 0), drawn behind and in
//                           front of them. It is used as it is, so it is the site's own drawing only, and nothing a person typed.
// No drawing in here and nothing to load, so a settings row can ask scenePlaces() without loading a scene.

import { setById, setSpot } from './scene_sets.js';

/** The scenes with places. `most`: how many people fit; `now`: it has one special place too. */
const PLACES = Object.freeze({
  concert: setById('concert').places,
  medieval: Object.freeze({ most: 5, now: false }),     // at their stalls and carts, along the front of the village
});
/** { most, now } for a scene with places for people, or null. `own`: that scene's own choices ({ set, ... }), where the caller has them:
 *  with a set standing in it (scene_sets.js), its places are the set's. */
export const scenePlaces = (sceneId, own = null) => (own?.set && setSpot(own.set, sceneId) ? setById(own.set).places
  : Object.prototype.hasOwnProperty.call(PLACES, sceneId) ? PLACES[sceneId] : null);

const sent = new Map();          // from -> people, the last to speak at the end
const listening = new Set();
/** Who is in the scene now: { list, now }, or null for the scene's own people. */
export const scenePeople = () => [...sent.values()].pop() || null;

/** True while the people this panel sent are the ones the scene is given, and not another panel's. Whether the scene has places is scenePlaces'. */
export const peopleStand = (from) => sent.has(from) && [...sent.keys()].pop() === from;

/** A panel sends its people, or null to take them back. The last panel to send is the one shown. True when what is shown changed. */
export function setScenePeople(from, people) {
  const before = JSON.stringify(scenePeople()), list = Array.isArray(people?.list) ? people.list.filter(Boolean) : [], now = people?.now || null;
  if (list.length || now) {
    // The same people again keep their turn, so two panels that both refresh do not take the stage from each other in turns.
    if (JSON.stringify(sent.get(from)) !== JSON.stringify({ list, now })) { sent.delete(from); sent.set(from, { list, now }); }
  } else sent.delete(from);
  if (JSON.stringify(scenePeople()) === before) return false;
  for (const fn of [...listening]) tell(fn);
  drawnSoon();
  return true;
}
function tell(fn) { try { fn(scenePeople()); } catch (err) { console.error('scene_people', err); } }
const watching = new Set(); let due = false;
function drawnSoon() {             // once what is being drawn has been: a scene puts its people up as it is told, and itself up just after
  if (due || !watching.size) return;
  due = true; setTimeout(() => { due = false; for (const fn of [...watching]) { try { fn(); } catch (err) { console.error('scene_people', err); } } }, 0);
}
/** livescene.js says so each time it draws a scene or takes one down, whichever scene it is, so nobody has to ask again in a while. */
export const sceneDrawn = () => drawnSoon();
/** fn() after the scene or the people in it were drawn: others, none, or a scene that has just come up, however late. For a panel that looks
    whether there are places, and where the people stand. */
export function onPeopleDrawn(fn) { watching.add(fn); return () => watching.delete(fn); }
/** Where the numbers over the people are, on a page: [{ x, y, w, h }], the ones on the screen only, and not a scene's that is fading out. */
export function peopleSpots(doc = document) {
  const { innerWidth: w = 0, innerHeight: h = 0 } = doc.defaultView || {};
  return [...doc.querySelectorAll('.ls[data-scene] [data-print]')].filter((e) => !e.closest('.ls-ghost')).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0)
    .map((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height })).filter((p) => p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h);
}
/** Where each of them is, and each number over them, on a page: [DOMRect]. Not the rain or snow falling beside them. For what floats over the scene. */
export const peopleStanding = (doc = document) => [...doc.querySelectorAll('.ls :is([data-stands],[data-print])')].filter((e) => !e.closest('.ls-ghost')).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);

/** Their faces, near enough, for words that have to cross somebody: [DOMRect-like]. A figure's head is the top two fifths of it or so (character_kit.js
    draws them big), and the quarter at each side is arms and what they hold. */
export const peopleFaces = (doc = document) => [...doc.querySelectorAll('.ls [data-stands]')].filter((e) => !e.closest('.ls-ghost')).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)
  .map((r) => ({ left: r.left + r.width / 4, right: r.right - r.width / 4, top: r.top, bottom: r.top + r.height * 0.45 }));

/** fn(people or null) at once, and again at each change. Gives back what stops it. */
export function onScenePeople(fn) {
  listening.add(fn); tell(fn); drawnSoon();
  return () => listening.delete(fn);
}
