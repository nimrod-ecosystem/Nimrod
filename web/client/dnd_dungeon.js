// dnd_dungeon.js -- "DO NOT DISTURB" IN A DUNGEON, WITH A DRAGON ASLEEP ON ITS GOLD (Mike, 2027-01-02; beta).
//
// Mike: "I always joke, because people at work ... would abbreviate do not disturb as DND, which always hit me as meaning Dungeons and
// Dragons ... maybe like make it like a castle shows up on the screen behind it, or a dungeon or a dragon". So: a dungeon, a castle on the
// hill outside its arch, and a dragon nobody would want to wake. The three first letters are larger and gold, so D, N, D is there to find,
// and the words stay the largest thing in it. Plain fantasy of our own: no game's name, logo, or creature.
//
// Looked for first (register: castle, dragon, dungeon): the castle and the torches are Design's village pieces (village_kit.js), and the
// words are the sign's own letters (dnd_sign.js), so their color goes round in step with the sign's. The site's dragon (props3d_magic.js)
// is a 3D one, for the escape rooms; a flat one is drawn here.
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
// The wall's blocks: rows 36 tall, every other row moved half a block along.
const blocks = () => {
  let d = '';
  for (let r = 0; r < 8; r += 1) { d += `M0 ${r * 36}H620`; for (let x = r % 2 ? 36 : 72; x < 620; x += 72) d += `M${x} ${r * 36}v36`; }
  return d;
};
const coin = (x, y, r = 9) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${(r * 0.55).toFixed(1)}" fill="#f2b93b" stroke="#a86c14" stroke-width="1.6"/><path d="M${x - r * 0.5} ${y - 1}h${r}" stroke="#ffe7a0" stroke-width="1.6" stroke-linecap="round"/>`;
// The gold it sleeps on: a heap, with coins along its edge. Places by a fixed sum, so it is the same heap every time.
const gold = () => `<path d="M214 344Q262 300 330 306Q430 276 520 300Q590 306 620 330V360H200Z" fill="#c98a22"/><path d="M240 344Q300 308 380 310Q480 290 620 334V360H220Z" fill="#dfa02c"/>`
  + Array.from({ length: 34 }, (_, i) => coin(222 + ((i * 97) % 392), 316 + ((i * 53) % 38), 7 + (i % 3) * 1.6)).join('');

const backSvg = (u) => `<svg viewBox="0 0 ${DUNGEON_W} ${DUNGEON_H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><defs>`
  + `<linearGradient id="${u}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b3350"/><stop offset="1" stop-color="#241d33"/></linearGradient>`
  + `<linearGradient id="${u}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16204a"/><stop offset="1" stop-color="#5a5596"/></linearGradient>`
  + `<radialGradient id="${u}t"><stop offset="0" stop-color="#ffb54a" stop-opacity=".5"/><stop offset="1" stop-color="#ffb54a" stop-opacity="0"/></radialGradient>`
  + `<clipPath id="${u}a"><path d="${ARCH}"/></clipPath></defs>`
  + `<rect width="620" height="360" fill="url(#${u}w)"/><path d="${blocks()}" stroke="${INK}" stroke-width="3" opacity=".42" fill="none"/>`
  + `<g clip-path="url(#${u}a)"><rect x="340" width="250" height="220" fill="url(#${u}s)"/><circle cx="396" cy="72" r="19" fill="#f6ecc4"/><circle cx="404" cy="66" r="16" fill="#1f2a58"/>`
  + `<g fill="#f6ecc4">${[[440, 44], [548, 72], [372, 118], [430, 92], [520, 38], [560, 120]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 2 ? 1.6 : 2.3}"/>`).join('')}</g>`
  + `<path d="M340 214Q400 168 480 172Q550 172 590 200V220H340Z" fill="#2c3a4e"/>`
  + stand('tower', 436, 184, 100, `${u}b`) + stand('tower', 528, 184, 92, `${u}c`) + stand('castleKeep', 482, 186, 92, `${u}d`)
  + `<path d="M340 214Q420 184 500 190Q560 190 590 208V220H340Z" fill="#1f2b3c"/></g>`
  + `<path d="${ARCH}" fill="none" stroke="#574c70" stroke-width="15"/><path d="${ARCH}" fill="none" stroke="${INK}" stroke-width="3" opacity=".6"/>`
  + `<path d="M334 214H594v13H334Z" fill="#574c70" stroke="${INK}" stroke-width="3"/>`
  + `<circle cx="322" cy="92" r="72" fill="url(#${u}t)"/><circle cx="604" cy="92" r="72" fill="url(#${u}t)"/>${stand('wallTorch', 322, 128, 62, `${u}e`)}${stand('wallTorch', 604, 128, 62, `${u}f`)}`
  + `<path d="M0 306H620V360H0Z" fill="#1b1526"/><path d="M0 306H620M0 332H620M90 306L60 360M210 306L196 360M330 306V360" stroke="${INK}" stroke-width="3" opacity=".7"/>`
  + gold() + '</svg>';

const SKIN = '#5fa04f', SHADE = '#43793c', BELLY = '#dcc878', WING = '#8a5aa6';
const spike = (x, y, a, s = 1) => `<path d="M-9 4Q-2 -5 0 -17Q5 -5 10 4Z" fill="${BELLY}" stroke="${INK}" stroke-width="3" stroke-linejoin="round" transform="translate(${x} ${y}) rotate(${a}) scale(${s})"/>`;
/* Asleep, curled round itself: the tail comes round in front, and the head lies on it. 340 by 210, lying on y 196. */
const dragonSvg = () => `<svg viewBox="0 0 340 210" aria-hidden="true" focusable="false"><g stroke="${INK}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">`
  + [[118, 84, -34], [146, 64, -22], [178, 53, -8], [212, 52, 8], [244, 62, 22], [272, 82, 38], [292, 108, 54]].map(([x, y, a]) => spike(x, y, a)).join('')
  + `<path d="M74 190Q66 112 118 80Q182 34 254 64Q318 96 318 158Q316 192 280 194Z" fill="${SKIN}"/>`
  + `<path d="M232 190Q300 178 304 118Q322 146 316 172Q308 194 280 194Z" fill="${SHADE}" stroke="none"/>`
  + `<path d="M150 106Q158 40 236 12Q230 38 262 42Q252 62 276 78Q252 84 254 110Q226 98 206 120Q182 100 150 106Z" fill="${WING}"/><path d="M152 104Q190 58 234 16M154 105Q206 66 260 44M156 106Q212 84 272 79" fill="none" stroke-width="3" opacity=".6"/>`
  + `<path d="M306 148Q338 196 270 200Q180 206 118 190L128 172Q196 184 252 176Q288 170 290 142Z" fill="${SKIN}"/><path d="M122 190L128 172L92 168L104 182L88 196Z" fill="${WING}"/>`
  + `<path d="M116 92Q84 92 78 122L124 160Q142 124 116 92Z" fill="${SKIN}" stroke="none"/><path d="M118 82Q86 88 76 120" fill="none"/>`
  + `<path d="M92 116Q96 90 116 84Q112 102 106 118Z" fill="${BELLY}"/><path d="M70 112Q68 86 86 76Q88 96 86 114Z" fill="${BELLY}"/>`
  + `<path d="M112 138Q104 108 72 112Q52 116 42 132Q14 134 10 152Q8 172 34 174H92Q116 166 112 138Z" fill="${SKIN}"/><path d="M14 160Q40 168 84 162" fill="none" stroke-width="3.4"/>`
  + `<path d="M58 136q10 9 22 0" fill="none" stroke-width="4.5"/><circle cx="24" cy="146" r="2.6" fill="${INK}" stroke="none"/><circle cx="86" cy="152" r="6" fill="#f08a7a" opacity=".55" stroke="none"/>`
  + `<path d="M120 196q-6 -16 12 -18q20 0 24 18Z" fill="${SKIN}"/></g></svg>`;

/** The whole picture as markup: it fills its (positioned) parent. `words` are put in letter by letter, and nothing else in it is typed; '' for none. */
export function dungeonHtml(words) {
  const u = `dd${++seq}`;
  return `<span class="dd" aria-hidden="true">${backSvg(u)}<span class="dd-dragon">${dragonSvg()}</span>`
    + `<span class="dd-z">z</span><span class="dd-z">z</span><span class="dd-z">z</span>${words ? `<span class="dd-words">${signLetters(words)}</span>` : ''}</span>`;
}
