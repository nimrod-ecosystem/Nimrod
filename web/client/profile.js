// Profiles client — a thin wrapper over the profile/module API.
//
// A profile is a named container of module instances belonging to a PERSON. It's
// what makes a setup device-independent: open a profile on any device and the
// same modules + state come back. This module also vends the per-instance URLs
// the state/events handles need.
//
// THE PERSON LAYER lives here too, because everything below it is addressed through
// one:  Account -> Person -> { Screens, Bindings, Output routing }.
//
//   ACCOUNT   who signs in — a Google account, or a paired device key.
//   PERSON    who a screen is FOR. The person at the bedside is a PERSON; the ACCOUNT may be a relative's.
//   DEVICE    cross-cutting. Merely where a person is right now, so nothing is keyed
//             by one.
//
// A SCREEN IMPLIES ITS PERSON, which is what keeps the kiosk dumb: it is opened as
// kiosk.html?profile=<id>, and the screen names its person, so the kiosk needs no
// person-picking step and a shared device needs no device-side UI at all. The picker
// exists only on the home side, where a moderator chooses who they are configuring.
//
// NAMING: the server's `user_id` column is the ACCOUNT (it predates this layer and
// renaming it against live data is its own day's work), so `user` below still means the
// account. The new concept is `person` everywhere — which is also the word the AT field
// uses, and the word a care setting says out loud in front of the person it describes.

import { authHeaders, httpError } from './auth.js';
import { cachedFetch } from './cache.js';
import { createState } from './state.js';
import { getManifest, seedFromSibling } from './module.js';
import { MODE_KEY, DEFAULT_MODE, PROFILE_SETTINGS_KEY } from './lessons.js';
import { DEVICE_THEME } from './theme_default.js';
import { STARTER_MODULES } from './modules_catalog.js';
import { STARTER_SCHEDULE } from './local_store.js';

/** A new account's first screen's name (row 2.237): local_store.js seedStarterScreen's, not "Bedside". */
export const STARTER_SCREEN_NAME = 'My screen';

// A starter profile so a fresh account "just works": the starter screen (photos, YouTube, the word game, the clock;
// no camera since 2026-11-06, row 2.237 - see below).
// Shared by kiosk.html and modules.html's live editor -- both need "an account's default
// screen" resolved the same way, and a second copy of this is exactly the kind of drift
// module_try.js's own header warns about.
// `personId` (2026-10-04, try_new.js): ONE person's default screen -- theirs, made for them if they have none --
// instead of the account's. First for a test person ("Try it as someone new"); since the same day for whoever Home
// (modules.html) shows, so an account with several people never shows or edits one person's screen as another's.
// Omitted (the kiosk's any-screen-will-do fallback, `resolveTheme`): unchanged.
export async function ensureProfile(profiles, user, wantProfile = null, { personId = '' } = {}) {
  let list = await cachedFetch(`profiles:${user}${personId ? `:${personId}` : ''}`,
    () => (personId ? profiles.list(personId) : profiles.list()));
  if (wantProfile) { const p = list.find((x) => x.id === wantProfile); if (p) return p.id; }
  if (!list.length) {
    // *** NO CAMERA, AND NOT "BEDSIDE" (row 2.237, Mike 2026-11-06: a new account opened "the bedside dashboard ... with
    // the camera showing over the top of it. It should not be doing that as a default for anyone"). *** This used to make
    // a screen called "Bedside" with the Camera on it, and a Camera in no slot is the corner mirror (arrangement.js
    // partition), so every new account had its own camera live over everything. A camera is a choice somebody makes
    // (camera_owner.js), never a default. Now it is the SAME starter a signed-out visitor gets (local_store.js
    // seedStarterScreen, modules_catalog.js STARTER_MODULES): "My screen", photos, YouTube, the word game and the clock,
    // four up, YouTube with its starter playlists. One starter, so the two cannot drift again.
    const name = STARTER_SCREEN_NAME;
    const p = personId ? await profiles.create(name, personId) : await profiles.create(name);
    const made = [];
    for (const type of STARTER_MODULES) made.push(await profiles.addModule(p.id, type));
    try {
      const tube = made[STARTER_MODULES.indexOf('youtube')];
      if (tube?.id) {
        const tubeState = createState({ url: profiles.stateURL(p.id, tube.id), user });
        await tubeState.load().catch(() => {});
        tubeState.set({ schedule: STARTER_SCHEDULE.map((d) => ({ ...d })) });
        await tubeState.flush?.();
      }
    } catch { /* an empty YouTube panel says how to add videos */ }
    // A brand-new profile starts in SANDBOX (Mike, 2026-09-28, register 257.2: "Sandbox is
    // default for new profiles"). `lessons.js`'s own `modeFrom` already falls back to sandbox
    // for any profile that has never chosen one, so this write changes no behavior today — but
    // it makes the choice a real, durable record on the one profile this function actually
    // creates, rather than something inferred forever from an absence. See `lessons.js`'s own
    // "mode" section for the read half (`createQuestMode`, used by trivia/wordforge/algebra).
    const settings = createState({ url: profiles.stateURL(p.id, PROFILE_SETTINGS_KEY), user });
    await settings.load().catch(() => {});
    // The four up, in local_store.js's order (TL, TR, BL, BR: photos, YouTube, the word game, the clock), so no module is
    // left out of a slot (a clock in no slot would be the corner clock). One write with the mode: it is one document.
    // SAVED BEFORE THE SCREEN IS HANDED BACK: a kiosk that mounted first and then saw the layout arrive would reload the
    // page for it (kiosk.js "a corrected arrangement is one reload"); theme_boot's suite caught exactly that.
    settings.set({ [MODE_KEY]: DEFAULT_MODE, kiosk: { layout: { preset: 'quad', slots: made.map((m) => m?.id || null) } } });
    try { await settings.flush?.(); } catch { /* saved on the next change; the screen still has no camera */ }
    try { settings.destroy?.(); } catch { /* gone */ }
    return p.id;
  }
  return list[0].id;
}

// The visitor's own chosen theme, read off their account's DEFAULT screen's own settings —
// or `null` if they have never picked one (an anonymous visitor, or a signed-in one who has
// never touched "Colours"). For `modules.html`, added 2026-09-21 — see its own header note
// on why it never applied a theme at all before this. NOT what `kiosk.js` uses: a kiosk is
// already opened against one SPECIFIC profile (`kiosk.html?profile=<id>`) with that profile's
// own settings state already loaded, so it reads `.theme` off that directly rather than
// re-resolving "which profile" the way this helper does for a page with no profile of its own.
// (2026-10-07) A screen that never picked: "Best for this device" (theme.js DEVICE_THEME, theme_default.js), the
// same default the screen itself wears, so a page and the screen it reads agree. Was null (the page kept the
// Nimrod theme it had already applied).
export async function resolveTheme(profiles, user) {
  const profileId = await ensureProfile(profiles, user);
  const settings = createState({ url: profiles.stateURL(profileId, 'settings'), user });
  await settings.load();
  return (settings.get() || {}).theme || DEVICE_THEME;
}

export function createProfilesClient({ user, baseURL = '' }) {

  async function json(res) {
    if (!res.ok) throw httpError(res, `${res.url} -> ${res.status}`);
    return res.json();
  }
  const jsonHeaders = () => ({ ...authHeaders(user), 'Content-Type': 'application/json' });

  return {
    // ---- people ------------------------------------------------------------
    // Every account has at least one; the server makes one on first ask rather than
    // making anybody meet the concept before they need it.
    // `viewer` (2026-10-05): the person on this login the page is for - each name is then what THEY see (their own
    // "I call them" first; their own card by the name on it). Left out, every name is the login's, as before.
    people: (viewer) =>
      fetch(`${baseURL}/api/people${viewer ? `?viewer=${encodeURIComponent(viewer)}` : ''}`, { headers: authHeaders(user) })
        .then(json).then((b) => b.people),

    addPerson: (name) =>
      fetch(`${baseURL}/api/people`, {
        method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ name }),
      }).then(json),

    renamePerson: (personId, name) =>
      fetch(`${baseURL}/api/people/${personId}`, {
        method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ name }),
      }).then(json),

    // 409 when they still have screens, or when they are the last person on the
    // account. Both are refusals with a reason the caller should show, not errors to
    // swallow — see app.py.
    removePerson: (personId) =>
      fetch(`${baseURL}/api/people/${personId}`, {
        method: 'DELETE', headers: authHeaders(user),
      }).then(async (res) => {
        if (res.status === 409) throw new Error((await res.json()).detail || 'That person cannot be removed.');
        return json(res);
      }),

    // ---- pairing -----------------------------------------------------------
    // Consumes a code and hands back {label, base_urls, agent_id}. Deliberately does NOT
    // create the media source: which address works is something only this browser can
    // find out, so the caller probes and then creates the source itself.
    //
    // The refusals are three different problems for the person standing there — a code
    // that was already used, one that expired, one that was mistyped — and each sends them
    // somewhere different, so the server's sentence is carried through rather than
    // flattened into "that didn't work".
    claimPairing: (code) =>
      fetch(`${baseURL}/api/pair/claim`, {
        method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ code }),
      }).then(async (res) => {
        if (res.ok) return res.json();
        let detail = '';
        try { detail = (await res.json()).detail; } catch { /* not json */ }
        throw new Error(detail || `Could not connect (${res.status}).`);
      }),

    // ---- screens -----------------------------------------------------------
    // `personId` narrows to one person's screens. Omit it and you get the whole
    // account's, which is what the kiosk's any-screen-will-do fallback wants.
    list: (personId = '') =>
      fetch(`${baseURL}/api/profiles${personId ? `?person=${encodeURIComponent(personId)}` : ''}`,
        { headers: authHeaders(user) }).then(json).then((b) => b.profiles),

    create: (name, personId = '') =>
      fetch(`${baseURL}/api/profiles`, {
        method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ name, person_id: personId }),
      }).then(json),

    // Hand a screen to a different person. It keeps its modules and its own settings;
    // what changes is whose bindings and whose output routing drive it.
    moveToPerson: (pid, personId) =>
      fetch(`${baseURL}/api/profiles/${pid}/person`, {
        method: 'PUT', headers: jsonHeaders(), body: JSON.stringify({ person_id: personId }),
      }).then(json),

    get: (pid) =>
      fetch(`${baseURL}/api/profiles/${pid}`, { headers: authHeaders(user) }).then(json),

    rename: (pid, name) =>
      fetch(`${baseURL}/api/profiles/${pid}`, {
        method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ name }),
      }).then(json),

    // Deletes the profile + its modules and settings. Its append-only events remain —
    // the server refuses to delete those, so a score can't be erased by deleting a screen.
    remove: (pid) =>
      fetch(`${baseURL}/api/profiles/${pid}`, {
        method: 'DELETE', headers: authHeaders(user),
      }).then(json),

    // A new panel starts from a sibling of its type on this screen, for the keys its module
    // declares (`copyFromSibling`, see module.js `seedFromSibling`). No declaration, no extra
    // request; a failed copy still returns the panel.
    addModule: async (pid, type) => {
      const m = await fetch(`${baseURL}/api/profiles/${pid}/modules`, {
        method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ type }),
      }).then(json);
      if (getManifest(type)?.copyFromSibling?.length && m && m.id) {
        try {
          const p = await fetch(`${baseURL}/api/profiles/${pid}`, { headers: authHeaders(user) }).then(json);
          await seedFromSibling({
            type, newId: m.id, siblings: p.modules || [],
            makeState: (key) => createState({ url: `${baseURL}/api/profiles/${pid}/state/${key}`, user }),
          });
        } catch (err) { console.error('addModule: copying from a sibling', err); }
      }
      return m;
    },

    removeModule: (pid, mid) =>
      fetch(`${baseURL}/api/profiles/${pid}/modules/${mid}`, {
        method: 'DELETE', headers: authHeaders(user),
      }).then(json),

    // Per-instance handle URLs. `key`/`stream` are the module instance id.
    stateURL:  (pid, key) => `${baseURL}/api/profiles/${pid}/state/${key}`,
    eventsURL: (pid, stream) => `${baseURL}/api/profiles/${pid}/events/${stream}`,

    // Which of these recordings another panel still names, on any dashboard of this login's own (a copy names the same ones).
    // `keys`: the asking panel's own rows on `pid`, left out. Throws when it cannot be answered.
    soundsUsed: async (files, { pid = '', keys = [] } = {}) => {
      const used = [], most = 100;       // app.py SOUNDS_ASKED_MOST
      for (let i = 0; i < files.length; i += most) {
        used.push(...(await fetch(`${baseURL}/api/board-sounds/used`, {
          method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ files: files.slice(i, i + most), profile: pid, keys }),
        }).then(json)).used);
      }
      return used;
    },

    // Per-PERSON, not per screen. For things that describe a body rather than one of
    // their screens — input bindings above all: which switch someone uses and how long
    // they can hold it is true everywhere, and re-entering it per screen is exactly the
    // per-device toil this project exists to avoid.
    personStateURL: (personId, key) => `${baseURL}/api/people/${personId}/state/${key}`,
    // History a person chose to keep WITH US (2026-10-07, history_place.js; opted in, capped). '' is the summary.
    personHistoryURL: (personId, stream = '') => `${baseURL}/api/people/${personId}/history${stream ? `/${stream}` : ''}`,

    // ---- who may drive whose screens -------------------------------------
    // The OWNER's view of one person's grants.
    driveGrants: (personId) =>
      fetch(`${baseURL}/api/people/${personId}/drive-grants`, { headers: jsonHeaders() })
        .then(json).then((r) => r.grants),
    // Who may call this person because they are connected: [{ name }] (the server's claims.py "MAY CALL").
    connectedCallers: (personId) =>
      fetch(`${baseURL}/api/people/${personId}/drive-grants`, { headers: jsonHeaders() })
        .then(json).then((r) => r.callers || []),
    // `role`: 'caller' is a CALL-ONLY grant (2026-10-14, "a call is only a call"): reach and call, never drive.
    grantDrive: (personId, subjectId, { kind = 'account', label = '', days = null, role = null } = {}) =>
      fetch(`${baseURL}/api/people/${personId}/drive-grants`, {
        method: 'POST', headers: jsonHeaders(),
        body: JSON.stringify({ subject_id: subjectId, subject_kind: kind, label, days, ...(role ? { role } : {}) }),
      }).then(json),
    revokeDrive: (personId, grantId) =>
      fetch(`${baseURL}/api/people/${personId}/drive-grants/${grantId}`, {
        method: 'DELETE', headers: jsonHeaders(),
      }).then(json),

    // The GRANTEE's view. Without this the whole feature is unusable by the person it was
    // built for: they would have to be told a person id out of band.
    sharedWithMe: () =>
      fetch(`${baseURL}/api/drive/shared`, { headers: jsonHeaders() })
        .then(json).then((r) => r.people),
    // The per-person mailbox the `remote` output channel posts into, and every other
    // device of theirs polls. Per person, not per screen, for the same reason.
    personEventsURL: (personId, stream) => `${baseURL}/api/people/${personId}/events/${stream}`,
    // The account's notification groups (2026-11-30, notifications step 3; notify_groups.py): one row for the whole
    // login, the { data, version } shape of a state row, so an ordinary state handle reads and writes it.
    notifyGroupsURL: () => `${baseURL}/api/me/notify-groups`,
    screensTogetherURL: () => `${baseURL}/api/me/screens-together`,   // row 2.951
    // (2026-12-10) The account's speech checker (speech_checker.py): one row for the whole login, the same shape.
    speechCheckerURL: () => `${baseURL}/api/me/speech-checker`,
    // (row 2.781) The account's own theme (account_look.py): one row for the whole login, the same shape.
    accountLookURL: () => `${baseURL}/api/me/look`,
    // (row 2.878) What was saved as a module in the Module Maker (made_modules.py): one row for the whole login, the same shape.
    madeModulesURL: () => `${baseURL}/api/me/made`,
    // The one a panel shows on a dashboard somebody shares with this login: { id, module, by }, or an error with its `status` (403: this login has them turned off).
    shownModule: (pid, mid) => fetch(`${baseURL}/api/profiles/${pid}/modules/${mid}/made`, { headers: authHeaders(user) }).then(json),
    // { show, kid, ask }: on a kid's login, `ask` names who can turn them on.
    othersBuilt: () => fetch(`${baseURL}/api/me/others-built`, { headers: authHeaders(user) }).then(json),
    showOthersBuilt: (show) => fetch(`${baseURL}/api/me/others-built`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...authHeaders(user) }, body: JSON.stringify({ show }) }).then(json),
    // The account's screens (GET /api/screens): names and short ids, `this` on the one asking; never a secret.
    // `can_change`: false from a screen in a room (it may read, not change).
    screens: () => fetch(`${baseURL}/api/screens`, { headers: authHeaders(user) }).then(json),
  };
}
