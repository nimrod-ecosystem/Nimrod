// fullscreen.js -- THE ONE WAY INTO AND OUT OF FULL SCREEN (Mike, 2026-12-11). Every page and module goes through here.
//
// WHY ONE FILE. Mike, at a Pi: "I had to hold down escape to exit fullscreen... The button on the transport bar & option in
// the settings menu to exit fullscreen should do it. Is this one of those things where there are various functions in
// different scripts instead of just one exit full screen function." It was: seven places called the browser's full-screen
// API directly (the kiosk's bar button, its Bigger, the settings menu, Library, Modules, the room, Talk), and none of them
// knew the case that bit him. web/server/test_one_version.py fails if any file but this one calls the browser's
// requestFullscreen / exitFullscreen, so an eighth cannot appear.
//
// TWO KINDS OF FULL SCREEN, and the case that bit him is the second:
//   'page'     the page asked for it (Element.requestFullscreen). The page may leave it (document.exitFullscreen).
//   'browser'  the browser is full screen without the page having asked: F11, or a launcher that started it full screen
//              (the Pi's "fullscreen" login mode, kiosk-launch.sh --start-fullscreen; the kiosk mode's --kiosk). NO PAGE IS
//              ALLOWED TO LEAVE THIS ONE; browsers keep that for the person (F11) on purpose. So leaving it goes through the
//              computer's own helper when there is one (nimrod-lock-helper.py `/fullscreen`: the ordinary window is started
//              again as a window for the rest of the session; the kiosk goes to the desktop, the same door as the menu's
//              "Go to the desktop"); with no helper, the person is told the key (LEAVE_KEY_LINE).
// HOW 'browser' IS TOLD APART, argued. Two signs, either is enough: the computer's helper SAYING the launcher started it
// full screen (`browserFull`, from the helper's GET: a fact, not a guess, on every Pi the installer set up), and the CSS
// `display-mode: fullscreen` query (Chromium reports it for --kiosk; for F11, not checked on every version). REJECTED: the
// window's inner size being the whole screen. FOR it: it catches F11 anywhere. AGAINST, and it decides: a headless test
// browser's window IS the screen's size, so every suite would see full screen, and so would a borderless window. Where
// neither sign shows, F11 still leaves it; nothing gets stuck.
//
// WHOLE-SCREEN TOGGLES AND ELEMENT TOGGLES. The bar's button, the menu's and Talk's mean the whole screen: in the browser's
// full screen they LEAVE it (`whole: true`). The room's button and Library's mean "this element fills the screen": in the
// browser's full screen they still put their element over the page, and take it back (element full screen works inside
// the browser's). Nothing here waits on an answer: a browser that refuses leaves the page as it was.

import { holder } from './reload_inside.js';   // a page reloaded inside itself: the full screen is the page's around it

export const FULLSCREEN_KINDS = Object.freeze(['none', 'page', 'browser']);
export const LEAVE_KEY_LINE = 'To leave full screen, press F11.';

const defDoc = () => (typeof document !== 'undefined' ? document : null);
const defWin = () => (typeof window !== 'undefined' ? window : null);

/** The element the PAGE put in full screen, or null. `element` (a seam: suites cannot make a real one) wins when given. */
export function pageFullscreenElement({ doc = defDoc(), element } = {}) {
  if (element !== undefined) return element || null;
  try {
    const own = doc && (doc.fullscreenElement || doc.webkitFullscreenElement);
    return own || (holder(doc?.defaultView)?.doc.fullscreenElement ? doc.documentElement : null);
  } catch { return null; }
}
export function isPageFullscreen(o = {}) { return !!pageFullscreenElement(o); }

/** The browser itself is full screen without the page having asked (F11, a launcher's flag). */
export function isBrowserFullscreen({ win = defWin(), browserFull = false } = {}) {
  if (browserFull) return true;
  if (!win) return false;
  try { return !!(win.matchMedia && win.matchMedia('(display-mode: fullscreen)').matches); } catch { return false; }
}

/** 'page' | 'browser' | 'none'. A page full screen inside a browser one is 'page': leaving it is the page's to do first. */
export function fullscreenKind(o = {}) {
  if (isPageFullscreen(o)) return 'page';
  return isBrowserFullscreen(o) ? 'browser' : 'none';
}
export function isFullscreen(o = {}) { return fullscreenKind(o) !== 'none'; }

/** A device used by finger first: a phone or a tablet. */
export function isTouchFirst(win = defWin()) {
  try { return !!win?.matchMedia?.('(pointer: coarse)').matches; } catch { return false; }
}
/** Whether this browser has a full screen to give `el` (an iPhone's has none for a page). */
export function canEnterFullscreen(el) { return !!(el && (el.requestFullscreen || el.webkitRequestFullscreen)); }
/** Put `el` in full screen. -> Promise<{ ok, reason }>; never throws (the browser refusing is not an error to show).
 *  `whole`: it is the whole screen's, so a page held in a frame asks for the page around it, and the next reload keeps it. */
export async function enterFullscreen(el, { whole = false } = {}) {
  if (whole) el = holder(el?.ownerDocument?.defaultView)?.el || el;
  const fn = el && (el.requestFullscreen || el.webkitRequestFullscreen);
  if (!fn) return { ok: false, reason: 'unsupported' };
  try { await fn.call(el); return { ok: true, reason: null }; } catch { return { ok: false, reason: 'refused' }; }
}

/**
 * Leave full screen. -> Promise<{ ok, way, reason }>; never throws.
 *   way    'page' (the page's own), 'window' / 'desktop' (the computer's helper did it), or null
 *   reason null; 'key' (the browser's own full screen and no helper here: say LEAVE_KEY_LINE); 'locked' (a locked screen
 *          stays full screen; the caller says so); 'none' (nothing to leave); or the helper's own word.
 * `pageOnly`: leave only a full screen the page made (Bigger going back down never restarts a browser).
 * `canLeave`: a function; false = refused here ('locked').
 */
export async function leaveFullscreen({ doc = defDoc(), win = defWin(), element, browserFull = false, helper = null, pageOnly = false, canLeave = null } = {}) {
  const kind = fullscreenKind({ doc, win, element, browserFull });
  if (kind === 'none' || (pageOnly && kind !== 'page')) return { ok: false, way: null, reason: 'none' };
  try { if (typeof canLeave === 'function' && !canLeave()) return { ok: false, way: null, reason: 'locked' }; } catch { /* asking failed: allowed */ }
  if (kind === 'page') {
    const of = doc && !doc.fullscreenElement && !doc.webkitFullscreenElement ? holder(doc.defaultView)?.doc || doc : doc;
    const fn = of && (of.exitFullscreen || of.webkitExitFullscreen);
    if (!fn) return { ok: false, way: null, reason: 'unsupported' };
    try { await fn.call(of); return { ok: true, way: 'page', reason: null }; } catch { return { ok: false, way: null, reason: 'refused' }; }
  }
  if (!helper || typeof helper.leave !== 'function') return { ok: false, way: null, reason: 'key' };
  let r = null;
  try { r = await helper.leave(); } catch { r = null; }
  if (r && r.ok) return { ok: true, way: r.way || null, reason: null };
  const why = r && r.reason;
  // The helper is there but cannot (an older one, or nothing of the computer's to restart): the key still works.
  return { ok: false, way: null, reason: why === 'locked' ? 'locked' : 'key' };
}

/** One press. `whole`: this press means the whole screen (the bar's, the menu's), so the browser's own full screen is left. */
export async function toggleFullscreen(el, { whole = false, ...o } = {}) {
  const kind = fullscreenKind(o);
  if (kind === 'page' || (kind === 'browser' && whole)) return { entered: false, ...(await leaveFullscreen(o)) };
  const r = await enterFullscreen(el);
  return { entered: r.ok, ok: r.ok, way: r.ok ? 'page' : null, reason: r.reason };
}

// ---- the computer's helper (nimrod-lock-helper.py `/fullscreen`, loopback only, named by the launcher) ----------------
function isLoopback(u) {
  try { const h = new URL(u).hostname; return h === '127.0.0.1' || h === 'localhost' || h === '[::1]' || h === '::1'; } catch { return false; }
}
/** The helper's `/fullscreen` address from the lock helper's own (`?lockHelper=`), or null when it is not this computer. */
export function fullscreenHelperUrl(lockUrl) {
  try { const u = new URL(lockUrl); u.pathname = '/fullscreen'; u.search = ''; return isLoopback(u.href) ? u.href : null; } catch { return null; }
}
/** { way(): Promise<'window'|'desktop'|null> (how the launcher's full screen would be left; null = none here),
 *    leave(): Promise<{ ok, way, reason }> }; neither throws. */
export function createFullscreenHelper({ url, fetchImpl = (...a) => globalThis.fetch(...a) } = {}) {
  const ok = !!url && isLoopback(url);
  return {
    async way() {
      if (!ok) return null;
      try { const r = await fetchImpl(url); if (!r || !r.ok) return null; const j = await r.json().catch(() => null); return (j && j.way) || null; } catch { return null; }
    },
    async leave() {
      if (!ok) return { ok: false, way: null, reason: 'helper' };
      try {
        const r = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ leave: true }) });
        const j = await r?.json?.().catch(() => null);
        return { ok: !!(r && r.ok && j && j.ok), way: (j && j.way) || null, reason: (j && j.reason) || (r && r.ok ? null : 'helper') };
      } catch { return { ok: false, way: null, reason: 'helper' }; }
    },
  };
}
