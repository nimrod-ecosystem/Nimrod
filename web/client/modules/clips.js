// modules/clips.js - CLIPS: LOOPS YOU START AND STOP (row 2.876, 2026-12-29).
//
// Mike, 2026-12-28: *"the clips you launched, like Ableton's other view. Yeah, where you start and stop different loops"*, *"true of any
// sampler, you can hold it down, any button could be a loop as well"*.
//
// Press a clip and it comes in on the next bar and goes round until it is pressed again. One plays in each column. "Row 1" starts a whole
// row. WHAT A PRESS DOES is a choice: goes round, plays while it is held, or plays once.
//
// *** ANY BUTTON CAN BE A LOOP. ***  The clips answer to: a finger or a mouse, the keys 1 to 0, a MIDI keyboard or pads, a switch, a wire from
// any panel (ports below: a signal for each column, and notes), and a message from anything on the screen:
//   clips/start  { clip, at }    clips/stop { clip } or {} for all    clips/toggle { clip }    clips/hold { clip, down }    clips/row { row }
// where `clip` is its id or its number.
//
// THE PLAYING IS ../band.js (`loop`), the clips are ../clips.js, and the notes ../phrases.js. Nothing here has a clock.
//
// NUMBERS, ARGUED:
//   A HELD CLIP STARTS ON THE NEXT BEAT, not the next bar: at 76 beats a minute a bar is over three seconds, and a finger would be up again
//     before anything was heard. With nothing else playing, any clip starts at once.
//   IT STOPS BY ITSELF after an hour, as the Background band does, and "Never" is a choice: whoever is there may not be able to stop it.
//   A WHILE AFTER THE LAST CLIP (REST_MS, what an instrument needs to ring out) the speaker is given back.

import { registerModule } from '../module.js';
import { createBand, TEMPO } from '../band.js';
import { COLUMNS, COLUMN_WORDS, PHRASE_PREFIX, CLIP_KEYS, clipsIn, clipOf, clipOfNote, clipOfKey, normalizeOwn, newPhraseId } from '../clips.js';
import { SHARED_KEY, savedSounds, savedKits } from '../sound_names.js';
import { createSongPads, missingDrums } from '../song_pads.js';
import { INSTRUMENTS, readyName } from '../instruments.js';
import { READY_KITS } from '../drum_kits.js';
import { createNoteEditor, emptyPhrase } from '../note_editor.js';
import { createMidiPlay } from '../midi_in.js';
import { createMidiSend, channelsFor } from '../midi_out.js';
import { createMusicOut, MUSIC_PORTS } from '../music_out.js';
import { createPorts } from '../ports.js';
import { createPanelButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { confirmInPlace, promptInPlace } from '../ask_in_place.js';
import { followPanelSpeaker } from '../speakers.js';
import { openChoiceDialog } from '../choice_picker.js';
import { esc } from '../esc.js';

export const TYPE = 'clips';
export const TITLE = 'Clips';
export const STOP_AFTER_MIN = 60;
export const REST_MS = 2500;
const LEVEL = 0.7;                       // of a clip: six at once stay under what band.js rounds off
const TEMPO_STEP = 4;
export const TOPICS = Object.freeze({ start: 'clips/start', stop: 'clips/stop', toggle: 'clips/toggle', hold: 'clips/hold', row: 'clips/row', ask: 'clips/ask', state: 'clips/state' });
export const CLIP_PORTS = [
  ...COLUMNS.map((c) => ({ id: c, direction: 'in', class: 'event', type: 'signal', label: `${COLUMN_WORDS[c]}: start or stop` })),
  { id: 'notes', direction: 'in', class: 'event', type: 'note', label: 'Play clips by note' },
  ...MUSIC_PORTS,
];
const PRESS_WORDS = { loop: 'Goes round', hold: 'While held', once: 'Once' };
const AT_WORDS = { bar: 'the next bar', beat: 'the next beat', now: 'at once' };

export const SETTINGS = [
  { key: 'press', label: 'A press', kind: 'choice', default: 'loop', level: 'essential',
    options: [{ value: 'loop', label: 'Starts it, and it goes round until the next press' }, { value: 'hold', label: 'Plays it while it is held' }, { value: 'once', label: 'Plays it once' }] },
  { key: 'at', label: 'Clips start and stop', kind: 'choice', default: 'bar', level: 'standard',
    options: [{ value: 'bar', label: 'On the next bar' }, { value: 'beat', label: 'On the next beat' }, { value: 'now', label: 'At once' }] },
  { key: 'tempo', label: 'How fast', kind: 'number', min: TEMPO.min, max: TEMPO.max, step: TEMPO_STEP, default: TEMPO.usual, unit: ' beats a minute', level: 'essential' },
  { key: 'open', label: 'How bright', kind: 'number', min: 0, max: 100, step: 10, default: 100, unit: '%', level: 'standard', note: 'Low is muffled, as if from another room.' },
  { key: 'home', label: 'Its key', kind: 'choice', default: 0, level: 'advanced', options: ['C', 'C sharp', 'D', 'E flat', 'E', 'F', 'F sharp', 'G', 'A flat', 'A', 'B flat', 'B'].map((label, value) => ({ value, label })) },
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

const STYLE_ID = 'clips-style';
const CSS = `
.cl{box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:.5rem;display:flex;flex-direction:column;gap:.6rem;color:var(--text);font-family:var(--font);outline:none}
.cl *{box-sizing:border-box}
.cl p,.cl h4{margin:0}
.cl:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.cl .is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.cl .n-btn[aria-pressed="true"]{border-width:4px;border-color:var(--text-strong, currentColor)}
.cl-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.cl-row h4,.cl-col h4{font-size:1rem;color:var(--text-strong, var(--text))}
.cl-row h4{flex-basis:100%}
.cl-say{min-height:1.4em}
.cl-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(8.5rem,1fr));gap:.5rem;align-items:start}
.cl-col{display:flex;flex-direction:column;gap:.35rem;min-width:0;border-radius:.6rem}
.cl-clip{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:.1rem;width:100%;min-height:3.6rem;padding:.35rem .6rem;border:2px solid var(--see-line,var(--border, currentColor));border-radius:.6rem;
  background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:var(--text);font:inherit;text-align:left;cursor:pointer;overflow-wrap:anywhere;user-select:none;-webkit-user-select:none}
.cl-clip b{font-weight:700;line-height:1.15}
.cl-clip small{font-size:.8rem}
.cl.is-hold .cl-clip{touch-action:none}
.cl-clip.is-waiting,.cl-clip.is-ending{border-style:dashed;border-width:4px;border-color:var(--text-strong, currentColor)}
.cl-clip.is-playing{background:var(--text-strong, currentColor);color:var(--surface);text-shadow:none}
.cl summary{min-height:44px;padding:.6rem 0;font-weight:700;cursor:pointer}
.cl label{display:flex;flex-direction:column;gap:.15rem}
`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', routesSound: true, settings: SETTINGS, ports: CLIP_PORTS,
    description: 'loops to start and stop on the beat: press one, hold one, or play a whole row, by touch, keys, MIDI pads, a switch, or a wire from another panel. Make your own by putting notes on a grid.' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const setTimer = ctx.setTimer || ((fn, ms) => setTimeout(fn, ms)); const clearTimer = ctx.clearTimer || ((id) => clearTimeout(id));
    let shared = null; let root = null; let band = null; let walk = null; let midi = null; let send = null; let follow = null; let ports = null; let editor = null; let dead = false;
    let cfg = configFrom({}); let clips = []; let drawn = ''; let said = ''; let stopTimer = null; let restTimer = null; let skipClick = false;
    const on = new Map();                  // column -> { clip, loop }: what is in it, waiting or playing
    const last = {};                       // column -> the clip it had last, for a wire that says only "start or stop"
    const hands = new Map();               // what holds a clip down (a pointer, a key) -> the clip's id
    const offs = [];
    const row = () => { try { return (shared || state)?.get?.() || {}; } catch { return {}; } };
    const here = () => { try { return state?.get?.() || {}; } catch { return {}; } };
    // What it is played on, looked up again when a kit or a sound is made or changed in another panel, with the recordings on a kit's pads read before they are needed (song_pads.js, as Songs has it).
    const pads = createSongPads({ row, sounds: ctx.padSounds || null }); let padsFor = '';
    function readPads(changed = false) { const sounds = here().sounds || {}; const now = JSON.stringify(sounds); if (!changed && now === padsFor) return; padsFor = now; pads.ready(sounds); }
    /** A recording is on the device it was made on. On another, that is said when its kit is picked. */
    const lacks = (name, still) => pads.ready(name).then((n) => { if (n && !dead && still()) tell(missingDrums(n)); });
    const put = (patch) => { try { (shared || state)?.set?.(patch); return true; } catch (err) { console.error('clips: keep', err); tell('It could not be kept.'); return false; } };
    const set = (patch) => { try { state?.set?.(patch); } catch (err) { console.error('clips: setting', err); } };
    const $ = (q) => root.querySelector(q);
    const tell = (t) => { said = t; if (root) $('[data-say]').textContent = t; };
    const btn = (act, label, extra = '') => `<button type="button" class="n-btn is-tool" data-act="${act}" data-walk-key="${act}"${extra}>${label}</button>`;
    const soundOf = (column) => { const s = here().sounds?.[column]; return typeof s === 'string' && s ? s : null; };
    const stateOf = (clip) => { const x = on.get(clip.column); return x?.clip.id === clip.id ? x.loop.state() : 'over'; };
    const playing = () => [...on.values()].filter((x) => x.loop.state() !== 'over');

    // ---- playing --------------------------------------------------------------------------------------------------------------
    function rest() {
      clearTimer(restTimer);
      if (!playing().length && !editor?.playing()) restTimer = setTimer(() => { if (!playing().length && !editor?.playing()) { band?.stop(); clearTimer(stopTimer); } }, REST_MS);
    }
    function armStop() {
      clearTimer(stopTimer);
      if (cfg.stopAfter) stopTimer = setTimer(() => { stopAll(); tell('It stopped by itself. Press a clip for more.'); }, cfg.stopAfter * 60000);
    }
    /** The band is going, with nothing left over from before when nothing is playing, so that the first clip is heard at once. */
    function ready() { clearTimer(restTimer); if (!playing().length && !editor?.playing()) band.stop(); }
    function go() {
      if (band.play()) { armStop(); return true; }
      tell('There is no sound to be had here.');
      return false;
    }
    function begin(clip, { once = cfg.press === 'once', at = cfg.at } = {}) {
      const was = on.get(clip.column);
      const l = band.loop({ phrase: clip.phrase, sound: soundOf(clip.column), level: LEVEL, at, once, anyway: true,
        name: clip.column, step: !!clip.phrase.chords || clip.column === 'chords' || clip.column === 'bass' });      // what the harmony stands on joins where the others are
      if (!l) return false;
      was?.loop.stop(at);
      on.set(clip.column, { clip, loop: l }); last[clip.column] = clip.id;
      return true;
    }
    function start(clip, how) {
      if (!clip || dead) return false;
      ready();
      if (!begin(clip, how) || !go()) { paint(); return false; }
      const s = band.state();
      tell(s.waiting ? 'Waiting for the speaker. It starts when the other sound stops.' : `${clip.phrase.name}.`);
      paint(); return true;
    }
    function stopClip(clip, at = cfg.at) {
      const x = clip && on.get(clip.column);
      if (!x || x.clip.id !== clip.id || x.loop.state() === 'over') return false;
      x.loop.stop(x.loop.state() === 'ending' ? 'now' : at);       // a second press does not wait
      if (x.loop.state() === 'over') tell(`${clip.phrase.name} is out.`); else tell(`${clip.phrase.name} stops on ${AT_WORDS[at]}.`);
      paint(); rest(); return true;
    }
    function stopAll() { hands.clear(); on.clear(); editor?.stop(); clearTimer(stopTimer); clearTimer(restTimer); band?.stop(); paint(); }
    function toggle(clip) {
      if (!clip) return false;
      return ['waiting', 'playing', 'ending'].includes(stateOf(clip)) ? stopClip(clip) : start(clip);
    }
    function hold(clip, hand, down) {
      if (!down) {
        const id = hands.get(hand); hands.delete(hand);
        const c = id && clipOf(clips, id);
        if (c && ![...hands.values()].includes(id)) stopClip(c, 'now');
        return !!c;
      }
      if (!clip) return false;
      hands.set(hand, clip.id);
      return stateOf(clip) === 'playing' ? true : start(clip, { once: false, at: cfg.at === 'now' ? 'now' : 'beat' });
    }
    function startRow(r) {
      const them = clips.filter((c) => c.row === r);
      if (!them.length) return false;
      ready();
      for (const c of them) if (stateOf(c) !== 'playing') begin(c);
      const ok = go();
      if (ok) tell(`Row ${r + 1}.`);
      paint(); return ok;
    }
    /** A press of one of the buttons that have no "let go": a switch, a wire, Enter. Where a press means "while held", it is on, then off. */
    const press1 = (clip) => (cfg.press === 'hold' && stateOf(clip) === 'over' ? start(clip, { once: false, at: 'beat' }) : toggle(clip));

    // ---- the page --------------------------------------------------------------------------------------------------------------
    const STATE_WORDS = { waiting: 'Starts soon', playing: 'Playing', ending: 'Stops soon' };
    const small = (c) => STATE_WORDS[stateOf(c)] || (c.number <= CLIP_KEYS.length ? `Key ${c.number % 10}` : `${c.phrase.beats / 4} bar${c.phrase.beats === 4 ? '' : 's'}`);
    const ownButtons = () => [{ key: 'stop', label: 'Stop', title: 'stop every clip', off: !playing().length },
      { key: 'press', label: PRESS_WORDS[cfg.press], title: 'what a press on a clip does: goes round, while held, or once' },
      { key: 'make', label: editor ? 'Done' : 'Make a clip', title: editor ? 'close the notes' : 'put notes on a grid' }];
    const own = createPanelButtons(ctx, { items: ownButtons, press: (k) => press(k), redraw: () => draw() });
    // The site's own list (choice_picker.js), which one switch can walk. One at a time.
    let choosing = null;
    function chooseFrom(title, value, options, onPick) { choosing?.close(); choosing = openChoiceDialog({ title, value, options: options.map(([v, label]) => ({ value: v, label })), onCancel: () => { choosing = null; }, onPick: (v) => { choosing = null; if (!dead) onPick(v); } }); return true; }
    function soundsFor(c) {
      const kits = [...Object.entries(READY_KITS).filter(([k]) => k !== 'empty').map(([k, v]) => [`kit:${k}`, v.name]), ...savedKits(row()).map((k) => [`kit:${k.id}`, k.name])];
      const tones = [...INSTRUMENTS.map((k) => [`ready:${k}`, readyName(k)]), ...savedSounds(row()).map((s) => [`mine:${s.id}`, s.name])];
      return [['', 'The usual one'], ...(c === 'beat' ? kits : tones)];
    }
    const soundWord = (c) => soundsFor(c).find(([v]) => v === (soundOf(c) || ''))?.[1] || 'The usual one';
    function soundsHtml() {
      return COLUMNS.map((c) => btn(`sound:${c}`, `${COLUMN_WORDS[c]}: ${esc(soundWord(c))}`, ' aria-haspopup="dialog"')).join('');
    }
    function draw() {
      if (dead || !root) return;
      clips = clipsIn(row());
      const rows = Math.max(...clips.map((c) => c.row)) + 1; const mine = clips.filter((c) => c.mine);
      const html = `${own.here() ? `<div class="cl-row" data-walk-section aria-label="Everything">${ownButtons().map((b) => btn(b.key, esc(b.label), b.off ? ' disabled' : '')).join('')}</div>` : ''}`
        + `<div class="cl-row" data-walk-section aria-label="A whole row">${Array.from({ length: Math.min(rows, 8) }, (_, r) => btn(`row:${r}`, `Row ${r + 1}`)).join('')}</div>`
        + `<div class="cl-cols">${COLUMNS.map((c) => `<div class="cl-col" data-walk-section role="group" aria-label="${COLUMN_WORDS[c]}"><h4>${COLUMN_WORDS[c]}</h4>${clips.filter((x) => x.column === c)
          .map((x) => `<button type="button" class="cl-clip" data-act="clip:${x.id}" data-clip="${x.id}" data-walk-key="clip:${x.id}" aria-pressed="false"><b>${esc(x.phrase.name)}</b><small></small></button>`).join('')}</div>`).join('')}</div>`
        + `<div class="cl-row" data-walk-section aria-label="How fast">${btn('slower', 'Slower')}${btn('faster', 'Faster')}<span>${cfg.tempo} beats a minute</span></div>`
        + `<div class="cl-row" data-walk-section aria-label="MIDI">${midi.html(btn)}${send.html(btn)}</div>`
        + `<details data-walk-section data-fold="sounds"><summary>What each column is played on</summary><div class="cl-row">${soundsHtml()}</div></details>`
        + `<details data-walk-section data-fold="edit"><summary>Change a clip</summary><div class="cl-row">${clips.map((c) => btn(`edit:${c.id}`, esc(c.phrase.name))).join('')}</div></details>`
        + (mine.length ? `<details data-walk-section data-fold="mine"><summary>Your clips: rename or delete</summary>${mine.map((c) => `<div class="cl-row"><span>${esc(c.phrase.name)}</span>${btn(`name:${c.id}`, 'Rename', ` aria-label="Rename ${esc(c.phrase.name)}"`)}${btn(`delete:${c.id}`, 'Delete', ` aria-label="Delete ${esc(c.phrase.name)}"`)}</div>`).join('')}</details>` : '');
      root.classList.toggle('is-hold', cfg.press === 'hold');
      if (html !== drawn) {
        drawn = html;
        const page = $('[data-page]'); const doc = root.ownerDocument;
        const had = page.contains(doc.activeElement) ? doc.activeElement.dataset.walkKey : null;
        const open = new Set([...page.querySelectorAll('details[open]')].map((d) => d.dataset.fold));
        page.innerHTML = html;
        for (const d of page.querySelectorAll('details')) d.open = open.has(d.dataset.fold);
        if (had) (page.querySelector(`[data-walk-key="${doc.defaultView.CSS.escape(had)}"]`) || root).focus({ preventScroll: true });
      }
      paint();
    }
    // What is playing is put on the buttons in place, so a switch's light and a finger that is holding one are left alone.
    let told = '';
    function paint() {
      if (dead || !root) return;
      for (const el of root.querySelectorAll('[data-clip]')) {
        const c = clipOf(clips, el.dataset.clip); const s = c ? stateOf(c) : 'over';
        for (const k of ['waiting', 'playing', 'ending']) el.classList.toggle(`is-${k}`, s === k);
        el.setAttribute('aria-pressed', String(s === 'playing' || s === 'waiting'));
        const words = c ? small(c) : ''; const at = el.querySelector('small');
        if (at.textContent !== words) at.textContent = words;
      }
      const stopEl = $('[data-page] [data-act="stop"]'); if (stopEl) stopEl.disabled = !playing().length;
      own.changed();
      const now = JSON.stringify({ playing: playing().filter((x) => x.loop.state() !== 'waiting').map((x) => x.clip.id), tempo: cfg.tempo });
      if (now !== told) { told = now; try { bus.publish(TOPICS.state, JSON.parse(now)); } catch { /* nobody listening */ } }
    }

    // ---- making one ------------------------------------------------------------------------------------------------------------
    function edit(phrase) {
      const box = $('[data-edit]');
      editor?.destroy();
      if (!phrase) { editor = null; box.innerHTML = ''; drawn = ''; draw(); rest(); return; }
      stopAll();
      editor = createNoteEditor({ mount: box, phrase, band, btn, words: COLUMN_WORDS, tell,
        sound: (column) => soundOf(column), ready, go, rest,
        keep(next) {                                          // kept as it is made: a ready-made one becomes a copy
          const id = /^my_/.test(next.id) ? next.id : newPhraseId();
          const was = row()[`${PHRASE_PREFIX}${id}`];
          const kept = normalizeOwn({ ...next, id, made: was?.made || Date.now() });
          if (!kept) { if (was) put({ [`${PHRASE_PREFIX}${id}`]: null }); return { ...next, id }; }      // its last note was taken out
          return put({ [`${PHRASE_PREFIX}${id}`]: kept }) ? kept : null;
        } });
      drawn = ''; draw();
      box.scrollIntoView?.({ block: 'nearest' });
    }
    function freshName(base = 'My clip') { const taken = new Set(clips.map((c) => c.phrase.name)); let n = 1; while (taken.has(`${base} ${n}`)) n += 1; return `${base} ${n}`; }
    async function ask(verb, id, el) {
      const c = clipOf(clips, id); const p = c?.mine && row()[`${PHRASE_PREFIX}${id}`];
      if (!p) return;
      if (verb === 'delete') {
        if (!await confirmInPlace(el, { lines: [`Delete ${c.phrase.name}?`], yes: 'Delete it' }) || dead) { draw(); return; }
        stopClip(c, 'now');
        if (editor?.id() === id) edit(null);
        put({ [`${PHRASE_PREFIX}${id}`]: null }); draw(); tell(`${c.phrase.name} is deleted.`);
        return;
      }
      const to = await promptInPlace(el, { label: 'What is it called?', value: c.phrase.name, maxLength: 40 });
      if (dead) return;
      const now = row()[`${PHRASE_PREFIX}${id}`]; if (!to || !now) { draw(); return; }      // as it is now: another panel may have changed it meanwhile
      put({ [`${PHRASE_PREFIX}${id}`]: { ...now, name: to } }); editor?.renamed(id, to); draw(); tell(`It is called ${to}.`);
    }

    function press(act, el = null) {
      if (dead) return false;
      const [verb, arg] = act.split(/:(.*)/);
      if (verb === 'clip') { const c = clipOf(clips, arg); return !!c && press1(c); }
      if (verb === 'row') return startRow(Number(arg));
      if (verb === 'sound' && COLUMNS.includes(arg)) return chooseFrom(`${COLUMN_WORDS[arg]}: played on`, soundOf(arg) || '', soundsFor(arg), (v) => {
        set({ sounds: { ...(here().sounds || {}), [arg]: v } }); draw(); tell(`${COLUMN_WORDS[arg]}: ${soundWord(arg)}.`);
        const x = on.get(arg); if (x && x.loop.state() !== 'over') start(x.clip);            // it carries on, on the new one
        lacks(v, () => soundOf(arg) === v);
      });
      if (act === 'stop') { stopAll(); tell('Stopped.'); return true; }
      if (act === 'press') { const all = Object.keys(PRESS_WORDS); set({ press: all[(all.indexOf(cfg.press) + 1) % all.length] }); apply(); tell({ loop: 'A press starts a clip, and it goes round until the next press.', hold: 'A clip plays while it is held.', once: 'A press plays a clip once.' }[cfg.press]); return true; }
      if (act === 'slower' || act === 'faster') { set({ tempo: Math.max(TEMPO.min, Math.min(TEMPO.max, cfg.tempo + (act === 'faster' ? TEMPO_STEP : -TEMPO_STEP))) }); apply(); return true; }
      if (act === 'midi') { midi.press(); return true; }
      if (verb === 'midiout') { send.press(arg || null); return true; }
      if (act === 'make') { if (editor) edit(null); else edit(emptyPhrase('beat', freshName())); return true; }
      if (verb === 'edit') { const c = clipOf(clips, arg); if (!c) return false; edit(c.mine ? c.phrase : { ...c.phrase, name: freshName(c.phrase.name) }); return true; }
      if (verb === 'name' || verb === 'delete') { ask(verb, arg, el || root).catch((err) => console.error('clips: asking', err)); return true; }
      return editor?.press(act) || false;
    }
    function apply() {
      cfg = configFrom(here()); own.set(here()); readPads();
      band.tempo(cfg.tempo); band.open(cfg.open / 100); band.key(cfg.home);
      draw();
    }
    const holdMode = () => cfg.press === 'hold';
    function onMidi(note) {
      if (send.echo(note)) return null;                    // it is ours, come back round
      const c = clipOfNote(clips, note);
      if (!c) { tell('No clip is on that key. They start at C2, and go along the rows.'); return null; }
      if (!holdMode()) { toggle(c); return null; }
      const hand = `midi:${note}`; hold(c, hand, true);
      return { stop: () => hold(null, hand, false) };
    }
    const letGo = () => { for (const h of [...hands.keys()]) hold(null, h, false); };

    return {
      ...own.impl,
      async init() {
        try { shared = typeof ctx.makeState === 'function' ? ctx.makeState(SHARED_KEY, { pollMs: 15000 }) : null; } catch { shared = null; }
        try { await state?.load?.(); } catch { /* nothing kept here */ }
        try { await shared?.load?.(); } catch { /* offline, or nothing kept yet */ }
        if (dead) return;
        const doc = mount.ownerDocument; const win = doc.defaultView;
        if (!doc.getElementById(STYLE_ID)) { const el = doc.createElement('style'); el.id = STYLE_ID; el.textContent = CSS; doc.head.append(el); }
        mount.innerHTML = `<div class="cl" tabindex="0" role="group" aria-label="${TITLE}"><p class="cl-say" data-say role="status" aria-live="polite"></p><div data-edit></div><div data-page style="display:contents"></div></div>`;
        root = mount.firstElementChild;
        band = createBand({ audio: ctx.audio || null, audioId: `${TYPE}:${ctx.instanceId || 'clips'}`, volume: 1, instrumentFor: ctx.instrumentFor || pads.instrumentFor,
          ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {}), ...(ctx.every ? { every: ctx.every } : {}) });
        midi = createMidiPlay({ state, tell, draw, onNote: onMidi, ...(ctx.midi ? { midi: ctx.midi } : {}) });
        send = createMidiSend({ state, tell, draw, channels: channelsFor(COLUMNS), ...(ctx.midi ? { midi: ctx.midi } : {}) });
        walk = createControlWalk(root, { selector: 'button, summary', sections: '[data-walk-section]', keep: true });
        const listen = (el, what, fn) => { el.addEventListener(what, fn); offs.push(() => el.removeEventListener(what, fn)); };
        listen(root, 'pointerdown', (e) => {
          skipClick = false;
          if (e.button > 0) return;
          const el = e.target.closest?.('[data-clip]');
          if (el && holdMode()) { skipClick = true; try { el.setPointerCapture(e.pointerId); } catch { /* a pretend press */ } hold(clipOf(clips, el.dataset.clip), `finger:${e.pointerId}`, true); }
        });
        for (const what of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(root, what, (e) => { if (hands.has(`finger:${e.pointerId}`)) hold(null, `finger:${e.pointerId}`, false); });
        listen(root, 'contextmenu', (e) => { if (holdMode() && e.target.closest?.('[data-clip]')) e.preventDefault(); });     // a long press on a phone
        listen(root, 'click', (e) => {
          const b = e.target.closest?.('[data-act]');
          if (skipClick && e.isTrusted && e.detail > 0) { skipClick = false; return; }      // the end of a finger's own press, which has played
          if (b) press(b.dataset.act, b);
        });
        listen(root, 'keydown', (e) => {
          if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.altKey || e.ctrlKey || e.metaKey) return;
          const c = clipOfKey(clips, e.code); if (!c) return;
          e.preventDefault(); e.stopPropagation();
          if (e.repeat) return;
          if (holdMode()) hold(c, `key:${e.code}`, true); else toggle(c);
        });
        listen(root, 'keyup', (e) => { if (hands.has(`key:${e.code}`)) hold(null, `key:${e.code}`, false); });
        if (win) listen(win, 'blur', letGo);                 // a key let go of in another window is never heard
        if (ctx.rootBus) {
          ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: CLIP_PORTS } });
          const hand = (what, env, clip) => { if (!clip) return; if (!holdMode()) { if (env?.edge !== 'release') toggle(clip); } else if (env?.edge) hold(clip, what, env.edge !== 'release'); else press1(clip); };
          for (const c of COLUMNS) ports.on(c, (_, env) => hand(`wire:${c}`, env, clipOf(clips, last[c]) || clips.find((x) => x.column === c)));
          ports.on('notes', (v, env) => hand(`wire:${v?.note}`, env, clipOfNote(clips, v?.note)));
          offs.push(() => ports.dispose());
        }
        // Told before the ports close, so what is down comes up.
        follow = createMusicOut({ music: band, emit: (...a) => ports?.emit(...a), bus, open: () => cfg.open / 100, send, ...(ctx.everyLook ? { every: ctx.everyLook } : {}) });
        const hear = (topic, fn) => offs.push(bus.subscribe(topic, (m) => { if (!dead) fn(m || {}); }));
        hear(TOPICS.start, (m) => { const c = clipOf(clips, m.clip) || clips.find((x) => x.id === last[x.column]) || clips[0]; if (stateOf(c) !== 'playing') start(c, AT_WORDS[m.at] ? { at: m.at } : {}); });
        hear(TOPICS.stop, (m) => { if (m.clip == null) stopAll(); else stopClip(clipOf(clips, m.clip)); });
        hear(TOPICS.toggle, (m) => toggle(clipOf(clips, m.clip)));
        hear(TOPICS.hold, (m) => hold(clipOf(clips, m.clip), `message:${m.clip}`, m.down !== false));
        hear(TOPICS.row, (m) => startRow((Number(m.row) || 1) - 1));
        hear(TOPICS.ask, () => { told = ''; paint(); });
        offs.push(bindWalk(bus, TYPE, walk), followPanelSpeaker(state, () => [band]), band.on('state', paint),
          band.on('loop', () => { for (const [c, x] of on) if (x.loop.state() === 'over') on.delete(c); paint(); rest(); }));
        // Drum pads and Synth have handles of their own on that row: only one that polls hears them, as in songs.js and made.js. 15 seconds is for when the push is down.
        try { shared?.startPolling?.(); } catch (err) { console.error('clips: hearing of new sounds', err); }
        for (const [s, fn] of [[shared, () => { readPads(true); if (!root.querySelector('.aip')) draw(); }], [state, () => apply()]]) { const off = s?.subscribe?.(() => { if (!dead) fn(); }); if (typeof off === 'function') offs.push(off); }
        apply(); tell('Press a clip.');
        midi.start(); send.start();
      },
      onShow() { midi?.show(true); draw(); },
      // Music goes on while another page is looked at, as the Background band's does; a clip that was held does not.
      onHide() { midi?.show(false); letGo(); for (const s of [shared, state]) { try { s?.flush?.(); } catch { /* fine */ } } },
      destroy() {
        if (dead) return;
        editor?.destroy(); editor = null; dead = true; choosing?.close();
        clearTimer(stopTimer); clearTimer(restTimer); band?.stop(); follow?.destroy(); send?.destroy();
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        for (const s of [shared, state]) { try { s?.flush?.(); } catch { /* fine */ } }
        try { shared?.destroy?.(); } catch { /* fine */ }
        midi?.destroy(); walk?.destroy(); band?.destroy(); root = null;
        mount.innerHTML = '';
      },
      __press: press,
      __band: () => band,
      __probe: () => ({ cfg, said, clips: clips.map((c) => ({ id: c.id, number: c.number, state: stateOf(c), mine: c.mine })), band: band?.state() || null, hands: [...hands.keys()], editor: editor?.probe() || null }),
    };
  },
);
