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
import { mulberry32, shuffle } from './rng.js';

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
  cottage: { label: 'Garden cottage', theme: 'spring', box: [330, 250], color: '#f0e4c8', svg: (c) => `${box(72, 6, 8, 22, '#9a6a50')}${box(12, 42, 76, 58, c)}${path('M3 46Q26 10 50 8Q74 10 97 46Q74 40 50 40Q26 40 3 46Z', '#a8843e')}${path('M50 8Q74 10 97 46Q74 40 50 40Z', '#000', ' fill-opacity=".12"')}${path('M42 100V66Q42 56 50 56Q58 56 58 66V100Z', '#3a2a1c')}${path('M42 66L37 69V100H42Z', '#4f8a6a')}${[18, 66].map((x) => `${box(x, 56, 16, 18, '#bfe0ea')}${line(`M${x + 8} 56V74M${x} 65H${x + 16}`, '#fff', 1.6)}${box(x - 1, 74, 18, 5, '#7a5236')}${[2, 7, 12].map((d, i) => ell(x + d + 1, 73, 2.6, 2.8, ['#e86a6a', '#f2c94c', '#e88ab8'][i])).join('')}`).join('')}` },
  hedge: { label: 'Garden hedge', theme: 'spring', box: [240, 70], color: '#4f8a4a', svg: (c) => `${ell(50, 97, 50, 6, '#000', ' fill-opacity=".18"')}${path('M1 100V38Q4 16 16 20Q24 4 36 16Q50 2 62 16Q76 4 84 20Q97 16 99 38V100Z', c)}${[[18, 40], [38, 30], [58, 44], [78, 34], [30, 66], [68, 70]].map(([x, y]) => ell(x, y, 7, 9, '#fff', ' fill-opacity=".1"')).join('')}` },
  gardenArch: { label: 'Rose arch', theme: 'easter', box: [150, 190], color: '#f4f1e8', svg: (c) => `${path('M12 100V44Q12 4 50 4Q88 4 88 44V100H76V46Q76 16 50 16Q24 16 24 46V100Z', c)}${[[18, 92], [17, 74], [18, 56], [20, 38], [29, 21], [42, 11], [58, 11], [71, 21], [80, 38], [82, 56], [83, 74], [82, 92]].map(([x, y], i) => `${ell(x, y, 10, 7, '#5a944e')}${ell(x + (i % 2 ? 3 : -3), y, 4.4, 3.6, i % 3 ? '#e88ab8' : '#f7e08a')}`).join('')}` },
  barn: { label: 'Red barn', theme: 'harvest', box: [350, 270], color: '#a03a2c', svg: (c) => `${path('M10 100V44L24 18L50 5L76 18L90 44V100Z', c)}${path('M6 46L22 16L50 2L78 16L94 46L89 48L75 21L50 9L25 21L11 48Z', '#5a4a44')}${[20, 30, 70, 80].map((x) => box(x, 46, 0.8, 54, '#000', ' fill-opacity=".2"')).join('')}${box(42, 22, 16, 15, '#3a2018')}${line('M42 22H58V37H42ZM42 22L58 37M58 22L42 37', '#f4ecd8', 1.4)}${box(40, 58, 20, 42, '#22140e')}${[27, 60].map((x) => `${box(x, 58, 13, 42, '#8a2f24')}${line(`M${x + 0.8} 59H${x + 12.2}V99H${x + 0.8}ZM${x + 0.8} 59L${x + 12.2} 99M${x + 12.2} 59L${x + 0.8} 99`, '#f4ecd8', 1.4)}`).join('')}` },
  cornStalks: { label: 'Row of corn', theme: 'harvest', box: [200, 170], color: '#a89a4a', svg: (c) => `${ell(50, 98, 50, 4, '#000', ' fill-opacity=".2"')}${[8, 24, 40, 56, 72, 90].map((x, i) => { const t = i % 2 ? 4 : 10; return `${box(x - 1, t + 8, 2.4, 92 - t, '#8a7a36')}${path(`M${x} ${t}Q${x + 4} ${t + 8} ${x} ${t + 18}Q${x - 4} ${t + 8} ${x} ${t}Z`, '#d8b45a')}${path(`M${x} 48Q${x + 12} 26 ${x + 10} 58Q${x + 6} 46 ${x} 58Z`, c)}${path(`M${x} 62Q${x - 12} 40 ${x - 10} 74Q${x - 6} 60 ${x} 72Z`, c)}${ell(x + 3, 52, 2.4, 8, '#f0c84a')}`; }).join('')}` },
  palmTree: { label: 'Palm tree', theme: 'summer', box: [220, 340], color: '#3f8a5a', svg: (c) => `${ell(50, 98.5, 20, 2, '#000', ' fill-opacity=".2"')}${path('M44 99Q50 60 47 26L53 26Q58 62 55 99Z', '#8a6844')}${[36, 48, 60, 72, 84].map((y) => line(`M47 ${y}Q51 ${y + 2} 55 ${y}`, '#6a4c30', 1)).join('')}${['M50 26Q30 6 4 24Q28 18 50 26Z', 'M50 26Q70 6 96 24Q72 18 50 26Z', 'M50 26Q24 22 12 48Q30 30 50 26Z', 'M50 26Q76 22 88 48Q70 30 50 26Z', 'M50 26Q38 4 26 4Q42 10 50 26Z', 'M50 26Q62 4 76 4Q58 10 50 26Z'].map((d) => path(d, c)).join('')}${ell(46, 28, 3, 2.4, '#5a3d26')}${ell(54, 29, 3, 2.4, '#5a3d26')}` },
  beachHut: { label: 'Beach hut', theme: 'summer', box: [240, 230], color: '#4fb0b8', svg: (c) => `${box(14, 40, 72, 56, '#f8f2e4')}${[14, 32, 50, 68].map((x) => box(x, 40, 9, 56, c)).join('')}${path('M4 44L50 6L96 44L90 48L50 16L10 48Z', '#e8705a')}${path('M14 44L50 16L86 44Z', '#f8f2e4')}${ell(50, 33, 5, 5, c)}${box(39, 54, 22, 46, '#3a2a20')}${path('M39 54L32 58V100H39Z', '#e8705a')}${box(8, 94, 31, 6, '#a07a50')}${box(61, 94, 31, 6, '#a07a50')}` },
  candleHouse: { label: 'Stone house with a menorah in its window', theme: 'hanukkah', box: [330, 250], color: '#8a94a8', svg: (c) => `${box(74, 6, 8, 22, '#5a6274')}${box(12, 42, 76, 58, c)}${[[16, 52], [64, 90], [34, 92], [80, 58], [18, 86], [66, 46]].map(([x, y]) => box(x, y, 7, 3, '#000', ' fill-opacity=".12"')).join('')}${path('M4 45L50 8L96 45Z', '#3a4460')}${path('M4 45L50 8L96 45L89 45L50 15L11 45Z', '#eef4f8')}${box(42, 58, 16, 42, '#2a5aa8')}${box(44, 61, 12, 39, '#ffd98a')}${box(17, 55, 20, 24, '#ffe2a0')}${line(`M27 60V76M23 77H31${[2, 4, 6, 8].map((d) => `M${27 - d} 64Q${27 - d} ${64 + d * 1.3} 27 ${64 + d * 1.3}Q${27 + d} ${64 + d * 1.3} ${27 + d} 64`).join('')}`, '#8a6a2a', 0.7)}${[19, 21, 23, 25, 27, 29, 31, 33, 35].map((x) => ell(x, x === 27 ? 57.5 : 62, 0.6, 1.4, '#e8602c')).join('')}${box(66, 55, 17, 24, '#ffe2a0')}${line('M74.5 55V79M66 67H83', '#3a4460', 1.2)}` },
  clockHall: { label: 'Hall with a big clock', theme: 'newYear', box: [330, 290], color: '#4a5070', svg: (c) => `${path('M42 14L50 0L58 14Z', '#d9b34a')}${box(38, 14, 24, 30, c)}${ell(50, 28, 8, 9.2, '#fff6d8')}${line('M50 28V21.5M50 28L51.50 22', '#1c2038', 1)}${box(8, 42, 84, 58, c)}${box(5, 39, 90, 5, '#6a7196')}${[13, 24, 69, 80].map((x) => [50, 72].map((y) => box(x, y, 7, 14, '#ffd98a')).join('')).join('')}${path('M39 100V66Q39 55 50 55Q61 55 61 66V100Z', '#d9b34a')}${path('M41.50 100V67Q41.50 58 50 58Q58.50 58 58.50 67V100Z', '#1a1420')}${lights(8, 45, 92, 45, 21, 3)}` },
  cityBlock: { label: 'City building at night', theme: 'newYear', box: [170, 330], color: '#262c48', svg: (c) => `${box(6, 6, 88, 94, c)}${box(2, 4, 96, 4, '#3a4266')}${[14, 34, 54, 74].map((x, i) => [14, 29, 44, 59, 74].map((y, k) => box(x, y, 12, 8, (i * 3 + k * 2) % 5 < 3 ? '#ffd98a' : '#141828')).join('')).join('')}${box(42, 88, 16, 12, '#141828')}` },
  gazebo: { label: 'Garden gazebo', theme: 'valentines', box: [260, 250], color: '#fbeef0', svg: (c) => `${ell(50, 97, 48, 4, '#000', ' fill-opacity=".16"')}${box(8, 91, 32, 6, '#d8b8c0')}${box(60, 91, 32, 6, '#d8b8c0')}${[10, 32, 64, 86].map((x) => box(x, 38, 4, 56, c)).join('')}${[14, 68].map((x) => `${box(x, 68, 18, 2.5, c)}${[3, 8, 13].map((d) => box(x + d, 70, 1.6, 21, c)).join('')}`).join('')}${path('M2 40Q30 30 50 6Q70 30 98 40Z', '#c8607c')}${path('M50 6Q70 30 98 40H60Z', '#000', ' fill-opacity=".12"')}${ell(50, 5, 3, 3.4, '#d9b34a')}${box(6, 38, 88, 4, c)}${[14, 26, 38, 50, 62, 74, 86].map((x) => ell(x, 43, 3, 3, '#e0587a')).join('')}` },
  roseBush: { label: 'Rose bush', theme: 'valentines', box: [150, 110], color: '#d8506e', svg: (c) => `${ell(50, 97, 46, 5, '#000', ' fill-opacity=".18"')}${path('M4 98Q-2 62 18 48Q26 14 50 20Q76 12 82 46Q102 62 96 98Z', '#4a7a4a')}${[[24, 58], [42, 38], [62, 34], [78, 58], [52, 62], [30, 82], [70, 82]].map(([x, y]) => `${ell(x, y, 7, 9, c)}${ell(x - 1, y - 2, 3, 4, '#fff', ' fill-opacity=".3"')}`).join('')}` },
  stoneWall: { label: 'Low stone wall', theme: 'stPatricks', box: [260, 60], color: '#a09c8c', svg: (c) => `${ell(50, 97, 50, 6, '#000', ' fill-opacity=".18"')}${box(0, 24, 100, 74, '#6e6a5c')}${[0, 1, 2].map((r) => [0, 1, 2, 3, 4].map((i) => box(1 + i * 20 - (r % 2 && i ? 5 : 0), 14 + r * 28, r % 2 && !i ? 13 : 18, 24, i % 2 ? c : '#8c8878', ' rx="3"')).join('')).join('')}` },
  porchHouse: { label: 'House with a porch and flags', theme: 'july4', box: [350, 260], color: '#f2efe6', svg: (c) => `${box(70, 4, 7, 20, '#8a4a3c')}${box(14, 30, 72, 66, c)}${path('M8 32L50 4L92 32Z', '#4a5a78')}${box(45, 16, 10, 10, '#ffd98a')}${[20, 68].map((x) => box(x, 60, 12, 20, '#ffd98a')).join('')}${box(41, 58, 18, 42, '#a03a34')}${box(43, 61, 14, 39, '#2a1c18')}${path('M4 52L14 44H86L96 52Z', '#5a6a88')}${[6, 30, 67, 91].map((x) => box(x, 52, 3, 44, '#fff')).join('')}${box(3, 93, 37, 7, '#a07c58')}${box(60, 93, 37, 7, '#a07c58')}${[8, 20, 70, 82].map((x) => `${path(`M${x} 53H${x + 11}Q${x + 5.5} 66 ${x} 53Z`, '#c9483b')}${path(`M${x + 2} 53H${x + 9}Q${x + 5.5} 61 ${x + 2} 53Z`, '#fff')}${path(`M${x + 3.50} 53H${x + 7.50}Q${x + 5.50} 57.50 ${x + 3.50} 53Z`, '#2a4a8a')}`).join('')}` },
  picnicTable: { label: 'Picnic table', theme: 'july4', box: [180, 90], color: '#c9483b', svg: (c) => `${ell(50, 96, 48, 5, '#000', ' fill-opacity=".18"')}${line('M28 40L18 95M72 40L82 95', '#7a5236', 5)}${box(2, 62, 96, 8, '#8a6040')}${box(10, 32, 80, 10, '#a07048')}${path('M22 32H78L82 50H18Z', c)}${[30, 44, 58, 70].map((x) => box(x, 32, 5, 17, '#fff', ' fill-opacity=".6"')).join('')}${ell(50, 24, 9, 9, '#4f8a4a')}${box(66, 14, 6, 18, '#f2c94c')}` },
  moonGate: { label: 'Moon gate', theme: 'lunarNewYear', box: [360, 240], color: '#f0e4d4', svg: (c) => `${box(4, 30, 92, 70, c)}${path('M0 32Q10 30 14 20H86Q90 30 100 32L96 38H4Z', '#3a4a4a')}${box(14, 14, 72, 7, '#2a3838')}${ell(50, 70, 21, 31, '#a8302a')}${ell(50, 70, 18, 27, '#1e1420')}${path('M39 100V88H61V100Z', '#1e1420')}${[18, 82].map((x) => `${line(`M${x} 38V48`, '#3a1e18', 1)}${ell(x, 58, 7, 10, '#d8382f')}${box(x - 3, 47, 6, 2.5, '#ffc457')}${box(x - 3, 66.50, 6, 2.50, '#ffc457')}${line(`M${x} 69V77`, '#ffc457', 1)}`).join('')}` },
  lanternPost: { label: 'Lantern on a post', theme: 'lunarNewYear', box: [90, 210], color: '#d8382f', svg: (c) => `${ell(50, 98, 30, 2.4, '#000', ' fill-opacity=".25"')}${ell(64, 34, 34, 17, '#ffb060', ' fill-opacity=".16"')}${box(22, 8, 7, 90, '#4a2a22')}${box(16, 10, 54, 3.50, '#4a2a22')}${line('M64 13V20', '#4a2a22', 2)}${box(52, 19, 24, 3, '#ffc457')}${ell(64, 33, 23, 11.50, c)}${line('M64 22V44M52 24Q46 33 52 42M76 24Q82 33 76 42', '#8a1c18', 1.50)}${box(52, 43.50, 24, 3, '#ffc457')}${line('M64 47V56', '#ffc457', 4)}` },
  lampHouse: { label: 'House with lamps and marigolds', theme: 'diwali', box: [350, 260], color: '#c87a4a', svg: (c) => `${box(8, 30, 84, 70, c)}${box(5, 25, 90, 7, '#e8b060')}${[8, 20, 32, 44, 56, 68, 80].map((x) => path(`M${x} 25V18Q${x + 6} 10 ${x + 12} 18V25Z`, '#a85a3a')).join('')}${path('M38 100V62Q38 50 50 44Q62 50 62 62V100Z', '#ffc457')}${path('M41 100V63Q41 53 50 48Q59 53 59 63V100Z', '#2a1428')}${[14, 72].map((x) => `${path(`M${x} 82V62Q${x} 54 ${x + 7} 50Q${x + 14} 54 ${x + 14} 62V82Z`, '#ffd98a')}${line(`M${x + 7} 52V82M${x} 68H${x + 14}`, '#7a3a2a', 1.20)}`).join('')}${Array.from({ length: 19 }, (_, i) => ell(9 + i * 4.55, 35 + Math.abs(Math.sin((i * Math.PI) / 6)) * 5, 1.70, 2.30, i % 2 ? '#ffb02e' : '#f2701e')).join('')}${[12, 18, 24, 30, 70, 76, 82, 88].map((x) => `${ell(x, 97, 2.20, 1.80, '#8a4a22')}${path(`M${x} 90Q${x + 1.60} 94 ${x} 95.500Q${x - 1.60} 94 ${x} 90Z`, '#ffe08a')}`).join('')}` },
});

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const drawingOf = (id) => (own(SCENERY, id) ? SCENERY[id] : own(KIT, id) ? KIT[id] : null);
/** A piece of scenery as a whole SVG file's text; '' for one there is none of. PURE. */
export function sceneryFile(id) {
  const d = Object.prototype.hasOwnProperty.call(SCENERY, id) ? SCENERY[id] : null;
  return d ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none" width="${d.box[0]}" height="${d.box[1]}">${d.svg(d.color)}</svg>` : '';
}

const p = (piece, x, y, scale = 1, o = {}) => ({ piece, x, y, scale, ...o });
// The same thing on both sides of the path, the other one turned about and not quite level with it: planted, not printed.
const pair = (piece, out, y, scale, o = {}) => [p(piece, 800 - out, y, scale, o), p(piece, 800 + out + 14, y + 8, scale * 0.96, { ...o, flip: true })];
const LEAVES = ['#c96a21', '#a8471c', '#d99a3f'], PETALS = ['#f2b4cc', '#f8d4e0', '#e88ab8'], GREENS = ['#5f9a52', '#4a8648', '#79b060'];
/** `sky` and `grass`: two colors each, top to bottom. `sea`: the same, for water as far as the sky. `line`: where they meet. `drift`: what comes down in front, slowly.
 *  `hues`, `trade`, and `later`: how it may change (`varied` and `hoursOf`, below). */
export const PLACES = Object.freeze({
  woodsPath: { label: 'A path through the woods in fall', sky: ['#e39a4a', '#f3d9a0'], grass: ['#8a6a32', '#6a4422'], line: 292, hues: LEAVES, trade: [[{ piece: 'hayBale' }, { piece: 'pumpkinPile' }, { piece: 'scarecrow' }, { piece: 'appleBasket' }]],
    later: [{ sky: ['#c8583c', '#f0b070'], shade: ['#7a2c1c', 0.14] }, { sky: ['#2c2c52', '#b0687a'], stars: true, shade: ['#1c1c44', 0.3] }], drift: { shape: 'leaf', colors: LEAVES }, pieces: [
    ...[110, 220, 330, 440, 540, 630, 700, 905, 980, 1080, 1180, 1290, 1400, 1510].map((x, i) => p('autumnTree', x, 296 + (i % 3) * 4, 0.5 + (i % 3) * 0.06, { color: ['#8a4a22', '#a8602a', '#94522a'][i % 3] })),
    ...pair('autumnTree', 190, 340, 0.66, { color: LEAVES[0] }), ...pair('autumnTree', 528, 440, 0.95, { color: LEAVES[2] }), ...pair('autumnTree', 798, 600, 1.3, { color: LEAVES[1] }),
    ...pair('autumnTree', 790, 800, 1.9, { color: LEAVES[0] }), p('hayBale', 260, 480, 0.6), p('pumpkinPile', 1345, 500, 0.6), p('scarecrow', 1404, 540, 0.8),
  ] },
  graveyard: { label: 'A path through a graveyard on Halloween', sky: ['#151028', '#4a3560'], grass: ['#2c3a30', '#1a2420'], line: 292, trade: [[{ piece: 'gravestone' }, { piece: 'tallStone' }], [{ piece: 'jackLantern' }, { piece: 'cauldron' }]],
    later: [{ sky: ['#1c1238', '#7a3c5a'], moon: { x: 1100, y: 176, r: 60 } }, { sky: ['#0c1424', '#2c5a50'], moon: { x: 1030, y: 172, r: 56 }, shade: ['#0c2420', 0.16] }], moon: { x: 1160, y: 180, r: 62 }, pieces: [
    p('crypt', 800, 302, 0.82), ...pair('ironFence', 250, 306, 0.9), ...pair('ironFence', 484, 306, 0.9), ...pair('ironFence', 718, 306, 0.9), ...pair('bareTree', 330, 330, 0.7), ...pair('bareTree', 660, 470, 1.15),
    ...pair('gravestone', 170, 340, 0.5), p('tallStone', 555, 346, 0.6), p('gravestone', 1045, 350, 0.55, { flip: true }), ...pair('gravestone', 530, 470, 0.95), p('jackLantern', 255, 505, 0.7), p('jackLantern', 1376, 525, 0.8),
    p('tallStone', 120, 590, 1.2), p('gravestone', 1516, 610, 1.4), p('pumpkinPile', 1592, 655, 1), p('jackLantern', 35, 655, 1.1), ...pair('bareTree', 800, 830, 1.9),
  ] },
  lightsStreet: { label: 'A path from a house covered in Christmas lights', sky: ['#0e1430', '#4a5a86'], grass: ['#b4c6d6', '#8fa5ba'], line: 292, hues: ['#4a6a5a', '#7a6a4a', '#8a4238', '#4a5a7a'], later: [{ sky: ['#0a0e22', '#30406e'], shade: ['#0a1030', 0.12] }, { sky: ['#080a1a', '#24325c'], moon: { x: 1160, y: 150, r: 44 }, shade: ['#0a1030', 0.2] }], stars: true, drift: { shape: 'flake', colors: ['#ffffff'] }, pieces: [
    p('lightsHouse', 800, 306, 0.8), ...pair('snowPine', 245, 312, 0.5), ...pair('snowPine', 330, 330, 0.62), ...pair('streetLamp', 175, 342, 0.55), ...pair('snowBank', 470, 350, 0.9),
    p('lightsHouse', 330, 330, 0.55, { color: '#4a6a5a' }), p('lightsHouse', 1290, 336, 0.55, { color: '#7a6a4a', flip: true }), p('snowman', 250, 500, 0.85), p('xmasTree', 1388, 510, 0.95), p('presents', 1425, 545, 0.8),
    ...pair('streetLamp', 690, 600, 1.15), ...pair('snowPine', 770, 800, 1.8),
  ] },
  cabinPath: { label: 'A path from a cabin in the snow', sky: ['#23263a', '#7f93ac'], grass: ['#c2d0dc', '#93a8ba'], line: 292, trade: [[{ piece: 'snowman' }, { piece: 'sled' }]],
    later: [{ sky: ['#1a1c38', '#5a6a9a'], moon: { x: 1160, y: 150, r: 44 }, shade: ['#141c40', 0.14] }, { sky: ['#4a4a78', '#f0b4a8'], stars: false, shade: ['#c06a7a', 0.1] }], stars: true, drift: { shape: 'flake', colors: ['#ffffff'] }, pieces: [
    ...[120, 240, 350, 470, 580, 1010, 1130, 1250, 1370, 1490].map((x, i) => p('snowPine', x, 298 + (i % 3) * 4, 0.52 + (i % 2) * 0.1, { color: '#34564c' })),
    p('snowCabin', 800, 306, 0.8), ...pair('snowPine', 250, 340, 0.62), ...pair('snowBank', 520, 420, 0.9), ...pair('snowPine', 650, 470, 1.05), p('snowman', 232, 510, 0.85), p('sled', 1413, 525, 0.9),
    ...pair('snowPine', 843, 650, 1.5),
  ] },
  cottageGarden: { label: 'A path from a cottage in spring', sky: ['#8cc8e8', '#e4f2ec'], grass: ['#8fc06a', '#5f9a4c'], line: 292, hues: PETALS,
    later: [{ sky: ['#7ab4dc', '#f8e0b0'], shade: ['#f0a040', 0.1] }, { sky: ['#7a6ab0', '#f8b498'], shade: ['#8a4a70', 0.18] }], drift: { shape: 'leaf', colors: PETALS }, pieces: [
    ...[110, 230, 350, 470, 580, 1020, 1130, 1250, 1370, 1490].map((x, i) => p('autumnTree', x, 298 + (i % 3) * 4, 0.44 + (i % 3) * 0.06, { color: GREENS[i % 3] })),
    p('cottage', 800, 306, 0.8), ...pair('hedge', 270, 318, 0.8), ...pair('autumnTree', 400, 352, 0.7, { color: PETALS[0] }), ...pair('autumnTree', 620, 470, 1.0, { color: PETALS[1] }),
    p('tulipPot', 254, 500, 0.7), p('tulipPot', 204, 520, 0.8, { color: '#f2c94c' }), p('tulipPot', 1362, 510, 0.75, { color: '#e88ab8' }), ...pair('autumnTree', 800, 800, 1.8, { color: PETALS[0] }),
  ] },
  beachPath: { label: 'Boards from a beach hut to the front', sky: ['#5ab4e4', '#d4eef4'], sea: ['#2a86b0', '#66bccb'], grass: ['#f0dda8', '#dcc080'], line: 292, trade: [[{ piece: 'sandcastle', color: '#c99a58' }, { piece: 'beachUmbrella' }, { piece: 'beachUmbrella', color: '#e8705a' }]],
    later: [{ sky: ['#e07a50', '#fbd08a'], sea: ['#a8566a', '#f0a070'], shade: ['#c0502c', 0.13] }, { sky: ['#1c2450', '#8a5a88'], sea: ['#1c3060', '#6a5a90'], stars: true, moon: { x: 1160, y: 150, r: 44 }, shade: ['#1c2050', 0.32] }], pieces: [
    p('beachHut', 800, 306, 0.8), ...pair('palmTree', 330, 336, 0.7), ...pair('palmTree', 600, 440, 1.0), p('beachUmbrella', 1390, 490, 0.8), p('beachUmbrella', 470, 352, 0.45, { color: '#e8705a' }),
    p('sandcastle', 232, 505, 0.8, { color: '#c99a58' }), ...pair('palmTree', 800, 790, 1.8),
  ] },
  farmLane: { label: 'A lane from a barn at harvest', sky: ['#e8b060', '#f8e4b4'], grass: ['#b89a4e', '#8a6e34'], line: 292, trade: [[{ piece: 'hayBale' }, { piece: 'pumpkinPile' }, { piece: 'scarecrow' }, { piece: 'appleBasket' }]],
    later: [{ sky: ['#c86040', '#f8bc78'], shade: ['#8a3418', 0.14] }, { sky: ['#30305a', '#c07878'], stars: true, moon: { x: 1160, y: 150, r: 44 }, shade: ['#1c1c44', 0.28] }], drift: { shape: 'leaf', colors: LEAVES }, pieces: [
    ...[90, 210, 330, 450, 560, 1040, 1150, 1270, 1390, 1510].map((x, i) => p('cornStalks', x, 300 + (i % 2) * 6, 0.62)),
    p('barn', 800, 306, 0.8), ...pair('cornStalks', 500, 372, 0.9), ...pair('cornStalks', 680, 452, 1.15), p('hayBale', 230, 505, 0.7), p('scarecrow', 1404, 520, 0.8), p('pumpkinPile', 1594, 655, 1), p('hayBale', 4, 655, 1),
  ] },
  eggMeadow: { label: 'A path from a rose arch at Easter', sky: ['#a4d4ec', '#f4eef0'], grass: ['#a2cc78', '#74aa58'], line: 292, hues: GREENS, trade: [[{ piece: 'bunnyStatue' }, { piece: 'eggBasket' }, { piece: 'tulipPot' }]],
    later: [{ sky: ['#8cc0e8', '#fbe4b8'], shade: ['#f0b050', 0.08] }, { sky: ['#8878b8', '#f8c0a8'], shade: ['#8a5080', 0.15] }], drift: { shape: 'leaf', colors: PETALS }, pieces: [
    ...[120, 250, 380, 510, 1090, 1220, 1350, 1480].map((x, i) => p('autumnTree', x, 296 + (i % 3) * 4, 0.42 + (i % 3) * 0.06, { color: GREENS[i % 3] })),
    ...[160, 340, 520, 700, 900, 1080, 1260, 1440].map((x) => p('hedge', x, 300, 0.8)), p('gardenArch', 800, 306, 0.86), ...pair('autumnTree', 640, 470, 1.0, { color: PETALS[1] }),
    p('bunnyStatue', 250, 505, 0.85), p('eggBasket', 1378, 515, 0.7), ...pair('autumnTree', 800, 800, 1.8, { color: GREENS[0] }),
  ] },
  // SEVEN MORE HOLIDAYS. `bursts`: fireworks far off, [x, y, how big, color]. They hang there and do not go off: a flash is what a game must not add.
  candleHouse: { label: 'A path from a house with a menorah in its window', sky: ['#1b2440', '#5a6a9a'], grass: ['#b4c4da', '#8699b8'], line: 292, stars: true, drift: { shape: 'flake', colors: ['#ffffff'] }, trade: [[{ piece: 'snowman' }, { piece: 'dreidel' }, { piece: 'dreidel', color: '#c98a3c' }]],
    later: [{ sky: ['#141b34', '#40508a'], moon: { x: 1160, y: 150, r: 44 }, shade: ['#141b40', 0.12] }, { sky: ['#0e1428', '#2c3866'], moon: { x: 1080, y: 158, r: 44 }, shade: ['#0e1434', 0.2] }], pieces: [
    ...[100, 215, 330, 450, 1150, 1270, 1385, 1500].map((x, i) => p('snowPine', x, 298 + (i % 3) * 4, 0.5 + (i % 2) * 0.1, { color: '#34505c' })),
    p('candleHouse', 800, 306, 0.8), ...pair('snowBank', 300, 330, 0.8), ...pair('snowPine', 420, 350, 0.7, { color: '#3a5a66' }), ...pair('snowPine', 640, 470, 1.05, { color: '#3a5a66' }), p('snowman', 245, 505, 0.85), p('dreidel', 1376, 515, 1),
    ...pair('snowPine', 800, 790, 1.8, { color: '#3a5a66' }),
  ] },
  cityNight: { label: 'A walk from a hall with a clock on New Year\'s Eve', sky: ['#0a0e22', '#3a3a68'], grass: ['#3c4260', '#23273e'], line: 292, stars: true, hues: ['#262c48', '#34304e', '#22364a'], trade: [[{ piece: 'balloonBunch' }, { piece: 'balloonBunch', color: '#4fb0c8' }, { piece: 'balloonBunch', color: '#d8607c' }]],
    later: [{ sky: ['#080b1c', '#343060'], bursts: [[600, 158, 52, '#ffd36e']] }, { sky: ['#060816', '#2c2a58'], bursts: [[600, 158, 52, '#ffd36e'], [990, 156, 54, '#7fe0d8'], [490, 132, 34, '#ff8ab0']] }], pieces: [
    ...[70, 190, 310, 430, 550, 1050, 1170, 1290, 1410, 1530].map((x, i) => p('cityBlock', x, 300, 0.42 + ((i * 3) % 4) * 0.07, { color: ['#262c48', '#34304e', '#22364a'][i % 3] })),
    p('clockHall', 800, 306, 0.78), ...pair('streetLamp', 280, 330, 0.55), ...pair('streetLamp', 480, 400, 0.8), ...pair('cityBlock', 700, 470, 0.95, { color: '#34304e' }), p('balloonBunch', 215, 520, 0.8), p('balloonBunch', 1395, 530, 0.8, { color: '#d8607c' }), ...pair('streetLamp', 775, 600, 1.3),
  ] },
  roseGarden: { label: 'A path from a gazebo in a rose garden', sky: ['#f4c8d4', '#fdeee8'], grass: ['#9aba7c', '#6e9660'], line: 292, hues: ['#d8506e', '#f2a7c3', '#fbeef0'], drift: { shape: 'leaf', colors: PETALS }, trade: [[{ piece: 'roseVase' }, { piece: 'tulipPot' }]],
    later: [{ sky: ['#e8a0a8', '#fde0c0'], shade: ['#d8707a', 0.1] }, { sky: ['#8a6a9a', '#f4b0a8'], shade: ['#7a4070', 0.18] }], pieces: [
    ...[110, 230, 350, 470, 590, 1010, 1130, 1250, 1370, 1490].map((x, i) => p('autumnTree', x, 298 + (i % 3) * 4, 0.42 + (i % 3) * 0.06, { color: GREENS[i % 3] })),
    p('gazebo', 800, 306, 0.86), ...pair('roseBush', 240, 318, 0.62, { color: '#d8506e' }), ...pair('roseBush', 370, 346, 0.8, { color: '#f2a7c3' }), ...pair('autumnTree', 630, 460, 0.95, { color: PETALS[2] }),
    p('roseBush', 205, 500, 0.95, { color: '#fbeef0' }), p('roseVase', 1378, 510, 0.9), p('roseBush', 1500, 560, 1.2, { color: '#d8506e' }), ...pair('autumnTree', 800, 800, 1.8, { color: PETALS[0] }),
  ] },
  cloverHill: { label: 'A path from a cottage in green hills', sky: ['#a8d4ec', '#e4f2ea'], grass: ['#6cb05c', '#3f8a48'], line: 292, hues: GREENS, trade: [[{ piece: 'potOfGold' }, { piece: 'cloverPlanter' }]],
    later: [{ sky: ['#94c0dc', '#f8e6b4'], shade: ['#e8b040', 0.1] }, { sky: ['#6a6aa0', '#f4b890'], shade: ['#6a4a60', 0.18] }], pieces: [
    ...[120, 260, 400, 540, 1060, 1200, 1340, 1480].map((x, i) => p('autumnTree', x, 296 + (i % 3) * 4, 0.42 + (i % 2) * 0.08, { color: GREENS[i % 3] })),
    p('cottage', 800, 306, 0.8, { color: '#fbfaf2' }), ...pair('stoneWall', 270, 312, 0.8), ...pair('stoneWall', 478, 312, 0.8), ...pair('stoneWall', 686, 312, 0.8), ...pair('autumnTree', 620, 460, 0.95, { color: GREENS[0] }),
    p('potOfGold', 235, 505, 0.85), p('cloverPlanter', 1378, 515, 0.9), ...pair('autumnTree', 800, 800, 1.8, { color: GREENS[1] }),
  ] },
  lakeHouse: { label: 'Boards from a porch by a lake on the Fourth of July', sky: ['#3a4a86', '#f0a878'], sea: ['#4a5a8a', '#8a7a96'], grass: ['#6a8a56', '#44663e'], line: 292, hues: GREENS, trade: [[{ piece: 'grill' }, { piece: 'picnicTable' }]],
    later: [{ sky: ['#1e2656', '#a0607a'], sea: ['#2c3a6a', '#5a5078'], stars: true, bursts: [[605, 160, 52, '#ff6b5a']], shade: ['#1c2050', 0.18] }, { sky: ['#0c1430', '#3a3466'], sea: ['#182248', '#34325a'], stars: true, bursts: [[605, 160, 52, '#ff6b5a'], [1002, 156, 56, '#f4f1e8'], [410, 134, 36, '#7fa6ff']], shade: ['#10163c', 0.32] }], pieces: [
    p('porchHouse', 800, 306, 0.8), ...pair('autumnTree', 330, 330, 0.6, { color: GREENS[0] }), ...pair('autumnTree', 470, 352, 0.7, { color: GREENS[1] }), ...pair('autumnTree', 640, 460, 1, { color: GREENS[0] }),
    p('picnicTable', 200, 510, 0.76), p('grill', 1384, 515, 0.8), ...pair('autumnTree', 800, 800, 1.8, { color: GREENS[1] }),
  ] },
  moonGateGarden: { label: 'A path from a moon gate at Lunar New Year', sky: ['#2a1a34', '#a85a5a'], grass: ['#4a4a44', '#302c30'], line: 292, stars: true, hues: ['#f2b4cc', '#f8d4e0', '#e88ab8'], drift: { shape: 'leaf', colors: PETALS }, trade: [[{ piece: 'teaSet' }, { piece: 'tulipPot', color: '#e8705a' }, { piece: 'tulipPot', color: '#f2c94c' }]],
    later: [{ sky: ['#1c1228', '#7a3c50'], shade: ['#1c1030', 0.1] }, { sky: ['#140a1c', '#4a2440'], bursts: [[570, 164, 54, '#ffc457'], [1040, 160, 58, '#ff7a5a']], shade: ['#140a24', 0.18] }], pieces: [
    ...[100, 220, 340, 460, 1140, 1260, 1380, 1500].map((x, i) => p('autumnTree', x, 298 + (i % 3) * 4, 0.44 + (i % 3) * 0.06, { color: ['#7a4a5a', '#8a5464', '#6e4050'][i % 3] })),
    p('moonGate', 800, 306, 0.8), ...pair('lanternPost', 230, 328, 0.6), ...pair('lanternPost', 470, 400, 0.9), ...pair('autumnTree', 660, 470, 1.05, { color: PETALS[0] }), p('teaSet', 215, 510, 0.8), p('tulipPot', 1390, 520, 0.8, { color: '#e8705a' }),
    ...pair('autumnTree', 800, 800, 1.8, { color: PETALS[2] }),
  ] },
  lampLane: { label: 'A path between lamps at Diwali', sky: ['#24123a', '#a0506a'], grass: ['#54405a', '#36263e'], line: 292, stars: true, hues: ['#c87a4a', '#b8688a', '#7a8ab0'], trade: [[{ piece: 'diyaRow' }, { piece: 'rangoliMat' }]],
    later: [{ sky: ['#1a0e2c', '#6a3458'], shade: ['#1a0e30', 0.1] }, { sky: ['#120a1e', '#402048'], bursts: [[590, 164, 54, '#ffc457'], [1010, 160, 56, '#f28ad0']], shade: ['#120a28', 0.18] }], pieces: [
    p('lampHouse', 800, 306, 0.8), p('lampHouse', 330, 326, 0.52, { color: '#b8688a' }), p('lampHouse', 1284, 332, 0.52, { color: '#7a8ab0', flip: true }), ...pair('autumnTree', 280, 320, 0.5, { color: '#4a6a4a' }), ...pair('autumnTree', 640, 340, 0.66, { color: '#46624a' }),
    ...pair('diyaRow', 380, 372, 0.6), p('diyaRow', 205, 505, 0.9), p('rangoliMat', 1408, 520, 0.7), ...pair('autumnTree', 720, 480, 1.1, { color: '#4a6a4a' }), ...pair('autumnTree', 800, 800, 1.8, { color: '#46624a' }),
  ] },
});

const DRIFT = { leaf: 'M0 -9Q9 0 0 9Q-9 0 0 -9Z', flake: 'M0 -5A5 5 0 1 1 0 5A5 5 0 1 1 0 -5Z' };
/**
 * THE SAME PLACE, ARRANGED ANOTHER WAY (Mike, 2026-12-27: *"you can have just different fall scenes"*): its trees or houses trade colors (`hues`), and the
 * things in it trade spots (`trade`: lists of what may stand where any of them does). Made from what a person already placed, and not from
 * nothing, argued: FOR from nothing: no end of places. AGAINST: these spots are known to be clear of every lane, so nothing taking one is made
 * wider than what stood there. The same seed is the same place. PURE.
 */
export function varied(place, seed) {
  const rand = mulberry32(seed >>> 0), hues = place.hues || [], swap = new Map();
  shuffle(hues, rand).forEach((c, i) => swap.set(hues[i], c));
  const pieces = place.pieces.map((it) => (swap.has(it.color) ? { ...it, color: swap.get(it.color) } : it));
  for (const list of place.trade || []) {
    const named = (it) => list.find((x) => x.piece === it.piece);
    const spots = pieces.flatMap((it, i) => (named(it) ? [i] : []));
    // Enough to go round, each different until they run out.
    const next = Array.from({ length: Math.ceil(spots.length / list.length) }, () => shuffle(list, rand)).flat();
    spots.forEach((at, k) => {
      const { color, flip, ...was } = pieces[at], to = next[k];
      const size = Math.min(1, drawingOf(was.piece).box[0] / drawingOf(to.piece).box[0]);
      pieces[at] = { ...was, piece: to.piece, scale: was.scale * size, ...(to.color ? { color: to.color } : {}) };
    });
  }
  return { ...place, pieces };
}
/** A place as the day goes on: how it starts, then each of its `later` looks (`shade`: a color over it all, and how strong). PURE. */
export const hoursOf = (place) => [place, ...(place.later || []).map((x) => ({ ...place, ...x }))];
/** Which of `n` looks a song has reached, `done` of the way through (0 to 1). PURE. */
export const hourAt = (done, n) => Math.max(0, Math.min(n - 1, Math.floor((Number(done) || 0) * n)));
/** A place as SVG text, 1600 by 900. A piece no kit has is left out. `tag`: for two of them in one page, whose colors would mix. PURE. */
export function placeSvg(place, tag = '') {
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900"><defs>${[['sky', place.sky], ['grass', place.grass], ...(place.sea ? [['sea', place.sea]] : [])].map(([id, [a, b]]) => `<linearGradient id="pp-${id}${tag}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('')}</defs>`,
    `<rect width="1600" height="${place.line + 2}" fill="url(#pp-sky${tag})"/>`];
  if (place.stars || place.moon) out.push(Array.from({ length: 40 }, (_, i) => ell((i * 397) % 1600, (i * 211) % 250, 1 + (i % 3) * 0.5, 1 + (i % 3) * 0.5, '#fff', ' opacity=".7"')).join(''));
  if (place.moon) { const { x, y, r } = place.moon; out.push(ell(x, y, r * 1.5, r * 1.5, '#f7c97a', ' fill-opacity=".16"'), ell(x, y, r, r, '#f7dc9a'), ell(x - r * 0.3, y - r * 0.2, r * 0.2, r * 0.2, '#e8b868'), ell(x + r * 0.3, y + r * 0.35, r * 0.14, r * 0.14, '#e8b868')); }
  // Eighteen lines out from the middle, and dots at their ends: a firework far off, hanging in the sky.
  for (const [x, y, r, c] of place.bursts || []) out.push(`<g stroke="${c}" fill="${c}" opacity=".75">${Array.from({ length: 18 }, (_, i) => { const a = (i * Math.PI) / 9, far = r * (i % 2 ? 0.68 : 1), at = (k) => `${(x + Math.cos(a) * far * k).toFixed(1)} ${(y + Math.sin(a) * far * k).toFixed(1)}`, [ex, ey] = at(1.1).split(' '); return `<path d="M${at(0.35)}L${at(0.92)}" stroke-width="2.5" stroke-linecap="round"/><circle cx="${ex}" cy="${ey}" r="3" stroke="none"/>`; }).join('')}</g>`);
  // A band about as deep as the far trees are tall: far enough off to be the sea, and not a pond.
  if (place.sea) out.push(`<rect y="${place.line - 74}" width="1600" height="76" fill="url(#pp-sea${tag})"/>`, Array.from({ length: 12 }, (_, i) => box((i * 389) % 1560, place.line - 62 + (i * 17) % 50, 46, 2, '#fff', ' fill-opacity=".45"')).join(''));
  out.push(`<rect y="${place.line}" width="1600" height="${900 - place.line}" fill="url(#pp-grass${tag})"/>`);
  for (const it of [...place.pieces].sort((a, b) => a.y - b.y)) {
    const d = drawingOf(it.piece);
    if (!d) continue;
    const w = d.box[0] * it.scale, h = d.box[1] * it.scale;
    if (d.glow) out.push(ell(it.x + (d.glow.x / 100 - 0.5) * w, it.y - h + (d.glow.y / 100) * h, d.glow.r * it.scale * 0.6, d.glow.r * it.scale * 0.6, '#ffc878', ' fill-opacity=".14"'));
    out.push(`<g${it.flip ? ` transform="translate(${2 * it.x} 0) scale(-1 1)"` : ''}><svg x="${(it.x - w / 2).toFixed(1)}" y="${(it.y - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" viewBox="0 0 100 100" preserveAspectRatio="none" overflow="visible">${d.svg(it.color || d.color)}</svg></g>`);
  }
  if (place.shade) out.push(`<rect width="1600" height="900" fill="${place.shade[0]}" fill-opacity="${place.shade[1]}"/>`);
  // Sixteen of them, slow: a little life at the edges of a picture somebody is watching notes in front of.
  if (place.drift) out.push(Array.from({ length: 16 }, (_, i) => `<g class="rh-drift" style="animation-duration:${11 + (i % 5) * 2}s;animation-delay:-${(i * 3.7) % 17}s"><path transform="translate(${(i * 613) % 1600} 0)" d="${DRIFT[place.drift.shape]}" fill="${place.drift.colors[i % place.drift.colors.length]}" fill-opacity=".8"/></g>`).join(''));
  out.push('</svg>');
  return out.join('');
}
