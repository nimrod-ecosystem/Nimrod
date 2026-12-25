// phone_pads.js — A PHONE AS A CONTROLLER WITH ITS OWN SCREEN: THE TV'S HALF (row 2.785, beta). The phone's half is pad_page.js.
//
// Mike, 2026-12-25: *"Having your phone as a controller with its own screen built in, so it can show your own score and stats and
// what items you have"*; *"it could be how you roll the dice and what items you use"*; *"what your answer to a question is"*.
//
// THE TV RUNS THE GAME AND TELLS EACH PHONE WHICH BUTTONS TO SHOW; THE PHONE SAYS WHICH ONE WAS PRESSED. So a game writes no page
// for phones, and dice, items, answers and secrets are one idea. A phone is sent only its own (the server's rule, game_rooms.py).
//
//   const pads = createPhonePads(ctx, { game, now, offer, onChange });     the game now, and what a player may press (below)
//   pads.place(); ...draw...; pads.tell()                 who is who, then what each may press. Only what changed is sent
//   pads.screenHtml(button)         the screen for joining: the square, the code, who is asking
//
// CHECKED FIRST (register, module catalog, repo). Extended: the game room (game_rooms.py, game_room.js), its lobby's look
// (game_together.js), the square (page_links.js). Not used: createTogether, whose other screen plays the whole game itself, deals
// its own turns and loads about 1 MB; and the drive socket, which would let a phone press everything else on the screen.
//
// NOTHING WAITS FOR A PHONE: every button a phone shows is on the TV too, so one that goes away stops nothing.

import { connectGameRoom, createRoomClient, codeWords, endWords } from './game_room.js';
import { elsewhereQR, themeQrColours, pageAddress } from './page_links.js';
import { ensureTogetherStyle } from './game_together.js';
import { esc } from './esc.js';
import { PAD_PAGE, padPath } from './pad_path.js';

/** At least this long between sends, two messages at most each: the server takes 4 a second (game_rooms.py RATE_PER_S). */
export const SEND_GAP_MS = 500;
/** How often a game inside another is looked at for what a phone may press: quick enough to feel like the TV; nothing is sent unless it changed. */
export const LOOK_MS = 250;

/** A player from somebody else's phone: nothing about them is kept on this account's rows. */
export const isPhonePlayer = (p) => String(p?.id ?? p).startsWith('phone:');
/** Not a person of this account: a name typed on the TV (adaptive_play.js resolvePlayers), or a phone's. */
const typed = (p) => String(p.id).startsWith('name:') || isPhonePlayer(p);
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/**
 * Which player each phone is. PURE.
 *   pads      [{ seat, name, away, mine, guest, login }] in joining order (`mine`: on the TV's own sign-in; `login`: whose, a number)
 *   players   the game's players, or before it starts the TV's own
 *   playing   the players are settled: a phone that is nobody in the game waits for the next one
 *   prev      { seat: { id, login, guest } } from last time, kept while it holds
 *   make(name) a new player for a phone, before the game starts
 *   tag       this room's own mark, for the ids of players from phones: seats count from one in every room, and a game is saved
 *             with its players' ids, so without it the first phone of tomorrow's room would be the first player of today's game
 * Returns { players, who: { seat: { id, login, guest } }, left: [seat] }.
 *
 * *** THE ACCOUNT DECIDES, THE NAME IS A LABEL. *** Anybody can type a name, and two people can share one.
 *   - A phone keeps its player. A player whose phone stopped answering goes back only to a phone on the SAME sign-in.
 *   - A phone on the TV's own sign-in may take a player chosen on the TV by that player's name: it is this household's.
 *   - A phone on somebody else's sign-in may only where the TV was asked and shown that (`claimOf`, and `ok` holds the seat).
 *   - A guest, with no account, may be a name typed on the TV, and nobody with records of their own here (`typed`). A guest whose pass
 *     ran out gets their player back if the TV says yes again.
 *   - A new player from somebody else's phone has an id of its own (`phone:`), so it is nobody the TV ever typed, whatever its name.
 */
export function placePads({ pads = [], players = [], playing = false, prev = {}, ok = new Set(), tag = '', max = 8, make = (name) => ({ id: `name:${name.toLowerCase()}`, name }) } = {}) {
  const list = players.slice(), who = {}, taken = new Set(), left = [];
  const give = (pad, p) => { who[pad.seat] = { id: p.id, login: pad.login, guest: pad.guest === true }; taken.add(p.id); };
  const keep = (pad) => { const p = list.find((x) => x.id === prev[pad.seat]?.id); if (p && !taken.has(p.id)) give(pad, p); };
  const here = pads.filter((p) => !p.away), away = pads.filter((p) => p.away);
  // Whose sign-in a player was last on: an away phone's place is only for that sign-in to come back to.
  const heldBy = (id) => Object.values(prev).filter((w) => w.id === id).at(-1);
  const may = (pad, p) => { const h = heldBy(p.id); return h ? h.login === pad.login || (h.guest && pad.guest && ok.has(pad.seat)) : (pad.mine || ok.has(pad.seat)) && (!pad.guest || typed(p)); };
  for (const pad of here) keep(pad);
  for (const pad of here) if (!who[pad.seat]) { const p = list.find((x) => x.name && same(x.name, pad.name) && !taken.has(x.id) && may(pad, x)); if (p) give(pad, p); }
  for (const pad of away) keep(pad);
  for (const pad of pads) {
    if (who[pad.seat]) continue;
    if (playing || list.length >= max) { left.push(pad.seat); continue; }
    // 36 letters and a letter of its own, so the name stays inside the 40 a name may be (game_rooms.py MAX_NAME) and the letter is not cut off.
    const base = (pad.name || 'Player').slice(0, 36);
    let name = base;
    for (let n = 1; n < 26 && list.some((x) => same(x.name, name)); n++) name = `${base} ${String.fromCharCode(65 + n)}`;
    let p = make(name);
    // *** NO TWO PLAYERS WITH ONE ID ***: a typed player's id is made from the letters of the name, so "Ann" and "Ann 1" would be one.
    if (!pad.mine || list.some((x) => x.id === p.id)) p = { ...p, id: `phone:${tag}${pad.seat}` };
    list.push(p); give(pad, p);
  }
  return { players: list.map((p, index) => ({ ...p, index })), who, left };
}

/** What a phone's buttons are on a screen of the game's own: the ones it draws there. A new stage needs nothing here. */
export const buttonsIn = (el, act) => [...(el?.querySelectorAll('[data-act]') || [])].map((b) => ({ id: b.dataset.act.toLowerCase() + (b.dataset.arg ? `-${b.dataset.arg.toLowerCase().replace(/[^a-z0-9_-]/g, '')}` : ''),
  label: b.getAttribute('aria-label') || b.textContent.trim(), press: () => act(b.dataset.act, b.dataset.arg) }));

/** What a phone may press in a game played inside another: a question's own answers (`engine`, quiz_flow.js), or the game's one or two switches. */
export function challengeOffer(engine, press, can = () => true) {
  const s = engine?.snapshot?.();
  if (s && !s.entryMode) {
    return { key: s.serial, line: s.phase === 'asking' ? [s.askLine, s.candLine].filter(Boolean).join(' ') : '',
      buttons: engine.stops().map((x, i) => ({ id: x.act === 'pick' ? `pick-${i}` : x.act, label: x.label, press: () => engine.press(x.act, x) })) };
  }
  return { line: s?.askLine || '', buttons: [['next', 'Next'], ['select', s ? 'Choose' : 'Press']].filter(([v]) => can(v)).map(([id, label]) => ({ id, label, press: () => press(id) })) };
}

/**
 * hooks: game; onChange() something shown changed;
 *   now() the game now: { players, playing, turn (a player's id, or null when everybody plays at once), stars(id), unit, line, round, rounds, max, make }
 *         `unit`: what `stars` counts, one and many, when it is not stars: ['case won', 'cases won']
 *   offer(id) what player `id` may press now: { line?, key?, buttons } or null; asked again at the press, so a late one is nobody's
 */
export function createPhonePads(ctx, { game, onChange = () => {}, now = null, offer = () => null } = {}) {
  const setT = (fn, ms) => (typeof ctx.roomTimers?.set === 'function' ? ctx.roomTimers.set(fn, ms) : setTimeout(fn, ms));
  const clearT = (id) => (typeof ctx.roomTimers?.clear === 'function' ? ctx.roomTimers.clear(id) : clearTimeout(id));
  let link = null, room = null, note = '', dead = false;
  let want = null, sentState = '', sentShows = '', offers = new Map(), serial = 0, timer = null, look = null;
  let who = {}, left = [], joined = null, ok = new Set(), allowed = new Set(), tag = '';
  const can = () => ctx.gameRooms !== false && (typeof ctx.gameLink === 'function' || (typeof WebSocket !== 'undefined' && typeof fetch !== 'undefined'));
  const isOpen = () => room?.phase() === 'in';
  const busy = () => !!room && ['opening', 'in'].includes(room.phase());
  const changed = () => { if (!dead) { try { onChange(); } catch (err) { console.error('phone pads: change', err); } } };

  function drop() {
    if (timer != null) clearT(timer);
    timer = null; want = null; sentState = ''; sentShows = ''; offers = new Map(); who = {}; left = []; joined = null; ok = new Set(); allowed = new Set();
    if (look != null) clearT(look);
    look = null;
    const r = room, l = link; room = null; link = null;
    queueMicrotask(() => { try { r?.destroy(); } catch { /* gone */ } try { l?.close(); } catch { /* gone */ } });
  }
  function open() {
    if (busy() || dead || !can()) return false;
    note = ''; tag = `${Math.random().toString(36).slice(2, 10)}-`;
    ensureTogetherStyle(ctx.mount?.ownerDocument || null);
    link = typeof ctx.gameLink === 'function' ? ctx.gameLink() : connectGameRoom({ user: ctx.user || null, base: ctx.gameBase || '' });
    room = createRoomClient({
      link, setTimer: setT, clearTimer: clearT,
      // Off the air: whatever was sent may be lost, so all of it goes again.
      onChange: () => { if (room && !room.connected()) { sentState = ''; sentShows = ''; } changed(); },
      onPress: (m) => {
        const o = offers.get(m.seat), b = o && o.serial === m.serial ? o.buttons.find((x) => x.id === m.id) : null;
        if (!b) return;
        try { b.press(); } catch (err) { console.error('phone pads: press', err); }
        changed();
      },
      onEnd: (why) => { note = why === 'stopped' ? '' : endWords(why); drop(); changed(); },
    });
    room.open({ game, seats: [], pads: true, admit: 'ask' });
    return true;
  }

  function send() {
    if (dead || !isOpen() || !want) return;
    if (timer != null) return;                          // the next one is on its way, with whatever is newest then
    let any = false;
    const st = JSON.stringify(want.state);
    if (st !== sentState && room.update(want.state)) { sentState = st; any = true; }
    const shows = [...offers].map(([seat, o]) => ({ seat, serial: o.serial, line: o.line, buttons: o.buttons.map(({ id, label }) => ({ id, label })) }));
    const sh = JSON.stringify(shows);
    if (sh !== sentShows && room.show(shows)) { sentShows = sh; any = true; }
    if (any) timer = setT(() => { timer = null; send(); }, SEND_GAP_MS);
  }
  function publish(state, next) {
    const fresh = new Map();
    for (const [seat, o] of next) {
      const line = String(o.line || ''), buttons = (o.buttons || []).slice(0, 12), sig = JSON.stringify([line, buttons.map((b) => [b.id, b.label]), o.key ?? null]);
      const was = offers.get(seat);
      fresh.set(seat, { line, buttons, sig, serial: was?.sig === sig ? was.serial : (serial += 1) });
    }
    offers = fresh;
    want = { state };
    send();
  }
  /** Who each phone is now. Before a game starts, `players()` has the ones who joined with a phone too. */
  function place() {
    const list = pads();
    // Nobody here for a moment (the only phone reloaded): while a game is on, whose player was whose is kept for them to come back to.
    if (!list.length) { if (!now().playing) who = {}; left = []; joined = null; return; }
    // Somebody the TV let in after being shown which player they asked for (`claimOf`): their seat may be that player.
    for (const p of list) if (p.asked && allowed.delete(p.asked)) ok.add(p.seat);
    const n = now(), at = placePads({ pads: list, players: n.players, playing: n.playing, prev: who, ok, tag, max: n.max, make: n.make });
    // A player whose phone left for good is still that sign-in's to come back to, while the game lasts.
    const gone = n.playing ? Object.fromEntries(Object.entries(who).filter(([seat, w]) => !list.some((p) => p.seat === seat) && !Object.values(at.who).some((x) => x.id === w.id))) : {};
    who = { ...gone, ...at.who }; left = at.left; joined = n.playing ? null : at.players;
  }
  const seatOf = (id) => pads().find((p) => who[p.seat]?.id === id)?.seat || null;
  /** Say it to the phones (after `place()`): the line, the stars, and to each phone what its player may press. Call it after drawing; only what changed is sent. */
  function tell() {
    if (!isOpen()) return;
    const n = now(), next = new Map(), totals = {};
    for (const p of pads()) {
      const id = who[p.seat]?.id;
      if (!id) { next.set(p.seat, { line: n.playing ? 'This game has already started. You can play in the next one.' : `All ${n.max} places are taken.`, buttons: [] }); continue; }
      if (n.playing) totals[p.seat] = n.stars(id);
      const o = offer(id);
      // *** CHECKED HERE, AT THE PRESS: the seat is still this player's, and this player may still press it. ***
      if (o) next.set(p.seat, { ...o, buttons: o.buttons.map((b) => ({ ...b, press: () => { if (who[p.seat]?.id === id && offer(id)?.buttons.some((x) => x.id === b.id)) b.press(); } })) });
    }
    publish({ phase: !n.playing ? 'lobby' : n.over ? 'done' : 'playing', round: Math.min(999, n.round || 0), rounds: n.rounds || 0, category: null, turn: n.turn ? seatOf(n.turn) : null, totals, line: n.line, ...(n.unit ? { unit: n.unit } : {}) }, next);
    // A game inside another says nothing here when it moves on, so it is looked at while a phone is playing it.
    if (n.inner && seatOf(n.turn) && look == null) look = setT(() => { look = null; tell(); }, LOOK_MS);
  }

  const pads = () => (isOpen() ? room.seats().map((s) => ({ seat: s.id, name: s.name, away: s.away, mine: s.mine === true, guest: s.guest === true, asked: s.asked || '', login: s.login, from: s.from || '' })) : []);
  /** The player somebody asking would be: one chosen on the TV or left by their own sign-in, or null for a new one. */
  function claimOf(w) {
    const n = now(), p = n.players.find((x) => x.name && same(x.name, w.names[0]) && (!w.guest || typed(x))), held = p && Object.values(who).filter((x) => x.id === p.id).at(-1);
    return p && (held === undefined || ((held.login === w.login || (held.guest && w.guest)) && !pads().some((d) => who[d.seat]?.id === p.id && !d.away))) ? p : null;
  }
  /** Who is asking, on whose sign-in, and for which player: what the TV needs to know before it says yes. */
  const waiting = () => (isOpen() ? room.waiting().map((w) => {
    const name = w.names.join(' and ') || 'Somebody', p = claimOf(w);
    return { id: w.id, words: `${w.guest ? 'A guest with no account is asking' : w.from ? `${w.from} is asking` : 'Somebody connected to you is asking'} to play as "${name}". ${p ? `${p.name} is already a player here, and this phone would be theirs.` : now().playing ? 'They would wait for the next game.' : 'That is a new player.'}` };
  }) : []);
  function admit(id, yes) {
    const w = room?.waiting().find((x) => x.id === id);
    if (w && yes && claimOf(w)) allowed.add(id);
    room?.admitOne(id, yes);
  }
  /** How to join: the square, the code and the address. '' when it is not open. */
  function lobbyHtml() {
    if (!busy()) return note ? `<p data-pads-note role="status">${esc(note)}</p>` : '';
    if (!isOpen()) return '<p data-pads-note role="status">Opening the game for phones…</p>';
    const code = room.code(), path = padPath(code);
    let qr = '';
    try { qr = elsewhereQR(path, { colours: themeQrColours(ctx.mount || null) }); } catch { qr = ''; }
    return `<div class="qm-lobby" data-pads-lobby>${qr ? `<div class="qm-qr" data-pads-qr>${qr}</div>` : ''}<div><p>Scan the square with a phone, or open ${esc(pageAddress(PAD_PAGE))} and type</p>`
      + `<p class="qm-code" data-pads-code="${esc(code)}" aria-label="${esc([...code].join(' '))}">${esc(codeWords(code))}</p></div></div>`;
  }
  const row = (buttons) => `<div style="display:flex;flex-wrap:wrap;gap:.6rem;justify-content:center;margin:.6rem 0">${buttons.join('')}</div>`;
  /** The screen "Play with phones" opens. `button(act, label, { arg, main })` is the game's own, so its switch walks these too. *** A label is
   *  HTML, so a name in one is escaped here: a guest types it, and this page is signed in. *** */
  const screenHtml = (button) => `${lobbyHtml()}${waiting().map((w) => `<div data-pads-ask><p style="font-size:1.4em">${esc(w.words)}</p>${row([button('letin', 'Let them in', { arg: w.id }), button('notnow', 'Not now', { arg: w.id })])}</div>`).join('')}`
    + `<p data-pads-in style="font-size:1.4em">${pads().length ? `Joined: ${esc(pads().map((p) => `${nameOf(p)}${p.guest ? ' (guest)' : p.from ? ` (${p.from})` : ''}${p.away ? ', stopped answering' : ''}`).join(', '))}.` : 'Nobody has joined yet.'}</p>`
    + row([button('phonesdone', 'Done', { main: true }), isOpen() && room.guests() !== null ? button('phoneguests', room.guests() ? 'Stop guests asking' : 'Let guests ask') : '',
      busy() ? button('phonesoff', 'Stop using phones') : button('phones', 'Try again')])
    + row(pads().map((p) => button('phoneout', `Take out ${esc(nameOf(p))}`, { arg: p.seat })));
  const nameOf = (p) => (joined || now().players).find((x) => x.id === who[p.seat]?.id)?.name || p.name;
  return {
    can, open, isOpen, busy, tell, place, pads, waiting, admit, screenHtml,
    /** Whether phones with no account may ask to join. */
    guests: () => { if (room && room.guests() !== null) room.setGuests(!room.guests()); },
    /** Take a phone out of the game. A guest's pass goes with it. */
    out: (seat) => { room?.remove(String(seat).split('.')[0]); },
    /** The players with everybody who joined by phone, before the start; null when there are none. */
    players: () => joined, who: () => ({ ...who }), left: () => left.slice(), has: (id) => !!seatOf(id),
    close: () => { if (room) room.leave('stopped'); },
    destroy() { dead = true; if (room) { try { room.leave('stopped'); } catch { /* gone */ } } if (room || link) drop(); },
  };
}
