// ai_share.js — "LET THEM USE MY AI" (beta): the window behind the button on a connected person's card (modules/people.js,
// row 2.724). The rules, the limits and the money are the server's (web/server/ai_sharing.py); this draws two switches.
//
// NOTHING IS SAVED UNTIL SAVE IS PRESSED, argued: FOR saving each tick at once, one press fewer. AGAINST, and it wins: a tick
// here lets somebody else spend this person's money, so the tick and its limit are read together and agreed to once.
// COLOURS: the theme's, through claim.js's own classes.

import { INVITE_STYLE } from './claim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `$${(Number(n) || 0).toFixed(2)}`;
// The limits offered. A saved one that is not here is added, so opening the window never changes it.
const ASKS_CAPS = [1, 2, 5, 10];         // a month: one request is at most about $0.33, so the smallest is three
const CHAT_CAPS = [0.25, 0.5, 1, 2];     // a day: 25 cents is about sixty short messages on the usual model

export const AI_SHARE_WORDS = Object.freeze({
  button: (on) => `Let them use my AI: ${on ? 'on' : 'off'}`,
  short: 'Beta. Press to choose',
  title: (name) => `Let ${name || 'them'} use my AI (beta)`,
  lead: (name) => `This uses your Claude key and your money. ${name || 'They'} never see${name ? 's' : ''} the key, or what you spend. `
    + 'If they save a Claude key of their own, theirs is used instead.',
  asks: (name) => `${name || 'They'} may ask for books and topics`,
  asksHow: 'Each request waits on your “Asked for” list until you say yes. What is written goes to both of you, to be checked.',
  asksCap: 'The most their requests may cost in a month',
  chat: (name) => `${name || 'They'} may talk with Claude`,
  chatHow: 'Their screens can choose “Claude, on this account”. There is no yes each time, and you do not see what is said. '
    + 'Anthropic, who make Claude, ask for extra safeguards when somebody under 18 uses it.',
  chatCap: 'The most their talking may cost in a day',
  inside: (d) => `Your own limits still count for both: ${money(d.month_cap_usd)} a month for requests, and ${money(d.daily_cap_usd)} a day for everything.`,
  noKey: 'Claude is not set up on your login yet, so nothing can be used.',
  notMaking: 'Writing is turned off on your “Asked for” list. A request can wait there, but nothing is written until you turn it on.',
  save: 'Save',
  saved: 'Saved.',
  failed: 'That did not work just now. Try again in a little while.',
});

/**
 * The window. `person` { id, name }; `client` claim.js's createClaimsClient (aiShare, setAiShare).
 * Returns { ready, destroy, __probe }.
 */
export function mountAiShare(host, { person, client, onChange = null } = {}) {
  const W = AI_SHARE_WORDS;
  const doc = host.ownerDocument;
  let d = null;
  let said = '';
  let busy = false;
  let torn = false;
  const style = doc.createElement('style');
  style.textContent = INVITE_STYLE;
  const box = doc.createElement('div');
  box.className = 'cl-box';
  box.setAttribute('data-ai-share', person?.id || '');
  host.append(style, box);

  const caps = (list, cur) => [...new Set([...list, Number(cur)])].sort((a, b) => a - b)
    .map((c) => `<option value="${c}"${c === Number(cur) ? ' selected' : ''}>${money(c)}</option>`).join('');
  function part(key, on, label, how, capLabel, list, cap) {
    return `<div class="cl-share"><label class="cl-opt"><input type="checkbox" data-ai-on="${key}"${on ? ' checked' : ''}> <span class="cl-h">${esc(label)}</span></label>
      <p class="cl-lead">${esc(how)}</p>
      <label>${esc(capLabel)} <select class="cl-input" data-ai-cap="${key}">${caps(list, cap)}</select></label></div>`;
  }
  function render() {
    if (torn) return;
    if (!d) { box.innerHTML = `<p class="cl-say" role="status" data-ai-say>${esc(said || 'Checking…')}</p>`; return; }
    const name = person?.name || d.name || '';
    box.innerHTML = `<p>${esc(W.lead(name))}</p>
      ${d.key_set ? '' : `<p data-ai-nokey><b>${esc(W.noKey)}</b> <a href="/claude.html">Set it up</a></p>`}
      ${part('asks', d.asks, W.asks(name), W.asksHow, W.asksCap, ASKS_CAPS, d.asks_cap_usd)}
      ${d.key_set && !d.making ? `<p data-ai-notmaking>${esc(W.notMaking)} <a href="/reviews.html">Open the list</a></p>` : ''}
      ${part('chat', d.chat, W.chat(name), W.chatHow, W.chatCap, CHAT_CAPS, d.chat_cap_usd)}
      <p class="cl-lead" data-ai-inside>${esc(W.inside(d))}</p>
      <button type="button" class="n-btn is-strong is-left cl-btn is-go" data-ai-save>${esc(W.save)}</button>
      <p class="cl-say" role="status" data-ai-say>${esc(said)}</p>`;
  }
  function take(r) {
    if (r?.status === 200 && r.body) { d = r.body; return true; }
    said = typeof r?.body?.detail === 'string' ? r.body.detail : W.failed;
    return false;
  }
  async function load() {
    try { take(await client.aiShare(person.id)); } catch { said = W.failed; }
    render();
  }
  async function save() {
    if (busy || !d) return;
    busy = true;
    const on = (k) => box.querySelector(`[data-ai-on="${k}"]`).checked;
    const cap = (k) => Number(box.querySelector(`[data-ai-cap="${k}"]`).value);
    const want = { asks: on('asks'), asks_cap_usd: cap('asks'), chat: on('chat'), chat_cap_usd: cap('chat') };
    let ok = false;
    try { ok = take(await client.setAiShare(person.id, want)); if (ok) said = W.saved; } catch { said = W.failed; }
    busy = false;
    if (torn) return;
    if (!ok) d = { ...d, ...want };       // not saved: what was chosen stays on show, with why
    render();
    box.querySelector('[data-ai-save]')?.focus();
    if (ok) onChange?.();
  }
  const onClick = (e) => { if (e.target instanceof Element && e.target.closest('[data-ai-save]')) save(); };
  box.addEventListener('click', onClick);
  render();
  const ready = load();
  return {
    ready,
    destroy() { torn = true; box.removeEventListener('click', onClick); style.remove(); box.remove(); },
    __probe: () => ({ data: d ? { ...d } : null, said }),
  };
}
