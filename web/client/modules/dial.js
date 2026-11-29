// modules/dial.js — THE DIAL, ON THE SCREEN (notes GY, HB 1; rows 2.347, 2.348; Design's note 83). Mike's round menu,
// drawn as Design drew it for the M5Stack Dial, driven by the same four words as every switch: turn left (`prev`), turn
// right (`next`), press (`select`), back (`back`). The buttons under it do the same for a pointer or a touch.
//
// WHY A PANEL BEFORE THE DEVICE: the Dial is not in hand, and its firmware should be as small as possible (dial_menu.js
// says why). This panel is the menu's working copy: what the knob will do, tried with a keyboard, a switch or a mouse
// today, and the screens it will show. The behaviour is dial_menu.js's `dialStep`; this file only draws and publishes.
//
// It makes no sound and moves nothing by itself. The clock screen redraws once a minute, only while it is showing.

import { registerModule } from '../module.js';
import { DIAL_MENU, menuScreen, musicScreen, clockScreen, noteScreen } from '../dial_screens.js';
import { dialMenu, dialStep, DIAL_START, DIAL_WAITING } from '../dial_menu.js';
import { teamFrom, createTeamFeed } from '../team_office.js';

export const DIAL_TYPE = 'dial';
export const DIAL_SETTINGS = [
  { key: 'hide', label: 'Leave out of the menu', kind: 'text', default: '', level: 'standard', maxLength: 200,
    placeholder: 'Thermostat, Lights', note: `Names from the menu, separated by commas: ${DIAL_MENU.map((m) => m.label).join(', ')}.` },
  { key: 'clock', label: 'The clock shows', kind: 'choice', default: 'auto', level: 'standard',
    options: [{ value: 'auto', label: 'As this computer does' }, { value: '12', label: '12-hour (3:05 PM)' }, { value: '24', label: '24-hour (15:05)' }] },
  // (note HB 3) Off until chosen, as chat's extra entries were proposed: Mike's menu stays his own unless somebody adds to it.
  { key: 'volume', label: 'Add Volume to the menu', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No',
    note: 'Turn right for louder, left for quieter: the whole screen’s volume.' },
  { key: 'speaker', label: 'Name on the music screen', kind: 'text', default: '', level: 'advanced', maxLength: 40,
    placeholder: 'Living room', note: 'Only a label. Where music plays is the Music panel’s "Play on".' },
];

/** The settings in force. PURE. */
export function dialConfig(s = {}) {
  const c = { hide: '', clock: 'auto', speaker: '', volume: false, ...(s && typeof s === 'object' ? s : {}) };
  c.volume = c.volume === true;
  c.hide = typeof c.hide === 'string' ? c.hide : '';
  if (!['auto', '12', '24'].includes(String(c.clock))) c.clock = 'auto';
  c.clock = String(c.clock);
  c.speaker = typeof c.speaker === 'string' ? c.speaker.trim().slice(0, 40) : '';
  return c;
}

/** "Thermostat, lights" as menu ids. PURE. */
export function hiddenIds(text) {
  const names = String(text || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  return DIAL_MENU.filter((m) => names.includes(m.label.toLowerCase()) || names.includes(m.id)).map((m) => m.id);
}

/** The time and the day in words, for the clock screen. PURE given the date. */
export function clockWords(date, clock = 'auto') {
  const t = { hour: 'numeric', minute: '2-digit' };
  if (clock === '12') t.hour12 = true;
  if (clock === '24') { t.hour12 = false; t.hour = '2-digit'; }
  return { time: date.toLocaleTimeString(undefined, t).replace(/\s+/g, ' '),
    day: date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) };
}

const STATION_WORDS = { research: 'Research', drawing: 'Drawing', music: 'Music', checking: 'Checking' };
/** The AI screen's lines from the device team's answer: the three stations furthest from done, or why there are none. PURE. */
export function teamLines(team) {
  if (!team || team.state === 'none') return DIAL_WAITING.ai;
  if (team.state === 'quiet' || !team.view) return ['The device team', 'is not answering'];
  const rows = Object.entries(team.view.stations || {}).sort((a, b) => a[1] - b[1]).slice(0, 3)
    .map(([id, p]) => `${STATION_WORDS[id] || id} ${Math.round(p)}%`);
  return rows.length ? rows : ['Nobody has a job', 'right now'];
}

/** The screen for a state, as SVG. PURE given the date. `team`: { state: 'none'|'quiet'|'ok', view }. */
export function screenFor(state, cfg, menu, now = new Date(), team = null) {
  if (state.at === 'menu') return menuScreen(state.index, { menu });
  if (state.at === 'clock') return clockScreen(clockWords(now, cfg.clock));
  if (state.at === 'music') return musicScreen({ playing: state.playing, speaker: cfg.speaker || 'This screen', playlist: 'Music', volume: null });
  if (state.at === 'ai') return noteScreen({ title: 'AI', icon: 'ai', lines: teamLines(team) });
  if (state.at === 'volume') return noteScreen({ title: 'Volume', icon: 'volume', lines: ['Turn right: louder', 'Turn left: quieter'] });
  const m = DIAL_MENU.find((x) => x.id === state.at);
  return noteScreen({ title: m?.label || '', icon: state.at, lines: DIAL_WAITING[state.at] || [] });
}

/** The panel, apart from the runtime. `publish(topic, payload)` sends an action. */
export function mountDial(mount, { state, publish = () => {}, now = () => new Date(), setTimer = (f, ms) => setTimeout(f, ms),
  clearTimer = (h) => clearTimeout(h), teamAddress = null, makeFeed = createTeamFeed } = {}) {
  let s = { ...DIAL_START };
  let timer = null;
  let torn = false;
  // (2026-11-28) The AI screen asks the device team only while it shows, and only with an address (team_office.js).
  const team = { state: teamAddress ? 'quiet' : 'none', view: null };
  let feed = null;
  function follow() {
    if (s.at === 'ai' && teamAddress && !feed) {
      feed = makeFeed({ address: teamAddress, stations: Object.keys(STATION_WORDS), setTimer, clearTimer,
        onView: (v) => { team.state = v ? 'ok' : 'quiet'; team.view = v; if (s.at === 'ai') render(); } });
      feed.start();
    } else if (s.at !== 'ai' && feed) { feed.stop(); feed = null; }
  }
  const cfg = () => dialConfig(state?.get?.() || {});
  const menu = () => dialMenu(hiddenIds(cfg().hide), cfg().volume ? ['volume'] : []);
  let shown = menu();
  /** The settings changed: the ring stays on the entry it was on when that entry is still there. */
  function refresh() {
    const was = shown[s.index]?.id;
    shown = menu();
    const i = shown.findIndex((m) => m.id === was);
    s = { ...s, index: i >= 0 ? i : Math.min(s.index, shown.length - 1) };
    if (s.at !== 'menu' && !shown.some((m) => m.id === s.at)) s.at = 'menu';
    render();
  }
  function arm() {
    if (timer != null) { clearTimer(timer); timer = null; }
    if (torn || s.at !== 'clock') return;
    const d = now();
    timer = setTimer(() => { timer = null; render(); }, 60000 - (d.getSeconds() * 1000 + d.getMilliseconds()) + 50);
  }
  function render() {
    if (torn || !mount) return;
    mount.innerHTML = `<div class="dl" data-dl data-dl-at="${s.at}">
      <div class="dl-face" data-dl-face aria-live="polite">${screenFor(s, cfg(), shown, now(), team)}</div>
      <div class="dl-buttons">
        <button type="button" data-dl-word="prev">Turn left</button>
        <button type="button" data-dl-word="select">Press</button>
        <button type="button" data-dl-word="next">Turn right</button>
        <button type="button" data-dl-word="back"${s.at === 'menu' ? ' disabled' : ''}>Back</button>
      </div></div>`;
    arm();
  }
  function word(w) {
    if (torn) return [];
    const r = dialStep(s, w, { menu: shown });
    s = r.state;
    for (const a of r.actions) { try { publish(a.topic, a.payload); } catch (err) { console.error('dial: publish', err); } }
    follow();
    render();
    return r.actions;
  }
  const onClick = (e) => { const b = e.target?.closest?.('[data-dl-word]'); if (b && !b.disabled) word(b.getAttribute('data-dl-word')); };
  mount?.addEventListener?.('click', onClick);
  render();
  return {
    word, refresh,
    get state() { return { ...s }; },
    destroy() { torn = true; if (timer != null) clearTimer(timer); timer = null; try { feed?.stop(); } catch { /* gone */ } feed = null; mount?.removeEventListener?.('click', onClick); },
  };
}

registerModule(
  { type: DIAL_TYPE, title: 'The Dial', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'A round menu you turn and press: the clock, music, and more to come. A knob, a switch or the buttons under it work it.',
    settings: DIAL_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let panel = null;
    return {
      init() {
        panel = mountDial(mount, { state, publish: (topic, payload) => bus.publish(topic, payload), teamAddress: teamFrom() });
        for (const w of ['next', 'prev', 'select', 'back']) bus.subscribe(`${DIAL_TYPE}/${w}`, () => panel?.word(w));
        state.subscribe?.(() => panel?.refresh());
      },
      onResize() {},
      onHide() { state.flush?.(); },
      destroy() { try { panel?.destroy(); } catch { /* gone */ } panel = null; },
      __probe: () => ({ at: panel?.state.at || null, index: panel?.state.index ?? null }),
    };
  },
);
