// modules/spell_it_out.js — SPELL IT OUT: spelling a name, a street or an email to somebody, one letter at a time (game jam round two,
// row 2.772, made by Footnote).
//
// For a phone call, a form at a counter, or a voice that has to read it to somebody: keep the few things you spell often, press
// one, and it shows (and says, if wanted) each letter in turn with a plain word beside it, "M, as in moon", at your own pace.
// Numbers are said as words, and the signs an email or an address needs (@ . - _ ' / & + #) by their names.
//
// CHECKED FIRST (2026-12-25): `register.py --find phonetic`, `nato`, `spell`, `letter`, `keyboard`, `morse`, `dictat`, then the
// catalog. `spelling` is a game (a word is said and the player spells it); `keyboard` shows what each key does; `didyouknow`
// spells a word before its meaning. Nothing spells out a person's own text for somebody else. So this is new.
//
// BUILT FROM THE SHARED PARTS (GAME_JAM_2 rule 5): the one walk for a switch (control_walk.js), the screen's voice
// (ctx.output.say), the person's own row (ctx.state), settings declared as data (drawn by the one settings menu), theme roles.
// Nothing else new: no settings screen of its own, no sound of its own.
//
// THE WORDS beside the letters are this file's own, chosen to be easy to hear and nobody's name. The radio alphabet (ICAO's)
// is left out on purpose: two of its words are names the public repo's name guard holds back, and the guard is not ours to
// get round. It can be added later as a choice, if Mike says so.
//
// EVERY WAY IN: one switch (next / prev walk the buttons, select presses the lit one; the first press lights, it does not
// press), voice (the words in VOICE), touch and a keyboard (ordinary buttons and fields). Nothing needs a quick press: in the
// default "at your pace" mode nothing moves until a press. LEFT ALONE it shows the list of things kept, and waits on nobody.

// INSIDE A TALKING BOARD (2026-12-25). Mike: "take this word and put it into the spell it out ... let me spell it to them, and let me get back to
// my AAC board." board.js mounts this over itself with `ctx.spell = { text, done }`: it opens on that word, its last button says "Back to
// the board", and `done()` is called instead of showing the list, which belongs to the panel of its own and is not read or written here.

import { registerModule } from '../module.js';
import { createMarkedButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';   // its buttons on the bar while it is picked
import { createControlWalk, bindWalk, walkVerbs } from '../control_walk.js';
import { esc } from '../quiz_flow.js';

export const TYPE = 'spell_it_out';
export const TITLE = 'Spell It Out';
// The most things kept. Fixed, and why: with one switch a list is walked one stop at a time, so a long list is slow to use,
// and the few things a person spells to others (a name, a street, an email, a number) fit well inside it.
export const ITEMS_MAX = 24;
export const TEXT_MAX = 80;
export const LABEL_MAX = 30;

// The walk's three verbs, and four of the site's own verbs for the spelling itself: right is the next letter, left the one
// before, up says it again, back closes it.
export const VERBS = Object.freeze({ ...walkVerbs(TYPE), right: `${TYPE}/letter`, left: `${TYPE}/back_letter`,
  up: `${TYPE}/again`, back: `${TYPE}/close` });
export const VOICE = Object.freeze({ next: 'next', previous: 'prev', press: 'select', letter: 'right', again: 'up', done: 'back' });

export const AS_IN = Object.freeze({
  A: 'apple', B: 'boy', C: 'cat', D: 'dog', E: 'egg', F: 'fish', G: 'goat', H: 'house', I: 'ice', J: 'jam', K: 'kite',
  L: 'lemon', M: 'moon', N: 'nest', O: 'orange', P: 'pie', Q: 'queen', R: 'rain', S: 'sun', T: 'table', U: 'umbrella',
  V: 'violin', W: 'water', X: 'xylophone', Y: 'yellow', Z: 'zebra',
});
export const DIGITS = Object.freeze(['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']);
export const SIGNS = Object.freeze({
  ' ': 'space', '@': 'at sign', '.': 'dot', '-': 'dash', '_': 'underscore', "'": 'apostrophe', '/': 'slash', '&': 'and sign',
  '+': 'plus', '#': 'number sign', ',': 'comma',
});

export const DEFAULTS = Object.freeze({
  style: 'words',
  advance: 'press',
  stepMs: 3000,
  sayAloud: true,
  sayWholeFirst: true,
  capitals: false,
});

const SETTINGS = [
  { key: 'style', label: 'How each letter is given', kind: 'choice', default: DEFAULTS.style, level: 'essential',
    options: [{ value: 'words', label: 'With a word: M, as in moon' }, { value: 'letters', label: 'The letter alone' }] },
  { key: 'advance', label: 'Going to the next letter', kind: 'choice', default: DEFAULTS.advance, level: 'essential',
    options: [{ value: 'press', label: 'When I press (at my pace)' }, { value: 'auto', label: 'By itself, one after another' }] },
  { key: 'stepMs', label: 'By itself: time on each letter', kind: 'number', default: DEFAULTS.stepMs,
    min: 1000, max: 15000, step: 500, displayScale: 1000, unit: 'seconds', level: 'standard',
    note: 'Only when the next letter comes by itself. Longer gives the other person time to write.' },
  { key: 'sayAloud', label: 'Say each letter aloud', default: DEFAULTS.sayAloud, level: 'essential', onLabel: 'On', offLabel: 'Off (shown only)' },
  { key: 'sayWholeFirst', label: 'Say the whole thing before spelling it', default: DEFAULTS.sayWholeFirst, level: 'standard',
    onLabel: 'On', offLabel: 'Off' },
  { key: 'capitals', label: 'Say which letters are capitals', default: DEFAULTS.capitals, level: 'standard',
    onLabel: 'On', offLabel: 'Off (an email does not care)' },
  PANEL_BUTTONS_FIELD,
];

// ---- the rules: plain functions, no DOM ------------------------------------------------------------------------
/** One character, as shown and as said. */
export function partFor(ch, { style = 'words', capitals = false } = {}) {
  const c = String(ch || '');
  const up = c.toUpperCase();
  if (/^[A-Za-z]$/.test(c)) {
    const cap = capitals && c !== c.toLowerCase();
    const head = cap ? `capital ${up}` : up;
    return { show: up, as: style === 'words' ? `as in ${AS_IN[up]}` : '', say: style === 'words' ? `${head}, as in ${AS_IN[up]}.` : `${head}.`, kind: 'letter' };
  }
  if (/^[0-9]$/.test(c)) return { show: c, as: DIGITS[Number(c)], say: `${DIGITS[Number(c)]}.`, kind: 'number' };
  if (SIGNS[c]) return { show: c === ' ' ? '␣' : c, as: SIGNS[c], say: `${SIGNS[c]}.`, kind: 'sign' };
  return { show: c, as: '', say: `${c}.`, kind: 'other' };
}
/** The text cut into the characters to give, each once in order. Runs of spaces are one space; ends are trimmed. */
export function partsOf(text) {
  return [...String(text || '').replace(/\s+/g, ' ').trim()];
}
/** A kept thing, cleaned. */
export function cleanItem(raw = {}) {
  const text = String(raw.text || '').replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX);
  const label = String(raw.label || '').replace(/\s+/g, ' ').trim().slice(0, LABEL_MAX);
  return text ? { id: String(raw.id || `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`), label, text } : null;
}
export function cleanItems(list) {
  const out = [];
  for (const r of Array.isArray(list) ? list : []) { const c = cleanItem(r); if (c && out.length < ITEMS_MAX) out.push(c); }
  return out;
}

const STYLE_ID = 'spell-it-out-style';
const CSS = `
.sio{height:100%;overflow:auto;padding:.6rem;color:var(--text);font-family:var(--font);display:flex;flex-direction:column;gap:.6rem;
  container-type:inline-size}
.sio [hidden]{display:none !important}
.sio button,.sio input{font:inherit}
.sio button{min-height:48px;padding:.3em .9em;border-radius:10px;border:3px solid var(--see-line,var(--border));background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);
  color:var(--text-strong, var(--text));font-weight:700;cursor:pointer}
.sio button:focus-visible,.sio input:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:2px}
.sio .is-scan{outline:4px solid var(--scan-ring, var(--focus, var(--accent)));outline-offset:2px}
.sio-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(14em,1fr));gap:.5rem}
.sio-item{width:100%;text-align:left;display:grid;gap:.1em}
.sio-item b{font-size:1.05em}
.sio-item span{font-weight:500;overflow-wrap:anywhere;color:var(--text)}
.sio-empty{margin:0;color:var(--text)}
.sio-add{display:grid;gap:.4rem;padding:.6rem;border:2px solid var(--border);border-radius:10px;background:var(--surface-alt, var(--surface))}
.sio-add label{display:grid;gap:.15em;font-weight:600}
.sio-add input{min-height:44px;padding:.2em .5em;border-radius:8px;border:2px solid var(--border);background:var(--surface);color:var(--text)}
.sio-row{display:flex;flex-wrap:wrap;gap:.4rem}
.sio details{border-top:2px solid var(--border);padding-top:.4rem}
.sio summary{cursor:pointer;font-weight:700;min-height:44px;display:flex;align-items:center}
.sio-show{display:flex;flex-direction:column;align-items:center;gap:.6rem;text-align:center;flex:1}
.sio-whole{margin:0;font-size:clamp(18px,5cqi,34px);font-weight:700;letter-spacing:.06em;overflow-wrap:anywhere;color:var(--text-strong, var(--text))}
.sio-whole span{padding:0 .04em;border-radius:4px}
.sio-whole .sio-now{background:var(--accent);text-shadow:none;color:var(--on-accent, var(--bg))}
.sio-whole .sio-done{opacity:.6}
.sio-big{display:grid;place-items:center;min-width:min(100%,14em);padding:.4em 1em;border-radius:14px;border:3px solid var(--border);
  background:var(--surface)}
.sio-letter{font:900 clamp(56px,22cqi,180px)/1 var(--font);color:var(--text-strong, var(--text))}
.sio-as{font-size:clamp(18px,5.5cqi,40px);font-weight:700}
.sio-count{margin:0;color:var(--text)}
.sio-btns{display:flex;flex-wrap:wrap;justify-content:center;gap:.5rem}
.sio-btns button:first-child{border-color:var(--accent)}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

registerModule(
  { type: TYPE, title: TITLE, core: 'new',
    description: 'Spell a name, a street or an email to somebody: each letter in turn, with a plain word beside it, at your pace.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: VOICE },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const later = ctx.later || ((fn, ms) => setTimeout(fn, ms));
    const cancelLater = ctx.cancelLater || ((h) => clearTimeout(h));
    let cfg = { ...DEFAULTS };
    let items = [];
    let spelling = null;          // { text, label, parts: [...], at }
    let timer = null, dead = false, hidden = false;
    let root = null, walk = null;
    const offs = [];

    function say(text) {
      if (!cfg.sayAloud || !text || typeof ctx.output?.say !== 'function') return;
      try { ctx.output.say(text, { source: TYPE }); } catch (err) { console.error(`${TYPE}: say`, err); }
    }
    function save() { try { state?.set?.({ items }); } catch (err) { console.error(`${TYPE}: save`, err); } }
    function stopTimer() { if (timer != null) { try { cancelLater(timer); } catch { /* gone */ } } timer = null; }
    function arm() {
      stopTimer();
      if (dead || hidden || !spelling || cfg.advance !== 'auto' || spelling.at >= spelling.parts.length) return;
      timer = later(() => { timer = null; nextLetter(); }, Number(cfg.stepMs) || DEFAULTS.stepMs);
    }
    const part = (i) => partFor(spelling.parts[i], cfg);

    // ---- the spelling ----------------------------------------------------------------------------------------------
    function begin(text, label = '') {
      const parts = partsOf(text);
      if (!parts.length) return;
      spelling = { text: parts.join(''), label, parts, at: 0 };
      if (cfg.sayWholeFirst) say(`${label ? `${label}: ` : ''}${spelling.text}. Spelled:`);
      say(part(0).say);
      render(); arm();
    }
    function nextLetter() {
      if (!spelling) return;
      if (spelling.at < spelling.parts.length - 1) { spelling.at++; say(part(spelling.at).say); }
      else { spelling.at = spelling.parts.length; say('That is all of it.'); }
      render(); arm();
    }
    function backLetter() {
      if (!spelling) return;
      spelling.at = Math.max(0, Math.min(spelling.at, spelling.parts.length) - 1);
      say(part(spelling.at).say);
      render(); arm();
    }
    function again() {
      if (!spelling) return;
      if (spelling.at >= spelling.parts.length) { spelling.at = 0; say(part(0).say); render(); arm(); return; }
      say(part(spelling.at).say);
      arm();
    }
    const nested = typeof ctx.spell?.done === 'function' ? ctx.spell : null;
    const doneLabel = nested ? 'Back to the board' : 'Done';
    function close() {
      stopTimer();
      if (nested) { try { nested.done(); } catch (err) { console.error(`${TYPE}: back`, err); } return; }
      spelling = null; render();
    }

    // ---- the list ----------------------------------------------------------------------------------------------------
    function keep(text, label) {
      const it = cleanItem({ text, label: label || text });
      if (!it) return null;
      if (items.length >= ITEMS_MAX) return null;
      items = [...items, it];
      save();
      return it;
    }
    function remove(id) { items = items.filter((x) => x.id !== id); save(); render(); }

    // ---- drawing -------------------------------------------------------------------------------------------------------
    function listHtml() {
      const list = items.length
        ? `<ul class="sio-list">${items.map((x) => `<li><button type="button" class="sio-item" data-bar-wakes data-spell="${esc(x.id)}">`
          + `<b>${esc(x.label || x.text)}</b>${x.label && x.label !== x.text ? `<span>${esc(x.text)}</span>` : ''}</button></li>`).join('')}</ul>`
        : '<p class="sio-empty">Nothing kept yet. Type something below, then Spell it, or Keep it for next time.</p>';
      const full = items.length >= ITEMS_MAX;
      return `${list}<form class="sio-add" data-add>`
        + `<label>Spell this<input name="text" maxlength="${TEXT_MAX}" autocomplete="off" spellcheck="false"></label>`
        + `<label>A name for it, if you keep it<input name="label" maxlength="${LABEL_MAX}" autocomplete="off"></label>`
        + `<div class="sio-row"><button type="submit" value="spell" data-bar-wakes>Spell it</button>`
        + `<button type="submit" value="keep" data-bar-wakes${full ? ' disabled' : ''}>Keep it</button></div>`
        + `${full ? `<p class="sio-empty">The list is full (${ITEMS_MAX}). Take one off to keep another.</p>` : ''}</form>`
        + (items.length ? `<details data-change><summary>Change the list</summary><div class="sio-row">${items.map((x) =>
          `<button type="button" data-remove="${esc(x.id)}">Take off “${esc(x.label || x.text)}”</button>`).join('')}</div></details>` : '');
    }
    function showHtml() {
      const s = spelling;
      const end = s.at >= s.parts.length;
      const p = end ? null : part(s.at);
      const whole = s.parts.map((c, i) => `<span class="${i === s.at ? 'sio-now' : i < s.at ? 'sio-done' : ''}">${esc(c === ' ' ? '\u00a0' : c)}</span>`).join('');
      return `<div class="sio-show" data-show>`
        + `<p class="sio-whole" aria-label="${esc(s.text)}">${whole}</p>`
        + `<div class="sio-big" role="status" aria-live="polite">${end
          ? '<span class="sio-as">That is all of it.</span>'
          : `<span class="sio-letter">${esc(p.show)}</span>${p.as ? `<span class="sio-as">${esc(p.as)}</span>` : ''}`}</div>`
        + `<p class="sio-count">${end ? `${esc(s.label || 'Done')}` : `${s.at + 1} of ${s.parts.length}`}</p>`
        + `<div class="sio-btns">${end
          ? '<button type="button" data-act="again" data-bar>Start over</button><button type="button" data-act="close" data-bar>' + doneLabel + '</button>'
          : '<button type="button" data-act="next" data-bar data-bar-does="next">Next letter</button><button type="button" data-act="again" data-bar>Say it again</button>'
            + `<button type="button" data-act="back" data-bar data-bar-does="prev"${s.at === 0 ? ' disabled' : ''}>Back a letter</button>`
            + `<button type="button" data-act="close" data-bar>${doneLabel}</button>`}</div></div>`;
    }
    // A redraw replaces the buttons, and the walk lights a redrawn stop's place without pressing it (control_walk.js). With
    // one switch that would make every letter two presses. So when a stop was lit, the light is put back on the same
    // button if it is still there, else on the one a switch user wants next: Next letter (or Start over) while spelling,
    // the thing just spelled on the list.
    let lastSpelled = null;
    function render() {
      if (dead || !root) return;
      const lit = walk?.current?.() || null;
      const key = lit?.dataset?.act ? `[data-act="${lit.dataset.act}"]` : lit?.dataset?.spell ? `[data-spell="${lit.dataset.spell}"]` : null;
      const keepOpen = !!root.querySelector('[data-change]')?.open;
      root.innerHTML = spelling ? showHtml() : listHtml();
      if (keepOpen && !spelling) { const d = root.querySelector('[data-change]'); if (d) d.open = true; }
      if (!lit || !walk) return;
      let el = key ? root.querySelector(key) : null;
      if (!el || el.disabled) {
        el = spelling ? root.querySelector('[data-act]:not([disabled])')
          : (lastSpelled && root.querySelector(`[data-spell="${lastSpelled}"]`)) || root.querySelector('[data-spell]');
      }
      if (el) walk.light(el); else walk.next();
    }

    const onClick = (e) => {
      if (dead) return;
      const t = e.target instanceof Element ? e.target : null;
      if (!t) return;
      const s = t.closest('[data-spell]');
      if (s) { const it = items.find((x) => x.id === s.dataset.spell); if (it) { lastSpelled = it.id; begin(it.text, it.label); } return; }
      const r = t.closest('[data-remove]');
      if (r) { remove(r.dataset.remove); return; }
      const a = t.closest('[data-act]');
      if (a) {
        const act = a.dataset.act;
        if (act === 'next') nextLetter(); else if (act === 'again') again(); else if (act === 'back') backLetter(); else if (act === 'close') close();
      }
    };
    const onSubmit = (e) => {
      const f = e.target?.closest?.('[data-add]');
      if (!f) return;
      e.preventDefault();
      const how = e.submitter?.value || 'spell';
      const text = f.elements.text.value;
      const label = f.elements.label.value;
      if (!partsOf(text).length) { f.elements.text.focus?.(); return; }
      if (how === 'keep') { const it = keep(text, label); if (it) begin(it.text, it.label); else render(); }
      else begin(text, label.trim());
    };

    const bar = createMarkedButtons(ctx, { picked: true, moves: ['next', 'prev', 'select'].map((v) => `${TYPE}/${v}`) });
    return {
      ...bar.impl,
      __probe: () => ({ items: items.map((x) => ({ ...x })), spelling: spelling ? { ...spelling, parts: [...spelling.parts] } : null,
        timer: timer != null, cfg: { ...cfg }, lit: walk?.current?.() || null }),
      init() {
        const doc = mount.ownerDocument || document;
        ensureStyle(doc);
        mount.innerHTML = `<div class="sio" data-sio aria-label="${TITLE}"></div>`;
        root = mount.querySelector('[data-sio]');
        root.addEventListener('click', onClick);
        root.addEventListener('submit', onSubmit);
        bar.attach(root);
        walk = createControlWalk(root);
        offs.push(bindWalk(bus, TYPE, walk));
        offs.push(bus.subscribe(VERBS.right, () => nextLetter()));
        offs.push(bus.subscribe(VERBS.left, () => backLetter()));
        offs.push(bus.subscribe(VERBS.up, () => again()));
        offs.push(bus.subscribe(VERBS.back, () => close()));
        const apply = (s = {}) => {
          const next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          const was = cfg.advance;
          cfg = next;
          bar.set(s);
          if (Array.isArray(s.items)) items = cleanItems(s.items);
          if (was !== cfg.advance) arm();
        };
        apply(state?.get?.() || {});
        state?.subscribe?.((s) => { apply(s || {}); render(); });
        if (nested && partsOf(nested.text).length) begin(nested.text); else render();
      },
      onResize() { /* the layout is all CSS */ },
      onHide() { hidden = true; stopTimer(); try { state?.flush?.(); } catch { /* nothing */ } },
      onShow() { hidden = false; arm(); },
      destroy() {
        dead = true;
        stopTimer();
        for (const off of offs) { try { off?.(); } catch { /* gone */ } }
        bar.destroy();
        try { walk?.destroy(); } catch { /* gone */ }
        root?.removeEventListener('click', onClick);
        root?.removeEventListener('submit', onSubmit);
      },
    };
  },
);
