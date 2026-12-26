// modules/what_to_wear.js — WHAT TO WEAR: today's weather, turned into clothes. Somebody stands dressed for it beside a short
// list: a warm coat, a hat, take an umbrella, and why.
//
// The game jam's second round (Mike, 2026-12-24: "anything but a game ... something practical, or entertaining").
//
// *** NO SECOND WEATHER, AND NO SECOND PLACE SETTING. *** The Weather panel on the same screen already says what it knows
// (`weather/now`, which the room's window and the live wallpaper follow), and this listens, and asks for it once (`weather/ask`).
// LIVE WEATHER WITH NO WEATHER PANEL, AND OTHER DAYS (2026-12-25). Mike: "if you could hit a button and just say, okay, for the live weather or
// for Tuesday". Then it asks for the forecast itself, with the Weather panel's own request and reading of it (weather.js), for the site's
// one location (my_place.js), so there is still one weather and one place. With no location set, nothing is sent and it asks a person:
// how is it outside? Two presses, and it is good until midnight.
//
// WHAT ELSE IT IS MADE OF. The clothes are Design's, one piece at a time (wardrobe.js), on Design's figure
// (character_kit.js): your own character when you have made one, else Thimble, who keeps the dressing room
// (character_pool.js). One switch steps through the buttons with the site's shared walk (control_walk.js).
//
// IT IS A SUGGESTION, and says so in how it talks: people differ by several degrees in what feels cold, so "You usually
// feel" moves it a step either way. It says what the weather is and what people put on for it: no advice about health or safety.
//
// NOBODY IS WAITED FOR. With nothing known it rests on the question and everything else on the screen carries on; it speaks
// only when somebody presses.

import { registerModule } from '../module.js';
import { figureBody } from '../character_kit.js';
import { outfitIdFor, NONE } from '../wardrobe.js';
import { poolCharacter } from '../character_pool.js';
import { figureParts } from '../avatar_figure.js';
import { AVATAR_KEY, readAvatar } from '../avatar.js';
import { createControlWalk } from '../control_walk.js';
import { esc } from '../quiz_flow.js';
import { ensureStartStyle } from '../game_start.js';
import { forecastUrl, normalizeForecast, describeCode, aheadOf, resolveUnits, dayLabel, MAX_DAYS, CREDIT } from './weather.js';
import { getJson, askMyPlace } from '../my_place.js';

export const TYPE = 'what_to_wear';

// ---- the rules, pure ------------------------------------------------------------------------------------------------
// Six steps of how it FEELS (the weather's own "feels like", so wind is already in it), each with the top of its range in
// Celsius. Argued: a step is about 6 degrees C (10 F), which is about what one more layer is worth to somebody walking.
// `say` is what a person would call it, and `at` a middling day of that kind, for when a person says so by hand.
export const STEPS = Object.freeze([
  { key: 'freezing', label: 'Freezing', upTo: -3, at: -8 },
  { key: 'cold', label: 'Cold', upTo: 5, at: 1 },
  { key: 'cool', label: 'Cool', upTo: 12, at: 9 },
  { key: 'mild', label: 'Mild', upTo: 18, at: 15 },
  { key: 'warm', label: 'Warm', upTo: 25, at: 22 },
  { key: 'hot', label: 'Hot', upTo: Infinity, at: 30 },
].map((s) => Object.freeze(s)));
export const SKIES = Object.freeze([
  Object.freeze({ key: 'dry', label: 'Dry' }), Object.freeze({ key: 'rain', label: 'Rain' }), Object.freeze({ key: 'snow', label: 'Snow' })]);
export const stepFor = (feelsC) => STEPS.find((s) => feelsC <= s.upTo) || STEPS[STEPS.length - 1];

// One step, for somebody who feels the cold or runs warm.
export const FEELS_SHIFT_C = 6;
// It gets this much colder later: worth carrying a layer for. Most of one step.
const COOLS_BY_C = 5;
// Rain at least this likely in the hours ahead is worth an umbrella: carrying one for nothing costs less than getting wet.
const RAIN_LIKELY = 40;
// Above this an ordinary umbrella turns inside out (about 25 mph, "strong breeze", where forecasters say the same).
const TOO_WINDY_KMH = 40;
// A reading older than this is about some other part of the day.
export const OLD_AFTER_MS = 6 * 60 * 60 * 1000;
// Its own forecast is asked for again after this long: the Weather panel's own default.
export const FORECAST_EVERY_MS = 60 * 60 * 1000;

const CLOTHES = Object.freeze({
  freezing: { top: 'top.winterParka', hat: 'hat.winterSki', pants: 'pants.fallFlannel', shoes: 'shoes.fallFlannel', accessory: 'accessory.winterParka',
    list: ['Your warmest coat', 'A hat over your ears', 'Gloves and a scarf', 'Warm boots'] },
  cold: { top: 'top.winterParka', hat: 'hat.fallFlannel', pants: 'pants.fallFlannel', shoes: 'shoes.fallFlannel', accessory: 'accessory.winterSki',
    list: ['A warm coat', 'A hat and a scarf', 'Gloves, if your hands get cold'] },
  cool: { top: 'top.fallSweater', hat: NONE, pants: 'pants.fallSweater', shoes: 'shoes.fallSweater', accessory: 'accessory.fallSweater',
    list: ['A sweater', 'A jacket on top'] },
  mild: { top: 'top.springCardigan', hat: NONE, pants: 'pants.springCardigan', shoes: 'shoes.springCardigan', accessory: NONE,
    list: ['Long sleeves', 'A light sweater or cardigan'] },
  warm: { top: 'top.summerShirt', hat: NONE, pants: 'pants.summerShirt', shoes: 'shoes.summerShirt', accessory: NONE,
    list: ['A shirt is enough'] },
  hot: { top: 'top.summerShirt', hat: 'hat.summerShirt', pants: 'pants.summerShirt', shoes: 'shoes.summerShirt', accessory: NONE,
    list: ['Something thin and loose', 'A hat for the sun'] },
});

const WET = ['rain', 'drizzle', 'sleet', 'storm'];
/** What `weather/now` said, made safe: { feelsC, icon, words, temp, windKmh, isDay, ahead, units, at, stale } or null. */
export function readReading(p, nowMs = Date.now()) {
  if (!p || typeof p !== 'object') return null;
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const feelsC = n(p.feelsC) ?? n(p.tempC);
  if (feelsC == null) return null;
  const at = n(p.at);
  if (at != null && nowMs - at > OLD_AFTER_MS) return null;
  const a = p.ahead && typeof p.ahead === 'object' ? p.ahead : {};
  return { feelsC, tempC: n(p.tempC) ?? feelsC, icon: String(p.icon || ''), words: String(p.words || ''), temp: String(p.temp || ''),
    windKmh: n(p.windKmh), isDay: p.isDay !== false, stale: p.stale === true, at, units: p.units === 'f' ? 'f' : 'c',
    ahead: { minC: n(a.minC), rainPct: n(a.rainPct) } };
}
/** The forecast's own "now", as the same reading. */
export function nowReading(model, units, at) {
  const n = model?.now, c = n && describeCode(n.code, n.isDay);
  return n ? readReading({ tempC: n.tempC, feelsC: n.feelsC, icon: c.icon, words: c.words, temp: degrees(n.tempC, units), windKmh: n.windKmh, isDay: n.isDay,
    units, ahead: aheadOf(model), at }, at) : null;
}
// A DAY IS DRESSED FOR AS A WHOLE, a good way up from its coldest to its warmest: people are mostly out in the warmer part of it, and the
// layer for later says the rest. AGAINST: somebody out at dawn is dressed too lightly; the low is written beside it.
const INTO_THE_DAY = 0.7;
/** One day of the forecast as a reading, or null when that day has no temperatures. It has no wind and no "feels like": the forecast gives neither by day. */
export function dayReading(model, i, units) {
  const d = model?.days?.[i];
  if (!d || d.minC == null || d.maxC == null) return null;
  const c = describeCode(d.code, true), mid = d.minC + (d.maxC - d.minC) * INTO_THE_DAY;
  return { feelsC: mid, tempC: mid, icon: c.icon, words: c.words, temp: '', windKmh: null, isDay: true, stale: false, at: null, units,
    ahead: { minC: d.minC, rainPct: d.rainPct }, day: { label: dayLabel(d.date, i, { long: true }), low: degrees(d.minC, units), high: degrees(d.maxC, units) } };
}
/** What a person said, as the same reading. */
export function sayReading({ step, sky }) {
  const s = STEPS.find((x) => x.key === step);
  if (!s) return null;
  return { feelsC: s.at, tempC: s.at, icon: sky === 'rain' ? 'rain' : sky === 'snow' ? 'snow' : '', words: '', temp: '', windKmh: null,
    isDay: true, stale: false, at: null, units: 'c', ahead: { minC: null, rainPct: null }, byHand: { step: s.key, sky } };
}
const degrees = (c, units) => `${Math.round(units === 'f' ? c * 9 / 5 + 32 : c)}°`;
const lowFirst = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);

/** The clothes and the words for a reading. `feel`: 'cold' (feels the cold), 'usual', 'warm' (runs warm). */
export function adviceFor(r, { feel = 'usual' } = {}) {
  const shift = feel === 'cold' ? -FEELS_SHIFT_C : feel === 'warm' ? FEELS_SHIFT_C : 0;
  const step = stepFor(r.feelsC + shift);
  const c = CLOTHES[step.key];
  const pieces = { hat: c.hat, top: c.top, pants: c.pants, shoes: c.shoes, accessory: c.accessory };
  const list = c.list.map((words) => ({ words, why: '' }));
  const add = (words, why = '') => list.push({ words, why });
  const wet = WET.includes(r.icon), snow = r.icon === 'snow', icy = r.icon === 'sleet';
  const windy = r.windKmh != null && r.windKmh >= TOO_WINDY_KMH;
  const later = !wet && !snow && r.ahead.rainPct != null && r.ahead.rainPct >= RAIN_LIKELY;
  let umbrella = false;
  if (wet) {
    pieces.shoes = 'shoes.oceanSlicker';
    if (step.key === 'cool' || step.key === 'mild') {
      Object.assign(pieces, { top: 'top.oceanSlicker', hat: 'hat.oceanSlicker', accessory: NONE });
      list[1] = { words: 'A raincoat on top', why: '' };      // in place of the jacket or the cardigan
    }
    add(icy ? 'Shoes that grip' : 'Shoes that keep the wet out', icy ? 'It may be icy.' : '');
  }
  if (snow) {
    const boots = list.find((i) => i.words === 'Warm boots');
    if (boots) boots.words = 'Warm boots that grip'; else add('Boots that grip', 'There is snow.');
  }
  if (wet || later) {
    umbrella = !windy;
    const why = later ? `Rain is ${Math.round(r.ahead.rainPct)}% likely${r.day ? '' : ' later'}.` : '';
    if (windy) add('A hood', `${why ? `${why} ` : ''}It is too windy for an umbrella.`);
    else add('An umbrella', why);
  }
  if (!wet && r.isDay && ['sun', 'partly-day'].includes(r.icon) && (step.key === 'warm' || step.key === 'hot')) add('Sunglasses');
  // Only when it cools down to something a person would put a layer on for: a hot day turning warm is not that.
  const evening = r.ahead.minC == null ? null : stepFor(r.ahead.minC + shift).key;
  if (evening && r.tempC - r.ahead.minC >= COOLS_BY_C && step.key !== 'freezing' && !['warm', 'hot'].includes(evening)) {
    add('A layer for later', `It gets down to ${degrees(r.ahead.minC, r.units)}.`);
  }
  return { step: step.key, pieces, list, umbrella, storm: r.icon === 'storm' };
}
/** The weather itself, in a few words: "41° and light rain", or "Cold and raining" when a person said so. */
export function weatherWords(r) {
  if (r.byHand) {
    const s = STEPS.find((x) => x.key === r.byHand.step).label;
    return r.byHand.sky === 'rain' ? `${s}, and raining` : r.byHand.sky === 'snow' ? `${s}, and snowing` : `${s} and dry`;
  }
  if (r.day) return `${r.day.label}: ${r.day.low} to ${r.day.high}${r.words ? ` and ${lowFirst(r.words)}` : ''}`;
  const feels = degrees(r.feelsC, r.units);
  return [`${r.temp || degrees(r.tempC, r.units)}${r.words ? ` and ${lowFirst(r.words)}` : ''}`,
    feels !== (r.temp || degrees(r.tempC, r.units)) ? `feels like ${feels}` : ''].filter(Boolean).join(', ');
}
export const takeList = (text) => String(text || '').split(/[,\n|]/).map((s) => s.trim()).filter(Boolean).slice(0, 8);   // eight fit under the list
export function spokenAdvice(r, a, take = []) {
  const parts = [`${weatherWords(r).replace(/°/g, ' degrees')}.`, ...a.list.map((i) => `${i.words}.${i.why ? ` ${i.why.replace(/°/g, ' degrees')}` : ''}`)];
  if (a.storm) parts.push('There is thunder about.');
  if (take.length) parts.push(`Before you go: ${take.join(', ')}.`);
  return parts.join(' ');
}

// ---- the settings ---------------------------------------------------------------------------------------------------
export const DEFAULTS = Object.freeze({ who: 'me', feel: 'usual', take: '' });
export const SETTINGS = [
  { key: 'feel', label: 'You usually feel', kind: 'choice', default: 'usual', level: 'essential',
    options: [{ value: 'cold', label: 'Colder than other people' }, { value: 'usual', label: 'About the same as other people' },
      { value: 'warm', label: 'Warmer than other people' }] },
  { key: 'take', label: 'Before you go', kind: 'text', default: '', level: 'essential', maxLength: 200, placeholder: 'Keys, phone, glasses',
    note: 'Things to remember, with commas between them. Empty: no list.' },
  { key: 'who', label: 'Who wears it', kind: 'choice', default: 'me', level: 'standard',
    options: [{ value: 'me', label: 'My own character, or Thimble when I have none' }, { value: 'thimble', label: 'Thimble' }] },
];

// ---- the look: theme roles only; the clothes are Design's ------------------------------------------------------------
const CSS = `
.wtw{position:absolute;inset:0;container-type:size;overflow:auto;color:var(--text);font-family:var(--font)}
.wtw-in{box-sizing:border-box;min-height:100%;display:grid;grid-template-columns:auto minmax(0,1fr);gap:clamp(10px,4cqmin,48px);align-items:center;
  max-width:1100px;margin:0 auto;padding:clamp(10px,3cqmin,36px)}
.wtw-who{margin:0;display:grid;justify-items:center;gap:.6cqmin;font-weight:700;font-size:clamp(13px,3cqmin,26px)}
.wtw-fig{display:block;height:min(78cqh,70cqw);width:auto;max-width:44cqw}
.wtw-h{margin:0 0 clamp(6px,2cqmin,20px);font-size:clamp(20px,6.4cqmin,58px);line-height:1.15;color:var(--text-strong, var(--text))}
.wtw-list{list-style:none;margin:0;padding:0;display:grid;gap:clamp(5px,1.6cqmin,16px);font-size:clamp(17px,4.8cqmin,42px);line-height:1.2}
.wtw-list li{padding-left:.9em;text-indent:-.9em}
.wtw-list li::before{content:"\\2022";display:inline-block;width:.9em;text-indent:0}
.wtw-why,.wtw-note{color:var(--text-muted, var(--text));font-size:.78em}
.wtw-note,.wtw-take{margin:clamp(8px,2cqmin,20px) 0 0;font-size:clamp(14px,3.4cqmin,30px);line-height:1.3}
.wtw-btns{display:flex;flex-wrap:wrap;gap:clamp(8px,2cqmin,18px);margin-top:clamp(10px,3cqmin,28px)}
.wtw-btn.is-scan,.wtw-btn:focus-visible{outline:max(3px,1cqmin) solid var(--scan-ring, var(--focus, var(--link)));outline-offset:max(2px,.5cqmin)}
@container (max-aspect-ratio:1/1){
  .wtw-in{grid-template-columns:minmax(0,1fr);justify-items:center;align-content:center}
  .wtw-fig{height:38cqh;max-width:80cqw}
  .wtw-h{text-align:center}
  .wtw-btns{justify-content:center}
}
`;
// A closed umbrella, held like a cane by the hand on the right (at 150, 188 in the figure's 200 x 320): point down.
const UMBRELLA = '<g data-umbrella><path d="M153 178q0-14 12-14t12 14" fill="none" stroke="var(--text)" stroke-width="5" stroke-linecap="round"/>'
  + '<path d="M153 178V296" stroke="var(--text)" stroke-width="5" stroke-linecap="round"/>'
  + '<path d="M153 200L163 210L155 284H151L143 210Z" fill="var(--accent)" stroke="var(--text)" stroke-width="2" stroke-linejoin="round"/></g>';

registerModule(
  { type: TYPE, title: 'What to wear', core: 'new', dependsOn: 'none', importance: 'optional', settings: SETTINGS,
    description: 'The weather, turned into clothes: what to put on, what to take, and why, for now or for a day this week. It uses the live weather '
      + 'where you are, or you tell it how it is outside.' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const now = ctx.now || (() => Date.now());
    const setTimer = ctx.setTimer || ((f, ms) => setTimeout(f, ms)), clearTimer = ctx.clearTimer || ((h) => clearTimeout(h));
    const thimble = poolCharacter('thimble');
    let cfg = { ...DEFAULTS }, manual = null, reading = null, me = null;
    let asking = null;                   // null | 'step' | 'sky': the question on show
    let half = null;                     // the first answer, while the second is asked
    let root = null, walk = null, drawn = '', dayTimer = null, dead = false, store = null, lastSaid = null;
    const offs = [];
    // Its own forecast, for the site's one location: { key, at, model }, or null. Kept in memory only: it is asked for again.
    const myPlace = ctx.myPlace || null;
    const fetchImpl = ctx.fetch || ((...a) => globalThis.fetch(...a));
    let own = null, getting = false, missed = false, placing = false, day = 0, hourTimer = null, hidden = false, asked = 0;
    const units = () => resolveUnits('auto', ctx.lang || (typeof navigator !== 'undefined' && navigator.language) || 'en-US');
    const placeKey = () => { const p = myPlace?.get(); return p ? `${p.lat},${p.lon}` : ''; };
    const forecast = () => (own && own.key === placeKey() && now() - own.at <= OLD_AFTER_MS ? own : null);
    /** Get the forecast when there is a place and no recent one. Never asks for a place: only a press does that. */
    async function getOwn() {
      const p = myPlace?.get(), key = placeKey();
      if (dead || !p || (own && own.key === key && now() - own.at < FORECAST_EVERY_MS)) return;
      const mine = ++asked;
      getting = true; missed = false; render();
      try {
        const model = normalizeForecast(await getJson(forecastUrl(p, MAX_DAYS), { fetchImpl, setT: setTimer, clearT: clearTimer }));
        if (dead || mine !== asked) return;
        own = { key, at: now(), model };
      } catch (err) { if (!dead && mine === asked) { missed = true; console.warn('what_to_wear: the forecast', err); } }
      if (dead || mine !== asked) return;
      getting = false;
      render();
      armHour();
    }
    function armHour() {
      if (hourTimer != null) clearTimer(hourTimer);
      hourTimer = !dead && !hidden && placeKey() ? setTimer(() => { hourTimer = null; getOwn(); }, FORECAST_EVERY_MS) : null;
    }
    /** "Use the live weather": the location first, when there is none yet. */
    async function goLive(button) {
      if (!myPlace.get()) {
        placing = true;
        try { await askMyPlace(button, myPlace, { lang: ctx.lang || 'en', fetchImpl, setT: setTimer, clearT: clearTimer }); } finally { placing = false; }
        if (dead) return;
      }
      if (myPlace.get()) { setManual(null); asking = null; half = null; day = 0; }
      walk?.clear?.();
      render();
      getOwn();
    }

    const today = () => { const d = new Date(now()); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
    const byHand = () => (manual && manual.day === today() ? sayReading(manual) : null);
    // The Weather panel's reading ages while it sits here, so its age is checked again at each look.
    const fromPanel = () => (reading && (reading.at == null || now() - reading.at <= OLD_AFTER_MS) ? reading : null);
    // What somebody standing there said outranks a forecast for a square eleven kilometers wide.
    const live = () => fromPanel() || (forecast() ? nowReading(own.model, units(), own.at) : null);
    const current = () => (day > 0 && forecast() ? dayReading(own.model, day, units()) : null) || byHand() || live();

    function say(text) {
      if (!text || !ctx.output?.say) return;
      try { if (lastSaid != null) ctx.output.cancel?.(lastSaid); lastSaid = ctx.output.say(text, { source: TYPE }); } catch (e) { console.error('what_to_wear: say', e); }
    }
    const readIt = () => { const r = current(); if (r) say(spokenAdvice(r, adviceFor(r, cfg), takeList(cfg.take))); };

    function setManual(m) {
      manual = m;
      try { state?.set?.({ manual: m }); } catch { /* memory only */ }
    }
    function act(a, v, button) {
      if (dead || placing) return;
      if (a === 'live') { goLive(button); return; }
      if (a === 'days') { asking = 'day'; getOwn(); }
      else if (a === 'day') { day = Number(v) || 0; asking = null; }
      if (a === 'read') { readIt(); return; }
      if (a === 'ask') { asking = 'step'; half = null; }
      else if (a === 'panel') { setManual(null); asking = null; }
      else if (a === 'cancel') { asking = null; half = null; }
      else if (a === 'step') { half = v; asking = 'sky'; }
      else if (a === 'sky') { const m = { step: half, sky: v, day: today() }; asking = null; half = null; setManual(m); }
      walk?.clear?.();
      render();
      if (a === 'sky' || a === 'day') readIt();
    }

    const btn = (a, label, v = '') => `<button type="button" class="gs-btn gs-small wtw-btn" data-act="${a}"${v ? ` data-v="${esc(v)}"` : ''}>${esc(label)}</button>`;
    function figureHtml(a) {
      const mine = cfg.who !== 'thimble' && me;
      const look = mine ? figureParts(me).look : thimble.look;
      const outfit = a ? outfitIdFor(a.pieces) : mine ? figureParts(me).opts.outfit : thimble.outfit;
      const name = mine ? 'You' : thimble.name;
      return `<figure class="wtw-who"><svg class="wtw-fig" viewBox="0 -10 200 330" role="img" aria-label="${esc(a ? `${name}, dressed for it` : name)}">`
        + `${figureBody(look, { outfit, pose: 'stand' })}${a?.umbrella ? UMBRELLA : ''}</svg><figcaption>${esc(name)}</figcaption></figure>`;
    }
    function bodyHtml() {
      const r = current();
      if (asking === 'day') {
        const days = forecast()?.model.days || [];
        const note = days.length ? '' : getting ? 'Getting the forecast.' : missed ? 'The weather service did not answer. Try again in a little while.' : '';
        return `${figureHtml(null)}<div><h2 class="wtw-h">Which day?</h2>${note ? `<p class="wtw-note" role="status">${note}</p>` : ''}`
          + `<div class="wtw-btns">${days.map((d, i) => (i === 0 ? btn('day', 'Now', '0') : dayReading(own.model, i, 'c') ? btn('day', dayLabel(d.date, i, { long: true }), String(i)) : '')).join('')}`
          + `${btn('cancel', 'Never mind')}</div></div>`;
      }
      if (asking || !r) {
        const sky = asking === 'sky';
        const step = STEPS.find((s) => s.key === half);
        // Snow is offered only where there can be some.
        const list = sky ? SKIES.filter((s) => s.key !== 'snow' || step.at <= STEPS[1].at) : STEPS;
        return `${figureHtml(null)}<div><h2 class="wtw-h">${sky ? `${step.label}. And the sky?` : 'How is it outside?'}</h2>`
          + `<div class="wtw-btns">${list.map((s) => btn(sky ? 'sky' : 'step', s.label, s.key)).join('')}${!sky && myPlace && !fromPanel() ? btn('live', getting ? 'Getting the weather…' : 'Use the live weather') : ''}${r || sky ? btn('cancel', 'Never mind') : ''}</div>`
          + `${r || sky ? '' : missed ? '<p class="wtw-note" role="status">The weather service did not answer. You can say how it is, or try again in a little while.</p>'
            : myPlace ? '' : '<p class="wtw-note">With the Weather panel on this screen and its place set, this fills itself in.</p>'}</div>`;
      }
      const a = adviceFor(r, cfg), take = takeList(cfg.take);
      return `${figureHtml(a)}<div><h2 class="wtw-h" data-weather-words>${esc(weatherWords(r))}</h2>`
        + `<ul class="wtw-list">${a.list.map((i) => `<li>${esc(i.words)}${i.why ? ` <span class="wtw-why">${esc(i.why)}</span>` : ''}</li>`).join('')}</ul>`
        + (a.storm ? '<p class="wtw-note">There is thunder about.</p>' : '')
        + (take.length ? `<p class="wtw-take" data-take><strong>Before you go:</strong> ${esc(take.join(', '))}</p>` : '')
        + (r.stale ? '<p class="wtw-note" data-stale>This is from the last weather it had.</p>' : '')
        + `<div class="wtw-btns">${btn('read', 'Read it to me')}${r.day ? btn('day', 'Back to now', '0') : btn('ask', r.byHand ? 'It changed' : 'It feels different')}${myPlace?.get() ? btn('days', 'Another day') : ''}`
        + `${r.byHand && live() ? btn('panel', 'Use the weather') : r.byHand && myPlace ? btn('live', 'Use the live weather') : ''}</div>`
        + `${r.day || (!r.byHand && !fromPanel()) ? `<p class="wtw-note">${esc(CREDIT)}</p>` : ''}</div>`;
    }
    function render() {
      if (dead || !root || placing) return;      // the question about where you are is in the panel: a redraw would take it away
      const html = bodyHtml();
      if (html === drawn) return;
      drawn = html;
      root.innerHTML = html;
    }
    // Midnight ends what somebody said about today. A minute past, so a clock a little fast does not find it still today.
    function armDay() {
      if (dayTimer != null) clearTimer(dayTimer);
      const d = new Date(now());
      dayTimer = setTimer(() => { dayTimer = null; if (dead) return;
        day = 0; own = null;                       // yesterday's forecast would call today Tomorrow
        render(); if (!hidden && !fromPanel()) getOwn(); armDay(); },
        new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 1).getTime() - d.getTime());
    }
    function openMine() {
      if (!ctx.personId || typeof ctx.makePersonState !== 'function') return;
      try { store = ctx.makePersonState(ctx.personId, AVATAR_KEY) || null; } catch (e) { console.error('what_to_wear: person', e); }
      if (!store) return;
      const take = () => { if (!dead) { me = readAvatar(store.get?.() || {}).figure || null; render(); } };
      try { offs.push(store.subscribe?.(take)); } catch { /* read once below */ }
      Promise.resolve().then(() => store?.load?.()).then(take).catch(() => { /* no character: Thimble */ });
    }
    const onClick = (e) => { const b = e.target.closest?.('[data-act]'); if (b && root?.contains(b)) act(b.dataset.act, b.dataset.v, b); };

    return {
      __probe: () => ({ asking, half, manual, day, getting, missed, placing, reading: current(), lit: root?.querySelector('.is-scan')?.textContent || null }),
      init() {
        ensureStartStyle(mount.ownerDocument || document);
        mount.innerHTML = `<style>${CSS}</style><div class="wtw" data-wtw><div class="wtw-in"></div></div>`;
        root = mount.querySelector('.wtw-in');
        walk = createControlWalk(root);
        mount.addEventListener('click', onClick);
        const apply = (s) => {
          if (dead) return;
          cfg = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, s?.[k] ?? DEFAULTS[k]]));
          manual = s?.manual && typeof s.manual === 'object' ? s.manual : null;
          render();
        };
        apply(state?.get?.());
        offs.push(state?.subscribe?.(apply));
        offs.push(bus.subscribe('weather/now', (p) => { reading = readReading(p, now()); render(); }));
        offs.push(bus.subscribe(`${TYPE}/next`, () => walk.next()), bus.subscribe(`${TYPE}/prev`, () => walk.prev()));
        // One press with nothing lit reads it out, as on the Weather panel; on the question, it lights the first answer.
        offs.push(bus.subscribe(`${TYPE}/select`, () => { if (!asking && current() && !root.querySelector('.is-scan')) readIt(); else walk.select(); }));
        openMine();
        armDay();
        bus.publish('weather/ask', {});
        if (myPlace) {
          offs.push(myPlace.subscribe(() => { if (!placing) { render(); getOwn(); } }));
          if (!fromPanel()) { if (!myPlace.get()) myPlace.want(); getOwn(); }
        }
      },
      onResize() {},
      onShow() { hidden = false; render(); if (!fromPanel()) getOwn(); armHour(); },
      onHide() { hidden = true; if (hourTimer != null) clearTimer(hourTimer); hourTimer = null; state?.flush?.(); },
      destroy() {
        dead = true;
        if (dayTimer != null) clearTimer(dayTimer);
        if (hourTimer != null) clearTimer(hourTimer);
        for (const off of offs) { try { off?.(); } catch { /* gone */ } }
        try { walk?.destroy?.(); } catch { /* gone */ }
        try { store?.destroy?.(); } catch { /* gone */ }
        mount.removeEventListener('click', onClick);
        try { if (lastSaid != null) ctx.output?.cancel?.(lastSaid); } catch { /* gone */ }
      },
    };
  },
);
