// maker_timeline_view.js — THE LINE OF TIME, as a pane of the Module Maker (row 2.878, beta). What a line is, and why a quarter of a second: maker_timeline.js.
//
// A drawn line for a finger or a mouse, and a button for each thing it does, so one switch can do all of it: the drawing is hidden from the walk and from a
// screen reader. The moment being looked at is the project's (`seen`), so the picture beside this shows it.
import { escapeHtml as esc } from './card_face.js';
import { FLASH_LIMIT_WCAG } from './flash_limit.js';
import { putKey, dropKey, trackOf, valueAt, moment, makeLong, secondsWords, flashesFast, NEW_LONG, LONG_MOST, TICK } from './maker_timeline.js';

const STYLE_ID = 'maker-line-style';
const CSS = `
.ml-strip{position:relative;height:48px;margin:4px 0 8px;border:1px solid var(--border);border-radius:8px;cursor:pointer;touch-action:pan-y;overflow:hidden}
.ml-strip svg{position:absolute;inset:6px 0;width:100%;height:36px}.ml-strip polyline{fill:none;stroke:var(--link);stroke-width:2;vector-effect:non-scaling-stroke}
.ml-strip i{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:var(--link)}
.ml-strip b{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:var(--text)}`;
const round = (v) => Math.round(v * 100) / 100;
/** One press of + or -: what makes a change that can be seen, for a color or a turn, a light, the hour, and meters. Guesses. */
const stepOf = ([lo, hi]) => (hi - lo >= 100 ? 15 : hi - lo <= 1 ? 0.1 : hi - lo === 24 ? 1 : 0.25);
const within = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
/** What a number is without the line: as the place has it, or as it comes. Pure. */
export function plainly(place, end, port) {
  const r = place.rooms[end.room], t = end.part.thing ? r.things.find((x) => x.id === end.part.thing) : r, v = t?.[port.id];
  return within(Number.isFinite(v) ? v : port.id === 'brightness' || port.id === 'size' ? 1 : 0, port.range);
}

/** What somebody making a line is told of how it plays here: [sentences]. `pace`: maker_project.js's. Pure. */
export function paceWords(line, { held, limit, slow }) {
  const say = [];
  if (held) say.push('This device asks for less motion, so here each number changes at its moment, with no sliding in between.');
  if (slow > 1.005) say.push(`Lights or colors here change so fast that they flash. Fast flashing can set off a seizure in some people, so this screen plays the line slower: it takes ${secondsWords(Math.ceil(line.long * slow * 10) / 10)}, not ${secondsWords(line.long)}. Put the moments farther apart to play it as fast as you made it.`);
  // Nobody set a limit here, or a looser one, so it is not slowed (flash_limit.js): the guideline is said, because whoever is sent this may be sensitive to it.
  if (flashesFast(line, { held, limit })) say.push(`Careful: lights or colors here can flash more than ${FLASH_LIMIT_WCAG} times in a second, and that can set off a seizure in some people. Put the moments farther apart. A screen with a flash limit plays it slower.`);
  return say;
}

/** `btn(act, label, more)` makes a button, as everywhere in the Module Maker. */
export function mountLine(el, project, { btn, stopFirst }) {
  const doc = el.ownerDocument;
  if (!doc.getElementById(STYLE_ID)) doc.head.append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS }));
  let at = 0, chosen = null, was = '', held = null;
  const line = () => project.get().line || null, long = () => line()?.long || NEW_LONG;
  const same = (a, b) => !!a && !!b && a.instance === b.instance && a.port === b.port;
  /** What a track ends on now: { end, port, words }. No `port` when it is gone. */
  function about(to) {
    const end = project.ends().find((e) => e.id === to.instance), port = end?.takes.find((p) => p.id === to.port && p.class === 'continuous');
    return { end, port, words: port ? `${end.name}: ${port.label}` : 'Something that is gone' };
  }
  const mine = () => { const all = line()?.tracks || []; return all.find((t) => same(t.to, chosen)) || all[0] || null; };
  const keep = (next) => project.change({ line: next || undefined });
  const see = (s) => { at = moment(s, long()); project.seeAt(at); };

  function strip(t, port) {
    const [lo, hi] = port?.range || [0, 1], x = (s) => (s / long()) * 100, y = (v) => 100 - ((within(v, [lo, hi]) - lo) / (hi - lo)) * 100;
    const keys = t.keys.filter(([s]) => s <= long()), pts = [[0, valueAt(t.keys, 0)], ...keys, [long(), valueAt(t.keys, long())]];
    return `<div class="ml-strip" data-strip aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${pts.map(([s, v]) => `${round(x(s))},${round(y(v))}`).join(' ')}"/></svg>${
      keys.map(([s, v]) => `<i style="left:${round(x(s))}%;top:${round(6 + y(v) * 0.36)}px"></i>`).join('')}<b style="left:${round(x(at))}%"></b></div>`;
  }
  const number = (key, label, v, step, min, max, by = step) => `<div class="mk-num"><span>${esc(label)}</span>${btn(`${key}:${-by}`, '−', ` aria-label="${esc(label)}: less"`)}<input type="number" inputmode="decimal" data-line="${key}" min="${min}" max="${max}" step="${step}" value="${round(v)}" aria-label="${esc(label)}">${btn(`${key}:${by}`, '+', ` aria-label="${esc(label)}: more"`)}</div>`;

  function html() {
    const l = line(), t = mine(), seen = project.seen() !== null;
    const e = project.ends().find((x) => x.id === project.picked()), free = (e?.takes || []).filter((p) => p.class === 'continuous' && !trackOf(l, { instance: e.id, port: p.id }));
    let out = '<h2>Over time</h2><p>Numbers here change by themselves once somebody presses Play: a lamp that fades, or a wall that changes color.</p>';
    if (l) {
      out += number('at', 'The moment, in seconds', at, TICK, 0, long(), 1)
        + (seen ? `<p role="status">The picture shows ${secondsWords(at)}.</p><div class="mk-row">${btn('unsee', 'Done looking')}</div>` : '')
        + l.tracks.map((x, i) => { const a = about(x.to); return `<div class="mk-part">${btn(`track:${i}`, a.words, ` aria-pressed="${x === t}"`)}${strip(x, a.port)}</div>`; }).join('');
      const a = about(t.to), on = t.keys.some(([s]) => s === at);
      out += `<h3>${esc(a.words)}</h3>`
        + (a.port ? number('value', `At ${secondsWords(at)}`, valueAt(t.keys, at), 'any', ...a.port.range, stepOf(a.port.range)) : '<p>What this changed is not here any more, so it does nothing.</p>')
        + `<div class="mk-row">${t.keys.map(([s, v]) => btn(`goto:${s}`, `${secondsWords(s)}: ${round(v)}${s > long() ? ' (past the end)' : ''}`, ` aria-pressed="${s === at}"`)).join('')}</div>`
        + `<div class="mk-row">${a.port && !on ? btn('mark', `Hold it here at ${secondsWords(at)}`) : ''}${on ? btn('unmark', `Take away ${secondsWords(at)}`) : ''}${btn('untrack', 'Take it off the line')}</div>`;
    }
    out += e && free.length ? `<h3>Add from ${esc(e.name)}</h3><div class="mk-row">${free.map((p) => btn(`add:${p.id}`, p.label)).join('')}</div>`
      : `<p>${e ? (e.takes.some((p) => p.class === 'continuous') ? 'Every number of what is picked is on the line.' : 'What is picked has no number to change.') : 'Pick something, in the picture or in the list of things, to add one of its numbers.'}</p>`;
    if (l) out += `<h3>The whole line</h3>${number('long', 'How long, in seconds', long(), TICK, 1, LONG_MOST, 1)}<div class="mk-row">${btn('again', l.again ? 'Goes round again' : 'Plays once', ` aria-pressed="${l.again}"`)}</div><p>When a wire sets the same number, the line wins for as long as it runs.</p>${paceWords(l, project.pace()).map((w) => `<p data-pace>${esc(w)}</p>`).join('')}`;
    return out;
  }
  function draw() {
    if (project.playing()) { was = ''; el.innerHTML = `<h2>Over time</h2>${stopFirst}`; return; }
    at = moment(project.seen() ?? at, long());
    const next = html(); if (next === was) return;
    const on = doc.activeElement, had = on && el.contains(on) ? on : null, act = had?.dataset.act, box = had?.dataset.line;
    was = next; el.innerHTML = next;
    // A button that went with what it did leaves somebody on the first one of its kind, not at the top of the page.
    if (had) (box ? el.querySelector(`[data-line="${box}"]`) : [...el.querySelectorAll('[data-act]')].find((b) => b.dataset.act === act) || el.querySelector('[data-act^="track:"],[data-act]'))?.focus({ preventScroll: true });
  }
  function put(v, to = mine()?.to) {
    const a = to && about(to); if (!a?.port || !Number.isFinite(v)) { was = ''; draw(); return; }
    const next = putKey(line(), to, at, round(within(v, a.port.range)), plainly(project.get().place, a.end, a.port));
    if (!next) { project.tell('That is as much as the line holds. Take something off it first.'); return; }
    chosen = to; if (keep(next)) see(at); else { was = ''; draw(); }
  }
  function act(a, arg) {
    const l = line(), t = mine();
    if (a === 'add') { const e = project.ends().find((x) => x.id === project.picked()), p = e?.takes.find((x) => x.id === arg); if (p) put(plainly(project.get().place, e, p), { instance: e.id, port: p.id }); return; }
    if (!l) return;
    if (a === 'at') see(at + Number(arg));
    else if (a === 'unsee') project.seeAt(null);
    else if (a === 'track') { chosen = l.tracks[arg]?.to || null; draw(); }
    else if (a === 'goto') see(Number(arg));
    else if (a === 'value') put(valueAt(t.keys, at) + Number(arg));
    else if (a === 'mark') put(valueAt(t.keys, at));
    else if (a === 'unmark') keep(dropKey(l, t.to, at));
    else if (a === 'untrack') { chosen = null; keep(dropKey(l, t.to)); }
    else if (a === 'long') keep(makeLong(l, l.long + Number(arg)));
    else if (a === 'again') keep({ ...l, again: !l.again });
  }
  function typed(ev) {
    const key = ev.target.dataset?.line, v = ev.target.value.trim() === '' ? NaN : Number(ev.target.value); if (!key) return;
    was = '';                                           // what was typed may be what it is already: the box shows what is kept either way
    if (!Number.isFinite(v)) draw(); else if (key === 'at') see(v); else if (key === 'value') put(v); else if (!keep(makeLong(line(), v))) draw();
  }
  // A finger along the drawing: the picture goes with it. The drawing is made again at each move, so the pane holds the finger, and where the drawing was.
  const along = (e) => see(((e.clientX - held.left) / held.width) * long());
  function down(e) {
    const s = e.target.closest?.('[data-strip]'); if (!s || (e.button ?? 0) !== 0) return;
    const r = s.getBoundingClientRect(), i = [...el.querySelectorAll('[data-strip]')].indexOf(s); if (!r.width) return;
    held = { id: e.pointerId, left: r.left, width: r.width }; chosen = line()?.tracks[i]?.to || chosen;
    try { el.setPointerCapture(e.pointerId); } catch { /* a test's pointer */ }
    along(e);
  }
  const move = (e) => { if (held && e.pointerId === held.id && line()) along(e); }, up = (e) => { if (held && e.pointerId === held.id) held = null; };
  const heard = { change: typed, pointerdown: down, pointermove: move, pointerup: up, pointercancel: up };
  for (const [k, f] of Object.entries(heard)) el.addEventListener(k, f);
  return { draw, act,
    back() { if (project.seen() === null) return false; project.seeAt(null); return true; },
    destroy() { for (const [k, f] of Object.entries(heard)) el.removeEventListener(k, f); queueMicrotask(() => { if (project.seen() !== null) project.seeAt(null); }); } };       // after, as Wires does: the page is in the middle of putting this away
}
