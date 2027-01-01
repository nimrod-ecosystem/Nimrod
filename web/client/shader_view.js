// shader_view.js -- A FRAGMENT SHADER ON A CANVAS, UNDER THE SCREEN'S FLASH AND MOTION SETTINGS (2026-12-15).
//
// Mike, 2026-12-15: "Go with your shader plan. We want to introduce 3d to the site anyway, so shaders would be good for
// that." The plan, step 1: one way to run a shader -- pasted from Shadertoy (mainImage, iTime, iResolution, iMouse) or
// GLSL Sandbox (main, time, resolution, mouse) -- with the screen's protections built in, so every later use (a
// backdrop, a 3D room's material, a node editor's output) gets them by using this.
//
// THE PROTECTIONS, and why each is here rather than left to the shader:
//   - THE FLASH LIMIT (flash_limit.js): a shader is code somebody pasted; nothing about it promises not to flash. So
//     this one MEASURES: it draws the same shader into a 16-by-16 picture beside the real one, reads it back, and counts
//     flashes (WCAG's: a pair of opposing changes of at least a tenth of the light, the darker under 0.8) in each of 16
//     parts of the picture over the last second. Over the limit: the shader is slowed to half speed, and again; still
//     over at a sixteenth, it stops on a still picture and says why. ARGUED: a 4-by-4 grid makes each part a sixteenth
//     of the PANEL, which on a small panel is far smaller than WCAG's area (about a tenth of a screen), so this is
//     stricter than WCAG, never looser. Red flashes (WCAG's second test) are not measured separately yet; said.
//   - NOTHING MOVES (the screen's reduce-motion setting): one picture, drawn once, no loop.
//   - A SCREEN THAT CANNOT DRAW IT (no WebGL, a shader that does not compile, a lost graphics context): a plain
//     message in words in place of the picture. Nothing waits on an answer.
// PURE where it can be (the source wrapping, the flash count, the light of a colour): the suites check those without a
// graphics card. The drawing itself needs a browser with WebGL.

import { applyGrade, gradeDots } from './lut.js';
import { RECIPES, sourceOf as built, sourceFor } from './moving_stuff.js';

export const SHADER_FPS = Object.freeze([15, 30, 60]);
export const SHADER_SCALES = Object.freeze([0.5, 0.75, 1]);
export const SHADER_SPEEDS = Object.freeze([0.25, 0.5, 1, 2]);
// Flash measuring: the probe picture's size and its grid, and how often it is read (every Nth frame drawn). [Plumbing: the
// grid is argued above; 16 pixels is the smallest picture that still gives each part 16 samples. EVERY frame, not every
// other: a shader that changes on alternate frames (iFrame odd or even) would show a probe read every 2nd frame the same
// picture each time and never be caught -- the suite's strobe found exactly that. The cost is one tiny read a frame.]
export const PROBE_SIZE = 16;
export const PROBE_GRID = 4;
export const PROBE_EVERY = 1;
// WCAG 2.3.1's general flash: a change of at least 10% of the light, where the darker state is under 0.80.
export const FLASH_DELTA = 0.1;
export const FLASH_DARK = 0.8;
// The slowest it slows to before stopping on a still picture.
export const SLOWEST = 1 / 16;

// ---- the built-in looks: written for Nimrod (no one else's licence), slow and soft by design ----------------------------
export const SHADER_PRESETS = Object.freeze({
  drift: { label: 'Drifting colours', source: `void mainImage(out vec4 o, in vec2 f) {
  vec2 uv = f / iResolution.xy;
  float t = iTime * 0.05;
  vec3 c = 0.5 + 0.4 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + uv.x * 0.5 + uv.y * 0.3 + t));
  o = vec4(mix(c, vec3(0.08, 0.10, 0.18), 0.5), 1.0);
}` },
  aurora: { label: 'Northern lights', source: `float band(vec2 uv, float k, float t) {
  float y = 0.55 + 0.12 * sin(uv.x * (2.0 + k) + t * (0.3 + 0.1 * k)) + 0.05 * sin(uv.x * 7.0 - t * 0.2 + k);
  return exp(-pow((uv.y - y) * (9.0 + 3.0 * k), 2.0));
}
void mainImage(out vec4 o, in vec2 f) {
  vec2 uv = f / iResolution.xy;
  float t = iTime * 0.4;
  vec3 sky = mix(vec3(0.02, 0.03, 0.08), vec3(0.05, 0.08, 0.16), uv.y);
  vec3 c = sky + band(uv, 0.0, t) * vec3(0.10, 0.55, 0.35) + band(uv, 1.0, t) * vec3(0.20, 0.25, 0.55) * 0.8;
  o = vec4(c, 1.0);
}` },
  ripples: { label: 'Slow ripples', source: `void mainImage(out vec4 o, in vec2 f) {
  vec2 p = (f - 0.5 * iResolution.xy) / iResolution.y;
  float d = length(p);
  float w = 0.5 + 0.5 * sin(d * 18.0 - iTime * 0.8);
  vec3 c = mix(vec3(0.05, 0.12, 0.20), vec3(0.15, 0.35, 0.45), w * smoothstep(1.2, 0.0, d));
  o = vec4(c, 1.0);
}` },
  // (Mike, 2027-01-01) ...and the materials that move, each built from boxes and wires that somebody can open (moving_stuff.js).
  ...Object.fromEntries(Object.entries(RECIPES).map(([name, r]) => [name, { label: r.label, source: built(r) }])),
});
export const DEFAULT_PRESET = 'drift';
/** The text to run for a look: somebody's own changed copy of it on this screen when there is one, else the look's. */
export const presetSource = (name) => sourceFor(name) || SHADER_PRESETS[name].source;

/** Which kind of shader text this is: 'shadertoy' (mainImage), 'sandbox' (main, time/resolution), or null. PURE. */
export function shaderKind(src) {
  const s = String(src || '');
  if (/\bvoid\s+mainImage\s*\(/.test(s)) return 'shadertoy';
  if (/\bvoid\s+main\s*\(\s*(void)?\s*\)/.test(s)) return 'sandbox';
  return null;
}
/** Why this text cannot run here, in words, or ''. PURE. */
export function shaderProblem(src) {
  const s = String(src || '');
  if (!s.trim()) return 'There is no shader text.';
  if (!shaderKind(s)) return 'This is not a shader this can run: it needs a mainImage (Shadertoy) or a main (GLSL Sandbox).';
  if (/\biChannel\d/.test(s)) return 'This shader reads pictures or sound (iChannel), which this cannot give it yet.';
  if (/\bbackbuffer\b/.test(s)) return 'This shader reads its own last frame (backbuffer), which this cannot give it yet.';
  return '';
}

/** The fragment shader to compile: { gl2: text for WebGL2, gl1: text for WebGL1 }. PURE. */
export function wrapShader(src) {
  const s = String(src || '').replace(/^\s*#version[^\n]*\n/, '');
  if (shaderKind(s) === 'sandbox') {
    // GLSL Sandbox: GLSL ES 1.00 as written, its own uniforms; both contexts compile 1.00.
    const head = `precision highp float;\nuniform float time;\nuniform vec2 resolution;\nuniform vec2 mouse;\n`;
    const body = s.replace(/^\s*precision\s+\w+\s+float\s*;/m, '').replace(/^\s*uniform\s+(float\s+time|vec2\s+resolution|vec2\s+mouse)\s*;/gm, '');
    const text = `${head}#line 1\n${body}`;
    return { gl2: text, gl1: text };
  }
  const uniforms = 'uniform vec3 iResolution;\nuniform float iTime;\nuniform float iTimeDelta;\nuniform int iFrame;\nuniform vec4 iMouse;\nuniform vec4 iDate;\n';
  return {
    gl2: `#version 300 es\nprecision highp float;\nprecision highp int;\n${uniforms}out vec4 nimrodOut;\n#line 1\n${s}\n`
      + 'void main() { vec4 c = vec4(0.0, 0.0, 0.0, 1.0); mainImage(c, gl_FragCoord.xy); nimrodOut = vec4(c.rgb, 1.0); }\n',
    gl1: `precision highp float;\n${uniforms}#line 1\n${s}\n`
      + 'void main() { vec4 c = vec4(0.0, 0.0, 0.0, 1.0); mainImage(c, gl_FragCoord.xy); gl_FragColor = vec4(c.rgb, 1.0); }\n',
  };
}

/** WCAG relative luminance of an 8-bit sRGB colour. PURE. */
export function lightOf(r, g, b) {
  const lin = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
/** The mean light of each grid part of an RGBA picture (size x size). PURE. */
export function partsLight(px, size = PROBE_SIZE, grid = PROBE_GRID) {
  const step = size / grid, out = new Array(grid * grid).fill(0);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    out[Math.floor(y / step) * grid + Math.floor(x / step)] += lightOf(px[i], px[i + 1], px[i + 2]);
  }
  return out.map((v) => v / (step * step));
}

/**
 * The flash counter: `push(ms, lights[])` after each reading -> the most flashes in any part in the last second.
 * A transition is a change of at least FLASH_DELTA from the last turning point, the darker side under FLASH_DARK;
 * a flash is two opposing transitions (WCAG). PURE (no clock of its own).
 */
export function flashCounter({ delta = FLASH_DELTA, dark = FLASH_DARK, windowMs = 1000 } = {}) {
  const parts = [];   // per part: { ref (the light at the last turning point), dir (+1/-1/0), times [] }
  return {
    push(ms, lights) {
      let worst = 0;
      lights.forEach((l, k) => {
        const p = parts[k] || (parts[k] = { ref: l, dir: 0, times: [] });
        const d = l - p.ref;
        if (Math.abs(d) >= delta && Math.min(l, p.ref) < dark) {
          const dir = Math.sign(d);
          if (dir !== p.dir) p.times.push(ms);
          p.dir = dir; p.ref = l;
        } else if (Math.sign(d) === p.dir && Math.abs(d) > 0) p.ref = l;   // still going the same way: follow it
        while (p.times.length && p.times[0] <= ms - windowMs) p.times.shift();
        worst = Math.max(worst, Math.floor(p.times.length / 2));
      });
      return worst;
    },
    reset() { parts.length = 0; },
  };
}

const VERT2 = '#version 300 es\nin vec2 p;\nvoid main() { gl_Position = vec4(p, 0.0, 1.0); }\n';
const VERT1 = 'attribute vec2 p;\nvoid main() { gl_Position = vec4(p, 0.0, 1.0); }\n';

/**
 * Run a shader on `canvas`. Options (getters are read each frame, so a settings change applies at once):
 *   source, speed(), fps(), scale(), flashLimit() (per second; Infinity = none), still() (nothing moves),
 *   onState({ state: 'running'|'still'|'slowed'|'stopped'|'error', words }).
 * -> { ok, words, setSource(src), start(), stop(), destroy(), probe() }.
 */
export function createShaderView(canvas, { source = SHADER_PRESETS[DEFAULT_PRESET].source, speed = () => 1, fps = () => 30,
  scale = () => 0.5, flashLimit = () => Infinity, still = () => false, onState = () => {}, now = () => performance.now() } = {}) {
  let gl = null, v2 = false;
  try { gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: false }); v2 = !!gl; } catch { gl = null; }
  if (!gl) { try { gl = canvas.getContext('webgl', { antialias: false }); } catch { gl = null; } }
  const tell = (state, words = '') => { last = { state, words }; try { onState(last); } catch { /* the host's */ } };
  let last = { state: 'stopped', words: '' };
  if (!gl) {
    const words = 'This screen cannot draw shaders (its browser has no WebGL).';
    tell('error', words);
    return { ok: false, words, setSource() {}, start() {}, stop() {}, destroy() {}, probe: () => ({ ...last }) };
  }
  applyGrade(canvas, 'scenes');
  let prog = null, uni = {}, buf = null, fbo = null, tex = null, raf = 0, dead = false, lost = false;
  let t = 0, prevMs = 0, lastDraw = 0, frame = 0, slow = 1, flashes = 0;
  const counter = flashCounter();
  const px = new Uint8Array(PROBE_SIZE * PROBE_SIZE * 4);
  let kind = 'shadertoy';

  function compile(type, text) {
    const s = gl.createShader(type);
    gl.shaderSource(s, text); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s) || 'it did not compile'; gl.deleteShader(s); throw new Error(log); }
    return s;
  }
  function build(src) {
    const problem = shaderProblem(src);
    if (problem) throw new Error(problem);
    kind = shaderKind(src);
    const w = wrapShader(src);
    const sandbox = kind === 'sandbox';
    const vs = compile(gl.VERTEX_SHADER, v2 && !sandbox ? VERT2 : VERT1);
    const fs = compile(gl.FRAGMENT_SHADER, v2 ? w.gl2 : w.gl1);
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const log = gl.getProgramInfoLog(p) || 'it did not link'; gl.deleteProgram(p); throw new Error(log); }
    if (prog) gl.deleteProgram(prog);
    prog = p;
    uni = {};
    for (const n of ['iResolution', 'iTime', 'iTimeDelta', 'iFrame', 'iMouse', 'iDate', 'time', 'resolution', 'mouse']) uni[n] = gl.getUniformLocation(p, n);
  }
  function setup() {
    buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);   // one triangle over the screen
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, PROBE_SIZE, PROBE_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function drawAt(w, h, dt) {
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const d = new Date();
    if (uni.iResolution) gl.uniform3f(uni.iResolution, w, h, 1);
    if (uni.iTime) gl.uniform1f(uni.iTime, t);
    if (uni.iTimeDelta) gl.uniform1f(uni.iTimeDelta, dt);
    if (uni.iFrame) gl.uniform1i(uni.iFrame, frame);
    if (uni.iMouse) gl.uniform4f(uni.iMouse, 0, 0, 0, 0);
    if (uni.iDate) gl.uniform4f(uni.iDate, d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds());
    if (uni.time) gl.uniform1f(uni.time, t);
    if (uni.resolution) gl.uniform2f(uni.resolution, w, h);
    if (uni.mouse) gl.uniform2f(uni.mouse, 0.5, 0.5);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function size() {
    const k = Math.max(0.1, Number(scale()) || 0.5);
    const w = Math.max(1, Math.round((canvas.clientWidth || 300) * k)), h = Math.max(1, Math.round((canvas.clientHeight || 150) * k));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return [w, h];
  }
  function measure(ms) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    drawAt(PROBE_SIZE, PROBE_SIZE, 0);
    gl.readPixels(0, 0, PROBE_SIZE, PROBE_SIZE, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    flashes = counter.push(ms, partsLight(gradeDots(canvas, px)));     // as they are seen, in the color look if there is one
    const limit = Number(flashLimit());
    if (!(Number.isFinite(limit) && flashes > limit)) return;
    if (slow / 2 >= SLOWEST) {
      slow /= 2; counter.reset();
      tell('slowed', `This shader flashed faster than this screen allows, so it runs at ${slow === 0.5 ? 'half' : `1/${Math.round(1 / slow)}`} speed.`);
    } else {
      stop();
      tell('still', 'This shader flashes faster than this screen allows, even slowed right down, so it is shown still.');
    }
  }
  function loop() {
    if (dead || lost) return;
    raf = requestAnimationFrame(loop);
    const ms = now();
    const gap = 1000 / (SHADER_FPS.includes(Number(fps())) ? Number(fps()) : 30);
    if (ms - lastDraw < gap - 1) return;
    const dt = prevMs ? Math.min(0.25, (ms - prevMs) / 1000) : 0;
    prevMs = ms; lastDraw = ms;
    t += dt * (Number(speed()) || 1) * slow;
    frame += 1;
    const [w, h] = size();
    if (Number.isFinite(Number(flashLimit())) && frame % PROBE_EVERY === 0) { measure(ms); if (!raf) return; }
    drawAt(w, h, dt);
  }
  function drawStill() {
    const [w, h] = size();
    t = 10; drawAt(w, h, 0);   // a moment a little way in: most shaders look like themselves by then
    tell('still', 'Nothing moves on this screen, so the shader is shown as one still picture.');
  }
  function start() {
    if (dead || lost || !prog) return;
    stop();
    if (still()) { drawStill(); return; }
    prevMs = 0; lastDraw = 0;
    tell(slow < 1 ? 'slowed' : 'running', last.state === 'slowed' ? last.words : '');
    raf = requestAnimationFrame(loop);
  }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }
  const onLost = (e) => { e.preventDefault(); lost = true; stop(); tell('error', 'The graphics card stopped drawing this shader. It starts again when the page is opened again.'); };
  canvas.addEventListener('webglcontextlost', onLost);

  let words = '';
  try { setup(); build(source); } catch (e) { words = `This shader could not be drawn: ${String(e.message || e).slice(0, 400)}`; tell('error', words); }
  return {
    ok: !!prog && !words, words,
    setSource(src) {
      try { build(src); slow = 1; counter.reset(); t = 0; frame = 0; start(); return ''; } catch (e) {
        const w = `This shader could not be drawn: ${String(e.message || e).slice(0, 400)}`; stop(); tell('error', w); return w;
      }
    },
    start, stop,
    destroy() { dead = true; stop(); canvas.removeEventListener('webglcontextlost', onLost); try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* gone */ } },
    probe: () => ({ ...last, kind, slow, flashes, t, frame, v2 }),
  };
}
