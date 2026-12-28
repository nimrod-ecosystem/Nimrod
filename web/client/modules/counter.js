// Counter — the OVERWRITE-state demo module (config/layout/settings kind).
//
// Its value lives in versioned last-write-wins state. It still demonstrates the
// bus seam: ONE sink on "counter/delta", driven by its own buttons plus whatever
// extra sources app.js wires (keyboard, switch) — with no change here.

import { registerModule } from '../module.js';
import { createPorts } from '../ports.js';

// What it can be wired to (row 2.878). The count is steady, so it has to say the range a wire spreads over a dial (links.js): 0 to 10, ten
// presses from one end to the other. It counts past ten as it always did; only the dial stops there.
export const COUNTER_PORTS = [
  { id: 'count', direction: 'out', class: 'continuous', type: 'number', range: [0, 10], label: 'The count' },
  { id: 'add', direction: 'in', class: 'event', type: 'number', cardinality: 'many', label: 'Add to it' },
  { id: 'reset', direction: 'in', class: 'event', type: 'signal', label: 'Back to 0' },
];

registerModule(
  // FALLBACK EXPOSURE: nothing outside the page has to be working.
  { dependsOn: 'none',
    type: 'counter', title: 'Counter', description: 'overwrite state — last-write-wins + version', ports: COUNTER_PORTS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let ports = null;

    const render = (value) => {
      const el = mount.querySelector('[data-count]');
      if (el) el.textContent = value;
    };

    function applyDelta(delta) {
      const n = Number(delta) || 0;
      if (!n) return;
      state.set({ count: (state.get().count || 0) + n });
    }

    return {
      init() {
        mount.innerHTML = `
          <div class="counter">
            <div class="count" data-count>0</div>
            <div class="row">
              <button class="cbtn" data-dec aria-label="decrease">–</button>
              <button class="cbtn" data-inc aria-label="increase">+</button>
            </div>
            <p class="kind-note">overwrite state · <code>counter/delta</code></p>
          </div>`;

        bus.subscribe('counter/delta', applyDelta);   // the module's one sink

        const buttons = bus.createSource('counter-buttons');
        bus.addBinding({
          source: 'counter-buttons', signal: 'press',
          topic: 'counter/delta', transform: (p) => p.dir,
        });
        mount.querySelector('[data-inc]').addEventListener('click', () => buttons.emit('press', { dir: +1 }));
        mount.querySelector('[data-dec]').addEventListener('click', () => buttons.emit('press', { dir: -1 }));

        if (ctx.rootBus) ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: COUNTER_PORTS } });
        ports?.on('add', (env) => applyDelta(env.value));
        ports?.on('reset', () => state.set({ count: 0 }));

        let told = null;
        state.subscribe((s) => {
          const n = s.count || 0;
          render(n);
          if (n !== told) { told = n; ports?.emit('count', n); }
        });
      },
      onResize() {},
      onHide() { state.flush(); },
      destroy() { ports?.dispose(); ports = null; },
    };
  },
);
