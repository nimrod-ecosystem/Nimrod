// modules/card_box.js — THE CARD BOX: a one-button word game for the AI game jam (row 2.767, made by Footnote).
//
// A word card waits on top of a card box. A light steps along the drawers ("A to H", "I to Q", "R to Z"); one press files
// the card in the lit drawer. The right drawer takes it and gives it a number, like a footnote. A wrong drawer only hands
// the card back and says where it goes: nothing is lost. When the box is full, it shows every word filed, numbered.
//
// Started from templates/one_button_game.js (its house rules hold here and are kept below). Checked first with
// `register.py --find card`, `--find alphabet` and `--find sort` (2026-12-24): educational.js has a gentle alphabet, card_deck.js
// and playing_cards.js are playing cards, and nothing files words into alphabet drawers. So this is new, and small.
//
// *** THE HOUSE RULES (from the template). ***
//   * ONE PRESS, ANY INPUT: a switch's select (or next, down, launch: VERBS), Enter or Down with the panel focused, a click or
//     touch anywhere on it, and the Press button. A touch ON a drawer files the card there (a second way to play, a setting).
//   * IT WAITS FOR START, SAYING NOTHING (game_start.js). Any press starts it.
//   * NO SOUND BEFORE THE FIRST PRESS, and every sound goes through the screen's audio bus (game_tones.js).
//   * A GAME NOBODY IS PLAYING COMES TO REST: `idleMs` with no press and the light stops. The next press only wakes it.
//   * NOTHING BLOCKS. Pausing is the shell's; a paused or waiting game is a still picture.
//   * THE LIGHT IS FOR SOMEBODY WHO SCANS (`lightMoves`, ../walk_light.js). Without it, touch or click a drawer; the arrow keys (or
//     next and prev) show a light and move it, and Enter files the card there.
//   * NO TIME PRESSURE: the light waits as long as `stepMs` says on each drawer (up to 15 seconds), and it keeps going round
//     until the person is ready. Being wrong costs nothing: no points are taken and the card stays.
//   * REDUCED MOTION: the card does not slide into its drawer; it is simply filed. The light only ever steps.
//   * EVERY NUMBER A PERSON MIGHT WANT DIFFERENT IS A SETTING, declared as data, durations in ms with keys ending "Ms".
//   * THEME ROLES ONLY in the CSS, so every theme and its contrast checks apply.
//   * A MODULE TALKS TO THE WORLD ONLY THROUGH ctx.
//
// THE WORDS are this file's own, everyday things and animals: no names of people, no brands, nothing about health.

import { registerModule } from '../module.js';
import { keepStats } from '../kept_stats.js';
import { scanField, whenScanning } from '../walk_light.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { createGameTones } from '../game_tones.js';
import { autostartFields, shouldAutostart, panelAlone, createPlayWatch, START_VOICE, START_LINES,
  ensureStartStyle, startOverlayHtml } from '../game_start.js';
import { esc } from '../quiz_flow.js';

export const GAME = 'card_box';
export const TITLE = 'The Card Box';
export const SCORE_LABEL = 'The Card Box: cards filed';

export const VERBS = Object.freeze({
  select: `${GAME}/press`, next: `${GAME}/next`, prev: `${GAME}/prev`, down: `${GAME}/press`, launch: `${GAME}/press`,
  back: `${GAME}/back`, pause: `${GAME}/pause`, play: `${GAME}/resume`,
});
export const VOICE = Object.freeze({ now: 'select', press: 'select', file: 'select', pause: 'pause', resume: 'play', ...START_VOICE });

export const WORDS = Object.freeze({
  everyday: Object.freeze(['apple', 'anchor', 'basket', 'bridge', 'button', 'candle', 'cloud', 'coat', 'daisy', 'door', 'drum',
    'egg', 'engine', 'feather', 'fence', 'flag', 'garden', 'glove', 'guitar', 'hat', 'honey', 'island', 'ink', 'jacket', 'jam',
    'kettle', 'kite', 'key', 'ladder', 'lamp', 'leaf', 'map', 'mitten', 'moon', 'nest', 'net', 'ocean', 'orange', 'paper',
    'pencil', 'piano', 'quilt', 'queen', 'rain', 'ribbon', 'river', 'sock', 'spoon', 'star', 'table', 'teapot', 'train',
    'umbrella', 'van', 'violin', 'wagon', 'window', 'wool', 'xylophone', 'yarn', 'yogurt', 'zipper', 'zero']),
  animals: Object.freeze(['ant', 'bear', 'bee', 'camel', 'cat', 'deer', 'dog', 'duck', 'eagle', 'elk', 'fox', 'frog', 'goat',
    'goose', 'hen', 'horse', 'ibis', 'iguana', 'jay', 'koala', 'lamb', 'lion', 'mole', 'moose', 'newt', 'otter', 'owl', 'panda',
    'pig', 'quail', 'rabbit', 'robin', 'seal', 'sheep', 'swan', 'tiger', 'toad', 'urchin', 'vole', 'walrus', 'whale', 'wren',
    'yak', 'zebra']),
});

export const DEFAULTS = Object.freeze({
  autostart: false,
  autostartAlone: 'same',
  drawers: 3,
  lightMoves: 'auto',
  stepMs: 2500,
  cardsPerBox: 10,
  help: 'after_miss',
  words: 'mixed',
  tapDrawer: true,
  idleMs: 60000,
  motion: 'auto',
  sounds: true,
});

const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'Cards filed in this game. A Scoreboard on the same screen can show it instead.' }),
  ...autostartFields({ on: false }),
  scanField({ key: 'lightMoves', label: 'The light steps along the drawers by itself', on: 'Yes: a press files the card in the lit one',
    off: 'No: touch a drawer, or move the light with the arrow keys', level: 'essential' }),
  { key: 'stepMs', label: 'How long the light stays on each drawer', kind: 'number', default: DEFAULTS.stepMs,
    min: 800, max: 15000, step: 250, displayScale: 1000, unit: 'seconds', level: 'essential',
    note: 'Longer is easier. The light keeps going round until you press, so there is never a hurry.' },
  { key: 'drawers', label: 'How many drawers', kind: 'choice', default: DEFAULTS.drawers, level: 'essential',
    options: [{ value: 2, label: '2 (A to M, N to Z)' }, { value: 3, label: '3' }, { value: 4, label: '4' },
      { value: 5, label: '5' }, { value: 6, label: '6 (hardest)' }] },
  { key: 'help', label: 'Show which drawer is right', kind: 'choice', default: DEFAULTS.help, level: 'standard',
    options: [{ value: 'always', label: 'Always (no mistakes to make)' }, { value: 'after_miss', label: 'After a wrong drawer' },
      { value: 'never', label: 'Never' }] },
  { key: 'cardsPerBox', label: 'Cards in a box', kind: 'number', default: DEFAULTS.cardsPerBox,
    min: 3, max: 30, step: 1, level: 'standard' },
  { key: 'words', label: 'Which words', kind: 'choice', default: DEFAULTS.words, level: 'standard',
    options: [{ value: 'mixed', label: 'Everything' }, { value: 'everyday', label: 'Everyday things' },
      { value: 'animals', label: 'Animals' }] },
  { key: 'tapDrawer', label: 'A touch on a drawer files the card there', default: DEFAULTS.tapDrawer, level: 'standard',
    onLabel: 'On', offLabel: 'Off (any touch is the one press)' },
  { key: 'idleMs', label: 'Stops by itself when nobody has pressed for', kind: 'number', default: DEFAULTS.idleMs,
    min: 15000, max: 600000, step: 15000, displayScale: 1000, unit: 'seconds', level: 'advanced' },
  { key: 'motion', label: 'How a card goes into its drawer', kind: 'choice', default: 'auto', level: 'standard',
    options: [{ value: 'auto', label: 'As the screen says (no sliding if it asks for less motion)' },
      { value: 'smooth', label: 'It slides in' }, { value: 'still', label: 'It is simply filed' }] },
  { key: 'sounds', label: 'Sounds', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off' },
];

// ---- the rules: plain functions, no DOM, so a suite can read them ----------------------------------------------
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** The drawers for `n`: the alphabet cut into `n` runs in order, as even as they can be. */
export function drawerRanges(n) {
  const k = Math.max(2, Math.min(6, Math.round(Number(n) || DEFAULTS.drawers)));
  const out = [];
  for (let i = 0; i < k; i++) {
    const a = Math.round((26 * i) / k), b = Math.round((26 * (i + 1)) / k) - 1;
    out.push({ from: LETTERS[a], to: LETTERS[b], label: `${LETTERS[a]} to ${LETTERS[b]}`, short: `${LETTERS[a]}–${LETTERS[b]}` });
  }
  return out;
}
/** Which drawer a word goes in (by its first letter). */
export function drawerFor(word, ranges) {
  const c = String(word || '').trim().charAt(0).toUpperCase();
  return ranges.findIndex((r) => c >= r.from && c <= r.to);
}
/** The words for a setting, each once. */
export function wordsFor(which) {
  const list = which === 'everyday' ? WORDS.everyday : which === 'animals' ? WORDS.animals : [...WORDS.everyday, ...WORDS.animals];
  return [...new Set(list)];
}
/** A box of `count` different words, shuffled by `rand`. */
export function dealBox(rand, which, count) {
  const pool = wordsFor(which);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, Math.max(1, Math.min(pool.length, Math.round(Number(count) || DEFAULTS.cardsPerBox))));
}
const SUP = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];
/** A number written as a footnote mark: 12 -> ¹². */
export const footMark = (n) => String(n).split('').map((d) => SUP[Number(d)] || d).join('');

const STYLE_ID = 'card-box-style';
const CSS = `
.cbx{position:relative;height:100%;display:grid;grid-template-rows:minmax(0,1.1fr) minmax(0,1fr) auto auto minmax(0,auto);gap:.45rem;
  padding:.5rem;color:var(--text);font-family:var(--font);outline:none;container-type:size;cursor:pointer;touch-action:manipulation}
.cbx:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.cbx [hidden]{display:none !important}
.cbx > [data-start-host]{display:contents}
.cbx-top{display:grid;place-items:center;min-height:0}
.cbx-card{position:relative;min-width:min(70%,16em);padding:.5em 1.2em;border-radius:10px;border:3px solid var(--border);
  background:var(--surface);color:var(--text-strong, var(--text));box-shadow:0 3px 0 var(--border);text-align:center;
  font:800 clamp(22px,7cqmin,64px)/1.15 var(--font);letter-spacing:.02em}
.cbx-card.cbx-go{transform:translateY(60%) scale(.6);opacity:0;transition:transform .45s ease-in,opacity .45s ease-in}
.cbx-drawers{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:.4rem;min-height:0;align-self:center;
  height:min(100%,13em);padding:.45rem;border:3px solid var(--border);border-radius:12px;background:var(--surface-alt, var(--surface))}
.cbx-drawer{display:grid;grid-template-rows:auto 1fr auto;place-items:center;border-radius:8px;border:3px solid var(--border);
  background:var(--surface);color:var(--text);padding:.3em .2em;min-height:0}
.cbx-drawer b{font:800 clamp(15px,4.4cqmin,40px)/1.1 var(--font);color:var(--text-strong, var(--text));
  padding:.05em .45em;border:2px solid currentColor;border-radius:4px}
.cbx-pull{width:38%;height:.45em;border-radius:99px;background:var(--border)}
.cbx-count{font-size:clamp(12px,2.6cqmin,22px)}
.cbx-drawer.cbx-lit{border-color:var(--accent);background:var(--accent);color:var(--on-accent, var(--bg));
  box-shadow:0 0 0 5px var(--scan-ring,var(--focus,var(--link)))}
.cbx-drawer.cbx-lit b{color:var(--on-accent, var(--bg))}
.cbx-drawer.cbx-lit .cbx-pull{background:var(--on-accent, var(--bg))}
.cbx-drawer.cbx-hint{border-style:dashed;border-color:var(--text-strong, var(--text))}
.cbx-btn{justify-self:center}
.cbx-bar{display:flex;flex-wrap:wrap;gap:.2rem 1.2rem;align-items:baseline;justify-content:center;min-height:2.2em}
.cbx-say{margin:0;font-size:clamp(15px,2.4vmin,28px);font-weight:600;color:var(--text-strong, var(--text));text-align:center}
.cbx-score{margin:0;font-size:clamp(14px,2.1vmin,24px);color:var(--text)}
.cbx-notes{margin:0;padding:.3em .6em .3em 2.2em;max-height:100%;overflow:auto;columns:2 9em;column-gap:1.5em;
  border-top:2px solid var(--border);font-size:clamp(13px,2cqmin,20px)}
.cbx-notes li{break-inside:avoid}
.cbx-notes:empty{display:none}
.cbx.cbx-full .cbx-notes{font-size:clamp(15px,2.8cqmin,26px)}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

registerModule(
  { type: GAME, title: TITLE, core: 'new', routesSound: true,
    description: 'A word card and a box of drawers. Put each card in the drawer it goes in. One switch can play.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: VOICE },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    const clock = ctx.clock || {
      now: () => performance.now(),
      request: (cb) => requestAnimationFrame(cb),
      cancel: (h) => cancelAnimationFrame(h),
    };
    const reducedMotion = () => {
      if (typeof ctx.reducedMotion === 'boolean') return ctx.reducedMotion;
      try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; }
    };

    let cfg = { ...DEFAULTS };
    let started = false, paused = false, idle = true, armed = false, dead = false, hidden = false, full = false;
    let ranges = drawerRanges(cfg.drawers);
    let deck = [], card = 0, lit = 0, litMs = 0, quietMs = 0, missedThis = false, line = '';
    let notes = [];                                  // this box: { n, word, label }
    let filed = 0, misses = 0, boxes = 0;            // totals, saved
    let loop = null, last = null;
    let root = null, cardEl = null, wordEl = null, drawersEl = null, sayEl = null, scoreEl = null,
      btnEl = null, notesEl = null, startEl = null;
    let score = null, tones = null;
    let hand = false;                                // the light is being moved by hand (keys, or two switches)
    const scans = () => whenScanning(ctx, cfg.lightMoves);
    const lightOn = () => hand || scans();
    const plays = createPlayWatch(bus, ctx);
    const slides = () => cfg.motion === 'smooth' || (cfg.motion === 'auto' && !reducedMotion());
    const word = () => deck[card] || '';
    const right = () => drawerFor(word(), ranges);
    const ask = () => (lightOn() ? 'Press when the light is on the right drawer.' : 'Press the drawer this word goes in.');

    function sound(freq, ms, level = 0.7) { if (cfg.sounds && armed && tones) tones.tone(freq, ms, { type: 'triangle', level }); }
    function syncAudio() { tones?.setActive(!dead && !hidden && armed && started && !paused && !idle && !!cfg.sounds); }

    const moving = () => !dead && !hidden && started && !paused && !idle && !full;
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
      litMs += dt;
      quietMs += dt;
      let moved = false;
      while (litMs >= cfg.stepMs) { litMs -= cfg.stepMs; if (!scans()) { litMs = 0; break; } lit = (lit + 1) % ranges.length; moved = true; }
      if (quietMs >= cfg.idleMs) { idle = true; line = 'Press to play.'; plays.rest(); syncAudio(); render(); return; }
      if (moved) render();
    }

    function newBox() {
      deck = dealBox(rand, cfg.words, cfg.cardsPerBox);
      card = 0; notes = []; full = false; lit = 0; litMs = 0; missedThis = false;
    }
    function nextCard() { card++; lit = 0; litMs = 0; missedThis = false; }

    function fileInto(i) {
      quietMs = 0;
      const want = right();
      if (i === want) {
        filed++;
        const n = notes.length + 1;
        notes.push({ n, word: word(), label: ranges[want].label });
        line = `${footMark(n)} ${word()}: filed under ${ranges[want].label}.`;
        sound(523, 110); sound(784, 160, 0.5);
        if (slides() && cardEl) { cardEl.classList.remove('cbx-go'); void cardEl.offsetWidth; cardEl.classList.add('cbx-go'); }
        if (n >= deck.length) { full = true; boxes++; line = `The box is full: ${n} cards, all in their places. Press for a new box.`; plays.rest(); }
        else nextCard();
      } else {
        misses++;
        missedThis = true;
        line = `Not this drawer. ${word()} goes in ${ranges[want].label}. Nothing lost.`;
        sound(330, 90, 0.35);
      }
      save();
    }

    function press() {
      if (dead) return;
      if (!armed) { armed = true; tones?.resume?.(); }
      plays.active();
      if (!started) { started = true; idle = false; quietMs = 0; line = ask(); }
      else if (paused) { paused = false; idle = false; quietMs = 0; line = ask(); }
      else if (idle) { idle = false; quietMs = 0; line = ask(); }
      else if (full) { newBox(); quietMs = 0; line = ask(); }
      else if (!lightOn()) { hand = true; quietMs = 0; line = ask(); }      // nothing is lit yet: the first press shows the light
      else fileInto(lit);
      syncAudio(); render(); ensureLoop();
    }
    function tapDrawer(i) {
      if (dead) return;
      if (idle && started && !paused && !scans()) idle = false;      // chosen on purpose: it wakes and files
      if (!started || paused || idle || full) { press(); return; }
      if (!armed) { armed = true; tones?.resume?.(); }
      plays.active();
      lit = i; litMs = 0;
      fileInto(i);
      syncAudio(); render(); ensureLoop();
    }
    /** next / prev: with the light moving by itself, a press; by hand, they move it. */
    function moveBy(d) {
      if (dead) return;
      if (scans() || !started || paused || idle || full) { press(); return; }
      if (hand) lit = (lit + d + ranges.length) % ranges.length; else { hand = true; line = ask(); }
      quietMs = 0; plays.active(); render(); ensureLoop();
    }
    function pause() { if (dead || !started || paused) return; paused = true; line = 'Paused. Press to go on.'; plays.pause(); stopLoop(); syncAudio(); render(); }
    function resume() { if (paused || !started) press(); }
    function save() { try { state?.set?.({ stats: { filed, misses, boxes } }); } catch (err) { console.error(`${GAME}: save`, err); } }

    function buildDrawers() {
      if (!drawersEl) return;
      drawersEl.innerHTML = ranges.map((r, i) => `<div class="cbx-drawer" data-i="${i}" role="button" aria-label="Drawer ${esc(r.label)}">`
        + `<b>${esc(r.short)}</b><span class="cbx-pull" aria-hidden="true"></span><span class="cbx-count" data-count></span></div>`).join('');
    }
    function render() {
      if (dead || !root) return;
      root.classList.toggle('cbx-full', full);
      const w = started && !full ? word() : (full ? 'All filed!' : TITLE);
      if (wordEl && wordEl.textContent !== w) { wordEl.textContent = w; cardEl?.classList.remove('cbx-go'); }
      const showHint = started && !full && (cfg.help === 'always' || (cfg.help === 'after_miss' && missedThis));
      const want = started && !full ? right() : -1;
      drawersEl?.querySelectorAll('[data-i]').forEach((el) => {
        const i = Number(el.dataset.i);
        el.classList.toggle('cbx-lit', started && !full && !idle && !paused && lightOn() && i === lit);
        el.classList.toggle('cbx-hint', showHint && i === want);
        const c = notes.filter((x) => x.label === ranges[i].label).length;
        const cEl = el.querySelector('[data-count]');
        const txt = c ? `${c} card${c === 1 ? '' : 's'}` : '';
        if (cEl && cEl.textContent !== txt) cEl.textContent = txt;
      });
      if (notesEl) {
        const html = notes.map((x) => `<li value="${x.n}">${esc(x.word)} <span>(${esc(x.label)})</span></li>`).join('');
        if (notesEl.dataset.html !== html) { notesEl.innerHTML = html; notesEl.dataset.html = html; }
      }
      // Once started, the Start overlay is emptied as well as hidden: while it holds its words (.gs-own), game_start.js keeps
      // every "-bar" of the game unseen, and this game's line of words is one.
      if (startEl) { startEl.hidden = started; if (!started && !startEl.firstChild) startEl.innerHTML = startOverlayHtml({ note: false }); else if (started && startEl.firstChild) startEl.innerHTML = ''; }
      if (btnEl) { btnEl.hidden = !started || !(full || lightOn()); btnEl.textContent = full ? 'New box' : 'File it'; }
      const words = started ? line : START_LINES.still;
      if (sayEl && sayEl.textContent !== words) sayEl.textContent = words;
      const own = started && showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
      if (scoreEl) { const txt = own ? `Filed: ${filed}` : ''; if (scoreEl.textContent !== txt) scoreEl.textContent = txt; scoreEl.hidden = !txt; }
      try { score?.set(filed, { detail: `Boxes filled: ${boxes}` }); } catch (err) { console.error(`${GAME}: score`, err); }
    }

    const onPointer = (e) => {
      if (dead || !mount.contains(e.target)) return;
      e.preventDefault();
      try { root?.focus?.({ preventScroll: true }); } catch { /* not focusable */ }
      const scan = scans();
      const d = (cfg.tapDrawer || !scan) && e.target?.closest?.('[data-i]');
      if (d && mount.contains(d)) { hand = false; tapDrawer(Number(d.dataset.i)); return; }
      // Without the light, a click on nothing in particular files nothing.
      if (!scan && started && !paused && !idle && !full && !e.target?.closest?.('[data-press]')) { quietMs = 0; return; }
      press();
    };
    const onKey = (e) => {
      if (dead || e.repeat) return;
      if (e.key === 'Escape' && started) { e.preventDefault(); e.stopPropagation(); pause(); return; }
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !scans()) { e.preventDefault(); e.stopPropagation(); moveBy(e.key === 'ArrowRight' ? 1 : -1); return; }
      if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); press(); }
    };

    return {
      __probe: () => ({ stats: { filed, misses, boxes }, started, paused, idle, armed, hand, full, filed, misses, boxes, lit, litMs, quietMs, card, word: word(),
        right: right(), deck: [...deck], notes: notes.map((x) => ({ ...x })), ranges: ranges.map((r) => ({ ...r })),
        looping: loop != null, cfg: { ...cfg }, slides: slides(), playing: plays.playing() }),
      __step: (dt) => step(dt),
      init() {
        const doc = mount.ownerDocument || document;
        ensureStartStyle(doc);
        ensureStyle(doc);
        mount.innerHTML = `<div class="cbx gs-host" data-cbx tabindex="0" aria-label="${TITLE}">`
          + '<div class="cbx-top"><div class="cbx-card" data-card><span data-word></span></div></div>'
          + '<div class="cbx-drawers" data-drawers></div>'
          + '<button type="button" class="gs-btn gs-small cbx-btn" data-press hidden>File it</button>'
          + '<div class="cbx-bar"><p class="cbx-say" role="status" aria-live="polite"></p><p class="cbx-score" data-score hidden></p></div>'
          + '<ol class="cbx-notes" data-notes aria-label="Filed in this box"></ol>'
          + '<div data-start-host></div></div>';
        root = mount.querySelector('[data-cbx]');
        cardEl = mount.querySelector('[data-card]');
        wordEl = mount.querySelector('[data-word]');
        drawersEl = mount.querySelector('[data-drawers]');
        btnEl = mount.querySelector('[data-press]');
        sayEl = mount.querySelector('.cbx-say');
        scoreEl = mount.querySelector('[data-score]');
        notesEl = mount.querySelector('[data-notes]');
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
          if (s.stats && typeof s.stats === 'object') ({ filed, misses, boxes } = keepStats({ filed, misses, boxes }, s.stats));   // whenever the row arrives
          const redeal = next.words !== cfg.words || Number(next.cardsPerBox) !== Number(cfg.cardsPerBox);
          const redraw = Number(next.drawers) !== Number(cfg.drawers);
          cfg = next;
          if (redraw) { ranges = drawerRanges(cfg.drawers); lit = 0; litMs = 0; buildDrawers(); }
          // Other words or another box size: at once if nothing is filed in this box yet, else from the next box.
          if (redeal && notes.length === 0) newBox();
        };
        const saved = state?.get?.() || {};
        apply(saved);
        ranges = drawerRanges(cfg.drawers);
        buildDrawers();
        newBox();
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
