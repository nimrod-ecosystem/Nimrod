// weather_walk.js - ASK FOR THE WEATHER, AND ITS PEOPLE WALK ON, over whatever is on the screen, while it is read aloud.
//
// Mike, 2027-01-01 (row 2.950): "if you asked the computer for the weather ... it could tell you the forecast, and then maybe have like the
// people walk out ... the ones for the day would all walk out and stand like across the screen, in chronological order, left to right ...
// and then it could go to the week's forecast ... they just did it in front of whatever you had on the screen. And that could maybe be,
// options you could change. But again, that's only if I actually asked for."
//
// TWO ACTS. Today: somebody for now, then one for every third hour ahead. Then the week: one for each day. Each walks on as their part is
// said, with a few words over them, and the act walks off together before the next. Then it is gone, and nothing is left on the screen.
//
// WHAT IT IS MADE OF, none of it new: the people and their sky (weather_people.js), the walk (motion_kit.js MOTIONS.walk), the forecast and
// its words (modules/weather.js), where the person is (my_place.js), and waiting for the voice to finish (quiz_flow.js createSpeechWatch).
//
// THEY COME FROM THE RIGHT, so the first can go all the way to the left and nobody walks past anybody who is already standing.
//
// IT IS NEVER IN THE WAY. A press goes through it to what is under it, and any press (finger, key, switch, or another command) ends it: it
// lies over the board somebody may be talking with.
//
// LIGHT ENOUGH FOR A PI 400: one person walks at a time, moved as one picture by the browser's compositor. On a screen known to be slow, the
// rain falls over whoever is being talked about only, and an act fades instead of walking off together.
// LESS MOVEMENT: they are all there at once, still, and a mark moves from one to the next as they are read.

import { dayPersonSvg, personOfDay, DAY_PEOPLE } from './weather_people.js';
import { forecastUrl, normalizeForecast, describeCode, hourLabel, dayLabel, spokenNow, spokenDay, resolveUnits, temp, MAX_DAYS, CREDIT } from './modules/weather.js';
import { getJson } from './my_place.js';
import { createSpeechWatch } from './quiz_flow.js';
import { EDGE_TOPIC } from './input.js';

export const WEATHER_WALK_TOPIC = 'weather/walk';        // { show?: 'both' | 'day' | 'week' }

const SHOWS = ['both', 'day', 'week'];
export const WEATHER_WALK_FIELDS = Object.freeze([
  { key: 'weatherAsk', label: 'When you ask for the weather', kind: 'choice', default: 'people', level: 'standard',
    options: [{ value: 'people', label: 'People dressed for it walk on, and it is read aloud (beta)' }, { value: 'voice', label: 'It is only read aloud' }],
    note: 'Say “tell me the weather”. They walk over whatever is on the screen, and go again by themselves. Any press ends it sooner.' },
  { key: 'weatherAskShow', label: 'What it tells you', kind: 'choice', default: 'both', level: 'standard',
    options: [{ value: 'both', label: 'Today, then the week' }, { value: 'day', label: 'Today' }, { value: 'week', label: 'The week' }],
    note: 'Asking for today’s weather, or the week’s, always gives that one.' },
  { key: 'weatherAskWords', label: 'Words over the people', kind: 'toggle', default: true, level: 'standard', on: 'Yes', off: 'No' },
].map((f) => Object.freeze(f)));

const EVERY = 3;                     // hours between today's people: far enough apart that the weather has changed
const LATER = 4;                     // of them after now: twelve hours, which is as far as the forecast is read (weather.js MAX_HOURS)
const KEEP_MS = 30 * 60 * 1000;      // asked again within this, it is the same forecast: the Weather panel's own default
const CROSS_MS = 2600, LEAST_MS = 900;      // a walk over the whole screen, and the shortest one
const HOLD_MS = 1800;                // everybody stands there a moment before they go
const WPM = 160;                     // with no voice to wait for: the pace quizzes give for reading (quiz_flow.js readWpm)
const SPOKEN_MAX = 3;                // a voice that never says it has finished is given this many times as long as reading takes

/** What will be shown and said: [{ act: 'day' | 'week', people: [{ label, words, say, svg }] }]. PURE. */
export function planWeather(model, { show = 'both', units = 'c', place = '' } = {}) {
  const deg = (c) => (temp(c, units) == null ? '' : `${temp(c, units)}°`);
  const acts = [], days = model?.days || [];
  if (show !== 'week' && model?.now) {
    const n = model.now, at = Math.max(0, DAY_PEOPLE.indexOf(personOfDay(days[0]?.date, 0)));
    const hour = (h, i, label, say) => {
      const c = describeCode(h.code, h.isDay);
      return { label, words: [deg(h.tempC), c.short].filter(Boolean).join(' '), say: say || `${label}: ${temp(h.tempC, units) ?? 'about the same'}${temp(h.tempC, units) == null ? '' : ' degrees'}, ${c.words.toLowerCase()}.`,
        svg: [{ minC: h.feelsC ?? h.tempC, maxC: h.feelsC ?? h.tempC, rainPct: h.rainPct ?? null }, { who: DAY_PEOPLE[(at + i) % DAY_PEOPLE.length], icon: c.icon, number: deg(h.tempC), label: `${label}: ${c.words}` }] };
    };
    const later = (model.hours || []).filter((_, i) => i % EVERY === EVERY - 1).slice(0, LATER);
    acts.push({ act: 'day', people: [hour(n, 0, 'Now', spokenNow(model, units, { place })), ...later.map((h, i) => hour(h, i + 1, hourLabel(h.time)))] });
  }
  if (show !== 'day' && days.length) {
    // Today has just been told, when both are.
    const list = days.map((d, i) => [d, i]).slice(acts.length ? 1 : 0);
    if (list.length) acts.push({ act: 'week', people: list.map(([d, i]) => {
      const c = describeCode(d.code, true);
      return { label: dayLabel(d.date, i), words: [[deg(d.maxC), deg(d.minC)].filter(Boolean).join(' / '), c.short].filter(Boolean).join(' '), say: spokenDay(model, i, units),
        svg: [d, { i, icon: c.icon, number: deg(d.maxC), label: `${dayLabel(d.date, i, { long: true })}: ${c.words}` }] };
    }) });
  }
  return acts;
}

const text = (v, n) => String(v ?? '').slice(0, n), num = (v) => (Number.isFinite(v) ? v : null);
/** What another screen sent (screens_together.js), made safe to draw: words as words, numbers as numbers, and people we have. Null: nothing. PURE. */
export function readPlan(data) {
  const acts = (Array.isArray(data?.acts) ? data.acts : []).slice(0, 2).map((a) => ({ act: a?.act === 'week' ? 'week' : 'day',
    people: (Array.isArray(a?.people) ? a.people : []).slice(0, MAX_DAYS).map((p) => {
      const [d, o] = [0, 1].map((n) => (Array.isArray(p?.svg) && p.svg[n]) || {});
      return { label: text(p?.label, 40), words: text(p?.words, 60), say: '',
        svg: [{ date: text(d.date, 10), minC: num(d.minC), maxC: num(d.maxC), rainPct: num(d.rainPct) },
          { i: Math.max(0, Math.trunc(num(o.i) || 0)), ...(DAY_PEOPLE.includes(o.who) ? { who: o.who } : {}), icon: /^[a-z-]{1,20}$/.test(text(o.icon, 21)) ? o.icon : '',
            number: /^-?\d{1,3}°$/.test(text(o.number, 9)) ? o.number : '', label: text(o.label, 80) }] };
    }) })).filter((a) => a.people.length);
  return acts.length ? acts : null;
}

/**
 * `together`: screens_together.js, when this screen may act with others: the one that was asked talks, and the rest walk in step with it.
 * `row()`: the person's choices. `place()`: { lat, lon, name } or null. `calm()`: less movement was asked for. `slow()`: this screen is known
 * to be slow. `tell(words)`: shown when there is no weather to give. Returns { ask(what), stop(), showing }.
 */
export function createWeatherWalk({ host, bus = null, output = () => null, row = () => ({}), place = () => null, calm = () => false, slow = () => false, tell = () => {}, together = null,
  lang = (typeof navigator !== 'undefined' && navigator.language) || 'en-US', fetchImpl = (...a) => globalThis.fetch(...a), now = () => Date.now(),
  setTimeout: setT = (f, ms) => setTimeout(f, ms), clearTimeout: clearT = (t) => clearTimeout(t) } = {}) {
  let kept = null;               // { key, at, model }
  let run = null;                // the one playing: { el, over, ends: Set, said }
  const speech = createSpeechWatch({ output });
  const timers = new Set();

  const out = () => { try { return output(); } catch { return null; } };
  const wait = (r, ms) => new Promise((done) => {
    if (r.over) { done(); return; }
    const end = () => { r.ends.delete(end); timers.delete(t); clearT(t); done(); };
    const t = setT(end, ms);
    timers.add(t); r.ends.add(end);
  });
  // Said to the end, or for as long as it takes to read when the voice is off or cannot say when it is done.
  function say(r, text, { shown = true } = {}) {
    if (r.over) return null;
    const reading = (text.split(/\s+/).length / WPM) * 60000;
    let s = { done: null };
    try { s = speech.say(text, { source: 'weather' }); r.said = s.id; } catch (err) { console.error('weather walk: say', err); }
    if (!s.done) return wait(r, shown ? reading : 0);
    return Promise.race([s.done.then((rec) => (rec?.delivered ? null : wait(r, shown ? reading : 0))), wait(r, reading * SPOKEN_MAX)]);
  }

  async function forecast(p) {
    const key = `${p.lat},${p.lon}`;
    if (kept?.key === key && now() - kept.at < KEEP_MS) return kept.model;
    const model = normalizeForecast(await getJson(forecastUrl(p, MAX_DAYS), { fetchImpl, setT, clearT }));
    kept = { key, at: now(), model };
    return model;
  }

  function stop(r = run) {
    if (!r || r.over) return;
    r.over = true;
    if (run === r) run = null;
    try { if (r.said != null) out()?.cancel?.(r.said); } catch { /* nothing was being said */ }
    for (const end of [...r.ends, ...r.steps]) end();
    if (!r.follows) r.turn?.end();
    for (const off of r.offs) { try { off(); } catch { /* gone */ } }
    r.el?.remove();
  }

  function stageFor(r, still) {
    const doc = host.ownerDocument;
    if (!doc.querySelector('link[data-weather-walk-css]')) {
      const link = doc.createElement('link');
      link.rel = 'stylesheet'; link.href = new URL('./weather.css', import.meta.url).href; link.setAttribute('data-weather-walk-css', '');
      doc.head.append(link);
    }
    const el = doc.createElement('div');
    el.className = 'ww';
    el.dataset.weatherWalk = '';
    if (still) el.dataset.still = '';
    if (slow()) el.dataset.slow = '';
    if (row().weatherAskWords === false) el.dataset.bare = '';
    el.innerHTML = '<div class="ww-row" role="list"></div><p class="ww-credit"></p>';
    el.querySelector('.ww-credit').textContent = CREDIT;
    host.append(el);
    r.el = el;
    return el.firstElementChild;
  }

  // Across the screen at one pace, by the compositor. `from` and `to` in pixels from where they stand.
  async function walk(r, el, from, to, wide) {
    const svg = el.querySelector('svg');
    const ms = Math.max(LEAST_MS, (Math.abs(from - to) / Math.max(1, wide)) * CROSS_MS);
    svg?.removeAttribute('data-stand');
    el.style.visibility = '';
    const a = el.animate?.([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration: ms, easing: 'linear', fill: to ? 'forwards' : 'none' });
    await wait(r, a ? ms : 0);
    svg?.setAttribute('data-stand', '');
  }

  // The other screen's steps: how far it has got. Resolves when it is at `n`, or over.
  const reached = (r, n) => (r.over || r.step >= n ? Promise.resolve() : new Promise((done) => {
    const look = () => { if (!r.over && r.step < n) return; r.steps.delete(look); done(); };
    r.steps.add(look);
  }));

  // `first`: the number of this act's first step. Each person is one, and everybody going is one more.
  async function playAct(r, line, act, still, first) {
    const wide = host.clientWidth || 1;
    line.style.setProperty('--ww-n', act.people.length);
    line.innerHTML = act.people.map((p) => {
      const e = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
      return `<div class="ww-one" role="listitem"${still ? '' : ' style="visibility:hidden"'}><p class="ww-words"><b>${e(p.label)}</b><span>${e(p.words)}</span></p>${dayPersonSvg(p.svg[0], { ...p.svg[1], cls: 'ww-person', walk: !still })}</div>`;
    }).join('');
    const ones = [...line.children];
    for (const [i, p] of act.people.entries()) {
      if (r.follows) await reached(r, first + i); else r.turn?.at(first + i);
      if (r.over) return;
      for (const o of ones) o.toggleAttribute('data-on', o === ones[i]);
      await Promise.all([still ? null : walk(r, ones[i], wide - ones[i].offsetLeft, 0, wide), r.follows ? null : say(r, p.say)]);
    }
    if (r.follows) { await reached(r, first + ones.length); r.did = first + ones.length; }
    for (const o of ones) o.removeAttribute('data-on');
    if (!r.follows) { await wait(r, HOLD_MS); if (!r.over) r.turn?.at(first + ones.length); }
    if (r.over || still) return;
    if (r.el.dataset.slow !== undefined) { const a = line.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: LEAST_MS }); await wait(r, a ? LEAST_MS : 0); return; }
    await Promise.all(ones.map((o) => walk(r, o, 0, host.getBoundingClientRect().left - o.getBoundingClientRect().right, wide)));
  }

  /** Asked for. `what`: 'day', 'week' or 'both', when the words said which; else the person's own choice. Resolves when it is over. */
  async function ask(what = '') {
    // Asked of two screens in one room at once, one of them answers (and the one that does not is about to be told what to show).
    const turn = together ? await together.take('weather').catch(() => undefined) : undefined;
    if (turn === null) return;
    stop();
    const r = run = { el: null, over: false, ends: new Set(), offs: [], said: null, turn, steps: new Set(), step: -1, follows: false };
    turn?.onEnd(() => stop(r));
    const no = (words) => { tell(words); say(r, words, { shown: false }); if (run === r) run = null; r.over = true; };
    const at = place();
    if (!at) { no('I do not know where you are yet. Set your location in Settings, People.'); return; }
    let model = null;
    try { model = await forecast(at); } catch (err) { console.error('weather walk: the forecast', err); }
    if (r.over) return;
    if (!model) { no('I could not reach the weather service just now.'); return; }
    const set = row();
    const show = SHOWS.includes(what) ? what : SHOWS.includes(set.weatherAskShow) ? set.weatherAskShow : 'both';
    const acts = planWeather(model, { show, units: resolveUnits('auto', lang), place: at.name || '' });
    endsOnPress(r);
    try {
      if (set.weatherAsk === 'voice') { for (const act of acts) for (const p of act.people) await say(r, p.say); return; }
      turn?.start({ acts: acts.map((a) => ({ act: a.act, people: a.people.map(({ label, words, svg }) => ({ label, words, svg })) })) });
      await play(r, acts);
    } catch (err) { console.error('weather walk', err); }
    finally { stop(r); }
  }

  async function play(r, acts) {
    const still = !!calm(), line = stageFor(r, still);
    let first = 0;
    for (const act of acts) { if (r.over) return; await playAct(r, line, act, still, first); first += act.people.length + 1; }
  }

  // Another screen was asked, and this one shows it too. Nothing is said here. A press here ends it on both.
  const offFollow = together?.follow('weather', (data, { end }) => {
    const acts = readPlan(data);
    if (!acts || row().weatherAsk === 'voice') return null;
    stop();
    const last = acts.reduce((n, a) => n + a.people.length + 1, 0) - 1;
    const r = run = { el: null, over: false, ends: new Set(), offs: [], said: null, steps: new Set(), step: -1, follows: true };
    endsOnPress(r, end);
    play(r, acts).catch((err) => console.error('weather walk', err)).finally(() => stop(r));
    // The last step is everybody walking off, and that is finished here by itself. A screen that was asleep hears it all at once when it
    // wakes: it is not at that step yet, so it stops, and does not show by itself what was over long ago.
    return { at(step) { r.step = Math.max(r.step, step); for (const look of [...r.steps]) look(); }, end() { if (!(r.did >= last)) stop(r); } };
  });

  // Listened for from when it starts, so the press that asked does not also end it.
  function endsOnPress(r, told = () => {}) {
    const stopIt = () => { if (r.over) return; stop(r); told(); };
    if (bus) { const off = bus.subscribe(EDGE_TOPIC, (e) => { if (e?.phase === 'down') stopIt(); }); if (typeof off === 'function') r.offs.push(off); }
    const onPress = stopIt;
    host.addEventListener('pointerdown', onPress, true);
    r.offs.push(() => host.removeEventListener('pointerdown', onPress, true));
  }

  return { ask, stop: () => stop(), destroy() { stop(); offFollow?.(); speech.destroy(); for (const t of timers) clearT(t); timers.clear(); }, get showing() { return !!run?.el; } };
}
