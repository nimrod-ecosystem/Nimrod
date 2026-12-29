// chat.js — A CONVERSATION WITH SOMEBODY ON YOUR PAGE, wherever it is shown (row 2.717): in "Messages for you", and beside
// a game. One view for both, so they are the same conversation and look the same. The rules are web/server/chats.py.
//
// CHECKED FIRST: "Messages for you" (modules/people.js) shows notes left on a screen, one way, with nothing to answer to;
// note_visit.js writes those. No panel held a conversation. This adds the answer, and that panel shows it.
//
// CARDS AND PICTURES (Mike, 2026-12-25: "instead of just sending a message, send it as a card", and "put this in the message here").
// A card arrives as its words and choices (web/server/cards.py) and is drawn here as it was in Make a Card (greeting_cards.js). A
// picture in a message is `:cupcake:` in its words (artwork.js), so nothing new is sent. The drawings are loaded the first time a
// conversation has one, or Pictures is pressed: most open with neither. Until they are, the words show.
// The pictures are chosen in this box and not over the page: the switch is walking the panel that holds this one, and would not
// reach a window it does not know about.
//
// MESSAGES ARE ALWAYS TEXT, never HTML: everything somebody wrote goes through `esc`.
//
// ONE SWITCH can open a conversation, read it and send a ready-made reply: every button here is a stop in whichever
// panel's walk holds it (`data-pp-stop`, the people page's). Typing your own words needs a keyboard, on the screen or not.
//
// THE SITE PASSES A MESSAGE ALONG AND DOES NOT KEEP IT (row 2.736, 2026-12-23; chats.py). So each one says the day it leaves,
// what has been read is saved in this person's Nimrod folder if this device has one (message_keep.js), and a phone or computer
// has "Save a copy". Not on a screen in a room, where a saved file has nowhere to go and the button would be one more stop.

import { dateLocale } from './date_words.js';
import { repliesTo } from './response_tree.js';
import { replyWordsOf, watchReplyWords } from './reply_words.js';
import { personOf } from './person_known.js';
import { createSiteFeed, sendToSite } from './site_feed.js';
import { whenOf, whenWords } from './modules/note.js';
import { watchShownOn, tellShownOn, REPLIES_SETTLE_MS } from './shown_elsewhere.js';
import { theirTheme, theirThemeOn, setTheirTheme, THEIR_WORDS } from './their_theme.js';
import { mayHoldArt } from './art_words.js';
import { keepMessages, allowKeep, canKeep, copyText, fileWord } from './message_keep.js';

export const CHAT_MAX = 280;      // = chats.py MAX_TEXT
// READY-MADE REPLIES, ARGUED: four, because each is one more stop for one switch. Everyday ones here; a game gives its own.
export const QUICK = Object.freeze(['Hello!', 'Good one!', 'Thank you', 'Talk soon']);
// (row 2.899, beta) THEY FIT WHAT WAS JUST SAID when the last message is the other person's (response_tree.js repliesTo, on this device, no AI). A game that
// gives its own keeps its own. IN THEIR OWN WORDS where they keep some (row 2.345, reply_words.js): `ctx` says whose. Until those are read no reply is offered,
// which is a moment: ours first, to somebody who asked for only theirs, would be wrong. Nobody signed in, or a chat that is not the screen's own person's: ours.
// A PRESS JUST AFTER THEY CHANGED IS ASKED FOR AGAIN: a message can arrive as somebody is pressing, and "Yes." is not what they meant to send. 1.5 seconds,
// argued: longer than it takes to finish a press already begun, and short enough that somebody answering is seldom asked twice.
export { REPLIES_SETTLE_MS };      // the communication board keeps the same rule, so the number is in shown_elsewhere.js
export const CHAT_WORDS = Object.freeze({
  title: 'Conversations', none: 'Nothing said yet.', nobody: 'When you connect with somebody, you can write to each other here.',
  writeTo: 'Write to', back: 'All conversations', earlier: 'Show earlier messages', send: 'Send', type: 'Write a message', pictures: 'Pictures', noPictures: 'The pictures could not be opened just now. Try again.',
  tooLong: 'There is no room for that picture. Take a few words out first.', makeCard: 'Make a card',
  off: 'You cannot write to them now. They have messages turned off, or you are no longer connected.',
  changed: 'A message came in, and these replies changed. Press again to send one.',
  failed: 'That message did not go. Your words are still here: try again.', lost: 'Messages could not be read just now.',
  beta: 'Beta', leaves: (day) => `Leaves this site ${day}`, copy: 'Save a copy', copyFailed: 'That could not be saved just now. Try again in a little while.',
  recommended: 'Recommended:', recommends: (title) => `Recommended ${title || 'a song or video'}`, allow: 'Save messages in my Nimrod folder',
  // What this device can do with them (message_keep.js keepState).
  kept: { ready: 'Messages you have read are saved in your Nimrod folder. One leaves this site a day after both of you have it saved, or after 30 days.',
    ask: 'A message leaves this site after 30 days, or a day after both of you have it saved. Your browser wants a press before it can save them.',
    readyNone: 'When you have messages, they are saved in the Messages folder in your Nimrod folder.',
    missing: 'A message leaves this site after 30 days. Your Nimrod folder has no Messages folder yet, so none are being saved.',
    choose: 'A message leaves this site after 30 days. You can keep them on this computer, in a Nimrod folder. None is chosen in this browser yet.',
    none: 'A message leaves this site after 30 days.', noneCopy: 'A message leaves this site after 30 days. To save a copy, open the conversation.',
    error: 'Your messages could not be saved in your Nimrod folder just now. They stay here, up to 30 days, and it will try again.' },
});
/** "Jan 22": the day a message leaves, on this device's clock. PURE. */
export const dayWords = (at) => { const d = new Date(at); return Number.isFinite(+d) ? new Intl.DateTimeFormat(dateLocale(), { month: 'short', day: 'numeric' }).format(d) : ''; };

// ---- "show it here, unless another panel does" (shown_elsewhere.js) ---------------------------------------------------
const TOPICS = Object.freeze({ shown: 'chat/shown', ask: 'chat/ask', source: 'conversations' });
export const watchChatShown = (bus, onChange) => watchShownOn(bus, TOPICS, onChange);
export const tellChatShown = (bus, by) => tellShownOn(bus, TOPICS, by);
export const OWN_CHAT_KEY = 'ownChat';
/** The settings row of a module that can show a conversation beside itself: the same three ways as its score. */
export const ownChatField = ({ label = 'Messages beside the game', level = 'essential', note = null } = {}) => ({
  key: OWN_CHAT_KEY, label, kind: 'choice', default: 'auto', level,
  options: [{ value: 'auto', label: 'On this panel, unless “Messages for you” is on the screen' },
    { value: 'always', label: 'On this panel, always' }, { value: 'off', label: 'Not on this panel' }],
  note: note || 'When you play with somebody. It is the same conversation as in “Messages for you”.',
});

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// How many pictures are shown before "Show more": three rows of four, because each is a stop for one switch on its way to the rest.
const PICTURES_SHOWN = 12;
const MAKE_CARD = '/modules?m=greeting_card';
const base = (pid) => `/api/people/${encodeURIComponent(pid)}/chats`;

/**
 * Show this person's conversations in `host`, or only the one with `withId`.
 * `personId()` whose; `news` the site's live line (site_feed.js); `quick` the ready-made replies;
 * `close` { label, press() }: a way back to what the conversation covers;
 * `onNew(n)` told how many messages have not been read (while hidden, nothing counts as read);
 * `onLast(last)` told the last message when the other person wrote it, { for, with, id, text }, or null (a board on the screen offers replies to it);
 * `folderPress` false: somebody who cannot leave the browser's own folder window (one switch), so choosing one is not offered;
 * `saveCopy` this is somebody's own phone or computer: "Save a copy", and a recommended song or video is a link;
 * `ctx` the panel's own { personId, personKnown, makePersonState }: this person's own words for the replies. Without it, the suggested ones;
 * `keep` a test's own { store, find } for the Nimrod folder.
 */
export function mountChat(host, { personId, user = null, news = null, withId = '', quick: ownQuick = null, close = null, onNew = null, onLast = null, onDrawn = null, saveCopy = false, folderPress = true,
  ctx = null, keep = {}, fetchImpl } = {}) {
  const only = !!withId;
  const pid = () => { try { return (typeof personId === 'function' ? personId() : personId) || ''; } catch { return ''; } };
  const opts = { user, ...(fetchImpl ? { fetchImpl } : {}) };
  const ac = new AbortController();
  let list = null;                 // { chats, people, why }
  let open = withId;               // the other person's id
  let rows = [], rowsFor = '';     // the open conversation, oldest first, and whose it is
  let more = false, may = true, why = '', dead = false, said = '', sending = false, picking = false, drawn = '', told = -1, seenSent = 0;
  let ownWords = null;             // reply_words.js, for the person this is for
  const wordsFor = () => (ownWords && personOf(ctx) === pid() ? ownWords.options() : replyWordsOf(null));      // null: not read yet
  let quick = ownQuick || QUICK, quickFor = '', quickAt = 0;     // the ready-made replies up now, whose conversation they are for, and when they last changed
  let kept = '';                   // message_keep.js: 'ready' | 'ask' | 'none' | 'error', '' until it has looked

  const href = new URL('./chat.css', import.meta.url).href;
  host.innerHTML = `<link rel="stylesheet" href="${esc(href)}"><div class="cv" data-cv data-pp-card="chat">
    <div class="cv-top" data-cv-top></div><div class="cv-log" data-cv-log role="log" aria-live="polite" tabindex="0"></div>
    <p class="cv-said" data-cv-said role="status"></p><div class="cv-quick" data-cv-quick></div>
    <form class="cv-form" data-cv-form><textarea class="cv-text" data-cv-text rows="2" maxlength="${CHAT_MAX}" aria-label="${CHAT_WORDS.type}"
      placeholder="${CHAT_WORDS.type}"></textarea><p class="cv-peek" data-cv-peek aria-hidden="true" hidden></p>
      <button type="button" class="cv-btn" data-pp-stop data-pp-act="chat" data-cv-act="pictures" aria-expanded="false">${CHAT_WORDS.pictures}</button><button type="submit" class="cv-btn is-go" data-pp-stop data-pp-act="chat" data-cv-act="send">${CHAT_WORDS.send}</button></form></div>`;
  const $ = (k) => host.querySelector(`[data-cv-${k}]`);
  const text = $('text'), form = $('form'), peek = $('peek');
  // ---- cards and pictures: the drawings, once something needs them
  let art = null, artAsked = null, picker = null, pickBox = null, undress = null;
  function needArt() {
    artAsked ||= Promise.all([import('./artwork.js'), import('./greeting_cards.js'), import('./picture_picker.js')])
      .then(([a, c, p]) => { art = { ...a, ...c, ...p }; art.ensureCardStyle(host.ownerDocument); if (!dead) { draw(); peeked(); } return art; })
      .catch((err) => { console.error('messages: the pictures', err); artAsked = null; return null; });
    return artAsked;
  }
  const picture = (id) => `<img class="cv-art" src="${esc(art.artUrl(id))}" alt="${esc(art.artName(id))}" title="${esc(art.artName(id))}" draggable="false">`;
  /** The words with their pictures drawn, everything else as text. */
  function wordsHtml(t) {
    if (!mayHoldArt(t)) return esc(t);
    if (!art) { needArt(); return esc(t); }
    return art.artParts(t).map((x) => (typeof x === 'string' ? esc(x) : picture(x.id))).join('');
  }
  // A message that is only a picture or two is shown big, as an emoji is in most messages. Three: past that they no longer fit side by side.
  function onlyArt(t) {
    if (!art || !mayHoldArt(t)) return false;
    const parts = art.artParts(t).filter((x) => typeof x !== 'string' || x.trim());
    return parts.length > 0 && parts.length <= 3 && parts.every((x) => typeof x !== 'string');
  }
  function bodyHtml(m) {
    if (m.card) {
      if (!art) needArt();
      const f = art?.readFace(m.card);
      if (f) return `<span class="cv-card" role="img" aria-label="${esc(art.cardSpoken(f))}">${art.cardHtml(f)}</span>`;
    }
    return `<span class="cv-words${onlyArt(m.text) ? ' is-art' : ''}">${wordsHtml(m.text)}</span>`;
  }
  /** What is typed, with its pictures, over the box: a text box can only show their names. */
  function peeked() {
    const has = mayHoldArt(text.value);
    if (has && !art) { needArt(); return; }
    const show = has && art.artParts(text.value).some((x) => typeof x !== 'string');
    peek.hidden = !show; peek.innerHTML = show ? wordsHtml(text.value) : '';
  }
  function shutPictures() {
    picker?.destroy(); picker = null; pickBox?.remove(); pickBox = null;
    form.querySelector('[data-cv-act="pictures"]')?.setAttribute('aria-expanded', 'false');
  }
  async function openPictures() {
    if (pickBox) { shutPictures(); onDrawn?.(); return; }
    const a = await needArt();
    if (dead || !open || !may) return;
    if (!a) { said = CHAT_WORDS.noPictures; draw(); return; }
    if (pickBox) return;
    pickBox = host.ownerDocument.createElement('div');
    pickBox.className = 'cv-pick'; pickBox.dataset.cvPick = '';
    // The pictures answer their own presses and keys (picture_picker.js); the page around them does not act on them too. Asked of the
    // box and not of what was pressed: a choice empties the box, and what was pressed is then in nothing.
    for (const ev of ['click', 'keydown']) pickBox.addEventListener(ev, (e) => e.stopPropagation());
    form.before(pickBox);
    form.querySelector('[data-cv-act="pictures"]').setAttribute('aria-expanded', 'true');
    picker = a.mountPicturePicker(pickBox, { title: 'Choose a picture', builtIn: a.artSource(), walkAct: 'chat', pageSize: PICTURES_SHOWN, onCancel: () => { shutPictures(); onDrawn?.(); },
      onPick: (p) => { shutPictures(); if (p) addPicture(p.path); onDrawn?.(); } });
    onDrawn?.();
  }
  /** Put a picture where the cursor is, with a space on each side that has a word. */
  function addPicture(id) {
    const v = text.value, from = text.selectionStart ?? v.length, to = text.selectionEnd ?? from;
    const before = v.slice(0, from), after = v.slice(to);
    const put = `${before && !/\s$/.test(before) ? ' ' : ''}${art.artWord(id)}${after && !/^\s/.test(after) ? ' ' : ''}`;
    if ((before + put + after).length > CHAT_MAX) { said = CHAT_WORDS.tooLong; draw(); return; }
    text.value = before + put + after;
    text.selectionStart = text.selectionEnd = (before + put).length;
    said = ''; peeked(); draw();
  }
  // Their page's theme, when their page is open to this person (server/app.py read_chat). A kiosk that is not a page's own
  // small one is a screen in a room, and keeps its look.
  const look = theirTheme(host.querySelector('[data-cv]'), { onChange: () => draw(),
    isScreen: () => !!host.closest('.kiosk') && !host.closest('.k-embed') });
  form.remove();
  const btn = (act, inner, id = '', cls = '') => `<button type="button" class="cv-btn ${cls}" data-pp-stop data-pp-act="chat" data-cv-act="${act}" data-id="${esc(id)}">${inner}</button>`;
  const nameOf = (id) => (list?.chats.find((c) => c.id === id) || list?.people.find((p) => p.id === id))?.name || '';
  const visible = () => host.ownerDocument.visibilityState === 'visible' && host.getClientRects().length > 0;
  const fresh = () => (list?.chats || []).filter((c) => !only || c.id === open).reduce((n, c) => n + c.new, 0);

  /** Save what is waiting in this person's own folder. Never asks for anything; what it finds is said under the list. */
  async function save(force = false) {
    const r = await keepMessages({ personId: pid(), user, fetchImpl, force, ...keep });
    if (dead) return;
    if (r.state !== kept) { kept = r.state; draw(); }
  }
  /** What this device does with messages, under the list: always, so it can be found before there is a message (Mike looked
   *  for it twice, 2026-12-24, with none yet). The same button whatever is still needed (message_keep.js allowKeep). */
  function keptHtml(any) {
    const choose = kept === 'none' && folderPress && canKeep();
    const say = choose ? 'choose' : kept === 'none' && saveCopy && any ? 'noneCopy' : kept === 'ready' && !any ? 'readyNone' : kept;
    return `<p class="cv-note cv-kept"><span class="cv-new">${CHAT_WORDS.beta}</span> ${esc(CHAT_WORDS.kept[say])}</p>${choose || kept === 'ask' || kept === 'missing' ? btn('allow', CHAT_WORDS.allow) : ''}`;
  }
  const small = (m) => [whenWords(whenOf({ created_at: m.at })), m.goes ? CHAT_WORDS.leaves(dayWords(m.goes)) : ''].filter(Boolean).join(' · ');
  function recHtml(r) {
    if (!r) return '';
    const title = esc(r.title || 'a song or video');
    return `<span class="cv-rec">${CHAT_WORDS.recommended} ${saveCopy && /^https:\/\//.test(r.url || '') ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${title}</a>` : `<b>${title}</b>`}</span>`;
  }
  const lastWords = (m) => m.text || (m.rec ? CHAT_WORDS.recommends(m.rec.title) : '');

  function draw() {
    if (dead) return;
    const chats = list?.chats || [];
    let top = '', log = '';
    if (open) {
      top = `${close ? btn('close', `‹ ${esc(close.label)}`) : ''}${only ? '' : btn('list', `‹ ${CHAT_WORDS.back}`)}<b class="cv-name">${esc(nameOf(open))}</b>`
        + (look.offered() ? btn('look', esc(theirThemeOn() ? THEIR_WORDS.off : THEIR_WORDS.on(nameOf(open)))) : '')
        + (saveCopy && may ? `<a class="cv-btn" data-pp-stop data-pp-act="chat" href="${MAKE_CARD}">${CHAT_WORDS.makeCard}</a>` : '')
        + (saveCopy && rows.length ? btn('copy', CHAT_WORDS.copy) : '');
      log = `${more ? btn('earlier', CHAT_WORDS.earlier) : ''}${rows.length ? rows.map((m) => `<div class="cv-msg${m.mine ? ' is-mine' : ''}"><span class="cv-who">${m.mine ? 'You' : esc(nameOf(open) || 'They')}</span>`
        + `${recHtml(m.rec)}${bodyHtml(m)}<small>${esc(small(m))}</small></div>`).join('') : `<p class="cv-note">${CHAT_WORDS.none}</p>`}`;
    } else {
      const rest = (list?.people || []).filter((p) => p.may && !chats.some((c) => c.id === p.id));
      top = `<b class="cv-name">${CHAT_WORDS.title}</b>`;
      log = chats.map((c) => btn('open', `<b>${esc(c.name || 'Somebody')}</b>${c.new ? ` <span class="cv-new">${c.new} new</span>` : ''}<small>${c.last.mine ? 'You: ' : ''}${wordsHtml(lastWords(c.last))}</small>`, c.id, 'cv-row')).join('')
        + (rest.length ? (picking || rest.length === 1 ? rest.map((p) => btn('open', `${CHAT_WORDS.writeTo} ${esc(p.name)}`, p.id)).join('') : btn('pick', `${CHAT_WORDS.writeTo} somebody`)) : '')
        || (list ? `<p class="cv-note">${esc(list.why || CHAT_WORDS.nobody)}</p>` : '');
      if (kept && list) log += keptHtml(chats.length > 0);
    }
    if (!ownQuick) {
      const last = rows.at(-1), heard = last && !last.mine ? last.text : '', own = wordsFor();
      // Nothing to answer: the everyday ones to start with, or for somebody who asked for only their own words, their everyday ones.
      const next = !own ? [] : heard || own.source === 'mine' ? repliesTo(heard, own).map((r) => r.text) : QUICK;
      if (next.join('|') !== quick.join('|')) { quickAt = quick.length && quickFor === open && rows.length ? Date.now() : 0; quick = next; }
      if (rows.length) quickFor = open;
    }
    const newest = rows.at(-1);
    onLast?.(open && may && newest && !newest.mine && newest.text && rowsFor === pid() ? { for: rowsFor, with: open, id: newest.id, text: newest.text } : null);
    const quickHtml = open && may ? quick.map((q, i) => btn('quick', esc(q), i, 'cv-q')).join('') : '';
    const now = JSON.stringify([top, log, quickHtml]);
    if (now !== drawn) {
      drawn = now;
      const box = $('log');
      const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 40;     // about a line: reading the newest
      const held = host.contains(host.ownerDocument.activeElement) ? host.ownerDocument.activeElement?.dataset : null;
      const from = held?.cvAct ? { act: held.cvAct, id: held.id || '' } : null;
      undress?.(); undress = null;
      $('top').innerHTML = top; box.innerHTML = log; $('quick').innerHTML = quickHtml;
      if (art) undress = art.dressCards(box);
      if (atEnd || !rows.length) box.scrollTop = box.scrollHeight;
      if (from) [...host.querySelectorAll('[data-cv-act]')].find((b) => b.dataset.cvAct === from.act && (b.dataset.id || '') === from.id)?.focus({ preventScroll: true });
      onDrawn?.();
    }
    // Taken out, not hidden, when there is nobody to write to: a button nobody sees is not a stop. What was typed stays in it.
    if (!open || !may) { shutPictures(); form.remove(); } else if (!form.isConnected) host.querySelector('[data-cv]').append(form);
    $('said').textContent = said || (open && !may && list ? why || CHAT_WORDS.off : '');
    const n = fresh();
    if (n !== told) { told = n; onNew?.(n); }
  }

  async function readOpen({ before = null } = {}) {
    const id = open;
    const whose = pid();
    if (!id || !whose) return;
    const r = await sendToSite('GET', `${base(whose)}/${encodeURIComponent(id)}${before ? `?before=${before}` : ''}`, undefined, opts);
    if (dead || id !== open || whose !== pid()) return;
    if (!r.ok || !Array.isArray(r.body?.messages)) { said = CHAT_WORDS.lost; draw(); return; }
    if (rowsFor !== whose) rows = [];        // a different person's screen now: what was up was not theirs
    const known = new Set(r.body.messages.map((m) => m.id));
    // A page of the newest joins what is already up; the messages in between are never skipped, because "earlier" brings them.
    const kept = rows.filter((m) => !known.has(m.id));
    const gap = !before && kept.length && r.body.messages.length && kept.at(-1).id < r.body.messages[0].id && r.body.more;
    rows = gap ? r.body.messages : [...kept, ...r.body.messages].sort((a, b) => a.id - b.id);
    if (before || gap || !kept.length) more = !!r.body.more;
    rowsFor = whose;
    may = !!r.body.may;
    why = String(r.body.why || '');
    look.set(r.body.theme);
    if (said === CHAT_WORDS.lost) said = '';
    draw();
    seen();
  }
  /** What is on the screen has been read. Not while the panel or the page is hidden. */
  function seen() {
    const last = rows.filter((m) => !m.mine).at(-1)?.id || 0;
    if (!open || !last || last <= seenSent || !visible() || !fresh()) return;
    seenSent = last;
    sendToSite('PUT', `${base(pid())}/${encodeURIComponent(open)}/seen`, { id: last }, opts).then((r) => { if (!r.ok) seenSent = 0; else { feed.read(); save(true); } });
  }
  const feed = createSiteFeed({ ...opts, news, path: () => (pid() ? base(pid()) : ''), url: () => (pid() ? base(pid()) : ''),
    onData: (d) => { if (!only) host.hidden = false; list = { chats: d.chats || [], people: d.people || [], why: d.why || '' }; draw(); if (open) readOpen(); if (list.chats.length || !kept) save(); },
    // Not signed in here, or a site without conversations: nothing is shown, rather than a box that says it is broken.
    onFail: (status) => { if (list) return; if (!only && [401, 403, 404].includes(status)) { host.hidden = true; return; } said = CHAT_WORDS.lost; draw(); } });

  function show(id) {
    look.set('');
    shutPictures();
    open = id; rows = []; more = false; may = true; why = ''; said = ''; picking = false; seenSent = 0; text.value = ''; peeked();
    draw();
    return readOpen();
  }
  async function send(words) {
    const t = String(words || '').trim();
    if (!t || sending || !open) return false;
    sending = true; said = '';
    const id = open;
    const r = await sendToSite('POST', `${base(pid())}/${encodeURIComponent(id)}`, { text: t }, opts);
    sending = false;
    if (dead) return r.ok;
    if (r.ok) { if (id === open) { rows = [...rows.filter((m) => m.id !== r.body.id), r.body]; if (text.value.trim() === t) { text.value = ''; peeked(); } } }
    else said = r.said || CHAT_WORDS.failed;
    draw();
    if (r.ok) { $('log').scrollTop = $('log').scrollHeight; feed.read(); save(true); }
    return r.ok;
  }
  /** The whole conversation that is still here, as one file. */
  async function copy() {
    const id = open;
    let all = rows.slice(), left = more;
    while (left && all.length) {
      const r = await sendToSite('GET', `${base(pid())}/${encodeURIComponent(id)}?before=${all[0].id}`, undefined, opts);
      if (dead || id !== open) return false;
      if (!r.ok || !Array.isArray(r.body?.messages)) { said = CHAT_WORDS.copyFailed; draw(); return false; }
      all = [...r.body.messages, ...all]; left = !!r.body.more && r.body.messages.length > 0;
    }
    const doc = host.ownerDocument, a = doc.createElement('a');
    a.href = URL.createObjectURL(new Blob([copyText(nameOf(id), all)], { type: 'text/markdown' }));
    a.download = `Messages with ${fileWord(nameOf(id))}.md`;
    doc.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);       // long enough for a slow phone to have begun
    return true;
  }
  host.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-cv-act]') : null;
    if (!b || !host.contains(b)) return;
    e.preventDefault(); e.stopPropagation();        // the page around it does not also act on the press
    const what = b.dataset.cvAct;
    if (what === 'open') show(b.dataset.id);
    else if (what === 'list') show('');
    else if (what === 'close') close?.press();
    else if (what === 'look') setTheirTheme(!theirThemeOn());
    else if (what === 'pick') { picking = true; draw(); }
    else if (what === 'earlier') readOpen({ before: rows[0]?.id });
    else if (what === 'quick') {
      if (Date.now() - quickAt < REPLIES_SETTLE_MS) { said = CHAT_WORDS.changed; draw(); } else send(quick[Number(b.dataset.id)]);
    }
    else if (what === 'send') send(text.value);
    else if (what === 'pictures') openPictures();
    else if (what === 'copy') copy();
    else if (what === 'allow') allowKeep(keep).catch((err) => console.error('messages: the Nimrod folder', err)).then(() => save(true));
  }, { signal: ac.signal });
  form.addEventListener('submit', (e) => { e.preventDefault(); send(text.value); }, { signal: ac.signal });
  text.addEventListener('input', peeked, { signal: ac.signal });
  // Enter sends, Shift and Enter is a new line; and a key typed here is not the screen's.
  text.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(text.value); }
  }, { signal: ac.signal });
  host.ownerDocument.addEventListener('visibilitychange', () => { if (visible()) feed.read(); }, { signal: ac.signal });
  if (ctx && !ownQuick) ownWords = watchReplyWords(ctx, () => { if (!dead) draw(); });
  draw();
  const ready = feed.read();
  return {
    ready, send, open: show, look: () => { draw(); $('log').scrollTop = $('log').scrollHeight; seen(); }, focus: () => text.focus({ preventScroll: true }),
    quick: () => (may && list ? quick.slice() : []), unread: fresh,
    __probe: () => ({ open, rows: rows.slice(), list, may, more, said, kept }),
    destroy() { dead = true; ownWords?.destroy(); shutPictures(); undress?.(); ac.abort(); feed.destroy(); look.destroy(); host.innerHTML = ''; },
  };
}
