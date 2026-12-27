/* jamObjects.js — art for three of the jam's modules (Design, 2026-12-26; Code's note of 2026-12-25, rows 2.767 and 2.772):
   the fridge door and its magnets, the good things jar, and the peg music box. Smudge's own drawings.

   Each reads at about 60 pixels (on a shelf or a fridge in a room) and holds up full size. Parts that move or change are separate
   and named (class names, and the numbers a module needs to move them). Colours: theme roles where the module already colours by
   class (the jar keeps good_jar.js's gj-* names, so its own CSS still colours it); the pictures on magnets are their own colours.
   One neutral set; THEMED says which themed sets Design would do first.  PURE: strings and numbers. */

const n2 = (v) => Math.round(v * 100) / 100;
const INK = '#2b2320';

// ---- the fridge -------------------------------------------------------------------------------------------------------------
/** A fridge door, 300 x 520, with a handle on the right and a small freezer door above. */
export function fridgeDoorSvg({ color = '#eef1f2', handle = '#b8c0c6', freezer = true } = {}) {
  return `<svg viewBox="0 0 300 520" class="fm-fridge" role="img" aria-label="A fridge door">`
    + `<rect x="6" y="6" width="288" height="508" rx="26" fill="${color}" stroke="${INK}" stroke-opacity=".35" stroke-width="3"/>`
    + `<rect x="6" y="6" width="288" height="508" rx="26" fill="url(#fmShade)"/><defs><linearGradient id="fmShade" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".25" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".07"/></linearGradient></defs>`
    + (freezer ? `<path d="M10 150H290" stroke="${INK}" stroke-opacity=".3" stroke-width="3"/><rect x="250" y="40" width="16" height="80" rx="8" fill="${handle}" stroke="${INK}" stroke-opacity=".3" stroke-width="2"/>` : '')
    + `<rect x="250" y="${freezer ? 180 : 60}" width="16" height="150" rx="8" fill="${handle}" stroke="${INK}" stroke-opacity=".3" stroke-width="2"/>`
    + `<rect x="30" y="500" width="240" height="10" rx="5" fill="#000" opacity=".1"/></svg>`;
}

// A magnet: a picture in a 60 x 60 box, with a soft shadow, as it sits on the door.
const m = (body) => `<g class="fm-magnet"><ellipse cx="31" cy="56" rx="20" ry="3.5" fill="#000" opacity=".12"/>${body}</g>`;
export const MAGNETS = {
  // fruit
  apple: { group: 'fruit', label: 'Apple', svg: m(`<path d="M30 18Q16 10 10 24Q6 40 18 50Q24 54 30 51Q36 54 42 50Q54 40 50 24Q44 10 30 18Z" fill="#d9413a" stroke="${INK}" stroke-width="2.4"/><path d="M30 18Q30 10 34 6" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M33 12Q42 6 46 12Q38 16 33 12Z" fill="#5f9a50" stroke="${INK}" stroke-width="1.8"/><path d="M16 28Q18 22 23 20" stroke="#fff" stroke-width="3" opacity=".6" fill="none" stroke-linecap="round"/>`) },
  banana: { group: 'fruit', label: 'Banana', svg: m(`<path d="M8 22Q14 48 38 50Q52 50 56 40Q46 44 34 40Q18 34 14 18Z" fill="#f2c230" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/><path d="M8 22L10 14L15 18" fill="#8a6a2a" stroke="${INK}" stroke-width="1.8"/><path d="M18 30Q26 40 40 43" stroke="#fff" stroke-width="2.5" opacity=".5" fill="none"/>`) },
  pear: { group: 'fruit', label: 'Pear', svg: m(`<path d="M30 12Q22 12 22 24Q22 30 16 36Q10 44 18 51Q24 55 30 53Q36 55 42 51Q50 44 44 36Q38 30 38 24Q38 12 30 12Z" fill="#a8c84a" stroke="${INK}" stroke-width="2.4"/><path d="M30 12V5" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`) },
  cherries: { group: 'fruit', label: 'Cherries', svg: m(`<path d="M22 38Q24 18 36 8M40 40Q38 22 36 8" stroke="#5a7a2a" stroke-width="3" fill="none"/><circle cx="20" cy="42" r="10" fill="#c8302e" stroke="${INK}" stroke-width="2.4"/><circle cx="41" cy="44" r="10" fill="#c8302e" stroke="${INK}" stroke-width="2.4"/><path d="M36 8Q46 4 50 10Q42 14 36 8Z" fill="#5f9a50" stroke="${INK}" stroke-width="1.6"/>`) },
  // animals
  cat: { group: 'animals', label: 'Cat', svg: m(`<path d="M12 50V22L18 8L26 18H34L42 8L48 22V50Q30 56 12 50Z" fill="#e0a050" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/><circle cx="23" cy="30" r="2.8" fill="${INK}"/><circle cx="37" cy="30" r="2.8" fill="${INK}"/><path d="M27 37L30 40L33 37" fill="#e0787a" stroke="${INK}" stroke-width="1.6"/><path d="M8 34H20M8 40H20M40 34H52M40 40H52" stroke="${INK}" stroke-width="1.3"/>`) },
  fish: { group: 'animals', label: 'Fish', svg: m(`<path d="M8 30Q22 12 40 22L54 14V46L40 38Q22 48 8 30Z" fill="#4a8ad0" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/><circle cx="20" cy="28" r="3" fill="${INK}"/><path d="M28 22Q32 30 28 38" stroke="${INK}" stroke-width="1.8" fill="none"/>`) },
  bird: { group: 'animals', label: 'Bird', svg: m(`<circle cx="28" cy="32" r="18" fill="#f2c230" stroke="${INK}" stroke-width="2.4"/><path d="M44 30L54 34L44 38Z" fill="#e07a2e" stroke="${INK}" stroke-width="1.8"/><circle cx="36" cy="26" r="3" fill="${INK}"/><path d="M14 34Q22 28 30 36Q22 44 14 34Z" fill="#e0a020" stroke="${INK}" stroke-width="1.8"/>`) },
  dog: { group: 'animals', label: 'Dog', svg: m(`<rect x="14" y="14" width="32" height="36" rx="14" fill="#c8945a" stroke="${INK}" stroke-width="2.4"/><path d="M14 20Q4 26 10 42Q16 38 16 26ZM46 20Q56 26 50 42Q44 38 44 26Z" fill="#7a5032" stroke="${INK}" stroke-width="2"/><circle cx="24" cy="28" r="2.8" fill="${INK}"/><circle cx="36" cy="28" r="2.8" fill="${INK}"/><ellipse cx="30" cy="37" rx="5" ry="3.6" fill="${INK}"/>`) },
  // a smile, and the seasons
  smile: { group: 'faces', label: 'Smile', svg: m(`<circle cx="30" cy="30" r="22" fill="#f2c230" stroke="${INK}" stroke-width="2.4"/><circle cx="22" cy="25" r="3" fill="${INK}"/><circle cx="38" cy="25" r="3" fill="${INK}"/><path d="M19 34Q30 46 41 34" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`) },
  flower: { group: 'seasons', label: 'Flower (spring)', svg: m(`${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="30" cy="16" rx="8" ry="12" fill="#f2a8c0" stroke="${INK}" stroke-width="2" transform="rotate(${a} 30 30)"/>`).join('')}<circle cx="30" cy="30" r="8" fill="#f2c230" stroke="${INK}" stroke-width="2"/>`) },
  sun: { group: 'seasons', label: 'Sun (summer)', svg: m(`<g stroke="#e0a020" stroke-width="4" stroke-linecap="round">${Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return `<path d="M${n2(30 + 17 * Math.cos(a))} ${n2(30 + 17 * Math.sin(a))}L${n2(30 + 25 * Math.cos(a))} ${n2(30 + 25 * Math.sin(a))}"/>`; }).join('')}</g><circle cx="30" cy="30" r="13" fill="#f6d06a" stroke="${INK}" stroke-width="2.4"/>`) },
  leaf: { group: 'seasons', label: 'Leaf (fall)', svg: m(`<path d="M30 6L36 18L48 14L44 28L54 34L40 38L42 50L30 44L18 50L20 38L6 34L16 28L12 14L24 18Z" fill="#d9822b" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/><path d="M30 14V56" stroke="${INK}" stroke-width="2"/>`) },
  snowflake: { group: 'seasons', label: 'Snowflake (winter)', svg: m(`<g stroke="#4a8ad0" stroke-width="4" stroke-linecap="round">${[0, 60, 120].map((a) => `<path d="M30 8V52M24 13L30 18L36 13M24 47L30 42L36 47" transform="rotate(${a} 30 30)"/>`).join('')}</g><circle cx="30" cy="30" r="4" fill="#bfe0f0" stroke="${INK}" stroke-width="1.5"/>`) },
  heart: { group: 'seasons', label: 'Heart', svg: m(`<path d="M30 50C10 38 6 22 18 14Q26 10 30 20Q34 10 42 14Q54 22 30 50Z" fill="#e0306a" stroke="${INK}" stroke-width="2.4"/>`) },
  pumpkin: { group: 'seasons', label: 'Pumpkin', svg: m(`<ellipse cx="30" cy="34" rx="22" ry="17" fill="#e07a2e" stroke="${INK}" stroke-width="2.4"/><path d="M30 17V51M19 20Q14 34 19 48M41 20Q46 34 41 48" stroke="${INK}" stroke-width="1.6" fill="none" opacity=".6"/><path d="M30 17Q30 9 36 7" stroke="#4a6a2e" stroke-width="3.5" fill="none" stroke-linecap="round"/>`) },
};
const LETTER_COLOURS = ['#d9413a', '#e07a2e', '#f2c230', '#5f9a50', '#4a8ad0', '#8a5ad0'];
/** A thick plastic letter magnet, in one of six toy colours by its place in the alphabet. */
export function letterMagnet(ch) {
  const c = String(ch || 'A').slice(0, 1).toUpperCase(), col = LETTER_COLOURS[(c.charCodeAt(0) - 65 + 60) % 6];
  return m(`<text x="30" y="47" text-anchor="middle" font-family="'Arial Rounded MT Bold','Nunito',system-ui,sans-serif" font-weight="900" font-size="46" fill="${col}" stroke="${INK}" stroke-width="2.4" paint-order="stroke">${c.replace(/[<&]/g, '')}</text>`);
}
/** A blank note a magnet holds, 120 x 140: lined paper, a little crooked, under a round magnet. The words go on it, from the module. */
export function noteSvg({ paper = '#fffdf3', magnet = '#e0306a', tilt = -3 } = {}) {
  return `<g class="fm-note" transform="rotate(${tilt} 60 70)"><rect x="8" y="14" width="104" height="120" rx="3" fill="#000" opacity=".1" transform="translate(3 3)"/><rect x="8" y="14" width="104" height="120" rx="3" fill="${paper}" stroke="${INK}" stroke-opacity=".25" stroke-width="2"/>`
    + [44, 64, 84, 104].map((y) => `<path d="M18 ${y}H102" stroke="#9fc3d8" stroke-width="1.4"/>`).join('')
    + `<circle cx="60" cy="16" r="11" fill="${magnet}" stroke="${INK}" stroke-width="2.2"/><circle cx="56" cy="12" r="3.5" fill="#fff" opacity=".5"/></g>`;
}

// ---- the good things jar (200 x 224, good_jar.js's own box and class names) -------------------------------------------------------
/** The jar at a fill from 0 (empty) to 1 (full), with folded slips in the brick colours. `slipColours` are CSS colours (paletteVar). */
export function jarSvg({ fill = 0, slipColours = ['var(--nb-1,#e0587a)', 'var(--nb-2,#f2c230)', 'var(--nb-3,#5f9a50)', 'var(--nb-4,#4a8ad0)', 'var(--nb-5,#8a5ad0)'], label = '' } = {}) {
  const f = Math.max(0, Math.min(1, Number(fill) || 0)), n = Math.round(f * 50), slips = [];
  for (let i = 0; i < n; i += 1) {   // stacked from the bottom, in rows that lean a little, each slip folded once
    const row = Math.floor(i / 6), col = i % 6, x = 50 + col * 20 + (row % 2) * 8, y = 196 - row * 19, a = ((i * 37) % 40) - 20;
    slips.push(`<g class="gj-slip-wrap" transform="translate(${x} ${y}) rotate(${a})"><path class="gj-slip" fill="${slipColours[i % slipColours.length]}" d="M-12 -7h24v14h-24z" stroke="${INK}" stroke-opacity=".35" stroke-width="1.2"/><path class="gj-fold" d="M-12 -7l12 8 12-8" fill="none" stroke="${INK}" stroke-opacity=".35" stroke-width="1.2"/></g>`);
  }
  const glass = 'M42 34h116v10q26 8 26 34v114q0 24-24 24h-120q-24 0-24-24v-114q0-26 26-34z';
  return `<svg viewBox="0 0 200 224" role="img" aria-label="${f === 0 ? 'An empty jar' : f >= 1 ? 'A full jar' : 'A jar with some good things in it'}">`
    + `<defs><clipPath id="gjIn"><path d="${glass}"/></clipPath></defs>`
    + `<path class="gj-glass" d="${glass}" fill="#dfeef2" fill-opacity=".45" stroke="${INK}" stroke-opacity=".55" stroke-width="3"/>`
    + `<g clip-path="url(#gjIn)">${slips.join('')}</g>`
    + `<path class="gj-shine" d="M28 84v70M28 166v8" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".7"/><path d="M168 96v40" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".4"/>`
    + `<rect class="gj-lid" x="36" y="10" width="128" height="26" rx="6" fill="#c9963a" stroke="${INK}" stroke-opacity=".55" stroke-width="3"/>`
    + [52, 68, 84, 100, 116, 132, 148].map((x) => `<path d="M${x} 13v20" stroke="${INK}" stroke-opacity=".2" stroke-width="2"/>`).join('')
    + `<path d="M150 38Q170 46 168 64" fill="none" stroke="${INK}" stroke-opacity=".5" stroke-width="1.6"/><path class="gj-tag" d="M160 62l14 -4 6 14 -14 4z" fill="#fffdf3" stroke="${INK}" stroke-opacity=".5" stroke-width="1.6"/>`
    + `<path d="M58 34q42 10 84 0" stroke="${INK}" stroke-opacity=".25" stroke-width="2" fill="none"/>${label ? `<text x="100" y="66" text-anchor="middle" font-size="16">${String(label).replace(/[<&]/g, '')}</text>` : ''}</svg>`;
}
/** One slip, unfolded, for when one is taken out and read: 160 x 100, the words go on it. */
export const slipOpenSvg = (colour = 'var(--nb-2,#f2c230)') => `<g class="gj-slip-open"><path d="M6 10H154V90H6Z" fill="${colour}" stroke="${INK}" stroke-opacity=".4" stroke-width="2"/><path d="M6 50H154" stroke="${INK}" stroke-opacity=".15" stroke-width="2" stroke-dasharray="4 4"/><path d="M6 10H154V24Q80 30 6 24Z" fill="#fff" opacity=".25"/></g>`;

// ---- the peg music box --------------------------------------------------------------------------------------------------------
/* Three boxes, each in a 400 x 300 box, open, seen a little from above and the front. The module draws the drum turning and its pegs;
   each box gives the places for them: drum { x, y, w, r } (the drum's left end, middle height, length and radius), comb { x, y, w }
   (the teeth's base line, which the drum's pegs pluck), crank { cx, cy } (where the crank turns). Parts are separate pieces:
   boxSvg (behind the drum), boxFrontSvg (in front of it), combSvg, crankSvg (drawn round 0,0, to be rotated). */
export const MUSIC_BOXES = {
  chest: { label: 'Wooden chest', wood: '#a8743f', dark: '#7a5432', trim: '#c9963a', lining: '#a8304a', drum: { x: 110, y: 150, w: 150, r: 36 }, comb: { x: 120, y: 206, w: 130 }, crank: { cx: 330, cy: 170 } },
  tin: { label: 'Painted tin', wood: '#2f6d96', dark: '#1f4e70', trim: '#f2c230', lining: '#f7f2e8', drum: { x: 110, y: 150, w: 150, r: 36 }, comb: { x: 120, y: 206, w: 130 }, crank: { cx: 330, cy: 170 } },
  house: { label: 'Little house', wood: '#e8d6b0', dark: '#c8553d', trim: '#5f9a50', lining: '#f2e2c4', drum: { x: 110, y: 160, w: 150, r: 34 }, comb: { x: 120, y: 214, w: 130 }, crank: { cx: 330, cy: 180 } },
};
export function boxSvg(id = 'chest') {
  const b = MUSIC_BOXES[id] || MUSIC_BOXES.chest;
  const lid = id === 'house'
    ? `<path d="M60 112L200 24L340 112Z" fill="${b.dark}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M90 104L200 40L310 104" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="4"/><rect x="186" y="62" width="28" height="26" rx="3" fill="#ffe7a0" stroke="${INK}" stroke-width="2"/>`
    : `<path d="M60 112L88 30H312L340 112Z" fill="${b.dark}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M96 40H304L326 104H74Z" fill="${b.lining}" stroke="${INK}" stroke-opacity=".4" stroke-width="2"/>`
      + (id === 'tin' ? [[140, 64], [200, 56], [260, 64]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="${b.trim}"/>`).join('') : `<rect x="180" y="40" width="40" height="10" rx="3" fill="${b.trim}"/>`);
  return `<g class="mb-box">${lid}<path d="M60 112H340V128H60Z" fill="${b.trim}" stroke="${INK}" stroke-width="2"/><path d="M70 128H330V250H70Z" fill="${b.lining}" opacity=".9"/><path d="M70 128H330V146H70Z" fill="#000" opacity=".12"/></g>`;
}
export function boxFrontSvg(id = 'chest') {
  const b = MUSIC_BOXES[id] || MUSIC_BOXES.chest;
  const deco = id === 'tin' ? [110, 170, 230, 290].map((x) => `<circle cx="${x}" cy="262" r="7" fill="${b.trim}"/>`).join('')
    : id === 'house' ? `<rect x="174" y="236" width="52" height="54" rx="4" fill="${b.trim}" stroke="${INK}" stroke-width="2"/><circle cx="216" cy="264" r="3" fill="${INK}"/>` + [[96, 246], [276, 246]].map(([x, y]) => `<rect x="${x}" y="${y}" width="30" height="26" rx="3" fill="#ffe7a0" stroke="${INK}" stroke-width="2"/>`).join('')
    : [[66, 230], [324, 230]].map(([x, y]) => `<path d="M${x} ${y}h10v60h-10z" fill="${b.trim}"/>`).join('') + `<rect x="186" y="248" width="28" height="20" rx="4" fill="${b.trim}" stroke="${INK}" stroke-width="2"/><circle cx="200" cy="258" r="4" fill="${INK}"/>`;
  return `<g class="mb-front"><path d="M60 226H340V290H60Z" fill="${b.wood}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M60 226H340" stroke="#fff" stroke-opacity=".3" stroke-width="3"/>${deco}<rect x="60" y="286" width="280" height="8" fill="#000" opacity=".15"/></g>`;
}
/** The comb: a brass bar with a row of teeth that get shorter left to right (low notes to high). `teeth` is how many. */
export function combSvg(id = 'chest', teeth = 15) {
  const b = MUSIC_BOXES[id] || MUSIC_BOXES.chest, c = b.comb, step = c.w / teeth;
  const t = Array.from({ length: teeth }, (_, i) => { const len = 30 - (i * 14) / teeth; return `<rect x="${n2(c.x + i * step + 1)}" y="${n2(c.y - len)}" width="${n2(step - 2.5)}" height="${n2(len)}" rx="1.5" fill="#d8b45a" stroke="${INK}" stroke-opacity=".4" stroke-width="1"/>`; }).join('');
  return `<g class="mb-comb">${t}<rect x="${c.x - 6}" y="${c.y}" width="${c.w + 12}" height="14" rx="3" fill="#c9963a" stroke="${INK}" stroke-width="2"/></g>`;
}
/** The drum's body, under the pegs: a brass cylinder seen from the front. The module turns it by moving the pegs and the shading bands. */
export function drumSvg(id = 'chest') {
  const d = (MUSIC_BOXES[id] || MUSIC_BOXES.chest).drum;
  return `<g class="mb-drum-body"><defs><linearGradient id="mbDrum${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a6a2a"/><stop offset=".35" stop-color="#f0d590"/><stop offset=".55" stop-color="#d8b45a"/><stop offset="1" stop-color="#6a4a1a"/></linearGradient></defs>`
    + `<rect x="${d.x}" y="${d.y - d.r}" width="${d.w}" height="${d.r * 2}" rx="6" fill="url(#mbDrum${id})" stroke="${INK}" stroke-width="2.4"/>`
    + `<ellipse cx="${d.x}" cy="${d.y}" rx="8" ry="${d.r}" fill="#b8943a" stroke="${INK}" stroke-width="2"/><ellipse cx="${d.x + d.w}" cy="${d.y}" rx="8" ry="${d.r}" fill="#a8842a" stroke="${INK}" stroke-width="2"/>`
    + `<rect x="${d.x + d.w + 6}" y="${d.y - 4}" width="${(MUSIC_BOXES[id] || MUSIC_BOXES.chest).crank.cx - d.x - d.w - 6}" height="8" fill="#8a8f96" stroke="${INK}" stroke-width="1.5"/></g>`;
}
/** The crank, drawn round its pivot at 0,0, pointing up: rotate it about 0,0 to turn it. */
export const crankSvg = () => `<g class="mb-crank"><circle r="12" fill="#c9963a" stroke="${INK}" stroke-width="2.4"/><rect x="-5" y="-56" width="10" height="56" rx="5" fill="#c9963a" stroke="${INK}" stroke-width="2.4"/><rect x="-9" y="-80" width="18" height="30" rx="9" fill="#7a5432" stroke="${INK}" stroke-width="2.4"/></g>`;
/** A whole box, standing still, for a shelf or a preview (the module draws its own, turning). */
export function musicBoxSvg(id = 'chest', { angle = 30 } = {}) {
  const b = MUSIC_BOXES[id] || MUSIC_BOXES.chest;
  return `<svg viewBox="0 0 400 300" role="img" aria-label="A music box: ${b.label}">${boxSvg(id)}${drumSvg(id)}${combSvg(id)}${boxFrontSvg(id)}<g transform="translate(${b.crank.cx} ${b.crank.cy}) rotate(${angle})">${crankSvg()}</g></svg>`;
}

// Which themed sets Design would draw first, and why (a suggestion; the neutral set works in every theme).
export const THEMED = [
  ['christmas', 'It is the season now: a fridge with a wreath magnet and snow on the jar\'s lid; a music box as a little snowy cottage.'],
  ['winter', 'The same cold set without the holiday, for all of January and February.'],
  ['halloween', 'Fall\'s favourite: pumpkin and bat magnets, a jar of sweets, a spooky house box.'],
  ['spring', 'Flowers and eggs on the fridge, a jar in a basket, a box with a bird on the lid.'],
];
