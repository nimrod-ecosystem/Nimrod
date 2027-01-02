// modules/whodunit.js — "WHO TOOK THE PIE?": a line-up, a few clues, and one press to say who did it.
//
// CHECKED FIRST: no guessing-from-clues game was here. Who's who (whoswho.js) asks who a real person in a photo is; Name that
// asks what a thing is. This is the shared answer game (../quiz_view.js, ../quiz_flow.js: Start, pause, voice, one switch,
// misses, points, demo) with the avatar's faces (../avatar.js) as the answers, and ../whodunit.js as the rules.
//
// HOW IT PLAYS. Something silly has happened, and the first clue is up. Cross out whoever it cannot be (press again to put them
// back), ask for another clue, or say who it was, any time. A wrong guess is nobody's failure: that face was somewhere else, and
// the next clue comes. There is no timer.
//
// THE PLAYER DOES THE CROSSING OUT. Mike, 2026-12-25, of a first version that did it by itself: "before I've even read the clue,
// it's already done the work for me". So each face has the two things there are to do to it: cross it out, or "That's the one".
// CROSSING OUT THE ONE WHO DID IT is let be, because saying so at once would give the answer away. It is told, without a name,
// after a wrong guess, or when everybody is crossed out.
//
// ONE BUTTON PLAYS ALL OF IT. The light moves by itself (`lightMoves`, as in Adventure) along the faces, "Another clue" and
// "I know who!". A press on a face crosses it out; "I know who!" sends the light along the faces once more, to pick one. With one
// face left it names them, and is the pick. Two stops on every face would make each lap twice as long. With nobody pressing it
// rests after LIGHT_LAPS laps; the next press only starts it again.
//
// GUESSING EARLY IS ALLOWED, ARGUED. AGAINST: a lucky guess skips the thinking. FOR, and it wins: choosing between one more
// clue and a hunch is the fun of it, and the end says how many clues it took, so there is something to do better next time.

import { registerModule } from '../module.js';
import { flowSettings, fill, esc, normalize, readingMs } from '../quiz_flow.js';
import { quizModule } from '../quiz_view.js';
import { OFFER_FIELD } from '../between_rounds.js';   // "Did you know?" and "History" after an answer
import { autostartFields, attractFields, ATTRACT_DEFAULTS, START_VOICE } from '../game_start.js';
import { ownScoreField } from '../score_source.js';
import { watchPersonStart, levelOfStart } from '../person_start.js';
import { renderAvatar } from '../avatar.js';
import { createAskedMemory } from '../asked_memory.js';
import { flashLimit, minFlashPeriodMs } from '../flash_limit.js';
import { scanField, whenScanning, SAY_CHOICE_FIELD } from '../walk_light.js';
import { LEVELS, CASES, makeCase, moreClues, ruledOut, personOf, clueWords, describeLook, pictureOf } from '../whodunit.js';

export const GAME = 'whodunit';
export const GAMES = Object.freeze([GAME]);
export const TITLE = 'Who Took the Pie?';
/** The choices that are not a face, and a face to cross out or put back. */
export const MORE = 'another clue';
export const KNOW = 'i know who';
export const NOT_YET = 'not yet';
export const crossOf = (name) => `cross:${name}`;
const crossed = (v) => (String(v).startsWith('cross:') ? String(v).slice(6) : '');

export const LINES = Object.freeze({
  askWho: 'Who did it?',
  fibRule: 'Only the one who did it is fibbing.',
  sayIt: '{name} says: it was somebody {clue}.',
  alibiLine: '{name} was {alibi}.',
  caughtLine: 'It was {name}! {name} says: {why}',
  // The shared lines, in this game's words: nobody is "incorrect", they are only not the one.
  crossLine: '{name} is crossed out.',
  putBackLine: '{name} is back in the line-up.',
  lookAgainLine: 'Somebody you crossed out still fits the clues.',
  wrongLine: 'It was not {heard}.',
  switchWrongLine: 'It was not {heard}.',
  hintLine: '{hint}',
  rightLine: 'Case closed! {explain}',
  answerLine: 'Here is who did it. {explain}',
});
const LINE_LABELS = { askWho: 'The question', fibRule: 'The rule at Expert', sayIt: 'What each one says, at Expert',
  alibiLine: 'Where somebody else was', caughtLine: 'Who it was',
  crossLine: 'Crossing somebody out', putBackLine: 'Putting somebody back', lookAgainLine: 'When the one who did it was crossed out' };

// EACH DEFAULT, ARGUED:
//   level auto            the person's own starting level (person_start.js); nobody has said: easy. All four are on the Start screen.
//   crossOut off          working out who it cannot be IS the game (Mike's note, above). On for somebody who wants that part done.
//   colorClues on         they are the easiest clues for most people. Off for somebody who does not tell colors apart.
//   sayLooks off          saying each face's hair and shirt makes a walk along six of them long. On for somebody who cannot see them.
//   missesBeforeOffer 3   the shared default is 2; here each miss brings a clue, so there is a reason for one more try.
//   lightMoves auto       so one button is enough for somebody who scans, and still for everybody else (walk_light.js argues it).
//   sayChoice auto        the same: each face said as the light reaches it, only for somebody who scans.
//   scanMs 4 s            Adventure's is 6, for a whole sentence. A name is one word, and with six faces 6 s is most of a minute a lap.
export const LIGHT_LAPS = 3;     // Adventure's number: an empty room does not watch a light go round
export const DEFAULTS = Object.freeze({
  lightMoves: 'auto', scanMs: 4000, sayChoice: 'auto',
  level: 'auto', crossOut: 'off', colorClues: true, sayLooks: false, answerBy: 'choices', missesBeforeOffer: 3,
  dyk: true, autostart: false, autostartAlone: 'same', ...ATTRACT_DEFAULTS, ...LINES,
});

// `twoSwitch` (Select is Yes, Next is No) is left out: there is no yes / no question here to answer with them.
const shared = flowSettings({ lines: LINES, labels: LINE_LABELS }).filter((f) => f.key !== 'twoSwitch')
  .map((f) => (f.key === 'sayChoice' ? SAY_CHOICE_FIELD : f.key in DEFAULTS ? { ...f, default: DEFAULTS[f.key] } : f));
const SETTINGS = [
  { key: 'level', label: 'How hard', kind: 'choice', default: 'auto', level: 'essential',
    options: [{ value: 'auto', label: 'Their starting level for games' }, { value: 'easy', label: 'Easy: 3 faces' }, { value: 'medium', label: 'Medium: 4 faces' },
      { value: 'hard', label: 'Hard: 6 faces' }, { value: 'expert', label: 'Expert: one of them is fibbing' }],
    note: 'Starts with the next case. You can also choose it when you press Start.' },
  ...autostartFields({ on: false }),
  ...attractFields({ on: true }),
  { ...OFFER_FIELD },
  ownScoreField({ level: 'essential' }),
  scanField({ key: 'lightMoves', label: 'The light on the faces moves by itself', on: 'Yes, so one button can play', off: 'No: Next moves it, Select presses',
    note: 'It rests after three times round with no press; the next press starts it again.' }),
  { key: 'scanMs', label: 'How long each face stays lit', kind: 'choice', default: 4000, level: 'standard',
    options: [2000, 3000, 4000, 6000, 8000, 10000, 15000].map((v) => ({ value: v, label: `${v / 1000} seconds` })),
    note: 'Not faster than the screen’s flashing limit.', appliesWhen: (v) => !v || v.lightMoves !== 'off' },
  { key: 'crossOut', label: 'Who crosses out the faces a clue rules out', kind: 'choice', default: 'off', level: 'standard',
    options: [{ value: 'off', label: 'The player' }, { value: 'on', label: 'The game, as each clue comes' }] },
  { key: 'colorClues', label: 'Clues about colors', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No', note: 'Starts with the next case.' },
  { key: 'sayLooks', label: 'Say what each face looks like', default: false, level: 'standard', onLabel: 'Yes, with the name', offLabel: 'Only the name',
    note: 'As a switch or the arrow keys move along them.' },
  ...shared,
];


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
.wd-faces{--wd:min(calc(90cqw / var(--wd-n) - 3cqmin),32cqh,320px);display:grid;gap:2cqmin;justify-content:center;grid-template-columns:repeat(var(--wd-n),var(--wd))}
.wd-face{display:grid;grid-template-rows:1fr auto;overflow:hidden;border:max(2px,.5cqmin) solid var(--border);
  border-radius:2.5cqmin;background:var(--surface);color:var(--text);font:800 clamp(15px,4.4cqmin,56px)/1.15 var(--font);text-align:center}
.wd-face button,.wd-as{font:inherit;color:inherit;background:none;border:0;margin:0;width:100%}
.wd-face button{cursor:pointer}
.wd-cross,.wd-as{display:grid;align-content:start;justify-items:center;gap:.4cqmin;padding:0 0 .6cqmin}
.wd-cross i{font-style:normal;font-weight:600;font-size:max(13px,.72em);color:var(--link);text-decoration:underline}
.wd-face .wd-one{min-height:48px;padding:.2em .3em;border-top:max(2px,.5cqmin) solid var(--see-line,var(--border));font-size:max(13px,.78em);background:var(--see-btn-on,var(--surface-alt,var(--surface)));text-shadow:var(--see-words,none)}
.wd-face svg{display:block;width:100%;height:auto;aspect-ratio:1}
.wd-face small{padding:0 .5em;font-weight:600;font-size:max(12px,.72em);text-wrap:balance}
/* The ring is on the button the light is on; inside, because a face clips its corners, and drawn over the picture. */
.wd-face button{position:relative}
.wd-face button[data-on="1"]::before{content:"";position:absolute;z-index:1;inset:0;border:max(4px,1.2cqmin) solid var(--scan-ring,var(--focus,var(--link)));border-radius:2cqmin}
/* Ruled out: faded, and a line across, so it reads without the fading. */
.wd-pic{position:relative;width:100%}
.wd-face[data-out]{border-style:dashed}
.wd-face[data-out] .wd-pic svg{opacity:.3}
.wd-face[data-out] .wd-pic::after{content:"";position:absolute;inset:0;background:linear-gradient(to top right,transparent calc(50% - .6cqmin),var(--text) calc(50% - .5cqmin),var(--text) calc(50% + .5cqmin),transparent calc(50% + .6cqmin))}
.wd-face[data-out] b{text-decoration:line-through}
.wd-clues li[data-look]{font-weight:800}
.wd-acts{display:flex;flex-wrap:wrap;gap:1.6cqmin;justify-content:center}
.wd-more{min-height:max(48px,9cqmin);font-size:clamp(16px,4.4cqmin,54px)}
.wd-caught{display:flex;align-items:center;justify-content:center;gap:3cqmin}
.wd-caught > svg{flex:none;width:clamp(96px,34cqmin,360px);height:auto;aspect-ratio:1;border-radius:3cqmin}
.wd-bubble{margin:0;padding:.6em .9em;max-width:16em;border:max(2px,.5cqmin) solid var(--border);border-radius:1em;background:var(--surface);
  color:var(--text);font:700 clamp(16px,5cqmin,60px)/1.25 var(--font);text-align:start}
/* A short wide panel: the words and buttons stop shrinking at a size that can be read and pressed, so the drawings and the gaps
   give way. 460 is about where the words, the buttons and a drawing at its usual share stop fitting under each other. */
@container (max-height: 460px) and (min-aspect-ratio: 1/1){
  .wd-faces{--wd:min(calc(94cqw / var(--wd-n) - 2cqmin),170px)}
  .wd-face .wd-pic{width:min(100%,max(18cqh,56px))}
  .wd-room{gap:4px}
  .wd-clues{font-size:14px;line-height:1.15}
  .wg[data-quiz="whodunit"] .wg-ask{font-size:16px}
  .wg[data-quiz="whodunit"] .qz-body{gap:4px}
  .wg[data-quiz="whodunit"] .wg-foot > span:only-child{display:none}
  .wd-crime svg{width:26px}
  .wd-face small{line-height:1.05}
  .wd-cross i{font-size:12px}
  .wd-more.qz-pick{min-height:44px;padding-block:0}
}
@container (max-aspect-ratio: 1/1){
  .wd-faces{--wd:min(calc(92cqw / var(--wd-p) - 3cqmin),17cqh);grid-template-columns:repeat(var(--wd-p),var(--wd))}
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
      + 'Cross the others out and pick who it was, by touch, by voice or with one switch. A wrong guess brings another clue.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: START_VOICE },
  (ctx) => {
    const rand = ctx.rand || Math.random;
    let cfg = { ...DEFAULTS };
    let api = null;
    // NO CASE AGAIN UNTIL THE OTHERS HAVE BEEN SEEN (Mike: "it went back to the teapot with lemonade"), kept past a reload by
    // the memory Trivia uses. Until that has been read, what is dealt is only held here, so nothing saved is written over.
    const seen = createAskedMemory(ctx, { game: GAME });
    const whose = ctx.personId ? `person:${ctx.personId}` : 'screen';
    let early = [];             // dealt before the memory was read; null once it has been
    seen.ready(whose).then(() => { const had = early || []; early = null; for (const id of had) seen.add(whose, id); });
    const wasSeen = (id) => !!early?.includes(id) || seen.has(whose, id);
    function noteSeen(id) { if (early) early.push(id); else seen.add(whose, id); }
    /** The ids not to deal. When all have been seen, the older half is forgotten and comes round again first. */
    function dealt() {
      let had = CASES.filter((c) => wasSeen(c.id)).map((c) => c.id);
      if (had.length >= CASES.length && !early) { seen.forgetOldest(whose); had = CASES.filter((c) => wasSeen(c.id)).map((c) => c.id); }
      return had;
    }
    let brief = false;           // just guessed: ask "Who did it?" without the whole story again
    let startAt = null;          // which button of the Start screen a switch is on
    const theirStart = watchPersonStart(ctx, { onChange: () => api?.render() });

    const level = () => (LEVELS[cfg.level] ? cfg.level : levelOfStart(theirStart.word()));
    const outOf = (it, c = cfg) => ruledOut(it, { cross: c.crossOut === 'on' });
    /** Not ruled out, and not crossed out by the player. */
    const openOf = (it, c = cfg) => { const out = outOf(it, c); return it.people.map((p) => p.name).filter((n) => !out.includes(n) && !it.marks.includes(n)); };
    /** Who can be picked: the ones not crossed out, or with everybody crossed out, whoever the player crossed out. */
    const suspects = (it, c = cfg) => { const o = openOf(it, c), out = outOf(it, c); return o.length ? o : it.people.map((p) => p.name).filter((n) => !out.includes(n)); };
    const knowLabel = (it, c = cfg) => { const o = openOf(it, c); return o.length === 1 ? `It was ${o[0]}!` : 'I know who!'; };
    // With one face left there is nothing more to ask.
    const canAsk = (it, c) => moreClues(it) && outOf(it, c).length < it.people.length - 1;
    const lastClue = (it) => it.clues[it.shown - 1]?.text || '';

    // ---- the light that moves by itself ---------------------------------------------------------------------------
    let lightTimer = null, lightKey = '', lightSteps = 0, hidden = false;
    const lightMoves = () => whenScanning(ctx, cfg.lightMoves);
    const lightStep = () => Math.max(Number(cfg.scanMs) || DEFAULTS.scanMs, minFlashPeriodMs(flashLimit(ctx)));
    const lightRests = () => lightSteps >= api.engine.stops().length * LIGHT_LAPS;
    function stopLight() { if (lightTimer != null) { api.clearTimer(lightTimer); lightTimer = null; } }
    function armLight(ms) {
      stopLight();
      if (!lightMoves() || hidden || !api.begun() || api.paused()) return;
      const s = api.engine.snapshot();
      if (!['asking', 'unsure', 'twoMiss'].includes(s.phase) || api.engine.stops().length < 2 || lightRests()) return;
      lightTimer = api.setTimer(() => { lightTimer = null; lightSteps += 1; api.engine.next(); armLight(lightStep()); }, ms);
    }
    /** After each drawing: something new to read starts the light over, once it has been read (or said). */
    function followLight() {
      const s = api.engine.snapshot();
      const it = s.item;
      const key = [api.begun(), api.paused(), hidden, lightMoves(), cfg.scanMs, s.serial, s.phase, it?.shown, it?.out.length, !!it?.accuse].join();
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

    /** Cross somebody out, or put them back. */
    function toggle(name) {
      const s = api.engine.snapshot(), it = s.item;
      if (s.phase !== 'asking' || !it || !personOf(it, name) || outOf(it).includes(name)) return;
      const back = it.marks.includes(name);
      it.marks = back ? it.marks.filter((n) => n !== name) : [...it.marks, name];
      if (back && name === it.who) it.look = false;
      const none = !openOf(it).length;
      if (none) it.look = true;
      if (it.accuse) { it.accuse = false; api.engine.rechoose(); } else api.render();
      api.say([fill(back ? cfg.putBackLine : cfg.crossLine, { name }), none ? cfg.lookAgainLine : ''].join(' ').trim());
    }
    /** "I know who!": with one face left that is the answer; otherwise the light goes to the faces, to pick one. */
    function know() {
      const s = api.engine.snapshot(), it = s.item;
      if (s.phase !== 'asking' || !it) return;
      const open = openOf(it);
      if (open.length === 1) { api.engine.answer(open[0], 'switch'); return; }
      it.accuse = true;
      api.engine.rechoose();
      api.say(cfg.askWho);
    }
    function notYet() { const it = api.engine.snapshot().item; if (!it?.accuse) return false; it.accuse = false; api.engine.rechoose(); return true; }
    /** What a press on `v` does, when it is not picking who did it. True = done. */
    function act(v) {
      if (v === MORE) another(); else if (v === KNOW) know(); else if (v === NOT_YET) notYet(); else if (crossed(v)) toggle(crossed(v)); else return false;
      return true;
    }

    const adapter = {
      items() {
        const c = makeCase({ level: level(), rand, avoid: dealt(), colors: cfg.colorClues !== false });
        if (!c) return [];
        noteSeen(c.id);
        return [c];
      },
      empty: () => 'No case today. Try another choice in the settings.',
      // The computer's own case has all its clues up, so the face it picks is one a person watching can work out too.
      demo(r = rand) { const c = makeCase({ level: 'easy', rand: r }); if (c) { c.shown = c.clues.length; c.marks = ruledOut(c); c.accuse = true; } return c; },
      ask(it, c) {
        if (brief) return c.askWho;
        const story = it.fib ? [...it.people.map((p) => fill(c.sayIt, { name: p.name, clue: clueWords(p.says) })), c.fibRule]
          : it.clues.slice(0, it.shown).map((k) => k.text);
        return [it.crime, ...story, c.askWho].join(' ');
      },
      candidates(it, c) {
        if (it.accuse) return [...suspects(it, c), NOT_YET];
        const out = outOf(it, c);
        return [...it.people.map((p) => p.name).filter((n) => !out.includes(n)).map(crossOf), ...(canAsk(it, c) ? [MORE] : []), KNOW];
      },
      choiceLabel(it, v, c) {
        const p = personOf(it, crossed(v) || v);
        if (!p) return v === MORE ? 'Another clue' : v === KNOW ? knowLabel(it, c) : 'Not yet';
        return (c.sayLooks ? `${p.name}: ${describeLook(p.look)}` : p.name) + (it.marks.includes(p.name) ? ', crossed out' : '');
      },
      // A wrong guess rules that face out and puts the next clue up. (Only a real guess comes here: this game has no
      // yes / no shape, where the engine also judges an answer nobody has given.)
      judge(it, v) {
        if (v === it.who) return true;
        if (!personOf(it, v)) return null;
        if (!it.out.includes(v)) {
          it.out.push(v);
          it.marks = it.marks.filter((n) => n !== v);
          it.accuse = false;
          it.look = it.marks.includes(it.who);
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
        return p ? [fill(c.alibiLine, { name: p.name, alibi: p.alibi }), it.fresh ? lastClue(it) : '', it.look ? c.lookAgainLine : ''].filter(Boolean).join(' ') : '';
      },
      answer: (it) => it.who,
      explain: (it, answer, c) => fill(c.caughtLine, { name: it.who, why: it.why }),
      vocab: (it) => [...it.people.map((p) => p.name.toLowerCase()).flatMap((n) => [n, `cross out ${n}`, `put back ${n}`]), MORE, 'next clue', 'a clue', KNOW, NOT_YET],
      fromVoice(it, { text }) {
        const t = normalize(text);
        if (/\bclue\b/.test(t)) return { command: MORE };
        if (/\bi know\b/.test(t)) return { command: KNOW };
        if (t === NOT_YET) return { command: NOT_YET };
        const named = it.people.filter((p) => t.split(' ').includes(p.name.toLowerCase()));
        if (named.length !== 1) return null;
        const { name } = named[0];
        // "Cross out Gus", "not Gus"; "put Gus back". Said again it is not undone: that takes the other words.
        if (/\bback\b/.test(t)) return { command: it.marks.includes(name) ? crossOf(name) : 'same' };
        if (/\b(cross|not|isn t|wasn t|isnt|wasnt|eliminate)\b/.test(t)) return { command: it.marks.includes(name) ? 'same' : crossOf(name) };
        return { value: name };
      },
      command(cmd, it) {
        if (cmd === 'same' || (cmd === MORE && !canAsk(it))) return 'ask';
        return act(cmd) ? true : null;
      },
      nextLabel: () => 'Next case',
    };

    function faceHtml(it, p, out, can) {
      const gone = out.includes(p.name), marked = !gone && it.marks.includes(p.name);
      const words = it.out.includes(p.name) ? `<small>was ${esc(p.alibi)}</small>`
        : it.fib ? `<small>“It was somebody ${esc(clueWords(p.says))}.”</small>` : '';
      const looks = `${p.name}: ${describeLook(p.look)}`;
      const inside = (tip) => `<span class="wd-pic">${renderAvatar(p.look, { title: `${looks}${gone ? '. Ruled out' : marked ? '. Crossed out' : ''}`, animate: !gone && !marked })}</span><b>${esc(p.name)}</b>${words}${tip}`;
      // While somebody is being picked, crossing out is out of the way.
      const top = gone || it.accuse ? `<div class="wd-as">${inside('')}</div>`
        : `<button type="button" class="wd-cross" data-pick="${esc(crossOf(p.name))}">${inside(`<i>${marked ? 'Put back' : 'Cross out'}</i>`)}</button>`;
      const one = can.includes(p.name) ? `<button type="button" class="wd-one" data-pick="${esc(p.name)}" aria-label="${esc(p.name)}: that’s the one">That’s the one</button>` : '';
      return `<div class="wd-face" data-face="${esc(p.name)}"${gone ? ' data-out="out"' : marked ? ' data-out="mine"' : ''}>${top}${one}</div>`;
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
      cfgNow: (c) => ({ ...c, sayChoice: whenScanning(ctx, c.sayChoice) }),
      askHtml: (s) => `<span class="wd-crime">${pictureOf(s.item.pic || s.item.id)}<span>${esc(s.item.crime)}</span></span>`,
      left(s, c) {
        const it = s.item;
        const n = it.people.length;
        const out = outOf(it, c);
        const clues = it.fib ? [`<li data-new>${esc(c.fibRule)}</li>`]
          : it.clues.slice(0, it.shown).map((k, i) => `<li${i === it.shown - 1 ? ' data-new' : ''}>${esc(k.text)}</li>`);
        if (it.look) clues.push(`<li data-look>${esc(c.lookAgainLine)}</li>`);
        const can = suspects(it, c);
        const act = (v, label) => `<button type="button" class="qz-pick wd-more" data-pick="${v}" data-small>${esc(label)}</button>`;
        // Held upright, four faces are two rows of two; a row of four would be the size of stamps on a phone.
        return `<div class="wd-room"><ul class="wd-clues" data-clues>${clues.join('')}</ul>
          <div class="wd-faces" style="--wd-n:${n};--wd-p:${n === 4 ? 2 : 3}">${it.people.map((p) => faceHtml(it, p, out, can)).join('')}</div>
          <div class="wd-acts">${it.accuse ? act(NOT_YET, 'Not yet') : `${canAsk(it, c) ? act(MORE, 'Another clue') : ''}${act(KNOW, knowLabel(it, c))}`}</div></div>`;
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
        return !api.paused() && act(e.target.closest?.('button[data-pick]')?.dataset.pick);
      },
      onMove(m) {
        if (!api.begun()) {
          if (m === 'select') startWith(ids[lit()]);
          else if (m === 'next' || m === 'prev') { startAt = (lit() + (m === 'next' ? 1 : ids.length - 1)) % ids.length; api.render(); } else return false;
          return true;
        }
        // Somebody is there: the laps start again. A press on a light that had come to rest does only that.
        const rested = m === 'select' && !api.paused() && lightMoves() && ['asking', 'unsure', 'twoMiss'].includes(api.engine.snapshot().phase) && lightRests();
        lightSteps = 0;
        if (rested) { api.engine.next(); armLight(lightStep()); return true; }
        if (m === 'next' || m === 'prev') armLight(lightStep());
        // Back, while picking, is back to the crossing out; otherwise it is the next case, as in every answer game.
        if (m === 'skip' && !api.paused()) return notYet();
        if (m !== 'select' || api.paused()) return false;
        const v = api.engine.snapshot().lit;
        if (!act(v)) return false;
        if (crossed(v)) armLight(lightStep());      // the light goes on from that face; the others have something new to read first
        return true;
      },
      sheetHtml() {
        if (api) followLight();      // asked for at the end of each drawing, so it hears of every change
        if (!api || api.begun()) return '';
        return `<div class="gs-start is-row wd-start" data-wd-start><p class="gs-note">How hard?</p>${ids.map((id, i) => `<button type="button" class="gs-btn" data-start-level="${id}"${
          i === lit() ? ' data-on="1"' : ''}>${LEVELS[id].label}</button>`).join('')}</div>`;
      },
      scoreLine: (s) => (s.rightCount ? `Cases closed: ${s.rightCount}` : ''),
      pointNote: (game, it) => `whodunit: ${it.id}`,
      onConfig: (c) => { cfg = c; },
      init(a) { api = a; ensureStyle(ctx.mount?.ownerDocument || (typeof document !== 'undefined' ? document : null)); },
      onHide() { hidden = true; stopLight(); },
      onShow() { hidden = false; followLight(); },
      destroy() { seen.destroy(); stopLight(); hidden = true; theirStart.destroy(); },
    };

    return quizModule({ type: GAME, title: TITLE, scoreLabel: `${TITLE} Cases closed`, games: { [GAME]: adapter },
      defaults: DEFAULTS, gameKey: 'game', view, facts: true, startGate: true, autostart: DEFAULTS.autostart })(ctx);
  },
);
