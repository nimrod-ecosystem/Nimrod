// person_start.js — "I'M AN ADULT": one starting level on the person, which the word, trivia and math games start from.
//
// Mike, 2026-12-24: "I would like to just have ... a setting, okay, like I'm an adult ... and just have it assume a certain
// level ... every game could also have its own setting", and for kids "I don't know if you want to have them enter their age,
// you know, or grade". The setting was there (adaptive_play.js, "Usual starting level for games", the person's `ratings` row):
// it said "hard questions", sat in a screen's menu, and Crossword and Word Hands did not read it. This is the same value,
// said as who somebody is, and read by those two as well.
//
// THE NEARER ONE WINS: the person's, then the game's own ("Start this game at", or a level picked in the game). After that the
// question games move with the answers. Crossword and Word Hands do not move by themselves yet.
//
// GRADES, WITH THE AGE BESIDE THEM, IN THREE GROUPS, NOT AN AGE OR A BIRTHDAY. A game has about four levels, so one grade more
// says nothing more to it; a group is right for years where an age is wrong next birthday; and it asks a child for less.
// AGAINST: grades 6 to 12 is a wide group. Their answers sort that out, and there is no level between medium and hard to give.
//
// ONLY WHAT SOMEBODY KNOWS. It says nothing about how fast or how practised somebody is, so the action games (Comet, Brick
// breaker and so on) do not read it.

import { openUsualStart, usualStartField, START_WORDS } from './adaptive_play.js';

/** Who somebody is, and the start it stands for. Adult first: the most likely pick, and the first a switch meets. */
export const START_PEOPLE = Object.freeze([
  Object.freeze({ start: 'hard', label: 'Adult', note: 'Hard questions' }),
  Object.freeze({ start: 'medium', label: 'Grades 6 to 12', note: 'About 11 to 18. Medium' }),
  Object.freeze({ start: 'easy', label: 'Grades 3 to 5', note: 'About 8 to 10. Easy' }),
  Object.freeze({ start: 'very easy', label: 'Up to grade 2', note: 'About 7 or younger. Very easy' }),
]);
export const startPersonOf = (start) => START_PEOPLE.find((p) => p.start === start) || null;

/** The People tab's row and Quiz mix's: the level's name first, since it also stands for "nobody has said" (very easy). */
export function personStartField() {
  const f = usualStartField();
  const by = { 'very easy': 'Very easy: up to grade 2, about 7 or younger', easy: 'Easy: grades 3 to 5, about 8 to 10',
    medium: 'Medium: grades 6 to 12, about 11 to 18', hard: 'Hard: an adult' };
  return { ...f, options: START_WORDS.map((value) => ({ value, label: by[value] })) };
}

/**
 * For a game that has levels but no ladder (Crossword, Word Hands): the start of the person this screen is for.
 * { word(): 'very easy' | 'easy' | 'medium' | 'hard' | null (nobody has said, or no person), unset(), pick(start), destroy() }.
 * `unset()`: there is a person, their row has been read, and nobody has picked: a game may ask (Mike, 2026-12-26: it "should come up
 * as a setting, if it's not already set"; once picked "it should apply everywhere"). `pick` is the same choice as on their card. The person may not
 * be known when the game opens (`ctx.personKnown`), so it is asked each time and the row opened when there is one.
 */
export function watchPersonStart(ctx = {}, { onChange = () => {} } = {}) {
  let open = null;
  let id = null;
  let read = false;      // this person's row has been read
  let dead = false;
  const now = () => {
    let who = null;
    try { who = ctx.personId || null; } catch { who = null; }
    if (!dead && who !== id) {
      try { open?.destroy(); } catch { /* gone */ }
      id = who;
      read = false;
      open = who ? openUsualStart({ makePersonState: ctx.makePersonState, personId: who, onChange: () => { if (id !== who) return; read = true; onChange(); } }) : null;
    }
    return open;
  };
  now();
  let off = null;
  try { off = ctx.personKnown?.subscribe?.(() => { now(); if (!dead) onChange(); }) || null; } catch { off = null; }
  return {
    word: () => now()?.word() || null,
    unset: () => !!now() && read && !now().word(),
    pick: (start) => { const u = now(); return !!u && u.set(start) ? (u.flush(), true) : false; },
    destroy() { dead = true; try { off?.(); } catch { /* none */ } try { open?.destroy(); } catch { /* gone */ } },
  };
}
/** That start as one of 'easy', 'medium', 'hard' (their levels have no "very easy"); nobody has said: easy, as before. */
export const levelOfStart = (word) => (word === 'medium' || word === 'hard' ? word : 'easy');
