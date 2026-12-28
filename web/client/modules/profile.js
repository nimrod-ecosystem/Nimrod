// modules/profile.js — A PROFILE AS A MODULE, type 'profile': a person on this account, or an AI character
// (ai_characters.js), shown as a card — the face, the name, one short line — with what can be done with
// them. Add it to any dashboard like any other module; a character's own room has one with the character
// in it ("your AI pulled into the dashboard as an avatar or a profile module", Mike, 2026-10-02).
//
// WHAT THE CARD OFFERS
//   an AI character   Talk (a conversation through nimrod_ai.js with that character's name and persona),
//                     Visit <room> (its room, made into a dashboard on that press, once, then opened),
//                     Copy (a ready-made one: "copy it, and change the copy") or Change / Copy / Remove (one
//                     of the person's own), and Choose somebody else.
//                     One of the AIs that build the site: Write to them, which is the team room in this panel (row 2.748).
//   a person          Call (below), Visit their Home (home_dashboard.js `homeId` on their record), and Choose somebody else.
//                     Only the people on THIS account: linking accounts is not built, so a friend's profile
//                     cannot be shown, and the picker says so rather than pretending.
//   Dimmed, never hidden (Design's rule, home_profile.js): a button that cannot act says why, on the card.
//
// *** CALL: THIS CARD NEVER PLACES A CALL FROM A SCREEN; A PERSON'S OWN BROWSER CAN. *** Calls are placed from
// call.html (call_page.js, 2d87fe7) on a phone or computer, signed in to the caller's own account - and, since
// 2026-10-31 (row 2.167, Mike: "You should be able to make calls to your contacts through the call module"), from a
// screen's Call panel (modules/call.js), which hosts the whole call on the screen. Not from this card. So:
//   - on a SCREEN (this panel inside the real kiosk, `onScreen` below) Call stays DIMMED and says where calls
//     are placed. It does not open call.html there: that would turn the screen into a caller, and a page
//     somebody cannot leave on their own.
//   - anywhere else (Home on somebody's phone, the modules page) Call is a LINK to /call.html?person=<id>,
//     but only for a person this account may call: the same list call_page.js offers (`mayCall`) - the
//     account's own people, plus the people shared with it by a live drive grant (/api/drive/shared). The
//     server's drive ticket is still the real check, on call.html, before anything opens; this only keeps
//     the card from offering a call the page would refuse.
//
// *** NOTHING IS SENT ANYWHERE WITHOUT A PRESS. *** Mounting reads records (who, which face); it never asks
// the AI anything (ai.js's rule), never makes a dashboard and never speaks. The AI is first asked on Talk
// (is anything answering?) and then on Send. A room is made only by Visit.
//
// *** NO AI CONNECTED: Talk says how to connect one *** (the same three ways Nimrod's own panel gives), and
// offers the same address / model / key fields. The AI connection is THIS DEVICE's (ai.js), shared with
// Nimrod's panel: connect it in either and both answer.
//
// THE DEFAULT SUBJECT IS WHOEVER IS LOOKING (Mike, 2026-10-02 evening: the landing dashboard's top left is
// "Profile", and a profile there is the person's own). A panel with no stored subject shows the person this
// screen or page is for (`ctx.personId`), and Nimrod only when there is nobody to show (signed out, a preview
// with no person). FOR: the panel on the landing is "your profile", and one stored record (dashboards.js
// `start`) then serves every person without naming one. AGAINST: a panel added to show somebody else opens
// on yourself first -- Who… is one press, and the choice is then stored and kept. It was Nimrod for everyone
// before ("start with Nimrod", an earlier phrase of Mike's); a character's own room still names its
// character explicitly (ai_characters.js `self`), so that case is unchanged. [On Mike's list.]

import { registerModule } from '../module.js';
import { pressStop } from '../control_walk.js';     // what a switch's press does on a drop-down
import { normalizeField, fieldValue } from '../settings_fields.js';
import { createAI, DEFAULT_BASE_URL } from '../ai.js';
import { createGuideChat, AI_SOURCE, isLocalAddress, aiPrefs } from '../nimrod_ai.js';
import { avatarHtml, createAvatarCache } from '../avatar_display.js';
import { surprise, AVATAR_KEY } from '../avatar.js';
import { catImageURL } from '../cat_guide.js';
import { ownerFrom } from '../site_defaults.js';
import { sendToSite } from '../site_feed.js';
import { theirTheme, theirThemeOn, setTheirTheme, THEIR_WORDS } from '../their_theme.js';
import { themesWith } from '../theme.js';
import { mountTeamRoom } from '../team_room.js';
import { NUDGE_WORDS, nudgeLink, nudgePressed, readChats } from '../nudge.js';
import { DASHBOARD_GO_TOPIC } from '../dashboard_nest.js';
import { HOME_STATE_KEY, readHomeSettings } from '../home_dashboard.js';
import {
  PROFILE_TYPE, SEED_CHARACTERS, ROOM_TEMPLATES, ROOM_TEMPLATE_ORDER, VOICE_CHOICES, DEFAULT_VOICE, PORTRAITS,
  AI_STATE_KEY, NAME_MAX, PERSONA_MAX, GOOD_AT_MAX, voiceChoice, voiceData, allCharacters, readCharacterRow,
  withCharacter, withoutCharacter, createCharacter, editCharacter, copyCharacter, profileEntries, readSubject,
  openCharacterStore, ownDrawing, createRoomMaker, characterSystemPrompt, isTeamId, TEAM_LINE, TEAM_NO_TALK,
} from '../ai_characters.js';
import { createTalkWindow, TALK_WORDS, DELIVERY_TOPIC } from '../talk_window.js';

export const SUBJECT_KEY = 'subject';
export const DEFAULT_SUBJECT = Object.freeze({ kind: 'ai', id: 'nimrod' });
/** Who a panel with no stored subject shows (see the header): the viewer, else Nimrod. PURE. */
export function defaultSubject(viewerId = null) {
  return typeof viewerId === 'string' && viewerId ? { kind: 'person', id: viewerId } : { ...DEFAULT_SUBJECT };
}
export const PROFILE_VERB_TOPICS = Object.freeze({
  next: 'profile/next', prev: 'profile/prev', select: 'profile/select', back: 'profile/back',
});
// The card's face. In rem so the person's text size carries it; the panel's own "make it bigger" (the
// transport bar) enlarges the whole card. Not a setting, argued: one more row for a size that the two
// existing ways already change. 6rem is a face you read across a room on a 1080p screen, and still leaves
// a quarter panel room for the name and the buttons. [Guess, on Mike's list.]
export const FACE_SIZE = '6rem';
export const CHAT_FACE_SIZE = '2.4rem';
export const LOG_SHOWN = 20;            // the last turns drawn; the chat keeps nimrod_ai.js's KEEP_TURNS
// A remove is two presses; the first one waits this long for the second (then it is forgotten: inaction
// removes nothing).
export const REMOVE_ARM_MS = 6000;
// While an answer is on its way, "Quill is thinking…" with the seconds counted. After this long it also says why it can be
// slow: an answer from a loaded model starts within about ten seconds here, and one that has to load it first takes a minute or
// two (ai.js `warm` has the measurements).
export const SLOW_ANSWER_MS = 10000;
export const SLOW_ANSWER = 'The first answer takes longer, often a minute or two, while the AI starts up on this computer. The ones after it are quicker.';
export const PICK_WORDS = 'Choose somebody else…';
export const NO_ROOM_HERE = 'a room opens on a dashboard of your own, and this is not one (or you are not signed in). Sign in and put Profile on one of your dashboards to open it there.';
export const TEAM_WRITE_HELP = (n) => `A post in the team room, where you and the AIs that build this site write to each other. ${n} reads it when working, so an answer can take a while.`;
// Not "Talk": what answered would be another AI using the name (ai_characters.js TEAM_NO_TALK).
export const TEAM_NOT_LIVE = (n) => `${n} does not answer here live. What you write goes to the team room, and an answer takes minutes or longer.`;
export const TEAM_NONE_HERE = 'The team room opens here when the site’s owner is signed in. A screen’s own key does not open it.';

// The Call button's reasons, in words (Design's rule: dimmed, never hidden, says why).
// row 2.167 (2026-10-31): a screen places calls from its Call panel (modules/call.js), never from this card.
export const CALL_ON_SCREEN = 'On a screen, calls are placed from the Call panel. Elsewhere, from a phone or a computer, at /call.html.';
export const CALL_NOT_ALLOWED = 'This account may not call them. Whoever looks after their screens can share them with you, on their Remote tab.';
export const CALL_CHECKING = 'Checking whether this account may call them…';
export const CALL_HELP = 'A video or audio call to their screens, from this phone or computer.';
export const callURL = (personId) => `/call.html?person=${encodeURIComponent(personId)}`;

/** May this account call `personId`? PURE. The same people call_page.js offers: the account's own (`own`, from
 *  /api/people) and those shared with it by a live drive grant (`shared`, /api/drive/shared rows). true / false,
 *  or null while it cannot be told yet (a list still loading). */
export function mayCall(personId, { own = null, shared = null } = {}) {
  if (!personId) return false;
  if (Array.isArray(own) && own.some((p) => p && p.id === personId)) return true;
  if (Array.isArray(shared) && shared.some((p) => p && p.person_id === personId)) return true;
  return own === null || shared === null ? null : false;
}

/** Is this panel on a SCREEN (the real kiosk), where a call is never placed? PURE over the DOM it is handed.
 *  The kiosk draws its panels inside `.kiosk`; when it is only embedded in another page (Home, the modules
 *  page: module_try.js `mountEmbeddedKiosk`) that element also carries `.k-embed` and is not a screen.
 *  A panel not on a page yet, or on kiosk.html itself, counts as a screen: it offers nothing it cannot keep. */
export function onScreen(mount, pathname = (typeof location !== 'undefined' ? location.pathname : '')) {
  if (mount?.closest?.('.k-embed')) return false;
  if (mount?.closest?.('.kiosk')) return true;
  if (/\/kiosk\.html$/.test(String(pathname || ''))) return true;
  return !mount?.isConnected;
}
export const NO_LINKS_NOTE = 'Friends on other accounts will show here once accounts can be linked.';

export const PROFILE_SETTINGS = Object.freeze([
  { key: 'speak', label: 'Read the AI’s replies aloud', kind: 'toggle', default: true, level: 'standard',
    onLabel: 'Yes', offLabel: 'No — words only',
    help: 'The screen’s voice says the reply, in the voice chosen for the character, if this screen speaks.' },
]);
const FIELDS = PROFILE_SETTINGS.map((f) => normalizeField(f)).filter(Boolean);
export function profilePrefs(values = {}) {
  const out = {};
  for (const f of FIELDS) out[f.key] = fieldValue(f, values || {});
  return out;
}

/** What to tell somebody with no AI connected: the three ways, in plain words. */
export function connectHelpFor(name) {
  return `To talk to ${name}, connect an AI to this device (Connect an AI…, below, or “About” in Nimrod’s panel):`
    + ` free on this computer with Ollama (ollama.com: download a model such as qwen2.5:3b, and let this website use it`
    + ` with Ollama’s OLLAMA_ORIGINS setting; the address is ${DEFAULT_BASE_URL});`
    + ' or any online service that speaks the OpenAI API, free or with your own key (its address, a model name and the key;'
    + ' the key stays in this browser and goes only to that address). Nothing is sent anywhere until you talk.';
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** An AI character's face: the portrait the site ships, or its drawn one. Shared with the page's list of AIs (people.js). */
export function characterFace(c, { size = FACE_SIZE, animate = true, context = null } = {}) {
  if (c.portrait && PORTRAITS[c.portrait]) {
    return `<img src="${esc(catImageURL(PORTRAITS[c.portrait].pose))}" alt="" style="width:${size};height:${size}" data-pf-portrait="${esc(c.portrait)}">`;
  }
  // A character's face is not somebody else's own avatar, so "show other people's avatars" does not
  // hide it; whether it MOVES still follows every rule a person's face does (avatarMotion).
  return avatarHtml({ show: 'drawn', drawn: c.avatar.drawn }, { size, animate, personId: `ai:${c.id}`,
    context: { ...(context || {}), othersShow: true } });
}

// Every colour is a theme token; sizes in rem.
const STYLE = `
.pf-root{box-sizing:border-box;height:100%;overflow:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px;color:var(--text);font:inherit}
.pf-card{display:flex;align-items:center;gap:14px}
.pf-face{flex:0 0 auto;display:flex;align-items:center;justify-content:center}
.pf-face img{display:block;object-fit:contain}
.pf-initial{display:flex;align-items:center;justify-content:center;border-radius:50%;background:var(--surface-alt);
  color:var(--text-strong);font-weight:700;font-size:2.4rem}
.pf-name{font-size:1.3rem;color:var(--text-strong)}
.pf-line{margin:2px 0 0;color:var(--text)}
.pf-kind{color:var(--text-muted);font-size:.9rem}
.pf-btns{display:flex;flex-wrap:wrap;gap:8px}
.pf-btn.is-warn{border:2px solid var(--scan-ring, var(--highlight))}
.pf-btn[aria-pressed="true"]{background:var(--see-btn-on,var(--surface-alt));font-weight:700}
.pf-list{display:flex;flex-direction:column;gap:6px;margin:0;padding:0;list-style:none}
.pf-list .pf-btn{width:100%;display:flex;align-items:center;gap:10px}
.pf-list small{color:var(--text-muted)}
.pf-h{margin:6px 0 0;font-size:1rem;color:var(--text-strong)}
.pf-note,.pf-status{margin:0;color:var(--text-muted)}
.pf-help,.pf-box{padding:8px 10px;border-radius:10px;border:1px solid var(--border);background:var(--surface)}
.pf-box label{display:block;margin:6px 0 2px;color:var(--text-muted)}
.pf-box input,.pf-box textarea,.pf-box select,.pf-row input{box-sizing:border-box;width:100%;min-height:44px;padding:8px 10px;border-radius:10px;
  border:1px solid var(--border);background:var(--surface);color:var(--text);font:inherit}
.pf-box textarea{min-height:6em}
.pf-row{display:flex;gap:8px;align-items:stretch}
.pf-log{display:flex;flex-direction:column;gap:6px;max-height:40vh;overflow:auto}
.pf-msg{margin:0;padding:6px 10px;border-radius:10px;line-height:1.4;background:var(--surface)}
.pf-msg.is-user{align-self:flex-end;background:var(--surface-alt)}
.pf-msg.is-failed{opacity:.6}
.pf-msg b{margin-right:4px}
.pf-team{flex:1 1 auto;min-height:0}
`;

registerModule(
  { type: PROFILE_TYPE, title: 'Profile', core: 'new', dependsOn: 'none', importance: 'normal',
    description: 'A person or an AI character, shown as a card. It has their face, their name and what you can do with them, such as talk to an AI or visit its room.',
    settings: PROFILE_SETTINGS },
  (ctx) => {
    const { mount } = ctx;
    let root = null;
    let look = null;              // this panel in the theme of the character shown (their_theme.js)
    let torn = false;
    let prefs = profilePrefs({});
    let subject = { ...DEFAULT_SUBJECT };
    let view = 'card';            // 'card' | 'pick' | 'edit' | 'talk' | 'team' (the team room, team_room.js)
    let whys = [];                // why each gray button on the card is gray, in words under them
    let cursor = 0;
    let notice = '';
    let store = null;             // ai_characters.js openCharacterStore
    let row = {};                 // the person's characters row, as last read
    let aiRow = null;             // nimrod_ai.js's record: "your AI"'s name and persona, for the Nimrod card
    let people = null;            // [{ id, name }] once asked; null = not asked / not available
    let peopleAsked = false;      // loadPeople has answered (people may still be null: none to be had)
    let peopleNote = '';
    let shared = null;            // /api/drive/shared rows, for Call (mayCall); null = not asked yet
    let sharedAsking = false;
    let homes = new Map();        // person id -> homeId | null (read once each)
    let avatars = null;           // avatar_display.js cache, for people's faces (made on first need)
    let draft = null;             // the edit form: { mode, id?, name, persona, goodAt, drawn, faceN, voice, room }
    let ownFace = null;           // the viewer's own drawn avatar, for "Use my own avatar's face"
    let removeArmed = null, removeTimer = null;
    let visiting = null;          // the room id being made right now
    const offs = [];
    let offState = null;

    // ---- the AI (only woken by a press) --------------------------------------------------------------
    let aiClient = null;
    const ai = () => aiClient || (aiClient = ctx.ai || createAI());
    let status = { state: 'unchecked', model: '', reason: '' };
    let chat = null, chatFor = null;
    let thinking = false, inflight = null, sendChain = Promise.resolve();
    let saidId = null;
    let setupOpen = false;
    let since = 0, tick = null;   // when the question was sent, and the seconds counted beside "thinking"
    let warming = false;          // the model is being loaded before the first question
    let talk = null;              // the microphone (talk_window.js), made when a conversation opens
    let team = null, teamHost = null;

    const stateGet = () => { try { return ctx.state?.get?.() || {}; } catch { return {}; } };
    const stateSet = (patch) => { try { ctx.state?.set?.(patch); } catch { /* a preview with no state */ } };
    const viewerId = () => { try { return ctx.personId || null; } catch { return null; } };
    function publish(topic, payload) { try { ctx.bus?.publish?.(topic, payload); } catch (err) { console.error('profile: publish', err); } }

    const characters = () => allCharacters(row, { aiRow, team: owner === true });
    // THE AIS THAT BUILD THE SITE show to its owner only (ai_characters.js TEAM_CHARACTERS). Asked once, and only when it
    // matters: on "Who…", or when this panel was left showing one of them.
    let owner = null, ownerAsking = null;   // null = not known
    let chats = {};                         // where each of their chats is, for Nudge (nudge.js): the owner's only
    async function readNudges() { if (owner === true && !torn) chats = await readChats({ user: ctx.user || null, ...(ctx.fetchImpl ? { fetchImpl: ctx.fetchImpl } : {}) }); }
    function askOwner() {
      if (owner !== null) return Promise.resolve();
      ownerAsking = ownerAsking || sendToSite('GET', '/api/me', undefined, { user: ctx.user || null, ...(ctx.fetchImpl ? { fetchImpl: ctx.fetchImpl } : {}) })
        .then((r) => { if (r.ok) owner = ownerFrom(r.body); }, () => {}).then(readNudges).then(() => { ownerAsking = null; if (!torn) render(); });
      return ownerAsking;
    }
    const currentChar = () => (subject.kind === 'ai' ? characters().find((c) => c.id === subject.id) || null : null);
    const currentPerson = () => (subject.kind === 'person' ? (people || []).find((p) => p.id === subject.id) || { id: subject.id, name: '' } : null);

    async function ensureStore() {
      if (store) return store;
      store = await openCharacterStore(ctx);
      if (torn) { store.destroy(); return store; }
      row = store.get() || {};
      return store;
    }
    async function readAIRow() {
      const pid = viewerId();
      if (!pid || typeof ctx.makePersonState !== 'function') return;
      let h = null;
      try { h = ctx.makePersonState(pid, AI_STATE_KEY); } catch { h = null; }
      if (!h) return;
      try { await h.load?.(); aiRow = h.get?.() || null; } catch { aiRow = null; } finally { try { h.destroy?.(); } catch { /* gone */ } }
    }
    async function loadPeople() {
      if (typeof ctx.profiles?.people !== 'function') { people = null; peopleNote = ''; peopleAsked = true; return; }
      try { people = (await ctx.profiles.people()) || []; peopleNote = ''; }
      catch { people = null; peopleNote = 'The people on this account could not be read just now.'; }
      peopleAsked = true;
    }
    // Who else's screens this account may use (a drive grant), for Call. Asked once, and only off a screen
    // for a person who is not one of the account's own (whom it may always call). No list = nobody shared.
    function loadShared() {
      if (shared !== null || sharedAsking) return;
      if (typeof ctx.profiles?.sharedWithMe !== 'function') { shared = []; return; }
      sharedAsking = true;
      Promise.resolve().then(() => ctx.profiles.sharedWithMe())
        .then((r) => { shared = Array.isArray(r) ? r : []; }, () => { shared = []; })
        .then(() => { sharedAsking = false; if (!torn) render(); });
    }
    let peopleAsking = false;
    function askPeople() {
      if (peopleAsking) return;
      peopleAsking = true;
      loadPeople().finally(() => { peopleAsking = false; if (!torn) render(); });
    }
    const callable = (pid) => mayCall(pid, { own: Array.isArray(people) ? people : (peopleAsked ? [] : null), shared });
    const callButton = (p) => {
      // The kiosk says so when it can (ctx.isScreen); otherwise the page is read (`onScreen`).
      if (typeof ctx?.isScreen === 'boolean' ? ctx.isScreen : onScreen(mount)) return btn('call', 'Call', { disabled: true, help: CALL_ON_SCREEN });
      const may = callable(p.id);
      if (may === null) { if (peopleAsked) loadShared(); else askPeople(); return btn('call', 'Call', { disabled: true, help: CALL_CHECKING }); }
      if (!may) return btn('call', 'Call', { disabled: true, help: CALL_NOT_ALLOWED });
      return `<a class="n-btn is-left pf-btn" data-pf-stop data-pf-do="call" data-pf-id="${esc(p.id)}" href="${esc(callURL(p.id))}"
        title="${esc(CALL_HELP)}" data-help="${esc(CALL_HELP)}">Call</a>`;
    };
    async function homeOf(pid) {
      if (homes.has(pid)) return homes.get(pid);
      homes.set(pid, undefined);
      let id = null;
      if (typeof ctx.makePersonState === 'function') {
        let h = null;
        try { h = ctx.makePersonState(pid, HOME_STATE_KEY); } catch { h = null; }
        if (h) { try { await h.load?.(); id = readHomeSettings(h.get?.() || {}).homeId; } catch { id = null; } finally { try { h.destroy?.(); } catch { /* gone */ } } }
      }
      homes.set(pid, id);
      return id;
    }
    function avatarCache() {
      if (avatars || typeof ctx.makePersonState !== 'function') return avatars;
      avatars = createAvatarCache({ makePersonState: ctx.makePersonState, user: ctx.user || null,
        context: () => { try { return ctx.avatarContext?.() || null; } catch { return null; } } });
      offs.push(avatars.subscribe(() => render()));
      return avatars;
    }

    // ---- faces ----------------------------------------------------------------------------------------
    function faceOf(entry, size = FACE_SIZE) {
      const px = `width:${size};height:${size}`;
      if (entry.kind === 'ai') {
        const c = characters().find((x) => x.id === entry.id);
        if (!c) return '';
        let context = null;
        try { context = ctx.avatarContext?.() || null; } catch { context = null; }
        return characterFace(c, { size, context });
      }
      const cache = avatarCache();
      const html = cache ? avatarHtml(cache.get(entry.id), { size, animate: size === FACE_SIZE, personId: entry.id }) : '';
      if (html) return html;
      const n = (entry.name || '?').trim().charAt(0).toUpperCase() || '?';
      return `<span class="pf-initial" aria-hidden="true" style="${px}">${esc(n)}</span>`;
    }

    // ---- views ----------------------------------------------------------------------------------------
    // A gray button says why ON THE CARD (Mike, 2026-12-23: gray, "with no reason shown"): a title is seen only by a mouse
    // that waits over it, never by a finger or a switch.
    const btn = (doWhat, label, { help = '', id = null, disabled = false, extra = '', warn = false } = {}) => {
      if (disabled && help) whys.push(`${label}: ${esc(help)}`);
      return `<button type="button" class="n-btn is-left pf-btn${warn ? ' is-warn' : ''}" data-pf-stop data-pf-do="${doWhat}"${id != null ? ` data-pf-id="${esc(id)}"` : ''}
        ${disabled ? 'disabled' : ''} ${help ? `title="${esc(help)}" data-help="${esc(help)}"` : ''} ${extra}>${label}</button>`;
    };
    const micBtn = () => btn('mic', talk?.on() ? TALK_WORDS.stop : TALK_WORDS.start, { help: TALK_WORDS.help, extra: `aria-pressed="${!!talk?.on()}"` });
    const micHint = () => (talk?.hint() ? `<p class="pf-note" data-pf-mic-hint role="status">${esc(talk.hint())}</p>` : '');

    const lookBtn = (c) => (look?.offered() ? btn('look', esc(theirThemeOn() ? THEIR_WORDS.off : THEIR_WORDS.on(c.name)),
      { help: 'The colors of this card and its conversation. Your own High contrast and size of words stay as they are.' }) : '');

    function roomsMakeable() {
      const p = ctx.profiles;
      return !!(p && typeof p.create === 'function' && typeof p.addModule === 'function' && typeof ctx.nestMakeState === 'function');
    }

    function cardHTML() {
      if (subject.kind === 'ai') {
        const c = currentChar();
        if (!c) {
          return `<p class="pf-note">This character is not on this screen any more (it may have been removed).</p>
            <div class="pf-btns">${btn('pick', PICK_WORDS, { help: 'Choose who this panel shows.' })}</div>`;
        }
        const rooms = c.rooms.map((r) => btn('visit', visiting === r.id ? `Opening ${esc(r.name)}…` : `Visit ${esc(r.name)}`, {
          id: r.id, disabled: !roomsMakeable() || !!visiting,
          help: visiting ? '' : roomsMakeable() ? `Open ${c.name}’s ${r.name.toLowerCase()} as a dashboard. It is made the first time you press this.`
            : NO_ROOM_HERE })).join('');
        const mine = !c.seed;
        const armed = removeArmed === c.id;
        return `
          <div class="pf-card">
            <div class="pf-face">${faceOf({ kind: 'ai', id: c.id })}</div>
            <div><b class="pf-name" data-pf-name>${esc(c.name)}</b>${c.pronouns ? ` <small data-pf-pronouns>${esc(c.pronouns)}</small>` : ''}<p class="pf-line" data-pf-line>${esc(c.goodAt)}</p>
              <div class="pf-kind">${c.team ? TEAM_LINE : mine ? 'Your AI character' : 'AI character'}</div></div></div>
          <div class="pf-btns">
            ${c.team ? nudgeLink(c, chats, `class="n-btn is-left pf-btn" data-pf-stop data-pf-do="nudge" title="${esc(NUDGE_WORDS.say)}" data-help="${esc(NUDGE_WORDS.say)}"`) || btn('nudge-setup', NUDGE_WORDS.setUp(esc(c.name)), { help: NUDGE_WORDS.say }) : ''}
            ${c.team ? btn('team', `Write to ${esc(c.name)}`, { help: TEAM_WRITE_HELP(c.name) }) : btn('talk', `Talk to ${esc(c.name)}`, c.talk === false ? { disabled: true, help: TEAM_NO_TALK(c.name) } : { help: `A conversation with ${c.name}, through the AI connected to this device.` })}
            ${rooms}
            ${lookBtn(c)}
          </div>
          ${c.team ? `<p class="pf-note" data-pf-team-note>${esc(TEAM_NOT_LIVE(c.name))}</p>` : ''}
          <div class="pf-btns">
            ${mine ? btn('edit', 'Change', { help: `Change ${c.name}’s name, way of talking, face, voice or room.` }) : ''}
            ${btn('copy', mine ? 'Copy' : 'Copy to make your own', { help: mine ? 'Make another one from this one.' : 'A copy of your own, to change however you like. This one stays as it is.' })}
            ${mine ? btn('remove', armed ? `Press again to remove ${esc(c.name)}` : 'Remove', { warn: armed, help: 'Press twice to remove. A dashboard already made for its room stays.' }) : ''}
            ${btn('pick', PICK_WORDS, { help: 'Choose who this panel shows.' })}
          </div>`;
      }
      const p = currentPerson();
      const you = viewerId() && p.id === viewerId();
      const home = homes.get(p.id);
      return `
        <div class="pf-card">
          <div class="pf-face">${faceOf({ kind: 'person', id: p.id, name: p.name })}</div>
          <div><b class="pf-name" data-pf-name>${esc(p.name || 'Somebody')}</b><p class="pf-line" data-pf-line>${you ? 'You' : 'On this account'}</p>
            <div class="pf-kind">Person</div></div></div>
        <div class="pf-btns">
          ${callButton(p)}
          ${btn('visit-home', home === undefined ? 'Their Home…' : you ? 'Visit your Home' : 'Visit their Home', {
            disabled: !home, help: home ? 'Open the Home they made.' : home === null ? 'No Home made yet.' : 'Looking for their Home…' })}
          ${btn('pick', PICK_WORDS, { help: 'Choose who this panel shows.' })}
        </div>`;
    }

    function teamHTML() {
      const n = currentChar()?.name || 'the team';
      return `<div class="pf-btns">${btn('back-card', currentChar() ? `‹ Back to ${esc(n)}’s profile` : '‹ Back', { help: 'Back to the card. What is in the room stays there.' })}<span data-pf-mic>${micBtn()}</span></div>
        <div data-pf-team-said></div>`;
    }

    function pickHTML() {
      const entries = profileEntries({ people: people || [], characters: characters(), viewerId: viewerId() });
      const row1 = (e) => `<li><button type="button" class="n-btn is-left pf-btn" data-pf-stop data-pf-do="choose" data-pf-id="${esc(`${e.kind}:${e.id}`)}"
          aria-pressed="${subject.kind === e.kind && subject.id === e.id}">
          <span class="pf-face">${faceOf(e, CHAT_FACE_SIZE)}</span><span><b>${esc(e.name)}</b><br><small>${esc(e.line || '')}</small></span></button></li>`;
      const persons = entries.filter((e) => e.kind === 'person');
      const ais = entries.filter((e) => e.kind === 'ai');
      return `
        <div class="pf-btns">${btn('close', '‹ Back', { help: 'Back to the card.' })}</div>
        <h3 class="pf-h">People on this account</h3>
        ${persons.length ? `<ul class="pf-list">${persons.map(row1).join('')}</ul>`
          : `<p class="pf-note">${esc(peopleNote || (people === null ? 'Sign in to see the people on your account.' : 'Nobody yet.'))}</p>`}
        <p class="pf-note">${esc(NO_LINKS_NOTE)}</p>
        <h3 class="pf-h">AI characters</h3>
        <ul class="pf-list">${ais.map(row1).join('')}</ul>
        <div class="pf-btns">${btn('new', 'Make a new character', { help: 'Your own: a name, how it talks, a face, a voice and a room.' })}</div>`;
    }

    function editHTML() {
      const d = draft;
      const tpl = ROOM_TEMPLATES[d.room] || ROOM_TEMPLATES.plain;
      return `
        <div class="pf-btns">${btn('cancel-edit', '‹ Cancel', { help: 'Leave without saving.' })}</div>
        <div class="pf-card"><div class="pf-face">${avatarHtml({ show: 'drawn', drawn: d.drawn }, { size: FACE_SIZE, animate: false, context: { othersShow: true } })}</div>
          <div class="pf-btns" style="flex-direction:column">
            ${btn('face', 'Another face', { help: 'A different drawn face, picked at random. The Avatar maker is where you draw a person.' })}
            ${ownFace ? btn('myface', 'Use my own avatar’s face', { help: 'The face you drew for yourself, for a character that is you.' }) : ''}
          </div></div>
        <div class="pf-box">
          <label for="pf-f-name">Name</label><input id="pf-f-name" data-pf-field="name" maxlength="${NAME_MAX}" value="${esc(d.name)}">
          <label for="pf-f-persona">How it talks, in your words</label>
          <textarea id="pf-f-persona" data-pf-field="persona" maxlength="${PERSONA_MAX}">${esc(d.persona)}</textarea>
          <label for="pf-f-good">What it is good at (one line)</label><input id="pf-f-good" data-pf-field="goodAt" maxlength="${GOOD_AT_MAX}" value="${esc(d.goodAt)}">
          <label for="pf-f-theme">Its theme: how it looks when you talk to it, and its room</label>
          <select id="pf-f-theme" data-pf-field="theme"><option value="">None: the look around it</option>${themesWith(d.theme).map((t) => `<option value="${esc(t.id)}"${t.id === d.theme ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}</select>
        </div>
        <div class="pf-btns">
          ${btn('voice', `Voice: ${esc(voiceChoice(d.voice).label)}`, { help: 'How its replies sound, when this screen speaks. A voice trained on recordings is not built.' })}
          ${btn('room', `Room: ${esc(tpl.name)}`, { help: 'What is in its room. Press to step through the choices.' })}
          ${btn('save-edit', 'Save', { help: 'Keep it. It is yours, on your profile.' })}
        </div>`;
    }

    function hostOf(url) { try { return new URL(url).host; } catch { return String(url || ''); } }
    function statusText(name) {
      switch (status.state) {
        case 'checking': return `Looking for the AI that answers for ${name}…`;
        case 'ok': { if (warming) return `Starting ${status.model} on this computer. You can type now: ${name} answers once it has started.`; let s; try { s = ai().settings(); } catch { s = {}; } return `Connected: ${status.model} at ${hostOf(s.baseUrl)}.${status.reason ? ` ${status.reason}` : ''}`; }
        case 'needs-model': return status.reason;
        case 'none': return `No AI is answering. ${status.reason}`;
        default: return 'Not connected yet.';
      }
    }
    function talkHTML() {
      const c = currentChar();
      if (!c) return cardHTML();
      const n = c.name;
      const log = chat ? chat.log().slice(-LOG_SHOWN).map((m) => `<p class="pf-msg ${m.role === 'user' ? 'is-user' : ''} ${m.failed ? 'is-failed' : ''}">`
        + `<b>${esc(m.role === 'user' ? 'You' : n)}:</b>${esc(m.text)}</p>`).join('') : '';
      const noAI = status.state === 'none' || status.state === 'needs-model';
      let s = {}; let keySaved = false;
      try { s = ai().settings(); keySaved = !!ai().hasKey?.(); } catch { /* defaults */ }
      return `
        <div class="pf-card"><div class="pf-face">${faceOf({ kind: 'ai', id: c.id }, CHAT_FACE_SIZE)}</div><b class="pf-name">${esc(n)}</b></div>
        <div class="pf-btns">${btn('back-card', `‹ Back to ${esc(n)}’s profile`, { help: 'Back to the card. The conversation is kept while this panel is open.' })}${lookBtn(c)}</div>
        <p class="pf-status" data-pf-status role="status">${esc(statusText(n))}</p>
        ${noAI ? `<p class="pf-help" data-pf-help>${esc(connectHelpFor(n))}</p>` : ''}
        <div class="pf-log" data-pf-log aria-live="polite">${log}${thinking ? `<p class="pf-msg" data-pf-thinking>${esc(n)} is thinking…</p>` : ''}</div>
        ${thinking ? `<p class="pf-note" data-pf-wait aria-hidden="true"></p>${isLocalAddress(s.baseUrl) ? `<p class="pf-note" data-pf-slow role="status"></p>` : ''}` : ''}
        ${notice ? `<p class="pf-note" data-pf-notice>${esc(notice)}</p>` : ''}
        <div class="pf-row"><input data-pf-field="say" aria-label="${esc(`Type to ${n}`)}" placeholder="${esc(`Type to ${n}…`)}" maxlength="4000">
          ${btn('send', 'Send', { help: `Send what you typed to ${n}.` })}</div>
        ${micHint()}
        <div class="pf-btns">
          ${micBtn()}
          ${thinking ? btn('stop', 'Stop', { help: 'Stop waiting for this answer.' }) : ''}
          ${btn('setup', 'Connect an AI…', { help: 'Choose which AI answers on this device. Give its address, a model (which AI to use there) and your own key.', extra: `aria-expanded="${setupOpen}"` })}
        </div>
        ${setupOpen ? `<div class="pf-box" data-pf-setup>
          <label for="pf-f-url">AI address (this device)</label><input id="pf-f-url" data-pf-field="baseUrl" type="url" spellcheck="false" value="${esc(s.baseUrl || DEFAULT_BASE_URL)}">
          <label for="pf-f-model">Model (blank: choose one on this computer automatically)</label><input id="pf-f-model" data-pf-field="model" spellcheck="false" value="${esc(s.model || '')}">
          <label for="pf-f-key">Your own key, if the service needs one (kept in this browser only)</label>
          <input id="pf-f-key" data-pf-field="key" type="password" autocomplete="off" placeholder="${keySaved ? 'A key is saved' : 'None'}">
          <div class="pf-btns" style="margin-top:8px">${btn('savesetup', 'Save and try again', { help: 'Keep these and ask the AI again.' })}</div></div>` : ''}`;
    }

    // (2026-12-27) The theme's drop-down is a stop too, and the list of choices a press on it opens after it.
    function stops() { return root ? [...root.querySelectorAll('[data-pf-stop], select[data-pf-field], select[data-pf-field] + .aip button')].filter((b) => !b.disabled) : []; }
    function paintCursor() {
      const list = stops();
      for (const b of root?.querySelectorAll('.is-scan') || []) b.classList.remove('is-scan');
      if (!list.length) return;
      cursor = ((cursor % list.length) + list.length) % list.length;
      list[cursor].classList.add('is-scan');
    }
    function render() {
      if (!root || torn) return;
      const doc = root.ownerDocument;
      const active = doc.activeElement;
      const hadFocus = !!active && root.contains(active);
      const focusField = hadFocus ? active.dataset?.pfField || null : null;
      const kept = {};
      for (const el of root.querySelectorAll('[data-pf-field]')) kept[el.dataset.pfField] = el.value;
      if (draft) for (const k of ['name', 'persona', 'goodAt', 'theme']) if (k in kept) draft[k] = kept[k];
      look?.set(view === 'card' || view === 'talk' || view === 'team' ? currentChar()?.theme : '');
      if (view === 'team' && teamHost?.parentElement === root) {      // drawn already: only the microphone and a line change
        root.querySelector('[data-pf-mic]').innerHTML = `${micBtn()}`;
        root.querySelector('[data-pf-team-said]').innerHTML = `${micHint()}${notice ? `<p class="pf-note" data-pf-notice role="status">${esc(notice)}</p>` : ''}`;
        paintCursor();
        return;
      }
      // A press in a conversation is about something else on the dashboard: the Settings panel stays with that (kiosk.js notePicked).
      root.toggleAttribute('data-not-picked', view === 'talk' || view === 'team');
      whys = [];
      const html = view === 'team' ? teamHTML() : view === 'pick' ? pickHTML() : view === 'edit' && draft ? editHTML() : view === 'talk' ? talkHTML() : cardHTML();
      root.innerHTML = `${html}${notice && view !== 'talk' ? `<p class="pf-note" data-pf-notice role="status">${esc(notice)}</p>` : ''}`;
      look?.place();
      if (view === 'team') root.append(teamHost);
      if (view === 'card' && whys.length) {
        const p = doc.createElement('p');
        p.className = 'pf-note'; p.dataset.pfWhy = '';
        p.innerHTML = [...new Set(whys)].join('<br>');
        root.append(p);
      }
      countUp();
      for (const el of root.querySelectorAll('[data-pf-field]')) {
        const k = el.dataset.pfField;
        if (k in kept && !['name', 'persona', 'goodAt', 'theme'].includes(k)) el.value = kept[k];
      }
      paintCursor();
      if (hadFocus) {
        const f = (focusField && root.querySelector(`[data-pf-field="${focusField}"]`)) || stops()[0];
        try { f?.focus?.({ preventScroll: true }); } catch { /* not focusable */ }
      }
    }

    // ---- talking ----------------------------------------------------------------------------------------
    function chatOf(c) {
      if (chat && chatFor === c.id) return chat;
      chatFor = c.id;
      chat = createGuideChat({
        ai: { chat: (...a) => ai().chat(...a) },
        // THE PERSONA, through nimrod_ai.js's own seam: its `prefs` are a name and a persona.
        prefs: () => { const x = currentChar() || c; return { name: x.name, persona: x.persona }; },
        // A character has no guide to move and nothing to press for it: no actions.
        actions: () => [],
        // The prompt a character should get (ai_characters.js), through createGuideChat's `system` option.
        system: (o) => characterSystemPrompt(currentChar() || c, o),
        model: () => status.model,
      });
      return chat;
    }
    async function checkStatus() {
      status = { ...status, state: 'checking', reason: '' };
      render();
      let s;
      try { s = ai().settings(); } catch { s = { baseUrl: DEFAULT_BASE_URL, model: '' }; }
      // A remote address is never given a model by itself (nimrod.js: it could spend somebody's money).
      if (!isLocalAddress(s.baseUrl) && !s.model) {
        status = { state: 'needs-model', model: '', reason: `Under Connect an AI, type the name of the model to use at ${s.baseUrl}.` };
        render(); return status;
      }
      let r;
      try { r = await ai().resolveModel(s.model || ''); } catch (err) { r = { ok: false, reason: String(err?.message || err) }; }
      if (torn) return status;
      if (!r?.ok) status = { state: 'none', model: '', reason: r?.reason || 'The AI did not answer.' };
      else if (r.fellBack && !isLocalAddress(s.baseUrl)) status = { state: 'needs-model', model: '', reason: `That service has no model called “${s.model}”.` };
      else status = { state: 'ok', model: r.model, reason: r.fellBack ? `“${s.model}” is not on this computer, so ${r.model} is answering.` : '' };
      render();
      return status;
    }
    // THE MODEL IS LOADED WHEN THE CONVERSATION OPENS, not at the first question (Mike waited over a minute for "hi").
    // AGAINST: it takes memory even if nothing is then said; somebody who opened a conversation is about to say something, and
    // Ollama lets it go again by itself. Only on this computer: no words are sent, and nothing that could cost money.
    async function getReady() {
      const st = status.state === 'ok' ? status : await checkStatus();
      let local = false;
      try { local = isLocalAddress(ai().settings().baseUrl); } catch { /* not known: leave it */ }
      if (torn || st.state !== 'ok' || !local || typeof ai().warm !== 'function' || warming) return;
      warming = true; render();
      try { await ai().warm(st.model); } catch { /* the question will say what is wrong */ }
      warming = false;
      if (!torn) render();
    }
    function countUp() {
      if (!thinking) return;
      const s = Math.floor((Date.now() - since) / 1000);
      const w = root?.querySelector('[data-pf-wait]'), slow = root?.querySelector('[data-pf-slow]');
      if (w) w.textContent = s < 60 ? `${s} seconds` : `${Math.floor(s / 60)} min ${s % 60} s`;
      if (slow && !slow.textContent && Date.now() - since >= SLOW_ANSWER_MS) slow.textContent = SLOW_ANSWER;
    }
    function openMic() {
      if (talk) return;
      talk = createTalkWindow({ bus: ctx.bus, source: AI_SOURCE, instanceId: ctx.instanceId || null, idleMs: () => aiPrefs(aiRow || {}).listenMs,
        onChange: () => { if (!torn) render(); },
        // To a character it is sent, as Nimrod's is. In the team room it goes in the box to be read first: a post stays.
        onText: (t) => {
          if (view === 'talk') { sendText(t); return; }
          const el = view === 'team' ? teamHost?.querySelector('[data-tr-text]') : null;
          if (el) el.value = `${el.value.trim()} ${t}`.trim();
        } });
    }
    function shutMic() { talk?.destroy(); talk = null; }
    // THE TEAM ROOM, IN THIS PANEL (team_room.js): writing to one of the AIs that build the site, beside whatever else is on
    // the dashboard. Kept across a redraw, so a half-written post is not lost.
    function openTeam({ meet = false } = {}) {
      if (team) return;
      teamHost = mount.ownerDocument.createElement('div');
      teamHost.className = 'pf-team';
      team = mountTeamRoom(teamHost, { meet, user: ctx.user || null, ...(ctx.fetchImpl ? { fetchImpl: ctx.fetchImpl } : {}) });
      team.ready.then(() => { if (!torn && team && teamHost.hidden) { notice = TEAM_NONE_HERE; render(); } }, () => {});
    }
    function shutTeam() { team?.destroy(); team = null; teamHost = null; }
    function sendText(text) {
      const t = String(text || '').trim();
      if (!t) return sendChain;
      sendChain = sendChain.then(() => doSend(t)).catch((err) => console.error('profile: send', err));
      return sendChain;
    }
    async function doSend(t) {
      const c = currentChar();
      if (torn || !c) return;
      if (status.state !== 'ok') await checkStatus();
      if (torn) return;
      if (status.state !== 'ok') { notice = ''; render(); return; }
      notice = '';
      thinking = true; since = Date.now();
      inflight = new AbortController();
      clearInterval(tick); tick = setInterval(countUp, 1000);
      render();
      const r = await chatOf(c).send(t, { signal: inflight.signal });
      thinking = false; inflight = null; clearInterval(tick);
      if (torn) return;
      if (!r.ok) { if (!r.cancelled) { notice = r.reason; if (r.noAI) status = { ...status, state: 'none' }; } render(); return; }
      render();
      speak(r.say, c);
    }
    function speak(text, c) {
      if (saidId != null) { try { ctx.output?.cancel?.(saidId); } catch { /* said */ } saidId = null; }
      if (!prefs.speak || !text || typeof ctx.output?.say !== 'function') return;
      const data = voiceData(c);
      try { saidId = ctx.output.say(text, { source: AI_SOURCE, ...(data ? { data } : {}) }); talk?.hold(Math.min(30000, 2000 + 80 * text.length)); } catch (err) { console.error('profile: say', err); }
    }
    function saveSetup() {
      const f = (k) => root?.querySelector(`[data-pf-field="${k}"]`)?.value ?? '';
      try {
        ai().setSettings?.({ baseUrl: f('baseUrl'), model: f('model') });
        const key = f('key');
        if (key.trim()) ai().setKey?.(key);
      } catch (err) { console.error('profile: AI settings', err); }
      const k = root?.querySelector('[data-pf-field="key"]');
      if (k) k.value = '';
      setupOpen = false;
      status = { state: 'unchecked', model: '', reason: '' };
      checkStatus();
    }

    // ---- the person's own characters ---------------------------------------------------------------------
    async function saveRow(next) {
      await ensureStore();
      row = next;
      store.set(next);
      await store.flush?.();
    }
    function setSubject(s) {
      subject = s;
      stateSet({ [SUBJECT_KEY]: { ...s } });
      if (s.kind === 'person') homeOf(s.id).then(() => { if (!torn) render(); });
    }
    async function startEdit(c) {
      draft = c
        ? { mode: 'edit', id: c.id, name: c.name, persona: c.persona, goodAt: c.goodAt, drawn: c.avatar.drawn, faceN: 0, voice: c.voice, theme: c.theme || '', room: c.rooms[0]?.template || 'plain', faceChanged: false }
        : { mode: 'new', name: '', persona: '', goodAt: '', drawn: surprise(`new:${Date.now()}`), faceN: 0, voice: DEFAULT_VOICE, theme: '', room: 'plain', faceChanged: true };
      view = 'edit'; cursor = 0;
      // "An avatar that looks like me": the viewer's own drawing, if they made one (a record read).
      ownFace = null;
      const pid = viewerId();
      if (pid && typeof ctx.makePersonState === 'function') {
        let h = null;
        try { h = ctx.makePersonState(pid, AVATAR_KEY); } catch { h = null; }
        if (h) { try { await h.load?.(); ownFace = ownDrawing(h.get?.() || {}); } catch { ownFace = null; } finally { try { h.destroy?.(); } catch { /* gone */ } } }
      }
      render();
    }
    async function saveEdit() {
      render();          // takes what was typed into `draft`
      const d = draft;
      await ensureStore();
      const cur = store.get() || row;
      let rec;
      if (d.mode === 'new') {
        rec = createCharacter({ name: d.name, persona: d.persona, goodAt: d.goodAt, drawn: d.drawn, voice: d.voice, theme: d.theme, room: d.room }, { owner: viewerId() });
      } else {
        const was = readCharacterRow(cur).characters.find((c) => c.id === d.id);
        const r = editCharacter(was, { name: d.name, persona: d.persona, goodAt: d.goodAt, voice: d.voice, theme: d.theme, room: d.room, ...(d.faceChanged ? { drawn: d.drawn } : {}) });
        if (!r.ok) { notice = r.reason; view = 'card'; render(); return; }
        rec = r.rec;
      }
      const w = withCharacter(cur, rec);
      if (w.error) { notice = w.error; render(); return; }
      await saveRow(w.row);
      draft = null; view = 'card';
      setSubject({ kind: 'ai', id: rec.id });
      notice = d.mode === 'new' ? `${rec.name} is made. It is yours, on your profile.` : `${rec.name} is saved.`;
      render();
    }
    async function copyNow() {
      const c = currentChar();
      if (!c) return;
      await ensureStore();
      const rec = copyCharacter(c, { owner: viewerId() });
      const w = withCharacter(store.get() || row, rec);
      if (w.error) { notice = w.error; render(); return; }
      await saveRow(w.row);
      setSubject({ kind: 'ai', id: rec.id });
      notice = `${rec.name} is yours: change anything with Change.`;
      render();
    }
    async function removeNow() {
      const c = currentChar();
      if (!c || c.seed) return;
      if (removeArmed !== c.id) {
        removeArmed = c.id;
        clearTimeout(removeTimer);
        removeTimer = setTimeout(() => { removeArmed = null; render(); }, REMOVE_ARM_MS);
        render(); return;
      }
      removeArmed = null; clearTimeout(removeTimer);
      await ensureStore();
      await saveRow(withoutCharacter(store.get() || row, c.id));
      setSubject({ ...DEFAULT_SUBJECT });
      notice = `${c.name} is removed.`;
      render();
    }

    // ---- rooms ----------------------------------------------------------------------------------------
    let maker = null;
    function roomMaker() {
      if (maker) return maker;
      if (!roomsMakeable()) return null;
      maker = createRoomMaker({
        profiles: ctx.profiles,
        // No local-first cache: "is this room made, and finished?" must be the server's answer (kiosk.js's maker).
        makeSettings: (pid) => ctx.nestMakeState('settings', { cacheKey: null }, pid),
        makeInstanceState: (pid, mid) => ctx.nestMakeState(mid, { cacheKey: null }, pid),
        store: { get: () => (store ? store.get() : row), set: (p) => { row = { ...row, ...p }; store?.set(p); }, flush: () => store?.flush?.() },
        personId: () => viewerId() || '',
      });
      return maker;
    }
    async function visit(roomId) {
      const c = currentChar();
      if (!c || visiting) return;
      await ensureStore();
      const m = roomMaker();
      if (!m) { notice = `Not here: ${NO_ROOM_HERE}`; render(); return; }
      visiting = roomId; notice = ''; render();
      let got = null;
      try { got = await m.ensure(c, roomId); }
      catch (err) { console.error('profile: room', err); notice = `Could not open ${c.name}’s room just now. Nothing changed.`; }
      visiting = null;
      if (torn) return;
      if (got) {
        let claimed = false;
        publish(DASHBOARD_GO_TOPIC, { id: got.id, name: got.name, source: 'profile', instanceId: ctx.instanceId || null, claim: () => { claimed = true; } });
        if (!claimed) notice = `${got.name} is ready: it is in your dashboards.`;
      }
      render();
    }
    async function visitHome() {
      const p = currentPerson();
      if (!p) return;
      const id = await homeOf(p.id);
      if (!id) { render(); return; }
      let claimed = false;
      publish(DASHBOARD_GO_TOPIC, { id, source: 'profile', instanceId: ctx.instanceId || null, claim: () => { claimed = true; } });
      if (!claimed) notice = 'Their Home opens on a screen: there is nowhere to open it here.';
      render();
    }

    // ---- presses --------------------------------------------------------------------------------------
    function doPress(what, id) {
      if (what !== 'remove' && removeArmed) { removeArmed = null; clearTimeout(removeTimer); }
      if (what !== 'send') notice = '';
      switch (what) {
        case 'pick': view = 'pick'; cursor = 0; render(); askOwner(); loadPeople().then(() => { if (!torn) render(); }); return;
        case 'close': view = 'card'; cursor = 0; render(); return;
        case 'choose': {
          const [kind, ...rest] = String(id || '').split(':');
          const s = readSubject({ kind, id: rest.join(':') });
          if (s) setSubject(s);
          view = 'card'; cursor = 0; render(); return;
        }
        case 'talk': view = 'talk'; cursor = 0; openMic(); render(); getReady(); return;
        case 'team': view = 'team'; cursor = 0; openMic(); openTeam(); render(); return;
        case 'nudge-setup': view = 'team'; cursor = 0; openTeam({ meet: true }); render(); return;
        case 'mic': talk?.toggle(); return;
        case 'look': setTheirTheme(!theirThemeOn()); return;
        case 'back-card': back(); return;
        case 'send': {
          const el = root?.querySelector('[data-pf-field="say"]');
          const t = el ? el.value : '';
          if (el) el.value = '';
          sendText(t); return;
        }
        case 'stop': try { inflight?.abort(); } catch { /* done */ } return;
        case 'setup': setupOpen = !setupOpen; render(); return;
        case 'savesetup': saveSetup(); return;
        case 'visit': visit(id); return;
        case 'visit-home': visitHome(); return;
        // Only ever drawn as a link (off a screen, for somebody this account may call). A switch's select
        // follows it the way a click does; a click on the link itself never comes here (onClick).
        case 'call': { const a = root?.querySelector('a[data-pf-do="call"]'); if (a) a.click(); return; }
        case 'copy': copyNow(); return;
        case 'edit': { const c = currentChar(); if (c && !c.seed) startEdit(c); return; }
        case 'new': startEdit(null); return;
        case 'remove': removeNow(); return;
        case 'cancel-edit': draft = null; view = 'card'; cursor = 0; render(); return;
        case 'face': render(); draft.faceN += 1; draft.drawn = surprise(`${draft.id || 'new'}:${draft.faceN}:${Date.now()}`); draft.faceChanged = true; render(); return;
        case 'myface': render(); if (ownFace) { draft.drawn = ownFace; draft.faceChanged = true; } render(); return;
        case 'voice': { render(); const i = VOICE_CHOICES.findIndex((v) => v.id === draft.voice); draft.voice = VOICE_CHOICES[(i + 1) % VOICE_CHOICES.length].id; render(); return; }
        case 'room': { render(); const i = ROOM_TEMPLATE_ORDER.indexOf(draft.room); draft.room = ROOM_TEMPLATE_ORDER[(i + 1) % ROOM_TEMPLATE_ORDER.length]; render(); return; }
        case 'save-edit': saveEdit(); return;
        default:
      }
    }
    function onClick(e) {
      const el = e.target instanceof Element ? e.target.closest('[data-pf-do]') : null;
      if (!el || !root?.contains(el) || el.disabled) return;
      cursor = Math.max(0, stops().indexOf(el));
      if (el.dataset.pfDo === 'nudge') nudgePressed(e, (t) => { if (!torn) { notice = t; render(); } }, ctx.copyText);
      if (el.tagName === 'A') return;   // a link (Call, Nudge): the browser follows it
      doPress(el.dataset.pfDo, el.dataset.pfId ?? null);
    }
    function onKey(e) {
      if (e.key === 'Enter' && e.target instanceof Element && e.target.matches('[data-pf-field="say"]')) { e.preventDefault(); doPress('send'); }
    }
    function back() {
      if (view === 'card') return;
      if (view === 'edit') { draft = null; }
      if (team) readNudges().then(() => { if (!torn) render(); });      // a chat may have been set in there
      shutMic(); shutTeam(); notice = '';
      view = 'card'; cursor = 0; render();
    }

    return {
      async init() {
        root = mount.ownerDocument.createElement('div');
        root.className = 'pf-root';
        root.setAttribute('data-profile-card', '');
        const style = mount.ownerDocument.createElement('style');
        style.textContent = STYLE;
        mount.append(style, root);
        look = theirTheme(root, { onChange: () => render(),
          isScreen: () => (typeof ctx?.isScreen === 'boolean' ? ctx.isScreen : onScreen(mount)) });
        root.addEventListener('click', onClick);
        root.addEventListener('keydown', onKey);
        try { await ctx.state?.load?.(); } catch { /* a preview, or offline: the defaults stand */ }
        if (torn) return;
        const s = stateGet();
        prefs = profilePrefs(s);
        // Nothing stored: whoever is looking (see the header), else Nimrod.
        subject = readSubject(s[SUBJECT_KEY]) || defaultSubject(viewerId());
        // RECORDS ONLY: the person's characters, their AI's name, and (for a person) whose Home. No AI call.
        await Promise.all([ensureStore().catch(() => {}), readAIRow()]);
        if (torn) return;
        if (subject.kind === 'ai' && isTeamId(subject.id)) await askOwner();
        if (torn) return;
        if (subject.kind === 'person') { await loadPeople(); homeOf(subject.id).then(() => { if (!torn) render(); }); }
        render();
        if (ctx.startWith === 'new') startEdit(null);   // "Make a new AI" on the list of AIs (people.js)
        try {
          offState = ctx.state?.subscribe?.((v) => {
            const next = profilePrefs(v || {});
            const sub = readSubject((v || {})[SUBJECT_KEY]);
            let changed = next.speak !== prefs.speak;
            prefs = next;
            if (sub && (sub.kind !== subject.kind || sub.id !== subject.id)) { subject = sub; changed = true; }
            if (changed) render();
          }) || null;
        } catch { offState = null; }
        const on = (topic, fn) => { try { const off = ctx.bus?.subscribe?.(topic, fn); if (typeof off === 'function') offs.push(off); } catch { /* no bus */ } };
        on(PROFILE_VERB_TOPICS.next, () => { cursor += 1; paintCursor(); });
        on(PROFILE_VERB_TOPICS.prev, () => { cursor -= 1; paintCursor(); });
        on(PROFILE_VERB_TOPICS.select, () => { 
          const b = stops()[cursor], at = cursor;
          if (!b) return;
          if (b.dataset.pfDo) { doPress(b.dataset.pfDo, b.dataset.pfId ?? null); return; }
          pressStop(b, { light: (to) => {
            if (torn) return;
            const i = stops().indexOf(to);
            cursor = i >= 0 ? i : at;
            paintCursor();
            if (i >= 0) { try { to.scrollIntoView({ block: 'nearest' }); } catch { /* no layout */ } }
          } });
        });
        on(PROFILE_VERB_TOPICS.back, back);
        on(DELIVERY_TOPIC, (rec) => { if (rec && saidId != null && rec.id === saidId) talk?.release(); });
      },
      onResize() {},
      onHide() { talk?.stop(); if (saidId != null) { try { ctx.output?.cancel?.(saidId); } catch { /* said */ } saidId = null; } },
      destroy() {
        torn = true;
        clearTimeout(removeTimer); clearInterval(tick);
        shutMic(); shutTeam();
        try { inflight?.abort(); } catch { /* done */ }
        for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
        try { offState?.(); } catch { /* gone */ }
        try { avatars?.destroy(); } catch { /* gone */ }
        if (saidId != null) { try { ctx.output?.cancel?.(saidId); } catch { /* said */ } }
        try { store?.destroy(); } catch { /* gone */ }
        look?.destroy(); look = null;
        root?.removeEventListener('click', onClick);
        root?.removeEventListener('keydown', onKey);
        mount.innerHTML = '';
        root = null;
      },
      __probe: () => ({ view, subject: { ...subject }, prefs: { ...prefs }, status: { ...status }, notice, thinking,
        log: chat ? chat.log() : [], draft: draft ? { ...draft } : null, row: JSON.parse(JSON.stringify(row || {})),
        stops: stops().map((b) => b.textContent.trim()), storeKind: store?.kind || null, visiting }),
      __settled: () => sendChain,
    };
  },
);

export { SEED_CHARACTERS };
