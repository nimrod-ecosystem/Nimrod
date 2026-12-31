// clamp.js — A NUMBER KEPT IN A RANGE, in one place (row 2.878). Ten files each had a clamp01 of their own; found by tools/locked_pieces.py.
// They differed in one thing, so it is asked for: what something that is no number comes to. A level is 0 then, and a volume nobody has set is 1.
// lut.js keeps its own: it runs for every point of a color table, on numbers it has made itself.
export const clamp = (v, lo, hi, or = lo) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : or; };
export const clamp01 = (v, or = 0) => clamp(v, 0, 1, or);
