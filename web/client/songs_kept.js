// songs_kept.js - THE SONG THAT IS OPEN, THE OTHERS, AND THE WAY BACK (row 2.878, beta). How they are kept is kept_book.js's, which the Video maker uses too. This says what a song is to it.
//
//   row  { song: the open one, kept_<id>: another, aside?: one that could not be read }
import { readSong, known, newSong, newId, changeSong, fromFile } from './songs.js';
import { createBook, thingsIn, KEPT_MOST } from './kept_book.js';

export { KEPT, UNDO_MOST, ROW_LETTERS } from './kept_book.js';
export const ROW = 'song_book';      // not the panel's own name, which is the row its settings are in
export const SONGS_MOST = KEPT_MOST;
// In letters. A version in a file may have a million (save_as.js FILE_MOST). Half a million is about 6,000 notes written out, or a great many more in clips that go round.
export const SONG_LETTERS = 500000;

/** Every song in a row, the open one first, for somebody who only picks one: a scene. Pure. */
export const songsIn = (row) => thingsIn(row, 'song', readSong);
const make = { read: readSong, known, newId, fresh: newSong, renamed: (song, name) => changeSong(song, { name }), fromFile };
export const createSongs = ({ state = null, now = () => Date.now() } = {}) => createBook({ state, now, key: 'song', make, one: 'song', many: 'songs', panel: 'Songs', letters: SONG_LETTERS });
