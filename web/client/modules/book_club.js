// modules/book_club.js — BOOK CLUB: the books a club has read, what each is about, and "This also came up in ..." (row 2.715).
// The rules, and where topics come from, are argued in book_club.js.
//
// WHERE IT IS KEPT: the PERSON's own row (`makePersonState(personId, 'book-club')`), so the same books and notes are on every
// screen of theirs. FOR keeping notes only in a folder on one computer: they are what people said. AGAINST, and it wins as the
// default: notes written at a table are wanted at the next meeting, on whatever is there. They are text somebody chose to type.
// With no person known (signed out, a trial), the panel's own row, and it says so.
// A SWITCH walks everything there is to press: next / prev / select / back.

import { registerModule } from '../module.js';
import { sharedResearch } from '../research_load.js';
import { followPerson } from '../person_known.js';
import { askButton, listenForAsk, ASK_FIELD } from '../ask_more.js';
import { BOOKS_KEY, NOTES_MAX, TITLE_MAX, AUTHOR_MAX, TOPIC_MAX, cleanBooks, addBook, topicsFor, linksFor, packFor, topicKey } from '../book_club.js';

export const TYPE = 'book_club';
export const BOOK_CLUB_SETTINGS = [
  { key: 'showNotes', label: 'Show the earlier book’s notes', default: true, level: 'essential', onLabel: 'Yes', offLabel: 'No, only its name',
    note: 'Under “This also came up in”, what was written about that book.' },
  ASK_FIELD,
];
// Notes are saved a moment after typing stops: long enough not to send every letter, short enough that walking away loses nothing.
const SAVE_MS = 800;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STYLE = `
.bc{box-sizing:border-box;height:100%;overflow:auto;padding:14px 16px;color:var(--text);background:var(--see-box,var(--surface));font:inherit;line-height:1.45}
.bc h2{margin:0 0 4px;font-size:1.35em}.bc h3{margin:16px 0 6px;font-size:1.05em}.bc p{margin:4px 0}
.bc ul{list-style:none;margin:0;padding:0}.bc li{margin:0 0 10px}
.bc button{min-height:48px;padding:8px 16px;border-radius:12px;border:2px solid var(--see-line,var(--border));background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:var(--text);font:inherit;cursor:pointer}
.bc .bc-book{display:block;width:100%;text-align:left}
.bc input,.bc textarea{box-sizing:border-box;width:100%;min-height:48px;padding:8px 12px;border-radius:10px;border:2px solid var(--border);background:var(--bg);color:var(--text);font:inherit}
.bc textarea{min-height:7em;resize:vertical}
.bc-row{display:flex;flex-wrap:wrap;gap:10px;margin:8px 0}.bc-row label{flex:1 1 12em}
.bc-muted{color:var(--text-muted,var(--text))}
.bc .bc-topic{padding:10px 12px;border-radius:12px;border:2px solid var(--border)}
.bc-before{margin-top:6px;padding-left:12px;border-left:4px solid var(--accent)}
.bc-notes{white-space:pre-wrap;overflow-wrap:anywhere}
.bc [data-lit]{outline:4px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:2px}
.bc :focus-visible{outline:3px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:2px}
`;

registerModule(
  { type: TYPE, title: 'Book club', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'The books a club has read: what each is about, what was said, and which earlier book had the same topic.',
    settings: BOOK_CLUB_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let cfg = {};
    let books = [];
    let index = { items: [] };
    let open = '';               // the open book's id, '' for the list
    let sure = false;            // "Remove this book" pressed once
    let lit = -1;
    let row = null;              // the person's row, or null: the panel's own
    let offRow = () => {}, offWho = () => {}, offAsk = () => {}, offState = () => {};
    let dead = false;
    let saveT = null;
    let ready = false;           // the row has been read: nothing is written over a row nobody has seen
    let el = null;
    const store = () => row || state;
    const book = () => books.find((b) => b.id === open) || null;
    const typing = () => { const a = mount.ownerDocument.activeElement; return !!a && mount.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName); };

    function write() {
      clearTimeout(saveT); saveT = null;
      if (!ready) return;
      try { store()?.set?.({ books }); } catch (err) { console.error('book_club: save', err); }
    }
    function change(id, patch) { books = books.map((b) => (b.id === id ? { ...b, ...patch } : b)); }
    function follow(h) {
      offRow(); offRow = () => {};
      ready = false;
      if (!h) return;
      Promise.resolve().then(() => h.load?.()).catch(() => {}).then(() => {
        if (dead || store() !== h) return;
        ready = true; books = cleanBooks(h.get?.()); draw();
      });
      const off = h.subscribe?.(() => {
        if (dead || !ready || store() !== h || saveT) return;       // notes being typed win, and are saved in a moment
        const next = cleanBooks(h.get?.());
        if (JSON.stringify(next) === JSON.stringify(books)) return;
        books = next;
        if (open && !book()) open = '';
        if (!typing()) draw();                                      // never take a box away from under somebody's typing
      });
      if (typeof off === 'function') offRow = off;
    }

    function listHtml() {
      return `<h2>Book club</h2>
        ${books.length ? `<ul>${[...books].reverse().map((b) => {
          const n = topicsFor(index, b).length;
          return `<li><button type="button" class="bc-book" data-bc-open="${esc(b.id)}"><b>${esc(b.title)}</b>${b.author ? ` by ${esc(b.author)}` : ''}<br>
            <span class="bc-muted">${n === 1 ? '1 topic' : `${n} topics`}${b.notes.trim() ? ', with notes' : ''}</span></button></li>`;
        }).join('')}</ul>` : `<p data-bc-empty>${ready ? 'No books yet. Add the one the club is reading.' : 'Finding the books…'}</p>`}
        <h3>Add a book</h3>
        <div class="bc-row"><label>Its name <input type="text" data-bc-title maxlength="${TITLE_MAX}" autocomplete="off"></label>
          <label>Who wrote it (if you know) <input type="text" data-bc-author maxlength="${AUTHOR_MAX}" autocomplete="off"></label></div>
        <div class="bc-row"><button type="button" data-bc-add>Add it</button></div>
        <p role="status" data-bc-said></p>
        ${ready && !row ? '<p class="bc-muted" data-bc-here>Kept on this panel only, because this screen does not know whose books these are.</p>' : ''}`;
    }
    function beforeHtml(b) {
      return `<div class="bc-before" data-bc-before="${esc(b.id)}"><p>This also came up in <b>${esc(b.title)}</b>${b.author ? ` by ${esc(b.author)}` : ''}.</p>
        ${cfg.showNotes !== false && b.notes.trim() ? `<p class="bc-muted">What the club said about that one:</p><p class="bc-notes">${esc(b.notes.trim())}</p>` : ''}</div>`;
    }
    function bookHtml(b) {
      const links = linksFor(index, books, b.id);
      const pack = packFor(index, b);
      const src = pack?.sources?.[0];
      const topic = (t) => `<li class="bc-topic" data-bc-topic="${esc(topicKey(t.topic))}"><b>${esc(t.topic)}</b>${t.about ? `<p>${esc(t.about)}</p>` : ''}
        ${t.before.map(beforeHtml).join('')}
        ${t.own ? `<div class="bc-row"><button type="button" data-bc-untopic="${esc(topicKey(t.topic))}" aria-label="Take off the topic ${esc(t.topic)}">Take it off</button></div>` : ''}</li>`;
      return `<div class="bc-row"><button type="button" data-bc-back>All the books</button></div>
        <h2>${esc(b.title)}</h2>${b.author ? `<p>by ${esc(b.author)}</p>` : ''}${pack ? `<p>${esc(pack.text)}</p>` : ''}
        <h3>What it is about</h3>
        ${links.length ? `<ul>${links.map(topic).join('')}</ul>`
          : '<p class="bc-muted" data-bc-notopics>No topics yet. There is no checked list for this book, so add your own.</p>'}
        ${src ? `<p class="bc-muted" data-bc-source>From ${esc(src.publisher || src.title || 'a source')}</p>` : ''}
        <div class="bc-row"><label>Add a topic <input type="text" data-bc-topic-in maxlength="${TOPIC_MAX}" autocomplete="off"></label></div>
        <div class="bc-row"><button type="button" data-bc-topic-add>Add the topic</button></div>
        <h3><label for="bc-notes-${esc(b.id)}">What the club said</label></h3>
        <textarea id="bc-notes-${esc(b.id)}" data-bc-notes maxlength="${NOTES_MAX}">${esc(b.notes)}</textarea>
        <p role="status" data-bc-said></p>
        <div class="bc-row">${askButton(ctx, cfg).replace('>Ask for more<', '>Ask for questions about this book<')}
          <button type="button" data-bc-remove>${sure ? 'Yes, remove it and its notes' : 'Remove this book'}</button>${sure ? '<button type="button" data-bc-keep>Keep it</button>' : ''}</div>`;
    }
    const stops = () => [...el.querySelectorAll('button')];
    function light() {
      const s = stops();
      for (const b of s) b.removeAttribute('data-lit');
      if (lit < 0 || !s.length) return;
      lit = Math.min(lit, s.length - 1);
      s[lit].setAttribute('data-lit', '');
      s[lit].scrollIntoView?.({ block: 'nearest' });
    }
    function draw() {
      if (dead || !el) return;
      const b = book();
      el.innerHTML = b ? bookHtml(b) : listHtml();
      light();
    }
    function go(id) { if (saveT) write(); open = id; sure = false; if (lit >= 0) lit = 0; draw(); el.scrollTop = 0; }
    const newId = () => `b${Date.now().toString(36)}${Math.floor((ctx.rand || Math.random)() * 1296).toString(36)}`;
    const tell = (w) => { el.querySelector('[data-bc-said]').textContent = w; };

    function add() {
      if (!ready) { tell('Still finding the books. Try again in a moment.'); return; }
      const title = el.querySelector('[data-bc-title]').value, author = el.querySelector('[data-bc-author]').value;
      const r = addBook(books, { title, author }, newId());
      if (r.problem) { tell(r.problem); if (!r.book) el.querySelector('[data-bc-title]').focus(); return; }
      books = r.books; write(); go(r.book.id);
    }
    function addTopic() {
      const box = el.querySelector('[data-bc-topic-in]');
      const t = box.value.trim();
      const has = () => topicsFor(index, book()).some((x) => topicKey(x.topic) === topicKey(t));
      if (!topicKey(t)) { tell('Type the topic first.'); box.focus(); return; }
      if (has()) { tell(`“${t}” is there already.`); return; }
      change(open, { topics: [...book().topics, t] });
      books = cleanBooks({ books });
      if (!has()) { tell('That is as many topics as one book holds.'); return; }
      write(); draw(); el.querySelector('[data-bc-topic-in]')?.focus();
    }
    function onClick(e) {
      const t = e.target?.closest?.('button');
      if (!t || !el.contains(t)) return;
      const d = t.dataset;
      if (d.bcOpen) go(d.bcOpen);
      else if ('bcAdd' in d) add();
      else if ('bcBack' in d) go('');
      else if ('bcTopicAdd' in d) addTopic();
      else if (d.bcUntopic) { change(open, { topics: book().topics.filter((x) => topicKey(x) !== d.bcUntopic) }); write(); draw(); }
      else if ('bcRemove' in d) {
        if (!sure) { sure = true; draw(); el.querySelector('[data-bc-keep]')?.focus(); return; }
        books = books.filter((b) => b.id !== open); write(); go('');
      } else if ('bcKeep' in d) { sure = false; draw(); }
    }
    function onInput(e) {
      if (!e.target.matches?.('[data-bc-notes]')) return;
      change(open, { notes: e.target.value.slice(0, NOTES_MAX) });
      clearTimeout(saveT); saveT = setTimeout(write, SAVE_MS);
    }
    function onKey(e) {
      if (e.key !== 'Enter') return;
      if (e.target.matches?.('[data-bc-title],[data-bc-author]')) { e.preventDefault(); add(); }
      else if (e.target.matches?.('[data-bc-topic-in]')) { e.preventDefault(); addTopic(); }
    }
    function walk(d) { const n = stops().length; if (!n) return; lit = lit < 0 ? (d > 0 ? 0 : n - 1) : (lit + d + n) % n; light(); }

    return {
      init() {
        const doc = mount.ownerDocument;
        if (!doc.getElementById('book-club-style')) { const s = doc.createElement('style'); s.id = 'book-club-style'; s.textContent = STYLE; doc.head.append(s); }
        mount.innerHTML = '<div class="bc" data-book-club></div>';
        el = mount.firstElementChild;
        // The book the button is about goes into the form with it, so nobody types it twice.
        offAsk = listenForAsk(mount, typeof ctx.askMore === 'function' ? { askMore: (o) => {
          const b = book();
          return ctx.askMore({ ...o, ...(b ? { kind: 'book', text: b.title, author: b.author } : {}) });
        } } : {}, TYPE);
        el.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('keydown', onKey);
        el.addEventListener('focusout', () => { if (saveT) write(); });
        cfg = state?.get?.() || {};
        const off = state?.subscribe?.((s) => {
          const key = (c) => `${c.showNotes !== false}${c.showAsk !== false}`;
          const was = key(cfg); cfg = s || {};
          if (was !== key(cfg) && !typing()) draw();
        });
        if (typeof off === 'function') offState = off;
        offWho = followPerson(ctx, (pid) => {
          if (saveT) write();
          const old = row;
          row = null; books = []; open = '';
          try { row = pid && typeof ctx.makePersonState === 'function' ? ctx.makePersonState(pid, BOOKS_KEY) || null : null; } catch (err) { console.error('book_club: row', err); }
          try { old?.flush?.(); old?.destroy?.(); } catch { /* gone */ }
          follow(store());
          draw();
        });
        Promise.resolve(sharedResearch()).then((ix) => { if (!dead) { index = ix; if (!typing()) draw(); } }, () => {});
        bus.subscribe(`${TYPE}/next`, () => walk(1));
        bus.subscribe(`${TYPE}/prev`, () => walk(-1));
        bus.subscribe(`${TYPE}/select`, () => { if (lit < 0) walk(1); else stops()[lit]?.click(); });
        bus.subscribe(`${TYPE}/back`, () => { if (open) go(''); });
      },
      onResize() {},
      onHide() { if (saveT) write(); try { store()?.flush?.(); } catch { /* gone */ } },
      destroy() {
        if (saveT) write();
        dead = true;
        offAsk(); offState(); offRow();
        try { offWho(); } catch { /* gone */ }
        try { row?.flush?.(); row?.destroy?.(); } catch { /* gone */ }
        row = null;
      },
      __probe: () => ({ books: books.length, open, kept: row ? 'person' : 'panel' }),
    };
  },
);
