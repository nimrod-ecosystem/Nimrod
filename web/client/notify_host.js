// notify_host.js -- WHAT IS WAITING FOR THIS SCREEN'S PERSON, SHOWN (notifications step 1, note HI 3). notify.js holds
// the rules; this draws them.
//
// For the person the screen is for: every "come here when you have a minute" in their mailbox that they have not
// pressed OK on and that is not too old (notify.js `waiting`) is a NOTICE in the screen's notice column (live_notices.js),
// "Robin: come here when you have a minute", with OK. It is SAID once on this screen when it first shows, so somebody not
// looking hears it (the screen's output bus, `say`: Hush and the speakers' own rules apply).
// NOT A GATE: nothing waits on OK. Nobody pressing it, the notice goes by itself when it is too old (notify.js KEEP_MIN),
// and the screen behind keeps doing what it was doing the whole time. Never a modal.
// OK on one of the person's screens clears it from all of them (the seen row is theirs, read by each).
// ANSWERS (step 2): a notice whose kind has answers ("On my way", "In a few minutes", "Not right now") shows them as
// buttons beside OK. A press sends that answer back to the SENDER's own mailbox, so every screen of theirs shows "Robin:
// On my way" (a reply, with OK only), and clears the question here as OK does. A send that fails leaves the question up,
// so the press can be made again. Nobody answering is the same as before: it goes when it is too old.
// HELD WHILE THEIR DO NOT DISTURB IS ON (the proposal: everything but emergency and calls holds): not shown, not said;
// still in the mailbox, so it shows the moment Do not disturb ends, if it is not too old by then. EXCEPT a kind that comes
// through (step 5: emergency by default, Mike's ruling; each kind a setting of the person's, notify.js `comesThrough`):
// that shows, and is said, while it is on. An urgent kind goes to the top of the column and is said through `alert`.

// WHILE IT WAS ON (step 4): letters that came while Do not disturb held them and went too old before it ended are listed
// once, in ONE notice, when it ends ("While Do not disturb was on: Sam, 2:10 PM: come here when you have a minute"), with
// OK (notify.js `missedWhile` argues it). OK marks them seen, so it goes from every screen of theirs; nobody pressing
// it, it stays until the next time Do not disturb ends or the screen is reloaded: there is nothing in it that goes stale
// by waiting, and it covers nothing. Known limit: a screen opened after Do not disturb ended does not show it (when it
// began is no longer on the row); the screens that saw it end do.
//
// HOW IT SHOWS (HK 2 b, 2026-12-01; notify.js `showOf`): with `popup` on (the screen's own host), the person's choice
// decides - a pop-up over the dashboard (the default) or the corner. The pop-up is a floating box made here, outside the
// saved layout, holding the same notices drawn the same way; it shows while one is in it and is gone when none is. It is
// NOT A MODAL: no backdrop, no focus taken, only its own box covers the screen, and every notice in it goes by itself when
// it is too old. An urgent kind goes to the corner whatever the choice. A choice changed elsewhere moves what is up.
// FROM ANOTHER LOGIN (row 2.831, web/server/come_asks.py; Mike: not out loud, "maybe it could give a little ding", and "I don't
// want to hijack his game"): shown in the corner whatever "how it shows" says, so it never covers or swaps the panel somebody
// is playing in; and told through `quiet`, the person's own "Worth knowing" row (a sound, unless they chose otherwise), not
// spoken. One from their parent or guardian also shows during Do not disturb, without the sound.
import { NOTIFY_STREAM, NOTIFY_SEEN_KEY, waiting, seenRow, noticeWords, spokenWords, heldBy, replyLetter,
  missedWhile, missedLines, missedSpoken, heldNow, comesThrough, SEEN_ANSWER, DONE_ANSWER, remindersOf, reminderRow, reminderDone, reminderWords, isUrgent, isQuiet, showHere, urgentRepeatSecOf } from './notify.js';
import { noticeStack, ensureNoticeStyles } from './live_notices.js';
import { askEdge } from './ask_light.js';
import { symbolSvg } from './aac_symbols.js';
import { KIND_GLYPH, messengerSvg } from './notify_art.js';

// How long the EDGE OF THE SCREEN stays lit for one question. A minute: long enough to be seen from across a room by somebody who looks up
// now and then, and not the half hour a question can wait, over a game somebody has chosen to go on with. The light round its answers stays.
const EDGE_MS = 60 * 1000;
// How long "Sent to Robin: On my way" stays: time to read six words twice, for somebody already looking at it.
const SENT_MS = 4000;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * host              the screen's root element (the notice column goes in it)
 * selfId()          the screen's person id ('' when none: nothing is shown)
 * selfName()        their name, signed on an answer ("Robin: On my way")
 * makePersonEvents  (pid, stream) -> an events handle ({ load, get, subscribe, startPolling, destroy }) or null
 * makePersonState   (pid, key) -> a state handle or null
 * say(text)         optional: speak on this screen
 * alert(text)       optional: say an URGENT kind through the screen's urgent route (else `say`)
 * quiet(text)       optional: tell of one from another login, the "Worth knowing" way (nothing: it is only shown)
 * chime()           optional (note KE 3 b): one soft chime. While an urgent notice is up and unanswered, it is played
 *                   every `urgentRepeatSec` of the person's (notify.js; 30 s, or never with 0). None given: no repeat.
 * dndPhase()        optional: this person's Do not disturb phase ('off' | 'warning' | 'paused' | 'on')
 * dndSince()        optional: while it is on, when it began (ms); NaN when not known (then: when this screen saw it on)
 * now, setInterval, clearInterval: seams for the suites. timeAt(ms): how a time reads in the summary.
 */
export function createNotifyHost({ host, selfId = () => '', selfName = () => '', makePersonEvents, makePersonState, say = null, alert = null, quiet = null, chime = null, dndPhase = () => 'off',
  dndSince = () => NaN, timeAt = undefined,
  // (2026-12-01) where the notices go: the screen's notice column by default; the Notifications MODULE (modules/notifications.js)
  // gives its own panel's list, so the same drawing and the same rules show in a panel.
  stack = null,
  // (HK 2 b) true: follow the person's "how it shows" (notify.js `showOf`), the pop-up by default. The screen's own host
  // passes it; a panel's (`stack`) never does.
  popup = false,
  // (HK 2 c) the person chose "in a space": `space()` says whether this dashboard has one picked; while it has, the
  // ordinary notices are not drawn here (the Notifications module swapped into that space draws them) and `onSpace(n)`
  // is told how many wait for it after every paint, so the screen swaps the space in and out. Still SAID here, once.
  // No space picked: the pop-up.
  space = () => false, onSpace = null,
  // (2026-12-14, notify.js `showHere`) true while a panel on this dashboard was picked by hand with "Set notifications":
  // a person who never chose how theirs show gets that panel rather than the pop-up.
  spacePicked = () => false,
  // (2026-12-02) told after every paint, so the switch lap's notices stop (notify_stop.js) follows what is up.
  onPainted = null,
  // (2026-12-02, row 2.388, Design 89.2; notify_art.js) the screen's look: `{ theme, still }` - the painted theme's
  // messenger flies in on the pop-up, and `still` (the screen's movement turned right down) stops every movement here.
  look = () => null,
  // (note IB 2) told once per new item; return true to mark it seen (acted on). See paint().
  onNew = null,
  // (2026-12-17, status_light.js) told true when an urgent notice comes up unanswered, false when none is left; only on a change.
  onUrgent = null,
  // (2026-12-27, light_cues.js) told once for each notice as it is first shown here ({ urgent }): never one Do not disturb holds.
  onShown = null,
  // (Mike, 2027-01-01, ask_light.js) the light round a question somebody asks here: 'move' | 'still' | 'off'. `saidElsewhere(n)`: an
  // answer that is shown and said by what asked for it, so it only waits here as a notice.
  askGlow = () => 'off', saidElsewhere = () => false,
  now = () => Date.now(), setInterval: setI = (f, ms) => setInterval(f, ms), clearInterval: clearI = (t) => clearInterval(t) } = {}) {
  if (!host) throw new Error('createNotifyHost: a host element is required');
  const doc = host.ownerDocument;
  let pop = null;                  // { el, list } the pop-up, made on first use
  function popList() {
    if (!pop) {
      ensureNoticeStyles(doc);
      const el = doc.createElement('div');
      el.className = 'notify-pop';
      el.hidden = true;
      // A region with a name, not a dialog: nothing behind it is made inert, and it takes no focus.
      el.setAttribute('role', 'region');
      el.setAttribute('aria-label', 'Notifications');
      el.innerHTML = '<div class="notify-pop-head" aria-hidden="true">Notifications</div>'
        + '<span class="notify-pop-msgr" aria-hidden="true"></span><div class="notify-pop-list" data-notify-pop-list></div>';
      host.append(el);
      pop = { el, list: el.querySelector('[data-notify-pop-list]'), msgr: el.querySelector('.notify-pop-msgr'), ro: null };
      // The corner column growing or shrinking (Do not disturb, a call, an emergency) moves the pop-up out of its way.
      try {
        const RO = doc.defaultView?.ResizeObserver;
        if (RO) { pop.ro = new RO(() => clearOfColumn()); pop.ro.observe(noticeStack(host)); }
      } catch { /* placed on every paint anyway */ }
    }
    return pop.list;
  }
  // NEVER OVER THE CORNER NOTICES (found 2026-12-02, live, on a narrow screen: the pop-up covered an emergency's answers and
  // OK). The pop-up sits top middle; where it would overlap the notice column, it goes below the column instead, so one
  // notice never hides another (the reason the column exists). Measured, because the column's height is whatever is in it.
  function clearOfColumn() {
    if (!pop || pop.el.hidden) return;
    pop.el.style.top = ''; pop.el.style.maxHeight = '';
    const col = host.querySelector(':scope > .live-notices');
    if (!col || !col.children.length) return;
    let r, p;
    try { r = col.getBoundingClientRect(); p = pop.el.getBoundingClientRect(); } catch { return; }
    if (!r.height || !(r.right > p.left && r.left < p.right && r.bottom > p.top && r.top < p.bottom)) return;
    const top = Math.round(r.bottom + 12);
    pop.el.style.top = `${top}px`;
    pop.el.style.maxHeight = `calc(100vh - ${top + 16}px)`;
  }
  const lookNow = () => { try { return look() || {}; } catch { return {}; } };
  // The movement setting on what this host draws (live_notices.css reads it): 'still' stops the messenger's flight and
  // the emergency's slow edge; otherwise they move only where the device allows it.
  const motionOf = () => (lookNow().still ? 'still' : 'full');
  const picked = () => { try { return !!spacePicked(); } catch { return false; } };
  const how = () => { try { return showHere(seen?.get?.() || {}, picked()); } catch { return 'popup'; } };
  const inSpace = () => { try { return popup && how() === 'space' && !!space(); } catch { return false; } };
  // Where a notice goes: the panel's own list; else the pop-up, unless the person chose the corner or it is urgent.
  // `null`: nowhere here - the space's own module draws it (a notice, not the summary, and never an urgent one).
  const place = (n = null) => {
    if (typeof stack === 'function') return stack();
    const urgent = !!(n && (isUrgent(n.kind) || isQuiet(n.kind) || n.other || n.waits));      // a quiet one goes to the corner too (notify.js TURN_KIND), and one that stays for hours
    if (n && !urgent && inSpace()) return null;
    if (popup && !urgent && (how() === 'popup' || how() === 'space')) return popList();
    return noticeStack(host);
  };
  // The pop-up shows exactly while something is in it. Each time it appears, the theme's messenger flies in once along
  // the top and stays in the corner (notify_art.js); a theme changed while it is up swaps the messenger without a flight.
  const syncPop = () => {
    if (!pop) return;
    const was = !pop.el.hidden;
    pop.el.hidden = !pop.list.children.length;
    if (pop.el.hidden) return;
    pop.el.dataset.motion = motionOf();
    const L = lookNow();
    const key = String(L.theme || 'default');
    if (pop.msgr && pop.msgr.dataset.theme !== key) {
      pop.msgr.innerHTML = messengerSvg(key);
      pop.msgr.dataset.theme = key;
    }
    if (!was && pop.msgr) {
      // Restarted by taking the class off and putting it back after a style read (a reflow).
      pop.msgr.classList.remove('is-arriving');
      void pop.msgr.offsetWidth;
      pop.msgr.classList.add('is-arriving');
    }
    clearOfColumn();
  };
  const edgeKey = {}, edgeFrom = new Map();   // the light at the screen's edge, and when each question first lit it
  let edgeT = null;
  const sentT = new Map();         // "Sent to Robin" notes still up, and their clocks
  const shown = new Map();         // id -> element
  const spoken = new Set();        // ids already said on this screen
  const told = new Set();          // (IB 2) ids `onNew` was told about
  const lightTold = new Set();     // ids `onShown` was told about
  let box = null, seen = null, offBox = null, offSeen = null, ticker = null, torn = false, pid = '';
  let heldSince = null;            // while Do not disturb holds: when it began
  let missed = null;               // { ids, el } the summary shown since it ended

  function current() {
    if (!box) return [];
    let events = [];
    try { events = box.get()?.events || []; } catch { events = []; }
    let s = {};
    try { s = seen?.get?.() || {}; } catch { s = {}; }
    return waiting(events, s, now());
  }

  /** Send one letter to another person's mailbox. False: there is no way to send from here. Throws when it did not go. */
  async function post(letter) {
    let out = null;
    try {
      out = makePersonEvents?.(letter.data.to, NOTIFY_STREAM) || null;
      if (typeof out?.append !== 'function') return false;
      await out.append(letter.kind, letter.data);
      return true;
    } finally { try { out?.destroy?.(); } catch { /* gone */ } }
  }
  const myName = () => { try { return selfName() || ''; } catch { return ''; } };

  // THE REMINDER "In a few minutes" leaves (notify.js argues it): a small line in the corner, with OK. Only the screen's own host draws it
  // (a panel's list would show it a second time). Shown during their own Do not disturb as well: it is theirs, and makes no sound.
  const later = new Map();         // id -> element
  function paintLater() {
    if (typeof stack === 'function') return 0;
    const list = remindersOf(seenNow(), now());
    for (const [id, el] of later) if (!list.some((r) => r.id === id)) { el.remove(); later.delete(id); }
    for (const r of list) {
      if (later.has(r.id)) continue;
      const el = doc.createElement('div');
      el.className = 'live-note notify-live notify-later';
      el.dataset.notifyLater = String(r.id);
      el.setAttribute('role', 'status');
      el.innerHTML = `<span class="ml-dot" aria-hidden="true"></span><span class="ml-word">${esc(reminderWords(r))}</span><button type="button" class="notify-btn" data-notify-later-ok>OK</button>`;
      el.querySelector('button').addEventListener('click', () => { laterOk(r.id); });
      noticeStack(host).append(el);
      later.set(r.id, el);
    }
    return list.length;
  }
  /** OK on a reminder: it goes from every screen of theirs, and whoever asked is told. Not told: it still goes, as it is only a reminder. */
  async function laterOk(id) {
    const r = remindersOf(seenNow(), now()).find((x) => x.id === Number(id));
    if (!r || !seen) return false;
    try { seen.set(reminderDone(seenNow(), r.id, now())); await seen.flush?.(); } catch (err) { console.error('notify: saving OK', err); return false; }
    paint();
    const letter = replyLetter(r, DONE_ANSWER, { fromId: pid, fromName: myName() });
    try { if (letter) await post(letter); } catch (err) { console.error('notify: telling them the reminder is done', err); }
    return true;
  }

  async function ok(id) {
    if (!seen) return false;
    let events = [];
    try { events = box?.get()?.events || []; } catch { events = []; }
    try { seen.set(seenRow(seen.get?.() || {}, id, events, now())); await seen.flush?.(); } catch (err) { console.error('notify: saving OK', err); return false; }
    paint();
    return true;
  }

  /** Answer notification `id` with `answer`: the reply goes to the sender's mailbox, then it is seen here. */
  async function answer(id, text) {
    const n = current().find((x) => x.id === Number(id));
    const letter = n ? replyLetter(n, text, { fromId: pid, fromName: myName() }) : null;
    if (!letter) return false;
    try { if (!(await post(letter))) return false; } catch (err) {
      console.error('notify: sending the answer', err);
      shown.get(n.id)?.querySelector('[data-notify-err]')?.removeAttribute('hidden');
      return false;
    }
    try { seen?.set(reminderRow(seenNow(), n, text, now())); } catch (err) { console.error('notify: the reminder', err); }   // saved with the OK below
    // TOLD THAT IT WENT (Mike, 2027-01-01), where the question was, and then gone by itself.
    const el = doc.createElement('div');
    el.className = 'live-note notify-sent';
    el.setAttribute('role', 'status');
    el.textContent = text === SEEN_ANSWER ? `${n.fromName || 'They'} will be told you saw it` : `Sent to ${n.fromName || 'them'}: ${text}`;
    (place(n) || noticeStack(host)).append(el);
    sentT.set(el, setTimeout(() => { sentT.delete(el); el.remove(); syncPop(); }, SENT_MS));
    return ok(n.id);
  }

  /** The OK button: on a question, whoever asked is told it was seen. If that cannot be sent it says so once, and OK again clears it. */
  async function okPressed(n, el) {
    if (!n.from || !n.answers?.length || 'okTried' in el.dataset) return ok(n.id);
    if (await answer(n.id, SEEN_ANSWER)) return true;
    if (el.querySelector('[data-notify-err]')?.hidden !== false) return ok(n.id);   // no way to send anything from here
    el.dataset.okTried = '';
    return false;
  }

  function events() { try { return box?.get()?.events || []; } catch { return []; } }
  function seenNow() { try { return seen?.get?.() || {}; } catch { return {}; } }

  /** OK on the summary: every letter in it is seen (on every screen of theirs). */
  async function okMissed() {
    if (!missed || !seen) return false;
    let row = seenNow();
    for (const id of missed.ids) row = seenRow(row, id, events(), now());
    try { seen.set(row); await seen.flush?.(); } catch (err) { console.error('notify: saving OK', err); return false; }
    paint();
    return true;
  }

  function paintMissed() {
    if (!missed) return;
    const s = seenNow();
    const done = new Set(Array.isArray(s.ids) ? s.ids.map(Number) : []);
    const upTo = Number(s.upTo) || 0;
    if (missed.ids.every((id) => id <= upTo || done.has(id))) {   // OK on this screen or another
      missed.el?.remove(); missed = null;
      return;
    }
    if (missed.el) { const want = place(); if (missed.el.parentNode !== want) want.append(missed.el); return; }
    const el = doc.createElement('div');
    el.className = 'live-note notify-live notify-missed';
    el.dataset.notifyMissed = String(missed.ids.length);
    el.setAttribute('role', 'status');
    el.innerHTML = '<span class="ml-dot" aria-hidden="true"></span><span class="ml-word">While Do not disturb was on:</span>'
      + `<ul class="notify-missed-list">${missed.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`
      + '<button type="button" class="notify-btn" data-notify-missed-ok>OK</button>';
    el.querySelector('[data-notify-missed-ok]').addEventListener('click', () => { okMissed(); });
    place().append(el);
    missed.el = el;
  }

  function paint() {
    if (torn) return;
    let phase = 'off';
    try { phase = dndPhase() || 'off'; } catch { phase = 'off'; }
    if (heldBy(phase)) {
      let s = NaN;
      try { s = Number(dndSince()); } catch { s = NaN; }
      // When it began: the row's own moment when known, else the first time this screen saw it on.
      heldSince = Number.isFinite(s) ? s : (heldSince ?? now());
    } else if (heldSince != null) {
      // IT JUST ENDED: what went too old while it held, listed once.
      const list = missedWhile(events(), seenNow(), heldSince, now());
      heldSince = null;
      if (list.length) {
        // A summary still up from an earlier time keeps its letters: the new ones join it, one notice.
        const items = [...(missed?.items || []), ...list.filter((n) => !(missed?.ids || []).includes(n.id))];
        missed?.el?.remove();
        missed = { items, ids: items.map((n) => n.id), lines: missedLines(items, timeAt), el: null };
        if (typeof say === 'function') { try { say(missedSpoken(list)); } catch (err) { console.error('notify: saying it', err); } }
      }
    }
    if (!heldBy(phase)) paintMissed();
    else if (missed?.el) { missed.el.remove(); missed.el = null; }   // held again: shown again when it ends
    // (note IB 2, 2026-12-10) the screen is told ONCE about each new item (`onNew`): a Yes to its intercom ask opens the
    // intercom (intercom_ask.js). `onNew` returning true means "acted on": it is marked seen at once, so a reload never
    // acts on it again and it does not also wait as a notice.
    if (typeof onNew === 'function') {
      for (const n of current()) {
        if (told.has(n.id)) continue;
        told.add(n.id);
        let acted = false;
        try { acted = onNew(n) === true; } catch (err) { console.error('notify: a new one', err); }
        if (acted) ok(n.id);   // the seen row is written at once (before ok's first await), so it is not drawn below
      }
    }
    // (step 5) Held one by one: a kind that comes through Do not disturb (emergency, by default) shows while it is on.
    const s0 = seenNow();
    const list = current().filter((n) => !heldNow(n, phase, s0));
    const keep = new Set(list.map((n) => n.id));
    let glow = 'off';
    try { glow = askGlow() || 'off'; } catch { glow = 'off'; }
    // The edge is the whole screen's, so a panel's list leaves it to the screen's own host.
    if (typeof stack !== 'function') {
      // (Shown during this person's own Do not disturb, from a parent: no light, as no sound.)
      for (const n of list) if (n.from && n.answers?.length && !edgeFrom.has(n.id) && !(n.other && heldBy(phase))) edgeFrom.set(n.id, now());
      const left = Math.max(0, ...list.filter((n) => edgeFrom.has(n.id)).map((n) => EDGE_MS - (now() - edgeFrom.get(n.id))));
      askEdge(host, edgeKey, left > 0 ? glow : 'off');
      if (edgeT != null) { clearTimeout(edgeT); edgeT = null; }
      if (left > 0) edgeT = setTimeout(paint, left);
    }
    for (const [id, el] of shown) if (!keep.has(id)) { el.remove(); shown.delete(id); }
    let forSpace = 0;
    for (const n of list) {
      const want = place(n);
      if (!want) {
        // (HK 2 c) the space's own module draws it: nothing here, but it is still said once, from here.
        forSpace += 1;
        if (shown.has(n.id)) { shown.get(n.id).remove(); shown.delete(n.id); }
        sayOnce(n);
        continue;
      }
      if (shown.has(n.id)) {
        // The person's "how it shows" changed (on another screen, or the settings page): what is up moves with it.
        const el0 = shown.get(n.id);
        if (el0.parentNode !== want) { if (isUrgent(n.kind)) want.prepend(el0); else want.append(el0); }
        continue;
      }
      const el = doc.createElement('div');
      el.className = `live-note notify-live${n.waits ? ' notify-waits' : ''}`;
      el.dataset.notifyId = String(n.id);
      el.setAttribute('role', 'status');
      const answers = n.from ? n.answers || [] : [];   // nobody to send an answer back to: OK only
      // (2026-12-02, Design 89.2) the kind's own symbol before the words; a reply (no kind of its own) keeps the dot.
      const glyph = KIND_GLYPH[n.kind] ? symbolSvg(KIND_GLYPH[n.kind]) : '';
      const mark = glyph ? `<span class="notify-sym" aria-hidden="true">${glyph}</span>` : '<span class="ml-dot" aria-hidden="true"></span>';
      el.innerHTML = `${mark}<span class="ml-word">${esc(noticeWords(n))}</span>`
        + answers.map((a) => `<button type="button" class="notify-btn ask-lit" data-notify-answer="${esc(a)}">${esc(a)}</button>`).join('')
        + `<button type="button" class="notify-btn" data-notify-ok="${n.id}">OK</button>`
        + '<span class="notify-err" data-notify-err hidden>That answer did not go. Press it again.</span>';
      el.dataset.kind = n.kind;
      el.dataset.motion = motionOf();
      const urgent = isUrgent(n.kind);
      // An emergency's buttons keep its own look (notify_art.js); the edge of the screen lights for it as for any question.
      if (answers.length && !urgent && glow !== 'off') el.dataset.askGlow = glow;
      if (urgent) el.dataset.urgent = '';
      el.querySelector('[data-notify-ok]').addEventListener('click', () => { okPressed(n, el); });
      for (const b of el.querySelectorAll('[data-notify-answer]')) b.addEventListener('click', () => { answer(n.id, b.dataset.notifyAnswer); });
      // An urgent one goes to the top of the column, ahead of everything else there.
      if (urgent) want.prepend(el); else want.append(el);
      shown.set(n.id, el);
      sayOnce(n);
    }
    const ups = list.length + paintLater();
    // A slow tick only while something waits, so a notice nobody answered goes when it is too old.
    if (ups && ticker == null) ticker = setI(() => paint(), 30 * 1000);
    else if (!ups && ticker != null) { clearI(ticker); ticker = null; }
    const urgentUp = list.some((n) => isUrgent(n.kind));
    syncChime(urgentUp);
    if (typeof onUrgent === 'function' && urgentUp !== urgentTold) {
      urgentTold = urgentUp;
      try { onUrgent(urgentUp); } catch (err) { console.error('notify: telling the urgent state', err); }
    }
    syncPop();
    if (typeof onSpace === 'function' && (forSpace || spaceTold)) {
      spaceTold = forSpace > 0;
      try { onSpace(forSpace); } catch (err) { console.error('notify: the space', err); }
    }
    if (typeof onPainted === 'function') { try { onPainted(); } catch (err) { console.error('notify: after drawing', err); } }
  }
  let spaceTold = false;           // the space was last told something waits (so "none now" is told once)
  // (note KE 3 b) THE EMERGENCY'S CHIME: running exactly while an urgent notice is up (OK or an answer clears it, and it
  // goes by itself when too old), at the person's own interval; a changed interval restarts it. The first sound is the
  // urgent route's own (sayOnce), so the first chime comes one interval later.
  let chimer = null, chimeEvery = 0;
  let urgentTold = false;          // what onUrgent was last told
  function syncChime(up) {
    const every = typeof chime === 'function' ? urgentRepeatSecOf(seenNow()) : 0;
    if (up && every > 0) {
      if (chimer != null && chimeEvery === every) return;
      if (chimer != null) clearI(chimer);
      chimeEvery = every;
      chimer = setI(() => { if (torn) return; try { chime(); } catch (err) { console.error('notify: the chime', err); } }, every * 1000);
    } else if (chimer != null) { clearI(chimer); chimer = null; chimeEvery = 0; }
  }
  const dndNow = () => { try { return heldBy(dndPhase() || 'off'); } catch { return false; } };
  // Said once: an urgent kind through the screen's urgent route (`alert`: the person's own "Urgent" row), else `say`.
  function sayOnce(n) {
    // Somebody else's notice shown here while this person's Do not disturb is on: shown, with no sound and no light.
    const hushed = !!n.other && dndNow() && !comesThrough(n.kind, seenNow(), n.reKind);
    if (typeof onShown === 'function' && !lightTold.has(n.id) && !isQuiet(n.kind)) {
      lightTold.add(n.id);
      if (!hushed) { try { onShown({ urgent: isUrgent(n.kind) }); } catch (err) { console.error('notify: telling a new one is shown', err); } }
    }
    const speak = n.other ? quiet : isUrgent(n.kind) && typeof alert === 'function' ? alert : say;
    if (spoken.has(n.id) || isQuiet(n.kind) || typeof speak !== 'function') return;
    spoken.add(n.id);
    if (hushed) return;
    try { if (saidElsewhere(n)) return; } catch { /* said here */ }
    try { speak(spokenWords(n)); } catch (err) { console.error('notify: saying it', err); }
  }

  async function start() {
    let id = '';
    try { id = selfId() || ''; } catch { id = ''; }
    if (!id || torn) return;
    pid = id;
    try { box = makePersonEvents?.(id, NOTIFY_STREAM) || null; } catch { box = null; }
    try { seen = makePersonState?.(id, NOTIFY_SEEN_KEY) || null; } catch { seen = null; }
    if (!box) return;
    try { offBox = box.subscribe?.(() => paint()) || null; } catch { offBox = null; }
    try { offSeen = seen?.subscribe?.(() => paint()) || null; } catch { offSeen = null; }
    try { await Promise.all([box.load?.(), seen?.load?.()]); } catch { /* offline: shown when it loads */ }
    if (torn) return;
    // Kept up to date: a new letter, or OK on another of their screens, shows here within a push (or a poll).
    try { box.startPolling?.(); } catch (err) { console.error('notify: keeping up', err); }
    try { seen?.startPolling?.(); } catch (err) { console.error('notify: keeping up', err); }
    paint();
  }
  const ready = start();

  return {
    ready,
    /** (2026-12-13) The person's "how it shows": 'popup' | 'corner' | 'space' (notify.js showOf), for Do not disturb's question. */
    how,
    /** What shows now, for the suites: [{ id, kind, fromName, ... }] (empty while held). */
    status: () => { let p = 'off'; try { p = dndPhase() || 'off'; } catch { /* off */ } const s = seenNow(); return current().filter((n) => !heldNow(n, p, s)); },
    /** OK on one (the notice's own button does this). */
    ok,
    /** (KE 3 b) For the suites: seconds between the emergency's chimes while one is running, else 0. */
    chiming: () => (chimer != null ? chimeEvery : 0),
    answer,
    /** The reminders up here, for the suites: [id]; and the OK on one. */
    reminders: () => [...later.keys()],
    laterOk,
    /** The summary shown since Do not disturb ended, for the suites: [id] (empty: none). */
    missed: () => (missed ? [...missed.ids] : []),
    okMissed,
    paint,
    person: () => pid,
    destroy() {
      torn = true;
      if (edgeT != null) { clearTimeout(edgeT); edgeT = null; }
      askEdge(host, edgeKey, '');
      for (const [el, t] of sentT) { clearTimeout(t); el.remove(); }
      if (ticker != null) { clearI(ticker); ticker = null; }
      if (chimer != null) { clearI(chimer); chimer = null; }
      try { offBox?.(); } catch { /* gone */ }
      try { offSeen?.(); } catch { /* gone */ }
      try { box?.destroy?.(); } catch { /* gone */ }
      try { seen?.destroy?.(); } catch { /* gone */ }
      for (const el of shown.values()) el.remove();
      shown.clear();
      for (const el of later.values()) el.remove();
      later.clear();
      missed?.el?.remove(); missed = null;
      try { pop?.ro?.disconnect(); } catch { /* gone */ }
      pop?.el.remove(); pop = null;
    },
    /** (HK 2 b) The pop-up, for the suites: { shown, count } (null before anything went in it). */
    popup: () => (pop ? { shown: !pop.el.hidden, count: pop.list.children.length } : null),
  };
}
