// first_board.js: THE TALKING BOARD, DRAWN BEFORE THE REST OF THE DASHBOARD (row 2.836, beta).
//
// From this device's note (first_board_note.js), kiosk.html draws the real board module where it was, and it speaks. It asks
// the server nothing first. When the dashboard is up, its own board takes over in the same place, with the words in the
// message bar, the raised "I have something to say", a board picked meanwhile, and the record of what was said.
//
// IT IS THE BOARD MODULE ITSELF, not a picture of one, so high contrast, the light, and every setting are what they were.
// THE PERSON'S OWN SWITCHES WORK ON IT: their keys, mouse buttons, and controllers, with their own hold times and lockouts
// (input_runtime.js, from the same note). While it is up it takes the page's presses, so the dashboard being built under it does
// not act on them too.
//
// A CARD THAT ASKS SOMEBODY TO COME is sent from here, because waiting makes help come later (`askNow`): once the site itself has said
// that the note's login is signed in, with the dashboard's person and the people who may be asked read fresh. Where that cannot be done,
// it is tried again every few seconds, or the dashboard's board sends it, as soon as that is there. However often it is pressed here, one ask is sent, and one that may have
// arrived is not sent again by itself. A press not sent within a second is answered: nobody has been asked yet, and the page has to stay
// open for it (a page that is closed can tell nobody). That is said once, not once for each press. If the board goes with
// nothing to hand it to, it says that nobody was asked: silence could be taken for somebody on their way (come_ask.js).
//
// What it does without until the dashboard is up: calls (a word goes into a live call, and there is none yet), spoken commands, and the Yes / No buttons that reach a screen through the site (buttons_host.js): those come over
// the dashboard's own connection.

import { mountModule } from './module.js';
import { createBus } from './bus.js';
import { memoryState, noEvents } from './memory_state.js';
import { createOutputBus } from './output.js';
import { createSpeechChannel, createScreenChannel } from './output_channels.js';
import { speak } from './voice.js';
import { pageIsOver, whoseHere, whoIsHere, pageHeaders, sawLogin, httpError, WHOSE_MS, ME_MS } from './auth.js';
import { boardComeAsk, comeRanOut, COME_KEEP_TRYING_MS } from './come_ask.js';
import { WANTS_TO_SAY_TOPIC } from './wants_to_say.js';
import { mountInputRuntime, INPUTS_KEY } from './input_runtime.js';
import { SCAN_DEFAULTS } from './input_scan.js';
import { pageKey, readNote, forgetNote, handOver } from './first_board_note.js';
import './modules/board.js';

// The change to the dashboard's board waits for a quiet moment (`finish`), and this is the longest it waits: as long as the speech
// channel lets one message run (output_channels.js maxMs), so a word is not cut off, and a finger the touch screen lost track of
// does not keep the early board up for good. Until then the early board still works; the rest of the dashboard waits for its switches.
// SOMEBODY WHO KEEPS PRESSING LEAVES NO QUIET MOMENT. Then the word being said is finished, and the words waiting behind it are
// said by the dashboard's board, in order. Two voices at once would cut each other off: a device has one (voice.js speak).
const WAIT_MS = 30000;
// After that, how long a press that is still down is waited for, so its word is not lost. Two seconds: longer than most presses.
// FOR longer: somebody who holds each press for a long time. AGAINST: a finger the screen lost track of holds the words back. A guess.
const HELD_MS = 2000;
// How long the site may take to say who is here before that counts as no answer. The live site answers a small question in about
// 0.14 s (2026-12-30), so three seconds is a site in trouble, and still sooner than the 5 to 8 a dashboard took. A guess.
const ANSWER_MS = 3000;
// How long an ask may take before it counts as not answered: as long as the site has to say who is here (auth.js ME_MS).
const ASK_ANSWER_MS = ME_MS;
// An ask is two questions of the site at once, and then the letter. The letter left 0.3 s after the press, over HTTP/2 with 40 and with
// 150 ms there and back (2026-12-30); 3.5 to 4 s when the ask's files (40 of them) waited behind the dashboard's. They are 4 small ones now, and come with the board.
// After a second without an answer, the press is answered.
const ASK_SOON_MS = 1000;
// THE SITE IS AWAY FOR A MOMENT, just as the card is pressed: how long until it is asked again. Two seconds: the ask goes within a few
// seconds of the site being back. AGAINST sooner: a site that is starting again, asked by every screen at once.
const AGAIN_MS = 2000;
// WHAT WAS DONE ON THIS BOARD WHEN THE PAGE HAS TO LOAD AGAIN (`quiet`): the words in the message bar, the light, the board picked, and the
// record go to the early board of the next load, in this tab only. A minute: a load that took longer is not the same sitting any more.
const CARRY = 'nimrod:firstBoard:carry', CARRY_MS = 60000;
const LOOK_MS = 50;                    // how often it looks for that moment

/**
 * WHOSE BOARD MAY BE DRAWN, AND WHEN (2026-12-30). `me`: a promise of auth.js whoIsHere, already on its way.
 *   A PAIRED SCREEN holding the key the note was made with: at once. The key says whose screen it is, whoever signs in on it, and
 *     somebody whose voice this is should not wait for a site that is slow or starting again.
 *   ANY OTHER BROWSER: when the site has said who is signed in, and it is the note's login. Two people may share it, and nothing on
 *     it can say which of them opened the page. The question is one short answer, asked before the board's files, so it costs little.
 *   NO ANSWER THERE (the site is starting again): drawn if nothing on this browser says the login has changed since the note was made
 *     (auth.js whoseHere). Nothing new is given away: with the site up, that browser would show the same person's board.
 */
export async function openFirstBoardFor({ me, whose = whoseHere, answerMs = ANSWER_MS, search = location.search, storage = null, ...rest }) {
  const key = pageKey(search), note = readNote(key, storage);
  if (!note) return null;
  // A visitor's own board has no login: it is theirs while nobody is signed in.
  const same = () => (note.user ? !!note.whose && note.whose === whose() : !whose());
  let said = '';                                // the mark the site gave with its answer
  if (!(whose().startsWith('key:') && same())) {
    const who = await Promise.race([Promise.resolve(me).catch(() => null), new Promise((res) => setTimeout(res, answerMs, null))]);
    if (who?.me?.user || who?.status === 401) {
      if ((who.me?.user || '') !== (note.user || '')) { forgetNote(key, storage); return null; }
      said = who.whose || '';
    } else if (!same()) return null;            // the note stays, for its own person
  }
  return openFirstBoard({ search, storage, me, whose, said, ...rest });
}

/**
 * Draw it, or return null when this device has no note for this page.
 *   who(user, sure)   who is here ('' for nobody signed in): somebody else's board goes at once. `sure`: the site said so just now
 *   quiet()     resolves at a quiet moment, for a page that has to load again: what was done here is kept for that load
 *   finish(ready)  the dashboard is up: once `ready` (its switches are in force) and at a quiet moment, hand over and go
 *   drop()      go, handing nothing over (another page is taking this one's place)
 */
export function openFirstBoard({ search = location.search, storage = null, tab = null, into = document.body, channels = null,
  makeGamepads = null, waitMs = WAIT_MS, askMs = ASK_ANSWER_MS, keepMs = COME_KEEP_TRYING_MS, say = speak, whose = whoseHere, said = '', me = null } = {}) {
  const key = pageKey(search);
  const note = readNote(key, storage);
  if (!note) return null;

  // SOMEBODY ELSE HAS SIGNED IN, OR THIS PERSON OUT, on any page of this browser. The browser's own mark says so at once; the site
  // only with its next answer to this page (pageIsOver), and words went on being said until then.
  // A key's mark is made on this device and is not the site's, so those two are not compared.
  const at = whose();
  const other = () => whose() !== at || !!(at && said && !at.startsWith('key:') && at !== said) || pageIsOver(note.user || null);
  if (other()) return null;
  const host = document.createElement('div');
  host.dataset.firstBoard = '';
  if (note.surface) host.dataset.panelSurface = note.surface;
  const { x, y, w, h } = note.rect;
  // Over the dashboard while that is being built under it (kiosk.html's "Starting" line and the panels set no z-index near this).
  host.style.cssText = `position:fixed;z-index:9000;left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`;
  const box = document.createElement('div');
  box.className = 'k-mod mod-host';
  box.style.cssText = 'position:absolute;inset:0';
  const line = document.createElement('div');
  // About a "come here" press: over the board's own top row, off the cards. A press on it takes it away and presses nothing under it.
  // It goes by itself after as long as the screen shows any note (output_channels.js holdMs notify): that row has buttons.
  const notYet = document.createElement('div');
  notYet.dataset.notYet = '';
  notYet.setAttribute('role', 'status');
  notYet.addEventListener('click', () => notYet.remove());
  let notYetGoes = null;
  notYet.style.cssText = 'position:absolute;z-index:1;left:0;right:0;top:0;padding:.6em .8em;font-size:1.1rem;line-height:1.35;background:var(--surface,#fff);color:var(--text,#111);border-bottom:2px solid var(--border,#888)';
  host.append(box, line);
  into.append(host);

  const bus = createBus();
  const level = Number.isFinite(note.level) ? note.level : 1;
  const row = { ...note.row, scan: !!note.scan };
  const state = memoryState(row);
  const events = [], asks = new Map();         // asks: person id -> { who, sent, tried, at, text, id, saying }, so more presses ask once
  let sure = false;                            // the site has said that the note's login is the one signed in
  let asking = 0;                              // asks on their way from here
  let full = false;                            // the dashboard is up, so its board can ask
  let board = null, wants = false, inst = null, runtime = null, gone = false, output = null;
  let waiting = null;                          // the words left for the dashboard's board, once this one has stopped starting new ones
  const offWants = bus.subscribe(WANTS_TO_SAY_TOPIC, (p) => { wants = !!(p && p.on); });

  const toAsk = (a) => ({ ...a.who, at: a.pressed });
  const unasked = () => [...asks.values()].filter((a) => !a.sent);
  /** Show and say how an ask stands. `notYet`: nobody has been asked, which is not worth saying once somebody has. */
  function tellAsk(a, text, isNotYet = false) {
    a.text = text; a.notYet = isNotYet;
    notYet.textContent = text; host.append(notYet);
    clearTimeout(notYetGoes); notYetGoes = setTimeout(() => notYet.remove(), 6000);
    if (a.saying) return;                      // it is being said, or waits its turn: once is enough
    a.saying = true;
    a.id = output.say(text, { source: 'come-ask', ...(isNotYet ? { data: { notYet: true } } : {}), onReport: () => { a.saying = false; } });
  }
  const nameOf = (who) => who.name || 'That person';
  const tellNotYet = (a) => tellAsk(a, `${nameOf(a.who)} has not been asked yet. I will ask as soon as I can, so please keep this page open.`, true);
  /** How an ask went. */
  function askWent(a, text, asked) {
    if (a.saying) output.cancel(a.id);
    tellAsk(a, text);
    if (!asked) asks.delete(a.who.id);         // nobody was asked, or nobody can tell, so the next press tries again
  }
  /** A question of the site, as the note's login: fresh, never this device's copy, since it decides who is asked. */
  async function siteSays(path, more = {}) {
    const user = note.user || null, { headers, ...rest } = more;
    const res = await fetch(path, { ...rest, headers: { ...pageHeaders(user), ...headers } });
    if (sawLogin(user, res) || !res.ok) throw httpError(res, `${path.split('?')[0]} -> ${res.status}`);
    return res.json();
  }
  const saidNo = (err) => err?.status >= 400 && err.status < 500;         // an answer, and the same one next time
  /** `read(signal)` until it is answered, asked again every AGAIN_MS, for `askMs` at most. Two at a time: a browser has few connections. */
  function untilAnswered(read) {
    const stop = new AbortController();
    let open = 0, tick, over;
    return new Promise((yes, no) => {
      const once = () => {
        if (open > 1) return;
        open += 1;
        read(stop.signal).then(yes, (err) => { if (saidNo(err)) no(err); }).finally(() => { open -= 1; });
      };
      tick = setInterval(once, AGAIN_MS);
      over = setTimeout(() => no(new Error('first board: no answer yet')), askMs);
      once();
    }).finally(() => { clearInterval(tick); clearTimeout(over); stop.abort(); });
  }
  /** The site has said who is signed in. */
  function known(user) {
    if (!user || user !== note.user) return;
    sure = true;
    for (const a of unasked()) askNow(a);
  }
  // THE PAGE'S OWN QUESTION WENT UNANSWERED (the site was away for a moment), and the page may go on with its copies and never ask again.
  // So while an ask waits for it, this board asks.
  let looking = false, meOver = false;
  /** Pressed too long ago to go out as if it were new (come_ask.js says how long, and why). */
  function ranOut(a) {
    if (a.sent || Date.now() - a.pressed < keepMs) return false;
    askWent(a, comeRanOut(a.who.name), false);
    return true;
  }
  async function lookWho() {
    if (looking || !meOver) return;
    looking = true;
    while (!sure && !gone && !other() && unasked().filter((a) => !ranOut(a)).length) {
      const w = await whoIsHere(new URLSearchParams(search).get('user')).catch(() => null);
      if (w?.me?.user) known(w.me.user);
      if (w?.me?.user || w?.status === 401) break;
      await new Promise((res) => setTimeout(res, AGAIN_MS));
    }
    looking = false;
  }
  /**
   * Send one ask from here (come_ask.js, as the dashboard's board does). The letter names the note's login, so the site refuses it if
   * somebody else has signed in. ONCE: while nothing was sent, it is tried again until it can be, here or by the dashboard's board. When
   * it was sent and no answer came, it may have arrived, so it is not sent again unless the card is pressed again, and that is said.
   */
  async function askNow(a) {
    if (a.sent || a.tried || asks.get(a.who.id) !== a || gone || other() || !note.person || !note.profile) return;
    if (!sure) { lookWho(); return; }
    if (ranOut(a)) return;
    a.sent = a.tried = true;
    asking += 1;
    let posted = false, refused = false, late = false, r = null, again = true;
    const soon = setTimeout(() => { if (!posted && !a.text && !gone && !other()) tellNotYet(a); }, ASK_SOON_MS);
    try {
      const [{ profiles }, { people }] = await untilAnswered((signal) => Promise.all([siteSays('/api/profiles', { signal }),
        siteSays(`/api/people?viewer=${encodeURIComponent(note.person)}`, { signal })]));
      if ((profiles || []).find((p) => p.id === note.profile)?.person_id !== note.person || !people?.length) again = false;     // the dashboard is somebody else's now
      else {
        const press = boardComeAsk({ signedIn: true, personId: () => note.person, personName: () => people.find((p) => p.id === note.person)?.name || '',
          profiles: { list: async () => profiles }, people: async () => people,
          makePersonEvents: (pid, stream) => ({ append: async (kind, data) => {
            if (late || gone || other()) throw new Error('first board: too late to ask from here');
            posted = true; a.at = Date.now();
            try {
              return await siteSays(`/api/people/${pid}/events/${stream}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, data }) });
            } catch (err) { refused = saidNo(err); throw err; }
          } }) });
        r = await Promise.race([press(a.who, { say() {} }), new Promise((res) => setTimeout(res, askMs, null))]);
      }
    } catch (err) { console.error('first board: asking from here', err); if (saidNo(err)) again = false; }
    late = true;
    clearTimeout(soon);
    asking -= 1;
    if (other()) return;
    let text = r?.said || '';
    if (posted && !refused && !r?.reached.length) text = `I could not tell whether that reached ${a.who.name || 'them'}. Press the card again to ask again.`;
    if (gone && !posted) text = '';
    if (text) { if (gone) say(text); else askWent(a, text, !!r?.reached.length); return; }
    a.sent = false;
    if (gone) { say('That page is not open now, so nobody was asked to come.'); return; }
    sendAsks();
    if (a.sent) return;
    if (!a.text) tellNotYet(a);
    if (again) { a.tried = false; setTimeout(() => askNow(a), AGAIN_MS); }
  }
  /** Send what is not sent yet, through the dashboard's own board. This one stays up and says how it went. */
  function sendAsks() {
    const list = unasked();
    if (!full || !list.length || gone || other()) return;
    for (const a of list) a.sent = true;
    const back = (who, text, asked) => {
      if (other()) return true;                // somebody else's browser now: nothing of this is said
      const a = asks.get(who.id);
      if (gone || !a) return false;
      askWent(a, text, asked);
      return true;
    };
    if (!handOver(note.id, { asks: list.map(toAsk), back })) for (const a of list) a.sent = false;
  }

  function go() {
    if (gone) return;
    gone = true;
    clearInterval(watch);
    for (const t of ['pointerdown', 'pointerup', 'pointercancel']) window.removeEventListener(t, onFinger, true);
    try { runtime?.destroy(); offWants?.(); inst?.destroy(); } catch (err) { console.error('first board: going', err); }
    host.remove();
    if (unasked().length) say('That page is not open now, so nobody was asked to come.');
  }
  /** It is somebody else's browser now: nothing waiting is said, and the word being said stops. */
  function hush() { waiting = null; output?.silence(); go(); }
  const watch = setInterval(() => { if (other()) hush(); }, WHOSE_MS);
  // A QUIET MOMENT: nothing held, nothing being said, and the last press long enough ago that a shaky second one, or a scan's
  // pause after a choice, is over. All of that is this board's to finish.
  const fingers = new Set();
  let lastPress = -Infinity, talking = 0;
  const onFinger = (e) => {
    if (e.type === 'pointerdown') { if (host.contains(e.target)) fingers.add(e.pointerId); } else fingers.delete(e.pointerId);
    lastPress = performance.now();
  };
  const times = [...(note.inputs?.bindings || []), ...(note.inputs?.devices || [])].flatMap((b) => [Number(b.lockoutMs) || 0, Number(b.debounceMs) || 0]);
  const restMs = Math.max(Number(note.row.pauseMs) || SCAN_DEFAULTS.pauseMs, ...times);
  const held = () => fingers.size > 0 || (runtime?.input.heldControls().length || 0) > 0;
  const quiet = () => !held() && !talking && !asking && performance.now() - lastPress >= restMs;
  /** `ch`, counting the words it is in the middle of. */
  const counted = (ch) => ({ ...ch, present(item, { done }) {
    if (other()) { Promise.resolve().then(hush); done(); return null; }
    // "Not asked yet" is not handed over: the dashboard's board asks, and says how that went.
    if (waiting) { if (!item.data?.notYet) waiting.push({ text: item.text, source: item.source, ...(item.data ? { data: item.data } : {}) }); done(); return null; }
    let on = true;
    const over = () => { if (on) { on = false; talking -= 1; } };
    talking += 1;
    const stop = ch.present(item, { done: () => { over(); done(); } });
    return typeof stop === 'function' ? () => { over(); stop(); } : stop;
  } });

  try {
    const ch = channels || { speech: createSpeechChannel({ audio: { channelLevel: () => level } }), screen: createScreenChannel({ mount: line }) };
    output = createOutputBus({ bus, channels: { ...ch, speech: counted(ch.speech) } });
    // The panel's own id, so a switch set to one panel's one card finds it. Its bus is its own: the dashboard hears none of this.
    inst = mountModule('board', { mount: box, bus, state, output, instanceId: note.id, user: note.user || null,
      events: { ...noEvents(), append: async (kind, data) => { events.push({ kind, data }); return {}; } },
      askLater: (who) => {
        if (!who?.id) return;
        const a = asks.get(who.id);
        if (a) { a.pressed = Date.now(); if (a.text) tellAsk(a, a.text, a.notYet); return; }
        const first = { who, sent: false, tried: false, pressed: Date.now(), at: 0, text: '', id: null, saying: false };
        asks.set(who.id, first);
        sendAsks();
        askNow(first);
        if (!first.sent) tellNotYet(first);
      },
      keepFirst: (b) => { board = b; return () => {}; } });
    inst.init();
    const saved = note.inputs ? { [INPUTS_KEY]: note.inputs } : {};
    runtime = mountInputRuntime({ bus, modules: () => [{ id: note.id, type: 'board' }], moduleNow: () => 'board', stepping: () => !!note.steps,
      ignore: (e) => !e.target.closest?.('.mod-host'),            // as on the dashboard (kiosk.js isKioskChrome)
      onActivation: () => { lastPress = performance.now(); },
      state: { get: () => saved, load: async () => saved, destroy() {} }, ...(makeGamepads ? { makeGamepads } : {}) });
    runtime.input.takePage();
    runtime.load().catch((err) => console.error('first board: switches', err));
  } catch (err) {
    console.error('first board', err);
    go(); forgetNote(key, storage);           // a note the board cannot draw would fail the same way every time
    return null;
  }
  for (const t of ['pointerdown', 'pointerup', 'pointercancel']) window.addEventListener(t, onFinger, true);

  const doneHere = () => {
    const picked = state.get().boardId;
    return { words: board.words(), lit: board.lit(), wants, events, ...(picked !== note.row.boardId ? { boardId: picked } : {}) };
  };
  const tabStore = () => tab || sessionStorage;
  function carry() {
    try { tabStore().setItem(CARRY, JSON.stringify({ at: Date.now(), key, user: note.user || '', id: note.id, got: doneHere() })); }
    catch (err) { console.error('first board: keeping the words', err); }
  }
  try {
    const was = JSON.parse(tabStore().getItem(CARRY) || 'null');
    tabStore().removeItem(CARRY);
    if (was && was.key === key && was.user === (note.user || '') && was.id === note.id && Date.now() - was.at < CARRY_MS) board?.take(was.got);
  } catch (err) { console.error('first board: the words from before', err); }

  /** No board here to say the words that were waiting, so this voice does. */
  function sayHere() {
    const left = waiting || [];
    waiting = null;
    for (const { text, ...how } of left) output.say(text, how);
  }

  // The site's own answer, whenever it comes. None: this board asks, once somebody is waiting for it.
  Promise.resolve(me).then((w) => known(w?.me?.user), () => {}).finally(() => { meOver = true; if (unasked().length) setTimeout(lookWho, AGAIN_MS); });

  return {
    el: host,
    who(user, isSure = false) { if ((user || '') !== (note.user || '')) { hush(); forgetNote(key, storage); return false; } if (isSure) known(user); return true; },
    async quiet() {
      const look = () => new Promise((res) => setTimeout(res, LOOK_MS));
      for (const a of unasked()) askNow(a);                        // the site has just answered: it can go now
      while (!gone && !quiet()) await look();
      if (gone || other()) return;
      if (!unasked().length) { carry(); return; }
      for (const a of unasked()) askWent(a, `This page has to load again, and ${nameOf(a.who)} has not been asked. Please press the card again after that.`, false);
      while (!gone && !quiet()) await look();
      if (!gone && !other()) carry();
    },
    async finish(ready = null) {
      full = true;
      sendAsks();
      const until = performance.now() + waitMs;
      let isReady = !ready;
      Promise.resolve(ready).catch(() => {}).then(() => { isReady = true; });
      const look = () => new Promise((res) => setTimeout(res, LOOK_MS));
      while (!gone && !other() && !(isReady && quiet()) && performance.now() < until) await look();
      if (!gone && !other() && !quiet()) {
        waiting = [];                          // `counted` puts each next word here instead of starting it
        while (!gone && !other() && (talking || asking || (held() && performance.now() < until + HELD_MS))) await look();
      }
      if (gone) { sayHere(); return; }
      if (other()) { hush(); return; }              // nothing goes to their board
      // From here to the end nothing waits, so each press is one board's or the other's.
      const got = { ...doneHere(), asks: unasked().map(toAsk), asked: [...asks.values()].filter((a) => a.at).map((a) => ({ id: a.who.id, at: a.at })), say: waiting || [] };
      asks.clear();
      go();                                    // first, so two boards never answer one press
      if (handOver(note.id, got)) return;
      sayHere();
      if (got.asks.length) say('The board is not on this page now, so nobody was asked to come.');
    },
    drop: go,
  };
}
