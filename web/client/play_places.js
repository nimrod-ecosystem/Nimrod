// play_places.js — PLACES WITH A PATH THAT COMES TOWARD YOU, for a game to be played on (row 2.861).
//
// Mike, 2026-12-27: *"you could just reuse the assets from the themes and not necessarily make it the actual theme ... I could see the fall one
// being like paths through the woods ... a graveyard or a pumpkin patch ... Christmas lights on a building"*, and *"that is more how Beat Saber
// goes, where they're coming towards you as opposed to coming down"*.
//
// CHECKED FIRST. The themes' own pieces are theme_kits.js's (`KIT`: pumpkins, a scarecrow, a snowman, a Christmas tree), and they are used here
// as they are. The trees, graves, and houses of the live scenes are CSS boxes inside livescene.js that nothing else can place, so what a place
// needs and no kit has is drawn here (`SCENERY`), in the kits' own shape: SVG text in a 0 to 100 box, stretched to `box`.
//
// A PLACE IS A PLAIN LIST: { piece, x, y, scale, flip?, color? }, x and y the middle of its foot on a 1600 by 900 stage, as village_kit.js's
// scenes are, so an editor can open one. Nearer (a larger y) is drawn over farther. The path itself is the game's (rhythm_stage.js): it leaves
// from `top` in play_pieces.js, and each place has its door, or its gap in the trees, right there. Nothing may stand where
// the path, the street across it, or the lanes go: they are drawn over this picture, so they would cut it off.

import { KIT } from './theme_kits.js';

const ell = (x, y, rx, ry, c, more = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}"${more}/>`;
const box = (x, y, w, h, c, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"${more}/>`;
const path = (d, c, more = '') => `<path d="${d}" fill="${c}"${more}/>`;
const line = (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
const BULBS = ['#ff6b5a', '#ffd36e', '#7fe0a0', '#7fc6ff'];
// A string of lights from one place to another, sagging a little. They shine and do not blink.
const lights = (x1, y1, x2, y2, n, sag = 2) => Array.from({ length: n }, (_, i) => {
  const u = n > 1 ? i / (n - 1) : 0; return ell((x1 + (x2 - x1) * u).toFixed(1), (y1 + (y2 - y1) * u + Math.sin(u * Math.PI) * sag).toFixed(1), 1.1, 1.3, BULBS[i % 4]);
}).join('');

export const SCENERY = Object.freeze({
  autumnTree: { label: 'Fall tree', theme: 'fall', box: [230, 330], color: '#c96a21', svg: (c) => `${path('M43 100L47 56L34 42L37 40L48 51L49 32H53L54 53L65 41L68 43L56 60L59 100Z', '#4e3423')}${ell(50, 24, 27, 19, c)}${ell(28, 36, 21, 14, c)}${ell(73, 37, 21, 14, c)}${ell(41, 17, 14, 9, '#fff', ' fill-opacity=".14"')}${ell(66, 42, 16, 8, '#000', ' fill-opacity=".14"')}${ell(33, 43, 15, 7, '#000', ' fill-opacity=".12"')}` },
  bareTree: { label: 'Bare tree', theme: 'halloween', box: [210, 340], color: '#2a2036', svg: (c) => `${path('M42 100Q48 74 45 50L55 50Q53 74 62 100Z', c)}${line('M50 56Q48 36 38 24M50 54Q54 34 66 20M46 62Q30 52 16 48M54 58Q70 50 86 42', c, 4)}${line('M42 30Q30 20 27 8M40 26Q44 14 42 4M62 26Q62 12 57 5M65 21Q78 14 81 6M24 50Q14 42 9 32M78 46Q88 36 90 27', c, 2.2)}` },
  snowPine: { label: 'Snowy pine', theme: 'winter', box: [190, 320], color: '#3f6a5a', svg: (c) => `${box(45, 86, 10, 14, '#4e3a2c')}${[[56, 90, 48], [32, 66, 38], [6, 42, 27]].map(([t, b, w]) => `${path(`M50 ${t}L${50 + w} ${b}Q50 ${b + 5} ${50 - w} ${b}Z`, c)}${path(`M50 ${t}L${50 + w * 0.5} ${t + (b - t) * 0.5}Q${50 + w * 0.2} ${t + (b - t) * 0.42} 50 ${t + (b - t) * 0.58}Q${50 - w * 0.25} ${t + (b - t) * 0.4} ${50 - w * 0.5} ${t + (b - t) * 0.5}Z`, '#eef4f8')}`).join('')}` },
  gravestone: { label: 'Gravestone', theme: 'halloween', box: [84, 96], color: '#8d8799', svg: (c) => `${ell(50, 97, 48, 6, '#000', ' fill-opacity=".25"')}${path('M14 98V42Q14 6 50 6Q86 6 86 42V98Z', c)}${path('M70 12Q86 20 86 42V98H72Z', '#000', ' fill-opacity=".18"')}${line('M32 40H68M32 54H68M38 68H62', '#4a4456', 4)}${path('M14 98V80Q26 84 24 98Z', '#6f8a5a')}` },
  tallStone: { label: 'Tall gravestone', theme: 'halloween', box: [66, 150], color: '#77718a', svg: (c) => `${ell(50, 98, 50, 4, '#000', ' fill-opacity=".25"')}${box(10, 86, 80, 13, c)}${path('M26 86L34 20L50 4L66 20L74 86Z', c)}${path('M50 4L66 20L74 86H56Z', '#000', ' fill-opacity=".18"')}${line('M40 48H60M39 58H61', '#4a4456', 3)}` },
  crypt: { label: 'Stone crypt', theme: 'halloween', box: [280, 230], color: '#807a90', svg: (c) => `${path('M4 34L50 4L96 34Z', c)}${path('M50 4L96 34H50Z', '#000', ' fill-opacity=".14"')}${box(10, 34, 80, 62, c)}${box(6, 32, 88, 6, '#9a94aa')}${path('M39 100V58Q39 44 50 44Q61 44 61 58V100Z', '#120d1a')}${[14, 27, 67, 80].map((x) => `${box(x, 40, 6, 54, '#9a94aa')}${box(x - 1, 38, 8, 3, '#aea8bc')}`).join('')}${box(2, 94, 37, 6, '#6a6478')}${box(61, 94, 37, 6, '#6a6478')}${ell(50, 22, 5, 5, '#ffd98a')}${path('M45 22a5 5 0 0 0 10 0Z', '#000', ' fill-opacity=".2"')}` },
  ironFence: { label: 'Iron fence', theme: 'halloween', box: [260, 90], color: '#1c1626', svg: (c) => `${box(0, 34, 100, 5, c)}${box(0, 78, 100, 5, c)}${[3, 15, 27, 39, 51, 63, 75, 87, 97].map((x) => `${box(x - 1, 18, 2, 82, c)}${path(`M${x} 4L${x + 2.2} 18H${x - 2.2}Z`, c)}`).join('')}` },
  snowCabin: { label: 'Log cabin in the snow', theme: 'winter', box: [320, 230], color: '#7a5236', svg: (c) => `${box(74, 6, 9, 24, '#6a6f78')}${path('M73 6Q78 0 84 6Z', '#eef4f8')}${box(12, 42, 76, 58, c)}${[50, 60, 70, 80, 90].map((y) => box(12, y, 76, 1.6, '#4e3322')).join('')}${path('M2 48L50 10L98 48L92 52Q70 38 50 24Q30 40 8 52Z', '#eef4f8')}${path('M14 46L50 20L86 46Z', c)}${box(42, 58, 16, 42, '#ffcf7a')}${path('M42 58L36 62V100H42Z', '#5a3a26')}${[18, 68].map((x) => `${box(x, 58, 14, 18, '#ffd98a')}${line(`M${x + 7} 58V76M${x} 67H${x + 14}`, '#4e3322', 1.6)}${ell(x + 7, 78, 9, 3, '#eef4f8')}`).join('')}` },
  lightsHouse: { label: 'House with Christmas lights', theme: 'christmas', box: [350, 270], color: '#8a4238', svg: (c) => `${box(72, 4, 8, 20, '#6a4038')}${path('M71 4Q76 -1 81 4Z', '#eef4f8')}${box(12, 36, 76, 64, c)}${path('M4 38L50 8L96 38Z', '#4a5468')}${path('M4 38L50 8L96 38L90 38Q70 28 50 15Q30 28 10 38Z', '#eef4f8')}${[18, 43.5, 69].map((x) => `${box(x, 44, 13, 14, '#ffd98a')}${line(`M${x + 6.5} 44V58M${x} 51H${x + 13}`, '#f4f8fa', 1.4)}`).join('')}${[18, 69].map((x) => `${box(x, 70, 13, 17, '#ffd98a')}${line(`M${x + 6.5} 70V87M${x} 78H${x + 13}`, '#f4f8fa', 1.4)}`).join('')}${box(42, 68, 16, 32, '#ffcf7a')}${path('M42 68L37 71V100H42Z', '#2f6a40')}${ell(39.5, 80, 1.8, 3.6, '#c9483b')}${lights(5, 39, 50, 10, 12, 1)}${lights(50, 10, 95, 39, 12, 1)}${lights(12, 62, 41, 62, 7)}${lights(59, 62, 88, 62, 7)}${lights(41, 98, 41, 66, 6, 0)}${lights(41, 65, 59, 65, 5, 0)}${lights(59, 66, 59, 98, 6, 0)}${lights(12, 40, 12, 98, 8, 0)}${lights(88, 40, 88, 98, 8, 0)}` },
  streetLamp: { label: 'Street lamp in the snow', theme: 'christmas', box: [60, 230], color: '#2a3040', svg: (c) => `${ell(50, 16, 48, 13, '#ffd98a', ' fill-opacity=".22"')}${box(44, 24, 12, 72, c)}${box(30, 94, 40, 6, c)}${path('M28 8H72L64 25H36Z', '#ffe0a0')}${box(24, 6, 52, 3, c)}${path('M24 6Q50 -4 76 6Z', '#eef4f8')}${ell(50, 40, 22, 5, '#2f6a40')}${ell(50, 42, 6, 2.4, '#c9483b')}` },
  snowBank: { label: 'Snowbank', theme: 'winter', box: [260, 60], color: '#e6eef4', svg: (c) => `${path('M0 100Q10 40 34 34Q56 0 76 40Q96 44 100 100Z', c)}${path('M50 100Q60 60 76 40Q96 44 100 100Z', '#8fa9bd', ' fill-opacity=".35"')}` },
});

const drawingOf = (id) => (Object.prototype.hasOwnProperty.call(SCENERY, id) ? SCENERY[id] : Object.prototype.hasOwnProperty.call(KIT, id) ? KIT[id] : null);
/** A piece of scenery as a whole SVG file's text; '' for one there is none of. PURE. */
export function sceneryFile(id) {
  const d = Object.prototype.hasOwnProperty.call(SCENERY, id) ? SCENERY[id] : null;
  return d ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none" width="${d.box[0]}" height="${d.box[1]}">${d.svg(d.color)}</svg>` : '';
}

const p = (piece, x, y, scale = 1, o = {}) => ({ piece, x, y, scale, ...o });
// The same thing on both sides of the path, the other one turned about and not quite level with it: planted, not printed.
const pair = (piece, out, y, scale, o = {}) => [p(piece, 800 - out, y, scale, o), p(piece, 800 + out + 14, y + 8, scale * 0.96, { ...o, flip: true })];
const LEAVES = ['#c96a21', '#a8471c', '#d99a3f'];
/** `sky` and `grass`: two colors each, top to bottom. `line`: where they meet. `drift`: what comes down in front, slowly. */
export const PLACES = Object.freeze({
  woodsPath: { label: 'A path through the woods in fall', sky: ['#e39a4a', '#f3d9a0'], grass: ['#8a6a32', '#6a4422'], line: 292, drift: { shape: 'leaf', colors: LEAVES }, pieces: [
    ...[110, 220, 330, 440, 540, 630, 700, 905, 980, 1080, 1180, 1290, 1400, 1510].map((x, i) => p('autumnTree', x, 296 + (i % 3) * 4, 0.5 + (i % 3) * 0.06, { color: ['#8a4a22', '#a8602a', '#94522a'][i % 3] })),
    ...pair('autumnTree', 190, 340, 0.66, { color: LEAVES[0] }), ...pair('autumnTree', 520, 440, 0.95, { color: LEAVES[2] }), ...pair('autumnTree', 770, 600, 1.3, { color: LEAVES[1] }),
    ...pair('autumnTree', 790, 800, 1.9, { color: LEAVES[0] }), p('hayBale', 265, 480, 0.6), p('pumpkinPile', 1345, 500, 0.6), p('scarecrow', 1400, 540, 0.8),
  ] },
  graveyard: { label: 'A path through a graveyard on Halloween', sky: ['#151028', '#4a3560'], grass: ['#2c3a30', '#1a2420'], line: 292, moon: { x: 1160, y: 180, r: 62 }, pieces: [
    p('crypt', 800, 302, 0.82), ...pair('ironFence', 250, 306, 0.9), ...pair('ironFence', 484, 306, 0.9), ...pair('ironFence', 718, 306, 0.9), ...pair('bareTree', 330, 330, 0.7), ...pair('bareTree', 660, 470, 1.15),
    ...pair('gravestone', 170, 340, 0.5), p('tallStone', 555, 346, 0.6), p('gravestone', 1045, 350, 0.55, { flip: true }), ...pair('gravestone', 530, 470, 0.95), p('jackLantern', 255, 505, 0.7), p('jackLantern', 1372, 525, 0.8),
    p('tallStone', 120, 590, 1.2), p('gravestone', 1510, 610, 1.4), p('pumpkinPile', 1572, 655, 1), p('jackLantern', 50, 655, 1.1), ...pair('bareTree', 800, 830, 1.9),
  ] },
  lightsStreet: { label: 'A path from a house covered in Christmas lights', sky: ['#0e1430', '#4a5a86'], grass: ['#b4c6d6', '#8fa5ba'], line: 292, stars: true, drift: { shape: 'flake', colors: ['#ffffff'] }, pieces: [
    p('lightsHouse', 800, 306, 0.8), ...pair('snowPine', 245, 312, 0.5), ...pair('snowPine', 330, 330, 0.62), ...pair('streetLamp', 175, 342, 0.55), ...pair('snowBank', 470, 350, 0.9),
    p('lightsHouse', 330, 330, 0.55, { color: '#4a6a5a' }), p('lightsHouse', 1290, 336, 0.55, { color: '#7a6a4a', flip: true }), p('snowman', 250, 500, 0.85), p('xmasTree', 1388, 510, 0.95), p('presents', 1425, 545, 0.8),
    ...pair('streetLamp', 690, 600, 1.15), ...pair('snowPine', 770, 800, 1.8),
  ] },
  cabinPath: { label: 'A path from a cabin in the snow', sky: ['#23263a', '#7f93ac'], grass: ['#c2d0dc', '#93a8ba'], line: 292, stars: true, drift: { shape: 'flake', colors: ['#ffffff'] }, pieces: [
    ...[120, 240, 350, 470, 580, 1010, 1130, 1250, 1370, 1490].map((x, i) => p('snowPine', x, 298 + (i % 3) * 4, 0.52 + (i % 2) * 0.1, { color: '#34564c' })),
    p('snowCabin', 800, 306, 0.8), ...pair('snowPine', 250, 340, 0.62), ...pair('snowBank', 520, 420, 0.9), ...pair('snowPine', 650, 470, 1.05), p('snowman', 250, 510, 0.85), p('sled', 1398, 525, 0.9),
    ...pair('snowPine', 830, 650, 1.5), ...pair('snowBank', 760, 760, 1.6),
  ] },
});

const DRIFT = { leaf: 'M0 -9Q9 0 0 9Q-9 0 0 -9Z', flake: 'M0 -5A5 5 0 1 1 0 5A5 5 0 1 1 0 -5Z' };
/** A place as SVG text, 1600 by 900. A piece no kit has is left out. PURE. */
export function placeSvg(place) {
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900"><defs>${[['sky', place.sky], ['grass', place.grass]].map(([id, [a, b]]) => `<linearGradient id="pp-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('')}</defs>`,
    `<rect width="1600" height="${place.line + 2}" fill="url(#pp-sky)"/>`];
  if (place.stars || place.moon) out.push(Array.from({ length: 40 }, (_, i) => ell((i * 397) % 1600, (i * 211) % 250, 1 + (i % 3) * 0.5, 1 + (i % 3) * 0.5, '#fff', ' opacity=".7"')).join(''));
  if (place.moon) { const { x, y, r } = place.moon; out.push(ell(x, y, r * 1.5, r * 1.5, '#f7c97a', ' fill-opacity=".16"'), ell(x, y, r, r, '#f7dc9a'), ell(x - r * 0.3, y - r * 0.2, r * 0.2, r * 0.2, '#e8b868'), ell(x + r * 0.3, y + r * 0.35, r * 0.14, r * 0.14, '#e8b868')); }
  out.push(`<rect y="${place.line}" width="1600" height="${900 - place.line}" fill="url(#pp-grass)"/>`);
  for (const it of [...place.pieces].sort((a, b) => a.y - b.y)) {
    const d = drawingOf(it.piece);
    if (!d) continue;
    const w = d.box[0] * it.scale, h = d.box[1] * it.scale;
    if (d.glow) out.push(ell(it.x + (d.glow.x / 100 - 0.5) * w, it.y - h + (d.glow.y / 100) * h, d.glow.r * it.scale * 0.6, d.glow.r * it.scale * 0.6, '#ffc878', ' fill-opacity=".14"'));
    out.push(`<g${it.flip ? ` transform="translate(${2 * it.x} 0) scale(-1 1)"` : ''}><svg x="${(it.x - w / 2).toFixed(1)}" y="${(it.y - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" viewBox="0 0 100 100" preserveAspectRatio="none" overflow="visible">${d.svg(it.color || d.color)}</svg></g>`);
  }
  // Sixteen of them, slow: a little life at the edges of a picture somebody is watching notes in front of.
  if (place.drift) out.push(Array.from({ length: 16 }, (_, i) => `<g class="rh-drift" style="animation-duration:${11 + (i % 5) * 2}s;animation-delay:-${(i * 3.7) % 17}s"><path transform="translate(${(i * 613) % 1600} 0)" d="${DRIFT[place.drift.shape]}" fill="${place.drift.colors[i % place.drift.colors.length]}" fill-opacity=".8"/></g>`).join(''));
  out.push('</svg>');
  return out.join('');
}
