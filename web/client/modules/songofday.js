// modules/songofday.js — THE SONG OF THE DAY: a short tune woven from the themes of a person's people (row 2.309, note GV
// step 3; motif.js songOfDay). Instrumental, made in the browser, through the audio bus like every sound.
//
// A PANEL FIRST, NOT A DIRECTOR TURN, ARGUED: a director turn gets no audio bus today (director.js says so, "deliberately,
// and written down"), and a tune playing outside the speaker arbiter would not duck for a call. As its own panel it has the
// bus, and the person's people. A Lineup turn comes once the director passes the bus down.
//
// IT PLAYS WHEN ASKED (Play, or a switch's `select`), never by itself: a panel that made music on its own would be one more
// sound nobody chose. "Whose themes": the person's people (their own list), or names typed in the settings.

import { registerModule } from '../module.js';
import { songOfDay, playSong, SONG_MAX_VOICES } from '../motif.js';

export const SONG_TYPE = 'songofday';
export const SONG_DEFAULTS = Object.freeze({ whose: 'people', names: '', voices: SONG_MAX_VOICES, level: 1 });
export const SONG_SETTINGS = [
  { key: 'whose', label: 'Whose themes', kind: 'choice', default: 'people', level: 'essential',
    options: [{ value: 'people', label: 'Your people' }, { value: 'names', label: 'The names below' }] },
  { key: 'names', label: 'Names', kind: 'text', default: '', level: 'standard', maxLength: 300, placeholder: 'Nimrod, Grandpa, the cat',
    note: 'Separated by commas. Used when "Whose themes" is the names below. A name always makes the same theme.' },
  { key: 'voices', label: 'How many people a day', kind: 'choice', default: SONG_MAX_VOICES, level: 'advanced',
    options: [1, 2, 3, 4].map((n) => ({ value: n, label: String(n) })), note: 'The day chooses which, and the order.' },
  { key: 'level', label: 'How loud', kind: 'choice', default: 1, level: 'standard',
    options: [{ value: 0.5, label: 'Quiet' }, { value: 1, label: 'Usual' }] },
];

/** The settings in force. PURE. */
export function songConfig(s = {}) {
  const c = { ...SONG_DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
  if (!['people', 'names'].includes(c.whose)) c.whose = 'people';
  c.names = String(c.names ?? '');
  c.voices = [1, 2, 3, 4].includes(Number(c.voices)) ? Number(c.voices) : SONG_MAX_VOICES;
  c.level = [0.5, 1].includes(Number(c.level)) ? Number(c.level) : 1;
  return c;
}

/** The names a config plays, from the person's people or the typed list. PURE. */
export function namesFrom(cfg, people) {
  if (cfg.whose === 'names') return cfg.names.split(',').map((n) => n.trim()).filter(Boolean).map((name) => ({ name }));
  return (Array.isArray(people) ? people : []).map((p) => ({ name: p?.name || p?.displayName || '', motif: p?.motif || null }))
    .filter((p) => p.name);
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The panel, apart from the runtime (the suite drives this). `people()` resolves the person's people; `play(song, opts)`. */
export function mountSong(mount, { state, people = async () => [], play = playSong, bus = null, now = () => new Date() } = {}) {
  let list = [];
  let playing = null;
  let current = null;
  let torn = false;
  const cfg = () => songConfig(state?.get?.() || {});
  const song = () => songOfDay(namesFrom(cfg(), list), now(), { maxVoices: cfg().voices });
  function render() {
    if (torn || !mount) return;
    const s = song();
    const items = s.sections.map((x, i) => `<li data-sd-who${current === i ? ' class="sd-now"' : ''}>${esc(x.who)}</li>`).join('');
    mount.innerHTML = `<div class="sd" data-sd>
      <p class="sd-head">Today’s song</p>
      ${s.sections.length ? `<ol class="sd-list">${items}</ol><p class="sd-len">About ${Math.round(s.seconds)} seconds</p>`
        : `<p class="sd-empty" data-sd-empty>${cfg().whose === 'names' ? 'Type some names in the settings.' : 'No people yet: add your people, or type names in the settings.'}</p>`}
      <button type="button" data-sd-go${s.sections.length ? '' : ' disabled'}>${playing ? 'Stop' : 'Play'}</button></div>`;
  }
  function toggle() {
    if (torn) return false;
    if (playing) { playing.stop(); return false; }
    const s = song();
    if (!s.sections.length) return false;
    playing = play(s, { bus, level: cfg().level, onSection: (i) => { current = i; render(); } });
    render();
    Promise.resolve(playing.done).finally(() => { playing = null; current = null; render(); });
    return true;
  }
  const onClick = (e) => { if (e.target?.closest?.('[data-sd-go]')) toggle(); };
  mount?.addEventListener?.('click', onClick);
  render();
  Promise.resolve().then(() => people()).then((p) => { if (!torn) { list = Array.isArray(p) ? p : []; render(); } }, () => {});
  return {
    toggle, refresh: render, song, get playing() { return !!playing; },
    destroy() { torn = true; try { playing?.stop(); } catch { /* gone */ } mount?.removeEventListener?.('click', onClick); },
  };
}

registerModule(
  { type: SONG_TYPE, title: 'Song of the day', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'A short tune made from the themes of your people, different each day. It plays when you press Play.',
    settings: SONG_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let panel = null;
    return {
      init() {
        panel = mountSong(mount, { state, bus: ctx.audio || null,
          people: async () => {
            if (typeof ctx.profiles?.people !== 'function') return [];
            try { return (await ctx.profiles.people(ctx.personId || undefined)) || []; } catch { return []; }
          } });
        bus.subscribe(`${SONG_TYPE}/select`, () => panel?.toggle());
        state.subscribe?.(() => panel?.refresh());
      },
      onResize() {},
      onHide() { state.flush?.(); },
      destroy() { try { panel?.destroy(); } catch { /* gone */ } panel = null; },
      __probe: () => ({ playing: !!panel?.playing, people: panel?.song?.().sections.map((s) => s.who) || [] }),
    };
  },
);
