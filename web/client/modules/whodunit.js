// modules/whodunit.js — "WHO TOOK THE PIE?": a line-up, a few clues, and one press to say who did it.
//
// CHECKED FIRST: no guessing-from-clues game was here. Who's who (whoswho.js) asks who a real person in a photo is; Name that
// asks what a thing is. This is the shared answer game (../quiz_view.js, ../quiz_flow.js: Start, pause, voice, one switch,
// misses, points, demo) with the avatar's faces (../avatar.js) as the answers, and ../whodunit.js as the rules.
//
// HOW IT PLAYS. Something silly has happened, and the first clue is up. Pick a face any time, or ask for another clue. A
// wrong guess is nobody's failure: that face was somewhere else, is crossed out, and the next clue comes. There is no timer.
//
// ONE BUTTON PLAYS ALL OF IT. The light moves along the faces and "Another clue" by itself (`lightMoves`, as in Adventure), and
// a press picks the lit one. With nobody pressing it rests after LIGHT_LAPS laps; the next press only starts it again.
//
// GUESSING EARLY IS ALLOWED, ARGUED. AGAINST: a lucky guess skips the thinking. FOR, and it wins: choosing between one more
// clue and a hunch is the fun of it, and the end says how many clues it took, so there is something to do better next time.

import { registerModule } from '../module.js';
import { flowSettings, fill, esc, normalize, readingMs } from '../quiz_flow.js';
import { quizModule } from '../quiz_view.js';
import { autostartFields, attractFields, ATTRACT_DEFAULTS, START_VOICE } from '../game_start.js';
import { ownScoreField } from '../score_source.js';
import { watchPersonStart, levelOfStart } from '../person_start.js';
import { renderAvatar } from '../avatar.js';
import { flashLimit, minFlashPeriodMs } from '../flash_limit.js';
import { LEVELS, makeCase, moreClues, ruledOut, personOf, clueWords, describeLook, pictureOf } from '../whodunit.js';

export const GAME = 'whodunit';
export const GAMES = Object.freeze([GAME]);
export const TITLE = 'Who Took the Pie?';
/** The one choice that is not a face. */
export const MORE = 'another clue';

export const LINES = Object.freeze({
  askWho: 'Who did it?',
  fibRule: 'Only the one who did it is fibbing.',
  sayIt: '{name} says: it was somebody {clue}.',
  alibiLine: '{name} was {alibi}.',
  caughtLine: 'It was {name}! {name} says: {why}',
  // The shared lines, in this game's words: nobody is "incorrect", they are only not the one.
  wrongLine: 'It was not {heard}.',
  switchWrongLine: 'It was not {heard}.',
  hintLine: '{hint}',
  rightLine: 'Case closed! {explain}',
  answerLine: 'Here is who did it. {explain}',
});
const LINE_LABELS = { askWho: 'The question', fibRule: 'The rule at Expert', sayIt: 'What each one says, at Expert',
  alibiLine: 'Where somebody else was', caughtLine: 'Who it was' };

// EACH DEFAULT, ARGUED:
//   level auto            the person's own starting level (person_start.js); nobody has said: easy. All four are on the Start screen.
//   crossOut auto         done for you at Easy and Medium; at Hard and Expert, working it out is the game.
//   colorClues on         they are the easiest clues for most people. Off for somebody who does not tell colors apart.
//   sayLooks off          saying each face's hair and shirt makes a walk along six of them long. On for somebody who cannot see them.
//   missesBeforeOffer 3   the shared default is 2; here each miss brings a clue, so there is a reason for one more try.
//   lightMoves auto       so one button is enough. Next, touch and voice work beside it. AGAINST: a light that moves asks for good
//                         timing; "only when told" is one choice away, and it waits until the clues have been read.
//   scanMs 4 s            Adventure's is 6, for a whole sentence. A name is one word, and with six faces 6 s is most of a minute a lap.
export const LIGHT_LAPS = 3;     // Adventure's number: an empty room does not watch a light go round
export const DEFAULTS = Object.freeze({
  lightMoves: 'auto', scanMs: 4000,
  level: 'auto', crossOut: 'auto', colorClues: true, sayLooks: false, answerBy: 'choices', missesBeforeOffer: 3,
  autostart: false, autostartAlone: 'same', ...ATTRACT_DEFAULTS, ...LINES,
});

// `twoSwitch` (Select is Yes, Next is No) is left out: there is no yes / no question here to answer with them.
const shared = flowSettings({ lines: LINES, labels: LINE_LABELS }).filter((f) => f.key !== 'twoSwitch')
  .map((f) => (f.key in DEFAULTS ? { ...f, default: DEFAULTS[f.key] } : f));
const SETTINGS = [
  { key: 'level', label: 'How hard', kind: 'choice', default: 'auto', level: 'essential',
    options: [{ value: 'auto', label: 'Their starting level for games' }, { value: 'easy', label: 'Easy: 3 faces' }, { value: 'medium', label: 'Medium: 4 faces' },
      { value: 'hard', label: 'Hard: 6 faces' }, { value: 'expert', label: 'Expert: one of them is fibbing' }],
    note: 'Starts with the next case. You can also choose it when you press Start.' },
  ...autostartFields({ on: false }),
  ...attractFields({ on: true }),
  ownScoreField({ level: 'essential' }),
  { key: 'lightMoves', label: 'The light on the faces', kind: 'choice', default: 'auto', level: 'standard',
    options: [{ value: 'auto', label: 'Moves by itself. A press picks the lit one, so one button can play' }, { value: 'off', label: 'Moves only when told: Next moves it, Select picks' }],
    note: 'Touching a face always picks it. The light rests after three times round with no press; the next press starts it again.' },
  { key: 'scanMs', label: 'How long each face stays lit', kind: 'choice', default: 4000, level: 'standard',
    options: [2000, 3000, 4000, 6000, 8000, 10000, 15000].map((v) => ({ value: v, label: `${v / 1000} seconds` })),
    note: 'Not faster than the screen’s flashing limit.', appliesWhen: (v) => !v || v.lightMoves !== 'off' },
  { key: 'crossOut', label: 'Cross out the faces a clue rules out', kind: 'choice', default: 'auto', level: 'standard',
    options: [{ value: 'auto', label: 'On Easy and Medium' }, { value: 'on', label: 'Yes' }, { value: 'off', label: 'No, only wrong guesses' }] },
  { key: 'colorClues', label: 'Clues about colors', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No', note: 'Starts with the next case.' },
  { key: 'sayLooks', label: 'Say what each face looks like', default: false, level: 'standard', onLabel: 'Yes, with the name', offLabel: 'Only the name',
    note: 'As a switch or the arrow keys move along them.' },
  ...shared,
];

// How many cases are remembered, so the same crime does not come straight back: half of them.
const REMEMBER = 6;

const STYLE_ID = 'whodunit-style';
const CSS = `
.wg[data-quiz="whodunit"] .wg-ask{font-size:clamp(17px,5.4cqmin,64px);text-wrap:balance}
.wg[data-quiz="whodunit"] .wg-mid{grid-template-columns:1fr;justify-items:center;align-content:center;gap:1.5cqmin}
.wg[data-quiz="whodunit"] .wg-st{justify-items:center;text-align:center}
.wg[data-quiz="whodunit"] .qz-left{width:100%}
.wg[data-quiz="whodunit"][data-started="0"] [data-start-host]{display:none}
/* The hint is the new clue, which is on the list already, and where they were, which is under the face. It is only said. */
.wg[data-quiz="whodunit"] .wg-hint{display:none}
.wd-crime{display:flex;align-items:center;justify-content:center;gap:2cqmin}
.wd-crime svg{flex:none;width:clamp(34px,11cqmin,120px);aspect-ratio:1}
.wd-room{display:grid;gap:1.6cqmin;justify-items:center;width:100%}
.wd-clues{margin:0;padding:0;list-style:none;display:grid;gap:.4cqmin;justify-items:center;text-align:center;color:var(--text);
  font:600 clamp(14px,3.8cqmin,46px)/1.25 var(--font)}
.wd-clues li[data-new]{font-weight:800;font-size:1.15em}
.wd-faces{--wd:min(calc(90cqw / var(--wd-n) - 3cqmin),38cqh,320px);display:grid;gap:2cqmin;justify-content:center;grid-template-columns:repeat(var(--wd-n),var(--wd))}
.wd-face{display:grid;align-content:start;justify-items:center;gap:.4cqmin;padding:0 0 .6cqmin;overflow:hidden;border:max(2px,.5cqmin) solid var(--border);
  border-radius:2.5cqmin;background:var(--surface);color:var(--text);font:800 clamp(15px,4.4cqmin,56px)/1.15 var(--font);text-align:center;cursor:pointer}
.wd-face svg{display:block;width:100%;height:auto;aspect-ratio:1}
.wd-face small{padding:0 .5em;font-weight:600;font-size:max(12px,.72em);text-wrap:balance}
.wd-face[data-on="1"]{outline:max(3px,1cqmin) solid var(--scan-ring,var(--focus,var(--link)));outline-offset:max(2px,.4cqmin)}
/* Ruled out: faded, and a line across, so it reads without the fading. */
.wd-pic{position:relative;width:100%}
.wd-face[data-out]{cursor:default;border-style:dashed}
.wd-face[data-out] .wd-pic svg{opacity:.3}
.wd-face[data-out] .wd-pic::after{content:"";position:absolute;inset:0;background:linear-gradient(to top right,transparent calc(50% - .6cqmin),var(--text) calc(50% - .5cqmin),var(--text) calc(50% + .5cqmin),transparent calc(50% + .6cqmin))}
.wd-face[data-out] b{text-decoration:line-through}
.wd-more{min-height:max(48px,9cqmin);font-size:clamp(16px,4.4cqmin,54px)}
.wd-caught{display:flex;align-items:center;justify-content:center;gap:3cqmin}
.wd-caught > svg{flex:none;width:clamp(96px,34cqmin,360px);height:auto;aspect-ratio:1;border-radius:3cqmin}
.wd-bubble{margin:0;padding:.6em .9em;max-width:16em;border:max(2px,.5cqmin) solid var(--border);border-radius:1em;background:var(--surface);
  color:var(--text);font:700 clamp(16px,5cqmin,60px)/1.25 var(--font);text-align:start}
.wd-start{background:var(--surface);border-top:max(2px,.5cqmin) solid var(--border)}
.wd-start .gs-btn{min-width:max(96px,20cqmin);min-height:max(52px,10cqmin);font-size:clamp(16px,4.6cqmin,52px)}
.wd-start .gs-note{flex-basis:100%;text-align:center;background:none}
@container (max-aspect-ratio: 1/1){
  .wd-faces{--wd:min(calc(92cqw / var(--wd-p) - 3cqmin),22cqh);grid-template-columns:repeat(var(--wd-p),var(--wd))}
}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

registerModule(
  { type: GAME, title: TITLE, core: 'new',
    description: 'A small detective game. Something silly has happened, and one of the faces did it. Clues say what they look like. '
      + 'Rule the others out and pick who it was, by touch, by voice or with one switch. A wrong guess brings another clue.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: START_VOICE },
  (ctx) => {
    const rand = ctx.rand || Math.random;
    let cfg = { ...DEFAULTS };
    let api = null;
    let recent = [];
    let brief = false;           // just guessed: ask "Who did it?" without the whole story again
    let startAt = null;          // which button of the Start screen a switch is on
    const theirStart = watchPersonStart(ctx, { onChange: () => api?.render() });

    const level = () => (LEVELS[cfg.level] ? cfg.level : levelOfStart(theirStart.word()));
    const crosses = (it, c = cfg) => (c.crossOut === 'on' || c.crossOut === 'off' ? c.crossOut === 'on' : LEVELS[it.level].cross);
    const outOf = (it, c) => ruledOut(it, { cross: crosses(it, c) });
    // With one face left there is nothing more to ask.
    const canAsk = (it, c) => moreClues(it) && outOf(it, c).length < it.people.length - 1;
    const lastClue = (it) => it.clues[it.shown - 1]?.text || '';

    // ---- the light that moves by itself ---------------------------------------------------------------------------
    let lightTimer = null, lightKey = '', lightSteps = 0, hidden = false;
    const lightStep = () => Math.max(Number(cfg.scanMs) || DEFAULTS.scanMs, minFlashPeriodMs(flashLimit(ctx)));
    const lightRests = () => lightSteps >= api.engine.stops().length * LIGHT_LAPS;
    function stopLight() { if (lightTimer != null) { api.clearTimer(lightTimer); lightTimer = null; } }
    function armLight(ms) {
      stopLight();
      if (cfg.lightMoves === 'off' || hidden || !api.begun() || api.paused()) return;
      const s = api.engine.snapshot();
      if (!['asking', 'unsure', 'twoMiss'].includes(s.phase) || api.engine.stops().length < 2 || lightRests()) return;
      lightTimer = api.setTimer(() => { lightTimer = null; lightSteps += 1; api.engine.next(); armLight(lightStep()); }, ms);
    }
    /** After each drawing: something new to read starts the light over, once it has been read (or said). */
    function followLight() {
      const s = api.engine.snapshot();
      const it = s.item;
      const key = [api.begun(), api.paused(), hidden, cfg.lightMoves, cfg.scanMs, s.serial, s.phase, it?.shown, it?.out.length].join();
      if (key === lightKey) return;
      const old = lightKey.split(',');
      lightKey = key;
      lightSteps = 0;
      const fresh = old[5] !== String(s.serial) || old[1] !== String(api.paused());
      const words = !it ? '' : fresh ? s.askLine : lastClue(it);
      armLight(readingMs(words, cfg.readWpm) + lightStep());
    }

    /** One more clue, asked for. */
    function another() {
      const s = api.engine.snapshot();
      if (s.phase !== 'asking' || !s.item || !canAsk(s.item)) return;
      s.item.shown += 1;
      api.engine.rechoose();
      api.say(lastClue(s.item));
    }

    const adapter = {
      items() {
        const c = makeCase({ level: level(), rand, avoid: recent, colors: cfg.colorClues !== false });
        if (!c) return [];
        recent = [...recent, c.id].slice(-REMEMBER);
        return [c];
      },
      empty: () => 'No case today. Try another choice in the settings.',
      // The computer's own case has all its clues up, so the face it picks is one a person watching can work out too.
      demo(r = rand) { const c = makeCase({ level: 'easy', rand: r }); if (c) c.shown = c.clues.length; return c; },
      ask(it, c) {
        if (brief) return c.askWho;
        const story = it.fib ? [...it.people.map((p) => fill(c.sayIt, { name: p.name, clue: clueWords(p.says) })), c.fibRule]
          : it.clues.slice(0, it.shown).map((k) => k.text);
        return [it.crime, ...story, c.askWho].join(' ');
      },
      candidates(it, c) {
        const out = outOf(it, c);
        return [...it.people.map((p) => p.name).filter((n) => !out.includes(n)), ...(canAsk(it, c) ? [MORE] : [])];
      },
      choiceLabel(it, v, c) {
        const p = personOf(it, v);
        if (!p) return 'Another clue';
        return c.sayLooks ? `${p.name}: ${describeLook(p.look)}` : p.name;
      },
      // A wrong guess rules that face out and puts the next clue up. (Only a real guess comes here: this game has no
      // yes / no shape, where the engine also judges an answer nobody has given.)
      judge(it, v) {
        if (v === it.who) return true;
        if (!personOf(it, v)) return null;
        if (!it.out.includes(v)) {
          it.out.push(v);
          it.fresh = moreClues(it);
          if (it.fresh) it.shown += 1;
          api?.engine.rechoose();
        }
        brief = true;
        Promise.resolve().then(() => { brief = false; });
        return false;
      },
      hint(it, n, c) {
        const p = personOf(it, it.out[it.out.length - 1]);
        return p ? [fill(c.alibiLine, { name: p.name, alibi: p.alibi }), it.fresh ? lastClue(it) : ''].join(' ').trim() : '';
      },
      answer: (it) => it.who,
      explain: (it, answer, c) => fill(c.caughtLine, { name: it.who, why: it.why }),
      vocab: (it) => [...it.people.map((p) => p.name.toLowerCase()), MORE, 'next clue', 'a clue'],
      fromVoice(it, { text }) {
        const t = normalize(text);
        if (/\bclue\b/.test(t)) return { command: 'more' };
        const named = it.people.filter((p) => t.split(' ').includes(p.name.toLowerCase()));
        return named.length === 1 ? { value: named[0].name } : null;
      },
      command(cmd, it) {
        if (cmd !== 'more') return null;
        if (!canAsk(it)) return 'ask';
        another();
        return true;
      },
      nextLabel: () => 'Next case',
    };

    function faceHtml(it, p, out) {
      const isOut = out.includes(p.name);
      const words = it.out.includes(p.name) ? `<small>was ${esc(p.alibi)}</small>`
        : it.fib ? `<small>“It was somebody ${esc(clueWords(p.says))}.”</small>` : '';
      const label = `${p.name}: ${describeLook(p.look)}${isOut ? '. Ruled out' : ''}`;
      const inside = `<span class="wd-pic">${renderAvatar(p.look, { title: label, animate: !isOut })}</span><b>${esc(p.name)}</b>${words}`;
      return isOut ? `<div class="wd-face" data-face="${esc(p.name)}" data-out>${inside}</div>`
        : `<button type="button" class="wd-face" data-face="${esc(p.name)}" data-pick="${esc(p.name)}">${inside}</button>`;
    }

    // ---- how hard, on the Start screen (as the crossword asks it) ------------------------------------------------
    const ids = Object.keys(LEVELS);
    const lit = () => startAt ?? ids.indexOf(level());
    function startWith(id) {
      cfg = { ...cfg, level: id };
      try { ctx.state?.set?.({ level: id }); } catch (err) { console.error('whodunit: level', err); }
      api.start();
    }

    const view = {
      askHtml: (s) => `<span class="wd-crime">${pictureOf(s.item.id)}<span>${esc(s.item.crime)}</span></span>`,
      left(s, c) {
        const it = s.item;
        const n = it.people.length;
        const out = outOf(it, c);
        const clues = it.fib ? [`<li data-new>${esc(c.fibRule)}</li>`]
          : it.clues.slice(0, it.shown).map((k, i) => `<li${i === it.shown - 1 ? ' data-new' : ''}>${esc(k.text)}</li>`);
        // Held upright, four faces are two rows of two; a row of four would be the size of stamps on a phone.
        return `<div class="wd-room"><ul class="wd-clues" data-clues>${clues.join('')}</ul>
          <div class="wd-faces" style="--wd-n:${n};--wd-p:${n === 4 ? 2 : 3}">${it.people.map((p) => faceHtml(it, p, out)).join('')}</div>
          ${canAsk(it, c) ? `<button type="button" class="qz-pick wd-more" data-pick="${MORE}" data-small>Another clue</button>` : ''}</div>`;
      },
      pairHtml(s) {
        const p = personOf(s.item, s.item.who);
        return `<div class="wd-caught" data-pair>${renderAvatar({ ...p.look, mouth: 'open', eyes: 'wide' }, { title: `${p.name}: ${describeLook(p.look)}` })}
          <p class="wd-bubble">${esc(s.item.why)}</p></div>`;
      },
      explainHtml(s) {
        const it = s.item;
        const took = s.revealed || it.fib ? '' : ` It took ${it.shown === 1 ? 'one clue' : `${it.shown} clues`}.`;
        return esc(`It was ${it.who}!${it.fib ? ` ${it.who} was the one fibbing.` : ''}${took}`);
      },
      onClick(e) {
        if (!api.begun()) {
          const to = e.target.closest?.('[data-start-level]');
          if (to) startWith(to.dataset.startLevel);
          return !!to;
        }
        if (api.paused() || !e.target.closest?.(`[data-pick="${MORE}"]`)) return false;
        another();
        return true;
      },
      onMove(m) {
        if (!api.begun()) {
          if (m === 'select') startWith(ids[lit()]);
          else if (m === 'next' || m === 'prev') { startAt = (lit() + (m === 'next' ? 1 : ids.length - 1)) % ids.length; api.render(); } else return false;
          return true;
        }
        // Somebody is there: the laps start again. A press on a light that had come to rest does only that.
        const rested = m === 'select' && !api.paused() && cfg.lightMoves !== 'off' && ['asking', 'unsure', 'twoMiss'].includes(api.engine.snapshot().phase) && lightRests();
        lightSteps = 0;
        if (rested) { api.engine.next(); armLight(lightStep()); return true; }
        if (m === 'next' || m === 'prev') armLight(lightStep());
        if (m !== 'select' || api.paused() || api.engine.snapshot().lit !== MORE) return false;
        another();
        return true;
      },
      sheetHtml() {
        if (api) followLight();      // asked for at the end of each drawing, so it hears of every change
        if (!api || api.begun()) return '';
        return `<div class="gs-start wd-start" data-wd-start><p class="gs-note">How hard?</p>${ids.map((id, i) => `<button type="button" class="gs-btn" data-start-level="${id}"${
          i === lit() ? ' data-on="1"' : ''}>${LEVELS[id].label}</button>`).join('')}</div>`;
      },
      scoreLine: (s) => (s.rightCount ? `Cases closed: ${s.rightCount}` : ''),
      pointNote: (game, it) => `whodunit: ${it.id}`,
      onConfig: (c) => { cfg = c; },
      init(a) { api = a; ensureStyle(ctx.mount?.ownerDocument || (typeof document !== 'undefined' ? document : null)); },
      onHide() { hidden = true; stopLight(); },
      onShow() { hidden = false; followLight(); },
      destroy() { stopLight(); hidden = true; theirStart.destroy(); },
    };

    return quizModule({ type: GAME, title: TITLE, scoreLabel: `${TITLE} Cases closed`, games: { [GAME]: adapter },
      defaults: DEFAULTS, gameKey: 'game', view, startGate: true, autostart: DEFAULTS.autostart })(ctx);
  },
);
