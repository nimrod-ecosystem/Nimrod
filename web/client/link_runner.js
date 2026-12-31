// link_runner.js — the thing that makes a LINK carry a VALUE.
//
// `links.js` is structure: what a port is, what a link is, what rides a link's wire. Its own header
// says "no patch-bay UI, no module wired with real ports yet". `ports.js` lets a module send and
// listen; this is the third piece, the one between two modules. It reads a link store, and for each
// link that can carry, listens on the FROM port's topic and republishes on the TO port's topic:
//
//   const runner = createLinkRunner({ rootBus, store, portsOf });
//   runner.start();        // subscribes; nothing is carried before this
//   runner.refresh();      // the store or the set of mounted modules changed: re-read both
//   runner.status();       // every link, with whether it is carrying and, if not, why
//   runner.destroy();      // unsubscribes everything
//   onCarry({ link, took, gave, steady }, send)   told of each value a wire carries, and sends it on by calling send() (maker_trace.js writes them down)
//
// `store` is a `createLinkStore()` (the structure, and where cardinality is enforced). `portsOf(id)`
// returns a module INSTANCE's normalized ports (`portsFor(getManifest(type))`), or [] if it does not
// know the instance — the host owns "which instance is which module type", not this file.
//
// WHAT A HOP DOES, in the order links.js's own comments ask for:
//   * `classifyPatch(fromPort, toPort)` decides whether the link may carry at all. A link that
//     classifies not-ok does not carry traffic, and is not dropped from `status()`: "present,
//     disabled, with a reason, never absent" (settings_fields.js's rule, applied to a link).
//   * `mapRange` is applied ONLY for a `linear-range` link with BOTH ranges present. `classifyPatch`
//     calls an event/number -> event/number link `linear-range` with two null ranges, because two
//     unranged number ports have no range to compare; `mapRange` with a missing range returns the
//     number unchanged, so that case is an identity, and the hop says `identity` because that is
//     what happened, not what the classifier's vocabulary happened to call it. (Checked in
//     link_runner_test.html rather than assumed.)
//   * a hop is APPENDED to provenance — `{source: '<to.instance>/<to.port>', transform}` — never
//     written over what is there; the envelope that was sent is not mutated.
//   * THE SOURCE'S TIMESTAMP IS KEPT. links.js: "a sink using arrival time cannot recover the
//     source's timing", so the runner spreads the envelope it was given and changes only the value
//     and the provenance. `seq` and `edge` ride along the same way.
//
// LINKS RUN OUT -> IN. `classifyPatch` looks at class and type only; it will happily say a link from
// an IN port to another IN port is fine. The runner adds the direction check, because a link out of
// an IN port, or into an OUT port, is not something a module can act on and would otherwise let a
// link publish onto a topic that only a module is supposed to publish on.
//
// *** THE HOP CAP, A DEFAULT, NOT A RULE. *** A value that has been carried `maxHops` times is not
// carried again (default `DEFAULT_MAX_HOPS`, 16 — provenance entries, the origin counting as one, so
// it allows an origin plus fifteen links, well past any patch a person would draw by hand). What it
// is for: a cycle. Links only run OUT -> IN, so a loop needs something in the middle that turns an
// IN value back into an OUT one — a relay or converter module, none of which exists yet — and the bus
// is synchronous, so an uncapped loop is a stack overflow rather than a slow drain. It is an option
// (`maxHops`) rather than a constant so a host with a long legitimate chain can raise it, and a
// capped drop is COUNTED in `status()` (`hopLimited`), never silent.
// KNOWN LIMIT: a module that re-emits what it received through `ports.emit` starts a FRESH origin
// (that is what `emit` is for), so the path breaks there and this cap cannot see a cycle through
// such a module. A relay that wants the cap to bind has to continue the path — append to the
// provenance it received — the way the hand-written relay in `link_runner_test.html` does. If a real
// relay module is ever written, `ports.emit` wants a way to say "continue this envelope".
//
// NO CONDITIONING IS WIRED IN. `conditioning.js` (debounce/hold/lockout, the unchanged-value guard)
// is deliberately not applied here yet; a link carries every value it is given. When it is, it goes
// between the subscription and the republish, in this file.
//
// NOTHING LEAKS. Every subscription is owned by one entry and released when its link is removed, is
// disabled, or the runner is destroyed. link_runner_test.html counts live subscribers through a
// wrapper (the bus cannot be asked) across sixty add/remove/refresh cycles and after destroy — the
// R6 soak lesson in NEW_CORE_SPEC.md §3, applied to a thing that owns timers of the same shape.

// *** A LOOP THROUGH A MODULE (2026-12-28, row 2.878). *** The known limit above came true the day Did you know could both say "a new fact"
// and be told "next": wired to itself, one press would have gone round until the stack ran out. The bus is synchronous, so a wire whose
// OWN delivery has not finished being asked to carry again, by an envelope that starts afresh, is a loop, and nothing else is. It is
// not carried, and counted as `hopLimited`. A relay that continues its path is left to the hop cap, as before.
// What this cannot see is a loop with a wait in it. For signals there is `SIGNALS_A_SECOND` as well: 20, faster than anybody taps and than
// a drum roll at a quick tempo (about 13), and slow enough that two parts setting each other off cannot fill a small computer.
//
// *** WHAT IS THERE ALREADY IS SENT ON (the same day). *** A steady value (the hour, a count) is the case now, not something that happened, so
// a wire put in place at noon carries noon at once, instead of nothing until one o'clock. ports.js keeps the last of each (`lastValue`).
//
// A NOTE THAT IS HELD WHEN ITS WIRE GOES is let go: the runner sends the release the other end would have waited for.

// AN END THAT IS BOTH WAYS (2026-12-29, row 2.894): a name in a made module (maker_names.js) is one address that wires end on and start from, so
// what is called goes straight through it with its path. Two names that call each other would then go round until the cap, and whatever they do
// would happen eight times for one press. So such an end is not come back to by the same path: once each, and counted as `hopLimited`.

import { lastValue, keepValue } from './ports.js';
import { isScorePort, listenScores } from './score_ports.js';
import { classifyPatch, mapRange, appendProvenance, linkTopic } from './links.js';

export const DEFAULT_MAX_HOPS = 16;
export const SIGNALS_A_SECOND = 20;

const linkKey = (l) => JSON.stringify([l.from.instance, l.from.port, l.to.instance, l.to.port, l.map || 0]);

export function createLinkRunner({ rootBus, store, portsOf, maxHops = DEFAULT_MAX_HOPS, now = Date.now, onCarry = null } = {}) {
  // A cap under 2 would refuse even a single hop from an origin, which is not a cap, it is "off".
  const cap = Number.isInteger(maxHops) && maxHops >= 2 ? maxHops : DEFAULT_MAX_HOPS;
  const entries = new Map();     // linkKey -> { link, verdict, off, delivered, hopLimited }
  let running = false;
  let destroyed = false;

  function portOf(instance, portId, way) {
    let ports = [];
    try { ports = portsOf?.(instance) || []; } catch { ports = []; }
    const all = ports.filter((p) => p && p.id === portId);
    return all.find((p) => p.direction === way) || all[0] || null;
  }

  // The link's verdict: can it carry, and if so how. Reasons are `classifyPatch`'s own
  // (`needs-converter`, `needs-edge-node`, `needs-hold-node`) plus the four this file adds.
  function judge(link) {
    const from = portOf(link.from.instance, link.from.port, 'out');
    const to = portOf(link.to.instance, link.to.port, 'in');
    if (!from) return { ok: false, reason: 'from-port-missing' };
    if (!to) return { ok: false, reason: 'to-port-missing' };
    if (from.direction !== 'out') return { ok: false, reason: 'from-port-not-out' };
    if (to.direction !== 'in') return { ok: false, reason: 'to-port-not-in' };
    const c = classifyPatch(from, to);
    if (!c.ok) return { ok: false, reason: c.reason };
    // The wire's own numbers win over the ports' ranges; where neither says, the number goes as it is.
    const m = link.map || {}, both = (a, b, or) => (Number.isFinite(a) && Number.isFinite(b) && a !== b ? [a, b] : or);
    const lo = both(m.inMin, m.inMax, c.from), hi = both(m.outMin, m.outMax, c.to);
    const mapped = c.transform === 'linear-range' && !!lo && !!hi;
    const plain = ['to-signal', 'to-one'].includes(c.transform) ? c.transform : 'identity';
    return { ok: true, transform: mapped ? 'linear-range' : plain, from: lo, to: hi, mapped, signal: from.type === 'signal', note: from.type === 'note', through: portOf(link.to.instance, link.to.port, 'out')?.direction === 'out', steady: from.class === 'continuous', kept: to.class === 'continuous' };
  }

  function subscribe(entry) {
    const { link } = entry;
    const toTopic = linkTopic(rootBus, link.to), fromTopic = linkTopic(rootBus, link.from);
    const carry = (env) => {
      if (destroyed || !entry.verdict.ok) return;
      if (!env || typeof env !== 'object' || !('value' in env)) return;
      const provenance = Array.isArray(env.provenance) ? env.provenance : [];
      if (provenance.length >= cap || (entry.inside && provenance.length <= entry.inside)) { entry.hopLimited += 1; return; }
      const v = entry.verdict;
      if (v.through && provenance.some((p) => p?.source === `${link.to.instance}/${link.to.port}`)) { entry.hopLimited += 1; return; }
      if (v.signal) {
        const t = now();
        entry.recent = entry.recent.filter((x) => t - x < 1000 && x <= t);
        if (entry.recent.length >= SIGNALS_A_SECOND) { entry.hopLimited += 1; return; }
        entry.recent.push(t);
      }
      // Letting a note go is not a second thing that happened.
      if (v.transform === 'to-signal' && env.edge === 'release') return;
      const value = v.mapped ? mapRange(env.value, v.from, v.to) : v.transform === 'to-signal' ? true : v.transform === 'to-one' ? 1 : env.value;
      entry.delivered += 1;
      const out = {
        ...env,
        value,
        provenance: appendProvenance(provenance, {
          source: `${link.to.instance}/${link.to.port}`, transform: v.transform,
        }),
      };
      if (v.note) { if (env.edge === 'release') entry.held.delete(value?.note); else if (env.edge === 'press') entry.held.set(value?.note, out); }
      if (v.kept) keepValue(rootBus, toTopic, out);
      const was = entry.inside;
      entry.inside = Math.max(1, provenance.length);
      const send = () => rootBus.publish(toTopic, out);
      try { if (onCarry) onCarry({ link, took: env.value, gave: value, steady: v.steady }, send); else send(); } finally { entry.inside = was; }
    };
    const offScores = isScorePort(link.from.port) ? listenScores(rootBus, { now }) : null;
    const off = rootBus.subscribe(fromTopic, carry);
    if (entry.verdict.steady) { const had = lastValue(rootBus, fromTopic); if (had) carry(had); }
    return () => {
      off();
      offScores?.();
      const held = [...entry.held.values()]; entry.held.clear();
      for (const env of held) rootBus.publish(toTopic, { ...env, edge: 'release', timestamp: now() });
    };
  }

  function sync() {
    const links = store.all();
    const wanted = new Set(links.map(linkKey));
    for (const [k, entry] of entries) {
      if (wanted.has(k)) continue;
      entry.off?.(); entry.off = null;
      entries.delete(k);
    }
    for (const link of links) {
      const k = linkKey(link);
      let entry = entries.get(k);
      if (!entry) {
        entry = { link, verdict: null, off: null, delivered: 0, hopLimited: 0, inside: 0, recent: [], held: new Map() };
        entries.set(k, entry);
      }
      entry.verdict = judge(link);
      if (entry.verdict.ok && !entry.off) entry.off = subscribe(entry);
      else if (!entry.verdict.ok && entry.off) { entry.off(); entry.off = null; }
    }
  }

  return {
    start() {
      if (destroyed) return;
      running = true;
      sync();
    },
    refresh() {
      if (destroyed || !running) return;
      sync();
    },
    // Every link in the store, carrying or not. Before start() this still answers (running:false),
    // so a host can show what WOULD happen.
    status() {
      if (destroyed) return [];
      return store.all().map((link) => {
        const entry = entries.get(linkKey(link));
        const verdict = entry ? entry.verdict : judge(link);
        const row = {
          link: { from: { ...link.from }, to: { ...link.to }, ...(link.map ? { map: { ...link.map } } : {}) },
          ok: verdict.ok,
          running: !!entry?.off,
          delivered: entry?.delivered || 0,
          hopLimited: entry?.hopLimited || 0,
        };
        if (verdict.ok) row.transform = verdict.transform; else row.reason = verdict.reason;
        return row;
      });
    },
    destroy() {
      destroyed = true; running = false;
      for (const entry of entries.values()) { entry.off?.(); entry.off = null; }
      entries.clear();
    },
  };
}
