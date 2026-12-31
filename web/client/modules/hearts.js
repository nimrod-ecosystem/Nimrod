// modules/hearts.js — HEARTS, on any dashboard: how many are left (row 2.878, beta). What hearts are is ../hearts.js, and a game can use that by itself.
//
// Wire something to it that costs a heart or gives one back, and wire "No hearts left" to whatever should happen then. How many are left is kept, so a screen
// that restarts in the middle of a game does not hand everybody theirs back.
import { registerModule } from '../module.js';
import { createPorts } from '../ports.js';
import { HEARTS_MOST, HEARTS_START, changeHearts, fillHearts, heartsHtml, heartsOf, heartsWords } from '../hearts.js';
import { esc } from '../esc.js';

export const HEARTS_PORTS = [
  { id: 'left', direction: 'out', class: 'continuous', type: 'number', range: [0, HEARTS_MOST], label: 'How many are left' },
  { id: 'lost', direction: 'out', class: 'event', type: 'signal', label: 'A heart is lost' },
  { id: 'none', direction: 'out', class: 'event', type: 'signal', label: 'No hearts left' },
  { id: 'lose', direction: 'in', class: 'event', type: 'signal', label: 'Lose one' },
  { id: 'gain', direction: 'in', class: 'event', type: 'signal', label: 'Get one back' },
  { id: 'fill', direction: 'in', class: 'event', type: 'signal', label: 'Fill them all' },
];
export const HEARTS_SETTINGS = [
  { key: 'most', label: 'How many hearts', kind: 'number', default: HEARTS_START, min: 1, max: HEARTS_MOST, step: 1, level: 'essential' },
  { key: 'label', label: 'Words above them', kind: 'text', default: '', level: 'standard', maxLength: 60, placeholder: 'Player one' },
  // On. FOR: with nothing wired yet it still works, for a game at a table. AGAINST: in a finished game anybody could give themselves one, so it can be off.
  { key: 'buttons', label: 'Buttons to lose one and get one back', default: true, level: 'standard', onLabel: 'Shown', offLabel: 'Hidden' },
];

const CSS = `.ht{height:100%;box-sizing:border-box;padding:8px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(4px,3cqmin,18px);container-type:size;color:var(--text);text-align:center;overflow:hidden}
.ht [hidden]{display:none !important}
.ht-l{margin:0;font-size:clamp(14px,7cqmin,32px)}
.ht .nh{font-size:min(calc(88cqw / var(--n)), 46cqh, 160px);line-height:1;white-space:nowrap;color:var(--text-strong,var(--text))}
.ht-row{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
@container (max-height:170px){.ht-row,.ht-l{display:none}}`;

registerModule(
  { type: 'hearts', title: 'Hearts', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'How many hearts are left in a game. Wire in what costs one or gives one back, and wire out what happens at none.',
    ports: HEARTS_PORTS, settings: HEARTS_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let ports = null, off = null, told = null;
    const now = () => heartsOf(state?.get?.() || {});
    function to(next) {
      const was = now(); if (next.left === was.left) return;
      state?.set?.({ left: next.left });
      if (next.left < was.left) ports?.emit('lost');
      if (!next.left) ports?.emit('none');
    }
    const lose = () => to(changeHearts(now(), -1)), gain = () => to(changeHearts(now(), 1)), fill = () => to(fillHearts(now()));
    function paint() {
      const el = mount.querySelector('[data-hearts]'); if (!el) return;
      const h = now(), s = state?.get?.() || {}, words = mount.querySelector('[data-label]');
      el.style.setProperty('--n', h.most); el.innerHTML = heartsHtml(h);
      words.textContent = String(s.label || ''); words.hidden = !s.label;
      mount.querySelector('[data-buttons]').hidden = s.buttons === false;
      // Told in words when it changes, and not when it is first shown: nothing has happened yet.
      if (h.left !== told) { if (told !== null) mount.querySelector('[data-say]').textContent = heartsWords(h); told = h.left; ports?.emit('left', h.left); }
    }
    return {
      init() {
        const b = (act, label) => `<button type="button" class="n-btn is-game" data-act="${act}">${esc(label)}</button>`;
        mount.innerHTML = `<style>${CSS}</style><div class="ht"><p class="ht-l" data-label></p><div data-hearts></div><div class="ht-row" data-buttons>${b('lose', 'Lose one')}${b('gain', 'Get one back')}</div>
          <span role="status" data-say style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)"></span></div>`;
        mount.addEventListener('click', onClick);
        if (ctx.rootBus) {
          ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: HEARTS_PORTS } });
          for (const [id, f] of [['lose', lose], ['gain', gain], ['fill', fill]]) ports.on(id, (_, env) => { if (env.edge !== 'release') f(); });
        }
        paint(); off = state?.subscribe?.(paint);
        bus.subscribe('hearts/prev', lose); bus.subscribe('hearts/next', gain);
        // One switch has one press: it takes a heart, and at none it fills them again.
        bus.subscribe('hearts/select', () => (now().left ? lose() : fill()));
      },
      onResize() {},
      onHide() { state?.flush?.(); },
      destroy() { ports?.dispose(); ports = null; try { off?.(); } catch { /* gone */ } mount.removeEventListener('click', onClick); mount.innerHTML = ''; },
    };
    function onClick(e) { const act = e.target?.closest?.('[data-act]')?.dataset.act; if (act === 'lose') lose(); else if (act === 'gain') gain(); }
  },
);
