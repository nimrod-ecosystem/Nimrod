// stranded_lessons.js — HOW TO PLAY STRANDED IN TIME, SAID WHILE IT IS PLAYED (row 2.881). Words and when they come. No DOM.
//
// Mike, 2026-12-28: "it says something like 12 more seasons until the battery is flat. I have no idea what that means ... there's like details of the game that I think
// it assumes I know that I don't know", and "maybe like a tutorial for it, maybe even have just it be Nimrod or someone or one of the other characters".
//
// CHECKED FIRST: cat_guide.js walks a whole page with a ring on what it means. ARGUED, against using it here: it finds things by where they are on the page, and this
// game's buttons are on the bar on some screens and in the panel on others, or the panel is inside another one. So this is a few lines in the panel itself. FOR using it: one
// guide everywhere. The words are plain data, so they could move there.
//
// EACH LESSON comes when it is some use (`when`), and goes by itself when the thing is done (`done`) or with "Got it". Nothing waits on one: the game plays on without
// it, and "Stop the lessons" ends them. The numbers in them are the game's own, so they cannot drift from the rules.
import { treeOf } from './stranded_research.js';
import { worldOf } from './stranded_world.js';
import { NUMBERS, powerWords, seasonName, shareOf } from './stranded.js';

/** Who says them. One place, so that somebody else can take the class. */
export const TEACHER = Object.freeze({ name: 'Nimrod', pose: 'talking' });

const n = (k, one, more = `${one}s`) => `${k} ${k === 1 ? one : more}`;
export const LESSONS = Object.freeze([
  { id: 'goal', words: (g) => `Hello! I'm ${TEACHER.name}. ${worldOf(g).goal.broken}, and it needs ${n(g.need - g.parts, 'new part')}. Make them all and you can leave. ${powerWords(g)}, so that's how long you have.` },
  { id: 'jobs', page: 'people', point: 'job:', words: (g) => `You have ${g.people} people, and each one has a job. Press minus to take somebody off a job, and plus to put them on another. Try moving one person.`, done: (g, was) => JSON.stringify(g.jobs) !== JSON.stringify(was.jobs) },
  { id: 'food', words: (g) => `Everybody eats 1 food each season. You have ${g.food}, which is about ${n(Math.floor(g.food / Math.max(1, g.people)), 'season')} of meals. The field grows more, but it isn't picked until fall, so start early.` },
  { id: 'parts', words: (g) => `Here's how a part gets made. People gathering cut trees for wood. People making goods turn wood into goods. Then people fixing the ${worldOf(g).goal.name} use one wood and one of the goods for each part.` },
  { id: 'build', page: 'build', point: 'put:', when: (g) => !g.making, words: () => 'Buildings make all of that easier. Open Build and pick one, then put it anywhere it fits. If trees are in the way, people gathering can cut them.', done: (g) => !!g.making || !!g.built.length },
  { id: 'builder', page: 'people', point: 'job:build:1', when: (g) => !!g.making && !g.jobs.build, words: (g) => `It needs somebody to put it up. Open People, take one person off another job, and add them to ${worldOf(g).jobs.build.label}.`, done: (g) => !!g.making && g.jobs.build > 0 },
  { id: 'season', point: 'season', words: () => 'Everybody does their job for one season at a time: spring, summer, fall, or winter. Press Next season to jump ahead to the next one. What happened is listed after.', done: (g, was) => g.season > was.season },
  { id: 'study', page: 'study', point: 'learn:', when: (g) => g.season > 1 && !!treeOf(g), words: (g) => `${worldOf(g).real ? 'People here were good at inventing things. ' : 'There are things to work out here. '}Open Research, pick one, and put somebody on ${worldOf(g).jobs.study.label}.${worldOf(g).real ? ' Everything on that page really happened, and it tells you when.' : ''}`, done: (g) => !!g.study || !!g.known?.length },
  { id: 'trouble', when: (g) => g.season > 0, words: () => 'The box that starts "This season" tells you what\'s coming before it comes. Read it before you press Next season. If a season goes badly, Take that back gives you one more try at it.' },
  { id: 'neighbors', when: (g) => ['Summer', 'Fall'].includes(seasonName(g)), words: (g) => `You're guests on this land. In fall the neighbors come for ${shareOf(g)}, in goods or food. If you can't pay, they trust you less, and ${g.trust === 1 ? 'one more time' : `${n(g.trust, 'time')}`} would end the game.` },
  { id: 'winter', when: (g) => seasonName(g) === 'Fall', words: () => `Winter is next. Nothing grows, and people burn wood to stay warm: one wood for every ${NUMBERS.warm} people. Keep some back.` },
  { id: 'end', when: (g) => g.season > 2, words: () => 'That\'s all of it. Charts shows where your people and your food are going. You can hear this again from This place. If time is moving too fast, press Pause, or pick another speed on This place. Good luck!' },
].map(Object.freeze));

/** The lesson for now, or null: the first one not had yet that is some use now. The last one ends them. `had`: ids. Pure. */
export function lessonNow(g, had = []) {
  if (!g || g.over || had.includes('end')) return null;
  return LESSONS.find((l) => !had.includes(l.id) && (!l.when || l.when(g))) || null;
}
/** The ids had, after the game went from `was` to `g`: what a lesson asked for is done, whether or not it had come up yet. Pure. */
export const lessonsAfter = (g, was, had = []) => [...had, ...LESSONS.filter((l) => l.done && !had.includes(l.id) && l.done(g, was || g)).map((l) => l.id)];
