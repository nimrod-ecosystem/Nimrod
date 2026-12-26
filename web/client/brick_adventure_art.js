// brick_adventure_art.js — WHAT IS DRAWN ON THE BOARDS OF BRICK ADVENTURE THAT IS NOT A PERSON: the tin watch, and the things to find
// (row 2.803, beta). Each is SVG with no words, its feet at the bottom middle of its box, filling the box it is put in. No DOM.
//
// CHECKED FIRST: people are character_kit.js's (character_pool.js, player_looks.js); props_kit.js has food, drink and baskets for a hand,
// and none of these. The colors are the things' own, with a dark edge, so they read on any board and in any theme.

const INK = '#2b2620';
const svg = (w, h, body) => `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" aria-hidden="true" focusable="false" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
const leaf = (x, y, turn, c) => `<path d="M0 0Q6 -7 13 0Q6 7 0 0Z" transform="translate(${x} ${y}) rotate(${turn})" fill="${c}" stroke-width="1.5"/>`;
const TIN = '#a9b4bb', TIN_DARK = '#7d8990', RUST = '#b5642f', GOLD = '#c98f1f', WOOD = '#8a6040', BRASS = '#e2a92f';

/** The box a watchman is drawn in, in the board's mm. */
export const WATCH_BOX = Object.freeze({ w: 66, h: 78 });
/** A tin watchman, standing, or asleep sitting down; the captain has a feather. */
export function watchSvg({ asleep = false, captain = false } = {}) {
  const feather = captain ? '<path d="M52 16Q60 -6 80 2Q70 8 58 20Z" fill="#b8402f"/>' : '';
  const head = `<path d="M30 40V26Q30 12 50 12Q70 12 70 26V40Z" fill="${TIN}"/>${feather}<path d="M26 28H74" stroke-width="5"/>`
    + (asleep ? '<path d="M37 35Q41 38 45 35M55 35Q59 38 63 35" fill="none"/>' : '<circle cx="42" cy="35" r="3" fill="#ffd36e"/><circle cx="58" cy="35" r="3" fill="#ffd36e"/>');
  const leaves = leaf(28, 60, 200, GOLD) + leaf(72, 62, -20, RUST) + leaf(40, 44, 240, RUST) + leaf(60, 44, -60, GOLD);
  const body = `<path d="M30 44H70L74 92H26Z" fill="${TIN}"/><path d="M50 48V90" stroke="${TIN_DARK}"/><circle cx="50" cy="60" r="2.5" fill="${INK}"/><circle cx="50" cy="76" r="2.5" fill="${INK}"/>`;
  if (asleep) {
    const zz = 'M82 30H94L82 42H94M98 10H106L98 18H106';
    return svg(110, 130, `<g transform="translate(4 20)"><path d="M34 92Q24 104 44 104H60M66 92Q80 104 92 104" fill="none" stroke="${TIN_DARK}" stroke-width="13"/><g transform="rotate(-8 50 90)">${body}${leaves}${head}</g></g>`
      + `<path d="${zz}" fill="none" stroke="#fff" stroke-width="7"/><path d="${zz}" fill="none"/>`);
  }
  return svg(110, 130, `<path d="M38 92V122M62 92V122" stroke="${TIN_DARK}" stroke-width="13"/><path d="M30 126H45M56 126H71" stroke-width="6"/>${body}${leaves}${head}`
    + `<path d="M74 54L90 72" stroke="${TIN_DARK}" stroke-width="10"/><path d="M92 18V124" stroke="${WOOD}" stroke-width="5"/><path d="M92 4L99 20H85Z" fill="${TIN}"/>`
    + `<path d="M6 56H36V76Q36 90 21 96Q6 90 6 76Z" fill="${captain ? '#b8402f' : '#4c7a8a'}"/><path d="M21 58V92M8 72H34" stroke="#f1e4c0"/>`);
}

const flower = (x, y, c, eye = '#ffd36e') => `<path d="M${x} ${y}Q${x + 2} ${y + 14} ${x} 66" fill="none" stroke="#2f6b3a" stroke-width="3"/>`
  + [0, 72, 144, 216, 288].map((a) => `<ellipse cx="${x}" cy="${y - 6}" rx="4.5" ry="6" transform="rotate(${a} ${x} ${y})" fill="${c}" stroke-width="1.2"/>`).join('')
  + `<circle cx="${x}" cy="${y}" r="3.5" fill="${eye}" stroke-width="1"/>`;
const bunch = (c, eye) => svg(70, 70, flower(18, 35, c, eye) + flower(36, 21, c, eye) + flower(53, 35, c, eye));
const spike = (x, y) => `<path d="M${x} ${y}V66" stroke="#2f6b3a" stroke-width="3"/>`
  + [0, 7, 14, 21].map((d) => `<ellipse cx="${x}" cy="${y + d}" rx="${4 + d / 8}" ry="4.5" fill="#8d6bc4" stroke-width="1.2"/>`).join('');
const owlet = (x) => `<path d="M${x - 9} 130V120Q${x - 9} 109 ${x} 109Q${x + 9} 109 ${x + 9} 120V130Z" fill="#e8dcc2"/>`
  + `<path d="M${x - 5} 119Q${x - 3} 121 ${x - 1} 119M${x + 1} 119Q${x + 3} 121 ${x + 5} 119" fill="none" stroke-width="1.5"/><path d="M${x} 121V124" stroke="#d98a1f" stroke-width="3"/>`;

/** The things, by name: { w, h, svg }, w and h the box in the board's mm. */
export const THINGS = Object.freeze({
  bluebells: { w: 38, h: 38, svg: bunch('#4f74c9') },
  daisies: { w: 38, h: 38, svg: bunch('#ffffff', '#e8a91f') },
  lavender: { w: 38, h: 38, svg: svg(70, 70, spike(16, 26) + spike(28, 14) + spike(41, 22) + spike(54, 12)) },
  can: { w: 36, h: 36, svg: svg(70, 70, `<path d="M46 38L66 12" stroke-width="8"/><path d="M46 38L66 12" stroke="${BRASS}" stroke-width="4"/><path d="M14 42Q2 44 6 56Q8 62 14 60" fill="none" stroke-width="4"/>`
    + `<path d="M14 66V40Q14 32 26 32H40Q50 32 50 40V66Z" fill="#c9452f"/><path d="M26 32V24H38V32Z" fill="${BRASS}"/>`) },
  wheel: { w: 58, h: 65, svg: svg(100, 112, `<path d="M30 110L50 56L70 110Z" fill="${WOOD}"/>`
    + Array.from({ length: 10 }, (_, i) => `<rect x="45" y="4" width="10" height="12" transform="rotate(${i * 36} 50 50)" fill="${TIN_DARK}"/>`).join('')
    + `<circle cx="50" cy="50" r="37" fill="${TIN}"/><circle cx="50" cy="50" r="27" fill="#f1e4c0"/><path d="M50 23V77M23 50H77" stroke-width="7"/><circle cx="50" cy="50" r="8" fill="${BRASS}"/>`) },
  bell: { w: 80, h: 103, svg: svg(120, 154, `<path d="M10 152V20H110V152" fill="none" stroke-width="12"/><path d="M10 152V20H110V152" fill="none" stroke="${WOOD}" stroke-width="7"/><path d="M60 22V34" stroke-width="6"/>`
    + '<path d="M60 32Q84 34 86 68Q88 92 100 102H20Q32 92 34 68Q36 34 60 32Z" fill="#d9a62e"/><path d="M27 96H93" stroke="#8f6a14"/>'
    + `${[42, 60, 78].map(owlet).join('')}<path d="M24 128H96Q90 148 60 148Q30 148 24 128Z" fill="${WOOD}"/><path d="M32 134L52 144M50 131L78 143M72 131L88 136" stroke="#5a3d26"/>`) },
  door: { w: 46, h: 66, svg: svg(70, 100, `<path d="M6 98V36Q6 6 35 6Q64 6 64 36V98Z" fill="${WOOD}"/><path d="M25 10V98M45 10V98" stroke-width="1.5"/><circle cx="54" cy="58" r="4" fill="${BRASS}"/><path d="M6 40H22M6 78H22" stroke-width="5"/>`) },
  way: { w: 34, h: 34, svg: svg(60, 60, '<circle cx="30" cy="30" r="26" fill="#fbf6ea"/><path d="M42 30H18M28 19L17 30L28 41" fill="none" stroke-width="5"/>') },
  view: { w: 40, h: 40, svg: svg(70, 70, `<path d="M35 66V34" stroke-width="7"/><path d="M20 67H50" stroke-width="5"/><path d="M12 24L52 14L56 32L16 40Z" fill="${GOLD}"/><path d="M52 10L64 8L68 34L56 36Z" fill="${TIN_DARK}"/>`) },
});
