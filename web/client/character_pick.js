// character_pick.js — WHO WILL YOU BE? The part of a game's start page every game with players can use (row 2.917, beta): "Use my own character", or "Change it
// for this game", with the ones they have kept, a ready-made one, and a class; and a changed one can be kept for another day. What a character is: characters.js.
//
// Mike, 2026-12-30: "just go, okay, use my defaults, use my user settings. And then that could be another button like customize for this game".
//
// THE GAME DRAWS THE PAGE AND KEEPS THE CHOICE, and this says what is on it, so its buttons are the game's own: they look like the rest, and one switch, a key,
// a tap, and a spoken word reach them as they reach the others. A game does these things:
//   const pick = createCharacterPick({ ctx, button, players, get, set, render, avatars, ... })
//   pick.rowsHtml()      on its start page              pick.open() ? pick.pageHtml() : ...      instead of its start page
//   pick.act(a, arg)     first, for every press: true when it was one of these                   pick.back()   true when it had somewhere to go back to
//   pick.drawn(root)     after it has drawn, and not drawing over it while pick.busy(): the Avatar maker is open in the page, to make a look for this game
//   pick.verb(v)         first, for next, prev, and select: true when the Avatar maker had it
//   pick.now(p)          who that player is: { look, figure, playsAs, name, mine }; pick.faceHtml(p) their face
// CHANGING ONE HERE CHANGES NOTHING OF THEIRS. Only "Keep" writes on a person, and only on whoever this screen is for.
// `get()` is { [player id]: 'mine' | character }, the game's to save. Nobody in it is their own character.
import { personOfPlayer } from './adaptive_play.js';
import { characterFace, characterWords, cleanCharacter, nameFor, openCharacters, NAME_MOST } from './characters.js';
import { avatarHtml } from './avatar_display.js';
import { LOOKS } from './player_looks.js';
import { CLASSES, aClass, classOf } from './player_classes.js';
import { keepPlays } from './person_class.js';
import { POINTS, bestWords, cleanStats, movePoint, sameStats, spreadFor, statsHtml, total } from './player_stats.js';
import { levelWords, openLevel, pointsAt } from './player_level.js';
import { mountModule, extendCtx } from './module.js';
import { memoryState } from './memory_state.js';
import { createBus } from './bus.js';
import { esc } from './esc.js';

const STYLE_ID = 'character-pick-style';
const CSS = `
.cp-who{display:flex;flex-wrap:wrap;gap:.5rem;justify-content:center;align-items:center}
.cp-face{display:inline-grid;place-items:center;width:52px;height:52px;border-radius:50%;overflow:hidden;line-height:0;background:var(--surface);flex:none;font-weight:800}
.cp-face>*{display:block !important;width:100% !important;height:100% !important;margin:0 !important}
.cp-face[data-big]{width:96px;height:96px}
.cp-words{font-weight:700;text-align:left;line-height:1.25}
.cp-words small{display:block;font-weight:400}
.cp-who button small{display:block;font-size:.8em;font-weight:400;line-height:1.2}
.cp-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(6.5rem,7.4rem));justify-content:center;gap:.5rem;width:min(100%,56rem)}
.cp-tiles[data-wide]{grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))}
.cp-tiles button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.2rem;padding:.4rem .3rem;min-width:0;white-space:normal;line-height:1.15}
.cp-tiles:not([data-wide]) button{font-size:15px}
.cp-tiles .cp-face{width:64px;height:64px}
.cp-tiles small{font-weight:400;font-size:.8em}
.cp-who [aria-pressed="true"],.cp-tiles [aria-pressed="true"]{outline:4px solid var(--text-strong,currentColor);outline-offset:-5px}
.cp-make{width:min(100%,60rem);height:min(34rem,78vh);text-align:left}
.cp-name{display:flex;flex-wrap:wrap;gap:.5rem;justify-content:center;align-items:center}
.cp-name input{font:inherit;min-height:44px;padding:0 .6rem;border-radius:.5rem;border:1px solid var(--border);background:var(--surface);color:var(--text)}
`;

/**
 *   button(act, label, { arg, pressed, main, name })   the game's own button
 *   players()        who is playing, as the game has them: { id, name, personId }
 *   avatars          avatar_display.js's cache, or a function that gives it, or null
 *   fallback(p)      the look of somebody with no avatar: a ready-made one, or '' for the game's own letter
 *   letter(p)        a game that has a letter for a player: its markup. Then "Just the letter" is one of the choices
 *   allow(look)      may this ready-made one be picked here? (Not somebody they are about to meet)
 *   classes          the game does something with a class: a line for each, { knight: '...' }. Left out, a class is not asked about
 *   stats            the game does something with stats (player_stats.js): what each is good for here, { strong: '...' }. Left out, they are not asked about
 *   even             () => true when everybody starts even here: the points a level gave are left out
 *   classWords       a line to say with the classes, or a function that gives it
 *   lock             true for a game being made: nothing is kept on anybody from there
 */
export function createCharacterPick({ ctx, button, players, get, set, render, avatars = null, fallback = () => '', letter = null, allow = () => true, classes = null, stats = null, even = () => false, classWords = '', lock = false, idOf: whoIs = null }) {
  let who = null, page = 'main', typed = '', note = '', dead = false;
  const kept = new Map(), cache = () => (typeof avatars === 'function' ? avatars() : avatars);
  /** The person a player is, or null for a guest. */
  const idOf = (p) => (whoIs ? whoIs(p) : null) || personOfPlayer(p, ctx.personId || null);
  const viewOf = (p) => { try { return (idOf(p) && cache()?.get(idOf(p))) || null; } catch (err) { console.error('character pick: avatar', err); return null; } };
  const hasOwn = (p) => ['figure', 'drawn', 'picture'].includes(viewOf(p)?.show);
  const ownClass = (p) => viewOf(p)?.playsAs || '';
  // Their level (player_level.js) says how many points there are to give. What they have already given is not taken back for not knowing the level yet.
  const levels = new Map();
  function levelOf(p) {
    const id = stats && !lock && !even() ? idOf(p) : null;
    if (!id) return null;
    if (!levels.has(id)) levels.set(id, openLevel(ctx, id, () => { if (!dead && who) render(); }));
    return levels.get(id).now();
  }
  const pointsOf = (p) => pointsAt(levelOf(p)?.level || 1), most = () => (even() ? POINTS : Infinity);
  const ownStats = (p) => cleanStats(viewOf(p)?.playsStats, most());
  /** Some of theirs are left out here, so what is here is not kept in place of them. */
  const cutHere = (p) => { const st = even() && cleanStats(viewOf(p)?.playsStats); return !!st && total(st) > POINTS; };
  const mineOf = (p) => ({ look: hasOwn(p) ? 'own' : fallback(p), playsAs: ownClass(p), stats: ownStats(p), mine: true });
  const isMine = (p) => { const c = get()[p.id]; return !c || c === 'mine'; };
  /** Who this player is in this game. */
  function now(p) {
    if (isMine(p)) return mineOf(p);
    const c = cleanCharacter(get()[p.id]), mine = mineOf(p), ok = c.look && (c.look === 'own' ? hasOwn(p) : c.look === 'initial' ? !!letter : allow(c.look));
    return { ...c, look: c.figure || ok ? c.look : mine.look, playsAs: c.playsAs ?? mine.playsAs, stats: c.stats === undefined ? mine.stats : cleanStats(c.stats, most()), mine: false };
  }
  const markup = (p, c) => (c.figure || !['own', 'initial', ''].includes(c.look) ? characterFace(c) : c.look === 'own' ? avatarHtml(viewOf(p), { size: '64px', personId: idOf(p) }) : '');
  /** Their face with nothing round it, or '' when the game draws a letter. */
  const faceHtml = (p) => markup(p, now(p));
  const face = (p, c, big = false) => { const html = markup(p, c) || letter?.(p) || ''; return html && `<span class="cp-face"${big ? ' data-big' : ''} aria-hidden="true">${html}</span>`; };
  const many = () => players().length > 1;
  const lookWords = (p, c) => (c.figure ? nameFor(c) : c.look === 'own' ? (many() ? 'Own avatar' : 'Yourself') : c.look === 'initial' || !c.look ? (letter ? 'Just the letter' : 'Yourself') : LOOKS.find((l) => l.id === c.look)?.name || '');
  const wordsOf = (p, c) => [c.name || lookWords(p, c), classes ? aClass(c.playsAs) : ''].filter(Boolean).join(', ');
  const isScreens = (p) => !lock && !!ctx.personId && idOf(p) === ctx.personId && typeof ctx.makePersonState === 'function';

  function charactersOf(p) {
    const id = idOf(p);
    if (lock || !id || typeof ctx.makePersonState !== 'function') return null;
    if (!kept.has(id)) kept.set(id, openCharacters(ctx, id, () => { if (!dead && who) render(); }));
    return kept.get(id);
  }
  const player = () => players().find((p) => p.id === who) || null;
  const change = (p, patch) => { const { mine, name, ...c } = now(p); set({ ...get(), [p.id]: { ...cleanCharacter(c), ...patch } }); };

  /** One player's row: who they are, and the two ways on. */
  function rowHtml(p) {
    ensureStyle();
    const c = now(p), of = many() ? `${p.name || 'You'}: ` : '';
    return `<div class="cp-who" role="group" aria-label="${esc(many() ? `Who ${p.name || 'you'} will be` : 'Who you will be')}">${face(p, c)}<span class="cp-words">${many() ? esc(p.name || 'You') : 'You are'}<small>${esc(wordsOf(p, c))}</small></span>`
      + button('cp-mine', many() ? 'Own character' : 'Use my own character', { arg: p.id, pressed: isMine(p), name: `${of}use own character` })
      + `${button('cp-change', many() ? 'Change' : 'Change it for this game', { arg: p.id, pressed: !isMine(p), name: `${of}change it for this game` })}</div>`;
  }
  const rowsHtml = () => players().map(rowHtml).join('');
  /** What "in every game" would keep, in words: '' when it is what they have already. */
  function alwaysWords(p, c) {
    const cls = !!classes && c.playsAs !== ownClass(p), st = !!stats && !cutHere(p) && !sameStats(c.stats, ownStats(p)), be = c.playsAs ? `Be ${aClass(c.playsAs)}` : 'Have no class';
    return cls && st ? `${be}, with ${c.stats ? 'these stats' : 'no stats'}, in every game` : cls ? `${be} in every game` : st ? `Have ${c.stats ? 'these stats' : 'no stats'} in every game` : '';
  }
  function pageHtml() {
    ensureStyle();
    const p = player(); if (!p) return '';
    const c = now(p), title = (before, after) => `<h2>${before} ${many() ? esc(p.name || 'you') : 'you'} ${after}</h2>`;
    if (page === 'make') return `${title('What will', 'look like?')}<div class="cp-make" data-cp-make></div>`;
    if (page === 'look') {
      const taken = new Set(players().filter((x) => x.id !== p.id).map((x) => now(x)).filter((x) => !x.figure).map((x) => x.look));
      const one = (id, name, html) => button('cp-be', `<span class="cp-face" aria-hidden="true">${html}</span><span>${esc(name)}</span>`, { arg: id, pressed: !c.figure && c.look === id, main: !c.figure && c.look === id });
      return `${title('What will', 'look like?')}<div class="cp-tiles">${button('cp-make', c.figure ? `${face(p, c)}<span>Change this one</span>` : '<span class="cp-face" aria-hidden="true">+</span><span>Make one</span>', { pressed: !!c.figure, main: !!c.figure })}${hasOwn(p) ? one('own', 'Own avatar', markup(p, { look: 'own' })) : ''}${letter ? one('initial', 'Just the letter', letter(p)) : ''}`
        + `${LOOKS.filter((l) => allow(l.id) && !taken.has(l.id)).map((l) => one(l.id, l.name, characterFace({ look: l.id }))).join('')}</div>${button('cp-back', 'Back')}`;
    }
    if (page === 'class') {
      const one = (id, name, about) => button('cp-play', `${esc(name)}<small>${esc(about)}</small>`, { arg: id || 'none', pressed: c.playsAs === id, main: c.playsAs === id });
      return `${title('What will', 'be?')}<p>For this game. Nobody needs a class.${esc((typeof classWords === 'function' ? classWords() : classWords).replace(/^(?=.)/, ' '))}</p><div class="cp-tiles" data-wide>${one('', 'No class', 'Play as you always have.')}`
        + `${CLASSES.map((k) => one(k.id, k.name, `${k.about} Carries ${k.carries}. ${classes[k.id] || ''}`)).join('')}</div>${button('cp-back', 'Back')}`;
    }
    if (page === 'stats') {
      const cls = classOf(c.playsAs), usual = spreadFor(c.playsAs);
      return `${title('What will', 'be good at?')}<p>For this game. Nobody needs stats.${even() ? ' Everybody starts even here, so points from levels are left out.' : levelOf(p) ? ` ${levelWords(levelOf(p))}` : ''}</p>${c.stats ? statsHtml(button, c.stats, { points: pointsOf(p), notes: stats }) : ''}<div class="cp-who">${button('cp-back', c.stats ? 'Done' : 'Back', { main: !!c.stats })}`
        + `${c.stats ? '' : button('cp-usual', 'Use stats', { main: true })}${c.stats && !sameStats(c.stats, usual) ? button('cp-usual', cls ? `As ${aClass(cls.id)} usually is` : 'Start again') : ''}${c.stats ? button('cp-nostats', 'No stats') : ''}</div>`;
    }
    const all = charactersOf(p), list = all?.list() || [], inUse = get()[p.id]?.kept, on = list.find((x) => x.id === inUse);
    const tiles = list.map((x) => button('cp-use', `${face(p, { ...x, look: x.look || 'own' })}<span>${esc(x.name)}</span>${classes && x.playsAs ? `<small>${esc(classOf(x.playsAs).name)}</small>` : ''}`, { arg: x.id, pressed: x.id === inUse, name: characterWords(x) })).join('');
    return `${title('Who will', 'be?')}<div class="cp-who">${face(p, c, true)}<span class="cp-words">${esc(wordsOf(p, c))}<small>${isMine(p) ? 'Your own character' : 'For this game'}</small></span></div>`
      + (tiles ? `<p>Kept before:</p><div class="cp-tiles">${tiles}</div>` : '')
      + `<div class="cp-who">${button('cp-done', 'Done', { main: true })}${button('cp-look', `Look<small>${esc(lookWords(p, c))}</small>`)}${classes ? button('cp-class', `Class<small>${esc(classOf(c.playsAs)?.name || 'none')}</small>`) : ''}${stats ? button('cp-stats', `Stats<small>${esc(c.stats ? bestWords(c.stats) || 'like anybody' : 'none')}</small>`) : ''}`
      + `${isMine(p) ? '' : button('cp-mine', 'Back to my own character', { arg: p.id })}</div>`
      + (isScreens(p) && !isMine(p) ? `<div class="cp-name">${on ? button('cp-forget', `Forget ${esc(on.name)}`, { arg: on.id })
        : all?.room() ? `<label>Name <input type="text" data-cp-name maxlength="${NAME_MOST}" autocomplete="off" value="${esc(typed)}" placeholder="${esc(nameFor(c))}"></label>${button('cp-keep', 'Keep this character')}` : '<span>There is no room to keep another. Forget one first.</span>'}`
        + `${alwaysWords(p, c) ? button('cp-always', alwaysWords(p, c)) : ''}</div>` : '')
      + (note ? `<p role="status">${esc(note)}</p>` : '');
  }
  // ---- making a look: the Avatar maker itself, on a row that is not anybody's ----
  let maker = null, box = null;
  function stopMaking() { const m = maker; maker = null; box = null; try { m?.inst?.destroy(); } catch (err) { console.error('character pick: maker', err); } }
  /** After the game has drawn its page. */
  function drawn(root) {
    if (page !== 'make' || !who) { if (maker) stopMaking(); return; }
    const at = root.querySelector('[data-cp-make]'), p = player();
    if (!at || !p || at === box) return;
    stopMaking(); box = at;
    const mine = maker = { bus: createBus(), inst: null }, c = now(p), own = viewOf(p), from = c.figure || (own?.show === 'figure' ? own.figure : null);
    // Its buttons are its own, so a press on one is not also a press on the game's.
    at.addEventListener('click', (e) => e.stopPropagation());
    const done = (figure) => queueMicrotask(() => {      // after the press that said so has finished
      if (dead || maker !== mine) return;
      stopMaking(); page = figure ? 'main' : 'look';
      if (figure) { const { mine: was, name, ...rest } = now(p); set({ ...get(), [p.id]: { ...cleanCharacter({ ...rest, look: '' }), figure } }); }
      render();
    });
    import('./modules/avatar.js').then(() => {
      if (dead || maker !== mine) return;
      mine.inst = mountModule('avatar', extendCtx(ctx, { mount: at, bus: mine.bus, personId: null, makePersonState: null, events: null, instanceId: `${ctx.instanceId || 'game'}:character`,
        state: memoryState({ avatar: from ? { use: 'figure', figure: from } : {} }), makeFigure: { done } }));
      mine.inst.init();
    }).catch((err) => { console.error('character pick: maker', err); done(null); });
  }
  const busy = () => !!maker && !!box?.isConnected;
  function verb(v) { if (!busy()) return false; maker.bus.publish(`avatar/${v}`, {}); return true; }
  function close() { stopMaking(); who = null; page = 'main'; typed = ''; note = ''; }
  function act(a, arg) {
    if (!/^(cp|stat)-/.test(a)) return false;
    note = '';
    if (a === 'cp-mine') { set({ ...get(), [arg]: 'mine' }); typed = ''; } else if (a === 'cp-change') { close(); who = arg; const p = player(); if (p) charactersOf(p); }
    const p = player();
    if (p) {
      if (a === 'cp-look' || a === 'cp-class' || a === 'cp-stats' || a === 'cp-make') page = a.slice(3);
      else if (a === 'cp-back') page = 'main';
      else if (a === 'cp-done') close();
      else if (a === 'cp-be') { const { figure, name, ...rest } = cleanCharacter(now(p)); set({ ...get(), [p.id]: { ...rest, look: arg } }); page = 'main'; }
      else if (a === 'cp-play') {      // stats nobody has moved go with the class
        const c = now(p), id = arg === 'none' ? '' : arg; change(p, { playsAs: id, ...(stats && c.stats && sameStats(c.stats, spreadFor(c.playsAs)) ? { stats: spreadFor(id) } : {}) }); page = 'main';
      } else if (a === 'cp-usual') change(p, { stats: spreadFor(now(p).playsAs) });
      else if (a === 'cp-nostats') { change(p, { stats: null }); page = 'main'; }
      else if ((a === 'stat-less' || a === 'stat-more') && now(p).stats) change(p, { stats: movePoint(now(p).stats, arg, a === 'stat-more' ? 1 : -1, pointsOf(p)) });
      else if (a === 'cp-use') { const c = charactersOf(p)?.list().find((x) => x.id === arg); if (c) set({ ...get(), [p.id]: { ...cleanCharacter(c), kept: c.id } }); }
      else if (a === 'cp-keep' && isScreens(p)) {
        const { mine, ...c } = now(p), one = { ...c, name: typed.trim() || nameFor(c) }, id = charactersOf(p)?.keep(one);
        if (id) { set({ ...get(), [p.id]: { ...cleanCharacter(one), kept: id } }); note = `Kept: ${nameFor(cleanCharacter(one))}.`; typed = ''; } else note = 'That could not be kept just now.';
      } else if (a === 'cp-forget') { charactersOf(p)?.forget(arg); const { kept: gone, ...c } = get()[p.id] || {}; set({ ...get(), [p.id]: c }); note = 'Forgotten. You are still that character in this game.'; }
      else if (a === 'cp-always' && isScreens(p)) {
        const c = now(p);
        keepPlays(ctx, idOf(p), { ...(classes ? { playsAs: c.playsAs } : {}), ...(stats && !cutHere(p) ? { stats: c.stats } : {}) }).then((ok) => {
          if (dead) return;
          if (ok && !c.figure && c.look === mineOf(p).look) set({ ...get(), [p.id]: 'mine' });      // that is who they are now, so the game follows it again
          note = !ok ? 'That could not be saved just now.' : `Kept. ${classes ? (c.playsAs ? `You are ${aClass(c.playsAs)} in every game that knows about classes.` : 'You have no class now.') : ''}`; render(); });
      }
    }
    render();
    return true;
  }
  function ensureStyle() { const d = globalThis.document; if (d && !d.getElementById(STYLE_ID)) d.head.append(Object.assign(d.createElement('style'), { id: STYLE_ID, textContent: CSS })); }
  return {
    now, faceHtml, rowHtml, rowsHtml, drawn, busy, verb, pageHtml, act, idOf, hasOwn,
    /** Is its page the one to draw? Somebody who has stopped playing has none. */
    open: () => { if (who && !player()) close(); return !!who; },
    page: () => page, close,
    /** After a game: read everybody's level again. */
    levelsAgain() { for (const l of levels.values()) l.read(); },
    back() { if (!who) return false; if (verb('back')) return true; if (page !== 'main') page = 'main'; else close(); render(); return true; },
    /** Hear what is typed for a name, so a page drawn again keeps it. */
    bind(root) { const f = (e) => { if (e.target?.matches?.('[data-cp-name]')) typed = e.target.value; }; root.addEventListener('input', f); return () => root.removeEventListener('input', f); },
    destroy() { dead = true; stopMaking(); for (const k of [...kept.values(), ...levels.values()]) k.destroy(); kept.clear(); levels.clear(); },
  };
}
