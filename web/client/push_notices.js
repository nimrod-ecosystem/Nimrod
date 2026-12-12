// push_notices.js - NOTICES ON THIS DEVICE: whether this browser can take notices while Nimrod is not open in front, and
// turning that on (notes IS, IT; row 2.520, Mike 2026-12-10: "go" on push notifications). Step 1 of three.
//
// STEP 1: the card on the Notifications page says plainly what THIS browser can do, and a press asks the browser for
// permission and registers sw.js. STEP 2 (2026-12-11, Mike: "yes to pywebpush"; server: webpush.py): the same press then
// gives the browser's push address to the site, for the person the page is for, and the card offers "Send a test",
// "Show the words on the lock screen" (off by default: a lock screen is read by whoever picks the phone up) and "Stop
// notices here". A site with no keys yet says sending is not on, as step 1 did.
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

/** What this device is called on the list of devices getting notices: a plain guess from the browser, never sent elsewhere. */
export function deviceLabel(win) {
  const ua = String(win?.navigator?.userAgent || '');
  if (/Silk/.test(ua)) return 'Fire tablet';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && Number(win?.navigator?.maxTouchPoints) > 1)) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android phone' : 'Android tablet';
  return 'Computer';
}

// The site's public key comes as base64url; the browser wants its bytes.
function keyBytes(b64) {
  const s = String(b64).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/**
 * The site's side, for this device: { key, devices, mine, endpoint }. `api(path, body?)` -> parsed JSON (a seam; the page
 * passes one that signs in the usual way). Never throws: signed out or a site without keys reads as { key: null }.
 */
export async function siteNotices(win, api) {
  let endpoint = '';
  try {
    const reg = await win.navigator.serviceWorker.getRegistration('/');
    const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
    endpoint = sub ? sub.endpoint : '';
  } catch { endpoint = ''; }
  try {
    const got = await api(`/api/me/webpush${endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : ''}`);
    const devices = Array.isArray(got?.devices) ? got.devices : [];
    return { key: got?.key || null, devices, mine: devices.find((d) => d.mine) || null, endpoint };
  } catch { return { key: null, devices: [], mine: null, endpoint }; }
}

/** Give this browser's push address to the site, for `personId`. -> { ok, reason }; never throws. */
export async function subscribeHere(win, { api, key, personId, label = deviceLabel(win), workerURL = '/sw.js' } = {}) {
  if (!key) return { ok: false, reason: 'not-on' };
  if (!personId) return { ok: false, reason: 'no-person' };
  try {
    const reg = await win.navigator.serviceWorker.register(workerURL, { scope: '/' });
    const ready = (await win.navigator.serviceWorker.ready) || reg;
    const sub = (await ready.pushManager.getSubscription())
      || (await ready.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
    const r = await api('/api/me/webpush/subscribe', { subscription: sub.toJSON ? sub.toJSON() : sub, personId, label });
    return { ok: !!r?.ok, reason: r?.ok ? null : (r?.detail || 'refused') };
  } catch (err) {
    console.error('notices: subscribe', err);
    return { ok: false, reason: String(err?.message || err || 'refused') };
  }
}

/** Stop notices on this device: the site forgets it, and the browser lets the address go. */
export async function unsubscribeHere(win, { api } = {}) {
  try {
    const reg = await win.navigator.serviceWorker.getRegistration('/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      await api('/api/me/webpush/unsubscribe', { endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
    return { ok: true };
  } catch (err) { console.error('notices: stop', err); return { ok: false }; }
}

/** From a press: ask, then register the worker (and, with `api`, give the site this device's address). -> the new state. */
export async function turnOnNotices(win, { workerURL = '/sw.js', api = null, personId = '' } = {}) {
  const now = noticeSupport(win);
  if (now.state !== NOTICE_STATES.ready && now.state !== NOTICE_STATES.on) return now.state;
  let perm = 'default';
  try { perm = await win.Notification.requestPermission(); } catch { perm = 'default'; }
  if (perm === 'denied') return NOTICE_STATES.blocked;
  if (perm !== 'granted') return NOTICE_STATES.ready;
  try { await win.navigator.serviceWorker.register(workerURL, { scope: '/' }); } catch (err) { console.error('notices: worker', err); }
  if (api) {
    const site = await siteNotices(win, api);
    if (site.key) await subscribeHere(win, { api, key: site.key, personId, workerURL });
  }
  return NOTICE_STATES.on;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function sayFor(state, missing, win, site, personName) {
  const who = personName ? `${personName}’s` : 'this person’s';
  switch (state) {
    case NOTICE_STATES.ready:
      return { text: 'This browser can show notices from Nimrod even when Nimrod is not open in front.', button: 'Turn on notices here' };
    case NOTICE_STATES.on:
      if (!site || !site.key) {
        return { text: 'Notices are allowed on this device. Sending them here is not on yet on the site’s side; nothing more to do on this device.' };
      }
      if (site.mine) {
        return { text: `${who.charAt(0).toUpperCase() + who.slice(1)} notices come to this device (${site.mine.label}), even when Nimrod is not open.`,
          mine: site.mine };
      }
      return { text: `Notices are allowed here. Get ${who} notices on this device?`, button: 'Get notices here' };
    case NOTICE_STATES.blocked:
      // (Mike, 2026-12-11, at Silk: "Should maybe call it the lock icon". Argued: Chrome on Android now shows two sliders
      // there, not a lock, and other browsers differ; so both are named.)
      return { text: 'Notices are blocked for this site in this browser. To allow them, open the browser’s settings for this site (the lock, or the two sliders, left of the address) and allow Notifications.' };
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

/**
 * The card on the Notifications page. Returns { state, refresh, destroy }.
 *   api         (path, body?) -> JSON: the page's signed-in fetch. Without it, step 1 only (no site side).
 *   personId    whose notices this device gets (the person the page is for); personName to say so.
 */
export function mountDeviceNotices(host, { win = typeof window !== 'undefined' ? window : null, turnOn = turnOnNotices,
  api = null, personId = '', personName = '' } = {}) {
  const doc = host.ownerDocument;
  const card = doc.createElement('div');
  card.className = 'h-card';
  card.dataset.deviceNotices = '';
  host.append(card);
  let current = null, site = null, said = '';
  function paint(state, missing = []) {
    current = state;
    const s = sayFor(state, missing, win, site, personName);
    card.dataset.state = state;
    card.innerHTML = `<div class="h-card-head"><h2>Notices on this device</h2><span class="h-hint">this browser only</span></div>
      ${s.text ? `<p class="h-hint" data-dn-say>${esc(s.text)}</p>` : ''}
      ${s.steps ? `<ol data-dn-steps>${s.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
      ${s.button ? `<button type="button" class="h-btn" data-dn-on>${esc(s.button)}</button>` : ''}
      ${s.mine ? `<label class="h-hint"><input type="checkbox" data-dn-words${s.mine.words ? ' checked' : ''}> Show the words on the lock screen
        (off: only “A notice from the family”, the words after you open it; a lock screen is read by whoever picks the phone up)</label>
        <div><button type="button" class="h-btn" data-dn-test>Send a test</button>
        <button type="button" class="h-btn" data-dn-stop>Stop notices here</button></div>` : ''}
      <p class="h-hint" data-dn-result role="status">${esc(said)}</p>`;
  }
  const say = (t) => { said = t; const el = card.querySelector('[data-dn-result]'); if (el) el.textContent = t; };
  async function readSite() {
    const r = noticeSupport(win);
    if (api && r.state === NOTICE_STATES.on) site = await siteNotices(win, api);
    paint(r.state, r.missing);
  }
  const onClick = async (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t || !card.contains(t)) return;
    const on = t.closest('[data-dn-on]');
    const test = t.closest('[data-dn-test]');
    const stop = t.closest('[data-dn-stop]');
    if (on) {
      on.disabled = true;
      const before = noticeSupport(win).state;
      if (before === NOTICE_STATES.on && api && site?.key) {
        const r = await subscribeHere(win, { api, key: site.key, personId });
        said = r.ok ? '' : `Could not: ${r.reason}`;
      } else {
        await turnOn(win, { api, personId });
      }
      await readSite();
    } else if (test && api && site?.endpoint) {
      test.disabled = true;
      let r = null;
      try { r = await api('/api/me/webpush/test', { endpoint: site.endpoint }); } catch { r = null; }
      say(r?.ok ? 'Sent. It should arrive in a few seconds.' : 'Could not send it. Turn notices off here and on again.');
      test.disabled = false;
    } else if (stop && api) {
      stop.disabled = true;
      await unsubscribeHere(win, { api });
      said = 'Stopped. Notices no longer come to this device.';
      await readSite();
    }
  };
  const onChange = async (e) => {
    const box = e.target instanceof Element ? e.target.closest('[data-dn-words]') : null;
    if (!box || !api || !site?.endpoint) return;
    try { await api('/api/me/webpush/words', { endpoint: site.endpoint, words: !!box.checked }); say(''); } catch { say('Could not save that.'); }
  };
  card.addEventListener('click', onClick);
  card.addEventListener('change', onChange);
  paint(noticeSupport(win).state, noticeSupport(win).missing);
  const ready = readSite();
  return {
    get state() { return current; },
    ready,
    refresh: async () => readSite(),
    destroy() { card.removeEventListener('click', onClick); card.removeEventListener('change', onChange); card.remove(); },
  };
}
