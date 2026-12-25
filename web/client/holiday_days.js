// holiday_days.js -- THE DAY ITSELF of each holiday the site already knows (round two of the jam, 2026-12-25).
//
// CHECKED FIRST: theme_schedule.js (Design's file, shipped as handed over) knows the same holidays, but as the WINDOW a
// theme shows for (Christmas from Dec 18, Halloween from Oct 25). Anything that counts down to a holiday needs the one
// day, so this file gives that, from the schedule's own checked pieces: easterSunday, thanksgiving, and its tables for
// Lunar New Year and Diwali (both checked against published calendars there, 2026-2035). Nothing here is a new fact.
// Kept apart from the schedule so the schedule stays Design's file, and beside it so a calendar or a reminder can use it too.
//
// LEFT OUT: Harvest (the schedule's own week from the equinox, a guess, not a day anybody counts to).
// HANUKKAH is the evening of the first candle (the eve of 25 Kislev), from the browser's Hebrew calendar, as the schedule
// does. A year outside the Diwali or Lunar New Year tables has no day for that holiday (null), not a guessed one.

import { HOLIDAYS, easterSunday, thanksgiving, LUNAR_NEW_YEAR_DATES, DIWALI_DATES } from './theme_schedule.js';

const fromTable = (t, y) => (t[y] ? new Date(y, t[y][0], t[y][1]) : null);

function hanukkahEve(y) {
  // The browser's Hebrew calendar. 25 Kislev falls between late November and late December.
  let fmt;
  try { fmt = new Intl.DateTimeFormat('en-u-ca-hebrew', { month: 'long', day: 'numeric' }); } catch { return null; }
  for (let d = new Date(y, 10, 20); d.getFullYear() === y; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const p = fmt.formatToParts(d);
    if ((p.find((x) => x.type === 'month') || {}).value === 'Kislev' && +(p.find((x) => x.type === 'day') || {}).value === 25) {
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
    }
  }
  return null;
}

/** Each holiday's day in a year: (year) => Date | null. Labels are the schedule's own. */
export const HOLIDAY_DAY = Object.freeze({
  newYear: (y) => new Date(y, 0, 1),
  lunarNewYear: (y) => fromTable(LUNAR_NEW_YEAR_DATES, y),
  valentines: (y) => new Date(y, 1, 14),
  stPatricks: (y) => new Date(y, 2, 17),
  easter: (y) => easterSunday(y),
  july4: (y) => new Date(y, 6, 4),
  halloween: (y) => new Date(y, 9, 31),
  diwali: (y) => fromTable(DIWALI_DATES, y),
  thanksgiving: (y) => thanksgiving(y),
  hanukkah: (y) => hanukkahEve(y),
  christmas: (y) => new Date(y, 11, 25),
});
export const HOLIDAY_DAY_IDS = Object.freeze(Object.keys(HOLIDAY_DAY));

/** What a holiday is called: the schedule's label, with the evening named for Hanukkah. */
export function holidayLabel(id) {
  const base = HOLIDAYS[id]?.label || id;
  if (id === 'newYear') return "New Year's Day";
  if (id === 'hanukkah') return 'Hanukkah (the first candle)';
  return base;
}

/** The next day of holiday `id` on or after `from` (a Date; only its day counts), looking `years` ahead. Or null. */
export function nextHoliday(id, from = new Date(), years = 2) {
  const f = HOLIDAY_DAY[id];
  if (!f) return null;
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (let y = today.getFullYear(); y <= today.getFullYear() + years; y += 1) {
    const d = f(y);
    if (d && d >= today) return d;
  }
  return null;
}
