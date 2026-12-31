// place_paint.js - A COLOR, A MATERIAL, A SHADER, OR A DRAWING BEHIND A WHOLE DASHBOARD (row 2.878, beta).
//
// A place like the others (room_presets.js ownPaint), so it is chosen where every background is. Its paint goes in the room's `.rs-fill`, where a live panel goes in the places beside it.
// Checked first (register.py --find background paint dashboard): fill_paint.js paints any box, panel_behind.js has the choice and its rows, and layout.js keeps `scene.signs` beside a place's
// recipe. This puts the three together, and says to kiosk.css how much of the theme's color the panels in front need.
//
// THE COLOR THAT KEEPS THE WORDS READABLE GOES BEHIND EACH PANEL, and not over the whole picture. FOR all of it: one even look. AGAINST, and it won: between the panels nobody reads anything, so
// there it can be seen as it was made.
import { behindOf } from './panel_behind.js';
import { createPaints, coverFor, fainter } from './fill_paint.js';
import { normalizeHex } from './color_picker.js';

const VARS = ['--place-cover', '--over-soft', '--over-muted', '--over-veil-soft', '--over-veil-muted'];
/** 'rgba(27,36,41,0.72)' as [its color, its share in 100], or null. */
export function tintOf(css) {
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(String(css || '').trim());
  return m ? [`#${m.slice(1, 4).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`, m[4] === undefined ? 100 : Number(m[4]) * 100] : null;
}
/** A panel's three kinds of words and its surface, as they are on `el` now. */
export function wordsOn(el, color = '') {
  const look = getComputedStyle(el), v = (n) => normalizeHex(look.getPropertyValue(n)) || '';
  return { text: tintOf(color)?.[0] || v('--text'), soft: v('--text-soft'), muted: v('--text-muted'), surface: v('--surface'), veil: tintOf(look.getPropertyValue('--notice-veil')) };
}

/** `env()` -> { still, flashLimit, contrast }, read at every put. */
export function createPlacePaint({ env = () => ({}) } = {}) {
  const read = () => { try { return env() || {}; } catch { return {}; } };
  const paints = createPaints({ still: () => !!read().still, flashLimit: () => read().flashLimit ?? Infinity });
  let box = null, on = null;
  function off() { if (box) paints.put(box, null); if (on) { for (const n of VARS) on.style.removeProperty(n); delete on.dataset.placePaint; if (on.dataset.placeBehind === 'any') delete on.dataset.placeBehind; } box = null; on = null; }
  return {
    /** The dashboard's paint, or none of it where High contrast comes first. `screen` is the dashboard's own element, where kiosk.css reads what the panels need. */
    put(nextBox, screen, row) {
      const fill = read().contrast ? null : behindOf(row, 'two'); if (!fill || !nextBox || !screen) { off(); return null; }
      if (box && box !== nextBox) off();
      box = nextBox; on = screen; const el = paints.put(box, fill), w = wordsOn(screen), c = coverFor(fill, w), over = (word) => (w.veil ? fainter(fill, word, w.text, w.veil[0], w.veil[1]) : w.text);
      const say = [`${c.share}%`, c.soft, c.muted, over(w.soft), over(w.muted)]; VARS.forEach((n, i) => screen.style.setProperty(n, say[i] || 'var(--text)'));
      screen.dataset.placePaint = ''; screen.dataset.placeBehind = 'any'; return el;
    },
    off, destroy() { off(); paints.destroy(); },
  };
}
