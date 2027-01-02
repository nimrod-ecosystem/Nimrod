// bar_looks.js: WHAT THE BAR IS MADE OF IN A THEME. Parchment and iron nails, riveted brass, a lit screen, knitted yarn. Row 2.894, 2027-01-01, beta.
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
// A small still picture for the top right corner of a button, in a box of 10 by 10. One and not two: in the bottom corner it touched the end
// of a long word ("notifications"), and in the top left one the start of "Did you know".
const SPOTS = {
  heart: '<path d="M5 9 1 5a2.3 2.3 0 0 1 4-2.8A2.3 2.3 0 0 1 9 5z"/>', star: '<path d="m5 .6 1.3 3 3.2.3-2.4 2.1.7 3.2L5 7.5 2.2 9.2l.7-3.2L.5 3.9l3.2-.3z"/>',
  leaf: '<path d="M1 9C0 4 4 1 9 1c0 5-3 8-7 7z"/>', egg: '<ellipse cx="5" cy="5.2" rx="3.4" ry="4.4"/>',
  clover: '<circle cx="5" cy="2.7" r="2"/><circle cx="2.8" cy="5.6" r="2"/><circle cx="7.2" cy="5.6" r="2"/><path d="M4.6 5h.8l.6 4.5H4.6z"/>',
  flake: '<path d="M5 .5v9M1.1 2.8l7.8 4.4M8.9 2.8 1.1 7.2" fill="none" stroke="COLOR" stroke-width="1.1"/>',
  bubble: '<circle cx="5" cy="5" r="3.8" fill="none" stroke="COLOR" stroke-width="1.1"/><circle cx="3.8" cy="3.7" r=".9"/>',
  blossom: '<circle cx="5" cy="2.3" r="1.8"/><circle cx="7.6" cy="4.2" r="1.8"/><circle cx="6.6" cy="7.3" r="1.8"/><circle cx="3.4" cy="7.3" r="1.8"/><circle cx="2.4" cy="4.2" r="1.8"/>',
  sun: '<circle cx="5" cy="5" r="2.4"/><path d="M5 .3v1.5M5 8.2v1.5M.3 5h1.5M8.2 5h1.5M1.7 1.7l1 1M7.3 7.3l1 1M8.3 1.7l-1 1M2.7 7.3l-1 1" stroke="COLOR"/>',
  coin: '<path fill-rule="evenodd" d="M5 .7a4.3 4.3 0 1 0 0 8.6A4.3 4.3 0 0 0 5 .7zM3.7 3.7h2.6v2.6H3.7z"/>',
  pumpkin: '<ellipse cx="3.3" cy="6" rx="2.6" ry="3"/><ellipse cx="6.7" cy="6" rx="2.6" ry="3"/><path d="M4.5 1h1.3v2.5H4.5z"/>',
  flame: '<path d="M5 .5c.5 2.5 3 3.5 3 6a3 3 0 0 1-6 0c0-2.5 2.5-3.5 3-6z"/>',
  david: '<path d="M5 .7 8.8 7H1.2zM5 9.3 1.2 3h7.6z" fill="none" stroke="COLOR"/>', tree: '<path d="m5 .5 3.7 7H1.3zM4.3 7.5h1.4v2H4.3z"/>',
};
const spot = ([name, color]) => {
  const url = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" fill="${color}">${SPOTS[name].replaceAll('COLOR', color)}</svg>`)}")`;
  return `background-image:${url};background-size:8px 8px;background-position:calc(100% - 7px) 3px;background-repeat:no-repeat`;
};
/** One look. frame: the bar's border; inner: a line inside it; round: a button's corners; edge: a button's border where the theme's own is not right. */
const made = ({ bar, frame, round, inner, edge, glow, over, spot: mark, css = '' }) => ({ bar, css: `\${border:${frame};box-shadow:${inner ? `inset 0 0 0 2px ${inner},` : ''}${glow ? `0 0 14px ${glow},` : ''}0 3px 10px rgba(0,0,0,.35)}`
  + `#{border-radius:${round};${edge ? `border-color:${edge};` : ''}${over ? `background-image:${over}` : ''}${mark ? spot(mark) : ''}}$ [data-tab]{border-radius:${round.split(' ')[0]} ${round.split(' ')[1] || round.split(' ')[0]} 0 0}${css}`
  // "Back to" and a theme's name is the longest button on a wide bar, and it reaches the corner.
  + (mark ? '$ button[data-tab-key="wasTheme"]:not(:disabled):not(:disabled){background-image:none}' : '') });
// NOT HERE, on purpose: 'default', the site's plain one, and 'contrast', which is for reading and nothing else.
export const LOOKS = Object.freeze({
  medieval: { bar: ['paper', 220], css: '${border:3px solid #6b4a2b;border-radius:6px;box-shadow:inset 0 0 0 2px #c9a46a,0 3px 10px rgba(0,0,0,.35)}'
    + `#{border-width:2px;border-radius:5px;background-image:${NAILS('#4a3424')}}$ [data-tab]{border-radius:3px 12px 0 0}` },
  steampunk: { bar: ['oak', 260], css: '${border:3px solid #b98a3e;border-radius:10px;box-shadow:inset 0 0 0 1px #5a3f16,inset 0 0 0 3px #e0b65c55,0 3px 10px rgba(0,0,0,.5)}'
    + `#{border-width:2px;border-color:#c9963f;border-radius:16px 4px;background-image:${NAILS('#e0b65c')}}$ [data-tab]{border-radius:14px 14px 0 0}` },
  dusk: made({ bar: ['fabric', 90], frame: '2px solid #54707c', round: '12px' }),
  warm: made({ bar: ['felt', 160], frame: '3px solid #c07a3e', round: '14px', inner: '#f0c894' }),
  forge: made({ bar: ['steel', 260], frame: '3px solid #14636a', round: '2px', inner: '#b5651d', over: NAILS('#14636a') }),
  concert: made({ frame: '2px solid #a99aee', round: '22px', edge: '#a99aee', glow: '#a99aee66', css: '${background-image:radial-gradient(circle,rgba(0,0,0,.4) 1.2px,transparent 1.7px);background-size:7px 7px}' }),
  fall: made({ bar: ['oak', 260], frame: '3px solid #8a6a3c', round: '4px 14px', spot: ['leaf', '#d98a3a'] }),
  cozy: made({ bar: ['yarn', 190], frame: '3px solid #6f8676', round: '12px', inner: '#c8d4ca' }),
  winter: made({ bar: ['felt', 180], frame: '2px solid #8fa9bd', round: '12px', css: '${box-shadow:inset 0 5px 0 -1px #eef3f6,0 3px 10px rgba(0,0,0,.4)}', spot: ['flake', '#dcecf5'] }),
  ocean: made({ bar: ['scales', 200], frame: '2px solid #7fc6d8', round: '20px', edge: '#7fc6d8', spot: ['bubble', '#a8e6f4'] }),
  night: made({ frame: '2px solid #5b6f8c', round: '10px', glow: '#6fd6b055', spot: ['star', '#dfe9f7'] }),
  spring: made({ bar: ['paper', 220], frame: '3px solid #7fae6a', round: '16px', inner: '#f3c6d3', spot: ['blossom', '#d9708f'] }),
  summer: made({ bar: ['oak', 300], frame: '3px double #14636a', round: '8px', spot: ['sun', '#e09a1c'] }),
  newYear: made({ bar: ['foil', 200], frame: '2px solid #d9b34a', round: '2px 14px', edge: '#d9b34a', spot: ['star', '#f2d27a'] }),
  lunarNewYear: made({ bar: ['fabric', 100], frame: '3px double #d9a53a', round: '6px', edge: '#d9a53a', spot: ['coin', '#f0c460'] }),
  valentines: made({ bar: ['paper', 200], frame: '3px solid #9c3357', round: '18px', inner: '#f2b9c9', spot: ['heart', '#c23a63'] }),
  stPatricks: made({ bar: ['fabric', 110], frame: '3px solid #2c6e49', round: '10px', inner: '#d9a53a', spot: ['clover', '#2f8a52'] }),
  easter: made({ bar: ['straw', 220], frame: '3px solid #6a5aa8', round: '22px 22px 12px 12px', inner: '#f0d98a', spot: ['egg', '#8a72cf'] }),
  july4: made({ bar: ['fabric', 110], frame: '3px solid #c9483b', round: '3px', inner: '#f4f6fb', spot: ['star', '#f4f6fb'] }),
  halloween: made({ bar: ['oak', 280], frame: '3px solid #f2a03c', round: '3px 14px 5px 11px', edge: '#f2a03c', spot: ['pumpkin', '#f2a03c'] }),
  diwali: made({ bar: ['fabric', 100], frame: '3px solid #e8833a', round: '18px 18px 5px 5px', edge: '#e8833a', inner: '#c9508a', spot: ['flame', '#ffc65c'] }),
  harvest: made({ bar: ['straw', 260], frame: '3px solid #a8561e', round: '3px', over: NAILS('#8a4416') }),
  hanukkah: made({ bar: ['foil', 200], frame: '2px solid #c3cddd', round: '6px', edge: '#8fb0ec', inner: '#4a7ad0', spot: ['david', '#b9d0fa'] }),
  christmas: made({ bar: ['yarn', 190], frame: '3px solid #c9483b', round: '10px', inner: '#4f9a63', spot: ['tree', '#63b87a'] }),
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
    return l.css.replaceAll('#{', `${btn}{`).replaceAll('${', `${bar}{`).replaceAll('$[', `${bar}[`).replaceAll('$ ', `${bar} `);
  }).join('')
    // A phone's buttons are small, and a long name fills one to its corners: nothing drawn there, so a word never lies on a picture or a nail.
    // The row that is always there (Mute, Pinned, Hide) has short words and keeps its own, but for a name.
    + '.kiosk[data-bar-look][data-bar-look][data-bar-look] :is(.k-controls,.tb-bar)[data-tabs="narrow"] button:is([data-place],[data-list],[data-always="who"]):not([data-look]){background-image:none}'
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
