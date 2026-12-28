// music_schema.js - WHAT A PIECE OF MUSIC OR AN INSTRUMENT SAYS ABOUT ITSELF, SO IT CAN BE MATCHED (row 2.880). Mike, 2026-12-28: *"looking at
// how we're … categorizing and everything, our schema, and try to follow that for the music themes and instruments … So we can know what
// themes work with other, like what key they're in, or time signatures and characteristics to make sure they would match with whatever
// they're being dropped into. Hopefully they can always be transposed into whatever key."*
//
// THE SITE'S SCHEMA IS nimrod.research.v1 (research_index.js: facts, quotes, words), and this follows it: `schema`, `id`, `kind`, `tags` in
// lower case, `related`, `sources` with a `licence`, `ai_written`, and every column after `id` and `kind` optional, so an older item still
// reads. ITS OWN NAME AND FILE, ARGUED: a phrase has no text to check against a source, and the research index would refuse it. AGAINST: two
// schemas to know. The shared columns have the same names and mean the same, so there is one set of names.
//
// THE COLUMNS MUSIC ADDS:
//   kind     phrase | instrument | kit
//   role     where it usually goes: chords, bass, keys, bells, beat, call. It may be used anywhere.
//   tags     one open list, as everywhere on the site. SHARED_TAGS are the words a phrase and an instrument both use, so they can be matched.
//   a phrase also:
//   beats    how long before it comes round. meter: "4/4", "3/4", "6/8" (beats are quarter notes in all of them).
//   key      the midi number of its home note, 0 to 127. mode: major | minor. Drums have neither.
//   tempo    [slowest, fastest] in beats a minute that it was written for. A suggestion: it still plays outside them.
//   chords   one a bar, as steps of the key ("I", "vi", "IV", "V"), so they are true in every key. Left out: not known.
//   an instrument or a kit also:  family (keys, struck, blown ...), range [lowest, highest] midi note it sounds right on, and held: a long
//   note goes on sounding (an organ) or dies away (a bell).

export const MUSIC_SCHEMA = 'nimrod.music.v1';
export const MUSIC_KINDS = Object.freeze(['phrase', 'instrument', 'kit']);
export const ROLES = Object.freeze(['chords', 'bass', 'keys', 'bells', 'beat', 'call']);
export const MODES = Object.freeze(['major', 'minor']);
/** Beats in a bar, as quarter notes. */
export const METERS = Object.freeze({ '4/4': 4, '3/4': 3, '6/8': 3, '2/4': 2 });
// So that one person's "calm" and another's "peaceful" match. Any other word may be a tag too.
export const SHARED_TAGS = Object.freeze(['calm', 'happy', 'sad', 'playful', 'dreamy', 'mysterious', 'tense', 'grand', 'driving', 'warm', 'bright', 'dark', 'soft', 'strange']);

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const words = (v, max = 40) => (Array.isArray(v) ? [...new Set(v.map((x) => str(x, 80).toLowerCase()).filter(Boolean))].slice(0, max) : []);
const pair = (v, lo, hi) => { const p = Array.isArray(v) && v.length === 2 ? v.map(Number) : []; return p.length && p.every((n) => Number.isFinite(n) && n >= lo && n <= hi) && p[0] <= p[1] ? p : null; };
const CHORD_RE = /^[b#]?(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(maj7|7|dim|sus[24])?$/;

/** The columns every kind shares, checked; what is missing or wrong is left out. PURE. */
export function describe(raw = {}) {
  const out = { schema: MUSIC_SCHEMA, kind: MUSIC_KINDS.includes(raw.kind) ? raw.kind : 'phrase', tags: words(raw.tags) };
  if (ROLES.includes(raw.role)) out.role = raw.role;
  const related = Array.isArray(raw.related) ? raw.related.map((x) => str(x, 120)).filter(Boolean).slice(0, 20) : [];
  if (related.length) out.related = related;
  const sources = (Array.isArray(raw.sources) ? raw.sources : []).filter((s) => /^https?:\/\//i.test(str(s?.url, 500))).slice(0, 10)
    .map((s) => ({ url: str(s.url, 500), ...(s.title ? { title: str(s.title, 300) } : {}), ...(s.licence ? { licence: str(s.licence, 60) } : {}) }));
  if (sources.length) out.sources = sources;
  if (typeof raw.ai_written === 'boolean') out.ai_written = raw.ai_written;
  if (out.kind === 'phrase') {
    out.meter = METERS[raw.meter] ? raw.meter : '4/4';
    if (MODES.includes(raw.mode)) out.mode = raw.mode;
    const tempo = pair(raw.tempo, 20, 300); if (tempo) out.tempo = tempo;
    if (Array.isArray(raw.chords) && raw.chords.length && raw.chords.length <= 64 && raw.chords.every((c) => CHORD_RE.test(c))) out.chords = [...raw.chords];
  } else {
    const range = pair(raw.range, 0, 127), family = str(raw.family, 40).toLowerCase();
    if (range) out.range = range;
    if (family) out.family = family;
    if (typeof raw.held === 'boolean') out.held = raw.held;
  }
  return out;
}

/** The home note a phrase is moved to: `key` 0 (C) to 11 (B). A minor phrase in a major piece goes to that key's own minor, three half steps
 *  down, which has the same notes; and the other way about. PURE. */
export function homeFor(phrase, { key = 0, mode = 'major' } = {}) {
  const own = phrase.mode || mode;
  return (key + (own === mode ? 0 : own === 'minor' ? 9 : 3)) % 12;
}
/** How far to move a phrase, in half steps, to be at home there: the short way, so it stays about as high. PURE. */
export const moveTo = (phrase, place) => (phrase.key == null ? 0 : ((((homeFor(phrase, place) - phrase.key) % 12) + 18) % 12) - 6);

// The five notes that go with every chord of a major key well enough (do, re, mi, so, la), and the same five from a minor key's home.
const SAFE = { major: [0, 2, 4, 7, 9], minor: [0, 3, 5, 7, 10] };
/**
 * WILL IT GO WITH WHAT IS PLAYING? `into`: { meter, key, mode, chords, tempo }. -> { ok, sure, move, why: [] }.
 * The key is no reason to refuse: `move` says how far to shift it. A different count to the bar is; so are other chords, unless all its
 * notes are among the five that go with any of them. `sure: false`: nothing says it clashes, and nothing says it does not. The speed is
 * told in `why` and refuses nothing, since the speed is changing while it plays. PURE.
 */
export function fits(phrase, into = {}) {
  const why = [], notes = (phrase.notes || []).filter((n) => n.midi != null);
  let ok = true, sure = true;
  const mine = METERS[phrase.meter] || 4, theirs = METERS[into.meter] || 4;
  if (mine !== theirs) { ok = false; why.push('meter'); }
  if (notes.length && into.chords?.length) {
    const same = phrase.chords?.length && (phrase.mode || 'major') === (into.mode || 'major')
      && Array.from({ length: Math.max(phrase.chords.length, into.chords.length) }, (_, i) => phrase.chords[i % phrase.chords.length] === into.chords[i % into.chords.length]).every(Boolean);
    const safe = notes.every((n) => SAFE[phrase.mode || 'major'].includes((((n.midi - phrase.key) % 12) + 12) % 12));
    if (!same && !safe) { if (phrase.chords) { ok = false; why.push('chords'); } else { sure = false; why.push('chords not known'); } }
  }
  if (phrase.tempo && into.tempo && (into.tempo < phrase.tempo[0] || into.tempo > phrase.tempo[1])) why.push('speed');
  return { ok, sure, move: moveTo(phrase, into), why };
}
