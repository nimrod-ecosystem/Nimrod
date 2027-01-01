// characters.js — CHARACTERS SOMEBODY CAN BE IN A GAME: their own, and any others they have kept (row 2.917, beta). Data and keeping; the page is character_pick.js.
//
// Mike, 2026-12-30: "do I want to use my normal avatar, or do I want to build a custom one for this game?", "maybe you could save that as like a alternate
// persona", and "I don't think that should be part of Brick Adventure ... taken and used in any game like we do with the settings menu".
//
// Checked first (register.py --find persona, character, avatar): Brick Adventure and the party game each had a page of their own for picking a look, and
// neither could keep one. THEIR OWN CHARACTER is the avatar they have (avatar.js) with their class (player_classes.js) and is not kept here a second time.
//   A CHARACTER: { name, look, figure, playsAs, stats }   look: a ready-made one (player_looks.js), 'own' for their own face, or '' ; figure: a whole figure made in
//   the Avatar maker (avatar_figure.js), which wins over `look`; playsAs: a class, '' for none, left out for "whatever is theirs"; stats: six numbers
//   (player_stats.js), null for none, left out for theirs
// A ROW OF THEIR OWN on the person, one key for each character, so two devices keeping two at once both keep theirs (state.js merges by key). Not on the avatar's
// row: every page that shows a face reads that one, and these can be long.
import { lookOf, lookFace, lookBody, LOOKS } from './player_looks.js';
import { normalizeFigure, renderFigure } from './avatar_figure.js';
import { classOf, aClass } from './player_classes.js';
import { cleanStats } from './player_stats.js';

export const CHARACTERS_KEY = 'characters';
export const CHARACTERS_MOST = 12;      // three rows of four: past that, somebody with one switch is walking for a long time
export const NAME_MOST = 30;
const ID = /^c[a-z0-9]{1,16}$/;
const words = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, NAME_MOST) : '');

/** Anything saved or handed over, as a character with only what it may have. PURE. */
export function cleanCharacter(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}, name = words(r.name);
  return { ...(name ? { name } : {}), look: r.look === 'own' || r.look === 'initial' ? r.look : lookOf(r.look), ...(r.figure && typeof r.figure === 'object' ? { figure: normalizeFigure(r.figure) } : {}),
    ...(typeof r.playsAs === 'string' ? { playsAs: classOf(r.playsAs)?.id || '' } : {}), ...(r.stats === undefined ? {} : { stats: cleanStats(r.stats) }) };
}
/** What to call one nobody has named: "Splice the bard". PURE. */
export function nameFor(c) {
  const look = !c.figure && LOOKS.find((l) => l.id === c.look)?.name, cls = classOf(c.playsAs)?.name;
  return words(c.name || (look && cls ? `${look} the ${cls.toLowerCase()}` : look || (cls ? `My ${cls.toLowerCase()}` : 'My other character')));
}
/** Everybody kept on a row, the oldest first: [{ id, ...character }]. PURE. */
export const charactersIn = (row) => Object.entries(row && typeof row === 'object' ? row : {}).filter(([k, v]) => ID.test(k) && v && typeof v === 'object')
  .map(([id, v]) => ({ id, at: Number(v.at) || 0, ...cleanCharacter(v) })).map((c) => ({ ...c, name: nameFor(c) })).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(0, CHARACTERS_MOST);
/** "Splice, a bard" in words, for beside a face. PURE. */
export const characterWords = (c) => [nameFor(c), aClass(c.playsAs)].filter(Boolean).join(', ');

/** What Brick Adventure and the party game kept before there were characters: a look, and a class, for each player. PURE. */
export const fromLooks = (looks, classes) => Object.fromEntries([...new Set([...Object.keys(looks || {}), ...Object.keys(classes || {})])].filter((id) => looks?.[id] || classes?.[id])
  .map((id) => [id, { ...cleanCharacter({ look: looks?.[id] }), ...(classes?.[id] ? { playsAs: classOf(classes[id])?.id || '' } : {}) }]));

/** Their head, or all of them, as SVG filling its box; '' when it is their own face, or a letter, which the game draws. */
export const characterFace = (c) => (c?.figure ? renderFigure(c.figure, { crop: 'head', size: '100%', title: '' }) : lookFace(c?.look));
export const characterBody = (c) => (c?.figure ? renderFigure(c.figure, { crop: 'tall', size: '100%', title: '' }) : lookBody(c?.look));

/** The characters one person has kept. `list()` is empty until it is read. `keep` gives the id, or '' when there is no room or nobody to keep it for. */
export function openCharacters(ctx, personId, onChange = () => {}) {
  let h = null, dead = false, off = null;
  const tell = () => { if (!dead) { try { onChange(); } catch (err) { console.error('characters', err); } } };
  try { h = personId && typeof ctx?.makePersonState === 'function' ? ctx.makePersonState(personId, CHARACTERS_KEY) : null; } catch (err) { console.error('characters: open', err); }
  const ready = Promise.resolve().then(() => h?.load?.()).catch(() => null).then(() => { if (dead) return; off = h?.subscribe?.(tell) || null; tell(); });
  const list = () => charactersIn(h?.get?.());
  const write = (patch) => { h.set(patch); return Promise.resolve(h.flush?.()).catch(() => null); };
  return {
    personId, list, ready: () => ready,
    room: () => !!h && list().length < CHARACTERS_MOST,
    /** Kept as a new one, or in place of the one with this `id`. */
    keep(c, id = '') {
      if (!h || (!id && list().length >= CHARACTERS_MOST)) return '';
      const have = list(), at = have.find((x) => x.id === id)?.at || Date.now(), clean = cleanCharacter(c);
      // Two kept in the same millisecond could draw the same end, and the second would take the first one's place: drawn again until it is free.
      let key = id;
      while (!key || (!id && have.some((x) => x.id === key))) key = `c${at.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
      write({ [key]: { ...clean, name: nameFor(clean), at } }); tell();
      return key;
    },
    forget(id) { if (h && ID.test(id)) { write({ [id]: null }); tell(); } },      // null and not left out: the row is merged when it is written
    destroy() { if (dead) return; dead = true; try { off?.(); } catch { /* gone */ } Promise.resolve(ready).then(() => h?.flush?.()).catch(() => null).then(() => { try { h?.destroy?.(); } catch { /* gone */ } }); },
  };
}
