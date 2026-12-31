// modules/brick_adventure.js — BRICK ADVENTURE: a small adventure on brick boards with levels, with fights or without (row 2.803, beta).
//
// Mike, 2026-12-25: "a little game like that where people could play as their own characters", "maybe the AI characters we already have could
// fill in as the NPCs", and "an interactive story, where you can see the scenery or the boards". The rules are ../brick_adventure.js, the
// adventure is ../brick_adventures.js. This is the panel: who plays, the board with everybody on it, and what can be done.
//
// EVERY MOVE IS A BUTTON WITH WORDS ON IT, so a click, a tap, a key, a switch and a spoken word all play it the same way
// (control_walk.js, spoken_choices.js). The board can be pressed as well: a person or a thing to go to it, an empty space to walk there.
// Those are the same moves again, so a switch's walk leaves them out.
// STEPPING THROUGH CHOICES is on only for somebody whose own settings say so (`ctx.chooseMode`). Then a light moves over the buttons by itself,
// after there has been time to read, and each is said as it lights. Three times round with no press and it stops until the next press.
// ITS BUTTONS ARE ON THE BAR when the game is all there is to see (Mike, 2026-12-28: "the transport bar ... should be kind of our standard").
// The hand-over is the word games' (row 2.718; shell_verbs.js SHELL_GAME_BAR_*), so the bar has a row of its own and covers nothing: in full
// screen it used to lie over "Where to?". What goes there is marked `data-bar`. While the bar shows them they stay here as well, a pixel
// big, so the switch's walk, a spoken word and a screen reader have the same buttons in the same order as ever.
// A CLASS (row 2.890) starts as the person's own, kept on them (../player_classes.js), and can be another one, or none, in this game only. What was
// picked here is kept by player, and only "Keep" writes it on the person, and only on the one this screen is for.
// NOTHING IS TIMED and nobody can lose. The game is kept after every move, so it can be put down and gone on with.
// FIGURES ARE DRAWN IN FRONT OF THE BRICKS, always. Someone behind a tall piece would be hidden otherwise; the boards are built
// with their tall side at the back, so it seldom shows.

import { registerModule } from '../module.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { chooseModeOf } from '../settings_fields.js';
import { resolvePlayers } from '../adaptive_play.js';
import { createGameTones } from '../game_tones.js';
import { followPanelSpeaker } from '../speakers.js';
import { createPlayWatch, ensureStartStyle } from '../game_start.js';
import { SYSTEM_TOPICS } from '../actions.js';
import { SHELL_GAME_BAR_CHANGED } from '../shell_verbs.js';
import { createUnlockGate } from '../unlocks.js';
import { readingMs } from '../advance.js';
import { esc } from '../quiz_flow.js';
import { buildYourOwn } from '../maker_ask.js';
import { reducedMotionOf } from '../game_kit.js';
import { buildSvg } from '../brick_builder.js';
import { LOOKS, lookOf, lookFace, lookBody } from '../player_looks.js';
import { renderFigure, COURT_ROLES } from '../avatar_figure.js';
import { createAvatarCache, avatarHtml } from '../avatar_display.js';
import { poolSvg } from '../character_pool.js';
import { ADVENTURES, adventureById, lendAdventure, boardsIn, metIn } from '../brick_adventures.js';
import { THINGS, WATCH_BOX, watchSvg } from '../brick_adventure_art.js';
import {
  TITLE, DIE, MODES, MODE_WORDS, MODE_NOTES, HEARTS, PLAYERS_MAX, newGame, gameFrom, boardOf, adventureNow, sceneNow, playerNow, spotNow, placesNow,
  go, stroll, foesIn, foeHearts, choicesNow, choose, figuresNow, setClasses, CLASS_NOTES, pointOf, cellNear, bagWords, bagThings,
} from '../brick_adventure.js';
import { heartsHtml } from '../hearts.js';
import { CLASSES, classOf, aClass } from '../player_classes.js';
import { keepClass } from '../person_class.js';
import { createBag } from '../inventory.js';
import { turnWords } from '../turns.js';

export const GAME = 'brick_adventure';
export const STEP_MS = 170;           // one space of walking: quick, and the steps can still be seen
const LAPS = 3;                       // times round with no press before the light stops: as modules/adventure.js
export const DEFAULTS = Object.freeze({ adventure: ADVENTURES[0].id, players: '', mode: 'calm', luck: 'usual', speak: true, light: 'auto', lightMs: 4000, sounds: true, onBar: true });
const SETTINGS = [
  { key: 'adventure', label: 'The adventure', kind: 'choice', default: DEFAULTS.adventure, level: 'essential', options: ADVENTURES.map((a) => ({ value: a.id, label: a.title })), note: 'One that is part way through is kept.' },
  { key: 'mode', label: 'How to play', kind: 'choice', default: DEFAULTS.mode, level: 'essential',
    options: MODES.map((m) => ({ value: m, label: `${MODE_WORDS[m]}. ${MODE_NOTES[m]}` })), note: 'Used when an adventure is started or gone on with.' },
  { key: 'players', label: 'Players', kind: 'players', default: '', level: 'essential', max: PLAYERS_MAX, note: 'One to four, taking turns. Used by the next new adventure.' },
  { key: 'luck', label: 'The die', kind: 'choice', default: DEFAULTS.luck, level: 'standard',
    options: [{ value: 'easy', label: 'Kind: 2 or more works' }, { value: 'usual', label: '3 or more works' }, { value: 'hard', label: 'Tough: 4 or more works' }],
    note: 'Each miss makes the next try easier, whichever this is. Used by the next new adventure.' },
  { key: 'speak', label: 'Read the story aloud', gameVoice: true, default: DEFAULTS.speak, level: 'standard', onLabel: 'On', offLabel: 'Off' },
  { key: 'light', label: 'The light, when you step through things', kind: 'choice', default: DEFAULTS.light, level: 'standard',
    options: [{ value: 'auto', label: 'Moves by itself. A press takes the lit one' }, { value: 'hand', label: 'Moves with next and previous, for two buttons' }] },
  { key: 'lightMs', label: 'The light stays on each one for', kind: 'number', default: DEFAULTS.lightMs, min: 1000, max: 15000, step: 500,
    displayScale: 1000, unit: 'seconds', unitOne: 'second', level: 'standard', note: 'Longer is easier. Nothing is lost by waiting.' },
  { key: 'onBar', label: 'The game’s buttons', default: DEFAULTS.onBar, level: 'standard',
    onLabel: 'On the bar at the bottom, when the game fills the screen', offLabel: 'In the game', note: 'They come back into the game whenever the bar is put away.' },
  { key: 'sounds', label: 'Sounds', default: DEFAULTS.sounds, level: 'standard', onLabel: 'On', offLabel: 'Off' },
];
const TONES = { step: [392, 50, 'sine'], yes: [587, 240, 'triangle'], talk: [440, 90, 'sine'], miss: [220, 200, 'sine'], hit: [523, 160, 'square'],
  sleep: [330, 600, 'sine'], go: [659, 340, 'triangle'], end: [784, 900, 'triangle'] };

// ---- the picture of a board ----
const HEADROOM = 56;                  // room above the back row for somebody standing on it, in the drawing's units (mm)
const pictures = new Map();
/** A board drawn once: { svg, x, y, w, h }, the box its points are in. */
function pictureOf(adventure, id) {
  const k = `${adventure.like || adventure.id}/${id}`;
  if (!pictures.has(k)) {
    const { build } = boardOf(adventure, id);
    const drawn = buildSvg(build.parts, { floor: build.floor, sockets: false, title: adventureById(adventure.like || adventure.id).boards[id].name });      // ours: the picture is kept, and a copy's own words are not for the next one
    const [x, y, w, h] = /viewBox="([^"]+)"/.exec(drawn)[1].split(/\s+/).map(Number);
    const box = { x, y: y - HEADROOM, w, h: h + HEADROOM };
    pictures.set(k, { ...box, svg: drawn.replace(/viewBox="[^"]+"/, `viewBox="${box.x} ${box.y} ${box.w} ${box.h}"`) });
  }
  return pictures.get(k);
}
const PERSON = Object.freeze({ w: 50, h: 86 });       // mm, on a 40 mm space: about two bricks tall
const TOKEN = 34;                                     // a face with no body, on a round piece

const button = (act, label, { arg = '', cls = 'n-btn is-game ba-btn', main = false, name = '', pressed = null, say = '', bar = false } = {}) =>
  `<button type="button" class="${cls}" data-act="${act}"${arg !== '' ? ` data-arg="${esc(arg)}"` : ''}${name ? ` aria-label="${esc(name)}"` : ''}${pressed == null ? '' : ` aria-pressed="${pressed}"`}${say ? ` data-say="${esc(say)}"` : ''}${bar ? ' data-bar' : ''}${main ? ' data-main' : ''}>${label}</button>`;

const STYLE_ID = 'brick-adventure-style';
const CSS = `
.ba{position:relative;width:100%;height:100%;min-height:0;container-type:size;color:var(--text);font-family:var(--font)}
.ba *{box-sizing:border-box}
.ba [hidden]{display:none !important}
.ba:is([data-by="switch"],[data-steps]) .is-scan{outline:4px solid var(--scan-ring,var(--focus,currentColor));outline-offset:2px}
.ba:not([data-by="switch"],[data-steps]) .is-scan:not(:focus-visible){outline:none}
.ba-page{height:100%;overflow:auto;display:grid;align-content:safe center;justify-items:center;gap:.8rem;padding:3.6rem 1rem 1rem;text-align:center}
.ba-page h2{margin:0;font-size:clamp(24px,7cqmin,52px);color:var(--text-strong)}
.ba-page p{margin:0;max-width:36em;font-size:clamp(16px,2.8cqmin,24px);line-height:1.4}
.ba-row{display:flex;flex-wrap:wrap;gap:.6rem;justify-content:center;align-items:stretch}
.ba .ba-btn{font-size:clamp(16px,2.7cqmin,26px);line-height:1.2;min-width:0;white-space:normal}
.ba .ba-btn small{font-size:.8em;font-weight:400;display:block}
.ba-btn[aria-pressed="true"]{outline:4px solid var(--text-strong,currentColor);outline-offset:-5px}
.ba-who{display:flex;align-items:center;gap:.5rem}
.ba-face{display:block;width:48px;height:48px;border-radius:50%;overflow:hidden;line-height:0;background:var(--surface);flex:none}
.ba-face>*{display:block !important;width:100% !important;height:100% !important;margin:0 !important}
.ba-looks{display:grid;grid-template-columns:repeat(auto-fill,minmax(6.5rem,1fr));gap:.5rem;width:min(100%,56rem)}
.ba-looks .ba-btn{display:flex;flex-direction:column;align-items:center;gap:.2rem;padding:.4rem .2rem;font-size:15px}
.ba-looks .ba-face{width:64px;height:64px}
.ba-classes{grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))}
.ba-classes .ba-btn{justify-content:center;padding:.6rem;font-size:clamp(16px,2.4cqmin,22px)}
.ba > .ba-gear{position:absolute;top:.4rem;right:.4rem;z-index:5;min-width:48px;min-height:48px;padding:0;font-size:1.4rem;border-width:2px}
.ba-game{height:100%;display:flex;flex-direction:column;align-items:center;gap:.4rem;padding:.3rem}
.ba-map{position:relative;flex:none;--w:min(100cqw - .6rem, 52cqh * var(--ar));width:var(--w);aspect-ratio:var(--ar);cursor:pointer;touch-action:manipulation}
.ba-map>[data-ground]>svg{position:absolute;inset:0;width:100%;height:100%}
.ba-fig{position:absolute;translate:-50% -100%;padding:0;margin:0;border:0;background:none;color:inherit;font:inherit;pointer-events:none;display:block;line-height:0}
button.ba-fig{pointer-events:auto;cursor:pointer}
.ba-fig svg{display:block;width:100%;height:100%;overflow:visible}
.ba-foot{position:absolute;left:50%;bottom:0;width:calc(var(--mm)*34);height:calc(var(--mm)*19);translate:-50% 42%;border-radius:50%;background:rgba(0,0,0,.32)}
.ba-fig[data-now] .ba-foot{background:var(--surface,#fff);border:3px solid var(--text-strong,#000)}
.ba-fig .ba-in{position:relative;display:block;width:100%;height:100%}
.ba-peg{position:absolute;left:0;bottom:0;width:100%;aspect-ratio:1;border:3px solid var(--text-strong,currentColor)}
.ba-tag{position:absolute;left:50%;bottom:100%;translate:-50% 0;white-space:nowrap;padding:.1em .45em;border-radius:.4em;background:var(--surface);color:var(--text-strong,var(--text));
  border:1px solid var(--border);font-weight:700;font-size:clamp(11px,calc(var(--mm)*11),20px);line-height:1.25}
.ba-fig:is(:hover,:focus-visible,[data-lit]) .ba-tag{background:var(--text-strong,#000);text-shadow:none;color:var(--surface,#fff)}
.ba-fig:is(:hover,[data-lit]){z-index:3}
.ba-side{flex:1;min-height:0;width:100%;overflow:hidden auto;display:flex;flex-direction:column;gap:.5rem;padding:.2rem .4rem}
.ba-where{margin:0;font-size:clamp(13px,2.1cqmin,18px);padding-right:3.4rem}
.ba-say{margin:0;font-size:clamp(17px,2.9cqmin,27px);line-height:1.4;color:var(--text-strong,var(--text))}
.ba-turn{margin:0;font-weight:800;font-size:clamp(16px,2.7cqmin,24px);display:flex;align-items:center;gap:.5rem}
.ba-turn .ba-face{width:36px;height:36px}
.ba-do{display:flex;flex-wrap:wrap;gap:.45rem}
.ba-bag{margin:0;font-size:clamp(14px,2.2cqmin,19px)}
.ba[data-carried] [data-bar],.ba[data-carried] > .ba-gear{position:absolute;top:0;left:0;width:1px;height:1px;min-width:0 !important;min-height:0 !important;padding:0;border:0;overflow:hidden;clip-path:inset(50%);pointer-events:none;box-shadow:none}
.ba-end{margin:0;font-size:clamp(20px,4cqmin,36px);color:var(--text-strong)}
@container (min-aspect-ratio: 5/4){
  .ba-game{flex-direction:row;align-items:center;gap:.8rem;padding:.5rem}
  .ba-map{--w:min(62cqw, (100cqh - 1rem) * var(--ar))}
  .ba-side{max-height:100%;height:100%;justify-content:safe center;width:auto}
  .ba-do{flex-direction:column}
  .ba-go{display:grid;grid-template-columns:repeat(auto-fit,minmax(9.5rem,1fr))}
  .ba-do .ba-btn{text-align:left}
}
@media (prefers-reduced-motion: no-preference){.ba-fig[data-walking]{transition:left ${STEP_MS}ms linear,top ${STEP_MS}ms linear}}
`;
function ensureStyle(doc) {
  if (!doc.getElementById(STYLE_ID)) (doc.head || doc.documentElement).append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS }));
}

registerModule(
  { type: GAME, title: TITLE, core: 'new', routesSound: true,
    description: 'A small adventure on brick boards with steps and levels, for one to four. Walk about, meet people and find things. Play it with fights, '
      + 'without, or as just a story. Nobody can lose, and it can be put down and gone on with.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    const setT = typeof ctx.setTimer === 'function' ? ctx.setTimer : (fn, ms) => setTimeout(fn, ms);
    const clearT = typeof ctx.clearTimer === 'function' ? ctx.clearTimer : (h) => clearTimeout(h);
    const still = reducedMotionOf(ctx);
    let cfg = { ...DEFAULTS }, looks = {}, games = {}, kept = null, g = null, looking = null, classes = {}, classing = null, note = '';
    let root = null, body = null, walk = null, tones = null, avatars = null, unSpeaker = null, dead = false, hidden = false, carried = false, told = '';
    let stage = '', walking = null, walkTimer = null, lightTimer = null, laps = 0, lastSaid = null, earned = '';
    const offs = [];
    /** A changed copy to play, from the Module Maker (../maker_lists.js), and no other. Nothing of it is kept and nothing is earned: it is being made. */
    const given = ctx.givenAdventure ? { ...ctx.givenAdventure, id: `given-${ctx.instanceId || 'x'}` } : null;
    if (given) offs.push(lendAdventure(given));
    const plays = createPlayWatch(bus, ctx);
    // What is carried, for the Inventory panel here or on a phone. It is only carried: a story uses a thing where it is needed, by the choice there.
    const bag = given ? null : createBag(ctx, { id: `${GAME}-${ctx.instanceId || 'x'}`, title: TITLE });
    /** The story being played, or the one that would be gone on with. Over, or none begun, there is no bag. */
    const handOver = () => { const of = g || kept; if (of && !of.end) bag?.set(bagThings(of)); else bag?.putAway(); };

    const players = () => { try { return resolvePlayers(cfg.players, { personId: ctx.personId || null, host: ctx.screenPlayers || null }).slice(0, PLAYERS_MAX); } catch { return [{ id: 'player', name: '', index: 0 }]; } };
    const save = (patch) => { try { state?.set?.(patch); } catch (err) { console.error(`${GAME}: save`, err); } };
    /** One game kept for each adventure, so starting another loses nothing. */
    const keep = () => { if (given) return; kept = gameFrom(g); games = { ...games, [g.adventure]: kept }; save({ games }); };
    const chosen = () => given || adventureById(cfg.adventure);
    /** Does this person step through choices? Their own setting, read each time: it can change. */
    const steps = () => { try { return chooseModeOf(typeof ctx.chooseMode === 'function' ? ctx.chooseMode() : ctx.chooseMode) === 'step'; } catch { return false; } };
    function sound(id) { if (cfg.sounds && !hidden && TONES[id]) tones?.tone(TONES[id][0], TONES[id][1], { type: TONES[id][2], level: 0.6 }); }
    function say(text) {
      if (!cfg.speak || dead || hidden || !text || !ctx.output?.say) return;
      try { if (lastSaid) ctx.output.cancel?.(lastSaid); lastSaid = ctx.output.say(text, { source: GAME }); } catch (err) { console.error(`${GAME}: say`, err); }
    }

    // ---- who somebody plays as: what they picked, else their own avatar, else one of the court so there is always a figure ----
    const isMet = (id) => metIn(g ? adventureNow(g) : chosen()).includes(id);
    const viewOf = (p) => { try { return p.personId && avatars ? avatars.get(p.personId) : null; } catch (err) { console.error(`${GAME}: avatar`, err); return null; } };
    const hasOwn = (p) => ['figure', 'drawn', 'picture'].includes(viewOf(p)?.show);
    function lookNow(p) {
      const mine = lookOf(looks[p.id]);
      if (mine && !isMet(mine)) return mine;
      return hasOwn(p) ? 'own' : COURT_ROLES[(p.index || 0) % COURT_ROLES.length];
    }
    const faceOf = (p, look = lookNow(p)) => `<span class="ba-face">${look === 'own' ? avatarHtml(viewOf(p), { size: '64px', personId: p.personId }) : lookFace(look)}</span>`;
    // ---- what class they are: what was picked for this game, else their own ----
    const idOf = (p) => p.personId || (p.id === 'player' ? ctx.personId : null) || null;
    const ownClass = (p) => { try { return (idOf(p) && avatars?.get(idOf(p))?.playsAs) || ''; } catch { return ''; } };
    const classNow = (p) => (classes[p.id] === 'none' ? '' : classOf(classes[p.id])?.id || ownClass(p));
    const className = (p) => classOf(classNow(p))?.name || 'none';
    /** May "Keep" be offered: it is this screen's own person, and they are something else here than they are everywhere. */
    const canKeep = (p) => !given && !!ctx.personId && idOf(p) === ctx.personId && typeof ctx.makePersonState === 'function' && classNow(p) !== ownClass(p);
    async function keepIt(p) {
      const id = classNow(p), ok = await keepClass(ctx, idOf(p), id);
      if (dead) return;
      if (ok) { classes = { ...classes, [p.id]: '' }; save({ classes }); }      // it is their own now, so this game follows it again
      note = ok ? (id ? `Kept. You are ${aClass(id)} in every game that knows about classes.` : 'Kept. You have no class now.') : 'That could not be saved just now.';
      render();
    }
    const bodies = new Map();
    /** { html, w, h } in mm: a whole figure, or a face on a round piece for an avatar that is only a face. */
    function bodyOf(p) {
      const look = lookNow(p), v = look === 'own' ? viewOf(p) : null;
      if (v && v.show !== 'figure') return { html: `<span class="ba-face ba-peg">${avatarHtml(v, { size: '64px', personId: p.personId })}</span>`, w: TOKEN, h: TOKEN };
      const k = v ? JSON.stringify(v.figure) : look;
      if (!bodies.has(k)) bodies.set(k, v ? renderFigure(v.figure, { crop: 'tall', size: '100%', title: '' }) : lookBody(look));
      return { html: bodies.get(k), ...PERSON };
    }

    // ---- a turn ------------------------------------------------------------------------------------------------
    function start(game) { g = game; earned = ''; note = ''; tones?.resume?.(); keep(); render(); say(g.line); }
    function walkTo(cells, p, from, then) {
      stopWalk();
      if (!cells?.length || still()) { then(); return; }
      walking = { id: p.id, at: from }; let i = 0;
      const tick = () => {
        walkTimer = null;
        if (dead) return;
        if (i >= cells.length) { walking = null; then(); return; }
        const el = body.querySelector(`[data-player="${CSS_escape(p.id)}"]`), c = cells[i++];
        walking.at = c;
        if (el) { el.dataset.walking = ''; place(el, pointOf(g, c.x, c.z)); }
        sound('step');
        walkTimer = setT(tick, STEP_MS);
      };
      drawBoard(); tick();
    }
    const CSS_escape = (s) => (window.CSS?.escape ? window.CSS.escape(s) : String(s).replace(/"/g, '\\"'));
    function stopWalk() { if (walkTimer != null) { try { clearT(walkTimer); } catch { /* gone */ } walkTimer = null; } walking = null; }
    function act(a, arg) {
      if (dead) return;
      laps = 0; note = '';
      if (a === 'start') start(newGame({ players: players().map((p) => ({ ...p, playsAs: classNow(p) })), adventure: chosen().id, mode: cfg.mode, luck: cfg.luck }));
      else if (a === 'goon' && kept) {      // the way, and the classes, that are picked on this page, whatever it was started as
        const on = gameFrom(kept), here = players(), now = Object.fromEntries(on.players.map((p) => [p.id, here.some((x) => x.id === p.id) ? classNow(p) : p.playsAs]));
        start({ ...setClasses(on, now), mode: cfg.mode });
      }
      else if (a === 'mode') { cfg.mode = arg; save({ mode: arg }); render(); }
      else if (a === 'story') { cfg.adventure = arg; kept = gameFrom(games[arg]); save({ adventure: arg }); render(); }
      else if (a === 'look') { looking = arg; render(); }
      else if (a === 'be') { looks = { ...looks, [looking]: arg === 'own' ? '' : arg }; looking = null; save({ looks }); render(); }
      else if (a === 'looked') { looking = null; render(); }
      else if (a === 'class') { classing = arg; render(); }
      else if (a === 'play') { classes = { ...classes, [classing]: arg === 'mine' ? '' : arg }; classing = null; save({ classes }); render(); }
      else if (a === 'classed') { classing = null; render(); }
      else if (a === 'keep') { const p = players().find((x) => x.id === arg); if (p && canKeep(p)) keepIt(p); }
      else if (a === 'settings') openSettings();
      else if (a === 'own') buildYourOwn('adventure', { bus, source: GAME, backTo: TITLE, goTo: ctx.navigate || ((url) => { mount.ownerDocument.defaultView.location.href = url; }) });
      else if (a === 'setup') { stopWalk(); g = null; render(); }
      else if (g && a === 'go') {
        const p = playerNow(g), from = { x: p.x, z: p.z }, way = go(g, arg);
        if (way) { keep(); render(); say(g.line); walkTo(way, p, from, render); }
      } else if (g && a === 'do') {
        const was = g.board, what = choose(g, arg, rand);
        if (!what) return;
        stopWalk();
        if (what === 'end') countGame();
        sound(what); keep(); render(was !== g.board); say(g.line);
      }
    }
    function openSettings() {
      let opened = false;
      try { bus.publish(SYSTEM_TOPICS.settings, { from: GAME, claim() { opened = true; } }); } catch (err) { console.error(`${GAME}: settings`, err); }
      if (!opened) { note = 'There is no settings menu on this page.'; render(); }
    }
    /** An ending, on each player's own row (unlocks.js; what it earns is in unlockables.js). A guest has no row and keeps nothing. */
    function countGame() {
      const of = g; earned = '';
      if (given) return;
      if (typeof ctx.makeState !== 'function' || typeof ctx.makeEvents !== 'function' || typeof ctx.makePersonState !== 'function') return;
      for (const p of g.players) {
        const id = p.personId || (p.id === 'player' ? ctx.personId : null);
        if (!id) continue;
        let gate = null;
        const fail = (err) => console.error(`${GAME}: unlocks`, err);
        try {
          gate = createUnlockGate({ makeState: ctx.makeState, makeEvents: ctx.makeEvents, bus, makePersonState: ctx.makePersonState, personId: id });
          gate.load().then(() => gate.played(GAME, { endings: 1 })).then((got) => {
            if (dead || g !== of || !got?.length) return;
            earned = `${earned} ${p.name || 'You'} earned: ${got.map((e) => e.label).join(', ')}.`.trim(); render();
          }).catch(fail).finally(() => gate.destroy());
        } catch (err) { fail(err); gate?.destroy(); }
      }
    }

    // ---- stepping: the light moves by itself, only for somebody whose settings say so ----------------------------
    function stopLight() { if (lightTimer != null) { try { clearT(lightTimer); } catch { /* gone */ } lightTimer = null; } }
    function lightLater(first = false) {
      stopLight();
      if (dead || hidden || !steps() || cfg.light !== 'auto' || laps >= LAPS) return;
      lightTimer = setT(() => { lightTimer = null; moveLight(); }, cfg.lightMs + (first && g ? readingMs(g.line) : 0));
    }
    function moveLight() {
      if (dead || hidden || !steps()) return;
      const all = walk.stops(), was = all.indexOf(walk.current()), to = all.indexOf(walk.next());
      if (was >= 0 && to <= was) laps += 1;
      sayLit(); lightLater();
    }
    /** The words on a button, each part on its own ("Swing at it", "roll 3 or more"). */
    const partsOf = (b) => { const l = []; const walkIn = (n) => { if (n.nodeType === 3) { if (n.data.trim()) l.push(n.data.trim()); } else n.childNodes.forEach(walkIn); }; if (b) walkIn(b); return l; };
    const sayLit = () => { markLit(); if (steps()) say(walk.current()?.getAttribute('aria-label') || partsOf(walk.current()).join('. ')); };
    // ---- the bar's side (kiosk.js gameBarState): what it may show, a press there, and whether it is showing them ----
    const keyOf = (b) => `${b.dataset.act}:${b.dataset.arg || ''}`;
    const barList = () => (dead || !body || cfg.onBar === false ? [] : [...body.querySelectorAll('[data-bar]')]);
    function barButtons() {
      const lit = root?.dataset.by === 'switch' || steps() ? walk?.current() : null;
      const l = barList().map((b) => ({ key: keyOf(b), label: partsOf(b).join(' · '), on: b === lit }));
      return l.length ? l : null;
    }
    function tellBar() {
      const now = JSON.stringify(barButtons());
      if (now === told) return;
      told = now;
      try { bus.publish(SHELL_GAME_BAR_CHANGED, { id: ctx.instanceId || null }); } catch (err) { console.error(`${GAME}: bar`, err); }
    }
    function carry() {
      root?.toggleAttribute('data-carried', carried);
      for (const b of root?.querySelectorAll('[data-bar],.ba-gear') || []) { if (carried) b.tabIndex = -1; else b.removeAttribute('tabindex'); }      // the keyboard has them on the bar
    }
    /** The one on the board that the lit button is about. */
    function markLit(id = walk?.current()?.dataset.act === 'go' && (root.dataset.by === 'switch' || steps()) ? walk.current().dataset.arg : null) {
      for (const el of body.querySelectorAll('.ba-fig[data-lit]')) delete el.dataset.lit;
      if (id) { const el = body.querySelector(`.ba-fig[data-arg="${CSS_escape(id)}"]`); if (el) el.dataset.lit = ''; }
      tellBar();
    }

    // ---- drawing -------------------------------------------------------------------------------------------------
    const pic = () => pictureOf(adventureNow(g), g.board);
    function place(el, q, dx = 0) {
      const b = pic();
      el.style.left = `${(((q.x + dx - b.x) / b.w) * 100).toFixed(2)}%`; el.style.top = `${(((q.y - b.y) / b.h) * 100).toFixed(2)}%`;
    }
    function figureHtml(f, can) {
      const b = pic(), now = f.kind === 'player' && !g.end && f.player === playerNow(g);
      const at = walking && f.kind === 'player' && walking.id === f.id ? walking.at : f;
      const q = pointOf(g, at.x, at.z), dx = f.kind === 'player' && f.of > 1 ? (f.beside - (f.of - 1) / 2) * 20 : 0;
      const art = f.spot && { ...THINGS, ...adventureNow(g).art }, own = f.kind === 'foe' ? art[(f.asleep && f.spot.foe.artAsleep) || f.spot.foe.art] : art?.[f.spot.art];
      const d = f.kind === 'player' ? bodyOf(f.player) : f.kind === 'who' ? { html: poolSvg(f.spot.who, { pose: 'talk' }), ...PERSON }
        : own ? { html: own.svg, w: own.w, h: own.h } : { html: watchSvg({ asleep: f.asleep, captain: f.spot.foe?.captain }), ...WATCH_BOX };
      const style = `left:${(((q.x + dx - b.x) / b.w) * 100).toFixed(2)}%;top:${(((q.y - b.y) / b.h) * 100).toFixed(2)}%;width:${((d.w / b.w) * 100).toFixed(2)}%;height:${((d.h / b.h) * 100).toFixed(2)}%`;
      const inner = `<span class="ba-foot"></span><span class="ba-in">${d.html}</span>`;
      const press = can.has(f.id) && !f.asleep;
      const words = f.kind === 'player' ? (g.players.length > 1 ? esc(f.player.name) : '') : f.asleep ? '' : `${esc(f.spot.label.replace(/^The (.)/, (_, c) => c.toUpperCase()))}${f.hearts ? ` ${heartsHtml({ left: f.hearts, most: f.spot.foe.hearts })}` : ''}`;
      const under = f.kind === 'art' && g.players.some((p) => p.x === f.x && p.z === f.z);      // its name would be written across whoever stands on it
      const tag = words && !under && (press || f.kind !== 'art') ? `<span class="ba-tag">${words}</span>` : '';
      // The same moves as the buttons beside the board, so they are out of the walk, the tab order and what is read out.
      return press ? `<button type="button" class="ba-fig" data-walk-skip tabindex="-1" aria-hidden="true" data-act="go" data-arg="${esc(f.id)}" style="${style}">${inner}${tag}</button>`
        : `<span class="ba-fig" aria-hidden="true"${f.kind === 'player' ? ` data-player="${esc(f.id)}"` : ''}${now ? ' data-now' : ''} style="${style}">${inner}${tag}</span>`;
    }
    function drawBoard() {
      const map = body.querySelector('[data-map]');
      if (!map || !g) return;
      const b = pic(), k = `${g.adventure}/${g.board}`;
      if (map.dataset.map !== k) {
        map.dataset.map = k; map.style.setProperty('--ar', (b.w / b.h).toFixed(4)); map.style.setProperty('--mm', `calc(var(--w) / ${b.w.toFixed(1)})`);
        map.querySelector('[data-ground]').innerHTML = b.svg;
      }
      const can = new Set(g.end ? [] : placesNow(g).map((p) => p.spot.id));
      map.querySelector('[data-figures]').innerHTML = figuresNow(g).map((f) => figureHtml(f, can)).join('');
      map.setAttribute('aria-label', `${sceneNow(g).name}. Here: ${figuresNow(g).map((f) => (f.kind === 'player' ? f.player.name || 'you' : `${f.spot.label}${f.asleep ? ', asleep' : ''}`)).join(', ')}.`);
      markLit();
    }
    function sideHtml() {
      const many = g.players.length > 1, spot = spotNow(g), bag = bagWords(g), fight = g.mode === 'fight';
      const hearts = (p) => (fight ? ` ${heartsHtml({ left: p.hearts, most: HEARTS })}` : '');
      const p = playerNow(g);
      const top = `<p class="ba-where">${esc(sceneNow(g).name)} · ${MODE_WORDS[g.mode]}</p>`;
      const line = `<p class="ba-say" role="status" aria-live="polite">${esc(g.line)}</p>`;
      if (g.end) {
        return `${top}<h2 class="ba-end">${esc(adventureNow(g).endings[g.end].title)}</h2>${line}<p class="ba-say">${esc(earned || 'There are other ways it can end.')}</p>`
          + `<div class="ba-do">${button('setup', 'Play again', { main: true, bar: true })}</div>`;
      }
      const turn = many || fight ? `<p class="ba-turn">${many ? `${faceOf(p)}${esc(turnWords(p))}` : 'Your hearts'}${hearts(p)}</p>` : '';
      const list = spot ? choicesNow(g).map((c, i) => button('do', `${esc(c.label)}${c.need ? `<small>${c.need <= 1 ? 'any roll works' : c.need >= DIE ? `roll a ${DIE}` : `roll ${c.need} or more`}${c.good ? `, easier for ${aClass(p.playsAs)}` : ''}</small>` : ''}`, { arg: c.id, main: !i, say: c.label, bar: true }))
        : placesNow(g).map((x, i) => { const label = `${x.spot.who ? 'Talk to ' : ''}${x.spot.label}`; return button('go', `${esc(label)}${foeHearts(g, x.spot) ? '<small>you can fight it</small>' : ''}`, { arg: x.spot.id, main: !i, say: label, bar: true }); });
      return `${top}${line}${turn}${spot ? '' : '<p class="ba-bag">Where to?</p>'}<div class="ba-do${spot ? '' : ' ba-go'}">${list.join('')}</div>${bag ? `<p class="ba-bag">You have: ${esc(bag)}.</p>` : ''}`
        + `<div class="ba-do">${button('setup', 'Stop for now', { bar: true })}</div>${note ? `<p class="ba-bag" role="status">${esc(note)}</p>` : ''}`;
    }
    function setupHtml() {
      const ps = players(), a = chosen(), many = ps.length > 1, foes = foesIn(a).length;
      const fights = cfg.mode !== 'fight' ? '' : !foes ? ' Nobody in this one will fight, so it plays the same as No fights.' : foes === 1 ? ' There is 1 to fight in this one.' : ` There are ${foes} to fight in this one.`;
      return `<div class="ba-page">${!given && ADVENTURES.length > 1 ? `<div class="ba-row" role="group" aria-label="Which adventure">${ADVENTURES.map((x) => button('story', `${esc(x.title)}<small>${boardsIn(x)} boards${games[x.id] ? ', part way' : ''}</small>`, { arg: x.id, pressed: x === a })).join('')}</div>` : ''}<h2>${esc(a.title)}</h2><p>${esc(a.about)}</p>`
        + `<div class="ba-row">${ps.map((p) => button('look', `<span class="ba-who">${faceOf(p)}<span>${many ? `${esc(p.name)}: ` : 'You are '}${esc(lookNow(p) === 'own' ? (many ? 'own avatar' : 'yourself') : LOOKS.find((l) => l.id === lookNow(p)).name)}<small>Change</small></span></span>`, { arg: p.id })).join('')}</div>`
        + `<div class="ba-row">${ps.map((p) => button('class', `${many ? `${esc(p.name)}’s class: ` : 'Class: '}${esc(className(p))}<small>${classNow(p) ? 'Change' : 'Pick one, if you like'}</small>`, { arg: p.id })
          + (canKeep(p) ? button('keep', classNow(p) ? `Be ${aClass(classNow(p))} in every game` : 'Have no class in every game', { arg: p.id }) : '')).join('')}</div>`
        + `<div class="ba-row" role="group" aria-label="How to play">${MODES.map((m) => button('mode', MODE_WORDS[m], { arg: m, pressed: m === cfg.mode })).join('')}</div><p data-mode-note>${MODE_NOTES[cfg.mode]}${fights}</p>`
        + `<div class="ba-row">${kept ? button('goon', 'Go on', { cls: 'gs-btn', main: true, bar: true }) : ''}${button('start', kept ? 'Start again' : 'Start', { cls: 'gs-btn', main: !kept, bar: true })}${given ? '' : button('own', 'Build your own', { bar: true })}</div>${note ? `<p role="status">${esc(note)}</p>` : ''}</div>`;
    }
    function looksHtml() {
      const ps = players(), p = ps.find((x) => x.id === looking), mine = lookNow(p), taken = new Set(ps.filter((x) => x !== p).map((x) => lookNow(x)));
      const one = (id, name, face) => button('be', `${face}<span>${esc(name)}</span>`, { arg: id, pressed: id === mine, main: id === mine });
      return `<div class="ba-page"><h2>${p.name && ps.length > 1 ? `Who will ${esc(p.name)} be?` : 'Who will you be?'}</h2><div class="ba-looks">${hasOwn(p) ? one('own', 'Own avatar', faceOf(p, 'own')) : ''}`
        + `${LOOKS.filter((l) => !isMet(l.id) && !(taken.has(l.id))).map((l) => one(l.id, l.name, faceOf(p, l.id))).join('')}</div>${button('looked', 'Back', { bar: true })}</div>`;
    }
    function classesHtml() {
      const ps = players(), p = ps.find((x) => x.id === classing), mine = ownClass(p), set = classes[p.id] || '', now = classNow(p);
      const one = (id, name, about, on) => button('play', `${esc(name)}<small>${esc(about)}</small>`, { arg: id, pressed: on, main: on });
      return `<div class="ba-page"><h2>${p.name && ps.length > 1 ? `What will ${esc(p.name)} be?` : 'What will you be?'}</h2><p>For this game. Nobody needs a class.${cfg.mode === 'story' ? ' In Just the story nothing is rolled, so it is only for fun.' : ''}</p><div class="ba-looks ba-classes">`
        + `${mine ? one('mine', `${classOf(mine).name}, as everywhere`, CLASS_NOTES[mine], !set) : ''}${one('none', 'No class', 'Play as you always have.', !now)}`
        + `${CLASSES.filter((c) => c.id !== mine).map((c) => one(c.id, c.name, `${c.about} Carries ${c.carries}. ${CLASS_NOTES[c.id]}`, now === c.id)).join('')}</div>${button('classed', 'Back', { bar: true })}</div>`;
    }
    function render() {
      if (dead || !root) return;
      handOver();
      if (looking && (g || !players().some((p) => p.id === looking))) looking = null;
      if (classing && (g || !players().some((p) => p.id === classing))) classing = null;
      root.toggleAttribute('data-steps', steps());
      const at = g ? 'game' : looking ? 'looks' : classing ? 'classes' : 'setup';
      const lit = walk.current(), was = at === stage && lit ? [lit.dataset.act, lit.dataset.arg] : null;
      const had = body.contains(root.ownerDocument.activeElement);
      if (at === 'game') {
        if (stage !== 'game') body.innerHTML = '<div class="ba-game"><div class="ba-map" data-map role="img"><div data-ground></div><div data-figures></div></div><div class="ba-side" data-side></div></div>';
        drawBoard();
        const side = body.querySelector('[data-side]'), html = sideHtml();
        if (side.dataset.html !== html) { side.innerHTML = html; side.dataset.html = html; side.scrollTop = 0; }
      } else body.innerHTML = at === 'looks' ? looksHtml() : at === 'classes' ? classesHtml() : setupHtml();
      stage = at;
      carry();
      const same = was && [...body.querySelectorAll('[data-act]:not([data-walk-skip])')].find((b) => b.dataset.act === was[0] && b.dataset.arg === was[1] && was[0] !== 'do');
      const to = same || body.querySelector('[data-main]');
      walk.light(to);
      if (had && to && !body.contains(root.ownerDocument.activeElement)) to.focus({ preventScroll: true });      // a keyboard keeps its place when the buttons change
      markLit();
      lightLater(true);
    }
    function onClick(e) {
      const t = e.target instanceof Element ? e.target : null, b = t?.closest('[data-act]');
      if (b && root.contains(b)) { act(b.dataset.act, b.dataset.arg); return; }
      // An empty space on the board: walk there.
      const map = t?.closest('[data-map]');
      if (!map || !g || g.end || spotNow(g)?.foe) return;
      const r = map.getBoundingClientRect(), v = pic();
      const c = cellNear(g, v.x + ((e.clientX - r.left) / r.width) * v.w, v.y + ((e.clientY - r.top) / r.height) * v.h, 40);
      const p = playerNow(g), from = { x: p.x, z: p.z }, way = c && stroll(g, c.x, c.z);
      if (way) { keep(); render(); walkTo(way, p, from, render); }
    }

    return {
      __probe: () => ({ g, cfg: { ...cfg }, looks: { ...looks }, classes: { ...classes }, kept, stage, walking, laps, timed: lightTimer != null, lit: walk?.current() || null }),
      __act: act,
      barButtons,
      barPress(key) { const b = barList().find((x) => keyOf(x) === key); if (b) act(b.dataset.act, b.dataset.arg); },
      barCarries(on) { if (carried === !!on) return; carried = !!on; carry(); lightLater(); },
      init() {
        const doc = mount.ownerDocument;
        ensureStyle(doc); ensureStartStyle(doc);
        mount.innerHTML = `<div class="ba" data-ba aria-label="${TITLE}"><div data-body style="height:100%"></div>${button('settings', '⚙', { cls: 'n-btn is-game ba-gear', name: 'Settings' })}</div>`;
        root = mount.querySelector('[data-ba]'); body = root.querySelector('[data-body]');
        root.addEventListener('click', onClick);
        root.addEventListener('pointerdown', () => { delete root.dataset.by; });
        root.addEventListener('pointerover', (e) => { const b = e.target.closest?.('.ba-side [data-act="go"]'); markLit(b ? b.dataset.arg : undefined); });
        walk = createControlWalk(root);
        const via = (verb) => () => { root.dataset.by = 'switch'; laps = 0; walk[verb](); if (verb === 'select') { if (lightTimer == null) lightLater(); } else { sayLit(); lightLater(); } };      // a press that changed the page set its own light, with time to read
        offs.push(bindWalk(bus, GAME, { next: via('next'), prev: via('prev'), select: via('select') }));
        offs.push(bus.subscribe(`${GAME}/back`, () => { if (looking) act('looked'); else if (classing) act('classed'); else if (g && !g.end && spotNow(g)) act('do', 'on'); else if (g) act('setup'); }));
        try {
          if (typeof ctx.makePersonState === 'function') {
            avatars = createAvatarCache({ makePersonState: ctx.makePersonState, user: ctx.user || null, ...(typeof ctx.avatarContext === 'function' ? { context: () => ctx.avatarContext() } : {}) });
            offs.push(avatars.subscribe(() => { if (!dead) render(); }), avatars.bindErrors(root));
          }
        } catch (err) { console.error(`${GAME}: avatars`, err); avatars = null; }
        tones = createGameTones({ audio: ctx.audio || null, audioId: `${GAME}:${ctx.instanceId || 'x'}`, volume: 0.5, ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {}) });
        tones.setActive(true);
        unSpeaker = followPanelSpeaker(state, () => [tones]);
        plays.watch({ topics: ['next', 'prev', 'select'].map((v) => `${GAME}/${v}`), mount, when: () => !!g && !g.end });
        const apply = (s = {}) => {
          const n = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) n[k] = s[k];
          if (!MODES.includes(n.mode)) n.mode = DEFAULTS.mode;
          n.lightMs = Math.max(1000, Number(n.lightMs) || DEFAULTS.lightMs);
          cfg = n;
          if (s.looks && typeof s.looks === 'object') looks = { ...s.looks };
          if (s.classes && typeof s.classes === 'object') classes = { ...s.classes };
          if (s.games && typeof s.games === 'object') games = { ...s.games };
          if (!g) kept = gameFrom(games[chosen().id]);
        };
        apply(state?.get?.() || {});
        const off = state?.subscribe?.((s) => { apply(s || {}); render(); });
        if (typeof off === 'function') offs.push(off);
        render();
      },
      onHide() { hidden = true; stopLight(); plays.rest(); tones?.setActive(false); try { state?.flush?.(); } catch { /* fine */ } },
      onShow() { hidden = false; tones?.setActive(true); lightLater(); },
      destroy() {
        dead = true; stopWalk(); stopLight();
        for (const f of offs.splice(0)) { try { f?.(); } catch { /* gone */ } }
        root?.removeEventListener('click', onClick);
        try { if (lastSaid) ctx.output?.cancel?.(lastSaid); } catch { /* gone */ }
        try { unSpeaker?.(); } catch { /* gone */ }
        for (const h of [walk, plays, tones, avatars, bag]) { try { h?.destroy?.(); } catch { /* gone */ } }
      },
    };
  },
);
