// maker_timeline_view.js — THE LINE OF TIME, as a pane of the Module Maker (row 2.878, beta). What a line is, and why a quarter of a second: maker_timeline.js.
//
// A drawn line for a finger or a mouse, and a button for each thing it does, so one switch can do all of it: the drawing is hidden from the walk and from a
// screen reader. The moment being looked at is the project's (`seen`), so the picture beside this shows it.
import { escapeHtml as esc } from './card_face.js';
import { FLASH_LIMIT_WCAG } from './flash_limit.js';
import { putKey, dropKey, easeKey, trackOf, valueAt, moment, makeLong, secondsWords, flashesFast, addMoment, changeMoment, dropMoment, momentWords, withViews, NEW_LONG, LONG_MOST, TICK, EASE } from './maker_timeline.js';
import { putView, moveView, glideView, canGlide, glides } from './maker_camera.js';
import { SAY_MOST } from './maker_puzzles.js';
import { NAMES } from './maker_names.js';

const STYLE_ID = 'maker-line-style';
const CSS = `
.ml-strip{position:relative;height:48px;margin:4px 0 8px;border:1px solid var(--border);border-radius:8px;cursor:pointer;touch-action:pan-y;overflow:hidden}
.ml-strip svg{position:absolute;inset:6px 0;width:100%;height:36px}.ml-strip polyline{fill:none;stroke:var(--link);stroke-width:2;vector-effect:non-scaling-stroke}
.ml-strip i{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:var(--link)}
.ml-strip.is-low{height:24px}.ml-strip.is-low i{top:12px;border-radius:2px}
.ml-strip b{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:var(--text)}`;
/** What is said by a new one, until somebody types other words: somebody with one switch can't, and has something that works. */
const HELLO = 'Hello!';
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
export function paceWords(line, { held, limit, slow, lit }) {
  const say = [];
  if (held) say.push('This device asks for less motion, so here each number changes at its moment, with no sliding or easing in between.' + (line.views?.some((v) => v.glide) ? ' The picture cuts to each view, too.' : ''));
  const what = line.views ? 'Lights, colors, or views' : 'Lights or colors';
  if (slow > 1.005) say.push(`${what} here change so fast that they flash. Fast flashing can set off a seizure in some people, so this screen plays the line slower: it takes ${secondsWords(Math.ceil(line.long * slow * 10) / 10)}, not ${secondsWords(line.long)}. Put the moments farther apart to play it as fast as you made it.`);
  // Nobody set a limit here, or a looser one, so it is not slowed (flash_limit.js): the guideline is said, because whoever is sent this may be sensitive to it.
  if (flashesFast(line, { held, limit, lit })) say.push(`Careful: ${what.toLowerCase()} here can flash more than ${FLASH_LIMIT_WCAG} times in a second, and that can set off a seizure in some people. Put the moments farther apart. A screen with a flash limit plays it slower.`);
  return say;
}

/** `btn(act, label, more)` makes a button, as everywhere in the Module Maker. `light()`: the light of somebody stepping through with a switch (walk_light.js), or null. */
export function mountLine(el, project, { btn, stopFirst, light = () => null }) {
  const doc = el.ownerDocument;
  if (!doc.getElementById(STYLE_ID)) doc.head.append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS }));
  let at = 0, chosen = null, which = -1, shot = -1, was = '', held = null;
  const line = () => project.get().line || null, long = () => line()?.long || NEW_LONG;
  const same = (a, b) => !!a && !!b && a.instance === b.instance && a.port === b.port;
  /** What a track ends on now: { end, port, words }. No `port` when it is gone. */
  function about(to) {
    const end = project.ends().find((e) => e.id === to.instance), port = end?.takes.find((p) => p.id === to.port && p.class === 'continuous');
    return { end, port, words: port ? `${end.name}: ${port.label}` : 'Something that is gone' };
  }
  const mine = () => { const all = line()?.tracks || []; return all.find((t) => same(t.to, chosen)) || all[0] || null; };
  /** The view being worked on starts at another second. */
  function moveShot(s) {
    const l = line(), to = moment(s, long()), got = moveView(l.views, shot, to);
    if (!got) { project.tell('Another view starts at that moment. Move or take away that one first.'); return; }
    shot = got.i; keep(withViews(l, got.views)); see(to);
  }
  /** The thing that happens that somebody is working on. */
  const happens = () => line()?.moments?.[which] || null;
  const FULL = 'That is as much as the line holds. Take something off it first.';
  /** What addMoment or changeMoment gave is kept, and is the one being worked on. */
  function keepMoment(got, full = '') {
    if (!got) { if (full) project.tell(full); was = ''; draw(); return; }
    which = got.i; if (!keep(got.line)) { was = ''; draw(); }
  }
  const keep = (next) => project.change({ line: next || undefined });
  const see = (s) => { at = moment(s, long()); project.seeAt(at); };

  function strip(t, port) {
    const [lo, hi] = port?.range || [0, 1], x = (s) => (s / long()) * 100, y = (v) => 100 - ((within(v, [lo, hi]) - lo) / (hi - lo)) * 100;
    const keys = t.keys.filter(([s]) => s <= long()), pts = [[0, valueAt(t.keys, 0)], ...t.keys.flatMap(([s, v, how], n) => (how === EASE && n ? [1, 2, 3, 4, 5, 6, 7].map((k) => t.keys[n - 1][0] + ((s - t.keys[n - 1][0]) * k) / 8).map((x1) => [x1, valueAt(t.keys, x1)]) : []).concat([[s, v]])).filter(([s]) => s <= long()), [long(), valueAt(t.keys, long())]];
    return `<div class="ml-strip" data-strip aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${pts.map(([s, v]) => `${round(x(s))},${round(y(v))}`).join(' ')}"/></svg>${
      keys.map(([s, v]) => `<i style="left:${round(x(s))}%;top:${round(6 + y(v) * 0.36)}px"></i>`).join('')}<b style="left:${round(x(at))}%"></b></div>`;
  }
  const number = (key, label, v, step, min, max, by = step) => `<div class="mk-num"><span>${esc(label)}</span>${btn(`${key}:${-by}`, '−', ` aria-label="${esc(label)}: less"`)}<input type="number" inputmode="decimal" data-line="${key}" min="${min}" max="${max}" step="${step}" value="${round(v)}" aria-label="${esc(label)}">${btn(`${key}:${by}`, '+', ` aria-label="${esc(label)}: more"`)}</div>`;

  /** The part about what happens at a moment: the list, the one being worked on, and what can be added. `e`: what is picked. */
  function happening(l, e) {
    const all = l?.moments || [], ends = all.length ? project.allEnds() : [], m = happens(), x = (s) => round((s / long()) * 100);
    const can = (e?.takes || []).filter((p) => p.class === 'event'), press = e?.sends.some((p) => p.id === 'pressed'), names = Object.entries(project.get().names || {});
    let out = `<h3>Things that happen</h3>${all.length ? '' : '<p>At a moment you choose, something can turn on, open, or be said.</p>'}`;
    if (all.length) out += `<div class="ml-strip is-low" data-strip aria-hidden="true">${all.filter((o) => o.at <= long()).map((o) => `<i style="left:${x(o.at)}%"></i>`).join('')}<b style="left:${x(at)}%"></b></div><div class="mk-row">${
      all.map((o, i) => btn(`moment:${i}`, `${secondsWords(o.at)}: ${momentWords(o, ends)}${o.at > long() ? ' (past the end)' : ''}`, ` aria-pressed="${o === m}"`)).join('')}</div>`;
    if (m) out += `<div class="mk-part">${number('when', 'When it happens, in seconds', m.at, TICK, 0, long(), 1)}<div class="mk-row">${btn(`when:${-TICK}`, 'A little earlier')}${btn(`when:${TICK}`, 'A little later')}</div>${
      m.say ? `<label class="mk-word"><span>What is said</span><input type="text" data-line="say" maxlength="${SAY_MOST}" value="${esc(m.say)}" autocomplete="off"></label>` : ''}<div class="mk-row">${btn('drop', 'Take this one away')}</div></div>`;
    out += `<p>Add one at ${secondsWords(at)}:</p><div class="mk-row">${btn('saying', 'Say something')}${names.map(([id, n]) => btn(`call:${id}`, `Call “${n.label}”`)).join('')}${
      press ? btn('happen:pressed', `Press: ${e.name}`) : ''}${can.map((p) => btn(`happen:${p.id}`, `${p.label}: ${e.name}`)).join('')}</div>${e ? '' : '<p>Pick a thing or a door for more to choose from.</p>'}`;
    return out;
  }
  /** The part about the camera: which view from which second, the one being worked on, and the one the picture has now, to add. */
  function camera(l) {
    const all = l?.views || [], v = all[shot], rooms = project.get().place.rooms, eye = project.eye(), x = (s) => round((s / long()) * 100);
    let out = `<h3>The camera</h3>${all.length ? '' : '<p>Without a view, the picture follows whoever walks. To make a scene, turn the picture how you want it seen, and use that view.</p>'}`;
    if (all.length) out += `<div class="ml-strip is-low" data-strip aria-hidden="true">${all.filter((o) => o.at <= long()).map((o) => `<i style="left:${x(o.at)}%"></i>`).join('')}<b style="left:${x(at)}%"></b></div><div class="mk-row">${
      all.map((o, i) => btn(`shot:${i}`, `${secondsWords(o.at)}: ${o.back ? 'Follow whoever walks' : `${glides(all, i) ? 'Move to a view' : 'A view'} of ${rooms[o.room]?.name || 'a room that is gone'}`}${o.at > long() ? ' (past the end)' : ''}`, ` aria-pressed="${o === v}"`)).join('')}</div>`;
    if (v) out += `<div class="mk-part">${number('shotat', 'When it starts, in seconds', v.at, TICK, 0, long(), 1)}<div class="mk-row">${btn(`shotat:${-TICK}`, 'View a little earlier')}${btn(`shotat:${TICK}`, 'View a little later')}${
      canGlide(all, shot) ? btn('glide', 'Move here from the view before', ` aria-pressed="${glides(all, shot)}"`) : ''}${btn('unshoot', 'Take this view away')}</div></div>`;
    out += `<div class="mk-row">${eye ? btn('shoot', `Use this view at ${secondsWords(at)}`) : ''}${all.length ? btn('shootback', `Follow whoever walks from ${secondsWords(at)}`) : ''}</div>${eye ? '<p>View, at the top, has buttons that turn the picture.</p>' : '<p>Open the picture to add a view.</p>'}`;
    if (all.length) out += `<p>${l.again ? 'This line goes round, so a view shows only while somebody is in its room.' : 'After the end, the picture follows whoever walks again.'}</p>`;
    return out;
  }
  function html() {
    const l = line(), t = mine(), seen = project.seen() !== null;
    const e = project.ends().find((x) => x.id === project.picked()), free = (e?.takes || []).filter((p) => p.class === 'continuous' && !trackOf(l, { instance: e.id, port: p.id }));
    let out = '<h2>Over time</h2><p>Numbers here change by themselves once somebody presses Play: a lamp that fades, or a wall that changes color. Things can happen at a moment, too.</p>';
    if (l) {
      out += number('at', 'The moment, in seconds', at, TICK, 0, long(), 1)
        + (seen ? `<p role="status">The picture shows ${secondsWords(at)}.${l.moments ? ' Things that happen, happen only while it plays.' : ''}</p><div class="mk-row">${btn('unsee', 'Done looking')}</div>` : '')
        + l.tracks.map((x, i) => { const a = about(x.to); return `<div class="mk-part">${btn(`track:${i}`, a.words, ` aria-pressed="${x === t}"`)}${strip(x, a.port)}</div>`; }).join('');
    }
    if (t) {
      const a = about(t.to), key = t.keys.find(([s]) => s === at), on = !!key;
      out += `<h3>${esc(a.words)}</h3>`
        + (a.port ? number('value', `At ${secondsWords(at)}`, valueAt(t.keys, at), 'any', ...a.port.range, stepOf(a.port.range)) : '<p>What this changed is not here any more, so it does nothing.</p>')
        + `<div class="mk-row">${t.keys.map(([s, v]) => btn(`goto:${s}`, `${secondsWords(s)}: ${round(v)}${s > long() ? ' (past the end)' : ''}`, ` aria-pressed="${s === at}"`)).join('')}</div>`
        + `<div class="mk-row">${a.port && !on ? btn('mark', `Hold it here at ${secondsWords(at)}`) : ''}${on && at > t.keys[0][0] ? btn('ease', 'Ease in and out on the way here', ` aria-pressed="${key[2] === EASE}"`) : ''}${on ? btn('unmark', `Take away ${secondsWords(at)}`) : ''}${btn('untrack', 'Take it off the line')}</div>`;
    }
    out += happening(l, e) + camera(l);
    out += e && free.length ? `<h3>Numbers of ${esc(e.name)}</h3><div class="mk-row">${free.map((p) => btn(`add:${p.id}`, p.label)).join('')}</div>`
      : `<p>${e ? (e.takes.some((p) => p.class === 'continuous') ? 'Every number of what is picked is on the line.' : 'What is picked has no number to change.') : 'Pick something, in the picture or in the list of things, to add one of its numbers.'}</p>`;
    if (l) out += `<h3>The whole line</h3>${number('long', 'How long, in seconds', long(), TICK, 1, LONG_MOST, 1)}<div class="mk-row">${btn('again', l.again ? 'Goes round again' : 'Plays once', ` aria-pressed="${l.again}"`)}</div>${l.tracks.length ? '<p>When a wire sets the same number, the line wins for as long as it runs.</p>' : ''}${paceWords(l, project.pace()).map((w) => `<p data-pace>${esc(w)}</p>`).join('')}`;
    return out;
  }
  function draw() {
    if (project.playing()) { was = ''; el.innerHTML = `<h2>Over time</h2>${stopFirst}`; return; }
    at = moment(project.seen() ?? at, long());
    const next = html(); if (next === was) return;
    const on = doc.activeElement, had = on && el.contains(on) ? on : null, act = had?.dataset.act, box = had?.dataset.line, lit = light()?.current(), litAct = lit && el.contains(lit) ? lit.dataset.act : '';
    was = next; el.innerHTML = next;
    // By what it does: a button more or less above it would put the light on its neighbor.
    if (litAct) light().lightOn([...el.querySelectorAll('[data-act]')].find((b) => b.dataset.act === litAct));
    // A button that went with what it did leaves somebody on the first one of its kind, not at the top of the page.
    if (had) (box ? el.querySelector(`[data-line="${box}"]`) : [...el.querySelectorAll('[data-act]')].find((b) => b.dataset.act === act) || el.querySelector('[data-act^="track:"],[data-act]'))?.focus({ preventScroll: true });
  }
  function put(v, to = mine()?.to) {
    const a = to && about(to); if (!a?.port || !Number.isFinite(v)) { was = ''; draw(); return; }
    const next = putKey(line(), to, at, round(within(v, a.port.range)), plainly(project.get().place, a.end, a.port));
    if (!next) { project.tell(FULL); return; }
    chosen = to; if (keep(next)) see(at); else { was = ''; draw(); }
  }
  function act(a, arg) {
    const l = line(), t = mine();
    if (a === 'add') { const e = project.ends().find((x) => x.id === project.picked()), p = e?.takes.find((x) => x.id === arg); if (p) put(plainly(project.get().place, e, p), { instance: e.id, port: p.id }); return; }
    // What was just added has its buttons before the one that added it: a whole time round, one step at a time. The keyboard stays, so a second Enter does what the first did.
    const toNew = (q) => { const b = el.querySelector(`[data-act="${q}"]`); if (b) light()?.lightOn(b); };
    const put1 = (what) => { const got = addMoment(l, { at, ...what }); keepMoment(got, FULL); if (got) toNew('when:1'); };
    if (a === 'saying') { put1({ say: HELLO }); return; }
    if (a === 'call') { put1({ to: { instance: NAMES, port: arg } }); return; }
    if (a === 'happen') { const id = project.picked(); if (id) put1({ to: { instance: id, port: arg } }); return; }
    if (a === 'shoot' || a === 'shootback') {
      const { room, turn, tilt, at: to, span } = project.eye() || {}, got = putView(l?.views, a === 'shoot' ? { at, room, turn, tilt, to, span } : { at, back: true });
      if (!got) { project.tell(FULL); return; }
      shot = got.i; if (keep(withViews(l, got.views))) see(at); else { was = ''; draw(); }
      toNew('shotat:1'); return;
    }
    if (!l) return;
    if (a === 'shot') { shot = Number(arg); const v = l.views?.[shot]; if (v) see(v.at); }
    else if (a === 'shotat') { const v = l.views?.[shot]; if (v) moveShot(v.at + Number(arg)); }
    else if (a === 'glide') { if (canGlide(l.views, shot)) keep(withViews(l, glideView(l.views, shot, !glides(l.views, shot)))); }
    else if (a === 'unshoot') { const i = shot; shot = -1; if (l.views?.[i]) keep(withViews(l, l.views.filter((_, n) => n !== i))); }
    else if (a === 'moment') { which = Number(arg); const m = happens(); if (m) see(m.at); }
    else if (a === 'when') { const m = happens(); if (m) { keepMoment(changeMoment(l, which, { at: m.at + Number(arg) })); see(happens().at); } }
    else if (a === 'drop') { const i = which; which = -1; if (l.moments?.[i]) keep(dropMoment(l, i)); }
    else if (a === 'at') see(at + Number(arg));
    else if (a === 'unsee') project.seeAt(null);
    else if (a === 'track') { chosen = l.tracks[arg]?.to || null; draw(); }
    else if (a === 'goto') see(Number(arg));
    else if (a === 'long') keep(makeLong(l, l.long + Number(arg)));
    else if (a === 'again') keep({ ...l, again: !l.again });
    else if (!t) return;
    else if (a === 'ease') { const k = t.keys.find(([s]) => s === at); if (k) keep(easeKey(l, t.to, at, k[2] !== EASE)); }
    else if (a === 'value') put(valueAt(t.keys, at) + Number(arg));
    else if (a === 'mark') put(valueAt(t.keys, at));
    else if (a === 'unmark') keep(dropKey(l, t.to, at));
    else if (a === 'untrack') { chosen = null; keep(dropKey(l, t.to)); }
  }
  function typed(ev) {
    const key = ev.target.dataset?.line; if (key === 'say') { was = ''; keepMoment(changeMoment(line(), which, { say: ev.target.value })); return; }
    const v = ev.target.value.trim() === '' ? NaN : Number(ev.target.value); if (!key || !line()) return;
    was = '';                                           // what was typed may be what it is already: the box shows what is kept either way
    if (!Number.isFinite(v)) draw(); else if (key === 'at') see(v); else if (key === 'shotat') { if (line().views?.[shot]) moveShot(v); }
    else if (key === 'when') { keepMoment(changeMoment(line(), which, { at: v })); if (happens()) see(happens().at); } else if (key === 'value') put(v); else if (!keep(makeLong(line(), v))) draw();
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
