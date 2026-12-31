// modules/band.js - THE BACKGROUND BAND: MUSIC THAT GOES ON IN THE BACKGROUND AND CHANGES WITH WHAT IS GOING ON (row 2.880).
//
// Mike, 2026-12-28: *"what we want here is a connector between whatever verb and fire that node on the instrument, or change that, you know,
// filter, or do this volume"*, *"maybe just have default settings that seem cool. And then people could change whatever they want"*,
// *"it would obviously be something you could start or stop"*, *"it just tells you that something's waiting and not what"*.
//
// *** THE CONNECTOR IS THE SITE'S OWN. ***  Everything about the band that can be moved is an ordinary number setting of this panel, so any
// rule somebody makes in the Automation window (a message, a switch, the clock, a score) can already move it, and will still when that
// window grows. What it starts with is three of the same rules, as data (STARTER_RULES), run by the same engine (automation.js), each
// with its own switch in the settings. Nothing here knows the weather from a score.
//   AND FOR A MOMENT rather than a level: `band/cue` { phrase, sound, level, at } plays a phrase once over the rest; `band/part`
//   { part, level, phrase, sound } changes one until the band stops. Anything on the screen may send them.
//
// WHO WINS, for how loud a part is: a press on this panel (or `band/part`) until the band stops; then a rule; then the setting.
// AGAINST: a press that a rule undoes a minute later would feel broken, and a press that turned the rule off for good would be a
// surprise next week.
//
// IT IS OFF UNTIL SOMEBODY STARTS IT, every time the screen loads, and it ends by itself (STOP_AFTER_MIN, an hour: longer than most
// things somebody sits down to, and whoever is there may not be able to stop it; "Never" is a choice). It takes turns with videos, the
// Music panel, and calls through the speaker arbiter, as a game's music does. It is not an alarm, and says so in the catalog.
//
// The playing is ../band.js, the phrases are ../phrases.js.

import { registerModule } from '../module.js';
import { createBand, TEMPO } from '../band.js';
import { PHRASES, PLACES, phraseBy } from '../phrases.js';
import { createMusicOut, MUSIC_PORTS } from '../music_out.js';
import { createPorts } from '../ports.js';
import { createAutomation } from '../automation.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { followPanelSpeaker } from '../speakers.js';
import { TODO_DUE_TOPIC, TODO_DUE_ASK } from '../todo_due.js';
import { esc } from '../esc.js';
import { newWords } from '../browser_translate.js';

export const TYPE = 'band';
export const TITLE = 'Background band';
export const STOP_AFTER_MIN = 60;
export const TOPICS = Object.freeze({ play: 'band/play', stop: 'band/stop', toggle: 'band/toggle', cue: 'band/cue', part: 'band/part', volume: 'band/volume',
  ask: 'band/ask', state: 'band/state' });
const PLACE_WORDS = { chords: 'Chords', bass: 'Bass', keys: 'Piano part', bells: 'Bells', beat: 'Beat', call: 'Something waiting' };
// How loud each starts. Chords and bass: a quiet floor. The rest at 0 come in when a rule or a person brings them.
const START = { chords: 60, bass: 45, keys: 0, bells: 0, beat: 0, call: 0 };
// What an instrument is called here. The rest of the names a person may choose come from the Synth bench when it can be asked.
const SOUND_WORDS = [['', 'The usual one'], ['pad', 'Soft chords'], ['bell', 'Bell'], ['spoon', 'Music box'], ['square', 'Video game'], ['saw', 'Bright synth'], ['bass', 'Bass'], ['tub', 'Washtub bass']];
const levelKey = (p) => `${p}Level`, phraseKey = (p) => `${p}Phrase`, soundKey = (p) => `${p}Sound`;

/** What it answers to before anybody changes anything: automation.js's own rules, about this panel's own settings. */
export const STARTER_RULES = Object.freeze([
  // The piano part by day, the bells by night, and a little quicker in the middle of the day.
  { id: 'day-keys', follow: 'followDay', source: { kind: 'clock', points: [[0, 0], [6, 0], [9, 1], [18, 1], [21, 0]] }, target: 'keysLevel', map: { outMin: 0, outMax: 60 } },
  { id: 'day-bells', follow: 'followDay', source: { kind: 'clock', points: [[0, 1], [5, 1], [8, 0], [18, 0], [21, 1]] }, target: 'bellsLevel', map: { outMin: 0, outMax: 55 } },
  { id: 'day-tempo', follow: 'followDay', source: { kind: 'clock', points: [[0, 0], [6, 0], [11, 1], [16, 1], [22, 0]] }, target: 'tempo', map: { outMin: 60, outMax: 88 } },
  // The weather's own number (WMO): 0 to 3 clear to cloudy, 45 fog, 51 and up rain or snow. The worse it is, the softer the music.
  // Down to 10: at 35 the difference was measured at 2 dB in the high notes, which nobody would notice.
  { id: 'weather-open', follow: 'followWeather', source: { kind: 'bus', topic: 'weather/now', path: 'code', range: [3, 61] }, target: 'open', map: { outMin: 10, outMax: 100, invert: true } },
  // Anything due at all brings the part in. It does not get louder for more: it says something is waiting, not how worried to be.
  // 35, not 55: at 55 its bright sound stood 11 dB over the rest up high, which is an interruption.
  { id: 'due-call', follow: 'followDue', source: { kind: 'bus', topic: TODO_DUE_TOPIC, range: [0, 1] }, target: 'callLevel', map: { outMin: 0, outMax: 35 } },
].map((r) => Object.freeze(r)));
const FOLLOWS = { followDay: 'the time of day', followWeather: 'the weather', followDue: 'something due' };

export const SETTINGS = [
  { key: 'volume', label: 'How loud', kind: 'number', min: 0, max: 100, step: 10, default: 50, unit: '%', level: 'essential' },
  { key: 'followDay', label: 'Follow the time of day', kind: 'toggle', default: true, level: 'essential', note: 'A piano part by day, bells at night, and a little slower at both ends.' },
  { key: 'followWeather', label: 'Follow the weather', kind: 'toggle', default: true, level: 'essential', note: 'Rain and snow make it softer. It needs a Weather panel on this dashboard.' },
  { key: 'followDue', label: 'Tell me when something is due', kind: 'toggle', default: true, level: 'essential',
    note: 'One more part joins in. It says that something is waiting, not what. It needs a To-do list on this dashboard, and it is not an alarm.' },
  { key: 'stopAfter', label: 'Stop by itself after', kind: 'choice', default: STOP_AFTER_MIN, level: 'standard',
    options: [[15, '15 minutes'], [30, 'Half an hour'], [60, 'An hour'], [180, 'Three hours'], [0, 'Never']].map(([value, label]) => ({ value, label })) },
  { key: 'tempo', label: 'How fast', kind: 'number', min: TEMPO.min, max: TEMPO.max, step: 4, default: TEMPO.usual, unit: ' beats a minute', level: 'standard' },
  { key: 'open', label: 'How bright', kind: 'number', min: 0, max: 100, step: 10, default: 90, unit: '%', level: 'standard', note: 'Low is muffled, as if from another room.' },
  { key: 'home', label: 'Its key', kind: 'choice', default: 0, level: 'advanced', options: ['C', 'C sharp', 'D', 'E flat', 'E', 'F', 'F sharp', 'G', 'A flat', 'A', 'B flat', 'B'].map((label, value) => ({ value, label })) },
  ...PLACES.map((p) => ({ key: levelKey(p), label: `${PLACE_WORDS[p]}: how loud`, kind: 'number', min: 0, max: 100, step: 10, default: START[p], unit: '%', level: 'standard' })),
  ...PLACES.map((p) => ({ key: phraseKey(p), label: `${PLACE_WORDS[p]}: what it plays`, kind: 'choice', default: PHRASES[p][0].id, level: 'advanced',
    options: PHRASES[p].map((x) => ({ value: x.id, label: x.name })) })),
  ...PLACES.filter((p) => p !== 'beat').map((p) => ({ key: soundKey(p), label: `${PLACE_WORDS[p]}: played on`, kind: 'choice', default: '', level: 'advanced',
    options: SOUND_WORDS.map(([value, label]) => ({ value, label })) })),
];

/** The settings in force, from whatever was saved. PURE. */
export function configFrom(row = {}) {
  return Object.fromEntries(SETTINGS.map((f) => {
    const v = row?.[f.key];
    if (f.kind === 'number') { const n = Number(v); return [f.key, v == null || v === '' || !Number.isFinite(n) ? f.default : Math.max(f.min, Math.min(f.max, n))]; }
    if (f.kind === 'toggle') return [f.key, typeof v === 'boolean' ? v : f.default];
    return [f.key, f.options.some((o) => o.value === v) ? v : f.default];
  }));
}
/** The rules a config runs, in automation.js's shape. PURE. */
export const rulesFor = (cfg) => STARTER_RULES.filter((r) => cfg[r.follow]).map((r) => ({ id: r.id, source: r.source, target: { instance: TYPE, key: r.target }, map: r.map }));

const STYLE_ID = 'band-style';
const CSS = `
.bn{height:100%;overflow:auto;display:flex;flex-direction:column;gap:.6rem;padding:.6rem;color:var(--text);font-family:var(--font)}
.bn *{box-sizing:border-box}
.bn-row{display:flex;flex-wrap:wrap;gap:.5rem}
.bn-parts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,11rem),1fr));gap:.5rem}
.bn-part.n-btn{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;height:auto;min-height:3.6rem;padding-block:.5rem;gap:.15rem;text-align:left}
.bn-part small{font-size:.85em;opacity:.85}
.bn-part[aria-pressed="true"]{outline:3px solid currentColor;outline-offset:-3px;font-weight:700}
.bn-say{margin:0;font-size:clamp(15px,2.2vmin,22px)}
`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', routesSound: true, settings: SETTINGS, ports: MUSIC_PORTS,
    description: 'Quiet music that goes on in the background and changes with the time of day, the weather, and whether something is due. '
      + 'Its parts come and go, and any rule or button can work them.' },
  (ctx) => {
    const { mount, bus } = ctx;
    const now = ctx.now || (() => Date.now());
    const setTimer = ctx.setTimer || ((fn, ms) => setTimeout(fn, ms)), clearTimer = ctx.clearTimer || ((id) => clearTimeout(id));
    let state = ctx.state;                 // what somebody set, and what their own rules make of it
    let own = null, auto = null, band = null, ports = null, follow = null, walk = null, root = null, dead = false;
    let cfg = configFrom({}), ruled = '', stopTimer = null, note = '';
    const byHand = new Map();              // part -> { level?, phrase?, sound? }, until the band stops
    const offs = [];

    function apply() {
      const row = own.get?.() || {};
      cfg = configFrom(row);
      const rules = rulesFor(cfg), sign = rules.map((r) => r.id).join();
      if (sign !== ruled) { ruled = sign; auto.load(rules); ask(); cfg = configFrom(own.get?.() || {}); }
      band.volume(cfg.volume / 100); band.tempo(cfg.tempo); band.open(cfg.open / 100); band.key(cfg.home);
      for (const p of PLACES) {
        const mine = byHand.get(p) || {};
        band.part(p, { phrase: mine.phrase ?? cfg[phraseKey(p)], sound: mine.sound ?? (cfg[soundKey(p)] || null), level: mine.level ?? cfg[levelKey(p)] / 100 });
      }
      paint();
    }
    // A message is only heard when it is sent, so those who know are asked to say it again.
    function ask() { for (const t of ['weather/ask', TODO_DUE_ASK]) { try { bus.publish(t, { source: TYPE }); } catch { /* nobody to ask */ } } }
    function tell() { try { bus.publish(TOPICS.state, { playing: band.state().playing, waiting: band.state().waiting, volume: cfg.volume / 100 }); } catch { /* nobody listening */ } }

    function play() {
      note = '';
      ask();
      if (!band.play()) { note = 'There is no sound to be had here.'; paint(); return; }
      armStop();
    }
    function stop(words = '') { clearTimer(stopTimer); stopTimer = null; byHand.clear(); note = words; band.stop(); apply(); }
    function armStop() {
      clearTimer(stopTimer); stopTimer = null;
      if (cfg.stopAfter) stopTimer = setTimer(() => stop('It stopped by itself. Press Play for more.'), cfg.stopAfter * 60000);
    }
    const on = () => { const s = band.state(); return s.playing || s.waiting; };
    function change(p, patch) { if (!PLACES.includes(p)) return; byHand.set(p, { ...byHand.get(p), ...patch }); apply(); }
    /** In or out, by a press: out is silence, in is what its setting says, or a middling level where that is silence too. */
    function press(p) {
      const level = band.state().parts[p].level;
      change(p, { level: level > 0 ? 0 : (configFrom(ctx.state.get?.() || {})[levelKey(p)] || 60) / 100 });
    }
    function cue(m = {}) {
      const phrase = m?.phrase ?? cfg.callPhrase;
      if (!band.cue({ phrase, sound: m?.sound ?? (cfg.callSound || null), level: m?.level ?? 0.8, at: ['now', 'beat', 'bar'].includes(m?.at) ? m.at : 'beat' })) return;
      note = `Once: ${phraseBy(phrase)?.name || 'a phrase'}.`; paint();
    }

    const why = (p) => (byHand.get(p)?.level !== undefined ? 'set by you' : FOLLOWS[STARTER_RULES.find((r) => r.target === levelKey(p) && cfg[r.follow])?.follow] || '');
    function draw() {
      root.innerHTML = `<div class="bn-row" data-walk-section><button type="button" class="n-btn is-tool" data-bn="toggle" data-walk-key="toggle"></button>
        <button type="button" class="n-btn is-tool" data-bn="cue" data-walk-key="cue">Play a phrase once</button></div>
        <p class="bn-say" data-bn-say aria-live="polite"></p>
        <div class="bn-parts" data-walk-section aria-label="The parts">${PLACES.map((p) => `<button type="button" class="n-btn is-tool bn-part" data-bn="part:${p}" data-walk-key="${p}"><span>${esc(PLACE_WORDS[p])}</span><small></small></button>`).join('')}</div>`;
    }
    // Words are changed in place, so a part coming in does not take a switch's light away.
    function put(el, words) { if (el && newWords(el, words)) el.textContent = words; }
    function paint() {
      if (!root || dead) return;
      const s = band.state();
      put(root.querySelector('[data-bn="toggle"]'), on() ? 'Stop' : 'Play');
      root.querySelector('[data-bn="cue"]').disabled = !s.playing;
      put(root.querySelector('[data-bn-say]'), note || (s.waiting ? 'Waiting for the speaker. It starts when the other sound stops.' : s.playing ? 'Playing. Press a part to bring it in or take it out.' : 'Press Play.'));
      for (const p of PLACES) {
        const el = root.querySelector(`[data-bn="part:${p}"]`), part = s.parts[p], w = why(p);
        el.setAttribute('aria-pressed', String(part.level > 0));
        put(el.querySelector('small'), `${part.level > 0 ? 'In' : 'Out'}${w ? `: ${w}` : ''}`);
      }
    }

    return {
      async init() {
        const doc = mount.ownerDocument;
        if (!doc.getElementById(STYLE_ID)) { const st = doc.createElement('style'); st.id = STYLE_ID; st.textContent = CSS; (doc.head || doc.documentElement).append(st); }
        try { await state?.load?.(); } catch { /* nothing kept here */ }
        if (dead) return;
        band = createBand({ audio: ctx.audio || null, audioId: `${TYPE}:${ctx.instanceId || 'band'}`,
          ...(ctx.instrumentFor ? { instrumentFor: ctx.instrumentFor } : {}), ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {}), ...(ctx.every ? { every: ctx.every } : {}) });
        auto = createAutomation({ bus, now, setTimer, clearTimer });
        // Only the screen's row is underneath: this handle's end must not end the panel's own.
        own = auto.wrapState(TYPE, { get: () => state?.get?.() || {}, subscribe: (fn) => state?.subscribe?.(fn), set: () => {} }, { fields: SETTINGS });
        root = doc.createElement('div'); root.className = 'bn'; mount.append(root); draw();
        walk = createControlWalk(root, { selector: 'button', sections: '[data-walk-section]', keep: true });
        const onClick = (e) => {
          const act = e.target?.closest?.('[data-bn]')?.dataset.bn;
          if (act === 'toggle') { if (on()) stop(); else play(); } else if (act === 'cue') cue(); else if (act) press(act.slice(5));
        };
        root.addEventListener('click', onClick);
        offs.push(() => root.removeEventListener('click', onClick), own.subscribe(apply), followPanelSpeaker(state, () => [band]), bindWalk(bus, TYPE, walk),
          band.on('state', () => { paint(); tell(); }));
        // What it is playing, for wires and for lights (music_out.js).
        if (ctx.rootBus) ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: MUSIC_PORTS } });
        follow = createMusicOut({ music: band, emit: (...a) => ports?.emit(...a), bus, open: () => cfg.open / 100, ...(ctx.everyLook ? { every: ctx.everyLook } : {}) });
        const hear = (topic, fn) => offs.push(bus.subscribe(topic, fn));
        hear(TOPICS.play, () => { if (!on()) play(); }); hear(TOPICS.stop, () => { if (on()) stop(); }); hear(TOPICS.toggle, () => { if (on()) stop(); else play(); });
        hear(TOPICS.cue, cue); hear(TOPICS.ask, tell);
        hear(TOPICS.part, (m) => { if (!m?.part) return; const { level, phrase, sound } = m; change(m.part, { ...(Number.isFinite(level) ? { level } : {}), ...(phraseBy(phrase) ? { phrase } : {}), ...(sound !== undefined ? { sound } : {}) }); });
        hear(TOPICS.volume, (m) => { const v = Number(m?.value); if (Number.isFinite(v)) { state?.set?.({ volume: Math.round(Math.max(0, Math.min(1, v)) * 100) }); tell(); } });
        apply(); tell();
      },
      onHide() { try { state?.flush?.(); } catch { /* fine */ } },
      destroy() {
        dead = true;
        clearTimer(stopTimer); follow?.destroy(); ports?.dispose();
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        walk?.destroy(); try { own?.destroy(); } catch { /* gone */ } auto?.destroy(); band?.destroy();
        mount.innerHTML = '';
      },
      __band: () => band,
      __probe: () => ({ ...(band?.state() || {}), byHand: [...byHand.keys()], rules: auto?.list?.().map((r) => r.id) || [], say: root?.querySelector('[data-bn-say]')?.textContent || '' }),
    };
  },
);
