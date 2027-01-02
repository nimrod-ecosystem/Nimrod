// modules/ai_office.js — THE AI OFFICE (Mike, 2026-11-27, Design's note 82; Code note HD 2). "All your AI are working in
// an office together and there's different workstations for different things ... progress ... measured by a crop growing or
// a coffee pot filling." Design's drawing (ai_office.js) as a panel: four stations, each with its worker and its progress
// object, the one using the shared thing standing at it at the back (HF 3: no baton handed round; Design note 88), and a
// worker with nothing to do at the break table (Design note 89; or at their desk, a setting).
//
// *** WHAT DRIVES IT: DATA LINKS (note HD 2, "any data can drive any part of a theme"). *** Each station's progress (0 to
// 100) and who holds the baton are IN ports, so a link can wire any number to any station: a device team job, the context
// window filling, a lesson's place, a download. A station nobody has wired, or whose job is done, naps.
// THE DEVICE TEAM fills the stations a link has not: the coordinator's GET /office (web/team/office.py), asked only where
// the page was told the team's address (team_office.js: the same rule as Home controls' bridge). A link wins.
//
// THE AI SESSIONS OPEN ON THIS COMPUTER (2026-12-27) each have a cubicle in the same room, a plain worker each (office_room.js), when the
// device team here tells of them. They go from the team to this page on the same computer, and nowhere else: never to the site.
//
// It draws only when a number changes, at most four times a second (a link can send many numbers a second, and the whole
// room redrawn each time would be work for nothing; a quarter of a second is quicker than anyone reads a percentage).
// The room is laid out for the panel's own size and shape, and again when that changes, so it fills any panel.
//
// TASKS YOU CAN SEE (note JZ 4 a; Design note 94; task_cues.js): the To-do list the `tasks` setting names is read each
// minute, and its overdue, important and long-waiting tasks show as things in the picture (a coffee pot running over, a
// board of sticky notes, an in-tray piling up). A press on one shows its card, which closes by itself after `cardSec`.

import { registerModule } from '../module.js';
import { createPorts } from '../ports.js';
import { OFFICE_THEMES, PROGRESS, PROGRESS_LABELS, SHARED, SHARED_LABELS } from '../ai_office.js';
import { teamFrom, createTeamFeed, createAccountFeed, joinOffices, lookHere, OFFICE_PATH, TEAM_EVERY_MS } from '../team_office.js';
import { officeRoom, roomWords, threadName, threadTitle, ON_MAX, whoWords, ROOM_MOVING } from '../office_room.js';
import { cueLayer, cueCardSvg, cueTask, cuesFor, TASK_CUE_DEFAULTS } from '../task_cues.js';
import { readList, TODO_DEFAULT_LIST } from '../todo_folder.js';
import { parseTodo, allTasks } from '../todo_md.js';
import { ownerFrom } from '../site_defaults.js';
import { sendToSite } from '../site_feed.js';
import { localNetworkPermission } from '../media_sources.js';
import { esc } from '../esc.js';

// TASKS YOU CAN SEE (note JZ 4 a; task_cues.js). Each number argued (Rule 1), each a setting:
//   tasksEverySec 60: the list is read again each minute; a cue that grows by the day needs no faster, and a task ticked
//                     in Obsidian shows within the minute. 10 to 3600.
//   cardSec 12:       the card a press shows closes by itself after twelve seconds (long enough to read its three lines),
//                     so nobody has to press it away (the picture must never wait on a press). 3 to 120.
export const AO_TASK_DEFAULTS = Object.freeze({ tasks: TODO_DEFAULT_LIST, tasksEverySec: 60, cardSec: 12 });

export const AO_TYPE = 'ai_office';
export const AO_STATIONS = Object.freeze(['research', 'drawing', 'music', 'checking']);
export const AO_REDRAW_MS = 250;
// NICKNAMES FOR THE AI SESSIONS (2026-12-27): what the owner calls one, by its id in Claude's address, kept in this browser only.
export const NICKS_KEY = 'nimrod:office-nicknames';
export const NICK_MAX = 40;
// How many are kept: the newest, so the list cannot grow for ever.
const NICKS_KEPT = 200;
const pageStorage = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export function readNicks(storage) {
  try { const v = JSON.parse(storage?.getItem?.(NICKS_KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
export function keepNick(storage, open, words) {
  const all = readNicks(storage), n = String(words || '').trim().slice(0, NICK_MAX);
  delete all[open]; if (n) all[open] = n;
  try { storage?.setItem?.(NICKS_KEY, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-NICKS_KEPT)))); } catch { /* this visit only */ }
  return all;
}
/** Where a session is in Claude. */
export const chatAddress = (open) => `https://claude.ai/code/${open}`;
const STATION_LABEL = { research: 'Research', drawing: 'Drawing', music: 'Music', checking: 'Checking' };
const PROGRESS_CHOICES = [{ value: '', label: 'The theme’s own' },
  ...Object.keys(PROGRESS).map((k) => ({ value: k, label: PROGRESS_LABELS[k] || k }))];

export const AO_SETTINGS = [
  { key: 'theme', label: 'The place', kind: 'choice', default: 'office', level: 'essential',
    options: Object.entries(OFFICE_THEMES).map(([value, t]) => ({ value, label: t.label })) },
  { key: 'labels', label: 'Say each station’s progress in words', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  // (HF 3; Design note 88, 2026-12-02) The one thing only one worker can use at a time, DRAWN at the back of the place: the
  // big computer, the map table, the tractor, or the tool shed (the farm's other). The worker using it stands at it.
  { key: 'thing', label: 'The thing they take turns with', kind: 'choice', default: '', level: 'standard',
    options: [{ value: '', label: 'The place’s own' }, ...Object.keys(SHARED).map((k) => ({ value: k, label: SHARED_LABELS[k] || k }))],
    note: 'The place’s own: the big computer in the office, the map table in the village, the tractor on the farm.' },
  { key: 'shared', label: 'Its name, said on the picture', kind: 'text', default: '', level: 'advanced', maxLength: 32,
    placeholder: 'the big computer', note: 'Empty: the thing’s own name.' },
  // (Mike, 2026-11-30, Design note 89) "Maybe AI could hang out there if they're idle or waiting for something"; "I'd probably
  // have the coffee makers on a table in the back". Design's defaults, each a choice.
  { key: 'restAt', label: 'Workers with nothing to do', kind: 'choice', default: 'break', level: 'standard',
    options: [{ value: 'break', label: 'Go to the break table' }, { value: 'desk', label: 'Stay at their desk' }] },
  { key: 'potsAt', label: 'The coffee pots', kind: 'choice', default: 'break', level: 'advanced',
    options: [{ value: 'break', label: 'On the break table' }, { value: 'station', label: 'At each station' }] },
  { key: 'moving', label: 'How many of the workers move at once', kind: 'choice', default: ROOM_MOVING, level: 'advanced',
    options: [0, 2, 4, 8, 16].map((v) => ({ value: v, label: v ? String(v) : 'None' })),
    note: 'Fewer is easier on a slow screen. A screen that asks for less motion shows them all still.' },
  { key: 'every', label: 'Ask the device team every', kind: 'choice', default: TEAM_EVERY_MS, level: 'advanced',
    options: [3000, 5000, 10000, 30000].map((ms) => ({ value: ms, label: `${ms / 1000} seconds` })),
    note: 'Only on the computer where the team runs. Other screens hear of a change from the site. Takes effect when the panel next opens.' },
  { key: 'tasks', label: 'Tasks shown in the picture: which To-do list', kind: 'text', default: AO_TASK_DEFAULTS.tasks, level: 'standard',
    maxLength: 60, note: 'Overdue, important and long-waiting tasks show as things in the picture; press one to see which. '
      + 'A task stands at the station whose name is its owner (#owner/), anybody else’s by the break table. Empty: none.' },
  { key: 'lateFullDays', label: 'Days late at which an overdue task looks as late as it gets', kind: 'number',
    default: TASK_CUE_DEFAULTS.fullLateDays, min: 1, max: 90, step: 1, unit: 'days', level: 'advanced' },
  { key: 'waitFromDays', label: 'A task starts to pile up after', kind: 'number', default: TASK_CUE_DEFAULTS.waitFromDays,
    min: 1, max: 90, step: 1, unit: 'days', level: 'advanced', note: 'Counted from the day it was made (➕ on its line).' },
  { key: 'waitFullDays', label: '...and is piled as high as it gets after', kind: 'number', default: TASK_CUE_DEFAULTS.fullWaitDays,
    min: 2, max: 365, step: 1, unit: 'days', level: 'advanced' },
  { key: 'cardSec', label: 'A task’s card closes by itself after', kind: 'number', default: AO_TASK_DEFAULTS.cardSec,
    min: 3, max: 120, step: 1, unit: 's', level: 'advanced' },
  { key: 'tasksEverySec', label: 'Read the To-do list again every', kind: 'number', default: AO_TASK_DEFAULTS.tasksEverySec,
    min: 10, max: 3600, step: 1, unit: 's', level: 'advanced' },
  ...AO_STATIONS.map((id) => ({ key: `name_${id}`, label: `${STATION_LABEL[id]} station: its name`, kind: 'text', default: '',
    level: 'advanced', maxLength: 16, placeholder: STATION_LABEL[id] })),
  ...AO_STATIONS.map((id) => ({ key: `shows_${id}`, label: `${STATION_LABEL[id]} station: what shows its progress`, kind: 'choice',
    default: '', level: 'advanced', options: PROGRESS_CHOICES })),
];

export const AO_PORTS = [
  ...AO_STATIONS.map((id) => ({ id, direction: 'in', class: 'continuous', type: 'number', range: [0, 100], label: `${STATION_LABEL[id]} progress (0 to 100)` })),
  // The port keeps its id (`baton`, the device team's word) so links made to it stay; it now says who is using the shared thing.
  { id: 'baton', direction: 'in', class: 'continuous', type: 'text', label: 'Who is using the shared thing' },
];

/** The settings in force. PURE. */
export function aoConfig(s = {}) {
  const r = s && typeof s === 'object' ? s : {};
  const c = { theme: OFFICE_THEMES[r.theme] ? r.theme : 'office', labels: r.labels !== false, names: {}, kinds: {} };
  c.thing = SHARED[r.thing] ? r.thing : OFFICE_THEMES[c.theme].shared;
  c.sharedLabel = typeof r.shared === 'string' && r.shared.trim() ? r.shared.trim().slice(0, 32) : '';
  c.shared = c.sharedLabel || SHARED_LABELS[c.thing] || c.thing;      // the name in force, for the sentence
  c.moving = [0, 2, 4, 8, 16].includes(Number(r.moving ?? ROOM_MOVING)) ? Number(r.moving ?? ROOM_MOVING) : ROOM_MOVING;
  c.restAt = r.restAt === 'desk' ? 'desk' : 'break';
  c.potsAt = r.potsAt === 'station' ? 'station' : 'break';
  for (const id of AO_STATIONS) {
    const n = typeof r[`name_${id}`] === 'string' ? r[`name_${id}`].trim().slice(0, 16) : '';
    if (n) c.names[id] = n;
    if (PROGRESS[r[`shows_${id}`]]) c.kinds[id] = r[`shows_${id}`];
  }
  const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };
  c.tasks = typeof r.tasks === 'string' ? r.tasks.trim().slice(0, 60) : AO_TASK_DEFAULTS.tasks;
  c.cueSettings = { fullLateDays: num(r.lateFullDays, 1, 90, TASK_CUE_DEFAULTS.fullLateDays),
    waitFromDays: num(r.waitFromDays, 1, 90, TASK_CUE_DEFAULTS.waitFromDays) };
  c.cueSettings.fullWaitDays = Math.max(c.cueSettings.waitFromDays + 1, num(r.waitFullDays, 2, 365, TASK_CUE_DEFAULTS.fullWaitDays));
  c.cardSec = num(r.cardSec, 3, 120, AO_TASK_DEFAULTS.cardSec);
  c.tasksEverySec = num(r.tasksEverySec, 10, 3600, AO_TASK_DEFAULTS.tasksEverySec);
  return c;
}

/** Which station a task's owner names: the station's id, or its name as renamed, any case; otherwise none. PURE. */
export function ownerStation(owner, cfg) {
  const t = String(owner ?? '').trim().toLowerCase();
  if (!t) return null;
  return AO_STATIONS.find((id) => id === t || (cfg.names[id] || '').toLowerCase() === t) || null;
}

/** Which station a baton value names: its id, its name (as renamed), any case; otherwise none. PURE. */
export function batonStation(v, cfg) {
  const t = String(v ?? '').trim().toLowerCase();
  if (!t) return null;
  return AO_STATIONS.find((id) => id === t || (cfg.names[id] || STATION_LABEL[id]).toLowerCase() === t) || null;
}

/**
 * What the drawing is given: each station working while its job runs, waiting while every job it runs is in line for the
 * shared thing (`waiting`, the device team's), asleep with none or when done. PURE.
 */
export function officeArgs(cfg, progress, baton, waiting = []) {
  const workers = {}, pct = {};
  for (const id of AO_STATIONS) {
    const p = progress[id];
    const known = typeof p === 'number' && Number.isFinite(p);
    pct[id] = known ? Math.max(0, Math.min(100, p)) : 0;
    workers[id] = known && p < 100 ? (waiting.includes(id) && id !== baton ? 'waiting' : 'working') : 'idle';
  }
  return { theme: cfg.theme, workers, progress: pct, using: baton || null, labels: cfg.labels, progressKinds: cfg.kinds, names: cfg.names,
    shared: cfg.thing, ...(cfg.sharedLabel ? { sharedLabel: cfg.sharedLabel } : {}), restAt: cfg.restAt, potsAt: cfg.potsAt };
}

/** What officeWords says when no station has a job. */
export const NO_JOBS = 'Nobody has a job right now.';
// A panel at least this wide has the sign beside the room's board (modules.css .ao-beside has the same number); in a narrower one the
// whole room starts below the sign, which is one 44 pixel link with its edges.
const SIDE_BY_SIDE = 900, SIGN_PX = 52;

/** The sentence over the picture: who is using the shared thing, who is working. PURE. */
export function officeWords(cfg, progress, baton, waiting = []) {
  const name = (id) => cfg.names[id] || STATION_LABEL[id];
  const has = (id) => typeof progress[id] === 'number' && progress[id] < 100;
  const held = AO_STATIONS.filter((id) => has(id) && waiting.includes(id) && id !== baton);
  const busy = AO_STATIONS.filter((id) => has(id) && !held.includes(id));
  const b = baton ? `${name(baton)} is using ${cfg.shared || SHARED_LABELS.bigComputer}. ` : '';
  const w = held.length ? ` Waiting for a turn: ${held.map(name).join(', ')}.` : '';
  const words = busy.length ? `Working: ${busy.map((id) => `${name(id)} ${Math.round(Math.max(0, progress[id]))}%`).join(', ')}.`
    : held.length ? '' : NO_JOBS;
  return `${b}${words}${w}`.trim();
}

// Chrome asks once whether a website may reach this computer, and keeps the answer. After a no, every request fails at once and
// nothing is shown, so the panel has to say it (asking what the answer was shows nobody anything).
export const TEAM_BLOCKED = 'This browser is set to stop this website from reaching this computer. To allow it, open the site’s settings (the icon to the left of the address), then reload the page.';

/** What the panel says about the device team, after its main sentence. PURE. */
export function teamWords(team, anyLinked) {
  if (team === 'blocked') return TEAM_BLOCKED;
  if (team === 'quiet') return 'The device team on this computer is not answering.';
  if (anyLinked) return '';
  if (team === 'not-shown') return 'The AI office is not shown to the person this screen is for. To change that, open it for them on a phone or computer where you are signed in.';
  if (team === 'not-shown-yet') return 'The AI office is not shown to the person this page is for.';
  if (team === 'silent') return 'No computer on this account is telling what its AIs are doing right now. The one where they work may be off, or its device team not running.';
  if (team === 'none') return 'Nothing is connected yet: connect numbers to it, or start the device team on this computer.';
  return '';
}

/**
 * The panel, apart from the runtime. `set(station, value)` and `pass(baton)` are what the ports call; `team(view)` is what
 * the device team's feed calls (team_office.js), `team(null)` when it does not answer. A LINK WINS: a station or the baton
 * a link has set keeps the link's value, and the team fills the rest. `account(answer)` is what the site says of the whole account
 * (createAccountFeed), which every screen on it gets; `onShow` is a press on "Show it to them".
 */
export function mountOffice(mount, { state, team = 'none', onLook = null, onShow = null, onNames = null, onLabel = null, setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h),
  now = () => new Date(), storage = pageStorage() } = {}) {
  const linked = {};
  let tasks = [];           // (JZ 4 a) the list's tasks, in the cues' shape (task_cues.js cueTask)
  let card = null, cardTimer = null;
  let linkedBaton;          // undefined: no link has set it
  let fromTeam = { stations: {}, baton: null, waiting: [] };
  let room = '';            // the team room's address, for the site's owner only (row 2.731: two things, each opens the other)
  let teamState = team;     // what is said of it (teamWords): 'none' (not set up here), 'ok', 'quiet' (not answering), 'blocked', 'silent', 'not-shown'
  let hereState = team, here = null;     // this computer's own team, and what it last said
  let account = null;                    // what the site last said of the whole account (readAccount)
  const NOTHING = { stations: {}, baton: null, waiting: [] };
  function heard() {
    const v = joinOffices(here, account?.view || null);
    const next = v ? 'ok' : hereState === 'quiet' || hereState === 'blocked' ? hereState
      : !account ? 'none' : !account.may ? (account.can ? 'not-shown-yet' : 'not-shown') : 'silent';
    if (next === teamState && JSON.stringify(v || NOTHING) === JSON.stringify(fromTeam)) return;
    teamState = next; fromTeam = v || NOTHING; soon();
  }
  let owner = false, looked = '', shown1 = '';     // the button that looks for the team here; what came of the last press
  let places = {};          // where each worker stood at the last draw (office_room.js)
  let timer = null;
  let who = null, nicks = readNicks(storage);     // whose card is open; what the owner calls them
  const typing = () => !!mount?.contains?.(document.activeElement) && document.activeElement.matches('[data-ao-nick],[data-ao-label]');
  let torn = false;
  let draws = 0;
  let drawn = { w: 0, h: 0 };          // the panel's size at the last draw
  const sizeNow = () => ({ w: mount?.clientWidth || 0, h: mount?.clientHeight || 0 });
  const cfg = () => aoConfig(state?.get?.() || {});
  const progress = () => ({ ...fromTeam.stations, ...linked });
  const batonNow = () => (linkedBaton !== undefined ? linkedBaton : fromTeam.baton);
  function draw() {
    if (timer != null) clearTimer(timer);     // drawn now: a second draw right after would cut short whoever is walking
    timer = null;
    if (torn || !mount) return;
    if (typing()) { timer = setTimer(draw, AO_REDRAW_MS); return; }     // a redraw would take the box away from whoever is typing in it
    const c = cfg();
    const p = progress(), b = batonNow();
    // A station a link has set is the link's: the team's "waiting" is about the team's own jobs.
    const w = (fromTeam.waiting || []).filter((id) => !(id in linked));
    draws++;
    const extra = teamWords(teamState, Object.keys(linked).length > 0 || linkedBaton !== undefined);
    // Names are the owner's to see, or anybody's who sees the office once the account shows them (`told`). Any other that came is dropped.
    const threads = fromTeam.threads?.map((t) => (owner ? { ...t, ...(t.open && nicks[t.open] ? { nick: nicks[t.open] } : {}) } : { id: t.id, state: t.state, work: t.work, ...(t.local ? { local: true } : {}), ...(t.room ? { room: true } : {}), ...(t.told ? { ...(t.ai ? { ai: t.ai } : {}), ...(t.look ? { look: t.look, outfit: t.outfit } : {}), ...(t.on ? { on: t.on } : {}), ...(t.label ? { label: t.label } : {}), ...(t.name ? { name: t.name } : {}), ...(t.private ? { private: true } : {}) } : {}) })) || null;
    // Beside the AI sessions, a team station is there while it has a job; without them, the four stations are the office.
    const crew = threads ? AO_STATIONS.filter((id) => (typeof p[id] === 'number' && p[id] < 100) || id === b) : null;
    drawn = sizeNow();
    // With the AIs here to tell of, "nobody has a job" about the team's own jobs would be the wrong thing to say.
    const jobs = officeWords(c, p, b, w);
    // How many AIs are here is on the room's own board, and in words for a screen reader. Anything else to say or press is a sign at the top.
    const heard = roomWords(threads), says = threads && jobs === NO_JOBS ? '' : jobs;
    const look = owner && onLook && (teamState === 'none' || teamState === 'silent') && !Object.keys(linked).length;
    const showIt = onShow && account?.can && (!account.may || account.given), signed = !!(says || extra || look || showIt || room);
    const scene = officeRoom({ ...officeArgs(c, p, b, w), size: drawn, threads, crew, moving: c.moving, before: places, clock: now().getTime() / 1000, headroom: signed && drawn.w < SIDE_BY_SIDE && drawn.h ? SIGN_PX / drawn.h : 0 });
    places = scene.places;
    const cues = cueLayer({ spots: scene.spots, theme: c.theme, tasks, today: now(), settings: c.cueSettings, stationOf: (o) => ownerStation(o, c) });
    const shown = card ? tasks.find((t) => t.id === card.id) : null;
    if (card && !shown) closeCard(false);
    const one = who ? (threads || []).find((t) => t.id === who) : null;
    if (who && !one) who = null;
    mount.innerHTML = `<div class="ao" data-ao data-ao-team="${teamState}" data-ao-cues="${cues.count}">`
      // The picture fills the panel, and the words are a sign on its wall: at the top, because the screen's bar comes up over the bottom.
      + `<div class="ao-scene" data-ao-scene>${scene.svg.replace(/<\/svg>$/, `${cues.svg}</svg>`)}</div>`
      + `<div class="ao-top${threads ? ' ao-beside' : ''}${signed ? '' : ' ao-heard'}"><p class="ao-says${says || extra ? '' : ' ao-heard'}" data-ao-says aria-live="polite">${heard ? `<span class="ao-heard">${esc(heard)}</span>${says ? ' ' : ''}` : ''}${esc(says)}${extra ? ` <span data-ao-team-words>${esc(extra)}</span>` : ''}</p>`
      + (look ? `<button type="button" class="ao-look" data-ao-look>Show the AIs on this computer</button>${looked ? `<span data-ao-looked role="status">${esc(looked)}</span>` : ''}` : '')
      + (showIt ? `<button type="button" class="ao-look" data-ao-show>${account.may ? 'Stop showing it to them' : 'Show it to them'}</button>${shown1 ? `<span data-ao-shown role="status">${esc(shown1)}</span>` : ''}` : '')
      + (room ? `<a class="ao-room" data-ao-room href="${esc(room)}">Open the team room</a>` : '')
      + '</div>'
      + (card && shown ? `<div class="ao-card" data-ao-card="${esc(shown.id)}" role="status">${cueCardSvg({ task: shown, cue: card.cue, today: now(), settings: c.cueSettings })}</div>` : '')
      + (one ? whoCard(one) : '')
      + '</div>';
  }
  // A cubicle's card: who it is, the way to its chat, and what to call it.
  function whoCard(t) {
    return `<div class="ao-who" data-ao-whocard role="dialog" aria-label="${esc(threadName(t))}"><h3>${esc(threadName(t))}</h3><p>${t.label || t.on || t.name ? `Working on: ${esc(threadTitle(t))}. ` : ''}${t.name && t.name !== threadTitle(t) ? `Its chat is called: ${esc(t.name)}. ` : ''}${esc(whoWords(t))}`
      + `${t.private ? ' Its title looks private, so it is not shown here.' : ''}</p>`
      + (t.open ? `<a class="ao-look" data-ao-open href="${chatAddress(t.open)}" target="_blank" rel="noopener noreferrer">Open this chat in Claude</a>`
        + `<label>Nickname <input data-ao-nick maxlength="${NICK_MAX}" value="${esc(t.nick || '')}" placeholder="${esc(t.ai || 'What to call it here')}"></label>` : '')
      + (onLabel && account?.may && account.can && account.names ? `<label>What it is working on <input data-ao-label maxlength="${ON_MAX}" value="${esc(t.label || '')}" placeholder="${esc(t.on || t.name || 'In your own words')}"></label>` : '')
      + (onNames && account?.may && account.can ? `<label class="ao-names"><input type="checkbox" data-ao-names${account.names ? ' checked' : ''}> Show names on all my screens</label>`
        + `<p>${account.names ? 'The names go through the website, which does not store them.' : 'Off: names are not sent to the website.'} Private titles are never sent.</p>` : '')
      + '<button type="button" class="ao-look" data-ao-shut>Close</button></div>';
  }
  function openWho(id) {
    who = id; if (card) closeCard(false);
    if (cardTimer != null) clearTimer(cardTimer);
    // It closes by itself like a task's card, but not under somebody typing in it.
    const later = () => { cardTimer = setTimer(() => { cardTimer = null; if (typing()) later(); else shutWho(); }, cfg().cardSec * 1000); };
    later(); draw();
  }
  function shutWho() {
    const box = mount.querySelector('[data-ao-nick]'), t = (fromTeam.threads || []).find((x) => x.id === who);
    if (box && t?.open && box.value.trim() !== (nicks[t.open] || '')) nicks = keepNick(storage, t.open, box.value);
    // The owner's own words for what it is on go to the account, for every screen; an empty box goes back to the AI's own.
    const told = mount.querySelector('[data-ao-label]'), said = told?.value.trim();
    if (told && t && said !== (t.label || '')) onLabel?.(t.id, said);
    box?.blur(); told?.blur(); who = null;
    if (cardTimer != null) { clearTimer(cardTimer); cardTimer = null; }
    draw();
  }
  // A press (or Enter / Space) on a cue shows its card; a press on the card, or the time running out, closes it.
  function openCard(id, kind) {
    const t = tasks.find((x) => x.id === id);
    if (!t) return;
    who = null;
    const c = cfg();
    const cue = cuesFor(t, { today: now(), settings: c.cueSettings }).find((x) => x.kind === kind) || null;
    card = { id, cue };
    if (cardTimer != null) clearTimer(cardTimer);
    cardTimer = setTimer(() => { cardTimer = null; closeCard(true); }, c.cardSec * 1000);
    draw();
  }
  function closeCard(redraw) {
    card = null;
    if (cardTimer != null) { clearTimer(cardTimer); cardTimer = null; }
    if (redraw) draw();
  }
  const onPress = (e) => {
    const el = e.target instanceof Element ? e.target : null;
    if (!el || !mount.contains(el)) return;
    if (el.closest('[data-ao-look]')) { looked = 'Looking…'; draw(); onLook?.(); return; }
    if (el.closest('[data-ao-show]')) { shown1 = 'Saving…'; draw(); onShow?.(!account?.may); return; }
    if (el.closest('[data-ao-shut]')) { shutWho(); return; }
    if (el.matches('[data-ao-names]')) { onNames?.(el.checked); return; }
    if (el.closest('[data-ao-whocard]')) return;
    const cell = el.closest('[data-ao-who]');
    if (cell) { openWho(cell.getAttribute('data-ao-who')); return; }
    if (el.closest('[data-ao-card]')) { closeCard(true); return; }
    const q = el.closest('.tq');
    if (q) openCard(q.getAttribute('data-task'), q.getAttribute('data-cue'));
  };
  const onKey = (e) => {
    if (who && (e.key === 'Escape' || (e.key === 'Enter' && typing()))) { e.preventDefault(); shutWho(); return; }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const cell = e.target instanceof Element ? e.target.closest('[data-ao-who]') : null;
    if (cell && mount.contains(cell)) { e.preventDefault(); openWho(cell.getAttribute('data-ao-who')); return; }
    const q = e.target instanceof Element ? e.target.closest('.tq') : null;
    if (!q || !mount.contains(q)) return;
    e.preventDefault();
    openCard(q.getAttribute('data-task'), q.getAttribute('data-cue'));
  };
  mount.addEventListener?.('click', onPress);
  mount.addEventListener?.('keydown', onKey);
  const soon = () => { if (!torn && timer == null) timer = setTimer(draw, AO_REDRAW_MS); };
  draw();
  // Another size or shape: laid out again for it (the picture is cropped to the panel until then, not stretched).
  const watch = typeof ResizeObserver === 'function' && mount ? new ResizeObserver(() => { const n = sizeNow(); if (n.w && n.h && (n.w !== drawn.w || n.h !== drawn.h)) soon(); }) : null;
  watch?.observe(mount);
  return {
    set(id, v) { if (!AO_STATIONS.includes(id) || typeof v !== 'number' || !Number.isFinite(v) || linked[id] === v) return; linked[id] = v; soon(); },
    pass(v) { const b = batonStation(v, cfg()); if (b !== linkedBaton) { linkedBaton = b; soon(); } },
    team(view, blocked = false) {
      hereState = view ? 'ok' : blocked ? 'blocked' : 'quiet'; here = view || null; heard();
    },
    account(answer) { account = answer; if (shown1) { shown1 = ''; soon(); } heard(); },
    /** The site did not take the tick: drawn as it was. */
    redraw: soon,
    /** The site did not take that press. */
    notShown() { shown1 = 'That could not be saved. Try again.'; soon(); },
    // (JZ 4 a) The list's text; '' (none, not allowed, not read) shows no cues. Redrawn only when the tasks changed.
    tasks(text) {
      let next = [];
      try { next = text ? allTasks(parseTodo(text)).map(cueTask) : []; } catch { next = []; }
      if (JSON.stringify(next) === JSON.stringify(tasks)) return;
      tasks = next; soon();
    },
    room(href) { room = href || ''; owner = !!room; soon(); },
    /** What came of the press: the team is here (its feed takes over), or it did not answer. */
    look(found, blocked = false) {
      looked = found ? '' : blocked ? TEAM_BLOCKED : 'The device team did not answer. It may not be running, or the browser was not allowed to ask.';
      if (found) { hereState = 'quiet'; heard(); }
      soon();
    },
    refresh: soon, now: draw,
    get draws() { return draws; }, get owner() { return owner; }, get baton() { return batonNow(); }, get teamState() { return teamState; },
    get card() { return card ? card.id : null; },
    destroy() {
      torn = true; watch?.disconnect(); if (timer != null) clearTimer(timer); timer = null;
      if (cardTimer != null) clearTimer(cardTimer); cardTimer = null;
      mount.removeEventListener?.('click', onPress); mount.removeEventListener?.('keydown', onKey);
    },
  };
}

registerModule(
  { type: AO_TYPE, title: 'The AI office', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'Your AI at work in an office, a village or a farm: each station’s job shown by a plant growing, a coffee pot filling or a stack of pages. Connect any numbers to it.',
    ports: AO_PORTS, settings: AO_SETTINGS },
  (ctx) => {
    const { mount, state } = ctx;
    let panel = null;
    let ports = null;
    let feed = null, accountFeed = null;
    let listTimer = null, listTorn = false;
    // (JZ 4 a) Read the To-do list the setting names, now and each minute. Reading never asks the browser for anything:
    // a folder not allowed on this screen gives no cues, and the To-do panel is where a person allows it.
    const readTasks = async () => {
      listTimer = null;
      const name = aoConfig(state.get?.() || {}).tasks;
      let text = '';
      if (name) {
        try { const r = await readList(name, { store: ctx.folderStore || undefined }); text = r.state === 'ok' ? r.text : ''; } catch { text = ''; }
      }
      if (listTorn) return;
      panel?.tasks(text);
      listTimer = setTimeout(readTasks, aoConfig(state.get?.() || {}).tasksEverySec * 1000);
    };
    return {
      init() {
        // (HD 2) The device team on this computer, only where the page was told where it is (team_office.js says why).
        const address = teamFrom();
        const every = Number(state.get?.()?.every) || TEAM_EVERY_MS;
        const blocked = async () => (await localNetworkPermission('loopback')) === 'denied';
        const listen = (at) => {
          feed = createTeamFeed({ address: at, stations: AO_STATIONS, every, names: () => !!panel?.owner, onView: async (v) => {
            const no = !v && await blocked();
            panel?.team(v, no);
          } });
          feed.start();
        };
        const site = { user: ctx.user || null, ...(ctx.fetchImpl ? { fetchImpl: ctx.fetchImpl } : {}) };
        // Who this page is for: undefined until the screen knows (kiosk.js personKnown), so nobody else's answer is drawn meanwhile.
        const person = () => ctx.personId || (ctx.personKnown && !ctx.personKnown.get().settled ? undefined : null);
        panel = mountOffice(mount, { state, team: address ? 'quiet' : 'none',
          onShow: (on) => sendToSite('PUT', `${OFFICE_PATH}/people`, { person: person(), on }, site)
            .then((r) => { if (listTorn) return; if (r.ok) accountFeed?.read(); else panel?.notShown(); }),
          onLabel: (id, words) => sendToSite('PUT', `${OFFICE_PATH}/label`, { id, words }, site).then(() => { if (!listTorn) accountFeed?.read(); }),
          onNames: (on) => sendToSite('PUT', `${OFFICE_PATH}/names`, { on }, site)
            .then((r) => { if (listTorn) return; if (r.ok) accountFeed?.read(); else panel?.redraw(); }),
          onLook: () => lookHere({ stations: AO_STATIONS }).then(async (at) => {
            const no = !at && await blocked();
            if (listTorn) return;
            panel?.look(!!at, no);
            if (at && !feed?.live) listen(at);
          }) });
        ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: AO_PORTS } });
        for (const id of AO_STATIONS) ports.on(id, (v) => panel?.set(id, v));
        ports.on('baton', (v) => panel?.pass(v));
        listen(address);
        // Every screen on the account asks the site, with nothing set up on it (team_office.js createAccountFeed).
        accountFeed = createAccountFeed({ ...site, person, stations: AO_STATIONS, news: ctx.siteNews || null, onAnswer: (a) => panel?.account(a) });
        accountFeed.read();
        state.subscribe?.(() => panel?.refresh());
        readTasks();
        // The way to the team room, for the site's owner signed in. A screen's own key is not the owner, so a TV shows none.
        sendToSite('GET', '/api/me', undefined, site)
          .then((r) => { if (!listTorn && r.ok && ownerFrom(r.body)) panel?.room('/home#team-room'); });
      },
      onResize() {},
      onHide() { state.flush?.(); },
      destroy() {
        listTorn = true; if (listTimer != null) clearTimeout(listTimer); listTimer = null;
        try { feed?.stop(); } catch { /* gone */ } feed = null;
        try { accountFeed?.destroy(); } catch { /* gone */ } accountFeed = null;
        try { ports?.dispose(); } catch { /* gone */ } ports = null; try { panel?.destroy(); } catch { /* gone */ } panel = null;
      },
      __probe: () => ({ baton: panel?.baton ?? null, draws: panel?.draws ?? 0, card: panel?.card ?? null }),
    };
  },
);
