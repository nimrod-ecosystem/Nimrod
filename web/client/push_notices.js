// push_notices.js - NOTICES ON THIS DEVICE: whether this browser can take notices while Nimrod is not open in front, and
// turning that on (notes IS, IT; row 2.520, Mike 2026-12-10: "go" on push notifications). Step 1 of three.
//
// STEP 1 (this file, no server change): the card on the Notifications page says plainly what THIS browser can do, and a
// press asks the browser for permission and registers sw.js. Step 2 (the server sending pushes, `pywebpush`) waits on
// Mike's yes; until then the card says the device is ready and the sending side is not on yet. It answers the open
// question about the Fire tablet's browser (Silk) in one look on the tablet itself.
//
// *** NEVER A POPUP ON LOAD. *** The browser's permission question comes only from a press on this card: a screen nobody
// is at must never sit on a permission prompt, and iPhones and iPads refuse a prompt that is not from a tap anyway.
//
// WHAT CAN TAKE NOTICES (checked 2026-12-10, WebKit's own post): Chrome, Edge and Firefox on computers and Android do in
// an ordinary tab; on iPhone and iPad only a site added to the Home Screen (iOS/iPadOS 16.4 and later). An iPad's Safari
// says it is a Mac, so "an Apple device with a touch screen" is how it is told apart.

export const NOTICE_STATES = Object.freeze({
  ready: 'ready',                  // this browser can; nothing asked yet
  on: 'on',                        // permission given (step 2 subscribes it)
  blocked: 'blocked',              // the person (or a policy) said no for this site
  homeScreen: 'home-screen',       // iPhone/iPad in a Safari tab: add to the Home Screen first
  insecure: 'insecure',            // not https (a Pi's own http address): browsers allow push only on secure pages
  unsupported: 'unsupported',      // no service worker, push or notifications at all
});

/** An iPhone or iPad (iPadOS Safari presents itself as a Mac with a touch screen). */
export function isAppleTouch(win) {
  const nav = win?.navigator || {};
  const ua = String(nav.userAgent || '');
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && Number(nav.maxTouchPoints) > 1);
}

/** Opened from the Home Screen (or installed), not a browser tab. */
export function isStandalone(win) {
  try { if (win?.matchMedia?.('(display-mode: standalone)')?.matches) return true; } catch { /* old browser */ }
  return win?.navigator?.standalone === true;
}

/** What this browser can do. Pure over `win`. Returns { state, missing: [names] }. */
export function noticeSupport(win) {
  if (!win) return { state: NOTICE_STATES.unsupported, missing: ['window'] };
  if (win.isSecureContext === false) return { state: NOTICE_STATES.insecure, missing: [] };
  const missing = [];
  if (!win.navigator || !('serviceWorker' in win.navigator)) missing.push('service workers');
  if (!('PushManager' in win)) missing.push('push');
  if (!('Notification' in win)) missing.push('notifications');
  if (missing.length) {
    // An iPhone or iPad in a Safari tab has none of the three until the site is on the Home Screen.
    if (isAppleTouch(win) && !isStandalone(win)) return { state: NOTICE_STATES.homeScreen, missing };
    return { state: NOTICE_STATES.unsupported, missing };
  }
  const perm = win.Notification.permission;
  if (perm === 'denied') return { state: NOTICE_STATES.blocked, missing: [] };
  if (perm === 'granted') return { state: NOTICE_STATES.on, missing: [] };
  return { state: NOTICE_STATES.ready, missing: [] };
}

/** From a press: ask, then register the worker. Resolves to the new state. */
export async function turnOnNotices(win, { workerURL = '/sw.js' } = {}) {
  const now = noticeSupport(win);
  if (now.state !== NOTICE_STATES.ready && now.state !== NOTICE_STATES.on) return now.state;
  let perm = 'default';
  try { perm = await win.Notification.requestPermission(); } catch { perm = 'default'; }
  if (perm === 'denied') return NOTICE_STATES.blocked;
  if (perm !== 'granted') return NOTICE_STATES.ready;
  try { await win.navigator.serviceWorker.register(workerURL, { scope: '/' }); } catch (err) { console.error('notices: worker', err); }
  return NOTICE_STATES.on;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function sayFor(state, missing, win) {
  switch (state) {
    case NOTICE_STATES.ready:
      return { text: 'This browser can show notices from Nimrod even when Nimrod is not open in front.', button: 'Turn on notices here' };
    case NOTICE_STATES.on:
      return { text: 'Notices are allowed on this device. Sending them here is the next step on the site’s side, and is not on yet; nothing more to do on this device.' };
    case NOTICE_STATES.blocked:
      return { text: 'Notices are blocked for this site in this browser. To allow them, open the browser’s settings for this site (the icon left of the address) and allow Notifications.' };
    case NOTICE_STATES.homeScreen:
      return { text: '', steps: [
        'On an iPhone or iPad, notices come only to Nimrod opened from the Home Screen.',
        'Press the Share button (the square with an arrow), then “Add to Home Screen”.',
        'Open Nimrod from its new icon, come back to this page, and press “Turn on notices here”.',
      ] };
    case NOTICE_STATES.insecure:
      return { text: 'Browsers allow notices only on a secure (https) address. Open Nimrod at its https address on this device to turn them on.' };
    default:
      return { text: `This browser cannot show notices while Nimrod is not open (it has no ${missing.join(', ') || 'support for them'}). Notices still show while Nimrod is open.${win && /Silk/.test(String(win.navigator?.userAgent || '')) ? ' (This is the Fire tablet’s browser, Silk.)' : ''}` };
  }
}

/** The card on the Notifications page. Returns { state, refresh, destroy }. */
export function mountDeviceNotices(host, { win = typeof window !== 'undefined' ? window : null, turnOn = turnOnNotices } = {}) {
  const doc = host.ownerDocument;
  const card = doc.createElement('div');
  card.className = 'h-card';
  card.dataset.deviceNotices = '';
  host.append(card);
  let current = null;
  function paint(state, missing = []) {
    current = state;
    const s = sayFor(state, missing, win);
    card.dataset.state = state;
    card.innerHTML = `<div class="h-card-head"><h2>Notices on this device</h2><span class="h-hint">this browser only</span></div>
      ${s.text ? `<p class="h-hint" data-dn-say>${esc(s.text)}</p>` : ''}
      ${s.steps ? `<ol data-dn-steps>${s.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
      ${s.button ? `<button type="button" class="h-btn" data-dn-on>${esc(s.button)}</button>` : ''}`;
  }
  const onClick = async (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-dn-on]') : null;
    if (!b || !card.contains(b)) return;
    b.disabled = true;
    const next = await turnOn(win);
    paint(next, noticeSupport(win).missing);
  };
  card.addEventListener('click', onClick);
  const refresh = () => { const r = noticeSupport(win); paint(r.state, r.missing); };
  refresh();
  return {
    get state() { return current; },
    refresh: async () => refresh(),
    destroy() { card.removeEventListener('click', onClick); card.remove(); },
  };
}
