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
// A dashboard inside a dashboard has no bar of its own: the one around it is looked at next.
function barOf(el) {
  for (let v = el.closest?.('.view'); v; v = v.parentElement?.closest('.view')) { const b = v.querySelector(':scope > .v-dock-bottom .tb-bar'); if (b) return b; }
  return el.closest?.('.kiosk')?.querySelector(':scope > .k-controls') || null;
}
/** How many pixels of the bottom of `el` are under the bar when it is up. 0 where it is a row of its own. */
export function underBar(el) {
  const bar = barOf(el); if (!bar) return 0;
  const a = el.getBoundingClientRect(), b = bar.getBoundingClientRect();
  if (!b.height || !a.height || b.right <= a.left || b.left >= a.right || b.top >= a.bottom || b.bottom <= a.top) return 0;
  return Math.ceil(Math.min(a.bottom - b.top, a.height / 2));         // half at most: a panel no taller than the bar is better with its words half covered than with none
}
/** `el` keeps its bottom clear while `on(true)`, also when the bar grows a line. Its box must count its padding in its height. `onFit()`: the room it keeps has changed. */
export function createBarRoom(el, { onFit = null } = {}) {
  let watch = null, dead = false;
  const fit = () => { const n = underBar(el), next = n ? `${n}px` : ''; if (el.style.paddingBottom === next) return; el.style.paddingBottom = next; onFit?.(); };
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

// *** THE LIT BUTTON IS KEPT OUT FROM UNDER THE BAR, ON ANY PANEL. ***
// Every key press brings the bar up, on purpose, and with one switch every step is a press: so the bar lay over the button about to be pressed. It could
// on any panel that reaches the bottom of the screen, and each would have had to ask for its own room. This asks for them, from outside the panel.
//
//   ONLY WHEN IT HAPPENS. FOR room under every panel from the first press: nothing moves later. AGAINST, and it won: most never have a light down there,
//   and their pictures would shrink for nothing. Once kept it stays, bar or no bar, for the reason at the top of this file.
//   THE PANEL GIVES WAY, NOT THE BAR. A bar that jumps to the top of the screen covers something there, and moves what a finger is reaching for on it.
//   A FINGER GIVES IT BACK, once it has been still for `restMs`: before that, what it is about to press again would move under it.
//   NOT SEEN FROM HERE: a light a game paints in its own picture (a canvas) is no element, so a game like that keeps its own room.

/** What wears a light: the site's walks, the marks some games use, a board's card (board.js), a word card (card_box.js). And what the keyboard is on.
 *  A new panel's light is `is-scan` (control_walk.js), and needs nothing here. */
const LIT = '.is-scan, .ab-lit, .cbx-lit, [data-lit], [data-on="1"], [data-cursor], :focus-visible';
/** Taller than half its panel: a whole section (or a game that marks itself), whose top is what is looked at. It is the half `underBar` stops at. */
const tooTall = (r, p) => r.height > p.height / 2;
/** Is any of `r` behind the bar over `el`? Tucked away counts: the next press brings it up. */
function behindBar(r, el) {
  const b = barOf(el)?.getBoundingClientRect();
  return !!b && b.height > 0 && r.height > 0 && r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom;
}

/**
 * Watches the panels in `root` from the first `press()` (a key or a switch), and keeps room in the one whose light is behind the bar.
 * `comes()`: can the bar come up by itself? Where it cannot, nothing is covered. `touch()`: a finger or a mouse was used.
 */
export function createLightRoom(root, { comes = () => true, restMs = 3000, setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  const kept = new Map(), win = root.ownerDocument.defaultView;
  let eye = null, due = 0, rest = null, dead = false;
  /** In sight; and where the bar is taller than the half a small panel gives up, at the top of what is left. */
  const show = (el, box) => { el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); if (behindBar(el.getBoundingClientRect(), box)) el.scrollIntoView?.({ block: 'start', inline: 'nearest' }); };
  const inBox = (box) => [...box.querySelectorAll(LIT)].filter((el) => !tooTall(el.getBoundingClientRect(), box.getBoundingClientRect()));
  function letGo(box) { kept.get(box)?.destroy(); kept.delete(box); }
  function look() {
    due = 0; if (dead || !eye) return;
    for (const box of kept.keys()) if (!box.isConnected) letGo(box);
    let can = true; try { can = comes(); } catch { /* as if it can */ }
    if (!can) return;
    for (const el of root.querySelectorAll(LIT)) {
      const box = el.closest('.k-mod')?.parentElement;                     // the panel's own place: a module that fills it by `inset:0` gives way too
      if (!box || el.closest('.v-dock-bottom, .tb-bar')) continue;
      const r = el.getBoundingClientRect();
      if (tooTall(r, box.getBoundingClientRect()) || !behindBar(r, box)) continue;
      if (!kept.has(box)) kept.set(box, createBarRoom(box, { onFit: () => { if (!dead) for (const el of inBox(box)) show(el, box); } }));
      kept.get(box).on(true);
      if (behindBar(el.getBoundingClientRect(), box)) show(el, box);            // the room was there, and it is scrolled under it
    }
  }
  const soon = () => { if (!due && !dead) due = win.requestAnimationFrame(look); };
  /** A light moves by a class or a mark, or with a page drawn again. Anything else a panel does, and a game does a lot, costs one comparison. */
  const moved = (list) => { if (list.some((m) => (m.type === 'childList' ? m.addedNodes.length : m.target.matches(LIT)))) soon(); };
  function sleep() { eye?.disconnect(); eye = null; }
  return {
    press() {
      if (dead) return;
      clearTimer(rest); rest = null;
      if (!eye) { eye = new win.MutationObserver(moved); eye.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'data-lit', 'data-on', 'data-cursor'] }); }
      soon();
    },
    touch() {
      if (dead || !eye && !kept.size) return;
      sleep(); clearTimer(rest);
      rest = setTimer(() => { rest = null; for (const box of [...kept.keys()]) letGo(box); }, restMs);
    },
    destroy() { dead = true; sleep(); clearTimer(rest); if (due) win.cancelAnimationFrame(due); for (const box of [...kept.keys()]) letGo(box); },
  };
}
