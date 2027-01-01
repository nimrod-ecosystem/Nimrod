// player_stats.js — WHAT SOMEBODY IS GOOD AT, as six numbers any game can read (row 2.917, beta). Data, plain functions, and the rows to change them with.
//
// Mike, 2026-12-30: "a universal stat system, like maybe do like a D&D system, and then that you kind of carry those", and "maybe you have certain skill
// points to choose from".
//
// Checked first (register.py --find stats, skill, points): kept_stats.js is a game's best scores, and points.js is what is earned; neither says what somebody
// is like. The six match that game's six one for one, so whoever knows them knows these, in plain words of our own.
//
// NOBODY HAS TO HAVE THEM, and somebody with none plays as they did before there were any. WHAT A NUMBER IS WORTH IS EACH GAME'S OWN TO SAY, as with a class.
//   0 not their thing   1 like anybody   2 good at it   3 very good at it
// POINTS: one for each stat, and two more. So somebody is good at two things, or very good at one, or gives something up for more. FOR small numbers and not
// 8 to 18: every point is one a person can feel, and there is nothing to work out. AGAINST: less to fiddle with, for somebody who likes to.
//
// A SPREAD IS WHO SOMEBODY IS, AND A LEVEL IS HOW MUCH OF IT THERE IS (Mike, 2026-12-31: "if it's like your base character stats, it could end up being more of
// a percentage ... if they're a level 1 bad guy, then they get settings for that, as opposed to a level 10 bad guy"). `statsAt` takes anybody's six as shares of
// a whole and deals out as many points as a game says, so one character is a small trouble in one game and a big one in the next, and still themselves.
// The numbers kept are a player's own points, and the shares are worked out from them. AGAINST keeping percentages: moving one would move the other five.
import { classOf } from './player_classes.js';
import { esc } from './esc.js';

export const STATS_KEY = 'playsStats';      // the key on the avatar's row, beside the class
export const STATS = Object.freeze([
  { id: 'strong', name: 'Strong', theirs: 'Strength', about: 'pushing, lifting, and being brave' },
  { id: 'quick', name: 'Quick', theirs: 'Dexterity', about: 'careful hands and getting out of the way' },
  { id: 'tough', name: 'Tough', theirs: 'Constitution', about: 'keeping going' },
  { id: 'clever', name: 'Clever', theirs: 'Intelligence', about: 'working things out' },
  { id: 'watchful', name: 'Watchful', theirs: 'Wisdom', about: 'noticing things, and people' },
  { id: 'charming', name: 'Charming', theirs: 'Charisma', about: 'talking to anybody' },
].map(Object.freeze));
export const STAT_IDS = Object.freeze(STATS.map((s) => s.id));
export const STAT_MOST = 3;
export const LIKE_ANYBODY = 1;
export const POINTS = STATS.length * LIKE_ANYBODY + 2;
/** The two things each class is good at, until somebody moves the points. */
const BEST = Object.freeze({ knight: ['strong', 'tough'], bard: ['charming', 'quick'], scout: ['watchful', 'quick'], healer: ['watchful', 'charming'], wizard: ['clever', 'watchful'] });
export const total = (stats) => STAT_IDS.reduce((n, id) => n + stats[id], 0);
/** What a class starts with. With no class, everything is as anybody's, and the two points are theirs to give. PURE. */
export const spreadFor = (cls) => Object.fromEntries(STAT_IDS.map((id) => [id, LIKE_ANYBODY + (BEST[classOf(cls)?.id]?.includes(id) ? 1 : 0)]));
/** What part of the whole each is, adding up to 1. Nothing anywhere is the same of everything. PURE. */
export function sharesOf(stats) {
  const all = total(stats);
  return Object.fromEntries(STAT_IDS.map((id) => [id, all ? stats[id] / all : 1 / STATS.length]));
}
/**
 * The same character with this many points: `points` dealt out by their shares, none past `most`. What is left over after whole points goes to whoever was
 * nearest to one more. A game with its own numbers (a level 10 bad guy) hands over its own `points` and `most`; nothing is kept. PURE.
 */
export function statsAt(stats, points, most = STAT_MOST) {
  const share = sharesOf(stats), out = Object.fromEntries(STAT_IDS.map((id) => [id, Math.min(most, Math.floor(share[id] * points + 1e-9))]));
  for (let left = Math.min(Math.floor(points), most * STATS.length) - total(out); left > 0; left -= 1) {
    const id = STAT_IDS.filter((x) => out[x] < most).reduce((a, b) => (share[b] * points - out[b] > share[a] * points - out[a] + 1e-9 ? b : a));
    out[id] += 1;
  }
  return out;
}
/** Anything saved or handed over, as six numbers that fit in `points`, or null for none. Too many: the same character with only that many. PURE. */
export function cleanStats(raw, points = Infinity) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = Object.fromEntries(STAT_IDS.map((id) => [id, Number.isFinite(raw[id]) ? Math.min(STAT_MOST, Math.max(0, Math.round(raw[id]))) : LIKE_ANYBODY]));
  return total(out) > points ? statsAt(out, points) : out;
}
export const sameStats = (a, b) => (!a || !b ? !a && !b : STAT_IDS.every((id) => a[id] === b[id]));
/** One point more or less on one, or the same stats when there is none to give or no room. PURE. */
export function movePoint(stats, id, by, points = POINTS) {
  const to = STAT_IDS.includes(id) ? stats[id] + by : -1;
  return to < 0 || to > STAT_MOST || (by > 0 && total(stats) >= points) ? stats : { ...stats, [id]: to };
}
const HOW = Object.freeze(['not their thing', 'like anybody', 'good', 'very good']);
export const howGood = (n) => HOW[n];
/** "good: strong, tough" in a few words, '' when nothing stands out. PURE. */
export const bestWords = (stats) => (stats ? STATS.filter((s) => stats[s.id] > LIKE_ANYBODY).map((s) => (stats[s.id] === STAT_MOST ? `very ${s.name.toLowerCase()}` : s.name.toLowerCase())).join(', ') : '');

const STYLE_ID = 'player-stats-style';
const CSS = `
.ps-list{display:grid;gap:.4rem;width:min(100%,34rem);margin:0 auto;text-align:left}
.ps-row{display:grid;grid-template-columns:minmax(0,1fr) auto 5.2em auto;gap:.5rem;align-items:center}
.ps-row small{display:block;font-weight:400}
.ps-row button{min-width:44px;min-height:44px}
.ps-dots{display:flex;gap:.25em;justify-content:center}
.ps-dots i{width:.95em;height:.95em;border-radius:50%;border:2px solid currentColor;box-sizing:border-box}
.ps-dots i[data-on]{background:currentColor}
`;
/**
 * The six with − and +, in whoever is asking's own buttons: button(act, label, { arg, name }). The acts are `stat-less` and `stat-more`, with the stat's id.
 * `notes`: what each is good for in this game, for the line under it.
 */
export function statsHtml(button, stats, { points = POINTS, notes = {} } = {}) {
  const d = globalThis.document;
  if (d && !d.getElementById(STYLE_ID)) d.head.append(Object.assign(d.createElement('style'), { id: STYLE_ID, textContent: CSS }));
  const left = points - total(stats);
  return `<p role="status" data-stat-left>${left > 0 ? `${left} ${left === 1 ? 'point' : 'points'} to give.` : 'Every point is given. Take one off something to move it.'}</p><div class="ps-list">${STATS.map((s) => {
    const n = stats[s.id];
    return `<div class="ps-row" role="group" aria-label="${s.name}: ${HOW[n]}"><span><b>${s.name}</b><small>${esc(notes[s.id] || `For ${s.about}.`)}</small></span>${button('stat-less', '−', { arg: s.id, name: `Less ${s.name.toLowerCase()}, now ${HOW[n]}` })}`
      + `<span class="ps-dots" title="${HOW[n]}" aria-hidden="true">${Array.from({ length: STAT_MOST }, (_, i) => `<i${i < n ? ' data-on' : ''}></i>`).join('')}</span>${button('stat-more', '+', { arg: s.id, name: `More ${s.name.toLowerCase()}, now ${HOW[n]}` })}</div>`;
  }).join('')}</div>`;
}
