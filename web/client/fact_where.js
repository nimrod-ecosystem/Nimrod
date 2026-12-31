// fact_where.js — WHERE AND WHEN, BESIDE A CARD (row 2.907): a map with its place marked, and a line through time with what else was
// happening then.
//
// Mike, 2026-12-30: "Just using that same dashboard, but instead of where it has the Bible verse, have it did you know ... have the map and
// the timeline tie into some of the did you know", and "you would like to have like a map or a timeline visible when relevant, you could have
// it ... built into it". This is the built-in one: Did you know opens it from the bar, or keeps it open (its row "Map and dates").
//
// CHECKED FIRST (register, repo): nothing new is drawn here. The map is world_map.js, the line is modules/timeline.js, and what else was
// happening is history_hub.js `alsoThen`, as Through history has it. verse_more.js opens the same two for a verse, one part at a time in the
// card's place; here both stand beside the card, because a fact has only these two and the words should stay up.
//
// ONLY WHAT THE ITEM SAYS OF ITSELF: a card with a date and no place gets a line and no map, and the other way round. Neither is worked out
// from its words. It has no buttons of its own (Mike: they belong on the bar); a map is moved with a finger or a mouse, and a mark can be pressed.

import { buildIndex, itemLine, placeWords, readPack, whenKnownWords, RESEARCH_SCHEMA } from './research_index.js';
import { alsoThen, historyItems } from './history_hub.js';
import { esc } from './esc.js';

/** The item and what was happening near then, as the timeline takes them: dated facts, the item's own first (`d0`). PURE. */
export function nearThen(index, item, { wordsAllowed, nowYear } = {}) {
  if (!item?.when) return [];
  const also = alsoThen(historyItems(index, { wordsAllowed }), item, { nowYear }).map((x) => x.item);
  // As facts, whatever they are: a line that shows "everything" leaves out verses and sayings (research_index.js NAMED_KINDS).
  return [item, ...also].map((it, i) => ({ kind: 'fact', status: 'verified', id: `d${i}`, text: itemLine(it), when: it.when }));
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const some = (n) => (n > 1 ? 'Other things near then are on the line too. Press a mark to read one.' : 'Nothing else here has a date near it.');

/**
 * The map and the line for one item, in `el`. Gives back { ready, destroy }. A part that does not load says so, and the other still shows.
 */
export function mountFactWhere(el, { item, index, wordsAllowed = null, now = () => new Date(),
  makeMap = async () => import('./world_map.js'), makeLine = async () => import('./modules/timeline.js') } = {}) {
  let dead = false, map = null, line = null;
  const near = nearThen(index, item, { wordsAllowed, nowYear: now().getFullYear() });
  el.innerHTML = `${item.place ? `<div class="fw-map" data-fw-map role="group" aria-label="Map: ${esc(placeWords(item.place))}"></div><p class="fw-small" data-fw-credit></p>` : ''}
    ${near.length ? '<div class="fw-line" data-fw-line role="group" aria-label="Timeline"></div><p class="fw-small" data-fw-then aria-live="polite"></p>' : ''}`;
  const at = (name) => el.querySelector(`[data-fw-${name}]`);
  async function drawMap() {
    let mod = null;
    try { mod = await makeMap(); } catch (err) { console.warn('fact_where: the map', err); }
    if (dead) return;
    if (!mod) { at('credit').textContent = 'The map did not load.'; return; }
    const { name, lat, lon } = item.place;
    map = mod.createWorldMap(at('map'), { places: [{ id: item.id, name, lat, lon }], at: item.id });
    map.zoom(3);      // a country and its neighbors, as verse_more.js argues
    map.show(item.id);      // again: with the whole world in view the map cannot move up or down, so it opened on the equator
    at('credit').textContent = mod.CREDIT;
    if (!await map.ready && !dead) at('credit').textContent = 'The coastline did not load.';
  }
  async function drawLine() {
    let mod = null;
    try { mod = await makeLine(); } catch (err) { console.warn('fact_where: the timeline', err); }
    if (dead) return;
    if (!mod) { at('then').textContent = 'The timeline did not load.'; return; }
    let s = { source: 'research', show: 'fact', sel: 'd0' };
    // Its own card and buttons are put away (modules.css .fw-line): the card is beside it, and a mark that is pressed is said under the line.
    line = mod.mountTimeline(at('line'), { state: { get: () => s, set: (p) => { s = { ...s, ...p }; } }, now,
      getIndex: async () => buildIndex([readPack({ schema: RESEARCH_SCHEMA, items: near })]),
      onChoose: ({ item: it }) => { if (!dead) at('then').textContent = it.id === 'd0' ? some(near.length) : `${cap(whenKnownWords(it.when))}: ${it.text}`; } });
  }
  const ready = Promise.all([item.place ? drawMap() : null, near.length ? drawLine() : null]).then(() => {});
  return { ready, destroy() { dead = true; map?.destroy(); line?.destroy(); map = line = null; el.innerHTML = ''; } };
}
