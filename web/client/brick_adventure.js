// brick_adventure.js — THE RULES OF BRICK ADVENTURE: walk a brick board, meet who is on it, and roll when it could go either way
// (row 2.803, beta). No DOM and no clock; the panel is modules/brick_adventure.js, the adventures are brick_adventures.js.
//
// Mike, 2026-12-25: "a little game like that where people could play as their own characters", and "non-combat versions of that idea as
// well ... an interactive story, where you can see the scenery or the boards".
//
// ONE ADVENTURE, THREE WAYS TO PLAY IT (`mode`), not three adventures:
//   calm    no fights. What could go either way is rolled for
//   fight   the same, and a watchman can be fought as well: that comes first in the list, and the kind ways past it are still there
//   story   nothing is rolled: whatever is tried works, so it is a story to walk through
// THE DIE, THE HEARTS, AND THE TURNS ARE ANYBODY'S (rng.js, dice_face.js, hearts.js, turns.js). What a roll or a heart is worth here is this file's.
// THE RULES ARE OURS. One six-sided die. A roll of `need` or more works. Each miss makes the next try at the same thing one easier, so
// nobody is ever stuck; a friend within two spaces adds one. In a fight a hit takes a heart and a 6 takes two; then it swings back,
// unless you held your shield up. Out of hearts, you are back at the way in with all of them.
// NOBODY LOSES: there is no end but the good ones, nothing is taken away, and what a fight has done stays done.
// WALKING IS FREE, any distance the steps allow. Argued: a move limit makes a board more of a puzzle (FOR), and makes most turns
// "walk some more" for somebody with one switch (AGAINST, and it wins for a small board).
// A CLASS (player_classes.js), for somebody who has one: a try of the kind they are good at (`kind`, CLASS_KINDS) is one easier, the help a friend close by
// gives; a wizard's first miss on each board is rolled again; and each has a thing of their own to do, once on a board. AGAINST more than that: with four
// people, somebody's would be the wrong one. Nothing in a story needs a class, and every kind comes up in every story (dev/brick_adventure_test.html).
// STATS (player_stats.js), for somebody who has them: a try is one easier for each point past "like anybody" in what it takes (KIND_STATS), and one harder for
// something that is not their thing. With a class it is whichever helps more, not both: two easier is the most, or most tries would work by themselves.
// Tough is more hearts, quick gets out of the way of a swing, and clever learns more from a miss. Somebody with none plays as before there were any.
// TURNS (turns.js): with one player there are none. With more, doing something ends a turn; walking and talking do not.

import { carryOut, holdsWhen, listsOf, wordsNow } from './conversation.js';
import { rollWords } from './dice_face.js';
import { changeHearts } from './hearts.js';
import { rollDie } from './rng.js';
import { goodTurns, passTurn, whoseTurn } from './turns.js';
import { boardPoint } from './brick_board.js';
import { STEP_MM } from './brick_dungeon.js';
import { readLevels } from './brick_levels.js';
import { ADVENTURES, adventureById, lendAdventure } from './brick_adventures.js';
import { classOf } from './player_classes.js';
import { LIKE_ANYBODY, cleanStats } from './player_stats.js';

export const TITLE = 'Brick Adventure';
export const DIE = 6;
export const MODES = Object.freeze(['calm', 'fight', 'story']);
export const MODE_WORDS = Object.freeze({ calm: 'No fights', fight: 'With fights', story: 'Just the story' });
export const MODE_NOTES = Object.freeze({
  calm: 'Meet people, find things, and roll a die now and then.',
  fight: 'Meet people, find things, and fight whoever is in the way, if you like. The kind ways past them still work.',
  story: 'Nothing to roll. Walk through it and see what happens.' });
/** What a roll has to reach. 3 is two in three. */
export const LUCK = Object.freeze({ easy: 2, usual: 3, hard: 4 });
export const HEARTS = 3;
/** What a fight says when the adventure has no words of its own. */
const FIGHT = Object.freeze({ hit: 'A good hit.', big: 'A very good hit!', beat: 'It has had enough. It sits down, out of the way, and shuts its eyes.', tired: 'It is still out of breath too.' });
const BACK_NEED = 4;        // its swing lands half the time
const SHIELD = 2;           // what a raised shield adds to your next swing
const NEAR = 2;             // spaces away a friend can be and still help
export const PLAYERS_MAX = 4;

/** What each class is good at here: the `kind` of a try. A wizard has no kind: see AGAIN. */
export const CLASS_KINDS = Object.freeze({ knight: 'brave', bard: 'talk', scout: 'look', healer: 'care' });
export const KINDS = Object.freeze(Object.values(CLASS_KINDS));
/** What each kind of try takes: the better of the two, where there are two. */
const KIND_STATS = Object.freeze({ brave: ['strong'], talk: ['charming'], look: ['watchful', 'quick'], care: ['watchful', 'charming'] });
export const STAT_NOTES = Object.freeze({ strong: 'Swinging, and anything brave.', quick: 'Careful hands. A swing misses you more often.', tough: 'More hearts, in a fight.',
  clever: 'A miss teaches you more, so the next try is easier still.', watchful: 'Looking, and being kind.', charming: 'Talking somebody round, and being kind.' });
const AGAIN = 'wizard';
/** One thing of their own, once on each board. Only the healer's changes anything, and only where hearts are lost. */
const OWN = Object.freeze({
  knight: { label: 'Strike a pose', say: ['You put one foot up on something and look into the distance. It is a very good pose. Nobody saw it.', 'You wave your wooden sword about, heroically, and only hit yourself once.'] },
  bard: { label: 'Play a tune', say: ['You play a small tune on the lute. It has three right notes in it, and they are the good ones.', 'You sing about how well this is going. It does not rhyme yet.'] },
  scout: { label: 'Look for tracks', say: ['You find some tracks. They are fresh, and they are yours.', 'You crouch down and study the ground. It is ground.'] },
  healer: { label: 'Look after everybody', say: ['You hand out plasters. Nobody needed one, and everybody wanted one.', 'You check everybody for bumps. All present, no bumps.'] },
  wizard: { label: 'Do some magic', say: ['You wave your wand. Something, somewhere, is now slightly purple.', 'You say the long word. There is a puff of smoke, and a smell of toast.'] },
});
/** What each class does here, in a line, for the page it is picked on. */
export const CLASS_NOTES = Object.freeze({ knight: 'Swinging, and anything brave, needs one less on the die.', bard: 'Talking somebody round needs one less on the die.', scout: 'Looking, and careful hands, need one less on the die.',
  healer: 'Being kind needs one less on the die. In a fight, gives everybody a heart, once on each board.', wizard: 'The first miss on each board is rolled again, by magic.' });

const key = (x, z) => `${x},${z}`;
const cellKey = ([x, z]) => key(x, z);
const nameOf = (p) => p?.name || 'You';

// ---- boards, worked out once ----
const read = new Map();
/** A board as it is walked: { build, start, tops: Map(cell -> mm), problems }. */
export function boardOf(adventure, id) {
  const k = `${adventure.like || adventure.id}/${id}`;      // a changed copy has the boards of the one it is like
  if (!read.has(k)) {
    const b = adventure.boards[id], r = readLevels(b);
    read.set(k, { ...r, tops: new Map(r.cells.map((c) => [key(c.x, c.z), c.y])) });
  }
  return read.get(k);
}

export const adventureNow = (g) => adventureById(g.adventure);
export const sceneNow = (g) => adventureNow(g).boards[g.board];
export const playerNow = whoseTurn;

// What has to be so, which words are said then, and what a choice sets, clears, gives, and takes are the shared conversation system's (conversation.js), done to this
// game's own `flags` and `bag`, which are saved as they always were. The roll, and where a choice leads on the boards, are this file's. `seen:` is its word
// for a page somebody has been to. There are no pages here, so it is never so, and problemsIn says to use a flag.
const known = (g) => { const { flags, bag } = listsOf(g); return { flag: flags.has, has: bag.has, seen: () => false }; };
/** Does `when` hold in this game? PURE. */
export const holds = (g, when = '') => holdsWhen(when, known(g));
const sayOf = (g, spot) => wordsNow(spot.say, known(g));
const asleep = (g, spot) => !!spot.foe && g.flags.includes(spot.id);
const isSolid = (spot) => !!(spot.solid || spot.who || spot.foe);
/** What is on the board now, a sleeping watchman left out. PURE. */
export const spotsHere = (g) => sceneNow(g).spots.filter((s) => holds(g, s.when) && !asleep(g, s));

const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
/** Every cell this player can walk to: Map(cell -> the cell before it). Around people and watchmen, never through. */
export function reachNow(g, p = playerNow(g)) {
  const { tops } = boardOf(adventureNow(g), g.board), shut = new Set(spotsHere(g).filter(isSolid).map((s) => cellKey(s.on)));
  const from = new Map([[key(p.x, p.z), null]]), todo = [{ x: p.x, z: p.z }];
  while (todo.length) {
    const c = todo.shift(), y = tops.get(key(c.x, c.z));
    for (const [dx, dz] of WAYS) {
      const n = { x: c.x + dx, z: c.z + dz }, k = key(n.x, n.z);
      if (from.has(k) || shut.has(k) || !tops.has(k) || Math.abs(tops.get(k) - y) > STEP_MM) continue;
      from.set(k, c); todo.push(n);
    }
  }
  return from;
}
/** The cells walked to get there, the first step first. */
function wayTo(from, x, z) {
  const out = [];
  for (let c = { x, z }; c && from.get(key(c.x, c.z)); c = from.get(key(c.x, c.z))) out.unshift(c);
  return out;
}
/** Where to stand for a spot, and the way there: null when it cannot be reached. A solid one is reached from beside it, on a level to touch it. */
function standFor(g, spot, from) {
  const [x, z] = spot.on;
  if (!isSolid(spot)) return from.has(key(x, z)) ? wayTo(from, x, z) : null;
  const { tops } = boardOf(adventureNow(g), g.board), y = tops.get(key(x, z));
  const ways = WAYS.map(([dx, dz]) => ({ x: x + dx, z: z + dz })).filter((c) => from.has(key(c.x, c.z)) && Math.abs(tops.get(key(c.x, c.z)) - y) <= STEP_MM)
    .map((c) => wayTo(from, c.x, c.z)).sort((a, b) => a.length - b.length);
  return ways[0] || null;
}
/** Where this player can go now: [{ spot, way: [cell] }], in the board's order. */
export function placesNow(g) {
  const from = reachNow(g);
  return spotsHere(g).map((spot) => ({ spot, way: standFor(g, spot, from) })).filter((p) => p.way);
}

// ---- a game ----
export function newGame({ players = [{ id: 'player', name: '' }], adventure = ADVENTURES[0].id, mode = 'calm', luck = 'usual' } = {}) {
  const a = adventureById(adventure);
  const g = { v: 1, adventure: a.id, mode: MODES.includes(mode) ? mode : 'calm', luck: LUCK[luck] ? luck : 'usual', board: a.start, turn: 0,
    players: players.slice(0, PLAYERS_MAX).map((p, i) => ({ id: p.id, name: p.name || '', index: i, ...(p.personId ? { personId: p.personId } : {}), ...(classOf(p.playsAs) ? { playsAs: p.playsAs } : {}), ...(cleanStats(p.stats) ? { stats: cleanStats(p.stats) } : {}), x: 0, z: 0, hearts: heartsMost({ stats: cleanStats(p.stats) }), shield: false, at: null })),
    flags: [], bag: [], misses: {}, foes: {}, line: '', die: null, end: null };
  arrive(g, null);
  g.line = `${a.about} ${sceneNow(g).say}`;
  return g;
}
/** Everybody on to this board: by the door that leads back where they came from, or by the way in. */
function arrive(g, cameFrom) {
  const board = boardOf(adventureNow(g), g.board);
  const door = cameFrom && sceneNow(g).spots.find((s) => s.choices.some((c) => c.go === cameFrom));
  const at = door ? { x: door.on[0], z: door.on[1] } : board.start;
  g.players.forEach((p) => { p.x = at.x; p.z = at.z; p.at = null; p.shield = false; });
  // The first stands in the doorway; the rest are on the nearest spaces to it.
  const near = [...reachNow(g, g.players[0]).keys()];
  const free = near.filter((k) => k !== key(at.x, at.z) && !spotsHere(g).some((s) => cellKey(s.on) === k));
  g.players.slice(1).forEach((p, i) => { const k = free[i] || near[0]; [p.x, p.z] = k.split(',').map(Number); });
}

/** The spot this player is at, or null while they are only walking. */
export const spotNow = (g) => (g.end ? null : spotsHere(g).find((s) => s.id === playerNow(g).at) || null);

/** Everybody in an adventure who can be fought. Every one also has another way past. PURE. */
export const foesIn = (a) => Object.values(a.boards).flatMap((b) => b.spots.filter((s) => s.foe));

/** Walk to a spot and look at it. Returns the cells walked, or null when it cannot be. */
export function go(g, id) {
  const to = !g.end && placesNow(g).find((p) => p.spot.id === id);
  if (!to) return null;
  const p = playerNow(g);
  if (to.way.length) { const c = to.way.at(-1); p.x = c.x; p.z = c.z; }
  p.at = id; g.die = null; g.line = sayOf(g, to.spot);
  const left = foeHearts(g, to.spot);
  if (left) g.line += ` ${to.spot.label} is ready to fight, with ${left} ${left === 1 ? 'heart' : 'hearts'}.`;
  return to.way;
}
/** Walk to a space with nothing on it. Returns the cells walked, or null. */
export function stroll(g, x, z) {
  if (g.end) return null;
  const from = reachNow(g), p = playerNow(g);
  if (!from.has(key(x, z)) || (p.x === x && p.z === z)) return null;
  const way = wayTo(from, x, z);
  p.x = x; p.z = z; p.at = null;
  return way;
}

const friendNear = (g, p) => g.players.some((o) => o !== p && Math.abs(o.x - p.x) + Math.abs(o.z - p.z) <= NEAR);
/** What has to be rolled for a try, 1 to 6: a miss and a friend each make it one less. PURE. */
export const needFor = (g, tryId, extra = 0) => Math.min(DIE - 1, Math.max(1, LUCK[g.luck] - (g.misses[tryId] || 0) - (friendNear(g, playerNow(g)) ? 1 : 0) - extra));
// How many are left is kept as a number, for a player (`hearts`) and for a foe (`foes`), as games kept before have it.
const heartsLeft = (left, most, lost) => changeHearts({ left, most }, -lost).left;
const foeLeft = (g, spot) => g.foes[spot.id] ?? spot.foe.hearts;
export const foeHearts = (g, spot) => (g.mode === 'fight' && spot?.foe ? foeLeft(g, spot) : 0);

/** How far past "like anybody" somebody is at something, 0 with no stats. Below it only where asked. */
const past = (p, id) => (p.stats ? p.stats[id] - LIKE_ANYBODY : 0);
/** The most hearts this player can have. Nobody has fewer for not being tough: three is few enough. */
export const heartsMost = (p) => HEARTS + Math.max(0, past(p, 'tough'));
const goodAt = (p, kind) => !!kind && !!p.playsAs && String(kind).split(' ').includes(CLASS_KINDS[p.playsAs]);
/** What makes a try easier or harder for this player: { ease, good, stat }. `good`: their class does; `stat`: it is this one that says. PURE. */
export function easeFor(p, kind) {
  const good = goodAt(p, kind);
  if (!p.stats || !kind) return { ease: good ? 1 : 0, ...(good ? { good } : {}) };
  const ids = String(kind).split(' ').flatMap((k) => KIND_STATS[k] || []), stat = ids.reduce((a, b) => (past(p, b) > past(p, a) ? b : a), ids[0]), by = stat ? past(p, stat) : 0;
  return good && by <= 1 ? { ease: 1, good } : by ? { ease: by, stat } : { ease: 0 };
}
/** Something of a class's, once on each board: true the first time, and it is remembered. `what` is 'own' or 'again'. */
const usedUp = (g, p, what) => !!p.once?.includes(`${what}:${g.board}`);
const useUp = (g, p, what) => { p.once = [...(p.once || []), `${what}:${g.board}`]; };
/** These players in the classes they have now ('' for none), for a game gone on with. */
export function setClasses(g, byId) {
  for (const p of g.players) { const id = classOf(byId[p.id])?.id; if (id) p.playsAs = id; else delete p.playsAs; }
  return g;
}

/** The same for stats (null for none). Hearts somebody no longer has room for go; nobody is put to sleep by it. */
export function setStats(g, byId) {
  for (const p of g.players) { const s = cleanStats(byId[p.id]), full = p.hearts >= heartsMost(p); if (s) p.stats = s; else delete p.stats; p.hearts = full ? heartsMost(p) : Math.min(p.hearts, heartsMost(p)); }
  return g;
}

/** What can be done here: [{ id, label, need, good, stat, ease }]; `need` only where a die is rolled, and the rest as easeFor has it. The last is always to walk on. PURE. */
export function choicesNow(g) {
  const spot = spotNow(g);
  if (!spot) return [];
  const p = playerNow(g), story = g.mode === 'story';
  const out = spot.choices.filter((c) => holds(g, c.when)).map((c) => { const { ease, ...why } = easeFor(p, c.kind); return { id: c.id, label: c.label, ...(c.try && !story ? { need: needFor(g, `${spot.id}.${c.id}`, ease), ...why, ease } : {}) }; });
  // THE FIGHT COMES FIRST where fights were asked for. It used to be under the kind ways, and Mike played a whole story with fights on and
  // met none (2026-12-28). AGAINST: somebody going down the list by switch passes two more to be kind. FOR: they picked "With fights".
  if (spot.foe && g.mode === 'fight') {
    const { ease, ...why } = easeFor(p, 'brave');
    out.unshift({ id: 'swing', label: 'Swing at it', need: needFor(g, `${spot.id}.swing`, (p.shield ? SHIELD : 0) + ease), ...why, ease }, ...(p.shield ? [] : [{ id: 'shield', label: 'Hold up your shield' }]));
  }
  if (OWN[p.playsAs] && !usedUp(g, p, 'own')) out.push({ id: 'own', label: OWN[p.playsAs].label });
  out.push({ id: 'on', label: 'Walk on' });
  return out;
}
const rolledWords = (p, n) => `${rollWords({ rolls: [n], total: n }, nameOf(p))} `;
/** The roll for a try: { n, words }. A wizard's first miss on a board is rolled again. */
function rollFor(g, p, need, rand) {
  let n = rollDie(DIE, rand), words = rolledWords(p, n);
  if (n < need && p.playsAs === AGAIN && !usedUp(g, p, 'again')) { useUp(g, p, 'again'); n = rollDie(DIE, rand); words += `That will not do. A wave of the wand, and the die rolls again. ${rolledWords(p, n)}`; }
  g.die = n;
  return { n, words };
}
function ownThing(g, p, rand) {
  const hurt = p.playsAs === 'healer' ? g.players.filter((o) => o.hearts < heartsMost(o)) : [], { say } = OWN[p.playsAs];
  useUp(g, p, 'own');
  for (const o of hurt) o.hearts = changeHearts({ left: o.hearts, most: heartsMost(o) }, 1).left;
  g.line = hurt.length ? `You open the satchel and look after everybody. ${hurt.map((o) => `${nameOf(o)} ${o.name ? 'has' : 'have'} a heart back`).join('. ')}.` : say[Math.floor(rand() * say.length)];
  return 'talk';      // it does not end a turn
}

/** Do one of them. Returns what happened, for the sounds: 'talk' | 'yes' | 'miss' | 'hit' | 'sleep' | 'go' | 'end' | 'on', or null. */
export function choose(g, id, rand = Math.random) {
  const spot = spotNow(g), mine = choicesNow(g).find((c) => c.id === id);
  if (!mine) return null;
  const p = playerNow(g);
  g.die = null;
  if (id === 'on') { p.at = null; p.shield = false; g.line = ''; return 'on'; }
  if (id === 'shield') {
    p.shield = true; g.line = `${nameOf(p)} ${p.name ? 'holds' : 'hold'} up a shield. The next swing is easier, and nothing can reach you through it.`;
    passTurn(g); return 'yes';
  }
  if (id === 'swing') return swing(g, spot, p, mine.need, rand);
  if (id === 'own') return ownThing(g, p, rand);
  const c = spot.choices.find((x) => x.id === id), tryId = `${spot.id}.${id}`;
  let rolled = '';
  if (mine.need) {
    rolled = rollFor(g, p, mine.need, rand).words;
    if (g.die < mine.need) {
      missed(g, p, tryId);
      g.line = `${rolled}${c.miss}${needFor(g, tryId, mine.ease) < mine.need ? ' It will be a bit easier next time.' : ''}`;
      passTurn(g); return 'miss';
    }
  }
  carryOut(c, listsOf(g));
  if (c.end) { g.end = c.end; g.line = `${rolled}${adventureNow(g).endings[c.end].say}`; return 'end'; }
  if (c.go) {
    const was = g.board; g.board = c.go;
    arrive(g, was); g.line = sceneNow(g).say;
    passTurn(g); return 'go';
  }
  g.line = `${rolled}${c.say}`;
  if (c.sleep) { putToSleep(g, spot); passTurn(g); return 'sleep'; }
  if (c.talk) return 'talk';
  passTurn(g);
  return 'yes';
}
/** Each miss makes the next try easier: by one, or more for somebody clever. */
const missed = (g, p, tryId) => { g.misses[tryId] = (g.misses[tryId] || 0) + 1 + Math.max(0, past(p, 'clever')); };
function putToSleep(g, spot) {
  listsOf(g).flags.set(spot.id);
  for (const p of g.players) if (p.at === spot.id) { p.at = null; p.shield = false; }
}
function swing(g, spot, p, need, rand) {
  const rolled = rollFor(g, p, need, rand), words = { ...FIGHT, ...adventureNow(g).fight }, guarded = p.shield, tryId = `${spot.id}.swing`, hit = g.die >= need;
  p.shield = false;
  let line = rolled.words;
  if (hit) {
    g.misses[tryId] = 0;
    g.foes[spot.id] = heartsLeft(foeLeft(g, spot), spot.foe.hearts, g.die === DIE ? 2 : 1);
    if (!g.foes[spot.id]) {
      putToSleep(g, spot); passTurn(g);
      g.line = `${line}${words.beat}`;
      return 'sleep';
    }
    line += `${g.die === DIE ? words.big : words.hit} `;
  } else { missed(g, p, tryId); line += 'It only just misses. '; }
  if (guarded) line += 'It swings back, and hits your shield.';
  else if (rollDie(DIE, rand) < BACK_NEED + Math.max(0, past(p, 'quick'))) line += 'It swings back, and misses.';
  else {
    p.hearts = heartsLeft(p.hearts, heartsMost(p), 1);
    if (p.hearts > 0) line += `It swings back, and gets ${p.name || 'you'}: ${p.hearts} ${p.hearts === 1 ? 'heart' : 'hearts'} left.`;
    else {
      const { start } = boardOf(adventureNow(g), g.board);
      Object.assign(p, { hearts: heartsMost(p), x: start.x, z: start.z, at: null });
      line += `It swings back, and ${p.name || 'you'} ${p.name ? 'sits' : 'sit'} down with a bump. After a rest by the way in, all ${heartsMost(p)} hearts are back. ${words.tired}`;
    }
  }
  g.line = line;
  passTurn(g);
  return hit ? 'hit' : 'miss';
}

// ---- for the panel ----
/** Everybody and everything drawn on the board now: [{ kind, id, x, z, y, ... }], the back first. PURE. */
export function figuresNow(g) {
  const { tops } = boardOf(adventureNow(g), g.board), top = (x, z) => tops.get(key(x, z)) || 0;
  const out = sceneNow(g).spots.filter((s) => holds(g, s.when)).map((s) => {
    const down = asleep(g, s), [x, z] = down ? s.foe.rest : s.on;
    return { kind: s.foe ? 'foe' : s.who ? 'who' : 'art', id: s.id, spot: s, asleep: down, x, z, y: top(x, z), hearts: down ? 0 : foeHearts(g, s) };
  });
  for (const p of g.players) {
    const with_ = g.players.filter((o) => o.x === p.x && o.z === p.z);
    out.push({ kind: 'player', id: p.id, player: p, x: p.x, z: p.z, y: top(p.x, p.z), beside: with_.indexOf(p), of: with_.length });
  }
  return out.sort((a, b) => a.x + a.z - b.x - b.z);
}
/** Where a cell's middle is in the picture of the board. */
export const pointOf = (g, x, z) => boardPoint({ x, z, y: boardOf(adventureNow(g), g.board).tops.get(key(x, z)) || 0 });
/** The space somebody can walk to nearest a point in the picture, within `most` of it; or null. */
export function cellNear(g, px, py, most) {
  let best = null;
  for (const k of reachNow(g).keys()) {
    const [x, z] = k.split(',').map(Number), q = pointOf(g, x, z), far = Math.hypot(q.x - px, (q.y - py) * 1.7);     // a space is drawn 1.7 times as wide as it is deep
    if (far <= most && (!best || far < best.far)) best = { x, z, far };
  }
  return best;
}
/** The bag in words, '' when it is empty. PURE. */
export const bagWords = (g) => g.bag.map((i) => adventureNow(g).items[i] || i).join(', ');
/** The same bag as things for the shared inventory (inventory.js `createBag`). The story keeps its own list, so one saved before this has its things. PURE. */
export const bagThings = (g) => g.bag.map((i) => { const w = adventureNow(g).items[i] || i; return { key: `adventure:${g.adventure}.${i}`, label: w.charAt(0).toUpperCase() + w.slice(1) }; });

/** A game kept earlier, checked against the adventure as it is now, or null. PURE. */
export function gameFrom(saved) {
  try {
    const g = JSON.parse(JSON.stringify(saved)), a = ADVENTURES.find((x) => x.id === g.adventure);
    if (g.v !== 1 || !a || !a.boards[g.board] || !MODES.includes(g.mode) || !LUCK[g.luck] || g.end) return null;
    if (!Array.isArray(g.players) || !g.players.length || g.players.length > PLAYERS_MAX || !goodTurns(g)) return null;
    if (![g.flags, g.bag].every((l) => Array.isArray(l) && l.every((s) => typeof s === 'string')) || typeof g.line !== 'string') return null;
    if (![g.misses, g.foes].every((o) => o && typeof o === 'object')) return null;
    const { tops, start } = boardOf(a, g.board);
    for (const p of g.players) {
      if (!p.id) return null;
      if (cleanStats(p.stats)) p.stats = cleanStats(p.stats); else delete p.stats;
      if (!Number.isInteger(p.hearts) || p.hearts < 1 || p.hearts > heartsMost(p)) return null;
      if (!classOf(p.playsAs)) delete p.playsAs;
      if (!Array.isArray(p.once)) delete p.once;
      if (!tops.has(key(p.x, p.z))) Object.assign(p, { x: start.x, z: start.z, at: null });      // the board was changed since
    }
    return g;
  } catch { return null; }
}

/** What is wrong with an adventure's data, as sentences: every place reachable, every name known. PURE. */
export function problemsIn(a) {
  const out = [], boards = Object.entries(a.boards);
  const say = (b, s, t) => out.push(`${b}${s ? `, ${s}` : ''}: ${t}`);
  for (const [id, b] of boards) {
    const r = boardOf(a, id);
    r.problems.forEach((t) => say(id, '', t));
    const seen = new Set();
    for (const s of b.spots) {
      if (seen.has(s.id)) say(id, s.id, 'two spots with one name');
      seen.add(s.id);
      if ([s.when, ...(Array.isArray(s.say) ? s.say.map(([w]) => w) : []), ...s.choices.map((c) => c.when)].some((w) => /(^|\s)!?seen:/.test(w || ''))) say(id, s.id, '"seen:" is for a conversation with pages. Set a flag here');
      for (const c of [s.on, s.foe?.rest].filter(Boolean)) if (!r.tops.has(cellKey(c))) say(id, s.id, `${c} cannot be walked to`);
      for (const c of s.choices) {
        if (c.go && !a.boards[c.go]) say(id, s.id, `no board ${c.go}`);
        if (c.end && !a.endings[c.end]) say(id, s.id, `no ending ${c.end}`);
        if (c.kind && !String(c.kind).split(' ').every((k) => KINDS.includes(k))) say(id, s.id, `${c.id} is of a kind nobody is good at: ${c.kind}`);
        if (c.try && !c.miss) say(id, s.id, `${c.id} has nothing to say for a miss`);
        if (!c.say && !c.go && !c.end) say(id, s.id, `${c.id} says nothing`);
        for (const i of [...(c.give || []), ...(c.take || [])]) if (!a.items[i]) say(id, s.id, `no item ${i}`);
      }
    }
  }
  return out;
}

/**
 * A story played many ways by somebody who tries what they have not tried: { games, stuck, endings, never }. `stuck` is the board somebody was left on, or ''; `endings` the
 * ones nobody got to, and `never` the choices that never came up, as [board, spot, choice]. For a story somebody has changed (maker_brick.js); it is only as sure as many tries are.
 * ONE PLAYER, NOTHING ROLLED: a miss changes nothing but the next roll, and a fight is a second way past what a choice gets past, so neither can be what makes a story end.
 * TWENTY GAMES, 1500 PRESSES, argued: the longest of ours takes a few hundred, and somebody waits for this after every change. So `ms` is how long it may go on for: past it, no new
 * game is begun, and `games` says how many there were. A slow device tries fewer, and does not stand still.
 */
export function playThrough(a, { games = 20, presses = 1500, ms = Infinity, clock = () => performance.now() } = {}) {
  const giveBack = lendAdventure(a = { ...a, like: a.like || a.id, id: 'play-through' }), begun = clock();      // `like`: its own boards, and not the last one's that was played through
  let r = 20261228; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const seen = new Map(), ends = new Set(), count = (m, k) => m.get(k) || 0, least = (l, m, f) => { const n = Math.min(...l.map((x) => count(m, f(x)))); return l.filter((x) => count(m, f(x)) === n); };
  let stuck = '', n = 0;
  try {
    for (; n < games && !stuck && (!n || clock() - begun < ms); n++) {
      const g = newGame({ adventure: a.id, mode: 'story' }), tried = new Map();
      for (let k = 0; !g.end && k < presses; k++) {
        const at = playerNow(g).at, here = choicesNow(g), l = here.length ? here : placesNow(g), f = (x) => (here.length ? `${g.board}/${at}/${x.id}` : `${g.board}/${x.spot.id}`);
        if (!l.length) break;
        let some = least(l, tried, f); if (n % 2) some = least(some, seen, f);
        const x = some[Math.floor(rnd() * some.length)], key1 = f(x);
        tried.set(key1, count(tried, key1) + 1); seen.set(key1, count(seen, key1) + 1);
        if (here.length) choose(g, x.id, rnd); else go(g, x.spot.id);
      }
      if (g.end) ends.add(g.end); else stuck = g.board;
    }
  } finally { giveBack(); }
  return { games: n, stuck, endings: Object.keys(a.endings).filter((e) => !ends.has(e)),
    never: Object.entries(a.boards).flatMap(([b, { spots }]) => spots.flatMap((s) => s.choices.filter((c) => !seen.has(`${b}/${s.id}/${c.id}`)).map((c) => [b, s, c]))) };
}
