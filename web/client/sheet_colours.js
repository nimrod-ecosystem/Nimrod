// sheet_colours.js - THREE SETS OF COLORS DESIGN MADE ON 2026-10-02 (the "Oct 2 asks" sheet), moved in 2026-12-26 (row 2.830).
//
// They sat on Design's sheet (private repo, handoff/oct-2-asks/sheet.html) and never reached the site; the report of what
// each theme is missing (dev/theme_coverage.js) found them. Keys are the site's theme ids: the sheet's "Nimrod" and "The room"
// are both `default`. A theme that is not here gets the rule's.
//
// *** A THEME WITH NONE OF ITS OWN GETS ONE BY A RULE *** (Design, 2026-12-27, for row 2.830: "a rule instead of 63 sets, for the three
// colour-only pieces. A theme that names its own keeps them"). `marksFor`, `tilesFor` and `materialsFor` below. FOR: a new theme has
// all three the day it is made. AGAINST: nobody chose them by eye, so a set drawn for a theme still wins. High contrast keeps its
// plain tiles and has no materials: it is plain on purpose until Mike says otherwise (theme_coverage.js PLAIN).
//
// No imports, on purpose: theme.js loads this to put the first two on the page (as brick_colours.js says of itself), and hands
// in its `contrast` to measure with.

/** RIGHT AND WRONG: the color of the mark beside an answer (answer_mark.js). As drawn: each is over 4:1 on its theme's washes. */
export const MARK_COLOURS = Object.freeze({
  default: { good: '#2c6e49', bad: '#9e5449' },
  dusk: { good: '#8fae63', bad: '#e6b3a8' },
  contrast: { good: '#005a9e', bad: '#8a0046' },
  warm: { good: '#4d6730', bad: '#a85f42' },
  forge: { good: '#14636a', bad: '#8c4a12' },
});

/**
 * THE RHYTHM GAME'S FLOOR TILES AT REST, four a theme, used in turn along the row. Design's hues, some made darker: the lit tile
 * is the theme's yellow highlight, and which tile is lit is the whole game. As drawn, a lit tile stood out from a resting one
 * by as little as 1.13 to 1 (Cyberpunk; Nimrod 2.22, Steampunk 1.69), against 3.28 for the brown tile before. So each was
 * darkened, never moved to another hue, by the least that reaches 3.3. AGAINST: Cyberpunk's are less neon than on the sheet.
 * As drawn: default 9e5449 b07a4a 839958 105666; steampunk 7f5836 aa7f66 c9a24a 5a3c24; cyberpunk ff2e88 2de2e6 b3a8d9 7fc6d8.
 */
export const FLOOR_TILES = Object.freeze({
  default: ['#9e5449', '#976940', '#697a46', '#105666'],
  steampunk: ['#7f5836', '#906c57', '#8b7033', '#5a3c24'],
  cyberpunk: ['#d62772', '#197f81', '#766f8f', '#4d7984'],
});
export const FLOOR_TILE_COUNT = 4;

/**
 * WHAT A ROOM BUILT OF BRICKS IS MADE OF: a base color for each of four materials. NOTHING DRAWS WITH THESE YET (2026-12-26):
 * a room's furniture has its own colors. Design's words with them: a faint seam every 40 mm (MATERIAL_SEAM over the base), and
 * a finish (matte, satin or glow) the sheet names but does not give for any theme, so it is not here.
 */
export const BRICK_MATERIALS = Object.freeze({
  default: { wall: '#e6dcc4', wood: '#9a6a42', soft: '#6f8656', accent: '#105666' },
  fall: { wall: '#5a3413', wood: '#8c5a1e', soft: '#c96a21', accent: '#e2b45a' },
  steampunk: { wall: '#3a2c18', wood: '#7f5836', soft: '#aa7f66', accent: '#f2cf2a' },
  cyberpunk: { wall: '#12142b', wood: '#2a2d33', soft: '#2de2e6', accent: '#ff2e88' },
  cozy: { wall: '#f1e6d4', wood: '#b07a4a', soft: '#9e5449', accent: '#e2c270' },
});
export const MATERIAL_SEAM = 'rgba(0,0,0,.18)';

const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ''));
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** `a` with `share` of `b` in it, both '#rrggbb': what color-mix(in srgb) gives, written as a color a suite can measure. */
const mix = (a, b, share) => { const y = rgb(b); return `#${rgb(a).map((v, i) => Math.round(v + (y[i] - v) * share).toString(16).padStart(2, '0')).join('')}`; };
const own = (o, id) => (Object.prototype.hasOwnProperty.call(o, id) ? o[id] : null);
const PLAIN_THEME = 'contrast';
const STEP = 0.02;           // how finely each is moved: under what an eye sees side by side
const worst = (c, grounds, contrast) => Math.min(...grounds.map((g) => Math.min(contrast(c, g), contrast(c, g, { deutan: true }))));

/**
 * RIGHT AND WRONG FOR A THEME WITH NONE DRAWN: Design's green and red with 30% of the theme's words in them, then more of the words by
 * the least that reaches 3 to 1 (WCAG's floor for a sign that is not text) on the page, the panels and the mark's own wash, with
 * red-green color blindness too. The tick and the cross say which is which without the color. null: no words to mix. PURE.
 */
const RIGHT = '#2f8a4a', WRONG = '#c0392b', WORDS_IN_MARK = 0.3, MARK_MIN = 3;
export function marksFor(vars, contrast) {
  if (!isHex(vars?.['--text'])) return null;
  const one = (hue, wash) => {
    const grounds = ['--bg', '--surface', '--surface-alt', wash].map((k) => vars[k]).filter(isHex);
    for (let t = WORDS_IN_MARK; t < 1; t += STEP) {
      const c = mix(hue, vars['--text'], t);
      if (worst(c, grounds, contrast) >= MARK_MIN) return c;
    }
    return vars['--text'];
  };
  return { good: one(RIGHT, '--ok-surface'), bad: one(WRONG, '--bad-surface') };
}

/**
 * FLOOR TILES FOR A THEME WITH NONE DRAWN: its first four brick colors, each darkened by the least that keeps a lit tile standing out, as
 * the drawn ones above were. DESIGN'S RULE HAD THE LIT TILE as a lighter mix of the resting one; the site's lit tile is the theme's
 * highlight in every theme, and one rule for what "lit" looks like is worth more in a game about it. null: no bricks or highlight. PURE.
 */
const LIT_MIN = 3.3;
export function tilesFor(vars, contrast) {
  const lit = vars?.['--highlight'], bricks = Array.from({ length: FLOOR_TILE_COUNT }, (_, i) => vars?.[`--brick-${i + 1}`]);
  if (!isHex(lit) || !bricks.every(isHex)) return null;
  // Away from the highlight: black under a light one, white under a dark one.
  const away = contrast('#000000', lit) >= contrast('#ffffff', lit) ? '#000000' : '#ffffff';
  return bricks.map((b) => {
    for (let t = 0; t < 1; t += STEP) { const c = mix(b, away, t); if (contrast(c, lit) >= LIT_MIN) return c; }
    return away;
  });
}

/** Brick materials: the theme's own, else Design's rule from its page, words, second brick color, panel and accent. null: none. PURE. */
export function materialsFor(themeId, vars) {
  if (own(BRICK_MATERIALS, themeId)) return BRICK_MATERIALS[themeId];
  const [bg, text, brick, surface, accent] = ['--bg', '--text', '--brick-2', '--surface', '--accent'].map((k) => vars?.[k]);
  if (themeId === PLAIN_THEME || ![bg, text, brick, surface, accent].every(isHex)) return null;
  return { wall: mix(bg, text, 0.12), wood: mix(brick, '#8a5a34', 0.5), soft: mix(surface, accent, 0.2), accent };
}

/**
 * The first two as CSS variables, for theme.js to put beside a theme's own `vars`. Where there is neither a drawn set nor a rule's, it says
 * `initial`, which makes `var(--good, ...)` use its fallback: every theme writes every key, so switching never leaves the last theme's.
 */
export function sheetVars(themeId, vars = null, contrast = null) {
  const mark = own(MARK_COLOURS, themeId) || (contrast ? marksFor(vars, contrast) : null);
  const tiles = own(FLOOR_TILES, themeId) || (contrast && themeId !== PLAIN_THEME ? tilesFor(vars, contrast) : null);
  const out = { '--good': mark?.good || 'initial', '--bad': mark?.bad || 'initial' };
  for (let i = 0; i < FLOOR_TILE_COUNT; i++) out[`--floor-tile-${i + 1}`] = tiles?.[i] || 'initial';
  return out;
}
