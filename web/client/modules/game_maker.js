// modules/game_maker.js — THE GAME MAKER: play a small game, look inside it, change it, or have an AI write one (row 2.825,
// 2026-12-26, beta).
//
// Mike, 2026-12-26: "either have a human make the game module or have like their AI make the game module by telling them". This is the
// panel. What a game may be is ../game_file.js, running one is ../game_run.js, and the pieces are ../game_pieces.js.
//
// CHECKED FIRST (register.py --find game maker, rule, builder): nothing here made a game out of pieces and rules. The Escape room maker
// makes rooms, and Adventure makes stories, each with rules of its own; both stay as they are. The lists, Delete, and files here follow
// the Escape room maker; the light for one switch is ../walk_light.js; "being played" is ../game_start.js `createPlayWatch`.
//
//   ONE SWITCH plays a whole game: the light goes through the game's own buttons, and with one button there, each press presses it.
//   While a game is on, the way out is not one of the stops, so nobody leaves by accident. It is there at the end, and at a rest.
//   A GAME NOBODY PLAYS RESTS, timers too, after the time every game here has (gameIdleMsOf). The next press is offered "Keep playing".
//   NO SOUND before the press that starts a game. Nothing moves by itself but the numbers of a timer.
//   A GAME IS CHECKED EVERY TIME IT IS OPENED, kept ones too: a row can be older than the rules, or have been written by something else.
//   KEPT for the person (`ctx.makeState('game_maker')`), one key a game, so two devices changing two games lose neither.
//   SHARING is by file or by paste (../share_file.js). Who made it goes in the file only when they write a name. There is no gallery, on purpose: whatever strangers can post, somebody has to watch.
//   HERE the words and numbers in a rule can be changed. Rules, pieces, and scenes are added and taken out in the Module Maker (../maker_lists.js).
import { registerModule } from '../module.js';
import { bindWalk } from '../control_walk.js';
import { createWalkLight, walkLightFields, WALK_LIGHT_DEFAULTS } from '../walk_light.js';
import { flashLimit } from '../flash_limit.js';
import { createGameTones } from '../game_tones.js';
import { createPlayWatch } from '../game_start.js';
import { escapeHtml as esc } from '../card_face.js';
import { EXAMPLES } from '../game_examples.js';
import { KINDS, FIELD_LABELS, MAX, checkGame, sayRule, withValue, instructions } from '../game_file.js';
import { BY_MOST, TEXT_MOST, cleanBy, makeShare, readShare, readShareFile } from '../share_file.js';
import { createRun, buttonsOf } from '../game_run.js';
import { isThing, fieldFace, moveField, acrossField } from '../game_field.js';
import { playSound, buttonFace, buttonGap, wordsFace, pictureFace, timerFace, counterFace, clockWords, pictureSvg } from '../game_pieces.js';
import { newWords } from '../browser_translate.js';

export const TYPE = 'game_maker';
export const TITLE = 'Game Maker';
export const GAME_PREFIX = 'game_';
export const DELETE_MS = 5000;       // Delete asks twice within this, as the Escape room maker does
export const BEAT_MS = 200;          // how often a running timer is looked at: five times a second, so its number is never seen to be late
export const FRAME_MS = 16;          // ... and with a ball or a paddle moving: sixty times a second, as a screen is drawn
export const GAP_MS = 2000;          // more than this between two looks is a computer that slept, and is not taken off anybody's time
export const END_HOLD_MS = 1000;     // presses do nothing for the first second of an ending, so a press meant for the game cannot skip it

export const DEFAULTS = Object.freeze({ sounds: true, ...WALK_LIGHT_DEFAULTS });
export const SETTINGS = [
  { key: 'sounds', label: 'Sounds', default: DEFAULTS.sounds, level: 'standard', onLabel: 'On', offLabel: 'Off' },
  ...walkLightFields(),
];

const STYLE_ID = 'game-maker-style';
const CSS = `
.gm{position:relative;box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:clamp(8px,2cqmin,20px);container-type:size;color:var(--text);background:var(--surface);font-family:var(--font);line-height:1.4}
.gm *{box-sizing:border-box}
.gm h2{margin:0;font-size:1.3em}.gm h3{margin:1.1em 0 .4em;font-size:1.05em}.gm p{margin:.4em 0}
.gm-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}
.gm-soft{color:var(--text-soft,var(--text));font-size:.95em}
.gm button{touch-action:manipulation}   /* how a button looks is buttons.css's (n-btn) */
.gm :is(input,textarea):focus-visible{outline:3px solid var(--focus,currentColor);outline-offset:2px}
.gm .is-scan{outline:max(4px,1cqmin) solid var(--scan-ring,var(--focus,currentColor));outline-offset:3px}
.gm-list{list-style:none;margin:8px 0;padding:0;display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr))}
.gm-list li{padding:12px;border:1px solid var(--border);border-radius:12px}
.gm-list b{font-size:1.15em}
.gm label{display:grid;gap:.2rem;margin:.5rem 0}
.gm :is(input,textarea){font:inherit;color:inherit;width:100%;min-height:44px;padding:.35em .5em;border:1px solid var(--border);border-radius:8px;background:var(--bg,var(--surface))}
.gm textarea{resize:vertical;min-height:5em}
.gm input[type=file]{display:none}
.gm-rules{margin:0;padding:0;list-style:none}
.gm-rules li{padding:.5em 0;border-top:1px solid var(--border);overflow-wrap:anywhere}
.gm-rules input{display:inline-block;width:5.5em;margin:0 .15em}.gm-rules input[type=text]{width:min(100%,26em)}
.gm-wrong{padding:.6em .6em .6em 1.8em;margin:.5em 0;border:2px solid var(--border);border-radius:10px;overflow-wrap:anywhere}
.gm-playing{display:grid;grid-template-rows:auto minmax(0,1fr);gap:8px;height:100%}
.gm-stage{position:relative;display:flex;flex-direction:column;gap:clamp(8px,2cqmin,20px);min-height:0;overflow:auto;padding:max(8px,calc(1cqmin + 4px))}   /* the ring stands out from a button by this much */
.gm-stage > *{flex-shrink:0}
.gm-top{display:flex;flex-wrap:wrap;gap:.3em 1.4em;justify-content:center;font-size:clamp(18px,5cqmin,44px)}
.gm-top .gm-meter{margin:0}.gm-meter b{font-variant-numeric:tabular-nums;color:var(--text-strong,var(--text))}
.gm-words{margin:0;text-align:center;font-size:clamp(18px,5cqmin,42px);line-height:1.3;overflow-wrap:anywhere}
.gm-stage > .gm-picture{align-self:center;height:clamp(72px,28cqmin,260px);min-height:44px;flex-shrink:1;aspect-ratio:1}.gm-picture svg,.gm-press svg{display:block;width:100%;height:100%}
.gm-field{align-self:center;display:block;flex:0 1 auto;height:min(55cqh,60cqw);width:auto;max-width:100%;min-height:48px;aspect-ratio:1.6;border:2px solid var(--border);border-radius:clamp(6px,1.5cqmin,14px);touch-action:none}   /* the buttons have the rest. 60 of the width high is 96 of it across. It gives way first, so the bricks and the paddle are seen together; 48 is as small as a button */
/* A short panel with a field in it: everything round the field is small, so what is left is the field's. */
@container (max-height:380px){.gm-playing:has(.gm-field){gap:4px}.gm-stage:has(.gm-field){gap:5px;padding:5px}.gm-stage:has(.gm-field) .gm-top{font-size:16px}
.gm-stage:has(.gm-field) .gm-buttons{flex:0 0 auto;gap:6px;grid-auto-rows:minmax(44px,auto)}.gm-stage:has(.gm-field) .gm-press{flex-direction:row;padding:4px 10px}.gm-stage:has(.gm-field) .gm-press .ab-sym{width:30px}
.gm-playing:has(.gm-field) > .gm-row{flex-wrap:nowrap}.gm-playing:has(.gm-field) > .gm-row > b{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}}
@container (max-height:260px){.gm-playing:has(.gm-field){position:relative}.gm-playing:has(.gm-field) > .gm-row > b{visibility:hidden}.gm-stage:has(.gm-field){position:static}.gm-stage:has(.gm-field) .gm-top{position:absolute;top:0;right:0;height:44px;max-width:calc(100% - 11em);align-content:center;justify-content:flex-end;overflow:hidden;font-size:14px;line-height:1.2;gap:0 .8em}}   /* the numbers go beside Back, where the name was, which leaves a whole line to spare */
.gm-ball{fill:var(--text-strong,var(--text))}.gm-paddle{fill:var(--accent)}.gm-block{fill:var(--border);stroke:var(--text);stroke-width:.3}
.gm-brick{fill:var(--accent);stroke:var(--surface);stroke-width:.3}.gm-brick[data-row="1"]{fill:color-mix(in srgb,var(--accent) 62%,var(--text))}.gm-brick.is-tough{stroke:var(--text-strong,var(--text));stroke-width:.7}.gm-brick.is-gone{display:none}
.gm-buttons{flex:1 0 auto;display:grid;gap:clamp(8px,2cqmin,20px);grid-template-columns:repeat(auto-fit,minmax(min(100%,max(120px,24cqw)),1fr));grid-auto-rows:minmax(72px,1fr)}
.gm-press{--btn-edge:var(--accent);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.3em;padding:10px;border-radius:clamp(12px,3cqmin,28px)}
.gm-press .ab-sym{width:clamp(44px,17cqmin,150px);aspect-ratio:1}.gm-press .ab-word{font-weight:700;font-size:clamp(17px,4.4cqmin,38px);line-height:1.2;overflow-wrap:anywhere}
.gm-over{display:flex;flex-wrap:wrap;gap:12px;justify-content:center}
.gm-over button{padding:clamp(12px,2.5cqmin,28px) clamp(16px,4cqmin,40px);font-size:clamp(17px,4.4cqmin,38px)}
.gm-hear{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
`;
const btn = (act, label, main = false) => `<button type="button" class="n-btn${main ? ' is-go' : ''}" data-act="${esc(act)}">${esc(label)}</button>`;
const list = (items, cls) => (items.length ? `<ul class="${cls}">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional',
    description: 'play small games made of buttons, words, pictures, timers, counters, and a ball, a paddle, and bricks, joined by rules like “when this is pressed, do that”, look inside one and change it, '
      + 'or have any AI write a new one from the instructions here and check that it works',
    settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx, doc = mount.ownerDocument, win = doc.defaultView, rand = ctx.rand || Math.random;
    const now = () => (ctx.clock?.now ? ctx.clock.now() : Date.now());
    const setT = ctx.setTimer || ((f, ms) => setTimeout(f, ms)), clearT = ctx.clearTimer || ((h) => clearTimeout(h));
    let el = null, dead = false, hidden = false, cfg = { ...DEFAULTS };
    let view = 'home';               // home | make | look | play
    let open = null;                 // the game looked at or played: { id, game, mine, by }
    let note = '', sure = 0;
    let want = '', pasted = '', wrong = [], advice = [];
    let spots = [];                  // the boxes in the rules, as sayRule gave them
    let run = null, held = '', beatT = null, beatAt = 0, endAt = 0, drawn = '';   // `held`: '' | 'pause' | 'rest'
    let light = null, offLight = () => {}, shared = null, watch = null, tones = null;
    const offs = [];
    const q = (s) => el.querySelector(s);

    // ---- the games kept here --------------------------------------------------------------------------------------------------------
    const store = () => shared || state;
    /** ONE GAME AND NO OTHER, handed over by the Module Maker (../maker_lists.js): nothing is listed, looked into, or kept here, and it starts with a press. */
    const given = ctx.givenGame || null;
    const mine = () => {
      if (given) return [];
      let row = {};
      try { row = store()?.get?.() || {}; } catch { /* none */ }
      return Object.entries(row).filter(([k, v]) => k.startsWith(GAME_PREFIX) && typeof v?.game?.name === 'string')
        .map(([k, v]) => ({ id: k.slice(GAME_PREFIX.length), raw: v.game, by: cleanBy(v.by), updated: Number(v.updated) || 0 })).sort((a, b) => b.updated - a.updated);
    };
    const newId = () => Array.from({ length: 10 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(rand() * 31) % 31]).join('');
    function save() {
      try { store()?.set?.({ [GAME_PREFIX + open.id]: { game: structuredClone(open.game), updated: Math.round(now()), ...(open.by ? { by: open.by } : {}) } }); }
      catch (err) { console.error('game maker: save', err); note = 'That could not be saved.'; }
    }
    function nextName(base) {
      const taken = new Set([...EXAMPLES.map((x) => x.game.name), ...mine().map((x) => x.raw.name)]);
      const cut = base.slice(0, MAX.name - 4);
      let n = 1;
      while (taken.has(n > 1 ? `${cut} ${n}` : base)) n += 1;
      return n > 1 ? `${cut} ${n}` : base;
    }
    /** Keep a checked game as a new one of theirs. */
    function add(game, by = '') { open = { id: newId(), game: { ...game, name: nextName(game.name) }, mine: true, by }; save(); }
    function find(id) {
      if (given) { const r = checkGame(given); note = r.game ? '' : r.problems[0]; return r.game && { id: 'given', game: r.game, mine: false }; }
      const own = mine().find((x) => x.id === id), raw = own?.raw || EXAMPLES.find((x) => x.id === id)?.game;
      if (!raw) return null;
      const r = checkGame(raw);
      if (!r.game) { note = `“${String(raw.name).slice(0, MAX.name)}” cannot be opened. ${r.problems[0]}`; return null; }
      return { id, game: r.game, mine: !!own, by: own?.by || '' };
    }

    // ---- the pages ---------------------------------------------------------------------------------------------------------------------
    const say = () => `<p role="status" data-note>${esc(note)}</p>`;
    function homePage() {
      if (given) return `<h2>${esc(given.name)}</h2>${given.about ? `<p>${esc(given.about)}</p>` : ''}${say()}<div class="gm-row">${btn('play:given', 'Play', true)}</div>`;
      const row = (id, g, own) => `<li><b>${esc(String(g.name).slice(0, MAX.name))}</b>${typeof g.about === 'string' ? `<p>${esc(g.about.slice(0, MAX.about))}</p>` : ''}<div class="gm-row">${btn(`play:${id}`, 'Play', true)}${btn(`look:${id}`, own ? 'Look inside, or change it' : 'Look inside')}</div></li>`;
      const own = mine();
      return `<h2>${TITLE}</h2>${say()}<ul class="gm-list">${EXAMPLES.map((x) => row(x.id, x.game, false)).join('')}${own.map((x) => row(x.id, x.raw, true)).join('')}</ul>`
        + `<h3>Make one</h3><p>Tell any AI what you want, and it writes the game. You can also look inside one of these and change its words and numbers.</p>`
        + `<div class="gm-row">${btn('make', 'Make a game with an AI', true)}${btn('load', 'Open a game file')}</div><input type="file" data-file accept=".json,.txt,application/json,text/plain">`;
    }
    const orders = () => instructions({ want, example: EXAMPLES[0].game });
    function makePage() {
      return `<div class="gm-row">${btn('home', '◀ Back')}<h2>Make a game with an AI</h2></div>${say()}`
        + `<h3>1. Say what you want</h3><label>What is the game about, and how does it go?<textarea data-e="want" maxlength="2000" placeholder="A game where I water three plants before they dry out">${esc(want)}</textarea></label>`
        + `<h3>2. Give this to any AI</h3><p>It has your words in it, and everything the AI needs to know.</p><div class="gm-row">${btn('copy', 'Copy the instructions', true)}</div><label class="gm-soft">The instructions<textarea data-orders readonly rows="6">${esc(orders())}</textarea></label>`
        + `<h3>3. Paste what it wrote</h3><label>The game<textarea data-e="pasted" rows="6" spellcheck="false">${esc(pasted)}</textarea></label><div class="gm-row">${btn('check', 'Check it', true)}${btn('load', 'Open a file instead')}</div><input type="file" data-file accept=".json,.txt,application/json,text/plain">`
        + (wrong.length ? `<p><b>This cannot be played yet.</b> Give this list back to the AI, and paste what it sends.</p>${list(wrong, 'gm-wrong')}<div class="gm-row">${btn('copywrong', 'Copy the list')}</div>` : '');
    }
    function lookPage() {
      const g = open.game, own = open.mine;
      spots = [];
      const piece = ([id, p]) => {
        const keys = Object.entries(KINDS[p.kind].keys).filter(([k, f]) => !f.of && (own || p[k] !== undefined));
        const boxes = keys.map(([k, f]) => (!own ? `<p>${esc(FIELD_LABELS[k])}: ${esc(p[k])}</p>`
          : f.text === MAX.words ? `<label>${FIELD_LABELS[k]}<textarea data-e="piece:${id}:${k}" maxlength="${f.text}">${esc(p[k] ?? '')}</textarea></label>`
            : `<label>${FIELD_LABELS[k]}<input data-e="piece:${id}:${k}" ${f.text ? `type="text" maxlength="${f.text}"` : `type="number" min="${f.min}" max="${f.max}" step="1"`} value="${esc(p[k] ?? '')}"></label>`)).join('');
        return `<li><b>${esc(id)}</b> <span class="gm-soft">${esc(p.kind)}</span>${boxes}</li>`;
      };
      const rule = (scene, i) => `<li>${sayRule(g, scene, i).map((p) => {
        if (typeof p === 'string') return esc(p);
        const v = p.n ?? p.text;
        if (!own) return esc(v);
        spots.push(p);
        return `<input data-e="spot:${spots.length - 1}" aria-label="${p.text === undefined ? 'Number' : 'Words'}" ${p.text === undefined ? 'type="number" step="1"' : `type="text" maxlength="${MAX.words}"`} value="${esc(v)}">`;
      }).join('')}</li>`;
      return `<div class="gm-row">${btn('home', '◀ Back')}<h2>${esc(g.name)}</h2></div>${say()}`
        + `<div class="gm-row">${btn(`play:${open.id}`, 'Play', true)}${own ? '' : btn('own', 'Make my own copy to change')}${btn('file', 'Save it as a file')}${own ? btn('delete', sure > now() ? 'Press again to delete it' : 'Delete it') : ''}</div>`
        + `<div data-advice>${list(advice, 'gm-wrong')}</div>`
        + (own ? `<label>Name<input type="text" data-e="name" maxlength="${MAX.name}" value="${esc(g.name)}"></label><label>Made by (this goes in the file; leave it empty to leave it out)<input type="text" data-e="by" maxlength="${BY_MOST}" value="${esc(open.by)}"></label>` : '')
        + `<h3>What happens</h3>${Object.entries(g.scenes).map(([id, s]) => `<h4>${esc(id)}${id === g.start ? ' <span class="gm-soft">the first scene</span>' : ''}${s.ending ? ' <span class="gm-soft">an ending</span>' : ''}</h4>`
          + `<p class="gm-soft">There at the start: ${esc(s.show.join(', ') || 'nothing')}</p><ul class="gm-rules">${s.rules.map((_, i) => rule(id, i)).join('')}</ul>`).join('')}`
        + `<h3>The pieces</h3><ul class="gm-list">${Object.entries(g.pieces).map(piece).join('')}</ul>`;
    }
    const playPage = () => `<div class="gm-playing"><div class="gm-row" style="margin:0">${btn('leave', given ? '◀ Back' : '◀ Other games')}<b>${esc(open.game.name)}</b></div><div class="gm-stage" data-stage></div><p class="gm-hear" role="status" data-hear></p></div>`;

    function draw() {
      if (dead || !el) return;
      const at = doc.activeElement?.closest?.('[data-act],[data-e]'), had = at && el.contains(at) ? [at.dataset.act, at.dataset.e] : null;
      const lit = !!light?.current();
      offLight(); light?.destroy();
      el.innerHTML = { home: homePage, make: makePage, look: lookPage, play: playPage }[view]();
      light = createWalkLight(q('[data-stage]') || el, { settings: () => cfg, ctx, flash: () => flashLimit(ctx), setTimer: setT, clearTimer: clearT });
      offLight = bindWalk(bus, TYPE, light);
      drawn = '';
      if (view === 'play') drawStage();
      // A keyboard keeps its place, and going into a game it is put on the first thing to press.
      if (had) ([...el.querySelectorAll('[data-act],[data-e]')].find((x) => (had[0] ? x.dataset.act === had[0] : x.dataset.e === had[1])) || q('[data-stage] button'))?.focus({ preventScroll: true });
      if (lit) light.next();          // somebody on a switch goes on being on one
    }
    function go(to) { view = to; sure = 0; draw(); el.scrollTop = 0; }

    // ---- playing -----------------------------------------------------------------------------------------------------------------------
    function drawStage() {
      const stage = q('[data-stage]');
      if (!stage || !run) return;
      const g = open.game, v = run.view(), here = (id) => v.shown.includes(id), over = v.ended || v.looped;
      const look = JSON.stringify([v.scene, v.shown, v.words, over, held]);
      for (const c of stage.querySelectorAll('[data-clock]')) c.textContent = clockWords(v.clocks[c.dataset.clock].left);
      // A number, and whatever moves, is changed where it is: drawing the page again would take the light off a button at every brick.
      for (const c of stage.querySelectorAll('[data-count]')) c.textContent = v.counts[c.dataset.count];
      { const f = stage.querySelector('[data-field]'); if (f) moveField(f, v.field); }
      if (look === drawn) return;
      drawn = look;
      const at = doc.activeElement?.closest?.('button'), had = at && stage.contains(at) ? at.dataset.press || at.dataset.act : null;
      const shown = Object.entries(g.pieces).filter(([id]) => here(id)), of = (...k) => shown.filter(([, p]) => k.includes(p.kind));
      const top = of('timer', 'counter').map(([id, p]) => (p.kind === 'timer' ? timerFace({ id, words: p.words, left: v.clocks[id].left }) : counterFace({ id, words: p.words, value: v.counts[id] }))).join('');
      const middle = of('picture', 'words').map(([id, p]) => (p.kind === 'picture' ? pictureFace(p) : wordsFace({ id, words: v.words[id] }))).join('');
      const wait = held === 'pause' ? 'Paused.' : held === 'rest' ? 'Resting. Nothing is lost.' : v.looped ? 'This game got tangled up in its own rules, so it was stopped.' : '';
      stage.innerHTML = `${top ? `<div class="gm-top">${top}</div>` : ''}${middle}`
        + fieldFace(over ? [] : shown.filter(([, p]) => isThing(p)), v.field, pictureSvg)
        + (wait ? `<p class="gm-words">${wait}</p>` : '')
        + (held ? `<div class="gm-over">${btn('keep', 'Keep playing', true)}${btn('leave', given ? 'Back' : 'Other games')}</div>`
          : over ? `<div class="gm-over">${btn('again', 'Play again', true)}${btn('leave', given ? 'Back' : 'Other games')}</div>`
            : `<div class="gm-buttons">${buttonsOf(g, v.scene).map((id) => (here(id) ? buttonFace({ id, ...g.pieces[id] }) : buttonGap())).join('')}</div>`);
      { const f = stage.querySelector('[data-field]'); if (f) moveField(f, v.field); }
      // A keyboard keeps its place, and goes to the first button when the one it was on is gone.
      if (had) ([...stage.querySelectorAll('button')].find((b) => (b.dataset.press || b.dataset.act) === had) || stage.querySelector('button'))?.focus({ preventScroll: true });
      // Read out: the words, and only when they are new.
      const words = [...of('words').map(([id]) => v.words[id]), wait].filter(Boolean).join(' '), hear = q('[data-hear]');
      if (hear && newWords(hear, words)) hear.textContent = words;
      light?.restart();
    }
    function beat() {
      if (beatT != null) { clearT(beatT); beatT = null; }
      if (dead || hidden || held || !run?.running()) return;
      beatAt = now();
      beatT = setT(() => {
        beatT = null;
        const passed = now() - beatAt;
        run?.tick(passed > GAP_MS || passed < 0 ? BEAT_MS : passed);
        drawStage(); after();
      }, run.moving() ? FRAME_MS : BEAT_MS);
    }
    /** After anything happened in the game: an ending is noticed once, and the clock goes on if there is one. */
    function after() {
      const v = run?.view();
      if (v && (v.ended || v.looped) && !endAt) { endAt = now(); watch?.rest(); tones?.setActive(false); }
      beat();
    }
    function play() {
      run?.stop();
      held = ''; endAt = 0; note = '';
      run = createRun(open.game, { rand, sound: (name) => { if (cfg.sounds) playSound(tones, name); } });
      tones?.setActive(!!cfg.sounds);
      watch?.active();
      run.start();
      go('play'); after();
    }
    function hold(why) {
      if (view !== 'play' || !run || endAt || held) return;
      held = why;
      tones?.setActive(false);
      if (why === 'pause') watch?.pause();
      drawStage(); beat();
    }
    function keepOn() {
      if (view !== 'play' || !held) return;
      held = '';
      tones?.setActive(!!cfg.sounds); watch?.active();
      drawStage(); beat();
    }
    function leave() {
      run?.stop(); run = null; held = ''; endAt = 0;
      go('home');
      watch?.rest(); tones?.setActive(false); beat();
    }

    // ---- what a button does ------------------------------------------------------------------------------------------------------------
    async function copy(text, from) {
      try { await win.navigator.clipboard.writeText(text); note = 'Copied.'; }
      catch {
        const box = from && q(from);
        if (box) { box.focus(); box.select(); }
        note = box ? 'This browser would not copy it. It is selected, so you can copy it yourself.' : 'This browser would not copy it. Select the list and copy it yourself.';
      }
      if (!dead && q('[data-note]')) q('[data-note]').textContent = note;
    }
    /** A game from outside, as text: kept and opened, or the reasons it cannot be. */
    function take(text) { took(readShare(text), text); }
    function took(r, text) {
      wrong = r.problems; advice = r.advice;
      if (!r.thing) { note = `There ${wrong.length === 1 ? 'is one thing' : `are ${wrong.length} things`} to put right.`; pasted = String(text).slice(0, TEXT_MOST); go('make'); return; }
      pasted = ''; add(r.thing, r.by); note = 'It works. It is in your list now.';
      go('look');
    }
    async function takeFile(file) {
      const r = await readShareFile(file);
      if (dead || (view !== 'home' && view !== 'make')) return;
      if (!r.text) { note = r.problems[0]; draw(); return; }      // not read at all, so there is nothing to put right
      took(r, r.text);
    }
    const DO = {
      home() { note = ''; advice = []; go('home'); },
      make() { note = ''; wrong = []; go('make'); },
      look(id) { note = ''; advice = []; open = find(id); go(open ? 'look' : 'home'); },
      play(id) { open = find(id); if (open) play(); else go('home'); },
      again() { play(); },
      keep: keepOn, leave,
      load() { q('[data-file]')?.click(); },
      copy() { copy(orders(), '[data-orders]'); },
      copywrong() { copy(`The game you wrote cannot be played yet. Please fix these and send the whole file again:\n${wrong.map((w) => `- ${w}`).join('\n')}`); },
      check() { take(pasted); },
      own() { add(open.game, open.by); note = 'This copy is yours. Change what you like.'; go('look'); },
      file() {
        const f = makeShare('game', open.game, { by: open.by });
        if (!f.text) { note = `That could not be saved as a file. ${f.problems[0]}`; settle(); return; }
        const url = win.URL.createObjectURL(new Blob([f.text], { type: 'application/json' }));
        const a = Object.assign(doc.createElement('a'), { href: url, download: f.filename });
        a.click(); setTimeout(() => win.URL.revokeObjectURL(url), 10000);        // ten seconds: long after the browser has taken it
      },
      delete() {
        if (sure <= now()) { sure = now() + DELETE_MS; draw(); return; }
        try { store()?.set?.({ [GAME_PREFIX + open.id]: null }); } catch (err) { console.error('game maker: delete', err); }
        open = null; note = 'Deleted.'; go('home');
      },
    };
    function onClick(e) {
      const b = e.target.closest?.('button');
      if (!b || !el.contains(b)) return;
      if (b.dataset.press) {
        if (held || !run) return;
        watch?.active();
        run.press(b.dataset.press); drawStage(); after();
        return;
      }
      const [word, arg] = (b.dataset.act || '').split(':');
      if (!Object.hasOwn(DO, word)) return;
      if (endAt && view === 'play' && now() - endAt < END_HOLD_MS) return;
      if (word !== 'delete') sure = 0;
      DO[word](arg);
    }
    /** A finger or a mouse on the field: the paddle goes there. */
    function onAim(e) {
      const f = e.target.closest?.('[data-field]');
      if (!f || !run || held || endAt || !run.aim(acrossField(f, e.clientX))) return;
      watch?.active(); drawStage();
      if (beatT == null) after();      // with the clock going already it is left alone: started over at every move of a finger, it would never get to the ball
    }
    // A key held down is one press, not thirty.
    const onKey = (e) => { if (e.repeat && (e.key === 'Enter' || e.key === ' ') && e.target.closest?.('button')) e.preventDefault(); };
    function onInput(e) {
      if (e.target.dataset?.e === 'want') { want = e.target.value; q('[data-orders]').value = orders(); }
      if (e.target.dataset?.e === 'pasted') pasted = e.target.value;
    }
    /** A word or a number was changed: kept when the game still works, and put back with the reason when it does not. */
    function onChange(e) {
      const t = e.target;
      if (t.dataset?.file !== undefined) { const f = t.files?.[0]; t.value = ''; if (f) takeFile(f); return; }
      if (view !== 'look' || !open?.mine || !t.dataset?.e) return;
      const [what, a, b] = t.dataset.e.split(':'), v = t.type === 'number' ? (t.value.trim() === '' ? NaN : Number(t.value)) : t.value;
      if (what === 'by') { open.by = cleanBy(v); note = v.trim() && !open.by ? 'A web address can’t go there.' : 'Kept.'; save(); settle(); return; }
      let next = structuredClone(open.game);
      if (what === 'name') next.name = v;
      else if (what === 'piece') { if (!KINDS[next.pieces[a].kind].keys[b].must && (v === '' || Number.isNaN(v))) delete next.pieces[a][b]; else next.pieces[a][b] = v; }
      else if (what === 'spot') next = withValue(open.game, spots[a].path, spots[a].at, v);
      else return;
      const r = checkGame(next);
      if (r.game) { open.game = r.game; advice = r.advice; note = 'Kept.'; save(); }
      else note = `${r.problems[0]} It was put back as it was.`;
      settle();
    }
    /** The page as it should now read, put into the page that is there. Drawing it again would take away the button a finger is already on. */
    function settle() {
      const fresh = doc.createElement('div');
      fresh.innerHTML = lookPage();
      const pairs = (sel) => { const a = [...el.querySelectorAll(sel)], b = [...fresh.querySelectorAll(sel)]; return a.map((x, i) => [x, b[i]]).filter(([, y]) => y); };
      for (const [x, y] of pairs('[data-e]')) if (x.value !== y.value) x.value = y.value;
      for (const [x, y] of pairs('h2,[data-note],[data-advice]')) if (newWords(x, y.innerHTML, x.innerHTML)) x.innerHTML = y.innerHTML;
      for (const [x, y] of pairs('.gm-rules li')) [...x.childNodes].forEach((n, i) => { if (n.nodeType === 3) n.textContent = y.childNodes[i]?.textContent ?? ''; });
    }
    const apply = (s = {}) => { cfg = { ...DEFAULTS }; for (const k of Object.keys(DEFAULTS)) if (s?.[k] !== undefined) cfg[k] = s[k]; };

    return {
      init() {
        if (!doc.getElementById(STYLE_ID)) doc.head.append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS }));
        try { shared = ctx.makeState?.(TYPE) || null; } catch { shared = null; }
        tones = createGameTones({ audio: ctx.audio, audioId: `${TYPE}:${ctx.instanceId || ''}`, ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext } : {}) });
        watch = createPlayWatch(bus, ctx, { onChange: (s) => { if (s === 'rest') hold('rest'); } });
        mount.innerHTML = `<div class="gm" aria-label="${TITLE}"></div>`;
        el = mount.firstElementChild;
        el.addEventListener('pointerdown', onAim); el.addEventListener('pointermove', onAim); el.addEventListener('click', onClick); el.addEventListener('keydown', onKey);
        el.addEventListener('input', onInput); el.addEventListener('change', onChange);
        apply(state?.get?.());
        draw();
        const names = () => JSON.stringify(mine().map((x) => [x.id, x.updated]));
        let seen = names();
        const again = () => { if (dead) return; const n = names(); if (n !== seen) { seen = n; if (view === 'home') draw(); } };
        const sub = (h, fn) => { const off = h?.subscribe?.(fn); if (typeof off === 'function') offs.push(off); };
        sub(state, (s) => { apply(s); if (view === 'play' && !held && !endAt) tones.setActive(!!cfg.sounds); again(); });
        if (shared && shared !== state) sub(shared, again);
        const on = (verb, fn) => { const off = bus?.subscribe?.(`${TYPE}/${verb}`, fn); if (typeof off === 'function') offs.push(off); };
        on('back', () => { if (view === 'play') leave(); else if (view !== 'home') DO.home(); });
        on('pause', () => hold('pause')); on('resume', keepOn);
      },
      onResize() {},
      onHide() { hidden = true; beat(); light?.sleep(); hold('rest'); watch?.rest(); },
      onShow() { hidden = false; beat(); },
      destroy() {
        dead = true;
        if (beatT != null) clearT(beatT);
        run?.stop(); run = null;
        offLight(); light?.destroy(); watch?.destroy(); tones?.destroy();
        for (const off of offs) { try { off(); } catch { /* gone */ } }
        try { shared?.flush?.(); } catch { /* gone */ }
        mount.innerHTML = '';
      },
      __probe: () => ({ view, open, note, wrong, advice, held, cfg, over: !!endAt, run: run?.view() || null, mine: mine().map((x) => x.id), pasted }),
    };
  },
);
