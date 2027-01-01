// bar_theme.js: THE BAR IN THE COLORS OF THE THEME. Row 2.894, 2027-01-01, beta.
//
// Mike, 2027-01-01: "Does the transport bar change with the theme as well? It seems like that should be something that switches with the themes."
//
// CHECKED FIRST (register, kiosk.css): it was one dark green in every theme, on purpose. The bar is the way back when a dashboard has gone wrong,
// so nothing was to make it hard to see. That reason stands, so a theme's colors are MEASURED before the bar wears them (theme.js contrast, with
// normal vision and with red-green color blindness), over the darkest and the lightest thing that can be behind it. Words too faint even then:
// the bar keeps the dark look, which is every var's fallback in the style sheets.
// AGAINST following at all: somebody learns where the bar is by its looks, and that changes with the theme. So a screen can keep it dark.
//
//   watchBarTheme(el, { dark, plain })    the bars inside `el` wear the theme `el` is in, now and whenever one is painted. -> { sync, destroy }
import { contrast, TEXT_MIN, FOCUS_MIN, THEME_PAINTED_EVENT, themeOn } from './theme.js';
import { wearLook } from './bar_looks.js';

export const BAR_LOOK_KEY = 'barLook';
export const BAR_LOOK_FIELD = Object.freeze({
  key: BAR_LOOK_KEY, label: 'The bar’s colors', kind: 'choice', level: 'standard', default: 'theme',
  options: Object.freeze([Object.freeze({ value: 'theme', label: 'The theme’s, and what it is made of' }), Object.freeze({ value: 'plain', label: 'The theme’s colors, and plain' }), Object.freeze({ value: 'dark', label: 'Dark green, whatever the theme' })]),
});
export const barLookFrom = (row) => (BAR_LOOK_FIELD.options.some((o) => o.value === row?.[BAR_LOOK_KEY]) ? row[BAR_LOOK_KEY] : BAR_LOOK_FIELD.default);

// How solid the bar is, in 100: what the bar with tabs already was, because what is behind it showed through its words.
export const SOLID = 94;
const six = (v) => { const h = String(v || '').trim().replace('#', ''), l = h.length === 3 ? h.replace(/./g, '$&$&') : h; return /^[0-9a-f]{6}$/i.test(l) ? `#${l}` : ''; };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** `share` in 100 of `a`, the rest `b`. */
const blend = (a, b, share) => { const [x, y] = [rgb(a), rgb(b)]; return `#${x.map((c, i) => Math.round((c * share + y[i] * (100 - share)) / 100).toString(16).padStart(2, '0')).join('')}`; };
const worst = (fg, grounds) => Math.min(...grounds.flatMap((g) => [contrast(fg, g), contrast(fg, g, { deutan: true })]));

/** The bar's colors from a theme's ({ '--surface': '#…' }), or null when its words would be too faint on it. PURE. */
export function barColors(vars) {
  const [surface, text] = [six(vars?.['--surface']), six(vars?.['--text'])];
  if (!surface || !text) return null;
  const btn = six(vars['--surface-alt']) || surface;
  const under = ['#000000', '#ffffff'].map((b) => blend(surface, b, SOLID)), all = [...under, btn];
  if (worst(text, all) < TEXT_MIN) return null;
  const reads = (c, min = TEXT_MIN) => c && worst(c, all) >= min;
  const pick = (...list) => list.map(six).find((c) => reads(c)) || text;
  // A button's edge is what says it can be pressed: the faintest step from the background to the words that can be seen (3 to 1). In steps of
  // 5 in 100, finer than an eye tells apart.
  const edge = Array.from({ length: 20 }, (_, i) => blend(text, surface, (i + 1) * 5)).find((c) => reads(c, FOCUS_MIN)) || text;
  return {
    '--bar-bg': `color-mix(in srgb,${surface} ${SOLID}%,transparent)`, '--bar-solid': surface, '--bar-text': text,
    '--bar-soft': pick(vars['--text-soft']), '--bar-off': pick(vars['--text-muted'], vars['--text-soft']), '--bar-mark': pick(vars['--link'], vars['--accent']),
    '--bar-btn': btn, '--bar-edge': edge, '--bar-on-edge': edge,
    // Only for looks, nobody has to see these: a line between two rows, and a button a pointer is over.
    '--bar-line': blend(text, surface, 25), '--bar-hover': `color-mix(in srgb,${text} 12%,transparent)`,
    // The open tab, and the picked panel.
    ...(six(vars['--accent']) && six(vars['--on-accent']) && worst(six(vars['--on-accent']), [six(vars['--accent'])]) >= TEXT_MIN
      ? { '--bar-pick': six(vars['--accent']), '--bar-on-pick': six(vars['--on-accent']) } : { '--bar-pick': text, '--bar-on-pick': surface }),
  };
}
export const BAR_VARS = Object.freeze(['--bar-bg', '--bar-solid', '--bar-text', '--bar-soft', '--bar-off', '--bar-mark', '--bar-btn', '--bar-edge', '--bar-on-edge', '--bar-line', '--bar-hover', '--bar-pick', '--bar-on-pick']);
const READS = ['--surface', '--surface-alt', '--text', '--text-soft', '--text-muted', '--link', '--accent', '--on-accent'];

export function watchBarTheme(el, { dark = () => false, plain = () => false } = {}) {
  const doc = el.ownerDocument;
  let sig = null;
  function sync() {
    try {
      let now = null;
      if (!dark()) { const cs = doc.defaultView.getComputedStyle(el); now = barColors(Object.fromEntries(READS.map((k) => [k, cs.getPropertyValue(k)]))); }
      const id = now && !plain() ? themeOn(el)?.id || '' : '', s = JSON.stringify([now, id]);
      if (s === sig) return;
      sig = s;
      for (const k of BAR_VARS) { if (now) el.style.setProperty(k, now[k]); else el.style.removeProperty(k); }
      wearLook(el, id, now);
    } catch (err) { console.error('bar theme', err); }
  }
  doc.addEventListener(THEME_PAINTED_EVENT, sync);
  sync();
  return { sync, destroy() { doc.removeEventListener(THEME_PAINTED_EVENT, sync); } };
}
