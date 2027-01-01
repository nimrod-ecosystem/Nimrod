// modules/mixing_board.js — MIXING BOARD: a strip for each panel that makes a sound (row 2.876, 2026-12-28).
//
// Mike, 2026-12-27: "what I'm describing for the transport bar for muting and everything. That's really the also just kind of a mixing
// board", and "have like an audio section where you can change the volume of each module and mute or solo".
//
// IT IS THE BAR'S SOUND SECTION, STAYING OPEN. The strips, the steps and what a press does are ../sound_section.js's, and a volume is the
// panel's own (../panel_sound.js), so this, the bar and a panel's settings agree. What it adds: a meter, the volume of everything, and
// the kinds of sound (../mixer.js), which were only in Settings.
//
// *** A MODULE AS WELL AS THE BAR'S SECTION, argued. ***  AGAINST: two places for one thing. FOR, and it decides it: the section covers the
// bar while it is open and is folded away again, which suits "turn that down". Mixing is minutes of listening while moving several things,
// so the strips stay in view, with a meter. It keeps no volume of its own, so there is nothing for the two to disagree about.
//
// THE METER is what is really on its way to the speaker, after the volume. Only sound the page makes itself can be measured: a video from
// YouTube, and the browser's own voice, say "Playing" and have no meter. It slides, and does not blink.

import { registerModule } from '../module.js';
import { soundRows, pressSound, ownSounds, VOLUME_STEPS, SOUND_NOTE } from '../sound_section.js';
import { CHANNELS } from '../audio_bus.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { esc } from '../esc.js';
import { newWords } from '../browser_translate.js';

export const TYPE = 'mixing_board';
export const TITLE = 'Mixing board';
export const METER_FIELD = Object.freeze({ key: 'meters', label: 'Show how loud each one is', kind: 'toggle', default: true, level: 'standard',
  help: 'A bar that moves with the sound. Turn it off for a still panel.' });
export const SETTINGS = [METER_FIELD];
export const KIND_STEP = 10;           // mixer.js MIXER_FIELDS's own step, so a level set here is one Settings can show
const METER_MS = 100;                  // ten times a second: smooth with the slide below, and light on a small computer
const METER_LOW_DB = -48;              // the bottom of the meter: quieter than this is lost under a room's own noise [a guess, to be heard]

/** Where a loudness (root mean square, 0 to 1) sits on the meter, 0 to 1. In decibels, as ears count. PURE. */
export function meterAt(rms) {
  if (!(rms > 0)) return 0;
  return Math.max(0, Math.min(1, 1 - (20 * Math.log10(rms)) / METER_LOW_DB));
}
/** What a strip says: never by color alone. PURE. */
export const stripWord = (r, alone = null) => (r.muted ? 'Muted' : alone && !r.solo ? 'Not heard' : r.sounding ? 'Playing' : 'Quiet');

const STYLE_ID = 'mixing-board-style';
const CSS = `
.mb{box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:.5rem;display:flex;flex-direction:column;gap:.6rem;color:var(--text);font-family:var(--font);outline:none}
.mb *{box-sizing:border-box}
.mb p,.mb h4{margin:0}
.mb:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.mb .is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.mb .n-btn{min-width:48px}
.mb .n-btn[aria-pressed="true"]{border-width:4px;border-color:var(--text-strong, currentColor)}
.mb-strips{display:grid;grid-template-columns:repeat(auto-fill,minmax(9.5rem,1fr));gap:.5rem}
.mb-strip{border:1px solid var(--border);border-radius:10px;padding:.5rem;display:flex;flex-direction:column;gap:.4rem;min-width:0}
.mb-strip h4{font-size:1rem;color:var(--text-strong, var(--text));overflow-wrap:anywhere}
.mb-strip p{margin-bottom:auto}
.mb-meter{height:10px;border:1px solid var(--border);border-radius:5px;overflow:hidden}
.mb-meter[hidden]{display:none}
.mb-meter i{display:block;height:100%;width:100%;background:currentColor;transform:scaleX(0);transform-origin:left;transition:transform .15s linear}
.mb-row{display:flex;gap:.35rem;align-items:center}
.mb-row .n-btn{flex:1 1 0}
.mb-row output{flex:1 1 0;text-align:center;font-weight:700}
.mb summary{min-height:48px;display:list-item;padding:.6rem 0;font-weight:700;cursor:pointer}
`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', settings: SETTINGS,
    description: 'a strip for each panel that makes a sound: how loud it is, louder, quieter, mute, and hear only that one' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let root = null; let walk = null; let dead = false; let shown = true; let sig = ''; let timer = 0; let own = null;
    const offs = [];
    const taps = new Map();            // panel id -> mixer_fx.js's listen()
    // Read each time: on a screen the bus is there from the start, and the effects only once something has played.
    const board = () => { try { return ctx.soundBoard || null; } catch { return null; } };
    const rowsNow = () => { const b = board(); try { return b ? soundRows(b.model(), b.audio, own?.heard) : []; } catch (err) { console.error('mixing board', err); return []; } };
    const $ = (q) => root.querySelector(q);
    const strips = () => [...root.querySelectorAll('[data-strip]')];
    const metersOn = () => state?.get?.()?.meters !== false;
    const tell = (t) => { if (root) $('[data-say]').textContent = t; };
    const btn = (act, text, label) => `<button type="button" class="n-btn" data-act="${esc(act)}" aria-label="${esc(label)}">${text}</button>`;

    const strip = (id, name, meter, more) => `<div class="mb-strip" data-strip="${esc(id)}" data-walk-key="${esc(id)}" data-walk-section role="group" aria-label="${esc(name)}"><h4>${esc(name)}</h4>`
      + `${meter ? '<div class="mb-meter" aria-hidden="true" hidden><i></i></div>' : ''}<p data-word></p>`
      + `<div class="mb-row">${btn(`down:${id}`, '−', `${name}: quieter`)}<output data-vol></output>${btn(`up:${id}`, '+', `${name}: louder`)}</div>${more}</div>`;

    function build(rows, kinds) {
      const open = !!$('[data-kinds]')?.open;
      const had = root.ownerDocument.activeElement?.closest?.('[data-act]')?.dataset.act;
      $('[data-page]').innerHTML = '<div class="mb-strips">'
        + strip('all', 'Everything', false, `<div class="mb-row">${btn('mute:all', 'Mute', 'Everything: mute')}</div>`)
        + rows.map((r) => strip(`panel-${r.rec.id}`, r.name, true, `${r.own ? `<div class="mb-row">${btn(`power:panel-${r.rec.id}`, 'Turn on', `${r.name}: turn it on`)}</div>` : ''}<div class="mb-row">${btn(`mute:panel-${r.rec.id}`, 'Mute', `${r.name}: mute`)}${btn(`solo:panel-${r.rec.id}`, 'Solo', `${r.name}: hear only this one`)}</div>`)).join('')
        + `</div>${rows.length ? '' : '<p>Nothing on this screen has made a sound yet. Each panel that does gets a strip here.</p>'}`
        + (kinds.length ? `<details data-kinds${open ? ' open' : ''}><summary>Kinds of sound</summary><div class="mb-strips">${kinds.map((k) => strip(`kind-${k.id}`, k.label, false, '')).join('')}</div></details>` : '')
        + `<p class="mb-note">${esc(SOUND_NOTE)}</p>`;
      if (had && !root.contains(root.ownerDocument.activeElement)) ([...root.querySelectorAll('[data-act]')].find((b) => b.dataset.act === had) || root).focus({ preventScroll: true });
    }
    const kindsNow = () => {
      const b = board(); if (!b?.mixer?.()) return [];
      const now = b.audio.mix().channels;
      return CHANNELS.map((c) => ({ id: c.id, label: c.label, fader: Math.round(now[c.id].fader * 100), floor: Math.round(now[c.id].floor * 100) }));
    };
    const press1 = (s, act, on) => { const el = s.querySelector(`[data-act^="${act}:"]`); el.setAttribute('aria-pressed', String(on)); };
    function put(s, vol, word, atLow, atHigh) {
      const set = (q, t) => { const el = s.querySelector(q); if (newWords(el, t)) el.textContent = t; };
      set('[data-vol]', vol); set('[data-word]', word);
      // Not `disabled`: a button that goes dead under a switch's light loses the light. It says it is as far as it goes instead.
      s.querySelector('[data-act^="down:"]').dataset.end = atLow ? '1' : '';
      s.querySelector('[data-act^="up:"]').dataset.end = atHigh ? '1' : '';
    }
    function paint() {
      if (dead || !root) return;
      const b = board();
      if (!b) { $('[data-page]').innerHTML = '<p>The mixing board works on a dashboard, beside the panels it controls.</p>'; sig = ''; return; }
      const rows = rowsNow(); const kinds = kindsNow();
      const next = JSON.stringify([rows.map((r) => [r.rec.id, r.name, !!r.own]), kinds.length]);
      if (next !== sig) { sig = next; build(rows, kinds); }
      const alone = b.audio.soloed?.() || null;
      const muted = b.audio.isMuted?.() === true;
      const by = new Map(strips().map((s) => [s.dataset.strip, s]));
      const level = b.master()?.level?.() ?? Math.round(b.audio.master() * 100);
      put(by.get('all'), `${Math.round(level)}%`, muted ? 'Muted' : 'All the sound of this screen', level <= Math.round((b.audio.mix().masterFloor || 0) * 100), level >= 100);
      press1(by.get('all'), 'mute', muted);
      for (const r of rows) {
        const s = by.get(`panel-${r.rec.id}`);
        put(s, r.muted ? '0%' : `${Math.round(r.volume * 100)}%`, muted ? 'Muted with everything' : stripWord(r, alone), r.volume <= VOLUME_STEPS[0], r.volume >= 1);
        press1(s, 'mute', r.muted); press1(s, 'solo', r.solo);
        const pw = r.own && s.querySelector('[data-act^="power:"]');     // what a press does, as on the bar
        if (pw) { pw.textContent = r.own.on ? 'Turn off' : 'Turn on'; pw.setAttribute('aria-label', `${r.name}: ${r.own.on ? 'turn it off' : 'turn it on'}`); }
      }
      for (const k of kinds) put(by.get(`kind-${k.id}`), `${k.fader}%`, k.floor ? `Kept at ${k.floor}% or more` : ' ', k.fader <= 0, k.fader >= 100);
    }

    function dropTaps() { for (const t of taps.values()) { try { t.stop(); } catch { /* gone */ } } taps.clear(); }
    function meters() {
      clearTimeout(timer); timer = 0;
      if (dead || !root) return;
      const on = shown && metersOn();
      if (!on) dropTaps();
      const here = new Set();
      for (const s of strips()) {
        const bar = s.querySelector('.mb-meter');
        if (!bar) continue;
        const id = s.dataset.strip.slice('panel-'.length); here.add(id);
        let loud = null;
        if (on) {
          if (!taps.has(id)) { const t = board()?.listen?.(id); if (t) taps.set(id, t); }
          loud = taps.get(id)?.level() ?? null;
        }
        if (bar.hidden !== (loud === null)) bar.hidden = loud === null;
        if (loud !== null) bar.firstElementChild.style.transform = `scaleX(${meterAt(loud).toFixed(3)})`;
      }
      for (const [id, t] of taps) if (!here.has(id)) { t.stop(); taps.delete(id); }
      if (on) timer = setTimeout(meters, METER_MS);
    }

    function press(act) {
      const b = board();
      if (dead || !b) return false;
      const [, op, id] = /^(down|up|mute|solo|power):(.+)$/.exec(act) || [];
      if (!op) return false;
      const el = [...root.querySelectorAll('[data-act]')].find((x) => x.dataset.act === act);
      if (el?.dataset.end) { tell(op === 'up' ? 'That is as loud as it goes.' : 'That is as quiet as it goes. Mute is silent.'); return false; }
      if (id === 'all') {
        if (op === 'mute') b.audio.mute(!b.audio.isMuted()); else if (op === 'up') b.master()?.louder(); else b.master()?.quieter();
      } else if (id.startsWith('kind-')) {
        const k = kindsNow().find((x) => x.id === id.slice(5));
        if (!k || (op !== 'up' && op !== 'down')) return false;
        b.mixer().setFader(k.id, k.fader + (op === 'up' ? KIND_STEP : -KIND_STEP));
      } else {
        const r = rowsNow().find((x) => `panel-${x.rec.id}` === id);
        if (!r) return false;
        pressSound(b.audio, r, op, own?.send);
      }
      paint();
      const s = strips().find((x) => x.dataset.strip === id);
      if (s) tell(`${s.getAttribute('aria-label')}: ${op === 'solo' ? (b.audio.soloed() ? 'only this one is heard' : 'everybody is heard again') : op === 'power' ? (rowsNow().find((x) => `panel-${x.rec.id}` === id)?.own?.on ? 'on' : 'off') : op === 'mute' ? (el?.getAttribute('aria-pressed') === 'true' ? 'muted' : 'heard again') : s.querySelector('[data-vol]').textContent}.`);
      return true;
    }

    return {
      async init() {
        try { await state?.load?.(); } catch { /* the settings' own defaults */ }
        if (dead) return;
        const doc = mount.ownerDocument;
        if (!doc.getElementById(STYLE_ID)) { const el = doc.createElement('style'); el.id = STYLE_ID; el.textContent = CSS; doc.head.append(el); }
        mount.innerHTML = `<div class="mb" tabindex="0" role="group" aria-label="${TITLE}"><p data-say role="status" aria-live="polite"></p><div data-page style="display:contents"></div></div>`;
        root = mount.firstElementChild;
        walk = createControlWalk(root, { selector: 'button, summary', sections: '[data-walk-section], details', keep: true });
        root.addEventListener('click', (e) => { const b = e.target.closest?.('[data-act]'); if (b) press(b.dataset.act); });
        offs.push(bindWalk(bus, TYPE, walk));
        own = ownSounds(board()?.bus, paint);
        const off = board()?.audio.watch?.(paint); if (off) offs.push(off);
        const off2 = state?.subscribe?.(() => { if (!dead) meters(); }); if (typeof off2 === 'function') offs.push(off2);
        paint(); own.ask(); meters();
      },
      onShow() { shown = true; paint(); meters(); },
      onHide() { shown = false; meters(); },
      destroy() {
        dead = true; clearTimeout(timer); dropTaps(); own?.destroy();
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        walk?.destroy(); root = null; mount.innerHTML = '';
      },
      __press: press,
      __walk: () => walk,
      __probe: () => ({ taps: taps.size, metering: !!timer, said: root ? $('[data-say]').textContent : '' }),
    };
  },
);
