// ask_fit.js -- A QUESTION'S ANSWERS ARE ALL ON THE SCREEN: nothing to scroll to, and nothing over them (Mike, 2026-12-31).
//
// On a small screen the large Do not disturb question was taller than its box. Its No was below the edge, and once it was scrolled to,
// the transport bar covered most of it. Somebody answering with a finger, a switch or a cursor cannot scroll first. So the question is
// drawn smaller, a step at a time, until all of it shows ABOVE THE BAR; the CSS keeps every button at least 48 px (44 for the two small
// ones) at every step. Still too big for a panel: the caller puts it over the whole screen instead.
//
// The steps are shares of the full size. The last, .3, is where the CSS's own smallest sizes have taken over, so a smaller one would
// change nothing.
export const FIT_STEPS = Object.freeze([1, 0.85, 0.7, 0.55, 0.42, 0.3]);
// Clear space between the answers and the bar, so a finger on one is not on the other.
export const BAR_GAP = 8;

const box = (el) => el.getBoundingClientRect();
/** How much of `area`'s bottom is under a bar in `host`, whether or not the bar is faded out just now (it comes back on a touch). */
export function barOver(host, area) {
  let most = 0;
  for (const b of host.querySelectorAll('.k-controls, .tb-bar')) {
    const r = box(b);
    if (!r.width || !r.height || r.right <= area.left || r.left >= area.right || r.top <= area.top + area.height / 2) continue;
    most = Math.max(most, area.bottom - r.top + BAR_GAP);
  }
  return Math.max(0, Math.round(most));
}
const fits = (el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;

/** Size `el` to fit `into` (a panel), or the whole of `host`. False when it cannot. Not laid out yet (no size): true, and nothing done. */
export function fitQuestion(el, { host, into = null }) {
  const area = box(into || host);
  if (!area.width || !area.height) return true;
  el.style.setProperty('--ask-under', `${barOver(host, area)}px`);
  for (const k of FIT_STEPS) { el.style.setProperty('--ask-k', String(k)); if (fits(el)) return true; }
  return false;
}
/** What the size depends on, as text: measured again only when this changes. */
export function fitKey({ host, into = null }, words) {
  const a = box(into || host);
  return [words, !!into, Math.round(a.width), Math.round(a.height), barOver(host, a)].join('|');
}
