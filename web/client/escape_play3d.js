// escape_play3d.js — PLAYS A FULL 3D ROOM: the picture, the places to press, what you carry, the notebook (row 2.786).
//
// escape_quest.js holds the rules, scene3d.js draws, a pack in rooms3d/ is one room: { room, size, scene, pose, paints,
// lights }. modules/escape_room.js is the panel around this: Start, pausing, the moving ring, resting, sounds, settings.
//
//   * EVERYTHING THAT CAN BE PRESSED IS A REAL BUTTON laid over its place in the picture, with a name. So a mouse, a finger, a
//     keyboard, a screen reader and one switch all press the same thing, and the site's one walk (control_walk.js) reaches it.
//   * IT DRAWS ONLY WHEN SOMETHING CHANGED. The eye glides to a new place in GLIDE_MS; with less motion asked for, it is just there.
//     A press during a glide ends the glide first, so nobody has to wait for one.
//   * A TUNE (`play` in a rule) is asked of the pack: pack.play(go, name) -> [{ at, hz?, ms?, type?, set? }], `at` in ms from its start, `set`
//     the parts that move with that note. It is heard and seen together, and the next press ends it: nobody has to wait for one.
//   * NO 3D ON THIS SCREEN (an old browser, or the computer took it away): the same buttons, as a plain list of names. Each clue
//     is also in words in the notebook, so the room can still be finished.
import { createScene3d } from './scene3d.js';
import { esc } from './quiz_flow.js';
import { startQuest, resumeQuest, thingsHere, waysHere, press, hold, look, hint, notesOf, goalNow } from './escape_quest.js';

export const GLIDE_MS = 650;       // long enough to see which way you turned, short enough not to wait for
export const PART_MS = 450;        // a lid, a door, a hand of a clock
const SPOT_MIN = 48;               // a finger's width: a small thing far away can still be hit
const SLOW_FRAME_MS = 55;          // slower than about 18 pictures a second looks like stuttering: draw with fewer dots then

const STYLE_ID = 'escape-play3d-style';
const CSS = `
.ep{position:relative;width:100%;height:100%;min-height:0;display:grid;grid-template-rows:minmax(0,1fr) auto;gap:.35rem}
.ep-stage{position:relative;min-height:0;overflow:hidden;isolation:isolate;border-radius:10px;background:var(--surface-alt,var(--surface,Canvas))}
.ep[data-wait="1"] .ep-stage::before{content:"Opening the room. The first time takes a few seconds.";position:absolute;inset:0;display:grid;place-items:center;padding:1rem;text-align:center;z-index:1;color:var(--text,CanvasText);font-size:1.2em}
.ep[data-wait="1"] canvas{visibility:hidden}
.ep-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.ep-where{position:absolute;left:.5rem;top:.5rem;z-index:3;margin:0;padding:.25em .7em;border-radius:999px;background:var(--surface,Canvas);color:var(--text);
  font-size:clamp(13px,1.9vmin,20px);opacity:.9;pointer-events:none}
.ep-spot{position:absolute;padding:0;border:2px solid transparent;border-radius:12px;background:none;color:inherit;font:inherit;cursor:pointer;touch-action:manipulation}
.ep-spot > span{position:absolute;left:50%;bottom:calc(100% + 4px);translate:-50% 0;width:max-content;max-width:14em;padding:.2em .6em;border-radius:8px;background:var(--surface,Canvas);
  color:var(--text);font-size:clamp(14px,2vmin,22px);font-weight:600;line-height:1.2;opacity:0;pointer-events:none}
.ep-spot[data-low="1"] > span{bottom:auto;top:4px}
.ep-spot[data-short="1"] > span{padding:0 .35em;line-height:1.25}
.ep-spot[data-tag="below"] > span{bottom:auto;top:calc(100% + 4px)}
.ep-spot[data-tag="left"] > span{bottom:auto;top:40%;left:auto;right:calc(100% + 4px);translate:none}
.ep-spot[data-tag="right"] > span{bottom:auto;top:40%;left:calc(100% + 4px);translate:none}
.ep-spot[data-edge="left"] > span{left:0;translate:0 0}
.ep-spot[data-edge="right"] > span{left:auto;right:0;translate:0 0}
.ep-spot:hover,.ep-spot:focus-visible,.ep-spot.is-scan{border-color:var(--accent);z-index:900 !important}
.ep-spot:hover > span,.ep-spot:focus-visible > span,.ep-spot.is-scan > span,.ep[data-names="always"] .ep-spot > span{opacity:1}
.ep-spot:focus-visible{outline:3px solid var(--focus,currentColor);outline-offset:2px}
.er[data-on="1"] .ep button.is-scan{outline:4px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:2px;box-shadow:0 0 0 2px var(--surface,Canvas)}
.ep[data-gliding="1"] .ep-spots{visibility:hidden}
.ep-tools,.ep-bag{display:flex;flex-wrap:wrap;gap:.4rem;justify-content:center;align-items:center}
.ep-foot{display:grid;gap:.35rem}
.ep-bag > button[aria-pressed="true"]{border-color:var(--accent);background:var(--accent-soft,var(--surface-alt,var(--surface)));font-weight:800}
.ep[data-ask="1"] .ep-bag > button{border-color:var(--accent)}
.ep-bag > i{font-style:normal;font-size:clamp(13px,1.8vmin,19px);color:var(--text-soft,currentColor)}
.ep-foot .n-btn{min-width:48px;padding:.2em .8em;font-size:clamp(14px,2.1vmin,22px)}
.ep-book{position:absolute;inset:0;z-index:950;overflow:auto;padding:1rem;background:var(--surface,Canvas);color:var(--text)}
.ep-book h3{margin:.2em 0;font-size:clamp(18px,3vmin,30px)}
.ep-book dl{margin:.6em 0;display:grid;gap:.7em;font-size:clamp(15px,2.3vmin,24px);line-height:1.35}
.ep-book dt{font-weight:700}.ep-book dd{margin:0}
.ep-book > div{display:flex;flex-wrap:wrap;gap:.5rem}
.ep[data-plain="1"] .ep-stage{overflow:auto;padding:2.8rem .6rem .6rem}
.ep[data-plain="1"] .ep-spots{display:flex;flex-wrap:wrap;gap:.5rem;justify-content:center}
.ep[data-plain="1"] .ep-spot{position:static;min-height:48px;padding:.4em .9em;border-color:var(--border);background:var(--surface,Canvas)}
.ep[data-plain="1"] .ep-spot > span{position:static;translate:none;opacity:1;padding:0}
.ep[data-end="1"] .ep-foot,.ep[data-end="1"] .ep-spots{visibility:hidden}
`;

/** One angle to another the short way round. */
const angle = (a, b, t) => a + ((((b - a) % 360) + 540) % 360 - 180) * t;
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

/**
 * mount      an empty element to live in
 * pack       the room
 * saved      a game kept from before, or null
 * options    () => ({ easy, names, still })   read when needed, so a changed setting counts at once
 * keep(go)   called when there is something new to remember (null: the game is over)
 * heard(ev)  called with what happened, for a sound
 * tone(hz, ms, type)  one note of a tune, when sounds are on
 * settled()  the buttons are where they belong now
 */
export function createPlay3d({ mount, pack, saved = null, options = () => ({}), keep = () => {}, heard = () => {}, tone = () => {}, settled = () => {}, rand = Math.random,
  now = () => performance.now(), makeScene = createScene3d } = {}) {
  const doc = mount.ownerDocument, win = doc.defaultView, { room } = pack;
  if (!doc.getElementById(STYLE_ID)) doc.head.append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS }));
  mount.innerHTML = '<div class="ep"><div class="ep-stage"><canvas aria-hidden="true"></canvas><p class="ep-where"></p><div class="ep-spots"></div><div class="ep-book" hidden></div></div>'
    + '<div class="ep-foot"><div class="ep-bag" role="group" aria-label="What you carry"></div><div class="ep-tools"></div></div></div>';
  const root = mount.firstElementChild, [stage, where, spots, book, bag, tools] = ['stage', 'where', 'spots', 'book', 'bag', 'tools'].map((k) => root.querySelector(`.ep-${k}`));
  let go = resumeQuest(room, saved), line = '', open = false, sure = false, dead = false, slow = false;
  const back = !!go && go.presses > 0;
  if (!go) go = startQuest(room, rand);
  line = back ? 'Welcome back. The room is just as you left it.' : room.story;
  let scene = null, painted = {}, glide = null, frame = null, late = null, seen = null, ask = false, tune = [];

  function build() {
    scene?.destroy();
    let canvas = stage.querySelector('canvas');
    if (scene) { const fresh = doc.createElement('canvas'); fresh.setAttribute('aria-hidden', 'true'); canvas.replaceWith(fresh); canvas = fresh; }
    try { scene = makeScene(canvas, { root: pack.scene(go), room: pack.size, light: pack.lights(go), onLost: () => drawNow(), onReady: shown, onFail: flat }); }
    catch (err) { console.error('escape room: the 3D picture', err); scene = null; }
    root.dataset.plain = scene ? '0' : '1';
    root.dataset.wait = scene?.ready && !scene.ready() ? '1' : '0';
    canvas.hidden = !scene;
    painted = pack.paints?.(go) || {};
    glide = null;
    if (scene) { scene.camera(room.views[go.view]); for (const [k, v] of Object.entries(pack.pose(go))) Object.assign(scene.node(k), clean(v)); }
  }
  /** The picture can be drawn now: the first time on a computer that takes a few seconds. */
  function shown() { root.dataset.wait = '0'; settle(); drawNow(); }
  /** It cannot be drawn after all: the plain list of things, as when there is no 3D. */
  function flat(err) {
    console.error('escape room: the 3D picture', err);
    if (dead) return;
    settle(); scene?.destroy(); scene = null;
    root.dataset.plain = '1'; root.dataset.wait = '0'; stage.querySelector('canvas').hidden = true;
    lay();
  }
  const clean = ({ jump, ...v }) => v;
  function drawNow(rough = false) { if (scene && !dead) scene.render({ rough }); }

  // ---- moving from how it was to how it is --------------------------------------------------------------------------------
  function settle() {
    if (!glide) return;
    if (frame) win.cancelAnimationFrame(frame);
    clearTimeout(late); frame = late = null;
    const g = glide; glide = null;
    stepTo(g, Infinity);
    root.dataset.gliding = '0';
    drawNow(); lay();
  }
  function stepTo(g, t) {
    if (g.cam) { const k = ease(Math.min(1, t / GLIDE_MS)); scene.camera({ eye: g.cam.a.eye.map((v, i) => mix(v, g.cam.b.eye[i], k)), look: turnLook(g.cam, k), wide: mix(g.cam.a.wide || 4, g.cam.b.wide || 4, k) }); }
    const k = ease(Math.min(1, t / PART_MS));
    for (const m of g.parts) {
      if (m.b.at) m.n.at = m.b.at.map((v, i) => mix(m.a.at[i], v, k));
      if (m.b.turn) m.n.turn = m.b.turn.map((v, i) => (k >= 1 ? v : angle(m.a.turn[i], v, k)));
    }
  }
  /** Turning to another wall goes round, not through the middle: the direction is turned, not the point looked at. */
  function turnLook({ a, b, turn }, k) {
    if (k >= 1) return b.look;
    const eye = a.eye.map((v, i) => mix(v, b.eye[i], k)), d = (c) => c.look.map((v, i) => v - c.eye[i]), p = d(a), q = d(b);
    if (!turn) return a.look.map((v, i) => mix(v, b.look[i], k));
    const ya = (Math.atan2(p[0], p[2]) * 180) / Math.PI, yb = (Math.atan2(q[0], q[2]) * 180) / Math.PI, y = (angle(ya, yb, k) * Math.PI) / 180;
    const flat = mix(Math.hypot(p[0], p[2]), Math.hypot(q[0], q[2]), k);
    return [eye[0] + Math.sin(y) * flat, eye[1] + mix(p[1], q[1], k), eye[2] + Math.cos(y) * flat];
  }
  function show() {
    if (!scene) { lay(); return; }
    settle();
    const want = pack.pose(go), parts = [], view = room.views[go.view], turned = seen && seen !== go.view && !room.views[seen].back && !view.back;
    for (const [k, v] of Object.entries(want)) {
      const n = scene.node(k);
      if (!n) { console.error(`escape room: nothing called ${k}`); continue; }
      const { at, turn, jump, ...now1 } = v;
      Object.assign(n, now1);
      if (jump) { if (at) n.at = at; if (turn) n.turn = turn; continue; }
      const moves = (x, y) => x && x.some((q, i) => Math.abs(q - y[i]) > 1e-4);
      if (moves(at, n.at) || moves(turn, n.turn)) parts.push({ n, a: { at: [...n.at], turn: [...n.turn] }, b: { at, turn } });
    }
    const paint = pack.paints?.(go) || {};
    for (const [k, v] of Object.entries(paint)) if (painted[k] !== v) scene.repaint(k);
    painted = paint;
    scene.light(pack.lights(go));
    const cam = seen && seen !== go.view ? { a: scene.eye(), b: view, turn: turned } : null;
    seen = go.view;
    const still = options().still || doc.hidden;
    if (still || (!cam && !parts.length)) { stepTo({ cam: cam || { a: view, b: view }, parts }, Infinity); drawNow(); lay(); return; }
    glide = { cam, parts, from: now() };
    root.dataset.gliding = cam ? '1' : '0';
    const long = Math.max(cam ? GLIDE_MS : 0, parts.length ? PART_MS : 0);
    let last = now();
    const tick = () => {
      frame = null;
      if (dead || !glide) return;
      const t = now() - glide.from;
      if (t >= long) { settle(); return; }
      if (now() - last > SLOW_FRAME_MS && t > 100) slow = true;
      last = now();
      stepTo(glide, t); drawNow(slow);
      frame = win.requestAnimationFrame(tick);
    };
    late = setTimeout(settle, long + 400);           // a page that is not being shown gets no frames: end up right anyway
    if (!cam) lay();
    tick();
  }

  // ---- the buttons -------------------------------------------------------------------------------------------------------------
  function lay() {
    if (dead) return;
    const here = thingsHere(room, go), W = stage.clientWidth, H = stage.clientHeight, old = new Map([...spots.children].map((b) => [b.dataset.q, b]));
    const list = here.map((t) => ({ t, r: scene ? scene.rectOf(t.box || t.node || t.id) : { x: 0, y: 0, w: 1, h: 1, far: 0 } })).filter((q) => q.r);
    // Left to right, so the ring goes the way a person reads.
    list.sort((a, b) => (a.r.x + a.r.w / 2) - (b.r.x + b.r.w / 2) || a.r.y - b.r.y);
    list.forEach(({ t, r }, i) => {
      const q = `thing:${t.id}`;
      let b = old.get(q);
      if (!b) { b = doc.createElement('button'); b.type = 'button'; b.className = 'ep-spot'; b.dataset.q = q; b.append(doc.createElement('span')); }
      old.delete(q);
      const shown = options().names === 'always' && scene ? t.short || t.label : t.label;
      if (b.firstChild.textContent !== shown) b.firstChild.textContent = shown;
      if (shown !== t.label) b.setAttribute('aria-label', t.label); else b.removeAttribute('aria-label');
      b.dataset.tag = t.tag || ''; b.dataset.short = shown !== t.label ? '1' : '0';
      if (scene) {
        const w = Math.max(SPOT_MIN, r.w), h = Math.max(SPOT_MIN, r.h), x = Math.max(0, Math.min(W - w, r.x + r.w / 2 - w / 2)), y = Math.max(0, Math.min(H - h, r.y + r.h / 2 - h / 2));
        // A small thing in front of a large one is on top of it.
        b.style.cssText = `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;z-index:${Math.max(1, 800 - Math.round(Math.sqrt(w * h)))}`;
        b.dataset.low = y < 44 ? '1' : '0';
        b.dataset.edge = x + w / 2 < W * 0.16 ? 'left' : x + w / 2 > W * 0.84 ? 'right' : '';
      } else b.style.cssText = '';
      if (spots.children[i] !== b) spots.insertBefore(b, spots.children[i] || null);
    });
    for (const b of old.values()) b.remove();
    if (scene && options().names === 'always') spread();
    settled();
  }
  /** Names that are shown all the time: one that would cover the one before it goes a row up, or down when it stands below. */
  function spread() {
    const done = [];
    for (const b of spots.children) {
      const s = b.firstChild;
      s.style.marginBottom = s.style.marginTop = '';
      const r = s.getBoundingClientRect(), { top, bottom } = stage.getBoundingClientRect(), under = b.dataset.tag === 'below';
      let up = 0;
      const hits = () => done.some((q) => r.left < q.right && r.right > q.left && r.top - up < q.bottom && r.bottom - up > q.top);
      while (under && hits() && r.bottom - up + r.height + 3 < bottom) up -= r.height + 3;
      while (!b.dataset.tag && hits() && r.top - up - r.height - 3 > top) up += r.height + 3;
      if (up < 0) s.style.marginTop = `${-up}px`;
      if (up > 0) s.style.marginBottom = `${b.dataset.low === '1' ? 0 : up}px`;
      done.push({ left: r.left, right: r.right, top: r.top - up, bottom: r.bottom - up });
    }
  }
  const same = (el, html) => { if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } };
  const btn = (q, label, more = '') => `<button type="button" class="n-btn is-game" data-q="${q}"${more}>${esc(label)}</button>`;
  function bars() {
    const o = options();
    root.dataset.names = o.names || 'pointed'; root.dataset.ask = ask ? '1' : '0'; root.dataset.end = go.out ? '1' : '0';
    where.textContent = room.views[go.view].label;
    same(bag, go.items.length ? `<i>You carry:</i>${go.items.map((i) => btn(`item:${i}`, room.items[i].label, ` aria-pressed="${go.held === i}"`)).join('')}` : '<i>You carry nothing yet.</i>');
    const words = { left: '◀ Look left', right: 'Look right ▶', back: '◀ Step back' };
    same(tools, waysHere(room, go).filter((w) => w.way !== 'right').map((w) => btn(`way:${w.way}`, words[w.way], ` title="${esc(w.label)}"`)).join('')
      + btn('notes', `Notebook${go.notes.length ? ` (${go.notes.length})` : ''}`) + btn('hint', 'Hint')
      + waysHere(room, go).filter((w) => w.way === 'right').map((w) => btn(`way:${w.way}`, words[w.way], ` title="${esc(w.label)}"`)).join(''));
    book.hidden = !open;
    for (const el of [spots, bag, tools]) el.inert = open;
    if (open) {
      const n = notesOf(room, go);
      same(book, `<h3>What you have noticed</h3>${n.length ? `<dl>${n.map((x) => `<div><dt>${esc(x.title)}</dt><dd>${esc(x.text)}</dd></div>`).join('')}</dl>` : '<p>Nothing yet. What you find is kept here.</p>'}`
        + `<div>${btn('close', 'Close the notebook')}${btn('fresh', sure ? 'Yes, start this room again' : 'Start this room again')}</div>`);
    }
  }
  function refresh() { bars(); show(); }

  // ---- a tune, heard and seen --------------------------------------------------------------------------------------------------------
  function hush() {
    if (!tune.length) return;
    tune.forEach(clearTimeout); tune = [];
    if (scene) { for (const [k, v] of Object.entries(pack.pose(go))) Object.assign(scene.node(k), clean(v)); drawNow(); }
  }
  function perform(name) {
    const steps = pack.play?.(go, name) || [];
    if (!steps.length) return;
    const wait = options().still ? 0 : GLIDE_MS;           // the eye may still be on its way there
    tune = steps.map((s) => setTimeout(() => {
      if (dead) return;
      settle();
      if (s.hz) tone(s.hz, s.ms || 400, s.type || 'sine');
      if (scene && s.set) { for (const [k, v] of Object.entries({ ...pack.pose(go), ...s.set })) { const n = scene.node(k); if (n) Object.assign(n, clean(v)); } drawNow(slow); }
    }, wait + s.at));
    tune.push(setTimeout(hush, wait + Math.max(...steps.map((s) => s.at + (s.ms || 400)))));
  }

  // ---- a press --------------------------------------------------------------------------------------------------------------------
  function again() { go = startQuest(room, rand); line = room.story; open = sure = ask = false; seen = null; build(); refresh(); keep(go); }
  function pressed(q, d = 1) {
    if (dead || !q) return;
    hush(); settle();
    let song = '';
    const ear = (e) => { if (e.startsWith('play:')) song ||= e.slice(5); else heard(e); };
    const [kind, id] = String(q).split(/:(.*)/s);
    if (go.out) { again(); return; }
    ask = false;
    if (kind !== 'fresh') sure = false;
    if (kind === 'thing') {
      const r = press(room, go, id, { d, easy: !!options().easy });
      line = r.say || line; ask = r.ask; r.events.forEach(ear);
      if (go.out) line = `${room.ending.say} Press to play again.`;
    } else if (kind === 'item') { const r = hold(room, go, id); line = r.say; r.events.forEach(heard); }
    else if (kind === 'way') { const r = look(room, go, id); line = r.say || line; r.events.forEach(heard); }
    else if (kind === 'hint') { const r = hint(room, go); line = r.of ? `Hint ${r.level} of ${r.of}: ${r.say}` : r.say; heard('look'); }
    else if (kind === 'notes') { open = true; heard('look'); } else if (kind === 'close') { open = false; heard('look'); }
    else if (kind === 'fresh') { if (sure) { again(); return; } sure = true; }
    else return;
    refresh();
    if (song) perform(song);
    keep(go.out ? null : go);
  }
  /** Back: close the notebook, put down what is held, or step back. False when there is nothing to go back from. */
  function stepBack() {
    if (open) pressed('close'); else if (go.held) pressed(`item:${go.held}`); else if (room.views[go.view].back) pressed('way:back'); else return false;
    return true;
  }

  const sizes = win.ResizeObserver ? new win.ResizeObserver(() => { if (dead) return; settle(); drawNow(); lay(); }) : null;
  build(); refresh();
  sizes?.observe(stage);
  return {
    el: root, press: pressed, back: stepBack, again, bars, settle,
    line: () => line, over: () => go.out, game: () => go, plain: () => !scene, goal: () => goalNow(room, go)?.id || null,
    /** Every stop the ring goes to, and the one it starts on: the first thing in the picture. */
    first: () => (open ? book.querySelector('button') : spots.firstElementChild || tools.querySelector('button')),
    destroy() {
      dead = true; tune.forEach(clearTimeout);
      if (frame) win.cancelAnimationFrame(frame);
      clearTimeout(late); sizes?.disconnect(); scene?.destroy(); scene = null; mount.innerHTML = '';
    },
  };
}
