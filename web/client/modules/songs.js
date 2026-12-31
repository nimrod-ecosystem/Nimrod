// modules/songs.js - SONGS: CLIPS PLACED AT BARS, UNDER EACH OTHER, FROM A BEGINNING TO AN END (row 2.878, beta).
//
// Mike, 2026-12-29, on one maker for games, music, and video: "automating things over time". The plan he said "go ahead and start building" to has a song arranger in it, on the line of time.
//
// WHAT IS WHOSE: a song is ../songs.js's, keeping it ../songs_kept.js's, playing it ../songs_play.js's and ../band.js's, the clips ../clips.js's, their notes ../note_editor.js's, and Save as
// ../save_as.js's. This is the page, and nothing here has a clock.
//
//   *** A BUTTON FOR EVERYTHING. *** The picture of the song is for a finger or a mouse, and is hidden from a switch's walk and from a screen reader: each thing it does has a button under it, in
//   the order somebody would want them. "Put a clip in" goes where they are in the song, or in the next place with room, so one switch makes a song with nobody hunting for a gap.
//
//   *** WHAT IS MADE HERE GOES TO THE REST OF THE SITE. *** A clip made or changed here is kept with somebody's clips, so the Clips panel, a game, and another song have it too. The song keeps its
//   own copy, and says so when that clip is changed somewhere else.
import { registerModule } from '../module.js';
import { createBand, SONG_TEMPO } from '../band.js';
import { METERS } from '../music_schema.js';
import { TICK, EASE } from '../time_keys.js';
import * as S from '../songs.js';
import { createSongs, ROW } from '../songs_kept.js';
import { createSongPlayer } from '../songs_play.js';
import { PHRASE_PREFIX, COLUMN_WORDS, clipsIn, newPhraseId, normalizeOwn } from '../clips.js';
import { createNoteEditor, emptyPhrase } from '../note_editor.js';
import { SHARED_KEY, savedKits, savedSounds } from '../sound_names.js';
import { createSongPads, recordingsIn, missingWords } from '../song_pads.js';
import { PHRASES } from '../phrases.js';
import { INSTRUMENTS, readyName } from '../instruments.js';
import { READY_KITS } from '../drum_kits.js';
import { createMusicOut, MUSIC_PORTS } from '../music_out.js';
import { createPorts } from '../ports.js';
import { createPanelButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { confirmInPlace, promptInPlace } from '../ask_in_place.js';
import { followPanelSpeaker } from '../speakers.js';
import { openChoiceDialog } from '../choice_picker.js';
import { createSaved, readSaved, fileWords, handOver, FILE_MOST } from '../save_as.js';
import { isMidi, readMidi, MIDI_ACCEPT, MIDI_BYTES_MAX } from '../midi_file.js';
import { midiOfSong, songOfMidi } from '../songs_midi.js';
import { soundOfSong } from '../songs_sound.js';
import { createSaveView } from '../save_as_view.js';
import { freeName } from '../home_dashboard.js';
import { esc } from '../esc.js';

export const TYPE = 'songs';
export const TITLE = 'Songs';
export const TOPICS = Object.freeze({ play: 'songs/play', stop: 'songs/stop', start: 'songs/start', ask: 'songs/ask', state: 'songs/state' });
export const SONG_PORTS = [
  { id: 'play', direction: 'in', class: 'event', type: 'signal', label: 'Play or stop' },
  { id: 'start', direction: 'in', class: 'event', type: 'signal', label: 'Play from the start' },
  { id: 'ended', direction: 'out', class: 'event', type: 'signal', label: 'The song is over' },
  ...MUSIC_PORTS,
];
export const SETTINGS = [PANEL_BUTTONS_FIELD];
const KEYS = Object.freeze(['C', 'C sharp', 'D', 'E flat', 'E', 'F', 'F sharp', 'G', 'A flat', 'A', 'B flat', 'B']);
const SPEED_STEP = 4, LEVEL_STEP = 0.1;
const LOOK_ON = 4;                       // bars drawn after the end, so there is somewhere to press for more
const EDIT_LEVEL = S.LEVEL;
const STOP_AFTER_MIN = 60;               // as Clips: a song that goes round, left on by mistake, has a way to end by itself
/** How far one press moves something. A bar is what somebody mostly wants, and a sixteenth is the least there is. */
const STEPS = Object.freeze({ bar: 'a bar', beat: 'a beat', small: 'a sixteenth note' });

/** Where a beat is, as somebody says it: "bar 5", "bar 5, beat 3", or "bar 5, beat 3 and a half". PURE. */
export function placeWords(song, beat) {
  const bar = METERS[song.meter], n = Math.floor(beat / bar), in1 = beat - n * bar, whole = Math.floor(in1), part = { 0.25: ' and a quarter', 0.5: ' and a half', 0.75: ' and three quarters' }[in1 - whole] || '';
  return `bar ${n + 1}${in1 ? `, beat ${whole + 1}${part}` : ''}`;
}
/** How long something is: "4 bars", "3 beats". PURE. */
export function longWords(song, beats) { const bar = METERS[song.meter], n = beats % bar ? beats : beats / bar; return `${n} ${beats % bar ? 'beat' : 'bar'}${n === 1 ? '' : 's'}`; }

const STYLE_ID = 'songs-style';
const CSS = `
.so{box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:.5rem;display:flex;flex-direction:column;gap:.6rem;color:var(--text);font-family:var(--font);outline:none}
.so *{box-sizing:border-box}
.so p,.so h3,.so h4{margin:0}
.so h3,.so h4{font-size:1rem;color:var(--text-strong, var(--text))}
.so:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.so .is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.so .n-btn[aria-pressed="true"]{border-width:4px;border-color:var(--text-strong, currentColor)}
.so .cl-row,.so .mk-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.so .cl-row h4,.so .cl-row p{flex-basis:100%}
.so-say{min-height:1.4em}
.so summary{min-height:44px;padding:.6rem 0;font-weight:700;cursor:pointer}
.so details>:not(summary)+*{margin-top:.5rem}
.so label{display:flex;flex-direction:column;gap:.15rem}
.so-map{overflow-x:auto;border:1px solid var(--see-line,var(--border, currentColor));border-radius:.6rem;flex:none}
.so-in{position:relative;min-width:100%;cursor:pointer;touch-action:pan-x pan-y}
.so-bars{position:relative;height:1.3rem;font-size:.75rem}
.so-bars span{position:absolute;top:.1rem;padding-left:.2rem;border-left:1px solid currentColor}
.so-line{position:relative;height:2.6rem;border-top:1px solid var(--see-line,var(--border, currentColor))}
.so-line.is-row{background:var(--surface-2, var(--surface))}
.so-name{position:sticky;left:0;display:inline-block;max-width:9rem;padding:0 .3rem;font-size:.75rem;line-height:1rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.so-spot{position:absolute;top:1rem;bottom:.15rem;overflow:hidden;padding:0 .3rem;border:2px solid var(--see-line,var(--border, currentColor));border-radius:.35rem;background:var(--see-btn,var(--surface));color:var(--text);font-size:.8rem;line-height:1.1rem;white-space:nowrap}
.so-spot.is-on{border-width:4px;border-color:var(--text-strong, currentColor);line-height:.9rem}
.so-line.is-quiet .so-spot{border-style:dashed}
.so-at{position:absolute;top:0;bottom:0;margin-left:-1px;border-left:3px dashed var(--text-strong, currentColor);pointer-events:none}
.so-now{position:absolute;top:0;bottom:0;width:3px;margin-left:-1px;background:var(--text-strong, currentColor);pointer-events:none}
.so-strip{height:48px;border:1px solid var(--see-line,var(--border, currentColor));border-radius:.6rem;overflow:hidden}
.so-strip svg{display:block;width:100%;height:100%}
.so-strip polyline{fill:none;stroke:currentColor;stroke-width:2;vector-effect:non-scaling-stroke}
`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', routesSound: true, settings: SETTINGS, ports: SONG_PORTS,
    description: 'make a song out of clips: put them at bars, under each other, and play it from anywhere. Each row can have its own instrument, and get louder or softer as the song goes. Everything has a button, so one switch can do it all.' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let kept = null, shared = null, root = null, band = null, player = null, walk = null, follow = null, ports = null, editor = null, saves = null, choosing = null, frame = null, dead = false;
    let ending = 0, at = 0, rowId = null, spotAt = null, step = 'bar', number = 'level', said = '', drawn = '', told = '', fileSaid = '', making = null;
    const offs = [];
    const setTimer = ctx.setTimer || ((fn, ms) => setTimeout(fn, ms)), clearTimer = ctx.clearTimer || ((id) => clearTimeout(id));
    const raf = ctx.everyFrame || ((fn) => { let id = 0; const go = () => { id = requestAnimationFrame(go); fn(); }; id = requestAnimationFrame(go); return () => cancelAnimationFrame(id); });
    const pool = () => { try { return shared?.get?.() || {}; } catch { return {}; } };
    const pads = createSongPads({ row: pool, sounds: ctx.padSounds || null }), soundsFor = ctx.instrumentFor || pads.instrumentFor;
    let padsFor = '', padsGone = 0;
    /** The recordings on its kits' pads are read as soon as a kit is in the song: Play does not wait. */
    function readPads() { const files = recordingsIn(song(), pool()).join(); if (files !== padsFor) { padsFor = files; pads.ready(song()).then((n) => { if (padsFor === files) padsGone = n; }); } }
    const $ = (q) => root.querySelector(q);
    const song = () => kept.get(), bar = () => METERS[song().meter];
    const row = () => song().rows.find((r) => r.id === rowId) || song().rows[0] || null;
    const spot = () => row()?.spots.find((s) => s.at === spotAt) || null;
    const by = () => ({ bar: bar(), beat: 1, small: TICK })[step];
    const tell = (t) => { said = t; if (root) $('[data-say]').textContent = t; };
    const btn = (act, label, extra = '') => `<button type="button" class="n-btn is-tool" data-act="${act}" data-walk-key="${act}"${extra}>${label}</button>`;
    const part = (label, html, more = '') => `<div class="cl-row" data-walk-section role="group" aria-label="${esc(label)}"${more}>${html}</div>`;
    const upper = (t) => t[0].toUpperCase() + t.slice(1);
    const clipName = (s) => song().clips[s.clip].name;
    const spotWords = (s) => `${clipName(s)}, ${placeWords(song(), s.at)}`;

    // ---- playing ----
    function play(from) {
      if (!S.longOf(song())) { tell('This song is empty. Press “Give me a song to start with”, or “Pick a clip”.'); return false; }
      if (editor) edit(null);
      clearTimer(ending);
      if (!player.play(from)) { tell('There is no sound to be had here.'); return false; }
      tell(band.state().waiting ? 'Waiting for the speaker. It starts when the other sound stops.' : `Playing from ${placeWords(song(), from < S.longOf(song()) ? from : 0)}.${padsGone ? ` ${missingWords(padsGone, song())}` : ''}`);
      ending = setTimer(() => stop('It stopped by itself after an hour. Press Play for more.'), STOP_AFTER_MIN * 60000);
      watch(); draw(); return true;
    }
    function stop(words = 'Stopped.') { clearTimer(ending); if (!player.stop()) return false; watch(); draw(); tell(words); return true; }
    function over() { clearTimer(ending); watch(); draw(); tell('That is the end of the song.'); ports?.emit('ended', true); }
    // *** THE PLACE SOMEBODY WORKS AT IS NOT THE LINE THAT PLAYS. *** `at` is where a clip goes in and where Play begins, and it stays put while the song goes on. FOR one place for both: less to
    // explain. AGAINST, and it won: somebody building with one switch would make the music jump with each step they take, and lose their place each time they listen.
    const toggle = () => (player.playing() ? stop() : play(at));
    /** The line on the picture is moved in place while it plays, so nothing under somebody's finger or light is made again. */
    function line() {
      const el = $('[data-now]'), beat = player.beat(); if (!el) return;
      const map = $('[data-map]'), x = ((beat ?? 0) / shown()) * 100; el.style.left = `${x}%`;
      el.hidden = beat === null;
      if (beat !== null) { const px = (x / 100) * map.scrollWidth; if (px < map.scrollLeft || px > map.scrollLeft + map.clientWidth) map.scrollLeft = Math.max(0, px - 40); }
    }
    function watch() { const on = player.playing(); if (on && !frame) frame = raf(line); if (!on && frame) { frame(); frame = null; } own.changed(); say(); }
    function say() { const now = JSON.stringify({ playing: player.playing(), song: song().name }); if (now !== told) { told = now; try { bus.publish(TOPICS.state, JSON.parse(now)); } catch { /* nobody listening */ } } }

    // ---- the page ----
    const ownButtons = () => [{ key: 'play', label: player?.playing() ? 'Stop' : 'Play', title: player?.playing() ? 'stop the song' : 'play from where you are in it' }, { key: 'begin', label: 'From the start', title: 'play the song from its start' },
      { key: 'undo', label: 'Undo', title: 'take the last change back', off: !kept?.canUndo() }, { key: 'redo', label: 'Redo', title: 'make it again', off: !kept?.canRedo() }];
    const own = createPanelButtons(ctx, { items: ownButtons, press: (k) => press(k), redraw: () => draw() });
    /** Beats the picture shows. */
    const shown = () => Math.min(S.LONG_MOST, Math.max(16 * bar(), S.longOf(song()) + LOOK_ON * bar(), at + bar()));
    function mapHtml() {
      const s = song(), all = shown(), pc = (b) => `${Math.round((b / all) * 1e5) / 1e3}%`, bars = all / bar(), every = bars > 64 ? 8 : 4;
      return `<div class="so-map" data-map aria-hidden="true"><div class="so-in" data-in style="width:${Math.round(bars * 2.4)}rem"><div class="so-bars">${Array.from({ length: Math.ceil(bars / every) }, (_, i) => `<span style="left:${pc(i * every * bar())}">${i * every + 1}</span>`).join('')}</div>${
        s.rows.map((r) => `<div class="so-line${r === row() ? ' is-row' : ''}${r.quiet ? ' is-quiet' : ''}" data-line="${r.id}"><span class="so-name">${esc(r.name)}${r.quiet ? ' (quiet)' : ''}</span>${r.spots.map((x) => `<div class="so-spot${r === row() && x.at === spotAt ? ' is-on' : ''}" data-spot="${x.at}" style="left:${pc(x.at)};width:${pc(x.long)}">${esc(clipName(x))}</div>`).join('')}</div>`).join('')
      }<div class="so-at" style="left:${pc(at)}"></div><div class="so-now" data-now hidden></div></div></div>`;
    }
    const sounds = () => [['', 'Each clip’s own'], ...INSTRUMENTS.map((k) => [`ready:${k}`, readyName(k)]), ...savedSounds(pool()).map((x) => [`mine:${x.id}`, x.name]),
      ...Object.entries(READY_KITS).filter(([k]) => k !== 'empty').map(([k, v]) => [`kit:${k}`, v.name]), ...savedKits(pool()).map((k) => [`kit:${k.id}`, k.name])];
    const soundWord = (v) => sounds().find(([x]) => x === (v || ''))?.[1] || 'One that is gone';
    const percent = (v) => `${Math.round(v * 100)}%`;
    /** What can change over the song: its end among the tracks, what it is called, how a value of it is said, and how far one press goes. */
    const NUMBERS = {
      level: { label: 'How loud this row is', to: () => ({ instance: row()?.id, port: 'level' }), words: percent, by: 0.1 },
      tone: { label: 'This row’s filter', to: () => ({ instance: row()?.id, port: 'tone' }), words: (v) => (Math.abs(v) < 0.05 ? 'open' : `${percent(Math.abs(v))} ${v < 0 ? 'muffled' : 'thin'}`), by: 0.2 },
      speed: { label: 'How fast the song is', to: () => ({ instance: S.SONG, port: 'speed' }), words: (v) => `${Math.round(v)} beats a minute`, by: SPEED_STEP },
      open: { label: 'How bright the song is', to: () => ({ instance: S.SONG, port: 'open' }), words: percent, by: 0.1 },
    };
    const trackNow = () => { const to = NUMBERS[number].to(); return song().tracks.find((t) => t.to.instance === to.instance && t.to.port === to.port) || null; };
    /** What an empty song shows first. Mike, 2026-12-31: it said to put a clip in first, and nothing said what that is or how. */
    const startHtml = () => part('Start here', `<h4>Start here</h4><p>A song is made of clips. A clip is a short piece of music, such as four bars of drums.</p>${btn('starter', 'Give me a song to start with')}${btn('first', 'Pick a clip', ' aria-haspopup="dialog"')}`);
    function rowHtml() {
      const s = song(), r = row(), x = spot(), here = placeWords(s, at), free = r && S.nextFree(s, r.id, at, bar());
      let out = part('Rows', `<h4>Rows</h4>${s.rows.map((q) => btn(`row:${q.id}`, esc(q.name), ` aria-pressed="${q === r}"`)).join('')}${btn('addrow', 'Add a row', s.rows.length >= S.ROWS_MOST ? ' disabled' : '')}`);
      if (!r) return `${out}<p>A row holds one clip after another. Rows play together. Add one to begin.</p>`;
      out += part(`In ${r.name}`, `<h4>In ${esc(r.name)}</h4>${btn('put', `Put a clip in at ${placeWords(s, free ?? at)}`, ' aria-haspopup="dialog"')}${btn('make', 'Make a new clip')}${r.spots.map((q) => btn(`spot:${q.at}`, esc(upper(spotWords(q))), ` aria-pressed="${q === x}"`)).join('')}`);
      if (x) {
        const newer = S.newerClips(s, clipsIn(pool()).map((c) => c.phrase)).some((n) => n.clip === x.clip), others = s.rows.length > 1;
        out += part(clipName(x), `<h4>${esc(upper(spotWords(x)))}, for ${longWords(s, x.long)}</h4>${btn('x:earlier', 'Earlier')}${btn('x:later', 'Later')}${btn('x:longer', 'Longer')}${btn('x:shorter', 'Shorter')}${btn('again', 'Again after it')}${
          at > x.at && at < x.at + x.long ? btn('cut', `Cut it at ${here}`) : ''}${others ? btn('other', 'Into another row', ' aria-haspopup="dialog"') : ''}${btn('notes', 'Change its notes')}${newer ? btn('newer', 'Use the newer one') : ''}${btn('out', 'Take it out')}${
          newer ? '<p>This clip was changed since it was put here. The song still has it as it was.</p>' : ''}`);
      }
      out += part(`The row ${r.name}`, `<h4>The row ${esc(r.name)}</h4>${btn('sound', `Played on: ${esc(soundWord(r.sound))}`, ' aria-haspopup="dialog"')}${btn('r:softer', 'Quieter')}${btn('r:louder', 'Louder')}<span>${percent(r.level)}</span>${btn('quiet', r.quiet ? 'Let it be heard' : 'Turn it off')}${btn('rowname', 'Rename')}${btn('rowout', 'Take the row out')}`);
      return out;
    }
    function numbersHtml() {
      const s = song(), n = NUMBERS[number], t = trackNow(), to = n.to(), v = S.numberAt(s, to, at), here = placeWords(s, at), key = t?.keys.find((k) => k[0] === at);
      if (v === null) return '<p>Add a row first.</p>';
      const [lo, hi] = (to.instance === S.SONG ? S.SONG_NUMBERS : S.ROW_NUMBERS)[to.port], all = shown(), xy = (b) => `${Math.round((b / all) * 1e4) / 100},${Math.round((96 - ((S.numberAt(s, to, b) - lo) / (hi - lo)) * 92) * 100) / 100}`;
      return `${part('What changes', Object.entries(NUMBERS).map(([k, x]) => btn(`number:${k}`, x.label, ` aria-pressed="${k === number}"`)).join(''))}
        <div class="so-strip" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${Array.from({ length: 101 }, (_, i) => xy((i / 100) * all)).join(' ')}"/></svg></div>
        ${part(n.label, `<span>At ${here}: ${n.words(v)}.</span>${btn('less', 'Less')}${btn('more', 'More')}${key && t.keys[0] !== key ? btn('ease', 'Gently', ` aria-pressed="${key[2] === EASE}"`) : ''}${key ? btn('unkey', `Take out the change at ${here}`) : ''}${t ? btn('steady', 'The same all through') : ''}`)}
        ${t ? part('Its changes', t.keys.map(([b, w]) => btn(`go:${b}`, `${upper(placeWords(s, b))}: ${n.words(w)}`, ` aria-pressed="${b === at}"`)).join('')) : '<p>It is the same all through. Go to a place in the song, and press Less or More to change it from there.</p>'}`;
    }
    function draw() {
      if (dead || !root) return;
      const s = song(), long = S.longOf(s), r = row();
      if (r && r.id !== rowId) { rowId = r.id; spotAt = null; }
      if (spotAt !== null && !spot()) spotAt = null;
      const others = kept.list(), end = Math.ceil(long / bar());
      const html = `${own.here() ? part('The song', ownButtons().map((b) => btn(b.key, esc(b.label), b.off ? ' disabled' : '')).join('')) : ''}
        ${long ? mapHtml() : startHtml()}
        ${!long ? '' : part('Where you are', `<h4>You are at ${placeWords(s, at)}${long ? `, and the song has ${end} bar${end === 1 ? '' : 's'}` : ''}</h4>${btn('back', `Back ${STEPS[step]}`, at > 0 ? '' : ' disabled')}${btn('on', `On ${STEPS[step]}`)}${btn('go:0', 'To the start', at > 0 ? '' : ' disabled')}${btn('toend', 'To the end', long ? '' : ' disabled')}${btn('step', `Moves by ${STEPS[step]}`)}${player.playing() ? btn('here', 'Play from here') : ''}`)}
        ${rowHtml()}
        <details data-walk-section data-fold="numbers"><summary>What changes as it plays</summary>${numbersHtml()}</details>
        <details data-walk-section data-fold="song"><summary>The song: ${esc(s.name)}</summary>${part('The song', `${btn('songname', 'Rename')}${btn('slower', 'Slower')}${btn('faster', 'Faster')}<span>${Math.round(s.bpm)} beats a minute</span>${btn('key', `Its key: ${KEYS[s.key]}`, ' aria-haspopup="dialog"')}${btn('meter', `Counts ${s.meter}`, ' aria-haspopup="dialog"')}${btn('round', 'Goes round again', ` aria-pressed="${s.again}"`)}`)}</details>
        <details data-walk-section data-fold="save"><summary>Save, and your other songs</summary>${saves.html()}
          <h3>Your songs</h3>${part('Another song', `${btn('new', 'Start a new song')}${btn('file', 'Open a file')}${making ? btn('wavstop', 'Stop making the sound file') : btn('wav', 'Make a sound file of this one')}${btn('midi', 'Make a MIDI file of this one')}`)}<p>A sound file (.wav) plays anywhere, just as it sounds here. A MIDI file is for other music programs: it has the notes, and not the sounds. Open a file takes a MIDI file too.</p><p role="status">${esc(fileSaid)}</p>${others.map((o) => part(o.name, `<span>${esc(o.name)}</span>${o.ok ? btn(`open:${o.id}`, 'Open', ` aria-label="Open ${esc(o.name)}"`) : ''}${btn(`drop:${o.id}`, 'Delete', ` aria-label="Delete ${esc(o.name)}"`)}`)).join('')}</details>`;
      if (html !== drawn) {
        drawn = html;
        const page = $('[data-page]'), doc = root.ownerDocument, active = page.contains(doc.activeElement) ? doc.activeElement : null, had = active?.dataset.walkKey, typing = active?.matches('[data-svname]') ? [active.selectionStart, active.selectionEnd] : null;
        const open = new Set([...page.querySelectorAll('details[open]')].map((d) => d.dataset.fold)), left = $('[data-map]')?.scrollLeft || 0, map = () => $('[data-map]');
        page.innerHTML = html;
        for (const d of page.querySelectorAll('details')) d.open = open.has(d.dataset.fold);
        if (map()) map().scrollLeft = left;
        if (typing) { const b = page.querySelector('[data-svname]'); if (b) { b.focus({ preventScroll: true }); b.setSelectionRange(...typing); } } else if (had) (page.querySelector(`[data-walk-key="${doc.defaultView.CSS.escape(had)}"]`) || root).focus({ preventScroll: true });
      }
      line(); own.changed();
    }

    // ---- changing it ----
    /** A change from songs.js, kept and said. `full`: why it could not be made, when it is null. */
    function make(next, words, full = '') {
      if (!next) { if (full) tell(full); return false; }
      if (!kept.change(next)) { tell(kept.note()); return false; }
      tell(words); return true;
    }
    const FULL = 'Something is there already. Move that first.';
    function choose(title, value, options, onPick) { choosing?.close(); choosing = openChoiceDialog({ title, value, options: options.map(([v, label]) => ({ value: v, label })), onCancel: () => { choosing = null; }, onPick: (v) => { choosing = null; if (!dead) onPick(v); } }); return true; }
    /** A clip where the line is, or in the next place in the row with room for it. */
    function put(phrase) {
      const s = row() ? song() : S.addRow(song()), r = row() || s.rows[0], long = Math.ceil(phrase.beats / TICK) * TICK, to = S.nextFree(s, r.id, at, long);
      if (to === null) { tell('There is no room for it in this row.'); return false; }
      rowId = r.id; spotAt = to;
      return make(S.putClip(s, r.id, phrase, to), `${phrase.name} is in, at ${placeWords(s, to)}. Press Play to hear it.`, 'That clip could not be put in.');
    }
    function move(change, words) {
      const x = spot(), to = change.to ?? x.at, next = (change.to === undefined || to >= 0) && S.changeSpot(song(), row().id, x.at, change);
      if (!next) { tell(to < 0 ? 'That is the start.' : FULL); return false; }
      spotAt = to; return make(next, words(to));
    }
    function changeNumber(sign) {
      const n = NUMBERS[number], to = n.to(), was = S.numberAt(song(), to, at); if (was === null) return false;
      return make(S.putNumber(song(), to, at, Math.round((was + sign * n.by) * 100) / 100), '', 'That is as far as it goes.') && (tell(`At ${placeWords(song(), at)}: ${n.words(S.numberAt(song(), to, at))}.`), true);
    }

    // ---- notes ----
    const clipAt = (s, r, b) => S.spotAt(s, r, b)?.clip || null;
    /** The notes of the clip of a spot, or of a new one that goes in with its first note. Kept with somebody's clips as well as in the song. */
    function edit(clip, phrase = null, into = null) {
      const box = $('[data-edit]'); editor?.destroy(); editor = null; box.innerHTML = '';
      if (!clip && !phrase) { drawn = ''; draw(); return true; }
      player.stop(); band.tempo(song().bpm); watch();
      let here = clip;
      const first = phrase || song().clips[clip], taken = () => new Set(clipsIn(pool()).map((c) => c.phrase.name));
      box.innerHTML = `<div data-notes></div>${btn('notesdone', 'Done with the notes')}`;
      editor = createNoteEditor({ mount: box.firstElementChild, phrase: { ...first }, band, btn, words: COLUMN_WORDS, tell, level: EDIT_LEVEL,
        sound: () => row()?.sound || null, rest: () => band.stop(),
        keep(next) {
          const own1 = pool()[`${PHRASE_PREFIX}${next.id}`], in1 = here && song().clips[here];
          // A ready-made one becomes a copy, and so does one that somebody has changed since: theirs is not written over.
          const same = /^my_/.test(next.id) && (!own1 || !in1 || in1.id !== next.id || !S.newerClips(song(), [own1]).some((n) => n.clip === here));
          const id = same ? next.id : newPhraseId(), name = same && own1 ? own1.name : !taken().has(next.name) ? next.name : freeName(next.name, [...taken()]);
          const mine = normalizeOwn({ ...next, id, name, made: own1 && same ? own1.made : Date.now() });
          if (!mine) return { ...next, id };                                       // its last note was taken out: the song keeps it as it was until there is one again
          let made;
          if (here && song().clips[here]) made = S.renewClip(song(), here, mine);
          else if (into) { const to = S.nextFree(song(), into.row, into.at, mine.beats); made = to === null ? null : S.putClip(song(), into.row, mine, to); if (made) { rowId = into.row; spotAt = to; here = clipAt(made, into.row, to); } }
          if (made && !kept.change(made)) { tell(kept.note()); return null; }
          try { shared?.set?.({ [`${PHRASE_PREFIX}${id}`]: mine }); } catch (err) { console.error('songs: keep a clip', err); }
          return mine;
        } });
      drawn = ''; draw(); box.scrollIntoView?.({ block: 'nearest' }); return true;
    }

    // ---- files ----
    const NOT_READY = 'Your other songs could not be checked, so nothing was opened. Try again when the connection is back.';
    function openFile() {
      const pick = Object.assign(root.ownerDocument.createElement('input'), { type: 'file', accept: `.json,application/json,${MIDI_ACCEPT}` });
      pick.addEventListener('change', () => { if (pick.files[0]) takeFile(pick.files[0]).catch((err) => console.error('songs: a file', err)); }); pick.click(); return true;
    }
    /** The song as a sound file, made without playing it. Somebody can go on working: it is of the song as it was when they asked. */
    async function makeSound() {
      if (making) return;
      const mine = making = {}, one = song(); let quarter = 0; tell('Making the sound file.'); drawn = ''; draw();
      const missing = await pads.ready(one); if (dead || making !== mine) return;
      const got = await soundOfSong(one, { instrumentFor: soundsFor, stopped: () => dead || making !== mine,
        onPart(x) { const q = Math.floor(x * 4); if (q > quarter && q < 4 && making === mine) { quarter = q; tell(`Making the sound file: ${q * 25}%.`); } } });
      if (dead || making !== mine) return;
      making = null; drawn = ''; draw(); if (got.why) { tell(got.why); return; }
      (ctx.handOver || handOver)(root.ownerDocument, `${fileWords(one.name)}.wav`, got.wav, 'audio/wav'); tell(`${one.name}.wav is saved.${one.again ? ' It goes round once in it.' : ''}${missing ? ` ${missingWords(missing, one)}` : ''}`);
    }
    /** A MIDI file, taken apart into rows and clips. What could not come along is said. */
    async function takeMidi(file) {
      let midi = { problem: 'That MIDI file is too large to open here.' };
      if (file.size <= MIDI_BYTES_MAX) { try { midi = readMidi(await file.arrayBuffer()); } catch { midi = { problem: 'That file could not be read.' }; } }
      if (dead) return; if (midi.problem) { fileSaid = midi.problem; return; }
      if (!await kept.ready) { fileSaid = NOT_READY; return; }
      const got = songOfMidi(midi, file.name.replace(/\.[^.]*$/, '').replace(/_/g, ' '));
      player.stop(); if (dead) return;
      if (!got.song || !kept.takeIn({ ...got.song, name: freeName(got.song.name, [song().name, ...kept.list().map((o) => o.name)]) })) { fileSaid = kept.note() || 'That MIDI file could not be opened here.'; return; }
      fresh();
      fileSaid = [`“${song().name}” is open.`, got.left ? `It has more than ${S.ROWS_MOST} parts, so ${got.left} with the fewest notes ${got.left === 1 ? 'is' : 'are'} not here.` : '', got.cut ? 'It is longer than a song may be here, so its end is not here.' : '', got.slow ? `It goes past the speeds here, which are ${SONG_TEMPO.min} to ${SONG_TEMPO.max} beats a minute.` : ''].filter(Boolean).join(' ');
    }
    async function takeFile(file) {
      if (isMidi(file.name)) { await takeMidi(file); if (dead) return; drawn = ''; draw(); tell(fileSaid); return; }
      let text = ''; if (file.size <= FILE_MOST * 4) { try { text = await file.text(); } catch { text = ''; } }
      const got = readSaved(text); if (dead) return;
      if (got?.kind !== 'song') fileSaid = 'That is not a file of a saved song.';
      else if (!await kept.ready) fileSaid = NOT_READY;
      else { player.stop(); fileSaid = kept.takeIn({ ...got.thing, name: freeName(got.name, [song().name, ...kept.list().map((o) => o.name)]) }) ? `“${song().name}” is open.` : kept.note(); fresh(); }
      drawn = ''; draw(); tell(fileSaid);
    }
    /** Another song is open: the line is at its start, and nothing in it is picked. */
    function fresh() { at = 0; rowId = null; spotAt = null; if (editor) edit(null); saves?.load(); }
    async function ask(act, el) {
      const [verb, id] = act.split(/:(.*)/);
      if (verb === 'drop') {
        const o = kept.list().find((x) => x.id === id); if (!o) return;
        if (!await confirmInPlace(el, { lines: [`Delete ${o.name}? Versions you saved of it stay on this device.`], yes: 'Delete it' }) || dead) return;
        kept.remove(id); draw(); tell(`${o.name} is deleted.`); return;
      }
      const r = row(), was = verb === 'rowname' ? r.name : song().name, to = await promptInPlace(el, { label: verb === 'rowname' ? 'What is this row called?' : 'What is the song called?', value: was, maxLength: verb === 'rowname' ? 40 : 60 });
      if (dead || !to) return;
      make(verb === 'rowname' ? S.changeRow(song(), r.id, { name: to }) : S.changeSong(song(), { name: to }), `It is called ${to}.`);
    }

    /** An empty song's buttons are gone once it has something in it. What is next is Play, so the light and the keyboard go there; otherwise they were left on Undo. */
    const toPlay = (does) => { const lit = !!walk?.current(), on = root.contains(root.ownerDocument.activeElement), did = does(), b = did && $('[data-act="play"]'); if (b && lit) walk.light(b); if (b && on) b.focus({ preventScroll: true }); return did; };
    const DO = {
      play: () => toggle(), begin: () => play(0), here: () => play(at), undo: () => kept.undo() && (tell(kept.note()), true), redo: () => kept.redo() && (tell(kept.note()), true),
      back: () => go(at - by()), on: () => go(at + by()), toend: () => go(S.longOf(song())),
      step() { const all = Object.keys(STEPS); step = all[(all.indexOf(step) + 1) % all.length]; draw(); tell(`A press moves by ${STEPS[step]}.`); return true; },
      addrow() { const next = S.addRow(song()); if (!next) return false; rowId = next.rows.at(-1).id; spotAt = null; return make(next, `${next.rows.at(-1).name}. Put a clip in.`); },
      starter: () => { at = 0; return toPlay(() => make(S.starter(song(), PHRASES), 'Here is a song: chords, a tune, a bass, and a beat. Press Play, and change anything you like.', 'It could not be made here.')); },
      first: () => DO.put(),
      put: () => { const all = clipsIn(pool()); return choose('Which clip?', '', all.map((c) => [c.id, `${c.phrase.name} (${COLUMN_WORDS[c.column]})`]), (id) => { const c = clipsIn(pool()).find((x) => x.id === id); if (c) { if (S.longOf(song())) put(c.phrase); else toPlay(() => put(c.phrase)); } }); },
      make() { const names = clipsIn(pool()).map((c) => c.phrase.name); let n = 1; while (names.includes(`My clip ${n}`)) n += 1; return edit(null, emptyPhrase('keys', `My clip ${n}`), { row: row().id, at }) && (tell('Put a note in. It goes in the song with its first note.'), true); },
      'x:earlier': () => move({ to: spot().at - by() }, (to) => `At ${placeWords(song(), to)}.`), 'x:later': () => move({ to: spot().at + by() }, (to) => `At ${placeWords(song(), to)}.`),
      'x:longer': () => { const l = spot().long + by(); return move({ long: l }, () => `It lasts ${longWords(song(), l)}.`); },
      'x:shorter': () => { const l = spot().long - by(); if (l < TICK) { tell('That is as short as it goes with this step.'); return false; } return move({ long: l }, () => `It lasts ${longWords(song(), l)}.`); },
      again() {
        const x = spot(), r = row(), to = S.nextFree(song(), r.id, x.at + x.long, x.long); if (to === null) { tell('There is no room for it in this row.'); return false; }
        const next = S.putClip(song(), r.id, song().clips[x.clip], to, x.long); spotAt = to; return make(next && x.from !== undefined ? S.changeSpot(next, r.id, to, { from: x.from }) || next : next, `Again, at ${placeWords(song(), to)}.`);
      },
      cut: () => { const b = at; if (!make(S.cutSpot(song(), row().id, b), `Cut at ${placeWords(song(), b)}.`)) return false; spotAt = b; draw(); return true; },
      other: () => { const x = spot(), from = row(); return choose('Into which row?', '', song().rows.filter((r) => r !== from).map((r) => [r.id, r.name]), (id) => { const next = S.changeSpot(song(), from.id, x.at, { row: id }); if (next) { rowId = id; spotAt = x.at; } make(next, `It is in ${song().rows.find((r) => r.id === id)?.name}.`, FULL); }); },
      notes() { const c = spot().clip, n = song().rows.flatMap((r) => r.spots).filter((x) => x.clip === c).length; return edit(c) && (tell(n > 1 ? `This clip is in the song ${n} times. A change is in each of them.` : 'A press puts a note in, and another takes it out.'), true); },
      notesdone: () => edit(null),
      newer: () => { const n = S.newerClips(song(), clipsIn(pool()).map((c) => c.phrase)).find((x) => x.clip === spot().clip); return !!n && make(S.renewClip(song(), n.clip, n.phrase), 'The song has the newer one now.'); },
      out: () => { const x = spot(), name = clipName(x); return make(S.dropSpot(song(), row().id, x.at), `${name} is out.`); },
      sound: () => { const r = row(); return choose(`${r.name}: played on`, r.sound || '', sounds(), (v) => make(S.changeRow(song(), r.id, { sound: v }), `${r.name}: ${soundWord(v)}.`)); },
      'r:louder': () => level(1), 'r:softer': () => level(-1),
      quiet: () => { const r = row(); return make(S.changeRow(song(), r.id, { quiet: !r.quiet }), r.quiet ? `${r.name} is heard.` : `${r.name} is off. It stays in the song.`); },
      rowout: () => { const r = row(); rowId = null; return make(S.dropRow(song(), r.id), `${r.name} is out. Undo brings it back.`); },
      less: () => changeNumber(-1), more: () => changeNumber(1),
      ease: () => { const k = trackNow()?.keys.find((x) => x[0] === at); return !!k && make(S.easeNumber(song(), NUMBERS[number].to(), at, k[2] !== EASE), k[2] === EASE ? 'It changes evenly.' : 'It starts and ends gently.'); },
      unkey: () => make(S.dropNumber(song(), NUMBERS[number].to(), at), 'That change is out.'), steady: () => make(S.dropNumber(song(), NUMBERS[number].to()), 'It is the same all through.'),
      slower: () => speed(-SPEED_STEP), faster: () => speed(SPEED_STEP),
      key: () => choose('Its key', song().key, KEYS.map((k, i) => [i, k]), (v) => make(S.changeSong(song(), { key: Number(v) }), `In ${KEYS[Number(v)]}.`)),
      meter: () => choose('How it is counted', song().meter, Object.keys(METERS).map((m) => [m, m]), (v) => make(S.changeSong(song(), { meter: v }), `Counted ${v}.`)),
      round: () => make(S.changeSong(song(), { again: !song().again }), song().again ? 'It ends at its end.' : 'It goes round again.'),
      new: () => { player.stop(); if (!kept.start(freeName('A new song', [song().name, ...kept.list().map((o) => o.name)]))) { tell(kept.note()); return false; } fresh(); draw(); tell('A new song. The other one is kept.'); return true; },
      file: () => openFile(),
      wav: () => { makeSound(); return true; },
      wavstop() { if (!making) return false; making = null; drawn = ''; draw(); tell('Stopped. No sound file was made.'); return true; },
      midi() { const bytes = midiOfSong(song()); if (!bytes) { tell('Nothing in this song is heard yet.'); return false; } (ctx.handOver || handOver)(root.ownerDocument, `${fileWords(song().name)}.mid`, bytes, 'audio/midi'); tell(`${song().name}.mid is saved. Rows that are off are not in it.`); return true; },
    };
    /** Loudness, or speed, where nothing changes it over the song. Where something does, the button would seem to do nothing, so it says where to look. */
    function level(sign) { const r = row(); if (song().tracks.some((t) => t.to.instance === r.id && t.to.port === 'level')) { tell('How loud this row is changes over the song. See “What changes as it plays”.'); return false; } const v = Math.round((r.level + sign * LEVEL_STEP) * 10) / 10; return make(S.changeRow(song(), r.id, { level: v }), `${r.name}: ${percent(Math.max(0, Math.min(1, v)))}.`, 'That is as far as it goes.'); }
    function speed(x) { if (song().tracks.some((t) => t.to.instance === S.SONG && t.to.port === 'speed')) { tell('The speed changes over the song. See “What changes as it plays”.'); return false; } const v = song().bpm + x; return make(S.changeSong(song(), { bpm: v }), `${Math.round(Math.max(SONG_TEMPO.min, Math.min(SONG_TEMPO.max, v)))} beats a minute.`, 'That is as far as it goes.'); }
    /** Another place in the song to work at, and to play from. */
    function go(beat) { at = Math.max(0, Math.min(S.LONG_MOST - TICK, beat)); draw(); tell(`${upper(placeWords(song(), at))}.`); return true; }
    // x: a clip in the song, r: a row. The note editor's own buttons are called longer, louder, and so on, and both can be on the page.
    const NEEDS_SPOT = new Set(['x', 'again', 'cut', 'other', 'notes', 'newer', 'out']), NEEDS_ROW = new Set(['make', 'sound', 'r', 'quiet', 'rowname', 'rowout']);
    function press(act, el = null) {
      if (dead || !root) return false;
      const [verb, arg] = act.split(/:(.*)/);
      if (verb === 'sv') { const [what, id] = arg.split(':'); saves.act(what, id); return true; }
      if ((NEEDS_SPOT.has(verb) && !spot()) || (NEEDS_ROW.has(verb) && !row())) return false;
      if (verb === 'row') { if (!song().rows.some((r) => r.id === arg)) return false; rowId = arg; spotAt = null; draw(); tell(`${row().name}.`); return true; }
      if (verb === 'spot') { spotAt = Number(arg); draw(); if (!spot()) return false; tell(`${upper(spotWords(spot()))}.`); return true; }
      if (verb === 'go') return go(Number(arg));
      if (verb === 'number' && Object.hasOwn(NUMBERS, arg)) { number = arg; draw(); return true; }
      if (verb === 'open') { player.stop(); if (!kept.open(arg)) { tell(kept.note()); return false; } fresh(); draw(); tell(`“${song().name}” is open.`); return true; }
      if (['drop', 'rowname', 'songname'].includes(verb)) { ask(act, el || root).catch((err) => console.error('songs: asking', err)); return true; }
      if (Object.hasOwn(DO, act)) return DO[act]();
      return editor?.press(act) || false;
    }

    return {
      ...own.impl,
      async init() {
        const store = (k, o) => { try { return typeof ctx.makeState === 'function' ? ctx.makeState(k, o) : null; } catch { return null; } };
        shared = store(SHARED_KEY, { pollMs: 15000 });
        const mine = store(ROW); kept = createSongs({ state: mine });
        try { await state?.load?.(); } catch { /* nothing kept here */ }
        try { await shared?.load?.(); } catch { /* offline, or nothing kept yet */ }
        await kept.ready;
        if (dead) { kept.destroy(); for (const s of [shared, mine]) { try { s?.destroy?.(); } catch { /* fine */ } } return; }
        const doc = mount.ownerDocument;
        if (!doc.getElementById(STYLE_ID)) doc.head.append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS }));
        mount.innerHTML = `<div class="so" tabindex="0" role="group" aria-label="${TITLE}"><p class="so-say" data-say role="status" aria-live="polite"></p><div data-edit></div><div data-page style="display:contents"></div></div>`;
        root = mount.firstElementChild;
        band = createBand({ audio: ctx.audio || null, audioId: `${TYPE}:${ctx.instanceId || TYPE}`, volume: 1, tempos: SONG_TEMPO, instrumentFor: soundsFor,
          ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {}), ...(ctx.every ? { every: ctx.every } : {}) });
        player = createSongPlayer({ band, song: () => kept.get(), onEnd: over, ...(ctx.everyLook ? { every: ctx.everyLook } : {}) });
        saves = createSaveView({ saved: ctx.saved || createSaved({ kind: 'song' }), doc, btn, redraw: () => { drawn = ''; draw(); }, others: () => kept.list().map((o) => o.name), now: () => ({ id: song().id, name: song().name, thing: song() }),
          goBack: (thing, v) => (kept.putBack(thing, `Back to version ${v.n}.`) ? `This is version ${v.n} again. Undo takes that back.` : 'Nothing is different from that version.'),
          saveAs: (name) => { player.stop(); return kept.copyAs(name) ? `“${name}” is open. The other one is kept.` : kept.note(); } });
        walk = createControlWalk(root, { selector: 'button, summary, input', sections: '[data-walk-section]', keep: true });
        const listen = (el, what, fn) => { el.addEventListener(what, fn); offs.push(() => el.removeEventListener(what, fn)); };
        listen(root, 'click', (e) => {
          const b = e.target.closest?.('[data-act]'); if (b) { press(b.dataset.act, b); return; }
          const map = e.target.closest?.('[data-in]'); if (!map) return;
          const hit = e.target.closest('[data-spot]'), ln = e.target.closest('[data-line]'), box = map.getBoundingClientRect(), beat = ((e.clientX - box.left) / box.width) * shown();
          if (ln) rowId = ln.dataset.line; spotAt = hit ? Number(hit.dataset.spot) : null;
          go(Math.floor(beat / by()) * by()); if (spot()) tell(`${upper(spotWords(spot()))}.`);
        });
        listen(root, 'input', (e) => { if (e.target.matches?.('[data-svname]')) saves.typed(e.target.value); });
        listen(root, 'keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('[data-svname]')) { e.preventDefault(); saves.act('asgo'); } });
        if (ctx.rootBus) {
          ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: SONG_PORTS } });
          ports.on('play', (_, env) => { if (env?.edge !== 'release') toggle(); }); ports.on('start', (_, env) => { if (env?.edge !== 'release') play(0); });
          offs.push(() => ports.dispose());
        }
        follow = createMusicOut({ music: band, emit: (...a) => ports?.emit(...a), bus, open: () => S.numberAt(song(), { instance: S.SONG, port: 'open' }, player.beat() ?? 0), ...(ctx.everyLook ? { every: ctx.everyLook } : {}) });
        const hear = (topic, fn) => offs.push(bus.subscribe(topic, () => { if (!dead) fn(); }));
        hear(TOPICS.play, () => { if (!player.playing()) play(at); }); hear(TOPICS.start, () => play(0)); hear(TOPICS.stop, () => stop()); hear(TOPICS.ask, () => { told = ''; say(); });
        // An open list gets the presses: it lies over the page. Without this the light went on behind it, and a switch could not pick a clip.
        const walks = () => choosing || walk;
        offs.push(bindWalk(bus, TYPE, { next: () => walks().next(), prev: () => walks().prev(), select: () => walks().select() }), followPanelSpeaker(state, () => [band]), kept.on(() => { player.changed(); readPads(); draw(); say(); }));
        // Drum pads and Synth have handles of their own on that row: only one that polls hears them, and it is what turns the push on (state.js). 15 seconds is for when the push is down, as in made.js.
        readPads(); try { shared?.startPolling?.(); } catch (err) { console.error('songs: hearing of new sounds', err); }
        for (const [s, fn] of [[shared, () => { pads.changed(); readPads(); draw(); }], [state, () => { own.set(state?.get?.() || {}); draw(); }]]) { const off = s?.subscribe?.(() => { if (!dead) fn(); }); if (typeof off === 'function') offs.push(off); }
        offs.push(() => { try { mine?.flush?.(); mine?.destroy?.(); } catch { /* fine */ } });
        own.set(state?.get?.() || {}); draw(); tell(kept.note() || (S.longOf(song()) ? 'Press Play.' : 'Press “Give me a song to start with”, or “Pick a clip”.')); say();
      },
      onShow() { draw(); },
      // A song goes on while another page is looked at, as music here does.
      onHide() { for (const s of [shared, state]) { try { s?.flush?.(); } catch { /* fine */ } } },
      destroy() {
        if (dead) return;
        editor?.destroy(); editor = null; dead = true; clearTimer(ending); choosing?.close(); frame?.(); frame = null;
        player?.destroy(); follow?.destroy(); saves?.destroy();
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        for (const s of [shared, state]) { try { s?.flush?.(); } catch { /* fine */ } }
        try { shared?.destroy?.(); } catch { /* fine */ }
        kept?.destroy(); walk?.destroy(); band?.destroy(); root = null; mount.innerHTML = '';
      },
      __press: press, __band: () => band, __file: takeFile,
      __probe: () => ({ said, at, row: rowId, spot: spotAt, step, song: kept?.get(), playing: player?.playing() || false, beat: player?.beat() ?? null, out: player?.__out() || [], editor: editor?.probe() || null }),
    };
  },
);
