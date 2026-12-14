// dashboards_scope.js — DASHBOARDS KEPT FOR THE WHOLE ACCOUNT, OR FOR EACH PERSON (Mike, 2026-12-13).
//
// Mike: "I would like to be able to keep dashboards by account too (probably as default). That way I have the same
// dashboards no matter who I log in as. I have a bunch of dashboards under Mike that I don't want."
//
// A dashboard is a `profiles` row with a person on it (server db.py `profiles.person_id`). Until this file Home's
// Dashboards tab listed only the person picked on the people bar, made a new "My screen" for every person picked who had
// none, and offered "+ Room" again to a person whose account already had one; the kiosk's tray listed them all. So one
// account grew a starter per person and a list that changed with whoever was picked.
//
// THE CHOICE, `dashboardsBy`, one per account:
//   account  (the usual) every dashboard on the account, whoever is picked: the Dashboards tab, the bar's tray, the Dial,
//            and the ready-made offers ("+ Room" is offered while nobody on the account has made one). A new person
//            gets no starter of their own while the account has a dashboard.
//   person   each person's own, as before.
// Argued (Rule 2): FOR account as the usual, it is Mike's ask, one list is what a household sharing one login sees on
// every screen anyway (the tray already showed all), and it stops the starters piling up. AGAINST: a family whose
// people each want only their own in the list; for them "For each person" is one press on the Dashboards tab.
//
// WHAT DOES NOT CHANGE IN EITHER: a dashboard still belongs to the person it was made for (its games' levels, its
// photos), and Home still opens on the picked person's own dashboard when they have one. Only with none of their own
// does Home open the account's first: so nobody's Home jumps to whichever dashboard happened to be made first.
//
// WHERE IT IS KEPT: on the account's own person (kind 'you'), their Home settings row (home_dashboard.js
// HOME_STATE_KEY 'home'), so every page that knows the account's people can read it, and it is the account holder's
// choice. An account whose people cannot be read (offline): the usual.

export const DASHBOARDS_BY_KEY = 'dashboardsBy';
export const DASHBOARDS_BY = Object.freeze(['account', 'person']);
export const DASHBOARDS_BY_DEFAULT = 'account';
export const DASHBOARDS_SCOPE_ROW = 'home';
export const DASHBOARDS_BY_LABELS = Object.freeze({
  account: 'Every dashboard on this account, whoever is picked (the usual)',
  person: 'Each person’s own',
});

/** The choice in a row's document. PURE. */
export const dashboardsByOf = (doc) => (DASHBOARDS_BY.includes(doc?.[DASHBOARDS_BY_KEY]) ? doc[DASHBOARDS_BY_KEY] : DASHBOARDS_BY_DEFAULT);
/** The account's own person in a people list ({ id, kind }), or null. PURE. */
export const accountPerson = (people) => (Array.isArray(people) ? people : []).find((p) => p && p.kind === 'you') || null;

/** Whether dashboard `d` ({ person_id }) is in the list for `personId` under `by`. PURE. */
export function dashboardShown(d, { by = DASHBOARDS_BY_DEFAULT, personId = '' } = {}) {
  if (!d) return false;
  if (by === 'account' || !personId) return true;
  return !d.person_id || d.person_id === personId;
}

/**
 * Which dashboard Home opens for `personId`. `listFor(pid)`: that person's dashboards; `ensure(pid)`: the default one,
 * made if there is none ('' the account's). Each person's own: theirs, made for them. The whole account's: theirs when
 * they have one, else the account's (made only when the account has none at all), so no starter is made per person.
 */
export async function homeDashboardFor({ by = DASHBOARDS_BY_DEFAULT, personId = '', listFor, ensure }) {
  if (by === 'person' || !personId) return ensure(personId);
  let own = [];
  try { own = (await listFor(personId)) || []; } catch { own = []; }
  return own.length ? own[0].id : ensure('');
}

/**
 * The live choice. `people()`: the account's people (async); `rowFor(personId, key)`: a state handle on that person's
 * row (ctx.makePersonState / createState). get() is the usual until the row has loaded.
 */
export function openDashboardsScope({ people = async () => [], rowFor = null } = {}) {
  let handle = null;
  let dead = false;
  const subs = new Set();
  const ready = (async () => {
    let list = [];
    try { list = (await people()) || []; } catch { list = []; }
    const you = accountPerson(list);
    if (dead || !you || typeof rowFor !== 'function') return;
    try { handle = rowFor(you.id, DASHBOARDS_SCOPE_ROW) || null; } catch { handle = null; }
    if (!handle) return;
    try { await handle.load?.(); } catch { /* the usual */ }
    try { handle.subscribe?.(() => { for (const f of subs) { try { f(); } catch { /* one listener */ } } }); } catch { /* none */ }
  })();
  return {
    ready,
    get: () => { try { return dashboardsByOf(handle?.get?.() || {}); } catch { return DASHBOARDS_BY_DEFAULT; } },
    /** Saved on the account's own person; false when there is nowhere to keep it. */
    set(v) {
      if (!DASHBOARDS_BY.includes(v) || !handle) return false;
      try { handle.set({ [DASHBOARDS_BY_KEY]: v }); handle.flush?.(); } catch { return false; }
      for (const f of subs) { try { f(); } catch { /* one listener */ } }
      return true;
    },
    subscribe: (f) => { subs.add(f); return () => subs.delete(f); },
    destroy() { dead = true; try { handle?.destroy?.(); } catch { /* gone */ } subs.clear(); },
  };
}
