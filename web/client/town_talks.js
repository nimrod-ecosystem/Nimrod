// town_talks.js — TALKING WITH THE FOUR PEOPLE IN TOWN, WITH NO AI (row 2.899, beta). Each talk is a file in conversations/, written as Yarn
// (conversation_yarn.js) and played by conversation.js. modules/adventure.js shows them.
//
// CHECKED FIRST: "Talk to King Kenny" was there, and on a screen with no AI it opened a page about setting one up. Now it opens a talk. A device whose
// storyteller has answered before still goes to the AI, and either can be reached from the other.
//
// SOMEBODY WHO HAS BEEN BEFORE IS GREETED AS A FRIEND: what was seen and said is kept on this device, one small record for each person in town, and never
// on the server. It is the same promise story_ai.js makes for an AI talk.

import { CONVERSATION_SAVE, createConversation } from './conversation.js';
import { readYarn } from './conversation_yarn.js';
import { pageText } from './adventure_written.js';

export const TALK_FILES = Object.freeze(['king', 'queen', 'jack', 'joker']);
export const TALK_AGAIN = 'Talk some more';
let shipped = null;
/** Map(who -> conversation), each through the checker. One that can't be read is left out, and said in `problems`. Read once a page. */
export function loadTownTalks({ base = new URL('./conversations/', import.meta.url).href, fetchImpl = (...a) => fetch(...a), fresh = false } = {}) {
  if (shipped && !fresh) return shipped;
  shipped = (async () => {
    const problems = [], out = new Map();
    await Promise.all(TALK_FILES.map(async (who) => {
      try {
        const res = await fetchImpl(`${base}${who}.yarn`);
        if (!res.ok) throw new Error(String(res.status));
        const r = readYarn(await res.text(), { id: `talk-${who}` });
        if (r.ok) out.set(who, r.conversation); else problems.push(`${who}: ${r.problems[0]}`);
      } catch { problems.push(`${who}.yarn could not be read`); }
    }));
    return Object.assign(out, { problems });
  })();
  return shipped;
}

/** A talk as Adventure's story object (story_ai.js createStory's shape). `answer` is conversation.js's place for an AI. */
export function createTownTalk(conversation, { theme = 'nimrod', answer = null } = {}) {
  const talk = createConversation(conversation, { fill: (s) => pageText(s, theme), answer });
  const told = (t) => ({ ...t, written: true });
  return {
    kind: 'talk', written: true, id: conversation.id, title: conversation.title,
    /** `before`: what was kept from another visit, so nobody is met for the first time twice. */
    start: ({ before = null } = {}) => Promise.resolve(told(talk.start({ before }))),
    choose: (i) => Promise.resolve(told(talk.choose(i))),
    say: async (text) => told(await talk.say(text)),
    choices: talk.choices, lastSay: talk.lastSay, started: talk.started, ended: talk.ended, turns: talk.turns,
    toJSON: () => ({ ...talk.toJSON(), kind: 'talk' }),
    restore: talk.restore,
  };
}
export const isTownTalk = (saved) => !!saved && saved.format === CONVERSATION_SAVE && saved.kind === 'talk';
