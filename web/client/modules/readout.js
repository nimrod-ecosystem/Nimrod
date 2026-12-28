// readout.js — A READOUT: it shows what a wire brings it. Row 2.878.
//
// Mike, 2026-12-28: "clocks or timers or buttons ... so this button goes to that readout". Checked first (register.py --find readout; the
// modules list): Counter counts its own buttons and Scoreboard shows points, and neither shows whatever it is handed.
//
// ONE THING ONLY: it shows. Something that happens and says nothing more (a press) is counted, so the first press is a 1 and not a blank; a
// number is shown as a number, and words as words. What it shows is not kept: a reading is what is so now, and after a restart nothing has come
// yet. The count starts again too. Somebody who wants a count kept has the Counter, which does that.

import { registerModule } from '../module.js';
import { createPorts } from '../ports.js';

export const READOUT_PORTS = [
  { id: 'show', direction: 'in', class: 'continuous', type: 'any', hold: true, label: 'Show this' },
  { id: 'clear', direction: 'in', class: 'event', type: 'signal', label: 'Clear it' },
];
export const READOUT_SETTINGS = [
  { key: 'label', label: 'Words above it', kind: 'text', default: '', level: 'essential', maxLength: 60, placeholder: 'Presses' },
  { key: 'decimals', label: 'Numbers after the point', kind: 'number', default: 0, min: 0, max: 3, step: 1, level: 'standard' },
];

/** What a value looks like. `decimals` rounds; a time is shown as this browser writes one. PURE. */
export function readingOf(value, decimals = 0) {
  if (value instanceof Date) return value.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (typeof value === 'number') return Number.isFinite(value) ? value.toLocaleString(undefined, { maximumFractionDigits: Math.max(0, Math.min(3, decimals | 0)) }) : '';
  return value === null || value === undefined ? '' : String(value);
}

const CSS = `.rdo{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.3em;padding:.6em;box-sizing:border-box;text-align:center;
  color:var(--text);container-type:size;overflow:hidden}
.rdo-l{font-size:clamp(.9rem,7cqmin,2rem);color:var(--muted,var(--text))}
.rdo-l:empty{display:none}
.rdo-v{font-size:clamp(1.4rem,34cqmin,12rem);line-height:1.1;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;max-width:100%}
.rdo-v[data-long="1"]{font-size:clamp(1rem,9cqmin,3rem);line-height:1.3}`;

registerModule(
  { type: 'readout', title: 'Readout', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'Shows whatever you wire to it: how many times a button was pressed, the count, the time of day, or the words from another panel.',
    ports: READOUT_PORTS, settings: READOUT_SETTINGS },
  (ctx) => {
    const { mount, state } = ctx;
    let ports = null, off = null, now = null, count = 0;
    const paint = () => {
      const v = mount.querySelector('[data-value]'), l = mount.querySelector('[data-label]');
      if (!v) return;
      const s = state?.get?.() || {};
      const words = now === null ? '' : readingOf(now, Number(s.decimals) || 0);
      l.textContent = String(s.label || '');
      v.textContent = words || (now === null ? 'Nothing yet' : '');
      // Twelve letters is about what fits on one line at the big size in a square panel.
      v.dataset.long = v.textContent.length > 12 ? '1' : '0';
    };
    return {
      init() {
        mount.innerHTML = `<style>${CSS}</style><div class="rdo"><div class="rdo-l" data-label></div><div class="rdo-v" data-value></div></div>`;
        off = state?.subscribe?.(paint);
        paint();
        if (!ctx.rootBus) return;
        ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: READOUT_PORTS } });
        ports.on('show', (env) => {
          if (env.edge === 'release') return;
          now = env.value === true ? ++count : env.value;
          paint();
        });
        ports.on('clear', () => { now = null; count = 0; paint(); });
      },
      onResize() {},
      onHide() {},
      destroy() { ports?.dispose(); ports = null; try { off?.(); } catch { /* gone */ } mount.innerHTML = ''; },
    };
  },
);
