// modules/ai_office.js — THE AI OFFICE (Mike, 2026-11-27, Design's note 82; Code note HD 2). "All your AI are working in
// an office together and there's different workstations for different things ... progress ... measured by a crop growing or
// a coffee pot filling." Design's drawing (ai_office.js) as a panel: four stations, each with its worker and its progress
// object, the baton held up by whoever has it, and a worker with nothing to do asleep at the desk.
//
// *** WHAT DRIVES IT: DATA LINKS (note HD 2, "any data can drive any part of a theme"). *** Each station's progress (0 to
// 100) and who holds the baton are IN ports, so a link can wire any number to any station: a device team job, the context
// window filling, a lesson's place, a download. A station nobody has wired, or whose job is done, naps. The device team's
// own feed (its jobs as each station's progress) is the next step, not this one: the team's coordinator runs on one
// computer and the page needs its address and key first, the same shape as Home controls' bridge.
//
// It draws only when a number changes, at most four times a second (a link can send many numbers a second, and a 1600 by
// 900 drawing redrawn each time would be work for nothing; a quarter of a second is quicker than anyone reads a percentage).
// The workers stand still for now: the site's character kit has not got Design's newer motions yet.

import { registerModule } from '../module.js';
import { createPorts } from '../ports.js';
import { officeSvg, OFFICE_THEMES, PROGRESS, PROGRESS_LABELS } from '../ai_office.js';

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
  ...AO_STATIONS.map((id) => ({ key: `name_${id}`, label: `${STATION_LABEL[id]} station: its name`, kind: 'text', default: '',
    level: 'advanced', maxLength: 16, placeholder: STATION_LABEL[id] })),
  ...AO_STATIONS.map((id) => ({ key: `shows_${id}`, label: `${STATION_LABEL[id]} station: what shows its progress`, kind: 'choice',
    default: '', level: 'advanced', options: PROGRESS_CHOICES })),
];

export const AO_PORTS = [
  ...AO_STATIONS.map((id) => ({ id, direction: 'in', class: 'continuous', type: 'number', range: [0, 100], label: `${STATION_LABEL[id]} progress (0 to 100)` })),
  { id: 'baton', direction: 'in', class: 'continuous', type: 'text', label: 'Who has the baton' },
];

/** The settings in force. PURE. */
export function aoConfig(s = {}) {
  const r = s && typeof s === 'object' ? s : {};
  const c = { theme: OFFICE_THEMES[r.theme] ? r.theme : 'office', labels: r.labels !== false, names: {}, kinds: {} };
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

/** What the drawing is given: each station working while its job runs, asleep with none or when done. PURE. */
export function officeArgs(cfg, progress, baton) {
  const workers = {}, pct = {};
  for (const id of AO_STATIONS) {
    const p = progress[id];
    const known = typeof p === 'number' && Number.isFinite(p);
    pct[id] = known ? Math.max(0, Math.min(100, p)) : 0;
    workers[id] = known && p < 100 ? 'working' : 'idle';
  }
  return { theme: cfg.theme, workers, progress: pct, baton: baton || 'none', labels: cfg.labels, progressKinds: cfg.kinds, names: cfg.names };
}

/** The sentence under the picture: who has the baton, who is working. PURE. */
export function officeWords(cfg, progress, baton) {
  const name = (id) => cfg.names[id] || STATION_LABEL[id];
  const busy = AO_STATIONS.filter((id) => typeof progress[id] === 'number' && progress[id] < 100);
  const b = baton ? `${name(baton)} has the baton. ` : '';
  return `${b}${busy.length ? `Working: ${busy.map((id) => `${name(id)} ${Math.round(Math.max(0, progress[id]))}%`).join(', ')}.` : 'Nobody has a job right now.'}`;
}

/** The panel, apart from the runtime. `set(station, value)` and `pass(baton)` are what the ports call. */
export function mountOffice(mount, { state, setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  const progress = {};
  let baton = null;
  let timer = null;
  let torn = false;
  let draws = 0;
  const cfg = () => aoConfig(state?.get?.() || {});
  function draw() {
    timer = null;
    if (torn || !mount) return;
    const c = cfg();
    draws++;
    mount.innerHTML = `<div class="ao" data-ao><div class="ao-scene" data-ao-scene>${officeSvg(officeArgs(c, progress, baton))}</div>`
      + `<p class="ao-says" data-ao-says aria-live="polite">${officeWords(c, progress, baton).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]))}</p></div>`;
  }
  const soon = () => { if (!torn && timer == null) timer = setTimer(draw, AO_REDRAW_MS); };
  draw();
  return {
    set(id, v) { if (!AO_STATIONS.includes(id) || typeof v !== 'number' || !Number.isFinite(v) || progress[id] === v) return; progress[id] = v; soon(); },
    pass(v) { const b = batonStation(v, cfg()); if (b !== baton) { baton = b; soon(); } },
    refresh: soon, now: draw,
    get draws() { return draws; }, get baton() { return baton; },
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
    return {
      init() {
        panel = mountOffice(mount, { state });
        ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: AO_PORTS } });
        for (const id of AO_STATIONS) ports.on(id, (v) => panel?.set(id, v));
        ports.on('baton', (v) => panel?.pass(v));
        state.subscribe?.(() => panel?.refresh());
      },
      onResize() {},
      onHide() { state.flush?.(); },
      destroy() { try { ports?.dispose(); } catch { /* gone */ } ports = null; try { panel?.destroy(); } catch { /* gone */ } panel = null; },
      __probe: () => ({ baton: panel?.baton ?? null, draws: panel?.draws ?? 0 }),
    };
  },
);
