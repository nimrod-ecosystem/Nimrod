// bar_menu.js: THE ROOM A MENU ON THE BAR TAKES (Sound ▸, sound_section.js; Music ▸, music_section.js). One way for both. 2026-12-29.
//
// Seen in a browser: with Music open in a screen about 500 pixels wide, the module was a sliver, and the Music box's picture about 30 pixels.
// A screen shown in a page, and a dashboard with a bar of its own, keep the bar in a ROW under the panels, so a menu that opened in the bar
// made the row taller and the panels shorter by as much.
//
// SO AN OPEN MENU LIES OVER THE BOTTOM OF THE PANELS. The bar is lifted by just what the menu added, so its row, and every panel, keep the
// size they had. It folds away afterward, and nothing was drawn again smaller and back. AGAINST: it covers part of a panel while it is open.
// So it is never taller than half of what the panels have, and scrolls inside itself; the switch's light is scrolled into view there
// (transport_bar.js createBarScan). AGAINST a cap alone, with the panels still giving way: half of a small panel is a sliver too.
// A bar that already lies over the panels (a whole screen's own, full screen, one drawn in the room) is left as it is.
//
//   const room = createBarMenu(root, mix);   the bar, and the menu inside it
//   room.show(open)                          shows or folds it: the only thing that sets `mix.hidden`. After its rows are filled in
//   room.destroy()
//   placeMenus(bar)   measures again, for rows that are not a menu: the Modules tab's list of panels (bar_tabs.js) is marked data-bar-grown while it is open

// About three rows of its buttons (36 pixels and a gap): less than that is a slot, and a panel that small has little to cover.
const LEAST_PX = 120;
const CSS_ID = 'nimrod-bar-menu';
function ensureCss(doc) {
  if (doc.getElementById(CSS_ID)) return;
  const st = doc.createElement('style');
  st.id = CSS_ID;
  // `!important`: kiosk.css and view.js both place the bar, by longer rules and by inline styles.
  st.textContent = '[data-menu-over]{margin-top:calc(-1 * var(--menu-over,0px)) !important;z-index:var(--z-transport)}.k-controls[data-menu-over]{max-height:none !important}';
  (doc.head || doc.documentElement).append(st);
}

/** Measure again, for whatever menus are open in this bar now. Two can be, for the moment one opens and the other folds. */
function place(root) {
  const screen = root.closest('.kiosk'), row = root.closest('.v-dock-bottom') || root;
  const all = [...root.querySelectorAll('[data-bar-menu],[data-bar-grown]')], open = all.filter((m) => !m.hidden), at = open.map((m) => m.scrollTop);
  row.removeAttribute('data-menu-over'); row.style.removeProperty('--menu-over');
  for (const m of all) { m.style.maxHeight = ''; if (!('barMenu' in m.dataset)) m.style.overflow = ''; }
  if (!screen || !open.length) return;
  const win = root.ownerDocument.defaultView;
  if (['absolute', 'fixed'].includes(win.getComputedStyle(row).position) || !row.getClientRects().length) return;
  // The bar without its menu. Taken out of the flow for the measuring, and not hidden: hiding would take the keyboard out of its box.
  for (const m of open) m.style.position = 'absolute';
  const without = row.offsetHeight, set = win.getComputedStyle(row);
  const gaps = (parseFloat(set.marginTop) || 0) + (parseFloat(set.marginBottom) || 0);      // the panels do not have those either
  for (const m of open) m.style.position = '';
  const zoom = Number(win.getComputedStyle(root).zoom) || 1;      // "Size of the bar" makes the menu bigger as well
  const most = Math.max(LEAST_PX, (screen.clientHeight - without - gaps) / 2) / zoom;
  for (const m of open) {
    // The list scrolls only when it has to: a box that scrolls cuts off the ring round a button at its edge.
    if (!('barMenu' in m.dataset)) { if (m.offsetHeight <= most) continue; m.style.overflow = 'auto'; }
    m.style.maxHeight = `${Math.floor(most)}px`;
  }
  row.setAttribute('data-menu-over', '');
  row.style.setProperty('--menu-over', `${Math.max(0, row.offsetHeight - without)}px`);
  open.forEach((m, i) => { m.scrollTop = at[i]; });
}

/** The same room for rows that are on the bar and not a menu. */
export function placeMenus(root) { ensureCss(root.ownerDocument); try { place(root); } catch (err) { console.error('bar menu', err); } }

export function createBarMenu(root, mix) {
  ensureCss(root.ownerDocument);
  mix.dataset.barMenu = '';
  let tall = 0;                 // how tall its rows were when it was last measured
  const again = () => { try { place(root); } catch (err) { console.error('bar menu', err); } };
  // Its own rows change while it is open (all the playlists), and the screen can be turned. It measures to the same answer, so it settles.
  const RO = root.ownerDocument.defaultView?.ResizeObserver;
  const sizes = typeof RO === 'function' ? new RO(() => { if (!mix.hidden) again(); }) : null;
  return {
    show(open) {
      if (mix.hidden === !open) { if (open && mix.scrollHeight !== tall) { again(); tall = mix.scrollHeight; } return; }
      mix.hidden = !open;
      again(); tall = open ? mix.scrollHeight : 0;
      sizes?.disconnect();
      if (open && sizes) { sizes.observe(mix); const s = root.closest('.kiosk'); if (s) sizes.observe(s); }
    },
    destroy() { sizes?.disconnect(); mix.hidden = true; again(); },
  };
}
