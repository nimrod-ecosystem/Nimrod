// film_kept.js - THE FILM THAT IS OPEN, AND THE OTHERS (row 2.878, beta). How they are kept is kept_book.js's, as songs are. The videos in them are not here: they stay on the person's device (film_files.js).
import { readFilm, known, newFilm, newId, changeFilm, fromFile } from './film.js';
import { createBook, thingsIn } from './kept_book.js';

export const ROW = 'film_book';      // not the panel's own name, which is the row its settings are in
// In letters. A piece is about 60 of them, so this is some three thousand pieces, and seven of the longest still fit in a row.
export const FILM_LETTERS = 250000;
export const filmsIn = (row) => thingsIn(row, 'film', readFilm);
const make = { read: readFilm, known, newId, fresh: newFilm, renamed: (film, name) => changeFilm(film, { name }), fromFile };
export const createFilms = ({ state = null, now = () => Date.now() } = {}) => createBook({ state, now, key: 'film', make, one: 'video', many: 'videos', panel: 'the Video maker', letters: FILM_LETTERS });
