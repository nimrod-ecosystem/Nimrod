// panel_theme.js — ONE PANEL IN A THEME OF ITS OWN, WHATEVER THE SCREEN ROUND IT WEARS. Row 2.781, 2026-12-25.
//
// Mike: "You should be able to select like theme per module, you know, too. So if you like the way this module works with
// this steampunk theme, then you could be able to put that on there." And: "I like playing them with the transparent background."
//
// CHECKED FIRST: a theme could be chosen for a person, a dashboard, a screen and a device, and a conversation can wear another
// person's (their_theme.js wearColours). This is the same `wearColours`, on the panel's own box, plus what a see-through
// panel shows behind its words: the theme's own ground, and its scene when it has one. Without that a clear panel in
// Steampunk's light words would sit on the page's Spring.
//
// WHERE THE CHOICE IS KEPT: `instanceTheme` on the panel's own state row, a key no module declares (the
// `instancePanelSurface` idea). "Every Photos" keeps the same key on the screen's `moduleDefaults`, and the panel's
// handle already falls back to it (kiosk.js withTypeLayer), so one read answers both. '' on the panel means "the theme
// around it" even when every panel of its kind has one; null means it never chose.
//
// THE WORDS STAY READABLE: every colour a panel draws comes from the variables on its own box, so words and ground are always
// the same theme's pair, measured together (theme.js). High contrast, and a browser that asks for more contrast, win over a
// panel's theme: the rule a conversation and a visited page already keep (page_sections.js pageColours).
//
// THE SCENE MOVES as the screen's own does (its "keep movement low", its flash limit). FOR a still picture: several moving scenes at
// once cost a small computer more. AGAINST, and it decides it: a slow computer is already given still scenes (kiosk.js
// sceneMotion), and one panel in a theme somebody picked for its world should have that world. A solid panel gets no scene:
// nothing would show through.
import { wearColours } from './their_theme.js';
import { paintedTheme, resolveThemeId, applyTheme } from './theme.js';
import { syncScene } from './livescene.js';

export const PANEL_THEME_KEY = 'instanceTheme';
/** The theme a row asks for, or '' for the one around it. An id nobody knows (a theme since deleted) is ''. */
export function panelThemeOf(row) {
  const v = row && row[PANEL_THEME_KEY];
  return typeof v === 'string' && v && resolveThemeId(v) === v ? v : '';
}

/**
 * The panels of one screen. `env()` -> { motion, flashLimit, sceneSettings, contrast, surface }: read at every paint.
 * `watch(host, state)` -> off. `repaint()`: something round the panels changed (the season, the movement, the backgrounds).
 */
export function createPanelThemes({ env = () => ({}) } = {}) {
  const all = new Set();
  const read = () => { try { return env() || {}; } catch { return {}; } };

  function watch(host, state) {
    if (!host || typeof state?.subscribe !== 'function') return () => {};
    let row = {}, layer = null, seen = null, gone = false, words = null;
    const drop = () => {
      seen?.disconnect(); seen = null;
      if (!layer) return;
      try { syncScene(layer, null); } catch { /* it had none */ }
      layer.parentElement?.style.removeProperty('isolation');
      layer.remove(); layer = null;
    };
    // Beside the panel in its cell, under it: never inside, where a module that draws itself again would wipe it.
    const place = () => {
      const cell = host.parentElement;
      if (!layer || !cell || layer.parentElement === cell) return;
      layer.parentElement?.style.removeProperty('isolation');
      if (getComputedStyle(cell).position === 'static') cell.style.position = 'relative';
      cell.style.isolation = 'isolate';
      cell.append(layer);
    };
    const paint = () => {
      const e = read();
      const id = gone || e.contrast ? '' : panelThemeOf(row);
      const theme = id ? paintedTheme(id) : null;
      // The painted theme's own id: "With the seasons" on a panel changes with the season.
      wearColours(host, theme ? theme.id : '', { ground: false });
      const surface = host.dataset.panelSurface || e.surface;
      // Its words too: a panel in a corner over the screen (the small clock) has white ones of its own, made for a dark picture.
      if (theme) {
        words ??= { color: host.style.color, shadow: host.style.textShadow };
        host.style.color = 'var(--text)';
        host.style.textShadow = surface === 'solid' ? 'none' : surface === 'clear' ? 'var(--words-edge-own)' : 'var(--panel-halo)';
      } else if (words) { host.style.color = words.color; host.style.textShadow = words.shadow; words = null; }
      if (!theme || surface === 'solid') { drop(); return; }
      if (!layer) {
        layer = host.ownerDocument.createElement('div');
        layer.dataset.panelTheme = '';
        layer.setAttribute('data-scene-host', '');
        layer.setAttribute('aria-hidden', 'true');
        layer.style.cssText = 'position:absolute;inset:0;z-index:-1;overflow:hidden;pointer-events:none;border-radius:var(--k-panel-radius,0)';
        // Told when the panel is moved to another cell (a new layout, full screen), and nothing in between.
        try { seen = new ResizeObserver(place); seen.observe(host); } catch { /* placed at the next paint */ }
      }
      layer.dataset.panelTheme = theme.id;
      place();
      applyTheme(layer, theme.id, { flashLimit: e.flashLimit, motion: e.motion, sceneSettings: e.sceneSettings });
      // What "With the seasons" adds to a theme is on the painted one, not on its id (theme.js paintedTheme).
      syncScene(layer, theme, { flashLimit: e.flashLimit, motion: e.motion, sceneSettings: e.sceneSettings });
      layer.style.background = 'var(--bg)';
    };
    all.add(paint);
    const off = state.subscribe((s) => { row = s || {}; try { paint(); } catch (err) { console.error('panel theme', err); } });
    return () => { gone = true; all.delete(paint); try { off?.(); } catch { /* gone */ } try { paint(); } catch { /* going anyway */ } };
  }
  return {
    watch,
    repaint() { for (const p of [...all]) { try { p(); } catch (err) { console.error('panel theme', err); } } },
  };
}
