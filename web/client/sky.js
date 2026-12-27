// sky.js — THE SKY OUTSIDE, FOLLOWED: a screen's live wallpaper shows the time of day and the weather
// where it is, and "With the seasons" turns over on its own at midnight. The live half of seasons.js.
//
// Mike, 2026-10-05: "the weather the user connects and clock will effect the live wallpaper. So if it's
// night and raining where you are it will be night and raining on your live wallpaper."
//
// WHERE THE WEATHER COMES FROM: the Weather panel's own reading. modules/weather.js already fetches the
// forecast for the place somebody typed into it, and says so on the bus (`weather/now`) for the room's
// window; this listens to the same message. NO NEW REQUEST, NO NEW SERVICE, NO KEY, and nothing at all
// without a Weather panel on the screen - then the wallpaper follows only the clock. (A place set for the
// whole screen rather than in a panel is a later step; on Mike's list.)
//
// WHAT IT DOES WITH IT, once a minute and whenever the weather or a setting changes:
//   * the time of day (seasons.js timeOfDay): the real sunrise and sunset at the weather's place, or this
//     device's clock and fixed hours with no place;
//   * the weather (seasons.js weatherKind), while the reading is under three hours old - the same "keep
//     the last good reading through an outage" rule as live_weather.js, after which the sky clears;
//   * tells the page's theme scenes (livescene.js setSceneSky), which re-draw only when it changed;
//   * keeps seasons.js's context (the hemisphere, holidays on or off) and calls `onTheme` when what
//     "With the seasons" paints has changed (a new day, a holiday starting, the place arriving).
//
// A HIDDEN PAGE DOES NO WORK: the minute's check is skipped while the document is hidden, and runs once
// the moment it is shown again. (The scene's own movement is CSS; a hidden page paints nothing.)

import { dateLocale } from './date_words.js';
import { timeOfDay, weatherKind, groundKind, sceneHasSeason, weatherChoiceDefault, SNOW_SCENES, SCENE_SKY, WEATHER_CHOICES, GROUND_CHOICES, setSeasonContext, seasonContext, seasonalKey, HOLIDAYS, HOLIDAY_IDS,
  holidayWindow } from './seasons.js';
import { setSceneSky, claimSceneSky } from './livescene.js';

export const SKY_FOLLOW_KEY = 'skyFollow';
// The single "Holiday looks" on/off of 16aeded. Still READ (false = none, for a screen that saved it);
// no longer offered: each holiday is its own row now (HOLIDAY_FIELDS).
export const HOLIDAYS_KEY = 'holidayLooks';
export const SKY_MODES = Object.freeze(['both', 'weather', 'time', 'off']);
// How long a weather reading counts: live_weather.js's STALE_MS, so the site has one answer.
export const WEATHER_FRESH_MS = 3 * 60 * 60 * 1000;
// How often the time of day is re-checked. Dawn and dusk are an hour wide; a minute is plenty, and the
// check is a little arithmetic.
export const SKY_TICK_MS = 60 * 1000;

/**
 * "Wallpaper follows the sky outside" - ONE row, a choice, rather than two on/off rows: every row is a
 * stop on a one-switch walk through the menu. Default: the weather AND the time of day, argued:
 *   FOR: it is what was asked for; it only shows on a moving scene that answers to it (seasons.js
 *   SCENE_SKY), and only darkens, so words on it get easier to read, not harder; with no Weather panel
 *   the weather half simply has nothing to say. A darker screen at night is also the gentler one.
 *   AGAINST: a scene picked for how it looks now changes by itself - which is what "Neither" is for.
 */
export const SKY_FIELD = Object.freeze({
  key: SKY_FOLLOW_KEY, label: 'Wallpaper follows the sky outside', kind: 'choice', level: 'standard', default: 'both',
  note: 'A moving scene shows the time of day, and the weather from a Weather panel on this screen.',
  options: [
    { value: 'both', label: 'The weather and the time of day' },
    { value: 'weather', label: 'Just the weather' },
    { value: 'time', label: 'Just the time of day' },
    { value: 'off', label: 'Neither' },
  ],
});

/**
 * *** THE SEASON'S WEATHER OR THE REAL ONE, PER THEME, AND THE SNOW ON THE GROUND (row 2.781; seasons.js argues both). ***
 * One key per scene (`weatherInWinter`), so each keeps its own. The weather row shows only on a seasonal scene, and only
 * while the wallpaper follows the weather at all (SKY_FIELD): with that off it would change nothing. The ground row
 * shows on Winter and Christmas; it is ONE key for both, argued: the ground outside is the same ground whichever of
 * the two is on. AGAINST: somebody may want a white Christmas and a green January; the keys can split later.
 */
export const sceneWeatherKey = (scene) => `weatherIn${scene.charAt(0).toUpperCase()}${scene.slice(1)}`;
export const SNOW_GROUND_KEY = 'snowOnGround';
export const SNOW_GROUND_FIELD = Object.freeze({
  key: SNOW_GROUND_KEY, label: 'Snow on the ground', kind: 'choice', level: 'standard', default: 'season',
  note: '“Only after real snow” needs a Weather panel on this screen. Without one, the snow stays.',
  options: [
    { value: 'season', label: 'Always, for the season' },
    { value: 'real', label: 'Only after real snow' },
    { value: 'never', label: 'Never' },
  ],
});
export function sceneWeatherField(scene) {
  const snows = SNOW_SCENES.includes(scene);
  return { key: sceneWeatherKey(scene), label: 'Rain and snow in this theme', kind: 'choice', level: 'standard',
    default: weatherChoiceDefault(scene),
    note: 'For this theme only. The real weather comes from a Weather panel on this screen.',
    options: [{ value: 'season', label: snows ? 'Always snowing' : 'None' }, { value: 'real', label: 'The real weather' }] };
}
const SEASON_SCENES = Object.keys(SCENE_SKY).filter((s) => sceneHasSeason(s));
/** Every key above, for the levels a scene's choices are read and written at. */
export const SCENE_WEATHER_KEYS = Object.freeze([...SEASON_SCENES.map(sceneWeatherKey), SNOW_GROUND_KEY]);
/** The rows to show for the scene on screen. `mode` is SKY_FIELD's value. */
export function sceneWeatherFields(scene, mode) {
  const m = skyModeOf(mode);
  return [
    ...(scene && sceneHasSeason(scene) && (m === 'both' || m === 'weather') ? [sceneWeatherField(scene)] : []),
    ...(SNOW_SCENES.includes(scene) ? [{ ...SNOW_GROUND_FIELD, options: SNOW_GROUND_FIELD.options.map((o) => ({ ...o })) }] : []),
  ];
}
/** A settings row -> livescene's `sceneSettings` for these scenes ({ winter: { weather, ground }, ... }). PURE. */
export function sceneWeatherFrom(row) {
  const out = {};
  for (const s of SEASON_SCENES) {
    const w = row?.[sceneWeatherKey(s)];
    out[s] = { weather: WEATHER_CHOICES.includes(w) ? w : weatherChoiceDefault(s) };
    if (SNOW_SCENES.includes(s)) out[s].ground = GROUND_CHOICES.includes(row?.[SNOW_GROUND_KEY]) ? row[SNOW_GROUND_KEY] : SNOW_GROUND_FIELD.default;
  }
  return out;
}

/**
 * *** ONE ROW PER HOLIDAY (2026-10-05, Design's seasons-holidays handoff): "Each holiday is its own
 * checkbox." *** Shown only while the Colours follow the seasons, so on any other theme the menu is exactly
 * what it was. Eleven rows is eleven stops on a one-switch walk of that tab - ARGUED: a holiday somebody
 * does not keep is the one thing that must be easy to turn off (and one somebody does keep, easy to turn
 * on), and a single "which ones" choice row cannot say "Halloween and Diwali but not Christmas". AGAINST: the
 * walk; a "the usual ones / all / none" choice in front of them is the lighter shape if Mike finds it long.
 * The defaults are the schedule's starter set (seasons.js holidayPrefs argues it). Keys: `holiday` + the
 * schedule's id with a capital (holidayHalloween, holidayLunarNewYear, ...).
 */
export const holidayKey = (id) => `holiday${id.charAt(0).toUpperCase()}${id.slice(1)}`;
export const HOLIDAY_FIELDS = Object.freeze(HOLIDAY_IDS.map((id) => Object.freeze({
  key: holidayKey(id), holiday: id, label: `${HOLIDAYS[id].label} look`, kind: 'toggle', level: 'standard',
  default: !!HOLIDAYS[id].starter, onLabel: 'On', offLabel: 'Off',
  note: 'When the theme is With the seasons, this look shows on its dates.',
})));

/**
 * The holiday's next dates in words, "Oct 25 to Oct 31" ('' when unknown). A menu row's hint shows only its
 * value, so the kiosk puts this in the row's LABEL - "Halloween look, Oct 25 to Oct 31" - where it is read
 * before anybody presses it. The field itself stays static.
 */
export function holidayDatesText(id, { now = Date.now(), lang } = {}) {
  const w = holidayWindow(id, new Date(now));
  if (!w) return '';
  const f = (d) => d.toLocaleDateString(dateLocale(lang), { month: 'short', day: 'numeric' });
  return w.from.valueOf() === w.to.valueOf() ? f(w.from) : `${f(w.from)} to ${f(w.to)}`;
}
export const holidayRowLabel = (id, opts) => {
  const f = HOLIDAY_FIELDS.find((x) => x.holiday === id);
  const dates = holidayDatesText(id, opts);
  return f ? (dates ? `${f.label}, ${dates}` : f.label) : id;
};

/** Which holidays a settings row keeps, as seasons.js holidayPrefs takes it: the per-holiday rows, over the old switch. */
export function holidaysFrom(row = {}) {
  const r = row && typeof row === 'object' ? row : {};
  const out = {};
  for (const id of HOLIDAY_IDS) {
    const v = r[holidayKey(id)];
    if (typeof v === 'boolean') out[id] = v;
    else if (r[HOLIDAYS_KEY] === false) out[id] = false;
  }
  return out;
}

export const skyModeOf = (v) => (SKY_MODES.includes(v) ? v : SKY_FIELD.default);

/**
 * *** AFTER DARK, ANOTHER THEME (2026-11-28, row 2.361). *** Mike: "The time of day feature doesn't seem to be working on
 * the site." The night look only ever reached a moving scene's wash, and only between the panels; the default light theme
 * and most scenes never changed at all. This is Design's "night layer" (theme_schedule.js, point 3: "after dark, show the
 * night scene") for EVERY theme, not only "With the seasons": from night to dawn the screen paints this theme instead,
 * and the person's own choice is untouched (it comes back at dawn).
 * OFF BY DEFAULT, ARGUED (seasons.js point 3): FOR on, a darker screen at night is gentler and it is what "time of day"
 * sounds like; AGAINST, and it wins as the default, the colours under a person's words would change twice a day by
 * themselves, and somebody who chose a light theme chose it. One row turns it on. "Night" here is seasons.js timeOfDay's:
 * the real sunset and sunrise where the Weather panel is, else its fixed hours (19:30 to 06:00).
 */
export const NIGHT_THEME_KEY = 'nightTheme';
export const NIGHT_THEMES = Object.freeze(['off', 'dusk', 'night']);
export const NIGHT_THEME_FIELD = Object.freeze({
  key: NIGHT_THEME_KEY, label: 'After dark, change the theme to', kind: 'choice', level: 'standard', default: 'off',
  note: 'From sunset to sunrise where the Weather panel is, or 7:30 PM to 6 AM by this screen’s clock. Your theme comes back at dawn.',
  options: [
    { value: 'off', label: 'Nothing: keep this theme' },
    { value: 'dusk', label: 'Dusk (dark and calm)' },
    { value: 'night', label: 'Night (stars and an aurora)' },
  ],
});
/** The theme to paint: `choice` while it is night, else `id`. PURE. */
export function nightThemeFor(id, choice, time) {
  return time === 'night' && NIGHT_THEMES.includes(choice) && choice !== 'off' ? choice : id;
}

/**
 * The sky to draw, from a reading and the time. Pure, so the suite checks it without a bus or a clock.
 *   reading  the last `weather/now` ({ code, icon, isDay, lat, lon, at }), or null
 *   mode     SKY_MODES
 * Returns { time, weather, lat, lon }, and `ground` (seasons.js groundKind) when the reading can say.
 */
export function skyFrom(reading, { now = Date.now(), mode = 'both' } = {}) {
  const r = reading && typeof reading === 'object' ? reading : null;
  const fresh = !!r && Number.isFinite(r.at) && now - r.at <= WEATHER_FRESH_MS;
  // The place does not go stale: a town is where it was, even when its forecast is old.
  const lat = r && Number.isFinite(r.lat) ? r.lat : null;
  const lon = r && Number.isFinite(r.lon) ? r.lon : null;
  const m = skyModeOf(mode);
  const time = m === 'both' || m === 'time'
    ? timeOfDay(new Date(now), { lat, lon, isDay: fresh && typeof r.isDay === 'boolean' ? r.isDay : undefined }) : null;
  const weather = (m === 'both' || m === 'weather') && fresh ? weatherKind(r) : null;
  const ground = weather ? groundKind(r) : null;
  return { time, weather, lat, lon, ...(ground ? { ground } : {}) };
}

/**
 * Follow the sky for a screen.
 *   bus        the screen's bus (`weather/now` arrives on it)
 *   read()     the screen's settings row ({ skyFollow, holidayLooks })
 *   subscribe  (fn) => off: told when that row changes (optional)
 *   onTheme({ fade })  "With the seasons" now paints something else: re-apply the theme. `fade` is true
 *              when the DATE moved it (fade the scene, livescene FADE_MS), false when a setting did (at once)
 *   place()    (row 2.814) the person's one location ({ lat, lon }), or null: used before the reading's own
 *   calm()     (seasons, 2026-10-05) true when the screen may change its look now. Design's decision 3: "at
 *              midnight or on the next screen change, not in the middle of a game or a call". A change the
 *              date brings WAITS while calm() is false, re-asked every tick (a minute), and lands the first
 *              tick it is true. The kiosk passes its version-watch hold list (a call, a game, the menu, an
 *              edit view, a recording, somebody pressing something in the last two minutes...). Omitted:
 *              always calm. A change a SETTING brings (a holiday ticked off) lands at once: somebody asked.
 * Returns { sync(), stop(), get state(), get reading(), get pending() }.
 */
export function followSky({ bus, read = () => ({}), subscribe = null, onTheme = null, onTick = null, now = () => Date.now(),
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (id) => clearTimeout(id), calm = () => true,
  doc = (typeof document !== 'undefined' ? document : null), tickMs = SKY_TICK_MS, setSky = setSceneSky, place = null } = {}) {
  let reading = null;
  let state = null;
  let seasonKey = null;
  let pending = null;            // the look the date has moved on to, waiting for a calm moment
  let timer = null;
  let stopped = false;
  const offs = [];

  // The look's identity at `t` under the page's context (seasons.js seasonalKey: the holiday or season,
  // with Hanukkah's night). THE LOOK SHOWING is the one at seasons.js's `at`, which this holds still while
  // a change waits, and moves on when it lands.
  const keyAt = (t) => seasonalKey(new Date(t), seasonContext());
  // This screen follows the sky now: livescene's page clock (for pages with no screen) stands down.
  const claims = setSky === setSceneSky;
  if (claims) { try { claimSceneSky(true); } catch { /* an older livescene */ } }
  setSeasonContext({ at: now() });
  seasonKey = keyAt(now());

  function sync() {
    if (stopped) return;
    if (timer != null) { clearTimer(timer); timer = null; }
    timer = setTimer(sync, tickMs);
    if (doc && doc.hidden) return;                         // nothing to look at; caught up on show
    let cfg = {};
    try { cfg = read() || {}; } catch { cfg = {}; }
    const t = now();
    // (row 2.814) The person's own location, when they have set one: a Weather panel may be showing another town.
    let mine = null;
    try { mine = place?.() || null; } catch { mine = null; }
    const next = skyFrom(mine ? { ...reading, lat: mine.lat, lon: mine.lon } : reading, { now: t, mode: cfg[SKY_FOLLOW_KEY] });
    state = next;
    try { setSky({ time: next.time, weather: next.weather, ...(next.ground ? { ground: next.ground } : {}) }); } catch (err) { console.error('sky: scene', err); }
    // (2026-11-28) Every check, for the screen's own clock-driven looks (the after-dark theme): told the place and the time.
    try { onTick?.({ lat: next.lat, lon: next.lon, at: t }); } catch (err) { console.error('sky: tick', err); }
    setSeasonContext({ lat: next.lat, holidays: holidaysFrom(cfg) });
    const shownAt = seasonContext().at ?? t;
    const keyNow = keyAt(t);
    let fade = false;
    if (keyAt(shownAt) !== keyNow) {
      // The date has moved the look on. Only at a calm moment.
      let ok = true;
      try { ok = calm() !== false; } catch { ok = true; }
      if (!ok) { pending = keyNow; return; }
      fade = true;
    }
    pending = null;
    setSeasonContext({ at: t });
    if (keyNow !== seasonKey) {
      seasonKey = keyNow;
      try { onTheme?.({ fade }); } catch (err) { console.error('sky: theme', err); }
    }
  }

  try {
    if (bus?.subscribe) {
      offs.push(bus.subscribe('weather/now', (p) => {
        if (!p || typeof p !== 'object') return;
        // `at` is when the panel last got the weather; a reading without one counts from now.
        reading = { code: p.code, icon: p.icon, isDay: p.isDay, lat: p.lat, lon: p.lon, snowM: p.snowM, tempC: p.tempC,
          at: Number.isFinite(p.at) ? p.at : now() };
        sync();
      }));
    }
  } catch (err) { console.error('sky: weather', err); }
  try { const off = subscribe?.(() => sync()); if (typeof off === 'function') offs.push(off); } catch { /* no row to follow */ }
  const onVis = () => { if (doc && !doc.hidden) sync(); };
  try { doc?.addEventListener?.('visibilitychange', onVis); } catch { /* no document */ }
  sync();

  return {
    sync,
    get state() { return state ? { ...state } : null; },
    get reading() { return reading ? { ...reading } : null; },
    get pending() { return pending; },
    stop() {
      stopped = true;
      // Nothing holds the page's look still any more: it is "now" again.
      setSeasonContext({ at: null });
      if (timer != null) clearTimer(timer);
      timer = null;
      while (offs.length) { try { offs.pop()(); } catch { /* gone */ } }
      try { doc?.removeEventListener?.('visibilitychange', onVis); } catch { /* no document */ }
      // The page's scenes go back to no sky: nothing is following it any more.
      try { setSky(null); } catch { /* the scene can keep it */ }
      if (claims) { try { claimSceneSky(false); } catch { /* an older livescene */ } }
    },
  };
}
