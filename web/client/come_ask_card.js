// come_ask_card.js -- "COME HERE", ON THE CARD OF SOMEBODY WITH THEIR OWN LOGIN (row 2.831, 2026-12-26; beta): the window behind
// that button (modules/people.js). The rules are the server's (web/server/come_asks.py); this says them, both ways:
//   MAY THEY ASK ME      a switch of mine, off to start. While a parent or guardian I said yes to looks after it, there is no
//                        switch here, and it says so in plain words, with what I can still choose.
//   MAY I ASK THEM       what they chose; and, for a parent or guardian, a button that asks to look after their switch. They say
//                        yes once, on their own login; from then on only the parent or guardian can end it.
// SAVED ON THE PRESS, as "Set things up for me" is: each is one choice, and pressing the other one undoes it.

import { INVITE_STYLE } from './claim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const They = (n) => n || 'They';
const them = (n) => n || 'them';
const has = (n) => (n ? 'has' : 'have');

export const COME_CARD_WORDS = Object.freeze({
  button: (mine) => `“Come here” from them: ${mine?.kept ? 'always on' : mine?.asked ? 'they ask you something' : mine?.on ? 'on' : 'off'}`,
  short: 'Beta. Asking each other to come',
  title: (n) => `“Come here”, with ${them(n)} (beta)`,
  mineHead: (n) => `When ${n || 'they'} ask${n ? 's' : ''} you to come`,
  what: 'A small notice in the corner of your screens, “come here when you have a minute”, with buttons to answer. It does not cover a game or stop it.',
  sound: 'You choose the sound: Settings, Notifications, the “Worth knowing” row. A sound, spoken, or neither.',
  on: (n) => `This is on. ${They(n)} can ask you to come.`,
  off: (n) => `This is off. ${They(n)} cannot ask you to come.`,
  turnOn: 'Turn it on',
  turnOff: 'Turn it off',
  // the parent or guardian, on the side of the person asked
  wants: (n) => `${They(n)} ask${n ? 's' : ''} to look after this for you, as your parent or guardian.`,
  wantsHow: (n) => `If you say yes, “come here” from ${them(n)} always shows, even while Do not disturb is on, and you cannot turn it off. Only ${them(n)} can. You still choose how it sounds. It is only for this: it does not let ${them(n)} see your screen or your messages.`,
  yes: 'Yes',
  no: 'No',
  kept: (n) => `This is always on. ${They(n)} look${n ? 's' : ''} after it, as your parent or guardian.`,
  keptHow: (n) => `You cannot turn it off; ${n || 'they'} can. It shows even while Do not disturb is on, without a sound then. “Stop sharing” on ${n ? `${n}’s` : 'their'} card ends the whole connection, and this with it.`,
  // ...and on the other side
  theirsHead: (n) => `When you ask ${them(n)} to come`,
  can: (n) => `${They(n)} said you may. Press their name in “Ask someone to come”, or say “ask ${n || 'their name'} to come”.`,
  cannot: (n) => `${They(n)} ${has(n)} not turned this on. They do it from your card, on their own login.`,
  guard: 'I am their parent or guardian',
  guardHow: (n) => `Asks ${them(n)} to let you look after this. They say yes once, on their own login. After that your “come here” always shows, and they cannot turn it off. They can still stop sharing with you altogether, and you would be told.`,
  waiting: (n) => `Waiting for ${them(n)} to say yes, on their own login: your card, “Come here”.`,
  takeBack: 'Take it back',
  look: (n) => `You look after this as their parent or guardian. Your “come here” always shows for ${them(n)}.`,
  end: 'Stop looking after it',
  endHow: (n) => `It stays on, and ${n || 'they'} can then turn it off.`,
  failed: 'That did not work just now. Try again in a little while.',
});

/**
 * `person` { id, name, comeMine: { on, asked, kept }, comeTheirs: the same }; `client` claim.js's createClaimsClient
 * (setComeAsks, askToKeep, answerKeep); `reload()`: async, the person again after a change. Returns { ready, destroy, __probe }.
 */
export function mountComeCard(host, { person, client, reload = async () => null } = {}) {
  const W = COME_CARD_WORDS;
  const doc = host.ownerDocument;
  let p = person || {};
  let said = '';
  let busy = false;
  let torn = false;
  const style = doc.createElement('style');
  style.textContent = INVITE_STYLE;
  const box = doc.createElement('div');
  box.className = 'cl-box';
  box.setAttribute('data-come-card', p.id || '');
  host.append(style, box);
  const btn = (act, words, go = false) => `<button type="button" class="n-btn is-strong is-left cl-btn${go ? ' is-go' : ''}" data-cc-act="${act}">${esc(words)}</button>`;
  const line = (cls, words, tag = '') => `<p class="${cls}"${tag ? ` data-cc-${tag}` : ''}>${esc(words)}</p>`;

  function render() {
    if (torn) return;
    const n = p.name || '';
    const mine = p.comeMine || {};
    const theirs = p.comeTheirs || {};
    const me = mine.kept
      ? line('cl-send', W.kept(n), 'mine') + line('cl-lead', `${W.keptHow(n)} ${W.what} ${W.sound}`)
      : (mine.asked ? line('cl-send', W.wants(n), 'wants') + line('cl-lead', W.wantsHow(n)) + btn('yes', W.yes, true) + btn('no', W.no) : '')
        + line('cl-send', mine.on ? W.on(n) : W.off(n), 'mine') + line('cl-lead', `${W.what} ${W.sound}`)
        + (mine.on ? btn('off', W.turnOff) : btn('on', W.turnOn, !mine.asked));
    const them_ = theirs.kept ? line('cl-send', W.look(n), 'theirs') + btn('end', W.end) + line('cl-lead', W.endHow(n))
      : line('cl-send', theirs.on ? W.can(n) : W.cannot(n), 'theirs')
        + (theirs.asked ? line('cl-lead', W.waiting(n), 'waiting') + btn('end', W.takeBack) : btn('guard', W.guard) + line('cl-lead', W.guardHow(n)));
    box.innerHTML = `<p class="cl-h">${esc(W.mineHead(n))}</p>${me}<p class="cl-h">${esc(W.theirsHead(n))}</p>${them_}`
      + `<p class="cl-say" role="status" data-cc-say>${esc(said)}</p>`;
  }
  const DO = {
    on: () => client.setComeAsks(p.id, true), off: () => client.setComeAsks(p.id, false),
    yes: () => client.answerKeep(p.id, true), no: () => client.answerKeep(p.id, false),
    guard: () => client.askToKeep(p.id, true), end: () => client.askToKeep(p.id, false),
  };
  async function press(act) {
    if (busy || !DO[act]) return;
    busy = true;
    try {
      const r = await DO[act]();
      // The server's own words when it says why ("Your parent or guardian looks after this one").
      said = r?.status === 200 ? '' : (typeof r?.body?.detail === 'string' && r.body.detail) || W.failed;
    } catch { said = W.failed; }
    try { p = (await reload()) || p; } catch { /* as it was */ }
    busy = false;
    if (torn) return;
    render();
    box.querySelector('[data-cc-act]')?.focus();
  }
  function onClick(e) {
    const b = e.target instanceof Element ? e.target.closest('[data-cc-act]') : null;
    if (b) press(b.dataset.ccAct);
  }
  box.addEventListener('click', onClick);
  render();
  return {
    ready: Promise.resolve(),
    destroy() { torn = true; box.removeEventListener('click', onClick); style.remove(); box.remove(); },
    __probe: () => ({ person: { ...p }, said }),
  };
}
