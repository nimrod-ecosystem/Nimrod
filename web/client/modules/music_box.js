// modules/music_box.js — THE PEG MUSIC BOX: OLD TUNES ON A DRUM, OR YOUR OWN PEGS (round two of the jam, 2026-12-25).
//
// The drums, the pegs and the tunes are `../music_box.js`. This is the picture of one, turning, and four buttons.
//
//   * IT PLAYS WHEN ASKED, and it runs down by itself after `windMs`, a little slower at the end, as a spring does. So it can be
//     left on at bedtime, and nobody has to be there to stop it.
//   * ADD A NOTE is one press, any time: it puts a peg at the comb as the drum goes round, on a note that follows the last one.
//     My drums have only notes that sound well together, so there is no wrong one, and nothing to be on time for.
//   * TOUCH THE DRUM to put a peg in one place, or take it out. Take them out has a Put back, instead of an "are you sure?".
//   * ONE SWITCH: next and select walk the four buttons (control_walk.js, the walk every page-module shares). A switch bound to
//     "launch" adds a note straight away.
//   * REDUCED MOTION: the drum moves on one row at a time instead of gliding.
//   * IN A ROOM (room_things.js) it goes on playing when it is put back, and the room's picture says it is. Nothing is drawn then.
//   * A DRUM HANDED IN (`ctx.given`, music_box.js givenDrum, plus `onPegs({ pegs, steps })`): for a puzzle or a game that mounts
//     this. That drum is the only one, every peg in it can be moved, nothing is saved, and `onPegs` hears of each change with
//     the pegs as they are now. One switch can do it all: turn it on by one note, and change the note at the comb.
//   * It is a picture in the theme's own colors, the pegs in its brick colors. Every word is outside it.
// PEGS PUT IN BEFORE THE SAVED ONES HAVE ARRIVED are kept together with them, and nothing is saved until they have (kept_stats.js
// tells that story for games' numbers).

import { registerModule } from '../module.js';
import { createMarkedButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';   // its buttons on the bar while it is picked
import { followPanelSpeaker } from '../speakers.js';
import { createGameTones } from '../game_tones.js';
import { createPlayWatch, ensureStartStyle } from '../game_start.js';
import { createGameLoop, gameClock, reducedMotionOf } from '../game_kit.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { ensureBrickFaceStyle } from '../brick_face.js';
import {
  TEETH, DRUMS, MINE, MY_STEPS, hzOf, isMine, drumAfter, drumOf, cleanPegs, bothPegs, hasPeg, togglePeg, setNote, nextTooth,
  springSpeed, stepOf, passed, nearestStep, GIVEN, givenDrum, givenWith, nextNote,
} from '../music_box.js';

import { MUSIC_BOXES } from '../jam_objects.js';

export const TYPE = 'music_box';
export const TITLE = 'Peg Music Box';
// The same line is in actions.js MODULE_VERBS.
export const VERBS = Object.freeze({
  select: `${TYPE}/select`, next: `${TYPE}/next`, prev: `${TYPE}/prev`,
  launch: `${TYPE}/peg`, down: `${TYPE}/peg`, pause: `${TYPE}/stop`, play: `${TYPE}/play`,
});
export const VOICE = Object.freeze({ play: 'play', stop: 'pause', note: 'launch' });
export const DEFAULTS = Object.freeze({ drum: DRUMS[0].id, windMs: 180000, speed: 1, mySteps: 16, volume: 0.5, box: 'auto', [PANEL_BUTTONS_FIELD.key]: PANEL_BUTTONS_FIELD.default });
// The piece of a room it is in -> its box (room_parts.js), so what opens is made of what was pressed.
const BOX_OF = { musicBox: 'chest', musicBoxTin: 'tin', musicBoxHouse: 'house' };
/** The color of the wood round the drum, or '' for the theme's. PURE. */
export const woodFor = (box, part = '') => MUSIC_BOXES[box === 'auto' ? BOX_OF[part] : box]?.wood || '';

export const SETTINGS = [
  { key: 'drum', label: 'Which drum is in it', kind: 'choice', default: DEFAULTS.drum, level: 'essential',
    options: DRUMS.map((d) => ({ value: d.id, label: d.name })) },
  { key: 'windMs', label: 'It runs down after', kind: 'choice', default: DEFAULTS.windMs, level: 'essential',
    options: [{ value: 60000, label: '1 minute' }, { value: 180000, label: '3 minutes' }, { value: 600000, label: '10 minutes' },
      { value: 1800000, label: 'Half an hour' }, { value: 0, label: 'It keeps going until somebody stops it' }],
    note: 'Adding a note winds it again.' },
  { key: 'speed', label: 'How fast it turns', kind: 'choice', default: 1, level: 'standard',
    options: [{ value: 0.7, label: 'Slow' }, { value: 1, label: 'Usual' }, { value: 1.3, label: 'Quick' }] },
  { key: 'mySteps', label: 'How long my drums are', kind: 'choice', default: DEFAULTS.mySteps, level: 'standard',
    options: MY_STEPS.map((n) => ({ value: n, label: `${n} notes` })), note: 'Pegs past the end of a shorter drum are kept, and not played.' },
  { key: 'volume', label: 'How loud', kind: 'choice', default: DEFAULTS.volume, level: 'standard',
    options: [{ value: 0.15, label: 'Very quiet' }, { value: 0.3, label: 'Quiet' }, { value: 0.5, label: 'Usual' }, { value: 0.8, label: 'Loud' }] },
  { key: 'box', label: 'What the box is made of', kind: 'choice', default: DEFAULTS.box, level: 'standard',
    options: [{ value: 'auto', label: 'Like the one in the room, or the theme' }, ...Object.entries(MUSIC_BOXES).map(([value, b]) => ({ value, label: b.label }))] },
  PANEL_BUTTONS_FIELD,
];

/** The settings in force, from whatever was saved. PURE. */
export function configFrom(s = {}) {
  const pick = (key) => { const f = SETTINGS.find((x) => x.key === key); return f.options.some((o) => o.value === s?.[key]) ? s[key] : f.default; };
  return Object.fromEntries(SETTINGS.map((f) => [f.key, pick(f.key)]));
}

/** The line under the buttons. PURE. */
export function lineFor({ running, mine, pegs = 0, ranDown = false, leftMs = null }) {
  if (!running) {
    if (ranDown) return 'It has run down. Play winds it up again.';
    if (mine) return pegs ? 'Press Play to hear your pegs.' : 'An empty drum. Add a note, or touch the drum.';
    return 'Press Play.';
  }
  if (leftMs != null && springSpeed(leftMs) < 1) return 'It is running down.';
  if (mine) return pegs ? 'Add a note whenever you like. They all go together.' : 'It is turning. Add a note whenever you like.';
  return 'Playing.';
}

// ---- the picture: 100 wide, and as tall as the panel allows -------------------------------------------------------------------
const ROW = 15;                 // degrees between two rows: a dozen rows in sight, far enough apart to touch
const COMB_AT = 50;             // degrees below the middle of the drum where the teeth reach it
const SLOTS = 13;               // rows drawn: every one that can be in sight
const COL = 10.5, LEFT = 50 - ((TEETH - 1) * COL) / 2;
const rad = (d) => (d * Math.PI) / 180;
const n2 = (v) => (Math.round(v * 100) / 100).toString();

const STYLE_ID = 'music-box-style';
const CSS = `
.mb-fit{height:100%;container-type:size}
@container (max-height:340px){.mb-name{display:none}}
.mb{height:100%;display:flex;flex-direction:column;gap:.4rem;padding:.5rem;color:var(--text);font-family:var(--font)}
.mb *{box-sizing:border-box}
.mb [hidden]{display:none !important}
.mb-name{margin:0;text-align:center;font-weight:800;font-size:clamp(18px, 3vmin, 34px);color:var(--text-strong, var(--text))}
.mb-stage{position:relative;flex:1 1 0;min-height:0;overflow:hidden;touch-action:manipulation}
.mb-stage svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.mb-wood{fill:var(--mb-wood, color-mix(in srgb, var(--accent-warm-deep, #a85f52) 70%, var(--text, #0A3323)))}
.mb-inside{fill:color-mix(in srgb, var(--text, #0A3323) 88%, black)}
.mb-brass{fill:color-mix(in srgb, var(--surface, Canvas) 72%, var(--accent-warm-deep, #a85f52))}
.mb-hole{fill:var(--text, currentColor);opacity:.28}
.mb-peg{stroke:var(--text, currentColor);stroke-width:.5}
.mb-tooth{fill:var(--surface, Canvas);stroke:var(--text, currentColor);stroke-width:.4;transition:transform .16s ease-out}
.mb-tooth[data-on="1"]{transform:translateY(-1.6px);transition:none}
.mb-drum{cursor:pointer}
.mb-buttons{display:flex;flex-wrap:wrap;gap:.5rem;justify-content:center}
.mb-btn:focus-visible,.mb-btn.is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.mb-say{margin:0;min-height:1.6em;text-align:center;font-size:clamp(15px, 2.2vmin, 24px);color:var(--text)}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

registerModule(
  { type: TYPE, title: TITLE, core: 'new', routesSound: true, everyFrame: true,   /* redraws every frame while it turns (scene_behind.js) */
    description: 'A music box with old tunes on its drums, and empty drums for your own. One press adds a note, and every note goes '
      + 'with the others. It runs down by itself.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: VOICE },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    const still = reducedMotionOf(ctx);

    const given = ctx.given && typeof ctx.given === 'object' ? givenDrum(ctx.given) : null;
    // The pegs of a drum handed in sit beside the saved ones, under its own name, and are never written to the saved row.
    const cfgOf = (s) => (given ? { ...configFrom(s), drum: GIVEN } : configFrom(s));
    let givenPegs = given ? [...given.pegs] : null;
    const pegsOf = (p) => (given ? { ...p, [GIVEN]: givenPegs } : p);
    const movable = (id) => id === GIVEN || isMine(id);
    let cfg = cfgOf({}), pegs = pegsOf(cleanPegs(null)), undo = null, drum = given ? givenWith(given, givenPegs) : drumOf(cfg.drum, pegs);
    let arrived = false, held = null;            // the saved row has been read; what was changed before it was
    let running = false, ranDown = false, pos = 0, leftMs = null, dead = false;
    let told = false;
    let size = { w: 16, h: 10 }, geo = null, lastTooth = null, news = '';
    const lit = new Array(TEETH).fill(0);        // how long each tooth still shows it was plucked, in ms
    const el = {}, slots = [];
    const drawn = { wood: '', name: '', say: '', play: '', clear: '', view: '' };
    const plays = createPlayWatch(bus, ctx);     // "being used" lapses a while after the last press, so music left on holds no update back
    let tones = null, unSpeaker = null, walk = null, unWalk = null;

    // ---- sound: a tooth is a clear note that rings on, with two faint higher ones that die away first ---------------------------
    function pluck(tooth) {
      lit[tooth] = 160;
      const f = hzOf(drum.scale, tooth);
      tones?.tone(f, 1500, { type: 'sine', level: 0.55 });
      tones?.tone(f * 3, 420, { type: 'sine', level: 0.1 });
      tones?.tone(f * 5.4, 90, { type: 'sine', level: 0.06 });
    }

    // ---- turning ------------------------------------------------------------------------------------------------------------------
    function start() {
      if (dead) return;
      leftMs = cfg.windMs > 0 ? cfg.windMs : null; ranDown = false; news = '';
      tones?.resume(); tones?.setActive(true);
      running = true; plays.active();
      render(); loop.ensure();
    }
    function stop({ down = false } = {}) {
      if (!running) return;
      running = false; ranDown = down; news = '';
      loop.stop(); lit.fill(0);
      tones?.setActive(false); plays.pause();
      render();
    }
    const loop = createGameLoop({ clock: gameClock(ctx), moving: () => running && !dead, step: (dt) => step(dt), maxMs: 250 });   // a stalled tab does not play a bar at once
    function step(dt) {
      if (!running) return;
      const from = pos;
      pos += (dt / drum.stepMs) * cfg.speed * springSpeed(leftMs);
      for (let i = 0; i < TEETH; i++) lit[i] = Math.max(0, lit[i] - dt);
      for (const s of passed(from, pos)) for (const tooth of drum.at[stepOf(s, drum.steps)]) pluck(tooth);
      if (leftMs != null) { leftMs -= dt; if (leftMs <= 0) { stop({ down: true }); return; } }
      render();
    }

    // ---- drums and pegs ----------------------------------------------------------------------------------------------------------------
    const load = () => { drum = given ? givenWith(given, givenPegs) : drumOf(cfg.drum, pegs, cfg.mySteps); };
    function keep(patch) {
      if (!arrived) { held = { ...held, ...patch }; return; }
      try { state?.set?.(patch); } catch (err) { console.error('music_box: save', err); }
    }
    function savePegs(next) {
      pegs = next;
      if (given) {
        givenPegs = next[GIVEN]; load();
        try { ctx.given.onPegs?.({ pegs: [...givenPegs], steps: given.steps }); } catch (err) { console.error('music_box: onPegs', err); }
        return;
      }
      load();
      keep({ pegs });
    }
    function useDrum(id) {
      if (given || id === cfg.drum) return;
      cfg = { ...cfg, drum: id }; undo = null; news = ''; lastTooth = null;
      load();
      pos = -1;                                  // one step of quiet, then its first note
      keep({ drum: id });
      render();
    }
    /** One press: a note at the comb, now or as it comes round. From an old tune, or a box standing still, it starts my drum. */
    function addNote() {
      if (dead) return;
      if (given) { changeNote(); return; }
      if (!isMine(cfg.drum)) useDrum(MINE[0].id);
      const was = running;
      start();                                   // and winds it again
      if (!was) pos = Math.round(pos);
      const { step: s, now } = nearestStep(pos), at = stepOf(s, drum.steps);
      lastTooth = nextTooth(lastTooth, at, rand);
      undo = null;
      savePegs(setNote(pegs, cfg.drum, at, lastTooth));
      if (now) pluck(lastTooth);
      render();
    }
    /** A drum handed in, by one switch: on by one note, heard as it goes past... */
    function turnOne() {
      if (dead) return;
      stop();
      pos = Math.round(pos) + 1; news = '';
      ring(drum.at[stepOf(pos, drum.steps)]);
      render();
    }
    /** ...and the note at the comb changed for the next one up, then none, then round again. */
    function changeNote() {
      stop();
      pos = Math.round(pos); news = '';
      const s = stepOf(pos, drum.steps);
      savePegs({ ...pegs, [GIVEN]: nextNote(givenPegs, s) });
      ring(drum.at[s]);
      render();
    }
    /** Notes heard with the drum standing still. */
    function ring(teeth) { tones?.resume(); tones?.setActive(true); for (const t of teeth) pluck(t); if (!running) { lit.fill(0); tones?.setActive(false); } }
    const moved = () => given && JSON.stringify([...givenPegs].sort()) !== JSON.stringify([...given.pegs].sort());
    function clearOrBack() {
      if (given) { if (moved()) savePegs({ ...pegs, [GIVEN]: [...given.pegs] }); news = ''; render(); return; }
      if (!isMine(cfg.drum)) return;
      if (undo) { const back = undo; undo = null; savePegs({ ...pegs, [cfg.drum]: back }); }
      else if (pegs[cfg.drum].length) { undo = pegs[cfg.drum]; savePegs({ ...pegs, [cfg.drum]: [] }); }
      news = ''; render();
    }
    function touchDrum(e) {
      const at = whereOn(e);
      if (!at) return;
      e.preventDefault();
      if (!movable(cfg.drum)) { news = 'This drum’s pegs are fixed. My drum is the one for yours.'; render(); return; }
      const s = stepOf(at.step, drum.steps), put = !hasPeg(pegs, cfg.drum, s, at.tooth);
      undo = null; news = '';
      savePegs(togglePeg(pegs, cfg.drum, s, at.tooth));
      if (put) {                                 // hear it as it goes in, even with the drum standing still
        lastTooth = at.tooth;
        ring([at.tooth]);
      }
      render();
    }

    // ---- drawing ----------------------------------------------------------------------------------------------------------------------------
    function measure() {
      const w = el.stage?.clientWidth || 0, h = el.stage?.clientHeight || 0;
      if (w > 0 && h > 0) size = { w, h };
      // Between a wide box and a tall one; past either, the picture stays in the middle.
      const H = 100 * Math.min(1.35, Math.max(0.6, size.h / size.w));
      const r = (H - 24) / 2;
      geo = { H, r, cy: 5 + r, comb: 5 + r + r * Math.sin(rad(COMB_AT)) };
      const key = n2(H);
      if (drawn.view === key || !el.svg) return;
      drawn.view = key;
      el.svg.setAttribute('viewBox', `0 0 100 ${key}`);
      const plate = H - 13;
      el.box.innerHTML = `<rect class="mb-wood" x="1" y="0" width="98" height="${key}" rx="3"/><rect class="mb-inside" x="4" y="3" width="92" height="${n2(H - 6)}" rx="2"/>`
        + `<rect class="mb-brass" x="5.5" y="${n2(geo.cy - 3)}" width="89" height="6" rx="1"/>`;
      Object.entries({ x: 8, y: n2(geo.cy - r), width: 84, height: n2(2 * r), rx: 1.5 }).forEach(([k, v]) => { el.drum.setAttribute(k, v); el.shade.setAttribute(k, v); });
      el.comb.innerHTML = Array.from({ length: TEETH }, (_, i) => `<rect class="mb-tooth" data-tooth="${i}" x="${n2(LEFT + i * COL - 1.5 - (TEETH - 1 - i) * 0.12)}" y="${n2(geo.comb + 2.6)}" width="${n2(3 + (TEETH - 1 - i) * 0.24)}" height="${n2(plate - geo.comb)}" rx=".8"/>`).join('')
        + `<rect class="mb-brass" x="8" y="${n2(plate)}" width="84" height="7" rx="1"/>`;
      el.teeth = [...el.comb.querySelectorAll('.mb-tooth')];
    }
    /** Which hole a touch was on: the step and the tooth, or null. */
    function whereOn(e) {
      const m = el.svg.getScreenCTM?.();
      if (!m) return null;
      const x = (e.clientX - m.e) / m.a, y = (e.clientY - m.f) / m.d, k = (y - geo.cy) / geo.r;
      const tooth = Math.round((x - LEFT) / COL);
      if (Math.abs(k) >= 1 || tooth < 0 || tooth >= TEETH) return null;
      return { tooth, step: Math.round(shownPos() + (COMB_AT - (Math.asin(k) * 180) / Math.PI) / ROW) };
    }
    const shownPos = () => (still() ? Math.floor(pos) : pos);
    function render() {
      if (dead || !el.root || !geo) return;
      if (ctx.thing) {                           // behind its picture in a room: the picture is told, and nothing is drawn
        if (told !== running) { told = running; ctx.thing.now({ on: running, note: running ? 'playing' : '' }); }
        if (!ctx.thing.open()) return;
      }
      const wood = woodFor(cfg.box, ctx.thing?.part);
      if (drawn.wood !== wood) { drawn.wood = wood; if (wood) el.root.style.setProperty('--mb-wood', wood); else el.root.style.removeProperty('--mb-wood'); }
      const at = shownPos(), first = Math.floor(at) - 2;
      for (let i = 0; i < SLOTS; i++) {
        const s = first + i, slot = slots[stepOf(s, SLOTS)], a = COMB_AT - (s - at) * ROW;
        const out = Math.abs(a) >= 86;
        slot.g.style.display = out ? 'none' : '';
        if (out) continue;
        slot.g.setAttribute('transform', `translate(0 ${n2(geo.cy + geo.r * Math.sin(rad(a)))}) scale(1 ${Math.max(0.12, Math.cos(rad(a))).toFixed(3)})`);
        const on = drum.at[stepOf(s, drum.steps)], key = on.join();
        if (slot.key !== key) { slot.key = key; slot.pegs.forEach((p, t) => { p.style.display = on.includes(t) ? '' : 'none'; }); }
      }
      el.teeth.forEach((t, i) => { const v = lit[i] > 0 ? '1' : '0'; if (t.dataset.on !== v) t.dataset.on = v; });
      const mine = isMine(cfg.drum), count = mine ? pegs[cfg.drum].length : 0;
      const set = (key, node, text) => { if (drawn[key] !== text) { node.textContent = text; drawn[key] = text; } };
      set('name', el.name, drum.name);
      set('play', el.play, running ? 'Stop' : 'Play');
      const onBar = running ? 'Stop the music box' : 'Play the music box';      // the bar has a Play of its own beside it
      if (el.play.dataset.bar !== onBar) el.play.dataset.bar = onBar;
      set('clear', el.clear, given ? 'Put them as they were' : undo ? 'Put them back' : 'Take them out');
      el.clear.hidden = given ? !moved() : !mine || (!count && !undo);
      set('say', el.say, news || (given && !running ? 'Turn it a note at a time, and change the note at the comb. Or touch the drum.' : '') || lineFor({ running, mine, pegs: count, ranDown, leftMs }));
    }

    const act = { play: () => (running ? stop() : start()), peg: addNote, drum: () => (given ? turnOne() : useDrum(drumAfter(cfg.drum))), clear: clearOrBack };
    const onClick = (e) => { const b = e.target?.closest?.('[data-act]'); if (b && mount.contains(b)) act[b.dataset.act]?.(); };

    const bar = createMarkedButtons(ctx, { picked: true, moves: ['next', 'prev', 'select'].map((v) => VERBS[v]), onCarry: () => { measure(); render(); } });
    return {
      ...bar.impl,
      __probe: () => ({ cfg: { ...cfg }, pegs: structuredClone(pegs), running, playing: plays.playing(), ranDown, pos, leftMs, steps: drum.steps, undo: !!undo, arrived,
        looping: loop.running(), lit: [...lit], tones: tones?.state?.() || null }),
      __step: (dt) => step(dt),
      init() {
        const doc = mount.ownerDocument;
        ensureStartStyle(doc); ensureBrickFaceStyle(doc); ensureStyle(doc);
        const id = `mb-${String(ctx.instanceId || 'x').replace(/[^\w-]/g, '')}`;
        const holes = Array.from({ length: TEETH }, (_, t) => `<circle class="mb-hole" cx="${n2(LEFT + t * COL)}" r=".9"/>`).join('');
        const pegsHtml = Array.from({ length: TEETH }, (_, t) => `<circle class="mb-peg" cx="${n2(LEFT + t * COL)}" r="2.5" style="fill:var(--nb-${1 + (t % 5)});display:none"/>`).join('');
        mount.innerHTML = '<div class="mb-fit"><div class="mb nb-bricks" data-mb><h3 class="mb-name" data-name></h3>'
          + '<div class="mb-stage" data-stage><svg role="img" aria-label="A music box drum with pegs in it, and the comb it plucks" preserveAspectRatio="xMidYMid meet">'
          + `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".45"/><stop offset=".35" stop-color="#fff" stop-opacity=".45"/>`
          + '<stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></linearGradient></defs>'
          + `<g data-box></g><rect class="mb-brass mb-drum" data-drum/><rect data-shade fill="url(#${id})" pointer-events="none"/><g data-rows pointer-events="none">${Array.from({ length: SLOTS }, () => `<g>${holes}${pegsHtml}</g>`).join('')}</g>`
          + `<g data-comb pointer-events="none"></g></svg></div>`
          + '<div class="mb-buttons"><button type="button" class="gs-btn gs-small mb-btn" data-bar data-act="play"></button><button type="button" class="gs-btn gs-small mb-btn" data-bar data-act="peg">' + (given ? 'Change this note' : 'Add a note') + '</button>'
          + '<button type="button" class="gs-btn gs-small mb-btn" data-bar data-act="drum">' + (given ? 'Turn it one note' : 'Next drum') + '</button><button type="button" class="gs-btn gs-small mb-btn" data-bar data-act="clear" hidden></button></div>'
          + '<p class="mb-say" role="status" aria-live="polite"></p></div></div>';
        const q = (s) => mount.querySelector(s);
        Object.assign(el, { root: q('[data-mb]'), name: q('[data-name]'), stage: q('[data-stage]'), svg: q('svg'), box: q('[data-box]'), drum: q('[data-drum]'),
          shade: q('[data-shade]'), comb: q('[data-comb]'), play: q('[data-act="play"]'), clear: q('[data-act="clear"]'), say: q('.mb-say') });
        for (const g of q('[data-rows]').children) slots.push({ g, key: '', pegs: [...g.querySelectorAll('.mb-peg')] });
        mount.addEventListener('click', onClick);
        el.drum.addEventListener('pointerdown', touchDrum);

        tones = createGameTones({ audio: ctx.audio || null, audioId: `${TYPE}:${id}`, volume: cfg.volume,
          ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {}) });
        unSpeaker = followPanelSpeaker(state, () => [tones]);

        const take = (s = {}) => {
          const next = cfgOf(s);
          if (next.drum !== cfg.drum) { undo = null; lastTooth = null; news = ''; pos = -1; }
          if (next.windMs !== cfg.windMs && running) leftMs = next.windMs > 0 ? next.windMs : null;
          cfg = next;
          pegs = pegsOf(cleanPegs(s.pegs));
          tones.setVolume(cfg.volume);
          load();
        };
        measure();
        state?.subscribe?.((s) => {              // called once the saved row has been read, and whenever it changes
          const mine = held && { ...held, ...(held.pegs ? { pegs: bothPegs(s?.pegs, held.pegs) } : {}) };
          held = null; arrived = true;
          take({ ...s, ...mine });
          bar.set(s);
          if (mine) keep(mine);
          render(); loop.ensure();
        });

        bar.attach(el.root);
        walk = createControlWalk(el.root);
        unWalk = bindWalk(bus, TYPE, walk);
        bus.subscribe(VERBS.launch, () => addNote());
        bus.subscribe(VERBS.pause, () => stop());
        bus.subscribe(VERBS.play, () => { if (!running) start(); });
        load(); render();
      },
      onResize() { measure(); render(); },
      onHide() { stop(); try { state?.flush?.(); } catch { /* nothing to do */ } },
      onShow() { measure(); render(); },
      destroy() {
        dead = true;
        loop.stop();
        running = false;
        mount.removeEventListener('click', onClick);
        for (const f of [() => bar.destroy(), unSpeaker, unWalk, () => walk?.destroy?.(), () => plays.destroy(), () => tones?.destroy()]) { try { f?.(); } catch { /* gone */ } }
        tones = null;
      },
    };
  },
);
