// Per-(user, profile, instance) OVERWRITE state handle — config/layout/settings.
//
// Server is the source of truth (architecture.md); this holds an in-memory mirror
// only — NO localStorage/IndexedDB store of record.
//
// Write policy is last-write-wins WITH optimistic concurrency (DECISIONS.md):
//   - every value carries a `version`;
//   - a PUT sends the version it read as `base_version`;
//   - the server rejects a stale write with 409 + the current truth;
//   - we rebase our still-pending keys onto that truth and retry.
// `pending` tracks exactly the keys we've changed since the last successful flush,
// so a rebase preserves a concurrent writer's other keys — no lost update.
//
// *** LOCAL-FIRST, NOT LOCAL-AS-FALLBACK (2026-09-10). ***
//
// `load()` used to ask the server and read the cache only when that request FAILED — so a
// SLOW server read exactly like a dead one: a bedside screen with a warm cache waited on the
// same round trip as one starting cold, because the cache never got a chance to answer first.
// Now, when a last-known-good copy exists, it renders IMMEDIATELY from that copy and corrects
// against the server in the background. The server is still the truth — nothing here keeps a
// stale value once the network answers — it just no longer gets to decide how long the first
// paint takes. See `stale()`/`staleSinceMs()` below for the other half: silently serving an old
// copy is the dangerous failure (it looks current and isn't), so this also tracks how long it's
// been since the server last actually answered, for a caller that wants to say so.

import { cacheGet, cacheSet } from './cache.js';
import { changeNotSaved, httpError, onSaveFirst, pageHeaders, pageIsOver, sawLogin } from './auth.js';
import { nextPollDelay, downPollDelay } from './poll_backoff.js';
import { rebaseRow } from './kept_stats.js';

// `cacheKey` (optional) opts this handle into OFFLINE RESILIENCE: every successful
// load caches {data,version} in localStorage, and a load renders that last-known-good
// copy immediately rather than waiting on the network at all. The server stays the
// source of truth — a background read corrects it the moment the network answers.
// Handles without a cacheKey behave exactly as before (no cache, no `stale()`). Used
// by the kiosk so a server blip — or just a slow one — doesn't blank or stall the
// screen; the dev harness leaves it off.
//
// `staleAfterMs` (default 3 minutes) is how long the server can go unconfirmed before
// `stale()` says so. Long enough that an ordinary blip or a slow response doesn't flap
// it, short enough that a screen that's genuinely been offline the whole visit says so
// well before anyone watching would otherwise wonder. A setting with a sensible
// default, not a claim that this number is the only right one.
// How long `saveNow` waits for an answer. A weak phone signal is usually answered in a few seconds; past this, "Saving…"
// tells nobody anything, and the row is read again to find out.
export const ANSWER_MS = 15 * 1000;
// The same value, whatever order its keys come back in (a database may keep its own order).
const plain = (v) => JSON.stringify(v ?? null, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
// The same value, and for a plain list of names the same names in any order: putting somebody on such a list again can move
// them to its end. Any other list keeps its order (the parts of a page): there a move is the change itself.
const names = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');
const sameLines = (a, b) => (names(a) && names(b) ? plain([...a].sort()) === plain([...b].sort()) : plain(a) === plain(b));

// *** A PAGE BEING CLOSED, OR PUT OUT OF SIGHT, SENDS WHAT IT HAS NOT SAVED (2026-12-30). *** A change waits `debounceMs` to be
// sent, and a page left before that lost it. Every row with something unsaved is in here, so a page with nothing unsaved
// sends nothing, however often a phone hides it. `leaving`: the page is going, so nothing waits for its turn any more.
let leaving = false;
const unsaved = new Set();       // each: send it now (`leave`, below)
onSaveFirst(() => (unsaved.size ? Promise.allSettled([...unsaved].map((go) => go())) : null));      // before somebody signs out
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('pagehide', () => { leaving = true; for (const go of [...unsaved]) go().catch(() => {}); });
  window.addEventListener('pageshow', () => { leaving = false; });
  // A phone may never say more than "hidden" before it closes a page. Seen again: whatever did not go then goes now.
  window.document?.addEventListener('visibilitychange', () => { for (const go of [...unsaved]) go(window.document.hidden).catch(() => {}); });
}
// The most a browser lets a page send as it closes is 64 KB, counted over everything it is sending (the fetch standard). A
// row past this is sent the plain way, which a closing page may not finish.
const PARTING_BYTES = 60 * 1024;
const CUT = Symbol('cut short');   // an ordinary save that was given up on because another was waiting
const LEFT = Symbol('sent by leave');   // an ordinary save that `leave` took over
const TURNED_BACK = Symbol('turned back');   // refused `maxRetries` times and once more, other devices having written each time

export function createState({ url, user, pollMs = 1500, debounceMs = 250, maxRetries = 5,
                               cacheKey = null, staleAfterMs = 3 * 60 * 1000,
                               // A ceiling on how slow polling is allowed to get during a
                               // sustained failure (a real outage, not a single dropped
                               // packet) — see poll_backoff.js. One minute is a floor-to-
                               // ceiling default, not a claim it's the only right number:
                               // slow enough that an hours-long outage stops costing
                               // meaningful bandwidth, fast enough that recovery is noticed
                               // within a minute of the server actually coming back (the
                               // very next success resets to `pollMs` immediately anyway).
                               pollBackoffMaxMs = 60 * 1000,
                               // Optional push.js handle (see push.js and events.js's
                               // identical option). When given and connected, this handle
                               // subscribes to its OWN `url` for an instant refetch the
                               // moment a PUT anywhere tells the server this changed, and the
                               // timer-based poll below backs off to `pollBackoffMaxMs`
                               // instead of `pollMs` — never off, since push has no delivery
                               // guarantee. Omit it and this behaves exactly as it always has.
                               push = null,
                               // *** OPTIONAL: A FINER REBASE FOR A REFUSED WRITE (2026-10-04). *** The
                               // default rebase (`flush`, the 409 leg) keeps this handle's changed TOP-LEVEL
                               // keys wholesale, which is right for a row of independent settings and wrong
                               // for one whose whole arrangement sits under one key (a screen's `kiosk`).
                               // `merge(base, mine, theirs) -> { data, lost }` replaces it: `base` is the
                               // doc as the server last confirmed it to this handle, `mine` this handle's
                               // copy, `theirs` the server's truth from the refusal (doc_merge.js
                               // `mergeSettingsDoc`). `onLost(lost)` hears any part of a local change that
                               // could not be kept, so the caller can say so. Omit both and the rebase is
                               // exactly what it always was.
                               merge = null, onLost = null,
                               // `onRefused(status)`: the server answered a write, and the answer is no (a bad name, too big, not
                               // allowed). Asking again will not change it, so the person can be told. Not a server that is busy, down,
                               // or away, nor a sign-in that ran out: those are tried again and have their own words.
                               onRefused = null,
                               // On a dashboard shared with this login the site keeps some things and not others (seats.py).
                               // `onNotKept(names)`: a write went in, without these top-level keys of it. This handle then holds
                               // what the site has, so the next write does not send them again.
                               onNotKept = null, answerMs = ANSWER_MS }) {
  let data = {};
  // The doc as the server last CONFIRMED it to this handle (a read, an accepted write, a refusal's truth):
  // the common ancestor a `merge` needs. Kept for every handle; read only when `merge` is given.
  let serverData = {};
  let version = 0;
  let loaded = false;
  let dirty = false;
  let pending = {};        // keys changed since last successful flush
  // PUTs in flight (2026-10-04). While one is, a read can answer with the doc from BEFORE it; adopting
  // that replaced the mirror with a copy missing the write, and once the write's new version landed the
  // poll saw "same version" and never corrected it. A read is skipped while a write is out, as while dirty.
  let writing = 0;
  let putTimer = null;
  let pollTimer = null;
  let unsubscribePush = null;
  // 0 = the server has never once answered this handle. Set on every confirmed response —
  // a 200 with unchanged data is still proof it answered, not just a changed one.
  let lastServerOkAt = 0;
  const createdAt = Date.now();
  const subscribers = new Set();
  // (row 2.164, 2026-10-31) HAS THE SERVER ANSWERED THE FIRST LOAD YET? `load()` from the cache returns at once and
  // corrects in the background, so a caller painting from this row cannot tell "the server's answer" from "this
  // device's last copy" -- which on a screen was one of the three themes painted on every load (the screen's row as
  // this device last saw it, then the server's). `answered()` resolves true when the first load has the server's
  // answer (applied, or its read was held for a local change), false when that read failed (the cache stands).
  let answer = null;
  let answeredOk = null;   // null: not yet; true / false once known
  const answeredP = new Promise((res) => { answer = (ok) => { if (answeredOk === null) { answeredOk = !!ok; res(answeredOk); } }; });

  const snapshot = () => structuredClone(data);

  // After a merge, a key still to be sent is sent as merged. As it was before, it would take the other page's part out again
  // wherever it goes by itself and not with the whole row (sendChanges).
  function pendingAsMerged() { for (const k of Object.keys(pending)) pending[k] = data[k]; }

  function notify() {
    const snap = snapshot();
    for (const fn of [...subscribers]) {
      try { fn(snap); } catch (err) { console.error('state subscriber error', err); }
    }
  }

  // Somebody else is signed in now (auth.js): what has not been sent is not for their account, and what is here is not theirs.
  let signedOut = false;            // the last save was answered "sign in"
  function isOver() {
    if (!pageIsOver(user)) return false;
    clearTimeout(putTimer);
    if (Object.keys(pending).length) changeNotSaved();
    pending = {}; dirty = false;
    return true;
  }

  async function fetchServer(signal) {
    const res = await fetch(url, { headers: pageHeaders(user), ...(signal ? { signal } : {}) });
    if (sawLogin(user, res, url)) { isOver(); throw httpError(res, `GET ${url} -> another login`); }
    if (!res.ok) throw httpError(res, `GET ${url} -> ${res.status}`);
    const body = await res.json();
    return { data: body.data || {}, version: body.version || 0 };
  }

  // Applies a confirmed server read. `forceNotify` covers the cold-load case, where there
  // was nothing on screen yet to compare against.
  function applyServer(server, { forceNotify = false } = {}) {
    lastServerOkAt = Date.now();
    const changed = server.version !== version || JSON.stringify(server.data) !== JSON.stringify(data);
    data = server.data;
    serverData = server.data;
    version = server.version;
    loaded = true;
    if (cacheKey) cacheSet(`state:${cacheKey}`, { data, version });
    if (changed || forceNotify) notify();
  }

  async function load() {
    if (cacheKey) {
      const c = cacheGet(`state:${cacheKey}`);
      if (c) {
        data = c.data || {};
        serverData = data;
        version = c.version || 0;
        loaded = true;
        notify();                    // instant render from the last-known-good copy
        // Correct against the real server in the background. Never blocks the caller
        // that is already showing something, and never throws past this point — a
        // failure here just means `stale()` starts counting, not an exception nobody
        // is awaiting.
        // (2026-10-04: NOT over a local change made since -- that used to replace the mirror the
        // change was in, so the next write sent the server's copy without it. The handle keeps
        // the cache's version, so that write is refused and rebased like any other stale one.)
        const at = version;
        fetchServer().then((s) => { if (dirty || writing || version !== at) lastServerOkAt = Date.now(); else applyServer(s); answer(true); })
          .catch(() => { answer(false); /* stays on the cache */ });
        return snapshot();
      }
    }
    // No cache to render from — nothing to show early, so this leg behaves as it
    // always did: wait for the network, and fall back only if it fails outright.
    try {
      const server = await fetchServer();
      // Something was set before the first answer came (a game begun, a setting pressed): it is laid over the answer, not
      // replaced by it, and still goes out (row 2.767).
      if (dirty && Object.keys(pending).length) {
        const base = serverData, mine = data;
        applyServer(server);
        let r = null;
        if (typeof merge === 'function') { try { r = merge(base, mine, server.data); } catch (err) { console.error('state: merge', err); } }
        if (r?.data && typeof r.data === 'object') {
          data = r.data; pendingAsMerged();
          if (r.lost?.length && typeof onLost === 'function') { try { onLost(r.lost); } catch (err) { console.error('state: onLost', err); } }
        } else {
          data = rebaseRow(server.data, pending);
          if (pending.stats) pending.stats = data.stats;
        }
        notify();
      } else applyServer(server, { forceNotify: true });
      answer(true);
      return snapshot();
    } catch (err) {
      answer(false);
      if (cacheKey) {
        const c = cacheGet(`state:${cacheKey}`);
        if (c) { data = c.data || {}; serverData = data; version = c.version || 0; loaded = true; notify(); return snapshot(); }
      }
      throw err;
    }
  }

  // Is this handle currently showing a copy it hasn't been able to confirm with the
  // server recently? Only meaningful for a handle with a cache to fall back on — one
  // without has no persisted copy to silently go stale on in the first place.
  function stale(now = Date.now()) {
    if (!cacheKey) return false;
    if (!lastServerOkAt) return loaded && now - createdAt >= staleAfterMs;
    return now - lastServerOkAt >= staleAfterMs;
  }

  // How long it's actually been, for a label that wants to say more than "stale" — null
  // when it isn't (so a caller doesn't have to re-check `stale()` to know whether the
  // number means anything).
  function staleSinceMs(now = Date.now()) {
    if (!stale(now)) return null;
    return lastServerOkAt ? now - lastServerOkAt : now - createdAt;
  }

  function set(patch) {
    if (isOver()) return;
    data = { ...data, ...patch };
    Object.assign(pending, patch);
    dirty = true;
    unsaved.add(leave);
    notify();
    clearTimeout(putTimer);
    if (leaving) { leave().catch(() => {}); return; }
    putTimer = setTimeout(() => { flush().catch((e) => console.error(e)); }, debounceMs);
  }

  // *** ONE SAVE AT A TIME FOR A ROW (2026-12-30). *** Two could be out at once. When another device had written meanwhile,
  // each was refused and put its own keys on the row it was told of, dropping the other's from this copy; the first one's
  // yes then named a version that copy was not, and the next save sent it without the first one's setting, and was taken.
  // So a save waits for the one before it. What is on the page never waits: `set` shows it at once, and all that is set
  // while one is out goes in ONE save after it, so a slider dragged on a slow site has one out and one waiting, not forty.
  let busy = false;
  const line = [];
  let waitingFlush = null;     // the one ordinary save that is waiting, which everybody who asks meanwhile shares
  let lastFlush = null;        // the ordinary save last begun
  let turnedBack = 0;          // how many times in a row a save was TURNED_BACK
  let out = null;              // the ordinary save that is out: { ctrl, at, timer, sending }
  let tried = [];              // what was sent since the row was last known: any of it may be on the site
  function inTurn(job) {
    return new Promise((res, rej) => {
      const next = () => { const go = line.shift(); if (go) go(); else busy = false; };
      const go = () => { busy = true; job().then((v) => { next(); res(v); }, (err) => { next(); rej(err); }); };
      if (busy) { line.push(go); hurry(); } else go();
    });
  }
  // An ordinary save has no end of its own: on a slow site it is left to finish. With another one waiting it is given
  // `answerMs`, then cut short, and what it carried goes with the next. (If the site had taken it in after all, the next
  // one is refused as out of date and put on top of it, as ever.)
  function hurry() {
    if (!line.length || !out || out.timer) return;
    const mine = out;
    mine.timer = setTimeout(() => { mine.cut = true; mine.ctrl.abort(); }, Math.max(0, mine.at + answerMs - Date.now()));
  }

  function flush() {
    clearTimeout(putTimer);
    // Nothing waits, but a save may still be out, or going again after a refusal: it is done when that is.
    if (isOver() || !Object.keys(pending).length) { dirty = false; return parting || (busy && lastFlush) || Promise.resolve(); }
    if (leaving) return leave();
    if (waitingFlush) return waitingFlush;
    const waits = busy;
    const go = () => { waitingFlush = null; lastFlush = mine; return send(); };
    let mine = null;
    mine = inTurn(go).then(async (r) => {
      if (r !== CUT && r !== TURNED_BACK) { turnedBack = 0; settled(); return undefined; }
      // Other devices keep getting in first: not saved, so nobody is told it is. The change stays on the page and is tried
      // again more and more slowly, out of the line, so a save that comes meanwhile goes at once and takes it along.
      if (r === TURNED_BACK) { turnedBack += 1; await new Promise((ok) => { setTimeout(ok, nextPollDelay(pollMs, turnedBack, pollBackoffMaxMs)); }); }
      if (Object.keys(pending).length) return flush();
      return lastFlush === mine ? undefined : lastFlush;     // its keys are still to go, or are in the one now out
    });
    if (waits) waitingFlush = mine; else lastFlush = mine;
    return mine;
  }

  // *** THE LAST CHANGES OF A PAGE THAT IS GOING. *** Nobody will be here to put them on the row again if they are refused, and a
  // save already out may get in first. So only what was changed goes, with what this page knew to be there: the row as last
  // read, or what it had itself sent. The site puts it on the row as it then is, and leaves alone whatever another device has
  // changed since (last_changes.py). Nothing is kept on the device: a copy there could go out later, over something newer or
  // under somebody else's sign-in. What this does not save is a change made with no connection and the page closed on it.
  // If the page stays after all (a phone hides one often), the answer is taken in like any other. If it did not go, the change
  // is still here, and goes THIS way next time too: by then it may be hours old.
  let parting = null;          // the last changes that are out, if any
  let asks = false;            // some were sent and not answered, so the next save of them is one of these too
  function leave(hidden = true) {
    if (isOver()) { settled(); return Promise.resolve(); }
    // It was answered "sign in": it does not go again by itself, only once a read has said that this is still the same person.
    if (signedOut) return hidden ? Promise.resolve() : stillThem();
    if (!hidden && !asks) return Promise.resolve();       // seen again, and nothing left over: the ordinary save sends it
    clearTimeout(putTimer);
    if (parting && !(leaving && Object.keys(pending).length)) return parting.then(() => (Object.keys(pending).length ? leave() : undefined));
    if (out && !out.left) { out.left = true; pending = { ...out.sending, ...pending }; out.ctrl.abort(); }
    if (!Object.keys(pending).length) { settled(); return Promise.resolve(); }
    const mine = sendChanges().finally(() => { if (parting === mine) parting = null; settled(); });
    parting = mine;
    mine.catch(() => {});
    return mine;
  }
  async function stillThem() {
    try { await fetchServer(); } catch { pollFailures++; return; }
    pollFailures = 0; signedOut = false;
    flush().catch((err) => console.error(err));
  }
  function settled() { if (!Object.keys(pending).length && !out && !parting) unsaved.delete(leave); }

  async function sendChanges() {
    const mine = pending;
    const was = Object.fromEntries(Object.keys(mine).map((k) => [k, [serverData[k] ?? null, ...tried.filter((t) => k in t).map((t) => t[k] ?? null)]]));
    tried.push(mine);
    pending = {};
    dirty = false;
    let res = null, body = null;
    writing++;
    try {
      const text = JSON.stringify({ changes: mine, was }, (_k, v) => (v === undefined ? null : v));
      res = await fetch(url, { method: 'PATCH', headers: { ...pageHeaders(user), 'Content-Type': 'application/json' },
        body: text, ...(new Blob([text]).size <= PARTING_BYTES ? { keepalive: true } : {}) });
      if (res.ok) body = await res.json();
    } catch (err) {
      pending = { ...mine, ...pending }; dirty = true; asks = true; throw err;
    } finally { writing--; }
    signedOut = res.status === 401;
    if (sawLogin(user, res)) { changeNotSaved(); isOver(); return; }
    if (res.ok) {
      asks = false;
      const theirs = body.data || {};
      const now = { ...data };
      for (const k of Object.keys(mine)) if (!(k in pending)) { if (k in theirs) now[k] = theirs[k]; else delete now[k]; }
      const moved = JSON.stringify(now) !== JSON.stringify(data);
      data = now;
      adopt(theirs, body.version || 0);
      if (moved) notify();
      if (Array.isArray(body.not_kept) && body.not_kept.length && typeof onNotKept === 'function') { try { onNotKept(body.not_kept); } catch (err) { console.error('state: onNotKept', err); } }
      return;
    }
    pending = { ...mine, ...pending }; dirty = true;
    asks = res.status >= 500 || [401, 408, 409, 429].includes(res.status);       // 409: others kept getting in first
    if (!asks && res.status !== 405 && typeof onRefused === 'function') { try { onRefused(res.status); } catch (err) { console.error('state: onRefused', err); } }
    throw httpError(res, `PATCH ${url} -> ${res.status}`);
  }

  async function send(retries = maxRetries) {
    if (parting) await parting;               // the page was hidden, and is still here: after what went then
    if (isOver()) return;
    if (!Object.keys(pending).length) { dirty = false; return; }
    if (asks) { await leave(); return; }

    const sending = { ...pending };   // the keys this attempt is responsible for
    const sent = data;                // the doc this attempt sends (`data` is replaced, never mutated)
    pending = {};
    dirty = false;

    let res, body = null;
    const mine = { ctrl: new AbortController(), at: Date.now(), timer: null, cut: false, sending };
    tried.push(sending);
    writing++;
    out = mine;
    hurry();
    try {
      res = await fetch(url, {
        method: 'PUT',
        headers: { ...pageHeaders(user), 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: sent, base_version: version }),
        signal: mine.ctrl.signal,
      });
      if (res.ok || res.status === 409) body = await res.json();     // the version, or { data, version }: the server's truth
    } catch (err) {
      writing--;
      if (mine.left) { await parting; return LEFT; }
      pending = { ...sending, ...pending }; dirty = true;
      if (mine.cut) return CUT;
      throw err;
    } finally {
      clearTimeout(mine.timer);
      if (out === mine) out = null;
    }
    // `leave` has sent its settings, answered or not; whoever asked for this one hears when that is answered.
    if (mine.left) { writing--; await parting; return LEFT; }

    try {
      signedOut = res.status === 401;
      if (sawLogin(user, res)) { changeNotSaved(); isOver(); return; }
      if (res.ok) {
        version = body.version;
        serverData = sent;
        tried = [];
        lastServerOkAt = Date.now();          // a write the server accepted is proof it's there
        if (cacheKey) cacheSet(`state:${cacheKey}`, { data, version });
        if (Array.isArray(body.not_kept) && body.not_kept.length && typeof onNotKept === 'function') {
          try {
            const got = await fetchServer(AbortSignal.timeout(answerMs));      // (an end to it: the next save waits for this one)
            // Not over a change made while that read was out: still to send, being sent (`writing` counts this write too), or sent.
            if (!dirty && writing === 1 && got.version >= version) {
              data = got.data; serverData = data; version = got.version;
              if (cacheKey) cacheSet(`state:${cacheKey}`, { data, version });
              notify();
            }
          } catch { /* the next read brings it */ }
          try { onNotKept(body.not_kept); } catch (err) { console.error('state: onNotKept', err); }
        }
        return;
      }

      if (res.status === 409) {
        const theirs = body.data || {};
        tried = [];
        lastServerOkAt = Date.now();          // a 409 still means the server answered
        if (typeof merge === 'function') {
          // The finer rebase (see the option): base = what the server last confirmed to us.
          let r = null;
          try { r = merge(serverData, data, theirs); } catch (err) { console.error('state: merge', err); r = null; }
          if (r && r.data && typeof r.data === 'object') {
            serverData = theirs;
            version = body.version || 0;
            data = r.data;
            if (Array.isArray(r.lost) && r.lost.length && typeof onLost === 'function') {
              try { onLost(r.lost); } catch (err) { console.error('state: onLost', err); }
            }
            // Nothing of ours left to send (every local change gave way): adopt the truth, done.
            if (JSON.stringify(data) === JSON.stringify(theirs) && !Object.keys(pending).length) {
              dirty = false;
              if (cacheKey) cacheSet(`state:${cacheKey}`, { data, version });
              notify();
              return;
            }
            pending = { ...sending, ...pending };
            pendingAsMerged();
            notify();
            if (retries > 0) return send(retries - 1);
            dirty = true;
            return TURNED_BACK;
          }
          // A merge that failed falls through to the ordinary rebase rather than losing the write.
        }
        pending = { ...sending, ...pending };        // keep our keys to retry
        data = rebaseRow(theirs, pending);           // rebase onto truth (a game's `stats` keep the higher numbers)
        if (pending.stats) pending.stats = data.stats;
        serverData = theirs;
        version = body.version || 0;
        notify();
        if (retries > 0) return send(retries - 1);
        dirty = true;
        return TURNED_BACK;
      }

      pending = { ...sending, ...pending }; dirty = true;
      if (typeof onRefused === 'function' && res.status >= 400 && res.status < 500 && ![401, 408, 429].includes(res.status)) {
        try { onRefused(res.status); } catch (err) { console.error('state: onRefused', err); }
      }
      throw httpError(res, `PUT ${url} -> ${res.status}`);
    } finally {
      writing--;
    }
  }

  // *** A SAVE THAT SHOWS NOTHING UNTIL THE SERVER HAS ANSWERED (2026-12-30; access_save.js says why). *** `set` shows a
  // change at once and sends it later; for who may see a screen, that said "done" before anybody knew. `change` is a patch,
  // or a function from the row as the SERVER has it to a patch (null: nothing to do), asked again after a conflict.
  // Resolves, never rejects: { ok: true }, or { ok: false, status, checked } with this handle's copy as it was. `status` 0:
  // no answer; `checked`: the row was read afterwards, and the change is not in it.
  // It takes its turn with the ordinary saves (`inTurn`), and has an end of its own, so nothing waits on it for good.
  // `late`: no answer came, and the change was not in the row when it was read. It may still go in after that.
  function saveNow(change) { return inTurn(() => sendNow(change)); }
  async function sendNow(change) {
    for (let tries = maxRetries; tries >= 0; tries--) {
      if (isOver()) return { ok: false, status: 0, checked: true };
      const base = serverData;
      const patch = typeof change === 'function' ? change(structuredClone(base)) : change;
      if (!patch) return { ok: false, status: 0, checked: true };
      const doc = { ...base, ...patch };
      const on = version;             // what this save is put on: the row it is taken into, or not at all
      let res = null, body = null;
      writing++;
      try {
        res = await fetch(url, { method: 'PUT', headers: { ...pageHeaders(user), 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: doc, base_version: version }), signal: AbortSignal.timeout(answerMs) });
        if (res.ok || res.status === 409) body = await res.json();
      } catch { res = null; } finally { writing--; }
      if (res && sawLogin(user, res)) { isOver(); return { ok: false, status: res.status, checked: true }; }
      if (!res || res.status >= 500 || res.status === 408) return lostAnswer(change, patch, on);
      if (res.ok) {
        const left = Array.isArray(body.not_kept) ? body.not_kept : [];
        if (left.length) {
          try { const got = await fetchServer(AbortSignal.timeout(answerMs)); adopt(got.data, got.version); } catch { askAgain(); }
          if (Object.keys(patch).some((k) => left.includes(k))) return { ok: false, status: 403, checked: true };
        } else if ((body.version || 0) >= version) adopt(doc, body.version || 0);
        return { ok: true };
      }
      if (res.status !== 409) return { ok: false, status: res.status, checked: true };
      adopt(body.data || {}, body.version || 0);
    }
    return { ok: false, status: 409, checked: true };
  }

  // The write may have gone in and only its answer been lost: the row itself says which. It is in when making the change
  // again would change nothing. The list sent is not looked for as it was: another device may have added to it since.
  async function lostAnswer(change, patch, on) {
    try {
      const got = await fetchServer(AbortSignal.timeout(answerMs));
      adopt(got.data, got.version);
      const again = typeof change === 'function' ? change(structuredClone(got.data)) : patch;
      if (again && Object.keys(again).every((k) => sameLines(got.data[k], again[k]))) return { ok: true };
      // The row has moved on since, so the server would now refuse it: it is not coming.
      if (got.version > on) return { ok: false, status: 0, checked: true };
      askAgain(1, on);
      return { ok: false, status: 0, checked: true, late: true };
    } catch { askAgain(1, on); return { ok: false, status: 0, checked: false }; }
  }

  // The server's copy of the row, with whatever this handle has changed and not yet sent kept on top.
  function adopt(theirs, v) {
    // An answer from before one already taken in. Its row would drop what came since, and a write whose own answer was still
    // on its way could then send the row without it.
    if (v < version) { lastServerOkAt = Date.now(); return; }
    const before = JSON.stringify(data);
    let mine = null;
    if (typeof merge === 'function') {
      try { mine = merge(serverData, data, theirs); } catch (err) { console.error('state: merge', err); mine = null; }
    }
    if (mine?.data && typeof mine.data === 'object') {
      data = mine.data;
      pendingAsMerged();
      if (mine.lost?.length && typeof onLost === 'function') { try { onLost(mine.lost); } catch (err) { console.error('state: onLost', err); } }
    } else {
      const local = Object.fromEntries(Object.keys(data).filter((k) => plain(data[k]) !== plain(serverData[k])).map((k) => [k, data[k]]));
      data = Object.keys(local).length ? rebaseRow(theirs, local) : theirs;
      if (pending.stats) pending.stats = data.stats;
    }
    serverData = theirs;
    tried = [];
    version = v;
    loaded = true;
    lastServerOkAt = Date.now();
    if (cacheKey) cacheSet(`state:${cacheKey}`, { data, version });
    if (JSON.stringify(data) !== before) notify();
  }

  // Nobody could be asked: ask until somebody answers, then stop (a page may not be polling this row at all). `late`: a
  // change put on that version may still go in, so go on looking after an answer too, less and less often, until the row has
  // moved past it (it is in, or can no longer be taken) or the looks are as far apart as a poll gets.
  let askTimer = null;
  function askAgain(tries = 1, late = null) {
    clearTimeout(askTimer);
    const wait = nextPollDelay(pollMs, tries, pollBackoffMaxMs);
    askTimer = setTimeout(async () => {
      let settled = false;
      try {
        const got = await fetchServer(AbortSignal.timeout(answerMs));
        settled = late === null || got.version > late || wait >= pollBackoffMaxMs;
        if (askTimer !== null && !writing) adopt(got.data, got.version);
      } catch { /* asked again below */ }
      if (askTimer !== null && !settled) askAgain(tries + 1, late);
    }, wait);
  }

  // Cross-device convergence. Never overwrites a dirty mirror; adopts the server's
  // data+version otherwise. Server push (SSE) — the `push` option above — makes this fast
  // when a caller has a shared connection to give it; without one (or while it's down) this
  // is still the whole mechanism, polling on its own.
  //
  // *** BACKS OFF ON FAILURE, RESETS ON SUCCESS. *** Found 2026-09-15: this used to be a
  // bare `setInterval` that never stopped or slowed down, success or failure alike. During
  // a real database outage every open kiosk kept polling every `pollMs` (default 1.5s)
  // regardless — for HOURS, since a kiosk is designed to run unattended for as long as the
  // screen is on. Every one of those requests still costs real network transfer even when
  // it fails, and none of them could possibly have succeeded while the database was down.
  // A `setInterval` can't vary its own delay, so this is a self-rescheduling `setTimeout`
  // chain instead — see poll_backoff.js for the actual math and why it resets immediately
  // rather than ramping back up slowly.
  let pollFailures = 0;
  // *** SEPARATE FROM `pollTimer`, ON PURPOSE. *** A tick already in flight (awaiting
  // `fetch`) holds no live timer at all — `pollTimer` still names the handle that fired TO
  // START this tick, which is now meaningless to cancel. Without its own flag, calling
  // `destroy()` while a tick is mid-fetch does nothing: `clearTimeout` cancels a timer that
  // already fired, the in-flight tick finishes anyway, and it reschedules ITSELF right back
  // — a "destroyed" handle quietly still polling. Caught by state_events_backoff_test.html
  // testing several handles back to back, not by reasoning about it in advance.
  let pollStopped = false;

  // Shared by the timer tick AND a push notification — a push saying "this changed" does
  // exactly what a poll tick would have done anyway: ask, and skip asking at all while a
  // local edit is still pending (the same `dirty` guard as before push existed).
  async function pollOnce() {
    if (isOver() || writing) return;
    // A change is waiting because nobody was signed in. It does not go again by itself: first a read, which names this page's
    // login, has to be answered. (Somebody else's answer ends this page, and the change with it.)
    if (dirty && signedOut) { await stillThem(); return; }
    if (dirty) return;
    const at = version;
    try {
      const res = await fetch(url, { headers: pageHeaders(user) });
      if (sawLogin(user, res, url)) { isOver(); return; }
      if (!res.ok) {
        pollFailures++;
      } else {
        pollFailures = 0;
        const body = await res.json();
        lastServerOkAt = Date.now();          // answered, whether or not anything changed
        // (2026-10-04: asked again AFTER the read -- a local change or a write made while it was out
        // must not be replaced by a copy from before it. The next tick asks again.)
        // Nor by one from before a write that has been answered since (`version` moved while it was out).
        if (dirty || writing || version !== at) return;
        if ((body.version || 0) !== version &&
            JSON.stringify(body.data || {}) !== JSON.stringify(data)) {
          data = body.data || {};
          serverData = data;
          version = body.version || 0;
          if (cacheKey) cacheSet(`state:${cacheKey}`, { data, version });
          notify();
        }
      }
    } catch { pollFailures++; }
  }

  function startPolling() {
    if (pollTimer) return;
    pollStopped = false;
    const tick = async () => {
      await pollOnce();
      if (pollStopped) return;
      // Push connected: this fetch is a slow safety net, not the primary signal (see
      // events.js's identical comment) — idles at `pollBackoffMaxMs` regardless of
      // `pollFailures`, since a push failure mode is exactly the sustained-failure case
      // that ceiling already covers.
      const delay = (push && push.isConnected())
        ? pollBackoffMaxMs
        : nextPollDelay(downPollDelay(pollMs, push?.downFor?.()), pollFailures, pollBackoffMaxMs);
      pollTimer = setTimeout(tick, delay);
    };
    pollTimer = setTimeout(tick, pollMs);
    if (push) unsubscribePush = push.subscribe(url, pollOnce);
  }

  function subscribe(fn) {
    subscribers.add(fn);
    if (loaded) { try { fn(snapshot()); } catch (err) { console.error(err); } }
    return () => subscribers.delete(fn);
  }

  function destroy() {
    pollStopped = true;                          // stops a tick already in flight from rescheduling
    clearTimeout(pollTimer); pollTimer = null;   // a setTimeout chain now, not an interval
    clearTimeout(putTimer);
    if (!busy && !parting) unsaved.delete(leave);
    clearTimeout(askTimer); askTimer = null;
    unsubscribePush?.(); unsubscribePush = null;
  }

  return { load, get: snapshot, set, saveNow, subscribe, flush, startPolling, destroy,
           getVersion: () => version, stale, staleSinceMs,
           // (row 2.164) see `answered` above. Never rejects; a handle never loaded never resolves (nothing asked).
           answered: () => answeredP };
}
