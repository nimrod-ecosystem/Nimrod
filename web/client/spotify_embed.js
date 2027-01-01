// spotify_embed.js — SPOTIFY ON THIS SCREEN, THE WAY YOUTUBE PLAYS: SPOTIFY'S OWN EMBED IN A FRAME. Row 2.61, note BI.
//
// Mike, 2026-10-08: *"I want it to work like youtube does as much as possible."* The YouTube panel plays in YouTube's
// own frame with no app and no sign-in; this is the same for Spotify: Spotify's embed player, steered through its
// iFrame API (https://open.spotify.com/embed/iframe-api/v1). No Spotify app of the household's own is needed.
//
// MEASURED 2026-10-08 (dev/spotify_embed_frame_test.html, headless Chrome with the kiosk's autoplay flag, NOT signed in
// to Spotify): the API loads into a Nimrod page; the frame it draws asks for encrypted-media and autoplay itself; it
// plays with no press; `playback_update` carries { playingURI, isPaused, isBuffering, duration, position } (ms);
// `loadUri` switches songs in the same frame; `pause` reaches it. Signed out it plays 30-second PREVIEWS (duration
// 29713 ms). At a song's end it reports position === duration with isPaused still false, repeated: that is `atEnd`.
// There is no setVolume. NOT MEASURED HERE: full songs in a frame for a signed-in Premium browser (Mike's test; his
// signed-in desktop played full songs with the embed opened as its own page, row 2.55), and the bench Pi.
//
// *** IT IS VISIBLE, ALWAYS. *** Spotify's widget terms: shown "without alteration", and not obscured
// [developer.spotify.com/documentation/embeds/terms]. So it is drawn in the panel, at Spotify's compact size, and is
// its own song information (name, artist, cover); the site's song card is not drawn over or beside it.
//
// *** OUR WEIGHTED SHUFFLE CHOOSES THE SONG WHEN IT CAN (row 2.55), AND COUNTS EVERY SONG THAT PLAYS (Mike 2026-10-08:
// "count our shuffle"). *** With the household's Spotify app connected and the shuffle on, a playlist's or album's
// songs are read (music_spotify.js `tracks`), music_pick.js chooses one, `loadUri` plays it, and at its end the next
// is chosen. Without the app the embed has no song list to give, so the playlist plays in Spotify's own order - and
// each song that starts is still counted by the picker (`playingURI`), so the shuffle knows it when it can choose.
//
// *** IT REGISTERS WITH THE AUDIO BUS AND PAUSES UNDER A CUE. *** Its sound is in Spotify's frame, so the bus cannot turn
// it down (no setVolume); it can pause it. `whenDucked: 'pause'` as spotify_sdk.js argues (Spotify's developer policy:
// no overlapping its content with other audio). A call, hush, or another source winning the music group pause it too,
// and the bus - only the bus - starts it again.
//
// *** WHICH SPEAKER: the computer's default, always. *** Measured: the page cannot reach inside Spotify's frame to call
// setSinkId (speakers.js says it all). A chosen attached speaker is said, not silently ignored.

import { MUSIC_GROUP, VIDEO_PRIORITY } from './audio_bus.js';
import { parseSpotifyUri, LIKED_URI } from './music_favourites.js';
import { SPOTIFY_MESSAGES } from './music_spotify.js';

export const IFRAME_API_URL = 'https://open.spotify.com/embed/iframe-api/v1';
// Listed for Mike with the argument; none of these is a thing a household tunes.
export const API_LOAD_MS = 20000;      // the same 20 s spotify_sdk.js gives Spotify's other script on a facility connection
export const PREVIEW_MAX_MS = 31000;   // a preview reported 29713 ms; a real song shorter than 31 s is rare enough
export const END_SLACK_MS = 1000;      // "at the end": the position within a second of the duration
export const NEXT_WAIT_MS = 5000;      // Spotify's own order: after an end, how long to wait for it to move on by itself
// (2026-11-29, Mike: a playlist "just plays the first 2 songs in order and then stops", on a Pi, signed in.) MEASURED
// SIGNED OUT (dev/spotify_advance_measure.html, default autoplay rules, a real press): Spotify's own order went through
// 7 songs with no stop, so the stop is not this file's. Spotify's forum has the same fault for signed-in embeds (a
// playlist "stop[s] playing after first song", a token error in the console; pressing another song gets it going).
// Asking the player to go on does not help: `resume()` and `play()` after an end both start THE SAME SONG again
// (measured). So in Spotify's own order a stall is SAID (EMBED_WORDS.stalled), and the cure is the site's own order,
// where each song is loaded by name and a song that does not start can be tried again:
export const START_WAIT_MS = 15000;    // the site's order: a song asked for and not playing by then is asked for again
export const START_TRIES = 3;          // ...this many asks in all, then the next song; a Pi on a facility connection is slow.
                                       // The last ask is of a FRESH player (below): a stale sign-in refuses every song.
// (2027-01-01, Mike: it "plays like a song, and then it doesn't keep going", a Pi, signed in.) THE END WAS SEEN ONLY AS
// "position at the duration", measured signed out on previews; nobody has measured a signed-in player. If a whole song ends
// any other way, nothing chose the next and nothing was said. So an end is also: a stop in a song's last moments that
// nobody here asked for, or a song whose time is up and whose reports went quiet. Inferred, not seen on a signed-in screen.
export const NEAR_END_MS = 5000;       // reports come about once a second, slower on a busy Pi
export const LAST_STOP_MS = 2000;      // stopped this close to the end is the end, not somebody pausing
export const END_QUIET_MS = 4000;      // past when the song should have ended, before deciding that it did
export const STALL_LIMIT = 3;          // ...and after this many songs in a row that would not start, the run ends, said
// A FRESH PLAYER (2026-11-29). The forum's fault is the embed's sign-in token going stale, and the Pi where it happened had
// run its browser for six days (read-only probe; Mike: "I've used spotify on it a bunch of times. I just rebooted").
// So a new play makes Spotify's player again, with a new sign-in, when the last run stopped by itself, or when the
// player is older than this and nothing is playing. Making it costs about a second; 6 hours is far inside the six days
// and rare enough to be unnoticed. Not a setting: nobody is served by tuning it. Listed for Mike.
export const FRESH_FRAME_MS = 6 * 60 * 60 * 1000;
// Where the panel's "Sign in to Spotify" goes. accounts.spotify.com, not open.spotify.com: Spotify's own list of links its
// iPhone app takes over (its apple-app-site-association file, read 2026-12-25) has open.spotify.com's front page in it and
// not this address, and the app's sign-in is not the browser's. Android not checked on a phone.
export const SPOTIFY_SIGN_IN_URL = 'https://accounts.spotify.com/login';
export const EMBED_HEIGHT = 152;       // Spotify's compact player: name, artist, cover and its controls

export const EMBED_WORDS = Object.freeze({
  'api-load-failed': 'Spotify’s player did not load. It may be blocked (an ad blocker), or the connection is down.',
  // (rows 2.244-2.245, 2026-11-07) MIKE FOUND THE FIX on the main Pi: signed in was not enough; Chromium blocked Spotify's
  // player's cookies inside the frame, and allowing them for "spotify.com" (not "[*.]spotify.com", which Chromium refused)
  // played whole songs. So the words say exactly where. Other browsers unchecked: Chrome on Windows allows these cookies
  // unless somebody turned them off, so the same steps fix it there too when it happens.
  // (2026-12-25) The app's own sign-in is not the browser's, said first; the cookie step only for when that did not help.
  preview: 'Spotify is playing 30-second previews here. For whole songs, sign in on Spotify’s website in this same browser, '
    + 'then come back and press play again. Being signed in to the Spotify app does not count. Whole songs may also need '
    + 'Spotify Premium. Still previews? In this browser’s Settings, Privacy and security, Third-party cookies, add '
    + 'spotify.com under “Allowed to use third-party cookies”.',
  'own-order': 'This plays in Spotify’s own order here. For the site’s shuffle, connect your own Spotify app on '
    + 'this device, or add the songs themselves: “Change the list” says how.',
  'list-failed': 'Spotify did not give this screen the list of songs just now, so this plays in Spotify’s own order. Press '
    + 'play again later for the site’s shuffle.',
  'default-speaker': 'Spotify’s player always uses this computer’s own speaker. Its sound cannot be sent to another one from '
    + 'this page.',
  stalled: 'Spotify stopped after a song. If there were more songs, Spotify’s own player stopped between them, which it '
    + 'sometimes does when signed in. Press play to start again. With your own Spotify app connected, this screen '
    + 'chooses each song itself and keeps going.',
  'would-not-start': 'Spotify would not start the next songs. Press play to try again.',
});

/** Load Spotify's iFrame API once: `{ ok: true, api }` or `{ ok: false, reason: 'api-load-failed' }`; never rejects. */
export function loadIframeApi({ win = (typeof window !== 'undefined' ? window : null),
  doc = (typeof document !== 'undefined' ? document : null), src = IFRAME_API_URL, timeoutMs = API_LOAD_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) } = {}) {
  if (!win || !doc) return Promise.resolve({ ok: false, reason: 'api-load-failed' });
  // MEASURED 2026-10-08: Spotify's script calls onSpotifyIframeApiReady ONCE per page; adding the script again does not
  // call it again. So the API it handed over is kept, and every later ask gets that.
  if (win.__nimrodSpotifyIframeApi) return Promise.resolve({ ok: true, api: win.__nimrodSpotifyIframeApi });
  if (win.__nimrodSpotifyIframe) return win.__nimrodSpotifyIframe;
  const p = new Promise((resolve) => {
    let done = false;
    let timer = null;
    const finish = (r) => {
      if (done) return;
      done = true;
      if (timer != null) { try { clearTimer(timer); } catch { /* gone */ } }
      if (!r.ok) win.__nimrodSpotifyIframe = null;     // a failed load may be tried again
      resolve(r);
    };
    const prev = win.onSpotifyIframeApiReady;
    win.onSpotifyIframeApiReady = (api) => {
      try { if (typeof prev === 'function') prev(api); } catch (err) { console.error('spotify embed: earlier ready', err); }
      if (api && typeof api.createController === 'function') win.__nimrodSpotifyIframeApi = api;
      finish(api && typeof api.createController === 'function' ? { ok: true, api } : { ok: false, reason: 'api-load-failed' });
    };
    timer = setTimer(() => finish({ ok: false, reason: 'api-load-failed' }), timeoutMs);
    try {
      const s = doc.createElement('script');
      s.src = src;
      s.async = true;
      s.onerror = () => finish({ ok: false, reason: 'api-load-failed' });
      (doc.head || doc.body || doc.documentElement).appendChild(s);
    } catch { finish({ ok: false, reason: 'api-load-failed' }); }
  });
  win.__nimrodSpotifyIframe = p;
  return p;
}

/** A playback_update at the song's end (measured: position reaches duration, still "playing"). PURE. */
export const atEnd = (u) => !!u && Number(u.duration) > 0 && Number(u.position) >= Number(u.duration) - END_SLACK_MS;
/** A song length that is a preview, not the whole song. PURE. */
export const isPreview = (ms) => Number(ms) > 0 && Number(ms) <= PREVIEW_MAX_MS;

/**
 * The player. `host()` returns the element the frame lives in (the panel's stage, made visible while it plays).
 * `picker` a music_pick.js picker; `tracksFor(uri)` the app route's song list (null without the app); `shuffle()` read
 * at each play; `elsewhere()` resolves the name of another Spotify device playing now, or null (app route only).
 * `onChange(state)` hears every change; `onEnded()` hears that the run is over.
 */
export function createEmbedPlayer({
  host,
  loadApi = loadIframeApi,
  audio = null,
  audioId = 'spotify:embed',
  picker = null,
  tracksFor = null,
  shuffle = () => true,
  elsewhere = null,
  onChange = null,
  onEnded = null,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  now = () => Date.now(),
} = {}) {
  let ctl = null;
  let madeAt = 0;
  let making = null;
  let dead = false;
  let registered = false;
  let level = null;
  let gen = 0;
  let waitTimer = null;
  let startTimer = null;   // the site's order: the song asked for has not started yet
  let endTimer = null;     // the song playing should be over by `endDue`
  let endDue = 0;
  let userPaused = false;
  // `stopped`: why the last run ended by itself, when that is worth saying ('stalled', 'would-not-start'); null otherwise.
  const st = { status: 'idle', uri: null, playing: false, busPaused: false, durationMs: 0, positionMs: 0,
    preview: false, ours: false, note: '', reason: null, stopped: null };
  let run = null;          // { ours, pool, current, endedFor, type, tries, stalls, from }
  let heard = null;        // the song's address as Spotify last reported it
  const read = (f, d) => { try { const v = typeof f === 'function' ? f() : f; return v ?? d; } catch { return d; } };
  const tell = () => { try { onChange?.(state()); } catch (err) { console.error('spotify embed: onChange', err); } };
  const clearWait = () => { if (waitTimer != null) { try { clearTimer(waitTimer); } catch { /* gone */ } waitTimer = null; } };
  const clearStart = () => { if (startTimer != null) { try { clearTimer(startTimer); } catch { /* gone */ } startTimer = null; } };
  const clearEnd = () => { if (endTimer != null) { try { clearTimer(endTimer); } catch { /* gone */ } endTimer = null; } };
  // Called as the song moves: it should be over by then. One timer, which looks again when the song moved on meanwhile.
  function watchEnd(leftMs) {
    endDue = now() + leftMs + END_QUIET_MS;
    if (endTimer != null) return;
    const g = gen;
    const look = (ms) => {
      endTimer = setTimer(() => {
        endTimer = null;
        if (g !== gen || !run || dead || st.busPaused || userPaused) return;
        const more = endDue - now();
        if (more > 0) look(more); else songOver();
      }, ms);
    };
    look(leftMs + END_QUIET_MS);
  }
  // The song playing has ended, however that was seen: once per song, the next of ours, or Spotify's turn to go on.
  function songOver() {
    if (!run || run.endedFor === st.uri) return;
    clearEnd();
    run.endedFor = st.uri;
    if (run.ours) { if (!nextOurs()) finished(); return; }
    // Spotify's own order: a playlist moves on by itself; one song, or the last of a list, does not.
    const g = gen;
    const was = st.uri;
    clearWait();
    // A list that did not move on is said (a single song ending is just its end).
    const list = run.type && run.type !== 'track' && run.type !== 'episode';
    waitTimer = setTimer(() => {
      waitTimer = null;
      if (g === gen && st.uri === was) { if (list) st.stopped = 'stalled'; finished(); }
    }, NEXT_WAIT_MS);
  }
  // The site's order: watch the song just asked for. Not started by START_WAIT_MS: ask again, up to START_TRIES, then
  // the next song; STALL_LIMIT songs in a row that would not start end the run, said. A pause by a person or the bus is
  // not a song failing to start, so the watch waits it out.
  function armStart() {
    clearStart();
    if (!run || !run.ours) return;
    const g = gen;
    startTimer = setTimer(() => {
      startTimer = null;
      if (g !== gen || !run || !run.ours || dead) return;
      // `level` is the last the bus said, and it says nothing more to a player that is not playing: an old 0 is not a hold.
      if (st.busPaused || userPaused || (level === 0 && audio?.isActive?.(audioId) !== false)) { armStart(); return; }
      run.tries = (run.tries || 0) + 1;
      if (run.tries < START_TRIES) {
        if (run.tries === START_TRIES - 1) { afresh(); return; }
        try { ctl.loadUri(run.current); ctl.play(); } catch { /* the next try, or the next song */ }
        armStart();
        return;
      }
      run.tries = 0;
      run.stalls = (run.stalls || 0) + 1;
      if (run.stalls >= STALL_LIMIT || !nextOurs()) { st.stopped = 'would-not-start'; finished(); }
    }, START_WAIT_MS);
  }

  // Spotify's player made again, in the middle of a run, and the song asked of that one.
  async function afresh() {
    const g = gen;
    try { ctl?.destroy?.(); } catch { /* gone */ }
    ctl = null;
    st.status = 'idle';
    const e = await ensure(run.current);
    if (g !== gen || !run || dead) return;
    if (!e.ok) { st.stopped = 'would-not-start'; finished(); return; }
    run.from = null;
    // Paused while there was no player to tell: the new one was made with this song in it, and waits for Play.
    if (!userPaused) { try { ctl.loadUri(run.current); ctl.play(); } catch { /* the watch goes on to the next song */ } }
    armStart();
  }

  // SPOTIFY MAY PLAY A TWIN: the same recording under another address than the one asked for. In the site's order nothing else
  // can start in this frame, so a song that is not the one before (`run.from`, whose late reports still come) is the one asked
  // for. Without this the watch above would start it over, and then skip it.
  function songOf(raw) {
    if (!run?.ours || !raw || raw === run.current) return raw;
    return raw === run.from ? st.uri : run.current;
  }

  function busActive(on) {
    if (!audio) return;
    try {
      if (!registered) {
        audio.register?.(audioId, { tier: 'media', group: MUSIC_GROUP, groupPriority: VIDEO_PRIORITY, whenDucked: 'pause', onGain });
        registered = true;
      }
      audio.setActive?.(audioId, on);
    } catch (err) { console.error('spotify embed: audio bus', err); }   // advice: a broken bus never silences it
  }
  function onGain(l) {
    level = l;
    if (!ctl) return;
    if (!(l > 0)) {
      if (st.playing && !st.busPaused) { st.busPaused = true; clearEnd(); try { ctl.pause(); } catch { /* gone */ } tell(); }
      return;
    }
    if (st.busPaused) { st.busPaused = false; try { ctl.resume(); } catch { /* gone */ } tell(); }
  }

  function finished() {
    const g = gen;
    clearWait();
    clearStart();
    clearEnd();
    run = null;
    st.playing = false;
    busActive(false);
    tell();
    if (g === gen) { try { onEnded?.(); } catch (err) { console.error('spotify embed: onEnded', err); } }
  }

  function nextOurs() {
    if (!run || !run.ours) return false;
    let nxt = null;
    if (run.inOrder) {
      // The list's own order: the song after this one; after the last, the run is over (as Spotify's order ends).
      const i = run.pool.findIndex((t) => t.id === run.current);
      nxt = run.pool[i + 1]?.id || null;
    } else {
      if (!picker) return false;
      const pool = run.pool.filter((t) => t.id !== run.current);
      nxt = picker.next(pool.length ? pool : run.pool, { list: run.list });
    }
    if (!nxt) return false;
    clearEnd();
    (run.back ||= []).push(run.current);   // (2026-11-10) what Previous track goes back to
    run.current = nxt;
    run.from = heard;
    try { ctl.loadUri(nxt); ctl.play(); } catch { return false; }
    armStart();
    return true;
  }

  function onUpdate(u) {
    if (dead || !u) return;
    const raw = parseSpotifyUri(u.playingURI);
    const uri = raw ? songOf(raw) : st.uri;
    if (raw) heard = raw;
    const playing = !u.isPaused;
    const same = !!uri && uri === st.uri;
    const at = Number(u.position) || 0;
    const moved = !same || at !== st.positionMs;
    // Stopped, and nobody here stopped it: back at the start from a song's last moments, or within a moment of the end.
    const ranOut = same && !playing && !userPaused && !st.busPaused && st.durationMs > 0
      && ((at < END_SLACK_MS && st.positionMs >= st.durationMs - NEAR_END_MS) || at >= st.durationMs - LAST_STOP_MS);
    st.durationMs = Number(u.duration) || 0;
    st.positionMs = at;
    // A NEW SONG STARTED: count it (the shuffle's memory, every song that plays - ours or Spotify's own order).
    if (uri && uri !== st.uri && playing) {
      st.uri = uri;
      if (picker && /^spotify:(track|episode):/.test(uri)) { try { picker.played(uri); } catch { /* the picker's own log */ } }
      if (run) run.endedFor = null;
      clearWait();
      st.stopped = null;       // it moved on after all (a slow hand-over): nothing to say
    }
    // The site's order: the song asked for is playing (a new one, or the same song asked for again).
    if (run && run.ours && playing && uri && uri === run.current) { clearStart(); run.tries = 0; run.stalls = 0; }
    st.preview = isPreview(st.durationMs);
    if (playing && level === 0 && audio) {
      // The bus says silent (a cue, a call, hush): the bus is the authority; it carries it on.
      st.busPaused = true;
      try { ctl.pause(); } catch { /* gone */ }
    }
    if (playing !== st.playing) {
      st.playing = playing;
      if (playing) busActive(true); else if (!st.busPaused) busActive(false);
    }
    if (atEnd(u) || ranOut) songOver();
    else if (!playing) clearEnd();
    else if (run && moved && uri && st.durationMs > 0 && !st.busPaused && run.endedFor !== uri) watchEnd(st.durationMs - at);
    tell();
  }

  async function ensure(firstUri) {
    if (ctl) return { ok: true };
    if (making) return making;
    making = (async () => {
      const r = await loadApi();
      if (dead) return { ok: false, reason: 'gone' };
      if (!r || !r.ok) { st.status = 'failed'; st.reason = 'api-load-failed'; tell(); return { ok: false, reason: 'api-load-failed' }; }
      const el = read(host, null);
      if (!el) return { ok: false, reason: 'api-load-failed' };
      el.hidden = false;
      // The API puts its frame IN PLACE OF the element it is given, so it gets a slot of its own inside the stage.
      const slot = (el.ownerDocument || document).createElement('div');
      el.innerHTML = '';
      el.appendChild(slot);
      const made = await new Promise((resolve) => {
        let settled = false;
        const t = setTimer(() => { if (!settled) { settled = true; resolve(null); } }, API_LOAD_MS);
        try {
          r.api.createController(slot, { uri: firstUri, width: '100%', height: EMBED_HEIGHT }, (c) => {
            c.addListener?.('playback_update', (e) => { if (!ctl || ctl === c) onUpdate(e?.data || {}); });   // not one put away
            c.addListener?.('ready', () => { if (!settled) { settled = true; try { clearTimer(t); } catch { /* gone */ } resolve(c); } });
          });
        } catch { if (!settled) { settled = true; try { clearTimer(t); } catch { /* gone */ } resolve(null); } }
      });
      if (dead) { try { made?.destroy?.(); } catch { /* gone */ } return { ok: false, reason: 'gone' }; }
      if (!made) { st.status = 'failed'; st.reason = 'api-load-failed'; tell(); return { ok: false, reason: 'api-load-failed' }; }
      ctl = made;
      madeAt = now();
      st.status = 'ready';
      return { ok: true };
    })();
    const r = await making;
    making = null;
    return r;
  }

  const api = {
    /** Play a Spotify link here: `{ ok, order: 'ours'|'spotify', note }` or `{ ok: false, reason, device? }`. */
    async play({ uri, force = false, songs = null, list = null } = {}) {   // `list`: the name its place in the shuffle is kept under
      const g = ++gen;
      clearWait();
      clearStart();
      clearEnd();
      run = null;
      userPaused = false;
      // A fresh player (FRESH_FRAME_MS): after a run that stopped by itself, or an old one while nothing plays.
      // (2026-12-25) And after previews: the frame was loaded signed out, and somebody told to "sign in and press play
      // again" would otherwise get the same signed-out frame. (Inferred: not measured with a real sign-in.)
      if (ctl && !making && (st.stopped || st.preview || (!st.playing && now() - madeAt > FRESH_FRAME_MS))) {
        try { ctl.destroy?.(); } catch { /* gone */ }
        ctl = null;
        st.status = 'idle';
        st.preview = false;
      }
      st.stopped = null;
      const u = parseSpotifyUri(uri);
      if (!u) return { ok: false, reason: 'bad-uri' };
      // (note BK item 4) Another device on the connected account playing now: ask, do not take over.
      if (!force && typeof elsewhere === 'function') {
        let name = null;
        try { name = await elsewhere(); } catch { name = null; }
        if (g !== gen || dead) return { ok: false, reason: 'superseded' };
        if (name) return { ok: false, reason: 'playing-elsewhere', device: name };
      }
      const type = u.split(':')[1];
      let first = u;
      let ours = false;
      let chosen = null;
      st.note = '';
      // (2026-11-29) With the app's song list, the site loads each song itself in BOTH orders: shuffled by our picker,
      // or the list's own order with the shuffle off. Leaving "in order" to Spotify's player is what stalled (above).
      // (row 2.805) A pasted list of songs (`songs`) is its own song list: no app needed.
      const liked = u === LIKED_URI;
      const given = Array.isArray(songs) && songs.length > 1 ? { ok: true, tracks: songs.map((id) => ({ id })) } : null;
      if ((given || (typeof tracksFor === 'function' && (liked || type === 'playlist' || type === 'album' || (type === 'artist' && picker && read(shuffle, true))))) && (picker || !read(shuffle, true))) {
        const inOrder = !picker || !read(shuffle, true);
        let t = null;
        try { t = given || await tracksFor(u, { inOrder }); } catch { t = null; }
        if (g !== gen || dead) return { ok: false, reason: 'superseded' };
        if (t && t.ok && t.tracks?.length) {
          const pick = inOrder ? t.tracks[0].id : picker.next(t.tracks, { list });
          if (pick) { first = pick; ours = true; chosen = { ours: true, source: t, inOrder, list, pool: t.tracks, current: pick, endedFor: null }; }
        }
        // Spotify's frame cannot open Liked Songs at all; the rest it plays in its own order, and the reason is said.
        if (!chosen && liked) return { ok: false, reason: t?.reason === 'signed-out' || !t ? 'liked-needs-app' : t.reason || 'no-tracks' };
        if (!chosen) {
          st.note = !t || t.reason === 'signed-out' ? EMBED_WORDS['own-order']
            : ['needs-permission', 'not-listable', 'no-tracks'].includes(t.reason) ? SPOTIFY_MESSAGES[t.reason] : EMBED_WORDS['list-failed'];
        }
      } else if (liked) {
        return { ok: false, reason: 'liked-needs-app' };
      } else if (type === 'playlist' || type === 'album' || type === 'artist' || type === 'show') {
        st.note = EMBED_WORDS['own-order'];
      }
      const e = await ensure(first);
      if (g !== gen || dead) return { ok: false, reason: 'superseded' };
      if (!e.ok) return e;
      run = chosen || { ours: false, pool: [], current: first, endedFor: null };
      run.type = type;
      run.from = heard;
      run.source?.whole?.then(() => { if (run?.source?.short && g === gen && !dead) tell(); });   // drawn again, with the words
      st.uri = null;           // the first report of the song counts it
      st.ours = ours;
      try { const h = read(host, null); if (h) h.hidden = false; ctl.loadUri(first); ctl.play(); }
      catch { return { ok: false, reason: 'failed' }; }
      armStart();
      tell();
      return { ok: true, order: ours ? 'ours' : 'spotify', note: st.note };
    },
    async pause() { st.busPaused = false; userPaused = true; clearEnd(); try { ctl?.pause(); } catch { /* gone */ } return { ok: true }; },
    async resume() { userPaused = false; try { ctl?.resume(); } catch { /* gone */ } return { ok: true }; },
    /** (2026-11-08) Rewind or fast forward: `sec` from where the last report said it was (Spotify's own `seek`, in seconds). */
    seekBy(sec) {
      if (!ctl || typeof ctl.seek !== 'function' || !(st.durationMs > 0)) return false;
      const to = st.positionMs / 1000 + (Number(sec) || 0);
      const end = Math.max(0, st.durationMs / 1000 - 1);
      try { ctl.seek(Math.max(0, Math.min(to, end))); return true; } catch { return false; }
    },
    /** (2026-11-10) Previous or next track: only in the site's own order (the songs were listed through the app). Spotify's
     *  player here has no "next" to ask for, so in Spotify's own order it cannot, and the buttons say so. Previous with
     *  nothing before it starts this song again. */
    canSkip: () => !!(ctl && run?.ours),
    skip(dir) {
      if (!ctl || !run?.ours) return false;
      clearEnd();
      run.endedFor = null;
      if (dir > 0) return nextOurs();
      const prev = run.back?.pop();
      try {
        if (!prev) { ctl.seek(0); return true; }
        run.current = prev;
        run.from = heard;
        ctl.loadUri(prev); ctl.play();
        armStart();
        return true;
      } catch { return false; }
    },
    /** Finished with: pause, stop steering, and put the frame away. */
    async stop() {
      gen++; clearWait(); clearStart(); clearEnd(); run = null;
      try { ctl?.pause(); } catch { /* gone */ }
      st.playing = false; st.busPaused = false;
      busActive(false);
      try { const h = read(host, null); if (h) h.hidden = true; } catch { /* gone */ }
      tell();
      return { ok: true };
    },
    state,
    available: () => true,
    destroy() {
      dead = true; gen++; clearWait(); clearStart(); clearEnd(); run = null;
      try { ctl?.destroy?.(); } catch { /* gone */ }
      ctl = null;
      try { if (registered) { audio?.setActive?.(audioId, false); audio?.unregister?.(audioId); } } catch { /* gone */ }
      registered = false;
    },
  };
  function state() { return { ...st, note: st.note || run?.source?.short || '', steering: !!run, shuffled: !!(run?.ours && !run.inOrder), timer: waitTimer != null, current: run?.current || null }; }
  return api;
}
