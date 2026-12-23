// site_feed.js — ONE ANSWER FROM THE SITE, KEPT FRESH (row 2.717): read when asked, again when the site says it changed
// (push.js), and every so often in case it did not say. For a list that is not a setting and not an event log, which have
// their own (state.js, events.js); this is the same polling they do, through the same poll_backoff.js.

import { authHeaders } from './auth.js';
import { nextPollDelay } from './poll_backoff.js';

// HOW OFTEN, ARGUED. With the live line up the site says at once, so the reads are only a safety net: once a minute, as
// events.js settles to. Without it, eight seconds: somebody waiting for the other's turn sees it before they wonder, and a
// panel left open costs about 450 small reads an hour. Both people being away for hours is the usual case, so no faster.
export const POLL_SLOW_MS = 60000;
export const POLL_MS = 8000;

/**
 * `url()` what to read ('' = nothing yet: asked again soon); `path()` the address the site names when it changes;
 * `news` { on(path, fn) -> off, up() -> bool } or null; `onData(body)`; `onFail(status)`.
 */
export function createSiteFeed({ url, path, user = null, news = null, onData, onFail = null, fetchImpl = (...a) => fetch(...a),
  pollMs = POLL_MS, slowMs = POLL_SLOW_MS, setT = (f, ms) => setTimeout(f, ms), clearT = (t) => clearTimeout(t) }) {
  let timer = null, dead = false, fails = 0, running = null, again = false, offNews = null, heard = '';
  function listen() {
    const p = path();
    if (!news || p === heard) return;
    try { offNews?.(); } catch { /* gone */ }
    heard = p;
    offNews = p ? news.on(p, () => { read(); }) : null;
  }
  async function once() {
    const u = url();
    if (!u) return;
    listen();
    try {
      const r = await fetchImpl(u, { headers: authHeaders(user), credentials: 'same-origin' });
      if (dead) return;
      if (!r.ok) { fails += 1; onFail?.(r.status); return; }
      const body = await r.json();
      if (dead) return;
      fails = 0;
      onData(body);
    } catch { fails += 1; if (!dead) onFail?.(0); }
  }
  /** Read now. Asked while a read is on its way: once more after it, so the last change is never the one missed. */
  function read() {
    if (dead) return Promise.resolve();
    if (running) { again = true; return running; }
    clearT(timer);
    running = (async () => { do { again = false; await once(); } while (again && !dead); })().finally(() => {
      running = null;
      if (!dead) timer = setT(read, news?.up?.() ? slowMs : nextPollDelay(url() ? pollMs : 1500, fails, slowMs));
    });
    return running;
  }
  return { read, destroy() { dead = true; clearT(timer); try { offNews?.(); } catch { /* gone */ } } };
}

/** Send one thing to the site: { ok, status, body, said } - `said` is the site's own sentence when it refused. */
export async function sendToSite(method, url, body, { user = null, fetchImpl = (...a) => fetch(...a) } = {}) {
  try {
    const r = await fetchImpl(url, { method, credentials: 'same-origin',
      headers: { ...authHeaders(user), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const got = await r.json().catch(() => null);
    return { ok: r.ok, status: r.status, body: got, said: !r.ok && typeof got?.detail === 'string' ? got.detail : '' };
  } catch { return { ok: false, status: 0, body: null, said: '' }; }
}
