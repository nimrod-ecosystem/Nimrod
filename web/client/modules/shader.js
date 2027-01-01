// modules/shader.js -- SHADER (type 'shader'): a moving picture drawn by the graphics card, from a built-in look or a
// shader pasted from Shadertoy or GLSL Sandbox (2026-12-15).
//
// Mike, 2026-12-15: "Go with your shader plan. We want to introduce 3d to the site anyway." Step 1 of that plan: one
// panel that runs a shader with the screen's protections (shader_view.js: it measures its own flashing against the
// screen's flash limit and slows or stops; nothing moves when the screen says so; a plain message when it cannot draw).
// A panel first, because a panel can already be put behind everything, sized, saved and shared; a backdrop kind and a
// node editor (Mike: "a shader setup like blender or shader forge") build on this, not beside it.
//
// LICENCES, said where the code is pasted: Shadertoy's shaders are CC BY-NC-SA 3.0 unless their author says otherwise
// (credit the author; not for selling; changes shared the same way). The built-in looks are Nimrod's own.

import { registerModule } from '../module.js';
import { flashLimit } from '../flash_limit.js';
import { createShaderView, SHADER_PRESETS, DEFAULT_PRESET, SHADER_FPS, SHADER_SCALES, SHADER_SPEEDS, shaderProblem, presetSource } from '../shader_view.js';
import { onMine } from '../moving_stuff.js';

export const SHADER_TYPE = 'shader';
export const SHADER_CODE_MAX = 20000;
export const SHADER_DEFAULTS = Object.freeze({ look: DEFAULT_PRESET, code: '', speed: 1, fps: 30, scale: 0.5 });

/** The settings in force, checked. PURE. */
export function shaderConfig(s = {}) {
  const c = { ...SHADER_DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
  if (c.look !== 'own' && !SHADER_PRESETS[c.look]) c.look = DEFAULT_PRESET;
  c.code = typeof c.code === 'string' ? c.code.slice(0, SHADER_CODE_MAX) : '';
  if (!SHADER_SPEEDS.includes(Number(c.speed))) c.speed = 1; else c.speed = Number(c.speed);
  if (!SHADER_FPS.includes(Number(c.fps))) c.fps = 30; else c.fps = Number(c.fps);
  if (!SHADER_SCALES.includes(Number(c.scale))) c.scale = 0.5; else c.scale = Number(c.scale);
  return c;
}
/** The shader text to run: the pasted one when "My own" is chosen and there is one, else the look's. PURE. */
export const sourceOf = (c) => (c.look === 'own' && c.code.trim() ? c.code : presetSource(c.look === 'own' ? DEFAULT_PRESET : c.look));

const SETTINGS = [
  { key: 'look', label: 'Look', kind: 'choice', default: DEFAULT_PRESET, level: 'essential',
    options: [...Object.entries(SHADER_PRESETS).map(([k, p]) => ({ value: k, label: p.label })), { value: 'own', label: 'My own shader (pasted below)' }] },
  { key: 'code', label: 'My own shader', kind: 'text', default: '', level: 'standard', lines: 12, maxLength: SHADER_CODE_MAX,
    placeholder: 'void mainImage(out vec4 fragColor, in vec2 fragCoord) { … }',
    note: 'Paste a Shadertoy shader (one with mainImage) or a GLSL Sandbox one (with main). Ones that read pictures or sound '
      + '(iChannel) cannot run here yet. Shadertoy shaders are CC BY-NC-SA 3.0 unless their author says otherwise: credit the '
      + 'author, and not for selling. It is measured as it runs: one that flashes faster than this screen allows is slowed, '
      + 'then shown still.' },
  { key: 'speed', label: 'Speed', kind: 'choice', default: 1, level: 'standard',
    options: SHADER_SPEEDS.map((v) => ({ value: v, label: v === 1 ? 'As written' : v < 1 ? `${v === 0.5 ? 'Half' : 'A quarter'} speed` : 'Twice as fast' })) },
  { key: 'fps', label: 'Pictures a second', kind: 'choice', default: 30, level: 'advanced',
    note: 'Fewer is easier on a small computer such as a Raspberry Pi.', options: SHADER_FPS.map((v) => ({ value: v, label: String(v) })) },
  { key: 'scale', label: 'Sharpness', kind: 'choice', default: 0.5, level: 'advanced',
    note: 'Drawn at part of the panel’s size and stretched: half is soft and four times less work than full.',
    options: SHADER_SCALES.map((v) => ({ value: v, label: v === 1 ? 'Full' : v === 0.5 ? 'Half (soft)' : 'Three quarters' })) },
];

registerModule(
  { type: SHADER_TYPE, title: 'Shader', core: 'new', dependsOn: 'local', importance: 'optional',
    alsoKnownAs: ['shader', 'glsl', 'shadertoy', 'visualizer', 'moving background', 'effects', 'webgl'],
    description: 'A moving picture drawn by the graphics card: a built-in look, or a shader pasted from Shadertoy or GLSL '
      + 'Sandbox. It slows or stops itself if it flashes faster than this screen allows, and is still when nothing should move.',
    settings: SETTINGS },
  (ctx) => {
    const { mount, state } = ctx;
    let view = null, canvas = null, note = null, off = null, offMine = null, hidden = false, cfg = shaderConfig(state?.get?.());
    const reduced = () => {
      try { const a = typeof ctx.avatarContext === 'function' ? ctx.avatarContext() : null; if (a && (a.reduceMotion || a.deviceReduced)) return true; } catch { /* no host */ }
      try { return !!mount.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
    };
    const say = ({ state: st, words }) => { if (!note) return; note.textContent = words || ''; note.hidden = !words; mount.dataset.shader = st; };
    return {
      init() {
        mount.innerHTML = '<div style="position:relative;width:100%;height:100%;overflow:hidden;background:#0b1020">'
          + '<canvas data-shader-canvas aria-hidden="true" style="width:100%;height:100%;display:block"></canvas>'
          + '<p data-shader-note role="status" hidden style="position:absolute;left:8px;right:8px;bottom:8px;margin:0;padding:6px 8px;'
          + 'border-radius:8px;background:rgba(0,0,0,.7);color:#fff;font-size:.9rem;white-space:pre-wrap"></p></div>';
        canvas = mount.querySelector('[data-shader-canvas]');
        note = mount.querySelector('[data-shader-note]');
        view = createShaderView(canvas, { source: sourceOf(cfg), speed: () => cfg.speed, fps: () => cfg.fps, scale: () => cfg.scale,
          flashLimit: () => flashLimit(ctx), still: reduced, onState: say });
        if (view.ok) view.start();
        offMine = onMine(() => { view?.setSource?.(sourceOf(cfg)); if (hidden) view?.stop?.(); });
        off = state?.subscribe?.((s) => {
          const was = cfg; cfg = shaderConfig(s);
          if (sourceOf(was) !== sourceOf(cfg)) { const w = view?.setSource?.(sourceOf(cfg)); if (!w && hidden) view.stop(); }
        });
      },
      onResize() {},
      onHide() { hidden = true; view?.stop?.(); },
      onShow() { hidden = false; view?.start?.(); },
      destroy() { offMine?.(); try { off?.(); } catch { /* gone */ } view?.destroy?.(); view = null; mount.innerHTML = ''; },
      __probe: () => ({ cfg: { ...cfg }, problem: shaderProblem(sourceOf(cfg)), view: view?.probe?.() || null }),
    };
  },
);
