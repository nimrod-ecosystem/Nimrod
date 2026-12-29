// party_board.js — THE RULES OF THE PARTY BOARD GAME: a loop of bricks, a die, turns and stars (row 2.774, beta).
//
// Mike, 2026-12-24: *"I could definitely see it in like a Mario Party type game"*, where *"each person could choose what they
// want on their own"*: mini games, questions, or a mix. This file is the rules, with no DOM and no clock; the panel is
// modules/party_board.js. A game is plain data, so the panel can keep one and go on with it after a reload.
//
// CHECKED FIRST (register, module catalog, repo): no board, die or board game was here. The players, levels and teams are
// player_picker.js, adaptive_play.js `resolvePlayers` and teams.js; the questions are Quiz mix's.
//
// STARS. A challenge reports 0 to 3, whatever it was, judged at that player's own level: so a child and an adult can play each
// other. A space can be worth more than 3 (Mike: *"that's a variable that adds more chance to the game"*): 4 or 5, shared out the same way.
// THE END (Mike): after so many rounds, or once somebody has so many stars. Either way the round is played out, so everybody has
// had as many turns. No clock: a game that ends by the clock rewards whoever plays slowly.
// NOBODY LOSES ANYTHING: no space takes a star away, or sends anybody back.
// TURNS are teams.js `turnOrder` with every member taking one, so a team of one and a team of two get as many turns.

import { rollDie } from './rng.js';
import { hasTeams, turnOrder, teamTally } from './teams.js';

/** The name people see. Everything else says `party_board`, so a new name is this one line and the module lists' words. */
export const TITLE = 'Brick Road';

export const STARS_MAX = 3;
/** The most players: Mike, 2026-12-24, "at least 8". player_picker.js SEATS_LIMIT is the most any game can ask for. */
export const PLAYERS_MAX = 8;
/** What ends a game, and how far each can be set. 10 rounds is Mike's; 10 stars is his example, about 5 turns each at 2 a turn.
 *  50 rounds with eight players is 400 turns, longer than anybody will sit; it can still be put down and gone on with. */
export const ENDS = Object.freeze(['rounds', 'stars']);
export const LENGTH = Object.freeze({ rounds: 10, goal: 10, min: 1, max: 50, picks: Object.freeze([5, 10, 20]) });
export const DIE = 6;
/** How somebody plays: what a challenge gives them. */
export const PLAYS = Object.freeze(['mix', 'games', 'questions']);
export const PLAY_WORDS = Object.freeze({ mix: 'A mix', games: 'Mini games', questions: 'Questions' });
export const playOf = (v) => (PLAYS.includes(v) ? v : 'mix');

// THE BOARD: 20 spaces, the edge of a 6 by 6 square. 6 bricks of 40 mm are 240 mm, so the same board can be printed on a 256 mm
// plate. Two in three spaces are a challenge: the games are the point. No two bonuses or surprises touch.
// Three challenges are worth more, one on each side that is not the first: a roll to hope for, far enough apart not to be the plan.
const C = 'challenge', B = 'bonus', S = 'surprise';
export const SIDE = 6;
export const BOARD = Object.freeze(['start', C, C, B, C, S, C, C, B, C, C, C, S, C, B, C, C, S, C, C]);
export const WORTH = Object.freeze({ 6: 4, 10: 5, 16: 4 });
// ANOTHER BOARD is a road: [{ kind, next: [space], stars? }], space 0 its Start (brick_board.js `boardPath` reads one off a board built from
// bricks). Two or more in `next` is where the road splits, and the player picks. A game keeps its own copy, so changing the board
// in the builder does not move anybody in a game being played. Without one it is this loop.
export const LOOP = Object.freeze(BOARD.map((kind, i) => Object.freeze({ kind, next: Object.freeze([(i + 1) % BOARD.length]), ...(WORTH[i] ? { stars: WORTH[i] } : {}) })));
export const roadOf = (g) => g?.road || LOOP;
/** A road that can be played: every way on leads to a space, and Start is first. PURE. */
export const goodRoad = (r) => Array.isArray(r) && r.length > 1 && r[0]?.kind === 'start'
  && r.every((s) => s && SPACE_WORDS[s.kind] && Array.isArray(s.next) && s.next.length > 0 && s.next.every((n) => Number.isInteger(n) && n >= 0 && n < r.length));
/** The most stars a challenge on this space can give. PURE. */
export const worthAt = (at, road = LOOP) => whole(road[at]?.stars, 1, 5, STARS_MAX);
/** A challenge's 0 to 3 as this space's stars: all of it for 3, a share for less, and never nothing for something. PURE. */
export const starsFor = (stars, worth = STARS_MAX) => { const s = whole(stars, 0, STARS_MAX, 0); return s ? Math.max(1, Math.round((s / STARS_MAX) * worth)) : 0; };
export const SPACE_WORDS = Object.freeze({ start: 'Start', challenge: 'Challenge', bonus: 'Bonus star', surprise: 'Surprise' });
/** What a surprise can be. Each is good for somebody and bad for nobody. */
export const SURPRISES = Object.freeze(['again', 'everyone', 'two']);

/** Where a space is drawn: { row, col } from 0, going round from the bottom left corner, up first. PURE. */
export function cellOf(i, side = SIDE) {
  const n = 4 * (side - 1), k = ((i % n) + n) % n, m = side - 1;
  if (k < m) return { row: m - k, col: 0 };
  if (k < 2 * m) return { row: 0, col: k - m };
  if (k < 3 * m) return { row: k - 2 * m, col: m };
  return { row: m, col: 4 * m - k };
}

const pickOne = (list, rand) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
const whole = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : d);

/**
 * A new game. `players`: [{ id, name, index, team?, personId?, seat }] (resolvePlayers' own, each with the seat it came from);
 * `picks`: player id -> how they play. `end`: 'rounds' (after `rounds`) or 'stars' (once somebody has `goal`). A round is one turn for everybody (for each team, as many as the biggest team has).
 */
export function newGame({ players = [], picks = {}, end = 'rounds', rounds = LENGTH.rounds, goal = LENGTH.goal, road = null, board = '' } = {}) {
  const list = players.map((p, i) => ({ ...p, index: i, play: playOf(picks[p.id]), at: 0, stars: 0 }));
  return { v: 1, ...(goodRoad(road) ? { road, board } : {}), players: list, order: turnOrder(list, { memberTurns: true }).map((t) => t[0].index),
    end: ENDS.includes(end) ? end : 'rounds', rounds: whole(rounds, LENGTH.min, LENGTH.max, LENGTH.rounds), goal: whole(goal, LENGTH.min, LENGTH.max, LENGTH.goal), round: 1, turn: 0, phase: list.length ? 'roll' : 'over', die: null, stepsLeft: 0, challenge: null, news: null };
}

export const playerNow = (g) => g?.players?.[g.order[g.turn]] || null;
export const spaceAt = (at, road = LOOP) => road[at]?.kind || 'start';
/** The ways on from where this player is: more than one only where the road splits. PURE. */
export const waysNow = (g) => roadOf(g)[playerNow(g)?.at]?.next || [];
/** 'questions' or 'games' for this player's next challenge. PURE given `rand`. */
export const kindFor = (player, rand = Math.random) => (playOf(player?.play) === 'mix' ? pickOne(['games', 'questions'], rand) : playOf(player.play));

/** Roll the die (or take `value`, a real one's). Only when it is time to. */
export function roll(g, { rand = Math.random, value = null } = {}) {
  if (g.phase !== 'roll') return null;
  g.die = value == null ? rollDie(DIE, rand) : whole(value, 1, DIE, 1);
  g.stepsLeft = g.die; g.news = null; g.phase = 'move';
  return g.die;
}

/** The way this player takes where the road splits: the `k`th of `waysNow`. Moves them on to it. Returns the phase. */
export function choose(g, k, o = {}) {
  if (g.phase !== 'fork' || waysNow(g)[k] == null) return g.phase;
  g.phase = 'move';
  return step(g, { ...o, way: k });
}

/** One space along, or a stop where the road splits, to be asked which way. On the last one, what the space does. Returns the phase. */
export function step(g, { rand = Math.random, way = null } = {}) {
  if (g.phase !== 'move') return g.phase;
  const p = playerNow(g), ways = waysNow(g), road = roadOf(g);
  if (ways.length > 1 && way == null) { g.phase = 'fork'; return g.phase; }
  p.at = ways[way ?? 0];
  g.stepsLeft -= 1;
  if (g.stepsLeft > 0) return g.phase;
  const space = spaceAt(p.at, road);
  if (space === 'challenge') { g.challenge = { kind: kindFor(p, rand), worth: worthAt(p.at, road) }; g.phase = 'ready'; return g.phase; }
  g.phase = 'after';
  if (space === 'surprise') {
    // On your own, "a star for everybody" is only the bonus again.
    const kind = pickOne(SURPRISES.filter((s) => s !== 'everyone' || g.players.length > 1), rand);
    if (kind === 'everyone') for (const x of g.players) x.stars += 1;
    if (kind === 'two') p.stars += 2;
    g.news = { kind, stars: kind === 'two' ? 2 : kind === 'everyone' ? 1 : 0, again: kind === 'again' };
  } else {                             // a bonus; and landing on Start is one too
    p.stars += 1;
    g.news = { kind: space, stars: 1 };
  }
  return g.phase;
}

/** The player is ready: the challenge begins. */
export function begin(g) { if (g.phase === 'ready') g.phase = 'playing'; return g.phase; }

/**
 * How a challenge went: the result every mini game reports, { source, stars, score, label, level, ended } (agreed with the
 * game jam's thread). Only the stars count, and one that was left earns what it had. A second report is dropped.
 */
export function finish(g, result = {}) {
  if (g.phase !== 'playing' && g.phase !== 'ready') return false;
  const stars = starsFor(result?.stars, g.challenge?.worth);
  playerNow(g).stars += stars;
  g.news = { kind: 'challenge', stars, left: result?.ended === 'left' };
  g.challenge = null; g.phase = 'after';
  return true;
}

/** On to the next turn (the same player's, after "roll again"), the next round, or the end. */
export function next(g) {
  if (g.phase !== 'after') return g.phase;
  const again = g.news?.again === true;
  g.die = null; g.news = null; g.phase = 'roll';
  if (again) return g.phase;
  g.turn += 1;
  if (g.turn < g.order.length) return g.phase;
  g.turn = 0;
  if (g.end === 'stars' ? table(g)[0].stars >= g.goal : g.round >= g.rounds) { g.turn = g.order.length - 1; g.phase = 'over'; } else g.round += 1;
  return g.phase;
}

/** Where the game is in words: "Round 3 of 10", "Round 3, first to 10 stars". PURE. */
export const roundWords = (g) => (g.end === 'stars' ? `Round ${g.round}, first to ${starWords(g.goal)}` : `Round ${g.round} of ${g.rounds}`);

/** Who has how many, most first: teams when there are teams, else players. `[{ name, mark, stars, top }]`. PURE. */
export function table(g) {
  const rows = hasTeams(g.players)
    ? teamTally(Object.fromEntries(g.players.map((p) => [p.id, p.stars])), g.players).map((t) => ({ name: t.name, mark: t.look?.mark || '', stars: t.score }))
    : g.players.map((p) => ({ name: nameOf(p), mark: '', stars: p.stars }));
  const top = Math.max(...rows.map((r) => r.stars), 0);
  return rows.sort((a, b) => b.stars - a.stars).map((r) => ({ ...r, top: r.stars === top }));
}

export const nameOf = (p) => p?.name || 'You';
export const starWords = (n) => `${n} ${n === 1 ? 'star' : 'stars'}`;
const listOf = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** What this game earned somebody (unlocks.js `played`), after the closing line: "Ann earned the Party hat!". '' for nothing. PURE. */
export const earnedWords = (name, items = []) => (items.length ? `${name} earned the ${listOf(items.map((e) => e.label))}!` : '');

/** The line for where the game is, shown and said. `challenge` is the words for what is about to be played. PURE. */
export function lineFor(g, { challenge = '' } = {}) {
  const p = playerNow(g), you = !p?.name, who = nameOf(p);
  if (g.phase === 'roll') return you ? 'Your turn. Roll the die.' : `${who}, your turn. Roll the die.`;
  if (g.phase === 'move') return `${who} rolled ${g.die}.`;
  if (g.phase === 'fork') return `${you ? 'Which' : `${who}, which`} way? ${g.stepsLeft} ${g.stepsLeft === 1 ? 'space' : 'spaces'} to go.`;
  if (g.phase === 'ready') return `${who} rolled ${g.die}. A challenge${g.challenge?.worth > STARS_MAX ? ` worth ${starWords(g.challenge.worth)}` : ''}: ${challenge || PLAY_WORDS[g.challenge?.kind] || ''}.`;
  if (g.phase === 'playing') return `${you ? 'Your' : `${who}'s`} challenge`;
  if (g.phase === 'over') {
    const rows = table(g), best = rows.filter((r) => r.top);
    if (rows.length === 1) return `The end of the road. You earned ${starWords(rows[0].stars)}.`;
    return best.length > 1 ? `The end of the road. ${listOf(best.map((r) => r.name))} finish level with ${starWords(best[0].stars)}.`
      : `The end of the road. ${best[0].name} ${best[0].name === 'You' ? 'win' : 'wins'} with ${starWords(best[0].stars)}.`;
  }
  const n = g.news || {}, get = you ? 'You get' : `${who} gets`;
  if (n.kind === 'again') return you ? 'A surprise: roll again.' : `A surprise: ${who} rolls again.`;
  if (n.kind === 'everyone') return 'A surprise: a star for everybody.';
  if (n.kind === 'two') return `A surprise: ${you ? 'you get' : get} 2 stars.`;
  if (n.kind === 'challenge') return n.stars ? `${get} ${starWords(n.stars)}.` : (n.left ? 'On to the next turn.' : 'No stars this time.');
  return `${get} a bonus star.`;
}

/** A game kept earlier, checked, or null: a challenge that was being played is waiting to start again. PURE. */
export function gameFrom(saved) {
  try {
    const g = JSON.parse(JSON.stringify(saved));
    const n = g.players.length, int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
    if (g.road !== undefined && !goodRoad(g.road)) return null;
    if (g.v !== 1 || !n || !g.order.length || !g.order.every((i) => int(i, 0, n - 1))) return null;
    if (!g.players.every((p) => p.id && int(p.at, 0, roadOf(g).length - 1) && int(p.stars, 0, 9999))) return null;
    if (!int(g.turn, 0, g.order.length - 1) || !ENDS.includes(g.end) || !int(g.rounds, LENGTH.min, LENGTH.max) || !int(g.goal, LENGTH.min, LENGTH.max)
      || !int(g.round, 1, g.end === 'stars' ? Infinity : g.rounds)) return null;
    if (g.phase === 'playing') g.phase = 'ready';
    if (g.phase === 'ready' && !g.challenge?.kind) return null;
    if (['move', 'fork'].includes(g.phase) && !int(g.stepsLeft, 1, DIE)) return null;
    if (g.phase === 'fork' && waysNow(g).length < 2) return null;
    return ['roll', 'move', 'fork', 'ready', 'after'].includes(g.phase) ? g : null;
  } catch { return null; }
}
