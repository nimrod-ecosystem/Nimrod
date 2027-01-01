// modules/lesson_player.js - "LESSONS": plays a lesson file (lesson_file.js) as Read, Slides or Watch. Row 2.92.
//
// THE NAME AND THE TYPE (Mike, 2026-10-17): *"I think lessons is the better name. Let's keep that for a name, but use the
// new system we're working on. There was never anything built for the old system."* This registers as 'lessons', the
// type the old topic-cards module had (now parked as modules/lesson_topics.js), so a screen's old Lessons panel opens
// as this one; and as 'lesson_player', its type for its first day, so a panel placed then still opens. It also took
// the old module's one job the games depend on: routing lessons' questions into Trivia and Word Forge (and so Quiz
// mix), and saying when a lesson was finished (below, THE QUESTIONS GO TO THE GAMES).
//
// Mike, 2026-10-15/17: lessons in "whatever form you like" from one file - read it, slides, an AI teacher, two
// voices, a room - "Let's get two started". This is the first player: the three forms that need no AI and no room
// (chat's table, lesson_shape_20261016.md section 3). The AI teacher, two voices and the room come next, on the same
// file and the same beats; nothing here has to change for them.
//
//   READ    the report: classes as headings, each beat as a paragraph, what it shows in words, citations as numbered
//           notes, and the review questions with their answers at the end.
//   SLIDES  one beat at a time, the "show" big and the "say" as a caption (and spoken); Next / Back, and a question's
//           answers as big buttons. A person moves it on: this is the form for somebody at the screen.
//   WATCH   the slides, moving on by themselves after each is said. A question is ASKED, then answered after a
//           moment, never waited on: Watch is for a screen nobody may be pressing (CLAUDE.md, "a screen must never
//           enter a state that only an input can leave, when the person in front of it cannot give that input").
// DEFAULT: SLIDES (Mike, 2026-11-05, row 2.207: "Sounds good"). It was Watch, argued: a lesson placed on a screen for
// somebody who cannot press anything would sit on its first slide. Mike chose Slides: a lesson is somebody learning,
// and pressing Next is part of it, like a game waiting for its press. A screen for somebody who cannot press sets
// "How it is shown" to Watch in one row, and Watch then plays through exactly as before.
//
// DRAWN, NOT STORED (content-as-meaning): numerals, counted things, headings, rows and charts are drawn here in the
// theme's own colours; a picture is DESCRIBED in the file ("a clock face") and shown as that description in a frame
// until Design's pictures exist (row 2.92, assets) - an honest card, never a wrong picture. Animations are the
// shared library's names (lesson_file.js MOVES) played as CSS; with "reduce motion" asked for, none move.
// WHERE IT GOT TO is kept on the panel's own row (`at`), so a lesson stopped part-way carries on there.

import { registerModule } from '../module.js';
import { checkLesson, beatsOf, showFor, citeWords, LOOKS, lessonHasLooks } from '../lesson_file.js';
import { BUILTIN_LESSONS } from '../lessons_builtin.js';
import { TRIVIA_LESSON_QUESTIONS, WORDFORGE_LESSON_QUESTIONS, createLessons, routedLessonQuestions, transcriptPool,
  QUESTIONS_TO, MADE_LESSONS_KEY, madeLessonsFrom } from '../lessons.js';
import { TRANSCRIPT_STREAM } from '../transcript_quiz.js';
import { LESSON_PARTS, CLASS_MINUTES, draftLessonPrompt, lessonFromReply, madeLessonId, TOPIC_MAX, LEARNER_MAX } from '../lesson_prompt.js';
import { createAI } from '../ai.js';
import { createMarkedButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';   // its buttons on the bar while it is picked
import { createControlWalk, WALK_SECTIONS } from '../control_walk.js';   // the forms by switch (row 2.851)
import { deviceAI, readAIBackend } from '../nimrod_ai.js';
import { TUTOR_SETTINGS, tutorOffered, createTutor, BEYOND_LABEL, QUESTION_MAX } from '../lesson_tutor.js';
import { readLessonFolder, isFileLessonId } from '../lessons_folder.js';
import { COURSES } from '../lessons/courses_index.js';      // the courses that come with Nimrod (CK 3)
import { closingBeats } from '../lesson_file.js';
import { resolvePlayers, MAX_PLAYERS } from '../adaptive_play.js';            // who is taking it (2026-12-13)
import { playerAt } from '../turns.js';                      // whose question it is
import { effectRule, ensurePageMotion } from '../page_motion.js';      // how things arrive: the site's one pool
import { mixedOrder } from '../mixed_order.js';               // where each answer goes, the same every time
import { createLessonRecord, lessonsTaken } from '../lesson_record.js';        // ...and what each of them answered
import { OBJECTS as COUNT_OBJECTS, objectSvg } from '../count_objects.js';   // Design's counting pictures (item 43)
export const COURSE_PREFIX = 'course:';
/** A course's class file, fetched when it is played (lessons/courses/<id>/class_NNN.json). */
export const classURL = (courseId, file) => new URL(`../lessons/courses/${encodeURIComponent(courseId)}/${encodeURIComponent(file)}`, import.meta.url).href;
import { createPointsLedger, SCHOOL_TYPE } from '../points.js';   // a finished lesson's minutes (2026-12-30)
import { linksOpenHere } from '../page_links.js';   // whether a beat's links can open from this page
import { afterAnswerHtml, ensureQuizStyle } from '../quiz_view.js';
import { askButton, listenForAsk, ASK_FIELD } from '../ask_more.js';   // "Ask for more" (row 2.710)
import { createSpeechWatch, createAfterWait } from '../quiz_flow.js';   // the pace (row 2.113): said to the end, then on
import { autostartFields, shouldAutostart, startOrWait, panelAlone, START_VOICE, ensureStartStyle, startOverlayHtml, createPlayReporter }
  from '../game_start.js';   // WHEN IT OPENS (Mike, 2026-11-28): the Start button the answer games have

export const LESSON_FORMS = Object.freeze(['watch', 'slides', 'read']);
export const DEFAULT_LESSON_FORM = 'slides';   // the header, "DEFAULT"
// THE PACE (row 2.113, Mike 2026-10-21 after taking lessons: "They just rush through things ... it didn't even finish
// reading the slide before it went to the next one. It doesn't give you time to answer questions.")
//   WATCH_HOLD_MS 3000   the pause after a part has been SAID (the voice's own "finished", below), before the next. Was 4 s
//                        from the START of the part plus an estimate of the words, which a long part outran. 3 s after
//                        the last word is a real breath; "Pace" sets it from 1 to 15 s. [A guess, on Mike's list.]
//   ASK_WAIT_MS 30000    how long a question waits for an answer in Watch, by default, once it has been asked. Watch is
//                        the form for a screen nobody may be pressing, so it must not wait for ever unless somebody chose
//                        that (CLAUDE.md: "a screen must never enter a state that only an input can leave, when the person
//                        in front of it cannot give that input"); 30 s is time to think and press. "A question waits" can
//                        make it until answered, or 15 s to 2 minutes. In Slides a question waits until it is answered,
//                        as it always did. [A guess, on Mike's list.]
export const WATCH_HOLD_MS = 3000;
export const ASK_WAIT_MS = 30000;
// A FINISHED LESSON'S MINUTES GO TO THE POINTS (Mike, 2026-12-30: a point is about a minute of learning). The minutes are the ones spent,
// not the ones a class says it takes: pressing through to the end earns what it took, so there is nothing to gain by it, and taking a
// lesson again is learning again. No press in the whole lesson: nothing is paid, since Watch plays on a screen nobody may be looking at.
// AGAINST: somebody watching quietly gets nothing for it; they can mark it on the Quests panel.
// PART_MAX_MS: the most one part counts for. Three minutes is the longest part said slowly and a question thought over; a screen left on a
// part all afternoon counts three minutes and no more.
export const PART_MAX_MS = 3 * 60 * 1000;
// How long the AI on this computer is given to write a lesson. The transcript quiz measured a 7B model on a CPU-only
// desktop at 1-4 minutes for three questions; a whole lesson is far more, so the same 15 minutes it defaults to, with
// Cancel on screen the whole time. [A guess, on Mike's list; a setting when anybody needs another.]
export const MAKE_TIMEOUT_MS = 15 * 60 * 1000;
// THE SECOND VOICE'S PITCH STEP, argued (Rule 1: the row above chooses higher, lower or another voice; this is how far
// "higher" goes). 0.4 on the browser's 0-2 pitch scale: measured by ear on the desktop's voices, 0.2 is heard as the
// same person, 0.4 as a second speaker, 0.6 starts to sound like a cartoon. A browser that ignores pitch reads both alike.
export const SECOND_VOICE_STEP = 0.4;
/** The voice a line is read in: null (the person's own, as everything else) for A or the teacher; for B, the second voice. PURE. */
// THE TWO-VOICE CAST (row 2.208; the default, and the only one until the screen has distinct voices): every role is said
// as teacher A or teacher B. The debate's philosophical voice is B, the technical one A - what "the other side" sounded
// like before there were four roles. PURE.
export const voiceSlot = (who) => { const w = String(who || '').toLowerCase(); return w === 'b' || w === 'philosophical' ? 'b' : 'a'; };
// *** FOUR VOICES (Mike, 2026-11-06, row 2.228: yes to "roles in the files, captions name the speaker"). *** A role is one
// of four; under "Voices in a class: four" each may be its own speaker of ONE multi-speaker voice (the local voice
// program, tts_service.js `speaker`), so no model is switched between lines. CLASS_VOICE_MODEL, argued: libritts-high is
// the voice with many speakers that may be published (CC BY 4.0, voice_licences_20261105), and Mike's cast is in it.
export const CLASS_VOICE_MODEL = 'en_US-libritts-high';
export const CLASS_ROLES = Object.freeze(['a', 'b', 'technical', 'philosophical']);
/** A beat's `who` as one of the four roles ('teacher' and nothing are teacher A). PURE. */
export const roleOf = (who) => { const w = String(who || '').toLowerCase(); return w === 'b' || w === 'technical' || w === 'philosophical' ? w : 'a'; };
// The speakers offered: the libritts speakers of Mike's cast (voice_cast.md), by number. 0: the program's own voice.
export const CLASS_SPEAKERS = Object.freeze([0, 22, 25, 26, 38, 41, 53, 115, 184, 552]);
// Mike's cast as the defaults (row 2.208 / 2.224): teacher A keeps the person's own voice (on a screen with an assistant
// voice, it is set there), teacher B is Nimrod (26), the technical side Jack (41), the philosophical side Robin (184).
export const CLASS_CAST_DEFAULTS = Object.freeze({ a: 0, b: 26, technical: 41, philosophical: 184 });
/**
 * The speaker each role uses under four voices, with ONE VOICE PER CHARACTER (Mike, row 2.212): a speaker already taken by
 * an earlier role (A, B, technical, philosophical) is not used again - that role keeps its two-voice sound - and the
 * clash is named. -> { speakers: { role: n }, clashes: ['the philosophical side has the same voice as teacher B'] }. PURE.
 */
export function classCast(values = {}) {
  const words = { a: 'teacher A', b: 'teacher B', technical: 'the technical side', philosophical: 'the philosophical side' };
  const speakers = {};
  const clashes = [];
  const taken = new Map();
  for (const r of CLASS_ROLES) {
    const raw = values[`voice_${r}`];
    const n = CLASS_SPEAKERS.includes(Number(raw)) ? Number(raw) : CLASS_CAST_DEFAULTS[r];
    if (n > 0 && taken.has(n)) { clashes.push(`${words[r]} has the same voice as ${words[taken.get(n)]}`); speakers[r] = 0; continue; }
    if (n > 0) taken.set(n, r);
    speakers[r] = n;
  }
  return { speakers, clashes };
}
export function voiceFor(who, pref = {}, choice = 'higher') {
  if (voiceSlot(who) !== 'b') return null;
  const p = pref && typeof pref === 'object' ? pref : {};
  const pitch = Number.isFinite(Number(p.pitch)) ? Number(p.pitch) : 1;
  const c = String(choice || 'higher');
  if (c.startsWith('uri:')) return { ...p, uri: c.slice(4) };
  const step = c === 'lower' ? -SECOND_VOICE_STEP : SECOND_VOICE_STEP;
  return { ...p, pitch: Math.round(Math.max(0, Math.min(2, pitch + step)) * 100) / 100 };
}
// THE LEARNER'S NAME (2026-10-23). A course may greet its learner ("Hello {name}.", "Well done, {name}."): the bundled
// courses carry `{name}`, never a person's name (Code's copy script; site copy names nobody), and the panel's "The
// learner's name" fills it. Empty, the greeting simply has no name: "Hello.", "Well done." PURE.
export function named(text, name = '') {
  const n = String(name || '').trim();
  return String(text == null ? '' : text)
    .replace(/(,\s*)?\{name\}/g, (m, comma) => (n ? `${comma ? ', ' : ''}${n}` : ''))
    .replace(/ +([.,!?;:])/g, '$1').replace(/ {2,}/g, ' ').replace(/,([.!?])/g, '$1');
}
const namedDeep = (v, name) => (typeof v === 'string' ? (v.includes('{name}') ? named(v, name) : v)
  : Array.isArray(v) ? v.map((x) => namedDeep(x, name))
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, namedDeep(x, name)])) : v);
// An answer as the end of a sentence: one full stop, whether or not the lesson's answer brought its own (an AI's often do).
const ended = (s) => `${String(s == null ? '' : s).replace(/[.!?\s]+$/, '')}.`;

// *** WHAT THE PLAYER SAYS, AS PURE FUNCTIONS (2026-11-04, proposal_lesson_voice_clips: recorded voices). *** Every line the
// panel speaks is built by one of these three, and `spokenLines` lists them all for a class, so a tool making recordings
// ahead of time reads exactly the words the panel will say (a recording found by its words, a line changed by a fact fix
// no longer finding the old one). The panel itself calls these; nothing builds a spoken line anywhere else.
/** A beat's words: its narration, then its question. */
export const beatWords = (b) => [b?.say?.text, b?.ask ? b.ask.question : ''].filter(Boolean).join(' ');
// *** A QUESTION PAGE THAT DOES NOT FIT COMES IN TWO STEPS (2026-12-26, seen on the live safety lessons: at 1280x800 three
// wrong answers showed and "Call 911 now" sat under the edge; 317 of 3,392 question pages were cut off there, and 1,563 at
// 1280x660). *** The teaching first (what is said, what is shown), then Next brings the question with its answers, on the
// same page number. A page that fits is one step, as before. FOR ONE PLAYER CHANGE, argued: with the page to itself every
// question fits at 1280x800, 1280x660, 390x844 and 390x700, and a lesson written later is covered too. AGAINST pinning the
// answers in view: that cuts off the teaching on the same pages, and a switch cannot scroll to it.
// On the question step what was shown stays if there is room, first as it was, then small. Text (a list, a quote, a word) is
// left out when even small is too big, since Back shows it again; a chart or counted things stay, being what is asked about,
// and are made smaller once more (three charts of 4 to 9 long rows, on a phone). The teaching is made small too if it needs it.
/** A beat as its step shows it: 'teach' without the question, 'ask' the question alone, anything else the whole. PURE. */
export function stepBeat(b, step, { show = true } = {}) {
  if (!b?.ask || (step !== 'teach' && step !== 'ask')) return b;
  if (step === 'teach') { const { ask, ...rest } = b; return rest; }
  return { ...(show && b.show ? { show: b.show } : {}), ask: b.ask, ...(b.cite ? { cite: b.cite } : {}) };
}
/** Whether a beat has a question AND something to teach before it, so it can be shown in two steps. PURE. */
export const canSplit = (b) => !!(b?.ask && (b.say?.text || b.show));
const ASKED_ABOUT = ['chart', 'count', 'objects', 'numeral'];
/** The answer said after a question: 'right' (Yes, ...), 'wrong' (Not quite. It is ...) or 'shown' (nobody answered). */
export function verdictWords(b, how) {
  const a = b?.ask || {};
  const verdict = how === 'shown' ? `It is ${ended(a.answer)}` : how === 'right' ? `Yes, ${ended(a.answer)}` : `Not quite. It is ${ended(a.answer)}`;
  return `${verdict}${a.why ? ` ${a.why}` : ''}`;
}
/** The line at the end of a class, naming the next one when there is one ({ n, title }). */
// (2026-12-13, seen in the first lesson video's captions: "...by 'consciousness'?." ) A title that already ends in . ? or !
// gets no second stop.
const stopped = (s) => (/[.?!]["'’”)]*$/.test(String(s)) ? String(s) : `${s}.`);
export const endWords = (lesson, next = null) =>
  `That is the end of ${stopped(lesson?.about?.title || 'the lesson')}${next ? ` Next is class ${next.n}: ${stopped(next.title)}` : ''}`;
// *** WHEN THE QUESTIONS COME (Mike, 2026-12-13, on the first lesson video: "that should be an option during lesson
// (default), after lesson, no questions"). *** A setting, `questions`:
//   during  where the lesson puts them (the default, as before)
//   after   the lesson plays through without them, then "Now, the questions." and every one in the order it came
//   none    the lesson only
//   only    the questions only, for a lesson already watched ("You could just have an option to look at the questions
//           later"): a lesson watched as a video, where nothing could be pressed, is answered this way afterwards, and
//           the answers go to whoever is taking it (lesson_record.js).
// Whether they ALSO play in Trivia and Word Forge (and so Quiz mix) is the separate setting it always was (`questionsTo`).
export const QUESTION_TIMES = Object.freeze(['during', 'after', 'none', 'only']);
export const QUESTIONS_INTRO = 'Now, the questions.';
/** The beats, with the questions where `when` puts them (QUESTION_TIMES; anything else is 'during'). PURE. */
export function placeQuestions(list, when = 'during') {
  if (!Array.isArray(list)) return [];
  if (when === 'only') {
    const klass = { title: 'Questions' };
    const asks = list.filter((x) => x?.beat?.ask);
    if (!asks.length) return list;   // a lesson with no questions plays as it is, rather than as nothing
    return [{ ci: -1, bi: 0, beat: { say: { text: QUESTIONS_INTRO } }, klass },
      ...asks.map((x, i) => ({ ci: -1, bi: i + 1, klass, beat: { ask: x.beat.ask, ...(x.beat.cite ? { cite: x.beat.cite } : {}) } }))];
  }
  if (when !== 'after' && when !== 'none') return list;
  const out = [], asks = [];
  for (const x of list) {
    const b = x?.beat;
    if (!b?.ask) { out.push(x); continue; }
    asks.push(x);
    const { ask, ...rest } = b;
    if (rest.say || rest.show) out.push({ ...x, beat: rest });   // its narration stays; a beat that was only a question goes
  }
  if (when === 'after' && asks.length) {
    const klass = { title: 'Questions' };
    out.push({ ci: -1, bi: 0, beat: { say: { text: QUESTIONS_INTRO } }, klass });
    asks.forEach((x, i) => out.push({ ci: -1, bi: i + 1, klass,
      beat: { ask: x.beat.ask, ...(x.beat.cite ? { cite: x.beat.cite } : {}) } }));
  }
  return out;
}
/**
 * Every line a class can say, in order: `[{ text, who, kind }]` (kind 'beat' | 'teach' | 'ask' | 'right' | 'wrong' | 'shown' | 'end';
 * 'teach' and 'ask' are the beat's two halves, said when its page comes in two steps; who is the line's voice, 'a'/'b' as the lesson names them, or null for the learner's own). The same steps as the panel's own
 * load: the lesson read (lesson_file.js checkLesson), the learner's name filled in, the closing beats added, the questions
 * placed (`questions`, QUESTION_TIMES). PURE.
 */
export function spokenLines(raw, { name = '', otherSide = true, next = null, questions = 'during' } = {}) {
  const r = checkLesson(raw);
  if (!r.lesson) return [];
  const lesson = namedDeep(r.lesson, name);
  const all = placeQuestions([...beatsOf(lesson), ...closingBeats(lesson, { otherSide })], questions);
  const out = [];
  for (const x of all) {
    const b = x?.beat;
    if (!b) continue;
    const words = beatWords(b);
    if (words) out.push({ text: words, who: b.say?.who || null, kind: 'beat' });
    if (canSplit(b)) for (const step of ['teach', 'ask']) {
      const half = beatWords(stepBeat(b, step));
      if (half && half !== words) out.push({ text: half, who: b.say?.who || null, kind: step });
    }
    if (b.ask) for (const how of ['right', 'wrong', 'shown']) out.push({ text: verdictWords(b, how), who: null, kind: how });
  }
  out.push({ text: endWords(lesson, next), who: null, kind: 'end' });
  return out;
}

const SETTINGS = [
  { key: 'lessonId', label: 'Which lesson', kind: 'choice', default: BUILTIN_LESSONS[0].id, level: 'essential',
    options: BUILTIN_LESSONS.map((l) => ({ value: l.id, label: l.label })) },
  { key: 'form', label: 'How it is shown', kind: 'choice', default: DEFAULT_LESSON_FORM, level: 'essential',
    options: [{ value: 'watch', label: 'Watch: it plays by itself' }, { value: 'slides', label: 'Slides: press Next to go on' },
      { value: 'read', label: 'Read: all of it, as a page' }] },
  // *** WHEN IT OPENS (Mike, 2026-11-28: "Yes, add Start"). *** It read its first slide aloud the moment it was put on a
  // screen, as the answer games did before they waited for Start. Now Slides wait: the lesson's name and a Start button,
  // nothing said. WATCH STILL STARTS BY ITSELF BY DEFAULT, argued: Watch is the form for a screen nobody may be pressing
  // (the header), and a Start button there would hold that person's lesson behind a press they cannot give. AGAINST:
  // a shared screen where a lesson in Watch should not talk until somebody asks - one row, "It waits for Start". Read is
  // a page and says nothing, so it never waits. A Lineup's turn starts it (its play), whatever this says.
  // A choice, not the games' yes / no, because the default depends on the form; the kit's yes / no is read the same way.
  { key: 'autostart', label: 'When it opens', kind: 'choice', default: 'auto', level: 'standard', options: [
    { value: 'auto', label: 'Watch starts by itself, Slides wait for Start' },
    { value: 'on', label: 'It starts by itself' }, { value: 'off', label: 'It waits for Start' }],
    note: 'Waiting: the lesson’s name and a Start button, and nothing is said until somebody presses it.' },
  autostartFields()[1],
  // THE LOOK (Mike, 2026-10-17): *"Child is fine. I don't feel like most lessons would need you to choose. The difficulty
  // of the lesson can usually determine the content."* So a child's look by default, and the row is offered only for a
  // lesson that has looks at all (Numbers 0 to 9 today); a lesson written for its level just plays as written.
  { key: 'look', label: 'Pictures for', kind: 'choice', default: 'child', level: 'standard',
    appliesWhen: (v) => lessonHasLooks((BUILTIN_LESSONS.find((l) => l.id === (v?.lessonId || BUILTIN_LESSONS[0].id)) || {}).lesson),
    note: 'The same lesson; only the things shown change (cups and keys, or ducks and apples).',
    options: [{ value: 'grownup', label: 'A grown-up' }, { value: 'child', label: 'A child' }] },
  { key: 'speak', label: 'Say it aloud', kind: 'toggle', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No, captions only' },
  // THE COURSES (CK 3, row 2.112): a course is chosen under "Which lesson"; this is which of its classes. Its choices
  // are the course's own classes (settingsChoices); these two are what shows before the panel says.
  { key: 'classN', label: 'Which class', kind: 'choice', default: 1, level: 'essential',
    appliesWhen: (v) => String(v?.lessonId || '').startsWith(COURSE_PREFIX),
    options: [{ value: 1, label: 'Class 1' }, { value: 2, label: 'Class 2' }] },
  // THE OTHER SIDE (CK 3, Mike: a contrary voice "on by default for history and teen courses, off for beginners, a setting
  // either way"): where experts disagree, said by the second voice at the end of a class. "As the course suggests" is the
  // course's own default (courses_index.js `otherSide`: off for a beginner's course).
  { key: 'otherSide', label: 'The other side (where experts disagree)', kind: 'choice', default: 'auto', level: 'standard',
    options: [{ value: 'auto', label: 'As the course suggests' }, { value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
  // THE LEARNER'S NAME (`named`, above): what a course calls its learner. Empty by default: a screen is not assumed to be
  // anybody's, and nobody's name is in the site's own courses.
  { key: 'learnerName', label: 'The learner’s name', kind: 'text', default: '', level: 'standard', maxLength: 40,
    note: 'A course greets its learner by it (“Hello, Sam”). Left empty, it just says “Hello”.' },
  // TWO VOICES (row 2.111, 2026-10-21; lesson_shape's "two voices" form): a lesson whose lines say who says them ("a",
  // "b") is read by two voices. A's, and a teacher's, are the person's own voice, as every other line on the screen;
  // B's is this row. Any voice the browser has is added to its choices when the panel is open (settingsChoices).
  { key: 'secondVoice', label: 'The second voice', kind: 'choice', default: 'higher', level: 'standard',
    appliesWhen: (v) => v?.speak !== false,
    note: 'For a lesson written for two voices: who reads the second voice’s lines.',
    options: [{ value: 'higher', label: 'Your voice, higher' }, { value: 'lower', label: 'Your voice, lower' }] },
  // FOUR VOICES (row 2.228; `classCast` above). Two is today's sound and the default: four needs the local voice program
  // with the many-speaker voice, and a screen without it says every role in two voices anyway.
  { key: 'classVoices', label: 'Voices in a class', kind: 'choice', default: 'two', level: 'standard',
    appliesWhen: (v) => v?.speak !== false,
    note: 'Four: each side of a debate in a voice of its own, when this screen has the voice program with many voices.',
    options: [{ value: 'two', label: 'Two: the two teachers' }, { value: 'four', label: 'Four: the teachers and each side of a debate' }] },
  ...CLASS_ROLES.map((r) => ({ key: `voice_${r}`, kind: 'choice', default: CLASS_CAST_DEFAULTS[r], level: 'advanced',
    label: { a: 'Teacher A’s voice', b: 'Teacher B’s voice', technical: 'The technical side’s voice',
      philosophical: 'The philosophical side’s voice' }[r],
    appliesWhen: (v) => v?.speak !== false && v?.classVoices === 'four',
    note: 'One voice per character: a voice another role already has is not used twice.',
    options: CLASS_SPEAKERS.map((n) => ({ value: n, label: n ? `Voice ${n}` : 'This screen’s own voice' })) })),
  { key: 'name_technical', label: 'The technical side is called', kind: 'text', default: 'Jack', level: 'advanced', maxLength: 24 },
  { key: 'name_philosophical', label: 'The philosophical side is called', kind: 'text', default: 'Robin', level: 'advanced', maxLength: 24 },
  // THE PACE (row 2.113, 2026-10-23): the pause AFTER a part has been said, before Watch moves on. (It was "each part
  // stays at least", counted from the start of the part, so a long part's words ran past it and on into the next.)
  // Standard, not advanced: Mike's first word on the lessons was that they rush.
  { key: 'holdMs', label: 'Pace: after each part is said, a pause of', kind: 'choice', default: WATCH_HOLD_MS, level: 'standard',
    options: [{ value: 1000, label: '1 second' }, { value: 2000, label: '2 seconds' }, { value: 3000, label: '3 seconds' },
      { value: 5000, label: '5 seconds' }, { value: 8000, label: '8 seconds' }, { value: 15000, label: '15 seconds' }],
    appliesWhen: (v) => (v?.form || DEFAULT_LESSON_FORM) === 'watch' },
  // A QUESTION WAITS (row 2.113): Mike, "It doesn't give you time to answer questions." Argued at ASK_WAIT_MS.
  { key: 'askWait', label: 'A question waits', kind: 'choice', default: 'auto', level: 'standard',
    appliesWhen: (v) => (v?.form || DEFAULT_LESSON_FORM) !== 'read',
    options: [{ value: 'auto', label: 'Until it is answered in Slides; 30 seconds in Watch' }, { value: 'answer', label: 'Until it is answered' },
      { value: 15000, label: '15 seconds' }, { value: 30000, label: '30 seconds' }, { value: 60000, label: '1 minute' }, { value: 120000, label: '2 minutes' }] },
  // (Mike, 2026-12-13) when the questions come: QUESTION_TIMES, argued there.
  { key: 'questions', label: 'The questions', kind: 'choice', default: 'during', level: 'standard',
    appliesWhen: (v) => (v?.form || DEFAULT_LESSON_FORM) !== 'read',
    options: [{ value: 'during', label: 'During the lesson, where they come' }, { value: 'after', label: 'All at the end of the lesson' },
      { value: 'none', label: 'No questions' }, { value: 'only', label: 'Only the questions (a lesson already watched)' }],
    note: 'Whether they also play in Trivia, Word Forge and Quiz mix is its own setting.' },
  // WHO IS TAKING IT (Mike, 2026-12-13: "set up multiple users on a lesson like you can with multiplayer games"). The
  // games' own player picker and its value (adaptive_play.js resolvePlayers): '' is the screen's players. With more than
  // one, the questions take turns, and each answer is kept for the one whose turn it was (lesson_record.js).
  { key: 'players', label: 'Who is taking it', kind: 'players', default: '', level: 'standard', max: MAX_PLAYERS,
    note: 'With more than one, the questions take turns. Each person’s answers and lessons are kept for them.' },
  // KEEPING THE RECORD (Mike: "You should be able to have it track/graph the lessons you take if you want"). ON by
  // default, argued: FOR, it is the person's own row, it is what lets "the questions later" and "Lessons taken" know
  // anything, and nothing is shown until somebody asks for it. AGAINST: "if you want" can be read as off until chosen;
  // a person who does not want their answers kept turns it off here, and nothing is written for them from then on.
  { key: 'keepRecord', label: 'Keep each person’s lessons and answers', kind: 'choice', default: 'yes', level: 'standard',
    options: [{ value: 'yes', label: 'Yes (seen under “Lessons taken”)' }, { value: 'no', label: 'No' }] },
  // (Mike, 2026-12-13, on the lesson video: "It also shouldn't have the forward back or any buttons that you can't actually
  // click.") NOTHING ON IT CAN BE PRESSED: for a recording (web/tools/record_lesson.py sets it) or a screen shown to a room
  // with no way to press. Back, Repeat, Next, Next class and Ask are not drawn, and a question's choices are a list to
  // read, not buttons. Watch only: Slides is pressing Next. Off by default, argued: on a screen somebody uses, Back and
  // Repeat are how a lesson is followed at their own speed (row 2.113).
  { key: 'pressable', label: 'Buttons on the lesson', kind: 'choice', default: 'yes', level: 'advanced',
    appliesWhen: (v) => (v?.form || DEFAULT_LESSON_FORM) === 'watch',
    options: [{ value: 'yes', label: 'Shown' }, { value: 'no', label: 'None: nothing on it can be pressed (a recording)' }],
    note: 'With none, a question\u2019s choices are shown to read, and its answer comes after the wait.' },
  // LIVE LESSONS (row 2.561, notes IZ 3 and JE 3): "Ask", this device's AI answering from the class (lesson_tutor.js).
  ...TUTOR_SETTINGS,
  ASK_FIELD,
  PANEL_BUTTONS_FIELD,
  // Carried from the old Lessons (same key, so a screen that chose already keeps its choice); "both" by default, as
  // Mike ruled for it on 2026-09-23. Quiz mix plays what Trivia gets. (2026-12-13) Standard, not advanced: Mike asked for
  // it as an option of its own, beside when the questions come.
  { key: 'questionsTo', label: 'The lessons\u2019 questions also play in', kind: 'choice', default: 'both', level: 'standard',
    options: [{ value: 'both', label: 'Trivia and Word Forge' }, { value: 'trivia', label: 'Trivia only' },
      { value: 'wordforge', label: 'Word Forge only' }, { value: 'none', label: 'Neither' }] },
];
export { QUESTIONS_TO };

// *** THE QUESTIONS GO TO THE GAMES (taken over from the old Lessons, 2026-10-17). *** Trivia and Word Forge each read
// a profile row of lesson questions (lessons.js TRIVIA_LESSON_QUESTIONS / WORDFORGE_LESSON_QUESTIONS), held back by
// topic until that topic's lesson was finished (lessons.js gate; quest mode; sandbox, the default, opens all). The rows
// are written here, whole, from every built-in lesson's review questions, the topic being the lesson's id and its
// title carried for the round's name, plus the approved transcript questions ("Quiz from a video"), computed in
// lessons.js `routedLessonQuestions` so the two modules writing these rows write the same set. Finishing a lesson (reaching its end, in any form) is "watched" in the same log
// the old module wrote, so in quest mode its questions open then. Written only when what the row holds differs.
/** The rows' items for `to` (lessons.js `routedLessonQuestions`, without the transcript pool). PURE. */
export const routedQuestions = (to = 'both', lessons = BUILTIN_LESSONS) => routedLessonQuestions(to, { lessons });
export const LESSON_SETTINGS = SETTINGS;

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** "3 cups", "1 cup", "no cups": what a count shows, in words. PURE. */
export function countWords(n, thing = '') {
  const t = String(thing || '').trim();
  if (!t) return String(n);
  if (n === 0) return `no ${t}s`;
  return `${n} ${n === 1 ? t : `${t}s`}`;
}
/** What a show is, in words (the Read form, and a screen reader). PURE. */
/**
 * THE PAGE TO BE READ (Mike, 2026-11-05, row 2.207: "wait for the page to be read before starting the timer"): what a
 * slide says AND what it shows in words (a list, a chart's rows, a quote). Watch's wait is never shorter than the time to
 * read all of it, counted from when the slide arrives, so a busy slide waits longer and a plain one, read while it is
 * said, does not. PURE.
 */
export const pageWords = (b, lesson, look = 'child') => [beatWords(b), showWords(showFor(b?.show, look), lesson)].filter(Boolean).join(' ');

export function showWords(show, lesson) {
  if (!show) return '';
  if (show.kind === 'heading' || show.kind === 'word') return show.text;
  if (show.kind === 'quote') return `“${show.text}”${show.by ? ` (${show.by})` : ''}`;
  if (show.kind === 'numeral') return `The number ${show.n}${WORDS[show.n] ? ` (${WORDS[show.n]})` : ''}`;
  if (show.kind === 'count') return countWords(show.n, show.thing);
  if (show.kind === 'picture') return `A picture of ${show.of}`;
  if (show.kind === 'row') return show.items.join(', ');
  if (show.kind === 'lines') return show.items.join('; ');
  if (show.kind === 'objects') return `${countWords(show.count, String(show.object || '').replace(/-/g, ' '))}${show.layout && show.layout !== 'row' ? ` (${show.layout.replace('-', ' ')})` : ''}`;
  if (show.kind === 'chart') {
    const c = (lesson?.charts || []).find((x) => x.id === show.chart);
    return c ? `${c.title ? `${c.title}: ` : ''}${c.rows.map((r) => `${r.label} ${r.value}`).join(', ')}` : '';
  }
  return '';
}
/** The answers to a question in a fixed shuffled order (the same each time it is shown, so a switch learns it). PURE. */
export function answersOf(q) {
  return mixedOrder(q.question, [q.answer, ...q.wrong]);
}

const CSS = `
.lp{position:relative;height:100%;display:flex;flex-direction:column;color:var(--text);background:var(--see-box,var(--bg,transparent));font:inherit;overflow:hidden}
.lp-top{display:flex;justify-content:space-between;gap:10px;padding:8px 14px;color:var(--text-muted,var(--text));font-size:.9rem}
.lp-stage{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;justify-content:safe center;gap:14px;padding:10px 18px;text-align:center;overflow-y:auto}
.lp-show{display:flex;align-items:center;justify-content:center;flex-shrink:0;width:100%}
.lp-numeral{font-size:min(40cqh,40cqw);line-height:1;font-weight:700;color:var(--accent,var(--text))}
.lp-heading{font-size:clamp(1.4rem,7cqw,3rem);font-weight:700}
.lp-word{font-size:clamp(1.6rem,9cqw,4rem);font-weight:700}
.lp-quote{font-size:clamp(1.1rem,4cqw,2rem);font-style:italic;max-width:40ch}
.lp-count{display:flex;flex-direction:column;align-items:center;gap:8px}
.lp-dots{display:grid;grid-template-columns:repeat(var(--lp-cols,5),auto);gap:min(2.4cqw,14px)}
.lp-dots i{display:block;width:min(9cqw,9cqh,64px);height:min(9cqw,9cqh,64px);border-radius:50%;background:var(--accent,var(--text))}
.lp-dots i.lp-empty{background:transparent;border:2px dashed var(--border,currentColor)}
.lp-thing{font-size:clamp(1rem,4cqw,1.8rem);color:var(--text)}
.lp-picture{border:2px solid var(--border,currentColor);border-radius:16px;padding:22px 26px;max-width:32rem;font-size:clamp(1.1rem,4cqw,1.8rem);background:var(--surface,transparent)}
.lp-picture small{display:block;font-size:.7em;color:var(--text-muted,var(--text));margin-bottom:6px}
.lp-row{display:flex;flex-wrap:wrap;gap:min(2cqw,12px);justify-content:center}
.lp-row span{min-width:1.6em;padding:6px 10px;border-radius:10px;border:2px solid var(--border,currentColor);font-size:clamp(1.3rem,6cqw,2.6rem);font-weight:700}
.lp-lines{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px;text-align:left;max-width:min(46rem,94%);font-size:clamp(1rem,3.6cqw,1.7rem)}
.lp-lines li{padding:4px 12px;border-left:4px solid var(--accent,currentColor);border-radius:4px}
.lp-lines li span+span{margin-left:.5em}
.lp-objects{display:grid;grid-template-columns:repeat(var(--lp-cols,5),auto);gap:min(2.4cqw,14px);justify-content:center}
.lp-objects[data-layout="group"]{gap:4px}
.lp-obj{display:flex;flex-direction:column;align-items:center;gap:2px;transform:translate(var(--dx,0),var(--dy,0))}
.lp-obj i{display:block;width:min(8cqw,8cqh,56px);height:min(8cqw,8cqh,56px);border-radius:50%;background:var(--accent,var(--text))}
.lp-obj small{font-size:clamp(.7rem,2.2cqw,1rem)}
.lp-obj.lp-empty i{background:transparent;border:2px dashed var(--border,currentColor)}
.lp-obj.lp-pic svg{display:block;width:min(10cqw,10cqh,72px);height:auto}
.lp-objects[data-layout$="frame"] .lp-obj{border:2px solid var(--border,currentColor);border-radius:8px;padding:4px}
.lp-bars{display:flex;flex-direction:column;gap:6px;width:min(36rem,90%);text-align:left}
.lp-bar{display:grid;grid-template-columns:8em 1fr 4.5em;gap:8px;align-items:center}
.lp-bar b{display:block;height:1.1em;background:var(--accent,var(--text));border-radius:4px;transform-origin:left}
.lp-say{font-size:clamp(1rem,3.4cqw,1.6rem);max-width:46ch}
.lp-cite{font-size:.85rem;color:var(--text-muted,var(--text))}
.lp-links a{display:inline-block;padding:6px 0;color:inherit;text-decoration:underline}
.lp-ask{display:flex;flex-wrap:wrap;gap:12px;justify-content:center}
.lp-ask button,.lp-nav button{min-height:56px;min-width:88px;padding:8px 18px;border-radius:12px;border:2px solid var(--see-line,var(--border,currentColor));background:var(--see-btn,var(--surface,transparent));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:var(--text);font:inherit;font-size:clamp(1.1rem,4cqw,1.8rem);cursor:pointer}
.lp-ask .wg-btn{white-space:normal;max-width:100%;overflow-wrap:anywhere;line-height:1.25}
.lp-ask button[data-lit],.lp-nav button[data-lit]{outline:4px solid var(--scan-ring,var(--focus,var(--accent,currentColor)));outline-offset:2px}
.lp-ask button.lp-right{border-color:var(--accent,currentColor)}
.lp-said{font-size:clamp(1rem,3cqw,1.4rem)}
.lp-say[data-who="b"]{font-style:italic}
.lp-paused{font-weight:700;border:1px solid currentColor;border-radius:8px;padding:0 8px}
.lp-nav{display:flex;flex-wrap:wrap;justify-content:center;gap:8px 12px;padding:8px}
.lp-turn{margin:0;font-weight:800;opacity:.85}
.lp-scores{list-style:none;margin:.4em 0 0;padding:0;font-size:clamp(1rem,3.4cqw,1.5rem)}
.lp-record .lp-stage{justify-content:flex-start;overflow:auto}
.lp-rec{border-collapse:collapse;width:100%;max-width:60em;font-size:clamp(.95rem,2.6cqw,1.2rem)}
.lp-rec caption{text-align:left;font-weight:700;padding:0 0 .4em}
.lp-rec th,.lp-rec td{padding:.35em .6em;text-align:left;border-bottom:1px solid color-mix(in srgb,currentColor 18%,transparent)}
.lp-rec th[scope=row]{font-weight:600}
.lp-rec-bar{display:inline-block;vertical-align:middle;width:6em;height:.7em;border-radius:4px;background:color-mix(in srgb,currentColor 14%,transparent);overflow:hidden}
.lp-rec-bar i{display:block;height:100%;border-radius:4px;background:var(--accent,#2f6fd6)}
.lp-rec-who{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 .6em}
.lp-rec-who button[aria-pressed="true"]{outline:3px solid currentColor;outline-offset:2px}
.lp-choices{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;justify-content:center;gap:10px 14px;counter-reset:lpc}
.lp-choices li{counter-increment:lpc;padding:8px 18px;border-radius:12px;border:2px dashed var(--border,currentColor);font-size:clamp(1.1rem,4cqw,1.8rem)}
.lp-choices li::before{content:counter(lpc, upper-alpha) ". ";font-weight:800}
.lp-nav button{font-size:1rem;min-height:48px;min-width:72px}
/* A step with what is shown made small, to fit (render's fitPage). Not under .95rem, but a long chart on a phone: .85rem, as .lp-cite. */
.lp-small{gap:8px;padding-top:4px;padding-bottom:4px}
.lp-small>p{margin:0}
.lp-small .lp-heading,.lp-small .lp-word,.lp-small .lp-quote{font-size:clamp(1.1rem,4cqw,1.5rem)}
.lp-small .lp-lines{font-size:1rem;gap:2px}.lp-small .lp-lines li{padding:1px 10px}
.lp-small .lp-numeral{font-size:min(20cqh,20cqw)}
.lp-small .lp-bars{gap:1px;font-size:.95rem;line-height:1.2;width:min(44rem,96%)}
.lp-small .lp-bar{grid-template-columns:minmax(8em,45%) 1fr auto}.lp-small .lp-bar b{height:.8em}
.lp-small .lp-dots i,.lp-small .lp-obj i{width:min(6cqw,6cqh,36px);height:min(6cqw,6cqh,36px)}
.lp-small .lp-obj.lp-pic svg{width:min(6cqw,6cqh,40px)}
.lp-tiny .lp-bars{font-size:.85rem;line-height:1.1;gap:0}.lp-tiny .lp-ask{gap:6px}.lp-small.lp-tiny{gap:4px}
.lp-small .lp-ask{gap:8px}.lp-small .lp-ask button{font-size:clamp(1.05rem,3.2cqw,1.35rem);min-height:48px;padding:6px 14px}
.lp-read{overflow:auto;padding:14px 20px;max-width:46rem;margin:0 auto;line-height:1.5}
.lp-read h2{margin:.2em 0}.lp-read h3{margin:1em 0 .2em}
.lp-read .lp-goal,.lp-read .lp-fn{color:var(--text-muted,var(--text));font-size:.9rem}
${effectRule('.lp-m-title-rise .lp-show', 'rise', { ms: 600 })}
${effectRule('.lp-m-slide-in-left .lp-show', 'slide', { ms: 600 })}
${effectRule('.lp-m-fade .lp-show', 'fade', { ms: 800 })}
${effectRule('.lp-m-count-in .lp-dots i', 'fade', { ms: 400, delay: 'calc(var(--i) * .7s)' })}
${effectRule('.lp-m-bars-grow .lp-bar b', 'stretch', { ms: 900 })}
${effectRule('.lp-m-light-in-turn .lp-row span', 'light', { ms: 900, delay: 'calc(var(--i) * .9s)' })}
${effectRule('.lp-m-light-in-turn .lp-lines li', 'fade', { ms: 500, delay: 'calc(var(--i) * .9s)' })}
${effectRule('.lp-m-count-in .lp-obj:not(.lp-empty) i', 'fade', { ms: 400, delay: 'calc(var(--i) * .7s)' })}
.lp-make{overflow:auto}
.lp-make .is-scan{outline:4px solid var(--scan-ring,var(--focus,var(--accent,currentColor)));outline-offset:2px}
.lp-make-in{max-width:44rem;margin:0 auto;padding:12px 16px;display:flex;flex-direction:column;gap:8px;text-align:left}
.lp-make-in h3,.lp-make-in h4{margin:.4em 0 .1em}
.lp-make-f{display:flex;flex-direction:column;gap:4px;font-weight:600}
.lp-make input[type=text],.lp-make select,.lp-make textarea{box-sizing:border-box;width:100%;min-height:44px;padding:8px 10px;border:1px solid var(--border,currentColor);border-radius:8px;background:var(--surface,transparent);color:var(--text);font:inherit;font-weight:400}
.lp-make textarea{resize:vertical;font-size:.85rem}
.lp-make-parts{border:1px solid var(--border,currentColor);border-radius:8px;display:flex;flex-wrap:wrap;gap:6px 16px}
.lp-make-parts label{display:flex;align-items:center;gap:6px;min-height:44px}
.lp-make-row{display:flex;flex-wrap:wrap;gap:8px}
.lp-make-row button{min-height:48px;padding:8px 16px;border-radius:10px;border:2px solid var(--see-line,var(--border,currentColor));background:var(--see-btn,var(--surface,transparent));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:var(--text);font:inherit;cursor:pointer}
.lp-make-row button:disabled{opacity:.55;cursor:default}
.lp-make-problems{margin:0;padding-left:1.2em;font-size:.88rem}
@media (prefers-reduced-motion: reduce){.lp *{animation:none !important}}
`;
function ensureCss(doc) {
  ensurePageMotion(doc);
  if (!doc || doc.getElementById('lesson-player-css')) return;
  const s = doc.createElement('style');
  s.id = 'lesson-player-css';
  s.textContent = CSS;
  doc.head.append(s);
}

/** The HTML for one show, drawn big (the Slides and Watch forms). PURE. */
export function showHTML(show, lesson) {
  if (!show) return '';
  const k = show.kind;
  if (k === 'numeral') return `<div class="lp-numeral" data-lp-numeral="${show.n}">${show.n}</div>`;
  if (k === 'heading') return `<div class="lp-heading">${esc(show.text)}</div>`;
  if (k === 'word') return `<div class="lp-word">${esc(show.text)}</div>`;
  if (k === 'quote') return `<div class="lp-quote">“${esc(show.text)}”${show.by ? `<br><small>${esc(show.by)}</small>` : ''}</div>`;
  if (k === 'count') {
    // A five-frame (rows of five, the last row filled with empty places) from 5 up, so 7 reads as five and two.
    const five = show.frame === 'five';
    const places = five ? Math.max(5, Math.ceil(show.n / 5) * 5) : show.n;
    const dots = Array.from({ length: places }, (_, i) => (i < show.n ? `<i style="--i:${i}"></i>` : '<i class="lp-empty"></i>')).join('');
    const cols = five ? 5 : Math.min(5, Math.max(1, show.n));
    return `<div class="lp-count" data-lp-count="${show.n}"><div class="lp-dots" style="--lp-cols:${cols}">${dots}</div>`
      + `<div class="lp-thing">${esc(countWords(show.n, show.thing))}</div></div>`;
  }
  if (k === 'picture') return `<div class="lp-picture" data-lp-picture><small>A picture of</small>${esc(show.of)}</div>`;
  if (k === 'row') return `<div class="lp-row">${show.items.map((x, i) => `<span style="--i:${i}">${esc(x)}</span>`).join('')}</div>`;
  // A course's list, timeline or two columns (CK): lines lit one after another; a two-column line as its two halves.
  if (k === 'lines') {
    return `<ol class="lp-lines" data-lp-lines="${show.items.length}">${show.items.map((x, i) => {
      const p = show.pairs?.[i];
      return `<li style="--i:${i}">${p && p[1] ? `<span>${esc(p[0])}</span><span aria-hidden="true">→</span><span>${esc(p[1])}</span>` : esc(x)}</li>`;
    }).join('')}</ol>`;
  }
  // COUNTED THINGS (row 2.114): one per thing, laid out as the lesson says. Each is a dot with the thing's NAME under it
  // until Design's drawings of the shared objects exist (chat: "the object's name under each dot is better than a bare
  // circle"); a five-frame or ten-frame shows its empty places too, so 7 reads as five and two.
  if (k === 'objects') {
    const name = String(show.object || '').replace(/-/g, ' ');
    const per = show.layout === 'ten-frame' ? 10 : show.layout === 'five-frame' ? 5 : 0;
    const places = per ? Math.max(per, Math.ceil(show.count / per) * per) : show.count;
    // DESIGN'S PICTURES (count_objects.js, item 43, Design System19): a thing Design has drawn is shown as its picture
    // ("sticker" style, readable on every theme); one not drawn yet stays a dot with its name under it.
    let pic = '';
    try { pic = COUNT_OBJECTS[show.object] ? objectSvg(show.object, { size: 56, label: name }) : ''; } catch { pic = ''; }
    const one = (i) => (i < show.count
      ? `<span class="lp-obj${pic ? ' lp-pic' : ''}" style="--i:${i}${show.layout === 'scattered' ? `;--dx:${((i * 37) % 11) - 5}px;--dy:${((i * 53) % 13) - 6}px` : ''}">${pic || `<i></i><small>${esc(name)}</small>`}</span>`
      : `<span class="lp-obj lp-empty"><i></i>${pic ? '' : '<small>&nbsp;</small>'}</span>`);
    return `<div class="lp-count"><div class="lp-objects" data-lp-objects="${show.count}" data-layout="${esc(show.layout)}" style="--lp-cols:${per ? 5 : Math.min(show.layout === 'group' ? 4 : 10, Math.max(1, show.count))}">`
      + `${Array.from({ length: places }, (_, i) => one(i)).join('')}</div><div class="lp-thing">${esc(countWords(show.count, name))}</div></div>`;
  }
  if (k === 'chart') {
    const c = (lesson?.charts || []).find((x) => x.id === show.chart);
    if (!c) return '';
    const max = Math.max(...c.rows.map((r) => Math.abs(r.value)), 1);
    return `<div class="lp-bars" role="table" aria-label="${esc(c.title || 'Chart')}">${c.title ? `<b>${esc(c.title)}</b>` : ''}${c.rows.map((r) =>
      `<div class="lp-bar" role="row"><span role="cell">${esc(r.label)}</span><b style="width:${Math.round((Math.abs(r.value) / max) * 100)}%" role="presentation"></b><span role="cell">${esc(r.value)}</span></div>`).join('')}</div>`;
  }
  return '';
}

/** A beat's links as one line. `onScreen`: words and the address, since a tab opened on a screen is one nobody there can close. PURE. */
export function linksHTML(links, { onScreen = false } = {}) {
  if (!links?.length) return '';
  const one = (l) => (onScreen ? `${esc(l.words)} (${esc(new URL(l.url).hostname.replace(/^www\./, ''))})`
    : `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.words)}</a>`);
  return `<p class="lp-cite lp-links" data-lp-links>${links.map(one).join(' · ')}</p>`;
}

/** The whole lesson as a page (the Read form). PURE. */
export function readHTML(lesson, look = 'child', { unchecked = false, otherSide = false, onScreen = false } = {}) {
  const notes = [];
  const fn = (cite) => {
    if (!cite || !cite.length) return '';
    notes.push(citeWords(lesson, cite));
    return `<sup class="lp-fn">${notes.length}</sup>`;
  };
  const parts = [`<h2>${esc(lesson.about.title)}</h2>`];
  if (lesson.about.for) parts.push(`<p class="lp-goal">For ${esc(lesson.about.for)}</p>`);
  for (const c of lesson.classes) {
    parts.push(`<h3>${esc(c.title)}</h3>`);
    if (c.goal) parts.push(`<p class="lp-goal">${esc(c.goal)}</p>`);
    for (const b of c.beats) {
      const show = showFor(b.show, look);
      const words = [b.say?.text, show && show.kind !== 'heading' ? `[${showWords(show, lesson)}]` : ''].filter(Boolean).join(' ');
      if (words) parts.push(`<p>${esc(words)}${fn(b.cite)}</p>`);
      if (b.links) parts.push(linksHTML(b.links, { onScreen }));
      if (b.ask) parts.push(`<p><b>${esc(b.ask.question)}</b> ${esc(b.ask.answer)}${b.ask.why ? `. ${esc(b.ask.why)}` : ''}</p>`);
    }
  }
  // A course's two parts of its own (CK 3): what else was happening then, and (when it is on) where experts disagree.
  if (lesson.frames?.length) {
    parts.push('<h3 data-lp-frames>At the same time</h3><ul>');
    for (const f of lesson.frames) parts.push(`<li><b>${esc(f.when)}:</b> ${esc(f.text)}${fn(f.cite)}</li>`);
    parts.push('</ul>');
  }
  if (otherSide && lesson.otherSide?.length) {
    parts.push('<h3 data-lp-other>The other side</h3><ul>');
    for (const x of lesson.otherSide) parts.push(`<li>${esc(x.claim)}<br><i>${esc(x.view)}</i>${fn(x.cite)}</li>`);
    parts.push('</ul>');
  }
  if (lesson.questions.length) {
    parts.push('<h3>Questions to try</h3><ol>');
    for (const q of lesson.questions) parts.push(`<li>${esc(q.question)} <i>${esc(q.answer)}</i></li>`);
    parts.push('</ol>');
  }
  // A made lesson's sources are as its AI gave them: nothing here checked them (lesson_prompt.js), and it says so.
  if (notes.length) parts.push(`<h3 data-lp-sources>${unchecked ? 'Sources, as the AI gave them (not checked)' : 'Sources'}</h3>`
    + `<ol class="lp-fn">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ol>`);
  return `<article class="lp-read" data-lp-read>${parts.join('')}</article>`;
}

/** Does a lesson with these settings start by itself when it opens? (WHEN IT OPENS, at the settings.) `alone`: the
 *  panel is the only one on its screen (game_start.js panelAlone), or null when the host does not say. */
export function lessonStartsByItself(values = {}, { alone = null } = {}) {
  const v = values || {};
  const form = LESSON_FORMS.includes(v.form) ? v.form : DEFAULT_LESSON_FORM;
  if (form === 'read') return true;
  const a = v.autostart;
  const base = a === true || a === 'on' ? true : a === false || a === 'off' ? false : form === 'watch';
  return shouldAutostart({ autostart: base, autostartAlone: v.autostartAlone }, { alone });
}

function lessonsModule(ctx) {
    const { mount, bus, state } = ctx;
    const setTimer = ctx.setTimer || ((f, ms) => setTimeout(f, ms));
    const clearTimer = ctx.clearTimer || ((id) => clearTimeout(id));
    let cfg = {};
    let lesson = null, problems = [];
    let beats = [];
    let at = 0;
    let picked = null;          // the answer chosen on the beat showing (Slides), or 'shown' (Watch revealed it)
    let lit = -1;               // the switch's place among the buttons
    let timer = null;
    let dead = false;
    let rootEl = null;
    let lastSaid = '';
    // The two steps of a question page that does not fit (stepBeat): null the whole page, 'teach', or 'ask'. Never saved: a
    // screen of another size may need no steps, so a lesson opened again starts the page at its teaching.
    let step = null;
    let shrink = 0;             // on a step: 0 as it was, 1 small, 2 what was shown left out (a chart: smaller still)
    let fresh = true;           // just arrived: too big means the teaching first. Once the question has shown, it stays.
    let unsized = false;        // drawn with no size (hidden, not laid out yet), so whether it fits is not known
    let finished = false;       // this lesson's end was reached (and told to the log) since it last started over
    let spent = 0, partAt = null, touched = false, ledger = null;   // the minutes on it, and whether anybody pressed
    let unlocks = null;         // lessons.js's log of finished lessons, made when first needed
    const rows = [];            // the two question rows, to let go of
    let tlog = null;            // the transcript quiz's review log (its approved questions go to the games too)
    let madeRow = null;         // the account's own lessons (lessons.js MADE_LESSONS_KEY)
    let made = [];              // ...read from it
    // A beat's links open from here, except on a real screen, where they are words and an address. A screen page that is somebody's own
    // signed-in browser window gets the links too, as Trivia's sources do. `ctx.pageLinks` lets a harness answer for the browser.
    let linksHere = ctx.isScreen !== true;
    if (!linksHere) {
      const seam = ctx.pageLinks || {};
      Promise.resolve(linksOpenHere({ isScreen: true,
        ...(typeof seam.signedIn === 'function' ? { signedIn: seam.signedIn } : {}),
        ...(typeof seam.browserWindow === 'function' ? { browserWindow: seam.browserWindow } : {}) }))
        .then((yes) => { if (yes === true) linksHere = true; })   // from the next part on: nothing redraws under somebody reading
        .catch(() => { /* stays as words and an address */ });
    }
    let unchecked = false;      // the lesson playing is a made one: its sources are as its AI gave them
    let offAsk = () => {};
    let maker = null;           // "Make a new lesson..." while it is open (below); null otherwise
    let aiClient = null;
    let routedPool = null;      // the pool last routed, to route again only when it changes
    let fileLessons = [];       // the person's own lesson files on this device (lessons_folder.js; row 2.111)
    let folderRead = false;     // ...once looked for (a lesson chosen from the folder waits for it, not Numbers 0 to 9)
    let prefRow = null;         // the profile's settings row: the person's own voice, for the second voice (row 2.111)
    let record = null;          // lesson_record.js: each person's lessons and answers, made when first needed
    let recordView = null;      // "Lessons taken" while it is open: { pid } (whose list shows); null otherwise

    const setting = (k, d) => (cfg[k] === undefined ? d : cfg[k]);
    // (row 2.228) A debate line's caption says who is speaking ("Jack: ..."): two unfamiliar voices are hard to tell apart
    // by ear. On the caption only, never in the words said (a recording is looked up by its words).
    const speakerTag = (who) => {
      const r = roleOf(who);
      if (r !== 'technical' && r !== 'philosophical') return '';
      const name = String(setting(`name_${r}`, r === 'technical' ? 'Jack' : 'Robin') || '').trim();
      return name ? `<b class="lp-who" data-lp-who="${r}">${esc(name)}:</b> ` : '';
    };
    const form = () => (LESSON_FORMS.includes(cfg.form) ? cfg.form : DEFAULT_LESSON_FORM);
    // (2026-12-13) Whether anything on it can be pressed: always, except Watch with "Buttons on the lesson: None".
    const pressableNow = () => !(form() === 'watch' && cfg.pressable === 'no');
    const look = () => (LOOKS.includes(cfg.look) ? cfg.look : 'child');
    // WHO IS TAKING IT (2026-12-13): the games' players, in turn order ([{ id, name, index }]); one unnamed player is the
    // screen's own person, as in every game.
    const players = () => {
      let ps = [];
      try { ps = resolvePlayers(cfg.players, { personId: ctx.personId || null, host: ctx.screenPlayers || null }); } catch { ps = []; }
      return ps.length ? ps : [{ id: ctx.personId ? `person:${ctx.personId}` : 'player', name: '', index: 0 }];
    };
    const keeping = () => setting('keepRecord', 'yes') !== 'no';
    const recordNow = () => (keeping() ? (record || (record = createLessonRecord(ctx))) : null);
    /** The question showing is whose: the asks take turns, the first ask the first player's. */
    function turnAt(i = at) {
      const ps = players();
      let n = 0;
      for (let k = 0; k < Math.min(i, beats.length); k++) if (beats[k]?.beat?.ask) n++;
      return playerAt(ps, n);
    }
    /** Which of the lesson's questions in these same words this one is, from 1; 0 when no other has them ("How many are there?" comes five times in one lesson). */
    function nthInWords(i = at) {
      const same = beats.flatMap((b, k) => (b?.beat?.ask && b.beat.ask.question === beats[i]?.beat?.ask?.question ? [k] : []));
      return same.length > 1 ? same.indexOf(i) + 1 : 0;
    }
    const splitNow = () => begun && canSplit(beats[at]?.beat) && picked == null && !maker && !tutorUI && !recordView && !!lesson && form() !== 'read';
    /** The beat as it is showing: whole, or the step it is on. */
    const askedAbout = () => ASKED_ABOUT.includes(showFor(beats[at]?.beat?.show, look())?.kind);
    const faceNow = () => stepBeat(beats[at]?.beat, step, { show: shrink < 2 || askedAbout() });
    /** What this lesson is called in the logs: a course's class `<course>#<n>`, else the lesson's id. */
    function lessonKeyNow() {
      const c = classNow();
      return c ? `${c.course.id}#${c.n}` : setting('lessonId', BUILTIN_LESSONS[0].id);
    }
    const lessonTitleNow = () => { const c = classNow(); return c ? `${c.course.title}: ${c.cls.title}` : (lesson?.about?.title || ''); };

    // The courses (CK 3): one entry per course; its classes are fetched as they are played, and kept while the panel is up.
    const courseEntries = (ctx.courses || COURSES).filter((c) => c && c.id && Array.isArray(c.classes) && c.classes.length)
      .map((c) => ({ id: `${COURSE_PREFIX}${c.id}`, label: c.title, course: c }));
    const classCache = new Map();      // `${courseId}/${n}` -> the class file as it came (checked in load)
    const classLoading = new Set();
    const allLessons = () => [...BUILTIN_LESSONS, ...courseEntries, ...made, ...fileLessons];
    const waitingForFolder = () => !folderRead && isFileLessonId(setting('lessonId', ''));
    const entryNow = () => allLessons().find((l) => l.id === setting('lessonId', BUILTIN_LESSONS[0].id)) || null;
    /** The class of a course playing now: { course, n, cls: { n, title, file }, next } (the next class, or null). */
    function classNow(entry = entryNow()) {
      if (!entry?.course) return null;
      const list = entry.course.classes;
      const want = Number(setting('classN', 1)) || 1;
      const cls = list.find((c) => c.n === want) || list[0];
      const i = list.indexOf(cls);
      return { course: entry.course, n: cls.n, cls, next: list[i + 1] || null };
    }
    const otherSideOn = () => { const v = setting('otherSide', 'auto'); return v === 'on' ? true : v === 'off' ? false : (entryNow()?.course ? entryNow().course.otherSide !== false : true); };
    let waitingClass = null;           // the class being fetched, for "Opening class 3..."
    function fetchClass(c) {
      const key = `${c.course.id}/${c.n}`;
      if (classCache.has(key) || classLoading.has(key)) return;
      classLoading.add(key);
      const get = ctx.fetchClass || ((courseId, file) => fetch(classURL(courseId, file)).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`)))));
      Promise.resolve().then(() => get(c.course.id, c.cls.file)).then((raw) => { classCache.set(key, raw); }, (err) => {
        console.error('lessons: could not fetch the class', err);
        classCache.set(key, null);
      }).finally(() => {
        classLoading.delete(key);
        const now = classNow();
        if (dead || maker || !now || `${now.course.id}/${now.n}` !== key) return;
        load(); stopTimer(); render(); enter();
      });
    }
    function load() {
      step = null; shrink = 0; fresh = true;
      const id = setting('lessonId', BUILTIN_LESSONS[0].id);
      waitingClass = null;
      if (waitingForFolder()) { lesson = null; problems = []; beats = []; return; }
      const entry = allLessons().find((l) => l.id === id) || BUILTIN_LESSONS[0];
      let raw = entry.lesson;
      if (entry.course) {
        const c = classNow(entry);
        const key = `${c.course.id}/${c.n}`;
        if (!classCache.has(key)) { waitingClass = c; lesson = null; problems = []; beats = []; fetchClass(c); return; }
        raw = classCache.get(key);
        if (!raw) { lesson = null; problems = [`Class ${c.n} of ${c.course.title} could not be opened. Is this screen online?`]; beats = []; return; }
      }
      // A course's sources are as its AI found them (web search), like a made lesson's: shown as not checked.
      unchecked = !!(entry.made && entry.made.sourcesChecked !== true) || entry.sourcesChecked === false || !!entry.course;
      const r = checkLesson(raw);
      lesson = r.lesson ? namedDeep(r.lesson, setting('learnerName', '')) : null; problems = r.problems;
      // A class closes with "At the same time" and, when it is on, "The other side" (lesson_file.js closingBeats).
      // (2026-12-13) the questions where the setting puts them (placeQuestions).
      beats = lesson ? placeQuestions([...beatsOf(lesson), ...closingBeats(lesson, { otherSide: otherSideOn() })], setting('questions', 'during')) : [];
      at = Math.max(0, Math.min(beats.length, Number(state?.get?.()?.at) || 0));
      const had = state?.get?.()?.spent;
      partAt = null; touched = false;
      spent = lesson && had?.key === lessonKeyNow() ? Math.max(0, Number(had.ms) || 0) : 0;
    }
    /** On to the course's next class, from its start. */
    function nextClass() {
      const c = classNow();
      if (!c?.next) return;
      // The panel's row hears it and opens the class (apply, below); with no row, it is opened here.
      try { state?.set?.({ classN: c.next.n, at: 0 }); } catch { /* memory only */ }
      if (Number(cfg.classN) === c.next.n) return;
      cfg = { ...cfg, classN: c.next.n };
      at = 0;
      load(); go(0);
    }

    // *** THE PACE (row 2.113; the numbers argued at WATCH_HOLD_MS). ***
    //   * Watch never moves on before the voice has FINISHED a part: the speech channel's own report (quiz_flow.js
    //     createSpeechWatch, as every quiz waits for its answer to be said), then the Pace pause. Where the end cannot be
    //     known (captions only, a voice that never reports), the reading time, with the quizzes' backstop
    //     (createAfterWait).
    //   * A question waits for an answer ("A question waits"), and its answers can be pressed in Watch too.
    //   * Back, Repeat and Next are on screen in both forms.
    //   * PAUSE (the bar's, a switch's, the Lineup's) stops the voice and holds the part; Play says it again and carries
    //     on from there. (Mike, 2026-10-23: "The pause button on the transport bar isn't pausing the lesson." The bar had
    //     no pause to send - actions.js - and the voice was "cancelled" with no id, which cancels nothing.)
    const speech = createSpeechWatch({ output: () => ctx.output || null });
    const after = createAfterWait({ setTimer, clearTimer });
    let paused = false;
    // Started (WHEN IT OPENS): until then the lesson's name and a Start button, and nothing is said or counted.
    let begun = false;
    // The bar's Pause / Play follows it (kiosk.js), as a slideshow: a new version waits for a quiet moment, 2 minutes at
    // most (version_watch.js), never for ever as a game being played would make it.
    const report = createPlayReporter(bus, ctx, { kind: 'slideshow' });
    let speechId = null;         // the line being said, to stop it (output.js cancels by id)
    // `who`: the line's voice (row 2.111, two voices): B's in the second voice (voiceFor), everything else in the person's own.
    // Returns a promise for the end of saying it, or null when that cannot be known.
    function say(text, who = null) {
      lastSaid = text || '';
      if (!text || cfg.speak === false || paused || !begun) return null;
      let voice = null;
      try { voice = voiceFor(who, prefRow?.get?.()?.voice || {}, setting('secondVoice', 'higher')); } catch { voice = null; }
      try {
        if (ctx.output?.say) {
          // clipVoice: which teacher's recording made ahead (local_voice.js clip) may say this line, when one exists for
          // exactly these words. Teacher B is 'b'; teacher A and the learner's own lines are 'a', as make_lesson_clips.py makes them.
          const role = roleOf(who);
          const four = setting('classVoices', 'two') === 'four';
          // (row 2.228) Under four voices a role with a speaker of its own asks the voice program for it; the recordings
          // made ahead are two-voice, so a debate line is then said live rather than in the wrong voice.
          const spk = four ? classCast(cfg).speakers[role] : 0;
          const debate = role === 'technical' || role === 'philosophical';
          const clipVoice = four && debate ? null : voiceSlot(who);
          // readAs: said the way it should sound, x² as "x squared" (say_aloud.js); the words on the page stay as written.
          const data = { readAs: 'lesson', ...(clipVoice ? { clipVoice } : {}), ...(voice ? { voice } : {}),
            ...(spk > 0 ? { localVoice: CLASS_VOICE_MODEL, localSpeaker: spk } : {}) };
          const r = speech.say(text, { source: 'lesson', data });
          speechId = r.id;
          // Said to the end: nothing left to stop.
          r.done?.then?.(() => { if (speechId === r.id) speechId = null; }, () => {});
          return r.done;
        }
        ctx.speak?.(text, voice || undefined);
      } catch (e) { console.error('lesson: say', e); }
      return null;
    }
    const stopTimer = () => { if (timer != null) { clearTimer(timer); timer = null; } after.stop(); };
    function hush() {
      if (speechId == null) return;
      try { ctx.output?.cancel?.(speechId); } catch { /* already said */ }
      speechId = null;
    }
    function keepAt() { try { state?.set?.({ at, spent: { key: lesson ? lessonKeyNow() : '', ms: Math.round(spent) } }); } catch { /* memory only */ } }
    // The time on this lesson (PART_MAX_MS), kept with where it got to, so one taken in two sittings counts both.
    const clockNow = () => (typeof ctx.now === 'function' ? ctx.now() : Date.now());
    function spend(going = begun && !paused) {
      const t = clockNow();
      if (partAt != null && at < beats.length) spent += Math.max(0, Math.min(PART_MAX_MS, t - partAt));
      partAt = going ? t : null;
    }
    function payLesson() {
      const minutes = Math.floor(spent / 60000);
      spent = 0;
      const pressed = touched;
      touched = false;
      if (!pressed || minutes < 1 || !lesson || typeof ctx.makeEvents !== 'function') return;
      try {
        ledger = ledger || createPointsLedger({ makeEvents: ctx.makeEvents, bus: bus || null });
        Promise.resolve(ledger.award({ amount: minutes, minutes, type: SCHOOL_TYPE, source: 'lessons', subject: lesson.about.subject || 'Lessons',
          tags: ['lesson', `lesson:${lessonKeyNow()}`], note: lessonTitleNow() })).catch((e) => console.error('lessons: points', e));
      } catch (e) { console.error('lessons: points', e); }
    }
    const paceMs = () => Math.max(500, Number(setting('holdMs', WATCH_HOLD_MS)) || WATCH_HOLD_MS);
    /** How long a question waits for its answer, or null: until it is answered. */
    function askWaitMs() {
      const v = setting('askWait', 'auto');
      // (2026-12-13) Nothing can be pressed: "until it is answered" would never end, so the usual wait.
      if (!pressableNow() && (v === 'answer' || !(Number(v) > 0))) return ASK_WAIT_MS;
      if (v === 'answer') return null;
      if (v === 'auto') return form() === 'watch' ? ASK_WAIT_MS : null;
      return Number(v) > 0 ? Number(v) : null;
    }
    // In Watch: on to the next part once `text` has been said (or read) and the Pace pause has passed.
    function thenNext(text, done) {
      if (form() !== 'watch' || paused || dead) return;
      after.start({ cfg: { afterBeatMs: paceMs() }, text, spoken: done, onDone: () => { if (!dead && !paused) forward(); } });
    }

    function go(n) {
      stopTimer();
      hush();
      spend();
      at = Math.max(0, Math.min(beats.length, n));
      picked = null; lit = -1;
      step = null; shrink = 0; fresh = true;
      if (at === 0) finished = false;
      if (at >= beats.length) payLesson();
      keepAt();
      render();
      enter();
      if (at >= beats.length) markFinished();
    }
    // Next and Back, a step at a time where the page has two.
    function toStep(s) {
      stopTimer();
      hush();
      step = s; shrink = 0; fresh = false;
      picked = null; lit = -1;
      render();
      enter();
    }
    const forward = () => (step === 'teach' ? toStep('ask') : go(at + 1));
    const backward = () => (step === 'ask' ? toStep('teach') : go(at - 1));
    // The end reached: "watched", in the log Trivia and Word Forge read (quest mode opens its questions then).
    function markFinished() {
      if (finished || !lesson) return;
      // (2026-12-13) Taken, for everybody taking it; "only the questions" is answering, not taking it again.
      if (setting('questions', 'during') !== 'only') {
        try { recordNow()?.finished(players().map((p) => p.id), lessonKeyNow(), { title: lessonTitleNow() }); }
        catch (e) { console.error('lessons: could not keep the lesson taken', e); }
      }
      if (typeof ctx.makeEvents !== 'function') { finished = true; return; }
      finished = true;
      try {
        unlocks = unlocks || createLessons({ makeEvents: ctx.makeEvents, bus: bus || null });
        // A course's class is its own topic (`<course>#<n>`), so finishing class 1 is not finishing the course.
        const c = classNow();
        Promise.resolve(unlocks.watch(c ? `${c.course.id}#${c.n}` : setting('lessonId', BUILTIN_LESSONS[0].id), { label: lesson.about.title }))
          .catch((e) => console.error('lessons: could not note the lesson finished', e));
      } catch (e) { console.error('lessons: could not note the lesson finished', e); }
    }
    function routeQuestions() {
      if (typeof ctx.makeState !== 'function') return;
      const pool = transcriptPool(tlog?.get?.()?.events || []);
      routedPool = JSON.stringify(pool);
      const want = routedLessonQuestions(setting('questionsTo', 'both'), { made, extra: pool });
      for (const [key, items] of [[TRIVIA_LESSON_QUESTIONS, want.trivia], [WORDFORGE_LESSON_QUESTIONS, want.wordforge]]) {
        let row = rows.find((r) => r.__key === key) || null;
        if (!row) {
          try { row = ctx.makeState(key); } catch { row = null; }
          if (!row) continue;
          row.__key = key;
          rows.push(row);
        }
        Promise.resolve(row.load?.()).catch(() => {}).then(() => {
          if (dead) return;
          const has = row.get?.()?.items;
          if (JSON.stringify(has || []) === JSON.stringify(items) && has) return;
          try { row.set?.({ items }); row.flush?.(); } catch (e) { console.error('lessons: could not send questions to the games', e); }
        });
      }
    }
    // A beat arrives (or is repeated, or played again after a pause): said; in Watch, on once it has been said; a question
    // asked, then it waits for its answer ("A question waits"), then the answer is said, then on.
    function enter() {
      if (dead || maker || tutorUI || form() === 'read' || !lesson || paused || !begun) return;
      stopTimer();
      const b = beats[at]?.beat;
      if (!b) {
        if (at >= beats.length) {
          say(endWords(lesson, classNow()?.next || null));
        }
        return;
      }
      if (b.ask && picked != null) { sayResult(b); return; }
      const face = faceNow();
      const words = beatWords(face);
      const done = say(words, b.say?.who || null);     // the question in its own beat's voice, on a step of its own too
      if (!face.ask) { thenNext(pageWords(face, lesson, look()), done); return; }
      // The clock for an answer starts once the question has been said. Nobody answering in time: it is shown and said.
      const ms = askWaitMs();
      if (ms == null) return;
      after.start({ cfg: { afterBeatMs: ms }, text: words, spoken: done, onDone: () => {
        if (dead || paused || beats[at]?.beat !== b || picked != null) return;
        picked = 'shown'; render(); keepAnswer(b); sayResult(b);
      } });
    }
    const howOf = (b) => (picked === 'shown' ? 'shown' : picked === b.ask.answer ? 'right' : 'wrong');
    /** (2026-12-13) The answer just given, kept for the one whose turn it was (lesson_record.js). Once, as it is given: Repeat, and play after a pause, say it again and add nothing. */
    function keepAnswer(b) {
      const how = howOf(b);
      try { recordNow()?.answer(turnAt().id, lessonKeyNow(), { title: lessonTitleNow(), question: b.ask.question, nth: nthInWords(), result: how }); }
      catch (e) { console.error('lessons: could not keep the answer', e); }
    }
    /** The answer to the question showing, said (with why), then in Watch on to the next. */
    function sayResult(b) {
      const words = verdictWords(b, howOf(b));
      thenNext(words, say(words));
    }
    // Start: from the lesson's name to its part, said. False when it had already started.
    function begin() {
      if (begun || dead) return false;
      begun = true; paused = false;
      spend();
      report(true);
      render();
      enter();
      return true;
    }
    function pauseLesson() {
      if (!begun) return;          // waiting for Start: nothing is playing to pause
      paused = true;
      spend();
      if (lesson) keepAt();
      stopTimer();
      hush();
      report(false);
      render();
    }
    function playLesson() {
      if (begin()) return;
      if (!paused) { if (timer == null && !after.pending()) enter(); return; }
      paused = false;
      spend();
      report(true);
      render();
      enter();
    }
    // A press while it waits is Start, and nothing else.
    const gateInput = () => (!begun && !maker ? (touched = true, begin(), true) : false);

    // (2026-12-13) At the end, each person's score in this lesson: "Sam: 4 of 5 right". Nothing when nobody answered.
    function scoresHTML() {
      const rec = keeping() ? record : null;
      if (!rec) return '';
      const key = lessonKeyNow();
      const ps = players();
      const lines = ps.map((p) => {
        const l = lessonsTaken(rec.doc(p.id), p.id).find((x) => x.key === key);
        if (!l || !(l.right + l.wrong)) return '';
        const name = p.name || (ps.length === 1 ? 'Your answers' : 'Player');
        return `<li data-lp-score="${esc(p.id)}">${esc(name)}: ${l.right} of ${l.right + l.wrong} right</li>`;
      }).filter(Boolean);
      return lines.length ? `<ul class="lp-scores">${lines.join('')}</ul>` : '';
    }
    // *** LESSONS TAKEN (Mike: "track/graph the lessons you take if you want. Also scores and progress on their
    // questions"). *** Opened from the end of a lesson; a table, one row a lesson, newest first, with a bar for the share
    // got right (by each question's last answer). A table so the numbers are there to read with or without the bars, one
    // colour because there is one measure, and the words beside every bar so the colour carries nothing alone. Close is on
    // it always; nothing plays while it is open.
    function recordHTML() {
      const ps = players();
      const pid = ps.some((p) => p.id === recordView.pid) ? recordView.pid : ps[0].id;
      const rec = recordNow();
      const rows = rec ? lessonsTaken(rec.doc(pid), pid) : [];
      const tabs = ps.length > 1 ? `<div class="lp-rec-who" role="group" aria-label="Whose lessons">${ps.map((p) =>
        `<button type="button" data-lp-act="rec:${esc(p.id)}"${p.id === pid ? ' aria-pressed="true"' : ' aria-pressed="false"'}>${esc(p.name || 'Player')}</button>`).join('')}</div>` : '';
      const body = rows.length ? `<table class="lp-rec"><caption>Lessons taken, the newest first</caption>
        <thead><tr><th scope="col">Lesson</th><th scope="col">Taken</th><th scope="col">Right</th><th scope="col">Not answered</th></tr></thead><tbody>${rows.map((r) => {
          const pct = r.score == null ? null : Math.round(r.score * 100);
          const right = r.right + r.wrong ? `${r.right} of ${r.right + r.wrong}` : 'none answered';
          return `<tr data-lp-rec="${esc(r.key)}"><th scope="row">${esc(r.title)}</th><td>${r.finished ? `${r.finished}×` : 'not finished'}</td>`
            + `<td><span class="lp-rec-bar" aria-hidden="true"><i style="width:${pct == null ? 0 : pct}%"></i></span> ${esc(right)}</td><td>${r.unanswered || ''}</td></tr>`;
        }).join('')}</tbody></table>` : '<p class="lp-say">No lessons kept yet. A lesson is kept here when it is finished or a question is answered.</p>';
      const off = keeping() ? '' : '<p class="lp-cite">Keeping lessons and answers is off for this panel.</p>';
      return `<div class="lp lp-record" data-lp-record><div class="lp-top"><span>Lessons taken</span></div><div class="lp-stage">${tabs}${off}${body}</div>`
        + `<div class="lp-nav"><button type="button" data-lp-act="recclose">Close</button></div></div>`;
    }

    function stageHTML() {
      if (at >= beats.length) {
        const nc = classNow()?.next;
        return `<div class="lp-stage lp-m-title-rise"><div class="lp-show"><div class="lp-heading">The end</div></div>`
          + `<div class="lp-say">${esc(lesson.about.title)}</div>${scoresHTML()}${nc ? `<p class="lp-cite" data-lp-nextclass>Next: class ${nc.n}, ${esc(nc.title)}</p>` : ''}</div>`;
      }
      const { klass } = beats[at];
      const b = faceNow();
      const show = showFor(b.show, look());
      // *** AN ASK IS QUIZ MIX'S QUESTION SCREEN (row 2.111, chat's note CJ: "'ask' beats use Quiz mix's question
      // screen"). *** Its answers are the quiz's buttons (`wg-btn`, as Quiz mix's choices are), and the answer is the
      // after-answer screen every quiz draws (quiz_view.js `afterAnswerHtml`, row 2.66: the question, the answer, why,
      // where it comes from - the same parts in the same order). NOT Quiz mix's whole game mounted inside the lesson,
      // argued: that is rounds, players, scores and its own wait after an answer, and a lesson's question is one
      // question and on; Watch must also answer it by itself, which the game's flow does not. So the look is shared and
      // the flow stays the lesson's. A beat's source, on a question, shows only after the answer, as a quiz's does
      // (2026-10-07: a source can give the answer away).
      let ask = '';
      let turnTag = '';
      const cite = b.cite ? `${unchecked ? 'Source, as the AI gave it (not checked)' : 'Source'}: ${esc(citeWords(lesson, b.cite))}` : '';
      if (b.ask) {
        const answers = answersOf(b.ask);
        // (2026-12-13) Taking turns: whose question it is, when more than one is taking the lesson.
        const who = players().length > 1 ? turnAt() : null;
        turnTag = who?.name ? `<p class="lp-turn" data-lp-turn="${esc(who.id)}">${esc(who.name)}’s question</p>` : '';
        if (picked == null && !pressableNow()) {
          // (2026-12-13) Nothing can be pressed (a recording): the choices to read, then the answer after the wait.
          ask = `<p class="lp-say"><b>${esc(b.ask.question)}</b></p><ol class="lp-choices" aria-label="${esc(b.ask.question)}">${answers.map((a) =>
            `<li>${esc(a)}</li>`).join('')}</ol>`;
        } else if (picked == null) {
          // Pressable in both forms (row 2.113: a question waits for its answer in Watch too, "A question waits").
          ask = `<p class="lp-say"><b>${esc(b.ask.question)}</b></p><div class="lp-ask wg-btns" role="group" aria-label="${esc(b.ask.question)}">${answers.map((a, i) =>
            `<button type="button" class="wg-btn" data-bar-wakes data-lp-answer="${esc(a)}"${i === lit ? ' data-lit' : ''}>${esc(a)}</button>`).join('')}</div>`;
        } else {
          const right = picked === b.ask.answer;
          const result = picked === 'shown' ? 'shown' : right ? 'right' : 'wrong';
          const words = result === 'shown' ? `It is ${ended(b.ask.answer)}` : right ? `Yes, ${ended(b.ask.answer)}` : `Not quite: it is ${ended(b.ask.answer)}`;
          ask = `<div class="lp-result" data-lp-result="${result}"><p class="wg-say">${esc(words)}</p>${afterAnswerHtml({
            phase: right ? 'celebrate' : 'answer', question: esc(b.ask.question),
            answer: `<div class="wg-pair" data-pair>${esc(b.ask.answer)}</div>`, explain: esc(b.ask.why || ''),
            source: cite ? `<span class="lp-cite">${cite}</span>` : '', next: '' })}</div>`;
        }
      }
      const citeLine = cite && !b.ask ? `<p class="lp-cite">${cite}</p>` : '';
      // Answered, the after-answer screen has the stage to itself, as a quiz's does (it carries the question). Asking,
      // a picture is left out (2026-10-21, seen on Right to repair in a 640x480 panel: the picture's card pushed the answers
      // under the fold). A picture is a description in a frame until Design's pictures exist, and the beat's words are
      // said; a count, a numeral or a chart stays, being what the question is about ("How many?").
      const answered = !!b.ask && picked != null;
      const hideShow = answered || (!!b.ask && show?.kind === 'picture');
      return `<div class="lp-stage${b.move && !answered ? ` lp-m-${b.move}` : ''}${step && shrink ? ' lp-small' : ''}${step && shrink > 1 && show ? ' lp-tiny' : ''}" data-lp-beat="${at}"${step ? ` data-lp-step="${step}"` : ''}>
          ${show && !hideShow ? `<div class="lp-show" role="img" aria-label="${esc(showWords(show, lesson))}">${showHTML(show, lesson)}</div>` : ''}
          ${b.say && !answered ? `<p class="lp-say"${voiceSlot(b.say.who) === 'b' ? ' data-who="b"' : ''}>${speakerTag(b.say.who)}${esc(b.say.text)}</p>` : ''}
          ${turnTag}${ask}${citeLine}${answered ? '' : linksHTML(b.links, { onScreen: !linksHere })}
        </div><span hidden>${esc(klass.title)}</span>`;
    }

    // Draws the page, then sees whether a question page fits (THE TWO STEPS, above stepBeat).
    function render() {
      draw();
      fitPage();
    }
    const stageEl = () => rootEl?.querySelector?.('.lp-stage');
    // One pixel of room for rounding.
    const tooBig = () => { const el = stageEl(); return !!el && el.scrollHeight > el.clientHeight + 1; };
    function fitPage() {
      if (dead || !splitNow()) return;
      unsized = !(stageEl()?.clientHeight > 0);
      if (unsized) return;
      if (step === null) {
        if (!tooBig()) { fresh = false; return; }
        step = fresh ? 'teach' : 'ask';
        fresh = false;
      }
      const show = showFor(beats[at].beat.show, look());
      const most = step === 'teach' ? 1 : !show || show.kind === 'picture' ? 0 : 2;
      for (shrink = 0; ; shrink += 1) { draw(); if (shrink >= most || !tooBig()) return; }
    }
    /** The panel has a size now, or a new one. The question stays if it was showing; the teaching stays until Next. */
    function refit() {
      if (dead || !splitNow()) return;
      if (unsized) {
        render();
        if (step === 'teach') { hush(); enter(); }     // the whole page was being said; now its teaching
        return;
      }
      if (step === 'teach' || (step === null && !tooBig())) return;
      step = null;
      render();
      paintLit();
    }

    function draw() {
      if (dead || !rootEl) return;
      syncFormWalk();
      if (maker) { renderMaker(); return; }
      if (tutorUI) { renderTutor(); return; }
      if (recordView) { rootEl.innerHTML = recordHTML(); return; }
      if (!lesson && waitingForFolder()) { rootEl.innerHTML = '<div class="lp"><div class="lp-stage"><p>Opening the lesson from your Lessons folder…</p></div></div>'; return; }
      if (!lesson && waitingClass) {
        rootEl.innerHTML = `<div class="lp" data-lp-opening><div class="lp-stage"><p>Opening class ${waitingClass.n} of ${esc(waitingClass.course.title)}…</p></div></div>`;
        return;
      }
      if (!lesson) {
        rootEl.innerHTML = `<div class="lp"><div class="lp-stage"><p>This lesson could not be played.</p><p class="lp-cite">${esc(problems[0] || '')}</p></div></div>`;
        return;
      }
      if (form() === 'read') { rootEl.innerHTML = `<div class="lp" data-lp-form="read">${readHTML(lesson, look(), { unchecked, otherSide: otherSideOn(), onScreen: !linksHere })}</div>`; return; }
      const cn = classNow();
      // Waiting for Start: the lesson's name (and the class), and the Start button. Nothing is said.
      if (!begun) {
        rootEl.innerHTML = `<div class="lp gs-host" data-lp-form="${form()}" data-lp-waiting><div class="lp-top"><span>${cn ? `Class ${cn.n} · ${esc(cn.cls.title)}` : ''}</span></div>`
          + `<div class="lp-stage"><div class="lp-show"><div class="lp-heading">${esc(lesson.about.title)}</div></div></div>`
          + `<div data-start-host data-bar-wakes>${startOverlayHtml({ text: 'Press Start to begin the lesson.' })}</div></div>`;
        return;
      }
      const cur = beats[Math.min(at, beats.length - 1)];
      const top = `${cn ? `Class ${cn.n} · ` : ''}${at >= beats.length ? lesson.about.title : cur.klass.title}`;
      const count = at >= beats.length ? '' : `${at + 1} of ${beats.length}`;
      // Back, Repeat and Next in both forms, always (row 2.113). Watch moves on by itself; these are there as well.
      const end = at >= beats.length;
      const nc = end ? classNow()?.next : null;     // a course's next class, offered at the end of this one (CK 3)
      // (2026-12-13) None, when nothing on it can be pressed (`pressable`, a recording).
      // On the bar while this panel is picked. Its own Back and Next walk the buttons here, so they stand down only when every one of those is on
      // the bar too: not with a question's answers to go to, and not at the end, which has more.
      const does = (d) => (end || (cur.beat.ask && picked == null) ? '' : ` data-bar-does="${d}"`);
      const nav = !pressableNow() ? '' : `<div class="lp-nav"><button type="button" data-lp-act="back" data-bar="Back a part" data-bar-key="back"${does('prev')}${at === 0 && step !== 'ask' ? ' disabled' : ''}>Back</button>`
        + `<button type="button" data-lp-act="repeat" data-bar data-bar-key="repeat"${end ? ' disabled' : ''}>Repeat</button>`
        + (nc ? `<button type="button" data-lp-act="nextclass" data-bar data-bar-key="nextclass">Next class</button>` : '')
        + (tutorOn() ? `<button type="button" data-lp-act="ask" data-bar data-bar-key="ask">Ask</button>` : '')
        + (end && keeping() ? `<button type="button" data-lp-act="record" data-bar data-bar-key="record">Lessons taken</button>` : '')
        + (end ? askButton(ctx, { showAsk: setting('showAsk', true) }) : '')
        + `<button type="button" data-lp-act="${end ? 'again' : 'next'}" data-bar="${end ? 'Start again' : 'Next part'}" data-bar-key="${end ? 'again' : 'next'}"${does('next')}>${end ? 'Start again' : 'Next'}</button></div>`;
      rootEl.innerHTML = `<div class="lp" data-lp-form="${form()}"${paused ? ' data-lp-paused' : ''}><div class="lp-top"><span>${esc(top)}</span>`
        + `${paused ? '<span class="lp-paused">Paused</span>' : ''}<span>${esc(count)}</span></div>${stageHTML()}${nav}</div>`;
    }

    function answer(a) {
      const b = beats[at]?.beat;
      if (!b?.ask || picked != null) return;
      stopTimer();
      hush();
      picked = a;
      touched = true;
      render();
      keepAnswer(b);
      sayResult(b);
    }
    function act(name) {
      touched = true;
      if (name === 'next') forward();
      else if (name === 'back') backward();
      else if (name === 'again') go(0);
      else if (name === 'repeat') { hush(); enter(); }
      else if (name === 'nextclass') nextClass();
      else if (name === 'ask') openTutor();
      else if (name === 'record') { recordView = { pid: players()[0].id }; render(); recordNow()?.ready(recordView.pid).then(() => { if (recordView && !dead) render(); }); }
      else if (name === 'recclose') { recordView = null; render(); }
      else if (name.startsWith('rec:')) { const pid = name.slice(4); recordView = { pid }; render(); recordNow()?.ready(pid).then(() => { if (recordView && !dead) render(); }); }
    }
    function onClick(e) {
      const m = e.target instanceof Element ? e.target.closest('[data-lm-act]') : null;
      if (m && mount.contains(m) && !m.disabled) { makerAct(m.dataset.lmAct); return; }
      const tu = e.target instanceof Element ? e.target.closest('[data-lt-act]') : null;
      if (tu && mount.contains(tu) && !tu.disabled) { tutorAct(tu.dataset.ltAct); return; }
      if (tutorUI) return;
      if (mount.contains(e.target) && gateInput()) return;
      const t = e.target instanceof Element ? e.target.closest('[data-lp-answer],[data-lp-act]') : null;
      if (!t || !mount.contains(t) || t.disabled) return;
      if (t.dataset.lpAnswer != null) answer(t.dataset.lpAnswer);
      else act(t.dataset.lpAct);
    }
    // THE FORMS OVER THE LESSON, BY SWITCH (row 2.851, 2026-12-27): making a lesson, removing one, and Ask. The lesson's own walk
    // knows only the lesson's buttons, so with a form open the light had nowhere to go, no press closed it, and Next moved the
    // lesson on underneath. While one is open the shared walk has the moves, and Back closes it.
    let formWalk = null;
    function syncFormWalk() {
      const open = !!(maker || tutorUI);
      if (open && !formWalk) formWalk = createControlWalk(rootEl, { sections: WALK_SECTIONS, keep: true });
      else if (!open && formWalk) { formWalk.destroy(); formWalk = null; }
    }
    /** One of the four moves, to the open form. False: no form is open. */
    function formMove(verb) {
      if (!formWalk) return false;
      if (verb !== 'back') { formWalk[verb](); return true; }
      const list = rootEl.querySelector('[data-ask-in-place] [data-aip-cancel]');   // a drop-down's list first
      if (list) list.click(); else if (tutorUI) closeTutor(); else closeMaker();
      return true;
    }
    // A switch: next/prev walk the buttons showing (answers, then Back and Next); select presses the lit one.
    const walk = () => [...mount.querySelectorAll('.lp-ask button:not([disabled]), .lp-rec-who button, .lp-nav button:not([disabled])')];
    function moveLit(d) { const n = walk().length; if (!n) return; lit = lit < 0 ? (d > 0 ? 0 : n - 1) : ((lit + d) % n + n) % n; paintLit(); }
    function paintLit() {
      walk().forEach((b, i) => {
        if (i === lit) { b.dataset.lit = ''; try { b.scrollIntoView?.({ block: 'nearest' }); } catch { /* nothing to scroll */ } }
        else delete b.dataset.lit;
      });
    }
    function selectLit() { const b = walk()[lit]; if (b) b.click(); else act(at >= beats.length ? 'again' : 'next'); }

    // =================================================================================================================
    // *** ASK: LIVE LESSONS (2026-12-13, row 2.561, notes IZ 3 and JE 3; lesson_tutor.js argues the pieces). *** "Ask" on
    // the lesson's own buttons pauses it and opens a box over it: type a question, this device's AI answers from the class
    // (said aloud, as the lesson is), a tangent may go on, and "Back to the lesson" carries on from the same part, playing
    // if it was playing. What the AI adds from outside the class is marked. Nothing waits on anybody: "Back to the lesson"
    // is on screen at every step, and a question being answered has Cancel.
    // OFFERED (setting "Ask the AI during a lesson", automatic by default) when this device's AI is the account's Claude,
    // or a local model whose chosen name says it is big enough. Judged WITHOUT reaching for any address: a panel opening
    // never asks an AI anything (a screen with no AI must not try one at every lesson).
    // =================================================================================================================
    let tutorUI = null;          // { question, status, working, wasPaused } while Ask is open
    let tutor = null;
    let tutorAI = null;
    const tutorClient = () => tutorAI || (tutorAI = deviceAI(ctx));
    function tutorOn() {
      const mode = setting('tutor', 'auto');
      if (mode === 'off') return false;
      if (mode === 'on') return true;
      if (ctx.ai) return tutorOffered({ mode, backend: ctx.ai.backend || 'local', model: ctx.ai.settings?.()?.model || '', minB: setting('tutorMinB') });
      let storage = ctx.aiStorage || null;
      if (!storage) { try { storage = globalThis.localStorage || null; } catch { storage = null; } }
      const backend = readAIBackend(storage);
      if (backend === 'claude') return true;
      let model = '';
      try { model = createAI(ctx.aiStorage ? { storage: ctx.aiStorage } : {}).settings?.()?.model || ''; } catch { model = ''; }
      return tutorOffered({ mode, backend, model, minB: setting('tutorMinB') });
    }
    function openTutor() {
      if (!lesson || maker || tutorUI) return;
      const wasPaused = paused;
      if (begun && !paused) pauseLesson();
      tutor = tutor || createTutor({ ai: tutorClient(), lesson: () => lesson, beats: () => beats, at: () => Math.min(at, beats.length - 1),
        name: () => setting('learnerName', '') });
      tutorUI = { question: '', status: '', working: false, wasPaused };
      render();
      mount.querySelector('[data-lt-field="question"]')?.focus?.({ preventScroll: true });
    }
    let tutorSpeech = null;
    function hushTutor() {
      if (tutorSpeech == null) return;
      try { ctx.output?.cancel?.(tutorSpeech); } catch { /* already said */ }
      tutorSpeech = null;
    }
    function closeTutor() {
      if (!tutorUI) return;
      tutor?.cancel();
      hushTutor();
      const resume = !tutorUI.wasPaused;
      tutorUI = null;
      if (resume) playLesson(); else render();
    }
    async function askTutor() {
      if (!tutorUI || tutorUI.working) return;
      const q = String(mount.querySelector('[data-lt-field="question"]')?.value ?? tutorUI.question).trim();
      tutorUI.question = q;
      if (!q) { tutorUI.status = 'Type a question first.'; render(); return; }
      hushTutor();
      // A model on this computer loads on its first question: 68 to 168 s measured on a desktop without a graphics card.
      const first = !(tutor?.history() || []).length && tutorClient().backend !== 'claude';
      tutorUI.working = true; tutorUI.status = first ? 'Asking… The first answer can take a few minutes while the AI on this computer starts.' : 'Asking…';
      render();
      const r = await tutor.ask(q);
      if (dead || !tutorUI) return;
      tutorUI.working = false;
      if (!r.ok) { tutorUI.status = r.cancelled ? 'Canceled.' : r.reason; render(); return; }
      tutorUI.question = ''; tutorUI.status = '';
      render();
      if (!formWalk?.current()) mount.querySelector('[data-lt-field="question"]')?.focus?.({ preventScroll: true });   // asked by switch: the light stays, and the keyboard is not taken
      if (cfg.speak !== false) {
        try { tutorSpeech = speech.say(r.text, { source: 'lesson', data: { readAs: 'lesson' } }).id; } catch (e) { console.error('lesson: say the answer', e); }
      }
    }
    function tutorAct(name) {
      if (name === 'close') closeTutor();
      else if (name === 'ask') askTutor();
      else if (name === 'cancel') { tutor?.cancel(); }
    }
    function renderTutor() {
      const u = tutorUI;
      const cur = beats[Math.min(at, beats.length - 1)];
      const said = (tutor?.history() || []).slice(-4);
      rootEl.innerHTML = `<div class="lp lp-make" data-lp-tutor><div class="lp-make-in">
        <h3>Ask about this class</h3>
        <p class="lp-cite">${esc(lesson.about.title)}${cur?.beat?.say?.text ? `, at: “${esc(String(cur.beat.say.text).slice(0, 140))}${String(cur.beat.say.text).length > 140 ? '…' : ''}”` : ''}</p>
        ${said.map((h) => `<div class="lp-tutor-turn"><p><b>${esc(h.q)}</b></p><p data-lt-answer${h.beyond ? ' data-lt-beyond' : ''}>${esc(h.a)}</p>
          ${h.beyond ? `<p class="lp-cite" data-lt-mark>${esc(BEYOND_LABEL)}</p>` : ''}</div>`).join('')}
        <form class="lp-make-row" data-lt-form><input type="text" data-lt-field="question" maxlength="${QUESTION_MAX}" value="${esc(u.question)}"
          placeholder="Ask anything about it" aria-label="Your question"${u.working ? ' disabled' : ''}>
          <button type="submit"${u.working ? ' disabled' : ''}>Ask</button>
          ${u.working ? '<button type="button" data-lt-act="cancel">Cancel</button>' : ''}</form>
        <p class="lp-cite" data-lt-status role="status">${esc(u.status)}</p>
        <div class="lp-make-row"><button type="button" data-lt-act="close">Back to the lesson</button></div></div></div>`;
    }
    function onTutorSubmit(e) {
      if (!tutorUI || !(e.target instanceof Element) || !e.target.matches('[data-lt-form]')) return;
      e.preventDefault();
      askTutor();
    }

    // =================================================================================================================
    // *** MAKE A NEW LESSON (2026-10-17, row 2.92; lesson_prompt.js). *** Opened from the settings menu ("Make a new
    // lesson..."), over the lesson, in this panel. What it is about, who it is for, how long each class is (or the AI
    // decides), and what else to make; the prompt is drafted as they type. Then either copy it to any AI and paste the
    // reply, or ask the AI on this computer. "Check it and keep it": the reply is read and checked (lesson_file.js); a
    // lesson that can be played is kept on the account (lessons.js MADE_LESSONS_KEY) and starts playing here, with every
    // problem the check found listed. Nothing waits on anybody: Close is on screen at every step, a job has Cancel, and
    // the lesson underneath carries on where it was when it is closed.
    // =================================================================================================================
    const ai = () => aiClient || (aiClient = ctx.ai || createAI());
    const draftOf = (m, onComputer = false) => draftLessonPrompt({ topic: m.topic, learner: m.learner, minutes: m.minutes,
      parts: [...m.parts], onComputer });
    function openMaker(mode = 'make') {
      stopTimer();
      hush();   // (2026-11-28) by its id: a cancel with none stopped nothing, and the lesson talked on under the maker
      maker = mode === 'remove' ? { mode: 'remove' }
        : { mode: 'make', topic: '', learner: '', minutes: 0, parts: new Set(LESSON_PARTS.filter((p) => p.default).map((p) => p.id)),
          reply: '', how: 'pasted', status: '', problems: [], working: false, controller: null, kept: null };
      render();
      mount.querySelector('[data-lm-field="topic"]')?.focus?.({ preventScroll: true });
    }
    function closeMaker() {
      if (maker?.controller) { try { maker.controller.abort(); } catch { /* gone */ } }
      maker = null;
      render();
      enter();
    }
    function renderMaker() {
      if (maker.mode === 'remove') {
        const cur = made.find((x) => x.id === setting('lessonId', ''));
        rootEl.innerHTML = `<div class="lp lp-make" data-lp-maker="remove"><div class="lp-make-in">
          <h3>Remove \u201c${esc(cur?.label || 'this lesson')}\u201d?</h3>
          <p class="lp-cite">It goes from every screen of this account. Its questions leave Trivia, Word Forge and Quiz mix.</p>
          <div class="lp-make-row"><button type="button" data-lm-act="remove-yes">Remove it</button>
          <button type="button" data-lm-act="close">Keep it</button></div></div></div>`;
        return;
      }
      if (maker.kept) {
        const k = maker.kept;
        rootEl.innerHTML = `<div class="lp lp-make" data-lp-maker="kept"><div class="lp-make-in">
          <h3 data-lm-kept>Kept: \u201c${esc(k.label)}\u201d</h3>
          <p class="lp-cite">It is in \u201cWhich lesson\u201d on every screen of this account. Its sources are as the AI gave them: nothing here checked them.</p>
          ${k.problems.length ? `<p><b>The check found ${k.problems.length === 1 ? 'one thing' : `${k.problems.length} things`} it left out or changed:</b></p>
            <ul class="lp-make-problems" data-lm-problems>${k.problems.slice(0, 30).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '<p data-lm-problems>The check found nothing wrong.</p>'}
          <div class="lp-make-row"><button type="button" data-lm-act="close">Play it</button></div></div></div>`;
        return;
      }
      const m = maker;
      rootEl.innerHTML = `<div class="lp lp-make" data-lp-maker="make"><div class="lp-make-in">
        <h3>Make a new lesson</h3>
        <label class="lp-make-f">What is it about?
          <input type="text" data-lm-field="topic" maxlength="${TOPIC_MAX}" value="${esc(m.topic)}" placeholder="for example: right to repair"></label>
        <label class="lp-make-f">Who is it for?
          <input type="text" data-lm-field="learner" maxlength="${LEARNER_MAX}" value="${esc(m.learner)}" placeholder="for example: age 13, or a grown-up"></label>
        <label class="lp-make-f">How long is each class?
          <select data-lm-field="minutes">${CLASS_MINUTES.map((n) => `<option value="${n}"${n === m.minutes ? ' selected' : ''}>${n ? `About ${n} minutes` : 'Let the AI decide'}</option>`).join('')}</select></label>
        <fieldset class="lp-make-parts"><legend>Also make</legend>${LESSON_PARTS.map((p) =>
          `<label><input type="checkbox" data-lm-part="${p.id}"${m.parts.has(p.id) ? ' checked' : ''}> ${esc(p.label)}</label>`).join('')}</fieldset>
        <h4>1. Ask an AI</h4>
        <p class="lp-cite">Copy this to an AI you use (such as claude.ai or ChatGPT), or ask the AI on this computer. The one on this computer cannot look things up, so it writes from what it knows.</p>
        <textarea readonly rows="6" data-walk-skip data-lm-prompt>${esc(draftOf(m))}</textarea>
        <div class="lp-make-row"><button type="button" data-lm-act="copy">Copy the prompt</button>
          <button type="button" data-lm-act="computer"${m.working ? ' disabled' : ''}>Ask the AI on this computer</button>
          ${m.working ? '<button type="button" data-lm-act="cancel">Cancel</button>' : ''}</div>
        <p class="lp-cite" data-lm-status role="status">${esc(m.status)}</p>
        <h4>2. Paste what it wrote</h4>
        <textarea rows="6" data-lm-reply placeholder="Paste the AI's answer here">${esc(m.reply)}</textarea>
        ${m.problems.length ? `<ul class="lp-make-problems" data-lm-problems role="alert">${m.problems.slice(0, 12).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
        <div class="lp-make-row"><button type="button" data-lm-act="keep"${m.working ? ' disabled' : ''}>Check it and keep it</button>
          <button type="button" data-lm-act="close">Close</button></div></div></div>`;
    }
    // Typing changes the prompt in place (never a rebuild, so the field keeps its focus).
    function onMakerInput(e) {
      if (!maker || maker.mode !== 'make') return;
      const t = e.target;
      if (!(t instanceof Element) || !mount.contains(t)) return;
      if (t.matches('[data-lm-field="topic"]')) maker.topic = t.value;
      else if (t.matches('[data-lm-field="learner"]')) maker.learner = t.value;
      else if (t.matches('[data-lm-field="minutes"]')) maker.minutes = Number(t.value) || 0;
      else if (t.matches('[data-lm-part]')) { if (t.checked) maker.parts.add(t.dataset.lmPart); else maker.parts.delete(t.dataset.lmPart); }
      else if (t.matches('[data-lm-reply]')) { maker.reply = t.value; maker.how = 'pasted'; return; }
      else return;
      const box = mount.querySelector('[data-lm-prompt]');
      if (box) box.value = draftOf(maker);
    }
    function setStatus(text) {
      if (!maker) return;
      maker.status = text;
      const s = mount.querySelector('[data-lm-status]');
      if (s) s.textContent = text;
    }
    async function askComputer() {
      const m = maker;
      if (!m || m.working) return;
      if (!String(m.topic).trim()) { setStatus('Say what the lesson is about first.'); mount.querySelector('[data-lm-field="topic"]')?.focus?.(); return; }
      m.working = true;
      m.controller = typeof AbortController === 'function' ? new AbortController() : null;
      m.status = 'Writing the lesson with the AI on this computer\u2026 On a computer without a graphics card this can take several minutes.';
      render();
      let r;
      try {
        r = await ai().chat([{ role: 'user', content: draftOf(m, true) }],
          { json: true, temperature: 0.3, timeoutMs: MAKE_TIMEOUT_MS, contextTokens: 8192, signal: m.controller?.signal });
      } catch (err) { r = { ok: false, reason: String(err?.message || err) }; }
      if (maker !== m) return;                 // closed while it worked
      m.working = false; m.controller = null;
      if (!r || !r.ok) { m.status = r?.cancelled ? 'Stopped.' : `The AI on this computer did not answer: ${r?.reason || 'no reason given'}`; render(); return; }
      m.reply = r.text || ''; m.how = 'computer';
      m.status = `Written${r.model ? ` by ${r.model}` : ''}. Checking it\u2026`;
      render();
      keepReply();
    }
    function keepReply() {
      const m = maker;
      if (!m || m.mode !== 'make') return;
      const box = mount.querySelector('[data-lm-reply]');
      if (box) m.reply = box.value;
      const r = lessonFromReply(m.reply);
      if (!r.lesson) { m.problems = r.problems.length ? r.problems : ['No lesson could be read.']; render(); return; }
      const label = r.lesson.about.title;
      const id = madeLessonId(label, allLessons().map((l) => l.id));
      const item = { id, label, lesson: r.lesson, made: { how: m.how, at: new Date().toISOString(), sourcesChecked: false } };
      made = [...made, item];
      try { madeRow?.set?.({ items: made.map(({ id: i, label: l, lesson: ls, made: md }) => ({ id: i, label: l, lesson: ls, made: md })) }); madeRow?.flush?.(); }
      catch (err) { console.error('lessons: could not keep the lesson', err); }
      m.kept = { label, problems: r.problems };
      try { state?.set?.({ lessonId: id, at: 0 }); } catch { /* memory only */ }
      cfg = { ...cfg, lessonId: id };
      load(); at = 0; picked = null; lit = -1; finished = false;
      routeQuestions();
      render();
    }
    function removeCurrent() {
      const id = setting('lessonId', '');
      made = made.filter((x) => x.id !== id);
      try { madeRow?.set?.({ items: made }); madeRow?.flush?.(); } catch (err) { console.error('lessons: could not remove the lesson', err); }
      try { state?.set?.({ lessonId: BUILTIN_LESSONS[0].id, at: 0 }); } catch { /* memory only */ }
      cfg = { ...cfg, lessonId: BUILTIN_LESSONS[0].id };
      load(); at = 0;
      routeQuestions();
      closeMaker();
    }
    function makerAct(name) {
      if (name === 'close') closeMaker();
      else if (name === 'keep') keepReply();
      else if (name === 'computer') askComputer();
      else if (name === 'cancel') { try { maker?.controller?.abort(); } catch { /* gone */ } }
      else if (name === 'remove-yes') removeCurrent();
      else if (name === 'copy') {
        const text = draftOf(maker);
        const box = mount.querySelector('[data-lm-prompt]');
        const fallback = () => { try { box?.focus(); box?.select(); } catch { /* nothing to select */ } setStatus('Selected: press Ctrl+C (or \u2318C) to copy it.'); };
        try {
          const p = navigator.clipboard?.writeText?.(text);
          if (p && typeof p.then === 'function') p.then(() => setStatus('Copied. Paste it into your AI, then paste its answer below.'), fallback);
          else fallback();
        } catch { fallback(); }
      }
    }
    // A made lesson, read from the account's row; the lesson playing reloads if it was one and it changed.
    function readMade() {
      const next = madeLessonsFrom(madeRow?.get?.());
      const changed = JSON.stringify(next.map((x) => x.id)) !== JSON.stringify(made.map((x) => x.id));
      made = next;
      if (!changed) return;
      const id = setting('lessonId', BUILTIN_LESSONS[0].id);
      if (!maker && (made.some((x) => x.id === id) || !allLessons().some((x) => x.id === id) || lesson?.about.title !== (allLessons().find((x) => x.id === id)?.lesson?.about?.title))) {
        load(); render(); stopTimer(); enter();
      }
      routeQuestions();
    }

    function apply(s) {
      const was = { ...cfg };
      cfg = { ...(s || {}) };
      // Compared as what is IN FORCE, the default filled in (2026-10-24, Mike: "I changed lessons in the settings menu,
      // but the lesson that is playing didn't change."). It used to compare the raw values and skip a change FROM
      // nothing, so a panel still on the default lesson - nothing saved yet - ignored the first choice made for it, and
      // a saved lesson arriving after the panel opened was never opened either.
      const lessonOf = (v) => v.lessonId || BUILTIN_LESSONS[0].id;
      if ((was.questionsTo || 'both') !== (cfg.questionsTo || 'both')) routeQuestions();
      if (lessonOf(was) !== lessonOf(cfg)) {
        // Another course starts at its first class, not at the number the last one had reached.
        if (String(cfg.lessonId || '').startsWith(COURSE_PREFIX) && cfg.classN != null && cfg.classN !== 1) {
          cfg = { ...cfg, classN: 1 };
          try { state?.set?.({ classN: 1 }); } catch { /* memory only */ }
        }
        load(); if (maker) return; go(0); return;
      }
      // Another class of the course (CK 3): from its start.
      if (Number(was.classN || 1) !== Number(cfg.classN || 1)) { load(); if (maker) return; go(0); return; }
      // The other side on or off, or the learner's name: the class's beats change; it carries on where it is.
      if ((was.otherSide || 'auto') !== (cfg.otherSide || 'auto') || (was.learnerName || '') !== (cfg.learnerName || '')) { const keep = at; load(); at = Math.min(keep, beats.length); stopTimer(); render(); enter(); return; }
      // (2026-12-13) When the questions come: the beats change, so the class starts again (a place in the old order means
      // nothing in the new one).
      if ((was.questions || 'during') !== (cfg.questions || 'during')) { load(); if (maker) return; go(0); return; }
      if (was.form !== cfg.form || was.look !== cfg.look || (was.pressable || 'yes') !== (cfg.pressable || 'yes')) { stopTimer(); render(); enter(); return; }
      // Ask turned on or off, or its size line moved: the buttons change; nothing said again.
      if ((was.tutor || 'auto') !== (cfg.tutor || 'auto') || was.tutorMinB !== cfg.tutorMinB) render();
      // (2026-12-13) Who is taking it, or keeping the record: whose turn and the buttons change; each new player's record loads.
      if (JSON.stringify(was.players ?? '') !== JSON.stringify(cfg.players ?? '') || (was.keepRecord || 'yes') !== (cfg.keepRecord || 'yes')) {
        if (keeping()) for (const p of players()) { try { recordNow()?.ready(p.id); } catch { /* panel only */ } }
        render();
      }
    }

    const bar = createMarkedButtons(ctx, { picked: true, moves: ['lesson/next', 'lesson/prev', 'lesson/select'], onCarry: () => refit() });      // more room, or less
    return {
      ...bar.impl,
      __probe: () => ({ at, step, shrink, total: beats.length, form: form(), look: look(), picked, said: lastSaid, paused, begun, waiting: after.pending(), problems: problems.slice(), title: lesson?.about.title || '',
        unchecked, made: made.map((x) => x.id), files: fileLessons.map((x) => x.id), maker: maker ? (maker.kept ? 'kept' : maker.mode) : null,
        tutor: tutorUI ? { working: tutorUI.working, status: tutorUI.status, turns: tutor?.history() || [] } : null, askOffered: tutorOn() }),
      init() {
        ensureCss(mount.ownerDocument || document);
        ensureQuizStyle(mount.ownerDocument || document);   // the after-answer screen's own look (an ask, above)
        ensureStartStyle(mount.ownerDocument || document);  // the Start button (WHEN IT OPENS)
        mount.innerHTML = '<div class="lp-root mod-box" style="height:100%" data-lesson-player></div>';
        rootEl = mount.querySelector('[data-lesson-player]');
        mount.addEventListener('click', onClick);
        offAsk = listenForAsk(mount, ctx, 'lesson_player');
        mount.addEventListener('input', onMakerInput);
        mount.addEventListener('change', onMakerInput);
        mount.addEventListener('submit', onTutorSubmit);
        cfg = { ...(state?.get?.() || {}) };
        bar.attach(rootEl);
        bar.set(cfg);
        if (typeof ctx.makeState === 'function') {
          // The person's own voice (the profile's settings row, as sprint.js reads it), for the second voice.
          try { prefRow = ctx.makeState('settings'); Promise.resolve(prefRow?.load?.()).catch(() => {}); } catch { prefRow = null; }
          try {
            madeRow = ctx.makeState(MADE_LESSONS_KEY);
            made = madeLessonsFrom(madeRow?.get?.());
            madeRow?.subscribe?.(() => { if (!dead) readMade(); });
            Promise.resolve(madeRow?.load?.()).catch(() => {}).then(() => { if (!dead) { madeRow?.startPolling?.(); readMade(); } });
          } catch { madeRow = null; }
        }
        load();
        // The person's own lesson files (lessons_folder.js): looked for once, never prompting; a lesson chosen from there
        // opens when they are in. `ctx.readLessonFolder` lets a suite hand in its own folder.
        Promise.resolve().then(() => (ctx.readLessonFolder || readLessonFolder)()).catch(() => null).then((r) => {
          if (dead) return;
          fileLessons = Array.isArray(r?.lessons) ? r.lessons : [];
          folderRead = true;
          if (isFileLessonId(setting('lessonId', '')) && !maker) { load(); stopTimer(); render(); enter(); }
        });
        state?.subscribe?.((s) => { if (!dead) { bar.set(s); apply(s); } });
        // The bar's and a switch's verbs (actions.js MODULE_VERBS lesson_player). In Watch nothing waits to be pressed,
        // so next / prev move a part on or back; in Slides they walk the buttons, and select presses the lit one.
        // (row 2.113: Watch has buttons now too - answers, Back, Repeat, Next - so next / prev walk them in both forms.)
        bus?.subscribe?.('lesson/next', () => { if (!formMove('next') && !gateInput()) moveLit(1); });
        bus?.subscribe?.('lesson/prev', () => { if (!formMove('prev') && !gateInput()) moveLit(-1); });
        bus?.subscribe?.('lesson/select', () => { if (!formMove('select') && !gateInput()) selectLit(); });
        bus?.subscribe?.('lesson/back', () => { if (!formMove('back') && !gateInput()) backward(); });
        // A Lineup's turn (modules/director.js makeTurnAdapter, row 2.108): paused while it is not this module's turn,
        // played when it is. Where it got to is kept, so the next turn carries on.
        // And the transport bar's Pause / Play (actions.js MODULE_VERBS lessons pause / play, row 2.113).
        bus?.subscribe?.('lessons/pause', () => pauseLesson());
        bus?.subscribe?.('lessons/play', () => playLesson());
        startOrWait(ctx, { decide: () => lessonStartsByItself(cfg, { alone: panelAlone(ctx) }), waiting: () => !dead && !begun,
          start: (late) => { if (late) begin(); else begun = true; } });
        report(begun);
        spend();
        render();
        enter();
        if (at >= beats.length) finished = true;   // it opened at the end: told already, when it got there
        // (2026-12-13) Each player's record loads now, so an answer is added to what is kept, not to an empty copy.
        if (keeping()) for (const p of players()) { try { recordNow()?.ready(p.id); } catch { /* kept for the panel only */ } }
        // The transcript quiz's approved questions ride along (lessons.js routedLessonQuestions): read its review log,
        // route once it is in, and again whenever its approved pool changes.
        if (typeof ctx.makeEvents === 'function') {
          try {
            tlog = ctx.makeEvents(TRANSCRIPT_STREAM, { limit: 1000, pollMs: 15000 });
            tlog.subscribe?.(() => { if (!dead && JSON.stringify(transcriptPool(tlog.get?.()?.events || [])) !== routedPool) routeQuestions(); });
            Promise.resolve(tlog.load?.()).catch(() => {}).then(() => { if (!dead) { tlog.startPolling?.(); routeQuestions(); } });
          } catch { tlog = null; routeQuestions(); }
        } else routeQuestions();
      },
      onShow() { spend(); if (unsized) { refit(); if (step === 'teach') return; } if (!paused && timer == null && !after.pending()) enter(); },
      // "Which lesson" offers the account's own lessons too (board.js's pattern: what only the mounted panel knows).
      settingsChoices: () => ({ lessonId: allLessons().map((l) => ({ value: l.id,
        label: l.made ? `${l.label} (made)` : l.file ? `${l.label} (your Lessons folder)`
          : l.course ? `${l.label} (a course: ${l.course.classes.length}${l.course.total > l.course.classes.length ? ` of ${l.course.total}` : ''} classes)` : l.label })),
        // The course's own classes (CK 3), when a course is chosen.
        ...(entryNow()?.course ? { classN: entryNow().course.classes.map((c) => ({ value: c.n, label: `${c.n}. ${c.title}` })) } : {}),
        // The second voice: higher, lower, or any voice this browser has (row 2.111).
        secondVoice: [{ value: 'higher', label: 'Your voice, higher' }, { value: 'lower', label: 'Your voice, lower' },
          ...(() => { try { return (globalThis.speechSynthesis?.getVoices?.() || []).map((v) => ({ value: `uri:${v.voiceURI}`, label: v.name })); } catch { return []; } })()] }),
      // The maker, from the one menu (row 2.95). `closesMenu`: it opens over the lesson.
      menuItems: () => {
        const cur = made.find((x) => x.id === setting('lessonId', ''));
        return [
          { kind: 'item', id: 'lesson-make', label: 'Make a new lesson…', closesMenu: true,
            hint: 'drafts what to ask an AI, then keeps what it writes', run: () => openMaker('make') },
          ...(cur ? [{ kind: 'item', id: 'lesson-remove', label: 'Remove this lesson…', closesMenu: true,
            hint: `“${cur.label}”, made on this account`, run: () => openMaker('remove') }] : []),
        ];
      },
      onHide() { stopTimer(); spend(false); if (lesson) keepAt(); try { state?.flush?.(); } catch { /* nothing to do */ } },
      onResize() { refit(); },
      destroy() {
        dead = true;
        bar.destroy();
        stopTimer();
        try { speech.destroy(); } catch { /* gone */ }
        mount.removeEventListener('click', onClick);
        formWalk?.destroy(); formWalk = null;
        offAsk();
        mount.removeEventListener('input', onMakerInput);
        mount.removeEventListener('change', onMakerInput);
        mount.removeEventListener('submit', onTutorSubmit);
        tutor?.cancel();
        hushTutor();
        if (maker?.controller) { try { maker.controller.abort(); } catch { /* gone */ } }
        try { madeRow?.destroy?.(); } catch { /* gone */ }
        try { prefRow?.destroy?.(); } catch { /* gone */ }
        // (2026-11-28) The line being said stops with it, by its id: output.js cancels nothing without one, so a lesson
        // closed mid-sentence used to go on saying it.
        hush();
        for (const r of rows) { try { r.destroy?.(); } catch { /* gone */ } }
        try { unlocks?.destroy?.(); } catch { /* gone */ }
        try { ledger?.destroy?.(); } catch { /* gone */ }
        try { tlog?.destroy?.(); } catch { /* gone */ }
        try { record?.destroy?.(); } catch { /* gone */ }
        report(false);
      },
    };
}

const MANIFEST = { title: 'Lessons', core: 'new', dependsOn: 'local', importance: 'optional',
  description: 'A lesson to watch, step through as slides, or read: Numbers 0 to 9 to begin with.', settings: SETTINGS,
  voice: START_VOICE };   // "start" said aloud presses its play (WHEN IT OPENS)
registerModule({ type: 'lessons', ...MANIFEST }, lessonsModule);
// Its type for its first day (2026-10-17): kept so a panel placed then still opens. Unlisted (modules_catalog.js).
registerModule({ type: 'lesson_player', ...MANIFEST }, lessonsModule);
