// modules/themes.js — the THEMES panel: every theme, each with a still of what it looks like, to look through and
// choose from. The same list as the ⚙ menu's Theme tab, because it IS that list.
//
// Mike, 2026-10-06: *"There probably needs to be its own themes module that is also a tab on the settings menu."*
//
// *** BUILT ONCE (the Settings-panel-is-the-⚙-menu rule, modules/settings.js). *** The panel asks the screen for
// its own menu (`ctx.settingsMenu(host)`, kiosk.js `settingsMenuFor`) and opens that menu's Theme row's list in its
// box, kept open (settings.js `openRow(id, { stay: true })`): the theme gallery (choice_picker.js +
// theme_gallery.js), with the Modules library's own search, Order and Filters (sort_filter.js). So:
//   * a choice here is written by the Theme row's own write path - the screen's theme, or the showing dashboard's
//     on the dashboard path, exactly what the ⚙ menu's row writes - and the board's "a theme was picked here" hears
//     it as it hears the row;
//   * the list stays open after a choice (try one, see the screen change, try another), and a choice made in the ⚙
//     menu or on another screen shows here at the next repaint;
//   * the LEVELS are the menu's: to set a theme for one dashboard, one device or one person, "Settings for" in the
//     ⚙ menu (or in a Settings panel) chooses the level and its Theme row opens this same gallery for that level.
//     ARGUED: FOR a level row inside this panel too - one place for everything about themes. AGAINST, and it
//     decides it for now: a second "Settings for" is a second thing that can disagree with the menu's, and the
//     panel's job is the common case (this screen's look). One press more for the rare case, in the place that
//     already does levels. On Mike's list.
//
// *** WITH NO SCREEN TO HOST IT (a bare module page, modules.html's try box), IT IS A PREVIEW. *** The gallery over
// this box alone: a choice colours this panel and nothing else (theme.js applyTheme on the panel's own box), and the
// note says so. Nothing is saved. ARGUED against "save it in this browser, as the pages without sign-in do": a try
// box that quietly changes how other pages look the next time is a surprise; a preview that says what it is is not.
//
// A SWITCH WALKS IT with the gallery's own moves (actions.js MODULE_VERBS `themes`): next / prev a row (the "Show"
// chips, then the rows of tiles), select goes into a row and takes a tile, back comes out of a row.
// The bar's buttons ("Make your own theme") come first, one at a time, then the list's rows, and round again; the open editor
// has the moves while it is open (row 2.851, 2026-12-27: a switch reached neither).
//
// `core: 'new'`: it needs `ctx.instanceId` (it never starts on itself).
//
// *** MAKE YOUR OWN (row 2.431, 2026-12-04). *** With a person (ctx.personId + ctx.makePersonState), a bar above the
// list: "Make your own theme", and each of theirs to change. The editor (theme_editor.js) takes the panel's box while
// it is open; "Done" brings the list back, made again so a theme just saved is in it. EDITING MAKES YOUR OWN COPY, kept
// on the person's row (custom_themes.js argues why the site's themes are not changed in place). The screen paints a
// changed one when its own watch of the same row hears it (kiosk.js watchOwnThemes).

import { registerModule } from '../module.js';
import { mountChoicePicker } from '../choice_picker.js';
import { listThemes, applyTheme, DEFAULT_THEME } from '../theme.js';
import { watchMyThemes } from '../custom_themes.js';
import { mountThemeEditor } from '../theme_editor.js';
import { followPerson } from '../person_known.js';
import { MENU_TAB_TOPIC } from '../actions.js';

export const THEMES_TYPE = 'themes';
export const THEMES_TITLE = 'Themes';
// The ⚙ menu's Theme row (kiosk.js SCREEN_FIELDS `theme`): the row whose list this panel shows.
export const THEME_ROW_ID = 'set:theme';
export const THEMES_PANEL_VERBS = Object.freeze({
  next: 'themes/next', prev: 'themes/prev', select: 'themes/select', back: 'themes/back',
});

const CLEAR_CSS_ID = 'themes-panel-clear';
function ensureClearCss(doc) {
  if (!doc || doc.getElementById(CLEAR_CSS_ID)) return;
  const s = doc.createElement('style');
  s.id = CLEAR_CSS_ID;
  s.textContent = '[data-themes-root] .st-scrim.st-aspanel .st-panel{background:transparent}'
    + '[data-themes-root] [data-themes-preview]{background:transparent!important}'
    + '[data-themes-root] .is-scan{outline:4px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:2px}';
  doc.head.append(s);
}

registerModule(
  { type: THEMES_TYPE, title: THEMES_TITLE, core: 'new', dependsOn: 'server',
    description: 'every theme, each with a picture of how it looks. Choosing one changes the screen' },
  (ctx) => {
    const { mount } = ctx;
    let view = null;          // the screen's menu, drawn here and opened on its Theme row's list
    let preview = null;       // on its own: the gallery over this box (a preview)
    let torn = false;
    const offs = [];
    // The four moves, to whichever is showing: the menu (its open list) or the preview's gallery.
    let barAt = -1;           // the switch's light among the bar's buttons; -1: not there
    const barButtons = () => (editor ? [] : [...(rootEl?.querySelectorAll('[data-themes-bar] button') || [])]);
    function lightBar(at) {
      barAt = at;
      barButtons().forEach((b, i) => b.classList.toggle('is-scan', i === at));
    }
    /** The bar's share of a move. True: it took it. */
    function barMove(verb) {
      const all = barButtons();
      if (!all.length) return false;
      if (barAt >= 0) {
        if (verb === 'select') { all[barAt]?.click(); return true; }
        if (verb === 'back') return true;
        const to = barAt + (verb === 'next' ? 1 : -1);
        if (to >= 0 && to < all.length) { lightBar(to); return true; }
        lightBar(-1);                                          // past its end: the list's first row, or its last
        return false;
      }
      const p = view ? view.pickerProbe?.() : preview?.__probe?.();
      if (!p?.lit || p.lit.i >= 0) return false;               // inside a row, or the menu is on another page
      const none = p.lit.g < 0;
      const here = verb === 'next' ? none || p.lit.g === p.rows.length - 1 : verb === 'select' ? none : verb === 'prev' && p.lit.g === 0;
      if (!here) return false;
      if (view) view.pickerUnlight?.(); else preview?.unlight?.();
      lightBar(verb === 'prev' ? all.length - 1 : 0);
      return true;
    }
    const move = (verb) => () => {
      if (editor) { try { editor[verb](); } catch (err) { console.error('themes: a move', err); } return; }
      if (barMove(verb)) return;
      if (view) { try { view[verb]?.(); } catch (err) { console.error('themes: a move', err); } return; }
      try { preview?.[verb]?.(); } catch (err) { console.error('themes: a move', err); }
    };

    function previewHere(host, why) {
      host.innerHTML = `<div data-themes-preview style="box-sizing:border-box;height:100%;overflow:auto;padding:10px;
        color:var(--text);background:var(--surface)">
        <p data-themes-note style="margin:0 0 8px;font-size:.9rem;color:var(--text-muted)">${why} Choosing one here colors this panel only, to show it.</p>
        <div data-themes-list></div></div>`;
      const box = host.querySelector('[data-themes-preview]');
      let shown = DEFAULT_THEME;
      preview = mountChoicePicker(host.querySelector('[data-themes-list]'), {
        title: THEMES_TITLE, key: 'theme', cancel: false, value: shown,
        options: listThemes().map((t) => ({ value: t.id, label: t.label })),
        onPick: (v) => { shown = v; try { applyTheme(box, v); } catch (err) { console.error('themes: preview', err); } preview?.setValue?.(v); },
      });
    }

    let rootEl = null;        // the panel's box
    let host = null;          // where the list (or the editor) is drawn
    let mine = null;          // the person's own themes (watchMyThemes), with a person
    let editor = null;        // the open editor (theme_editor.js)
    let mineFor = null;       // whose they are
    /** Opens a person's own themes in place of whoever's were open. */
    async function openMine(pid) {
      try { mine?.destroy(); } catch { /* gone */ }
      mine = null; mineFor = pid || null;
      if (!mineFor || typeof ctx.makePersonState !== 'function') return;
      try {
        const w = watchMyThemes({ makePersonState: ctx.makePersonState, personId: mineFor,
          onChange: () => { if (torn || mine !== w) return; drawBar(); try { editor?.repaint(); } catch { /* closing */ } } });
        mine = w;
        await w?.ready;
      } catch (err) { console.error('themes: your own', err); }      // offline: none yet
    }
    /** The screen is somebody else's now: the first person's themes, and one they were making, are not the second's to change. */
    function handOver(pid) {
      if (torn || (pid || null) === mineFor) return;
      try { editor?.destroy(); } catch { /* gone */ }
      editor = null;
      closeList(); lightBar(-1);
      const theirs = openMine(pid);
      drawBar();
      theirs.then(() => { if (torn || mineFor !== (pid || null)) return null; drawBar(); return showList(); }).catch((err) => console.error('themes: the list', err));
    }

    const signsHere = () => { try { return ctx.personSign?.here?.() === true; } catch { return false; } };
    function drawBar() {
      const bar = rootEl?.querySelector('[data-themes-bar]');
      if (!bar) return;
      // `display`, not `hidden`: the bar's own inline flex would beat the hidden attribute.
      if (!mine || editor) { bar.style.display = 'none'; bar.replaceChildren(); return; }
      const own = mine.list();
      bar.style.display = 'flex';
      const doc = bar.ownerDocument || document;
      const button = (text, attr, value = '') => {
        const b = doc.createElement('button');
        b.type = 'button'; b.className = 'n-btn'; b.textContent = text; b.setAttribute(attr, value);
        return b;
      };
      bar.replaceChildren(button('Make your own theme', 'data-themes-make'),
        ...own.map((d) => button(`Change “${d.label}”`, 'data-themes-edit', d.id)),
        // Undo and Redo for a screen with no keyboard (Ctrl+Z and Ctrl+Shift+Z on one with: kiosk.js).
        ...(mine.canUndo() ? [button('Undo the last change', 'data-themes-undo')] : []),
        ...(mine.canRedo() ? [button('Redo', 'data-themes-redo')] : []),
        // The concert stage's signs say what a person types (sign_words.js): its row in the menu's Theme tab, from here too.
        ...(signsHere() ? [button('What the signs say', 'data-themes-sign')] : []));
      if (barAt >= 0) lightBar(Math.min(barAt, bar.children.length - 1));     // drawn again: the light stays in its place
    }
    function closeList() {
      try { view?.destroy?.(); } catch { /* gone */ }
      try { preview?.destroy?.(); } catch { /* gone */ }
      view = null; preview = null;
      if (host) host.innerHTML = '';
    }
    function openEditor(editId = null) {
      if (!mine || torn) return;
      closeList();
      lightBar(-1);
      editor = mountThemeEditor(host, {
        mine: () => mine?.list() || [], save: (defs) => mine?.save(defs), editId,
        undo: () => !!mine?.undo(), redo: () => !!mine?.redo(), canUndo: () => !!mine?.canUndo(),
        onClose: () => { closeEditor(); },
      });
      host.dataset.themesMode = 'editor';
      drawBar();
    }
    function closeEditor() {
      try { editor?.destroy(); } catch { /* gone */ }
      editor = null;
      if (torn) return;
      drawBar();
      showList().catch((err) => console.error('themes: the list', err));
    }

    async function showList() {
        if (typeof ctx.settingsMenu === 'function') {
          try { view = await ctx.settingsMenu(host, { instanceId: ctx.instanceId || null }); }
          catch (err) { console.error('themes: the screen’s menu', err); view = null; }
          if (torn) { try { view?.destroy?.(); } catch { /* gone */ } view = null; return; }
          let opened = false;
          try { opened = !!view?.openRow?.(THEME_ROW_ID, { stay: true }); } catch (err) { console.error('themes: the Theme row', err); }
          if (opened) { host.dataset.themesMode = 'screen'; return; }
          // A screen with no Theme row to open (none today): the preview, rather than a menu nobody asked for.
          try { view?.destroy?.(); } catch { /* gone */ }
          view = null;
          previewHere(host, 'This screen has no theme to set from here.');
          host.dataset.themesMode = 'preview';
          return;
        }
        previewHere(host, 'Here, on its own, there is no screen for it to set.');
        host.dataset.themesMode = 'preview';
    }

    return {
      async init() {
        mount.innerHTML = `<div data-themes-root style="width:100%;height:100%;position:relative;overflow:hidden;
          display:flex;flex-direction:column">
          <div data-themes-bar style="display:none;gap:8px;flex-wrap:wrap;padding:6px 8px;flex:none"></div>
          <div data-themes-body style="flex:1;min-height:0;position:relative;overflow:hidden"></div></div>`;
        rootEl = mount.querySelector('[data-themes-root]');
        host = rootEl.querySelector('[data-themes-body]');
        const on = (topic, fn) => {
          try { const off = ctx.bus?.subscribe?.(topic, fn); if (typeof off === 'function') offs.push(off); } catch { /* no bus */ }
        };
        on(THEMES_PANEL_VERBS.next, move('next'));
        on(THEMES_PANEL_VERBS.prev, move('prev'));
        on(THEMES_PANEL_VERBS.select, move('select'));
        on(THEMES_PANEL_VERBS.back, move('back'));
        on('screen/theme-picked', () => { if (!torn) drawBar(); });      // a theme with signs has a button for their words
        // THE CHOSEN THEME IS THE BACKGROUND (row 2.103, Mike 2026-10-18: "Make it so the selected theme is the
        // background. There is no need for the solid background it has."): the menu drawn here paints nothing of its
        // own, so the theme a tile sets is what shows behind the tiles (each tile keeps its own card, for reading).
        ensureClearCss(mount.ownerDocument || document);
        // The person's own themes: registered here too (the gallery lists them), and the bar to make and change them.
        await openMine(ctx.personId);
        if (torn) return;
        rootEl.addEventListener('click', (ev) => {
          const b = ev.target.closest?.('[data-themes-make],[data-themes-edit],[data-themes-undo],[data-themes-redo],[data-themes-sign]');
          if (!b) return;
          if (b.matches('[data-themes-undo]')) { mine?.undo(); return; }
          if (b.matches('[data-themes-redo]')) { mine?.redo(); return; }
          if (b.matches('[data-themes-sign]')) { ctx.bus?.publish?.(MENU_TAB_TOPIC, { row: 'sign:said', label: 'What the signs say' }); return; }
          openEditor(b.dataset.themesEdit || null);
        });
        drawBar();
        await showList();
        if (!torn) offs.push(followPerson(ctx, handOver));
      },
      onResize() {},
      onHide() {},
      // For a test: which way it is showing, and the open list's own probe.
      __probe: () => ({
        mode: host?.dataset.themesMode || null,
        hosted: !!view,
        page: view?.page?.() || null,
        picker: view ? (view.pickerProbe?.() || null) : (preview?.__probe?.() || null),
        mine: mine ? mine.list() : null,
        editor: editor ? editor.probe() : null,
      }),
      // For a test: the open editor (theme_editor.js's handle).
      __editor: () => editor,
      destroy() {
        torn = true;
        for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
        try { editor?.destroy(); } catch { /* gone */ }
        try { mine?.destroy(); } catch { /* gone */ }
        editor = null; mine = null;
        try { view?.destroy?.(); } catch { /* gone */ }
        try { preview?.destroy?.(); } catch { /* gone */ }
        view = null; preview = null;
        mount.innerHTML = '';
      },
    };
  },
);
