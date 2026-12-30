// auth.js — the client's credential for talking to the coordination server.
//
// A paired device (the kiosk) holds a long random DEVICE SECRET and sends it as the
// `X-Device-Key` header on every request; the server maps it to the user. Pairing is
// one-time: launch the kiosk once with `?key=<secret>` and it's stored locally.
//
// When no device key is stored (the dev harness + tests), it falls back to the
// `X-Dev-User` override — which a prod server ignores, so it's harmless.

const KEY = 'nimrod:deviceKey';

export function getDeviceKey() {
  try { return localStorage.getItem(KEY) || ''; } catch { return ''; }
}

export function setDeviceKey(k) {
  try { if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); }
  catch { /* private mode — best effort */ }
}

// The auth header for every API request.
export function authHeaders(user) {
  const key = getDeviceKey();
  if (key) return { 'X-Device-Key': key };
  return user ? { 'X-Dev-User': user } : {};
}

// *** A FAILED FETCH USED TO ONLY SAY "SOMETHING FAILED," NEVER "YOUR SESSION IS
// GONE." *** Found 2026-09-15: a session that stopped validating server-side (a real
// account, mid-use — see NOTES_FROM_CODE.md the same day) left home.html showing
// "Signed in, but your screens could not be loaded. Reload to try again" — a message
// that can never be true, because reloading resends the exact same broken cookie. The
// only way out was typing `/auth/logout` into the address bar by hand, which nobody
// visiting this site would know to do. Every `throw new Error(...)` after a failed
// fetch, across every client file, embedded the HTTP status in the MESSAGE TEXT
// only ("... -> 401") — nothing a caller could check without parsing a string. This
// is that status, as a real property, so a catch block can ask "was this a session
// problem?" and answer honestly instead of guessing. Callers pass their own message
// (unchanged from before) so nothing about what gets logged or shown changes except
// that `err.status` now exists.
export function httpError(res, message) {
  const err = new Error(message);
  err.status = res.status;
  return err;
}

// The question a catch block actually wants answered: "should I tell this person to
// sign in again?" 401 (not authenticated at all) and 403 (authenticated, but refused)
// both mean the session/credential on hand will not get them back in — retrying the
// same request, or reloading the same page, changes nothing without a fresh sign-in.
export function isAuthError(err) {
  return err?.status === 401 || err?.status === 403;
}

// *** A PAGE SAYS WHOSE ROWS IT READ (2026-12-30; web/server/identity.py). *** Somebody can sign out and somebody else sign in,
// in another tab, while this page is open. The first answer says which login this page is (`sawLogin`); after that every read
// and save of a row names it (`pageHeaders`), and the site refuses one that names another login than the one signed in. Then
// this page is over: it sends nothing more and loads again, as the person who is signed in now.
// Kept by the credential, because a page may ask with more than one (the suites do).
const LOGIN_HEADER = 'X-Nimrod-Login', READ_AS_HEADER = 'X-Read-As';
const OTHER_LOGIN = 412;
const logins = new Map();            // credential -> { as, look: [url, user], over }
const RELOADED_AT = 'nimrod:login-changed';
const AGAIN_MS = 60 * 1000;          // not twice in a minute, so that a site that kept saying no could not keep a page loading
const credential = (user) => JSON.stringify(authHeaders(user));
let startOver = () => {
  let last = 0;
  try { last = Number(sessionStorage.getItem(RELOADED_AT)) || 0; } catch { /* no storage: at once */ }
  setTimeout(() => {
    try { sessionStorage.setItem(RELOADED_AT, String(Date.now())); } catch { /* as above */ }
    location.reload();
  }, Math.max(0, Math.min(AGAIN_MS, last + AGAIN_MS - Date.now())));
};
/** What happens when somebody else is signed in, for a suite, which can't be loaded again. */
export function onOtherLogin(fn) { startOver = fn; }

/** authHeaders, and whose rows this page has read. */
export function pageHeaders(user) {
  const as = logins.get(credential(user))?.as;
  return { ...authHeaders(user), ...(as ? { [READ_AS_HEADER]: as } : {}) };
}
/** Has somebody else signed in since this page was opened? Then nothing of it may be sent. */
export function pageIsOver(user) { return !!logins.get(credential(user))?.over; }
/** Every answer about a row comes past here. True when it is for somebody else than this page is. */
export function sawLogin(user, res, url = null) {
  const key = credential(user), is = logins.get(key), said = res.headers?.get?.(LOGIN_HEADER) || null;
  if (is?.over) return true;
  if (res.status === OTHER_LOGIN || (is && said && said !== is.as)) {
    logins.set(key, { ...is, over: true });
    startOver();
    return true;
  }
  if (!is && said && res.ok) logins.set(key, { as: said, look: url && [url, user], over: false });
  return false;
}
// WHOSE BROWSER THIS IS, WITHOUT ASKING THE SITE (2026-12-30): a paired screen's key, or the mark the site leaves beside a sign-in
// (identity.py mark_browser), which goes with a sign-out, another sign-in, or a sign-in that ran out, on any page or tab. A copy
// kept on this device is used while the site gives no answer only when it was made with the same one.
const LOGIN_COOKIE = 'nimrod_login';
const LAST_USER = 'nimrod:lastUser', LAST_WHOSE = 'nimrod:lastWhose';
/** A key's own mark (FNV-1a, 32 bits), so a copy knows the key again without holding it. */
function keyMark(key) {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  return `key:${h.toString(16)}`;
}
const cookieNow = (name) => { try { return document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))?.[1] || ''; } catch { return ''; } };
export function whoseHere() {
  const key = getDeviceKey();
  return key ? keyMark(key) : cookieNow(LOGIN_COOKIE);
}
/** The site said who is here: kept for the next time it cannot. */
export function rememberHere(user, whose) {
  try { localStorage.setItem(LAST_USER, user); localStorage.setItem(LAST_WHOSE, whose || ''); } catch { /* private mode */ }
}
/** Who the site last said was here, { user, whose }, if nothing on this browser says that has changed. Null otherwise. */
export function lastHere() {
  try {
    const user = localStorage.getItem(LAST_USER), whose = localStorage.getItem(LAST_WHOSE), now = whoseHere();
    // A paired screen that has not been open since this was added has no mark yet: its key is reason enough, as it was before.
    return user && now && (whose === now || (whose === null && getDeviceKey())) ? { user, whose: now } : null;
  } catch { return null; }
}
// SIGN OUT PRESSED WHILE THE SITE IS DOWN: the site cannot take the mark away, so the press does, and leaves word for the site to
// finish signing out when it is back (identity.py LEAVE_COOKIE). When the site is up, the sign-out itself takes the word away.
const LEAVE_COOKIE = 'nimrod_leave', LEAVE_S = 60 * 60 * 24 * 30;      // as long as a sign-in lasts (app.py SESSION_S)
const signOutPressed = (e) => {
  if (!e.target?.closest?.('a[href^="/auth/logout"]')) return;
  const mark = cookieNow(LOGIN_COOKIE);
  if (mark) document.cookie = `${LEAVE_COOKIE}=${mark}; Max-Age=${LEAVE_S}; path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
  document.cookie = `${LOGIN_COOKIE}=; Max-Age=0; path=/`;
};
if (typeof document !== 'undefined' && document.addEventListener) {
  for (const t of ['click', 'auxclick']) document.addEventListener(t, signOutPressed, true);
}

/** Who is signed in here: { status, me, whose }. The page is that login's from this answer on, before it has read a row. Throws with no answer. */
export async function whoIsHere(user = null) {
  const res = await fetch('/api/me', { headers: authHeaders(user) });
  const me = res.ok ? await res.json() : null;
  if (me?.user) sawLogin(me.user, res, '/api/me');
  // `whose` from the answer, not from the cookie: another tab may have changed that since.
  return { status: res.status, me, whose: me?.screen ? whoseHere() : res.headers.get(LOGIN_HEADER) || '' };
}
// Shown again after being away: ask first who is signed in, by reading a row this page has read before.
function lookAgain() {
  for (const { look, over } of [...logins.values()]) {
    if (look && !over) fetch(look[0], { headers: pageHeaders(look[1]) }).then((res) => { sawLogin(look[1], res); }).catch(() => {});
  }
}
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lookAgain(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) lookAgain(); });
}
