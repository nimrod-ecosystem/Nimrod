// modules/pico.js - A PICO, OR ANY SMALL BOARD RUNNING MICROBLOCKS, AS A BOX WITH WIRES (row 2.918, beta). Mike, 2026-12-31: "any step in the process you
// want to be able to either do in Nimrod or drag in from somewhere else."
//
// A real button in somebody's hand sets off anything here, and anything here lights a real light. The board's own program is made in MicroBlocks and
// stays there: the two know each other only by the messages they send (../microblocks.js).
//
// CHECKED FIRST: modules/studio.js is the same thing for MIDI, and this is its shape: places with an OUT and an IN port each, which the Module Maker's
// wires (maker_project.js) and the Edit panel's (wires.js) already reach. What was missing is a wire saying which message it is: ports.js nameEnds.
//
// *** UNPLUGGED, THE BOX AND ITS WIRES STAY, *** and it says so. Plugged in again, it goes on.
// Nothing is opened until somebody presses "Use my board", and the browser itself asks which.

import { registerModule } from '../module.js';
import { createBoard, createPace, WORDS_MOST } from '../microblocks.js';
import { flashLimit } from '../flash_limit.js';
import { createPorts, nameEnds } from '../ports.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { esc } from '../esc.js';

export const TYPE = 'pico';
export const TITLE = 'Pico board';
export const PLACES = 8;                 // each way. The PicoBricks board has about ten parts, and a list much longer is slow to walk with one switch. A guess
const nums = Array.from({ length: PLACES }, (_, i) => i + 1);
export const PICO_PORTS = [
  ...nums.map((n) => ({ id: `m${n}`, direction: 'out', class: 'event', type: 'signal', label: `Message ${n} from the board` })),
  ...nums.map((n) => ({ id: `say${n}`, direction: 'in', class: 'event', type: 'signal', label: `Message ${n} to the board` })),
];
/** What a new one has: a button and a light, the first two things anybody tries. */
export const FIRST = Object.freeze({ heard: ['button pressed', 'button let go'], said: ['light on', 'light off'] });
export const SETTINGS = [
  { key: 'every', label: 'Show every USB device when picking', kind: 'toggle', default: false, level: 'standard', note: 'For a board that is not a Pico but runs MicroBlocks, such as a micro:bit.' },
];
const clean = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, WORDS_MOST).trim() : '');
/** The messages as kept, checked: { heard, said }, eight places each, '' where there is none. PURE. */
export function messagesOf(row) {
  const list = (side) => { const kept = Array.isArray(row?.[side]) ? row[side] : FIRST[side], seen = new Set();
    return nums.map((_, i) => { const w = clean(kept[i]), k = w.toLowerCase(); if (!w || seen.has(k)) return ''; seen.add(k); return w; }); };
  return { heard: list('heard'), said: list('said') };
}
const WORDS = {
  none: 'This browser can’t reach a USB device. Chrome and Edge on a computer can.',
  off: 'Plug in the board, then press “Use my board”.',
  asking: 'Plugged in. Waiting for it to answer. If it doesn’t, it may not have MicroBlocks on it yet.',
  here: 'The board is here.',
  quiet: 'The board stopped answering. Unplug it and plug it in again.',
  unplugged: 'The board is not plugged in. Its wires are kept, and it goes on when it is back.',
  busy: 'Something else is using the board. Close MicroBlocks, or the other page that has it, and try again.',
};

const STYLE_ID = 'pico-style';
const CSS = `
.pb{box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:.5rem;display:flex;flex-direction:column;gap:.6rem;color:var(--text);font-family:var(--font);outline:none}
.pb *{box-sizing:border-box}
.pb p,.pb h3{margin:0}.pb h3{font-size:1rem}
.pb:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.pb .is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.pb-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.pb-say{min-height:1.4em;font-size:1.1rem}
.pb-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr));gap:.8rem;align-items:start}
.pb-side{display:flex;flex-direction:column;gap:.5rem;min-width:0}
.pb ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.5rem}
.pb ul li{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center;padding:.5rem;min-width:0;border:2px solid var(--see-line,var(--border, currentColor));border-radius:.6rem}
.pb input{flex:1 1 9rem;min-width:0;min-height:44px;padding:0 .4rem;font:inherit;color:var(--text);background:var(--see-box,var(--surface));border:2px solid var(--see-line,var(--border, currentColor));border-radius:.5rem}
.pb ol{margin:.4rem 0;padding-left:1.8rem}
.pb summary{min-height:44px;padding:.6rem 0;cursor:pointer}
`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', settings: SETTINGS, ports: PICO_PORTS,
    description: 'a small board on a USB cable, such as a Raspberry Pi Pico. Its button can set off anything here, and anything here can light its light.' },
  (ctx) => {
    const { mount, bus, state } = ctx; const timers = { ...(ctx.setTimer ? { setTimer: ctx.setTimer } : {}), ...(ctx.clearTimer ? { clearTimer: ctx.clearTimer } : {}), ...(ctx.now ? { now: ctx.now } : {}) };
    let root = null, walk = null, ports = null, dead = false, list = messagesOf({}), other = '';
    const offs = [], times = {};
    const here = () => { try { return state?.get?.() || {}; } catch { return {}; } };
    const $ = (q) => root.querySelector(q);
    const save = (patch) => { try { state?.set?.(patch); } catch (err) { console.error('pico: setting', err); } };
    const btn = (act, label, extra = '') => `<button type="button" class="n-btn is-tool" data-act="${act}" data-walk-key="${act}"${extra}>${label}</button>`;
    const tell = (words) => { if (root) $('[data-say]').textContent = words; };
    const pace = createPace({ limit: () => flashLimit(ctx), pass: (i) => { if (!dead) ports?.emit(`m${i + 1}`, true); }, ...timers });
    const board = createBoard({ ...(ctx.nav ? { nav: ctx.nav } : {}), ...(ctx.openSerial ? { open: ctx.openSerial } : {}), ...timers, every: () => here().every === true,
      changed(s) { if (dead) return; draw(); tell(WORDS[s]); },
      heard(raw) {
        if (dead) return; const words = clean(raw), i = words ? list.heard.findIndex((w) => w.toLowerCase() === words.toLowerCase()) : -1;
        if (i < 0) { if (words && words !== other) { other = words; draw(); } return; }
        times[i] = (times[i] || 0) + 1; paint(); pace.take(i);
      } });
    const on = () => !['none', 'off'].includes(board.state());

    /** What each wire end is called, for whoever shows the wires. */
    function name() {
      if (!ctx.rootBus) return; const words = {};
      list.heard.forEach((w, i) => { words[`m${i + 1}`] = w && `From the board: ${w}`; });
      list.said.forEach((w, i) => { words[`say${i + 1}`] = w && `To the board: ${w}`; });
      nameEnds(ctx.rootBus, ctx.instanceId, words);
    }
    const keep = () => { save({ heard: [...list.heard], said: [...list.said] }); name(); };
    function sendTo(i) { const w = list.said[i]; return !!w && board.send(w); }

    function draw() {
      if (dead || !root) return;
      const page = $('[data-page]'), doc = root.ownerDocument, was = page.contains(doc.activeElement) ? doc.activeElement.dataset.walkKey : null, open = !!$('details')?.open, s = board.state();
      const rows = (side) => list[side].map((w, i) => (!w ? '' : `<li><input type="text" maxlength="${WORDS_MOST}" data-side="${side}" data-i="${i}" data-walk-key="${side}:${i}" value="${esc(w)}" aria-label="${side === 'heard' ? 'A message from the board' : 'A message to the board'}">`
        + `${side === 'said' ? btn(`send:${i}`, 'Send it', ` aria-label="Send it: ${esc(w)}"${s === 'here' ? '' : ' disabled'}`) : `<span data-count="${i}"></span>`}${btn(`gone-${side}:${i}`, 'Remove', ` aria-label="Remove: ${esc(w)}"`)}</li>`)).join('');
      const full = (side) => !list[side].includes('');
      page.innerHTML = `<div class="pb-row">${s === 'none' ? '' : btn('on', on() ? 'Stop using it' : 'Use my board', ` aria-pressed="${on()}"`)}${['busy', 'unplugged', 'asking', 'quiet'].includes(s) ? btn('pick', 'Pick the board again') : ''}</div>`
        + `${other ? `<div class="pb-row"><span>The board also said “${esc(other)}”.</span>${full('heard') ? '' : btn('learn', 'Add it')}</div>` : ''}`
        + `<div class="pb-two"><section class="pb-side" aria-label="From the board"><h3>From the board</h3><ul>${rows('heard')}</ul>${full('heard') ? '' : `<div class="pb-row">${btn('add:heard', 'Add a message from the board')}</div>`}</section>`
        + `<section class="pb-side" aria-label="To the board"><h3>To the board</h3><ul>${rows('said')}</ul>${full('said') ? '' : `<div class="pb-row">${btn('add:said', 'Add a message to the board')}</div>`}</section></div>`
        + `<details${open ? ' open' : ''}><summary>What to put on the board</summary><p>In MicroBlocks, with the PicoBricks library, make three stacks. The words have to be the same as the ones here.</p><ol>`
        + `<li>When “PicoBricks button”: broadcast “button pressed”, wait until not “PicoBricks button”, broadcast “button let go”.</li><li>When “light on” received: PicoBricks set red LED, on.</li><li>When “light off” received: PicoBricks set red LED, off.</li></ol>`
        + `<p>Then close MicroBlocks, or press its USB button to let go of the board. Only one page can use it at a time.</p></details>`;
      if (was) (page.querySelector(`[data-walk-key="${doc.defaultView.CSS.escape(was)}"]`) || root).focus({ preventScroll: true });
      paint();
    }
    function paint() { if (dead || !root) return; for (const el of root.querySelectorAll('[data-count]')) { const n = times[el.dataset.count] || 0, t = !n ? 'Not heard yet' : n === 1 ? 'Heard once' : `Heard ${n} times`; if (el.textContent !== t) el.textContent = t; } }

    function add(side, words = '') {
      const i = list[side].indexOf(''); if (i < 0) return false;
      let w = words, n = i + 1; while (!w || list[side].some((x) => x.toLowerCase() === w.toLowerCase())) { w = `message ${n}`; n += 1; }
      list[side][i] = w; delete (side === 'heard' ? times : {})[i]; keep(); draw(); return i;
    }
    function press(act) {
      if (dead) return false; const [verb, arg] = act.split(':'), i = Number(arg);
      if (act === 'on' && on()) { save({ using: false }); board.stop(); return true; }
      if (act === 'on' || act === 'pick') { board.choose().then((ok) => { if (!dead && ok) save({ using: true }); }); return true; }
      if (act === 'learn') { const w = other; other = ''; if (add('heard', w) === false) return false; tell(`“${w}” is added.`); return true; }
      if (verb === 'add') { const at = add(arg); if (at === false) return false; const el = $(`[data-side="${arg}"][data-i="${at}"]`); el.focus({ preventScroll: true }); el.select(); tell('Added. Type the words the program on the board uses.'); return true; }
      if (verb === 'send') { const w = list.said[i]; tell(sendTo(i) ? `“${w}” was sent.` : `“${w}” was not sent. ${WORDS[board.state()]}`); return true; }
      const side = verb === 'gone-heard' ? 'heard' : verb === 'gone-said' ? 'said' : null;
      if (side && list[side][i]) { const w = list[side][i]; list[side][i] = ''; if (side === 'heard') delete times[i]; keep(); draw(); tell(`“${w}” is removed.`); return true; }
      return false;
    }
    function rename(side, i, raw) {
      const w = clean(raw), was = list[side][i]; if (w === was) { draw(); return; }
      if (!w || list[side].some((x, k) => k !== i && x.toLowerCase() === w.toLowerCase())) { draw(); tell(w ? `There is a “${w}” already.` : 'A message needs words.'); return; }
      list[side][i] = w; if (side === 'heard') delete times[i]; keep(); draw(); tell(`It is “${w}” now.`);
    }

    return {
      async init() {
        try { await state?.load?.(); } catch { /* nothing kept here */ }
        if (dead) return; const doc = mount.ownerDocument;
        if (!doc.getElementById(STYLE_ID)) { const el = doc.createElement('style'); el.id = STYLE_ID; el.textContent = CSS; doc.head.append(el); }
        list = messagesOf(here());
        mount.innerHTML = `<div class="pb" tabindex="0" role="group" aria-label="${TITLE}"><p class="pb-say" data-say role="status"></p><div data-page style="display:contents"></div></div>`; root = mount.firstElementChild;
        walk = createControlWalk(root, { selector: 'button, input, summary', sections: '.pb-side', keep: true });
        const listen = (what, fn) => { root.addEventListener(what, fn); offs.push(() => root.removeEventListener(what, fn)); };
        listen('click', (e) => { const b = e.target.closest?.('[data-act]'); if (b && !b.disabled) press(b.dataset.act); });
        listen('change', (e) => { const d = e.target.dataset || {}; if (d.side) rename(d.side, Number(d.i), e.target.value); });
        if (ctx.rootBus) {
          ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: PICO_PORTS } }); offs.push(() => ports.dispose());
          for (const n of nums) ports.on(`say${n}`, () => sendTo(n - 1));
          name(); offs.push(() => nameEnds(ctx.rootBus, ctx.instanceId, null));
        }
        offs.push(bindWalk(bus, TYPE, walk));
        // The same panel changed on another screen of this login.
        const off = state?.subscribe?.(() => { if (dead) return; const next = messagesOf(here()); if (JSON.stringify(next) !== JSON.stringify(list)) { list = next; name(); draw(); } }); if (typeof off === 'function') offs.push(off);
        draw(); tell(WORDS[board.state()]);
        if (here().using === true) await board.resume();
      },
      onHide() { try { state?.flush?.(); } catch { /* fine */ } },
      destroy() {
        if (dead) return; dead = true; pace.end(); board.destroy();
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        try { state?.flush?.(); } catch { /* fine */ } walk?.destroy(); root = null; mount.innerHTML = '';
      },
      __press: press, __probe: () => ({ state: board.state(), list: { heard: [...list.heard], said: [...list.said] }, times: { ...times }, other }),
    };
  },
);
