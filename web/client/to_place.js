// to_place.js — A PLACE'S NAME THAT TAKES THE MAP THERE (row 2.907). Mike, 2026-12-30: "maybe clicking on, any location in the text could center the map."
//
// Checked first (register, repo): nothing did this. Four panels show a map with a place's name in words near it (Did you know, the history panels, a
// verse's "more"), so the mark is made once, here, and its look is modules.css `.to-place`. What a press does is the panel's: world_map.js `center`.
//
// NOT A BUTTON, on purpose: a switch and a keyboard have Center beside Zoom in and Zoom out for the same thing, and one more stop on every card
// would be in their way.
import { esc } from './esc.js';

/** `act`: the attribute the panel listens for, as markup of its own (`data-dyk-act="place"`). PURE. */
export const toPlace = (words, act) => `<span class="to-place" ${act} title="Go there on the map">${esc(words)}</span>`;
