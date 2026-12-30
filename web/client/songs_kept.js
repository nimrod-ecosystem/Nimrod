// songs_kept.js - THE SONG THAT IS OPEN, THE OTHERS, AND THE WAY BACK (row 2.878, beta). Songs are kept the way the Module Maker keeps projects (maker_project.js): the open one, the others
// beside it in the same row, everything saved as it is changed, Undo, and Save as with versions by save_as.js, which this gives what it asks a host for (copyAs, putBack).
//
// WHY NOT maker_project.js ITSELF: there, keeping is bound up with playing a place, and with looking back at a moment of it. What is the same in both could come out into one file when that is
// next opened. It is not done here, because the Module Maker's last change is still being looked at.
//
//   row  { song: the open one, kept_<id>: another, aside?: one that could not be read }
import { readSong, known, newSong, newId, changeSong, fromFile } from './songs.js';

export const ROW = 'song_book';      // not the panel's own name, which is the row its settings are in
export const KEPT = 'kept_';
export const SONGS_MOST = 30;         // as projects: a list longer than this is hard to use. A guess
export const UNDO_MOST = 50;          // as projects. A step holds only what is different in it
// In letters. A row holds two megabytes for all of somebody's songs (server/storage_line.py), and a version in a file a million letters (save_as.js FILE_MOST). Half a million is about 6,000
// notes written out, or a great many more in clips that go round.
export const SONG_LETTERS = 500000, ROW_LETTERS = 1900000;
const TOO_LONG = 'That would make the song too big to keep. Take something out first.', TOO_MANY = 'There is no room to keep more songs. Delete one first.';
const NEWER = 'A newer version of Songs saved the song that is open. Reload the page first.';
const J = JSON.stringify;

/** Every song in a row, the open one first, for somebody who only picks one: a scene. Pure. */
export const songsIn = (row) => [row?.song, ...Object.entries(row || {}).filter(([k]) => k.startsWith(KEPT)).sort(([a], [b]) => (a < b ? 1 : -1)).map(([, v]) => v)].map((x) => (x ? readSong(x) : null)).filter(Boolean);

export function createSongs({ state = null, now = () => Date.now() } = {}) {
  let song = newSong(newId(now())), undo = [], redo = [], mine = '', note = '', dead = false;
  const subs = new Set(), tell = () => { for (const f of [...subs]) { try { f(); } catch (err) { console.error('songs: a pane', err); } } };
  const no = (words) => { note = words; tell(); return false; };
  const read = () => { try { return state?.get?.() || {}; } catch { return {}; } };
  const newer = () => { const s = read().song; return typeof s?.format === 'string' && !known(s); };
  const list = () => Object.entries(read()).filter(([k, v]) => k.startsWith(KEPT) && v && typeof v === 'object').map(([k, v]) => ({ id: k.slice(KEPT.length), name: String(v.name || 'A song').slice(0, 60), ok: !!readSong(v) })).sort((a, b) => (a.id < b.id ? 1 : -1));
  const keptAs = (id) => read()[KEPT + id] || null;

  function load() {
    const kept = read().song; if (!kept || dead) return;
    const text = J(kept); if (text === mine) return;                    // our own save coming back
    const got = readSong(kept);
    if (!got) { no(newer() ? 'This was saved by a newer version of Songs. Reload the page to open it.' : 'The kept song could not be read. It is put aside when something is changed.'); return; }
    mine = text; song = got; undo = []; redo = []; tell();
  }
  /** What `patch` would make of the row, kept, or false with why not. Nothing here is changed until it is known to fit. */
  function keep(patch, next = null) {
    if (newer()) return no(NEWER);
    const text = next && J(next); if (text && text.length > SONG_LETTERS) return no(TOO_LONG);
    if (J({ ...read(), ...patch }).length > ROW_LETTERS) return no(TOO_MANY);
    const before = mine; if (text) mine = text;                        // first, or our own save coming back would look like somebody else's
    try { state?.set?.(patch); } catch (err) { mine = before; console.error('songs: save', err); return no('That could not be saved.'); }
    return true;
  }
  const aside = () => { const was = read().song; return was && !readSong(was) ? { aside: was } : {}; };
  /** One change somebody made, from songs.js: kept, with the way back. Null is one that could not be made. */
  function change(next, say = '') {
    if (dead || !next || J(next) === J(song) || !keep({ song: next, ...aside() }, next)) return false;
    undo.push(song); if (undo.length > UNDO_MOST) undo.shift(); redo = []; song = next; note = say; tell(); return true;
  }
  function go(from, to, say) {
    if (dead || !from.length) return false;
    const next = { ...from.at(-1), last: Math.max(from.at(-1).last, song.last) };       // a number is not used twice, or a wire to a row that was undone would work the next one made
    if (!keep({ song: next }, next)) return false;
    from.pop(); to.push(song); song = next; note = say; tell(); return true;
  }
  /** Another one open, and this one beside it. */
  function swap(next, say = '') {
    if (dead || !next) return false;
    const was = read().song, good = was ? readSong(was) : null;
    if (good && good.id !== next.id && !keptAs(next.id) && list().length >= SONGS_MOST) return no(`${SONGS_MOST + 1} songs is the most. Delete one first.`);
    if (!keep({ ...(good && good.id !== next.id ? { [KEPT + good.id]: was } : {}), ...aside(), song: next, [KEPT + next.id]: null }, next)) return false;
    song = next; undo = []; redo = []; note = say; tell(); return true;
  }
  /** Once what is kept has come, and is known to be the last of it: true, or false when it could not be asked. */
  const ready = Promise.resolve(state?.load?.()).then(() => (state?.answered ? state.answered() : true)).catch(() => false);
  const off = state?.subscribe?.(load); load();
  return {
    ready, get: () => song, note: () => note, list, keptAs, change, tell: no,
    canUndo: () => undo.length > 0, canRedo: () => redo.length > 0, undo: () => go(undo, redo, 'Undone.'), redo: () => go(redo, undo, 'Done again.'),
    rename: (name) => change(changeSong(song, { name })),
    start: (name = 'A new song') => swap(newSong(newId(now()), name)),
    open(id) { const got = readSong(keptAs(id)); return got ? swap(got) : no('That one could not be read. It is still kept.'); },
    /** Another one just like this, under its own name, and that one is open. This one is kept as it is. */
    copyAs: (name) => swap({ ...song, id: newId(now()), name: String(name || '').trim().slice(0, 60) || song.name }),
    /** A song from a file. It is another one, and says why when it can't be opened. */
    takeIn(raw) { const got = fromFile(raw, newId(now())); return got.song ? swap(got.song) : no(got.why); },
    /** A version of this one in the place of what is here now: one step to undo. False when it can't be read, or nothing is different. */
    putBack(raw, say) { const got = readSong(raw); return !!got && got.id === song.id && change({ ...got, last: Math.max(got.last, song.last) }, say); },
    remove: (id) => !!keptAs(id) && keep({ [KEPT + id]: null }) && (no('Deleted.') || true),
    bringBack(id, raw) {
      if (!raw || song.id === id || keptAs(id)) return no('That one is here already.');
      if (list().length >= SONGS_MOST) return no(`${SONGS_MOST + 1} songs is the most. Delete one first.`);
      return keep({ [KEPT + id]: raw }) && (no('It is back, under Your others.') || true);
    },
    /** One by its id, open or not: for a scene that plays it. Null when it is gone. */
    find: (id) => (song.id === id ? song : readSong(keptAs(id))),
    on(f) { subs.add(f); return () => subs.delete(f); },
    destroy() { if (dead) return; dead = true; try { off?.(); } catch { /* gone */ } subs.clear(); },
  };
}
