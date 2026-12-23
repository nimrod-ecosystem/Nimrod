// shown_elsewhere.js — IS SOMETHING ELSE ON THIS SCREEN ALREADY SHOWING THIS? The bus words behind "show it here, unless
// another panel does", for any module. Taken out of score_source.js (row 2.717), which had it for scores alone, when the
// messages beside a game needed the same (Mike, 2026-12-22: "auto-detect whether stats and chat are already open").
//
// TWO TOPICS OF ONE FAMILY (score_source.js argues why the source is in the payload and not in the topic's name):
//   <shown>  { source, by, on }   a panel saying it shows `source` now, or no longer does. `by` is that panel's id.
//   <ask>    {}                   "say what you are showing", from a panel that has just arrived.

/**
 * Watch whether anything is SHOWING `source` right now. `onChange(shown)` fires only when the answer flips.
 */
export function watchShownOn(bus, { shown, ask, source }, onChange = null) {
  const by = new Set();
  let live = true;
  const off = bus.subscribe(shown, (p) => {
    if (!live || !p || p.source !== source || !p.by) return;
    const before = by.size > 0;
    if (p.on === false) by.delete(String(p.by)); else by.add(String(p.by));
    const after = by.size > 0;
    if (before !== after && typeof onChange === 'function') {
      try { onChange(after); } catch (err) { console.error('shown_elsewhere: onChange', err); }
    }
  });
  // Ask once, so a panel that was already on the screen says what it is showing.
  bus.publish(ask, {});
  return {
    shown: () => by.size > 0,
    destroy() { if (!live) return; live = false; off(); by.clear(); },
  };
}

/** The other side: say this panel shows `source`, answer whoever asks, and take it back at the end. */
export function tellShownOn(bus, { shown, ask, source }, by) {
  let on = true;
  const say = () => bus.publish(shown, { source, by: String(by), on });
  const off = bus.subscribe(ask, () => { if (on) say(); });
  say();
  return { destroy() { if (!on) return; on = false; off(); say(); } };
}
