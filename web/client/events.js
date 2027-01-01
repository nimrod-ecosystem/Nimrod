// Per-(user, profile, instance) APPEND-ONLY events handle — event/log/progress/
// clinical data. The counterpart to state.js and deliberately a DIFFERENT shape:
// you can append and read, but there is NO set/update/delete. Immutability is
// enforced server-side (DB triggers); this handle simply offers no way to mutate.
//
// Server assigns the id and timestamp on append — the client clock is never
// trusted for the record.

import { httpError, pageHeaders, sawLogin } from './auth.js';
import { nextPollDelay, downPollDelay } from './poll_backoff.js';

// `limit` (optional) caps how many of the most-recent events the server returns
// (the API's own ?limit param; server default 50). A per-instance log is happy with
// the default; a SHARED ledger stream (see points.js) wants a bigger window so its
// derived totals cover more history.
export function createEvents({ url, user, pollMs = 1500, limit = null,
                                // See state.js's identical option and poll_backoff.js for
                                // why: a ceiling on how slow polling gets during a
                                // sustained failure, not a claim this exact number is the
                                // only right one.
                                pollBackoffMaxMs = 60 * 1000,
                                // Optional push.js handle (see push.js). When given and
                                // connected, this handle subscribes to its OWN `url` for an
                                // instant refresh the moment the server says it changed, and
                                // the timer-based poll below backs off to the same
                                // `pollBackoffMaxMs` cadence used for sustained failure — not
                                // OFF, because push is an accelerant with no delivery
                                // guarantee (see push.js's "fails quiet" header), never the
                                // only path to a correct screen. Omit it and this behaves
                                // exactly as it always has.
                                push = null }) {
  const listURL = limit ? `${url}${url.includes('?') ? '&' : '?'}limit=${limit}` : url;
  let cache = { events: [], total: 0 };
  let loaded = false;
  let pollTimer = null;
  let unsubscribePush = null;
  const subscribers = new Set();

  function notify() {
    for (const fn of [...subscribers]) {
      try { fn(cache); } catch (err) { console.error('events subscriber error', err); }
    }
  }

  async function refresh() {
    const res = await fetch(listURL, { headers: pageHeaders(user) });
    if (sawLogin(user, res, listURL) || !res.ok) return cache;
    cache = await res.json();
    loaded = true;
    notify();
    return cache;
  }

  // `meta` carries the provenance COLUMNS - `session_id` (which sitting) and
  // `producer_version` (which build wrote it). They are a third argument rather than keys in
  // `data` for the same reason the bus keeps meta out of the payload: `data` belongs to
  // whoever declared the kind, and these are the platform's. Omit it and nothing changes -
  // the columns take null, which honestly says "not captured".
  // *** ONE REQUEST PER APPEND, NOT TWO (Mike, 2026-09-03: "kill the refresh after every
  // write"). ***
  //
  // This used to POST and then immediately GET the whole list back, so every recorded row cost
  // two round trips. On a game that writes a row per press — `pressgame` records a press, a
  // hit, a round ending — that is a few dozen requests a minute over a bedside wifi, and half
  // of them were fetching data the caller had just supplied.
  //
  // IT WAS ALSO UNNECESSARY, which is the part that makes this a straight deletion rather than
  // a trade. The POST already returns the COMPLETE created row — server id, server
  // `created_at`, and every provenance column (`db.py append_event`). So the authoritative
  // record is in the response we were throwing away. Splicing it into the cache is not an
  // optimistic guess: it is the server's own row, so the rule that the client clock is never
  // trusted for the record still holds exactly as before.
  //
  // OLDEST FIRST, the newest `limit` rows -- exactly what a refresh returns (`db.py list_events`
  // takes the newest `limit` and reverses them into chronological order). Fixed 2026-09-28: this
  // used to PUT THE NEW ROW AT THE FRONT and keep the FIRST `limit`, while this comment claimed
  // newest-first. So until the next poll the cache was in mixed order, and once the window was full
  // an append dropped the NEWEST existing row (the tail) instead of the oldest. Every reader in this
  // codebase treats the list as oldest-first (quests, presslog, progress all reverse it for "latest
  // first"); now the cache agrees with them and with the server.
  async function append(kind, data = {}, meta = null) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { ...pageHeaders(user), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind,
        data,
        ...(meta?.sessionId ? { session_id: meta.sessionId } : {}),
        ...(meta?.producerVersion ? { producer_version: meta.producerVersion } : {}),
      }),
    });
    if (sawLogin(user, res) || !res.ok) throw httpError(res, `POST ${url} -> ${res.status}`);
    const row = await res.json().catch(() => null);
    if (!row || row.id == null) {
      // An older server that answers without the row. Fall back to what this used to do
      // rather than leaving the cache silently behind what is stored.
      await refresh();
      return;
    }
    const events = [...(cache.events || []), row];
    cache = {
      ...cache,
      events: limit ? events.slice(-limit) : events,
      total: (cache.total || 0) + 1,
    };
    loaded = true;
    notify();
    return row;
  }

  // Vouch for one row. NOTE THERE IS NO "who" PARAMETER: the attester is whoever is signed
  // in, decided by the server from the session and never sent from here. That is what stops
  // an attestation being a claim anybody can type. It appends a new event citing the
  // original, which is untouched - the log has no update.
  async function attest(eventId, { note = '' } = {}) {
    const res = await fetch(`${url}/${encodeURIComponent(eventId)}/attest`, {
      method: 'POST',
      headers: { ...pageHeaders(user), 'Content-Type': 'application/json' },
      body: JSON.stringify({ note }),
    });
    if (!res.ok) throw httpError(res, `attest ${eventId} -> ${res.status}`);
    await refresh();
    return true;
  }

  // Everything older than event `before` in a points stream, added up (db.py `points_rollup`). points.js asks, once.
  async function rollup(before) {
    const [path, query] = url.split('?');
    const res = await fetch(`${path}/rollup?before=${encodeURIComponent(before)}${query ? `&${query}` : ''}`, { headers: pageHeaders(user) });
    if (!res.ok) throw httpError(res, `rollup ${url} -> ${res.status}`);
    return res.json();
  }

  // *** BACKS OFF ON FAILURE, RESETS ON SUCCESS. *** Found 2026-09-15, same root cause and
  // fix as state.js's own polling loop — see poll_backoff.js for the reasoning and the
  // math. A bare `setInterval` here kept every open kiosk polling every `pollMs` (default
  // 1.5s) through an hours-long database outage, forever, since a kiosk is designed to run
  // unattended for as long as the screen is on. `refresh()`'s own contract (never throws,
  // swallows a bad response) stays untouched for its other callers (`load`, `attest`,
  // `append`'s fallback) — this tracks success/failure itself via `res.ok` rather than
  // changing what `refresh()` reports to everyone else.
  let pollFailures = 0;
  // See state.js's identical flag for why this cannot just be "is `pollTimer` set" — a
  // tick already in flight when `destroy()` runs holds no live timer to cancel, and would
  // reschedule itself right back afterward without this.
  let pollStopped = false;

  // Shared by the timer tick AND a push notification, so "a push arrived" does exactly what
  // "a poll tick succeeded" would have — same fetch, same failure counting, same cache
  // update. Returns nothing; callers that need the schedule react separately.
  async function fetchOnce() {
    try {
      const res = await fetch(listURL, { headers: pageHeaders(user) });
      if (sawLogin(user, res, listURL) || !res.ok) {
        pollFailures++;
      } else {
        pollFailures = 0;
        cache = await res.json();
        loaded = true;
        notify();
      }
    } catch { pollFailures++; }
  }

  function startPolling() {
    if (pollTimer) return;
    pollStopped = false;
    const tick = async () => {
      await fetchOnce();
      if (pollStopped) return;
      // Push connected: this fetch is a slow safety net, not the primary signal, so it
      // idles at `pollBackoffMaxMs` regardless of `pollFailures` — a push failure mode
      // (dropped message, hub restart) is exactly the sustained-failure case the max
      // already covers, not a reason to speed back up on its own.
      const delay = (push && push.isConnected())
        ? pollBackoffMaxMs
        : nextPollDelay(downPollDelay(pollMs, push?.downFor?.()), pollFailures, pollBackoffMaxMs);
      pollTimer = setTimeout(tick, delay);
    };
    pollTimer = setTimeout(tick, pollMs);
    if (push) unsubscribePush = push.subscribe(url, fetchOnce);
  }

  function subscribe(fn) {
    subscribers.add(fn);
    if (loaded) { try { fn(cache); } catch (err) { console.error(err); } }
    return () => subscribers.delete(fn);
  }

  function destroy() {
    pollStopped = true;                          // stops a tick already in flight from rescheduling
    clearTimeout(pollTimer); pollTimer = null;   // a setTimeout chain now, not an interval
    unsubscribePush?.(); unsubscribePush = null;
  }

  return { load: refresh, append, attest, rollup, get: () => cache, subscribe, startPolling, destroy };
}
