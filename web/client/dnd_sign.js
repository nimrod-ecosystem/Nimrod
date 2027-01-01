// dnd_sign.js -- "DO NOT DISTURB" AS A SIGN MADE OF ITS WORDS (Mike, 2027-01-01).
//
// Mike: "I could even see just like text on top ... so you still see the background ... stylized text for every theme ... pretty large print
// taking up like the whole ... wherever the panel is ... maybe like 3 separate lines", with a "color swirl" that is "just going around the
// letters because there wouldn't be any buttons"; and, for a panel with a background, "one of those hotel signs".
//
// Looked for first: no registered public symbol for this turned up (a search of what is said about ISO 7001, 2027-01-01), and the hotel
// signs on sale are mostly words on a hanger. So both signs are the words. The lettering is the theme's own, already on the site
// (words_over.js, from Design). Design's full drawing of this panel (note 93) keeps a picture beside the words, which is the part Mike
// did not want; what is taken from it is that the lines change with the panel's shape. live_notices.css draws both signs.
//
// THE SWIRL: each letter has two colored copies behind it, and they brighten in turn, in the order the letters stand round the middle of
// the sign, so the color travels round. Only opacity changes, so a small computer draws each copy once. One way round in 4.8 s, the pace of
// the light round a question (dnd.js `dndAskGlow`): far under three flashes a second.

//
// SOMETHING MOVING INSIDE THE LETTERS (Mike, 2027-01-01: "cut out", grass swaying or stripes sliding): `createLetterFill` lays one of the
// moving materials (moving_stuff.js, painted by fill_paint.js) over the sign and cuts it to the letters. The cut is one still picture of
// the letters, drawn once for each size, so only the shader is worked out again. Under it the letters are still there in the theme's
// color, so a screen that can't draw shaders shows them as they were.

import { esc } from './esc.js';

/** Where each letter stands round the middle, 0 to 1 clockwise from the left. PURE. */
export function lettersOf(words) {
  const lines = String(words || '').trim().split(/\s+/).filter(Boolean).map((w) => Array.from(w));
  const mid = (lines.length - 1) / 2;
  return lines.map((line, y) => line.map((ch, x) => {
    // A line is about twice as tall as a letter is wide.
    const a = Math.atan2((y - mid) * 2, x - (line.length - 1) / 2);
    return { ch, at: Math.round(((a / (2 * Math.PI)) + 0.5) * 1000) / 1000 };
  }));
}

/** The words, a line for each word, for `.dnd-letters`. Hidden from a screen reader: the notice says its words itself. */
export function signLetters(words) {
  const lines = lettersOf(words);
  const most = Math.max(1, ...lines.map((l) => l.length)), all = lines.reduce((n, l) => n + l.length + 1, -1);
  return `<span class="dnd-sheet" aria-hidden="true" translate="no" style="--n:${most};--lines:${lines.length};--all:${Math.max(1, all)}"><span class="dnd-knob"></span>`
    + lines.map((l) => `<span class="dnd-line">${l.map(({ ch, at }) => `<span class="dnd-l" data-l="${esc(ch)}" style="--at:${at}">${esc(ch)}</span>`).join('')}</span>`).join(' ')
    + '</span>';
}

/** The letters of `sheet` as a picture's address, exactly where they stand in it, or '' when it has no size yet. */
function cutOf(sheet) {
  const doc = sheet.ownerDocument, win = doc.defaultView, w = sheet.clientWidth, h = sheet.clientHeight; if (!w || !h) return '';
  const sharp = Math.min(2, win.devicePixelRatio || 1), canvas = doc.createElement('canvas'), g = canvas.getContext('2d'); if (!g) return '';
  canvas.width = Math.round(w * sharp); canvas.height = Math.round(h * sharp); g.scale(sharp, sharp);
  const cs = win.getComputedStyle(sheet); g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const m = g.measureText('d'), up = m.fontBoundingBoxAscent, tall = up + m.fontBoundingBoxDescent;
  // Each letter is a box of its own, its line's height tall, with the letter in the middle of that.
  for (const l of sheet.querySelectorAll('.dnd-l')) g.fillText(l.dataset.l, l.offsetLeft, l.offsetTop + (l.offsetHeight - tall) / 2 + up);
  return canvas.toDataURL();
}
/** Can this browser cut a box to a picture? The older ones only know it by its first name, -webkit-mask-image. */
export const canCut = (win) => { try { return ['mask-image', '-webkit-mask-image'].some((k) => win.CSS.supports(k, 'url("a.png")')); } catch { return false; } };
/** `paints`: fill_paint.js createPaints. `able(win)`: canCut, a seam for the suite. */
export function createLetterFill(paints, { able = canCut } = {}) {
  const on = new Map();                     // the sheet -> { box, sized, cut }
  const off = (sheet) => { const x = on.get(sheet); if (!x) return; x.sized?.disconnect(); paints.put(x.box, null); x.box.remove(); delete sheet.dataset.moving; on.delete(sheet); };
  // The sign can be painted once a second (dnd_host.js, while anything counts down), and the cut is a picture as large as the sign: it is
  // made again only when a letter stands somewhere else, or when `again` says the letters themselves are new.
  const standing = (sheet) => {
    const win = sheet.ownerDocument.defaultView, cs = win.getComputedStyle(sheet);
    return [sheet.clientWidth, sheet.clientHeight, win.devicePixelRatio, cs.fontStyle, cs.fontWeight, cs.fontSize, cs.fontFamily,
      ...[...sheet.querySelectorAll('.dnd-l')].map((l) => `${l.dataset.l}${l.offsetLeft},${l.offsetTop},${l.offsetHeight}`)].join('|');
  };
  const cut = (sheet, x, again = false) => {
    const at = standing(sheet); if (at === x.at && !again) return; x.at = at;
    const url = cutOf(sheet); if (url === x.cut) return; x.cut = url; x.box.hidden = !url;
    if (url) { x.box.style.webkitMaskImage = `url("${url}")`; x.box.style.maskImage = `url("${url}")`; }
  };
  return {
    /** `name`: one of moving_stuff.js RECIPES, or '' for none. */
    put(sheet, name) {
      // A browser that can't cut a box to a picture would lay the whole box over the words, so there they stay as they were.
      if (!name || !able(sheet.ownerDocument.defaultView)) { off(sheet); return; }
      let x = on.get(sheet);
      if (!x) {
        const box = sheet.ownerDocument.createElement('span'); box.className = 'dnd-fill'; box.hidden = true; sheet.append(box);
        x = { box, cut: null, at: '', sized: null }; on.set(sheet, x);
        if (typeof ResizeObserver === 'function') { x.sized = new ResizeObserver(() => cut(sheet, x)); x.sized.observe(sheet); }
        sheet.ownerDocument.fonts?.ready?.then(() => { if (on.get(sheet) === x) cut(sheet, x, true); });
      }
      sheet.dataset.moving = name; cut(sheet, x);
      paints.put(x.box, { kind: 'shader', of: name });
    },
    /** Stop the ones whose sign has gone. */
    sweep() { for (const sheet of [...on.keys()]) if (!sheet.isConnected) off(sheet); },
    count: () => on.size,
    destroy() { for (const sheet of [...on.keys()]) off(sheet); },
  };
}
