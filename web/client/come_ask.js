// come_ask.js -- "ASK ROBIN TO COME", HEARD ON ANY DASHBOARD (row 2.831, 2026-12-26; beta).
//
// Mike: "I was thinking for most use cases I would just speak it, you know, make it a voice" command: ask somebody
// by name to come here when they have a minute.
// The panel (modules/come_here.js) already hears that, but only while it is showing. This is the screen's own half, made
// the way "request intercom with <name>" is (intercom_ask.js): input_speech.js reads the sentence, the screen looks the
// name up at that moment, and the same letter goes to that person's mailbox (notify.js). Nothing new on the wire.
//
// WHOSE RULES: the person's own voice settings (off is off; the wake phrase; how it answers back). Heard only when said to
// the screen, as the intercom is, even where the wake phrase is turned off: "ask Robin to come" is something people say to
// each other. A PANEL OR AN AI THAT ANSWERS TO THE NAME COMES FIRST (input_speech.js asks them before this), so a showing
// panel set to "Emergency" still sends what it says, and nobody is asked twice.
// ONLY THE ORDINARY KIND: "come here when you have a minute". Never the emergency one, which is chosen on the panel, beside
// the words saying it does not summon help. A NAME IT DOES NOT KNOW IS SAID BACK AS NOBODY ASKED ("ask the nurse to come"):
// silence, or "OK", could be taken for help on its way.
import { notifyLetter, reachable, comeReachable, canAsk } from './notify.js';
import { personByName } from './intercom_ask.js';

export const COME_ASK_TOPIC = 'come/ask';   // speech heard "ask <name> to come": { name, text }
const EVERYBODY = ['everybody', 'everyone'];

const clean = (s) => String(s || '').toLowerCase().replace(/[-–—]/g, ' ').replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim();

/**
 * "ask <name> to come (here when they have a minute)", "tell <name> to come", "ask <name> if he can come", after the wake
 * phrase. `{ name }` or null. Four words of name at most, as everywhere a name is heard. PURE.
 */
export function comeAskFor(raw) {
  const t = clean(raw).replace(/^please /, '');
  const m = t.match(/^(?:ask|tell) (.+?) (?:to|if (?:he|she|they) (?:can|could)) (?:please )?come(?: (.*))?$/);
  // "to come up with a name" is not asking anybody over.
  if (!m || /^up with\b/.test(m[2] || '') || m[1].split(' ').length > 4) return null;
  return { name: m[1] };
}

/**
 * The sender. `people()`: async, the account's people; `self()`: { id, name } of the screen's person; `send(toId, letter)`:
 * async, into that person's mailbox; `screens()`: async Map(person id -> how many screens) or null; `say(text)`: said back.
 * Returns ask(name) -> { reached: [id], said }.
 */
export function createComeAsk({ people, self = () => ({ id: '', name: '' }), send, screens = async () => null, say = () => {} }) {
  return async function ask(name) {
    const done = (reached, said) => { say(said); return { reached: reached.map((p) => p.id), said }; };
    const me = self() || {};
    let others, everyone;
    try {
      everyone = ((await people()) || []).filter((p) => p?.id && p.id !== me.id);
      others = comeReachable(everyone);
    } catch (err) {
      console.error('come ask: the people', err);
      return done([], 'I could not read who is on this account just now, so nobody was asked.');
    }
    const all = EVERYBODY.includes(clean(name));
    const one = all ? null : personByName(name, others);
    // "Everybody" is this login's own people: somebody in another house said they may be asked, not that they are "everybody".
    const targets = all ? reachable(others) : one ? [one] : [];
    const shut = !all && !one ? personByName(name, everyone) : null;
    if (shut) return done([], `${shut.name} has their own login, and has not said you may ask them to come, so nobody was asked.`);
    if (!targets.length) return done([], all ? 'There is nobody else on this account to ask.' : `I do not know who ${name || 'that'} is, so nobody was asked.`);
    const reached = [], lost = [];
    await Promise.all(targets.map(async (p) => {
      try {
        await send(p.id, notifyLetter('come-here', { fromId: me.id, fromName: me.name, toId: p.id, toName: p.name }));
        reached.push(p);
      } catch (err) { console.error('come ask: sending', err); lost.push(p); }
    }));
    const list = (ps) => { const n = targets.filter((p) => ps.includes(p)).map((p) => p.name || 'somebody'); return n.length < 3 ? n.join(' and ') : `${n.slice(0, -1).join(', ')}, and ${n[n.length - 1]}`; };
    let count = null;
    try { count = reached.length ? await screens() : null; } catch { count = null; }
    const dark = count ? reached.filter((p) => !canAsk(p) && !count.get(p.id)) : [];
    return done(reached, [
      reached.length ? `Asked ${list(reached)} to come here when they have a minute.` : '',
      dark.length ? `${list(dark)} ${dark.length > 1 ? 'have' : 'has'} no screen yet, so it may not be seen.` : '',
      lost.length ? `That did not reach ${list(lost)}.` : ''].filter(Boolean).join(' '));
  };
}
