// art_words.js — HOW A PICTURE IS WRITTEN IN A MESSAGE: its id between two colons, `:cupcake:`. The drawings themselves, and what
// is an id, are artwork.js. On its own so a page with messages can ask "might there be one here?" without loading every drawing.
export const ART_WORD = /:([a-z][a-z0-9-]{0,40}):/g;
/** Might these words hold a picture? PURE. */
export const mayHoldArt = (text) => /:[a-z][a-z0-9-]{0,40}:/.test(String(text || ''));
