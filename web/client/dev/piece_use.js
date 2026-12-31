// piece_use.js - HOW MANY PLACES USE EACH THEMED PIECE, SO THE BUSIEST ARE MADE FIRST (row 2.830).
//
// Mike, 2026-12-26: "how often does this or that piece get used? ... if, for example, a road piece or a wall, you know, a
// wallpaper pattern or something gets used more often than sync [a kitchen sink], then we know to fill in more themes, road
// pieces right away ... by how often things get used, we can determine the priority of making it."
//
// COUNTED FROM THE SITE ITSELF: its modules, the rooms it comes with, and the dashboards it offers. Nobody is watched and
// nothing is sent. SO IT SAYS WHERE A PIECE CAN BE SEEN, NOT HOW OFTEN IT IS: a deck of cards somebody plays with all day
// counts once. Totals of real use are Mike's to decide first; nothing here collects any.
import { CATALOG } from '../modules_catalog.js';
import { PREBUILT_DASHBOARDS } from '../dashboards.js';
import { ROOM_PRESETS } from '../room_presets.js';
import { PLACES, HOMES, PARK_SCENES, TOWN_DRESS } from '../town.js';
import { FURNITURE, KIT_PIECES } from '../room_parts.js';

/* ---------- THE ROOMS THE SITE COMES WITH, each once: the starting rooms, every theme's homes and park, the town's shops. ---------- */
const themes = Object.keys(TOWN_DRESS);
export const ROOMS = [
  ...Object.entries(ROOM_PRESETS).map(([id, p]) => ({ id, from: 'starting room', items: p.recipe.items })),
  // A place every theme has its own of is never shown as written in PLACES, so it is not counted.
  ...Object.entries(PLACES).filter(([id, p]) => p.recipe && themes.some((t) => !HOMES[t]?.[id])).map(([id, p]) => ({ id, from: 'town', items: p.recipe.items })),
  ...Object.entries(HOMES).flatMap(([t, homes]) => Object.entries(homes).filter(([, h]) => h.recipe).map(([id, h]) => ({ id: `${t} ${id}`, from: 'town', items: h.recipe.items }))),
  ...Object.entries(PARK_SCENES).map(([t, s]) => ({ id: `${t} park`, from: 'park', items: s.parts })),
];

/* ---------- WHAT KIND OF PIECE EACH ONE IS. By kind, because a theme's own pieces are each in that theme's rooms and no other:
   a menorah is in two rooms and a jack-o'-lantern in four, which says nothing about what the NEXT theme needs. A piece not
   named here is a light if it glows, else something for the wall or something standing there. ---------- */
const KINDS = {
  Window: ['window'], Rug: ['rug', 'rangoliMat'], Bed: ['bed'], Door: ['door'],
  Seat: ['sofa', 'armchair', 'throne', 'bench'],
  'Plant or flowers': ['plant', 'hangingPlant', 'tulipPot', 'roseVase', 'cloverPlanter'],
  'Fire or stove': ['fireplace', 'woodStove', 'boiler'],
  'Shelf, cabinet or chest': ['bookshelf', 'cabinet', 'wallShelf', 'chest', 'potionShelf'],
  'Table or desk': ['desk', 'sideTable', 'workbench', 'pottingBench', 'pieTable'],
  Light: ['tableLamp', 'floorLamp', 'candelabra', 'streetLamp'],
  'Tree or bush': ['tree', 'pine', 'bareTree', 'bush', 'xmasTree'],
  Hill: ['hill'],
};
const KIND_OF = Object.fromEntries(Object.entries(KINDS).flatMap(([k, ids]) => ids.map((id) => [id, k])));
const MOUNTS = { frame: 'Picture frame', sign: 'Name sign', clock: 'Clock', calendar: 'Calendar', cat: 'Nimrod the cat' };
export function kindOf(item) {
  if (!item.part) return MOUNTS[item.kind] || null;                       // a place for a module is not a piece to draw
  const def = FURNITURE[item.part];
  return KIND_OF[item.part] || (def?.glow ? 'Light' : def?.on === 'wall' ? 'Something else for the wall' : 'Something else that stands there');
}

/** [[kind, how many rooms have one], ...], the most used first. Every room indoors has a wall and a floor. */
export function roomPieces(rooms = ROOMS) {
  const n = {};
  const add = (k) => { n[k] = (n[k] || 0) + 1; };
  for (const r of rooms) {
    if (r.from !== 'park') { add('Wall'); add('Floor'); }
    new Set(r.items.map(kindOf).filter(Boolean)).forEach(add);
  }
  return Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/* ---------- WHERE EACH LINE OF theme_coverage.js IS SEEN. ----------
   `files`: a module counts when it is one of these, or loads one itself. Not "loads it at any distance": every module reaches
     nearly every file that way (142 of 142 for the playing cards), which orders nothing.
   `all`: it is behind or around every panel. `screen`: the screen itself shows it, whatever is on it, some of the time.
   `rooms`: which rooms it is in. A line with none of these is seen nowhere yet, and goes last. */
const has = (test) => (r) => r.items.some(test);
const SEEN = {
  site: { all: true }, scene: { all: true, rooms: has((i) => i.part === 'window') }, halo: { all: true },
  // One module of over a hundred, so counting alone puts it nearly last. But it is what somebody TALKS with, all day: first.
  tokens: { files: ['modules/board.js'], first: true },
  themedPictures: { files: ['aac_themed.js'] },
  cards: { files: ['card_deck.js', 'playing_cards.js'] },
  bricks: { files: ['modules/rhythm.js'] },                               // what is missing on this line is the rhythm game's floor tiles
  songStage: { files: ['rhythm_stage.js'] },
  marks: { files: ['answer_mark.js'] },
  materials: {},                                                          // nothing draws with them yet (sheet_colours.js)
  outfits: { files: ['character_kit.js', 'avatar_figure.js'] },
  catOutfit: { files: ['cat_kit.js', 'cast.js', 'artwork.js'], rooms: has((i) => i.kind === 'cat') },
  dndPicture: { screen: true },
  town: { files: ['town.js', 'town_scene.js'], rooms: (r) => r.from !== 'starting room' },
  roadside: { files: ['roadside_art.js'] },                               // nothing draws it yet (2026-12-27)
  kit: { files: ['theme_kits.js', 'room_parts.js', 'room_scene.js'], rooms: has((i) => KIT_PIECES.includes(i.part) && FURNITURE[i.part].world !== 'any') },   // an 'any' piece needs no new version
};
export const SEEN_LINES = Object.keys(SEEN);

const IMPORTS = /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[\w./-]+\.js)['"]/g;
/** The files a module's own source loads, named from web/client: 'card_deck.js', 'modules/board.js'. Pure. */
export const loads = (src) => [...String(src).matchAll(IMPORTS)].map((m) => (m[1].startsWith('../') ? m[1].slice(3) : `modules/${m[1].slice(2)}`));

/**
 * { lines: { id: { modules, rooms, dashboards, score } }, of: { modules, rooms, dashboards }, pieces }.
 * THE ORDER is the three SHARES added up, not the three counts: there are over a hundred rooms and a dozen dashboards, so by
 * plain counts the rooms would decide everything. AGAINST: it says a dashboard in twelve is worth ten rooms, which nobody
 * measured. It only has to put the busy ones before the rare ones; the counts are printed beside it for whoever disagrees.
 */
export async function pieceUse({ read = async (type) => { const r = await fetch(`../modules/${type}.js`); return r.ok ? r.text() : ''; } } = {}) {
  // Some panels share a file (the settings pages) and have none by their own name: they still count for a line around every panel.
  const types = [...new Set(CATALOG.map((c) => c.type))];
  const found = await Promise.all(types.map(async (type) => ({ type, files: [`modules/${type}.js`, ...loads(await read(type).catch(() => ''))] })));
  // A dashboard built in a room shows the room itself, whatever is on its walls: `scene.kind` is 'room'.
  const boards = Object.values(PREBUILT_DASHBOARDS).map((d) => new Set([...d.modules.map((m) => m.type), d.layout?.scene?.kind].filter(Boolean)));
  const of = { modules: found.length, rooms: ROOMS.length, dashboards: boards.length };
  const lines = {};
  for (const [id, s] of Object.entries(SEEN)) {
    const used = new Set(found.filter((m) => s.all || (s.files || []).some((f) => m.files.includes(f))).map((m) => m.type));
    const n = { modules: used.size, rooms: s.rooms ? ROOMS.filter(s.rooms).length : 0,
      dashboards: s.all || s.screen ? boards.length : boards.filter((b) => [...b].some((t) => used.has(t))).length };
    lines[id] = { ...n, score: Object.keys(of).reduce((a, k) => a + (of[k] ? n[k] / of[k] : 0), s.first ? 3 : 0) };   // 3: more than the shares can add up to
  }
  return { lines, of, pieces: roomPieces() };
}
