// phone_bar.js — A SCREEN'S OWN BAR AND A TRACKPAD, ON A PHONE (phone_bar.html?person=ID; row 2.795, beta). The screen's half is
// screen_bar.js; what may cross between them is server/bar_relay.py's.
//
// Mike, 2026-12-28: "have your phone be a transport bar", and "part of the phone be a trackpad", set up as a laptop's is.
// The screen says which buttons there are and this page draws them; a press goes back by the button's id, to that one screen.
// It opens the same drive link the Remote page does, so whoever may press that screen's buttons there may here, and no one else.
//
// THE TRACKPAD: one finger moves the cursor, a tap clicks, a tap with two fingers is a right click, two fingers scroll (the page
// follows the fingers, as on a phone), and the two buttons under it are the left and the right. The left one held down while a
// finger moves is a drag. The numbers, argued:
//   SEND_MS 33     thirty moves a second: as smooth as the eye asks of a cursor across a room, and half of what the server lets by.
//   TAP_MS 250, TAP_PX 10   a tap is short and nearly still; a thumb rolls a few pixels as it lands, and a slow press is a rest.
//   the speed      1 at a crawl, up to 3 for a flick: a small target needs a slow cursor and the far corner a fast one, as a
//                  mouse's own acceleration has it. How fast it is overall is the screen's setting (cursor_drive.js padSpeed).
//   SHOWS_MS 2000  how long the TV has to say what is on it, for a note (phone_note.js): longer is a TV on an older version.
//   DRIVE_HOLD_MS  how long the screen goes on saying somebody is helping after the last press: the Remote page's minute.

import { authHeaders, isAuthError, httpError } from './auth.js';
import { connectDrive } from './drive.js';
import { esc } from './esc.js';
import { newWords } from './browser_translate.js';

export const SEND_MS = 33;
export const TAP_MS = 250;
export const TAP_PX = 10;
export const DRIVE_HOLD_MS = 60 * 1000;
export const SHOWS_MS = 2000;
export const speedFor = (pxPerMs) => Math.min(3, 1 + Math.max(0, pxPerMs - 0.2) * 1.5);
const KEEP = 'nimrod.phoneBar';
const HEADS = { game: 'This game', picked: 'The panel you picked', panels: 'Panels', play: 'Play', arrange: 'Arrange', sound: 'Sound', screen: 'Screen' };
const MOVES = [['up', '▴ Up'], ['select', 'Select'], ['back', 'Go back'], ['left', '◂ Left'], ['down', '▾ Down'], ['right', 'Right ▸'], ['focus-prev', '◂ Panel'], ['focus-next', 'Panel ▸'], ['menu', 'Menu']];
const VIEWS = [['both', 'Both'], ['bar', 'Buttons'], ['pad', 'Trackpad']];

/** Fingers on `el` become trackpad words: send(op, x, y). */
export function attachPad(el, send, { now = () => performance.now(), later = (fn, ms) => setTimeout(fn, ms), cancel = (h) => clearTimeout(h) } = {}) {
  const on = new Map();                  // the fingers down: id -> { x, y }
  let most = 0, began = 0, far = 0, last = 0, timer = null, dx = 0, dy = 0, op = 'move';
  const round = (v) => Math.round(v * 100) / 100;
  const flush = () => { timer = null; if (dx || dy) send(op, round(dx), round(dy)); dx = 0; dy = 0; };
  const add = (kind, x, y) => {
    if (kind !== op) { if (timer != null) { cancel(timer); flush(); } op = kind; }
    dx += x; dy += y;
    if (timer == null) timer = later(flush, SEND_MS);
  };
  const down = (e) => {
    e.preventDefault();
    try { el.setPointerCapture?.(e.pointerId); } catch { /* a made-up pointer in a test */ }
    if (!on.size) { most = 0; far = 0; began = now(); last = began; }
    on.set(e.pointerId, { x: e.clientX, y: e.clientY });
    most = Math.max(most, on.size);
  };
  const move = (e) => {
    const p = on.get(e.pointerId);
    if (!p) return;
    const x = e.clientX - p.x, y = e.clientY - p.y, t = now();
    p.x = e.clientX; p.y = e.clientY;
    far += Math.hypot(x, y);
    if (far <= TAP_PX && t - began < TAP_MS) { last = t; return; }       // still perhaps a tap: the cursor stays where it is aimed
    if (on.size >= 2) add('scroll', -x / on.size, -y / on.size);         // each finger says its own move, so share it out
    else if (most < 2) {                                                 // one finger left over from a scroll moves nothing
      const k = speedFor(Math.hypot(x, y) / Math.max(1, t - last));
      add('move', x * k, y * k);
    }
    last = t;
  };
  const up = (e) => {
    if (!on.delete(e.pointerId) || on.size) return;
    if (timer != null) { cancel(timer); flush(); }
    if (e.type === 'pointerup' && far <= TAP_PX && now() - began < TAP_MS) send(most >= 2 ? 'right' : 'click');
  };
  const wired = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['contextmenu', (e) => e.preventDefault()]];
  for (const [t, fn] of wired) el.addEventListener(t, fn);
  return () => { if (timer != null) cancel(timer); for (const [t, fn] of wired) el.removeEventListener(t, fn); };
}

export async function mountPhoneBar(root, {
  fetchImpl = (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null),
  search = (typeof location !== 'undefined' ? location.search : ''),
  win = (typeof window !== 'undefined' ? window : null),
  user = null, base = '', connect = connectDrive,
  store = (() => { try { return win?.localStorage || null; } catch { return null; } })(),
  later = (fn, ms) => setTimeout(fn, ms), cancel = (h) => clearTimeout(h),
  noteOpts = {},                         // for a test: its own recogniser
} = {}) {
  if (!root) throw new Error('mountPhoneBar: a root element is required');
  let kept = {};
  try { kept = JSON.parse(store?.getItem(KEEP) || '{}') || {}; } catch { kept = {}; }
  const keep = (o) => { kept = { ...kept, ...o }; try { store?.setItem(KEEP, JSON.stringify(kept)); } catch { /* asked again next time */ } };
  const say = (html) => { root.innerHTML = `<main class="pb"><h1>Phone remote</h1>${html}</main>`; };
  let link = null, state = 'offline', presence = { screens: 0 }, bars = new Map(), at = '', hold = null, wake = null, gone = false;
  let people = [], person = '', offPad = null, drawn = '', holding = false;
  let note = null, waiting = [], upNow = '';      // the note recorded here, for the site's owner (phone_note.js)

  say('<p>Loading…</p>');
  try {
    const get = async (path) => { const r = await fetchImpl(`${base}${path}`, { headers: authHeaders(user), credentials: 'same-origin' }); if (!r.ok) throw httpError(r, `${path} -> ${r.status}`); return (await r.json()).people || []; };
    const [mine, lent] = await Promise.all([get('/api/people'), get('/api/drive/shared').catch((err) => { if (isAuthError(err)) throw err; return []; })]);
    people = [...mine.map((p) => ({ id: p.id, name: p.name })), ...lent.filter((p) => p.drive).map((p) => ({ id: p.person_id, name: p.name }))];
  } catch (err) {
    if (isAuthError(err)) say(`<p>Sign in to use this phone with your screens.</p><p><a class="n-btn is-page is-go" href="/auth/login?next=${encodeURIComponent(`/phone_bar.html${search || ''}`)}">Sign in</a></p>`);
    else say('<p>Could not reach the site. Check the connection and reload.</p>');
    return { destroy() {} };
  }
  if (!people.length) { say('<p>There is nobody on this account yet. Set up a dashboard first.</p>'); return { destroy() {} }; }

  root.innerHTML = `<main class="pb"><h1>Phone remote</h1>
    <div class="pb-pick"><label data-l="person">Whose screen<select data-person></select></label>
      <label data-l="screen" hidden>Which screen<select data-screen></select></label>
      <label data-l="board" hidden>Dashboard<select data-board></select></label></div>
    <p class="pb-line" role="status" aria-live="polite" data-line></p>
    <div class="pb-bar" data-bar></div>
    <div class="pb-pad" data-pad><div class="pb-touch" data-touch aria-label="Trackpad"><span>Move with one finger. Tap to click.<br>Two fingers scroll, and a two-finger tap is a right click.</span></div>
      <div class="pb-clicks"><button type="button" class="n-btn is-page" data-left>Left click</button><button type="button" class="n-btn is-page" data-right>Right click</button></div></div>
    <div data-note hidden></div>
    <div class="pb-views" role="group" aria-label="What to show">${VIEWS.map(([v, w]) => `<button type="button" class="n-btn is-page" data-view="${v}">${w}</button>`).join('')}</div></main>`;
  const $ = (s) => root.querySelector(s);
  const options = (sel, rows, on) => {
    const html = rows.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('');
    if (sel.dataset.was !== html) { sel.dataset.was = html; sel.innerHTML = html; }
    if (sel.value !== on) sel.value = on;
  };

  function line() {
    if (state !== 'connected') return 'Connecting…';
    if (!presence.screens) return 'No screen of theirs is open. Open a dashboard on the TV, and it will show up here.';
    return bars.size ? '' : 'Waiting for the screen. If this stays, reload the page on the TV.';
  }
  function draw() {
    if (gone) return;
    const said = line();
    if (newWords($('[data-line]'), said)) $('[data-line]').textContent = said;
    $('[data-l="person"]').hidden = people.length < 2;
    options($('[data-person]'), people, person);
    if (!bars.has(at)) at = ([...bars].find(([, b]) => b.name && b.name === kept.screen) || [...bars][0] || [''])[0];
    const bar = bars.get(at);
    $('[data-l="screen"]').hidden = bars.size < 2;
    options($('[data-screen]'), [...bars].map(([id, b], i) => ({ id, name: [b.name || `Screen ${i + 1}`, b.title].filter(Boolean).join(': ') })), at);
    $('[data-l="board"]').hidden = !bar?.boards.length;
    options($('[data-board]'), bar?.boards || [], bar?.boards.find((b) => b.on)?.id || '');
    const up = bar ? onTv(bar) : '';
    if (up && up !== upNow) { upNow = up; note?.changed(); }
    const view = VIEWS.some(([v]) => v === kept.view) ? kept.view : 'both';
    for (const b of root.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === view));
    $('[data-bar]').hidden = view === 'pad';
    $('[data-pad]').hidden = view === 'bar' || !bar;
    const groups = new Map();
    for (const it of bar?.items || []) groups.set(it.group, [...(groups.get(it.group) || []), it]);
    const key = (id, label, it = {}) => `<button type="button" class="n-btn is-page" data-press="${esc(id)}"${it.on ? ' aria-pressed="true"' : ''}${it.off || it.near ? ' disabled' : ''}${it.near ? ' title="Only on the screen itself"' : ''}>${esc(label)}</button>`;
    // Said in words, as a phone has nothing to hover with: a gray button alone does not say why.
    const why = (its) => { const only = its.filter((it) => it.near).map((it) => `“${it.label}”`); return only.length ? `<p data-near>${esc(only.join(', '))} can only be pressed on the screen itself, not from a phone.</p>` : ''; };
    const section = (head, keys, more = '') => `<section><h2>${esc(head)}</h2><div class="pb-keys">${keys.join('')}</div>${more}</section>`;
    const html = !bar ? '' : [...groups].map(([g, its]) => section(HEADS[g] || 'More', its.map((it) => key(it.id, it.label, it)), why(its))).join('')
      + section('Move and choose', MOVES.map(([v, w]) => key(`verb:${v}`, w)));
    if (html !== drawn) {
      // The same button keeps the keyboard's place when its words change.
      const had = root.contains(win?.document?.activeElement) ? win.document.activeElement.dataset.press : null;
      drawn = html; $('[data-bar]').innerHTML = html;
      if (had) [...root.querySelectorAll('[data-press]')].find((b) => b.dataset.press === had)?.focus?.({ preventScroll: true });
    }
  }
  /** Something was pressed: the screen says somebody is helping, until a while after the last one. */
  function used() { cancel(hold); hold = later(() => { try { link?.setDriving(false); } catch { /* gone */ } }, DRIVE_HOLD_MS); }
  const press = (id) => { if (at && link?.pressBar(at, id)) { used(); note?.changed(); } };
  const pad = (op, x, y) => { if (at && link?.pad(at, op, x, y)) { used(); if (op !== 'move' && op !== 'scroll') note?.changed(); } };
  /** Which dashboard is up, and which panels are lit, by the names the bar gives them. */
  const onTv = (bar) => [bar.title && `Dashboard “${bar.title}”`, bar.items.filter((it) => it.group === 'panels' && it.on).map((it) => `“${it.label}”`).join(', ')].filter(Boolean).join(', panel ');
  /** For a note: that, and what a comment made on the TV itself would carry. A TV that does not answer leaves the first. */
  async function askTv() {
    const here = at;
    const more = here && link?.askShows?.(here) ? await new Promise((done) => {
      const w = { screen: here, done: (v) => { waiting = waiting.filter((x) => x !== w); cancel(t); done(v); } }, t = later(() => w.done(''), SHOWS_MS);
      waiting.push(w);
    }) : '';
    return [bars.has(here) ? onTv(bars.get(here)) : '', more].filter(Boolean).join('. ');
  }
  const letGo = () => { if (holding) { holding = false; pad('up'); } };

  function open(id) {
    letGo(); cancel(hold);
    const was = link; link = null;
    try { was?.close(); } catch { /* gone */ }
    person = id; bars = new Map(); at = ''; presence = { screens: 0 }; state = 'connecting';
    const mine = connect({ personId: id, role: 'driver', user, base, idle: true,
      onState: (s) => { if (link && link !== mine) return; state = s; if (s !== 'connected') { bars = new Map(); holding = false; } draw(); },
      onPresence: (p) => { if (link && link !== mine) return; presence = p; draw(); } });
    link = mine;
    mine.onBar((m) => {
      if (m.type === 'bar-gone') bars.delete(m.screen); else bars.set(m.screen, m);
      draw();
    });
    mine.onShows?.((m) => { for (const w of waiting.filter((x) => x.screen === m.screen)) w.done(m.words); });
    mine.watchBar(true);
    draw();
  }

  /** The phone stays lit while this page is open, where the browser can do that. */
  async function awake() {
    try { const w = await win?.navigator?.wakeLock?.request?.('screen'); if (gone) w?.release?.(); else wake = w || null; } catch { /* not here */ }
  }
  root.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button') : null;
    if (!b || gone) return;
    if (b.dataset.press) press(b.dataset.press);
    else if (b.dataset.view) { keep({ view: b.dataset.view }); draw(); }
    else if (b.hasAttribute('data-right')) pad('right');
    else if (b.hasAttribute('data-left') && e.detail === 0) pad('click');      // Enter or Space on it: no pointer went down
  });
  root.addEventListener('change', (e) => {
    if (gone) return;
    if (e.target.matches('[data-person]')) { keep({ person: e.target.value }); open(e.target.value); }
    if (e.target.matches('[data-screen]')) { letGo(); at = e.target.value; keep({ screen: bars.get(at)?.name || '' }); draw(); }
    if (e.target.matches('[data-board]')) press(`board:${e.target.value}`);
  });
  const left = $('[data-left]');
  left.addEventListener('pointerdown', (e) => { if (e.button === 0) { try { left.setPointerCapture?.(e.pointerId); } catch { /* made up */ } holding = true; pad('down'); } });
  left.addEventListener('pointerup', letGo);
  left.addEventListener('pointercancel', letGo);
  left.addEventListener('contextmenu', (e) => e.preventDefault());
  offPad = attachPad($('[data-touch]'), pad, { later, cancel });
  const onSeen = () => { if (win?.document?.visibilityState === 'visible') awake(); else letGo(); };
  win?.document?.addEventListener?.('visibilitychange', onSeen);
  const destroy = () => {
    if (gone) return;
    letGo(); gone = true; cancel(hold); offPad?.(); note?.destroy();
    win?.document?.removeEventListener?.('visibilitychange', onSeen);
    try { wake?.release?.(); } catch { /* gone */ }
    try { link?.close(); } catch { /* gone */ }
  };
  win?.addEventListener?.('pagehide', destroy);
  win?.addEventListener?.('pageshow', (e) => { if (e.persisted) win.location.reload(); });       // back from the browser's cache

  const asked = new URLSearchParams(search || '').get('person');
  open((people.find((p) => p.id === asked) || people.find((p) => p.id === kept.person) || people[0]).id);
  awake();
  // The note needs the team room, so only the site's owner loads it. The remote does not wait for it.
  const noted = (async () => {
    const r = await fetchImpl(`${base}/api/me`, { headers: authHeaders(user), credentials: 'same-origin' });
    if (!r.ok || (await r.json()).site_owner !== true) return;
    const m = await import('./phone_note.js');
    if (gone) return;
    note = m.mountPhoneNote($('[data-note]'), { ask: askTv, user, fetchImpl, later, cancel, ...noteOpts });
    $('[data-note]').hidden = false;
  })().catch((err) => console.error('phone bar: the note', err));
  return { noted, press, pad, at: () => at, bars: () => bars, draw, destroy };
}
