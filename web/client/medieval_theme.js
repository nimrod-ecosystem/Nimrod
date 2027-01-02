/* medievalTheme.js: the village as the Medieval theme's live backdrop (Mike, 2026-11-01, answer 2).
 *
 * The Medieval theme had no live scene; its town window looked out on Fall. This gives it one: a
 * village recipe from villageKit.js, drawn by sceneSvg. It's a GROUND_THEMES-shaped entry, so the
 * board, the site palette and the theme schedule read it like any other theme.
 *
 *   MEDIEVAL_THEME                          → { label, scene, tokens, halo, base, site, … }
 *   MEDIEVAL_DEFAULTS                       → the settings and what each one starts at
 *   lightAt(date, hours)                    → 'day' | 'evening' | 'night'
 *   medievalBackdropSvg(settings, { castSvg, assetBase, date }) → '<svg …>'
 *
 * Everything here is a setting with a starting value, never a fixed rule. */
import { fitStageSvg, STAGE_FIT_DEFAULTS } from './stage_fit.js';
import { sceneSvg, VILLAGE_SCENES, PIECES } from './village_kit.js';
import { scenePersonArt } from './scene_people_art.js';

/* What each setting starts at. A person or a dashboard can change any of them. */
export const MEDIEVAL_DEFAULTS = {
  /* which village recipe is the backdrop: any VILLAGE_SCENES key, or a person's own recipe */
  recipe: 'village',
  /* 'crafted' (paper and felt) or 'toon'. Crafted is the village's own default; on the Pi 400,
     render it once to a bitmap (villageKit LOOKS has the cost of each) */
  look: 'crafted',
  /* 'auto' follows the real clock, the same hours RoomScene uses; or pin 'day', 'evening', 'night' */
  time: 'auto',
  hours: { day: 7, evening: 17, night: 20 },
  /* the cardboard diorama frame around the stage. On by default because it is part of the crafted
     look; turn it off where the backdrop runs to the screen edge */
  frame: true,
  /* the cast who live in the village. Off leaves an empty village behind the board */
  cast: true,
  /* a screen that is not 16:9 (stageFit.js): crop or letterbox past the bleed; the bleed itself is
     the frame's card when the frame is on, or the village's mirrored edges when it is off */
  ...STAGE_FIT_DEFAULTS,
  frameCard: '#d9c6a2', // the crafted look's card colour, the same as villageKit's BASE.crafted.card
  /* the ground colour below the stage on a tall screen with the frame off (null: the look's dark grass) */
  bleedBottom: null,
};

export function lightAt(date = new Date(), hours = MEDIEVAL_DEFAULTS.hours) {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= hours.day && h < hours.evening) return 'day';
  if (h >= hours.evening && h < hours.night) return 'evening';
  return 'night';
}

/* Design's proposal, measured by Design (not by Code yet). The board keeps a dark surface so the
   symbol word colours hold. The veil is derived from the brightest thing that crosses the card
   band, the clouds and cottage plaster (#fbf7ee): at .8 the lowest pair, the hot word, is 5.09:1. */
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
export const MEDIEVAL_THEME = {
  label: 'Medieval', group: 'style',
  scene: { kit: 'village' },
  ground: 'linear-gradient(180deg,#a8d4ec,#e6f2f0)',
  tokens: {
    '--ab-bg': '#1f1912', '--ab-card': '#2a2219', '--ab-ink': '#f4ecd8', '--ab-line': '#c9a46a', '--ab-lit': '#e8b84a',
    '--ab-sym-yes': '#bfe0c4', '--ab-sym-no': '#e8c0c4', '--ab-sym-need': '#e8d6a0',
    '--ab-sym-hot': '#e8b394', '--ab-sym-cold': '#bfe0ee', '--ab-sym-love': '#e4b8cc',
    '--ab-veil': hexA('#1f1912', 0.8),
  },
  halo: 'dark',
  /* the dark-board tint set whose word colours match the --ab-sym-* above */
  base: 'winter',
  /* whole-site palette, in the role names. Text 13.8:1 on bg; link 5.85:1 and accent 5.11:1 on bg;
     white on accent 6.02:1 and on link 6.89:1 */
  site: {
    dark: false, bg: '#f4ecd8', surface: '#fffaf0', 'surface-alt': '#efe3c8', text: '#2a1e12', 'text-soft': '#4a3a28',
    border: '#dccaa4', accent: '#b03a2e', 'on-accent': '#ffffff', link: '#2f5a9a', 'on-link': '#ffffff',
  },
};

/* PEOPLE A PANEL SENDS (scene_people.js), such as the weather's days. Mike, 2027-01-02: "have the weather people be like shop owners, like having
   carts out front in little tents or whatever, and just have the weather above them ... or they could all be working on a farm". Each stands by
   something of the village's own, along the front, left to right, and their sky is over them. The village's own people are at home meanwhile, so
   the front is not crowded. They keep the clothes they came in: those are what the weather has to say. */
const TRADES = [[['marketStall', 0, -8, 0.95]], [['cart', 74, 0, 0.8]], [['tent', 0, -10, 1.05]], [['haystack', 76, -2, 0.8]], [['sacks', 70, 4, 0.62]]];
const FRONT = 866, TALL = 0.74, LEFT = 190, RIGHT = 1410;     // the foot of the picture is 900 and its frame 28 wide; five across leaves each about 300
export function peoplePieces(people) {
  const list = (people?.list || []).slice(0, TRADES.length), n = list.length, gap = Math.min(400, (RIGHT - LEFT) / Math.max(1, n - 1));
  return list.flatMap((p, i) => {
    const x = 800 + (i - (n - 1) / 2) * gap, { over, label, ...body } = p;
    return [...TRADES[i].map(([piece, dx, dy, scale]) => ({ piece, x: x + dx, y: FRONT + dy, scale, ground: FRONT - 2 })),
      { art: scenePersonArt(body, { label: false }), top: scenePersonArt({ over, label }, { body: false }), x, y: FRONT, scale: TALL, ground: FRONT }];
  });
}

export function medievalBackdropSvg(settings = {}, { people = null, castSvg, assetBase, date = new Date(), aspect, detail, covered = false } = {}) {
  const s = { ...MEDIEVAL_DEFAULTS, ...settings };
  const base = typeof s.recipe === 'string' ? (VILLAGE_SCENES[s.recipe] || VILLAGE_SCENES.village).recipe : s.recipe;
  const time = s.time === 'auto' ? lightAt(date, s.hours) : s.time;
  /* with guests, what stands at the very front (trees, a fence, the signpost) makes way for them; the ground and the sky stay */
  const guests = peoplePieces(people), front = (x) => guests.length && x.y > FRONT - 20 && !PIECES[x.piece]?.ground && !PIECES[x.piece]?.sky;
  const pieces = [...(s.cast && !guests.length ? base.pieces : base.pieces.filter((x) => !x.cast && !front(x))), ...guests].filter((x) => !covered || x.piece !== 'sun');
  const svg = sceneSvg({ ...base, pieces, look: s.look, time, covered, frame: s.frame, label: 'Medieval village' }, { castSvg, assetBase });
  /* A screen that is not 16:9 (Mike, 2026-11-02): with the diorama frame on, the frame's card fills the
     extra space, like a box around a diorama; with it off, the village's edges are mirrored outward. */
  const framed = s.look === 'crafted' && s.frame !== false;
  return fitStageSvg(svg, { aspect, fit: s.fit, bleed: s.bleed, bleedArt: framed ? 'none' : s.bleedArt, barColour: framed ? s.frameCard : s.barColour, bleedBottom: s.bleedBottom ?? (s.look === 'toon' ? '#58b244' : '#7fa35a'), detail });
}
