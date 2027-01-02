// words_over.js - WORDS THAT CAN BE READ STRAIGHT OVER A THEME, A SCENE OR A PHOTO, WITH NO PANEL BEHIND THEM.
//
// Mike, 2026-12-12: "Couldn't we make text work by having a stroke that contrasts (like one light one dark) the fill on the
// text?" and 2026-12-26: "if the fill was light, the stroke would be dark, or if the fill was dark, the stroke would be light
// ... And then they were sort of stylized and colored a little more to go with whatever the theme is."
//
// Found before building: Design drew exactly this on 2026-12-12 (private repo, docs/from_design/notes_91_20261211/textStyle.js,
// 13 themes) and it never reached the site. What the site had is `--panel-halo` (theme.js panelHalo): a soft black or white
// shadow, on every theme, tuned for that theme's own scene. That still does the clear panels. It is not made for a photo.
//
// HOW IT READS OVER ANYTHING: every letter sits on an edge that contrasts it, so what is behind never touches the letters.
// A HEADING has Design's two edges: that one, and a thin line outside it that contrasts it in turn. SMALL WORDS have one
// thicker edge and a soft glow of the same color. Drawn both ways over stripes and a busy picture, at 16 and 22 pixels the
// second line crowded the letters and made them harder to read, and the glow made them easier. (Design found half of this:
// their small lines got thicker edges and a glow. Dropping the line for small words is Code's.)
//
// *** WHAT TO USE. *** A class on the words themselves (modules.css): `words-over` for reading text, `words-over-big` for a
// heading. The colors and edges come from the theme, or from the panel's own theme. Nothing to pass in.
//
// Two things in Design's file are not here, said. A two-color fill: CSS cannot draw one with an edge over it, so the letters
// take whichever of the two reads better against the edge. The bevel: there is none in CSS. And a theme's lesson voice (its
// typeface, capitals) stays with lessons (lesson_kit.js TYPE_VOICE): here the words keep the theme's own `--font`.
//
// No imports, on purpose: theme.js loads this.

const WHITE = '#ffffff', NEAR_BLACK = '#14161a';
const dark = (fill, edge = WHITE, line = NEAR_BLACK, more = {}) => ({ fill, edge, line, ...more });
const light = (fill, edge = NEAR_BLACK, line = WHITE, more = {}) => ({ fill, edge, line, ...more });
const drop = (color = '#000000', opacity = 0.45) => ({ drop: { color, opacity } });
const glow = (color, blur, opacity) => ({ glow: { color, blur, opacity } });

/** Design's styles, by the site's theme ids. */
export const WORD_STYLES = Object.freeze({
  default: dark(['#0A3323'], WHITE, NEAR_BLACK, drop('#000000', 0.25)),
  cozy: dark(['#3a2418'], '#fbf1e2', '#3a2418', drop('#6b4a3a', 0.35)),
  fall: dark(['#9a3a12', '#5a2210'], '#fff1dc', '#3a1a08', drop('#5a2210', 0.35)),
  winter: light(['#ffffff', '#dcecf8'], '#1f4a78', WHITE, glow('#bfe2ff', 0.12, 0.6)),
  spring: dark(['#2f5a24'], WHITE, '#2f5a24', drop('#000000', 0.2)),
  summer: light(['#ffffff', '#fff3c4'], '#c3551a', '#3a2a10', drop('#8a3a10', 0.4)),   // drawn #c4561a, 4.48 to 1; one shade down reaches 4.5
  night: light(['#fbf3d6'], '#1a2140', '#f6e7a8', glow('#f6e7a8', 0.14, 0.45)),
  ocean: light(['#ffffff', '#d8f4f6'], '#0d4a5a', WHITE, drop('#0d2f3a', 0.35)),
  steampunk: light(['#f2d28a', '#a8743a'], '#3a2410', '#f6e6c0', drop('#000000', 0.5)),
  cyberpunk: light(['#e8fbff'], '#141226', '#5ef2ff', glow('#ff4fa8', 0.16, 0.7)),
  medieval: dark(['#4a1a12'], '#f4ecd8', '#2a1e12', drop('#000000', 0.35)),
  halloween: light(['#ffb84a', '#e8632a'], '#2a1f3a', '#ffe08a', glow('#9cf08a', 0.14, 0.35)),
  christmas: light([WHITE], '#b0242a', WHITE, drop('#1e4a2a', 0.5)),
  // Fifteen more (Design, 2026-12-28, private repo, docs/from_design/notes_20261228/type/textStyle.js).
  concert: light(['#ffe2a8'], '#1a1430', '#a99aee', glow('#e8a34c', 0.14, 0.5)),
  dusk: light(['#e8eef0'], '#12181c', '#8fae63', glow('#63b9cb', 0.12, 0.35)),
  warm: dark(['#5a2a12'], '#fffaf3', '#3a2417', drop('#8a4a20', 0.3)),
  forge: dark(['#0d2f34'], WHITE, '#b5651d', drop('#0d2f34', 0.3)),
  newYear: light(['#f6d77a'], '#0c0e1c', '#f4f4fa', glow('#d9b34a', 0.14, 0.5)),
  lunarNewYear: light(['#ffc457'], '#8a1a16', '#ffe8c0', drop('#1a0e14', 0.5)),
  valentines: dark(['#9c3357'], WHITE, '#3a1e28', drop('#9c3357', 0.25)),
  stPatricks: dark(['#1f6a3a'], WHITE, '#173a24', drop('#173a24', 0.3)),
  easter: dark(['#4a3a8a'], WHITE, '#6a5aa8', drop('#6a5aa8', 0.22)),
  july4: light([WHITE], '#1a2a6a', WHITE, drop('#c9483b', 0.6)),
  diwali: light(['#ffd27a'], '#3a1640', '#e8833a', glow('#e8833a', 0.14, 0.5)),
  harvest: dark(['#7a3a10'], '#fff3dc', '#3a2414', drop('#7a3a10', 0.3)),
  hanukkah: light(['#f2f5fa'], '#24408a', '#ffd36e', glow('#9ec0ff', 0.12, 0.4)),
});
/** Fall and Summer again, for their screens, whose words are the other way round from the scene's: a panel's big words (`panelHeadStyle`). */
export const SCREEN_STYLES = Object.freeze({
  fall: light(['#f6e2c4'], '#3a1a08', '#dcc08a', drop('#000000', 0.45)),
  summer: dark(['#17323d'], WHITE, '#c4561a', drop('#8a3a10', 0.25)),
});

const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ''));
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

/**
 * A theme's word style: { fill, edge, line, drop, glow, drawn }. PURE.
 * A THEME DESIGN HAS NOT DRAWN (`drawn: false`: High contrast, one somebody made) GETS ONE
 * FROM ITS OWN COLORS: its words, edged in its page color, with a line of the words' color outside. The words and page of a theme
 * are already held to 4.5 to 1.
 */
export function wordStyle(theme) { return drawnIn(WORD_STYLES, theme) || { ...ownWordStyle(theme), drop: null, glow: null, drawn: false }; }
function drawnIn(styles, theme) {
  const own = Object.prototype.hasOwnProperty.call(styles, theme?.id) ? styles[theme.id] : null;
  if (!own) return null;
  const fill = own.fill.reduce((a, b) => (ratio(b, own.edge) > ratio(a, own.edge) ? b : a));
  return { drop: null, glow: null, ...own, fill, drawn: true };
}
/**
 * The theme's OWN words, edged: { fill, edge, line }. PURE. Also what small words on a clear panel wear, in every theme, the drawn ones
 * included: there they sit among the panel's larger words, which are the theme's `--text`, and Fall's drawn brown on cream beside
 * Fall's pale words would look like a mistake.
 */
export function ownWordStyle(theme) {
  const text = isHex(theme?.vars?.['--text']) ? theme.vars['--text'] : NEAR_BLACK;
  const page = isHex(theme?.vars?.['--bg']) ? theme.vars['--bg'] : WHITE;
  // A theme somebody saved below the reading floor ("I know what I'm doing"): its page color cannot be the edge.
  const edge = ratio(text, page) >= 4.5 ? page : (ratio(text, WHITE) >= ratio(text, NEAR_BLACK) ? WHITE : NEAR_BLACK);
  return { fill: text, edge, line: text };
}

// Shares of the letter size, so one style works at any size. The heading's two are Design's; the small words' edge is a little
// over twice as thick, the thinnest that stayed whole round 16-pixel letters.
// One edge alone round a big word is Design's two together, so both kinds are as heavy.
const EDGE = 0.035, LINE = 0.06, SMALL_EDGE = 0.08;
const ring = (r, n, color) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * 2 * Math.PI, p = (v) => `${(v * r).toFixed(3)}em`;
  return `${p(Math.cos(a))} ${p(Math.sin(a))} 0 ${color}`;
});
/**
 * The edges as one `text-shadow`: rings of the letters' own shape, nearest first (CSS draws the first on top). PURE.
 * A SHADOW, NOT `-webkit-text-stroke`: a stroke gives one edge and a heading has two, and browsers differ on whether a stroke
 * casts a shadow. 8 copies round the letters, and 12 for the outer line, are the fewest that look round at heading size.
 */
export function wordEdges(style, { small = false } = {}) {
  if (small) return [...ring(SMALL_EDGE, 8, style.edge), `0 0 .3em ${style.edge}`, `0 0 .3em ${style.edge}`, `0 0 .6em ${style.edge}`].join(', ');
  if (style.one) return [...ring(LINE, 12, style.edge), `0 0 .2em ${style.edge}`].join(', ');
  const out = [...ring(EDGE, 8, style.edge), ...ring(LINE, 12, style.line)];
  if (style.drop) out.push(`.03em .05em .06em ${rgba(style.drop.color, style.drop.opacity)}`);
  if (style.glow) out.push(`0 0 ${(style.glow.blur * 2).toFixed(2)}em ${rgba(style.glow.color, style.glow.opacity)}`);
  return out.join(', ');
}

/**
 * A panel's BIG words (the time, the temperature, a heading) with no background behind them: Design's drawing for the theme, where it
 * goes with the theme's other words. PURE. Fall's scene is lettered brown on cream and its screens' words are pale, so a theme like that has
 * a second drawing for screens (SCREEN_STYLES). In a theme nobody has drawn it is the theme's own words with one edge (`one`): a second
 * line of the letters' own color crowded them (seen over the concert stage, 2026-12-27).
 */
export function panelHeadStyle(theme) {
  const s = drawnIn(SCREEN_STYLES, theme) || wordStyle(theme), own = ownWordStyle(theme), isLight = (st) => lum(st.fill) > lum(st.edge);
  return s.drawn && isLight(s) === isLight(own) ? s : { ...own, drop: null, glow: null, drawn: false, one: true };
}

/** What theme.js puts on the page beside a theme's own colors. Every theme writes all of them. */
export function wordVars(theme) {
  const s = wordStyle(theme);
  const own = ownWordStyle(theme), head = panelHeadStyle(theme);
  return { '--words-head': head.fill, '--words-edge-head': wordEdges(head), '--words-edge-own': wordEdges(own, { small: true }), '--words-fill': s.fill, '--words-edge': wordEdges(s, { small: true }), '--words-edge-big': wordEdges(s) };
}

/** How far the letters stand out from the edge they sit on: what makes them readable, whatever is behind. */
export const fillOnEdge = (style) => ratio(style.fill, style.edge);
