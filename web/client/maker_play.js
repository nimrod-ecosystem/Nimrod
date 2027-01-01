// maker_play.js — PLAYING WHAT WAS BUILT: the ways to walk, a lock's wheels, the keys, and the note before something that can flash (row 2.878).
//
// Moved out of modules/module_maker.js, word for word, when what somebody built became a module of its own (modules/made.js): it is played the same in both.
// The picture itself is maker_view.js, and what is so while it plays is maker_project.js.
import { NAMES, reaches, answers, callName } from './maker_names.js';
import { BAR, mountBar, nearButtons } from './maker_bar.js';
import { FLASH_ROW, shouldWarn, showFlashWarning, flashAgreed, agreeFlash } from './flash_warning.js';
import { flashLimit } from './flash_limit.js';
import { flashesFast, flashRate } from './maker_timeline.js';
import { waitCss } from './scene_wait.js';
import { createBarRoom } from './bar_room.js';
import { SYSTEM_TOPICS } from './actions.js';
import { SHELL_GAME_BAR_CHANGED } from './shell_verbs.js';
import { remotePressNow } from './sender.js';
import { scanningOn } from './walk_light.js';
import { escapeHtml as esc } from './card_face.js';
import { FACES, wheelOf, faceOf, wants } from './maker_puzzles.js';
import { startDial, dialButtons, pressDial, dialPicture } from './safe_dial.js';
import { borrowKnob } from './knob_lend.js';
import { newWords } from './browser_translate.js';

const STYLE_ID = 'module-maker-style';
const CSS = `
.mk{box-sizing:border-box;width:100%;height:100%;overflow:hidden;color:var(--text);background:var(--see-box,var(--surface));font-family:var(--font);line-height:1.4;container-type:size}
.mk *{box-sizing:border-box}.mk h2{margin:0 0 .4em;font-size:1.1em}.mk h3{margin:.8em 0 .3em;font-size:1em}.mk p{margin:.3em 0}
.mk .n-btn{touch-action:manipulation}.mk-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.mk-pane{height:100%;overflow:auto;padding:10px 12px}
/* safe, for the guide's line: plain center puts the top of a tall one above the top of its box, where nothing scrolls to it. */
/* The picture keeps at least 40% of the panel, as the World Builder's house does, and what is around it scrolls in the rest: together they took nearly all of it
   on the Modules page. A row that needs less than its share leaves it to the others. With no picture up (data-list) there is nothing to keep room for. */
.mk-main{display:grid;grid-template-rows:minmax(0,auto) minmax(0,auto) minmax(40cqh,1fr) minmax(0,auto) minmax(0,auto);height:100%}.mk-main[data-list="1"]{grid-template-rows:auto auto minmax(0,1fr) auto auto}
.mk-main>*{min-height:0;box-sizing:border-box}.mk-top{grid-row:1}.mk-guide{grid-row:2}.mk-mid{grid-row:3}.mk-own{grid-row:4}.mk-bottom{grid-row:5}
.mk-guide{display:flex;gap:10px;align-items:safe center;justify-content:space-between;padding:6px 10px;max-height:34cqh;overflow:auto;border-bottom:1px solid var(--border)}.mk-guide:empty{padding:0;border:0}.mk-guide p{margin:0}.mk-guide [data-gask]{font-weight:700}.mk-guide [data-gbtn]{flex:none}
.mk .mk-here{box-shadow:0 0 0 3px var(--surface),0 0 0 6px var(--scan-ring,var(--focus,var(--link)))}
.mk-top,.mk-bottom{padding:6px 8px;max-height:40cqh;overflow:auto}.mk-own{padding:6px 8px;max-height:30cqh;overflow:auto;border-top:1px solid var(--border)}.mk-own:empty{display:none}.mk-own:not(:has(>:not([hidden]))){display:none}.mk-top{border-bottom:1px solid var(--border)}.mk-bottom{border-top:1px solid var(--border)}
.mk-mid{position:relative;min-height:0;display:flex}.mk-side{flex:0 0 min(320px,46%);overflow:auto;border-left:1px solid var(--border);padding:8px}.mk-side.has-parts{flex-basis:min(460px,46%)}.mk-side[hidden]{display:none}.mk-side{container-type:inline-size}
.mk-stage{position:relative;flex:1;min-width:0;overflow:hidden;isolation:isolate;touch-action:none;outline-offset:-4px}
.mk-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
/* Until it can draw it is black, for seconds the first time a computer makes this picture: it says so, as the World Builder does. */
${waitCss('.mk-stage', '', { what: 'picture' })}
.mk-stage[data-plain="1"]{overflow:auto;padding:8px}.mk-stage[data-plain="1"] canvas{display:none}
/* Settings of an open module, in a narrow side: what changes a setting goes under its name. */
.mk .em-rows{grid-template-columns:minmax(0,1fr)}@container (max-width:260px){.mk .em-row{grid-template-columns:minmax(0,1fr)}.mk .em-c{grid-column:1;grid-row:auto;flex-wrap:wrap}}
.mk-stage[hidden]{display:none}.mk-mod{position:relative;flex:1;min-width:0;overflow:auto}.mk-mod[hidden]{display:none}.mk-which{border:2px solid var(--accent);border-radius:8px;padding:8px;margin:0 0 .6em}
.mk .h3{z-index:900}.mk-spots{position:absolute;inset:0}.mk-stage[data-plain="1"] .mk-spots{position:static;display:flex;flex-wrap:wrap;gap:8px}
.mk-spot{position:absolute;padding:0;border:2px solid transparent;border-radius:12px;background:none;color:inherit;font:inherit;cursor:pointer;touch-action:none}
.mk-spot[hidden]{display:none}.mk-stage[data-plain="1"] .mk-spot{position:static;min-height:48px;padding:.4em .9em;border-color:var(--border)}
.mk-spot>span{position:absolute;left:50%;top:50%;translate:-50% -50%;width:max-content;max-width:12em;padding:.2em .6em;border-radius:8px;background:var(--surface);color:var(--text);font-weight:600;opacity:0;pointer-events:none;text-shadow:none}
.mk-stage[data-plain="1"] .mk-spot>span{position:static;translate:none;opacity:1;padding:0}
.mk-spot:is(:hover,:focus-visible,.is-scan,[aria-pressed="true"]){border-color:var(--accent)}.mk-spot:is(:hover,:focus-visible,.is-scan)>span{opacity:1}
.mk-spot:is(:focus-visible,.is-scan){outline:4px solid var(--scan-ring,var(--focus,currentColor));outline-offset:2px}.mk-spot[aria-pressed="true"]{border:3px dashed var(--accent)}
.mk-num{display:grid;grid-template-columns:minmax(6em,1fr) 48px minmax(4em,6em) 48px;gap:6px;align-items:center;margin:.3em 0}
.mk-word{display:grid;gap:2px;margin:.5em 0}.mk-part{padding:.5em 0;border-top:1px solid var(--border);overflow-wrap:anywhere}.mk-few{max-width:9em}.mk-in{min-height:44px;width:min(100%,18em);font:inherit;color:var(--text);background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:0 .5em}.mk-in[type=number]{width:5em}.mk-word textarea{width:100%;min-height:5em;resize:vertical;font:inherit;color:var(--text);background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:.4em .6em}.mk-word :is(input,select),.mk-num input{width:100%;min-height:44px;font:inherit;text-align:center;color:var(--text);background:var(--surface);border:1px solid var(--border);border-radius:8px}
.mk .mk-word :is(input,select){text-align:start;padding:0 .6em}.mk-kept{margin:.4em 0}.mk-kept>span{flex:1 1 8em}.mk-wheels .n-btn[data-act^="wheel"]{min-width:48px;font-size:1.3em;font-weight:700}.mk-dial svg{display:block;height:min(9em,26vh);max-width:100%;margin:auto}.mk-wheels .n-btn[data-act^="dial"]{min-width:48px;font-size:1.3em;font-weight:700}.mk-won{font-size:1.2em;font-weight:700}
/* Too narrow for the name and its three on one line (they need 274): the name goes above. */
@container (max-width:290px){.mk-num{grid-template-columns:48px minmax(0,1fr) 48px}.mk-num>:first-child{grid-column:1/-1}}
/* A narrow panel: the guide's step fits beside its button, with no line cut in half at the edge. */
@container (max-width:480px){.mk-guide{gap:6px;padding:4px 8px;max-height:42cqh;font-size:.9375rem;line-height:1.35}.mk-guide [data-gbtn] .n-btn{padding:.3em .6em;font-size:.875rem;max-width:6.5em}}
/* A short panel is for the picture: one line of smaller buttons where they fit. */
@container (max-height:360px){.mk-top .n-btn,.mk-own .n-btn,.mk-bottom .n-btn{padding:.2em .45em;font-size:.875rem}.mk-top,.mk-bottom{padding:3px 6px}.mk-main .mk-row{gap:3px}}
.mk .se-wires{list-style:none;margin:6px 0;padding:0;display:grid;gap:8px}.mk .se-wires li{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.mk .se-wires li>span{flex:1 1 12em}
`;
/** Whether what it says is read aloud. With nothing chosen it goes by the person's own "Games read aloud" (game_voice.js), which is off until they turn it on. */
export const SPEAK_FIELD = Object.freeze({ key: 'speak', label: 'Read what it says aloud', gameVoice: true, default: true, level: 'standard', kind: 'toggle', onLabel: 'On', offLabel: 'Off', note: 'What a thing says when it is pressed, and what is said over time. It is always shown, too.' });
/** What the song that plays has that is not on this device: a line of its own, so it takes the place of nothing somebody wrote. */
export const lackLine = (project) => (project.playing() && project.lacks() ? `<p role="note" data-lacks>${esc(project.lacks())}</p>` : '');
export const btn = (act, label, more = '') => `<button type="button" class="n-btn${/is-go/.test(more) ? ' is-go' : ''}" data-act="${esc(act)}"${more.replace('is-go', '')}>${esc(label)}</button>`;
export function putStyle(doc) { if (!doc.getElementById(STYLE_ID)) doc.head.append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS })); }

/**
 * Whether a press on this end can reach a panel outside what was made, through its names and its things too. The bar's button for it is then only for somebody at the
 * screen (panel_buttons.js data-bar-near), and a phone that shows the bar has it gray and says so (phone_bar.js). FOR asking whether that panel opens a microphone: a phone could press the others. AGAINST, and it won: no panel says so in
 * a way that could be trusted here. Pure.
 */
export function leaves(wires, id, end, seen = new Set()) {
  if (end.instance === NAMES || end.instance === BAR) return false;                  // nearButtons goes through the names itself
  if (!end.instance.startsWith(`${id}.`) || end.instance === `${id}.m`) return true;       // .m: a module opened in the project
  if (seen.has(end.instance)) return false;
  seen.add(end.instance);
  return wires.some((w) => w.from.instance === end.instance && (w.to.instance === NAMES ? reaches(wires, w.to) : [w.to]).some((e) => leaves(wires, id, e, seen)));
}

/**
 * What a project says some of Nimrod's own verbs do in it (maker_names.js `answers`): { rewind: { id, label, onBar?, near? } }, or null. Only a name that goes somewhere: a
 * Rewind on the bar that does nothing is worse than none. `onBar`: one of its own buttons calls it already, so the bar's Rewind stays away and there are not two. `near`: it can
 * reach another panel, so a phone may not press it, as with its buttons (`leaves`). Pure.
 */
export function ownVerbsOf({ names, wires = [], place }) {
  const out = {};
  for (const [verb, id] of Object.entries(answers(names))) {
    const does = reaches(wires, { instance: NAMES, port: id });
    if (!does.length) continue;
    out[verb] = { id, label: names[id].label, ...(wires.some((w) => w.from.instance === BAR && w.to.instance === NAMES && w.to.port === id) ? { onBar: true } : {}),
      ...(does.some((e) => leaves(wires, place.id, e)) ? { near: true } : {}) };
  }
  return Object.keys(out).length ? out : null;
}

/** The keys of a project's buttons that are only for somebody at the screen. Pure. */
export const nearOf = ({ bar, wires, place }) => nearButtons(bar, wires, (e) => leaves(wires, place.id, e));

/**
 * One panel's hands on a project that is played in `el`. `view()` its picture, `light()` its walk light, `bars()` draws the panel's rows again, `onEscape` what Escape does while playing (with none,
 * the key is let through). `name`: what "Play anyway" is kept under, for one whose id is new each time. Gives { play(pressed), acts: what its buttons do, moves(): the walking ones, settle(): the bar for a lock or the end, or '', ask, drop, back, unwarn, asking, fresh, calm, key }.
 */
export function createPlaying({ ctx, project, root, el, view, light = () => null, bars, say: show = () => {}, speaks = () => false, onEscape = null, name: called = '' }) {
  const doc = el.ownerDocument;
  let ask = null;        // the lock somebody is working on: { key, id, label, d: the lock, at, hint: how many were asked for }
  let warned = null;        // the note that is asked before something that can flash is played
  const calm = () => warned?.dismiss();
  const room = createBarRoom(el);        // a talk, a lock, and the end are read and answered at the bottom of the panel
  let speaking = null;
  const hush = () => { if (!speaking) return; const id = speaking; speaking = null; try { ctx.output?.cancel?.(id); } catch (err) { console.error('playing: hush', err); } };
  /** Said here: shown, and read aloud when that is on. The next one takes the place of the last. `aloud` false: another panel with the same project is saying it. `by`: whose words they are, for somebody who does not hear who it is. */
  const say = (words, aloud = true, by = '', talk = false) => {
    if (!talk) show(by ? `${by}: ${words}` : words);        // a talk's words are over its choices (talkBar)
    if (!aloud || !words || !project.playing() || !speaks() || !ctx.output?.say) return;
    hush(); try { speaking = ctx.output.say(words, { source: 'made' }) || null; } catch (err) { console.error('playing: say', err); }
  };
  const offWords = project.onWords(say);
  const playButton = () => el.querySelector('.mk-top [data-act="play"]');
  /** True: it can flash fast, nobody has said to play it here yet, and it is being asked. Nothing plays until somebody says so, and a project that was put in its place meanwhile, or made faster, is asked about itself. */
  const askedFirst = (pressed) => {
    calm(); const { place, name } = project.get(), key = called || `maker:${place.id}`, rate = flashRate(project.get().line, project.pace());
    if (!shouldWarn({ canFlash: flashesFast(project.get().line, project.pace()), setting: ctx.flashWarning || 'first', limit: flashLimit(ctx), seen: flashAgreed(key, rate) })) return false;
    const w = showFlashWarning(el, { title: name, onSetting: () => { try { root.publish(SYSTEM_TOPICS.settings, { row: FLASH_ROW }); } catch { /* no menu here */ } },
      onClose: (had) => { warned = null; const b = playButton(); if (had) b?.focus({ preventScroll: true }); light()?.lightOn(b); },       // back to what asked it
      onPlay: () => { if (project.get().place.id !== place.id || flashRate(project.get().line, project.pace()) > rate + 0.01) { play(); return; } agreeFlash(key, rate); start(); } });
    // After a press, "Don't play" has the focus, so that a second press on Play's key does not start it.
    warned = { ...w, of: place.id }; const no = w.el?.querySelector('button'); if (pressed) no?.focus({ preventScroll: true }); light()?.lightOn(no);
    return true;
  };
  const start = (pressed = true) => { project.play(); if (pressed && !project.get().module) el.querySelector('.mk-stage')?.focus({ preventScroll: true }); };
  /** `pressed`: somebody pressed Play. One that starts by itself leaves the keyboard where it was. */
  const play = (pressed = true) => { if (askedFirst(pressed)) return false; start(pressed); return true; };
  const acts = {
    go(way) { view().nudge(way); }, jump() { view().jump(); }, use() { view().press(); },
    again() { project.stop(); play(); },
    hint() { const all = project.hintsOf(ask.key); ask.hint = Math.min(all.length, ask.hint + 1); ask.wrong = false; ask.told = ''; paintAsk(); },
    wheel(i) { const w = ask.w; ask.at[i] = w[(w.indexOf(ask.at[i]) + 1) % w.length]; ask.wrong = false; paintAsk(); },
    dial(by) {                                         // a safe's dial (safe_dial.js): turned, or what it is at is set
      const got = pressDial(ask.dial, ask.answer, Number(by)); ask.dial = got.state; ask.told = got.say;
      if (got.open) { ask.at = got.state.slice(1).map(String); acts.tryit(); } else paintAsk();
    },
    leave() { ask = null; view().rest(false); bars(); el.querySelector('.mk-stage')?.focus({ preventScroll: true }); },
    tryit() {
      const { key, id } = ask;
      if (!project.tryCode(key, ask.at.join(''))) { ask.wrong = true; paintAsk(); return; }
      acts.leave(); view().pressThing(id);                 // open now, so it says what is in it, or the door is gone through
    },
  };
  function openAsk(key, id, label) {
    const d = project.does(key), code = project.codeOf(key), w = d.kind ? FACES[d.kind].faces.map((_, i) => String(i)).join('') : wheelOf(code);
    if (ask?.key === key) return;
    ask = { key, id, label, d, w, hint: 0, at: Array.from(code, () => w[0]), next: 0, wrong: false, ...(d.kind === 'dial' ? { dial: startDial(), answer: [...code].map(Number) } : {}) }; view().rest(true); bars();
    el.querySelector('[data-act="wheel:0"],[data-act="dial:1"]')?.focus({ preventScroll: true });
  }
  const askWords = () => (ask.wrong ? 'That is not it. Try another.' : ask.told ? ask.told : ask.hint ? project.hintsOf(ask.key)[ask.hint - 1] : `${ask.label}: ${ask.d.shut ? `${ask.d.shut} ${wants(ask.d).replace('It is locked. ', '')}` : wants(ask.d)}`), wheelName = (i) => `${i + 1} of ${ask.at.length}: ${faceOf(ask.d, ask.at[i])}. Press for the next one`;
  /** The same buttons with other letters on them: made again, the light of somebody stepping through would go back to the start at every press. */
  function paintAsk() {
    if (ask.dial) { el.querySelector('.mk-dial').innerHTML = dialPicture(ask.dial, ask.answer); for (const [by, text, name] of dialButtons(ask.dial)) { const b = el.querySelector(`[data-act="dial:${by}"]`); b.textContent = text; b.setAttribute('aria-label', name); } } else ask.at.forEach((c, i) => { const b = el.querySelector(`[data-act="wheel:${i}"]`); if (b) { b.textContent = faceOf(ask.d, c); b.setAttribute('aria-label', wheelName(i)); } }); const p = el.querySelector('[data-said]'); if (p && newWords(p, askWords())) p.textContent = askWords(); }
  const askBar = () => `<p role="status" data-said>${esc(askWords())}</p>${ask.dial ? `<div class="mk-dial">${dialPicture(ask.dial, ask.answer)}</div>` : ''}<div class="mk-row mk-wheels">${ask.dial ? dialButtons(ask.dial).map(([by, text, name]) => btn(`dial:${by}`, text, ` aria-label="${name}"`)).join('') : ask.at.map((c, i) => btn(`wheel:${i}`, faceOf(ask.d, c), ` aria-label="${wheelName(i)}"`)).join('')}${ask.dial ? '' : btn('tryit', 'Try it', ' is-go')}${btn('hint', 'Hint')}${btn('leave', 'Leave it')}</div>`;
  // ---- a talk (maker_talking.js): its words, what can be said back, and the way out, where a lock's buttons go ----
  const talkBar = (t) => `<p role="status" data-said>${t.by ? `<b>${esc(t.by)}:</b> ` : ''}${esc(t.say).replace(/\n/g, '<br>')}</p><div class="mk-row" role="group" aria-label="What to say">${
    t.choices.map((c, i) => btn(`tell:${i}`, c)).join('')}${btn('tellend', t.end ? 'Go on' : 'Stop talking', t.end ? ' is-go' : '')}</div>`;
  /** After a press in a talk: to the first thing to say now, or back to the picture. A second press by mistake then says something, and does not press Stop. */
  function afterTalk() {
    if (!project.playing()) return;
    if (!project.talk()) { el.querySelector('.mk-stage')?.focus({ preventScroll: true }); return; }
    const b = el.querySelector('[data-act="tell:0"],[data-act="tellend"]'); b?.focus({ preventScroll: true }); if (b) light()?.lightOn(b);
  }
  acts.tell = (i) => { if (project.tellTalk(Number(i))) afterTalk(); };
  acts.tellend = () => { if (project.leaveTalk()) afterTalk(); };
  let inTalk = false;
  /** Whoever is walking stands still while somebody talks to them. Said each time, because the picture starts afresh when it is played. */
  function hushed() {
    const on = !!project.talk(); if (on) view()?.rest(true); else if (inTalk && !ask) view()?.rest(false);
    inTalk = on; return on;
  }
  const wonBar = () => `<p role="status" data-said class="mk-won">${esc(project.won())}</p><div class="mk-row">${btn('again', 'Play again', ' is-go')}</div>`;
  // They go on the bar with its own buttons, behind one called Walk: the bar comes up when somebody touches the panel, and lay over the lowest of these. One press more, and then they stay open.
  const WALK = ' data-bar data-bar-fold="Walk"';
  const moves = () => `<div class="mk-row" data-bar-has>${[['go:up', '↑ Forward'], ['go:down', '↓ Back'], ['go:left', '← Left'], ['go:right', '→ Right'], ['jump', 'Jump'], ['use', 'Press it']].map(([a, words]) => btn(a, words, WALK)).join('')}</div>`;
  const KEYS = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
  /** A key while it plays, in the picture or on one of its buttons. `mine()` keeps it from the page. */
  function key(e, mine) {
    // Somebody stepping through with a switch that types keys: they stay Next and Press, as everywhere.
    if (scanningOn(ctx)) return;
    const t = project.talk();
    if (t) {                                             // its number says it, and Escape stops talking. Enter and Space press the button somebody is on
      if (e.type !== 'keydown' || e.altKey || e.repeat) return;
      if (/^[1-9]$/.test(e.key) && t.choices[e.key - 1]) { mine(); acts.tell(e.key - 1); } else if (e.key === 'Escape') { mine(); acts.tellend(); }
      return;
    }
    if (ask && !e.altKey && e.type === 'keydown') {
      const c = e.key?.length === 1 && !ask.d.kind ? e.key.toUpperCase() : '', w = ask.w;
      if (c && w.includes(c)) { mine(); if (ask.next >= ask.at.length) ask.next = 0; ask.at[ask.next] = c; ask.next += 1; ask.wrong = false; paintAsk(); return; }
      if (ask.dial) {                                  // the arrows turn it and Enter sets it, unless Enter is for the button somebody is on
        const by = { ArrowLeft: -1, ArrowRight: 1, Enter: e.target.closest?.('button') ? null : 0 }[e.key];
        if (by !== undefined && by !== null) { mine(); acts.dial(by); return; }
        if (e.key !== 'Escape') return;
      }
      if (e.key === 'Backspace') { mine(); ask.next = Math.max(0, ask.next - 1); ask.at[ask.next] = w[0]; paintAsk(); return; }
      if (e.key === 'Enter' && !e.target.closest?.('[data-act^="wheel"],[data-act="leave"],[data-act="hint"]')) { mine(); acts.tryit(); return; }
      if (e.key === 'Escape') { mine(); acts.leave(); return; }
    }
    if (ask) return;
    // On a button somebody went to with the keyboard, Space presses it, as on any page.
    if (e.code === 'Space' && e.target.closest?.('button')) return;
    const way = KEYS[e.code];
    if (way) { mine(); view().hold(way, e.type === 'keydown', e.repeat); return; }
    if (e.type !== 'keydown') { if (e.code === 'Space') mine(); return; }         // letting Space go would press the lit button
    if (e.code === 'Space') { mine(); if (!e.repeat) view().jump(); } else if (e.code === 'KeyE') { mine(); if (!e.repeat) view().press(); } else if (e.code === 'Escape' && onEscape) { mine(); onEscape(); }
  }
  let own = null;        // its own buttons on the bar (maker_bar.js), while it plays
  let ended = false, told = 'null';        // told: the verbs the bar last heard of
  const ownVerbs = () => (!ended && project.playing() ? ownVerbsOf(project.get()) : null);
  /** The bar shows Rewind only while something here answers it, so it hears when that changes. */
  const tellVerbs = () => {
    const now = JSON.stringify(ownVerbs());
    if (now === told) return;
    told = now; try { ctx.bus?.publish(SHELL_GAME_BAR_CHANGED, { id: ctx.instanceId || null }); } catch (err) { console.error('playing: the bar', err); }
  };
  /** One of Nimrod's verbs, from the bar, a switch, or a voice: the name here that answers it is called. False: nothing here does. */
  function pressVerb(verb) {
    const v = ownVerbs()?.[verb];
    if (!v) return false;
    if (!(v.near && remotePressNow())) callName(root, v.id, { from: `verb/${verb}`, instance: project.placed(NAMES) });
    return true;                 // refused from a phone is still an answer: nothing else should take the press
  }
  acts.verb = pressVerb;
  /**
   * The names it answers to that no button of its own calls, as buttons, only while somebody steps through the panel with a switch: the bar's Rewind can be out of their reach, as walking the
   * bar takes a switch of its own. FOR there all the time: simpler. AGAINST, and it won: a screen that is only looked at stays clear, and the bar has them for a finger or a mouse.
   */
  let named = null, namedWas = '';
  // The bar comes up with the first press of a switch, over the ways to go. Kept clear from then on, not only while the light is up: a finger puts that out, and what it is on would move under it.
  let stepped = false;
  const clear = (asked) => { stepped = project.playing() && (stepped || !!light()?.awake?.()); room.on(stepped || asked); };
  function names() {
    if (stepped !== (project.playing() && (stepped || !!light()?.awake?.()))) clear(false);
    const has = Object.entries(ownVerbs() || {}).filter(([, v]) => !v.onBar), now = has.length ? JSON.stringify(has) : '';
    if (now !== namedWas) {
      namedWas = now; named?.remove(); named = null;
      if (now) { named = Object.assign(doc.createElement('div'), { className: 'mk-row' }); named.dataset.names = ''; named.setAttribute('role', 'group'); named.setAttribute('aria-label', 'What it answers to'); named.innerHTML = has.map(([verb, v]) => btn(`verb:${verb}`, v.label)).join(''); }
    }
    if (!named) return;
    // Put away, not taken out: a finger on one puts the light out first, and its press still has to land.
    named.hidden = !light()?.awake?.();
    const into = el.querySelector('.mk-own'); if (into && into.lastElementChild !== named) into.append(named);
  }
  // A safe's dial being turned here: the real Dial's knob turns it too, and a hold leaves it (row 2.885). Not for a panel nobody can see.
  const offKnob = borrowKnob(ctx.bus, () => (ask?.dial && !ended && project.playing() && !project.talk() && el.getClientRects().length
    ? { next: () => acts.dial(1), prev: () => acts.dial(-1), select: () => acts.dial(0), back: () => acts.leave() } : null));
  return {
    play, say, acts, moves, ownVerbs, pressVerb, names,
    /** Its own buttons, in the panel's `.mk-own`, there for as long as it plays. The panel marks them for the bar (panel_buttons.js createMarkedButtons). */
    bar() {
      tellVerbs(); if (!project.playing()) hush();
      const { bar } = project.get();
      if (!project.playing() || !bar) { own?.destroy(); own = null; names(); return; }
      own ||= mountBar(el.querySelector('.mk-own'), { rootBus: root, bar, instance: project.placed(BAR), near: nearOf(project.get()) });
      names();
    },
    end() { offKnob(); offWords(); room.destroy(); hush(); calm(); own?.destroy(); own = null; ended = true; tellVerbs(); names(); },
    ask: openAsk, key, calm,
    settle() { if (!project.playing() || project.won()) ask = null; const talks = hushed(); clear(talks || !!ask || !!(project.playing() && project.won())); return project.playing() && project.won() ? wonBar() : talks ? talkBar(project.talk()) : ask ? askBar() : ''; },
    drop() { ask = null; },
    /** The question that is up, for the walk light's `within`: only its own buttons are walked. */
    asking: () => (warned?.el?.isConnected ? warned.el : null),
    /** A question about something that plays already, or that another project is in the place of, is put away. */
    fresh() { if (warned && (project.playing() || warned.of !== project.get().place.id)) calm(); },
    back() { if (project.talk()) { acts.tellend(); return true; } if (!ask) return false; acts.leave(); return true; },
    unwarn() { if (!warned?.el?.isConnected) return false; calm(); return true; },
  };
}
