// quest_goals.js — TODAY'S QUESTS: a few things to do in the word games, counted from the points they paid. Pure: no DOM, no network.
//
// Mike, 2026-12-24: he wants the quests module ready so somebody can "start playing like word hands in some of the word games", and a
// "did you know" to count too.
//
// CHECKED FIRST: the Quests panel had tasks somebody ticks off themselves, and a store. Nothing in it looked at what was played.
// The games already write one entry each time they pay, naming themselves (points.js `source`), so a quest COUNTS THOSE ENTRIES
// and keeps nothing of its own: it cannot disagree with the points, and playing on any panel of the same dashboard counts.
//
// A NEW DAY, A NEW SET, at midnight where the screen is (points.js `dayKey`). Nothing is lost for missing one, and there is no
// streak to break. AGAINST daily: a week's quest suits somebody who plays on Saturdays. FOR: a day is short enough to finish.
//
// THE EXTRA POINTS ARE COLLECTED BY A PRESS, not paid by themselves. A panel open on two screens would each pay; and a press is
// a small thing to look forward to. Nobody pressing costs nothing but that day's extra: the games' own points are already theirs.

import { dayKey, pointsEvents, pointsValue, REWARD_TYPE } from './points.js';

export const QUEST_TAG = 'quest';
export const WORD_GAMES = Object.freeze(['wordforge', 'word_builder', 'crossword', 'word_games', 'word_trellis']);

// EACH NUMBER IS A STARTING POINT AND A SETTING. Together they are about a quarter of an hour: three rounds of Word Hands (the
// short hands, a few minutes), ten words, five questions, five cards.
//   key      the settings row that says how many (0: this quest is not offered)
//   sources  whose entries count
export const GOALS = Object.freeze([
  { id: 'word_hands', key: 'questHands', sources: ['word_hands'], need: 3, steps: [1, 3, 5, 8],
    label: 'Word Hands: rounds to finish', say: (n) => `Finish ${n} ${n === 1 ? 'round' : 'rounds'} of Word Hands`, how: 'A round counts when you set down at least one word.' },
  { id: 'words', key: 'questWords', sources: WORD_GAMES, need: 10, steps: [5, 10, 20, 40],
    label: 'Word games: right answers', say: (n) => `Get ${n} right in the word games`, how: 'Word Forge, Word builder, Crossword and Word games all count.' },
  { id: 'trivia', key: 'questTrivia', sources: ['trivia'], need: 5, steps: [3, 5, 10, 20],
    label: 'Trivia: right answers', say: (n) => `Get ${n} Trivia questions right`, how: '' },
  { id: 'facts', key: 'questFacts', sources: ['didyouknow'], need: 5, steps: [1, 3, 5, 10],
    label: 'Did you know: cards to open', say: (n) => `Open ${n} “Did you know” ${n === 1 ? 'card' : 'cards'}`, how: 'Press Next or Read it, and give it a few seconds. New ones only.' },
]);
export const BONUS_KEY = 'questBonus';
// Five each: about five right answers, so finishing is worth something and playing on is worth more.
export const BONUS_DEFAULT = 5;

export const GOAL_SETTINGS = [
  ...GOALS.map((g) => ({ key: g.key, label: `Today’s quests. ${g.label}`, kind: 'choice', default: g.need, level: 'standard',
    options: [{ value: 0, label: 'Leave this one out' }, ...g.steps.map((n) => ({ value: n, label: String(n) }))] })),
  { key: BONUS_KEY, label: 'Today’s quests: extra points for finishing one', kind: 'choice', default: BONUS_DEFAULT, level: 'standard',
    options: [0, 5, 10, 20].map((n) => ({ value: n, label: n ? String(n) : 'None' })) },
];

const pick = (v, allowed, fallback) => (v != null && v !== '' && allowed.includes(Number(v)) ? Number(v) : fallback);
/** The numbers in force, from the panel's saved row. PURE. */
export function goalConfig(s = {}) {
  const need = Object.fromEntries(GOALS.map((g) => [g.id, pick(s?.[g.key], [0, ...g.steps], g.need)]));
  return { need, bonus: pick(s?.[BONUS_KEY], [0, 5, 10, 20], BONUS_DEFAULT) };
}

export const questTag = (id, day) => `${QUEST_TAG}:${id}:${day}`;
/**
 * Today's quests: [{ id, say, how, done, need, finished, collected }]. `events`: the points' own entries; `day`: points.js `dayKey`.
 * Only entries that PAID count (not a penalty, a purchase, or a quest's own extra, which the quests panel writes).
 */
export function goalsToday(events, cfg, day) {
  const all = pointsEvents(events);
  const today = all.filter((e) => dayKey(e.created_at) === day && e.data?.type !== REWARD_TYPE && (Number(e.data?.own) || pointsValue(e)) > 0);   // a quick answer still counts, whatever it was worth
  return GOALS.filter((g) => cfg.need[g.id] > 0).map((g) => {
    const need = cfg.need[g.id];
    const done = today.filter((e) => g.sources.includes(e.data?.source)).length;
    return { id: g.id, say: g.say(need), how: g.how, done: Math.min(done, need), need, finished: done >= need,
      collected: all.some((e) => Array.isArray(e.data?.tags) && e.data.tags.includes(questTag(g.id, day))) };
  });
}
