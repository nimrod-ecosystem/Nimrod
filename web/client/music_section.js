// music_section.js: "MUSIC ▸" ON THE BAR. The person's playlists, or a mood, typed or picked. Row 2.894, 2026-12-29.
//
// Mike: "go to music and you do like, okay, Spotify, play this playlist", "with that you just like type in a mood, be like, okay, sad. And
// then it starts from there", and "continue the same music from like game to game".
//
// NOTHING HERE PLAYS A NOTE OR KEEPS A LIST. The playlists are the person's favorites (music_favourites.js), started by the message every
// other way in uses (`music/play`, answered by music_player.js). The moods are moods.js's, whose player the page keeps, so a mood goes on
// from one game to the next. This is the buttons, laid out as "Sound ▸" is (sound_section.js) and folded for its reason: one more button on
// the bar, not twenty.
//
// ONE OR THE OTHER. A mood picked while a playlist plays stops the playlist, and a playlist that starts stops the mood. FOR leaving both to
// audio_bus.js, which lets a playlist win and has the mood wait: nobody loses anything. AGAINST, and it wins: somebody who presses "Sad"
// while a playlist plays would hear nothing change. The mood is stopped only once the playlist IS playing, so one that cannot start leaves
// the music that was on.
//
// A PLAYLIST NEEDS A MUSIC PANEL, for the player is in it: Spotify's and YouTube's have to be somewhere on the page. With none on the screen
// this says so, and "Open Music" opens one in a corner over what is there (voice_open.js), then plays what was pressed. AGAINST opening it
// at the first press: it covers a part of the screen and takes the switch until it is closed, so that is asked. It stays until it is closed:
// closing by itself after two quiet minutes, as other things opened that way do, would stop the music.
//
// A FEW FIRST, THE REST BEHIND "MORE": a switch steps through every button there is.
import { MOODS, MOOD_TOPICS, moodFor } from './moods.js';
import { SPEECH_OPEN_TOPIC } from './input_speech.js';
import { stepVolume, VOLUME_STEPS } from './sound_section.js';
import { createBarMenu } from './bar_menu.js';
import { newWords } from './browser_translate.js';

export const MUSIC_ACT = 'music';
// music_player.js MUSIC_TOPICS, written out: a screen with no Music panel need not load the player and Spotify's part of it to draw its bar.
// The suite checks they agree.
export const MUSIC_TOPICS = Object.freeze({ play: 'music/play', stop: 'music/stop', confirm: 'music/confirm', now: 'music/now', who: 'music/who', here: 'music/here' });
export const FIRST_SHOWN = 5;              // as many as moods.js names when it is asked for one it does not have
// The bar goes away after a few seconds, and a letter typed is not a press on it. So it waits this long after the last one: time to look for a
// key, and not so long that a box somebody left keeps the bar up.
export const TYPING_MS = 30000;
// How long an opened Music panel is given to have the person's list, and how often it is asked.
export const OPENING_MS = 15000, ASK_EVERY_MS = 500;

const CSS_ID = 'nimrod-music-section';
function ensureCss(doc) {
  if (doc.getElementById(CSS_ID)) return;
  const st = doc.createElement('style');
  st.id = CSS_ID;
  st.textContent = '.mus-mix{order:-1;flex:1 1 100%;min-width:0;max-height:32vh;overflow:auto;display:flex;flex-direction:column;gap:8px;color:var(--bar-soft,#cfe0d6);font:.82rem system-ui,sans-serif}'
    + '.mus-mix[hidden],.mus-mix [hidden]{display:none!important}'
    + '.mus-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}'
    + '.mus-head{flex:0 0 5.5em;font-weight:700}'
    + '.mus-say{flex:1 1 12em;min-width:0;margin:0;overflow-wrap:anywhere}'
    + '.mus-mix button,.mus-mix input{font:inherit;color:var(--bar-soft,#cfe0d6);background:transparent;border:1px solid var(--bar-edge,rgba(255,255,255,.22));border-radius:9px;padding:6px 10px;min-height:36px;max-width:100%;box-sizing:border-box}'
    + '.mus-mix button{min-width:44px;cursor:pointer;overflow-wrap:anywhere}'
    + '.mus-mix input{flex:1 1 10em;min-width:0;border-color:var(--bar-edge,rgba(255,255,255,.5))}'
    + '.mus-mix input::placeholder{color:var(--bar-soft,#cfe0d6);opacity:.8}'
    + '.mus-mix button:hover{background:var(--bar-hover,rgba(255,255,255,.10))}'
    + '.mus-mix button:disabled{opacity:.6;border-style:dashed;cursor:default}'
    + '.mus-mix button[data-on="1"]{background:var(--highlight);border-color:var(--bar-on-edge,var(--highlight));color:#1a1408;font-weight:700}'
    + '.mus-mix form{display:contents}'
    + '@media (max-width:480px){.mus-head{flex-basis:100%}.kiosk>.k-controls:has(.mus-mix:not([hidden])){max-height:calc(66vh / var(--bar-zoom,1))}}';
  (doc.head || doc.documentElement).append(st);
}

/**
 * The section, for one bar (the plain one, and a placed one, each have theirs).
 *   root     the bar; the rows are put in it
 *   actions  its buttons; "Music ▸" goes before "Sound ▸"
 *   bus      the screen's
 *   playlists()  the person's favorites now, [{ id, name }]
 *   onOpen(open) after it opens or folds
 *   hold(on)     keep the bar up while somebody types
 * Returns { toggle(on), isOpen, fold, paint, destroy }.
 */
export function createMusicSection({ root, actions, bus = null, playlists = () => [], onOpen = null, hold = null,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t) } = {}) {
  const doc = root?.ownerDocument;
  if (!doc || !actions || typeof bus?.subscribe !== 'function') return { toggle() {}, isOpen: () => false, fold() {}, paint() {}, destroy() {} };
  ensureCss(doc);
  let open = false, dead = false, shown = null;       // shown: 'list', 'mood', or null for both
  let mood = { playing: false, waiting: false, id: null, name: '', say: '', volume: 0.5 };      // mood/state
  let now = { playing: false, name: null, message: '', asking: null };                         // music/now
  let wanted = null;               // the playlist pressed last, until it plays: { id, name }
  let news = '', needs = false, wait = null, waited = 0, typing = null, asked = false;
  const more = { list: false, mood: false }, sigs = {};
  const send = (topic, msg = {}) => { try { bus.publish(topic, msg); } catch (err) { console.error('music section', topic, err); } };
  const make = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const btn = (key, text, press) => { const b = make('button', '', text); b.type = 'button'; b.dataset.musicKey = key; b.addEventListener('click', press); return b; };
  const favs = () => { try { return (playlists() || []).filter((f) => f?.id && f.name); } catch (err) { console.error('music section: playlists', err); return []; } };
  const moodOn = () => !!(mood.playing || mood.waiting);

  const opener = make('button');
  opener.type = 'button';
  opener.dataset.act = MUSIC_ACT;
  opener.dataset.opens = 'music';                    // the bar's switch walk: pressing it goes into the rows
  opener.addEventListener('click', () => api.toggle());
  actions.insertBefore(opener, actions.querySelector(':scope > [data-act="sound"]') || actions.querySelector(':scope > [data-act="hush"]'));

  const mix = make('div', 'mus-mix');
  mix.dataset.musicMix = '';
  mix.hidden = true;
  mix.setAttribute('role', 'group');
  mix.setAttribute('aria-label', 'music: a playlist, or a mood');
  const top = make('div', 'mus-row'), say = make('p', 'mus-say');
  say.setAttribute('role', 'status');
  const yes = btn('yes', 'Yes, play it', () => send(MUSIC_TOPICS.confirm));
  const openMusic = btn('open', 'Open Music', openPanel);
  const stop = btn('stop', 'Stop the music', () => { forget(); if (moodOn()) send(MOOD_TOPICS.stop); if (now.playing) send(MUSIC_TOPICS.stop); paint(); });
  const turn = (dir) => () => send(MOOD_TOPICS.volume, { value: stepVolume(mood.volume, dir) });
  const down = btn('down', '−', turn(-1)), up = btn('up', '+', turn(1));
  top.append(say, yes, openMusic, stop, down, up);
  const lists = make('div', 'mus-row'), moods = make('div', 'mus-row');
  const typed = make('div', 'mus-row'), form = make('form'), box = make('input');
  box.type = 'text'; box.placeholder = 'Type a mood, like sad'; box.maxLength = 80; box.autocomplete = 'off';       // moods.js reads 40 words at most
  box.setAttribute('aria-label', 'Type a mood');
  const go = btn('go', 'Play this mood', () => {}); go.type = 'submit';
  form.append(box, go);
  typed.append(form);
  mix.append(top, lists, moods, typed);
  root.append(mix);
  const room = createBarMenu(root, mix);             // over the panels, and not at their expense: as Sound's does

  /* ---------- typing keeps the bar up, for a while ---------- */
  function doneTyping() { if (!typing) return; clearTimer(typing); typing = null; try { hold?.(false); } catch (err) { console.error('music section: hold', err); } }
  function isTyping() {
    if (!hold || !open) return;
    if (typing) clearTimer(typing);
    else { try { hold(true); } catch (err) { console.error('music section: hold', err); } }
    typing = setTimer(doneTyping, TYPING_MS);
  }
  for (const ev of ['focus', 'input']) box.addEventListener(ev, isTyping);
  box.addEventListener('blur', doneTyping);

  /* ---------- a mood ---------- */
  function forget() { if (wait) clearTimer(wait); wait = null; wanted = null; news = ''; needs = false; }
  function startMood(what) {
    forget();
    if (now.playing) send(MUSIC_TOPICS.stop);
    send(MOOD_TOPICS.set, what);
    paint();
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = box.value.trim();
    if (!text) { box.focus(); return; }
    // One it does not know changes nothing: the page's player answers with some that it does.
    if (!moodFor(text)) { forget(); asked = true; send(MOOD_TOPICS.set, { text }); asked = false; return; }
    box.value = '';
    startMood({ text });
  });

  /* ---------- a playlist ---------- */
  /** The names a Music panel on this screen can play, or null with no such panel. It answers at once. */
  function there() {
    let names = null;
    const off = bus.subscribe(MUSIC_TOPICS.here, (p) => { names = Array.isArray(p?.names) ? p.names : []; });
    send(MUSIC_TOPICS.who);
    off?.();
    return names;
  }
  const play = () => { needs = false; news = ''; send(MUSIC_TOPICS.play, { id: wanted.id, name: wanted.name }); };
  function startList(f) {
    forget();
    wanted = { id: f.id, name: f.name };
    if (there()) play();
    else { needs = true; news = `“${f.name}” needs a Music panel, and there is none on this screen. Open one in a corner, or pick a mood.`; }
    paint();
  }
  function openPanel() {
    if (!wanted) return;
    let taken = false;
    send(SPEECH_OPEN_TOPIC, { module: 'music', moduleHeard: 'music', place: 'corner', verb: 'open', stay: true, claim: () => { taken = true; } });
    needs = false;
    news = taken ? 'Opening Music in a corner. Smaller, on the bar, closes it.' : 'Music cannot be opened here. Put a Music panel on this dashboard.';
    waited = 0;
    if (taken) look();
    paint();
  }
  /** The panel is up when it answers, and has the list when the name is in its answer. */
  function look() {
    wait = setTimer(() => {
      wait = null;
      if (dead || !wanted) return;
      waited += ASK_EVERY_MS;
      if (there()?.includes(wanted.name)) { play(); paint(); return; }
      if (waited < OPENING_MS) { look(); return; }
      wanted = null; news = 'Music did not open in time. Press the playlist again.'; paint();
    }, ASK_EVERY_MS);
  }

  /* ---------- drawing ---------- */
  /** One row of choices: a few, the one that is on, and "More". Made again only when the choices change, so the focus stays. */
  function choices(host, kind, head, all, onId, press, none = '') {
    const shown = more[kind] ? all : all.filter((x, i) => i < FIRST_SHOWN || x.id === onId);
    const sig = JSON.stringify([shown.map((x) => [x.id, x.name]), all.length, more[kind]]);
    if (sigs[kind] !== sig) {
      sigs[kind] = sig;
      const had = host.contains(doc.activeElement) ? doc.activeElement.dataset.musicKey : null;
      host.replaceChildren(make('span', 'mus-head', head), ...shown.map((x) => btn(`${kind}:${x.id}`, x.name, () => press(x))));
      if (!all.length) host.append(make('p', 'mus-say', none));
      if (all.length > FIRST_SHOWN) host.append(btn(`${kind}-more`, more[kind] ? `Fewer ${head.toLowerCase()}` : `All ${all.length} ${head.toLowerCase()}`, () => { more[kind] = !more[kind]; paint(); }));
      if (had) [...host.querySelectorAll('button')].find((b) => b.dataset.musicKey === had)?.focus();
    }
    for (const x of shown) {
      const b = [...host.children].find((c) => c.dataset.musicKey === `${kind}:${x.id}`), on = x.id === onId;
      const text = on ? `✓ ${x.name}` : x.name;
      if (newWords(b, text)) b.textContent = text;
      b.dataset.on = on ? '1' : '0';
      b.setAttribute('aria-pressed', String(on));
    }
  }
  const set = (el, words) => { if (newWords(el, words)) el.textContent = words; };
  function paint() {
    if (dead) return;
    const on = moodOn() || !!now.playing;
    set(opener, open ? 'Music ◂' : on ? 'Music • ▸' : 'Music ▸');
    opener.setAttribute('aria-expanded', String(open));
    const what = now.playing ? (now.name || 'a playlist') : moodOn() ? mood.name : '';
    opener.title = what ? `playing: ${what}. Open this to change or stop it` : 'play one of your playlists, or music in a mood';
    opener.setAttribute('aria-label', what ? `Music, playing ${what}` : 'Music');
    if (!open) { room.show(false); return; }
    set(say, news || (wanted && now.message) || (now.playing ? `Playing: ${what}.` : mood.say || 'Nothing is playing.'));
    yes.hidden = !(wanted && now.asking);
    openMusic.hidden = !needs;
    stop.disabled = !on;
    // A playlist's loudness is its panel's, in Sound.
    for (const [b, dir, word] of [[down, -1, 'quieter'], [up, 1, 'louder']]) {
      b.hidden = !moodOn();
      b.disabled = dir < 0 ? mood.volume <= VOLUME_STEPS[0] : mood.volume >= VOLUME_STEPS[VOLUME_STEPS.length - 1];
      b.setAttribute('aria-label', `The mood music: ${word}`);
    }
    const all = favs();
    // A bar with its buttons in tabs has one for each (bar_tabs.js), so only that one's rows are shown. Here because `choices` keeps them drawn.
    lists.hidden = shown === 'mood'; moods.hidden = typed.hidden = shown === 'list';
    choices(lists, 'list', 'Playlists', all, now.playing ? all.find((f) => f.name === now.name)?.id : null, startList, 'None yet. Add some in a Music panel, or on the Media page.');
    choices(moods, 'mood', 'Moods', MOODS, moodOn() ? mood.id : null, (m) => startMood({ id: m.id }));
    room.show(true);               // last, so it is measured with everything in it
  }

  const offs = [
    bus.subscribe(MOOD_TOPICS.state, (s) => { if (!s) return; mood = { ...mood, ...s }; if (asked) news = mood.say; paint(); }),
    bus.subscribe(MUSIC_TOPICS.now, (s) => {
      if (!s) return;
      now = { playing: !!s.playing, name: s.name || null, message: s.message || '', asking: s.asking || null };
      if (wanted && now.playing && now.name === wanted.name) { forget(); if (moodOn()) send(MOOD_TOPICS.stop); }
      paint();
    }),
  ];
  const api = {
    /** `only`: 'list' or 'mood', to show that one's rows alone. */
    toggle(want = !open, only = null) {
      if (dead) return;
      if (want && open && only !== shown) { shown = only; paint(); return; }
      if (!!want === open) return;
      shown = want ? only : null;
      open = !!want;
      if (!open) doneTyping();
      paint();
      try { onOpen?.(open); } catch (err) { console.error('music section', err); }
    },
    isOpen: () => open,
    only: () => shown,
    fold() { if (open) { open = false; doneTyping(); paint(); } },
    paint,
    destroy() { doneTyping(); forget(); dead = true; for (const off of offs) { try { off?.(); } catch { /* gone */ } } opener.remove(); room.destroy(); mix.remove(); },
  };
  paint();
  send(MOOD_TOPICS.ask);           // answered at once, so last
  return api;
}
