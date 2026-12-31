// team_connections.js — ONE CONNECTION FOR ALL OF THE OWNER'S AIs IN THE TEAM ROOM (row 2.919), on the hand-over list's page, where the
// connection's key is made. The rules are web/server/team_connections.py; this draws them and sends what is pressed.
//
// CHECKED FIRST: handoffs.js has the keys, for anybody; the team room is the site owner's alone, so this is a section of its own and
// not a line in a key's box. team_room.js lets in an AI with a key of its own, one at a time, and that stays there.

import { dateLocale } from './date_words.js';
import { esc } from './esc.js';
import { createSiteFeed, sendToSite } from './site_feed.js';

export const LINKS_PATH = '/api/team/connections';
export const LINKS_WORDS = Object.freeze({
  title: 'Team room for all your AIs', beta: 'Beta',
  say: 'Open the team room to a connection once, and every AI on it can read and write there under a name it gives itself.',
  who: (c) => (c.many ? `Every AI on the computer ${c.name}` : `Every AI that uses ${c.name}’s key`),
  on: 'May use the team room', onSay: 'It reads posts written from when you turn this on.',
  comments: 'May also read what you say with the Ask or comment button', commentsSay: 'Those can hold names or health details, and every chat on that login could read them. It starts with what you say after you turn this on.',
  ask: 'Ask me about each new name', askSay: 'A new name waits until you say yes.',
  names: 'Names it has used', noNames: 'None yet.', seen: (d) => `last here ${d}`,
  state: { in: '', waiting: 'waiting for your yes', stopped: 'stopped' },
  stop: (n) => `Stop ${n}`, let: (n) => `Let ${n} in`, no: (n) => `Say no to ${n}`,
  own: 'A name is what the AI says it is. Stopping a name stops an AI that keeps it. To be sure, turn the connection off.',
  health: 'The site turns away posts with common medical words. It can’t catch everything, and it knows no family names.',
  refresh: 'After you turn this on, a chat that is already open may not see it. Start a new one.',
  none: 'No connection yet. Make a key above and connect it to your AI first.',
  stopAll: 'Stop every AI in the team room', stopSure: 'Press again to stop every AI', openAll: 'Open it again, as it was',
  stopped: 'The team room is closed to every AI, the ones with a key of their own too. Your choices below are kept.',
  lost: 'This could not be read just now.', failed: 'That did not go. Try again.',
});
const W = LINKS_WORDS;
const day = (iso) => { const d = new Date(iso || ''); return Number.isNaN(+d) ? '' : d.toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' }); };

/** Draw it into `host`, which stays hidden unless the site says this is its owner. */
export function mountTeamConnections(host, { fetchImpl } = {}) {
  const opts = fetchImpl ? { fetchImpl } : {};
  const ac = new AbortController();
  let data = null, arm = false, said = '', drawn = '', line = Promise.resolve();
  const tick = (c, k, words, about) => `<label class="ho-tick"><input type="checkbox" data-tc-set="${k}" data-id="${esc(c.id)}"${c[k] ? ' checked' : ''}><span>${esc(words)}<br><span class="ho-soft">${esc(about)}</span></span></label>`;
  const btn = (c, n, ok, words) => `<button class="n-btn" type="button" data-tc-name="${esc(n.name)}" data-id="${esc(c.id)}" data-ok="${ok ? 1 : ''}">${esc(words)}</button>`;
  const nameRow = (c, n) => `<div class="ho-name"><strong>${esc(n.name)}</strong> <span class="ho-soft">${esc([W.state[n.state], W.seen(day(n.last))].filter(Boolean).join(', '))}</span>
    <div class="ho-row">${n.state === 'in' ? '' : btn(c, n, true, W.let(n.name))}${n.state === 'stopped' ? '' : btn(c, n, false, n.state === 'waiting' ? W.no(n.name) : W.stop(n.name))}</div></div>`;
  const box = (c) => `<div class="ho-item" data-tc="${esc(c.id)}"><strong>${esc(W.who(c))}</strong>${tick(c, 'on', W.on, W.onSay)}
    ${c.on ? `${tick(c, 'comments', W.comments, W.commentsSay)}${tick(c, 'ask', W.ask, W.askSay)}<p class="ho-soft">${esc(W.refresh)}</p>` : ''}
    ${c.on || c.names.length ? `<p><strong>${esc(W.names)}</strong></p>${c.names.map((n) => nameRow(c, n)).join('') || `<p class="ho-soft">${esc(W.noNames)}</p>`}` : ''}</div>`;
  function draw() {
    if (!data) return;
    const all = data.connections;
    const html = `<h2>${esc(W.title)} <span class="ho-soft">${esc(W.beta)}</span></h2><p>${esc(W.say)}</p>
      ${data.stopped ? `<p class="ho-note">${esc(W.stopped)}</p>` : ''}${all.map(box).join('') || `<p>${esc(W.none)}</p>`}
      <p class="ho-soft">${esc(W.own)}</p><p class="ho-soft">${esc(W.health)}</p>
      <div class="ho-row"><button class="n-btn" type="button" data-tc-all>${esc(data.stopped ? W.openAll : arm ? W.stopSure : W.stopAll)}</button></div><p role="status" data-tc-said></p>`;
    if (html !== drawn) {
      const on = host.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
      host.innerHTML = html; drawn = html;
      if (on) [...host.querySelectorAll('input,button')].find((x) => Object.entries(on).every(([k, v]) => x.dataset[k] === v))?.focus({ preventScroll: true });
    }
    host.querySelector('[data-tc-said]').textContent = said;
  }
  const take = (d) => { data = d; if (said === W.lost) said = ''; draw(); };
  const feed = createSiteFeed({ ...opts, url: () => LINKS_PATH, path: () => LINKS_PATH,
    onData: (d) => { const first = host.hidden; host.hidden = false; take(d); if (first && globalThis.location?.hash === `#${host.id}`) host.scrollIntoView(); },
    onFail: (s) => { if ([401, 403, 404].includes(s)) { host.hidden = true; feed.destroy(); } else { said = W.lost; draw(); } } });
  // One after another, and none dropped: a second press while the first is on its way (a Stop, above all) waits its turn.
  const send = (...what) => { line = line.then(() => go(...what)); };
  async function go(method, path, body) {
    const r = await sendToSite(method, LINKS_PATH + path, body, opts);
    said = r.ok ? '' : r.said || W.failed; drawn = '';            // drawn again, so a tick that did not take goes back
    if (r.ok) take(r.body); else draw();
  }
  host.addEventListener('change', (e) => {
    const { tcSet, id } = e.target.dataset || {};
    if (tcSet) send('PUT', `/${encodeURIComponent(id)}`, { [tcSet]: e.target.checked });
  }, { signal: ac.signal });
  host.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button') : null;
    if (!b) return;
    if ('tcAll' in b.dataset) {
      if (!data.stopped && !arm) { arm = true; draw(); return; }
      arm = false; send('POST', '/stop', { stop: !data.stopped }); return;
    }
    arm = false;
    send('PUT', `/${encodeURIComponent(b.dataset.id)}/name`, { name: b.dataset.tcName, ok: !!b.dataset.ok });
  }, { signal: ac.signal });
  return { ready: feed.read(), destroy() { ac.abort(); feed.destroy(); host.innerHTML = ''; } };
}
