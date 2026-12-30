// share_file.js — A FILE TO GIVE SOMEBODY: a thing made in Nimrod, saved so another person can open the very same one (row 2.896, 2026-12-29, beta).
//
// Mike, 2026-12-29: "if someone makes a game in the game maker, whether they make it themselves or whether their AI makes it, they should be able to share
// that game or any module"; "it should be the exact game"; "when you get something from anywhere, you can always customize it and make it your own". Where it
// is passed on (GitHub, Reddit, Discord, a friend) is up to them: Nimrod keeps no copy and has no gallery.
//
// Checked first (register.py --find share, download file, game maker; then the repo): the Game Maker already saved and opened a game as a bare file, and
// game_file.js checks one. This is the wrapper round it, so that one file can say WHAT is in it, and the next kind of thing needs a row in KINDS and not a
// format of its own. The bare files from before still open.
//
// 2026-12-30: a Module Maker project too (share_project.js, row 2.878). Its row is given by whoever opens it, `kinds`, so the Game Maker does not load the whole Module Maker for it.
//
//   { format: 'nimrod.share.v1', read_me, about?, kind: 'game', by?, thing: { ...the game, as game_file.js has it } }
//
// *** IT IS READ, NOT RUN. *** These files come from strangers. What is inside goes through that kind's own checker, which refuses whatever is not on its
// list and hands back a clean copy, and only that copy is used. A kind that is not in KINDS is not opened, so nothing here can start a module, name a panel
// or a person, or fetch an address. A new kind goes in only with a checker like that: the settings of any module at all are NOT one (a shader's are code, a
// web page's are an address, and a camera's are a camera).
//
// WHO MADE IT is left out unless they write a name. It is only what the file says, so it is shown as words and proves nothing.
//
// FILES OF SOMEBODY'S OWN go beside it in a zip (share_zip.js): a project's models do. NOT HERE YET: pictures and recordings. No kind can use one yet.
import { GAME_FORMAT, MAX, checkGame, readGame } from './game_file.js';

export const SHARE_FORMAT = 'nimrod.share.v1';
export const BY_MOST = 60;            // as long as a game's own name may be
/** The longest file that is read, in letters: three times the longest thing, as one is written out with spaces and line ends to be easy to read. */
export const TEXT_MOST = MAX.file * 3;

/** What can be in one. `most`: letters, packed tight. `read(raw)`: { thing, problems, advice }, and `thing` is a clean copy, or null. */
// `about(thing)`: lines for whoever reads the file. They are written, and not read back: what a file says about itself is somebody else's word.
export const KINDS = Object.freeze({
  game: { noun: 'game', format: GAME_FORMAT, most: MAX.file, nameOf: (g) => g.name,
    readMe: 'This is a game for Nimrod. To play it, go to https://nimrodecosystem.com/modules?m=game_maker and press "Open a game file". You can look inside it there and change it.',
    read: (raw) => { const r = checkGame(raw); return { thing: r.game, problems: r.problems, advice: r.advice }; } },
});
/** Where the kinds that are not asked for are opened. */
const OPENS = Object.freeze({ game: 'That file is a game. Open it in the Game Maker.', project: 'That file is a project. Open it in the Module Maker, under Projects.' });
const longest = (kinds) => Math.max(...Object.values(kinds).map((k) => k.most)) * 3;
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const no = (...problems) => ({ kind: '', thing: null, by: '', problems, advice: [] });
const KNOWN = ['format', 'read_me', 'about', 'kind', 'by', 'thing'];

/** A maker's name made safe to show: one line, no hidden or direction-changing letters, no web address. '' when there is nothing left. PURE. */
export function cleanBy(v) {
  if (typeof v !== 'string') return '';
  const t = v.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, BY_MOST).trim();
  return /(https?:|www\.|\/\/)/i.test(t) ? '' : t;
}

/**
 * The file for a thing: { text, filename, problems }. `text` is '' while there is any problem. It is opened again here before it is handed over, so
 * nobody is given a file that will not open. PURE.
 */
export function makeShare(kind, raw, { by = '', kinds = KINDS } = {}) {
  const K = Object.hasOwn(kinds, kind) ? kinds[kind] : null;
  if (!K) return { text: '', filename: '', problems: ['That can’t be saved as a file yet.'] };
  const { thing, problems } = K.read(raw), name = cleanBy(by);
  if (!thing) return { text: '', filename: '', problems };
  const text = JSON.stringify({ format: SHARE_FORMAT, read_me: K.readMe, ...(K.about ? { about: K.about(thing) } : {}), kind, ...(name ? { by: name } : {}), thing }, null, 1), back = readShare(text, { kinds });
  if (!back.thing) return { text: '', filename: '', problems: back.problems };
  return { text, filename: `${K.nameOf(thing).replace(/[^\p{L}\p{N} _-]/gu, '').trim() || K.noun}.nimrod.json`, problems: [] };
}

/** The text of a file or a paste, checked: { kind, thing, by, problems, advice }. `thing` is null while there is any problem, and problems are sentences. PURE. */
export function readShare(text, { kinds = KINDS } = {}) {
  const t = String(text ?? '');
  if (t.length > longest(kinds)) return no(`The file is ${t.length} letters long. The most is ${longest(kinds)}.`);
  let raw = null;
  try { raw = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { /* readGame says what is wrong with it */ }
  if (!plain(raw) || raw.format !== SHARE_FORMAT) {
    if (typeof raw?.format === 'string' && /^nimrod\.share\./.test(raw.format)) return no('This file was made by a newer Nimrod. Reload the page and try again.');
    if (!Object.hasOwn(kinds, 'game')) return no('That is not a file somebody saved from Nimrod to give away.');
    const r = readGame(t);                       // a bare game, from before this or from an AI
    return { kind: r.game ? 'game' : '', thing: r.game, by: '', problems: r.problems, advice: r.advice };
  }
  const extra = Object.keys(raw).filter((k) => !KNOWN.includes(k));
  if (extra.length) return no(`The file has "${extra[0].slice(0, 40)}" in it, which this Nimrod does not know. It may be from a newer one.`);
  const K = typeof raw.kind === 'string' && Object.hasOwn(kinds, raw.kind) ? kinds[raw.kind] : null;
  if (!K && typeof raw.kind === 'string' && Object.hasOwn(OPENS, raw.kind)) return no(OPENS[raw.kind]);
  if (!K) return no(`The file has a "${String(raw.kind).slice(0, 40)}" in it, and that can’t be opened from a file. What can be: ${Object.values(kinds).map((k) => k.noun).join(', ')}.`);
  if (JSON.stringify(raw.thing ?? null).length > K.most) return no(`The ${K.noun} in the file is too big. The most is ${K.most} letters.`);
  const r = K.read(raw.thing);
  return { kind: r.thing ? raw.kind : '', thing: r.thing, by: r.thing ? cleanBy(raw.by) : '', problems: r.problems, advice: r.advice };
}

/** The same, for a File somebody picked, with its `text`, which is '' when it was not read. Its size is looked at first, so one that is far too big is never read. */
export async function readShareFile(file, { kinds = KINDS } = {}) {
  // Four bytes is the longest a letter can be.
  if (!(file?.size <= longest(kinds) * 4)) return { ...no('That file is far too big to be something made in Nimrod.'), text: '' };
  let text = '';
  try { text = await file.text(); } catch { return { ...no('That file could not be read.'), text }; }
  return { ...readShare(text, { kinds }), text };
}
