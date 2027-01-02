// type_voice.js - EACH THEME'S TYPE VOICE: its typeface, weight, capitals and spacing. Design's (lessonKit.js), for lessons first.
// Moved here from lesson_kit.js on 2027-01-02, unchanged, so the page's theme can use it without loading the lesson kit.
// No imports, on purpose: theme.js loads this.
//
/* ---------- type voice per theme ----------
   No webfonts: these are system stacks, so the voice comes from family, weight, case, tracking and
   the key-word treatment. */
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
export const SERIF = "Georgia,'Iowan Old Style','Palatino Linotype','Times New Roman',serif";
const ROUND = "ui-rounded,'SF Pro Rounded','Nunito','Segoe UI',system-ui,sans-serif";
const MONO = "ui-monospace,Menlo,Consolas,monospace";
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
