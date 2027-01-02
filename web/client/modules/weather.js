// modules/weather.js — THE WEATHER: now, the next few hours, and the next few days, for one place.
//
// Row 2.37 item 4 (docs/for_chat/MIKE_CHANGE_LIST.md, private repo) and room_as_home_20260930.md §7:
// the room's window shows your AI's avatar sometimes, and clicking it gives the weather. This is the
// weather half, as an ordinary module; putting it behind the window is the room's job, later.
//
// *** THE DATA: Open-Meteo (open-meteo.com), NO KEY AND NO ACCOUNT. *** The browser asks it
// directly: the forecast from api.open-meteo.com/v1/forecast, a typed place from
// geocoding-api.open-meteo.com/v1/search. Verified against its docs 2026-09-30. Its terms: the free
// API is for NON-COMMERCIAL use (private or non-profit sites with no subscriptions or ads, personal
// home automation), under 10,000 calls a day, 5,000 an hour, 600 a minute; the data is CC BY 4.0,
// so a credit line is shown under the forecast. A commercial Nimrod would need its paid plan. Listed
// for Mike.
//
// *** NO DEFAULT PLACE, AND NOTHING SENT UNTIL SOMEBODY SETS ONE. *** Until the `place` setting
// holds a town or a latitude and longitude, the panel says how to set one and makes no request at
// all. The setting's label says the place goes to Open-Meteo. What leaves the machine:
//   * a typed NAME goes to the geocoder once (to find it), and only again if the name changes;
//   * the forecast request carries the position ROUNDED TO ONE DECIMAL (about 11 km), the same rule
//     live_weather.js already uses: enough for weather, not enough to find a house;
//   * a typed "lat, lon" never touches the geocoder.
// No geolocation, ever asked on the screen: a browser permission prompt in front of somebody who
// cannot answer it is a state only an input can leave.
//
// *** NEVER A BLANK PANEL. *** The last good forecast is kept (in this panel's state, so it
// survives a reload with no connection) and shown with a plain notice when an update fails or it
// has got old. With no data at all, the panel says it could not reach the weather service and when
// it will try again. A failure is retried at the next scheduled refresh, not sooner: weather does
// not change fast enough to be worth hammering a free service during an outage.
//
// A PICTURE AND WORDS, EVERY TIME. Each icon has a label, and the words sit beside it. Colour is
// never the only signal: the icons are shapes first, coloured by the theme (weather_icons.js).
//
// A SWITCH REACHES IT. `select` with nothing lit reads the weather now aloud (one press: "what's it
// like out?"); `next`/`prev` walk the days and wrap; `select` reads the lit day; `back` goes back to
// now. When a typed name matches several places, `next`/`prev`/`select` walk and pick among them.
//
// HEALTH. It publishes `weather/state` on every scheduled tick, whether or not a place is set (the
// timer runs; with no place it sends nothing to the network), tagged with this panel. So a wedged
// timer is caught as silence, and a panel with no place yet is not. The table row it needs, for
// health.js, is `{ expectMs: 6 h }`: twice the slowest refresh on offer (3 h).
//
// DEFAULTS CHOSEN HERE — each is a setting, or argued where it is not, and all are on Mike's list:
//   * units: "Automatic" — °F where the screen's language says United States (and the few others
//     that use it), °C everywhere else. Wind follows: mph with °F, km/h with °C.
//   * refresh every 30 minutes.
//   * WHAT IS UNDER "NOW" (Mike, 2026-12-27: "I think I would rather have days of the week for the weather forecast generally"): the
//     days. Or the hours, or both, as it was before; a button changes it, and the choice is kept.
//   * THREE AT A TIME (his number: "it can show like the next 3 days, but you can look further ahead if you want"), with Previous and
//     Next, where there was a strip that scrolled sideways. A narrow box shows fewer. So it looks as far ahead as it can, 7 days and
//     12 hours, where it used to stop at 5 and 6: what is further on takes no room now.
//   * THE DAYS AS PEOPLE (row 2.921, his idea of 2026-12-31): one for each day, dressed for it, with the high on their clothes and the cloud, rain or
//     snow over them. A choice beside the boxes, which stay the default: they say more in less room.
//   * HOW IT LOOKS, AND HOW MUCH, FROM THE BAR (row 2.953; Mike, 2027-01-02: "on the control tab of the transport bar. I'd like to be able to
//     choose like how it's visualized ... how many days to show"). Two buttons that open into their choices, and are the same two settings as
//     in the menu: `daysAs` (boxes, people, houses, or a graph by hour) and `atOnce`, or `graphHours` for a graph. Two presses each.
//     AGAINST one button that goes to the next look at each press: one press for a near one, but five looks are a guess at which comes next.
//   * NOT settings, argued in place below: the 1-decimal rounding (COORD_DECIMALS), five geocoder
//     matches (MATCHES), a 20 s request timeout (FETCH_TIMEOUT_MS), "old" after two missed refreshes
//     (STALE_AFTER_REFRESHES).

import { hourOptions, onClockHours } from '../clock_hours.js';
import { registerModule } from '../module.js';
import { iconSvg } from '../weather_icons.js';
import { dayPersonSvg, personForScene, DAY_PEOPLE } from '../weather_people.js';
import { scenePlaces, setScenePeople, peopleStand, onPeopleDrawn, peopleSpots, peopleFaces } from '../scene_people.js';
import { shownScene, shownSceneOwn, FADE_MS } from '../livescene.js';
import { dayHouseSvg } from '../weather_houses.js';
import { lineSvg } from '../chart_line.js';
import { createPanelButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';
import { reachTrouble, cantReachWords, cantReachWhy } from '../outside_reach.js';
// (row 2.814) The place lookup is shared: the site's one location (my_place.js) uses it too.
import { OPEN_METEO_GEOCODE, OPEN_METEO_HOST, COORD_DECIMALS, MATCHES, FETCH_TIMEOUT_MS, roundCoord, typedPosition, geocodeUrl, placesFrom, getJson, placeShort, askMyPlace } from '../my_place.js';
export { OPEN_METEO_GEOCODE, COORD_DECIMALS, MATCHES, FETCH_TIMEOUT_MS, roundCoord, geocodeUrl, placesFrom };

export const OPEN_METEO_FORECAST = 'https://api.open-meteo.com/v1/forecast';
export const CREDIT = 'Weather data by Open-Meteo.com (CC BY 4.0)';

export const REFRESH_OPTIONS = Object.freeze([15, 30, 60, 120, 180]);   // minutes
export const MAX_REFRESH_MIN = Math.max(...REFRESH_OPTIONS);
// Data is called old once this many refreshes have gone by without a new one, even if no request
// visibly failed (a sleeping laptop, a suspended tab). One missed refresh is ordinary; two is news.
export const STALE_AFTER_REFRESHES = 2;
export const MAX_HOURS = 12;
export const MAX_DAYS = 7;
export const GRAPH_HOURS = Object.freeze([12, 24, 48]);   // half a day, a day, two: past that, a day says more than its hours do

// Countries (by the screen's locale region) that read temperature in Fahrenheit.
const FAHRENHEIT_REGIONS = new Set(['US', 'LR', 'MM', 'PR', 'GU', 'VI', 'AS', 'MP', 'BS', 'KY', 'PW', 'FM', 'MH']);

const SETTINGS = [
  { key: 'place', label: 'A different place for this panel (sent to Open-Meteo to look up the weather)', kind: 'text', default: '', level: 'standard',
    note: 'Empty: your location, set once for the whole site in Settings, People. Or a town name, or a latitude and longitude (the two numbers that mark a spot on a map), like 40.7, -74.0. The name, or the position '
      + 'rounded to about 11 km, is sent to Open-Meteo (open-meteo.com), a free weather service. Nothing is sent until a place is set.' },
  { key: 'units', label: 'Temperature', kind: 'choice', default: 'auto', level: 'standard',
    options: [{ value: 'auto', label: 'Automatic (from the screen’s language)' },
      { value: 'f', label: '°F, wind in mph' }, { value: 'c', label: '°C, wind in km/h' }] },
  { key: 'refreshMin', label: 'Check for new weather every', kind: 'choice', default: 30, level: 'advanced',
    options: REFRESH_OPTIONS.map((m) => ({ value: m, label: m < 60 ? `${m} minutes` : `${m / 60} hour${m === 60 ? '' : 's'}` })) },
  { key: 'show', label: 'Under the weather now, show', kind: 'choice', default: 'days', level: 'essential',
    options: [{ value: 'days', label: 'The days' }, { value: 'hours', label: 'The hours' }, { value: 'both', label: 'Both' }] },
  { key: 'daysAs', label: 'Show it as', kind: 'choice', default: 'boxes', level: 'essential',
    options: [{ value: 'boxes', label: 'Boxes with a picture (standard)' }, { value: 'people', label: 'People dressed for the weather' },
      { value: 'houses', label: 'Houses, with the weather over them (beta)' }, { value: 'graph-temp', label: 'A graph of the temperature by hour (beta)' },
      { value: 'graph-rain', label: 'A graph of the chance of rain or snow by hour (beta)' },
      { value: 'scene', label: 'People in the background scene, where it has places for them (beta)' }],
    note: 'Also on the bar when this panel is picked, with how many. In the scene: the concert stage and the medieval village have places, and so does a scene with a concert in it. The words and numbers stay in this panel.' },
  { key: 'graphHours', label: 'Hours on a graph', kind: 'choice', default: 24, level: 'standard', options: GRAPH_HOURS.map((n) => ({ value: n, label: String(n) })) },
  { key: 'falls', label: 'Rain and snow move, over the people and houses', kind: 'toggle', default: true, level: 'standard' },
  { key: 'atOnce', label: 'How many at a time', kind: 'choice', default: 3, level: 'standard',
    options: [...[2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: String(n) })), { value: 0, label: 'As many as fit' }],
    note: 'Previous and Next show the rest. A narrow panel shows fewer.' },
  { key: 'hours', label: 'Hours ahead, at most', kind: 'number', default: MAX_HOURS, min: 0, max: MAX_HOURS, step: 1, level: 'standard' },
  { key: 'days', label: 'Days ahead, at most', kind: 'number', default: MAX_DAYS, min: 1, max: MAX_DAYS, step: 1, level: 'standard' },
  PANEL_BUTTONS_FIELD,
];
// The least room one day or hour gets, in px: "Tomorrow" at the smallest size its words are drawn, and a little air.
export const LEAST_WIDE = 72;
/** How many fit side by side: what was asked for (0: any number), and no more than the box has room for. PURE. */
export const howMany = (asked, width) => Math.max(1, Math.min(Number(asked) > 0 ? Number(asked) : Infinity, Math.floor((width || 0) / LEAST_WIDE) || 1));
/** Where a row of `len` starts after moving on (1) or back (-1) by `n`, never past either end. PURE. */
export const moveOn = (from, d, n, len) => Math.min(Math.max(from + d * n, 0), Math.max(0, len - n));
export const DEFAULTS = Object.freeze(Object.fromEntries(SETTINGS.map((s) => [s.key, s.default])));

// WHAT THE BAR OFFERS. Short words: the bar says which panel it is for. Three, five, seven or all of them, and the menu has the rest: each one more
// is one more stop for a switch.
const LOOKS = Object.freeze([['boxes', 'Standard'], ['people', 'People'], ['houses', 'Houses'], ['graph-temp', 'Temp graph', 'a graph of the temperature, hour by hour'],
  ['graph-rain', 'Rain graph', 'a graph of the chance of rain or snow, hour by hour'],
  ['scene', 'In the scene', 'the people stand in the background, and this panel keeps the words and numbers']]);   // short: on a phone's bar a long word is cut in two
const AMOUNTS = Object.freeze([3, 5, 7, 0]);

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------------------------------------------------------------------------------------
// PURE HELPERS — exported so the suite checks the rules without a DOM or a network
// ---------------------------------------------------------------------------------------

// WMO weather codes, as Open-Meteo documents them, in plain words. `short` fits under an hour.
const CODES = {
  0: ['Clear', 'Clear', 'clear'], 1: ['Mostly clear', 'Clear', 'clear'], 2: ['Partly cloudy', 'Some cloud', 'partly'],
  3: ['Cloudy', 'Cloudy', 'cloud'], 45: ['Fog', 'Fog', 'fog'], 48: ['Freezing fog', 'Fog', 'fog'],
  51: ['Light drizzle', 'Drizzle', 'drizzle'], 53: ['Drizzle', 'Drizzle', 'drizzle'], 55: ['Heavy drizzle', 'Drizzle', 'drizzle'],
  56: ['Freezing drizzle', 'Icy', 'sleet'], 57: ['Heavy freezing drizzle', 'Icy', 'sleet'],
  61: ['Light rain', 'Rain', 'rain'], 63: ['Rain', 'Rain', 'rain'], 65: ['Heavy rain', 'Heavy rain', 'rain'],
  66: ['Freezing rain', 'Icy rain', 'sleet'], 67: ['Heavy freezing rain', 'Icy rain', 'sleet'],
  71: ['Light snow', 'Snow', 'snow'], 73: ['Snow', 'Snow', 'snow'], 75: ['Heavy snow', 'Heavy snow', 'snow'],
  77: ['Snow grains', 'Snow', 'snow'],
  80: ['Light showers', 'Showers', 'rain'], 81: ['Showers', 'Showers', 'rain'], 82: ['Heavy showers', 'Heavy rain', 'rain'],
  85: ['Light snow showers', 'Snow', 'snow'], 86: ['Heavy snow showers', 'Heavy snow', 'snow'],
  95: ['Thunderstorm', 'Storm', 'storm'], 96: ['Thunderstorm with hail', 'Storm', 'storm'],
  99: ['Thunderstorm with heavy hail', 'Storm', 'storm'],
};

/** A WMO code in words, and which picture goes with it. Day or night changes only the picture. */
export function describeCode(code, isDay = true) {
  const row = code == null || code === '' ? null : CODES[Number(code)];
  if (!row) return { words: 'Unknown weather', short: 'Unknown', icon: 'unknown', snow: false };
  const [words, short, kind] = row;
  const night = isDay === false || isDay === 0;
  const icon = kind === 'clear' ? (night ? 'moon' : 'sun') : kind === 'partly' ? (night ? 'partly-night' : 'partly-day') : kind;
  return { words, short, icon, snow: kind === 'snow' };
}

/**
 * What the `place` setting says: nothing, a position, or a name to look up. A remembered pick is
 * used only while the setting still says the name it was picked for.
 */
export function resolvePlace(text, chosen = null) {
  const t = String(text == null ? '' : text).trim();
  if (!t) return { kind: 'none' };
  const at = typedPosition(t);
  if (at) return { kind: 'coords', ...at, name: `${at.lat}, ${at.lon}`, key: `${at.lat},${at.lon}` };
  if (chosen && chosen.query === t && Number.isFinite(chosen.lat) && Number.isFinite(chosen.lon)) {
    const la = roundCoord(chosen.lat), lo = roundCoord(chosen.lon);
    return { kind: 'chosen', lat: la, lon: lo, name: String(chosen.name || t), key: `${la},${lo}` };
  }
  return { kind: 'search', query: t };
}

/** Temperature or wind units for a preference: 'f' | 'c'. "auto" reads the screen's locale. */
export function resolveUnits(pref, lang = (typeof navigator !== 'undefined' && navigator.language) || 'en-US') {
  if (pref === 'f' || pref === 'c') return pref;
  let region = '';
  try { region = new Intl.Locale(lang).maximize().region || ''; } catch { region = (/[-_]([A-Za-z]{2})\b/.exec(lang || '') || [])[1] || ''; }
  return FAHRENHEIT_REGIONS.has(region.toUpperCase()) ? 'f' : 'c';
}
export const temp = (c, units) => (Number.isFinite(c) ? Math.round(units === 'f' ? c * 9 / 5 + 32 : c) : null);
export const windWords = (kmh, units) => (!Number.isFinite(kmh) ? ''
  : units === 'f' ? `${Math.round(kmh / 1.609344)} mph` : `${Math.round(kmh)} km/h`);

/** The forecast request. Always metric: units are converted here, so switching them needs no request. */
export function forecastUrl({ lat, lon }, days = DEFAULTS.days) {
  const d = Math.min(Math.max(Math.round(Number(days)) || 1, 2), MAX_DAYS);   // at least 2, so 12 hours can cross midnight
  return `${OPEN_METEO_FORECAST}?latitude=${roundCoord(lat)}&longitude=${roundCoord(lon)}`
    + '&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,snow_depth'
    + '&hourly=temperature_2m,weather_code,precipitation_probability,is_day'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
    + `&timezone=auto&forecast_days=${d}`;
}

const num = (v) => (v == null || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));

/**
 * Open-Meteo's answer -> the little model this panel draws. Times stay as the PLACE's local clock
 * strings (timezone=auto), so "3 PM" is 3 PM where the weather is. Throws on an answer with no
 * current temperature: a malformed reply is a failed update, not a blank one.
 */
export function normalizeForecast(json) {
  const cur = json?.current;
  const t = num(cur?.temperature_2m);
  if (!cur || t == null || typeof cur.time !== 'string') throw new Error('weather: no current reading in the answer');
  const now = { time: cur.time, tempC: t, feelsC: num(cur.apparent_temperature), code: num(cur.weather_code),
    isDay: cur.is_day !== 0, windKmh: num(cur.wind_speed_10m), snowM: num(cur.snow_depth) };
  const h = json.hourly || {};
  const hours = [];
  (Array.isArray(h.time) ? h.time : []).forEach((time, i) => {
    if (hours.length >= MAX_HOURS || typeof time !== 'string' || time <= cur.time) return;
    hours.push({ time, tempC: num(h.temperature_2m?.[i]), code: num(h.weather_code?.[i]),
      rainPct: num(h.precipitation_probability?.[i]), isDay: h.is_day?.[i] !== 0 });
  });
  // For a graph, further ahead: the two numbers it draws and no more, since this is kept with the panel.
  const later = (Array.isArray(h.time) ? h.time : []).map((time, i) => ({ time, tempC: num(h.temperature_2m?.[i]), rainPct: num(h.precipitation_probability?.[i]) }))
    .filter((x) => typeof x.time === 'string' && x.time > cur.time).slice(0, Math.max(...GRAPH_HOURS));
  const d = json.daily || {};
  const days = (Array.isArray(d.time) ? d.time : []).slice(0, MAX_DAYS).map((date, i) => ({
    date, code: num(d.weather_code?.[i]), maxC: num(d.temperature_2m_max?.[i]), minC: num(d.temperature_2m_min?.[i]),
    rainPct: num(d.precipitation_probability_max?.[i]),
  }));
  return { now, hours, days, later };
}

const utcFromLocal = (s) => {   // 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:MM', read as a wall clock
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(s || ''));
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0))) : null;
};
/** "3 PM" (or "15"), as the clock is set (clock_hours.js), for a place-local time string. */
export function hourLabel(time) {
  const d = utcFromLocal(time);
  if (!d) return '';
  try { return new Intl.DateTimeFormat(undefined, { hour: 'numeric', ...hourOptions(), timeZone: 'UTC' }).format(d); }
  catch { return `${String(d.getUTCHours()).padStart(2, '0')}:00`; }
}
/** "Today", "Tomorrow", then the weekday. `long` for speech. */
export function dayLabel(date, index, { long = false } = {}) {
  if (index === 0) return 'Today';
  if (index === 1) return 'Tomorrow';
  const d = utcFromLocal(date);
  if (!d) return '';
  try { return new Intl.DateTimeFormat(undefined, { weekday: long ? 'long' : 'short', timeZone: 'UTC' }).format(d); }
  catch { return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]; }
}
/** A local clock time for "not updated since ...": this machine's clock, since it is our fetch time. */
export function sinceWords(ms, nowMs = Date.now()) {
  if (!ms) return '';
  const d = new Date(ms);
  let time;
  try { time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', ...hourOptions() }).format(d); }
  catch { time = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; }
  if (new Date(nowMs).toDateString() === d.toDateString()) return time;
  let day;
  try { day = new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(d); } catch { day = ''; }
  return `${day} ${time}`.trim();
}

const chanceWords = (pct, snow, { spoken = false } = {}) => {
  if (pct == null) return '';
  const what = snow ? 'snow' : 'rain';
  if (spoken) return pct === 0 ? `no chance of ${what}` : `${Math.round(pct)} percent chance of ${what}`;
  return `${what[0].toUpperCase()}${what.slice(1)} ${Math.round(pct)}%`;
};

/** The weather now, as a sentence to read aloud. */
export function spokenNow(model, units, { place = '', staleSince = '' } = {}) {
  if (!model?.now) return 'There is no weather yet.';
  const n = model.now;
  const c = describeCode(n.code, n.isDay);
  const where = placeShort(place);
  const parts = [`${staleSince ? `This is from ${staleSince}. ` : ''}Now${where ? ` in ${where}` : ''}: ${temp(n.tempC, units)} degrees, ${c.words.toLowerCase()}.`];
  const feels = temp(n.feelsC, units);
  if (feels != null && feels !== temp(n.tempC, units)) parts.push(`Feels like ${feels}.`);
  const today = model.days?.[0];
  if (today) parts.push(spokenDay(model, 0, units, { lead: 'Today' }));
  return parts.join(' ');
}
/** The hours ahead (MAX_HOURS of them): the lowest and highest, and the best chance of rain or snow. PURE. */
export function aheadOf(model) {
  const of = (k) => (model?.hours || []).map((h) => h[k]).filter((v) => v != null);
  const t = of('tempC'), r = of('rainPct');
  return { minC: t.length ? Math.min(...t) : null, maxC: t.length ? Math.max(...t) : null, rainPct: r.length ? Math.max(...r) : null };
}
/** What a graph of the hours shows: { kind, buckets, words, title, opts }, or null with nothing to draw. `kind`: 'temp' or 'rain'. PURE. */
export function hourGraph(model, kind, hours, units) {
  const rain = kind === 'rain', list = (model?.later || model?.hours || []).slice(0, hours);
  const buckets = list.map((h) => ({ label: hourLabel(h.time), value: rain ? h.rainPct : temp(h.tempC, units) }));
  const has = buckets.map((b, i) => [b.value, i]).filter(([v]) => v != null);
  if (has.length < 2) return null;
  const hi = has.reduce((a, b) => (b[0] > a[0] ? b : a)), lo = has.reduce((a, b) => (b[0] < a[0] ? b : a)), n = list.length;
  const night = list.findIndex((h) => h.time.slice(0, 10) !== list[0].time.slice(0, 10));
  const when = (i) => `${buckets[i].label}${night > 0 && i >= night ? ` ${n > 24 ? dayLabel(list[i].time, 2, { long: true }) : 'tomorrow'}` : ''}`;
  const marks = list.map((h, i) => ({ i, label: dayLabel(h.time, 2) })).filter(({ i }) => i > 0 && list[i].time.slice(0, 10) !== list[i - 1].time.slice(0, 10));
  const title = `${rain ? 'Chance of rain or snow' : 'Temperature'}, next ${n} hours`;
  if (rain) return { kind, buckets, marks, title, words: hi[0] === 0 ? 'None expected.' : `Most likely at ${when(hi[1])}: ${hi[0]} percent.`, opts: { min: 0, max: 100, ticks: [0, 50, 100], unit: '%', bars: true } };
  const min = Math.floor(lo[0] / 5) * 5, up = Math.max(Math.ceil(hi[0] / 5) * 5, min + 5), max = up - min > 5 && (up - min) % 10 ? up + 5 : up;   // so the line in the middle is a whole number too
  return { kind, buckets, marks, title, words: `High ${hi[0]} at ${when(hi[1])}, low ${lo[0]} at ${when(lo[1])}.`, opts: { min, max, ticks: max - min > 5 ? [min, (min + max) / 2, max] : [min, max], unit: '°' } };
}
/** One day, as a sentence. */
export function spokenDay(model, i, units, { lead = '' } = {}) {
  const d = model?.days?.[i];
  if (!d) return 'There is no forecast for that day.';
  const c = describeCode(d.code, true);
  const bits = [c.words.toLowerCase()];
  if (d.maxC != null) bits.push(`high ${temp(d.maxC, units)}`);
  if (d.minC != null) bits.push(`low ${temp(d.minC, units)}`);
  const ch = chanceWords(d.rainPct, c.snow, { spoken: true });
  if (ch) bits.push(ch);
  return `${lead || dayLabel(d.date, i, { long: true })}: ${bits.join(', ')}.`;
}

// ---------------------------------------------------------------------------------------
// THE MODULE
// ---------------------------------------------------------------------------------------

registerModule(
  { type: 'weather', title: 'Weather', core: 'new',
    description: 'The weather now, the next few hours and the next few days, where you are or for a place you set. '
      + 'The place is sent to Open-Meteo, a free weather service. Nothing is sent until a place is set.',
    // `network`: it needs the internet to update, and shows the last weather it had without it.
    dependsOn: 'network', importance: 'optional', settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const now = ctx.now || (() => Date.now());
    const fetchImpl = ctx.fetch || ((...a) => globalThis.fetch(...a));
    const rawSet = ctx.setTimeout || ((f, ms) => setTimeout(f, ms));
    const rawClear = ctx.clearTimeout || ((id) => clearTimeout(id));
    // Every timer this panel starts (the refresh AND each request's timeout) is tracked, so destroy
    // can clear them all, including a timeout for a request that is still on its way.
    const liveTimers = new Set();
    const setT = (f, ms) => { const id = rawSet(() => { liveTimers.delete(id); f(); }, ms); liveTimers.add(id); return id; };
    const clearT = (id) => { liveTimers.delete(id); rawClear(id); };
    const lang = () => ctx.lang || (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
    const OWN = { panel: `weather:${ctx.instanceId || Math.random().toString(36).slice(2)}` };

    let cfg = { ...DEFAULTS };
    let chosen = null;            // { query, name, lat, lon } — the pick for a typed name
    let lastGood = null;          // { key, at, model } — kept in state, so it survives a reload offline
    let status = 'none';          // none | short | searching | pick | notfound | searchfailed | loading | ok | failed
    let matches = [];
    let searchedQuery = null;
    let activeKey = null;         // the place key the current fetch loop is for
    let lastFailed = false;       // the most recent forecast request failed
    let trouble = null;           // why the last request failed, as far as a page can tell (outside_reach.js)
    let seq = 0;                  // bumps on every request, so a late answer for an old place is dropped
    let tickTimer = null;
    let inflight = null;          // the AbortController of the request in flight
    let lit = -1;
    let from = 0;                 // the first day (or hour) showing, when there are more than fit
    let drawnWide = 0;            // how many were side by side in the last drawing
    let lastSpeech = null;
    let dead = false;
    let rootEl = null;
    let offPlace = null, offHours = null;

    const refreshMs = () => (REFRESH_OPTIONS.includes(Number(cfg.refreshMin)) ? Number(cfg.refreshMin) : DEFAULTS.refreshMin) * 60000;
    const clampInt = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(Math.max(n, lo), hi) : d; };
    const units = () => resolveUnits(cfg.units, lang());
    // "Movement makes me unwell", said for the person, the screen or the device: nothing falls, whatever this panel's own setting says.
    const calm = () => { try { const a = typeof ctx.avatarContext === 'function' ? ctx.avatarContext() : null; return !!(a && (a.reduceMotion || a.deviceReduced)); } catch { return false; } };
    // (row 2.814) This panel's own place, when it was given a different one; else the person's one location for the whole site.
    const myPlace = ctx.myPlace || null;
    let asking = false;           // the question is open in the panel: a redraw would take it away
    const place = () => {
      const own = resolvePlace(cfg.place, chosen);
      const mine = own.kind === 'none' ? myPlace?.get() : null;
      return mine ? { kind: 'chosen', lat: mine.lat, lon: mine.lon, name: mine.name, key: `${mine.lat},${mine.lon}` } : own;
    };
    // A place typed here before there was one for the whole site becomes that one, and this panel then follows it. The same place in
    // two rows would be two answers the day one of them is changed. ONCE for each place: a panel that follows the shared settings saves to
    // that row, so its own keeps the place, and clearing it again at every change went round until the browser stopped it.
    let carried = '';
    function carryOver() {
      const own = resolvePlace(cfg.place, chosen);
      if (!myPlace || (own.kind !== 'chosen' && own.kind !== 'coords') || own.key === carried) return;
      carried = own.key;      // before it is offered: taking it tells this panel, which would offer it again
      if (!myPlace.offer(own)) { carried = ''; return; }
      try { state?.set?.({ place: '', chosenPlace: null }); } catch { /* kept here as well, which does no harm */ }
    }
    async function askWhere(button) {
      asking = true;
      try { await askMyPlace(button, myPlace, { lang: lang(), fetchImpl, setT, clearT }); }
      finally { asking = false; lit = -1; if (!dead) { render(); onSettings(); } }
    }
    const shown = () => { const p = place(); return p.key && lastGood && lastGood.key === p.key ? lastGood : null; };
    const isStale = () => { const g = shown(); return !!g && (lastFailed || now() - g.at > STALE_AFTER_REFRESHES * refreshMs()); };

    function say(text) {
      if (!text || !ctx.output?.say) return;
      try {
        if (lastSpeech && ctx.output.cancel) ctx.output.cancel(lastSpeech);
        lastSpeech = ctx.output.say(text, { source: 'weather' });
      } catch (e) { console.error('weather: say', e); }
    }
    function beat() {
      try { bus.publish('weather/state', { status: isStale() ? 'stale' : status, updatedAt: shown()?.at || null }, OWN); }
      catch { /* a heartbeat must never break the panel */ }
    }

    // ---- the network -------------------------------------------------------------------------
    async function lookUp(query) {
      searchedQuery = query;
      if (query.length < 2) { status = 'short'; matches = []; return; }
      status = 'searching'; matches = []; render();
      const my = ++seq;
      try {
        const found = placesFrom(await getJson(geocodeUrl(query, lang()), { fetchImpl, setT, clearT, onAbort: (a) => { inflight = a; } }));
        if (dead || my !== seq) return;
        if (found.length === 1) { choose(found[0]); return; }
        matches = found;
        status = found.length ? 'pick' : 'notfound';
        if (lit >= 0) lit = 0;
      } catch (e) {
        if (dead || my !== seq) return;
        trouble = reachTrouble(e);
        status = 'searchfailed';
        searchedQuery = null;          // try the name again at the next tick
      }
    }
    async function getForecast(p) {
      if (!shown()) status = 'loading';
      render();
      const my = ++seq;
      try {
        const model = normalizeForecast(await getJson(forecastUrl(p, cfg.days), { fetchImpl, setT, clearT, onAbort: (a) => { inflight = a; } }));
        if (dead || my !== seq) return;
        lastGood = { key: p.key, at: now(), model };
        lastFailed = false;
        status = 'ok';
        try { state?.set?.({ lastGood }); } catch { /* memory only */ }
      } catch (e) {
        if (dead || my !== seq) return;
        trouble = reachTrouble(e);
        lastFailed = true;
        status = shown() ? 'ok' : 'failed';
      }
    }

    // One scheduled check. With no place it sends nothing and still says it is alive.
    // `gen`: a tick that was overtaken by a restart (the place changed while it waited on the
    // network) must not schedule a second timer when its answer finally arrives.
    let tickGen = 0;
    async function tick() {
      if (dead) return;
      const gen = ++tickGen;
      tickTimer = null;
      const p = place();
      if (p.kind === 'none') { status = 'none'; matches = []; }
      else if (p.kind === 'search') { if (p.query !== searchedQuery) await lookUp(p.query); }
      else await getForecast(p);
      if (dead || gen !== tickGen) return;
      beat();
      render();
      if (tickTimer == null) tickTimer = setT(tick, refreshMs());
    }
    function restart() {
      if (tickTimer != null) { clearT(tickTimer); tickTimer = null; }
      try { inflight?.abort(); } catch { /* gone */ }
      seq++;                           // anything still on its way is for the old settings
      tick();
    }

    function choose(m) {
      if (!m) return;
      chosen = { query: String(cfg.place || '').trim(), name: m.name, lat: m.lat, lon: m.lon };
      matches = [];
      lit = -1;
      try { state?.set?.({ chosenPlace: chosen }); } catch { /* memory only */ }
      onSettings();
    }

    // ---- settings ----------------------------------------------------------------------------
    function applyState(s) {
      const snap = s || {};
      const next = { ...DEFAULTS };
      for (const k of Object.keys(DEFAULTS)) if (snap[k] !== undefined) next[k] = snap[k];
      cfg = next;
      if (snap.chosenPlace && typeof snap.chosenPlace === 'object') chosen = snap.chosenPlace;
      if (snap.lastGood && snap.lastGood.model && (!lastGood || snap.lastGood.at > lastGood.at)) lastGood = snap.lastGood;
    }
    let lastLoopKey = null;
    function onSettings() {
      const p = place();
      // What decides whether to ask the network again: the place, what is asked for, how often.
      const loopKey = `${p.kind}|${p.key || p.query || ''}|${cfg.refreshMin}|${cfg.days}`;
      if (loopKey !== lastLoopKey) {
        lastLoopKey = loopKey;
        if (p.key !== activeKey || p.kind === 'search') { activeKey = p.key || null; lit = -1; from = 0; }
        restart();
      } else render();                 // units, hours shown: redraw from what is already here
    }

    // ---- actions -----------------------------------------------------------------------------
    const dayCount = () => Math.min(clampInt(cfg.days, 1, MAX_DAYS, DEFAULTS.days), shown()?.model.days.length || 0);
    const hourCount = () => Math.min(clampInt(cfg.hours, 0, MAX_HOURS, DEFAULTS.hours), shown()?.model.hours.length || 0);
    const look = () => (LOOKS.some(([v]) => v === cfg.daysAs) ? cfg.daysAs : DEFAULTS.daysAs);
    const graphOf = () => (look() === 'graph-temp' ? 'temp' : look() === 'graph-rain' ? 'rain' : '');
    // THE PEOPLE IN THE BACKGROUND (Mike, 2027-01-02: "you could select to drop those into the scene"). The scene says whether it has places and draws
    // them; this says who they are. The panel keeps the words and numbers, since a panel may well stand in front of somebody.
    const places = () => { try { return scenePlaces(shownScene(mount.ownerDocument), shownSceneOwn(mount.ownerDocument)); } catch { return null; } };
    let sent = '', sentMany = 0, offPeople = null;
    function toScene() {
      const g = look() === 'scene' && !isStale() ? shown() : null, at = g && places();
      let people = null, key = '';
      if (at) {
        const u = units(), m = g.model, deg = (c) => (c == null ? '' : `${temp(c, u)}°`), n = Math.min(Number(cfg.atOnce) || at.most, at.most), hours = showing() === 'hours';
        const say1 = (r, c) => `${c.words}, ${deg(hours ? r.tempC : r.maxC)}`;
        const all = (hours ? m.hours.slice(0, hourCount()) : m.days.slice(0, dayCount())).map((r, i) => [r, i]).slice(from, from + n);
        const list = () => all.map(([r, i]) => { const c = describeCode(r.code, hours ? r.isDay : true);
          return hours ? personForScene({ minC: r.tempC, maxC: r.tempC, rainPct: r.rainPct }, { icon: c.icon, number: deg(r.tempC), label: hourLabel(r.time), words: say1(r, c), who: DAY_PEOPLE[i % DAY_PEOPLE.length] })
            : personForScene(r, { i, icon: c.icon, number: deg(r.maxC), label: dayLabel(r.date, i), words: say1(r, c) }); });
        key = JSON.stringify([shownScene(mount.ownerDocument), u, all, at.now ? m.now : 0]);
        if (key === sent) return;
        const c = describeCode(m.now.code, m.now.isDay);
        people = { list: list(), now: at.now ? personForScene({ minC: m.now.tempC, maxC: m.now.tempC }, { icon: c.icon, number: deg(m.now.tempC), label: 'Now', words: `${c.words}, ${deg(m.now.tempC)}`, who: null }) : null };
      }
      if (key === sent) return;
      sent = key;
      sentMany = people ? people.list.length + (people.now ? 1 : 0) : 0;
      setScenePeople(ctx.instanceId || 'weather', people);
    }
    /* THE SAME DAYS TWICE (seen 2027-01-02: a see-through panel over the whole screen drew its days across the people's faces). While the people
       really stand there, and this panel is over every one of them, the row they stand for is marked, and weather.css leaves it out of a
       see-through panel. Beside them, or over some, it keeps the row: another panel can be in front of the rest (seen with one panel of four). A solid one keeps it, because it
       hides whoever is behind it. The same for the weather now, where somebody is that (`inSceneNow`). insteadHtml has what the people do not say. */
    // A scene came up, however long it took, or went, or has other places now.
    let placesWas = '';
    function lookAgain() {
      if (dead || asking) return;
      if (look() !== 'scene') { markStanding(); return; }
      if (JSON.stringify(places()) !== placesWas) { render(); return; }
      try { toScene(); } catch (e) { console.error('weather: in the scene', e); }
      markStanding();
    }
    const overThem = () => { const r = mount.getBoundingClientRect(), at = peopleSpots(mount.ownerDocument);
      return sentMany > 0 && at.length >= sentMany && at.every((p) => p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom); };
    /* THE CORNER CLOCK over the whole dashboard (kiosk.css `.k-clock`) lies over a panel's corner. A panel the clock is put on gives up a strip for it
       (clock_place.js); for the whole dashboard's there is nothing shared, so the words along the bottom start beside it: `--wx-clock-l` and `-r`.
       Where it leaves them less than half the panel, as on a phone, they go above it: `--wx-clock-b`. The credit does this in every look, since it is owed. */
    let clockSize = null, clockMoves = null;
    function besideClock(wx) {
      const screen = mount.closest('.kiosk'), clock = screen?.querySelector('.k-clock'), win = mount.ownerDocument.defaultView;
      if (clock && !clockMoves && win?.MutationObserver) {
        const again = () => { if (!dead) markStanding(); };
        clockMoves = new win.MutationObserver(again); clockMoves.observe(screen, { attributes: true, attributeFilter: ['data-clock-corner'] });
        clockMoves.observe(clock, { attributes: true, attributeFilter: ['data-aside'] });      // it stepped to another corner, on a phone (clock_place.js)
        if (win.ResizeObserver) { clockSize = new win.ResizeObserver(again); clockSize.observe(clock); }
      }
      const r = wx.getBoundingClientRect(), c = clock?.getBoundingClientRect(), zoom = r.width / (wx.offsetWidth || 1) || 1;
      const over = c && c.width > 0 && win.getComputedStyle(clock).visibility !== 'hidden' && c.left < r.right && c.right > r.left && c.top < r.bottom && c.bottom > r.top;
      const left = over && c.left + c.width / 2 < r.left + r.width / 2;
      const high = over && c.top + c.height / 2 <= r.top + r.height / 2;      // at the top, for the words when they are there: `--wx-clock-tl` and `-tr`
      const above = over && !high && (left ? r.right - c.right : c.left - r.left) < r.width / 2;
      wx.style.setProperty('--wx-clock-b', above ? `${Math.round((r.bottom - c.top) / zoom)}px` : '0px');
      for (const [edge, here] of [['', over && !high && !above], ['t', high]]) {
        wx.style.setProperty(`--wx-clock-${edge}l`, here && left ? `${Math.round((c.right - r.left) / zoom)}px` : '0px');
        wx.style.setProperty(`--wx-clock-${edge}r`, here && !left ? `${Math.round((r.right - c.left) / zoom)}px` : '0px');
      }
    }
    /* One clear row: on a phone with the corner clock, and a small stage at the bottom too, they wrapped up over the people. Clear of the faces too: a face is the two heights
       of its number's line under that number, or less, in each scene there is (measured in pictures, 2027-01-02). */
    function roomForWords(wx) {
      const at = [...wx.querySelectorAll('.wx-low')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect());
      if (!at.length) return true;
      const words = [...wx.querySelectorAll('.wx-low > *')].map((e) => e.getBoundingClientRect());
      return at.every((r) => Math.abs(r.bottom - at[0].bottom) < 2 || Math.abs(r.top - at[0].top) < 2)
        && !peopleSpots(mount.ownerDocument).some((p) => words.some((r) => r.top < p.y + 2 * p.h && r.bottom > p.y - p.h / 2 && r.left < p.x + p.w / 2 && r.right > p.x - p.w / 2));
    }
    /* The days drawn by the panel, over somebody in the scene: at the bottom of the panel instead, if nobody's face is there (the Concert stage on a
       phone, where its screen with the singer is high up and most of the band is off the sides). Only on a see-through panel: a solid one hides them. */
    function clearOfFaces(wx, mine) {
      delete wx.dataset.row;
      if (!mine || mount.ownerDocument.defaultView?.getComputedStyle(wx).getPropertyValue('--see-twice').trim() !== 'none') return;
      const faces = peopleFaces(mount.ownerDocument), crossed = () => [...wx.querySelectorAll(':is(.wx-days,.wx-hours) > li, .wx-graph')].map((e) => e.getBoundingClientRect())
        .filter((r) => r.width > 0 && faces.some((f) => r.left < f.right && r.right > f.left && r.top < f.bottom && r.bottom > f.top)).length;
      const was = faces.length ? crossed() : 0;
      if (!was) return;
      wx.dataset.row = 'low';
      if (crossed() >= was) delete wx.dataset.row;
    }
    function markStanding() {
      const wx = rootEl?.querySelector('.wx');
      if (!wx || asking) return;
      const was = wx.dataset.inScene || '', is = look() === 'scene' && shown() && places() && peopleStand(ctx.instanceId || 'weather') && overThem() ? (showing() === 'hours' ? 'hours' : 'days') : '';
      if (is) wx.dataset.inScene = is; else delete wx.dataset.inScene;
      wx.toggleAttribute('data-in-scene-now', !!is && !!places()?.now);
      // Along the bottom; where there is no clear row for them there, at the top; and where there is none there either, not at all.
      delete wx.dataset.words;
      besideClock(wx);
      if (is) { for (const where of ['top', 'none']) { if (roomForWords(wx)) break; wx.dataset.words = where; } }
      clearOfFaces(wx, !is);
      if (is !== was) paintLit();                       // a switch is not left on a day that has just gone
    }
    const graphHours = () => (GRAPH_HOURS.includes(Number(cfg.graphHours)) ? Number(cfg.graphHours) : DEFAULTS.graphHours);
    let open = '';                // which of the bar's two lists is open: '', 'look' or 'much'
    const showing = () => (['days', 'hours', 'both'].includes(cfg.show) ? cfg.show : DEFAULTS.show);
    // The panel, less its own margins (the 0.95; weather.css `.wx` padding); before it is laid out, what was asked for.
    const wide = () => { const w = rootEl?.clientWidth || 0; return w ? howMany(cfg.atOnce, w * 0.95) : (Number(cfg.atOnce) || DEFAULTS.atOnce); };
    const rowLength = () => Math.max(showing() === 'hours' ? 0 : dayCount(), showing() === 'days' ? 0 : hourCount());
    function turn(d) {
      const to = moveOn(from, d, wide(), rowLength());
      if (to === from) return false;
      from = to; lit = -1;
      render();
      return true;
    }
    const keep = (patch) => { Object.assign(cfg, patch); try { state?.set?.(patch); } catch { /* this visit only */ } };
    /** What this panel can be asked to do, as buttons: { key, label, title, off }. None until there is weather to look through. */
    function buttonsNow() {
      if (!shown() || asking) return [];
      const graph = !!graphOf(), more = !graph && rowLength() > wide(), hours = showing() === 'hours';
      const what = hours ? 'hours' : 'days', many = graph ? graphHours() : Number(cfg.atOnce), all = (n) => (n ? String(n) : 'All that fit');
      const list = { look: [`Look: ${LOOKS.find(([v]) => v === look())[1]}`, 'how the weather is shown'],
        much: [graph ? `Hours: ${many}` : `How many: ${all(many)}`, graph ? 'how many hours the graph shows' : `how many ${what} at a time`] };
      const opener = (k) => ({ key: k, label: open === k ? `◂ ${list[k][0].split(':')[0]}` : `${list[k][0]} ▸`, title: open === k ? 'back to the other buttons' : list[k][1], expanded: open === k });
      const pick = (key, label, on, title) => ({ key, label: `${on ? '✓ ' : ''}${label}`, title, chosen: on });
      if (open === 'look') return [opener('look'), ...LOOKS.filter(([v]) => v !== 'scene' || v === look() || places()).map(([v, words, title]) => pick(`look:${v}`, words, v === look(), title || 'show the weather like this'))];
      if (open === 'much') return [opener('much'), ...(graph ? GRAPH_HOURS : AMOUNTS).map((n) => pick(`much:${n}`, graph ? `${n} hours` : n ? `${n} ${what}` : all(n), n === many, graph ? 'on the graph' : 'at a time, or as many as there is room for'))];
      return [
        ...(more ? [{ key: 'prev', label: `◂ Previous ${what}`, short: '◂ Previous', title: `the ${what} before these`, off: from === 0, does: 'prev' }] : []),
        ...(graph ? [] : [{ key: 'view', label: hours ? 'Show days' : 'Show hours', title: hours ? 'the days ahead, in place of the hours' : 'the hours ahead, in place of the days' }]),
        opener('look'), opener('much'),
        ...(look() === 'people' ? [{ key: 'walk', label: 'Watch them walk on', title: 'today, then the week, over the whole screen, read aloud' }] : []),
        ...(more ? [{ key: 'next', label: `Next ${what} ▸`, short: 'Next ▸', title: `the ${what} after these`, off: from >= rowLength() - wide(), does: 'next' }] : []),
      ];
    }
    const own = createPanelButtons(ctx, { items: () => buttonsNow(), press: (key) => press(key),
      redraw: () => { const el = rootEl?.querySelector('.wx-nav'); if (el) el.hidden = !own.here(); } });
    function press(key) {
      if (dead || asking) return;
      if (key === 'prev' || key === 'next') turn(key === 'next' ? 1 : -1);
      else if (key === 'look' || key === 'much') { open = open === key ? '' : key; render(); }
      else if (key.startsWith('look:')) { from = 0; lit = -1; keep({ daysAs: key.slice(5) }); render(); }
      else if (key.startsWith('much:')) { from = 0; lit = -1; keep({ [graphOf() ? 'graphHours' : 'atOnce']: Number(key.slice(5)) }); render(); }
      else if (key === 'walk') { try { bus.publish('weather/walk', {}); } catch (e) { console.error('weather: walking on', e); } }
      else if (key === 'view') {
        from = 0; lit = -1;
        const show = showing() === 'hours' ? 'days' : 'hours';
        keep({ show });
        render();
      }
    }
    function readNow() {
      const g = shown();
      if (!g) { say(status === 'none' ? 'No place is set for the weather yet.' : 'There is no weather yet.'); return; }
      // A picked town is said by name; a typed position is not read out as numbers.
      const p = place();
      say(spokenNow(g.model, units(), { place: p.kind === 'chosen' ? p.name : '', staleSince: isStale() ? sinceWords(g.at, now()) : '' }));
    }
    function readDay(i) {
      const g = shown();
      if (!g) return;
      const pre = isStale() ? `This is from ${sinceWords(g.at, now())}. ` : '';
      say(pre + spokenDay(g.model, i, units()));
    }
    function act(el) {
      if (!el || dead) return;
      if (asking) { if (el.matches('input')) el.focus(); else el.click(); return; }
      const a = el.dataset.act;
      if (a === 'pick') { choose(matches[Number(el.dataset.i)]); return; }
      if (a === 'day') { lit = walk().indexOf(el); paintLit(); readDay(Number(el.dataset.i)); return; }
      if (a === 'now') { readNow(); return; }
      if (a === 'graph') { lit = walk().indexOf(el); paintLit(); say(el.getAttribute('aria-label')); return; }
      if (a === 'retry') { restart(); return; }
      if (a === 'where') askWhere(el);
      if (a === 'bar') press(el.dataset.key);
    }

    // ---- drawing ---------------------------------------------------------------------------
    const deg = (c) => { const v = temp(c, units()); return v == null ? '–' : `${v}°`; };

    function messageHtml(title, body, extra = '') {
      return `<div class="wx-msg" data-weather-msg="${status}"><p class="wx-msg-title">${title}</p>${body ? `<p class="wx-msg-body">${body}</p>` : ''}${extra}</div>`;
    }
    function setupHtml() {
      const q = esc(String(cfg.place || '').trim());
      const mins = Math.round(refreshMs() / 60000);
      switch (status) {
        case 'short': return messageHtml('Type a little more of the place’s name.', 'At least 2 letters, in the Place setting of this panel.');
        case 'searching': return messageHtml(`Looking up “${q}”…`, '');
        case 'notfound': return messageHtml(`No place called “${q}” was found.`, 'Check the spelling in this panel’s Place setting. Or type a latitude and longitude instead, like 40.7, -74.0.');
        // Row 2.148: why, in the words every panel that asks an outside service uses (outside_reach.js) - an ad or
        // privacy blocker named beside the network only when the failure looks like one.
        case 'searchfailed': return messageHtml(`Could not look up “${q}” just now.`, `${esc(cantReachWords('The weather service', { host: OPEN_METEO_HOST, trouble }))} It will try again in ${mins} minutes.`,
          '<button type="button" class="wx-btn" data-walk data-act="retry">Try again now</button>');
        case 'pick': return `<div class="wx-msg" data-weather-msg="pick"><p class="wx-msg-title">Which “${q}”?</p>
          <div class="wx-picks">${matches.map((m, i) => `<button type="button" class="wx-btn" data-walk data-act="pick" data-i="${i}">${esc(m.name)}</button>`).join('')}</div></div>`;
        case 'loading': return messageHtml(`Getting the weather for ${esc(place().name || q)}…`, '');
        // Row 2.148 (2026-10-28): the browser asks Open-Meteo itself, so a blocker on this browser or network can stop it.
        case 'failed': return messageHtml('Could not reach the weather service.', `${esc(cantReachWhy({ host: OPEN_METEO_HOST, trouble }))} It will try again in ${mins} minutes.`,
          '<button type="button" class="wx-btn" data-walk data-act="retry">Try again now</button>');
        default: if (myPlace) return messageHtml('No place set for the weather yet.',
          'Set your location once, and the weather and the rest of the site use it. It is sent to Open-Meteo, a free weather service, to look up the weather. Nothing is sent until a place is set.',
          '<div><button type="button" class="wx-btn" data-walk data-act="where">Set my location</button></div>');
          return messageHtml('No place set for the weather yet.',
          'Open this panel’s settings. In Place, type a town, or a latitude and longitude (the two numbers that mark a spot on a map). '
          + 'The place is sent to Open-Meteo, a free weather service, to look up the weather. Nothing is sent until a place is set.');
      }
    }

    function ownButtonsHtml() {
      const list = buttonsNow();
      return list.length ? `<div class="wx-nav"${own.here() ? '' : ' hidden'}>${list.map((b) => `<button type="button" class="wx-btn" data-act="bar" data-key="${b.key}" title="${esc(b.title)}"${b.expanded != null ? ` aria-expanded="${b.expanded}"` : ''}${b.chosen != null ? ` aria-pressed="${b.chosen}"` : ''}${b.off ? ' disabled' : ''}>${esc(b.short || b.label)}</button>`).join('')}</div>` : '';
    }

    // THE HOURS AS A GRAPH: the shared drawing (chart_line.js), at the size it is shown, and its high and low in words. Pressed, it says them.
    // About a third of the panel: the weather now is above it, and its words below it are seen without scrolling.
    function graphHtml(m, u) {
      const g = hourGraph(m, graphOf(), graphHours(), u);
      if (!g) return '<p class="wx-graph-none">There are no hours to draw yet.</p>';
      const w = Math.round(Math.min(Math.max((rootEl?.clientWidth || 640) * 0.93, 260), 1400)), h = Math.round(Math.min(Math.max((rootEl?.clientHeight || 480) * 0.34, 140), w * 0.6));
      return `<button type="button" class="wx-graph" data-bar-wakes data-walk data-act="graph" data-weather-graph="${g.kind}" aria-label="${esc(`${g.title}. ${g.words}`)}">
        <span class="wx-graph-title">${esc(g.title)}</span>${lineSvg({ buckets: g.buckets }, { w, h, names: Math.max(3, Math.floor(w / 110)), marks: g.marks, ...g.opts })}<span class="wx-graph-words">${esc(g.words)}</span></button>`;
    }

    function forecastHtml(g) {
      const u = units();
      const m = g.model;
      const n = m.now;
      const c = describeCode(n.code, n.isDay);
      const stale = isStale();
      const feels = temp(n.feelsC, u);
      const detail = [feels != null && feels !== temp(n.tempC, u) ? `Feels like ${feels}°` : '', windWords(n.windKmh, u) ? `Wind ${windWords(n.windKmh, u)}` : '']
        .filter(Boolean).join(' · ');
      const n1 = wide(), view = showing();
      drawnWide = n1;
      from = moveOn(from, 0, n1, rowLength());
      const part = (list, len) => { const at = moveOn(from, 0, n1, len); return list.slice(0, len).map((x, i) => [x, i]).slice(at, at + n1); };
      const graph = graphOf() ? graphHtml(m, u) : '';
      const hours = graph || view === 'days' ? [] : part(m.hours, hourCount());
      const days = graph || view === 'hours' ? [] : part(m.days, dayCount());
      const buttons = ownButtonsHtml(), figure = { people: dayPersonSvg, houses: dayHouseSvg }[look()];
      const notice = stale ? `<div class="wx-stale" role="status" data-weather-stale>
          <p>Not updated since ${esc(sinceWords(g.at, now()))}. This is the last weather it had.</p>
          <button type="button" class="wx-btn wx-btn-small" data-act="retry">Try again now</button></div>` : '';
      return `${notice}
        <button type="button" class="wx-now" data-bar-wakes data-act="now" data-weather-now aria-label="Read the weather now aloud">
          ${iconSvg(c.icon, { label: c.words, cls: 'wx-icon wx-icon-now' })}
          <span class="wx-now-text">
            <span class="wx-place" data-weather-place>${stale ? 'Last known' : 'Now'}${place().name ? ` · ${esc(place().name)}` : ''}</span>
            <span class="wx-temp" data-weather-temp>${deg(n.tempC)}<span class="wx-unit">${u === 'f' ? 'F' : 'C'}</span></span>
            <span class="wx-words" data-weather-words>${esc(c.words)}</span>
            ${detail ? `<span class="wx-detail" data-weather-detail>${esc(detail)}</span>` : ''}
          </span>
        </button>
        ${graph}${hours.length ? `<ol class="wx-hours" aria-label="${hours.length} of the hours ahead" style="--wx-n:${n1}" data-weather-hours>${hours.map(([h, i]) => {
          const hc = describeCode(h.code, h.isDay);
          // Somebody else, or another house, for each hour: whoever it is for the day stands for the day.
          if (figure) return `<li class="wx-hour wx-person"><span class="wx-hlabel">${esc(hourLabel(h.time))}</span>${figure({ minC: h.tempC, maxC: h.tempC, rainPct: h.rainPct }, { icon: hc.icon, number: h.tempC == null ? '' : deg(h.tempC), label: hc.words, who: DAY_PEOPLE[i % DAY_PEOPLE.length], which: i, night: !h.isDay })}
            <span class="wx-hwords">${esc(hc.short)}</span>${h.rainPct != null ? `<span class="wx-hrain">${esc(chanceWords(h.rainPct, hc.snow))}</span>` : ''}</li>`;
          return `<li class="wx-hour"><span class="wx-hlabel">${esc(hourLabel(h.time))}</span>${iconSvg(hc.icon, { label: hc.words })}
            <span class="wx-htemp">${deg(h.tempC)}</span><span class="wx-hwords">${esc(hc.short)}</span>
            ${h.rainPct != null ? `<span class="wx-hrain">${esc(chanceWords(h.rainPct, hc.snow))}</span>` : ''}</li>`;
        }).join('')}</ol>` : ''}
        ${days.length ? `<ol class="wx-days" aria-label="${days.length} of the days ahead" style="--wx-n:${n1}" data-weather-days>${days.map(([d, i]) => {
          const dc = describeCode(d.code, true);
          if (figure) return `<li><button type="button" class="wx-day wx-person" data-bar-wakes data-walk data-act="day" data-i="${i}" aria-label="${esc(spokenDay(m, i, u))}">
            <span class="wx-dlabel">${esc(dayLabel(d.date, i))}</span>${figure(d, { i, icon: dc.icon, number: d.maxC == null ? '' : deg(d.maxC), label: dc.words })}
            <span class="wx-dwords">${esc(dc.short)}</span>
            ${d.maxC != null ? `<span class="wx-dtemps">${deg(d.maxC)}${d.minC != null ? ` <span class="wx-dlow">/ ${deg(d.minC)}</span>` : ''}</span>` : ''}
            ${d.rainPct != null ? `<span class="wx-drain">${esc(chanceWords(d.rainPct, dc.snow))}</span>` : ''}</button></li>`;
          return `<li><button type="button" class="wx-day" data-bar-wakes data-walk data-act="day" data-i="${i}" aria-label="${esc(spokenDay(m, i, u))}">
            <span class="wx-dlabel">${esc(dayLabel(d.date, i))}</span>${iconSvg(dc.icon, { label: dc.words })}
            <span class="wx-dwords">${esc(dc.short)}</span>
            <span class="wx-dtemps">${deg(d.maxC)} <span class="wx-dlow">/ ${deg(d.minC)}</span></span>
            ${d.rainPct != null ? `<span class="wx-drain">${esc(chanceWords(d.rainPct, dc.snow))}</span>` : ''}</button></li>`;
        }).join('')}</ol>` : ''}
        ${look() === 'scene' ? insteadHtml(m, u, days, hours, detail) : ''}
        ${buttons}
        ${look() === 'scene' && !places() ? '<p class="wx-nopeople" data-weather-noplaces>This background has no places for people yet, so the weather is shown here. The Concert stage and Medieval themes have them.</p>' : ''}
        <p class="wx-credit">${esc(CREDIT)}</p>`;
    }

    /* What the people do not say, in small words on a see-through panel, left to right as they stand: each day's low and its chance
       of rain, and how it feels now where somebody is the weather now. In place of the row (markStanding), so a switch still has each day to land on. */
    function insteadHtml(m, u, days, hours, detail) {
      const at = places(), many = at ? Math.min(Number(cfg.atOnce) || at.most, at.most) : 0, low = (c) => (c == null ? '' : `Low ${temp(c, u)}°`), rain = (r, snow) => (r == null ? '' : chanceWords(r, snow));
      const item = (label, words) => `<b>${esc(label)}</b>${words.filter(Boolean).map((w) => `<span>${esc(w)}</span>`).join('')}`;
      if (!at || !(days.length || hours.length)) return '';
      // Everybody the scene has (toScene), where the row had room for fewer.
      const these = (list, len) => list.slice(0, len).map((x, i) => [x, i]).slice(from, from + many);
      const all = showing() === 'hours' ? these(m.hours, hourCount()).map(([h]) => `<span class="wx-low">${item(hourLabel(h.time), [rain(h.rainPct, describeCode(h.code, h.isDay).snow)])}</span>`)
        : these(m.days, dayCount()).map(([d, i]) => `<button type="button" class="wx-low" data-bar-wakes data-walk data-act="day" data-i="${i}" aria-label="${esc(spokenDay(m, i, u))}">${item(dayLabel(d.date, i), [low(d.minC), rain(d.rainPct, describeCode(d.code, true).snow)])}</button>`);
      // In the middle, as the scene has them, so that nobody's words are under somebody else.
      if (at.now && detail) all.splice(Math.ceil(all.length / 2), 0, `<button type="button" class="wx-low" data-bar-wakes data-act="now" aria-label="Read the weather now aloud">${item('Now', detail.split(' · '))}</button>`);
      return `<div class="wx-instead" data-weather-instead>${all.join('')}</div>`;
    }

    function render() {
      if (dead || !rootEl || asking) return;
      const g = shown();
      rootEl.innerHTML = `<div class="wx" data-weather data-status="${isStale() ? 'stale' : status}" data-show="${showing()}"${cfg.falls === false || calm() ? ' data-still' : ''}${look() === 'people' || look() === 'houses' ? ' data-figures' : ''}>${g ? forecastHtml(g) : setupHtml()}</div>`;
      own.changed();
      placesWas = JSON.stringify(places());
      try { toScene(); } catch (e) { console.error('weather: in the scene', e); }
      markStanding();
      paintLit();
      // Row 2.37: the room's window shows the weather it is told (room_scene.js listens for `weather/now`
      // and asks with `weather/ask`); the room itself never goes to the network. A typed position is not
      // spoken as numbers, the same rule as `readNow`.
      try {
        const n = g?.model?.now;
        if (n) {
          const c = describeCode(n.code, n.isDay);
          const p = place();
          // (2026-10-05, sky.js: the live wallpaper follows this reading - the WMO code for the sky, is_day,
          // and the place's position, already rounded to about 11 km, for the sunrise and sunset there and
          // for which half of the world the seasons are in. Nothing new is fetched for it.)
          bus.publish('weather/now', { icon: c.icon, words: c.words, temp: deg(n.tempC), stale: isStale(), at: g.at,
            spoken: spokenNow(g.model, units(), { place: p.kind === 'chosen' ? p.name : '' }),
            // (2026-12-24, What to wear: the numbers themselves, for a panel that works something out from them.)
            // (row 2.781) `snowM`: how deep the snow lies there, in metres, for a scene's ground (seasons.js groundKind).
            snowM: n.snowM ?? null,
            tempC: n.tempC, feelsC: n.feelsC, windKmh: n.windKmh, units: units(), ahead: aheadOf(g.model),
            code: n.code, isDay: n.isDay, lat: Number.isFinite(p.lat) ? p.lat : null, lon: Number.isFinite(p.lon) ? p.lon : null }, OWN);
        }
        // Held by a piece in a room: its picture says it. Old weather is not the weather, so then it says nothing.
        ctx.thing?.now(n && !isStale() ? { note: `${deg(n.tempC)} ${describeCode(n.code, n.isDay).words}` } : {});
      } catch { /* the room's window can wait */ }
    }

    // ---- the walk ----------------------------------------------------------------------------
    // Only what is on show: a short box hides the days (weather.css), and a switch must not light
    // something nobody can see.
    const walk = () => [...mount.querySelectorAll(asking ? '.aip input, .aip button' : '[data-walk]')].filter((b) => b.getClientRects().length > 0);
    function paintLit() {
      const list = walk();
      if (lit >= list.length) lit = list.length ? list.length - 1 : -1;
      list.forEach((b, i) => { if (i === lit) { b.dataset.on = '1'; b.setAttribute('aria-current', 'true'); } else { delete b.dataset.on; b.removeAttribute('aria-current'); } });
      // A panel shorter than the forecast scrolls; the lit day is brought into view for a switch user.
      try { list[lit]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } catch { /* not laid out */ }
    }
    // The question's box is not this panel's own drawing: a new one (which town?) starts with nothing lit.
    const freshBox = () => { if (asking && !walk().some((b) => b.dataset.on)) lit = -1; };
    function moveLit(d) {
      freshBox();
      const list = walk();
      const n = list.length;
      // The hours have nothing to land on, so there next and prev turn the row, and go round.
      if (!n) { if (shown() && !asking && !turn(d)) { from = d > 0 ? 0 : Math.max(0, rowLength() - wide()); render(); } return; }
      // Past the last day showing, the row moves on with the highlight, and round at either end: every day is reached, as before.
      if (lit >= 0 && list[lit]?.dataset.act === 'day' && (d > 0 ? lit === n - 1 : lit === 0) && dayCount() > n) {
        const day = Number(list[lit].dataset.i), total = dayCount(), want = ((day + d) % total + total) % total;
        from = want === 0 ? 0 : want === total - 1 && d < 0 ? total - n : moveOn(from, d, n, total);
        lit = -1; render();
        lit = walk().findIndex((b) => b.dataset.i === String(want));
        paintLit();
        return;
      }
      lit = lit < 0 ? (d > 0 ? 0 : n - 1) : ((lit + d) % n + n) % n;
      paintLit();
    }
    function selectLit() {
      freshBox();
      const list = walk();
      if (shown() && lit < 0) { readNow(); return; }       // one press: the weather now
      if (!list.length) { readNow(); return; }
      if (lit < 0) { lit = 0; paintLit(); return; }        // a list to pick from: show the highlight first
      act(list[lit]);
    }

    function onClick(e) {
      const b = e.target instanceof Element ? e.target.closest('[data-act]') : null;
      if (b && mount.contains(b)) act(b);
    }

    return {
      ...own.impl,
      barFold: () => { if (open) { open = ''; render(); } },     // the bar went away, or another panel was picked
      __probe: () => ({ status: isStale() ? 'stale' : status, lit, cfg: { ...cfg }, units: units(), place: place(), chosen,
        matches: matches.map((m) => ({ ...m })), lastGood, stale: isStale(), timerPending: tickTimer != null }),
      // How much room each look needs, for a dashboard that shares its room out (row 2.961): the least it shows everything in with no
      // scrolling, measured at 450 wide, 2027-01-02, and a size it is easy to read at.
      room() {
        const graph = !!graphOf(), figures = look() === 'people' || look() === 'houses';
        return { least: [450, figures ? 380 : graph ? 340 : 280], best: [620, figures ? 480 : graph ? 400 : showing() === 'both' ? 480 : 340] };
      },
      init() {
        let cssHref = '';
        try { cssHref = new URL('../weather.css', import.meta.url).href; } catch { /* unstyled, still works */ }
        mount.innerHTML = `${cssHref ? `<link rel="stylesheet" data-weather-css href="${esc(cssHref)}">` : ''}<div class="wx-wrap" data-weather-root></div>`;
        rootEl = mount.querySelector('[data-weather-root]');
        mount.addEventListener('click', onClick);
        applyState(state?.get?.());
        own.set(state?.get?.());
        state?.subscribe?.((s) => { if (dead) return; own.set(s); applyState(s); carryOver(); onSettings(); });
        offPlace = myPlace?.subscribe(() => { if (dead) return; carryOver(); onSettings(); }) || null;
        offHours = onClockHours(() => { if (!dead) render(); });   // the clock may load after this, or be changed
        bus.subscribe('weather/next', () => moveLit(1));
        bus.subscribe('weather/prev', () => moveLit(-1));
        bus.subscribe('weather/select', () => selectLit());
        bus.subscribe('weather/back', () => { lit = -1; if (from) { from = 0; render(); } else paintLit(); });
        // Another theme, another background: looked at again once it is up (it fades in, livescene.js FADE_MS).
        // The same when the scene's own choices change, such as a concert standing in Winter.
        for (const topic of ['screen/theme-picked', 'screen/scene-changed']) bus.subscribe(topic, () => { if (look() === 'scene') setT(() => { if (!dead) render(); }, FADE_MS + 200); });
        offPeople = onPeopleDrawn(lookAgain);   // ours are up now, or another panel's people took the places or gave them back
        bus.subscribe('weather/ask', () => render());   // a room's window, just mounted, wants the weather now
        carryOver();
        if (place().kind === 'none') myPlace?.want();
        render();
        onSettings();
      },
      onResize() { if (shown() && !asking && (graphOf() || wide() !== drawnWide)) render(); else if (!dead) markStanding(); },
      onHide() { try { state?.flush?.(); } catch { /* nothing to do */ } },
      destroy() {
        dead = true;
        seq++;
        try { offPlace?.(); } catch { /* gone */ }
        offHours?.();
        offPeople?.(); clockSize?.disconnect(); clockMoves?.disconnect();
        if (sent) { sent = ''; try { setScenePeople(ctx.instanceId || 'weather', null); } catch { /* gone */ } }
        tickTimer = null;
        for (const id of [...liveTimers]) clearT(id);
        try { inflight?.abort(); } catch { /* gone */ }
        mount.removeEventListener('click', onClick);
        try { if (lastSpeech && ctx.output?.cancel) ctx.output.cancel(lastSpeech); } catch { /* gone */ }
      },
    };
  },
);
