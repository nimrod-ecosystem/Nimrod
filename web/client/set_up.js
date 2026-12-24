// set_up.js — "LET THEM SET THINGS UP FOR ME" (beta, row 2.747): the window behind the button on a connected person's card
// (modules/people.js). The rules are the server's (web/server/seats.py): with this on, my levels and my look are the same
// ones on their login, and a change from either side counts. This says so, shows what they changed, and turns it on or off.
//
// SAVED ON THE PRESS, unlike "Let them use my AI": one switch, no numbers to read together, and off undoes it.

import { INVITE_STYLE } from './claim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The settings seats.py LOOK_KEYS shares, in words. One it does not know reads "a setting".
const KEY_WORDS = Object.freeze({
  theme: 'the theme', panelSurface: 'the panels’ background', panelGap: 'the space between panels', sceneMotion: 'moving pictures',
  reduceMotion: 'less motion', flashLimitPerSecond: 'the flash limit', subtitlesOn: 'subtitles', listenVisual: 'what shows while it listens',
  holdMs: 'how long to hold a press', wordLevel: 'which words games may use',
});
export const changeWords = (keys) => (Array.isArray(keys) ? keys : []).map((k) => KEY_WORDS[k] || 'a setting').join(', ');

const WHAT = 'your levels in games, how your lessons went, and your look (theme, motion, subtitles)';
export const SET_UP_WORDS = Object.freeze({
  button: (on) => `Set things up for me: ${on ? 'on' : 'off'}`,
  short: 'Beta. Your games and look',
  title: (name) => `Let ${name || 'them'} set things up for you (beta)`,
  // the same sentences on the join page, so the question there and the window here cannot disagree
  what: (name) => `${name || 'They'} can see and change ${WHAT}. A game you play there counts here too.`,
  not: 'Not your messages, your health records, your buttons and devices, or your login.',
  on: (name) => `This is on. ${name || 'They'} can set things up for you.`,
  off: (name) => `This is off. ${name || 'They'} cannot see or change any of it.`,
  turnOn: 'Yes, turn it on',
  turnOff: 'Turn it off',
  changes: 'What they changed',
  none: 'Nothing yet.',
  failed: 'That did not work just now. Try again in a little while.',
  // on the other side: the card of somebody who said yes
  theirs: (name) => `You can change ${name || 'their'}${name ? '’s' : ''} levels and look`,
  // the join page
  ask: (name) => `May ${name || 'they'} set things up for you?`,
  yes: 'Yes',
  no: 'No',
  later: 'You can change your mind on their card at any time.',
  choose: 'Choose yes or no first.',
});

/** `person` { id, name }; `client` claim.js's createClaimsClient (setUp, putSetUp). Returns { ready, destroy, __probe }. */
export function mountSetUp(host, { person, client, onChange = null } = {}) {
  const W = SET_UP_WORDS;
  const doc = host.ownerDocument;
  let d = null;
  let said = '';
  let busy = false;
  let torn = false;
  const style = doc.createElement('style');
  style.textContent = INVITE_STYLE;
  const box = doc.createElement('div');
  box.className = 'cl-box';
  box.setAttribute('data-set-up', person?.id || '');
  host.append(style, box);
  const when = (at) => { const t = new Date(at); return Number.isNaN(t.getTime()) ? '' : t.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };

  function render() {
    if (torn) return;
    if (!d) { box.innerHTML = `<p class="cl-say" role="status" data-su-say>${esc(said || 'Checking…')}</p>`; return; }
    const name = person?.name || d.name || '';
    box.innerHTML = `<p class="cl-send" data-su-state>${esc(d.on ? W.on(name) : W.off(name))}</p>
      <p class="cl-lead">${esc(W.what(name))} ${esc(W.not)}</p>
      <button type="button" class="cl-btn${d.on ? '' : ' is-go'}" data-su-act="${d.on ? 'off' : 'on'}">${esc(d.on ? W.turnOff : W.turnOn)}</button>
      ${d.on || d.changes.length ? `<p class="cl-h">${esc(W.changes)}</p>${d.changes.length
    ? `<ul data-su-changes>${d.changes.map((c) => `<li>${esc(when(c.at))}: ${esc(changeWords(c.keys))}</li>`).join('')}</ul>` : `<p class="cl-lead">${esc(W.none)}</p>`}` : ''}
      <p class="cl-say" role="status" data-su-say>${esc(said)}</p>`;
  }
  function take(r) {
    if (r?.status === 200 && r.body) { d = { ...r.body, changes: Array.isArray(r.body.changes) ? r.body.changes : [] }; said = ''; return true; }
    said = W.failed;
    return false;
  }
  async function load() {
    try { take(await client.setUp(person.id)); } catch { said = W.failed; }
    render();
  }
  async function onClick(e) {
    const b = e.target instanceof Element ? e.target.closest('[data-su-act]') : null;
    if (!b || busy) return;
    busy = true;
    let ok = false;
    try { ok = take(await client.putSetUp(person.id, b.dataset.suAct === 'on')); } catch { said = W.failed; }
    busy = false;
    if (torn) return;
    render();
    box.querySelector('[data-su-act]')?.focus();
    if (ok) onChange?.();
  }
  box.addEventListener('click', onClick);
  render();
  const ready = load();
  return {
    ready,
    destroy() { torn = true; box.removeEventListener('click', onClick); style.remove(); box.remove(); },
    __probe: () => ({ data: d ? { ...d } : null, said }),
  };
}
