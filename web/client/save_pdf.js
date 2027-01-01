// save_pdf.js: ONE PANEL, ONE GRAPH, OR THE WHOLE DASHBOARD AS A PDF, looking as it does on the screen. Row 2.936, 2026-12-31, beta.
//
// Mike, 2026-12-31: to save modules, "just the graphs", and dashboards as a PDF, "a page from the health dashboard", or "a Bible verse with all the
// background to it". On most websites, Print is what he presses to get a PDF.
//
// CHECKED FIRST (register.py --find pdf, print, export, save as, picture; then the repo): health_pdf.js writes the health brief as a PDF of words, and
// board_print.js lays a talking board out again for paper. Neither can show a panel as it looks, and nothing here took a picture of one.
//
// HOW: THE BROWSER'S OWN PRINT, ON A PAGE CUT TO SIZE. For as long as the print window is open, the page is as big as the thing chosen, the screen behind
// it is laid out exactly as it was, and everything else is left out.
//   FOR a library that draws the page again as a picture: no print window, one press. AGAINST, and it won: such a library redraws the page with its own
//   rules, and gets a room, a video, or a theme's moving background wrong (room_flat.js found the same); the words would be dots that cannot be
//   searched or copied; and it would be one more thing to keep up to date.
//   THE COST: one more press. The print window opens, and "Save as PDF" is picked there, which most browsers remember. Paper works from it too.
//
// IT IS MADE IN THE PERSON'S OWN BROWSER, and nothing is sent anywhere.
//
// THE PAGE IS AS WIDE AS THE WINDOW WAS, whatever was chosen, and a small panel is drawn larger to fill it. With a page as narrow as the panel, the
// layout would turn into the phone one, which goes by the page's width.
//
// WHO IS NOT OFFERED IT: a screen let in by its own key (a Pi on a wall), and somebody stepping through the bar with a switch. The print window is the
// browser's own, over everything, and no switch of ours can close it. The bar's rows say `data-pointer-only` for that (transport_bar.js).
import { fileWords } from './save_as.js';

export const PDF_STYLE_ID = 'nimrod-save-pdf';
/** The longest side of a PDF's page that every reader opens: 200 inches, at 96 pixels to the inch (the format's own limit). */
export const PAGE_MOST = 200 * 96;
/** What is a graph: a figure with its words, a chart with its key, or anything that says so. A new one only needs `data-graph`. */
export const GRAPHS = 'figure.pc-fig, .pc-body, [data-graph]';
// What is on the screen to work it, and not part of what it shows.
const TOOLS = '.k-controls, .v-dock-bottom, .k-screens, .k-remote, .k-ring, .k-promote, .k-editc, .k-swapc, .k-barc, .k-voiceback, [data-settings]';
// What can lie over a panel, or beside it, and is not it.
const OTHERS = '.k-cell, .k-pcell, .k-mirror, .k-clock, .k-voiceview';

const EDGE = 12;             // pixels round a graph: about one letter. With less, the first letters touch the edge of the page
const round = (n) => Math.round(n * 1000) / 1000;
/** The page for a piece of the window. `cut`: { x, y, w, h } in the window; `view`: { w, h }, the window. -> { w, h, k }: the page, and how much larger it is drawn. PURE. */
export function pageFor(cut, view) {
  if (!(cut?.w > 0 && cut?.h > 0 && view?.w > 0)) return null;
  const k = Math.min(view.w / cut.w, PAGE_MOST / cut.w, PAGE_MOST / cut.h);
  return { w: Math.ceil(cut.w * k), h: Math.ceil(cut.h * k), k: round(k) };
}
/** The part of `a` that is inside `b`, or null. PURE. */
export function inside(a, b) {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), w = Math.min(a.x + a.w, b.x + b.w) - x, h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w >= 1 && h >= 1 ? { x, y, w, h } : null;
}
const boxOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const shown = (el) => { const b = boxOf(el); return b.w >= 1 && b.h >= 1; };
const words = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);

/** The graphs in a panel: [{ el, name }], in the order they are read. One inside another is the outer one's. */
export function graphsIn(panel) {
  const all = panel ? [...panel.querySelectorAll(GRAPHS)].filter((el) => shown(el) && (el.matches('svg, canvas') || el.querySelector('svg, canvas'))) : [];
  return all.filter((el) => !all.some((o) => o !== el && o.contains(el))).map((el, i) => ({ el,
    name: words(el.querySelector('figcaption strong')) || words(el.closest('.pc')?.querySelector('.pc-title')) || el.dataset.graph || `Graph ${i + 1}` }));
}
/** What scrolls in a panel, when there is more of it than shows: the tallest such thing, or null. */
export function longPart(panel) {
  const win = panel?.ownerDocument?.defaultView;
  if (!win) return null;
  let best = null;
  for (const el of [panel, ...panel.querySelectorAll('*')]) {
    const more = el.scrollHeight - el.clientHeight;
    // A line of words: less than that is a rounding, or a shadow.
    if (more < 16 || el.clientHeight < 16 || !/auto|scroll/.test(win.getComputedStyle(el).overflowY)) continue;
    if (!best || more > best.more) best = { el, more };
  }
  return best;
}

/** The stylesheet for the print window. Marks: `data-pdf` on the page's own pieces (see `savePdf`). PURE. */
export function pdfCss({ page, cut, held, body = '' }) {
  return `@page{size:${page.w}px ${page.h}px;margin:0}
html{margin:0!important;padding:0!important;overflow:hidden!important;width:${page.w}px!important;height:${page.h}px!important;min-height:0!important}
body{margin:0!important;padding:0!important;overflow:hidden!important;position:relative!important;width:${page.w}px!important;height:${page.h - 1}px!important;min-height:0!important;max-height:none!important;contain:size!important${body ? `;background-color:${body}!important` : ''}}
*,*::before,*::after{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
body>:not([data-pdf~="top"]){display:none!important}
[data-pdf~="top"]{position:absolute!important;left:0!important;top:0!important;margin:0!important;max-width:none!important;max-height:none!important;width:${held.w}px!important;height:${held.h}px!important;transform-origin:0 0!important;transform:scale(${page.k}) translate(${round(held.x - cut.x)}px,${round(held.y - cut.y)}px)!important}
[data-pdf~="out"]{visibility:hidden!important}[data-pdf~="out"] *{visibility:hidden!important}
[data-pdf~="open"]{overflow:visible!important;contain:none!important}
*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}
[data-pdf~="long"]{box-sizing:border-box!important;height:var(--pdf-h)!important;width:var(--pdf-w)!important;max-height:none!important;flex:none!important}
[data-pdf~="edge"] text{paint-order:stroke!important;stroke:var(--pdf-edge)!important;stroke-width:3px!important;stroke-linejoin:round!important}
[data-pdf~="keeps"]{margin-bottom:calc(-1 * var(--pdf-more))!important}
[data-pdf~="tall"]{bottom:auto!important;height:calc(100% + var(--pdf-more))!important}`;
}

/**
 * Open the browser's print window on one thing.
 *   screen  the whole screen's element (.kiosk)
 *   panel   the panel, or nothing for the whole dashboard
 *   graph   the graph in it, or nothing
 *   long    all of a panel that scrolls, and not only what shows
 *   name    what the file is called
 * Resolves { ok } once the window is closed (on a phone, once it is opened), or { ok: false, reason }. The page is put back either way.
 */
export async function savePdf({ screen, panel = null, graph = null, long = false, name = '', print = null } = {}) {
  const doc = screen?.ownerDocument, win = doc?.defaultView;
  const open = print || (typeof win?.print === 'function' ? () => win.print() : null);
  if (!win || !open) return { ok: false, reason: 'This browser cannot save a PDF.' };
  doc.getElementById(PDF_STYLE_ID)?.dispatchEvent(new win.Event('pdf-done'));      // one that was never told its window had closed
  const marked = new Set();
  const mark = (el, word) => { el.dataset.pdf = `${el.dataset.pdf || ''} ${word}`.trim(); marked.add(el); };
  const put = () => {
    for (const el of marked) { delete el.dataset.pdf; for (const v of ['--pdf-h', '--pdf-w', '--pdf-more', '--pdf-edge']) el.style.removeProperty(v); }
  };
  try {
    const view = { w: win.innerWidth, h: win.innerHeight }, whole = boxOf(screen);
    let cut = inside(panel ? boxOf(panel) : whole, whole);
    let part = null;
    if (graph && cut) {
      // A chart's own title is part of it, and a little of what is round it, so nothing touches the edge.
      const head = graph.matches('.pc-body') ? graph.closest('.pc')?.querySelector('.pc-title') : null, room = cut;
      const g = boxOf(graph), y = head ? Math.min(g.y, boxOf(head).y) : g.y;
      const want = { x: g.x - EDGE, y: y - EDGE, w: g.w + 2 * EDGE, h: g.y + g.h - y + 2 * EDGE };
      // One that does not all show: the panel is opened out to its full length, and the graph is cut from that.
      const more = longPart(panel);
      if (more?.el.contains(graph) && (want.y < room.y || want.y + want.h > room.y + room.h)) { part = more; want.y = Math.max(room.y, want.y + more.el.scrollTop); cut = inside(want, { ...room, h: room.h + more.more }); }
      else cut = inside(want, room);
    } else if (long && panel && cut) part = longPart(panel);
    if (!cut) return { ok: false, reason: 'That is not on the screen now.' };
    if (!panel) {
      // A bar in a row of its own, under the panels, leaves an empty strip. One that lies over them does not.
      const row = screen.querySelector('.v-dock-bottom') || screen.querySelector(':scope > .k-controls');
      if (row && !['absolute', 'fixed'].includes(win.getComputedStyle(row).position)) {
        const b = boxOf(row);
        if (b.h >= 1 && b.y > cut.y && b.y + b.h >= cut.y + cut.h - 24) cut = { ...cut, h: b.y - cut.y };      // 24: the row's own margin under it
      }
    }
    for (const el of screen.querySelectorAll(TOOLS)) mark(el, 'out');
    if (panel) for (const el of screen.querySelectorAll(OTHERS)) if (!el.contains(panel) && !panel.contains(el)) mark(el, 'out');
    if (part) {
      for (let p = part.el; p && panel.contains(p); p = p.parentElement) {
        p.style.setProperty('--pdf-h', `${Math.ceil(p.offsetHeight + part.more)}px`); p.style.setProperty('--pdf-w', `${p.getBoundingClientRect().width}px`);
        mark(p, p === panel ? 'long open keeps' : 'long open');
      }
      // The moving background is as tall as the window: it is drawn as tall as the page.
      for (const el of screen.querySelectorAll(':scope > .ls')) mark(el, 'tall');
      screen.style.setProperty('--pdf-more', `${part.more}px`); panel.style.setProperty('--pdf-more', `${part.more}px`); marked.add(screen);
      for (let p = panel.parentElement; p && p !== doc.body; p = p.parentElement) mark(p, 'open');
      if (!graph) cut = { ...cut, h: cut.h + part.more };
    }
    // The light edge that lets words be read over a picture is a shadow, and a browser leaves that off a drawing's words in print. So they get a line.
    for (const t of (panel || screen).querySelectorAll('svg text')) {
      const svg = t.ownerSVGElement, color = !marked.has(svg) && /(rgba?|color|oklch|oklab|lab|lch)\([^)]*\)/.exec(win.getComputedStyle(t).textShadow)?.[0];
      if (color) { svg.style.setProperty('--pdf-edge', color); mark(svg, 'edge'); }
    }
    // The piece of the page the screen is in. What is fixed to the window in it is laid out in a box the size of the window, as it was.
    let top = screen, fixed = false;
    for (let p = screen; p && p !== doc.body; p = p.parentElement) { top = p; fixed = fixed || win.getComputedStyle(p).position === 'fixed'; }
    mark(top, 'top');
    const held = fixed ? { x: 0, y: 0, ...view } : boxOf(top);
    const page = pageFor(cut, view);
    const style = doc.createElement('style');
    style.id = PDF_STYLE_ID; style.media = 'print';
    const back = [doc.body, doc.documentElement].map((el) => win.getComputedStyle(el).backgroundColor).find((c) => c && !/^(transparent|rgba\(.*, 0\))$/.test(c)) || '';
    style.textContent = pdfCss({ page, cut, held, body: back });
    doc.head.append(style);
    const title = doc.title;
    doc.title = fileWords(name || 'Nimrod');               // the browser names the file after the page
    await new Promise((resolve) => {
      let over = false;
      const done = () => {
        if (over) return;
        over = true;
        win.removeEventListener('afterprint', done); style.removeEventListener('pdf-done', done);
        style.remove(); doc.title = title; put(); resolve();
      };
      // A phone goes on with the page while its print sheet is up, and says "afterprint" when it is closed. If it never does, the next save tidies up.
      win.addEventListener('afterprint', done); style.addEventListener('pdf-done', done);
      try { open({ page, cut }); } catch (err) { console.error('save as PDF', err); done(); }
    });
    return { ok: true, page };
  } catch (err) {
    console.error('save as PDF', err);
    doc.getElementById(PDF_STYLE_ID)?.remove();
    return { ok: false, reason: 'The PDF could not be made.' };
  } finally { if (!doc.getElementById(PDF_STYLE_ID)) put(); }
}

/**
 * What can be saved now: [{ key, label, name, go() }]. `panel`: { el, name } | null, the one that is picked.
 */
export function pdfChoices({ screen, panel = null, dashboard = '', print = null } = {}) {
  if (!screen) return [];
  const row = (key, label, name, what) => ({ key, label, name, go: () => savePdf({ screen, name, print, ...what }) });
  const out = [row('all', 'The whole dashboard', dashboard || 'Dashboard', {})];
  if (!panel?.el || !screen.contains(panel.el) || !shown(panel.el)) return out;
  out.push(row('panel', `Just ${panel.name}`, panel.name, { panel: panel.el }));
  if (longPart(panel.el)) out.push(row('long', `${panel.name}, all the way down`, panel.name, { panel: panel.el, long: true }));
  const graphs = graphsIn(panel.el);
  graphs.forEach((g, i) => out.push(row(`graph:${i}`, graphs.length === 1 ? 'Just the graph' : `Graph: ${g.name}`, g.name, { panel: panel.el, graph: g.el })));
  return out;
}
