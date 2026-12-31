// modules/studio.js - STUDIO GEAR: A MIXER, A CONTROLLER, OR ANY KNOB WITH A MIDI CABLE, MOVING WHAT IS HERE (row 2.876). Mike, 2026-12-29, about somebody
// blind who had learned to run a recording studio: the same mixer could work the lights and the heat at home.
//
// *** IT ALL WORKS WITHOUT SEEING THE SCREEN. *** "Learn" is pressed once, and then touching a control on the desk adds it and says so. From then on
// each one says its own name and where it is, once the hand stops: the thing under the hand is what is spoken, with no page to find it on.
// "Say everything" goes down the whole list, and can be put on a button of the desk itself. Every choice on the page is a named button or a list.
//
// WHAT A CONTROL CAN MOVE:
//   something here   a part of Song parts and its filter, the mood's or the band's loudness; for a button, a part in or out, a clip, play and stop
//   anything         each of the sixteen has an OUT port, so a wire takes it to any panel, and a message (`studio/control-1` { value }) for a rule
//   and back         an IN port each: what comes in is sent to the desk, to move its fader or light its button
//
// *** LIGHTS AND HEAT AT HOME ARE NOT ON THE LIST, *** and nothing here can reach them. A person wires a control to them, one at a time, where those
// panels take wires. Until then a hand on a fader moves sound and nothing else.
//
// The gear's own rules (which message is which control, taking hold with no jump) are ../gear.js's; the permission is ../midi_in.js's.

import { registerModule } from '../module.js';
import { controlOf, bytesFor, outFor, createHold } from '../gear.js';
import { midiIn } from '../midi_in.js';
import { PARTS, TOPICS as STEMS } from './stems.js';
import { MOOD_TOPICS } from '../moods.js';
import { verbTopic } from '../actions.js';
import { createPorts } from '../ports.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { openChoiceDialog } from '../choice_picker.js';
import { esc } from '../esc.js';
import { newWords } from '../browser_translate.js';

export const TYPE = 'studio';
export const TITLE = 'Studio gear';
export const SLOTS = 16;                 // two banks of a small desk. Each is two wire ends, and a list much longer is slow to hear read out
export const SAY_MS = 500;               // a hand has stopped: sooner talks over the turn, later feels as if nothing heard it
export const TOPICS = Object.freeze({ learn: 'studio/learn', say: 'studio/say', control: 'studio/control-' });
const nums = Array.from({ length: SLOTS }, (_, i) => i + 1);
export const GEAR_PORTS = nums.flatMap((n) => [
  { id: `c${n}`, direction: 'out', class: 'continuous', type: 'number', range: [0, 1], label: `Control ${n}: where it is` },
  { id: `b${n}`, direction: 'out', class: 'event', type: 'signal', label: `Control ${n}: pressed` },
  { id: `to${n}`, direction: 'in', class: 'continuous', type: 'number', range: [0, 1], label: `Move or light control ${n}` },
]);
export const SETTINGS = [
  { key: 'aloud', label: 'Say each control out loud', kind: 'toggle', default: true, level: 'essential', note: 'Its name and where it is, once it stops moving. With a screen reader of your own, turn this off: it reads the same words.' },
  { key: 'back', label: 'Move the desk’s own faders and lights', kind: 'toggle', default: true, level: 'standard', note: 'For gear with motors or lit buttons. Other gear ignores it.' },
];
const TURNS = [
  { id: '', name: 'Nothing here: wires and rules only' },
  ...PARTS.map((p) => ({ id: `level:${p.id}`, name: `Song parts: ${p.name}, how loud`, short: p.name })),
  ...PARTS.map((p) => ({ id: `tone:${p.id}`, name: `Song parts: ${p.name}, muffled to thin`, short: `${p.name} filter` })),
  { id: 'mood', name: 'The mood music, how loud', short: 'Mood music' }, { id: 'band', name: 'The Background band, how loud', short: 'Background band' },
];
const PRESSES = [
  { id: '', name: 'Nothing here: wires and rules only' }, { id: 'say', name: 'Say where everything is', short: 'Say everything' },
  { id: 'send:stems/toggle', name: 'Song parts: play or stop', short: 'Song parts' }, ...PARTS.map((p) => ({ id: `part:${p.id}`, name: `Song parts: ${p.name} in or out`, short: p.name })),
  { id: `send:${MOOD_TOPICS.toggle}`, name: 'The mood music: play or stop', short: 'Mood music' }, { id: 'send:band/toggle', name: 'The Background band: play or stop', short: 'Background band' },
  ...nums.slice(0, 10).map((n) => ({ id: `clip:${n}`, name: `Clip ${n}: start or stop`, short: `Clip ${n}` })),
  { id: 'verb:volume-up', name: 'The whole screen: louder', short: 'Louder' }, { id: 'verb:volume-down', name: 'The whole screen: quieter', short: 'Quieter' },
];
export const choicesFor = (button) => (button ? PRESSES : TURNS);
/** The controls as kept, checked: sixteen places, each { id, device, name, button, to } or null. PURE. */
export function controlsOf(row) {
  const seen = new Set(); const kept = Array.isArray(row?.controls) ? row.controls : [];
  return nums.map((_, i) => {
    const c = kept[i]; if (!c || typeof c !== 'object' || !bytesFor(c.id, 0)) return null;
    const device = String(c.device ?? '').slice(0, 80); const key = `${device}/${c.id}`; if (seen.has(key)) return null; seen.add(key);
    const button = c.button === true; return { id: c.id, device, name: String(c.name ?? '').trim().slice(0, 40), button, to: choicesFor(button).some((x) => x.id === c.to) ? c.to : '' };
  });
}

const STYLE_ID = 'studio-style';
const CSS = `
.sg{box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:.5rem;display:flex;flex-direction:column;gap:.6rem;color:var(--text);font-family:var(--font);outline:none}
.sg *{box-sizing:border-box}
.sg p{margin:0}
.sg:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.sg .is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.sg-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.sg-say{min-height:1.4em;font-size:1.1rem}
.sg ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr));gap:.6rem}
.sg li{display:flex;flex-direction:column;gap:.4rem;padding:.5rem;min-width:0;border:2px solid var(--see-line,var(--border, currentColor));border-radius:.6rem}
.sg label{display:flex;flex-direction:column;gap:.15rem}
.sg input{min-height:44px;max-width:100%;padding:0 .4rem;font:inherit;color:var(--text);background:var(--see-box,var(--surface));border:2px solid var(--see-line,var(--border, currentColor));border-radius:.5rem}
.sg .n-btn[aria-pressed="true"]{background:var(--text-strong, currentColor);color:var(--surface);text-shadow:none}
`;
const pct = (v) => `${Math.round(v * 100)}%`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', settings: SETTINGS, ports: GEAR_PORTS,
    description: 'a real mixer or controller, moving the music here by hand. Touch a knob and it says what it is. It works without seeing the screen.' },
  (ctx) => {
    const { mount, bus, state } = ctx; const midi = ctx.midi || midiIn();
    const setTimer = ctx.setTimer || ((fn, ms) => setTimeout(fn, ms)); const clearTimer = ctx.clearTimer || ((id) => clearTimeout(id)); const now = ctx.now || (() => Date.now());
    let root = null; let walk = null; let ports = null; let dead = false; let on = false; let learning = false; let stop = null; let list = controlsOf({}); let restTimer = null; let moved = -1; let said = '';
    const holds = new Map(); const where = {}; const offs = [];       // `where`: what a TURNS id is at now, as those panels say it
    const here = () => { try { return state?.get?.() || {}; } catch { return {}; } };
    const $ = (q) => root.querySelector(q);
    const setting = (k) => here()[k] !== false;
    const save = (patch) => { try { state?.set?.(patch); } catch (err) { console.error('studio: setting', err); } };
    /** On the page always; out loud as well, when that is on. */
    function tell(words) { said = words; if (root) $('[data-say]').textContent = words; if (setting('aloud') && words) { try { ctx.output?.say?.(words, { source: TYPE }); } catch (err) { console.error('studio: say', err); } } }
    const send = (topic, x = {}) => { try { bus.publish(topic, x); } catch (err) { console.error('studio', err); } };
    const btn = (act, label, extra = '') => `<button type="button" class="n-btn is-tool" data-act="${act}" data-walk-key="${act}"${extra}>${label}</button>`;
    const nameOf = (i) => list[i].name || choicesFor(list[i].button).find((x) => x.id && x.id === list[i].to)?.short || `Control ${i + 1}`;
    const at = (to) => (to in where ? where[to] : null);
    const wordsAt = (to, v) => (to.startsWith('tone:') ? (Math.abs(v - 0.5) < 0.02 ? 'everything' : v < 0.5 ? `muffled ${pct(1 - v * 2)}` : `thin ${pct(v * 2 - 1)}`) : pct(v));

    function turn(to, v) {
      const [what, part] = to.split(':');
      if (what === 'level') send(STEMS.part, { part, level: v }); else if (what === 'tone') send(STEMS.part, { part, tone: v * 2 - 1 });
      else if (to === 'mood') send(MOOD_TOPICS.volume, { value: v }); else if (to === 'band') send('band/volume', { value: v });
      if (to) where[to] = v;
    }
    function pressed(to) {
      const [, what, x] = /^(\w+):?(.*)$/.exec(to) || [];
      if (what === 'say') { everything(); return true; }
      if (what === 'send') send(x); else if (what === 'clip') send('clips/toggle', { clip: Number(x) }); else if (what === 'verb') send(verbTopic(x));
      else if (what === 'part') { const level = at(`level:${x}`) > 0 ? 0 : 0.8; send(STEMS.part, { part: x, level }); where[`level:${x}`] = level; }
      return false;
    }
    function sayOne(i) {
      const c = list[i]; if (!c) return ''; const h = holds.get(i); const v = h?.last(); const name = nameOf(i);
      if (c.button) return c.to.startsWith('part:') ? `${name}: ${at(`level:${c.to.slice(5)}`) > 0 ? 'in' : 'out'}.` : `${name}.`;
      if (v == null) return at(c.to) === null ? `${name}: not moved yet.` : `${name}: ${wordsAt(c.to, at(c.to))}.`;
      if (!h.has() && at(c.to) !== null) return `${name} is at ${wordsAt(c.to, at(c.to))}, and this is at ${pct(v)}. Turn it ${v < at(c.to) ? 'up' : 'down'} to take hold.`;
      return `${name}: ${wordsAt(c.to, v)}.`;
    }
    const everything = () => tell(list.some(Boolean) ? list.map((c, i) => c && sayOne(i)).filter(Boolean).join(' ') : 'No controls yet. Press Learn, then touch one.');

    function message(m, from) {
      if (dead) return; const c = controlOf(m); if (!c) return;
      const device = midi.nameOf?.(from) || ''; let i = list.findIndex((x) => x && x.id === c.id && x.device === device);
      if (i < 0) {
        if (!learning || (c.button && c.value === 0)) return;             // the end of a press is not a control being touched
        i = list.indexOf(null); if (i < 0) { tell(`That is all ${SLOTS}. Remove one to add another.`); return; }
        list[i] = { id: c.id, device, name: '', button: c.button, to: '' }; keep(); draw();
        tell(`Control ${i + 1} added, a ${c.button ? 'button' : 'knob or fader'}. It moves nothing here yet.`); holdOf(i).move(c.value, null); return;
      }
      const it = list[i];
      if (it.button && !c.button) { it.button = false; it.to = ''; keep(); draw(); tell(`Control ${i + 1} is a knob or fader.`); }       // it said something between
      const v = c.value;
      ports?.emit(`c${i + 1}`, v); send(`${TOPICS.control}${i + 1}`, { value: v, name: nameOf(i) });
      if (it.button) { if (v > 0) { ports?.emit(`b${i + 1}`, true); if (!pressed(it.to)) sayOnce(i, 0); } return; }
      holdOf(i).move(v, at(it.to)); sayOnce(i, SAY_MS);
    }
    function holdOf(i) { if (!holds.has(i)) holds.set(i, createHold({ now, set: (v) => { if (list[i]) turn(list[i].to, v); } })); return holds.get(i); }
    function sayOnce(i, ms) { moved = i; clearTimer(restTimer); restTimer = setTimer(() => { if (!dead && list[moved]) { tell(sayOne(moved)); paint(); follow(); } }, ms); }

    /** Sent to the desk: its fader goes there, or its button lights. */
    function sendTo(i, v) { const c = list[i]; if (!on || !c || !setting('back')) return false; const out = outFor(midi.outs(), c.device); const bytes = bytesFor(c.id, v); return !!(out && bytes && midi.send(out.id, bytes)); }
    function follow() {
      for (let i = 0; i < SLOTS; i += 1) {
        const c = list[i]; if (!c?.to) continue; const v = c.button ? (c.to.startsWith('part:') ? Number(at(`level:${c.to.slice(5)}`) > 0) : null) : at(c.to);
        if (holdOf(i).follow(v)) sendTo(i, v);
      }
    }
    const keep = () => save({ controls: list.map((c) => (c ? { ...c } : null)) });

    function setOn(yes) { on = yes; stop?.(); stop = null; learning = false; if (on) stop = midi.listen({ message, changed: () => { if (!dead) draw(); } }); }
    function draw() {
      if (dead || !root) return;
      const page = $('[data-page]'); const doc = root.ownerDocument; const had = page.contains(doc.activeElement) ? doc.activeElement.dataset.walkKey : null; const names = on ? midi.names() : [];
      $('[data-say]').setAttribute('aria-live', setting('aloud') && ctx.output?.say ? 'off' : 'polite');       // one voice, not two
      page.innerHTML = `<div class="sg-row" data-walk-section role="group" aria-label="The gear">${btn('on', on ? 'Stop using it' : 'Use my gear', ` aria-pressed="${on}"`)}`
        + `${on ? `${btn('learn', learning ? 'Done learning' : 'Learn', ` aria-pressed="${learning}"`)}${btn('say', 'Say everything')}<span>${esc(names.length ? names.join(', ') : 'Nothing is plugged in.')}</span>` : ''}</div>`
        + `<ul>${list.map((c, i) => (!c ? '' : `<li data-walk-section role="group" aria-label="${esc(nameOf(i))}"><b>${esc(nameOf(i))}</b><span data-word="${i}"></span>`
          + `${btn(`pick:${i}`, `What it ${c.button ? 'does' : 'moves'}: ${esc(choicesFor(c.button).find((x) => x.id === c.to).name)}`, ` aria-haspopup="dialog" aria-label="${esc(nameOf(i))}: what it ${c.button ? 'does' : 'moves'}. Now: ${esc(choicesFor(c.button).find((x) => x.id === c.to).name)}"`)}`
          + `<label>Its name<input type="text" maxlength="40" data-name="${i}" data-walk-key="name:${i}" value="${esc(c.name)}" placeholder="${esc(nameOf(i))}" aria-label="${esc(nameOf(i))}: its name"></label>`
          + `<div class="sg-row">${btn(`next:${i}`, 'Next choice', ` aria-label="${esc(nameOf(i))}: next choice"`)}${btn(`gone:${i}`, 'Remove', ` aria-label="Remove ${esc(nameOf(i))}"`)}</div></li>`)).join('')}</ul>`;
      if (had) (page.querySelector(`[data-walk-key="${doc.defaultView.CSS.escape(had)}"]`) || root).focus({ preventScroll: true });
      paint();
    }
    function paint() { if (dead || !root) return; list.forEach((c, i) => { const el = c && $(`[data-word="${i}"]`); const v = holds.get(i)?.last(); const t = !c ? '' : c.button ? 'A button' : v == null ? 'A knob or fader' : pct(v); if (el && newWords(el, t)) el.textContent = t; }); }
    // The site's own list (choice_picker.js), which one switch can walk. One at a time.
    let choosing = null;
    function chooseFrom(title, value, options, onPick) { choosing?.close(); choosing = openChoiceDialog({ title, value, options: options.map(([v, label]) => ({ value: v, label })), onCancel: () => { choosing = null; }, onPick: (v) => { choosing = null; if (!dead) onPick(v); } }); return true; }
    function choose(i, to) { const c = list[i]; if (!c) return false; c.to = to; holds.delete(i); keep(); draw(); follow(); tell(`Control ${i + 1}: ${choicesFor(c.button).find((x) => x.id === to).name}.`); return true; }

    function press(act) {
      if (dead) return false; const [verb, arg] = act.split(':'); const i = Number(arg);
      if (act === 'on') {
        if (on) { setOn(false); save({ gear: false }); draw(); tell('The gear is off here.'); return true; }
        midi.turnOn().then((got) => {
          if (dead) return; if (got === 'on') { setOn(true); save({ gear: true }); } draw();
          tell(got === 'none' ? 'This browser cannot use MIDI. Chrome and Edge can.' : got !== 'on' ? 'The browser did not allow MIDI. Its settings for this page can change that.' : `${midi.names().length ? `Using ${midi.names().join(' and ')}.` : 'Plug in a mixer or a controller.'} Press Learn, then touch a control.`);
        }); return true;
      }
      if (act === 'learn') { if (!on) return false; learning = !learning; draw(); tell(learning ? 'Learning. Touch each control you want, one at a time.' : `Done. ${list.filter(Boolean).length} controls.`); return true; }
      if (act === 'say') { everything(); return true; }
      if (!list[i]) return false;
      if (verb === 'pick') return chooseFrom(`${nameOf(i)}: what it ${list[i].button ? 'does' : 'moves'}`, list[i].to, choicesFor(list[i].button).map((x) => [x.id, x.name]), (v) => choose(i, v));
      if (verb === 'next') { const all = choicesFor(list[i].button); return choose(i, all[(all.findIndex((x) => x.id === list[i].to) + 1) % all.length].id); }
      if (verb === 'gone') { const n = nameOf(i); list[i] = null; holds.delete(i); keep(); draw(); tell(`${n} is removed.`); return true; }
      return false;
    }

    return {
      async init() {
        try { await state?.load?.(); } catch { /* nothing kept here */ }
        if (dead) return; const doc = mount.ownerDocument;
        if (!doc.getElementById(STYLE_ID)) { const el = doc.createElement('style'); el.id = STYLE_ID; el.textContent = CSS; doc.head.append(el); }
        list = controlsOf(here());
        mount.innerHTML = `<div class="sg" tabindex="0" role="group" aria-label="${TITLE}"><p class="sg-say" data-say role="status"></p><div data-page style="display:contents"></div></div>`; root = mount.firstElementChild;
        walk = createControlWalk(root, { selector: 'button, input', sections: '[data-walk-section]', keep: true });
        const listen = (what, fn) => { root.addEventListener(what, fn); offs.push(() => root.removeEventListener(what, fn)); };
        listen('click', (e) => { const b = e.target.closest?.('[data-act]'); if (b) press(b.dataset.act); });
        listen('change', (e) => { const d = e.target.dataset || {}; if (d.name !== undefined && list[d.name]) { list[d.name].name = e.target.value.trim().slice(0, 40); keep(); draw(); tell(`Control ${Number(d.name) + 1} is called ${nameOf(Number(d.name))}.`); } });
        if (ctx.rootBus) {
          ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: GEAR_PORTS } }); offs.push(() => ports.dispose());
          for (const n of nums) ports.on(`to${n}`, (v) => { if (sendTo(n - 1, v)) holdOf(n - 1).there(v); });
        }
        const hear = (topic, fn) => offs.push(bus.subscribe(topic, (m) => { if (!dead) fn(m || {}); }));
        // Where things are, as the panels themselves say it. None of these is this panel's to keep.
        hear(STEMS.state, (m) => { for (const [p, v] of Object.entries(m.parts || {})) where[`level:${p}`] = v; follow(); });
        hear(MOOD_TOPICS.state, (m) => { if (Number.isFinite(m.volume)) { where.mood = m.volume; follow(); } }); hear('band/state', (m) => { if (Number.isFinite(m.volume)) { where.band = m.volume; follow(); } });
        hear(TOPICS.learn, () => press('learn')); hear(TOPICS.say, everything);
        for (const t of [STEMS.ask, MOOD_TOPICS.ask, 'band/ask']) send(t);
        const off = state?.subscribe?.(() => { if (!dead) paint(); }); if (typeof off === 'function') offs.push(off);
        offs.push(bindWalk(bus, TYPE, walk));
        draw(); $('[data-say]').textContent = said = 'For a mixer or a controller with a MIDI cable, or USB.';
        if (here().gear === true && await midi.resume() === 'on' && !dead) { setOn(true); draw(); follow(); }
      },
      onHide() { try { state?.flush?.(); } catch { /* fine */ } },
      destroy() {
        if (dead) return; dead = true; choosing?.close(); clearTimer(restTimer); stop?.(); stop = null;
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        try { state?.flush?.(); } catch { /* fine */ } walk?.destroy(); root = null; mount.innerHTML = '';
      },
      __press: press, __probe: () => ({ on, learning, list: list.map((c) => c && { ...c }), where: { ...where }, say: said }),
    };
  },
);
