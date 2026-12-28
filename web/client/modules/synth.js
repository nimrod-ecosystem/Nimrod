// modules/synth.js — THE SYNTH BENCH: WIRE UP YOUR OWN SOUND AND PLAY IT (row 2.873, 2026-12-27).
//
// Mike, 2026-12-27: "Modules is like synths, where you wire up your own synths ... along the lines of like what I would be used to
// from native instruments, from things like Massive ... But also, you could have more like physical synths ... like wiring things
// together."
//
// The sound as data is ../synth.js, what plays it is ../synth_play.js, the page is ../synth_view.js (each argued there). This file
// gives it a speaker, keeps a person's sounds, and answers the verbs.
//
// WHERE A SOUND IS KEPT: like a circuit (modules/electronics.js, argued there): on our server, in ONE ROW SHARED BY THE PERSON'S
// BENCHES (`ctx.makeState('synth')`), one key a sound, as plain data. `savedSounds(row)` reads them: that is what a game or the
// background music asks for. What is on the bench now, saved or not, is kept with this panel, so closing it loses nothing.
//
// *** SAVE IS PRESSED, not by itself. ***  FOR: turning knobs is how somebody explores, and a sound they liked should not drift away
// under them. AGAINST: the Electronics bench keeps every change. The difference is that a circuit is right or wrong, and a sound is
// a taste.
//
// *** IT ENDS BY ITSELF. ***  A key held down ends after a while (../synth_speaker.js), and "Play a tune" stops TUNE_REST_MS after the
// last press (30 s). Whoever is there may not be able to stop it. It makes no sound until somebody plays it. Off the screen, it is silent.
//
// The way from a key to the speaker is ../synth_speaker.js.

import { registerModule } from '../module.js';
import { normalizePatch, readySound, READY, NAME_MAX } from '../synth.js';
import { createMidiPlay } from '../midi_in.js';
import { createSynthSpeaker } from '../synth_speaker.js';
import { LETTERS_FIELD } from '../piano_keys.js';
import { mountSynthView } from '../synth_view.js';
import { bindWalk } from '../control_walk.js';
import { confirmInPlace, promptInPlace } from '../ask_in_place.js';
import { SHARED_KEY, SOUND_PREFIX, savedSounds } from '../sound_names.js';

export const TYPE = 'synth';
export const TITLE = 'Synth bench';
export const TUNE_REST_MS = 30000;
// The tune to turn knobs by: up a chord and down again, each note three tenths of a second. `null` is a rest, so the end of a note is heard.
export const TUNE = Object.freeze([60, 64, 67, 72, 67, 64, 62, null]);
export const TUNE_STEP_MS = 300;
export const VOICE = Object.freeze({ play: 'play', stop: 'pause', note: 'launch' });

export const SETTINGS = [LETTERS_FIELD];

/** "My sound 3": the first free number. PURE. */
export function nextName(list) {
  const taken = new Set(list.map((s) => s.name));
  let n = 1;
  while (taken.has(`My sound ${n}`)) n += 1;
  return `My sound ${n}`;
}

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', routesSound: true, settings: SETTINGS, voice: VOICE,
    description: 'wire up a synth from tones, noise, filters, envelopes, wobbles and echoes with cables on the screen, play it from keys, '
      + 'touch, letters or a switch, and keep the sound' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let shared = null; let view = null; let dead = false;
    let speaker = null; let midi = null;
    let tuneTimer = 0; let tuneAt = 0; let tuneNote = null; let touched = 0; let keepTimer = 0;
    const offs = [];
    const row = () => { try { return (shared || state)?.get?.() || {}; } catch { return {}; } };
    const put = (patch) => { try { (shared || state)?.set?.(patch); } catch (err) { console.error('synth: save', err); } };
    const mine = () => savedSounds(row());
    const current = () => view.editor.get();
    const same = (a, b) => JSON.stringify([a.blocks, a.cables]) === JSON.stringify([b.blocks, b.cables]);

    // ---- the sound ----------------------------------------------------------------------------------------------------------
    const rewire = () => speaker?.rewire();
    const play = (note, seconds, how) => speaker?.play(note, seconds, how) || null;
    function tune(on) {
      clearInterval(tuneTimer); tuneTimer = 0;
      tuneNote?.stop(); tuneNote = null;
      view?.setTune(on);
      if (!on) return;
      tuneAt = 0; touched = Date.now();
      const step = () => {
        if (Date.now() - touched > TUNE_REST_MS) { tune(false); view.tell('The tune has stopped by itself. Press Play a tune for more.'); return; }
        const n = TUNE[tuneAt % TUNE.length]; tuneAt += 1;
        if (n != null) tuneNote = play(n, (TUNE_STEP_MS * 0.9) / 1000);
      };
      tuneTimer = setInterval(step, TUNE_STEP_MS);
      step();
    }
    function hush() { if (tuneTimer) tune(false); view?.allUp(); midi?.allUp(); speaker?.hush(); }

    // ---- keeping it ---------------------------------------------------------------------------------------------------------
    /** What is on the bench, with this panel. A moment after the last turn of a knob, not at each one. */
    function keepBench() {
      clearTimeout(keepTimer);
      keepTimer = setTimeout(keepNow, 600);
    }
    function keepNow() { clearTimeout(keepTimer); keepTimer = 0; if (view) { try { state?.set?.({ bench: current() }); } catch { /* this place only */ } } }
    function soundsHtml(btn, esc) {
      const now = view ? current() : null; const list = mine(); const kept = now && list.find((s) => s.id === now.id);
      const say = !now ? '' : kept ? (same(kept, now) ? '' : ' (changed since you saved it)') : ' (not saved)';
      return `<div class="sy-row"><p class="sy-lab">Sound: ${esc(now?.name || '')}${say}</p>${btn('save', 'Save')}${kept ? btn('copy', 'Save as a new one') : ''}`
        + `${kept ? btn('rename', 'Rename') + btn('delete', 'Delete') : ''}</div>`
        + `<details data-walk-section><summary>Ready-made sounds</summary><div class="sy-row">${Object.entries(READY).map(([k, s]) => btn(`ready:${k}`, s.name)).join('')}</div></details>`
        + (list.length ? `<div class="sy-row"><p class="sy-lab">Yours</p>${list.map((s) => btn(`mine:${s.id}`, esc(s.name), ` aria-pressed="${s.id === now?.id}"`)).join('')}</div>` : '')
        + `<div class="sy-row">${midi.html(btn)}</div>`;
    }
    function show(patch, words) { rewire(); view.load(patch); view.tell(words); keepBench(); }
    function save(asNew) {
      const list = mine(); const now = current(); const kept = list.some((s) => s.id === now.id);
      const next = kept && !asNew ? { ...now } : { ...now, id: null, name: nextName(list) };
      const patch = normalizePatch({ ...next, updated: Date.now() });
      put({ [`${SOUND_PREFIX}${patch.id}`]: patch });
      view.load(patch); keepBench();
      view.tell(`Saved: ${patch.name}.`);
    }
    async function onAsk(act, el) {
      const now = current();
      if (act === 'rename') {
        const name = await promptInPlace(el, { label: 'What is it called?', value: now.name, maxLength: NAME_MAX });
        if (dead || !name || current().id !== now.id) return;
        const kept = mine().find((s) => s.id === now.id);
        if (kept) put({ [`${SOUND_PREFIX}${now.id}`]: { ...kept, name } });
        view.editor.rename(name); view.sounds(); keepBench(); view.tell(`It is called ${name}.`);
      } else {
        const yes = await confirmInPlace(el, { lines: [`Delete ${now.name}?`], yes: 'Delete it' });
        if (dead || !yes) return;
        put({ [`${SOUND_PREFIX}${now.id}`]: null });
        view.sounds(); view.tell(`${now.name} is deleted. It is still on the bench, so Save would keep it again.`);
      }
    }
    function onAct(act, el) {
      const [verb, arg] = act.split(/:(.*)/);
      if (act === 'tune') tune(!tuneTimer);
      else if (act === 'midi') midi.press();
      else if (act === 'save' || act === 'copy') save(act === 'copy');
      else if (act === 'rename' || act === 'delete') onAsk(act, el).catch((err) => console.error('synth: asking', err));
      else if (verb === 'ready') { const s = readySound(arg); if (!s) return false; show(s, `${s.name}. Play it, then turn something.`); }
      else if (verb === 'mine') { const s = mine().find((x) => x.id === arg); if (!s) return false; show(s, `${s.name}.`); }
      else return false;
      return true;
    }

    return {
      async init() {
        try { shared = typeof ctx.makeState === 'function' ? ctx.makeState(SHARED_KEY) : null; } catch { shared = null; }
        try { await state?.load?.(); } catch { /* nothing kept here */ }
        try { await shared?.load?.(); } catch { /* offline, or nothing kept yet */ }
        if (dead) return;
        speaker = createSynthSpeaker({ ctx, id: `${TYPE}:${ctx.instanceId || 'sy'}`, patch: current, tell: (t) => view?.tell(t), busy: () => !!tuneTimer });
        midi = createMidiPlay({ state, tell: (t) => view?.tell(t), draw: () => view?.sounds(), ...(ctx.midi ? { midi: ctx.midi } : {}),
          onNote: (note, level) => { touched = Date.now(); return play(note, null, { level }); } });
        view = mountSynthView(mount, { patch: normalizePatch(state?.get?.()?.bench) || readySound('keys'), soundsHtml, onAct,
          letters: () => state?.get?.()?.letters !== false,
          onNote: play,
          onKnob: (name, value) => { speaker.set(name, value); },
          onChange: (_, { wiring }) => { if (wiring) rewire(); keepBench(); view?.sounds(); } });
        view.sounds();
        view.tell('Play the keys. Then turn something, or move a cable.');
        midi.start();
        const used = () => { touched = Date.now(); };
        for (const ev of ['pointerdown', 'keydown', 'input']) { mount.addEventListener(ev, used, true); offs.push(() => mount.removeEventListener(ev, used, true)); }
        for (const v of ['next', 'prev', 'select']) offs.push(bus.subscribe(`${TYPE}/${v}`, used));
        offs.push(bindWalk(bus, TYPE, view.walk));
        offs.push(bus.subscribe(`${TYPE}/note`, () => { used(); view.press('note'); }));
        offs.push(bus.subscribe(`${TYPE}/tune`, () => { if (!tuneTimer) tune(true); }));
        offs.push(bus.subscribe(`${TYPE}/stop`, hush));
        const off = shared?.subscribe?.(() => { if (!dead) view?.sounds(); });
        if (typeof off === 'function') offs.push(off);
      },
      onShow() { midi?.show(true); view?.render(); },
      onHide() { midi?.show(false); hush(); if (keepTimer) keepNow(); for (const s of [shared, state]) { try { s?.flush?.(); } catch { /* fine */ } } },
      destroy() {
        if (keepTimer) keepNow();
        hush();
        dead = true;
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        for (const s of [shared, state]) { try { s?.flush?.(); } catch { /* fine */ } }
        try { shared?.destroy?.(); } catch { /* fine */ }
        midi?.destroy();
        view?.destroy(); view = null;
        speaker?.destroy(); speaker = null;
        mount.innerHTML = '';
      },
      __view: () => view,
      __probe: () => ({ patch: view?.editor.get(), sounding: speaker?.sounding() || 0, tune: !!tuneTimer, tones: speaker?.state() || null, say: view?.say(),
        lit: view?.walk.current()?.dataset?.act || null }),
    };
  },
);
