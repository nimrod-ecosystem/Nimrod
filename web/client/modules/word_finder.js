// modules/word_finder.js — "WHAT'S THAT WORD?": for the word on the tip of the tongue. Say or type what is remembered about it, and
// it offers the words it may be, each with its meaning. Press the right one and it is said out loud.
//
// CHECKED FIRST: Word Hands and Data info go from a word to its meaning (word_meaning.js), and the word games ask for words they
// already know. Nothing went the other way, from a meaning to the word. The searching is ../word_finder.js; no AI.
//
// THREE WAYS IN, because a word can be lost by somebody who cannot type:
//   type it, or "Say it" (the screen's own microphone, as in Ask for more);
//   a first letter and a number of letters, by themselves or with a description;
//   "Or look around": the everyday words in groups, which needs no words at all. Seeing a word is often enough to know it.
//
// ONE BUTTON DOES ALL BUT THE TYPING (../walk_light.js): the first press lights the first button, the light goes round by itself,
// and a press takes the lit one. BY VOICE, after an answer to something said, the word itself can be said, or another description.
//
// WHERE THE FOUND WORDS ARE KEPT: the person's own row, so they are on every screen of theirs; with no person known, the panel's.
// Nothing is written before the saved list has been read.

import { registerModule } from '../module.js';
import { SPEECH_TOPICS } from '../nimrod_ai.js';
import { followPerson } from '../person_known.js';
import { createWordLevel, heldBack } from '../word_filter.js';
import { bindWalk } from '../control_walk.js';
import { createWalkLight, walkLightFields, WALK_LIGHT_DEFAULTS } from '../walk_light.js';
import { readingMs } from '../advance.js';
import { flashLimit } from '../flash_limit.js';
import { GROUPS, LETTERS, LENGTH_MAX, OEWN_CREDIT, readHint, search, everydayIndex, dictionaryIndex, wordsOf, lettersIn,
  FOUND_KEY, cleanFound, addFound } from '../word_finder.js';
import { esc } from '../quiz_flow.js';

export const TYPE = 'word_finder';
export const TITLE = 'What’s That Word?';
export const LISTEN_MS = 15000;    // ask_more.js SAY_MS: time to think of how to put it, and the microphone is not left open
const LENGTHS = Object.freeze([3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((n) => n <= LENGTH_MAX));

/**
 * The settings, and why each starts where it does.
 *   sayWord on        a word somebody could not find is wanted out loud. AGAINST: a quiet room; the row.
 *   sayList 'spoken'  asked by voice, the answer comes by voice. Somebody typing is already looking at the screen.
 *   howMany 6         the right word was among the first six for 30 of 31 plain descriptions tried; more is more to walk for a switch.
 *   keepFound on      a word lost once gets lost again. AGAINST: others see this screen; the row, and "Forget these".
 */
export const DEFAULTS = Object.freeze({ sayWord: true, sayList: 'spoken', howMany: 6, browse: true, keepFound: true, ...WALK_LIGHT_DEFAULTS });
export const WORD_FINDER_SETTINGS = [
  { key: 'sayWord', label: 'Say the word out loud when it is picked', default: DEFAULTS.sayWord, level: 'essential', onLabel: 'Yes', offLabel: 'No' },
  { key: 'sayList', label: 'Read out the words it finds', kind: 'choice', default: DEFAULTS.sayList, level: 'standard',
    options: [{ value: 'spoken', label: 'When it was asked out loud' }, { value: 'always', label: 'Every time' }, { value: 'off', label: 'No, only show them' }] },
  { key: 'howMany', label: 'How many words to offer at a time', kind: 'choice', default: DEFAULTS.howMany, level: 'standard',
    options: [3, 4, 6, 8, 10].map((n) => ({ value: n, label: String(n) })) },
  { key: 'browse', label: 'Show the groups of words to look around in', default: DEFAULTS.browse, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  { key: 'keepFound', label: 'Keep the last words found', default: DEFAULTS.keepFound, level: 'standard', onLabel: 'Yes', offLabel: 'No',
    note: 'The last twelve, on every screen of this person’s.' },
  ...walkLightFields(),
];

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const sentence = (s) => { const t = cap(String(s).trim()); return /[.!?]$/.test(t) ? t : `${t}.`; };
/** "umbrella, hat, or raincoat". PURE. */
export const orList = (words) => (words.length < 2 ? words.join('') : words.length === 2 ? words.join(' or ') : `${words.slice(0, -1).join(', ')}, or ${words.at(-1)}`);

const STYLE = `
.wf{box-sizing:border-box;height:100%;overflow:auto;padding:12px 14px;color:var(--text);background:var(--see-box,var(--surface));font:inherit;font-family:var(--font);line-height:1.4;container-type:inline-size}
.wf h2{margin:0 0 8px;font-size:1.3em}.wf h3{margin:18px 0 8px;font-size:1em}.wf p{margin:6px 0}
.wf button{min-height:48px;padding:8px 14px;border-radius:12px;border:2px solid var(--see-line,var(--border));background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:var(--text);font:inherit;cursor:pointer}
.wf button[aria-pressed="true"]{border-color:var(--accent);border-width:3px;font-weight:700}
.wf input{box-sizing:border-box;width:100%;min-height:52px;padding:8px 12px;border-radius:12px;border:2px solid var(--border);background:var(--bg,var(--surface));color:var(--text);font:inherit;font-size:max(16px,1.05em)}
.wf .wf-go{border-color:var(--accent);font-weight:700}
.wf-row{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.wf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(9.5em,1fr));gap:8px}
.wf-letters{display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:8px}
.wf-letters button{padding:4px;font-size:1.15em;font-weight:700}
.wf-list{list-style:none;margin:0;padding:0;display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(min(100%,19em),1fr))}
.wf-list button{width:100%;height:100%;text-align:left;padding:10px 14px}
.wf-list b{display:block;font-size:1.3em;line-height:1.2}.wf-list span{display:block;overflow-wrap:anywhere}
.wf-muted{color:var(--text-soft,var(--text));font-size:.95em}
.wf-word{margin:8px 0;font-size:clamp(2em,13cqi,4.5em);font-weight:800;line-height:1.1;overflow-wrap:anywhere;color:var(--text-strong,var(--text))}
.wf-means{font-size:1.2em;max-width:34em}
.wf .is-scan{outline:4px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:2px}
.wf :focus-visible{outline:3px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:2px}
`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional',
    description: 'For the word on the tip of your tongue: say what you remember about it, and it offers the words it may be.',
    settings: WORD_FINDER_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const setT = ctx.setTimer || ((f, ms) => setTimeout(f, ms)), clearT = ctx.clearTimer || ((h) => clearTimeout(h));
    let cfg = { ...DEFAULTS };
    let light = null;             // the switch's light
    let el = null, dead = false, hidden = false;
    let view = 'home';            // home | letter | length | group | results | word
    let text = '', first = '', length = 0;
    let group = '';
    let results = [], deep = false, spoken = false, busy = false, note = '';
    let seen = [];                // the words already offered for this description ("Show me others")
    let shown = null, from = 'home';
    let found = [], sureForget = false;
    let row = null, ready = false, offRow = () => {}, offWho = () => {}, offState = () => {};
    let level = null, ask = 0;
    const lv = () => { try { return level?.get?.(); } catch { return undefined; } };
    const store = () => row || state;

    // ---- the words found before -----------------------------------------------------------------------------------
    function follow(h) {
      offRow(); offRow = () => {};
      ready = false; found = [];
      if (!h) return;
      // A read that failed is a list nobody has seen: nothing is written over it.
      Promise.resolve().then(() => h.load?.()).then(() => {
        if (dead || store() !== h) return;
        ready = true; found = cleanFound(h.get?.());
        if (view === 'home') draw();
      }, () => {});
      const off = h.subscribe?.(() => {
        if (dead || !ready || store() !== h) return;
        const next = cleanFound(h.get?.());
        if (JSON.stringify(next) === JSON.stringify(found)) return;
        found = next;
        if (view === 'home') draw();
      });
      if (typeof off === 'function') offRow = off;
    }
    function keep(list) {
      if (!ready) return;
      found = list;
      try { store()?.set?.({ found }); } catch (err) { console.error('word_finder: save', err); }
    }

    // ---- saying and hearing ----------------------------------------------------------------------------------------
    const say = (words) => { try { ctx.output?.say?.(words, { source: TYPE }); } catch (err) { console.error('word_finder: say', err); } };
    let listening = false, heardUs = false, listenT = null, turnT = null;
    const stopTurn = () => { if (turnT != null) { clearT(turnT); turnT = null; } };
    const ID = () => ctx.instanceId || TYPE;
    function grammar(open) { try { bus.publish(SPEECH_TOPICS.grammar, { source: TYPE, instanceId: ID(), open, words: [], dictation: true, phase: 'word' }); } catch { /* no speech here */ } }
    function listen(on, words = '') {
      if (listenT != null) { clearT(listenT); listenT = null; }
      if (on || listening) grammar(on && !hidden);
      listening = on;
      note = words;
      if (on) {
        heardUs = false;
        note = words || 'Say what you remember about it.';
        listenT = setT(() => { listenT = null; listen(false, words ? '' : heardUs ? 'Nothing was heard. Try again, or type it.' : 'This screen is not listening. Type it, or look around below.'); draw(); }, LISTEN_MS);
      }
    }
    function onAnswer(p) {
      const t = String(p?.text || '').trim();
      if (!listening || !t || t === '[unk]') return;
      listen(false);
      const low = t.toLowerCase();
      if (view === 'results') {
        const it = results.find((r) => low === r.word || low.endsWith(` ${r.word}`));   // "umbrella", "it's an umbrella"
        if (it) { pick(it.word); return; }
        if (/^(no|nope|none( of (these|those|them))?|show me others)$/.test(low)) { others(); return; }
      }
      find(t, { aloud: true });
    }

    // ---- finding ---------------------------------------------------------------------------------------------------
    const hintNow = () => ({ text, first, length });
    /** What was typed or said: a letter or a length in it ("starts with b") sets the button too. */
    function take(said) {
      const h = readHint(said);
      text = h.text.slice(0, 200);
      if (h.first) first = h.first;
      if (h.length) length = h.length;
    }
    function find(said, { aloud = false } = {}) {
      take(said);
      seen = []; deep = false; spoken = aloud;
      if (!text && !first && !length) { note = 'Say or type something about it first. What is it for? What does it look like?'; go('home'); return; }
      const hits = search(everydayIndex(), hintNow(), { limit: cfg.howMany, level: lv() });
      if (hits.length) offer(hits); else lookDeeper();
    }
    function offer(hits) {
      results = hits; seen.push(...hits.map((h) => h.word));
      note = '';
      go('results');
      const line = hits.length ? `It may be ${orList(hits.map((h) => h.word))}.` : 'I did not find it. Try saying it another way.';
      const aloud = cfg.sayList === 'always' || (cfg.sayList === 'spoken' && spoken);
      if (aloud) say(line);
      // Asked by voice, it listens once more, when it has finished talking (or it would hear itself).
      if (spoken) turnT = setT(() => { turnT = null; listen(true, 'Say the word, or say it another way.'); draw(); }, aloud ? readingMs(line) : 0);
    }
    async function lookDeeper() {
      const mine = ++ask;
      deep = true; busy = true; results = []; note = '';
      go('results');
      let hits = [];
      try { hits = search(await dictionaryIndex(first), hintNow(), { limit: cfg.howMany, level: lv(), skip: seen }); }
      catch (err) { console.error('word_finder: dictionary', err); if (dead || mine !== ask) return; busy = false; note = 'The dictionary could not be read just now. Try again in a moment.'; draw(); return; }
      if (dead || mine !== ask) return;          // they went somewhere else meanwhile
      busy = false;
      offer(hits);
    }
    function others() {
      const hits = deep ? null : search(everydayIndex(), hintNow(), { limit: cfg.howMany, level: lv(), skip: seen });
      if (hits?.length) offer(hits); else lookDeeper();
    }
    function pick(word) {
      const all = view === 'group' ? wordsOf(group, { level: lv() }) : view === 'home' ? found : results;
      const it = all.find((x) => x.word === word);
      if (!it) return;
      from = view; shown = { word: it.word, meaning: it.meaning };
      if (cfg.keepFound) keep(addFound(found, shown));
      go('word');
      if (cfg.sayWord) say(sentence(it.word));
    }

    // ---- drawing ---------------------------------------------------------------------------------------------------
    const btn = (act, label, { cls = '', on = null, value = '' } = {}) => `<button type="button" data-wf="${act}"${value !== '' ? ` data-v="${esc(value)}"` : ''}${cls ? ` class="${cls}"` : ''}${on === null ? '' : ` aria-pressed="${on}"`}>${label}</button>`;
    const wordItem = (r) => `<li>${btn('pick', `<b>${esc(r.word)}</b><span>${esc(sentence(r.meaning))}</span>`, { value: r.word })}</li>`;
    const status = () => `<p role="status" data-wf-note>${esc(note)}</p>`;
    const hintRow = () => `<div class="wf-row">${btn('letter', first ? `Starts with ${first.toUpperCase()}` : 'First letter', { on: !!first })}${btn('length', length ? `${length} letters` : 'How many letters', { on: !!length })}</div>`;
    const back = (label = 'Back') => btn('back', label);
    const views = {
      home: () => `<h2>${TITLE}</h2>
        <form data-wf-form><label>What do you remember about it?<input type="text" data-wf-in maxlength="200" autocomplete="off" enterkeyhint="search" data-walk-skip placeholder="It keeps the rain off you" value="${esc(text)}"></label></form>
        <div class="wf-row">${btn('find', 'Find it', { cls: 'wf-go' })}${btn('say', listening ? 'Listening…' : 'Say it', { on: listening })}</div>
        ${hintRow()}${status()}
        ${cfg.keepFound && found.filter((f) => !heldBack(f.word, lv())).length ? `<h3>Found before</h3><div class="wf-row" data-wf-found>${found.filter((f) => !heldBack(f.word, lv())).map((f) => btn('pick', esc(f.word), { value: f.word })).join('')}</div>
          <div class="wf-row">${sureForget ? btn('forget', 'Yes, forget them') + btn('keep', 'Keep them') : btn('forget', 'Forget these')}</div>` : ''}
        ${cfg.browse ? `<h3>Or look around</h3><div class="wf-grid">${GROUPS.map((g) => btn('group', esc(g.label), { value: g.id })).join('')}</div>` : ''}`,
      letter: () => `<h2>What letter does it start with?</h2><div class="wf-letters">${LETTERS.map((l) => btn('setletter', l.toUpperCase(), { value: l, on: l === first })).join('')}</div>
        <div class="wf-row">${btn('setletter', 'I don’t know')}</div>`,
      length: () => `<h2>How many letters?</h2><div class="wf-letters">${LENGTHS.map((n) => btn('setlength', n, { value: n, on: n === length })).join('')}</div>
        <div class="wf-row">${btn('setlength', 'I don’t know')}</div>`,
      group: () => {
        const list = wordsOf(group, { level: lv(), first, length });
        return `<h2>${esc(GROUPS.find((g) => g.id === group)?.label)}</h2><div class="wf-row">${back()}</div>${hintRow()}
          ${list.length ? `<div class="wf-grid">${list.map((w) => btn('pick', esc(w.word), { value: w.word })).join('')}</div>` : '<p>None here fit that.</p>'}`;
      },
      results: () => {
        const asked = [text && `“${text}”`, first && `starts with ${first.toUpperCase()}`, length && `${length} letters`].filter(Boolean).join(', ');
        return `<h2>${busy ? 'Looking in the dictionary…' : results.length ? 'Is it one of these?' : note ? 'Not just now' : 'I did not find it'}</h2><p class="wf-muted" data-wf-asked>${esc(asked)}</p>
          ${results.length ? `<ul class="wf-list">${results.map(wordItem).join('')}</ul>` : ''}
          ${!busy && !results.length && !note ? '<p>Try saying it another way: what is it for, what does it look like, where would you see it?</p>' : ''}
          ${status()}
          ${busy ? '' : `<div class="wf-row">${results.length || note ? btn('others', results.length && !deep ? 'None of these' : results.length ? 'Show me others' : 'Try again') : ''}${back('Say it another way')}</div>${hintRow()}`}
          ${deep && !busy && results.length ? `<p class="wf-muted">These are from the whole dictionary, so some are a long shot. The first letter helps a lot. ${esc(OEWN_CREDIT)}.</p>` : ''}`;
      },
      word: () => `<p class="wf-word" data-wf-word>${esc(shown.word)}</p><p class="wf-means">${esc(sentence(shown.meaning))}</p>
        <div class="wf-row">${btn('again', 'Say it')}${btn('spell', 'Spell it out')}${btn('means', 'Say what it means')}</div>
        <div class="wf-row">${btn('back', from === 'home' ? 'Back' : 'That’s not it')}${btn('new', 'Look for another word')}</div>`,
    };
    const typing = () => { const a = mount.ownerDocument.activeElement; return !!a && mount.contains(a) && a.tagName === 'INPUT'; };
    function draw() {
      if (dead || !el) return;
      const box = el.querySelector('[data-wf-in]');
      const was = box && typing() ? [box.value, box.selectionStart] : null;
      if (box) text = box.value;                  // what is typed is kept through a redraw
      el.innerHTML = views[view]();
      if (was && view === 'home') { const b = el.querySelector('[data-wf-in]'); b.value = was[0]; b.focus({ preventScroll: true }); try { b.setSelectionRange(was[1], was[1]); } catch { /* fine */ } }
      light?.restart();
    }
    function go(next) {
      stopTurn();
      if (next !== 'home' && listening) listen(false);
      const box = el.querySelector('[data-wf-in]');
      if (box && next !== 'home') box.remove();   // its words were taken already (`take`, or `act`)
      if (next !== 'home') sureForget = false;
      view = next;
      draw();
      el.scrollTop = 0;
    }

    function act(what, v) {
      const box = el.querySelector('[data-wf-in]');
      if (box) text = box.value.trim().slice(0, 200);
      stopTurn();
      if (what !== 'say' && listening) listen(false);
      if (what !== 'forget' && what !== 'keep') sureForget = false;
      if (what === 'find') find(text);
      else if (what === 'say') { listen(!listening); draw(); }
      else if (what === 'letter' || what === 'length') { if (view !== what) from = view; go(what); }
      else if (what === 'setletter' || what === 'setlength') {
        if (what === 'setletter') first = v || ''; else length = Number(v) || 0;
        if (from === 'results') find(text, { aloud: spoken }); else go(from === 'group' ? 'group' : 'home');
      } else if (what === 'group') { group = v; go('group'); }
      else if (what === 'pick') pick(v);
      else if (what === 'others') others();
      else if (what === 'forget') { if (sureForget) { sureForget = false; keep([]); } else sureForget = true; draw(); }
      else if (what === 'keep') { sureForget = false; draw(); }
      else if (what === 'again') say(sentence(shown.word));
      else if (what === 'spell') say(`${shown.word.split(' ').map((w) => [...w.toUpperCase()].join(', ')).join('. ')}.`);
      else if (what === 'means') say(sentence(shown.meaning));
      else if (what === 'new') { text = ''; first = ''; length = 0; note = ''; go('home'); }
      else if (what === 'back') goBack();
    }
    function goBack() {
      ask++; busy = false; note = '';
      if (view === 'word') go(from === 'results' || from === 'group' ? from : 'home');
      else if (view === 'letter' || view === 'length') go(['results', 'group'].includes(from) ? from : 'home');
      else go('home');
    }

    const offs = [];
    const on = (topic, fn) => { const off = bus.subscribe(topic, fn); if (typeof off === 'function') offs.push(off); };
    const onClick = (e) => {
      const b = e.target?.closest?.('button[data-wf]');
      if (!b || !el.contains(b)) return;
      act(b.dataset.wf, b.dataset.v);
    };
    const onSubmit = (e) => { e.preventDefault(); act('find'); };

    return {
      init() {
        const doc = mount.ownerDocument;
        if (!doc.getElementById('word-finder-style')) { const s = doc.createElement('style'); s.id = 'word-finder-style'; s.textContent = STYLE; doc.head.append(s); }
        mount.innerHTML = '<div class="wf" data-word-finder></div>';
        el = mount.firstElementChild;
        el.addEventListener('click', onClick);
        el.addEventListener('submit', onSubmit);
        const apply = (s = {}) => {
          const next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          next.howMany = Number(next.howMany) || DEFAULTS.howMany; next.scanMs = Number(next.scanMs) || DEFAULTS.scanMs;
          const changed = JSON.stringify(next) !== JSON.stringify(cfg);
          cfg = next;
          return changed;
        };
        apply(state?.get?.() || {});
        level = createWordLevel({ makeState: ctx.makeState, who: ctx });
        Promise.resolve(level.load()).then(() => { if (!dead && view === 'home') draw(); }, () => {});
        draw();
        offState = state?.subscribe?.((s) => { if (apply(s || {})) { draw(); } }) || offState;
        offWho = followPerson(ctx, (pid) => {
          const old = row;
          row = null;
          try { row = pid && typeof ctx.makePersonState === 'function' ? ctx.makePersonState(pid, FOUND_KEY) || null : null; } catch (err) { console.error('word_finder: row', err); }
          try { old?.flush?.(); old?.destroy?.(); } catch { /* gone */ }
          follow(store());
        }) || offWho;
        light = createWalkLight(el, { settings: () => cfg, ctx, flash: () => flashLimit(ctx), setTimer: setT, clearTimer: clearT });
        offs.push(bindWalk(bus, TYPE, light));
        on(`${TYPE}/back`, goBack);
        on(`${TYPE}/listen`, () => { if (view !== 'home') go('home'); stopTurn(); listen(true); draw(); });
        on(`${TYPE}/ask`, (p) => find(typeof p === 'string' ? p : p?.text || '', { aloud: true }));   // words from anything bound to it
        on(SPEECH_TOPICS.answering, (p) => { if (p?.on && p.instanceId === ID()) heardUs = true; });
        on(typeof bus.instanceTopic === 'function' ? bus.instanceTopic(ID(), SPEECH_TOPICS.answer) : `${SPEECH_TOPICS.answer}#${ID()}`, onAnswer);
      },
      onResize() {},
      onHide() { hidden = true; if (listening) { listen(false); draw(); } stopTurn(); light?.sleep(); try { store()?.flush?.(); } catch { /* gone */ } },
      onShow() { hidden = false; },
      destroy() {
        if (listening) listen(false);
        dead = true;
        stopTurn(); light?.destroy(); light = null;
        el?.removeEventListener('click', onClick); el?.removeEventListener('submit', onSubmit);
        for (const off of offs) { try { off(); } catch { /* gone */ } }
        offRow(); try { offState(); } catch { /* gone */ } try { offWho(); } catch { /* gone */ }
        try { level?.destroy?.(); } catch { /* gone */ }
        try { row?.flush?.(); row?.destroy?.(); } catch { /* gone */ }
        row = null;
      },
      __probe: () => ({ view, text, first, length, deep, busy, listening, note, results: results.map((r) => r.word), shown: shown?.word || null,
        found: found.map((f) => f.word), kept: row ? 'person' : 'panel', ready, lit: ((b) => (b ? [b.dataset.wf, b.dataset.v].filter(Boolean).join(':') : null))(light?.current()), moving: !!light?.moving() }),
    };
  },
);
