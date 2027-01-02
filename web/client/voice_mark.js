// voice_mark.js -- THE MICROPHONE IN THE CORNER: IS THIS SCREEN LISTENING, AND IF NOT, WHY (2026-12-31, beta).
//
// Mike said "computer please" to his desktop and nothing happened. The program that turns speech into words had stopped two days before,
// and only a row in Settings, Voice, said so. So the screen says it, wherever it is, without anybody opening anything:
//   listening   a small microphone, quiet
//   trouble     the reason in words ("Not listening: no speech program is running on this computer"), then the same microphone crossed out
//   off         nothing: spoken commands are not on for this person (an unlit mark for a thing nobody asked for is clutter)
// Pressing it opens Settings at the row that says more. It opens no microphone and decides nothing; kiosk.js tells it what is so.
//
// *** SHOWN WHILE LISTENING BY DEFAULT. *** FOR: a person tells "it is not listening" from "it did not understand" at a glance, and so
// does everybody else in a room with an open microphone. AGAINST: one more thing over the photos, all day. It is small, still, and a
// setting (listening_cue.js `listenMark`: always, only when it cannot listen, or off).
//
// *** ONE MICROPHONE, NOT TWO (Mike, 2027-01-02: "for some reason this dashboard has 2 microphones"). *** A dashboard has a strip that says
// what sees, hears, and sends (status_icons.js), and its microphone said "Listening" while this one, in the other corner, was crossed out.
// Where there is a strip, this mark IS its microphone (`strip`): same place, crossed out with the reason when something is wrong. The strip's
// promise is kept: while the screen is listening (`live`) the microphone shows, whatever the setting, and the setting decides the rest.
//
// *** PRESSED, IT OPENS ITS OWN PAGE (`micPage`), NOT THE WHOLE MENU. *** It asked the menu for a row nobody could stand on, so the menu opened
// at no place in particular. The page has the reason, what may fix it, and spoken commands on or off; a switch walks it like any list.
import { mountChoicePicker } from './choice_picker.js';

// Trouble waits this long before it is said: a screen starting up is "not listening" for a second or two while its program answers.
export const TROUBLE_AFTER_MS = 5000;
// How long the reason stays in words before only the crossed microphone is left. Long enough to be read twice across a room. A guess.
export const TROUBLE_WORDS_MS = 20000;
const STYLE_ID = 'voice-mark-style';
const CSS = `
.voice-mark{position:absolute;top:12px;right:12px;z-index:var(--z-floating,900);display:flex;align-items:center;gap:10px;box-sizing:border-box;
  min-width:44px;min-height:44px;max-width:calc(100% - 24px);padding:8px;border:2px solid var(--line,var(--text));border-radius:22px;
  background:var(--surface);color:var(--text);font:600 18px/1.3 var(--font,system-ui,sans-serif);text-align:left;cursor:pointer}
.voice-mark[hidden],.voice-mark .vm-word[hidden]{display:none}
.voice-mark svg{flex:0 0 auto;width:24px;height:24px}
.voice-mark .vm-word{padding-right:10px;overflow-wrap:anywhere}
.voice-mark[data-state="trouble"]{border-color:var(--text)}
.voice-mark:not([data-state="trouble"]) .vm-cross{display:none}
.voice-fix{position:absolute;top:66px;right:12px;z-index:var(--z-floating,900);min-height:48px;padding:0 18px;border:2px solid var(--line,var(--text));border-radius:24px;
  background:var(--surface);color:var(--text);font:600 18px/1.2 var(--font,system-ui,sans-serif);cursor:pointer}
.voice-fix[hidden]{display:none}
/* Its page has a Back a switch can reach, so the menu's own, under it, would be a second one. */
[data-page-body]:has([data-mic-rows])~[data-page-back]{display:none}
/* In the strip: the size and colors of its other marks, with a press area of at least 44 px round it. */
.voice-mark.vm-strip{position:relative;top:auto;right:auto;z-index:auto;gap:.4em;min-width:clamp(24px,2.2vmin,32px);min-height:clamp(24px,2.2vmin,32px);max-width:100%;
  padding:0;border:0;border-radius:999px;background:transparent;color:inherit;font:inherit}
.voice-mark.vm-strip::before{content:"";position:absolute;inset:-10px -4px;min-width:44px;min-height:44px}
.voice-mark.vm-strip svg{width:clamp(24px,2.2vmin,32px);height:clamp(24px,2.2vmin,32px)}
.voice-mark.vm-strip .vm-word{padding-right:.5em;font-size:.9em}
.voice-mark.vm-strip:is(:hover,:focus-visible) .vm-word[hidden]{display:inline}
.voice-fix.vm-strip{position:static;min-height:44px;padding:0 .9em;border:2px solid currentColor;background:transparent;color:inherit;font:inherit;font-size:.9em}
.voice-fix.vm-strip[hidden]{display:none}
.voice-fix.vm-strip:focus-visible,.voice-mark.vm-strip:focus-visible{outline:3px solid currentColor}
.voice-fix:focus-visible,.voice-mark:focus-visible{outline:3px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:2px}
`;
const SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">'
  + '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/><path class="vm-cross" d="M4 4l16 16"/></svg>';

export const MARK_CHOICES = Object.freeze(['always', 'trouble', 'off']);
export const markChoice = (row) => (MARK_CHOICES.includes(row?.listenMark) ? row.listenMark : 'always');

/**
 * host      the screen's root (it is placed over it)
 * onOpen()  pressed
 * strip     a place in the status strip ({ el, show(on) }, status_icons.js `slot`): drawn there instead of in the corner
 * `fix`: { label, run } | null, a button under it while there is trouble.
 * Returns { set({ state: 'off' | 'listening' | 'trouble' | 'quiet', line, show, fix }), shown(), text(), destroy() }.
 * 'quiet': not listening here on purpose (another page is): the crossed microphone, without the words over what is showing.
 */
export function mountVoiceMark(host, { onOpen = () => {}, strip = null, doc = host?.ownerDocument, troubleAfterMs = TROUBLE_AFTER_MS, wordsMs = TROUBLE_WORDS_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) } = {}) {
  if (!host || !doc) throw new Error('mountVoiceMark: a host element is required');
  if (!doc.getElementById(STYLE_ID)) { const st = doc.createElement('style'); st.id = STYLE_ID; st.textContent = CSS; doc.head.append(st); }
  const el = doc.createElement('button');
  el.type = 'button';
  el.className = 'voice-mark';
  el.dataset.voiceMark = '';
  el.hidden = true;
  el.innerHTML = `${SVG}<span class="vm-word" role="status" hidden></span>`;
  const word = el.querySelector('.vm-word');
  el.addEventListener('click', (e) => { e.stopPropagation(); try { onOpen(); } catch (err) { console.error('voice mark', err); } });
  // One press that may put it right ("Start it again"). It stays while the trouble does, after the words have gone.
  const fixEl = doc.createElement('button');
  fixEl.type = 'button';
  fixEl.className = 'voice-fix';
  fixEl.dataset.voiceFix = '';
  fixEl.hidden = true;
  let onFix = null;
  fixEl.addEventListener('click', (e) => { e.stopPropagation(); try { onFix?.(); } catch (err) { console.error('voice mark: the fix', err); } });
  if (strip) for (const b of [el, fixEl]) b.classList.add('vm-strip');
  (strip?.el || host).append(el, fixEl);
  const show = (on) => { el.hidden = !on; if (!on) fixEl.hidden = true; strip?.show(on); };
  let sig = '', wait = null, fold = null;
  const stop = (t) => { if (t !== null) clearTimer(t); return null; };
  function paint(state, line, fix) {
    onFix = fix?.run || null;
    fixEl.textContent = fix?.label || '';
    fixEl.hidden = !(state === 'trouble' && fix);
    el.dataset.state = state === 'quiet' ? 'trouble' : state;
    el.title = line;
    el.setAttribute('aria-label', `${line || 'Voice'}. Open the microphone’s settings.`);
    fold = stop(fold);
    const talk = state === 'trouble' && !!line;
    word.hidden = !talk;
    word.textContent = talk || strip ? line : '';      // in the strip, the words of every mark show on hover and focus
    if (talk) fold = setTimer(() => { fold = null; word.hidden = true; }, wordsMs);
    show(true);
  }
  return {
    /** `live`: the screen is hearing the room right now, so a mark in the strip shows whatever `show` says. */
    set({ state = 'off', line = '', show: choice = 'always', fix = null, live = false } = {}) {
      const hears = !!strip && live;
      if (hears && (state === 'off' || choice === 'off')) { state = 'listening'; fix = null; }
      const next = JSON.stringify([state, line, choice, fix?.label || '', hears]);
      if (next === sig) return;
      sig = next;
      wait = stop(wait);
      const off = !hears && (state === 'off' || choice === 'off' || (choice === 'trouble' && state !== 'trouble'));
      if (off) { fold = stop(fold); show(false); return; }
      if (hears && state === 'trouble' && el.hidden) paint('listening', line, null);      // on at once; the reason after its wait
      if (state === 'trouble') { wait = setTimer(() => { wait = null; paint(state, line, fix); }, el.hidden || el.dataset.state !== 'trouble' ? troubleAfterMs : 0); return; }
      paint(state, line, null);
    },
    shown: () => !el.hidden,
    text: () => (word.hidden ? '' : word.textContent),
    el, fixEl,
    destroy() { wait = stop(wait); fold = stop(fold); show(false); el.remove(); fixEl.remove(); },
  };
}

export const MIC_PAGE = 'this-microphone';      // its page in the settings menu

/**
 * The microphone's own page: { title, render(el) } for settings.js, and `draw()` for when what it says has changed.
 * `read()` -> { line, hint, rows: [{ id, label, hint, run }] }; `onClose()` is its Back.
 */
export function micPage({ read, onClose = () => {} }) {
  let redraw = null;
  return {
    title: 'The microphone',
    draw() { redraw?.(); },
    render(el) {
      el.innerHTML = '<p data-mic-line role="status" style="margin:0 0 6px"></p><p class="st-hint" data-mic-hint style="display:block;margin:0 0 12px"></p><div data-mic-rows></div>';
      let pick = null, sig = '', at = null;
      const draw = () => {
        const now = read() || {}, rows = now.rows || [];
        const next = JSON.stringify([now.line, now.hint, rows.map((r) => [r.id, r.label, r.hint])]);
        if (next === sig) return;
        sig = next;
        el.querySelector('[data-mic-line]').textContent = now.line || '';
        el.querySelector('[data-mic-hint]').textContent = now.hint || '';
        try { pick?.destroy(); } catch { /* gone */ }
        pick = mountChoicePicker(el.querySelector('[data-mic-rows]'), { title: null, key: 'mic-page', columns: 1, value: rows.some((r) => r.id === at) ? at : null,
          options: rows.map((r) => ({ value: r.id, label: r.label, hint: r.hint || '' })), cancelLabel: 'Back', onCancel: () => onClose(),
          onPick: (id) => { at = id; try { (read()?.rows || []).find((r) => r.id === id)?.run?.(); } catch (err) { console.error('microphone page', err); } draw(); } });
      };
      redraw = draw;
      draw();
      return { next: () => pick?.next(), prev: () => pick?.prev(), select: () => pick?.select(), back: () => (pick ? pick.back() : false),
        destroy() { redraw = null; try { pick?.destroy(); } catch { /* gone */ } pick = null; } };
    },
  };
}
