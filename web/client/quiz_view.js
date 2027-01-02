// quiz_view.js — THE HOST EVERY ANSWER GAME SHARES (row 2.45): the screen, the voice, the switch,
// the grammar announcement, the points and the score, around `quiz_flow.js`'s engine.
//
// `word_games.js` (row 2.31) is the pattern, and this is that module's factory with the game taken
// out: spelling, simple math and name-that each supply an ADAPTER (what to ask and how to judge it)
// and a small VIEW (the picture, the board, the clip), and everything a person meets between them
// — "Is it 7?", the unsure line, the celebration, the shown answer, "Thanks for playing" — is drawn
// by the same code, with the same `.wg` classes as word games, so four games look like one family.
//
// WHAT IT OWNS, each for the reason word_games gives beside the same code:
//   * SAY through `ctx.output.say`, the newest line cancelling one still queued (row 2.27).
//   * *** HOLD WHAT IT WOULD SAY WHILE A CLIP PLAYS. *** Name that person plays a recorded message
//     and then asks who it was. A question read over the person talking is the question nobody
//     hears, so a view can gate speech (`speechGate`) and release it when the clip ends.
//   * THE GRAMMAR (`speech/grammar`), closed when the game is hidden, destroyed, or a clip is
//     playing — a game left open would take every word said in the room, and one open while a
//     clip plays would hear the clip.
//   * POINTS through `points.js` (School), once per question answered right, never for a miss.
//   * THE SCORE through `score_source.js` (row 2.40): published, and drawn here only when no
//     scoreboard on the screen is showing it (`ownScore`, default `auto`).
//   * THE BOARD: an entry game's letters or numbers, scanned by `createScanBoard` on one switch.
//   * *** THE START BUTTON, PAUSE, AND THE DEMO (2026-10-02 late; game_start.js argues them). *** A game
//     that opts in (`spec.startGate`) opens WAITING: a Start button, nothing said, the grammar closed -
//     Mike: "Brain games just starts talking." Any press, a tap, "start" / "play" (the manifest's `voice`),
//     or the bar's Play starts it, unless the panel's `autostart` says it starts by itself. Pause (the
//     bar's button, Space, "pause") silences it and puts up "Go on"; going on asks the question again.
//     While it waits, a game whose adapter can deal a `demo` question shows the computer answering one
//     after another (game_agent.js) - on a SECOND engine that says nothing, pays nothing, rates nothing
//     and reports nothing, so the demo can never touch the person's score, points or ladder.
//   * THE ANSWERS, LIT: in the 'choices' shape (quiz_flow.js `answerBy`) the switch walks the answers
//     themselves, and the tile it is on is outlined (`data-on`) - the tiles a view draws with `data-pick`.

import { reducedMotionOf } from './game_kit.js';
import { createPointsLedger } from './points.js';
import { wellAfter } from './point_rates.js';
import { createScoreSource, ownScoreMode, showOwnScore } from './score_source.js';
import {
  createQuizEngine, createScanBoard, createSpeechWatch, ANSWER_TOPIC, GRAMMAR_TOPIC, FLOW_DEFAULTS,
  esc, fill, fillHtml, defaultChime, STARS, CAT_URL, QUIZ_MUSIC_DEFAULT,
} from './quiz_flow.js';
import {
  shouldAutostart, startOrWait, panelAlone, createPlayWatch, demoLimitMs, ensureStartStyle, startOverlayHtml,
} from './game_start.js';
import { gameAgentFor, askAgent } from './game_agent.js';
import { createGameMusicHost } from './game_music_host.js';
import { followPanelSpeaker } from './speakers.js';
import { shortSoundLevel } from './audio_bus.js';
import { createFactOffer, walkOffers } from './between_rounds.js';

// How often the computer makes a move in a quiz demo: long enough to read the answer it has lit, quick
// enough that the panel looks alive. Argued, not a setting (nobody's play changes with it).
export const DEMO_STEP_MS = 1500;

export const up = (w) => String(w == null ? '' : w).toUpperCase();

// *** STYLES: ONLY THE THEME'S OWN VARIABLES. *** The shared look is word games' `.wg` rules in
// modules.css; this adds the board, the typed answer, a text card, dots and a clip frame. Injected
// once per document rather than added to modules.css, which other work owns right now.
// The switch cursor rings in the theme's `--scan-ring` (theme.js: 3:1 on every surface in every theme), not
// the raw --link, which is not measured (2026-10-04). It sits on the panel's surfaces, never on an accent, so it
// needs no band; the triangle marker still says "lit" without colour.
const STYLE_ID = 'quiz-games-style';
const CSS = `
.wg[data-quiz]{display:block}
.qz-body{height:100%;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:2cqmin;min-height:0}
.qz-body > [data-foot]{min-height:0}
.qz-body[data-entry-mode]{grid-template-rows:auto auto minmax(0,1fr)}
.qz-body[data-entry-mode] .wg-mid{grid-template-columns:1fr;justify-items:center;align-content:center;gap:1.5cqmin}
.qz-body[data-entry-mode] .wg-st{justify-items:center;text-align:center}
.qz-body[data-entry-mode] .wg-pic{padding:1.5cqmin}
.qz-body[data-entry-mode] .wg-pic svg{width:clamp(36px,15cqmin,170px)}
@container (min-aspect-ratio: 5/4){
  .qz-body[data-entry-mode]{grid-template-columns:minmax(0,1fr) minmax(0,1.35fr);grid-template-rows:auto minmax(0,1fr)}
  .qz-body[data-entry-mode] > .wg-ask{grid-column:1 / -1}
  .qz-body[data-entry-mode] > [data-foot]{grid-column:2;grid-row:2;align-self:center}
}
.qz-left{display:grid;justify-items:center;min-width:0}
.qz-board{display:grid;gap:1.1cqmin;width:100%}
.qz-row{display:flex;gap:1.1cqmin;justify-content:center;flex-wrap:wrap;align-items:center;
  padding:.5cqmin;border-radius:2cqmin}
.qz-row[data-on="1"]{outline:max(3px,.8cqmin) solid var(--scan-ring, var(--focus, var(--link)));outline-offset:max(1px,.3cqmin)}
.qz-row[data-on="1"]::before{content:"\\25B8";font-weight:800;color:var(--text)}
.qz-key{min-width:max(32px,8cqmin);min-height:max(32px,7.5cqmin);padding:0 1.2cqmin;
  border-radius:1.6cqmin;border:max(2px,.4cqmin) solid var(--see-line,var(--border));background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);
  color:var(--text);font:800 clamp(13px,4.2cqmin,52px)/1 var(--font);cursor:pointer}
.qz-key[data-cmd],.qz-key[data-rowback]{min-width:max(64px,14cqmin);font-size:clamp(12px,3.2cqmin,38px)}
.qz-key[data-cmd="check"]{border-color:var(--accent)}
.qz-key[data-on="1"]{outline:max(3px,1cqmin) solid var(--scan-ring, var(--focus, var(--link)));outline-offset:max(2px,.5cqmin)}
.qz-key[data-on="1"]::before{content:"\\25B8\\00a0"}
.qz-entry{margin:0;font:800 clamp(20px,8cqmin,96px)/1.1 var(--font);letter-spacing:.16em;text-align:center}
.qz-entry .qz-blank{color:var(--text-soft)}
.qz-card{margin:0;padding:3cqmin 4cqmin;border:max(2px,.5cqmin) solid var(--border);border-radius:3cqmin;
  background:var(--surface);color:var(--text);font:800 clamp(18px,6.5cqmin,76px)/1.15 var(--font);
  text-align:center;max-width:56cqw}
.qz-dots{display:grid;gap:1.2cqmin;justify-items:center}
.qz-dotrow{display:flex;gap:.8cqmin;flex-wrap:wrap;justify-content:center;max-width:44cqw}
.qz-dot{width:clamp(8px,3.2cqmin,32px);aspect-ratio:1;border-radius:50%;background:var(--accent)}
.qz-dot[data-away]{background:none;border:max(2px,.45cqmin) solid var(--accent);box-sizing:border-box}
.qz-media{width:clamp(140px,52cqmin,720px);aspect-ratio:16/9;border-radius:2cqmin;overflow:hidden;
  background:var(--surface);border:max(2px,.5cqmin) solid var(--border);display:grid;place-items:center}
.qz-media video,.qz-media img{width:100%;height:100%;object-fit:contain;display:block}
.qz-media .qz-sound{font:800 clamp(24px,14cqmin,160px)/1 var(--font);color:var(--text-soft)}
.qz-note{margin:0;font-size:clamp(12px,3cqmin,36px);color:var(--text-soft)}
.qz-turn{display:inline-flex;align-items:center;gap:.35em;margin-inline-end:.5em;padding:.1em .55em .1em .15em;
  border-radius:999px;border:max(2px,.4cqmin) solid var(--border);background:var(--surface);color:var(--text);
  font-size:.62em;font-weight:800;vertical-align:middle;white-space:nowrap}
.qz-turn[data-next]{border-style:dashed}
.qz-token{display:inline-grid;place-items:center;width:1.5em;height:1.5em;border-radius:50%;
  background:var(--accent);text-shadow:none;color:var(--surface);font-weight:800}
.qz-token[data-p="1"]{background:var(--link)}
.qz-token[data-p="2"]{background:var(--text)}
.qz-token[data-p="3"]{background:var(--text-soft)}
.qz-picks{display:flex;flex-wrap:wrap;gap:2cqmin;justify-content:center;align-items:stretch}
.qz-pick{min-width:max(72px,20cqmin);min-height:max(64px,17cqmin);padding:1cqmin 2.5cqmin;border-radius:2.5cqmin;
  border:max(2px,.6cqmin) solid var(--see-line,var(--border));background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:var(--text);
  font:800 clamp(24px,11cqmin,132px)/1.1 var(--font);cursor:pointer}
.qz-pick[data-small]{min-height:max(56px,13cqmin);font-size:clamp(16px,5.5cqmin,66px)}
.qz-dots[data-count] .qz-dot{width:clamp(18px,8cqmin,72px)}
.qz-dots[data-count] .qz-dotrow{gap:2cqmin}
.qz-pick[data-on="1"]{outline:max(3px,1cqmin) solid var(--scan-ring, var(--focus, var(--link)));outline-offset:max(2px,.5cqmin)}
.qz-left-stack{display:grid;gap:2cqmin;justify-items:center}
.qz-things{display:flex;flex-wrap:wrap;gap:1.5cqmin;justify-content:center}
.qz-things .qz-card{font-size:clamp(16px,5.5cqmin,64px);padding:1.5cqmin 3cqmin}
.qz-after{display:grid;gap:1.5cqmin;align-content:center;min-width:0}
/* The lit button's ring stands outside it, and lay on the small line above ("Me 1", at the end). This is that ring's room and a little more. */
.wg[data-quiz] .wg-right:not(.qz-after) > .wg-btns{margin-block:max(8px,2.4cqmin)}
.qz-after > [data-part="question"]{font-weight:600}
.qz-after > [data-part="more"],.qz-after > [data-part="source"]{font-size:clamp(13px,3.4cqmin,40px);max-width:90cqw}
.qz-after > [data-part="points"]{display:grid;gap:.5cqmin;justify-items:center}
`;

/**
 * *** EVERY AFTER-ANSWER SCREEN: THE SAME PARTS, IN THE SAME ORDER (row 2.66). *** Mike, 2026-10-07: "At each
 * answer it shows different amounts of information." The heading says right or "here is the answer" (the
 * verdict, `verdictLine`); under it, always in this order, each only when the game has it:
 *   question  the question that was asked, so a shown answer is never without what it answers
 *   answer    the answer itself (the game's `pairHtml`)
 *   explain   the one line of why (the game's `explainHtml`)
 *   more      what the other answers meant (Quiz mix's Word Forge questions; a view's `moreHtml`)
 *   source    where it comes from, only ever here, after the answer (2026-10-07, c5dc43a; `sourceHtml`)
 *   points    the points this answer earned and the running score
 *   next      the Next question button (the switch's one stop; "Next player" with several players)
 * Word games (its own engine) draws its screen with this too, so every answer game reads the same way.
 * Every value is ready HTML; an empty one is left out.
 */
export function afterAnswerHtml({ phase = 'celebrate', question = '', answer = '', explain = '', more = '', source = '',
  points = '', next = 'Next question', waits = false, others = '', lit = true } = {}) {
  const part = (name, html, tag = 'div', cls = '') => (html ? `<${tag}${cls ? ` class="${cls}"` : ''} data-part="${name}"${
    name === 'explain' && phase === 'answer' ? ' data-revealed' : ''}>${html}</${tag}>` : '');
  return `<div class="wg-right qz-after" data-after="${esc(phase)}"${waits ? ' data-waits' : ''}>`
    + (phase === 'celebrate' ? '<div class="wg-ring" data-ring></div>' : '')
    + part('question', question, 'p', 'wg-say wg-soft')
    + (answer ? `<div data-part="answer">${answer}</div>` : '')
    + part('explain', explain, 'p', 'wg-say wg-soft')
    + part('more', more)
    + part('source', source)
    + part('points', points)
    + (next ? `<div class="wg-btns" data-part="next"><button type="button" class="wg-btn" data-act="continue" data-stop="0" data-next${lit ? ' data-on="1"' : ''}>${
      esc(next)}</button>${others}</div>` : '')
    + '</div>';
}

/** The heading of an after-answer screen: the person's own right / answer line, without the explanation. */
export function verdictLine(phase, cfg = {}) {
  const t = phase === 'celebrate' ? (cfg.rightLine ?? FLOW_DEFAULTS.rightLine) : (cfg.answerLine ?? FLOW_DEFAULTS.answerLine);
  return fill(t, { explain: '' }).replace(/[\s,;:]+$/, '') || (phase === 'celebrate' ? 'Yes!' : 'Here is the answer.');
}
export function ensureQuizStyle(doc = (typeof document !== 'undefined' ? document : null)) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

/**
 * A quiz module's factory, for `registerModule(manifest, quizModule(spec))`.
 *
 *   spec.type        the module type (and its bus prefix: `<type>/next`, `/select`, ...)
 *   spec.title       shown while loading / when there is nothing to ask
 *   spec.scoreLabel  what a scoreboard reads ("Spelling: right answers")
 *   spec.games       { id: adapter } — see quiz_flow.js for the adapter
 *   spec.defaults    this module's DEFAULTS (flow defaults are underneath)
 *   spec.gameKey     the setting that picks the game ('game'), or null for a one-game module
 *   spec.view        { askHtml, left, leftEl, board, entryHtml, pairHtml, explainHtml, pointNote,
 *                      init, destroy, onHide, onShow, onConfig, onDeal, onReplay, speechGate,
 *                      settingsChoices,
 *                      — added for row 2.45's adaptive games, each optional and absent = unchanged:
 *                      turnHtml(s, cfg)   whose turn it is, drawn in front of the question
 *                      onResult(r, api)   one finished question (quiz_flow.js `onResult`)
 *                      allowAward(p)      false keeps a right answer from paying points
 *                      scoreDetail(s), scoreLine(s)  the published detail / the panel's own line
 *                      onKey(k, api)      a board key carrying `view` (not `key`/`cmd`): the view's own
 *                      doneHtml(s, cfg)   more to show when the sitting has ended (Quiz mix's final table)
 *                      — added for Quiz mix playing together (2026-10-06), each optional and absent = unchanged:
 *                      waitingHtml(s, cfg)  while 'loading', what to show instead of "Getting ready…" (a turn
 *                                           being played on another screen)
 *                      sheetHtml(s, cfg)    a layer of the view's own over the panel ('' = none), drawn on
 *                                           every render: Quiz mix's "Play together" bar and sheet
 *                      onClick(e, api)      a click, asked FIRST (before Start / the game): true = handled
 *                      onMove(move, api)    'next' | 'prev' | 'select' | 'skip', asked first: true = handled
 *                      — added for row 2.66 (the after-answer screen's parts, `afterAnswerHtml`), each optional:
 *                      moreHtml(s, cfg)     what the other answers meant
 *                      sourceHtml(s, cfg)   where the answer comes from (shown only after the answer)
 *                      pointsHtml(s, cfg)   the points this answer earned (Quiz mix's "+2 points for Ann")
 *                      — added for Word Trellis (2026-12-23), whose one question is a whole puzzle of words:
 *                      scoreValue(s, cfg)   the number a scoreboard shows, when it is not the questions right
 *                      A board key with `off: true` is drawn as used (`data-off`) and does nothing when touched;
 *                      `api.award({ item, answer })` pays a right answer's points for a part of a question. }
 *   spec.extraTopics { next: [...], prev: [...], select: [...], skip: [...] } — more bus topics that
 *                    drive the same moves (Math keeps `algebra/submit` answering as select)
 *   spec.facts       true: "Did you know?" and "History" after an answer (between_rounds.js; its row is OFFER_FIELD). `view.topic(s, cfg)`:
 *                    what the question was about, when it has a subject. `view.factsNow(s, cfg)` false: not after this one (a puzzle that
 *                    is not finished, a game other screens are waiting in). Played for a round of another game (mini_games.js), never.
 *   spec.startGate   true: open waiting for Start (the header). Absent = starts at once, as before.
 *   spec.autostart   the module's default for the `autostart` setting (false for a game)
 *
 * A button carrying `data-pick="<value>"` anywhere in the panel answers with that value (a touched
 * tile), through the engine's `answer`, so it is judged exactly like a heard or offered answer.
 */
export function quizModule(spec) {
  const { type, title = type, scoreLabel = `${title}: right answers`, games, defaults = {},
    gameKey = null, extraTopics = {} } = spec;
  const view = spec.view || {};
  const ids = Object.keys(games);
  const gate = spec.startGate === true;
  const autostartDefault = spec.autostart === true;

  return (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    let cfg = { ...FLOW_DEFAULTS, ...defaults };
    let ledger = null;
    let score = null;
    let lastSpeech = null;
    let held = [];
    let dead = false;
    let hidden = false;
    let lastKey = '';
    let leftHtml = null;
    // ---- Start, pause and the demo ----
    let begun = false;            // the real game has started (Start, a press, or autostart)
    let paused = false;
    let demoEng = null;           // the demo's own engine (silent, pays nothing, rates nothing)
    let demoGames = null;
    let demoTimer = null;
    let demoSteps = 0;
    let demoRested = false;
    let demoMemory = {};
    let agentNow = null;
    let lastOverlay = null;
    // *** BEING PLAYED (2026-10-07, game_start.js createPlayWatch): from a press until GAME_IDLE_MS with none. ***
    // A game with Start says so from Start (as before) and while it is pressed; a game without one (Spelling, Name
    // that, Math) from its first press. Either way nobody pressing for a while ends it, so an open game - started
    // and left, or never touched - neither keeps the bar away nor holds a new version for ever.
    // *** AND THE MUSIC FOLLOWS IT (row 2.107, 2026-10-31). *** The rows are quiz_flow.js's (off by default, argued
    // there); when somebody turns them on, the music plays exactly while this says "being played" - from Start or the
    // first press, until a pause, the end of the sitting, the panel hiding, or nobody pressing for the idle time - and
    // never under the demo (the demo is not playing). Also quiet while a view holds its speech for a clip (Name that's
    // recorded message): the clip is the question, and a bed under it is the bed under a question twice over.
    let musicHost = null;
    let unSpeaker = null;
    const plays = createPlayWatch(bus, ctx, { onChange: () => syncMusic() });
    function syncMusic() {
      if (!musicHost) return;
      let clip = false;
      try { clip = !!view.speechGate?.(); } catch { clip = false; }
      musicHost.follow(plays.playing() && !hidden && !dead && !paused && !clip);
    }
    const reducedMotion = reducedMotionOf(ctx);
    const gated = () => { try { return !!view.speechGate?.(); } catch { return false; } };
    const gameOf = (c) => {
      if (!gameKey) return ids[0];
      return ids.includes(c[gameKey]) ? c[gameKey] : (ids.includes(defaults[gameKey]) ? defaults[gameKey] : ids[0]);
    };

    // When a said line has finished (row 2.66: the wait after an answer follows the voice). `ctx.output` is
    // read each time: the kiosk builds it lazily.
    const speech = createSpeechWatch({ output: () => ctx.output });
    // Returns a promise for the end of the speech, or null when it cannot be known (quiz_flow.js createSpeechWatch).
    function speakNow(text) {
      if (!text || !ctx.output?.say) return null;
      try {
        if (lastSpeech && ctx.output.cancel) ctx.output.cancel(lastSpeech);
        const r = speech.say(text, { source: type });
        lastSpeech = r.id;
        return r.done;
      } catch (err) { console.error(`${type}: say`, err); return null; }
    }
    function say(lines) {
      // NOTHING IS SAID BEFORE START, OR WHILE PAUSED. The real engine only runs after Start, so this is
      // the belt to that pair of braces: a paused game's timers move on silently.
      if (!cfg.speak || dead || !begun || paused) return null;
      const text = lines.filter(Boolean).join(' ');
      if (!text) return null;
      // Held while a clip plays: said later, so its end is not known now (the reading time stands in).
      if (gated()) { held.push(text); return null; }
      return speakNow(text);
    }
    // The clip finished (or failed): say what was held, and open the grammar again.
    function release() {
      if (dead) return;
      const text = held.join(' ');
      held = [];
      if (text && cfg.speak) speakNow(text);
      reannounce();
      render();
    }

    function announceGrammar(g) {
      // Closed before Start and while paused: a waiting game must not take the room's words as answers.
      const closed = hidden || dead || gated() || !begun || paused;
      try {
        // An adapter's `dictation(item, cfg)` (Spelling's "Play with a word"): any words are the answer, so they are
        // written down instead of matched to a list (input_speech.js `dictation`).
        const s = engine.snapshot();
        const dictation = s.phase === 'asking' && !!games[s.game]?.dictation?.(s.item, cfg);
        bus.publish(GRAMMAR_TOPIC, { source: type, instanceId: ctx.instanceId || null, ...g, ...(dictation ? { dictation } : {}),
          ...(closed ? { open: false, words: [] } : {}) });
      } catch { /* nobody listening */ }
    }
    function reannounce() {
      const words = engine.grammar();
      announceGrammar({ open: words.length > 0, words, phase: engine.snapshot().phase });
    }

    function award({ amount, game, item, answer, misses = 0 }) {
      if (!ledger || !(amount > 0)) return;
      try { if (view.allowAward && view.allowAward({ amount, game, item, answer }) === false) return; }
      catch (err) { console.error(`${type}: allowAward`, err); }
      let note = `${game}: ${answer}`;
      try { if (view.pointNote) note = view.pointNote(game, item, answer); } catch { /* keep the plain one */ }
      Promise.resolve(ledger.award({ amount, well: wellAfter(misses), source: type, type: 'School', tags: [type, game], note }))
        .catch((err) => console.error(`${type}: points`, err));
    }

    function chime() {
      if (!cfg.sound) return;
      const lv = shortSoundLevel(ctx.audio);
      (typeof ctx.chime === 'function' ? ctx.chime : (l) => defaultChime(l, type))(lv);
    }

    const setTimer = typeof ctx.setTimer === 'function' ? ctx.setTimer : (fn, ms) => setTimeout(fn, ms);
    const clearTimer = typeof ctx.clearTimer === 'function' ? ctx.clearTimer : (id) => clearTimeout(id);

    const engine = createQuizEngine({
      // `view.cfgNow`: a game whose settings depend on something outside them, like scanning (walk_light.js), answers as asked.
      games, cfg: () => (view.cfgNow ? view.cfgNow(cfg) : cfg), rand, say, award, chime,
      onChange: () => render(),
      publishGrammar: (g) => announceGrammar(g),
      onReplay: (item) => view.onReplay?.(item, api),
      onDeal: (item) => view.onDeal?.(item, api),
      onResult: (r) => { if (!r.right) ledger?.missed?.(); view.onResult?.(r, api); },
      setTimer, clearTimer, ...(typeof ctx.now === 'function' ? { now: ctx.now } : {}),
    });

    // The board, for an entry game: rows come from the view for the current question.
    const board = createScanBoard(() => (engine.entryMode() && view.board ? view.board(engine.snapshot(), cfg) : []),
      { mode: () => cfg.boardScan || 'rows' });
    const boardActive = () => engine.snapshot().phase === 'asking' && !!engine.entryMode();

    function handleKey(k) {
      if (!k || k.off) return;
      // A key the VIEW owns, not the engine (row 2.45: the word builder's Hint and New letters, the
      // order game's Ready). Absent from every older board, so they are unchanged.
      if (k.view != null) { try { view.onKey?.(k, api); } catch (err) { console.error(`${type}: key`, err); } return; }
      if (k.key != null) engine.type(k.key, 'switch');
      else if (k.cmd) engine.press(k.cmd);
    }
    // ---- START, PAUSE, GO ON --------------------------------------------------------------------------
    function begin() {
      if (begun || dead) return false;
      stopDemo();
      begun = true; paused = false;
      // Start pressed (or "starts by itself"): being played. A game with no Start begins at once, unpressed: not yet.
      if (gate) plays.active();
      engine.start(gameOf(cfg));
      render();
      return true;
    }
    function pauseGame() {
      if (!begun || paused || dead) return;
      paused = true;
      try { if (lastSpeech && ctx.output?.cancel) ctx.output.cancel(lastSpeech); } catch { /* gone */ }
      lastSpeech = null;
      held = [];
      plays.pause();
      reannounce();
      render();
    }
    function resumeGame() {
      if (begin()) return;
      if (!paused || dead) return;
      paused = false;
      plays.active();
      reannounce();
      engine.press('repeat');      // the question again, if one is waiting
      render();
    }
    // ANY PRESS, waiting or paused, is Start / Go on - and nothing else.
    const gateInput = () => {
      if (!begun) { begin(); return true; }
      if (paused) { resumeGame(); return true; }
      return false;
    };

    // ---- THE DEMO: a second engine, answered by the computer ------------------------------------------
    const demoWanted = () => gate && !begun && !hidden && !dead && cfg.attract !== false && !reducedMotion()
      && typeof games[gameOf(cfg)]?.demo === 'function';
    function stopDemo() {
      if (demoTimer != null) { try { clearTimer(demoTimer); } catch { /* gone */ } demoTimer = null; }
      try { demoEng?.destroy(); } catch { /* gone */ }
      demoEng = null; demoGames = null;
    }
    function startDemo() {
      stopDemo();
      demoRested = false; demoSteps = 0; demoMemory = {};
      if (!demoWanted()) { render(); return; }
      const g = gameOf(cfg);
      const A = games[g];
      demoGames = { [g]: { ...A, items: () => {
        let it = null;
        try { it = A.demo(rand); } catch (err) { console.error(`${type}: demo`, err); }
        return it ? [it] : [];
      } } };
      // Its own engine: no say, no award, no chime, no grammar, no result - the defaults are all nothing.
      demoEng = createQuizEngine({ games: demoGames, rand, setTimer, clearTimer, onChange: () => render(),
        cfg: () => ({ ...cfg, answerBy: 'choices', twoSwitch: 'scan', sayChoice: false, askAnother: false, speak: false }) });
      agentNow = gameAgentFor(type, 'quiz');
      demoEng.start(g);
      demoTimer = setTimer(demoStep, DEMO_STEP_MS);
      render();
    }
    function demoStep() {
      demoTimer = null;
      if (!demoEng || dead || begun) return;
      demoSteps += 1;
      if (demoSteps * DEMO_STEP_MS >= demoLimitMs(cfg.attractForMs)) { demoRested = true; render(); return; }
      const s = demoEng.snapshot();
      let answer = null;
      try { answer = s.item ? String(demoGames[s.game]?.answer?.(s.item) ?? '') : null; } catch { answer = null; }
      const obs = { game: type, kind: 'quiz', t: demoSteps * DEMO_STEP_MS, actions: ['next', 'select', 'pick'],
        state: { phase: s.phase, question: s.askLine, choices: (s.candidates || []).map(String), highlight: s.highlight, answer } };
      const a = askAgent(agentNow, obs, { rand, memory: demoMemory });
      if (a?.act === 'next') demoEng.next();
      else if (a?.act === 'select') demoEng.select();
      else if (a?.act === 'pick' && a.value != null) demoEng.answer(String(a.value), 'touch');
      if (demoEng) demoTimer = setTimer(demoStep, DEMO_STEP_MS);
    }

    // The view's own layer (Quiz mix's "Play together" sheet) takes a move first, when it wants one.
    const viewMove = (m) => { try { return view.onMove?.(m, api) === true; } catch (err) { console.error(`${type}: move`, err); return false; } };
    const onNext = () => { if (viewMove('next')) return; if (gateInput()) return; if (boardActive()) { board.next(); render(); } else engine.next(); };
    // "DID YOU KNOW?" AND "HISTORY" AFTER AN ANSWER (between_rounds.js), for a game whose spec says `facts: true`. Next goes on, as it did;
    // Back goes along these, from the one beside Next, and round to Next; Select presses the lit one: Trivia's way (Mike, 2026-09-29). Walking or opening one stops the clock.
    const offer = spec.facts && !ctx.round ? createFactOffer(ctx, { source: type, on: () => cfg.dyk !== false, topic: () => view.topic?.(engine.snapshot(), cfg) || '',
      say: (t) => say([t]), aloud: () => !!cfg.speak, changed: () => render() }) : null;
    const walk = offer && walkOffers(offer, { hold: () => engine.hold(), render: () => render(), say: (t) => { if (cfg.sayChoice) say([t]); }, nextLabel: () => engine.stops()[0]?.label,
      stops: () => { const s = engine.snapshot(); return begun && ['celebrate', 'answer'].includes(s.phase) && (offer.open() || view.factsNow?.(s, cfg) !== false) ? offer.stops() : []; } });
    const offered = () => walk?.stops() || [];
    const onPrev = () => { if (viewMove('prev')) return; if (gateInput()) return; if (walk?.back()) return; if (boardActive()) { board.prev(); render(); } else engine.prev(); };
    const onSelect = () => {
      if (viewMove('select')) return;
      if (gateInput()) return;
      if (walk?.select()) return;
      if (!boardActive()) { engine.select(); return; }
      const k = board.select();
      if (k) handleKey(k); else render();
    };

    // A press or an answer counts as playing while the game is going (not waiting for Start, paused, or ended).
    const pressCounts = () => begun && !paused && !dead && engine.snapshot().phase !== 'done';
    const playedNow = () => { if (pressCounts()) plays.active(); };

    const api = {
      engine, cfg: () => cfg, render: () => render(), release, reannounce,
      dropHeld: () => { held = []; },
      setTimer, clearTimer, bus, ctx, mount, rand,
      begun: () => begun, paused: () => paused, start: () => begin(),
      // Say a line through the panel's own voice (silent before Start, while paused, or with speech off).
      say: (text) => say([text]),
      // Part of a question answered right: its points and its sound (Word Trellis: one word of the puzzle).
      award: ({ item, answer }) => { award({ amount: Number(cfg.correctPoints) || 0, game: engine.game(), item, answer }); chime(); },
    };

    function ensureSkeleton() {
      if (mount.querySelector('[data-quiz-root]')) return;
      // `.wg` is the size container (word games' rules); the grid is one level in, so it can ask
      // the container how wide it is and put a letter board beside the word rather than under it.
      mount.innerHTML = `<div class="wg gs-host" data-quiz-root data-quiz="${esc(type)}"><div class="qz-body" data-body>
        <h2 class="wg-ask" data-ask></h2>
        <div class="wg-mid" data-mid><div class="qz-left" data-left hidden></div><div class="wg-st" data-st aria-live="polite"></div></div>
        <div data-foot></div></div><div data-extra></div><div data-start-host hidden></div><div data-sheet-host hidden></div></div>`;
    }
    // The view's own layer (`view.sheetHtml`), redrawn only when what it shows changed (an input in it keeps its focus).
    let lastSheet = null;
    function paintSheet(root, s) {
      if (!view.sheetHtml) return;
      const host = root.querySelector('[data-sheet-host]');
      if (!host) return;
      let html = '';
      try { html = String(view.sheetHtml(s, cfg) || ''); } catch (err) { console.error(`${type}: sheet`, err); }
      if (html !== lastSheet) { host.innerHTML = html; lastSheet = html; host.hidden = !html; }
    }
    // The Start / Go on overlay, over whatever is showing (the demo, or the still first screen).
    function paintOverlay(root) {
      const host = root.querySelector('[data-start-host]');
      if (!host) return;
      const html = !gate || (begun && !paused) ? ''
        : paused ? startOverlayHtml({ label: 'Go on', text: 'Paused.' })
          : startOverlayHtml({ demo: !!demoEng && !demoRested });
      if (html !== lastOverlay) { host.innerHTML = html; lastOverlay = html; host.hidden = !html; }
      root.dataset.started = begun ? '1' : '0';
      root.dataset.paused = paused ? '1' : '0';
      root.dataset.demo = !begun && demoEng && !demoRested ? '1' : '0';
    }

    const q = (w) => `<q>${esc(w)}</q>`;
    const btn = (s, i, on) => `<button type="button" class="wg-btn" data-act="${esc(s.act)}" data-stop="${i}"${on ? ' data-on="1"' : ''}>${
      s.heard ? `${esc(s.label)}, <q>${esc(s.heard)}</q>` : esc(s.label)}</button>`;
    const btns = (s, hl) => `<div class="wg-btns">${s.map((x, i) => btn(x, i, i === hl)).join('')}</div>`;
    const hintP = (hint) => `<p class="wg-hint" data-hint>${fillHtml(cfg.hintLine, { hint: esc(hint) })}</p>`;

    function boardHtml(s) {
      const rows = (view.board ? view.board(s, cfg) : []).filter((r) => Array.isArray(r) && r.length);
      const b = board.snapshot();
      let flat = 0;
      return `<div class="qz-board" data-board data-scan="${b.mode}">${rows.map((row, ri) => {
        const rowOn = b.mode === 'rows' && b.level === 'rows' && b.row === ri;
        const entered = b.mode === 'rows' && b.level === 'keys' && b.row === ri;
        const keys = row.map((k, ci) => {
          const on = b.mode === 'keys' ? b.index === flat : (entered && b.col === ci);
          flat += 1;
          const attr = k.key != null ? `data-letter="${esc(k.key)}"` : `data-cmd="${esc(k.cmd)}"`;
          return `<button type="button" class="qz-key" ${attr} data-k="${ri}.${ci}"${k.off ? ' data-off="1"' : ''}${on ? ' data-on="1"' : ''}>${esc(k.label)}</button>`;
        }).join('');
        const back = entered ? `<button type="button" class="qz-key" data-rowback${b.col >= row.length ? ' data-on="1"' : ''}>Back</button>` : '';
        return `<div class="qz-row" data-row="${ri}"${rowOn ? ' data-on="1"' : ''}>${keys}${back}</div>`;
      }).join('')}</div>`;
    }

    function scoreHtml(s) {
      if (!begun) return '';           // the demo's "right answers" are not anybody's
      const own = showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
      if (!own) return '';
      const line = view.scoreLine ? String(view.scoreLine(s, cfg) || '') : `${s.rightCount} right so far.`;
      return `<p class="wg-count" data-score>${esc(line)}</p>`;
    }

    function render() {
      if (dead) return;
      ensureSkeleton();
      // Waiting for Start with a demo running: the demo's engine is what is drawn. Never scored.
      const E = !begun && demoEng ? demoEng : engine;
      const s = E.snapshot();
      // The sitting ended ("stop", "I'm done"): nobody is playing it now, until Play again.
      if (begun && s.phase === 'done') plays.rest();
      if (begun) {
        try {
          const detail = view.scoreDetail ? String(view.scoreDetail(s, cfg) || '')
            : (s.asked ? `${s.rightCount} of ${s.asked}` : '');
          score?.set(view.scoreValue ? Number(view.scoreValue(s, cfg)) || 0 : s.rightCount, { detail });
        } catch (err) { console.error(`${type}: score`, err); }
      }
      // A new question or a new phase starts the board over, at the top.
      const key = `${s.serial}:${s.phase}`;
      if (key !== lastKey) { lastKey = key; board.reset(); walk?.reset(); }

      const root = mount.querySelector('[data-quiz-root]');
      const askEl = root.querySelector('[data-ask]');
      const midEl = root.querySelector('[data-mid]');
      const leftEl = root.querySelector('[data-left]');
      const stEl = root.querySelector('[data-st]');
      const footEl = root.querySelector('[data-foot]');
      const extraEl = root.querySelector('[data-extra]');
      root.dataset.state = s.phase;
      root.dataset.game = s.game || '';
      root.dataset.motion = reducedMotion() ? 'reduce' : 'full';
      const body = root.querySelector('[data-body]');
      // `data-entry-mode`, not `data-entry`: that one is the typed letters' own element.
      if (s.phase === 'asking' && s.entryMode) body.dataset.entryMode = s.entryMode; else delete body.dataset.entryMode;

      const stops = E.stops();
      let ask = '';
      let st = '';
      let foot = '';
      let extra = '';
      const questionPhase = s.phase === 'asking' || s.phase === 'unsure' || s.phase === 'twoMiss';

      // THE LEFT: a picture, a card, dots, or a clip the view manages itself (a <video> must not be
      // rebuilt on every change, or it would restart under the person watching it).
      let showLeft = false;
      if (view.leftEl) {
        try { showLeft = !!view.leftEl(leftEl, s, cfg, api); } catch (err) { console.error(`${type}: left`, err); }
      } else {
        const html = s.item && questionPhase && view.left ? String(view.left(s, cfg) || '') : '';
        if (html !== leftHtml) { leftEl.innerHTML = html; leftHtml = html; }
        showLeft = !!html;
      }
      leftEl.hidden = !showLeft;
      midEl.className = `wg-mid${showLeft ? '' : ' wg-one'}`;
      // THE LIT ANSWER ('choices'): the tile the switch is on, outlined. Set on the live tiles, so a view's
      // cached markup is not rebuilt for every step of the switch.
      const pickTiles = [...leftEl.querySelectorAll('[data-pick]')];
      for (const el of pickTiles) {
        const on = s.phase === 'asking' && s.lit != null && el.dataset.pick === String(s.lit);
        if ((el.dataset.on === '1') !== on) { if (on) el.dataset.on = '1'; else delete el.dataset.on; }
      }
      const tilesShowPicks = s.offers === 'choices' && pickTiles.length > 0;

      // (A sitting ended from outside - `engine.end()` while waiting - is 'done' with no question: drawn as done.)
      if (!s.item && s.phase !== 'done') {
        ask = esc(title);
        let waiting = '';
        if (s.phase === 'loading' && view.waitingHtml) {
          try { waiting = String(view.waitingHtml(s, cfg) || ''); } catch (err) { console.error(`${type}: waiting`, err); }
        }
        const text = s.phase === 'loading' ? 'Getting ready…' : (s.feedback?.text || '');
        st = waiting || (text ? `<p class="wg-say wg-soft" data-${esc(s.phase)}>${esc(text)}</p>` : '');
      } else if (s.phase === 'asking') {
        ask = view.askHtml ? view.askHtml(s, cfg) : esc(s.askLine);
        const f = s.feedback;
        const fb = !f ? (s.voiceSeen ? '<p class="wg-say wg-soft">Say your answer.</p>' : '')
          : f.kind === 'wrong'
            ? `<p class="wg-say" data-feedback="wrong">${f.via === 'voice'
              ? fillHtml(cfg.wrongLine, { heard: q(f.heard) }) : esc(f.text)}</p>${viewPart('wrongHtml', s)}${f.hint ? hintP(f.hint) : ''}`
            : f.kind === 'hint' ? hintP(f.hint)
              : `<p class="wg-say" data-feedback="${esc(f.kind)}">${esc(f.text)}</p>`;
        st = `${fb}${s.entryMode && view.entryHtml ? view.entryHtml(s, cfg) : ''}`;
        if (s.entryMode) {
          foot = `<div class="wg-foot qz-foot">${boardHtml(s)}</div>`;
        } else if (s.offers === 'choices') {
          // The answers are the stops. Drawn as the view's own tiles when it has them (lit above), else as
          // buttons here; either way a tap answers through `data-pick`.
          const lead = s.voiceSeen ? 'Or step through them with your switch.' : 'Say it, tap it, or step through with your switch.';
          const shown = stops.map((x, i) => [x, i]).filter(([x]) => !(tilesShowPicks && x.act === 'pick'));
          const html = shown.map(([x, i]) => (x.act === 'pick'
            ? `<button type="button" class="wg-btn" data-pick="${esc(x.value)}" data-stop="${i}"${i === s.highlight ? ' data-on="1"' : ''}>${esc(x.label)}</button>`
            : btn(x, i, i === s.highlight))).join('');
          foot = `<div class="wg-foot"><span>${lead}</span>${html ? `<div class="wg-btns">${html}</div>` : ''}</div>`;
        } else {
          const lead = s.voiceSeen ? 'Or press your switch.' : 'Press your switch, or tap.';
          const offer = s.candLine ? ` <b data-offer-line>${esc(s.candLine)}</b>` : '';
          foot = `<div class="wg-foot"><span>${lead}${offer}</span>${btns(stops, s.highlight)}</div>`;
        }
      } else if (s.phase === 'unsure') {
        ask = view.askHtml ? view.askHtml(s, cfg) : esc(s.askLine);
        const line = s.unsure.reason
          ? fillHtml(cfg.unsureLine, { heard: q(s.unsure.heard), reason: esc(s.unsure.reason) })
          : fillHtml(cfg.unsureNoReasonLine, { heard: q(s.unsure.heard) });
        st = `<p class="wg-say" data-unsure>${line}</p>${btns(stops, s.highlight)}`;
      } else if (s.phase === 'twoMiss') {
        ask = view.askHtml ? view.askHtml(s, cfg) : esc(s.askLine);
        const f = s.feedback;
        const wrong = f ? `<p class="wg-say wg-soft" data-feedback="wrong">${f.via === 'voice'
          ? fillHtml(cfg.wrongLine, { heard: q(f.heard) }) : esc(f.text)}</p>` : '';
        st = `${wrong}<p class="wg-say" data-offer>${esc(cfg.twoMissLine)}</p>${btns(stops, s.highlight)}`;
      } else if (offered().length && offer.open()) {
        // A fact is up, in the answer's place, with the same Next.
        st = afterAnswerHtml({ phase: 'fact', answer: '<div data-between></div>', next: stops[0]?.label || s.nextLabel,
          others: offer.html('wg-btn', walk.lit()), lit: walk.lit() < 0 });
      } else if (s.phase === 'celebrate' || s.phase === 'answer') {
        // A right answer, or a revealed one: the same parts in the same order (`afterAnswerHtml`), and the Next
        // button. The next question follows by itself after THE WAIT AFTER AN ANSWER (quiz_flow.js), or on Next.
        ask = esc(verdictLine(s.phase, cfg));
        st = afterAnswerHtml({ phase: s.phase, question: askedHtml(s), answer: pairHtml(s), explain: explainHtml(s),
          more: viewPart('moreHtml', s), source: viewPart('sourceHtml', s), points: viewPart('pointsHtml', s) + scoreHtml(s),
          next: stops[0]?.label || s.nextLabel, waits: !!s.waitsForNext, others: offered().length ? offer.html('wg-btn', walk.lit()) : '', lit: !walk || walk.lit() < 0 });
        if (s.phase === 'celebrate') {
          extra = STARS.map(([l, t], i) => `<span class="wg-star" style="left:${l}%;top:${t}%;animation-delay:${i * 60}ms"></span>`).join('')
            + `<img class="wg-cat" src="${CAT_URL}" alt="">`;
        }
      } else if (s.phase === 'gentle') {
        ask = esc(s.feedback?.text || '');
        st = `<div class="wg-right" data-gentle>${pairHtml(s)}${btns(stops, s.highlight)}</div>`;
      } else if (s.phase === 'another') {
        // "Would you like to do another one?" - only with the `askAnother` setting on (off by default).
        // A revealed answer stays on screen above it.
        ask = esc(cfg.anotherLine);
        const shown = s.revealed && s.pair
          ? `${pairHtml(s)}<p class="wg-say wg-soft" data-revealed>${explainHtml(s)}</p>` : '';
        st = `<div class="wg-right" data-another>${shown}${btns(stops, s.highlight)}${scoreHtml(s)}</div>`;
      } else if (s.phase === 'done') {
        ask = esc(cfg.doneLine);
        // `view.doneHtml` (Quiz mix): what a finished game shows above Play again (its final table).
        let done = '';
        try { done = view.doneHtml ? String(view.doneHtml(s, cfg) || '') : ''; } catch (err) { console.error(`${type}: done`, err); }
        st = `<div class="wg-right">${done || scoreHtml(s)}${btns(stops, s.highlight)}</div>`;       // a table has the scores in it already, so not both
      }
      let turn = '';
      try { turn = view.turnHtml ? String(view.turnHtml(s, cfg) || '') : ''; }
      catch (err) { console.error(`${type}: turn`, err); }
      askEl.innerHTML = turn + ask;
      stEl.innerHTML = st;
      offer?.draw(stEl);
      footEl.innerHTML = foot;
      extraEl.innerHTML = extra;
      paintOverlay(root);
      paintSheet(root, s);
      syncMusic();       // a clip starting or ending changes nothing else the play watch sees
    }

    function explainHtml(s) {
      if (view.explainHtml) return view.explainHtml(s, cfg);
      return esc(s.pair?.explain || '');
    }
    // A view's optional part (after an answer: `moreHtml`, `sourceHtml`, `pointsHtml`, row 2.66; after a miss: `wrongHtml`), '' when it has none.
    function viewPart(name, s) {
      try { return typeof view[name] === 'function' ? String(view[name](s, cfg) || '') : ''; }
      catch (err) { console.error(`${type}: ${name}`, err); return ''; }
    }
    // The question that was asked, on the after-answer screen. The view's own markup when it has one.
    function askedHtml(s) {
      try { return view.askHtml ? String(view.askHtml(s, cfg) || '') : esc(s.askLine); }
      catch { return esc(s.askLine); }
    }
    function pairHtml(s) {
      if (!s.pair) return '';
      if (view.pairHtml) return view.pairHtml(s, cfg);
      return `<div class="wg-pair" data-pair>${esc(up(s.pair.answer))}</div>`;
    }

    return {
      __engine: engine,
      __board: board,
      __probe: () => engine.snapshot(),
      __api: api,
      // Start, pause and the demo, for the suites.
      __gate: () => ({ begun, paused, demo: !!demoEng, demoRested, demoSteps, agent: agentNow?.id || null,
        demoSnap: demoEng ? demoEng.snapshot() : null }),
      __plays: plays,
      hear: (result) => { if (begun && !paused) { engine.hear(result); playedNow(); } },
      init() {
        ensureQuizStyle(mount.ownerDocument || (typeof document !== 'undefined' ? document : null));
        try { ledger = typeof ctx.makeEvents === 'function' ? createPointsLedger({ makeEvents: ctx.makeEvents, instanceId: ctx.instanceId, bus }) : null; }
        catch (err) { ledger = null; console.error(`${type}: no points ledger`, err); }
        score = createScoreSource(bus, { source: type, label: scoreLabel, instance: ctx.instanceId || null,
          onShownChange: () => render() });
        // Row 2.107: the music (game_music_host.js), on the speaker arbiter as every game's is: media tier, so it ducks
        // under speech; the music group, so a video outranks it. `ctx.makeAudioContext`: the suites' seam.
        try {
          musicHost = createGameMusicHost(ctx, { audio: ctx.audio || null, audioId: `${type}-music:${ctx.instanceId || type}`,
            cfg: () => cfg, defaultMode: QUIZ_MUSIC_DEFAULT });
        } catch (err) { musicHost = null; console.error(`${type}: no music`, err); }
        unSpeaker = followPanelSpeaker(state, () => [musicHost?.music]);
        const onSkip = () => { if (viewMove('skip')) return; if (gateInput()) return; engine.skip(); };
        bus.subscribe(`${type}/next`, onNext);
        bus.subscribe(`${type}/prev`, onPrev);
        bus.subscribe(`${type}/select`, onSelect);
        bus.subscribe(`${type}/skip`, onSkip);
        // Pause / Play (the bar's button, Space, "pause" / "play" / "start" - actions.js maps the verbs here).
        // `/resume` and not `/play`: `/play` already names a game ("play brain games").
        bus.subscribe(`${type}/pause`, () => pauseGame());
        bus.subscribe(`${type}/resume`, () => resumeGame());
        const moves = { next: onNext, prev: onPrev, select: onSelect, skip: onSkip };
        for (const [move, topics] of Object.entries(extraTopics || {})) {
          if (!moves[move]) continue;
          for (const t of (Array.isArray(topics) ? topics : [topics])) if (t) bus.subscribe(t, moves[move]);
        }
        if (gameKey) {
          // "Play brain games" said aloud, or a switch bound to it: that game, and - waiting for Start - it
          // starts, because asking for a game by name IS pressing Start.
          bus.subscribe(`${type}/play`, (p) => {
            const g = typeof p === 'string' ? p : p?.[gameKey] ?? p?.game;
            if (!ids.includes(g)) return;
            if (!begun) { state?.set?.({ [gameKey]: g }); cfg = { ...cfg, [gameKey]: g }; begin(); return; }
            if (paused) resumeGame();
            if (engine.setGame(g)) state?.set?.({ [gameKey]: g });
          });
        }
        bus.subscribe(ANSWER_TOPIC, (r) => { if (begun && !paused) engine.hear(r); });
        mount.addEventListener('click', (e) => {
          // The view's own layer first (Quiz mix's "Play together"): a press there is not Start.
          try { if (view.onClick?.(e, api) === true) return; } catch (err) { console.error(`${type}: click`, err); }
          // Waiting or paused: a press anywhere on it (Start, Go on, a demo tile) starts or goes on.
          if (gate && (!begun || paused) && mount.contains(e.target)) { gateInput(); return; }
          const a = e.target.closest?.('button[data-act]');
          if (a) { engine.press(a.dataset.act); return; }
          const o = e.target.closest?.('button[data-between-act]');
          if (o && walk) { walk.press(o.dataset.betweenAct); return; }
          const p = e.target.closest?.('button[data-pick]');
          if (p) { engine.answer(p.dataset.pick, 'touch'); return; }
          const k = e.target.closest?.('button[data-k]');
          if (k) {
            const [ri, ci] = k.dataset.k.split('.').map(Number);
            const rows = view.board ? view.board(engine.snapshot(), cfg) : [];
            handleKey(rows?.[ri]?.[ci]);
          }
        });
        // BEING PLAYED: every way this game is pressed or answered (subscribed after the game's own, so a press that
        // ends the sitting is seen ended).
        plays.watch({
          topics: [`${type}/next`, `${type}/prev`, `${type}/select`, `${type}/skip`, ANSWER_TOPIC,
            ...(gameKey ? [`${type}/play`] : []),
            ...Object.values(extraTopics || {}).flatMap((t) => (Array.isArray(t) ? t : [t]))],
          mount, when: pressCounts,
        });
        try { view.init?.(api); } catch (err) { console.error(`${type}: view init`, err); }
        if (gate) ensureStartStyle(mount.ownerDocument || (typeof document !== 'undefined' ? document : null));
        let configured = false;
        const apply = (snap) => {
          const prevGame = gameOf(cfg);
          const prevCfg = cfg;
          cfg = { ...FLOW_DEFAULTS, ...defaults, ...(snap || {}) };
          try { view.onConfig?.(cfg, prevCfg, api); } catch (err) { console.error(`${type}: config`, err); }
          try { musicHost?.apply(cfg, prevCfg); } catch (err) { console.error(`${type}: music`, err); }
          if (!configured) return;                 // the first settings: whether it starts is decided below
          const g = gameOf(cfg);
          // Still waiting for Start: the demo follows the game picked and "While nobody is playing".
          if (!begun) {
            if (g !== prevGame || prevCfg.attract !== cfg.attract || !!demoEng !== demoWanted()) startDemo(); else render();
            return;
          }
          if (g !== prevGame && g !== engine.game()) engine.setGame(g);
          else render();
        };
        if (state?.subscribe) state.subscribe(apply);
        configured = true;
        // OPENS WAITING FOR START (a game that opts in), unless the panel starts by itself (game_start.js).
        startOrWait(ctx, { decide: () => !gate || shouldAutostart(cfg, { fallback: autostartDefault, alone: panelAlone(ctx) }),
          waiting: () => !begun && !dead, start: () => begin(), wait: () => { plays.pause(); startDemo(); } });
      },
      onResize() {},
      onHide() {
        hidden = true;
        plays.rest();          // a game nobody can see is not being played
        offer?.away();
        if (!begun) stopDemo();
        reannounce(); state?.flush?.(); try { view.onHide?.(api); } catch { /* noop */ }
      },
      onShow() {
        hidden = false;
        if (!begun && !demoRested) startDemo();
        reannounce(); try { view.onShow?.(api); } catch { /* noop */ }
      },
      // The view's own live choices, and the music's ("Music from", "Music folder", "Which favorite").
      settingsChoices: () => ({ ...(musicHost?.settingsChoices?.() || {}), ...(view.settingsChoices ? view.settingsChoices() : {}) }),
      destroy() {
        dead = true;
        try { unSpeaker?.(); } catch { /* gone */ } unSpeaker = null;
        plays.destroy();
        try { musicHost?.destroy(); } catch { /* gone */ } musicHost = null;
        stopDemo();
        reannounce();
        offer?.destroy();
        engine.destroy();
        speech.destroy();
        try { view.destroy?.(api); } catch { /* gone */ }
        try { if (lastSpeech && ctx.output?.cancel) ctx.output.cancel(lastSpeech); } catch { /* gone */ }
        lastSpeech = null;
        held = [];
        try { score?.destroy(); } catch { /* gone */ }
        score = null;
        try { ledger?.destroy?.(); } catch { /* gone */ }
        ledger = null;
      },
    };
  };
}
