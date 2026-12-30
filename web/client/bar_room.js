// bar_room.js — KEEPING A PANEL'S WORDS CLEAR OF THE BAR THAT FLOATS OVER IT.
//
// LOOKED AT FIRST: transport_bar.js gives a game that says `barOver` its --game-bar-room, and only that one, while it fills the screen. A panel on a
// dashboard that fills the window has the bar over its lowest part too, and nothing says so: the buttons a panel puts on the bar are clear of it, and what
// somebody has to read and answer in the panel is not.
//
// IT KEEPS THE ROOM WHETHER THE BAR IS UP OR TUCKED AWAY. FOR following it: the picture is larger while it is away. AGAINST, and it won: the bar comes up at
// the first press of somebody with a switch, and the answer they were about to press would move.

/** The bar's box, by the measure of the page, or null: there is none on this page, or it is a row of its own. */
// Two bars: the one put on a page (transport_bar.js), and the plain one a dashboard has (kiosk.js). Tucked away, the plain one keeps its box and is not seen.
const barOf = (el) => el.closest?.('.view')?.querySelector(':scope > .v-dock-bottom .tb-bar') || el.closest?.('.kiosk')?.querySelector(':scope > .k-controls') || null;
/** How many pixels of the bottom of `el` are under the bar when it is up. 0 where it is a row of its own. */
export function underBar(el) {
  const bar = barOf(el); if (!bar) return 0;
  const a = el.getBoundingClientRect(), b = bar.getBoundingClientRect();
  if (!b.height || !a.height || b.right <= a.left || b.left >= a.right || b.top >= a.bottom || b.bottom <= a.top) return 0;
  return Math.ceil(Math.min(a.bottom - b.top, a.height / 2));         // half at most: a panel no taller than the bar is better with its words half covered than with none
}
/** `el` keeps its bottom clear while `on(true)`, also when the bar grows a line. Its box must count its padding in its height. */
export function createBarRoom(el) {
  let watch = null, dead = false;
  const fit = () => { const n = underBar(el), next = n ? `${n}px` : ''; if (el.style.paddingBottom !== next) el.style.paddingBottom = next; };
  function off() { watch?.disconnect(); watch = null; el.style.paddingBottom = ''; }
  return {
    on(yes) {
      if (dead) return; if (!yes) { if (watch || el.style.paddingBottom) off(); return; }
      fit(); const bar = !watch && barOf(el), RO = el.ownerDocument.defaultView?.ResizeObserver;
      if (bar && RO) { watch = new RO(fit); watch.observe(bar); watch.observe(el); }
    },
    destroy() { if (!dead) off(); dead = true; },
  };
}
