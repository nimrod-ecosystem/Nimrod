// modules/party_board.js — THE PARTY BOARD GAME: roll, move round a loop of bricks, and play for stars (row 2.774, beta).
//
// Mike, 2026-12-24: *"each person could choose what they want on their own"*, *"okay, the kids do the mini games and the adults do
// trivia"*. The rules and the name are ../party_board.js. This is the panel: who plays and how, the board, and the challenge.
//
// A CHALLENGE IS ANOTHER GAME'S, PLAYED FOR ONE ROUND. The game is mounted in this panel with `ctx.round = { level, player,
// limitMs, done(result) }` and reports 0 to 3 stars once (agreed with the game jam's thread). Today both kinds are Quiz mix's, each
// player at their own level: "Questions" is trivia, math, words, spelling and names; "Mini games" is its brain and thinking games.
// The jam's games join "Mini games" once they can report a round.
//
// ONE SWITCH PLAYS IT. The button that goes on is lit already, so a press is enough; a turn walks the others (control_walk.js).
// During a challenge every press goes to the game being played.
// NOTHING IS TIMED, so nobody is hurried and a game left alone waits. It is kept after every turn: opening the panel again offers
// to go on. `back`, or "Leave this challenge", ends a challenge with the turn, so one that cannot be played strands nobody.
//
// PHONES AS CONTROLLERS (row 2.785, phone_pads.js). "Play with phones" is a screen with a square to scan. A phone shows the buttons the
// board shows, for the player whose turn it is; whoever has no phone plays on the TV, which keeps every button.
//
// DEFAULTS, argued (each a setting): 5 rounds, since ten with four people is 120 questions. Three questions, one for each star.

import { registerModule, mountModule, extendCtx } from '../module.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { resolvePlayers } from '../adaptive_play.js';
import { hasTeams, teamLook } from '../teams.js';
import { createGameTones } from '../game_tones.js';
import { followPanelSpeaker } from '../speakers.js';
import { createPlayWatch, ensureStartStyle, PLAY_STATE_TOPIC } from '../game_start.js';
import { ensureBrickFaceStyle } from '../brick_face.js';
import { SYSTEM_TOPICS, verbTarget } from '../actions.js';
import { createUnlockGate } from '../unlocks.js';
import { LOOKS, lookOf, lookFace } from '../player_looks.js';
import { createAvatarCache, avatarHtml } from '../avatar_display.js';
import { playableBoards, boardFor, boardView, SHARED_KEY } from '../party_boards.js';
import { ROUND_MS, miniGame, MINI_GAMES } from '../mini_games.js';
import { createShown } from '../shown.js';
import { SCORE_TOPIC } from '../score_source.js';
import { esc } from '../quiz_flow.js';
import { reducedMotionOf } from '../game_kit.js';
import { memoryState } from '../memory_state.js';
import { createRollListener } from '../spoken_roll.js';
import { createPhonePads, buttonsIn, challengeOffer, isPhonePlayer } from '../phone_pads.js';
import { GAME as QUIZ, USE_KEYS } from './quiz_mix.js';
import './switchboard.js';     // the mini games (mini_games.js): a page with this game has them
import './beanstalk.js';
import './postcard_train.js';
import './lamplighter.js';
import './lighthouse.js';
import './quick_change.js';
import {
  TITLE, SIDE, DIE, BOARD, PLAYERS_MAX, ENDS, LENGTH, STARS_MAX, worthAt, roadOf, waysNow, choose, starsFor, roundWords, SPACE_WORDS, PLAYS, PLAY_WORDS, playOf, cellOf, newGame, playerNow, roll, step, begin, finish, next, table,
  nameOf, earnedWords, lineFor, gameFrom, starWords,
} from '../party_board.js';

export const GAME = 'party_board';
export const STEP_MS = 380;            // one space: slow enough to count along
export const DEFAULTS = Object.freeze({ players: '', board: 'loop', end: 'rounds', rounds: LENGTH.rounds, goal: LENGTH.goal, questions: 3, speak: true, sounds: true, realDice: false, alsoHere: false });
const LOOP_NAME = 'The loop';
/** Which of Quiz mix's games each kind of challenge draws on. */
export const KIND_SOURCES = Object.freeze({
  questions: Object.freeze(['trivia', 'math', 'words', 'spelling', 'name', 'wordgames']),
  games: Object.freeze(['brain', 'think']),
});
const SETTINGS = [
  { key: 'players', label: 'Players', kind: 'players', default: '', level: 'essential', max: PLAYERS_MAX,
    note: 'One to eight, each for themselves or in teams. Used by the next new game.' },
  { key: 'board', label: 'The board', kind: 'choice', default: 'loop', level: 'essential',
    options: [{ value: 'loop', label: LOOP_NAME }, ...playableBoards().map((b) => ({ value: b.id, label: b.name }))],
    note: 'A board you made in the Brick builder can be picked before a game starts, once its road goes round. Used by the next new game.' },
  { key: 'end', label: 'The game ends', kind: 'choice', default: 'rounds', level: 'essential',
    options: [{ value: 'rounds', label: 'After so many rounds' }, { value: 'stars', label: 'When somebody has so many stars' }],
    note: 'The last round is played out, so everybody has as many turns. Used by the next new game.' },
  { key: 'rounds', label: 'Rounds in a game', kind: 'number', default: LENGTH.rounds, min: LENGTH.min, max: LENGTH.max, step: 1, level: 'essential',
    note: 'A round is one turn for everybody. Used by the next new game.' },
  { key: 'goal', label: 'Stars to win', kind: 'number', default: LENGTH.goal, min: LENGTH.min, max: LENGTH.max, step: 1, level: 'essential',
    note: 'For a game that ends when somebody has so many stars. A team counts its stars together.' },
  { key: 'questions', label: 'Questions in a challenge', kind: 'choice', default: 3, level: 'standard',
    options: [1, 2, 3].map((v) => ({ value: v, label: String(v) })), note: 'Each right answer is a star, or more on a space worth 4 or 5.' },
  { key: 'realDice', label: 'The die', default: false, level: 'standard', onLabel: 'We roll a real one', offLabel: 'On the screen',
    note: 'Roll a real die, and say it: “I rolled a 6”, “Betty rolled a 3”. Or press the number. Hearing it needs “Spoken commands”, under Voice.' },
  { key: 'alsoHere', label: 'With phones, this screen has a player too', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'Only the phones play',
    note: 'For when nobody is chosen in Players. Choose people there and they always play, on this screen or on their phone.' },
  { key: 'speak', label: 'Say whose turn it is and what happened', default: true, level: 'standard', onLabel: 'Said aloud', offLabel: 'Only shown' },
  { key: 'sounds', label: 'Sounds', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off' },
];
const TONES = { roll: [330, 120, 'triangle'], step: [440, 60, 'sine'], star: [659, 320, 'triangle'], over: [784, 420, 'triangle'] };
const MARKS = { start: 'Start', challenge: '?', bonus: '★', surprise: '!' };
const COLOURS = { challenge: 0, bonus: 1, surprise: 2, start: 3 };

/** The settings Quiz mix is opened with for one challenge. Points are the screen's person's, as in Quiz mix itself. PURE. */
export function challengeSettings({ kind, seat, questions = 3, speak = true, sayChoice = false }) {
  const use = KIND_SOURCES[kind] || KIND_SOURCES.questions;
  return { players: [seat], rounds: questions, autostart: true, attract: false, speak, sayChoice, ownScore: 'off', doneLine: '',
    roundLine: 'Question {round} of {rounds}: {category}.', ...(seat.kind === 'self' ? {} : { correctPoints: 0 }),
    ...Object.fromEntries(Object.entries(USE_KEYS).map(([id, key]) => [key, use.includes(id)])) };
}
/** The seat (player_picker.js) a resolved player came from. PURE. */
export function seatOf(p, personId = null) {
  if (p.id === 'player' || (personId && p.personId === personId)) return { kind: 'self' };
  return p.personId ? { kind: 'person', id: p.personId, name: p.name } : { kind: 'guest', name: p.name || 'Guest' };
}

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const dieHtml = (n) => `<div class="pb-die" data-die="${n || ''}" role="img" aria-label="${n ? `The die shows ${n}` : 'The die'}">${
  Array.from({ length: 9 }, (_, i) => `<i${PIPS[n]?.includes(i) ? ' data-on' : ''}></i>`).join('')}</div>`;
/** The site's buttons (buttons.css): a game's own control, sized to this panel by `.pb-btn`; what starts a game is game_start.js's Start. */
const BTN = 'n-btn is-game pb-btn', START_BTN = 'gs-btn';
const button = (act, label, { main = false, arg = '', name = '' } = {}) => `<button type="button" class="${['start', 'goon', 'setup'].includes(act) ? START_BTN : BTN}" data-act="${act}"${name ? ` aria-label="${esc(name)}"` : ''}${arg !== '' ? ` data-arg="${esc(arg)}"` : ''}${main ? ' data-main' : ''}>${label}</button>`;
/** How many pieces a space shows before it says how many more: four fit side by side on a phone's space. */
const PIECES_SHOWN = 4;
/** The ways on where a road splits, on the board and on their buttons. A letter and not left or right: the board is seen from a corner. Three is the most there can be. */
const WAYS = ['A', 'B', 'C'];
const initialOf = (p) => (p.name || 'You').trim()[0].toUpperCase();
/** A player's piece: their face (`face`, markup) or an initial, a border of its own (the second four are filled in), and the team's shape when there are teams, so color is never the only sign. */
const pieceHtml = (p, face) => `<span class="pb-piece" data-p="${p.index % PLAYERS_MAX}"${face ? ' data-face' : ''}>${face ? `<span class="pb-face">${face}</span>` : ''}${esc(p.team ? teamLook(p.team)?.mark || '' : '')}${face ? '' : esc(initialOf(p))}</span>`;

const STYLE_ID = 'party-board-style';
const CSS = `
.pb{position:relative;width:100%;height:100%;min-height:0;container-type:size;color:var(--text);font-family:var(--font)}
.pb *{box-sizing:border-box}
.pb [hidden]{display:none !important}
.pb:is([data-by="switch"],[data-steps]) .is-scan{outline:4px solid var(--scan-ring,var(--focus,currentColor));outline-offset:3px}
.pb:not([data-by="switch"],[data-steps]) .is-scan:not(:focus-visible){outline:none}
.pb-setup{height:100%;overflow:auto;display:grid;align-content:safe center;justify-items:center;gap:.7rem;padding:1rem;text-align:center}
.pb-setup h2{margin:0;font-size:clamp(24px,8cqmin,56px);color:var(--text-strong)}
.pb-setup p{margin:0;max-width:34em}
.pb-btn{min-width:max(48px,11cqmin);padding:2.6cqmin 3.5cqmin;font-size:clamp(16px,5cqmin,62px);line-height:1;white-space:nowrap}
/* Real dice: the six numbers, to press instead of saying one, three to a row so they fit on a phone's board. */
.pb-nums{display:flex;flex-wrap:wrap;gap:.35rem;justify-content:center;max-width:15rem}
.pb-nums .pb-btn{min-width:0;padding:0;flex:0 0 30%;font-size:clamp(16px,4cqmin,28px)}
.pb-hear{margin:0;font-size:clamp(12px,calc(var(--w)*.03),20px);line-height:1.25}
.pb-who{display:grid;gap:.5rem;width:fit-content;min-width:min(100%,24rem);max-width:100%}
.pb-who[data-many]{grid-template-columns:1fr 1fr;width:min(100%,40rem)}
.pb-setup .qm-lobby{justify-content:center;align-items:center;font-size:clamp(14px,3cqmin,24px)}
.pb-row{display:flex;flex-wrap:wrap;gap:.6rem;justify-content:center}
.pb-game{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.5rem;padding:4px}
.pb-board{--w:min(100cqw - 8px, 100cqh - 5.5rem);width:var(--w);height:var(--w);flex:none;display:grid;gap:3px;
  grid-template:repeat(${SIDE},minmax(0,1fr)) / repeat(${SIDE},minmax(0,1fr))}
.pb-space{position:relative;display:grid;place-items:center;min-width:0;min-height:0}
.pb-space[data-here]{outline:3px solid var(--text-strong,currentColor);outline-offset:-1px}
.pb-mark{padding:.05em .4em;border-radius:999px;background:var(--surface);color:var(--text-strong);font-weight:800;font-size:clamp(10px,calc(var(--w)*.035),30px)}
.pb-space:has(.pb-piece) .pb-mark{visibility:hidden}
.pb-pieces .pb-piece{font-size:clamp(8px,calc(var(--w)*.032),26px);border-width:clamp(1px,calc(var(--w)*.008),3px);padding:0 .1em}
.pb-pieces{position:absolute;inset:0;display:flex;flex-wrap:wrap;gap:0;align-content:center;justify-content:center}
.pb-piece{display:inline-grid;place-items:center;min-width:1.75em;height:1.75em;padding:0 .2em;border-radius:999px;font-weight:800;
  font-size:clamp(11px,calc(var(--w,300px)*.032),26px);line-height:1;background:var(--surface);color:var(--text-strong);border:3px solid var(--text-strong,currentColor)}
.pb-piece[data-p="1"],.pb-piece[data-p="5"]{border-style:double}
.pb-piece[data-p="2"],.pb-piece[data-p="6"]{border-style:dashed}
.pb-piece[data-p="3"],.pb-piece[data-p="7"]{border-style:dotted}
.pb-piece[data-p="4"],.pb-piece[data-p="5"],.pb-piece[data-p="6"],.pb-piece[data-p="7"]{background:var(--text-strong);color:var(--surface);border-color:var(--surface)}
.pb-more{border-width:0}
.pb-piece[data-face]{display:inline-flex;align-items:center;justify-content:center;min-width:0;padding:0;overflow:hidden}
.pb-face{display:block;flex:none;height:100%;aspect-ratio:1;overflow:hidden;border-radius:50%;line-height:0;background:var(--surface)}
.pb-face>*{display:block !important;width:100% !important;height:100% !important;margin:0 !important}
.pb-map .pb-piece[data-face]{font-size:clamp(11px,calc(var(--w)*.03),30px)}
.pb-one{display:flex;gap:.5rem}
.pb-one .pb-btn[data-act="pick"]{flex:1;min-width:0}
.pb-one .pb-btn[data-act="look"]{flex:none;display:grid;place-items:center;min-width:3.4em;padding:.2em .4em}
.pb-one .pb-piece{font-size:22px}
.pb-looks{display:grid;grid-template-columns:repeat(auto-fill,minmax(6.5rem,1fr));gap:.5rem;width:min(100%,56rem)}
.pb-looks .pb-btn{display:flex;flex-direction:column;align-items:center;gap:.2rem;padding:.4rem .2rem;font-size:15px;min-width:0;white-space:normal;line-height:1.1}
.pb-looks .pb-face{width:64px;height:64px;font-size:36px}
.pb-looks .pb-initial{display:grid !important;place-items:center;font-weight:800;line-height:1}
.pb-looks .pb-btn[aria-pressed="true"]{outline:4px solid var(--text-strong,currentColor);outline-offset:-4px}
/* A board built from bricks: its picture, with the pieces and the ways on laid over it. */
.pb-map{position:relative;flex:none;--w:min(100cqw - 8px, (100cqh - 12.5rem) * var(--ar));width:var(--w);aspect-ratio:var(--ar)}
.pb-map svg{display:block;width:100%;height:100%}
.pb-on{position:absolute;transform:translate(-50%,-62%);display:flex;flex-wrap:wrap;justify-content:center;width:calc(var(--w)*.075)}
.pb-on .pb-piece{font-size:clamp(9px,calc(var(--w)*.02),20px);border-width:clamp(1px,calc(var(--w)*.004),3px);padding:0 .1em}
.pb-on[data-here]{z-index:1}
.pb-on[data-here] .pb-piece:first-child{outline:3px solid var(--surface);box-shadow:0 0 0 5px var(--text-strong,currentColor)}
.pb-way{z-index:2;width:auto;padding:.05em .45em;border-radius:.3em;background:var(--text-strong);color:var(--surface);font-weight:800;font-size:clamp(13px,calc(var(--w)*.032),30px)}
.pb-side{display:flex;flex-direction:column;align-items:center;gap:.4rem;min-width:0}
.pb-side .pb-mid{--w:min(100cqw,30rem);gap:.4rem;max-width:100%}
.pb-side .pb-mid>*{max-width:100%}
.pb-side .pb-die{display:none}
.pb-ways{display:flex;flex-wrap:wrap;gap:.5rem;justify-content:center}
.pb-mid{grid-area:2 / 2 / ${SIDE} / ${SIDE};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--w)*.025);padding:4px;text-align:center;min-width:0}
.pb-round{margin:0;font-size:clamp(12px,calc(var(--w)*.03),22px)}
.pb-say{margin:0;font-weight:700;color:var(--text-strong);font-size:clamp(15px,calc(var(--w)*.045),34px);line-height:1.2}
.pb-die{flex:none;display:grid;grid-template:repeat(3,1fr) / repeat(3,1fr);width:calc(var(--w)*.16);height:calc(var(--w)*.16);padding:calc(var(--w)*.018);border-radius:18%;
  background:var(--surface);border:3px solid var(--text-strong,currentColor)}
.pb-die i{width:62%;height:62%;place-self:center;border-radius:50%}
.pb-die i[data-on]{background:var(--text-strong,currentColor)}
.pb-table{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.3rem .9rem;justify-content:center;max-height:4.8rem;overflow:auto}
.pb-game[data-many] .pb-board{--w:min(100cqw - 8px, 100cqh - 8.5rem)}
.pb-game[data-many] .pb-table{max-height:7.8rem;gap:.15rem .8rem}
.pb-table li{display:flex;gap:.35em;align-items:center;font-size:clamp(14px,2.6cqmin,24px)}
.pb-table li[data-now]{font-weight:800;text-decoration:underline;text-underline-offset:.25em}
/* A small panel: the words say the number, so the die gives its room to them and the button. */
@container (max-height: 400px){.pb-die,.pb-hear:not([data-note]),.pb-mid:has(.pb-nums) .pb-round{display:none} .pb-mid{gap:5px} .pb-pieces .pb-piece{min-width:1.6em;height:1.6em;padding:0}
  .pb-pieces .pb-piece[data-face]{border-width:0;min-width:0}}
@container (min-aspect-ratio: 5/4){
  .pb-game{flex-direction:row;gap:1rem}
  .pb-board,.pb-game[data-many] .pb-board{--w:min(100cqh - 8px, 100cqw - 13rem)}
  .pb-game[data-many] .pb-table{max-height:100%}
  .pb-table{flex-direction:column;flex-wrap:nowrap;max-height:100%;width:11rem;justify-content:flex-start}
  .pb-map{--w:min(100cqw - 17rem, (100cqh - 8px) * var(--ar))}
  .pb-side{flex:none;width:16rem;max-height:100%;overflow:hidden auto}
  .pb-side .pb-mid{--w:16rem;width:100%}
  .pb-side .pb-say{font-size:clamp(15px,3.4cqmin,24px)}
  .pb-side .pb-btn,.pb-side .gs-btn{font-size:clamp(16px,3.2cqmin,24px);width:100%;padding-inline:.5em}
  .pb-side .pb-nums .pb-btn{width:auto}
  .pb-ways{width:100%}
}
.pb-play{height:100%;display:grid;grid-template-rows:auto minmax(0,1fr)}
.pb-top{display:flex;flex-wrap:wrap;gap:.3rem 1rem;align-items:center;justify-content:space-between;padding:.3rem .6rem;border-bottom:2px solid var(--border)}
.pb-top p{margin:0;font-weight:700}
.pb-inner{position:relative;min-height:0}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

/** The bus as the challenge has it: its score and its "being played" are this panel's to say, so they stop here. */
function innerBus(bus) {
  const quiet = new Set([SCORE_TOPIC, PLAY_STATE_TOPIC]);
  const wrap = (b) => ({ ...b, publish: (t, p, m) => { if (!quiet.has(t)) b.publish(t, p, m); }, scope: (id) => wrap(b.scope(id)) });
  return wrap(bus);
}

registerModule(
  { type: GAME, title: TITLE, core: 'new', routesSound: true,
    description: 'A board game for one to eight, each for themselves or in teams. Roll, move round the bricks, and play mini games or '
      + 'answer questions for stars. Each player picks which, and plays at their own level.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    const dealt = createShown(ctx, 'mini-games', { rand });      // each mini game once before one comes back, over boards too
    const setT = typeof ctx.setTimer === 'function' ? ctx.setTimer : (fn, ms) => setTimeout(fn, ms);
    const clearT = typeof ctx.clearTimer === 'function' ? ctx.clearTimer : (h) => clearTimeout(h);
    const still = reducedMotionOf(ctx);
    let cfg = { ...DEFAULTS }, picks = {}, kept = null, g = null;
    let root = null, walk = null, tones = null, inner = null, innerType = null, builds = null, view = null, looks = {}, looking = null, avatars = null, moveTimer = null, unSpeaker = null, dead = false, hidden = false;
    let drawn = '', stage = '', lastSaid = null;
    const offs = [];
    const plays = createPlayWatch(bus, ctx);

    const own = () => { try { return resolvePlayers(cfg.players, { personId: ctx.personId || null, host: ctx.screenPlayers || null, max: PLAYERS_MAX }); } catch { return [{ id: 'player', name: '', index: 0 }]; } };
    // ---- phones (phone_pads.js) ----
    /** What players chose: the ones from phones, kept only inside a game that is not finished, or everybody else. */
    const ofPhones = (o, phones) => Object.fromEntries(Object.entries(o).filter(([id]) => isPhonePlayer(id) === phones));
    const picksOf = (phones) => ofPhones(picks, phones);
    let phoneScreen = false, phoneAsk = false;      // phoneAsk: opened during a game because somebody was asking, so it closes once they are answered
    const screenName = () => { try { return ctx.screenPlayers?.self?.()?.name || 'This screen'; } catch { return 'This screen'; } };
    /** Nobody chosen: the one player is whoever is at the screen. With phones it is usually only the TV. */
    const ownWithPhones = () => { const p = own(); return p.length > 1 || p[0]?.name ? p : cfg.alsoHere ? [{ ...p[0], name: screenName() }] : []; };
    const pads = createPhonePads(ctx, { game: GAME, onChange: () => render(),
      now: () => ({ players: g ? g.players : ownWithPhones(), playing: !!g, over: g?.phase === 'over', turn: g && g.phase !== 'over' ? playerNow(g).id : null, inner: !!inner, round: g?.round, rounds: g?.rounds,
        stars: (id) => g.players.find((p) => p.id === id)?.stars || 0, max: PLAYERS_MAX, make: (name) => resolvePlayers([{ kind: 'guest', name }])[0],
        line: g ? line() : 'You are in. The game starts when somebody presses Start on the TV.' }),
      offer: (id) => {
        if (!g) return { buttons: [{ id: 'pick', label: `You get: ${PLAY_WORDS[playOf(picks[id])]}`, press: () => act('pick', id) }] };
        if (g.phase === 'over' || playerNow(g).id !== id) return null;
        if (inner) return challengeOffer(innerType === QUIZ ? inner.impl?.__engine : null, toInner, (v) => !!verbTarget(innerType, v));
        return { key: `${g.round}.${g.turn}.${g.phase}`, buttons: buttonsIn(midNow(), (a, arg) => { phoneScreen = false; act(a, arg); }) };      // a press goes on with the game, so the TV shows it
      } });
    /** The middle of the board, and while the TV shows the phones screen instead, what would be there: nobody's phone goes blank for it. */
    const midNow = () => { if (!phoneScreen) return root?.querySelector('.pb-mid'); const d = document.createElement('div'); d.innerHTML = goHtml(); return d; };
    const players = () => pads.players() || own();
    const save = (patch) => { try { state?.set?.(patch); } catch (err) { console.error(`${GAME}: save`, err); } };
    const keep = () => { kept = g && g.phase !== 'over' ? gameFrom(g) : null; save({ game: kept }); };
    /** Whether this person steps through choices with a switch: the menu's "How you choose things". Read each time: it can change. */
    const steps = () => { try { return ctx.chooseMode?.() === 'step'; } catch { return false; } };
    // Which game a challenge is: questions are Quiz mix's; a mini game is drawn from the shared pool, and is not the last one again.
    const gameOf = (c) => (c?.kind === 'games' && miniGame(c.game)) || { type: QUIZ, title: 'questions', settings: {} };
    const words = () => (g?.challenge ? gameOf(g.challenge).title : '');
    function deal() {
      if (g.phase !== 'ready' || g.challenge.kind !== 'games' || miniGame(g.challenge.game)) return;
      g.challenge.game = g.lastGame = dealt.next(MINI_GAMES.map((x) => x.type).filter((t) => t !== g.lastGame));
      dealt.showed(g.lastGame);
    }
    function sound(id) { if (cfg.sounds && !hidden) { const t = TONES[id]; tones?.tone(t[0], t[1], { type: t[2], level: 0.7 }); } }
    function say(text) {
      if (!cfg.speak || dead || hidden || !text || !ctx.output?.say) return;
      try { if (lastSaid) ctx.output.cancel?.(lastSaid); lastSaid = ctx.output.say(text, { source: GAME }); } catch (err) { console.error(`${GAME}: say`, err); }
    }
    const line = () => (rolling() ? lineFor(g).replace('Roll the die.', 'Roll your die.') : lineFor(g, { challenge: words() }));

    // ---- the turn ------------------------------------------------------------------------------------------
    function start(game) {
      g = game; before = null; note = ''; tones?.resume();
      keep(); render(); say(line());
      if (g.phase === 'move') move();          // kept while a piece was moving: it finishes its roll
    }
    // The board: the loop, one of ours, or one this person built. Their models are the Brick builder's own row, read and not written.
    const buildRow = () => { try { return builds?.get?.() || {}; } catch { return {}; } };
    const boards = () => [{ id: 'loop', name: LOOP_NAME }, ...playableBoards(buildRow())];
    const boardNow = () => { const l = boards(); return l.find((b) => b.id === cfg.board) || l[0]; };
    function viewNow() {
      if (!g.road) return null;
      if (view?.g !== g) { try { view = { g, ...boardView(g.road, g.board, buildRow()) }; } catch (err) { console.error(`${GAME}: board`, err); g.road = undefined; view = null; } }
      return view;
    }
    // ---- a real die, said aloud (spoken_roll.js) or pressed -----------------------------------------------------
    // "No, a 3" puts the turn back to before the roll, so what a wrong number won goes with it. It can until the challenge starts or
    // the next turn does: after that somebody has played for it. Someone else's name is asked about, not guessed.
    let ears = null, earsFor = '', before = null, note = '';
    const rolling = () => !!g && cfg.realDice && g.phase === 'roll';
    const FIXABLE = ['move', 'fork', 'ready', 'after'];
    function heardRoll(r) {
      if (dead || hidden || !g || !cfg.realDice) return;
      const now = playerNow(g), fixing = r.fix && !!before && FIXABLE.includes(g.phase);
      if (!fixing && g.phase !== 'roll') return;
      if (r.who !== now.id) note = `It is ${now.name ? `${now.name}’s` : 'your'} turn.`;
      else if (!r.fits) note = `This game has one die, 1 to ${DIE}.`;
      else if (!fixing) { rollNow(r.total); return; }
      else { stopMove(); g = before; view = null; rollNow(r.total); return; }
      render(); say(note);
    }
    /** Listening is opened once for each roll and closes by itself after a quiet while (talk_window.js): a table that wandered off is not listened to. */
    function hearing() {
      const want = !!g && cfg.realDice && !hidden && (g.phase === 'roll' || (!!before && FIXABLE.includes(g.phase)));
      const key = want ? `${g.round}/${g.turn}/${g.phase === 'roll' ? 'roll' : 'fix'}` : '';
      if (key === earsFor) return;
      const was = earsFor; earsFor = key;
      if (!want) ears?.on(false); else if (g.phase === 'roll' || !was) ears?.on(true);
    }
    const hearText = () => note || (ears?.listening() ? 'Listening. Say the number, or press it.' : `Press the number you rolled${ears?.hint() ? ', or turn on “Spoken commands” under Voice (⚙) to say it' : ''}.`);
    const numbersHtml = () => `<p class="pb-hear" role="status"${note ? ' data-note' : ''}>${esc(hearText())}</p><div class="pb-nums">${Array.from({ length: DIE }, (_, i) => button('rolled', String(i + 1), { arg: String(i + 1), name: `I rolled a ${i + 1}` })).join('')}</div>`;
    function rollNow(value = null) {
      const was = g.phase === 'roll' && cfg.realDice ? gameFrom(g) : null;
      if (roll(g, { rand, value }) == null) return;
      before = value == null ? null : was; note = '';
      sound('roll'); keep(); render(); move();
    }
    function move() {
      if (moveTimer != null) return;
      if (still()) { while (g.phase === 'move') step(g, { rand }); landed(); return; }
      const tick = () => {
        moveTimer = null;
        if (dead || g?.phase !== 'move') return;
        step(g, { rand }); sound('step');
        if (g.phase === 'move') { render(); moveTimer = setT(tick, STEP_MS); } else landed();
      };
      moveTimer = setT(tick, STEP_MS);
    }
    function stopMove() { if (moveTimer != null) { try { clearT(moveTimer); } catch { /* gone */ } moveTimer = null; } }
    function landed() { deal(); if (g.phase === 'after' && g.news?.stars) sound('star'); keep(); render(); say(line()); }
    function goOn() {
      next(g); before = null; note = '';
      if (g.phase === 'over') { sound('over'); countGame(); }
      keep(); render(); say(line());
    }

    // ---- the challenge: another game, for one round -----------------------------------------------------------
    function play() {
      if (begin(g) !== 'playing') return;
      phoneScreen = false;
      const p = playerNow(g), seat = seatOf(p, ctx.personId || null), mini = gameOf(g.challenge), quiz = mini.type === QUIZ;
      render();
      const box = root.querySelector('[data-inner]');
      let told = false;
      // The last report wins nothing: the first one counts, and the box closes after the game that called has returned.
      const done = (result) => { if (told || dead) return; told = true; setT(() => { if (!dead) closeWith(result); }, 0); };
      try {
        inner = mountModule(mini.type, extendCtx(ctx, { ...(quiz && !isPhonePlayer(p) ? {} : ownRecords(seat)), mount: box, bus: innerBus(bus), instanceId: `${ctx.instanceId || GAME}:round`, events: null, screenPlayers: null, hidePolicy: null,
          state: memoryState(quiz ? challengeSettings({ kind: g.challenge.kind, seat, questions: cfg.questions, speak: cfg.speak, sayChoice: steps() }) : { ...mini.settings, sounds: cfg.sounds }, { tellNow: true }),
          round: { level: null, player: seat, limitMs: ROUND_MS, done } }));
        innerType = mini.type;
        inner.init();
        pads.tell();
      } catch (err) {
        console.error(`${GAME}: challenge`, err);
        closeWith({ stars: 0, ended: 'left' });
      }
    }
    /**
     * What this game was, on each player's own row (unlocks.js; what a count earns is in unlockables.js). A guest has no row, and
     * the unlock gate would use the dashboard's for one, so a guest is left out. Counts only: nothing here says what they are worth.
     */
    let earned = '';
    function countGame() {
      const of = g; earned = '';
      if (typeof ctx.makeState !== 'function' || typeof ctx.makeEvents !== 'function' || typeof ctx.makePersonState !== 'function') return;
      for (const p of g.players) {
        const seat = seatOf(p, ctx.personId || null), id = seat.kind === 'self' ? ctx.personId : seat.id;
        if (!id) continue;
        let gate = null;
        const fail = (err) => console.error(`${GAME}: unlocks`, err);
        try {
          gate = createUnlockGate({ makeState: ctx.makeState, makeEvents: ctx.makeEvents, bus, makePersonState: ctx.makePersonState, personId: id });
          gate.load().then(() => gate.played(GAME, { games: 1, stars: p.stars })).then((got) => {
            if (dead || g !== of || !got?.length) return;
            earned = `${earned} ${earnedWords(nameOf(p), got)}`.trim(); render();
          }).catch(fail).finally(() => gate.destroy());
        } catch (err) { fail(err); gate?.destroy(); }
      }
    }
    /** A mini game keeps what it keeps for the screen's own person. Anybody else plays from a clean start, and leaves nothing on that person's rows. */
    const ownRecords = (seat) => (seat.kind === 'self' ? {} : { personId: null, makePersonState: null, makeEvents: null, makeState: () => memoryState({}, { tellNow: true }) });
    function closeInner() {
      const was = inner; inner = null;
      try { was?.destroy(); } catch (err) { console.error(`${GAME}: close`, err); }
    }
    function closeWith(result) {
      if (g?.phase !== 'playing') return;
      closeInner();
      finish(g, result);
      landed();
    }
    /** To the challenge, and only it: the address is its own instance (bus.js instanceTopic). */
    const toInner = (verb) => {
      if (!inner) return false;
      const to = verbTarget(innerType, verb);
      if (to) bus.publish(`${to.topic}#${ctx.instanceId || GAME}:round`);
      return true;
    };

    // ---- how long a game is: rounds or stars, whichever ends it ------------------------------------------------
    const lengthKey = () => (cfg.end === 'stars' ? 'goal' : 'rounds');
    const lengthNow = () => Number(cfg[lengthKey()]) || LENGTH[lengthKey()];
    function setLength(n) {
      const v = Math.max(LENGTH.min, Math.min(LENGTH.max, n));
      cfg[lengthKey()] = v; save({ [lengthKey()]: v }); render();
    }

    // ---- presses ------------------------------------------------------------------------------------------------
    function act(a, arg) {
      if (dead) return;
      if (a === 'start') start(newGame({ players: players(), picks, end: cfg.end, rounds: cfg.rounds, goal: cfg.goal, road: boardFor(cfg.board, buildRow())?.road, board: cfg.board }));
      else if (a === 'goon' && kept) start(gameFrom(kept));
      else if (a === 'pick') { picks = { ...picks, [arg]: PLAYS[(PLAYS.indexOf(playOf(picks[arg])) + 1) % PLAYS.length] }; if (!isPhonePlayer(arg)) save({ picks: picksOf(false) }); render(); }
      else if (a === 'look') { looking = arg; render(); }
      else if (a === 'be') { const who = looking; looks = { ...looks, [looking]: arg === 'own' ? '' : arg }; looking = null; if (!isPhonePlayer(who)) save({ looks: ofPhones(looks, false) }); render(); }
      else if (a === 'looked') { looking = null; render(); }
      else if (a === 'end') { cfg.end = ENDS[(ENDS.indexOf(cfg.end) + 1) % ENDS.length]; save({ end: cfg.end }); render(); }
      else if (a === 'length') setLength(LENGTH.picks.find((n) => n > lengthNow()) || LENGTH.picks[0]);
      else if (a === 'fewer') setLength(lengthNow() - 1);
      else if (a === 'longer') setLength(lengthNow() + 1);
      else if (a === 'players') { try { bus.publish(SYSTEM_TOPICS.settings, { from: GAME, claim() {} }); } catch { /* no menu here */ } }
      else if (a === 'phones') { phoneScreen = true; phoneAsk = pads.waiting().length > 0; pads.open(); render(); }
      else if (a === 'phonesdone' || a === 'phonesoff') { phoneScreen = false; if (a === 'phonesoff') pads.close(); render(); }
      else if (a === 'letin' || a === 'notnow') pads.admit(arg, a === 'letin');
      else if (a === 'phoneout') pads.out(arg);
      else if (a === 'phoneguests') pads.guests();
      else if (a === 'roll') rollNow();
      else if (a === 'rolled') { if (g?.phase === 'roll') rollNow(Number(arg)); }
      else if (a === 'way') { choose(g, Number(arg), { rand }); if (g.phase === 'move') { sound('step'); keep(); render(); move(); } else if (g.phase !== 'fork') { sound('step'); landed(); } }
      else if (a === 'board') { const l = boards(); cfg.board = l[(l.findIndex((b) => b.id === boardNow().id) + 1) % l.length].id; save({ board: cfg.board }); render(); }
      else if (a === 'play') play();
      else if (a === 'next') goOn();
      else if (a === 'leave') closeWith({ stars: 0, ended: 'left' });
      else if (a === 'setup') { stopMove(); g = null; before = null; note = ''; render(); }
    }
    function onClick(e) {
      const b = e.target instanceof Element ? e.target.closest('[data-act]') : null;
      if (b && root.contains(b)) act(b.dataset.act, b.dataset.arg);
    }

    // ---- drawing ---------------------------------------------------------------------------------------------------
    function setupHtml() {
      const ps = players(), many = ps.length > 1 || pads.has(ps[0].id);
      return `<div class="pb-setup"><h2>${esc(TITLE)}</h2><p>Roll, move, and play for stars. What would ${many ? 'each player' : 'you'} like?</p>`
        + `<div class="pb-who"${ps.length > 4 ? ' data-many' : ''}>${ps.map((p) => `<div class="pb-one">${button('look', piece(p), { arg: p.id, name: `Who ${p.name || 'you'} will be` })}${button('pick', `${many ? `${esc(nameOf(p))}${pads.has(p.id) ? ' (phone)' : ''}: ` : ''}${PLAY_WORDS[playOf(picks[p.id])]}`, { arg: p.id })}</div>`).join('')}</div>`
        + `<div class="pb-row">${kept ? button('goon', `Go on: ${roundWords(kept).replace('Round', 'round')}`, { main: true }) : ''}${button('start', kept ? 'New game' : 'Start', { main: !kept })}</div>`
        + `<div class="pb-row">${button('end', cfg.end === 'stars' ? 'Ends at a number of stars' : 'Ends after some rounds')}${button('board', `Board: ${esc(boardNow().name)}`)}${button('players', 'Players')}${pads.can() ? button('phones', pads.waiting().length ? 'Phones: somebody is asking' : 'Play with phones') : ''}</div>`
        + `<div class="pb-row">${button('fewer', '−', { name: 'One less' })}${button('length', cfg.end === 'stars' ? `First to ${starWords(lengthNow())}` : `${lengthNow()} ${lengthNow() === 1 ? 'round' : 'rounds'}`)}${button('longer', '+', { name: 'One more' })}</div></div>`;
    }
    // Whose turn it is stands in front, so it is never one of the ones only counted.
    const piecesOn = (i) => g.players.filter((p) => p.at === i).sort((a, b) => (b === playerNow(g)) - (a === playerNow(g)));
    const piecesHtml = (on) => { const shown = on.length > PIECES_SHOWN ? on.slice(0, PIECES_SHOWN - 1) : on; return shown.map(piece).join('') + (on.length > shown.length ? `<span class="pb-piece pb-more">+${on.length - shown.length}</span>` : ''); };
    // Who somebody plays as: the character they picked, or their own avatar when they have made one, or their initial. Drawn from the
    // choice each time and not kept in the game, so an avatar changed since is the new one.
    const seatIdOf = (p) => { const s = seatOf(p, ctx.personId || null); return (s.kind === 'self' ? ctx.personId : s.id) || ''; };
    function ownFace(p) {
      const id = avatars && seatIdOf(p);
      if (!id) return '';
      try { return avatarHtml(avatars.get(id), { size: '64px', personId: id }); } catch (err) { console.error(`${GAME}: avatar`, err); return ''; }
    }
    const faceOf = (p) => lookFace(looks[p.id]) || (looks[p.id] === 'initial' ? '' : ownFace(p));
    const piece = (p) => pieceHtml(p, faceOf(p));
    function looksHtml() {
      const ps = players(), p = ps.find((x) => x.id === looking), mine = lookOf(looks[p.id]), own = ownFace(p);
      const taken = new Set(ps.filter((x) => x !== p).map((x) => looks[x.id]));
      const one = (id, name, face, on) => `<button type="button" class="${BTN}" data-act="be" data-arg="${id}" aria-pressed="${on}"${on ? ' data-main' : ''}>${face}<span>${esc(name)}</span></button>`;
      const letter = `<span class="pb-face pb-initial">${esc(initialOf(p))}</span>`;
      return `<div class="pb-setup"><h2>${p.name ? `Who will ${esc(p.name)} be?` : 'Who will you be?'}</h2><div class="pb-looks">`
        + (own ? one('own', 'Own avatar', `<span class="pb-face">${own}</span>`, !mine && looks[p.id] !== 'initial') : '')
        + one('initial', 'Just the letter', letter, !mine && (!own || looks[p.id] === 'initial'))
        + LOOKS.filter((l) => !taken.has(l.id)).map((l) => one(l.id, l.name, `<span class="pb-face">${lookFace(l.id)}</span>`, l.id === mine)).join('')
        + `</div><div class="pb-row">${button('looked', 'Back')}</div></div>`;
    }
    const phonesHtml = () => `<div class="pb-setup"><h2>Play with phones</h2>${pads.screenHtml(button)}</div>`;
    const spaceHtml = (kind, i) => {
      const { row, col } = cellOf(i), here = g.phase !== 'over' && playerNow(g).at === i;
      const worth = kind === 'challenge' ? worthAt(i) : 0, big = worth > STARS_MAX;
      return `<div class="pb-space nb-face" data-space="${kind}" data-c="${COLOURS[kind]}" style="grid-area:${row + 1} / ${col + 1}"${here ? ' data-here' : ''} title="${SPACE_WORDS[kind]}${big ? `, worth ${starWords(worth)}` : ''}">`
        + `<span class="pb-mark">${big ? `${worth}★` : MARKS[kind]}</span><span class="pb-pieces">${piecesHtml(piecesOn(i))}</span></div>`;
    };
    const waysHere = () => (g.phase === 'fork' ? waysNow(g) : []);
    /** What can be pressed in the middle of the board now: a phone shows the same. */
    function goHtml() {
      const ways = waysHere();
      const wayWords = (n) => { const s = roadOf(g)[n], w = worthAt(n, roadOf(g)); return s.kind === 'challenge' && w > STARS_MAX ? `worth ${starWords(w)}` : SPACE_WORDS[s.kind].toLowerCase(); };
      return { roll: rolling() ? `${numbersHtml()}${button('roll', 'Roll for me', { main: true })}` : button('roll', 'Roll', { main: true }), ready: button('play', 'Play', { main: true }), after: button('next', 'Next', { main: true }),
        fork: `<div class="pb-ways">${ways.map((n, k) => button('way', `${WAYS[k]}: ${wayWords(n)}`, { main: k === 0, arg: String(k) })).join('')}</div>`,
        over: button('setup', 'Play again', { main: true }) }[g.phase] || '';
    }
    function gameHtml() {
      const now = playerNow(g), teams = hasTeams(g.players);
      const ways = waysHere(), built = viewNow();
      const go = goHtml();
      const where = g.players.map((p) => `${nameOf(p)}: space ${p.at + 1}, ${SPACE_WORDS[roadOf(g)[p.at].kind]}`).join('. ');
      const rows = g.players.map((p) => `<li${p === now && g.phase !== 'over' ? ' data-now' : ''}>${piece(p)} ${esc(nameOf(p))} <span>${p.stars} ★</span></li>`).join('')
        + (teams ? table(g).map((r) => `<li data-team>${esc(`${r.mark} ${r.name}`.trim())} <span>${r.stars} ★</span></li>`).join('') : '');
      const mid = `<div class="pb-mid"><p class="pb-round">${roundWords(g)}</p><p class="pb-say" role="status" aria-live="polite">${esc(g.phase === 'over' ? `${line()} ${earned}`.trim() : line())}</p>${rolling() ? '' : dieHtml(g.die)}${go}</div>`;
      const phonesButton = pads.busy() ? button('phones', pads.waiting().length ? 'Somebody is asking to join' : 'Phones') : '';
      const list = `<ul class="pb-table" aria-label="Stars">${rows}</ul>`;
      if (built) {
        const at = (i) => `style="left:${(built.at[i].x * 100).toFixed(2)}%;top:${(built.at[i].y * 100).toFixed(2)}%"`;
        const on = roadOf(g).map((_, i) => piecesOn(i)).map((ps, i) => (ps.length ? `<span class="pb-on" ${at(i)}${ps.includes(now) && g.phase !== 'over' ? ' data-here' : ''}>${piecesHtml(ps)}</span>` : '')).join('');
        return `<div class="pb-game" data-built><div class="pb-map" style="--ar:${(built.w / built.h).toFixed(4)}" role="group" aria-label="The board. ${esc(where)}">${built.svg}${on}`
          + `${ways.map((n, k) => `<span class="pb-on pb-way" ${at(n)}>${WAYS[k]}</span>`).join('')}</div><div class="pb-side">${mid}${list}${phonesButton}</div></div>`;
      }
      return `<div class="pb-game"${g.players.length > 4 ? ' data-many' : ''}><div class="pb-board nb-bricks" role="group" aria-label="The board. ${esc(where)}">${BOARD.map(spaceHtml).join('')}`
        + `${mid}</div>${list}${phonesButton}</div>`;
    }
    const playHtml = () => `<div class="pb-play"><div class="pb-top"><p>${esc(line())}, for up to ${starWords(starsFor(gameOf(g.challenge).type === QUIZ ? cfg.questions : STARS_MAX, g.challenge?.worth))}</p>${button('leave', 'Leave this challenge')}</div><div class="pb-inner" data-inner></div></div>`;
    function render() {
      if (dead || !root) return;
      pads.place(); draw(); pads.tell();
    }
    function draw() {
      // Opened in a game because somebody asked: once nobody is asking, the game comes back by itself.
      if (g && phoneScreen && phoneAsk && !pads.waiting().length) phoneScreen = false;
      hearing();
      if (looking && (g || !players().some((p) => p.id === looking))) looking = null;
      const at = phoneScreen ? 'phones' : g ? g.phase : looking ? 'looks' : 'setup';
      root.toggleAttribute('data-steps', steps());
      if (at === 'playing' && stage === 'playing') return;         // the game being played draws itself
      const html = phoneScreen ? phonesHtml() : !g ? (looking ? looksHtml() : setupHtml()) : at === 'playing' ? playHtml() : gameHtml();
      if (html === drawn) return;
      const lit = at === stage ? walk?.current() : null, a = lit?.dataset.act, arg = lit?.dataset.arg;
      root.innerHTML = html; drawn = html; root.dataset.stage = at; stage = at;
      if (at === 'playing') { walk?.clear(); return; }
      const all = [...root.querySelectorAll('[data-act]')];
      walk?.light((a && all.find((b) => b.dataset.act === a && b.dataset.arg === arg)) || root.querySelector('[data-main]'));
    }

    return {
      __probe: () => ({ g, cfg: { ...cfg }, picks: { ...picks }, kept, stage, inner, moving: moveTimer != null, lit: walk?.current()?.dataset.act || null, pads }),
      __act: act,
      init() {
        const doc = mount.ownerDocument;
        ensureStyle(doc); ensureBrickFaceStyle(doc); ensureStartStyle(doc);
        mount.innerHTML = '<div class="pb" data-pb></div>';
        root = mount.querySelector('[data-pb]');
        root.addEventListener('click', onClick);
        walk = createControlWalk(root);
        // While a challenge is on, a press is the game's; else it walks and presses this panel's own buttons.
        // Which button a switch would press is only drawn once one is used, or when scanning is on for this person: with a mouse or a
        // finger it is just click or tap (Mike, 2026-12-25). A first press still presses the main button, so nobody has a step more.
        const via = (verb) => () => { root.dataset.by = 'switch'; if (!toInner(verb)) walk[verb](); };
        root.addEventListener('pointerdown', () => { delete root.dataset.by; });
        offs.push(bindWalk(bus, GAME, { next: via('next'), prev: via('prev'), select: via('select') }));
        for (const [mine, theirs] of [['skip', 'back'], ['pause', 'pause'], ['resume', 'play'], ['left', 'left'], ['right', 'right']]) {
          offs.push(bus.subscribe(`${GAME}/${mine}`, () => toInner(theirs)));
        }
        offs.push(bus.subscribe(`${GAME}/back`, () => { if (inner) act('leave'); else if (g) act('setup'); else if (looking) act('looked'); }));
        try { builds = ctx.makeState?.(SHARED_KEY) || null; Promise.resolve(builds?.load?.()).then(() => { if (!g) render(); }, () => {}); } catch { builds = null; }
        try {
          if (typeof ctx.makePersonState === 'function') {
            avatars = createAvatarCache({ makePersonState: ctx.makePersonState, user: ctx.user || null, ...(typeof ctx.avatarContext === 'function' ? { context: () => ctx.avatarContext() } : {}) });
            offs.push(avatars.subscribe(() => { if (!dead) render(); }), avatars.bindErrors(root));
          }
        } catch (err) { console.error(`${GAME}: avatars`, err); avatars = null; }
        const fake = ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {};
        tones = createGameTones({ audio: ctx.audio || null, audioId: `${GAME}:${ctx.instanceId || 'pb'}`, volume: 0.5, ...fake });
        tones.setActive(true);
        unSpeaker = followPanelSpeaker(state, () => [tones]);
        ears = createRollListener({ bus, source: GAME, instanceId: ctx.instanceId ?? null, sides: () => DIE, players: () => g?.players || [], current: () => playerNow(g)?.id,
          personOf: (s) => g?.players.find((p) => seatIdOf(p) === s.person)?.id ?? null, onRoll: heardRoll, onChange: () => { if (!dead) render(); } });
        plays.watch({ topics: ['next', 'prev', 'select', 'skip'].map((v) => `${GAME}/${v}`), mount, when: () => !!g && g.phase !== 'over' });
        const apply = (s = {}) => {
          const n = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) n[k] = s[k];
          cfg = n;
          if (s.picks && typeof s.picks === 'object') picks = { ...picksOf(true), ...s.picks };      // a phone's is not on the row (picksOf), and is not lost to it
          if (s.looks && typeof s.looks === 'object') looks = { ...ofPhones(looks, true), ...s.looks };
          if (!g) kept = gameFrom(s.game);
        };
        apply(state?.get?.() || {});
        const off = state?.subscribe?.((s) => { apply(s || {}); render(); });
        if (typeof off === 'function') offs.push(off);
        render();
      },
      onResize() { inner?.onResize(); },
      onHide() { hidden = true; hearing(); plays.rest(); tones?.setActive(false); inner?.onHide(); try { state?.flush?.(); } catch { /* fine */ } },
      onShow() { hidden = false; tones?.setActive(true); inner?.onShow(); hearing(); },
      destroy() {
        dead = true;
        pads.destroy(); dealt.destroy();
        stopMove(); closeInner();
        for (const f of offs.splice(0)) { try { f?.(); } catch { /* gone */ } }
        root?.removeEventListener('click', onClick);
        try { if (lastSaid) ctx.output?.cancel?.(lastSaid); } catch { /* gone */ }
        try { unSpeaker?.(); } catch { /* gone */ }
        for (const h of [ears, walk, plays, tones, builds, avatars]) { try { h?.destroy?.(); } catch { /* gone */ } }
      },
    };
  },
);
