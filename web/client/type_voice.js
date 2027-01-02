// type_voice.js - EACH THEME'S TYPE VOICE: its typeface, weight, capitals and spacing. Design's (lessonKit.js), for lessons first.
// Moved here from lesson_kit.js on 2027-01-02, unchanged, so the page's theme can use it without loading the lesson kit.
// No imports, on purpose: theme.js loads this.
//
/* ---------- type voice per theme ----------
   System stacks, so the voice comes from family, weight, case, tracking and the key-word treatment.
   Three free typefaces are kept on the site (modules.css @font-face, row 2.954) for a computer that has neither of a stack's first ones, a
   Raspberry Pi for one: Gelasio, drawn to Georgia's widths, and JetBrains Mono. They stand after the computer's own, so Windows, a Mac, and
   an iPhone fetch nothing for those two and look as they did. The third, Nunito, is the rounded one, and Windows has none of its own: there,
   Spring, Summer, St. Patrick's Day, Easter, and Halloween fetch it, and no other theme does. */
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
export const SERIF = "Georgia,Gelasio,'Iowan Old Style','Palatino Linotype','Times New Roman',serif";
const ROUND = "ui-rounded,'SF Pro Rounded','Nunito','Segoe UI',system-ui,sans-serif";
const MONO = "ui-monospace,Menlo,Consolas,'JetBrains Mono',monospace";
const V = (family, o = {}) => ({ family, titleWeight: 800, upper: false, track: -0.01, smallCaps: false, quoteItalic: true, key: 'mark', rule: 'line', ...o });
export const TYPE_VOICE = {
  nimrod: V(SANS),
  cozy: V(SERIF, { titleWeight: 700, key: 'underline', rule: 'dots' }),
  spring: V(ROUND, { key: 'pill' }),
  summer: V(ROUND, { titleWeight: 900, key: 'pill' }),
  fall: V(SERIF, { titleWeight: 700, key: 'underline' }),
  winter: V(SANS, { titleWeight: 700, track: 0.01, key: 'box' }),
  night: V(SANS, { titleWeight: 600, track: 0.02, key: 'underline', rule: 'dots' }),
  ocean: V(SANS, { key: 'pill', rule: 'wave' }),
  steampunk: V(SERIF, { smallCaps: true, track: 0.04, key: 'box', rule: 'double' }),
  cyberpunk: V(MONO, { upper: true, track: 0.08, quoteItalic: false, key: 'glow', rule: 'line' }),
  newYear: V(SERIF, { titleWeight: 700, track: 0.02, key: 'underline', rule: 'double' }),
  lunarNewYear: V(SERIF, { titleWeight: 700, key: 'box', rule: 'double' }),
  valentines: V(SERIF, { titleWeight: 700, key: 'underline', rule: 'dots' }),
  stPatricks: V(ROUND, { key: 'pill' }),
  easter: V(ROUND, { key: 'pill', rule: 'dots' }),
  july4: V(SANS, { titleWeight: 900, upper: true, track: 0.04, quoteItalic: false, key: 'box', rule: 'double' }),
  halloween: V(ROUND, { titleWeight: 900, key: 'mark' }),
  diwali: V(SERIF, { titleWeight: 700, key: 'underline', rule: 'dots' }),
  harvest: V(SERIF, { titleWeight: 700, key: 'underline' }),
  hanukkah: V(SERIF, { titleWeight: 700, key: 'box', rule: 'double' }),
  christmas: V(SERIF, { titleWeight: 700, key: 'underline', rule: 'dots' }),
  medieval: V(SERIF, { titleWeight: 700, smallCaps: true, track: 0.02, key: 'underline', rule: 'double' }),   // 2026-10-26: the Medieval theme
};

/**
 * A theme's voice as page properties, for a few big words that wear it (the corner clock, kiosk.css): the typeface, weight, spacing
 * and capitals. PURE. `id` is the site's theme id; the lessons call the default theme "nimrod". A theme with no voice, and one somebody
 * made with a font of its own (`font`, not the site's usual `usual`), keeps its own font.
 */
export function voiceVars(id, font, usual) {
  const key = id === 'default' ? 'nimrod' : id;
  const v = font === usual && Object.prototype.hasOwnProperty.call(TYPE_VOICE, key) ? TYPE_VOICE[key] : null;
  return { face: v && v !== TYPE_VOICE.nimrod ? v.family : font,
    vars: { '--words-weight': String(v?.titleWeight || 800), '--words-track': v?.track ? `${v.track}em` : 'normal',
      '--words-case': v?.upper ? 'uppercase' : 'none', '--words-caps': v?.smallCaps ? 'small-caps' : 'normal' } };
}

/**
 * *** THE SAME VOICE ON A PANEL'S HEADINGS AND BIG WORDS (row 2.954, 2027-01-01, beta). *** Mike: "I wouldn't mind each theme having sort
 * of its own little flavor". Three themes first (2027-01-01), then every theme with a voice. One whose voice is the plain face (Winter,
 * Night, Ocean, and the 4th of July) keeps the page's own, and its headings get only the spacing.
 *   HEADINGS AND BIG WORDS ONLY (kiosk.css has the list). Small text stays in the plain face: it is what is hardest to read in another.
 *   NO ALL-CAPITALS, where the corner clock has them: a heading can be a word somebody is learning to spell. A taught word has no small
 *   capitals either (kiosk.css), since they look like all capitals. It keeps the smaller size below: its wider spacing stays.
 *   A FONT SOMEBODY CHOSE ON THIS DEVICE (`chosen`) WINS, spacing and small capitals with it, and so does a theme made with a font of its own.
 * `initial` is "not set", said out loud: a panel in a theme of its own, on a dashboard in one of these, must not get the dashboard's.
 */
// A long word in small capitals is about an eighth wider, and one that just fit its panel no longer did (head_type_test.html measures it). A typewriter
// face is as much wider again where the computer has a wide one (Linux, so the Pis too: GitHub's run measured it).
const WIDE_FIT = 0.88;
/** Does this voice need a taught word a little smaller, to fit? PURE. */
export const headWide = (v) => !!v && (v.smallCaps || v.family === MONO);
export const HEAD_THEMES = Object.freeze(Object.keys(TYPE_VOICE).filter((id) => id !== 'nimrod'));
/** Does this voice have a typeface of its own, other than the plain one? PURE. */
export const headFace = (v) => !!v && v.family !== SANS;
export function headVars(id, font, usual, chosen = '') {
  const v = HEAD_THEMES.includes(id) && font === usual && !chosen ? TYPE_VOICE[id] : null;
  return { '--head-face': headFace(v) ? v.family : 'initial', '--head-track': v?.track ? `${v.track}em` : 'initial', '--head-caps': v?.smallCaps ? 'small-caps' : 'initial', '--head-fit': headWide(v) ? String(WIDE_FIT) : 'initial' };
}
