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

// ---- WHAT WAS LAST SAID TO THE PERSON (row 2.899, beta) ----------------------------------------------------------------
// "Messages for you" says what the open conversation's last message is, when somebody else wrote it, so a communication board on the
// same screen can offer things to say back. The screen's own bus only: it is not saved, and it does not leave the page.
//   chat/said      { by, last }   last: { for, with, id, text }, whose screen it was for and who wrote it; null when there is nothing to answer
//   chat/said-ask  {}             "say it again", from a panel that has just arrived
const SAID = 'chat/said', SAID_ASK = 'chat/said-ask';
/** Replies that changed less than this ago ask for the press again: a message can arrive as somebody is pressing (chat.js argues the 1.5 seconds). */
export const REPLIES_SETTLE_MS = 1500;

/** Hear it. `onChange(last)` with the newest one still open, or null. */
export function watchSaidTo(bus, onChange) {
  const from = new Map();
  let live = true;
  const last = () => [...from.values()].at(-1) || null;
  const off = bus.subscribe(SAID, (p) => {
    if (!live || !p || !p.by) return;
    from.delete(String(p.by));
    if (p.last && p.last.text) from.set(String(p.by), p.last);
    try { onChange?.(last()); } catch (err) { console.error('shown_elsewhere: said', err); }
  });
  bus.publish(SAID_ASK, {});
  return { last, destroy() { live = false; off(); from.clear(); } };
}

/** Say it. `set(last)`; `hide(true)` while the panel is put away, because nobody can see what would be answered. */
export function tellSaidTo(bus, by) {
  let last = null, away = false, told = 'null';
  const now = () => (away ? null : last);
  const say = () => { told = JSON.stringify(now()); bus.publish(SAID, { by: String(by), last: now() }); };
  const maybe = () => { if (JSON.stringify(now()) !== told) say(); };
  const off = bus.subscribe(SAID_ASK, () => { if (now()) say(); });
  return {
    set(next) { last = next || null; maybe(); },
    hide(on) { away = !!on; maybe(); },
    destroy() { off(); last = null; maybe(); },
  };
}
