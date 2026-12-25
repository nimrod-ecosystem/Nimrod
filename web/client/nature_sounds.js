// nature_sounds.js — RAIN, WIND, WAVES, A FIRE, CRICKETS AND A FAN, WORKED OUT AS NUMBERS (2026-12-24, row 2.771).
//
// Each sound is made here from noise and a few sines, so there is no recording, no licence and nothing to download. It is
// a file of its own because a scene, a story or a game may want rain too: `renderSound('rain')` gives samples, and
// `loop()` in game_tones.js plays them through the screen's own sound (its faders, Hush and speakers).
//
// CHECKED FIRST: the register and a search found no rain, wind, waves or noise. The nearest is game_music.js's "ambient"
// bed, three low notes for under a game.
//
// HOW EACH LOOPS WITHOUT A CLICK: a sound is made a little longer than its loop, and the extra end is faded into the start
// (LOOP_FADE_S). Everything slow inside it (a gust, a wave) goes round a whole number of times in the loop, so the seam
// does not land in the middle of one. The lengths differ, so a mix takes a long time to repeat.
//
// ALWAYS THE SAME for a given name and rate: the "random" numbers are seeded, so a suite can check what was made.
// The numbers inside a recipe are a best guess at how each thing sounds, not measured from a real one.

export const SOUND_RATE = 22050;      // samples a second: up to 11 kHz, enough for rain, at half the memory of 44100
export const LOOP_FADE_S = 0.5;
const PEAK = 0.85;                    // nothing louder than this in one sound

/** What there is. `seconds`: the loop. `rms`: how loud it is on average; crickets are set lower because a high note carries. */
export const SOUNDS = Object.freeze({
  rain: { label: 'Rain', words: 'rain', seconds: 11, rms: 0.11 },
  wind: { label: 'Wind', words: 'wind', seconds: 19, rms: 0.11 },
  waves: { label: 'Waves', words: 'waves', seconds: 27, rms: 0.12 },
  fire: { label: 'Fire', words: 'a fire', seconds: 13, rms: 0.07 },
  crickets: { label: 'Crickets', words: 'crickets', seconds: 9, rms: 0.03 },
  fan: { label: 'Fan', words: 'a fan', seconds: 7, rms: 0.11 },
});

function randomFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const TAU = Math.PI * 2;
/** How far a simple filter moves toward its input each sample, for a corner at `hz`. */
const corner = (hz, rate) => 1 - Math.exp((-TAU * hz) / rate);
/** Adds `v` at place `j` of the loop, and again in the extra end when that place is in it. */
function put(out, j, n, v) { out[j % n] += v; if ((j % n) + n < out.length) out[(j % n) + n] += v; }

// Each recipe: (n: samples in the loop, m: samples to make, rate, rand) -> Float32Array(m).
const RECIPES = {
  rain(n, m, rate, rand) {
    const out = new Float32Array(m);
    const lo = corner(7000, rate); const hi = corner(600, rate);
    let a = 0; let b = 0;
    for (let i = 0; i < m; i++) { const w = rand() * 2 - 1; a += lo * (w - a); b += hi * (a - b); out[i] = (a - b) * 0.6; }
    // Drops near by: short rings, many of them quiet and few of them loud.
    for (let d = Math.round((n / rate) * 45); d > 0; d--) {
      const from = Math.floor(rand() * n); const hz = 1400 + rand() * 3600; const loud = 1.1 * rand() ** 4;
      const len = Math.floor(rate * (0.006 + rand() * 0.014));
      for (let i = 0; i < len; i++) put(out, from + i, n, loud * Math.sin((TAU * hz * i) / rate) * Math.exp((-5 * i) / len));
    }
    return out;
  },
  wind(n, m, rate, rand) {
    const out = new Float32Array(m);
    let low = 0; let band = 0;
    for (let i = 0; i < m; i++) {
      const t = (TAU * i) / n;
      const gust = 0.5 + 0.28 * Math.sin(2 * t) + 0.16 * Math.sin(5 * t + 1.3) + 0.06 * Math.sin(11 * t + 0.4);     // 0 to 1
      const f = 2 * Math.sin((Math.PI * (220 + 480 * gust)) / rate);
      low += f * band;                                       // a narrow band of the noise, sliding up with the gust: the howl
      const high = rand() * 2 - 1 - low - 0.35 * band;
      band += f * high;
      out[i] = (band * 0.55 + low * 0.5) * (0.18 + 0.82 * gust * gust);
    }
    return out;
  },
  waves(n, m, rate, rand) {
    const out = new Float32Array(m);
    // Four waves, none the same: when each breaks (as a part of the loop), how big, how long it takes to run back.
    const each = [[0.10, 1, 3.2], [0.36, 0.72, 2.6], [0.60, 0.95, 3.4], [0.84, 0.6, 2.4]];
    const all = n / rate;
    let a = 0; let b = 0;
    for (let i = 0; i < m; i++) {
      let up = 0.10;
      for (const [at, big, back] of each) {
        let s = ((i % n) / n - at) * all;                    // seconds from the break
        if (s > all / 2) s -= all; else if (s < -all / 2) s += all;
        up += big * (s < 0 ? Math.exp(s * 1.3) : Math.exp(-s / (back * 0.55)));
      }
      up = Math.min(1.2, up);
      const w = rand() * 2 - 1;
      a += corner(350 + 4200 * up * up, rate) * (w - a);     // it brightens as it breaks, and dulls as it runs back
      b += corner(60, rate) * (a - b);
      out[i] = (a - b) * up;
    }
    return out;
  },
  fire(n, m, rate, rand) {
    const out = new Float32Array(m);
    const lo = corner(260, rate); const hi = corner(35, rate);
    let a = 0; let b = 0;
    for (let i = 0; i < m; i++) {
      const t = (TAU * i) / n;
      const w = rand() * 2 - 1;
      a += lo * (w - a); b += hi * (a - b);
      out[i] = (a - b) * (0.75 + 0.15 * Math.sin(9 * t) + 0.10 * Math.sin(23 * t + 2)) * 1.3;
    }
    // Crackles come in small bunches.
    for (let c = Math.round((n / rate) * 3.2); c > 0; c--) {
      let at = Math.floor(rand() * n);
      for (let k = 1 + Math.floor(rand() * 5); k > 0; k--) {
        const loud = 0.15 + 0.85 * rand() ** 3; const len = Math.floor(rate * (0.002 + rand() * 0.009));
        let before = 0;
        for (let i = 0; i < len; i++) { const w = rand() * 2 - 1; put(out, at + i, n, loud * (w - before) * 0.6 * Math.exp((-6 * i) / len)); before = w; }
        at += Math.floor(rate * (0.015 + rand() * 0.10));
      }
    }
    return out;
  },
  crickets(n, m, rate, rand) {
    const out = new Float32Array(m);
    // Three of them, each with its own note, its own time and its own distance. A chirp is three quick pulses.
    const len = Math.floor(0.022 * rate); const apart = 0.034 * rate;
    for (const [hz, times, loud, late] of [[4150, 13, 1, 0], [4480, 11, 0.55, 0.31], [3900, 8, 0.35, 0.62]]) {
      const every = n / times;
      for (let c = 0; c < times; c++) {
        const from = (c + late + (rand() - 0.5) * 0.06) * every + n;
        for (let k = 0; k < 3; k++) {
          const start = Math.floor(from + k * apart);
          for (let i = 0; i < len; i++) put(out, start + i, n, loud * Math.sin((TAU * hz * i) / rate) * Math.sin((Math.PI * i) / len) ** 2);
        }
      }
    }
    return out;
  },
  fan(n, m, rate, rand) {
    const out = new Float32Array(m);
    const lo = corner(700, rate); const hi = corner(70, rate);
    // The hum and the blades go round a whole number of times in the loop.
    const hum = Math.round((116 * n) / rate); const blades = Math.round((23 * n) / rate);
    let first = 0; let a = 0; let b = 0;
    for (let i = 0; i < m; i++) {
      const t = (TAU * i) / n;
      first += lo * (rand() * 2 - 1 - first); a += lo * (first - a); b += hi * (a - b);     // dulled twice: moving air, not a hiss
      out[i] = (a - b) * (0.9 + 0.1 * Math.sin(blades * t)) + 0.028 * Math.sin(hum * t) + 0.012 * Math.sin(2 * hum * t + 0.7);
    }
    return out;
  },
};

const made = new Map();
/** One sound's samples (Float32Array, a loop), made once and kept. Null for a name there is no recipe for. */
export function renderSound(name, rate = SOUND_RATE) {
  const spec = SOUNDS[name];
  if (!spec) return null;
  const key = `${name}:${rate}`;
  if (made.has(key)) return made.get(key);
  const n = Math.round(spec.seconds * rate); const f = Math.round(LOOP_FADE_S * rate);
  const raw = RECIPES[name](n, n + f, rate, randomFrom(Object.keys(SOUNDS).indexOf(name) * 7919 + 17));
  const out = raw.slice(0, n);
  // The extra end fades out over the start fading in. Noise does not line up with itself, so the two are weighed by square
  // roots (as loud in the middle as at the ends).
  for (let i = 0; i < f; i++) { const w = i / f; out[i] = raw[i] * Math.sqrt(w) + raw[n + i] * Math.sqrt(1 - w); }
  let mean = 0; let sum = 0;
  for (const v of out) mean += v;
  mean /= n;
  for (let i = 0; i < n; i++) { out[i] -= mean; sum += out[i] * out[i]; }
  const k = spec.rms / (Math.sqrt(sum / n) || 1);
  // A few drops and crackles stand far above the rest: they are rounded off, so they do not set the level for all of it.
  for (let i = 0; i < n; i++) out[i] = PEAK * Math.tanh((out[i] * k) / PEAK);
  made.set(key, out);
  return out;
}
