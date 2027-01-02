// theme.js — per-PROFILE themes (DECISIONS.md "Themes are per-PROFILE"). A theme
// is a render setting, not content: it lives on the profile and the renderer reads
// it, exactly the content-as-meaning split (content carries no styling; swapping a
// profile's theme re-renders everything for free).
//
// HOW IT WORKS — one trick, no per-module work. Every module already draws through
// a small set of CSS custom properties (--bg, --text, --surface, --accent, --link …;
// see index.html). A theme is just a full map of those variables to values, and
// applyTheme() sets them on a root element. Because the modules reference the
// variables (not hard-coded colors), setting them on the page root re-themes all
// four default modules — clock, camera, photos, youtube — at once. That is the
// whole point of routing color through variables.
//
// *** THE VARIABLES ARE NAMED FOR THEIR ROLE. Renamed 2026-09-07. ***
//
// This note used to defer the job: *"The current palette variables carry legacy brand names
// (--darkgreen, --beige, --moss) rather than role names... A future cleanup can rename them to
// roles; that is a mechanical refactor and out of scope for this slice."*
//
// Mike ended the deferral, and the reason is sharper than tidiness: **`--darkgreen` held a LIGHT
// value in Dusk.** A variable whose name contradicts its contents is not a naming preference, it
// is a trap for whoever reads the theme next -- and it was about to be a trap for a designer
// writing new themes against it. Done BEFORE Design's themes land, so those arrive written in
// this vocabulary instead of one that needs translating.
//
//     --ink        -> --text                 --card        -> --surface
//     --ink-soft   -> --text-soft            --cream-soft  -> --surface-alt
//     --muted      -> --text-muted           --line        -> --border
//     --darkgreen  -> --text-strong          --moss        -> --accent
//     --beige      -> --on-dark              --midnight    -> --link
//     --rosy       -> --accent-warm          --rosy-deep   -> --accent-warm-deep
//     --on-moss    -> --on-accent            --on-midnight -> --on-link
//
// `--bg`, `--font` and `--wallpaper-hue` were already honest and did not move -- Mike, on the
// last: *"leave it alone, it is honestly named."* Module-scoped variables (`--ab-*` on the
// board, `--tk-*`, `--u`) are not part of this surface and were not touched.
//
// 1053 occurrences across 23 files. Every replacement was bounded on BOTH sides with `-` treated
// as a word character, which is what kept `--ink` out of the board's `--ab-ink` and stopped
// `--rosy` eating half of `--rosy-deep`. The script then asserts that NO legacy name survives,
// because a half-done rename is worse than none: the old name resolves to nothing and the colour
// silently falls back to whatever the `var()` fallback said, which is a bug you see only in the
// one theme where the fallback is wrong.
//
// `--text-strong` deserves its own line. It is "the modules' primary text colour" and it is a
// SEPARATE key from `--text` even though the default theme gives them the same value -- Dusk
// sets them differently, and that is exactly the case the old name hid.
//
// Themes define the FULL key set below, so switching themes always fully overwrites — no
// leftover variable from a previously-applied theme.

// From Claude Design's live-themes handoff, 2026-09-22 -- seven animated themes and the scene
// system they ride on. `syncScene` is a no-op on anything but <html> or an element carrying
// `data-scene-host` (see below), so every existing call site is unaffected.
import { liveThemes, BOARD_BASE, seasonThemes } from './live_themes.js';
import { syncScene } from './livescene.js';
// "With the seasons" (2026-10-05): a choice that is a rule for picking a theme by the date, not a palette.
import { FOLLOW_THEMES, isFollowThemeId, resolveSeasonal, seasonContext } from './seasons.js';
// User folders (867a7ff): a font the device's own folder supplies goes in front of the theme's stack.
import { userFontStack, chosenUserFont, USER_FONTS_EVENT } from './user_fonts.js';
// "Best for this device" (2026-10-07, theme_default.js): the default, a choice that is a rule like "With the seasons".
import { DEVICE_THEME, DEVICE_THEME_LABEL, isDeviceTheme, startingTheme } from './theme_default.js';
export { DEVICE_THEME, isDeviceTheme };
// bricks module (row 2.76): each theme's brick colours, put on the page as --brick-1 .. --brick-5 (below THEMES).
import { brickVars } from './brick_colours.js';
import { sheetVars } from './sheet_colours.js';
import { wordVars } from './words_over.js';
import { voiceVars, headVars } from './type_voice.js';

const SYSTEM_FONT =
  '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';

// The complete set of variables a theme controls. Values here are the current
// Nimrod light palette — the DEFAULT theme, so nothing changes visually until a
// profile picks another. Every other theme is BASE spread + overrides, which
// guarantees each theme defines every key.
const BASE = {
  '--bg': '#F7F4D5',
  '--text': '#0A3323',
  '--text-soft': '#3c5346',
  '--text-muted': '#5d7064',
  '--border': '#e4e0c2',
  '--surface': '#FFFFFF',
  '--surface-alt': '#FBF9E9',
  '--text-strong': '#0A3323', // modules' primary text color
  '--accent': '#839958',      // primary button / accent
  '--link': '#105666',  // links / secondary accent
  '--on-dark': '#F7F4D5',     // text-on-dark surfaces (letterboxed media overlays)
  '--accent-warm': '#D3968C',
  '--accent-warm-deep': '#a85f52',
  // *** THE ACTIVE-CONTROL COLOUR, WHICH NO THEME COULD REACH UNTIL NOW. ***
  //
  // `kiosk.css` drew the pressed/active transport button as `var(--gold, #ffd36e)` and NOTHING
  // DEFINED `--gold`. So every theme -- including the dark ones and the accessibility one --
  // got the same hardcoded amber, and the `var()` fallback is what hid it: the page rendered
  // correctly, so nobody had a symptom to chase. Found by `dev/undefined_vars.py`.
  //
  // Given the value it already had, so nothing moves today; what changes is that a theme can
  // now say otherwise. Named for the role rather than the colour, because "gold" is exactly the
  // kind of name this whole rename existed to remove.
  '--highlight': '#ffd36e',
  // *** RIGHT AND WRONG ARE SURFACES, AND THEY WERE HARDCODED PALES. ***
  //
  // The games mark a correct answer with a pale green wash and a wrong one with a pale pink, and
  // both were literals. The TEXT on them is inherited from the panel, which is themed -- so in
  // dusk and contrast, where `--text` is a near-white, every right and wrong answer in Word
  // Forge, Algebra, Trivia and Bank rendered as near-white on a pale wash. Nobody developing in
  // the default theme could see it, because there the literal and the themed surface agree.
  //
  // Given the values they already had, so nothing moves today; what changes is that a dark theme
  // can finally say otherwise. Roles, not colours -- "pale green" would be the same mistake this
  // file spent the morning renaming away from.
  // *** THE LETTERBOX BEHIND A PHOTO OR A VIDEO. ***
  //
  // `.photos .stage`, `.camera .stage`, `.youtube .stage` and `.personal .stage` each hardcoded
  // the same near-black. It is a good colour for the job -- a bright surround competes with the
  // picture -- but four modules each deciding it privately is the thing Mike's third seam names:
  // *"no module hardcodes its own background."* A theme could not touch it, and the four could
  // drift apart with nothing noticing.
  //
  // Given the value they already had, so nothing moves. `--on-dark` is already the text role
  // used over this surface, so the pair is complete.
  '--letterbox': '#0c1a14',
  '--ok-surface': '#f0f4e8',
  '--bad-surface': '#fbecea',
  '--font': SYSTEM_FONT,
  // The hue the live wallpaper drifts around, so scenery and palette agree instead of
  // arguing. A NUMBER rather than a color because the wallpaper varies lightness and
  // saturation itself; a theme that wants a different mood changes this one line.
  '--wallpaper-hue': '158',      // the green the rest of this palette is built on
  // The theme's default subtitles style (subtitles.js SUBTITLE_STYLES), read by subtitles.js; the
  // person's own choice overrides it. Rolling up, newest at the bottom (row 2.47).
  '--subtitles-style': 'flow',
  // The board's own pinned values (modules.css), carried here so "every theme defines every
  // key" still holds for the new `--board-*` roles a live theme's `surface: veil|clear` reads.
  // Spread LAST -- see BOARD_BASE's own comment in live_themes.js. Without this, switching from
  // a live theme back to Default would leave the live theme's board tokens inline on the root.
  ...BOARD_BASE,
};

export const THEMES = {
  default: {
    label: 'Nimrod (light)',
    vars: { ...BASE },
  },

  // Calm, low-stimulation dark theme. For a bedside screen at night, and gentler
  // for eyes on a screen that's up ~24/7. Text vars flip to light values.
  dusk: {
    label: 'Dusk (dark, calm)',
    // *** `dark: true`, READ BY `applyTheme` BELOW. *** Found live (Mike, 2026-09-08): a native
    // browser control this codebase's own CSS cannot fully restyle -- `<input type="time">`'s
    // built-in spinner and clock icon -- was rendering in the BROWSER'S OWN light-mode default,
    // sitting inside Dusk's dark-styled box, because nothing ever told the browser this page was
    // dark. `color-scheme` is the actual fix for exactly this: it asks the browser to render its
    // own native chrome (time/date pickers, scrollbars, the works) to match, not just this one
    // input. Dusk is the ONLY theme this is true for -- the other four are all light backgrounds
    // (`default`, `highContrast`, `warm`, `forge` all have a light `--bg`) -- so this is a
    // per-theme flag, not a global one -- `default`, `contrast`, `warm`, `forge` are all light
    // backgrounds; setting `color-scheme: dark` unconditionally would have broken the SAME
    // controls on every one of those instead.
    dark: true,
    vars: {
      ...BASE,
      '--bg': '#12181c',
      '--text': '#e8eef0',
      '--text-soft': '#b9c4c7',
      '--text-muted': '#8798a0',
      '--border': '#2a343a',
      '--surface': '#1b2429',
      // *** THE RIGHT/WRONG WASHES HAVE TO BE DARK HERE, and defining the role was not enough. ***
      // BASE gives them pale green and pale pink, which is correct wherever the text is dark.
      // Dusk is the ONLY theme whose text is light (#e8eef0), so it is the only one where a pale
      // wash puts near-white on near-white -- which is exactly what the screenshot showed after
      // the roles were introduced. Same hues, moved to the dark end, so "right" still reads as
      // green and "wrong" still reads as red without anybody having to learn a new signal.
      '--ok-surface': '#1e2a22',
      '--bad-surface': '#2c1f22',
      '--surface-alt': '#222c31',
      '--text-strong': '#eef3f4', // primary text -> light
      '--accent': '#8fae63',
      '--link': '#63b9cb',
      '--on-dark': '#eef3f4',
      '--accent-warm': '#d8a89f',
      '--accent-warm-deep': '#e6b3a8',
    },
  },

  // Maximum legibility: near-black on white, a strong single accent, heavier line.
  // An accessibility choice, not an aesthetic one.
  contrast: {
    label: 'High contrast',
    vars: {
      ...BASE,
      '--bg': '#ffffff',
      '--text': '#000000',
      '--text-soft': '#111111',
      '--text-muted': '#333333',
      '--border': '#000000',
      '--surface': '#ffffff',
      '--surface-alt': '#f2f2f2',
      '--text-strong': '#000000',
      '--accent': '#005a9e',      // strong blue accent, high contrast on white
      '--link': '#005a9e',
      '--on-dark': '#ffffff',
      '--accent-warm': '#b3005a',
      '--accent-warm-deep': '#8a0046',
      // The legibility theme takes the most conventional captions: a box per line, nothing gliding.
      '--subtitles-style': 'plain',
    },
  },

  // Warm, softer light theme — amber/terracotta instead of green/beige.
  warm: {
    label: 'Warm',
    vars: {
      ...BASE,
      '--bg': '#fbf1e4',
      '--text': '#3a2417',
      '--text-soft': '#5c4130',
      // Was #8a6c56: 4.31:1 on its own --bg, 4.20 at worst with deuteranopia, under AA's 4.5
      // (MIKE_LIST_20260930). Moved 10% toward --text, the smallest step that clears it with room:
      // 4.66 at worst. Same brown, a shade deeper.
      '--text-muted': '#826550',
      '--border': '#ecd9c4',
      '--surface': '#fffaf3',
      '--surface-alt': '#fff3e4',
      '--text-strong': '#3a2417',
      '--accent': '#c07a3e',
      '--link': '#a85a2a',
      '--on-dark': '#fbf1e4',
      '--accent-warm': '#c98a6f',
      '--accent-warm-deep': '#a85f42',
    },
  },

  // Teal + amber, the look the learning-tool modules were specified in. It lives here
  // rather than inside those modules so the games stay content-as-meaning: any profile
  // can wear it, and those modules re-skin with every other theme for free.
  forge: {
    label: 'Forge (teal + amber)',
    vars: {
      ...BASE,
      '--bg': '#f2f6f6',
      '--text': '#0d2f34',
      '--text-soft': '#274a50',
      // Was #5c777c: 4.17:1 at worst (on --surface-alt), under AA's 4.5 (MIKE_LIST_20260930).
      // Moved 10% toward --text, as warm's was: 4.63 at worst. Same teal-grey, a shade deeper.
      '--text-muted': '#547075',
      '--border': '#cfe0e1',
      '--surface': '#ffffff',
      '--surface-alt': '#e8f1f1',
      '--text-strong': '#0d2f34',
      '--accent': '#14636A',      // primary button / accent -> teal
      '--link': '#B5651D',  // links / secondary accent -> amber
      '--on-dark': '#f2f6f6',
      '--accent-warm': '#d9a05b',
      '--accent-warm-deep': '#8c4a12',
    },
  },
  // MEDIEVAL (Mike, 2026-10-26: "Medieval should become a theme"). Design drew its world before it had a site theme: a
  // card deck (playing_cards.js `medieval`), a town (town.js: the Great Hall, the Solar, the Smithy, the Jester's Wagon),
  // the belted tunic and the kirtle (character_kit.js), the castle and village (village_kit.js). This theme wears them
  // all - deckFor, the town and the outfits key off its id. Its colours are Design's own medieval ones: the deck's
  // parchment, ink and oxblood, the town's blue and gold. Its moving scene is Design's village (2026-11-02, below and
  // livescene.js SCENES.medieval), drawn from the village kit and loaded only when it shows. Every text role measured
  // against the worst of --bg, --surface and --surface-alt before it was written (theme_test measures again):
  // text 13.4, soft 9.0, muted 5.6, link 5.3, accent 7.3; border 3.2 (3:1, non-text).
  medieval: {
    label: 'Medieval — a castle and its village',
    // (row 2.184, 2026-11-02) Its moving scene arrived: Design's village (livescene.js SCENES.medieval, medieval_theme.js).
    scene: 'medieval',
    overlays: [],
    vars: {
      ...BASE,
      '--bg': '#f4ecd8',
      '--text': '#241810',
      '--text-soft': '#4a3424',
      '--text-muted': '#6b5238',
      '--border': '#927c56',
      '--surface': '#fbf6e8',
      '--surface-alt': '#ede2c4',
      '--ok-surface': '#e3ead0',
      '--bad-surface': '#f2d8cc',
      '--text-strong': '#241810',
      '--accent': '#7a2e20',
      '--link': '#2f5a9a',
      '--on-dark': '#f4ecd8',
      '--accent-warm': '#9a2c26',
      '--accent-warm-deep': '#6b2418',
      '--wallpaper-hue': '30',
      // The board over the village, when its surface is veil or clear: Design's Medieval board tokens (medieval_theme.js
      // MEDIEVAL_THEME.tokens, Design measured the lowest pair at 5.09:1 on the veil; Code confirmed 2026-11-02, row 2.184).
      '--board-bg': '#1f1912',
      '--board-card': '#2a2219',
      '--board-text': '#f4ecd8',
      '--board-border': '#c9a46a',
      '--board-lit': '#e8b84a',
      '--board-veil': 'rgba(31,25,18,.8)',
      '--board-halo': '0 1px 2px rgba(0,0,0,.85), 0 0 6px rgba(0,0,0,.6)',
      '--board-sym-yes': '#bfe0c4',
      '--board-sym-no': '#e8c0c4',
      '--board-sym-need': '#e8d6a0',
      '--board-sym-hot': '#e8b394',
      '--board-sym-cold': '#bfe0ee',
      '--board-sym-love': '#e4b8cc',
    },
  },
  ...liveThemes(BASE),
  // CONCERT STAGE (row 2.841, 2026-12-27; beta). Mike: "make like a theme that's like a concert stage". It was a background only, under
  // "Rooms and places", and Mike looked for it among the themes. Its colors are the stage's own (concert_stage.js): the dark hall, and the
  // violet, amber and blue of its lights. Its deck and outfits are borrowed until they are drawn (dev/theme_surfaces_test.html ADDED_SINCE).
  concert: {
    label: 'Concert stage (beta) — a band under the lights',
    dark: true,
    scene: 'concert',
    overlays: [],
    vars: {
      ...BASE,
      '--bg': '#10131f',
      '--text': '#e9e6f4',
      '--text-soft': '#ccc8e0',
      '--text-muted': '#aaa6c4',
      '--border': '#8d7be0',
      '--surface': '#191d2e',
      '--surface-alt': '#22273c',
      '--ok-surface': '#1a2e28',
      '--bad-surface': '#351f2c',
      '--text-strong': '#f6f4fd',
      '--accent': '#a99aee',
      '--link': '#8fb6f2',
      '--on-dark': '#e9e6f4',
      '--accent-warm': '#e8a34c',
      '--accent-warm-deep': '#f0bd7c',
      '--wallpaper-hue': '250',
      // The board over the stage, when its surface is veil or clear: the scene's own tokens (livescene.js SCENES.concert).
      '--board-bg': '#10131f',
      '--board-card': '#191d2e',
      '--board-text': '#e9e6f4',
      '--board-border': '#8d7be0',
      '--board-lit': '#e8a34c',
      '--board-veil': 'rgba(11,14,24,.72)',
      '--board-halo': '0 1px 2px rgba(0,0,0,.85), 0 0 6px rgba(0,0,0,.6)',
      '--board-sym-yes': '#bfe0c4',
      '--board-sym-no': '#e8c0c4',
      '--board-sym-need': '#e8d6a0',
      '--board-sym-hot': '#e8b394',
      '--board-sym-cold': '#bfd6ee',
      '--board-sym-love': '#d3c4ee',
    },
  },
  // Spring, Summer and a look for each holiday (Design's seasons-holidays handoff, 2026-10-05). The holiday
  // ones carry `group: 'holiday'`; since 2026-10-06 listThemes offers them too (see there). THEMES has them all, so
  // every check that walks THEMES measures them, and applyTheme can paint one when its day comes.
  ...seasonThemes(BASE),
};

// bricks module (row 2.76): every theme carries its five brick colours (brick_colours.js argues them; a theme with no
// set of its own gets the default theme's), so "every theme defines every key" still holds and switching overwrites.
for (const [id, t] of Object.entries(THEMES)) Object.assign(t.vars, brickVars(id));

export const DEFAULT_THEME = 'default';

// Resolve an id to a known theme CHOICE, falling back to default for null/unknown. A choice is a theme
// in THEMES or a follow theme ("With the seasons", seasons.js FOLLOW_THEMES) - kept as itself, so it is
// what gets saved and what a picker shows. What it PAINTS today is `paintedThemeId` / `paintedTheme`.
export function resolveThemeId(id) {
  return id && (THEMES[id] || isFollowThemeId(id) || isDeviceTheme(id)) ? id : DEFAULT_THEME;
}

/** Is `id` a choice that picks a theme by a rule (the date, or the device), rather than a theme itself? */
export const isFollowTheme = (id) => isFollowThemeId(id) || isDeviceTheme(id);

/**
 * The choice "Best for this device" stands for HERE, now (theme_default.js): "seasons" or "default". Any other
 * choice is itself. `device` overrides the device's answer (a suite).
 */
export function deviceChoice(id, { device } = {}) {
  if (!isDeviceTheme(id)) return id;
  if (device) return device;
  try { return startingTheme().theme; } catch { return DEFAULT_THEME; }
}
/** Does this choice follow the seasons right now? ("Best for this device" does where it paints them.) */
export const followsSeasons = (id, opts) => isFollowThemeId(deviceChoice(id, opts));

/**
 * *** WHAT A CHOICE PAINTS, NOW. *** For an ordinary theme, that theme. For "With the seasons", the
 * season's or holiday's theme on this date (seasons.js `resolveSeasonal`), or its stated fallback while
 * Design's art for it does not exist yet - with the fallback's overlays added to the theme's own, which
 * is how Halloween can be Night plus the black cat until it has a world of its own.
 *   `now` (ms), `lat`, `holidays`: override the page's own context (seasons.js), for a suite.
 * Returns the THEMES entry as a new object, plus `id` (the painted theme) and, for a follow choice,
 * `follows` (the choice) and `season` (what resolveSeasonal said). Always a real theme: `.vars` is there.
 */
// (2026-10-07) "Best for this device" paints what the device's rule picks (theme_default.js), marked `chosen: 'device'`.
// `device`: the rule's answer, given (a suite).
export function paintedTheme(id, { now, lat, holidays, device } = {}) {
  if (isDeviceTheme(id)) {
    const to = deviceChoice(id, { device });
    return { ...paintedTheme(isDeviceTheme(to) ? DEFAULT_THEME : to, { now, lat, holidays }), chosen: DEVICE_THEME };
  }
  const choice = resolveThemeId(id);
  if (!isFollowThemeId(choice)) return { ...THEMES[choice], id: choice };
  const ctx = { ...seasonContext(), ...(lat !== undefined ? { lat } : {}), ...(holidays !== undefined ? { holidays } : {}) };
  // (seasons) `ctx.at`: the moment whose look a screen is showing, held still while a change waits for a
  // calm moment (sky.js). Null on a page with no screen: now.
  const season = resolveSeasonal(new Date(now ?? ctx.at ?? Date.now()), { ...ctx, has: (t) => !!THEMES[t], last: DEFAULT_THEME });
  const base = THEMES[season.theme] || THEMES[DEFAULT_THEME];
  const overlays = [...(base.overlays || [])];
  for (const o of season.overlays) if (!overlays.includes(o)) overlays.push(o);
  return { ...base, overlays, id: THEMES[season.theme] ? season.theme : DEFAULT_THEME, follows: choice, season };
}
export const paintedThemeId = (id, opts) => paintedTheme(id, opts).id;

// Apply a theme by setting its CSS variables on `rootEl` (usually
// document.documentElement, so the whole page — shell + every module — re-themes).
// Unknown/empty id => the default theme. Returns the resolved id.
/**
 * *** TEXT ON AN ACCENT IS DERIVED, NEVER TYPED. ***
 *
 * Thirteen rules across `modules.css` and `kiosk.css` put a literal `#fff` on a themed accent --
 * the primary buttons, the ON tabs, the algebra `=` key, and `.k-dot.on`, which is how somebody
 * driving the screen with a switch knows which panel they are about to act on. Measured, white
 * on `--accent` was **3.15 in default, 2.50 in dusk, 3.45 in warm** against a 4.5 floor, and white
 * on `--link` was **2.25 in dusk**. Two of those are unreadable by any standard.
 *
 * *** THIS IS NOT A PALETTE CHANGE AND NO THEME'S COLOURS MOVE. *** `PRIORITY.md` #2 gives the
 * themes to Claude Design, and it should: which greens and ambers this product wears is taste.
 * WHICH OF BLACK OR WHITE IS LEGIBLE ON A GIVEN GREEN IS NOT TASTE, it is a ratio, and leaving
 * text at 2.25:1 on a bedside screen because the fix looked like somebody else's job would be
 * the wrong call.
 *
 * So the accent colours are untouched and the text ON them is computed: whichever of light or
 * dark contrasts better with that theme's own accent. **The gift to whoever does the palettes
 * is that this keeps working** -- a new theme gets legible button text without anybody
 * remembering to pick it.
 *
 * WHAT THIS DOES NOT FIX, named rather than buried: **forge's `--link` (#B5651D) reaches
 * only 4.34 with white and 4.13 with dark.** No choice of text clears 4.5 on that amber, because
 * the accent itself sits in the middle. That one IS a palette value and it is Claude Design's --
 * see D19. Everything else lands between 4.75 and 9.70.
 */
const ON_LIGHT = '#ffffff';
// Not an invented colour: this is dusk's own `--bg`, already in the palette.
const ON_DARK = '#12181c';

// *** DEUTERANOPIA, SIMULATED, so the floors below hold for red-green colour blindness too. ***
// Machado, Oliveira & Fernandes (2009), deuteranopia at severity 1.0, applied to linear RGB. The
// MIKE_LIST_20260930 check found Warm's focus ring passing 3:1 with normal vision (3.09) and failing
// it once simulated (2.88), so a floor that only checks normal vision misses exactly the people
// that check was for. Each row sums to 1, so greys (and white and black) are left alone.
const DEUTAN = [
  [0.367322, 0.860646, -0.227968],
  [0.280085, 0.672501, 0.047413],
  [-0.011820, 0.042940, 0.968881],
];

/** #rgb / #rrggbb (/ #rrggbbaa, alpha ignored, as before) -> [r, g, b] in 0..1, or null for
 *  anything else (a keyword, rgba(), a typo). */
function parseHex(hex) {
  let h = String(hex || '').trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}

/**
 * Relative luminance, WCAG's definition. Accepts #rgb and #rrggbb.
 * `{ deutan: true }`: as somebody with deuteranopia sees it (the simulation above).
 */
export function luminance(hex, { deutan = false } = {}) {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  const f = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  let [r, g, b] = rgb.map(f);
  if (deutan) {
    [r, g, b] = DEUTAN.map(([x, y, z]) => Math.min(1, Math.max(0, x * r + y * g + z * b)));
  }
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast ratio between two colours, 1..21. `opts` as luminance's. */
export function contrast(a, b, opts) {
  const [hi, lo] = [luminance(a, opts), luminance(b, opts)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// *** THE AA FLOORS, as numbers the suite reads rather than retypes. *** WCAG 2.x AA: 4.5:1 for
// body text (1.4.3), 3:1 for a focus indicator or any other non-text signal (1.4.11). Floors, not
// targets: a theme is free to go higher, and nothing here caps it.
export const TEXT_MIN = 4.5;
export const FOCUS_MIN = 3;

// The surfaces a ring or a muted line can sit on. The worst of the three is what counts.
const SURFACE_VARS = ['--bg', '--surface', '--surface-alt'];

// Right and wrong marks and the rhythm game's floor tiles (sheet_colours.js): a theme's own, else worked out from its colors. Here and
// not beside the bricks above because the working out measures with `contrast`, which reads the table over it.
for (const [id, t] of Object.entries(THEMES)) Object.assign(t.vars, sheetVars(id, t.vars, contrast));

/**
 * The WORST contrast `fg` makes against a theme's surfaces, with normal vision AND simulated
 * deuteranopia. `vars` is a theme's map (or any object with some of `--bg`/`--surface`/
 * `--surface-alt`; a missing one is skipped). Infinity when there is nothing to measure against.
 */
export function worstContrast(fg, vars) {
  let worst = Infinity;
  for (const k of SURFACE_VARS) {
    const bg = vars?.[k];
    if (!parseHex(bg)) continue;
    worst = Math.min(worst, contrast(fg, bg), contrast(fg, bg, { deutan: true }));
  }
  return worst;
}

const toHex = (rgb) => `#${rgb.map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('')}`;

/**
 * *** THE FOCUS RING IS DERIVED FROM THE THEME, LIKE THE TEXT ON AN ACCENT. ***
 *
 * MIKE_LIST_20260930: the rings drawn in `--accent` measured 2.83:1 in default (on its own --bg)
 * and 2.88:1 in warm once deuteranopia was simulated, against AA's 3:1 for a focus indicator.
 *
 * The accents themselves are NOT moved: they are also the buttons, the ON tabs and the dots, and
 * which green this product wears is Design's (the reasoning at `onColor` below). So the ring gets
 * its own role, `--focus`: the theme's own `--focus` if it names one, else its `--accent`, kept
 * EXACTLY as it is when it already clears 3:1 on every surface (both visions) - which is ten of the
 * twelve themes today - and otherwise stepped toward the theme's own `--text` until it does. Default
 * moves #839958 -> #7c9355, warm #c07a3e -> #bb773c: the same hue, a shade deeper.
 *
 * Toward `--text` because that is the one colour every theme already guarantees reads on its own
 * surfaces, so the walk always lands, in light themes and dark ones alike. A value that is not a
 * hex colour (a keyword like Highlight) is passed through untouched: it cannot be measured, and
 * guessing at it would be worse.
 */
export function focusColor(vars) {
  const start = vars?.['--focus'] || vars?.['--accent'];
  const from = parseHex(start);
  const to = parseHex(vars?.['--text']);
  if (!from || !to) return start;
  if (worstContrast(start, vars) >= FOCUS_MIN) return start;
  for (let i = 1; i <= 50; i++) {
    const t = i / 50;
    const c = toHex(from.map((x, k) => x + (to[k] - x) * t));
    if (worstContrast(c, vars) >= FOCUS_MIN) return c;
  }
  return vars['--text'];
}

/**
 * *** THE SWITCH-SCAN RING: THE THEME'S GOLD WHERE IT READS, ITS FOCUS RING WHERE IT DOES NOT. ***
 *
 * Five modules (nimrod guide, devices, profile, what's new, library) and the button face (`.nbtn`)
 * drew the ring that says "the next press acts on THIS" in `--highlight`, a pale gold. On a dark
 * theme it reads beautifully. On a light one it measured about 1.2:1 against the page, against AA's
 * 3:1 for a focus indicator - the scan ring, of all the signals on the screen, was the one somebody
 * driving it with a switch could not see.
 *
 * `--highlight` itself does NOT move: it is also the pressed transport button's fill, the word games'
 * stars and the rhythm floor, all of which want the gold. The ring gets its own role, `--scan-ring`:
 * the theme's own `--scan-ring` if it names one, else its `--highlight`, kept EXACTLY when it clears
 * 3:1 on every surface (both visions, as `focusColor`) - and otherwise the theme's `--focus`.
 *
 * WHY `--focus` AND NOT THE GOLD DARKENED UNTIL IT PASSES. Walking #ffd36e toward a light theme's dark
 * `--text` does reach 3:1, but only about half way, and the colour there is a khaki-olive that is no
 * longer gold and was never in anybody's palette - the look is lost either way, so it may as well be
 * lost to a colour a designer chose. `--focus` is that colour: the theme's accent, already proven at
 * 3:1, and already the ring on every other focusable thing in that theme, so the scan and the keyboard
 * draw the same ring. The cost, named: on a light theme the scan ring and the kiosk's focused-panel
 * ring are the same colour. They sit at different scales (a panel vs a button inside it), and the scan
 * ring is the inner one. A value that is not a hex colour is passed through untouched, as focusColor.
 */
export function scanRingColor(vars) {
  const own = vars?.['--scan-ring'] || vars?.['--highlight'];
  if (own && !parseHex(own)) return own;
  if (own && worstContrast(own, vars) >= FOCUS_MIN) return own;
  return focusColor(vars);
}

/**
 * WHAT A SEE-THROUGH PANEL, CORNER NOTICE OR POP-UP SITS ON, SO THE THEME'S OWN WORDS READ ON IT WHATEVER IS BEHIND (2026-12-26). PURE.
 * It was `--board-veil`, which goes with the talk board's own words, not the theme's. Six themes have dark words and a dark
 * veil, so on the default theme "Come here" was dark green on dark gray, about 2 to 1.
 *   The tint is that veil where the theme's words read on it, else the theme's `--surface`, where its quieter words
 *   (`--text-soft`) are held to 4.5 to 1 too. A theme that keeps its own veil is not made more solid for the quieter ones: it was
 *   drawn for its scene, they read there, and it looks as it did.
 *   How solid: as the veil was, then more, until the words are at 4.5 to 1 with white behind it and with black behind it.
 * AGAINST making some more solid than Design drew them: Design set the veil against each theme's own scene, for the board. A
 * notice can sit over anybody's photo, and it is the one thing on the screen that has to be read.
 */
const VEIL_USUAL = 0.72;             // the veil's own strength in the default theme, for one that has none
export function noticeVeil(theme) {
  const v = theme?.vars || {}, words = v['--text'] || '#000000';
  const hex = (rgb) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
  const own = (/^rgba?\(([^)]+)\)$/.exec(String(v['--board-veil'] || '').trim())?.[1] || '').split(',').map(Number);
  const mine = own.length >= 3 && own.every(Number.isFinite) && contrast(words, hex(own.slice(0, 3))) >= TEXT_MIN;
  // parseHex gives shares of 1; a tint is written in 0 to 255.
  const tint = mine ? own.slice(0, 3) : (parseHex(v['--surface']) || parseHex(onColor(words))).map((c) => Math.round(c * 255));
  const held = mine || !parseHex(v['--text-soft']) ? [words] : [words, v['--text-soft']];
  const reads = (a) => [0, 255].every((behind) => held.every((w) => contrast(w, hex(tint.map((c) => c * a + behind * (1 - a)))) >= TEXT_MIN));
  let pct = Math.round((own.length === 4 && Number.isFinite(own[3]) ? own[3] : VEIL_USUAL) * 100);
  while (pct < 100 && !reads(pct / 100)) pct += 1;
  return `rgba(${tint.join(',')},${pct / 100})`;
}

/**
 * *** THE HALO BEHIND WORDS ON A CLEAR PANEL, DERIVED FROM THE THEME'S OWN WORDS (2026-10-07). ***
 *
 * A clear panel has no surface of its own, so kiosk.css puts a halo behind its words. It drew `--board-halo`, which
 * Design tuned for the board over each MOVING scene - and which BASE gives every still theme as a DARK halo, made for
 * the board's light words. On Nimrod (light) that put a dark smudge round dark green words. Clear panels were rare
 * enough nobody saw it; as the default (Mike: "The default should be transparent background on panels") everybody
 * would. So: a theme with a scene keeps its tuned `--board-halo`, exactly; a still theme gets a halo the opposite of
 * its words - light round dark words, dark round light ones - using the two halos Design already wrote (the light
 * one is the light live themes' own). Measured from `--text`, so a new theme gets the right one with no bookkeeping.
 */
const HALO_LIGHT = '0 1px 2px rgba(255,255,255,.95), 0 0 7px rgba(255,255,255,.85)';
const HALO_DARK = '0 1px 2px rgba(0,0,0,.85), 0 0 6px rgba(0,0,0,.6)';
export function panelHalo(theme) {
  const v = theme?.vars || {};
  if (theme?.scene && v['--board-halo']) return v['--board-halo'];
  return onColor(v['--text'] || '#000000') === ON_LIGHT ? HALO_LIGHT : HALO_DARK;
}

/** Whichever of light or dark text reads better on `bg`. Pure, so the suite can check it. */
export function onColor(bg) {
  return contrast(ON_LIGHT, bg) >= contrast(ON_DARK, bg) ? ON_LIGHT : ON_DARK;
}

// The accents that carry text. Each gets an `--on-*` companion computed from it.
export const ACCENT_VARS = ['--accent', '--link', '--accent-warm-deep'];

// `flashLimit` (a number or a getter, flash_limit.js): the host's flash limit for the live scene's own
// flicker. A kiosk passes its `flashLimitNow`. OMITTED, it is not sent at all: a scene mounted fresh
// gets flash_limit.js's default (no limit, since 8a89e31), and a scene already running KEEPS the limit its host
// gave it - so a settings panel re-applying the theme on the same page cannot loosen a stricter one.
// (2026-10-05) A follow choice ("With the seasons") paints today's theme for it (`paintedTheme`), and the
// id RETURNED is that painted theme's, so every caller's `THEMES[applyTheme(...)]` is still a real theme.
// `now`/`lat`/`holidays` pass through to paintedTheme, for a suite.
let pageThemeId = null;
/** Sent on the document after a theme is painted, for a drawing that is made for the theme and cannot take it from CSS. */
export const THEME_PAINTED_EVENT = 'nimrod-theme-painted';
const paintedOn = new WeakMap();          // each element a theme was painted on -> that theme
/** The theme `el` is showing: the nearest one painted on it or around it (a panel may wear its own), or null. */
export function themeOn(el) { for (let n = el; n; n = n.parentElement) { const t = paintedOn.get(n); if (t) return t; } return null; }
/** The choice the page's own <html> is wearing now (what it was asked for, e.g. "device"), or null before the first. */
export const pageTheme = () => pageThemeId;
export function applyTheme(rootEl, id, opts = {}) {
  const { flashLimit, motion, now, lat, holidays, device, sceneSettings } = opts || {};
  const theme = paintedTheme(id, { now, lat, holidays, device });
  const resolved = theme.id;
  // (row 2.164, 2026-10-31) THE PAGE'S OWN <html>, WHILE THE PAGE IS STILL FINDING OUT ITS THEME: asked for, not
  // painted (see `holdPageTheme` below). The id returned is the one that WILL be painted, so callers are unchanged.
  if (holdTakes(rootEl, id, opts)) return resolved;
  if (typeof document !== 'undefined' && rootEl === document.documentElement) pageThemeId = id;
  const vars = theme.vars;
  // Every property written, kept so the page's <html> can be painted with exactly this before its scripts load
  // next time (`savePageLook`, theme_boot.js). Only the page's own <html> is saved; a panel's box is not a page.
  const props = {};
  const set = (k, v) => { rootEl.style.setProperty(k, v); props[k] = v; };
  for (const [k, v] of Object.entries(vars)) set(k, v);
  set('--font', userFontStack(vars['--font']));
  rememberThemeFont(rootEl, vars['--font']);
  // Derived AFTER the theme's own values, and from them, so a theme that overrides an accent
  // gets matching text with no extra bookkeeping.
  for (const accent of ACCENT_VARS) {
    const value = vars[accent];
    if (value) set(`--on${accent.slice(1)}`, onColor(value));
  }
  // The focus ring, derived the same way (see focusColor). Set on EVERY apply, so switching themes
  // always overwrites it - the "every theme defines every key" guarantee, kept by computing it.
  set('--focus', focusColor(vars));
  // The switch-scan ring (see scanRingColor), the same way and for the same reason.
  set('--scan-ring', scanRingColor(vars));
  // The halo behind words on a FULLY CLEAR panel (kiosk.css `panelSurface: clear`, the default since 2026-10-07).
  set('--panel-halo', panelHalo(theme));
  // Words straight over a scene or a photo, no panel behind them (words_over.js; the classes are in modules.css).
  for (const [k, v] of Object.entries(wordVars(theme))) set(k, v);
  // The theme's type voice, for a few big words that wear it (type_voice.js). A font somebody chose on this device still comes first.
  const voice = voiceVars(theme.id, vars['--font'], SYSTEM_FONT);
  for (const [k, v] of Object.entries(voice.vars)) set(k, v);
  set('--words-face', userFontStack(voice.face));
  for (const [k, v] of Object.entries(headVars(theme.id, vars['--font'], SYSTEM_FONT, chosenUserFont()))) set(k, v);
  // What a see-through panel sits on (kiosk.css), and a notice where panels are see-through or clear (live_notices.css).
  set('--notice-veil', noticeVeil(theme));
  // *** `color-scheme`, NOT JUST OUR OWN CSS VARS. *** This is the one thing a theme controls
  // that our own stylesheet cannot override: the browser's OWN chrome for native form controls
  // (`<input type="time">`'s spinner and clock icon, scrollbars, and everything else this
  // codebase does not draw itself). Without it, every one of those renders in the browser's
  // light-mode default regardless of which theme is active -- which on Dusk looked exactly like
  // a broken control sitting inside a dark box, because that is what it was.
  set('color-scheme', theme.dark ? 'dark' : 'light');
  savePageLook(rootEl, resolved, props);
  // A live theme's animated world, behind whatever `rootEl` is -- <html> for the whole page, or
  // any element carrying `data-scene-host` for a single panel wearing its own theme. Safe on
  // every other call site: `syncScene` itself checks for that marker and no-ops otherwise.
  // (2026-11-02) `motion` ('gentle' | 'calm' | 'still'): a host that knows the screen's own "keep movement low" (the
  // kiosk: the screen's or the person's setting) passes it, so a moving theme somebody picked stands still for them.
  // Omitted, the scene follows only the device's reduce-motion, as before. (2026-11-03) `sceneSettings`: a scene's own
  // choices, keyed by scene id (the kiosk's "The village looks"); omitted, each scene draws its defaults.
  syncScene(rootEl, theme, { ...(flashLimit !== undefined ? { flashLimit } : {}), ...(motion ? { motion } : {}),
    ...(sceneSettings !== undefined ? { sceneSettings } : {}) });
  paintedOn.set(rootEl, theme);
  try { if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(THEME_PAINTED_EVENT)); } catch { /* nobody listening */ }
  return resolved;
}

// ---------------------------------------------------------------------------------------------
// *** ONE THEME A PAGE LOAD (row 2.164, 2026-10-31). *** Mike: "The site always loads through all of your previous
// themes before landing on the current one when loading a page." theme_boot.js's header has the measurement. Two
// halves, and this is the second:
//
//   1. THE LAST LOOK, FIRST (theme_boot.js + `savePageLook`). Every paint of a page's own <html> is saved on this
//      device under the page's `data-theme-page` name; the next load paints it before the body is drawn.
//   2. NOTHING NEW UNTIL THE PAGE KNOWS (`holdPageTheme`). A page whose theme is decided by several answers arriving
//      one after another (this browser's choice, the screen's row, the person's, the showing dashboard's) holds its
//      <html> while they arrive: each `applyTheme(document.documentElement, ...)` in that time is RECORDED, not
//      painted, and when the page says it knows (`release()`), the last one asked for is painted, once.
//
// WHY A HOLD, AND NOT EACH PAGE WORKING OUT ITS FINAL THEME BEFORE IT CALLS `applyTheme` ONCE (argued):
//   FOR working it out first: no call is made that is not the answer. AGAINST, and it decides it: on Home the last
//   word is the showing dashboard's own theme, which only the kiosk embedded in the page knows (kiosk.js `shownTheme`,
//   the levels chain) -- working it out in the page is a second copy of that chain, and two places deciding the same
//   thing drift. The hold keeps every decision where it is and makes only the PAINT happen once. Every intermediate
//   theme is still never painted: not hidden behind something, not faded, not drawn at all.
//
// WHAT SHOWS WHILE A PAGE HOLDS, argued (the choice the row asked for):
//   KEEP THE CACHED LOOK until the answers are in -- FOR: on a device somebody uses, the theme rarely changes between
//   loads, so the look saved last time IS the answer nearly every time, and the page then changes NOTHING from its
//   first frame to its last. AGAINST: when the theme was changed elsewhere (on a phone, by a caregiver), the screen
//   shows the old look until the answers are in, and then changes once.
//   A NEUTRAL PAGE until the answers are in -- FOR: never shows a theme that is not this person's, even for a moment.
//   AGAINST, and it decides it: neutral-then-theme is a change on EVERY load, the very thing being fixed, and on a
//   dark theme it is a light page going dark each time.
//   So: the cached look. With NO cached look (the first load of any page on this device), the FIRST theme asked for is
//   painted at once -- a page is never left unthemed while it waits -- and the answer replaces it once if it differs.
//
// WHAT IF NOBODY ANSWERS (CLAUDE.md's question for any gate): the hold never blocks anything -- the page is drawn and
// usable under the look it has. A release that never comes (a page that throws mid-boot, a server that never answers)
// is ended by the hold's own wait (`PAGE_THEME_WAIT_MS`), which paints whatever was last asked for.
// ---------------------------------------------------------------------------------------------
/** Where a page's last look is kept (theme_boot.js reads the same prefix: dev/theme_boot_test.html checks it). */
export const PAINT_KEY = 'nimrod:paint:';
/**
 * How long a page holds its theme at most before painting what it has (Rule 1: a hard-coded number, argued).
 * 10 s, the same wait the screen gives "whose screen is this" (person_known.js PERSON_WAIT_MS), and for the same
 * reason: the answer it waits on arrives in well under a second on a working connection (measured 0.2-0.4 s on this
 * machine), so the wait only matters when something is broken, and then a theme arriving late is the least of it.
 * Not a setting: it runs before any settings row can be read. Under it the page is drawn and usable; nothing waits.
 */
export const PAGE_THEME_WAIT_MS = 10000;
const pageRoot = () => (typeof document !== 'undefined' ? document.documentElement : null);

/** Did theme_boot.js paint a saved look on this page's <html> ("page" / "site"), or nothing (null)? */
export function pageLookPainted(root = pageRoot()) {
  try { return root?.getAttribute?.('data-theme-boot') || null; } catch { return null; }
}

function savePageLook(rootEl, id, props, storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  if (!rootEl || rootEl !== pageRoot()) return;
  const page = rootEl.getAttribute?.('data-theme-page');
  if (!page || !storage) return;
  try {
    const rec = JSON.stringify({ v: 1, id, props });
    storage.setItem(PAINT_KEY + page, rec);
    storage.setItem(PAINT_KEY + '*', rec);
  } catch { /* private mode / quota: the next load paints the stylesheet's defaults first, as before */ }
}

const HOLD = { open: 0, want: null, timer: null, painted: false };
// Called by applyTheme: true when this apply is recorded instead of painted.
function holdTakes(rootEl, id, opts) {
  if (!HOLD.open || !rootEl || rootEl !== pageRoot()) return false;
  // Nothing on the page yet (no saved look): the first theme asked for is painted now, so it is never unthemed.
  if (!HOLD.painted && !pageLookPainted(rootEl)) { HOLD.painted = true; return false; }
  HOLD.want = [id, opts];  return true;
}
function endHold() {
  clearTimeout(HOLD.timer);
  HOLD.open = 0; HOLD.timer = null; HOLD.painted = false;
  const want = HOLD.want;
  HOLD.want = null;
  const root = pageRoot();
  if (want && root) applyTheme(root, want[0], want[1]);
}

/**
 * Hold this page's <html> theme while the page finds out what it is (see the block above). Returns `release()`;
 * holds nest, and the theme is painted when the LAST one is released (or after `waitMs`, whichever comes first).
 * Releasing twice is harmless.
 */
export function holdPageTheme({ waitMs = PAGE_THEME_WAIT_MS } = {}) {
  if (!pageRoot()) return () => {};
  HOLD.open++;
  clearTimeout(HOLD.timer);
  HOLD.timer = setTimeout(endHold, Math.max(0, Number(waitMs) || 0));
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (HOLD.open > 0) HOLD.open--;
    if (!HOLD.open) endHold();
  };
}

// ---------------------------------------------------------------------------------------------
// THE DEVICE'S OWN FONT, CHANGED WHILE THE PAGE IS UP (2026-10-02, user_folders_page.js). `--font` is
// the theme's font with this device's chosen user font in front (`userFontStack`, set above). Choosing
// a different one must not wait for the next theme change or a reload, so every element a theme was
// applied to is remembered (weakly: a panel that goes away is not kept alive) with the theme's OWN
// font, and `refreshUserFont` re-sets its `--font` from that. `themeFont` is the theme's own font,
// without the user's in front: what the "the theme's own" option previews.
// ---------------------------------------------------------------------------------------------
const THEMED = [];   // [{ ref: WeakRef(rootEl), base }]
const deref = (e) => { try { return e.ref.deref(); } catch { return undefined; } };
function rememberThemeFont(rootEl, base) {
  if (typeof WeakRef !== 'function' || !rootEl) return;
  for (let i = THEMED.length - 1; i >= 0; i--) {
    const el = deref(THEMED[i]);
    if (!el || el === rootEl) THEMED.splice(i, 1);
  }
  THEMED.push({ ref: new WeakRef(rootEl), base: String(base || '') });
}

/** The theme's own font for `rootEl` (default: <html>, else the last element a theme was applied to), or ''. */
export function themeFont(rootEl = null) {
  const live = THEMED.filter((e) => deref(e));
  const hit = rootEl ? live.find((e) => deref(e) === rootEl)
    : (live.find((e) => typeof document !== 'undefined' && deref(e) === document.documentElement) || live[live.length - 1]);
  return hit ? hit.base : '';
}

/**
 * Re-set `--font` on every element a theme is applied to, from this device's choice now. Returns how
 * many. Tells the page (USER_FONTS_EVENT) so words fitted to a box refit in the new face.
 */
export function refreshUserFont({ storage } = {}) {
  let n = 0;
  for (let i = THEMED.length - 1; i >= 0; i--) {
    const el = deref(THEMED[i]);
    if (!el || !el.isConnected) { if (!el) THEMED.splice(i, 1); continue; }
    el.style.setProperty('--font', userFontStack(THEMED[i].base, storage));
    const worn = paintedOn.get(el);
    if (worn) {
      el.style.setProperty('--words-face', userFontStack(voiceVars(worn.id, worn.vars['--font'], SYSTEM_FONT).face, storage));
      for (const [k, v] of Object.entries(headVars(worn.id, worn.vars['--font'], SYSTEM_FONT, chosenUserFont(storage)))) el.style.setProperty(k, v);
    }
    n++;
  }
  try { if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(USER_FONTS_EVENT)); } catch { /* nobody listening */ }
  return n;
}

// [{id,label}] for building a picker. The follow choices ("With the seasons") come LAST, after every real
// theme, marked `follows: true` - last so a list's first entry is still a real theme, and marked so a
// picker that draws a theme's colours can ask `paintedTheme` for today's instead of THEMES.
// (2026-10-06, Mike: "You should also be able to choose any of the seasonal ones at any time.") EVERY theme is
// listed, the holiday ones included - they used to come only by date, through "With the seasons" (commit 71a3fa1,
// guess 4), which kept a stepped list short. The list is no longer stepped by default (a long choice opens the
// theme gallery, choice_picker.js, with a "Holidays" filter), so its length costs nobody a press; somebody who
// wants Christmas all December, or the Halloween look all October, now just picks it. "With the seasons" stays,
// last, as the choice that follows the date. A holiday theme picked by hand is that theme every day: it does not
// switch itself off when the holiday ends (that is what "With the seasons" is for).
// (2026-12-27) The automatic choice (theme_default.js, `device`) is NOT in it: it is a rule about the device, not a look, and has
// a row of its own (kiosk.js THEME_AUTO_KEY). It is still a value a row may hold, so a field that shows one takes
// `themeOptions()`, which can name it without offering it, and a plain <select> takes `themesWith(what is chosen)`.
export function listThemes() {
  return [
    ...Object.entries(THEMES).map(([id, t]) => ({ id, label: t.label })),
    ...Object.entries(FOLLOW_THEMES).map(([id, t]) => ({ id, label: t.label, follows: true })),
  ];
}
const AUTOMATIC = Object.freeze({ id: DEVICE_THEME, label: DEVICE_THEME_LABEL, follows: true });
/** The themes as a field's options, and the automatic choice as one that is named when it is in force and never offered. */
export const themeOptions = () => [...listThemes().map((t) => ({ value: t.id, label: t.label })),
  { value: AUTOMATIC.id, label: AUTOMATIC.label, offList: true }];
/** The themes, and the automatic choice only while it is what is chosen (a <select> has to hold what it shows). */
export const themesWith = (current) => (isDeviceTheme(current) ? [...listThemes(), AUTOMATIC] : listThemes());

// --- anonymous theme choice -------------------------------------------------------
// "Themes are per-PROFILE" (DECISIONS.md) still holds for anyone signed in -- see
// profile.js's resolveTheme, which is the real, cross-device, per-person store. This is
// the ONE case that has no profile to hold it: a visitor with no account at all, on
// landing.html / wallpapers.html / index.html. Mike, 2026-09-21: "Pre-sign-in pages...
// it would be nice if they could change themes without signing in." Per-browser,
// localStorage, same injectable-storage/try-catch shape as people.js's readLastPerson
// and talk.js's own settings store (a page with no sign-in has nowhere else to put it).
const LOCAL_KEY = 'nimrod:theme';

export function getStoredTheme(storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { return storage?.getItem(LOCAL_KEY) || null; } catch { return null; }
}

export function setStoredTheme(id, storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { storage?.setItem(LOCAL_KEY, resolveThemeId(id)); } catch { /* private mode / quota */ }
}

// A minimal, reusable picker for any page that has nobody signed in to hold a theme on a
// profile -- one <select>, wired to apply + persist immediately. Deliberately plain: the
// real, permanent home for changing a theme is the Settings module (once it exists as a
// placeable module/tab, per Mike 2026-09-21), which signed-in pages should link to rather
// than growing a second bespoke control. This one is for the pages that have no such
// module to place it in.
export function mountThemePicker(selectEl, { onChange = null } = {}) {
  if (!selectEl) return;
  const current = resolveThemeId(getStoredTheme());
  selectEl.innerHTML = '';
  for (const { id, label } of themesWith(current)) {
    const opt = document.createElement('option');
    opt.value = id; opt.textContent = label;
    if (id === current) opt.selected = true;
    selectEl.append(opt);
  }
  selectEl.addEventListener('change', () => {
    const id = resolveThemeId(selectEl.value);
    setStoredTheme(id);
    applyTheme(document.documentElement, id);
    onChange?.(id);
  });
}

// CHANGING THE SITE'S WORDS (row 2.123): `?wording=1` on any page that loads this file opens the one editor over the
// page with its words shown (row 2.145 step 4, 2026-10-31: page_editor.js -- it replaced the wording bar, which did the
// same job its own way), and it stays open in that browser, page to page, until Done, Escape, `?wording=0` or twenty
// minutes with nobody using it. Loaded only then: a page nobody asked it of never fetches the editor.
// (row 2.145 step 3, 2026-10-31) EXCEPT ON A PAGE THAT SAYS IT IS A DASHBOARD (`<meta name="nimrod-wording"
// content="editor">`, kiosk.html): there `?wording=1` opens the one editor over the dashboard (kiosk.js), and nothing is
// started here -- not by the address, and NOT BY A STORED "on". That stored "on" was a bug on a bedside screen: the kiosk
// reloads itself (a new version, the recovery ladder), and every reload brought the wording bar back over it, taking
// presses on words for up to twenty minutes with nobody there who had asked for it.
/** Whether this page load opens the page editor (page_editor.js). PURE (row 2.145 steps 3 and 4).
 *   search      the page's location.search (`?wording=0` too: page_editor.js forgets a kept "on" then, opening nothing)
 *   stored      what is kept as "it is on" in this browser ('1': on)
 *   editorPage  the page says it is a dashboard (the meta above): the kiosk's own editor, never this */
export function pageEditorWanted({ search = '', stored = null, editorPage = false } = {}) {
  if (editorPage) return false;
  return /[?&]wording(=|&|$)/.test(String(search || '')) || stored === '1';
}
if (typeof window !== 'undefined' && window.location && typeof document !== 'undefined') {
  let stored = null;
  try { stored = window.localStorage?.getItem('nimrod.wording.on') ?? null; } catch { stored = null; }
  const editorPage = document.querySelector?.('meta[name="nimrod-wording"]')?.getAttribute('content') === 'editor';
  if (pageEditorWanted({ search: window.location.search || '', stored, editorPage })) {
    const go = () => import('./page_editor.js').then((m) => m.pageEditorFromPage(window)).catch((err) => console.error('theme: the page editor', err));
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true }); else go();
  }
}