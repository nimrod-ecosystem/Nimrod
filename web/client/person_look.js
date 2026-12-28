// person_look.js — THE PERSON'S MAIN SETTINGS FOR THE LOOK, FOR A SCREEN SHOWN INSIDE A PAGE.
//
// Mike, 2026-12-23: "if I've already set ... the background should be see-through, then I shouldn't have to go and set
// each module." On a real screen the person's own choice of look comes first (kiosk.js LOOK_ORDER, row 2.164). A kiosk
// drawn in a page (Home, the modules page) had no person level at all, so every module there started from the screen's
// saved look, or from nothing, and a pick made there was one module's.
//
// This is that level, loaded BEFORE the kiosk is mounted, so nothing is painted in one look and then another. It is
// handed in as mountKiosk's `personLook`. The row is the one the person level already lives in (input_runtime.js
// INPUTS_KEY); it holds their switch bindings too, so only the look is offered from it: the embed never sees the rest.

import { createState } from './state.js';
import { INPUTS_KEY } from './input_runtime.js';
import { watchMyThemes } from './custom_themes.js';

/** What a page's kiosk may read from, and write to, the person's row. */
export const LOOK_KEYS = Object.freeze(['theme', 'panelSurface', 'panelGap', 'panelLines', 'themeEverywhere']);
export const lookOf = (row) => Object.fromEntries(LOOK_KEYS.filter((k) => row && row[k] != null && row[k] !== '').map((k) => [k, row[k]]));

/**
 * THE ACCOUNT'S OWN LOOK (row 2.781): a state handle on the login's one row, or null when nobody is signed in. Its theme is what
 * everybody on the login sees until they, or a screen, choose another. Not loaded here: the caller does, when it is ready.
 */
export function openAccountLook({ profiles, user = null, push = null, makeState = createState } = {}) {
  if (!user || typeof profiles?.accountLookURL !== 'function') return null;
  return makeState({ url: profiles.accountLookURL(), user, cacheKey: `account:${user}:look`, ...(push ? { push } : {}) });
}

/**
 * The person's look, loaded: `{ get, set, subscribe, destroy }`, or null when there is nobody to read it for or it could
 * not be read (the kiosk then has no person level, as before). `push`: hear changes made elsewhere while it is open.
 */
export async function openPersonLook({ profiles, user = null, personId = null, push = null, makeState = createState } = {}) {
  if (!user || !personId || typeof profiles?.personStateURL !== 'function') return null;
  const at = (key) => makeState({ url: profiles.personStateURL(personId, key), user, cacheKey: `person:${user}:${personId}:${key}`,
    ...(push ? { push } : {}) });
  let row = null, account = null;
  try {
    account = openAccountLook({ profiles, user, push, makeState });
    account?.load?.().catch?.(() => {});   // the last level asked, so nothing waits for it
    if (push) account?.startPolling?.();
    row = at(INPUTS_KEY);
    await row.load();
    // A theme the person made themself is only a theme once it is registered (custom_themes.js). Read once, not watched:
    // a watch here would ask the server again and again for as long as the page is open.
    const themes = watchMyThemes({ personId, makePersonState: (_pid, key) => at(key) });
    try { await themes?.ready; } finally { themes?.destroy(); }
    if (push) row.startPolling?.();
  } catch (err) {
    console.error('person look', err);
    try { row?.destroy?.(); } catch { /* never opened */ }
    try { account?.destroy?.(); } catch { /* never opened */ }
    return null;
  }
  return {
    get: () => lookOf(row.get()),
    set: (patch) => { const p = Object.fromEntries(Object.entries(patch || {}).filter(([k]) => LOOK_KEYS.includes(k))); if (Object.keys(p).length) row.set(p); },
    subscribe: (fn) => row.subscribe((s) => fn(lookOf(s))),
    flush: () => row.flush?.(),
    account,
    // A pick made just before the box went is saved first: `destroy` alone drops a write still waiting (state.js).
    destroy() {
      Promise.resolve(account?.flush?.()).catch(() => {}).then(() => { try { account?.destroy?.(); } catch { /* gone */ } });
      Promise.resolve(row.flush?.()).catch(() => {}).then(() => { try { row.destroy?.(); } catch { /* gone */ } });
    },
  };
}
