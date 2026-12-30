// modules/drum_pads.js — DRUM PADS: SIXTEEN BUTTONS, AND ANY SOUND ON ANY OF THEM (row 2.876, 2026-12-27).
//
// Mike, 2026-12-27, asked for a sampler to build drum kits with, and for keys "set up to make different sounds, like a sampler. Use the
// number pad."
//
// Press a pad and it plays: by touch, with the number pad, with any key given to it, or with one switch. "Change the pads" opens a
// second part, where a press on a pad also chooses it: another sound, a recording, a sound file, higher or lower, louder or quieter, its key.
//
// CHANGING A READY-MADE KIT MAKES A COPY, kept at once under a name of its own, and each later change is kept as it is made. FOR a Save
// button, as the Synth bench has: nothing is kept by accident. AGAINST, and it decides it: a recording is hard to make again, and Undo
// takes back a change. The kits are in the same shared row as the sounds (sound_names.js), so a song or a phrase can ask for one by name.
//
// RECORDINGS STAY ON THIS DEVICE (board_sounds.js's store, in a place of its own, never on our server). On another device the kit is
// there and those pads say their sound is not. AGAINST: a kit should follow its owner. That needs their Nimrod folder, which the boards use
// and this does not yet.
//
// A pad sounds when it goes down and not when it comes up. Waiting for the click would make a drum late.

import { registerModule } from '../module.js';
import { PADS, HITS, READY_KITS, KIT_PREFIX, TUNE_MAX, LEVEL_STEP, readyKit, normalizeKit, isFull, keyOf, padOfNote, keyAllowed, sayKey, withPad, refill, noteName, createClips } from '../drum_kits.js';
import { SHARED_KEY, DEFAULT_KIT, savedKits, savedSounds, kitNamed, soundNamed, playKit } from '../sound_names.js';
import { INSTRUMENTS, readyName } from '../instruments.js';
import { createBoardSounds, createWordRecorder } from '../board_sounds.js';
import { openSoundDialog } from '../sound_dialog.js';
import { createMidiPlay } from '../midi_in.js';
import { createSynthSpeaker } from '../synth_speaker.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { confirmInPlace, promptInPlace } from '../ask_in_place.js';
import { esc } from '../esc.js';

export const TYPE = 'drum_pads';
export const TITLE = 'Drum pads';
export const VOICE = Object.freeze({ play: 'play', stop: 'pause', hit: 'launch' });
export const STEP_MS = 350;              // between pads in "Hear the kit": time to tell one from the next, and under six seconds for them all
const GLOW_MS = 150;
const UNDO_MAX = 30;
const SOUND_DB = 'nimrod-pad-sounds';

const STYLE_ID = 'drum-pads-style';
const CSS = `
.dp{box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:.5rem;display:flex;flex-direction:column;gap:.5rem;color:var(--text);font-family:var(--font);outline:none}
.dp *{box-sizing:border-box}
.dp p,.dp h4{margin:0}
.dp:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.dp .is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.dp .n-btn[aria-pressed="true"]{border-width:4px;border-color:var(--text-strong, currentColor)}
.dp-pads{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.4rem;flex:1 0 auto;min-height:16rem;max-width:44rem;width:100%}
.dp-pad{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.15rem;min-height:3.6rem;padding:.2rem;border:2px solid var(--see-line,var(--border, currentColor));border-radius:.6rem;
  background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:var(--text);font:inherit;cursor:pointer;touch-action:none;overflow-wrap:anywhere;user-select:none}
.dp-pad b{font-weight:700;line-height:1.15}
.dp-pad small{font-size:.8rem}
.dp-pad.is-empty{border-style:dashed}
.dp-pad.is-chosen{border-width:5px;border-color:var(--text-strong, currentColor)}
.dp-pad.is-on{background:var(--text-strong, currentColor);color:var(--surface);text-shadow:none}
.dp-say{min-height:1.4em}
.dp-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.dp-row h4{flex-basis:100%;font-size:1rem;color:var(--text-strong, var(--text))}
.dp summary{min-height:44px;padding:.6rem 0;font-weight:700;cursor:pointer}
`;
const ORDER = [12, 13, 14, 15, 8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3];   // the bottom row is the first, as on a pad controller

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', routesSound: true, voice: VOICE,
    description: 'sixteen pads that each play a sound: drums, junk, notes, a recording or a sound file, by touch, the number pad, other keys or a switch' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let shared = null; let root = null; let walk = null; let speaker = null; let midi = null; let clips = null; let sounds = null; let dialog = null; let dead = false;
    let name = DEFAULT_KIT; let kit = readyKit('drums');
    let changing = false; let chosen = 0; let learning = false; let last = 0;
    let said = ''; let drawn = ''; let allTimer = 0; let skipClick = false; let undo = [];
    let putting = false; let later = false; let tones = '';      // our own change is being kept; another panel's waits for a question to be answered; the sounds on the pads, as they were when the speaker took them
    const glows = new Map(); const offs = [];
    const row = () => { try { return (shared || state)?.get?.() || {}; } catch { return {}; } };
    const mine = () => savedKits(row());
    const $ = (q) => root.querySelector(q);
    const tell = (t) => { said = t; if (root) $('[data-say]').textContent = t; };
    const btn = (act, label, extra = '') => `<button type="button" class="n-btn is-tool" data-act="${act}" data-walk-key="${act}"${extra}>${label}</button>`;
    const put = (patch) => { putting = true; try { (shared || state)?.set?.(patch); return true; } catch (err) { console.error('drum pads: keep', err); tell('It could not be kept.'); return false; } finally { putting = false; } };
    const tonesNow = () => JSON.stringify(kit.pads.map((p) => (p?.tone ? soundNamed(p.tone, row()) : null)));
    const remember = () => { try { state?.set?.({ kit: name }); } catch { /* this place only */ } };
    const padSays = (i) => (isFull(kit.pads[i]) ? kit.pads[i].name : 'Empty');
    const missing = (p) => !!p?.file && !clips.get(p.file);

    function padHtml(i) {
      const p = kit.pads[i]; const key = sayKey(keyOf(kit, i));
      return `<button type="button" class="dp-pad${isFull(p) ? '' : ' is-empty'}${changing && i === chosen ? ' is-chosen' : ''}" data-act="pad:${i}" data-pad="${i}" data-walk-key="pad:${i}"${changing ? ` aria-pressed="${i === chosen}"` : ''}>`
        + `<b>${esc(padSays(i))}</b><small>${missing(p) ? 'Not on this device' : esc(key)}</small></button>`;
    }
    function changeHtml() {
      const p = kit.pads[chosen]; const full = isFull(p);
      const own = savedSounds(row());
      return `<div class="dp-row" data-walk-section aria-label="Pad ${chosen + 1}"><h4>Pad ${chosen + 1}: ${esc(padSays(chosen))}</h4>`
        + (full ? `${btn('lower', 'Lower')}${btn('higher', 'Higher')}<span>${p.tone ? noteName(p.midi + p.tune) : p.tune ? `${p.tune > 0 ? 'Higher' : 'Lower'} by ${Math.abs(p.tune)}` : 'As it was made'}</span>`
          + `${btn('quieter', 'Quieter')}${btn('louder', 'Louder')}<span>${Math.round(p.level * 100)}%</span>${btn('padname', 'Rename')}${btn('clear', 'Empty it')}` : '')
        + `${btn('key', learning ? 'Press a key now' : `Key: ${esc(sayKey(keyOf(kit, chosen))) || 'none'}`, ` aria-pressed="${learning}"`)}${undo.length ? btn('undo', 'Undo') : ''}</div>`
        + `<div class="dp-row" data-walk-section aria-label="Your own sound"><h4>Put a sound on it</h4>${btn('record', 'Record one')}${btn('file', 'Use a sound file')}</div>`
        + `<details data-walk-section><summary>Drums and junk</summary><div class="dp-row">${Object.entries(HITS).map(([k, n]) => btn(`hit:${k}`, n)).join('')}</div></details>`
        + `<details data-walk-section><summary>A note of an instrument</summary><div class="dp-row">${INSTRUMENTS.map((k) => btn(`tone:ready:${k}`, readyName(k))).join('')}${own.map((s) => btn(`tone:mine:${s.id}`, esc(s.name))).join('')}</div></details>`;
    }
    function draw() {
      if (dead || !root) return;
      const list = mine(); const isMine = list.some((k) => k.id === kit.id);
      const pads = ORDER.map(padHtml).join('');
      const pick = (key, label) => btn(`kit:${key}`, esc(label), ` aria-pressed="${name === `kit:${key}`}"`);
      const html = `<div class="dp-row" data-walk-section aria-label="This kit">${btn('hear', allTimer ? 'Stop' : 'Hear the kit')}${btn('change', changing ? 'Done changing' : 'Change the pads', ` aria-pressed="${changing}"`)}</div>`
        + (changing ? changeHtml() : '')
        + `<div class="dp-row" data-walk-section aria-label="Kits"><h4>Kits</h4>${Object.entries(READY_KITS).map(([k, v]) => pick(k, v.name)).join('')}${list.map((k) => pick(k.id, k.name)).join('')}</div>`
        + `<div class="dp-row" data-walk-section aria-label="MIDI">${midi.html(btn)}</div>`
        + (isMine ? `<div class="dp-row" data-walk-section aria-label="${esc(kit.name)}">${btn('kitname', 'Rename this kit')}${btn('delete', 'Delete this kit')}</div>` : '');
      if (pads + html === drawn) return;
      drawn = pads + html;
      const had = root.ownerDocument.activeElement?.closest?.('[data-act]')?.dataset.act;
      const open = new Set([...root.querySelectorAll('details[open] > summary')].map((s) => s.textContent));
      $('[data-pads]').innerHTML = pads; $('[data-page]').innerHTML = html;
      for (const s of root.querySelectorAll('summary')) if (open.has(s.textContent)) s.parentElement.open = true;
      if (had && !root.contains(root.ownerDocument.activeElement)) (root.querySelector(`[data-act="${root.ownerDocument.defaultView.CSS.escape(had)}"]`) || root).focus({ preventScroll: true });
    }

    async function loadClips() {
      const files = [...new Set(kit.pads.filter((p) => p?.file).map((p) => p.file))];
      await Promise.all(files.map((f) => clips.load(f)));
      if (!dead) draw();
    }
    function show(next, key) {
      kit = next; name = `kit:${key}`; tones = tonesNow();
      speaker?.rewire(); remember(); draw(); loadClips();
    }
    function glow(i) {
      const el = $(`[data-pad="${i}"]`);
      el?.classList.add('is-on'); clearTimeout(glows.get(i));
      glows.set(i, setTimeout(() => { if (!dead) $(`[data-pad="${i}"]`)?.classList.remove('is-on'); }, GLOW_MS));
    }
    function hit(i, level = 1) {
      last = i;
      const p = kit.pads[i];
      if (changing && chosen !== i) { chosen = i; learning = false; draw(); }
      glow(i);
      if (!isFull(p)) { tell(changing ? `Pad ${i + 1} is empty. Put a sound on it.` : `Pad ${i + 1} is empty. "Change the pads" puts a sound on it.`); return false; }
      if (missing(p)) { tell(`The sound of ${p.name} is not on this device.`); return false; }
      return !!speaker.play(null, null, { hit: `pad${i + 1}`, level });
    }
    function stopAll() { clearTimeout(allTimer); allTimer = 0; draw(); }
    function hearAll(i = 0) {
      while (i < PADS && (!isFull(kit.pads[i]) || missing(kit.pads[i]))) i += 1;
      if (i >= PADS) { stopAll(); return; }
      glow(i); speaker.play(null, null, { hit: `pad${i + 1}` });
      tell(kit.pads[i].name);
      allTimer = setTimeout(() => hearAll(i + 1), STEP_MS);
      draw();
    }

    function newName() {
      const taken = new Set(mine().map((k) => k.name));
      let n = 1;
      while (taken.has(`My kit ${n}`)) n += 1;
      return `My kit ${n}`;
    }
    /** Every change comes through here: it is kept, and Undo has the one before. */
    function change(next, words, { play = false } = {}) {
      const isMine = mine().some((k) => k.id === kit.id);
      undo = [...undo, { kit, name }].slice(-UNDO_MAX);
      const kept = normalizeKit({ ...next, ...(isMine ? {} : { id: null, name: newName() }), updated: Date.now() });
      if (!put({ [`${KIT_PREFIX}${kept.id}`]: kept })) return false;
      show(kept, kept.id);
      tell(isMine ? words : `${words} Kept as ${kept.name}.`);
      if (play) hit(chosen);
      return true;
    }
    function takeBack() {
      const was = undo.pop();
      if (!was) return false;
      const isReady = Object.hasOwn(READY_KITS, was.name.slice(4));
      if (isReady) put({ [`${KIT_PREFIX}${kit.id}`]: null }); else put({ [`${KIT_PREFIX}${was.kit.id}`]: was.kit });   // back to a ready-made kit: the copy goes
      show(was.kit, was.name.slice(4)); tell('Taken back.');
      return true;
    }
    const setPad = (to, words, o) => change(withPad(kit, chosen, to), words, o);
    function turn(k, by) {
      const p = kit.pads[chosen];
      if (!isFull(p)) return false;
      const to = k === 'tune' ? p.tune + by : Math.round((p.level + by) * 100) / 100;
      if (k === 'tune' ? Math.abs(to) > TUNE_MAX : to < LEVEL_STEP / 2 || to > 1) { tell('That is as far as it goes.'); return false; }
      return setPad({ [k]: to }, k === 'tune' ? (by > 0 ? 'Higher.' : 'Lower.') : `${Math.round(to * 100)}%.`, { play: true });
    }
    function fromPerson(mode) {
      dialog?.close();
      const at = chosen; const of = kit.id;
      stopAll(); speaker.hush();                    // so it does not record the kit
      dialog = openSoundDialog({ word: `Pad ${at + 1}`, mode, sounds, doc: mount.ownerDocument,
        recorder: ctx.wordRecorder || (() => createWordRecorder({ micOwner: ctx.micOwner || null })),
        words: { whose: () => 'Make a sound: tap a cup, clap, or say something. It stays on this device. Nothing is kept until you press Keep.',
          tooBig: 'That file is too big for a pad. A short sound is what fits.' },
        onKept: async (r) => {
          await clips.load(r.file);
          if (dead || kit.id !== of) return;
          if (!clips.get(r.file)) { tell('That sound could not be read. Try another file.'); return; }
          chosen = at;
          setPad(refill(kit.pads[at], { name: mode === 'file' ? 'Sound file' : 'Recording', file: r.file, from: r.from }), 'It is on the pad.', { play: true });
        } });
      return true;
    }
    /** The row was changed in another panel. Every change made here is kept as it is made, so there is nothing unsaved to lose; Undo goes back to the kit as it was before the other panel's. */
    function heard() {
      if (dead || putting) return;                   // ours: whoever made it shows it
      if (root.querySelector('.aip')) { later = true; return; }      // drawing now would take away the question somebody is answering
      const now = kitNamed(name, row());             // one that was deleted there stays until another is picked
      if (now && !Object.hasOwn(READY_KITS, name.slice(4)) && JSON.stringify(now) !== JSON.stringify(kit)) { undo = [...undo, { kit, name }].slice(-UNDO_MAX); show(now, now.id); return; }
      const t = tonesNow(); if (t !== tones) { tones = t; speaker?.rewire(); }      // a sound of the Synth bench that is on a pad
      draw();
    }
    const catchUp = () => { if (later && !dead) { later = false; heard(); } };
    async function ask(act, el) {
      const of = kit.id;
      if (act === 'delete') {
        const yes = await confirmInPlace(el, { lines: [`Delete ${kit.name}?`], yes: 'Delete it' });
        catchUp();
        if (dead || !yes || kit.id !== of) return;
        const was = kit.name;
        put({ [`${KIT_PREFIX}${of}`]: null }); undo = [];
        show(readyKit('drums'), 'drums'); tell(`${was} is deleted.`);
        return;
      }
      const isPad = act === 'padname'; const at = chosen;
      const to = await promptInPlace(el, { label: 'What is it called?', value: isPad ? kit.pads[at].name : kit.name, maxLength: isPad ? 24 : 40 });
      catchUp();                                      // so a new name goes on the kit as it is now
      if (dead || !to || kit.id !== of) return;
      change(isPad ? withPad(kit, at, { name: to }) : { ...kit, name: to }, `It is called ${to}.`);
    }

    function press(act, el = null) {
      if (dead) return false;
      const [verb, arg] = act.split(/:(.*)/);
      const was = allTimer;
      if (was) stopAll();
      if (verb === 'pad') return hit(Number(arg));
      if (act === 'note') return hit(last);
      if (act === 'midi') { midi.press(); return true; }
      if (act === 'hear') { if (was) tell('Stopped.'); else hearAll(); return true; }
      if (act === 'change') { changing = !changing; learning = false; draw(); tell(changing ? 'Press a pad to choose it.' : 'Press a pad.'); return true; }
      if (verb === 'kit') { const k = kitNamed(act, row()); if (!k) return false; undo = []; show(k, arg); tell(`${k.name}.`); return true; }
      if (act === 'kitname' || act === 'delete') { ask(act, el || root).catch((err) => console.error('drum pads: asking', err)); return true; }
      if (!changing) return false;
      if (act === 'padname') { ask(act, el || root).catch((err) => console.error('drum pads: asking', err)); return true; }
      if (act === 'undo') return takeBack();
      if (act === 'key') { learning = !learning; draw(); tell(learning ? 'Press the key for this pad, or a MIDI pad. Escape leaves it as it is.' : 'The key is as it was.'); return true; }
      if (act === 'record' || act === 'file') return fromPerson(act);
      if (act === 'clear') return setPad(null, 'It is empty.');
      if (act === 'higher' || act === 'lower') return turn('tune', act === 'higher' ? 1 : -1);
      if (act === 'louder' || act === 'quieter') return turn('level', act === 'louder' ? LEVEL_STEP : -LEVEL_STEP);
      if (verb === 'hit' && Object.hasOwn(HITS, arg)) return setPad(refill(kit.pads[chosen], { name: HITS[arg], hit: arg }), `${HITS[arg]}.`, { play: true });
      const s = verb === 'tone' ? soundNamed(arg, row()) : null;
      return !!s && setPad(refill(kit.pads[chosen], { name: s.name, tone: arg, midi: kit.pads[chosen]?.midi ?? 60 }), `${s.name}.`, { play: true });
    }
    /** A note from a MIDI device: the pad it is for, or, when a pad is waiting for a key, the one that will play it from now on. */
    function onMidi(note, level) {
      if (learning) { learning = false; setPad({ note }, `${noteName(note)} on the MIDI device plays this pad.`); return null; }
      if (allTimer) stopAll();
      const i = padOfNote(kit, note);
      if (i >= 0) hit(i, level); else tell(`Nothing is on ${noteName(note)}. To use it, choose a pad in "Change the pads", press Key, and play it.`);
      return null;                                    // a hit ends by itself
    }
    function onKey(e) {
      if (e.target.tagName === 'INPUT' || e.altKey || e.ctrlKey || e.metaKey) return;
      if (learning) {
        if (e.code === 'Tab') return;
        if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); learning = false; draw(); tell('The key is as it was.'); return; }
        if (!keyAllowed(e.code)) { if (!/^(Enter|Space)$/.test(e.code)) tell('That key has another job. Try a letter, a number, or the number pad.'); return; }
        e.preventDefault(); e.stopPropagation(); learning = false;
        setPad({ key: e.code }, `${sayKey(e.code)} plays this pad.`);
        return;
      }
      const i = kit.pads.findIndex((_, k) => keyOf(kit, k) === e.code);
      if (i < 0) return;
      e.preventDefault(); e.stopPropagation();        // the number pad's Enter would press the button that has the focus
      if (!e.repeat) press(`pad:${i}`);
    }
    function hush() { if (allTimer) stopAll(); speaker?.hush(); }

    return {
      async init() {
        try { shared = typeof ctx.makeState === 'function' ? ctx.makeState(SHARED_KEY, { pollMs: 15000 }) : null; } catch { shared = null; }
        try { await state?.load?.(); } catch { /* nothing kept here */ }
        try { await shared?.load?.(); } catch { /* offline, or nothing kept yet */ }
        if (dead) return;
        const doc = mount.ownerDocument;
        if (!doc.getElementById(STYLE_ID)) { const el = doc.createElement('style'); el.id = STYLE_ID; el.textContent = CSS; doc.head.append(el); }
        sounds = ctx.padSounds || createBoardSounds({ dbName: SOUND_DB, folder: false });
        clips = createClips({ sounds });
        const was = kitNamed(state?.get?.()?.kit, row());
        if (was) { name = state.get().kit; kit = was; }
        tones = tonesNow();
        mount.innerHTML = `<div class="dp" tabindex="0" role="group" aria-label="${TITLE}"><div class="dp-pads" data-pads data-walk-section role="group" aria-label="Pads"></div>`
          + '<p class="dp-say" data-say role="status" aria-live="polite"></p><div data-page style="display:contents"></div></div>';
        root = mount.firstElementChild;
        speaker = createSynthSpeaker({ ctx, id: `${TYPE}:${ctx.instanceId || 'dp'}`, make: () => playKit(kit, row(), { clip: clips.get }), tell, busy: () => !!allTimer });
        midi = createMidiPlay({ state, tell, draw, onNote: onMidi, ...(ctx.midi ? { midi: ctx.midi } : {}) });
        walk = createControlWalk(root, { selector: 'button, summary', sections: '[data-walk-section]', keep: true });
        const down = (e) => {
          skipClick = false;
          if (e.button > 0) return;
          try { root.focus({ preventScroll: true }); } catch { /* fine */ }
          const pad = e.target.closest?.('[data-pad]');
          if (pad) { skipClick = true; press(`pad:${pad.dataset.pad}`); }
        };
        const click = (e) => {
          const b = e.target.closest?.('[data-act]');
          if (skipClick && e.isTrusted && e.detail > 0) { skipClick = false; return; }      // the end of a finger's own press, which has played
          if (b) press(b.dataset.act, b);
        };
        root.addEventListener('pointerdown', down); root.addEventListener('click', click); root.addEventListener('keydown', onKey);
        draw(); loadClips();
        tell('Press a pad, or use the number pad.');
        midi.start();
        offs.push(bindWalk(bus, TYPE, walk));
        offs.push(bus.subscribe(`${TYPE}/note`, () => press('note')));
        offs.push(bus.subscribe(`${TYPE}/hear`, () => { if (!allTimer) press('hear'); }));
        offs.push(bus.subscribe(`${TYPE}/stop`, hush));
        try { shared?.startPolling?.(); } catch (err) { console.error('drum pads: hearing of new sounds', err); }      // only a handle that polls hears of another panel's changes, as in songs.js
        const off = shared?.subscribe?.(heard);
        if (typeof off === 'function') offs.push(off);
      },
      onShow() { midi?.show(true); draw(); },
      onHide() { midi?.show(false); dialog?.close(); learning = false; hush(); for (const s of [shared, state]) { try { s?.flush?.(); } catch { /* fine */ } } },
      destroy() {
        dialog?.close(); hush(); dead = true;
        for (const t of glows.values()) clearTimeout(t);
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        for (const s of [shared, state]) { try { s?.flush?.(); } catch { /* fine */ } }
        try { shared?.destroy?.(); } catch { /* fine */ }
        midi?.destroy(); walk?.destroy(); speaker?.destroy(); speaker = null; root = null;
        mount.innerHTML = '';
      },
      __press: press,
      __walk: () => walk,
      __probe: () => ({ name, kit, chosen, changing, learning, said, all: !!allTimer, sounding: speaker?.sounding() || 0, tones: speaker?.state() || null, clips }),
    };
  },
);
