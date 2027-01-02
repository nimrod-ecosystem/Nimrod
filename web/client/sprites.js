// sprites.js — ANY DRAWING NIMROD HAS, AS A PICTURE MADE OF BIG SQUARE DOTS, LIKE AN OLD GAME'S (row 2.841, 2027-01-02).
//
// Mike, 2027-01-02, on ways a set could look: "in Cyberpunk, you know, even that could even be interesting, like sprites or something. But then
// that might even be more things that need to be made". Nothing needs making: a person, a house, or a guitar already drawn is turned into dots here.
//
// Checked first (register.py --find pixel / sprite: nothing). brick_mosaic.js turns a whole picture into bricks, and its nearest-color sum is
// used here. What is new is a thing with nothing behind it (clear dots stay clear), an edge round it, and no bricks.
//
//   spriteFrom({ data, w, h }, { cols, rows, colors, edge })   dots in, dots out: { data, w, h }. PURE.
//   await spriteOf(svg, { cols, rows, colors, edge })          a canvas that small, to draw with smoothing off at a whole number of times
import { paletteFrom, nearest, parseColour, rgbToLab } from './brick_mosaic.js';

// How much of a dot has to be covered for it to be there. Under half, so that a guitar's neck or a microphone stand, thinner than a dot, stays.
export const COVERED = 0.34;

/**
 * `colors`: hex colors every dot is matched to, or null to keep each dot's own. `edge`: a color for the dots just outside the thing, so it reads
 * on a busy picture, or null. `levels`: with no `colors`, how many steps each of red, green, and blue has, or 0 for all of them.
 */
export function spriteFrom({ data, w, h }, { cols, rows, colors = null, edge = null, levels = 0 } = {}) {
  const out = new Uint8ClampedArray(cols * rows * 4), palette = colors?.length ? paletteFrom(colors) : null, known = new Map();
  const step = (v) => (levels > 1 ? Math.round((v / 255) * (levels - 1)) * (255 / (levels - 1)) : v);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    const x0 = Math.floor((cx * w) / cols), x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * w) / cols));
    const y0 = Math.floor((cy * h) / rows), y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * h) / rows));
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let y = y0; y < y1 && y < h; y++) for (let x = x0; x < x1 && x < w; x++) {
      const i = (y * w + x) * 4, k = data[i + 3] / 255;
      r += data[i] * k; g += data[i + 1] * k; b += data[i + 2] * k; a += k; n++;
    }
    if (!n || a / n < COVERED) continue;
    let c = [r / a, g / a, b / a].map(step);
    if (palette) {
      const id = c.map(Math.round).join();
      if (!known.has(id)) known.set(id, parseColour(palette[nearest(rgbToLab(c), palette)].hex));
      c = known.get(id);
    }
    out.set([c[0], c[1], c[2], 255], (cy * cols + cx) * 4);
  }
  if (edge) {
    const e = parseColour(edge), on = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows && out[(y * cols + x) * 4 + 3] === 255, add = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) add.push((y * cols + x) * 4);
    for (const i of add) out.set([...e, 255], i);
  }
  return { data: out, w: cols, h: rows };
}

/** SVG markup (with a viewBox) as a canvas of `cols` by `rows` dots. `fine`: how many times finer it is drawn first; 6 keeps thin lines. */
export async function spriteOf(svg, { cols, rows, fine = 6, doc = document, ...how } = {}) {
  const view = doc.defaultView || globalThis, img = new view.Image(), w = cols * fine, h = rows * fine;
  const sized = svg.replace(/<svg\b([^>]*)>/, (m, a) => `<svg${a.replace(/\s(width|height)="[^"]*"/g, '')}${/xmlns=/.test(a) ? '' : ' xmlns="http://www.w3.org/2000/svg"'} width="${w}" height="${h}">`);
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized)}`;
  await img.decode();
  const big = doc.createElement('canvas'); big.width = w; big.height = h;
  const g = big.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
  const s = spriteFrom({ data: g.getImageData(0, 0, w, h).data, w, h }, { cols, rows, ...how });
  const out = doc.createElement('canvas'); out.width = cols; out.height = rows;
  out.getContext('2d').putImageData(new view.ImageData(s.data, cols, rows), 0, 0);
  return out;
}
