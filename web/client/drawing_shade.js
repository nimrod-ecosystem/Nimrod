// drawing_shade.js - A SHADER ON ONE SHAPE OF A DRAWING (row 2.878, beta). Running it, and the flash limit and the still screen that go with that, are shader_view.js's.
//
// An .svg can't carry a shader. On the page the shape is a window onto a canvas that runs one. In a file, on a screen where nothing moves, and past the first few, it is a still picture of it.
import { createShaderView, SHADER_PRESETS, presetSource } from './shader_view.js';
import { onMine } from './moving_stuff.js';

export const SHADES = Object.freeze(Object.fromEntries(Object.entries(SHADER_PRESETS).map(([k, p]) => [k, p.label.replace('colours', 'colors')])));
export const LIVE_MOST = 3;             // each is a picture drawn again thirty times a second, and a small computer has to keep up. A guess
const STILL = 360, stills = new Map();
/** One moment of it, as a picture's address. '' where this screen can't draw one. It is made once. */
export function shadeStill(of, doc = document) {
  if (!Object.hasOwn(SHADES, of)) return ''; const source = presetSource(of), had = stills.get(of); if (had?.source === source) return had.url;
  const canvas = doc.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true'); canvas.style.cssText = `position:fixed;left:-9999px;top:0;width:${STILL}px;height:${STILL}px`; doc.body.append(canvas);
  let url = ''; const view = createShaderView(canvas, { source, scale: () => 1, still: () => true });
  try { if (view.ok) { view.start(); url = canvas.toDataURL('image/jpeg', 0.85); } } catch (err) { console.warn('drawing: a still of a shader', err); } finally { view.destroy(); canvas.remove(); }
  if (url) stills.set(of, { source, url }); return url;
}
/** Half as many dots as it takes on the screen, shader_view.js's own share. Inside a drawing its size is in the drawing's own numbers: a page 24 wide would have had 12 dots, and one 3,000 wide 1,500. */
const sharp = (canvas) => (canvas.clientWidth ? (canvas.getBoundingClientRect().width / canvas.clientWidth) * 0.5 : 0.5);
/** The ones that run, each in its shape's window (`[data-shade]`, with the shape's id). A picture that is drawn again gets the same canvases back, so they go on from where they were. */
export function createShades({ doc = document, flashLimit, still, onWords = () => {} }) {
  const all = new Map(); let on = true;
  const off = onMine(() => { for (const x of all.values()) { x.view.setSource(presetSource(x.of)); if (!on) x.view.stop(); } });
  const drop = (id) => { all.get(id).view.destroy(); all.get(id).canvas.remove(); all.delete(id); };
  return {
    sync(root) {
      const want = new Map([...root.querySelectorAll('[data-shade]')].map((el) => [el.dataset.shade, el]));
      for (const [id, x] of [...all]) if (want.get(id)?.dataset.of !== x.of) drop(id);
      for (const [id, el] of want) {
        let x = all.get(id); if (x) { el.append(x.canvas); continue; }
        const canvas = doc.createElement('canvas'); canvas.style.cssText = 'display:block;width:100%;height:100%'; el.append(canvas);
        x = { of: el.dataset.of, canvas, view: createShaderView(canvas, { source: presetSource(el.dataset.of), scale: () => sharp(canvas), flashLimit, still, onState: ({ state, words }) => { if (words && state !== 'running') onWords(words); } }) }; all.set(id, x); if (on && x.view.ok) x.view.start();
      }
    },
    run(yes) { on = yes; for (const x of all.values()) { if (yes) x.view.start(); else x.view.stop(); } },
    count: () => all.size,
    destroy() { off(); for (const id of [...all.keys()]) drop(id); },
  };
}
