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

// ---- days somebody may ask for, beside the ones above (2026-12-25) ----------------------------------------------------
// Mike, of How Many Sleeps: "You could type in Easter or whatever date." These are found when asked for and are not in HOLIDAY_DAY, so no
// panel gains a row of ticks and nothing counts to them by itself. The rules are the United States ones: the federal holidays as the Office of
// Personnel Management lists them, and Mother's Day and Father's Day as the law names them (the second Sunday of May, the third of June).
/** The nth `weekday` (0 is Sunday) of a month; n = -1 is the last one. */
const nth = (y, month, weekday, n) => {
  if (n < 0) { const end = new Date(y, month + 1, 0); return new Date(y, month, end.getDate() - ((end.getDay() - weekday + 7) % 7)); }
  return new Date(y, month, 1 + ((weekday - new Date(y, month, 1).getDay() + 7) % 7) + 7 * (n - 1));
};
const before = (id) => (y) => { const d = HOLIDAY_DAY[id](y); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1); };
const onDay = (month, day) => (y) => new Date(y, month, day);
const ASKED = [      // [what it is called, its day in a year, the other ways to say it]
  ['Martin Luther King Jr. Day', (y) => nth(y, 0, 1, 3), ['mlk day', 'martin luther king day']],
  ['Groundhog Day', onDay(1, 2), []],
  ['Presidents’ Day', (y) => nth(y, 1, 1, 3), ['presidents day', 'washingtons birthday']],
  ['April Fools’ Day', onDay(3, 1), ['april fools', 'april fools day']],
  ['Earth Day', onDay(3, 22), []],
  ['Mother’s Day', (y) => nth(y, 4, 0, 2), ['mothers day']],
  ['Memorial Day', (y) => nth(y, 4, 1, -1), []],
  ['Father’s Day', (y) => nth(y, 5, 0, 3), ['fathers day']],
  ['Juneteenth', onDay(5, 19), []],
  ['Labor Day', (y) => nth(y, 8, 1, 1), []],
  ['Columbus Day', (y) => nth(y, 9, 1, 2), ['indigenous peoples day']],
  ['Veterans Day', onDay(10, 11), []],
  ['Christmas Eve', before('christmas'), ['xmas eve']],
  ['New Year’s Eve', onDay(11, 31), ['new years eve', 'new year eve']],
];
const SAID = { newYear: ['new years', 'new year', 'new years day'], lunarNewYear: ['lunar new year', 'chinese new year'], valentines: ['valentines', 'valentines day'],
  stPatricks: ['st patricks', 'st patricks day', 'saint patricks day'], easter: ['easter', 'easter sunday'], july4: ['july 4th', 'fourth of july', '4th of july', 'independence day'],
  halloween: ['halloween'], diwali: ['diwali'], thanksgiving: ['thanksgiving', 'thanksgiving day'], hanukkah: ['hanukkah', 'chanukah'], christmas: ['christmas', 'christmas day', 'xmas'] };
const plain = (t) => String(t || '').toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** A holiday by any of its names -> { name, dayIn: (year) => Date | null }, or null. PURE. */
export function holidayNamed(text) {
  const t = plain(text);
  if (!t) return null;
  const id = HOLIDAY_DAY_IDS.find((k) => plain(holidayLabel(k)) === t || (SAID[k] || []).includes(t));
  if (id) return { name: holidayLabel(id), dayIn: HOLIDAY_DAY[id] };
  const row = ASKED.find(([name, , also]) => plain(name) === t || also.includes(t));
  return row ? { name: row[0], dayIn: row[1] } : null;
}
