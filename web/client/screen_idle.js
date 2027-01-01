// screen_idle.js: IS ANYBODY USING THIS SCREEN, AND "RELOAD ALL WHEN IDLE" (Mike, 2026-12-31: "a reload all when idle ... to reload all
// your devices when they're not doing anything", "two separate statuses, like idle with music and without music").
//
// ONE SIGN: { idle, music, since }. `idle` is the kiosk's own hold list (version_watch.js) answering null, music or not; `music` is sound
// playing here. A reload waits for idle AND no music; a computer lending itself to an AI may go by `idle` alone. Why a screen is busy
// (a call, a game) stays on the screen: `why()` is for its own code, and is not sent anywhere.
//
// RELOAD ALL: one press asks the site; every dashboard on the login hears it (push, and a look every POLL_MS), and each goes by its own
// sign, so nobody is interrupted. Nothing is kept per device: the site says how long ago it was asked, and a page that opened since
// then has already done it. So a reload can happen once per press and no more.
//
// ONE AT A TIME, AND WHO HAS IT (2026-12-31, "reload every device from here"): before it reloads, a screen asks the site for its turn
// (`turn`), and it says when it is here again, on which version (web/server/screen_updates.py). So the Devices page can name the screens that
// have the new version and the ones that did not answer, and a version that breaks a screen stops at the first one.
//
// BY ITSELF AT NIGHT (`nightNow`): the account's choice (none, until somebody chooses), each screen's own choice
// first. Same signs, same turns, in the two hours after the account's hour, on the screen's own clock.
//
// MUSIC: it goes when the music is paused or stops. "Next" is a gap too, and is taken only while every favorite is being shuffled, where
// the next song is a random one anyway, and only where the browser lets sound start with no press: elsewhere the music would not come back.

export const RELOAD_ALL_URL = '/api/me/reload';
export const RELOAD_ALL_TOPIC = 'screen/reload-all';
export const POLL_MS = 5 * 60 * 1000;      // as often as the version is asked for; the push line brings it sooner
export const CHECK_MS = 15 * 1000;         // "is it quiet yet", on the device: no request

/** This browser's own id for the list, made once and kept here. A screen added with a code is known by its key, not by this. */
export function browserId(storage) {
  const KEY = 'nimrod:screen-id';
  try {
    const had = storage.getItem(KEY);
    if (/^[a-z0-9]{12}$/.test(had || '')) return had;
    const id = [...crypto.getRandomValues(new Uint8Array(12))].map((n) => (n % 36).toString(36)).join('');
    storage.setItem(KEY, id);
    return id;
  } catch { return ''; }
}
/** "Chrome on Windows": what to call a browser nobody has named. PURE. */
export function browserName(ua = '') {
  const b = /Edg/.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|Chromium|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'A browser';
  const on = /iPhone/.test(ua) ? 'an iPhone' : /iPad/.test(ua) ? 'an iPad' : /Android/.test(ua) ? 'Android' : /CrOS/.test(ua) ? 'a Chromebook' : /Windows/.test(ua) ? 'Windows'
    : /Macintosh/.test(ua) ? 'a Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return on ? `${b} on ${on}` : b;
}

// Two hours: every screen of a house gets its turn (a minute or two each) with room for one that is in use, and it is over before morning.
export const NIGHT_HOURS = 2;
/** Whether this screen may update by itself now. `choice`: its own (true, false, or null for the account's). PURE. */
export function nightNow({ auto, hour, paired, choice = null } = {}, at = new Date()) {
  if (choice === false || !(auto === 'all' || (auto === 'paired' && paired))) return false;
  return Number.isInteger(hour) && (at.getHours() - hour + 24) % 24 < NIGHT_HOURS;
}

/** The sign. `hold()`: a reason or null. `music()`: is sound playing here. */
export function createScreenIdle({ hold = () => null, music = () => false, now = () => Date.now() } = {}) {
  let idle = null, since = now();
  const why = () => { try { return hold() || null; } catch { return 'unknown'; } };
  const playing = () => { try { return !!music(); } catch { return true; } };      // cannot tell: counts as playing
  return {
    why,
    now() {
      const is = why() === null;
      if (is !== idle) { idle = is; since = now(); }
      return { idle, music: playing(), since };
    },
  };
}

/** Whether the browser lets this page make sound with nobody having pressed anything (a Pi's launcher allows it). Asked at the start. */
export async function soundNeedsNoPress({ view = window, waitMs = 400 } = {}) {
  try {
    if (view.navigator?.userActivation?.hasBeenActive) return false;       // pressed already: it would say yes whatever the rule is
    const Ctx = view.AudioContext || view.webkitAudioContext;
    if (!Ctx) return false;
    const ctx = new Ctx();
    if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => { setTimeout(r, waitMs); })]);
    const ok = ctx.state === 'running' && !view.navigator?.userActivation?.hasBeenActive;
    ctx.close?.().catch?.(() => {});
    return ok;
  } catch { return false; }
}

/**
 * One screen's half. Returns { look, check, skipped, pending, start, destroy }.
 *   ask()          the site's answer: { ago } in seconds since somebody pressed (null: nobody has); throwing or null is no answer
 *                  `now_ago`, the same for "Reload now" on this one screen (Mike, 2027-01-01): it does not wait for music or a video
 *   sign           createScreenIdle's; `between({ force })` false while a video plays (not when forced) or a question is up
 *   turn()         may this screen go now (one at a time); throwing is a no
 *   onWait({ again })  it is still waiting; `again`: it was given its turn and did not go, so the site has to hear so
 *   act({ skip })  reload. `skipOk()`: "Next" may be taken as the gap now
 */
export function createReloadAll({ ask, sign, between = () => true, skipOk = () => false, turn = async () => true, act, onPending = null, onWait = null, now = () => Date.now(),
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (t) => clearTimeout(t), pollMs = POLL_MS, checkMs = CHECK_MS } = {}) {
  const opened = now();
  let pending = false, force = false, done = false, dead = false, pollT = null, checkT = null;
  const asked = async () => {
    let a = null;
    try { a = await ask(); } catch { return null; }
    if (!a || typeof a !== 'object') return null;
    const since = (s) => Number.isFinite(s) && s >= 0 && s * 1000 < now() - opened;
    force = since(a.now_ago);
    return force || since(a.ago);
  };
  function wait(again = false) {
    arm();
    try { onWait?.({ again }); } catch (err) { console.error('reload all', err); }
    return 'waiting';
  }
  function arm() {
    if (checkT !== null) clearTimer(checkT);
    checkT = pending && !dead && !done ? setTimer(() => { checkT = null; check(); }, checkMs) : null;
  }
  async function look() {
    if (dead || done) return 'gone';
    const is = await asked();
    if (dead || is === null) return 'no answer';
    if (is !== pending) { pending = is; try { onPending?.(pending); } catch (err) { console.error('reload all', err); } }
    return pending ? check() : 'nothing';
  }
  const quiet = (skip) => { const s = sign.now(); return skip ? [null, 'input'].includes(sign.why()) : s.idle && (force || !s.music) && between({ force }); };
  async function check(skip = false) {
    if (dead || done || !pending) return 'nothing';
    if (!quiet(skip)) return wait();
    // The site is asked once more: a reload while it does not answer is the browser's own error page.
    const is = await asked();
    if (dead || done) return 'gone';
    if (!is || !quiet(skip)) return wait();
    let mine = false;
    try { mine = await turn(); } catch { mine = false; }
    if (dead || done) return 'gone';
    if (!mine || !quiet(skip)) return wait(mine);
    done = true;
    try { act({ skip }); } catch (err) { console.error('reload all', err); }
    return 'acted';
  }
  function poll() { pollT = setTimer(() => { look().finally(() => { if (!dead) poll(); }); }, pollMs); }
  return {
    look, check: () => check(false), pending: () => pending,
    skipped: () => (pending && skipOk() ? check(true) : Promise.resolve('nothing')),
    start() { look(); poll(); },
    destroy() { dead = true; if (pollT !== null) clearTimer(pollT); if (checkT !== null) clearTimer(checkT); },
  };
}

/** FULL SCREEN AFTER A RELOAD: a browser started in full screen (a Pi's) stays so. One a page asked for ends with the page, and only a
 *  press brings it back, so there is one large button, gone after any press on it or once the screen is full. */
export function mountFullAgain({ host, enter, isFull = () => false, doc = document } = {}) {
  const el = doc.createElement('button');
  el.type = 'button';
  el.className = 'full-again';
  el.dataset.fullAgain = '';
  el.textContent = 'Back to full screen';
  el.style.cssText = 'position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:2147483000;min-height:72px;padding:0 36px;border-radius:36px;'
    + 'border:2px solid var(--accent,#2c6e49);background:var(--accent,#2c6e49);color:var(--on-accent,#fff);font:700 24px/1.2 var(--font,system-ui,sans-serif);cursor:pointer';
  const gone = () => { el.remove(); doc.removeEventListener('fullscreenchange', onChange); };
  const onChange = () => { if (isFull()) gone(); };
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => { e.stopPropagation(); gone(); try { enter(); } catch (err) { console.error('full screen again', err); } });
  doc.addEventListener('fullscreenchange', onChange);
  host.append(el);
  return { el, destroy: gone };
}
