// modules/game_jam.js — THE GAME JAM, a module (type 'game_jam', row 2.767, beta): every game in it, a button to play each,
// a button to say "this is a favorite", and a search that knows who made each.
//
// Mike, 2026-12-24: each AI makes a small game and people play them. Nobody is cut (jam_games.js), so what was a vote is a favorite.
//
// Checked first (register, module catalog, repo): nothing here votes. This uses what there was: the games are ordinary modules,
// Play is the message "open <module>" already sends (voice_open.js), the walk is control_walk.js, and a vote is the person's own row.
//
// AS MANY FAVORITES AS YOU LIKE. Not pressing says nothing bad about a game, and there is no button that does. A person's favorites come
// first the next time the list opens, so a switch reaches them soonest; nothing moves while somebody is looking at it.
//
// THE COUNTS SHOW ONCE THIS PERSON HAS A FAVORITE, so nobody's first choice follows the others'. Numbers only, never who
// (web/server/game_jam.py). It can be changed whenever they like; taking the last one back hides the counts again.
//
// A MAKER'S NAME OPENS THEIR YEARBOOK ENTRY (makers.js). The names are for a pointer; a switch, which would have a third stop on every
// card for them, has one button at the top, Meet the makers, that goes through them all.
//
// Nothing here waits on anybody: left alone it is a list.

import { registerModule } from '../module.js';
import { authHeaders } from '../auth.js';
import { createState } from '../state.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { SPEECH_OPEN_TOPIC } from '../input_speech.js';
import { sortFilter, searchBoxHTML, selectHTML, ensureSortFilterCss } from '../sort_filter.js';
import { makerOf, makersIn, makerHTML, makerWords, MAKER_CSS } from '../makers.js';
import { isOffered } from '../modules_catalog.js';
import { JAM_GAMES, VOTES_KEY, RESULTS_URL, keptOf, withVote, countWords, byRound } from '../jam_games.js';

export const GAME_JAM_TYPE = 'game_jam';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STYLE = `
.gj-root{box-sizing:border-box;height:100%;overflow:auto;padding:12px 14px;color:var(--text);font:inherit}
.gj-root h3{margin:0 0 4px;font-size:1.15rem}
.gj-root h4{margin:18px 0 8px;font-size:1.05rem}
.gj-tools{margin:0 0 12px}
.gj-tools .sf-search,.gj-tools .sf-select{min-height:44px;box-sizing:border-box}
.gj-list[hidden],.gj-game[hidden]{display:none}
.gj-note{margin:0 0 10px;color:var(--text-muted)}
.gj-list{list-style:none;margin:0;padding:0;display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr))}
.gj-game{display:flex;flex-direction:column;gap:4px;padding:12px;border-radius:12px;background:var(--surface);border:1px solid var(--border)}
.gj-game b{font-size:1.1rem}
.gj-by,.gj-count{color:var(--text-muted);font-size:.95rem}
.gj-by button{font:inherit;color:inherit;background:none;border:0;padding:10px 4px;margin:-10px -4px;text-decoration:underline;cursor:pointer}
.gj-by button:focus-visible{outline:3px solid var(--focus,currentColor)}
.gj-root .mkr-acts button{min-height:48px}
.gj-root .mkr-acts button.is-scan,.gj-meet.is-scan{outline:3px solid var(--scan-ring,var(--highlight));outline-offset:2px}
.gj-meet{min-height:44px;margin:0 0 12px}
.gj-line{flex:1}
.gj-acts{display:flex;gap:8px;margin-top:6px}
.gj-acts button{flex:1;min-height:44px;padding:6px 10px;border-radius:10px;border:1px solid var(--see-line,var(--border));background:var(--see-btn-on,var(--surface-raised,var(--surface)));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:var(--text);font:inherit;cursor:pointer}
.gj-acts button[aria-pressed="true"]{border:3px solid var(--highlight,currentColor);font-weight:700}
.gj-acts button:disabled{cursor:default;color:var(--text-muted)}
.gj-acts button.is-scan{outline:3px solid var(--scan-ring,var(--highlight));outline-offset:2px}
`;

registerModule(
  { type: GAME_JAM_TYPE, title: 'Game jam', core: 'new', dependsOn: 'server', importance: 'optional',
    description: 'small new things to try, each made by a different AI' },
  (ctx) => {
    const { mount, bus } = ctx;
    const games = Array.isArray(ctx.jamGames) ? ctx.jamGames : JAM_GAMES.filter((g) => isOffered(g.type));     // `jamGames`: a suite's own list
    const doc = mount.ownerDocument;
    const goTo = ctx.navigate || ((url) => { doc.defaultView.location.href = url; });
    // WHO IS VOTING. The screen's person; or, tried on the Modules page or Home, the person the page says is looking (kiosk.js
    // `personHost`). Without that, somebody signed in was asked to sign in there, and the button did nothing (Mike, 2026-12-24).
    const page = !ctx.personId && ctx.personHost?.personId ? ctx.personHost : null;
    const user = page ? page.user ?? page.history?.user : ctx.user;
    function votesRow() {
      if (!page) return ctx.personId && typeof ctx.makePersonState === 'function' ? ctx.makePersonState(ctx.personId, VOTES_KEY) : null;
      if (typeof page.state === 'function') return page.state(page.personId, VOTES_KEY);
      const h = page.history;
      return h?.personStateURL ? createState({ url: h.personStateURL(page.personId, VOTES_KEY), user: h.user, push: h.push }) : null;
    }
    let query = '', maker = 'any', nothing = false, first = new Set();     // what is searched for; the favorites as the list opened
    let list = null, card = null, meeting = '', at = 0, lastSaid = null;     // the list; the entry over it, whose it is, and where the list was
    let root = null, walk = null, row = null, ready = false, results = null, gone = false, note = '';
    const offs = [];

    const rowData = () => { try { return row?.get?.() || {}; } catch { return {}; } };
    const kept = () => new Set(keptOf(rowData(), games));

    async function readResults() {
      const f = ctx.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
      if (!f || !row) return;
      try {
        const res = await f(RESULTS_URL, { headers: authHeaders(user), credentials: 'same-origin' });
        if (!res.ok) throw new Error(`${RESULTS_URL} -> ${res.status}`);
        results = await res.json();
      } catch (err) { results = null; console.warn('game jam: the counts', err); }
      if (!gone) paint();
    }

    const FACETS = [{ id: 'by', any: 'any', test: (g, v) => g.by === v }];
    function draw() {
      first = kept();
      const inOrder = [...games.filter((g) => first.has(g.type)), ...games.filter((g) => !first.has(g.type))];
      const makers = [...new Set(games.map((g) => g.by))].sort((a, b) => a.localeCompare(b));
      // The search is for a keyboard and is not a stop for a switch, as everywhere it is used. One or two things need no search.
      const tools = games.length < 3 ? '' : `<div class="sf-tools gj-tools">${searchBoxHTML({ attr: 'data-jam-q data-walk-skip', label: 'Search by name or maker', placeholder: 'Search by name or maker', value: query })}${
        selectHTML({ attr: 'data-jam-by data-walk-skip', label: 'Made by', options: [{ id: 'any', label: 'Made by anyone' }, ...makers.map((m) => ({ id: m, label: `Made by ${m}` }))], value: maker })}</div>`;
      const byWords = (g) => { const m = makerOf(g.by); return m ? `by <button type="button" data-walk-skip data-maker="${esc(g.by)}" title="“${esc(m.quote)}”">${esc(g.by)}</button>` : `by ${esc(g.by)}`; };
      list.innerHTML = `<h3>Game jam</h3><p class="gj-note" data-note role="status"></p>${tools}${makersIn(games).length ? `<button type="button" class="n-btn gj-meet" data-maker="${esc(makersIn(games)[0])}">Meet the makers</button>` : ''}
        ${byRound(inOrder).map((r, _, all) => `${all.length > 1 ? `<h4>${esc(r.title)}</h4>` : ''}<ul class="gj-list" data-round="${r.round}">${r.games.map((g) => `<li class="gj-game" data-game="${esc(g.type)}">
          <b>${esc(g.title)}</b><span class="gj-by">${byWords(g)}</span><span class="gj-line">${esc(g.line)}</span>
          <span class="gj-count" data-count></span>
          <span class="gj-acts"><button type="button" data-play="${esc(g.type)}" data-help="${r.open} ${esc(g.title)}">${r.open}</button>
          <button type="button" data-keep="${esc(g.type)}" aria-pressed="false" data-help="Make ${esc(g.title)} a favorite"></button></span></li>`).join('')}</ul>`).join('')}`;
      paint();
      narrow();
    }
    /** Only what is searched for shows. The cards stay where they are, so nothing under a finger or the light is swapped. */
    function narrow() {
      const hits = new Set(sortFilter(games, { query, text: (g) => `${g.title} ${g.by} ${g.line} ${g.type}`, facets: FACETS, picked: { by: maker } }).map((g) => g.type));
      for (const li of root.querySelectorAll('[data-game]')) li.hidden = !hits.has(li.dataset.game);
      for (const ul of root.querySelectorAll('[data-round]')) {
        const none = !ul.querySelector('[data-game]:not([hidden])');
        ul.hidden = none;
        if (ul.previousElementSibling?.tagName === 'H4') ul.previousElementSibling.hidden = none;
      }
      nothing = games.length > 0 && !hits.size;
      paint();
    }
    // The words change in place and the buttons stay, so the lit one stays lit and a press never lands on a new button.
    function paint() {
      if (!root) return;
      const mine = kept();
      root.querySelector('[data-note]').textContent = note || (nothing ? 'Nothing here goes by that.' : !games.length ? 'No games yet. They will be here soon.'
        : !row ? 'Try any of them. Sign in to keep favorites.'
          : mine.size ? 'Your favorites are saved. They come first next time.' : 'Try any of them, and mark the ones you like.');
      for (const li of root.querySelectorAll('[data-game]')) {
        const type = li.dataset.game;
        const on = mine.has(type);
        const b = li.querySelector('[data-keep]');
        b.textContent = on ? '★ Favorite' : '☆ Favorite';
        b.setAttribute('aria-pressed', String(on));
        b.disabled = !row || !ready;
        li.querySelector('[data-count]').textContent = mine.size && results
          ? countWords(Number(results.games?.[type]) || 0) : '';
      }
    }

    /** The yearbook entry, in place of the list. '' goes back, to where the list was. */
    function meet(name) {
      if (name && !meeting) at = root.scrollTop;
      meeting = makerOf(name) ? name : '';
      list.hidden = !!meeting; card.hidden = !meeting;
      card.innerHTML = meeting ? makerHTML(meeting, { games, more: makersIn(games).length > 1, open: (g) => byRound([g])[0]?.open || 'Open' }) : '';
      root.scrollTop = meeting ? 0 : at;
    }
    function makerAct(b) {
      const act = b.dataset.makerAct;
      if (act === 'back') meet('');
      else if (act === 'open') play(b.dataset.v);
      else if (act === 'next') { const all = makersIn(games); meet(all[(all.indexOf(meeting) + 1) % all.length]); }
      else if (act === 'say') {
        try { if (lastSaid != null) ctx.output?.cancel?.(lastSaid); lastSaid = ctx.output?.say?.(makerWords(meeting, games), { source: GAME_JAM_TYPE }) ?? null; }
        catch (err) { console.error('game jam: say', err); }
      }
    }
    function play(type) {
      let taken = false;
      try { bus?.publish?.(SPEECH_OPEN_TOPIC, { module: type, place: 'full', source: GAME_JAM_TYPE, backTo: 'Game jam', claim: () => { taken = true; } }); }
      catch (err) { console.error('game jam: play', err); }
      // Nobody answered: this is not a screen (Home's editor, a preview), so the game's own page opens.
      if (!taken) goTo(`/modules.html?m=${encodeURIComponent(type)}&from=${GAME_JAM_TYPE}`);
    }
    async function vote(type) {
      if (!row || !ready) return;
      note = '';
      row.set({ votes: withVote(rowData(), type, !kept().has(type)) });
      paint();
      try { await row.flush?.(); } catch (err) {
        console.error('game jam: vote', err);
        note = 'That is not saved yet. It will be tried again.';
        if (!gone) paint();
        return;
      }
      await readResults();       // after the save, so this vote is in the count
    }
    const onClick = (e) => {
      const b = e.target.closest?.('button');
      if (!b || b.disabled) return;
      if (b.dataset.makerAct) makerAct(b);
      else if (b.dataset.maker) meet(b.dataset.maker);
      else if (b.dataset.play) play(b.dataset.play);
      else if (b.dataset.keep) vote(b.dataset.keep);
    };

    return {
      async init() {
        const style = doc.createElement('style');
        style.textContent = STYLE + MAKER_CSS;
        root = doc.createElement('div');
        root.className = 'gj-root';
        list = doc.createElement('div'); card = doc.createElement('div'); card.hidden = true;
        root.append(list, card);
        mount.append(style, root);
        root.addEventListener('click', onClick);
        root.addEventListener('input', (e) => { if (e.target.matches?.('[data-jam-q]')) { query = e.target.value; narrow(); } });
        root.addEventListener('change', (e) => { if (e.target.matches?.('[data-jam-by]')) { maker = e.target.value; narrow(); } });
        ensureSortFilterCss(doc);
        try { row = votesRow() || null; }
        catch (err) { console.error('game jam: the votes', err); }
        draw();
        walk = createControlWalk(root);
        offs.push(bindWalk(bus, GAME_JAM_TYPE, walk));
        if (!row) return;
        // No voting until the row is read: a press on a row not read yet would save over the votes already in it.
        try { await row.load?.(); ready = true; } catch (err) { console.error('game jam: load', err); note = 'Your favorites could not be read just now.'; }
        if (gone) return;
        try { const off = row.subscribe?.(() => paint()); if (typeof off === 'function') offs.push(off); } catch { /* no updates */ }
        if (kept().size && !root.querySelector('.is-scan')) draw(); else paint();     // favorites first, unless somebody is already in the list
        await readResults();
      },
      onShow() { readResults(); },
      onHide() {},
      onResize() {},
      destroy() {
        gone = true;
        for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
        try { if (lastSaid != null) ctx.output?.cancel?.(lastSaid); } catch { /* gone */ }
        try { walk?.destroy(); } catch { /* gone */ }
        try { row?.destroy?.(); } catch { /* gone */ }
        mount.innerHTML = '';
        root = null;
      },
      __probe: () => ({ meeting, ready, results, kept: [...kept()], note: root?.querySelector('[data-note]')?.textContent || '' }),
    };
  },
);
