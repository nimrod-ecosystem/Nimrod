// modules/video_maker.js - VIDEO MAKER: YOUR OWN VIDEOS, CUT, PUT AFTER EACH OTHER AND OVER EACH OTHER, WITH A SONG UNDER THEM (row 2.878, beta).
//
// Mike, 2026-12-29, asked for one maker with layouts like Premiere's and Ableton's.
//
// WHAT IS WHOSE: the film as data is ../film.js's, keeping it ../film_kept.js's, the files on the person's device ../film_files.js's, playing ../film_play.js's, and the finished file
// ../film_save.js's. The song is one from Songs, and Save as is ../save_as.js's. This is the page, and it goes the way of modules/songs.js.
//
//   *** NOTHING IS SENT ANYWHERE. *** The videos stay where they are on the person's computer. What is kept with their account is the project: which piece goes where, with no file's name in it.
//
//   *** A BUTTON FOR EVERYTHING. *** The picture of the rows is for a finger or a mouse, and is hidden from a switch's walk and from a screen reader: each thing it does has a button under it.
//   The window to pick a file in is the browser's own, and a switch can't work that. So whatever is in the Nimrod folder's Videos is offered in a list here, and that list a switch can use.
import { registerModule } from '../module.js';
import * as F from '../film.js';
import { createFilms, ROW } from '../film_kept.js';
import { createFilmFiles, PICK_TYPES } from '../film_files.js';
import { createFilmPlayer } from '../film_play.js';
import { createFilmSave, fileKind, sizeOf } from '../film_save.js';
import { songsIn, ROW as SONG_BOOK } from '../songs_kept.js';
import { soundOfSong } from '../songs_sound.js';
import { createSongPads } from '../song_pads.js';
import { SHARED_KEY } from '../sound_names.js';
import { createGameTones } from '../game_tones.js';
import { MUSIC_GROUP, VIDEO_PRIORITY } from '../audio_bus.js';
import { createPorts } from '../ports.js';
import { createPanelButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { confirmInPlace, promptInPlace } from '../ask_in_place.js';
import { followPanelSpeaker } from '../speakers.js';
import { openChoiceDialog } from '../choice_picker.js';
import { createSaved, readSaved, fileWords, handOver, FILE_MOST } from '../save_as.js';
import { createSaveView } from '../save_as_view.js';
import { freeName } from '../home_dashboard.js';
import { esc } from '../esc.js';

export const TYPE = 'video_maker';
export const TITLE = 'Video maker';
export const TOPICS = Object.freeze({ play: 'video_maker/play', stop: 'video_maker/stop', start: 'video_maker/start', ask: 'video_maker/ask', state: 'video_maker/state' });
export const VIDEO_PORTS = [
  { id: 'play', direction: 'in', class: 'event', type: 'signal', label: 'Play or stop' },
  { id: 'start', direction: 'in', class: 'event', type: 'signal', label: 'Play from the start' },
  { id: 'ended', direction: 'out', class: 'event', type: 'signal', label: 'The video is over' },
];
export const SETTINGS = [PANEL_BUTTONS_FIELD];
const LOOK_ON = 10;                      // seconds drawn after the end, so there is somewhere to press for more
/** How far one press moves something: across a long video, a second at a time, and close enough to find the moment somebody starts to talk. */
const STEPS = Object.freeze({ ten: [10, 'ten seconds'], one: [1, 'a second'], tenth: [0.1, 'a tenth of a second'] });
const PLACE_WORDS = Object.freeze({ whole: 'The whole picture, all of it seen', fill: 'The whole picture, with its edges cut off to fill it', topleft: 'Small, at the top left', topright: 'Small, at the top right', bottomleft: 'Small, at the bottom left', bottomright: 'Small, at the bottom right', left: 'The left half', right: 'The right half' });
const SHAPE_WORDS = Object.freeze({ wide: 'Wide, as a television', tall: 'Tall, as a phone', square: 'Square' });
const KIND_WORDS = Object.freeze({ video: 'A video', picture: 'A picture', sound: 'A sound' });
const FADES = [0, 0.5, 1, 2, 3];
const LEVEL_STEP = 0.1, MOVE = 0.05, GROW = 1.2;

const tidy = (n) => String(Math.round(n * 100) / 100);
/** How long, or when, as somebody says it: "5.2 seconds", "1 minute 5 seconds". PURE. */
export function timeWords(t) {
  const all = Math.round(t * 100) / 100, m = Math.floor(all / 60), s = Math.round((all - m * 60) * 100) / 100, min = `${m} minute${m === 1 ? '' : 's'}`, sec = `${tidy(s)} second${s === 1 ? '' : 's'}`;
  return m ? (s ? `${min} ${sec}` : min) : sec;
}
/** The same for the ruler: "1:05". PURE. */
export const clockWords = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

const STYLE_ID = 'video-maker-style';
// The picture and what is said stay at the top while the buttons under them are scrolled: somebody cutting a video has to see it. It takes a third of the screen's height at most, so there is room for the buttons,
// and what the light goes to is scrolled to under it (scroll-padding).
const CSS = `
.vm{box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:0 .5rem .5rem;scroll-padding:calc(30vh + 3rem) 0 1rem;display:flex;flex-direction:column;gap:.6rem;color:var(--text);font-family:var(--font);outline:none}
.vm *{box-sizing:border-box}
.vm p,.vm h3,.vm h4{margin:0}
.vm h3,.vm h4{font-size:1rem;color:var(--text-strong, var(--text))}
.vm:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.vm .is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.vm .n-btn[aria-pressed="true"]{border-width:4px;border-color:var(--text-strong, currentColor)}
.vm .cl-row,.vm .mk-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.vm .cl-row h4{flex-basis:100%}
.vm-say{min-height:1.4em}
.vm summary{min-height:44px;padding:.6rem 0;font-weight:700;cursor:pointer}
.vm details>:not(summary)+*{margin-top:.5rem}
.vm label{display:flex;flex-direction:column;gap:.15rem}
.vm-top{position:sticky;top:0;z-index:2;flex:none;display:flex;flex-direction:column;gap:.3rem;margin:0 -.5rem;padding:.5rem;background:var(--surface)}
.vm-see{display:block;align-self:center;max-width:100%;max-height:30vh;border-radius:.6rem;flex:none;background:#000}
.vm-map{overflow-x:auto;border:1px solid var(--see-line,var(--border, currentColor));border-radius:.6rem;flex:none}
.vm-in{position:relative;min-width:100%;cursor:pointer;touch-action:pan-x pan-y}
.vm-ruler{position:relative;height:1.3rem;font-size:.75rem}
.vm-ruler span{position:absolute;top:.1rem;padding-left:.2rem;border-left:1px solid currentColor}
.vm-line{position:relative;height:2.6rem;border-top:1px solid var(--see-line,var(--border, currentColor))}
.vm-line.is-row{background:var(--surface-2, var(--surface))}
.vm-name{position:sticky;left:0;display:inline-block;max-width:9rem;padding:0 .3rem;font-size:.75rem;line-height:1rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.vm-spot{position:absolute;top:1rem;bottom:.15rem;overflow:hidden;padding:0 .3rem;border:2px solid var(--see-line,var(--border, currentColor));border-radius:.35rem;background:var(--see-btn,var(--surface));color:var(--text);font-size:.8rem;line-height:1.1rem;white-space:nowrap}
.vm-spot.is-on{border-width:4px;border-color:var(--text-strong, currentColor);line-height:.9rem}
.vm-line.is-off .vm-spot{border-style:dashed}
.vm-at{position:absolute;top:0;bottom:0;margin-left:-1px;border-left:3px dashed var(--text-strong, currentColor);pointer-events:none}
.vm-now{position:absolute;top:0;bottom:0;width:3px;margin-left:-1px;background:var(--text-strong, currentColor);pointer-events:none}
`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', routesSound: true, settings: SETTINGS, ports: VIDEO_PORTS,
    description: 'cut your own videos, put them after each other or over each other, and put a song under them. They stay on your computer: nothing is uploaded. Everything has a button, so one switch can do it all once a video is in.' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let kept = null, songs = null, shared = null, root = null, files = null, player = null, saver = null, tones = null, walk = null, ports = null, saves = null, choosing = null, dead = false;
    let at = 0, rowId = null, spotAt = null, step = 'one', said = '', drawn = '', told = '', fileSaid = '', quarter = 0, folderAsk = false, busy = 0;
    let tune = { key: '', buffer: null };
    const offs = [];
    const $ = (q) => root.querySelector(q);
    const film = () => kept.get(), long = () => F.longOf(film());
    const row = () => F.rowOf(film(), rowId) || film().rows[0] || null;
    const spot = () => row()?.spots.find((s) => s.at === spotAt) || null;
    const by = () => STEPS[step][0], stepWords = () => STEPS[step][1];
    const round = (t) => Math.round(t * 100) / 100;
    const tell = (t) => { said = t; if (root) $('[data-say]').textContent = t; };
    const btn = (act, label, extra = '') => `<button type="button" class="n-btn is-tool" data-act="${act}" data-walk-key="${act}"${extra}>${label}</button>`;
    const part = (label, html) => `<div class="cl-row" data-walk-section role="group" aria-label="${esc(label)}">${html}</div>`;
    const upper = (t) => t[0].toUpperCase() + t.slice(1);
    const percent = (v) => `${Math.round(v * 100)}%`;
    const store = (k, o) => { try { return typeof ctx.makeState === 'function' ? ctx.makeState(k, o) : null; } catch { return null; } };
    const rowsOf = (s) => { try { return s?.get?.() || {}; } catch { return {}; } };
    const nameOf = (f) => files.name(f.of) || `${KIND_WORDS[f.kind]} kept on another device`;
    const spotName = (s) => nameOf(film().files[s.file]);
    const spotWords = (s) => `${spotName(s)}, at ${timeWords(s.at)}`;
    const running = () => player.playing() || player.starting();

    // ---- the song under it ----
    const pads = createSongPads({ row: () => rowsOf(shared), sounds: ctx.padSounds || null });
    const songNow = () => { const id = film().song?.id; return id ? songsIn(rowsOf(songs)).find((s) => s.id === id) || null : null; };
    /** The song as sound, made once and kept until the song is another. It is Songs' own sound file, so it is the same here, in the finished file, and there. */
    async function songSound() {
      const s = songNow(); if (!s) return null;
      const key = JSON.stringify(s); if (tune.key === key) return tune.buffer;
      tell('Getting the song ready.'); await pads.ready(s);
      const got = await soundOfSong(s, { instrumentFor: ctx.instrumentFor || pads.instrumentFor, stopped: () => dead });
      if (dead || !got.wav) { if (got.why) fileSaid = `The song is left out. ${got.why}`; return null; }
      tune = { key, buffer: await new OfflineAudioContext(1, 1, 44100).decodeAudioData(got.wav) }; return tune.buffer;
    }

    // ---- playing ----
    async function play(from) {
      if (!long()) { tell('Put a video in first.'); return false; }
      tell('Getting it ready.'); fileSaid = ''; tones.setActive(true);
      const started = player.play(from); draw(); const ok = await started; if (dead) return false;
      if (!ok) { if (!running()) { tones.setActive(false); draw(); } return false; }
      tell(`Playing from ${timeWords(from < long() ? from : 0)}.${player.silent() ? ' There is no sound: the browser wants a press on the page first.' : ''}${fileSaid ? ` ${fileSaid}` : ''}`); watch(); draw(); return true;
    }
    function stop(words = 'Stopped.') { if (!player.stop()) return false; tones.setActive(false); player.go(at); watch(); draw(); tell(words); return true; }
    function over() { tones.setActive(false); watch(); if (saver.busy()) { saver.ended(); return; } player.go(at); draw(); tell('That is the end of the video.'); ports?.emit('ended', true); }
    // The place somebody works at stays put while it plays, as in Songs: one switch would lose its place each time it is watched. "Stop here" is for finding the place to cut by watching.
    const toggle = () => { if (running()) return stop(); play(at); return true; };
    function line(t = null) {
      const el = $('[data-now]'); if (!el) return; el.hidden = t === null; if (t === null) return;
      const map = $('[data-map]'), x = (t / shown()) * 100, px = (x / 100) * map.scrollWidth; el.style.left = `${x}%`;
      if (px < map.scrollLeft || px > map.scrollLeft + map.clientWidth) map.scrollLeft = Math.max(0, px - 40);
      if (saver.busy()) { const q = Math.floor((t / long()) * 4); if (q > quarter && q < 4) { quarter = q; tell(`Making the video file: ${q * 25}%.`); } }
    }
    function watch() { if (!running()) line(null); own.changed(); say(); }
    function say() { const now = JSON.stringify({ playing: player.playing(), video: film().name }); if (now !== told) { told = now; try { bus.publish(TOPICS.state, JSON.parse(now)); } catch { /* nobody listening */ } } }

    // ---- the page ----
    const ownButtons = () => [{ key: 'play', label: player && running() ? 'Stop' : 'Play', title: player && running() ? 'stop the video' : 'play from where you are in it' }, { key: 'begin', label: 'From the start', title: 'play the video from its start' },
      { key: 'undo', label: 'Undo', title: 'take the last change back', off: !kept?.canUndo() }, { key: 'redo', label: 'Redo', title: 'make it again', off: !kept?.canRedo() }];
    const own = createPanelButtons(ctx, { items: ownButtons, press: (k) => press(k), redraw: () => draw() });
    /** Seconds the picture of the rows shows. */
    const shown = () => Math.min(F.LONG_MOST, Math.max(30, long() + LOOK_ON, at + 1));
    function mapHtml() {
      const f = film(), all = shown(), pc = (t) => `${Math.round((t / all) * 1e5) / 1e3}%`, every = [5, 10, 30, 60, 300, 600].find((x) => all / x <= 60) || 1800, wide = Math.min(400, Math.max(1, Math.round(all * 1.2)));
      return `<div class="vm-map" data-map aria-hidden="true"><div class="vm-in" data-in style="width:${wide}rem"><div class="vm-ruler">${Array.from({ length: Math.ceil(all / every) }, (_, i) => `<span style="left:${pc(i * every)}">${clockWords(i * every)}</span>`).join('')}</div>${
        f.rows.map((r) => `<div class="vm-line${r === row() ? ' is-row' : ''}${r.hidden || r.quiet ? ' is-off' : ''}" data-line="${r.id}"><span class="vm-name">${esc(r.name)}${r.hidden ? ' (not seen)' : ''}${r.quiet ? ' (quiet)' : ''}</span>${r.spots.map((x) => `<div class="vm-spot${r === row() && x.at === spotAt ? ' is-on' : ''}" data-spot="${x.at}" style="left:${pc(x.at)};width:${pc(x.long)}">${esc(spotName(x))}</div>`).join('')}</div>`).join('')
      }<div class="vm-at" style="left:${pc(at)}"></div><div class="vm-now" data-now hidden></div></div></div>`;
    }
    const placeKey = (x) => (!x.place ? (x.fill ? 'fill' : 'whole') : Object.keys(F.PLACES).find((k) => ['x', 'y', 'w', 'h'].every((a) => F.PLACES[k][a] === x.place[a])) || '');
    const placeWord = (x) => PLACE_WORDS[placeKey(x)] || 'Where you moved it';
    const fadeWord = (s) => (s ? `over ${timeWords(s)}` : 'at once');
    function goneHtml() {
      const all = Object.values(film().files), ask = all.filter((f) => files.where(f.of) === 'ask'), gone = all.filter((f) => files.where(f.of) === 'gone');
      return `${ask.length ? part('Your files', `<p>The browser wants to know if this page may read your files again.</p>${btn('allow', 'Let this page read them')}`) : ''}${
        gone.length ? part('Files that are not here', `<p>${gone.length === 1 ? 'One file is' : `${gone.length} files are`} not on this device, or ${gone.length === 1 ? 'has' : 'have'} moved. A gray box stands in for each one.</p>${gone.map((f) => btn(`again:${f.of}`, `Find ${esc(files.name(f.of) || `${KIND_WORDS[f.kind].toLowerCase()}${f.long ? `, ${timeWords(f.long)} long` : ''}`)}`)).join('')}`) : ''}`;
    }
    function rowHtml() {
      const f = film(), r = row(), x = spot(), i = f.rows.indexOf(r);
      let out = part('Rows', `<h4>Rows, from the front to the back</h4>${f.rows.map((q) => btn(`row:${q.id}`, esc(q.name), ` aria-pressed="${q === r}"`)).join('')}${btn('addrow', 'Add a row in front', f.rows.length >= F.ROWS_MOST ? ' disabled' : '')}`);
      out += part('Put something in', `<h4>${r ? `In ${esc(r.name)}` : 'Put something in'}</h4>${btn('bring', 'Pick files on this computer', busy ? ' disabled' : '')}${btn('put', 'One from your Videos folder, or from before', ' aria-haspopup="dialog"')}${folderAsk ? btn('folder', 'Let this page read your Nimrod folder') : ''}${
        r ? r.spots.map((q) => btn(`spot:${q.at}`, esc(upper(spotWords(q))), ` aria-pressed="${q === x}"`)).join('') : ''}`);
      if (!r) return `${out}<p>A row holds one piece after another, and a row in front covers what is behind it. Your videos stay on this computer.</p>`;
      if (x) {
        const file = f.files[x.file], still = file.kind === 'picture', seen = file.kind !== 'sound', inside = at > x.at && at < F.endOf(x);
        out += part(spotName(x), `<h4>${esc(upper(spotWords(x)))}, for ${timeWords(x.long)}</h4>${btn('x:earlier', 'Earlier')}${btn('x:later', 'Later')}${inside ? `${btn('cut', 'Cut it here')}${btn('cutbefore', 'Take off all before here')}${btn('cutafter', 'Take off all after here')}` : ''}${
          still ? `${btn('x:longer', 'Longer')}${btn('x:shorter', 'Shorter')}` : `${btn('x:less1', 'Less of its beginning')}${btn('x:more1', 'More of its beginning', x.from > 0 ? '' : ' disabled')}${btn('x:less2', 'Less of its end')}${btn('x:more2', 'More of its end', F.endOf(x) - x.at + x.from < file.long ? '' : ' disabled')}`}${
          f.rows.length > 1 ? btn('other', 'Into another row', ' aria-haspopup="dialog"') : ''}${btn('out', 'Take it out')}${r.spots.some((q) => q.at > x.at) ? btn('outclose', 'Take it out, and close the gap') : ''}`);
        out += part('How it shows', `${seen ? btn('place', `Where it is: ${placeWord(x)}`, ' aria-haspopup="dialog"') : ''}${x.place ? `${btn('p:smaller', 'Smaller')}${btn('p:bigger', 'Bigger')}${btn('p:left', 'Left')}${btn('p:right', 'Right')}${btn('p:up', 'Up')}${btn('p:down', 'Down')}` : ''}${
          btn('fade:in', `Comes in ${fadeWord(x.in)}`, ' aria-haspopup="dialog"')}${btn('fade:out', `Goes ${fadeWord(x.out)}`, ' aria-haspopup="dialog"')}`);
      }
      return out + part(`The row ${r.name}`, `<h4>The row ${esc(r.name)}</h4>${btn('r:softer', 'Quieter')}${btn('r:louder', 'Louder')}<span>${percent(r.level)}</span>${btn('quiet', r.quiet ? 'Let it be heard' : 'Turn its sound off')}${btn('hidden', r.hidden ? 'Show it' : 'Hide its picture')}${
        f.rows.length > 1 ? `${btn('front', 'To the front', i > 0 ? '' : ' disabled')}${btn('behind', 'To the back', i < f.rows.length - 1 ? '' : ' disabled')}` : ''}${btn('rowname', 'Rename')}${btn('rowout', 'Take the row out')}`);
    }
    function songHtml() {
      const f = film(), s = songNow();
      return part('A song under it', `${btn('song', f.song ? `The song: ${esc(s?.name || 'one that is gone')}` : 'Put a song under it', ' aria-haspopup="dialog"')}${f.song ? `${btn('s:softer', 'Quieter')}${btn('s:louder', 'Louder')}<span>${percent(f.song.level)}</span>` : ''}<p>It is one you made in Songs. A sound file of your own goes in a row, like a video.</p>`);
    }
    function fileHtml() {
      const kind = fileKind(ctx.Recorder), l = long();
      if (saver.busy()) return part('A video file', `${btn('makestop', 'Stop making the video file')}<p>Keep this page in front until it is done. It waits while the page is hidden.</p>`);
      if (!kind) return '<p>This browser can’t make a video file. Chrome and Edge can.</p>';
      return part('A video file', `${btn('makefile', 'Make a video file of this one', l ? '' : ' disabled')}<p>${l ? `It plays through once while the file is made, so it takes ${timeWords(Math.ceil(l))}. The file is about ${sizeOf(l)} megabytes, and it is saved on this computer.` : 'It is saved on this computer.'}${
        kind.ext === 'webm' ? ' This browser makes a .webm file, which some phones and programs don’t open.' : ''}</p>`);
    }
    function draw() {
      if (dead || !root) return;
      const f = film(), l = long(), r = row();
      if (r && r.id !== rowId) { rowId = r.id; spotAt = null; }
      if (spotAt !== null && !spot()) spotAt = null;
      const others = kept.list();
      const html = `${own.here() ? part('The video', ownButtons().map((b) => btn(b.key, esc(b.label), b.off ? ' disabled' : '')).join('')) : ''}
        ${mapHtml()}${goneHtml()}
        ${part('Where you are', `<h4>You are at ${timeWords(at)}${l ? `, and the video is ${timeWords(l)} long` : ''}</h4>${btn('back', `Back ${stepWords()}`, at > 0 ? '' : ' disabled')}${btn('on', `On ${stepWords()}`)}${btn('go:0', 'To the start', at > 0 ? '' : ' disabled')}${btn('toend', 'To the end', l ? '' : ' disabled')}${btn('step', `Moves by ${stepWords()}`)}${player.playing() && !saver.busy() ? btn('here', 'Stop here, and work here') : ''}`)}
        ${rowHtml()}
        <details data-walk-section data-fold="song"><summary>A song under it</summary>${songHtml()}</details>
        <details data-walk-section data-fold="film"><summary>The video: ${esc(f.name)}</summary>${part('The video', `${btn('filmname', 'Rename')}${btn('shape', `Its shape: ${SHAPE_WORDS[f.shape]}`, ' aria-haspopup="dialog"')}`)}</details>
        <details data-walk-section data-fold="file"><summary>Make a video file</summary>${fileHtml()}</details>
        <details data-walk-section data-fold="save"><summary>Save, and your other videos</summary>${saves.html()}
          <h3>Your videos</h3>${part('Another video', `${btn('new', 'Start a new one')}${btn('file', 'Open a saved project')}`)}<p>A saved project says how your videos are cut and placed. The videos themselves are not in it.</p><p role="status">${esc(fileSaid)}</p>${others.map((o) => part(o.name, `<span>${esc(o.name)}</span>${o.ok ? btn(`open:${o.id}`, 'Open', ` aria-label="Open ${esc(o.name)}"`) : ''}${btn(`drop:${o.id}`, 'Delete', ` aria-label="Delete ${esc(o.name)}"`)}`)).join('')}</details>`;
      if (html !== drawn) {
        drawn = html;
        const page = $('[data-page]'), doc = root.ownerDocument, active = page.contains(doc.activeElement) ? doc.activeElement : null, had = active?.dataset.walkKey, typing = active?.matches('[data-svname]') ? [active.selectionStart, active.selectionEnd] : null;
        const open = new Set([...page.querySelectorAll('details[open]')].map((d) => d.dataset.fold)), left = $('[data-map]')?.scrollLeft || 0;
        page.innerHTML = html;
        for (const d of page.querySelectorAll('details')) d.open = open.has(d.dataset.fold);
        $('[data-map]').scrollLeft = left;
        if (typing) { const b = page.querySelector('[data-svname]'); if (b) { b.focus({ preventScroll: true }); b.setSelectionRange(...typing); } } else if (had) (page.querySelector(`[data-walk-key="${doc.defaultView.CSS.escape(had)}"]`) || root).focus({ preventScroll: true });
      }
      own.changed();
    }

    // ---- the files ----
    let looked = '';
    /** Every file of this film is looked for, so what is not here is said before somebody presses Play. */
    async function find() {
      const f = film(); await Promise.all(Object.values(f.files).map((x) => files.url(x.of))); if (dead) return;
      const now = Object.values(f.files).map((x) => `${x.of}:${files.where(x.of)}`).join(); if (now === looked) return; looked = now; player.refresh(); drawn = ''; draw();
    }
    /** What was picked, put in the row where the line is, one after another. */
    async function bring(list) {
      if (!list.length) return;
      busy += 1; tell(list.length === 1 ? 'Reading the file.' : `Reading ${list.length} files.`); draw();
      let got; try { got = await files.add(list); } finally { busy -= 1; } if (dead) return;
      if (saver.busy()) { draw(); tell('They are read. Put them in from the list when the video file is done.'); return; }
      let next = film(), put = 0, first = null; if (!row() && got.added.length) next = F.addRow(next); const id = row()?.id || next.rows[0]?.id;
      for (const f of got.added) { const l = f.kind === 'picture' ? F.PICTURE_LONG : f.long, to = F.nextFree(next, id, at, l), n = to === null ? null : F.putFile(next, id, f, to); if (n) { next = n; put += 1; first ??= to; } }
      if (put) { rowId = id; spotAt = first; make(next, ''); }
      tell([put === 1 ? `${nameOf(got.added[0])} is in, at ${timeWords(first)}.` : put ? `${put} are in, one after another.` : '', put < got.added.length ? 'There was no room in this row for all of them.' : '', ...got.notes].filter(Boolean).join(' ') || 'Nothing was put in.'); draw();
    }
    /** The browser's own window for files, *** FROM A PRESS ***. Where it can, it gives a way back to each file. */
    async function pick({ many = true } = {}) {
      if (ctx.pickFiles) return ctx.pickFiles({ many });
      const view = root.ownerDocument.defaultView;
      if (typeof view.showOpenFilePicker === 'function') {
        let handles; try { handles = await view.showOpenFilePicker({ multiple: many, types: PICK_TYPES }); } catch (err) { if (err?.name !== 'AbortError') console.error('video maker: picking', err); return []; }
        return Promise.all(handles.map(async (handle) => ({ handle, file: await handle.getFile() })));
      }
      return new Promise((yes) => { const p = Object.assign(root.ownerDocument.createElement('input'), { type: 'file', multiple: many, accept: 'video/*,image/*,audio/*' }); p.addEventListener('change', () => yes([...p.files].map((file) => ({ file })))); p.addEventListener('cancel', () => yes([])); p.click(); });
    }
    async function fromBefore() {
      await files.load(); const mine = files.list(), there = await files.inFolder(); if (dead) return;
      folderAsk = there.why === 'ask'; draw();
      const names = new Set(mine.map((f) => f.name)), more = (there.files || []).filter((f) => !names.has(f.name));
      if (!mine.length && !more.length) { tell(folderAsk ? 'The browser wants to know if this page may read your Nimrod folder. Press “Let this page read your Nimrod folder”.' : 'There is nothing yet. Put videos in the Videos folder of your Nimrod folder, or pick files on this computer.'); return; }
      choose('Which one?', '', [...mine.map((f) => [f.of, `${f.name}${f.long ? ` (${timeWords(Math.round(f.long))})` : ''}`]), ...more.map((f, i) => [`new:${i}`, `${f.name} (in your Videos folder)`])], async (v) => {
        try {
          if (v.startsWith('new:')) { await bring([await more[Number(v.slice(4))].take()]); return; }
          const f = mine.find((x) => x.of === v), url = await files.url(v); if (dead) return;
          if (!url && files.where(v) === 'ask') await files.allow([v]); if (dead) return;
          let next = film(); if (!row()) next = F.addRow(next); const id = row()?.id || next.rows[0].id, to = F.nextFree(next, id, at, f.kind === 'picture' ? F.PICTURE_LONG : f.long);
          if (to === null) { tell('There is no room for it in this row.'); return; }
          rowId = id; spotAt = to; make(F.putFile(next, id, f, to), `${f.name} is in, at ${timeWords(to)}.`); await find();
        } catch (err) { console.error('video maker: a file', err); tell('That file could not be read.'); }
      });
    }
    async function again(of) {
      const was = Object.values(film().files).find((f) => f.of === of), [got] = await pick({ many: false }); if (dead || !was || !got) return;
      const why = await files.again(was, got); if (dead) return; looked = ''; await find(); tell(why || `${got.file.name} is back in its place.`);
    }

    // ---- changing it ----
    function make(next, words, full = '') {
      if (!next) { if (full) tell(full); return false; }
      if (!kept.change(next)) { tell(kept.note()); return false; }
      if (words) tell(words); return true;
    }
    const FULL = 'Something is there already. Move that first.', NO_MORE = 'That is as far as it goes.';
    function choose(title, value, options, onPick) { choosing?.close(); choosing = openChoiceDialog({ title, value, options: options.map(([v, label]) => ({ value: v, label })), onCancel: () => { choosing = null; }, onPick: (v) => { choosing = null; if (!dead) onPick(v); } }); return true; }
    /** A change to the piece that is picked. It is found again by where it begins, so `to` is where that is afterwards. */
    function piece(next, words, to = spotAt, full = NO_MORE) { const was = spotAt; if (next) spotAt = to; if (make(next, words, full)) return true; if (next) spotAt = was; return false; }
    function move(sign) { const x = spot(), to = round(x.at + sign * by()); if (to < 0) { tell('That is the start.'); return false; } return piece(F.changeSpot(film(), row().id, x.at, { to }), `At ${timeWords(to)}.`, to, FULL); }
    /** Off its beginning, or its end, by one step or as many seconds as are said. What does not fit is taken as far as it goes. */
    function trim(end, d) {
      const x = spot(), id = row().id, next = (end ? F.trimEnd : F.trimStart)(film(), id, x.at, d); if (!next) { tell(d > 0 === !end ? 'That is as short as it goes with this step.' : FULL); return false; }
      const now = F.rowOf(next, id).spots[row().spots.indexOf(x)]; return piece(next, `It lasts ${timeWords(now.long)}.`, now.at);
    }
    function place(change, words) { const x = spot(); return piece(F.changeSpot(film(), row().id, x.at, { place: { ...x.place, ...change } }), words); }
    const size = (by1, words) => { const p = spot().place; return place({ w: p.w * by1, ...(p.h ? { h: p.h * by1 } : {}) }, words); };
    /** Another second to work at. */
    function go(t) { at = round(Math.max(0, Math.min(F.LONG_MOST, t))); if (!running()) player.go(at); draw(); tell(`At ${timeWords(at)}.`); return true; }
    /** Another film is open: the line is at its start, and nothing in it is picked. */
    function fresh() { at = 0; rowId = null; spotAt = null; looked = ''; player.go(0); saves?.load(); find(); }
    const halt = () => { if (running()) stop(''); };
    async function ask(act, el) {
      const [verb, id] = act.split(/:(.*)/);
      if (verb === 'drop') {
        const o = kept.list().find((x) => x.id === id); if (!o) return;
        if (!await confirmInPlace(el, { lines: [`Delete ${o.name}? Your videos themselves are left alone, and versions you saved of it stay on this device.`], yes: 'Delete it' }) || dead) return;
        kept.remove(id); draw(); tell(`${o.name} is deleted.`); return;
      }
      const r = row(), isRow = verb === 'rowname', to = await promptInPlace(el, { label: isRow ? 'What is this row called?' : 'What is the video called?', value: isRow ? r.name : film().name, maxLength: isRow ? 40 : 60 });
      if (dead || !to) return;
      make(isRow ? F.changeRow(film(), r.id, { name: to }) : F.changeFilm(film(), { name: to }), `It is called ${to}.`);
    }
    async function makeFile() {
      if (saver.busy()) return;
      halt(); const missing = Object.values(film().files).filter((f) => files.where(f.of) !== 'here').length, one = film().name; quarter = 0; fileSaid = ''; tell('Making the video file. Keep this page in front.'); tones.setActive(true);
      const made = saver.save(); drawn = ''; draw(); const got = await made; if (dead) return;
      tones.setActive(false); player.go(at); watch(); drawn = ''; draw();
      if (got.stopped) return; if (got.why) { tell(got.why); return; }
      (ctx.handOver || handOver)(root.ownerDocument, `${fileWords(one)}.${got.ext}`, got.blob, got.blob.type);
      tell(`${one}.${got.ext} is saved.${missing ? ` ${missing === 1 ? 'One file was' : `${missing} files were`} not here, so ${missing === 1 ? 'it is' : 'they are'} not in it.` : ''}${fileSaid ? ` ${fileSaid}` : ''}`);
    }
    function openFile() { const p = Object.assign(root.ownerDocument.createElement('input'), { type: 'file', accept: '.json,application/json' }); p.addEventListener('change', () => { if (p.files[0]) takeFile(p.files[0]).catch((err) => console.error('video maker: a file', err)); }); p.click(); return true; }
    async function takeFile(file) {
      let text = ''; if (file.size <= FILE_MOST * 4) { try { text = await file.text(); } catch { text = ''; } }
      const got = readSaved(text); if (dead) return;
      if (got?.kind !== 'film') fileSaid = 'That is not a saved video project.';
      else if (!await kept.ready) fileSaid = 'Your other videos could not be checked, so nothing was opened. Try again when the connection is back.';
      else { halt(); fileSaid = kept.takeIn({ ...got.thing, name: freeName(got.name, [film().name, ...kept.list().map((o) => o.name)]) }) ? `“${film().name}” is open.` : kept.note(); fresh(); }
      drawn = ''; draw(); tell(fileSaid);
    }

    const DO = {
      play: () => toggle(), begin: () => { play(0); return true; }, here() { const t = round(player.at()); halt(); return go(t); },
      undo: () => kept.undo() && (tell(kept.note()), true), redo: () => kept.redo() && (tell(kept.note()), true),
      back: () => go(at - by()), on: () => go(at + by()), toend: () => go(long()),
      step() { const all = Object.keys(STEPS); step = all[(all.indexOf(step) + 1) % all.length]; draw(); tell(`A press moves by ${stepWords()}.`); return true; },
      addrow() { const next = F.addRow(film()); if (!next) return false; rowId = next.rows[0].id; spotAt = null; return make(next, `${next.rows[0].name}, in front of the others.`); },
      bring: () => { pick().then(bring).catch((err) => { console.error('video maker: picking', err); tell('That file could not be read.'); }); return true; },
      put: () => { fromBefore().catch((err) => console.error('video maker: the list', err)); return true; },
      folder: () => { files.allowFolder().then((ok) => { if (dead) return; if (ok) { folderAsk = false; looked = ''; find(); draw(); fromBefore(); } else tell('The browser did not allow it.'); }); return true; },
      allow: () => { files.allow(Object.values(film().files).map((f) => f.of)).then(() => { looked = ''; return find(); }).then(() => tell(Object.values(film().files).every((f) => files.where(f.of) === 'here') ? 'Your files are here.' : 'Some of them could not be read.')); return true; },
      'x:earlier': () => move(-1), 'x:later': () => move(1), 'x:longer': () => trim(true, by()), 'x:shorter': () => trim(true, -by()),
      'x:less1': () => trim(false, by()), 'x:more1': () => trim(false, -by()), 'x:less2': () => trim(true, -by()), 'x:more2': () => trim(true, by()),
      cut: () => piece(F.cutSpot(film(), row().id, at), `Cut at ${timeWords(at)}. The second part is picked.`, at, 'That is too close to its edge to cut.'),
      cutbefore: () => trim(false, round(at - spot().at)), cutafter: () => trim(true, round(at - F.endOf(spot()))),
      other: () => { const x = spot(), from = row(); return choose('Into which row?', '', film().rows.filter((r) => r !== from).map((r) => [r.id, r.name]), (id) => { const next = F.changeSpot(film(), from.id, x.at, { row: id }); if (next) { rowId = id; spotAt = x.at; } make(next, `It is in ${F.rowOf(film(), id)?.name}.`, FULL); }); },
      out: () => { const x = spot(), name = spotName(x); return make(F.dropSpot(film(), row().id, x.at), `${name} is out. Undo brings it back.`); },
      outclose: () => { const x = spot(), name = spotName(x); return make(F.dropSpot(film(), row().id, x.at, { close: true }), `${name} is out, and what came after it moved up.`); },
      place: () => { const x = spot(), r = row(); return choose('Where in the picture?', placeKey(x), Object.entries(PLACE_WORDS), (k) => make(F.changeSpot(film(), r.id, x.at, { place: F.PLACES[k] || null, fill: k === 'fill' }), `${PLACE_WORDS[k]}.`)); },
      'p:smaller': () => size(1 / GROW, 'Smaller.'), 'p:bigger': () => size(GROW, 'Bigger.'),
      'p:left': () => place({ x: spot().place.x - MOVE }, 'Left.'), 'p:right': () => place({ x: spot().place.x + MOVE }, 'Right.'), 'p:up': () => place({ y: spot().place.y - MOVE }, 'Up.'), 'p:down': () => place({ y: spot().place.y + MOVE }, 'Down.'),
      'fade:in': () => fade('in', 'How does it come in?'), 'fade:out': () => fade('out', 'How does it go?'),
      'r:louder': () => level(1), 'r:softer': () => level(-1),
      quiet: () => { const r = row(); return make(F.changeRow(film(), r.id, { quiet: !r.quiet }), r.quiet ? `${r.name} is heard.` : `The sound of ${r.name} is off.`); },
      hidden: () => { const r = row(); return make(F.changeRow(film(), r.id, { hidden: !r.hidden }), r.hidden ? `${r.name} is seen.` : `${r.name} is not seen. It can still be heard.`); },
      front: () => make(F.moveRow(film(), row().id, -1), `${row().name} is one step nearer the front.`), behind: () => make(F.moveRow(film(), row().id, 1), `${row().name} is one step nearer the back.`),
      rowout: () => { const r = row(); rowId = null; return make(F.dropRow(film(), r.id), `${r.name} is out. Undo brings it back.`); },
      song: () => { const all = songsIn(rowsOf(songs)); if (!all.length && !film().song) { tell('There is no song yet. Make one in Songs.'); return false; } return choose('Which song?', film().song?.id || '', [['', 'No song'], ...all.map((s) => [s.id, s.name])], (id) => make(F.changeFilm(film(), { song: id ? { id, level: film().song?.level } : null }), id ? `${all.find((s) => s.id === id).name} is under it. It is heard from the start of the video.` : 'No song is under it.')); },
      's:louder': () => songLevel(1), 's:softer': () => songLevel(-1),
      shape: () => choose('What shape is it?', film().shape, Object.entries(SHAPE_WORDS), (v) => make(F.changeFilm(film(), { shape: v }), `${SHAPE_WORDS[v]}.`)),
      makefile: () => { makeFile().catch((err) => { console.error('video maker: a video file', err); tell('The video file could not be made.'); }); return true; },
      makestop: () => { if (!saver.stop()) return false; tell('Stopped. No video file was made.'); return true; },
      new: () => { halt(); if (!kept.start(freeName('A new video', [film().name, ...kept.list().map((o) => o.name)]))) { tell(kept.note()); return false; } fresh(); draw(); tell('A new video. The other one is kept.'); return true; },
      file: () => openFile(),
    };
    function level(sign) { const r = row(), v = Math.round((r.level + sign * LEVEL_STEP) * 10) / 10; return make(F.changeRow(film(), r.id, { level: v }), `${r.name}: ${percent(Math.max(0, Math.min(1, v)))}.`, NO_MORE); }
    function songLevel(sign) { const s = film().song; if (!s) return false; const v = Math.round((s.level + sign * LEVEL_STEP) * 10) / 10; return make(F.changeFilm(film(), { song: { ...s, level: v } }), `The song: ${percent(Math.max(0, Math.min(1, v)))}.`, NO_MORE); }
    function fade(end, title) { const x = spot(), r = row(); return choose(title, x[end] || 0, FADES.map((s) => [s, upper(fadeWord(s))]), (v) => make(F.changeSpot(film(), r.id, x.at, { [end]: Number(v) }), `${upper(fadeWord(Number(v)))}.`, 'It is not long enough for that.')); }
    const NEEDS_SPOT = new Set(['x', 'cut', 'cutbefore', 'cutafter', 'other', 'out', 'outclose', 'place', 'fade']), NEEDS_ROW = new Set(['r', 'quiet', 'hidden', 'front', 'behind', 'rowname', 'rowout']);
    function press(act, el = null) {
      if (dead || !root) return false;
      const [verb, arg] = act.split(/:(.*)/);
      // The file is of the film as it was asked for: a change now would be in the middle of it.
      if (saver.busy() && verb !== 'makestop') { tell('A video file is being made. Stop that first, or wait until it is done.'); return false; }
      if (verb === 'sv') { const [what, id] = arg.split(':'); saves.act(what, id); return true; }
      if ((NEEDS_SPOT.has(verb) && !spot()) || (NEEDS_ROW.has(verb) && !row()) || (verb === 'p' && !spot()?.place)) return false;
      if (verb === 'row') { if (!F.rowOf(film(), arg)) return false; rowId = arg; spotAt = null; draw(); tell(`${row().name}.`); return true; }
      if (verb === 'spot') { spotAt = Number(arg); const x = spot(); if (!x) { draw(); return false; } if (at < x.at || at >= F.endOf(x)) go(x.at); else draw(); tell(`${upper(spotWords(x))}.`); return true; }
      if (verb === 'go') return go(Number(arg));
      if (verb === 'again') { again(arg).catch((err) => console.error('video maker: a file again', err)); return true; }
      if (verb === 'open') { halt(); if (!kept.open(arg)) { tell(kept.note()); return false; } fresh(); draw(); tell(`“${film().name}” is open.`); return true; }
      if (['drop', 'rowname', 'filmname'].includes(verb)) { ask(act, el || root).catch((err) => console.error('video maker: asking', err)); return true; }
      return Object.hasOwn(DO, act) ? DO[act]() : false;
    }

    return {
      ...own.impl,
      async init() {
        songs = store(SONG_BOOK, { pollMs: 15000 }); shared = store(SHARED_KEY, { pollMs: 15000 });
        const mine = store(ROW), all = [songs, shared]; kept = createFilms({ state: mine }); files = ctx.filmFiles || createFilmFiles();
        for (const s of [state, ...all]) { try { await s?.load?.(); } catch { /* offline, or nothing kept yet */ } }
        await kept.ready; await files.load();
        if (dead) { kept.destroy(); for (const s of [...all, mine]) { try { s?.destroy?.(); } catch { /* fine */ } } return; }
        const doc = mount.ownerDocument;
        if (!doc.getElementById(STYLE_ID)) doc.head.append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS }));
        mount.innerHTML = `<div class="vm" tabindex="0" role="group" aria-label="${TITLE}"><div class="vm-top"><canvas class="vm-see" data-see role="img" aria-label="The video"></canvas><p class="vm-say" data-say role="status" aria-live="polite"></p></div><div data-page style="display:contents"></div></div>`;
        root = mount.firstElementChild;
        tones = createGameTones({ audio: ctx.audio || null, audioId: `${TYPE}:${ctx.instanceId || TYPE}`, channel: 'media', tier: 'media', group: MUSIC_GROUP, groupPriority: VIDEO_PRIORITY, volume: 1, ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {}) });
        player = createFilmPlayer({ canvas: $('[data-see]'), film, urlOf: (of) => files.url(of), sound: () => tones.node(), song: songSound, onEnd: over, onLook: line });
        saver = createFilmSave({ player, canvas: $('[data-see]'), ...(ctx.Recorder ? { Recorder: ctx.Recorder } : {}) });
        saves = createSaveView({ saved: ctx.saved || createSaved({ kind: 'film' }), doc, btn, redraw: () => { drawn = ''; draw(); }, others: () => kept.list().map((o) => o.name), now: () => ({ id: film().id, name: film().name, thing: film() }),
          goBack: (thing, v) => (kept.putBack(thing, `Back to version ${v.n}.`) ? `This is version ${v.n} again. Undo takes that back.` : 'Nothing is different from that version.'),
          saveAs: (name) => { halt(); return kept.copyAs(name) ? `“${name}” is open. The other one is kept.` : kept.note(); } });
        walk = createControlWalk(root, { selector: 'button, summary, input', sections: '[data-walk-section]', keep: true });
        const listen = (el, what, fn) => { el.addEventListener(what, fn); offs.push(() => el.removeEventListener(what, fn)); };
        listen(root, 'click', (e) => {
          const b = e.target.closest?.('[data-act]'); if (b) { press(b.dataset.act, b); return; }
          const map = e.target.closest?.('[data-in]'); if (!map || saver.busy()) return;
          const hit = e.target.closest('[data-spot]'), ln = e.target.closest('[data-line]'), box = map.getBoundingClientRect(), t = ((e.clientX - box.left) / box.width) * shown();
          if (ln) rowId = ln.dataset.line; spotAt = hit ? Number(hit.dataset.spot) : null;
          go(Math.floor(t / by()) * by()); if (spot()) tell(`${upper(spotWords(spot()))}.`);
        });
        listen(root, 'input', (e) => { if (e.target.matches?.('[data-svname]')) saves.typed(e.target.value); });
        listen(root, 'keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('[data-svname]')) { e.preventDefault(); saves.act('asgo'); } });
        // A page nobody can see is not drawn, so a video would stand still with its sound going on.
        listen(doc, 'visibilitychange', () => { if (saver.busy()) saver.hold(doc.hidden); else if (doc.hidden && running()) stop('It stopped when the page was hidden.'); });
        if (ctx.rootBus) {
          ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: VIDEO_PORTS } });
          ports.on('play', (_, env) => { if (env?.edge !== 'release') press('play'); }); ports.on('start', (_, env) => { if (env?.edge !== 'release') press('begin'); });
          offs.push(() => ports.dispose());
        }
        const hear = (topic, fn) => offs.push(bus.subscribe(topic, () => { if (!dead) fn(); }));
        hear(TOPICS.play, () => { if (!running()) press('play'); }); hear(TOPICS.start, () => press('begin')); hear(TOPICS.stop, () => { if (!saver.busy()) stop(); }); hear(TOPICS.ask, () => { told = ''; say(); });
        // An open list gets the presses: it lies over the page.
        const walks = () => choosing || walk;
        // Another speaker is another sound card, and a video keeps to the one it was joined to: it stops, and goes on from there through the new one.
        const speaker = { setSink(id) { const t = player.at(), on = player.playing() && !saver.busy(); if (saver.busy()) press('makestop'); player.stop(); tones.setSink(id); if (on) play(t); } };
        offs.push(bindWalk(bus, TYPE, { next: () => walks().next(), prev: () => walks().prev(), select: () => walks().select() }), followPanelSpeaker(state, () => [speaker]), kept.on(() => { player.changed(); draw(); say(); find(); }));
        for (const s of all) { try { s?.startPolling?.(); } catch (err) { console.error('video maker: hearing of new songs', err); } }
        for (const [s, fn] of [[songs, () => draw()], [shared, () => { pads.changed(); tune = { key: '', buffer: null }; }], [state, () => { own.set(state?.get?.() || {}); draw(); }]]) { const off = s?.subscribe?.(() => { if (!dead) fn(); }); if (typeof off === 'function') offs.push(off); }
        offs.push(() => { for (const s of [mine, ...all]) { try { s?.flush?.(); s?.destroy?.(); } catch { /* fine */ } } });
        own.set(state?.get?.() || {}); player.go(0); draw(); tell(kept.note() || (long() ? 'Press Play.' : 'Put a video in. It stays on this computer.')); say(); find();
        files.inFolder().then((x) => { if (!dead && x.why === 'ask') { folderAsk = true; draw(); } }).catch(() => { /* there is no folder */ });
      },
      onShow() { draw(); },
      // A file being made goes on: the page is still in front, with another panel shown. A video nobody sees does not.
      onHide() { if (player && !saver.busy() && running()) stop(); try { state?.flush?.(); } catch { /* fine */ } },
      destroy() {
        if (dead) return;
        saver?.stop(); dead = true; choosing?.close(); player?.destroy(); saves?.destroy();
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        try { state?.flush?.(); } catch { /* fine */ }
        kept?.destroy(); walk?.destroy(); tones?.destroy(); if (!ctx.filmFiles) files?.close(); root = null; mount.innerHTML = '';
      },
      __press: press, __file: takeFile, __player: () => player,
      __probe: () => ({ said, at, row: rowId, spot: spotAt, step, film: kept?.get(), playing: player?.playing() || false, saving: saver?.busy() || false }),
    };
  },
);
