// modules/game_jam.js — THE GAME JAM, a module (type 'game_jam', row 2.767, beta): every game in it, a button to play each,
// and a button to say "keep this one".
//
// Mike, 2026-12-24: each AI makes a small game, people play them and vote, and the losers get cut.
//
// Checked first (register, module catalog, repo): nothing here votes. This uses what there was: the games are ordinary modules,
// Play is the message "open <module>" already sends (voice_open.js), the walk is control_walk.js, and a vote is the person's own row.
//
// KEEP AS MANY AS YOU LIKE, argued. FOR one favorite each: a clear winner. AGAINST, and it wins: the question is which to cut,
// and with a few voters one favorite each says nothing about the rest. A yes or no for each game puts them all in order. Not
// pressing says nothing bad about a game either, so there is no "cut" button to press at somebody's work.
//
// THE COUNTS SHOW ONCE THIS PERSON HAS VOTED, so nobody's first choice follows the others'. Numbers only, never who
// (web/server/game_jam.py). A vote can be changed whenever they like; taking the last one back hides the counts again.
//
// Nothing here waits on anybody: left alone it is a list.

import { registerModule } from '../module.js';
import { authHeaders } from '../auth.js';
import { createState } from '../state.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { SPEECH_OPEN_TOPIC } from '../input_speech.js';
import { JAM_GAMES, VOTES_KEY, RESULTS_URL, keptOf, withVote, countWords, byRound } from '../jam_games.js';

export const GAME_JAM_TYPE = 'game_jam';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STYLE = `
.gj-root{box-sizing:border-box;height:100%;overflow:auto;padding:12px 14px;color:var(--text);font:inherit}
.gj-root h3{margin:0 0 4px;font-size:1.15rem}
.gj-root h4{margin:18px 0 8px;font-size:1.05rem}
.gj-note{margin:0 0 10px;color:var(--text-muted)}
.gj-list{list-style:none;margin:0;padding:0;display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr))}
.gj-game{display:flex;flex-direction:column;gap:4px;padding:12px;border-radius:12px;background:var(--surface);border:1px solid var(--border)}
.gj-game b{font-size:1.1rem}
.gj-by,.gj-count{color:var(--text-muted);font-size:.95rem}
.gj-line{flex:1}
.gj-acts{display:flex;gap:8px;margin-top:6px}
.gj-acts button{flex:1;min-height:44px;padding:6px 10px;border-radius:10px;border:1px solid var(--border);background:var(--surface-raised,var(--surface));color:var(--text);font:inherit;cursor:pointer}
.gj-acts button[aria-pressed="true"]{border:3px solid var(--highlight,currentColor);font-weight:700}
.gj-acts button:disabled{cursor:default;color:var(--text-muted)}
.gj-acts button.is-scan{outline:3px solid var(--scan-ring,var(--highlight));outline-offset:2px}
`;

registerModule(
  { type: GAME_JAM_TYPE, title: 'Game jam', core: 'new', dependsOn: 'server', importance: 'optional',
    description: 'small new things to try, each made by a different AI, and a vote for the ones to keep' },
  (ctx) => {
    const { mount, bus } = ctx;
    const games = Array.isArray(ctx.jamGames) ? ctx.jamGames : JAM_GAMES;     // `jamGames`: a suite's own list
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

    function draw() {
      root.innerHTML = `<h3>Game jam</h3><p class="gj-note" data-note role="status"></p>
        ${byRound(games).map((r, _, all) => `${all.length > 1 ? `<h4>${esc(r.title)}</h4>` : ''}<ul class="gj-list">${r.games.map((g) => `<li class="gj-game" data-game="${esc(g.type)}">
          <b>${esc(g.title)}</b><span class="gj-by">by ${esc(g.by)}</span><span class="gj-line">${esc(g.line)}</span>
          <span class="gj-count" data-count></span>
          <span class="gj-acts"><button type="button" data-play="${esc(g.type)}" data-help="${r.open} ${esc(g.title)}">${r.open}</button>
          <button type="button" data-keep="${esc(g.type)}" aria-pressed="false" data-help="Vote to keep ${esc(g.title)}"></button></span></li>`).join('')}</ul>`).join('')}`;
      paint();
    }
    // The words change in place and the buttons stay, so the lit one stays lit and a press never lands on a new button.
    function paint() {
      if (!root) return;
      const mine = kept();
      root.querySelector('[data-note]').textContent = note || (!games.length ? 'No games yet. They will be here soon.'
        : !row ? 'Try any of them. Sign in to vote.'
          : mine.size ? 'Your votes are saved. You can change them.' : 'Try them, then keep the ones you like. Keep as many as you want.');
      for (const li of root.querySelectorAll('[data-game]')) {
        const type = li.dataset.game;
        const on = mine.has(type);
        const b = li.querySelector('[data-keep]');
        b.textContent = on ? '✓ Keeping it' : 'Keep it';
        b.setAttribute('aria-pressed', String(on));
        b.disabled = !row || !ready;
        li.querySelector('[data-count]').textContent = mine.size && results
          ? countWords(Number(results.games?.[type]) || 0) : '';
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
        note = 'That vote is not saved yet. It will be tried again.';
        if (!gone) paint();
        return;
      }
      await readResults();       // after the save, so this vote is in the count
    }
    const onClick = (e) => {
      const b = e.target.closest?.('button');
      if (!b || b.disabled) return;
      if (b.dataset.play) play(b.dataset.play);
      else if (b.dataset.keep) vote(b.dataset.keep);
    };

    return {
      async init() {
        const style = doc.createElement('style');
        style.textContent = STYLE;
        root = doc.createElement('div');
        root.className = 'gj-root';
        mount.append(style, root);
        root.addEventListener('click', onClick);
        try { row = votesRow() || null; }
        catch (err) { console.error('game jam: the votes', err); }
        draw();
        walk = createControlWalk(root);
        offs.push(bindWalk(bus, GAME_JAM_TYPE, walk));
        if (!row) return;
        // No voting until the row is read: a press on a row not read yet would save over the votes already in it.
        try { await row.load?.(); ready = true; } catch (err) { console.error('game jam: load', err); note = 'Your votes could not be read just now.'; }
        if (gone) return;
        try { const off = row.subscribe?.(() => paint()); if (typeof off === 'function') offs.push(off); } catch { /* no updates */ }
        paint();
        await readResults();
      },
      onShow() { readResults(); },
      onHide() {},
      onResize() {},
      destroy() {
        gone = true;
        for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
        try { walk?.destroy(); } catch { /* gone */ }
        try { row?.destroy?.(); } catch { /* gone */ }
        mount.innerHTML = '';
        root = null;
      },
      __probe: () => ({ ready, results, kept: [...kept()], note: root?.querySelector('[data-note]')?.textContent || '' }),
    };
  },
);
