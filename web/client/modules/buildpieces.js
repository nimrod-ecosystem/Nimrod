// modules/buildpieces.js — BUILD FROM PIECES: A REAL THING TO BUILD, FROM SO MANY PIECES, THEN AS YOU LIKE (row 2.898, beta).
//
// Mike, 2026-12-29: "these are the pieces in the spice rack, and then you can have like one window where it's the spice rack and the other window
// where it's the brick builder"; "you only have X amount of pieces"; "after you've completed that level, you can get like free build on it, where
// you can have as many pieces as you want and whatever materials"; and that it could "teach you how to make this thing".
//
// CHECKED FIRST: Build it (modules/buildit.js) is the matching game, and Mike keeps it for one switch. This is the other game, on the same parts:
// ../brick_builder_view.js is the builder, ../orbit3d.js turns both windows, ../build_levels.js has the levels and what is worked out from them.
//
// SEVERAL LEVELS, from easy to hard, every one open from the start. FOR: nobody is kept from the thing they want to build by one they do not.
// AGAINST: less to look forward to. Free build of a model still opens when that model is built.
//
// NOTHING IS TIMED AND NOTHING IS SCORED. It is a thing to make, kept as it is made, so it opens where it was left.
//
// *** TWO SWITCHES, argued. *** The builder's light goes over every button, about 30 of them, and its cursor goes a cell a press. Here: next goes over
// the pieces left in the box and select takes one; then next goes over the places a piece of that shape goes in this model and select puts it down.
// Nothing says which place is right yet: a pocket put at the back before its risers sits too low. AGAINST: only places the model uses are offered, so
// it is easier than with a mouse. "Every button in turn" is a setting, and free build, which has no model to go by, always works that way.

import { registerModule } from '../module.js';
import { GRID, colourCss, matchBuilds, newBuild, newId, normalizeBuild, specOf } from '../brick_builder.js';
import { mountBuilderView } from '../brick_builder_view.js';
import { PART_GROUPS, drawPart } from '../brick_parts.js';
import { LOOK_TOPIC } from '../orbit3d.js';
import { mountModelWindow } from '../brick_model_window.js';
import { SHARED_KEY, BUILD_PREFIX, modelSvg } from '../brick_models.js';
import { LEVELS, FAR_KEY, levelById, nextLevel, farOf, farAt, farBuilt, builtIt, targetOf, kitOf, limitPieces, placesFor, lessonOf, progressWords, pieceKey } from '../build_levels.js';
import { esc } from '../quiz_flow.js';
import { newWords } from '../browser_translate.js';

export const TYPE = 'buildpieces';
export const TITLE = 'Build from pieces';
const SETTINGS = [
  { key: 'switches', label: 'With two switches', kind: 'choice', default: 'places', level: 'standard',
    options: [{ value: 'places', label: 'Pick a piece, then a place for it' }, { value: 'buttons', label: 'Every button in turn, a cell at a time' }],
    note: 'Free build always goes over every button.' },
];
const readConfig = (v) => ({ switches: v?.switches === 'buttons' ? 'buttons' : 'places' });
// In a level the box says what there is: no other parts, sizes or colors, and nothing that would make a piece that is not in it.
const NOT_IN_A_LEVEL = Object.freeze([...PART_GROUPS.map((g) => `shelf:${g.id}`), 'w-', 'w+', 'l-', 'l+', 'h-', 'h+', 'paint', 'colour', 'ownColour', 'road', 'space', 'floor+', 'floor-']);
const NOT_SELECTED = Object.freeze(['selCopy', 'selGroup', 'selMerge', 'selSplit']);

const STYLE_ID = 'buildpieces-style';
const CSS = `
.bp{height:100%;min-height:0;padding:.4rem;color:var(--text);font-family:var(--font);container-type:size}
.bp,.bp *{box-sizing:border-box}
.bp [hidden]{display:none !important}
.bp-in{height:100%;min-height:0;display:grid;gap:.4rem;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(0,1.7fr)}
@container (min-aspect-ratio: 5/4){ .bp-in{grid-template-columns:minmax(0,1fr) minmax(0,1.9fr);grid-template-rows:minmax(0,1fr)} }
.bp-model{min-height:0;display:flex;flex-direction:column;gap:.3rem;overflow:auto;border:2px solid var(--border, #8a8470);border-radius:12px;padding:.4rem;background:var(--surface)}
.bp-window{flex:1 1 12rem;min-height:9rem}
.bp-name{margin:0;font-weight:800;font-size:1.1rem;color:var(--text-strong, var(--text))}
.bp-words{margin:0;font-weight:600}
.bp-work{min-height:0;border:2px solid var(--border, #8a8470);border-radius:12px;background:var(--surface)}
.bp-work[data-mode="level"] :is([data-group="parts"],[data-group="colour"],[data-size]){display:none}
.bp-work[data-quiet="1"] [data-lit="1"]{outline:none;box-shadow:none}
.bp-kit{display:grid;grid-template-columns:repeat(auto-fill,minmax(6.6rem,1fr));gap:.35rem;flex-basis:100%}
.bp-kit [data-none]{opacity:.45}
.bp-show{flex:1 1 auto;display:flex;flex-direction:column;gap:.3rem}
.bp-levels{display:grid;grid-template-columns:repeat(auto-fill,minmax(7rem,1fr));gap:.35rem}
.bp-left{font-weight:800;font-size:1.05rem;color:var(--text-strong, var(--text))}
/* On a phone the pieces are one row to swipe, a picture and a count each, so the buttons that put one down are in sight under it. The names are still
   read aloud, and the one in the hand is written lower down. 34rem: wider than a phone held upright, narrower than a tablet. */
@container (max-width: 34rem) and (max-aspect-ratio: 5/4){
  .bp-work[data-mode="level"] :is([data-group="kit"],[data-group="move"])>.bb-lab{display:none}
  .bp-kit{display:flex;overflow-x:auto;padding:4px}
  .bp-kit .bb-pick{flex:0 0 4.2rem;padding:.2rem}
  .bp-kit .bb-pick svg{height:2.4rem}
  .bp-kit .bb-pick>span:last-child{display:none}
}
.bp .bb-btn[data-guide="1"]{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px;box-shadow:0 0 0 2px var(--surface)}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  const el = doc.createElement('style'); el.id = STYLE_ID; el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

registerModule(
  { type: TYPE, title: TITLE, core: 'new',
    description: 'Build a real thing from Nimrod bricks, such as a spice rack, with only the pieces it takes. The finished one is beside you, and both turn '
      + 'any way you like. When it is built, free build opens: every part, size, and color.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const doc = mount.ownerDocument || document;
    let level; let target; let kit; let lesson; let KEYS;     // which one it is, and what is worked out from it: setLevel
    let picking = false;                                     // the list of levels is on show, where the finished model was
    let counted = false;                                     // built since the floor was last empty: undo and redo do not count it again
    let cfg = readConfig(null);
    let dead = false; let mode = 'level';
    let model = null; let view = null; let box = null;       // the finished one, the builder, and what holds it to its pieces
    let match = null; let done = false; let step = -1;       // the lesson's step on show, or -1
    let guide = null;                                        // two switches: { stage: 'piece' | 'place', at }
    let outer = -1;                                          // every button in turn: the one lit on the model's side, or -1 for the builder's
    let last = 'work';                                       // the window last touched: what "turn it", said aloud, turns
    let shared = null;
    const offs = [];
    const $ = (q) => mount.querySelector(q);
    const row = () => { try { return state?.get?.() || {}; } catch { return {}; } };
    const save = (patch) => { try { state?.set?.(patch); } catch (err) { console.error('buildpieces: save', err); } };
    const kept = (key) => { const b = row()[key]; return b && typeof b === 'object' ? normalizeBuild(b) : null; };
    function setLevel(id) {
      level = levelById(id); target = targetOf(level); kit = kitOf(target.parts); lesson = lessonOf(target); step = -1;
      KEYS = { work: `work_${level.id}`, free: `free_${level.id}` };
      done = builtIt(farOf(row()), level.id);
    }
    const slim = (b) => ({ id: b.id, name: b.name, floor: b.floor, parts: b.parts });
    const btn = (attr, act, words, more = '') => `<button type="button" class="n-btn is-tool bb-btn${more}" ${attr}="${act}">${words}</button>`;

    // ---- the builder's side ----------------------------------------------------------------------------------------
    const kitHtml = () => `<div class="bb-row" data-group="kit"><p class="bb-lab">Your pieces</p><div class="bp-kit">${kit.map((k, i) => btn('data-act', `kit:${i}`,
      `${drawPart(specOf(k), colourCss(k.colour))}<span class="bp-left" data-left></span><span>${esc(k.title)}</span>`, ' bb-pick')).join('')}</div></div>`;
    function mountWork(build) {
      view?.destroy(); guide = null; outer = -1; box = null;
      const host = $('[data-work]'); host.dataset.mode = mode;
      const inLevel = mode === 'level';
      const { part, w, l, h, colour } = kit[0];
      view = mountBuilderView(host, {
        doc, build, sides: true, look: true, select: true, solid: () => 'Pieces are merged in the Brick builder. Keep this there first.',
        hand: inLevel ? { part, w, l, h, colour } : undefined, hide: inLevel ? NOT_IN_A_LEVEL : [],
        extraHtml: `${inLevel ? kitHtml() : ''}<div class="bb-row" data-group="again">${btn('data-act', 'startOver', inLevel ? 'Put every piece back' : 'Start from the finished model')}</div>`,
        onAct, onChange: changed,
        onPress() { last = 'work'; if (guide || outer >= 0) { guide = null; outer = -1; after(sync); } },
      });
      if (inLevel) {
        // The box first: it is what a person picks from, so it is what a light reaches first too.
        // Where it goes comes straight after, so a small screen shows both without scrolling.
        view.el.querySelector('[data-side]').prepend(view.el.querySelector('[data-group="kit"]'), view.el.querySelector('[data-group="move"]'));
        for (const a of NOT_SELECTED) { const el = view.el.querySelector(`[data-act="${a}"]`); if (el) el.hidden = true; }
        box = limitPieces(view.editor, kit, { onNone: () => after(() => view.tell('You have used every one of those. Pick another piece.')) });
        if (!box.leftInHand()) box.cycle(1);
      }
    }
    /** Once the builder has said its own words for this press. */
    function after(fn) { queueMicrotask(() => { if (!dead && view) fn(); }); }
    function onAct(act) {
      if (act.startsWith('kit:')) {
        const k = kit[Number(act.slice(4))]; if (!k) return false;
        if (!(box.left().get(k.key) > 0)) { view.tell('You have used every one of those. Pick another piece, or take one back.'); return false; }
        box.take(k); view.tell(`In your hand: ${k.title}.`); after(sync);
        return true;
      }
      if (act === 'startOver') {
        view.editor.setParts(mode === 'level' ? [] : target.parts);
        view.tell(mode === 'level' ? 'Every piece is back in the box. Undo takes them out again.' : 'The finished model again. Undo brings yours back.');
        return true;
      }
      return false;
    }
    function changed(b, what) {
      if (dead) return;
      save({ [mode === 'level' ? KEYS.work : KEYS.free]: slim(b) });
      if (mode === 'level') {
        // The last of a kind has gone in: the next kind is in the hand.
        if (what === 'put') after(() => { if (!guide && box && !box.leftInHand() && box.cycle(1)) view.tell(`That was the last of those. In your hand: ${specOf(view.editor.hand()).title}.`); });
        const was = match?.same; match = matchBuilds(target.parts, b.parts);
        const again = what === 'undo' || what === 'redo';      // the same building, gone back over
        if (!b.parts.length && !again) counted = false;
        if (match.same && !counted && !again) { counted = true; done = true; save({ [FAR_KEY]: farBuilt(farOf(row()), level.id) }); }
        if (match.same && !was) after(() => view.tell(`You built it! ${level.name}.`));
      }
      after(sync);
    }

    // ---- the model's side ------------------------------------------------------------------------------------------
    function press(act) {
      if (dead) return false;
      if (act.startsWith('go:')) { goTo(act.slice(3)); save({ [FAR_KEY]: farAt(farOf(row()), level.id) }); view.tell(`${level.name}. ${level.what.about}`); return true; }
      switch (act) {
        case 'free': case 'level': open(act); return true;
        case 'keep': keep(); return true;
        case 'levels': picking = !picking; sync(); if (!picking) model.render(); return true;
        case 'nextLevel': { const n = nextLevel(level.id); return n ? press(`go:${n.id}`) : false; }
        case 'steps': step = step < 0 ? 0 : -1; showStep(); return true;
        case 'stepPrev': case 'stepNext': step = Math.max(0, Math.min(lesson.length - 1, step + (act === 'stepNext' ? 1 : -1))); showStep(); return true;
        default: return false;
      }
    }
    function showStep() {
      const s = lesson[step];
      model.show(s ? { had: new Set(lesson.slice(0, step).flatMap((q) => q.ids)), now: new Set(s.ids) } : null);
      sync();
    }
    /** Another level, or the first one, opened as it was left. */
    function goTo(id) {
      setLevel(id); picking = false;
      try { model?.destroy(); } catch { /* gone */ }
      $('[data-name]').textContent = level.name; $('[data-show]').hidden = false;
      model = mountModelWindow($('[data-window]'), { build: target, doc, label: `${level.name}, finished: ${target.parts.length} pieces`, onPress: () => { last = 'model'; } });
      open('level');
    }
    /** The list: a picture, the name, how many pieces, and whether it has been built. */
    function drawLevels() {
      const far = farOf(row()); const el = $('[data-levels]'); const now = JSON.stringify(far.done);
      if (el.dataset.for === now) return;
      el.innerHTML = LEVELS.map((l) => { const t = targetOf(l); const words = `${t.parts.length} pieces${builtIt(far, l.id) ? ', built' : ''}`;
        return btn('data-bp-act', `go:${l.id}`, `${modelSvg(t, { sockets: false })}<span class="bp-left">${esc(l.name)}</span><span>${words}</span>`, ' bb-pick'); }).join('');
      for (const s of el.querySelectorAll('svg')) s.setAttribute('aria-hidden', 'true');      // the button's words say it
      el.dataset.for = now;
    }
    /** The level, or free build. Each is kept as it was left. */
    function open(next) {
      if (next === 'free' && !done) return;
      mode = next; match = null;
      if (mode === 'level') {
        mountWork(kept(KEYS.work) || { ...newBuild({ name: level.name }), floor: target.floor });
        match = matchBuilds(target.parts, view.editor.get().parts); counted = match.same;
      } else {
        mountWork(kept(KEYS.free) || { ...target, id: newId(), name: `My ${level.name.toLowerCase()}` });
        view.tell('Free build: every part, size, and color.');
      }
      sync();
    }
    /** Among the person's own models (brick_models.js), where the Brick builder opens it. */
    function keep() {
      const b = view.editor.get();
      if (!b.parts.length) { view.tell('There is nothing here to keep yet.'); return; }
      try { if (!shared && typeof ctx.makeState === 'function') shared = ctx.makeState(SHARED_KEY); } catch { shared = null; }
      if (!shared) { view.tell('It could not be kept here.'); return; }
      const id = newId();
      Promise.resolve(shared.load?.()).catch(() => { /* offline: what is set is sent later */ }).then(() => {
        if (dead) return;
        shared.set({ [`${BUILD_PREFIX}${id}`]: normalizeBuild({ ...b, id, updated: typeof ctx.now === 'function' ? ctx.now() : Date.now() }) });
        view.tell('Kept. It is with your models in the Brick builder.');
      }).catch((err) => { console.error('buildpieces: keep', err); if (!dead) view.tell('It could not be kept.'); });
    }

    // ---- what the page says ----------------------------------------------------------------------------------------
    const sideActs = () => [...mount.querySelectorAll('[data-bp-act]')].filter((el) => !el.closest('[hidden]') && !el.disabled);
    const put = (q, text) => { const el = $(q); if (newWords(el, text)) el.textContent = text; };
    const show = (act, on, off = false) => { const el = $(`[data-bp-act="${act}"]`); el.hidden = !on; el.disabled = off; };
    function sync() {
      if (dead || !view) return;
      if (picking) drawLevels();
      $('[data-show]').hidden = picking; $('[data-levels]').hidden = !picking;
      put('[data-bp-act="levels"]', picking ? 'Go on with this one' : 'Pick what to build'); $('[data-bp-act="levels"]').setAttribute('aria-expanded', String(picking));
      for (const el of mount.querySelectorAll('[data-bp-act^="go:"]')) el.setAttribute('aria-pressed', String(el.dataset.bpAct === `go:${level.id}`));
      const after1 = nextLevel(level.id); show('nextLevel', mode === 'level' && !!match?.same && !!after1); if (after1) put('[data-bp-act="nextLevel"]', `Next: ${after1.name}`);
      show('steps', true); show('stepPrev', step >= 0, step <= 0); show('stepNext', step >= 0, step >= lesson.length - 1);
      show('free', done && mode === 'level'); show('level', mode === 'free'); show('keep', mode === 'free' || !!match?.same);
      put('[data-bp-act="steps"]', step < 0 ? 'Show me the steps' : 'Show the whole model');
      put('[data-lesson]', lesson[step]?.words || ''); $('[data-lesson]').hidden = step < 0;
      put('[data-progress]', mode === 'free' ? 'Free build. Make it your own.' : match.same ? `You built it! All ${target.parts.length} pieces are where they go.`
        : view.editor.get().parts.length ? progressWords(match) : `${target.parts.length} pieces to put together. ${level.what.about}`);
      const lit = outer >= 0 ? sideActs()[outer]?.dataset.bpAct : guide?.stage === 'piece' ? ring()[guide.at]?.act : null;
      for (const el of mount.querySelectorAll('[data-bp-act]')) el.dataset.guide = el.dataset.bpAct === lit ? '1' : '0';
      $('[data-work]').dataset.quiet = outer >= 0 ? '1' : '0';
      const undo = view.el.querySelector('[data-act="undo"]'); if (undo) undo.dataset.guide = lit === 'undo' ? '1' : '0';
      if (!box) return;
      const left = box.left(); const mine = pieceKey(view.editor.hand()); const at = guide?.stage === 'piece' ? ring()[guide.at]?.kit : null;
      kit.forEach((k, i) => {
        const el = view.el.querySelector(`[data-act="kit:${i}"]`); const n = left.get(k.key);
        el.querySelector('[data-left]').textContent = `${n} left`; el.toggleAttribute('data-none', n < 1);
        el.setAttribute('aria-pressed', String(k.key === mine)); el.setAttribute('aria-label', `${k.title}, ${n} left`);
        el.dataset.guide = i === at ? '1' : '0';
      });
    }

    // ---- two switches ---------------------------------------------------------------------------------------------
    const guided = () => mode === 'level' && cfg.switches === 'places';
    /** Picking: the pieces left, then what else there is to press. */
    function ring() {
      const left = box.left();
      return [...kit.map((k, i) => ({ kit: i, words: `${k.title}, ${left.get(k.key)} left` })).filter((r) => left.get(kit[r.kit].key) > 0),
        ...(view.editor.canUndo() ? [{ act: 'undo', words: 'Undo' }] : []),
        ...sideActs().map((el) => ({ act: el.dataset.bpAct, words: [...el.querySelectorAll('span')].map((s) => s.textContent).join(', ') || el.textContent }))];
    }
    const places = () => { const b = view.editor.get(); return placesFor(target.parts, b.parts, view.editor.hand(), b.floor); };
    /** The light on number `at`: a piece or a button; or a place, with the piece shown there. After the places comes "another piece". */
    function light(stage, at) {
      if (stage === 'place') view.press('modePlace');
      const list = stage === 'piece' ? ring() : [...places(), null];
      const i = ((at % list.length) + list.length) % list.length;
      if (stage === 'piece') view.tell(`${list[i].words}. Press to choose it.`);
      else if (list[i]) {
        const { x, z, rot, tip } = list[i];
        view.editor.setHand({ rot, tip }); view.editor.setCursor(x / GRID, z / GRID);
        view.tell(`Place ${i + 1} of ${list.length - 1}. Press to put it here.`);
      } else view.tell('Press to pick another piece.');
      guide = { stage, at: i };
      sync();
    }
    /** Every button in turn: the builder's, then the ones on the model's side, and round again. */
    function scan(dir) {
      const n = sideActs().length;
      if (outer >= 0) {
        outer += dir;
        if (outer < 0 || outer >= n) { outer = -1; view.scan(dir); }
        sync(); return;
      }
      const lit = () => view.el.querySelector('[data-lit="1"]');
      const was = lit(); view.scan(dir); const now = lit();
      if (!was || !now || was === now) return;
      const before = !!(was.compareDocumentPosition(now) & 2);       // 2: DOCUMENT_POSITION_PRECEDING
      if (before === dir > 0) { view.scan(-dir); outer = dir > 0 ? 0 : n - 1; sync(); }      // it went round: the other side's turn first
    }
    function next(dir) {
      if (dead || !view) return;
      if (!guided()) scan(dir); else if (!guide) light('piece', dir > 0 ? 0 : -1); else light(guide.stage, guide.at + dir);
    }
    function select() {
      if (dead || !view) return;
      if (outer >= 0) { const act = sideActs()[outer]?.dataset.bpAct; press(act); sync(); return; }
      if (!guided()) { view.select(); return; }
      if (!guide) { light('piece', 0); return; }
      const { stage, at } = guide;
      if (stage === 'place') {
        const spot = places()[at];
        if (!spot) { light('piece', 0); return; }
        view.editor.setCursor(spot.x / GRID, spot.z / GRID);       // a mouse may have moved it since
        view.press('put');
        if (match.same) return;
        if (box.leftInHand() && places().length) light('place', at); else light('piece', 0);
        return;
      }
      const it = ring()[at];
      if (it?.kit != null) { box.take(kit[it.kit]); light('place', 0); return; }
      if (it?.act === 'undo') view.press('undo'); else if (it) press(it.act);
      // The list has just opened: on to its first one.
      const on = it?.act === 'levels' && picking ? `go:${LEVELS[0].id}` : it?.act;
      if (guided()) light('piece', Math.max(0, ring().findIndex((r) => r.act && r.act === on)));
    }

    const onClick = (e) => { const b = e.target.closest?.('[data-bp-act]'); if (b) { guide = null; outer = -1; press(b.dataset.bpAct); sync(); } };
    const side = (act, words) => btn('data-bp-act', act, words);
    return {
      init() {
        ensureStyle(doc);
        mount.innerHTML = `<div class="bp"><div class="bp-in"><section class="bp-model" aria-label="The finished model"><p class="bp-name" data-name></p>`
          + `<div class="bb-row">${side('levels', 'Pick what to build')}</div><div class="bp-levels" data-levels hidden></div>`
          + '<div class="bp-show" data-show><div class="bp-window" data-window></div><p class="bp-words" data-lesson hidden></p>'
          + `<div class="bb-row">${side('steps', 'Show me the steps')}${side('stepPrev', '◀ Step')}${side('stepNext', 'Step ▶')}</div></div>`
          + '<p class="bp-words" data-progress role="status" aria-live="polite"></p>'
          + `<div class="bb-row">${side('nextLevel', 'Next')}${side('free', 'Free build: all the pieces you like')}${side('level', 'Back to the level')}${side('keep', 'Keep it in the Brick builder')}</div></section>`
          + '<div class="bp-work" data-work></div></div></div>';
        cfg = readConfig(row());
        goTo(farOf(row()).at);
        mount.addEventListener('click', onClick);
        const sub = (t, fn) => { try { const off = bus?.subscribe?.(t, fn); if (typeof off === 'function') offs.push(off); } catch { /* no bus */ } };
        sub(`${TYPE}/next`, () => next(1));
        sub(`${TYPE}/prev`, () => next(-1));
        sub(`${TYPE}/select`, () => select());
        for (const way of ['left', 'right', 'up', 'down']) sub(`${TYPE}/${way}`, () => view?.press(way));
        sub(LOOK_TOPIC, (p) => { if (mount.getClientRects().length) (last === 'model' ? model : view)?.press(`look:${p?.way}`); });
        try {
          const off = state?.subscribe?.((s) => {
            if (dead || !s || !view) return;
            const was = cfg.switches; cfg = readConfig(s);
            if (was !== cfg.switches) { guide = null; outer = -1; }
            if (builtIt(farOf(s), level.id)) done = true;
            // What was kept has only now arrived, and nothing has been put down here: it opens where it was left.
            const fresh = mode === 'level' && !view.editor.get().parts.length && !view.editor.canUndo();
            if (fresh && farOf(s).at !== level.id) goTo(farOf(s).at); else if (fresh && s[KEYS.work]?.parts?.length) open('level'); else after(sync);
          });
          if (typeof off === 'function') offs.push(off);
        } catch { /* no live settings */ }
      },
      onResize() { model?.render(); view?.render(); },
      onHide() { try { state?.flush?.(); } catch { /* fine */ } },
      destroy() {
        dead = true;
        for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
        mount.removeEventListener('click', onClick);
        try { view?.destroy(); } catch { /* gone */ } view = null;
        try { model?.destroy(); } catch { /* gone */ } model = null;
        try { shared?.destroy?.(); } catch { /* gone */ } shared = null;
        mount.innerHTML = '';
      },
      __probe: () => ({ level: level.id, picking, mode, done, step, outer, guide: guide && { ...guide }, match, left: box && [...box.left().values()], cfg: { ...cfg }, places: box ? places().length : 0 }),
      __view: () => view, __model: () => model, __target: () => target,
    };
  },
);
