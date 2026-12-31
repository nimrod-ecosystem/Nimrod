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
//
// WHAT IS BEHIND IT (row 2.878, 2026-12-31; Mike: "change the color or put a shader or a pattern on this, panel or that panel"): the same layer, for a panel
// with a theme of its own or without. panel_behind.js is the choice and fill_paint.js the paint. THE WORDS: over it goes as much of the panel's own surface
// color as they need (fill_paint.js veilFor), and High contrast takes all of it away. A SOLID PANEL WOULD HIDE IT, so it is drawn see-through while there is
// something behind it, and the row says so. Its own choice is not changed, and is back when there is nothing behind it.
import { behindOf } from './panel_behind.js';
import { createPaints, coverFor, fainter } from './fill_paint.js';
import { wordsOn } from './place_paint.js';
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
  const paints = createPaints({ flashLimit: () => { const f = read().flashLimit; return (typeof f === 'function' ? f() : f) ?? Infinity; }, still: () => read().motion === 'still' });

  function watch(host, state) {
    if (!host || typeof state?.subscribe !== 'function') return () => {};
    let row = {}, layer = null, seen = null, gone = false, words = null, opened = false, veil = null;
    const drop = () => {
      seen?.disconnect(); seen = null;
      delete host.dataset.ground; for (const n of ['--over-soft', '--over-muted']) host.style.removeProperty(n);
      if (!layer) return;
      try { syncScene(layer, null); } catch { /* it had none */ }
      paints.put(layer, null); veil = null;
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
    /** What is behind the panel, and over it what its words need. A see-through panel has a sheet of its own (kiosk.css), so only a clear one is given some. */
    const cover = (fill, surface) => {
      const el = paints.put(layer, fill); if (!el) { veil?.remove(); veil = null; delete host.dataset.ground; return; }
      el.style.zIndex = '1';      // over the theme's scene
      if (!veil?.isConnected) { veil = layer.ownerDocument.createElement('div'); veil.dataset.veil = ''; veil.style.cssText = 'position:absolute;inset:0;z-index:2'; layer.append(veil); }
      const w = wordsOn(host, getComputedStyle(host).color), c = surface === 'clear' ? coverFor(fill, w) : { share: 0, soft: w.veil && fainter(fill, w.soft, w.text, ...w.veil), muted: w.veil && fainter(fill, w.muted, w.text, ...w.veil) }, { share } = c;
      host.dataset.ground = 'paint'; host.style.setProperty('--over-soft', c.soft || 'var(--text)'); host.style.setProperty('--over-muted', c.muted || 'var(--text)');      // modules.css: what is in the panel wears them
      veil.style.background = share ? `color-mix(in srgb,var(--surface) ${share}%,transparent)` : 'none';
    };
    const paint = () => {
      const e = read();
      const id = gone || e.contrast ? '' : panelThemeOf(row);
      const theme = id ? paintedTheme(id) : null;
      // The painted theme's own id: "With the seasons" on a panel changes with the season.
      wearColours(host, theme ? theme.id : '', { ground: false });
      const behind = gone || e.contrast ? null : behindOf(row), own = row.instancePanelSurface;
      if (opened) { opened = false; if (['solid', 'veil', 'clear'].includes(own)) host.dataset.panelSurface = own; else delete host.dataset.panelSurface; }
      if (behind && (host.dataset.panelSurface || e.surface) === 'solid') { opened = true; host.dataset.panelSurface = 'clear'; }
      const surface = host.dataset.panelSurface || e.surface;
      // Its words too: a panel in a corner over the screen (the small clock) has white ones of its own, made for a dark picture.
      if (theme) {
        words ??= { color: host.style.color, shadow: host.style.textShadow };
        host.style.color = 'var(--text)';
        host.style.textShadow = surface === 'solid' ? 'none' : surface === 'clear' ? 'var(--words-edge-own)' : 'var(--panel-halo)';
      } else if (words) { host.style.color = words.color; host.style.textShadow = words.shadow; words = null; }
      if ((!theme && !behind) || surface === 'solid') { drop(); return; }
      if (layer && !theme && layer.dataset.panelTheme) drop();      // it had a theme's colors on it
      if (!layer) {
        layer = host.ownerDocument.createElement('div');
        layer.dataset.panelTheme = '';
        layer.setAttribute('data-scene-host', '');
        layer.setAttribute('aria-hidden', 'true');
        layer.style.cssText = 'position:absolute;inset:0;z-index:-1;overflow:hidden;pointer-events:none;border-radius:var(--k-panel-radius,0)';
        // Told when the panel is moved to another cell (a new layout, full screen), and nothing in between.
        try { seen = new ResizeObserver(place); seen.observe(host); } catch { /* placed at the next paint */ }
      }
      layer.dataset.panelTheme = theme ? theme.id : '';
      place();
      cover(behind, surface);
      if (!theme) return;
      applyTheme(layer, theme.id, { flashLimit: e.flashLimit, motion: e.motion, sceneSettings: e.sceneSettings });
      // What "With the seasons" adds to a theme is on the painted one, not on its id (theme.js paintedTheme).
      // Its scene can only be seen past a drawing, which may have nothing in places.
      syncScene(layer, !behind || behind.kind === 'drawing' ? theme : null, { flashLimit: e.flashLimit, motion: e.motion, sceneSettings: e.sceneSettings });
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
