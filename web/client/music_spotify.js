// music_spotify.js — SPOTIFY, AS AN OPTIONAL CONNECTOR, OFF BY DEFAULT. Row 2.32, step 3.
//
// WHAT IT DOES: tells a Spotify speaker, phone or computer that is ALREADY ON to play something ("play
// on the kitchen speaker"). It does not play Spotify through this screen - that would need Spotify's
// Web Playback SDK, a script loaded from Spotify's own site into this page, and this connector does
// not load one. Controlling an existing device needs nothing but the Web API over fetch.
// (spotify sdk, 2026-10-07) spotify_sdk.js is that script's half, for "this screen is the speaker"; it uses this
// connector for the sign-in, the token, `transfer` and `playOn`. Only dev/spotify_sdk_try.html loads it so far.
//
// WHO IT IS FOR, stated up front because it is the whole constraint [verified 2026-09-30 on
// developer.spotify.com - see the list below]:
//   * Starting and pausing playback "only works for users who have Spotify Premium".
//   * An app in Development Mode (which is what a household's own client ID is) needs its developer to
//     have Premium, and allows up to five authorised users. Fine for a family; not a public default.
// So it is OFF, and with no client ID it is UNAVAILABLE and says how to get one.
//
// *** THE CLIENT ID IS ENTERED ONCE (row 2.61, after 2.57). *** It is kept with the account's Spotify key on the
// server (recommend_search.py), typed on the keys page or in the Music panel, and the panel reads it back from there
// (search_key.js `spotifyClientId`). This file is handed it; it never stores one.
//
// *** THE HOUSEHOLD'S OWN CLIENT ID, AND NO CLIENT SECRET ANYWHERE. *** Authorization Code with PKCE,
// entirely in the browser: a random verifier stays on this device, Spotify is shown only its SHA-256
// hash, and the code that comes back is useless without the verifier. There is no secret to leak
// because there is none. Nimrod has no Spotify app of its own and pays for nobody's anything.
//
// *** TOKENS STAY ON THIS DEVICE. *** They are kept in this browser's local storage under a key per
// client ID, sent only to accounts.spotify.com and api.spotify.com, never to Nimrod's server, and never
// logged - nothing in this file passes a token, a code or a verifier to console.*.
//   THE ONE THING THE SERVER DOES SEE: Spotify returns the one-time authorisation CODE in the query of
//   the callback page's address, and a browser always sends the query to the server that serves the
//   page (spotify_callback.html, on this site), whose access log may write it down. With PKCE that code
//   cannot be turned into a token without the verifier, which never leaves the browser, and it is spent
//   within a second of arriving. Stated rather than hidden.
//
// WHAT WAS CHECKED, developer.spotify.com, 2026-09-30:
//   tutorials/code-pkce-flow      GET  https://accounts.spotify.com/authorize  response_type=code,
//                                  client_id, scope, code_challenge_method=S256, code_challenge,
//                                  redirect_uri, state; POST https://accounts.spotify.com/api/token
//                                  (x-www-form-urlencoded) grant_type=authorization_code, code,
//                                  redirect_uri, client_id, code_verifier - no secret. Verifier 43-128
//                                  chars; challenge = base64url(SHA-256(verifier)).
//   tutorials/refreshing-tokens   grant_type=refresh_token, refresh_token, client_id; a new refresh
//                                  token "might not be included" - keep the old one when it is not.
//   concepts/redirect_uri         HTTPS, except a loopback IP literal (http://127.0.0.1:PORT);
//                                  "localhost is not allowed".
//   reference/start-a-users-playback      PUT /v1/me/player/play?device_id=  body context_uri | uris;
//                                          scope user-modify-playback-state; 204; Premium only.
//   reference/pause-a-users-playback      PUT /v1/me/player/pause?device_id=  same scope; 204; Premium.
//   reference/get-a-users-available-devices  GET /v1/me/player/devices; scope user-read-playback-state;
//                                          devices[] { id, is_active, is_restricted, name, type, ... }.
// ADDED 2026-10-07 for row 2.55 (the weighted picker and the song-info card), read that day:
//   reference/get-playlists-items         GET /v1/playlists/{id}/items  limit 1-50, offset; each row's song is
//                                          `item` (it was `track` before Spotify's February 2026 rename; both
//                                          are read). ONLY for a playlist the user owns or collaborates on: 403
//                                          otherwise, and the old /tracks path is gone for Development Mode apps.
//   reference/get-an-albums-tracks        GET /v1/albums/{id}/tracks  limit 1-50, offset.
//   reference/add-to-queue                POST /v1/me/player/queue?uri=&device_id=  204; Premium.
//   reference/get-information-about-the-users-current-playback  GET /v1/me/player  (user-read-playback-state)
//                                          item { uri, name, duration_ms, artists[], album.images[] },
//                                          progress_ms, is_playing; 204 when nothing is playing anywhere.
//   An artist's "top tracks" was removed in February 2026, so an artist favourite plays in Spotify's order.
// UNTESTED AGAINST REAL SPOTIFY: the suite drives all of it through a fake fetch. Nobody has signed in.

import { dateLocale } from './date_words.js';
import { shuffle as shuffled } from './rng.js';
import { parseSpotifyUri, LIKED_URI } from './music_favourites.js';
import { screenLockedHere } from './screen_lock.js';
import { thumbOk } from './recommend.js';
import { cantReachWords } from './outside_reach.js';

export const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
export const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
export const SPOTIFY_API = 'https://api.spotify.com/v1';
// *** ASK ONLY FOR WHAT IS TURNED ON (row 2.61, Mike 2026-10-07: the app route "as easy to connect as they
// want"; chat note BE: ask for the history permissions when a visualization is turned on, not at first connect). ***
// Each feature names the Spotify permissions ("scopes") it needs, and a sign-in asks for the features that are on
// at that moment - nothing for a feature that is off, no library, no profile, no email:
//   play     - always: see the speakers, start, pause and queue (the endpoints listed above).
//   shuffle  - the site's weighted picker for a PLAYLIST (row 2.55): Spotify lists a playlist's songs only to its
//              owner or a collaborator, and asks for `playlist-read-private` to do it [developer.spotify.com
//              get-playlists-items, read 2026-10-07]. An album's songs are public and need nothing more.
//   history  - listening history, for a visualization of it (row 2.62). NOTHING ASKS FOR IT YET: no visualization
//              exists, so the Music panel always says it is off. This is the hook. The two scopes are Spotify's
//              "recently played" and "top artists and tracks" [training knowledge - check developer.spotify.com's
//              scopes page when the visualization is built].
// A feature turned on AFTER connecting finds its permission missing (`missingFor`): it falls back (a playlist plays
// in Spotify's own order) and the panel says "Spotify needs one more permission for this" with "Connect again".
export const SPOTIFY_SCOPE_SETS = Object.freeze({
  play: Object.freeze(['user-read-playback-state', 'user-modify-playback-state']),
  shuffle: Object.freeze(['playlist-read-private']),
  history: Object.freeze(['user-read-recently-played', 'user-top-read']),
  // liked - the account's Liked Songs, listed for the site's shuffle (GET /me/tracks). Asked for only once somebody has put
  // Liked Songs on their list [developer.spotify.com get-users-saved-tracks, read 2026-12-31].
  liked: Object.freeze(['user-library-read']),
  // (spotify sdk, 2026-10-07) THIS SCREEN IS THE SPEAKER: Spotify's Web Playback SDK (spotify_sdk.js) makes the page
  // itself a Spotify device. `streaming` is "currently available to the Web Playback SDK" and is the only scope
  // Spotify's scopes page lists the SDK under [developer.spotify.com/documentation/web-api/concepts/scopes, read
  // 2026-10-07]. Spotify's older quick-start asked for `user-read-email` and `user-read-private` too; they are NOT
  // asked for here (no profile, no email - the rule above). If the bench test shows the player refusing without
  // them, dev/spotify_sdk_try.html has a box that adds them, and this line gains them with that evidence.
  screen: Object.freeze(['streaming']),
});
// What a device connected BEFORE the split was given (2123e6e asked for these three at every connect). Its saved
// sign-in carries no list of what was granted, so this is what it is taken to have.
export const SCOPES_BEFORE_SPLIT = Object.freeze(['user-read-playback-state', 'user-modify-playback-state',
  'playlist-read-private']);
/** The scopes a sign-in asks for, given which features are on: `play` always, then each one that is. PURE. */
export function scopesFor(features = {}) {
  const out = [...SPOTIFY_SCOPE_SETS.play];
  for (const [name, list] of Object.entries(SPOTIFY_SCOPE_SETS)) {
    if (name === 'play' || !features || features[name] !== true) continue;
    for (const s of list) if (!out.includes(s)) out.push(s);
  }
  return out;
}
/** The features that are on but whose permission `granted` does not include, in SPOTIFY_SCOPE_SETS order. PURE. */
export function missingFeatures(granted, features = {}) {
  const have = new Set(Array.isArray(granted) ? granted : []);
  return Object.keys(SPOTIFY_SCOPE_SETS).filter((name) => (name === 'play' || (features && features[name] === true))
    && SPOTIFY_SCOPE_SETS[name].some((s) => !have.has(s)));
}
const scopeList = (s) => String(s || '').split(/\s+/).filter(Boolean);
export const CALLBACK_PAGE = 'spotify_callback.html';
export const PENDING_KEY = 'nimrod.spotify.pending';
export const tokenKey = (clientId) => `nimrod.spotify.tokens.${clientId}`;
// Refresh this long before Spotify says the token expires, so a request is never sent with one that
// dies on the way. Internal plumbing, not a thing anybody tunes.
const EXPIRY_SKEW_MS = 60000;
// How long a started sign-in may take before its saved verifier is thrown away.
const PENDING_TTL_MS = 15 * 60000;
// NO LIMIT ON A PLAYLIST'S LENGTH (row 2.805; Mike: one big list that grows for years). It used to stop at 500 songs so
// that nothing waited on a hundred requests. Now the music starts once FIRST_SONGS are read, taken from all over the list,
// and the rest is read behind it into the same pool. Spotify itself holds a playlist to about 10,000 songs.
// TRACK_PAGE: songs asked for at a time.
export const TRACK_PAGE = 50;
export const FIRST_SONGS = 500;        // read before playing: ten requests, about what it always waited for
// AN ARTIST (2026-12-31) is read by album: ALBUM_PAGE is the most Spotify lists at once ("Maximum: 10", its own page), and the
// albums' songs come in one more request. Music starts after FIRST_ALBUM_PAGES of them from all over their years: six
// requests, under the ten a long playlist waits for, and thirty albums and singles to choose from.
export const ALBUM_PAGE = 10;
export const FIRST_ALBUM_PAGES = 3;
export const BUSY_TRIES = 3;           // Spotify saying "too busy" is waited out this many times (its own advice: 3 to 5)
export const BUSY_WAIT_MAX_S = 120;    // ...but not a wait longer than this: that is its daily kind of limit, not a burst
// A list once read is kept in this page's memory, never saved (Spotify's terms: only what playing needs, not a copy), so
// playing a long list again does not ask for thousands of songs again. After an hour it is read afresh, for songs added.
export const LIST_FRESH_MS = 60 * 60 * 1000;
const songsShort = (read, total, what = 'songs') => `Spotify stopped before the whole ${what === 'songs' ? 'playlist' : 'artist'} was read: playing from ${
  read.toLocaleString('en-US')}${total ? ` of its ${total.toLocaleString('en-US')}` : ''} ${what}. Play it again later to read the rest.`;

export const SPOTIFY_MESSAGES = Object.freeze({
  // (row 2.55) Names the row it means, so nobody has to hunt the settings for it.
  // (row 2.61) Both point at the "Connect Spotify" steps in the panel's "Change the list", where the Client ID is
  // typed once and the Connect button is.
  'no-client-id': 'Spotify is not set up here yet. Press “Change the list” and follow the Spotify steps. You make a '
    + 'free Spotify app of your own and paste its Client ID, once. The Spotify account that makes the app needs Premium.',
  'signed-out': 'Spotify needs connecting on this device. Press “Change the list”, then Connect Spotify.',
  'premium-needed': 'Spotify only lets other apps start music for Premium accounts.',
  'no-device': 'No Spotify speaker, phone or computer is switched on. Open Spotify on one of them first.',
  'device-not-found': 'That Spotify speaker is not switched on, or is called something else.',
  busy: 'Spotify asked this screen to slow down. Try again in a minute.',
  // Row 2.148: the browser asks Spotify itself, so a blocker can stop it; the shared words (outside_reach.js).
  failed: cantReachWords('Spotify', { host: 'spotify.com' }),
  'bad-uri': 'That is not a Spotify link.',
  'not-secure': 'Connecting Spotify needs a secure address. Open this site at an address that starts with https, or as http://127.0.0.1 on this computer.',
  'state-mismatch': 'That Spotify sign-in did not match one started here. Try Connect Spotify again.',
  // (2026-10-05, screen_lock.js: signing in leaves this page for Spotify's, and a locked screen does not leave.)
  locked: 'This screen is locked, so connecting Spotify waits until it is unlocked.',
  denied: 'Spotify was not connected.',
  // (row 2.55) Why a playlist played in Spotify's own order rather than through the site's weighted picker.
  // (2026-12-31) Spotify's December 2026 change: a playlist another person made can be listed too, when this account can
  // see it. The ones Spotify makes itself (its mixes and editors' lists) are still refused.
  'not-listable': 'Spotify would not list this playlist’s songs, so it plays in Spotify’s own order. It refuses the '
    + 'playlists Spotify makes itself, and private ones. To shuffle it here, add the songs themselves: “Change the list” '
    + 'says how.',
  'no-tracks': 'Spotify gave no songs for this, so it plays in Spotify’s own order.',
  // play on (note BK item 4): asked, never taken over. {device} is Spotify's name for it ("Mike's iPhone").
  'playing-elsewhere': 'Spotify is already playing on {device}. Play this instead? What is playing there stops.',
  // (row 2.61) A feature turned on after connecting, whose permission was not asked for then.
  'needs-permission': 'Spotify needs one more permission to shuffle this playlist here. For now it plays in Spotify’s '
    + 'own order. Press “Connect again” under Spotify in “Change the list”.',
  'liked-permission': 'Spotify needs one more permission to play your Liked Songs here. Press “Connect again” under '
    + 'Spotify in “Change the list”.',
  'liked-needs-app': 'Liked Songs play here only with your own Spotify app connected on this device. Press “Change the '
    + 'list” and follow the Spotify steps.',
});

// What each feature's permission is for, in the words the panel's "Connect again" line uses (row 2.61).
export const FEATURE_WORDS = Object.freeze({
  play: 'starting and stopping music on your speakers',
  shuffle: 'reading your playlists’ songs, so they can be shuffled here',
  history: 'reading what you have listened to, for a picture of it',
  liked: 'reading your Liked Songs, so they can be shuffled here',
  screen: 'playing Spotify through this screen’s own speaker',     // spotify sdk
});

// ---- SPOTIFY JAM: A POINTER, NOT A FEATURE (Mike, 2026-10-12: "Jams should be an option for whoever wants them") ----
// WHAT WAS CHECKED, 2026-10-12:
//   * support.spotify.com/us/article/jam/ ("Start or join a Jam"): a Jam is started IN SPOTIFY'S OWN APPS (a song or
//     playlist's menu, or the Connect device picker on a phone, desktop, TV or car); "Premium is needed to start and
//     host a Jam"; free users can join one in person; joining remotely needs Premium; the Jam plays through the device
//     or speaker the host is listening on, and anyone in it can change what plays there. Spotify can start one by
//     itself on a smart or Bluetooth speaker ("Let others Jam on this speaker"). The page says nothing about the web
//     player, a browser, or a Web Playback SDK device.
//   * developer.spotify.com Web API reference, Player section (15 endpoints: playback state, transfer, devices, play,
//     pause, skip, seek, repeat, volume, shuffle, recently played, queue): NO Jam, group or social-session endpoint.
//   * developer.spotify.com/documentation/web-playback-sdk: it "create[s] a local Spotify Connect device in your
//     browser" (Premium); it does not mention Jam.
//   * community.spotify.com, Spotify for Developers, "Web API info for Jams" (the page itself would not load here; read
//     through a search engine's copy of it): a Spotify reply that Jam belongs in the playback SDKs rather than the Web
//     API, so it will not come to the Web API soon. And an Ideas post, "Give the Spotify Web API Access to Jams"
//     (2023), still a suggestion.
// SO: this site cannot start, join or end a Jam; nothing here tries. What it can honestly say is where a Jam starts.
// Whether THIS screen (spotify_sdk.js's browser device, or the embed) can be the speaker a Jam plays on is NOT in any
// source above, so the words do not promise it: they say to try. If a bench test shows it working, the line can say so.
export const SPOTIFY_JAM_WORDS = 'A Spotify Jam is listening together: everyone in it can add songs. It is started in '
  + 'the Spotify app on a phone or computer, not from this site, and starting one needs Spotify Premium. The Jam plays on '
  + 'the speaker the person who started it is listening on. Spotify does not say whether a web page that plays Spotify, '
  + 'like this one, can be that speaker, so try it and see.';

// ---- spotify sdk: HOW LONG A SIGN-IN LASTS, AND THE REMINDER (2026-10-07) ------------------------------------
// Spotify, developer.spotify.com/documentation/web-api/tutorials/refreshing-tokens, read 2026-10-07: refresh tokens
// for dashboard-registered apps "have a lifetime of 6 months"; the lifetime "starts when the user authorizes your
// app", and "Refreshing an access token does not extend the refresh token's lifetime." So the date that matters is
// the sign-in itself, kept with the tokens on this device (`signedInAt`), carried across every refresh, and replaced
// only by signing in again.
// The reminder shows where settings live (the Music panel's settings and its "Change the list"), never as a box over
// the screen: from SIGN_IN_WARN_DAYS before the end. Both numbers are listed for Mike with their argument:
//   SIGN_IN_MONTHS 6     - Spotify's own number, quoted above. Calendar months, so "around" the same day.
//   SIGN_IN_WARN_DAYS 14 - two weeks: long enough that a family visiting weekly sees it at least once, short
//                          enough that it is not a standing line people learn to ignore.
export const SIGN_IN_MONTHS = 6;
export const SIGN_IN_WARN_DAYS = 14;
const DAY_MS = 86400000;

/** When a sign-in made at `signedInAt` (ms) stops working: SIGN_IN_MONTHS calendar months later. null when unknown. PURE. */
export function signInEndsAt(signedInAt, months = SIGN_IN_MONTHS) {
  const t = Number(signedInAt);
  if (!Number.isFinite(t) || t <= 0) return null;
  const d = new Date(t);
  d.setMonth(d.getMonth() + (Number(months) > 0 ? Number(months) : SIGN_IN_MONTHS));
  return d.getTime();
}

/** A date in words, e.g. "April 12, 2027" (date_words.js). PURE apart from the locale. */
export function dayWords(ms) {
  try { return new Date(ms).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long', year: 'numeric' }); }
  catch { return new Date(ms).toDateString(); }
}

/**
 * The reminder for a sign-in: `{ due, ended, endsAt, line }`. `due` from `warnDays` before the end; `line` is the
 * sentence to show then ('' before, and '' when the date is unknown - a sign-in made before the date was kept). PURE.
 */
export function signInReminder(signedInAt, { now = Date.now(), warnDays = SIGN_IN_WARN_DAYS, months = SIGN_IN_MONTHS } = {}) {
  const endsAt = signInEndsAt(signedInAt, months);
  if (endsAt == null) return { due: false, ended: false, endsAt: null, line: '' };
  const due = now >= endsAt - Math.max(0, Number(warnDays) || 0) * DAY_MS;
  const ended = now >= endsAt;
  const line = !due ? ''
    : ended ? `Spotify sign-in ended around ${dayWords(endsAt)} — sign in again.`
      : `Spotify sign-in ends around ${dayWords(endsAt)} — sign in again.`;
  return { due, ended, endsAt, line };
}

export const callbackUrl = (loc = (typeof location !== 'undefined' ? location : null)) =>
  (loc ? `${loc.origin}/${CALLBACK_PAGE}` : '');

// ---- small pure helpers ---------------------------------------------------------------------

export function base64url(bytes) {
  let s = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// 64 characters from the unreserved set: inside the 43-128 the spec asks for.
export function makeVerifier(cryptoImpl = globalThis.crypto, length = 64) {
  const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const bytes = new Uint8Array(length);
  cryptoImpl.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += ALPHA[b % ALPHA.length];
  return out;
}

export async function challengeFor(verifier, cryptoImpl = globalThis.crypto) {
  if (!cryptoImpl || !cryptoImpl.subtle) throw Object.assign(new Error('not-secure'), { code: 'not-secure' });
  const digest = await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

/** The body for PUT /me/player/play: a track or episode goes in `uris`, anything else is a context. */
export function playBody(uri) {
  const u = parseSpotifyUri(uri);
  if (!u) return null;
  const type = u.split(':')[1];
  return (type === 'track' || type === 'episode') ? { uris: [u] } : { context_uri: u };
}

/**
 * The cover to show for a song: the smallest of Spotify's pictures that is at least 200 pixels wide (or the
 * largest when none is), and only from Spotify's own image hosts (recommend.js `thumbOk`). '' for none.
 */
export function imageOf(images) {
  const list = (Array.isArray(images) ? images : []).filter((i) => i && thumbOk(i.url));
  if (!list.length) return '';
  const wide = list.filter((i) => Number(i.width) >= 200).sort((a, b) => Number(a.width) - Number(b.width));
  return (wide[0] || list.sort((a, b) => Number(b.width || 0) - Number(a.width || 0))[0]).url;
}

/** A device by name, forgiving case and spacing; null for none. An empty name means "no preference". */
export function pickDevice(devices, name) {
  const list = (Array.isArray(devices) ? devices : []).filter((d) => d && d.id && !d.is_restricted);
  const want = String(name || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!want) return list.find((d) => d.is_active) || list[0] || null;
  return list.find((d) => String(d.name || '').toLowerCase().replace(/\s+/g, ' ').trim() === want)
    || list.find((d) => String(d.name || '').toLowerCase().includes(want)) || null;
}

function safeStorage(storage) {
  const s = storage !== undefined ? storage : (typeof localStorage !== 'undefined' ? localStorage : null);
  return {
    get(k) { try { const v = s?.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } },
    set(k, v) { try { s?.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
    del(k) { try { s?.removeItem(k); } catch { /* fine */ } },
  };
}

// Only a same-site path may be returned to after signing in - never another site.
export function safeReturn(path) {
  const p = String(path || '');
  return p.startsWith('/') && !p.startsWith('//') && !p.includes('\\') ? p : '/';
}

// ---- the connector --------------------------------------------------------------------------

export function createSpotify({
  clientId = '',
  redirectUri = callbackUrl(),
  storage = undefined,
  fetchFn = (...a) => fetch(...a),
  cryptoImpl = globalThis.crypto,
  now = () => Date.now(),
  navigate = (url) => { location.assign(url); },
  // (2026-10-05, screen_lock.js) A LOCKED SCREEN DOES NOT START A SIGN-IN: `beginLogin` navigates this page to
  // Spotify's sign-in page, which is a way out of the screen and in to an account. A seam for the suites.
  isLocked = () => { try { return screenLockedHere(); } catch { return false; } },
  // (row 2.61) Which features are on right now: { shuffle, history } (play is always on). Read when a sign-in starts
  // and when a feature checks its permission.
  wants = () => ({}),
  wait = (ms) => new Promise((r) => { setTimeout(r, ms); }),   // between tries while a long playlist is read
  rand = Math.random,
} = {}) {
  const lists = new Map();   // uri -> { at, answer } while this page is open
  const id = String(clientId || '').trim();
  const store = safeStorage(storage);
  const tokens = () => (id ? store.get(tokenKey(id)) : null);
  const wanted = () => { try { return wants() || {}; } catch { return {}; } };
  // What this device's sign-in was given: Spotify's own `scope` answer, else what was asked, else (a sign-in from
  // before the split) what every sign-in was asked for then.
  const granted = () => {
    const t = tokens();
    if (!t) return [];
    return Array.isArray(t.scopes) ? t.scopes : [...SCOPES_BEFORE_SPLIT];
  };

  async function form(body) {
    let res;
    try {
      res = await fetchFn(SPOTIFY_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(body).toString(),
      });
    } catch { return { error: 'failed' }; }
    if (!res || !res.ok) return { error: res && (res.status === 400 || res.status === 401) ? 'signed-out' : 'failed' };
    try { return { body: await res.json() }; } catch { return { error: 'failed' }; }
  }

  function keep(body, prev = null) {
    const t = {
      access: body.access_token,
      // "When a refresh token is not returned, continue using the existing token."
      refresh: body.refresh_token || prev?.refresh || null,
      expiresAt: now() + Math.max(0, Number(body.expires_in) || 3600) * 1000,
    };
    // (row 2.61) A refresh may say which permissions the new token carries; when it does not, they are unchanged.
    const sc = typeof body.scope === 'string' && body.scope.trim() ? scopeList(body.scope) : prev?.scopes;
    if (Array.isArray(sc)) t.scopes = sc;
    // (spotify sdk) A refresh does not extend the sign-in's six months, so its date carries across unchanged.
    if (prev && Number(prev.signedInAt) > 0) t.signedInAt = Number(prev.signedInAt);
    store.set(tokenKey(id), t);
    return t;
  }

  async function accessToken(force = false) {
    const t = tokens();
    if (!t || !t.access) return null;
    if (!force && now() < (t.expiresAt || 0) - EXPIRY_SKEW_MS) return t.access;
    if (!t.refresh) return null;
    const r = await form({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: id });
    if (r.error) { if (r.error === 'signed-out') store.del(tokenKey(id)); return null; }
    return keep(r.body, t).access;
  }

  // One Web API call, refreshing once on a 401. Returns { ok, status, body?, reason? }.
  async function api(method, path, body = null) {
    if (!id) return { ok: false, reason: 'no-client-id' };
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await accessToken(attempt > 0);
      if (!token) return { ok: false, reason: 'signed-out' };
      let res;
      try {
        res = await fetchFn(`${SPOTIFY_API}${path}`, {
          method,
          headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
      } catch { return { ok: false, reason: 'failed' }; }
      if (res.status === 401 && attempt === 0) continue;
      if (res.status === 401) return { ok: false, status: 401, reason: 'signed-out' };
      if (res.status === 403) return { ok: false, status: 403, reason: 'premium-needed' };
      if (res.status === 404) return { ok: false, status: 404, reason: 'no-device' };
      if (res.status === 429) {
        // Two kinds (developer.spotify.com, rate limits): a burst, worth waiting out, and a used-up quota, which is not.
        let quota = false;
        try { quota = JSON.stringify(await res.json()).includes('QUOTA_EXCEEDED'); } catch { quota = false; }
        const after = Number(res.headers?.get?.('Retry-After'));
        return { ok: false, status: 429, reason: 'busy', quota, retryAfterS: after > 0 ? after : 1 };
      }
      if (!res.ok) return { ok: false, status: res.status, reason: 'failed' };
      let json = null;
      if (res.status !== 204) { try { json = await res.json(); } catch { json = null; } }
      return { ok: true, status: res.status, body: json };
    }
    return { ok: false, reason: 'failed' };
  }

  async function deviceFor(name) {
    const r = await api('GET', '/me/player/devices');
    if (!r.ok) return { reason: r.reason };
    const devices = (r.body && Array.isArray(r.body.devices)) ? r.body.devices : [];
    if (!devices.length) return { reason: 'no-device' };
    const d = pickDevice(devices, name);
    return d ? { device: d } : { reason: name ? 'device-not-found' : 'no-device' };
  }
  const q = (deviceId) => (deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : '');
  let lastDeviceId = null;

  async function start(body, device) {
    const d = await deviceFor(device);
    if (!d.device) return { ok: false, reason: d.reason };
    const r = await api('PUT', `/me/player/play${q(d.device.id)}`, body);
    if (r.ok) lastDeviceId = d.device.id;
    return r.ok ? { ok: true, device: d.device.name } : { ok: false, reason: r.reason };
  }

  return {
    available: () => !!id,
    connected: () => !!(id && tokens()?.access),
    clientId: () => id,
    redirectUri: () => redirectUri,
    /** (row 2.61) The permissions this device's sign-in carries ([] when not connected). */
    granted: () => granted(),
    /** (row 2.61) The features that are on (`wants`, or `features` given) whose permission is missing. [] when not
     *  connected - there is nothing to ask again for until there is a sign-in. */
    missingFor: (features = wanted()) => (id && tokens()?.access ? missingFeatures(granted(), features) : []),

    /**
     * Start signing in: remember a verifier on this device, then go to Spotify. Asks for the permissions of the
     * features on now (`features`, else `wants()`), and nothing else (row 2.61). Pressing it again later, with a
     * feature newly on, is the "Connect again" - Spotify shows its consent page with the one more permission.
     */
    // (spotify sdk) `extraScopes`: more Spotify permission names to ask for this once, for a test page proving
    // whether a feature needs them (dev/spotify_sdk_try.html's "account type and email" box). Names only.
    async beginLogin({ returnTo = '/', features = wanted(), extraScopes = [] } = {}) {
      if (!id) return { ok: false, reason: 'no-client-id' };
      if (isLocked()) return { ok: false, reason: 'locked' };   // (2026-10-05, screen_lock.js)
      let verifier, challenge;
      try {
        verifier = makeVerifier(cryptoImpl);
        challenge = await challengeFor(verifier, cryptoImpl);
      } catch { return { ok: false, reason: 'not-secure' }; }
      const state = makeVerifier(cryptoImpl, 24);
      const scopes = scopesFor(features);
      for (const s of (Array.isArray(extraScopes) ? extraScopes : [])) {        // spotify sdk
        if (/^[a-z][a-z-]{2,40}$/.test(String(s)) && !scopes.includes(s)) scopes.push(String(s));
      }
      store.set(PENDING_KEY, { clientId: id, redirectUri, verifier, state, returnTo: safeReturn(returnTo), at: now(), scopes });
      const url = `${SPOTIFY_AUTHORIZE_URL}?${new URLSearchParams({
        response_type: 'code', client_id: id, scope: scopes.join(' '),
        code_challenge_method: 'S256', code_challenge: challenge, redirect_uri: redirectUri, state,
      }).toString()}`;
      navigate(url);
      return { ok: true, url, scopes };
    },

    // ---- spotify sdk (2026-10-07) ----
    /** When this device signed in (ms), or null: not connected, or a sign-in made before the date was kept. */
    signedInAt: () => { const t = tokens(); return t && Number(t.signedInAt) > 0 ? Number(t.signedInAt) : null; },
    /** The six-month reminder for this device's sign-in (`signInReminder`); nothing due when not connected. */
    reminder: (opts = {}) => {
      const t = tokens();
      return t?.access ? signInReminder(Number(t.signedInAt) > 0 ? Number(t.signedInAt) : null, { now: now(), ...opts })
        : { due: false, ended: false, endsAt: null, line: '' };
    },
    /** A fresh access token for Spotify's own player script (its `getOAuthToken`), or null. Handed only to that
     *  script, which sends it only to Spotify; never logged. */
    token: () => accessToken(false),
    /** Move this account's playback to a device by id (PUT /me/player; 204; Premium). `play: false` leaves it as it
     *  was - playing or paused - on the new device. */
    async transfer(deviceId, { play = false } = {}) {
      if (!deviceId) return { ok: false, reason: 'no-device' };
      const r = await api('PUT', '/me/player', { device_ids: [String(deviceId)], play: !!play });
      if (r.ok) lastDeviceId = String(deviceId);
      return r.ok ? { ok: true } : { ok: false, reason: r.reason };
    },
    /** Play on a device known by ID (this page's own player), with no device list asked for: these songs (`uris`),
     *  or one link in Spotify's own order (`uri`: a playlist, album, artist or a song). */
    async playOn({ uris = [], uri = '', deviceId = '' } = {}) {
      const list = (Array.isArray(uris) ? uris : []).map(parseSpotifyUri).filter((u) => /^spotify:(track|episode):/.test(u));
      const body = list.length ? { uris: list } : (uri ? playBody(uri) : null);
      if (!body) return { ok: false, reason: 'bad-uri' };
      if (!deviceId) return { ok: false, reason: 'no-device' };
      const r = await api('PUT', `/me/player/play${q(deviceId)}`, body);
      if (r.ok) lastDeviceId = String(deviceId);
      return r.ok ? { ok: true } : { ok: false, reason: r.reason };
    },

    /** Forget this device's Spotify sign-in. Spotify's own "remove access" is on the account page. */
    disconnect() { lists.clear(); if (id) store.del(tokenKey(id)); store.del(PENDING_KEY); lastDeviceId = null; },

    async devices() {
      const r = await api('GET', '/me/player/devices');
      if (!r.ok) return { ok: false, reason: r.reason, devices: [] };
      return { ok: true, devices: (r.body?.devices || []).map((d) => ({ id: d.id, name: d.name, type: d.type,
        active: !!d.is_active, restricted: !!d.is_restricted })) };
    },

    /** Play a Spotify URI on a named device (or the account's active one). */
    async play({ uri, device = '' } = {}) {
      const body = playBody(uri);
      if (!body) return { ok: false, reason: 'bad-uri' };
      return start(body, device);
    },

    /** Play these songs, in this order, on a named device (row 2.55: the site's picker chose them). */
    async playTracks({ uris = [], device = '' } = {}) {
      const list = (Array.isArray(uris) ? uris : []).map(parseSpotifyUri)
        .filter((u) => /^spotify:(track|episode):/.test(u));
      if (!list.length) return { ok: false, reason: 'bad-uri' };
      return start({ uris: list }, device);
    },

    /** (2026-11-10) The next (`dir` 1) or the previous (-1) song in what plays, on the device it was started on. */
    async skip(dir) {
      const dev = lastDeviceId ? `?device_id=${encodeURIComponent(lastDeviceId)}` : '';
      const r = await api('POST', `/me/player/${dir < 0 ? 'previous' : 'next'}${dev}`);
      return r.ok ? { ok: true } : { ok: false, reason: r.reason };
    },
    /** (2026-11-10) To this point in the song playing (ms), on the device it was started on. */
    async seekTo(ms) {
      const dev = lastDeviceId ? `&device_id=${encodeURIComponent(lastDeviceId)}` : '';
      const r = await api('PUT', `/me/player/seek?position_ms=${Math.max(0, Math.round(Number(ms) || 0))}${dev}`);
      return r.ok ? { ok: true } : { ok: false, reason: r.reason };
    },

    /** One song after the one playing now, on the device it was started on. */
    async queue(uri) {
      const u = parseSpotifyUri(uri);
      if (!/^spotify:(track|episode):/.test(u)) return { ok: false, reason: 'bad-uri' };
      const dev = lastDeviceId ? `&device_id=${encodeURIComponent(lastDeviceId)}` : '';
      const r = await api('POST', `/me/player/queue?uri=${encodeURIComponent(u)}${dev}`);
      return r.ok ? { ok: true } : { ok: false, reason: r.reason };
    },

    /**
     * The songs of a playlist or an album, for the site's own picker: `{ ok, tracks: [{ id, channel,
     * durationSec }] }` - `id` is the song's URI, `channel` its first artist (the diversity factor, as a
     * YouTube channel is), `name` its title (music only, in this page's memory, to know the song again when Spotify
     * plays its twin). A playlist Spotify makes itself is refused ('not-listable'). An ARTIST is their albums and
     * singles, one song per title; LIKED_URI is the connected account's Liked Songs.
     * A long list answers after FIRST_SONGS and `tracks` GROWS as the rest is read; `whole` resolves when it is, and
     * `short` is then the words for a list that could not be read to its end (else ''). `inOrder`: the pages in the
     * list's own order, for a player going down it; else from all over it.
     */
    async tracks(uri, { inOrder = false } = {}) {
      const u = parseSpotifyUri(uri);
      if (!u) return { ok: false, reason: 'bad-uri' };
      const [, type, sid] = u.split(':');
      const path = type === 'playlist' ? `/playlists/${sid}/items` : type === 'album' ? `/albums/${sid}/tracks`
        : type === 'artist' ? `/artists/${sid}/albums` : u === LIKED_URI ? '/me/tracks' : '';
      const step = type === 'artist' ? ALBUM_PAGE : TRACK_PAGE;
      if (!path) return { ok: false, reason: 'no-tracks' };
      // (row 2.61) A playlist's songs need the shuffle permission; a sign-in made with shuffle off does not carry it.
      // Said, not asked of Spotify (which would answer 403, read as "not yours").
      if (type === 'playlist' && id && tokens()?.access && missingFeatures(granted(), { shuffle: true }).includes('shuffle')) {
        return { ok: false, reason: 'needs-permission', feature: 'shuffle' };
      }
      if (u === LIKED_URI && id && tokens()?.access && missingFeatures(granted(), { liked: true }).includes('liked')) {
        return { ok: false, reason: 'liked-permission', feature: 'liked' };
      }
      const listKey = `${u}|${inOrder ? 'in-order' : ''}`;
      const kept = lists.get(listKey);
      if (kept && now() - kept.at < LIST_FRESH_MS) return kept.answer;
      const out = [];
      const seen = new Set();
      const titles = new Set();       // an artist's: the same song is on the single, the album and the deluxe album
      const ask = async (what) => {
        for (let i = 0; ; i++) {
          const r = await api('GET', what);
          if (r.status !== 429 || r.quota || r.retryAfterS > BUSY_WAIT_MAX_S || i >= BUSY_TRIES) return r;
          await wait(r.retryAfterS * 1000);
        }
      };
      const page = async (offset) => {
        const r = await ask(`${path}?${type === 'artist' ? 'include_groups=album,single&' : ''}limit=${step}&offset=${offset}`);
        if (!r.ok) return r;
        const items = Array.isArray(r.body?.items) ? r.body.items : [];
        let songs = items;
        if (type === 'artist') {
          const ids = items.map((a) => String(a?.id || '')).filter((a) => /^[A-Za-z0-9]{22}$/.test(a));
          const full = ids.length ? await ask(`/albums?ids=${ids.join(',')}`) : { ok: true, body: null };
          if (!full.ok) return full;
          songs = (full.body?.albums || []).flatMap((a) => a?.tracks?.items || []).filter((t) => {
            const name = String(t?.name || '').toLowerCase().trim();
            if (!(t?.artists || []).some((a) => a?.id === sid) || (name && titles.has(name))) return false;
            titles.add(name);
            return true;
          });
        }
        for (const it of songs) {
          const t = type === 'playlist' || u === LIKED_URI ? (it?.item || it?.track) : it;
          const id = parseSpotifyUri(t?.uri);
          if (!t || it?.is_local || t.is_local || !/^spotify:(track|episode):/.test(id) || seen.has(id)) continue;
          seen.add(id);
          out.push({ id, name: String(t.name || ''), channel: t.artists?.[0]?.id || t.show?.id || null,
            durationSec: Number(t.duration_ms) > 0 ? Number(t.duration_ms) / 1000 : 0 });
        }
        return { ok: true, more: !!r.body?.next && items.length >= step, total: Number(r.body?.total) || 0 };
      };
      const first = await page(0);
      if (!first.ok) {
        const refused = first.status === 403 || first.status === 404;
        return { ok: false, reason: !refused ? first.reason : u === LIKED_URI ? 'liked-permission'
          : type === 'playlist' ? 'not-listable' : 'no-tracks' };
      }
      // The pages left, in a shuffled order: the first songs chosen come from the whole list, not from its top.
      const left = [];
      const oneByOne = first.more && !first.total;      // an answer without its length: on from each page while there is more
      if (oneByOne) left.push(step);
      else if (first.more) for (let o = step; o < first.total; o += step) left.push(o);
      if (!inOrder && (type === 'artist' || left.length * TRACK_PAGE >= FIRST_SONGS)) left.splice(0, left.length, ...shuffled(left, rand));
      const answer = { ok: true, tracks: out, short: '', whole: null };
      let readTo = step;
      const read = async (n) => {
        while (left.length && n-- > 0) {
          const r = await page(left[0]);
          if (!r.ok) { answer.short = songsShort(readTo, first.total, type === 'artist' ? 'albums' : 'songs'); left.length = 0; lists.delete(listKey); return; }
          const at = left.shift();
          if (oneByOne && r.more) left.push(at + step);
          readTo += first.total ? Math.min(step, first.total - at) : step;   // the list's last page is a short one
        }
      };
      await read(type === 'artist' ? FIRST_ALBUM_PAGES - 1 : FIRST_SONGS / TRACK_PAGE - 1);
      if (!out.length) return { ok: false, reason: 'no-tracks' };
      if (!answer.short) lists.set(listKey, { at: now(), answer });
      answer.whole = read(Infinity).catch((err) => { console.error('spotify: reading a playlist', err); lists.delete(listKey); });
      return answer;
    },

    /**
     * What the account is playing now, anywhere: `{ ok, uri, name, artists, image, durationMs, progressMs,
     * isPlaying }`, with `uri: null` when nothing is. The song-info card and the picker's watch both read it.
     */
    async nowPlaying() {
      const r = await api('GET', '/me/player');
      if (!r.ok) return { ok: false, reason: r.reason };
      const it = r.body?.item;
      // play on (note BK item 4): WHERE it is playing - the same answer, no new permission (user-read-playback-state).
      const dev = r.body?.device ? { id: String(r.body.device.id || ''), name: String(r.body.device.name || '') } : null;
      if (!it || !it.uri) return { ok: true, uri: null, isPlaying: false, ...(dev ? { device: dev } : {}) };
      return {
        ok: true, uri: it.uri, name: String(it.name || ''), ...(dev ? { device: dev } : {}),
        artists: (Array.isArray(it.artists) ? it.artists : []).map((a) => String(a?.name || '')).filter(Boolean),
        image: imageOf(it.album?.images || it.images),
        durationMs: Number(it.duration_ms) || 0, progressMs: Number(r.body.progress_ms) || 0,
        isPlaying: !!r.body.is_playing,
        // For the picker's watch: the song this one stands in for (Spotify may play a twin with another address), who
        // sings it, what list it was started from, and whether Spotify's own shuffle is on.
        linked: String(it.linked_from?.uri || ''), artistIds: (it.artists || []).map((a) => String(a?.id || '')).filter(Boolean),
        context: String(r.body.context?.uri || ''), shuffled: !!(r.body.shuffle_state || r.body.smart_shuffle),
      };
    },
    /**
     * *** PLAY ON (note BK item 4, Mike 2026-10-08: "Can we make it so Spotify tells you it's playing somewhere else
     * instead of stopping it anywhere?") *** The name of the Spotify device playing NOW, when it is not `target` (a
     * device name; '' = "this screen", so any device counts). null when nothing plays, when it is the target, or when
     * Spotify cannot be asked (offline, signed out): a look that fails never stops music starting.
     * One GET /me/player, the call the song card already makes; its permission (user-read-playback-state) is in
     * every sign-in since the start (SPOTIFY_SCOPE_SETS.play), so nobody connects again for it.
     */
    async elsewhere(target = '') {
      if (!id || !tokens()?.access) return null;
      let r;
      try { r = await api('GET', '/me/player'); } catch { return null; }
      const dev = r?.ok ? r.body?.device : null;
      if (!dev || !r.body?.is_playing) return null;
      const name = String(dev.name || '');
      const want = String(target || '').toLowerCase().replace(/\s+/g, ' ').trim();
      const have = name.toLowerCase().replace(/\s+/g, ' ').trim();
      if (want && (have === want || have.includes(want))) return null;
      return name || 'another device';
    },
    /** Spotify's own shuffle off, on the device this started: with it on, Spotify reorders the songs handed to it and its
     *  "smart" kind adds songs of its own. */
    async shuffleOff() {
      const r = await api('PUT', `/me/player/shuffle?state=false${lastDeviceId ? `&device_id=${encodeURIComponent(lastDeviceId)}` : ''}`);
      return r.ok ? { ok: true } : { ok: false, reason: r.reason };
    },
    async pause() {
      const r = await api('PUT', `/me/player/pause${q(lastDeviceId)}`);
      return r.ok ? { ok: true } : { ok: false, reason: r.reason };
    },
    async resume() {
      const r = await api('PUT', `/me/player/play${q(lastDeviceId)}`);
      return r.ok ? { ok: true } : { ok: false, reason: r.reason };
    },
  };
}

/**
 * THE CALLBACK HALF, run by spotify_callback.html. Reads `?code=&state=` (or `?error=`), checks the
 * state against the one saved by `beginLogin` on THIS device, and trades the code for tokens. Returns
 * `{ ok, reason?, returnTo }`. Kept here, not in the page, so the suite can drive it with a fake fetch.
 */
export async function completeLogin(search, { storage = undefined, fetchFn = (...a) => fetch(...a),
                                              now = () => Date.now() } = {}) {
  const store = safeStorage(storage);
  const p = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  const pending = store.get(PENDING_KEY);
  store.del(PENDING_KEY);        // one use, whatever happens next
  const returnTo = safeReturn(pending?.returnTo);
  if (p.get('error')) return { ok: false, reason: 'denied', returnTo };
  const code = p.get('code');
  const state = p.get('state');
  if (!pending || !code || !state || state !== pending.state || !pending.clientId || !pending.verifier
      || now() - (Number(pending.at) || 0) > PENDING_TTL_MS) {
    return { ok: false, reason: 'state-mismatch', returnTo };
  }
  let res;
  try {
    res = await fetchFn(SPOTIFY_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: pending.redirectUri,
        client_id: pending.clientId, code_verifier: pending.verifier }).toString(),
    });
  } catch { return { ok: false, reason: 'failed', returnTo }; }
  if (!res || !res.ok) return { ok: false, reason: 'failed', returnTo };
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  if (!body || !body.access_token) return { ok: false, reason: 'failed', returnTo };
  // (row 2.61) What the sign-in was given: Spotify's `scope` answer when it sends one, else what was asked.
  const scopes = typeof body.scope === 'string' && body.scope.trim() ? scopeList(body.scope)
    : (Array.isArray(pending.scopes) ? pending.scopes : [...SCOPES_BEFORE_SPLIT]);
  store.set(tokenKey(pending.clientId), {
    access: body.access_token, refresh: body.refresh_token || null,
    expiresAt: now() + Math.max(0, Number(body.expires_in) || 3600) * 1000,
    scopes,
    signedInAt: now(),     // (spotify sdk) the start of Spotify's six months (SIGN_IN_MONTHS)
  });
  return { ok: true, returnTo };
}

// ---- the site's own order, and what is playing (row 2.55) -------------------------------------
//
// Mike, 2026-10-07: *"Are we using our randomizer for a Spotify option? I like ours better for it's weights."*
// So a Spotify PLAYLIST or ALBUM favourite, with the panel's "shuffle" on, is not handed to Spotify whole. Its
// songs are read (`tracks`), the site's weighted picker (music_pick.js over rng.js, exactly YouTube's) chooses
// HAND_SONGS of them, one after another, and Spotify is given that list to play. When its last song starts, one more is put
// in Spotify's queue, and so on, ONE AHEAD: the change from song to song is Spotify's own, with no gap, and stopping leaves
// at most one song of ours in that account's queue.
// (2026-12-31, Mike: "it seems like we're still playing through Spotify and not our own randomizer") It used to hand over
// ONE song and queue the next. Whenever that queueing failed or came late (a slowed page, a dropped connection), Spotify went on
// with its own suggestions, and the watch took the first of those for a person's choice and let go for good.
//
// HOW IT KNOWS A SONG HAS CHANGED: it asks Spotify what is playing (`nowPlaying`) once per song, just after
// that song should have ended - not on a steady tick. Paused or stopped somewhere else, it looks again once a
// minute, and after half an hour of that it stops steering. When something that is not ours is playing while songs of
// ours were still to come, or it was started from a list, somebody chose it on their phone or speaker: the run ends there and
// their choice is left alone. With none of ours left to come and no list behind it, Spotify went on by itself: the site
// hands over its next songs, once, and lets go if that does not hold.
//
// Spotify's own order is used when the shuffle is off, for a single song, an episode or a show, and when Spotify will not
// list a playlist's songs (the ones it makes itself) - and the panel says why.
//
// THE SONG-INFO CARD reads the same `nowPlaying`. With the site steering, the look per song is already made;
// in Spotify's own order the card turns the same once-a-song look on, and with the card off nothing looks.
//
// These waits are plumbing, not settings (nobody is served by tuning them); listed for Mike with the argument.
export const FIRST_LOOK_MS = 3000;     // after starting: long enough for Spotify to report the new song
export const END_SLACK_MS = 1500;      // after a song should have ended, so the next one has begun
export const IDLE_LOOK_MS = 60000;     // paused or stopped elsewhere: look again a minute later
export const RETRY_MS = 30000;         // a look that failed (offline, a busy minute): try again
export const GIVE_UP_AFTER = 5;        // failed looks in a row before it stops steering
// Songs handed to Spotify at once: about an hour of music, so an hour in which this page cannot speak to Spotify is still our
// order. Mike, 2026-12-26 (row 2.805): "picking about 20 songs at a time". More would be chosen on older news of what played.
export const HAND_SONGS = 20;
export const IDLE_LIMIT = 30;          // idle looks in a row (half an hour) before it stops steering

/**
 * A Spotify player for the music router: `{ available, play, pause, resume, stop, state, destroy }`, over a
 * `createSpotify` connector. `picker` is a music_pick.js picker (null: always Spotify's own order);
 * `shuffle()` and `songInfo()` are read at each play. `onNow(info|null)` hears what is playing, for the card;
 * `onEnded()` hears that somebody chose something else on Spotify and the run is over.
 */
export function createSpotifyPlayer({
  spotify,
  picker = null,
  shuffle = () => true,
  songInfo = () => false,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  onNow = null,
  onEnded = null,
} = {}) {
  let run = null;        // { ours, pool, current, ahead (ours, still to come), given (all of ours), back, fails, idles }
  let gen = 0;
  let timer = null;
  let info = null;
  let note = '';
  let source = null;     // the song list playing, for its `short` words (a list still being read says them later)
  let dead = false;
  const read = (f, d) => { try { const v = typeof f === 'function' ? f() : f; return v ?? d; } catch { return d; } };
  const tell = (next) => {
    info = next;
    try { onNow?.(info ? { ...info } : null); } catch (err) { console.error('spotify: onNow', err); }
  };
  function clear() { if (timer != null) { try { clearTimer(timer); } catch { /* gone */ } timer = null; } }
  function later(ms, g) {
    clear();
    if (dead || g !== gen) return;
    timer = setTimer(() => { timer = null; look(g); }, Math.max(250, ms));
  }
  function quit(ended = false) {
    gen++; clear(); run = null;
    if (ended) { try { onEnded?.(); } catch (err) { console.error('spotify: onEnded', err); } }
  }

  async function queueNext(g) {
    if (!run || !run.ours || run.ahead.length || !picker) return;
    const [nxt] = choose(run.pool, 1, run.current, run.list);
    if (!nxt) return;
    const r = await spotify.queue(nxt);
    if (run && g === gen && r.ok) { run.ahead.push(nxt); run.given.add(nxt); }
  }

  /** The next `n` songs, each chosen by the picker knowing the ones before it. Not `last`, unless it is the only one. */
  function choose(pool, n, last = null, name = null) {
    let left = pool.filter((t) => t.id !== last);
    if (!left.length) left = pool;
    const out = [];
    while (out.length < n && left.length) {
      const id = picker.next(left, { after: out, list: name });
      if (!id) break;
      out.push(id);
      left = left.filter((t) => t.id !== id);
    }
    return out;
  }

  /** Which of OUR songs Spotify is playing, or null. Its twin counts: Spotify may play the same recording under another address. */
  function oursPlaying(r) {
    if (run.given.has(r.uri)) return r.uri;
    if (r.linked && run.given.has(r.linked)) return r.linked;
    if (!r.name || !r.artistIds?.length) return null;
    return [run.current, ...run.ahead].find((id) => {
      const t = run.pool.find((x) => x.id === id);
      return t && t.name === r.name && r.artistIds.includes(t.channel);
    }) || null;
  }

  /** Spotify came to the end of our songs and went on by itself (or stopped): our next songs, on the same speaker. */
  async function takeBack(g) {
    const list = choose(run.pool, HAND_SONGS, run.current, run.list);
    run.tookBack = true;
    const r = list.length ? await spotify.playTracks({ uris: list, device: run.device || '' }) : { ok: false };
    if (!run || g !== gen || dead) return;
    if (!r.ok) { later(RETRY_MS, g); return; }
    run.back.push(run.current);
    run.current = list[0];
    run.ahead = list.slice(1);
    for (const id of list) run.given.add(id);
    picker.played(run.current);
    later(FIRST_LOOK_MS, g);
  }

  async function look(g) {
    if (!run || g !== gen || dead) return;
    let r;
    try { r = await spotify.nowPlaying(); } catch { r = { ok: false }; }
    if (!run || g !== gen || dead) return;
    if (!r.ok) {
      run.fails += 1;
      // Our songs are still playing there: after a few quick tries it asks at the slower pace, before it stops steering.
      if (run.fails >= GIVE_UP_AFTER + IDLE_LIMIT) { quit(false); return; }
      later(run.fails < GIVE_UP_AFTER ? RETRY_MS : IDLE_LOOK_MS, g);
      return;
    }
    run.fails = 0;
    const atEnd = !!run.endLook;
    run.endLook = false;
    if (!r.uri || !r.isPlaying) {
      // Just when our last song should have ended, stopped at the start of something or at nothing: the songs ran out.
      if (run.ours && atEnd && !run.ahead.length && !run.tookBack && (!r.uri || !r.progressMs)) { await takeBack(g); return; }
      if (read(songInfo, false)) tell(r.uri ? { uri: r.uri, name: r.name, artists: r.artists, image: r.image } : null);
      run.idles += 1;
      if (run.idles >= IDLE_LIMIT) { quit(false); return; }
      later(IDLE_LOOK_MS, g);
      return;
    }
    run.idles = 0;
    if (run.ours) {
      const id = oursPlaying(r);
      if (!id) {
        // Not ours. Spotify going on by itself after our last song, or somebody picking on their phone (the note above)?
        if (!run.ahead.length && !run.tookBack && !/:(playlist|album|artist|collection|show):?/.test(r.context || '')) { await takeBack(g); return; }
        tell(null);
        quit(true);
        return;
      }
      run.tookBack = false;
      if (id !== run.current) {
        const at = run.ahead.indexOf(id);
        for (const x of at >= 0 ? run.ahead.splice(0, at + 1) : [id]) {
          run.back.push(run.current);
          picker.played(x);
          run.current = x;
        }
      }
      if (r.shuffled && !run.straight) {
        run.straight = true;
        try { await spotify.shuffleOff?.(); } catch { /* the songs are still ours, in Spotify's order of them */ }
        if (!run || g !== gen || dead) return;
      }
    }
    if (read(songInfo, false)) tell({ uri: r.uri, name: r.name, artists: r.artists, image: r.image });
    if (run.ours && !run.ahead.length) await queueNext(g);
    if (!run || g !== gen) return;
    // A queue that failed is tried again within RETRY_MS, before the song it should follow has ended.
    const left = Math.max(0, r.durationMs - r.progressMs) + END_SLACK_MS;
    const soon = run.ours && !run.ahead.length && left > RETRY_MS;
    run.endLook = !soon;
    later(soon ? RETRY_MS : left, g);
  }

  return {
    available: () => !!spotify?.available?.(),
    connected: () => !!spotify?.connected?.(),

    /** Start a favourite: `{ ok, device, order: 'ours'|'spotify', note }` or `{ ok: false, reason }`. */
    async play({ uri, device = '', force = false, ask = true, songs = null, list: name = null } = {}) {
      quit(false);
      tell(null);
      note = '';
      source = null;
      const g = gen;
      const u = parseSpotifyUri(uri);
      if (!u) return { ok: false, reason: 'bad-uri' };
      // play on (note BK item 4): something already playing on this account, on a device other than the one named,
      // is ASKED about, not taken over. "Whichever is on" ('') counts any device: starting there replaces what plays.
      if (!force && ask && typeof spotify.elsewhere === 'function') {
        let other = null;
        try { other = await spotify.elsewhere(device); } catch { other = null; }
        if (g !== gen || dead) return { ok: false, reason: 'superseded' };
        if (other) return { ok: false, reason: 'playing-elsewhere', device: other };
      }
      const type = u.split(':')[1];
      // (row 2.805) A pasted list of songs is its own song list: Spotify is not asked for one.
      const given = Array.isArray(songs) && songs.length > 1 ? { ok: true, tracks: songs.map((id) => ({ id })) } : null;
      const liked = u === LIKED_URI;
      if (liked && !(picker && read(shuffle, true))) {
        // The shuffle off: Liked Songs in their own order. Spotify's play call takes songs, not this list.
        const t = await spotify.tracks(u, { inOrder: true });
        if (g !== gen || dead) return { ok: false, reason: 'superseded' };
        if (!t.ok) return { ok: false, reason: t.reason };
        songs = t.tracks.map((x) => x.id);
      }
      if (picker && read(shuffle, true) && (given || liked || ['playlist', 'album', 'artist'].includes(type))) {
        const t = given || await spotify.tracks(u);
        if (g !== gen || dead) return { ok: false, reason: 'superseded' };
        if (t.ok && t.tracks.length) {
          const list = choose(t.tracks, HAND_SONGS, null, name);
          const first = list[0];
          const r = await spotify.playTracks({ uris: list, device });
          if (g !== gen || dead) return { ok: false, reason: 'superseded' };
          if (!r.ok) return r;
          picker.played(first);
          source = t;
          t.whole?.then(() => { if (t.short && g === gen && !dead) tell(info); });   // drawn again, with the words
          run = { ours: true, list: name, pool: t.tracks, current: first, ahead: list.slice(1), given: new Set(list), fails: 0, idles: 0, back: [], device };
          later(FIRST_LOOK_MS, g);
          return { ok: true, device: r.device, order: 'ours', note: '' };
        }
        if (liked) return { ok: false, reason: t.reason || 'no-tracks' };
        note = SPOTIFY_MESSAGES[t.reason] || '';
      }
      // In the list's own order: the first 100 songs handed over at once (more is not known to be taken in one request).
      const r = given || liked ? await spotify.playTracks({ uris: songs.slice(0, 100), device }) : await spotify.play({ uri: u, device });
      if (g !== gen || dead) return { ok: false, reason: 'superseded' };
      if (!r.ok) return r;
      run = { ours: false, pool: [], current: null, ahead: [], given: new Set(), back: [], fails: 0, idles: 0 };
      if (read(songInfo, false)) later(FIRST_LOOK_MS, g);
      return { ok: true, device: r.device, order: 'spotify', note };
    },
    /** Hold: Spotify pauses, and nothing looks until it carries on. */
    async pause() { clear(); return spotify.pause(); },
    async resume() {
      const r = await spotify.resume();
      if (run && (run.ours || read(songInfo, false))) later(FIRST_LOOK_MS, gen);
      return r;
    },
    /** (2026-11-10) Previous or next track. In Spotify's own order, Spotify's own next and previous. In the site's order:
     *  next plays the next of ours (queued now if none was to come); previous plays the one before it again, with this one and
     *  the rest after it, or starts this one again when there is none (Spotify's own "previous" would play a song the
     *  watch did not choose, and it would take that as somebody else choosing). */
    canSkip: () => !!run,
    async skip(dir) {
      if (!run || dead || typeof spotify.skip !== 'function') return false;
      const g = gen;
      if (!run.ours) {
        const r = await spotify.skip(dir);
        if (r.ok && g === gen && read(songInfo, false)) later(FIRST_LOOK_MS, g);
        return !!r.ok;
      }
      if (dir > 0) {
        if (!run.ahead.length) await queueNext(g);
        if (!run || g !== gen || !run.ahead.length) return false;
        const r = await spotify.skip(1);
        if (!r.ok || !run || g !== gen) return false;
        if (run.ahead.length) { run.back.push(run.current); run.current = run.ahead.shift(); picker.played(run.current); }
        later(FIRST_LOOK_MS, g);
        return true;
      }
      const prev = run.back.pop();
      if (!prev) return !!(await spotify.seekTo?.(0))?.ok;
      const rest = [run.current, ...run.ahead].filter((id) => id && id !== prev);
      const r = await spotify.playTracks({ uris: [prev, ...rest], device: run.device || '' });
      if (!r.ok || !run || g !== gen) return false;
      run.current = prev;
      run.ahead = rest;
      later(FIRST_LOOK_MS, g);
      return true;
    },
    /** Finished with: stop steering, then pause Spotify. */
    async stop() { quit(false); tell(null); return spotify.pause(); },
    state: () => ({ steering: !!run, ours: !!run?.ours, current: run?.current || null, queued: run?.ahead[0] || null, ahead: run?.ahead.length || 0,
      timer: timer != null, note: note || source?.short || '', info: info ? { ...info } : null }),
    destroy() { dead = true; quit(false); },
  };
}
