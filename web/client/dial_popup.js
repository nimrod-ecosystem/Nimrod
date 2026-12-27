// dial_popup.js -- THE DIAL'S MENU, SHOWN FOR A MOMENT WHEN NOTHING ELSE SHOWS IT (2026-12-27; beta).
//
// WHY. A knob turn on a Dial over Wi-Fi walks the menu kept by the screen's Dial brain (dial_host.js), and only a Dial
// panel drew it. On a dashboard with no Dial panel the turn worked and nothing moved, so the Dial said "next: sent" beside
// a screen that looked dead. Now the menu comes up in the corner when the Dial is used, and goes by itself.
//
// THE SAME MENU, NOT A SECOND ONE. This draws the brain's own face (`dial/face`), the drawing a Dial panel mirrors. It
// keeps no place, takes no press, and decides nothing about the menu.
//
// WHEN IT STAYS AWAY: a Dial panel is showing already; the person turned it off; or somebody is in the middle of something
// (`held`: kiosk.js hands in the list that already holds a new version back: a call, a game being played, a menu, editing,
// a recording, dictation). It is asked again while the menu is up (CHECK_MS), so a game opened FROM the menu is not
// covered. The Dial's words still do what they did in every one of those cases.
//
// NEVER IN THE WAY: no focus taken, no backdrop, and a press goes straight through it to what is behind.
//
// HOW LONG: the person's choice, counted from the last turn. SIX SECONDS TO BEGIN WITH, argued: the screen's other short
// notes stay at least that long (kiosk.js LOCK_NOTE_MIN_MS), and a face is two to five words. FOR longer: somebody who
// reads slowly or turns the knob slowly; that is what 12 and 20 are for. AGAINST longer for everybody: it sits over the
// dashboard. CHECK_MS 500: soon enough that a game's first screen is clear, and it runs only while the menu is up.

import { DIAL_ASK_TOPIC, DIAL_FACE_TOPIC } from './dial_menu.js';
import { within } from './layers.js';

export const DIAL_POPUP_KEY = 'dialPopup';
export const DIAL_POPUP_CHOICES = Object.freeze(['off', '6', '12', '20']);
export const DEFAULT_DIAL_POPUP = '6';
export const CHECK_MS = 500;
export const DIAL_POPUP_FIELD = Object.freeze({
  key: DIAL_POPUP_KEY, label: 'Show the Dial’s menu when the Dial is used (beta)', kind: 'choice', level: 'standard',
  default: DEFAULT_DIAL_POPUP,
  options: Object.freeze([
    Object.freeze({ value: '6', label: 'For 6 seconds' }),
    Object.freeze({ value: '12', label: 'For 12 seconds' }),
    Object.freeze({ value: '20', label: 'For 20 seconds' }),
    Object.freeze({ value: 'off', label: 'Don’t show it' }),
  ]),
  // `status`, not `note`: a choice row says its value and its status, and a note on one is never shown.
  status: 'for a dashboard with no Dial panel; it stays away during a call or a game',
});

/** How long the menu stays, in ms; 0 is never. Anything unknown is the default. PURE. */
export function dialPopupMs(v) {
  const s = DIAL_POPUP_CHOICES.includes(String(v)) ? String(v) : DEFAULT_DIAL_POPUP;
  return s === 'off' ? 0 : Number(s) * 1000;
}

/** Is a Dial panel drawn on this screen now? A panel on a dashboard that is hidden does not count. */
export function dialPanelShowing(root) {
  return [...(root?.querySelectorAll?.('[data-dl]') || [])].some((el) => el.getClientRects().length > 0
    && (typeof el.checkVisibility !== 'function' || el.checkVisibility({ visibilityProperty: true, opacityProperty: true })));
}

/**
 * host       the screen's root element
 * bus        the screen's bus: the brain's face is read from it
 * choice()   the person's DIAL_POPUP_KEY value
 * held()     true while somebody is in the middle of something
 * hasPanel() true while a Dial panel is showing
 * Returns { used, hide, showing, destroy }. `used()`: the Dial was just used (dial_host.js `onUsed`).
 */
export function createDialPopup({ host, bus, choice = () => null, held = () => false, hasPanel = () => dialPanelShowing(host),
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h), now = () => Date.now() } = {}) {
  let el = null, face = null, timer = null, until = 0, torn = false;
  // A test that throws counts as busy: a menu not shown is a smaller mistake than one drawn over a call.
  const away = () => { try { return !!(held() || hasPanel()); } catch { return true; } };
  function draw() { if (el && !el.hidden) el.innerHTML = face?.svg || ''; }
  function hide() {
    if (timer != null) { clearTimer(timer); timer = null; }
    if (el) { el.hidden = true; el.innerHTML = ''; }
  }
  function tick() {
    timer = null;
    if (torn) return;
    if (now() >= until || away()) { hide(); return; }
    timer = setTimer(tick, Math.min(CHECK_MS, until - now()));
  }
  function build() {
    el = host.ownerDocument.createElement('div');
    el.dataset.dialPopup = '';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.hidden = true;
    // Bottom right, above the bar; the screen's notices keep to their own column. No `display` here: it would beat `hidden`.
    el.style.cssText = `position:absolute;right:3%;bottom:14%;z-index:${within('floating', 20)};width:clamp(200px,34vmin,420px);`
      + 'aspect-ratio:1;pointer-events:none;border-radius:50%;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.45)';
    host.append(el);
  }
  const off = bus.subscribe(DIAL_FACE_TOPIC, (f) => { if (f && typeof f.svg === 'string') { face = f; draw(); } });
  return {
    used() {
      if (torn) return false;
      let ms = 0;
      try { ms = dialPopupMs(choice()); } catch { ms = dialPopupMs(null); }
      if (!ms || away()) { hide(); return false; }
      if (!face) { try { bus.publish(DIAL_ASK_TOPIC, { source: 'dial-popup' }); } catch { /* no brain */ } }
      if (!face) return false;
      if (!el) build();
      el.hidden = false;
      draw();
      until = now() + ms;
      if (timer != null) clearTimer(timer);
      timer = setTimer(tick, Math.min(CHECK_MS, ms));
      return true;
    },
    hide,
    get showing() { return !!el && !el.hidden; },
    destroy() { torn = true; hide(); try { off?.(); } catch { /* gone */ } el?.remove(); el = null; },
  };
}
