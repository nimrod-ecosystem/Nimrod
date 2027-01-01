// sound_section.js: "SOUND ▸" ON THE BAR. A row for each panel that can make a sound: a small speaker while it is making one, how
// loud it is, Mute, and Solo (only that one is heard). 2026-12-27.
//
// Mike: "have like an audio section where you can change the volume of each module and mute or solo", and "you would know what was
// making noise if it had like a little speaker next to each module".
//
// NOTHING HERE KEEPS A VOLUME. Volume and Mute are the panel's own row (panel_sound.js), the same one its settings and a TV's "Sound"
// button write, so all three agree and it is there after a reload. Solo is the audio bus's and lasts until it is pressed again, the
// panel goes, or the page reloads: it is for listening to one thing for a while, and a forgotten one would be a silent screen.
//
// WHY A FOLDED SECTION, argued. FOR a speaker and a mute beside each module at all times: one press. AGAINST, and it wins: six panels
// would add twelve buttons to a bar that already wraps to three lines on a phone. So the bar gets one button, and the rows open above
// it, as wide as the bar and scrolling inside themselves. It is part of the bar, so the switch that walks the bar walks these rows.
//
// WHERE THE SMALL SPEAKER GOES: on the panel's button on the bar, and on its row here. AGAINST putting it on the panel itself, which
// was the other choice: it would lie over a photo or a game's words, and come and go beside something somebody is reading.
//
// A MODULE THAT IS TURNED ON AND OFF (OWN_SOUND): the Background band. Mike, 2026-12-28: its on, off, and volume here. Its row gets one more
// button, and its - and + move the band's OWN volume. AGAINST a second line for it: two volumes for one thing. AGAINST the panel's
// volume, which every other row moves: that is a share of the band's own (half, to start), so + would stop well short of loud.
//
// A GAME BEING PLAYED WITH ITS SOUNDS ON COUNTS AS MAKING SOUND between its beeps too: that is what games tell the bus, and a speaker
// blinking with every beep would be a light flashing for no reason.
import { PANEL_VOLUME_KEY, PANEL_VOLUME_FIELD, panelVolumeFrom, toggleMutePatch } from './panel_sound.js';
import { gameVoiceKeys } from './game_voice.js';
import { getManifest } from './module.js';
import { createBarMenu } from './bar_menu.js';
import { newWords } from './browser_translate.js';

export const SOUND_ACT = 'sound';
// The steps are the panel's own volume choices, so a level set here is one its settings can show. Without 0: Quieter stops at the
// quietest that is heard, and silence is Mute's.
export const VOLUME_STEPS = Object.freeze(PANEL_VOLUME_FIELD.options.map((o) => o.value).filter((v) => v > 0).sort((a, b) => a - b));
export const SOUND_NOTE = 'Spotify’s small player can be muted here, but not turned down. A web page in a panel, and anything playing '
  + 'outside Nimrod, keep their own sound.';

// type -> how it is asked and told, on the screen's bus: modules/band.js TOPICS, volume 0 to 1 both ways. It answers only while its panel
// is on the screen, so the button is there only then. Two of them on one screen hear the same words and go on and off together.
export const OWN_SOUND = Object.freeze({
  band: Object.freeze({ on: 'band/play', off: 'band/stop', volume: 'band/volume', ask: 'band/ask', state: 'band/state' }),
});

/** One step louder (1) or quieter (-1) than `v`. PURE. */
export function stepVolume(v, dir) {
  if (dir > 0) return VOLUME_STEPS.find((s) => s > v + 0.001) ?? VOLUME_STEPS[VOLUME_STEPS.length - 1];
  return [...VOLUME_STEPS].reverse().find((s) => s < v - 0.001) ?? VOLUME_STEPS[0];
}

/** The panels on this screen that can make a sound: [{ rec, name, sounding, volume, muted, solo, own }]. `model` is barModel's; `heard` is what
 *  each OWN_SOUND type last answered (type -> { on, volume }). PURE reads. */
export function soundRows(model, audio, heard = null) {
  if (!model || !audio) return [];
  let on = new Set();
  try { on = audio.sounding?.() || on; } catch { /* nothing is lit */ }
  const recs = new Map();
  for (const r of [...(model.slotRecs || []), ...(model.placedRecs || []), model.stageRec, model.clockRec]) if (r?.id && r.state && !recs.has(r.id)) recs.set(r.id, r);
  const out = [];
  for (const rec of recs.values()) {
    let can = false;
    const own = heard?.get?.(rec.type) || null;
    // A game that reads aloud has said nothing yet when it opens, so its settings say it for it.
    try { can = !!own || !!audio.canSound?.(rec.id) || gameVoiceKeys(getManifest(rec.type)).length > 0; } catch { can = false; }
    if (!can) continue;
    const mine = panelVolumeFrom(rec.state.get?.() || {});
    out.push({ rec, name: rec.title || rec.type, sounding: on.has(String(rec.id)), volume: own ? own.volume : mine, muted: mine === 0, own, solo: audio.soloed?.() === String(rec.id) });
  }
  return out;
}

/** What the OWN_SOUND modules on a screen answer, kept: { heard (for soundRows), send(topic, msg), ask(), destroy() }. `onChange` is told of each
 *  answer. Call `ask` last: it is answered at once by whoever is there. */
export function ownSounds(bus, onChange = () => {}) {
  const heard = new Map(), offs = [];
  const send = (topic, msg = {}) => { try { bus?.publish?.(topic, msg); } catch (err) { console.error('sound section', topic, err); } };
  for (const [type, t] of Object.entries(OWN_SOUND)) {
    if (typeof bus?.subscribe !== 'function') break;
    offs.push(bus.subscribe(t.state, (m) => {
      const v = Number(m?.volume);
      heard.set(type, { on: !!(m?.playing || m?.waiting), waiting: !!m?.waiting, volume: Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1 });
      onChange();
    }));
  }
  return { heard, send, ask() { if (offs.length) for (const t of Object.values(OWN_SOUND)) send(t.ask); },
    destroy() { for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } } } };
}

/** One press on a row (soundRows'): 'down', 'up', 'mute', 'solo', or 'power'. `send` is ownSounds'. The panel's own is read again at the press:
 *  the row drawn may be older. The bar's section and the Mixing board (modules/mixing_board.js) both press this. */
export function pressSound(audio, r, op, send = () => {}) {
  const { rec, own } = r; const topics = OWN_SOUND[rec.type];
  const row = rec.state.get?.() || {}; const v = panelVolumeFrom(row);
  if (op === 'solo') { audio.solo(audio.soloed() === String(rec.id) ? null : rec.id); return; }
  if (op === 'power') { if (own) send(own.on ? topics.off : topics.on); return; }
  if (own && (op === 'down' || (op === 'up' && v !== 0))) { send(topics.volume, { value: stepVolume(own.volume, op === 'up' ? 1 : -1) }); return; }
  const patch = op === 'mute' || (op === 'up' && v === 0) ? toggleMutePatch(row) : { [PANEL_VOLUME_KEY]: stepVolume(v, op === 'up' ? 1 : -1) };
  try { rec.state.set(patch); } catch (err) { console.error('sound section: keeping it', err); }
}

const CSS_ID = 'nimrod-sound-section';
function ensureCss(doc) {
  if (!doc || doc.getElementById(CSS_ID)) return;
  const st = doc.createElement('style');
  st.id = CSS_ID;
  // `order:-1` and a full line of its own: above the buttons, whatever the bar wraps to. The small speaker is laid over the corner of a
  // panel's button, so it comes and goes without moving anything.
  st.textContent = '.snd-mix{order:-1;flex:1 1 100%;min-width:0;max-height:32vh;overflow:auto;display:flex;flex-direction:column;gap:6px;color:#cfe0d6;font:.82rem system-ui,sans-serif}'
    + '.snd-mix[hidden]{display:none}'
    + '.snd-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}'
    + '.snd-name{flex:1 1 9em;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-transform:capitalize}'
    + '.snd-ear{width:1.5em;flex:none;text-align:center}'
    + '.snd-vol{width:4.2em;flex:none;text-align:center}'
    + '.snd-mix button{font:inherit;color:#cfe0d6;background:transparent;border:1px solid rgba(255,255,255,.22);border-radius:9px;padding:6px 10px;min-width:44px;min-height:36px;cursor:pointer}'
    + '.snd-mix button:hover{background:rgba(255,255,255,.10)}'
    + '.snd-mix button:disabled{opacity:.6;border-style:dashed;cursor:default}'
    + '.snd-mix button[data-on="1"]{background:var(--highlight);border-color:var(--highlight);color:#1a1408;font-weight:700}'
    + '.snd-note{margin:0;opacity:.85}'
    // Seen at 390 pixels wide: each row broke onto two lines, and Mute was pushed out of sight below them. So on a phone a row is one line,
    // and the bar may be taller while this is open (its 40% is for a bar nobody has just opened something on; this leaves a third to see).
    + '@media (max-width:480px){.snd-row{flex-wrap:nowrap;gap:4px}.snd-name{flex-basis:4em}.snd-ear{width:1.2em}.snd-vol{width:3.4em}.snd-mix button{padding:6px 4px;min-width:38px}'
    + '.snd-row[data-own]{flex-wrap:wrap}.snd-row[data-own] .snd-name{flex-basis:calc(100% - 8em)}'      // its name and Turn on, then the rest
    + '.kiosk>.k-controls:has(.snd-mix:not([hidden])){max-height:calc(66vh / var(--bar-zoom,1))}}'
    + '.k-dot[data-sounding]{position:relative}'
    + '.k-dot[data-sounding]::after{content:"\\1F50A";position:absolute;top:-.55em;right:-.4em;font-size:.8em;line-height:1;pointer-events:none}';
  (doc.head || doc.documentElement).append(st);
}

/**
 * The section, for one bar (the plain one, and a placed one, each have theirs).
 *   root     the bar; the rows are put in it
 *   actions  its buttons; "Sound ▸" goes before Mute
 *   mods     where the panels' buttons are, for the small speakers
 *   model()  transport_bar.js barModel, read fresh
 *   bus      the screen's, for a module that is turned on and off (OWN_SOUND); without it those have an ordinary row
 *   onOpen() after it opens or folds (a bar that tucks itself away starts its wait again)
 * Returns { toggle(on), isOpen, fold, paint, destroy }.
 */
export function createSoundSection({ root, actions, mods = null, audio = null, model = () => null, bus = null, onOpen = null } = {}) {
  const doc = root?.ownerDocument;
  const none = { toggle() {}, isOpen: () => false, fold() {}, paint() {}, destroy() {} };
  if (!doc || !actions || typeof audio?.sounding !== 'function') return none;     // no bus, or an older one: no button that does nothing
  ensureCss(doc);
  let open = false, dead = false, sig = '';
  const opener = doc.createElement('button');
  opener.type = 'button';
  opener.dataset.act = SOUND_ACT;
  opener.dataset.opens = 'sound';                    // the bar's switch walk: pressing it goes into the rows
  opener.addEventListener('click', () => api.toggle());
  actions.insertBefore(opener, actions.querySelector(':scope > [data-act="hush"]'));
  const mix = doc.createElement('div');
  mix.className = 'snd-mix';
  mix.dataset.soundMix = '';
  mix.hidden = true;
  mix.setAttribute('role', 'group');
  mix.setAttribute('aria-label', 'the sound of each panel');
  root.append(mix);
  const room = createBarMenu(root, mix);             // over the panels, and not at their expense

  const own = ownSounds(bus, () => paint());
  const rowsNow = () => { try { return soundRows(model(), audio, own.heard); } catch (err) { console.error('sound section', err); return []; } };
  function build(rows) {
    mix.replaceChildren();
    for (const r of rows) {
      const line = doc.createElement('div');
      line.className = 'snd-row';
      line.dataset.soundRow = r.rec.id;
      const span = (cls) => { const s = doc.createElement('span'); s.className = cls; line.append(s); return s; };
      span('snd-ear'); span('snd-name').textContent = r.name;
      const btn = (op, text) => {
        const b = doc.createElement('button');
        b.type = 'button'; b.dataset.soundKey = `${r.rec.id}:${op}`; b.textContent = text;
        b.addEventListener('click', () => { const now = rowsNow().find((x) => x.rec.id === r.rec.id); if (now) { pressSound(audio, now, op, own.send); paint(); } });
        line.append(b);
      };
      if (r.own) { line.dataset.own = ''; btn('power', 'Turn on'); }
      btn('down', '−'); span('snd-vol'); btn('up', '+'); btn('mute', 'Mute'); btn('solo', 'Solo');
      mix.append(line);
    }
    const note = doc.createElement('p');
    note.className = 'snd-note';
    note.textContent = rows.length ? `${audio.mutesAlarms?.() ? '' : 'An alarm still rings on a muted panel. '}${SOUND_NOTE}` : 'Nothing on this screen has made a sound yet.';
    mix.append(note);
  }
  function paint() {
    if (dead) return;
    const rows = rowsNow();
    // The solo's panel has gone (swapped away): everybody is heard again, rather than a silent screen with nothing to say why.
    const solo = audio.soloed();
    if (solo && !rows.some((r) => r.solo) && !audio.canSound(solo.split('>').pop())) audio.solo(null);
    const alone = rows.find((r) => r.solo);
    opener.textContent = open ? 'Sound ◂' : (alone ? 'Sound • ▸' : 'Sound ▸');
    opener.setAttribute('aria-expanded', String(open));
    opener.title = alone ? `only ${alone.name} is heard now. Open this to hear the rest` : 'the sound of each panel: how loud, mute, or only that one';
    opener.setAttribute('aria-label', alone ? `Sound, only ${alone.name} is heard` : 'Sound');
    const lit = new Set(rows.filter((r) => r.sounding).map((r) => String(r.rec.id)));
    for (const c of mods?.querySelectorAll('.k-dot[data-id]') || []) {
      const on = lit.has(c.dataset.id);
      if (on !== c.hasAttribute('data-sounding')) c.toggleAttribute('data-sounding', on);
    }
    if (!open) { room.show(false); return; }
    const next = JSON.stringify(rows.map((r) => [r.rec.id, r.name, !!r.own]));
    if (next !== sig || !mix.childElementCount) { sig = next; build(rows); }    // else the same buttons stay, with the focus on them
    for (const r of rows) {
      const line = [...mix.children].find((x) => x.dataset.soundRow === r.rec.id);
      if (!line) continue;
      const ear = line.querySelector('.snd-ear');
      const face = r.sounding ? '🔊' : '';
      if (newWords(ear, face)) ear.textContent = face;
      ear.title = r.sounding ? 'making sound now' : '';
      line.dataset.sounding = r.sounding ? '1' : '0';
      line.querySelector('.snd-vol').textContent = r.muted ? 'Muted' : `${Math.round(r.volume * 100)}%`;
      const b = (op) => line.querySelector(`[data-sound-key$=":${op}"]`);
      b('down').disabled = r.volume <= VOLUME_STEPS[0];
      b('up').disabled = r.volume >= VOLUME_STEPS[VOLUME_STEPS.length - 1];
      b('down').setAttribute('aria-label', `${r.name}: quieter`);
      b('up').setAttribute('aria-label', `${r.name}: louder`);
      const pw = b('power');
      if (pw) {
        // What a press does, not what it is now: "Off" alone could be read either way.
        pw.textContent = r.own.on ? 'Turn off' : 'Turn on';
        pw.setAttribute('aria-label', `${r.name}: ${r.own.on ? 'turn it off' : 'turn it on'}`);
        pw.title = r.own.waiting ? `${r.name} is on, and waits for its turn. Press to turn it off` : `${r.name}: ${r.own.on ? 'on. Press to turn it off' : 'off. Press to turn it on'}`;
      }
      for (const [op, on, off, onWords] of [['mute', r.muted, 'mute it', 'muted. Press for its sound'], ['solo', r.solo, 'hear only this', 'the only one heard. Press to hear the rest']]) {
        const el = b(op);
        el.dataset.on = on ? '1' : '0';
        el.setAttribute('aria-pressed', String(on));
        el.setAttribute('aria-label', `${r.name}: ${op}`);
        el.title = `${r.name}: ${on ? onWords : off}`;
      }
    }
    room.show(true);               // last, so it is measured with everything in it
  }
  const unwatch = audio.watch?.(() => paint());
  /** The row of the panel the bar says is picked, for a bar with its buttons in tabs (bar_tabs.js). */
  const rowPicked = () => { let id = null; try { id = model()?.focusId; } catch { /* none yet */ } return rowsNow().find((r) => String(r.rec.id) === String(id)) || null; };
  const api = {
    pickedRow() { const r = rowPicked(); return r && { volume: r.volume, muted: r.muted, solo: r.solo, low: r.volume <= VOLUME_STEPS[0], high: r.volume >= VOLUME_STEPS[VOLUME_STEPS.length - 1] }; },
    pickedName() { const m = model(), all = [...(m?.slotRecs || []), ...(m?.placedRecs || []), m?.stageRec].filter(Boolean), r = all.find((x) => String(x.id) === String(m.focusId)); return r ? r.title || r.type : ''; },
    pressPicked(op) { const r = rowPicked(); if (r) { pressSound(audio, r, op, own.send); paint(); } },
    toggle(on = !open) { if (dead || on === open) return; open = !!on; paint(); try { onOpen?.(open); } catch (err) { console.error('sound section', err); } },
    isOpen: () => open,
    fold() { if (open) { open = false; paint(); } },
    paint,
    destroy() { dead = true; own.destroy(); try { unwatch?.(); } catch { /* gone */ } opener.remove(); room.destroy(); mix.remove(); },
  };
  paint();
  own.ask();      // answered at once by whoever is there, so last
  return api;
}
