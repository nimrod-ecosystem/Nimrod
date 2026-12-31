// screen_person.js - WHO THIS SCREEN IS FOR: picked on it, set from another device, or kept to one person (row 2.923, beta).
//
// Mike, 2026-12-31: "for pairing a screen ... I would just be pairing it to the account, and then if you want to lock it into a
// certain person ... whatever they're using to pick their dashboard and everything on that screen. But hopefully you could also
// force that from somewhere else." So pairing asks nothing. The person is whoever is picked here, and this file adds two things:
//
//   KEPT FOR ONE PERSON (`KEPT_KEY`, this browser's storage). Their dashboards are the only ones the screen's list offers, a
//     dashboard of somebody else's opens theirs in its place, and Home and the Modules page are theirs.
//     Per device, like screen_lock.js: the same person's laptop is not kept because the TV is.
//     IT IS NOT A PASSWORD. Whoever is at the screen can let others use it again, in the same place it was turned on.
//       FOR asking for a PIN: a shared room. AGAINST, and it decides it: the screen's own lock (screen_lock.js) already takes
//       this page away, with a PIN if one is wanted, and a second one is a second thing to forget. The key a paired screen
//       holds still opens the whole account; this does not change that.
//   SET FROM ANOTHER DEVICE. My dashboards, Devices: a paired screen's row says who it is for and can change it. Only for a
//     screen with its own key: a browser somebody signed in on has no row there.
//     NOT SOMETHING THE SCREEN HAS TO TURN ON FIRST, where a sent module is (screen_sent.js). FOR asking first: it replaces what
//       is showing. AGAINST: this is for setting a screen up from elsewhere, and a setting that has to be reached on the screen
//       first is the trip it saves. Only somebody signed in to the account can send it, and it waits for a call to end.
//     ONCE, NOT FOREVER: an order has a name (`n`), the screen says it did it, and the site forgets it. Somebody picked at the
//       screen afterwards stays picked.

export const KEPT_KEY = 'nimrod:screen-person';
export const LAST_DASH_KEY = 'nimrod:person-dashboards';   // the dashboard each person had here last: { person: dashboard }
const TRY_NEW_KEY = 'nimrod:tryNew';                       // = try_new.js TRY_NEW_KEY (the suite checks)
export const PERSON_PATH = '/api/device/person';           // = app.py; the address the site names when an order is waiting
// How often the site is asked with no live line to say so: the interval a sent module uses (screen_sent.js argues 30 s).
export const PERSON_POLL_MS = 30000;

const store = (s) => s || (typeof localStorage !== 'undefined' ? localStorage : null);
const read = (s, k) => { try { const v = JSON.parse(store(s)?.getItem(k) || 'null'); return v && typeof v === 'object' ? v : null; } catch { return null; } };
const write = (s, k, v) => { try { if (v) store(s)?.setItem(k, JSON.stringify(v)); else store(s)?.removeItem(k); return true; } catch { return false; } };

/** Who this screen is kept for: { id, name }, or null when anybody may be picked. */
export function keptFor(storage) {
  const v = read(storage, KEPT_KEY);
  return v && typeof v.id === 'string' && v.id ? { id: v.id, name: typeof v.name === 'string' ? v.name : '' } : null;
}
export const keepFor = (person, storage) => write(storage, KEPT_KEY, person?.id ? { id: person.id, name: person.name || '' } : null);

/** The same, as a page acts on it: nobody while "try it as a new person" shows its test person. */
export function keptNow(storage) {
  const trial = read(storage, TRY_NEW_KEY);
  let last = '';
  try { last = store(storage)?.getItem('nimrod:last-person') || ''; } catch { /* private mode */ }
  return trial?.testId && trial.testId === last ? null : keptFor(storage);
}

export function rememberDashboard(personId, dashId, storage) {
  if (!personId || !dashId) return;
  const all = read(storage, LAST_DASH_KEY) || {};
  if (all[personId] !== dashId) write(storage, LAST_DASH_KEY, { ...all, [personId]: dashId });
}

/** The dashboard to open for a person: the one they had here last, else their first. Null: they have none. */
export function dashboardFor(list, personId, storage) {
  const theirs = (list || []).filter((d) => d && d.person_id === personId);
  const last = (read(storage, LAST_DASH_KEY) || {})[personId];
  return theirs.find((d) => d.id === last) || theirs[0] || null;
}

/** The dashboards a screen offers: all of them, or the kept person's. PURE. */
export const offeredHere = (list, kept) => (kept ? (list || []).filter((d) => d && d.person_id === kept.id) : list || []);

/**
 * Tells the site who this screen is for, and does what the site asks.
 *   post(body) -> { want: null | { person_id, name, lock, n } } | null    this screen's own key
 *   now() -> { person_id, locked }                                        as it is
 *   busy() -> true: not now (a call); asked again next time
 *   apply(want) -> true (done), 'moving' (done, and another page is opening), false (it could not be done here)
 */
export function createScreenPerson({ post, now, busy = () => false, apply, news = null, everyMs = PERSON_POLL_MS,
  setTimer = (f, ms) => setInterval(f, ms), clearTimer = (h) => clearInterval(h), onError = (e) => console.error('screen person', e) }) {
  let running = null, stopped = false;
  const send = async (extra = {}) => { try { return await post({ ...now(), ...extra }); } catch (e) { onError(e); return null; } };
  async function once() {
    const want = (await send())?.want;
    if (!want || stopped || busy()) return null;
    let did = false;
    try { did = await apply(want); } catch (e) { onError(e); }
    // Said to be over either way: an order that cannot be done here (their dashboard is gone) is not tried every half minute.
    await send({ done: want.n, ...(did ? { person_id: want.person_id, locked: !!want.lock } : {}) });
    return { want, did };
  }
  /** One at a time; asked again while it runs, it gives the same answer. */
  function tick() {
    if (stopped) return Promise.resolve(null);
    running = running || once().finally(() => { running = null; });
    return running;
  }
  const handle = setTimer(tick, everyMs);
  const off = news?.on?.(PERSON_PATH, tick);
  return { tick, stop() { stopped = true; clearTimer(handle); try { off?.(); } catch { /* gone */ } } };
}
