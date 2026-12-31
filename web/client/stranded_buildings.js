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
//   Florence, 1420: a warehouse with open arches below and grain kept above, as Orsanmichele was built from 1337 (Wikipedia); by 1420 that one was a church. The meeting hall is
//     after the Palazzo Vecchio, built from 1299: battlements, and a tower that isn't in the middle (Wikipedia). Logs came down the Arno in rafts, and one payment for it
//     is from June 15, 1420 (the cathedral works' own records, duomo.mpiwg-berlin.mpg.de). Vines were trained up trees in Tuscany (Crescenzi, by way of a paper on it).
//     Wool cloth was the biggest business (nimrod-research, place-renaissance-italy 021). GUESSED: the blue of the cloth, the farmhouse with a tower, the little roof room, and
//     the gate for the water. There's no dome to see, since it was begun that year.
//   SAWMILLS: the oldest one known, at Hierapolis, is from the 200s AD, and it cut stone. So before 1943 this one is a yard where people split and saw by hand.
import { GRID } from './brick_builder.js';
import { buildFrom } from './brick_models.js';

const DARK = '#3b2e26', PLANK = '#d9b27a', SAWDUST = '#e5c98f', HAY = '#d8b13f', CLAY = '#b5653c', STONE = '#9a9c94', WHITE = '#f1ede2', TURF = '#6f8f4a', SOIL = '#7a5a3a', WOOL = '#3f5f96', GREEN = '#6f9a45', BARN = '#a23b32';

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
  florence(p, l) {                       // open arches below, and the grain up above them
    const { put } = p;
    put(0, 0, 0, 7, 2, 1, l.wall); for (const x of [0, 3, 6]) put(x, 0, 3, 1, 2, 1, STONE); put(1, 0, 3, 2, 1, 1, HAY); put(4, 0, 4, 2, 1, 1, HAY);
    put(0, 2, 0, 7, 3, 3, l.wall); put(0, 2, 3, 7, 1, 1, l.wall); put(0, 3, 3, 1, 1, 1, l.wall); put(1, 3, 3, 1, 1, 1, DARK); put(2, 3, 3, 3, 1, 1, l.wall); put(5, 3, 3, 1, 1, 1, DARK); put(6, 3, 3, 1, 1, 1, l.wall);
    put(0, 4, 3, 7, 1, 1, l.wall); pitched(p, 0, 5, 0, 7, 4, l.roof, { ends: 1 });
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
  florence(p, l) {                       // logs off the river, sawn by hand beside a tiled lean-to
    timber(p); p.put(0, 0, 0, 5, 3, 1, l.wall); p.put(0, 3, 0, 5, 1, 1, l.roof); for (const x of [0, 4]) p.put(x, 0, 2, 1, 2, 1, STONE); p.put(0, 2, 1, 5, 1, 2, l.roof); sawhorse(p, l, 0, 4);
  },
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
  florence(p, l) {                       // a house with a tower, and a vine from tree to tree
    p.put(0, 0, 0, 2, 4, 3, l.wall); p.put(0, 4, 0, 2, 1, 3, l.roof); block(p, 2, 0, 0, 3, 2, 3, l.wall); pitched(p, 2, 2, 0, 3, 3, l.roof);
    for (const x of [6, 8]) p.put(x, 0, 1, 1, 3, 1, l.wood); p.put(7, 1, 1, 1, 1, 1, '#6b4a7a'); p.put(6, 3, 0, 3, 1, 3, '#7f9650'); rows(p, l, 0, 4, 9, 2);
  },
  victory(p, l) {                        // a red barn and a silo
    block(p, 0, 0, 0, 5, 3, 3, BARN, { dx: 2, door: l.wall }); pitched(p, 0, 3, 0, 5, 3, l.steel); p.put(6, 0, 0, 2, 5, 2, l.wall); p.put(6, 5, 0, 2, 1, 2, l.steel); rows(p, l, 0, 4, 9, 2, { ripe: '#d9772b' });
  },
};

// ---- what the smaller ones share: a roof and one thing to stand beside it, of the time and place ---------------------------------------
/** The roof of a time and place, over `w` by `d` at height `y`. */
function crown(p, l, x, y, z, w, d) {
  const { put } = p, corners = () => { for (const [a, b] of [[x, z], [x + w - 1, z], [x + w - 1, z + d - 1]]) put(a, y + 1, b, 1, 1, 1, l.wall); };
  if (l.era === 'catal') { put(x, y, z, w, 1, d, l.roof); put(x + 1, y + 1, z + 1, 1, 1, 1, DARK); }
  else if (l.era === 'egypt') put(x, y, z, w, 1, d, l.roof);
  else if (l.era === 'timbuktu') { put(x, y, z, w, 1, d, l.roof); corners(); }
  else if (l.era === 'florence') { put(x, y, z, w, 1, d, l.roof); put(x + w - 2, y + 1, z, 2, 1, 2, l.wall); put(x + w - 2, y + 2, z, 2, 1, 2, l.roof); }      // a little room up on the tiles
  else if (l.era === 'han') pitched(p, x, y, z, w, d, l.roof, { ends: 1 });
  else if (l.era === 'iceland') pitched(p, x, y, z, w, d, l.roof);
  else if (l.era === 'cahokia') { const n = Math.ceil(d / 2); pitched(p, x, y, z, w, d, l.roof); put(x, y + n, z + n - 1, w, 1, 1, l.wood); }
  else { pitched(p, x, y, z, w, d, l.roof); put(x + w - 1, y + 1, z, 1, 2, 1, STONE); }                                                     // a chimney
}
/** One thing of the time and place, on one cell. */
function beside({ put }, l, x, z) {
  const one = { catal: [3, l.wood], egypt: [2, CLAY], han: [1, STONE, l.light], iceland: [1, l.wood], cahokia: [1, HAY], timbuktu: [2, WHITE], florence: [1, PLANK, WOOL], victory: [2, l.steel, l.light] }[l.era] || [1, l.wood];
  put(x, 0, z, 1, one[0], 1, one[1]);
  if (one[2]) put(x, one[0], z, 1, 1, 1, one[2]);
}
/** What people there make to trade (stranded.js ERAS `goods`), as a color. */
const GOODS = Object.freeze({ catal: '#2b2b33', egypt: WHITE, han: '#b8476a', iceland: '#cfc6b4', cahokia: STONE, timbuktu: WHITE, florence: WOOL, victory: '#8d99a6' });
const goodsOf = (l) => GOODS[l.era] || CLAY;

const house = (p, l) => { block(p, 0, 0, 0, 5, 2, 4, l.wall, { dx: 2, door: l.era === 'victory' ? l.steel : DARK }); crown(p, l, 0, 2, 0, 5, 4); p.put(0, 0, 4, 2, 1, 1, l.season === 'Winter' ? SOIL : GREEN); beside(p, l, 5, 3); };
const workshop = (p, l) => { block(p, 0, 0, 0, 3, 2, 3, l.wall); crown(p, l, 0, 2, 0, 3, 3); p.put(4, 0, 0, 2, 1, 2, l.wood); p.put(4, 1, 0, 1, 1, 1, goodsOf(l)); p.put(5, 1, 1, 1, 1, 1, goodsOf(l)); p.put(0, 0, 3, 2, 1, 1, PLANK); beside(p, l, 4, 3); };
const tools = (p, l) => { block(p, 0, 0, 0, 3, 2, 3, l.wood); crown(p, l, 0, 2, 0, 3, 3); p.put(4, 0, 0, 1, 1, 3, PLANK); p.put(4, 1, 0, 1, 1, 2, PLANK); p.put(3, 0, 2, 1, 2, 1, l.wood); p.put(3, 2, 2, 1, 1, 1, l.era === 'catal' || l.era === 'cahokia' ? STONE : l.steel); beside(p, l, 0, 3); };
/** A stall: a striped cover on posts, and what is for sale in front. In Timbuktu a camel has come with the salt. */
const market = (p, l) => {
  const { put } = p, cloth = { catal: HAY, victory: BARN }[l.era] || goodsOf(l), stripe = [cloth, l.era === 'victory' ? WHITE : l.roof, cloth];
  put(0, 0, 0, 1, 2, 1, l.wood); put(4, 0, 0, 1, 2, 1, l.wood); put(1, 0, 0, 3, 1, 1, l.wall);
  if (l.era === 'han' || l.era === 'cahokia') crown(p, l, 0, 2, 0, 5, 3); else for (let i = 0; i < 3; i++) put([0, 2, 3][i], 2, 0, [2, 1, 2][i], 1, 3, stripe[i]);
  put(0, 0, 2, 1, 2, 1, l.wood); put(4, 0, 2, 1, 2, 1, l.wood); put(1, 0, 3, 2, 1, 1, goodsOf(l)); put(3, 0, 3, 1, 1, 1, HAY);
  if (l.era === 'timbuktu') { put(6, 0, 1, 1, 1, 1, l.wood); put(6, 1, 0, 1, 1, 2, '#c39a62'); put(6, 1, 2, 1, 2, 1, '#c39a62'); } else beside(p, l, 5, 3);
};
/** Over the time machine, which stands on cells 1 to 4 each way and is up to four high: two walls and a roof across the back. */
const shed = (p, l) => { p.put(0, 0, 0, 6, 4, 1, l.wall); p.put(0, 0, 1, 1, 4, 2, l.wall); p.put(0, 0, 3, 1, 2, 3, l.wood); crown(p, l, 0, 4, 0, 6, 3); beside(p, l, 5, 5); };

// ---- water for the fields ------------------------------------------------------------------------------------------------------------
const WATERS = {
  catal({ flat, put }, l) { put(0, 0, 0, 6, 1, 1, SOIL); flat(0, 1, 6, 1, l.water); put(0, 0, 2, 4, 1, 1, SOIL); put(5, 0, 2, 1, 1, 1, CLAY); },
  egypt({ flat, put }, l) { put(0, 0, 0, 6, 1, 1, l.wall); put(0, 0, 1, 1, 1, 2, l.wall); put(5, 0, 1, 1, 1, 2, l.wall); flat(1, 1, 4, 2, l.water); put(2, 1, 0, 1, 2, 1, l.wood); put(2, 3, 0, 1, 1, 3, l.wood); put(2, 2, 2, 1, 1, 1, CLAY); },   // a basin, and a pole with a bucket
  han({ flat, put }, l) { put(0, 0, 0, 6, 1, 1, STONE); flat(0, 1, 6, 1, l.water); put(0, 0, 2, 6, 1, 1, STONE); put(2, 1, 0, 1, 2, 1, l.wood); put(2, 1, 2, 1, 2, 1, l.wood); put(2, 2, 1, 1, 1, 1, l.wood); },
  iceland({ flat, put }, l) { flat(0, 0, 6, 1, TURF); flat(0, 1, 6, 1, l.water); flat(0, 2, 3, 1, TURF); put(3, 0, 2, 1, 1, 1, STONE); put(4, 0, 2, 2, 1, 1, STONE); },
  cahokia({ flat, put }, l) { put(0, 0, 0, 5, 1, 1, TURF); flat(0, 1, 6, 1, l.water); flat(1, 2, 4, 1, l.water); put(0, 0, 2, 1, 1, 1, TURF); put(5, 0, 2, 1, 1, 1, CLAY); put(5, 0, 0, 1, 2, 1, GREEN); },
  timbuktu({ flat, put }, l) { put(0, 0, 0, 3, 1, 1, l.wall); put(0, 0, 1, 1, 1, 1, l.wall); flat(1, 1, 1, 1, l.water); put(2, 0, 1, 1, 1, 1, l.wall); put(0, 0, 2, 3, 1, 1, l.wall); put(1, 1, 0, 1, 2, 1, l.wood); flat(3, 1, 3, 1, l.water); put(5, 0, 2, 1, 1, 1, CLAY); },   // a well
  florence({ flat, put }, l) {           // held back by a wall, and let out through a gate
    flat(0, 0, 2, 3, l.water); put(2, 0, 0, 1, 1, 1, STONE); put(2, 0, 2, 1, 1, 1, STONE); put(2, 0, 1, 1, 2, 1, PLANK); put(2, 1, 0, 1, 2, 1, l.wood); put(2, 1, 2, 1, 2, 1, l.wood); put(2, 3, 0, 1, 1, 3, l.wood);
    flat(3, 1, 3, 1, l.water); put(3, 0, 0, 3, 1, 1, l.roof); put(3, 0, 2, 2, 1, 1, l.roof); put(5, 0, 2, 1, 1, 1, CLAY);
  },
  victory({ flat, put }, l) { put(0, 0, 0, 2, 1, 2, STONE); put(0, 1, 0, 1, 2, 1, l.steel); put(1, 2, 0, 1, 1, 1, l.steel); flat(2, 1, 4, 1, '#4d7f4a'); flat(5, 2, 1, 1, '#4d7f4a'); put(3, 0, 2, 1, 1, 1, l.steel); },   // a pump, a hose, and a bucket
};

// ---- the meeting hall: the biggest thing in the camp, and the one that looks most like where you are ----------------------------------------
const HALL = {
  catal(p, l) { p.put(0, 0, 0, 7, 3, 4, l.wall); p.put(0, 3, 0, 7, 1, 4, l.roof); p.put(1, 4, 1, 3, 1, 2, l.wall); p.put(1, 5, 1, 1, 2, 1, WHITE); p.put(3, 5, 1, 1, 2, 1, WHITE); p.put(5, 4, 2, 1, 1, 1, DARK); p.put(5, 0, 4, 1, 5, 1, l.wood); p.put(0, 0, 4, 3, 1, 1, l.wall); },
  egypt(p, l) { p.put(0, 0, 0, 7, 4, 2, l.wall); for (const x of [0, 2, 4, 6]) p.put(x, 0, 4, 1, 3, 1, x % 4 ? CLAY : WHITE); p.put(0, 3, 2, 7, 1, 3, l.roof); p.put(1, 4, 0, 5, 1, 1, l.roof); p.put(3, 0, 5, 1, 1, 1, l.light); },
  han(p, l) { p.put(0, 0, 0, 7, 1, 5, STONE); block(p, 1, 1, 1, 5, 2, 3, l.wall, { dx: 2, door: BARN }); p.put(0, 3, 0, 7, 1, 5, l.roof); p.put(2, 4, 1, 3, 1, 3, l.wall); pitched(p, 1, 5, 1, 5, 3, l.roof, { ends: 1 }); p.put(3, 0, 5, 1, 1, 1, STONE); },
  iceland(p, l) { block(p, 0, 0, 0, 7, 2, 5, l.wall, { dx: 3, door: l.wood }); pitched(p, 0, 2, 0, 7, 5, l.roof); p.put(1, 0, 5, 1, 2, 1, STONE); p.put(5, 0, 5, 1, 3, 1, STONE); },
  cahokia(p, l) { p.put(0, 0, 0, 7, 1, 5, TURF); p.put(1, 1, 0, 5, 1, 4, TURF); p.put(3, 0, 5, 1, 1, 1, l.wood); p.put(3, 1, 4, 1, 1, 1, l.wood); p.put(2, 2, 1, 3, 1, 2, l.wall); p.put(1, 3, 0, 5, 1, 4, l.roof); p.put(1, 4, 1, 5, 1, 2, l.roof); p.put(5, 2, 0, 1, 1, 1, l.wood); },   // up on a mound
  timbuktu(p, l) { p.put(0, 0, 0, 7, 3, 4, l.wall); p.put(2, 3, 1, 3, 3, 2, l.wall); p.put(3, 6, 1, 1, 1, 1, l.roof); for (const x of [2, 4]) p.put(x, 4, 3, 1, 1, 1, l.wood); for (const x of [0, 6]) p.put(x, 3, 3, 1, 1, 1, l.roof); p.put(3, 0, 4, 1, 2, 1, DARK); for (const x of [1, 5]) p.put(x, 1, 4, 1, 1, 1, l.wood); },
  florence(p, l) {                       // battlements over a plain front, and a tower to one side
    block(p, 0, 0, 0, 7, 3, 4, l.wall, { dx: 3 }); p.put(0, 3, 0, 7, 1, 5, l.wall); for (const x of [0, 2, 4, 6]) p.put(x, 4, 4, 1, 1, 1, l.wall);
    p.put(4, 4, 2, 1, 3, 1, l.wall); p.put(4, 7, 2, 1, 1, 1, l.roof); p.put(2, 0, 4, 3, 1, 1, STONE);
  },
  victory(p, l) { block(p, 0, 0, 0, 7, 3, 4, l.wall, { dx: 3, door: l.roof }); pitched(p, 0, 3, 0, 7, 4, l.roof); p.put(3, 5, 1, 1, 2, 1, l.wall); p.put(3, 7, 1, 1, 1, 1, l.light); p.put(2, 0, 4, 3, 1, 1, STONE); p.put(6, 0, 5, 1, 5, 1, l.steel); },
};

const pick = (shapes) => (p, look) => (shapes[look.era] || shapes.victory)(p, look);
export const STRANDED_BUILDINGS = Object.freeze({
  store: Object.freeze({ label: 'Warehouse', w: 7, d: 5, draw: pick(STORE) }),
  sawmill: Object.freeze({ label: 'Sawmill', w: 8, d: 5, draw: pick(SAWMILL) }),
  farm: Object.freeze({ label: 'Farm', w: 9, d: 7, draw: pick(FARM) }),
  water: Object.freeze({ label: 'Water channel', w: 6, d: 3, draw: pick(WATERS) }),
  house: Object.freeze({ label: 'House', w: 6, d: 5, draw: house }),
  workshop: Object.freeze({ label: 'Workshop', w: 6, d: 4, draw: workshop }),
  market: Object.freeze({ label: 'Market', w: 7, d: 4, draw: market }),
  tools: Object.freeze({ label: 'Tool shed', w: 5, d: 4, draw: tools }),
  hall: Object.freeze({ label: 'Meeting hall', w: 7, d: 6, draw: pick(HALL) }),
  shed: Object.freeze({ label: 'Machine shed', w: 6, d: 6, draw: shed }),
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
