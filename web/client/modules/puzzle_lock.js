// modules/puzzle_lock.js — HIDDEN BEHIND A PUZZLE: SOLVE IT AND A MODULE OPENS (row 2.838, 2026-12-26, beta).
//
// Mike, 2026-12-26: "make a room that looks like it's just a regular room ... have an innocuous looking bookshelf there. But if you
// pull all the books out in the right order, it unlocks your hidden ... module". The puzzles are ../kept_puzzles.js. A piece of a
// room holds this module as it would any other (room_things.js), so the room knows nothing about puzzles. It works in a panel too.
//
// *** FOR FUN, NOT SECURITY, and it says so when it is set up. *** The answer is in this panel's saved row in plain numbers, and
// anybody who can open this screen's settings can turn the puzzle off. Private things need a real lock.
//
//   * SET UP WHERE IT IS: the first press asks what to hide, then for the answer, given by doing it once.
//   * THE WAY BACK IN for somebody who forgot: a hint after a few wrong tries (`hints`), and "The puzzle: off" in its settings, where
//     one press opens it. Once open, "Change what it hides" starts again. Every one of these is a button a switch can reach.
//   * PUT BACK, IT IS SHUT, AND WHAT WAS INSIDE IS TAKEN DOWN. Other things in a room go on when they are put back; one that is hidden
//     and still playing would give itself away. It also starts shut after a reload.
//   * IT TELLS THE ROOM NOTHING: no words, no glow, no picture, so the shelf stays a shelf.
//   * THE PIANO AND THE BELLS SOUND ONLY WHEN PRESSED, and can be silent (`sounds`): what is written, shown and said is enough.
//   * WHAT IS INSIDE KEEPS ITS OWN ROW, named after this panel, so hiding something else and coming back finds it as it was.
import { registerModule, getManifest } from '../module.js';
import { esc } from '../quiz_flow.js';
import { bindWalk, createControlWalk } from '../control_walk.js';
import { createGameTones } from '../game_tones.js';
import { followPanelSpeaker } from '../speakers.js';
import { mountChoicePicker } from '../choice_picker.js';
import { CATALOG } from '../modules_catalog.js';
import { createUnlockGate, moduleItem } from '../unlocks.js';
import { THINGS, heldBy, mountThing, thingKey } from '../room_things.js';
import { FURNITURE } from '../room_parts.js';
import { KEPT, keptOf, goodAnswer, createGo } from '../kept_puzzles.js';

export const TYPE = 'puzzle_lock';
export const TITLE = 'Hidden behind a puzzle';
export const DEFAULTS = Object.freeze({
  skip: false,      // off: the puzzle is the point. On is the way back in for somebody who forgot the answer
  hints: true,      // on: it is somebody's own thing, and a forgotten answer is likelier than a snoop
  sounds: true,     // on: a piano or a bell that makes no sound looks broken
});
const SETTINGS = [
  { key: 'skip', label: 'The puzzle', default: DEFAULTS.skip, level: 'essential', onLabel: 'Off. One press opens it', offLabel: 'On. It has to be solved',
    note: 'If you forgot the answer, turn the puzzle off here, open it, and choose a new one.' },
  { key: 'hints', label: 'Help after a few wrong tries', default: DEFAULTS.hints, level: 'standard', onLabel: 'A button for a hint, then the answer', offLabel: 'None' },
  { key: 'sounds', label: 'The piano and the bells sound', default: DEFAULTS.sounds, level: 'standard', onLabel: 'Yes, when one is pressed', offLabel: 'No. Each note is shown and said in words' },
];

// Not offered: what a screen is run with (hiding it could hide the way back), and this one, which could hold itself.
const NOT_HIDDEN = new Set([TYPE, 'settings', 'nimrod', 'library', 'options', 'transport_bar']);
/** Can this be hidden here? heldBy refuses a room or a dashboard, which could hold itself. */
export const canHide = (type) => heldBy({ holds: type }) !== null && !NOT_HIDDEN.has(type) && (!!THINGS[type] || !!getManifest(type));
/** What may be hidden, by name: [{ value, label }]. `locked(type)`: still locked in the Nimrod Game. */
export function hideable(locked = () => false) {
  return CATALOG.filter((c) => canHide(c.type) && !locked(c.type)).map((c) => ({ value: c.type, label: c.title || getManifest(c.type)?.title || THINGS[c.type]?.label || c.type }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

const STYLE_ID = 'puzzle-lock-style';
const CSS = `
.pl{width:100%;height:100%;min-height:0;box-sizing:border-box;overflow:auto;padding:.5rem;color:var(--text);font-family:var(--font);container-type:size;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:.4rem}
.pl[data-view="open"]{grid-template-rows:auto minmax(0,1fr)}
.pl[data-view="pick"],.pl[data-view="what"]{display:block}
.pl *{box-sizing:border-box}
.pl p{margin:.3em 0;line-height:1.35}
.pl h2{margin:.1em 0 .3em;font-size:clamp(17px,4cqmin,28px)}
.pl-say{min-height:1.4em;text-align:center;font-weight:600;font-size:clamp(15px,3.4cqmin,26px)}
.pl-row{display:flex;flex-wrap:wrap;gap:.4rem;justify-content:center;align-items:center}
.pl-pic{min-height:0;display:grid;place-items:center}
.pl-shelf{display:flex;align-items:flex-end;gap:1.2%;width:min(100%,150cqh);height:min(100%,56cqw);padding:7% 3% 0;border:solid #4d3422;border-width:10px 12px 14px;border-radius:4px;background:#2b1c12}
.pl-book{flex:1 1 0;min-width:44px;height:84%;padding:0;border:1px solid #0006;border-radius:4px 4px 1px 1px;background:var(--book);cursor:pointer;touch-action:manipulation;font:700 clamp(13px,3.4cqmin,24px) var(--font)}
.pl-book:nth-child(3n+2){height:76%}.pl-book:nth-child(4n){height:90%}
.pl-book span{writing-mode:vertical-rl;padding:.5em .1em;border-radius:4px;background:#fffdf5;color:#1d1a16}
.pl-book[aria-pressed="true"]{translate:0 -9%;box-shadow:0 .5em .7em #0009}
.pl-book:focus-visible,.pl-book.is-scan{outline:4px solid var(--scan-ring,var(--focus,currentColor));outline-offset:3px}
.pl-keys{position:relative;display:flex;width:min(100%,220cqh);height:min(100%,46cqw);padding:10px 0 0;border-radius:6px 6px 0 0;background:#2b1c12}
.pl-key{flex:1 1 0;min-width:44px;height:100%;padding:0 0 .5em;display:flex;align-items:flex-end;justify-content:center;border:1px solid #6b6558;border-radius:0 0 6px 6px;background:#fffdf5;color:#1d1a16;cursor:pointer;touch-action:manipulation;font:700 clamp(14px,4cqmin,26px)/1.1 var(--font)}
.pl-key[aria-pressed="true"]{background:#d9c48f;box-shadow:inset 0 .4em .5em #0006;padding-bottom:.15em;text-decoration:underline;text-underline-offset:.2em}
.pl-key:focus-visible,.pl-key.is-scan{outline:4px solid var(--scan-ring,var(--focus,currentColor));outline-offset:-5px}
.pl-black{position:absolute;top:10px;width:7%;height:52%;translate:-50% 0;border-radius:0 0 4px 4px;background:#1d1a16;pointer-events:none}
@container (max-width:400px){.pl-keys{width:calc(100% + 1rem);margin-inline:-.5rem}}
.pl-bells{display:flex;align-items:flex-start;gap:1%;width:min(100%,170cqh);height:min(100%,56cqw);border-top:14px solid #4d3422;border-radius:4px}
.pl-bell{flex:1 1 0;min-width:44px;height:90%;padding:0;border:0;background:none;color:inherit;cursor:pointer;touch-action:manipulation;display:flex;flex-direction:column;align-items:center;font:700 clamp(13px,3.4cqmin,24px) var(--font)}
.pl-bell::before{content:"";flex:0 0 12%;width:10px;border-radius:0 0 3px 3px;background:var(--bell);border:solid #0006;border-width:0 1px 1px}
.pl-bell[aria-pressed="true"]::before{flex-basis:26%}
.pl-bell svg{flex:0 1 auto;width:var(--size);height:auto;min-height:0;max-height:58%}
.pl-bell span{padding:.15em .4em;border-radius:4px;background:#fffdf5;color:#1d1a16}
.pl-bell[aria-pressed="true"] span{text-decoration:underline;text-underline-offset:.2em}
.pl-bell:focus-visible,.pl-bell.is-scan{outline:4px solid var(--scan-ring,var(--focus,currentColor));outline-offset:-2px}
.pl-pic > svg{width:100%;height:100%;min-height:0}
.pl-in{position:relative;min-height:0;overflow:hidden}
`;
const btn = (act, label, more = '') => `<button type="button" class="n-btn is-tool" data-act="${act}"${more}>${esc(label)}</button>`;

/** What is pressed, drawn. `state` is the puzzle's own (kept_puzzles.js createGo). */
export function drawing(id, state) {
  if (id === 'books') {
    return `<div class="pl-shelf" role="group" aria-label="Books">${KEPT.books.colors.map(([c, hex], i) => `<button type="button" class="pl-book" style="--book:${hex}" data-act="turn:${c}"`
      + ` aria-pressed="${state.includes(i)}" aria-label="The ${c} book"><span aria-hidden="true">${c}</span></button>`).join('')}</div>`;
  }
  if (id === 'piano') {
    return `<div class="pl-keys" role="group" aria-label="Piano keys">${KEPT.piano.keys.map((l, i) => `<button type="button" class="pl-key" data-act="turn:k${i}" aria-pressed="${state.includes(i)}" aria-label="The key ${l}">`
      + `<span aria-hidden="true">${l === 'high C' ? "C'" : l}</span></button>`).join('')}${[1, 2, 4, 5, 6].map((n) => `<i class="pl-black" style="left:${n * 12.5}%" aria-hidden="true"></i>`).join('')}</div>`;
  }
  if (id === 'bells') {
    return `<div class="pl-bells" role="group" aria-label="Bells">${KEPT.bells.colors.map(([c, hex], i) => `<button type="button" class="pl-bell" style="--bell:${hex};--size:${100 - i * 8}%" data-act="turn:${c}" aria-pressed="${state.includes(i)}" aria-label="The ${c} bell">`
      + `<svg viewBox="0 0 60 62" aria-hidden="true"><path d="M30 3Q46 5 47 26Q48 42 57 50H3Q12 42 13 26Q14 5 30 3Z" fill="#d9a62e" stroke="#7d5a14" stroke-width="2.4" stroke-linejoin="round"/><path d="M12 36Q30 42 48 36" fill="none" stroke="#3a2a0c" stroke-width="10"/><path d="M12 36Q30 42 48 36" fill="none" stroke="${hex}" stroke-width="7"/><circle cx="30" cy="55" r="5" fill="#7d5a14"/></svg>`
      + `<span aria-hidden="true">${c}</span></button>`).join('')}</div>`;
  }
  const [h, m] = state, hand = (deg, len, w) => `<path d="M0 6V-${len}" transform="rotate(${deg})" stroke="#241a14" stroke-width="${w}" stroke-linecap="round"/>`;
  return `<svg viewBox="-60 -62 120 124" role="img" aria-label="The clock says ${esc(KEPT.clock.words(state))}"><circle r="57" fill="#6b4427"/><circle r="50" fill="#f6efdc" stroke="#b98b45" stroke-width="3"/>`
    + Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return `<text x="${(Math.sin(a) * 40).toFixed(1)}" y="${(4 - Math.cos(a) * 40).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#241a14">${i || 12}</text>`; }).join('')
    + `${hand(h * 30 + m * 7.5, 21, 4.5)}${hand(m * 90, 32, 3)}<circle r="3.6" fill="#b98b45"/></svg>`;
}
const knobs = (id) => (id === 'clock' ? btn('turn:hour', 'Turn the hour') + btn('turn:minute', 'Turn the minutes') : '');

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', settings: SETTINGS,
    description: 'Hide another module behind a bookshelf, a grandfather clock, a piano, or a row of bells. It opens when the books or bells are pressed in your order, the hands are set to your time, or your tune is played.' },
  (ctx) => {
    const { mount, bus, state } = ctx, doc = mount.ownerDocument;
    let cfg = { ...DEFAULTS }, row = {}, view = 'shut', go = null, made = [], picked = '', line = '', wasOpen = false, choosing = false;
    let root = null, walk = null, unbind = null, list = null, gate = null, inside = null, turn = 0, dead = false, tones = null, offSpeaker = null;

    // ---- what is kept: { puzzle, what, answer, answerFor }. In a room the piece says which puzzle it is.
    const piecePuzzle = () => (keptOf(FURNITURE[ctx.thing?.part]?.puzzle) ? FURNITURE[ctx.thing.part].puzzle : '');
    const puzzleId = () => piecePuzzle() || (keptOf(row.puzzle) ? row.puzzle : '');
    const isSet = () => !!puzzleId() && row.answerFor === puzzleId() && goodAnswer(puzzleId(), row.answer) && canHide(row.what);
    const setup = () => JSON.stringify([row.puzzle, row.what, row.answer, row.answerFor]);
    const keep = (patch) => { row = { ...row, ...patch }; try { state?.set?.(patch); } catch (err) { console.error(`${TYPE}: save`, err); } };
    function read(r) { row = { ...(r || {}) }; for (const k of Object.keys(DEFAULTS)) cfg[k] = typeof row[k] === 'boolean' ? row[k] : DEFAULTS[k]; }
    const locked = (item) => { try { return gate?.check(item) || { locked: false }; } catch { return { locked: false }; } };

    // ---- the ways it can stand
    function shut(words = '') {
      takeDown();
      line = words; choosing = false;
      if (isSet()) { view = 'shut'; go = createGo(puzzleId(), row.answer); } else view = puzzleId() ? 'new' : 'pick';
      draw();
    }
    /** Choose again. The puzzle comes first where no piece of a room has settled it. */
    function change() { takeDown(); line = ''; choosing = true; view = piecePuzzle() ? 'what' : 'pick'; draw(); }
    function takeDown() {
      turn += 1;
      const was = inside; inside = null;
      if (!was) return;
      try { was.state?.flush?.(); } catch { /* it is going */ }
      for (const h of [was.instance, was.state, was.events]) { try { h?.destroy?.(); } catch (err) { console.error(`${TYPE}: closing`, err); } }
    }
    async function open() {
      const mine = ++turn, type = row.what;
      view = 'open'; draw();
      const box = root.querySelector('.pl-in');
      try {
        if (!getManifest(type)) await THINGS[type]?.load?.();
        if (dead || mine !== turn) return;
        const rec = await mountThing(ctx, { key: thingKey(`${ctx.instanceId || TYPE}-in`, puzzleId(), type), type, box, thing: undefined });
        inside = rec;
        if (dead || mine !== turn) { takeDown(); return; }           // it was shut while this was loading
        rec.instance.onShow?.();
      } catch (err) {
        console.error(`${TYPE}: ${type}`, err);
        if (!dead && mine === turn) box.textContent = 'This could not be opened just now. Put it back, and try once more.';
      }
    }

    /** The note of a key, where the puzzle has notes. Made at the first one: most of these never make a sound. */
    function ring(id, i) {
      const hz = cfg.sounds ? KEPT[id].tone?.(i) : 0;
      if (!hz) return;
      if (!tones) {
        tones = createGameTones({ audio: ctx.audio || null, audioId: `${TYPE}:${ctx.instanceId || 'x'}`, volume: 0.5, ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {}) });
        tones.setActive(true);
        offSpeaker = followPanelSpeaker(state, () => [tones]);
      }
      tones.resume?.();
      tones.tone(hz, 900, { level: 0.6 });
    }

    // ---- what is pressed. Each one draws what it changed.
    const DO = {
      begin: change,
      puzzle(id) { if (locked(`furniture:${KEPT[id].piece}`).locked) return; keep({ puzzle: id }); choosing = true; view = 'what'; draw(); },
      free(id) { gate?.unlockFree(`furniture:${KEPT[id].piece}`).then(() => { if (!dead && view === 'pick') draw(); }, (err) => console.error(`${TYPE}: unlock`, err)); },
      turn(input) {
        const id = puzzleId(), { kind, inputs } = KEPT[id].puzzle, i = inputs.findIndex((x) => x.id === input);
        ring(id, i);
        if (view === 'answer') {
          if (kind === 'order') made = made.includes(i) ? made.filter((x) => x !== i) : goodAnswer(id, made) ? made : [...made, i];
          else made = made.map((v, k) => (k === i ? (v + 1) % inputs[k].faces.length : v));
        } else {
          line = (KEPT[id].say?.(i) || '') + go.press(input).say;
          if (go.solved()) { open(); return; }
        }
        draw();
      },
      use() { if (!goodAnswer(puzzleId(), made)) return; keep({ what: picked, answer: [...made], answerFor: puzzleId() }); shut('It is set.'); },
      hint() { line = go.hint(); draw(); },
      open() { if (cfg.skip) open(); },
      hide() { shut(); },
      change,
      cancel() { shut(); },
    };
    function onClick(e) {
      const b = e.target.closest?.('[data-act]');
      if (dead || !b || !root.contains(b) || b.closest('.pl-in')) return;        // a press inside what was hidden is its own
      const [word, arg] = b.dataset.act.split(/:(.*)/s);
      DO[word]?.(arg);
    }

    // ---- drawing
    const FUN = 'This is for fun, not security. Anybody who can open this screen\'s settings can get in, so do not keep private things here.';
    const PAGES = {
      new: (id) => `<p class="pl-say">${esc(KEPT[id].quiet)}</p><div class="pl-pic" inert>${drawing(id, KEPT[id].blank)}</div><div class="pl-row">${btn('begin', 'Hide something behind this')}</div>`,
      pick: () => `<h2>Which puzzle?</h2>${Object.entries(KEPT).map(([id, k]) => {
        const s = locked(`furniture:${k.piece}`);
        return s.locked ? `<p>${esc(k.label)}: solve it in the escape room "${esc(k.room)}" to use it here.${s.canFree ? ` ${btn(`free:${id}`, 'Unlock it free')}` : ''}</p>`
          : `<p>${btn(`puzzle:${id}`, k.label)}</p>`; }).join('')}${isSet() ? btn('cancel', 'Leave it as it was') : ''}<p>${esc(FUN)}</p>`,
      what: () => `<div data-list></div><p>${esc(FUN)}</p>${isSet() ? '' : btn('cancel', 'Not now')}`,
      answer: (id) => `<p class="pl-say" role="status">${esc(KEPT[id].set)}${made.length && KEPT[id].puzzle.kind === 'order' ? ` ${esc(KEPT[id].words(made))}.` : ''}</p><div class="pl-pic">${drawing(id, made)}</div>`
        + `<div class="pl-row">${knobs(id)}${btn('use', 'Use this', goodAnswer(id, made) ? '' : ' disabled')}${btn('cancel', 'Not now')}</div>`,
      shut: (id) => `<p class="pl-say" role="status">${esc(line || KEPT[id].quiet)}</p><div class="pl-pic">${drawing(id, go.state())}</div>`
        + `<div class="pl-row">${knobs(id)}${cfg.skip ? btn('open', 'Open it') : ''}${cfg.hints && go.stuck() ? btn('hint', 'Help me remember') : ''}</div>`,
      // In a room, "Put it back" over this hides it again.
      open: () => `<div class="pl-row">${ctx.thing ? '' : btn('hide', 'Hide it again')}${btn('change', 'Change what it hides')}</div><div class="pl-in"></div>`,
    };
    function draw() {
      if (dead || !root) return;
      const lit = walk?.current()?.dataset?.act, focused = root.contains(doc.activeElement) ? doc.activeElement.dataset?.act || '-' : '';
      const find = (act) => root.querySelector(`[data-act="${act}"]:not(:disabled)`) || root.querySelector('button:not(:disabled)');
      list?.destroy(); list = null;
      root.dataset.view = view;
      root.innerHTML = PAGES[view](puzzleId());
      if (view === 'what') {
        const set = isSet();
        list = mountChoicePicker(root.querySelector('[data-list]'), { title: 'What should it hide?', value: set ? row.what : undefined, options: hideable((t) => locked(moduleItem(t)).locked), cancel: set,
          onPick: (v) => { picked = v; made = [...KEPT[puzzleId()].blank]; view = 'answer'; draw(); }, onCancel: () => shut() });
      }
      if (lit) walk.light(find(lit));
      if (focused) find(focused)?.focus({ preventScroll: true });
    }

    return {
      __probe: () => ({ view, line, made: [...made], row: { ...row }, inside, go, puzzle: puzzleId(), gate }),
      init() {
        if (!doc.getElementById(STYLE_ID)) doc.head.append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS }));
        mount.innerHTML = '<div class="pl" role="group"></div>';
        root = mount.firstElementChild;
        root.addEventListener('click', onClick);
        walk = createControlWalk(root);
        unbind = bindWalk(bus, TYPE, walk);
        if (typeof ctx.makeState === 'function' && typeof ctx.makeEvents === 'function') {
          try {
            gate = createUnlockGate({ makeState: ctx.makeState, makeEvents: ctx.makeEvents, bus, makePersonState: ctx.makePersonState || null, who: ctx });
            gate.subscribe(() => { if (!dead && view === 'pick') draw(); });      // theirs came in, or the screen is somebody else's now
            gate.load().then(() => { if (!dead && view === 'pick') draw(); }, (err) => console.error(`${TYPE}: unlocks`, err));
          } catch (err) { gate = null; console.error(`${TYPE}: no unlocks`, err); }
        }
        read(state?.get?.());
        shut();
        state?.subscribe?.((r) => {
          const was = setup(), had = JSON.stringify(cfg);
          read(r);
          if (dead || choosing || view === 'open') return;            // somebody is in it, or setting it up here
          // Set up from another screen, or its row came late: this one follows. A changed setting is only drawn: the go is kept.
          if (setup() !== was) shut(); else if (JSON.stringify(cfg) !== had) draw();
        });
      },
      /** In a room this is told when it is lifted and when it is put back: put back, it is shut. */
      onResize() {
        const now = !!ctx.thing?.open?.();
        if (ctx.thing && wasOpen && !now) shut();
        wasOpen = now;
        try { inside?.instance?.onResize?.(); } catch (err) { console.error(`${TYPE}: size`, err); }
      },
      onHide() { try { inside?.instance?.onHide?.(); } catch (err) { console.error(`${TYPE}: hide`, err); } },
      onShow() { try { inside?.instance?.onShow?.(); } catch (err) { console.error(`${TYPE}: show`, err); } },
      destroy() {
        takeDown();
        dead = true;
        list?.destroy(); unbind?.(); walk?.destroy(); gate?.destroy(); offSpeaker?.(); tones?.destroy();
        root?.removeEventListener('click', onClick);
        mount.innerHTML = '';
      },
    };
  },
);
