// maker_guide.js — THE GUIDED START IN THE MODULE MAKER: a clock, made one step at a time by the person who wants one (row 2.878).
//
// Mike, 2026-12-29: a "guided start", and the plan they said yes to: "put down a face, wire the time to it, and change how it looks. Each step waits for you."
//
// Checked first (register.py --find guide walkthrough, tutorial step): tour.js walks the site's own pages from steps.js, a list with one way through it, moved on by
// Next. FOR using it here: one walker for both. AGAINST, and it won: this one has to follow somebody who does a step early, late, or another way, so a step
// is over when the project says so, and not when a button is pressed. cat_guide.js is a character with a part of its own. What is the same is tour.js's rule: it
// points and it waits, it does nothing for you, and it can be left at any moment.
//
//   A STEP: { id, ask, did, undid, path }. Whether it is done is worked out from the project each time (`soFar`), so Undo, another panel, and another way of
//     doing it all count. `path` is where to press, first to last, as selectors: the last one that is on the page now is the one that is ringed.
//   KEPT beside the projects, in the row's `guide`: { id, project, played, away }. Not in the project: Undo would take it back, and a shared file would carry it.
//   OFFERED ONCE, in one line with two answers, and either is the last of it (`offered` in the row). It is in Projects after that. FOR never offering it: a line
//     nobody asked for. AGAINST, and it won: somebody new does not look under Projects for it.
//   THE WORDS: one plain, short step at a time, and what happened first. Splice, an AI on Nimrod's team, edited them. They were written ahead of time, and the first line says so.
import { tellsTime } from './world_things.js';
import { named } from './world_place.js';
import { newWords } from './browser_translate.js';

const DAY = 'day', TIME = 'time';
const act = (a) => `[data-act="${a}"]`, wire = (a, id) => `[data-wire-act="${a}"]${id === undefined ? '' : `[data-id="${id}"]`}`;

/** Every clock in a project: [{ id: its address, t: the thing }]. Pure. */
export function clocksOf(project) {
  const { place } = project;
  return Object.values(place.rooms).flatMap((r) => r.things.filter((t) => tellsTime(t.of)).map((t) => ({ id: `${place.id}.${r.id}.${t.id}`, t })));
}
/** The one the guide talks about: one with the time wired to it, or the first. */
const wiredTo = (project, id) => project.wires.some((w) => w.from.instance === DAY && w.to.instance === id && w.to.port === TIME);
const clockOf = (project) => { const all = clocksOf(project); return all.find((c) => wiredTo(project, c.id)) || all[0] || null; };

/** A small room with nothing on its back wall, which is where a new clock goes: 3.5 by 3 meters, so the clock is not far off. */
function clockRoom(id) {
  const side = '#'.repeat(9), row = '#aaaaaaa#';
  return named({ format: 'nimrod.place.v1', id, kind: 'house', name: 'Clock room', cell: 0.5, high: 2.5, inside: null, doors: {},
    map: [side, ...Array(6).fill(row), '###>>####'].join('\n'),
    rooms: { a: { name: 'Clock room', walls: 'bluewall', floor: 'floorboards', things: [
      { id: 't1', of: 'rug', x: 0, z: 0, y: 0, turn: 0, size: 1, mat: '', look: '' }, { id: 't2', of: 'plant', x: 1.35, z: -1.1, y: 0, turn: 0, size: 1, mat: '', look: '' }] } } });
}

export const GUIDES = Object.freeze({
  clock: Object.freeze({
    label: 'A clock, with a guide',
    make: (id) => ({ name: 'My clock', place: clockRoom(id) }),
    hello: 'This guide was written ahead of time. Do the steps your own way or in any order, and it keeps up. You can leave it at any time.',
    over: 'That is a whole clock: a face, a wire, and a look you picked. It is kept in Projects.',
    steps: Object.freeze([
      { id: 'up', ask: 'Put up a clock. Press Things, then Add something, then Wall clock.',
        did: 'The clock is up. Its hands stay at ten past ten, because nothing tells it the time yet.', undid: 'The clock is gone.',
        done: (p) => clocksOf(p).length > 0,
        path: () => [act('side:things'), act('add'), act('add:wallclock')] },
      { id: 'wire', ask: 'Give it the time. Press Wires, then Add a wire. Pick “The time of day”, then “All day long”, then your clock, then “The time it shows”.',
        did: 'The time of day is wired to the clock. The hands still stay put: a wire only runs after you press Play.', undid: 'That wire is gone.',
        done: (p) => clocksOf(p).some((c) => wiredTo(p, c.id)),
        path: (p) => [act('side:wires'), wire('back'), wire('add'), wire('who', DAY), wire('says', 'hour'), wire('then', clockOf(p)?.id || ''), wire('does', TIME)] },
      { id: 'look', ask: 'Change how it looks. Press the clock, then Numbers, then + beside Size or Color.',
        did: 'The clock has a look of your own now.', undid: 'The clock looks the way it came.',
        done: (p) => clocksOf(p).some(({ t }) => t.size !== 1 || !!t.mat || Number.isFinite(t.hue)),
        path: (p, picked) => { const c = clockOf(p); return c && picked === c.id ? [act('side:numbers'), act('step:size:0.25')] : [act('side:things'), act(`pick:${c?.id}`), `[data-spot="${c?.id}"]`]; } },
      { id: 'play', ask: 'Press Play.',
        did: 'The hands went to the time it is now. The wire brings it to them each minute.', undid: '',
        done: (p, g) => g.played, path: () => [act('play')] },
    ].map(Object.freeze)),
  }),
});

/** What is kept of a guide, made safe: { id, project, played, away }, or null. Pure. */
export function readGuide(g) {
  return g && typeof g === 'object' && Object.hasOwn(GUIDES, g.id) && typeof g.project === 'string' && g.project ? { id: g.id, project: g.project.slice(0, 40), played: g.played === true, away: g.away === true } : null;
}
/** Which steps are done: a Set of their ids. Pure. */
export const soFar = (guide, project) => new Set(GUIDES[guide.id].steps.filter((s) => s.done(project, guide)).map((s) => s.id));
/**
 * What the guide says: { said, ask, step, over }. `before` is what was done the last time, or null when it has just been opened; `was` what it said then, which stays
 * until something else happens. `playing`: only Play and Stop can be pressed then. Pure.
 */
export function guideSays(guide, project, { before = null, was = '', playing = false } = {}) {
  const { steps, hello, over } = GUIDES[guide.id], done = soFar(guide, project), next = steps.find((s) => !done.has(s.id)) || null;
  let said = was;
  if (!before) said = !next ? '' : done.size ? `You were partway through. ${done.size} of ${steps.length} steps are done.` : hello;
  else {
    const got = steps.filter((s) => done.has(s.id) && !before.has(s.id)), lost = steps.find((s) => !done.has(s.id) && before.has(s.id));
    if (got.length) said = got.map((s) => s.did).join(' '); else if (lost) said = lost.undid;
  }
  const ask = !next ? `${over}${playing ? ' Press Stop to go on changing it.' : ''}` : playing ? `Press Stop. ${next.ask}` : next.ask;
  return { said, ask, step: next?.id || '', over: !next, done };
}

/**
 * The guide's line in the Module Maker. `el` is where it goes, `page` what it may ring something in. Gives { draw, destroy }: `draw` after anything changed.
 * `still()`: nothing should glide. It is there only while the project it is for is open and nobody has left it.
 */
export function mountGuide(el, page, { project, btn, still = () => false }) {
  let before = null, was = '', at = '', ringed = null, dead = false, known = false, mode = '';
  const mine = () => { const g = readGuide(project.guide?.()); return g && !g.away && g.project === project.get().id && !project.get().module ? g : null; };
  function ring() {
    const g = mine(), step = g && GUIDES[g.id].steps.find((s) => s.id === at);
    let to = null;
    if (project.playing()) to = step && step.id !== 'play' ? page.querySelector(act('stop')) : null;
    else if (step) for (const q of step.path(project.get(), project.picked())) { const b = page.querySelector(q); if (b && !b.hidden && !b.disabled) to = b; }
    if (to === ringed) return;
    ringed?.classList.remove('mk-here'); ringed = to; to?.classList.add('mk-here'); if (to) show(to);
  }
  /** Into the middle of the list it is in, when it is not all in sight there. Not scrollIntoView: that moves the picture, and the page round the panel, too. */
  function show(to) {
    for (let box = to.parentElement; box && box !== page; box = box.parentElement) {
      if (box.scrollHeight <= box.clientHeight + 1 || !/auto|scroll/.test(page.ownerDocument.defaultView.getComputedStyle(box).overflowY)) continue;
      const a = to.getBoundingClientRect(), b = box.getBoundingClientRect(), up = a.top - b.top - box.clientTop, left = box.clientHeight - a.height;
      if (up < 6 || up > left - 6) box.scrollTo({ top: box.scrollTop + up - left / 2, behavior: still() ? 'instant' : 'smooth' });       // 6 px: the ring's width
    }
  }
  // A side panel draws itself again at a press, without anybody here being told: the ring follows what is on the page.
  const watch = new MutationObserver(ring); watch.observe(page, { childList: true, subtree: true });
  function draw() {
    if (dead) return;
    let g = mine();
    if (!g) {
      before = null; was = ''; at = '';
      const to = known && !project.guide?.() && !project.wasOffered() && !project.playing() && !project.get().module ? 'offer' : '';
      if (to !== mode) { mode = to; el.innerHTML = to ? `<p>New here? A guide can walk you through making a clock.</p><div class="mk-row" data-gbtn>${btn('guideshow', 'Show me')}${btn('guideno', 'No thanks')}</div>` : ''; }
      ring(); return;
    }
    // Playing is over when Stop is pressed, so that it was done is kept. It counts once there is a clock with the time in it.
    if (project.playing() && !g.played && soFar(g, project.get()).has('wire')) { g = { ...g, played: true }; project.setGuide(g, true); }
    const now = guideSays(g, project.get(), { before, was, playing: project.playing() });
    before = now.done; was = now.said; at = now.step;
    if (mode !== 'guide') { mode = 'guide'; el.innerHTML = '<div role="status"><p data-gask></p><p data-gsaid></p></div><div data-gbtn></div>'; }
    const put = (q, text) => { const p = el.querySelector(q); const fresh = newWords(p, text); if (fresh) p.textContent = text; return fresh; };
    // What to do next is first: on a low panel the line scrolls, and only the first of it is in sight.
    const other = put('[data-gask]', now.ask); put('[data-gsaid]', now.said); if (other) el.scrollTop = 0;
    const how = now.over ? 'guidedone' : 'guideaway', box = el.querySelector('[data-gbtn]');
    if (box.dataset.gbtn !== how) { const held = box.contains(el.ownerDocument.activeElement); box.dataset.gbtn = how; box.innerHTML = btn(how, now.over ? 'Close the guide' : 'Leave the guide'); if (held) box.firstChild.focus({ preventScroll: true }); }
    ring();
  }
  // Not before what is kept has come, or somebody who said no would see it for a moment.
  Promise.resolve(project.ready).then((ok) => { known = ok === true; draw(); });
  return { draw, destroy() { if (dead) return; dead = true; watch.disconnect(); ringed?.classList.remove('mk-here'); ringed = null; el.innerHTML = ''; } };
}
