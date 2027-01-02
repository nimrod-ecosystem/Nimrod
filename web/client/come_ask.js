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
//
// A CARD ON AN AAC BOARD does the same (`boardComeAsk`, modules/board.js; beta): the card holds WHO by id, so it asks that person
// and nobody else with a name like theirs.
import { notifyLetter, reachable, comeReachable, canAsk, NOTIFY_STREAM, NOTIFY_DEFAULTS } from './notify.js';
import { personByName, personSoundingLike, isAnyone, whoIsMeant, askTwice } from './person_by_name.js';
import { loginOver, loginPaused } from './auth.js';

export const COME_ASK_TOPIC = 'come/ask';   // speech heard "ask <name> to come": { name, text }
const EVERYBODY = ['everybody', 'everyone'];
const NOT_A_NAME = new Set(['me', 'us', 'you', 'it']);   // "let me know" asks nobody over

const clean = (s) => String(s || '').toLowerCase().replace(/[-–—]/g, ' ').replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim();

/**
 * "ask <name> to come (here when they have a minute)", "tell <name> to come", "ask <name> if he can come", after the wake
 * phrase. `{ name }` or null. Four words of name at most, as everywhere a name is heard. PURE.
 * "NOTIFY <NAME>" MEANS THE SAME (Mike, 2026-12-30: he said it, and nothing happened): with nothing else said, the ordinary "come
 * here when you have a minute" is what there is to send, and the screen says that is what it asked. So do "let <name> know" and
 * "tell <name> I need them". ONLY WITH NOTHING ELSE SAID: "notify Robin that dinner is ready" is not sent as "come here".
 * "Call <name>" is left out on purpose: it sounds like a video call.
 */
export function comeAskFor(raw) {
  const t = askTwice(clean(raw).replace(/^please /, '').replace(/ please$/, ''));
  let m = t.match(/^(?:ask|tell|notify|get) (.+?) (?:to|if (?:he|she|they) (?:can|could)) (?:please )?come(?: (.*))?$/)
    || t.match(/^have (.+?) come(?: (.*))?$/);
  // "to come up with a name" is not asking anybody over.
  if (m && /^up with\b/.test(m[2] || '')) return null;
  m = m || t.match(/^(?:tell|notify|let) (.+?) (?:know )?(?:that )?i (?:need|want)(?: to see)? (?:him|her|them)(?: here)?$/)
    || t.match(/^let (.+?) know$/) || t.match(/^notify (.+)$/);
  // More ways to say it, and with no name at all ("ask somebody to come"): the only person there is, or it asks for a name.
  m = m || t.match(/^(?:see|check|find out) (?:if|whether) (.+?) (?:can|could|will|would|is able to) (?:please )?come(?: (?!up with\b).*)?$/)
    || t.match(/^(?:ask|tell|get|send for|call|message) (.+?) (?:to |and ask (?:him|her|them) to )?(?:come (?:over|here|in|see me)|stop by|come by|drop by|swing by)(?: .*)?$/)
    || t.match(/^(?:send for|ping) (.+)$/)
    || (/^(?:ask|request)(?: (?:for|if))?(?: (?:somebody|someone|anybody|anyone))?(?: (?:to|can|could))? come(?: (?:over|here|in|by).*)?$/.test(t) ? [t, ''] : null);
  if (!m || m[1].split(' ').length > 4 || NOT_A_NAME.has(m[1])) return null;
  const name = m[1].replace(/^for /, '');
  return { name: isAnyone(name) ? '' : name };
}

// WHAT WAS ASKED FROM THIS BROWSER, so that the answer shows here (ask_light.js argues it): whose mailbox it comes to, and the question's
// own number there (a later one answers it; no clock, as this computer's and the site's may differ). In the browser's own storage, so a
// reload, another dashboard, and a board asked from before the rest of the page has loaded all lose nothing.
const ASKED_KEY = 'nimrod:asked';
export const ASKED_EVENT = 'nimrod-asked';
export const ASKED_KEEP_MS = NOTIFY_DEFAULTS.keepMin * 60 * 1000;           // as long as the question itself is kept for the person asked
const store = () => { try { return localStorage; } catch { return null; } };
/** { asks: [{ box, after, at, to, name, answered }], shown: [id] }. One nobody answered is kept a while past its time, to be told. */
export function askedFromHere(storage = store(), now = Date.now()) {
  let r = null;
  try { r = JSON.parse(storage?.getItem(ASKED_KEY) || 'null'); } catch { r = null; }
  return { asks: (Array.isArray(r?.asks) ? r.asks : []).filter((a) => a?.box && now - a.at < ASKED_KEEP_MS * 2), shown: Array.isArray(r?.shown) ? r.shown : [] };
}
export function keepAsked(row, storage = store()) { try { storage?.setItem(ASKED_KEY, JSON.stringify(row)); } catch { /* this answer shows as an ordinary notice only */ } }
/** A question went out from here. `sent`: [{ box, after, to, name }], `to` and `name` the person asked. */
export function tellAsked(sent, { storage = store(), now = Date.now(), doc = typeof document !== 'undefined' ? document : null } = {}) {
  if (!sent?.length) return;
  const row = askedFromHere(storage, now);
  // Asked again before they answered: one question, waiting from now.
  for (const a of sent) {
    const was = row.asks.find((x) => x.box === a.box && x.to === a.to);
    row.asks = [...row.asks.filter((x) => x !== was), { ...a, at: now, after: was ? Math.min(was.after, a.after) : a.after }];
  }
  keepAsked(row, storage);
  doc?.dispatchEvent(new CustomEvent(ASKED_EVENT));
}
/** What a sent letter adds to that list, or null: the site names the mailbox for somebody on another login. PURE. */
export const answerComesTo = (row, from, who) => { const box = row?.data?.answer_to || from; return box && row?.id != null ? { box, after: Number(row.id) || 0, to: who?.id || '', name: who?.name || '' } : null; };

/** Certainly not in the mailbox: the site said no, or it never left. Anything else (no answer, a site in trouble) may have arrived. */
const notArrived = (err) => !!err?.notSent || (err?.status >= 400 && err.status < 500);
/** `promise`, or an error after `ms` with no answer. */
const inTime = (promise, ms) => { let t; return Promise.race([promise, new Promise((_, no) => { t = setTimeout(() => no(new Error('come ask: no answer in time')), ms); })]).finally(() => clearTimeout(t)); };

/**
 * The sender. `people()`: async, the account's people; `self()`: { id, name } of the screen's person; `send(toId, letter)`:
 * async, into that person's mailbox; `screens()`: async Map(person id -> how many screens) or null; `say(text)`: said back.
 * `again(all)`: how to ask again, for a letter that may or may not have arrived; it is not sent twice by itself.
 * Returns ask(who) -> { reached: [id], said }. `who`: a name as it was heard, or { id, name } for one person already chosen.
 */
export function createComeAsk({ people, self = () => ({ id: '', name: '' }), send, screens = async () => null, say = () => {}, again = () => '' }) {
  // `still()`: may it still be sent, once the people are read? No: as if they had not been read.
  return async function ask(who, still = () => true) {
    const id = who && typeof who === 'object' ? String(who.id || '') : '';
    const name = who && typeof who === 'object' ? String(who.name || '') : who;
    const find = (list) => (id ? list.find((p) => p.id === id) || null : personByName(name, list));
    const done = (reached, said) => { say(said); return { reached: reached.map((p) => p.id), said }; };
    let me, others, everyone, signed;
    try {
      const rows = (await people()) || [];
      if (!still()) throw new Error('come ask: not to be sent now');
      me = self() || {};                       // after the people: on a page that only tries a board, that is where the name comes from
      everyone = rows.filter((p) => p?.id && p.id !== me.id);
      // A screen that is nobody's signs with the login's own person: with no name on it, a question could not be answered at all.
      signed = me.id ? me : rows.find((p) => p?.kind === 'you') || rows[0] || {};
      others = comeReachable(everyone);
    } catch (err) {
      console.error('come ask: the people', err);
      // `unread`: nothing was sent, and the site did not say no, so it may be tried again.
      return { ...done([], 'I could not read who is on this account just now, so nobody was asked.'), unread: !(err?.status >= 400 && err.status < 500) };
    }
    if (id && id === me.id) return done([], `This asks ${name || 'you'}, and that is who is here now, so nobody was asked.`);
    // Nobody named (person_by_name.js `whoIsMeant`): the only one there is, else it asks for a name.
    const meant = !id && isAnyone(name) ? whoIsMeant('', reachable(others)) : null;
    if (meant?.why === 'which') return done([], meant.say);
    const all = !id && EVERYBODY.includes(clean(name));
    const like = meant || all || id || find(everyone) ? null : whoIsMeant(name, reachable(others), everyone);
    if (like?.why === 'which') return done([], like.say);
    const one = meant?.people ? meant.people[0] : all ? null : find(others) || like?.people?.[0] || (others.includes(like?.person) ? like.person : like && like.why !== 'theirs' ? personSoundingLike(name, others) : null);
    // "Everybody" is this login's own people: somebody in another house said they may be asked, not that they are "everybody".
    const targets = all ? reachable(others) : one ? [one] : [];
    const shut = !all && !one ? find(everyone) || like?.person : null;
    if (shut) return done([], `${shut.name} has their own login, and has not said you may ask them to come, so nobody was asked.`);
    if (!targets.length) return done([], id ? `${name || 'That person'} is not on this account now, so nobody was asked.` : all || meant ? 'There is nobody else on this account to ask.' : `I do not know who ${name || 'that'} is, so nobody was asked.`);
    const reached = [], lost = [], unsure = [], sent = [];
    await Promise.all(targets.map(async (p) => {
      try {
        const from = signed.id === p.id ? {} : signed;
        const got = await send(p.id, notifyLetter('come-here', { fromId: from.id, fromName: from.name, toId: p.id, toName: p.name }));
        reached.push(p);
        const back = answerComesTo(got, from.id, p);
        if (back) sent.push(back);
      } catch (err) { console.error('come ask: sending', err); (notArrived(err) ? lost : unsure).push(p); }
    }));
    tellAsked(sent);
    const list = (ps) => { const n = targets.filter((p) => ps.includes(p)).map((p) => p.name || 'somebody'); return n.length < 3 ? n.join(' and ') : `${n.slice(0, -1).join(', ')}, and ${n[n.length - 1]}`; };
    let count = null;
    try { count = reached.length ? await screens() : null; } catch { count = null; }
    const dark = count ? reached.filter((p) => !canAsk(p) && !count.get(p.id)) : [];
    return done(reached, [
      reached.length ? `Asked ${list(reached)} to come here when they have a minute.` : '',
      dark.length ? `${list(dark)} ${dark.length > 1 ? 'have' : 'has'} no screen yet, so it may not be seen.` : '',
      lost.length ? `That did not reach ${list(lost)}.` : '',
      unsure.length ? `I could not tell whether that reached ${list(unsure)}. ${again(all)}`.trim() : ''].filter(Boolean).join(' '));
  };
}

// A second press this soon asks nobody again: three seconds is about how long "Asked Robin to come here ..." takes to say, so a
// double press or a tremor sends one letter, and somebody who means it can ask again as soon as they have heard it.
export const COME_CARD_AGAIN_MS = 3000;

// PRESSED WHILE THE SITE DOES NOT ANSWER (2026-12-30): asked again every two seconds, so it goes soon after the connection is back.
const TRY_AGAIN_MS = 2000;
// A question that has no answer in this time counts as unanswered, as for "who is here" (auth.js ME_MS).
const READ_MS = 10000;
// After this long with no answer, the person is told that nobody has been asked yet. It usually takes far less.
const SOON_MS = 1000;
// HOW LONG AFTER THE PRESS IT MAY STILL GO. "Come here" means now, and the letter says nothing of having waited. Five minutes. FOR longer: a
// connection that is away for an hour, and somebody who cannot press again. AGAINST: by then they may have been helped, or need something
// else, and somebody would come for a press nobody remembers. FOR shorter: the same. AGAINST: the site starting again, or a router, takes a
// minute or two. When it runs out that is said, so they can press again. A guess, on Mike's list.
export const COME_KEEP_TRYING_MS = 5 * 60 * 1000;
export const comeRanOut = (name) => `The site could not be reached for a while, so ${name || 'that person'} was not asked. Please press the card again.`;

const CARD_WORDS = {
  notYet: (name) => `${name || 'That person'} has not been asked yet. I will ask as soon as I can, so please keep this page open.`,
  ranOut: comeRanOut,
  gone: 'The board is not on this page now, so nobody was asked to come.',
  again: () => 'Press the card again to ask again.',
};
// Spoken: until the people are read, nobody knows whose name it was, or whether it was "everybody".
const SPOKEN_WORDS = {
  notYet: () => 'Nobody has been asked yet. I will ask as soon as I can, so please keep this page open.',
  ranOut: () => 'The site could not be reached for a while, so nobody was asked. Please ask again.',
  gone: 'This dashboard closed before I could ask, so nobody was asked to come.',
  again: (all) => (all ? 'You can ask again by name.' : 'Say it again to ask again.'),
};
const SOMEBODY_ELSE = 'Somebody else is here now, so nobody was asked to come.';

/** The people a card may be set to ask: this login's own, and anybody else who has said yes. PURE. */
export const comeCardPeople = (rows, selfId = '') => comeReachable((rows || []).filter((p) => p?.id && p.id !== selfId))
  .map((p) => ({ id: p.id, name: p.name || 'Somebody' }));

/**
 * An AAC board's card that asks somebody to come: press(who) sends the same letter the spoken words do, and says what
 * happened. `account`: panel_account.js panelAccount (the screen's, or that of whoever is only trying the board on a page).
 * A press that asks nobody SAYS so: silence could be taken for help on its way. `press(who, { say })`: said that way instead, with
 * whether anybody was asked (an early board's own voice, first_board.js).
 * `press.stop()`: the board is going.
 */
export function boardComeAsk(account, { say = () => {}, now = () => Date.now(), over = loginOver, paused = loginPaused,
  words = CARD_WORDS, againMs = TRY_AGAIN_MS, keepMs = COME_KEEP_TRYING_MS, readMs = READ_MS, soonMs = SOON_MS } = {}) {
  const waiting = new Map();                                        // person id -> a press that could not be sent yet
  let reading = null;
  const ask = createComeAsk({
    again: words.again,
    self: () => ({ id: account.personId() || '', name: account.personName() || '' }),
    people: async () => {
      const p = reading, soon = setTimeout(() => notYet(p), soonMs);
      try { return await inTime(account.people(), readMs); } finally { clearTimeout(soon); }
    },
    screens: async () => {
      const rows = typeof account.profiles?.list === 'function' ? await inTime(account.profiles.list(), readMs) : null;
      if (!Array.isArray(rows) || !rows.length) return null;       // an empty list is a page's on purpose, not an answer
      const m = new Map();
      for (const r of rows) if (r?.person_id) m.set(r.person_id, (m.get(r.person_id) || 0) + 1);
      return m;
    },
    send: async (toId, letter) => {
      const box = account.makePersonEvents?.(toId, NOTIFY_STREAM) || null;
      if (!box) throw Object.assign(new Error('come ask: no mailbox to send through'), { notSent: true });
      try { return await inTime(box.append(letter.kind, letter.data), readMs); } finally { try { box.destroy?.(); } catch { /* gone */ } }
    },
  });
  const last = new Map();                                           // person id -> when a press last asked them
  press.asked = (id, at) => { last.set(id, at); };                  // asked from the early board, so a press right after asks nobody again
  // The board is going: what waits is not sent, and that is said, unless this browser is somebody else's now. A letter on its way is let
  // finish, and says how it went.
  press.stop = () => { for (const [k, p] of [...waiting]) { if (p.sending) continue; p.on = false; waiting.delete(k); if (!over()) p.tell(words.gone, false); } };
  return press;
  /** Said once for a press. Pressed again, it is said again, but not over itself. */
  function notYet(p) {
    if (!p?.on || p.sending || p.told != null || over()) return;
    p.told = now();
    p.tell(words.notYet(p.who.name), false);
  }
  // The screen's person changed while it waited: the letter would say it is from them.
  function moved(p) { const id = account.personId(); return !!p.me && !!id && id !== p.me; }
  /** Ask until the site can be reached: once it was, how it went. Null: the board went, or somebody else signed in, so nothing is sent or said. */
  async function untilReached(p) {
    for (;;) {
      if (now() - p.at >= keepMs) return { reached: [], said: words.ranOut(p.who.name) };
      if (moved(p)) return { reached: [], said: SOMEBODY_ELSE };
      reading = p;
      const r = await ask(p.who, () => (p.sending = p.on && !over() && !paused() && !moved(p)));
      p.sending = false;
      if (!p.on || over()) return null;
      if (!r.unread) return r;
      notYet(p);
      do { await new Promise((res) => setTimeout(res, againMs)); } while (p.on && !over() && paused());
      if (!p.on || over()) return null;
    }
  }
  /** `who`: { id, name }, or { name } as it was heard. `who.at`: when it was pressed, if that was earlier (on an early board). */
  async function press(who, { say: tell = say } = {}) {
    if (!account.signedIn) { const said = 'Nobody is signed in here, so nobody was asked.'; tell(said, false); return { reached: [], said }; }
    const key = who.id || `name:${clean(who.name)}`, t = now(), before = last.get(key), held = waiting.get(key);
    if (held) {                                                     // still trying: one ask, and this press is the newest
      held.at = t;
      if (held.told != null && t - held.told >= COME_CARD_AGAIN_MS) { held.told = null; notYet(held); }
      return { reached: [], said: '' };
    }
    if (before != null && t - before < COME_CARD_AGAIN_MS) return { reached: [], said: '' };
    last.set(key, t);
    const p = { who, me: account.personId() || '', sending: false, tell, at: who.at || t, on: true, told: null };
    waiting.set(key, p);
    let r = null;
    try { r = await untilReached(p); } finally { if (waiting.get(key) === p) waiting.delete(key); }
    if (!r) { last.delete(key); return { reached: [], said: '' }; }
    tell(r.said, r.reached.length > 0);
    if (r.reached.length) last.set(key, now());
    else last.delete(key);                     // nobody was asked: the next press may try at once
    return r;
  }
}

/** "Ask Robin to come", spoken (kiosk.js): kept trying as a card is, in words that fit. press({ name }). */
export const spokenComeAsk = (account, opts = {}) => boardComeAsk(account, { ...opts, words: SPOKEN_WORDS });
