// pad_page.js — THE PAGE A PHONE OPENS TO BE A CONTROLLER (pad.html?room=CODE; row 2.785, beta). The TV's half is phone_pads.js.
//
// The TV says what this phone shows: a line, your stars, and the buttons you may press now. A press goes back by the button's id.
// No game code is loaded here, so it opens fast on a phone. Signed in, it joins as you. Signed out, you are a guest (Mike, 2026-12-25:
// yes, guests may use a phone as a controller without an account): one game, after somebody at the TV says yes, and nothing else.
// A guest's pass is kept in this tab (sessionStorage), so a reload comes back to the same player; it opens nothing once the game ends.
// CHECKED FIRST: play_page.js mounts a whole game and plays its own turns; phone_mic.html is a microphone. This is neither.

import { authHeaders, isAuthError, httpError } from './auth.js';
import { connectGameRoom, createRoomClient, normalizeCode, codeWords, endWords } from './game_room.js';
import { esc } from './esc.js';
import { padPath } from './pad_path.js';

export const NAME_MAX = 40;          // = game_rooms.py MAX_NAME
const PASS = 'nimrod.pad.pass';
const signIn = (code) => `/auth/login?next=${encodeURIComponent(code ? padPath(code) : '/pad.html')}`;
const NO_GAME = 'There is no game with that code. Check it against the TV.';

export async function mountPadPage(root, {
  fetchImpl = (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null),
  search = (typeof location !== 'undefined' ? location.search : ''),
  win = (typeof window !== 'undefined' ? window : null),
  user = null, base = '', gameLink = null, timers = null, store = (() => { try { return win?.sessionStorage || null; } catch { return null; } })(),
} = {}) {
  if (!root) throw new Error('mountPadPage: a root element is required');
  let code = normalizeCode(new URLSearchParams(search || '').get('room') || '');
  let name = '', link = null, room = null, shows = [], wake = null, drawn = '', gone = false, guest = false, kept = '';
  const lastPass = (c) => { try { const p = JSON.parse(store?.getItem(PASS) || 'null'); return p?.code === c ? p : null; } catch { return null; } };
  // Signed in, only the name is kept: a house may share one sign-in, and each phone is its own player.
  const keepPass = (key) => { if (!key || key === kept) return; kept = key; try { store?.setItem(PASS, JSON.stringify(guest ? { code, key, name } : { code, name })); } catch { /* the TV is asked again */ } };
  const draw = (html) => { if (html !== drawn) { drawn = html; root.innerHTML = `<main class="pad">${html}</main>`; } };

  function form(problem = '') {
    draw(`<h1>Your phone is the controller</h1><form data-pad-form>
      <label>The code on the TV <input data-code autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="9" required value="${esc(code ? codeWords(code) : '')}"></label>
      <label>Your name <input data-name autocomplete="given-name" maxlength="${NAME_MAX}" required value="${esc(name)}"></label>
      <button class="n-btn is-page is-go" type="submit">Join</button></form>${problem ? `<p role="alert">${esc(problem)}</p>` : ''}`
      + (guest ? `<p>You will join as a guest. Your name is all the game gets.</p><p><a href="${signIn(code)}">Have an account? Sign in</a></p>` : ''));
    (root.querySelector(!code ? '[data-code]' : name ? '[type="submit"]' : '[data-name]'))?.focus?.();
  }
  function join() {
    link = gameLink ? gameLink() : connectGameRoom({ user, base, guest });
    room = createRoomClient({ link, ...(timers ? { setTimer: timers.set, clearTimer: timers.clear } : {}),
      onChange: () => show(),
      onShow: (s) => { shows = s; show(); },
      onEnd: (why) => { stop(); form(why === 'left' ? '' : why === 'no-room' ? NO_GAME : endWords(why)); } });
    room.join(code, [name], guest ? lastPass(code)?.key || '' : '');
    awake();
  }
  function stop() {
    const r = room, l = link; room = null; link = null; shows = [];
    try { wake?.release?.(); } catch { /* gone */ } wake = null;
    queueMicrotask(() => { try { r?.destroy(); } catch { /* gone */ } try { l?.close(); } catch { /* gone */ } });
  }
  /** A phone that locks drops out of the game. Where the browser can hold the screen on, it does while the game is open. */
  async function awake() {
    try { const w = await win?.navigator?.wakeLock?.request?.('screen'); if (room && !gone) wake = w || null; else w?.release?.(); } catch { /* not here */ }
  }
  function show() {
    if (gone || !room) return;
    const ph = room.phase();
    if (ph !== 'in') {
      draw(`<h1>${esc(codeWords(code))}</h1><p role="status">${ph === 'asking' ? 'Asked to join. Somebody at the TV needs to let you in.' : 'Joining…'}</p><button type="button" class="n-btn is-page" data-leave>Stop</button>`);
      return;
    }
    keepPass(room.key());
    const seat = room.seats().find((s) => s.device === room.you()), st = room.state(), mine = shows.find((s) => s.seat === seat?.id);
    const stars = st.totals?.[seat?.id];
    const line = !room.connected() ? 'Lost touch with the site. Trying again…' : room.hostAway() ? 'The TV stopped answering. Waiting for it…' : mine?.line || st.line || 'You are in.';
    const live = room.connected() && !room.hostAway();
    draw(`<header><b>${esc(seat?.name || name)}</b>${Number.isInteger(stars) ? `<span data-stars>${stars} ${esc((Array.isArray(st.unit) ? st.unit : ['star', 'stars'])[stars === 1 ? 0 : 1])}</span>` : ''}</header>`
      + `<p class="pad-line" role="status" aria-live="polite">${esc(line)}</p>`
      + `<div class="pad-buttons" data-serial="${mine?.serial ?? ''}">${live ? (mine?.buttons || []).map((b) => `<button type="button" class="n-btn is-page is-go" data-press="${esc(b.id)}">${esc(b.label)}</button>`).join('') : ''}</div>`
      + '<button type="button" class="n-btn is-page" data-leave>Leave the game</button>');
  }

  root.addEventListener('submit', (e) => {
    if (gone) return;
    e.preventDefault();
    name = (root.querySelector('[data-name]')?.value || '').trim().slice(0, NAME_MAX);
    const typed = root.querySelector('[data-code]')?.value || '', c = normalizeCode(typed);
    if (!c || !name) { code = c; form(!c ? 'That is not a game code. A code is six letters and numbers, like KX4 9PM.' : 'Type a name, so the TV can say whose turn it is.'); return; }
    code = c;
    try { win?.history?.replaceState?.(null, '', padPath(c)); } catch { /* fine */ }
    join();
  });
  root.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button') : null;
    if (!b || !room || gone) return;
    if (b.hasAttribute('data-leave')) { room.leave('left'); return; }
    const mine = shows.find((s) => s.seat === room.seats().find((x) => x.device === room.you())?.id);
    if (mine && b.dataset.press) room.press({ seat: mine.seat, serial: mine.serial, id: b.dataset.press });
  });
  const onSeen = () => { if (win?.document?.visibilityState === 'visible' && room) awake(); };   // the browser lets go of it when the page is hidden
  win?.document?.addEventListener?.('visibilitychange', onSeen);
  const end = () => { gone = true; try { room?.leave('left'); } catch { /* gone */ } stop(); };
  win?.addEventListener?.('pagehide', end);
  win?.addEventListener?.('pageshow', (e) => { if (e.persisted) win.location.reload(); });         // back from the browser's cache: join again

  draw('<p>Loading…</p>');
  try {
    const res = await fetchImpl(`${base}/api/people`, { headers: authHeaders(user), credentials: 'same-origin' });
    if (!res.ok) throw httpError(res, `/api/people -> ${res.status}`);
    if (gone) throw new Error('closed');
    const people = (await res.json()).people || [], me = people.find((p) => p.kind === 'you') || people[0];
    name = lastPass(code)?.name || (me?.name && me.name.toLowerCase() !== 'me' ? me.name.slice(0, NAME_MAX) : '');
    form();
  } catch (err) {
    if (gone) return { room: () => null, shows: () => [], destroy: end };
    if (isAuthError(err)) {
      let open = true;
      try { const r = await fetchImpl(`${base}/api/game/guest`); open = !r.ok || (await r.json()).open !== false; } catch { /* asked again when joining */ }
      if (gone) return { room: () => null, shows: () => [], destroy: end };
      if (!open) { draw(`<h1>Your phone is the controller</h1><p>Sign in to join the game on the TV.</p><p><a class="n-btn is-page is-go" href="${signIn(code)}">Sign in</a></p>`); return { room: () => null, shows: () => [], destroy: end }; }
      guest = true; name = lastPass(code)?.name || ''; form();
    } else draw('<h1>Your phone is the controller</h1><p>Could not reach the site. Check the connection and reload.</p>');
  }
  return { room: () => room, shows: () => shows, destroy: end };
}
