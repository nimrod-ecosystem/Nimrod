// modules/quilt.js — PATCHWORK QUILT: FABRICS LIGHT UP ONE AFTER ANOTHER; ONE PRESS SEWS THE LIT ONE INTO THE NEXT
// SQUARE (AI game jam, row 2.767, 2026-12-24; Lantern's entry).
//
// Made from templates/one_button_game.js, and it keeps that file's house rules (one press, any input; it waits for Start
// saying nothing; no sound before the first press, and only through the audio bus; it comes to rest when nobody plays;
// nothing blocks; every number a person might want different is a setting; theme roles only in the CSS).
//
// *** THE GAME. *** A small pattern card shows a quilt. Below it, the fabrics take turns to light up, one at a time. One
// press sews the lit fabric into the next empty square of your quilt. If it is the fabric the card shows there, it is
// sewn; if not, nothing happens to the quilt ("Not that one. Nothing lost.") and the fabrics carry on going round. After
// a few tries on one square the right fabric gets a dotted ring (a hint; how soon is a setting, including "never" and
// "always"). A finished quilt is shown off for a moment, then a new card comes; a press skips the moment.
// "Sew anything" mode has no card: every press sews, for somebody who just wants to make a quilt.
//
// *** THE LIGHT IS FOR SOMEBODY WHO SCANS (`lightMoves`, ../walk_light.js). *** Without it, touch or click a fabric to sew it; the
// arrow keys (or next and prev) show the light and move it, and Enter sews the lit one.
//
// *** WHY THIS ONE, FOR THESE THREE PLAYERS. ***
//   * No time pressure: the lit fabric waits as long as the setting says (up to 20 seconds) and the fabrics go round
//     again, forever. Missing a fabric only means waiting for it to come back.
//   * Being wrong costs nothing, and the hint means nobody gets stuck.
//   * A kid can play it as "find the match"; a grown-up who likes games can set a big quilt, five fabrics and a short
//     wait, and play it fast.
//   * Fabrics differ by their PATTERN (plain, stripes, spots, checks, zigzag) as well as their colour, so it works in
//     every theme and for somebody who cannot tell two colours apart. Every fabric has a name, said in the status line.
//
// *** REDUCED MOTION. *** Nothing glides: the light jumps from one fabric to the next, and the finished quilt does not
// move. So there is no motion setting; there is nothing smooth to turn off.
//
// What I checked existed first (rule 10): `web/server/register.py --find quilt` and `--find patchwork` found nothing;
// `stackline.js` (a stacking timing game) is why my first idea, a stacking one, was dropped.

import { registerModule } from '../module.js';
import { keepStats } from '../kept_stats.js';
import { scanField, whenScanning } from '../walk_light.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { createGameTones } from '../game_tones.js';
import { autostartFields, shouldAutostart, panelAlone, createPlayWatch, START_VOICE, START_LINES,
  ensureStartStyle, startOverlayHtml } from '../game_start.js';

export const GAME = 'quilt';
export const TITLE = 'Patchwork Quilt';
export const SCORE_LABEL = 'Patchwork Quilt: squares sewn';

export const VERBS = Object.freeze({
  select: `${GAME}/press`, next: `${GAME}/next`, prev: `${GAME}/prev`, down: `${GAME}/press`, launch: `${GAME}/press`,
  back: `${GAME}/back`, pause: `${GAME}/pause`, play: `${GAME}/resume`,
});
export const VOICE = Object.freeze({ now: 'select', press: 'select', sew: 'select', pause: 'pause', resume: 'play', ...START_VOICE });

// The five fabrics, in the order they light up. The names are what the status line says.
export const FABRICS = Object.freeze(['Plain', 'Stripes', 'Spots', 'Checks', 'Zigzag']);

export const DEFAULTS = Object.freeze({
  autostart: false,
  autostartAlone: 'same',
  mode: 'copy',
  lightMoves: 'auto',
  litMs: 3000,
  size: 3,
  fabrics: 3,
  hintAfter: 2,
  restMs: 6000,
  idleMs: 60000,
  sounds: true,
});

const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'Squares sewn and quilts finished. A Scoreboard on the same screen can show it instead.' }),
  ...autostartFields({ on: false }),
  { key: 'mode', label: 'What to sew', kind: 'choice', default: DEFAULTS.mode, level: 'essential',
    options: [{ value: 'copy', label: 'Copy the pattern card' }, { value: 'free', label: 'Sew anything (no card, every press sews)' }] },
  scanField({ key: 'lightMoves', label: 'The fabrics light up in turn', on: 'Yes: a press sews the lit one',
    off: 'No: touch a fabric, or move the light with the arrow keys', level: 'essential' }),
  { key: 'litMs', label: 'How long each fabric stays lit', kind: 'number', default: DEFAULTS.litMs,
    min: 1000, max: 20000, step: 500, displayScale: 1000, unit: 'seconds', level: 'essential',
    note: 'Longer is easier. A fabric you miss comes round again.' },
  { key: 'size', label: 'How big the quilt is', kind: 'choice', default: DEFAULTS.size, level: 'standard',
    options: [{ value: 2, label: '2 by 2 (4 squares)' }, { value: 3, label: '3 by 3 (9 squares)' }, { value: 4, label: '4 by 4 (16 squares)' }] },
  { key: 'fabrics', label: 'How many fabrics', kind: 'choice', default: DEFAULTS.fabrics, level: 'standard',
    options: [{ value: 2, label: '2' }, { value: 3, label: '3' }, { value: 4, label: '4' }, { value: 5, label: '5' }] },
  { key: 'hintAfter', label: 'Show the right fabric', kind: 'choice', default: DEFAULTS.hintAfter, level: 'standard',
    options: [{ value: 0, label: 'Always' }, { value: 1, label: 'After 1 wrong try' }, { value: 2, label: 'After 2 wrong tries' },
      { value: 3, label: 'After 3 wrong tries' }, { value: -1, label: 'Never' }] },
  { key: 'restMs', label: 'How long a finished quilt is shown', kind: 'number', default: DEFAULTS.restMs,
    min: 2000, max: 30000, step: 1000, displayScale: 1000, unit: 'seconds', level: 'advanced', note: 'A press skips it.' },
  { key: 'idleMs', label: 'Stops by itself when nobody has pressed for', kind: 'number', default: DEFAULTS.idleMs,
    min: 15000, max: 600000, step: 15000, displayScale: 1000, unit: 'seconds', level: 'advanced' },
  { key: 'sounds', label: 'Sounds', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off' },
];

// ---- the rules: plain functions, no DOM, so a suite can read them ----------------------------------------------
const clampInt = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
/** A pattern card: size*size squares, each a fabric 0..kinds-1. Uses at least two fabrics when it can. */
export function makeQuilt(rand, size, kinds) {
  const n = clampInt(size, 2, 4, 3) ** 2;
  const k = clampInt(kinds, 2, FABRICS.length, 3);
  const out = Array.from({ length: n }, () => Math.min(k - 1, Math.floor(rand() * k)));
  if (out.every((f) => f === out[0])) out[n - 1] = (out[0] + 1) % k;   // never a card of one fabric only
  return out;
}
/** Does a press of fabric `picked` sew into a square that wants `want`? In "free" mode every fabric does. */
export function sews(mode, want, picked) { return mode === 'free' || want === picked; }
/** The next fabric to light, going round `kinds` fabrics. */
export function nextLit(lit, kinds) { return (lit + 1) % Math.max(1, kinds); }
/** Is the hint showing, after `tries` wrong tries on this square? (hintAfter -1 is never, 0 is always.) */
export function hinting(hintAfter, tries) { return hintAfter >= 0 && tries >= hintAfter; }

const STYLE_ID = 'quilt-style';
const CSS = `
.qlt{position:relative;height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto auto auto;gap:.4rem;padding:.5rem;
  color:var(--text);font-family:var(--font);outline:none;container-type:size}
.qlt:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.qlt [hidden]{display:none !important}
.qlt > [data-start-host]{display:contents}
.qlt svg{width:100%;height:100%;min-height:0;cursor:pointer;touch-action:none}
.qlt .qlt-swatches{height:clamp(44px,15cqh,110px)}
.qlt .q-bg{fill:var(--surface)}
.qlt .q-a{fill:var(--accent)}
.qlt .q-t{fill:var(--text-strong, var(--text))}
.qlt .q-zz{fill:none;stroke:var(--accent);stroke-width:1.3}
.qlt .q-empty{fill:none;stroke:var(--border);stroke-width:.8;stroke-dasharray:2 1.5}
.qlt .q-edge{fill:none;stroke:var(--border);stroke-width:.6}
.qlt .q-next{fill:none;stroke:var(--text-strong, var(--text));stroke-width:1.6}
.qlt .q-done{fill:none;stroke:var(--accent);stroke-width:2.2;stroke-dasharray:3 2}
.qlt-swatches [data-fabric]{cursor:pointer}
.qlt-swatches .q-edge,.qlt-swatches .q-hint,.qlt-swatches .q-lit{pointer-events:none}
.qlt .q-lit{fill:none;stroke:var(--text-strong, var(--text));stroke-width:2.4}
.qlt .q-hint{fill:none;stroke:var(--accent);stroke-width:1.6;stroke-dasharray:1.5 1.5}
.qlt .q-label{fill:var(--text);font:600 5px var(--font)}
.qlt-btn{justify-self:center}
.qlt-bar{display:flex;flex-wrap:wrap;gap:.2rem 1.2rem;align-items:baseline;justify-content:center;min-height:2.2em}
.qlt-say{margin:0;font-size:clamp(15px,2.4vmin,28px);font-weight:600;color:var(--text-strong, var(--text))}
.qlt-score{margin:0;font-size:clamp(14px,2.1vmin,24px);color:var(--text)}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

// The five fabric patterns, each a 6x6 tile in theme roles only.
function patternDefs(uid) {
  const tile = (i, body) => `<pattern id="${uid}-f${i}" width="6" height="6" patternUnits="userSpaceOnUse">${body}</pattern>`;
  return '<defs>'
    + tile(0, '<rect class="q-a" width="6" height="6"/>')
    + tile(1, '<rect class="q-bg" width="6" height="6"/><rect class="q-t" width="6" height="2"/>')
    + tile(2, '<rect class="q-bg" width="6" height="6"/><circle class="q-a" cx="3" cy="3" r="1.4"/>')
    + tile(3, '<rect class="q-bg" width="6" height="6"/><rect class="q-t" width="3" height="3"/><rect class="q-t" x="3" y="3" width="3" height="3"/>')
    + tile(4, '<rect class="q-bg" width="6" height="6"/><polyline class="q-zz" points="0,4.5 1.5,1.5 3,4.5 4.5,1.5 6,4.5"/>')
    + '</defs>';
}
const fill = (uid, f) => `url(#${uid}-f${f})`;

let uidCount = 0;

registerModule(
  { type: GAME, title: TITLE, core: 'new', routesSound: true,
    description: 'Sew a quilt, one fabric at a time. One switch can play. Copy the pattern card, or sew anything.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: VOICE },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    const clock = ctx.clock || {
      now: () => performance.now(),
      request: (cb) => requestAnimationFrame(cb),
      cancel: (h) => cancelAnimationFrame(h),
    };
    const uid = `qlt${++uidCount}-${String(ctx.instanceId || 'x').replace(/[^A-Za-z0-9_-]/g, '')}`;

    let cfg = { ...DEFAULTS };
    let started = false, paused = false, idle = true, armed = false, dead = false, hidden = false;
    let card = [], sewn = [], pos = 0, lit = 0, litAcc = 0, tries = 0, restLeft = 0, quietMs = 0;
    let squares = 0, quilts = 0, misses = 0, line = '';
    let loop = null, last = null;
    let root = null, mainEl = null, swEl = null, sayEl = null, scoreEl = null, btnEl = null, startEl = null;
    let score = null, tones = null;
    let hand = false;                                // the light is being moved by hand (keys, or two switches)
    const scans = () => whenScanning(ctx, cfg.lightMoves);
    const lightOn = () => hand || scans();
    const plays = createPlayWatch(bus, ctx);
    const kinds = () => clampInt(cfg.fabrics, 2, FABRICS.length, DEFAULTS.fabrics);
    const size = () => clampInt(cfg.size, 2, 4, DEFAULTS.size);
    const resting = () => restLeft > 0;

    function sound(freq, ms) { if (cfg.sounds && armed && tones) tones.tone(freq, ms, { type: 'triangle', level: 0.6 }); }
    function syncAudio() { tones?.setActive(!dead && !hidden && armed && started && !paused && !idle && !!cfg.sounds); }

    function newQuilt() {
      card = makeQuilt(rand, size(), kinds());
      sewn = Array(card.length).fill(null);
      pos = 0; lit = 0; litAcc = 0; tries = 0; restLeft = 0;
    }
    const prompt = () => (cfg.mode === 'free'
      ? (lightOn() ? `Press to sew ${FABRICS[lit]}.` : 'Press any fabric to sew it.')
      : `This square wants ${FABRICS[card[pos]]}. ${lightOn() ? 'Press when it lights up.' : 'Press that fabric.'}`);

    // ---- the loop runs only while something moves -----------------------------------------------------------------
    const moving = () => !dead && !hidden && started && !paused && !idle;
    function ensureLoop() { if (loop == null && moving()) { last = null; loop = clock.request(frame); } }
    function stopLoop() { if (loop != null) { try { clock.cancel(loop); } catch { /* gone */ } } loop = null; last = null; }
    function frame() {
      loop = null;
      const t = clock.now();
      const dt = last == null ? 0 : Math.min(250, t - last);
      last = t;
      step(dt);
      if (moving()) loop = clock.request(frame); else last = null;
    }
    function step(dt) {
      if (!moving()) return;
      if (resting()) {
        restLeft -= dt;
        if (restLeft <= 0) { newQuilt(); line = cfg.mode === 'free' ? 'A new quilt. Sew anything you like.' : 'A new pattern card. ' + prompt(); }
        render();
        return;
      }
      quietMs += dt;
      if (quietMs >= cfg.idleMs) { idle = true; line = 'Press to play.'; plays.rest(); syncAudio(); render(); return; }
      litAcc += dt;
      const each = Math.max(1000, Number(cfg.litMs) || DEFAULTS.litMs);
      let moved = false;
      while (litAcc >= each) { litAcc -= each; if (!scans()) { litAcc = 0; break; } lit = nextLit(lit, kinds()); moved = true; }
      if (moved && cfg.mode === 'free') line = prompt();
      if (moved) render();
    }

    // ---- every press comes here: Start, then waking, then the game itself --------------------------------------
    function press(fabric = null) {
      if (dead) return;
      if (idle && started && !paused && fabric != null) idle = false;      // chosen on purpose: it wakes and sews
      if (!armed) { armed = true; tones?.resume?.(); }
      plays.active();
      if (!started) { started = true; idle = false; quietMs = 0; line = prompt(); }
      else if (paused) { paused = false; idle = false; quietMs = 0; line = prompt(); }
      else if (idle) { idle = false; quietMs = 0; line = prompt(); }      // a wake is only a wake
      else if (resting()) { quietMs = 0; newQuilt(); line = prompt(); }    // a press skips the finished quilt
      else if (fabric == null && !lightOn()) { hand = true; quietMs = 0; line = prompt(); }      // nothing is lit yet: the first press shows the light
      else {
        quietMs = 0;
        if (fabric != null) { lit = fabric; litAcc = 0; }
        if (sews(cfg.mode, card[pos], lit)) {
          sewn[pos] = lit; pos++; squares++; tries = 0;
          if (pos >= card.length) {
            quilts++; restLeft = Math.max(2000, Number(cfg.restMs) || DEFAULTS.restMs);
            line = 'The quilt is finished!'; sound(523, 140); sound(784, 260);
          } else { line = `${FABRICS[sewn[pos - 1]]}, sewn. ` + prompt(); sound(660, 140); }
        } else {
          misses++; tries++;
          line = `That was ${FABRICS[lit]}. Not that one. Nothing lost.`; sound(247, 110);
        }
        save();
      }
      syncAudio(); render(); ensureLoop();
    }
    /** next / prev: with the light moving by itself, a press; by hand, they move it. */
    function moveBy(d) {
      if (dead) return;
      if (scans() || !started || paused || idle || resting()) { press(); return; }
      if (hand) lit = (lit + d + kinds()) % kinds(); else hand = true;
      quietMs = 0; line = prompt(); plays.active(); render(); ensureLoop();
    }
    function pause() { if (dead || !started || paused) return; paused = true; line = 'Paused. Press to go on.'; plays.pause(); stopLoop(); syncAudio(); render(); }
    function resume() { if (paused || !started) press(); }
    function save() { try { state?.set?.({ stats: { squares, quilts, misses } }); } catch (err) { console.error(`${GAME}: save`, err); } }

    // ---- drawing --------------------------------------------------------------------------------------------------
    function quiltSvg(x, y, w, cells, { next = -1, done = false } = {}) {
      const n = size(), c = w / n;
      let s = '';
      cells.forEach((f, i) => {
        const cx = x + (i % n) * c, cy = y + Math.floor(i / n) * c;
        s += f == null
          ? `<rect class="q-empty" x="${cx + 0.6}" y="${cy + 0.6}" width="${c - 1.2}" height="${c - 1.2}"/>`
          : `<rect x="${cx}" y="${cy}" width="${c}" height="${c}" fill="${fill(uid, f)}"/><rect class="q-edge" x="${cx}" y="${cy}" width="${c}" height="${c}"/>`;
        if (i === next) s += `<rect class="q-next" x="${cx + 0.8}" y="${cy + 0.8}" width="${c - 1.6}" height="${c - 1.6}" data-next/>`;
      });
      if (done) s += `<rect class="q-done" x="${x - 2}" y="${y - 2}" width="${w + 4}" height="${w + 4}" data-done/>`;
      return s;
    }
    function render() {
      if (dead || !root) return;
      const free = cfg.mode === 'free';
      if (mainEl) {
        let s = patternDefs(uid);
        if (free) s += quiltSvg(35, 8, 80, sewn, { next: resting() ? -1 : pos, done: resting() });
        else {
          s += `<text class="q-label" x="5" y="24">Pattern card</text>` + quiltSvg(5, 27, 40, card, {});
          s += quiltSvg(56, 8, 84, sewn, { next: resting() ? -1 : pos, done: resting() });
        }
        mainEl.innerHTML = s;
      }
      if (swEl) {
        const k = kinds();
        swEl.setAttribute('viewBox', `0 0 ${k * 24} 24`);
        let s = '';   // the fabrics' patterns are defined once, in the quilt's picture above
        const hint = !free && !resting() && hinting(Number(cfg.hintAfter), tries);
        for (let i = 0; i < k; i++) {
          s += `<rect x="${i * 24 + 3}" y="3" width="18" height="18" fill="${fill(uid, i)}" data-fabric="${i}"/><rect class="q-edge" x="${i * 24 + 3}" y="3" width="18" height="18"/>`;
          if (hint && i === card[pos]) s += `<rect class="q-hint" x="${i * 24 + 1}" y="1" width="22" height="22" rx="2" data-hint/>`;
          if (started && !idle && !paused && !resting() && lightOn() && i === lit) s += `<rect class="q-lit" x="${i * 24 + 1.5}" y="1.5" width="21" height="21" rx="2" data-lit/>`;
        }
        swEl.innerHTML = s;
        swEl.setAttribute('aria-label', `Fabrics: ${FABRICS.slice(0, k).join(', ')}${lightOn() ? `. Lit now: ${FABRICS[lit]}` : ''}.`);
      }
      if (startEl) { startEl.hidden = started; if (!started && !startEl.firstChild) startEl.innerHTML = startOverlayHtml({ note: false }); }
      if (btnEl) btnEl.hidden = !started || !(resting() || lightOn());
      const words = started ? line : START_LINES.still;
      if (sayEl && sayEl.textContent !== words) sayEl.textContent = words;
      const own = started && showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
      if (scoreEl) { const txt = own ? `Squares: ${squares} · Quilts: ${quilts}` : ''; if (scoreEl.textContent !== txt) scoreEl.textContent = txt; scoreEl.hidden = !txt; }
      try { score?.set(squares, { detail: `Quilts: ${quilts}` }); } catch (err) { console.error(`${GAME}: score`, err); }
    }

    const onPointer = (e) => { if (dead || !mount.contains(e.target)) return; e.preventDefault(); try { root?.focus?.({ preventScroll: true }); } catch { /* not focusable */ }
      const one = e.target?.closest?.('[data-fabric]');
      if (one && !scans()) { hand = false; press(Number(one.dataset.fabric)); return; }
      // Without the light, a click on nothing in particular sews nothing.
      if (!scans() && started && !paused && !idle && !resting() && !e.target?.closest?.('[data-press]')) { quietMs = 0; return; }
      press();
    };
    const onKey = (e) => {
      if (dead || e.repeat) return;
      if (e.key === 'Escape' && started) { e.preventDefault(); e.stopPropagation(); pause(); return; }
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !scans()) { e.preventDefault(); e.stopPropagation(); moveBy(e.key === 'ArrowRight' ? 1 : -1); return; }
      if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); press(); }
    };

    return {
      __probe: () => ({ stats: { squares, quilts, misses }, started, paused, idle, armed, squares, quilts, misses, pos, lit, hand, tries, card: [...card], sewn: [...sewn],
        resting: resting(), restLeft, quietMs, looping: loop != null, cfg: { ...cfg }, playing: plays.playing() }),
      __step: (dt) => step(dt),
      init() {
        const doc = mount.ownerDocument || document;
        ensureStartStyle(doc);
        ensureStyle(doc);
        mount.innerHTML = `<div class="qlt gs-host" data-qlt tabindex="0" aria-label="${TITLE}">`
          + '<svg class="qlt-main" data-main viewBox="0 0 150 100" role="img" aria-label="The pattern card and the quilt being sewn"></svg>'
          + '<svg class="qlt-swatches" data-swatches viewBox="0 0 72 24" role="img"></svg>'
          + '<button type="button" class="gs-btn gs-small qlt-btn" data-press hidden>Sew</button>'
          + '<div class="qlt-bar"><p class="qlt-say" role="status" aria-live="polite"></p><p class="qlt-score" data-score hidden></p></div>'
          + '<div data-start-host></div></div>';
        root = mount.querySelector('[data-qlt]');
        mainEl = mount.querySelector('[data-main]');
        swEl = mount.querySelector('[data-swatches]');
        btnEl = mount.querySelector('[data-press]');
        sayEl = mount.querySelector('.qlt-say');
        scoreEl = mount.querySelector('[data-score]');
        startEl = mount.querySelector('[data-start-host]');
        mount.addEventListener('pointerdown', onPointer);
        mount.addEventListener('keydown', onKey);

        score = createScoreSource(bus, { source: GAME, label: SCORE_LABEL, instance: ctx.instanceId || null, onShownChange: () => render() });
        tones = createGameTones({ audio: ctx.audio || null, audioId: `${GAME}:${ctx.instanceId || 'x'}`, volume: 0.5,
          ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext } : {}) });

        const apply = (s = {}) => {
          const next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          if (s.ownScore !== undefined) next.ownScore = s.ownScore;
          if (s.stats && typeof s.stats === 'object') ({ squares, quilts, misses } = keepStats({ squares, quilts, misses }, s.stats));   // whenever the row arrives
          const remake = Number(next.size) !== Number(cfg.size) || Number(next.fabrics) !== Number(cfg.fabrics);
          cfg = next;
          if (remake && card.length) { newQuilt(); if (started) line = prompt(); }   // a new size or set of fabrics: a fresh card
          if (lit >= kinds()) lit = 0;
        };
        const saved = state?.get?.() || {};
        apply(saved);
        newQuilt();
        state?.subscribe?.((s) => { apply(s || {}); syncAudio(); render(); ensureLoop(); });

        bus.subscribe(`${GAME}/press`, () => press());
        bus.subscribe(`${GAME}/next`, () => moveBy(1));
        bus.subscribe(`${GAME}/prev`, () => moveBy(-1));
        bus.subscribe(`${GAME}/back`, () => (paused ? resume() : pause()));
        bus.subscribe(`${GAME}/pause`, () => pause());
        bus.subscribe(`${GAME}/resume`, () => resume());

        if (shouldAutostart(state?.get?.() || {}, { fallback: DEFAULTS.autostart, alone: panelAlone(ctx) })) {
          started = true; idle = true; line = 'Press to play.';
        } else plays.pause();
        render();
      },
      onResize() { render(); },
      onHide() { hidden = true; if (started && !paused) plays.pause(); stopLoop(); syncAudio(); try { state?.flush?.(); } catch { /* nothing */ } },
      onShow() { hidden = false; syncAudio(); render(); ensureLoop(); },
      destroy() {
        dead = true;
        stopLoop();
        mount.removeEventListener('pointerdown', onPointer);
        mount.removeEventListener('keydown', onKey);
        try { plays.destroy(); } catch { /* gone */ }
        try { tones?.destroy(); } catch { /* gone */ } tones = null;
        try { score?.destroy(); } catch { /* gone */ } score = null;
      },
    };
  },
);
