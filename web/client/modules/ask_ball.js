// modules/ask_ball.js — ASK THE BALL: ask it a question, and it answers with one kind of answer picked at random from the
// response tree (row 2.344, note HA 1; Mike, 2026-11-27: "ask it a question and it randomly picks one of the suggestions
// from the response tree for it. Like how we were going to have different options for agree/disagree, humor, sarcasm").
//
// THE NAME: Mike said "Magic 8 Ball". That is a toy maker's trademark and its answers are that maker's list, so neither is
// used on a public site. "Ask the ball" is one label to change (Code's answers of 2026-11-28, HA).
//
// WHAT IT DOES: a question box and an Ask button. A question is optional (a switch has no words to type): Ask with nothing
// typed still answers. The ball turns over for REVEAL_MS, then shows the answer and, by default, says it. The answer is a
// branch of response_tree.js picked by weight, then one of that branch's words.
// SAVED OPTIONS AT EVERY PLACE (row 2.345, note HA 2): each branch has a row for the person's own options, and one choice
// row says where the words come from ("mine first, the suggested ones when I have none", by default). Until an AI is
// connected, "suggested" means the tree's own words.
// THE VERBS: `select` asks (a switch or a voice); `ask_ball/ask` with { text } asks from anything bound to it; and
// (2026-11-28) the AAC board on the same screen can ask it, a whole line or every word ("Questions from the AAC board",
// off by default).
// MOTION: the turn is a CSS animation that the screen's reduced-motion setting and "How it shows the answer" both stop;
// it never flashes.

import { reducedMotionOf } from '../game_kit.js';
import { ensurePageMotion } from '../page_motion.js';      // modules.css fades the answer with it
import { registerModule } from '../module.js';
import { watchClass } from '../person_class.js';
import { crystalBallBack } from '../ask_ball_art.js';
import { BRANCHES, BRANCH_IDS, SOURCES, SOURCE_DEFAULT, HOW_OFTEN, WEIGHT_DEFAULT, weightOf, optionsAt, pickAnswer,
  savedFrom, SOURCE_OPTIONS } from '../response_tree.js';

export const BALL_TYPE = 'ask_ball';
// How long the ball turns before it answers. ARGUED: long enough to feel like an answer is being found (the suspense IS the
// toy), short enough that a person who asked is not left waiting; a row, because a switch user may want it at once.
export const REVEAL_CHOICES = Object.freeze([0, 600, 1200, 2000]);
export const REVEAL_DEFAULT = 1200;
export const REVEALS = Object.freeze(['turn', 'fade', 'none']);

// A BUTTON FOR A WIZARD OR A BARD (row 2.890; Mike, 2026-12-30: "some random module here or there has like, okay, well, the wizard has this button").
// The ball answers just as it would have, with some fuss before it, so nobody without a class is missing an answer. A switch reaches it with `launch`.
export const CLASS_ASKS = Object.freeze({
  wizard: { label: 'Cast a spell on it', before: ['By the power of my very tall hat', 'Abracadabra, more or less', 'The stars have been moved about, and they say'] },
  bard: { label: 'Ask it in song', before: ['The ball hums along, and sings', 'In a surprisingly deep voice', 'La, la, and also la'] },
});

const weightKey = (id) => `often_${id}`;
const savedKey = (id) => `mine_${id}`;

// (2026-11-28, Mike: "Maybe an option would be using the AAC board to communicate with it.") The board says on the bus what
// was chosen (board.js BOARD_TOPIC): a word, or a whole line from its message bar. OFF BY DEFAULT, argued: a board is for
// talking to people, and a ball that answered every word somebody said to their family would be in the way; "a line" asks
// only when a whole sentence is said, "every word" suits a board kept for playing with the ball.
export const FROM_BOARD = Object.freeze(['off', 'line', 'word']);
const BOARD_SELECTED_TOPIC = 'board/selected';   // board.js BOARD_TOPIC (not imported: the ball must not load the board)

export const BALL_DEFAULTS = Object.freeze({
  answers: 'all', source: SOURCE_DEFAULT, revealMs: REVEAL_DEFAULT, reveal: 'turn', sayIt: true, showKind: false, fromBoard: 'off',
  die: true, look: 'crystal',
  ...Object.fromEntries(BRANCH_IDS.map((id) => [weightKey(id), WEIGHT_DEFAULT])),
  ...Object.fromEntries(BRANCH_IDS.map((id) => [savedKey(id), ''])),
});

export const BALL_SETTINGS = [
  { key: 'answers', label: 'Kinds of answers', kind: 'choice', default: 'all', level: 'essential',
    options: [{ value: 'all', label: 'All of them, jokes and sarcasm too' }, { value: 'plain', label: 'Plain ones only' }] },
  // (Design note 87, on the site 2026-12-02) Design's crystal ball by default, ARGUED: an object reads as "the ball" at a
  // glance, and it is nobody's toy (no black ball, no 8, no blue window). AGAINST: a theme that wants no object at all, or
  // a dark theme where a pale glass ball is bright; the round window in the theme's own colours, the look it had before.
  { key: 'look', label: 'How the ball looks', kind: 'choice', default: 'crystal', level: 'standard',
    options: [{ value: 'crystal', label: 'A glass ball on a stand' }, { value: 'window', label: 'A round window in the theme’s colours' }] },
  // Said aloud by default, ARGUED: it answers only when somebody asks, so its voice is always wanted (unlike a panel that
  // talks on a timer). AGAINST: a room where it should be read, not heard; the row.
  { key: 'sayIt', label: 'Say the answer aloud', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No, only show it' },
  { key: 'revealMs', label: 'How long it thinks first', kind: 'choice', default: REVEAL_DEFAULT, level: 'standard',
    options: REVEAL_CHOICES.map((ms) => ({ value: ms, label: ms === 0 ? 'Answer at once' : `${ms / 1000} seconds` })) },
  { key: 'reveal', label: 'How it shows the answer', kind: 'choice', default: 'turn', level: 'standard',
    options: [{ value: 'turn', label: 'The ball turns over' }, { value: 'fade', label: 'The answer fades in' },
      { value: 'none', label: 'It just appears' }],
    note: 'With reduced motion on this screen, the ball never turns.' },
  { key: 'source', label: 'Where its words come from', kind: 'choice', default: SOURCE_DEFAULT, level: 'standard',
    options: SOURCE_OPTIONS.map((o) => ({ ...o })),
    note: 'Your own answers are set for each kind below. Until an AI is connected, the suggested ones are the ball’s own.' },
  { key: 'fromBoard', label: 'Questions from the AAC board', kind: 'choice', default: 'off', level: 'standard',
    options: [{ value: 'off', label: 'Off' }, { value: 'line', label: 'A line said from the board asks it' },
      { value: 'word', label: 'Every word chosen on the board asks it' }],
    note: 'For a board on the same screen. Off by default, so a board used for talking to people does not set the ball off.' },
  { key: 'showKind', label: 'Show what kind of answer it was', default: false, level: 'advanced', onLabel: 'Yes', offLabel: 'No' },
  // (Design 85) On by default, ARGUED: the shape tells the kind at a glance without a word to read, and it costs nothing.
  // AGAINST: a person who finds the shapes busy; the row.
  { key: 'die', label: 'The answer’s shape shows its kind', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No, just the words',
    note: 'A triangle for yes, upside down for no, a star for a joke, a diamond for sarcasm.' },
  ...BRANCHES.map((b) => ({ key: savedKey(b.id), label: `My answers: ${b.label}`, kind: 'text', default: '', level: 'standard',
    maxLength: 400, placeholder: b.options.slice(0, 2).join(' | '), note: 'Separate answers with |. Empty: the suggested ones.' })),
  ...BRANCHES.map((b) => ({ key: weightKey(b.id), label: `How often: ${b.label}`, kind: 'choice', default: WEIGHT_DEFAULT,
    level: 'advanced', options: HOW_OFTEN.map((o) => ({ value: o.value, label: o.label })) })),
];

/** The settings in force, every value checked. PURE. */
export function ballConfig(s = {}) {
  const c = { ...BALL_DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
  if (!['all', 'plain'].includes(c.answers)) c.answers = 'all';
  if (!SOURCES.includes(c.source)) c.source = SOURCE_DEFAULT;
  c.revealMs = REVEAL_CHOICES.includes(Number(c.revealMs)) ? Number(c.revealMs) : REVEAL_DEFAULT;
  if (!REVEALS.includes(c.reveal)) c.reveal = 'turn';
  c.sayIt = c.sayIt !== false; c.showKind = c.showKind === true; c.die = c.die !== false;
  if (!FROM_BOARD.includes(c.fromBoard)) c.fromBoard = 'off';
  if (c.look !== 'window') c.look = 'crystal';
  for (const id of BRANCH_IDS) { c[weightKey(id)] = weightOf(c[weightKey(id)]); c[savedKey(id)] = String(c[savedKey(id)] ?? ''); }
  return c;
}

/** One answer for a config. PURE given `rand`. */
export function answerFor(cfg, { rand = Math.random } = {}) {
  const allowed = BRANCHES.filter((b) => cfg.answers === 'all' || !b.fun).map((b) => b.id);
  const weights = Object.fromEntries(BRANCH_IDS.map((id) => [id, cfg[weightKey(id)]]));
  return pickAnswer({ weights, allowed, rand,
    optionsFor: (id) => optionsAt(id, { source: cfg.source, saved: savedFrom(cfg[savedKey(id)]) }) });
}

/** The question a board's message asks, under the "Questions from the AAC board" row, or null for none. PURE. */
export function boardQuestion(mode, p) {
  if (!p || typeof p !== 'object') return null;
  if (mode === 'line' && typeof p.message === 'string' && p.message.trim()) return p.message.trim();
  if (mode === 'word' && typeof p.word === 'string' && p.word.trim()) return p.word.trim();
  if (mode === 'word' && typeof p.message === 'string' && p.message.trim()) return p.message.trim();
  return null;
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const labelOf = (id) => BRANCHES.find((b) => b.id === id)?.label || '';

/**
 * THE DIE (Design's note 85, 2026-11-28): the answer rises on a die whose SHAPE as well as colour says what kind of answer
 * it is, so colour is never alone. Agree, disagree, joke and sarcasm are Design's shapes and colours (magic8.js); maybe,
 * later and a question back are Code's, in the same manner. The die sits above the words, not under them: words inside a
 * triangle or a star spill past its edges (measured). Every colour would still keep white words above 4.5:1, for a
 * redraw that puts them inside. Design's ball itself is not used: it is the toy's own look (Design item 87).
 */
export const BALL_DICE = Object.freeze({
  agree: { shape: 'M0 -62L58 40H-58Z', fill: '#2e7d5b' },
  disagree: { shape: 'M0 62L58 -40H-58Z', fill: '#9a3a3a' },
  joke: { shape: 'M0 -64L17 -20L62 -20L26 8L40 54L0 26L-40 54L-26 8L-62 -20L-17 -20Z', fill: '#7a5cc0' },
  sarcasm: { shape: 'M0 -62L56 0L0 62L-56 0Z', fill: '#2a5a9a' },
  maybe: { shape: 'M-30 -54H30L60 0L30 54H-30L-60 0Z', fill: '#7a5a12' },
  later: { shape: 'M0 -60A60 60 0 1 1 0 60A60 60 0 1 1 0 -60Z', fill: '#59606b' },
  question: { shape: 'M-44 -56H44Q56 -56 56 -44V44Q56 56 44 56H-44Q-56 56 -56 44V-44Q-56 -56 -44 -56Z', fill: '#2f6b70' },
});
const dieSvg = (branch) => { const d = BALL_DICE[branch]; return d ? `<svg class="ab-die-shape" viewBox="-70 -70 140 140" aria-hidden="true" focusable="false"><path d="${d.shape}" fill="${d.fill}" stroke="#0b0d12" stroke-width="3"/></svg>` : ''; };

/**
 * The panel, apart from the module runtime (the suite drives this). `state` is { get, set }; `say(text)` speaks;
 * `reduced()` is the screen's reduced-motion setting.
 */
export function mountAskBall(mount, { state, say = () => {}, rand = Math.random, classAsk = () => null, reduced = () => false,
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  let timer = null;
  let torn = false;
  let thinking = false;
  let last = null;           // { question, branch, text }
  ensurePageMotion(mount?.ownerDocument);
  const cfg = () => ballConfig(state?.get?.() || {});
  function render() {
    if (torn || !mount) return;
    const c = cfg(), mine = classAsk();
    const how = reduced() && c.reveal === 'turn' ? 'fade' : c.reveal;
    const face = thinking ? '<span class="ab-dots" aria-hidden="true">…</span>'
      : last && c.die && BALL_DICE[last.branch] ? `<span class="ab-die" data-ab-die="${last.branch}">${dieSvg(last.branch)}<span class="ab-answer" data-ab-answer>${esc(last.text)}</span></span>`
      : last ? `<span class="ab-answer" data-ab-answer>${esc(last.text)}</span>` : '<span class="ab-wait">Ask me</span>';
    // (Design 87) the crystal look: Design's glass, mist and stand behind the panel's own answer (ask_ball_art.js).
    const back = c.look === 'crystal' ? `<span class="ab-crystal" aria-hidden="true">${crystalBallBack({ thinking, still: !!reduced() })}</span>` : '';
    mount.innerHTML = `<div class="ab" data-ab data-reveal="${how}">
      <div class="ab-ball${thinking ? ' ab-thinking' : ''}" data-ab-ball data-look="${c.look}" aria-live="polite">
        ${back}<div class="ab-window">${face}</div></div>
      ${last && !thinking && c.showKind ? `<p class="ab-kind" data-ab-kind>${esc(labelOf(last.branch))}</p>` : ''}
      ${last && last.before && !thinking ? `<p class="ab-q" data-ab-before>${esc(last.before)} ${esc(last.text)}</p>` : ''}
      ${last && last.question && !thinking ? `<p class="ab-q" data-ab-q>You asked: ${esc(last.question)}</p>` : ''}
      <form class="ab-ask" data-ab-form>
        <input type="text" data-ab-input maxlength="200" placeholder="Type a question, or just press Ask" aria-label="Your question">
        <button type="submit" data-ab-go${thinking ? ' disabled' : ''}>Ask</button>
      </form>
      ${mine ? `<div class="ab-ask" style="justify-content:center"><button type="button" data-ab-class${thinking ? ' disabled' : ''}>${esc(mine.label)}</button></div>` : ''}</div>`;
  }
  function ask(question = '', before = null) {
    if (torn || thinking) return null;
    const c = cfg();
    const a = answerFor(c, { rand });
    if (!a) { last = { question: String(question || '').trim(), branch: null, text: 'I have no answers to give. Check my settings.' }; render(); return last; }
    if (before?.length) a.before = `${before[Math.floor(rand() * before.length)]}:`;      // under the ball and not in it, where there is little room for words
    const q = String(question || '').trim().slice(0, 200);
    const done = () => {
      timer = null; thinking = false; last = { question: q, ...a }; render();
      if (c.sayIt) { try { say(a.before ? `${a.before} ${a.text}` : a.text); } catch (err) { console.error('ask_ball: say', err); } }
    };
    if (c.revealMs > 0) { thinking = true; render(); timer = setTimer(done, c.revealMs); } else done();
    return a;
  }
  const onSubmit = (e) => {
    if (!e.target?.closest?.('[data-ab-form]')) return;
    e.preventDefault();
    const v = mount.querySelector('[data-ab-input]')?.value || '';
    ask(v);
  };
  /** The class's own way of asking, or a plain one for somebody with none. */
  const flourish = () => ask(mount.querySelector('[data-ab-input]')?.value || '', classAsk()?.before);
  const onClick = (e) => { if (e.target?.closest?.('[data-ab-class]')) flourish(); };
  mount?.addEventListener?.('submit', onSubmit);
  mount?.addEventListener?.('click', onClick);
  render();
  return {
    flourish, ask, refresh: render, get last() { return last ? { ...last } : null; }, get thinking() { return thinking; },
    destroy() { torn = true; if (timer != null) clearTimer(timer); timer = null; mount?.removeEventListener?.('submit', onSubmit); mount?.removeEventListener?.('click', onClick); },
  };
}

registerModule(
  { type: BALL_TYPE, title: 'Ask the ball', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'Ask it a question and it answers: yes, no, maybe, a joke or sarcasm, picked at random. Give it your own answers if you like.',
    settings: BALL_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let panel = null, mine = null;
    const reduced = reducedMotionOf(ctx);
    return {
      init() {
        mine = watchClass(ctx, () => panel?.refresh());
        panel = mountAskBall(mount, { state, reduced, classAsk: () => mine.pick(CLASS_ASKS), rand: typeof ctx.rand === 'function' ? ctx.rand : Math.random,
          say: (text) => { if (ctx.output?.say) ctx.output.say(text, { source: BALL_TYPE }); } });
        bus.subscribe(`${BALL_TYPE}/select`, () => panel?.ask(''));
        bus.subscribe(`${BALL_TYPE}/flourish`, () => panel?.flourish());
        bus.subscribe(`${BALL_TYPE}/ask`, (p) => panel?.ask(typeof p === 'string' ? p : p?.text || ''));
        // (2026-11-28) the AAC board as a way to ask (see FROM_BOARD).
        bus.subscribe(BOARD_SELECTED_TOPIC, (p) => {
          const q = boardQuestion(ballConfig(state.get?.() || {}).fromBoard, p);
          if (q !== null) panel?.ask(q);
        });
        state.subscribe?.(() => panel?.refresh());
      },
      onResize() {},
      onHide() { state.flush?.(); },
      destroy() { try { panel?.destroy(); mine?.destroy(); } catch { /* gone */ } panel = null; },
      __probe: () => ({ thinking: !!panel?.thinking, last: panel?.last?.text || null }),
    };
  },
);
