// clock_hours.js — 12 OR 24 HOURS, ONCE: WHAT THE CLOCK SAYS, EVERY OTHER TIME ON THE PAGE SAYS TOO. 2026-12-27.
//
// A small screen showed the weather's hours as 00, 01, 02 beside a clock saying 11:09 PM. "12-hour or 24-hour" is the clock's own
// setting (modules/clock.js `hour12`); everything else asked the browser, and that browser's language settings say 24.
//
//   * A clock somebody SET is remembered on this device, so a dashboard with no clock on it agrees too.
//   * A clock nobody set shows 12 hours, so the rest of the page does; that is not remembered (a clock only being tried on a page
//     must not undo what somebody chose).
//   * No clock seen at all: the browser's own way, as before.
// AGAINST a new screen setting that the clock would follow: it is a second place to set one thing, and the clock's is already
// where people look. Two clocks set differently: the one set, or shown, last is followed.

const KEY = 'nimrod:clock-hours';
let set, shown;
try { const v = localStorage.getItem(KEY); if (v === '12' || v === '24') set = v === '12'; } catch { /* no storage: this page only */ }
const watchers = new Set();

/** true: 12 hours. false: 24. undefined: no clock has said, so the browser's own way. */
export const hour12 = () => set ?? shown;

/** The clock tells everybody: `row` is its saved settings, `usual` what it shows when nobody chose. */
export function clockSays(row, usual = true) {
  const was = hour12();
  if (typeof row?.hour12 === 'boolean') {
    set = row.hour12;
    try { localStorage.setItem(KEY, set ? '12' : '24'); } catch { /* this page only */ }
  } else shown = usual;
  if (hour12() !== was) for (const fn of [...watchers]) { try { fn(); } catch (err) { console.error('clock hours', err); } }
}
/** Called when the answer changes, for something already drawn. Returns the way to stop. */
export function onClockHours(fn) { watchers.add(fn); return () => watchers.delete(fn); }

/**
 * To spread into Intl's options: `{ hour: 'numeric', ...hourOptions() }`. PURE given `h12`.
 * `h23`, not `hour12: false`: that one writes just after midnight as 24:05 in American English.
 */
export const hourOptions = (h12 = hour12()) => (h12 === undefined ? {} : h12 ? { hour12: true } : { hourCycle: 'h23' });

/** A time kept as "14:30", as it is shown: "2:30 PM", or left as it is. PURE given `h12`. */
export function shownTime(hhmm, h12 = hour12()) {
  const m = /^(\d\d?):(\d\d)$/.exec(String(hhmm || ''));
  return m && h12 && +m[1] < 24 ? `${+m[1] % 12 || 12}:${m[2]} ${+m[1] < 12 ? 'AM' : 'PM'}` : String(hhmm || '');
}
