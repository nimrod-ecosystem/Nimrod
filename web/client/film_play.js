// film_play.js - A FILM, PLAYED: FROM ANY SECOND, AND ONE STILL PICTURE OF IT WHEN IT STANDS (row 2.878, beta). It stands between film.js, which says what shows when, and the browser, which reads
// the files. Everything is drawn on one canvas, so what is seen is what film_save.js puts in a file.
//
//   *** ONE CLOCK, AND THE VIDEOS FOLLOW IT. *** It is the sound card's where there is one, so a song under the film and the pictures stay together. A video that has drifted is put right, and not
//   more than once a second: a small computer that is behind would otherwise do nothing but look for its place.
//
//   *** WHAT IS NEXT IS OPENED BEFORE IT IS DUE. *** Finding a place in a video takes a moment. And two pieces of one video with nothing cut out between them are one video that goes on: there is
//   nothing to see where the cut is.
import { SHAPES, showingAt, comingAt, longOf, boxOf } from './film.js';

export const AHEAD = 3;               // seconds before a piece is due that it is opened. A large file on a slow disk is found in one or two
const DRIFT = 0.25, AGAIN_S = 1;      // how far off a video may be. People begin to see it at about a tenth, but a small computer is off by that much now and then by itself, and would be put right all the time
const READY_MS = 5000;                // how long Play waits for the first pictures before it goes on without them
const SPARE = 2;                      // videos kept open that are not wanted now, for somebody going back and forth. Each one takes memory
const SMOOTH = 0.02;                  // so a change of loudness doesn't click
const SOUND_MS = 1000;                // how long the sound card has to wake up

/** `film()`: as it is now. `urlOf(of)`: film_files.js url. `sound()`: { ac, out }, or null for none. `song(film)`: a promise of the song under it as an AudioBuffer, or null. `onEnd()`: it came to its end.
 *  `onLook()`: a picture was drawn while it plays. */
export function createFilmPlayer({ canvas, film, urlOf, sound = () => null, song = async () => null, onEnd = () => {}, onLook = () => {}, now = () => performance.now(),
  raf = (fn) => { const id = requestAnimationFrame(fn); return () => cancelAnimationFrame(id); }, readyMs = READY_MS }) {
  const doc = canvas.ownerDocument, pen = canvas.getContext('2d'), els = new Map();        // key -> { el, kind, of, ok, gone, node, gain, fixed, used }
  let at = 0, playing = false, starting = 0, began = 0, stopRaf = null, dead = false, big = false, uses = 0;
  let way = null, master = null, tune = null, taps = new Set(), saving = false;
  // Two pieces of a video that go on from each other have the same distance between the film's clock and the file's.
  const keyOf = (x) => (x.file.kind === 'picture' ? x.file.of : `${x.row}|${x.file.of}|${Math.round((x.spot.at - x.spot.from) * 100)}`);
  const clock = () => (way ? way.ac.currentTime : now() / 1000);
  const place = () => (playing ? Math.min(longOf(film()), at + clock() - began) : at);

  function drop(key) {
    const x = els.get(key); if (!x) return; els.delete(key);
    try { x.node?.disconnect(); x.gain?.disconnect(); } catch { /* gone */ }
    x.el.onseeked = x.el.onloadeddata = x.el.onerror = null;
    if (x.kind !== 'picture') { try { x.el.pause(); } catch { /* never played */ } }
    x.el.removeAttribute('src'); if (x.kind !== 'picture') { try { x.el.load(); } catch { /* fine */ } }
  }
  const again = () => { if (!playing && !starting) draw(); };
  function open(x) {
    const key = keyOf(x), had = els.get(key); if (had) { had.used = uses; return had; }
    const { kind, of } = x.file, el = doc.createElement(kind === 'picture' ? 'img' : kind === 'sound' ? 'audio' : 'video'), one = { el, kind, of, ok: false, gone: false, node: null, gain: null, fixed: -9, used: uses, want: x.second };
    els.set(key, one);
    if (kind === 'picture') el.onload = () => { one.ok = true; again(); };
    else {
      // A browser can say the data is here, or that it has moved, a moment before that picture can be drawn: then nothing is, and it would stay black until the next press. So it is drawn again when the picture comes.
      const seen = () => el.requestVideoFrameCallback?.(() => { again(); seen(); }); seen();
      el.preload = 'auto'; el.playsInline = true; el.muted = !way; el.onseeked = again;
      el.onloadeddata = () => { one.ok = true; if (Math.abs(el.currentTime - one.want) > 0.01) el.currentTime = one.want; again(); };
    }
    el.onerror = () => { one.gone = true; again(); };
    Promise.resolve(urlOf(of)).then((url) => { if (els.get(key) !== one) return; if (url) el.src = url; else { one.gone = true; again(); } });
    return one;
  }
  function route(one) {
    if (!way || one.node || one.kind === 'picture') return;
    try { one.node = way.ac.createMediaElementSource(one.el); one.gain = way.ac.createGain(); one.gain.gain.value = 0; one.node.connect(one.gain); one.gain.connect(master); one.el.muted = false; } catch (err) { console.error('film: the sound of a video', err); }
  }
  /** Every file where it should be for that second. */
  function set(t) {
    uses += 1;
    const f = film(), on = showingAt(f, t), here = new Set();
    for (const x of on) {
      const one = open(x); here.add(one); one.want = x.second; if (one.kind === 'picture') continue;
      if (playing) {
        route(one); one.gain?.gain.setTargetAtTime(x.hear, way.ac.currentTime, SMOOTH);
        if (one.ok && Math.abs(one.el.currentTime - x.second) > DRIFT && t - one.fixed > AGAIN_S) { one.fixed = t; one.el.currentTime = x.second; }
        if (one.el.paused && !one.el.ended) one.el.play()?.catch?.(() => { /* it was stopped before it began, or it can't be read: the picture says so */ });
      } else if (one.ok && Math.abs(one.el.currentTime - x.second) > 0.005) one.el.currentTime = x.second;
    }
    // Not while it is seen in another piece: the same video can go on from there.
    if (playing) for (const x of comingAt(f, t, AHEAD)) { const one = open(x); if (here.has(one) || one.kind === 'picture') continue; one.want = x.second; if (one.ok && one.el.paused && Math.abs(one.el.currentTime - x.second) > 0.005) one.el.currentTime = x.second; }
    for (const one of els.values()) if (!here.has(one) && one.kind !== 'picture' && !one.el.paused) { one.el.pause(); if (one.gain) one.gain.gain.value = 0; one.fixed = -9; }
    const spare = [...els].filter(([, x]) => x.used !== uses).sort(([, a], [, b]) => b.used - a.used); for (const [key] of spare.slice(SPARE)) drop(key);
    return on;
  }
  function draw() {
    if (dead) return;
    const f = film(), [wide, high] = SHAPES[f.shape], small = big ? 1 : 0.5, w = wide * small, h = high * small;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    pen.globalAlpha = 1; pen.fillStyle = '#000'; pen.fillRect(0, 0, w, h);
    for (const x of showingAt(f, place())) {
      if (!x.see) continue;
      const one = els.get(keyOf(x)), b = boxOf(x.spot, x.file, w, h); pen.globalAlpha = x.see;
      if (one && !one.gone && (one.kind === 'picture' ? one.ok : one.el.readyState >= 2)) { try { pen.drawImage(one.el, b.x, b.y, b.w, b.h); } catch { /* not ready after all: the next picture has it */ } }
      else if (one?.gone && !saving) { pen.fillStyle = '#555'; pen.fillRect(b.x, b.y, b.w, b.h); }       // a place is held for one that is not on this device. The page says so in words
    }
    pen.globalAlpha = 1;
  }
  function look() {
    if (!playing || dead) return;
    const t = place();
    if (t >= longOf(film())) { halt(); at = longOf(film()); onEnd(); return; }
    set(t); draw(); onLook(t); stopRaf = raf(look);
  }
  function quiet() {
    for (const one of els.values()) { if (one.kind !== 'picture') one.el.pause(); if (one.gain) one.gain.gain.value = 0; }
    try { tune?.src.stop(); tune?.src.disconnect(); tune?.gain.disconnect(); } catch { /* over already */ } tune = null;
  }
  function halt() { const t = place(); starting = 0; playing = false; stopRaf?.(); stopRaf = null; quiet(); at = t; }
  /** The way to the speaker, with the sound card awake; or null, and then it plays without sound. A video joined to a sound card that is asleep would not move at all. */
  async function wake() {
    let got = null; try { got = sound(); } catch (err) { console.error('film: the speaker', err); }
    if (got && got.ac.state !== 'running') { try { await Promise.race([got.ac.resume(), new Promise((yes) => { setTimeout(yes, SOUND_MS); })]); } catch { /* it stays asleep */ } if (got.ac.state !== 'running') got = null; }
    return got;
  }
  function wayIs(got) {
    if (got?.ac === way?.ac && got?.out === way?.out) return;
    for (const [k, x] of [...els]) if (x.kind !== 'picture') drop(k);        // a video can be joined to one sound card in its life
    try { master?.disconnect(); } catch { /* gone */ } way = got; master = null;
    if (way) { master = way.ac.createGain(); master.connect(way.out); for (const tap of taps) master.connect(tap); }
  }
  /** The first pictures are in their places, or it has waited long enough. */
  async function ready(t, mine) {
    const until = now() + readyMs;
    for (;;) {
      const on = set(t);
      if (on.every((x) => { const one = els.get(keyOf(x)); return one.gone || (one.kind === 'picture' ? one.ok : one.ok && !one.el.seeking && one.el.readyState >= (one.el.currentTime > one.el.duration - 0.5 ? 2 : 3)); }) || now() > until) return;
      await new Promise((yes) => { setTimeout(yes, 30); }); if (starting !== mine || dead) return;
    }
  }
  const api = {
    /** From a second. `first()`: called just before the clock starts. -> true, or false when it was stopped before it began, or there is nothing in it. */
    async play(from = 0, { first = null } = {}) {
      if (dead || !longOf(film())) return false;
      halt(); const mine = starting = Math.random(); at = from >= 0 && from < longOf(film()) ? from : 0;
      const [got, buffer] = await Promise.all([wake(), Promise.resolve(song(film())).catch((err) => { console.error('film: the song', err); return null; })]); if (starting !== mine || dead) return false;
      wayIs(got); await ready(at, mine); if (starting !== mine || dead) return false;
      draw(); try { first?.(); } catch (err) { starting = 0; throw err; }
      if (way && buffer && at < buffer.duration) {
        const src = way.ac.createBufferSource(), gain = way.ac.createGain(); src.buffer = buffer; gain.gain.value = film().song?.level ?? 0; src.connect(gain); gain.connect(master); src.start(0, at); tune = { src, gain };
      }
      starting = 0; playing = true; began = clock(); look(); return true;
    },
    stop() { const was = playing || !!starting; halt(); if (was) { set(at); draw(); } return was; },
    playing: () => playing, starting: () => !!starting, silent: () => !way,
    /** The second that is seen. */
    at: place,
    /** Another second to stand at. */
    go(t) { if (playing || starting) return; at = Math.max(0, t); if (!dead) { set(at); draw(); } },
    /** The film was changed: what is seen and heard is as it is now, with no Stop in between. */
    changed() { if (dead) return; if (tune && film().song) tune.gain.gain.setTargetAtTime(film().song.level, way.ac.currentTime, SMOOTH); if (!playing && !starting) { set(at); draw(); } },
    /** Files that were not here may be now. */
    refresh() { for (const [k, x] of [...els]) if (x.gone) drop(k); if (!playing && !starting) { set(at); draw(); } },
    /** Which of its files could not be shown. */
    missing: () => [...new Set([...els.values()].filter((x) => x.gone).map((x) => x.of))],
    /** For film_save.js: the full size, nothing drawn for what is missing, and its sound to one more place. Gives the way back. */
    record(tap) {
      big = saving = true; draw(); if (tap) { taps.add(tap); master?.connect(tap); }
      return () => { big = saving = false; if (tap) { taps.delete(tap); try { master?.disconnect(tap); } catch { /* gone with its sound card */ } } if (!playing) draw(); };
    },
    wake, destroy() { if (dead) return; halt(); dead = true; for (const k of [...els.keys()]) drop(k); try { master?.disconnect(); } catch { /* gone */ } },
    __els: () => [...els].map(([key, x]) => ({ key, of: x.of, ok: x.ok, gone: x.gone, at: x.el.currentTime, paused: x.el.paused, routed: !!x.node })),
  };
  return api;
}
