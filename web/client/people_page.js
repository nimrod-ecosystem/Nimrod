// people_page.js — "YOUR PEOPLE": THE LANDING AS A VERY SIMPLE PROFILE PAGE, as data and pure rules.
//
// Mike, 2026-10-04 (DECISIONS.md, "The landing is a very simple profile page"): *"I got too far into what I'd like
// for a site and lost track of the grandparents and soccer moms ... starting out with a very simple profile page,
// like facebook or something. Have it show your users and anyone your connected to and make messaging options
// clear. Call/send message/share picture, song, video, etc. Maybe it can still be a dashboard if it's that simple?
// And yes, probably keep a Nimrod at the bottom as a helper overlaid on the screen."*
//
// This file is everything about that page that can be checked without a page: who is on it, what each button does
// or why it is dimmed, the words it may not use, and how a switch walks it. modules/people.js draws it;
// modules/helper.js is Nimrod at the bottom; dashboards.js `people` is the one ready-made dashboard they make up.
//
// *** WHO IS ON IT (v1). *** You (the person this page is for), the other people on your account, and anybody whose
// screen is shared with your account (/api/drive/shared). Linking two accounts as friends is NOT built, so the page
// says so in plain words on a "Connect with someone" card rather than pretending.
//
// *** DIMMED, NEVER HIDDEN, AND SAYS WHY *** (Design's rule, home_profile.js and modules/profile.js). Every person's
// card has the same buttons in the same places, so a switch user's habit holds from card to card.
//
// (The page's banned-word list, BANNED_WORDS / plainWordProblems, was RETIRED 2026-10-13 - Mike: "I really don't
// like this banned word thing at all." "Module", "panel", "dashboard" and "account" are the site's own words. The
// separate rule that the page never says "her screen" or names the person the project was first built for stays:
// web/tools/check_site_copy.py, and the suites' name checks.)

export const PEOPLE_TYPE = 'people';
export const HELPER_TYPE = 'helper';

// The buttons on every person's card, in order. Call first (the one Mike named first, and the one that matters most
// to somebody far away), then the message, then recommending a song or video, then sharing a picture.
// *** "SHARE A SONG" AND "SHARE A VIDEO" BECAME ONE "RECOMMEND A SONG OR VIDEO" (Mike, 2026-10-04: "I was picturing
// more like recommending a youtube or spotify song/video"; recommend.js). One button, because it is one thing: a
// YouTube or Spotify link, whichever it is, and the window works out which. It sits before the picture so the live
// buttons come first and the one still dimmed ("Share a picture", coming soon) is last on every card.
export const ACTIONS = Object.freeze(['call', 'message', 'recommend', 'picture']);
export const ACTION_LABELS = Object.freeze({
  call: 'Call', message: 'Send a message', recommend: 'Recommend a song or video', picture: 'Share a picture',
});

// The reasons, in plain words. Exported so the suite holds the page to them.
export const WHY = Object.freeze({
  // row 2.167 (2026-10-31): a screen can call its people from a Call panel now; the cards here still do not.
  callOnScreen: 'Calls are made from the Call panel, or from a phone or computer.',
  callNotAllowed: 'You can call once they let you, or once whoever looks after their screen shares it with you.',
  checking: 'Checking…',
  messageOnScreen: 'Messages are sent from a phone or computer, not from this screen.',
  messageRefused: (name) => `${name || 'They'} can’t get messages from you yet. Whoever looks after their screen can allow it.`,
  messageNoScreen: (name) => `${name || 'They'} ha${name ? 's' : 've'} no screen yet, so there is nowhere for a message to show.`,
  messageError: 'Could not check just now. Try again in a little while.',
  // Recommend: the SAME permission as a message (server/recommend.py: who may leave a note), so the same answer from
  // the server decides both buttons. It needs no screen: a recommendation shows on their own page.
  recommendOnScreen: 'Recommendations are sent from a phone or computer, not from this screen.',
  recommendRefused: (name) => `${name || 'They'} can’t get recommendations from you yet. Whoever looks after their screen can allow it.`,
  // Share a picture: no way to put a picture on somebody else's screen exists yet. Dimmed, with that said.
  soon: (what) => `Coming soon: there is no way yet to send a ${what} to someone’s screen.`,
  pictureOnScreen: 'Change your picture from a phone or computer.',
});

/**
 * The people on the page, besides you: the account's own people, then those shared with this account. PURE.
 *   own     /api/people rows ({ id, name })
 *   shared  /api/drive/shared rows ({ person_id, name, label })
 *   selfId  the person the page is for (left out: they have their own card at the top)
 * -> [{ id, name, via: 'account' | 'shared' }], each person once (the account's own wins).
 */
export function connectionsFrom({ own = [], shared = [], selfId = '' } = {}) {
  const out = [];
  // Somebody you are connected with, and may call, is in `shared` too: their card here is that person already.
  const reached = new Set((Array.isArray(own) ? own : []).map((p) => p && p.reach).filter(Boolean));
  for (const p of Array.isArray(own) ? own : []) {
    if (!p || !p.id || p.id === selfId || out.some((x) => x.id === p.id)) continue;
    out.push({ id: String(p.id), name: String(p.name || '').trim() || 'Someone', via: 'account' });
  }
  for (const g of Array.isArray(shared) ? shared : []) {
    const id = g && g.person_id ? String(g.person_id) : '';
    if (!id || id === selfId || reached.has(id) || out.some((x) => x.id === id)) continue;
    out.push({ id, name: String(g.name || '').trim() || 'Someone', via: 'shared' });
  }
  return out;
}

/**
 * Each button on one person's card: `{ act, label, enabled, reason, href? }`. PURE.
 *   isScreen      a screen in somebody's room (ctx.isScreen): it never places a call and never sends anything
 *   may           may this account call them? true / false / null (still finding out) — modules/profile.js mayCall
 *   noteStatus    can a message be left for them? 'ok' | 'refused' | 'none' (no screen) | 'error' | null (checking)
 *   callHref      where Call goes when it can (/call.html?person=...)
 */
export function actionsFor(person, { isScreen = false, may = null, noteStatus = null, callHref = '' } = {}) {
  const name = person && person.name ? person.name : '';
  // `short`: the few words shown ON a dimmed button, under its label (the whole reason is a tap away, and is the
  // button's description for a screen reader) -- a phone has no hover, so a reason only in a tooltip is no reason.
  const b = (act, enabled, reason = '', short = '', extra = {}) =>
    ({ act, label: ACTION_LABELS[act], enabled: !!enabled, reason, short: enabled ? '' : short, ...extra });
  const call = isScreen ? b('call', false, WHY.callOnScreen, 'From a phone')
    : may === null ? b('call', false, WHY.checking, 'Checking…')
      : may ? b('call', true, '', '', { href: callHref })
        : b('call', false, WHY.callNotAllowed, 'Not shared yet');
  const message = isScreen ? b('message', false, WHY.messageOnScreen, 'From a phone')
    : noteStatus === 'ok' ? b('message', true)
      : noteStatus === 'refused' ? b('message', false, WHY.messageRefused(name), 'Not allowed yet')
        : noteStatus === 'none' ? b('message', false, WHY.messageNoScreen(name), 'No screen yet')
          : noteStatus === 'error' ? b('message', false, WHY.messageError, 'Try again later')
            : b('message', false, WHY.checking, 'Checking…');
  // 'none' (they have no screen) still lets a recommendation through: it waits on their page, not on a screen.
  const recommend = isScreen ? b('recommend', false, WHY.recommendOnScreen, 'From a phone')
    : noteStatus === 'ok' || noteStatus === 'none' ? b('recommend', true)
      : noteStatus === 'refused' ? b('recommend', false, WHY.recommendRefused(name), 'Not allowed yet')
        : noteStatus === 'error' ? b('recommend', false, WHY.messageError, 'Try again later')
          : b('recommend', false, WHY.checking, 'Checking…');
  return [call, message, recommend, b('picture', false, WHY.soon('picture'), 'Coming soon')];
}

// Nimrod at the bottom (modules/helper.js) asks for himself to be opened; the page that can open him over itself
// (modules/people.js) answers and calls `claim()`. Nobody answering: the helper says where he is instead.
export const HELPER_OPEN_TOPIC = 'helper/open';
// The switch's four verbs on this page (actions.js MODULE_VERBS `people`).
export const PEOPLE_VERB_TOPICS = Object.freeze({
  next: 'people/next', prev: 'people/prev', select: 'people/select', back: 'people/back',
});
export const HELPER_VERB_TOPICS = Object.freeze({ select: 'helper/select' });

// ---- finding somebody in a long list (2026-12-24) ----------------------------------------------------------------------
export const FIND_WORDS = Object.freeze({
  people: 'Search your people', ais: 'Search your AIs', none: (q) => `Nobody here matches “${q}”.`,
  all: (n) => `Show all ${n} people`, fewer: 'Show fewer',
  manage: 'Add or manage people', manageShort: 'Add somebody, change a name, or remove one', manageWhy: 'Sign in to add people.',
  keep: 'this page is theirs, so they stay',
  added: (n) => `Added ${n}. Go back to your people: ${n}’s card is at the top, with “Invite them to use this”.`,
  newAi: 'Make a new AI', newAiShort: 'A name, how it talks, a face and a room',
  open: (n) => `Open ${n}`, openShort: 'Talk to it, or see its room', openTeam: 'Its card, and writing to it in the team room',
  aisLooking: 'Looking for your AIs…',
});
const plainText = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Does `text` hold every word typed, in any order, capitals and accents aside? Nothing typed matches everything. PURE. */
export function findMatches(text, query) {
  const t = plainText(text);
  return plainText(query).split(/\s+/).filter(Boolean).every((w) => t.includes(w));
}

/** What a GET of /api/people/<id>/notes/screens says about leaving a message. PURE. */
export function noteStatusFrom(status, body) {
  if (status === 403 || status === 404) return 'refused';
  if (status !== 200 || !body) return 'error';
  return Array.isArray(body.screens) && body.screens.length ? 'ok' : 'none';
}

// *** HOW A SWITCH WALKS IT: the person's "How you choose things" (settings_fields.js CHOOSE_MODE_KEY), as the
// transport bar reads it (transport_bar.js barScanModeOf). *** 'step' -> 'rows': next / prev walk the CARDS (you,
// each person, Connect, More, Nimrod), select goes into one and next / prev then walk its buttons, back comes out.
// 'point' (the default) -> 'one': next / prev walk every button in turn. FOR rows by default: four buttons on every
// card is a long walk for one switch. AGAINST, and it decides it: the person's own setting already says which they
// want, everywhere else on the site, and a page that answered differently would be the one place they had to learn.
export function scanModeOf(chooseMode) { return chooseMode === 'step' ? 'rows' : 'one'; }

/** One step of a cursor over `n` stops, wrapping (a walk that stops at its end strands one switch there). PURE. */
export function stepCursor(at, n, by) {
  if (!n) return 0;
  return (((Number(at) || 0) + by) % n + n) % n;
}

/**
 * The messages left for you, newest first: one per screen (the note it shows), at most `limit`. PURE.
 * `screens`: [{ name, note }] where `note` is that screen's current note row (modules/note.js currentNote) or null.
 */
export function incomingFrom(screens, { limit = 3, whenOf = (e) => Date.parse(e?.created_at || '') || 0 } = {}) {
  return (Array.isArray(screens) ? screens : [])
    .filter((s) => s && s.note && s.note.data && String(s.note.data.text || '').trim())
    .map((s) => ({ screen: s.name || '', text: String(s.note.data.text).trim(), author: String(s.note.data.author || '').trim(), at: whenOf(s.note) }))
    .sort((a, b) => b.at - a.at)
    .slice(0, Math.max(0, limit));
}

// THE SETTINGS (Rule 1: every constant a setting or argued).
//   incoming  3   how many messages for you the page shows. FOR 3: one per screen covers almost everybody (a phone
//                 and a screen in a room), and the page stays about people, not a message list. Choices 0 (off) to 5.
//   closeAfterMs  120000  ON A SCREEN, a window opened over the page (Nimrod) closes by itself after this long with no
//                 press. CLAUDE.md's invariant: a screen must never enter a state only an input can leave when the
//                 person in front of it cannot give that input -- whoever opened it may have walked away. 2 minutes is
//                 long enough to read his longest answer, short enough that a stray press costs a few minutes of the
//                 page, not a night. Off a screen (a phone, a computer) it never closes by itself: the person who
//                 opened it is the one holding it. "Never" is a choice for somebody who wants it to stay.
//   recommended  3  how many songs and videos recommended to you the page shows (recommend.js). FOR 3: the same
//                 reasoning as `incoming` -- the page stays about people, and on a screen, where nothing is removed by
//                 hand (a stray press there must not throw away what somebody sent), the oldest simply drop off as new
//                 ones come in. Off a screen each has a Remove. Choices 0 (off) to 5.
export const INCOMING_CHOICES = Object.freeze([0, 1, 3, 5]);
export const PEOPLE_SHOWN_CHOICES = Object.freeze([3, 5, 10, 0]);
export const CLOSE_CHOICES = Object.freeze([60000, 120000, 300000, 0]);
export const PEOPLE_SETTINGS = Object.freeze([
  { key: 'incoming', label: 'How many messages for you to show', kind: 'choice', default: 3, level: 'standard',
    options: INCOMING_CHOICES.map((n) => ({ value: n, label: n ? String(n) : 'None' })),
    help: 'The newest message left on each of your screens, newest first.' },
  { key: 'recommended', label: 'How many recommended songs and videos to show', kind: 'choice', default: 3, level: 'standard',
    options: INCOMING_CHOICES.map((n) => ({ value: n, label: n ? String(n) : 'None' })),
    help: 'The newest first, with who sent each one.' },
  // HOW MANY PEOPLE BEFORE "SHOW ALL" (Mike, 2026-12-24: "if you had a lot of connections, you didn't necessarily want to
  // scroll through them all on the home page"). The page only: the People module (page_parts.js) shows everybody. FOR 5: a
  // household's worth, and a card is a third of a phone's screen. AGAINST a limit at all: somebody can be missed. So the
  // search looks through everybody, "Show all" says how many there are, and somebody just added is shown first.
  { key: 'peopleShown', label: 'How many of your people to show before “Show all”', kind: 'choice', default: 5, level: 'standard',
    options: PEOPLE_SHOWN_CHOICES.map((n) => ({ value: n, label: n ? String(n) : 'All of them' })),
    help: 'The search above them looks through everybody, shown or not.' },
  // "See older messages", HERE (Mike, 2026-10-05): the page's own "Let this page show older messages" says whether the
  // page offers them at all (page_sections.js OLDER_KEY); this row lets ONE screen - a screen in a room other people
  // use - turn them off for itself. A row of this page's own, so it is stored per screen like the two above, and it
  // lives where the other "what this page shows" rows are. Default on (Mike: he'd likely leave it on).
  { key: 'olderHere', label: 'Offer older messages here', kind: 'toggle', default: true, level: 'standard',
    onLabel: 'Yes', offLabel: 'No',
    help: 'No: “See older messages” is not offered here, even when the page allows it. For a screen in a room other people use.' },
  { key: 'closeAfterMs', label: 'On a screen, close Nimrod by himself after', kind: 'choice', default: 120000, level: 'advanced',
    options: CLOSE_CHOICES.map((ms) => ({ value: ms, label: ms ? `${ms / 60000} minute${ms === 60000 ? '' : 's'}` : 'Never' })),
    help: 'A window left open on a screen that nobody is pressing closes by itself, and the people show again. A recommended video stays open while it plays.' },
]);
