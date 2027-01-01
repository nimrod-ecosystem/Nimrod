// talk_note.js -- A COMMENT ON WHATEVER IS SHOWING, SAID OR TYPED, SENT TO THE TEAM ROOM (row 2.856, beta).
//
// Mike, 2026-12-27, looking at a fact with no date on it: "Like if I have just a comment on like a date or something like that,
// where I could just say it and maybe the note gets to you."
//
// CHECKED FIRST (register, catalog, repo): hold_to_talk.js is a button on a phone, for commands; talk_window.js is Speak for one
// panel, and needs the screen's Spoken commands on; beta.js's feedback link is a page anybody can read. None says what was on show,
// and none is on every page. The parts are theirs: the recogniser is hold_to_talk.js heldRecognizer, the mailbox is the team room
// (server/team_room.py), and the sending is site_feed.js.
//
// ONLY THE SITE'S OWNER, SIGNED IN, HAS IT. A page mounts it when /api/me says so, and that only decides what is drawn: the server
// refuses anybody else's post. The team room is where it goes because nobody else can open it, so a note may say what it needs to.
//
// WHAT GOES WITH THE WORDS is shown before Send and can be left out: the page, the modules on show, and the item itself only where a
// module has marked it `data-note-item` (a fact card). Never the rest of a panel's words: a panel can hold somebody's health or
// messages, and nobody pressing Comment has thought about that.
//
// WHERE THE BUTTON IS: on the transport bar wherever a page has one (transport_bar.js drawCommentButton), at every size of screen
// and in games (Mike, 2026-12-27: "It should be anywhere, maybe somewhere on the transport bar"). A page with no bar has a round
// one in a corner instead, never both: over a game it would cover the game.
//
// WHICH MICROPHONE: the one chosen for this device (mic_choice.js), handed to the browser's voice typing, with its name and a level on
// show. Until 2026-12-27 it was the browser's own default whatever was chosen, and a silent one looked like Speak not working (Mike:
// "The speak button didn't seem to be hearing me"). It is opened again at each press, so one plugged back in needs no reload.
//
// THE TEAM ROOM IS A MAILBOX. Nothing here wakes an AI, and the thank-you says so.
//
// A QUESTION TOO, FOR ANYBODY SIGNED IN (row 2.910, beta; Mike, 2026-12-30: "it would be nice if that could also be used for like ask a
// follow-up question"). The same button and window, not a second one: under the words is who gets them, one of the AIs that can answer
// here (ask_about.js), the team room, or nobody (a comment). Only the owner has the last two. Somebody else has the button only once an
// AI is set up for them, so nobody gets one that can do nothing. What it is about is what goes with a comment, chosen the same way:
// a module marks it, so a hand of cards nobody marked is not sent. `data-note-source` is where it is from, and `data-note-text` is
// words to send in place of the element's own.

import { zVar } from './layers.js';
import { browserHasVoiceTyping, browserVoiceMaker } from './nimrod_helper.js';
import { heldRecognizer, HOLD_WORDS, NOTE_LISTENING, NOTE_MIC, NOTE_ANSWER } from './hold_to_talk.js';
import { openMeter, openMicTester, askForMics, testOpen, testClose, chosenMic, rememberMic, micProblem, micProblemText, canHandMic, DEAD_MIC_MS } from './mic_choice.js';
import { sendToSite } from './site_feed.js';
import { TEAM_PATH, TEAM_TEXT_MAX } from './team_room.js';
import { drawCommentButton, COMMENT_ACT, COMMENT_FLAG, COMMENT_OPEN, COMMENT_DRAWN } from './transport_bar.js';
import { getManifest } from './module.js';
import { CATALOG } from './modules_catalog.js';
import { ASK_WORDS, askAbout, fromWords, setUpHere, whoCanAnswer } from './ask_about.js';

// This browser's own choice: 'left' (the default: hold-to-talk's is on the right), 'right' (the corner one's side) or 'off' (neither
// one). ON by default, argued: AGAINST, one more button; FOR, and it wins: it is there for one person, who asked for it, and Hide is
// in its own window.
export const NOTE_KEY = 'nimrod.commentButton';
export const NOTE_PLACES = Object.freeze(['left', 'right', 'off']);
// *** IT LISTENS WHEN SPEAK IS PRESSED, and at opening only where somebody ticked that on this device (row 2.910, 2026-12-30). *** Until then it
// listened at every opening after the first, with no way to stop that. AGAINST: one more press to talk. FOR, and it wins: opening a window to
// type should not send the sound of a room to the browser's maker, and more people than the owner can have this button now.
export const NOTE_LISTEN_KEY = 'nimrod.commentButtonListen';
export const NOTE_CHANGED = 'nimrod-note-place';
/** Who the words went to last on this device: 'device' | 'claude' | 'team' | 'comment'. */
export const NOTE_TO_KEY = 'nimrod.commentButtonTo';

// The numbers, argued. ITEM_MAX 300: a fact is one or two sentences, and this is enough to find it again. TYPE_MAX leaves room in
// the team room's 2,000 for what goes with the words. LISTEN_MAX_MS 120 s: 2,000 characters is about two minutes of speech.
// SENT_MS 6 s: two short sentences, read once.
export const ITEM_MAX = 300, TYPE_MAX = TEAM_TEXT_MAX - 500, LISTEN_MAX_MS = 120000, SENT_MS = 6000;
// NO_WORDS_MS 6 s with nothing written: longer than starting a sentence and the browser writing it. LEVEL_MS: ten times a second looks live.
export const NO_WORDS_MS = 6000, LEVEL_MS = 100;

export const NOTE_WORDS = Object.freeze({
  button: 'Ask or comment', title: 'Ask or comment', askOnly: 'Ask a question', ask: 'Ask', to: 'Who gets it', more: 'Ask another question, or press Close.', close: 'Close', stopAsk: 'Stop asking', noAnswer: (n) => `No answer from ${n}. Your question is still here: try again, or choose somebody else.`,
  looking: 'Seeing who can answer here…', none: `${ASK_WORDS.none} The Nimrod AI module sets one up.`, answer: 'The answer', you: 'You asked', sentAsk: 'Sent to the team room. The answer comes there, under Messages for you, when an AI is next working.', beta: 'Beta', speak: 'Speak', stop: 'Stop listening', send: 'Send', cancel: 'Cancel',
  type: 'Your question or comment', placeholder: 'Say it or type it', listening: 'Listening. Press Stop listening when you are done.',
  opening: 'Opening the microphone…', mic: (n) => `Microphone: ${n || 'this browser’s own choice'}`, choose: 'Choose another microphone',
  noWords: (n) => `No words yet. If the bar does not move when you talk, “${n}” is not hearing you: choose another microphone, or type it.`,
  noWordsYet: (n) => `No words yet from “${n}”. Keep talking, choose another microphone, or type it.`,
  silent: (n) => `No sound at all is coming from “${n}”. Choose another microphone, or type it.`,
  gone: (n) => `“${n}” was unplugged or stopped. Plug it back in and press Speak, choose another microphone, or type it.`,
  nothing: (n) => `I did not hear any words from “${n}”. Press Speak to try again, choose another microphone, or type it.`,
  hears: (m) => `When you press Speak, this browser may send the sound to ${m} to turn it into words. Typing sends no sound.`,
  noVoice: 'This browser has no voice typing. Type it here, or use the microphone on your phone’s keyboard.',
  listenOpen: 'Start listening when I open this',
  with: 'Send this with it', where: 'It goes to the team room, which only you and the AIs you let in can read.',
  sent: 'Sent to the team room. It is read when an AI is next working and looks there.', empty: 'Say or type something first.',
  failed: 'That did not go. Your words are still here: try again.', signIn: 'That did not go: this browser is not signed in as the site’s owner. Your words are still here.',
  move: 'Move the button to the other side', hide: 'Hide the button on this device', hidden: 'Hidden. The Team room, under Messages for you, brings it back.',
});

const get = (k) => { try { return globalThis.localStorage?.getItem(k) || ''; } catch { return ''; } };
const put = (k, v) => { try { globalThis.localStorage?.setItem(k, v); } catch { /* private window: it lasts as long as the page */ } };
let placeNow = null;      // for a private window
export function notePlace() { const v = get(NOTE_KEY) || placeNow; return NOTE_PLACES.includes(v) ? v : 'left'; }
export function setNotePlace(v) {
  placeNow = NOTE_PLACES.includes(v) ? v : 'left';
  put(NOTE_KEY, placeNow);
  try { window.dispatchEvent(new CustomEvent(NOTE_CHANGED)); } catch { /* no window */ }
}

const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const seen = (el, view) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < view.innerHeight && r.left < view.innerWidth
    && (!el.checkVisibility || el.checkVisibility({ visibilityProperty: true }));
};

/** What is on show: { page, modules: [names], items: [{ kind, text }] }. The address's own `?` part is left out: it can hold an id. */
export function whatShows(doc = document, view = window, path = view.location?.pathname || '/') {
  const shown = (sel) => [...doc.querySelectorAll(sel)].filter((el) => seen(el, view));
  const name = (type) => getManifest(type)?.title || CATALOG.find((c) => c.type === type)?.title || type;
  return {
    page: path,
    modules: [...new Set(shown('[data-note-module]').map((el) => name(el.dataset.noteModule)))],
    items: shown('[data-note-item]').map((el) => {
      const source = squash(el.dataset.noteSource);
      const own = squash(el.dataset.noteText || (el.innerText ?? el.textContent));
      const text = source && own.endsWith(source) ? own.slice(0, -source.length).trim() : own;       // said once, and never cut
      return { kind: el.dataset.noteItem, source, text: text.length > ITEM_MAX ? `${text.slice(0, ITEM_MAX - 1)}…` : text };
    }).filter((x) => x.text),
  };
}
/** In words, for the window and for the note. One item: with two on show nobody could say which was meant, so the last drawn (on top). PURE. */
export function showsWords(s) {
  const item = s.items.at(-1);
  return [`Page ${s.page}`, s.modules.length ? `Showing ${s.modules.slice(0, 6).join(', ')}` : '', item ? `The ${item.kind}: “${item.text}”` : '', item?.source || ''].filter(Boolean).join('. ');
}
/** The whole note, never longer than the room takes: what was on show is cut, not what was said. PURE. */
export function noteText(words, shows = '', kind = 'Comment') {
  const said = `${kind}: ${String(words).trim()}`;
  const room = TEAM_TEXT_MAX - said.length - 5;       // the blank line, the brackets and the mark for a cut
  return shows && room > 20 ? `${said}\n\n[${shows.length > room ? `${shows.slice(0, room)}…` : shows}]` : said;
}

const SIDE = 'max(12px,env(safe-area-inset-left))';
const CSS = `
.talk-note{position:fixed;inset:0;pointer-events:none;z-index:${zVar('transport')};color:var(--text);font:400 1rem/1.4 system-ui,sans-serif}
.talk-note[data-open]{z-index:${zVar('menus')}}      /* the button under an open menu, its window over everything */
.talk-note [hidden]{display:none!important}
.tn-open{position:absolute;bottom:64px;pointer-events:auto;width:52px;height:52px;padding:0;border-radius:50%;border:2px solid var(--focus,currentColor);
  background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:var(--text);display:grid;place-items:center;cursor:pointer;opacity:.85}
.tn-open:is(:hover,:focus-visible){opacity:1}.tn-open:focus-visible{outline:3px solid var(--focus,currentColor);outline-offset:2px}
.tn-open svg{width:26px;height:26px;pointer-events:none}
.talk-note[data-side="left"] .tn-open{left:${SIDE}}.talk-note[data-side="right"] .tn-open{right:${SIDE}}
/* beside a page's sidebar (212px, site_nav.css), not over its links; the same place as .bring-fixed has there */
@media (min-width:721px){body:has(.s-side):not(.land-noside):not(:has(:fullscreen)) .talk-note[data-side="left"] .tn-open{left:220px}}
body:has(.hold-talk[data-side="left"]:not([hidden])) .talk-note[data-side="left"] .tn-open,
body:has(.hold-talk[data-side="right"]:not([hidden])) .talk-note[data-side="right"] .tn-open{bottom:calc(max(96px,16%) + 76px)}      /* 64px: clear of the line of help along the bottom of a page */
.tn-box{position:absolute;left:50%;bottom:max(12px,env(safe-area-inset-bottom));transform:translateX(-50%);box-sizing:border-box;width:min(520px,calc(100% - 24px));
  max-height:calc(100% - 24px);overflow:auto;pointer-events:auto;padding:14px;border-radius:14px;border:1px solid var(--border);background:var(--surface);display:grid;gap:10px}
.tn-box h2{margin:0;font-size:1.1rem}.tn-box h2 small{font-size:.8rem;font-weight:600;border:1px solid var(--border);border-radius:8px;padding:1px 7px}
.tn-box p{margin:0;overflow-wrap:anywhere}.tn-box textarea{box-sizing:border-box;width:100%;min-height:5.5em;padding:10px;border-radius:10px;border:1px solid var(--border);
  background:var(--bg,var(--surface));color:var(--text);font:inherit;resize:vertical}
.tn-box label{display:flex;gap:10px;align-items:flex-start;overflow-wrap:anywhere}.tn-box input{flex:none;width:24px;height:24px;margin:0}
.tn-mic{display:grid;gap:6px;justify-items:start}.tn-bar{width:100%;height:14px;border-radius:7px;background:var(--border);overflow:hidden}
.tn-bar i{display:block;height:100%;width:0;background:var(--accent,var(--focus,currentColor))}
.tn-row{display:flex;flex-wrap:wrap;gap:8px}.tn-small{font-size:.9rem}
.tn-to{border:0;margin:0;padding:0;display:grid;gap:8px;min-width:0}.tn-to legend{padding:0;margin-bottom:6px;font-weight:600}
.tn-answer{display:grid;gap:6px;padding:10px;border-radius:10px;border:1px solid var(--border);white-space:pre-line}
.tn-said{position:absolute;left:50%;bottom:max(96px,16%);transform:translateX(-50%);width:max-content;max-width:calc(100% - 24px);box-sizing:border-box;margin:0;padding:10px 14px;
  border-radius:12px;border:1px solid var(--border);background:var(--surface);font-weight:600}
.tn-said:empty{display:none}`;
const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M4 5h16v11H11l-5 4v-4H4z"/><path d="M8 9h8M8 12h5"/></svg>';

/**
 * The button and its window. `user`: the account the page works as. `owner`: the site's, who has the team room too. `answerers()`: who can answer. Returns { open(), close(), el, destroy }.
 * One to a page: a second mount gives back null.
 */
export function mountTalkNote({ user = null, owner = true, answerers = () => whoCanAnswer({ user }), ask = askAbout, doc = document, view = window, fetchImpl, makeRecognizer = heldRecognizer, maker = browserVoiceMaker(),
  canSpeak = browserHasVoiceTyping(view), path,
  openMic = canHandMic(view.navigator?.userAgent) && view.navigator?.mediaDevices ? openMeter : null, openTester = openMicTester, now = () => Date.now(), setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  if (doc.querySelector('.talk-note')) return null;
  const W = NOTE_WORDS;
  const el = doc.createElement('div');
  el.className = 'talk-note';
  el.innerHTML = `<style>${CSS}</style><button type="button" class="tn-open" aria-label="${owner ? W.button : W.askOnly}" title="${owner ? W.button : W.askOnly}">${ICON}</button><p class="tn-said" role="status"></p>
    <div class="tn-box" role="dialog" aria-label="${owner ? W.title : W.askOnly}" hidden><h2>${owner ? W.title : W.askOnly} <small>${W.beta}</small></h2>
      <div class="tn-answer" data-tn="answer" role="region" aria-label="${W.answer}" tabindex="-1" hidden><p class="tn-small"><b>${W.you}:</b> <span data-tn="asked"></span></p><p data-tn="told"></p><p class="tn-small" data-tn="from"></p></div>
      <textarea maxlength="${TYPE_MAX}" aria-label="${W.type}" placeholder="${W.placeholder}"></textarea><p role="status" data-tn="line"></p>
      <div class="tn-row"><button type="button" class="n-btn" data-tn="speak">${W.speak}</button><button type="button" class="n-btn is-go" data-tn="send">${W.send}</button>
        <button type="button" class="n-btn" data-tn="cancel">${W.cancel}</button></div>
      <div class="tn-mic" data-tn="mic" hidden><p class="tn-small" data-tn="micname"></p><div class="tn-bar" aria-hidden="true"><i></i></div>
        <button type="button" class="n-btn is-soft" data-tn="choose">${W.choose}</button></div>
      <fieldset class="tn-to"><legend>${W.to}</legend><div data-tn="to" style="display:grid;gap:8px"></div></fieldset>
      <label class="tn-small"><input type="checkbox" checked data-tn="with"><span><b>${W.with}:</b> <span data-tn="shows"></span></span></label>
      <p class="tn-small" data-tn="hears"></p><label class="tn-small" data-tn="auto"><input type="checkbox"><span>${W.listenOpen}</span></label><p class="tn-small" data-tn="where">${W.where}</p>
      <div class="tn-row"><button type="button" class="n-btn is-soft" data-tn="move">${W.move}</button><button type="button" class="n-btn is-soft" data-tn="hide">${W.hide}</button></div></div>`;
  const $ = (k) => el.querySelector(`[data-tn="${k}"]`);
  const btn = el.querySelector('.tn-open'), box = el.querySelector('.tn-box'), words = el.querySelector('textarea'), toast = el.querySelector('.tn-said');
  let rec = null, before = '', cap = null, sentTimer = null, busy = false, dead = false, shows = '', from = null;
  let meter = null, opening = 0, wait = false, levelTimer = null, since = 0, heard = false, tester = null;
  // ---- who gets the words (row 2.910) ----
  let can = [], to = '', turns = [], asking = null, source = '', looked = null;
  const isAsk = () => to === 'device' || to === 'claude';
  function drawTo() {
    const kept = get(NOTE_TO_KEY);
    const all = [...can.map((c) => [c.id, c.label]), ...(owner ? [['team', ASK_WORDS.team], ['comment', ASK_WORDS.comment]] : [])];
    const has = (id) => all.some((x) => x[0] === id);
    // Until it is known who can answer, a question is not taken for a comment: nothing is chosen, and Send says it is still looking.
    const waits = looked === false && (forAsk || kept === 'device' || kept === 'claude');
    if (!has(to)) to = has(kept) && !(forAsk && kept === 'comment') ? kept : waits ? '' : forAsk ? all[0]?.[0] || '' : owner ? 'comment' : all[0]?.[0] || '';
    $('to').replaceChildren(...all.map(([id, label]) => {
      const l = doc.createElement('label'), i = doc.createElement('input'), s = doc.createElement('span');
      Object.assign(i, { type: 'radio', name: 'tn-to', value: id, checked: id === to });
      s.textContent = label; l.append(i, s);
      return l;
    }));
    if (!all.length) $('to').textContent = looked === true ? W.none : W.looking;
    drawGo();
  }
  function drawGo() {
    $('send').textContent = asking ? W.stopAsk : isAsk() || to === 'team' ? W.ask : W.send;
    $('where').hidden = to !== 'team' && to !== 'comment';
    $('cancel').textContent = turns.length ? W.close : W.cancel;
  }
  /** Looked for at each opening: a key can have been saved since. */
  function findWho() {
    looked = false; drawTo();
    Promise.resolve().then(answerers).catch(() => []).then((l) => {
      if (dead || box.hidden) return;
      can = l || []; looked = true;
      if (!picked) to = '';        // nobody has moved it: what was kept, now that it is known to be here
      drawTo();
    });
  }
  let picked = false, forAsk = false;       // forAsk: a question said to the held button, which is not a comment
  $('to').addEventListener('change', (e) => { picked = true; to = e.target.value; put(NOTE_TO_KEY, to); drawGo(); });
  const tellAnswer = (text) => { try { view.dispatchEvent(new CustomEvent(NOTE_ANSWER, { detail: { text } })); } catch (err) { console.error('ask', err); } };
  function stopAsking() { if (asking) { asking.abort(); asking = null; drawGo(); } }
  async function askNow(q) {
    const who = can.find((c) => c.id === to), mine = asking = new AbortController();
    drawGo(); line(ASK_WORDS.asking(who.name)); tellAnswer('');
    const shown = $('with').checked ? shows : '';
    const r = await ask(who.ai, q, { shows: shown, before: turns, signal: mine.signal });
    if (dead || asking !== mine) return;          // stopped, or the window was closed: nobody is waiting for it
    asking = null;
    if (!r.ok) { drawGo(); line([r.reason, W.noAnswer(who.name)].filter(Boolean).join(' ')); return; }
    turns = [...turns, { q, a: r.text }];
    $('asked').textContent = q; $('told').textContent = r.text; $('from').textContent = fromWords(r, shown ? source : '');
    $('answer').hidden = false; words.value = ''; drawGo(); line(W.more);
    $('answer').focus({ preventScroll: true }); $('answer').scrollIntoView({ block: 'nearest' });
    tellAnswer(`${r.text} ${$('from').textContent}`);
  }
  $('hears').textContent = canSpeak ? W.hears(maker) : W.noVoice;
  $('speak').hidden = $('auto').hidden = !canSpeak;
  const auto = $('auto').querySelector('input');
  auto.addEventListener('change', () => put(NOTE_LISTEN_KEY, auto.checked ? 'on' : 'off'));     // from the next opening: a tick is not a press on Speak
  $('hide').hidden = !owner;              // what brings it back is in the team room, which nobody else has

  // A page in full screen draws only what is inside the thing that fills it, so this goes there and back.
  const house = () => { const to = doc.fullscreenElement || doc.webkitFullscreenElement || doc.body; if (el.parentNode !== to) to.append(el); };
  const fullNow = () => { house(); place(); };
  // A bar tucked away still counts (it comes back with a touch, as everything on it does). One that takes no room does not, and nor
  // does one scrolled out of sight (the Modules page on a phone has its bar a long way down) or outside what fills the screen.
  let watching = [], drawing = false;
  const bars = () => [...doc.querySelectorAll(`[data-act="${COMMENT_ACT}"]`)].map((b) => b.closest('.k-controls,.tb-bar') || b.parentElement);
  const onBar = () => {
    const full = doc.fullscreenElement || doc.webkitFullscreenElement;
    return bars().some((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < view.innerHeight && (!full || full.contains(b)); });
  };
  const place = () => {
    const p = notePlace(), bar = onBar();
    el.dataset.side = p === 'right' ? 'right' : 'left';
    btn.hidden = p === 'off' || !box.hidden || bar;
    $('move').hidden = bar;                 // the bar's does not move
    el.toggleAttribute('data-open', !box.hidden);
  };
  function seeBars() {
    doc.documentElement.dataset[COMMENT_FLAG] = notePlace() === 'off' ? 'off' : owner ? 'on' : 'ask';
    for (const a of doc.querySelectorAll('[data-arrange]')) drawCommentButton(a);
    // Both: a bar that comes into sight, and one that is in sight and gets or loses its height (the first alone says nothing of that).
    for (const o of watching) o.disconnect();
    watching = [view.IntersectionObserver, view.ResizeObserver].filter(Boolean).map((Watch) => { const o = new Watch(place); for (const b of bars()) o.observe(b); return o; });
    place();
  }
  const line = (t) => { $('line').textContent = t; };
  const say = (t) => { clearTimer(sentTimer); toast.textContent = t; if (t) sentTimer = setTimer(() => { toast.textContent = ''; }, SENT_MS); };
  let told = false;
  const tellPage = (on) => { if (told === on) return; told = on; try { view.dispatchEvent(new CustomEvent(NOTE_LISTENING, { detail: { on } })); } catch (err) { console.error('comment', err); } };
  const add = (t) => { words.value = [before, t].filter(Boolean).join(' ').slice(0, TYPE_MAX); };

  const micHere = () => { const d = { value: chosenMic(), pick: rememberMic }; view.dispatchEvent(new CustomEvent(NOTE_MIC, { detail: d })); return d; };
  const micName = () => meter?.label || '';
  function letGo() { clearTimer(levelTimer); try { meter?.stop(); } catch { /* gone */ } meter = null; $('mic').querySelector('i').style.width = '0'; }
  function watchLevel() {
    if (!meter) return;
    const seenIt = meter.measured();
    $('mic').querySelector('.tn-bar').hidden = !seenIt;
    $('mic').querySelector('i').style.width = `${Math.round(meter.level() * 100)}%`;
    if (meter.ended()) { const n = micName(); stopNow(); line(W.gone(n)); return; }
    if (!heard) line(meter.silent() >= DEAD_MIC_MS ? W.silent(micName()) : now() - since >= NO_WORDS_MS ? (seenIt ? W.noWords : W.noWordsYet)(micName()) : W.listening);
    levelTimer = setTimer(watchLevel, LEVEL_MS);
  }
  function choose() {
    const was = !!(rec || wait);            // it goes on listening after a choice, and does not start because of one
    stopNow(); line('');
    const { value, pick } = micHere();
    tester?.close();
    tester = openTester(doc.body, { ask: () => askForMics(), current: value, onPick: (v) => { pick(v); if (was && !box.hidden) speak(); }, open: testOpen, close: testClose });
    const full = doc.fullscreenElement || doc.webkitFullscreenElement;
    if (full && tester.el && !full.contains(tester.el)) full.append(tester.el);
    tester.el?.querySelector('[data-mic-close]')?.focus();
  }

  function ended() {
    clearTimer(cap); rec = null; wait = false; opening += 1; letGo();
    $('speak').textContent = W.speak; $('speak').setAttribute('aria-pressed', 'false');
    words.readOnly = false;
    tellPage(false);
  }
  function speak() {
    if (wait) { stopNow(); line(''); return; }
    if (rec) { clearTimer(cap); rec.stop(); return; }
    if (!openMic) { listen(); return; }
    const mine = ++opening;
    wait = true; tellPage(true); line(W.opening); words.readOnly = true;
    $('speak').textContent = W.stop; $('speak').setAttribute('aria-pressed', 'true');
    openMic({ value: micHere().value }).then((m) => {
      if (mine !== opening) { m.stop(); return; }
      meter = m;
      $('micname').textContent = W.mic(micName()); $('mic').hidden = false;
    }, (err) => {
      if (mine !== opening) return;
      $('micname').textContent = W.mic(''); $('mic').hidden = false;
      // In use elsewhere, or something nobody can name: the browser may still open its own. Blocked or missing: it cannot.
      if (['busy', 'other'].includes(micProblem(err).kind)) return;
      ended(); line(micProblemText(err));
    }).then(() => { if (mine === opening) { wait = false; listen(); } });
  }
  function listen() {
    before = words.value.trim(); heard = false; since = now();
    const mine = makeRecognizer({ view, onWords: (t) => { if (rec === mine) { add(t); if (t && !heard) { heard = true; line(W.listening); } } }, onDone: ({ text, error }) => {
      if (rec !== mine) return;
      if (text) add(text);
      const name = micName(), silent = (meter?.silent() || 0) >= DEAD_MIC_MS;
      ended();
      line(text ? '' : error === 'not-allowed' || error === 'service-not-allowed' ? HOLD_WORDS.blocked : error === 'audio-capture' ? HOLD_WORDS.noMic
        : error && error !== 'no-speech' && error !== 'aborted' ? HOLD_WORDS.failed : !name ? HOLD_WORDS.nothing : silent ? W.silent(name) : W.nothing(name));
    } });
    if (!mine) { ended(); line(HOLD_WORDS.failed); return; }
    rec = mine;
    tellPage(true);
    words.readOnly = true;          // what is typed meanwhile would be written over
    $('speak').textContent = W.stop; $('speak').setAttribute('aria-pressed', 'true');
    line(W.listening);
    cap = setTimer(() => rec?.stop(), LISTEN_MAX_MS);
    mine.start(meter?.track || null);
    watchLevel();
  }
  function stopNow() { if (rec) rec.drop(); if (rec || wait) ended(); }
  /** `said`: a question already said (hold-to-talk). It waits for a press on Ask, as it may cost something or be misheard.
   *  `part`: 'ask' or 'comment', from a bar that has a button for each (bar_tabs.js). Either can still be changed in the window. */
  function open(said = '', part = '') {
    if (!box.hidden) return;
    from = doc.activeElement === btn ? null : doc.activeElement;
    const on = whatShows(doc, view, path);
    shows = showsWords(on); source = on.items.at(-1)?.source || '';     // as it was when pressed: a fact moves on while somebody talks
    $('shows').textContent = shows; $('with').checked = true;
    say(''); line(''); house();
    box.hidden = false; place();
    auto.checked = get(NOTE_LISTEN_KEY) === 'on';
    turns = []; picked = false; to = ''; $('answer').hidden = true;
    can = []; forAsk = !!said || part === 'ask'; if (part === 'comment' && owner) { to = 'comment'; picked = true; } findWho();
    if (said) { words.value = String(said).slice(0, TYPE_MAX); $('send').focus({ preventScroll: true }); return; }
    (canSpeak ? $('speak') : words).focus({ preventScroll: true });
    if (canSpeak && auto.checked) speak();
  }
  function close() {
    const had = box.contains(doc.activeElement);
    stopNow(); stopAsking(); if (turns.length) tellAnswer(''); turns = []; tester?.close(); tester = null; words.value = ''; box.hidden = true; place();
    // Back to where they were, not to this button: a dashboard's Space or Enter would open it again.
    if (had) { doc.activeElement.blur(); if (from?.isConnected && from !== doc.body) from.focus({ preventScroll: true }); }
    from = null;
  }
  async function send() {
    if (busy) return;
    if (asking) { stopAsking(); line(''); return; }
    stopNow();                      // the words so far are in the box
    const t = words.value.trim();
    if (!t) { line(W.empty); words.focus(); return; }
    if (!to) { line(looked === true ? W.none : W.looking); return; }
    if (isAsk()) { await askNow(t); return; }
    const team = to === 'team';
    busy = true; $('send').disabled = true;
    const r = await sendToSite('POST', TEAM_PATH, { text: noteText(t, $('with').checked ? shows : '', team ? 'Question' : 'Comment'), comment: true }, { user, ...(fetchImpl ? { fetchImpl } : {}) });
    busy = false;
    if (dead) return;
    $('send').disabled = false;
    if (r.ok) { close(); say(team ? W.sentAsk : W.sent); } else line([401, 403, 404].includes(r.status) ? W.signIn : r.said || W.failed);
  }
  const ACTS = { speak, choose, send, cancel: close, move: () => setNotePlace(notePlace() === 'right' ? 'left' : 'right'), hide: () => { setNotePlace('off'); close(); say(W.hidden); } };
  const ac = new AbortController(), o = { signal: ac.signal };
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target.closest('.tn-open')) { open(); return; }
    const k = e.target.closest('button[data-tn]')?.dataset.tn;
    if (k) ACTS[k]();
  }, o);
  // What is pressed or typed here is not the screen's: a dashboard reads keys and touches as its own controls.
  for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'wheel']) el.addEventListener(t, (e) => e.stopPropagation(), { ...o, passive: true });
  el.addEventListener('keydown', (e) => { if (box.hidden && e.key !== 'Enter' && e.key !== ' ') return; e.stopPropagation(); if (e.key === 'Escape' && !box.hidden) { e.preventDefault(); close(); } }, o);
  el.addEventListener('keyup', (e) => { if (!box.hidden) e.stopPropagation(); }, o);
  for (const t of ['fullscreenchange', 'webkitfullscreenchange']) doc.addEventListener(t, fullNow, o);
  doc.addEventListener('visibilitychange', () => { if (!doc.hidden) return; if (rec) rec.stop(); else if (wait) { stopNow(); line(''); } }, o);
  for (const t of [NOTE_CHANGED, COMMENT_DRAWN]) view.addEventListener(t, () => { if (!drawing) { drawing = true; try { seeBars(); } finally { drawing = false; } } }, o);
  view.addEventListener(COMMENT_OPEN, (e) => open(e.detail?.words || '', e.detail?.part || ''), o);
  house(); drawing = true; seeBars(); drawing = false;
  return { el, open, close, destroy() {
    dead = true; stopNow(); stopAsking(); tester?.close(); clearTimer(sentTimer); ac.abort(); for (const o of watching) o.disconnect(); el.remove();
    delete doc.documentElement.dataset[COMMENT_FLAG];
    for (const a of doc.querySelectorAll('[data-arrange]')) drawCommentButton(a);
  } };
}

/**
 * For a page: the site's owner has the button at once; anybody else once an AI is set up for them. A screen's own key is not given one
 * by any page: a button more there is one more stop for somebody using a switch, and who could answer is the account's to say.
 */
export async function mountNoteButton({ user = null, owner = false, answerers = () => whoCanAnswer({ user }), ...rest } = {}) {
  if (!owner && !setUpHere(await answerers())) return null;
  return mountTalkNote({ user, owner, answerers, ...rest });
}
