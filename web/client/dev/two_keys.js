// two_keys.js — the two keys a switch box sends, for a suite that walks a real page with them (page_switch.js).
//
// Space moves the light and Enter presses. Pressed where the browser's keyboard is, as a box's keys are.

const rest = (ms) => new Promise((r) => setTimeout(r, ms));

export function twoKeys(doc = document) {
  const at = () => doc.activeElement || doc.body;
  const key = async (k) => {
    at().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    at().dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true, cancelable: true }));
    await rest(5);                       // the page draws again, and the light is put back, after the press
  };
  const lit = () => doc.querySelector('.is-scan');
  /** With nothing lit, Enter starts (page_switch.js). Turn until `what` (a selector, or a function giving the element) is lit, going into a section that holds it. */
  const reach = async (what) => {
    const find = typeof what === 'function' ? what : () => doc.querySelector(what);
    for (let i = 0; i < 80; i++) {       // the limit is on getting lost, not on how long a page may be
      const l = lit(), w = find();
      if (l && l === w) return true;
      await key(!l || (w && l.contains(w)) ? 'Enter' : ' ');
    }
    return false;
  };
  /** Wait for the page to get there. */
  const settled = async (fn, ms = 4000) => { const t = Date.now() + ms; while (Date.now() < t) { if (fn()) return true; await rest(20); } return !!fn(); };
  doc.activeElement?.blur?.();
  return { key, lit, reach, settled };
}
