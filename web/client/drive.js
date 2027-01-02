// drive.js — the client half of REMOTE DRIVE: press it there, it happens here.
//
// The settings half of "two screens for one device" already worked and needed no transport
// at all: bindings are per-person, they live on the server, and the kiosk's input runtime
// re-reads them when they change. This is the other half — a clinician pressing something
// on a laptop and the patient's screen answering NOW, not in a poll.
//
// WHY THIS SITS ON TOP OF THE INPUT BUS RATHER THAN BESIDE IT. A driver sends a VERB. The
// receiving screen publishes that verb onto its own bus, and from there everything already
// built takes over: the router points it at the focused panel, the settings menu takes it
// if the menu is open, the modules answer exactly as they do for a switch in the room. So
// remote drive is not a second way to control a screen — it is the SAME way, with a longer
// wire. That is only possible because the input bus reached the kiosk first.
//
// WHAT CROSSES THE WIRE IS A NAME FROM A FIXED LIST, never a bus topic. If it were a topic,
// anybody holding a socket could publish anything at all onto a bedside screen. The server
// enforces the same list; this end does too, because a client that sends rubbish should
// find out at the client.
//
// THE TICKET. A browser cannot put headers on a WebSocket handshake, so the device key an
// unattended kiosk authenticates with cannot be sent that way, and putting it in the query
// string would leak a long-lived secret into access logs. Instead: an authenticated POST
// buys a single-use, thirty-second ticket, and the ticket goes in the URL. A token in a URL
// is a different thing from a secret in a URL.
//
// RECONNECTION IS NOT OPTIONAL. This runs on a Pi on facility wifi. The socket WILL drop,
// and a remote-drive feature that silently stops working is worse than one that visibly
// says "not connected" — so state changes are reported and reconnection backs off rather
// than hammering.

import { authHeaders, httpError, onLoginPause } from './auth.js';
import { verbTopic } from './actions.js';
import { ACTIVATION_TOPIC } from './input.js';
import { asRemotePress, gatePermits, senderMeta, DEFAULT_REMOTE_ROLE } from './sender.js';

// Mirrored from actions.js, and mirrored again on the server. Duplicated on purpose: this
// is a boundary, and a boundary that widens because another file grew an entry is not one.
/** (2026-12-11) A screen says "a person used me" at most this often (sendActive, argued there). */
export const ACTIVE_EVERY_MS = 10000;

export const DRIVE_VERBS = [
  'select', 'back', 'next', 'prev', 'up', 'down', 'left', 'right', 'menu',
  'focus-next', 'focus-prev',
];

// (row 2.420) A DEVICE'S WORDS: the account's own controllers (the M5Stack Dial, buttons on a Core2), mirrored from drive.py
// DEVICE_WORDS for the same reason as the verbs. A screen publishes each as that device's own topic (dial/next,
// buttons/yes): the Dial's reach the screen's Dial brain (dial_host.js), the buttons' what the screen has selected.
// (2026-12-21) And the units plugged into a Dial (drive.py's paragraph argues the shapes; unit_host.js hears them): a
// keyboard key as "k" and its ASCII in hex or a named key, the joystick as a mouse ("move_X_Y", X and Y -4..4; press and
// release), the Byte Button's b1..b8. Built from the same rules as drive.py's, so a typo cannot make the two differ.
const hex2 = (c) => c.toString(16).padStart(2, '0');
export const KEY_WORDS = Object.freeze([
  ...Array.from({ length: 0x7f - 0x20 }, (_, i) => `k${hex2(0x20 + i)}`),
  'enter', 'backspace', 'escape', 'tab', 'delete', 'up', 'down', 'left', 'right',
]);
export const JOY_LEVELS = Object.freeze([-4, -3, -2, -1, 0, 1, 2, 3, 4]);
export const JOY_WORDS = Object.freeze([
  ...JOY_LEVELS.flatMap((x) => JOY_LEVELS.map((y) => `move_${x}_${y}`)), 'press', 'release',
]);
export const DEVICE_WORDS = Object.freeze({
  dial: Object.freeze(['next', 'prev', 'select', 'back']),
  buttons: Object.freeze(['yes', 'no', 'other', 'problem']),   // 'problem': the joystick's fourth (2026-12-04)
  keyboard: KEY_WORDS,
  joystick: JOY_WORDS,
  bytebutton: Object.freeze(['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8']),
});
export const deviceTopic = (device, word) => `${device}/${word}`;

export const STATES = ['offline', 'connecting', 'connected'];

// Mirrored from drive.py, same reason as the verbs. A signal is how the two ends of a call
// swap an offer and an answer before any media can flow — the one part of a call that
// cannot be peer-to-peer, because the peers cannot reach each other yet.
//
// *** A SIGNAL IS NEVER PUBLISHED ONTO THE BUS. *** A verb arrives and becomes a press,
// which is the whole design; a signal arrives and goes to the call transport and nowhere
// else. If a signal could reach the bus, this socket would be a way to publish arbitrary
// payloads onto a bedside screen, which is exactly what the verb allowlist exists to stop.
export const SIGNAL_KINDS = ['offer', 'answer', 'bye', 'ice'];

// The games a call may be offered, or a caller may ask for (game_rooms.py GAMES; Word Builder since 2026-10-12). An
// invitation or an ask for anything else is ignored.
export const GAME_INVITE_GAMES = ['quiz_mix', 'word_builder'];

const wsURL = (base, personId, ticket, role, follow = false, idle = false, device = '', deviceName = '', callAs = '') => {
  const origin = base
    || (typeof location !== 'undefined' ? `${location.protocol}//${location.host}` : '');
  const scheme = origin.startsWith('https') ? 'wss' : 'ws';
  const host = origin.replace(/^https?:\/\//, '');
  return `${scheme}://${host}/api/drive/${encodeURIComponent(personId)}`
    + `?t=${encodeURIComponent(ticket)}&role=${encodeURIComponent(role)}`
    // watching along (row 2.79): counted as a follower from the first presence, so the screen never says "helping".
    + (follow && role === 'driver' ? '&follow=1' : '')
    // connected, not pressing (row 2.83): not counted as helping from the first presence either.
    + (!follow && idle && role === 'driver' ? '&idle=1' : '')
    // which device this SCREEN is (2026-10-25, drive.py ScreenTargets), so a call can ring it alone.
    + (role === 'screen' && device ? `&screenId=${encodeURIComponent(device)}${deviceName ? `&screenName=${encodeURIComponent(deviceName)}` : ''}` : '')
    // WHICH OF THIS LOGIN'S PEOPLE IS CALLING (row 2.167, 2026-10-31): a screen calling from its Call panel calls as the
    // person it is for. The server keeps it only when that person is this login's own (app.py drive_socket).
    + (role === 'driver' && callAs ? `&as=${encodeURIComponent(callAs)}` : '');
};

export function connectDrive({
  personId,
  role = 'driver',
  user = null,
  base = '',
  onVerb = null,          // screens: a verb arrived
  onDevice = null,        // screens: a device's word arrived (row 2.420): (device, word)
  onSignal = null,        // both: a call signal arrived — goes to the transport, never the bus
                          //   (a convenience; `link.onSignal(cb)` is the general form)
  onPresence = null,      // both: how many screens / drivers are in the room
  onState = null,         // both: offline | connecting | connected
  // WATCHING ALONG (row 2.79, play_sync.js): a DRIVER socket opened to follow what a screen plays. It tells the
  // server so on every (re)connect; the server then counts it as a follower, hands it the screen's `play`
  // messages, and drops anything else it sends - a following socket only watches.
  follow = false,
  // CONNECTED, NOT PRESSING (row 2.83, Mike at the bench 2026-10-14): a DRIVER socket that starts out not driving (the
  // Remote page with "Send what I press" off). The server leaves it out of `drivers`, so the screen does not say
  // "Someone is helping" for a page that is only open. `setDriving(on)` changes it; a press marks it driving at the
  // server by itself (the server announces it before passing the press on). Kept across reconnects.
  idle = false,
  // WHICH DEVICE (2026-10-25, a SCREEN only; device_id.js): its id and name, so a call can ring this screen alone.
  device = '',
  deviceName = '',
  // WHO IS CALLING (row 2.167, a DRIVER only): one of this login's own people, when a page calls as somebody other than
  // the login's first person (a screen's Call panel calls as the person the screen is for). '' = the login itself.
  callAs = '',
  // Seams, so the test needs no server and no real socket.
  fetchImpl = (typeof fetch !== 'undefined' ? fetch : null),
  SocketImpl = (typeof WebSocket !== 'undefined' ? WebSocket : null),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  now = () => Date.now(),
  // 1s, 2s, 4s, 8s, capped. Long enough not to hammer a server that is down, short enough
  // that somebody standing at the screen does not give up on it.
  backoff = [1000, 2000, 4000, 8000],
} = {}) {
  if (!personId) throw new Error('connectDrive: personId is required');
  if (!['screen', 'driver'].includes(role)) throw new Error(`connectDrive: bad role "${role}"`);

  let sock = null;
  let state = 'offline';
  let closed = false;
  let attempt = 0;
  let timer = null;
  let presence = { screens: 0, drivers: 0 };
  let marksCalls = false;         // this socket's server says on every call offer whether its sender may call (byMayCall)
  let driving = !idle;            // row 2.83: what this driver last told the server (sent again on every reconnect)

  // SIGNALS ARE SUBSCRIBED TO, NOT HANDED IN ONCE. The kiosk opens this socket at boot and
  // the call transport is built later (and rebuilt, if the panel is torn down and remounted),
  // so a single constructor callback would either be null when the socket opens or stale
  // afterwards. Verbs do not have this problem — the host that mounts the screen owns them
  // for the whole session — which is why only this one is a set.
  const signalSubs = new Set();
  if (onSignal) signalSubs.add(onSignal);
  const inviteSubs = new Set();     // a game offered to the call (drivers only; see onmessage)
  const askSubs = new Set();        // a caller asking this screen to open a game on the call (screens only, 2026-10-12)
  const groupSubs = new Set();      // group calls (2026-10-09): the server's group messages (call_group.js)
  const playSubs = new Set();       // watching along (row 2.79): a screen's `play`, for a following driver only
  // who may see a screen (2026-10-12, server/screen_access.py): a driver hears whether it is seeing, waiting for the
  // screen's "yes", or refused; a screen hears the questions ("may <name> see this screen?") and its lends' state.
  const followSubs = new Set();
  const accessSubs = new Set();
  // A SCREEN'S OWN BAR ON A PHONE (row 2.795; server/bar_relay.py says what may cross, screen_bar.js and phone_bar.js use it).
  const barSubs = new Set();        // a driver: a screen's bar, or that it went
  const barAskSubs = new Set();     // a screen: somebody has its bar open, or nobody does any more
  const barInputSubs = new Set();   // a screen: a press on it, or the trackpad
  const showsSubs = new Set();      // a driver: what is on a screen, in words, for a note
  const togetherSubs = new Set();   // a screen: another one of its group (row 2.951, screens_together.js)
  const showsAskSubs = new Set();   // a screen: a phone asks for that
  let watchingBar = false;          // what this driver last asked for, sent again on every reconnect
  const fanBar = (subs, m) => { for (const fn of [...subs]) { try { fn(m); } catch (err) { console.error('drive: bar', err); } } };
  const lendWaits = new Map();      // session -> [{ resolve, timer }]: a lend waiting for the server's answer
  const pings = new Map();          // n -> { sent, resolve, timer }: pings waiting for their pong
  let pingSeq = 0;
  // WHOEVER THIS PAGE WAS OPENED FOR HAS SIGNED OUT (auth.js): every call on this link is hung up, at the other end and here, and it
  // stays closed. The site does the same (server/open_connections.py).
  const calls = new Map();          // purpose and session -> { purpose, session }, from the signals as they pass
  const CALLS_MAX = 20;             // more than a page has at once: a screen hears offers that another screen takes, and no end to those
  const noteCall = ({ kind, purpose, session }) => {
    if (typeof session !== 'string' || !session) return;
    const key = JSON.stringify([purpose ?? null, session]);
    calls.delete(key);
    if (kind === 'offer' || kind === 'answer') calls.set(key, { ...(purpose == null ? {} : { purpose }), session });
    if (calls.size > CALLS_MAX) calls.delete(calls.keys().next().value);
  };
  let left = false;
  const offLogin = onLoginPause((what) => {
    if (what === 'on' && left) { left = false; open(); return; }
    if ((what !== 'left' && what !== 'over') || left) return;
    const had = [...calls.values()]; calls.clear();
    for (const c of had) sendSignal({ kind: 'bye', reason: 'hangup', ...c });
    left = true;
    for (const c of had) fanSignal({ kind: 'bye', reason: 'hangup', ...c });
    clearTimer(timer);
    try { sock?.close(); } catch { /* already gone */ }
  });
  const fanSignal = (sig) => {
    for (const fn of [...signalSubs]) {
      try { fn(sig); } catch (err) { console.error('drive: signal subscriber', err); }
    }
  };

  const setState = (s) => { if (s !== state) { state = s; onState?.(s); } };

  async function ticketFor() {
    const res = await fetchImpl(`${base}/api/drive/ticket/${encodeURIComponent(personId)}`, {
      method: 'POST', headers: authHeaders(user),
    });
    if (!res.ok) throw httpError(res, `ticket -> ${res.status}`);
    return (await res.json()).ticket;
  }

  function retry() {
    if (closed || left) return;
    const wait = backoff[Math.min(attempt, backoff.length - 1)];
    attempt += 1;
    clearTimer(timer);
    timer = setTimer(() => open(), wait);
  }

  async function open() {
    if (closed || left) return;
    setState('connecting');
    let ticket;
    try {
      ticket = await ticketFor();
    } catch {
      // No ticket means no auth or no server. Both are "try again shortly", not "throw at
      // whoever mounted this" — a bedside screen must not die because a fetch failed.
      setState('offline');
      retry();
      return;
    }
    if (closed || left) return;

    try {
      sock = new SocketImpl(wsURL(base, personId, ticket, role, follow, !driving, device, deviceName, callAs));
    } catch {
      setState('offline');
      retry();
      return;
    }

    sock.onopen = () => {
      attempt = 0;
      // Before anything else, so the server never counts this socket as helping for even a moment.
      if (follow && role === 'driver') { try { sock.send(JSON.stringify({ type: 'follow', on: true })); } catch { /* onclose follows */ } }
      setState('connected');
      if (watchingBar) sendRaw({ type: 'bar-watch', on: true });
    };
    sock.onmessage = (ev) => {
      let msg = null;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'presence') {
        // `followers` (row 2.79): how many of the drivers are only watching along. Absent from an older server: 0.
        // `watchers` (2026-10-12, screens only): the names of who is seeing, as the server knows them - the name the
        // owner gave them, or their own display name - for "Sharing your screen with ...". Cleaned and bounded here.
        const watchers = Array.isArray(msg.watchers)
          ? msg.watchers.filter((n) => typeof n === 'string' && n.trim()).map((n) => n.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 60)).slice(0, 8)
          : [];
        // Kept for this socket only: a page may reconnect to a server from before or after an update.
        if (role === 'screen' && msg.marksCalls === true) marksCalls = true;
        presence = { screens: msg.screens | 0, drivers: msg.drivers | 0, followers: msg.followers | 0, watchers };
        onPresence?.({ ...presence, watchers: [...watchers] });
        return;
      }
      // WHO MAY SEE (2026-10-12): a driver's own "are you seeing" answer from the server - on, asking, refused, off.
      if (msg.type === 'follow-state' && role === 'driver' && typeof msg.state === 'string') {
        const st = { state: msg.state, reason: typeof msg.reason === 'string' ? msg.reason : null,
                     seconds: Number.isFinite(msg.seconds) ? msg.seconds : null };
        for (const fn of [...followSubs]) { try { fn(st); } catch (err) { console.error('drive: follow state', err); } }
        return;
      }
      // ...and a screen's: the questions put to it, the questions gone, and the state of what it lent on a call.
      // Built by the SERVER; handed to their own listeners, never to the bus.
      if (role === 'screen' && (msg.type === 'see-ask' || msg.type === 'see-ask-ended' || msg.type === 'lend-state')) {
        if (msg.type === 'lend-state' && typeof msg.session === 'string') {
          // One wait per session AND what (2026-10-14: "see" and "drive" are lent separately on one call).
          const key = `${msg.session}|${msg.what || 'see'}`;
          const waits = lendWaits.get(key) || [];
          lendWaits.delete(key);
          for (const w of waits) { clearTimer(w.timer); w.resolve(msg); }
        }
        for (const fn of [...accessSubs]) { try { fn(msg); } catch (err) { console.error('drive: access', err); } }
        return;
      }
      // The bar on a phone (row 2.795). Handed to its own listeners, never to the bus: what a press does is looked up
      // among the buttons this screen is showing (screen_bar.js).
      if (role === 'driver' && (msg.type === 'bar' || msg.type === 'bar-gone')) { fanBar(barSubs, msg); return; }
      if (role === 'screen' && msg.type === 'together' && typeof msg.run === 'string') { fanBar(togetherSubs, msg); return; }
      if (role === 'screen' && msg.type === 'bar-ask') { fanBar(barAskSubs, { on: msg.on === true }); return; }
      if (role === 'driver' && msg.type === 'shows') { fanBar(showsSubs, msg); return; }
      if (role === 'screen' && msg.type === 'shows-ask') { fanBar(showsAskSubs, msg); return; }
      if (role === 'screen' && (msg.type === 'bar-press' || msg.type === 'pad')) { fanBar(barInputSubs, msg); return; }
      // A pong for one of OUR numbered pings (row 2.79): the round trip and the server's clock, for play_sync.js.
      if (msg.type === 'pong') {
        const p = Number.isInteger(msg.n) ? pings.get(msg.n) : null;
        if (p) {
          pings.delete(msg.n);
          clearTimer(p.timer);
          p.resolve(Number.isFinite(msg.t) ? { sent: p.sent, t: msg.t, recv: now() } : null);
        }
        return;
      }
      // WATCHING ALONG (row 2.79): what a screen is playing. Only a DRIVER hears it (the server sends it only to
      // following drivers, and a screen ignores one anyway). Handed to its own listeners - never to the bus, never
      // as a verb: it moves a follower's own player, nothing else.
      if (msg.type === 'play' && role === 'driver') {
        for (const fn of [...playSubs]) { try { fn(msg); } catch (err) { console.error('drive: play', err); } }
        return;
      }
      // A screen accepts verbs. A driver ignores them, so two drivers on one room cannot
      // drive each other.
      if (msg.type === 'verb' && role === 'screen' && DRIVE_VERBS.includes(msg.verb)) {
        onVerb?.(msg.verb);
      }
      // (row 2.420) A device's word: only a screen hears it, only a word on that device's fixed list.
      if (msg.type === 'device' && role === 'screen' && (DEVICE_WORDS[msg.device] || []).includes(msg.word)) {
        onDevice?.(msg.device, msg.word);
      }
      // BOTH roles accept signals — a call is a conversation and the answer has to get
      // home. Handed to the caller's callback and never to the bus; see SIGNAL_KINDS.
      if (msg.type === 'signal' && msg.signal && SIGNAL_KINDS.includes(msg.signal.kind)) {
        noteCall(msg.signal);
        fanSignal(msg.signal);
      }
      // THE SERVER'S PICK of which screen answers an offer (drive.py Answerers, row 2.44). It comes
      // FROM THE SERVER, never relayed from a peer, and only a screen hears it. Handed to the same
      // subscribers as a signal of kind 'answerer'; a transport that does not know the kind ignores it.
      if (msg.type === 'answerer' && role === 'screen' && typeof msg.session === 'string') {
        fanSignal({ kind: 'answerer', purpose: msg.purpose, session: msg.session, you: msg.you === true });
      }
      // A GAME OFFERED TO THE CALL (2026-10-06, game_rooms.py): the screen chose Quiz mix's "On this call", and the
      // SERVER built this from its own record - a code, the game, the host's first player's name. Only a DRIVER
      // hears it (the people calling); a screen never does. Handed to its own listeners and never to the bus or to
      // the call transport: it is a code to show beside the video, not a press and not a signal.
      if (msg.type === 'game-invite' && role === 'driver' && typeof msg.code === 'string' && /^[A-Z0-9]{6}$/.test(msg.code)
        && GAME_INVITE_GAMES.includes(msg.game)) {
        const inv = { code: msg.code, game: msg.game, name: String(msg.name || '').slice(0, 40) };
        for (const fn of [...inviteSubs]) { try { fn(inv); } catch (err) { console.error('drive: game invite', err); } }
      }
      // THE OTHER DIRECTION (2026-10-12, game_rooms.py CallAsks): a CALLER asked this screen to open a game on the
      // call. Built by the SERVER (the game from its fixed list, the asker's name as the site knows it); only a
      // SCREEN hears it. Handed to its own listeners - never to the bus, never as a verb - and attachDriveToBus
      // holds it to the person's own input gate first, as it does a press.
      if (msg.type === 'game-ask' && role === 'screen' && GAME_INVITE_GAMES.includes(msg.game)) {
        const ask = { game: msg.game, name: String(msg.name || '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 40) };
        for (const fn of [...askSubs]) { try { fn(ask); } catch (err) { console.error('drive: game ask', err); } }
      }
      // GROUP CALLS (2026-10-09, drive.py CallGroups): built by the SERVER (who is in the call, a signal from one member
      // to this one, a knock). Both roles. Handed to the group's own listeners - never to the bus, never as a verb.
      if (msg.type === 'group' && typeof msg.op === 'string') {
        for (const fn of [...groupSubs]) { try { fn(msg); } catch (err) { console.error('drive: group', err); } }
      }
    };
    sock.onclose = () => {
      sock = null;
      marksCalls = false;
      for (const [, p] of pings) { clearTimer(p.timer); p.resolve(null); }   // no pong is coming on a closed socket
      pings.clear();
      presence = { screens: 0, drivers: 0, followers: 0, watchers: [] };
      onPresence?.({ ...presence, watchers: [] });
      for (const [, waits] of lendWaits) for (const w of waits) { clearTimer(w.timer); w.resolve(null); }
      lendWaits.clear();
      if (role === 'screen') fanBar(barAskSubs, { on: false });   // nobody can hear it now; the server asks again when it is back
      setState('offline');
      retry();
    };
    sock.onerror = () => { /* onclose always follows; nothing useful to add here */ };
  }

  function send(verb) {
    if (role !== 'driver') return false;
    if (!DRIVE_VERBS.includes(verb)) return false;
    if (!sock || state !== 'connected') return false;
    // A press is driving (row 2.83): the server marks an idle socket driving on its first verb; this end agrees.
    try { sock.send(JSON.stringify({ type: 'verb', verb })); driving = true; return true; } catch { return false; }
  }

  function sendRaw(m) {
    if (!sock || state !== 'connected') return false;
    try { sock.send(JSON.stringify(m)); return true; } catch { return false; }
  }
  /** A driver: ask for the screens' own bars, or stop (row 2.795). */
  function watchBar(on) {
    if (role !== 'driver' || follow) return false;
    watchingBar = !!on;
    return sendRaw({ type: 'bar-watch', on: watchingBar });
  }
  /** A driver: press a button ONE screen offered, by the ids it sent. A press is driving, as in `send`. */
  function pressBar(screen, id) {
    if (role !== 'driver' || !sendRaw({ type: 'bar-press', screen, id })) return false;
    driving = true;
    return true;
  }
  /** A driver: the trackpad. op: move | scroll (with x, y) | click | right | down | up. */
  function pad(screen, op, x, y) {
    if (role !== 'driver' || !sendRaw({ type: 'pad', screen, op, ...(op === 'move' || op === 'scroll' ? { x, y } : {}) })) return false;
    driving = true;
    return true;
  }
  /** A screen: what its bar shows now ({ title, items, boards }). */
  const sendBar = (bar) => role === 'screen' && sendRaw({ ...bar, type: 'bar' });
  /** For a note left from a phone (phone_note.js): a driver asks one screen what is on it, and the screen answers in words. */
  const askShows = (screen) => role === 'driver' && sendRaw({ type: 'shows-ask', screen });
  const sendShows = (words) => role === 'screen' && sendRaw({ type: 'shows', words });
  const listen = (subs) => (cb) => { if (typeof cb !== 'function') return () => {}; subs.add(cb); return () => subs.delete(cb); };

  // CONNECTED, NOT PRESSING (row 2.83): tell the server whether this driver is pressing the screen right now. Off ->
  // the screen's "Someone is helping" goes (when nobody else is); on -> it shows. Remembered, so a reconnect opens
  // the socket the same way. A driver only, and never a following socket (that only watches anyway).
  function setDriving(on) {
    if (role !== 'driver' || follow) return false;
    const want = !!on;
    if (want === driving) return true;
    driving = want;
    if (!sock || state !== 'connected') return true;      // the next socket opens with it (`idle` on the address)
    try { sock.send(JSON.stringify({ type: 'driving', on: want })); return true; } catch { return false; }
  }

  // A signal, from either role. Deliberately NOT `send`: a caller that muddled the two
  // would be sending an SDP where a press was meant, and the two have completely different
  // rules about who may originate them.
  function sendSignal(signal) {
    if (!signal || !SIGNAL_KINDS.includes(signal.kind)) return false;
    if (!left) noteCall(signal);
    if (!sock || state !== 'connected') return false;
    try { sock.send(JSON.stringify({ type: 'signal', signal })); return true; } catch { return false; }
  }

  // A SCREEN asks the server to be the one that answers an offer (drive.py Answerers). The reply
  // arrives as an 'answerer' signal. Goes to the server only; it is never relayed to anybody.
  function claim({ purpose, session } = {}) {
    if (role !== 'screen' || typeof purpose !== 'string' || typeof session !== 'string' || !session) return false;
    if (!sock || state !== 'connected') return false;
    try { sock.send(JSON.stringify({ type: 'claim', purpose, session })); return true; } catch { return false; }
  }

  // GROUP CALLS (2026-10-09): one group op to the server (drive.py GROUP_OPS - a signal to one member, leave, knock,
  // admit / deny a knock, cancel). The server checks every one; this only refuses what is plainly not an op.
  function sendGroup(msg = {}) {
    if (!msg || typeof msg.op !== 'string') return false;
    if (!sock || state !== 'connected') return false;
    try { sock.send(JSON.stringify({ ...msg, type: 'group' })); return true; } catch { return false; }
  }

  // WATCHING ALONG (row 2.79): a SCREEN says what it is playing (play_sync.js buildPlay makes the message). The
  // server passes it to this person's following drivers only and keeps nothing. A driver cannot send one.
  function sendPlay(msg = {}) {
    if (role !== 'screen' || !msg || typeof msg !== 'object') return false;
    if (!sock || state !== 'connected') return false;
    try { sock.send(JSON.stringify({ ...msg, type: 'play' })); return true; } catch { return false; }
  }

  // WHO MAY SEE (2026-10-12): a SCREEN answers "may <name> see this screen?" (the `ask` id the server sent).
  function answerSee(ask, yes) {
    if (role !== 'screen' || typeof ask !== 'string' || typeof yes !== 'boolean') return false;
    if (!sock || state !== 'connected') return false;
    try { sock.send(JSON.stringify({ type: 'see-answer', ask, yes })); return true; } catch { return false; }
  }

  // A TEMPORARY PERMISSION DURING A CALL (2026-10-12): a SCREEN lends "see this screen" to the caller of the call it
  // answered (`session`), or takes it back. The server knows who placed the call; the page never names anybody.
  // Resolves the server's `lend-state` ({ on, until?, minutes?, length?, reason? }), or null with no answer in `timeoutMs`.
  // 2026-10-14: `what` is 'see' or 'drive'; `length` is 'call' (until the call ends) or a whole number of minutes (a set time that still ends with the call). No `length`: as before.
  function lend({ what = 'see', session, on = true, minutes = null, length = null, timeoutMs = 5000 } = {}) {
    if (role !== 'screen' || typeof session !== 'string' || !session) return Promise.resolve(null);
    if (!sock || state !== 'connected') return Promise.resolve(null);
    const key = `${session}|${what}`;
    return new Promise((resolve) => {
      const w = { resolve, timer: null };
      w.timer = setTimer(() => {
        const list = (lendWaits.get(key) || []).filter((x) => x !== w);
        if (list.length) lendWaits.set(key, list); else lendWaits.delete(key);
        resolve(null);
      }, timeoutMs);
      lendWaits.set(key, [...(lendWaits.get(key) || []), w]);
      const m = { type: 'lend', what, session, on: !!on };
      if (length === 'call' || (length === 'always' && !on) || (Number.isInteger(length) && length > 0)) m.length = length;
      else if (Number.isInteger(minutes) && minutes > 0) m.minutes = minutes;
      try { sock.send(JSON.stringify(m)); } catch { clearTimer(w.timer); lendWaits.delete(key); resolve(null); }
    });
  }

  // "PLAY THIS GAME TOGETHER", from a call (2026-10-12): a DRIVER asks the person's screens to open `game` on the call.
  // The server rebuilds it, and drops it from a socket that only watches or asked within the last 10 s.
  function askGame(game) {
    if (role !== 'driver' || !GAME_INVITE_GAMES.includes(game)) return false;
    if (!sock || state !== 'connected') return false;
    try { sock.send(JSON.stringify({ type: 'game-ask', game })); return true; } catch { return false; }
  }

  // A numbered ping (row 2.79). Resolves `{ sent, t, recv }` - our clock out, the server's clock, our clock back -
  // or null when there is no socket, the server says no time, or no answer comes within `timeoutMs`.
  function ping({ timeoutMs = 3000 } = {}) {
    if (!sock || state !== 'connected') return Promise.resolve(null);
    pingSeq = (pingSeq + 1) % 2147483647;
    const n = pingSeq;
    return new Promise((resolve) => {
      const timer = setTimer(() => { pings.delete(n); resolve(null); }, timeoutMs);
      pings.set(n, { sent: now(), resolve, timer });
      try { sock.send(JSON.stringify({ type: 'ping', n })); } catch { pings.delete(n); clearTimer(timer); resolve(null); }
    });
  }

  // *** WHICH SCREEN A WI-FI DEVICE DRIVES (Mike, 2026-12-11: "recommended", and a setting for one, some or all). *** A
  // SCREEN tells the server a person just used it (a touch, a key, a switch on it): by default the Dial's and the
  // buttons' presses go to the screen used last (drive.py ScreenTargets.for_device). Nothing else is said: no what, no
  // where. AT MOST ONE EVERY ACTIVE_EVERY_MS, argued: "used last" only has to tell screens apart at a person's pace
  // (walking from one to another takes longer), and a screen being pressed all day sends six small messages a minute,
  // not one per press.
  let lastActive = -Infinity;
  function sendActive() {
    if (role !== 'screen') return false;
    if (!sock || state !== 'connected') return false;
    const t = now();
    if (t - lastActive < ACTIVE_EVERY_MS) return true;
    lastActive = t;
    try { sock.send(JSON.stringify({ type: 'active' })); return true; } catch { return false; }
  }

  open();

  return {
    send,
    sendActive,
    setDriving,
    driving: () => driving,
    sendSignal,
    claim,
    sendGroup,
    sendPlay,
    ping,
    answerSee,
    lend,
    askGame,
    watchBar, pressBar, pad, sendBar, askShows, sendShows,
    sendTogether: (m) => role === 'screen' && sendRaw({ ...m, type: 'together' }), onTogether: listen(togetherSubs),
    onShows: listen(showsSubs), onShowsAsk: listen(showsAskSubs),
    onBar: listen(barSubs), onBarAsk: listen(barAskSubs), onBarInput: listen(barInputSubs),
    /** A caller asking this screen to open a game on the call (`{ game, name }`). Screens only. Returns an unsubscribe. */
    onGameAsk(cb) {
      if (typeof cb !== 'function') return () => {};
      askSubs.add(cb);
      return () => askSubs.delete(cb);
    },
    /** who may see (2026-10-12): this driver's seeing state ({ state: on|asking|refused|off, reason, seconds }). */
    onFollowState(cb) {
      if (typeof cb !== 'function') return () => {};
      followSubs.add(cb);
      return () => followSubs.delete(cb);
    },
    /** who may see (2026-10-12): a screen's questions and lends (`see-ask`, `see-ask-ended`, `lend-state`). */
    onAccess(cb) {
      if (typeof cb !== 'function') return () => {};
      accessSubs.add(cb);
      return () => accessSubs.delete(cb);
    },
    /** watching along: a screen's `play` messages (a following driver only). Returns an unsubscribe. */
    onPlay(cb) {
      if (typeof cb !== 'function') return () => {};
      playSubs.add(cb);
      return () => playSubs.delete(cb);
    },
    /** group calls: the server's group messages (`{ type:'group', op, ... }`). Returns an unsubscribe. */
    onGroup(cb) {
      if (typeof cb !== 'function') return () => {};
      groupSubs.add(cb);
      return () => groupSubs.delete(cb);
    },
    /** Listen for call signals. Returns an unsubscribe, like every other listener here. */
    onSignal(cb) {
      if (typeof cb !== 'function') return () => {};
      signalSubs.add(cb);
      return () => signalSubs.delete(cb);
    },
    /** A game the screen offered to this call (`{ code, game, name }`). Drivers only. Returns an unsubscribe. */
    onGameInvite(cb) {
      if (typeof cb !== 'function') return () => {};
      inviteSubs.add(cb);
      return () => inviteSubs.delete(cb);
    },
    state: () => state,
    presence: () => ({ ...presence }),
    /** Does the server on this socket mark every call offer with whether its sender may call? (call_transport.js) */
    marksCalls: () => marksCalls,
    close() {
      closed = true;
      signalSubs.clear();
      inviteSubs.clear();
      askSubs.clear();
      groupSubs.clear();
      playSubs.clear();
      followSubs.clear();
      barSubs.clear(); barAskSubs.clear(); barInputSubs.clear(); togetherSubs.clear(); showsSubs.clear(); showsAskSubs.clear();
      accessSubs.clear();
      for (const [, waits] of lendWaits) for (const w of waits) { clearTimer(w.timer); w.resolve(null); }
      lendWaits.clear();
      for (const [, p] of pings) { clearTimer(p.timer); p.resolve(null); }
      pings.clear();
      clearTimer(timer);
      offLogin();
      try { sock?.close(); } catch { /* already gone */ }
      sock = null;
      setState('offline');
    },
  };
}

// The receiving end, in one call: verbs arriving on the wire become verbs on this screen's
// bus, which is the whole trick — everything downstream already knows what to do with them.
//
// AND THE GATE NOW SEES THEM. Mike's ruling: *"I would expect the driver's input device to
// act the same as the user's input device. The only restrictions are what's set in the
// person's section."* Before this, a remote verb was published straight onto the bus, which
// is DOWNSTREAM of `input.js` — so `GATES = both | moderator | participant` governed every
// switch in the room and had no opinion at all about somebody driving from another house.
// Two rule-sets, one of them invisible. Now there is one, and it is the person's.
//
// WHERE THE CHECK HAS TO GO, and why it is not simply "reuse input.js". The local path is
// `control -> binding -> gate -> verb -> bus`; a driver sends a VERB, so it arrives HALFWAY
// ALONG, with no control and no binding to judge. The gate rule therefore has to be a
// function of `(gate, role)` rather than a function of a binding — which is exactly what
// pulling `gatePermits` out into sender.js bought.
//
// A REFUSED REMOTE PRESS IS REPORTED THE SAME WAY A REFUSED LOCAL ONE IS. It goes onto
// `ACTIVATION_TOPIC` with `reason: 'role-gated'`, so "why nothing happened" explains a
// clinician being held off by the gate in the same sentence, in the same list, as a switch
// being held off — because from the room they look identical, and a driver whose presses
// silently vanish will conclude the network is broken and start debugging the wrong thing.
//
// `gate` and `role` are FUNCTIONS, not values. The gate can be flipped mid-session (that is
// the whole "take the cursor" gesture), and a value captured at connect time would be the
// gate as it was when somebody plugged in.
export function attachDriveToBus(bus, opts = {}) {
  const {
    // Defaults to "open", so a host that has not wired a gate behaves exactly as before.
    gate = () => 'both',
    // MIKE'S DEFAULT: a grant confers `moderator` unless the person's own settings say
    // otherwise. When the grant grows a role column this is where it arrives; until then a
    // driver is the moderator, which matches both cases Mike named - him driving from home,
    // and family showing her a video.
    role = () => DEFAULT_REMOTE_ROLE,
    driverId = '',
    driverLabel = '',
    ...rest
  } = opts;

  const link = connectDrive({
    ...rest,
    role: 'screen',
    onVerb: (verb) => {
      const asRole = role() || DEFAULT_REMOTE_ROLE;
      const now = gate() || 'both';
      const from = { kind: 'remote', id: driverId, label: driverLabel || driverId, role: asRole };
      if (!gatePermits(now, asRole)) {
        bus.publish(ACTIVATION_TOPIC, {
          at: Date.now(),
          device: 'remote',
          deviceClass: 'remote',
          control: driverLabel || driverId || 'another screen',
          actionId: verbTopic(verb),
          bindingId: null,
          edge: null,
          role: asRole,
          gate: now,
          accepted: false,
          reason: 'role-gated',
          heldMs: null,
          latencyMs: null,
        });
        opts.onRefused?.({ verb, reason: 'role-gated', gate: now, role: asRole });
        return;
      }
      asRemotePress(() => bus.publish(verbTopic(verb), undefined, senderMeta(from)));   // sender.js: what it may not open
      opts.onVerb?.(verb, from);
    },
    // (row 2.420) THE ACCOUNT'S OWN CONTROLLERS (the server lets only the owner's devices send these). NOT put through the
    // remote gate above, ARGUED: FOR gating, a press that came over the network is treated alike; AGAINST, and it wins,
    // these are the person's own Dial and buttons in the room, as local as a keyboard, and a gate set to keep somebody
    // else's REMOTE presses out would silence their own Dial. [Code's call, on Mike's list.]
    onDevice: (device, word) => {
      bus.publish(deviceTopic(device, word), { source: 'device', device }, senderMeta({ kind: 'local', id: device, label: device }));
      opts.onDevice?.(device, word);
    },
  });
  // (2026-12-11) A PERSON USING THIS SCREEN: a touch or a key anywhere on it, or a switch / controller press the screen's
  // own input took (not a remote's, not a Wi-Fi device's word: those are not somebody at this screen). `win: null` = none.
  const win = opts.win !== undefined ? opts.win : (typeof window !== 'undefined' ? window : null);
  // A key or a click a Wi-Fi device made on this screen (unit_host.js, marked `nimrodRemote`) is not somebody here.
  const markUsed = (e) => {
    if (e && e.nimrodRemote) return;
    try { link.sendActive(); } catch { /* the socket is down: the next press says it */ }
  };
  const USED_EVENTS = ['pointerdown', 'keydown'];
  const usedOff = typeof AbortController === 'function' ? new AbortController() : null;
  if (win && typeof win.addEventListener === 'function') {
    for (const e of USED_EVENTS) win.addEventListener(e, markUsed, { capture: true, passive: true, signal: usedOff?.signal });
  }
  let offUsed = null;
  try {
    offUsed = bus.subscribe?.(ACTIVATION_TOPIC, (a) => {
      if (a && a.accepted !== false && a.device !== 'remote' && a.deviceClass !== 'remote') markUsed();
    }) || null;
  } catch { offUsed = null; }
  const rawClose = link.close;
  link.close = () => {
    usedOff?.abort();
    if (win && typeof win.removeEventListener === 'function') {
      for (const e of USED_EVENTS) win.removeEventListener(e, markUsed, true);
    }
    try { offUsed?.(); } catch { /* gone */ }
    return rawClose();
  };
  // "PLAY THIS GAME TOGETHER", asked from a call (2026-10-12): opening a game on this screen is a press on it, so it
  // meets the SAME gate a remote press does - the person's own (gate, role) - and a refused one is reported the same
  // way, in the same list ("why nothing happened"). Only what passes reaches the screen's listeners.
  const rawOnAsk = link.onGameAsk;
  link.onGameAsk = (cb) => {
    if (typeof cb !== 'function') return () => {};
    return rawOnAsk((ask) => {
      const asRole = role() || DEFAULT_REMOTE_ROLE;
      const now = gate() || 'both';
      if (!gatePermits(now, asRole)) {
        bus.publish(ACTIVATION_TOPIC, {
          at: Date.now(), device: 'remote', deviceClass: 'remote',
          control: (ask && ask.name) || driverLabel || driverId || 'another screen',
          actionId: 'play-together', bindingId: null, edge: null,
          role: asRole, gate: now, accepted: false, reason: 'role-gated', heldMs: null, latencyMs: null,
        });
        opts.onRefused?.({ verb: 'play-together', reason: 'role-gated', gate: now, role: asRole });
        return;
      }
      cb(ask);
    });
  };
  // THE BAR ON A PHONE (row 2.795): a press or the trackpad meets the same gate as a verb, and a refused one is said the same
  // way. A refused finger still moving is not listed: thirty lines a second would bury every other reason in that list.
  const rawOnBarInput = link.onBarInput;
  link.onBarInput = (cb) => rawOnBarInput((m) => {
    const asRole = role() || DEFAULT_REMOTE_ROLE;
    const now = gate() || 'both';
    if (gatePermits(now, asRole)) { cb(m); return; }
    if (m.op === 'move' || m.op === 'scroll') return;
    bus.publish(ACTIVATION_TOPIC, {
      at: Date.now(), device: 'remote', deviceClass: 'remote', control: driverLabel || driverId || 'another screen',
      actionId: m.type === 'pad' ? `trackpad ${m.op}` : m.id, bindingId: null, edge: null,
      role: asRole, gate: now, accepted: false, reason: 'role-gated', heldMs: null, latencyMs: null,
    });
    opts.onRefused?.({ verb: m.id || m.op, reason: 'role-gated', gate: now, role: asRole });
  });
  return link;
}
