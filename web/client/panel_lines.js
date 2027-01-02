// panel_lines.js: THE LINES BETWEEN A DASHBOARD'S PANELS, AND MOVING THEM (row 2.878).
//
// Mike, 2026-12-29, on the Module Maker: layouts like Premiere, Unity, and Ableton. There, the edge between two panels is what you drag. A
// dashboard's layouts (layout.js PRESETS) each had one set of sizes, and the only way to a wider side was to break the grid into placed panels.
//
// ONE SHARED PIECE, FOR EVERY DASHBOARD, so the Module Maker's panels and anybody's own screen are the same thing. layout.js keeps the sizes
// (`sizes`, one set for each layout, so trying another loses nothing), and arrangement.js draws the lines and saves.
//
// FOUR WAYS TO MOVE ONE: a mouse on the edge, a finger on it while a panel is being edited, the arrow keys once it is pressed, and the rows under
// Layout in the menu, which one switch can walk. Two quick presses put an edge back.
//   SOMETHING TO PRESS BEHIND THE GAP COMES FIRST: with space between the panels and scenery showing in it, a press there is for the scenery, as it was before
//   there were edges. The edge is a mouse's again while a panel is edited, and the rows in the menu always work.
//   A FINGER ONLY WHILE EDITING: a mouse says where it is before it presses, by its pointer. A finger resting on the edge of a screen that is
//   only being watched should not move the panels.
import { preset, LEAST_SHARE, gridSizes, tracksOf } from './layout.js';

const GRAB_PX = 8;           // as wide as an edge can be and still leave the scroll bar beside it to be pressed (they are 15 or so)
const FINGER_PX = 28;        // while editing: wide enough for a finger, and narrower than a button, because it lies over two panels
export const LINE_STEP = 5;  // percent, for a press of a key or a menu row: four presses from a half to a third, near enough

/** Where each slot sits, in lines counted from 1: { r0, c0, r1, c1 }. PURE. */
function cellsOf(p) {
  const cols = tracksOf(p.cols).length;
  return Array.from({ length: p.slots }, (_, i) => {
    if (p.areas?.[i]) { const [r0, c0, r1, c1] = p.areas[i].split('/').map((n) => Number(n)); return { r0, c0, r1, c1 }; }
    const r = Math.floor(i / cols) + 1, c = (i % cols) + 1;
    return { r0: r, c0: c, r1: r + 1, c1: c + 1 };
  });
}
/**
 * The edges that can be moved in a layout: [{ axis: 'col' | 'row', at, from, to }]. `at`: how many columns (or rows) are before it. `from` and `to`:
 * the lines it runs between, so an edge stops where a wide panel crosses it. PURE.
 */
export function linesOf(presetId) {
  const p = preset(presetId);
  if (p.page) return [];
  const cells = cellsOf(p), out = [];
  for (const axis of ['col', 'row']) {
    const col = axis === 'col';
    const n = tracksOf(col ? p.cols : p.rows).length, along = tracksOf(col ? p.rows : p.cols).length;
    for (let at = 1; at < n; at += 1) {
      let open = null;
      for (let k = 1; k <= along + 1; k += 1) {
        const crossed = k > along || cells.some((c) => (col ? c.r0 <= k && k < c.r1 && c.c0 <= at && at + 1 < c.c1 : c.c0 <= k && k < c.c1 && c.r0 <= at && at + 1 < c.r1));
        if (crossed) { if (open) out.push({ axis, at, from: open, to: k }); open = null; } else if (!open) open = k;
      }
    }
  }
  return out;
}
/** The percents with edge `at` moved by `by`: only the two it lies between change, and neither goes under the least. PURE. */
export function movedShares(shares, at, by) {
  const out = shares.slice();
  if (!(at > 0 && at < out.length)) return out;
  const both = out[at - 1] + out[at];
  const least = Math.min(LEAST_SHARE, both / 2);
  const a = Math.round(Math.max(least, Math.min(both - least, out[at - 1] + (Number(by) || 0))) * 10) / 10;
  out[at - 1] = a; out[at] = Math.round((both - a) * 10) / 10;
  return out;
}
/** A layout's sizes with one edge moved, for `layout.sizes[preset]`. PURE. */
export function movedSizes(layout, axis, at, by) {
  const now = gridSizes(layout);
  const k = axis === 'col' ? 'cols' : 'rows';
  return { ...now, [k]: movedShares(now[k], at, by) };
}
/** What an edge is, in words. */
export function lineWords(axis, at, shares) {
  const names = axis === 'col' ? ['left', 'right'] : ['top', 'bottom'];
  const few = shares.length === 2;
  const nth = (i) => (few ? names[i - at + 1] : `${axis === 'col' ? 'column' : 'row'} ${i + 1}`);
  return `${nth(at - 1)} ${Math.round(shares[at - 1])}%, ${nth(at)} ${Math.round(shares[at])}%`;
}

const CSS_ID = 'panel-lines-css';
function ensureCss(doc) {
  if (doc.getElementById(CSS_ID)) return;
  const s = doc.createElement('style');
  s.id = CSS_ID;
  // Absolute, inside its grid area: an edge that took a cell would push the panels, which say no place of their own, into the next one.
  s.textContent = `
.pl{--pl:${GRAB_PX}px;position:absolute;z-index:4;pointer-events:none;touch-action:none;background:transparent;border-radius:4px}
.pl[data-pl="col"]{left:0;top:0;bottom:0;width:var(--pl);margin-left:calc((var(--pl) + var(--k-panel-gap,0px)) / -2);cursor:col-resize}
.pl[data-pl="row"]{left:0;right:0;top:0;height:var(--pl);margin-top:calc((var(--pl) + var(--k-panel-gap,0px)) / -2);cursor:row-resize}
.pl::after{content:"";position:absolute;inset:0;margin:auto;border-radius:2px;background:var(--focus,var(--accent));opacity:0}
.pl[data-pl="col"]::after{width:3px}.pl[data-pl="row"]::after{height:3px}
.pl:focus-visible{outline:3px solid var(--focus,var(--accent));outline-offset:1px}
.pl[data-held]::after,.pl:focus-visible::after{opacity:1}
@media (hover:hover) and (pointer:fine){.pl{pointer-events:auto}.pl:hover::after{opacity:1}}
.kiosk:where(:is([data-panel-gap="thin"],[data-panel-gap="roomy"]):has(.k-ambient:not([hidden]))) .pl{pointer-events:none}
.kiosk:has([data-editing],[data-scene-editor]) .pl{--pl:${FINGER_PX}px;pointer-events:auto}
.kiosk:has([data-editing],[data-scene-editor]) .pl::after{opacity:.6}
[data-promoted-panel] .pl{display:none}
@media (max-width:600px){.k-grid[data-stack-on-phone] > .pl{display:none}}`;
  (doc.head || doc.documentElement).append(s);
}

/**
 * Draw the edges over a mounted grid. `layout()`: the layout now. `show(sizes)`: draw it at these sizes, nothing kept (null: as it was).
 * `keep(sizes)`: this is the size now (null: the layout's own). Returns { destroy() }.
 */
export function drawLines(stage, { layout, show, keep }) {
  const doc = stage.ownerDocument;
  ensureCss(doc);
  const els = linesOf(layout().preset).map(({ axis, at, from, to }) => {
    const el = doc.createElement('div');
    el.className = 'pl'; el.dataset.pl = axis; el.dataset.at = String(at);
    el.style.gridArea = axis === 'col' ? `${from} / ${at + 1} / ${to} / ${at + 2}` : `${at + 1} / ${from} / ${at + 2} / ${to}`;
    el.setAttribute('role', 'separator');
    el.setAttribute('aria-orientation', axis === 'col' ? 'vertical' : 'horizontal');
    el.tabIndex = -1;        // pressed, it takes the arrow keys. Not a stop for Tab: every dashboard would have several between its panels
    const k = axis === 'col' ? 'cols' : 'rows';
    const say = () => {
      const s = gridSizes(layout())[k];
      el.title = `Drag to change the sizes. Two quick presses put them back. Now: ${lineWords(axis, at, s)}`;
      el.setAttribute('aria-label', `The edge between two panels: ${lineWords(axis, at, s)}`);
      el.setAttribute('aria-valuenow', String(Math.round(s[at - 1])));
    };
    say();
    let held = null;
    const drop = () => { held = null; delete el.dataset.held; };
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch { /* a press made by a test */ }
      el.focus({ preventScroll: true });
      const r = stage.getBoundingClientRect();
      held = { x: e.clientX, y: e.clientY, across: Math.max(1, axis === 'col' ? r.width : r.height), sizes: null };
      el.dataset.held = '';
    });
    el.addEventListener('pointermove', (e) => {
      if (!held) return;
      const px = axis === 'col' ? e.clientX - held.x : e.clientY - held.y;
      if (!held.sizes && Math.abs(px) < 3) return;       // a press is not a drag: the same three pixels as every other handle (room_handles.js)
      held.sizes = movedSizes(layout(), axis, at, (px / held.across) * 100);
      show(held.sizes);
    });
    el.addEventListener('pointerup', (e) => { if (!held) return; e.stopPropagation(); const s = held.sizes; drop(); if (s) { keep(s); say(); } });
    el.addEventListener('pointercancel', () => { if (!held) return; drop(); show(null); });
    el.addEventListener('click', (e) => e.stopPropagation());
    // The last edge put back is nobody's sizes: nothing kept, and the panels share the room again (panel_give.js).
    el.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      const own = gridSizes({ preset: layout().preset }), back = { ...gridSizes(layout()), [k]: own[k] };
      keep(JSON.stringify(back) === JSON.stringify(own) ? null : back); say();
    });
    el.addEventListener('keydown', (e) => {
      const way = (axis === 'col' ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 })[e.key];
      if (!way) return;
      e.preventDefault(); e.stopPropagation();
      keep(movedSizes(layout(), axis, at, way * LINE_STEP)); say();
    });
    stage.append(el);
    return el;
  });
  return { destroy() { els.forEach((el) => el.remove()); } };
}
