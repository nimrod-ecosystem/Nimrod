// Clock — the first default-dashboard module (slice 3a), and now the whole CLOCK FAMILY.
//
// Display-only orientation for a disoriented patient: a large time, the weekday +
// part-of-day ("Tuesday afternoon"), and the date. No inputs, no media, no events.
// Its job in the build order is to establish the default-module + settings-UI
// convention: preferences live in OVERWRITE state, keyed per (user, profile,
// instance), so they persist and travel with the profile.
//
// *** TIMER / STOPWATCH / POMODORO ARE MODES OF THIS MODULE, NOT SEPARATE MODULES. ***
// Mike's own words: "the clock family — clock, timer, stopwatch, Pomodoro as modes not
// modules." A `mode` setting (declared the same way `hour12`/`size`/`tz` already are)
// switches what the panel shows and does; there is still exactly one `type: 'clock'` to
// place on a screen, one gear, one settings menu entry. Nothing about `dependsOn: 'none'`
// changes — a countdown needs nothing the browser doesn't already have, so all four modes
// stay the same good LAST RESORT the clock always was.
//
// *** A NOTE FOR WHOEVER LOOKS AT `sprint.js` NEXT. *** `modules/sprint.js` already
// implements a Pomodoro-shaped work/break timer — but a much bigger one, with a points
// ledger, a task field, voice announcements and a "stacking multiplier" economy built for
// the homeschool curriculum. This mode is deliberately the SMALL one Mike actually asked
// for here: alternating work/break with a visible phase, start/pause/reset, no points, no
// ledger, no voice dependency (importing voice.js would cost this module the
// `dependsOn: 'none'` honesty documented below). The two are not reconciled — that is a
// real question (should the bedside Pomodoro mode and the curriculum's sprint timer become
// one thing?) and it is Mike's to answer, not a judgment call to make silently while adding
// a mode to a different module. Recorded in NOTES_FROM_CODE.md rather than resolved here.
//
// *** AND AN ALARM AND A WORLD CLOCK, AND THE KEYS (2026-11-29). *** Mike: "Clock doesn't show up with the other
// modules in a dashboard on the transport bar. It needs to so you can swap it in/out. It should also be usable for
// timer, alarm, stopwatch, world clock." The timer and the stopwatch were here already, but only the settings could
// reach them, and the clock answered no keys, so the bar left it off (transport_bar.js). Now it answers next / prev /
// select / play / pause (actions.js MODULE_VERBS argues the map), and two more kinds:
//   ALARM   a time of day (`alarmAt`, minutes after midnight in this panel's time zone), on or off, every day,
//           weekdays, weekends or once. It rings (a beep every ALARM_BEEP_EVERY_MS and the pulse) for `alarmRingMs`
//           and then STOPS BY ITSELF: the same rule as the timer's alert, a screen never waits for a press nobody can
//           give. Its sound goes through the screen's audio bus as a short sound (`sfx`), so a call, Hush, the master
//           volume and muting this panel all apply to it. It rings only while this panel is showing the alarm - one
//           kind per panel, as the timer counts only in Timer.
//   WORLD   this panel's time, and under it up to three other places' (`world1`-`world3`), each with how far ahead or
//           behind it is and "tomorrow" or "yesterday" when the date is not the same.
// A TURN CHANGES THE KIND, NEVER WHILE SOMETHING COUNTS. Argued: FOR the turn (next / prev, the Dial) changing the kind
// rather than a timer's length: every kind Mike named is then one turn away with no menu, which is what "usable for"
// asks; the lengths and the alarm time are settings, set once. AGAINST: the Dial's turn would be the natural way to set
// a timer's minutes. Lost on purpose: a timer length is one menu row, and a turn that changed the kind while a timer was
// counting would throw the count away (a kind starts clean), so while anything counts or rings a turn only says so.

import { dateLocale } from '../date_words.js';
import { clockSays, hourOptions } from '../clock_hours.js';
import { registerModule } from '../module.js';
import { createPorts } from '../ports.js';
import { shortSoundLevel } from '../audio_bus.js';
import { flashLimit, minFlashPeriodMs } from '../flash_limit.js';
import { putWords } from '../browser_translate.js';

// *** THE ALERT PULSE AND THE FLASH LIMIT (photosensitivity audit, 2026-09-30). *** The finished
// timer's number pulses (opacity 1 > .3 > 1): one flash a period. Design's period is one second;
// it never goes faster than that, and it goes SLOWER when the screen's limit asks - at 1 a second
// a 1000 ms pulse puts two onsets in one closed second, so it becomes minFlashPeriodMs(1), 1017 ms.
// And it sits behind `prefers-reduced-motion`: the status line ("Time's up") and the chime still
// carry the alert for somebody who asked for no movement.
export const ALERT_PULSE_DESIGN_MS = 1000;
export function alertPulseMs(limit) {
  return Math.max(ALERT_PULSE_DESIGN_MS, Math.ceil(minFlashPeriodMs(limit)));
}

const DEFAULTS = {
  hour12: true, seconds: false, showDate: true, size: 'm', tz: '',
  mode: 'clock',
  // TIMER/POMODORO DURATIONS ARE STORED IN MILLISECONDS AND SHOWN IN MINUTES — the same
  // house rule `photos.js` states for `intervalMs`: one number is comparable, the other is
  // readable, and a menu that displayed "5 minutes" while storing the string "5" would be a
  // menu that looks right and cannot be compared.
  timerMs: 5 * 60 * 1000,
  pomodoroWorkMs: 25 * 60 * 1000,
  pomodoroBreakMs: 5 * 60 * 1000,
  // ALARM (2026-11-29). 7:00 AM: the commonest waking time, and a setting. OFF until somebody turns it on (Mike,
  // 2026-11-30: "The alarm should just default to off until someone sets it"), in the settings or with a press on the
  // panel; it rings only in this kind. A minute of ringing: long enough to be heard from across a room, short enough
  // that nobody being there to stop it costs a minute, not a morning.
  alarmAt: 7 * 60, alarmOn: false, alarmDays: 'daily', alarmRingMs: 60 * 1000, alarmSound: 'soft',
  // WORLD CLOCK (2026-11-29). Three places a long way apart, so the three rows say three different things: a guess,
  // and each is a setting (and "None" leaves a row out).
  world1: 'America/Los_Angeles', world2: 'Europe/London', world3: 'Asia/Tokyo',
};

// The kinds, in the order a turn walks them. Clock first (what a panel is with nothing chosen), then the counting
// kinds, then the alarm and the world clock, and Pomodoro last as the most specialised.
export const MODES = Object.freeze([
  Object.freeze({ value: 'clock', label: 'Clock' }),
  Object.freeze({ value: 'timer', label: 'Timer' }),
  Object.freeze({ value: 'stopwatch', label: 'Stopwatch' }),
  Object.freeze({ value: 'alarm', label: 'Alarm' }),
  Object.freeze({ value: 'world', label: 'World clock' }),
  Object.freeze({ value: 'pomodoro', label: 'Pomodoro' }),
]);
/** The kind `dir` (+1 or -1) away from `mode`, wrapping. An unknown kind steps from Clock. */
export function nextMode(mode, dir = 1) {
  const i = MODES.findIndex((m) => m.value === mode);
  const d = Number(dir) < 0 ? -1 : 1;
  if (i < 0) return d > 0 ? MODES[1].value : MODES[MODES.length - 1].value;
  return MODES[(i + d + MODES.length) % MODES.length].value;
}

// How often a ringing alarm beeps. A cadence, not a preference: one beep every two seconds is an alarm, faster is
// a siren, slower sounds like a timer that finished. The ring's LENGTH is the setting (`alarmRingMs`).
export const ALARM_BEEP_EVERY_MS = 2000;
// WHAT IT SOUNDS LIKE (note KE 3 d, 2026-12-17; Mike, row 2.642: "no notification or alarm should be jarring"). It was an
// 880 Hz tone at 0.2 every two seconds, the harshest sound on the site. Now a setting (`alarmSound`):
//   soft  (the usual) the soft chime's two low triangle notes (room_notify.js 'chime-soft', 523 and 659 Hz), quieter
//         (0.12), coming up to that level over the first three rings (a third, two thirds, then all of it), never above.
//   beep  the old tone, for somebody who sleeps through a soft one. Argued: FOR keeping the beep as the usual, an alarm
//         has to wake people; AGAINST, and it decides it, the ruling, and a screen in a shared room.
export const ALARM_SOUNDS = Object.freeze([
  Object.freeze({ value: 'soft', label: 'A soft chime that starts quietly (the usual)' }),
  Object.freeze({ value: 'beep', label: 'A beep' }),
]);
const SOFT_NOTES = [[523.25, 0, 0.5], [659.25, 0.16, 0.55]];
export const ALARM_FADE_RINGS = 3;

/** "7:30 AM (07:30)": minutes after midnight, in both ways of writing it, so the menu reads for either habit. */
export function alarmLabel(min) {
  const m = ((Math.round(Number(min) || 0) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60); const mm = String(m % 60).padStart(2, '0');
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mm} ${h < 12 ? 'AM' : 'PM'} (${String(h).padStart(2, '0')}:${mm})`;
}
/** The alarm time as the clock shows the time: 12 or 24 hours, as the panel's own setting says. */
export function alarmShown(min, hour12 = true) {
  const m = ((Math.round(Number(min) || 0) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60); const mm = String(m % 60).padStart(2, '0');
  if (!hour12) return `${String(h).padStart(2, '0')}:${mm}`;
  return `${h % 12 === 0 ? 12 : h % 12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
}
// Every quarter hour: 96 choices, a list rather than steps (`picker: true`).
const ALARM_TIMES = Array.from({ length: 96 }, (_, i) => ({ value: i * 15, label: alarmLabel(i * 15) }));
export const ALARM_DAYS = Object.freeze([
  Object.freeze({ value: 'daily', label: 'Every day' }),
  Object.freeze({ value: 'weekdays', label: 'Monday to Friday' }),
  Object.freeze({ value: 'weekends', label: 'Saturday and Sunday' }),
  Object.freeze({ value: 'once', label: 'Once, then off' }),
]);

// The wall clock in `tz` ('' = this device's): year, month, day, weekday (0 = Sunday), hour, minute.
export function wallParts(now, tz) {   // hello_places.js reads the time with it too
  const parts = {};
  for (const p of new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', minute: 'numeric',
    hour12: false, ...(tz ? { timeZone: tz } : {}),
  }).formatToParts(now)) parts[p.type] = p.value;
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return { y: +parts.year, mo: +parts.month, d: +parts.day, wd, h: (+parts.hour) % 24, mi: +parts.minute };
}
/**
 * Is the alarm due in the minute `now` falls in? Returns that minute's key ("2026-11-29T07:00") when it is, else null.
 * The key is what stops one minute ringing twice (a reload, a second tick in the same minute).
 */
export function alarmDue({ alarmAt = DEFAULTS.alarmAt, alarmDays = 'daily' } = {}, now, tz = '') {
  const w = wallParts(now instanceof Date ? now : new Date(now), tz);
  if (w.h * 60 + w.mi !== Number(alarmAt)) return null;
  const weekend = w.wd === 0 || w.wd === 6;
  if (alarmDays === 'weekdays' && weekend) return null;
  if (alarmDays === 'weekends' && !weekend) return null;
  const p2 = (n) => String(n).padStart(2, '0');
  return `${w.y}-${p2(w.mo)}-${p2(w.d)}T${p2(w.h)}:${p2(w.mi)}`;
}

// The world clock's places: a city a person would name, and its zone. Not every zone: the ones whose time somebody is
// likely to want, across every offset that has many people in it.
export const WORLD_ZONES = Object.freeze([
  ['', 'None'],
  ['Pacific/Honolulu', 'Honolulu'], ['America/Anchorage', 'Anchorage'], ['America/Los_Angeles', 'Los Angeles'],
  ['America/Denver', 'Denver'], ['America/Chicago', 'Chicago'], ['America/New_York', 'New York'],
  ['America/Halifax', 'Halifax'], ['America/Sao_Paulo', 'São Paulo'], ['UTC', 'UTC'], ['Europe/London', 'London'],
  ['Europe/Paris', 'Paris'], ['Europe/Berlin', 'Berlin'], ['Africa/Lagos', 'Lagos'], ['Africa/Johannesburg', 'Johannesburg'],
  ['Europe/Athens', 'Athens'], ['Africa/Cairo', 'Cairo'], ['Europe/Moscow', 'Moscow'], ['Asia/Dubai', 'Dubai'],
  ['Asia/Karachi', 'Karachi'], ['Asia/Kolkata', 'Delhi'], ['Asia/Bangkok', 'Bangkok'], ['Asia/Shanghai', 'Beijing'],
  ['Asia/Manila', 'Manila'], ['Asia/Tokyo', 'Tokyo'], ['Asia/Seoul', 'Seoul'], ['Australia/Sydney', 'Sydney'],
  ['Pacific/Auckland', 'Auckland'],
]);
const cityOf = (zone) => (WORLD_ZONES.find(([z]) => z === zone) || [zone, zone])[1];
// Minutes the wall clock in `tz` is from UTC at `now`.
export function offsetMin(now, tz) {
  const w = wallParts(now, tz);
  return Math.round((Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi) - Math.floor(now.getTime() / 60000) * 60000) / 60000);
}
/** "3 hours ahead", "5½ hours behind", "the same time": how `diffMin` reads out loud. */
export function aheadWords(diffMin) {
  const d = Math.round(Number(diffMin) || 0);
  if (d === 0) return 'the same time';
  const a = Math.abs(d); const h = Math.floor(a / 60); const m = a % 60;
  const frac = m === 30 ? '½' : m === 45 ? '¾' : m === 15 ? '¼' : '';
  const n = h === 0 && frac ? `${frac}` : `${h}${frac}`;
  const unit = (h === 1 && !frac) || h === 0 ? 'hour' : 'hours';
  const amount = m && !frac ? `${h} ${h === 1 ? 'hour' : 'hours'} ${m} minutes` : `${n} ${unit}`;
  return `${amount} ${d > 0 ? 'ahead' : 'behind'}`;
}
/**
 * The world clock's rows: for each of `world1`-`world3` that is set, its city, its time (12 or 24 hours, as the panel),
 * how far it is from this panel's zone, and "tomorrow" / "yesterday" when its date is not this panel's.
 */
export function worldRows(cfg, now) {
  const base = cfg.tz || '';
  const here = wallParts(now, base);
  const hereOff = offsetMin(now, base);
  const out = [];
  for (const key of ['world1', 'world2', 'world3']) {
    const zone = cfg[key];
    if (!zone) continue;
    let time;
    try {
      time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', ...hourOptions(cfg.hour12), timeZone: zone }).format(now);
    } catch { continue; }   // a zone this browser does not know: the row is left out, not shown wrong
    const there = wallParts(now, zone);
    const dayDiff = Math.round((Date.UTC(there.y, there.mo - 1, there.d) - Date.UTC(here.y, here.mo - 1, here.d)) / 86400000);
    out.push({ key, zone, city: cityOf(zone), time, ahead: aheadWords(offsetMin(now, zone) - hereOff),
      day: dayDiff > 0 ? 'tomorrow' : dayDiff < 0 ? 'yesterday' : '' });
  }
  return out;
}
const ZONES = [
  ['', 'This device’s own'],
  ['America/New_York', 'Eastern'],
  ['America/Chicago', 'Central'],
  ['America/Denver', 'Mountain'],
  ['America/Los_Angeles', 'Pacific'],
  ['UTC', 'Coordinated Universal Time (UTC)'],
];

// ---------------------------------------------------------------------------------------
// *** FIVE LIVE SETTINGS AND NOT ONE ROW IN THE MENU. ***
// ---------------------------------------------------------------------------------------
//
// This module read all five, honoured all five, and drew its own gear panel to write them --
// and declared none of them. So the only way to change the clock was the gear ON the clock.
//
// THAT IS NOT THE SAME AS "it has settings, just somewhere else". `photos.js` already records
// the case that breaks it: *"on a GRID kiosk that menu currently shows no panel settings at
// all"*. On a bedside screen where panel chrome is not reachable, a clock stuck in 24-hour or
// in the wrong timezone could not be fixed by anybody -- and this is the module whose entire
// job is orienting somebody who is disoriented. Being wrong by an hour matters more here than
// anywhere else on the screen.
//
// Found by an audit rather than by eye: `dev/unread_settings.py`, once it was taught that a
// one-line DEFAULTS is still a DEFAULTS. It had been blind to exactly this shape.
//
// THE GEAR STAYS. Two surfaces for one setting is fine as long as they write the same key,
// which they do -- both go through `state.set` on these names.
const SETTINGS = [
  // ESSENTIAL, all but one, and that is not inflation. Each row is about whether somebody can
  // READ the clock or whether it is telling them the truth, which is the whole module.
  { key: 'hour12', label: 'Clock style', default: true, level: 'essential',
    onLabel: '12-hour (2:30 PM)', offLabel: '24-hour (14:30)', note: 'Other times on this screen, like the weather’s hours, follow it.' },
  { key: 'showDate', label: 'Show the date', default: true, level: 'essential',
    onLabel: 'Yes', offLabel: 'No' },
  { key: 'size', label: 'Size', kind: 'choice', default: 'm', level: 'essential',
    options: [
      { value: 's', label: 'Small' },
      { value: 'm', label: 'Medium' },
      { value: 'l', label: 'Large' },
    ],
    note: 'Ignored when the panel is small enough that the clock sizes itself to fit.' },
  { key: 'tz', label: 'Time zone', kind: 'choice', default: '', level: 'essential',
    options: ZONES.map(([value, label]) => ({ value, label })),
    note: 'A screen in a care facility is not always in the same zone as whoever set it up.' },
  // *** THE MODE ROW. *** What this panel actually is, before anything about how it looks.
  // Essential, same reasoning as `size`/`tz` above: a panel stuck in the wrong mode is a panel
  // nobody at the bedside can fix without this row.
  { key: 'mode', label: 'What this panel shows', kind: 'choice', default: 'clock',
    level: 'essential',
    options: MODES.map((m) => ({ ...m })),
    note: 'A turn of the Dial, or the next and previous keys, changes it too, while nothing is counting.' },
  { key: 'timerMs', label: 'Timer length', kind: 'choice', default: 5 * 60 * 1000,
    level: 'essential', appliesWhen: (v) => (v?.mode || 'clock') === 'timer',
    options: [
      { value: 1 * 60 * 1000, label: '1 minute' },
      { value: 5 * 60 * 1000, label: '5 minutes' },
      { value: 10 * 60 * 1000, label: '10 minutes' },
      { value: 15 * 60 * 1000, label: '15 minutes' },
      { value: 20 * 60 * 1000, label: '20 minutes' },
      { value: 30 * 60 * 1000, label: '30 minutes' },
    ],
    note: 'Only used in Timer mode.' },
  // ADVANCED: a ticking seconds field is motion on a screen somebody sleeps beside, and almost
  // nobody needs it -- but the person who does will go looking for it deliberately.
  { key: 'seconds', label: 'Show seconds', default: false, level: 'advanced',
    onLabel: 'Yes', offLabel: 'No' },
  // Pomodoro's two durations are ADVANCED rather than essential: 25/5 is the standard and
  // correct default for almost everyone who turns this mode on, so the row that matters
  // (which mode) is essential and the rows that tune it are not.
  { key: 'pomodoroWorkMs', label: 'Pomodoro — work stretch', kind: 'choice',
    default: 25 * 60 * 1000, level: 'advanced', appliesWhen: (v) => (v?.mode || 'clock') === 'pomodoro',
    options: [
      { value: 15 * 60 * 1000, label: '15 minutes' },
      { value: 20 * 60 * 1000, label: '20 minutes' },
      { value: 25 * 60 * 1000, label: '25 minutes' },
      { value: 45 * 60 * 1000, label: '45 minutes' },
      { value: 50 * 60 * 1000, label: '50 minutes' },
    ],
    note: 'Only used in Pomodoro mode. 25 minutes is the standard Pomodoro.' },
  { key: 'pomodoroBreakMs', label: 'Pomodoro — break', kind: 'choice',
    default: 5 * 60 * 1000, level: 'advanced', appliesWhen: (v) => (v?.mode || 'clock') === 'pomodoro',
    options: [
      { value: 5 * 60 * 1000, label: '5 minutes' },
      { value: 10 * 60 * 1000, label: '10 minutes' },
      { value: 15 * 60 * 1000, label: '15 minutes' },
    ],
    note: 'Only used in Pomodoro mode.' },
  // THE ALARM (2026-11-29). Its time and whether it is on are essential: an alarm at the wrong time, or one nobody
  // can switch off, is the whole of what can go wrong with it. Which days and how long it rings are tuning.
  { key: 'alarmAt', label: 'Alarm time', kind: 'choice', default: DEFAULTS.alarmAt, level: 'essential', picker: true,
    appliesWhen: (v) => (v?.mode || 'clock') === 'alarm', options: ALARM_TIMES,
    note: 'In this panel’s time zone. A press on the panel turns the alarm on or off.' },
  { key: 'alarmOn', label: 'Alarm', default: false, level: 'essential', onLabel: 'On', offLabel: 'Off',
    appliesWhen: (v) => (v?.mode || 'clock') === 'alarm' },
  { key: 'alarmDays', label: 'Alarm days', kind: 'choice', default: 'daily', level: 'advanced',
    appliesWhen: (v) => (v?.mode || 'clock') === 'alarm', options: ALARM_DAYS.map((d) => ({ ...d })) },
  { key: 'alarmSound', label: 'Alarm sound', kind: 'choice', default: DEFAULTS.alarmSound, level: 'advanced',
    appliesWhen: (v) => (v?.mode || 'clock') === 'alarm', options: ALARM_SOUNDS.map((o) => ({ ...o })) },
  { key: 'alarmRingMs', label: 'Alarm rings for', kind: 'choice', default: DEFAULTS.alarmRingMs, level: 'advanced',
    appliesWhen: (v) => (v?.mode || 'clock') === 'alarm',
    options: [
      { value: 10 * 1000, label: '10 seconds' },
      { value: 30 * 1000, label: '30 seconds' },
      { value: 60 * 1000, label: '1 minute' },
      { value: 5 * 60 * 1000, label: '5 minutes' },
    ],
    note: 'Then it stops by itself. A press stops it sooner.' },
  // THE WORLD CLOCK (2026-11-29): three places, each a list (28 of them, too many to step through one by one).
  ...['world1', 'world2', 'world3'].map((key, i) => ({
    key, label: `World clock, place ${i + 1}`, kind: 'choice', default: DEFAULTS[key], level: 'essential', picker: true,
    appliesWhen: (v) => (v?.mode || 'clock') === 'world',
    options: WORLD_ZONES.map(([value, label]) => ({ value, label })),
  })),
];

// THE PRE-DAWN HOURS GET THEIR OWN NAME, and this is not cosmetic. This module's whole
// job is orienting someone who is disoriented, and at 4:33am it used to read "Monday
// night" — which to anyone reading it means about ten in the evening. Wrong by twenty
// hours, on the one panel whose only purpose is being right about this.
//
// Saying "Monday early morning" is unambiguous: it is genuinely Monday, and "early"
// cannot be mistaken for the evening.
//
// NOT SHARED WITH daypart.js ON PURPOSE. That file schedules content and its bands are
// one real household’s rhythm (morning starts at 6, sleepytime at 21); these bands are how a person
// would describe the hour out loud. Same clock, two different questions, and forcing one
// answer would make one of them wrong.
// EXPORTED so the orientation rules can be tested directly. Both of these carry corrections
// that came back after being fixed -- the pre-dawn naming and the duplicated weekday -- and a
// rule that has regressed once will regress again if nothing is watching it.
export function partOfDay(hour) {
  if (hour < 5) return 'early morning';
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  if (hour < 21) return 'evening';
  return 'night';
}

export function fmt(cfg, now) {
  const zone = cfg.tz ? { timeZone: cfg.tz } : {};
  const time = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric', minute: '2-digit', ...hourOptions(cfg.hour12),
    ...(cfg.seconds ? { second: '2-digit' } : {}), ...zone,
  }).format(now);
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'long', ...zone }).format(now);
  const date = new Intl.DateTimeFormat(dateLocale(),
    { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', ...zone }).format(now);
  // 0–23 hour in the chosen zone, for part-of-day.
  const h = parseInt(new Intl.DateTimeFormat('en-US',
    { hour: 'numeric', hour12: false, ...zone }).format(now), 10) % 24;
  // *** THE WEEKDAY IS SAID ONCE, NOT TWICE. ***
  //
  // Mike, 2026-09-02: *"How many times have I said to lose the wednesday morning?!? There's only
  // a few words there and 2 of them are the day of the week."* On screen it read
  //
  //     1:30 AM  /  Wednesday Early Morning  /  Wednesday, September 2, 2026
  //
  // — three lines, and the same word opening two of them. On the one panel whose entire job is
  // orienting somebody, half the words were spent repeating themselves.
  //
  // This is a REPEAT correction. It was not written down the previous times, which is why it
  // came back; it is in `DECISIONS.md` now.
  //
  // The pre-dawn argument above is untouched and still load-bearing: "early morning" is here so
  // that 4:33am cannot read as the evening. What goes is the duplicated weekday — and only when
  // the date line is actually showing it. With `showDate` off there is nothing else naming the
  // day, so this line keeps it rather than leaving a disoriented person with "early morning" and
  // no idea which one.
  const when = cfg.showDate ? partOfDay(h) : `${weekday} ${partOfDay(h)}`;
  return { time, when, date };
}

// *** DURATION FORMATTING FOR THE TIMER/STOPWATCH/POMODORO MODES. ***
// mm:ss under an hour, h:mm:ss once a stopwatch runs past one — a stopwatch left running
// for a long visit should not read "127:41" when "2:07:41" is what a person actually reads
// off a clock. Rounds rather than floors so the display never sits one second ahead of a
// zero it already reported (see the timer's zero-alert below, which fires on this reaching
// zero — floor would let the DISPLAY hit 0:00 a tick before the alert did).
// EXPORTED for the same reason `partOfDay`/`fmt` are: a rule worth having is a rule worth
// testing directly, without going through a mounted instance.
export function fmtDuration(ms) {
  const total = Math.max(0, Math.round(Number(ms) || 0) / 1000);
  const wholeSecs = Math.round(total);
  const h = Math.floor(wholeSecs / 3600);
  const m = Math.floor((wholeSecs % 3600) / 60);
  const s = wholeSecs % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// What it can be wired to (row 2.878). The hour is a number with the minutes in it (13.5 is half past one), in the place the clock shows,
// and is sent once a minute: nothing that follows a day can be seen to move faster than that.
export const CLOCK_PORTS = [
  { id: 'hour', direction: 'out', class: 'continuous', type: 'number', range: [0, 24], label: 'The time of day' },
  { id: 'minute', direction: 'out', class: 'event', type: 'signal', label: 'A new minute' },
  { id: 'done', direction: 'out', class: 'event', type: 'signal', label: 'The timer is done' },
  { id: 'alarm', direction: 'out', class: 'event', type: 'signal', label: 'The alarm rings' },
];
/** The hour in `tz` (none: this device's), minutes and all. PURE. */
export function hourOf(date, tz) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: 'numeric', hourCycle: 'h23', ...(tz ? { timeZone: tz } : {}) })
      .formatToParts(date).map((x) => [x.type, Number(x.value)]));
    if (Number.isFinite(p.hour) && Number.isFinite(p.minute)) return (p.hour % 24) + p.minute / 60;
  } catch { /* a zone this browser does not know */ }
  return date.getHours() + date.getMinutes() / 60;
}

registerModule(
  // FALLBACK EXPOSURE. A clock needs nothing but the browser - but Mike's point stands:
  // *"even clock can have a fail state if the time/date isn't right."* There is no safe
  // module, only a least-exposed one, which is why the vocabulary is `dependsOn` rather than
  // `cannotFail`. This makes it a good LAST RESORT, not a guarantee.
  { dependsOn: 'none',
    type: 'clock', title: 'Clock', description: 'The time, the day and the date. Useful for somebody who has lost track of all three.',
    ports: CLOCK_PORTS,
    settings: SETTINGS },
  (ctx) => {
    const { mount, state } = ctx;
    let cfg = { ...DEFAULTS };
    let timer = null;
    let ports = null;
    let toldHour = null;
    function tellTime(nowMs) {
      if (!ports) return;
      const h = hourOf(new Date(nowMs), cfg.tz);
      if (h === toldHour) return;
      const first = toldHour === null;
      toldHour = h;
      ports.emit('hour', h);
      if (!first) ports.emit('minute', true);   // appearing is not a minute going by
    }

    // *** THE TESTABILITY SEAM, SAME CONVENTION AS `call.js`'s `ctx.callIO`. ***
    // Nothing here reaches for `Date.now()`/`setInterval` directly — every mode's math runs
    // off `now()`, and the paint loop runs off `setTick`, so a test can hand this a clock it
    // controls by hand and prove the countdown is exact ARITHMETIC rather than a real wait.
    // Absent (the real kiosk, always) these are the ordinary browser globals, so nothing about
    // production behavior changes by this existing.
    const io = ctx.clockIO || {};
    const now = io.now || (() => Date.now());
    const setTick = io.setTick || ((fn, ms) => setInterval(fn, ms));
    const clearTick = io.clearTick || ((id) => clearInterval(id));

    // ---------------------------------------------------------------------------------
    // TIMER — counts down from `cfg.timerMs`, alerts once at zero.
    // ---------------------------------------------------------------------------------
    // `endsAt` (a wall-clock deadline), not an accumulating per-tick countdown — the same
    // shape `call.js`'s ring timer and `sprint.js`'s sprint deadline already use, and for the
    // same reason: a countdown that subtracts a fixed amount every tick drifts by however
    // late each tick actually ran, and a countdown recomputed as `endsAt - now()` cannot drift
    // at all, however irregular the ticks are.
    let timerRunning = false;
    let timerRemainingMs = cfg.timerMs;
    let timerEndsAt = null;
    // TRUE from the first Start until the next Reset. While false, `paint` keeps
    // `timerRemainingMs` synced live to the SETTING — so changing "Timer length" in the gear
    // updates the number on screen immediately. Once it is true the countdown (or the
    // finished 0:00) is left alone: a timer that silently refilled itself the moment it hit
    // zero would erase the very alert it just fired.
    let timerStartedOnce = false;
    let alertUntil = 0;              // the visual/audible alert auto-clears; see fireAlert
    let alertKind = null;

    function timerReset() {
      timerRunning = false; timerEndsAt = null;
      timerRemainingMs = cfg.timerMs;
      timerStartedOnce = false;
    }
    function timerStart() {
      if (timerRunning || timerRemainingMs <= 0) return;
      timerEndsAt = now() + timerRemainingMs;
      timerRunning = true;
      timerStartedOnce = true;
    }
    function timerPause() {
      if (!timerRunning) return;
      timerRemainingMs = Math.max(0, timerEndsAt - now());
      timerRunning = false; timerEndsAt = null;
    }
    // Called every tick. Returns the ms left; fires the zero alert exactly once per run.
    function timerAdvance() {
      if (!timerRunning) return timerRemainingMs;
      const remain = Math.max(0, timerEndsAt - now());
      timerRemainingMs = remain;
      if (remain <= 0) {
        timerRunning = false; timerEndsAt = null;
        fireAlert('timer');
      }
      return timerRemainingMs;
    }

    // ---------------------------------------------------------------------------------
    // STOPWATCH — counts up from zero. `startedAt` carries the elapsed time across a
    // pause/resume the same way: resuming sets `startedAt = now() - elapsedMs`, so the
    // clock never has to remember "how much was banked before the pause" separately.
    // ---------------------------------------------------------------------------------
    let swRunning = false;
    let swElapsedMs = 0;
    let swStartedAt = null;

    function swReset() { swRunning = false; swElapsedMs = 0; swStartedAt = null; }
    function swStart() {
      if (swRunning) return;
      swStartedAt = now() - swElapsedMs;
      swRunning = true;
    }
    function swPause() {
      if (!swRunning) return;
      swElapsedMs = now() - swStartedAt;
      swRunning = false; swStartedAt = null;
    }
    function swAdvance() {
      if (swRunning) swElapsedMs = now() - swStartedAt;
      return swElapsedMs;
    }

    // ---------------------------------------------------------------------------------
    // POMODORO — work/break, alternating, auto-continuing (standard Pomodoro behavior: a
    // finished stretch rolls straight into the next one rather than stopping and waiting to
    // be told). Same `endsAt` shape as the timer, with one addition: on a transition the new
    // deadline is `endsAt += duration` rather than `now() + duration`, so a screen that missed
    // several ticks in a row (a hidden tab, a slow device) still ends each phase at the
    // moment it was SCHEDULED to end, not late by however much time was missed. That is the
    // same drift the timer avoids, carried across a whole run of phases instead of just one.
    // ---------------------------------------------------------------------------------
    function pomoDuration(phase) { return phase === 'work' ? cfg.pomodoroWorkMs : cfg.pomodoroBreakMs; }
    let pomoPhase = 'work';
    let pomoRunning = false;
    let pomoRemainingMs = pomoDuration('work');
    let pomoEndsAt = null;
    // Same reasoning as `timerStartedOnce` above: while a Pomodoro has never been started,
    // its remaining time stays synced to the "work stretch" setting live.
    let pomoStartedOnce = false;

    function pomoReset() {
      pomoRunning = false; pomoEndsAt = null;
      pomoPhase = 'work'; pomoRemainingMs = pomoDuration('work');
      pomoStartedOnce = false;
    }
    function pomoStart() {
      if (pomoRunning) return;
      pomoEndsAt = now() + pomoRemainingMs;
      pomoRunning = true;
      pomoStartedOnce = true;
    }
    function pomoPause() {
      if (!pomoRunning) return;
      pomoRemainingMs = Math.max(0, pomoEndsAt - now());
      pomoRunning = false; pomoEndsAt = null;
    }
    function pomoAdvance() {
      if (!pomoRunning) return pomoRemainingMs;
      // BOUNDED, not a bare `while (true)` — a clock is never allowed to hang the tab it is
      // on, whatever the deadline math says. In practice one or two iterations ever fire.
      for (let guard = 0; guard < 1000; guard += 1) {
        const remain = pomoEndsAt - now();
        if (remain > 0) { pomoRemainingMs = remain; break; }
        pomoPhase = pomoPhase === 'work' ? 'break' : 'work';
        pomoEndsAt += pomoDuration(pomoPhase);
        pomoRemainingMs = Math.max(0, pomoEndsAt - now());
        fireAlert(pomoPhase === 'break' ? 'pomodoro-break' : 'pomodoro-work');
      }
      return pomoRemainingMs;
    }

    // *** THE ALERT: VISUAL ALWAYS, AUDIBLE BEST-EFFORT, AND IT CLEARS ITSELF. ***
    //
    // No import of `voice.js`/`output.js` for this — either would cost the clock the
    // `dependsOn: 'none'` honesty at the top of this file, for a beep. `AudioContext` is a
    // browser primitive, same tier as `setInterval`, so reaching for it directly keeps the
    // clock's dependency footprint exactly what it always was.
    //
    // IT CLEARS ITSELF AFTER A FEW SECONDS RATHER THAN WAITING TO BE DISMISSED. This is the
    // invariant from CLAUDE.md in one small control: a screen must never enter a state only
    // an input can leave, when the person in front of it cannot give that input. Nobody
    // answering a finished timer must not leave the panel stuck flashing red forever — the
    // safe shape is a flash that fades on its own, not a gate that waits for a press.
    function fireAlert(kind) {
      alertKind = kind;
      alertUntil = now() + 4000;
      if (kind === 'timer') ports?.emit('done', true);
      // The level now, not `soundGain`: the bus leaves that at 0 once an alarm has stopped, and the next timer to end was silent.
      beep(kind === 'pomodoro-break' ? 660 : 880, shortSoundLevel(ctx.audio, { through: 'alarm' }));
    }
    // One short beep. `level` is the audio bus's say for this panel (1 with no bus): 0 is silent - a call, Hush, a
    // muted panel - and the visual alert carries on regardless.
    // (KE 3 d) `ring` is which ring of this alarm it is (0 first): the soft sound comes up over ALARM_FADE_RINGS.
    function beep(freq, level = 1, ring = ALARM_FADE_RINGS) {
      const soft = (cfg.alarmSound || DEFAULTS.alarmSound) !== 'beep';
      const fade = soft ? Math.min(1, (Math.max(0, ring) + 1) / ALARM_FADE_RINGS) : 1;
      const peak = (soft ? 0.12 : 0.2) * fade * Math.max(0, Math.min(1, Number(level)));
      if (!(peak > 0.0002)) return;
      const notes = soft ? SOFT_NOTES : [[freq, 0, 0.6]];
      if (io.beep) { io.beep(notes[0][0], peak); return; }   // the test seam: a suite counts beeps instead of hearing them
      try {
        const Ctx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
        if (Ctx) {
          const actx = new Ctx();
          let left = notes.length;
          for (const [f, at, len] of notes) {
            const osc = actx.createOscillator();
            const gain = actx.createGain();
            osc.type = soft ? 'triangle' : 'sine';
            osc.frequency.value = f;
            osc.connect(gain); gain.connect(actx.destination);
            const t = actx.currentTime + at;
            gain.gain.setValueAtTime(0.0001, t);
            gain.gain.exponentialRampToValueAtTime(peak, t + (soft ? 0.06 : 0.02));   // a rounder start when soft
            gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
            osc.start(t);
            osc.stop(t + len + 0.05);
            osc.onended = () => { left -= 1; if (!left) { try { actx.close(); } catch { /* already gone */ } } };
          }
        }
      } catch { /* best effort — the visual alert is the one that always works */ }
    }

    // ---------------------------------------------------------------------------------
    // THE AUDIO BUS (2026-11-29, with the alarm): the clock's beeps are short sounds (`sfx`) on the screen's
    // arbiter, so a call, Hush, the master volume and this panel's own mute apply to them - an alarm going off in
    // the middle of a call would be the worst minute of it. With no bus (a page that passes none) they play as before.
    // ---------------------------------------------------------------------------------
    const audio = ctx.audio || null;
    const AUDIO_ID = `clock:${ctx.instanceId || 'clock'}`;
    let soundGain = 1;
    try { audio?.register?.(AUDIO_ID, { tier: 'sfx', through: 'alarm', onGain: (l) => { soundGain = Number.isFinite(Number(l)) ? Number(l) : 1; } }); }
    catch { /* the bus is advice; the clock works without it */ }

    // ---------------------------------------------------------------------------------
    // ALARM — rings in the minute `alarmAt` names (alarmDue), once per minute however many ticks or reloads land in
    // it (`alarmLast`, saved), for `alarmRingMs`, and then stops by itself. A press stops it sooner.
    // ---------------------------------------------------------------------------------
    let ringUntil = 0;
    let lastBeep = 0;
    let rings = 0;
    const ringing = () => ringUntil > 0 && now() < ringUntil;
    function startRing(nowMs) {
      ringUntil = nowMs + (Number(cfg.alarmRingMs) || DEFAULTS.alarmRingMs);
      lastBeep = nowMs;
      rings = 0;
      ports?.emit('alarm', true);
      try { audio?.setActive?.(AUDIO_ID, true); } catch { /* advice only */ }
      beep(880, soundGain, rings++);
    }
    function stopRing() {
      ringUntil = 0;
      try { audio?.setActive?.(AUDIO_ID, false); } catch { /* advice only */ }
    }
    function alarmTick(nowMs) {
      if (ringUntil > 0) {
        if (nowMs < ringUntil) {
          if (nowMs - lastBeep >= ALARM_BEEP_EVERY_MS) { lastBeep = nowMs; beep(880, soundGain, rings++); }
          return;
        }
        stopRing();                      // it ran its length: stopped by itself, nobody needed
      }
      if (cfg.mode !== 'alarm' || !cfg.alarmOn) return;
      const key = alarmDue(cfg, new Date(nowMs), cfg.tz);
      if (!key || key === cfg.alarmLast) return;
      cfg = { ...cfg, alarmLast: key };  // before the write lands, so the next tick in this minute is not a second ring
      startRing(nowMs);
      state.set({ alarmLast: key, ...(cfg.alarmDays === 'once' ? { alarmOn: false } : {}) });
    }

    // A line under the panel for a moment: what a press or a turn did, or why it did nothing.
    let noteText = ''; let noteUntil = 0;
    function say(text) { noteText = text; noteUntil = now() + 4000; }

    // ---------------------------------------------------------------------------------
    // THE KEYS (actions.js MODULE_VERBS `clock`). A turn changes the kind, never while anything counts or rings.
    // ---------------------------------------------------------------------------------
    const COUNTING = ['timer', 'stopwatch', 'pomodoro'];
    const busy = () => ringing() || timerRunning || swRunning || pomoRunning;
    function turn(dir) {
      if (ringing()) { say('Press to stop the alarm first'); paint(); return; }
      if (busy()) { say('Pause it first, then turn to change what this shows'); paint(); return; }
      const next = nextMode(cfg.mode, dir);
      say(MODES.find((m) => m.value === next)?.label || '');
      state.set({ mode: next });
      paint();
    }
    function press() {
      if (ringing()) { stopRing(); say('Alarm stopped'); paint(); return; }
      if (cfg.mode === 'alarm') {
        const on = !cfg.alarmOn;
        state.set({ alarmOn: on });
        say(on ? 'Alarm on' : 'Alarm off');
        paint();
        return;
      }
      if (COUNTING.includes(cfg.mode)) {
        // A finished timer: a press puts it back to its full length, ready (the next press starts it).
        if (cfg.mode === 'timer' && !timerRunning && timerStartedOnce && timerRemainingMs <= 0) { resetCd(); return; }
        toggleCd();
        return;
      }
      say('Turn for a timer, a stopwatch, an alarm or a world clock');
      paint();
    }
    function play() { if (ringing()) { press(); return; } if (COUNTING.includes(cfg.mode) && !busy()) toggleCd(); }
    function pause() { if (COUNTING.includes(cfg.mode) && busy()) toggleCd(); }

    function paint() {
      const nowMs = now();
      const root = mount.querySelector('.clock');
      if (!root) return;
      root.dataset.size = cfg.size;
      root.dataset.mode = cfg.mode;
      alarmTick(nowMs);
      tellTime(nowMs);

      // The time shows in Clock and in the world clock (this panel's own, above the other places).
      const clockOn = cfg.mode === 'clock';
      const worldOn = cfg.mode === 'world';
      const alarmOn = cfg.mode === 'alarm';
      const counting = COUNTING.includes(cfg.mode);
      mount.querySelector('[data-time]').hidden = !(clockOn || worldOn);
      mount.querySelector('[data-when]').hidden = !clockOn;
      const dateEl = mount.querySelector('[data-date]');
      dateEl.hidden = !clockOn || !cfg.showDate;
      if (clockOn || worldOn) {
        const { time, when, date } = fmt(cfg, new Date(nowMs));
        putWords(mount.querySelector('[data-time]'), time);
        putWords(mount.querySelector('[data-when]'), when);
        putWords(dateEl, date);
      }

      const worldEl = mount.querySelector('[data-world]');
      worldEl.hidden = !worldOn;
      if (worldOn) {
        const rows = worldRows(cfg, new Date(nowMs));
        const list = mount.querySelector('[data-world-list]');
        const sig = JSON.stringify(rows);
        if (list.dataset.sig !== sig) {
          list.dataset.sig = sig;
          list.innerHTML = '';
          for (const r of rows) {
            const li = document.createElement('li');
            li.dataset.zone = r.zone; li.dataset.city = r.key;
            const city = document.createElement('span'); city.className = 'w-city'; city.dataset.cityName = r.key; city.textContent = r.city;
            const t = document.createElement('span'); t.className = 'w-time'; t.dataset.cityTime = r.key; t.textContent = r.time;
            const more = document.createElement('span'); more.className = 'w-more';
            more.textContent = r.day ? `${r.day}, ${r.ahead}` : r.ahead;
            li.append(city, t, more);
            list.append(li);
          }
          if (!rows.length) {
            const li = document.createElement('li'); li.className = 'w-none';
            li.textContent = 'No other places chosen. They are in this panel’s settings.';
            list.append(li);
          }
        }
      }

      const alarmEl = mount.querySelector('[data-alarm]');
      alarmEl.hidden = !alarmOn && !ringing();
      if (alarmOn || ringing()) {
        putWords(mount.querySelector('[data-alarm-time]'), alarmShown(cfg.alarmAt, cfg.hour12));
        const days = ALARM_DAYS.find((d) => d.value === cfg.alarmDays)?.label || '';
        putWords(mount.querySelector('[data-alarm-status]'), ringing() ? 'Alarm'
          : (cfg.alarmOn ? `On · ${days}` : 'Off'));
        putWords(mount.querySelector('[data-alarm-now]'), `Now ${fmt(cfg, new Date(nowMs)).time}`);
        const tog = mount.querySelector('[data-alarm-toggle]');
        putWords(tog, ringing() ? 'Stop' : (cfg.alarmOn ? 'Turn off' : 'Turn on'));
        tog.setAttribute('aria-pressed', cfg.alarmOn ? 'true' : 'false');
      }

      const noteEl = mount.querySelector('[data-note]');
      putWords(noteEl, nowMs < noteUntil ? noteText : '');

      const cdEl = mount.querySelector('[data-cd]');
      cdEl.hidden = !counting;
      // The pulse's period follows the screen's flash limit (read now, so a changed setting lands).
      const pulse = `${alertPulseMs(flashLimit(ctx))}ms`;
      if (root.style.getPropertyValue('--clock-pulse') !== pulse) root.style.setProperty('--clock-pulse', pulse);
      // (Read after the counting kinds have ticked below: a timer reaching zero on this tick alerts on this tick.)
      const paintAlerted = () => {
        root.dataset.alerted = ((counting && now() < alertUntil) || ringing()) ? '1' : '0';
      };
      if (!counting) paintAlerted();
      if (counting) {
        let label; let valueMs; let running; let doneAtZero;
        if (cfg.mode === 'timer') {
          // Never started (or just Reset): track the SETTING live, so changing "Timer
          // length" in the gear updates the number on screen before anybody presses Start.
          if (!timerStartedOnce) timerRemainingMs = cfg.timerMs;
          valueMs = timerAdvance();
          label = 'Timer'; running = timerRunning; doneAtZero = valueMs <= 0;
        } else if (cfg.mode === 'stopwatch') {
          valueMs = swAdvance();
          label = 'Stopwatch'; running = swRunning; doneAtZero = false;
        } else { // pomodoro
          if (!pomoStartedOnce) pomoRemainingMs = pomoDuration(pomoPhase);
          valueMs = pomoAdvance();
          label = pomoPhase === 'work' ? 'Pomodoro — work' : 'Pomodoro — break';
          running = pomoRunning; doneAtZero = false;
        }
        putWords(mount.querySelector('[data-cd-label]'), label);
        putWords(mount.querySelector('[data-cd-value]'), fmtDuration(valueMs));
        const toggleBtn = mount.querySelector('[data-cd-toggle]');
        putWords(toggleBtn, running ? 'Pause' : 'Start');
        // A finished, un-reset timer disables Start rather than silently refilling — see
        // `timerStartedOnce` above. Pomodoro and the stopwatch never reach this state: the
        // stopwatch has no "finished", and Pomodoro rolls into its next phase on its own.
        toggleBtn.disabled = !running && doneAtZero;
        toggleBtn.setAttribute('aria-pressed', running ? 'true' : 'false');
        paintAlerted();
        const alerted = root.dataset.alerted === '1';
        mount.querySelector('[data-cd-status]').textContent =
          alerted ? (alertKind === 'timer' ? "Time's up" : `${pomoPhase === 'work' ? 'Work' : 'Break'} time`)
          : '';
      }
    }

    function toggleCd() {
      if (cfg.mode === 'timer') { timerRunning ? timerPause() : timerStart(); }
      else if (cfg.mode === 'stopwatch') { swRunning ? swPause() : swStart(); }
      else if (cfg.mode === 'pomodoro') { pomoRunning ? pomoPause() : pomoStart(); }
      paint();
    }
    function resetCd() {
      if (cfg.mode === 'timer') timerReset();
      else if (cfg.mode === 'stopwatch') swReset();
      else if (cfg.mode === 'pomodoro') pomoReset();
      alertUntil = 0;
      paint();
    }

    // Reflect saved config into the controls (only when config changes, so a live
    // tick never clobbers a control the user is interacting with).
    function syncControls() {
      mount.querySelectorAll('[data-opt]').forEach((el) => {
        const key = el.dataset.opt;
        if (el.type === 'checkbox') el.checked = !!cfg[key];
        else el.value = cfg[key];
      });
    }

    let prevMode = null;
    // Whenever `mode` actually CHANGES, the mode being switched to starts clean — the
    // reasonable expectation when you turn the dial from Clock to Timer is a fresh Timer,
    // not whatever a previous visit left mid-count. Switching AWAY and back later is the
    // same case: this fires again on the way back in.
    function syncModeState() {
      if (cfg.mode === prevMode) return;
      prevMode = cfg.mode;
      timerReset(); swReset(); pomoReset();
      alertUntil = 0; alertKind = null;    // an old mode's alert must not bleed into a new one
      stopRing();                          // nor a ringing alarm (the menu can change the kind while it rings)
    }

    return {
      init() {
        // (row 2.145 step 3, 2026-10-31) `data-live-words` on the time, the AM/PM and the date: words built while it runs,
        // not words in the code, so the one editor's Words never list them as the site's (editor_words.js).
        mount.innerHTML = `
          <div class="clock" data-size="m" data-mode="clock" data-alerted="0">
            <div class="time" data-time data-live-words>—</div>
            <div class="when" data-when data-live-words></div>
            <div class="date" data-date data-live-words></div>
            <div class="cd" data-cd hidden>
              <div class="cd-label" data-cd-label></div>
              <div class="cd-value" data-cd-value>—</div>
              <div class="cd-status" data-cd-status></div>
              <div class="cd-controls">
                <button type="button" data-cd-toggle aria-label="start or pause">Start</button>
                <button type="button" data-cd-reset aria-label="reset">Reset</button>
              </div>
            </div>
            <div class="world" data-world hidden><ul class="w-list" data-world-list data-live-words></ul></div>
            <div class="cd alarm" data-alarm hidden>
              <div class="cd-label">Alarm</div>
              <div class="cd-value" data-alarm-time data-live-words>—</div>
              <div class="cd-status" data-alarm-status data-live-words></div>
              <div class="al-now" data-alarm-now data-live-words></div>
              <div class="cd-controls">
                <button type="button" data-alarm-toggle aria-label="turn the alarm on or off, or stop it">Turn off</button>
              </div>
            </div>
            <div class="clock-note" data-note role="status" data-live-words></div>
            <button class="gear" data-gear aria-label="clock settings">⚙</button>
            <div class="settings" data-settings hidden>
              <label><input type="checkbox" data-opt="hour12"> 12-hour</label>
              <label><input type="checkbox" data-opt="seconds"> seconds</label>
              <label><input type="checkbox" data-opt="showDate"> date</label>
              <label>size
                <select data-opt="size"><option value="s">S</option><option value="m">M</option><option value="l">L</option></select>
              </label>
              <label>time zone
                <select data-opt="tz">${ZONES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
              </label>
              <label>mode
                <select data-opt="mode">${MODES.map((m) => `<option value="${m.value}">${m.label}</option>`).join('')}</select>
              </label>
            </div>
          </div>`;

        // *** APPENDED AFTER, NOT INLINE AT THE TOP. *** A `<style>` written as the FIRST thing
        // in the template literal above (as this was originally) becomes `mount.firstElementChild`
        // -- and `dev/fit_test.html`'s resize check reads exactly that element's
        // `getBoundingClientRect()` to prove a module notices its box growing. A `<style>` tag
        // has no size, so the check saw "root:0x0" forever, resize or not -- a real regression
        // this exact change introduced, caught by `fit_test.html` (`clock: notices the box grew`)
        // and fixed by matching `call.js`'s own convention: build the style element separately,
        // append it AFTER the real content is already in the DOM. Where a `<style>` tag sits
        // does not change what it styles -- only which element answers `firstElementChild`.
        const style = document.createElement('style');
        style.textContent = `
          .clock .cd{display:flex;flex-direction:column;align-items:center;gap:10px;width:100%}
          .clock .cd-label{font-size:1rem;font-weight:700;color:var(--text-soft);text-transform:uppercase;letter-spacing:.04em}
          .clock .cd-value{font-weight:800;color:var(--text-strong);font-variant-numeric:tabular-nums;
            font-size:clamp(2.2rem, 12cqw, 4.6rem); line-height:1}
          .clock .cd-status{min-height:1.3em;font-size:1rem;font-weight:700;color:var(--accent-warm-deep, #a85f52)}
          @media (prefers-reduced-motion: no-preference){
            .clock[data-alerted="1"] .cd-value{animation:clockAlertPulse var(--clock-pulse, ${ALERT_PULSE_DESIGN_MS}ms) ease-in-out infinite}
          }
          @keyframes clockAlertPulse{0%,100%{opacity:1}50%{opacity:.3}}
          .clock .cd-controls{display:flex;gap:14px;flex-wrap:wrap;justify-content:center}
          .clock .cd-controls button{min-width:120px;min-height:64px;font-size:1.15rem;font-weight:700;
            border-radius:var(--radius, 16px);border:2px solid var(--accent);background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);
            color:var(--text-strong);cursor:pointer;padding:10px 20px}
          .clock .cd-controls button:disabled{opacity:.5;cursor:default}
          .clock .cd-controls button[data-cd-toggle],.clock .cd-controls button[data-alarm-toggle]{background:var(--accent);text-shadow:none;color:var(--on-dark)}
          .clock[data-alerted="1"] .alarm .cd-value{color:var(--accent-warm-deep, #a85f52)}
          .clock .al-now{font-size:1rem;color:var(--text-soft)}
          .clock .world{width:100%;display:flex;justify-content:center}
          .clock .w-list{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:6px;width:min(100%, 34rem)}
          .clock .w-list li{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:12px;align-items:baseline;
            padding:6px 0;border-top:1px solid var(--border, rgba(127,127,127,.3))}
          .clock .w-city{font-weight:700;color:var(--text-strong);font-size:1.15rem}
          .clock .w-time{font-weight:800;color:var(--text-strong);font-variant-numeric:tabular-nums;font-size:1.3rem;text-align:right}
          .clock .w-more{grid-column:1 / -1;font-size:.95rem;color:var(--text-soft)}
          .clock .w-none{color:var(--text-soft)}
          .clock [hidden]{display:none !important}
          .clock .clock-note:empty{display:none}
          .clock .clock-note{font-size:1rem;font-weight:600;color:var(--text-soft);text-align:center}
        `;
        mount.appendChild(style);

        mount.querySelector('[data-gear]').addEventListener('click', () => {
          const s = mount.querySelector('[data-settings]');
          s.hidden = !s.hidden;
        });

        // Each control writes its key into overwrite state (versioned, per profile).
        mount.querySelectorAll('[data-opt]').forEach((el) => {
          el.addEventListener('change', () => {
            const key = el.dataset.opt;
            const value = el.type === 'checkbox' ? el.checked : el.value;
            state.set({ [key]: value });
          });
        });

        // THE ON-PANEL CONTROLS. Real and wired to the real state machines above — not a
        // cosmetic pair of buttons, so a press here does what it says whether it came from a
        // mouse, a touch, or a switch bound to a click on this element.
        mount.querySelector('[data-cd-toggle]').addEventListener('click', toggleCd);
        mount.querySelector('[data-cd-reset]').addEventListener('click', resetCd);
        mount.querySelector('[data-alarm-toggle]').addEventListener('click', press);
        // The keys (2026-11-29): the router turns next / prev / select / play / pause into these for the focused panel.
        if (ctx.rootBus) ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: CLOCK_PORTS } });
        ctx.bus?.subscribe?.('clock/next', () => turn(1));
        ctx.bus?.subscribe?.('clock/prev', () => turn(-1));
        ctx.bus?.subscribe?.('clock/select', () => press());
        ctx.bus?.subscribe?.('clock/play', () => play());
        ctx.bus?.subscribe?.('clock/pause', () => pause());

        // Server is the source of truth: adopt saved config (own writes, first
        // load, or another device via the poller), then repaint.
        state.subscribe((s) => {
          cfg = { ...DEFAULTS, ...s };
          clockSays(s, DEFAULTS.hour12);   // every other time on the page follows (clock_hours.js)
          syncControls();
          syncModeState();
          paint();
        });

        paint();
        timer = setTick(paint, 1000);
      },
      onResize() {},
      // THE ROOM IT NEEDS (panel_give.js). modules.css draws the time at 30% of the panel's height or 16% of its width and stops at 6rem, so over
      // 20rem by 37.5rem it only has more space round it. At the least, the date (6% of the height) is 12 px, the smallest the site uses for a
      // line meant to be read, and the time is 60. The other kinds have buttons or rows of cities, and are measured.
      room: () => {
        if ((cfg.mode || 'clock') !== 'clock') return null;
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        return { least: [20 * rem, 12.5 * rem], best: [37.5 * rem, 20 * rem] };
      },
      onHide() {},
      destroy() {
        clearTick(timer); timer = null;
        stopRing();
        ports?.dispose(); ports = null;
        try { audio?.unregister?.(AUDIO_ID); } catch { /* gone */ }
      },
      // EDIT MODE (edit_mode.js, 2026-10-02): the parts of the clock, each with the rows ABOUT it (its own
      // declared settings, nothing new). It is a digital clock -- no face or hands -- so the parts are the
      // time, the date line, and the timer when one is showing. A press anywhere else chooses the panel.
      editTargets: () => {
        const q = (s) => mount.querySelector(s);
        const shown = (el) => !!el && !el.hidden;
        const out = [];
        // The two lines under the time are two things, each with a place of its own on the face (face.js). With the date off, its row is on
        // the line that is left, so it can be turned on again from there.
        if (shown(q('[data-date]'))) out.push({ id: 'date', label: 'The date', el: q('[data-date]'), keys: ['showDate', 'tz'], help: 'The date under the time.' });
        if (shown(q('[data-when]'))) out.push({ id: 'when', label: 'The part of the day', el: q('[data-when]'), keys: ['showDate', 'tz'], help: 'The line under the time: morning, afternoon, evening, or night.' });
        if (shown(q('[data-time]'))) {
          out.push({ id: 'time', label: 'The time', el: q('[data-time]'), keys: ['hour12', 'seconds', 'size', 'tz'],
            help: 'The time itself: 12 or 24 hours, seconds, its size and its time zone.' });
        }
        if (shown(q('[data-cd]'))) {
          out.push({ id: 'timer', label: 'The timer', el: q('[data-cd]'), keys: ['mode', 'timerMs', 'pomodoroWorkMs', 'pomodoroBreakMs'],
            help: 'What this panel counts: a timer, a stopwatch or a Pomodoro, and for how long.' });
        }
        if (shown(q('[data-alarm]'))) {
          out.push({ id: 'alarm', label: 'The alarm', el: q('[data-alarm]'), keys: ['mode', 'alarmAt', 'alarmOn', 'alarmDays', 'alarmSound', 'alarmRingMs', 'tz'],
            help: 'When the alarm rings, on which days, and for how long.' });
        }
        if (shown(q('[data-world]'))) {
          for (const li of mount.querySelectorAll('[data-city]')) {
            const key = li.dataset.city, name = li.querySelector('[data-city-name]'), at = li.querySelector('[data-city-time]');
            const say = name?.textContent || 'A city';
            if (name) out.push({ id: `${key}-name`, label: `${say}: the name`, el: name, keys: [key], help: 'Which city this is.' });
            if (at) out.push({ id: `${key}-time`, label: `${say}: the time`, el: at, keys: ['hour12'], help: 'The time there now.' });
            out.push({ id: key, label: say, el: li, keys: [key, 'hour12'], help: 'One city: its name, its time, and how far ahead or behind it is.' });
          }
          out.push({ id: 'world', label: 'The other places', el: q('[data-world]'), keys: ['mode', 'world1', 'world2', 'world3', 'hour12'],
            help: 'Which places the world clock shows beside this one.' });
        }
        return out;
      },
    };
  },
);
