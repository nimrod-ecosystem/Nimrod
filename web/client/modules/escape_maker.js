// modules/escape_maker.js — THE ESCAPE ROOM MAKER: BUILD YOUR OWN ROOM OF PUZZLES, AND PLAY IT (row 2.786, 2026-12-25, beta).
//
// Mike, 2026-12-25: "a level maker where you can build your own escape room, and you could take that as granular as you want".
// What a room is made of, and whether it can be finished, is ../escape_design.js; what it looks like, ../rooms3d/made.js; who
// plays it, ../escape_play3d.js, the same player as the ready-made rooms. This file is the page around them.
//
//   * THE ROOM IS THE PICTURE. The 3D room is drawn as it is being made: press a thing to change it, press an empty place to
//     put something there. Beside it are the choices for what is picked.
//   * AS LITTLE OR AS MUCH AS YOU LIKE (`detail`). "Mix me a room" makes a whole one. A few choices shows what a thing is, what
//     locks it and what is in it. Every choice adds the words, the hints, the finish, the size and the place to 5 cm.
//   * IT SAYS WHAT IS WRONG, all the time, in words, with a button to go there and one that puts the missing clue in for you.
//   * NOTHING IS LOST: Undo takes back any change, and Delete asks twice.
//
// WHERE A ROOM IS KEPT: as a brick model is (modules/brickbuilder.js, argued there): by itself after a change, in one row shared
// by the person's panels (`ctx.makeState('escape_maker')`), one key a room (`room_<id>`), so two devices changing two rooms
// never overwrite each other. It is small layout data and the words somebody typed. `play` in that row is the room the Escape
// room game opens for "One I made". A room is kept once something was changed in it, so opening the maker keeps nothing.
//
// NOT FOR ONE SWITCH ALONE: the buttons and the lists can be walked and pressed with one (control_walk.js, choice_picker.js), but
// typing words needs a keyboard, a finger or a mouse. Playing a finished room needs one switch and no more. Nobody can be stranded
// here: it starts nothing, waits for nothing, and the screen's own way out is not covered.
//
// HARD-CODED, argued: UNDO_MAX, 60 steps (each is a copy of a few KB); TYPE_MS, a second and a half of typing is one step back,
// not one a letter; DRAW_MS, the room is drawn again that long after the last change, so typing does not stutter.
import { registerModule } from '../module.js';
import { esc } from '../quiz_flow.js';
import { bindWalk, createControlWalk } from '../control_walk.js';
import { openChoiceDialog } from '../choice_picker.js';
import { createScene3d } from '../scene3d.js';
import { waitWords } from '../scene_wait.js';
import { createPlay3d } from '../escape_play3d.js';
import { startQuest } from '../escape_quest.js';
import { packOf, out } from '../rooms3d/made.js';
import { SHARED_KEY, ROOM_PREFIX, savedRooms, roomToPlay } from '../escape_mine.js';
import * as D from '../escape_design.js';
import { buildYourOwn } from '../maker_ask.js';
import { newWords } from '../browser_translate.js';

export const TYPE = 'escape_maker';
export const TITLE = 'Escape room maker';
export const DELETE_MS = 5000;       // Delete asks twice within this, as the Brick builder does. No second press, nothing deleted
export const UNDO_MAX = 60;
const TYPE_MS = 1500, DRAW_MS = 220;

const SETTINGS = [
  { key: 'detail', label: 'How much to choose', kind: 'choice', default: 'simple', level: 'essential',
    options: [{ value: 'simple', label: 'A few choices' }, { value: 'all', label: 'Everything' }], note: 'The same switch is on the maker itself.' },
];
const STYLE_ID = 'escape-maker-style';
const CSS = `
.em{position:relative;width:100%;height:100%;min-height:0;box-sizing:border-box;container-type:size;color:var(--text);font-family:var(--font);padding:.4rem}
.em *{box-sizing:border-box}.em [hidden]{display:none !important}
.em-page{display:grid;grid-template-columns:minmax(0,1fr) minmax(17rem,24rem);gap:.5rem;height:100%;min-height:0}
.em-left{display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:.4rem;min-height:0}
.em-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.em-stage{position:relative;min-height:0;overflow:hidden;border-radius:10px;background:var(--surface-alt,var(--surface,Canvas));isolation:isolate}
.em-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.em-wait{position:absolute;inset:0;display:grid;place-items:center;margin:0;padding:1rem;text-align:center;background:inherit}
.em-spot{position:absolute;padding:0;border:2px dashed transparent;border-radius:12px;background:none;color:inherit;font:inherit;cursor:pointer;touch-action:manipulation}
.em-spot > span{position:absolute;left:50%;bottom:6px;translate:-50% 0;width:max-content;max-width:100%;padding:.15em .55em;border-radius:8px;background:var(--surface,Canvas);color:var(--text);font-weight:600;font-size:clamp(13px,2.4cqmin,19px)}
.em-spot[data-empty="1"]{border-color:var(--border);opacity:.85}
.em-spot:hover,.em-spot:focus-visible,.em-spot.is-scan{border-color:var(--accent);border-style:solid}
.em-spot[aria-pressed="true"]{border:3px solid var(--accent)}
.em-spot:focus-visible{outline:3px solid var(--focus,currentColor);outline-offset:2px}
.em-stage[data-plain="1"] .em-spots{display:grid;gap:.5rem;padding:.6rem}
.em-stage[data-plain="1"] .em-spot{position:static !important;width:auto !important;height:auto !important;min-height:52px;border:2px solid var(--border)}
.em-stage[data-plain="1"] .em-spot > span{position:static;translate:none}
.em-side{display:grid;grid-template-rows:auto minmax(0,1fr);gap:.4rem;min-height:0}
.em-form{overflow:auto;min-height:0;padding:.6rem;border:1px solid var(--border);border-radius:10px;background:var(--surface,Canvas)}
.em-form h3{margin:.9em 0 .35em;font-size:1.1em}.em-form h3:first-child{margin-top:0}
.em-form :is(label,.em-pick){display:grid;gap:.15rem;margin:.45rem 0;font-size:.95em}
.em-form :is(input,textarea){font:inherit;color:inherit;width:100%;min-height:44px;padding:.35em .5em;border:1px solid var(--border);border-radius:8px;background:var(--surface,Canvas)}
.em-form textarea{min-height:4.2em;resize:vertical}
.em-form :is(input,textarea):focus-visible{outline:3px solid var(--focus,currentColor);outline-offset:1px}
.em-form p{margin:.35em 0;line-height:1.35}
.em-soft{color:var(--text-soft,currentColor);font-size:.92em}
.em-wheels{display:grid;grid-template-columns:repeat(auto-fit,minmax(5.2rem,1fr));gap:.35rem}
.em-wheels :is(label,.em-pick){margin:0}
.em-hold{margin:.5rem 0;padding:.5rem;border:1px solid var(--border);border-radius:8px}
.em .n-btn[aria-pressed="true"]{border-color:var(--accent);background:var(--accent-soft,var(--surface-alt,var(--surface)));text-shadow:none;font-weight:700}
.em-say{margin:0;min-height:1.4em;font-weight:600}
.em-play{height:100%;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:.4rem;min-height:0}
.em-line{text-align:center;font-size:clamp(15px,2.6cqmin,28px);min-height:2.6em}
@container (max-width:760px){.em-page{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(0,1.1fr)}}
`;
const btn = (act, label, more = '') => `<button type="button" class="n-btn is-tool" data-act="${act}"${more}>${esc(label)}</button>`;
const pressed = (on) => ` aria-pressed="${!!on}"`;
/** A list to pick from: a button with what is chosen, which opens the shared list (choice_picker.js). `options`: { value: label } or [[value, label]]. */
const sel = (f, label, options, value) => {
  const list = Array.isArray(options) ? options : Object.entries(options), now = list.find(([v]) => String(v) === String(value))?.[1] ?? 'Choose';
  return `<div class="em-pick"><span>${esc(label)}</span><button type="button" class="n-btn is-tool" data-act="choose:${f}" data-value="${esc(value)}" data-title="${esc(label)}"`
    + ` data-list="${esc(JSON.stringify(list))}" aria-haspopup="dialog" aria-label="${esc(`${label}: ${now}`)}">${esc(now)}</button></div>`;
};
const txt = (f, label, value, max, hint = '') => `<label>${esc(label)}<input type="text" data-f="${f}" maxlength="${max}" value="${esc(value)}" placeholder="${esc(hint)}"></label>`;
const area = (f, label, value, max, hint = '') => `<label>${esc(label)}<textarea data-f="${f}" maxlength="${max}" placeholder="${esc(hint)}">${esc(value)}</textarea></label>`;
const numbers = (lo, hi) => Array.from({ length: hi - lo + 1 }, (_, i) => [lo + i, String(lo + i)]);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const YES = { true: 'Yes', false: 'No' };

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional',
    description: 'build an escape room of your own in 3D: choose what stands in it, what is locked, where the keys and clues are hidden and every word that is said, then play it. '
      + 'It checks that the room can be finished, and can mix a whole one for you',
    settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx, doc = mount.ownerDocument, win = doc.defaultView, rand = ctx.rand || Math.random;
    const now = () => (ctx.clock?.now ? ctx.clock.now() : Date.now());
    let shared = null, dead = false, d = null, kept = false, undo = [], typing = { f: '', at: -Infinity };
    let wall = 'north', picked = '', tab = 'things', near = 'wall', shown = false, adding = null;   // `adding`: the empty place being filled
    const mix = { locks: '4', level: 'easy' };
    let sure = 0, line = '';
    let root = null, picker = null, scene = null, pack = null, play = null, drawT = null, walk = null, unbind = null, sizes = null, checked = null;
    const q = (s) => root.querySelector(s);
    const store = () => shared || state;
    const row = () => { try { return store()?.get?.() || {}; } catch { return {}; } };
    const all = () => state?.get?.()?.detail === 'all';
    const piece = () => d.pieces.find((p) => p.id === picked) || null;

    // ---- keeping, and taking back -----------------------------------------------------------------------------------------
    function save() {
      kept = true;
      d.updated = Math.round(now());
      try { store()?.set?.({ [ROOM_PREFIX + d.id]: structuredClone(d) }); state?.set?.({ open: d.id }); } catch (err) { console.error('escape maker: save', err); }
    }
    /** Change the design: `fn` does it, what was before can be had back. `f`: what is being typed in, so a word is one step. */
    function change(fn, f = '') {
      if (!f || typing.f !== f || now() - typing.at > TYPE_MS) { undo.push(JSON.stringify(d)); if (undo.length > UNDO_MAX) undo.shift(); }
      typing = { f, at: now() };
      fn();
      d = D.readDesign(d);
      after(!f);
    }
    function after(form = true) {
      if (!piece()) { picked = ''; near = 'wall'; }
      checked = D.checkDesign(d);
      save();
      if (form) drawForm(); else drawTop();
      clearTimeout(drawT);
      drawT = setTimeout(() => { if (!dead && !play) drawRoom(); }, DRAW_MS);
    }
    function takeBack() {
      const was = undo.pop();
      if (!was) return;
      typing.f = '';
      d = D.readDesign(JSON.parse(was));
      line = 'Taken back.';
      after();
    }
    /** Another room on the bench. `keep`: it is new, and worth keeping as it is. */
    function open(next, keep = false) {
      d = next; undo = []; picked = ''; adding = null; near = 'wall'; typing.f = ''; sure = 0; kept = false;
      wall = d.pieces.find((p) => p.type === 'door').wall;
      checked = D.checkDesign(d);
      if (keep) save(); else if (row()[ROOM_PREFIX + d.id]) state?.set?.({ open: d.id });
      drawForm(); drawRoom();
    }

    // ---- the picture ----------------------------------------------------------------------------------------------------------
    /** A game that is only looked at: dealt the same each time, so nothing changes but what was changed. */
    function sample() {
      let s = 17;
      const go = startQuest(pack.room, () => { s = (s * 16807) % 2147483647; return s / 2147483648; });
      const to = near === 'lock' ? `l_${picked}` : near === 'in' ? `v_${picked}` : wall;
      if (!pack.room.views[to]) near = 'wall';
      go.view = near === 'wall' ? wall : to;
      for (const x of d.pieces) if (D.opens(x.type) && (shown || (near === 'in' && x.id === picked))) go.flags.push(`open_${x.id}`);
      return go;
    }
    function drawRoom() {
      clearTimeout(drawT); drawT = null;
      if (dead) return;
      pack = packOf(d);
      const go = sample(), stage = q('.em-stage');
      try {
        if (scene) scene.replace(pack.scene(go), pack.size);
        else if (stage.dataset.plain !== '1') {
          scene = createScene3d(q('canvas'), { root: pack.scene(go), room: pack.size, light: pack.lights(go), onLost: () => scene?.render(),
            onReady: () => { q('.em-wait').hidden = true; scene?.render(); lay(); }, onFail: noPicture });
          if (!scene) { noPicture('no WebGL 2'); return; }
          if (scene.ready()) q('.em-wait').hidden = true;
        }
      } catch (err) { noPicture(err); return; }
      if (scene) {
        scene.light(pack.lights(go));
        for (const [k, v] of Object.entries(pack.pose(go))) Object.assign(scene.node(k), v);
        scene.camera(pack.room.views[go.view]);
        scene.render();
      }
      lay();
    }
    /** No 3D here: the same buttons, as a plain list. */
    function noPicture(err) {
      console.error('escape maker: the 3D picture', err);
      scene?.destroy(); scene = null;
      q('.em-stage').dataset.plain = '1'; q('.em-wait').hidden = true; q('canvas').hidden = true;
      lay();
    }
    /** The buttons over the picture: each thing on this wall, and each empty place. */
    function lay() {
      const stage = q('.em-stage'), W = stage.clientWidth, H = stage.clientHeight, spots = q('.em-spots'), flat = wall === 'north' || wall === 'south';
      const place = (r) => {
        const w = Math.max(56, r.w), h = Math.max(56, r.h), x = Math.max(0, Math.min(W - w, r.x + r.w / 2 - w / 2)), y = Math.max(0, Math.min(H - h, r.y + r.h / 2 - h / 2));
        return ` style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px"`;
      };
      const html = near !== 'wall' ? '' : [0, 1, 2].map((slot) => {
        const p = d.pieces.find((x) => x.wall === wall && x.slot === slot), at = out({ wall, slot, nudge: 0, size: 100 }, [0, 1.05, 0.3]);
        const r = scene && ((p && scene.rectOf(p.id)) || scene.rectOf({ at, size: flat ? [1.3, 1.3, 0.3] : [0.3, 1.3, 1.3] }));
        const on = p ? p.id === picked : adding?.wall === wall && adding.slot === slot;
        return `<button type="button" class="em-spot" data-act="${p ? `pick:${p.id}` : `add:${slot}`}" data-empty="${p ? 0 : 1}"${pressed(on)}${r ? place(r) : ''}><span>${esc(p ? D.labelOf(p) : '+ Put something here')}</span></button>`;
      }).join('');
      if (spots.dataset.html !== html) { spots.innerHTML = html; spots.dataset.html = html; }
      drawTop();
    }

    // ---- the choices --------------------------------------------------------------------------------------------------------------
    const openers = (kinds) => d.pieces.filter((p) => D.opens(p.type) && kinds(p.lock.kind));
    const named = (ps) => ps.map((p) => [p.id, cap(D.theOf(p))]);
    function lockForm(p) {
      const L = p.lock, K = D.LOCKS[L.kind], parts = [];
      parts.push(`<h3>What keeps it shut</h3>${sel('lock.kind', 'The lock', Object.fromEntries(Object.entries(D.LOCKS).map(([k, v]) => [k, v.label])), L.kind)}`);
      if (L.kind === 'word') parts.push(txt('lock.answer', `The word (${K.len[0]} to ${K.len[1]} letters)`, L.answer, K.len[1]));
      else if (K.code) {
        const own = Array.isArray(L.answer);
        parts.push(sel('lock.length', K.order ? 'How many must be pressed' : 'How many', numbers(K.len[0], K.len[1]), L.length));
        parts.push(sel('lock.mode', 'The answer', { any: 'A new one each game', mine: 'One I choose' }, own ? 'mine' : 'any'));
        if (own) parts.push(`<div class="em-wheels">${L.answer.map((a, k) => sel(`lock.answer.${k}`, String(k + 1), K.faces.map((x, i) => [i, cap(x.replace(/^the /, ''))]), a)).join('')}</div>`);
      }
      if (L.kind === 'none') return parts.join('');
      const what = L.kind === 'key' ? 'key' : 'clue', given = d.pieces.filter((x) => x.holds.some((h) => h.for === p.id && h.kind === what));
      parts.push(given.length ? `<p class="em-soft">Its ${what} is with:</p><div class="em-row">${given.map((x) => btn(`pick:${x.id}`, cap(D.theOf(x)))).join('')}</div>`
        : `<p>There is no ${what} for it in the room yet.</p>${btn('help', `Put the ${what} somewhere for me`)}`);
      if (all()) {
        parts.push(area('lock.done', 'What is said when it opens', L.done, D.TEXT.say, D.TYPES[p.type].done));
        ['A small hint', 'A bigger hint', 'The answer'].forEach((l, i) => parts.push(area(`lock.hints.${i}`, l, L.hints[i], D.TEXT.hint, 'Left empty, one is written for you')));
      }
      return parts.join('');
    }
    function holdForm(p, h, i) {
      const f = `holds.${i}`, more = all(), others = (kinds) => [['', 'Choose…'], ...named(openers(kinds).filter((x) => x.id !== p.id))];
      const parts = [sel(`${f}.kind`, D.opens(p.type) ? `Thing ${i + 1}` : 'What', { key: 'A key', clue: 'A clue', note: 'Something to read', thing: 'Something to find and keep' }, h.kind)];
      if (h.kind === 'key') parts.push(sel(`${f}.for`, 'It opens', others((k) => k === 'key' || k === 'none'), h.for));
      if (h.kind === 'clue') {
        parts.push(sel(`${f}.for`, 'It is about', others((k) => k !== 'key'), h.for), sel(`${f}.how`, 'How it tells', D.HOWS, h.how));
        if (h.how === 'own') parts.push(area(`${f}.text`, 'Your words', h.text, D.TEXT.say, 'Three birds sat on a wall…'), '<p class="em-soft">{1} is the first part of the answer, {2} the second, and {all} is all of it. They change with the answer.</p>');
        else if (more) parts.push(sel(`${f}.tells`, 'It says what it is for', { true: 'Yes', false: 'No, that is part of the puzzle' }, h.tells));
      }
      if (h.kind === 'note') parts.push(txt(`${f}.title`, 'Its name in the notebook', h.title, D.TEXT.name, 'A letter'), area(`${f}.text`, 'What it says', h.text, D.TEXT.say));
      if (h.kind === 'key' || h.kind === 'thing') {
        if (more) parts.push(sel(`${f}.look`, 'It looks like', D.LOOKS, h.look));
        if (more || h.kind === 'thing') parts.push(txt(`${f}.name`, 'Called', h.name, D.TEXT.name, h.kind === 'key' ? D.keyOf(d, h.for).label : D.LOOKS[h.look]));
      }
      if (h.kind === 'thing' && more) parts.push(area(`${f}.say`, 'What it is', h.say, D.TEXT.say));
      return `<div class="em-hold">${parts.join('')}${btn(`drop:${i}`, 'Take this out')}</div>`;
    }
    function placeList(p) {
      return D.WALLS.flatMap((w) => ['left', 'middle', 'right'].map((s, i) => {
        const o = d.pieces.find((x) => x.wall === w && x.slot === i && x !== p);
        return [`${w}.${i}`, `${cap(w)} wall, ${s}${o ? ` (changes places with ${D.theOf(o)})` : ''}`];
      }));
    }
    function pieceForm(p) {
      const T = D.TYPES[p.type], parts = [`<h3>${esc(D.labelOf(p))}</h3>`], door = p.type === 'door';
      if (!door) parts.push(sel('type', 'What it is', D.TYPE_IDS.filter((t) => t !== 'door').map((t) => [t, D.TYPES[t].label]), p.type));
      parts.push(txt('name', 'Called', p.name, D.TEXT.name, T.label));
      if (all()) {
        parts.push(area('say', 'What is said when it is pressed', p.say, D.TEXT.say, T.say));
        if (T.finish) parts.push(sel('finish', 'Made of', [['', `${D.FINISHES[T.finish]} (as it comes)`], ...Object.entries(D.FINISHES)], p.finish));
        parts.push(`<div class="em-row">${btn('size:-10', 'Smaller')}${btn('size:10', 'Larger')}<span class="em-soft">${p.size}%</span></div>`
          + `<p></p><div class="em-row">${btn('nudge:-5', '◀ A little left')}${btn('nudge:5', 'A little right ▶')}<span class="em-soft">${p.nudge ? `${Math.abs(p.nudge)} cm ${p.nudge < 0 ? 'left' : 'right'}` : 'Not moved'}</span></div>`);
      }
      parts.push(sel('place', 'Where it stands', placeList(p), `${p.wall}.${p.slot}`));
      if (p.lock) parts.push(lockForm(p));
      if (D.roomIn(p.type)) {
        parts.push(`<h3>${D.opens(p.type) ? 'What is in it' : T.group === 'shows' ? 'What is on it' : 'What is hidden there'}</h3>`, ...p.holds.map((h, i) => holdForm(p, h, i)));
        if (p.holds.length < D.roomIn(p.type)) parts.push(`<div class="em-row">${p.holds.length ? '' : '<span class="em-soft">Nothing.</span>'}${btn('hold:clue', '+ A clue')}${btn('hold:key', '+ A key')}${btn('hold:thing', '+ Something else')}</div>`);
      }
      parts.push(`<p></p><div class="em-row">${door ? '' : btn('remove', 'Take it out of the room')}${btn('unpick', 'Done with this')}</div>`);
      return parts.join('');
    }
    const mixForm = () => `<div class="em-wheels">${sel('mix.locks', 'Locks', numbers(1, D.LOCKS_MAX), mix.locks)}${sel('mix.level', 'How hard', D.LEVELS, mix.level)}</div><p></p>${btn('mix', 'Mix me a room')}`;
    const GROUPS = [['opens', 'It opens, and can be locked'], ['shows', 'It shows something'], ['stands', 'It stands there, and can hide something']];
    function thingsForm() {
      if (adding) {
        return `<h3>What goes here?</h3>${GROUPS.map(([g, l]) => `<p class="em-soft">${l}</p><div class="em-row">${D.TYPE_IDS.filter((t) => t !== 'door' && D.TYPES[t].group === g)
          .map((t) => btn(`new:${t}`, cap(D.TYPES[t].label.replace(/^An? /, '')))).join('')}</div>`).join('')}<p></p>${btn('unpick', 'Never mind')}`;
      }
      const p = piece();
      if (p) return pieceForm(p);
      return `<h3>Build a room</h3><p>Press a thing in the picture to change it, or an empty place to put something there.</p>`
        + `<h3>In the room</h3><div class="em-row">${d.pieces.map((x) => btn(`pick:${x.id}`, D.labelOf(x))).join('')}</div><h3>Or have one made</h3><p>A whole room, made by chance. Change what you like in it.</p>${mixForm()}`;
    }
    function roomForm() {
      const L = d.look, R = D.ROOM_LOOKS;
      return `<h3>The room</h3>${txt('d.name', 'Its name', d.name, D.TEXT.name)}${area('d.story', 'The story at the start', d.story, D.TEXT.story, 'Left empty, a short one is written for you')}${area('d.ending', 'What is said at the end', d.ending, D.TEXT.story, 'You are out. Well done!')}`
        + `<h3>How it looks</h3>${sel('look.light', 'Light', R.light, L.light)}${sel('look.walls', 'Walls', R.walls, L.walls)}${sel('look.floor', 'Floor', R.floor, L.floor)}`
        + (all() ? sel('look.beams', 'Beams under the ceiling', YES, L.beams) + sel('look.panel', 'Wood on the lower wall', YES, L.panel) : '');
    }
    function checkForm() {
      const say = (x) => `<div class="em-hold"><p>${esc(x.say)}</p>${x.id ? btn(`pick:${x.id}`, 'Show me') : ''}</div>`, { ok, problems, advice } = checked;
      const steps = D.walk(d).order.filter((o) => o.do === 'open').map((o) => D.theOf(o.p));
      return `<h3>${ok ? 'This room can be finished' : 'This room cannot be finished yet'}</h3>${problems.map(say).join('')}${advice.length ? `<h3>Worth a look</h3>${advice.map(say).join('')}` : ''}`
        + (ok ? `<h3>One way through it</h3><p>${esc(cap(steps.join(', then ')))}.</p>` : '');
    }
    function roomsForm() {
      const list = savedRooms(row()), using = roomToPlay(row());
      return `<h3>Your rooms</h3>${list.length ? `<div class="em-row">${list.map((x) => btn(`open:${x.id}`, x.name, pressed(x.id === d.id))).join('')}</div>` : '<p>None are kept yet. A room is kept by itself once you change something in it.</p>'}`
        + `<h3>Start another</h3><div class="em-row">${btn('blank', 'An empty room')}${btn('copy', 'A copy of this one')}</div><p class="em-soft">Or one made by chance:</p>${mixForm()}`
        + `<h3>This room</h3><p class="em-soft">${using?.id === d.id ? 'The Escape room game opens this one when “One I made” is picked in its settings.' : 'To play it in the Escape room game, press “Use it in the game”, then pick “One I made” in that game’s settings.'}</p>`
        + `<div class="em-row">${btn('use', 'Use it in the game', checked.ok ? '' : ' disabled')}${btn('maker', 'Copy it to the Module Maker')}${btn('file', 'Save it as a file')}${btn('load', 'Open a file')}${btn('delete', sure > now() ? 'Press again to delete it' : 'Delete it')}</div><input type="file" accept=".json,application/json" data-file hidden>`;
    }
    const FORMS = { things: thingsForm, room: roomForm, check: checkForm, rooms: roomsForm };
    function drawForm() {
      const form = q('.em-form'), top = form.scrollTop, el = doc.activeElement, was = form.contains(el) ? { ...el.dataset } : null;
      form.innerHTML = FORMS[tab]();
      form.scrollTop = top;
      if (was?.f || was?.act) form.querySelector(was.f ? `[data-f="${was.f}"]` : `[data-act="${was.act}"]`)?.focus({ preventScroll: true });
      drawTop();
    }
    /** The rows that are always there: what can be tried, taken back, looked at. */
    function drawTop() {
      if (!checked) return;
      const n = checked.problems.length, p = piece(), here = p?.wall === wall, set = (el, html) => { if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } };
      set(q('.em-tabs'), [['things', 'Things'], ['room', 'The room'], ['check', n ? `Check (${n})` : 'Check ✓'], ['rooms', 'My rooms']].map(([k, l]) => btn(`tab:${k}`, l, pressed(tab === k))).join(''));
      set(q('.em-bar'), btn('play', '▶ Try it', checked.ok ? '' : ' disabled') + btn('undo', 'Undo', undo.length ? '' : ' disabled') + btn('detail', all() ? 'Fewer choices' : 'Show every choice'));
      const words = line || (checked.ok ? d.name : checked.problems[0].say);
      if (newWords(q('.em-news'), words)) q('.em-news').textContent = words;
      set(q('.em-look'), near !== 'wall' ? btn('near:wall', '◀ Step back') : btn('look:-1', '◀ Look left') + btn('look:1', 'Look right ▶') + btn('shown', shown ? 'Shut everything' : 'Open everything', pressed(shown))
        + (here && p.lock && p.lock.kind !== 'none' ? btn('near:lock', 'See its lock') : '') + (here && pack?.room.views[`v_${p.id}`] ? btn('near:in', D.opens(p.type) ? 'See inside it' : 'See it close') : ''));
    }

    // ---- what is pressed and typed ---------------------------------------------------------------------------------------------------
    const yes = (v) => v === true || v === 'true';
    function putLock(L, [b, c], v) {
      const K = D.LOCKS[L.kind], many = K.faces?.length || 0;
      if (b === 'kind') Object.assign(L, { kind: v, answer: 'any', length: undefined });
      else if (b === 'mode') L.answer = v === 'any' ? 'any' : Array.from({ length: L.length }, (_, k) => k % many);
      else if (b === 'length') {
        L.length = Number(v);
        if (!Array.isArray(L.answer)) return;
        L.answer = L.answer.slice(0, L.length);
        while (L.answer.length < L.length) L.answer.push(Math.max(0, Array.from({ length: many }, (_, x) => x).findIndex((x) => !L.answer.includes(x))));
      } else if (b === 'answer' && c !== undefined) {
        const n = Number(v), k = Number(c), o = K.order ? L.answer.indexOf(n) : -1;
        if (o >= 0) L.answer[o] = L.answer[k];                      // a button is pressed once: the two change places
        L.answer[k] = n;
      } else if (b === 'answer') { if (v.replace(/[^a-z]/gi, '').length >= K.len[0]) L.answer = v; }   // half typed: the old word stays
      else if (b === 'hints') L.hints[Number(c)] = v; else L[b] = v;
    }
    function putHold(p, [b, c], v) {
      const i = Number(b), h = p.holds[i];
      if (c === 'kind') { p.holds[i] = { kind: v, for: '' }; return; }
      h[c] = c === 'tells' ? yes(v) : v;
      // Something nothing kept shut gets the lock its new key or clue is for.
      const t = c === 'for' ? d.pieces.find((x) => x.id === v) : null;
      if (t?.lock?.kind === 'none') t.lock = { ...t.lock, kind: h.kind === 'key' ? 'key' : 'numbers' };
    }
    /** One choice, put where it belongs. `typed`: a letter at a time, so the choices are not drawn again under the person's hands. */
    function put(f, v, typed) {
      const [a, ...rest] = f.split('.'), p = piece();
      if (a === 'mix') { mix[rest[0]] = v; return; }
      line = '';
      change(() => {
        if (a === 'd') d[rest[0]] = v;
        else if (a === 'look') d.look[rest[0]] = rest[0] === 'beams' || rest[0] === 'panel' ? yes(v) : v;
        else if (!p) return;
        else if (a === 'place') {
          const [w, s] = v.split('.'), o = d.pieces.find((x) => x !== p && x.wall === w && x.slot === Number(s));
          if (o) { o.wall = p.wall; o.slot = p.slot; }
          p.wall = w; p.slot = Number(s); wall = w;
        } else if (a === 'type') { p.type = v; p.finish = ''; } else if (a === 'lock') putLock(p.lock, rest, v);
        else if (a === 'holds') putHold(p, rest, v); else p[a] = v;
      }, typed ? f : '');
    }
    const top = () => { q('.em-form').scrollTop = 0; };
    const DO = {
      tab(k) { tab = k; adding = null; drawForm(); top(); lay(); },
      pick(id) { const p = d.pieces.find((x) => x.id === id); if (!p) return; picked = id; adding = null; tab = 'things'; near = 'wall'; wall = p.wall; drawForm(); top(); drawRoom(); },
      unpick() { picked = ''; adding = null; near = 'wall'; drawForm(); top(); drawRoom(); },
      add(slot) { adding = { wall, slot: Number(slot) }; picked = ''; tab = 'things'; drawForm(); top(); lay(); },
      new(type) { const at = adding; if (!at) return; adding = null; change(() => { const p = D.newPiece(d.pieces, type, at); d.pieces.push(p); picked = p.id; }); top(); },
      remove() { change(() => { d.pieces = d.pieces.filter((x) => x.id !== picked); for (const x of d.pieces) x.holds = x.holds.filter((h) => h.for !== picked); }); line = 'Taken out. Undo puts it back.'; drawTop(); },
      hold(kind) {
        const p = piece(), wants = openers((k) => (kind === 'key' ? k === 'key' : !!D.LOCKS[k].code)).filter((x) => x.id !== p.id);
        const first = wants.find((x) => !d.pieces.some((y) => y.holds.some((h) => h.for === x.id && h.kind === kind))) || wants[0];
        change(() => p.holds.push({ kind, for: kind === 'thing' ? '' : first?.id || '' }));
      },
      drop(i) { change(() => piece().holds.splice(Number(i), 1)); },
      help() { let where = null; change(() => { where = D.helpOpen(d, picked, rand); }); line = where ? `Done. It is with ${D.theOf(where)}.` : 'There is no place left. Take something out first.'; drawTop(); },
      size(by) { change(() => { piece().size += Number(by); }); },
      nudge(by) { change(() => { piece().nudge += Number(by); }); },
      look(by) { wall = D.WALLS[(D.WALLS.indexOf(wall) + Number(by) + 4) % 4]; if (adding) { adding = null; drawForm(); } drawRoom(); },
      shown() { shown = !shown; drawRoom(); },
      near(k) { near = k; drawRoom(); },
      undo: takeBack,
      detail() { state?.set?.({ detail: all() ? 'simple' : 'all' }); drawForm(); },
      mix() { const old = kept || row()[ROOM_PREFIX + d.id]; open(D.mixDesign(rand, { locks: Number(mix.locks), level: mix.level, name: nextName('Mixed room') }), true); DO.tab('things'); line = old ? 'Here is a new room. The one before is still in My rooms.' : 'Here is a room. Try it, or change it.'; drawTop(); },
      blank() { open(D.readDesign({ ...D.blankDesign(rand), name: nextName('My escape room') })); DO.tab('things'); },
      copy() { open(D.readDesign({ ...structuredClone(d), id: D.newId(rand), name: `${d.name.slice(0, D.TEXT.name - 7)} (copy)` }), true); line = 'This is the copy.'; drawTop(); },
      open(id) { const x = savedRooms(row()).find((r) => r.id === id); if (x) open(x); },
      /** Building goes on there (row 2.878): walk about in it, add rooms, and wire things together. The one here stays as it is. */
      maker() { save(); store()?.flush?.(); buildYourOwn('bring', { bus, source: TYPE, backTo: TITLE, room: structuredClone(d), goTo: ctx.navigate || ((url) => { win.location.href = url; }) }); line = 'Copied. This one stays here too.'; drawTop(); },
      use() { save(); store()?.set?.({ play: d.id }); drawForm(); line = 'The Escape room game will open this one.'; drawTop(); },
      delete() {
        if (sure <= now()) { sure = now() + DELETE_MS; drawForm(); return; }
        const id = d.id;
        store()?.set?.({ [ROOM_PREFIX + id]: null });
        open(savedRooms(row()).find((x) => x.id !== id) || D.blankDesign(rand)); line = 'Deleted.'; drawTop();
      },
      file() {
        const url = win.URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' }));
        const a = Object.assign(doc.createElement('a'), { href: url, download: `${d.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'escape room'}.json` });
        a.click(); setTimeout(() => win.URL.revokeObjectURL(url), 10000);        // ten seconds: long after the browser has taken it
      },
      load() { q('[data-file]').click(); },
      choose(f) {
        const b = q(`[data-act="choose:${f}"]`), shut = () => { picker = null; };
        if (!b || picker) return;
        picker = openChoiceDialog({ title: b.dataset.title, value: b.dataset.value, options: JSON.parse(b.dataset.list).map(([value, label]) => ({ value: String(value), label: String(label) })),
          onCancel: shut, onPick: (v) => { shut(); if (dead) return; put(f, v, false); if (f.startsWith('mix.')) drawForm(); } });
      },
      play: start, leave: stop,
    };
    function nextName(base) {
      const taken = new Set(savedRooms(row()).map((x) => x.name));
      let n = 1;
      while (taken.has(n > 1 ? `${base} ${n}` : base)) n += 1;
      return n > 1 ? `${base} ${n}` : base;
    }
    async function loadFile(file) {
      let x = null;
      try { x = D.readDesign(JSON.parse(await file.text())); } catch { /* said below */ }
      if (dead) return;
      if (!x) { line = 'That file is not an escape room from here.'; drawTop(); return; }
      if (row()[ROOM_PREFIX + x.id]) { x.id = D.newId(rand); x.name = nextName(x.name); }      // not over one that is here
      open(x, true); line = 'Opened.'; drawTop();
    }

    // ---- trying it ---------------------------------------------------------------------------------------------------------------------
    function start() {
      if (!checked.ok || play) return;
      q('.em-page').hidden = true; q('.em-play').hidden = false;
      const still = () => ctx.reducedMotion ?? !!win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      play = createPlay3d({ mount: q('.em-game'), pack: packOf(d), rand, options: () => ({ still: still(), names: 'pointed' }) });
      q('.em-line').textContent = play.line();
      rewalk();
    }
    function stop() {
      if (!play) return;
      play.destroy(); play = null;
      q('.em-page').hidden = false; q('.em-play').hidden = true;
      rewalk(); drawRoom();
    }
    function rewalk() {
      unbind?.(); walk?.destroy();
      walk = createControlWalk(q(play ? '.em-play' : '.em-page'), { selector: 'button:not(:disabled)' });
      // An open list gets the presses: it lies over the page.
      unbind = bindWalk(bus, TYPE, { next: () => (picker || walk).next(), prev: () => (picker || walk).prev(), select: () => (picker || walk).select() });
    }
    function onClick(e) {
      const b = e.target.closest('[data-act],[data-q]'), act = b?.dataset.act;
      if (play && !act) {
        if (b) play.press(b.dataset.q); else if (play.over()) play.press('again'); else return;
        q('.em-line').textContent = play.line();
        return;
      }
      if (!act) return;
      const [word, arg] = act.split(/:(.*)/s);
      if (word !== 'delete') sure = 0;
      line = '';
      DO[word]?.(arg);
    }
    function onKey(e) {
      if (e.key === 'Escape' && play) { if (play.back()) q('.em-line').textContent = play.line(); else stop(); e.stopPropagation(); }
      if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && !play && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); takeBack(); }
    }
    const typed = (e) => { const el = e.target; if (el.dataset?.f) put(el.dataset.f, el.value, true); };
    const gotFile = (e) => { const el = e.target; if (el.dataset?.file !== undefined && el.files?.[0]) loadFile(el.files[0]); };

    return {
      __probe: () => ({ d, picked, wall, near, tab, play, checked, undo: undo.length, scene, line, kept, pack }),
      init() {
        if (!doc.getElementById(STYLE_ID)) doc.head.append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS }));
        try { shared = ctx.makeState?.(SHARED_KEY) || null; } catch { shared = null; }
        mount.innerHTML = `<div class="em" aria-label="${TITLE}"><div class="em-page"><div class="em-left"><div class="em-row"><div class="em-row em-bar"></div><p class="em-say em-news" role="status"></p></div>`
          + '<div class="em-stage"><canvas aria-hidden="true"></canvas><p class="em-wait">' + waitWords() + '</p><div class="em-spots"></div></div><div class="em-row em-look"></div></div>'
          + `<div class="em-side"><div class="em-row em-tabs"></div><div class="em-form"></div></div></div><div class="em-play" hidden><div class="em-row">${btn('leave', '◀ Back to building')}</div><div class="em-game"></div><p class="em-say em-line" role="status"></p></div></div>`;
        root = mount.firstElementChild;
        root.addEventListener('click', onClick); root.addEventListener('keydown', onKey);
        root.addEventListener('input', typed); root.addEventListener('change', gotFile);
        const list = savedRooms(row()), last = state?.get?.()?.open;
        // A first look is a small room that works, not an empty one: there is something to press, and it can be tried at once.
        open(list.find((x) => x.id === last) || list[0] || D.mixDesign(rand, { locks: 3, level: 'easy', name: 'My escape room' }));
        rewalk();
        let seen = all(), had = list.length;
        const again = () => {
          if (dead) return;
          const rooms = savedRooms(row());
          // The rooms came after the page did (a slow line): the last one is opened, unless something was already changed here.
          if (rooms.length && !had && !kept) open(rooms.find((x) => x.id === state?.get?.()?.open) || rooms[0]);
          had = rooms.length;
          if (all() !== seen) { seen = all(); drawForm(); }
        };
        state?.subscribe?.(again); shared?.subscribe?.(again);
        sizes = win.ResizeObserver ? new win.ResizeObserver(() => { if (!dead && !play && scene) { scene.render(); lay(); } }) : null;
        sizes?.observe(q('.em-stage'));
      },
      onShow() { if (!play) drawRoom(); },
      destroy() {
        dead = true;
        picker?.close(); picker = null;
        clearTimeout(drawT); sizes?.disconnect(); play?.destroy(); scene?.destroy(); unbind?.(); walk?.destroy();
        mount.innerHTML = '';
      },
    };
  },
);
