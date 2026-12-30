// modules/stems.js - SONG PARTS: A SONG TAKEN APART, TO MIX WHILE IT PLAYS (row 2.876, 2026-12-29).
//
// Mike, 2026-12-28: *"be able to like mess with the stems in real time and do like filters and let people mess around mixing things"*, and *"this
// character is walking by, so all of a sudden the trumpet comes in"*.
//
// Pick a song. Each part of it has a strip: in or out, how loud, and one filter knob from muffled to thin. Five more parts wait beside them, a
// trumpet, a flute, and so on, written out of whichever song is on.
//
// ANYTHING CAN MOVE A PART. Each level and each filter is an ordinary setting of this panel, so a rule in the Automation window can hold it. Each part
// is a wire's end (ports below). And a message from any game: stems/part { part, level, tone }, level 0 to 1.
//   WHO WINS: a message or a wire until the music stops or somebody presses that part here; then the setting. As the Background band has it.
//
// *** NOTHING HERE NEEDS THE SCREEN. ***  Every strip is a named group; every slider is a real one, with its value in words; every press is said.
//
// THE PLAYING IS ../stems.js. It is off until somebody starts it, and stops by itself after an hour, for the Background band's reasons.

import { registerModule } from '../module.js';
import { createStems, SONG_PARTS, EXTRAS } from '../stems.js';
import { TRACKS } from '../rhythm_tracks.js';
import { SHARED_KEY, savedSounds, savedKits } from '../sound_names.js';
import { createSongPads, missingWords } from '../song_pads.js';
import { INSTRUMENTS, readyName } from '../instruments.js';
import { READY_KITS } from '../drum_kits.js';
import { createMidiSend, channelsFor } from '../midi_out.js';
import { createMusicOut, MUSIC_PORTS } from '../music_out.js';
import { createPorts } from '../ports.js';
import { createPanelButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { followPanelSpeaker } from '../speakers.js';
import { openChoiceDialog } from '../choice_picker.js';
import { esc } from '../esc.js';

export const TYPE = 'stems';
export const TITLE = 'Song parts';
export const STOP_AFTER_MIN = 60;
export const TOPICS = Object.freeze({ play: 'stems/play', stop: 'stems/stop', toggle: 'stems/toggle', part: 'stems/part', song: 'stems/song', ask: 'stems/ask', state: 'stems/state' });
const STEP = 10;
export const PARTS = Object.freeze([...SONG_PARTS.map((id) => ({ id, name: { tune: 'Tune', chords: 'Chords', bass: 'Bass', drums: 'Drums' }[id], start: 100 })), ...EXTRAS.map((e) => ({ id: e.id, name: e.name, start: 0, extra: true }))]);
const levelKey = (p) => `${p}Level`; const toneKey = (p) => `${p}Tone`;
export const STEM_PORTS = [
  ...PARTS.map((p) => ({ id: p.id, direction: 'in', class: 'continuous', type: 'number', range: [0, 1], label: `${p.name}: how loud` })),
  ...PARTS.filter((p) => p.extra).map((p) => ({ id: `${p.id}_in`, direction: 'in', class: 'event', type: 'signal', label: `${p.name}: in or out` })),
  ...MUSIC_PORTS,
];
export const SETTINGS = [
  { key: 'song', label: 'The song', kind: 'choice', default: TRACKS[0].id, level: 'essential', options: TRACKS.map((t) => ({ value: t.id, label: t.title })) },
  { key: 'pace', label: 'How fast', kind: 'number', min: 50, max: 150, step: STEP, default: 100, unit: '%', level: 'standard', note: '100 is as it was written.' },
  { key: 'open', label: 'How bright, all of it', kind: 'number', min: 0, max: 100, step: STEP, default: 100, unit: '%', level: 'standard', note: 'Low is muffled, as if from another room.' },
  ...PARTS.map((p) => ({ key: levelKey(p.id), label: `${p.name}: how loud`, kind: 'number', min: 0, max: 100, step: STEP, default: p.start, unit: '%', level: 'standard' })),
  ...PARTS.map((p) => ({ key: toneKey(p.id), label: `${p.name}: muffled to thin`, kind: 'number', min: -100, max: 100, step: STEP, default: 0, level: 'advanced', note: 'Below 0 is muffled. Above 0, the low notes go.' })),
  { key: 'stopAfter', label: 'Stop by itself after', kind: 'choice', default: STOP_AFTER_MIN, level: 'standard',
    options: [[15, '15 minutes'], [30, 'Half an hour'], [60, 'An hour'], [180, 'Three hours'], [0, 'Never']].map(([value, label]) => ({ value, label })) },
  PANEL_BUTTONS_FIELD,
];
/** The settings in force, from whatever was saved. PURE. */
export function configFrom(row = {}) {
  return Object.fromEntries(SETTINGS.map((f) => {
    const v = row?.[f.key];
    if (f.kind === 'number') { const n = Number(v); return [f.key, v == null || v === '' || !Number.isFinite(n) ? f.default : Math.max(f.min, Math.min(f.max, n))]; }
    return [f.key, f.options.some((o) => o.value === v) ? v : f.default];
  }));
}
/** -40 as words. PURE. */
export const sayTone = (t) => (t === 0 ? 'Everything' : t < 0 ? `Muffled ${-t}%` : `Thin ${t}%`);

const STYLE_ID = 'stems-style';
const CSS = `
.st{box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:.5rem;display:flex;flex-direction:column;gap:.6rem;color:var(--text);font-family:var(--font);outline:none}
.st *{box-sizing:border-box}
.st p,.st h4{margin:0}
.st h4{font-size:1rem;color:var(--text-strong, var(--text))}
.st:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.st .is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.st-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.st-say{min-height:1.4em}
.st-strips{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,14rem),1fr));gap:.6rem}
.st-strip{display:flex;flex-direction:column;gap:.4rem;padding:.5rem;min-width:0;border:2px solid var(--see-line,var(--border, currentColor));border-radius:.6rem}
.st-knob{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:.3rem;align-items:center}
.st-knob>span{grid-column:1/-1;font-size:.9rem}
.st-knob input{width:100%;min-height:44px;margin:0;accent-color:var(--text-strong, currentColor)}
.st .n-btn[aria-pressed="true"]{background:var(--text-strong, currentColor);color:var(--surface);text-shadow:none}
.st summary{min-height:44px;padding:.6rem 0;font-weight:700;cursor:pointer}
`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', routesSound: true, settings: SETTINGS, ports: STEM_PORTS,
    description: 'a song taken apart, to mix while it plays: bring the drums, the bass, or a trumpet in and out, louder or quieter, muffled or thin. A game, a rule, or a wire can do it too.' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const setTimer = ctx.setTimer || ((fn, ms) => setTimeout(fn, ms)); const clearTimer = ctx.clearTimer || ((id) => clearTimeout(id));
    let shared = null; let root = null; let music = null; let walk = null; let ports = null; let send = null; let follow = null; const turned = {}; let dead = false; let stopTimer = null; let cfg = configFrom({}); let told = '';
    const guests = new Map();              // part -> { level?, tone? }: what a message or a wire holds it at, until the music stops
    const offs = [];
    const here = () => { try { return state?.get?.() || {}; } catch { return {}; } };
    const row = () => { try { return shared?.get?.() || {}; } catch { return {}; } };
    // What it is played on, looked up again when a kit or a sound is made or changed in another panel, with the recordings on a kit's pads read before they are needed (song_pads.js, as Songs has it).
    const pads = createSongPads({ row, sounds: ctx.padSounds || null }); let padsFor = '';
    function readPads(changed = false) { const sounds = here().sounds || {}; const now = JSON.stringify(sounds); if (!changed && now === padsFor) return; padsFor = now; pads.ready(sounds); }
    /** A recording is on the device it was made on. On another, that is said when its kit is picked. */
    const lacks = (name, still) => pads.ready(name).then((n) => { if (n && !dead && still()) tell(missingWords(n)); });
    const set = (patch) => { try { state?.set?.(patch); } catch (err) { console.error('song parts: setting', err); } apply(); };
    const $ = (q) => root.querySelector(q);
    const tell = (t) => { if (root) $('[data-say]').textContent = t; };
    const btn = (act, label, extra = '') => `<button type="button" class="n-btn is-tool" data-act="${act}" data-walk-key="${act}"${extra}>${label}</button>`;
    const on = () => { const s = music.state(); return s.playing || s.waiting; };
    const levelOf = (p) => Math.round((guests.get(p)?.level ?? cfg[levelKey(p)] / 100) * 100); const toneOf = (p) => Math.round((guests.get(p)?.tone ?? cfg[toneKey(p)] / 100) * 100);

    // What a mixer or a program at the other end of a MIDI cable is told, when it is not what it was told last.
    function turn() { if (!send?.on()) { for (const k of Object.keys(turned)) delete turned[k]; return; } for (const p of PARTS) for (const [what, v] of [['level', levelOf(p.id) / 100], ['tone', (toneOf(p.id) + 100) / 200]]) { const k = `${p.id}/${what}`; if (turned[k] !== v) { turned[k] = v; send.turn(p.id, what, v); } } }
    function apply(ms) {
      if (dead || !music) return;
      cfg = configFrom(here()); own.set(here()); readPads();
      music.song(cfg.song); music.pace(cfg.pace / 100); music.open(cfg.open / 100);
      const sounds = here().sounds || {};
      for (const p of PARTS) music.part(p.id, { level: levelOf(p.id) / 100, tone: toneOf(p.id) / 100, sound: typeof sounds[p.id] === 'string' ? sounds[p.id] || null : null, ...(ms ? { ms } : {}) });
      paint();
    }
    function play() {
      if (!music.play()) { tell('There is no sound to be had here.'); return; }
      clearTimer(stopTimer); if (cfg.stopAfter) stopTimer = setTimer(() => { stop(); tell('It stopped by itself. Press Play for more.'); }, cfg.stopAfter * 60000);
      tell(music.state().waiting ? 'Waiting for the speaker. It starts when the other sound stops.' : `${TRACKS.find((t) => t.id === cfg.song).title}.`); paint();
    }
    function stop() { clearTimer(stopTimer); guests.clear(); music.stop(); apply(); }
    /** From a message or a wire: in effect until the music stops, or somebody presses that part. */
    function guest(m, ms) {
      const p = PARTS.find((x) => x.id === m?.part); if (!p) return;
      const now = { ...guests.get(p.id) };
      for (const [k, lo] of [['level', 0], ['tone', -1]]) if (m[k] != null && Number.isFinite(Number(m[k]))) now[k] = Math.max(lo, Math.min(1, Number(m[k])));
      guests.set(p.id, now); music.part(p.id, { ...now, ...(ms ? { ms } : {}) }); paint();
    }
    /** From a person here: a setting, and whatever else was holding it lets go. */
    function mine(p, patch) { const g = { ...guests.get(p.id) }; if (levelKey(p.id) in patch) delete g.level; if (toneKey(p.id) in patch) delete g.tone; guests.set(p.id, g); set(patch); }

    const ownButtons = () => [{ key: 'toggle', label: music && on() ? 'Stop' : 'Play', title: music && on() ? 'stop the song' : 'play the song' }, { key: 'next_song', label: 'Next song', title: 'another song, with the same parts in' }];
    const own = createPanelButtons(ctx, { items: ownButtons, press: (k) => press(k), redraw: () => draw() });
    const knob = (p, what, label, min, a, b) => `<div class="st-knob"><span aria-hidden="true">${label}</span>${btn(`${what}down:${p.id}`, a[0], ` aria-label="${esc(p.name)}: ${a[1]}"`)}`
      + `<input type="range" min="${min}" max="100" step="${STEP}" data-knob="${what}:${p.id}" aria-label="${esc(p.name)}: ${label.toLowerCase()}">${btn(`${what}up:${p.id}`, b[0], ` aria-label="${esc(p.name)}: ${b[1]}"`)}</div>`;
    const strip = (p) => `<div class="st-strip" data-walk-section role="group" aria-label="${esc(p.name)}">${btn(`part:${p.id}`, `<b>${esc(p.name)}</b> <span data-word></span>`)}`
      + `${knob(p, 'level', 'How loud', 0, ['−', 'quieter'], ['+', 'louder'])}${knob(p, 'tone', 'Muffled to thin', -100, ['−', 'more muffled'], ['+', 'thinner'])}</div>`;
    // The site's own list (choice_picker.js), which one switch can walk. One at a time.
    let choosing = null;
    function chooseFrom(title, value, options, onPick) { choosing?.close(); choosing = openChoiceDialog({ title, value, options: options.map(([v, label]) => ({ value: v, label })), onCancel: () => { choosing = null; }, onPick: (v) => { choosing = null; if (!dead) onPick(v); } }); return true; }
    function soundsFor(id) {
      const kits = [...Object.entries(READY_KITS).filter(([k]) => k !== 'empty').map(([k, v]) => [`kit:${k}`, v.name]), ...savedKits(row()).map((k) => [`kit:${k.id}`, k.name])];
      const tones = [...INSTRUMENTS.map((k) => [`ready:${k}`, readyName(k)]), ...savedSounds(row()).map((s) => [`mine:${s.id}`, s.name])];
      return [['', 'The usual one'], ...(id === 'drums' ? kits : tones)];
    }
    const soundWord = (id) => soundsFor(id).find(([v]) => v === ((here().sounds || {})[id] || ''))?.[1] || 'The usual one';
    const soundLine = (p) => `${p.name}: ${soundWord(p.id)}`;
    function soundsHtml() {
      return PARTS.map((p) => btn(`sound:${p.id}`, esc(soundLine(p)), ' aria-haspopup="dialog"')).join('');
    }
    // In place: that row changes with every knob turned in Synth, and somebody may be dragging a slider here.
    function nameSounds() { for (const p of PARTS) { const el = $(`[data-act="sound:${p.id}"]`); const t = soundLine(p); if (el && el.textContent !== t) el.textContent = t; } }
    function draw() {
      if (dead || !root) return;
      const page = $('[data-page]'); const doc = root.ownerDocument; const had = page.contains(doc.activeElement) ? doc.activeElement.dataset.walkKey : null; const open = !!page.querySelector('details')?.open;
      page.innerHTML = `${own.here() ? `<div class="st-row" data-walk-section aria-label="Play">${ownButtons().map((b) => btn(b.key, esc(b.label))).join('')}</div>` : ''}`
        + `<div class="st-row" data-walk-section role="group" aria-label="Songs">${TRACKS.map((t) => btn(`song:${t.id}`, `${esc(t.title)}`, ` title="${esc(t.feel)}"`)).join('')}</div>`
        + `<h4>The song</h4><div class="st-strips">${PARTS.filter((p) => !p.extra).map(strip).join('')}</div><h4>More to bring in</h4><div class="st-strips">${PARTS.filter((p) => p.extra).map(strip).join('')}</div>`
        + `<details data-walk-section${open ? ' open' : ''}><summary>What each part is played on</summary><div class="st-row">${soundsHtml()}</div></details>`
        + `<div class="st-row" data-walk-section aria-label="MIDI">${send.html(btn)}</div>`;
      if (had) (page.querySelector(`[data-walk-key="${doc.defaultView.CSS.escape(had)}"]`) || root).focus({ preventScroll: true });
      paint();
    }
    // In place, so a slider somebody is dragging and a switch's light are left alone.
    function paint() {
      if (dead || !root) return;
      const put = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
      put($('[data-act="toggle"]'), on() ? 'Stop' : 'Play');
      for (const t of TRACKS) $(`[data-act="song:${t.id}"]`)?.setAttribute('aria-pressed', String(t.id === cfg.song));
      for (const p of PARTS) {
        const el = $(`[data-act="part:${p.id}"]`); if (!el) continue; const level = levelOf(p.id); const tone = toneOf(p.id);
        el.setAttribute('aria-pressed', String(level > 0)); put(el.querySelector('[data-word]'), level > 0 ? `in, ${level}%` : 'out');
        for (const [what, v, words] of [['level', level, `${level}%`], ['tone', tone, sayTone(tone)]]) { const k = $(`[data-knob="${what}:${p.id}"]`); if (Number(k.value) !== v) k.value = v; k.setAttribute('aria-valuetext', words); }
      }
      own.changed(); turn();
      const s = music.state(); const now = JSON.stringify({ playing: s.playing, song: s.song, parts: Object.fromEntries(PARTS.map((p) => [p.id, levelOf(p.id) / 100])) });
      if (now !== told) { told = now; try { bus.publish(TOPICS.state, JSON.parse(now)); } catch { /* nobody listening */ } }
    }

    function press(act) {
      if (dead) return false;
      const [verb, arg] = act.split(/:(.*)/); const p = PARTS.find((x) => x.id === arg);
      if (act === 'toggle') { if (on()) { stop(); tell('Stopped.'); } else play(); return true; }
      if (verb === 'midiout') { for (const k of Object.keys(turned)) delete turned[k]; send.press(arg || null); return true; }
      if (act === 'next_song') return press(`song:${TRACKS[(TRACKS.findIndex((t) => t.id === cfg.song) + 1) % TRACKS.length].id}`);
      if (verb === 'song') { const t = TRACKS.find((x) => x.id === arg); if (!t) return false; set({ song: t.id }); tell(`${t.title}. ${t.feel}.`); return true; }
      if (!p) return false;
      if (verb === 'sound') return chooseFrom(`${p.name}: played on`, (here().sounds || {})[p.id] || '', soundsFor(p.id), (v) => { set({ sounds: { ...(here().sounds || {}), [p.id]: v } }); draw(); tell(`${p.name}: ${soundWord(p.id)}.`); lacks(v, () => (here().sounds || {})[p.id] === v); });
      if (verb === 'part') { const out = levelOf(p.id) > 0; mine(p, { [levelKey(p.id)]: out ? 0 : cfg[levelKey(p.id)] || p.start || 80 }); tell(`${p.name}: ${out ? 'out' : 'in'}.${on() ? '' : ' Press Play to hear it.'}`); return true; }
      const [, what, way] = /^(level|tone)(up|down)$/.exec(verb) || []; if (!what) return false;
      const was = what === 'level' ? levelOf(p.id) : toneOf(p.id); const to = Math.max(what === 'level' ? 0 : -100, Math.min(100, was + (way === 'up' ? STEP : -STEP)));
      if (to === was) { tell('That is as far as it goes.'); return false; }
      mine(p, { [(what === 'level' ? levelKey : toneKey)(p.id)]: to }); tell(`${p.name}: ${what === 'level' ? `${to}%` : sayTone(to)}.`);
      return true;
    }

    return {
      ...own.impl,
      async init() {
        try { shared = typeof ctx.makeState === 'function' ? ctx.makeState(SHARED_KEY, { pollMs: 15000 }) : null; } catch { shared = null; }
        try { await state?.load?.(); } catch { /* nothing kept here */ }
        try { await shared?.load?.(); } catch { /* offline, or nothing kept yet */ }
        if (dead) return;
        const doc = mount.ownerDocument;
        if (!doc.getElementById(STYLE_ID)) { const el = doc.createElement('style'); el.id = STYLE_ID; el.textContent = CSS; doc.head.append(el); }
        cfg = configFrom(here());
        music = createStems({ song: cfg.song, audio: ctx.audio || null, audioId: `${TYPE}:${ctx.instanceId || 'stems'}`, instrumentFor: ctx.instrumentFor || pads.instrumentFor,
          ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {}), ...(ctx.every ? { every: ctx.every } : {}) });
        mount.innerHTML = `<div class="st" tabindex="0" role="group" aria-label="${TITLE}"><p class="st-say" data-say role="status" aria-live="polite"></p><div data-page style="display:contents"></div></div>`;
        root = mount.firstElementChild;
        send = createMidiSend({ state, tell, draw, channels: channelsFor(PARTS.filter((p) => p.id !== 'drums').map((p) => p.id)), ...(ctx.midi ? { midi: ctx.midi } : {}) });
        walk = createControlWalk(root, { selector: 'button, summary', sections: '[data-walk-section]', keep: true });
        const listen = (what, fn) => { root.addEventListener(what, fn); offs.push(() => root.removeEventListener(what, fn)); };
        listen('click', (e) => { const b = e.target.closest?.('[data-act]'); if (b) press(b.dataset.act); });
        const slide = (e, keep) => {
          const [what, id] = (e.target.dataset?.knob || '').split(':'); const p = PARTS.find((x) => x.id === id); if (!p) return false; const v = Number(e.target.value);
          if (keep) mine(p, { [(what === 'level' ? levelKey : toneKey)(id)]: v }); else { music.part(id, { [what]: v / 100, ms: 60 }); e.target.setAttribute('aria-valuetext', what === 'level' ? `${v}%` : sayTone(v)); }
          return true;
        };
        listen('input', (e) => slide(e, false));             // heard as it is dragged, and kept when it is let go
        listen('change', (e) => { slide(e, true); });
        if (ctx.rootBus) {
          ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: STEM_PORTS } });
          for (const p of PARTS) { ports.on(p.id, (v) => guest({ part: p.id, level: v }, 200)); if (p.extra) ports.on(`${p.id}_in`, (_, env) => { if (env?.edge !== 'release') guest({ part: p.id, level: levelOf(p.id) > 0 ? 0 : 0.8 }); }); }
          offs.push(() => ports.dispose());
        }
        follow = createMusicOut({ music, emit: (...a) => ports?.emit(...a), bus, open: () => cfg.open / 100, send, follow: 'tune', ...(ctx.everyLook ? { every: ctx.everyLook } : {}) });
        const hear = (topic, fn) => offs.push(bus.subscribe(topic, (m) => { if (!dead) fn(m || {}); }));
        hear(TOPICS.play, () => { if (!on()) play(); }); hear(TOPICS.stop, () => { if (on()) stop(); }); hear(TOPICS.toggle, () => press('toggle'));
        hear(TOPICS.part, (m) => guest(m)); hear(TOPICS.song, (m) => { if (m.song) press(`song:${m.song}`); else press('next_song'); }); hear(TOPICS.ask, () => { told = ''; paint(); });
        offs.push(bindWalk(bus, TYPE, walk), followPanelSpeaker(state, () => [music]), music.on('state', paint));
        // Drum pads and Synth have handles of their own on that row: only one that polls hears them, as in songs.js and made.js. 15 seconds is for when the push is down.
        try { shared?.startPolling?.(); } catch (err) { console.error('song parts: hearing of new sounds', err); }
        for (const [s, fn] of [[shared, () => { readPads(true); nameSounds(); }], [state, () => apply()]]) { const off = s?.subscribe?.(() => { if (!dead) fn(); }); if (typeof off === 'function') offs.push(off); }
        draw(); apply(); send.start(); tell('Press Play, then bring parts in and out.');
      },
      onHide() { for (const s of [shared, state]) { try { s?.flush?.(); } catch { /* fine */ } } },
      destroy() {
        if (dead) return; music?.stop(); follow?.destroy(); send?.destroy(); dead = true; choosing?.close(); clearTimer(stopTimer);
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        for (const s of [shared, state]) { try { s?.flush?.(); } catch { /* fine */ } }
        try { shared?.destroy?.(); } catch { /* fine */ }
        walk?.destroy(); music?.destroy(); root = null; mount.innerHTML = '';
      },
      __press: press,
      __probe: () => ({ cfg, ...(music?.state() || {}), guests: Object.fromEntries(guests), say: root?.querySelector('[data-say]')?.textContent || '' }),
    };
  },
);
