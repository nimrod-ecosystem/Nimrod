// sheet_colours.js - THREE SETS OF COLORS DESIGN MADE ON 2026-10-02 (the "Oct 2 asks" sheet), moved in 2026-12-26 (row 2.830).
//
// They sat on Design's sheet (private repo, handoff/oct-2-asks/sheet.html) and never reached the site; the report of what
// each theme is missing (dev/theme_coverage.js) found them. Keys are the site's theme ids: the sheet's "Nimrod" and "The room"
// are both `default`. A theme that is not here has none yet, and what reads them falls back to what it did before.
//
// No imports, on purpose: theme.js loads this to put the first two on the page (as brick_colours.js says of itself).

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

/**
 * The first two as CSS variables, for theme.js to put beside a theme's own. A theme without them says `initial`, which makes
 * `var(--good, ...)` use its fallback: every theme writes every key, so switching never leaves the last theme's behind.
 */
export function sheetVars(themeId) {
  const has = (o) => (Object.prototype.hasOwnProperty.call(o, themeId) ? o[themeId] : null);
  const mark = has(MARK_COLOURS), tiles = has(FLOOR_TILES);
  const out = { '--good': mark?.good || 'initial', '--bad': mark?.bad || 'initial' };
  for (let i = 0; i < FLOOR_TILE_COUNT; i++) out[`--floor-tile-${i + 1}`] = tiles?.[i] || 'initial';
  return out;
}
