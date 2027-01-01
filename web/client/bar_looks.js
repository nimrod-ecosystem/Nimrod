// bar_looks.js: WHAT THE BAR IS MADE OF IN A THEME. Parchment and iron nails, riveted brass, a lit screen. Row 2.894, 2027-01-01, beta.
//
// Mike, 2027-01-01: "if there were other things like the buttons ... different things changed with the theme as well, aside from just the color",
// and "eye candy is, I think, always appreciated by everyone, unless it's like slowing their computer down to a halt. But it doesn't
// necessarily have to be moving graphics".
//
// CHECKED FIRST: the colors are bar_theme.js's, and the surfaces are materials.js's drawn ones, made once in the browser from data. New here
// is which theme wears which, and the shape and edge of its buttons. NOTHING MOVES: a still picture costs its drawing once. AGAINST a little
// movement in the themes that have some: the bar is up while somebody reads and aims at it.
//
// THE WORDS STAY READABLE: a surface is drawn in two colors, the bar's own and a second as far from it as the bar's words allow (`second`),
// with no light and shade on it, so nothing under a word is a color that was not measured.
// A look gives a button's edge its width and color, and not its style: dashes say a panel is not on the screen now.
// EVERY BUTTON KEEPS ITS SIZE AND PLACE, and the marks that say something (the tick, the thick edge, the dashes of one that can not act) stay.
import { contrast, TEXT_MIN } from './theme.js';

// bar, button   [material, how wide one tile is in pixels]; css: the rest. `$` is this theme's bar, `#` its buttons.
const NAILS = (c) => ['6px 6px', 'calc(100% - 6px) 6px', '6px calc(100% - 6px)', 'calc(100% - 6px) calc(100% - 6px)'].map((at) => `radial-gradient(circle at ${at},${c} 0 2px,transparent 2.6px)`).join(',');
export const LOOKS = Object.freeze({
  medieval: { bar: ['paper', 220], css: '${border:3px solid #6b4a2b;border-radius:6px;box-shadow:inset 0 0 0 2px #c9a46a,0 3px 10px rgba(0,0,0,.35)}'
    + `#{border-width:2px;border-radius:5px;background-image:${NAILS('#4a3424')}}$ [data-tab]{border-radius:3px 12px 0 0}` },
  steampunk: { bar: ['oak', 260], css: '${border:3px solid #b98a3e;border-radius:10px;box-shadow:inset 0 0 0 1px #5a3f16,inset 0 0 0 3px #e0b65c55,0 3px 10px rgba(0,0,0,.5)}'
    + `#{border-width:2px;border-color:#c9963f;border-radius:16px 4px;background-image:${NAILS('#e0b65c')}}$ [data-tab]{border-radius:14px 14px 0 0}` },
  cyberpunk: { css: '${border:1px solid #c084f5;border-radius:2px;background-image:repeating-linear-gradient(0deg,rgba(0,0,0,.22) 0 1px,transparent 1px 4px);box-shadow:0 0 0 1px #2ad4e6,0 0 14px #2ad4e688}'
    + '#{border-width:1px 1px 1px 4px;border-color:#2ad4e6;border-radius:0;box-shadow:inset 0 0 10px #2ad4e633}$ [data-tab]{border-radius:0}' },
});

/** The second color of a surface: from `solid` toward the edge's color, as far (up to `most` in 100) as every one of `words` still reads on. PURE. */
export function second(solid, toward, words, most = 30) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), [a, b] = [rgb(solid), rgb(toward)];
  for (let s = most; s > 0; s -= 2) {
    const c = `#${a.map((v, i) => Math.round(v + (b[i] - v) * s / 100).toString(16).padStart(2, '0')).join('')}`;
    if (words.every((w) => contrast(w, c) >= TEXT_MIN && contrast(w, c, { deutan: true }) >= TEXT_MIN)) return c;
  }
  return solid;
}

const CSS_ID = 'nimrod-bar-looks';
function ensureCss(doc) {
  if (doc.getElementById(CSS_ID)) return;
  const st = doc.createElement('style');
  st.id = CSS_ID;
  st.textContent = '.kiosk[data-bar-look][data-bar-look] :is(.k-controls,.tb-bar){background-image:var(--bar-skin);background-size:var(--bar-skin-size,auto)}'
    + Object.entries(LOOKS).map(([id, l]) => {
    // Twice: kiosk.css and bar_tabs.js say how the bar looks by rules that are longer than one name.
    const at = `.kiosk[data-bar-look="${id}"][data-bar-look]`, bar = `${at} :is(.k-controls,.tb-bar)`;
    // Not a theme's own button on the Themes tab, and not one that can not act: that one is dashes and nothing else.
    const btn = `${bar} :is(button[data-place],button[data-list]:not([data-look]),button[data-always]):not(:disabled)`;
    return l.css.replaceAll('#{', `${btn}{`).replaceAll('${', `${bar}{`).replaceAll('$ ', `${bar} `);
  }).join('')
    // The marks that say something, over a look's own shadows.
    + '.kiosk[data-bar-look][data-bar-look][data-bar-look][data-bar-look] :is(.k-controls,.tb-bar) button:is([data-place],[data-list],[data-always]):is(.on,[aria-pressed="true"]){box-shadow:inset 0 0 0 3px var(--bar-text)}';
  (doc.head || doc.documentElement).append(st);
}

const asked = new WeakMap();        // the screen -> its newest ask, as a surface takes a moment to draw
/** `el` (the screen) wears theme `id`'s look over `colors` (bar_theme.js barColors), or none. */
export async function wearLook(el, id, colors) {
  const look = colors && Object.hasOwn(LOOKS, id || '') ? LOOKS[id] : null, mine = {};
  asked.set(el, mine);
  if (!look) { delete el.dataset.barLook; el.style.removeProperty('--bar-skin'); el.style.removeProperty('--bar-skin-size'); return; }
  ensureCss(el.ownerDocument);
  el.dataset.barLook = id;
  let skin = '', size = '';
  if (look.bar) {
    try {
      const { materialCss } = await import('./materials.js'), solid = colors['--bar-solid'];
      const got = await materialCss(look.bar[0], { color: solid, two: second(solid, colors['--bar-edge'], ['--bar-text', '--bar-soft', '--bar-off', '--bar-mark'].map((k) => colors[k])), bumps: false, px: look.bar[1] });
      skin = got.backgroundImage; size = got.backgroundSize;
    } catch (err) { console.error('bar looks', err); }
  }
  if (asked.get(el) !== mine) return;          // another theme was picked while this one was drawn
  if (skin) { el.style.setProperty('--bar-skin', skin); el.style.setProperty('--bar-skin-size', size); } else { el.style.removeProperty('--bar-skin'); el.style.removeProperty('--bar-skin-size'); }
}
