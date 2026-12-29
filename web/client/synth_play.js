// synth_play.js — A WIRED-UP SOUND (synth.js) PLAYED, as an instrument the live song engine can use too (row 2.873).
//
//   const inst = instrumentOf(patch);
//   const held = inst.play(ac, to, { midi: 60, at, long, level, dull });   held.stop(at)
//   inst.set('b3.cutoff', 900);      // on the notes sounding now, smoothly, and on the ones after
//   inst.controls();                 // what can be moved: [{ name, label, min, max, value }]
//   inst.quiet();                    // ends everything it is sounding, and lets go of `to`
//
// The first line and `stop` are live_song.js's instrument (row 2.872), so a sound made on the bench can take a part in a song.
// `set`, `controls` and `quiet` are extras an engine may use when they are there.
//
// *** EVERY NOTE BUILDS ITS OWN BLOCKS, and lets them go when it has died away. ***  So a chord is several whole synths, each with its
// own filter and envelope, as in Massive. AGAINST: more work for the computer than one shared filter, so MAX_NOTES sound at once and
// the oldest gives way. A wobble starts again with each note; one that runs on underneath them all would have to be shared.
//
// *** HOW LOUD IT CAN GET. ***  Every note passes one last curve that cannot give out more than CEILING, whatever is wired or turned.
// The speaker arbiter, the faders, mute and the call all come after that, and belong to whoever gave `to` (game_tones.js, the engine).
//
// HARD-CODED, argued:
//   CEILING 0.5 of full: half, so a synth and a voice together still fit. The curve is nearly straight for one note and rounds chords off.
//   NOTE_LEVEL 0.22: one full tone sits about where a song's tune does (rhythm_tracks.js: 0.2 to 0.34).
//   MAX_NOTES 8: two hands' worth. TAIL_MAX 8 s: the longest an echo is waited for.
//   STEP_N 128 points a step: a step slides into the next over one point, 2 ms at four a second, too short to hear and too long to click.
//   DRIFT_N 64 turns before a Drift comes round again: over three minutes at its usual speed.
//   GLIDE 0.02 s: how fast a turned knob gets there. Faster is heard as clicks.

import { BEATS, STEPS, normalizePatch, cleanValue, heardBlocks, heardSources, soundPath, BLOCKS, nameOf, readySound } from './synth.js';

export const CEILING = 0.5;
export const NOTE_LEVEL = 0.22;
export const MAX_NOTES = 8;
export const TAIL_MAX = 8;
const GLIDE = 0.02;
const STEP_N = 128; const DRIFT_N = 64; const DRIFT_FINE = 32;
const EDGE_S = 0.005;       // a sound opens and shuts over 5 ms: at once is a click
const DRIVE = 4;            // the curve is drawn for sums up to this many times full; past it, it is flat
const FAINT = 0.005;        // an echo this quiet (about 46 dB down) is over

const curves = new WeakMap(); const hisses = new WeakMap();
/** The last curve: about straight when quiet, never over CEILING. Its middle point is exactly 0, so silence stays silence. PURE. */
export function ceilingCurve(n = 4097) {
  return Float32Array.from({ length: n }, (_, i) => CEILING * Math.tanh((DRIVE * ((2 * i) / (n - 1) - 1)) / CEILING));
}
function hissOf(ac) {
  if (!hisses.has(ac)) {
    const n = Math.round(ac.sampleRate * 2);          // two seconds, round and round: long enough that nobody hears it repeat
    const buf = ac.createBuffer(1, n, ac.sampleRate); const d = buf.getChannelData(0);
    for (let i = 0; i < n; i += 1) d[i] = Math.random() * 2 - 1;
    hisses.set(ac, buf);
  }
  return hisses.get(ac);
}

/** A row of Steps as two lines, `per` points a step: which key (-12 to 12), and whether there is a beat. PURE. */
export function stepLines(set, per = STEP_N) {
  const n = set.count * per; const notes = new Float32Array(n); const beat = new Float32Array(n); const on = BEATS[set.beats] || BEATS.all;
  const ramp = Math.max(1, per / 32);            // a beat opens and shuts over a thirty-second of a step: at once is a click
  for (let i = 0; i < n; i += 1) {
    const step = Math.floor(i / per); const at = i % per;
    notes[i] = set[`s${step + 1}`];
    if (on(step)) beat[i] = Math.max(0, Math.min(1, at / ramp, (set.hold * per - at) / ramp));
  }
  return { notes, beat };
}
/** A wander between -1 and 1 that comes round to where it began. `random` is there for a test. PURE. */
export function driftLine(random = Math.random, turns = DRIFT_N, fine = DRIFT_FINE) {
  const at = Array.from({ length: turns }, () => random() * 2 - 1);
  return Float32Array.from({ length: turns * fine }, (_, i) => {
    const k = Math.floor(i / fine); const f = (1 - Math.cos((Math.PI * (i % fine)) / fine)) / 2;
    return at[k] * (1 - f) + at[(k + 1) % turns] * f;
  });
}
// Grit is a curve that does not move, with the sound pushed harder into it: a curve cannot be swapped while a note sounds.
const GRIT = { warm: (x) => Math.tanh(12 * x), fold: (x) => Math.sin(4 * Math.PI * x), crush: (x) => Math.round(24 * x) / 24 };
/** How hard it is pushed in, and how much comes out, at an amount of 0 to 1. PURE. */
export function gritLevels(kind, amount) {
  if (kind === 'crush') { const levels = Math.round(24 / (1 + amount * 11)); return { into: levels / 24, out: 24 / levels }; }    // 24 levels each way, down to 2. Whole ones, so full stays full
  if (kind === 'fold') { const p = 0.05 + amount * 0.6; return { into: p, out: 1 / Math.sin(Math.min(Math.PI / 2, 4 * Math.PI * p)) }; }
  const p = (0.2 + amount * 5) / 12; return { into: p, out: 1 / Math.tanh(12 * p) };
}
const gritCurves = new Map();
export function gritCurve(kind, n = 4097) {
  if (!gritCurves.has(kind)) gritCurves.set(kind, Float32Array.from({ length: n }, (_, i) => (GRIT[kind] || GRIT.warm)((2 * i) / (n - 1) - 1)));
  return gritCurves.get(kind);
}

/** The last curve, in front of `to`: { input, drop() }. Whatever goes into `input` comes out under CEILING. */
export function ceilingInto(ac, to) {
  const input = ac.createGain(); const curve = ac.createWaveShaper();
  input.gain.value = 1 / DRIVE;       // the curve's own input stops at 1
  if (!curves.has(ac)) curves.set(ac, ceilingCurve());
  curve.curve = curves.get(ac);
  input.connect(curve); curve.connect(to);
  return { input, drop() { try { input.disconnect(); curve.disconnect(); } catch { /* gone */ } } };
}

/** How long a source goes on after its key is let go: the longest Envelope its sound goes through. PURE. */
export function ringOf(patch, id) {
  const on = soundPath(patch, id);
  return Math.max(EDGE_S * 2, ...patch.blocks.filter((b) => b.type === 'envelope' && on.has(b.id)).map((b) => b.set.release));
}
/** How long the echoes go on after that. One echo into another adds up. PURE. */
export function tailOf(patch) {
  const heard = heardBlocks(patch);
  let s = 0;
  for (const b of patch.blocks) {
    if (b.type !== 'echo' || !heard.has(b.id)) continue;
    s += b.set.time * (b.set.again > 0.01 ? 1 + Math.ceil(Math.log(FAINT) / Math.log(b.set.again)) : 1);
  }
  return Math.min(TAIL_MAX, s);
}

export function instrumentOf(start, { maxNotes = MAX_NOTES } = {}) {
  const patch = normalizePatch(start) || readySound('start');
  const live = new Set();
  const buses = new Map();              // `to` -> { input, notes }: the last curve in front of it, there while a note needs it

  function busFor(ac, to) {
    let bus = buses.get(to);
    if (!bus) {
      const last = ceilingInto(ac, to);
      bus = { input: last.input, notes: 0, drop() { buses.delete(to); last.drop(); } };
      buses.set(to, bus);
    }
    return bus;
  }

  function play(ac, to, { midi = 60, at = 0, long = null, level = 1, dull = false } = {}) {
    if (!ac || !to || !Number.isFinite(Number(midi))) return null;
    const t0 = Math.max(Number(at) || 0, ac.currentTime);
    while (live.size >= maxNotes) [...live][0].cut();
    const bus = busFor(ac, to);
    const nodes = []; const starts = []; const gates = []; const envs = []; const at_ = new Map();
    const keep = (n) => { nodes.push(n); return n; };
    const gain = (v) => { const g = keep(ac.createGain()); g.gain.value = v; return g; };
    const going = (n) => { starts.push(keep(n)); return n; };
    const glide = (param, v, t) => param.setTargetAtTime(v, t, GLIDE);
    let goneAt = null;                     // when everything stops, once that is known
    const hz = 440 * 2 ** ((Number(midi) - 69) / 12);
    const tone = (shape) => { const o = going(ac.createOscillator()); o.type = shape; return o; };
    const gate = (from, id) => { const g = gain(0); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(1, t0 + EDGE_S); from.connect(g); gates.push({ param: g.gain, id }); return g; };

    // Each block: { in: { jack: node or param }, out: { jack: node }, set: { knob: (value, time) } }
    const BUILD = {
      tone(s, id) {
        const o = tone(s.shape); const bend = gain(s.bendBy * 100); const lv = gain(s.level);
        const pitch = { octave: s.octave, keys: s.keys }; const now = () => hz * 2 ** (pitch.octave + pitch.keys / 12);
        o.frequency.value = now(); o.detune.value = s.tune;
        bend.connect(o.detune); gate(o, id).connect(lv);
        return { in: { bend }, out: { sound: lv }, set: { shape: (v) => { o.type = v; }, octave: (v, t) => { pitch.octave = v; glide(o.frequency, now(), t); }, keys: (v, t) => { pitch.keys = v; glide(o.frequency, now(), t); },
          tune: (v, t) => glide(o.detune, v, t), level: (v, t) => glide(lv.gain, v, t), bendBy: (v, t) => glide(bend.gain, v * 100, t) } };
      },
      noise(s, id) {
        const n = going(ac.createBufferSource()); const lv = gain(s.level);
        n.buffer = hissOf(ac); n.loop = true;
        gate(n, id).connect(lv);
        return { in: {}, out: { sound: lv }, set: { level: (v, t) => glide(lv.gain, v, t) } };
      },
      filter(s) {
        const f = keep(ac.createBiquadFilter()); const move = gain(s.moveBy * 1200);
        // A browser reads the edge in dB for the low and high parts, and as a sharpness for the middle.
        const q = (v) => (f.type === 'bandpass' ? 0.5 + v / 2 : v);
        f.type = s.kind; f.frequency.value = s.cutoff; f.Q.value = q(s.edge);
        move.connect(f.detune);
        let edge = s.edge;
        return { in: { sound: f, move }, out: { sound: f }, set: { cutoff: (v, t) => glide(f.frequency, v, t), edge: (v, t) => { edge = v; glide(f.Q, q(v), t); },
          kind: (v, t) => { f.type = v; glide(f.Q, q(edge), t); }, moveBy: (v, t) => glide(move.gain, v * 1200, t) } };
      },
      envelope(s) {
        const one = going(ac.createConstantSource()); const shape = gain(0); const vca = gain(0);
        const g = shape.gain; const top = t0 + s.attack; const settle = s.decay / 3;
        g.setValueAtTime(0, t0); g.linearRampToValueAtTime(1, top); g.setTargetAtTime(s.sustain, top, settle);
        one.connect(shape); shape.connect(vca.gain);
        envs.push((t) => {
          const v = t < top ? (t - t0) / s.attack : s.sustain + (1 - s.sustain) * Math.exp(-(t - top) / settle);
          g.cancelScheduledValues(t);
          // Let go while it was still fading in: that ramp's end was after `t`, so it is drawn again as far as it got.
          if (t < top) g.linearRampToValueAtTime(v, t); else g.setValueAtTime(v, t);
          g.setTargetAtTime(0, t, s.release / 5);
        });
        // Turned while a note sounds, these are for the next note.
        return { in: { sound: vca }, out: { sound: vca, shape }, set: {} };
      },
      wobble(s) {
        const o = tone(s.shape); o.frequency.value = s.rate;
        return { in: {}, out: { move: o }, set: { rate: (v, t) => glide(o.frequency, v, t), shape: (v) => { o.type = v; } } };
      },
      steps(s) {
        const own = { ...s }; const both = keep(ac.createChannelSplitter(2)); const notes = gain(1); const move = gain(1 / 12); const beat = gain(1);
        both.connect(notes, 0); both.connect(move, 0); both.connect(beat, 1);
        let src = null; let at = 0; let since = t0;             // step `at` was reached at `since`: a row changed while it plays goes on from where it is
        const speed = () => (own.rate * STEP_N) / ac.sampleRate;
        const where = (t) => (at + Math.max(0, t - since) * own.rate) % own.count;
        function lay(t, from) {
          const { notes: a, beat: b } = stepLines(own); const buf = ac.createBuffer(2, a.length, ac.sampleRate);
          buf.copyToChannel(a, 0); buf.copyToChannel(b, 1);
          const next = ac.createBufferSource(); next.buffer = buf; next.loop = true; next.playbackRate.value = speed(); next.connect(both);
          const old = src; src = next; nodes.push(next);
          if (!old) { starts.push(next); return; }              // the first starts with the note
          next.start(t, (from * STEP_N) / ac.sampleRate); if (goneAt != null) next.stop(goneAt);
          starts[starts.indexOf(old)] = next;
          old.onended = () => { old.disconnect(); nodes.splice(nodes.indexOf(old), 1); };
          old.stop(t);
        }
        lay(t0, 0);
        const change = (k) => (v, time) => { const t = Math.max(time, t0); const from = where(t); own[k] = v; at = from % own.count; since = t; lay(t, at); };
        const set = Object.fromEntries(['count', 'beats', 'hold', ...Array.from({ length: STEPS }, (_, i) => `s${i + 1}`)].map((k) => [k, change(k)]));
        set.rate = (v, time) => { const t = Math.max(time, t0); at = where(t); since = t; own.rate = v; src.playbackRate.setValueAtTime(speed(), t); };
        return { in: {}, out: { notes, move, beat }, set };
      },
      drift(s) {
        const line = driftLine(); const buf = ac.createBuffer(1, line.length, ac.sampleRate); buf.copyToChannel(line, 0);
        const n = going(ac.createBufferSource()); n.buffer = buf; n.loop = true;
        const speed = (v) => (v * DRIFT_FINE) / ac.sampleRate; n.playbackRate.value = speed(s.rate);
        return { in: {}, out: { move: n }, set: { rate: (v, t) => n.playbackRate.setValueAtTime(speed(v), t) } };
      },
      grit(s) {
        const lv = gritLevels(s.kind, s.amount); const into = gain(lv.into); const out = gain(lv.out); const c = keep(ac.createWaveShaper());
        c.curve = gritCurve(s.kind); into.connect(c); c.connect(out);
        return { in: { sound: into }, out: { sound: out }, set: { amount: (v, t) => { const to = gritLevels(s.kind, v); glide(into.gain, to.into, t); glide(out.gain, to.out, t); } } };   // its kind is for the next note
      },
      volume(s) {
        const lv = gain(s.level); const move = gain(s.moveBy);
        move.connect(lv.gain);
        return { in: { sound: lv, move }, out: { sound: lv }, set: { level: (v, t) => glide(lv.gain, v, t), moveBy: (v, t) => glide(move.gain, v, t) } };
      },
      echo(s) {
        const into = gain(1); const out = gain(1); const back = gain(s.again); const wet = gain(s.mix); const d = keep(ac.createDelay(BLOCKS.echo.knobs.time.max));
        d.delayTime.value = s.time;
        into.connect(out); into.connect(d); d.connect(back); back.connect(d); d.connect(wet); wet.connect(out);
        return { in: { sound: into }, out: { sound: out }, set: { time: (v, t) => glide(d.delayTime, v, t), again: (v, t) => glide(back.gain, v, t), mix: (v, t) => glide(wet.gain, v, t) } };
      },
      output(s) {
        const lv = gain(s.level);
        return { in: { sound: lv }, out: { sound: lv }, set: { level: (v, t) => glide(lv.gain, v, t) } };
      },
    };

    const last = gain(NOTE_LEVEL * Math.min(1, Math.max(0, Number(level) || 0)) * (dull ? 0.6 : 1));
    const heard = heardBlocks(patch);
    for (const b of patch.blocks) if (heard.has(b.id)) at_.set(b.id, BUILD[b.type](b.set, b.id));
    for (const [from, to_] of patch.cables) {
      const [a, out] = from.split('.'); const [b, jack] = to_.split('.');
      if (at_.has(a) && at_.has(b)) at_.get(a).out[out].connect(at_.get(b).in[jack]);
    }
    const outId = patch.blocks.find((b) => b.type === 'output').id;
    if (dull) {                                    // a missed note: the same one, behind a door
      const door = keep(ac.createBiquadFilter()); door.frequency.value = 500;
      at_.get(outId).out.sound.connect(door); door.connect(last);
    } else at_.get(outId).out.sound.connect(last);
    last.connect(bus.input);
    bus.notes += 1;

    const ring = Object.fromEntries(gates.map((g) => [g.id, ringOf(patch, g.id)]));
    const longest = Math.max(EDGE_S * 2, ...Object.values(ring));
    // One node that is only a clock: its end is the note's.
    const life = ac.createConstantSource(); life.offset.value = 0; life.connect(last);
    life.start(t0);
    for (const n of starts) n.start(t0);
    let endsAt = Infinity; let over = false;
    const done = () => {
      if (over) return;
      over = true; live.delete(voice);
      for (const n of [...nodes, life]) { try { n.disconnect(); } catch { /* gone */ } }
      bus.notes -= 1;
      if (!bus.notes) bus.drop();
    };
    life.onended = done;
    const voice = {
      /** Let go: now, or at a time. A time after the one it already has changes nothing. */
      stop(when = 0) {
        const t = Math.max(Number(when) || 0, ac.currentTime, t0 + EDGE_S * 2);
        if (over || t >= endsAt) return;
        endsAt = t;
        for (const off of envs) off(t);
        for (const g of gates) {
          const shut = t + ring[g.id];
          g.param.cancelScheduledValues(t);
          g.param.setValueAtTime(1, shut); g.param.linearRampToValueAtTime(0, shut + EDGE_S);
        }
        const end = t + longest + tailOf(patch) + 0.05;
        // Silent from there in the sound itself. `done` takes the note apart when the page hears that it ended, which can be late,
        // and the faint echoes went on until then.
        last.gain.setValueAtTime(0, end); goneAt = end;
        for (const n of [...starts, life]) n.stop(end);
      },
      /** Out of the way now, echo and all. */
      cut() {
        if (over) return;
        live.delete(voice);
        const t = ac.currentTime;
        last.gain.setTargetAtTime(0, t, EDGE_S);
        endsAt = 0;
        for (const n of [...starts, life]) { try { n.stop(Math.max(t, t0) + EDGE_S * 8); } catch { /* it had ended */ } }
      },
      set(id, name, v, t) { at_.get(id)?.set[name]?.(v, t); },
      now: () => ac.currentTime,
    };
    live.add(voice);
    if (long != null) voice.stop(t0 + Math.max(EDGE_S * 2, Number(long) || 0));
    return { stop: voice.stop };
  }

  return {
    play,
    /** Moves one control, by its name: 'b3.cutoff'. False when there is none by that name. */
    set(name, value, at = 0) {
      const [id, k] = String(name).split('.');
      const b = patch.blocks.find((x) => x.id === id);
      const v = b ? cleanValue(b.type, k, value) : undefined;
      if (v === undefined) return false;
      b.set[k] = v;
      for (const n of live) n.set(id, k, v, Math.max(Number(at) || 0, n.now()));
      return true;
    },
    controls: () => patch.blocks.flatMap((b) => Object.entries(BLOCKS[b.type].knobs).filter(([, k]) => !k.options)
      .map(([name, k]) => ({ name: `${b.id}.${name}`, label: `${nameOf(patch, b.id)}: ${k.label}`, min: k.min, max: k.max, value: b.set[name] }))),
    quiet() { for (const n of [...live]) n.cut(); },
    /** Whether a note would be heard at all. */
    sounds: () => heardSources(patch).length > 0,
    sounding: () => live.size,
  };
}
