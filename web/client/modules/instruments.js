// modules/instruments.js — INSTRUMENTS: PICK A SOUND, HEAR IT, PLAY IT (row 2.876, 2026-12-27).
//
// Mike, 2026-12-27: "the contact is the one I was thinking of where you can kind of pick the different synths and just like hear them
// out more."
//
// A press on a sound chooses it and plays a few notes of it. Then the keys play it. Three plain knobs change it, and "Keep it" saves the
// result among the person's sounds, which are the Synth bench's: a sound made there is here, and one kept here can be taken apart there.
//
// *** A MODULE OF ITS OWN, and not a second page of the Synth bench. ***  FOR one: a single thing to find. AGAINST, and it decides it: this
// is big buttons and a keyboard, which suits one switch or a small panel, and the bench is a rack of cables. They share the sounds
// (`savedSounds`), the keys (../piano_keys.js) and the speaker (../synth_speaker.js).
//
// *** "KEEP IT GOING" (2026-12-28, Mike: "something you want to kind of be used like a background drone"). ***  It holds the sound down by itself, on
// a speaker of its own, so another sound can be picked and played over it. One at a time. FOR more than one: layers are how drones are made.
// AGAINST, for now: each has to be found and stopped again, and one Stop is easier for whoever is in the room. Stop, Mute, and leaving the
// screen all end it, and so does GOING_MAX_MIN.
//
// "Hear them all" goes through every sound once and ends where it began; Stop stays on the one being heard. It makes no sound until somebody presses something. Off the screen, it is silent.

import { registerModule } from '../module.js';
import { normalizePatch, readySound } from '../synth.js';
import { KINDS, INSTRUMENTS, FEELS, FEEL_MAX, phraseOf, phraseSeconds, feelsOf, cleanFeel, withFeel, knobsMoved, sayFeel, readyName, isHeld, droneKeys } from '../instruments.js';
import { nextName } from './synth.js';
import { SHARED_KEY, SOUND_PREFIX, savedSounds } from '../sound_names.js';
import { createMidiPlay } from '../midi_in.js';
import { createSynthSpeaker } from '../synth_speaker.js';
import { pianoHtml, bindPiano, LETTERS_FIELD } from '../piano_keys.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { esc } from '../esc.js';

export const TYPE = 'instruments';
export const TITLE = 'Instruments';
export const SETTINGS = [LETTERS_FIELD];
export const VOICE = Object.freeze({ play: 'play', stop: 'pause', note: 'launch' });
export const GOING_MAX_MIN = 60;      // a drone nobody stops ends by itself: an hour is a whole visit or a long game, and it does not play on all night. A guess
export const GAP_MS = 700;             // between two sounds in "Hear them all": enough for the last note to die away and be told from the next

const STYLE_ID = 'instruments-style';
const CSS = `
.in{box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:.5rem;display:flex;flex-direction:column;gap:.5rem;color:var(--text);font-family:var(--font);outline:none}
.in *{box-sizing:border-box}
.in p,.in h4{margin:0}
.in:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.in .is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.in .n-btn[aria-pressed="true"]{border-width:4px;border-color:var(--text-strong, currentColor)}
.in-name{font-size:1.4rem;font-weight:700;color:var(--text-strong, var(--text))}
.in-say{min-height:1.4em}
.in-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.in-row h4{flex-basis:100%;font-size:1rem;color:var(--text-strong, var(--text))}
.in-kinds{display:flex;flex-wrap:wrap;gap:.5rem 1.6rem}
.in-feel{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.in-feel span{min-width:9.5em}
`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', routesSound: true, settings: SETTINGS, voice: VOICE,
    description: 'pick an instrument, hear it, and play it from keys, touch, letters or a switch, with three simple controls for how it sounds' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let shared = null; let root = null; let walk = null; let piano = null; let speaker = null; let midi = null; let dead = false;
    let pick = `ready:${INSTRUMENTS[0]}`; let feel = cleanFeel(); let base = readySound(INSTRUMENTS[0]); let now = base;
    let said = ''; let drawn = ''; let allTimer = 0; let allAt = -1; let allFrom = '';
    let under = null; let going = null; let goingTimer = 0;      // the speaker of what is kept going: { key, name, patch }
    const offs = [];
    const row = () => { try { return (shared || state)?.get?.() || {}; } catch { return {}; } };
    const mine = () => savedSounds(row());
    const $ = (q) => root.querySelector(q);
    const tell = (t) => { said = t; if (root) $('[data-say]').textContent = t; };
    const btn = (act, label, extra = '') => `<button type="button" class="n-btn is-tool" data-act="${act}" data-walk-key="${act}"${extra}>${label}</button>`;
    const find = (key) => { const [from, id] = String(key).split(/:(.*)/); return from === 'mine' ? mine().find((s) => s.id === id) || null : INSTRUMENTS.includes(id) ? readySound(id) : null; };
    const keep = () => { try { state?.set?.({ pick, feel }); } catch { /* this place only */ } };

    function draw() {
      if (dead || !root) return;
      const list = mine();
      const one = (key, name) => btn(`pick:${key}`, esc(name), ` aria-pressed="${key === pick}"`);
      const html = `<p class="in-name">${esc(now.name)}</p><div class="in-row" data-walk-section aria-label="Hear it">${btn('hear', 'Hear it')}${btn('all', allTimer ? 'Stop' : 'Hear them all')}${going ? btn('letgo', `Stop ${esc(going.name)}`) : ''}${isHeld(now) && going?.key !== pick ? btn('keepon', going ? 'Keep this one going instead' : 'Keep it going') : ''}</div>`
        + '<div class="in-kinds">' + KINDS.map((k) => `<div class="in-row" data-walk-section aria-label="${k.label}"><h4>${k.label}</h4>${k.keys.map((id) => one(`ready:${id}`, readyName(id))).join('')}</div>`).join('')
        + (list.length ? `<div class="in-row" data-walk-section aria-label="Yours"><h4>Yours</h4>${list.map((s) => one(`mine:${s.id}`, s.name)).join('')}</div>` : '') + '</div>'
        + `<div class="in-row" data-walk-section aria-label="How it sounds"><h4>How it sounds</h4>${feelsOf(base).map((k) => `<div class="in-feel">${btn(`less:${k}`, FEELS[k].less)}${btn(`more:${k}`, FEELS[k].more)}<span>${sayFeel(k, feel[k])}</span></div>`).join('')}`
        + `${Object.values(feel).some(Boolean) ? btn('asmade', 'As it was made') + btn('keep', 'Keep it as mine') : ''}</div>`
        + `<div class="in-row" data-walk-section aria-label="MIDI">${midi.html(btn)}</div>`;
      if (html === drawn) return;
      drawn = html;
      const had = root.ownerDocument.activeElement?.closest?.('[data-act]')?.dataset.act;
      $('[data-page]').innerHTML = html;
      if (had && !root.contains(root.ownerDocument.activeElement)) (root.querySelector(`[data-act="${CSS_ESC(had)}"]`) || root).focus({ preventScroll: true });
    }
    const CSS_ESC = (s) => root.ownerDocument.defaultView.CSS.escape(s);

    /** A few notes of the sound that is chosen. Returns how long they last, in seconds. */
    function hear() {
      const phrase = phraseOf(pick.startsWith('ready:') ? pick.slice(6) : '');
      speaker.rewire();                 // not on top of the last few notes
      for (const [midi, at, long] of phrase) if (!speaker.play(midi, long, { wait: at })) return 0;
      return phraseSeconds(phrase);
    }
    function letGo() { clearTimeout(goingTimer); under?.hush(); going = null; }
    function keepOn() {
      speaker.rewire(); under.hush(); going = { key: pick, name: now.name, patch: normalizePatch(now) };
      const held = droneKeys(pick.startsWith('ready:') ? pick.slice(6) : '').map((k) => under.play(k, GOING_MAX_MIN * 60));
      if (!held.every(Boolean)) { letGo(); draw(); return false; }
      clearTimeout(goingTimer); goingTimer = setTimeout(() => { letGo(); draw(); }, GOING_MAX_MIN * 60000);
      draw(); tell(`${going.name} keeps going. Pick another sound to play over it.`);
      return true;
    }
    function choose(key) {
      const s = find(key);
      if (!s) return false;
      pick = key; base = s; feel = cleanFeel(); now = base;
      speaker.rewire(); keep(); draw();
      return true;
    }
    function stopAll() { clearTimeout(allTimer); allTimer = 0; allAt = -1; draw(); }
    function nextOfAll() {
      allAt += 1;
      const list = INSTRUMENTS;
      if (allAt >= list.length) { stopAll(); choose(allFrom); tell(`That was all of them. Back to ${now.name}.`); return; }
      choose(`ready:${list[allAt]}`);
      tell(`${now.name}. ${allAt + 1} of ${list.length}.`);
      const s = hear();
      if (!s) { stopAll(); return; }
      allTimer = setTimeout(nextOfAll, s * 1000 + GAP_MS);
      draw();
    }
    function turn(k, by) {
      const to = feel[k] + by;
      if (Math.abs(to) > FEEL_MAX) { tell(`${FEELS[k].label}: that is as far as it goes.`); return false; }
      const was = now;
      feel = { ...feel, [k]: to }; now = withFeel(base, feel);
      for (const [name, v] of knobsMoved(was, now)) { speaker.set(name, v); if (going?.key === pick) under.set(name, v); }
      keep(); draw(); tell(`${sayFeel(k, to)}.`);
      if (!speaker.sounding() && going?.key !== pick) hear();  // a knob nobody hears is a knob nobody understands
      return true;
    }
    function keepMine() {
      const patch = normalizePatch({ ...now, id: null, name: nextName(mine()), updated: Date.now() });
      try { (shared || state)?.set?.({ [`${SOUND_PREFIX}${patch.id}`]: patch }); } catch (err) { console.error('instruments: keep', err); tell('It could not be kept.'); return false; }
      choose(`mine:${patch.id}`);
      tell(`Kept as ${patch.name}. The Synth bench has it too, to rename or take apart.`);
      return true;
    }
    function press(act) {
      if (dead) return false;
      const [verb, arg] = act.split(/:(.*)/);
      if (act === 'all' && allTimer) { stopAll(); speaker.rewire(); tell(`Stopped at ${now.name}.`); return true; }
      if (allTimer) stopAll();
      const played = piano.press(act);
      if (played !== undefined) return played;
      if (act === 'all') { allFrom = pick; nextOfAll(); return true; }
      if (act === 'keepon') return keepOn();
      if (act === 'letgo') { const { name } = going || {}; letGo(); draw(); tell(name ? `${name} has stopped.` : ''); return !!name; }
      if (act === 'midi') { midi.press(); return true; }
      if (act === 'hear') return hear() > 0;
      if (verb === 'pick') { if (!choose(arg)) return false; tell(`${now.name}. Play the keys.`); hear(); return true; }
      if (verb === 'less' || verb === 'more') return Object.hasOwn(FEELS, arg) && turn(arg, verb === 'more' ? 1 : -1);
      if (act === 'asmade') { choose(pick); tell('As it was made.'); hear(); return true; }
      return act === 'keep' && keepMine();
    }
    function hush() { if (allTimer) stopAll(); piano?.allUp(); midi?.allUp(); speaker?.hush(); if (going) { letGo(); draw(); } }

    return {
      async init() {
        try { shared = typeof ctx.makeState === 'function' ? ctx.makeState(SHARED_KEY, { pollMs: 15000 }) : null; } catch { shared = null; }
        try { await state?.load?.(); } catch { /* nothing kept here */ }
        try { await shared?.load?.(); } catch { /* offline, or nothing kept yet */ }
        if (dead) return;
        const doc = mount.ownerDocument;
        if (!doc.getElementById(STYLE_ID)) { const el = doc.createElement('style'); el.id = STYLE_ID; el.textContent = CSS; doc.head.append(el); }
        const was = state?.get?.() || {};
        const s = find(was.pick);
        if (s) { pick = was.pick; base = s; feel = cleanFeel(was.feel); now = withFeel(base, feel); }
        mount.innerHTML = `<div class="in" tabindex="0" role="group" aria-label="${TITLE}">${pianoHtml()}<p class="in-say" data-say role="status" aria-live="polite"></p><div data-page style="display:contents"></div></div>`;
        root = mount.firstElementChild;
        speaker = createSynthSpeaker({ ctx, id: `${TYPE}:${ctx.instanceId || 'in'}`, patch: () => now, tell, busy: () => !!allTimer });
        under = createSynthSpeaker({ ctx, id: `${TYPE}:${ctx.instanceId || 'in'}:under`, patch: () => going?.patch || now, tell });
        midi = createMidiPlay({ state, tell, draw, ...(ctx.midi ? { midi: ctx.midi } : {}), onNote: (note, level) => { if (allTimer) stopAll(); return speaker.play(note, null, { level }); } });
        piano = bindPiano(root, { onNote: (midi, seconds) => { if (allTimer) stopAll(); return speaker.play(midi, seconds); }, letters: () => state?.get?.()?.letters !== false, tell });
        walk = createControlWalk(root, { selector: 'button', sections: '[data-walk-section]', keep: true });
        const click = (e) => { const b = e.target.closest?.('[data-act]'); if (!piano.swallow(e) && b) press(b.dataset.act); };
        const down = (e) => { if (!(e.button > 0)) try { root.focus({ preventScroll: true }); } catch { /* fine */ } };
        root.addEventListener('click', click); root.addEventListener('pointerdown', down);
        draw();
        tell('Pick a sound to hear it. Then play the keys.');
        midi.start();
        offs.push(bindWalk(bus, TYPE, walk));
        offs.push(bus.subscribe(`${TYPE}/note`, () => press('note')));
        offs.push(bus.subscribe(`${TYPE}/hear`, () => press('hear')));
        offs.push(bus.subscribe(`${TYPE}/stop`, hush));
        try { shared?.startPolling?.(); } catch (err) { console.error('instruments: hearing of new sounds', err); }      // only a handle that polls hears of another panel's changes, as in songs.js
        const off = shared?.subscribe?.(() => {
          if (dead) return;
          // The one that is chosen was changed or deleted on the bench: the new one, or what is here until another is picked.
          const s2 = pick.startsWith('mine:') ? find(pick) : null;
          if (s2 && JSON.stringify(s2) !== JSON.stringify(base)) { base = s2; now = withFeel(base, feel); speaker.rewire(); }
          draw();
        });
        if (typeof off === 'function') offs.push(off);
      },
      onShow() { midi?.show(true); draw(); },
      onHide() { midi?.show(false); hush(); try { state?.flush?.(); } catch { /* fine */ } },
      destroy() {
        hush(); dead = true;
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        for (const s of [shared, state]) { try { s?.flush?.(); } catch { /* fine */ } }
        try { shared?.destroy?.(); } catch { /* fine */ }
        piano?.destroy(); midi?.destroy(); walk?.destroy(); speaker?.destroy(); under?.destroy(); speaker = null; under = null; root = null;
        mount.innerHTML = '';
      },
      __press: press,
      __walk: () => walk,
      __probe: () => ({ pick, feel, now, said, all: !!allTimer, going: going?.key || null, under: under?.sounding() || 0, sounding: speaker?.sounding() || 0, tones: speaker?.state() || null }),
    };
  },
);
