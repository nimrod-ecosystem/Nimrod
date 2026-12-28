// team_office.js — THE PAGE'S SIDE OF THE DEVICE TEAM'S OFFICE NUMBERS (notes HD 2, HB 2). The AI office panel shows the
// team's jobs: each station's progress through its batch, and who holds a baton. The coordinator on this computer answers
// GET /office with exactly that (web/team/office.py), and nothing else without its key.
//
// *** IT NEVER CALLS THIS COMPUTER UNLESS TOLD WHERE THE TEAM IS. *** The same rule as Home controls' bridge
// (home_assistant.js): the first call from the site to this computer puts Chrome's "access other apps and services on
// this device" box on the screen until somebody answers it, on a screen nobody may be able to answer. So the address comes
// only from the page's address (`team=<address>`, kept for next time; `team=off` forgets it), which a launcher adds only
// where Chromium's local-network policy is set, or a person adds in their own browser, where they can answer the box
// themselves. Loopback addresses only. No address: nothing is sent, and the panel says the team is not set up here.
// (2026-12-27) Or a press on the panel's own button, "Show the AIs on this computer" (`lookHere`): a press is somebody there to
// answer the box. The address is kept only once the team has answered.

import { isLoopbackUrl } from './screen_lock.js';
import { readThreads } from './office_room.js';

export const TEAM_PARAM = 'team';
export const TEAM_KEY = 'nimrod:team-office';
// How often it asks, by default (a setting on the panel). Five seconds, argued, as Home controls': a loopback request to
// this computer, cheap enough to keep the picture current, slow enough that nobody's computer notices.
export const TEAM_EVERY_MS = 5000;

// Where the team listens unless it was told otherwise (web/team/coordinator.py DEFAULT_PORT).
export const TEAM_HERE = 'http://127.0.0.1:8799';

const defaultStorage = () => { try { return globalThis.localStorage || null; } catch { return null; } };

/** The team's address for this page: `team=` in the address, kept; `off` forgets it; loopback only. PURE but for storage. */
export function teamFrom({ search = (typeof location !== 'undefined' ? location.search : ''), storage = defaultStorage() } = {}) {
  let asked = null;
  try { asked = new URLSearchParams(search || '').get(TEAM_PARAM); } catch { asked = null; }
  if (asked === 'off') { try { storage?.removeItem?.(TEAM_KEY); } catch { /* none */ } return null; }
  if (asked && isLoopbackUrl(asked)) { try { storage?.setItem?.(TEAM_KEY, asked); } catch { /* none */ } return asked.replace(/\/+$/, ''); }
  let kept = null;
  try { kept = storage?.getItem?.(TEAM_KEY) || null; } catch { kept = null; }
  return kept && isLoopbackUrl(kept) ? kept.replace(/\/+$/, '') : null;
}

/**
 * An answer from GET /office, checked: `{ stations: { id: progress }, baton, waiting: [id] }`, or null when it is not one.
 * `waiting`: the stations whose every running job is in line for a baton (web/team/office.py); an older team without it,
 * none. `threads` (office_room.js) only where the team tells of the AI sessions open there. PURE.
 */
export function readOffice(v, stations) {
  if (!v || typeof v !== 'object' || !v.stations || typeof v.stations !== 'object') return null;
  const out = {};
  for (const id of stations) {
    const p = Number(v.stations[id]?.progress);
    if (Number.isFinite(p)) out[id] = Math.max(0, Math.min(100, p));
  }
  const waiting = Array.isArray(v.waiting) ? stations.filter((id) => v.waiting.includes(id)) : [];
  const threads = readThreads(v.threads);
  return { stations: out, baton: stations.includes(v.baton) ? v.baton : null, waiting, ...(threads ? { threads } : {}) };
}

/** One look for the team on this computer, after a press. Its address, kept for next time, or null when it did not answer. */
export async function lookHere({ stations, address = TEAM_HERE, storage = defaultStorage(), fetchImpl = (...a) => fetch(...a) } = {}) {
  try {
    const r = await fetchImpl(`${address}/office`, { cache: 'no-store' });
    if (!r || !r.ok || !readOffice(await r.json(), stations)) return null;
  } catch { return null; }
  try { storage?.setItem?.(TEAM_KEY, address); } catch { /* not kept: this visit only */ }
  return address;
}

/**
 * Ask the team every `every` ms, and hand each good answer to `onView`, or `onView(null)` when it does not answer.
 * `address` null: nothing is ever sent, and `start` says so (returns false). `names()` true: the AI sessions' titles are asked for
 * too, which the panel does only while the site's owner is signed in; they stay on the page.
 */
export function createTeamFeed({ address, stations, onView = () => {}, every = TEAM_EVERY_MS, names = () => false, fetchImpl = (...a) => fetch(...a),
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  let timer = null;
  let live = false;
  async function ask() {
    timer = null;
    if (!live) return;
    let view = null;
    try {
      const r = await fetchImpl(`${address}/office${names() ? '?names=1' : ''}`, { cache: 'no-store' });
      view = r && r.ok ? readOffice(await r.json(), stations) : null;
    } catch { view = null; }
    if (!live) return;
    try { onView(view); } catch (err) { console.error('team_office: onView', err); }
    timer = setTimer(ask, every);
  }
  return {
    start() { if (!address || live) return false; live = true; ask(); return true; },
    stop() { live = false; if (timer != null) clearTimer(timer); timer = null; },
    get live() { return live; },
  };
}
