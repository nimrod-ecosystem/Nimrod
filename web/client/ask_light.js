// ask_light.js -- ONE LIGHT FOR EVERYTHING ONE PERSON ASKS ANOTHER, AND THE ANSWER SHOWN WHERE IT WAS ASKED (Mike, 2027-01-01).
//
// Mike, after asking about Do not disturb: "a glow that sort of rotated around ... pulled the eye to it if you weren't really paying
// attention to it. I think the same thing should be for anything I ask". "Come here" showed without it, and the answer never reached the
// screen it was asked from: "I don't understand what the point of him really giving a response is if the person who asked ... doesn't see it".
//
// THE LIGHT (drawn in live_notices.css): `data-ask-glow` = 'move' | 'still' on the question, `ask-lit` on each answer button, and the
// screen's edge, here, because two questions at once still have one edge. dnd.js DND_FIELDS `dndAskGlow` argues its speed and is its setting.
//
// THE ANSWER. It goes to the mailbox of whoever asked. That was the whole fault: a screen reads only its OWN person's mailbox, holds it
// while their Do not disturb is on, and a page of the site has no voice. So the browser that asked remembers whose mailbox the answer comes
// to, and watches it itself: shown large for a few seconds, and said. It is remembered in the browser, so changing dashboard or reloading
// loses nothing. Do not disturb does not hold it: the person asked, a moment ago, from here. The ordinary notice stays as it was for
// their other screens, and for somebody who was out of the room.

import { NOTIFY_STREAM, REPLY_KIND, spokenWords, noticeWords } from './notify.js';
import { askedFromHere, keepAsked, ASKED_EVENT, ASKED_KEEP_MS } from './come_ask.js';
import { ensureNoticeStyles, noticeStack } from './live_notices.js';

const edges = new WeakMap();                                         // host -> { el, by: Map(who -> glow) }
/** The light at the edge of the screen, for `who` ('' or 'off': not for them any more). One edge, however many ask. */
export function askEdge(host, who, glow) {
  const e = edges.get(host) || { el: null, by: new Map() };
  edges.set(host, e);
  if (glow === 'move' || glow === 'still') e.by.set(who, glow); else e.by.delete(who);
  const lit = [...e.by.values()].includes('move') ? 'move' : e.by.size ? 'still' : '';
  if (!lit) { e.el?.remove(); e.el = null; return; }
  if (!e.el) {
    ensureNoticeStyles(host.ownerDocument);
    e.el = host.ownerDocument.createElement('div');
    e.el.className = 'ask-edge';
    e.el.setAttribute('aria-hidden', 'true');
    host.append(e.el);
  }
  if (e.el.dataset.askGlow !== lit) e.el.dataset.askGlow = lit;
}

const moments = new WeakMap();                                       // host -> the one showing
/** Words shown large for `ms`, with the same light, then gone by themselves. Takes no press and no focus. Returns a way to end it. */
export function showMoment({ host, words, glow = 'move', ms = 6000, setTimeout: setT = (f, n) => setTimeout(f, n), clearTimeout: clearT = (t) => clearTimeout(t) }) {
  moments.get(host)?.();
  ensureNoticeStyles(host.ownerDocument);
  const el = host.ownerDocument.createElement('div');
  el.className = 'ask-moment ask-lit';
  el.setAttribute('role', 'status');
  if (glow !== 'off') el.dataset.askGlow = glow;
  const w = host.ownerDocument.createElement('span');
  w.textContent = words;
  el.append(w);
  host.append(el);
  askEdge(host, el, glow);
  let t = null;
  const end = () => { clearT(t); el.remove(); askEdge(host, el, ''); if (moments.get(host) === end) moments.delete(host); };
  t = setT(end, ms);
  moments.set(host, end);
  return end;
}

const SEEN_MAX = 50;                                                  // ids remembered as shown: far more than one half hour of asking

/** "No answer from Robin", in the notice column with OK: whoever asked may have left the room, and a few seconds would be missed. */
export function leaveNote(host, words) {
  const el = host.ownerDocument.createElement('div');
  el.className = 'live-note notify-live';
  el.setAttribute('role', 'status');
  el.innerHTML = '<span class="ml-dot" aria-hidden="true"></span><span class="ml-word"></span><button type="button" class="notify-btn" data-notify-ok>OK</button>';
  el.querySelector('.ml-word').textContent = words;
  el.querySelector('button').addEventListener('click', () => el.remove());
  noticeStack(host).append(el);
  return el;
}

/**
 * The answers to what was asked from this browser (come_ask.js `tellAsked`), each once: `show(words)` and `say(words)`. A question nobody
 * answered in the time it waits for them: `unanswered(words)`, once, and said. `makePersonEvents(pid, stream)`: a mailbox.
 * `expects(box, id)`: that answer is this one's to say, so the ordinary notice need not.
 */
export function createAnswerWatch({ makePersonEvents, show, say = () => {}, unanswered = show, doc = typeof document !== 'undefined' ? document : null, storage, now = () => Date.now() } = {}) {
  const open = new Map();                                             // box -> { events, off }
  let torn = false, clock = null;
  const read = () => askedFromHere(storage, now());
  const tell = (how, words, spoken) => {
    try { how(words); } catch (err) { console.error('answer: showing it', err); }
    try { say(spoken); } catch (err) { console.error('answer: saying it', err); }
  };
  function look(box) {
    if (torn) return;
    const asks = read().asks.filter((a) => a.box === box);
    if (!asks.length) { close(box); return; }
    let list = [];
    try { list = open.get(box)?.events.get()?.events || []; } catch { list = []; }
    for (const e of list) {
      if (e?.kind !== REPLY_KIND.id || !e.data?.answer) continue;
      // By the person it was put to, and by its number: no clock, and another login's answer does not say which question it is for.
      const id = Number(e.id), row = read();                         // read again for each: another tab may have shown it a moment ago
      const ask = row.asks.find((a) => a.box === box && id > a.after && (!e.data.from || !a.to || a.to === e.data.from));
      if (!ask || row.shown.includes(id)) continue;
      ask.answered = true;
      keepAsked({ ...row, shown: [...row.shown, id].slice(-SEEN_MAX) }, storage);
      const n = { kind: REPLY_KIND.id, fromName: String(e.data.fromName || ''), words: String(e.data.answer) };
      tell(show, noticeWords(n), spokenWords(n));
    }
  }
  // Nobody answered: their screens have let the question go by now, so nothing is coming. The mailbox is read once more before it is said.
  async function late() {
    clearTimeout(clock); clock = null;
    const over = (a) => now() - a.at >= ASKED_KEEP_MS;
    for (const box of new Set(read().asks.filter((a) => over(a) && !a.answered).map((a) => a.box))) {
      try { await open.get(box)?.events.load?.(); } catch { /* as it was */ }
      look(box);
    }
    if (torn) return;
    const row = read(), none = row.asks.filter((a) => over(a) && !a.answered);
    if (row.asks.some(over)) keepAsked({ ...row, asks: row.asks.filter((a) => !over(a)) }, storage);
    const names = none.map((a) => a.name || 'somebody');
    if (none.length) {
      const words = `No answer from ${names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}` : names[0]}`;
      tell(unanswered, words, `${words}.`);
    }
    const next = Math.min(...read().asks.map((a) => a.at + ASKED_KEEP_MS - now()));
    if (Number.isFinite(next)) clock = setTimeout(late, Math.max(1000, next + 1000));
  }
  function close(box) { const o = open.get(box); open.delete(box); try { o?.off?.(); o?.events.destroy?.(); } catch { /* gone */ } }
  async function watch(box) {
    if (torn || open.has(box)) return;
    let events = null;
    try { events = makePersonEvents?.(box, NOTIFY_STREAM) || null; } catch { events = null; }
    if (!events) return;
    open.set(box, { events, off: events.subscribe?.(() => look(box)) });
    try { await events.load?.(); } catch { /* read again by its polling */ }
    if (!torn && open.has(box)) { events.startPolling?.(); look(box); }
  }
  const all = () => { Promise.all(read().asks.map((a) => watch(a.box))).then(() => { if (!torn) late(); }); };
  doc?.addEventListener(ASKED_EVENT, all);
  all();
  return {
    expects: (box, id) => { const row = read(); return row.shown.includes(Number(id)) || row.asks.some((a) => a.box === box && !a.answered); },
    destroy() { torn = true; clearTimeout(clock); doc?.removeEventListener(ASKED_EVENT, all); for (const b of [...open.keys()]) close(b); },
  };
}
