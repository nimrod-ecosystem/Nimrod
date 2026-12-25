// nudge.js — A NUDGE BUTTON FOR EACH AI OF THE TEAM (row 2.743): it copies the word "nudge" and opens that AI's own chat, where
// the owner pastes it and presses Enter. The AI then reads its notes.
//
// Mike, 2026-12-25: "a nudge button where they're on the team ... it would just basically enter the word nudge into their chat
// and hit enter". THE LAST PART CANNOT BE DONE FROM HERE, AND THE BUTTON SAYS SO. Read 2026-12-25: Claude's help page on links lists
// one that opens an existing chat and gives it no way to carry words; words can be filled in for a NEW chat only, and even
// then the person sends them. A scheduled task starts a conversation of its own. Claude's consumer terms do not allow a
// program to press the buttons outside an API key. So: one press here, then paste and Enter there.
//
// CHECKED FIRST: relay_bell.py and handoffs.py's bell do start work by themselves, but in a NEW conversation, not the chat somebody
// has been keeping. spotify_connect.js copyText does the copying.
//
// WHERE EACH CHAT IS is the owner's to say (Meet the team, in team_room.js), kept on the site for the owner alone
// (team_room.py clean_chat). None is in this file: which chats somebody has is theirs.

import { copyText } from './spotify_connect.js';
import { sendToSite } from './site_feed.js';
import { esc } from './quiz_flow.js';

export const NUDGE_WORD = 'nudge';
export const NUDGE_PATH = '/api/team/chats';
export const NUDGE_WORDS = Object.freeze({
  press: (n) => `Nudge ${n}`, setUp: (n) => `Set up Nudge for ${n}`, change: (n) => `Change ${n}’s chat`,
  say: `Nudge copies the word “${NUDGE_WORD}” and opens that AI’s own chat. Paste it there and press Enter. Claude gives a website no way to send it for you.`,
  link: (n) => `The address of ${n}’s chat`,
  how: 'Open the chat in a browser, copy the address at the top, and paste it here. It starts https://claude.ai/. Leave it empty to take it away.',
  save: 'Save', close: 'Close',
  copied: (n) => `Copied. In ${n}’s chat, paste and press Enter.`,
  notCopied: (n) => `${n}’s chat is opening. The word could not be copied here, so type ${NUDGE_WORD} there and press Enter.`,
});

/** The button, as a link the browser follows; '' until this AI's chat is known. The app's own links (claude://) open no tab. */
export function nudgeLink(c, chats, attrs = '') {
  const url = chats?.[c.id];
  if (typeof url !== 'string' || !/^(https|claude):\/\/claude\.ai\//.test(url)) return '';
  return `<a data-nudge="${esc(c.name)}" href="${esc(url)}"${url.startsWith('https:') ? ' target="_blank" rel="noopener"' : ''} ${attrs}>${esc(NUDGE_WORDS.press(c.name))}</a>`;
}

/** A press anywhere in a panel: when it is on a Nudge, copy the word (the browser opens the chat) and say what is next. */
export async function nudgePressed(e, say, copy = copyText) {
  const a = e.target instanceof Element ? e.target.closest('[data-nudge]') : null;
  if (!a) return false;
  const name = a.dataset.nudge;
  say(await copy(NUDGE_WORD) ? NUDGE_WORDS.copied(name) : NUDGE_WORDS.notCopied(name));
  return true;
}

/** Where each AI's chat is: { 'team-…': address }. {} for anybody but the site's owner, signed in. */
export async function readChats(opts = {}) {
  try { const r = await sendToSite('GET', NUDGE_PATH, undefined, opts); return (r.ok && r.body?.chats) || {}; } catch { return {}; }
}
