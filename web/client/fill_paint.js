// fill_paint.js - PAINT ON ANY BOX OF THE PAGE (row 2.878, beta): a color, two colors, a material, a shader, or one of somebody's drawings.
//
// Mike, 2026-12-31: "you'd want to be able to like change the color or put a shader or a pattern on this, panel or that panel."
// Checked first (register.py --find background paint pattern shader): materials.js dress() is a material on an element, shader_view.js runs a shader on a canvas,
// and drawing.js draws a drawing. Nothing put one of the four on a box and took it off again, so this does only that. panel_theme.js uses it behind one panel.
//
// A FILL is a shape's in Drawing ('#rrggbb', { kind: 'linear' | 'radial', stops }, { kind: 'stuff', of }, { kind: 'shader', of }), and one more: { kind: 'drawing', drawing }.
//   const paints = createPaints({ flashLimit, still });
//   paints.put(box, fill)     null takes it off. The box keeps what else is in it: the paint is one layer, first in it, that no press lands on
//   paints.destroy()
// SHADERS: three run at once (drawing_shade.js LIVE_MOST), whatever number of boxes there is. The rest are still pictures, and so is each one where nothing may move.
import { dress, material } from './materials.js';
import { createShaderView, presetSource } from './shader_view.js';
import { onMine } from './moving_stuff.js';
import { shadeStill, SHADES, LIVE_MOST } from './drawing_shade.js';
import { drawingSvg } from './drawing.js';
import { contrast } from './theme.js';

const HEX = /^#[0-9a-f]{6}$/i, pct = (v) => `${Math.round(v * 1000) / 10}%`;
/** Two colors as CSS. A shape's gradient is a line across its box from one place to another; a box's is an angle, so only which way it goes is kept. */
export function gradientCss(p) {
  const stops = p.stops.map(([at, c]) => `${c} ${pct(at)}`).join(', '); if (p.kind === 'radial') return `radial-gradient(farthest-corner at center, ${stops})`;
  const [x1, y1, x2, y2] = p.at; return `linear-gradient(${x1 !== x2 && y1 !== y2 ? 'to bottom right' : `${Math.round((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI) + 90}deg`}, ${stops})`;
}
/** The colors in it, or null where nobody can know them: a shader, or a drawing. */
export function colorsIn(fill) {
  if (typeof fill === 'string') return HEX.test(fill) ? [fill] : null; if (fill?.stops) return fill.stops.map((s) => s[1]);
  if (fill?.kind === 'stuff') { const m = material(fill.of, { color: fill.color }); return m && HEX.test(m.color) ? [m.color, ...(HEX.test(m.two) ? [m.two] : [])] : null; }
  return null;
}
const mixed = (a, b, t) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;
/** Where the theme's colors can't be read either. kiosk.css's own number for a picture behind clear panels, which says why. */
export const VEIL_UNKNOWN = 60, ANY = ['#000000', '#ffffff'];
/** How much of the theme's surface color goes over it, 0 to 100, so words in `text` can be read: as little as gives them 4.5 to 1 (WCAG AA) on each of its colors, or on black and on white both where they can't be known. */
export function veilFor(fill, text, surface) {
  const all = colorsIn(fill) || ANY; if (!HEX.test(text) || !HEX.test(surface)) return VEIL_UNKNOWN;
  for (let v = 0; v < 100; v += 5) if (all.every((c) => contrast(text, mixed(c, surface, v / 100)) >= 4.5)) return v;
  return 100;
}

/**
 * How much of the surface color goes over it for a panel with `text`, `soft`, and `muted` words (theme.js), and what its two fainter kinds are drawn in there: { share, soft, muted }.
 * MEASURED, 2026-12-31: over a shader the main words need 50 to 75 in 100 of it, by theme, `--text-soft` 50 to 80, and `--text-muted` 65 to 95, which hides the shader. So the cover goes up by
 * MORE, and what a fainter word still lacks it gets from the main words' color, no more than it needs. FOR only covering more: the words keep their colors. AGAINST: nothing would be left to see.
 */
export const MORE = 10;      // in 100. Enough that fainter words can stay a little fainter than the main ones, and most of the picture is still there. A guess, looked at once
export function coverFor(fill, { text, soft, muted, surface }) {
  const least = veilFor(fill, text, surface), share = least ? Math.min(100, least + MORE) : 0;
  return { share, soft: fainter(fill, soft, text, surface, share), muted: fainter(fill, muted, text, surface, share) };
}
/** A fainter word's color where `share` in 100 of `sheet` is over the fill: its own if it can be read there, else on the way to the main words' color, as little as it takes. */
export function fainter(fill, word, text, sheet, share) {
  if (![word, text, sheet].every((c) => HEX.test(c || ''))) return text;
  const under = (colorsIn(fill) || ANY).map((c) => mixed(c, sheet, share / 100));
  for (let t = 0; t < 100; t += 5) { const c = mixed(word, text, t / 100); if (under.every((u) => contrast(c, u) >= 4.5)) return c; }
  return text;
}

let running = 0;      // on the whole page: the dashboard's own and its panels' are kept apart, and a small computer draws them all
export function createPaints({ flashLimit = () => Infinity, still = () => false } = {}) {
  const on = new Map(); let live = 0;
  const bare = (x) => { if (x.view) { x.view.destroy(); x.view = null; live -= 1; running -= 1; } x.el.replaceChildren(); x.el.style.background = ''; };
  function shader(x, of) {
    const doc = x.el.ownerDocument, picture = () => { const url = shadeStill(of, doc); x.el.style.background = url ? `url("${url}") center / 100% 100%` : '#26364a'; };
    if (still() || running >= LIVE_MOST) { picture(); return; }
    const canvas = doc.createElement('canvas'); canvas.style.cssText = 'display:block;width:100%;height:100%'; x.el.append(canvas);
    const view = createShaderView(canvas, { source: presetSource(of), flashLimit, still }); if (!view.ok) { canvas.remove(); picture(); return; }
    x.view = view; live += 1; running += 1; view.start();
  }
  function put(box, fill) {
    let x = on.get(box); if (!fill) { if (x) { bare(x); x.el.remove(); on.delete(box); } return null; }
    const key = `${JSON.stringify(fill)}|${fill.kind === 'shader' ? `${still()}|${Object.hasOwn(SHADES, fill.of) ? presetSource(fill.of) : ''}` : ''}`; if (x?.key === key && x.el.parentNode === box) return x.el;
    if (!x) { const el = box.ownerDocument.createElement('div'); el.dataset.paint = ''; el.setAttribute('aria-hidden', 'true'); el.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none'; x = { el, view: null, key: '' }; on.set(box, x); }
    if (x.el.parentNode !== box) box.prepend(x.el); bare(x); x.key = key; x.fill = fill;
    if (typeof fill === 'string') x.el.style.background = fill;
    else if (fill.stops) x.el.style.background = gradientCss(fill);
    else if (fill.kind === 'stuff') {
      const el = box.ownerDocument.createElement('div'); el.style.cssText = `position:absolute;inset:0;background:${material(fill.of, { color: fill.color })?.color || 'transparent'}`; x.el.append(el);      // its own box: a pattern that comes late goes on what was asked for, and not on what came after it
      dress(el, fill.of, { color: fill.color }).catch((err) => console.error('paint: a material', err));
    } else if (fill.kind === 'shader' && Object.hasOwn(SHADES, fill.of)) shader(x, fill.of);
    else if (fill.kind === 'drawing') { const { drawing: d } = fill; x.el.style.background = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawingSvg(d, { still: (of) => shadeStill(of, box.ownerDocument) })).replace(/[()']/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}") center / cover no-repeat`; }
    return x.el;
  }
  // Somebody changed a moving material: each box that has one is painted again.
  const off = onMine(() => { for (const [box, x] of [...on]) if (x.fill?.kind === 'shader') put(box, x.fill); });
  return { put, live: () => live, destroy() { off(); for (const box of [...on.keys()]) put(box, null); } };
}
