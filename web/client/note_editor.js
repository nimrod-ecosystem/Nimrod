// note_editor.js - NOTES ON A GRID: ONE EDITOR WITH TWO VIEWS (row 2.876). Mike, 2026-12-28: the step sequencer and the piano roll should be
// "the same editor in different views".
//
//   STEPS       a few rows that sound good together. A press puts a note in, another takes it out. For a beat: the drums.
//   PIANO ROLL  every key of the piano, each note as long as it lasts. A press on a note chooses it; a drag to the right makes it longer.
// THE NOTES ARE THE SAME ONES, a phrase of phrases.js, so changing the view changes nothing else. Another view would be another `rowsOf`.
//
// NOTHING NEEDS A DRAG. Longer, Higher, Later, and the rest are buttons for the chosen note, so a switch, a keyboard, and somebody who cannot
// see the grid can do all of it. Each cell says its note and its place, the arrow keys go from one to the next, and every press is said.
//
//   const ed = createNoteEditor({ mount, phrase, band, btn, words, tell, sound, ready, go, rest, keep });
//   ed.press(act)     the buttons' own names, for whoever hears the clicks (a panel has one listener for everything on it)
// `keep(phrase)` is called after each change and gives the phrase back as it was kept, with its id. The sound goes through `band` (band.js).
//
// NUMBERS, ARGUED:
//   A STEP IS A QUARTER OF A BEAT, sixteen to a bar, as on the drum machines people know. A note between two steps is shown on the one before
//     it and stays where it is until somebody moves it.
//   THE STEPS OF A TUNE ARE FIVE NOTES TO THE OCTAVE, which go with any chord here (music_schema.js). FOR: nothing in it sounds wrong. AGAINST:
//     two notes of the scale are missing, and they are in the other view.
//   ONE BAR IS SHOWN AT A TIME, half of one under NARROW pixels: sixteen across a phone would be too small for a finger.

import { PHRASES } from './phrases.js';
import { HITS, noteName } from './drum_kits.js';
import { esc } from './esc.js';

export const STEP = 0.25;                // beats
export const BAR = 4;
export const NARROW = 620;
export const BARS = Object.freeze([1, 2, 4]);
export const VIEWS = Object.freeze({ steps: 'Steps', roll: 'Piano roll' });
const LEVEL_BY = 0.2; const UNDO_MAX = 50;
const FIVE = { major: [0, 2, 4, 7, 9], minor: [0, 3, 5, 7, 10] };
const LOW = { bass: 36, chords: 48, bells: 72 };          // the home note each column starts from; the rest at middle C
const FIRST_HITS = ['kick', 'snare', 'hat', 'steam0', 'oil0', 'bottle1', 'pipe0', 'chain0'];

/** A phrase with nothing in it yet. */
export const emptyPhrase = (role, name) => ({ id: 'new', name, role, beats: BAR, key: 60, mode: 'major', meter: '4/4', notes: [], ...(PHRASES[role]?.[0].sound ? { sound: PHRASES[role][0].sound } : {}) });
export const isDrums = (p) => p.role === 'beat';
const nameOf = (r) => (r.hit ? HITS[r.hit] || r.hit : noteName(r.midi));
const isRow = (r, n) => (r.hit ? n.hit === r.hit : n.midi === r.midi);

/** The rows of a view, top first: [{ hit } | { midi }]. Every note in the phrase has one. PURE. */
export function rowsOf(phrase, view) {
  if (isDrums(phrase)) {
    const used = phrase.notes.map((n) => n.hit).filter(Boolean);
    return [...new Set([...(view === 'roll' ? Object.keys(HITS) : FIRST_HITS), ...used])].map((hit) => ({ hit }));
  }
  const used = phrase.notes.map((n) => n.midi).filter((m) => m != null); const low = LOW[phrase.role] || 60;
  const rows = view === 'roll'
    ? (() => { const a = Math.max(0, Math.min(low, ...used) - 1), b = Math.min(127, Math.max(low + 24, ...used) + 1); return Array.from({ length: b - a + 1 }, (_, i) => a + i); })()
    : [...[0, 12].flatMap((o) => (FIVE[phrase.mode] || FIVE.major).map((x) => low + o + x)), low + 24, ...used];
  return [...new Set(rows)].sort((a, b) => b - a).map((midi) => ({ midi }));
}
/** The note a cell is part of: one that starts there, or else one that is still sounding there. PURE. */
export function noteAt(phrase, row, col) {
  const at = col * STEP; let on = null;
  for (const n of phrase.notes) {
    if (!isRow(row, n)) continue;
    if (n.at >= at && n.at < at + STEP) return { note: n, head: true };
    if (n.midi != null && n.at < at && n.at + n.long > at + STEP * 0.05) on = { note: n, head: false };
  }
  return on;
}
/** The phrase made `bars` long: what is there comes again to fill it, or is cut to fit. PURE. */
export function withBars(phrase, bars) {
  const beats = bars * BAR; const notes = [];
  for (let k = 0; k * phrase.beats < beats; k += 1) for (const n of phrase.notes) { const at = n.at + k * phrase.beats; if (at < beats) notes.push({ ...n, at }); }
  return { ...phrase, beats, notes };
}
/** "beat 2 and a half". PURE. */
export function sayStep(col) {
  const beat = Math.floor((col * STEP) % BAR) + 1; const bar = Math.floor((col * STEP) / BAR) + 1;
  return `${bar > 1 ? `bar ${bar}, ` : ''}beat ${beat}${['', ' and a quarter', ' and a half', ' and three quarters'][col % 4]}`;
}

const STYLE_ID = 'note-editor-style';
const CSS = `
.ne{display:flex;flex-direction:column;gap:.5rem;padding:.6rem;border:2px solid var(--see-line,var(--border, currentColor));border-radius:.6rem}
.ne h4{margin:0;font-size:1.05rem;color:var(--text-strong, var(--text))}
.ne-grid{display:flex;flex-direction:column;gap:2px;max-height:min(60vh,34rem);overflow:auto;padding:4px}
.ne-line{display:grid;grid-template-columns:var(--ne-label,5.2rem) repeat(var(--ne-n),minmax(0,1fr));gap:2px;align-items:stretch;border-radius:.3rem}
.ne-line>span{font-size:.8rem;align-self:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ne-cell{min-height:2.2rem;padding:0;border:1px solid var(--see-line,var(--border, currentColor));border-radius:.25rem;background:var(--see-btn,var(--surface));color:var(--text);cursor:pointer;touch-action:pan-y}
.ne.is-roll .ne-cell{min-height:1.7rem}
.ne-cell.is-beat{border-left-width:4px}
.ne-cell.is-on{background:var(--text-strong, currentColor)}
.ne-cell.is-tail{background:var(--text-strong, currentColor);opacity:.65;border-left-color:transparent}
.ne-cell.is-chosen{outline:4px solid var(--focus, currentColor);outline-offset:-1px}
.ne-cell:focus-visible{outline:4px solid var(--focus, currentColor);outline-offset:1px}
`;

export function createNoteEditor({ mount, phrase, band, btn, words, tell = () => {}, sound = () => null, ready = () => {}, go = () => band.play(), rest = () => {}, keep = (p) => p, level = 0.7 }) {
  const doc = mount.ownerDocument;
  let now = { ...phrase, notes: phrase.notes.map((n) => ({ ...n })) };
  let view = 'steps'; let chosen = null; let page = 0; let across = BAR / STEP; let long = STEP; let undo = [];
  let loop = null; let dead = false; let drag = null; let swallow = false; let spot = '0:0';
  if (!doc.getElementById(STYLE_ID)) { const el = doc.createElement('style'); el.id = STYLE_ID; el.textContent = CSS; doc.head.append(el); }
  mount.innerHTML = '<div class="ne" role="group" aria-label="The notes"><div data-ne-top style="display:contents"></div><div class="ne-grid" data-ne-grid></div><div data-ne-tools style="display:contents"></div></div>';
  const box = mount.firstElementChild; const grid = box.querySelector('[data-ne-grid]');
  const playing = () => !!loop && loop.state() !== 'over';
  const cols = () => Math.round(now.beats / STEP); const pages = () => Math.ceil(cols() / across);
  const say = (n) => `${nameOf(n)}, ${sayStep(Math.floor(n.at / STEP + 1e-6))}`;

  function measure() { const n = (mount.clientWidth || 999) < NARROW ? 8 : 16; if (n === across) return false; page = Math.floor((page * across) / n); across = n; return true; }
  function draw() {
    if (dead) return;
    measure(); page = Math.max(0, Math.min(pages() - 1, page));
    const had = box.contains(doc.activeElement) ? doc.activeElement.dataset.walkKey : null;
    const row = (label, html) => `<div class="cl-row" data-walk-section role="group" aria-label="${label}">${html}</div>`;
    const pick = (act, label, on) => btn(act, label, ` aria-pressed="${on}"`);
    const roles = Object.entries(words).filter(([k]) => !now.notes.length || (k === 'beat') === isDrums(now));
    box.classList.toggle('is-roll', view === 'roll');
    box.querySelector('[data-ne-top]').innerHTML = `<h4>${esc(now.name)}</h4>`
      + row('Play and view', `${btn('hearnotes', playing() ? 'Stop' : 'Play it')}${Object.entries(VIEWS).map(([k, v]) => pick(`view:${k}`, v, view === k)).join('')}${btn('undonote', 'Undo', undo.length ? '' : ' disabled')}`)
      + row('How long', `${BARS.map((n) => pick(`bars:${n}`, `${n} bar${n > 1 ? 's' : ''}`, now.beats === n * BAR)).join('')}`
        + (pages() > 1 ? `${btn('pageback', 'Back', page ? '' : ' disabled')}<span>Part ${page + 1} of ${pages()}</span>${btn('pageon', 'On', page < pages() - 1 ? '' : ' disabled')}` : ''))
      + row('Which column', roles.map(([k, v]) => pick(`role:${k}`, v, now.role === k)).join(''));
    const rows = rowsOf(now, view); const from = page * across; const top = grid.scrollTop; const fresh = !grid.firstChild;
    if (!rows.some((r) => spot.startsWith(`${r.hit || r.midi}:`)) || !(Number(spot.split(':')[1]) >= from && Number(spot.split(':')[1]) < from + across)) spot = `${rows[0].hit || rows[0].midi}:${from}`;
    grid.style.setProperty('--ne-n', across); grid.style.setProperty('--ne-label', across === 8 ? '3.4rem' : '5.2rem');       // on a phone the cells need the room more
    grid.innerHTML = rows.map((r) => {
      const id = r.hit || r.midi;
      return `<div class="ne-line" data-walk-section role="group" aria-label="${esc(nameOf(r))}"><span aria-hidden="true">${esc(nameOf(r))}</span>${Array.from({ length: across }, (_, i) => {
        const col = from + i; const x = noteAt(now, r, col); const cls = `ne-cell${col % 4 === 0 ? ' is-beat' : ''}${x ? (x.head ? ' is-on' : ' is-tail') : ''}${x && x.note === chosen ? ' is-chosen' : ''}`;
        return `<button type="button" class="${cls}" data-act="cell:${id}:${col}" data-walk-key="cell:${id}:${col}" tabindex="${spot === `${id}:${col}` ? 0 : -1}" aria-pressed="${!!x}" aria-label="${esc(nameOf(r))}, ${sayStep(col)}${x && !x.head ? ', still sounding' : ''}"></button>`;
      }).join('')}</div>`;
    }).join('');
    if (fresh) grid.querySelector('.is-on')?.scrollIntoView?.({ block: 'center' }); else grid.scrollTop = top;
    box.querySelector('[data-ne-tools]').innerHTML = chosen ? row('The chosen note', `<span>${esc(say(chosen))}</span>${isDrums(now) ? '' : btn('longer', 'Longer') + btn('shorter', 'Shorter')}${btn('up', 'Up')}${btn('down', 'Down')}`
      + `${btn('earlier', 'Earlier')}${btn('later', 'Later')}${btn('louder', 'Louder')}${btn('softer', 'Quieter')}${btn('takeout', 'Take it out')}`) : '';
    if (had) (box.querySelector(`[data-walk-key="${doc.defaultView.CSS.escape(had)}"]`) || box.querySelector('[data-act="hearnotes"]'))?.focus({ preventScroll: true });
  }

  function save() { const kept = keep({ ...now }); if (kept?.id) now = { ...now, id: kept.id }; }
  /** Every change comes through here: heard at once if it is playing, kept, and Undo has the one before. */
  function change(next, { pick = chosen, kept = true, back = true } = {}) {
    if (back) undo = [...undo, now].slice(-UNDO_MAX);
    now = { ...next, id: now.id }; if (back && now.notes !== undo.at(-1)?.notes) delete now.chords;       // other notes may be other chords, and it must not say what is not so
    chosen = now.notes.includes(pick) ? pick : null;
    if (playing()) { if (!now.notes.length) stop(); else loop.phrase(now); }
    if (kept) save();
    draw();
  }
  const swap = (a, b) => ({ ...now, notes: now.notes.map((n) => (n === a ? b : n)) });
  function hear(n) {
    if (playing()) return;                                 // it is heard when it comes round
    band.loop({ phrase: { id: 'one', beats: 1, key: now.key, mode: now.mode, notes: [{ ...n, at: 0, ...(n.midi != null ? { long: Math.min(n.long, 1) } : {}) }] }, sound: sound(now.role) || now.sound || null, level, at: 'now', once: true, anyway: true, name: now.role });
    if (!band.state().playing) go();
  }
  function cell(id, col, { kept = true } = {}) {
    const row = isDrums(now) ? { hit: id } : { midi: Number(id) }; spot = `${id}:${col}`;
    const x = noteAt(now, row, col);
    if (x && (view === 'roll' || !x.head)) { chosen = x.note; draw(); hear(x.note); tell(`${say(x.note)}: chosen.`); return true; }
    if (x) { change({ ...now, notes: now.notes.filter((n) => n !== x.note) }, { pick: null, kept }); tell(`${say(x.note)}: out.`); return true; }
    const n = { ...row, at: col * STEP, level: 0.8, ...(row.hit ? {} : { long: Math.min(long, now.beats - col * STEP) }) };
    change({ ...now, notes: [...now.notes, n] }, { pick: n, kept }); hear(n); tell(`${say(n)}.`);
    return true;
  }
  function tool(act) {
    const n = chosen; if (!n) return false;
    if (act === 'takeout') { change({ ...now, notes: now.notes.filter((x) => x !== n) }, { pick: null }); tell(`${say(n)}: out.`); return true; }
    const to = { ...n };
    if (act === 'longer' || act === 'shorter') { if (n.midi == null) return false; to.long = Math.round((n.long + (act === 'longer' ? STEP : -STEP)) * 100) / 100; if (to.long < STEP / 2 || n.at + to.long > now.beats + 0.01) return end(); long = to.long; }
    if (act === 'earlier' || act === 'later') { to.at = n.at + (act === 'later' ? STEP : -STEP); if (to.at < 0 || to.at >= now.beats) return end(); page = Math.floor(to.at / STEP / across); }
    if (act === 'louder' || act === 'softer') { to.level = Math.round((n.level + (act === 'louder' ? LEVEL_BY : -LEVEL_BY)) * 10) / 10; if (to.level < LEVEL_BY / 2 || to.level > 1) return end(); }
    if (act === 'up' || act === 'down') { const rows = rowsOf(now, view); const r = rows[rows.findIndex((x) => isRow(x, n)) + (act === 'up' ? -1 : 1)]; if (!r) return end(); Object.assign(to, r); }
    change(swap(n, to), { pick: to }); hear(to);
    tell(act === 'louder' || act === 'softer' ? `${Math.round(to.level * 100)}%.` : act === 'longer' || act === 'shorter' ? `${to.long} beats.` : `${say(to)}.`);
    return true;
  }
  function end() { tell('That is as far as it goes.'); return false; }
  function stop() { loop?.stop('now'); loop = null; }
  function press(act) {
    if (dead) return false;
    const [verb, a, b] = act.split(':');
    if (verb === 'cell') return cell(a, Number(b));
    if (act === 'hearnotes') {
      if (playing()) { stop(); rest(); draw(); tell('Stopped.'); return true; }
      if (!now.notes.length) { tell('Put a note in first.'); return false; }
      ready(); loop = band.loop({ phrase: now, sound: sound(now.role), level, step: false, anyway: true, name: now.role });
      if (!loop || !go()) { stop(); draw(); return false; }
      draw(); tell(`${now.name}, round and round.`); return true;
    }
    if (verb === 'view' && VIEWS[a]) { view = a; draw(); tell(`${VIEWS[a]}.`); return true; }
    if (act === 'undonote') { const was = undo.pop(); if (!was) return false; change(was, { pick: null, back: false }); tell('Taken back.'); return true; }
    if (verb === 'bars') { const n = Number(a); if (!BARS.includes(n) || n * BAR === now.beats) return false; change(withBars(now, n), { pick: null }); tell(`${n} bar${n > 1 ? 's' : ''}.`); return true; }
    if (act === 'pageback' || act === 'pageon') { page += act === 'pageon' ? 1 : -1; draw(); tell(`Part ${page + 1} of ${pages()}.`); return true; }
    if (verb === 'role' && words[a]) { if (now.notes.length && (a === 'beat') !== isDrums(now)) return false; change({ ...now, role: a, sound: emptyPhrase(a, '').sound }, { kept: now.notes.length > 0 }); tell(`${words[a]}.`); return true; }
    return tool(act);
  }

  // A drag in the piano roll. The press itself is made here, so the click that follows it is not a second one.
  const cellOf = (e) => { const el = doc.elementFromPoint?.(e.clientX, e.clientY)?.closest?.('.ne-cell'); return el && grid.contains(el) ? el.dataset.act.split(':') : null; };
  const offs = []; const listen = (el, what, fn, o) => { el.addEventListener(what, fn, o); offs.push(() => el.removeEventListener(what, fn, o)); };
  listen(grid, 'pointerdown', (e) => {
    swallow = false;
    const el = e.target.closest?.('.ne-cell');
    if (!el || view !== 'roll' || e.button > 0) return;
    const [, id, col] = el.dataset.act.split(':'); const before = now; const had = undo;
    try { grid.setPointerCapture(e.pointerId); } catch { /* a pretend press */ }
    swallow = true; cell(id, Number(col), { kept: false });
    drag = { id, before, had, by: e.pointerId };
  });
  listen(grid, 'pointermove', (e) => {
    if (!drag || drag.by !== e.pointerId || !chosen || chosen.midi == null) return;
    const c = cellOf(e); if (!c || c[1] !== drag.id) return;
    const to = (Number(c[2]) + 1) * STEP - chosen.at; if (to < STEP / 2 || Math.abs(to - chosen.long) < STEP / 2) return;
    const n = { ...chosen, long: to }; long = to; change(swap(chosen, n), { pick: n, kept: false, back: false });
  });
  listen(grid, 'pointerup', (e) => { if (!drag || drag.by !== e.pointerId) return; const was = drag; drag = null; if (now === was.before) return; undo = [...was.had, was.before].slice(-UNDO_MAX); save(); draw(); });
  listen(grid, 'pointercancel', (e) => { if (!drag || drag.by !== e.pointerId) return; now = drag.before; undo = drag.had; drag = null; chosen = null; draw(); });      // it was a scroll
  listen(grid, 'click', (e) => { if (swallow && e.isTrusted && e.detail > 0) { swallow = false; e.stopPropagation(); } }, true);
  listen(grid, 'keydown', (e) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key]; const el = e.target.closest?.('.ne-cell');
    if (!step || !el || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault(); e.stopPropagation();
    const [, id, c] = el.dataset.act.split(':'); const rows = rowsOf(now, view).map((r) => String(r.hit || r.midi));
    const r = rows[Math.max(0, Math.min(rows.length - 1, rows.indexOf(id) + step[0]))]; const col = Math.max(0, Math.min(cols() - 1, Number(c) + step[1]));
    spot = `${r}:${col}`; const p = Math.floor(col / across);
    if (p !== page) { page = p; draw(); } else for (const x of grid.querySelectorAll('[tabindex="0"]')) x.tabIndex = -1;       // one way in, wherever a finger had put it
    const to = grid.querySelector(`[data-act="cell:${spot}"]`); if (to) { to.tabIndex = 0; to.focus(); }
  });
  let sized = null;
  try { sized = new doc.defaultView.ResizeObserver(() => { if (!drag && measure()) draw(); }); sized.observe(mount); } catch { /* it keeps its first size */ }
  draw();

  return {
    press, stop, playing, id: () => now.id, renamed: (id, name) => { if (id === now.id) { now = { ...now, name }; draw(); } },
    probe: () => ({ view, page, across, phrase: now, chosen, playing: playing(), undo: undo.length }),
    destroy() { if (dead) return; stop(); dead = true; sized?.disconnect(); for (const off of offs) off(); mount.innerHTML = ''; },
  };
}
