// ask_more.js — "ASK FOR MORE": the button on the games, Did you know and Lessons, and the small form it opens (row 2.710).
//
// Mike, 2026-12-22: *"maybe make it so that she can add books or things that she wants added to trivia and word games or
// topics she'd like lessons on or whatever."* Somebody types or says a book, a topic or a lesson; it goes on the login's
// list (web/server/ask_more.py), the owner says yes on the review page (ask_queue.js), claude_questions.py writes it, and a
// person checks it by playing (pack_reviews.js). This file is the asking end, shared so every panel asks the same way.
//
// WHERE THE BUTTON IS, ARGUED: at a pause, never in the middle of a question (Trivia after an answer and when it has no
// questions, the word games when a sitting is done, a lesson at its end, Did you know beside Next). FOR always showing it:
// easier to find. AGAINST, and it wins: one more thing on a screen where somebody is trying to answer. Every game that uses
// words also has the row in its settings menu (ASK_MENU_TYPES), at any time.
// ONLY WHERE IT CAN BE ANSWERED: the host offers `ctx.askMore` (the kiosk, signed in). Without it there is no button, rather
// than one that goes nowhere.
// SAYING IT: "Say it" opens the speech layer's own dictation window (as the guide's "Talk" does) for one sentence, and what
// was heard is put in the box to read before it is sent. It is never sent by voice alone: a misheard title would be paid for.

import { authHeaders } from './auth.js';
import { SPEECH_TOPICS } from './nimrod_ai.js';

export const ASKS_URL = '/api/account/asks';
export const ASKED_PACK_PREFIX = 'review:asked-';       // ask_more.py `listing`
export const ASK_KINDS = Object.freeze([
  Object.freeze({ id: 'book', label: 'A book', box: 'The name of the book' }),
  Object.freeze({ id: 'topic', label: 'A topic', box: 'What it is about' }),
  Object.freeze({ id: 'lesson', label: 'A lesson', box: 'What you would like to learn' }),
]);
// The games that use words or questions and get the menu row. A type not on this screen is simply never asked about.
export const ASK_MENU_TYPES = Object.freeze(['trivia', 'quiz_mix', 'word_games', 'word_builder', 'wordforge', 'spelling',
  'crossword', 'word_hands', 'fill_plate', 'didyouknow', 'lesson_player', 'lessons', 'book_club']);
export const ASK_LABEL = 'Ask for more';
// How long "Say it" waits: long enough to remember a title, short enough that a forgotten window does not take the room's talk.
export const SAY_MS = 15000;

/** The row that takes the button off a panel. On by default: a button nobody can see is never used. */
export const ASK_FIELD = Object.freeze({ key: 'showAsk', label: 'Show “Ask for more”', default: true, level: 'standard',
  onLabel: 'Yes', offLabel: 'No', note: 'A button to ask for a book, a topic or a lesson. Nothing is made until somebody says yes.' });

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** The button's HTML, or '' where the host cannot take a request or the panel's row says no. */
export function askButton(ctx, settings, cls = '') {
  if (typeof ctx?.askMore !== 'function' || settings?.showAsk === false) return '';
  return `<button type="button" class="ask-more-btn${cls ? ` ${cls}` : ''}" data-ask-more>${ASK_LABEL}</button>`;
}

/** Listen for the button anywhere in `mount` (a panel redraws itself often, so the mount listens, not the button). */
export function listenForAsk(mount, ctx, from) {
  if (typeof ctx?.askMore !== 'function' || !mount?.addEventListener) return () => {};
  ensureAskStyle(mount.ownerDocument);
  const on = (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-ask-more]') : null;
    if (!b || !mount.contains(b)) return;
    e.stopPropagation();
    ctx.askMore({ from, kind: from === 'lesson_player' ? 'lesson' : undefined });
  };
  mount.addEventListener('click', on, true);
  return () => mount.removeEventListener('click', on, true);
}

/** What the person is told once it is on the list. PURE. */
export function sentWords(row) {
  if (row?.via_name && !row.already) return `“${row.text}” went to ${row.via_name}. ${row.via_name} says yes first, then it is written and checked.`;
  if (row?.already) return `“${row.text}” is on the list already.`;
  if (row?.status === 'waiting') return `“${row.text}” is on the list. Somebody says yes first, then it is written and checked.`;
  if (row?.status === 'byhand') return `“${row.text}” is on the list of lessons to make.`;
  return `“${row?.text || 'That'}” is on its way. It is checked before it plays.`;
}

export const ASK_STYLE = `
.ask-more-btn{min-height:48px;padding:8px 16px;border-radius:12px;border:2px solid var(--border);background:var(--surface);color:var(--text);
  font:inherit;cursor:pointer}
.ask-more-btn:focus-visible{outline:3px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:2px}
.ask-dlg{box-sizing:border-box;width:min(34rem,94vw);max-height:94vh;overflow:auto;padding:20px;border-radius:16px;border:2px solid var(--border);
  background:var(--surface);color:var(--text);font:18px/1.45 var(--font,system-ui,sans-serif)}
.ask-dlg::backdrop{background:color-mix(in srgb,var(--bg) 70%,transparent)}
.ask-dlg h2{margin:0 0 10px;font-size:1.4rem}
.ask-dlg label{display:block;margin:12px 0 0;font-weight:700}
.ask-dlg input{box-sizing:border-box;width:100%;min-height:52px;margin-top:4px;padding:8px 12px;border-radius:10px;border:2px solid var(--border);
  background:var(--bg);color:var(--text);font:inherit}
.ask-row{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
.ask-dlg button{min-height:52px;padding:8px 18px;border-radius:12px;border:2px solid var(--border);background:var(--surface);color:var(--text);font:inherit;cursor:pointer}
.ask-dlg button[aria-pressed="true"]{border-color:var(--accent);font-weight:700;box-shadow:inset 0 0 0 2px var(--accent)}
.ask-dlg button[data-ask-send]{border-color:var(--accent);font-weight:700}
.ask-dlg button:disabled{opacity:.5;cursor:default}
.ask-dlg button:focus-visible,.ask-dlg input:focus-visible{outline:3px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:2px}
.ask-dlg [role=status]{margin:12px 0 0;min-height:1.45em}
`;
export function ensureAskStyle(doc = document) {
  if (doc.getElementById('ask-more-style')) return;
  const s = doc.createElement('style'); s.id = 'ask-more-style'; s.textContent = ASK_STYLE; doc.head.append(s);
}

/** Send one request. Resolves to the kept row; throws an Error whose message is for the person. */
export async function sendAsk(ask, { user, fetchImpl = (...a) => fetch(...a) } = {}) {
  let res;
  try {
    res = await fetchImpl(ASKS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders(user) }, body: JSON.stringify(ask) });
  } catch { throw new Error('That did not send: no connection just now. Try again in a moment.'); }
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof j?.detail === 'string' ? j.detail : 'That did not send just now. Try again in a moment.');
  return j;
}

/**
 * Open the form over `host` (the kiosk's root, so the theme's colours reach it). One at a time. `bus`: for "Say it".
 * Returns { el, close }.
 */
export function openAskMore({ host = document.body, from = '', kind = 'book', text = '', author = '', person = null, user, bus = null,
  fetchImpl, onSent = null } = {}) {
  const doc = host.ownerDocument || document;
  ensureAskStyle(doc);
  doc.querySelector('dialog.ask-dlg')?.close();
  const el = doc.createElement('dialog');
  el.className = 'ask-dlg';
  el.setAttribute('aria-labelledby', 'ask-h');
  let k = ASK_KINDS.some((x) => x.id === kind) ? kind : 'book';
  let sending = false;
  let listening = false;
  let timer = null;
  const offs = [];
  el.innerHTML = `<h2 id="ask-h">What would you like more of?</h2>
    <div class="ask-row" role="group" aria-label="What kind">${ASK_KINDS.map((x) => `<button type="button" data-ask-kind="${x.id}">${esc(x.label)}</button>`).join('')}</div>
    <label><span data-ask-box></span><input type="text" data-ask-text maxlength="120" autocomplete="off"></label>
    <label data-ask-author-row>Who wrote it (if you know)<input type="text" data-ask-author maxlength="60" autocomplete="off"></label>
    <p role="status" data-ask-status></p>
    <div class="ask-row"><button type="button" data-ask-send>Ask for it</button>${bus ? '<button type="button" data-ask-say>Say it</button>' : ''}
      <button type="button" data-ask-close>Close</button></div>`;
  const $ = (s) => el.querySelector(s);
  $('[data-ask-text]').value = text;
  $('[data-ask-author]').value = author;
  const status = (t) => { $('[data-ask-status]').textContent = t; };
  function paint() {
    for (const b of el.querySelectorAll('[data-ask-kind]')) b.setAttribute('aria-pressed', String(b.dataset.askKind === k));
    $('[data-ask-box]').textContent = ASK_KINDS.find((x) => x.id === k).box;
    $('[data-ask-author-row]').hidden = k !== 'book';
    $('[data-ask-send]').disabled = sending;
    const say = $('[data-ask-say]');
    if (say) { say.textContent = listening ? 'Listening…' : 'Say it'; say.setAttribute('aria-pressed', String(listening)); }
  }
  const ID = 'ask-more';
  const topicFor = (t) => (typeof bus?.instanceTopic === 'function' ? bus.instanceTopic(ID, t) : `${t}#${ID}`);
  function grammar(open) {
    try { bus?.publish(SPEECH_TOPICS.grammar, { source: ID, instanceId: ID, open, words: [], dictation: true, phase: 'chat' }); } catch { /* no speech here */ }
  }
  function listen(on) {
    if (on === listening) return;
    clearTimeout(timer);
    listening = on;
    grammar(on);
    if (on) {
      let heardUs = false;
      const off = bus.subscribe(SPEECH_TOPICS.answering, (p) => { if (p?.on && p.instanceId === ID) heardUs = true; });
      offs.push(off);
      status('Say the name now.');
      grammar(true);
      timer = setTimeout(() => {
        listen(false); off?.();
        status(heardUs ? 'Nothing was heard. Try again, or type it.' : 'This screen is not listening. Type it instead.');
      }, SAY_MS);
    }
    paint();
  }
  if (bus) offs.push(bus.subscribe(topicFor(SPEECH_TOPICS.answer), (p) => {
    const t = String(p?.text || '').trim();
    if (!listening || !t) return;
    listen(false);
    $('[data-ask-text]').value = t.slice(0, 120);
    status('Is that right? Press “Ask for it”, or change it first.');
    $('[data-ask-send]').focus();
  }));
  async function send() {
    const t = $('[data-ask-text]').value.trim();
    if (!t) { status('Type or say what you would like first.'); $('[data-ask-text]').focus(); return; }
    listen(false);
    sending = true; paint(); status('Sending…');
    try {
      const a = $('[data-ask-author]').value.trim();
      const row = await sendAsk({ kind: k, text: t, ...(k === 'book' && a ? { author: a } : {}), ...(from ? { from } : {}),
        ...(person ? { person } : {}) }, { user, ...(fetchImpl ? { fetchImpl } : {}) });
      status(sentWords(row));
      $('[data-ask-text]').value = ''; $('[data-ask-author]').value = '';
      try { onSent?.(row); } catch (err) { console.error('ask more: onSent', err); }
    } catch (err) { status(err.message); }
    sending = false; paint();
  }
  el.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button') : null;
    if (!b || b.disabled) return;
    if (b.dataset.askKind) { k = b.dataset.askKind; paint(); }
    else if (b.hasAttribute('data-ask-send')) send();
    else if (b.hasAttribute('data-ask-say')) listen(!listening);
    else if (b.hasAttribute('data-ask-close')) el.close();
  });
  // Typing here is typing: the screen's own keys (F, H, the digits, a bound switch key) must not act on it.
  el.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); send(); }
  });
  el.addEventListener('close', () => {
    listen(false); clearTimeout(timer);
    for (const off of offs) { try { off?.(); } catch { /* gone */ } }
    el.remove();
  });
  host.append(el);
  paint();
  el.showModal();
  $('[data-ask-text]').focus();
  return { el, close: () => el.close(), send };
}

/**
 * THE FACTS IN WHAT WAS ASKED FOR, for Did you know: the one-sentence "why" of each question somebody has PASSED, in the
 * asked-for packs only (their "why" is written to stand by itself, ask_more.py EXTRA_ALL; other packs' are not). Marked
 * `verified` because that is what a pass is: a person read it and its source. PURE.
 */
export function factsFromAsked(packs, statusFor) {
  const out = [];
  for (const [id, pack] of packs || []) {
    if (!String(id).startsWith(ASKED_PACK_PREFIX)) continue;
    const topic = String(pack?.asked?.text || '').toLowerCase();
    (pack?.items || []).forEach((it, i) => {
      const text = String(it?.explain || '').trim();
      if (!text || statusFor(it.question, it.correct) !== 'passed') return;
      const srcs = [].concat(it.source || []).filter((s) => s && (s.url || s.ref)).map((s) => ({ url: s.url || '', title: s.title || s.ref || s.url, publisher: '' }));
      out.push({ id: `${id}-${i}`, kind: 'fact', text, status: 'verified', topic, tags: ['asked for'], difficulty: it.difficulty || '', sources: srcs, aiWritten: true, note: '' });
    });
  }
  return out;
}
