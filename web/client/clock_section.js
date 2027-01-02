// clock_section.js: "CLOCK ▸" ON THE BAR'S MODULES TAB: the small clock off or in a corner, and of what (row 2.954, 2027-01-01, beta).
//
// The same two rows the settings menu has on Display, and written where they write, so the two cannot differ: `shell.clock()` says what they
// say, and `shell.setClock()` is what they do (kiosk.js). On Modules because what it asks is which module. Over the panels, as the bar's
// other menus are (bar_menu.js). bar_tabs.js makes it, for both bars, so a bar with no tabs has the settings menu's rows alone.
import { createBarMenu } from './bar_menu.js';

const CSS_ID = 'nimrod-clock-section';
function ensureCss(doc) {
  if (doc.getElementById(CSS_ID)) return;
  const st = doc.createElement('style');
  st.id = CSS_ID;
  st.textContent = '.clk-mix{min-width:0;overflow:auto;display:flex;flex-direction:column;gap:8px;color:var(--bar-soft,#cfe0d6);font:.88rem system-ui,sans-serif}'
    + '.clk-mix[hidden],.clk-mix [hidden]{display:none!important}.clk-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}'
    + '.clk-head{flex:0 0 7em;font-weight:700}'
    + '.clk-mix button{font:inherit;color:var(--bar-text,#f3f7f4);background:transparent;border:1px solid var(--bar-edge,rgba(255,255,255,.22));border-radius:9px;padding:6px 10px;min-height:44px;min-width:44px;max-width:100%;cursor:pointer;overflow-wrap:anywhere}'
    + '.clk-mix button:hover{background:var(--bar-hover,rgba(255,255,255,.10))}'
    // Which one it is now: a tick and a thick edge, as on the tabs' own buttons, not a color alone.
    + '.clk-mix button[aria-pressed="true"]{font-weight:700;box-shadow:inset 0 0 0 3px var(--bar-text,#f3f7f4)}.clk-mix button[aria-pressed="true"]::before{content:"✓ "}'
    + '@media (max-width:480px){.clk-head{flex-basis:100%}}';
  (doc.head || doc.documentElement).append(st);
}

/** `root`: the bar. `model()`: { corner, corners, on, places } or null. `set(patch)`: { corner } or { on }. `onOpen()`: after it opens. */
export function createClockSection({ root, model, set, onOpen = null }) {
  const doc = root.ownerDocument;
  ensureCss(doc);
  let open = false, drawn = '';
  const mix = doc.createElement('div');
  mix.className = 'clk-mix'; mix.hidden = true;
  mix.setAttribute('role', 'group'); mix.setAttribute('aria-label', 'the small clock');
  root.append(mix);
  const room = createBarMenu(root, mix);
  const row = (words, key, list, now) => {
    const el = doc.createElement('div'), h = doc.createElement('span');
    el.className = 'clk-row'; h.className = 'clk-head'; h.textContent = words; el.append(h);
    for (const o of list) {
      const b = doc.createElement('button');
      b.type = 'button'; b.dataset.clockSet = `${key}:${o.value}`; b.textContent = o.label; b.setAttribute('aria-pressed', String(o.value === now));
      b.addEventListener('click', async () => { try { await set({ [key]: o.value }); } catch (err) { console.error('clock section', err); } api.paint(); });
      el.append(b);
    }
    return el;
  };
  const api = {
    /** Draws it again when what it says is not what is so any more. */
    paint() {
      const m = open ? model() : null;
      if (!m) { open = false; drawn = ''; room.show(false); mix.replaceChildren(); return; }
      const sig = JSON.stringify(m);
      if (sig !== drawn) {
        drawn = sig;
        const had = mix.contains(doc.activeElement) ? doc.activeElement.dataset.clockSet : null;
        mix.replaceChildren(row('Small clock', 'corner', m.corners, m.corner), ...(m.corner === 'off' || m.corner === 'scene' || m.places.length < 2 ? [] : [row('In a corner of', 'on', m.places, m.on)]));
        if (had) [...mix.querySelectorAll('button')].find((b) => b.dataset.clockSet === had)?.focus({ preventScroll: true });
      }
      room.show(true);
    },
    toggle(want = !open) { if (!!want === open) return; open = !!want; api.paint(); if (open) onOpen?.(); },
    isOpen: () => open,
    fold() { if (open) { open = false; api.paint(); } },
    destroy() { open = false; room.destroy(); mix.remove(); },
  };
  return api;
}
