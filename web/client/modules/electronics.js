// modules/electronics.js — THE ELECTRONICS BENCH: WIRE AN ESP32 ON THE SCREEN AND SEE IF IT WORKS (2026-12-24, row 2.758).
//
// Mike, 2026-12-24: "building things and being able to do it in the browser ... as opposed to actually having to wire
// everything, you know, set it up and see if it works first". The circuit is ../circuit.js, the page is
// ../electronics_view.js (each argued there); this file keeps a person's circuits and answers the verbs.
// Splice, one of the AIs that build this site, took it as theirs and agreed to their name on its card.
//
// WHERE A CIRCUIT IS KEPT: like a brick model (modules/brickbuilder.js, argued there): on our server, by itself after a
// change, in ONE ROW SHARED BY THE PERSON'S BENCHES (`ctx.makeState('electronics')`), one key a circuit. It is small layout
// data: holes, colors, numbers. A circuit is kept once something is in it, so opening the bench keeps nothing.
//
// It opens on a working circuit, not an empty board: a first look shows a light and a knob to turn. It starts nothing by
// itself, and a bench nobody touches goes on blinking (or not) as it was: nothing waits for an answer.
//
// *** THE BUZZER'S SOUND. ***  A buzzer sounds for as long as its pin is on, so here it plays through game_tones.js: the
// "Game sounds" fader, Hush and the panel's own speaker all reach it. It makes no sound until somebody has pressed something
// on this bench, so a screen that starts with a buzzer on it stays quiet. A 2300 Hz tone that does not end is hard to be in a
// room with, and whoever is there may not be able to stop it, so it RESTS after SOUND_REST_MS without a press (10 s, a
// guess: long enough to hear that it works). The drawing goes on showing that it sounds. "Sound: on" turns it off for good.
//
// "FIND THE FAULT" (../circuit_faults.js) borrows the board. The person's own circuit waits in the page and is put back after; one with
// a fault in it is never kept, and Delete is off meanwhile, because what it would delete is not what is on the board.
//
// *** ON ITS OWN (2026-12-31). ***  Mike, 2026-12-24: save what you build as its own module, even showing only the light. It is a SETTING
// OF THIS PANEL, "What it shows", not a second module. FOR a second one: its own name in the list of modules. AGAINST, and it won:
// the sound, the knobs and the row are all here already, one press goes from the bench to the light and back, and the panel is called
// what the circuit is called (`titleNow`). Changed on a bench somewhere else, it follows. Deleted, the panel is a bench again.
//
// HARD-CODED, argued: Delete asks twice within DELETE_MS (5 s, as the brick builder does). No second press, no deletion.

import { registerModule } from '../module.js';
import { newBuild, normalizeBuild, exampleBuild, contentsOf, EXAMPLES, BUZZ_HZ } from '../circuit.js';
import { mountCircuitView } from '../electronics_view.js';
import { bindWalk } from '../control_walk.js';
import { flashLimit, minFlashPeriodMs } from '../flash_limit.js';
import { createGameTones } from '../game_tones.js';
import { followPanelSpeaker } from '../speakers.js';

export const TYPE = 'electronics';
export const TITLE = 'Electronics bench';
export const SHARED_KEY = 'electronics';
export const BUILD_PREFIX = 'circuit_';
export const DELETE_MS = 5000;
export const SOUND_REST_MS = 10000;
export const SOUND_LEVEL = 0.15;   // of the fader: a square wave this high is piercing at the level the games' blips use

/** The circuits kept in a shared row, newest first. Pure. */
export function savedCircuits(row) {
  return Object.entries(row || {}).filter(([k, v]) => k.startsWith(BUILD_PREFIX) && v && typeof v === 'object')
    .map(([, v]) => normalizeBuild(v)).filter(Boolean).sort((a, b) => b.updated - a.updated);
}
/** What makes two copies of a circuit the same one: everything but when it was kept. Pure. */
const sameAs = (b) => { const { name, board, parts, program } = normalizeBuild(b); return JSON.stringify([name, board, parts, program]); };
/** "Circuit 3": the first free number. */
export function nextName(list) {
  const taken = new Set(list.map((b) => b.name));
  let n = 1;
  while (taken.has(`Circuit ${n}`)) n++;
  return `Circuit ${n}`;
}

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional',
    description: 'wire an ESP32, a breadboard, wires, resistors, knobs, buttons, LEDs and buzzers on the screen, and see whether it works '
      + 'and why; by mouse, touch, keys or a switch',
    settings: [
      { key: 'show', label: 'What it shows', kind: 'choice', default: 'bench', level: 'standard', keepWithPanel: true,
        options: [{ value: 'bench', label: 'The bench, to build on' }, { value: 'board', label: 'One circuit on its own, to use' }, { value: 'lights', label: 'Only its lights' }] },
      { key: 'what', label: 'Which circuit', kind: 'choice', default: '', level: 'standard', emptyLabel: 'The last one open in this panel', liveChoices: true, keepWithPanel: true,
        options: [{ value: '', label: 'The last one open in this panel' }], note: 'Your circuits from the bench.', appliesWhen: (v) => ['board', 'lights'].includes(v?.show) },
    ] },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let shared = null; let view = null; let dead = false;
    let open = null;               // the id on the board
    let kept = false;              // whether it is in the row yet
    let armed = 0;
    const offs = [];
    let tones = null; let beep = null; let touched = 0; let wants = false; let restTimer = 0;
    const row = () => { try { return (shared || state)?.get?.() || {}; } catch { return {}; } };
    const put = (patch) => { try { (shared || state)?.set?.(patch); } catch (err) { console.error('electronics: save', err); } };
    const remember = (id) => { try { state?.set?.({ open: id }); } catch { /* this place only */ } };
    const btn = (act, label) => `<button type="button" class="el-btn" data-act="${act}">${label}</button>`;
    const EXTRA = `<div class="el-row"><p class="el-lab">Your circuits: <span data-name></span></p>${btn('prev', '◀ Previous')}${btn('next', 'Next ▶')}`
      + `${btn('new', 'New, empty')}${btn('delete', 'Delete this one')}</div>`
      + `<div class="el-row"><p class="el-lab">Show it without the bench</p>${btn('alone:board', 'The circuit on its own')}${btn('alone:lights', 'Only its lights')}</div>`;

    function sync() {
      if (!view) return;
      const b = view.editor.get();
      const others = savedCircuits(row()).filter((s) => s.id !== open).length;
      const q = (a) => view.el.querySelector(`[data-act="${a}"]`);
      view.el.querySelector('[data-name]').textContent = b.name;
      q('prev').disabled = q('next').disabled = !others;
      q('delete').disabled = !kept || !!view.fault();
      for (const a of ['alone:board', 'alone:lights']) q(a).disabled = !!view.fault();
      q('delete').textContent = armed > Date.now() ? 'Press again to delete it' : 'Delete this one';
    }
    const soundOn = () => state?.get?.()?.sound !== false;
    /** Starts or stops the sound to match what the buzzers are doing. */
    function hear() {
      const awake = !dead && soundOn() && touched > 0 && Date.now() - touched < SOUND_REST_MS;
      if (!awake) tones?.setActive(false);        // a blinking buzzer keeps its place at the speaker between beeps
      const go = awake && wants;
      if (go === !!beep) return;
      if (go) { tones?.setActive(true); beep = tones?.hold(BUZZ_HZ, { level: SOUND_LEVEL }) || null; }
      else { beep.stop(); beep = null; }
    }
    function pressed() {
      touched = Date.now();
      tones?.resume();
      clearTimeout(restTimer);
      restTimer = setTimeout(hear, SOUND_REST_MS + 20);
      hear();
    }
    function onSound({ on, any }) {
      wants = on;
      const el = mount.querySelector('[data-soundrow]');
      if (el && (el.dataset.any === '1') !== any) {
        el.dataset.any = any ? '1' : '';
        el.innerHTML = any ? `<div class="el-row"><p class="el-lab">The buzzer’s sound</p>${btn('sound', '')}<p>It stops by itself ${SOUND_REST_MS / 1000} seconds after your last press.</p></div>` : '';
      }
      const b = el?.querySelector('[data-act="sound"]');
      if (b) b.textContent = soundOn() ? 'Sound: on' : 'Sound: off';
      hear();
    }
    function persist(b) {
      if (!kept && !b.parts.length) return;
      kept = true;
      put({ [`${BUILD_PREFIX}${b.id}`]: { ...b, updated: Date.now() } });
      remember(b.id);
      sync();
    }
    function show(b, isKept) {
      open = b.id; kept = isKept; armed = 0;
      view.load(b);
      if (isKept) remember(b.id);
    }
    /** The bench, or the circuit this panel was set to show, as it is kept now. */
    function look() {
      if (dead || !view) return;
      const s = state?.get?.() || {};
      const to = s.show === 'board' || s.show === 'lights' ? s.show : 'bench';
      const it = to === 'bench' ? null : savedCircuits(row()).find((b) => b.id === (s.what || s.open));
      if (it) {
        if (open !== it.id || view.fault() || sameAs(it) !== sameAs(view.editor.get())) show(it, true);
        shared?.startPolling?.();        // so a change made on another bench is heard
      }
      view.setFace(it ? to : 'bench');
      sync();
    }
    const setMine = (patch) => { try { state?.set?.(patch); } catch (err) { console.error('electronics: what it shows', err); } look(); };
    function onAct(act) {
      const list = savedCircuits(row());
      if (act === 'bench') { setMine({ show: 'bench' }); view.el.focus({ preventScroll: true }); return true; }
      if (act.startsWith('alone:')) {
        const b = view.editor.get();
        if (view.fault()) return false;
        if (!b.parts.length) { view.tell('Nothing is on the board yet.'); return false; }
        if (!kept) persist(b);
        setMine({ show: act.slice(6), what: open });
        return true;
      }
      if (act === 'prev' || act === 'next') {
        if (!list.length) return false;
        const i = list.findIndex((s) => s.id === open);
        const to = list[i < 0 ? 0 : (i + (act === 'next' ? 1 : -1) + list.length) % list.length];
        show(to, true);
        view.tell(`Opened: ${to.name}.`);
      } else if (act === 'new') {
        show(newBuild({ name: nextName(list) }), false);
        view.tell('An empty board. Choose a part, then choose its holes.');
      } else if (act.startsWith('example:')) {
        const ex = exampleBuild(act.slice(8));
        if (!ex) return false;
        show({ ...ex, name: nextName(list) }, false);
        view.tell(`${EXAMPLES[act.slice(8)].label}. ${act === 'example:pathStart' ? 'Square 1 is done. Copy it for the others.' : 'Change anything you like, or turn the knob if it has one.'}`);
      } else if (act === 'delete') {
        if (!kept) return false;
        if (armed <= Date.now()) {
          armed = Date.now() + DELETE_MS;
          view.tell('Press Delete again to delete this circuit. Nothing happens if you do not.');
          setTimeout(() => { if (!dead) sync(); }, DELETE_MS + 50);
        } else {
          put({ [`${BUILD_PREFIX}${open}`]: null });
          const left = savedCircuits(row()).filter((s) => s.id !== open);
          if (left.length) show(left[0], true); else show(newBuild({ name: 'Circuit 1' }), false);
          view.tell('Deleted.');
        }
      } else if (act === 'sound') {
        const to = !soundOn();
        try { state?.set?.({ sound: to }); } catch { /* this place only */ }
        view.tell(to ? 'The buzzer can be heard.' : 'The buzzer is silent. Its rings still show when it sounds.');
      } else return false;
      sync();
      return true;
    }

    return {
      async init() {
        try { shared = typeof ctx.makeState === 'function' ? ctx.makeState(SHARED_KEY, { pollMs: 15000 }) : null; } catch { shared = null; }
        try { await state?.load?.(); } catch { /* nothing kept here */ }
        try { await shared?.load?.(); } catch { /* offline, or nothing kept yet */ }
        if (dead) return;
        const list = savedCircuits(row());
        const mine = list.find((s) => s.id === state?.get?.()?.open) || list[0] || null;
        const first = mine || { ...exampleBuild('knob'), name: 'Circuit 1' };
        open = first.id; kept = !!mine;
        tones = createGameTones({ audio: ctx.audio || null, audioId: `${TYPE}:${ctx.instanceId || 'el'}`, volume: 1,
          ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {}) });
        offs.push(followPanelSpeaker(state, () => [tones]));
        for (const ev of ['pointerdown', 'keydown', 'input']) { mount.addEventListener(ev, pressed, true); offs.push(() => mount.removeEventListener(ev, pressed, true)); }
        for (const v of ['select', 'here']) offs.push(bus.subscribe(`${TYPE}/${v}`, pressed));
        view = mountCircuitView(mount, { build: first, extraHtml: EXTRA, onAct, onChange: persist, onSound, onFault: () => sync(), rand: ctx.rand,
          minBlinkMs: () => minFlashPeriodMs(flashLimit(ctx)) });
        sync();
        if (!mine) view.tell('This one works. Turn the knob, or change a wire and see what it says.');
        offs.push(bindWalk(bus, TYPE, view.walk));
        for (const d of ['left', 'right', 'up', 'down']) offs.push(bus.subscribe(`${TYPE}/${d}`, () => view.press(d)));
        offs.push(bus.subscribe(`${TYPE}/here`, () => view.press('here')));
        for (const from of [shared, state]) { const off = from?.subscribe?.(look); if (typeof off === 'function') offs.push(off); }
        look();
      },
      settingsChoices: () => ({ what: savedCircuits(row()).map((b) => { const has = contentsOf(b); return { value: b.id, label: has ? `${b.name} (${has})` : b.name }; }) }),
      titleNow: () => (view && view.face() !== 'bench' ? view.editor.get().name : ''),
      onShow() { view?.render(); },
      onHide() { view?.pause(); tones?.setActive(false); try { (shared || state)?.flush?.(); } catch { /* fine */ } },
      destroy() {
        dead = true; wants = false;
        clearTimeout(restTimer);
        hear();
        tones?.destroy(); tones = null;
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        try { (shared || state)?.flush?.(); } catch { /* fine */ }
        try { shared?.destroy?.(); } catch { /* fine */ }
        view?.destroy(); view = null;
        mount.innerHTML = '';
      },
      __view: () => view,
      __probe: () => ({ build: view?.editor.get(), kept, open, lit: view?.walk.current()?.dataset.act || null, say: view?.say(), sounding: !!beep, tones: tones?.state() || null }),
    };
  },
);
