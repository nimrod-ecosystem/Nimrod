// panel_tabs.js: THE TABS OVER PANELS THAT SHARE ONE PLACE ON A DASHBOARD (row 2.878).
//
// Mike, 2026-12-29, on the Module Maker: layouts like Premiere, Unity, and Ableton. There, panels stack in one place and a tab brings one to the front.
// layout.js keeps which ones share a place (`tabs`), arrangement.js brings one forward, and this draws the strip.
//
// ONLY THE ONE IN FRONT IS RUNNING. FOR: it is what a panel off the screen already does here (its chip on the bar brings it back), nothing out of sight
// makes a sound or uses the camera, and ten tabs cost what one does. AGAINST: one that keeps nothing between times starts again when it comes back,
// and a wire does not reach one that is behind.
//
// WITH ONE SWITCH: every panel behind another has its chip on the bar, as any panel not showing does, and that is what the switch walks.
import { esc } from './esc.js';

const CSS_ID = 'panel-tabs-css';
function ensureCss(doc) {
  if (doc.getElementById(CSS_ID)) return;
  const s = doc.createElement('style');
  s.id = CSS_ID;
  // The strip takes its room from the panel, so the panel measures itself without it (modules.css .mod-box does the same for a whole cell).
  s.textContent = `
.k-stage.k-grid .k-cell[data-tabbed]{flex-direction:column}
.k-stage.k-grid .k-cell[data-tabbed]>.k-mod{min-height:0;container-type:size;container-name:cell}
.k-tabs{flex:none;display:flex;gap:4px;overflow-x:auto;padding:4px 6px 0;position:relative;z-index:1;pointer-events:auto;background:var(--surface);color:var(--text);border-bottom:1px solid var(--border)}
.k-tabs .n-btn{flex:none;min-height:44px;max-width:14em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-end-start-radius:0;border-end-end-radius:0}
.k-tabs .n-btn[aria-selected="true"]{font-weight:700;box-shadow:inset 0 -4px 0 var(--focus,var(--accent))}`;
  (doc.head || doc.documentElement).append(s);
}

/** The strip over one place, or none. `tabs`: [{ id, title }]. `show(id)` brings one forward. Drawn again only when something about it changed. */
export function drawTabs(cell, { tabs = [], front = null, show = () => {} } = {}) {
  const old = cell.querySelector(':scope > .k-tabs');
  if (tabs.length < 2) { old?.remove(); delete cell.dataset.tabbed; return null; }
  const doc = cell.ownerDocument, key = JSON.stringify([front, tabs]);
  if (old && old.dataset.key === key) return old;
  ensureCss(doc);
  const had = old?.contains(doc.activeElement);
  const el = doc.createElement('div');
  el.className = 'k-tabs'; el.dataset.key = key;
  el.setAttribute('role', 'tablist'); el.setAttribute('aria-label', 'Panels in this place');
  el.innerHTML = tabs.map((t) => `<button type="button" class="n-btn is-soft" role="tab" data-tab="${esc(t.id)}" aria-selected="${t.id === front}" tabindex="${t.id === front ? 0 : -1}">${esc(t.title)}</button>`).join('');
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b && b.dataset.tab !== front) show(b.dataset.tab); });
  // One stop for Tab, and the arrows go along it, as tabs do anywhere.
  el.addEventListener('keydown', (e) => {
    const all = [...el.children], i = all.indexOf(doc.activeElement), to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault(); e.stopPropagation();
    all[(to + all.length) % all.length].focus();
  });
  if (old) old.replaceWith(el); else cell.prepend(el);
  cell.dataset.tabbed = '';
  if (had) el.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
  return el;
}
