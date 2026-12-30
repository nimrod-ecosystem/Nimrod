// maker_trace.js — WHAT WENT ALONG THE WIRES THE LAST TIME IT WAS PLAYED, one step at a time (row 2.878). Mike, 2026-12-29: "step through what happened".
//
// Checked first: link_runner.js counts what each wire carried and keeps none of it; wires.js wireSentence says a wire in words. New here: the order, the numbers,
// and how everything was at that moment, so the picture can show it.
//
//   FOR writing down everything that happens, wired or not: nothing is left out. AGAINST, and it won: walking about says something every moment, and what
//   somebody is looking for is why a lamp came on, which is a wire.

import { wireSentence } from './wires.js';
import { LINE, momentWords, secondsWords } from './maker_timeline.js';

/** The most steps kept: past this the oldest go. Far more than anybody presses through, and each is a few words and a pointer. A guess. */
export const STEPS_MOST = 300;

/** `state()`: { now, room } at this moment. `seconds()`: since Play. Gives { carry, steps, left }: `carry(what, send)` goes to createLinkRunner as onCarry. */
export function createTrace({ state, seconds, most = STEPS_MOST }) {
  const steps = [], open = []; let left = 0;
  // How it was once this wire had done its work: when the next wire starts, which may be one it set off, or when it is finished.
  const settle = (s) => { if (s && !s.after) s.after = state(); };
  return {
    steps: () => steps, left: () => left,
    carry({ link, took, gave, steady }, send) {
      settle(open.at(-1));
      const last = steps.at(-1), s = { from: link.from, to: link.to, took, gave, steady: !!steady, at: seconds(), times: 1, after: null };
      // A steady number says the same thing over and over: one step, with the last of it.
      if (steady && last?.after && last.steady && last.from.instance === s.from.instance && last.from.port === s.from.port && last.to.instance === s.to.instance && last.to.port === s.to.port) { s.times = last.times + 1; steps.pop(); }
      steps.push(s); if (steps.length > most) { steps.shift(); left += 1; }
      open.push(s);
      try { send(); } finally { open.pop(); settle(s); }
    },
  };
}

const plain = (v) => (typeof v === 'boolean' ? (v ? 'on' : 'off') : Number.isFinite(v) ? String(Math.round(v * 100) / 100) : typeof v === 'string' ? `“${v.slice(0, 60)}”` : '');
/** One step in words: { when, what }. `ends` as wires.js has them. Pure. */
export function stepWords(s, i, n, ends) {
  const secs = Math.round(s.at), took = s.steady ? plain(s.took) : '', gave = s.steady ? plain(s.gave) : '';
  return { when: `${i + 1} of ${n}, ${secs < 1 ? 'right after Play' : `${secs} second${secs === 1 ? '' : 's'} after Play`}`,
    what: s.from.instance === LINE ? `On the line, at ${secondsWords(Number(s.from.port))}. ${momentWords(s.took?.say || s.took?.talk ? s.took : { to: s.to }, ends)}.`
      : [wireSentence({ from: s.from, to: s.to }, ends), took && (gave && gave !== took ? `It was ${took}, and arrived as ${gave}.` : `It was ${took}.`), s.times > 1 && `That was the last of ${s.times} in a row.`].filter(Boolean).join(' ') };
}
