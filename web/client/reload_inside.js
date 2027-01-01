// reload_inside.js -- A RELOAD THAT KEEPS FULL SCREEN (Mike, 2027-01-01: a screen that was full screen should come back so, like a kiosk).
//
// Full screen belongs to the page that asked for it. A browser ends it when that page goes, and lets the next one have it only after
// somebody presses something. A press on another device's "Reload all" is no press here, so a screen came back at its regular size,
// with "Back to full screen" on it (screen_idle.js mountFullAgain).
//
// SO THE PAGE DOES NOT GO. It takes its dashboard down (the same teardown as leaving one), stays on as an empty full screen frame
// holder, and opens its own address in a frame that fills it. Everything in the frame is loaded afresh. Later reloads happen in the frame.
//
// ARGUED. FOR the browser's own full screen instead (a launcher's --start-fullscreen): it survives any reload with none of this, and it
// stays the better way for a screen that is only ever Nimrod. AGAINST it as the only way: it is a setting on that computer, and most
// screens are somebody's ordinary browser. AGAINST doing this from the start, for every page: a frame costs memory and a second
// document for nobody's gain, so it is only for a page that IS full screen at the moment it reloads.
//
// WHAT GOES BACK TO AN ORDINARY PAGE. Full screen left: the next reload is the whole page's. A link to any other page (Home, a sign-in
// at another site, which refuses to be in a frame): the whole window goes there, as it did. A frame that could not load: the whole page
// loads again once the site answers. A browser without the Navigation API, which that second one needs: no frame, an ordinary reload.

const HOLDS = '__nimrodHoldsFull';
const NEED_ANSWER_MS = 5000;     // how often the site is asked after a frame that did not load: a blip's length, and no load on the site

/** The page holding this one in its full screen frame, or null. -> { win, doc, el } */
export function holder(win = typeof window !== 'undefined' ? window : null) {
  try {
    if (!win || win.parent === win) return null;
    const h = win.parent[HOLDS];
    return h && h.frame === win.frameElement ? { win: win.parent, doc: win.parent.document, el: h.el } : null;
  } catch { return null; }       // somebody else's page: not ours to ask
}

const held = (h) => !!(h && h.doc.fullscreenElement);

/** May this page reload inside itself? Only the top page, full screen by its own asking, with its dashboard inside that element. */
export function canStay({ win = window, root } = {}) {
  const full = win.document.fullscreenElement;
  return win.parent === win && !!full && !!root && full.contains(root) && typeof win.navigation?.addEventListener === 'function';
}

/** Reload, in full screen if it is so now. `takeDown`: the dashboard's own teardown. */
export function reloadKeepingFull({ win = window, root, takeDown = () => {}, ask = () => win.fetch('/api/version', { cache: 'no-store' }) } = {}) {
  const h = holder(win);
  if (h && !held(h)) { h.win.location.replace(win.location.href); return 'whole'; }
  if (h || !canStay({ win, root })) { win.location.reload(); return h ? 'frame' : 'page'; }
  const doc = win.document, full = doc.fullscreenElement;
  try { takeDown(); } catch (err) { console.error('reload: taking the dashboard down', err); }
  if (!doc.fullscreenElement) { win.location.reload(); return 'page'; }
  const frame = doc.createElement('iframe');
  frame.title = 'Nimrod';
  frame.dataset.reloadInside = '';
  // Same site, so the camera, the microphone, and the rest are the page's own already; these are the ones a frame has to be given.
  frame.allow = 'fullscreen; autoplay';
  frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483647;background:#000';
  win[HOLDS] = { frame, el: full };
  frame.src = win.location.href;
  let asking = null;
  frame.addEventListener('load', () => {
    let ours = false;
    try { ours = !!frame.contentDocument && frame.contentWindow.location.origin === win.location.origin; } catch { ours = false; }
    if (ours) { frame.contentWindow.focus(); return; }
    // The browser's own error page. Loaded again only once the site answers, or the next one would be an error page nothing leaves.
    asking ??= win.setInterval(async () => { try { if ((await ask()).ok) { win.clearInterval(asking); win.location.reload(); } } catch { /* still no answer */ } }, NEED_ANSWER_MS);
  });
  // A switch that types a key goes to whichever page has the focus. Out here nothing listens, so it is passed in.
  for (const type of ['keydown', 'keyup']) {
    win.addEventListener(type, (e) => {
      const w = frame.contentWindow;
      try { w.focus(); w.document.body.dispatchEvent(new w.KeyboardEvent(type, { key: e.key, code: e.code, repeat: e.repeat, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey, bubbles: true, cancelable: true })); } catch { /* it is loading */ }
    });
  }
  // The frame's page draws by whether the screen is full, and only this document is told.
  doc.addEventListener('fullscreenchange', () => { try { frame.contentDocument.dispatchEvent(new frame.contentWindow.Event('fullscreenchange')); } catch { /* it is loading */ } });
  full.append(frame);
  return 'inside';
}

/** In the frame: a link to another page takes the whole window there. Called once, early, by a page that can be held. */
export function leaveByTheWholeWindow(win = window) {
  const h = holder(win);
  if (!h) return false;
  win.navigation?.addEventListener('navigate', (e) => {
    const to = new URL(e.destination.url);
    if (e.hashChange || e.downloadRequest != null || (to.origin === win.location.origin && to.pathname === win.location.pathname)) return;
    if (!/^https?:$/.test(to.protocol) || !e.cancelable) return;
    e.preventDefault();
    h.win.location.href = to.href;
  });
  return true;
}
