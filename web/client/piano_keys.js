// piano_keys.js — THIRTEEN KEYS TO PLAY A SOUND WITH: finger, mouse, letters, or a switch. Taken out of synth_view.js (row 2.873) when a
// second page needed them (Instruments, row 2.876).
//
// *** A KEY SOUNDS FOR AS LONG AS IT IS DOWN *** for a finger, a mouse or a letter key. A switch's press has no length, so it plays for
// PRESS_MS (0.7 s, a guess: long enough to hear a slow start, short enough to play a tune with).
//
// It makes no sound itself: `onNote` does.

export const PRESS_MS = 700;
export const OCTAVES = Object.freeze({ min: 2, max: 6, start: 4 });
const BLACK = { 1: 1, 3: 2, 6: 4, 8: 5, 10: 6 };       // a black key -> how many white ones stand before it
const NOTE = ['C', 'C sharp', 'D', 'D sharp', 'E', 'F', 'F sharp', 'G', 'G sharp', 'A', 'A sharp', 'B', 'high C'];
// The row of letters under the fingers, with the black keys on the row above, by where they are and not what is printed on them.
export const LETTERS = Object.freeze({ KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12 });
/** The setting every page with these keys has. */
export const LETTERS_FIELD = Object.freeze({ key: 'letters', label: 'Letter keys play notes', kind: 'toggle', default: true, level: 'standard',
  note: 'A to K on a computer keyboard, after a press on the panel. Turn it off if one of those letters is somebody’s switch.' });

const STYLE_ID = 'piano-keys-style';
const CSS = `
.pk{display:flex;gap:.4rem;align-items:stretch}
.pk-keys{position:relative;flex:1 1 auto;display:flex;height:clamp(6rem,22vh,9rem);min-width:0;touch-action:none;user-select:none}
.pk-key{box-sizing:border-box;flex:1 1 0;min-width:0;padding:0 0 .4rem;border:1px solid var(--text-strong, currentColor);border-radius:0 0 8px 8px;background:var(--surface);color:var(--text);text-shadow:none;
  font:700 .9rem/1 var(--font);display:flex;align-items:flex-end;justify-content:center;cursor:pointer;touch-action:none}
.pk-key.is-black{position:absolute;top:0;height:58%;width:8.6%;transform:translateX(-50%);background:var(--text-strong, currentColor);z-index:1}
.pk-key.is-on{background:var(--accent)}
`;
const keyBtn = (name, k) => `<button type="button" class="pk-key${BLACK[k] ? ' is-black' : ''}" data-act="key:${k}" data-key="${k}"${BLACK[k] ? ` style="left:${BLACK[k] * 12.5}%"` : ''} aria-label="${name}">${BLACK[k] ? '' : name.at(k === 12 ? -1 : 0)}</button>`;
const octBtn = (act, label, words) => `<button type="button" class="n-btn is-tool" data-act="${act}" data-walk-key="${act}" aria-label="${words}">${label}</button>`;
/** The keys and the two buttons beside them: one section of a control walk. */
export const pianoHtml = () => `<div class="pk" data-walk-section aria-label="Keys">${octBtn('oct-', '◀', 'Lower keys')}<div class="pk-keys">${NOTE.map(keyBtn).join('')}</div>${octBtn('oct+', '▶', 'Higher keys')}</div>`;

/**
 * bindPiano(root, { onNote(midi, seconds | null) -> { stop() } | null, letters(), tell(words) }) -> piano
 *   `root` holds pianoHtml() and gets the presses. `seconds` is null while somebody is holding the key.
 *   press(act)    a press by name ('key:4', 'note', 'oct+'); undefined when the name is not one of these
 *   swallow(e)    true for the click at the end of a finger's own press, which has played already
 */
export function bindPiano(root, opts = {}) {
  const doc = root.ownerDocument; const win = doc.defaultView;
  if (!doc.getElementById(STYLE_ID)) { const el = doc.createElement('style'); el.id = STYLE_ID; el.textContent = CSS; doc.head.append(el); }
  let octave = OCTAVES.start; let dead = false; let skipClick = false;
  let last = 0;                        // the last key played, for a switch that has only one button
  const down = new Map();              // what is holding a key ('p1' a pointer, 'KeyA' a letter) -> { key, held }
  const lit = new Map();               // key -> how many are holding it down now
  const midiOf = (key) => 12 * (octave + 1) + key;
  function glow(key, on) {
    lit.set(key, Math.max(0, (lit.get(key) || 0) + (on ? 1 : -1)));
    root.querySelector(`[data-key="${key}"]`)?.classList.toggle('is-on', lit.get(key) > 0);
  }
  function keyDown(who, key) {
    if (down.has(who)) return;
    last = key; glow(key, true);
    down.set(who, { key, held: opts.onNote?.(midiOf(key), null) || null });
  }
  function keyUp(who) {
    const d = down.get(who);
    if (!d) return;
    down.delete(who); glow(d.key, false);
    d.held?.stop();
  }
  const allUp = () => { for (const who of [...down.keys()]) keyUp(who); };
  /** One key for as long as a switch's press is taken to be. */
  function once(key) {
    last = key; glow(key, true);
    opts.onNote?.(midiOf(key), PRESS_MS / 1000);
    setTimeout(() => { if (!dead) glow(key, false); }, PRESS_MS);
  }
  function press(act) {
    if (act.startsWith('key:')) { once(Number(act.slice(4))); return true; }
    if (act === 'note') { once(last); return true; }
    if (act !== 'oct-' && act !== 'oct+') return undefined;
    const to = Math.min(OCTAVES.max, Math.max(OCTAVES.min, octave + (act === 'oct+' ? 1 : -1)));
    if (to === octave) { opts.tell?.(act === 'oct+' ? 'These are the highest keys.' : 'These are the lowest keys.'); return false; }
    allUp(); octave = to; opts.tell?.(`The keys start at C${octave}.`);
    return true;
  }
  const onDown = (e) => {
    skipClick = false;
    const key = e.button > 0 ? null : e.target.closest?.('[data-key]');
    if (key) { skipClick = true; keyDown(`p${e.pointerId}`, Number(key.dataset.key)); }
  };
  const onKey = (e) => {
    const field = e.target.tagName === 'INPUT' && e.target.type !== 'range';
    if (field || e.altKey || e.ctrlKey || e.metaKey || !(e.code in LETTERS) || opts.letters?.() === false) return;
    e.preventDefault(); e.stopPropagation();
    if (!e.repeat) keyDown(e.code, LETTERS[e.code]);
  };
  const onUp = (e) => keyUp(`p${e.pointerId}`);
  root.addEventListener('pointerdown', onDown); root.addEventListener('keydown', onKey);
  const wins = [['pointerup', onUp], ['pointercancel', onUp], ['keyup', (e) => keyUp(e.code)], ['blur', allUp]];
  for (const [ev, fn] of wins) win.addEventListener(ev, fn);
  return {
    press, once, allUp, octave: () => octave,
    swallow(e) { if (!(skipClick && e.isTrusted && e.detail > 0)) return false; skipClick = false; return true; },
    destroy() { allUp(); dead = true; root.removeEventListener('pointerdown', onDown); root.removeEventListener('keydown', onKey); for (const [ev, fn] of wins) win.removeEventListener(ev, fn); },
  };
}
