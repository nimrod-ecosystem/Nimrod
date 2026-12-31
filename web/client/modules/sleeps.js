// modules/sleeps.js -- HOW MANY SLEEPS? (type 'sleeps'): how many nights until a day somebody is waiting for (round two of the jam,
// "anything but a game", 2026-12-25).
//
// WHAT IT DOES: the next day big, counted in sleeps (or days), with a moon for each sleep; the days after it in a list. Your own days
// are typed in Settings ("Pancake day, March 2" comes every year; "Trip to the sea, 2027-07-14" comes once). The holidays the site
// already knows are on by default, each one a tick. Left alone it shows the nearest day and turns over at midnight. Nothing waits.
//
// CHECKED FIRST (register.py --find countdown / days until / timer / calendar; the catalog; the repo): the Clock panel's timer,
// stopwatch and Pomodoro count minutes and seconds; call_notice.js counts a call down. Nothing counted days to a day. The holiday
// days come from holiday_days.js, beside this, built from theme_schedule.js's checked dates (no new facts).
// BUILT FROM: settings as data (the one settings menu), control_walk.js (one switch: Next, Say it, every day in the list),
// ctx.output.say, ctx.state (which day is shown), theme roles for every colour.
//
// ASK FOR ANY DAY (2026-12-25). Mike, after trying it: "an interactive calendar version of it ... you could type in Easter or whatever date ...
// how many sleeps till March 6th?" So there is a line to type in (askDay below reads it) and a month to press a day in. Checked for a calendar
// first: rooms have a wall calendar that shows today, and nothing else on the site shows a month, so the month is drawn here. An asked-for day
// is shown until midnight or until another is picked; "Keep this day" puts it with your own.
//
// A SLEEP is a midnight between today and the day: tomorrow is 1 sleep. Days are counted on the screen's own calendar, so a clock
// change in spring or autumn never makes a day of 23 or 25 hours count wrong.

import { dateLocale } from '../date_words.js';
import { registerModule } from '../module.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { createMarkedButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';   // its buttons on the bar while it is picked
import { HOLIDAY_DAY_IDS, holidayLabel, nextHoliday, holidayNamed } from '../holiday_days.js';
import { esc } from '../quiz_flow.js';

export const SLEEPS_TYPE = 'sleeps';
const holidayKey = (id) => `h_${id}`;

// How many days the list shows under the big one. ARGUED: five is a week or two of a family's dates and still fits a phone without
// scrolling; a row, from 0 (only the big one) to 12.
export const LIST_DEFAULT = 5;
// Moons drawn, one a sleep, up to this many; more than that shows the number alone. ARGUED: fourteen (two weeks) fits one row at
// phone width and is the span a child counts on fingers twice; past that, a row of thirty moons is noise, not a count.
export const MOONS_DEFAULT = 14;
// How far ahead a yearly or holiday day is looked for. ARGUED: a year and a bit covers every yearly day; two years lets a holiday
// missing from this year's table still be found next year.
const YEARS_AHEAD = 2;
// The redraw after midnight. ARGUED: a second past it, so the screen's own clock has certainly turned the day over.
export const AFTER_MIDNIGHT_MS = 1000;

export const SLEEPS_DEFAULTS = Object.freeze({
  days: '', countIn: 'sleeps', holidays: 'some', listOf: LIST_DEFAULT, moonsUpTo: MOONS_DEFAULT, sayOnNext: false,
  ...Object.fromEntries(HOLIDAY_DAY_IDS.map((id) => [holidayKey(id), true])),
});

export const SLEEPS_SETTINGS = [
  { key: 'days', label: 'Your days', kind: 'text', default: '', level: 'essential', maxLength: 1200,
    placeholder: 'Pancake day, March 2; Trip to the sea, 2027-07-14',
    note: 'A name, a comma, a date; a semicolon between days. A date without a year comes every year.' },
  // Sleeps by default, ARGUED: it is how a child counts a wait, and the number is the same as days. AGAINST: a grown-up who finds
  // "sleeps" childish; the row.
  { key: 'countIn', label: 'Count in', kind: 'choice', default: 'sleeps', level: 'standard',
    options: [{ value: 'sleeps', label: 'Sleeps (nights to go)' }, { value: 'days', label: 'Days' }] },
  // The site's holidays ON by default, ARGUED: a new panel with nothing typed still has something to count to, and the site already
  // shows these same holidays in its seasonal theme. AGAINST: a home that keeps other holidays; every one is a tick, or all off here.
  { key: 'holidays', label: 'Holidays', kind: 'choice', default: 'some', level: 'standard',
    options: [{ value: 'some', label: 'The ones ticked below' }, { value: 'none', label: 'None, only my days' }] },
  { key: 'listOf', label: 'How many more days the list shows', kind: 'number', min: 0, max: 12, step: 1, default: LIST_DEFAULT, level: 'standard' },
  { key: 'moonsUpTo', label: 'A moon for each sleep, up to', kind: 'number', min: 0, max: 31, step: 1, default: MOONS_DEFAULT, level: 'advanced',
    note: 'Further away than this, only the number shows. 0: no moons.' },
  // Off by default, ARGUED: "Say it" is its own button, and a panel that talked on every step would talk over a room. AGAINST: a
  // person who cannot read the screen; the row.
  { key: 'sayOnNext', label: 'Say each day as it comes up', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No, only on Say it' },
  ...HOLIDAY_DAY_IDS.map((id) => ({ key: holidayKey(id), label: `Holiday: ${holidayLabel(id)}`, default: true, level: 'advanced',
    onLabel: 'Count to it', offLabel: 'Leave it out' })),
  PANEL_BUTTONS_FIELD,
];

const clampInt = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

/** The settings in force, every value checked. PURE. */
export function sleepsConfig(s = {}) {
  const c = { ...SLEEPS_DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
  c.days = String(c.days ?? '');
  if (c.countIn !== 'days') c.countIn = 'sleeps';
  if (c.holidays !== 'none') c.holidays = 'some';
  c.listOf = clampInt(c.listOf, 0, 12, LIST_DEFAULT);
  c.moonsUpTo = clampInt(c.moonsUpTo, 0, 31, MOONS_DEFAULT);
  c.sayOnNext = c.sayOnNext === true;
  for (const id of HOLIDAY_DAY_IDS) c[holidayKey(id)] = c[holidayKey(id)] !== false;
  return c;
}

// --------------------------------------------------------------------------------------------- reading the typed days

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const monthOf = (w) => { const k = String(w).toLowerCase().replace(/\.$/, ''); if (k.length < 3) return -1; return MONTHS.findIndex((m) => m.startsWith(k)); };
const realDay = (y, m, d) => { const t = new Date(y, m, d); return t.getFullYear() === y && t.getMonth() === m && t.getDate() === d; };

/**
 * One typed date -> { month (0-11), day, year|null } or null. Takes 2027-07-14, "March 2", "2 March", "Mar 2 2027", "2 March, 2027".
 * Numbers alone like 3/2 are refused: half the world reads them the other way round. PURE.
 */
export function readDate(text) {
  const t = String(text || '').trim().replace(/,/g, ' ').replace(/\s+/g, ' ');
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) { const y = +m[1], mo = +m[2] - 1, d = +m[3]; return realDay(y, mo, d) ? { month: mo, day: d, year: y } : null; }
  m = /^([A-Za-z.]+) (\d{1,2})(?:st|nd|rd|th)?(?: (\d{4}))?$/.exec(t) || null;
  let mo, d, y;
  if (m) { mo = monthOf(m[1]); d = +m[2]; y = m[3] ? +m[3] : null; }
  else {
    m = /^(\d{1,2})(?:st|nd|rd|th)? ([A-Za-z.]+)(?: (\d{4}))?$/.exec(t);
    if (!m) return null;
    mo = monthOf(m[2]); d = +m[1]; y = m[3] ? +m[3] : null;
  }
  if (mo < 0) return null;
  // A yearly day is checked against a leap year, so February 29 is allowed.
  if (!realDay(y ?? 2028, mo, d)) return null;
  return { month: mo, day: d, year: y };
}

/** The typed days -> { days: [{ name, month, day, year }], skipped: [the parts that could not be read] }. PURE. */
export function readDays(text) {
  const days = [], skipped = [];
  for (const part of String(text || '').split(/[;\n]/)) {
    const p = part.trim();
    if (!p) continue;
    const at = p.indexOf(',');
    const name = at > 0 ? p.slice(0, at).trim() : '';
    const when = at > 0 ? readDate(p.slice(at + 1)) : null;
    if (!name || !when) { skipped.push(p); continue; }
    days.push({ name: name.slice(0, 80), ...when });
  }
  return { days, skipped };
}

const dayOnly = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Sleeps (midnights) from `from` to `to`, counted on the calendar so a clock change cannot shift it. PURE. */
export function sleepsBetween(from, to) {
  const a = dayOnly(from), b = dayOnly(to);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
}

/**
 * The next time a typed day comes, on or after `now`'s day, or null when a one-off day is past. A yearly February 29 comes on
 * February 28 in other years. ARGUED: the day before keeps it in its own month, where somebody looking for it would look. PURE.
 */
export function nextOf(day, now = new Date()) {
  const today = dayOnly(now);
  if (day.year != null) { const d = new Date(day.year, day.month, day.day); return d >= today ? d : null; }
  for (let y = today.getFullYear(); y <= today.getFullYear() + 1; y += 1) {
    const d = realDay(y, day.month, day.day) ? new Date(y, day.month, day.day) : new Date(y, day.month, day.day - 1);
    if (d >= today) return d;
  }
  return null;
}

/** Everything to count to, nearest first: [{ key, name, date, sleeps, yearly, holiday }]. PURE given `now`. */
export function upcomingDays(cfg, now = new Date()) {
  const out = [];
  for (const d of readDays(cfg.days).days) {
    const date = nextOf(d, now);
    if (date) out.push({ key: `mine:${d.name}|${d.month}-${d.day}-${d.year ?? ''}`, name: d.name, date, yearly: d.year == null, holiday: false });
  }
  if (cfg.holidays !== 'none') {
    for (const id of HOLIDAY_DAY_IDS) {
      if (!cfg[holidayKey(id)]) continue;
      const date = nextHoliday(id, now, YEARS_AHEAD);
      if (date) out.push({ key: `holiday:${id}`, name: holidayLabel(id), date, yearly: true, holiday: true });
    }
  }
  for (const e of out) e.sleeps = sleepsBetween(now, e.date);
  return out.sort((a, b) => a.sleeps - b.sleeps || (a.holiday === b.holiday ? a.name.localeCompare(b.name) : a.holiday ? 1 : -1));
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const plusDays = (now, n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
/**
 * What somebody typed -> { name, date }, or { problem } said plainly. Takes a date ("March 6th"), a holiday by name, one of their own days by
 * its name, a weekday, "tomorrow", "in 10 days" or "in two weeks", with or without "how many sleeps until" in front. PURE given `now`.
 */
export function askDay(text, cfg, now = new Date()) {
  const whole = String(text || '').trim().replace(/[?!.\s]+$/, '')
    .replace(/^(?:hey[, ]+)?(?:how many|how long|number of)?\s*(?:more )?(?:sleeps|days|nights)?\s*(?:is it |are there |to go )?(?:until|till|’til|'til|til|to|before)\s+/i, '').trim();
  const said = whole.replace(/^(?:the|my|next|this)\s+/i, '').trim();
  if (!said) return { problem: 'Type a day first, like Easter or March 6.' };
  const low = said.toLowerCase();
  const mine = readDays(cfg?.days).days.find((d) => [low, whole.toLowerCase()].includes(d.name.toLowerCase()));      // "My birthday" may be its whole name
  if (mine) { const date = nextOf(mine, now); return date ? { name: mine.name, date } : { problem: `${mine.name} has already been.` }; }
  const hol = holidayNamed(said);
  if (hol) {
    for (let y = now.getFullYear(); y <= now.getFullYear() + YEARS_AHEAD; y += 1) { const d = hol.dayIn(y); if (d && d >= dayOnly(now)) return { name: hol.name, date: d }; }
    return { problem: `I do not have the next date for ${hol.name}.` };
  }
  if (low === 'today') return { name: 'Today', date: dayOnly(now) };
  if (low === 'tomorrow') return { name: 'Tomorrow', date: plusDays(now, 1) };
  const wd = low.length >= 3 ? WEEKDAYS.findIndex((w) => w === low || w.slice(0, 3) === low) : -1;
  // On a Friday, "Friday" is the next one, a week off: today needs no counting.
  if (wd >= 0) return { name: WEEKDAYS[wd][0].toUpperCase() + WEEKDAYS[wd].slice(1), date: plusDays(now, ((wd - now.getDay() + 6) % 7) + 1) };
  const inN = /^(?:in )?(\w+) (day|night|sleep|week)s?(?: from now)?$/.exec(low);
  if (inN) {
    const n = /^\d+$/.test(inN[1]) ? Number(inN[1]) : /^an?$/.test(inN[1]) ? 1 : NUMBER_WORDS.indexOf(inN[1]);
    // Ten years off is as far as a count of sleeps means anything, and keeps a slip of the finger from making a date nobody has.
    if (n > 0 && n <= 3650) { const by = inN[2] === 'week' ? n * 7 : n; return { name: `In ${n} ${inN[2]}${n === 1 ? '' : 's'}`, date: plusDays(now, by) }; }
  }
  if (/^\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?$/.test(said)) return { problem: 'Write the month as a word, like March 6, so it cannot be read the wrong way round.' };
  const d = readDate(said.replace(/\b(\d{1,2})(st|nd|rd|th) of /i, '$1 ').replace(/^(?:sun|mon|tues?|wed(?:nes)?|thurs?|fri|satur|sat)(?:day)?,? /i, ''));
  if (!d) return { problem: `I could not find “${said.slice(0, 40)}”. Try a holiday, a weekday, or a date like March 6.` };
  const date = nextOf(d, now);
  if (!date) return { problem: 'That day has already been.' };
  return { name: date.toLocaleDateString(dateLocale(), { month: 'long', day: 'numeric', ...(d.year != null ? { year: 'numeric' } : {}) }), date };
}
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ASKED_KEY = 'asked';
/** The saved asked-for day as a row like upcomingDays', or null once it is past or if it was never one. PURE. */
export function askedDay(saved, now = new Date()) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(saved?.date || '') ? readDate(saved.date) : null;
  const date = d && nextOf(d, now);
  return date ? { key: ASKED_KEY, name: String(saved.name || '').slice(0, 80) || dateWords(date, now), date, yearly: false, holiday: false, sleeps: sleepsBetween(now, date) } : null;
}
/** A month as weeks of days, Sunday first, null outside it: [[Date | null x 7]]. PURE. */
export function monthWeeks(y, m) {
  const cells = Array(new Date(y, m, 1).getDay()).fill(null);
  for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d += 1) cells.push(new Date(y, m, d));
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

const DATE_FMT = { weekday: 'long', day: 'numeric', month: 'long' };
const dateWords = (d, now) => d.toLocaleDateString(dateLocale(), d.getFullYear() === now.getFullYear() ? DATE_FMT : { ...DATE_FMT, year: 'numeric' });

/** The count in words: "3 sleeps to go", "1 day to go", "It's today!". PURE. */
export function countWords(n, countIn = 'sleeps') {
  if (n <= 0) return "It's today!";
  const unit = countIn === 'days' ? (n === 1 ? 'day' : 'days') : (n === 1 ? 'sleep' : 'sleeps');
  return `${n} ${unit} to go`;
}

/** What "Say it" says. PURE. */
export function spokenFor(e, cfg, now = new Date()) {
  if (!e) return 'There are no days to count to yet. Add some in Settings.';
  if (e.sleeps <= 0) return `${e.name} is today!`;
  if (e.sleeps === 1) return `${e.name} is tomorrow. ${cfg.countIn === 'days' ? 'One day' : 'One sleep'} to go.`;
  const unit = cfg.countIn === 'days' ? 'days' : 'sleeps';
  return `${e.sleeps} ${unit} until ${e.name}, on ${dateWords(e.date, now)}.`;
}

// --------------------------------------------------------------------------------------------- drawing

const CSS_ID = 'sleeps-css';
const CSS = `
.slp{display:flex;flex-direction:column;gap:.6em;padding:.8em;height:100%;box-sizing:border-box;overflow:auto;color:var(--text)}
.slp-big{background:var(--see-box,var(--surface));border-radius:12px;padding:.8em 1em;text-align:center}
.slp-name{font-size:1.4em;font-weight:700;margin:0;overflow-wrap:anywhere}
.slp-count{font-size:3.2em;font-weight:800;line-height:1.1;margin:.1em 0;color:var(--accent)}
.slp-count small{display:block;font-size:.32em;font-weight:600;color:var(--text)}
.slp-date{margin:0;opacity:.85}
.slp-moons{display:flex;flex-wrap:wrap;justify-content:center;gap:4px;margin:.5em 0 0}
.slp-moons svg{width:18px;height:18px;color:var(--accent)}
.slp-row{display:flex;gap:.5em;flex-wrap:wrap}
.slp-row button,.slp-list button{font:inherit;padding:.5em .9em;border-radius:10px;border:2px solid var(--accent);background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:var(--text);cursor:pointer}
.slp-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.35em}
.slp-list button{width:100%;display:flex;justify-content:space-between;gap:1em;text-align:left;border-width:1px}
.slp-list button[aria-current="true"]{border-width:3px}
.slp-list .slp-n{font-weight:700;white-space:nowrap}
.slp-ask{display:flex;flex-wrap:wrap;gap:.5em;align-items:center}
.slp-ask label{flex:1 1 100%;font-weight:600}
.slp-ask input{flex:1 1 9em;min-width:0;min-height:48px;box-sizing:border-box;font:inherit;padding:.4em .7em;border-radius:10px;border:2px solid var(--border);background:var(--surface);color:var(--text)}
.slp-cal{background:var(--see-box,var(--surface));border-radius:12px;padding:.6em}
.slp-cal-top{display:flex;align-items:center;justify-content:space-between;gap:.5em}
.slp-cal h4{margin:0;font-size:1.15em}
.slp-cal table{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:.4em}
.slp-cal th{font-size:.85em;font-weight:600;padding:.2em 0}
.slp-cal td{padding:1px}
.slp-cal td button{width:100%;min-height:44px;padding:0;border-radius:8px;border:1px solid var(--border);background:transparent;color:var(--text);font:inherit;cursor:pointer}
.slp-cal td button:disabled{opacity:.45;cursor:default}
.slp-cal td button[data-day-has]{border:2px solid var(--accent);font-weight:800}
.slp-cal td button[aria-current="date"]{text-decoration:underline;text-underline-offset:3px;font-weight:800}
.slp-cal td button[aria-pressed="true"]{box-shadow:inset 0 0 0 3px var(--text,currentColor);font-weight:800}
.slp .is-scan,.slp button:focus-visible,.slp input:focus-visible{outline:4px solid var(--scan-ring, var(--focus));outline-offset:2px}
.slp-note{margin:0;font-size:.9em;opacity:.85}`;
function ensureSleepsCss(doc) {
  if (!doc || doc.getElementById?.(CSS_ID)) return;
  const st = doc.createElement('style'); st.id = CSS_ID; st.textContent = CSS; doc.head?.append(st);
}
// A crescent: the moon drawn in the theme's accent, its shadow cut out (no fixed colour).
const MOON = '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M13 2a8 8 0 1 0 5 13.6A7 7 0 0 1 13 2Z"/></svg>';

let panels = 0;
/**
 * The panel, apart from the module runtime (the suite drives this). `state` is { get, set, subscribe }; `say(text)` speaks;
 * `now()` is the time. Returns { next, prev, show(key), sayIt, refresh, shown, list, destroy }.
 */
export function mountSleeps(mount, { state, say = () => {}, now = () => new Date(),
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  let torn = false, timer = null;
  const uid = `slp-ask-${++panels}`;      // two panels on a page each need their own label
  ensureSleepsCss(mount?.ownerDocument);
  const cfg = () => sleepsConfig(state?.get?.() || {});
  const list = () => {
    const all = upcomingDays(cfg(), now()), a = askedDay(state?.get?.()?.asked, now());
    return a ? [...all, a] : all;
  };
  // What is being typed, what came of it, and the month that is open ({ y, m } or null). This screen's only, and not saved.
  let typed = '', problem = '', month = null;
  function shownOf(all) {
    const k = state?.get?.()?.shown;
    return all.find((e) => e.key === k) || all[0] || null;
  }
  function render() {
    if (torn || !mount) return;
    const c = cfg(), t = now(), all = list(), e = shownOf(all);
    const active = mount.ownerDocument?.activeElement, typing = !!active && mount.contains(active) && active.hasAttribute('data-slp-text');
    const caret = typing ? active.selectionStart : null;
    const skipped = readDays(c.days).skipped;
    const big = e ? `<div class="slp-big" data-slp-big data-key="${esc(e.key)}" aria-live="polite">
        <p class="slp-name" data-slp-name>${esc(e.name)}</p>
        <p class="slp-count" data-slp-count>${e.sleeps <= 0 ? esc(countWords(0)) : `${e.sleeps}<small>${esc(countWords(e.sleeps, c.countIn).replace(/^\d+ /, ''))}</small>`}</p>
        <p class="slp-date" data-slp-date>${esc(dateWords(e.date, t))}</p>
        ${e.sleeps > 0 && e.sleeps <= c.moonsUpTo ? `<div class="slp-moons" data-slp-moons role="img" aria-label="${e.sleeps} moons">${MOON.repeat(e.sleeps)}</div>` : ''}
      </div>`
      : `<div class="slp-big" data-slp-big aria-live="polite"><p class="slp-name">No days to count to yet</p>
        <p class="slp-note">Add some in Settings: a name, a comma, and a date, like “Pancake day, March 2”.</p></div>`;
    const at = e ? all.indexOf(e) : -1;
    const rest = all.filter((x) => x !== e && x.key !== ASKED_KEY).slice(0, c.listOf);
    mount.innerHTML = `<div class="slp" data-slp>
      ${big}
      <div class="slp-row" data-bar-has>
        <button type="button" data-slp-next data-bar data-bar-key="next"${all.length < 2 ? ' disabled' : ''}>Next day</button>
        <button type="button" data-slp-say data-bar data-bar-key="say">Say it</button>
        <button type="button" data-slp-month data-bar data-bar-key="month" aria-expanded="${!!month}">${month ? 'Close the calendar' : 'Calendar'}</button>
        ${e?.key === ASKED_KEY ? '<button type="button" data-slp-keep data-bar data-bar-key="keep">Keep this day</button>' : ''}
      </div>
      ${month ? monthHtml(all, e, t) : ''}
      <form class="slp-ask" data-slp-ask><label for="${uid}">How many ${c.countIn} until…</label>
        <input id="${uid}" data-slp-text type="text" maxlength="80" autocomplete="off" placeholder="Easter, Friday, March 6" value="${esc(typed)}">
        <button type="submit" class="n-btn" data-bar-wakes data-slp-find>Count</button></form>
      <p class="slp-note" role="status" data-slp-problem>${esc(problem)}</p>
      ${rest.length ? `<ul class="slp-list" data-slp-list>${rest.map((x) => `<li><button type="button" data-bar-wakes data-slp-pick="${esc(x.key)}">
        <span>${esc(x.name)}</span><span class="slp-n">${esc(countWords(x.sleeps, c.countIn))}</span></button></li>`).join('')}</ul>` : ''}
      ${skipped.length ? `<p class="slp-note" data-slp-skipped>Could not read: ${esc(skipped.join('; '))}. Use a name, a comma, then a date like March 2 or 2027-07-14.</p>` : ''}
      ${at > 0 ? '<p class="slp-note">Showing a later day. The nearest one comes back at midnight.</p>' : ''}
    </div>`;
    if (typing) { const box = mount.querySelector('[data-slp-text]'); box.focus({ preventScroll: true }); try { box.setSelectionRange(caret, caret); } catch { /* not a text box */ } }
  }
  /** One month: today and later can be pressed; a day with something on it says what. */
  function monthHtml(all, e, t) {
    const { y, m } = month, today = dayOnly(t), title = new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const first = y === today.getFullYear() && m === today.getMonth();
    const short = Array.from({ length: 7 }, (_, i) => new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'short' }));      // January 1, 2023 was a Sunday
    const cell = (d) => {
      if (!d) return '<td></td>';
      const on = all.filter((x) => x.key !== ASKED_KEY && isoOf(x.date) === isoOf(d)).map((x) => x.name);
      const words = [dateWords(d, t), ...on].join(', ');
      return `<td><button type="button" data-slp-day="${isoOf(d)}" title="${esc(words)}" aria-label="${esc(words)}"${on.length ? ' data-day-has' : ''}${isoOf(d) === isoOf(today) ? ' aria-current="date"' : ''}`
        + ` aria-pressed="${!!e && isoOf(e.date) === isoOf(d)}"${d < today ? ' disabled' : ''}>${d.getDate()}</button></td>`;
    };
    return `<div class="slp-cal" data-bar-wakes data-slp-cal><div class="slp-cal-top"><button type="button" class="n-btn" data-slp-turn="-1"${first ? ' disabled' : ''}>Earlier</button>
      <h4 aria-live="polite">${esc(title)}</h4><button type="button" class="n-btn" data-slp-turn="1">Later</button></div>
      <table><thead><tr>${short.map((w) => `<th scope="col">${esc(w)}</th>`).join('')}</tr></thead><tbody>
      ${monthWeeks(y, m).map((w) => `<tr>${w.map(cell).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  /** Show a day somebody asked for. One that is already in the list is shown as itself. */
  function showDay({ name, date }) {
    problem = '';
    const have = upcomingDays(cfg(), now()).filter((x) => isoOf(x.date) === isoOf(date));
    const same = have.find((x) => x.name === name) || (name === '' ? have[0] : null);
    if (same) return pick(same);
    const words = name || date.toLocaleDateString(dateLocale(), { month: 'long', day: 'numeric' });
    state?.set?.({ asked: { name: words, date: isoOf(date) } });
    return pick(list().find((x) => x.key === ASKED_KEY));
  }
  function ask(text) {
    typed = String(text ?? '');
    const got = askDay(typed, cfg(), now());
    if (got.problem) { problem = got.problem; render(); return null; }
    typed = '';
    return showDay(got);
  }
  /** Put the asked-for day with the person's own days, as they would have typed it. */
  function keep() {
    const a = askedDay(state?.get?.()?.asked, now());
    if (!a) return;
    const name = a.name.replace(/[,;\n]+/g, ' ').replace(/\s+/g, ' ').trim(), was = cfg().days.trim().replace(/;$/, '');
    const days = `${was ? `${was}; ` : ''}${name}, ${isoOf(a.date)}`;
    if (days.length > 1200) { problem = 'Your days are full. Take one out in Settings first.'; render(); return; }
    state?.set?.({ days, asked: null, shown: `mine:${name}|${a.date.getMonth()}-${a.date.getDate()}-${a.date.getFullYear()}` });
    render();
  }
  function turnMonth(by) { const d = new Date(month.y, month.m + by, 1), t = now(); if (d >= new Date(t.getFullYear(), t.getMonth(), 1)) month = { y: d.getFullYear(), m: d.getMonth() }; render(); }
  function pick(e, { speak = cfg().sayOnNext } = {}) {
    state?.set?.({ shown: e ? e.key : null });
    render();
    if (speak && e) { try { say(spokenFor(e, cfg(), now())); } catch (err) { console.error('sleeps: say', err); } }
    return e;
  }
  function step(dir) {
    const all = list();
    if (!all.length) return null;
    const cur = shownOf(all);
    return pick(all[(all.indexOf(cur) + dir + all.length) % all.length]);
  }
  function sayIt() { const all = list(); const text = spokenFor(shownOf(all), cfg(), now()); try { say(text); } catch (err) { console.error('sleeps: say', err); } return text; }
  // At midnight the counts change and a day that has passed goes; the nearest day is shown again.
  function arm() {
    if (torn) return;
    const t = now(), next = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
    timer = setTimer(() => { timer = null; if (torn) return; state?.set?.({ shown: null, asked: null }); render(); arm(); }, next - t + AFTER_MIDNIGHT_MS);
  }
  const onClick = (ev) => {
    const b = ev.target?.closest?.('button');
    if (!b || !mount.contains(b)) return;
    if (b.hasAttribute('data-slp-next')) step(1);
    else if (b.hasAttribute('data-slp-say')) sayIt();
    else if (b.hasAttribute('data-slp-month')) { const d = shownOf(list())?.date || now(); month = month ? null : { y: d.getFullYear(), m: d.getMonth() }; render(); }
    else if (b.hasAttribute('data-slp-turn')) turnMonth(Number(b.getAttribute('data-slp-turn')));
    else if (b.hasAttribute('data-slp-day')) { const d = readDate(b.getAttribute('data-slp-day')); if (d) showDay({ name: '', date: new Date(d.year, d.month, d.day) }); }
    else if (b.hasAttribute('data-slp-keep')) keep();
    else if (b.hasAttribute('data-slp-pick')) { const k = b.getAttribute('data-slp-pick'); const e = list().find((x) => x.key === k); if (e) pick(e); }
  };
  const onSubmit = (ev) => { ev.preventDefault(); ask(ev.target?.querySelector?.('[data-slp-text]')?.value); };
  const onInput = (ev) => { if (ev.target?.hasAttribute?.('data-slp-text')) typed = ev.target.value; };
  mount?.addEventListener?.('click', onClick);
  mount?.addEventListener?.('submit', onSubmit);
  mount?.addEventListener?.('input', onInput);
  const off = state?.subscribe?.(() => render());
  render(); arm();
  return {
    next: () => step(1), prev: () => step(-1), sayIt, refresh: render, list, ask,
    show: (key) => { const e = list().find((x) => x.key === key); return e ? pick(e) : null; },
    get shown() { return shownOf(list()); },
    destroy() { torn = true; if (timer != null) clearTimer(timer); timer = null; mount?.removeEventListener?.('click', onClick); mount?.removeEventListener?.('submit', onSubmit); mount?.removeEventListener?.('input', onInput); try { off?.(); } catch { /* gone */ } },
  };
}

registerModule(
  { type: SLEEPS_TYPE, title: 'How Many Sleeps?', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'How many sleeps until a day you are waiting for: your own days, the holidays, or any day you type or press on a calendar.',
    settings: SLEEPS_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let panel = null, walk = null;
    const offs = [];
    const bar = createMarkedButtons(ctx, { picked: true, moves: ['next', 'prev', 'select'].map((v) => `${SLEEPS_TYPE}/${v}`) });
    return {
      ...bar.impl,
      init() {
        panel = mountSleeps(mount, { state, now: typeof ctx.now === 'function' ? ctx.now : () => new Date(),
          say: (text) => { if (ctx.output?.say) ctx.output.say(text, { source: SLEEPS_TYPE }); } });
        bar.attach(mount); bar.set(state?.get?.());
        offs.push(state?.subscribe?.((s) => bar.set(s || {})));
        walk = createControlWalk(mount);
        offs.push(bindWalk(bus, SLEEPS_TYPE, walk));
        offs.push(bus.subscribe(`${SLEEPS_TYPE}/say`, () => panel?.sayIt()));
        offs.push(bus.subscribe(`${SLEEPS_TYPE}/next_day`, () => panel?.next()));
        offs.push(bus.subscribe(`${SLEEPS_TYPE}/prev_day`, () => panel?.prev()));
      },
      onResize() {},
      onHide() { state.flush?.(); },
      destroy() {
        bar.destroy();
        for (const o of offs) { try { o?.(); } catch { /* gone */ } }
        try { walk?.destroy(); } catch { /* gone */ }
        try { panel?.destroy(); } catch { /* gone */ }
        panel = null; walk = null;
      },
      __probe: () => ({ shown: panel?.shown?.name || null, sleeps: panel?.shown?.sleeps ?? null }),
    };
  },
);
