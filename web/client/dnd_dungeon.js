// dnd_dungeon.js -- "DO NOT DISTURB" IN A DUNGEON, WITH A DRAGON ASLEEP ON ITS GOLD (Mike, 2027-01-02; beta).
//
// Mike: "I always joke, because people at work ... would abbreviate do not disturb as DND, which always hit me as meaning Dungeons and
// Dragons ... maybe like make it like a castle shows up on the screen behind it, or a dungeon or a dragon". So: a dungeon, a castle on the
// hill outside its arch, and a dragon nobody would want to wake. The three first letters are larger and gold, so D, N, D is there to find,
// and the words stay the largest thing in it. Plain fantasy of our own: no game's name, logo, or creature.
//
// Looked for first (register: castle, dragon, dungeon): the castle, the torches, and the moon are Design's village pieces (village_kit.js), and the
// words are the sign's own letters (dnd_sign.js), so their color goes round in step with the sign's. The site's dragon (props3d_magic.js)
// is a 3D one, for the escape rooms; the flat one is a village piece too now, with the gold and the wall
// (the artwork checker, 2027-01-02: anything should be able to use them).
//
// LIGHT ENOUGH FOR A PI: the dungeon is one still picture. Only the dragon's slow breath and three z's move, each an element of its own
// that is moved or faded, never drawn again. live_notices.css holds the movement, and none of it runs when movement is turned down.

import { pieceAlone, PIECES } from './village_kit.js';
import { signLetters } from './dnd_sign.js';

/** The picture's shape: the concert stage's big screen (concert_stage.js, 496 by 288). */
export const DUNGEON_W = 620, DUNGEON_H = 360;
const INK = '#150f1c';
let seq = 0;

// A village piece standing with its foot at (x, y), `h` tall. Its shapes only, not its <svg>: a stage sizes every svg inside it (.cs-in svg).
function stand(piece, x, y, h, uid) {
  const [w0, h0] = PIECES[piece].vb, k = h / h0;
  const inner = pieceAlone(piece, { time: 'night', uid }).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  return `<g transform="translate(${(x - (w0 * k) / 2).toFixed(1)} ${y - h}) scale(${k.toFixed(4)})">${inner}</g>`;
}

const ARCH = 'M352 214V104a112 92 0 0 1 224 0V214Z';
const backSvg = (u) => `<svg viewBox="0 0 ${DUNGEON_W} ${DUNGEON_H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><defs>`
  + `<linearGradient id="${u}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16204a"/><stop offset="1" stop-color="#5a5596"/></linearGradient>`
  + `<radialGradient id="${u}t"><stop offset="0" stop-color="#ffb54a" stop-opacity=".5"/><stop offset="1" stop-color="#ffb54a" stop-opacity="0"/></radialGradient>`
  + `<clipPath id="${u}a"><path d="${ARCH}"/></clipPath></defs>`
  + stand('dungeonWall', 310, 306, 306, `${u}g`)
  + `<g clip-path="url(#${u}a)"><rect x="340" width="250" height="220" fill="url(#${u}s)"/>${stand('sun', 396, 99, 54, `${u}h`)}`
  + `<g fill="#f6ecc4">${[[440, 44], [548, 72], [372, 118], [430, 92], [520, 38], [560, 120]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 2 ? 1.6 : 2.3}"/>`).join('')}</g>`
  + `<path d="M340 214Q400 168 480 172Q550 172 590 200V220H340Z" fill="#2c3a4e"/>`
  + stand('tower', 436, 184, 100, `${u}b`) + stand('tower', 528, 184, 92, `${u}c`) + stand('castleKeep', 482, 186, 92, `${u}d`)
  + `<path d="M340 214Q420 184 500 190Q560 190 590 208V220H340Z" fill="#1f2b3c"/></g>`
  + `<path d="${ARCH}" fill="none" stroke="#574c70" stroke-width="15"/><path d="${ARCH}" fill="none" stroke="${INK}" stroke-width="3" opacity=".6"/>`
  + `<path d="M334 214H594v13H334Z" fill="#574c70" stroke="${INK}" stroke-width="3"/>`
  + `<circle cx="322" cy="92" r="72" fill="url(#${u}t)"/><circle cx="604" cy="92" r="72" fill="url(#${u}t)"/>${stand('wallTorch', 322, 128, 62, `${u}e`)}${stand('wallTorch', 604, 128, 62, `${u}f`)}`
  + `<path d="M0 306H620V360H0Z" fill="#1b1526"/><path d="M0 306H620M0 332H620M90 306L60 360M210 306L196 360M330 306V360" stroke="${INK}" stroke-width="3" opacity=".7"/>`
  + stand('goldHeap', 432, 360, 90, `${u}i`) + '</svg>';

/** The whole picture as markup: it fills its (positioned) parent. `words` are put in letter by letter, and nothing else in it is typed; '' for none. */
export function dungeonHtml(words) {
  const u = `dd${++seq}`;
  return `<span class="dd" aria-hidden="true">${backSvg(u)}<span class="dd-dragon">${pieceAlone('sleepingDragon', { uid: `${u}j` })}</span>`
    + `<span class="dd-z">z</span><span class="dd-z">z</span><span class="dd-z">z</span>${words ? `<span class="dd-words">${signLetters(words)}</span>` : ''}</span>`;
}
