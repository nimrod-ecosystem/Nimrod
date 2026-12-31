// board_print.js — PRINT THE BOARD (row 2.300; Mike, 2026-08-26: "Print the board — yes, doing it."). The same board on
// paper, laid out as on the screen, as the low-tech backup AAC practice keeps for when the screen is off, broken or out of
// reach: in the bath, in the car, in a power cut, at the doctor's.
//
// WHAT IS ON THE PAGE: the board's own grid (gridOf: its columns and rows, holes kept as holes), each card's drawn symbol
// and its word as shown (never the `say` text: the paper must match what the screen shows). Each card's colour family
// (yes, no, a need, warm, cold...) is a band along its top, as the screen colours the word, so the colour coding a person
// learned on the screen is the same on paper. "Black and white" takes the bands off for a printer without colour.
//
// WHAT IS NOT: a person's own picture on a card (a photo kept on the screen's computer, never uploaded, so this page
// cannot reach it) prints as its word, and the page says so under the grid. A card that signals ("I have something to
// say") prints like the others: pointing at it on paper means the same.
//
// IT NEVER PRINTS BY ITSELF: print_board.html shows the page and prints when somebody presses Print. A print dialog is a
// box that only an input can close, so it opens only for the person who asked for it, never on a bedside screen.
//
// THE PAPER NUMBERS, argued, not settings: landscape, because every built-in board is wider than tall; a 10 mm margin,
// inside what home printers can reach; cards with a 2 mm gap and a 1.2 mm border, so a pointing finger lands on one card.
// The word is a third of the card's height at most, so it stays readable from arm's length on a 6-by-6 board.

import { dateLocale } from './date_words.js';
import { gridOf, normalizeBoard } from './aac_vocab.js';
import { symbolSvg } from './aac_symbols.js';

// The colour of each family's band, from the board's own word colours (modules.css .ab-yes ... .ab-love).
export const PRINT_KIND_COLOURS = Object.freeze({
  plain: '', yes: '#6abf69', no: '#d3968c', need: '#e2b45a', social: '', nav: '', hot: '#d98a5f', cold: '#7fc6d8', love: '#cf6f86',
});

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The board's cards laid out on its grid: { cols, rows, slots: [cell | null] }, holes kept. PURE. */
export function printLayout(raw) {
  const board = normalizeBoard(raw);
  const g = gridOf(board);
  const slots = Array.from({ length: g.cols * g.rows }, (_, i) => board.cells[i] || null);
  return { name: board.name || 'Board', cols: g.cols, rows: g.rows, slots };
}

/** One card's markup for the page. PURE. */
function cardHtml(cell, { colour }) {
  if (!cell) return '<div class="pb-card pb-hole"></div>';
  const band = colour ? PRINT_KIND_COLOURS[cell.kind] || '' : '';
  const sym = symbolSvg(cell.symbol);
  return `<div class="pb-card"${band ? ` style="border-top-color:${band}"` : ''} data-kind="${esc(cell.kind)}">`
    + (sym ? `<span class="pb-sym">${sym}</span>` : '')
    + `<span class="pb-word">${esc(cell.word)}</span></div>`;
}

/**
 * The page for a board, as the inside of <body>: the board's name, the grid, and what was left out.
 * `colour` (default true): the family bands. `printed` (a Date): the day in the footer.
 */
export function printBoardBody(raw, { colour = true, printed = new Date() } = {}) {
  const L = printLayout(raw);
  const pics = L.slots.filter((c) => c && c.image).length;
  const day = printed.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
  return `<section class="pb-page" data-pb-page style="--cols:${L.cols};--rows:${L.rows}">
    <h1 class="pb-name">${esc(L.name)}</h1>
    <div class="pb-grid" data-pb-grid>${L.slots.map((c) => cardHtml(c, { colour })).join('')}</div>
    <p class="pb-foot">${pics ? `${pics} ${pics === 1 ? 'card has its own picture' : 'cards have their own pictures'}, kept on the screen’s computer, so ${pics === 1 ? 'it prints' : 'they print'} as words. ` : ''}Printed from Nimrod, ${esc(day)}.</p>
  </section>`;
}

/** The stylesheet for the page, on screen and on paper. */
export const PRINT_CSS = `
@page{size:landscape;margin:10mm}
.pb-page{display:flex;flex-direction:column;gap:3mm;color:#000;background:#fff;font-family:system-ui,'Segoe UI',Roboto,sans-serif;
  box-sizing:border-box;height:calc(210mm - 20mm);width:100%;break-inside:avoid}
.pb-name{margin:0;font-size:14pt}
.pb-grid{flex:1;min-height:0;display:grid;grid-template-columns:repeat(var(--cols),1fr);grid-template-rows:repeat(var(--rows),1fr);gap:2mm}
.pb-card{border:1.2mm solid #000;border-top-width:3mm;border-radius:2mm;display:flex;flex-direction:column;align-items:center;
  justify-content:center;gap:1mm;padding:1.5mm;min-height:0;overflow:hidden;box-sizing:border-box;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
.pb-hole{border-style:dashed;border-color:#bbb;border-top-width:1.2mm}
.pb-sym{flex:1 1 auto;min-height:0;width:100%;display:flex;justify-content:center}
.pb-sym svg{height:100%;max-width:100%;display:block}
.pb-word{flex:0 0 auto;font-weight:800;font-size:clamp(9pt,calc(60mm / var(--rows) / 3.2),28pt);line-height:1.05;text-align:center}
.pb-foot{margin:0;font-size:8pt;color:#333}
@media screen{.pb-page{max-width:297mm;margin:0 auto;padding:10mm;border:1px solid #ccc;height:auto;aspect-ratio:297/210}}
`;
