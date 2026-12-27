// modules/dial.js — THE DIAL, ON THE SCREEN (notes GY, HB 1; rows 2.347, 2.348; Design's note 83). Mike's round menu,
// drawn as Design drew it for the M5Stack Dial, driven by the same four words as every switch: turn left (`prev`), turn
// right (`next`), press (`select`), back (`back`). The buttons under it do the same for a pointer or a touch.
//
// WHY A PANEL BEFORE THE DEVICE: the Dial is not in hand, and its firmware should be as small as possible (dial_menu.js
// says why). This panel is the menu's working copy: what the knob will do, tried with a keyboard, a switch or a mouse
// today, and the screens it will show. The behaviour is dial_menu.js's `dialStep`; this file only draws and publishes.
//
// It makes no sound and moves nothing by itself. The clock screen redraws once a minute, only while it is showing.

import { dateLocale } from '../date_words.js';
import { hourOptions } from '../clock_hours.js';
import { registerModule } from '../module.js';
import { DIAL_MENU, menuScreen, clockScreen, noteScreen } from '../dial_screens.js';
import { dialMenu, dialMenuShown, dialStep, boardRing, DIAL_START, DIAL_WAITING, DIAL_QUIET, DIAL_BOARD, MUSIC_RING,
  scenesRing, sceneRing, modsRing, moduleRing, DIAL_PLAYLIST_WAITING, playlistRing, DIAL_FACE_TOPIC, DIAL_ASK_TOPIC, DIAL_CONFIG_TOPIC,
  DIAL_NOTIFY, notifyRing, notifySendRing } from '../dial_menu.js';
import { MODULE_VERBS } from '../actions.js';
import { DND_STATE_TOPIC, DND_ASK_TOPIC } from '../dnd.js';
import { BUILTIN_BOARDS } from '../aac_vocab.js';
import { teamFrom, createTeamFeed } from '../team_office.js';

export const DIAL_TYPE = 'dial';
export const DIAL_SETTINGS = [
  { key: 'hide', label: 'Leave out of the menu', kind: 'text', default: '', level: 'standard', maxLength: 200,
    placeholder: 'Thermostat, Lights', note: `Names from the menu, separated by commas: ${DIAL_MENU.map((m) => m.label).join(', ')}.` },
  { key: 'clock', label: 'The clock shows', kind: 'choice', default: 'auto', level: 'standard',
    options: [{ value: 'auto', label: 'As this computer does' }, { value: '12', label: '12-hour (3:05 PM)' }, { value: '24', label: '24-hour (15:05)' }] },
  // (note HF 1) Her own board shortcuts: an option, off by default (empty), as Mike asked.
  { key: 'boardCards', label: 'Board cards on the Dial', kind: 'text', default: '', level: 'standard', maxLength: 200,
    placeholder: 'help, stop, yes, thanks',
    note: 'Words from the board, separated by commas. They make a Board entry; a press says the card, as touching it does. Empty: no Board entry.' },
];

/** The settings in force. PURE. */
export function dialConfig(s = {}) {
  const c = { hide: '', clock: 'auto', boardCards: '', ...(s && typeof s === 'object' ? s : {}) };
  c.hide = typeof c.hide === 'string' ? c.hide : '';
  if (!['auto', '12', '24'].includes(String(c.clock))) c.clock = 'auto';
  c.clock = String(c.clock);
  c.boardCards = typeof c.boardCards === 'string' ? c.boardCards : '';
  return c;
}

/** "Thermostat, lights" as menu ids (Quiet and Board too). PURE. */
export function hiddenIds(text) {
  const names = String(text || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  return [...DIAL_MENU, DIAL_QUIET, DIAL_NOTIFY, DIAL_BOARD].filter((m) => names.includes(m.label.toLowerCase()) || names.includes(m.id)).map((m) => m.id);
}

/** The board cards named in the settings, found on the built-in boards by their id or word: [{ id, label }]. A name no
 *  board has is left out, rather than a card that says nothing when pressed. PURE. */
export function boardCardsFrom(text) {
  const all = Object.values(BUILTIN_BOARDS).flatMap((b) => b.cells || []).filter(Boolean);
  const out = [];
  for (const name of String(text || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)) {
    const c = all.find((x) => String(x.id).toLowerCase() === name) || all.find((x) => String(x.word).toLowerCase() === name);
    if (c && !out.some((o) => o.id === c.id)) out.push({ id: c.id, label: c.word });
  }
  return out;
}

/** The time and the day in words, for the clock screen. PURE given the date. */
export function clockWords(date, clock = 'auto') {
  const t = { hour: 'numeric', minute: '2-digit' };
  if (clock === '12') t.hour12 = true;
  else if (clock !== '24') Object.assign(t, hourOptions());   // the same as the clock
  if (clock === '24') { t.hour12 = false; t.hour = '2-digit'; }
  return { time: date.toLocaleTimeString(undefined, t).replace(/\s+/g, ' '),
    day: date.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' }) };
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

/**
 * The screen for a state, as SVG. PURE given the date. `team`: { state: 'none'|'quiet'|'ok', view }. `scenes`: the
 * person's scenes, resolved (dial_host.js `resolveScenes`; row 2.422).
 */
export function screenFor(state, cfg, menu, now = new Date(), team = null, cards = [], scenes = [], playlists = null) {
  if (state.at === 'menu') return menuScreen(state.index, { menu: dialMenuShown(menu, state) });
  if (state.at === 'scenes') {
    return scenes.length ? menuScreen(state.sub, { menu: scenesRing(scenes), name: 'Scenes' })
      : noteScreen({ title: 'Scenes', icon: 'scenes', lines: DIAL_WAITING.scenes, footer: 'Press to go back' });
  }
  if (state.at === 'scene') {
    const sc = scenes[state.scene];
    return menuScreen(state.sub, { menu: sceneRing(sc), name: sc?.name || 'Scene' });
  }
  if (state.at === 'mods') {
    return menuScreen(state.sub, { menu: modsRing(state.mods || []), name: scenes[state.scene]?.items?.[state.item]?.name || 'Modules' });
  }
  if (state.at === 'module' && state.mod) {
    if (state.inner === 'volume') return noteScreen({ title: 'Volume', icon: 'volume', lines: ['Turn right: louder', 'Turn left: quieter'] });
    if (state.inner === 'playlist') {
      // (row 2.423) The person's favourites, the default one marked; none: where to add one.
      return (playlists?.names || []).length ? menuScreen(state.psub || 0, { menu: playlistRing(playlists), name: 'Playlist' })
        : noteScreen({ title: 'Playlist', icon: 'suggest', lines: DIAL_PLAYLIST_WAITING, footer: 'Press to go back' });
    }
    const ring = moduleRing(state.mod.type, MODULE_VERBS[state.mod.type])
      .map((m) => (m.id === 'playpause' ? { ...m, label: state.modPlaying ? 'Pause' : 'Play' } : m));
    return menuScreen(state.sub, { menu: ring, name: state.mod.name });
  }
  if (state.at === 'clock') return clockScreen(clockWords(now, cfg.clock));
  if (state.at === 'music' && state.inner === 'volume') {
    return noteScreen({ title: 'Volume', icon: 'volume', lines: ['Turn right: louder', 'Turn left: quieter'] });
  }
  if (state.at === 'music') {
    const ring = MUSIC_RING.map((m) => (m.id === 'playpause' ? { ...m, label: state.playing ? 'Pause' : 'Play' } : m));
    return menuScreen(state.sub, { menu: ring, name: 'Music' });
  }
  if (state.at === 'quiet' && state.dnd) {
    return noteScreen({ title: 'Do not disturb', icon: 'quiet', lines: ['Do not disturb is on', 'Press to end it'], footer: 'Turn to go back' });
  }
  if (state.at === 'quiet') {
    return noteScreen({ title: 'Quiet', icon: 'quiet', lines: [state.quiet ? 'Quiet is on' : 'Quiet is off', `Press to turn it ${state.quiet ? 'off' : 'on'}`],
      footer: 'Turn to go back' });
  }
  if (state.at === 'board') return menuScreen(state.sub, { menu: boardRing(cards), name: 'Board' });
  if (state.at === 'notify') return menuScreen(state.sub, { menu: notifyRing(), name: 'Notifications' });
  if (state.at === 'notify-send') return menuScreen(state.sub, { menu: notifySendRing(), name: 'Send' });
  if (state.at === 'ai') return noteScreen({ title: 'AI', icon: 'ai', lines: teamLines(team) });
  const m = DIAL_MENU.find((x) => x.id === state.at);
  return noteScreen({ title: m?.label || '', icon: state.at, lines: DIAL_WAITING[state.at] || [] });
}

/**
 * (row 2.423) What the screen's Music panel can play: it answers `music/who` on the same bus during the publish
 * (music_player.js) with { names, default }. null when no Music panel answers.
 */
export function musicHere(bus) {
  if (!bus || typeof bus.publish !== 'function' || typeof bus.subscribe !== 'function') return null;
  let got = null;
  const off = bus.subscribe('music/here', (p) => {
    if (!got) got = { names: Array.isArray(p?.names) ? p.names.slice() : [], default: typeof p?.default === 'string' ? p.default : '' };
  });
  try { bus.publish('music/who', { source: 'dial' }); } catch { /* nobody */ } finally { try { off?.(); } catch { /* gone */ } }
  return got;
}

/** The panel, apart from the runtime. `publish(topic, payload)` sends an action. */
export function mountDial(mount, { state, publish = () => {}, now = () => new Date(), setTimer = (f, ms) => setTimeout(f, ms),
  clearTimer = (h) => clearTimeout(h), teamAddress = null, makeFeed = createTeamFeed,
  // (row 2.422) The person's scenes, resolved; what to say aloud (a scene's or a dashboard's name as it is picked); and
  // who to tell the face to (dial_host.js: the screen's Dial brain draws nothing itself, `mount` is null there).
  scenes = () => [], say = () => {}, onFace = null,
  // (row 2.423) What the screen's Music panel says it can play: { names, default }, or null.
  playlists = () => null } = {}) {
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
  const cards = () => boardCardsFrom(cfg().boardCards);
  const menu = () => dialMenu(hiddenIds(cfg().hide), { boardCards: cards() });
  let shown = menu();
  /** The settings changed: the ring stays on the entry it was on when that entry is still there. */
  function refresh() {
    const was = shown[s.index]?.id;
    shown = menu();
    const i = shown.findIndex((m) => m.id === was);
    s = { ...s, index: i >= 0 ? i : Math.min(s.index, shown.length - 1) };
    const under = ['scene', 'mods', 'module'].includes(s.at) && shown.some((m) => m.id === 'scenes');   // (row 2.422) under Scenes
    if (s.at !== 'menu' && !under && !shown.some((m) => m.id === s.at)) s = { ...s, at: 'menu', sub: 0, scene: null, item: null, mods: null, mod: null };
    render();
  }
  function arm() {
    if (timer != null) { clearTimer(timer); timer = null; }
    if (torn || s.at !== 'clock') return;
    const d = now();
    timer = setTimer(() => { timer = null; render(); }, 60000 - (d.getSeconds() * 1000 + d.getMilliseconds()) + 50);
  }
  const sceneList = () => { try { return scenes() || []; } catch { return []; } };
  const playlistNow = () => { try { return playlists() || null; } catch { return null; } };
  function render() {
    if (torn) return;
    const svg = screenFor(s, cfg(), shown, now(), team, cards(), sceneList(), s.inner === 'playlist' ? playlistNow() : null);
    if (onFace) { try { onFace({ svg, at: s.at, state: { ...s } }); } catch (err) { console.error('dial: face', err); } }
    if (!mount) { arm(); return; }
    mount.innerHTML = `<div class="dl" data-dl data-dl-at="${s.at}">
      <div class="dl-face" data-dl-face aria-live="polite">${svg}</div>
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
    const r = dialStep(s, w, { menu: shown, cards: cards(), scenes: sceneList(), playlists: s.at === 'module' ? playlistNow() : null });
    s = r.state;
    for (const a of r.actions) {
      try { if (a.say !== undefined) { if (a.say) say(a.say); } else publish(a.topic, a.payload); }
      catch (err) { console.error('dial: publish', err); }
    }
    follow();
    render();
    return r.actions;
  }
  const onClick = (e) => { const b = e.target?.closest?.('[data-dl-word]'); if (b && !b.disabled) word(b.getAttribute('data-dl-word')); };
  mount?.addEventListener?.('click', onClick);
  render();
  return {
    word, refresh, render,
    /** (row 2.434) Straight to the top menu, from anywhere (the buttons' both-together in a menu). */
    home() { if (torn) return; s = { ...DIAL_START, quiet: s.quiet, dnd: s.dnd, playing: s.playing }; follow(); render(); },
    /** (HF 1) The shell said whether Hush is on (`shell/state` { hushed }): Quiet shows the truth, not only its last press. */
    hushed(on) { if (typeof on !== 'boolean' || s.quiet === on) return; s = { ...s, quiet: on }; if (s.at === 'quiet') render(); },
    /** (Mike, 2026-11-30) The screen said whether anybody's Do not disturb is on (`dnd/state` { active }): Quiet reads
     *  "End do not disturb" while it is. */
    dnd(on) { if (typeof on !== 'boolean' || s.dnd === on) return; s = { ...s, dnd: on }; if (s.at === 'quiet' || s.at === 'menu') render(); },
    get state() { return { ...s }; },
    destroy() { torn = true; if (timer != null) clearTimer(timer); timer = null; try { feed?.stop(); } catch { /* gone */ } feed = null; mount?.removeEventListener?.('click', onClick); },
  };
}

registerModule(
  { type: DIAL_TYPE, title: 'The Dial', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'A round menu you turn and press: the clock, music and its volume, quiet, and more to come. A knob, a switch or the buttons under it work it.',
    settings: DIAL_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let panel = null;
    // (row 2.422) ON A SCREEN WITH A DIAL BRAIN (dial_host.js), THIS PANEL ONLY SHOWS IT: the brain keeps the place in the
    // menu across a change of dashboard, which a panel cannot (it goes with its dashboard). The panel asks once; an answer
    // makes it a mirror: it draws the brain's face, its buttons send the Dial's words, and it tells the brain its
    // settings. With no answer (the Modules page, a preview) it is its own Dial, as before.
    let mirror = false, face = null, torn = false;
    const drawMirror = () => {
      if (torn || !mount) return;
      mount.innerHTML = `<div class="dl" data-dl data-dl-at="${face?.at || 'menu'}" data-dl-mirror>
        <div class="dl-face" data-dl-face aria-live="polite">${face?.svg || ''}</div>
        <div class="dl-buttons">
          <button type="button" data-dl-word="prev">Turn left</button>
          <button type="button" data-dl-word="select">Press</button>
          <button type="button" data-dl-word="next">Turn right</button>
          <button type="button" data-dl-word="back"${(face?.at || 'menu') === 'menu' ? ' disabled' : ''}>Back</button>
        </div></div>`;
    };
    const onMirrorClick = (e) => {
      const b = e.target?.closest?.('[data-dl-word]');
      if (b && !b.disabled) bus.publish(`${DIAL_TYPE}/${b.getAttribute('data-dl-word')}`, { source: 'dial-panel' });
    };
    const tellConfig = () => { try { bus.publish(DIAL_CONFIG_TOPIC, { config: dialConfig(state?.get?.() || {}) }); } catch { /* nobody listening */ } };
    return {
      init() {
        bus.subscribe(DIAL_FACE_TOPIC, (f) => {
          if (!f || typeof f.svg !== 'string') return;
          if (!mirror) { mirror = true; mount?.addEventListener?.('click', onMirrorClick); }
          face = f;
          drawMirror();
        });
        try { bus.publish(DIAL_ASK_TOPIC, { source: 'dial-panel' }); } catch { /* no screen */ }
        if (mirror) {
          tellConfig();
          state.subscribe?.(() => tellConfig());
          return;
        }
        panel = mountDial(mount, { state, publish: (topic, payload) => bus.publish(topic, payload), teamAddress: teamFrom(),
          playlists: () => musicHere(bus) });
        for (const w of ['next', 'prev', 'select', 'back']) bus.subscribe(`${DIAL_TYPE}/${w}`, () => panel?.word(w));
        bus.subscribe('shell/state', (p) => { if (p && typeof p.hushed === 'boolean') panel?.hushed(p.hushed); });
        // Do not disturb: told on change, and asked once now, since a bus keeps nothing for a panel that came later.
        bus.subscribe(DND_STATE_TOPIC, (p) => { if (p && typeof p.active === 'boolean') panel?.dnd(p.active); });
        try { bus.publish(DND_ASK_TOPIC, { source: 'dial' }); } catch { /* no screen to answer: Quiet stays Quiet */ }
        state.subscribe?.(() => panel?.refresh());
      },
      onResize() {},
      onHide() { state.flush?.(); },
      destroy() {
        torn = true;
        mount?.removeEventListener?.('click', onMirrorClick);
        try { panel?.destroy(); } catch { /* gone */ } panel = null;
      },
      __probe: () => ({ at: mirror ? face?.at || null : panel?.state.at || null, index: mirror ? face?.state?.index ?? null : panel?.state.index ?? null, mirror }),
    };
  },
);
