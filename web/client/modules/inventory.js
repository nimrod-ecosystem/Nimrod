// modules/inventory.js — THE INVENTORY, on any dashboard, or on a phone while the game is on another screen (row 2.896, beta).
//
// What a bag is, where it is kept, and how a game hands one over are ../inventory.js; what the site has to show is ../inventory_shelves.js. This file is
// the panel and nothing else: a new kind of thing is a new shelf there, and no change here.
//
// `show` picks one bag, so this one module is a music inventory, a brick inventory, or what you carry.
//
// PICKING a thing shows it large, sends its name out of the `picked` port (so it can be wired to anything), and says so on the bus (PICKED_TOPIC). Only a
// carried thing can be USED, because only a game knows what using it does.
//
// PREVIOUS AND NEXT PAGE ARE ON THE BAR while this panel is the picked one (panel_buttons.js), not on the panel. They say "page" because the bar's own
// Back and Next move the light here. Where no bar can carry them the panel draws them. A switch working the panel itself has no button to turn the page
// with then, so going on past the last thing turns it (`stepOn`).

import { registerModule } from '../module.js';
import { createPorts } from '../ports.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { createUnlockGate } from '../unlocks.js';
import { filterWith, searchBoxHTML, chipsHTML, ensureSortFilterCss } from '../sort_filter.js';
import { forWhoever } from '../person_known.js';
import { createCarried, shelves, shelfOf, lockOf, PICKED_TOPIC } from '../inventory.js';
import { drawingOf } from '../inventory_shelves.js';
import { unlockableOf } from '../unlockables.js';
import { createPanelButtons, PANEL_BUTTONS_KEY, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';
import { esc } from '../quiz_flow.js';

export const TYPE = 'inventory';
export const TITLE = 'Inventory';
export const INVENTORY_PORTS = [
  { id: 'picked', direction: 'out', class: 'event', type: 'text', label: 'Something is picked' },
];
// `many`: twelve is three rows of four on a panel, and at most a dozen turns of one switch before Next.
export const DEFAULTS = Object.freeze({ show: 'all', many: 12, locked: true, [PANEL_BUTTONS_KEY]: PANEL_BUTTONS_FIELD.default });
export const settingsNow = () => [
  { key: 'show', label: 'What it holds', kind: 'choice', default: DEFAULTS.show, level: 'essential',
    options: [{ value: 'all', label: 'Everything, a bag at a time' }, { value: 'carried', label: 'What you carry in a game' }, ...shelves().map((s) => ({ value: s.id, label: s.title }))] },
  { key: 'many', label: 'How many at a time', kind: 'choice', default: DEFAULTS.many, level: 'standard',
    options: [6, 12, 24, 48].map((n) => ({ value: n, label: String(n) })), note: 'Fewer are bigger, and quicker to go through with a switch.' },
  { key: 'locked', label: 'Things you have not unlocked yet', default: DEFAULTS.locked, level: 'standard', onLabel: 'Shown, with how to earn them', offLabel: 'Left out' },
  PANEL_BUTTONS_FIELD,
];

const CARRIED = 'carried:';       // a carried bag's chip: 'carried:<bag>'. A shelf's is its own id
const LOOKING = 'Getting what you have…';
const EMPTY_CARRIED = 'You are not carrying anything. Start a game that gives you things, on this screen or another one, and they show here.';

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional',
    description: 'A bag for whatever you have: what you carry in a game, things you unlocked, bricks, songs, sounds, and more. Put it beside a game, or open it on your phone while you play.',
    aliases: ['bag', 'items', 'backpack', 'unlocks', 'collection'],
    ports: INVENTORY_PORTS, settings: settingsNow },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let cfg = { ...DEFAULTS }, root = null, walk = null, ports = null, gate = null, carried = null, dead = false;
    let bag = null, page = 0, open = null, query = '', said = '', busy = false;
    let things = [], loadedFor = null, asked = 0, ready = null;
    let chosen = false, gates = null, gateDone = false;
    const offs = [];
    const $ = (s) => root.querySelector(s);

    /** The bags this panel offers: [{ id, label }]. What is carried comes first: it is why somebody looks in a bag. */
    function bagsHere() {
      const mine = (carried?.bags() || []).map((b) => ({ id: CARRIED + b.id, label: b.title }));
      if (cfg.show === 'carried') return mine;
      if (cfg.show !== 'all') return shelfOf(cfg.show) ? [{ id: cfg.show, label: shelfOf(cfg.show).title }] : [];
      return [...mine, ...shelves().map((s) => ({ id: s.id, label: s.title }))];
    }
    const carriedNow = () => (bag?.startsWith(CARRIED) ? (carried?.bags() || []).find((b) => CARRIED + b.id === bag) || null : null);

    async function fill() {
      const c = carriedNow();
      if (c) { things = c.things; loadedFor = bag; return; }
      const shelf = shelfOf(bag), mine = ++asked, want = bag;
      if (!shelf) { things = []; loadedFor = bag; return; }
      let got = [];
      try {
        got = await shelf.things({ gate });
        // Only a shelf with things to unlock waits to hear what is unlocked; bricks and songs are there at once.
        // `while`: the screen can be handed to somebody else during the wait.
        while (!dead && !gateDone && Array.isArray(got) && got.some((t) => unlockableOf(t.key))) { await gates.ready(); got = await shelf.things({ gate }); }
      } catch (err) { console.error('inventory: a shelf', err); said = 'That did not load. Try it again.'; }
      if (dead || mine !== asked || want !== bag) return;
      things = (Array.isArray(got) ? got : []).map((t) => ({ ...t, ...lockOf(t.key, gate) }));
      loadedFor = bag;
    }
    const shown = () => filterWith(cfg.locked ? things : things.filter((t) => !t.locked), { query, text: (t) => `${t.label} ${t.group || ''} ${t.what || ''}` });
    const pages = () => Math.max(1, Math.ceil(shown().length / cfg.many));

    const own = createPanelButtons(ctx, {
      items: () => (!dead && root && pages() > 1 ? [{ key: 'page-prev', label: 'Previous page', title: 'the things before these', off: !page },
        { key: 'page-next', label: 'Next page', title: 'more of what is in this bag', off: page >= pages() - 1 }] : []),
      press: (key) => act('page', key === 'page-prev' ? -1 : 1),
      redraw: () => render(),
    });

    async function go(to = bag) {
      const list = bagsHere();
      const next = list.some((b) => b.id === to) ? to : list[0]?.id || null;
      if (next !== bag) { bag = next; page = 0; open = null; query = ''; said = ''; things = []; loadedFor = null; if (root) $('[data-find]').innerHTML = ''; }
      if (bag && !carriedNow() && loadedFor !== bag) render();
      await fill();
      if (!dead) render();
    }

    const artBox = (t, big = false) => `<span class="inv-art${big ? ' inv-big' : ''}" data-art="${esc(t.art || '')}"></span>`;
    const drawn = new Map();       // a key's drawing, kept: a page turned back is there at once
    function drawArt() {
      for (const el of root.querySelectorAll('[data-art]')) {
        const key = el.dataset.art;
        if (!key || el.dataset.done === '1') continue;
        el.dataset.done = '1';
        const put = (html) => { if (html) el.innerHTML = html; else el.remove(); };
        if (drawn.has(key)) { put(drawn.get(key)); continue; }
        drawingOf(key).then((html) => { drawn.set(key, html); if (!dead) put(html); });
      }
    }
    function cardHtml(t) {
      const small = t.locked ? 'Not unlocked yet' : t.mine ? 'Yours' : t.group || '';
      return `<button type="button" class="inv-card" data-act="thing" data-arg="${esc(t.key)}" aria-pressed="${open === t.key}"${t.locked ? ' data-locked' : ''}>${t.art ? artBox(t) : ''}`
        + `<span class="inv-name">${esc(t.label)}${t.n > 1 ? ` <b>× ${t.n}</b>` : ''}</span>${small ? `<small>${esc(small)}</small>` : ''}</button>`;
    }
    function openHtml() {
      const t = things.find((x) => x.key === open), c = carriedNow();
      if (!t) return '';
      const about = t.locked && t.how ? `To earn it, ${t.how}.` : t.what || t.group || '';
      return `<div class="inv-open" role="group" aria-label="${esc(t.label)}">${t.art ? artBox(t, true) : ''}<div><h3>${esc(t.label)}${t.n > 1 ? ` × ${t.n}` : ''}</h3>${about ? `<p>${esc(about)}</p>` : ''}`
        + `<div class="inv-row">${c?.use ? `<button type="button" class="n-btn" data-act="use"${busy ? ' disabled' : ''}>${esc(busy ? 'Asking the game…' : c.use)}</button>` : ''}`
        + '<button type="button" class="n-btn" data-act="close">Close</button></div></div></div>';
    }
    /** Put `html` in only when it is different, so the light, the keyboard, and the scroll stay where they are. */
    function put(sel, html) { const el = $(sel); if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; return true; } return false; }
    function render() {
      if (dead || !root) return;
      const lit = walk?.current(), was = lit ? [lit.dataset.act, lit.dataset.arg] : null;
      const list = bagsHere(), c = carriedNow(), all = shown();
      page = Math.min(page, pages() - 1);
      put('[data-bags]', list.length > 1 ? chipsHTML({ options: list, value: bag, attrOf: (o) => `data-act="bag" data-arg="${esc(o.id)}"` }) : '');
      const find = $('[data-find]'), long = things.length > cfg.many;
      if (long !== !!find.firstChild) find.innerHTML = long ? searchBoxHTML({ attr: 'data-q data-walk-skip', label: 'Find a thing', placeholder: 'Find a thing', value: query }) : '';
      const about = !bag ? (carried?.looking() ? LOOKING : EMPTY_CARRIED) : loadedFor !== bag ? 'Getting them…' : c ? (c.things.length ? '' : 'Nothing in this bag yet.') : shelfOf(bag)?.about || '';
      put('[data-about]', esc(about));
      put('[data-things]', all.slice(page * cfg.many, (page + 1) * cfg.many).map(cardHtml).join('') || (query ? '<p>Nothing by that name in this bag.</p>' : ''));
      const turn = (by, label, off) => (own.here() ? `<button type="button" class="n-btn" data-act="page" data-arg="${by}"${off ? ' disabled' : ''}>${label}</button>` : '');
      put('[data-pages]', pages() > 1 ? `${turn(-1, 'Previous page', !page)}<span>${page + 1} of ${pages()}</span>${turn(1, 'Next page', page >= pages() - 1)}` : '');
      put('[data-open]', openHtml());
      put('[data-said]', esc(said));
      if (was && !walk.current()) {
        const same = [...root.querySelectorAll('[data-act]')].find((b) => b.dataset.act === was[0] && b.dataset.arg === was[1] && !b.disabled);
        if (same) walk.light(same);
      }
      drawArt();
      own.changed();
    }

    /** One step of the light. With the page buttons on the bar, on past the last thing is the next page, and back from the first is the one before. */
    function stepOn(dir) {
      const lit = walk.current(), cards = () => walk.stops().filter((b) => b.dataset.act === 'thing');
      if (!own.here() && pages() > 1 && lit) {
        const more = page + dir >= 0 && page + dir < pages();
        if (dir > 0 && lit === walk.stops().at(-1)) {
          act('page', more ? 1 : -page);                                         // past the last page is the first again, from the top
          walk.light(more ? cards()[0] : walk.stops()[0]);
          return;
        }
        if (dir < 0 && more && lit === cards()[0]) { act('page', -1); walk.light(cards().at(-1)); return; }
      }
      if (dir > 0) walk.next(); else walk.prev();
    }

    async function use() {
      const c = carriedNow(), key = open;
      if (!c || !key || busy) return;
      busy = true; said = ''; render();
      const r = await carried.use(c.id, key);
      if (dead) return;
      busy = false; said = r.said;
      if (!things.some((t) => t.key === open)) open = null;      // used up
      render();
    }
    function act(what, arg) {
      if (dead) return;
      if (what === 'bag') { chosen = true; go(arg); return; }
      if (what === 'page') { page = Math.max(0, Math.min(pages() - 1, page + Number(arg))); open = null; render(); return; }
      if (what === 'close') { open = null; said = ''; render(); return; }
      if (what === 'use') { use(); return; }
      if (what !== 'thing') return;
      const t = things.find((x) => x.key === arg);
      if (!t) return;
      open = open === arg ? null : arg; said = '';
      render();
      if (!open || t.locked) return;       // a thing not unlocked yet is shown, and is not handed to anything
      ports?.emit('picked', t.label);
      try { bus?.publish?.(PICKED_TOPIC, { key: t.key, label: t.label, bag }); } catch (err) { console.error('inventory: picked', err); }
    }
    const onClick = (e) => { const b = e.target instanceof Element ? e.target.closest('[data-act]') : null; if (b && root.contains(b)) act(b.dataset.act, b.dataset.arg); };
    const onInput = (e) => { if (e.target.matches('[data-q]')) { query = e.target.value; page = 0; open = null; render(); } };
    const onKey = (e) => { if (e.target.matches('[data-q]') && e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation(); };      // letters typed are not the screen's keys
    function readSettings(s) {
      const v = s || {}, was = cfg.show;
      cfg = { show: v.show === 'carried' || shelfOf(v.show) ? v.show : DEFAULTS.show, many: [6, 12, 24, 48].includes(Number(v.many)) ? Number(v.many) : DEFAULTS.many,
        locked: typeof v.locked === 'boolean' ? v.locked : DEFAULTS.locked };
      return was !== cfg.show;
    }

    return {
      ...own.impl,
      __probe: () => ({ bag, page, open, query, said, busy, cfg: { ...cfg }, things: things.map((t) => ({ ...t })), lit: walk?.current()?.dataset || null }),
      __ready: () => ready,
      init() {
        ensureSortFilterCss(mount.ownerDocument);
        const href = new URL('../inventory.css', import.meta.url).href;
        mount.innerHTML = `<link rel="stylesheet" href="${esc(href)}"><div class="inv" role="group" aria-label="${TITLE}"><div class="inv-bags" data-bags></div><div data-find></div>`
          + '<p class="inv-about" data-about></p><div class="inv-things" data-things></div><div class="inv-row inv-pages" data-pages></div><div data-open></div><p class="inv-said" role="status" data-said></p></div>';
        root = mount.querySelector('.inv');
        root.addEventListener('click', onClick);
        root.addEventListener('input', onInput);
        root.addEventListener('keydown', onKey);
        walk = createControlWalk(root);
        offs.push(bindWalk(bus, TYPE, { next: () => stepOn(1), prev: () => stepOn(-1), select: () => walk.select() }));
        offs.push(bus.subscribe(`${TYPE}/page-next`, () => act('page', 1)));
        offs.push(bus.subscribe(`${TYPE}/page-prev`, () => act('page', -1)));
        offs.push(bus.subscribe(`${TYPE}/back`, () => { if (open) act('close'); else if (page) act('page', -1); }));
        if (ctx.rootBus) ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: INVENTORY_PORTS } });
        // What is unlocked is kept on the person, and a screen that has just started does not know who that is yet.
        // When the screen turns out to be somebody else's, what is unlocked is asked again, and the first person's is off the panel meanwhile.
        gates = forWhoever(ctx, {
          open: (who) => (typeof ctx.makeState === 'function' && typeof ctx.makeEvents === 'function'
            ? createUnlockGate({ makeState: ctx.makeState, makeEvents: ctx.makeEvents, bus, makePersonState: ctx.makePersonState || null, personId: who }) : null),
          arrived: (g) => {
            gate = g; gateDone = true;
            const off = gate?.subscribe(() => { if (!dead && bag && !carriedNow()) { loadedFor = null; go(); } });
            gate?.startPolling?.();
            return off;
          },
          left: () => {
            gate = null; gateDone = false;
            if (dead || !bag || carriedNow() || (loadedFor === bag && !things.some((t) => unlockableOf(t.key)))) return;
            things = []; loadedFor = null; open = null; said = '';
            go();
          },
        });
        carried = createCarried(ctx);
        readSettings(state?.get?.());
        own.set(state?.get?.());
        offs.push(carried.subscribe((bags) => {
          if (carried.looking() && !bags.length) {      // the screen changed hands: wait for theirs, and do not open a shelf for them meanwhile
            if (bag?.startsWith(CARRIED)) { bag = null; page = 0; open = null; query = ''; said = ''; things = []; loadedFor = null; }
            render();
          } else if (!bag || !bagsHere().some((b) => b.id === bag)) go(); else if (carriedNow()) { things = carriedNow().things; render(); } else render();
        }));
        const off = state?.subscribe?.((s) => { own.set(s); if (readSettings(s)) go(); else render(); });
        if (typeof off === 'function') offs.push(off);
        // DRAWN AT ONCE (2026-12-29: on the live site it was blank for 7 seconds, while it waited to know whose screen it was and what they had).
        // The names of the bags are there to press meanwhile. What is carried is still asked for before a bag is opened for somebody, so a panel
        // beside a game opens on its bag and not on a shelf; one they opened themselves stays open. A panel set to one shelf has nothing to wait for.
        if (shelfOf(cfg.show)) go(); else render();
        const opened = carried.load().catch((err) => console.error('inventory: carried', err)).then(() => {
          return dead ? null : go(chosen ? bag : bagsHere()[0]?.id);
        });
        ready = Promise.all([opened, gates.ready()]);
      },
      onResize() {},
      onHide() {},
      destroy() {
        dead = true;
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        root?.removeEventListener('click', onClick); root?.removeEventListener('input', onInput); root?.removeEventListener('keydown', onKey);
        for (const h of [walk, carried, gates]) { try { h?.destroy?.(); } catch { /* gone */ } }
        ports?.dispose(); ports = null;
        mount.innerHTML = '';
      },
    };
  },
);
