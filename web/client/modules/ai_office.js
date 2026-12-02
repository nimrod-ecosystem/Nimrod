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
// It draws only when a number changes, at most four times a second (a link can send many numbers a second, and a 1600 by
// 900 drawing redrawn each time would be work for nothing; a quarter of a second is quicker than anyone reads a percentage).
// The workers stand still for now: the site's character kit has not got Design's newer motions yet.

import { registerModule } from '../module.js';
import { createPorts } from '../ports.js';
import { officeSvg, OFFICE_THEMES, PROGRESS, PROGRESS_LABELS, SHARED, SHARED_LABELS } from '../ai_office.js';
import { teamFrom, createTeamFeed, TEAM_EVERY_MS } from '../team_office.js';

export const AO_TYPE = 'ai_office';
export const AO_STATIONS = Object.freeze(['research', 'drawing', 'music', 'checking']);
export const AO_REDRAW_MS = 250;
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
  { key: 'every', label: 'Ask the device team every', kind: 'choice', default: TEAM_EVERY_MS, level: 'advanced',
    options: [3000, 5000, 10000, 30000].map((ms) => ({ value: ms, label: `${ms / 1000} seconds` })),
    note: 'Only where this screen was told where the team is. Takes effect when the panel next opens.' },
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
  c.restAt = r.restAt === 'desk' ? 'desk' : 'break';
  c.potsAt = r.potsAt === 'station' ? 'station' : 'break';
  for (const id of AO_STATIONS) {
    const n = typeof r[`name_${id}`] === 'string' ? r[`name_${id}`].trim().slice(0, 16) : '';
    if (n) c.names[id] = n;
    if (PROGRESS[r[`shows_${id}`]]) c.kinds[id] = r[`shows_${id}`];
  }
  return c;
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

/** The sentence under the picture: who is using the shared thing, who is working. PURE. */
export function officeWords(cfg, progress, baton, waiting = []) {
  const name = (id) => cfg.names[id] || STATION_LABEL[id];
  const has = (id) => typeof progress[id] === 'number' && progress[id] < 100;
  const held = AO_STATIONS.filter((id) => has(id) && waiting.includes(id) && id !== baton);
  const busy = AO_STATIONS.filter((id) => has(id) && !held.includes(id));
  const b = baton ? `${name(baton)} is using ${cfg.shared || SHARED_LABELS.bigComputer}. ` : '';
  const w = held.length ? ` Waiting for a turn: ${held.map(name).join(', ')}.` : '';
  const words = busy.length ? `Working: ${busy.map((id) => `${name(id)} ${Math.round(Math.max(0, progress[id]))}%`).join(', ')}.`
    : held.length ? '' : 'Nobody has a job right now.';
  return `${b}${words}${w}`.trim();
}

/** What the panel says about the device team, after its main sentence. PURE. */
export function teamWords(team, anyLinked) {
  if (team === 'quiet') return 'The device team on this computer is not answering.';
  if (team === 'none' && !anyLinked) return 'Nothing is connected yet: connect numbers to it, or start the device team on this computer.';
  return '';
}

/**
 * The panel, apart from the runtime. `set(station, value)` and `pass(baton)` are what the ports call; `team(view)` is what
 * the device team's feed calls (team_office.js), `team(null)` when it does not answer. A LINK WINS: a station or the baton
 * a link has set keeps the link's value, and the team fills the rest.
 */
export function mountOffice(mount, { state, team = 'none', setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  const linked = {};
  let linkedBaton;          // undefined: no link has set it
  let fromTeam = { stations: {}, baton: null, waiting: [] };
  let teamState = team;     // 'none' (not set up here), 'ok', 'quiet' (not answering)
  let timer = null;
  let torn = false;
  let draws = 0;
  const cfg = () => aoConfig(state?.get?.() || {});
  const progress = () => ({ ...fromTeam.stations, ...linked });
  const batonNow = () => (linkedBaton !== undefined ? linkedBaton : fromTeam.baton);
  const esc = (s) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  function draw() {
    timer = null;
    if (torn || !mount) return;
    const c = cfg();
    const p = progress(), b = batonNow();
    // A station a link has set is the link's: the team's "waiting" is about the team's own jobs.
    const w = (fromTeam.waiting || []).filter((id) => !(id in linked));
    draws++;
    const extra = teamWords(teamState, Object.keys(linked).length > 0 || linkedBaton !== undefined);
    mount.innerHTML = `<div class="ao" data-ao data-ao-team="${teamState}"><div class="ao-scene" data-ao-scene>${officeSvg(officeArgs(c, p, b, w))}</div>`
      + `<p class="ao-says" data-ao-says aria-live="polite">${esc(officeWords(c, p, b, w))}${extra ? ` <span data-ao-team-words>${esc(extra)}</span>` : ''}</p></div>`;
  }
  const soon = () => { if (!torn && timer == null) timer = setTimer(draw, AO_REDRAW_MS); };
  draw();
  return {
    set(id, v) { if (!AO_STATIONS.includes(id) || typeof v !== 'number' || !Number.isFinite(v) || linked[id] === v) return; linked[id] = v; soon(); },
    pass(v) { const b = batonStation(v, cfg()); if (b !== linkedBaton) { linkedBaton = b; soon(); } },
    team(view) {
      const next = view ? 'ok' : 'quiet';
      const v = view || { stations: {}, baton: null, waiting: [] };
      if (next === teamState && JSON.stringify(v) === JSON.stringify(fromTeam)) return;
      teamState = next; fromTeam = v; soon();
    },
    refresh: soon, now: draw,
    get draws() { return draws; }, get baton() { return batonNow(); }, get teamState() { return teamState; },
    destroy() { torn = true; if (timer != null) clearTimer(timer); timer = null; },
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
    let feed = null;
    return {
      init() {
        // (HD 2) The device team on this computer, only where the page was told where it is (team_office.js says why).
        const address = teamFrom();
        panel = mountOffice(mount, { state, team: address ? 'quiet' : 'none' });
        ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: AO_PORTS } });
        for (const id of AO_STATIONS) ports.on(id, (v) => panel?.set(id, v));
        ports.on('baton', (v) => panel?.pass(v));
        const every = Number(state.get?.()?.every) || TEAM_EVERY_MS;
        feed = createTeamFeed({ address, stations: AO_STATIONS, every, onView: (v) => panel?.team(v) });
        feed.start();
        state.subscribe?.(() => panel?.refresh());
      },
      onResize() {},
      onHide() { state.flush?.(); },
      destroy() {
        try { feed?.stop(); } catch { /* gone */ } feed = null;
        try { ports?.dispose(); } catch { /* gone */ } ports = null; try { panel?.destroy(); } catch { /* gone */ } panel = null;
      },
      __probe: () => ({ baton: panel?.baton ?? null, draws: panel?.draws ?? 0 }),
    };
  },
);
