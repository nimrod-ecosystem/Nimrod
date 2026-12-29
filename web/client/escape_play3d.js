// escape_play3d.js — PLAYS A FULL 3D ROOM: the picture, the places to press, what you carry, the notebook (row 2.786).
//
// escape_quest.js holds the rules, scene3d.js draws, a pack in rooms3d/ is one room: { room, size, scene, pose, paints,
// lights }. modules/escape_room.js is the panel around this: Start, pausing, the moving ring, resting, sounds, settings.
//
//   * EVERYTHING THAT CAN BE PRESSED IS A REAL BUTTON laid over its place in the picture, with a name. So a mouse, a finger, a
//     keyboard, a screen reader and one switch all press the same thing, and the site's one walk (control_walk.js) reaches it.
//   * THE PICTURE FILLS THE PANEL, and what you carry and the buttons lie over it (Mike, 2026-12-25). Looking around is look_around3d.js.
//   * A PERSON CAN SEE WHAT CAN BE USED: a small dot on each thing, and a thing to take has its name showing. Nobody has to hunt.
//   * A TUNE (`play` in a rule) is asked of the pack: pack.play(go, name) -> [{ at, hz?, ms?, type?, set? }], `at` in ms from its start, `set`
//     the parts that move with that note. It is heard and seen together, and the next press ends it: nobody has to wait for one.
//   * A SMALL THING IN FRONT OF A LARGE ONE STAYS IN FRONT, whatever is pointed at. The pointed one used to come to the front: crossing
//     the open box on the way to the candle put the box over the candle, and it could not be taken (Mike, 2026-12-28).
//   * WORDS STAND ON THE PICTURE WITH NO BOX ROUND THEM (Mike, 2026-12-28), light with a dark edge, so they read over anything. `boxed`
//     puts the box back. What the picture shows is not also told: see ⟦...⟧ in escape_quest.js. `words` tells it anyway.
//   * NO 3D ON THIS SCREEN (an old browser, or the computer took it away): the same buttons, as a plain list of names. Each clue
//     is also in words in the notebook, so the room can still be finished.
import { createLook3d, GLIDE_MS } from './look_around3d.js';
import { esc } from './quiz_flow.js';
import { startQuest, resumeQuest, thingsHere, waysHere, inWords, press, hold, look, hint, notesOf, goalNow } from './escape_quest.js';

const SPOT_MIN = 48;               // a finger's width: a small thing far away can still be hit

const STYLE_ID = 'escape-play3d-style';
const CSS = `
.ep{text-shadow:none;position:relative;width:100%;height:100%;min-height:0;overflow:hidden}
.ep-stage{position:absolute;inset:0;overflow:hidden;isolation:isolate;background:var(--surface-alt,var(--surface,Canvas))}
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
.ep-spot:hover,.ep-spot:focus-visible,.ep-spot.is-scan{border-color:var(--accent)}
.ep-spot:hover > span,.ep-spot:focus-visible > span,.ep-spot.is-scan > span,.ep[data-names="always"] .ep-spot > span{opacity:1}
.ep-spot:focus-visible{outline:3px solid var(--focus,currentColor);outline-offset:2px}
.er[data-on="1"] .ep button.is-scan{outline:4px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:2px;box-shadow:0 0 0 2px var(--surface,Canvas)}
.ep[data-gliding="1"] .ep-spots{visibility:hidden}
.ep-tools,.ep-bag{display:flex;flex-wrap:wrap;gap:.4rem;justify-content:center;align-items:center}
.ep-foot{position:absolute;left:0;right:0;bottom:0;z-index:4;display:grid;gap:.35rem;justify-items:center;padding:.5rem;pointer-events:none}
.ep[data-carried="1"] .ep-foot{padding-bottom:calc(var(--game-bar-room,0px) + .4rem)}
.ep[data-carried="1"] .ep-book{padding-bottom:calc(var(--game-bar-room,0px) + 1rem)}
.ep-foot button{pointer-events:auto}
.ep-foot .ep-bag:empty,.ep[data-carried="1"] .ep-tools{display:none}
.ep-bag > i{padding:.2em .7em;border-radius:999px;background:var(--surface,Canvas)}
.ep-spot::after{content:"";position:absolute;left:50%;top:50%;width:14px;height:14px;translate:-50% -50%;border-radius:50%;background:var(--surface,Canvas);border:3px solid var(--accent);opacity:.85;pointer-events:none}
.ep-spot[data-take="1"]{border-color:var(--accent)}
.ep-spot[data-take="1"] > span{opacity:1}
.ep[data-names="always"] .ep-spot::after,.ep[data-names="hidden"] .ep-spot::after,.ep[data-plain="1"] .ep-spot::after,.ep-spot[data-take="1"]::after,.ep-spot:hover::after,.ep-spot.is-scan::after{display:none}
.ep[data-names="hidden"] .ep-spot[data-take="1"]:not(:hover):not(:focus-visible):not(.is-scan){border-color:transparent}
.ep[data-names="hidden"] .ep-spot[data-take="1"]:not(:hover):not(:focus-visible):not(.is-scan) > span{opacity:0}
.ep-bag > button[aria-pressed="true"]{border-color:var(--accent);background:var(--accent-soft,var(--surface-alt,var(--surface)));text-shadow:none;font-weight:800}
.ep[data-ask="1"] .ep-bag > button{border-color:var(--accent)}
.ep-bag > i{font-style:normal;font-size:clamp(13px,1.8vmin,19px);color:var(--text-soft,currentColor)}
.ep-foot .n-btn{min-width:48px;padding:.2em .8em;font-size:clamp(14px,2.1vmin,22px)}
.ep-book{position:absolute;inset:0;z-index:950;overflow:auto;padding:1rem;background:var(--surface,Canvas);color:var(--text)}
.ep-book h3{margin:.2em 0;font-size:clamp(18px,3vmin,30px)}
.ep-book dl{margin:.6em 0;display:grid;gap:.7em;font-size:clamp(15px,2.3vmin,24px);line-height:1.35}
.ep-book dt{font-weight:700}.ep-book [data-used="1"]{opacity:.7}.ep-book dd{margin:0}
.ep-book > div{display:flex;flex-wrap:wrap;gap:.5rem}
.ep[data-plain="1"]{display:grid;grid-template-rows:minmax(0,1fr) auto}.ep[data-plain="1"] .ep-foot,.ep[data-plain="1"] .ep-stage{position:relative}
.ep[data-plain="1"] .ep-stage{overflow:auto;padding:2.8rem .6rem .6rem}
.ep[data-plain="1"] .ep-spots{display:flex;flex-wrap:wrap;gap:.5rem;justify-content:center}
.ep[data-plain="1"] .ep-spot{position:static;min-height:48px;padding:.4em .9em;border-color:var(--border);background:var(--surface,Canvas)}
.ep[data-plain="1"] .ep-spot > span{position:static;translate:none;opacity:1;padding:0}
.ep:not([data-plain="1"]):not([data-boxed="1"]) :is(.ep-where,.ep-spot > span,.ep-foot .ep-bag > i,.ep-foot > .er-bar){background:none;color:#fff;font-weight:700;
  text-shadow:1px 0 0 #000,-1px 0 0 #000,0 1px 0 #000,0 -1px 0 #000,0 0 3px #000,0 0 5px #000,0 1px 8px #000,0 0 14px #000}
.ep:not([data-plain="1"]):not([data-boxed="1"]) .ep-foot > .er-bar{opacity:1;pointer-events:none}
.ep:not([data-plain="1"]):not([data-boxed="1"]) .ep-foot > .er-bar .er-say{color:inherit;font-weight:inherit}
/* the open notebook is a page and not the room: the words over it are the page's own color, with no edge (they were white on white) */
.ep[data-book="1"]:not([data-plain="1"]):not([data-boxed="1"]) :is(.ep-foot .ep-bag > i,.ep-foot > .er-bar){color:var(--text);text-shadow:none}
.ep-heard{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.ep[data-end="1"] .ep-bag,.ep[data-end="1"] .ep-tools,.ep[data-end="1"] .ep-spots{visibility:hidden}
`;

/**
 * mount      an empty element to live in
 * pack       the room
 * saved      a game kept from before, or null
 * options    () => ({ easy, names, still, boxed, words })   read when needed, so a changed setting counts at once
 * keep(go)   called when there is something new to remember (null: the game is over)
 * heard(ev)  called with what happened, for a sound
 * tone(hz, ms, type)  one note of a tune, when sounds are on
 * settled()  the buttons are where they belong now
 */
export function createPlay3d({ mount, pack, saved = null, options = () => ({}), keep = () => {}, heard = () => {}, tone = () => {}, settled = () => {}, rand = Math.random,
  now = () => performance.now(), makeScene } = {}) {
  const doc = mount.ownerDocument, win = doc.defaultView, { room } = pack;
  if (!doc.getElementById(STYLE_ID)) doc.head.append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS }));
  mount.innerHTML = '<div class="ep"><div class="ep-stage"><canvas aria-hidden="true"></canvas><p class="ep-where"></p><div class="ep-spots"></div><div class="ep-book" hidden></div></div>'
    + '<div class="ep-foot"><div class="ep-bag" role="group" aria-label="What you carry"></div><div class="ep-tools"></div></div></div>';
  const root = mount.firstElementChild, [stage, where, spots, book, bag, tools] = ['stage', 'where', 'spots', 'book', 'bag', 'tools'].map((k) => root.querySelector(`.ep-${k}`));
  let go = resumeQuest(room, saved), line = '', open = false, sure = false, dead = false, carried = false, news = 0;
  const back = !!go && go.presses > 0;
  if (!go) go = startQuest(room, rand);
  line = back ? 'Welcome back. The room is just as you left it.' : room.story;
  let ask = false, tune = [], words = '';
  const told = new Set();                                // the notes whose picture was asked for in words

  const eye = createLook3d({ stage, views: room.views, still: () => !!options().still, now, makeScene, onLay: () => lay(), onState(q) {
    if (dead) return;
    for (const [k, v] of Object.entries(q)) root.dataset[k] = v ? '1' : '0';
  } });
  const asItIs = () => ({ view: go.view, pose: pack.pose(go), paints: pack.paints?.(go) || {}, light: pack.lights(go) });
  const build = () => eye.build({ root: pack.scene(go), room: pack.size, ...asItIs() });
  const show = () => eye.show(asItIs()), settle = () => eye.settle();

  // ---- the buttons -------------------------------------------------------------------------------------------------------------
  function lay() {
    if (dead) return;
    const here = thingsHere(room, go), W = stage.clientWidth, H = stage.clientHeight, scene = eye.on(), old = new Map([...spots.children].map((b) => [b.dataset.q, b]));
    const list = here.map((t) => ({ t, r: scene ? eye.rectOf(t.box || t.node || t.id) : { x: 0, y: 0, w: 1, h: 1, far: 0 } })).filter((q) => q.r);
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
      b.dataset.take = !t.same && t.taps.some((r) => r.give && !r.with) ? '1' : '0';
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
    if (scene && options().names !== 'hidden') spread(options().names === 'always');
    settled();
  }
  /** Names that are shown all the time: one that would cover the one before it goes a row up, or down when it stands below. */
  function spread(all) {
    const done = [];
    for (const b of spots.children) {
      const s = b.firstChild;
      s.style.marginBottom = s.style.marginTop = '';
      if (!all && b.dataset.take !== '1') continue;          // only a thing to take shows its name then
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
  /** Told in words at once: with no picture to look at, or when that is chosen. */
  const inFull = () => !eye.on() || !!options().words;
  const same = (el, html) => { if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } };
  const btn = (q, label, more = '') => `<button type="button" class="n-btn is-game" data-q="${q}"${more}>${esc(label)}</button>`;
  const notebook = () => `Notebook${news ? ` (${news} new)` : go.notes.length ? ` (${go.notes.length})` : ''}`;
  function bars() {
    const o = options();
    root.dataset.names = o.names || 'pointed'; root.dataset.ask = ask ? '1' : '0'; root.dataset.boxed = o.boxed ? '1' : '0'; root.dataset.end = go.out ? '1' : '0';
    where.textContent = room.views[go.view].label;
    same(bag, go.items.length ? `<i>You carry:</i>${go.items.map((i) => btn(`item:${i}`, room.items[i].label, ` aria-pressed="${go.held === i}"`)).join('')}` : '');
    const ways = { left: '◀ Look left', right: 'Look right ▶', back: '◀ Step back' };
    same(tools, waysHere(room, go).filter((w) => w.way !== 'right').map((w) => btn(`way:${w.way}`, ways[w.way], ` title="${esc(w.label)}"`)).join('')
      + btn('notes', notebook()) + btn('hint', 'Hint')
      + waysHere(room, go).filter((w) => w.way === 'right').map((w) => btn(`way:${w.way}`, ways[w.way], ` title="${esc(w.label)}"`)).join(''));
    book.hidden = !open; root.dataset.book = open ? '1' : '0';
    for (const el of [spots, bag, tools]) el.inert = open;
    if (open) {
      const n = notesOf(room, go);
      same(book, `<h3>What you have noticed</h3>${n.length ? `<dl>${n.map((x) => `<div data-used="${x.used ? 1 : 0}"><dt>${esc(x.title)}${x.used ? ' ✓ Used' : ''}</dt><dd>${esc(inFull() || told.has(x.id) ? x.all : x.text)}${x.words && !inFull() && !told.has(x.id) ? `<span class="ep-heard"> ${esc(x.words)}</span> ${btn(`tell:${x.id}`, 'Tell me in words', ` aria-label="Tell me in words: ${esc(x.title)}"`)}` : ''}</dd></div>`).join('')}</dl>` : '<p>Nothing yet. A clue you find is written here by itself, and checked off once you have used it.</p>'}`
        + `<div>${btn('close', 'Close the notebook')}${btn('fresh', sure ? 'Yes, start this room again' : 'Start this room again')}</div>`);
    }
  }
  function refresh() { bars(); show(); }

  // ---- a tune, heard and seen --------------------------------------------------------------------------------------------------------
  function hush() {
    if (!tune.length) return;
    tune.forEach(clearTimeout); tune = [];
    eye.put(pack.pose(go)); eye.draw();
  }
  function perform(name) {
    const steps = pack.play?.(go, name) || [];
    if (!steps.length) return;
    const wait = options().still ? 0 : GLIDE_MS;           // the eye may still be on its way there
    tune = steps.map((s) => setTimeout(() => {
      if (dead) return;
      settle();
      if (s.hz) tone(s.hz, s.ms || 400, s.type || 'sine');
      if (s.set) { eye.put({ ...pack.pose(go), ...s.set }); eye.draw(); }
    }, wait + s.at));
    tune.push(setTimeout(hush, wait + Math.max(...steps.map((s) => s.at + (s.ms || 400)))));
  }

  // ---- a press --------------------------------------------------------------------------------------------------------------------
  function again() { words = ''; told.clear(); go = startQuest(room, rand); line = room.story; open = sure = ask = false; news = 0; build(); refresh(); keep(go); }
  function pressed(q, d = 1) {
    if (dead || !q) return;
    hush(); settle();
    let song = '';
    const ear = (e) => { if (e.startsWith('play:')) song ||= e.slice(5); else heard(e); };
    const [kind, id] = String(q).split(/:(.*)/s);
    if (go.out) { again(); return; }
    ask = false; words = '';
    if (kind !== 'fresh') sure = false;
    if (kind === 'thing') {
      const r = press(room, go, id, { d, easy: !!options().easy });
      line = (inFull() && r.all) || r.say || line; words = inFull() ? '' : r.words || ''; ask = r.ask; r.events.forEach(ear);
      if (r.events.includes('note')) { news += 1; line += ' It is in your notebook.'; }
      if (go.out) line = `${room.ending.say} Press to play again.`;
    } else if (kind === 'item') { const r = hold(room, go, id); line = r.say; r.events.forEach(heard); }
    else if (kind === 'way') { const r = look(room, go, id); line = r.say || line; r.events.forEach(heard); }
    else if (kind === 'hint') { const r = hint(room, go); line = r.of ? `Hint ${r.level} of ${r.of}: ${r.say}` : r.say; heard('look'); }
    else if (kind === 'notes') { open = true; news = 0; heard('look'); } else if (kind === 'close') { open = false; heard('look'); }
    else if (kind === 'tell') { told.add(id); heard('look'); }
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

  /** The buttons for the bar at the bottom of the screen: [{ key, label }]. The same presses as the ones drawn here. */
  function buttons() {
    if (go.out) return [{ key: 'again', label: 'Play again' }];
    if (open) return [{ key: 'close', label: 'Close the notebook' }];
    const ways = waysHere(room, go).map((w) => ({ key: `way:${w.way}`, label: { left: '◀ Look left', right: 'Look right ▶', back: '◀ Step back' }[w.way], way: w.way }));
    return [...ways.filter((w) => w.way !== 'right'), { key: 'notes', label: notebook() }, { key: 'hint', label: 'Hint' }, ...ways.filter((w) => w.way === 'right')].map(({ key, label }) => ({ key, label }));
  }
  build(); refresh();
  return {
    el: root, foot: root.querySelector('.ep-foot'), press: pressed, back: stepBack, again, bars, settle, buttons,
    /** The bar at the bottom of the screen shows the buttons now, so they are not drawn here too. */
    carry(on) { carried = !!on; root.dataset.carried = carried ? '1' : '0'; },
    /** Where a node is in the picture, as in look_around3d.js. For a test that something is not covered. */
    rectOf: (q) => eye.rectOf(q),
    /** `words`: what the picture shows, for a screen reader only. */
    /** What is carried: [{ id, label, what, held }]. `what` is what holding it says, without what only the picture shows. */
    carrying: () => (go.out ? [] : go.items.map((id) => ({ id, label: room.items[id].label, what: inWords(room, go, room.items[id].say || '').replace(/⟦.*?⟧/g, '').trim(), held: go.held === id }))),
    line: () => line, words: () => words, over: () => go.out, game: () => go, plain: () => !eye.on(), goal: () => goalNow(room, go)?.id || null,
    /** Every stop the ring goes to, and the one it starts on: the first thing in the picture. */
    first: () => (open ? book.querySelector('button') : spots.firstElementChild || tools.querySelector('button')),
    destroy() {
      dead = true; tune.forEach(clearTimeout);
      eye.destroy(); mount.innerHTML = '';
    },
  };
}
