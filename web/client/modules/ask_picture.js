// modules/ask_picture.js -- ASK AND SEE (type 'ask_picture', beta): a question answered aloud with a picture of the answer. So far: how far one
// town is from another, or how far north, south, east or west of it, on a map.
//
// Mike, 2027-01-02: "when you ask a question, if it made sense to visualize it, if it could visualize it on the screen."
//
// ASKED ALOUD it opens over whatever is on the screen and goes by itself (kiosk.js, with voice_open.js). ON A DASHBOARD it has a box to type in.
// Checked first (register, module catalog, repo): the Nimrod AI panel answers in words, and ask_about.js about what is showing, each with an AI.
// This one has none: geo_answer.js reads the question and does the sums, my_place.js finds the towns, and world_map.js draws.
//
// Nothing here waits on anybody. What was asked is not kept: only the two towns, until the page is closed, so "how far apart are they" works.

import { registerModule } from '../module.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { createMarkedButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';
import { pictureAskFor, askAgain, findTown, answerFor, whyNot } from '../geo_answer.js';
import { createWorldMap, MAP_STYLES, CREDIT as MAP_CREDIT } from '../world_map.js';
import { resolveUnits } from './weather.js';
import { esc } from '../esc.js';

export const TYPE = 'ask_picture';
export const TITLE = 'Ask and see';
export const EXAMPLE = 'How far south is San Francisco of Cleveland?';
export const DEFAULTS = Object.freeze({ sayIt: true, units: 'auto', mapStyle: 'plain' });
export const SETTINGS = [
  { key: 'sayIt', label: 'Says the answer aloud', default: DEFAULTS.sayIt, level: 'essential', onLabel: 'Yes', offLabel: 'No, only when I press Say it' },
  { key: 'units', label: 'Distances in', kind: 'choice', default: DEFAULTS.units, level: 'standard',
    options: [{ value: 'auto', label: 'What is usual for this screen’s language' }, { value: 'miles', label: 'Miles' }, { value: 'km', label: 'Kilometers' }] },
  { key: 'mapStyle', label: 'How the map is drawn', kind: 'choice', default: DEFAULTS.mapStyle, level: 'standard',
    options: Object.entries(MAP_STYLES).map(([value, s]) => ({ value, label: s.label })), note: 'Its colors come from your theme.' },
  PANEL_BUTTONS_FIELD,
];
export const VERBS = Object.freeze({ next: `${TYPE}/next`, prev: `${TYPE}/prev`, select: `${TYPE}/select` });
const HELP = 'Ask how far one town is from another, or how far north, south, east or west of it.';
const NO_LAST = 'Ask about two towns first.';

// The answer before, on this page: { ask, other }. Here and not in the panel, which is gone by the time somebody asks the next thing.
let last = null;

const CSS = `
.ap{box-sizing:border-box;height:100%;overflow:auto;display:flex;flex-direction:column;gap:8px;padding:10px;color:var(--text);font:inherit;container-type:inline-size}
.ap-head{margin:0;font-size:clamp(18px,4cqi,38px);font-weight:700;line-height:1.2;color:var(--text-strong,var(--text))}
.ap-note{margin:0;font-size:clamp(14px,2.3cqi,22px)}
.ap-map{position:relative;flex:1 1 200px;min-height:160px;border:1px solid var(--border);border-radius:12px;overflow:hidden;background:var(--surface)}
.ap-map[hidden],.ap-note:empty{display:none}
.ap-small{margin:0;font-size:12px;color:var(--text-muted,var(--text))}
.ap-ask{display:flex;flex-wrap:wrap;gap:8px}
.ap-ask input{flex:1 1 14em;min-width:0;min-height:48px;box-sizing:border-box;padding:0 12px;font:inherit;color:var(--text);background:var(--surface);border:2px solid var(--border);border-radius:10px}
.ap button{min-height:48px;padding:6px 14px;font:inherit;font-weight:700;color:var(--text);cursor:pointer;border-radius:10px;border:2px solid var(--see-line,var(--border));background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none)}
.ap button[hidden]{display:none}
.ap button.is-scan,.ap :is(button,input):focus-visible{outline:4px solid var(--scan-ring,var(--focus,currentColor));outline-offset:2px}
.ap-acts{display:flex;flex-wrap:wrap;gap:8px}
`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'none', importance: 'optional', settings: SETTINGS,
    description: 'Ask how far one town is from another, or how far south of it, and see it on a map. No AI.' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let cfg = { ...DEFAULTS }, root = null, map = null, walk = null, answer = null, turn = 0, dead = false;
    const el = {}, offs = [];
    const bar = createMarkedButtons(ctx, { picked: true, moves: Object.values(VERBS) });
    const read = (s = {}) => { for (const k of Object.keys(DEFAULTS)) cfg[k] = s?.[k] ?? DEFAULTS[k]; };
    const units = () => (cfg.units !== 'auto' ? cfg.units : resolveUnits('auto') === 'f' ? 'miles' : 'km');
    const speak = (text) => { try { ctx.output?.say?.(text, { source: TYPE }); } catch (err) { console.error(`${TYPE}: say`, err); } };

    function words(head, note = '') { el.head.textContent = head; el.note.textContent = note; }
    function buttons() {
      el.say.hidden = el.other.hidden = !answer;
      if (answer) el.other.textContent = answer.other.label;
      el.example.hidden = !!answer;
    }
    function draw() {
      el.map.hidden = !answer;
      if (!answer) return;
      if (!map) {
        const mine = map = createWorldMap(el.map, { style: cfg.mapStyle, fill: true, fetchImpl: ctx.fetch });
        mine.ready.then((ok) => { if (!ok && map === mine) el.credit.textContent = 'The coastline did not load. The towns are where they should be.'; });
      }
      map.setPlaces(answer.places); map.setLines(answer.lines);
      map.fit(answer.lines.flatMap((l) => l.pts));
    }
    function no(text) { answer = null; words(text); buttons(); draw(); if (cfg.sayIt) speak(text); return false; }

    /** Answer one question: words as said or typed, or one already read (geo_answer.js). True when it was answered. */
    async function ask(what) {
      const mine = ++turn;
      const typed = typeof what === 'string', got = typed ? pictureAskFor(what) : what;
      if (!got) return no(`That is not one I can answer yet. ${HELP}`);
      const q = askAgain(got, last);
      if (!q) return no(`${NO_LAST} ${HELP}`);
      words('Looking them up…');
      const here = ctx.myPlace?.get?.() || null;
      const [of, from] = await Promise.all([findTown(q.of, { here, fetchImpl: ctx.fetch }), findTown(q.from, { here, fetchImpl: ctx.fetch })]);
      if (dead || mine !== turn) return false;      // asked something else meanwhile
      if (!of.place) return no(whyNot(of, q.of));
      if (!from.place) return no(whyNot(from, q.from));
      answer = answerFor(q, of.place, from.place, { units: units() });
      last = { ask: q, other: answer.other.ask };
      words(answer.head, answer.note); buttons(); draw();
      if (cfg.sayIt) speak(answer.say);
      return true;
    }
    const ACTS = {
      ask: () => { const t = el.input.value.trim(); if (t) ask(t); },
      example: () => { el.input.value = EXAMPLE; ask(EXAMPLE); },
      other: () => { if (answer) ask(answer.other.ask); },
      say: () => { if (answer) speak(answer.say); },
    };
    const onClick = (e) => { const b = e.target?.closest?.('[data-act]'); if (b) ACTS[b.dataset.act]?.(); };
    const onSubmit = (e) => { e.preventDefault(); ACTS.ask(); };

    return {
      ...bar.impl,
      ask,
      __probe: () => ({ head: el.head?.textContent, note: el.note?.textContent, answer, map: map ? { look: map.look(), level: map.level() } : null }),
      init() {
        const btn = (act, label) => `<button type="button" data-bar data-act="${act}">${esc(label)}</button>`;
        mount.innerHTML = `<style>${CSS}</style><div class="ap"><p class="ap-head" role="status">${esc(HELP)}</p><p class="ap-note"></p><div class="ap-map" hidden></div>
          <p class="ap-small">Towns are found by Open-Meteo (GeoNames), which is sent their names. <span class="ap-credit">${esc(MAP_CREDIT)}.</span></p>
          <form class="ap-ask"><input type="text" maxlength="160" aria-label="Your question" placeholder="${esc(EXAMPLE)}"><button type="submit">Ask</button></form>
          <div class="ap-acts" data-bar-has role="group" aria-label="The answer">${btn('example', 'Show me an example')}${btn('other', '')}${btn('say', 'Say it again')}</div></div>`;
        root = mount.querySelector('.ap');
        for (const k of ['head', 'note', 'map', 'credit']) el[k] = root.querySelector(`.ap-${k}`);
        el.input = root.querySelector('input');
        for (const k of ['example', 'other', 'say']) el[k] = root.querySelector(`[data-act="${k}"]`);
        root.addEventListener('click', onClick); root.addEventListener('submit', onSubmit);
        read(state?.get?.()); buttons();
        bar.attach(root); bar.set(state?.get?.());
        walk = createControlWalk(root.querySelector('.ap-acts'));
        offs.push(bindWalk(bus, TYPE, walk));
        offs.push(state?.subscribe?.((s) => { if (dead) return; read(s); bar.set(s || {}); map?.setStyle(cfg.mapStyle); }));
      },
      onResize() { map?.draw(); },
      destroy() {
        dead = true;
        bar.destroy(); map?.destroy(); map = null;
        for (const off of offs) { try { off?.(); } catch { /* gone */ } }
        try { walk?.destroy(); } catch { /* gone */ }
        mount.innerHTML = '';
      },
    };
  },
);
/** For a test: forget the two towns last asked about. */
export const forget = () => { last = null; };
