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
import { CHAT_MAX } from './chat.js';
import { whenOf, whenWords } from './modules/note.js';

export const TEAM_PATH = '/api/team';
export const TEAM_WORDS = Object.freeze({
  title: 'Team room', beta: 'Beta', none: 'No posts yet. An AI reads this when it is working, so an answer can take a while.',
  type: 'Write to the team', send: 'Send', earlier: 'Show earlier posts', you: 'You', gone: 'Posts are removed after 30 days.',
  asks: (n) => `${n} asks to join the room.`, letIn: (n) => `Let ${n} in`, no: (n) => `Say no to ${n}`,
  meet: 'Meet the team', hideMeet: 'Hide the team',
  who: 'Who is in the room', hideWho: 'Hide who is in the room', nobody: 'No AI is in the room yet.',
  out: (n) => `Take ${n} out`, sure: (n) => `Press again to take ${n} out`,
  failed: 'That did not go. Your words are still here: try again.', lost: 'The team room could not be read just now.',
});

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Show the room in `host`, which stays hidden unless this is the site's owner. */
export function mountTeamRoom(host, { user = null, news = null, onDrawn = null, fetchImpl } = {}) {
  const opts = { user, ...(fetchImpl ? { fetchImpl } : {}) };
  const ac = new AbortController();
  let rows = [], members = [], more = false, said = '', busy = false, dead = false, drawn = '', who = false, arm = '', feed = null;
  // THE TEAM'S PROFILES (ai_characters.js TEAM_CHARACTERS; the Profile panel shows the same ones). Drawn once: a face's
  // markup is new each time it is made, and the room is only redrawn when something changed. 64px: a face beside two lines.
  let meet = false, cards = '';
  const profiles = () => cards || (cards = TEAM_CHARACTERS.map((c) => `<div class="cv-top" style="flex-wrap:nowrap" data-tr-profile="${esc(c.id)}">`
    + `${avatarHtml({ show: 'drawn', drawn: c.avatar.drawn }, { size: '64px', animate: false, context: { othersShow: true } })}`
    + `<div><b class="cv-name">${esc(c.name)}</b><p class="cv-note">${esc(c.goodAt)}</p></div></div>`).join(''));
  host.hidden = true;
  const href = new URL('./chat.css', import.meta.url).href;
  const btn = (act, words, id = '', cls = '') => `<button type="button" class="cv-btn ${cls}" data-pp-stop data-pp-act="chat" data-tr-act="${act}" data-id="${esc(id)}">${esc(words)}</button>`;
  const $ = (k) => host.querySelector(`[data-tr-${k}]`);

  function draw() {
    if (dead || !$('log')) return;
    const asking = members.filter((m) => !m.in), inside = members.filter((m) => m.in);
    const top = `<b class="cv-name">${TEAM_WORDS.title}</b> <span class="cv-new">${TEAM_WORDS.beta}</span>`
      + asking.map((m) => `<div><p class="cv-note">${esc(TEAM_WORDS.asks(m.name))}</p>${btn('in', TEAM_WORDS.letIn(m.name), m.id, 'is-go')} ${btn('no', TEAM_WORDS.no(m.name), m.id)}</div>`).join('');
    const log = (more ? btn('earlier', TEAM_WORDS.earlier) : '')
      + (rows.length ? rows.map((p) => `<p class="cv-msg${p.mine ? ' is-mine' : ''}"><span class="cv-who">${p.mine ? TEAM_WORDS.you : esc(p.from)}</span>`
        + `<span class="cv-words">${esc(p.text)}</span><small>${esc(whenWords(whenOf({ created_at: p.at })))}</small></p>`).join('') : `<p class="cv-note">${TEAM_WORDS.none}</p>`);
    const foot = (meet ? profiles() : '') + btn('meet', meet ? TEAM_WORDS.hideMeet : TEAM_WORDS.meet) + btn('who', who ? TEAM_WORDS.hideWho : TEAM_WORDS.who)
      + (who ? (inside.length ? inside.map((m) => btn('out', arm === m.id ? TEAM_WORDS.sure(m.name) : TEAM_WORDS.out(m.name), m.id)).join('') : `<p class="cv-note">${TEAM_WORDS.nobody}</p>`)
        + `<p class="cv-note">${TEAM_WORDS.gone}</p>` : '');
    const now = JSON.stringify([top, log, foot]);
    if (now !== drawn) {
      drawn = now;
      const box = $('log'), atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 40;     // about a line, as chat.js
      const on = host.contains(host.ownerDocument.activeElement) ? host.ownerDocument.activeElement.dataset : null;
      const from = on?.trAct ? [on.trAct, on.id || ''] : null;
      $('top').innerHTML = top; box.innerHTML = log; $('foot').innerHTML = foot;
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
    if (Array.isArray(body?.members)) members = body.members;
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
  async function send(words) {
    const t = String(words || '').trim();
    if (!t || busy) return false;
    busy = true; said = '';
    const r = await sendToSite('POST', TEAM_PATH, { text: t }, opts);
    busy = false;
    if (dead) return r.ok;
    if (r.ok) { take({ posts: [r.body] }); if ($('text').value.trim() === t) $('text').value = ''; $('log').scrollTop = $('log').scrollHeight; }
    else { said = r.said || TEAM_WORDS.failed; draw(); }
    return r.ok;
  }
  async function press(b) {
    const { trAct: what, id } = b.dataset;
    const was = arm; arm = '';
    if (what === 'send') return send($('text').value);
    if (what === 'in') return act('POST', `${encodeURIComponent(id)}/let-in`);
    if (what === 'no' || (what === 'out' && was === id)) return act('DELETE', encodeURIComponent(id));
    if (what === 'out') arm = id;
    if (what === 'who') who = !who;
    if (what === 'meet') meet = !meet;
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
      <form class="cv-form" data-tr-form><textarea class="cv-text" data-tr-text rows="2" maxlength="${CHAT_MAX}" aria-label="${TEAM_WORDS.type}"
        placeholder="${TEAM_WORDS.type}"></textarea>${btn('send', TEAM_WORDS.send, '', 'is-go')}</form><div class="cv-quick" data-tr-foot></div></div>`;
    host.addEventListener('click', (e) => {
      const b = e.target instanceof Element ? e.target.closest('[data-tr-act]') : null;
      if (!b) return;
      e.preventDefault(); e.stopPropagation();        // the page around it does not also act on the press
      press(b);
    }, { signal: ac.signal });
    // Enter sends, Shift and Enter is a new line; and a key typed here is not the screen's. As chat.js.
    $('text').addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send($('text').value); }
    }, { signal: ac.signal });
    $('form').addEventListener('submit', (e) => { e.preventDefault(); send($('text').value); }, { signal: ac.signal });
    feed = createSiteFeed({ ...opts, news, url: () => TEAM_PATH, path: () => TEAM_PATH,
      onData: (d) => { host.hidden = false; take(d); },
      // No longer the owner here (signed out, or another login): the room goes, and nothing keeps asking.
      onFail: (status) => { if ([401, 403, 404].includes(status)) { host.hidden = true; feed?.destroy(); return; } said = TEAM_WORDS.lost; draw(); } });
    await feed.read();
  }
  const ready = start();
  return {
    ready, send,
    __probe: () => ({ rows: rows.slice(), members: members.slice(), more, said, asked: !!feed }),
    destroy() { dead = true; ac.abort(); feed?.destroy(); host.innerHTML = ''; },
  };
}
