// film_save.js - A FILM AS ONE VIDEO FILE (row 2.878, beta), with what the browser has built in: it plays through once, and is recorded as it plays (MediaRecorder).
//
// CHECKED FIRST: board_sounds.js records a word this way, and songs_sound.js makes a song's file faster than it plays. Nothing recorded pictures.
//
//   FOR this: nothing is added to the site, it is what somebody saw, and it stays on their computer. AGAINST: ten minutes of video take ten minutes, and a computer that can't keep up leaves
//   pictures out. Making each picture by itself would do neither, and needs somebody else's code, or a good deal more of ours, to write the file. That is Mike's choice, and this is what works without it.
//
//   WHICH KIND OF FILE is the browser's to say. An .mp4 with H.264 opens nearly everywhere, so it comes first. Where it can't be made the file is a .webm, and the page says so.
export const PICTURES = 30;           // a second: what phones record at, and what a small computer can draw
export const BITS = 5000000, SOUND_BITS = 160000;      // about 39 megabytes a minute. Between what is usual for a video this size on the web, and a file too big to send. A guess
const KINDS = Object.freeze([['video/mp4;codecs=avc1.64001f,mp4a.40.2', 'mp4'], ['video/mp4;codecs=avc1.42e01f,mp4a.40.2', 'mp4'], ['video/webm;codecs=vp9,opus', 'webm'], ['video/webm;codecs=vp8,opus', 'webm'], ['video/webm', 'webm'], ['video/mp4', 'mp4']]);

/** What this browser can make: { type, ext }, or null. */
export function fileKind(Recorder = globalThis.MediaRecorder) {
  if (typeof Recorder?.isTypeSupported !== 'function') return null;
  const k = KINDS.find(([type]) => Recorder.isTypeSupported(type)); return k ? { type: k[0], ext: k[1] } : null;
}
/** How many megabytes it comes to, more or less. Pure. */
export const sizeOf = (seconds) => Math.max(1, Math.round((seconds * (BITS + SOUND_BITS)) / 8e6));

/**
 * `player`: film_play.js's. -> { save, stop }: `save()` gives { blob, ext }, { why } in words, or { stopped: true }. The caller tells it when the film has ended (`ended`), and when the page can't be seen (`hold`): a page nobody sees is not drawn, so it waits.
 */
export function createFilmSave({ player, canvas, Recorder = globalThis.MediaRecorder }) {
  let rec = null, back = null, finish = null;
  function done(x) { const f = finish; finish = null; back?.(); back = null; rec = null; f?.(x); }
  return {
    busy: () => !!finish,
    async save() {
      if (finish) return { why: 'A file is being made already.' };
      const kind = fileKind(Recorder); if (!kind || typeof canvas.captureStream !== 'function') return { why: 'This browser can’t make a video file. Chrome and Edge can.' };
      const over = new Promise((yes) => { finish = yes; }), way = await player.wake(); if (!finish) return over;
      if (!way) { done({ why: 'The browser keeps the sound off until something on the page is pressed. Press it once with a mouse, a finger, or a key, and try again.' }); return over; }
      const parts = []; let tap = null, stream = null;
      try {
        tap = way.ac.createMediaStreamDestination(); back = player.record(tap);
        stream = canvas.captureStream(PICTURES); for (const t of tap.stream.getAudioTracks()) stream.addTrack(t);
        rec = new Recorder(stream, { mimeType: kind.type, videoBitsPerSecond: BITS, audioBitsPerSecond: SOUND_BITS });
      } catch (err) { console.error('film: a file', err); done({ why: 'The video file could not be made.' }); return over; }
      const mine = rec, end = () => { for (const t of stream.getTracks()) t.stop(); };
      mine.ondataavailable = (e) => { if (e.data?.size) parts.push(e.data); };
      mine.onerror = (e) => { console.error('film: a file', e.error || e); end(); player.stop(); done({ why: 'The browser stopped making the file. There may not be enough room on this computer.' }); };
      mine.onstop = () => { end(); if (rec === mine) done(parts.length ? { blob: new Blob(parts, { type: kind.type.split(';')[0] }), ext: kind.ext } : { why: 'The video file could not be made.' }); };
      // A part each second, so the browser can put them on the disk as they come.
      const began = await player.play(0, { first: () => mine.start(1000) }).catch((err) => { console.error('film: a file', err); return false; });
      if (!began && rec === mine) { end(); done({ why: 'The video file could not be made.' }); }
      return over;
    },
    /** The film came to its end. */
    ended() { if (rec && rec.state !== 'inactive') rec.stop(); },
    /** `on`: it waits where it is. Off: it goes on from there, with nothing of the wait in the file. */
    hold(on) {
      const r = rec; if (!r) return;
      if (on && r.state === 'recording') { r.pause(); player.stop(); } else if (!on && r.state === 'paused' && !player.starting()) player.play(player.at(), { first: () => { if (rec === r) r.resume(); } });
    },
    /** Not wanted any more. */
    stop() { if (!finish) return false; const r = rec; rec = null; player.stop(); if (r && r.state !== 'inactive') r.stop(); done({ stopped: true }); return true; },
  };
}
