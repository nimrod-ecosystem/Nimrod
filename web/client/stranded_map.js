// stranded_map.js — THE CAMP OF STRANDED IN TIME, IN NIMROD BRICKS (row 2.881). A game from stranded.js in, brick_builder.js parts and a picture out. No DOM.
//
// Every building is plain bricks on the 40 mm grid, in the colors of its time and place, drawn by brick_builder.js `buildSvg`: the same bricks as the Brick Builder,
// so one of them can be opened there later. The trees are brick_models.js's own.
import { GRID, buildSvg, viewBounds, CORNER } from './brick_builder.js';
import { modelById } from './brick_models.js';
import { ACROSS, DEEP, FIELD, MACHINE, eraById, freePlots, buildingById, goodSpot, nameIn, seasonName } from './stranded.js';

const PLOT = 8, EDGE = 3, BACK = 5;      // cells: a plot is seven and a path; the river and the road are three deep, and the woods five, as a tree is
export const FLOOR = Object.freeze({ w: (EDGE + ACROSS * PLOT) * GRID, d: (BACK + DEEP * PLOT + EDGE) * GRID });
const corner = (plot) => [EDGE + (plot % ACROSS) * PLOT, BACK + Math.floor(plot / ACROSS) * PLOT];
const WATER = '#4f8fb8', WOOD = '#8a6238', STEEL = '#8d99a6', LIGHT = '#f2c14e';

/** A drawer of bricks: `put(x, y, z, wide, high, deep, color)` in cells from a corner; `flat` is a 10 mm plate. */
function pile(id, [ox, oz], out) {
  let n = 0;
  const add = (part, x, y, z, w, h, d, colour) => out.push({ id: `${id}.${n++}`, part, w: w * GRID, l: d * GRID, h, x: (ox + x) * GRID, y: y * GRID, z: (oz + z) * GRID, rot: 0, colour });
  return { put: (x, y, z, w, h, d, colour) => add('brick', x, y, z, w, h * GRID, d, colour), flat: (x, z, w, d, colour) => add('baseplate', x, 0, z, w, 10, d, colour) };
}
// Each stands inside six cells by six. `w` walls, `r` roof.
const DRAW = Object.freeze({
  store: ({ put }, w, r) => { put(1, 0, 1, 4, 3, 4, w); put(1, 3, 1, 4, 1, 4, r); put(2, 4, 2, 2, 1, 2, r); },
  water: ({ put }, w) => { put(0, 0, 2, 6, 1, 1, w); put(0, 0, 3, 6, 1, 1, WATER); put(0, 0, 4, 6, 1, 1, w); },
  house: ({ put }, w, r) => { put(1, 0, 1, 4, 2, 4, w); put(0, 2, 0, 6, 1, 6, r); put(1, 3, 1, 4, 1, 4, r); },
  workshop: ({ put }, w, r) => { put(0, 0, 1, 3, 2, 4, w); put(0, 2, 1, 3, 1, 4, r); put(4, 0, 2, 2, 1, 2, WOOD); },
  market: ({ put }, w, r) => { for (const [x, z] of [[0, 1], [5, 1], [0, 4], [5, 4]]) put(x, 0, z, 1, 2, 1, WOOD); put(2, 0, 2, 2, 1, 2, w); put(0, 2, 1, 6, 1, 4, r); },
  tools: ({ put }, w, r) => { put(1, 0, 1, 3, 2, 3, WOOD); put(1, 2, 1, 3, 1, 3, r); put(5, 0, 1, 1, 1, 4, WOOD); },
  hall: ({ put }, w, r) => { put(0, 0, 0, 6, 1, 6, w); put(1, 1, 1, 4, 2, 4, w); put(1, 3, 1, 4, 1, 4, r); put(2, 4, 2, 2, 1, 2, r); put(2, 5, 2, 1, 2, 1, LIGHT); },
  shed: ({ put }, w, r) => { put(0, 0, 0, 1, 3, 6, w); put(1, 0, 0, 5, 3, 1, w); put(0, 3, 0, 6, 1, 3, r); put(2, 0, 3, 2, 1, 2, STEEL); },
});
const CROP = Object.freeze({ Spring: ['#7a5a3a', 0], Summer: ['#6f9a45', 1], Fall: ['#d8b13f', 1], Winter: ['#b8ab95', 0] });

/** The whole camp as parts. `asking`: a building being given a place, so the free plots are marked. Pure. */
export function campParts(g, { asking = null } = {}) {
  const era = eraById(g.era), [wall, roof, ground] = era.colors, out = [], season = seasonName(g);
  const land = pile('land', [0, 0], out);
  land.flat(0, 0, EDGE, BACK + DEEP * PLOT + EDGE, WATER);
  land.flat(EDGE, BACK + DEEP * PLOT, ACROSS * PLOT, EDGE, ground);
  for (let i = 0; i < ACROSS; i++) {
    const tree = modelById('base-tree')?.build.parts || [];
    // The model stands a cell in from its own corner (brick_models.js buildFrom).
    tree.forEach((p, k) => out.push({ ...p, id: `tree${i}.${k}`, x: p.x + (EDGE + i * PLOT) * GRID, z: p.z - GRID, colour: k === 0 ? WOOD : season === 'Winter' ? '#dfe6e8' : season === 'Fall' ? '#c9853b' : '#5d8a4a' }));
  }
  const field = pile('field', corner(FIELD), out), [green, high] = CROP[season];
  for (let row = 0; row < 3; row++) { if (high && g.crop) field.put(0, 0, row * 2 + 1, 6, 1, 1, green); else field.flat(0, row * 2 + 1, 6, 1, green); }
  // The machine: a bright part for each quarter of it that is done.
  const m = pile('machine', corner(MACHINE), out), done = Math.floor((g.parts / g.need) * 4);
  m.put(1, 0, 1, 4, 1, 4, STEEL); if (done > 0) m.put(1, 1, 1, 1, 3, 1, STEEL); if (done > 1) m.put(4, 1, 4, 1, 3, 1, STEEL); if (done > 2) m.put(2, 1, 2, 2, 2, 2, WATER); if (done > 3) m.put(2, 3, 2, 2, 1, 2, LIGHT);
  for (const b of g.built) DRAW[b.id](pile(`plot${b.plot}`, corner(b.plot), out), wall, roof);
  if (g.making) { const p = pile(`plot${g.making.plot}`, corner(g.making.plot), out); p.flat(0, 0, 6, 6, wall); p.put(0, 0.25, 0, 1, 2, 1, WOOD); p.put(5, 0.25, 0, 1, 2, 1, WOOD); p.put(2, 0.25, 3, 2, 1, 2, wall); }
  if (asking) for (const plot of freePlots(g)) pile(`plot${plot}`, corner(plot), out).flat(0, 0, 6, 6, goodSpot(asking, plot) ? LIGHT : ground);
  // The people, each where the work is: a body in one of the theme's colors and a bright head, so they can be found on a small map.
  const stand = (job, at, n, dx, dz, up = 0) => { const p = pile(`who-${job}`, at, out); for (let i = 0; i < n; i++) { p.put(dx(i), up, dz(i), 1, 1, 1, `theme${(i % 5) + 1}`); p.put(dx(i), up + 1, dz(i), 1, 1, 1, LIGHT); } };
  const [fx, fz] = corner(FIELD), [mx, mz] = corner(MACHINE), roadZ = BACK + DEEP * PLOT;
  stand('farm', [fx, fz], g.jobs.farm, (i) => (i * 2) % 6, (i) => (i < 3 ? 0 : 6));
  stand('machine', [mx, mz], g.jobs.machine, (i) => (i * 2) % 6, (i) => (i < 3 ? 6 : 0));
  stand('gather', [EDGE + 6, 0], g.jobs.gather, (i) => (i % 3) * PLOT + (i > 2 ? 1 : 0), (i) => (i > 5 ? 2 : 4));     // between the trees, at the front
  stand('craft', [EDGE + 1, roadZ], g.jobs.craft, (i) => i * 2, () => 1, 0.25);      // on the road, which is a 10 mm plate
  if (g.making) { const [bx, bz] = corner(g.making.plot); stand('build', [bx, bz], g.jobs.build, (i) => (i * 2) % 6, (i) => (i < 3 ? 6 : 1)); }
  return out;
}
/** The camp in words, for somebody who hears the page. Pure. */
export function campWords(g) {
  const era = eraById(g.era), built = g.built.map((b) => nameIn(era, b.id).toLowerCase());
  return `The camp in ${seasonName(g).toLowerCase()}, with a field and the machine${built.length ? `, and ${built.join(', ')}` : ''}${g.making ? `. Being built: ${nameIn(era, g.making.id).toLowerCase()}` : ''}`;
}
/** The picture. The free plots carry their numbers while a place is being chosen. Pure. */
export function campSvg(g, opts = {}) {
  const parts = campParts(g, opts);
  // The same window every season, so nothing jumps when a roof goes up: six bricks tall holds the highest thing here, a tree or the hall.
  const box = viewBounds(FLOOR, [], 8 * GRID, CORNER);
  const svg = buildSvg(parts, { floor: FLOOR, sockets: false, title: campWords(g), box });
  if (!opts.asking) return svg;
  const marks = freePlots(g).map((plot, i) => { const [x, z] = corner(plot), [px, py] = CORNER.project((x + 3) * GRID, 10, (z + 3) * GRID); return `<text class="st-no" data-plot="${plot}" x="${px.toFixed(1)}" y="${py.toFixed(1)}">${i + 1}</text>`; }).join('');
  return svg.replace(/<\/svg>\s*$/, `${marks}</svg>`);
}
export const spotWords = (id, plot) => (goodSpot(id, plot) ? `beside the ${buildingById(id).likes}, a good spot` : '');
