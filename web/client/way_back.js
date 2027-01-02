// way_back.js -- THE WAY BACK TO THE SCREEN SOMEBODY CAME FROM, ON THE SITE'S PAGES (2027-01-02, beta).
//
// Mike, 2027-01-01, at a paired screen: "I can't get out of this dashboard at all ... I should be able to exit anything and go back to
// the regular site". So Home on a paired screen opens the Home page now (kiosk.js goHomePage). CLAUDE.md's rule decides the other half:
// a screen must not be left in a state only an input can leave, when the person in front of it may not be able to give that input.
// So the dashboard that was left is remembered, for this tab only, and:
//   ONE PRESS: "◂ Back to <its name>", at the top of Home, My dashboards, and Modules. On a paired screen it has the focus when the page
//     opens, so Enter, Space, or a button that types one of them goes back, with no mouse.
//   BY ITSELF, on a paired screen only, when nobody has pressed, typed, or moved anything for QUIET_MS. FOR: a press by mistake, with
//     nobody near, ends by itself. AGAINST: somebody reading a long page is taken off it, so any movement starts the wait again, and
//     the button counts the last SAY_MS down. It does not go while somebody is plainly in the middle of something: a change that is not
//     saved, words in the box they are typing in, or sound or a video playing.
// CHECKED FIRST: page_links.js keeps a screen from opening pages, for the same reason. This is the one way out, asked for by name; what
// that file argues about its own forms is unchanged. dashboard_nest.js is the way back between dashboards, not pages.

const KEY = 'nimrod.cameFrom';
// Long enough to read a page or answer the door, short enough that somebody's pictures are not gone for the evening. A guess.
export const QUIET_MS = 5 * 60 * 1000;
const SAY_MS = 30 * 1000;  // long enough to see it, put something down, and touch the screen. A guess
const LOOK_MS = 1000;      // it counts seconds

const store = () => { try { return globalThis.sessionStorage || null; } catch { return null; } };

/** Leaving a dashboard for a page of the site. `screen`: a paired screen, which goes back by itself. */
export function rememberScreen({ href, name = '', screen = false }, storage = store()) {
  try { const u = new URL(href); storage.setItem(KEY, JSON.stringify({ path: u.pathname + u.search, name: String(name).slice(0, 60), screen: !!screen })); } catch { /* no storage: the page has no way back of its own */ }
}
/** A dashboard is showing: there is nothing to go back to. */
export function forgetScreen(storage = store()) { try { storage.removeItem(KEY); } catch { /* none */ } }
/** { path, name, screen }, or null. Only a place on this site. */
export function cameFrom(storage = store()) {
  try {
    const g = JSON.parse(storage.getItem(KEY) || 'null');
    return g && typeof g.path === 'string' && /^\/(?![/\\])/.test(g.path) ? { path: g.path, name: typeof g.name === 'string' ? g.name : '', screen: g.screen === true } : null;
  } catch { return null; }
}

/** Words in the box that has the focus, or something playing that can be heard. */
function inTheMiddle(doc) {
  const at = doc.activeElement;
  if (at && ((/^(text|search|url|email|number)$/.test(at.type || '') || at.tagName === 'TEXTAREA') ? at.value : at.isContentEditable && at.textContent.trim())) return true;
  return [...doc.querySelectorAll('video,audio')].some((m) => !m.paused && !m.ended && !m.muted && m.volume > 0);
}

/** The button, on a page of the site. `unsaved()`: something here is not saved. Returns { el, destroy }, or null with nowhere to go back to. */
export function mountWayBack({ doc = document, storage = store(), unsaved = () => false, quietMs = QUIET_MS, lookMs = LOOK_MS, now = () => Date.now(),
  go = (path) => { location.href = path; } } = {}) {
  const from = cameFrom(storage);
  if (!from) return null;
  const win = doc.defaultView;
  const el = doc.createElement('button');
  el.type = 'button';
  el.dataset.wayBack = '';
  const words = `◂ Back to ${from.name || 'your dashboard'}`;
  el.textContent = words;
  el.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:var(--z-floating,900);min-height:48px;max-width:min(80vw,30rem);padding:6px 20px;'
    + 'border:2px solid var(--line,currentColor);border-radius:24px;background:var(--surface,#fff);color:var(--text,#111);font:600 18px/1.2 var(--font,system-ui,sans-serif);overflow-wrap:anywhere;cursor:pointer';
  const back = () => { go(from.path); };
  el.addEventListener('click', back);
  // The dashboard on Home answers these keys itself. While this has the focus they are this button's.
  const onKey = (e) => {
    if (doc.activeElement !== el || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat) back();
  };
  win.addEventListener('keydown', onKey, true);
  doc.body.append(el);
  let last = now(), timer = null;
  const say = (text) => { if (el.textContent !== text) el.textContent = text; };
  const here = () => { last = now(); say(words); };
  const SIGNS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];
  if (from.screen) {
    el.focus({ preventScroll: true });
    for (const t of SIGNS) win.addEventListener(t, here, { capture: true, passive: true });
    timer = setInterval(() => {
      let keep = false;
      try { keep = !!unsaved() || inTheMiddle(doc); } catch { keep = false; }
      if (keep) { here(); return; }
      const left = quietMs - (now() - last);
      if (left <= 0) { here(); back(); } else say(left <= SAY_MS ? `${words} in ${Math.ceil(left / 1000)} seconds` : words);
    }, lookMs);
  }
  return { el, destroy() { clearInterval(timer); win.removeEventListener('keydown', onKey, true); for (const t of SIGNS) win.removeEventListener(t, here, true); el.remove(); } };
}
