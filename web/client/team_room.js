// team_room.js — THE TEAM ROOM (row 2.731): short posts between the site's owner and the AIs working on the site, shown
// under the conversations in "Messages for you". The rules, and who may see it, are web/server/team_room.py.
//
// CHECKED FIRST: chat.js is a conversation between two people, picked from a list, each with an unread count. A room has one
// thread, many writers with their names, and people asking to come in. It wears chat.js's look (chat.css) and reads and sends
// through the same site_feed.js.
//
// IT IS ASKED FOR ONLY WHEN /api/me SAYS THIS IS THE SITE'S OWNER, so nobody else's page asks, or shows a trace of it. That
// is only what is drawn: the server decides again on every request, and a screen's key alone is refused.
//
// NOT LIVE TALK, and the empty room says so: an AI reads this when it is working.

import { createSiteFeed, sendToSite } from './site_feed.js';
import { ownerFrom } from './site_defaults.js';
import { TEAM_CHARACTERS } from './ai_characters.js';
import { avatarHtml } from './avatar_display.js';
import { whenOf, whenWords } from './modules/note.js';
import { NUDGE_PATH, NUDGE_WORDS, nudgeLink, nudgePressed, readChats } from './nudge.js';

export const TEAM_PATH = '/api/team';
export const TEAM_HASH = '#team-room';
export const TEAM_TEXT_MAX = 2000;      // = team_room.py TEXT_MAX, which says why
export const TEAM_WORDS = Object.freeze({
  title: 'Team room', beta: 'Beta', none: 'No posts yet. An AI reads this when it is working, so an answer can take a while.',
  type: 'Write to the team', send: 'Send', earlier: 'Show earlier posts', you: 'You', gone: 'A post your computer has saved leaves the site a day later. One that is not saved goes after 30 days.',
  asks: (n) => `${n} asks to join the room.`, asksMany: (n) => `The computer ${n} asks to join the room. A yes lets in every AI on it, each under a name it gives itself.`, links: 'Let all your AIs in at once', letIn: (n) => `Let ${n} in`, no: (n) => `Say no to ${n}`,
  meet: 'Meet the team', hideMeet: 'Hide the team',
  who: 'Who is in the room', hideWho: 'Hide who is in the room', nobody: 'No AI is in the room yet.',
  out: (n) => `Take ${n} out`, sure: (n) => `Press again to take ${n} out`,
  office: 'Open the AI office',
  wake: 'Send and wake Relay', rung: 'Sent, and Relay is awake. An answer can take a few minutes.',
  // Said beside the button, before the press (row 2.748): it is not the conversation in the project, it is not quick, and it is not free.
  wakeNote: 'Relay’s answer takes minutes. It comes from a separate run, not from your conversation in the project, and each one uses some of your Claude plan.',
  notRung: 'Sent, but Relay could not be woken just now. If it cannot wait, write in the project instead.',
  makeKey: (n) => `Make a room key for ${n}`, keyOnce: (n) => `${n}’s key. Copy it now: it is shown only this once. It opens this room and nothing else.`,
  comment: (on) => `Comment button on this device: ${on ? 'on' : 'off'}`,
  failed: 'That did not go. Your words are still here: try again.', lost: 'The team room could not be read just now.',
});

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Show the room in `host`, which stays hidden unless this is the site's owner. */
export function mountTeamRoom(host, { user = null, news = null, onDrawn = null, fetchImpl, meet: showTeam = false, copy } = {}) {
  const opts = { user, ...(fetchImpl ? { fetchImpl } : {}) };
  const ac = new AbortController();
  let rows = [], members = [], more = false, said = '', busy = false, dead = false, drawn = '', who = false, arm = '', feed = null, bell = false, made = null, came = false;
  // THE TEAM'S PROFILES (ai_characters.js TEAM_CHARACTERS; the Profile panel shows the same ones). A face is drawn once: its
  // markup is new each time it is made, and the room is only redrawn when something changed. 64px: a face beside two lines.
  let notes = null;                                           // the comment button's own choices (talk_note.js), once loaded
  let meet = showTeam === true, chats = {}, setting = '';     // `setting`: whose chat is being typed in
  let beside = { id: '', text: '' };                          // said beside one AI: the room's own line is out of sight from down there
  const drawnFaces = new Map();
  const bigFace = (c) => drawnFaces.get(c.id) || drawnFaces.set(c.id, avatarHtml({ show: 'drawn', drawn: c.avatar.drawn }, { size: '64px', animate: false, context: { othersShow: true } })).get(c.id);
  // NUDGE (nudge.js): beside each one, once the owner has said where its chat is.
  const nudge = (c) => `<div class="cv-quick">${nudgeLink(c, chats, 'class="cv-btn is-go" data-pp-stop data-pp-act="chat"')}`
    + `${btn('chat', chats[c.id] ? NUDGE_WORDS.change(c.name) : NUDGE_WORDS.setUp(c.name), c.id)}</div>`
    + (setting === c.id ? `<label class="cv-note">${esc(NUDGE_WORDS.link(c.name))}<input class="cv-text" style="width:100%;box-sizing:border-box" type="url" data-tr-chat autocomplete="off"></label>`
      + `<p class="cv-note">${esc(NUDGE_WORDS.how)}</p><div class="cv-quick">${btn('chat-save', NUDGE_WORDS.save, c.id, 'is-go')}${btn('chat', NUDGE_WORDS.close, c.id)}</div>` : '')
    + (beside.id === c.id && beside.text ? `<p class="cv-said" role="status" data-tr-beside>${esc(beside.text)}</p>` : '');
  const profiles = () => `<p class="cv-note">${esc(NUDGE_WORDS.say)}</p>` + TEAM_CHARACTERS.map((c) => `<div class="cv-top" style="flex-wrap:nowrap;align-items:flex-start;width:100%" data-tr-profile="${esc(c.id)}">`
    + `${bigFace(c)}<div style="min-width:0;flex:1"><b class="cv-name">${esc(c.name)}</b> <small>${esc(c.pronouns)}</small><p class="cv-note">${esc(c.goodAt)}</p>${nudge(c)}</div></div>`).join('');
  // A face beside a post, when the name on it is one of the profiles. Drawn once for each post, for the same reason. 32px: two
  // lines of its words. An AI with no profile yet has its name alone. The name is the server's (team_room.py rule 4), and
  // a face is only what goes with that name: it proves no more than the name does.
  const faces = new Map();
  const faceOf = (p) => {
    if (p.kind !== 'ai') return '';
    if (!faces.has(p.id)) {
      const c = TEAM_CHARACTERS.find((x) => x.name.toLowerCase() === String(p.from).toLowerCase());
      if (!c) return '';
      faces.set(p.id, `<span class="cv-face" aria-hidden="true">${avatarHtml({ show: 'drawn', drawn: c.avatar.drawn }, { size: '32px', animate: false, context: { othersShow: true } })}</span>`);
    }
    return faces.get(p.id);
  };
  host.hidden = true;
  const href = new URL('./chat.css', import.meta.url).href;
  const btn = (act, words, id = '', cls = '') => `<button type="button" class="cv-btn ${cls}" data-pp-stop data-pp-act="chat" data-tr-act="${act}" data-id="${esc(id)}">${esc(words)}</button>`;
  const $ = (k) => host.querySelector(`[data-tr-${k}]`);

  function draw() {
    if (dead || !$('log')) return;
    const asking = members.filter((m) => !m.in), inside = members.filter((m) => m.in);
    const top = `<b class="cv-name">${TEAM_WORDS.title}</b> <span class="cv-new">${TEAM_WORDS.beta}</span>`
      + asking.map((m) => `<div><p class="cv-note">${esc((m.many ? TEAM_WORDS.asksMany : TEAM_WORDS.asks)(m.name))}</p>${btn('in', TEAM_WORDS.letIn(m.name), m.id, 'is-go')} ${btn('no', TEAM_WORDS.no(m.name), m.id)}</div>`).join('');
    const log = (more ? btn('earlier', TEAM_WORDS.earlier) : '')
      + (rows.length ? rows.map((p) => `<p class="cv-msg${p.mine ? ' is-mine' : ''}"><span class="cv-who">${faceOf(p)}${p.mine ? TEAM_WORDS.you : esc(p.from)}</span>`
        + `<span class="cv-words">${esc(p.text)}</span><small>${esc(whenWords(whenOf({ created_at: p.at })))}</small></p>`).join('') : `<p class="cv-note">${TEAM_WORDS.none}</p>`);
    // An AI that runs in a cloud has no program here to ask for it (ai_characters.js `away`): the owner makes its key.
    const keyless = TEAM_CHARACTERS.filter((c) => c.away && !members.some((m) => m.name.toLowerCase() === c.name.toLowerCase()));
    const foot = (bell ? btn('wake', TEAM_WORDS.wake, '', 'is-go') + `<p class="cv-note" data-tr-wake-note>${TEAM_WORDS.wakeNote}</p>` : '') + (meet ? profiles() : '') + btn('meet', meet ? TEAM_WORDS.hideMeet : TEAM_WORDS.meet) + btn('who', who ? TEAM_WORDS.hideWho : TEAM_WORDS.who)
      + (who ? (inside.length ? inside.map((m) => btn('out', arm === m.id ? TEAM_WORDS.sure(m.name) : TEAM_WORDS.out(m.name), m.id)).join('') : `<p class="cv-note">${TEAM_WORDS.nobody}</p>`)
        + (made ? `<label class="cv-note">${esc(TEAM_WORDS.keyOnce(made.name))}<input class="cv-text" style="width:100%" readonly value="${esc(made.key)}"></label>` : '')
        + keyless.map((c) => btn('key', TEAM_WORDS.makeKey(c.name), c.name)).join('')
        + `<p class="cv-note">${TEAM_WORDS.gone}</p>` : '')
      + (notes ? btn('comment', TEAM_WORDS.comment(notes.notePlace() !== 'off')) : '')
      + `<a class="cv-btn" data-pp-stop data-pp-act="chat" href="/modules?m=ai_office">${TEAM_WORDS.office}</a><a class="cv-btn" data-pp-stop data-pp-act="chat" href="/handoffs.html#team-room">${TEAM_WORDS.links}</a>`;
    const now = JSON.stringify([top, log, foot]);
    if (now !== drawn) {
      drawn = now;
      const box = $('log'), atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 40;     // about a line, as chat.js
      const on = host.contains(host.ownerDocument.activeElement) ? host.ownerDocument.activeElement.dataset : null;
      const typing = on && 'trChat' in on;
      const from = on?.trAct ? [on.trAct, on.id || ''] : null;
      const typed = $('chat')?.value;
      $('top').innerHTML = top; box.innerHTML = log; $('foot').innerHTML = foot;
      if ($('chat')) { $('chat').value = typed ?? chats[setting] ?? ''; if (typing) $('chat').focus({ preventScroll: true }); }
      if (atEnd) box.scrollTop = box.scrollHeight;
      if (from) [...host.querySelectorAll('[data-tr-act]')].find((b) => b.dataset.trAct === from[0] && (b.dataset.id || '') === from[1])?.focus({ preventScroll: true });
      onDrawn?.();
    }
    $('said').textContent = said;
  }
  function take(body, before) {
    const fresh = Array.isArray(body?.posts) ? body.posts : [];
    const ids = new Set(fresh.map((p) => p.id));
    const kept = rows.filter((p) => !ids.has(p.id));
    // More was written than one page holds since the last read: start from the newest page; "earlier" brings the rest.
    const gap = !before && kept.length && fresh.length && kept.at(-1).id < fresh[0].id && body.more;
    rows = gap ? fresh : [...kept, ...fresh].sort((a, b) => a.id - b.id);
    if (before || gap || !kept.length) more = !!body?.more;
    if (Array.isArray(body?.members)) { members = body.members; bell = body.bell === true; }
    if (said === TEAM_WORDS.lost) said = '';
    draw();
  }
  async function act(method, path) {
    const r = await sendToSite(method, `${TEAM_PATH}/members/${path}`, undefined, opts);
    if (dead) return;
    said = r.ok ? '' : (r.said || TEAM_WORDS.lost);
    draw();
    feed.read();
  }
  async function send(words, wake = false) {
    const t = String(words || '').trim();
    if (!t || busy) return false;
    busy = true; said = '';
    const r = await sendToSite('POST', TEAM_PATH, { text: t, ...(wake ? { wake } : {}) }, opts);
    busy = false;
    if (dead) return r.ok;
    if (r.ok) { if (wake) said = r.body?.bell === 'rung' ? TEAM_WORDS.rung : TEAM_WORDS.notRung; take({ posts: [r.body] }); if ($('text').value.trim() === t) $('text').value = ''; $('log').scrollTop = $('log').scrollHeight; }
    else { said = r.said || TEAM_WORDS.failed; draw(); }
    return r.ok;
  }
  async function saveChat(id) {
    const r = await sendToSite('PUT', `${NUDGE_PATH}/${encodeURIComponent(id)}`, { url: $('chat')?.value || '' }, opts);
    if (dead) return;
    beside = { id, text: r.ok ? '' : r.said || TEAM_WORDS.failed };
    if (r.ok) { chats = r.body?.chats || {}; setting = ''; }
    draw();
  }
  async function press(b) {
    const { trAct: what, id } = b.dataset;
    const was = arm; arm = '';
    if (what === 'send' || what === 'wake') return send($('text').value, what === 'wake');
    if (what === 'key') {
      const r = await sendToSite('POST', `${TEAM_PATH}/keys`, { name: id }, opts);
      if (dead) return undefined;
      if (r.ok) made = r.body; else said = r.said || TEAM_WORDS.lost;
      draw();
      return feed.read();
    }
    if (what === 'in') return act('POST', `${encodeURIComponent(id)}/let-in`);
    if (what === 'no' || (what === 'out' && was === id)) return act('DELETE', encodeURIComponent(id));
    if (what === 'out') arm = id;
    if (what === 'comment' && notes) { notes.setNotePlace(notes.notePlace() === 'off' ? 'left' : 'off'); return undefined; }      // it says so, and this draws again
    if (what === 'who') { who = !who; made = null; }
    if (what === 'meet') { meet = !meet; setting = ''; }
    if (what === 'chat') { beside = { id: '', text: '' }; setting = setting === id ? '' : id; draw(); $('chat')?.focus(); return undefined; }
    if (what === 'chat-save') return saveChat(id);
    if (what === 'earlier' && rows.length) {
      const r = await sendToSite('GET', `${TEAM_PATH}?before=${rows[0].id}`, undefined, opts);
      if (dead) return undefined;
      if (r.ok) return take(r.body, true);
      said = TEAM_WORDS.lost;
    }
    return draw();
  }
  async function start() {
    const me = await sendToSite('GET', '/api/me', undefined, opts);
    if (dead || !me.ok || !ownerFrom(me.body)) return;
    host.innerHTML = `<link rel="stylesheet" href="${esc(href)}"><div class="cv" data-pp-card="team"><div class="cv-top" data-tr-top></div>
      <div class="cv-log" data-tr-log role="log" aria-live="polite" aria-label="${TEAM_WORDS.title}" tabindex="0"></div><p class="cv-said" data-tr-said role="status"></p>
      <form class="cv-form" data-tr-form><textarea class="cv-text" data-tr-text rows="2" maxlength="${TEAM_TEXT_MAX}" aria-label="${TEAM_WORDS.type}"
        placeholder="${TEAM_WORDS.type}"></textarea>${btn('send', TEAM_WORDS.send, '', 'is-go')}</form><div class="cv-quick" data-tr-foot></div></div>`;
    host.addEventListener('click', (e) => {
      if (e.target instanceof Element && e.target.closest('[data-nudge]')) {
        const id = e.target.closest('[data-tr-profile]')?.dataset.trProfile || '';
        e.stopPropagation(); nudgePressed(e, (text) => { if (!dead) { beside = { id, text }; draw(); } }, copy); return;
      }
      const b = e.target instanceof Element ? e.target.closest('[data-tr-act]') : null;
      if (!b) return;
      e.preventDefault(); e.stopPropagation();        // the page around it does not also act on the press
      press(b);
    }, { signal: ac.signal });
    host.addEventListener('keydown', (e) => {
      if (!(e.target instanceof Element) || !e.target.matches('[data-tr-chat]')) return;
      e.stopPropagation();
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); saveChat(setting); }
    }, { signal: ac.signal });
    // Enter sends, Shift and Enter is a new line; and a key typed here is not the screen's. As chat.js.
    $('text').addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send($('text').value); }
    }, { signal: ac.signal });
    $('form').addEventListener('submit', (e) => { e.preventDefault(); send($('text').value); }, { signal: ac.signal });
    feed = createSiteFeed({ ...opts, news, url: () => TEAM_PATH, path: () => TEAM_PATH,
      onData: (d) => {
        host.hidden = false; take(d);
        // The AI office's link lands here (modules/ai_office.js): the room is drawn after the page is, so it brings itself into view, once.
        if (!came && globalThis.location?.hash === TEAM_HASH) { came = true; host.scrollIntoView({ block: 'center' }); }
      },
      // No longer the owner here (signed out, or another login): the room goes, and nothing keeps asking.
      onFail: (status) => { if ([401, 403, 404].includes(status)) { host.hidden = true; feed?.destroy(); return; } said = TEAM_WORDS.lost; draw(); } });
    await feed.read();
    if (dead || host.hidden) return;
    [chats, notes] = await Promise.all([readChats(opts), import('./talk_note.js').catch(() => null)]);
    draw();
  }
  const ready = start();
  const onPlace = () => draw();
  globalThis.addEventListener?.('nimrod-note-place', onPlace, { signal: ac.signal });      // talk_note.js NOTE_CHANGED
  return {
    ready, send,
    __probe: () => ({ rows: rows.slice(), members: members.slice(), more, said, asked: !!feed }),
    destroy() { dead = true; ac.abort(); feed?.destroy(); host.innerHTML = ''; },
  };
}
