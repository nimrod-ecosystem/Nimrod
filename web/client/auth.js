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
const logins = new Map();            // credential -> { as, look: [url, user], over, marked, asking, quiet, since, covered }
const RELOADED_AT = 'nimrod:login-changed';
const AGAIN_MS = 60 * 1000;          // not twice in a minute, so that a site that kept saying no could not keep a page loading
const credential = (user) => JSON.stringify(authHeaders(user));
let startOver = () => {
  let last = 0;
  try { last = Number(sessionStorage.getItem(RELOADED_AT)) || 0; } catch { /* no storage: at once */ }
  const wait = Math.max(0, Math.min(AGAIN_MS, last + AGAIN_MS - Date.now()));
  const go = () => {
    try { sessionStorage.setItem(RELOADED_AT, String(Date.now())); } catch { /* as above */ }
    location.reload();
  };
  if (wait) notice((n) => n.cover('The sign-in on this browser changed. This page will load again in a moment.', go));
  setTimeout(go, wait);
};
// WHAT IT SAYS THEN (login_notice.js) IS FETCHED WHILE THE SITE STILL ANSWERS: once this page knows its login, when the page has
// nothing better to do. It is needed most when the site is down. If it is not here by then, the same words go up without it, so that
// a page that has gone quiet says why.
let getNotice = () => import('./login_notice.js');
let noticeHere = null, plainEl = null;
const loadNotice = () => (noticeHere ||= getNotice().catch((err) => { noticeHere = null; throw err; }));
const PRELOAD_BY_MS = 2000;           // on a page that is never idle. A guess: after the first screenful, and soon
const preloadNotice = () => {
  const go = () => loadNotice().catch(() => { /* asked again when it is needed */ });
  if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: PRELOAD_BY_MS }); else setTimeout(go, PRELOAD_BY_MS);
};
const plainNotice = {
  uncover() { plainEl?.remove(); plainEl = null; },
  cover(text, now) {
    plainNotice.uncover();
    const b = plainEl = document.createElement('button');
    b.type = 'button'; b.dataset.loginNotice = 'plain';
    b.textContent = `${text} Press here to load it now.`;
    b.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:2147483647;padding:2em;border:0;background:#fff;color:#111;font:1.25rem/1.4 system-ui,sans-serif;cursor:pointer';
    b.addEventListener('click', now);
    const put = () => { if (plainEl === b) (document.fullscreenElement || document.body).append(b); };
    if (document.body) put(); else document.addEventListener('DOMContentLoaded', put, { once: true });
  },
  say() { /* only ever said by a page that has just loaded: the site answers, and nothing has gone quiet */ },
};
const notice = (fn) => {
  let late;
  const wait = new Promise((_, no) => { late = setTimeout(() => no(new Error('no answer')), QUIET_MS); });
  Promise.race([loadNotice(), wait]).then((n) => { plainNotice.uncover(); fn(n); }, (err) => { console.error('login notice', err); fn(plainNotice); })
    .catch((err) => console.error('login notice', err)).finally(() => clearTimeout(late));
};
/** Where that comes from, for a suite. With nothing given, from the site again. */
export function noticeFrom(fn) { getNotice = fn || (() => import('./login_notice.js')); noticeHere = null; }
/** What happens when somebody else is signed in, for a suite, which can't be loaded again. */
export function onOtherLogin(fn) { startOver = fn; }
/** For a suite, which is many pages in one. */
export function forgetLogins() { logins.clear(); }

/** authHeaders, and whose rows this page has read. */
export function pageHeaders(user) {
  const as = logins.get(credential(user))?.as;
  return { ...authHeaders(user), ...(as ? { [READ_AS_HEADER]: as } : {}) };
}
/** Has somebody else signed in since this page was opened? Then nothing of it may be sent. */
export function pageIsOver(user) { return !!logins.get(credential(user))?.over; }
/** Says nothing more: this page is over, or the browser's mark says somebody signed out or in and the site has not said who yet. */
export function loginPaused() { return [...logins.values()].some((l) => l.over || l.quiet); }
/** This page is over: nothing on it is to be said at all. */
export function loginOver() { return [...logins.values()].some((l) => l.over); }
const onPause = new Set();
/** fn('quiet'): stop, and keep what is left to say. fn('on'): the same person, so say it. fn('over'): it is not to be said.
 *  fn('left'): still quiet, the site does not answer, and the browser itself says that this login left: a call is not kept up for it.
 *  Returns the way to stop hearing it. */
export function onLoginPause(fn) { onPause.add(fn); return () => onPause.delete(fn); }
function told(what) { for (const fn of [...onPause]) { try { fn(what); } catch (err) { console.error('login pause', err); } } }
/** A change on this page could not go in because the login changed. Said once the page has loaded again (login_notice.js). */
const NOT_SAVED = 'nimrod:not-saved';
export function changeNotSaved() { try { sessionStorage.setItem(NOT_SAVED, '1'); } catch { /* no storage: nothing to say it from */ } }
/** Every answer about a row comes past here. True when it is for somebody else than this page is. */
export function sawLogin(user, res, url = null) {
  const key = credential(user), is = logins.get(key), said = res.headers?.get?.(LOGIN_HEADER) || null;
  if (is?.over) return true;
  if (res.status === OTHER_LOGIN || (is && said && said !== is.as)) {
    logins.set(key, { ...is, over: true });
    told('over');
    startOver();
    return true;
  }
  if (!is && said && res.ok) { logins.set(key, { as: said, look: url && [url, user], over: false }); preloadNotice(); }
  return false;
}
// WHOSE BROWSER THIS IS, WITHOUT ASKING THE SITE (2026-12-30): a paired screen's key, or the mark the site leaves beside a sign-in
// (identity.py mark_browser), which goes with a sign-out, another sign-in, or a sign-in that ran out, on any page or tab. A copy
// kept on this device is used while the site gives no answer only when it was made with the same one.
const LOGIN_COOKIE = 'nimrod_login', LEAVE_COOKIE = 'nimrod_leave';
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
/**
 * WHERE THIS BROWSER KEEPS SOMETHING (2026-12-31): `name` while somebody is signed in, and a visitor's own place beside it while
 * nobody is. Signed out, a page can then neither open what was chosen or made by somebody signed in, nor write over it, and it is
 * all there again when they sign in. What a person with no account keeps is kept in the visitor's place, and stays.
 * What was kept before this was added has no word of who kept it, so it counts as a signed-in person's. AGAINST: somebody who
 * has no account chooses their folder once more. FOR: the other way round, a family's own files stay open to whoever sits down.
 */
export const keptPlace = (name) => (whoseHere() ? name : `visitor:${name}`);
// EVERY OPEN PAGE LOOKS AT THAT MARK, so that it does not wait for the site's next answer to learn that somebody signed out or in
// (2026-12-30; first_board.js did it first). When the mark stops being this page's login, the page is quiet and asks the site.
// Another login, or nobody: it is over, and loads again. The same login: the site's answer puts the mark back, and what was pressed
// meanwhile is said then (output.js).
//   ANOTHER LOGIN'S MARK, or word left by "Sign out" while the site was down: quiet until the site answers, and covered.
//   THE MARK ONLY GONE (a browser that cleared its cookies): nothing says anybody left. With no answer in QUIET_MS the page goes on
//     as it was, and goes on asking: a person's words are not taken away because a site is down.
// A page the mark never named (a paired screen, or one opened before there were marks) is left to the site's answers.
// How often: a quarter of a second, so a word being said stops before the next one, and four reads a second cost nothing that
// shows. A guess.
export const WHOSE_MS = 250;
export const QUIET_MS = 3000;        // as first_board.js ANSWER_MS: the site answers in about 0.14 s, so this is a site in trouble
const ASK_MS = 1000, ASK_MAX_MS = 30 * 1000;      // while the site gives no answer: a second, then twice as long each time, to half a minute
const saysLeft = () => !!(cookieNow(LOGIN_COOKIE) || cookieNow(LEAVE_COOKIE));       // asked only when the mark is not this page's
function lookAtMark() {
  if (!logins.size || getDeviceKey()) return;
  const now = cookieNow(LOGIN_COOKIE);
  for (const [key, is] of logins) {
    if (is.over) continue;
    if (now === is.as) {
      is.marked = true; is.asking = false;
      if (is.quiet) { is.quiet = is.covered = false; notice((n) => n.uncover()); if (!loginPaused()) told('on'); }
    } else if (is.marked) {
      if (!is.quiet && (!is.asking || saysLeft())) { is.quiet = true; told('quiet'); }
      if (!is.asking) { is.asking = true; is.since = Date.now(); askWho(key, ASK_MS); }
      if (is.quiet && Date.now() - is.since >= QUIET_MS) {
        if (saysLeft()) coverLeft(is); else { is.quiet = is.covered = false; if (!loginPaused()) told('on'); }
      }
    }
  }
}
/** Said once: also when the site neither answers nor refuses, and the question is still out. */
function coverLeft(is) {
  if (is.covered || is.over) return;
  is.covered = true;
  told('left');
  notice((n) => { if (is.covered && !is.over) n.cover('Somebody signed out or in on this browser. This page will load again when the site answers.', () => location.reload()); });
}
async function askWho(key, wait) {
  const is = () => logins.get(key) || {};
  const as = is().as;
  let res = null;
  try { res = await fetch('/api/me', { headers: { ...JSON.parse(key), [READ_AS_HEADER]: as }, signal: AbortSignal.timeout(ASK_MAX_MS) }); } catch { /* no answer */ }
  if (!is().asking || is().over) return;
  if (res && (res.status === 401 || res.status === OTHER_LOGIN || (res.ok && res.headers.get(LOGIN_HEADER) !== as))) {
    logins.set(key, { ...is(), over: true });
    told('over');
    startOver();
    return;
  }
  lookAtMark();                                    // the same login: its mark came with the answer
  if (!is().asking) return;
  if (!res?.ok && is().quiet && saysLeft()) coverLeft(is());
  setTimeout(() => { if (is().asking && !is().over) askWho(key, Math.min(ASK_MAX_MS, wait * 2)); }, wait);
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
const LEAVE_S = 60 * 60 * 24 * 30;      // as long as a sign-in lasts (app.py SESSION_S)
function leaveWord() {
  const mark = cookieNow(LOGIN_COOKIE);
  if (mark) document.cookie = `${LEAVE_COOKIE}=${mark}; Max-Age=${LEAVE_S}; path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
  document.cookie = `${LOGIN_COOKIE}=; Max-Age=0; path=/`;
}
// WHAT IS NOT SAVED YET IS SAVED FIRST (2026-12-30). Once somebody has signed out, nothing can be saved for them, and nothing of
// theirs is kept on the device for later. So "Sign out" and "Switch account" first ask every open page of this browser, this one
// too, to send what it has. They ask through localStorage: each write is heard by all the others.
const SAVE_FIRST = 'nimrod:save-first';
// How long another page has to say that it is saving (they answer in a few milliseconds), and how long the saves then have. Three
// seconds: longer than a save takes on a slow phone, and still an answer to somebody who wants to be signed out. Guesses.
const HEAR_MS = 120, SAVES_MS = 3000;
let saveNow = () => null;
/** state.js: what sends everything unsaved now. Returns a promise, or null when nothing is waiting. */
export function onSaveFirst(fn) { saveNow = fn; }
const tell = (text) => { try { localStorage.setItem(SAVE_FIRST, text); } catch { /* no storage: only this page is asked */ } };
export async function saveEverywhere({ hearMs = HEAR_MS, savesMs = SAVES_MS } = {}) {
  const id = Math.random().toString(36).slice(2), out = new Set();
  const hear = (e) => {
    const [of, what, page] = String(e.key === SAVE_FIRST ? e.newValue : '').split('|');
    if (of === id && what === 'wait') out.add(page); else if (of === id && what === 'done') out.delete(page);
  };
  window.addEventListener('storage', hear);
  const nap = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
  let mine = true;
  Promise.resolve(saveNow()).catch(() => {}).then(() => { mine = false; });
  tell(`${id}|ask`);
  await nap(hearMs);
  for (const until = Date.now() + savesMs; (mine || out.size) && Date.now() < until;) await nap(20);
  window.removeEventListener('storage', hear);
  try { localStorage.removeItem(SAVE_FIRST); } catch { /* as above */ }
  return !mine && !out.size;
}
function savesAsked(e) {
  const [id, what] = String(e.key === SAVE_FIRST ? e.newValue || '' : '').split('|');
  const saving = what === 'ask' ? saveNow() : null;
  if (!saving) return;
  const page = Math.random().toString(36).slice(2);
  tell(`${id}|wait|${page}`);
  saving.catch(() => {}).then(() => tell(`${id}|done|${page}`));
}
let going = false;
function signOutPressed(e) {
  const a = e.target?.closest?.('a[href^="/auth/logout"], a[href^="/auth/login?switch"]');
  if (!a) return;
  const out = a.getAttribute('href').startsWith('/auth/logout');
  // Into another tab, or somebody else is dealing with the press: nothing to wait with.
  if (e.defaultPrevented || e.type !== 'click' || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || (a.target && a.target !== '_self')) { if (out) leaveWord(); return; }
  e.preventDefault();
  if (going) return;
  going = true;
  saveEverywhere().catch(() => {}).then(() => { going = false; if (out) leaveWord(); location.href = a.href; });
}
if (typeof document !== 'undefined' && document.addEventListener) {
  for (const t of ['click', 'auxclick']) window.addEventListener(t, signOutPressed);
  window.addEventListener('storage', savesAsked);
  setInterval(lookAtMark, WHOSE_MS);
  try { if (sessionStorage.getItem(NOT_SAVED)) { sessionStorage.removeItem(NOT_SAVED); notice((n) => n.say('The sign-in on this browser changed, so this page loaded again. A change made here just before that was not saved.')); } } catch { /* no storage */ }
}

// How long the site has to say so before that counts as no answer. Without an end, a page opened while the site took requests and
// answered none waited for the browser to give up, minutes later. Ten seconds: about 70 times what the live site takes (0.14 s,
// 2026-12-30). FOR longer: a very slow connection. AGAINST: a page that could open from its copies waits. A guess.
export const ME_MS = 10000;
// A LATE ANSWER STILL COUNTS. On a connection where every answer takes longer than that, a question given up on and asked again was
// never answered, and the page did not open at all (tried 2026-12-30 with 12 s). So the first one that ran out of time is left out, and
// whoever asks next gets its answer. Only one: a site that answers none would otherwise use up the few connections a browser makes.
let slowOne = null;          // { user, answer }
/** Who is signed in here: { status, me, whose }. The page is that login's from this answer on, before it has read a row. Throws with no answer. */
export async function whoIsHere(user = null, waitMs = ME_MS) {
  const stop = new AbortController(), mine = meFromSite(user, stop.signal), before = slowOne?.user === user ? slowOne : null;
  mine.catch(() => {});
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(new DOMException('no answer in time', 'TimeoutError')), waitMs); });
  try {
    const got = await Promise.race([mine, late, ...(before ? [before.answer.catch(() => mine)] : [])]);
    slowOne = null;
    return got;
  } catch (err) {
    if (err?.name === 'TimeoutError') {
      if (before && slowOne === before) stop.abort();
      else {
        const kept = slowOne = { user, answer: mine };
        const over = () => { if (slowOne === kept) slowOne = null; };
        mine.then(() => setTimeout(over, waitMs), over);       // nobody asked again: an old answer is not news
      }
    }
    throw err;
  } finally { clearTimeout(timer); }
}
async function meFromSite(user, signal) {
  const res = await fetch('/api/me', { headers: authHeaders(user), signal });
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
