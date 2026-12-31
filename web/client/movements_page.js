// movements_page.js — THE PAGE TO LOOK THROUGH EVERY MOVEMENT (movements.html, row 2.901). The list is movement_list.js, and search is sort_filter.js.
//
// ONLY WHAT IS IN VIEW MOVES, or is drawn at all: there are over 90, and a small computer could not keep them all going.
//   One that somebody brought in holds still in the list and moves when it is opened, since it is drawn in 3D and only one of those moves at a time.
// WHEN THE DEVICE ASKS FOR LESS MOTION everything holds still, and the page says why. "Pictures move" stops them for anybody else.
//   AGAINST asking first, as a video does: a page of movements that stand still tells nobody anything. FOR the button: a page of things that move is hard to
//   look at for some, and they may not have found their device's own setting.
//
// OPEN AT ONE: /movements.html?id=walk (`openAt`), for a link from something that is doing it. One that is not found leaves the usual page, with a line saying so.
//
// ONE SWITCH: each group is a section, so the light goes past a whole group in one press (page_switch.js). The window is `data-walk-only`.
import { MOVEMENT_GROUPS, WHO, ELSEWHERE, GONE, ourMovements, myMovements, movementById, groupOf, inGroup, catCan, canGoOnTop } from './movement_list.js';
import { filterWith, searchBoxHTML, selectHTML, ensureSortFilterCss } from './sort_filter.js';
import { prefersStill } from './page_motion.js';
import { esc } from './esc.js';

/** Half and double: far enough from normal to see at once. */
const SPEEDS = [{ id: '0.5', label: 'Half speed' }, { id: '1', label: 'Normal speed' }, { id: '2', label: 'Double speed' }];
/** What to try on top of another: six that people know at sight, out of the many that could go there. */
const ON_TOP = ['waveHello', 'thumbsUp', 'nod', 'drink', 'checkWatch', 'smile'];
/** Drawn this far before it comes into view, so that nobody scrolling sees an empty frame. */
const EARLY = '120px';
export const ASKED_STILL = 'This device asks for less motion, so the pictures hold still.';

/** What the page says when the one it was opened at is not here. Never the id: it means nothing to a person. */
export const NOT_HERE = Object.freeze({
  [ELSEWHERE]: `${ELSEWHERE}. A movement somebody brought in from their own file is kept only on the device they brought it in on, and they may have taken it out.`,
  [GONE]: `${GONE}. Here are all the others.`,
});

export async function mountMovementsPage(app, { openAt = null, mine = myMovements, ours = ourMovements(), win = app.ownerDocument.defaultView, still = null } = {}) {
  const doc = app.ownerDocument;
  const less = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const asked = () => (still === null ? prefersStill(win) : still);
  const now = { query: '', group: '', moving: true };
  let rows = [...ours], open = null;
  ensureSortFilterCss(doc);
  app.innerHTML = `<main>
    <h1>Movements</h1>
    <p class="lead">Every movement a person, the cat, or a picture can make, for games, themes, and anything else you build. Pick one to see it large, on somebody else, faster, or with another one at the same time.</p>
    <p data-not-here role="status" hidden></p>
    <div class="row" data-tools></div>
    <p data-why hidden></p>
    <p data-count role="status"></p>
    <div data-list></div>
  </main>`;
  const $ = (s) => app.querySelector(s);

  // ---- the pictures ----
  const tiles = new Map();                                // the button -> { row, host, picture, seen }
  const holds = (row) => asked() || !now.moving || !!open || row.tags.includes('yours');
  function redraw(t) {
    t.picture?.destroy(); t.picture = null;
    if (!t.seen) return;
    try { t.picture = t.row.draw(t.host, { still: holds(t.row) }); } catch (err) { console.error('movements: a picture', t.row.id, err); }       // its name is there
  }
  const redrawAll = () => { for (const t of tiles.values()) if (t.seen) redraw(t); };
  const watch = new win.IntersectionObserver((seen) => {
    for (const e of seen) { const t = tiles.get(e.target); if (t && t.seen !== e.isIntersecting) { t.seen = e.isIntersecting; redraw(t); } }
  }, { rootMargin: EARLY });

  // ---- the list ----
  function list() {
    for (const [b, t] of tiles) { watch.unobserve(b); t.picture?.destroy(); }
    tiles.clear();
    const found = filterWith(rows, { query: now.query, text: (r) => [r.name, ...r.words, ...r.tags].join(' ') }).filter((r) => !now.group || inGroup(r, now.group));
    $('[data-count]').textContent = found.length === 1 ? '1 movement' : found.length ? `${found.length} movements` : 'Nothing found. Try another word.';
    $('[data-list]').replaceChildren(...MOVEMENT_GROUPS.filter((g) => !now.group || g.id === now.group).map((g) => {
      const its = found.filter((r) => now.group || groupOf(r) === g.id);
      if (!its.length) return null;
      const part = doc.createElement('section'), id = `mv-${g.id}`;
      part.dataset.group = g.id; part.setAttribute('aria-labelledby', id);
      part.innerHTML = `<h2 id="${id}">${esc(g.label)}</h2><div class="mv-all"></div>`;
      for (const row of its) {
        const b = doc.createElement('button');
        b.type = 'button'; b.className = 'n-btn mv-tile'; b.dataset.movement = row.id; b.dataset.walkKey = row.id;
        b.innerHTML = `<span class="mv-pic" aria-hidden="true"></span><span>${esc(row.name)}</span>`;
        b.addEventListener('click', (e) => show(row, b, e.detail > 0 || b.matches('.is-scan')));
        tiles.set(b, { row, host: b.firstElementChild, picture: null, seen: false });
        part.lastElementChild.append(b);
        watch.observe(b);
      }
      return part;
    }).filter(Boolean));
  }

  // ---- one of them, large ----
  /** `unheld`: opened by a switch, or by a mouse or a finger. The browser's keyboard is then on nothing, both in the window and after it: it has the same ring
   *  as the switch's light, and left on a button it made two of them. Opened with the keyboard, it is on the name, and goes back to the tile. */
  function show(row, from, unheld = false) {
    open?.close();
    const theirs = !row.motion, tops = theirs ? [] : ON_TOP.map((id) => ours.find((r) => r.id === id)).filter((r) => r && r.id !== row.id && canGoOnTop(r.motion));
    const who = theirs ? [] : WHO.filter((w) => w.id !== 'cat' || catCan(row.motion));
    const at = { who: !theirs && row.tags.includes('cat') && catCan(row.motion) ? 'cat' : 'adult', speed: '1', top: '', moving: !asked() };
    const el = doc.createElement('dialog');
    el.className = 'mv-large'; el.dataset.walkOnly = ''; el.setAttribute('aria-labelledby', 'mv-name');
    el.innerHTML = `<h2 id="mv-name" tabindex="-1" autofocus>${esc(row.name)}</h2><div class="mv-stage"></div>
      ${asked() ? `<p>${ASKED_STILL}</p>` : ''}
      ${who.length ? `<div class="row" role="group" aria-label="Who">${who.map((w) => `<button type="button" class="n-btn" data-who="${w.id}">${w.label}</button>`).join('')}</div>` : ''}
      ${theirs ? '' : `<div class="row">${selectHTML({ attr: 'data-speed', label: 'How fast', options: SPEEDS, value: '1' })}${
        tops.length ? selectHTML({ attr: 'data-top', label: 'At the same time', options: [{ id: '', label: 'Nothing at the same time' }, ...tops.map((r) => ({ id: r.id, label: `With: ${r.name}` }))], value: '' }) : ''}</div>`}
      <div class="row">${asked() ? '' : '<button type="button" class="n-btn" data-hold></button>'}<button type="button" class="n-btn is-go" data-close>Close</button></div>`;
    const stage = el.querySelector('.mv-stage');
    let picture = null;
    const paint = () => {
      picture?.destroy(); picture = null;
      const top = el.querySelector('[data-top]');
      if (top) { top.hidden = at.who === 'cat'; if (top.hidden) { at.top = ''; top.value = ''; } }          // the cat has no arms for them
      for (const b of el.querySelectorAll('[data-who]')) b.setAttribute('aria-pressed', String(b.dataset.who === at.who));
      const hold = el.querySelector('[data-hold]');
      if (hold) hold.textContent = at.moving ? 'Hold still' : 'Move';
      try { picture = row.draw(stage, { still: !at.moving, who: at.who, speed: Number(at.speed), layers: at.top ? [at.top] : [] }); } catch (err) { console.error('movements: large', row.id, err); }
    };
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if ('close' in b.dataset) { el.close(); return; }
      if (b.dataset.who) at.who = b.dataset.who;
      if ('hold' in b.dataset) at.moving = !at.moving;
      paint();
    });
    el.addEventListener('change', (e) => { if (e.target.matches('[data-speed]')) at.speed = e.target.value; if (e.target.matches('[data-top]')) at.top = e.target.value; paint(); });
    let done = false;
    const over = () => { if (done) return; done = true; picture?.destroy(); el.remove(); if (open === me) open = null; redrawAll(); if (!unheld) from?.focus?.({ preventScroll: true }); };
    const me = { close: () => { if (el.open) el.close(); over(); } };
    el.addEventListener('close', over);
    open = me;
    redrawAll();                                           // those behind it hold still
    app.append(el);
    el.showModal();
    if (unheld) doc.activeElement?.blur?.();
    paint();                                               // after it is on the page: a brought-in one is drawn as big as its place
  }

  // ---- the top ----
  function tools() {
    const groups = MOVEMENT_GROUPS.filter((g) => rows.some((r) => inGroup(r, g.id)));
    $('[data-tools]').innerHTML = `${searchBoxHTML({ attr: 'data-q', label: 'Search the movements', placeholder: 'Search: wave, tired, jump…', value: now.query })}
      ${selectHTML({ attr: 'data-group', label: 'Which kind', options: [{ id: '', label: 'Every kind' }, ...groups], value: now.group })}
      <button type="button" class="n-btn" data-moving></button>`;
    look();
  }
  function look() {
    const b = $('[data-moving]'), why = $('[data-why]');
    b.hidden = asked(); b.textContent = 'Pictures move'; b.setAttribute('aria-pressed', String(now.moving));
    why.hidden = !asked(); why.textContent = ASKED_STILL;
  }
  const onInput = (e) => { if (e.target.matches('[data-q]')) { now.query = e.target.value; list(); } };
  const onChange = (e) => { if (e.target.matches('[data-group]')) { now.group = e.target.value; list(); } };
  const onClick = (e) => { if (e.target.closest('[data-moving]')) { now.moving = !now.moving; look(); redrawAll(); } };
  const onLess = () => { open?.close(); look(); redrawAll(); };
  app.addEventListener('input', onInput); app.addEventListener('change', onChange); app.addEventListener('click', onClick);
  less?.addEventListener?.('change', onLess);

  /** Opens one as if its picture had been pressed, with its picture in view behind it. false: it is not on the page. */
  const tileOf = (id) => [...tiles].find(([, t]) => t.row.id === id)?.[0];
  function goTo(id) {
    const row = rows.find((r) => r.id === id), tile = tileOf(id);      // no tile when a search has it out of the list
    if (!row) return false;
    tile?.scrollIntoView({ block: 'center' });
    show(row, tile, true);                 // nobody pressed anything here, so the keyboard is on nothing, and a switch can start
    return true;
  }

  tools(); list();
  const first = String(openAt ?? '').trim();
  let there = !!first && goTo(first);                      // one of ours: at once
  const theirs = await mine();                             // the page is there meanwhile
  if (theirs.length) {
    const typing = doc.activeElement === $('[data-q]');
    rows = [...theirs, ...ours]; tools(); list();
    if (typing) $('[data-q]').focus({ preventScroll: true });
    if (there) tileOf(first)?.scrollIntoView({ block: 'center' });
  }
  if (first && !there && !open) {                          // unless somebody has opened another meanwhile
    there = goTo(first);
    if (!there) {
      const { words } = await movementById(first, { mine: async () => theirs });
      $('[data-not-here]').textContent = NOT_HERE[words] || NOT_HERE[GONE]; $('[data-not-here]').hidden = false;
    }
  }
  return {
    rows: () => rows,
    drawn: () => [...tiles.values()].filter((t) => t.picture).length,
    destroy() {
      open?.close(); watch.disconnect();
      for (const t of tiles.values()) t.picture?.destroy();
      app.removeEventListener('input', onInput); app.removeEventListener('change', onChange); app.removeEventListener('click', onClick);
      less?.removeEventListener?.('change', onLess);
      app.replaceChildren();
    },
  };
}
