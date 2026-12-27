// alpha.js — ALPHA: modules only some logins are shown (row 2.716). The rules are the server's (web/server/alpha_stage.py);
// this asks it, tells modules_catalog.js (`applyStages`), and carries the words and the two switches.
//
// Mike, 2026-12-27: some modules "will be in alpha where they'll only show to me", with "an option to show other people things
// that are in alpha". Not shown, not secret: the code is public, so this only leaves them off the lists.
//
// UNTIL THE SERVER ANSWERS, and when it cannot (offline), alpha modules are left out, by the stages this browser was last told:
// a list that is missing one for a moment is a smaller mistake than one shown to somebody it was not meant for. A panel already
// on a dashboard is not held up by this: nothing here decides whether a module runs.

import { authHeaders } from './auth.js';
import { applyStages, stageOf, isOffered } from './modules_catalog.js';
import { BETA_WORDS } from './beta.js';

export const ALPHA_URL = '/api/alpha';
const KEPT = 'nimrod.stages';

export const ALPHA_WORDS = Object.freeze({
  badge: 'Alpha',
  detail: 'Alpha: still being built. Only the site’s owner and the people given alpha access see it in the lists.',
  panel: 'Alpha: still being built',
  panelHint: 'only the site’s owner and the people given alpha access see it in the lists',
  // Somebody without access whose dashboard has one: it goes on working, and this is the warning before it is taken off.
  keptDetail: 'Alpha: still being built. It keeps working here and keeps its results, but it is off the lists for now. If you take it off, you may not find it to add again until it is back.',
  keptHint: 'it keeps working here and keeps its results. It is off the lists for now, so think before you take it off',
  toAlpha: 'Move to alpha',
  toAlphaHow: 'takes it off everybody’s lists, except yours and the people you gave alpha access',
  toBeta: 'Move out of alpha',
  toBetaHow: 'puts it back on everybody’s lists',
  movedTo: (title) => `${title} is in alpha now. Panels already on a dashboard keep working.`,
  movedOut: (title) => `${title} is back on everybody’s lists.`,
  give: (on) => `Alpha modules: ${on ? 'on' : 'off'}`,
  giveShort: 'Beta. Press to change',
  given: (name) => `${name || 'They'} can find the modules that are in alpha now. It gives nothing else. A page that is open shows them after a reload.`,
  taken: (name) => `The modules in alpha are off ${name ? `${name}’s` : 'their'} lists now. Any already on a dashboard keep working.`,
  failed: 'That did not work just now. Try again in a little while.',
});

/** What to say about a module's stage, or null for a live one: { badge, detail, panel, panelHint }. */
export function stageWords(type) {
  const s = stageOf(type);
  if (s === 'beta') return BETA_WORDS;
  if (s !== 'alpha') return null;
  return isOffered(type) ? ALPHA_WORDS : { ...ALPHA_WORDS, detail: ALPHA_WORDS.keptDetail, panelHint: ALPHA_WORDS.keptHint };
}

let may = { manage: false, fixed: new Set() };
/** May the person here move this module in and out of alpha? Only draws the button: the server asks again. */
export const canMove = (type) => may.manage && !may.fixed.has(type);

// Who this page asks as, once a caller has said (a test server's `?user=`; the live site has its cookie). A panel on the page that
// was not told still asks as the same login, so its answer cannot take away what the page's own answer gave.
let asWho = null;
const who = (user) => { if (user) asWho = user; return asWho; };
const watching = new Set();
/** Run `fn` each time the stages are read or changed. Returns the way to stop. */
export function onStages(fn) { watching.add(fn); return () => watching.delete(fn); }

function take(d) {
  const stages = d && typeof d.stages === 'object' && d.stages ? d.stages : {};
  may = { manage: d?.manage === true, fixed: new Set(Array.isArray(d?.fixed) ? d.fixed : []) };
  applyStages(stages, { access: d?.access === true });
  try { globalThis.localStorage?.setItem(KEPT, JSON.stringify(stages)); } catch { /* private window: asked again next time */ }
  for (const fn of [...watching]) { try { fn(); } catch (err) { console.error('alpha: stages', err); } }
}
try { applyStages(JSON.parse(globalThis.localStorage?.getItem(KEPT) || '{}') || {}); } catch { /* the code's own stages */ }

/** Ask the server which modules are in alpha, and whether this login sees them. Does not throw; true when it answered. */
export async function loadAlpha({ user = null, fetchImpl = globalThis.fetch } = {}) {
  try {
    const r = await fetchImpl(ALPHA_URL, { headers: authHeaders(who(user)), credentials: 'same-origin' });
    if (!r.ok) return false;
    const d = await r.json();
    if (!d || typeof d.stages !== 'object') return false;     // not this route's answer (a stand-in server, an old one)
    take(d);
    return true;
  } catch { return false; }
}

async function put(url, body, { user = null, fetchImpl = globalThis.fetch } = {}) {
  try {
    const r = await fetchImpl(url, { method: 'PUT', credentials: 'same-origin', body: JSON.stringify(body),
      headers: { ...authHeaders(who(user)), 'Content-Type': 'application/json' } });
    const d = await r.json().catch(() => null);
    return r.ok ? { ok: true, body: d } : { ok: false, why: typeof d?.detail === 'string' ? d.detail : ALPHA_WORDS.failed };
  } catch { return { ok: false, why: ALPHA_WORDS.failed }; }
}
/** Move a module into alpha or out of it (the site's owner). { ok, why? } */
export async function moveModule(type, alpha, opts = {}) {
  const r = await put(`${ALPHA_URL}/modules/${encodeURIComponent(type)}`, { alpha: !!alpha }, opts);
  if (r.ok) take(r.body);
  return r;
}
/** Give the login behind a card alpha access, or take it back (the site's owner). { ok, why? } */
export const giveAlpha = (personId, on, opts = {}) => put(`/api/people/${encodeURIComponent(personId)}/alpha`, { on: !!on }, opts);
