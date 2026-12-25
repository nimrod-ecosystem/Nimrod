// modules/paint_pots.js — SMUDGE'S STUDIO: A ONE-BUTTON PAINTING GAME (the AI game jam, row 2.767, 2026-12-24).
//
// Made by Smudge (Design for Nimrod) from templates/one_button_game.js. Checked first (register.py --find paint, colour,
// color, coloring, draw): brickmosaic.js builds a picture brick by brick and color_picker.js is the site's colour
// chooser; nothing colours a drawing in. This reuses color_picker.js's DEFAULT_PALETTE for the paints, character_pool.js
// for the visitor, and game_start.js, game_tones.js and score_source.js as the template does.
//
// *** THE GAME ***
//   A line drawing on an easel, a row of paint pots under it. One part of the drawing is outlined (the part you are
//   painting), and the pots take turns lighting up, slowly; the outlined part shows each lit colour faintly as it comes
//   round, so you see how it would look. Press, and that part is painted that colour, with a little splash; the outline
//   moves to the next part. When every part is painted, the picture is framed and somebody from the character pool comes
//   by and says something kind about it. Press for the next picture.
//   THERE IS NO WRONG COLOUR. A blue sun is a fine sun. Nothing is scored against you; the score is pictures finished.
//
// *** NO TIME PRESSURE, AS A SETTING (`howColour`, argued) ***
//   'pick'     (DEFAULT) the pots take turns (`potMs`, slow by default, up to ten seconds each); a press takes the lit one.
//              FOR: choosing is the fun, and a one-switch player chooses by timing, at a pace they set. AGAINST: it is a
//              wait, however gentle.
//              THE TURNS ARE FOR SOMEBODY WHO SCANS (`lightMoves`, ../walk_light.js): without them, touch or click a pot, or move
//              the light with the arrow keys and press Enter.
//   'surprise' every press paints the part with the next colour in the pots' order: no timing at all, nothing to wait
//              for, and each picture still comes out in different colours because the order carries on between parts.
//              For a kid who wants it fast, or anybody for whom waiting for the right pot is work.
//
// *** HOUSE RULES (the template's, kept) *** one press, any input; waits for Start saying nothing; no sound before the
//   first press, every sound through the audio bus; comes to rest when nobody presses (`idleMs`: the pots stop and the
//   faint colour goes; the painting so far stays); nothing blocks; reduced motion: no splash or fade, the pots still step
//   (the stepping is the game); every number a setting, declared as data; theme roles in the CSS for everything but the
//   paints themselves, which are the palette's own colours, since a painting game's paints are its content; a module
//   talks to the world only through ctx.

import { registerModule } from '../module.js';
import { keepStats } from '../kept_stats.js';
import { scanField, whenScanning } from '../walk_light.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { createGameTones } from '../game_tones.js';
import { autostartFields, shouldAutostart, panelAlone, createPlayWatch, START_VOICE, START_LINES,
  ensureStartStyle, startOverlayHtml } from '../game_start.js';
import { DEFAULT_PALETTE } from '../color_picker.js';
import { drawCharacters, poolSvg } from '../character_pool.js';

export const GAME = 'paint_pots';
export const TITLE = "Smudge's Studio";
export const SCORE_LABEL = "Smudge's Studio: pictures painted";

export const VERBS = Object.freeze({
  select: `${GAME}/press`, next: `${GAME}/next`, prev: `${GAME}/prev`, down: `${GAME}/press`, launch: `${GAME}/press`,
  back: `${GAME}/back`, pause: `${GAME}/pause`, play: `${GAME}/resume`,
});
export const VOICE = Object.freeze({ now: 'select', press: 'select', paint: 'select', pause: 'pause', resume: 'play', ...START_VOICE });

// The pots: which of the palette's colours are on the easel, in the palette's own walk order (warm to cool).
export const POT_SETS = Object.freeze({
  six: ['red', 'gold', 'green', 'blue', 'purple', 'pink'],
  eight: ['red', 'orange', 'gold', 'green', 'teal', 'blue', 'purple', 'pink'],
  all: DEFAULT_PALETTE.map((c) => c.id),
});

export const DEFAULTS = Object.freeze({
  autostart: false,
  autostartAlone: 'same',
  howColour: 'pick',
  lightMoves: 'auto',
  potMs: 2500,
  pots: 'six',
  visitor: true,
  doneMs: 2400,
  idleMs: 60000,
  motion: 'auto',
  sounds: true,
});

const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'Pictures finished. A Scoreboard on the same screen can show it instead.' }),
  ...autostartFields({ on: false }),
  { key: 'howColour', label: 'How a color is chosen', kind: 'choice', default: DEFAULTS.howColour, level: 'essential',
    options: [{ value: 'pick', label: 'You choose a pot for each part' },
      { value: 'surprise', label: 'Every press paints with the next color (no waiting at all)' }] },
  scanField({ key: 'lightMoves', label: 'The pots light up in turn', on: 'Yes: press when the one you want lights up',
    off: 'No: touch a pot, or move the light with the arrow keys', level: 'essential' }),
  { key: 'potMs', label: 'How long each pot stays lit', kind: 'number', default: DEFAULTS.potMs,
    min: 800, max: 10000, step: 100, displayScale: 1000, unit: 'seconds', level: 'essential', note: 'Longer is calmer.' },
  { key: 'pots', label: 'Paint pots on the easel', kind: 'choice', default: DEFAULTS.pots, level: 'standard',
    options: [{ value: 'six', label: 'Six' }, { value: 'eight', label: 'Eight' }, { value: 'all', label: 'All twelve' }] },
  { key: 'visitor', label: 'Somebody comes by to see each finished picture', default: DEFAULTS.visitor, level: 'standard',
    onLabel: 'Yes', offLabel: 'No' },
  { key: 'doneMs', label: 'How long a finished picture is shown before a press can start the next', kind: 'number',
    default: DEFAULTS.doneMs, min: 0, max: 10000, step: 200, displayScale: 1000, unit: 'seconds', level: 'advanced' },
  { key: 'idleMs', label: 'Stops by itself when nobody has pressed for', kind: 'number', default: DEFAULTS.idleMs,
    min: 15000, max: 600000, step: 15000, displayScale: 1000, unit: 'seconds', level: 'advanced' },
  { key: 'motion', label: 'Splashes and fades', kind: 'choice', default: 'auto', level: 'standard',
    options: [{ value: 'auto', label: 'As the screen says (none if it asks for less motion)' },
      { value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
  { key: 'sounds', label: 'Sounds', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off' },
];

// ---- the pictures: Smudge's own drawings, each part a closed path in a 200x150 box, painted in the order listed ----
export const PICTURES = Object.freeze([
  { id: 'house', name: 'a little house', parts: [
    ['sky', 'M0 0H200V110H0Z'],
    ['grass', 'M0 110H200V150H0Z'],
    ['sun', 'M168 28a14 14 0 1 0 0.1 0Z'],
    ['wall', 'M50 64H140V118H50Z'],
    ['roof', 'M40 66L95 26L150 66Z'],
    ['door', 'M86 86H104V118H86Z'],
    ['window', 'M60 76H78V94H60Z'],
    ['other window', 'M112 76H130V94H112Z'],
  ] },
  { id: 'boat', name: 'a sailing boat', parts: [
    ['sky', 'M0 0H200V96H0Z'],
    ['sea', 'M0 96Q25 90 50 96T100 96T150 96T200 96V150H0Z'],
    ['big sail', 'M98 24L98 92L44 92Z'],
    ['small sail', 'M104 34L104 92L146 92Z'],
    ['boat', 'M36 96H164L148 120H52Z'],
    ['flag', 'M98 12L120 18L98 24Z'],
    ['cloud', 'M20 36q0-12 14-12q6-10 18-4q14-2 14 10q8 4 0 12H26q-8-2-6-6Z'],
  ] },
  { id: 'flowers', name: 'flowers in a pot', parts: [
    ['wall', 'M0 0H200V112H0Z'],
    ['table', 'M0 112H200V150H0Z'],
    ['pot', 'M74 86H126L118 130H82Z'],
    ['leaves', 'M100 86Q76 70 70 52Q92 58 100 80Q108 58 130 52Q124 70 100 86Z'],
    ['big flower', 'M100 30m-16 0a16 16 0 1 0 32 0a16 16 0 1 0 -32 0'],
    ['left flower', 'M66 44m-11 0a11 11 0 1 0 22 0a11 11 0 1 0 -22 0'],
    ['right flower', 'M134 44m-11 0a11 11 0 1 0 22 0a11 11 0 1 0 -22 0'],
  ] },
  { id: 'balloon', name: 'a hot-air balloon', parts: [
    ['sky', 'M0 0H200V150H0Z'],
    ['hill', 'M0 130Q60 104 120 122T200 116V150H0Z'],
    ['left stripe', 'M100 14C76 14 62 34 62 56C62 74 78 90 90 98L100 98L100 14Z'],
    ['right stripe', 'M100 14C124 14 138 34 138 56C138 74 122 90 110 98L100 98L100 14Z'],
    ['middle', 'M100 14C92 26 90 44 92 62C93 78 96 92 100 98C104 92 107 78 108 62C110 44 108 26 100 14Z'],
    ['basket', 'M88 108H112L110 124H90Z'],
    ['cloud', 'M140 36q0-10 12-10q6-8 16-3q12-1 12 9q7 4 0 10H146q-7-2-6-6Z'],
  ] },
  { id: 'fish', name: 'a fish in a bowl', parts: [
    ['wall', 'M0 0H200V118H0Z'],
    ['shelf', 'M0 118H200V150H0Z'],
    ['water', 'M60 50Q60 40 70 40H130Q140 40 140 50Q156 66 150 92Q140 120 100 122Q60 120 50 92Q44 66 60 50Z'],
    ['fish', 'M80 80Q98 62 118 80Q98 98 80 80Z'],
    ['tail', 'M118 80L132 70V90Z'],
    ['weed', 'M70 116Q64 98 72 86Q78 100 76 116Z'],
  ] },
]);
// lines drawn over the paint, so the drawing reads whatever colours it gets
const OUTLINE_EXTRA = { house: 'M95 86V118M69 76V94M60 85H78M121 76V94M112 85H130', boat: 'M98 12V96', balloon: 'M92 98L90 108M108 98L110 108', fish: 'M88 78a2 2 0 1 0 .1 0' };

// The kind things a visitor says. None marks a colour as wrong, and none laughs (the pool's own limits).
const KIND = ['I would hang that in my house.', 'Those colors make me happy.', 'Look at that. You did that.',
  'I like the colors you picked.', 'That one is my favorite so far.', 'Can I come and see the next one too?'];

// ---- the rules: plain functions, no DOM, so a suite can read them ---------------------------------------------------
/** The pots on the easel, as palette entries. */
export function potsFor(set) { const ids = POT_SETS[set] || POT_SETS.six; return ids.map((id) => DEFAULT_PALETTE.find((c) => c.id === id)).filter(Boolean); }
/** The next part to paint, or -1 when the picture is finished. */
export function nextPart(fills) { const i = fills.findIndex((f) => f == null); return i; }
/** Which pot is lit `ms` after the pots started taking turns. */
export function litPot(ms, potMs, count) { return Math.floor(Math.max(0, ms) / Math.max(1, potMs)) % Math.max(1, count); }

const STYLE_ID = 'paint-pots-style';
const CSS = `
.pp{position:relative;height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto auto auto;gap:.35rem;padding:.5rem;
  color:var(--text);font-family:var(--font);outline:none;container-type:size}
.pp:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.pp [hidden]{display:none !important}
.pp > [data-start-host]{display:contents}
.pp-stage{position:relative;min-height:0;display:grid;place-items:center;cursor:pointer;touch-action:none}
.pp-easel{width:100%;height:100%;max-height:100%}
.pp-frame{fill:none;stroke:var(--text-strong, var(--text));stroke-width:3}
.pp-paper{fill:var(--surface)}
.pp-part{stroke:none}
.pp-line{fill:none;stroke:var(--text-strong, var(--text));stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round}
.pp-now{fill:none;stroke:var(--accent);stroke-width:3.4;stroke-dasharray:5 4;stroke-linejoin:round}
.pp-done{fill:none;stroke:var(--accent);stroke-width:8}
.pp-visitor{position:absolute;right:2%;bottom:0;height:62%;aspect-ratio:200/320;pointer-events:none}
.pp-visitor svg{width:100%;height:100%}
.pp-pots{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:.45rem;min-height:3rem}
.pp-pot{cursor:pointer;width:clamp(44px,7.5vmin,64px);aspect-ratio:1;border-radius:50% 50% 42% 42%;border:3px solid var(--border);box-sizing:border-box}
.pp-pot[data-lit="true"]{border-color:var(--text-strong, var(--text));outline:4px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:3px}
.pnt-press{justify-self:center}
.pp-bar{display:flex;flex-wrap:wrap;gap:.2rem 1.2rem;align-items:baseline;justify-content:center;min-height:2.2em}
.pp-say{margin:0;font-size:clamp(15px,2.4vmin,28px);font-weight:600;color:var(--text-strong, var(--text))}
.pp-score{margin:0;font-size:clamp(14px,2.1vmin,24px);color:var(--text)}
@keyframes pp-splash{from{transform:scale(.6);opacity:.2}to{transform:none;opacity:1}}
.pp-moving .pp-fresh{animation:pp-splash 420ms cubic-bezier(.2,1.4,.4,1) both;transform-box:fill-box;transform-origin:center}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

registerModule(
  { type: GAME, title: TITLE, core: 'new', routesSound: true,
    description: 'Paint a drawing one part at a time. Choose a pot for each part. No color is wrong. One switch can play.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: VOICE },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    const clock = ctx.clock || { now: () => performance.now(), request: (cb) => requestAnimationFrame(cb), cancel: (h) => cancelAnimationFrame(h) };
    const reducedMotion = () => {
      if (typeof ctx.reducedMotion === 'boolean') return ctx.reducedMotion;
      try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; }
    };

    let cfg = { ...DEFAULTS };
    let started = false, paused = false, idle = true, armed = false, dead = false, hidden = false;
    let pic = 0, fills = [], potClock = 0, quietMs = 0, doneLeft = 0, finished = 0, surpriseAt = 0, fresh = -1, line = '';
    let visitor = null, kind = '';
    let loop = null, last = null;
    let root = null, easelEl = null, potsEl = null, sayEl = null, scoreEl = null, btnEl = null, startEl = null, visitorEl = null;
    let score = null, tones = null;
    let hand = false, over = -1;                     // the light is being moved by hand; the pot a mouse is on
    const scans = () => whenScanning(ctx, cfg.lightMoves);
    const lightOn = () => cfg.howColour === 'pick' && (hand || scans());
    const plays = createPlayWatch(bus, ctx);
    const motionOn = () => cfg.motion === 'on' || (cfg.motion === 'auto' && !reducedMotion());
    const pots = () => potsFor(cfg.pots);
    const picture = () => PICTURES[pic % PICTURES.length];
    const complete = () => nextPart(fills) < 0;
    const lit = () => litPot(potClock, cfg.potMs, pots().length);

    function newPicture(i) { pic = ((i % PICTURES.length) + PICTURES.length) % PICTURES.length; fills = picture().parts.map(() => null); potClock = 0; fresh = -1; visitor = null; kind = ''; }

    function sound(freq, ms) { if (cfg.sounds && armed && tones) tones.tone(freq, ms, { type: 'sine', level: 0.6 }); }
    function syncAudio() { tones?.setActive(!dead && !hidden && armed && started && !paused && !idle && !!cfg.sounds); }

    // The loop runs only while something moves: the pots taking turns, or a finished picture's wait.
    const moving = () => !dead && !hidden && started && !paused && !idle && ((cfg.howColour === 'pick' && !complete()) || doneLeft > 0);
    function ensureLoop() { if (loop == null && moving()) { last = null; loop = clock.request(frame); } }
    function stopLoop() { if (loop != null) { try { clock.cancel(loop); } catch { /* gone */ } } loop = null; last = null; }
    function frame() {
      loop = null;
      const t = clock.now();
      const dt = last == null ? 0 : Math.min(250, t - last);
      last = t; step(dt);
      if (moving()) loop = clock.request(frame); else last = null;
    }
    function step(dt) {
      if (dead || hidden || !started || paused || idle) return;
      const before = lit();
      const wait = doneLeft;
      if (complete()) { doneLeft = Math.max(0, doneLeft - dt); if (doneLeft === 0) line = 'Press for the next picture.'; }
      else if (cfg.howColour === 'pick') {
        potClock += dt;
        if (lit() !== before && !scans()) potClock = before * cfg.potMs;      // nobody scans: it stays where it was put
      }
      quietMs += dt;
      if (quietMs >= cfg.idleMs) { idle = true; line = complete() ? 'Press for the next picture.' : 'Press to paint.'; plays.rest(); syncAudio(); }
      if (lit() !== before) sound(392 + lit() * 40, 60);
      if (lit() !== before || idle || (wait > 0 && doneLeft === 0)) render();
    }

    function paint(pot = null) {
      const i = nextPart(fills);
      if (i < 0) return;
      const P = pots();
      const choice = cfg.howColour === 'surprise' ? (surpriseAt++ % P.length) : pot ?? lit();
      fills[i] = P[choice].id; fresh = i;
      sound(523 + choice * 45, 160);
      const left = nextPart(fills);
      if (left < 0) {
        finished++; doneLeft = cfg.doneMs; potClock = 0;
        if (cfg.visitor) { visitor = drawCharacters(1, { rand })[0] || null; kind = KIND[Math.floor(rand() * KIND.length) % KIND.length]; }
        line = visitor ? `${visitor.name}: “${kind}”` : 'Finished. Lovely.';
        sound(784, 260);
      } else { line = `Now the ${picture().parts[left][0]}.`; }
      save();
    }

    function press(pot = null) {
      if (dead) return;
      if (idle && started && !paused && pot != null) idle = false;      // chosen on purpose: it wakes and paints
      if (!armed) { armed = true; tones?.resume?.(); }
      plays.active();
      quietMs = 0;
      if (!started) { started = true; idle = false; line = `Paint ${picture().name}. Start with the ${picture().parts[nextPart(fills)][0]}.`; }
      else if (paused) { paused = false; idle = false; line = 'Back to painting.'; }
      else if (idle) { idle = false; line = complete() ? 'Press for the next picture.' : `Now the ${picture().parts[nextPart(fills)][0]}.`; }   // a wake is only a wake
      else if (complete()) {
        if (doneLeft > 0) { /* still admiring it: a press just stays */ }
        else { newPicture(pic + 1); line = `Paint ${picture().name}. Start with the ${picture().parts[0][0]}.`; save(); }
      } else if (pot == null && cfg.howColour === 'pick' && !lightOn()) hand = true;      // nothing is lit yet: the first press shows the light
      else paint(pot);
      syncAudio(); render(); ensureLoop();
    }
    /** next / prev: with the pots taking turns, a press; by hand, they move the light. */
    function moveBy(d) {
      if (dead) return;
      if (scans() || cfg.howColour !== 'pick' || !started || paused || idle || complete()) { press(); return; }
      const n = pots().length;
      if (hand) potClock = ((lit() + d + n) % n) * cfg.potMs; else hand = true;
      quietMs = 0; plays.active(); render(); ensureLoop();
    }
    function pause() { if (dead || !started || paused) return; paused = true; line = 'Paused. Press to go on.'; plays.pause(); stopLoop(); syncAudio(); render(); }
    function resume() { if (paused || !started) press(); }
    function save() { try { state?.set?.({ stats: { finished }, picture: { pic, fills: [...fills] } }); } catch (err) { console.error(`${GAME}: save`, err); } }

    // ---- drawing ------------------------------------------------------------------------------------------------------
    const hexOf = (id) => DEFAULT_PALETTE.find((c) => c.id === id)?.hex || null;
    function render() {
      if (dead || !root) return;
      const P = picture(), now = nextPart(fills), playing = started && !paused && !idle;
      const at = !playing || cfg.howColour !== 'pick' || now < 0 ? -1 : lightOn() ? lit() : over;      // the pot whose color is tried on
      const preview = pots()[at]?.hex || null;
      let g = '<rect class="pp-paper" x="0" y="0" width="200" height="150"/>';
      /* each part in order, its paint (or paper) then its own outline, so a part in front covers the lines behind it */
      P.parts.forEach(([, d], i) => {
        const hex = hexOf(fills[i]);
        if (hex) g += `<path class="pp-part${i === fresh && motionOn() ? ' pp-fresh' : ''}" d="${d}" fill="${hex}"/>`;
        else g += `<path class="pp-part pp-paper" d="${d}"/>` + (i === now && preview ? `<path class="pp-part" d="${d}" fill="${preview}" fill-opacity=".35"/>` : '');
        g += `<path class="pp-line" d="${d}"/>`;
      });
      g += OUTLINE_EXTRA[P.id] ? `<path class="pp-line" d="${OUTLINE_EXTRA[P.id]}"/>` : '';
      if (started && now >= 0) g += `<path class="pp-now" d="${P.parts[now][1]}"/>`;
      if (now < 0) g += '<rect class="pp-done" x="-4" y="-4" width="208" height="158" rx="3"/>';
      g += '<rect class="pp-frame" x="0" y="0" width="200" height="150"/>';
      if (easelEl) { easelEl.innerHTML = g; easelEl.setAttribute('aria-label', `${P.name}: ${fills.filter(Boolean).length} of ${fills.length} parts painted`); }
      root.classList.toggle('pp-moving', motionOn());
      if (potsEl) {
        const L = lightOn() ? at : -1;
        const html = pots().map((c, i) => `<span class="pp-pot" role="button" aria-label="${c.name}" data-pot="${i}" style="background:${c.hex}" data-lit="${i === L}" title="${c.name}"></span>`).join('');
        if (potsEl.innerHTML !== html) potsEl.innerHTML = html;
        potsEl.setAttribute('aria-label', L >= 0 ? `Lit: ${pots()[L].name}` : 'Paint pots');
      }
      if (visitorEl) { const show = now < 0 && visitor; visitorEl.hidden = !show; if (show && visitorEl.dataset.who !== visitor.id) { visitorEl.dataset.who = visitor.id; visitorEl.innerHTML = poolSvg(visitor.id, { pose: 'wave', face: 'happy', animated: motionOn() }); } }
      if (startEl) { startEl.hidden = started; if (!started && !startEl.firstChild) startEl.innerHTML = startOverlayHtml({ note: false }); }
      if (btnEl) btnEl.hidden = !started || !(now < 0 || cfg.howColour !== 'pick' || lightOn());
      const words = started ? line : START_LINES.still;
      if (sayEl && sayEl.textContent !== words) sayEl.textContent = words;
      const own = started && showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
      if (scoreEl) { const txt = own ? `Pictures painted: ${finished}` : ''; if (scoreEl.textContent !== txt) scoreEl.textContent = txt; scoreEl.hidden = !txt; }
      try { score?.set(finished, { detail: `Parts painted: ${fills.filter(Boolean).length} of ${fills.length}` }); } catch (err) { console.error(`${GAME}: score`, err); }
      fresh = -1;
    }

    const onPointer = (e) => { if (dead || !mount.contains(e.target)) return; e.preventDefault(); try { root?.focus?.({ preventScroll: true }); } catch { /* not focusable */ }
      const pot = e.target?.closest?.('[data-pot]');
      if (pot && (!scans() || !started) && cfg.howColour === 'pick') { hand = false; press(Number(pot.dataset.pot)); return; }
      // Without the light, a click on nothing in particular paints nothing.
      if (!scans() && cfg.howColour === 'pick' && started && !paused && !idle && !complete() && !e.target?.closest?.('[data-press]')) { quietMs = 0; return; }
      press();
    };
    const onOver = (e) => {
      const pot = e.type === 'pointerover' ? e.target?.closest?.('[data-pot]') : null;
      const i = pot ? Number(pot.dataset.pot) : -1;
      if (i !== over) { over = i; if (!lightOn()) render(); }
    };
    const onKey = (e) => {
      if (dead || e.repeat) return;
      if (e.key === 'Escape' && started) { e.preventDefault(); e.stopPropagation(); pause(); return; }
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !scans()) { e.preventDefault(); e.stopPropagation(); moveBy(e.key === 'ArrowRight' ? 1 : -1); return; }
      if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); press(); }
    };

    return {
      __probe: () => ({ stats: { finished }, started, paused, idle, armed, pic, fills: [...fills], lit: lit(), hand, potClock, quietMs, doneLeft, finished,
        visitor: visitor?.id || null, looping: loop != null, cfg: { ...cfg }, playing: plays.playing() }),
      __step: (dt) => step(dt),
      init() {
        const doc = mount.ownerDocument || document;
        ensureStartStyle(doc); ensureStyle(doc);
        mount.innerHTML = `<div class="pp gs-host" data-pp tabindex="0" aria-label="${TITLE}">`
          + '<div class="pp-stage"><svg class="pp-easel" viewBox="-6 -6 212 162" role="img"></svg><div class="pp-visitor" hidden></div></div>'
          + '<div class="pp-pots" role="group"></div>'
          + '<button type="button" class="gs-btn gs-small pnt-press" data-press hidden>Paint</button>'
          + '<div class="pp-bar"><p class="pp-say" role="status" aria-live="polite"></p><p class="pp-score" data-score hidden></p></div>'
          + '<div data-start-host></div></div>';
        root = mount.querySelector('[data-pp]');
        easelEl = mount.querySelector('.pp-easel');
        potsEl = mount.querySelector('.pp-pots');
        visitorEl = mount.querySelector('.pp-visitor');
        btnEl = mount.querySelector('[data-press]');
        sayEl = mount.querySelector('.pp-say');
        scoreEl = mount.querySelector('[data-score]');
        startEl = mount.querySelector('[data-start-host]');
        mount.addEventListener('pointerdown', onPointer);
        mount.addEventListener('keydown', onKey);
        for (const ev of ['pointerover', 'pointerout']) potsEl.addEventListener(ev, onOver);
        score = createScoreSource(bus, { source: GAME, label: SCORE_LABEL, instance: ctx.instanceId || null, onShownChange: () => render() });
        tones = createGameTones({ audio: ctx.audio || null, audioId: `${GAME}:${ctx.instanceId || 'x'}`, volume: 0.5,
          ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext } : {}) });
        const apply = (s = {}) => {
          const next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          if (s.ownScore !== undefined) next.ownScore = s.ownScore;
          if (s.stats && typeof s.stats === 'object') ({ finished } = keepStats({ finished }, s.stats));   // whenever the row arrives
          cfg = next;
        };
        const saved = state?.get?.() || {};
        apply(saved);
        newPicture(0);
        // the picture left half painted last time comes back as it was, if it still fits
        const bringBack = (p) => {
          if (!p || !Number.isInteger(p.pic) || !PICTURES[p.pic]) return;
          newPicture(p.pic);
          if (Array.isArray(p.fills) && p.fills.length === fills.length) fills = p.fills.map((x) => (DEFAULT_PALETTE.some((c) => c.id === x) ? x : null));
        };
        bringBack(saved.picture);
        // ...also when the row arrives after the game opened, unless somebody has begun painting
        state?.subscribe?.((s) => { apply(s || {}); if (!started) bringBack(s?.picture); syncAudio(); render(); ensureLoop(); });
        bus.subscribe(`${GAME}/press`, () => press());
        bus.subscribe(`${GAME}/next`, () => moveBy(1));
        bus.subscribe(`${GAME}/prev`, () => moveBy(-1));
        bus.subscribe(`${GAME}/back`, () => (paused ? resume() : pause()));
        bus.subscribe(`${GAME}/pause`, () => pause());
        bus.subscribe(`${GAME}/resume`, () => resume());
        if (shouldAutostart(state?.get?.() || {}, { fallback: DEFAULTS.autostart, alone: panelAlone(ctx) })) {
          started = true; idle = true; line = 'Press to paint.';
        } else plays.pause();
        render();
      },
      onResize() { render(); },
      onHide() { hidden = true; if (started && !paused) plays.pause(); stopLoop(); syncAudio(); try { state?.flush?.(); } catch { /* nothing */ } },
      onShow() { hidden = false; syncAudio(); render(); ensureLoop(); },
      destroy() {
        dead = true; stopLoop();
        mount.removeEventListener('pointerdown', onPointer);
        mount.removeEventListener('keydown', onKey);
        try { plays.destroy(); } catch { /* gone */ }
        try { tones?.destroy(); } catch { /* gone */ } tones = null;
        try { score?.destroy(); } catch { /* gone */ } score = null;
      },
    };
  },
);
