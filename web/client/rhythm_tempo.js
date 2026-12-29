// rhythm_tempo.js - THE TEMPO OF EVERY SONG SOMEBODY PLAYS, KEPT (row 2.861), with no screen and no clock.
// Mike, 2026-12-28: *"That should be another thing that's maybe like kept track of data wise, is like the BPM"*, and *"you can even see like
// eventually what parts of what songs do you end up going faster and slower on"*.
//
// rhythm_follow.js decides the speed. This writes down what it did: where a song started, the fastest it got, where it ended, and which part of
// the song it sped up or slowed down in. The parts are the tune's own (rhythm_tracks.js `sectionsOf`), so "where" means a place in the music.
//
// ONE RECORD FOR EACH SONG AT EACH LEVEL, all plain numbers: kept_stats.js keeps such a record whole, the copy with more songs in it. `n` is the
// one key of a single letter so that it stays first: the site's database puts shorter names first.
//   FOR a list of every play instead: a chart by day could be drawn from it. AGAINST: it only grows, inside the panel's own row, which every
//   screen reads. What Mike asked for needs the totals.
// The bests kept from before are under their own names and are not touched. They have no tempo, and none is made up for them.

const pct = (x) => Math.round(x * 100);
const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);

/** Watches one song. `starts`: when each part begins, ms. `at(ms, speed)`: every frame. `result()`: speeds as percents of the song's own. PURE. */
export function createTempoTrail({ starts = [] } = {}) {
  const parts = starts.map(() => ({ up: 0, down: 0 }));
  let first = null, now = null, top = 0, last = null, sum = 0, time = 0;
  const partAt = (ms) => { let k = 0; for (let i = 1; i < starts.length; i += 1) if (ms >= starts[i]) k = i; return k; };
  return {
    at(ms, speed) {
      const s = pct(speed);
      if (!Number.isFinite(ms) || !(s > 0)) return;
      if (first == null) first = s;
      if (last != null && ms > last) { sum += now * (ms - last); time += ms - last; }
      if (now != null && s !== now && parts.length) parts[partAt(ms)][s > now ? 'up' : 'down'] += 1;
      now = s; last = Math.max(last ?? ms, ms); top = Math.max(top, s);
    },
    result: () => (first == null ? null : { start: first, end: now, top, mean: time > 0 ? Math.round(sum / time) : first, parts: parts.map((p) => ({ ...p })) }),
  };
}

export const tempoKey = (id, level) => `tempo:${id}:${level}`;

/** The record with one more song in it. `most` is the fastest ever; `up0`, `down0`, ... add up over every play. PURE. */
export function addTempo(record, run) {
  if (!run) return record || null;
  const was = record && typeof record === 'object' ? record : {};
  const out = { n: num(was.n) + 1, start: run.start, end: run.end, top: run.top, mean: run.mean, most: Math.max(num(was.most), run.top) };
  run.parts.forEach((p, i) => { out[`up${i}`] = num(was[`up${i}`]) + p.up; out[`down${i}`] = num(was[`down${i}`]) + p.down; });
  return out;
}

// Three plays before it says where. FOR one: it would say something at once. AGAINST: one slip is not a habit, and three is the fewest with a "most".
export const PLAYS_TO_SAY = 3;
/** The parts it speeds up and slows down in most: { up, down }, each a part's number, or null for none yet, or for no part ahead of the others. PURE. */
export function tempoSpots(record) {
  if (!record || num(record.n) < PLAYS_TO_SAY) return { up: null, down: null };
  const most = (what) => {
    let at = null, best = 0;
    for (let i = 0; record[`${what}${i}`] !== undefined; i += 1) {
      const v = num(record[`${what}${i}`]);
      if (v > best) { best = v; at = i; } else if (v === best) at = null;
    }
    return at;
  };
  return { up: most('up'), down: most('down') };
}

const clock = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const bpmAt = (bpm, percent) => Math.round(bpm * percent / 100);
/** What the record says, in words, for the list of songs. '' for nothing yet. `starts` as above. PURE. */
export function tempoWords(record, { bpm, starts = [] }) {
  if (!record || !(num(record.most) > 0)) return '';
  const { up, down } = tempoSpots(record);
  const where = [up != null && starts[up] != null ? `speed up most around ${clock(starts[up])}` : '', down != null && starts[down] != null ? `slow down most around ${clock(starts[down])}` : ''].filter(Boolean);
  return `Your fastest: ${bpmAt(bpm, record.most)} beats a minute${where.length ? `. You ${where.join(', and ')}` : ''}`;
}

// WHAT THE GAME WRITES ON THE SIGNS IN ITS PLACE (place_signs.js), or on the screen where there is no room for them.
const signed = (percent) => (percent === 100 ? 'as written' : `${percent > 100 ? '+' : '−'}${Math.abs(percent - 100)}%`);
/**
 * What they say. `bpm`: the song's own, 0 for a song whose tempo is not known or cannot change; `speed`: 1 as written; `score`, `times`, `run`: the
 * score's. { left, right, words }: `words` is the same on one line, for the screen. PURE.
 */
export function signWords({ bpm = 0, speed = 1, score = 0, times = 1, run = 0 }) {
  const pct = Math.round(speed * 100), x = Math.round(times * 10) / 10, now = Math.round((bpm * pct) / 100);
  const pts = score.toLocaleString('en-US');
  return {
    left: bpm ? { big: String(now), under: pct === 100 ? 'beats a minute' : `from ${bpm}, ${signed(pct)}` } : { big: String(run), under: 'in a row' },
    right: { big: pts, under: x > 1 ? `points, x${x}` : 'points' },
    words: [`${pts} points`, x > 1 ? `x${x}` : '', bpm ? `tempo ${now}${pct === 100 ? '' : ` (${signed(pct)})`}` : ''].filter(Boolean).join('   '),
  };
}
