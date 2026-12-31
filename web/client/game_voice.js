// game_voice.js - DO GAMES READ ALOUD? THE PERSON'S OWN SETTING, OFF UNTIL THEY TURN IT ON.
//
// Mike, 2026-12-27: "I had a dashboard open and it had trivia on it, and that just kept reading the words out loud. I'm pretty sure I
// had it set to not read the words out loud." Each game had a row for it ("Say the questions aloud"), on by default, and a panel on a
// dashboard keeps its own settings (view.js), so turning it off in one Trivia left the next one reading.
//
// Now a game's row that nobody has set follows ONE setting on the person's own row, off by default, on every screen of theirs.
//   * A choice made for a game still wins: on the panel, or for "every Trivia panel".
//   * LAID OVER, NOT WRITTEN: nothing is saved on a panel, so a changed setting reaches every game at once.
//   * WHICH ROWS: a settings declaration with `gameVoice: true`. Games only. Not a lesson or Story time (being read to is what they
//     are for), and not Wait and Go's cues (the cue is what is waited for, not words being read).
//   * A row that is part of a game being read to a person who cannot read needs this turned on once, under People.
// A host hands it over as `ctx.gameVoice` and module.js applies it to whatever mounts; a page with no person hands over QUIET_GAMES.
// With no `ctx.gameVoice` at all (a suite with one game in it) a game keeps its own default.

export const GAMES_ALOUD_KEY = 'gamesReadAloud';
export const GAMES_ALOUD_FIELD = Object.freeze({
  key: GAMES_ALOUD_KEY, label: 'Games read aloud', kind: 'toggle', default: false, level: 'standard',
  onLabel: 'Yes, the questions and answers', offLabel: 'No, only shown',
  note: 'For every game, on every screen of theirs. A game can still have its own choice in its settings.',
});
/** The person's choice, from their row. PURE: anything but a clear yes is no. */
export const gamesAloudOf = (row) => !!row && row[GAMES_ALOUD_KEY] === true;

/** For a page with nobody's settings to read. */
export const QUIET_GAMES = Object.freeze({ on: () => false, subscribe: () => () => {} });

/** The host's half: `read()` is the person's row. `sync()` when that row changes; the games are told only if the answer did. */
export function createGameVoice({ read = () => null } = {}) {
  const subs = new Set();
  const on = () => { try { return gamesAloudOf(read()); } catch { return false; } };
  let was = on();
  return {
    on,
    subscribe(fn) { subs.add(fn); return () => { subs.delete(fn); }; },
    sync() {
      const now = on();
      if (now === was) return;
      was = now;
      for (const fn of [...subs]) { try { fn(); } catch (err) { console.error('games read aloud', err); } }
    },
  };
}

/** The keys of a manifest's rows that follow it. */
export function gameVoiceKeys(manifest) {
  let decls = manifest?.settings;
  try { if (typeof decls === 'function') decls = decls(); } catch { decls = null; }
  return (Array.isArray(decls) ? decls : []).filter((d) => d?.key && d.gameVoice === true).map((d) => d.key);
}

/** A panel's state handle with the person's choice under it. The handle itself when there is nothing to do, or it was done. */
export function withGameVoice(base, manifest, voice) {
  if (!base || typeof base.get !== 'function' || !voice || typeof voice.on !== 'function' || base.gameVoiced) return base;
  const keys = gameVoiceKeys(manifest);
  if (!keys.length) return base;
  const merged = () => {
    const row = base.get() || {};
    const out = { ...row };
    for (const k of keys) if (out[k] === undefined || out[k] === null) out[k] = voice.on();
    return out;
  };
  const subs = new Set();
  const off = voice.subscribe?.(() => { const row = merged(); for (const fn of [...subs]) { try { fn(row); } catch (err) { console.error('games read aloud', err); } } });
  return Object.assign({}, base, {
    gameVoiced: true,
    get: merged,
    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      subs.add(fn);
      const undo = base.subscribe?.(() => fn(merged()));
      return () => { subs.delete(fn); try { undo?.(); } catch { /* gone */ } };
    },
    destroy() { subs.clear(); try { off?.(); } catch { /* gone */ } return base.destroy?.(); },
  });
}
