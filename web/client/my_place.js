// my_place.js: WHERE YOU ARE, SAID ONCE FOR THE WHOLE SITE (row 2.814, 2026-12-25). Mike had typed his zip code for the weather, and
// Tonight's sky still went by the time zone's city: "maybe there can be an overall place where you can set your location".
//
// Checked first (register, module catalog, repo): modules/weather.js had the place lookup and the list to pick from (moved here,
// and still exported from there), modules/night_sky.js its own typed position, zone_places.js the guess from the clock, sky.js the
// Weather panel's position for sunset. Four answers to one question; this is the one they read. ask_in_place.js asks for it.
//
// WHERE IT IS KEPT: `myPlace` on the person's own row, beside their theme (kiosk.js `choiceRow`: the screen's row where a screen has
// no person). Not on a panel: a dashboard is shown to other people, and where somebody lives is theirs. handover.py and seats.py
// copy that row by named keys only, and this is not one of them, so it stays with the person it belongs to.
//
// WHAT IS KEPT: the town's name and its position to a tenth of a degree (about 11 km). The zip code itself is not: once it has been
// found, nothing needs it. What is typed goes to Open-Meteo (the weather service) to be found, and nowhere else.
//
// A MODULE READS IT AS `ctx.myPlace` (createMyPlace, below); a host without one gives a module nothing, and it does what it did.

import { reachTrouble, cantReachWords } from './outside_reach.js';
import { promptInPlace, pickInPlace } from './ask_in_place.js';

export const MY_PLACE_KEY = 'myPlace';
export const OPEN_METEO_GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';
// The address to allow in a blocker: the lookup and the forecast are both under it.
export const OPEN_METEO_HOST = 'open-meteo.com';
// Rounding a position before it is stored or sent. One decimal is ~11 km: Open-Meteo's own models run at 1-11 km, so a finer
// position buys little forecast and gives away a street. Equal to live_weather.js's rule.
export const COORD_DECIMALS = 1;
// How many places a typed name offers. Five is enough to tell the Springfields apart and short enough for a switch to walk.
export const MATCHES = 5;
// A request with no answer after this long counts as failed. Well past a slow facility connection.
export const FETCH_TIMEOUT_MS = 20000;
// The longest thing to type: a long town with its state.
const TYPED_MAX = 80;

export const MY_PLACE_FIELD = Object.freeze({
  key: MY_PLACE_KEY, label: 'Zip code or town', kind: 'text', default: '', level: 'standard', maxLength: TYPED_MAX, placeholder: 'such as 10001 or Boston',
  note: 'One place for the whole site: the weather, tonight’s sky, and when it gets dark. What you type is sent to Open-Meteo, a free '
    + 'weather service, to find it. Kept with your own settings: the town and its position, rounded to about 11 km. The zip code itself is not kept.',
});

export const roundCoord = (n) => { const f = 10 ** COORD_DECIMALS; return Math.round(Number(n) * f) / f; };

/** "40.7, -74" as a rounded { lat, lon }, or null. PURE. */
export function typedPosition(text) {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(String(text ?? ''));
  const lat = m ? Number(m[1]) : NaN, lon = m ? Number(m[2]) : NaN;
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat: roundCoord(lat), lon: roundCoord(lon) } : null;
}

export function geocodeUrl(query, lang = 'en', count = MATCHES) {
  const l = /^[a-z]{2}/i.exec(String(lang || 'en'))?.[0]?.toLowerCase() || 'en';
  return `${OPEN_METEO_GEOCODE}?name=${encodeURIComponent(String(query).trim())}&count=${count}&language=${l}&format=json`;
}

/** Geocoder answer -> up to MATCHES places. Nothing found is an empty list, never a throw. */
export function placesFrom(json) {
  const list = Array.isArray(json?.results) ? json.results : [];
  return list
    .filter((r) => r && Number.isFinite(r.latitude) && Number.isFinite(r.longitude))
    .slice(0, MATCHES)
    .map((r) => ({ name: [r.name, r.admin1, r.country].filter(Boolean).join(', '), lat: roundCoord(r.latitude), lon: roundCoord(r.longitude) }));
}

/** fetch with a timeout, resolving to JSON or throwing. The timer is always cleared. */
export async function getJson(url, { fetchImpl = (...a) => globalThis.fetch(...a), setT = (f, ms) => setTimeout(f, ms), clearT = (id) => clearTimeout(id),
  timeoutMs = FETCH_TIMEOUT_MS, onAbort } = {}) {
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  onAbort?.(ac);
  let timer = null;
  const timeout = new Promise((_, reject) => { timer = setT(() => { try { ac?.abort(); } catch { /* gone */ } reject(new Error('timed out')); }, timeoutMs); });
  try {
    const res = await Promise.race([fetchImpl(url, ac ? { signal: ac.signal } : undefined), timeout]);
    if (!res || !res.ok) throw new Error(`HTTP ${res && res.status}`);
    return await Promise.race([res.json(), timeout]);
  } finally { if (timer != null) clearT(timer); }
}

/** A kept place, checked: { name, lat, lon }, or null. PURE. */
export function placeRecord(v) {
  if (!v || typeof v !== 'object' || !Number.isFinite(v.lat) || !Number.isFinite(v.lon) || Math.abs(v.lat) > 90 || Math.abs(v.lon) > 180) return null;
  const lat = roundCoord(v.lat), lon = roundCoord(v.lon);
  return { name: String(v.name || `${lat}, ${lon}`).slice(0, 200), lat, lon };
}
export const samePlace = (a, b) => !!a && !!b && roundCoord(a.lat) === roundCoord(b.lat) && roundCoord(a.lon) === roundCoord(b.lon);
/** "Springfield" of "Springfield, Illinois, United States". */
export const placeShort = (name) => String(name || '').split(',')[0].trim();

/** What was typed, found: { kind: 'found', place } | { kind: 'pick', matches } | { kind: 'short' | 'none' } | { kind: 'failed', trouble }. */
export async function lookUpPlace(text, { lang = 'en', ...net } = {}) {
  const q = String(text ?? '').trim();
  const at = typedPosition(q);
  if (at) return { kind: 'found', place: placeRecord(at) };
  if (q.length < 2) return { kind: 'short' };
  try {
    const matches = placesFrom(await getJson(geocodeUrl(q, lang), net));
    if (!matches.length) return { kind: 'none' };
    return matches.length === 1 ? { kind: 'found', place: matches[0] } : { kind: 'pick', matches };
  } catch (err) { return { kind: 'failed', trouble: reachTrouble(err) }; }
}

/** The lookup did not answer: what to say. `err`: what getJson threw, or its trouble already read. PURE. */
export const cantFind = (text, err) => `Could not look up “${text}” just now. ${cantReachWords('The weather service', { host: OPEN_METEO_HOST, trouble: err instanceof Error ? reachTrouble(err) : err })}`;
/** Why what was typed gave no place, in words. PURE. */
export function lookUpWords(found, text) {
  if (found.kind === 'short') return 'Type a little more: a zip code, or a town.';
  if (found.kind === 'none') return `No place called “${text}” was found. Check the spelling, or try the town’s name.`;
  if (found.kind === 'failed') return cantFind(text, found.trouble);
  return '';
}

/**
 * The screen's one place, for its menu and every panel on it.
 *   row()    the row it is kept on ({ get, set }), whoever that is now
 *   ready()  false while whose screen this is is still being found out: nothing is written then, so nobody's place lands on the wrong row
 *   search() once, when a panel wants a place and none is set: a place already given to a Weather panel elsewhere, or null
 * Returns { get, set, offer, want, changed, subscribe }.
 */
export function createMyPlace({ row, ready = () => true, search = null } = {}) {
  const subs = new Set();
  let last = null, searched = false, wanted = false;
  const get = () => { try { return placeRecord((row()?.get?.() || {})[MY_PLACE_KEY]); } catch { return null; } };
  const isReady = () => { try { return ready() !== false; } catch { return false; } };
  function changed() {
    const now = get(), sig = JSON.stringify(now);
    if (sig !== last) { last = sig; for (const f of [...subs]) { try { f(now); } catch (err) { console.error('my place', err); } } }
    if (wanted) look();
  }
  function set(place) {
    try { row()?.set?.({ [MY_PLACE_KEY]: placeRecord(place) }); } catch (err) { console.error('my place: keep', err); }
    changed();
  }
  /** A place given to one panel before there was one for all. Taken when none is set. True when the site's place is now that one. */
  function offer(place) {
    const p = placeRecord(place);
    if (!p || !isReady()) return false;
    if (!get()) set(p);
    return samePlace(get(), p);
  }
  function look() {
    if (searched || !search || !isReady()) return;
    searched = true;
    if (get()) return;
    Promise.resolve().then(search).then((p) => { if (p) offer(p); }).catch(() => { /* offline: asked again on the next visit */ });
  }
  last = JSON.stringify(get());
  return { get, set, offer, changed, want() { wanted = true; look(); }, subscribe(f) { subs.add(f); return () => subs.delete(f); } };
}

const ASK_CSS = `.mp-ask+.aip{margin:.5em 0;padding:.6em .8em;border:1px solid var(--border);border-radius:12px;background:var(--surface);color:var(--text);max-height:none;font-size:clamp(16px,3.6cqmin,28px)}
.mp-ask+.aip .aip-text{margin:0 0 .5em;display:block}
.mp-ask+.aip input{font:inherit;min-height:48px;box-sizing:border-box;padding:0 .5em;width:100%;max-width:24em;border:2px solid var(--border);border-radius:10px;background:var(--surface);color:var(--text)}
.mp-ask+.aip .aip-row{display:flex;gap:8px;flex-wrap:wrap}
.mp-ask+.aip button{font:inherit;font-weight:700;min-height:48px;padding:0 1em;border:2px solid var(--see-line,var(--border));border-radius:12px;background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:var(--text);cursor:pointer}
.mp-ask+.aip :is(button,input):focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:2px}
.mp-ask+.aip :is(button,input):is(.is-scan,[data-on="1"]){outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}`;

/**
 * Ask for the place right where `button` is, and keep it as the site's one place. The button's own row gets the class `mp-ask`, so the
 * question is drawn to be read across a room. Resolves the place, or null when nobody gave one (nothing waits on an answer).
 */
export async function askMyPlace(button, myPlace, { lang = 'en', ...net } = {}) {
  const line = button?.parentElement;
  if (!line || !myPlace) return null;
  line.classList.add('mp-ask');
  const doc = button.ownerDocument;
  if (!line.querySelector('[data-mp-css]')) { const s = doc.createElement('style'); s.dataset.mpCss = ''; s.textContent = ASK_CSS; line.append(s); }
  let label = 'Your zip code or town. It is sent to Open-Meteo, a free weather service, to find it, and the whole site uses it:', typed = '';
  for (;;) {
    const answer = promptInPlace(button, { label, value: typed, save: 'Use it', maxLength: TYPED_MAX });
    // A small panel scrolls: the box and its buttons are brought into view, not left under the edge.
    line.parentElement?.querySelector('.aip-row')?.scrollIntoView?.({ block: 'nearest' });
    typed = await answer;
    if (typed == null || !button.isConnected) return null;
    const words = button.textContent;
    button.disabled = true; button.textContent = 'Looking it up…';
    const found = await lookUpPlace(typed, { lang, ...net });
    button.disabled = false; button.textContent = words;
    if (!button.isConnected) return null;
    let place = found.place || null;
    if (found.kind === 'pick') {
      const i = await pickInPlace(button, { label: `Which “${typed}”?`, options: found.matches.map((m) => m.name) });
      if (i == null) return null;
      place = found.matches[i];
    }
    if (place) { myPlace.set(place); return place; }
    label = lookUpWords(found, typed);
  }
}
