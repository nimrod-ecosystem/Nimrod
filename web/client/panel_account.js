// panel_account.js -- WHOSE ACCOUNT A PANEL USES, ON A SCREEN OR ON A PAGE THAT ONLY TRIES IT (2026-12-26).
//
// A module that is not on somebody's dashboard is tried on the Modules page and Home in a box with no account
// (module_try.js, home_embed.js), and the box answered: Mike, signed in, read "This screen is not signed in to an account"
// from Ask someone to come, and Notifications said the screen is set to nobody. The page does say who is looking (kiosk.js
// `personHost`, as Game jam reads it), so when the screen has no mailbox maker of its own, that person's account is used.
//
// ONLY FOR A PANEL THAT ASKS FOR IT, argued as kiosk.js `personHost` does: what every module keeps while it is only being
// tried stays in this browser. A panel whose whole point is the person's messages has nothing to show without them.
import { createProfilesClient } from './profile.js';
import { createEvents } from './events.js';
import { createState } from './state.js';

/**
 * `{ trying, signedIn, profiles, personId(), personName(), people(), makePersonEvents, makePersonState, makeNotifyGroups }`.
 * `trying`: a page's person, not the screen's. `signedIn`: there is an account to read and send through at all. A maker is
 * null where there is none. `people()`: the account's people as this person sees them (null: no list here); it also learns
 * their own name, for a page or a screen whose bar has not said it.
 */
export function panelAccount(ctx) {
  const screenPerson = () => { try { return ctx.personId || ''; } catch { return ''; } };
  // The screen's maker answers null signed out and in the box, so it is asked for one and that is thrown away.
  const own = (() => {
    if (typeof ctx.makePersonEvents !== 'function') return false;
    try { const b = ctx.makePersonEvents(screenPerson() || 'probe', 'notify'); if (!b) return false; b.destroy?.(); return true; } catch { return false; }
  })();
  const page = !own && ctx.personHost?.personId ? ctx.personHost : null;
  let cardName = '';
  const personId = () => (page ? page.personId : screenPerson());
  let to;
  if (page) {
    const user = page.user ?? page.history?.user ?? null;
    const push = page.history?.push ? { push: page.history.push } : {};
    const profiles = createProfilesClient({ user });
    to = { profiles,
      makePersonEvents: (pid, stream, opts = {}) => createEvents({ url: profiles.personEventsURL(pid, stream), user, ...push, ...opts }),
      makePersonState: (pid, key, opts = {}) => createState({ url: profiles.personStateURL(pid, key), user, cacheKey: `person:${user}:${pid}:${key}`, ...push, ...opts }),
      makeNotifyGroups: () => createState({ url: profiles.notifyGroupsURL(), user, cacheKey: `account:${user}:notify-groups`, ...push }) };
  } else {
    const fn = (f) => (typeof f === 'function' ? f : null);
    to = { profiles: ctx.profiles || null, makePersonEvents: own ? ctx.makePersonEvents : null, makePersonState: fn(ctx.makePersonState), makeNotifyGroups: fn(ctx.makeNotifyGroups) };
  }
  return {
    ...to, trying: !!page, signedIn: own || !!page, personId,
    personName: () => { try { return ctx.noteContext?.()?.person || cardName; } catch { return cardName; } },
    async people() {
      if (typeof to.profiles?.people !== 'function') return null;
      const rows = (await to.profiles.people(personId() || undefined)) || [];
      cardName = rows.find((p) => p.id === personId())?.name || '';
      return rows;
    },
  };
}

/** The way to sign in and come back to this page. */
export function signInHref(doc = document) {
  const loc = doc.defaultView?.location;
  return `/auth/login${loc ? `?next=${encodeURIComponent(loc.pathname + loc.search)}` : ''}`;
}
