// lesson_tutor.js - LIVE LESSONS: ask the AI about the class you are in (chat's notes IZ 3 and JE 3, rows 2.530, 2.561).
//
// Mike, 2026-12-12: he wants to take the Consciousness course on Nimrod, a theme behind it, with an AI teaching live.
// This is the first slice: during a lesson a person can stop and ASK. This device's AI (nimrod_ai.js: the local model,
// or the account's Claude through the server) answers FROM THE CLASS ITSELF, follows a tangent if asked, and the person
// goes back to the lesson where it paused. Pure pieces, no page: lesson_player.js draws it; dev/lesson_tutor_test.html
// checks it with a fake AI.
//
// *** WHAT THE AI SAYS THAT IS NOT IN THE CHECKED LESSON IS MARKED. *** The lessons are checked (fact_check, the answer
// check); an AI's live answer is not. So every reply ends with a line saying where it came from, `FROM: lesson` or
// `FROM: beyond`, and a reply that is "beyond", OR SAYS NEITHER, shows "Not in the checked lesson". Argued: FOR trusting
// a missing line as "lesson": fewer marks on a good answer. AGAINST (chosen): an unmarked guess would look checked, and
// the mark costs one line of text.
//
// *** ONLY OFFERED WHEN THIS DEVICE'S AI IS STRONG ENOUGH (IZ 3: "say how you would judge that"). *** Judged by what can
// be known without asking the AI anything: the account's Claude counts as strong; a local model by its size in the name
// (ai.js modelSize, "qwen2.5:7b" = 7). A model whose size cannot be read is not offered under "automatic" (it may be a
// 1B model). MIN_TUTOR_B = 7, argued from a trial on this desktop (2026-12-13, Consciousness class 1, three questions
// each, CPU only): qwen2.5:3b's first answer got the class wrong ("being awake can happen while you're asleep") and left
// out the FROM line; qwen2.5:7b's three answers held to the class and were right. One trial, so a setting ("Ask the AI
// during a lesson": automatic / on / off, and the size, advanced) lets a person with a good small model turn it on.
// The same trial: the first answer took 68 s (3b) and 168 s (7b) while the model loaded on a CPU; later ones 5 to 8 s.
//
// HOW MUCH OF THE CLASS GOES WITH A QUESTION: the class from its start to a little past where the person is, cut from
// the front to CONTEXT_CHARS (6000, about 1500 words). Argued: a local model's window is often 2048-4096 tokens and the
// question and answer need room; the part just said matters most. Upcoming questions' answers are never sent, so the
// AI cannot give one away.

import { modelSize } from './ai.js';

export const TUTOR_MODES = Object.freeze(['auto', 'on', 'off']);
export const MIN_TUTOR_B = 7;
export const TUTOR_SIZES = Object.freeze([3, 7, 14, 30]);
export const CONTEXT_CHARS = 6000;
export const AHEAD_BEATS = 2;          // how far past the current part the AI may see (the words, never a question's answer)
export const QUESTION_MAX = 500;
export const REPLY_TOKENS = 350;       // a reply that is read aloud: a short paragraph
export const KEEP_TURNS = 6;           // earlier questions and answers sent along (a tangent can go on)
export const BEYOND_LABEL = 'Not in the checked lesson';

export const TUTOR_SETTINGS = Object.freeze([
  { key: 'tutor', label: 'Ask the AI during a lesson', kind: 'choice', default: 'auto', level: 'standard',
    note: 'An "Ask" button: the lesson pauses, this device’s AI answers from the class, and anything it adds from outside the class is marked.',
    options: [{ value: 'auto', label: 'When this device’s AI is strong enough' }, { value: 'on', label: 'On, with any AI' },
      { value: 'off', label: 'Off' }] },
  { key: 'tutorMinB', label: 'A local AI counts as strong enough from', kind: 'choice', default: MIN_TUTOR_B, level: 'advanced',
    appliesWhen: (v) => (v?.tutor || 'auto') === 'auto',
    options: TUTOR_SIZES.map((n) => ({ value: n, label: `${n} billion parameters` })) },
]);

/** Whether to offer Ask: the setting, then (automatic) the AI. `ai` is nimrod_ai/ai.js's client, `model` its model id. */
export function tutorOffered({ mode = 'auto', backend = 'local', model = '', minB = MIN_TUTOR_B } = {}) {
  if (mode === 'off') return false;
  if (mode === 'on') return true;
  if (backend === 'claude') return true;
  const b = modelSize(String(model || ''));
  return Number.isFinite(b) && b > 0 && b >= (Number(minB) || MIN_TUTOR_B);
}

const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

/** One part, as the AI reads it: what was said; a question as asked (its answer only once it is behind the person). */
export function beatText(beat, { past = false } = {}) {
  if (!beat) return '';
  const out = [];
  if (beat.say?.text) out.push(`${beat.say.who ? `${String(beat.say.who).toUpperCase()}: ` : ''}${clean(beat.say.text)}`);
  if (beat.ask?.question) {
    out.push(`QUESTION: ${clean(beat.ask.question)}`);
    if (past && beat.ask.answer != null) out.push(`ANSWER: ${clean(beat.ask.answer)}${beat.ask.why ? `. ${clean(beat.ask.why)}` : ''}`);
  }
  return out.join('\n');
}

/** The class as the AI sees it: start to `at + AHEAD_BEATS`, cut from the front to `chars`. */
export function classText(beats = [], at = 0, { chars = CONTEXT_CHARS, ahead = AHEAD_BEATS } = {}) {
  const end = Math.min(beats.length, Math.max(0, at) + 1 + ahead);
  const parts = [];
  for (let i = 0; i < end; i++) {
    const t = beatText(beats[i]?.beat || beats[i], { past: i < at });
    if (t) parts.push(`[part ${i + 1}${i === at ? ', where the learner is now' : ''}]\n${t}`);
  }
  let s = parts.join('\n\n');
  if (s.length > chars) s = `(earlier parts left out)\n${s.slice(s.length - chars)}`;
  return s;
}

/** The messages for one question. `history`: [{ q, a }] earlier in this pause or lesson. */
export function tutorMessages({ title = '', beats = [], at = 0, question = '', history = [], name = '', chars = CONTEXT_CHARS } = {}) {
  const who = clean(name) ? `The learner's name is ${clean(name)}.` : '';
  const system = [
    `You are a patient teacher. The learner is taking a class called "${clean(title)}" and has paused it to ask you something.`,
    who,
    'Answer from the class text below where you can. You may follow a tangent the learner asks about, then point back to the class.',
    'Keep it short: at most four sentences, plain words, no lists, no markdown. It will be read aloud.',
    'Do not give away the answer to a question the class has not reached yet.',
    'End your reply with one last line, exactly "FROM: lesson" if everything you said is in the class text,',
    'or "FROM: beyond" if any of it comes from outside the class text.',
    '',
    'THE CLASS SO FAR:',
    classText(beats, at, { chars }),
  ].filter((l) => l !== null).join('\n');
  const msgs = [{ role: 'system', content: system }];
  for (const h of (Array.isArray(history) ? history : []).slice(-KEEP_TURNS)) {
    if (!h || !h.q) continue;
    msgs.push({ role: 'user', content: clean(h.q).slice(0, QUESTION_MAX) });
    if (h.a) msgs.push({ role: 'assistant', content: `${clean(h.a)}\nFROM: ${h.beyond ? 'beyond' : 'lesson'}` });
  }
  msgs.push({ role: 'user', content: clean(question).slice(0, QUESTION_MAX) });
  return msgs;
}

/** The reply, read: { text, beyond }. A reply that does not say where it came from counts as beyond. */
// (Measured 2026-12-13: qwen2.5:7b often puts the line at the end of its last sentence, "...a sound. FROM: lesson", and
// once wrote both. So every marker is found wherever it is and taken out of what is shown and said; any "beyond" marks
// it; none marks it.)
const FROM_RE = /\**\s*FROM\s*:\s*\**\s*(lesson|beyond)\b\**/gi;
export function readReply(raw) {
  const s = String(raw == null ? '' : raw).replace(/\r/g, '');
  const froms = [...s.matchAll(FROM_RE)].map((m) => m[1].toLowerCase());
  const text = clean(s.replace(FROM_RE, ' ').replace(/[*_#`]+/g, ''));
  return { text, beyond: !froms.length || froms.includes('beyond') };
}

/** A tutor for one lesson. `ai`: an object with chat(messages, opts) -> { ok, text, reason }. */
export function createTutor({ ai, lesson = () => null, beats = () => [], at = () => 0, name = () => '' } = {}) {
  let history = [];
  let ctl = null;
  return {
    history: () => history.slice(),
    forget() { history = []; },
    cancel() { try { ctl?.abort(); } catch { /* gone */ } ctl = null; },
    async ask(question) {
      const q = clean(question).slice(0, QUESTION_MAX);
      if (!q) return { ok: false, reason: 'Type a question first.' };
      if (!ai || typeof ai.chat !== 'function') return { ok: false, reason: 'No AI is set up on this device.' };
      try { ctl?.abort(); } catch { /* gone */ }
      ctl = new AbortController();
      const msgs = tutorMessages({ title: lesson()?.about?.title || '', beats: beats(), at: at(), question: q, history, name: name() });
      let r;
      try { r = await ai.chat(msgs, { maxTokens: REPLY_TOKENS, temperature: 0.3, signal: ctl.signal }); }
      catch (e) { r = { ok: false, reason: String(e?.message || e) }; }
      if (!r || !r.ok) return { ok: false, reason: r?.reason || 'The AI did not answer.', cancelled: !!r?.cancelled };
      const rep = readReply(r.text);
      if (!rep.text) return { ok: false, reason: 'The AI’s answer was empty.' };
      history.push({ q, a: rep.text, beyond: rep.beyond });
      return { ok: true, ...rep };
    },
  };
}
