// postcard_train_art.js — the drawing for Postcard Express (row 2.767): the houses, the train, the trees. Ours, in SVG.
//
// Everything is drawn around 0,0 in a map where one track is 100 long. Colors are the theme's: its five brick colors for
// roofs and cars, and its text and surface for lines and walls. A house is told from the others by its SHAPE, never by color alone.

import { paletteVar } from './brick_face.js';

const WALL = 'var(--surface, Canvas)', INK = 'var(--text-strong, var(--text, CanvasText))';
const p = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
const c = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const door = (x = 0, y = 19) => p(`M${x - 4} ${y}v-8a4 4 0 0 1 8 0v8z`, INK);

const HOUSES = {
  tree: () => p('M-4 19l2-16h4l2 16z', paletteVar(3)) + c(-9, -3, 10, paletteVar(0)) + c(9, -3, 10, paletteVar(0)) + c(0, -10, 11, paletteVar(0))
    + c(0, -5, 5.5, INK) + c(-2, -6, 1.6, WALL) + c(2, -6, 1.6, WALL),
  lighthouse: () => p('M-8 19l3-27h10l3 27z', WALL) + p('M-6.9 9l.9-8h12l.9 8z', paletteVar(3)) + p('M-6 -8h12v-7h-12z', paletteVar(2)) + p('M-7 -15l7-6 7 6z', INK)
    + p('M8 -12l10-5v10zM-8 -12l-10-5v10z', paletteVar(2), 'opacity=".7"'),
  castle: () => p('M-17 19v-26h5v4h4v-4h4v4h8v-4h4v4h4v-4h5v26z', paletteVar(4)) + p('M0 -3v-16l10 4-10 4', paletteVar(3)) + door(),
  igloo: () => p('M-18 19a18 20 0 0 1 36 0z', WALL) + p('M-17 9h34M-13 2h26M-6 9v-7M7 9v-7M0 2v-3', 'none') + p('M-6 19v-5a6 6 0 0 1 12 0v5z', INK),
  teapot: () => p('M-14 19a15 15 0 1 1 28 0z', paletteVar(2)) + p('M13 11q8 -1 8 -13l-3 0q-1 7 -6 8z', paletteVar(2)) + p('M-14 2q-9 0-8 8t10 5', 'none', 'stroke-width="3"')
    + c(0, -4, 3.4, INK) + door(),
  boat: () => p('M-19 8h38l-6 11h-26z', paletteVar(3)) + p('M0 8v-28', 'none') + p('M2 -18l14 20h-14z', WALL) + p('M-2 -14v16h-11z', WALL) + p('M0 -20l-8 2 8 3', INK),
  workshop: () => p('M-16 19v-20l8 -8v8l8 -8v8l8 -8v8h8v20z', paletteVar(1)) + p('M9 -6v-14h5v14z', INK) + p('M-12 5h7v6h-7zM5 5h7v6h-7z', WALL) + door(),
  bakery: () => p('M-15 19v-18h30v18z', WALL) + p('M-19 1l5-12h28l5 12z', paletteVar(3)) + p('M-9 1l2-12h6v12zM9 1l-2-12h-1v12z', WALL) + p('M4 6h8v7h-8z', paletteVar(2)) + door(-5),
};
export const HOUSE_KINDS = Object.freeze(Object.keys(HOUSES));
export const houseSvg = (kind) => `<g stroke="${INK}" stroke-width="1.6" stroke-linejoin="round">${(HOUSES[kind] || HOUSES.bakery)()}</g>`;

/** An envelope while a card is still to come; a tick once it has. */
export const envelopeSvg = (done) => `<g stroke="${INK}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${done
  ? `${c(0, 0, 8, WALL)}<path d="M-4 0l3 3.5 5-7" fill="none" stroke-width="2.6"/>`
  : `<rect x="-10" y="-7" width="20" height="14" rx="1.5" fill="${WALL}"/><path d="M-10 -6l10 8 10-8" fill="none"/>`}</g>`;
export const postOfficeSvg = () => `<g stroke="${INK}" stroke-width="1.6" stroke-linejoin="round">${p('M-16 19v-20h32v20z', paletteVar(1))}${p('M-20 -1l20-14 20 14z', WALL)}${door(8)}</g>`
  + `<g transform="translate(-6 9) scale(.7)">${envelopeSvg(false)}</g>`;

/** Trees, a pond or some flowers for an empty square. `n` picks which, so a map keeps its scenery. */
export function sceneSvg(n) {
  const line = `stroke="${INK}" stroke-width="1.2" stroke-opacity=".55"`;
  const tree = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">${p('M-2 12v-8h4v8z', paletteVar(3))}${p('M0 -16l10 20h-20z', paletteVar(0))}</g>`;
  const round = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">${p('M-2 12v-8h4v8z', paletteVar(3))}${c(0, -4, 10, paletteVar(0))}</g>`;
  const flower = (x, y, i) => `${[0, 1, 2, 3, 4].map((k) => c(x + 3.4 * Math.cos(k * 1.2566), y + 3.4 * Math.sin(k * 1.2566), 2.6, paletteVar(i))).join('')}${c(x, y, 2.2, WALL)}`;
  return `<g ${line}>${[
    () => tree(-10, 2, 1) + tree(9, -4, 0.8) + tree(6, 12, 0.7),
    () => `<ellipse cx="0" cy="3" rx="22" ry="12" fill="${paletteVar(1)}"/>` + p('M-10 1q4 -3 8 0t8 0M-4 7q4 -3 8 0', 'none', `stroke="${WALL}" stroke-opacity="1"`),
    () => flower(-11, 5, 2) + flower(0, -7, 3) + flower(12, 3, 2) + flower(2, 11, 4),
    () => round(-9, 0, 1) + round(10, 5, 0.8),
  ][n % 4]()}</g>`;
}

const wheels = (xs) => xs.map((x) => c(x, 8, 3.6, INK) + c(x, -8, 3.6, INK)).join('');
/** Seen from above, pointing right, so it can be turned any way. */
export const engineSvg = () => `<g stroke="${INK}" stroke-width="1.6" stroke-linejoin="round">${wheels([-7, 6])}`
  + `${p('M-13 -8h17q11 1 11 8t-11 8h-17z', paletteVar(3))}${p('M-13 -8h9v16h-9z', paletteVar(2))}${c(6, 0, 3.4, INK)}</g>`;
export const carSvg = (i) => `<g stroke="${INK}" stroke-width="1.6" stroke-linejoin="round">${wheels([0])}${p('M-9 -7h18v14h-18z', paletteVar(i))}`
  + `<g transform="scale(.42)">${envelopeSvg(false)}</g></g>`;
/** A hand-drawn star, filled or not: a shape and not only a color. */
export const starSvg = (on) => `<svg class="pt-star" viewBox="-12 -12 24 24" aria-hidden="true"><path d="M0 -10l3 6.5 7 .9-5.2 4.9 1.3 7L0 5.8l-6.1 3.5 1.3-7L-10 -2.6l7-.9z" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"`
  + ` fill="${on ? paletteVar(2) : 'none'}"${on ? '' : ' stroke-dasharray="2 2"'}/></svg>`;
