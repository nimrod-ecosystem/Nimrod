// theme_coverage.js - WHAT IS MEANT TO HAVE A VERSION FOR EVERY THEME, WHICH THEMES HAVE IT, AND WHOSE THE REST ARE.
//
// Mike, 2026-12-26: "make sure that everything is being done for every theme when it's something that should be made for each
// theme ... maybe that could get sent back to be redone by the one who did it."
//
// Found first: Design's checklist (../theme_surfaces.js) and its suite (theme_surfaces_test.html) already held ten required
// lines to every theme, with the gaps named in the suite. Nobody saw those gaps unless they opened it, no gap had an owner,
// and art that came later (themed board pictures, Do not disturb pictures, song stages, cat outfits) was on no list. So the
// suite's checks live here now, the later art is added below them, and theme_missing_test.html says it all at each publish.
//
// *** WHAT COUNTS AS MISSING. *** A line Design calls required, or one Mike asked for in every theme, that a theme does not
// answer. "Borrows" is a theme using another's by a rule somebody wrote down (a holiday shows its season's picture): it is
// listed after, because it is allowed, and because whoever makes the art may still want to know.
//
// ADDING SOMETHING THAT CHANGES WITH THE THEME: a row in ../theme_surfaces.js if it is Design's required kind, else in LATER.
import { siteThemes, allSurfaces } from '../theme_surfaces.js';
import { OUTFITS, COURT_PICK } from '../character_kit.js';
import { THEMES, applyTheme, panelHalo, onColor, worstContrast } from '../theme.js';
import { BOARD_BASE } from '../live_themes.js';
import { BRICK_COLOURS } from '../brick_colours.js';
import { hasOwnDeck, cardArt } from '../card_deck.js';
import { TOWN_DRESS } from '../town.js';
import { KIT_WORLDS } from '../theme_kits.js';
import { CAT_PICK } from '../cat_kit.js';
import { THEME_SET_IDS } from '../aac_themed.js';
import { THEME_SETS } from '../aac_sets.js';
import { DND_THEMES, dndArtTheme } from '../dnd_art.js';
import { STAGE_SKINS } from '../rhythm_stage.js';
import { HOLIDAY_IDS, HOLIDAYS } from '../seasons.js';

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || '').trim());

// *** HOW EACH REQUIRED LINE IS ANSWERED, FROM DATA. *** true, or the reason it is not. A required line Design adds
// that has no entry here fails the suite: somebody has to decide how it is checked (or say it cannot be).
const PALETTE = ['--bg', '--surface', '--surface-alt', '--text', '--text-soft', '--text-muted', '--border', '--accent', '--link'];
const BOARD_KEYS = Object.keys(BOARD_BASE);
const scratch = document.createElement('div');
export const CHECKS = {
  // bg, surface, surface-alt, text, text-soft, text-muted, border, accent, link as colours; on-accent and on-link
  // (applyTheme derives them, theme.js onColor); and "whether it is dark" saying the same as its own --bg.
  site: (id) => {
    const t = THEMES[id], v = t.vars;
    const missing = PALETTE.filter((k) => !isHex(v[k]));
    if (missing.length) return `no ${missing.join(', ')}`;
    applyTheme(scratch, id);
    if (!scratch.style.getPropertyValue('--on-accent') || !scratch.style.getPropertyValue('--on-link')) return 'no on-accent / on-link';
    const darkBg = onColor(v['--bg']) === '#ffffff';
    if (!!t.dark !== darkBg) return `dark is ${!!t.dark} but its --bg ${v['--bg']} reads as ${darkBg ? 'dark' : 'light'}`;
    return true;
  },
  scene: (id) => (THEMES[id].scene ? true : 'no live scene'),
  // theme.js panelHalo: a scene theme's own --board-halo, else derived from its --text. Every theme gets one.
  halo: (id) => (panelHalo(THEMES[id]) ? true : 'no halo'),
  // Its own board tokens: every --board-* there, and not simply BASE's copy of the board's pinned defaults
  // (which ARE the default theme's own).
  tokens: (id) => {
    const v = THEMES[id].vars;
    if (!BOARD_KEYS.every((k) => v[k])) return 'missing board tokens';
    return id === 'default' || BOARD_KEYS.some((k) => v[k] !== BOARD_BASE[k]) ? true : 'the board\'s pinned defaults, not tokens of its own';
  },
  cards: (id) => {
    if (!hasOwnDeck(id)) return 'wears the Nimrod deck (none drawn for it)';
    const back = cardArt({ s: 'S', r: 1, up: false }, id), face = cardArt({ s: 'H', r: 12, up: true }, id);
    return back.includes('<pattern') && face.includes('>Q</text>') ? true : 'a back or a face did not draw';
  },
  // Brick colours (brick_colours.js, five a theme) AND the rhythm tiles (rhythm.css reads --floor-tile).
  bricks: (id) => {
    if (!own(BRICK_COLOURS, id)) return 'no brick colours of its own';
    return THEMES[id].vars['--floor-tile'] ? true : 'no rhythm tile colours (--floor-tile)';
  },
  // Design's marks are drawn "from --good / --bad", each passing 3:1 on the theme's surfaces.
  marks: (id) => {
    const v = THEMES[id].vars;
    if (!isHex(v['--good']) || !isHex(v['--bad'])) return 'no --good / --bad';
    return worstContrast(v['--good'], v) >= 3 && worstContrast(v['--bad'], v) >= 3 ? true : '--good / --bad under 3:1';
  },
  // Brick materials (wall, wood, soft, accent: base, seam, finish) are not in the site's data for any theme yet:
  // they are on Design's oct-2-asks sheet, not moved into a module. When they land, this line becomes the check.
  materials: () => 'no brick materials in the site\'s data yet',
  // Design's character kit (2026-10-12): the theme has outfits of its own in the wardrobe AND its court wears them
  // (COURT_PICK). A theme without is dressed in the Royal robe in its deck's colours: Design's fallback, named below.
  outfits: (id) => {
    const d = siteThemes[id];
    if (!d) return 'no Design id (a still theme Design has not drawn)';
    const own = Object.values(OUTFITS).some((o) => o.theme === d);
    if (!own) return 'no outfits of its own: its court wears the Royal robe in its deck\'s colours';
    return COURT_PICK[d] && ['king', 'queen', 'jack', 'joker'].every((r) => OUTFITS[COURT_PICK[d][r]]) ? true : 'outfits, but its court is not dressed in them (COURT_PICK)';
  },
};

// A holiday's theme (Thanksgiving's is Harvest).
const HOLIDAY_THEMES = new Set(HOLIDAY_IDS.map((id) => HOLIDAYS[id].scene || id));
const design = (id) => siteThemes[id] || id;

// *** ART THAT CAME AFTER DESIGN'S CHECKLIST. *** Each answers true, { borrows: 'whose, and by what rule' }, or why it is missing.
export const LATER = [
  { id: 'themedPictures', label: 'Themed board pictures', where: 'aac_themed.js THEMES',
    // Design's checklist: "Holidays should have them; seasons and styles may borrow."
    check: (id) => (THEME_SET_IDS.includes(id) ? true
      : HOLIDAY_THEMES.has(id) ? 'a holiday with no pictures of its own'
        : { borrows: `the plain symbols, in the ${THEME_SETS[id]} colors` }) },
  { id: 'dndPicture', label: 'Do not disturb picture and messenger', where: 'dnd_art.js DND_THEMES',
    check: (id) => (own(DND_THEMES, design(id)) ? true
      : HOLIDAY_THEMES.has(id) ? { borrows: `${dndArtTheme(id)}'s (a holiday shows its season's)` } : 'shows the Nimrod door') },
  { id: 'songStage', label: 'Song stage in the rhythm game', where: 'rhythm_stage.js STAGE_SKINS',
    // Design drew four and wrote no rule for the rest, so they are not counted as missing.
    check: (id) => (own(STAGE_SKINS, id) ? true : { borrows: 'the plain stage' }) },
  { id: 'catOutfit', label: 'Outfit for Nimrod the cat', where: 'cat_kit.js CAT_OUTFITS',     // Mike, 2026-11-03: "outfits for each theme"
    check: (id) => (CAT_PICK[design(id)] ? true : 'wears nothing of this theme') },
  { id: 'town', label: 'Town and homes', where: 'town.js TOWN_DRESS',
    check: (id) => (own(TOWN_DRESS, design(id)) ? true : { borrows: "Nimrod's town" }) },
  { id: 'kit', label: 'World furniture', where: 'theme_kits.js KIT',
    check: (id) => (KIT_WORLDS.some(([w]) => w === design(id)) ? true : { borrows: "the other worlds' pieces" }) },
];

// *** WHOSE EACH GAP IS. *** Smudge makes the art. Code's are pieces Design has already colored and nobody has moved into the
// site: Design's sheet of 2026-10-02 (the private repo, handoff/oct-2-asks/sheet.html) has these themes. Mike's are the ones
// where plain may be the point: High contrast exists to be plain, and the light Nimrod theme's scene was drawn for a dark page.
const DRAWN_ALREADY = {
  marks: ['default', 'dusk', 'contrast', 'warm', 'forge'],
  materials: ['default', 'fall', 'steampunk', 'cyberpunk', 'cozy'],
  bricks: ['default', 'steampunk', 'cyberpunk'],
};
export function ownerOf(line, theme) {
  if (DRAWN_ALREADY[line]?.includes(theme)) return 'Code';
  if (line === 'scene' && theme === 'default') return 'Mike';
  if (theme === 'contrast') return 'Mike';
  return 'Smudge';
}
export const OWNER_WORDS = {
  Smudge: 'to be drawn or colored',
  Code: 'colored by Design already, not in the site yet',
  Mike: 'may be plain on purpose: his choice',
};

// Every theme has brick colors (brick_colours.js); what that line still lacks is the rhythm game's floor tiles.
const SAY = { bricks: 'Rhythm floor tiles' };

/** Every line with a version per theme, checked now: { missing: [{ line, label, theme, owner, why }], borrows: [...], lines, themes }. */
export function coverage() {
  const required = allSurfaces.filter((r) => r.need === 'required');
  const rows = [...required.map((r) => ({ id: r.id, label: SAY[r.id] || r.label, check: CHECKS[r.id] || (() => 'no check is written for this line') })), ...LATER];
  const themes = Object.keys(THEMES);
  const missing = [], borrows = [];
  for (const row of rows) {
    for (const theme of themes) {
      let r;
      try { r = row.check(theme); } catch (err) { r = `the check broke: ${err && err.message}`; }
      if (r === true) continue;
      if (r && r.borrows) borrows.push({ line: row.id, label: row.label, theme, why: r.borrows });
      else missing.push({ line: row.id, label: row.label, theme, owner: ownerOf(row.id, theme), why: r });
    }
  }
  return { missing, borrows, lines: rows.map((r) => ({ id: r.id, label: r.label })), themes };
}

/** The report in lines short enough to read at a publish: by owner, then by piece. */
export function reportLines(c = coverage()) {
  const name = (ids) => (ids.length === c.themes.length ? 'every theme' : ids.join(', '));
  const by = (list, label) => name(list.filter((g) => g.label === label).map((g) => g.theme));
  const out = [`${c.missing.length} missing, over ${c.lines.length} things that change with ${c.themes.length} themes`];
  for (const owner of Object.keys(OWNER_WORDS)) {
    const mine = c.missing.filter((g) => g.owner === owner);
    if (!mine.length) continue;
    out.push(`${owner} (${OWNER_WORDS[owner]}): ${mine.length}`);
    for (const label of new Set(mine.map((g) => g.label))) out.push(`  ${label}: ${by(mine, label)}`);
  }
  if (c.borrows.length) {
    out.push(`Borrowing, which is allowed: ${c.borrows.length}`);
    for (const label of new Set(c.borrows.map((g) => g.label))) out.push(`  ${label}: ${by(c.borrows, label)}`);
  }
  return out;
}
