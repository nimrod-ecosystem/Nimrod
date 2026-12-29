// modules/the_pass.js — THE PASS: orders come up, you choose which cook gets each one, and you work out what the cooks are like.
//
// Idea by Relay (the game jam, 2026-12-24). The rules, the cooks and the words are ../the_pass.js.
//
// CHECKED FIRST (register.py --find kitchen cook restaurant deduce order; the catalog): kitchen_measures is a tool for measuring, and
// Who Took the Pie? works from clues it gives you. Here there are none but what each plate does.
//
// ONE PRESS AN ORDER. The next ticket is up at the same moment as the last plate's news, so nothing has to be pressed to go on.
// One switch plays all of it: the light goes along the four cooks (../walk_light.js), and then along the choices at the end.
//
// THE NOTES UNDER EACH COOK (what they made, in order, and how it went) are kept for you. FOR leaving them out: remembering would be
// part of it. AGAINST, and it wins: it is a game about noticing, and a night can be put down and picked up a day later.
//
// NO CLOCK unless somebody turns one on. With one, a table that waits too long leaves; no cook is blamed for it.
//
// The night is saved as it goes (a seed and the picks), so a reload carries on.

import { registerModule } from '../module.js';
import { esc } from '../quiz_flow.js';
import { ensureStartStyle } from '../game_start.js';
import { bindWalk } from '../control_walk.js';
import { createWalkLight, walkLightFields, scanField, whenScanning, WALK_LIGHT_DEFAULTS } from '../walk_light.js';
import { flashLimit } from '../flash_limit.js';
import { watchPersonStart, levelOfStart } from '../person_start.js';
import { figureBody } from '../character_kit.js';
import { createScoreSource } from '../score_source.js';
import { SPEECH_GRAMMAR_TOPIC, SPEECH_ANSWER_TOPIC, UNKNOWN_WORD } from '../input_speech.js';
import { COOKS, DISHES, LEVELS, ORDERS, QUIRKS, cookNamed, howItWent, isCross, levelIn, makeNight, plateWords, playNight, quirkWords,
  readNight, wentWords } from '../the_pass.js';

export const TYPE = 'the_pass';
export const TITLE = 'The Pass';
export const DEFAULTS = Object.freeze({ level: 'auto', tells: 'auto', notes: true, clockMs: 0, sayIt: 'auto', ...WALK_LIGHT_DEFAULTS });
/** How long a table waits, when somebody wants a clock. The shortest leaves a switch two times round four cooks at 2 seconds each. */
export const CLOCKS = Object.freeze([0, 20000, 40000, 90000]);
export const SETTINGS = [
  { key: 'level', label: 'How hard', kind: 'choice', default: DEFAULTS.level, level: 'essential',
    options: [{ value: 'auto', label: 'Their starting level for games' }, { value: 'easy', label: 'Easy: the cooks let on' },
      { value: 'medium', label: 'Medium: more kinds of cook' }, { value: 'hard', label: 'Hard: only the plates tell you' }],
    note: 'Starts with the next night.' },
  scanField({ key: 'sayIt', label: 'Say each order and how the last one went', on: 'Yes', off: 'No', level: 'essential',
    note: 'Once somebody starts playing.' }),
  { key: 'tells', label: 'The cooks let on', kind: 'choice', default: DEFAULTS.tells, level: 'standard',
    options: [{ value: 'auto', label: 'As the level says' }, { value: 'on', label: 'Yes' }, { value: 'off', label: 'No, only the plates' }] },
  { key: 'notes', label: 'Notes under each cook', default: DEFAULTS.notes, level: 'standard', onLabel: 'Yes, what each one made', offLabel: 'No' },
  { key: 'clockMs', label: 'How long a table waits', kind: 'choice', default: DEFAULTS.clockMs, level: 'standard',
    options: CLOCKS.map((ms) => ({ value: ms, label: ms ? `${ms / 1000} seconds` : 'As long as you like' })), note: 'Then that table leaves.' },
  ...walkLightFields(),
];
export function configOf(s = {}) {
  const c = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) if (s?.[k] !== undefined && s[k] !== null) c[k] = s[k];
  if (!CLOCKS.includes(Number(c.clockMs))) c.clockMs = DEFAULTS.clockMs;
  return c;
}

// ---- drawings ------------------------------------------------------------------------------------------------------------------
const PLATE = '<ellipse cx="50" cy="66" rx="44" ry="17" fill="var(--surface-alt,var(--surface))" stroke="currentColor" stroke-width="4"/>';
const DRAW = {
  soup: '<path d="M12 44h76c0 26-16 40-38 40S12 70 12 44Z" fill="var(--nb-3,#c96a21)" stroke="currentColor" stroke-width="4"/><path d="M36 32q-6-8 0-16M52 32q-6-8 0-16M68 32q-6-8 0-16" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  salad: `${PLATE}<path d="M22 60q0-26 18-22q6-20 22-8q20-2 16 30Z" fill="var(--nb-1,#5a7a3a)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><circle cx="62" cy="50" r="7" fill="var(--nb-4,#b03a2e)" stroke="currentColor" stroke-width="3"/>`,
  pasta: `${PLATE}<path d="M20 60q6-24 30-24t30 24q-8-10-15 0q-8-12-15 0q-8-12-15 0q-7-10-15 0Z" fill="var(--nb-3,#e2b45a)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M34 50q16-14 32 0" fill="none" stroke="currentColor" stroke-width="3"/>`,
  pie: `${PLATE}<path d="M16 62 84 62 70 34Q48 24 16 62Z" fill="var(--nb-4,#a8714a)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M40 52l6-10M54 54l6-12" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>`,
};
export const dishSvg = (d) => `<svg viewBox="0 0 100 100" aria-hidden="true">${DRAW[d] || ''}</svg>`;
/** The head and shoulders, under a cook's hat. */
export const cookSvg = (c, face) => `<svg viewBox="26 -34 148 176" aria-hidden="true">${figureBody(c.look, { outfit: 'blacksmithApron', face })}`
  + '<path d="M60 46V22Q34 14 44-6Q54-22 74-14Q100-36 126-14Q146-22 156-6Q166 14 140 22V46Q100 34 60 46Z" fill="var(--surface)" stroke="var(--text)" stroke-width="4" stroke-linejoin="round"/></svg>';
const HOW = { 3: 'clean plate', 2: 'mostly eaten', 1: 'half left' };
const pips = (q) => `<i class="tp-pips" aria-hidden="true">${[1, 2, 3].map((n) => `<b${n <= q ? ' data-full' : ''}></b>`).join('')}</i>`;

const STYLE_ID = 'the-pass-style';
const CSS = `
/* its own measure: with the bar open the panel is shorter than the box around it */
.tp-box{position:absolute;inset:0;container-type:size}
.tp{position:absolute;inset:0;overflow:auto;display:grid;align-content:safe center;justify-items:center;gap:clamp(6px,2cqmin,20px);padding:clamp(8px,2.4cqmin,28px);
  color:var(--text);font:600 clamp(15px,3.6cqmin,36px)/1.25 var(--font);text-align:center}
.tp p,.tp h3{margin:0;text-wrap:balance}
.tp h3{font:800 clamp(19px,5.4cqmin,56px)/1.15 var(--font);color:var(--text-strong,var(--text))}
.tp-ticket{display:flex;align-items:center;gap:clamp(8px,2cqmin,20px);padding:.25em .9em;border:max(2px,.5cqmin) solid var(--border);border-top-style:dashed;background:var(--surface)}
.tp-ticket svg{flex:none;width:clamp(48px,14cqmin,140px);height:auto}
.tp-ticket small{display:block;font-weight:600;font-size:max(13px,.62em)}
.tp-last{min-height:2.5em;display:grid;align-items:center}
.tp-cooks{display:grid;gap:clamp(6px,1.6cqmin,18px);grid-template-columns:repeat(4,minmax(0,1fr));width:min(100%,150cqmin)}
.tp-cook{display:grid;justify-items:center;align-content:start;gap:.2em;padding:.4em .3em;min-width:0;min-height:48px;border:max(2px,.5cqmin) solid var(--accent);
  border-radius:clamp(10px,2cqmin,20px);background:var(--surface);color:inherit;font:inherit;cursor:pointer;touch-action:manipulation}
.tp-cook > svg{width:min(100%,24cqmin);height:auto}
.tp-cook strong{font-weight:800;color:var(--text-strong,var(--text))}
.tp-notes{display:flex;flex-wrap:wrap;justify-content:center;gap:.25em .4em;min-height:clamp(34px,8cqmin,70px)}
.tp-note{display:grid;justify-items:center}
.tp-note svg{width:clamp(22px,5cqmin,46px);height:auto}
.tp-pips{display:flex;gap:2px}
.tp-pips b{width:clamp(5px,1.1cqmin,10px);aspect-ratio:1;border-radius:50%;border:1px solid var(--text)}
.tp-pips b[data-full]{background:var(--text)}
.tp-who{display:flex;align-items:center;gap:clamp(8px,2cqmin,24px)}
.tp-who > svg{flex:none;width:clamp(60px,18cqmin,180px);height:auto}
.tp-row{display:flex;flex-wrap:wrap;gap:clamp(6px,1.6cqmin,16px);justify-content:center}
.tp-end{list-style:none;margin:0;padding:0;display:grid;gap:clamp(4px,1.2cqmin,14px);text-align:start}
.tp-end li{display:flex;align-items:center;gap:.6em}
.tp-end svg{flex:none;width:clamp(40px,9cqmin,90px);height:auto}
.tp-end small{display:block;font-weight:600;font-size:max(13px,.8em)}
.tp .is-scan,.tp button:focus-visible{outline:max(3px,1cqmin) solid var(--scan-ring,var(--focus,var(--link)));outline-offset:max(2px,.4cqmin)}
@container (max-aspect-ratio: 1/1){.tp-cooks{grid-template-columns:repeat(2,minmax(0,1fr))}}
/* a short, wide panel (the site's own page with the bar open): smaller faces, and the ticket on one line, so the four cooks still show */
@container (min-aspect-ratio: 1/1) and (max-height: 400px){
  .tp{gap:5px;padding:5px 8px;font-size:15px;line-height:1.2}
  .tp h3{font-size:18px}
  .tp-ticket svg{width:34px}
  .tp-ticket small{display:inline;margin-inline-end:.5em}
  .tp-last{min-height:0}
  .tp-cook{padding:3px;gap:1px}
  .tp-cook > svg,.tp-who > svg{width:min(100%,28cqh)}
  .tp-notes{min-height:0;gap:1px 5px}
  .tp-note svg{width:19px}
  .tp-end svg{width:30px}
  .tp-end{grid-template-columns:1fr 1fr;gap:4px 14px}
}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'none', importance: 'optional', settings: SETTINGS, score: true,
    description: 'Run the pass in a small kitchen. Orders come up one at a time and you choose which of four cooks gets each one. Every cook has a quirk, and '
      + 'nobody tells you what it is. At the end of the night, say what you think each cook is like. One press an order, and no clock.' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const setT = typeof ctx.setTimer === 'function' ? ctx.setTimer : (fn, ms) => setTimeout(fn, ms);
    const clearT = typeof ctx.clearTimer === 'function' ? ctx.clearTimer : (h) => clearTimeout(h);
    const rand = ctx.rand || Math.random;
    let cfg = configOf(), root = null, light = null, score = null, dead = false, hidden = false, listening = false, clock = null;
    let saved = null, night = null, plates = [], offState = null, offs = [];
    let playing = false;       // somebody has pressed something here, so it may speak, listen and keep time
    const start = watchPersonStart(ctx, { onChange: () => {} });

    const level = () => (cfg.level === 'auto' ? levelOfStart(start.word()) : levelIn(cfg.level));
    const tells = () => (cfg.tells === 'auto' ? LEVELS[saved?.level || 'easy'].tells : cfg.tells === 'on');
    const phase = () => (!saved ? 'closed' : saved.picks.length < ORDERS ? 'service' : saved.guesses.length < COOKS.length ? 'guess' : 'end');
    const say = (words) => { if (!whenScanning(ctx, cfg.sayIt) || !playing || !words) return; try { ctx.output?.say?.(words, { source: TYPE }); } catch (err) { console.error('the_pass: say', err); } };

    function work() { night = saved ? makeNight(saved.seed, saved.level) : null; plates = saved ? playNight(night, saved.picks) : []; }
    function keep(next) {
      saved = next; work();
      try { state?.set?.({ night: saved }); } catch (err) { console.error('the_pass: save', err); }
    }

    // ---- what is on the panel ----------------------------------------------------------------------------------------------
    const order = () => night.orders[saved.picks.length];
    const orderWords = () => `Order ${saved.picks.length + 1}: ${DISHES[order()].name}. Who gets it?`;
    const lastWords = () => (plates.length ? plateWords(night, plates[plates.length - 1], { tells: tells() }) : '');
    const notesHtml = (i) => (cfg.notes === false ? '' : `<span class="tp-notes">${plates.filter((p) => p.cook === i)
      .map((p) => `<span class="tp-note">${dishSvg(p.dish)}${pips(p.q)}</span>`).join('')}</span>`);
    const notesWords = (i) => (cfg.notes === false ? '' : plates.filter((p) => p.cook === i).map((p) => `${DISHES[p.dish].name}, ${HOW[p.q]}`).join('; '));
    function faceOf(i) {
      const last = plates[plates.length - 1];
      if (tells() && isCross(night, plates, i)) return 'frown';
      return last && last.cook === i ? { 3: 'happy', 1: 'puzzled' }[last.q] || 'neutral' : 'neutral';
    }
    const btn = (act, label, v = '') => `<button type="button" class="gs-btn gs-small" data-tp="${act}"${v === '' ? '' : ` data-v="${esc(v)}"`}>${esc(label)}</button>`;
    const HTML = {
      closed: () => `<h3>${TITLE}</h3><div class="tp-row" aria-hidden="true">${COOKS.map((c) => `<span class="tp-who">${cookSvg(c, 'neutral')}</span>`).join('')}</div>`
        + '<p>Four cooks, twelve orders. You choose who gets each one. Every cook has a quirk, and nobody will tell you what it is.</p>'
        + `<div class="tp-row">${btn('open', 'Open the kitchen')}</div>`,
      service: () => `<div class="tp-ticket">${dishSvg(order())}<h3><small>Order ${saved.picks.length + 1} of ${ORDERS}</small>${esc(DISHES[order()].name)}</h3></div>`
        + `<p class="tp-last">${esc(lastWords() || 'Who gets it?')}</p>`
        + `<div class="tp-cooks">${COOKS.map((c, i) => `<button type="button" class="tp-cook" data-tp="give" data-v="${i}" aria-label="${esc(`${c.name}. ${notesWords(i) || 'Nothing made yet'}`)}">`
          + `${cookSvg(c, faceOf(i))}<strong>${c.name}</strong>${notesHtml(i)}</button>`).join('')}</div>`,
      guess: () => {
        const i = saved.guesses.length;
        return `${i ? '' : `<p>${esc(`${lastWords()} That was the last order.`)}</p>`}<div class="tp-who">${cookSvg(COOKS[i], 'neutral')}<div><h3>What is ${COOKS[i].name} like?</h3>${notesHtml(i)}</div></div>`
          + `<div class="tp-row">${night.choices.map((q) => btn('guess', QUIRKS[q].short, q)).join('')}</div>`;
      },
      end: () => `<h3>${esc(wentWords(howItWent(night, plates, saved.guesses)))}</h3><ul class="tp-end">${COOKS.map((c, i) => {
        const right = saved.guesses[i] === night.quirks[i];
        return `<li data-right="${right}">${cookSvg(c, right ? 'happy' : 'neutral')}<span>${c.name}: ${esc(quirkWords(night, i))}.<small>${
          right ? 'You knew.' : `You said: ${esc(QUIRKS[saved.guesses[i]]?.short || 'nothing')}.`}</small></span></li>`;
      }).join('')}</ul><div class="tp-row">${btn('open', 'Another night, new quirks')}</div>`,
    };
    function draw({ fresh = false } = {}) {
      if (dead || !root) return;
      root.dataset.phase = phase();
      root.innerHTML = HTML[phase()]();
      root.scrollTop = 0;
      if (fresh) light.restart();
      if (saved && plates.length) score.set(plates.filter((p) => p.q === 3).length, { detail: `${plates.length} of ${ORDERS} orders` });
      listen(); armClock();
    }

    // ---- playing ------------------------------------------------------------------------------------------------------------
    function open() {
      keep({ seed: 1 + Math.floor(rand() * 2147483646), level: level(), picks: [], guesses: [] });
      draw({ fresh: true });
      say(`The kitchen is open. ${orderWords()}`);
    }
    function give(i) {
      if (phase() !== 'service') return;
      keep({ ...saved, picks: [...saved.picks, COOKS[i] ? i : -1] });
      draw({ fresh: true });
      say(`${lastWords()} ${phase() === 'service' ? orderWords() : `That was the last order. What is ${COOKS[0].name} like?`}`);
    }
    function guess(q) {
      if (phase() !== 'guess' || !night.choices.includes(q)) return;
      keep({ ...saved, guesses: [...saved.guesses, q] });
      draw({ fresh: true });
      say(phase() === 'guess' ? `What is ${COOKS[saved.guesses.length].name} like?`
        : `${wentWords(howItWent(night, plates, saved.guesses))} ${COOKS.map((c, i) => `${c.name}: ${quirkWords(night, i)}.`).join(' ')}`);
    }
    function onClick(e) {
      const b = e.target?.closest?.('[data-tp]');
      if (!b || !root.contains(b)) return;
      playing = true;
      if (b.dataset.tp === 'open') open(); else if (b.dataset.tp === 'give') give(Number(b.dataset.v)); else guess(b.dataset.v);
    }
    function armClock() {
      if (clock != null) clearT(clock);
      clock = null;
      if (dead || hidden || !playing || !Number(cfg.clockMs) || phase() !== 'service') return;
      clock = setT(() => { clock = null; give(-1); }, Number(cfg.clockMs));
    }

    // ---- by voice: a cook's name gives them the order; "another night" opens again ----------------------------------------
    function listen() {
      const open = playing && !hidden && !dead && phase() !== 'guess';
      if (!open && !listening) return;
      listening = open;
      const words = phase() === 'service' ? COOKS.map((c) => c.id) : ['open the kitchen', 'another night'];
      try { bus.publish(SPEECH_GRAMMAR_TOPIC, { source: TYPE, instanceId: ctx.instanceId || null, phase: open ? phase() : 'idle', open, words: open ? [...words, UNKNOWN_WORD] : [] }); }
      catch { /* nobody listening */ }
    }
    function heard(p) {
      if (dead || !listening) return;
      const t = String(p?.text || '').toLowerCase();
      if (phase() === 'service') { const i = cookNamed(t); if (i >= 0) give(i); } else if (/\b(open the kitchen|another night)\b/.test(t)) open();
    }

    return {
      init() {
        const doc = mount.ownerDocument;
        ensureStartStyle(doc); ensureStyle(doc);
        cfg = configOf(state?.get?.()); saved = readNight(state?.get?.()?.night); work();
        mount.innerHTML = '<div class="tp-box"><div class="tp" data-the-pass role="group"></div></div>';
        root = mount.querySelector('.tp');
        root.setAttribute('aria-label', TITLE);
        root.addEventListener('click', onClick);
        light = createWalkLight(root, { settings: () => cfg, ctx, flash: () => flashLimit(ctx), setTimer: setT, clearTimer: clearT });
        score = createScoreSource(bus, { source: TYPE, label: `${TITLE}: clean plates`, instance: ctx.instanceId || null });
        offs.push(bindWalk(bus, TYPE, light), bus.subscribe(SPEECH_ANSWER_TOPIC, heard));
        draw();
        offState = state?.subscribe?.((s) => {
          const was = JSON.stringify([cfg, saved]);
          cfg = configOf(s || {}); saved = readNight(s?.night); work();
          if (JSON.stringify([cfg, saved]) !== was) draw();
        });
      },
      onHide() { hidden = true; if (clock != null) clearT(clock); clock = null; light.sleep(); listen(); state?.flush?.(); },
      onShow() { hidden = false; listen(); armClock(); },
      destroy() {
        dead = true;
        if (clock != null) clearT(clock);
        listen();
        for (const off of [...offs, offState]) { if (typeof off === 'function') off(); }
        light?.destroy(); score?.destroy(); start.destroy();
        root?.removeEventListener('click', onClick);
        mount.innerHTML = '';
      },
      __probe: () => ({ phase: phase(), saved, night, plates, cfg: { ...cfg }, listening, waiting: clock != null, lit: light?.current() || null }),
    };
  },
);
