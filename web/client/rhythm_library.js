// rhythm_library.js - THE LEVELS IN A FOLDER (row 2.861). Mike, 2026-12-27: *"Is there any way for people to like download those and
// then have them in a folder and have Nimrod get them, where it would do like the song and then have the rhythm?"*
//
// Looked first: beatmap.js reads one map, folder_source.js keeps folders of pictures and music, fs_sink.js remembers a folder on this
// device. This joins them: a folder is picked once, and its levels are listed. The zips are read as they are (beatmap.js slices what it
// needs out of each), and levels already unpacked are read too, as Beat Saber's own CustomLevels folder keeps them.
//
// NOT folder_source.js's list of folders, argued. FOR: one list. AGAINST, and it wins: everything in that list is offered to the photo
// panels as a place pictures come from, and a folder of levels has a cover picture in each.
//
// AND SONGS AS MIDI FILES (.mid; midi_song.js), in the same folder and the same list: a song is a song, and nobody should have to know two places.
//
// *** NOTHING HERE LEAVES THE DEVICE. *** The folder's handle is in this browser's own storage; names, songs and notes are read into
// memory for the list and forgotten with the panel. Nothing is copied, sent, or kept in the panel's settings.
//
// WHICH BROWSERS (read 2026-12-27, caniuse and Chrome's own page): Chrome and Edge on a computer can keep a folder, and from Chrome 122
// ask once with "Allow on every visit". Firefox, Safari and phones cannot, so there the files are chosen each time (`levelsFromFiles`).

import { readMapZip, readMapFolder, whyNot } from './beatmap.js';
import { isMidi } from './midi_file.js';
import { readMidiSong } from './midi_song.js';
import { rememberFolder, recallFolder, forgetFolder } from './fs_sink.js';
import { available, pickToRead, permissionOf, allowAgain } from './user_folders.js';

export const LEVELS_KEY = 'rhythm-levels';
// THE CAPS, argued. 1,000 levels: about 5 GB of zips and a list nobody scrolls to the end of; past it the list says it stopped.
// FOR more: a collector has several thousand. AGAINST: each is opened to read its name, and a Pi's drive takes that one at a time.
export const LEVELS_MAX = 1000;
// How far down to look: the folder, a level's own folder in it, and one folder of folders between ("Downloads/levels/Song/Info.dat").
export const DEPTH_MAX = 3;
// Levels read side by side. FOR more: a fast drive could. AGAINST: a Pi's card, and memory while each zip's list of files is read.
const AT_ONCE = 4;

const isZip = (name) => /\.zip$/i.test(name);
const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });
/** One file, whichever kind it is: a map in a zip, or a MIDI song. */
const readSong = (file, name) => (isMidi(name) ? readMidiSong(file) : readMapZip(file));
const nameOf = (file) => String(file || '').replace(/^.*\//, '').replace(/\.zip$/i, '') || 'A level';

/** One level for the list, from what beatmap.js read. `open` is that reading, kept so choosing it reads nothing twice. PURE. */
export function levelRow(id, file, read) {
  if (!read || read.problem || !read.info) return { id, title: nameOf(file), artist: '', mapper: '', difficulties: [], read: null, problem: read?.problem || 'It could not be read.' };
  const i = read.info;
  const difficulties = i.difficulties.map((d) => ({ ...d, problem: whyNot(d) }));
  const stuck = difficulties.every((d) => d.problem);
  return { id, title: [i.title || nameOf(file), i.subtitle].filter(Boolean).join(' '), artist: i.artist || '', mapper: i.mapper || '', difficulties, read,
    problem: stuck ? difficulties[0].problem : '' };
}

// Read a list of { id, file, get() } a few at a time, telling `onProgress` as they come.
async function readAll(found, { onProgress = null, stopped = () => false } = {}) {
  const rows = [];
  let next = 0;
  const one = async () => {
    while (next < found.length && !stopped()) {
      const f = found[next++];
      let read;
      try { read = await f.get(); } catch { read = { problem: 'It could not be read.' }; }
      // A zip that is not a map at all is somebody's other download, not a broken level: left out without a word.
      if (!(f.maybe && read?.problem && !read.info && /no Info\.dat|not a zip/.test(read.problem))) rows.push(levelRow(f.id, f.file, read));
      try { onProgress?.(rows.length, found.length); } catch { /* the list's own */ }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, one));
  return rows.sort(byTitle);
}

/** Every level in a folder (a directory handle): `{ levels, more }`. `more`: it stopped at LEVELS_MAX. Throws only if the folder itself is gone. */
export async function levelsIn(dir, opts = {}) {
  const found = [];
  let more = false;
  const walk = async (d, at, depth) => {
    const files = new Map(), dirs = [], zips = [];
    for await (const [name, h] of d.entries()) {
      if (name.startsWith('.')) continue;
      if (h.kind === 'directory') dirs.push([name, h]);
      else { files.set(name.toLowerCase(), () => h.getFile()); if (isZip(name) || isMidi(name)) zips.push([name, h]); }
    }
    if (files.has('info.dat') && depth > 0) { found.push({ id: at, file: at, get: () => readMapFolder(files) }); return; }
    if (files.has('info.dat')) found.push({ id: d.name || 'level', file: d.name || 'A level', get: () => readMapFolder(files) });   // the level's own folder was picked
    for (const [name, h] of zips) found.push({ id: at ? `${at}/${name}` : name, file: name, maybe: isZip(name), get: async () => readSong(await h.getFile(), name) });
    if (depth >= DEPTH_MAX) return;
    for (const [name, h] of dirs) {
      if (found.length > LEVELS_MAX || opts.stopped?.()) return;
      try { await walk(h, at ? `${at}/${name}` : name, depth + 1); } catch { /* one folder that will not open does not hide the rest */ }
    }
  };
  await walk(dir, '', 0);
  if (found.length > LEVELS_MAX) { found.length = LEVELS_MAX; more = true; }
  return { levels: await readAll(found, opts), more };
}

/** Levels from files somebody chose (a phone, Firefox, Safari): zips, and unpacked levels when a whole folder was chosen. */
export async function levelsFromFiles(files, opts = {}) {
  const found = [];
  const folders = new Map();
  for (const f of [...(files || [])]) {
    const path = f.webkitRelativePath || f.name || '';
    if (isZip(path) || isMidi(path)) { found.push({ id: path, file: path, get: () => readSong(f, path) }); continue; }
    const at = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    if (!folders.has(at)) folders.set(at, new Map());
    folders.get(at).set(path.slice(at ? at.length + 1 : 0).toLowerCase(), async () => f);
  }
  for (const [at, map] of folders) if (map.has('info.dat')) found.push({ id: at || 'level', file: at || 'A level', get: () => readMapFolder(map) });
  const more = found.length > LEVELS_MAX;
  if (more) found.length = LEVELS_MAX;
  return { levels: await readAll(found, opts), more };
}

export const canKeepFolder = available;

/** Ask for the folder and keep it on this device. ONLY FROM A PRESS (the browser refuses otherwise). Null when nobody chose one. */
export async function pickLevelsFolder({ view = window, remember = rememberFolder } = {}) {
  // The first time it opens at Downloads, where a level lands; after that the browser opens it where it was.
  const dir = await pickToRead({ id: LEVELS_KEY, startIn: 'downloads', view });
  if (dir) await remember(dir, { key: LEVELS_KEY });
  return dir;
}

/** The folder kept on this device: `{ dir, state }`, state 'none', 'ready', or 'ask' (a press has to let the browser open it again). Never asks. */
export async function keptFolder({ recall = recallFolder } = {}) {
  const { handle } = await recall({ key: LEVELS_KEY });
  if (!handle) return { dir: null, state: 'none' };
  // Asked for reading only: `recallFolder`'s own answer is about writing, which this folder is not opened for.
  return { dir: handle, state: await permissionOf(handle) === 'granted' ? 'ready' : 'ask' };
}

/** Let the browser open the kept folder again. ONLY FROM A PRESS. */
export const allowFolder = async (dir) => await allowAgain(dir) === 'granted';

export const forgetLevelsFolder = ({ forget = forgetFolder } = {}) => forget({ key: LEVELS_KEY });
