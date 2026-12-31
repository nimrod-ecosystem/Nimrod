// modules/whats_left.js -- WHAT'S LEFT (type 'whats_left'): a Claude plan's week and a month of API credits (2026-12-24, row 2.725).
//
// Mike, 2026-12-24: "I never have any idea if I'm using like almost all of it or leaving almost all of it." Two bars, and in words: how much is
// left, when it runs out, how the week will end at this pace, and which day to start using the credits up.
//
// CHECKED FIRST: the Claude settings page (claude_settings.js) shows what THIS SITE spent in the last seven days, not what the account has left.
// Nothing showed either number here.
//
// THE NUMBERS ARE TYPED. Anthropic shows the credits' balance and expiry day on its Billing page only, and an ordinary key cannot read them (its docs,
// 2026-12-22). So this says when they were typed, stops showing a week or a month that is over, and links to both pages. It calls nothing.
// THE PLAN'S NUMBER CAN ALSO COME FROM A FILE in the Nimrod folder that a weekly check writes (usage_file.js). The newer of the two is shown, so a
// number typed after the check stands until the next one. The credits are typed either way.
//
// THE START DAY is the credit plan's sum: (balance - kept back) / a day's work, rounded up, plus spare days, counted back from the expiry day.
//   a day's work $28   measured 2026-11: about $140 in five days, with somebody sending the jobs and checking them.
//   kept back $40      about what four people use in a month at the sharing defaults (ai_sharing.py: at most $35).
//   spare days 2       a job that fails, or a day nobody is at the computer.
// Each is a setting, because each is one account's figure.

import { hourOptions } from '../clock_hours.js';
import { registerModule } from '../module.js';
import { readUsage, allowUsage } from '../usage_file.js';

export const TYPE = 'whats_left';
export const PLAN_PAGE = 'https://claude.ai/settings/usage';
export const CREDIT_PAGE = 'https://platform.claude.com/spending/billing';
export const WHATS_LEFT_SETTINGS = [
  { key: 'creditOf', label: 'API credits each month, in dollars', kind: 'number', min: 1, max: 1000, step: 1, default: 200, level: 'standard',
    note: 'Claude Max includes 100 and Ultra 200. The bar is measured against this.' },
  { key: 'keepBack', label: 'Credits to keep back, in dollars', kind: 'number', min: 0, max: 1000, step: 1, default: 40, level: 'standard',
    note: 'For other people who use Claude through your account. The start day leaves this much.' },
  { key: 'aDay', label: 'Credits you can use in a day, in dollars', kind: 'number', min: 1, max: 1000, step: 1, default: 28, level: 'advanced' },
  { key: 'spareDays', label: 'Spare days before the credits run out', kind: 'number', min: 0, max: 14, step: 1, default: 2, level: 'advanced' },
];

const DAY = 86400000;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d, lo, hi) => { const n = v === '' || v == null ? NaN : Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const p2 = (n) => String(n).padStart(2, '0');
/** A day as "2026-12-26", where the screen is. PURE. */
export const dayKey = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const timeKey = (d) => `${dayKey(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
/** "2026-12-26", with or without "T08:00", as a local Date, or null when it is not a real day. PURE. */
export function readDay(v) {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?$/.exec(String(v || ''));
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
}
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
/** Whole calendar days from `a` to `b`. By the calendar, so a clock change does not lose one. PURE. */
export const daysBetween = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY);
const said = (d, time) => d.toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', ...(time ? { hour: 'numeric', minute: '2-digit', ...hourOptions() } : {}) });
const money = (n) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
const inDays = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);

/** The plan's week: null when never typed, else { over, left, words: [...] }. PURE. */
export function planLeft(s, now) {
  const resets = readDay(s.planResets);
  const at = Number(s.planAt);
  if (!resets || !Number.isFinite(s.planUsed) || !at) return null;
  if (now >= resets) return { over: true, words: [`That week ended ${said(resets, true)}. Type the new number.`] };
  const words = [`${100 - s.planUsed}% of the week is left. It starts again ${said(resets, true)}.`];
  // How the week ends at this pace. Not in its first day: a few hours of work would look like a whole week of it.
  const gone = (at - addDays(resets, -7).getTime()) / (7 * DAY);
  if (gone >= 1 / 7 && gone <= 1) {
    const end = Math.round(s.planUsed / gone);
    words.push(end >= 100 ? 'At this pace it runs out before then.' : `At this pace you will have used about ${end}% by then, and the rest does not carry over.`);
  }
  return { over: false, left: 100 - s.planUsed, words };
}

/** The credits: null when never typed, else { over, left, use, start, words: [...] }. `start` is a Date, or null. PURE. */
export function creditLeft(s, now) {
  const ends = readDay(s.creditEnds);
  if (!ends || !Number.isFinite(s.credit) || !Number(s.creditAt)) return null;
  const today = daysBetween(now, ends);
  if (today < 0) return { over: true, words: [`Those credits ended ${said(ends)}. Type the new balance.`] };
  const keep = num(s.keepBack, 40, 0, 1000), day = num(s.aDay, 28, 1, 1000), spare = num(s.spareDays, 2, 0, 14);
  const words = [`${money(s.credit)} is left. It ends ${said(ends)}, ${inDays(today)}.`];
  const use = Math.max(0, s.credit - keep);
  if (!use) return { over: false, left: s.credit, use, start: null, words: [...words, 'All of it is inside what you keep back, so there is nothing to use up.'] };
  const start = addDays(ends, -(Math.ceil(use / day) + spare));
  const wait = daysBetween(now, start);
  words.push(wait > 0 ? `Start using it up ${said(start)}, ${inDays(wait)}. That is ${money(use)} to use, after ${money(keep)} kept back.`
    : `Start using it up now: ${money(use)} to use, after ${money(keep)} kept back.`);
  return { over: false, left: s.credit, use, start, words };
}

/** What a reading from the file changes on the panel's row, or null when the row already has something as new. PURE. */
export function fromFile(usage, s) {
  if (!usage || usage.at <= (Number(s.planAt) || 0)) return null;
  return { planUsed: usage.used, planResets: timeKey(new Date(usage.resets)), planAt: usage.at, planBy: 'check' };
}

const typedWords = (at, now, by) => { const n = daysBetween(new Date(Number(at)), now); return `${by === 'check' ? 'Checked by the weekly check' : 'Typed'} ${n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`}.`; };

/** Everything, for reading aloud. PURE. */
export function leftWords(s, now) {
  const p = planLeft(s, now), c = creditLeft(s, now);
  if (!p && !c) return 'Nothing has been typed in yet.';
  return [p && `Claude plan. ${p.words.join(' ')}`, c && `API credits. ${c.words.join(' ')}`].filter(Boolean).join(' ');
}

/** What the form's boxes say: { patch } to keep, or { problem }. An empty pair is left as it was. PURE. */
export function readForm(f, now) {
  const patch = {};
  const at = now.getTime();
  const pair = (a, b) => [String(a ?? '').trim(), String(b ?? '').trim()];
  const [used, resets] = pair(f.planUsed, f.planResets);
  if (used || resets) {
    const n = Number(used);
    if (!used || !(n >= 0 && n <= 100)) return { problem: 'How much of the plan is used is a number from 0 to 100.' };
    const d = readDay(resets);
    if (!d) return { problem: 'Pick the day and time the plan’s week starts again.' };
    if (d <= now || d > addDays(now, 8)) return { problem: 'The plan’s week starts again within the next seven days. Check the day.' };
    Object.assign(patch, { planUsed: n, planResets: resets, planAt: at, planBy: 'typed' });
  }
  const [credit, ends] = pair(f.credit, f.creditEnds);
  if (credit || ends) {
    const n = Number(credit.replace(/[$,\s]/g, ''));
    if (!credit || !(n >= 0 && n < 100000)) return { problem: 'The credits left are a number of dollars.' };
    const d = readDay(ends);
    if (!d) return { problem: 'Pick the day the credits end.' };
    if (daysBetween(now, d) < 0) return { problem: 'That day has passed. The Billing page shows the new one.' };
    Object.assign(patch, { credit: n, creditEnds: ends, creditAt: at });
  }
  return Object.keys(patch).length ? { patch } : { problem: 'Type at least one of the two.' };
}

const STYLE = `.wl{height:100%;overflow:auto;box-sizing:border-box;padding:12px 14px 18px;color:var(--text)}
.wl h2{font-size:1.1rem;margin:0 0 6px}.wl section{margin:0 0 18px}.wl p{margin:6px 0;line-height:1.4}
.wl-bar{height:18px;border-radius:9px;border:1px solid var(--text-muted,currentColor);overflow:hidden;background:transparent}
.wl-bar i{display:block;height:100%;background:var(--accent,currentColor)}
.wl-hint{color:var(--text-muted,inherit);font-size:.9rem}.wl a{color:inherit}
.wl-row{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}
.wl fieldset{border:1px solid var(--border,currentColor);border-radius:10px;margin:0 0 12px;padding:8px 12px 12px;min-width:0}
.wl label{display:block;margin:8px 0 0}
.wl input{display:block;box-sizing:border-box;width:100%;max-width:18rem;min-height:44px;font:inherit;padding:6px 10px;border-radius:8px;border:1px solid var(--border,currentColor);background:var(--surface,transparent);color:inherit}
.wl button{min-height:44px;font:inherit;padding:6px 14px;border-radius:8px;border:1px solid var(--see-line,var(--border,currentColor));background:var(--see-btn-on,var(--surface-alt,transparent));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:inherit;cursor:pointer}
.wl button:focus-visible,.wl input:focus-visible,.wl a:focus-visible,.wl button[data-lit]{outline:3px solid var(--focus,var(--accent,currentColor));outline-offset:2px}`;

registerModule(
  { type: TYPE, title: 'What’s left', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'How much of a Claude plan’s week and of the month’s API credits is left, from the numbers you type.',
    settings: WHATS_LEFT_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const now = () => (typeof ctx.now === 'function' ? new Date(ctx.now()) : new Date());
    const row = () => state?.get?.() || {};
    let el = null, typing = false, lit = -1, timer = null, fileTimer = null, folder = '', off = () => {}, drawn = '';

    const part = (name, m, share, at, page, where, by) => `<section data-wl="${name}"><h2>${name === 'plan' ? 'Claude plan, this week' : 'API credits, this month'}</h2>
      ${m && !m.over ? `<div class="wl-bar" role="img" aria-label="${Math.round(share)}% left"><i style="width:${share}%"></i></div>` : ''}
      ${m ? m.words.map((w) => `<p>${esc(w)}</p>`).join('') : '<p>Not typed in yet.</p>'}
      <p class="wl-hint">${m && !m.over ? `${typedWords(at, now(), by)} ` : ''}See it: <a href="${page}" target="_blank" rel="noopener">${where}</a></p></section>`;
    function showHtml() {
      const s = row(), t = now(), p = planLeft(s, t), c = creditLeft(s, t);
      return `${part('plan', p, p?.left, s.planAt, PLAN_PAGE, 'your Claude usage page', s.planBy)}
        ${part('credits', c, Math.min(100, (100 * (c?.left || 0)) / num(s.creditOf, 200, 1, 1000)), s.creditAt, CREDIT_PAGE, 'the Billing page, under Promotional credits')}
        <div class="wl-row"><button type="button" data-wl-say>Say it</button><button type="button" data-wl-type>Type the numbers</button>
        ${folder === 'ask' ? '<button type="button" data-wl-allow>Allow the Nimrod folder, to read the weekly check</button>' : ''}</div>`;
    }
    function formHtml() {
      const s = row(), t = now();
      let next = readDay(s.planResets);                 // the same time a week later is a good first guess, and it can be changed
      while (next && next <= t) next = addDays(next, 7);
      const same = next && s.planResets === timeKey(next);
      const ends = readDay(s.creditEnds), ok = ends && daysBetween(t, ends) >= 0;
      return `<form data-wl-form novalidate>
        <fieldset><legend>Claude plan</legend>
          <label>Used so far this week, in percent <input name="planUsed" inputmode="decimal" autocomplete="off" value="${same ? esc(s.planUsed) : ''}"></label>
          <label>The week starts again <input name="planResets" type="datetime-local" value="${next ? timeKey(next) : ''}"></label>
          <p class="wl-hint">On <a href="${PLAN_PAGE}" target="_blank" rel="noopener">your Claude usage page</a>, the weekly limit for all models.</p></fieldset>
        <fieldset><legend>API credits</legend>
          <label>Left, in dollars <input name="credit" inputmode="decimal" autocomplete="off" value="${ok ? esc(s.credit) : ''}"></label>
          <label>The day they end <input name="creditEnds" type="date" value="${ok ? esc(s.creditEnds) : ''}"></label>
          <p class="wl-hint">On <a href="${CREDIT_PAGE}" target="_blank" rel="noopener">the Billing page</a>, under Promotional credits.</p></fieldset>
        <p role="status" data-wl-said></p>
        <div class="wl-row"><button type="submit">Save</button><button type="button" data-wl-cancel>Cancel</button></div></form>`;
    }
    const stops = () => [...el.querySelectorAll('button')];
    function light() {
      const b = stops();
      b.forEach((x) => x.removeAttribute('data-lit'));
      if (lit < 0 || !b.length) return;
      lit = Math.min(lit, b.length - 1);
      b[lit].setAttribute('data-lit', ''); b[lit].scrollIntoView?.({ block: 'nearest' });
    }
    // Drawn again only when what it says changed, so a repaint never takes the focus from somebody on a button.
    function draw(force) {
      if (!el || (typing && !force)) return;
      const html = typing ? formHtml() : showHtml();
      if (html === drawn && !force) return;
      drawn = html; el.innerHTML = html; light();
    }
    const say = () => ctx.output?.say?.(leftWords(row(), now()), { source: TYPE });
    function show(form) { typing = form; if (lit >= 0) lit = 0; draw(true); el.scrollTop = 0; el.querySelector(form ? 'input' : '[data-wl-type]')?.focus(); }
    async function look() {
      const r = await (ctx.readUsage || readUsage)();
      if (!el) return;
      folder = r.state;
      const patch = fromFile(r.usage, row());
      if (patch) state.set(patch);
      draw();
    }
    function onClick(e) {
      const b = e.target?.closest?.('button');
      if (!b) return;
      if ('wlAllow' in b.dataset) (ctx.allowUsage || allowUsage)().then(look); else if ('wlSay' in b.dataset) say(); else if ('wlType' in b.dataset) show(true); else if ('wlCancel' in b.dataset) show(false);
    }
    function onSubmit(e) {
      e.preventDefault();
      const f = e.target.elements;
      const s = row();
      // A half nobody touched is not typed again: saving the plan must not make last week's credits look like today's.
      const kept = (name, was) => f[name].value === was;
      const v = { planUsed: f.planUsed.value, planResets: f.planResets.value, credit: f.credit.value, creditEnds: f.creditEnds.value };
      if (kept('planUsed', f.planUsed.defaultValue) && kept('planResets', f.planResets.defaultValue)) { v.planUsed = ''; v.planResets = ''; }
      if (kept('credit', f.credit.defaultValue) && kept('creditEnds', f.creditEnds.defaultValue)) { v.credit = ''; v.creditEnds = ''; }
      const r = readForm(v, now());
      // Nothing changed, with numbers there already: they were checked and are still right, so they count as typed today.
      if (r.problem && !v.planUsed && !v.planResets && !v.credit && !v.creditEnds) {
        const t = now(), patch = {};
        if (planLeft(s, t) && !planLeft(s, t).over) Object.assign(patch, { planAt: t.getTime(), planBy: 'typed' });
        if (creditLeft(s, t) && !creditLeft(s, t).over) patch.creditAt = t.getTime();
        if (Object.keys(patch).length) { state.set(patch); show(false); return; }
      }
      if (r.problem) { el.querySelector('[data-wl-said]').textContent = r.problem; return; }
      state.set(r.patch); show(false);
    }
    function walk(d) { const n = stops().length; if (!n) return; lit = lit < 0 ? (d > 0 ? 0 : n - 1) : (lit + d + n) % n; light(); }

    return {
      init() {
        const doc = mount.ownerDocument;
        if (!doc.getElementById('whats-left-style')) { const s = doc.createElement('style'); s.id = 'whats-left-style'; s.textContent = STYLE; doc.head.append(s); }
        mount.innerHTML = '<div class="wl" data-whats-left></div>';
        el = mount.firstElementChild;
        el.addEventListener('click', onClick); el.addEventListener('submit', onSubmit);
        const o = state?.subscribe?.(() => draw());
        if (typeof o === 'function') off = o;
        bus.subscribe(`${TYPE}/next`, () => walk(1));
        bus.subscribe(`${TYPE}/prev`, () => walk(-1));
        bus.subscribe(`${TYPE}/select`, () => { if (lit < 0) walk(1); else stops()[lit]?.click(); });
        bus.subscribe(`${TYPE}/back`, () => { if (typing) show(false); });
        timer = setInterval(() => draw(), 60000);        // "in 3 days" becomes "in 2 days" on a screen left open
        // Ten minutes: the file changes once a week, and this only has to beat somebody walking up to a screen left open.
        fileTimer = setInterval(look, 600000);
        draw(); look();
      },
      onResize() {},
      onHide() { state?.flush?.(); },
      destroy() { clearInterval(timer); clearInterval(fileTimer); off(); el = null; },
    };
  },
);
