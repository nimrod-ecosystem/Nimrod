// difficulty.js: HOW HARD A GAME IS, one list of levels and one way to pick, for any game (row 2.878, beta).
//
// NOT STAGES. A difficulty is chosen, and stays. A stage is played through, and the next one opens: that is stages.js. Both are called "level" around
// the site, so in new code say which.
//
// Checked first (register.py --find levels; the repo): eight games (Beanstalk, Brick Drop, Build it, Lamplighter, Lighthouse, Relay run, Sort bricks, Stackline)
// each keep a LEVELS list with a `levelOf` of their own, and five (Crossword, Word trellis, Whodunit, The Pass, Word Hands) each write the same
// "Their starting level for games" row round person_start.js. The numbers in a level are the game's own and stay in it. The rest is here.
//
// WHO FOLLOWS THE PERSON'S OWN LEVEL (`follow`): only a game about what somebody KNOWS. person_start.js says why: "Adult" says nothing about how fast or how
// practiced somebody is, so an adult is not dealt the fastest balls. A game of speed leaves it off and starts at `start`. A default, for Mike to change.
import { watchPersonStart } from './person_start.js';
import { startWordLevel } from './adaptive_play.js';

export const AUTO = 'auto';      // what the five games keep already, so what somebody saved still counts

/**
 * One game's difficulties. `levels`: { <id>: { label, ... } }, easiest first; `start`: the one nobody has to pick. PURE. Gives
 *   ids             in order, numbers where they were written as numbers
 *   of(v)           a saved or asked-for value as one of them, else `start`
 *   forWord(word)   the one a person's own starting level ('very easy' to 'hard') stands for here
 *   next(v)         the one after, round to the first: for one button that goes through them
 *   field({...})    the settings row. `say(level, id)`: its words, when the label alone does not say what changes
 */
export function difficulties(levels, { start = null, follow = false } = {}) {
  const ids = Object.keys(levels).map((k) => (/^\d+$/.test(k) ? Number(k) : k));
  const has = (v) => (typeof v === 'string' || typeof v === 'number') && ids.some((id) => String(id) === String(v).trim());
  const plain = (v) => ids.find((id) => String(id) === String(v).trim());
  const first = has(start) ? plain(start) : ids[0];
  const of = (v) => (has(v) ? plain(v) : first);
  const forWord = (word) => {
    if (!word) return first;
    const named = ids.find((id) => String(id) === word || String(levels[id].label || '').toLowerCase() === word);
    // Said in other words here ("Gentle", "Harder"): by how far up the list it is, as the question games do.
    return named !== undefined ? named : ids[(startWordLevel(word, ids.length) || 1) - 1];
  };
  return Object.freeze({
    ids, of, forWord, start: first, follow,
    next: (v) => ids[(ids.indexOf(of(v)) + 1) % ids.length],
    field: ({ key = 'level', label = 'How hard it is', say = (l) => l.label, note = 'Starts with the next new game.', ...rest } = {}) => ({
      key, label, kind: 'choice', default: follow ? AUTO : first, level: 'essential', note,
      options: [...(follow ? [{ value: AUTO, label: 'Their starting level for games' }] : []), ...ids.map((id) => ({ value: id, label: say(levels[id], id) }))], ...rest }),
  });
}

/**
 * The difficulty a running game is at. `value()`: what its settings row says now. Follows the person only when the list does and nobody picked one here.
 * { level(), auto(), unset(), pick(word), destroy() }. `unset` and `pick` are person_start.js's: a game may ask once, and the answer counts everywhere.
 */
export function watchDifficulty(ctx, list, { value = () => null, onChange = () => {} } = {}) {
  const own = () => { const v = value(); return list.ids.some((id) => String(id) === String(v)); };
  const person = list.follow ? watchPersonStart(ctx, { onChange: () => { if (!own()) onChange(); } }) : null;
  return {
    level: () => (own() || !person ? list.of(value()) : list.forWord(person.word())),
    auto: () => !own() && !!person,
    unset: () => !own() && !!person?.unset(),
    pick: (word) => !!person?.pick(word),
    destroy() { person?.destroy(); },
  };
}
