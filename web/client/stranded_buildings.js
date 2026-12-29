// stranded_buildings.js — THE BUILDINGS OF STRANDED IN TIME, IN NIMROD BRICKS, EACH IN THE SHAPE OF ITS TIME AND PLACE (row 2.883). No DOM.
//
// Mike, 2026-12-28: "maybe that could be something that someone else could even work on, is starting to design different like warehouses and sawmills and farms".
//
// CHECKED FIRST (register.py --find building, house, barn, farm, mill, roof, tree, town, brick model): brick_models.js has a house, a lighthouse, and a bridge of no
// particular time; stranded_map.js had eight buildings of one shape each, recolored; lamplighter.js has towers. No warehouse, sawmill, or farm, and nothing that
// changes shape with its time. The bricks are brick_builder.js's, and `buildingModel` goes through brick_models.js, so the Brick Builder and World Builder can open one.
//
// EACH IS { label, w, d, draw(p, look) }. `w`, `d`: its ground in 40 mm cells, the same in every era, so a place on the map that fits one fits them all.
//   p.put(x, y, z, wide, high, deep, color)   a brick, in cells from the back left corner
//   p.flat(x, z, wide, deep, color)           a 10 mm plate on the ground
//   look { era, wall, roof, ground, wood, water, steel, light, season }   what it is painted with. `era` picks the shape.
// The front and the right side face you: tall things go at the back left.
//
// ABOUT 12 BRICKS EACH, because the map has some 90 trees on it too (dev/stranded_buildings_test.html counts them, and looks for bricks in the same space).
//
// WHAT THE SHAPES STAND ON, looked up 2026-12-28. Everything not named here is a drawing and not a claim.
//   Çatalhöyük: houses wall to wall, in by a ladder from the roof (stranded.js ERAS).
//   Egypt: round mud-brick silos with domes (halshs hal-04544285). Sawing a timber tied to a post: the model of a carpenters' shop from Meketre's tomb, in Cairo (mk-tomb-models.net 193).
//   Han: granaries up on feet with wide tiled roofs, as the pottery ones in tombs are (Harvard 2006.170.203, Ackland, Toledo).
//   Iceland: birch frames in thick turf (stranded.js ERAS).   Cahokia: a granary partly below the ground was dug up there (Illinois State Museum), so ours sits low.
//   SAWMILLS: the oldest one known, at Hierapolis, is from the 200s AD, and it cut stone. So before 1943 this one is a yard where people split and saw by hand.
import { GRID } from './brick_builder.js';
import { buildFrom } from './brick_models.js';

const DARK = '#3b2e26', PLANK = '#d9b27a', SAWDUST = '#e5c98f', HAY = '#d8b13f', CLAY = '#b5653c', STONE = '#9a9c94', WHITE = '#f1ede2', TURF = '#6f8f4a', SOIL = '#7a5a3a', GREEN = '#6f9a45', BARN = '#a23b32';

// ---- pieces several of them use --------------------------------------------------------------------------------------------------
/** A block with a door in its front: `w` wide, `h` high, `d` deep, the door `dx` in from the left, `dw` wide and `dh` high. */
function block({ put }, x, y, z, w, h, d, color, { dx = 1, dw = 1, dh = 2, door = DARK } = {}) {
  put(x, y, z, w, h, d - 1, color);
  const f = z + d - 1;
  if (dx) put(x, y, f, dx, h, 1, color);
  put(x + dx, y, f, dw, dh, 1, door);
  if (h > dh) put(x + dx, y + dh, f, dw, h - dh, 1, color);
  if (dx + dw < w) put(x + dx + dw, y, f, w - dx - dw, h, 1, color);
}
/** A pitched roof in steps, its ridge from left to right: each step is a cell less at the front and the back. */
function pitched({ put }, x, y, z, w, d, color, { steps = 9, ends = 0 } = {}) {
  for (let i = 0; i < steps && d - 2 * i > 0 && w - 2 * i * ends > 0; i++) put(x + i * ends, y + i, z + i, w - 2 * i * ends, 1, d - 2 * i, color);
}
const FIELD = Object.freeze({ Spring: [SOIL, 0], Summer: [GREEN, 1], Fall: [HAY, 1], Winter: ['#b8ab95', 0] });
/** Rows of a crop from left to right, with a bare row between: soil in spring, green in summer, ripe in fall, and bare in winter. `tall`: how high when grown. */
function rows({ put, flat }, l, x, z, w, n, { tall = 1, ripe = HAY, between = SOIL } = {}) {
  const [color, up] = FIELD[l.season] || FIELD.Summer, now = l.season === 'Fall' ? ripe : color;
  for (let i = 0; i < n; i++) {
    if (up) put(x, 0, z + i * 2, w, tall, 1, now); else flat(x, z + i * 2, w, 1, now);
    if (i < n - 1) flat(x, z + i * 2 + 1, w, 1, l.season === 'Winter' ? FIELD.Winter[0] : between);
  }
}
/** Logs in a heap at the back right, and boards at the front right. */
function timber({ put }, log = '#8a6238') { put(5, 0, 0, 3, 1, 1, log); put(5, 0, 1, 3, 1, 1, log); put(5, 1, 0, 3, 1, 1, log); put(6, 0, 3, 2, 1, 2, PLANK); }
/** A log up on two trestles with a saw in it: how boards were made by hand. */
function sawhorse({ put }, l, x, z) { put(x, 0, z, 1, 1, 1, l.wood); put(x + 3, 0, z, 1, 1, 1, l.wood); put(x, 1, z, 2, 1, 1, PLANK); put(x + 2, 1, z, 1, 2, 1, l.steel); put(x + 3, 1, z, 1, 1, 1, PLANK); }

// ---- the warehouse ---------------------------------------------------------------------------------------------------------------
const STORE = {
  catal(p, l) {                          // rooms wall to wall; the way in is the ladder and the hatch
    p.put(0, 0, 0, 4, 3, 3, l.wall); p.put(4, 0, 0, 3, 2, 3, l.wall); p.put(0, 0, 3, 3, 2, 2, l.wall);
    p.put(0, 3, 0, 4, 1, 3, l.roof); p.put(1, 4, 1, 1, 1, 1, DARK); p.put(3, 0, 3, 1, 5, 1, l.wood);
    p.put(5, 2, 1, 1, 1, 1, DARK); p.put(5, 0, 3, 1, 1, 1, CLAY); p.put(5, 0, 4, 1, 1, 1, HAY); p.put(6, 0, 3, 1, 1, 1, CLAY);
  },
  egypt(p, l) {                          // two round silos in a yard
    for (const x of [0, 4]) {
      p.put(x, 0, 0, 3, 3, 3, l.wall); p.put(x + 1, 3, 0, 1, 1, 3, l.wall); p.put(x, 3, 1, 1, 1, 1, l.wall); p.put(x + 2, 3, 1, 1, 1, 1, l.wall); p.put(x + 1, 4, 1, 1, 1, 1, l.roof);
    }
    p.put(3, 0, 1, 1, 2, 1, l.roof); p.put(0, 0, 4, 2, 1, 1, l.roof); p.put(4, 0, 4, 3, 1, 1, l.roof); p.put(5, 0, 3, 1, 1, 1, HAY);
  },
  han(p, l) {                            // up on feet, away from the damp and the mice
    for (const [x, z] of [[1, 1], [5, 1], [1, 3], [5, 3]]) p.put(x, 0, z, 1, 1, 1, STONE);
    block(p, 1, 1, 1, 5, 2, 3, l.wall, { dx: 2 });
    p.put(3, 0, 4, 1, 1, 1, l.wood); pitched(p, 0, 3, 0, 7, 5, l.roof, { ends: 1 });
  },
  iceland(p, l) {                        // a long low house of turf, with a wooden front to its door
    block(p, 0, 0, 0, 7, 2, 4, l.wall, { dx: 3, door: l.wood });
    pitched(p, 0, 2, 0, 7, 4, l.roof);
    p.put(1, 0, 4, 1, 1, 1, l.wood); p.put(5, 0, 4, 2, 1, 1, l.wood); p.put(5, 1, 4, 1, 1, 1, WHITE);
  },
  cahokia(p, l) {                        // low walls and a big roof of thatch
    block(p, 1, 0, 1, 5, 1, 4, l.wall, { dx: 2, dh: 1 });
    pitched(p, 0, 1, 0, 7, 4, l.roof); p.put(0, 3, 1, 7, 1, 1, l.wood); p.put(6, 0, 4, 1, 1, 1, CLAY); p.put(0, 0, 4, 1, 1, 1, HAY);
  },
  timbuktu(p, l) {                       // thick mud walls with beams that stick out, and slabs of salt
    p.put(0, 0, 0, 5, 4, 4, l.wall); for (const [x, z] of [[0, 0], [4, 0], [0, 3], [4, 3]]) p.put(x, 4, z, 1, 1, 1, l.roof); p.put(2, 4, 3, 1, 2, 1, l.roof);
    p.put(2, 0, 4, 1, 2, 1, l.wood); for (const x of [1, 3]) p.put(x, 2, 4, 1, 1, 1, l.wood);
    p.put(5, 0, 1, 2, 1, 2, WHITE); p.put(5, 1, 1, 1, 1, 2, WHITE); p.put(5, 2, 2, 1, 1, 1, l.wood);
  },
  victory(p, l) {                        // red brick, a loading dock, and a big door
    p.put(0, 0, 4, 7, 1, 1, STONE); block(p, 0, 0, 0, 7, 4, 4, l.roof, { dx: 2, dw: 2, dh: 3, door: l.steel });
    p.put(0, 4, 0, 7, 1, 4, l.wall); p.put(1, 5, 1, 2, 1, 2, l.steel); p.put(5, 5, 2, 1, 2, 1, l.wood); p.put(5, 1, 4, 1, 1, 1, PLANK); p.put(6, 1, 4, 1, 2, 1, PLANK);
  },
};

// ---- the sawmill -----------------------------------------------------------------------------------------------------------------
const SAWMILL = {
  catal(p, l) { timber(p); p.put(0, 0, 0, 4, 2, 1, l.wall); p.put(0, 0, 2, 1, 2, 1, l.wood); p.put(3, 0, 2, 1, 2, 1, l.wood); p.put(0, 2, 0, 4, 1, 3, l.roof); split(p); },
  egypt(p, l) {                          // the timber is tied upright to a post, and sawn from the top
    timber(p, '#a8814f'); p.put(0, 0, 0, 4, 2, 1, l.wall); p.put(0, 0, 1, 1, 2, 2, l.wall); p.put(0, 2, 0, 4, 1, 3, l.roof);
    p.put(3, 0, 2, 1, 2, 1, l.wood); p.put(2, 0, 4, 1, 4, 1, l.wood); p.put(3, 0, 4, 1, 3, 1, PLANK); p.put(3, 3, 4, 1, 1, 1, l.steel);
  },
  han(p, l) { timber(p); p.put(0, 0, 0, 1, 3, 1, l.wood); p.put(4, 0, 0, 1, 3, 1, l.wood); p.put(1, 0, 0, 3, 2, 1, l.wall); p.put(0, 0, 2, 1, 3, 1, l.wood); p.put(4, 0, 2, 1, 3, 1, l.wood); pitched(p, 0, 3, 0, 5, 3, l.roof); sawhorse(p, l, 0, 4); },
  iceland(p, l) { timber(p, '#a39a8c'); p.put(0, 0, 0, 5, 2, 1, l.wall); p.put(0, 0, 1, 1, 2, 2, l.wall); p.put(4, 0, 1, 1, 2, 2, l.wall); pitched(p, 0, 2, 0, 5, 3, l.roof); sawhorse(p, l, 0, 4); },
  cahokia(p, l) { timber(p); for (const [x, z] of [[0, 0], [3, 0], [0, 2], [3, 2]]) p.put(x, 0, z, 1, 2, 1, l.wood); pitched(p, 0, 2, 0, 4, 3, l.roof); split(p); },
  timbuktu(p, l) { timber(p, '#a8814f'); p.put(0, 0, 0, 5, 3, 1, l.wall); p.put(0, 3, 0, 1, 1, 1, l.roof); p.put(4, 3, 0, 1, 1, 1, l.roof); p.put(0, 0, 2, 1, 2, 1, l.wood); p.put(4, 0, 2, 1, 2, 1, l.wood); p.put(0, 2, 1, 5, 1, 2, HAY); sawhorse(p, l, 0, 4); },
  victory(p, l) {                        // the real thing: a round blade, a log on its way to it, and a stack
    timber(p); p.put(0, 0, 0, 5, 3, 2, l.wall); pitched(p, 0, 3, 0, 5, 2, l.roof, { steps: 1 }); p.put(0, 4, 0, 1, 3, 1, l.steel); p.put(3, 4, 0, 1, 1, 1, SAWDUST);
    p.put(0, 0, 3, 5, 1, 1, l.steel); p.put(2, 1, 3, 1, 3, 1, WHITE); p.put(1, 2, 3, 1, 1, 1, WHITE); p.put(3, 2, 3, 1, 1, 1, WHITE); p.put(0, 0, 4, 3, 1, 1, '#8a6238'); p.put(3, 0, 4, 1, 1, 1, SAWDUST);
  },
};
/** A log split with wedges, before there were saws for it. */
function split({ put }) { put(0, 0, 4, 4, 1, 1, '#8a6238'); put(1, 1, 4, 1, 1, 1, STONE); put(3, 1, 4, 1, 1, 1, STONE); }

// ---- the farm --------------------------------------------------------------------------------------------------------------------
/** A sheep (or a pig, by its color), two bricks. */
const animal = ({ put }, x, z, color = WHITE, head = DARK) => { put(x, 0, z, 2, 1, 1, color); put(x + 2, 0, z, 1, 1, 1, head); };
const FARM = {
  catal(p, l) { p.put(0, 0, 0, 4, 2, 3, l.wall); p.put(0, 2, 0, 4, 1, 3, l.roof); p.put(1, 3, 1, 1, 1, 1, DARK); p.put(4, 0, 1, 1, 4, 1, l.wood); p.put(5, 0, 0, 4, 1, 1, l.wall); animal(p, 6, 2); rows(p, l, 0, 4, 9, 2); },
  egypt(p, l) {                          // a channel brings the river to the rows
    block(p, 0, 0, 0, 4, 2, 3, l.wall, { dx: 2 }); p.put(0, 2, 0, 4, 1, 3, l.roof); p.put(6, 0, 1, 1, 4, 1, l.wood); p.put(5, 4, 0, 3, 1, 3, GREEN);
    p.flat(0, 3, 9, 1, l.water); rows(p, l, 0, 4, 9, 2, { between: l.water });
  },
  han(p, l) { block(p, 0, 0, 0, 5, 2, 3, l.wall, { dx: 2 }); pitched(p, 0, 2, 0, 5, 3, l.roof); animal(p, 6, 1, '#d9a08c', '#c07f6b'); p.put(5, 0, 0, 4, 1, 1, l.wood); rows(p, l, 0, 4, 9, 2, { ripe: '#c98f2e' }); },
  iceland(p, l) { block(p, 0, 0, 0, 5, 1, 3, l.wall, { dx: 2, dh: 1, door: l.wood }); pitched(p, 0, 1, 0, 5, 3, l.roof); p.put(6, 0, 0, 2, 2, 2, HAY); p.put(6, 2, 0, 2, 1, 1, HAY); animal(p, 6, 2); rows(p, l, 0, 4, 9, 2, { between: TURF }); },
  cahokia(p, l) { block(p, 1, 0, 1, 3, 2, 2, l.wall); pitched(p, 0, 2, 0, 5, 3, l.roof); p.put(6, 0, 1, 1, 2, 1, l.wood); p.put(8, 0, 1, 1, 2, 1, l.wood); p.put(6, 2, 1, 3, 1, 1, HAY); rows(p, l, 0, 4, 9, 2, { tall: 2 }); },
  timbuktu(p, l) { block(p, 0, 0, 0, 4, 3, 3, l.wall, { dx: 2 }); p.put(0, 3, 0, 1, 1, 1, l.roof); p.put(3, 3, 0, 1, 1, 1, l.roof); p.put(3, 3, 2, 1, 1, 1, l.roof); p.put(6, 0, 0, 2, 2, 2, l.wall); p.put(6, 2, 0, 2, 1, 2, HAY); rows(p, l, 0, 4, 9, 2, { between: l.water }); },
  victory(p, l) {                        // a red barn and a silo
    block(p, 0, 0, 0, 5, 3, 3, BARN, { dx: 2, door: l.wall }); pitched(p, 0, 3, 0, 5, 3, l.steel); p.put(6, 0, 0, 2, 5, 2, l.wall); p.put(6, 5, 0, 2, 1, 2, l.steel); rows(p, l, 0, 4, 9, 2, { ripe: '#d9772b' });
  },
};

const pick = (shapes) => (p, look) => (shapes[look.era] || shapes.victory)(p, look);
export const STRANDED_BUILDINGS = Object.freeze({
  store: Object.freeze({ label: 'Warehouse', w: 7, d: 5, draw: pick(STORE) }),
  sawmill: Object.freeze({ label: 'Sawmill', w: 8, d: 5, draw: pick(SAWMILL) }),
  farm: Object.freeze({ label: 'Farm', w: 9, d: 7, draw: pick(FARM) }),
});

// ---- outside the game ------------------------------------------------------------------------------------------------------------
/** What a building is painted with. `era`: one of stranded.js ERAS (its id and its three colors). Pure. */
export const lookOf = (era, season = 'Summer') => ({ era: era.id, wall: era.colors[0], roof: era.colors[1], ground: era.colors[2], wood: '#8a6238', water: '#4f8fb8', steel: '#8d99a6', light: '#f2c14e', season });
/** A building's bricks from its own corner, as brick_builder.js parts. Pure. */
export function buildingParts(id, look) {
  const out = [], add = (part, x, y, z, w, h, d, colour) => out.push({ id: `p${out.length + 1}`, part, w: w * GRID, l: d * GRID, h, x: x * GRID, y: y * GRID, z: z * GRID, rot: 0, colour });
  STRANDED_BUILDINGS[id].draw({ put: (x, y, z, w, h, d, c) => add('brick', x, y, z, w, h * GRID, d, c), flat: (x, z, w, d, c) => add('baseplate', x, 0, z, w, 10, d, c) }, look);
  return out;
}
/** The same as a model of its own, for the Brick Builder, World Builder, and the Module Maker. Pure. */
export const buildingModel = (id, look) => buildFrom(buildingParts(id, look), STRANDED_BUILDINGS[id].label);
