// ask_queue.js — WHAT PEOPLE HAVE ASKED FOR, on the review page (/reviews.html): say yes or no, see what it costs, and set
// the limits (row 2.710; ask_more.js is the asking end, web/server/ask_more.py the list and the making).
//
// ON THE REVIEW PAGE, NOT A PAGE OF ITS OWN, argued: FOR its own, one task a page. AGAINST, and it wins: it is the first
// half of the same job (say yes, it is written, check it), the review page is already linked from everywhere a person would
// look, and what is made lands in the list right below.
// COLOURS: the theme's, through review_page.js's own classes.

import { isoWords } from './date_words.js';
import { authHeaders } from './auth.js';
import { ASKS_URL } from './ask_more.js';
import { draftLessonPrompt } from './lesson_prompt.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (n) => `$${(Number(n) || 0).toFixed(2)}`;
const KIND = { book: 'Book', topic: 'Topic', lesson: 'Lesson' };

/** Where one request is, in words. PURE. */
export function askState(a, making = true) {
  // Asked through somebody else's AI (ai_share.js): theirs to answer, and theirs to pay for.
  if (a.via) {
    const who = a.via_name || 'the person sharing their AI';
    switch (a.status) {
      case 'waiting': return `Waiting for a yes from ${who}.`;
      case 'approved': return `${who} said yes. It is not being written yet.`;
      case 'making': return 'Being written. Most are done within the hour.';
      case 'made': return `Written: ${a.count} questions. They are below, waiting to be checked. ${who} can check them too.`;
      case 'failed': return `That did not work. ${who} can try it again.`;
      case 'no': return `${who} said no to this one.`;
      case 'ended': return 'This was asked through an AI that is not shared with you now.';
      default: return '';
    }
  }
  if (a.guest && a.guest_off && ['waiting', 'approved', 'failed'].includes(a.status)) return 'Your AI is not shared with them now, so this is not made.';
  switch (a.status) {
    case 'waiting': return 'Waiting for a yes.';
    case 'approved': return a.why ? `Yes, but not sent yet. ${a.why}` : making ? 'Yes. It is sent when this page next looks.' : 'Yes. It waits until writing is turned on.';
    case 'byhand': return 'Yes. A lesson is made in Lessons, with “Make a new lesson…”: copy the prompt here, give it to any AI, and paste the answer there.';
    case 'making': return a.why ? `Being written. ${a.why}` : 'Being written. Most are done within the hour.';
    case 'made': return `Written: ${a.count} questions, for ${money(a.usd)}. They are below, waiting to be checked.`;
    case 'failed': return `That did not work. ${a.why || ''}`.trim();
    case 'done': return 'Done.';
    case 'no': return 'You said no.';
    default: return '';
  }
}

/** The line that says what it may cost. PURE. */
export function costLine(d) {
  return `Each one asks ${d.model} for ${d.questions} questions, at half price because nobody is waiting. The most one can cost is ${money(d.worst_usd)}. `
    + `This month: ${money(d.spent_month_usd)} of ${money(d.settings.monthly_cap_usd)}${d.held_usd ? `, with up to ${money(d.held_usd)} more being written now` : ''}. `
    + `It counts toward the daily limit on the Claude page too (${money(d.daily_cap_usd)}).`;
}

const LIVE = new Set(['waiting', 'approved', 'byhand', 'making', 'failed']);

/** Draw the list into `el`. `onMade`: called when something new was written, so the page can load it. */
export function mountAskQueue(el, { user, fetchImpl = (...a) => fetch(...a), copy = null, onMade = null } = {}) {
  let d = null;
  let said = '';
  let dead = false;
  let busy = false;
  let older = false;
  let mode = '';                        // which change is waiting for a second press: 'making'
  const ac = new AbortController();
  async function call(path, method = 'GET', body = null) {
    const res = await fetchImpl(`${ASKS_URL}${path}`, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...authHeaders(user) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await res.json().catch(() => null);
    if (!res.ok) throw new Error(typeof j?.detail === 'string' ? j.detail : 'That did not save just now. Try again in a moment.');
    return j;
  }
  const madeCount = () => (d?.asks || []).filter((a) => a.status === 'made').length;
  async function load() {
    const before = d ? madeCount() : 0;
    try {
      d = await call('');
      if (d.can_answer && d.asks.some((a) => a.status === 'making' || a.status === 'approved')) d = await call('/refresh', 'POST');
    } catch (err) { if (d) said = err.message; }   // signed out: no list, nothing to say
    if (!dead) render();
    if (d && madeCount() > before) { try { onMade?.(); } catch (err) { console.error('ask queue: onMade', err); } }
  }
  async function run(fn, words) {
    if (busy) return;
    busy = true;
    try { await fn(); said = words; } catch (err) { said = err.message; }
    busy = false;
    await load();
  }
  function row(a) {
    const can = d.can_answer && !a.via;
    const yes = can && !a.guest_off && ['waiting', 'no', 'failed'].includes(a.status);
    const no = can && ['waiting', 'approved', 'byhand', 'failed'].includes(a.status);
    return `<div class="rv-flag" data-aq="${esc(a.id)}" data-aq-status="${esc(a.status)}">
      <p class="rv-q">${esc(KIND[a.kind] || 'Topic')}: ${esc(a.text)}${a.author ? ` by ${esc(a.author)}` : ''}</p>
      <p class="rv-muted">Asked by ${esc(a.by || 'somebody')}${a.guest ? `, through your AI (${esc(a.guest_name || 'somebody you are connected with')})` : ''} on ${esc(isoWords(a.at))}</p>
      <p>${esc(askState(a, d.settings.making))}</p>
      ${yes ? `<button type="button" class="n-btn rv-btn" data-aq-do="yes">${a.status === 'waiting' ? 'Yes, make it' : 'Yes after all'}</button>` : ''}
      ${a.status === 'byhand' ? '<button type="button" class="n-btn rv-btn" data-aq-copy>Copy the lesson prompt</button>' : ''}${can && a.status === 'byhand' ? '<button type="button" class="n-btn rv-btn" data-aq-do="done">It is made</button>' : ''}
      ${no ? '<button type="button" class="n-btn rv-btn" data-aq-do="no">No</button>' : ''}</div>`;
  }
  function render() {
    if (!d) { el.innerHTML = ''; return; }
    const s = d.settings;
    const live = d.asks.filter((a) => LIVE.has(a.status));
    const past = d.asks.filter((a) => !LIVE.has(a.status));
    const caps = [1, 2, 5, 10, 20];
    if (!caps.includes(s.monthly_cap_usd)) caps.push(s.monthly_cap_usd);
    el.innerHTML = `<section class="rv-card" data-aq-card><h2>Asked for</h2>
      <p>What people asked for with “Ask for more” on the games, Did you know, Lessons and Book club.</p>
      ${d.shared_by ? `<p data-aq-shared>${esc(d.shared_by)} shares an AI with you, so books and topics you ask for go to ${esc(d.shared_by)} for a yes. Lessons stay here.</p>` : ''}
      ${said ? `<p class="rv-said" role="status" data-aq-said>${esc(said)}</p>` : ''}
      ${live.length ? live.map(row).join('') : '<p class="rv-muted" data-aq-none>Nothing is waiting.</p>'}
      ${past.length ? `<p><button type="button" class="n-btn rv-btn" data-aq-older aria-expanded="${older}">${older ? 'Hide' : 'Show'} the ${past.length} finished</button></p>${older ? past.map(row).join('') : ''}` : ''}
      <h2>How it works here</h2>
      <p data-aq-cost>${esc(costLine(d))}${d.key_set || d.shared_by ? '' : ' <b>Claude is not set up on this login yet</b>, so nothing can be written: <a href="/claude.html">set it up</a>.'}</p>
      ${d.can_answer ? `<p><button type="button" class="n-btn rv-btn" data-aq-set="making" aria-pressed="${s.making}">Writing is ${s.making ? 'on. Turn it off' : 'off. Turn it on'}</button>
        ${mode === 'making' ? `<span data-aq-sure>This lets the site spend up to ${money(s.monthly_cap_usd)} a month on your Claude key. <button type="button" class="n-btn rv-btn" data-aq-sure-yes>Yes, turn it on</button><button type="button" class="n-btn rv-btn" data-aq-sure-no>Leave it off</button></span>` : ''}</p>
      <p><button type="button" class="n-btn rv-btn" data-aq-set="approve" aria-pressed="${s.approve}">${s.approve ? 'Each one waits for a yes. Stop asking me' : 'Each one is made without asking. Ask me first'}</button></p>
      <p><label>The most to spend in a month <select class="rv-pick" data-aq-cap>${caps.sort((a, b) => a - b).map((c) => `<option value="${c}"${c === s.monthly_cap_usd ? ' selected' : ''}>${money(c)}</option>`).join('')}</select></label></p>`
        : '<p class="rv-muted" data-aq-screen>Answer these from your own phone or computer, signed in. A screen can only ask.</p>'}
    </section>`;
  }
  el.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button') : null;
    if (!b || !d) return;
    const id = b.closest('[data-aq]')?.dataset.aq;
    if (b.dataset.aqDo) run(() => call(`/${id}/${b.dataset.aqDo}`, 'POST'), b.dataset.aqDo === 'yes' ? 'Yes saved.' : 'Saved.');
    else if (b.hasAttribute('data-aq-copy')) {
      const a = d.asks.find((x) => x.id === id);
      Promise.resolve().then(() => (copy || ((t) => navigator.clipboard.writeText(t)))(draftLessonPrompt({ topic: a.text })))
        .then(() => { said = 'The prompt is copied.'; render(); }, () => { said = 'This browser would not copy. In Lessons, “Make a new lesson…” shows the same prompt.'; render(); });
    } else if (b.hasAttribute('data-aq-older')) { older = !older; render(); }
    else if (b.dataset.aqSet === 'making' && !d.settings.making) { mode = 'making'; render(); el.querySelector('[data-aq-sure-no]')?.focus(); }
    else if (b.hasAttribute('data-aq-sure-no')) { mode = ''; render(); }
    else if (b.hasAttribute('data-aq-sure-yes')) { mode = ''; run(() => call('/settings', 'PUT', { making: true }), 'Writing is on.'); }
    else if (b.dataset.aqSet) { const k = b.dataset.aqSet; run(() => call('/settings', 'PUT', { [k]: !d.settings[k] }), 'Saved.'); }
  }, { signal: ac.signal });
  el.addEventListener('change', (e) => {
    if (e.target.matches?.('[data-aq-cap]')) run(() => call('/settings', 'PUT', { monthly_cap_usd: Number(e.target.value) }), 'Saved.');
  }, { signal: ac.signal });
  const ready = load();
  return { ready, load, data: () => d, destroy() { dead = true; ac.abort(); el.innerHTML = ''; } };
}
