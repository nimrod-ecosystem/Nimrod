// response_tree.js — THE RESPONSE TREE, first version: kinds of answer, each with a few things to say (rows 2.17, 2.344,
// 2.345; ideas register 244).
//
// The tree was planned for the AAC boards and the assistants (agree, disagree, trivia, joke, idea, question, correction,
// make your own) and was never built: change list row 2.17, checked 2026-11-28, still nothing of it in web/client. Its
// first user is the answer ball (modules/ask_ball.js, row 2.344); the boards read the same file later. Pure data and pure
// functions: no DOM, no bus.
//
// *** SAVED OPTIONS AT EVERY PLACE (Mike's ruling, row 2.345): "save custom options for places on the trees and have a way
// to switch between your saves and the AI suggestion." *** A place is a branch's id. What is said there comes from the
// person's saves, the suggested ones, or both, by a SOURCE choice (SOURCES, below). Until an AI is connected, "suggested"
// is this file's own defaults; an AI's suggestions join them through `suggested` when one is.
//
// THE WORDING IS OUR OWN. A famous toy's twenty answers are its maker's list, and its name is a trademark; none of them is
// used here (argued in Code's answers of 2026-11-28, HA).

/** The branches, in the order a person meets them. `fun`: offered only when fun answers are on. */
export const BRANCHES = Object.freeze([
  Object.freeze({ id: 'agree', label: 'Yes', fun: false, options: Object.freeze([
    'Yes.', 'I think so.', 'Definitely.', 'Looks good to me.', 'Go for it.']) }),
  Object.freeze({ id: 'disagree', label: 'No', fun: false, options: Object.freeze([
    'No.', 'I don’t think so.', 'Not this time.', 'Unlikely.', 'Better not.']) }),
  Object.freeze({ id: 'maybe', label: 'Maybe', fun: false, options: Object.freeze([
    'Maybe.', 'Could be.', 'Hard to say.', 'Fifty-fifty.', 'Possibly.']) }),
  Object.freeze({ id: 'later', label: 'Not sure yet', fun: false, options: Object.freeze([
    'Not sure yet. Try once more.', 'Give me a minute.', 'Too foggy to tell.']) }),
  Object.freeze({ id: 'question', label: 'A question back', fun: false, options: Object.freeze([
    'What do you think?', 'Why do you ask?', 'What would make it a yes?']) }),
  Object.freeze({ id: 'joke', label: 'A joke', fun: true, options: Object.freeze([
    'Only if the cat agrees.', 'Ask me after a snack.', 'The ball is thinking about lunch.']) }),
  Object.freeze({ id: 'sarcasm', label: 'Sarcasm', fun: true, options: Object.freeze([
    'Oh, absolutely. Sure.', 'What could possibly go wrong?', 'Yeah, right.']) }),
]);
export const BRANCH_IDS = Object.freeze(BRANCHES.map((b) => b.id));
export const branchOf = (id) => BRANCHES.find((b) => b.id === id) || null;

/**
 * Where a place's words come from. Default "mine first, the suggested ones when I have none", ARGUED: FOR, a person's own
 * words outrank a machine's guess, and a place with no saves never goes blank. AGAINST: somebody who saved one option
 * hears only that one, every time; "both" is for them.
 */
export const SOURCES = Object.freeze(['mine-first', 'mine', 'suggested', 'both']);
export const SOURCE_DEFAULT = 'mine-first';
/** The same choice as a settings row's options, in the same words wherever it is asked (ask_ball.js, reply_words.js). */
export const SOURCE_OPTIONS = Object.freeze([['mine-first', 'Mine first, the suggested ones when I have none'], ['mine', 'Only mine'],
  ['suggested', 'Only the suggested ones'], ['both', 'Mine and the suggested ones together']].map(([value, label]) => Object.freeze({ value, label })));

/**
 * How often a branch is picked, as a weight. Mike: "The weights would live in the background and advanced settings." So
 * the menu offers four words, not numbers: Never 0, Less 1, Normal 2, More 4 (More is twice Normal, Less half of it).
 */
export const HOW_OFTEN = Object.freeze([
  Object.freeze({ value: 0, label: 'Never' }), Object.freeze({ value: 1, label: 'Less often' }),
  Object.freeze({ value: 2, label: 'Normal' }), Object.freeze({ value: 4, label: 'More often' }),
]);
export const WEIGHT_DEFAULT = 2;
const WEIGHTS = HOW_OFTEN.map((o) => o.value);
export const weightOf = (v) => (WEIGHTS.includes(Number(v)) ? Number(v) : WEIGHT_DEFAULT);

/** A person's saved options from a settings row's text: one per line, or separated by "|". Trimmed, empties dropped. PURE. */
export function savedFrom(text) {
  if (Array.isArray(text)) return text.map((s) => String(s ?? '').trim()).filter(Boolean).slice(0, 50);
  return String(text ?? '').split(/\r?\n|\|/).map((s) => s.trim()).filter(Boolean).slice(0, 50);
}

/**
 * The words at one place. `saved`: the person's (array or text); `suggested`: extra suggestions (an AI's, when one is
 * connected) added to the branch's own. PURE.
 */
export function optionsAt(id, { source = SOURCE_DEFAULT, saved = [], suggested = [] } = {}) {
  const b = branchOf(id);
  const mine = savedFrom(saved);
  const theirs = [...(b ? b.options : []), ...savedFrom(suggested)];
  const s = SOURCES.includes(source) ? source : SOURCE_DEFAULT;
  if (s === 'mine') return mine;
  if (s === 'suggested') return theirs;
  if (s === 'both') return [...mine, ...theirs.filter((t) => !mine.includes(t))];
  return mine.length ? mine : theirs;
}

// ---- SOMEBODY SAID THIS, SO HERE ARE THINGS TO SAY BACK (row 2.899) ----
// Mike, 2026-12-29: "if this person says that, here's some things you might say back to them", "something you would have in the messaging app".
// Messages use it (chat.js), and the communication boards can. NO AI, AND NOTHING LEAVES THE DEVICE: a short list of ways people open a sentence, read
// from the top, the first that fits. When none fits, the everyday ones do. An AI's own ideas would join through `suggested`, as they do in optionsAt.
// AGAINST a list: it knows English only, and it takes "Can you believe it?" for a question. What it offers is a button and never an answer sent.
const line = (id, ...say) => ({ id, say });
const CUES = [
  [/\b(i )?love (you|u|ya)\b/, 'love', () => [line('love', 'Love you too'), line('thanks', 'Thank you'), line('greeting', 'Thinking of you')]],
  [/^(good ?bye|bye|see (you|ya)|good ?night|talk (to you )?(soon|later)|take care)\b/, 'bye', () => [line('bye', 'Bye!', 'Good night'), line('later', 'Talk soon'), line('thanks', 'Thanks for writing')]],
  [/\bhow (are|r) (you|u|things)\b|\bhow('s| is) (it going|everything)\b|\bhow (was|is) your day\b|\bhow('re| are) you (doing|feeling)\b/,
    'how', () => [line('agree', 'I’m doing well'), line('maybe', 'So-so'), line('disagree', 'Not my best day'), line('question', 'How are you?')]],
  [/\b(sorry|apologi[sz]e)\b/, 'sorry', () => [line('agree', 'That’s okay'), line('question', 'What happened?'), line('thanks', 'Thank you for saying so')]],
  [/\b(thank you|thanks|thank u|thx)\b/, 'thanks', () => [line('agree', 'You’re welcome'), line('greeting', 'Any time'), line('later', 'Talk soon')]],
  [/\b(happy (birthday|new year|holidays|thanksgiving|easter|hanukkah|anniversary)|merry christmas|congrat\w*)\b/, 'happy', () => [line('thanks', 'Thank you!'), line('agree', 'You too!'), line('question', 'How are you celebrating?')]],
];
// Hard news, read only when nothing was asked ("Are you sick?" is a question first). A cheerful button under it would hurt (found in a browser, 2026-12-29).
const HARD = /\b(rough|bad|hard|awful|terrible|horrible|tough|worst) (day|night|week|month|year|time|news)\b|\b(sad|died|passed away|funeral|in the hospital|crying|heartbroken|lonely|miserable|scared|worried|hurts?|sick|miss (him|her|them)|not (doing|feeling) (so |very |too )?(well|good|great))\b/;
const HARD_REPLIES = () => [line('agree', 'I’m sorry to hear that'), line('question', 'Do you want to talk about it?'), line('love', 'Thinking of you'), line('later', 'I’m here')];
const ASKS = /^(do|does|did|is|are|am|was|were|will|would|can|could|should|shall|have|has|had|want|wanna|may|might)\b/;
const WH = [[/^(when|what time)\b/, 'when', ['Soon', 'Later today', 'Tomorrow']], [/^where\b/, 'where', ['Here', 'At home', 'Come and see']], [/^(who|whose)\b/, 'who', ['Me', 'Somebody you know', 'Guess!']],
  [/^why\b/, 'why', ['Just because', 'Long story', 'I’ll tell you later']], [/^(what|which|how)\b/, 'what', ['Good question', 'Let me think', 'I’ll tell you later']]];
const EVERYDAY = [line('question', 'Tell me more'), line('agree', 'Okay'), line('thanks', 'Thank you'), line('later', 'Talk soon')];
// "Tea or coffee?" is answered with either one. Up to three words on a side, so a long sentence with an "or" in it is not cut in a strange place.
const EITHER = /(?:^|.*?\b(?:want|like|prefer|have|for|some|a|the|be|it|is)\s+|^(?:do|is|are|should)\b.*?\s)?((?:[\w'-]+\s){0,2}[\w'-]+),?\s+or\s+((?:[\w'-]+\s){0,2}[\w'-]+)\?*$/;
const up = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * THE PLACES A PERSON CAN KEEP WORDS OF THEIR OWN (row 2.345: "save custom options for places on the trees"), one for each kind of thing that gets said to
 * them. A yes or no question uses the tree's own four. The rest are named for what was SAID and not for the answer: "Yes" and "You're welcome" are both
 * agreeing, and somebody who keeps "Yep" for one does not mean it for the other. `label` is what a settings page can call it.
 */
export const REPLY_PLACES = Object.freeze([['agree', 'Saying yes'], ['disagree', 'Saying no'], ['maybe', 'Saying maybe'], ['question', 'Asking back'],
  ['either', 'When it is this or that'], ['hello', 'When somebody says hello'], ['how', 'When somebody asks how you are'], ['thanks', 'When somebody thanks you'],
  ['love', 'When somebody says they love you'], ['sorry', 'When somebody says sorry'], ['happy', 'When somebody wishes you well'], ['hard', 'When somebody has hard news'],
  ['bye', 'When somebody says goodbye'], ['when', 'When somebody asks when'], ['where', 'When somebody asks where'], ['who', 'When somebody asks who'],
  ['why', 'When somebody asks why'], ['what', 'When somebody asks what or how'], ['everyday', 'Anything else']].map(([id, label]) => Object.freeze({ id, label })));

/**
 * Things that might be said back to `said`: [{ branch, place, text }], `most` of them, no two alike. `saved`: { thanks: [words] }, a person's own for a place
 * in REPLY_PLACES (a list, or text as savedFrom reads it), with `source` as in optionsAt: 'mine-first' shows only theirs where they have some, 'both' theirs and
 * then ours, 'suggested' ours, and 'mine' theirs alone, which can be nothing. PURE. Four, because each is one more stop for one switch.
 */
export function repliesTo(said, { most = 4, saved = {}, source = SOURCE_DEFAULT } = {}) {
  const all = String(said || '').toLowerCase().replace(/’/g, "'").replace(/:\w+:/g, ' ').replace(/\s+/g, ' ').trim();
  // The last question in a message is the thing being asked. Without one, the whole message is read.
  const asked = (all.match(/[^.!?]*\?/g) || []).at(-1)?.trim() || '', first = asked || all;
  const mineAt = (place) => savedFrom(saved?.[place]), onlyMine = source === 'mine';
  const at = (place, lines) => optionsAt(place, { source, saved: mineAt(place), suggested: lines.map((l) => l.say[0]) })
    .map((text) => ({ branch: lines.find((l) => l.say[0] === text)?.id || place, place, text }));
  const yesNo = (place) => optionsAt(place, { source, saved: mineAt(place) }).slice(0, 1).map((text) => ({ branch: place, place, text }));
  const cue = (words) => { const c = CUES.find(([re]) => re.test(words)); return c ? [c[1], c[2]()] : null; };
  // What kind of thing was said, and our words for it. `lead`: what was offered in the message itself, which comes before anybody's own words.
  let kind = !asked && HARD.test(all) ? ['hard', HARD_REPLIES()] : cue(first), lead = [], out = null, m;
  if (!kind && asked && !WH.some(([re]) => re.test(asked)) && (m = EITHER.exec(asked))) {
    kind = ['either', [line('maybe', 'Either one'), line('disagree', 'Neither, thanks')]];
    if (!onlyMine) lead = [m[1], m[2]].map((w) => ({ branch: 'agree', place: 'either', text: up(w) }));
  }
  if (!kind && asked) { const w = WH.find(([re]) => re.test(asked)); if (w) kind = [w[1], [...w[2].map((x) => line('later', x)), line('disagree', 'I don’t know')]]; }
  if (!kind && (asked || ASKS.test(all))) out = ['agree', 'disagree', 'maybe', 'question'].flatMap(yesNo);
  if (!kind && !out) kind = cue(all);
  if (!kind && !out && /^(hi|hello|hey|good (morning|afternoon|evening))\b/.test(all)) kind = ['hello', [line('greeting', 'Hello!'), line('question', 'How are you?'), line('agree', 'Good to hear from you'), line('later', 'Talk soon')]];
  if (kind) out = [...lead, ...at(...kind)];
  // Filled up with the everyday ones, unless this place has the person's own and they asked for those.
  const theirs = kind && !onlyMine && source !== 'both' && source !== 'suggested' && mineAt(kind[0]).length > 0;
  if (!out?.length || !theirs) out = [...(out || []), ...at('everyday', EVERYDAY)];
  const got = [], seen = new Set();
  for (const r of out) {
    if (got.length >= most) break;
    if (!seen.has(r.text.toLowerCase())) { seen.add(r.text.toLowerCase()); got.push(r); }
  }
  return got;
}

/**
 * Pick a branch by weight, then one of its options. `weights`: { id: n }; `allowed`: the ids that may be picked (others
 * weigh 0); `rand`: () => [0, 1). Returns { branch, text } or null when nothing may be picked. PURE (given rand).
 * A branch with no words at all (only "mine" and nothing saved) is skipped rather than answering with silence.
 */
export function pickAnswer({ weights = {}, allowed = BRANCH_IDS, rand = Math.random, optionsFor = (id) => optionsAt(id) } = {}) {
  const pool = [];
  for (const id of BRANCH_IDS) {
    if (!allowed.includes(id)) continue;
    const w = weightOf(weights[id]);
    const opts = optionsFor(id) || [];
    if (w > 0 && opts.length) pool.push({ id, w, opts });
  }
  const total = pool.reduce((n, p) => n + p.w, 0);
  if (!total) return null;
  let r = Math.min(Math.max(Number(rand()) || 0, 0), 0.999999999) * total;
  let hit = pool[pool.length - 1];
  for (const p of pool) { if (r < p.w) { hit = p; break; } r -= p.w; }
  const i = Math.min(hit.opts.length - 1, Math.floor((Math.min(Math.max(Number(rand()) || 0, 0), 0.999999999)) * hit.opts.length));
  return { branch: hit.id, text: hit.opts[i] };
}
