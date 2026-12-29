// light_cues.js - REAL LIGHTS THAT FOLLOW WHAT IS GOING ON (2026-12-27, row 2.850; beta).
//
// Mike, 2026-12-27: "whatever in goes to whatever out ... the floodlight could change colors in time with the background ...
// you could maybe have it set to like daylight or indoor light, or ... have it go with the lighting of a game. also using
// light colors and like if they're on or off or whatever, things like that for notifications."
//
//   SOURCES say what light they would like.          The background (livescene.js sceneLights), a game, music, daylight, indoor
//                                                    light, a notification. Any module: bus topic `lights/cue`.
//   EACH LIGHT follows what a person picked for it.  Nothing, until somebody picks (the screen's settings, `lightFields`).
//   ONE SENDER does the sending.                     `send(id, look)`: Home Assistant's client on a screen, a pretend light in
//                                                    the suite. A new kind of light is another sender, not another copy.
//
// Not the status light (status_light.js): that is one light showing an emergency, a call or Do not disturb. Where both use the
// same light, the bridge lets the status win and answers "status"; the cue is asked again after a while.
//
// *** HOW OFTEN A LIGHT MAY CHANGE: ONCE A SECOND, UNLESS SOMEBODY PICKS ANOTHER OF THE CHOICES. *** A light that fills a room is
// seen by everybody in it, and none of them chose this screen's settings, so it starts slower than the screen does. A flash is
// a pair of opposing changes (flash_limit.js), so one change a second is at most half a flash a second; the published ceiling is
// three. The fastest choice, a change every half second, is one flash a second, so no choice here reaches the ceiling. The
// screen's own flash limit can only make it slower. The bridge refuses anything faster than the fastest choice as well, so two
// tabs driving one light cannot add up to a flicker. It is also about what a Bluetooth light can keep up with.
//   ONLY THE NEWEST CUE IS SENT. A light that is behind jumps to what is wanted now, never through what it missed.
//   THE GAP COUNTS FROM THE ANSWER, not from the asking, so a slow network cannot bunch two changes together.
//
// *** A BEDTIME SONG ENDS WITH THE LIGHTS OFF (2026-12-29). *** Mike: "make your kid a little bedtime sequence where it plays their
// bedtime song, and all the lights in the room like turn off one by one, and the night light turns on". Only for a light set to
// "The music". Any other music lets go and the light is back as it was, which after a bedtime song could be a bright room. So when
// the song has ended (bus topic `bedtime/state`, { playing, night, done }) the light goes off, and that is how it stays: it is not
// ours any more, so no later page, restart or let-go turns it on again.
//   OFF, NOT LOW. FOR low: nobody is left in a dark room. AGAINST, and it decides it: every light set to the music would stay on
//   all night. The night light is the one to leave on: it is set to something else, or wired to the panel's own night light.
//
// *** A LIGHT SOMEBODY TURNS ON THEMSELVES DURING OR AFTER THE SONG STAYS ON. *** After: nothing is sent once the song has ended.
// During: a light that follows music is sent with `mind`, so the bridge looks first and answers 'person' (nimrod-ha-bridge.py,
// by_hand); that light is then left alone until music starts again. A bridge from before that day does not look.

import { minFlashPeriodMs } from './flash_limit.js';

/** Any module: `bus.publish(LIGHT_CUE_TOPIC, { source: 'game', color: '#ff8800', brightness: 80 })`. See cleanCue. */
export const LIGHT_CUE_TOPIC = 'lights/cue';
/** A bedtime song says how it is going: { playing, night, done }. done with night: the song is over and the night light is on. */
export const BEDTIME_TOPIC = 'bedtime/state';
/** The music stops, and the panel says "not playing", a moment before it says "done": how long the last color is held for that word. */
export const BED_WAIT_MS = 3000;
/** How long "off" is still tried when the light cannot be reached. Later than this somebody may be up and using it. */
export const BED_END_MS = 10 * 60 * 1000;
/** What a module may speak as. Not `notice`: a notification comes only from the screen, which knows Do not disturb and quiet hours. */
export const CUE_SOURCES = Object.freeze(['game', 'scene', 'music']);

export const LIGHT_GAPS = Object.freeze([500, 1000, 2000, 5000]);
export const LIGHT_GAP_DEFAULT_MS = 1000;
/** A failed send is tried again after this: the status light's own wait, for its reason. */
export const LIGHT_RETRY_MS = 30 * 1000;
/** How long a notification colors a light, then it goes back: long enough to look up and see it, short enough not to be "stuck". */
export const NOTICE_MS = 10 * 1000;
export const NOTICE_COLOR = '#2fbf8f', URGENT_COLOR = '#ff0000';

const HEX = /^#[0-9a-f]{6}$/i;
const pct = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.max(0, Math.min(100, Math.round(Number(v)))) : d);

/**
 * A cue as used, or null for "nothing" (the source lets go). PURE.
 *   color '#rrggbb', or colors [..] with everyMs: steps through them on the clock, so a screen and a light with the same list agree
 *   brightness  0-100, a share of the brightness the person set (100). 0, or `on: false`: the light is off.
 *   forMs       how long it lasts (else until the source sends another, or null)
 */
export function cleanCue(c, now = Date.now()) {
  if (!c || typeof c !== 'object') return null;
  const off = c.on === false || pct(c.brightness, 100) === 0;
  const colors = (Array.isArray(c.colors) ? c.colors : [c.color]).filter((x) => typeof x === 'string' && HEX.test(x)).slice(0, 24);
  if (!off && !colors.length) return null;
  const forMs = Number(c.forMs);
  return { off, colors, everyMs: Math.max(LIGHT_GAPS[0], Number(c.everyMs) || 8000), brightness: pct(c.brightness, 100),
    until: Number.isFinite(forMs) && forMs > 0 ? now + forMs : Infinity };
}

/** A cue's color at `now`. PURE. */
export const colorAt = (cue, now) => cue.colors[Math.floor(now / cue.everyMs) % cue.colors.length];

/** Daylight by the time of day (seasons.js timeOfDay): colors by eye, not measured. Night is low and warm, so it can stay on. */
export const DAYLIGHT = Object.freeze({
  dawn: { color: '#ffb46b', brightness: 50 }, day: { color: '#dce8ff', brightness: 100 },
  dusk: { color: '#ff9a5a', brightness: 60 }, night: { color: '#ff7a2e', brightness: 15 } });
/** Indoor light: about the warm white of an ordinary bulb. */
export const INDOOR = Object.freeze({ color: '#ffc58a', brightness: 100 });

/* ---------- the settings, on the screen's own row: one or two for each light ticked for this screen ---------- */
export const FOLLOW_PREFIX = 'lightFollow:', NOTICE_PREFIX = 'lightNotice:';
export const LIGHT_BRIGHT_KEY = 'lightsBrightness', LIGHT_GAP_KEY = 'lightsGap';
export const FOLLOWS = Object.freeze([
  { value: '', label: 'Nothing: leave it alone' },
  { value: 'scene', label: 'The background' },
  { value: 'game', label: 'The game' },
  { value: 'game,scene', label: 'The game, or the background when no game has colors' },
  // (2026-12-29, Mike: "the lights in your room even follow the notes to Twinkle Twinkle Little Star")
  { value: 'music', label: 'The music' },
  { value: 'daylight', label: 'Daylight, by the time of day' },
  { value: 'indoor', label: 'Indoor light' },
]);
const followOf = (row, id) => { const v = row[FOLLOW_PREFIX + id]; return FOLLOWS.some((f) => f.value === v) ? v.split(',').filter(Boolean) : []; };

/** The rows for these lights ([{ entity_id, name }]): none for a screen with no lights. */
export function lightFields(lights = [], nameOf = (l) => l.name || l.entity_id) {
  if (!lights.length) return [];
  return [
    ...lights.flatMap((l) => [
      { key: FOLLOW_PREFIX + l.entity_id, label: `${nameOf(l)} follows`, kind: 'choice', level: 'standard', default: '',
        options: FOLLOWS.map((f) => ({ ...f })), note: 'Beta. When it stops following, the light goes back to how it was. The music means what a Nimrod panel plays itself, such as the Background band: the color of the last note, brighter when it is louder. After a bedtime song the light goes off and stays off.' },
      { key: NOTICE_PREFIX + l.entity_id, label: `${nameOf(l)} shows notifications`, kind: 'toggle', level: 'standard', default: false,
        onLabel: 'Yes: a color for a few seconds', offLabel: 'No',
        note: 'Only for a notification this screen shows now, so not one held by Do not disturb, and not in quiet hours unless it is urgent.' },
    ]),
    { key: LIGHT_BRIGHT_KEY, label: 'How bright these lights get', kind: 'choice', level: 'standard', default: 60,
      options: [10, 25, 40, 60, 80, 100].map((v) => ({ value: v, label: `${v}%` })) },
    { key: LIGHT_GAP_KEY, label: 'Lights change color at most', kind: 'choice', level: 'advanced', default: LIGHT_GAP_DEFAULT_MS,
      options: [{ value: 500, label: 'Twice a second' }, { value: 1000, label: 'Once a second' }, { value: 2000, label: 'Every 2 seconds' },
        { value: 5000, label: 'Every 5 seconds' }],
      note: 'A flash limit on this screen can only make it slower.' },
  ];
}

/** The shortest time between two changes of one light: the person's choice, or the screen's flash limit when that is slower. PURE. */
export function lightGapMs(chosen, flashLimit) {
  const mine = LIGHT_GAPS.includes(Number(chosen)) ? Number(chosen) : LIGHT_GAP_DEFAULT_MS;
  return Math.max(mine, minFlashPeriodMs(flashLimit));
}

/**
 * The hub.
 *   send(id, look, { mind })   look: { color, brightness } | { off: true } | { off: true, keep: true } (off, and stays off) | null
 *                    (let go: back as it was). mind: not if a person has changed the light. Answers { ok }, or
 *                    { ok, shown: false, waitMs } for "not now", or { ok, shown: false, why: 'person' }. May throw.
 *   row()            the screen's settings; flashLimit() its flash limit (Infinity: none)
 *   sources          { scene: () => cue | null, daylight: () => cue | null, ... }: read again at every look
 *   now, setTimeout, clearTimeout: seams for the suite.
 * Returns { lights(ids), cue(source, cue), bedtime(state), notice({ urgent }), refresh(), showing(id), destroy() }.
 */
export function createLightCues({ send, row = () => ({}), flashLimit = () => Infinity, sources = {}, now = () => Date.now(),
  setTimeout: setT = (f, ms) => setTimeout(f, ms), clearTimeout: clearT = (t) => clearTimeout(t) } = {}) {
  const cues = new Map();        // source -> a clean cue
  const lit = new Map();         // light id -> { sent, busy, after, mind, hands, end }  (sent: the look it agreed to, as text; '' = let go)
  //   mind: what it was last sent was for music.   hands: a person has it, until music starts again.   end: a bedtime song is over: off, tried until then
  let timer = null, gone = false;
  let music = false, bedOver = false;    // music is speaking; a bedtime song has ended, and the music is not asked until it starts again
  let bedTill = 0;                       // a bedtime song is playing (Infinity), or stopped, and may say until then that it was the end
  const read = (f, d) => { try { return f() ?? d; } catch { return d; } };
  const settings = () => { const r = read(row, {}); return r && typeof r === 'object' ? r : {}; };

  function cueOf(source) {
    const t = now(), c = cues.get(source);
    if (c && c.until > t) return c;
    if (c) cues.delete(source);
    return typeof sources[source] === 'function' ? cleanCue(read(sources[source], null), t) : null;
  }
  const OVER = Object.freeze({ off: true, keep: true });
  /** What light `id` should look like now: a notification first, then what it follows, in order. null: leave it alone. */
  function wanted(id, r, L) {
    let c = r[NOTICE_PREFIX + id] === true ? cueOf('notice') : null;
    L.forMusic = false;
    if (!c && L.end) {
      if (L.end > now() && followOf(r, id).includes('music')) { L.forMusic = true; return OVER; }
      if (L.end <= now()) L.sent = '';          // too late to turn it off, and never a reason to turn it on
      L.end = 0;
    }
    for (const s of c ? [] : followOf(r, id)) {
      if (s === 'music' && (L.hands || bedOver)) continue;
      c = cueOf(s); if (c) { L.forMusic = s === 'music'; break; }
    }
    if (!c) return null;
    const most = pct(r[LIGHT_BRIGHT_KEY], 60) || 60;
    return c.off ? { off: true } : { color: colorAt(c, now()).toLowerCase(), brightness: Math.max(1, Math.round((most * c.brightness) / 100)) };
  }
  const textOf = (look) => (look ? JSON.stringify(look) : '');

  async function push(id, L, look, gap) {
    L.busy = true;
    const mind = look ? L.forMusic : !!L.mind;      // letting go minds a hand if it was music that lit it
    if (look) L.mind = mind;
    let r = null;
    try { r = await (mind ? send(id, look, { mind }) : send(id, look)); } catch { r = null; }
    L.busy = false;
    const ok = !!(r && r.ok), person = ok && r.why === 'person', held = ok && r.shown === false && !person;
    if (person || (ok && !held && look?.keep)) { L.sent = ''; L.end = 0; L.hands = person && !!look && music; }
    else if (ok && !held) L.sent = textOf(look);
    // A refusal says how long to wait; a failure waits LIGHT_RETRY_MS. Never sooner than the gap.
    L.after = now() + Math.max(gap, held ? Number(r.waitMs) || 0 : ok ? 0 : LIGHT_RETRY_MS);
    if (!gone) look_();
  }
  function look_() {
    if (timer != null) { clearT(timer); timer = null; }
    if (gone) return;
    const r = settings(), gap = lightGapMs(r[LIGHT_GAP_KEY], read(flashLimit, Infinity));
    let again = false, soon = gap;
    for (const [id, L] of lit) {
      const look = wanted(id, r, L);
      if (textOf(look) !== L.sent && !L.busy && now() >= L.after) push(id, L, look, gap);
      if (textOf(look) !== L.sent && L.after > now()) soon = Math.min(soon, L.after - now());
      if (look || L.sent || textOf(look) !== L.sent || followOf(r, id).length || r[NOTICE_PREFIX + id] === true) again = true;
    }
    // One slow look at a time, only while some light follows something: a source that is read (the background) has no event.
    if (again) timer = setT(() => { timer = null; look_(); }, soon);
  }

  return {
    /** The lights there are. One already colored from before this page (`on`) is let go unless something still wants it. */
    lights(list = []) {
      const ids = new Set(list.map((l) => l.id));
      for (const id of [...lit.keys()]) if (!ids.has(id)) lit.delete(id);
      for (const l of list) if (!lit.has(l.id)) lit.set(l.id, { sent: l.on ? 'before' : '', busy: false, after: 0, mind: false, forMusic: false, hands: false, end: 0 });
      look_();
    },
    cue(source, cue) {
      if (typeof source !== 'string' || !source) return;
      const c = cleanCue(cue, now());
      if (source === 'music') {
        if (c && !music) { bedOver = false; for (const L of lit.values()) L.hands = false; }
        music = !!c;
        // A bedtime song still going with no sound (muted), or just stopped: hold the last color until it says more.
        if (!c && bedTill > now() && cues.has('music')) { cues.get('music').until = bedTill; look_(); return; }
      }
      if (c) cues.set(source, c); else cues.delete(source);
      look_();
    },
    /** How a bedtime song is going ({ playing, night, done }). Its end turns off the lights that music is lighting, and only those. */
    bedtime(s) {
      const over = s?.done === true && s?.night === true;
      if (over) {
        if (bedTill <= now()) return;           // told again, or a song this screen never heard
        bedTill = 0; bedOver = true; cues.delete('music');
        const r = settings();
        for (const [id, L] of lit) if (followOf(r, id).includes('music') && !L.hands && (L.sent || L.busy)) L.end = now() + BED_END_MS;
      } else if (s?.playing === true) {
        if (bedTill !== Infinity) { bedOver = false; for (const L of lit.values()) { L.hands = false; L.end = 0; } }
        bedTill = Infinity;
      } else if (bedTill === Infinity) {
        bedTill = now() + BED_WAIT_MS;          // the end, if it says so next; else stopped part of the way, like any other music
        if (!music && cues.has('music')) cues.get('music').until = bedTill;
      }
      look_();
    },
    notice({ urgent = false } = {}) { this.cue('notice', { color: urgent ? URGENT_COLOR : NOTICE_COLOR, forMs: NOTICE_MS }); },
    refresh: look_,
    /** What a light was last told and agreed to, for the suite: a look, or null. */
    showing: (id) => { const s = lit.get(id)?.sent; return s && s !== 'before' ? JSON.parse(s) : null; },
    /** The screen going away: every light it colored goes back (best effort; nothing waits for it). */
    destroy() {
      gone = true;
      if (timer != null) { clearT(timer); timer = null; }
      for (const [id, L] of lit) if (L.sent || L.busy) {
        try { Promise.resolve(L.mind ? send(id, L.end ? OVER : null, { mind: true }) : send(id, L.end ? OVER : null)).catch(() => {}); } catch { /* best effort */ }
      }
      lit.clear();
    },
  };
}
