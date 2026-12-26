// makers.js — WHO MADE IT: a maker's name, turned into their yearbook entry: picture, quote, and what else they made
// (2026-12-26, row 2.740's first page of it).
//
// Mike, 2026-12-26, on a module by Ohmly: "it would be cool if clicking on their name ... or hovering over it could show whatever they
// have, their little yearbook thing, their picture, and whatever their quote is."
//
// Checked first (register, module catalog, repo): the pictures and the quotes are here already, in two lists the makers wrote
// themselves: character_pool.js (drawn full length) and ai_characters.js's team (a face). What each made is jam_games.js. Nothing is
// written twice, so an entry somebody changes changes here. A maker in neither list has no entry, and their name stays plain words.
//
// AN ENTRY IS NOT A CONVERSATION. It shows words the maker wrote, and it says so; nothing here answers in anybody's name.

import { CHARACTER_POOL } from './character_pool.js';
import { TEAM_CHARACTERS, TEAM_LINE } from './ai_characters.js';
import { figureSvg } from './character_kit.js';
import { renderAvatar } from './avatar.js';
import { JAM_GAMES } from './jam_games.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** One maker's entry by name: { name, pronouns, quote, likes, carries, picture() }, or null for a name with none. PURE. */
export function makerOf(name) {
  const p = CHARACTER_POOL.find((c) => c.name === name);
  if (p) return { name: p.name, pronouns: '', quote: p.line, likes: p.likes, carries: p.carries, picture: () => figureSvg(p.look, { outfit: p.outfit }, p.name) };
  const t = TEAM_CHARACTERS.find((c) => c.name === name);
  return t ? { name: t.name, pronouns: t.pronouns || '', quote: t.goodAt, likes: '', carries: '', picture: () => renderAvatar(t.avatar.drawn, { animate: false, title: t.name }) } : null;
}
/** Everybody in `games` who has an entry, by name, each once. PURE. */
export const makersIn = (games = JAM_GAMES) => [...new Set(games.map((g) => g.by))].filter((n) => makerOf(n)).sort((a, b) => a.localeCompare(b));
export const madeBy = (name, games = JAM_GAMES) => games.filter((g) => g.by === name);
/** The entry read aloud. PURE. */
export const makerWords = (name, games = JAM_GAMES) => {
  const m = makerOf(name), made = madeBy(name, games).map((g) => g.title);
  return m ? `${m.name}. ${m.quote}${made.length ? ` Made ${made.join(', and ')}.` : ''}` : '';
};

export const MAKER_CSS = `
.mk{display:grid;grid-template-columns:auto minmax(0,1fr);gap:clamp(12px,4%,40px);align-items:center;max-width:900px;margin:0 auto}
.mk-pic{display:block;width:clamp(110px,26vw,240px)}
.mk-pic svg{display:block;width:100%;height:auto;max-height:60vh}
.mk h3{margin:0;font-size:clamp(1.3rem,4vw,2.2rem)}
.mk blockquote{margin:.5em 0;padding:0;font-size:clamp(1.1rem,2.8vw,1.6rem);line-height:1.35}
.mk p{margin:.4em 0;line-height:1.4}
.mk-small{color:var(--text-muted)}
.mk-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
@media (max-width:520px){.mk{grid-template-columns:minmax(0,1fr);justify-items:center;text-align:center}.mk-acts{justify-content:center}}
`;
/** The entry as HTML. `open`: (game) => the word on the button that opens it. Buttons carry `data-maker-act`: open (with data-v), say, next, back. */
export function makerHTML(name, { games = JAM_GAMES, open = () => 'Open', more = false } = {}) {
  const m = makerOf(name);
  if (!m) return '';
  const btn = (act, words, v = '') => `<button type="button" class="n-btn" data-maker-act="${act}"${v ? ` data-v="${esc(v)}"` : ''}>${esc(words)}</button>`;
  return `<article class="mk" data-maker-name="${esc(m.name)}"><div class="mk-pic">${m.picture()}</div><div>
    <h3>${esc(m.name)}${m.pronouns ? ` <small class="mk-small">${esc(m.pronouns)}</small>` : ''}</h3>
    <blockquote>“${esc(m.quote)}”</blockquote>
    ${m.likes ? `<p>Likes ${esc(m.likes)}.</p>` : ''}${m.carries ? `<p>Carries ${esc(m.carries)}.</p>` : ''}
    <p class="mk-small">${esc(TEAM_LINE)}. The picture and the words are their own choice.</p>
    <div class="mk-acts">${madeBy(name, games).map((g) => btn('open', `${open(g)} ${g.title}`, g.type)).join('')}</div>
    <div class="mk-acts">${btn('back', 'Back')}${btn('say', 'Read it')}${more ? btn('next', 'Next maker') : ''}</div></div></article>`;
}
