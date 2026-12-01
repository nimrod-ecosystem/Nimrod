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
// still in the mailbox, so it shows the moment Do not disturb ends, if it is not too old by then.

import { NOTIFY_STREAM, NOTIFY_SEEN_KEY, waiting, seenRow, noticeWords, spokenWords, heldBy, replyLetter } from './notify.js';
import { noticeStack } from './live_notices.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * host              the screen's root element (the notice column goes in it)
 * selfId()          the screen's person id ('' when none: nothing is shown)
 * selfName()        their name, signed on an answer ("Robin: On my way")
 * makePersonEvents  (pid, stream) -> an events handle ({ load, get, subscribe, startPolling, destroy }) or null
 * makePersonState   (pid, key) -> a state handle or null
 * say(text)         optional: speak on this screen
 * dndPhase()        optional: this person's Do not disturb phase ('off' | 'warning' | 'paused' | 'on')
 * now, setInterval, clearInterval: seams for the suites.
 */
export function createNotifyHost({ host, selfId = () => '', selfName = () => '', makePersonEvents, makePersonState, say = null, dndPhase = () => 'off',
  now = () => Date.now(), setInterval: setI = (f, ms) => setInterval(f, ms), clearInterval: clearI = (t) => clearInterval(t) } = {}) {
  if (!host) throw new Error('createNotifyHost: a host element is required');
  const doc = host.ownerDocument;
  const shown = new Map();         // id -> element
  const spoken = new Set();        // ids already said on this screen
  let box = null, seen = null, offBox = null, offSeen = null, ticker = null, torn = false, pid = '';

  function current() {
    if (!box) return [];
    let events = [];
    try { events = box.get()?.events || []; } catch { events = []; }
    let s = {};
    try { s = seen?.get?.() || {}; } catch { s = {}; }
    return waiting(events, s, now());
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
    let name = '';
    try { name = selfName() || ''; } catch { name = ''; }
    const letter = n ? replyLetter(n, text, { fromId: pid, fromName: name }) : null;
    if (!letter) return false;
    let out = null;
    try {
      out = makePersonEvents?.(letter.data.to, NOTIFY_STREAM) || null;
      if (!out) return false;
      await out.append(letter.kind, letter.data);
    } catch (err) {
      console.error('notify: sending the answer', err);
      shown.get(n.id)?.querySelector('[data-notify-err]')?.removeAttribute('hidden');
      return false;
    } finally { try { out?.destroy?.(); } catch { /* gone */ } }
    return ok(n.id);
  }

  function paint() {
    if (torn) return;
    let phase = 'off';
    try { phase = dndPhase() || 'off'; } catch { phase = 'off'; }
    const list = heldBy(phase) ? [] : current();
    const keep = new Set(list.map((n) => n.id));
    for (const [id, el] of shown) if (!keep.has(id)) { el.remove(); shown.delete(id); }
    for (const n of list) {
      if (shown.has(n.id)) continue;
      const el = doc.createElement('div');
      el.className = 'live-note notify-live';
      el.dataset.notifyId = String(n.id);
      el.setAttribute('role', 'status');
      const answers = n.from ? n.answers || [] : [];   // nobody to send an answer back to: OK only
      el.innerHTML = `<span class="ml-dot" aria-hidden="true"></span><span class="ml-word">${esc(noticeWords(n))}</span>`
        + answers.map((a) => `<button type="button" class="notify-btn" data-notify-answer="${esc(a)}">${esc(a)}</button>`).join('')
        + `<button type="button" class="notify-btn" data-notify-ok="${n.id}">OK</button>`
        + '<span class="notify-err" data-notify-err hidden>That answer did not go. Press it again.</span>';
      el.dataset.kind = n.kind;
      el.querySelector('[data-notify-ok]').addEventListener('click', () => { ok(n.id); });
      for (const b of el.querySelectorAll('[data-notify-answer]')) b.addEventListener('click', () => { answer(n.id, b.dataset.notifyAnswer); });
      noticeStack(host).append(el);
      shown.set(n.id, el);
      if (!spoken.has(n.id) && typeof say === 'function') {
        spoken.add(n.id);
        try { say(spokenWords(n)); } catch (err) { console.error('notify: saying it', err); }
      }
    }
    // A slow tick only while something waits, so a notice nobody answered goes when it is too old.
    if (list.length && ticker == null) ticker = setI(() => paint(), 30 * 1000);
    else if (!list.length && ticker != null) { clearI(ticker); ticker = null; }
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
    /** What shows now, for the suites: [{ id, kind, fromName, ... }] (empty while held). */
    status: () => { let p = 'off'; try { p = dndPhase() || 'off'; } catch { /* off */ } return heldBy(p) ? [] : current(); },
    /** OK on one (the notice's own button does this). */
    ok,
    answer,
    paint,
    person: () => pid,
    destroy() {
      torn = true;
      if (ticker != null) { clearI(ticker); ticker = null; }
      try { offBox?.(); } catch { /* gone */ }
      try { offSeen?.(); } catch { /* gone */ }
      try { box?.destroy?.(); } catch { /* gone */ }
      try { seen?.destroy?.(); } catch { /* gone */ }
      for (const el of shown.values()) el.remove();
      shown.clear();
    },
  };
}
