// bar_row.js: THE BAR'S FULL-WIDTH ROW, LENT TO A MODULE. 2027-01-01, beta. For choices that need more than a button (the health chart's "What to
// show"). Opened by one of the module's own buttons on the bar (panel_buttons.js), where "Music ▸" and "Sound ▸" open theirs (bar_menu.js).
//
// A MODULE:  createPanelButtons(ctx, { items: () => [{ key: 'show', label: 'What to show', row: true }], press, row: (key, el) => () => {} })
//   row(key, el)   draw into `el`, and return what stops it. `el` is emptied after. Keep the choice somewhere else: a row folds at any time.
//   Buttons only, each with a `data-id` of its own: the switch's light walks buttons, in the order of the page, and finds its place again by that.
//   No `data-act`, `data-picked`, or `data-tab-key` on them: those are how the bar finds its own.
//
// IT FOLDS when its button is pressed again, another menu or tab opens, another panel is picked, the button goes or can not act, or the bar goes
// away. WHAT IS IN IT STAYS ON THIS SCREEN: it may hold private words, so a phone that works this bar is not sent it (screen_bar.js).
//
//   const row = createBarRow({ root, draw: (id, key, el) => close, onOpen })
//   row.toggle(id, item)   row.sync(picked)   row.fold()   row.isOpen()   row.destroy()
import { createBarMenu } from './bar_menu.js';

const CSS_ID = 'nimrod-bar-row';
function ensureCss(doc) {
  if (doc.getElementById(CSS_ID)) return;
  const st = doc.createElement('style');
  st.id = CSS_ID;
  // 32vh, 36, and 44 as the other menus have them (pdf_section.js).
  st.textContent = '.bar-row{order:-1;flex:1 1 100%;min-width:0;max-height:32vh;overflow:auto;color:var(--bar-soft,#cfe0d6);font:.82rem system-ui,sans-serif}.bar-row[hidden]{display:none!important}'
    + '.bar-row button{font:inherit;color:var(--bar-soft,#cfe0d6);background:transparent;border:1px solid var(--bar-edge,rgba(255,255,255,.22));border-radius:9px;padding:6px 10px;min-height:36px;min-width:44px;max-width:100%;cursor:pointer;overflow-wrap:anywhere}'
    + '.bar-row button:hover{background:var(--bar-hover,rgba(255,255,255,.10))}.bar-row button:disabled{opacity:.5;cursor:default}';
  (doc.head || doc.documentElement).append(st);
}

export function createBarRow({ root, draw = () => null, onOpen = null } = {}) {
  const doc = root?.ownerDocument;
  if (!doc) return { toggle() {}, sync() {}, fold() {}, isOpen: () => false, destroy() {} };
  ensureCss(doc);
  const mix = doc.createElement('div');
  mix.className = 'bar-row'; mix.dataset.barRow = ''; mix.hidden = true;
  mix.setAttribute('role', 'group');
  root.append(mix);
  const room = createBarMenu(root, mix);
  let at = null, close = null;        // { id, key } of the button it was opened by, and what stops the module's drawing
  const opener = () => (at ? [...root.querySelectorAll('[data-picked]')].find((b) => b.dataset.picked === at.key) : null);
  /** The button says whether its row is open. The bar draws that button again when it likes, so this is said again after. */
  function mark() {
    for (const b of root.querySelectorAll('[data-picked][data-row]')) b.setAttribute('aria-expanded', String(!!at && b.dataset.picked === at.key));
  }
  function fold() {
    if (!at) return;
    const back = mix.contains(doc.activeElement) ? opener() : null, stop = close;
    at = null; close = null;
    try { stop?.(); } catch (err) { console.error('bar row: closing', err); }
    room.show(false);
    mix.replaceChildren();
    mark();
    back?.focus?.({ preventScroll: true });
  }
  return {
    toggle(id, item) {
      const same = at?.id === id && at?.key === item?.key;
      fold();
      if (same || !id || !item?.key || item.off) return;
      at = { id, key: item.key };
      mix.setAttribute('aria-label', item.label || '');
      let got = null;
      try { got = draw(id, item.key, mix); } catch (err) { console.error('bar row', err); }
      close = typeof got === 'function' ? got : null;
      if (!mix.childElementCount) { fold(); return; }       // nothing was drawn: an empty row is not opened
      room.show(true);
      mark();
      try { onOpen?.(true); } catch (err) { console.error('bar row', err); }
    },
    /** What the picked panel lends the bar now ({ id, items }, or null): the row folds when its button is not in it. */
    sync(picked) {
      if (at && !(picked?.id === at.id && picked.items?.some((it) => it.key === at.key && it.row && !it.off))) fold();
      mark();
    },
    fold, isOpen: () => !!at,
    destroy() { fold(); room.destroy(); mix.remove(); },
  };
}
