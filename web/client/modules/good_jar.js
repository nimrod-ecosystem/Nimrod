// modules/good_jar.js — THE GOOD THINGS JAR: PUT A SMALL GOOD MOMENT IN, TAKE AN OLD ONE OUT (round two of the jam, row 2.771).
//
// What is kept and which note comes out are `../good_jar.js`; this file is the panel. BUILT FROM: the shared switch walk
// (control_walk.js), the screen's voice (ctx.output.say), tones (game_tones.js), the brick colors (brick_face.js), the panel's
// own saved row, and settings declared below.
//
// LEFT ALONE it shows the jar and one note from an earlier day, a new one each day. Nothing blinks, asks, or counts days missed.
// THE NOTES ARE PRIVATE THINGS. They are only in this panel's row. When a dashboard is handed over, this panel is left out
// (web/server/handover.py LEFT_OUT), and `daily` can keep the lid on for a screen that visitors see.
// NO POINTS, ARGUED: points would make people put notes in for the points. The jar filling up is the reward.

import { registerModule } from '../module.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { createGameTones } from '../game_tones.js';
import { followPanelSpeaker } from '../speakers.js';
import { ensureBrickFaceStyle, paletteVar } from '../brick_face.js';
import { KINDS, NOTE_MAX, newNote, notesIn, noteOfDay, agoWords, dateWords } from '../good_jar.js';
import { esc } from '../quiz_flow.js';
import { createShown } from '../shown.js';

export const TYPE = 'good_jar';
export const TITLE = 'Good things jar';
export const VOICE = Object.freeze({ 'take one out': 'play', 'another one': 'play' });
// How many folded notes are drawn: past this the jar looks full, and the number on its label goes on counting.
export const DRAWN_MAX = 60;
const LONG_NOTE = 80;   // letters: about where a note at the large size stops fitting a phone's panel with its buttons

// EACH DEFAULT, ARGUED: `daily` on, because a jar with its lid on is only a picture, and an old good moment is the point of it.
// AGAINST: anybody in the room can read it, which is what the setting is for. `sayAloud` off, as on every other panel.
export const DEFAULTS = Object.freeze({ daily: true, sayAloud: false, sounds: true });
const SETTINGS = [
  { key: 'daily', label: 'Show one note a day by itself', default: true, level: 'essential', onLabel: 'Yes', offLabel: 'No, keep the lid on',
    note: 'A note from an earlier day, the same one until midnight. Anybody who can see the screen can read it.' },
  { key: 'sayAloud', label: 'Read a note aloud when it is taken out', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  { key: 'sounds', label: 'Sounds', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off' },
];

const things = (n) => `${n} good thing${n === 1 ? '' : 's'}`;

/** The jar with its notes in it. The heap is the same every time for the same number of notes, so nothing jumps about. */
export function jarSvg(count, { dropped = false } = {}) {
  const n = Math.min(count, DRAWN_MAX);
  let slips = '';
  for (let i = 0; i < n; i++) {
    // Ten to a layer and six layers fill it. The offsets are a fixed scramble of the note's number: a heap, not a grid.
    const row = Math.floor(i / 10), k = (i * 7) % 10;
    const x = 36 + k * 14.2 + ((i * 37) % 9) - 4, y = 194 - row * 19 - ((i * 53) % 13), turn = ((i * 71) % 80) - 40;
    slips += `<g${dropped && i === n - 1 ? ' class="gj-new"' : ''}><g transform="translate(${x.toFixed(1)} ${y}) rotate(${turn})">`
      + `<path class="gj-slip" fill="${paletteVar(i)}" d="M-12 -7h24v14h-24z"/><path class="gj-fold" d="M-12 -7l12 8 12-8"/></g></g>`;
  }
  const w = 28 + String(count).length * 8;
  return `<svg viewBox="0 0 200 224" role="img" aria-label="A jar with ${things(count)} in it"><path class="gj-glass" d="M42 34h116v10q26 8 26 34v114q0 24-24 24h-120q-24 0-24-24v-114q0-26 26-34z"/>`
    + `${slips}<path class="gj-shine" d="M28 84v70M28 166v8"/><rect class="gj-lid" x="36" y="10" width="128" height="26" rx="6"/>`
    + `${count ? `<rect class="gj-label" x="${100 - w / 2}" y="50" width="${w}" height="22" rx="4"/><text class="gj-count" x="100" y="66">${count}</text>` : ''}</svg>`;
}

registerModule(
  { type: TYPE, title: TITLE, core: 'new', routesSound: true,
    description: 'A jar for small good moments. Put one in by picking a line or writing your own, and take an old one out to read again.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: VOICE },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const now = ctx.now || (() => Date.now());
    const rand = ctx.rand || Math.random;
    const setT = ctx.setTimer || ((fn, ms) => setTimeout(fn, ms));
    const clearT = ctx.clearTimer || ((h) => clearTimeout(h));
    // Which note comes out: the shared randomizer (shown.js). None comes twice until all have been out, over days and not only today.
    const taken = createShown(ctx, 'good-jar', { rand });
    let cfg = { ...DEFAULTS };
    let notes = [];
    let view = 'jar';          // jar | note | put
    let kind = null;           // which group of lines is open
    let out = null;            // the id of the note that is out
    let sure = false;          // "Take it out for good" pressed once
    let said = '', lastIn = null, draft = '';
    let rootEl = null, walk = null, tones = null, lastSpeech = null, midnight = null, dead = false;
    const offs = [];

    function plink(hz) {
      if (!cfg.sounds || !tones) return;
      try { tones.resume(); tones.tone(hz, 160, { type: 'sine', level: 0.5 }); } catch { /* quiet */ }
    }
    function say(text) {
      if (!cfg.sayAloud || !ctx.output?.say) return;
      try {
        if (lastSpeech && ctx.output.cancel) ctx.output.cancel(lastSpeech);
        lastSpeech = ctx.output.say(text, { source: TYPE });
      } catch (err) { console.error('good_jar: say', err); }
    }
    function save(patch) { try { state?.set?.(patch); } catch (err) { console.error('good_jar: save', err); } }
    function read(row) {
      const r = row || {};
      cfg = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, r[k] === undefined ? DEFAULTS[k] : r[k]]));
      notes = notesIn(r);
      if (out && !notes.some((n) => n.id === out)) { out = null; sure = false; if (view === 'note') view = 'jar'; }     // gone, from another screen
      if (lastIn && !notes.some((n) => n.id === lastIn)) lastIn = null;
    }

    function takeOne() {
      said = ''; lastIn = null; kind = null;
      const id = taken.next(notes.map((x) => x.id));
      const n = notes.find((x) => x.id === id);
      if (!n) { view = 'jar'; said = 'The jar is empty. Put the first good thing in.'; render(); return; }
      taken.showed(id);
      out = n.id; view = 'note';
      plink(784); render();
      say(`${n.t} ${dateWords(n.at)}.`);
    }
    function putIn(text) {
      const patch = newNote(text, { now: now(), rand });
      if (!patch) { said = 'Write something first, or pick a line.'; render(); return; }
      draft = ''; view = 'jar'; kind = null; out = null;
      save(patch);
      read(state?.get?.() || patch);
      [lastIn] = Object.keys(patch);
      said = notes.length === 1 ? 'In it goes. That is the first one.' : `In it goes. That makes ${things(notes.length)}.`;
      plink(523); render(true);
    }
    function remove(id, words) {
      save({ [id]: null });
      read(state?.get?.() || {});
      out = null; lastIn = null; sure = false; view = 'jar'; said = words;
      render();
    }
    function act(key) {
      if (dead) return;
      const [what, arg] = key.split(':');
      const wasSure = sure;
      sure = false;
      if (what === 'take') { takeOne(); return; }
      if (what === 'line') { putIn(KINDS[kind].lines[Number(arg)]); return; }
      if (what === 'write') { putIn(rootEl.querySelector('input')?.value); return; }
      if (what === 'undo') { if (lastIn) remove(lastIn, 'It is back out of the jar.'); return; }
      if (what === 'gone') { if (wasSure) { remove(out, 'It is out of the jar for good.'); return; } sure = true; }
      else {
        said = ''; lastIn = null;
        if (what === 'put') { view = 'put'; kind = null; }
        else if (what === 'kind') kind = Number(arg);
        else if (what === 'back') { if (view === 'put' && kind != null) kind = null; else { view = 'jar'; out = null; } }
      }
      render();
    }

    // ---- drawing ---------------------------------------------------------------------------------------------
    const btn = (key, label) => `<button type="button" class="gj-btn" data-act="${key}">${esc(label)}</button>`;
    const noteHtml = (n) => `<blockquote class="gj-note"${n.t.length > LONG_NOTE ? ' data-long' : ''}><p>${esc(n.t)}</p><footer>${esc(dateWords(n.at))}, ${esc(agoWords(n.at, now()))}</footer></blockquote>`;
    function sideHtml() {
      const status = said ? `<p class="gj-say" role="status">${esc(said)}</p>` : '';
      if (view === 'put') {
        if (kind != null) return `<h2 class="gj-title">${esc(KINDS[kind].label)}</h2><div class="gj-btns">${KINDS[kind].lines.map((l, i) => btn(`line:${i}`, l)).join('')}${btn('back', 'Back')}</div>`;
        return `<h2 class="gj-title">What was good?</h2><div class="gj-btns">${KINDS.map((k, i) => btn(`kind:${i}`, k.label)).join('')}</div>`
          + `<div class="gj-write"><input type="text" maxlength="${NOTE_MAX}" aria-label="Or write it yourself" placeholder="Or write it yourself" value="${esc(draft)}">${btn('write', 'Put it in')}</div>`
          + `${status}<div class="gj-btns">${btn('back', 'Back')}</div>`;
      }
      const n = view === 'note' ? notes.find((x) => x.id === out) : null;
      if (n) {
        return `${noteHtml(n)}<div class="gj-btns">${notes.length > 1 ? btn('take', 'Another one') : ''}${btn('back', 'Put it back')}`
          + `${btn('gone', sure ? 'Press again to take it out for good' : 'Take it out for good')}</div>`;
      }
      const today = cfg.daily && !said ? noteOfDay(notes, now()) : null;
      const first = !notes.length && !said ? '<p class="gj-say">It is empty now. A good meal counts. So does a good joke.</p>' : '';
      return `${today ? noteHtml(today) : `<h2 class="gj-title">${TITLE}</h2>${first}`}${status}`
        + `<div class="gj-btns">${notes.length ? btn('take', 'Take one out') : ''}${btn('put', 'Put one in')}${lastIn ? btn('undo', 'Take that back') : ''}</div>`;
    }
    function render(dropped = false) {
      if (dead || !rootEl) return;
      // In a room (room_things.js) the jar in the picture fills up too. How many, never what they say.
      ctx.thing?.now({ count: notes.length, note: notes.length ? `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}` : '' });
      const litEl = walk?.current(), lit = litEl?.dataset?.act || (litEl ? 'input' : null);
      const active = rootEl.contains(document.activeElement) ? document.activeElement : null;
      const caret = active?.tagName === 'INPUT' ? active.selectionStart : null;
      const focused = active ? active.dataset.act || (caret != null ? 'input' : null) : null;
      const page = `${view}|${kind}`, same = rootEl.dataset.page === page;
      rootEl.dataset.page = page;
      rootEl.innerHTML = `<div class="gj-in" data-view="${view}"><div class="gj-pic">${jarSvg(notes.length, { dropped })}</div><div class="gj-side">${sideHtml()}</div></div>`;
      // The light and the keyboard stay on the same control where it is still there; on a new page they are on the first one.
      const find = (k) => (same && k ? rootEl.querySelector(k === 'input' ? 'input' : `[data-act="${k}"]`) : null) || rootEl.querySelector('[data-act]');
      if (lit) walk.light(find(lit));
      if (focused) {
        const to = find(focused);
        try { to?.focus({ preventScroll: true }); if (to?.tagName === 'INPUT' && caret != null) to.setSelectionRange(caret, caret); } catch { /* gone */ }
      }
    }
    function atMidnight() {
      if (midnight != null) clearT(midnight);
      const d = new Date(now());
      // A second past, so the day has surely turned.
      midnight = setT(() => { midnight = null; if (dead) return; if (view === 'jar') { said = ''; lastIn = null; render(); } atMidnight(); },
        new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 1) - d);
    }

    const onClick = (e) => { const b = e.target instanceof Element ? e.target.closest('[data-act]') : null; if (b && rootEl.contains(b)) act(b.dataset.act); };
    const onInput = (e) => { if (e.target.tagName === 'INPUT') draft = e.target.value; };
    const onKey = (e) => {
      if (e.target?.tagName !== 'INPUT') return;
      e.stopPropagation();                             // letters typed here are letters, not the screen's keys
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); act('write'); }
      if (e.key === 'Escape') { e.preventDefault(); act('back'); }
    };

    return {
      __probe: () => ({ view, kind, out, sure, said, lastIn, notes: [...notes], cfg: { ...cfg }, lit: walk?.current()?.dataset?.act || null }),
      init() {
        ensureBrickFaceStyle();
        const href = new URL('../good_jar.css', import.meta.url).href;
        mount.innerHTML = `<link rel="stylesheet" href="${esc(href)}"><div class="gj nb-bricks" role="group" aria-label="${TITLE}"></div>`;
        rootEl = mount.querySelector('.gj');
        rootEl.addEventListener('click', onClick);
        rootEl.addEventListener('input', onInput);
        rootEl.addEventListener('keydown', onKey);
        const fake = ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {};
        tones = createGameTones({ audio: ctx.audio || null, audioId: `${TYPE}:${ctx.instanceId || 'gj'}`, volume: 0.4, ...fake });
        tones.setActive(true);
        offs.push(followPanelSpeaker(state, () => [tones]));
        walk = createControlWalk(rootEl);
        offs.push(bindWalk(bus, TYPE, walk));
        offs.push(bus.subscribe(`${TYPE}/take`, () => act('take')));
        offs.push(bus.subscribe(`${TYPE}/back`, () => act('back')));
        read(state?.get?.() || {});
        render();
        offs.push(state?.subscribe?.((s) => {
          const was = JSON.stringify([notes, cfg]);
          read(s);
          if (JSON.stringify([notes, cfg]) !== was) render();
        }));
        atMidnight();
      },
      onHide() { try { state?.flush?.(); } catch { /* nothing to do */ } },
      onShow() { render(); atMidnight(); },
      destroy() {
        dead = true;
        if (midnight != null) clearT(midnight);
        for (const off of offs) { try { off?.(); } catch { /* gone */ } }
        taken.destroy();
        try { walk?.destroy(); } catch { /* gone */ }
        rootEl?.removeEventListener('click', onClick);
        rootEl?.removeEventListener('input', onInput);
        rootEl?.removeEventListener('keydown', onKey);
        try { if (lastSpeech && ctx.output?.cancel) ctx.output.cancel(lastSpeech); } catch { /* gone */ }
        try { tones?.destroy?.(); } catch { /* gone */ }
        tones = null;
      },
    };
  },
);
