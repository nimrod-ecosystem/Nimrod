// phone_note.js — A NOTE RECORDED ON THE PHONE ABOUT WHAT THE TV IS SHOWING (row 2.795, beta). A row on the phone remote (phone_bar.js).
//
// Mike, 2026-12-30: "maybe even just have like the record button there ... somewhere on the trackpad on my phone", recording "into the
// phone's microphone", so "I can just go through all the modules and review them and just kind of talk casually".
//
// CHECKED FIRST: talk_note.js is the same note for a page in front of somebody. Its window covers the page, stops at the first pause on a
// phone, and names the page it is on, which here is the remote. So this is a row that leaves the trackpad usable, goes on through pauses,
// and asks the TV what it shows. The rest is shared: the recogniser (hold_to_talk.js), the note's shape and the team room's limit
// (talk_note.js), what is on show (talk_note.js on the TV, over the drive link), and the sending (site_feed.js).
//
// ONLY THE SITE'S OWNER HAS IT, as with the comment button: the server refuses anybody else's post to the team room.
//
// IT KEEPS WORDS, NOT SOUND, and it listens only between a press on Record and a press on Stop. While it does, the row is outlined, says
// Recording, and counts. Nothing is sent without a press: "Stop and send", or "Stop" to read it over first. It stops by itself, keeping
// the words and sending nothing, when:
//   QUIET_MS 60 s   nothing was heard. A look at a new panel is quiet for some seconds; a phone put down and forgotten is quiet for good.
//   the page is hidden, the note is as long as the team room takes (TYPE_MAX), or the browser will not listen.
//
// A PHONE'S VOICE TYPING ENDS AT A PAUSE, so it is started again (AGAIN_MS 250, a breath, so an engine still closing is not asked twice).
// Ending SHORT_TRIES 3 times running within SHORT_MS 1 s, with no words, is an engine that is not working, and that is said.
//
// WHAT THE TV SHOWS is asked for at Record, and LOOK_MS 1200 after anything changes there (a new dashboard takes about that long to draw).
// Each new answer is kept with the last few words said before it, so a long note says which part was about what.

import { heldRecognizer, HOLD_WORDS } from './hold_to_talk.js';
import { browserHasVoiceTyping, browserVoiceMaker } from './nimrod_helper.js';
import { noteText, NOTE_WORDS, TYPE_MAX, SENT_MS } from './talk_note.js';
import { TEAM_PATH } from './team_room.js';
import { sendToSite } from './site_feed.js';

export const QUIET_MS = 60000, AGAIN_MS = 250, SHORT_MS = 1000, SHORT_TRIES = 3, LOOK_MS = 1200;
const TICK_MS = 500;              // the clock on show: seconds, never a whole one late
const AFTER_WORDS = 4;            // enough of what was said to find the place in the note

export const PHONE_NOTE_WORDS = Object.freeze({
  record: 'Record a note', write: 'Write a note', more: 'Record more', stop: 'Stop', stopSend: 'Stop and send', send: 'Send', drop: 'Throw away',
  hears: (m) => `Uses this phone’s microphone. While it records, this browser may send the sound to ${m} to turn it into words.`,
  noVoice: 'This browser has no voice typing. Type it, or use the microphone on the phone’s keyboard.',
  on: (t) => `Recording ${t}`, words: 'Your note', about: 'On the TV', with: 'Send what the TV was showing with it',
  quiet: 'It stopped, because nothing was heard for a minute. Your words are here.', full: 'It stopped, because the note is as long as it can be. Send it, and record another.',
  hidden: 'It stopped when you left this page. Your words are here.', ended: 'The phone stopped listening. Press Record more to go on.',
  nothing: 'No words were heard. Try again, or type it.', sending: 'Sending…',
});
const FATAL = { 'not-allowed': HOLD_WORDS.blocked, 'service-not-allowed': HOLD_WORDS.blocked, 'audio-capture': HOLD_WORDS.noMic, 'language-not-supported': HOLD_WORDS.failed };

/** What the TV showed, in order, for the note. `seen`: [{ words, after }]. PURE. */
export function showsLine(seen) {
  return seen.map((s, i) => (i ? `Then${s.after ? ` (after “${s.after}”)` : ''}: ${s.words}` : `From the phone. On the TV: ${s.words}`).replace(/[.\s]*$/, '.')).join(' ');
}
export const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** The row, in `host`. `ask()`: a promise of what the TV shows, in words ('' for nothing known). Returns { changed(), state(), destroy() }. */
export function mountPhoneNote(host, { ask = async () => '', user = null, fetchImpl, makeRecognizer = heldRecognizer, canSpeak = browserHasVoiceTyping(), maker = browserVoiceMaker(),
  now = () => Date.now(), later = (f, ms) => setTimeout(f, ms), cancel = (h) => clearTimeout(h), doc = document } = {}) {
  const W = PHONE_NOTE_WORDS;
  // idle -> recording -> review -> sending -> idle
  let state = 'idle', rec = null, kept = '', live = '', seen = [], began = 0, heardAt = 0, startedAt = 0, short = 0, then = '', said = '', gone = false;
  let ticker = null, again = null, looking = null, toast = null, turn = 0;
  host.classList.add('pb-note');
  host.innerHTML = `<div class="pb-note-top"><button type="button" class="n-btn is-page" data-n="record"></button><p class="pb-hears" data-n="hears"></p></div>
    <p class="pb-rec" data-n="rec"><i aria-hidden="true"></i><span></span></p><p role="status" data-n="line"></p>
    <textarea rows="2" maxlength="${TYPE_MAX}" aria-label="${W.words}" data-n="words"></textarea><p class="pb-about" data-n="about"></p>
    <label class="pb-with" data-n="withrow"><input type="checkbox" checked data-n="with"><span>${W.with}</span></label>
    <div class="pb-note-keys" data-n="keys"><button type="button" class="n-btn is-page is-go" data-n="stopsend">${W.stopSend}</button><button type="button" class="n-btn is-page" data-n="stop">${W.stop}</button>
      <button type="button" class="n-btn is-page is-go" data-n="send">${W.send}</button><button type="button" class="n-btn is-page" data-n="more">${W.more}</button><button type="button" class="n-btn is-page" data-n="drop">${W.drop}</button></div>`;
  const $ = (k) => host.querySelector(`[data-n="${k}"]`), box = $('words');
  $('record').textContent = canSpeak ? W.record : W.write;
  $('hears').textContent = canSpeak ? W.hears(maker) : W.noVoice;
  const join = (...a) => a.map((s) => s.trim()).filter(Boolean).join(' ').slice(0, TYPE_MAX);

  function draw() {
    if (gone) return;
    const on = state === 'recording', open = state !== 'idle', busy = state === 'sending';
    host.dataset.state = state;
    host.querySelector('.pb-note-top').hidden = open;
    $('rec').hidden = !on;
    if (on) { const t = W.on(clock(now() - began)), s = $('rec').querySelector('span'); if (s.textContent !== t) s.textContent = t; }
    if ($('line').textContent !== said) $('line').textContent = said;
    box.hidden = $('keys').hidden = !open;
    box.readOnly = on || busy;
    if (on) { box.value = join(kept, live); box.scrollTop = box.scrollHeight; }
    $('about').hidden = !open || !seen.length;
    $('about').textContent = seen.length ? `${W.about}: ${seen.at(-1).words}` : '';
    $('withrow').hidden = state !== 'review' || !seen.length;
    for (const [k, shown] of [['stopsend', on], ['stop', on], ['send', !on], ['more', !on && canSpeak], ['drop', !on]]) { $(k).hidden = !shown; $(k).disabled = busy; }
  }

  // ---- what the TV shows ----
  async function look() {
    const mine = turn, after = join(kept, live).split(' ').slice(-AFTER_WORDS).join(' ');
    let words = '';
    try { words = String(await ask() || ''); } catch (err) { console.error('phone note: what the TV shows', err); }
    if (gone || mine !== turn || !words || words === seen.at(-1)?.words) return;
    seen.push({ words, after: seen.length ? after : '' });
    draw();
  }
  /** Something changed on the TV, or was pressed there: asked once it has settled, and only while recording. */
  function changed() { if (state !== 'recording') return; cancel(looking); looking = later(() => { if (state === 'recording') look(); }, LOOK_MS); }

  // ---- listening ----
  function listen() {
    again = null; live = ''; startedAt = now();
    const mine = makeRecognizer({
      onWords: (t) => { if (rec !== mine || t === live) return; live = t; heardAt = now(); draw(); if (join(kept, live).length >= TYPE_MAX) stop('', W.full); },
      onDone: ({ text, error }) => {
        if (rec !== mine) return;
        rec = null; if (text && text !== live) heardAt = now();
        kept = join(kept, text || live); live = '';
        if (then) { finish(); return; }
        short = !text && now() - startedAt < SHORT_MS ? short + 1 : 0;
        if (FATAL[error]) { then = 'read'; said = kept ? W.ended : FATAL[error]; finish(); return; }
        if (short >= SHORT_TRIES) { then = 'read'; said = kept ? W.ended : HOLD_WORDS.failed; finish(); return; }
        again = later(listen, AGAIN_MS);
        draw();
      },
    });
    if (!mine) { then = 'read'; said = HOLD_WORDS.failed; finish(); return; }
    rec = mine;
    mine.start();
  }
  function tick() {
    if (state !== 'recording') return;
    if (now() - heardAt >= QUIET_MS) stop('', W.quiet);
    draw();
    if (state === 'recording') ticker = later(tick, TICK_MS);
  }
  function record() {
    if (state === 'recording' || state === 'sending') return;
    cancel(toast); said = '';
    if (state === 'idle') { seen = []; kept = ''; box.value = ''; $('with').checked = true; turn += 1; } else kept = box.value.trim();
    live = ''; then = ''; short = 0; began = heardAt = now();
    look();
    if (!canSpeak) { state = 'review'; draw(); box.focus(); return; }
    state = 'recording';
    listen(); draw();
    if (state === 'recording') ticker = later(tick, TICK_MS);
  }
  /** `how`: 'send' sends once the last words are in; '' keeps them to read. `why` is said beside them. */
  function stop(how = '', why = '') {
    if (state !== 'recording' || then) return;
    then = how || 'read'; said = why;
    cancel(again); again = null;
    if (rec) rec.stop(); else finish();
  }
  function finish() {
    cancel(ticker); cancel(again); cancel(looking); again = null;
    const send = then === 'send'; then = ''; live = '';
    box.value = kept; state = 'review';
    if (!kept && !said) said = W.nothing;
    draw();
    if (send && kept) post();
  }
  async function post() {
    const words = box.value.trim();
    if (!words) { said = NOTE_WORDS.empty; draw(); return; }
    state = 'sending'; said = W.sending; draw();
    const r = await sendToSite('POST', TEAM_PATH, { text: noteText(words, $('with').checked ? showsLine(seen) : '') }, { user, ...(fetchImpl ? { fetchImpl } : {}) });
    if (gone) return;
    if (!r.ok) { state = 'review'; said = [401, 403, 404].includes(r.status) ? NOTE_WORDS.signIn : r.said || NOTE_WORDS.failed; draw(); return; }
    clear(NOTE_WORDS.sent);
    toast = later(() => { if (state === 'idle') { said = ''; draw(); } }, SENT_MS);
  }
  function clear(line = '') { state = 'idle'; turn += 1; seen = []; kept = ''; box.value = ''; said = line; draw(); }

  const ACTS = { record, more: record, stop: () => stop(), stopsend: () => stop('send'), send: post, drop: () => clear() };
  const ac = new AbortController();
  host.addEventListener('click', (e) => { const k = e.target instanceof Element ? e.target.closest('button[data-n]')?.dataset.n : ''; if (k) ACTS[k](); }, { signal: ac.signal });
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) stop('', W.hidden); }, { signal: ac.signal });
  draw();
  return { changed, state: () => state, destroy() {
    if (gone) return;
    gone = true; ac.abort();
    for (const h of [ticker, again, looking, toast]) cancel(h);
    const r = rec; rec = null; r?.drop();
    host.innerHTML = '';
  } };
}
