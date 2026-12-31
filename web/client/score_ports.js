// score_ports.js — EVERY GAME'S SCORE, AS SOMETHING A WIRE CAN START FROM. Row 2.878.
//
// Mike, 2026-12-28: "If anything can send a signal out, then that can be a signal anything can take in, depending on what signals out or in would make
// sense for any module to give."
//
// WHAT WAS HERE: a game says its score on the bus for a Scoreboard (score_source.js), and only six modules sent anything a wire could use. score_source.js
// calls a score port "the natural second step once links can be made by a person". They can now. So this turns the one into the other, in one place:
//
//   score:now   the score, all the time (a wire made late starts from it)
//   score:up    somebody scored: it went up while they were playing
//
// FOR a port declared and sent by each game: it is how every other port is made. AGAINST, and it won: that is 38 copies of the same few lines, and the next
// game would forget them. No game changes, and a game written next year has both by having a score.
//
// The colon cannot be in a port's own id (links.js ID_RE), so neither can be mistaken for one a module declares, as with `do:` and `set:` in wires.js.
//
// *** GOING UP IS NOT THE SAME AS SCORING. *** A game that opens at 0 and then reads its kept total goes up with nobody there. So a game that has said it is
// waiting for Start (game_start.js) has not scored until it is played. A new game going back to 0 is not scoring either.
//
// LISTENED FOR ONLY WHILE A WIRE STARTS AT ONE (link_runner.js, automation.js): a screen with no such wire subscribes to nothing.

import { linkTopic, wrapValue } from './links.js';
import { keepValue } from './ports.js';
import { SCORE_TOPIC, SCORE_ASK_TOPIC, normalizeScore, OWN_SCORE_KEY } from './score_source.js';
import { PLAY_STATE_TOPIC } from './game_start.js';

export const SCORE_NOW = 'score:now';
export const SCORE_UP = 'score:up';
// 0 to 10, the same as the Counter's: a score has no top of its own, and ten is soon enough to see something change. A wire can have its own numbers.
export const SCORE_RANGE = Object.freeze([0, 10]);
const out = (id, label, more) => Object.freeze({ id, label, direction: 'out', range: null, cardinality: 'many', ...more });
export const SCORE_PORTS = Object.freeze([out(SCORE_NOW, 'The score', { class: 'continuous', type: 'number', range: SCORE_RANGE }),
  out(SCORE_UP, 'Somebody scores', { class: 'event', type: 'signal' })]);
export const isScorePort = (id) => id === SCORE_NOW || id === SCORE_UP;

/** Does this module have a score to send? It does if it has the shared Score setting. `score: true` or `false` in the manifest says otherwise. */
export function givesScore(manifest) {
  if (typeof manifest?.score === 'boolean') return manifest.score;
  let s = manifest?.settings;
  if (typeof s === 'function') { try { s = s(); } catch { s = null; } }
  return Array.isArray(s) && s.some((f) => f?.key === OWN_SCORE_KEY);
}
export const scorePortsFor = (manifest) => (givesScore(manifest) ? [...SCORE_PORTS] : []);

const LISTENING = new WeakMap();      // root bus -> { users, stop }

/** Send every score on this bus as ports, until everybody who asked has let go. Call it before subscribing to the port. Returns the letting go. */
export function listenScores(rootBus, { now = Date.now } = {}) {
  let on = LISTENING.get(rootBus);
  if (!on) { on = { users: 0, stop: start(rootBus, now) }; LISTENING.set(rootBus, on); }
  on.users += 1;
  let mine = true;
  return () => {
    if (!mine) return;
    mine = false; on.users -= 1;
    if (!on.users) { LISTENING.delete(rootBus); on.stop(); }
  };
}

function start(bus, now) {
  const last = new Map(), waiting = new Set(), played = new Set();     // all by instance
  const topicOf = (instance, port) => linkTopic(bus, { instance, port });
  const envelope = (instance, port, value, cls) => wrapValue({ value, class: cls, provenance: [{ source: `${instance}/${port}`, transform: 'origin' }], timestamp: now() });
  const forget = (id) => { last.delete(id); waiting.delete(id); played.delete(id); keepValue(bus, topicOf(id, SCORE_NOW), null); };
  const offs = [
    bus.subscribe(PLAY_STATE_TOPIC, (p) => {
      if (!p?.id) return;
      if (p.playing) { played.add(p.id); waiting.delete(p.id); } else if (!p.rest && !played.has(p.id)) waiting.add(p.id);
    }),
    bus.subscribe(SCORE_TOPIC, (p) => {
      const s = normalizeScore(p), id = s?.instance;
      if (!id) return;
      if (s.gone) { forget(id); return; }
      const was = last.get(id);
      if (was === s.value) return;                     // only its words changed, or it was asked again
      last.set(id, s.value);
      const env = envelope(id, SCORE_NOW, s.value, 'continuous');
      keepValue(bus, topicOf(id, SCORE_NOW), env);
      bus.publish(topicOf(id, SCORE_NOW), env);
      if (was !== undefined && s.value > was && !waiting.has(id)) bus.publish(topicOf(id, SCORE_UP), envelope(id, SCORE_UP, true, 'event'));
    }),
  ];
  bus.publish(SCORE_ASK_TOPIC, {});                    // a game that was here first says what it has
  return () => { offs.forEach((off) => off()); [...last.keys()].forEach(forget); };
}
