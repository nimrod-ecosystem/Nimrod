// game_file.js — A GAME AS A SMALL FILE: WHAT MAY BE IN ONE, AND WHETHER IT CAN BE PLAYED (row 2.825, 2026-12-26, beta).
//
// Mike, 2026-12-26: "when this timer goes off, that thing happens. When this button gets clicked, that thing happens ... either have a
// human make the game module or have like their AI make the game module by telling them".
//
// CHECKED FIRST (register.py --find game maker, rule, state machine): statemachine.js already runs "when this, do that" from data, for
// Lineup. escape_design.js and adventure_written.js check a room and a story in this way. This is the general one, and it is turned
// into what statemachine.js runs (game_run.js).
//
//   game  { format, name, about?, start: '<scene>', pieces: { id: piece }, scenes: { id: scene } }
//   piece { kind: 'button' | 'words' | 'picture' | 'timer' | 'counter', ... }             KINDS   (and what moves: 'ball' | 'paddle' | 'bricks' | 'block', game_field.js)
//   scene { show: [piece ids], rules: [rule], ending?: true }
//   rule  { when: '<WHENS>', if?: '<IFS>' or a list of them, do: ['<DOS>', { 'pick one': ['<DOS>', ...] }] }
//
// *** ONE LIST OF WHAT CAN BE SAID. *** A line in WHENS, IFS, or DOS is its own pattern, its own way to be written back, and its own
// line in the instructions an AI is given (`instructions`), so what we tell an AI and what we accept cannot drift apart.
//
// *** A FILE IS A LIST, NOT A PROGRAM. *** Whatever is not on the list is refused, extra keys too, and nothing in a file is ever run
// or fetched. It cannot name a message, a panel, a person, or a web address. Its words are only ever shown as words.
//
// NOTHING THAT CANNOT END IS PLAYED: every scene has to lead to an ending (statemachine.js `escapeGaps`), and then `tryOut` plays the
// game many times by pressing at random, and says where it got stuck. It cannot say whether a game is any fun.
import { escapeGaps } from './statemachine.js';
import { PICTURE_NAMES, SOUND_NAMES, COUNT_MAX } from './game_pieces.js';
import { createRun } from './game_run.js';
import { isThing } from './game_field.js';

export const GAME_FORMAT = 'nimrod.game.v1';
// THE CAPS, argued: all are far past a game made this way, and small enough that a file is read, tried out, and kept in a moment.
export const MAX = Object.freeze({ file: 32000, name: 60, about: 200, words: 400, label: 60, pieces: 40, scenes: 40, rules: 40, dos: 12,
  buttons: 8,        // on the screen at once: with one switch, more is a long wait for the light
  seconds: 600 });   // ten minutes
const ID_RE = /^[a-z][a-z0-9_-]{0,29}$/;

/** What a piece may say about itself. `must`: it cannot be left out. */
export const KINDS = Object.freeze({
  button: { about: 'something to press', keys: { words: { text: MAX.label, must: true, about: 'what is on it' }, picture: { of: PICTURE_NAMES, about: 'a picture on it' } } },
  words: { about: 'words to read', keys: { words: { text: MAX.words, must: true, about: 'the words' } } },
  picture: { about: 'a picture to look at', keys: { picture: { of: PICTURE_NAMES, must: true, about: 'which picture' }, words: { text: MAX.label, about: 'what it shows, for somebody who cannot see it' } } },
  timer: { about: 'counts down. It starts when a rule starts it', keys: { seconds: { min: 1, max: MAX.seconds, must: true, about: 'how long' }, words: { text: MAX.label, about: 'its name on the screen' } } },
  counter: { about: 'remembers a number: a score, lives, whether you have the key', keys: { start: { min: -COUNT_MAX, max: COUNT_MAX, about: 'the number it starts at, 0 if you leave it out' }, words: { text: MAX.label, about: 'its name on the screen' } } },
  // What moves and bumps (game_field.js). The field is 100 across and 62 down. ARGUED: a ball slower than 10 looks stuck, and faster than 60 cannot be followed; a
  // paddle narrower than 10 is seldom under the ball in time with one switch; the wall has breakout.js's own most, and a brick with 9 hits is one figure.
  ball: { about: 'goes across the field and comes off whatever it bumps. It waits on the paddle until a rule throws it', keys: { speed: { min: 10, max: 60, about: 'how fast it goes, 28 if you leave it out, which is slow' } } },
  paddle: { about: 'at the bottom of the field, for the ball to come off. It glides from side to side, and a rule stops it', keys: { wide: { min: 10, max: 60, about: 'how wide, 26 if you leave it out' }, speed: { min: 5, max: 60, about: 'how fast it glides, 22 if you leave it out' } } },
  bricks: { about: 'a wall of bricks at the top of the field. A ball that hits one knocks it out', keys: { rows: { min: 1, max: 8, must: true, about: 'how many rows' }, across: { min: 5, max: 12, must: true, about: 'how many in a row' }, hits: { min: 1, max: 9, about: 'how many hits each one takes, 1 if you leave it out' } } },
  block: { about: 'stays in one place on the field, and a ball comes off it', keys: { left: { min: 0, max: 96, must: true, about: 'how far from the left side' }, top: { min: 0, max: 56, must: true, about: 'how far from the top' }, wide: { min: 4, max: 100, about: 'how wide, 16 if you leave it out' }, high: { min: 2, max: 56, about: 'how high, 6 if you leave it out' },
    picture: { of: PICTURE_NAMES, about: 'a picture in place of a plain block' }, words: { text: MAX.label, about: 'what it is, for somebody who cannot see it' } } },
});
/** What a page calls each of them. */
export const FIELD_LABELS = Object.freeze({ words: 'Words', seconds: 'Seconds', start: 'Starts at', picture: 'Picture', speed: 'Speed', wide: 'How wide', rows: 'Rows', across: 'Bricks in a row', hits: 'Hits each takes', left: 'From the left', top: 'From the top', high: 'How high' });

// ---- the lines. Words in capitals are filled in ------------------------------------------------------------------------------------
const WANTS = { BUTTON: ['button'], TIMER: ['timer'], COUNTER: ['counter'], WORDS: ['words'], BALL: ['ball'], PADDLE: ['paddle'], BRICKS: ['bricks'], THING: ['paddle', 'bricks', 'block'], PIECE: null, SCENE: null, SOUND: null, NUMBER: null, TEXT: null };
const isSlot = (w) => Object.hasOwn(WANTS, w);
function lines(rows) {
  return Object.freeze(rows.map(([op, form, about]) => {
    const parts = form.split(' ');
    return Object.freeze({ op, form, about, parts, slots: parts.filter(isSlot),
      re: new RegExp(`^${parts.map((w) => (!isSlot(w) ? w : w === 'NUMBER' ? '(-?\\d{1,4})' : w === 'TEXT' ? '(.+)' : '([A-Za-z0-9_-]+)')).join(' ')}$`) });
  }));
}
export const WHENS = lines([
  ['starts', 'scene starts', 'this scene has just come up'],
  ['pressed', 'BUTTON pressed', 'somebody pressed it'],
  ['ends', 'TIMER ends', 'its time is up'],
  ['reaches', 'COUNTER reaches NUMBER', 'it has just come to that number, counting up or down'],
  ['hits', 'BALL hits THING', 'it came off a paddle, a brick, or a block'],
  ['side', 'BALL hits a side', 'or the top'],
  ['falls', 'BALL falls', 'it went out at the bottom. It is waiting on the paddle again already'],
  ['loses', 'BRICKS loses a brick', 'one was knocked out'],
  ['gone', 'BRICKS all gone', 'the last one was knocked out'],
]);
export const IFS = lines([
  ['is', 'COUNTER is NUMBER', 'exactly that number'],
  ['least', 'COUNTER is at least NUMBER', 'that number or more'],
  ['less', 'COUNTER is less than NUMBER', 'below that number'],
  ['waiting', 'BALL is waiting', 'nobody has thrown it yet'],
  ['moving', 'BALL is moving', ''],
]);
export const DOS = lines([
  ['show', 'show PIECE', ''], ['hide', 'hide PIECE', ''],
  ['change', 'change WORDS to TEXT', 'new words for a piece of the kind "words"'],
  ['add', 'add NUMBER to COUNTER', ''], ['take', 'take NUMBER from COUNTER', ''],
  ['start', 'start TIMER', 'from its full time'], ['stop', 'stop TIMER', ''],
  ['throw', 'throw BALL', 'only when it is waiting'], ['catch', 'catch BALL', 'it waits on the paddle again'],
  ['press', 'press PADDLE', 'it stops where it is, or sets off again toward the ball'], ['fill', 'fill BRICKS', 'every brick is back'],
  ['play', 'play SOUND', ''],
  ['go', 'go to SCENE', 'every other thing in the rule happens first'],
]);
export const PICK = 'pick one';

/** A line read: { row, op, args } with one arg a slot, numbers as numbers; null when it is not one of them. PURE. */
export function readLine(table, text) {
  if (typeof text !== 'string') return null;
  const t = text.trim().replace(/\s+/g, ' ');
  for (const row of table) {
    const m = row.re.exec(t);
    if (m) return { row, op: row.op, args: row.slots.map((s, i) => (s === 'NUMBER' ? Number(m[i + 1]) : m[i + 1])) };
  }
  return null;
}
/** Every line of a table that can be said in this game: `change` and the numbers with something to start from, which is changed after. PURE. */
export function linesFor(game, table) {
  const ids = Object.keys(game.pieces), of = (slot) => (slot === 'NUMBER' ? [1] : slot === 'TEXT' ? ['New words'] : slot === 'SOUND' ? SOUND_NAMES : slot === 'SCENE' ? Object.keys(game.scenes)
    : ids.filter((id) => !WANTS[slot] || WANTS[slot].includes(game.pieces[id].kind)));
  return table.flatMap((row) => row.slots.reduce((all, slot) => all.flatMap((args) => of(slot).map((a) => [...args, a])), [[]]).map((args) => writeLine({ row, args })));
}
/** ... and written back. */
export function writeLine({ row, args }) { let i = 0; return row.parts.map((w) => (isSlot(w) ? args[i++] : w)).join(' '); }

// ---- checking -----------------------------------------------------------------------------------------------------------------------
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const listed = (a) => (a.length > 12 ? `${a.slice(0, 12).join(', ')}, and ${a.length - 12} more` : a.join(', ')) || 'none';
const LINK = /(https?:|www\.|\/\/)/i;

/**
 * A game from anywhere, checked: { game, problems, advice }. `game` is a clean copy, and null while there is any problem. Problems and
 * advice are sentences, meant to be read by a person or handed back to the AI that wrote the file. PURE but for `rand`.
 * `shape`: only that every name in it is right, not that it can be played: for one that is still being made (maker_lists.js).
 */
export function checkGame(raw, { rand, shape = false } = {}) {
  const problems = [], advice = [];
  const bad = (s) => { if (problems.length < 30) problems.push(s); };          // more than thirty is a different kind of file
  const done = (game = null) => ({ game: problems.length ? null : game, problems, advice });
  if (!plain(raw)) { bad('This is not a game file. It should start with { and have a "format" in it.'); return done(); }
  if (raw.format !== GAME_FORMAT) { bad(`The file's "format" has to be "${GAME_FORMAT}".`); return done(); }

  const extra = (o, known, where) => { for (const k of Object.keys(o)) if (!known.includes(k)) bad(`${where} has "${k.slice(0, 40)}", which is not something a game can have there. It can have: ${listed(known)}.`); };
  const text = (v, max, where, must) => {
    if (v === undefined && !must) return undefined;
    if (typeof v !== 'string' || !v.trim()) { bad(`${where} needs some words.`); return undefined; }
    const t = v.trim().replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ');
    if (t.length > max) bad(`${where} is ${t.length} letters long. The most is ${max}.`);
    if (LINK.test(t)) bad(`${where} has a web address in it. A game cannot have one.`);
    return t;
  };
  extra(raw, ['format', 'name', 'about', 'start', 'pieces', 'scenes'], 'The file');
  const game = { format: GAME_FORMAT, name: text(raw.name, MAX.name, 'The game\'s "name"', true) };
  const about = text(raw.about, MAX.about, 'The game\'s "about"');
  if (about) game.about = about;

  const group = (v, name, max) => {
    if (!plain(v) || !Object.keys(v).length) { bad(`The file needs "${name}", with at least one in it.`); return []; }
    const ids = Object.keys(v);
    if (ids.length > max) { bad(`There are ${ids.length} ${name}. The most is ${max}.`); return []; }
    return ids.filter((id) => {
      if (!ID_RE.test(id)) { bad(`"${id.slice(0, 40)}" cannot be a name in "${name}". Use small letters, numbers, - and _, no spaces, starting with a letter, 30 at most.`); return false; }
      if (!plain(v[id])) { bad(`"${id}" in "${name}" has to be a { } with things in it.`); return false; }
      return true;
    });
  };
  const pieceIds = group(raw.pieces, 'pieces', MAX.pieces), sceneIds = group(raw.scenes, 'scenes', MAX.scenes);
  if (problems.length) return done();

  // The pieces.
  game.pieces = {};
  for (const id of pieceIds) {
    const p = raw.pieces[id], K = typeof p.kind === 'string' && Object.hasOwn(KINDS, p.kind) ? KINDS[p.kind] : null;
    if (!K) { bad(`The piece "${id}" ${p.kind === undefined ? 'needs a "kind"' : `has the kind "${String(p.kind).slice(0, 40)}", and there is no such kind`}. The kinds are: ${listed(Object.keys(KINDS))}.`); continue; }
    extra(p, ['kind', ...Object.keys(K.keys)], `The piece "${id}"`);
    const q = game.pieces[id] = { kind: p.kind };
    for (const [k, f] of Object.entries(K.keys)) {
      const v = p[k], where = `The piece "${id}": "${k}"`;
      if (f.text) { const t = text(v, f.text, where, f.must); if (t !== undefined) q[k] = t; continue; }
      if (v === undefined) { if (f.must) bad(`${where} is missing.`); continue; }
      if (f.of) { if (typeof v === 'string' && f.of.includes(v)) q[k] = v; else bad(`${where} is "${String(v).slice(0, 40)}", and there is no picture called that. Some there are: ${listed(f.of)}.`); }
      else if (Number.isInteger(v) && v >= f.min && v <= f.max) q[k] = v;
      else bad(`${where} has to be a whole number from ${f.min} to ${f.max}.`);
    }
  }

  // The scenes and their rules. `line` reads one, and says what is wrong with it.
  // A piece whose kind is wrong has been said already: what uses it is not said to be wrong too.
  const kindOf = (id) => (Object.hasOwn(game.pieces, id) ? game.pieces[id].kind : pieceIds.includes(id) ? '?' : null);
  const isScene = (id) => sceneIds.includes(id);
  const line = (table, v, where, what) => {
    const r = readLine(table, v);
    if (!r) { bad(`${where} has ${String(JSON.stringify(v)).slice(0, 80)} as ${what}. It can be: ${table.map((x) => x.form).join('; ')}.`); return null; }
    let ok = true;
    const no = (s) => { ok = false; bad(`${where}: "${writeLine(r).slice(0, 80)}" ${s}`); };
    r.row.slots.forEach((slot, i) => {
      const a = r.args[i];
      if (slot === 'SCENE') { if (!isScene(a)) no(`goes to "${a}", and there is no scene called that. The scenes are: ${listed(sceneIds)}.`); }
      else if (slot === 'SOUND') { if (!SOUND_NAMES.includes(a)) no(`names a sound we do not have. The sounds are: ${listed(SOUND_NAMES)}.`); }
      else if (slot === 'TEXT') text(a, MAX.words, `${where}: the new words`, true);
      else if (slot !== 'NUMBER') {
        const k = kindOf(a), want = WANTS[slot];
        if (!k) no(`is about "${a}", and there is no piece called that. The pieces are: ${listed(pieceIds)}.`);
        else if (want && !want.includes(k) && k !== '?') no(`needs a piece of the kind ${want.map((w) => `"${w}"`).join(' or ')}, and "${a}" is a "${k}".`);
      }
    });
    if ((r.op === 'add' || r.op === 'take') && r.args[0] < 1) no('needs a number of 1 or more. To count down, use "take".');
    return ok ? writeLine(r) : null;
  };
  game.start = raw.start;
  game.scenes = {};
  for (const id of sceneIds) {
    const s = raw.scenes[id], where = `The scene "${id}"`, q = game.scenes[id] = { show: [], rules: [] };
    extra(s, ['show', 'rules', 'ending'], where);
    if (s.ending !== undefined && typeof s.ending !== 'boolean') bad(`${where}: "ending" has to be true or false.`);
    if (s.ending === true) q.ending = true;
    if (!Array.isArray(s.show)) bad(`${where} needs "show", a list of the pieces that are there when it starts.`);
    else for (const p of s.show.slice(0, MAX.pieces * 2)) {
      if (typeof p !== 'string' || !kindOf(p)) bad(`${where} shows "${String(p).slice(0, 40)}", and there is no piece called that. The pieces are: ${listed(pieceIds)}.`);
      else if (!q.show.includes(p)) q.show.push(p);
    }
    if (s.rules !== undefined && !Array.isArray(s.rules)) { bad(`${where}: "rules" has to be a list.`); continue; }
    const rules = s.rules || [];
    if (rules.length > MAX.rules) { bad(`${where} has ${rules.length} rules. The most is ${MAX.rules}.`); continue; }
    rules.forEach((r, n) => {
      const at = `${where}, rule ${n + 1}`;
      if (!plain(r)) { bad(`${at} has to be a { } with "when" and "do" in it.`); return; }
      extra(r, ['when', 'if', 'do'], at);
      const when = line(WHENS, r.when, at, '"when"');
      const asked = r.if === undefined ? [] : [].concat(r.if);
      if (!Array.isArray(r.do) || !r.do.length) { bad(`${at} needs "do", a list of what happens.`); return; }
      if (r.do.length > MAX.dos || asked.length > MAX.dos) { bad(`${at} is too long. The most in one "do" or "if" is ${MAX.dos}.`); return; }
      const ifs = asked.map((x) => line(IFS, x, at, 'an "if"'));
      const dos = r.do.map((x) => {
        if (!plain(x)) return line(DOS, x, at, 'something to do');
        extra(x, [PICK], `${at}, in "do"`);
        const from = x[PICK];
        if (!Array.isArray(from) || from.length < 2 || from.length > MAX.dos) { bad(`${at}: "${PICK}" needs a list of 2 to ${MAX.dos} things to pick from.`); return null; }
        return { [PICK]: from.map((y) => line(DOS, y, at, 'something to pick')) };
      });
      q.rules.push({ when, ...(ifs.length ? { if: ifs } : {}), do: dos });
    });
  }
  if (typeof raw.start !== 'string' || !isScene(raw.start)) bad(`"start" has to be the name of the first scene. The scenes are: ${listed(sceneIds)}.`);
  if (problems.length || shape) return done(game);

  // Now that every name is right: can it be played, and does it end?
  const goes = (s) => s.rules.flatMap((r) => r.do.flatMap((d) => (typeof d === 'string' ? [d] : d[PICK]))).map((d) => readLine(DOS, d)).filter((d) => d.op === 'go').map((d) => d.args[0]);
  const ends = sceneIds.filter((id) => game.scenes[id].ending);
  if (!ends.length) { bad('No scene is an ending. Put "ending": true on the last one.'); return done(); }
  for (const id of ends) if (game.scenes[id].rules.some((r) => r.when !== 'scene starts') || goes(game.scenes[id]).length) bad(`The scene "${id}" is an ending, so the game is over there. Only "scene starts" rules work in one, with no "go to".`);
  if (game.scenes[game.start].ending) bad(`The game starts at "${game.start}", which is an ending.`);
  // Every ending leads to one last place, and whatever cannot get there is a scene nobody gets out of.
  const LAST = '$end', states = { [LAST]: {} };
  for (const id of sceneIds) states[id] = { on: { go: [...goes(game.scenes[id]), ...(game.scenes[id].ending ? [LAST] : [])].map((to) => ({ to })) } };
  for (const id of escapeGaps({ initial: LAST, states })) bad(`Nothing leads from the scene "${id}" to an ending. Give it a rule with a "go to".`);
  const seen = new Set([game.start]), todo = [game.start];
  while (todo.length) for (const to of goes(game.scenes[todo.pop()])) if (!seen.has(to)) { seen.add(to); todo.push(to); }
  const crowd = (id) => bad(`In the scene "${id}", more than ${MAX.buttons} buttons can be showing at once. That is too many to get to with one switch.`);
  for (const id of sceneIds) {
    const s = game.scenes[id], heard = new Set(s.rules.map((r) => r.when)), buttons = s.show.filter((p) => kindOf(p) === 'button');
    if (!seen.has(id)) advice.push(`Nothing goes to the scene "${id}", so nobody will see it.`);
    if (buttons.length > MAX.buttons) crowd(id);
    for (const p of buttons) if (!heard.has(`${p} pressed`)) advice.push(`In the scene "${id}", nothing happens when "${p}" is pressed.`);
    const does = s.rules.flatMap((r) => r.do).flatMap((d) => (typeof d === 'string' ? [d] : d[PICK]));
    for (const p of s.show) if (kindOf(p) === 'ball' && !does.includes(`throw ${p}`)) advice.push(`In the scene "${id}", nothing throws "${p}", so it only waits.`);
  }
  if (problems.length) return done();
  const t = tryOut(game, { rand });
  if (t.loop) bad(`In the scene "${t.loop}", rules set each other off and never stop.`);
  if (t.slow) bad('This game does so much at each press that it could not be tried out. Take some rules out, or some of what they do.');
  if (t.stuck) bad(`A player can get stuck in the scene "${t.stuck}": there was nothing to press that does anything, and no timer running.`);
  if (t.crowded) crowd(t.crowded);
  if (!problems.length && !t.ended) advice.push(`Pressing at random for ${t.games} games never got to an ending. It may only be long, or it may need a second look.`);
  return done(game);
}

/** The text of a file or a paste, checked. An AI often puts ``` round what it writes, or a sentence before it: both are taken off. */
export function readGame(text, opts) {
  const no = (say) => ({ game: null, problems: [say], advice: [] });
  const t = String(text ?? '');
  if (t.length > MAX.file) return no(`The file is ${t.length} letters long. The most is ${MAX.file}.`);
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) return no('There is no game in this. A game file starts with { and ends with }.');
  let raw;
  try { raw = JSON.parse(t.slice(a, b + 1)); } catch (err) { return no(`The file is not valid JSON, so it cannot be read. The browser says: ${err.message}`); }
  return checkGame(raw, opts);
}

/** The same numbers each time, so a file is not right today and wrong tomorrow. */
const seeded = (s) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
/**
 * Play it many times, pressing at random. { games, ended, stuck, loop, crowded, slow }: stuck, loop, and crowded are the scene it was seen in, or ''.
 * SIXTY GAMES OF UP TO 400 PRESSES, argued: enough to go down the ways through a game this size many times, and over in a blink.
 * FOUR when something moves: every step of a ball is worked out, and it is tried again at each change in the Module Maker. In two of them the paddle keeps up with
 * the ball by itself, so it is seen won; in the others it is wherever the presses left it, so it is seen lost.
 * SLOW: a file from a stranger can be written so that each press does thousands of things, and trying it out would hold the page still for minutes. It is
 * given up after TRY_MS: two seconds, argued: many times what any game of ours takes, and short enough to wait for.
 */
export const TRY_MS = 2000;
export function tryOut(game, { rand = seeded(20261226), games = Object.values(game.pieces).some(isThing) ? 4 : 60, presses = 400, most = TRY_MS } = {}) {
  const out = { games, ended: 0, stuck: '', loop: '', crowded: '', slow: false }, end = performance.now() + most;
  for (let g = 0; g < games && !out.loop && !out.stuck && !out.slow; g++) {
    const run = createRun(game, { rand, helped: g % 2 === 0 });
    run.start();
    for (let n = 0; n <= presses; n++) {
      if (performance.now() > end) { out.slow = true; break; }
      const v = run.view();
      if (v.looped) { out.loop = v.scene; break; }
      if (v.ended) { out.ended += 1; break; }
      if (v.shown.filter((p) => game.pieces[p].kind === 'button').length > MAX.buttons) out.crowded ||= v.scene;
      const can = run.pressable(), wait = run.nextEnd();
      if (!can.length && !wait) { out.stuck = v.scene; break; }
      // Mostly presses, and one time in five the clock runs on instead: both ways of losing a race get seen.
      if (can.length && (!wait || rand() < 0.8)) run.press(can[Math.min(can.length - 1, Math.floor(rand() * can.length))]);
      else run.tick(wait);
    }
    run.stop();
  }
  return out;
}

// ---- a rule in words -----------------------------------------------------------------------------------------------------------------
const quote = (s) => `“${s}”`;
/** What a piece is called in a sentence: the words on it, and its own name too when another has the same. Words to read go by their own
 *  name: they are long, and a rule can change them, so "change “The rose is happy.” to “The rose is thirsty.”" would soon be untrue. */
export function nameOf(game, id) {
  const p = game.pieces[id], w = p?.words;
  if (!w || p.kind === 'words') return quote(id);
  return Object.values(game.pieces).filter((x) => x.words === w).length > 1 ? `${quote(w)} (${id})` : quote(w);
}
const SAYS = {
  starts: 'When this scene starts', pressed: 'When % is pressed', ends: 'When % runs out', reaches: 'When % gets to %', hits: 'When % hits %', side: 'When % hits a side', falls: 'When % falls', loses: 'When a brick is knocked out of %', gone: 'When % is all gone',
  is: '% is %', least: '% is at least %', less: '% is less than %', waiting: '% is waiting', moving: '% is moving',
  show: 'show %', hide: 'hide %', change: 'change the words of % to %', add: 'add % to %', take: 'take % from %', start: 'start %', stop: 'stop %', throw: 'throw %', catch: 'put % back on the paddle', press: 'press % (it stops, or sets off again)', fill: 'put every brick back in %', play: 'play the % sound', go: 'go to the scene %',
};
/** One line as parts: strings, and { n, path, at } or { text, path, at } where a number or new words stand, so a page can put a box there. */
function sayLine(game, table, v, path) {
  const r = readLine(table, v), bits = SAYS[r.op].split('%'), out = [bits[0]];
  r.row.slots.forEach((slot, i) => {
    const a = r.args[i];
    out.push(...(slot === 'NUMBER' ? [{ n: a, path, at: i }] : slot === 'TEXT' ? ['“', { text: a, path, at: i }, '”'] : [slot === 'SOUND' ? a : slot === 'SCENE' ? quote(a) : nameOf(game, a)]), bits[i + 1]);
  });
  return out;
}
const joined = (lists, last = 'and') => lists.flatMap((l, i) => (i ? [`${lists.length > 2 ? ',' : ''} ${i === lists.length - 1 ? `${last} ` : ''}`, ...l] : l));
/** Rule `i` of a scene, as one sentence in parts. `sentence` below joins them. PURE. */
export function sayRule(game, scene, i) {
  const r = game.scenes[scene].rules[i], at = [scene, i];
  const ifs = (r.if || []).map((x, k) => sayLine(game, IFS, x, [...at, 'if', k]));
  const dos = r.do.map((d, k) => (typeof d === 'string' ? sayLine(game, DOS, d, [...at, 'do', k])
    : ['do one of these, picked at random (', ...joined(d[PICK].map((y, m) => sayLine(game, DOS, y, [...at, 'do', k, PICK, m])), 'or'), ')']));
  return [...sayLine(game, WHENS, r.when, [...at, 'when']), ...(ifs.length ? [', if ', ...joined(ifs)] : []), ': ', ...joined(dos), '.'].filter((p) => p !== '');
}
/** One line of a table, as words. PURE. */
export const sayOne = (game, table, v) => sayLine(game, table, v, []).map((p) => p.n ?? p.text ?? p).join('');
export const sentence = (game, scene, i) => sayRule(game, scene, i).map((p) => p.n ?? p.text ?? p).join('');
/** A copy of the game with that one number, or those new words, changed. `path` and `at` as `sayRule` gave them. Check it before it is kept. PURE. */
export function withValue(game, path, at, v) {
  const g = structuredClone(game), [scene, i, ...rest] = path, last = rest.pop();
  let o = g.scenes[scene].rules[i];
  for (const k of rest) o = o[k];
  const r = readLine(path[2] === 'do' ? DOS : path[2] === 'if' ? IFS : WHENS, o[last]);
  r.args[at] = v;
  o[last] = writeLine(r);
  return g;
}

/** WHAT AN AI IS TOLD, made from the lists above. `want`: the game somebody asked for. `example`: a game that works. */
export function instructions({ want = '', example = null } = {}) {
  const rows = (t) => t.map((x) => `  "${x.form}"${x.about ? `   ${x.about}` : ''}`).join('\n');
  const kinds = Object.entries(KINDS).map(([k, K]) => `  "kind": "${k}"   ${K.about}\n${Object.entries(K.keys).map(([n, f]) => `      "${n}"${f.must ? '' : ' (you can leave it out)'}: ${f.about}, ${f.text ? `up to ${f.text} letters` : f.of ? 'a name from the list of pictures' : `a whole number from ${f.min} to ${f.max}`}`).join('\n')}`).join('\n');
  return `Please make a small game for Nimrod, a website of screens and games. The game is one JSON file, in the shape below.

THE GAME I WANT:
${String(want).trim() || '[write here what the game is about, and how it goes]'}

THE SHAPE
{ "format": "${GAME_FORMAT}", "name": "...", "about": "one line about it",
  "start": "the first scene",
  "pieces": { "a_name": { "kind": "...", ... } },
  "scenes": { "a_name": { "show": ["pieces there when it starts"], "rules": [ ... ], "ending": true } } }

A rule is { "when": "...", "if": "...", "do": ["...", "..."] }. "if" can be left out, and can be a list when all of them have to be true.
Leave "ending" out of every scene that is not an ending.

NAMES of pieces and scenes: small letters, numbers, - and _, no spaces, starting with a letter, 30 at most.
The game's own "name" is up to ${MAX.name} letters, and "about" up to ${MAX.about}.

THE PIECES
${kinds}

"WHEN" CAN BE
${rows(WHENS)}

"IF" CAN BE
${rows(IFS)}

"DO" CAN HAVE
${rows(DOS)}
  { "${PICK}": ["...", "..."] }   does one of them, picked at random

Put a name in place of BUTTON, TIMER, COUNTER, WORDS, BALL, PADDLE, BRICKS (a piece of that kind), THING (a paddle, bricks, or a block), PIECE (any piece), SCENE, or SOUND, a whole number in
place of NUMBER, and the new words in place of TEXT: up to ${MAX.words} letters, with any punctuation.

SOUNDS: ${SOUND_NAMES.join(', ')}
PICTURES: ${PICTURE_NAMES.join(', ')}

HOW IT RUNS
- When something happens, every rule in the scene that fits it runs, in order. A "go to" comes after all of them, and the first one wins.
- When a scene starts, only what is in its "show" can be seen, and every timer is stopped at its full time. Counters keep their numbers, and changed words stay changed.
- "COUNTER reaches" rules run after the rule that changed the number has finished.
- "Play again" starts everything over: numbers and words go back to how the file has them.
- A timer and a counter work even when they are not shown.
- On the screen, timers and counters are along the top, then pictures and words, then the buttons. Each group is in the order you write the pieces.
- A ball, a paddle, bricks, and blocks are together on one field, above the buttons. When a scene starts they are as the file has them: the ball waiting, the paddle in the middle and still, and every brick there.
- A missed ball waits on the paddle again. Nothing is lost unless a rule takes it away.
- Whoever plays can put the paddle anywhere with a finger or a mouse. With one switch they have a button, so give them one that throws the ball when it is waiting, and presses the paddle when it is moving.
- Buttons keep their places: a hidden button leaves a gap, so one can seem to jump from place to place.
- An ending stops the game. Only "scene starts" rules work there, with no "go to". Nimrod adds the "Play again" button itself.

IT HAS TO
- use only what is listed here. Anything else is refused, and there is no code.
- have a way from every scene to an ending, and always something to press, a timer running, or a ball moving. A wait with only a timer is fine.
- show ${MAX.buttons} buttons at most at one time. People play with one switch, and one press can take ten seconds, so nobody should have to be quick to get to an ending.
- have at most ${MAX.pieces} pieces, ${MAX.scenes} scenes, ${MAX.rules} rules in a scene, and ${MAX.dos} things in a "do".
- have no web addresses and no real people's names.
- be kind and clear. Short sentences are easier to read on a screen across a room.
${example ? `\nA GAME THAT WORKS\n${JSON.stringify(example, null, 1)}\n` : ''}
Answer with the JSON only. If I send you back a list of what is wrong, fix those and send the whole file again.
`;
}
