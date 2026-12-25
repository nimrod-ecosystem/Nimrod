// memory_state.js: SETTINGS KEPT ONLY WHILE THE PAGE IS OPEN, one version (2026-12-24). A module shown inside a page (somebody
// else's note, a visit, one round of questions) needs a `ctx.state` like state.js's, with nothing saved. Six files had each
// written it. Nothing here reaches the server or this device's storage.

/** A state handle that saves nothing. `tellNow`: a new subscriber hears the present values at once, as state.js does once loaded. */
export function memoryState(initial = {}, { tellNow = false } = {}) {
  let v = { ...initial };
  const subs = new Set();
  const tell = (f) => { try { f(v); } catch (err) { console.error('memory state subscriber', err); } };
  return {
    get: () => v,
    set(patch) { v = { ...v, ...(patch || {}) }; [...subs].forEach(tell); },
    subscribe(f) { subs.add(f); if (tellNow) tell(f); return () => subs.delete(f); },
    load: async () => v, flush: async () => {}, startPolling() {}, destroy() { subs.clear(); },
  };
}

/** An events handle that keeps nothing, for the same places. */
export function noEvents() {
  return { append: async () => ({}), subscribe: () => () => {}, load: async () => {}, get: () => ({ events: [] }), flush: async () => {}, destroy() {} };
}
