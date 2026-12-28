// play_pieces.js — WHAT A GAME IS PLAYED WITH, MADE OF ITS THEME: a button, two kinds of note, and the lane between them (row 2.861).
//
// Mike, 2026-12-27: *"To have some of them look like objects in the game ... like the steampunk one, I could see the buttons being gears and
// like little things sliding down to the gears ... spotlights on the music game, roads on the castle game ... built into the theme."*
//
// CHECKED FIRST: the gears of the steampunk scene are CSS boxes and the concert lights are inside its own drawing, so neither can be put on a
// canvas or somewhere else; village_kit.js's cart wheel is part of its cart. So these are drawn here, in those scenes' own colors, and
// artwork.js lists them, so a card, a message or another game can use them.
//
// EVERY PIECE IS SVG TEXT IN A 100 BY 100 BOX, its middle at 50,50, and works on its own. `c` is its main color: for a note, the color of its
// hand. TWO KINDS OF NOTE, ALWAYS: `left` is round and `right` comes to four points, so the hands differ by shape in every theme, as they do
// in the plain game. A BUTTON HAS A DARK MIDDLE, where its key is written in white.
//
// A SET (`SETS`) is what one scene uses: which pieces, which of them turn, and `lane`: 'chute' | 'beam' | 'road', drawn by rhythm_stage.js,
// because a lane is as long as its panel. `top` is where the far end of the lanes is in the 1600 by 900 picture behind, so a road comes out
// of the gate and a beam out of its lamp: y, how far apart the lanes still are there (1: as at the bottom), and how big a note is there.
// `fork`: every lane is ONE path from `top` to here, and splits after it (Mike, 2026-12-27: *"have them merge into a V and then go to like the
// drawbridge as like one path"*). `share`: how much of a note's time goes on that path. A quarter, argued: FOR more: the walk over the bridge
// is the pretty part. AGAINST: until the fork nobody can see which button a note is for, and three quarters of the time is left for that.

const n1 = (v) => Math.round(v * 10) / 10;
const teeth = (n, r, out, half) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2, p = (rad, off) => `${n1(50 + rad * Math.cos(a + off))} ${n1(50 + rad * Math.sin(a + off))}`;
  return `M${p(r, -half * 1.3)}L${p(out, -half)}L${p(out, half)}L${p(r, half * 1.3)}Z`;
}).join('');
const INK = '#17110c';
const ring = (n, r, dot, fill) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2; return `<circle cx="${n1(50 + r * Math.cos(a))}" cy="${n1(50 + r * Math.sin(a))}" r="${dot}" fill="${fill}"/>`;
}).join('');
const diamond = (r) => `M50 ${50 - r}L${50 + r} 50L50 ${50 + r}L${50 - r} 50Z`;

export const PLAY_PIECES = Object.freeze({
  // ---- steampunk
  gear: { name: 'Brass gear', theme: 'steampunk', color: '#b98a3e', svg: (c) => `<path d="${teeth(12, 40, 49, 0.12)}" fill="${c}" stroke="${INK}" stroke-width="1.5"/><circle cx="50" cy="50" r="41" fill="${c}" stroke="${INK}" stroke-width="1.5"/>`
    + `<circle cx="50" cy="50" r="37" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="2"/>${ring(6, 33.5, 2.6, INK)}<circle cx="50" cy="50" r="27" fill="#1f1610" stroke="#f2dfae" stroke-width="2.5"/>` },
  cog: { name: 'Little cog', theme: 'steampunk', color: '#d9772f', svg: (c) => `<path d="${teeth(8, 36, 48, 0.2)}" fill="${c}" stroke="${INK}" stroke-width="3"/><circle cx="50" cy="50" r="37" fill="${c}"/><circle cx="50" cy="50" r="35" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>` },
  plate: { name: 'Riveted plate', theme: 'steampunk', color: '#4a8fb8', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="${diamond(38)}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2.5"/>${ring(4, 37, 3.4, '#f2dfae')}` },
  // ---- the concert stage
  spotlight: { name: 'Stage light', theme: 'concert', color: '#8d7be0', svg: (c) => `<circle cx="50" cy="50" r="48" fill="#141824" stroke="#667088" stroke-width="3"/><circle cx="50" cy="50" r="40" fill="${c}" fill-opacity=".5"/>${ring(12, 40, 3.2, '#ffe9b8')}<circle cx="50" cy="50" r="31" fill="#10131f" stroke="#e9e6f4" stroke-width="2.5"/>` },
  record: { name: 'Record', theme: 'concert', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="#0c0e15" stroke="#e9e6f4" stroke-width="3"/><circle cx="50" cy="50" r="41" fill="none" stroke="#4a5164" stroke-width="1.5"/><circle cx="50" cy="50" r="35" fill="${c}"/><path d="M22 24A38 38 0 0 1 36 14" stroke="#fff" stroke-opacity=".7" stroke-width="3" fill="none"/>` },
  gem: { name: 'Glass gem', theme: 'concert', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="#e9e6f4" stroke-width="3" stroke-linejoin="round"/><path d="M50 2L30 50H2Z" fill="#fff" fill-opacity=".38"/><path d="M50 98L70 50H98Z" fill="#000" fill-opacity=".2"/><path d="M50 2L98 50H70Z" fill="#fff" fill-opacity=".16"/>` },
  // ---- the castle's village
  plaza: { name: 'Stone circle', theme: 'medieval', color: '#c9bfae', svg: (c) => `<circle cx="50" cy="50" r="48" fill="#6e6658"/>${Array.from({ length: 12 }, (_, i) => `<rect x="42" y="4" width="16" height="17" rx="5" fill="${c}" stroke="#6e6658" stroke-width="1.5" transform="rotate(${i * 30} 50 50) skewX(${i % 2 ? 3 : -3})"/>`).join('')}<circle cx="50" cy="50" r="28" fill="#2a2219" stroke="#f4ecd8" stroke-width="2.5"/>` },
  cartWheel: { name: 'Cart wheel', theme: 'medieval', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="#5a3d26" stroke="${INK}" stroke-width="2"/><circle cx="50" cy="50" r="38" fill="${c}"/><path d="M50 12V88M12 50H88M23 23L77 77M77 23L23 77" stroke="#5a3d26" stroke-width="5"/><circle cx="50" cy="50" r="38" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="2.5"/><circle cx="50" cy="50" r="24" fill="${c}"/>` },
  shield: { name: 'Four-pointed shield', theme: 'medieval', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="#f4ecd8" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="${diamond(39)}" fill="${c}"/><path d="M50 11V89M11 50H89" stroke="#f4ecd8" stroke-width="5" stroke-opacity=".75"/><path d="${diamond(24)}" fill="${c}"/>` },
});

export const SETS = Object.freeze({
  steampunk: { button: 'gear', left: 'cog', right: 'plate', lane: 'chute', turns: ['gear', 'cog'], top: null },
  concert: { button: 'spotlight', left: 'record', right: 'gem', lane: 'beam', turns: ['record'], top: { y: 100, spread: 1, small: 0.55 } },
  medieval: { button: 'plaza', left: 'cartWheel', right: 'shield', lane: 'road', turns: ['cartWheel'], top: { y: 306, spread: 0, small: 0.24, fork: { y: 418, small: 0.42, share: 0.25 }, bridge: 384 }, backdrop: 'castleRoads' },
});

/** A piece as a whole SVG file's text; '' for one there is none of. PURE. */
export function pieceFile(id, color) {
  const p = Object.prototype.hasOwnProperty.call(PLAY_PIECES, id) ? PLAY_PIECES[id] : null;
  if (!p) return '';
  const c = /^#[0-9a-f]{3,8}$/i.test(String(color)) ? color : p.color;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256">${p.svg(c)}</svg>`;
}

const p = (piece, x, y, scale = 1, o = {}) => ({ piece, x, y, scale, ...o });
/**
 * Pictures made for a game to be played on. `castleRoads`: the village's own pieces (village_kit.js), with the castle in the middle, far away,
 * and standing in its moat (the kit's pond, larger). The only way out is the gate, where `top` is; the bridge and the road are the game's
 * (rhythm_stage.js), so they meet it at any size. Open grass in front, and the houses and trees at the sides, off the roads.
 */
export const BACKDROP_RECIPES = Object.freeze({
  castleRoads: { look: 'crafted', frame: false, label: 'A castle with roads coming out of its gate', pieces: [
    p('sun', 1330, 235, 0.6), p('cloud', 330, 190, 0.8), p('cloud', 1090, 170, 0.6), p('birds', 540, 200, 0.8),
    p('farHills', 800, 390, 1.1), p('meadow', 800, 905, 2.7), p('pond', 800, 397, 2.05),
    p('tower', 690, 300, 0.42), p('tower', 910, 300, 0.42, { flip: true }), p('castleKeep', 800, 288, 0.45), p('wall', 800, 304, 0.6), p('gatehouse', 800, 308, 0.42),
    p('pine', 440, 330, 0.36), p('pine', 1180, 326, 0.36), p('windmill', 290, 400, 0.45), p('cottage', 1340, 400, 0.45, { flip: true }),
    p('timberHouse', 130, 560, 0.7), p('cottage', 1490, 600, 0.75), p('tree', 60, 860), p('tree', 1545, 880, 1, { flip: true }),
  ] },
});
