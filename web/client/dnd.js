// dnd.js -- DO NOT DISTURB, WITH A WARNING FIRST (note HI 2, row 2.381, 2026-11-30). PURE: no DOM, no timers, no network.
//
// Mike: "Computer please give two minute warning for do not disturb". Then, on the screen of the person it is for, a
// question: do they need to step out before it starts? No answer in the warning's time: it starts. "No": it starts now.
// "Yes": it waits, so they can do what they need, and a "Done" button (or the pause running out) brings it back.
//
// *** THE ROW IS THE PERSON'S, AND IT SAYS WHEN, NOT WHAT TO DO NEXT. *** One row per person (`DND_KEY` in their own
// person state), so every screen on the account can read it and show it. It stores the moments things happen
// (`startsAt`, `pausedUntil`), and `dndNow(row, now)` works out the phase from the clock. Argued against a phase that a
// timer advances: a timer runs on one screen, and if that screen is off, asleep or reloading at the minute, the change
// never happens -- "nobody answers, so it starts" would quietly become "nobody answers, so nothing". Worked out from the
// clock, it starts on time on every screen that looks, with nobody awake to start it. AGAINST: the screens' clocks
// must agree to the second for the countdowns to match; a minute's drift would show one screen still counting. The
// Pis keep network time, and a second or two either way is only the countdown, never whether it happened.
//
// WHOSE: the person of the screen that heard it (kiosk.js passes the screen's person). Shown on every screen of the
// account (dnd_host.js), with their name, so nobody forgets it is on.
// WHO IS ASKED (Mike, 2026-12-01, row 2.386: "The notification should go out to whomever is selected. You should have a
// default notification group including everyone on your account."): the QUESTION goes to the people in `ask` on the
// row, set when the warning starts from the speaker's own choice (`askTo`: a person, one of the account's notification
// groups, or EVERYBODY, the default: everybody on the account but the speaker, who is the one asking). Each asked person
// answers on their own screens. A YES from anyone pauses it until Done (`pausedBy` says who). It starts when the time
// runs out, or when everybody asked has said no. Nobody else to ask (the speaker alone on the account): the speaker is
// asked, as before. A row from before this (no `ask`) asks its own person, as before.
//
// THE NUMBERS, EACH A SETTING ON THE PERSON'S ROW OR SAID OUT LOUD (Rule 1):
//   warnMin 2     Mike's two minutes. "Give five minute warning..." says another for that time.
//   pauseMin      NONE BY DEFAULT (Mike, 2026-11-30, row 2.382: a paused DND starts again when the person presses Done, with
//                 no time limit unless he adds one later). A pause lasts until Done. A row that sets `pauseMin` gets a
//                 limit: the warning comes again when it runs out, then it starts (built first, kept as the option).
//   WARN_MAX 60   the longest warning a sentence can ask for: past an hour it is a reminder, not a warning.

import { RECIPES, FOR_THEME } from './moving_stuff.js';
import { personByName, peopleInside, whoIsMeant, isAnyone, isEveryone, askTwice } from './person_by_name.js';

export const DND_KEY = 'dnd';
export const DND_COMMAND_TOPIC = 'dnd/command';      // speech heard a DND sentence: { act, minutes?, text, speaker? }
export const DND_STATE_TOPIC = 'dnd/state';          // the screen says: { active, people: [{ id, name, phase }] } (the Dial)
export const DND_ASK_TOPIC = 'dnd/ask';              // a panel that came later asks for dnd/state again
export const DND_DEFAULTS = Object.freeze({ warnMin: 2, pauseMin: null });   // pauseMin null: until Done (Mike, row 2.382)
export const WARN_MAX = 60;
export const MINUTE = 60 * 1000;

// The actions a switch, a key or the Dial can be bound to (kiosk.js registers them and answers their topics). Each is one
// act on this screen's own person, except End, which ends every Do not disturb this screen shows.
export const DND_ACTIONS = Object.freeze([
  // (IA 2 / ID 2, 2026-12-10) one press asks the people, the way "ask about do not disturb" does: for the Dial's menu and
  // the dual buttons, for when voice is not wanted or fails. 'start' follows the person's own way (asking by default).
  { id: 'dnd/ask', act: 'start', topic: 'dnd/ask-start', group: 'System', label: 'Do not disturb: ask about it (starts when everybody says no)' },
  { id: 'dnd/warn', act: 'warn', topic: 'dnd/warn', group: 'System', label: 'Do not disturb: start, with its warning first' },
  { id: 'dnd/yes', act: 'yes', topic: 'dnd/yes', group: 'System', label: 'Do not disturb: yes, I need to step out first' },
  { id: 'dnd/no', act: 'no', topic: 'dnd/no', group: 'System', label: 'Do not disturb: no, start it now' },
  { id: 'dnd/done', act: 'done', topic: 'dnd/done', group: 'System', label: 'Do not disturb: done stepping out, start it' },
  { id: 'dnd/end', act: 'off', topic: 'dnd/end', group: 'System', label: 'Do not disturb: end it' },
]);

// The screen's one row: the frame round the screen while it is on (dnd_host.js). On by default, Mike: "obvious".
export const DND_FRAME_KEY = 'dndFrame';
export const DND_FIELDS = Object.freeze([
  { key: DND_FRAME_KEY, label: 'Do not disturb: a frame round the screen while it is on', kind: 'toggle', default: true,
    level: 'advanced', onLabel: 'Shown', offLabel: 'Not shown',
    note: 'The notice in the corner always shows, with the person’s name and End.' },
  // (2026-12-02, Mike row 2.388: "cool DND ... artwork for different themes"; Design note 89) the theme's picture beside
  // the words (dnd_art.js). ON by default: it is what Mike asked for. `standard`, not advanced: a look somebody may simply
  // not want. It moves only where the device and the screen's own movement setting allow.
  // (Mike, 2027-01-01, dnd_sign.js) ...is now one of the ways the sign can look, and not the one somebody starts with: on the theme most
  // screens have it was a door that read as a house. By default the sign goes with the panels: the words alone where the background shows
  // through, a hotel sign on a solid one. A screen that had turned the picture off keeps to words.
  { key: 'dndSign', label: 'Do not disturb: the sign', kind: 'choice', default: 'follow', level: 'standard',
    options: [
      { value: 'follow', label: 'Goes with the panels: words when see-through, a hotel sign when solid' },
      { value: 'words', label: 'Large words' },
      { value: 'hotel', label: 'A hotel door sign' },
      { value: 'theme', label: 'The theme’s picture' },
      { value: 'dungeon', label: 'A dungeon, with a dragon asleep' },
      { value: 'own', label: 'Your own picture' }],
    note: 'It moves slowly, or not at all when movement is turned down.' },
  // (Mike, 2027-01-01) "cut out", with "something moving behind or inside them that fits the theme". Five themes have one so far, and it is on
  // for those by itself; the others keep the color that goes round the letters, which is also what "None" is.
  { key: 'dndMoving', label: 'Do not disturb: what moves inside the large words', kind: 'choice', default: 'theme', level: 'standard',
    options: [{ value: 'theme', label: 'What suits the theme' }, { value: 'none', label: 'None: a color goes round them' },
      ...Object.entries(RECIPES).map(([value, r]) => ({ value, label: r.label }))],
    note: 'Display also has “Moving materials…”, which shows how each one is made and lets you change it.' },
  // (Mike, 2027-01-02, dnd_behind.js) "if there's any sort of sign or anything in the background, you can make it say that too", and the joke
  // of what the letters D, N, D also stand for. On by default, as he asked for it; the concert stage is the first background with signs.
  { key: 'dndBehind', label: 'Do not disturb: signs in the background', kind: 'choice', default: 'dungeon', level: 'standard',
    options: [{ value: 'dungeon', label: 'Say it too, with a dungeon on a big screen' }, { value: 'dragon', label: 'The same, with no words on the dungeon' }, { value: 'words', label: 'Say it too, in words' },
      { value: 'off', label: 'Stay as they are' }],
    note: 'For a background with signs in it: the concert stage so far.' },
  { key: 'dndOwnPicture', label: 'Do not disturb: your own picture', kind: 'picture', sourceKey: 'dndOwnPictureFrom', default: '', level: 'standard',
    note: 'Shown when the sign above is set to your own picture.' },
  // (2026-12-02, Rule 1: the 6 s that was a fixed number in dnd_host.js) how long "Do not disturb is over" stays. The
  // default is the old number, argued there: the picture opens over 2.2 s, four more read four words. The floor, 3 s, is
  // the opening plus a moment (shorter cuts it off); 60 s at most, since it covers a corner and goes by itself either way.
  // (2026-12-13, notes JI 3 and JJ 5) how somebody else's question shows on this screen: `askLookOf` below argues it.
  { key: 'dndAskLook', label: 'Do not disturb: when this screen’s person is asked', kind: 'choice', default: 'follow',
    level: 'standard', options: [
      { value: 'follow', label: 'Large, where their notifications show (the corner if they chose the corner)' },
      { value: 'large', label: 'Large, over the screen' },
      { value: 'corner', label: 'Small, in the corner' }],
    note: 'The large question has Later, which moves it to the corner. Nobody answering never starts it.' },
  // (Mike, 2026-12-31: "it should be more obvious on his screen when he's being asked, because that's probably something like the corner
  // of his eye ... an animated glow circling around them") The eye's edge notices movement and a change in brightness before it
  // reads anything: a light travels round Yes and No, and the edge of the whole screen slowly brightens and dims. SLOW: one turn in
  // 2.8 s and one breath in 4.8 s, far under the flash limit (three a second). Nothing but transform and opacity moves, so a Pi 400
  // draws each once and then only moves it.
  { key: 'dndAskGlow', label: 'When somebody asks something: a light around it', kind: 'choice', default: 'move', level: 'standard',
    options: [{ value: 'move', label: 'Moving slowly' }, { value: 'still', label: 'Still' }, { value: 'off', label: 'None' }],
    note: 'Around the answers, and at the edge of the screen, when somebody asks something here, and when an answer comes back. Still for a person or a device that asks for less movement.' },
  // The chime plays where this screen's sound plays (headphones too, when the screen's sound goes to them), and not while it is muted.
  { key: 'dndAskChime', label: 'Do not disturb: a soft chime when this screen’s person is asked', kind: 'toggle', default: true, level: 'standard',
    onLabel: 'Once', offLabel: 'No chime', note: 'Just before the question is said. Not in quiet hours, and not while the screen is muted.' },
  { key: 'dndEndingMs', label: 'Do not disturb: how long “Do not disturb is over” stays', kind: 'number',
    default: 6000, level: 'advanced', min: 3000, max: 60000, step: 1000, displayScale: 1000, unit: 'seconds', unitOne: 'second',
    note: 'Somebody’s answer to what was asked from this screen stays as long. Both go by themselves; nothing waits on them.' },
  // *** CALLS DURING DO NOT DISTURB (row 2.456, Mike 2026-12-08: "Calls can ring on DND and I can answer, but they
  // should only be audio calls."). *** A call already came through Do not disturb (notify.js: everything but emergency
  // and calls holds); now, while this screen's person has it ON, a call answered here opens no camera, and their picture
  // starts hidden. Mike's words are the default; a setting, not an absolute (Rule 1, "Design absolutes"): the person who
  // wants the opposite is somebody whose Do not disturb means "no notices" and who still wants to see who rang (a parent
  // working from home whose children video-call). Their picture can be shown by hand from the call's bar, as on any call
  // with it hidden; this room's camera is not opened for the call at all (the same as "Calls open as: Audio only").
  { key: 'dndCalls', label: 'Do not disturb: calls', kind: 'choice', default: 'audio', level: 'standard',
    options: [{ value: 'audio', label: 'Sound only' }, { value: 'usual', label: 'As usual' }],
    note: 'While Do not disturb is on, a call still rings and can be answered. Sound only: this screen’s camera stays off, and their picture is hidden until shown from the call’s bar.' },
  // THE RING (chat's suggestion with the same ruling, 2026-12-08; a default for Mike to change): quiet, the same quiet a
  // night ring has (kiosk.js `ringSilent`, quiet hours): the card shows and rings for its time, Answer works, and nothing
  // is said out loud. AGAINST: somebody across the room misses it. That is what "As usual" is for.
  { key: 'dndRing', label: 'Do not disturb: how a call rings', kind: 'choice', default: 'quiet', level: 'standard',
    options: [{ value: 'quiet', label: 'Quietly (shown, not said)' }, { value: 'usual', label: 'As usual' }],
    note: 'Quietly: the call shows on the screen and can be answered; nothing is said out loud.' },
]);
export const DND_CALLS_KEY = 'dndCalls';
export const DND_RING_KEY = 'dndRing';
/**
 * What Do not disturb does to a call on this screen now: `{ soundOnly, quiet }`, both false unless `phase` is 'on' (a
 * warning or a pause is not Do not disturb yet). `row`: the screen's settings row. PURE.
 */
export function dndCallPlan(row, phase) {
  if (phase !== 'on') return { soundOnly: false, quiet: false };
  const r = row && typeof row === 'object' ? row : {};
  return { soundOnly: r[DND_CALLS_KEY] !== 'usual', quiet: r[DND_RING_KEY] !== 'usual' };
}
/** The light around a large question: 'move' | 'still' | 'off'. `calm`: this person or device asked for less movement. PURE. */
export function askGlowOf(row, calm = false) {
  const v = ['move', 'still', 'off'].includes(row?.dndAskGlow) ? row.dndAskGlow : 'move';
  return v === 'move' && calm ? 'still' : v;
}
export const askChimes = (row) => row?.dndAskChime !== false;
/** The sign while it is on: 'words' | 'hotel' | 'theme' | 'own'. `surface`: the background of the panel it is in. PURE. */
export function dndSignOf(row, surface = '') {
  const v = row?.dndSign;
  if (v === 'words' || v === 'hotel' || v === 'theme' || v === 'dungeon') return v;
  if (v === 'own' && row.dndOwnPicture) return v;
  return v !== 'own' && surface === 'solid' && row?.dndPicture !== false ? 'hotel' : 'words';
}
/** Which moving material is inside the letters, or ''. `theme`: the theme's id. PURE. */
export function dndMovingOf(row, theme = '') {
  const v = row?.dndMoving;
  if (v === 'none') return '';
  return Object.hasOwn(RECIPES, String(v)) ? v : Object.hasOwn(FOR_THEME, theme) ? FOR_THEME[theme] : '';
}
export const DND_ENDING_KEY = 'dndEndingMs';
/** The screen's "is over" time from its settings row: the number if it is one in range, else the default. */
export function dndEndingMs(row) {
  const f = DND_FIELDS.find((x) => x.key === DND_ENDING_KEY);
  return num(row?.[DND_ENDING_KEY], f.min, f.max, f.default);
}

// *** ASK, AND WAIT FOR THE ANSWER (Mike, 2026-12-09, rows 2.479-2.480 and 2.483; notes IA 2, IB 3). *** "I don't think I
// want to do the timed warning. I'd rather make sure he acknowledges it." So the default start is a question with NO
// countdown (phase 'asking'): it starts when everybody asked has said no; a yes from anyone waits until Done; nobody
// answering keeps asking and never starts by itself. After `nudgeMin` the asker's screen OFFERS "Start anyway" (and
// Cancel is always there) -- offered, never done by itself. The timed warning stays, as the person's choice (`timed: true`
// on their row) and whenever a sentence says the minutes ("give two minute warning for do not disturb").
// THE QUESTION is the ASKED person's own setting (`question` on their row; Mike's for Lee: "Do you need to leave your
// office for anything?"), so each person is asked in the words that fit them. Absent: DND_QUESTION.
// WHAT IF NOBODY ANSWERS (the CLAUDE.md test): nothing happens -- inaction, the asker's screen keeps saying it is asking,
// and nobody's screen is blocked (the question is a notice in a corner, not a gate).
//   NUDGE_MIN 5   chat's suggestion, accepted by Mike (IB 3): long enough that a person who stepped away from their
//                 screen for a minute is not talked over, short enough that the asker is not left wondering. A setting.
export const DND_QUESTION = 'Do you need to step out first?';
export const NUDGE_MIN = 5;
export const QUESTION_MAX = 120;
export const nudgeMinOf = (row) => num(row?.nudgeMin, 1, 120, NUDGE_MIN);
/** The words an asked person sees: their own row's `question`, else DND_QUESTION. PURE. */
export function questionOf(ownRow) {
  const q = typeof ownRow?.question === 'string' ? ownRow.question.replace(/\s+/g, ' ').trim().slice(0, QUESTION_MAX) : '';
  return q || DND_QUESTION;
}

// The phases. `off` is also what a missing or unreadable row is.
export const PHASES = Object.freeze(['off', 'asking', 'warning', 'paused', 'on']);

const num = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : d; };
export const warnMinOf = (row) => num(row?.warnMin, 1, WARN_MAX, DND_DEFAULTS.warnMin);
export const pauseMinOf = (row) => num(row?.pauseMin, 1, 24 * 60, DND_DEFAULTS.pauseMin);   // null: no limit

/**
 * The phase of a row at `now`: { phase, startsAt?, until?, since? }.
 *   warning  counting down to `startsAt`
 *   paused   stepped out: until Done (`until` null, the default), or, with a limit set, until `until`; then the warning comes again (its own minutes), then it starts
 *   on       since `since`
 */
export function dndNow(row, now) {
  const r = row && typeof row === 'object' ? row : {};
  const t = Number(now);
  if (r.phase === 'on') return { phase: 'on', since: Number(r.since) || Number(r.startsAt) || t };
  // Asking: no clock. `nudge`: the asker's screen may offer Start anyway (nobody has answered for nudgeMin).
  if (r.phase === 'asking') {
    const since = Number(r.setAt) || t;
    return { phase: 'asking', since, nudge: t - since >= nudgeMinOf(r) * MINUTE, nudgeAt: since + nudgeMinOf(r) * MINUTE };
  }
  if (r.phase === 'warning' && Number.isFinite(Number(r.startsAt))) {
    const at = Number(r.startsAt);
    return t < at ? { phase: 'warning', startsAt: at } : { phase: 'on', since: at };
  }
  // No limit (the default): paused until somebody presses Done (or ends it).
  if (r.phase === 'paused' && (r.pausedUntil == null || r.pausedUntil === '')) return { phase: 'paused', until: null };
  if (r.phase === 'paused' && Number.isFinite(Number(r.pausedUntil))) {
    const until = Number(r.pausedUntil);
    if (t < until) return { phase: 'paused', until };
    const at = until + warnMinOf(r) * MINUTE;
    return t < at ? { phase: 'warning', startsAt: at, again: true } : { phase: 'on', since: at };
  }
  return { phase: 'off' };
}

// The writes. Each returns the WHOLE row to save (every field, so an old field never lingers), keeping the settings.
const keep = (row) => {
  const out = {};
  if (row && row.warnMin != null) out.warnMin = row.warnMin;
  if (row && row.pauseMin != null) out.pauseMin = row.pauseMin;
  if (row && typeof row.askTo === 'string') out.askTo = row.askTo;   // (row 2.386) whom the warning asks: a setting
  // (IA 2, 2026-12-09) the person's way of starting, their own question, and when Start anyway is offered: settings.
  if (row && row.timed === true) out.timed = true;
  if (row && typeof row.question === 'string') out.question = row.question;
  if (row && row.nudgeMin != null) out.nudgeMin = row.nudgeMin;
  return out;
};

// *** A SAVE MERGES, SO A FIELD LEFT OUT IS NOT A FIELD REMOVED (found 2026-12-14, live, Mike's own row). *** state.js
// `set(patch)` lays the patch over what is there, so the "whole row" each write above returns never removed anything: an
// old `noFrom` lived on into the next ask. Mike's row read { phase: 'off', ask: [...4 people], noFrom: [the family
// member] } — a "no" from an earlier ask, carried into every new one, so that person counted as having answered already
// and their screen was never asked (only the pill with End showed). The fields a write decides are listed here; one a
// write leaves out is saved as null, which every reader above already takes as absent.
export const DND_STATE_FIELDS = Object.freeze(['phase', 'startsAt', 'since', 'pausedUntil', 'ask', 'noFrom', 'noAt', 'pausedBy', 'by', 'setAt']);
/** The patch that makes a merging save leave exactly `next`'s state fields (the rest of the row untouched). PURE. */
export function dndPatch(prev, next) {
  const out = {};
  for (const k of DND_STATE_FIELDS) if (prev && prev[k] != null && !(next && k in next)) out[k] = null;
  return { ...out, ...(next || {}) };
}
const ids = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string' && x).slice(0, 200) : []);
const stamp = (by, now) => ({ by: typeof by === 'string' ? by.slice(0, 80) : '', setAt: Number(now) });
/** "Give N minute warning": counting down from now. `minutes` absent: the row's own warning time. `ask`: who is asked. */
export const warnRow = (row, now, { minutes, by, ask } = {}) => ({
  ...keep(row), phase: 'warning', startsAt: Number(now) + num(minutes, 1, WARN_MAX, warnMinOf(row)) * MINUTE, ...stamp(by, now),
  ...(ids(ask).length ? { ask: ids(ask) } : {}),
});
/** "Ask about do not disturb": asking, no countdown (IA 2). `ask`: who is asked. */
export const askRow = (row, now, { by, ask } = {}) => ({
  ...keep(row), phase: 'asking', ...stamp(by, now), ...(ids(ask).length ? { ask: ids(ask) } : {}),
});
/** "No, start now", or "do not disturb now". */
export const onRow = (row, now, { by } = {}) => ({ ...keep(row), phase: 'on', since: Number(now), ...stamp(by, now) });
/** "Yes, I need to step out": paused until Done, or for the row's pause time when it has one. `who`: who said it. */
export const pauseRow = (row, now, { by, who } = {}) => ({
  ...keep(row), phase: 'paused', pausedUntil: pauseMinOf(row) ? Number(now) + pauseMinOf(row) * MINUTE : null, ...stamp(by, now),
  ...(ids(row?.ask).length ? { ask: ids(row.ask) } : {}), ...(who ? { pausedBy: String(who) } : {}),
});
/** End it, from any screen, by voice or a press. */
export const offRow = (row, now, { by } = {}) => ({ ...keep(row), phase: 'off', ...stamp(by, now) });

/** Who the row's question is for: its `ask`, or (a row from before, or nobody else to ask) its own person `owner`. PURE. */
export const askedOf = (row, owner = '') => { const a = ids(row?.ask); return a.length ? a : (owner ? [owner] : []); };

/**
 * A "no" from `who`: recorded; when everybody asked has said no it starts now. A no from somebody not asked (the
 * speaker's own "start now", a switch with no person) starts it now, as before. PURE.
 */
function noRow(row, now, opts = {}) {
  const asked = ids(row?.ask);
  const who = typeof opts.who === 'string' ? opts.who : '';
  if (!asked.length || !who || !asked.includes(who)) return onRow(row, now, opts);
  const noFrom = [...new Set([...noesOf(row), who])];
  // Who said no is kept, stamped as this start's, so the screen that asked can say so (`answerWords`).
  if (asked.every((p) => noFrom.includes(p))) return { ...onRow(row, now, opts), noFrom, noAt: Number(now) };
  return { ...row, noFrom, noAt: row?.setAt ?? null };
}

/**
 * The "no"s that belong to THIS ask: `noFrom` counts only when stamped with the ask's own `setAt` (`noAt`). (2026-12-14,
 * live, twice.) A screen still on old code saves a new ask over the row without clearing the last ask's `noFrom`
 * (the save merges, see dndPatch), and the person asked then counted as having answered: no question on their screen.
 * Stamping makes a leftover harmless whoever wrote it. A "no" from a screen on old code carries no stamp, so it is not
 * shown as answered elsewhere; it still starts Do not disturb when it is the last one, because that happens in the write
 * itself. PURE.
 */
export function noesOf(row) {
  return row && row.noAt != null && row.noAt === row.setAt ? ids(row.noFrom) : [];
}

/** What the person who asked is told when the asking ends: '' when nobody else answered (they started or ended it themselves). PURE. */
export function answerWords(row, phase, owner, nameOf = () => '') {
  const names = (a) => { const n = a.filter((id) => id !== owner).map((id) => nameOf(id) || 'Somebody'); return n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : n[0] || ''; };
  const who = phase === 'paused' ? names(row?.pausedBy ? [row.pausedBy] : []) : phase === 'on' ? names(noesOf(row)) : '';
  if (!who) return '';
  return phase === 'paused' ? `${who} said yes. Do not disturb waits until they are done.` : `${who} said no. Do not disturb is on.`;
}

/** EVERYBODY: the default for whom the warning asks (Mike's "default notification group including everyone"). */
export const ASK_EVERYBODY = '*everybody';
// *** EVERYBODY MEANS THE PEOPLE WHO CAN ANSWER (Mike, 2026-12-13, row 2.583, note JJ 5). *** His desktop showed the
// default asking every card on the account: a person who cannot press anything, a test card and a screen's card among
// them. And the family member who should have been asked was left out (note JI 3): that card is one they took over with
// their own login, and the list came from notify.js `reachable`, which drops such cards because a LETTER to them is read
// on their own login. A Do not disturb row is not a mailbox: their screen on this account shows the question from the
// card's id. So:
//   * The default (ASK_EVERYBODY, and no choice at all) is THE PEOPLE WHO SIGN IN THEMSELVES: the account's own person
//     ('you') and every card somebody took over with their own login ('joined'). A card this account looks after
//     ('mine': somebody without a login, a test card, a screen's card) is asked only when chosen.
//   * ASK_ALL is the old meaning, chosen on purpose: every card on the account, the looked-after ones too. ARGUED: FOR
//     keeping it, a household whose children have screens but no logins and can press Yes. AGAINST making it the
//     default: the default reached a person who cannot answer, and a question nobody can answer is noise on that screen.
//   * A card with no `kind` (a caller from before kinds were passed) counts as able to answer, as it always did.
export const ASK_ALL = '*all';
// *** CORRECTED 2026-12-14 (row 2.589, note JK 5; Mike's screenshot of the People page). *** The family member who
// was not asked has NO login of his own: his card says "Added by you", and his Pi shows this account with his card
// picked. So he is a looked-after card, and the default above left him out, which is the very miss it was meant to fix.
// Row 2.589 (chat, from Mike): the default stays EVERYONE, the person who cannot press anything included, because
// somebody may be signed in as her, with her. So ASK_EVERYBODY (the default) is every card on this account again, and
// ASK_ALL, saved by anybody who picked it in the last day, means the same. "Only the people who sign in themselves" is
// ASK_SIGNIN, a choice.
export const ASK_SIGNIN = '*signin';
/** Values of askTo that are not a group or a person (a host fetches groups only for the others). PURE. */
export const isAskWord = (v) => v === ASK_EVERYBODY || v === ASK_ALL || v === ASK_SIGNIN;
/** The account's people a Do not disturb question can reach: its own and the cards it holds, not another login's
 *  people ('connected', 'shared': their screens are on their own login). PURE. */
export const askablePeople = (people) => (Array.isArray(people) ? people : [])
  .filter((p) => p && p.id && !['connected', 'shared'].includes(p.kind));
/**
 * Whom "ask <name> about do not disturb" asks: `{ id }`, or `{ why }`, the words said back when nobody is. A name nobody here has
 * asks NOBODY, not everybody: the person said whom they meant. PURE.
 */
export function whomToAsk(name, { owner = '', people = [] } = {}) {
  const able = askablePeople(people), others = able.filter((p) => p.id !== owner);
  const inside = personByName(name, people) ? [] : peopleInside(name, people);
  const own = personByName(name, able) || (inside.length === 1 ? inside[0] : null);
  if (own && own.id === owner) return { why: `This screen is ${own.name || name}’s own, so nobody was asked.` };
  const who = whoIsMeant(name, others, people, (people || []).filter((p) => p && p.id !== owner));
  if (who.people) return { id: who.people[0].id };
  if (who.why === 'theirs') return { why: `${who.person.name} has their own login, so this screen cannot ask them about do not disturb.` };
  if (who.why === 'which') return { why: who.say };
  // With one person to ask, the way that needs no name is said too: the name may only have been heard wrong.
  const names = others.map((p) => p.name).filter(Boolean);
  return { why: others.length === 1 ? `I do not know who ${name} is, so nobody was asked. You can say “ask about do not disturb”, and I will ask ${others[0].name || 'them'}.`
    : `I heard “${name}”, and I do not know who ${name} is, so nobody was asked.${names.length ? ` You can ask ${names.length < 3 ? names.join(' or ') : `${names.slice(0, -1).join(', ')}, or ${names[names.length - 1]}`}.` : ''}` };
}
/** Whether a card is somebody who signs in themselves (so asked by default). PURE. */
export const signsInThemselves = (p) => !!p && (p.kind == null || p.kind === 'you' || p.kind === 'joined');
/**
 * Whom a warning asks, worked out when it starts. `askTo`: ASK_EVERYBODY (the default: every card on the account;
 * ASK_ALL the same), ASK_SIGNIN (the people who sign in themselves), a group id, or a person id. `people`: the account's people the question can reach
 * ([{ id, kind? }], `askablePeople`); `groups`: { id -> [person ids] }. The speaker (`owner`) is never asked about their
 * own Do not disturb, unless there is nobody else: then they are. PURE.
 */
export function askList(askTo, { owner = '', people = [], groups = {} } = {}) {
  const ppl = (people || []).filter((p) => p && p.id);
  const known = new Set(ppl.map((p) => p.id));
  const answerers = ppl.filter(signsInThemselves).map((p) => p.id);
  const to = typeof askTo === 'string' && askTo ? askTo : ASK_EVERYBODY;
  let list;
  if (to === ASK_SIGNIN) list = answerers;
  else if (to === ASK_EVERYBODY || to === ASK_ALL) list = [...known];
  else if (groups && Array.isArray(groups[to])) list = groups[to].filter((id) => known.has(id));
  else list = known.has(to) ? [to] : [...known];   // a person, or (gone since) the default
  list = list.filter((id) => id !== owner);
  return list.length ? list : (owner ? [owner] : []);
}

// *** HOW THE QUESTION SHOWS (Mike, 2026-12-13, rows 2.576 and 2.583; notes JI 3, JJ 5). *** Mike wants the request large,
// so the person asked cannot miss it, and he expects it to follow his notifications choice (a pop-up, a space on the dashboard, or
// the corner). A screen setting, `dndAskLook`:
//   follow  (the default) where this person's notifications show: their pop-up (the notifications default) or their space
//           on the dashboard, LARGE; the corner when they chose the corner.
//   large   always large, over the dashboard.
//   corner  always the small notice in the corner, as before.
// NOT A GATE (the CLAUDE.md test, "what if nobody answers"): the large question has Later, which puts it back in the corner,
// and nobody answering changes nothing (asking never starts by itself). It covers what is behind it until answered or put
// off, which is the point Mike asked for; a screen whose person cannot answer is never asked by default (above).
export const DND_ASK_LOOK_KEY = 'dndAskLook';
export const DND_ASK_LOOKS = Object.freeze(['follow', 'large', 'corner']);
/** The question's look on this screen: 'large' | 'corner', from the screen's row and the person's notifications choice. PURE. */
export function askLookOf(row, notifyHow = 'popup') {
  const v = DND_ASK_LOOKS.includes(row?.[DND_ASK_LOOK_KEY]) ? row[DND_ASK_LOOK_KEY] : 'follow';
  if (v !== 'follow') return v;
  return notifyHow === 'corner' ? 'corner' : 'large';
}

/**
 * What a press or a sentence does, given the phase now. `act`: 'start' | 'ask' | 'warn' | 'now' | 'yes' | 'no' |
 * 'done' | 'off'. 'start' is the person's own way (asking, or the timed warning with `timed` on their row); 'ask' always
 * asks; 'warn' always counts down. `opts.who`: the person answering (their screen's person), for 'yes' and 'no'.
 * `opts.ask`: for 'start', 'ask' and 'warn', who is asked.
 * Returns the row to save, or null when the act means nothing in this phase (a "yes" with no question up).
 */
export function dndApply(row, act, now, opts = {}) {
  const p = dndNow(row, now).phase;
  const question = p === 'warning' || p === 'asking';
  switch (act) {
    case 'start': return row && row.timed === true ? warnRow(row, now, opts) : askRow(row, now, opts);
    case 'ask': return askRow(row, now, opts);
    case 'warn': return warnRow(row, now, opts);
    case 'now': return onRow(row, now, opts);
    case 'no': return question ? noRow(row, now, opts) : null;
    case 'yes': return question ? pauseRow(row, now, opts) : null;
    case 'done': return p === 'paused' || question ? onRow(row, now, opts) : null;
    case 'off': return p === 'off' ? null : offRow(row, now, opts);
    default: return null;
  }
}

/** "1:45", "12:03", "1:00:00": minutes and seconds left, rounded up so "0:00" is never shown while it still counts. */
export function clockLeft(ms) {
  const s = Math.max(0, Math.ceil(Number(ms) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

// ---- THE SENTENCE ----------------------------------------------------------------------------------------------------
// Mike's sentence is eight words, past the phrase table's four (input_speech.js ROUTES: a small model hears short phrases
// best), so it is read the way "play <game> as <name>" is: a small pattern over the words after the wake phrase, only
// when said to the screen. The forms:
//   warn  "[give|start] [a|me|us] [N] minute(s) warning [for|before|of|to] [the] do not disturb"
//         "do not disturb in N minute(s)"     "do not disturb" alone (the warning, the row's minutes)
//   now   "do not disturb now"   "start do not disturb now"
//   off   "end | stop | cancel | turn off do not disturb"   "do not disturb off"
//   done  "do not disturb back on"   "resume do not disturb"   (after stepping out)
// N: a digit or a number word up to sixty; "to" and "too" are two, as recognisers write them ("give to minute warning").
// Anything else is not this command: null.
const WORDS = { one: 1, a: 1, an: 1, two: 2, to: 2, too: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty five': 45, fifty: 50,
  sixty: 60, 'twenty five': 25, 'thirty five': 35, half: 30 };
const clean = (s) => String(s || '').toLowerCase().replace(/[-–—]/g, ' ').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const DND = 'do not disturb';

function minutesFrom(words) {
  const w = words.trim();
  if (!w) return undefined;
  if (/^\d{1,2}$/.test(w)) { const n = Number(w); return n >= 1 && n <= WARN_MAX ? n : null; }
  return Object.prototype.hasOwnProperty.call(WORDS, w) ? WORDS[w] : null;
}

// (IA 2, 2026-12-09) Mike's new sentences: "ask about do not disturb" starts the person's own way (asking, by default),
// and the asked person answers "respond no" / "respond yes" (and "respond done" after stepping out). "respond" is the
// word that makes a bare yes or no an answer to THIS question: a bare "no" said to the screen is too easily something
// else. A respond with no Do not disturb question up does nothing (dnd_host finds none to answer).
//   start "ask about do not disturb"  "ask (everybody|them) about do not disturb"  "do not disturb" alone
//   no    "respond no"  "answer no"  "respond no thanks"      yes  "respond yes"  "answer yes"
//   done  "respond done"  "I am done"  (only with respond/answer)
//   one   "ask <name> about do not disturb" (Mike, 2026-12-30: he said it, and nothing happened): the same question, to that
//         person only, this once: { act: 'start', to: <the name as heard> }. "notify", "tell" and "let <name> know" too, and
//         without "about", a small word a recogniser drops. The screen looks the name up (`whomToAsk`).
/**
 * "DO NOT DISTURB" HEARD WRONG, put right: "do not disturbed", "do not the sturb", "due not disturb", "do not dis turb". `disturb` is a word no other
 * command here has, so anything near it, with the small words a recogniser puts before it, is this one. PURE.
 */
const NEAR_DND = /\b(?:(?:do|doing|due|dew|to|you|did|does|don ?t|dont|and|or|a|the) )?(?:(?:not|nut|knot|nod|no|now|naught|night) )?(?:(?:to|the|be|a|do) )?(?:dist[uei]r[bvp]\w*|dist[ue]rs?|(?:the|this|dis|does|did|do|it s|its) ?(?:st[uei]r[bp]s?|t[ue]rbs?|disturb)\w*)\b/g;
export const nearDnd = (t) => (t.includes(DND) ? t : t.replace(NEAR_DND, DND));

/** `names`: the people this screen knows but its own person, so a sentence can be read by whom it names ("Robin, do not disturb"). */
export function dndFor(raw, names = []) {
  // Other ways a recogniser writes it down, and people say it.
  const t = clean(raw).replace(/^please /, '').replace(/ please$/, '')
    .replace(/\b(?:do not disturbed|do not disturbs|do not disturbing|don ?t disturb|do not to disturb|d n d|d and d|d in d|d d|dnd)\b/g, DND);
  return dndRead(nearDnd(askTwice(t)), names);
}

const inside = (said, people) => peopleInside(said, people, people);
/** "Ask <somebody here> about <anything else>": `{ to, phrase }`, for the screen to ask whether do not disturb was meant. Or null. PURE. */
export function dndMaybe(raw, names = []) {
  const m = askTwice(clean(raw)).match(/^(?:.{0,12}? )??(?:ask|asked|as|check with) (.+?) (?:about|a boat|a bout|bout) .+$/);
  const who = m && !/ (?:not|dont|don t|never) /.test(` ${clean(raw)} `) ? inside(m[1], (Array.isArray(names) ? names : []).map((name) => ({ id: name, name }))) : [];
  return who.length === 1 ? { to: who[0].name.toLowerCase(), phrase: `ask ${who[0].name} about do not disturb` } : null;
}

function dndRead(t, names) {
  let r = t.match(/^(?:respond|answer|reply)(?: with)? (yes|yeah|yep|no|nope|no thanks|no thank you|done|i am done|i m done)$/);
  if (r) return { act: /^(yes|yeah|yep)$/.test(r[1]) ? 'yes' : /done/.test(r[1]) ? 'done' : 'no' };
  if (!t.includes(DND)) return null;
  if (/^(ask|asking) (?:(?:everybody|everyone|them|people) )?(about|for) (the )?do not disturb$/.test(t)) return { act: 'start' };
  const one = t.match(/^ask (.+?) if (?:i|we) can (?:start|turn on|go on|go into|have|use|be on) (?:the )?do not disturb$/)
    || t.match(/^(?:ask|notify|tell|let) (.+?)(?: know)?(?: (?:about|for))?(?: the| my)? do not disturb$/);
  if (one && one[1].split(' ').length <= 4 && !/^(?:me|us|it)$/.test(one[1])) {
    return isAnyone(one[1]) || isEveryone(one[1]) ? { act: 'start' } : { act: 'start', to: one[1] };
  }
  if (/^(end|stop|cancel|turn off|switch off|no more) (the )?do not disturb$/.test(t) || /^do not disturb off$/.test(t)) return { act: 'off' };
  if (/^(resume (the )?do not disturb|do not disturb back on|back to do not disturb)$/.test(t)) return { act: 'done' };
  if (/^(start |turn on |begin )?(the )?do not disturb (now|right now|straight away)$/.test(t)) return { act: 'now' };
  // "do not disturb" alone: the person's own way (asking, unless they chose the timed warning). Was 'warn' before IA 2.
  if (/^(start |turn on |begin )?(the )?do not disturb( on)?$/.test(t)) return { act: 'start' };
  let m = t.match(/^(?:start |begin )?(?:the )?do not disturb in (.+?) minutes?$/);
  if (m) { const n = minutesFrom(m[1]); return n ? { act: 'warn', minutes: n } : null; }
  m = t.match(/^(?:give |start |set )?(?:me |us )?(?:a |an )?(.*?)\s*(?:minute|minutes|min) warning (?:for |before |of |to |on )?(?:the )?do not disturb$/);
  if (m) {
    const n = minutesFrom(m[1]);
    if (n === null) return null;
    return n === undefined ? { act: 'warn' } : { act: 'warn', minutes: n };
  }
  m = t.match(/^(?:give |start )?(?:a |an )?warning (?:for |before )?(?:the )?do not disturb$/);
  if (m) return { act: 'warn' };
  return dndMeant(t, names);
}

// *** NOT ONE OF THE SENTENCES ABOVE, AND IT SAYS "DO NOT DISTURB" (Mike, 2026-12-31: "I don't want to have to remember an exact phrase"). ***
// Read by its words: ending, asking (and whom), or starting. Null when it is a question about it ("is do not disturb on"), when it says
// NOT to ("don't ask Robin about do not disturb"), when it names a time (only the sentences above read minutes), or when none of the words
// says what to do. "Now" by itself never starts it without asking: that is only the plain "do not disturb now" above.
function dndMeant(t, names = []) {
  const rest = ` ${t.replace(DND, ' # ')} `.replace(/\s+/g, ' ');
  // WHOM IT NAMES, when that is exactly one person here: the name and "do not disturb" are enough, whatever the words between were
  // heard as ("as Robin bout do not disturb"). Not in the sentences refused below, and "do not disturb Robin" asks nobody.
  const named = peopleInside(t, (Array.isArray(names) ? names : []).map((name) => ({ id: name, name })));
  const whom = named.length === 1 ? named[0].name.toLowerCase() : '';
  if (/^ (?:turn|switch|put|take) (?:the )?# off $/.test(rest)) return { act: 'off' };
  if (/^ (is|are|was|what|whats|when|why|how|who|does|did|has) /.test(rest) || / (minutes?|hours?|until) /.test(rest)
    // "Not": anywhere, unless it names somebody; then only "don't ask Robin", since "Robin, you are not allowed to disturb" is this heard wrong.
    || (whom ? / (?:not|dont|don t|never|stop|without) (?:\w+ )?(?:ask|asking|tell|telling|bother|notify|let|message) / : / (not|dont|don t|never) /).test(rest) || / # .*\b(?:over|off|ended|done|finished)\b/.test(rest)) return null;
  if (/^ (?:i )?(end|stop|cancel|turn off|switch off|quit|finish) /.test(rest)) return { act: 'off' };
  if (whom && !/^ # /.test(rest) && !/ (end|stop|cancel|off|quit|over) /.test(rest)) return { act: 'start', to: whom };
  const ask = rest.match(/ (?:ask|asked|asks|asking|notify|tell|let|message|check with|find out from|see if|find out if|request) (.*)$/);
  if (ask) {
    // Whom: what stands before the words that lead to "do not disturb".
    const to = ask[1].split(/#| (?:about|for|if|whether|that|know|to|i|we|is|its|it s) |^(?:about|for|if|whether|that|to|i|we|the|my) /)[0].trim().replace(/ (?:the|my|a)$/, '');
    if (/^(?:me|us|it)$/.test(to) || to.split(' ').length > 4) return null;
    return isAnyone(to) || isEveryone(to) ? { act: 'start' } : { act: 'start', to };
  }
  if (/ (end|stop|cancel|off|over|finish|finished|quit|disable|done|no more|out of|get rid of) /.test(rest)) return { act: 'off' };
  if (/ (start|turn on|on|begin|enable|want|wants|need|needs|go|going|put|set|switch|use|activate|have) /.test(rest)) return { act: 'start' };
  return null;
}
