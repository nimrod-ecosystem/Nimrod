// bar_numbers.js: HARDWARE BUTTONS THAT PRESS WHAT IS ON THE BAR (Mike, 2026-12-28: "if you had someone who had like 8 buttons, you could
// just always have it be the first 8 buttons on the transport bar for whatever device, or maybe leave a button back for ... toggling
// through what you're seeing on the transport bar").
//
// Two kinds of action (actions.js): "press button 1 to 8 on the bar", and "change what the bar shows". Set once, they work in every
// game and on every dashboard, so nobody binds buttons again for each one.
//   THE COUNT IS BY PLACE, and a gray button keeps its place: button 3 is the same press while button 2 cannot be used.
//   "CHANGE WHAT THE BAR SHOWS" goes on to the next few, and past the last to the rest of the bar (what More opens), then round to the
//     start. A few is as many as somebody has buttons for: the highest one that is bound.
//   THE NUMBERS ARE DRAWN on those buttons only while a number is bound: to everybody else they would be noise.
//   A BAR WITH TABS (bar_tabs.js): the numbers are its eight places, and an empty place keeps its number too. On Modules the panels come first, in
//     their own eights, and then the places. "Change what the bar shows" goes on
//     to the next few places, and past the last to the next tab.
//   A BAR THAT IS AWAY: a game's button is pressed all the same, since the game is drawing the same list in the same order. Anything else
//     only brings the bar up, and presses nothing: a button nobody could see is not pressed blind.
// ARGUED against each game having its own eight actions: a person would set up every game. AGAINST: what button 1 does changes with
// what is on the screen. That is why the number is drawn on it.
import { BAR_BUTTON_ACTIONS } from './actions.js';

const CSS_ID = 'bar-numbers-style';
const NUMBER_OF = new Map(BAR_BUTTON_ACTIONS.map((a) => [a.id, a.payload.n]));
/** The highest number somebody has a button for, or 0. PURE. */
export const barNumbersBound = (bindings) => Math.max(0, ...(bindings || []).map((b) => NUMBER_OF.get(b?.actionId) || 0));

/**
 *   `barRoot()`  the bar that is up now    `showing()`  it can be seen    `reveal()`  bring THAT bar up, not the plain one over it
 *   `bindings()` the screen's bindings     `game()`     kiosk.js gameBarState: { id, items } or null
 *   `press(id, key)`  a press on one of the game's buttons, as the bar itself says it
 */
export function createBarNumbers({ barRoot, showing, reveal, bindings, game, press }) {
  let start = 0, watch = null, watched = null, whose = null;
  const few = () => barNumbersBound(bindings()) || BAR_BUTTON_ACTIONS.length;
  const more = () => barRoot()?.querySelector('[data-game="more"]') || null;
  /** A bar with tabs, unless a game has it folded to its own buttons. */
  const tabs = () => { const bar = barRoot(); return !!bar?.dataset.tabs && bar.dataset.game !== 'folded'; };
  /** What the numbers count now, in the order it is read: a game's own buttons, or with More open what More opened. The picked panel's come first. */
  function buttons() {
    const bar = barRoot();
    if (!bar) return [];
    if (tabs()) {
      const all = BAR_BUTTON_ACTIONS.length, list = [...bar.querySelectorAll('button[data-list]')].filter((b) => b.getClientRects().length);
      while (list.length % all) list.push(null);            // so button 1 is the first place again, whatever number of panels there is
      return [...list, ...Array.from({ length: all }, (_, i) => [...bar.querySelectorAll(`button[data-place="${i + 1}"]`)].find((b) => b.getClientRects().length && !b.closest('[data-pointer-only]')) || null)];
    }
    const rest = more()?.getAttribute('aria-expanded') === 'true';
    const all = [...bar.querySelectorAll('button')].filter((b) => b !== more() && !b.closest('[data-pointer-only]') && b.getClientRects().length && !(rest && b.closest('.tb-game')));
    const first = all.filter((b) => b.closest('[data-picked-bar]'));
    return [...first, ...all.filter((b) => !first.includes(b))];
  }
  function sync() {
    const bar = barRoot(), n = barNumbersBound(bindings());
    if (bar !== watched || !n) {
      watch?.disconnect(); watch = null;
      if (watched && bar !== watched) for (const b of watched.querySelectorAll('[data-bar-no]')) delete b.dataset.barNo;     // another bar is up: none left on this one
      watched = null;
    }
    if (!bar) return;
    const id = game()?.id || null;
    if (id !== whose) { whose = id; start = 0; }
    if (n && !watch) {
      const doc = bar.ownerDocument;
      if (!doc.getElementById(CSS_ID)) {
        const st = doc.createElement('style');
        st.id = CSS_ID;
        st.textContent = '[data-bar-no]::after{content:attr(data-bar-no);display:inline-block;min-width:1.5em;margin-left:.45em;padding:0 .3em;border:1px solid currentColor;border-radius:.3em;font-size:.8em;text-align:center}';
        (doc.head || doc.documentElement).append(st);
      }
      watched = bar;
      watch = new (doc.defaultView.MutationObserver)(sync);
      watch.observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-game', 'data-tucked', 'data-place', 'data-list', 'data-tabs'] });
    }
    const list = buttons();
    if (start >= list.length) start = 0;
    const now = new Map(n ? list.slice(start, start + n).map((b, i) => [b, String(i + 1)]).filter(([b]) => b) : []);
    for (const b of bar.querySelectorAll('[data-bar-no]')) if (!now.has(b)) delete b.dataset.barNo;
    for (const [b, no] of now) if (b.dataset.barNo !== no) b.dataset.barNo = no;
  }
  return {
    sync,
    pressNumber(n) {
      if (!Number.isInteger(n) || n < 1) return;
      sync();
      if (showing()) { const b = buttons()[start + n - 1]; reveal(); if (b && !b.disabled) b.click(); return; }
      const g = game(), it = g?.items?.[start + n - 1];
      if (!g) { reveal(); return; }
      if (it && !it.off) press(g.id, it.key);
    },
    turn() {
      sync();
      if (!showing()) { reveal(); return; }
      start += few();
      const list = buttons();
      if (tabs() && !list.slice(start).some(Boolean)) {
        const all = [...barRoot().querySelectorAll('[data-tab]')], at = all.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
        start = 0; all[(at + 1) % all.length]?.click();
        if (at + 1 >= all.length) more()?.click();          // a game's bar: after the last tab, its own buttons again
      } else if (start >= list.length) { start = 0; more()?.click(); }
      sync(); reveal();
    },
    probe: () => ({ start, count: buttons().length, numbers: barNumbersBound(bindings()) }),
    destroy() { watch?.disconnect(); watch = null; watched = null; },
  };
}
