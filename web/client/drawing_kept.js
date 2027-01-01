// drawing_kept.js - THE DRAWING THAT IS OPEN, AND THE OTHERS (row 2.878, beta). How they are kept is kept_book.js's, as songs and videos are.
import { readDrawing, known, newDrawing, newId, fromFile, cleanWords } from './drawing.js';
import { createBook, thingsIn } from './kept_book.js';

export const ROW = 'drawing_book';      // not the panel's own name, which is the row its settings are in
export const DRAWING_LETTERS = 600000;  // twice the biggest .svg that is let in (svg_sanitize.js), since one takes more room as data. Three of the biggest fit in a row
export const drawingsIn = (row) => thingsIn(row, 'drawing', readDrawing);
const make = { read: readDrawing, known, newId, fresh: newDrawing, renamed: (d, name) => ({ ...d, name: cleanWords(name, 60).trim() || d.name }), fromFile };
export const createDrawings = ({ state = null, now = () => Date.now() } = {}) => createBook({ state, now, key: 'drawing', make, one: 'drawing', many: 'drawings', panel: 'Drawing', letters: DRAWING_LETTERS });
